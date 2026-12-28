"""Loopback synthetic prototype; do not expose publicly. V1.7 remains at repository root."""
import sqlite3,json,os,secrets,hmac,re
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlsplit
ROOT=Path(__file__).resolve().parent
DB=os.environ.get('KORSSD_DB',str(ROOT/'demo.sqlite'))
TOKEN=os.environ.get('KORSSD_ADMIN_TOKEN') or secrets.token_urlsafe(24)
def connect():
 c=sqlite3.connect(DB,timeout=10);c.execute('CREATE TABLE IF NOT EXISTS responses(project TEXT,device TEXT,score INTEGER,team INTEGER,revision INTEGER,PRIMARY KEY(project,device))');return c
def project(p):
 if not isinstance(p,str) or not re.fullmatch(r'[a-z0-9][a-z0-9-]{0,99}',p):raise ValueError()
 return json.loads((ROOT/'projects'/p/'project.json').read_text(encoding='utf-8'))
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
 with connect() as c: rows=c.execute('SELECT score,team FROM responses WHERE project=?',(p,)).fetchall()
 n=len(rows);return dict(n=n,total=cfg['participants'],avg=round(sum(x[0] for x in rows)/n,2) if n else None,teams=[sum(x[1]==i for x in rows) for i in (1,2,3)])
class Handler(SimpleHTTPRequestHandler):
 def __init__(self,*a,**kw):super().__init__(*a,directory=str(ROOT.parent),**kw)
 def reply(self,status,data):
  b=json.dumps(data).encode();self.send_response(status);self.send_header('Content-Type','application/json');self.send_header('Cache-Control','no-store');self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b)
 def do_GET(self):
  path=urlsplit(self.path).path
  if path=='/v18/api/mode':return self.reply(200,{'mode':'local-demo'})
  if path.startswith('/v18/api/stats/'):
   if not hmac.compare_digest(self.headers.get('Authorization',''),'Bearer '+TOKEN):return self.reply(401,{'error':'unauthorized'})
   try:return self.reply(200,stats(path.rsplit('/',1)[-1]))
   except (ValueError,OSError):return self.reply(404,{'error':'project'})
  # only explicit public demo assets, never databases, git, sources, credentials or directory lists
  if path in ('/','/index.html','/v1.6.html','/app.js','/style.css','/qrcode.js','/v18/','/v18/index.html','/v18/admin.html','/v18/storage.mjs','/v18/archive.mjs','/v18/app.mjs') or re.fullmatch(r'/v18/projects/[a-z0-9-]+/(?:index\.html|project\.json)?',path):
   return super().do_GET()
  return self.reply(404,{'error':'not found'})
 def do_HEAD(self):
  return self.reply(405,{'error':'method not allowed'})
 def do_POST(self):
  if self.path!='/v18/api/response':return self.reply(404,{})
  try:
   size=int(self.headers.get('Content-Length',0))
   if not 0<size<=4096:raise ValueError()
   code,data=response(json.loads(self.rfile.read(size)));return self.reply(code,data)
  except (ValueError,KeyError,TypeError,OSError):return self.reply(400,{'error':'invalid'})
if __name__=='__main__':
 with connect(): pass
 print('Local demo admin token:',TOKEN,flush=True)
 ThreadingHTTPServer(('127.0.0.1',int(os.environ.get('KORSSD_PORT','8780'))),Handler).serve_forever()
