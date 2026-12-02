"""Apply a reviewed overlay to a NEW local site copy; preserve all unlisted paths."""
import argparse
import hashlib
import json
import shutil
import tempfile
from pathlib import Path, PurePosixPath
from zipfile import ZipFile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('archive', type=Path)
parser.add_argument('current', type=Path)
parser.add_argument('output', type=Path)
args = parser.parse_args()
base = args.current.resolve()
out = args.output.resolve()
if out.exists() or out.is_relative_to(base) or not (base/'progress/index.html').is_file():
    parser.error('Choose the current site directory and a new output outside it.')
def checksum(content):
    return hashlib.sha256(content).hexdigest()
with ZipFile(args.archive) as z:
    manifest = json.loads(z.read('manifest.json'))
    if manifest.get('deleted') != [] or manifest['baselineUrl'] != 'https://hidden-world-earth-core.netlify.app/':
        parser.error('Unexpected site or deletion list.')
    for f in manifest['files']:
        name = PurePosixPath(f['path'])
        src = base/name
        if name.is_absolute() or '..' in name.parts or not src.resolve().is_relative_to(base):
            parser.error('Invalid path: '+str(name))
        candidate = z.read('site/'+str(name))
        if checksum(candidate) != f['sha256']: parser.error('Damaged candidate: '+str(name))
        if src.exists():
            if not src.is_file() or checksum(src.read_bytes()) not in (f['baseSha256'],f['sourceBuildSha256'],f['sha256']):
                parser.error('Independent change in '+str(name))
        elif f['baseSha256'] is not None:
            parser.error('Missing baseline file: '+str(name))
    out.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out.parent) as tmp:
        stage=Path(tmp)/'site'
        shutil.copytree(base,stage,symlinks=True)
        for f in manifest['files']:
            dest=stage/f['path']
            if dest.is_symlink() or not dest.parent.resolve().is_relative_to(stage): parser.error('Symlink at '+f['path'])
            dest.parent.mkdir(parents=True,exist_ok=True)
            dest.write_bytes(z.read('site/'+f['path']))
        stage.rename(out)
print('Local candidate staged:',out)
