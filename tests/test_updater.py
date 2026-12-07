import importlib.util,hashlib,json,pathlib,tempfile,unittest,zipfile
ROOT=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('updater',ROOT/'tools/update_esphome.py');updater=importlib.util.module_from_spec(spec);spec.loader.exec_module(updater)
class UpdateTest(unittest.TestCase):
 def test_preserves_configuration_and_creates_backup(self):
  with tempfile.TemporaryDirectory() as tmp:
   root=pathlib.Path(tmp);target=root/'config';(target/'packages').mkdir(parents=True)
   (target/'secrets.yaml').write_text('private');(target/'device.yaml').write_text('custom');(target/'packages/core.yaml').write_text('old')
   blob=b'new';release=root/'release.zip'
   with zipfile.ZipFile(release,'w') as z:
    z.writestr('packages/core.yaml',blob);z.writestr('release.json',json.dumps({'version':'test','files':{'packages/core.yaml':hashlib.sha256(blob).hexdigest()}}))
   updater.install(release,target);self.assertEqual((target/'packages/core.yaml').read_text(),'old')
   backup=updater.install(release,target,True)
   self.assertEqual((target/'secrets.yaml').read_text(),'private');self.assertEqual((target/'device.yaml').read_text(),'custom')
   self.assertEqual((backup/'packages/core.yaml').read_text(),'old');self.assertEqual((target/'packages/core.yaml').read_text(),'new')
 def test_rejects_paths_and_bad_checksums(self):
  with tempfile.TemporaryDirectory() as tmp:
   for name,digest in [('../secrets.yaml',hashlib.sha256(b'bad').hexdigest()),('packages/core.yaml','wrong')]:
    p=pathlib.Path(tmp)/'bad.zip'
    with zipfile.ZipFile(p,'w') as z:z.writestr(name,b'bad');z.writestr('release.json',json.dumps({'version':'test','files':{name:digest}}))
    with self.assertRaises(ValueError):updater.install(p,pathlib.Path(tmp)/'config',True)
