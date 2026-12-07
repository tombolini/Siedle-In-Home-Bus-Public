#!/usr/bin/env python3
"""Validate, back up and install a Siedle source release without touching secrets/root YAML.

python3 update_esphome.py release.zip --target /config/esphome --apply
Omit --apply for a dry run. Compile/install wirelessly in ESPHome Device Builder afterwards.
"""
import argparse,datetime,hashlib,json,pathlib,shutil,tempfile,zipfile

def install(release,target,apply=False):
    target=pathlib.Path(target).resolve()
    with zipfile.ZipFile(release) as archive:
        manifest=json.loads(archive.read('release.json'))
        files=manifest.get('files',{})
        if not files or len(files)>150: raise ValueError('Invalid file count')
        if sum(archive.getinfo(name).file_size for name in files)>2_000_000: raise ValueError('Release too large')
        contents={}
        for name,digest in files.items():
            path=pathlib.PurePosixPath(name)
            if path.is_absolute() or '..' in path.parts or not (name.startswith('packages/') or name.startswith('components/siedle_inhome_bus/')):
                raise ValueError('Disallowed destination: '+name)
            destination=(target/name).resolve()
            if not destination.is_relative_to(target): raise ValueError('Destination escapes target')
            blob=archive.read(name)
            if len(blob)>256_000 or hashlib.sha256(blob).hexdigest()!=digest: raise ValueError('Checksum mismatch: '+name)
            contents[name]=blob
    print('Validated',manifest['version'],':',len(contents),'source files. Root device YAML and secrets are preserved.')
    if not apply: return None
    target.mkdir(parents=True,exist_ok=True)
    stamp=datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    backup=target/'archive'/('siedle-before-'+stamp);backup.mkdir(parents=True)
    existed=[];created=[]
    try:
        for name,blob in contents.items():
            dest=target/name
            if dest.exists():
                saved=backup/name;saved.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(dest,saved);existed.append(name)
            else: created.append(name)
            dest.parent.mkdir(parents=True,exist_ok=True)
            with tempfile.NamedTemporaryFile(dir=dest.parent,delete=False) as temp:
                temp.write(blob);temporary=pathlib.Path(temp.name)
            temporary.chmod((dest.stat().st_mode & 0o777) if dest.exists() else 0o644)
            temporary.replace(dest)
        (backup/'rollback.json').write_text(json.dumps({'existed':existed,'created':created},indent=2))
        (target/'.siedle-release.json').write_text(json.dumps(manifest,indent=2))
    except BaseException:
        for name in existed: shutil.copy2(backup/name,target/name)
        for name in created:
            if (target/name).exists(): (target/name).unlink()
        raise
    print('Installed source; backup:',backup)
    print('Next: ESPHome Device Builder -> Validate -> Install -> Wirelessly. No device was flashed by this script.')
    return backup

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('release');p.add_argument('--target',default='.');p.add_argument('--apply',action='store_true');a=p.parse_args()
    install(a.release,a.target,a.apply)
