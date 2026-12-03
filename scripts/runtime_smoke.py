"""Fail closed when a native runtime cannot produce an actual trace."""
import json
import subprocess

cases = {
    'c': '#include <stdio.h>\nint main(){\nint a[2]={2,1};\na[0]=1;\nprintf("%d\\n",a[0]);\nreturn 0;\n}',
    'cpp': '#include <iostream>\nint main(){\nint a[2]={2,1};\na[0]=1;\nstd::cout<<a[0]<<"\\n";\nreturn 0;\n}',
    'java': 'class Main { public static void main(String[] args){\nint[] a={2,1};\na[0]=1;\nSystem.out.println(a[0]);\n}}',
    'javascript': 'let a=[2,1];\na[0]=1;\nconsole.log(a[0]);',
}
for lang, source in cases.items():
    js = lang == 'javascript'
    image = 'algotrace-javascript:dev' if js else 'algotrace-compiled-tracer:dev'
    cmd = ['docker','run','--rm','-i','--network=none','--memory=128m' if js else '--memory=512m','--cpus=0.5','--pids-limit=64','--read-only','--tmpfs=/tmp:rw,noexec,nosuid,size=16m' if js else '--tmpfs=/tmp:rw,exec,nosuid,nodev,size=64m','--user=65534:65534','--cap-drop=ALL','--security-opt=no-new-privileges',image] + ([] if js else [lang])
    result = subprocess.run(cmd,input=source,text=True,capture_output=True,timeout=35,check=True)
    trace=json.loads(result.stdout)
    assert trace['status']=='completed', (lang,trace.get('error'))
    assert trace['stdout'].strip()=='1', (lang,trace['stdout'])
    assert any(e.get('variables',{}).get('a')==[1,1] for e in trace['events']), lang
    print(lang, 'native array mutation verified')
