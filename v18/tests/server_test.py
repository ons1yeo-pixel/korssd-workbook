import unittest,tempfile,subprocess,sys,os,time,urllib.request,urllib.error,json,sqlite3
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from db_backup import copy_db
class TestServer(unittest.TestCase):
 def test_live_http_conflicts_backup_and_legacy(self):
  with tempfile.TemporaryDirectory() as tmp:
   db=Path(tmp)/'source.sqlite';port='18780';env=dict(os.environ,KORSSD_DB=str(db),KORSSD_ADMIN_TOKEN='test-only',KORSSD_ENABLE_LEGACY_TEST_AUTH='1',KORSSD_PORT=port)
   proc=subprocess.Popen([sys.executable,str(ROOT/'server.py')],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
   base='http://127.0.0.1:'+port
   def get(path,token=None):
    req=urllib.request.Request(base+path,headers={'Authorization':'Bearer '+token} if token else {})
    try:
     with urllib.request.urlopen(req,timeout=3) as r:return r.status,r.read()
    except urllib.error.HTTPError as e:return e.code,e.read()
   def post(d):
    req=urllib.request.Request(base+'/v18/api/response',data=json.dumps(d).encode(),headers={'Content-Type':'application/json'})
    try:
     with urllib.request.urlopen(req,timeout=3) as r:return r.status,json.loads(r.read())
    except urllib.error.HTTPError as e:return e.code,json.loads(e.read())
   try:
    for _ in range(80):
     try:
      if get('/v18/api/mode')[0]==200:break
     except OSError:time.sleep(.05)
    for path in ['/','/v1.6.html','/v18/','/v18/storage.mjs','/v18/projects/germany/','/v18/projects/germany/project.json']:
     self.assertEqual(get(path)[0],200,path)
    self.assertEqual(get('/v18/demo.sqlite')[0],404);self.assertEqual(get('/.git/config')[0],404)
    self.assertEqual(get('/v18/api/stats/germany')[0],401)
    a={'project':'germany','device':'00000000-0000-0000-0000-000000000001','score':3,'team':1,'revision':1}
    self.assertEqual(post(a)[0],200);self.assertEqual(post(a)[0],200);self.assertEqual(post({**a,'score':5})[0],409);self.assertEqual(post({**a,'score':5,'revision':2})[0],200);self.assertEqual(post(a)[0],409)
    self.assertEqual(post({**a,'device':'00000000-0000-0000-0000-000000000002','score':4})[0],200)
    self.assertEqual(post({**a,'score':6})[0],400)
    self.assertEqual(post({**a,'name':'not allowed'})[0],400)
    status,body=get('/v18/api/stats/germany','test-only');self.assertEqual(status,200);self.assertEqual(json.loads(body),{'n':2,'total':30,'avg':4.5,'teams':[2,0,0]})
    backup=Path(tmp)/'backup.sqlite';restored=Path(tmp)/'restored.sqlite';self.assertEqual(copy_db(db,backup),2);self.assertEqual(copy_db(backup,restored),2)
    with sqlite3.connect(db) as x,sqlite3.connect(restored) as y:self.assertEqual(x.execute('SELECT * FROM responses ORDER BY device').fetchall(),y.execute('SELECT * FROM responses ORDER BY device').fetchall())
    with self.assertRaises(FileExistsError):copy_db(backup,db)
   finally:proc.terminate();proc.wait(timeout=5)
if __name__=='__main__':unittest.main()
