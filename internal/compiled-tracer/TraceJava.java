import com.sun.jdi.*;
import com.sun.jdi.event.*;
import com.sun.jdi.request.*;
import java.util.*;
public class TraceJava {
 static String q(String s){return "\""+s.replace("\\","\\\\").replace("\"","\\\"").replace("\n","\\n").replace("\r","\\r").replace("\t","\\t").replaceAll("[\\x00-\\x1f]", "?")+"\"";}
 static String val(Value v,int d){if(v==null)return "null";if(v instanceof StringReference s)return q(s.value().substring(0,Math.min(256,s.value().length())));if(v instanceof CharValue)return q(v.toString());if(v instanceof PrimitiveValue)return v.toString().matches("NaN|.*Infinity")?q(v.toString()):v.toString();if(v instanceof ArrayReference a && d<2){var x=new StringJoiner(",","[","]");for(Value t:a.getValues(0,Math.min(a.length(),40)))x.add(val(t,d+1));return x.toString();}if(v instanceof ObjectReference o && d<2 && o.referenceType().name().equals("java.util.ArrayList")){Value count=o.getValue(o.referenceType().fieldByName("size"));Value data=o.getValue(o.referenceType().fieldByName("elementData"));if(count instanceof IntegerValue n && data instanceof ArrayReference a && n.value()>=0 && n.value()<=a.length()){var x=new StringJoiner(",","[","]");for(int i=0;i<Math.min(n.value(),40);i++)x.add(val(a.getValue(i),d+1));return x.toString();}}return q(v.type().name());}
 // JDI uniqueID is stable for the lifetime of a debuggee object.
 static class Snapshot {
  final Map<String,String> objects=new LinkedHashMap<>(), refs=new LinkedHashMap<>();
  boolean truncated=false;
  String capture(Value v,int depth){
   if(!(v instanceof ObjectReference o)||v instanceof StringReference)return val(v,0);
   if(Set.of("java.lang.Integer","java.lang.Long","java.lang.Short","java.lang.Byte","java.lang.Boolean","java.lang.Character","java.lang.Float","java.lang.Double").contains(o.referenceType().name()))return val(o.getValue(o.referenceType().fieldByName("value")),0);
   String id="java_"+o.uniqueID();
   if(objects.containsKey(id))return "{\"$ref\":"+q(id)+"}";
   if(depth>=8||objects.size()>=100){truncated=true;return "{\"$truncated\":true}";}
   objects.put(id,"{}");
   var attrs=new LinkedHashMap<String,String>();String type=o.referenceType().name();String size="";
   if(o instanceof ArrayReference a){type="list";size=",\"collection_size\":"+a.length();if(a.length()>40)truncated=true;int i=0;for(Value x:a.getValues(0,Math.min(a.length(),40)))attrs.put(Integer.toString(i++),capture(x,depth+1));}
   else if(type.equals("java.util.ArrayList")){
    Value count=o.getValue(o.referenceType().fieldByName("size"));
    Value data=o.getValue(o.referenceType().fieldByName("elementData"));
    if(count instanceof IntegerValue n && data instanceof ArrayReference a && n.value()>=0 && n.value()<=a.length()){
     type="list";size=",\"collection_size\":"+n.value();if(n.value()>40)truncated=true;
     for(int i=0;i<Math.min(n.value(),40);i++)attrs.put(Integer.toString(i),capture(a.getValue(i),depth+1));
    }else truncated=true;
   }
   else if(type.equals("java.util.PriorityQueue") || type.equals("java.util.Stack") || type.equals("java.util.Vector")){
    boolean heap=type.equals("java.util.PriorityQueue"), stack=type.equals("java.util.Stack");
    Value count=o.getValue(o.referenceType().fieldByName(heap?"size":"elementCount"));
    Value data=o.getValue(o.referenceType().fieldByName(heap?"queue":"elementData"));
    if(count instanceof IntegerValue n && data instanceof ArrayReference a && n.value()>=0 && n.value()<=a.length()){
     type=heap?"heap":stack?"stack":"list";size=",\"collection_size\":"+n.value();if(n.value()>40)truncated=true;
     for(int i=0;i<Math.min(n.value(),40);i++)attrs.put(Integer.toString(i),capture(a.getValue(i),depth+1));
    }else truncated=true;
   }
   else if(type.equals("java.util.ArrayDeque")){
    Value data=o.getValue(o.referenceType().fieldByName("elements"));
    Value head=o.getValue(o.referenceType().fieldByName("head")), tail=o.getValue(o.referenceType().fieldByName("tail"));
    if(data instanceof ArrayReference a && a.length()>0 && head instanceof IntegerValue h && tail instanceof IntegerValue t && h.value()>=0 && h.value()<a.length() && t.value()>=0 && t.value()<a.length()){
     int n=(t.value()-h.value()+a.length())%a.length();type="deque";size=",\"collection_size\":"+n;if(n>40)truncated=true;
     for(int i=0;i<Math.min(n,40);i++)attrs.put(Integer.toString(i),capture(a.getValue((h.value()+i)%a.length()),depth+1));
    }else truncated=true;
   }
   else if(type.equals("java.util.HashMap") || type.equals("java.util.HashSet")){
    boolean set=type.equals("java.util.HashSet");
    ObjectReference map=set?(ObjectReference)o.getValue(o.referenceType().fieldByName("map")):o;
    int n=((IntegerValue)map.getValue(map.referenceType().fieldByName("size"))).value();
    Value table=map.getValue(map.referenceType().fieldByName("table"));
    type=set?"set":"dict";size=",\"collection_size\":"+n;
    if(n>40)truncated=true;
    if(table instanceof ArrayReference a){
     int scanned=0;var seen=new HashSet<Long>();
     for(int i=0;i<Math.min(a.length(),4096)&&scanned<40;i++){
      Value node=a.getValue(i);
      while(node instanceof ObjectReference entry && scanned<40 && seen.add(entry.uniqueID())){
       Value k=entry.getValue(entry.referenceType().fieldByName("key"));
       String key=capture(k,depth+1);
       if(set)attrs.put(Integer.toString(scanned),key);
       else attrs.put(key,capture(entry.getValue(entry.referenceType().fieldByName("value")),depth+1));
       scanned++;node=entry.getValue(entry.referenceType().fieldByName("next"));
      }
     }
     if(scanned<n)truncated=true;
    }else if(n!=0)truncated=true;
   }
   else {for(Field f:o.referenceType().allFields()){if(f.isStatic()||f.isSynthetic())continue;if(attrs.size()>=40){truncated=true;break;}if(attrs.containsKey(f.name())){truncated=true;continue;}attrs.put(f.name(),capture(o.getValue(f),depth+1));}}
   objects.put(id,"{\"type\":"+q(type)+size+",\"attributes\":"+map(attrs)+"}");return "{\"$ref\":"+q(id)+"}";
  }
  static String map(Map<String,String> m){var j=new StringJoiner(",","{","}");m.forEach((k,v)->j.add(q(k)+":"+v));return j.toString();}
  void root(String name,Value v){if(v instanceof ObjectReference o && !(v instanceof StringReference)){capture(v,0);String id="java_"+o.uniqueID();if(objects.containsKey(id))refs.put(name,q(id));}}
  String json(){return ",\"objects\":"+map(objects)+",\"references\":"+map(refs)+",\"objects_truncated\":"+truncated;}
 }
 public static void main(String[] args)throws Exception{
 var c=Bootstrap.virtualMachineManager().defaultConnector();var a=c.defaultArguments();a.get("main").setValue(args[0]);a.get("options").setValue("-Xmx64m -cp "+args[1]);var vm=c.launch(a);var p=vm.process();new Thread(()->{try{p.getInputStream().transferTo(System.out);}catch(Exception e){}}).start();new Thread(()->{try{p.getErrorStream().transferTo(System.err);}catch(Exception e){}}).start();var m=vm.eventRequestManager();var prep=m.createClassPrepareRequest();prep.addClassFilter(args[0]+"*");prep.enable();var exits=m.createMethodExitRequest();exits.addClassFilter(args[0]+"*");exits.enable();int count=0;try{while(true){var set=vm.eventQueue().remove();for(var e:set){if(e instanceof ClassPrepareEvent ce){for(var l:ce.referenceType().allLineLocations()){var b=m.createBreakpointRequest(l);b.enable();}}if(e instanceof BreakpointEvent || e instanceof MethodExitEvent){var b=(LocatableEvent)e;var frames=b.thread().frames();var names=new ArrayList<String>();for(var f:frames)if(f.location().declaringType().name().startsWith(args[0]))names.add(f.location().method().name());Collections.reverse(names);var f=frames.get(0);var snapshot=new Snapshot();var vars=new StringJoiner(",","{","}");try{for(var v:f.visibleVariables()){Value value=f.getValue(v);vars.add(q(v.name())+":"+val(value,0));snapshot.root(v.name(),value);}}catch(AbsentInformationException ex){}var stack=new StringJoiner(",","[","]");for(var n:names)stack.add(q(n));System.err.println("ALGOTRACE_EVENT "+"{\"line\":"+b.location().lineNumber()+",\"function\":"+q(names.get(names.size()-1))+",\"depth\":"+(names.size()-1)+",\"call_stack\":"+stack+",\"variables\":"+vars+snapshot.json()+(e instanceof MethodExitEvent me && vm.canGetMethodReturnValues() && !me.method().returnTypeName().equals("void") ? ",\"return_value\":"+val(me.returnValue(),0) : "")+(e instanceof MethodExitEvent ? ",\"method_exit\":true" : "")+"}");if(++count>=10000){vm.exit(124);return;}}}set.resume();}}catch(VMDisconnectedException ex){}System.exit(p.waitFor());}
}
