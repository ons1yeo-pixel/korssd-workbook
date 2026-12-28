"""Gate a STATIC SYNTHETIC candidate artifact. Never publishes/hosts/deploys."""
import hashlib,json,os,re,shutil,subprocess,tempfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
FIXED=['index.html','app.js','style.css','qrcode.js','QR-LICENSE.txt','v1.6.html','v18/index.html','v18/admin.html','v18/creator.html','v18/creator.css','v18/creator.mjs','v18/storage.mjs','v18/archive.mjs','v18/app.mjs','v18/auth-ui.mjs','v18/admin.mjs','v18/report.mjs','v18/sw.js','v18/offline.html','v18/offline-client.mjs']
def verified(result,approved_sha,head):
 if result!='success' or not re.fullmatch('[0-9a-f]{40}',approved_sha or '') or approved_sha!=head:
  raise RuntimeError('QUALITY GATE BLOCKED: all browser jobs must succeed on this exact commit')
def package(dest,result,approved_sha,head):
 verified(result,approved_sha,head)
 dest=Path(dest)
 if dest.exists():raise FileExistsError(dest)
 files=list(FIXED)+['v18/media/catalog.json','v18/rev9/app.mjs','v18/rev9/storage.mjs','v18/rev9/offline-client.mjs','v18/rev10/app.mjs','v18/rev10/storage.mjs','v18/rev10/offline-client.mjs','v18/rev11/app.mjs','v18/rev11/storage.mjs','v18/rev11/offline-client.mjs','v18/rev12/app.mjs','v18/rev12/storage.mjs','v18/rev12/offline-client.mjs','v18/rev13/app.mjs','v18/rev13/storage.mjs','v18/rev13/offline-client.mjs']
 catalog=json.loads((ROOT/'v18/media/catalog.json').read_text(encoding='utf-8'))
 files.extend('v18/media/'+id+'.jpg' for id in sorted(catalog) if re.fullmatch('[a-z0-9-]+',id))
 audio=json.loads((ROOT/'v18/media/audio-catalog.json').read_text(encoding='utf-8'))
 files.append('v18/media/audio-catalog.json')
 for id,meta in audio.items():
  if not re.fullmatch('[a-z0-9-]+',id):raise ValueError('invalid audio id')
  path='v18/media/audio/'+id+'.mp3'
  if hashlib.sha256((ROOT/path).read_bytes()).hexdigest()!=meta['sha256']:raise ValueError('audio digest mismatch')
  files.append(path)
 for cfg in sorted((ROOT/'v18/projects').glob('*/project.json')):
  data=json.loads(cfg.read_text(encoding='utf-8'))
  if data.get('demo') is not True or cfg.parent.name!=data.get('id'):raise ValueError('non-synthetic project excluded')
  files.extend([str(cfg.relative_to(ROOT)),str((cfg.parent/'index.html').relative_to(ROOT))])
 with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
  out=Path(tmp)/'candidate';out.mkdir();manifest={}
  for f in files:
   src=ROOT/f
   if not src.is_file() or src.is_symlink():raise ValueError('invalid asset')
   target=out/f;target.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(src,target)
   manifest[f]=hashlib.sha256(target.read_bytes()).hexdigest()
  (out/'release-manifest.json').write_text(json.dumps({'commit':head,'gate':'success','mode':'static-synthetic-only','files':manifest},ensure_ascii=False,indent=2),encoding='utf-8')
  (out/'.nojekyll').write_text('')
  os.rename(out,dest)
 return manifest
if __name__=='__main__':
 head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()
 dest=Path(os.environ.get('KORSSD_CANDIDATE_DIR',str(ROOT/'release-candidate')))
 package(dest,os.environ.get('GATE_RESULT'),os.environ.get('GATE_SHA'),head)
 print('Static synthetic QA candidate created; no deployment performed.')
