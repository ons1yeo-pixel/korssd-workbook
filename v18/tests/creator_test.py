"""Stage 3 integration: real HTTP and filesystem, synthetic data only."""
import unittest,tempfile,subprocess,sys,os,time,urllib.request,urllib.error,json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
from project_schema import validate_project,generate
def sample(id='forest-demo'):
 return dict(schema_version=18,demo=True,id=id,title='가상 숲 체험',participants=17,type='domestic',year=2027,unit='person',period='가상 1일차',objective='숲 관찰',meeting='09:00 가상 집결',safety='안전 안내',schedule=[{'time':'09:00','activity':'집결'}],lessons=[{'title':f'활동{i}','body':'가상 내용','question':'가상 질문'} for i in range(3)])
class TestCreator(unittest.TestCase):
 def test_schema_and_static_preview(self):
  p=validate_project(sample());self.assertEqual(p['participants'],17)
  for bad in ({'id':'../secret'},{'participants':0},{'participants':True},{'demo':False},{'lessons':[]},{'schema_version':19},{'private':'no'}):
   with self.assertRaises(ValueError):validate_project({**sample(),**bad})
  with tempfile.TemporaryDirectory() as tmp:
   folder=generate(p,tmp);self.assertEqual(json.loads((folder/'project.json').read_text()),p);self.assertTrue((folder/'index.html').is_file())
   with self.assertRaises(FileExistsError):generate({**p,'title':'잘못된 교체'},tmp)
   self.assertEqual(json.loads((folder/'project.json').read_text())['title'],p['title'])
 def test_http_generation_separation_and_restart(self):
  with tempfile.TemporaryDirectory() as tmp:
   runtime=Path(tmp)/'projects';db=Path(tmp)/'source.sqlite';port='18782';env=dict(os.environ,KORSSD_DB=str(db),KORSSD_ADMIN_TOKEN='test-only',KORSSD_ENABLE_LEGACY_TEST_AUTH='1',KORSSD_PORT=port,KORSSD_PROJECTS_DIR=str(runtime))
   base='http://127.0.0.1:'+port
   def req(path,d=None,auth=False):
    h={'Authorization':'Bearer test-only'} if auth else {}
    if d is not None:h['Content-Type']='application/json'
    q=urllib.request.Request(base+path,headers=h,data=json.dumps(d).encode() if d is not None else None)
    try:
     with urllib.request.urlopen(q,timeout=3) as r:return r.status,r.read()
    except urllib.error.HTTPError as e:return e.code,e.read()
   def start():
    p=subprocess.Popen([sys.executable,str(ROOT/'server.py')],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    for _ in range(80):
     try:
      if req('/v18/api/mode')[0]==200:return p
     except OSError:time.sleep(.05)
    p.terminate();raise RuntimeError('server not ready')
   p=start()
   try:
    self.assertEqual(req('/v18/api/projects',sample())[0],401)
    self.assertEqual(req('/v18/api/projects',{**sample(),'id':'../path'},True)[0],400)
    self.assertEqual(req('/v18/api/projects',sample('germany'),True)[0],409)
    for id,n in [('forest-demo',17),('museum-demo',22)]:
     status,b=req('/v18/api/projects',{**sample(id),'participants':n},True);self.assertEqual(status,201)
     path=json.loads(b)['path'];self.assertEqual(req(path)[0],200);self.assertEqual(json.loads(req(path+'project.json')[1])['participants'],n)
    self.assertEqual(req('/v18/api/projects',{**sample(),'title':'overwrite'},True)[0],409)
    self.assertEqual(json.loads(req('/v18/projects/forest-demo/project.json')[1])['title'],'가상 숲 체험')
    self.assertEqual(req('/v18/api/projects')[0],401)
    self.assertEqual(len(json.loads(req('/v18/api/projects',auth=True)[1])['projects']),4)
    self.assertEqual(req('/v18/runtime/projects/forest-demo/project.json')[0],404)
    response={'project':'forest-demo','device':'00000000-0000-0000-0000-000000000001','score':4,'team':1,'revision':1}
    self.assertEqual(req('/v18/api/response',response)[0],200)
    self.assertEqual(json.loads(req('/v18/api/stats/forest-demo',auth=True)[1])['n'],1)
    self.assertEqual(json.loads(req('/v18/api/stats/museum-demo',auth=True)[1])['n'],0)
   finally:p.terminate();p.wait(timeout=5)
   p=start()
   try:self.assertEqual(req('/v18/projects/forest-demo/')[0],200);self.assertEqual(json.loads(req('/v18/api/stats/forest-demo',auth=True)[1])['n'],1)
   finally:p.terminate();p.wait(timeout=5)
if __name__=='__main__':unittest.main()
