"""Local authentication store; separate from anonymous survey database."""
import sqlite3,os,re,secrets,hashlib,hmac,time
from contextlib import contextmanager
from pathlib import Path
ROOT=Path(__file__).resolve().parent
AUTH_DB=Path(os.environ.get('KORSSD_AUTH_DB',str(ROOT/'runtime'/'auth.sqlite')))
ITERATIONS=600_000
SESSION_SECONDS=8*3600
USER_RE=re.compile(r'^[a-z][a-z0-9_-]{2,39}$')
ROLES={'owner','creator','leader'}
DUMMY_SALT=b'\x00'*16
def hash_password(password,salt,rounds=ITERATIONS):
 return hashlib.pbkdf2_hmac('sha256',password.encode('utf-8'),salt,rounds)
def digest(token):return hashlib.sha256(token.encode('ascii')).hexdigest()
@contextmanager
def auth_db():
 AUTH_DB.parent.mkdir(parents=True,exist_ok=True)
 c=sqlite3.connect(AUTH_DB,timeout=10);c.execute('PRAGMA foreign_keys=ON')
 try:
  c.executescript("""CREATE TABLE IF NOT EXISTS users(username TEXT PRIMARY KEY,role TEXT NOT NULL,salt BLOB NOT NULL,hash BLOB NOT NULL,rounds INTEGER NOT NULL,enabled INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS grants(username TEXT NOT NULL REFERENCES users(username),project TEXT NOT NULL,PRIMARY KEY(username,project));
CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,username TEXT NOT NULL REFERENCES users(username),expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS login_limits(key TEXT PRIMARY KEY,attempts INTEGER NOT NULL,until INTEGER NOT NULL);""")
  c.commit();yield c;c.commit()
 except: c.rollback();raise
 finally:c.close()
def create_user(username,password,role,projects=()):
 if not isinstance(username,str) or not USER_RE.fullmatch(username) or role not in ROLES:raise ValueError('invalid username or role')
 if not isinstance(password,str) or not 12<=len(password)<=128:raise ValueError('password must be 12–128 characters')
 from project_schema import project_id
 projects=[project_id(x) for x in projects]
 if role=='leader' and not projects:raise ValueError('leader requires a project grant')
 salt=secrets.token_bytes(16);secret=hash_password(password,salt)
 with auth_db() as c:
  c.execute('INSERT INTO users(username,role,salt,hash,rounds) VALUES(?,?,?,?,?)',(username,role,salt,secret,ITERATIONS))
  c.executemany('INSERT INTO grants VALUES(?,?)',[(username,x) for x in set(projects)])
def identity(username,c):
 row=c.execute('SELECT role,enabled FROM users WHERE username=?',(username,)).fetchone()
 if not row or not row[1]:return None
 return {'username':username,'role':row[0],'projects':[r[0] for r in c.execute('SELECT project FROM grants WHERE username=? ORDER BY project',(username,))]}
def login(username,password):
 if not isinstance(username,str) or not isinstance(password,str) or len(username)>40 or len(password)>128:return None,None,401
 now=int(time.time());key='local-login'
 with auth_db() as c:
  c.execute('BEGIN IMMEDIATE');c.execute('DELETE FROM login_limits WHERE until<=?',(now,))
  limited=c.execute('SELECT attempts FROM login_limits WHERE key=?',(key,)).fetchone()
  if limited and limited[0]>=10:return None,None,429
  row=c.execute('SELECT salt,hash,rounds,enabled FROM users WHERE username=?',(username,)).fetchone()
  candidate=hash_password(password,row[0] if row else DUMMY_SALT,row[2] if row else ITERATIONS)
  if not row or not hmac.compare_digest(candidate,row[1]) or not row[3]:
   c.execute('INSERT INTO login_limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=attempts+1',(key,now+300));return None,None,401
  c.execute('DELETE FROM login_limits WHERE key=?',(key,))
  c.execute('DELETE FROM sessions WHERE expires<=?',(now,))
  token=secrets.token_urlsafe(32);c.execute('INSERT INTO sessions VALUES(?,?,?)',(digest(token),username,now+SESSION_SECONDS))
  return token,identity(username,c),200
def session(token):
 if not isinstance(token,str) or not re.fullmatch(r'[A-Za-z0-9_-]{40,64}',token):return None
 with auth_db() as c:
  r=c.execute('SELECT username FROM sessions WHERE hash=? AND expires>?',(digest(token),int(time.time()))).fetchone()
  return identity(r[0],c) if r else None
def logout(token):
 if token and re.fullmatch(r'[A-Za-z0-9_-]{40,64}',token):
  with auth_db() as c:c.execute('DELETE FROM sessions WHERE hash=?',(digest(token),))
def grant(username,p):
 from project_schema import project_id
 with auth_db() as c:c.execute('INSERT OR IGNORE INTO grants VALUES(?,?)',(username,project_id(p)))
def allowed(actor,project=None,roles=None):
 return bool(actor and (roles is None or actor['role'] in roles) and (project is None or actor['role']=='owner' or project in actor['projects']))
