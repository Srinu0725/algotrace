"""Local bounded end-to-end benchmark; requires a running AlgoTrace backend."""
import http.cookiejar, argparse, concurrent.futures, json, time, urllib.request, statistics
p=argparse.ArgumentParser();p.add_argument('--jobs',type=int,default=12);p.add_argument('--concurrency',type=int,default=3);a=p.parse_args()
if not 1<=a.jobs<=30 or not 1<=a.concurrency<=6: p.error('jobs 1..30, concurrency 1..6')
base='http://127.0.0.1:8080'
def req(path,body=None,opener=None):
    data=None if body is None else json.dumps(body).encode()
    with (opener or urllib.request.build_opener()).open(urllib.request.Request(base+path,data=data,headers={'Content-Type':'application/json'}),timeout=10) as r:return json.load(r)
def run(i):
    opener=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()));start=time.monotonic();j=req('/execute',{'language':'python','mode':'run','code':f'print({i})'},opener)
    while time.monotonic()-start<90:
        result=req('/jobs/'+j['job_id'],opener=opener)
        if result['status'] not in ('queued','running'):
            if result['status']!='completed' or result['stdout'].strip()!=str(i):raise RuntimeError(result['status'])
            return time.monotonic()-start
        time.sleep(.5)
    raise TimeoutError('job did not finish')
start=time.monotonic()
with concurrent.futures.ThreadPoolExecutor(max_workers=a.concurrency) as pool: times=sorted(pool.map(run,range(a.jobs)))
import math
print(json.dumps({'jobs':len(times),'jobs_per_second':len(times)/(time.monotonic()-start),'p50_seconds':statistics.median(times),'p95_seconds':times[math.ceil(.95*len(times))-1],'p99_seconds':times[math.ceil(.99*len(times))-1]},indent=2))
