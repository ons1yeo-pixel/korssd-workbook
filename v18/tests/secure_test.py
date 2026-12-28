"""Stage 4 actual loopback HTTP with separate role accounts and anonymous responses."""
import unittest,tempfile,subprocess,sys,os,time,urllib.request,urllib.error,json,sqlite3
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
PW='synthetic-password-only'
class TestSecure(unittest.TestCase):
 def test_auth_invites_roles_stats_restart(self):
  with tempfile.TemporaryDirectory() as tmp:
   db=Path(tmp)/'survey.sqlite';adb=Path(tmp)/'auth.sqlite';runtime=Path(tmp)/'projects';port='18784';base='http://127.0.0.1:'+port
   env={**os.environ,'KORSSD_DB':str(db),'KORSSD_AUTH_DB':str(adb),'KORSSD_PROJECTS_DIR':str(runtime),'KORSSD_PORT':port,'KORSSD_ENABLE_LEGACY_TEST_AUTH':'0','KORSSD_ADMIN_TOKEN':'old-test-token'}
   subprocess.run([sys.executable,'-c',"from auth import create_user;create_user('owner-test','synthetic-password-only','owner');create_user('leader-test','synthetic-password-only','leader',['germany']);create_user('creator-test','synthetic-password-only','creator')"],cwd=ROOT,env=env,check=True)
   def request(path,d=None,cookie=None,origin=True,extra=None):
    headers=dict(extra or {})
    if cookie:headers['Cookie']=cookie
    if d is not None:
     headers['Content-Type']='application/json'
     if origin:headers['Origin']=base
    q=urllib.request.Request(base+path,headers=headers,data=json.dumps(d).encode() if d is not None else None)
    try:
     with urllib.request.urlopen(q,timeout=5) as r:return r.status,json.loads(r.read()),r.headers
    except urllib.error.HTTPError as e:return e.code,json.loads(e.read()),e.headers
   def start():
    proc=subprocess.Popen([sys.executable,str(ROOT/'server.py')],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    for _ in range(80):
     try:
      if request('/v18/api/mode')[0]==200:return proc
     except OSError:time.sleep(.1)
    proc.terminate();raise RuntimeError('server not ready')
   def login(u):
    status,data,h=request('/v18/api/login',{'username':u,'password':PW});self.assertEqual(status,200)
    cookie=h['Set-Cookie'];self.assertIn('HttpOnly',cookie);self.assertIn('SameSite=Strict',cookie);self.assertIn('Path=/v18/',cookie);return cookie.split(';',1)[0]
   def post(path,d,cookie=None):return request('/v18/api/'+path,d,cookie)
   def stats(id,cookie):return request('/v18/api/stats/'+id,cookie=cookie)
   proc=start()
   try:
    self.assertEqual(request('/v18/api/stats/germany',extra={'Authorization':'Bearer old-test-token'})[0],401)
    self.assertEqual(request('/v18/api/login',{'username':'owner-test','password':PW},origin=False)[0],403)
    self.assertEqual(post('login',{'username':'owner-test','password':'wrong'})[0],401)
    owner=login('owner-test');leader=login('leader-test');creator=login('creator-test')
    p={'schema_version':18,'demo':True,'id':'new-secure','title':'가상 사업','participants':3,'type':'family','unit':'family','year':2027,'lessons':[{'title':f'활동{i}','body':'가상','question':'질문'} for i in range(3)]}
    self.assertEqual(post('projects',p,leader)[0],403);self.assertEqual(post('projects',p,creator)[0],201)
    self.assertEqual(stats('new-secure',leader)[0],403);self.assertEqual(stats('new-secure',creator)[0],200)
    self.assertEqual(post('invites',{'project':'new-secure','team':1,'count':1},creator)[0],403)
    self.assertEqual(post('invites',{'project':'new-secure','team':1,'count':1},leader)[0],403)
    status,data,_=post('invites',{'project':'new-secure','team':1,'count':2},owner);self.assertEqual(status,201);a,b=data['codes']
    status,data,_=post('invites',{'project':'new-secure','team':2,'count':1},owner);self.assertEqual(status,201);c=data['codes'][0]
    self.assertEqual(post('invites',{'project':'new-secure','team':1,'count':1},owner)[0],400)
    self.assertEqual(post('invite-status',{'project':'germany','invite':a})[0],400)
    self.assertEqual(post('response',{'project':'new-secure','device':'fake','score':5,'team':1,'revision':1})[0],400)
    def submit(code,score,rev):return post('response',{'project':'new-secure','invite':code,'score':score,'revision':rev})[0]
    self.assertEqual(submit(a,4,1),200);self.assertEqual(submit(a,4,1),200);self.assertEqual(submit(a,5,1),409);self.assertEqual(submit(a,5,2),200)
    self.assertEqual(submit(b,3,1),200);self.assertEqual(submit(c,5,1),200)
    s,d,_=stats('new-secure',owner);self.assertEqual(s,200);self.assertEqual((d['n'],d['total'],d['avg'],d['teams'],d['remaining'],d['unit']),(3,3,4.33,[2,1,0],0,'family'))
    self.assertEqual(stats('germany',leader)[1]['n'],0)
    self.assertEqual(post('logout',{},leader)[0],200);self.assertEqual(stats('germany',leader)[0],401)
    with sqlite3.connect(db) as conn:
     stored=conn.execute('SELECT code_hash FROM invites').fetchall();self.assertTrue(all(len(x[0])==64 and x[0] not in (a,b,c) for x in stored))
    with sqlite3.connect(adb) as conn:self.assertTrue(all(len(x[0])==32 for x in conn.execute('SELECT hash FROM users')))
    self.assertEqual(request('/v18/runtime/auth.sqlite')[0],404)
   finally:proc.terminate();proc.wait()
   proc=start()
   try:self.assertEqual(stats('new-secure',owner)[1]['n'],3)
   finally:proc.terminate();proc.wait()
if __name__=='__main__':unittest.main()
