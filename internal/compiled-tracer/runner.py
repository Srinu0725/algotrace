import json,sys,subprocess,os,tempfile
from pathlib import Path
from java_entry import compile_java
lang=sys.argv[1]; events=[]; error=None;limit=None;stdout='';stderr=''
def run(args):return subprocess.run(args,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=12)
def read(p):
 try:
  with open(p,'rb') as f:return f.read(1048577).decode('utf-8','replace')
 except FileNotFoundError:return ''
try:
 if lang=='java':
  root=Path(tempfile.mkdtemp(prefix='algotrace-java-'))
  entry=compile_java(sys.stdin.buffer.read(65536).decode('utf-8'),root)
  r=run(['java','-Xmx96m','-cp',str(Path(__file__).resolve().parent),'TraceJava',entry,str(root)]);stdout=r.stdout.decode(errors='replace');lines=r.stderr.decode(errors='replace').splitlines();raw=[x[16:] for x in lines if x.startswith('ALGOTRACE_EVENT ')];stderr='\n'.join(x for x in lines if not x.startswith('ALGOTRACE_EVENT '))
 else:
  path='/tmp/'+{'c':'main.c','cpp':'main.cpp'}[lang]
  with open(path,'wb') as f:f.write(sys.stdin.buffer.read(65536))
  r=run(['gcc' if lang=='c' else 'g++','-g','-O0',path,'-o','/tmp/program'])
  if r.returncode:raise RuntimeError(r.stderr.decode(errors='replace')[:4096])
  r=run(['gdb','-nx','-batch','-ex','source /opt/tracer/gdb_trace.py','-ex','algotrace','/tmp/program']);stdout=read('/tmp/program.out');stderr=read('/tmp/program.err');raw=[];raw_size=0
  with open('/tmp/events','rb') as f:
   for line in f:
    if len(line)>1024*1024 or raw_size+len(line)>5*1024*1024:
     limit='maximum_trace_size_exceeded';break
    raw.append(line.decode('utf-8'));raw_size+=len(line)
 if not raw:raise RuntimeError('Debugger produced no events: '+r.stderr.decode(errors='replace')[:2048])
 previous=[];size=0
 def emit(e):
  global size,limit
  e=dict(e,step=len(events)+1);n=len(json.dumps(e).encode())
  if size+n>5*1024*1024 or len(events)>=10000:limit='maximum_trace_size_exceeded';return
  events.append(e);size+=n
 for line in raw:
  e=json.loads(line);names=e['call_stack'];common=0
  while common<min(len(previous),len(names)) and previous[common]['function']==names[common]:common+=1
  for old in reversed(previous[common:]):emit(dict(old,event='function_return'))
  current=previous[:common]
  for i in range(common,len(names)):
   frame=dict(e,function=names[i],depth=i,call_stack=names[:i+1],variables=e['variables'] if i==len(names)-1 else {})
   emit(dict(frame,event='function_call',arguments=frame['variables']));current.append(frame)
  if not current:continue
  prev=current[-1]['variables'];v=e['variables']
  # Snapshot differences are not proof of individual reads or comparisons.
  # Existing changes drive the shared array mutation highlights.
  emit(dict(e,event='line',changes=[dict(type='variable_created',name=k,value=x) if k not in prev else dict(type='array_updated' if isinstance(x,list) else 'variable_updated',name=k,old_value=prev[k],new_value=x) for k,x in v.items() if k not in prev or prev[k]!=x]))
  current[-1]=e;previous=current
  if e.get('method_exit'):
   emit(dict(e,event='function_return'));previous=current[:-1]
  if len(events)>=10000 or size>=5*1024*1024:break
 if r.returncode==124:limit='maximum_steps_exceeded'
 elif r.returncode:
  diagnostic = r.stderr.decode(errors='replace')
  debugger_output = r.stdout.decode(errors='replace')

  raise RuntimeError(
   f"Debugger exit code: {r.returncode}\n"
   f"GDB stderr:\n{diagnostic[-4096:]}\n"
   f"GDB stdout:\n{debugger_output[-2048:]}\n"
   f"Program stderr:\n{stderr[-2048:]}"
  )
except subprocess.TimeoutExpired:limit='maximum_execution_time_exceeded'
except Exception as e:error=dict(type='TraceError',message=str(e),line=None,function='')
print(json.dumps(dict(status='limit_reached' if limit else 'failed' if error else 'completed',limit=limit,error=error,stdout=stdout[:1048576],stderr=stderr[:1048576],stdout_truncated=len(stdout)>1048576,stderr_truncated=len(stderr)>1048576,total_steps=len(events),trace_size_bytes=len(json.dumps(events).encode()),events=events)))
