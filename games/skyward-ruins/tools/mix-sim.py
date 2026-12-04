# 激しい場面の音の重なりを、AudioDirector.cs と同じ規則（間隔・同時数・優先度・合計 12 音・重なりに応じて 0.85/0.7/0.55 倍）で合成し、
# 音割れ（振幅 1.0 超）が起きないかを数値で確かめる。耳での確認の代わりではない（週末の実機確認は別）。
# 実行: python3 -I tools/mix-sim.py  → tools/preview/mix-sim.wav と結果の表示
import json, wave, struct, sys, os
HERE = os.path.dirname(os.path.abspath(__file__))
AUD = os.path.join(HERE, '..', 'unity', 'SkywardRuins', 'Assets', 'SkywardRuins', 'Audio')
meta = json.load(open(os.path.join(HERE, '..', 'unity', 'SkywardRuins', 'Assets', 'SkywardRuins', 'Data', 'audio.json')))
SR = 22050
def load(n):
    w = wave.open(os.path.join(AUD, n + '.wav')); d = w.readframes(w.getnframes())
    return [v / 32768 for v in struct.unpack('<%dh' % (len(d) // 2), d)]
clips = {n: load(n) for n in meta}
MASTER, BGM, SFX = [float(v) for v in os.environ.get("MIXVOL", "0.8,0.7,0.8").split(",")]   # 既定は設定の初期値（Settings.cs）
DUR = 8.0
# 場面：要塞戦で対空を押しっぱなし、敵の 5 方向弾と砲台の弾が続き、空中敵 4 機が同時に爆発、地上物 3 つ、爆撃の連続、最後に要塞撃破
events = []
t = 0.0
while t < DUR: events.append((t, 'air_fire')); t += 0.12
for k in range(16): events.append((0.25 + k * 0.45, 'enemy_fire')); events.append((0.27 + k * 0.45, 'enemy_fire'))
for k in range(4): events.append((1.0, 'air_kill'))
for k in range(3): events.append((2.0 + k * 0.02, 'ground_kill'))
t = 0.5
while t < DUR: events.append((t, 'ground_fire')); events.append((t + 0.3, 'bomb_land')); t += 0.35
for k in range(5): events.append((3.0 + k * 0.06, 'armor_hit'))
events += [(3.5, 'core_open'), (4.0, 'fortress_destroyed'), (4.05, 'air_kill'), (4.1, 'ground_kill'), (5.5, 'extend')]
events.sort()
voices = []   # [start, name, gain, len]
BUDGET = 1.1; bgduck = []   # 合計音量の上限／曲を下げる時刻（大きな重要音）
last = {}; played = 0; dropped = 0
for (t, n) in events:
    m = meta[n]
    if n in last and t - last[n] < m['cooldown']: dropped += 1; continue
    active = [v for v in voices if v[0] <= t < v[0] + v[3]]
    same = [v for v in active if v[1] == n]
    if len(same) >= m['maxVoices']:
        oldest = min(same, key=lambda v: v[0]); oldest[3] = t - oldest[0]   # 最古を止めて差し替え
    elif len(active) >= 12:
        low = [v for v in active if meta[v[1]]['priority'] <= m['priority']]
        if not low: dropped += 1; continue
        lo = min(low, key=lambda v: (meta[v[1]]['priority'], v[0])); lo[3] = t - lo[0]
    na = len(active); duck = 0.55 if na > 9 else 0.7 if na > 6 else 0.85 if na > 3 else 1.0   # AudioDirector.Duck と同じ
    gsum = sum(v[2] for v in active)
    gain = min(1.0, m['gain'] * SFX * MASTER * duck)
    gain = min(gain, max(0.12 * SFX * MASTER, BUDGET - gsum))      # 同時に鳴っている音量の合計に上限（AudioDirector と同じ）
    if m['priority'] >= 9: bgduck.append(t)
    voices.append([t, n, gain, len(clips[n]) / SR]); last[n] = t; played += 1
out = [0.0] * int(DUR * SR)
bg = clips['bgm_fortress']; g = meta['bgm_fortress']['gain'] * BGM * MASTER
for i in range(len(out)):
    t = i / SR; k = 1.0
    for d in bgduck:
        if d <= t < d + 1.2: k = min(k, 0.55 + 0.45 * (t - d) / 1.2)   # 重要音の直後 1.2 秒は曲を 55% から戻す
    out[i] += bg[i % len(bg)] * g * k
for (t0, n, gain, ln) in voices:
    c = clips[n]; s0 = int(t0 * SR)
    for i in range(min(len(c), int(ln * SR))):
        if s0 + i < len(out): out[s0 + i] += c[i] * gain
peak = max(abs(v) for v in out); over = sum(1 for v in out if abs(v) > 1.0)
rms = (sum(v * v for v in out) / len(out)) ** 0.5
w = wave.open(os.path.join(HERE, 'preview', 'mix-sim.wav'), 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
w.writeframes(b''.join(struct.pack('<h', max(-32767, min(32767, int(v * 32767)))) for v in out)); w.close()
import math
print(f'events {len(events)} played {played} dropped {dropped} peak {peak:.3f} ({20*math.log10(peak):.1f} dBFS) clipped_samples {over} rms {20*math.log10(rms):.1f} dBFS')
sys.exit(1 if over else 0)
