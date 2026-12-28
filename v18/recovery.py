"""Offline maintenance backup/restore for the synthetic server. Stop server first.
Never upload these bundles. Restore always creates a new directory, and clears sessions.
"""
import argparse, hashlib, json, os, shutil, sqlite3
from pathlib import Path
from contextlib import closing
from db_backup import copy_db, check
from project_schema import ROOT, validate_project, generate, project_id

def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()

def ensure_file(p):
    if not p.is_file() or p.is_symlink(): raise ValueError('missing/unsafe file')
    return p

def auth_check(c):
    if c.execute('PRAGMA integrity_check').fetchone()!=('ok',): raise ValueError('auth integrity')
    if c.execute('PRAGMA foreign_key_check').fetchone() is not None: raise ValueError('auth references')
    if not {'users','grants','sessions','login_limits'} <= {r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table'")}: raise ValueError('auth schema')
    if c.execute("SELECT COUNT(*) FROM users WHERE length(salt)!=16 OR length(hash)!=32 OR rounds<600000 OR role NOT IN ('owner','creator','leader') OR enabled NOT IN (0,1)").fetchone()[0]: raise ValueError('auth records')

def copy_auth(src,dst):
    ensure_file(src)
    fd=os.open(dst,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600);os.close(fd)
    with closing(sqlite3.connect(src.resolve().as_uri()+'?mode=ro',uri=True)) as a, closing(sqlite3.connect(dst)) as b:
        auth_check(a);a.backup(b);auth_check(b)
        # A recovered database cannot revive prior administrator sessions.
        b.execute('DELETE FROM sessions');b.execute('DELETE FROM login_limits');b.commit()

def config(p):
    return validate_project(json.loads(ensure_file(p).read_text(encoding='utf-8')))

def runtime_configs(root):
    if not root.exists(): return []
    if not root.is_dir() or root.is_symlink():raise ValueError('unsafe projects directory')
    result=[]
    for folder in sorted(root.iterdir()):
        if not folder.is_dir() or folder.is_symlink():raise ValueError('unsafe project directory')
        p=config(folder/'project.json')
        if p['id']!=folder.name or (ROOT/'projects'/p['id']).exists():raise ValueError('project collision')
        result.append(p)
    return result

def validate_state(dest,projects):
    known={p['id']:p for p in [validate_project(json.loads(ensure_file(f).read_text(encoding='utf-8')),legacy=True) for f in (ROOT/'projects').glob('*/project.json')]+projects}
    with closing(sqlite3.connect((dest/'survey.sqlite').resolve().as_uri()+'?mode=ro',uri=True)) as c:
        check(c)
        if [r[1] for r in c.execute('PRAGMA table_info(invites)')]!=['project','code_hash','team']:raise ValueError('invite schema')
        for p,n in c.execute('SELECT project,COUNT(*) FROM invites GROUP BY project'):
            if p not in known or n>known[p]['participants']:raise ValueError('invite limit')
        for p,h,t in c.execute('SELECT project,code_hash,team FROM invites'):
            if p not in known or len(h)!=64 or any(x not in '0123456789abcdef' for x in h) or t not in (1,2,3): raise ValueError('invite record')
        # Legacy UUID rows are preserved but not included in anonymous stats.
        for p,h,t in c.execute('SELECT project,device,team FROM responses'):
            if p not in known:raise ValueError('unknown response project')
            if len(h)==64 and c.execute('SELECT team FROM invites WHERE project=? AND code_hash=?',(p,h)).fetchone()!=(t,):raise ValueError('response without matching invite')
        if c.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='outcomes'").fetchone():
            if [r[1] for r in c.execute('PRAGMA table_info(outcomes)')]!=['project','device','learning','safety','cooperation','citizenship']:raise ValueError('outcomes schema')
            for p,h,*values in c.execute('SELECT * FROM outcomes'):
                if p not in known or any(type(x) is not int or not 1<=x<=5 for x in values) or not c.execute('SELECT 1 FROM responses r JOIN invites i ON r.project=i.project AND r.device=i.code_hash WHERE r.project=? AND r.device=?',(p,h)).fetchone():raise ValueError('outcome record')
    with closing(sqlite3.connect((dest/'auth.sqlite').resolve().as_uri()+'?mode=ro',uri=True)) as c:auth_check(c)

def new_dir(dest):
    dest=Path(dest).absolute()
    dest.mkdir(mode=0o700,parents=False,exist_ok=False)
    return dest

def manifest(dest):
    paths=[dest/'survey.sqlite',dest/'auth.sqlite',*sorted((dest/'projects').glob('*/project.json'))]
    return {'format':1,'mode':'offline-synthetic-maintenance','files':{str(p.relative_to(dest)):sha(ensure_file(p)) for p in paths}}

def materialize(survey,auth,projects,dest):
    dest=new_dir(dest)
    try:
        copy_db(ensure_file(Path(survey)),dest/'survey.sqlite')
        copy_auth(Path(auth),dest/'auth.sqlite')
        (dest/'projects').mkdir(mode=0o700)
        for p in projects:generate(p,dest/'projects')
        validate_state(dest,projects)
        (dest/'manifest.json').write_text(json.dumps(manifest(dest),indent=2),encoding='utf-8')
        return dest
    except BaseException:
        shutil.rmtree(dest);raise

def backup(survey,auth,projects,dest):
    root=Path(projects).resolve();dest=Path(dest).absolute()
    if dest.resolve().is_relative_to(root):raise ValueError('destination inside source projects')
    return materialize(survey,auth,runtime_configs(root),dest)

def restore(bundle,dest):
    bundle=Path(bundle).resolve()
    expected=json.loads(ensure_file(bundle/'manifest.json').read_text(encoding='utf-8'))
    if expected!=manifest(bundle):raise ValueError('backup checksum mismatch')
    projects=runtime_configs(bundle/'projects')
    validate_state(bundle,projects)
    return materialize(bundle/'survey.sqlite',bundle/'auth.sqlite',projects,dest)

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    sub=p.add_subparsers(dest='action',required=True)
    b=sub.add_parser('backup');b.add_argument('survey');b.add_argument('auth');b.add_argument('projects');b.add_argument('destination')
    r=sub.add_parser('restore');r.add_argument('bundle');r.add_argument('destination')
    a=p.parse_args()
    out=backup(a.survey,a.auth,a.projects,a.destination) if a.action=='backup' else restore(a.bundle,a.destination)
    print('Verified new '+a.action+' directory. Existing source unchanged. Sessions revoked in copy.')
