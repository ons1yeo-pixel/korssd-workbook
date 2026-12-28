import unittest,json,sys,tempfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
from compile_itinerary import compile_plan
from project_schema import generate,validate_project,media_catalog,audio_catalog
import hashlib
class ContentTest(unittest.TestCase):
 def test_itinerary_bank_and_content_integrity(self):
  plan=json.loads((ROOT/'itinerary-definitions'/'kansai-study-demo.json').read_text())
  p=compile_plan(plan);self.assertEqual(p['demo'],True);self.assertEqual(len(p['days']),4);self.assertEqual(len(p['lessons']),18)
  self.assertEqual(len(p['schedule']),19);self.assertEqual(sum(len(l['extra_questions']) for l in p['lessons']),36)
  rich=[l for l in p['lessons'] if 'learning' in l]
  self.assertEqual(len(rich),16);self.assertEqual([sum(l['day']==d for l in rich) for d in range(1,5)],[4,5,3,4])
  self.assertEqual(sum(len(l['learning']['quiz']) for l in rich),32);self.assertEqual(sum(len(l['learning']['facts']) for l in rich),48)
  self.assertTrue(all(l['learning'].get('visual') for l in rich))
  modules=[l for l in rich if l['day']==2]
  self.assertEqual(len(p['assessment']['questions']),8)
  self.assertEqual({domain:sum(q['domain']==domain for q in p['assessment']['questions']) for domain in ['culture','science','safety','citizenship']},{'culture':2,'science':2,'safety':2,'citizenship':2})
  self.assertEqual(len(audio_catalog()),4)
  for day in p['days']:
   n=day['narration'];meta=audio_catalog()[n['id']];raw=(ROOT/'media/audio'/(n['id']+'.mp3')).read_bytes()
   self.assertEqual(hashlib.sha256(raw).hexdigest(),meta['sha256']);self.assertEqual(len(raw),meta['bytes']);self.assertTrue(90<=n['seconds']<=180)
   self.assertEqual(hashlib.sha256(n['transcript'].encode()).hexdigest(),meta['transcript_sha256'])
  for mutate in [lambda doc:doc['assessment']['questions'][0].update(correct=9),lambda doc:doc['assessment']['questions'][0].update(unit='unknown'),lambda doc:doc['days'][0]['narration'].update(transcript='changed')]:
   bad=json.loads(json.dumps(p));mutate(bad)
   with self.assertRaises(ValueError):validate_project(bad)
  self.assertEqual([l['id'] for l in modules],['arashiyama-bridge','arashiyama-bamboo','kiyomizu','doshisha','kyoto-reflect'])
  self.assertEqual([len(d['route']['points']) for d in p['days']],[4,3,1,3])
  self.assertEqual([q['unit'] for q in p['days'][1]['route']['points']],['arashiyama-bridge','kiyomizu','doshisha'])
  self.assertEqual([l['learning']['visual']['kind'] for l in modules],['compare','sequence','structure','timeline','sequence'])
  for mutate in [
   lambda doc:doc['days'][1]['route']['points'][0].update(x=999),
   lambda doc:doc['days'][1]['route']['points'][0].update(unit='kobe-dri'),
   lambda doc:doc['days'][0]['route']['sources'][0].update(url='http://example.com'),
   lambda doc:doc['lessons'][6]['learning']['visual'].update(kind='invalid'),
  ]:
   bad=json.loads(json.dumps(p));mutate(bad)
   with self.assertRaises(ValueError):validate_project(bad)
  self.assertTrue(all(l['day']==2 for l in modules));self.assertEqual(sum(len(l['learning']['quiz']) for l in modules),10);self.assertEqual(sum(len(l['learning']['facts']) for l in modules),15)
  bad=json.loads(json.dumps(p));bad['lessons'][6]['learning']['quiz'][0]['correct']=8
  with self.assertRaises(ValueError):validate_project(bad)
  self.assertEqual({x['photo'] for x in p['lessons'] if 'photo' in x},set(media_catalog()))
  self.assertTrue(all((ROOT/'media'/(id+'.jpg')).is_file() for id in media_catalog()))
  self.assertEqual([l['day'] for l in p['lessons'] if l['id'] in ['arashiyama-bamboo','kiyomizu','doshisha']],[2,2,2])
  self.assertTrue(all(l.get('mission') and l.get('question') and l.get('body') for l in p['lessons']))
  self.assertTrue(all(x['safety'] and x['focus'] for x in p['days']))
  self.assertEqual(p,json.loads((ROOT/'projects/kansai-study-demo/project.json').read_text()))
  with tempfile.TemporaryDirectory() as d:
   new=validate_project({**p,'id':'second-content-demo'});self.assertTrue(generate(new,d).is_dir())
   with self.assertRaises(FileExistsError):generate(new,d)
  bad=json.loads(json.dumps(plan));bad['days'][0]['stops'][1]['activities']=['unknown']
  with self.assertRaisesRegex(ValueError,'미등록'):compile_plan(bad)
  bad=json.loads(json.dumps(p));bad['lessons'][0]['photo']='https://private.example.com/raw.jpg'
  with self.assertRaises(ValueError):validate_project(bad)
  bad=json.loads(json.dumps(p));bad['lessons'][1]['id']=bad['lessons'][0]['id']
  with self.assertRaises(ValueError):validate_project(bad)
if __name__=='__main__':unittest.main()
