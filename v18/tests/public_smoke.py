"""Verify the exact public synthetic preview byte-for-byte; no credentials or writes."""
import hashlib,json,time,urllib.request,urllib.error
BASE='https://ons1yeo-pixel.github.io/korssd-workbook/'
EXPECTED='9894c5e7461b3f89ac4f8df2ee76b001ea99cff2'
def get(path):
 req=urllib.request.Request(BASE+path,headers={'Cache-Control':'no-cache','User-Agent':'KORSSD-syntheticQA/1.8'})
 with urllib.request.urlopen(req,timeout=15) as r:
  if r.status!=200 or not r.geturl().startswith(BASE):raise RuntimeError('unexpected HTTP response')
  return r.read()
manifest=None
for i in range(24):
 try:
  m=json.loads(get('v18/release-manifest.json'))
  if m.get('commit')==EXPECTED:manifest=m;break
 except (OSError,ValueError):pass
 time.sleep(10)
assert manifest is not None,'approved preview not publicly accessible within 4 minutes'
assert manifest['gate']=='success' and manifest['mode']=='static-synthetic-only'
for path,sha in manifest['files'].items():
 assert hashlib.sha256(get(path)).hexdigest()==sha,path+' mismatch'
assert hashlib.sha256(get('')).hexdigest()==manifest['files']['index.html'], 'V1.7 root changed'
for path in ['v18/server.py','v18/runtime/auth.sqlite','v18/api/stats/germany','v18/tests/secure.cjs']:
 try:get(path);raise AssertionError('unexpected public file '+path)
 except urllib.error.HTTPError as e:assert e.code==404
print('PASS HTTPS approved manifest and '+str(len(manifest['files']))+' file digests; unchanged V1.7 root; forbidden files and server API absent')
