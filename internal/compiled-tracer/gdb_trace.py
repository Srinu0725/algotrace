import gdb,json
class ReturnStop(gdb.FinishBreakpoint):
    def __init__(self, frame, active, key, tracer, pending):
        super().__init__(frame, internal=True)

        self.active = active
        self.key = key
        self.tracer = tracer
        self.pending_returns = pending
        self.snapshot = {}

    def stop(self):
        self.active.pop(self.key, None)

        event = dict(self.snapshot)
        event["method_exit"] = True

        try:
            value = self.return_value

            if value is not None:
                event["return_value"] = self.tracer.value(value)
            else:
                gdb.write(
                    "Return value unavailable\n",
                    gdb.STDERR
                )

        except Exception as exc:
            gdb.write(
                f"Return capture failed: {exc}\n",
                gdb.STDERR
            )

        self.pending_returns.append(event)

        return True

    def out_of_scope(self):
        self.active.pop(self.key, None)
class Trace(gdb.Command):
 def __init__(self): super().__init__('algotrace',gdb.COMMAND_USER)
 def vector(self,v):
  t=v.type.strip_typedefs()
  if not str(t).startswith('std::vector<'):return None
  try:
   impl=v['_M_impl'];start=impl['_M_start'];end=impl['_M_finish'];n=int(end-start)
   if n<0 or n>10000000:return None
   return n,[self.value((start+i).dereference(),1) for i in range(min(n,40))]
  except (gdb.error,TypeError,ValueError):return None
 def value(self,v,d=0):
  t=v.type.strip_typedefs()
  if v.is_optimized_out:return '<optimized out>'
  if d==0:
   vector=self.vector(v)
   if vector is not None:return vector[1]
  if t.code==gdb.TYPE_CODE_ARRAY and d<2:
   lo,hi=t.range();return [self.value(v[i],d+1) for i in range(lo,min(hi+1,lo+40))]
  if t.code in (gdb.TYPE_CODE_INT,gdb.TYPE_CODE_BOOL,gdb.TYPE_CODE_ENUM):return int(v)
  if t.code==gdb.TYPE_CODE_FLT:
   import math
   n=float(v);return n if math.isfinite(n) else str(n)
  return str(t)
 def graph(self,v,objects,depth=0):
  t=v.type.strip_typedefs()
  if t.code==gdb.TYPE_CODE_PTR:
   if int(v)==0:return None
   if t.target().strip_typedefs().code!=gdb.TYPE_CODE_STRUCT:return '<pointer>'
   try:v=v.dereference();t=v.type.strip_typedefs()
   except gdb.error:return {'$truncated':True}
  if t.code!=gdb.TYPE_CODE_STRUCT:return self.value(v)
  if v.address is None:return {'$truncated':True}
  # Address identity is only valid while storage remains allocated.
  key='native_'+str(int(v.address))+'_'+str(t)
  if key in objects:return {'$ref':key}
  if depth>=8 or len(objects)>=100:return {'$truncated':True}
  attrs={};objects[key]={'type':str(t),'attributes':attrs}
  kind=None;data=None
  if str(t).startswith('std::vector<'):kind='list';data=self.vector(v)
  elif str(t).startswith(('std::stack<','std::queue<','std::priority_queue<')):
   kind='heap' if str(t).startswith('std::priority_queue<') else 'stack' if str(t).startswith('std::stack<') else 'queue'
   try:data=self.vector(v['c'])
   except (gdb.error,TypeError,ValueError):pass
  if data is not None:
   n,items=data;objects[key].update(type=kind,collection_size=n)
   attrs.update({str(i):x for i,x in enumerate(items)})
   return {'$ref':key}
  for field in t.fields()[:40]:
   if not field.name or field.is_base_class:continue
   try:attrs[field.name]=self.graph(v[field.name],objects,depth+1)
   except (gdb.error,ValueError,TypeError):attrs[field.name]={'$truncated':True}
  return {'$ref':key}
 def invoke(self,arg,tty):
  gdb.execute('set disable-randomization off');gdb.execute('set pagination off');gdb.execute('set confirm off');gdb.execute('start > /tmp/program.out 2> /tmp/program.err')
  active_returns={};pending=[]
  with open('/tmp/events','w') as out:
   for i in range(10000):
    for event in pending:out.write(json.dumps(event)+'\n')
    pending.clear()
    if not gdb.selected_inferior().threads():break
    f=gdb.newest_frame();sal=f.find_sal();names=[];p=f
    while p:
     if p.find_sal().symtab and p.find_sal().symtab.filename.startswith('/tmp/main.'):names.append(p.name() or '?')
     p=p.older()
    if sal.symtab and sal.symtab.filename.startswith('/tmp/main.'):
     key=len(names)
     if key>1 and key not in active_returns:
      try:active_returns[key]=ReturnStop(f,active_returns,key,self,pending)
      except (gdb.error,RuntimeError):pass
     vs={};objects={};refs={};b=f.block()
     while b and not b.is_global and not b.is_static:
      for s in b:
       if (s.is_variable or s.is_argument) and s.name not in vs:
        try:
         v=f.read_var(s);vs[s.name]=self.value(v)
         ref=self.graph(v,objects)
         if isinstance(ref,dict) and '$ref' in ref:refs[s.name]=ref['$ref']
        except Exception:pass
      if b and b.function:break
      b=b.superblock if b else None
     snapshot=dict(line=sal.line,function=f.name(),depth=max(0,len(names)-1),call_stack=names[::-1],variables=vs,objects=objects,references=refs,objects_truncated=any(len(o["attributes"])>=40 for o in objects.values()))
     if key in active_returns:active_returns[key].snapshot=snapshot
     out.write(json.dumps(snapshot)+'\n');out.flush()
    try:gdb.execute('step' if sal.symtab and sal.symtab.filename.startswith('/tmp/main.') else 'finish',to_string=True)
    except gdb.error:break
    if not gdb.selected_inferior().threads():break
Trace()

