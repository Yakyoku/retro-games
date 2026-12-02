"""Create a local, additive overlay from the audited public inventory and a built candidate."""
import argparse
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED, ZipInfo

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('candidate', type=Path)
parser.add_argument('output', type=Path, help='Save outside dist')
args = parser.parse_args()
build = args.candidate.resolve()
output = args.output.resolve()
if output.is_relative_to(build):
    parser.error('Save the ZIP outside the build directory.')
baseline = json.loads((root/'docs/batch1/production-manifest.json').read_text())
known = {p: (local, live) for p,local,live in baseline['files']}
if any(not (build/p).is_file() for p in known):
    parser.error('This build omits an original site file.')
html = (build/'progress/index.html').read_text()
if 'id="dot-independent-review"' not in html or 'id="local-checks"' not in html:
    parser.error('The preserved review and the candidate report are both required.')
records = []
def add(zip_file, name, content):
    entry = ZipInfo(name, (2026, 12, 2, 0, 0, 0))
    entry.external_attr = 0o100644 << 16
    zip_file.writestr(entry, content, compress_type=ZIP_DEFLATED, compresslevel=6)

output.parent.mkdir(parents=True, exist_ok=True)
tmp = output.with_suffix('.tmp')
try:
    with ZipFile(tmp, 'w') as archive:
        for f in sorted(build.rglob('*')):
            if not f.is_file(): continue
            path = f.relative_to(build).as_posix()
            content = f.read_bytes()
            digest = hashlib.sha256(content).hexdigest()
            local, live = known.get(path, (None,None))
            if digest in (local, live): continue
            add(archive, 'site/'+path, content)
            records.append(dict(path=path, baseSha256=live, sourceBuildSha256=baseline.get('committedSourceOverrides',{}).get(path,local), sha256=digest))
        add(archive, 'stage-review.py', (root/'tools/stage-review.py').read_bytes())
        manifest = dict(source=baseline['source'], baselineUrl=baseline['url'], algorithm='SHA-256',
                        files=records, deleted=[])
        add(archive, 'manifest.json', (json.dumps(manifest, ensure_ascii=False, indent=2)+'\n').encode())
    with ZipFile(tmp) as archive:
        assert archive.testzip() is None
    tmp.replace(output)
finally:
    tmp.unlink(missing_ok=True)
print(len(records), 'files;', output.stat().st_size, 'bytes;', hashlib.sha256(output.read_bytes()).hexdigest())
