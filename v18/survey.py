"""Anonymous project-scoped attendance codes; never store plaintext or participant names."""
import sqlite3,secrets,hashlib,re
from contextlib import closing
METRICS=('learning','safety','cooperation','citizenship')
def validate_outcomes(d):
 if not isinstance(d,dict) or set(d)!=set(METRICS) or any(type(d[k]) is not int or not 1<=d[k]<=5 for k in METRICS):raise ValueError('invalid outcomes')
 return tuple(d[k] for k in METRICS)
def init(c):
 c.execute('CREATE TABLE IF NOT EXISTS invites (project TEXT NOT NULL,code_hash TEXT NOT NULL,team INTEGER NOT NULL,PRIMARY KEY(project,code_hash))')
 c.execute('CREATE TABLE IF NOT EXISTS outcomes (project TEXT NOT NULL,device TEXT NOT NULL,learning INTEGER NOT NULL,safety INTEGER NOT NULL,cooperation INTEGER NOT NULL,citizenship INTEGER NOT NULL,PRIMARY KEY(project,device))')
def code_hash(code):
 if not isinstance(code,str) or not re.fullmatch(r'[A-Za-z0-9_-]{24,40}',code):raise ValueError('invalid response code')
 return hashlib.sha256(code.encode('ascii')).hexdigest()
def issue(connect,project,total,team,count):
 if type(team)!=int or not 1<=team<=3 or type(count)!=int or not 1<=count<=10000:raise ValueError('invalid team/count')
 with closing(connect()) as c, c:
  c.execute('BEGIN IMMEDIATE');n=c.execute('SELECT COUNT(*) FROM invites WHERE project=?',(project,)).fetchone()[0]
  if n+count>total:raise ValueError('participant limit')
  codes=[secrets.token_urlsafe(18) for _ in range(count)]
  c.executemany('INSERT INTO invites VALUES (?,?,?)',[(project,code_hash(x),team) for x in codes])
 return codes
def status(connect,project,code):
 h=code_hash(code)
 with closing(connect()) as c, c:
  i=c.execute('SELECT team FROM invites WHERE project=? AND code_hash=?',(project,h)).fetchone()
  if not i:raise ValueError('invalid response code')
  r=c.execute('SELECT revision FROM responses WHERE project=? AND device=?',(project,h)).fetchone()
  result={'revision':r[0] if r else 0,'team':i[0]}
  if r:
   o=c.execute('SELECT learning,safety,cooperation,citizenship FROM outcomes WHERE project=? AND device=?',(project,h)).fetchone()
   if o:result['outcomes']=dict(zip(METRICS,o))
  return result
def submit(connect,d):
 if not isinstance(d,dict) or not {'project','invite','score','revision'}<=set(d) or set(d)-{'project','invite','score','revision','outcomes'}:raise ValueError('invalid response')
 p=d['project'];h=code_hash(d['invite']);score=d['score'];rev=d['revision'];outcome=validate_outcomes(d['outcomes']) if 'outcomes' in d else None
 if type(score)!=int or type(rev)!=int or not 1<=score<=5 or not 0<rev<2**53:raise ValueError('invalid response')
 with closing(connect()) as c,c:
  c.execute('BEGIN IMMEDIATE');invite=c.execute('SELECT team FROM invites WHERE project=? AND code_hash=?',(p,h)).fetchone()
  if not invite:raise ValueError('invalid response code')
  old=c.execute('SELECT score,revision FROM responses WHERE project=? AND device=?',(p,h)).fetchone()
  current=old[1] if old else 0;team=invite[0]
  prior=c.execute('SELECT learning,safety,cooperation,citizenship FROM outcomes WHERE project=? AND device=?',(p,h)).fetchone()
  if old and rev==current and score==old[0] and (outcome is None or outcome==prior):return 200,{'revision':rev}
  if rev!=current+1:return 409,{'error':'conflict','revision':current}
  c.execute('INSERT INTO responses VALUES (?,?,?,?,?) ON CONFLICT(project,device) DO UPDATE SET score=excluded.score,team=excluded.team,revision=excluded.revision',(p,h,score,team,rev))
  if outcome is not None:c.execute('INSERT INTO outcomes VALUES (?,?,?,?,?,?) ON CONFLICT(project,device) DO UPDATE SET learning=excluded.learning,safety=excluded.safety,cooperation=excluded.cooperation,citizenship=excluded.citizenship',(p,h,*outcome))
 return 200,{'revision':rev}
def issued(connect,p):
 with closing(connect()) as c,c:return c.execute('SELECT COUNT(*) FROM invites WHERE project=?',(p,)).fetchone()[0]

def aggregate(c,p):
 rows=c.execute('SELECT r.score FROM responses r JOIN invites i ON r.project=i.project AND r.device=i.code_hash WHERE r.project=?',(p,)).fetchall()
 o=c.execute('SELECT o.learning,o.safety,o.cooperation,o.citizenship FROM outcomes o JOIN responses r ON o.project=r.project AND o.device=r.device JOIN invites i ON o.project=i.project AND o.device=i.code_hash WHERE o.project=?',(p,)).fetchall()
 n=len(o)
 return {'satisfaction_distribution':[sum(x[0]==score for x in rows) for score in range(1,6)],'outcomes':{'n':n,'averages':{k:round(sum(x[i] for x in o)/n,2) if n else None for i,k in enumerate(METRICS)}}}
