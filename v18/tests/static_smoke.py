"""Smoke test the gated artifact from an HTTP server under an equivalent Pages subdirectory."""
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from urllib.request import urlopen
from urllib.error import HTTPError
import json,sys
candidate=Path(sys.argv[1]).resolve()
srv=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(candidate.parent)));t=Thread(target=srv.serve_forever,daemon=True);t.start()
base=f'http://127.0.0.1:{srv.server_port}/{candidate.name}/'
try:
 for s in ['','v18/','v18/creator.html','v18/sw.js','v18/offline-client.mjs','v18/app.mjs','v18/projects/germany/','v18/projects/germany/project.json','v18/projects/kansai-study-demo/','v18/projects/kansai-study-demo/project.json','v18/media/catalog.json','v18/media/bamboo.jpg','v18/media/audio-catalog.json','v18/media/audio/kansai-day-1-ko-v1.mp3','v18/rev9/app.mjs','v18/rev9/storage.mjs','v18/rev9/offline-client.mjs','v18/report.mjs','v18/rev10/app.mjs','v18/rev10/storage.mjs','v18/rev10/offline-client.mjs','v18/rev11/app.mjs','v18/rev11/storage.mjs','v18/rev11/offline-client.mjs','v18/rev12/app.mjs','v18/rev12/storage.mjs','v18/rev12/offline-client.mjs','v18/rev13/app.mjs','v18/rev13/storage.mjs','v18/rev13/offline-client.mjs']:
  with urlopen(base+s,timeout=3) as r:assert r.status==200 and r.read()
 with urlopen(base+'v18/projects/germany/project.json') as r:assert json.load(r)['demo'] is True
 for s in ['v18/api/stats/germany','v18/server.py','v18/runtime/auth.sqlite']:
  try:urlopen(base+s);raise AssertionError(s)
  except HTTPError as e:assert e.code==404
 print('PASS static packaged artifact under subdirectory; prohibited server routes/files absent.')
finally:srv.shutdown();srv.server_close()
