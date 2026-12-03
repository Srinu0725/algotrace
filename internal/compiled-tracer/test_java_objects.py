"""Native JDI regression; requires javac and java on PATH."""
import json, pathlib, subprocess, tempfile, unittest, shutil
ROOT=pathlib.Path(__file__).resolve().parent
@unittest.skipUnless(shutil.which('javac') and shutil.which('java'),'JDK required')
class JavaObjects(unittest.TestCase):
 def test_alias_cycle_tree(self):
  with tempfile.TemporaryDirectory() as tmp:
   p=pathlib.Path(tmp)
   for name in ('TraceJava.java','runner.py','java_entry.py'):shutil.copy(ROOT/name,p/name)
   subprocess.run(['javac','TraceJava.java'],cwd=p,check=True)
   code='''class Main { static class Node { int value; Node next,left,right; Node(int v){value=v;} } public static void main(String[] args){
Node a=new Node(1);
Node b=new Node(2);
Node alias=a;
a.next=b;
b.next=a;
a.left=b;
System.out.println(alias.value);
}}'''
   r=subprocess.run(['python3','runner.py','java'],cwd=p,input=code,text=True,capture_output=True,check=True,timeout=25)
   trace=json.loads(r.stdout);self.assertEqual(trace['status'],'completed',trace.get('error'))
   self.assertEqual(trace['stdout'].strip(),'1')
   snapshots=[e for e in trace['events'] if 'alias' in e.get('references',{})];self.assertTrue(snapshots)
   e=snapshots[-1];refs=e['references'];self.assertEqual(refs['a'],refs['alias']);a,b=refs['a'],refs['b'];objs=e['objects'];self.assertEqual(objs[a]['attributes']['next'],{'$ref':b});self.assertEqual(objs[b]['attributes']['next'],{'$ref':a});self.assertEqual(objs[a]['attributes']['left'],{'$ref':b});self.assertIsNone(objs[b]['attributes']['right']);self.assertTrue(all(x['references']['a']==a for x in snapshots))
 def test_arraylist(self):
  with tempfile.TemporaryDirectory() as tmp:
   p=pathlib.Path(tmp)
   for name in ('TraceJava.java','runner.py','java_entry.py'):shutil.copy(ROOT/name,p/name)
   subprocess.run(['javac','TraceJava.java'],cwd=p,check=True)
   code="""import java.util.ArrayList;
class Main { public static void main(String[] args){
ArrayList<String> a=new ArrayList<>();
a.add("first");
a.add("second");
System.out.println(a.size());
}}"""
   r=subprocess.run(['python3','runner.py','java'],cwd=p,input=code,text=True,capture_output=True,check=True,timeout=25)
   trace=json.loads(r.stdout);self.assertEqual(trace['status'],'completed',trace.get('error'))
   self.assertTrue(any(e.get('variables',{}).get('a')==['first','second'] and e['objects'][e['references']['a']]['collection_size']==2 for e in trace['events']))
if __name__=='__main__':unittest.main()
