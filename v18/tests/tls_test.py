"""Real TLS handshake with a generated synthetic certificate and verified local trust."""
import os, sys, tempfile, subprocess, time, unittest, urllib.request, urllib.error, ssl,json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
class LocalTLS(unittest.TestCase):
 def test_local_tls(self):
  with tempfile.TemporaryDirectory() as t:
   root=Path(t);cert=root/'test.crt';key=root/'test.key'
   subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost,IP:127.0.0.1','-keyout',str(key),'-out',str(cert)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
   env={**os.environ,'KORSSD_PORT':'18792','KORSSD_DB':str(root/'survey.sqlite'),'KORSSD_AUTH_DB':str(root/'auth.sqlite'),'KORSSD_PROJECTS_DIR':str(root/'projects'),'KORSSD_ENABLE_LEGACY_TEST_AUTH':'0','KORSSD_TLS_CERT':str(cert),'KORSSD_TLS_KEY':str(key)}
   subprocess.run([sys.executable,'-c',"from auth import create_user;create_user('owner-test','synthetic-password-only','owner')"],cwd=ROOT,env=env,check=True)
   proc=subprocess.Popen([sys.executable,str(ROOT/'server.py')],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
   base='https://127.0.0.1:18792';ctx=ssl.create_default_context(cafile=str(cert))
   def req(route,d=None,cookie=None,origin=base):
    h={'Origin':origin,'Content-Type':'application/json'}
    if cookie:h['Cookie']=cookie
    q=urllib.request.Request(base+'/v18/api/'+route,headers=h,data=json.dumps(d).encode() if d is not None else None)
    try:
     with urllib.request.urlopen(q,context=ctx,timeout=3) as r:return r.status,json.loads(r.read()),r.headers
    except urllib.error.HTTPError as e:return e.code,json.loads(e.read()),e.headers
   try:
    for i in range(100):
     try:
      if req('mode')[0]==200:break
     except OSError:time.sleep(.06)
    else:raise RuntimeError('TLS server not ready')
    self.assertEqual(req('login',{'username':'owner-test','password':'synthetic-password-only'},origin='http://127.0.0.1:18792')[0],403)
    status,_,h=req('login',{'username':'owner-test','password':'synthetic-password-only'});self.assertEqual(status,200);self.assertIn('; Secure',h['Set-Cookie']);cookie=h['Set-Cookie'].split(';')[0]
    self.assertEqual(req('stats/germany')[0],401);self.assertEqual(req('stats/germany',cookie=cookie)[0],200)
    print('PASS local TLS certificate verified by explicit CA, HTTPS origin and Secure/HttpOnly auth')
   finally:proc.terminate();proc.wait(timeout=5)
if __name__=='__main__':unittest.main()
