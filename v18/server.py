"""Loopback synthetic prototype; do not expose publicly. V1.7 remains at repository root."""
import sqlite3,json,os,secrets,hmac,re,ssl
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlsplit
from http.cookies import SimpleCookie
import auth as access
import survey
from project_schema import validate_project,project_id,generate,media_catalog,audio_catalog
ROOT=Path(__file__).resolve().parent
DB=os.environ.get('KORSSD_DB',str(ROOT/'demo.sqlite'))
RUNTIME=Path(os.environ.get('KORSSD_PROJECTS_DIR',str(ROOT/'runtime'/'projects'))).resolve()
LEGACY=os.environ.get('KORSSD_ENABLE_LEGACY_TEST_AUTH')=='1'
TOKEN=os.environ.get('KORSSD_ADMIN_TOKEN','') if LEGACY else ''
TLS_CERT=os.environ.get('KORSSD_TLS_CERT');TLS_KEY=os.environ.get('KORSSD_TLS_KEY')
if bool(TLS_CERT)!=bool(TLS_KEY):raise RuntimeError('both TLS certificate and key required')
if TLS_CERT and LEGACY:raise RuntimeError('TLS pilot requires account mode')
SCHEME='https' if TLS_CERT else 'http'
if LEGACY and not TOKEN:raise RuntimeError('legacy test token required')
def connect():
 c=sqlite3.connect(DB,timeout=10);c.execute('CREATE TABLE IF NOT EXISTS responses(project TEXT,device TEXT,score INTEGER,team INTEGER,revision INTEGER,PRIMARY KEY(project,device))');survey.init(c);c.commit();return c
def project_dir(p):
 p=project_id(p)
 if (ROOT/'projects'/p/'project.json').is_file():return ROOT/'projects'/p
 if (RUNTIME/p/'project.json').is_file():return RUNTIME/p
 raise FileNotFoundError(p)
def project(p):
 return json.loads((project_dir(p)/'project.json').read_text(encoding='utf-8'))
def list_projects():
 ids=set()
 for parent in (ROOT/'projects',RUNTIME):
  if parent.is_dir():
   for p in parent.iterdir():
    try:
     project_id(p.name)
     if (p/'project.json').is_file():ids.add(p.name)
    except ValueError:pass
 return [{'id':i,'title':project(i)['title'],'path':'/v18/projects/'+i+'/','participants':project(i)['participants']} for i in sorted(ids)]
def create_project(data):
 p=validate_project(data)
 if (ROOT/'projects'/p['id']).exists():raise FileExistsError(p['id'])
 generate(p,RUNTIME)
 return {'id':p['id'],'path':'/v18/projects/'+p['id']+'/'}
def response(d):
 if not isinstance(d,dict) or set(d)!={'project','device','score','team','revision'}:raise ValueError()
 p=d['project'];project(p);device=d['device'];score=d['score'];team=d['team'];rev=d['revision']
 if not isinstance(device,str) or not re.fullmatch('[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}',device) or not(type(score)==type(team)==type(rev)==int and 1<=score<=5 and 1<=team<=3 and 0<rev<2**53):raise ValueError()
 with connect() as c:
  c.execute('BEGIN IMMEDIATE');old=c.execute('SELECT score,team,revision FROM responses WHERE project=? AND device=?',(p,device)).fetchone()
  if old and (rev<old[2] or (rev==old[2] and (score,team)!=old[:2])):return 409,{'error':'conflict','revision':old[2]}
  c.execute('INSERT INTO responses VALUES (?,?,?,?,?) ON CONFLICT(project,device) DO UPDATE SET score=excluded.score,team=excluded.team,revision=excluded.revision',(p,device,score,team,rev))
 return 200,{'revision':rev}
def stats(p):
 cfg=project(p)
 with connect() as c:
  c.execute('BEGIN')
  rows=c.execute('SELECT score,team FROM responses WHERE project=?' if LEGACY else 'SELECT r.score,r.team FROM responses r JOIN invites i ON r.project=i.project AND r.device=i.code_hash WHERE r.project=?',(p,)).fetchall()
  n=len(rows);result=dict(n=n,total=cfg['participants'],avg=round(sum(x[0] for x in rows)/n,2) if n else None,teams=[sum(x[1]==i for x in rows) for i in (1,2,3)])
  if not LEGACY:
   result.update(survey.aggregate(c,p))
   result['issued']=c.execute('SELECT COUNT(*) FROM invites WHERE project=?',(p,)).fetchone()[0]
 return result
class Handler(SimpleHTTPRequestHandler):
 def __init__(self,*a,**kw):super().__init__(*a,directory=str(ROOT.parent),**kw)
 def raw_reply(self,status,b,ctype):
  self.send_response(status);self.send_header('Content-Type',ctype);self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff');self.send_header('Referrer-Policy','no-referrer');self.send_header('Content-Length',str(len(b)));
  if getattr(self,'cookie_out',None):self.send_header('Set-Cookie',self.cookie_out)
  self.end_headers();self.wfile.write(b)
 def reply(self,status,data):
  return self.raw_reply(status,json.dumps(data,ensure_ascii=False).encode(),'application/json; charset=utf-8')
 def token(self):
  try:
   cookies=SimpleCookie();cookies.load(self.headers.get('Cookie',''));return cookies['korssd_session'].value if 'korssd_session' in cookies else None
  except Exception:return None
 def actor(self):
  if LEGACY and hmac.compare_digest(self.headers.get('Authorization',''),'Bearer '+TOKEN):return {'username':'legacy-test','role':'owner','projects':[]}
  return access.session(self.token())
 def require(self,project=None,roles=None):
  actor=self.actor()
  if not actor:self.reply(401,{'error':'unauthorized'});return None
  if not access.allowed(actor,project,roles):self.reply(403,{'error':'forbidden'});return None
  return actor
 def same_origin(self):
  port=self.server.server_address[1];host=self.headers.get('Host','');origin=self.headers.get('Origin','')
  return host in (f'127.0.0.1:{port}',f'localhost:{port}') and origin==SCHEME+'://'+host
 def safe_host(self):
  port=self.server.server_address[1];return self.headers.get('Host','') in (f'127.0.0.1:{port}',f'localhost:{port}')
 def cookie(self,token='',age=0):
  self.cookie_out=f'korssd_session={token}; Path=/v18/; Max-Age={age}; HttpOnly; SameSite=Strict'+('; Secure' if TLS_CERT else '')
 def do_GET(self):
  if not self.safe_host():return self.reply(403,{'error':'host'})
  path=urlsplit(self.path).path
  if path=='/v18/api/mode':return self.reply(200,{'mode':'local-demo','auth':'legacy-test' if LEGACY else 'session','survey':'legacy-device' if LEGACY else 'anonymous-code'})
  if path=='/v18/api/session':
   a=self.require()
   if a:return self.reply(200,a)
   return
  if path=='/v18/api/projects':
   actor=self.require()
   if not actor:return
   try:return self.reply(200,{'projects':[p for p in list_projects() if access.allowed(actor,p['id'])]})
   except (ValueError,OSError):return self.reply(500,{'error':'project list'})
  if path.startswith('/v18/api/stats/'):
   p=path.rsplit('/',1)[-1];actor=self.require(p,{'owner','leader','creator'})
   if not actor:return
   try:
    out=stats(p)
    if not LEGACY:
     out.update(remaining=max(0,out['total']-out['n']),rate=round(out['n']/out['total']*100,1),unit=project(p).get('unit','person'),project_title=project(p)['title'])
    return self.reply(200,out)
   except (ValueError,OSError):return self.reply(404,{'error':'project'})
  matched=re.fullmatch(r'/v18/projects/([a-z0-9][a-z0-9-]{0,63})/(index\.html|project\.json)?',path)
  if matched:
   try:
    folder=project_dir(matched.group(1));name=matched.group(2) or 'index.html'
    return self.raw_reply(200,(folder/name).read_bytes(),'text/html; charset=utf-8' if name.endswith('html') else 'application/json; charset=utf-8')
   except (ValueError,OSError):return self.reply(404,{'error':'project'})
  if path in ('/v18/media/catalog.json','/v18/media/audio-catalog.json') or (re.fullmatch(r'/v18/media/audio/[a-z0-9-]+\.mp3',path) and path.rsplit('/',1)[-1][:-4] in audio_catalog()) or (re.fullmatch(r'/v18/media/[a-z0-9-]+\.jpg',path) and path.rsplit('/',1)[-1][:-4] in media_catalog()):
   return super().do_GET()
  if path in ('/v18/rev9/app.mjs','/v18/rev9/storage.mjs','/v18/rev9/offline-client.mjs','/v18/rev10/app.mjs','/v18/rev10/storage.mjs','/v18/rev10/offline-client.mjs','/v18/rev11/app.mjs','/v18/rev11/storage.mjs','/v18/rev11/offline-client.mjs','/v18/rev12/app.mjs','/v18/rev12/storage.mjs','/v18/rev12/offline-client.mjs','/v18/rev13/app.mjs','/v18/rev13/storage.mjs','/v18/rev13/offline-client.mjs'):return super().do_GET()
  if path in ('/','/index.html','/v1.6.html','/app.js','/style.css','/qrcode.js','/v18/','/v18/index.html','/v18/admin.html','/v18/storage.mjs','/v18/archive.mjs','/v18/app.mjs','/v18/creator.html','/v18/creator.css','/v18/creator.mjs','/v18/auth-ui.mjs','/v18/admin.mjs','/v18/report.mjs','/v18/sw.js','/v18/offline.html','/v18/offline-client.mjs'):
   return super().do_GET()
  return self.reply(404,{'error':'not found'})
 def do_HEAD(self):
  return self.reply(405,{'error':'method not allowed'})
 def do_POST(self):
  if not self.safe_host():return self.reply(403,{'error':'host'})
  path=self.path
  if path not in ('/v18/api/response','/v18/api/projects','/v18/api/login','/v18/api/logout','/v18/api/invites','/v18/api/invite-status'):return self.reply(404,{})
  if not LEGACY and not self.same_origin():return self.reply(403,{'error':'origin'})
  try:
   if self.headers.get_content_type()!='application/json':raise ValueError('JSON만 허용')
   size=int(self.headers.get('Content-Length',0))
   if not 0<size<=(500000 if path=='/v18/api/projects' else 4096):raise ValueError('입력 크기')
   d=json.loads(self.rfile.read(size))
   if not isinstance(d,dict):raise ValueError('invalid')
   if path=='/v18/api/login':
    if set(d)!={'username','password'}:raise ValueError('invalid')
    token,actor,status=access.login(d['username'],d['password'])
    if not actor:return self.reply(status,{'error':'login failed'})
    access.logout(self.token());self.cookie(token,access.SESSION_SECONDS);return self.reply(200,actor)
   if path=='/v18/api/logout':
    access.logout(self.token());self.cookie();return self.reply(200,{'ok':True})
   if path=='/v18/api/projects':
    actor=self.require(roles={'owner','creator'})
    if not actor:return
    p=create_project(d)
    if actor['role']=='creator':access.grant(actor['username'],p['id'])
    return self.reply(201,p)
   if path=='/v18/api/invites':
    if set(d)!={'project','team','count'}:raise ValueError('invalid')
    p=project_id(d['project']);actor=self.require(p,{'owner','leader'})
    if not actor:return
    return self.reply(201,{'codes':survey.issue(connect,p,project(p)['participants'],d['team'],d['count'])})
   if path=='/v18/api/invite-status':
    if set(d)!={'project','invite'}:raise ValueError('invalid')
    p=project_id(d['project']);project(p);return self.reply(200,survey.status(connect,p,d['invite']))
   if LEGACY:code,data=response(d)
   else:
    project(d.get('project'));code,data=survey.submit(connect,d)
   return self.reply(code,data)
  except FileExistsError:return self.reply(409,{'error':'duplicate project'})
  except (ValueError,KeyError,TypeError,OSError) as e:return self.reply(400,{'error':str(e) if path=='/v18/api/projects' and isinstance(e,ValueError) else 'invalid'})
if __name__=='__main__':
 with connect(): pass
 if LEGACY:print('Legacy synthetic test token mode (test only)',flush=True)
 else:print('KORSSD V1.8 account login mode; provision local accounts with manage_users.py',flush=True)
 server=ThreadingHTTPServer(('127.0.0.1',int(os.environ.get('KORSSD_PORT','8780'))),Handler)
 if TLS_CERT:
  ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);ctx.minimum_version=ssl.TLSVersion.TLSv1_2;ctx.load_cert_chain(TLS_CERT,TLS_KEY);server.socket=ctx.wrap_socket(server.socket,server_side=True)
  print('Local TLS synthetic pilot (loopback only)',flush=True)
 server.serve_forever()
