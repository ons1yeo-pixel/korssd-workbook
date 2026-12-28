"""Real secure API, immutable backup bundle, separate restored server and permission checks."""
import os, sys, tempfile, subprocess, time, unittest, urllib.request, urllib.error, json, sqlite3
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from recovery import backup, restore
PW='synthetic-password-only'

class Recovery(unittest.TestCase):
    def test_recover_complete_server(self):
        with tempfile.TemporaryDirectory() as t:
            root=Path(t); db=root/'source.sqlite'; auth=root/'auth.sqlite'; projects=root/'projects'
            base='http://127.0.0.1:18788'
            env={**os.environ,'KORSSD_PORT':'18788','KORSSD_DB':str(db),'KORSSD_AUTH_DB':str(auth),'KORSSD_PROJECTS_DIR':str(projects),'KORSSD_ENABLE_LEGACY_TEST_AUTH':'0'}
            subprocess.run([sys.executable,'-c',"from auth import create_user;create_user('owner-test','synthetic-password-only','owner');create_user('leader-test','synthetic-password-only','leader',['germany'])"],cwd=ROOT,env=env,check=True)
            def req(route,data=None,cookie=None):
                h={'Origin':base,'Content-Type':'application/json'}
                if cookie:h['Cookie']=cookie
                arg=urllib.request.Request(base+'/v18/'+route,headers=h,data=json.dumps(data).encode() if data is not None else None)
                try:
                    with urllib.request.urlopen(arg,timeout=4) as r:return r.status,json.loads(r.read()),r.headers
                except urllib.error.HTTPError as e:return e.code,json.loads(e.read()),e.headers
            def start(extra=None):
                proc=subprocess.Popen([sys.executable,str(ROOT/'server.py')],env={**env,**(extra or {})},stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
                for i in range(100):
                    try:
                        if req('api/mode')[0]==200:return proc
                    except OSError:time.sleep(.06)
                proc.terminate();proc.wait();raise RuntimeError('server not ready')
            def stop(proc):proc.terminate();proc.wait(timeout=5)
            def login(user):
                status,_,h=req('api/login',{'username':user,'password':PW});self.assertEqual(status,200)
                return h['Set-Cookie'].split(';',1)[0]
            def stats(p,c):return req('api/stats/'+p,cookie=c)
            proc=start()
            try:
                owner=login('owner-test')
                p={'schema_version':18,'demo':True,'id':'restore-demo','title':'합성 복구 시험','participants':4,'type':'family','unit':'family','year':2027,'lessons':[{'title':f'활동{i}','body':'합성','question':'질문'} for i in range(3)]}
                self.assertEqual(req('api/projects',p,owner)[0],201)
                status,out,_=req('api/invites',{'project':'restore-demo','team':1,'count':2},owner)
                self.assertEqual(status,201);a,b=out['codes']
                for code,score in [(a,3),(b,5)]:
                    self.assertEqual(req('api/response',{'project':'restore-demo','invite':code,'score':score,'revision':1,'outcomes':{'learning':4,'safety':5,'cooperation':3,'citizenship':4}})[0],200)
                before=stats('restore-demo',owner)[1]
                self.assertEqual((before['n'],before['remaining'],before['avg'],before['teams']),(2,2,4,[2,0,0]));self.assertEqual(before['outcomes']['n'],2);self.assertEqual(before['outcomes']['averages']['safety'],5)
            finally:stop(proc)
            proc=start()
            try:self.assertEqual(stats('restore-demo',owner)[1],before)
            finally:stop(proc)
            bundle=root/'backup'; recovered=root/'recovered'
            backup(db,auth,projects,bundle)
            # Original active session was not revoked by creating a backup; copies exclude sessions.
            with sqlite3.connect(auth) as c:self.assertEqual(c.execute('SELECT COUNT(*) FROM sessions').fetchone()[0],1)
            with sqlite3.connect(bundle/'auth.sqlite') as c:self.assertEqual(c.execute('SELECT COUNT(*) FROM sessions').fetchone()[0],0)
            with self.assertRaises(FileExistsError):backup(db,auth,projects,bundle)
            restore(bundle,recovered)
            with self.assertRaises(FileExistsError):restore(bundle,recovered)
            # Corrupt a separate copy of one file; no destination is created.
            file=bundle/'projects'/'restore-demo'/'project.json';raw=file.read_bytes();file.write_bytes(raw+b' ')
            with self.assertRaisesRegex(ValueError,'checksum'):restore(bundle,root/'bad')
            self.assertFalse((root/'bad').exists());file.write_bytes(raw)
            proc=start({'KORSSD_DB':str(recovered/'survey.sqlite'),'KORSSD_AUTH_DB':str(recovered/'auth.sqlite'),'KORSSD_PROJECTS_DIR':str(recovered/'projects')})
            try:
                self.assertEqual(stats('restore-demo',owner)[0],401)
                new_owner=login('owner-test'); leader=login('leader-test')
                self.assertEqual(stats('restore-demo',leader)[0],403)
                self.assertEqual(stats('restore-demo',new_owner)[1],before)
                self.assertEqual(req('projects/restore-demo/project.json')[1]['title'],p['title'])
                self.assertEqual(req('api/invite-status',{'project':'restore-demo','invite':a})[1],{'revision':1,'team':1,'outcomes':{'learning':4,'safety':5,'cooperation':3,'citizenship':4}})
                self.assertEqual(req('api/response',{'project':'restore-demo','invite':a,'score':4,'revision':2})[0],200)
                self.assertEqual(stats('restore-demo',new_owner)[1]['avg'],4.5);self.assertEqual(stats('restore-demo',new_owner)[1]['outcomes']['n'],2)
            finally:stop(proc)
            with sqlite3.connect(db) as c:
                self.assertEqual(c.execute('SELECT score FROM responses ORDER BY score').fetchall(),[(3,),(5,)])
            print('PASS secure server restart, full backup, checksum rejection, isolated restore, anonymous-code continuity, new login/role restrictions, independent original')
if __name__=='__main__':unittest.main()
