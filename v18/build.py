"""Generate the synthetic static preview without touching the existing V1.7 page."""
import json,re,shutil
from pathlib import Path
root=Path(__file__).resolve().parent
for file in sorted((root/'project-definitions').glob('*.json')):
 p=json.loads(file.read_text(encoding='utf-8'))
 if not re.fullmatch(r'[a-z0-9][a-z0-9-]{0,99}',p['id']) or type(p['participants']) is not int or p['participants']<1 or not isinstance(p['title'],str) or len(p['lessons'])!=3 or not all(isinstance(l[k],str) and l[k].strip() for l in p['lessons'] for k in ('title','question')):raise ValueError(file.name)
 out=root/'projects'/p['id'];out.mkdir(parents=True,exist_ok=True);(out/'project.json').write_text(json.dumps(p,ensure_ascii=False,indent=2),encoding='utf-8');shutil.copy(root/'templates/workbook.html',out/'index.html')
