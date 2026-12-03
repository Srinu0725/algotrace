# Native object tracking update

Java JDI snapshots now emit the existing `objects` and `references` trace fields. Object IDs use JDI uniqueID, preserving aliases and cycles during an execution. Instance fields and array elements are inspected without invoking debuggee methods. Capture is limited to 100 objects, depth 8 and 40 fields/elements per object; incomplete captures are marked. Java arrays retain the previous inline representation for existing array views. Existing linked-list/tree detectors recognize conventional next/left/right fields; arbitrary collection internals are not interpreted as logical collections.

JavaScript null values now serialize as JSON null. An attempted remote-handle identity implementation was rejected because V8 invalidates handles across pauses; it is not included. C/C++ pointer identity and JavaScript stable identity remain outstanding. No public sandbox hardening is included.

Verified locally: 44 Python tests, 3 existing JS tests, JS null smoke test, Java JDI alias/cycle/tree regression. GDB, Docker and full frontend/backend builds not verified.
