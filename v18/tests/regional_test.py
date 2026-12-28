import unittest,json,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
from compile_itinerary import compile_plan
class RegionBanks(unittest.TestCase):
 def test_region_candidates(self):
  index=json.loads((ROOT/'research/japan-regional-index.json').read_text())
  self.assertEqual({x['region'] for x in index},{'kansai','kyushu','kanto','hokkaido'})
  for region in ('kyushu','kanto','hokkaido'):
   bank=json.loads((ROOT/'content-bank'/(region+'.json')).read_text())
   keys=list(bank);self.assertEqual(len(keys),4);self.assertEqual({x['id'] for x in index if x['region']==region},set(keys))
   # Independent days in an artificial fixture; not a feasible travel itinerary.
   plan={'schema_version':18,'demo':True,'id':region+'-schema-test','title':'합성 검증','type':'overseas','year':2027,'participants':30,'unit':'person','bank':region,'days':[{'day':i,'title':'검증 단위','focus':'학습','safety':'공식 제한 확인','stops':[{'time':'검증','activity':'독립 후보','activities':[k]}]} for i,k in enumerate(keys,1)]}
   out=compile_plan(plan);self.assertEqual(len(out['lessons']),4);self.assertEqual(sum(1+len(l['extra_questions']) for l in out['lessons']),12)
   self.assertTrue(all(l['source'].startswith('https://') for l in out['lessons']))
   self.assertTrue(all(l['learning']['visual'] and len(l['learning']['facts'])==3 and len(l['learning']['quiz'])==2 for l in out['lessons']))
if __name__=='__main__':unittest.main()
