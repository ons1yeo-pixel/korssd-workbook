"""Local-only SQLite backup/restore. Never overwrite an existing destination."""
import argparse,sqlite3,os
from pathlib import Path
def check(c):
 if c.execute('PRAGMA integrity_check').fetchone()!=('ok',):raise ValueError('database integrity check failed')
 if [r[1] for r in c.execute('PRAGMA table_info(responses)')]!=['project','device','score','team','revision']:raise ValueError('schema mismatch')
 if c.execute('SELECT COUNT(*) FROM responses WHERE score NOT BETWEEN 1 AND 5 OR team NOT BETWEEN 1 AND 3 OR revision<1').fetchone()[0]:raise ValueError('invalid records')
 return c.execute('SELECT COUNT(*) FROM responses').fetchone()[0]
def copy_db(source,dest):
 source=Path(source).resolve();dest=Path(dest).resolve()
 if not source.is_file():raise ValueError('source not found')
 fd=os.open(dest,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600);os.close(fd)
 try:
  with sqlite3.connect(source.as_uri()+'?mode=ro',uri=True) as a,sqlite3.connect(dest) as b:
   check(a);a.backup(b);n=check(b)
  return n
 except BaseException:
  dest.unlink(missing_ok=True);raise
if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('mode',choices=['backup','restore']);p.add_argument('source');p.add_argument('new_destination');args=p.parse_args()
 print(f'{args.mode}: {copy_db(args.source,args.new_destination)} records; existing files unchanged')
