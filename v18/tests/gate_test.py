"""Negative gate check and static candidate validation. Synthetic only."""
import unittest,tempfile,sys,json,hashlib
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
from package_release import package
class GateTest(unittest.TestCase):
 def test_failure_or_unverified_commit_blocks_without_output(self):
  with tempfile.TemporaryDirectory() as tmp:
   out=Path(tmp)/'candidate';sha='a'*40
   for result,expected in [('failure',sha),('cancelled',sha),('skipped',sha),(None,sha),('success','b'*40),('success',None)]:
    with self.assertRaises(RuntimeError):package(out,result,expected,sha)
    self.assertFalse(out.exists())
 def test_success_allowlist_only(self):
  with tempfile.TemporaryDirectory() as tmp:
   out=Path(tmp)/'candidate';sha='a'*40
   files=package(out,'success',sha,sha);self.assertIn('v18/sw.js',files);self.assertIn('v18/projects/germany/project.json',files)
   self.assertTrue(all(not any(x in f for x in ['runtime','sqlite','server.py','manage_users','tests/', '.github','project-definitions']) for f in files))
   self.assertTrue((out/'release-manifest.json').is_file());self.assertEqual(json.loads((out/'release-manifest.json').read_text())['commit'],sha)
   for f,d in files.items():self.assertEqual(hashlib.sha256((out/f).read_bytes()).hexdigest(),d)
   self.assertFalse((out/'v18/runtime').exists())
if __name__=='__main__':unittest.main()
