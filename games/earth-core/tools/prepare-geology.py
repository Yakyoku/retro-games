"""Download CC0 geological surface scans and resize them for offline deployment."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import json, subprocess, io
from PIL import Image
out = Path(__file__).resolve().parents[1] / 'assets/geology'
out.mkdir(exist_ok=True)
def get(url):
    return subprocess.check_output(['curl','-fsSL','--max-time','60',url])
def prepare(name):
    files=json.loads(get('https://api.polyhaven.com/files/'+name))
    for layer in ('Diffuse','nor_gl','arm'):
        item=files[layer]['1k']['jpg']
        im=Image.open(io.BytesIO(get(item['url']))).convert('RGB')
        im.save(out/f'{name}-{layer}.webp', quality=91, method=6)
with ThreadPoolExecutor(3) as workers:
    list(workers.map(prepare,['rock_face','rock_boulder_cracked','rock_ground_02']))
