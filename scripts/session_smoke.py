"""Run with ALGOTRACE_SESSION_SECRET enabled on the local backend."""
import os, http.cookiejar, json, urllib.request, urllib.error, time
base=os.environ.get('ALGOTRACE_TEST_BASE','http://127.0.0.1:8080')
def client(): return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
def req(c,path,body=None):
    with c.open(urllib.request.Request(base+path,data=None if body is None else json.dumps(body).encode(),headers={'Content-Type':'application/json'}),timeout=15) as r:return json.load(r)
a,b=client(),client()
j=req(a,'/execute',{'code':'print(55)','language':'python','mode':'trace'})['job_id']
for _ in range(60):
    job=req(a,'/jobs/'+j)
    if job['status'] not in ('queued','running'):break
    time.sleep(.5)
assert job['status']=='completed' and job['stdout'].strip()=='55',job
assert req(a,'/jobs/'+j+'/trace')['events']
assert any(x['id']==j for x in req(a,'/jobs/history'))
for path in ['/jobs/'+j,'/jobs/'+j+'/trace','/jobs/'+j+'/cancel']:
    try:req(b,path,{} if path.endswith('/cancel') else None)
    except urllib.error.HTTPError as e:assert e.code==404,e
    else:raise AssertionError('cross-session access: '+path)
assert not any(x['id']==j for x in req(b,'/jobs/history'))
print('PASS: execution, trace, history and cross-session isolation')
