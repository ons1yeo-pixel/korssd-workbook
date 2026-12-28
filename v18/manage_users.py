"""Local console account provisioning. Passwords entered interactively, never committed."""
import argparse,getpass,sqlite3
from auth import create_user,grant,auth_db
p=argparse.ArgumentParser();s=p.add_subparsers(dest='action',required=True)
a=s.add_parser('add');a.add_argument('username');a.add_argument('role',choices=['owner','creator','leader']);a.add_argument('projects',nargs='*')
g=s.add_parser('grant');g.add_argument('username');g.add_argument('project')
d=s.add_parser('disable');d.add_argument('username')
args=p.parse_args()
try:
 if args.action=='add':
  password=getpass.getpass('New password (12+ characters): ')
  if password!=getpass.getpass('Confirm password: '):raise ValueError('passwords do not match')
  create_user(args.username,password,args.role,args.projects);print('Account created.')
 elif args.action=='grant':
  grant(args.username,args.project);print('Project access granted.')
 else:
  with auth_db() as c:c.execute('UPDATE users SET enabled=0 WHERE username=?',(args.username,));c.execute('DELETE FROM sessions WHERE username=?',(args.username,))
  print('Account disabled; sessions revoked.')
except (ValueError,sqlite3.Error) as e:p.exit(1,str(e)+'\n')
