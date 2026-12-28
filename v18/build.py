"""Generate static demo workbooks only from explicit reviewed synthetic definitions."""
import json
from pathlib import Path
from project_schema import validate_project, generate
from compile_itinerary import compile_plan
root=Path(__file__).resolve().parent
if __name__=='__main__':
 revision=root/'rev13';revision.mkdir(exist_ok=True)
 for f in ('app.mjs','storage.mjs','offline-client.mjs'):(revision/f).write_bytes((root/f).read_bytes())
 for file in sorted((root/'project-definitions').glob('*.json')):
  p=validate_project(json.loads(file.read_text(encoding='utf-8')),legacy=True)
  generate(p,root/'projects',replace=True)
  print('generated',p['id'])

 for file in sorted((root/'itinerary-definitions').glob('*.json')):
  p=compile_plan(json.loads(file.read_text(encoding='utf-8')))
  generate(p,root/'projects',replace=True)
  print('generated',p['id'],len(p['lessons']),'activities')
