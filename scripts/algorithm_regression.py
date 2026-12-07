"""Cross-language trace contracts. Docker by default; --local for Python/JS/Java.
A passing case verifies trace evidence, not browser rendering or exact semantics.
"""
import argparse, json, pathlib, subprocess, sys, tempfile, shutil
ROOT = pathlib.Path(__file__).resolve().parents[1]
LANGS = ('python','javascript','c','cpp','java')

def source(lang, body, helper=''):
    if lang in ('python','javascript'): return helper+'\n'+body
    if lang=='java': return 'class Main {\n'+helper+'\npublic static void main(String[] args){\n'+body+'\n}}'
    return '#include <stdio.h>\n'+helper+'\nint main(){\n'+body+'\nreturn 0;\n}'

def cases(lang):
    py=lang=='python'; js=lang=='javascript'; java=lang=='java'
    decl='let ' if js else 'int '
    arr='a=[3,1,2]' if py else 'let a=[3,1,2];' if js else 'int[] a={3,1,2};' if java else 'int a[]={3,1,2};'
    def out(x): return f'print({x})' if py else f'console.log({x});' if js else f'System.out.println({x});' if java else f'printf("%d\\n",{x});'
    sort='for i in range(3):\n for j in range(2):\n  if a[j]>a[j+1]:\n   t=a[j]\n   a[j]=a[j+1]\n   a[j+1]=t' if py else f'for({decl}i=0;i<3;i++){{\nfor({decl}j=0;j<2;j++){{\nif(a[j]>a[j+1]){{\n{decl}t=a[j];\na[j]=a[j+1];\na[j+1]=t;\n}}\n}}\n}}'
    yield 'bubble_sort',source(lang,arr+'\n'+sort+'\n'+out('a[0]*100+a[1]*10+a[2]')),'123',lambda es:any(e.get('variables',{}).get('a')==[1,2,3] for e in es)
    search='lo=0\nhi=2\nfound=-1\nwhile lo<=hi:\n mid=(lo+hi)//2\n if a[mid]==3:\n  found=mid\n  break\n if a[mid]<3: lo=mid+1\n else: hi=mid-1' if py else f'{decl}lo=0,hi=2,found=-1;\nwhile(lo<=hi){{\n{decl}mid='+('Math.floor((lo+hi)/2)' if js else '(lo+hi)/2')+';\nif(a[mid]==3){\nfound=mid;\nbreak;\n}\nif(a[mid]<3)lo=mid+1;else hi=mid-1;\n}'
    yield 'binary_search',source(lang,arr.replace('3,1,2','1,2,3')+'\n'+search+'\n'+out('found')),'2',lambda es:any(e.get('variables',{}).get('found')==2 for e in es)
    helper='def fib(n):\n if n<2:return n\n return fib(n-1)+fib(n-2)' if py else ('function ' if js else 'static int ' if java else 'int ')+('fib(n)' if js else 'fib(int n)')+'{\nif(n<2)return n;\nreturn fib(n-1)+fib(n-2);\n}'
    yield 'fibonacci',source(lang,out('fib(5)'),helper),'5',lambda es:sum(e.get('event')=='function_call' and e.get('function')=='fib' for e in es)>=10 and any(e.get('depth',0)>=3 for e in es)
    if py:
        yield 'main_guard_recursion', 'def recursive_sum(n):\n if n == 1: return 1\n return n + recursive_sum(n-1)\nif __name__ == "__main__":\n print(recursive_sum(5))', '15', lambda es: [e.get('return_value') for e in es if e.get('event')=='function_return' and e.get('function')=='recursive_sum']==[1,3,6,10,15]
    if py: body='class Node:\n def __init__(self,v):\n  self.value=v\n  self.next=None\na=Node(1)\nb=Node(2)\na.next=b\nb.next=a\nalias=a\nprint(alias.value)'; helper=''
    elif js: body='let a={value:1,next:null};\nlet b={value:2,next:null};\na.next=b;\nb.next=a;\nlet alias=a;\nconsole.log(alias.value);';helper=''
    elif java: helper='static class Node { int value; Node next; Node(int v){value=v;} }';body='Node a=new Node(1);\nNode b=new Node(2);\na.next=b;\nb.next=a;\nNode alias=a;\nSystem.out.println(alias.value);'
    else: helper='struct Node { int value; struct Node *next; };';body='struct Node x={1,0}, y={2,0};\nstruct Node *a=&x, *b=&y;\na->next=b;\nb->next=a;\nstruct Node *alias=a;\nprintf("%d\\n",alias->value);'
    def cycle(es):
        for e in es:
            r=e.get('references',{}); o=e.get('objects',{}); a=r.get('a'); b=r.get('b')
            if a and b and a!=b and r.get('alias')==a and o.get(a,{}).get('attributes',{}).get('next')=={'$ref':b} and o.get(b,{}).get('attributes',{}).get('next')=={'$ref':a}: return True
        return False
    yield 'linked_cycle',source(lang,body,helper),'1',cycle

    def collection(kind, count):
        return lambda es:any(o.get('type')==kind and o.get('collection_size')==count and len(o.get('attributes',{}))==count for e in es for o in e.get('objects',{}).values())
    if java:
        yield 'hash_map',source(lang,'java.util.HashMap<String,Integer> m=new java.util.HashMap<>();\nm.put("a",1);\nm.put("b",2);\nSystem.out.println(m.size());'),'2',collection('dict',2)
        yield 'hash_set',source(lang,'java.util.HashSet<Integer> s=new java.util.HashSet<>();\ns.add(1);\ns.add(2);\nSystem.out.println(s.size());'),'2',collection('set',2)
    if js:
        yield 'map',source(lang,'let m=new Map();\nm.set("a",1);\nm.set("b",2);\nconsole.log(m.size);'),'2',collection('dict',2)
        yield 'set',source(lang,'let s=new Set();\ns.add(1);\ns.add(2);\nconsole.log(s.size);'),'2',collection('set',2)
    if lang=='cpp':
        yield 'vector',source(lang,'std::vector<int> a;\na.push_back(1);\na.push_back(2);\nprintf("%d\\n",(int)a.size());','#include <vector>'),'2',collection('list',2)
        yield 'heap',source(lang,'std::priority_queue<int> a;\na.push(1);\na.push(2);\nprintf("%d\\n",(int)a.size());','#include <queue>'),'2',collection('heap',2)
        for name,header,decl,actions,kind in [
            ('stack','stack','std::stack<int> a;','a.push(1);\na.push(2);','stack'),
            ('queue','queue','std::queue<int> a;','a.push(1);\na.push(2);','queue'),
            ('deque','deque','std::deque<int> a;','a.push_back(1);\na.push_front(2);','deque'),
            ('ordered_map','map','std::map<int,int> a;','a[1]=10;\na[2]=20;','dict'),
            ('ordered_set','set','std::set<int> a;','a.insert(1);\na.insert(2);','set')]:
            yield name,source(lang,decl+'\n'+actions+'\nprintf("%d\\n",(int)a.size());','#include <'+header+'>'),'2',collection(kind,2)
    if lang in ('c','cpp'):
        yield 'return_value',source(lang,out('twice(5)'),'int twice(int n){\nreturn n*2;\n}'),'10',lambda es:any(e.get('event')=='function_return' and e.get('function')=='twice' and e.get('return_value')==10 for e in es)

def command(lang,local,tmp):
    if local:
        if lang=='python':return [sys.executable,str(ROOT/'internal/tracer/runner.py')]
        if lang=='javascript':return ['node',str(ROOT/'internal/js-tracer/runner.cjs')]
        return [sys.executable,str(tmp/'runner.py'),'java']
    image={'python':'algotrace-python:dev','javascript':'algotrace-javascript:dev'}.get(lang,'algotrace-compiled-tracer:dev')
    compiled=lang in ('c','cpp','java')
    return ['docker','run','--rm','-i','--network=none','--memory=512m' if compiled else '--memory=128m','--cpus=0.5','--pids-limit=64','--read-only','--tmpfs=/tmp:rw,exec,nosuid,nodev,size=64m' if compiled else '--tmpfs=/tmp:rw,noexec,nosuid,size=16m','--user=65534:65534','--cap-drop=ALL','--security-opt=no-new-privileges',image]+([lang] if compiled else [])

def main():
    p=argparse.ArgumentParser();p.add_argument('--local',action='store_true');p.add_argument('--language',choices=LANGS,action='append');args=p.parse_args()
    langs=args.language or (['python','javascript','java'] if args.local else LANGS)
    if args.local and any(x in ('c','cpp') for x in langs):p.error('C/C++ require Docker mode')
    failures=[];passed=0
    with tempfile.TemporaryDirectory() as d:
        tmp=pathlib.Path(d)
        if args.local and 'java' in langs:
            for name in ('TraceJava.java','runner.py','java_entry.py'):shutil.copy(ROOT/'internal/compiled-tracer'/name,tmp/name)
            subprocess.run(['javac',str(tmp/'TraceJava.java')],check=True)
        for lang in langs:
            for name,code,expected,evidence in cases(lang):
                try:
                    r=subprocess.run(command(lang,args.local,tmp),input=code,text=True,capture_output=True,timeout=40,check=True); t=json.loads(r.stdout)
                    assert t['status']=='completed',t.get('error') or t.get('limit')
                    assert t['stdout'].strip()==expected,repr(t['stdout'])
                    es=t['events'];assert es and len(es)==t['total_steps'],'invalid event count'
                    assert evidence(es),'missing required trace evidence'
                    passed+=1;print(f'PASS {lang}/{name}',flush=True)
                except Exception as e:failures.append((lang,name,str(e)));print(f'FAIL {lang}/{name}: {e}',flush=True)
    print(f'{passed} passed, {len(failures)} failed');return bool(failures)
if __name__=='__main__':sys.exit(main())
