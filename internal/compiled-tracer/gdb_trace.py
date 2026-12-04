import gdb
import json
import math


class ReturnStop(gdb.FinishBreakpoint):
    def __init__(self, frame, active, key):
        super().__init__(frame, internal=True)
        self.active = active
        self.key = key

    def stop(self):
        self.active.pop(self.key, None)
        return True

    def out_of_scope(self):
        self.active.pop(self.key, None)


class Trace(gdb.Command):

    def __init__(self):
        super().__init__("algotrace", gdb.COMMAND_USER)

    def value(self, v, d=0):
        t = v.type.strip_typedefs()

        if v.is_optimized_out:
            return "<optimized out>"

        if t.code == gdb.TYPE_CODE_ARRAY and d < 2:
            lo, hi = t.range()

            return [
                self.value(v[i], d + 1)
                for i in range(lo, min(hi + 1, lo + 40))
            ]

        if t.code in (
            gdb.TYPE_CODE_INT,
            gdb.TYPE_CODE_BOOL,
            gdb.TYPE_CODE_ENUM,
        ):
            return int(v)

        if t.code == gdb.TYPE_CODE_FLT:
            n = float(v)
            return n if math.isfinite(n) else str(n)

        return str(t)

    def graph(self, v, objects, depth=0):
        t = v.type.strip_typedefs()

        if t.code == gdb.TYPE_CODE_PTR:

            if int(v) == 0:
                return None

            if (
                t.target().strip_typedefs().code
                != gdb.TYPE_CODE_STRUCT
            ):
                return "<pointer>"

            try:
                v = v.dereference()
                t = v.type.strip_typedefs()

            except gdb.error:
                return {"$truncated": True}

        if t.code != gdb.TYPE_CODE_STRUCT:
            return self.value(v)

        if v.address is None:
            return {"$truncated": True}

        # Address identity is valid only while
        # the corresponding storage remains allocated.
        key = "native_" + str(int(v.address)) + "_" + str(t)

        if key in objects:
            return {"$ref": key}

        if depth >= 8 or len(objects) >= 100:
            return {"$truncated": True}

        attrs = {}

        objects[key] = {
            "type": str(t),
            "attributes": attrs,
        }

        for field in t.fields()[:40]:

            if not field.name or field.is_base_class:
                continue

            try:
                attrs[field.name] = self.graph(
                    v[field.name],
                    objects,
                    depth + 1,
                )

            except (gdb.error, ValueError, TypeError):
                attrs[field.name] = {
                    "$truncated": True
                }

        return {"$ref": key}

    def invoke(self, arg, tty):

        gdb.execute("set disable-randomization off")
        gdb.execute("set pagination off")
        gdb.execute("set confirm off")

        gdb.execute(
            "start > /tmp/program.out 2> /tmp/program.err"
        )

        active_returns = {}

        with open("/tmp/events", "w") as out:

            for i in range(10000):

                if not gdb.selected_inferior().threads():
                    break

                f = gdb.newest_frame()

                if f is None:
                    break

                sal = f.find_sal()

                names = []
                p = f

                # Collect user-code stack frames.
                while p:

                    frame_sal = p.find_sal()

                    if (
                        frame_sal.symtab
                        and frame_sal.symtab.filename.startswith(
                            "/tmp/main."
                        )
                    ):
                        names.append(p.name() or "?")

                    p = p.older()

                is_user_code = (
                    sal.symtab is not None
                    and sal.symtab.filename.startswith(
                        "/tmp/main."
                    )
                )

                if is_user_code:

                    # Register a return breakpoint for each
                    # observed recursive stack depth.
                    key = len(names)

                    if key > 1 and key not in active_returns:

                        try:
                            active_returns[key] = ReturnStop(
                                f,
                                active_returns,
                                key,
                            )

                        except (gdb.error, RuntimeError):
                            pass

                    vs = {}
                    objects = {}
                    refs = {}

                    b = f.block()

                    # Capture local variables and arguments.
                    while (
                        b
                        and not b.is_global
                        and not b.is_static
                    ):

                        for s in b:

                            if (
                                (s.is_variable or s.is_argument)
                                and s.name not in vs
                            ):

                                try:
                                    v = f.read_var(s)

                                    vs[s.name] = self.value(v)

                                    ref = self.graph(
                                        v,
                                        objects,
                                    )

                                    if (
                                        isinstance(ref, dict)
                                        and "$ref" in ref
                                    ):
                                        refs[s.name] = ref["$ref"]

                                except Exception:
                                    pass

                        if b.function:
                            break

                        b = b.superblock

                    # Emit a runtime snapshot.
                    event = {
                        "line": sal.line,
                        "function": f.name(),
                        "depth": max(0, len(names) - 1),
                        "call_stack": names[::-1],
                        "variables": vs,
                        "objects": objects,
                        "references": refs,
                        "objects_truncated": any(
                            len(o["attributes"]) >= 40
                            for o in objects.values()
                        ),
                    }

                    out.write(json.dumps(event) + "\n")
                    out.flush()

                # Advance execution.
                try:

                    gdb.execute(
                        "step" if is_user_code else "finish",
                        to_string=True,
                    )

                except gdb.error:
                    break

                if not gdb.selected_inferior().threads():
                    break


Trace()