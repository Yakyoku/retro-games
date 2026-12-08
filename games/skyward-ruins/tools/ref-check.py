# Unity 層が名前（文字列）で呼ぶ素材が実在するかを確かめる。名前の打ち間違いは Unity では例外にならず「絵が出ない・音が鳴らない」になるため。
# 対象: 2D の Sprite("名前")・SpriteName(種類)・"die_"+種類、3D の Put("名前")・SpriteName(空中の種類)、Play/PlayBgm/PlayJingleThenBgm、
#       audio_events.json の ev（EvType）・kind（SpawnKind）・cue・bgm、GameRunner.AreaBgm の曲名。
# 使い方: python3 tools/ref-check.py （エラー 0 で終了コード 0）
import json, re, os, sys
here = os.path.dirname(os.path.abspath(__file__)); A = os.path.join(here, '..', 'unity', 'SkywardRuins', 'Assets', 'SkywardRuins')
rd = lambda p: open(os.path.join(A, p), encoding='utf-8').read()
audio = set(json.loads(rd('Data/audio.json')).keys())
models = set(json.loads(rd('Data/models.json')).keys())
sprites = set(json.loads(rd('Art/sprites.json')).keys())
stage, sim = rd('Core/Stage.cs'), rd('Core/Sim.cs')
kinds = re.findall(r'(\w+)\s*=\s*\d+', re.search(r'enum SpawnKind\s*\{(.*?)\}', stage, re.S).group(1))
evtypes = [w for w in re.findall(r'\w+', re.search(r'enum EvType\s*\{(.*?)\}', sim, re.S).group(1))]
base = rd('Runtime/Game/GameViewBase.cs')
spname = dict(re.findall(r'case SpawnKind\.(\w+): return "(\w+)"', base))
errs, checked = [], 0
def need(name, pool, where):
    global checked; checked += 1
    if name not in pool: errs.append(f'{where}: "{name}" が見つからない')
src = {f: rd(f) for f in ['Runtime/Game/View2D.cs', 'Runtime/Game/View3D.cs', 'Runtime/Game/GameRunner.cs', 'Runtime/Game/TitleController.cs', 'Runtime/UI/UIKit.cs', 'Runtime/UI/SettingsMenu.cs', 'Runtime/UI/Hud.cs']}
for f, s in src.items():
    for n in re.findall(r'\bSprite\("([^"]+)"', s): need(n, sprites, f + ' Sprite')
    for n in re.findall(r'\bPut\("([^"]+)"', s): need(n, models, f + ' Put')
    for n in re.findall(r'\b(?:Play|PlayBgm)\("([^"]+)"', s): need(n, audio, f + ' 音')
    for a, b in re.findall(r'PlayJingleThenBgm\("([^"]+)",\s*"([^"]+)"', s): need(a, audio, f + ' 音'); need(b, audio, f + ' 曲')
for n in re.findall(r'"(bgm_\w+)"', src['Runtime/Game/GameRunner.cs']): need(n, audio, 'GameRunner 曲')
for k in kinds:
    if k == 'Fortress': continue                       # 要塞は "fortress" の固定名で描く（下で確認済み）
    n = spname.get(k)
    if n is None: errs.append(f'SpriteName: {k} の名前がない（"dart" で代用される）'); continue
    need(n, sprites, f'2D の絵（{k}）')
    if kinds.index(k) < kinds.index('Turret'): need(n, models, f'3D のモデル（空中 {k}）')
    if ('die_' + n) not in sprites and kinds.index(k) < kinds.index('Turret'): print(f'  参考: die_{n} は無く、爆発の共通絵で代用（意図どおり）')
ev = json.loads(rd('Data/audio_events.json'))['events']
for e in ev:
    need(e['ev'], set(evtypes), 'audio_events ev')
    if e.get('kind'): need(e['kind'], set(kinds), 'audio_events kind')
    if e.get('cue'): need(e['cue'], audio, f'audio_events {e["ev"]} cue')
    if e.get('bgm') and e['bgm'] not in ('-', '@area'): need(e['bgm'], audio, f'audio_events {e["ev"]} bgm')
# タイトルの守り手紹介（TitleController.Cast）が web/bestiary.json と同じで、絵が実在すること
best = json.load(open(os.path.join(here, '..', 'web', 'bestiary.json'), encoding='utf-8'))
cast = re.findall(r'\("(\w+)", "([^"]*)", "([^"]*)", "([^"]*)"\)', src['Runtime/Game/TitleController.cs'])
checked += 1
if [tuple(b[k] for k in ('sprite', 'name', 'role', 'lore')) for b in best] != cast: errs.append('TitleController.Cast が web/bestiary.json と食い違う')
for c in cast: need(c[0], sprites, 'タイトルの守り手紹介')
unused = sorted(audio - set(re.findall(r'"(\w+)"', json.dumps(ev) + ''.join(src.values()) + rd('Runtime/Services/AudioDirector.cs'))))
print(f'確認 {checked} 件、エラー {len(errs)} 件')
for e in errs: print('  NG', e)
if unused: print('  参考: どこからも名前で呼ばれていない音:', ', '.join(unused))
sys.exit(1 if errs else 0)
