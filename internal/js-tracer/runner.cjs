// Native V8 debugger adapter. Debuggee and controller are separate processes.
const fs = require('node:fs');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const path = '/tmp/algotrace-user.cjs';
const events = []; let bytes = 0, limit = null, error = null;
let stdout = '', stderr = '', stdout_truncated = false, stderr_truncated = false;
const cap = 1024*1024;
function output(kind, chunk) {
  const old = kind === 'stdout' ? stdout : stderr;
  const combined = old + chunk.toString();
  if (kind === 'stdout') { stdout = combined.slice(0,cap); stdout_truncated ||= combined.length > cap; }
  else { stderr = combined.slice(0,cap); stderr_truncated ||= combined.length > cap; }
}
async function main() {
  fs.writeFileSync(path, fs.readFileSync(0));
  const child = spawn(process.execPath,['--inspect-brk=127.0.0.1:0','--max-old-space-size=32',path],{stdio:['ignore','pipe','pipe']});
  const done = once(child,'exit');
  let ws; const timer = setTimeout(()=>{limit='maximum_execution_time_exceeded';child.kill('SIGKILL');ws?.close();},10000);
  try {
    child.stdout.on('data',c=>output('stdout',c));
    const url = await new Promise((resolve,reject)=>{
      let buffer=''; child.stderr.on('data',c=>{buffer+=c.toString(); const lines=buffer.split('\n');buffer=lines.pop();for(const line of lines){const m=line.match(/Debugger listening on (ws:\/\/\S+)/);if(m)resolve(m[1]);else if(!/^(For help, see:|Debugger attached\.|Waiting for the debugger to disconnect)/.test(line))output('stderr',line+'\n');}});child.once('exit',()=>reject(new Error('Debugger exited before connection')));child.once('error',reject);
    });
    ws=new WebSocket(url); await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
    let seq=0;const pending=new Map(), scripts=new Map();let previous=[];let finished=false;
    const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
    const closed=new Promise(resolve=>ws.addEventListener('close',()=>{for(const p of pending.values())p.reject(new Error('Debugger disconnected'));pending.clear();resolve();},{once:true}));
    function add(frame,event,variables,stack,extra={}) {
      const item={step:events.length+1,line:frame.location.lineNumber+1,event,function:frame.functionName||'<module>',depth:stack.length-1,call_stack:stack,variables,...extra};
      const size=Buffer.byteLength(JSON.stringify(item));if(events.length>=10000||bytes+size>5*1024*1024){limit='maximum_trace_size_exceeded';return;}events.push(item);bytes+=size;
    }
    async function value(v,depth,budget){if(!v||v.subtype==='null')return null;if(v.type==='undefined')return '<undefined>';if(v.type==='bigint'||v.unserializableValue)return v.unserializableValue||'<bigint>';if(v.type!=='object'||v.subtype==='null')return typeof v.value==='string'?v.value.slice(0,256):v.value??`<${v.type}>`;if(!v.objectId||depth>=3||budget.n--<=0)return '<object>';const p=await send('Runtime.getProperties',{objectId:v.objectId,ownProperties:true});const arr=v.subtype==='array';const result=arr?[]:Object.create(null);for(const prop of p.result.slice(0,40)){if(!prop.value||prop.name==='length'||(!arr&&!prop.enumerable))continue;if(arr&&!/^\d+$/.test(prop.name))continue;if(budget.n--<=0)break;if(arr){const i=Number(prop.name);if(i>=40)continue;result[i]=await value(prop.value,depth+1,budget);}else result[prop.name]=await value(prop.value,depth+1,budget);}return result;}
    // Identity registry lives in the debuggee, not in transient CDP handles.
    // Best effort for ordinary synchronous programs; never invoke property getters.
    const registryKey = '__algotrace_identity_' + require('node:crypto').randomBytes(16).toString('hex');
    async function graph(v,g,depth=0){
      if(!v || v.type!=='object' || v.subtype==='null' || !v.objectId)return value(v,0,{n:40});
      if(depth>=8 || g.budget--<=0){g.truncated=true;return {$truncated:true};}
      const r=await send('Runtime.callFunctionOn',{objectId:v.objectId,functionDeclaration:`function(key){let registry=globalThis[key];if(!registry){registry={ids:new WeakMap(),next:0};Object.defineProperty(globalThis,key,{value:registry,configurable:true});}if(!registry.ids.has(this))registry.ids.set(this,++registry.next);return registry.ids.get(this);}`,arguments:[{value:registryKey}],returnByValue:true,silent:true});
      if(r.exceptionDetails || !Number.isInteger(r.result?.value)){g.truncated=true;return {$truncated:true};}
      const id='js_'+r.result.value;if(Object.hasOwn(g.objects,id))return {$ref:id};
      if(Object.keys(g.objects).length>=100){g.truncated=true;return {$truncated:true};}
      const arr=v.subtype==='array', attrs=Object.create(null), obj={type:arr?'list':(v.className||'Object'),attributes:attrs};g.objects[id]=obj;
      const p=await send('Runtime.getProperties',{objectId:v.objectId,ownProperties:true});
      // V8 exposes collection entries through debugger internal properties, without calling user methods.
      if(v.subtype==='map'||v.subtype==='set'){
        obj.type=v.subtype==='map'?'dict':'set';
        const entries=p.internalProperties?.find(x=>x.name==='[[Entries]]')?.value;
        if(!entries?.objectId){g.truncated=true;return {$ref:id};}
        const ep=await send('Runtime.getProperties',{objectId:entries.objectId,ownProperties:true});
        const items=ep.result.filter(x=>/^\d+$/.test(x.name)&&x.value?.objectId);
        obj.collection_size=ep.result.find(x=>x.name==='length')?.value?.value??items.length;
        if(obj.collection_size>40)g.truncated=true;
        for(const item of items.slice(0,40)){
          const fields=await send('Runtime.getProperties',{objectId:item.value.objectId,ownProperties:true});
          const key=fields.result.find(x=>x.name==='key')?.value;
          const val=fields.result.find(x=>x.name==='value')?.value;
          if(!val){g.truncated=true;continue;}
          if(v.subtype==='set')attrs[item.name]=await graph(val,g,depth+1);
          else {const k=await graph(key,g,depth+1);attrs[JSON.stringify(k)]=await graph(val,g,depth+1);}
        }
        return {$ref:id};
      }
      if(arr)obj.collection_size=p.result.find(x=>x.name==='length')?.value?.value??0;
      const props=p.result.filter(x=>x.value && (arr?/^(0|[1-9]\d*)$/.test(x.name):x.enumerable));
      if(props.length>40)g.truncated=true;
      for(const prop of props.slice(0,40))attrs[prop.name]=await graph(prop.value,g,depth+1);
      return {$ref:id};
    }
    async function snapshot(f,g){const vars=Object.create(null),budget={n:150};for(const scope of f.scopeChain){if(!['local','block','closure','script'].includes(scope.type))continue;const p=await send('Runtime.getProperties',{objectId:scope.object.objectId,ownProperties:true});for(const prop of p.result.slice(0,60)){if(['exports','require','module','__filename','__dirname'].includes(prop.name)||!prop.value||prop.value.type==='function'||Object.hasOwn(vars,prop.name)||budget.n--<=0)continue;vars[prop.name]=await value(prop.value,0,budget);if(g && prop.value.type==='object' && prop.value.subtype!=='null'){const ref=await graph(prop.value,g);if(ref?.$ref)g.references[prop.name]=ref.$ref;}}}return vars;}
    async function paused(p){const frames=p.callFrames.filter(f=>(scripts.get(f.location.scriptId)||'').endsWith('/algotrace-user.cjs')).reverse();if(!frames.length){await send('Debugger.resume');return;}if(p.callFrames[0].location.scriptId!==frames.at(-1).location.scriptId){await send('Debugger.stepOut');return;}const names=frames.map(f=>f.functionName||'<module>');let common=0;while(common<previous.length&&common<frames.length&&previous[common].name===names[common])common++;for(let i=previous.length-1;i>=common;i--){const old=previous[i];add(old.frame,'function_return',old.vars,previous.slice(0,i+1).map(x=>x.name),old.returnValue===undefined?{}:{return_value:old.returnValue});}const next=[];for(let i=0;i<frames.length;i++){const f=frames[i];const g={objects:Object.create(null),references:Object.create(null),budget:300,truncated:false};const vars=await snapshot(f,i===frames.length-1?g:null);next.push({name:names[i],frame:f,vars,g,returnValue:f.returnValue?await value(f.returnValue,0,{n:150}):undefined});if(i>=common)add(f,'function_call',vars,names.slice(0,i+1),{arguments:vars});}const top=next.at(-1),old=common===names.length?(previous[names.length-1]?.vars||{}):{};const changes=[];for(const [name,v] of Object.entries(top.vars)){if(!Object.hasOwn(old,name))changes.push({type:'variable_created',name,value:v});else if(JSON.stringify(old[name])!==JSON.stringify(v))changes.push({type:Array.isArray(v)&&Array.isArray(old[name])?'array_updated':'variable_updated',name,old_value:old[name],new_value:v});}add(top.frame,'line',top.vars,names,{changes,objects:top.g.objects,references:top.g.references,objects_truncated:top.g.truncated});previous=next;if(p.reason==='exception'){error={type:'JavaScriptError',message:String(p.data?.description||'Uncaught exception').slice(0,4096),line:top.frame.location.lineNumber+1,function:top.name};}if(limit){child.kill('SIGKILL');ws.close();return;}await send('Debugger.stepInto');}
    ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);if(p)m.error?p.reject(new Error(m.error.message)):p.resolve(m.result);return;}if(m.method==='Debugger.scriptParsed')scripts.set(m.params.scriptId,m.params.url);if(m.method==='Debugger.paused')paused(m.params).catch(e=>{if(!limit)error={type:'TracerError',message:String(e),line:null,function:''};child.kill('SIGKILL');ws.close();});if(m.method==='Runtime.executionContextDestroyed'&&!finished){finished=true;ws.close();}});
    await send('Runtime.enable');await send('Debugger.enable');await send('Debugger.setBlackboxPatterns',{patterns:['^node:','^internal/']});await send('Debugger.setPauseOnExceptions',{state:'uncaught'});await send('Runtime.runIfWaitingForDebugger');
    // Node waits for debugger detachment at exit; detect its diagnostic as well.
    child.stderr.on('data',c=>{if(c.toString().includes('Waiting for the debugger to disconnect'))ws.close();});
    await Promise.race([done,closed]);ws.close();const [exitCode]=await done;if(exitCode!==0&&!limit&&!error)error={type:'JavaScriptError',message:stderr.slice(0,4096)||`Process exited ${exitCode}`,line:null,function:''};
  } finally {clearTimeout(timer);child.kill();ws?.close();}
}
main().catch(e=>{if(!limit)error={type:'TracerError',message:String(e),line:null,function:''};}).finally(()=>{process.stdout.write(JSON.stringify({status:limit?'limit_reached':error?'failed':'completed',limit,error,stdout,stderr,stdout_truncated,stderr_truncated,total_steps:events.length,trace_size_bytes:bytes,events}));});
