// 鉄骨レスキュー — 音の再生（Web Audio で端末内合成。録音素材・外部 API は使わない）。
// 系統: 曲（music）・効果音（sfx）・追加の環境音（ambient）を別の音量で調整できる。
// 曲は先読みスケジューラー（0.12 秒先まで予約）で鳴らす。ループの継ぎ目は拍で計算するので隙間が出ない。
// VR では位置に意味がある効果音だけ PannerNode（HRTF）で鳴らし、曲・結果音は頭の向きに依存させない。
// 危険の音（danger）は距離で弱めすぎない（rolloff を小さく、最低音量を確保）。
import { parseMML } from './mml.js';
import { SONGS } from './songs.js';
import { SFX } from './sfx.js';

const AC = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;

export class GameAudio {
  constructor() {
    this.ctx = null; this.ready = false;
    this.vol = { master: 0.8, music: 0.7, sfx: 0.9, ambient: 0.4 };
    this.ambientOn = true; this.spatial = false;
    this.song = null; this.songName = null; this.timer = null;
    this.channels = {}; this.parsed = {};
    for (const [k, s] of Object.entries(SONGS)) this.parsed[k] = s.tracks.map(parseMML);
    this.stats = { played: 0, interrupted: 0 };
  }
  // ユーザー操作の中で呼ぶ（iPad Safari・Quest Browser はこれがないと鳴らない）
  unlock() {
    if (!AC) return false;
    if (!this.ctx) {
      this.ctx = new AC({ latencyHint: 'interactive' });
      const c = this.ctx;
      this.buildGraph(c);
      // 無音を一度鳴らして経路を開く（iOS）
      const o = c.createBufferSource(); o.buffer = c.createBuffer(1, 1, 22050); o.connect(c.destination); o.start();
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    this.ready = true;
    return true;
  }
  buildGraph(c, { limiter = true } = {}) {
    this.master = c.createGain(); this.limiter = c.createDynamicsCompressor();
    this.limiter.threshold.value = -6; this.limiter.knee.value = 6; this.limiter.ratio.value = 4; this.limiter.attack.value = 0.002; this.limiter.release.value = 0.12;
    if (limiter) { this.master.connect(this.limiter); this.limiter.connect(c.destination); } else this.master.connect(c.destination);
    this.bus = { music: c.createGain(), sfx: c.createGain(), ambient: c.createGain() };
    for (const b of Object.values(this.bus)) b.connect(this.master);
    this.minor = c.createGain(); this.minor.connect(this.bus.sfx);   // 頻出の小さな音（足音・樽の着地など）。大事な音の間は下げる
    this.waves = [0.125, 0.25, 0.5].map((d) => this.pulseWave(d));
    this.noise = this.makeNoise();
    this.applyVolume();
  }
  // 測定用: 曲か効果音を 1 つ、端末内で書き出す（OfflineAudioContext）。音量の釣り合い・音割れ・無音の点検に使う
  static async renderOffline(kind, name, { limiter = false, sampleRate = 44100 } = {}) {
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const a = new GameAudio();
    const dur = kind === 'music' ? Math.min(30, a.musicDuration(name) + 0.4) : SFX[name].seg.reduce((t, q) => t + (q.par ? 0 : q.d), 0) + 0.2;
    const c = new OAC(1, Math.ceil(sampleRate * dur), sampleRate);
    a.ctx = c; a.ready = true; a.buildGraph(c, { limiter });
    if (kind === 'music') {
      const tracks = a.parsed[name], spb = 60 / tracks[0].tempo;
      for (const tr of tracks) for (const n of tr.notes) { const d = n.d * spb * (n.q / 8); a.voice(a.bus.music, n.w, n.f, n.f, 0.05 + n.t * spb, Math.max(0.03, d), (n.v / 15) * 0.42 * (SONGS[name].gain ?? 1), 'exp', 0, 0, Math.min(0.03, d * 0.3)); }
    } else a.play(name);
    const buf = await c.startRendering();
    const d = buf.getChannelData(0);
    let peak = 0, sum = 0, clip = 0, first = -1, last = -1;
    for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; sum += d[i] * d[i]; if (v >= 0.999) clip++; if (v > 0.003) { if (first < 0) first = i; last = i; } }
    const sound = last > first ? last - first + 1 : 0;
    // 音が鳴っている区間だけの RMS（短い効果音を曲と比べるため）
    let s2 = 0; for (let i = Math.max(0, first); i <= last; i++) s2 += d[i] * d[i];
    const db = (x) => (x > 0 ? 20 * Math.log10(x) : -120);
    // 音の高さの目安: 鳴っている区間の 1 秒あたりのゼロ交差数（ノイズ・倍音が多いほど大きい）
    let zc = 0; for (let i = Math.max(1, first); i <= last; i++) if ((d[i - 1] < 0) !== (d[i] < 0)) zc++;
    const zcr = sound > 0 ? Math.round(zc / (sound / sampleRate)) : 0;
    return { zcr, kind, name, seconds: +(d.length / sampleRate).toFixed(2), peakDb: +db(peak).toFixed(1), rmsDb: +db(Math.sqrt(s2 / Math.max(1, sound))).toFixed(1), clipped: clip, leadMs: first < 0 ? null : Math.round(first / sampleRate * 1000) };
  }
  // 測定用: 背景の曲＋頻出音の中で、ある効果音がどれだけ目立つか（その音がある／ない で書き出して差をとる）
  static async renderMix({ song = 'stage', jingle = null, busy = ['barrelBounce', 'crateOut', 'step'], target = 'jump', at = 1.0, sampleRate = 44100 } = {}) {
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const run = async (bg, withTarget) => {
      const a = new GameAudio(); const c = new OAC(1, sampleRate * 2.5, sampleRate);
      a.ctx = c; a.ready = true; a.buildGraph(c, { limiter: false });
      const name = jingle || song, tracks = a.parsed[name], spb = 60 / tracks[0].tempo;
      if (bg) {
        for (const tr of tracks) for (const n of tr.notes) { if (n.t * spb > 2.4) continue; const d = n.d * spb * (n.q / 8); a.voice(a.bus.music, n.w, n.f, n.f, 0.05 + n.t * spb, Math.max(0.03, d), (n.v / 15) * 0.42 * (SONGS[name].gain ?? 1), 'exp', 0, 0, Math.min(0.03, d * 0.3)); }
        if (jingle) a.duckFor(0.05, a.musicDuration(jingle));
        busy.forEach((b, i) => { for (let k = 0; k < 4; k++) a.play(b, { at: 0.2 + k * 0.45 + i * 0.07 }); });
      } else if (jingle) a.duckFor(0.05, a.musicDuration(jingle));
      if (withTarget) a.play(target, { at });
      return (await c.startRendering()).getChannelData(0);
    };
    // 全体（背景＋目的の音。目的の音で背景が下がる）と、目的の音だけ。残りの背景 ＝ 全体 − 目的の音
    const [w, t] = [await run(true, true), await run(false, true)];
    const i0 = Math.floor(at * sampleRate), i1 = i0 + Math.floor((SFX[target].seg.reduce((q, z) => q + (z.par ? 0 : z.d), 0)) * sampleRate);
    let es = 0, eb = 0; for (let i = i0; i < i1; i++) { es += t[i] * t[i]; const r = w[i] - t[i]; eb += r * r; }
    return { song: jingle || song, target, ratioDb: +(10 * Math.log10(es / Math.max(1e-12, eb))).toFixed(1) };
  }
  // 測定用: ループ曲を 2 周書き出して継ぎ目の前後の音量（50ms ごとの RMS）を比べる。単発の曲は最後の 20ms が十分小さいか（ぶつ切りでないか）
  static async renderSeam(name, { sampleRate = 44100 } = {}) {
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const a = new GameAudio(); const song = SONGS[name];
    const tracks = a.parsed[name], spb = 60 / tracks[0].tempo, beats = Math.max(...tracks.map((t) => t.beats)), len = beats * spb;
    const laps = song.loop ? 2 : 1;
    const c = new OAC(1, Math.ceil(sampleRate * (len * laps + 0.6)), sampleRate);
    a.ctx = c; a.ready = true; a.buildGraph(c, { limiter: false });
    for (let lap = 0; lap < laps; lap++) for (const tr of tracks) for (const n of tr.notes) { const d = n.d * spb * (n.q / 8); a.voice(a.bus.music, n.w, n.f, n.f, 0.05 + (n.t + lap * beats) * spb, Math.max(0.03, d), (n.v / 15) * 0.42 * (song.gain ?? 1), 'exp', 0, 0, Math.min(0.03, d * 0.3)); }
    const d = (await c.startRendering()).getChannelData(0);
    const win = Math.floor(0.05 * sampleRate), rms = [];
    for (let i = 0; i + win <= d.length; i += win) { let e = 0; for (let k = i; k < i + win; k++) e += d[k] * d[k]; rms.push(Math.sqrt(e / win)); }
    const active = rms.filter((x) => x > 1e-4).sort((x, y) => x - y), med = active[Math.floor(active.length / 2)] || 1e-9;
    const out = { name, loop: !!song.loop, seconds: +(len).toFixed(2) };
    if (song.loop) {
      const seam = Math.round((0.05 + len) / 0.05);
      const around = rms.slice(seam - 2, seam + 2);
      out.seamMin = +(Math.min(...around) / med).toFixed(2); out.seamMax = +(Math.max(...around) / med).toFixed(2);
      // 無音の長さ: 継ぎ目をまたぐ無音と、曲の中で一番長い無音（50ms 単位）
      const quiet = rms.map((x) => x < med * 0.05);
      const runAt = (i) => { if (!quiet[i]) return 0; let a = i, b = i; while (a > 0 && quiet[a - 1]) a--; while (b < quiet.length - 1 && quiet[b + 1]) b++; return b - a + 1; };
      out.seamGapMs = Math.max(runAt(seam - 1), runAt(seam), runAt(seam + 1)) * 50;
      let maxIn = 0; const lapWins = Math.round(len / 0.05); for (let i = 2; i < lapWins - 2; i++) maxIn = Math.max(maxIn, runAt(i));
      out.innerMaxGapMs = maxIn * 50;
      // 継ぎ目の直前・直後の音の数（拍の頭に音がないと「止まった」ように聞こえる）
      out.firstNoteAt = +Math.min(...tracks.map((t) => (t.notes[0] ? t.notes[0].t : 99))).toFixed(2);
    } else {
      const end = Math.round((0.05 + len) * sampleRate); let tail = 0;
      for (let i = Math.max(0, end - Math.floor(0.02 * sampleRate)); i < Math.min(d.length, end + Math.floor(0.3 * sampleRate)); i++) tail = Math.max(tail, Math.abs(d[i]));
      out.lastNoteEnd = +(Math.max(...tracks.map((t) => { const n = t.notes[t.notes.length - 1]; return n ? (n.t + n.d * (n.q / 8)) : 0; })) / beats).toFixed(3);
      out.tailAfterEnd = +tail.toFixed(4);
    }
    return out;
  }
  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {}); }
  resume() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); }
  get running() { return !!this.ctx && this.ctx.state === 'running'; }

  setVolume(v) { Object.assign(this.vol, v); this.applyVolume(); }
  applyVolume() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.vol.master * 0.9, t, 0.02);
    this.bus.music.gain.setTargetAtTime(this.vol.music * 0.5, t, 0.02);
    this.bus.sfx.gain.setTargetAtTime(this.vol.sfx * 0.6, t, 0.02);
    this.bus.ambient.gain.setTargetAtTime(this.ambientOn ? this.vol.ambient * 0.5 : 0, t, 0.05);
  }

  pulseWave(duty) {
    const n = 64, re = new Float32Array(n), im = new Float32Array(n);
    for (let k = 1; k < n; k++) { re[k] = 0; im[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty); }
    // 帯域を抑えるため高次を少し丸める（にじまない程度）
    for (let k = 1; k < n; k++) im[k] *= Math.pow(0.985, k);
    return this.ctx.createPeriodicWave(re, im, { disableNormalization: false });
  }
  makeNoise() {
    // 当時の基板のような周期の短いノイズ（15bit LFSR を 1 サンプルずつ）
    const c = this.ctx, len = c.sampleRate * 1, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    let r = 1, hold = 0, v = 0; const step = Math.max(1, Math.round(c.sampleRate / 22050));
    for (let i = 0; i < len; i++) {
      if (hold-- <= 0) { hold = step - 1; const bit = (r ^ (r >> 1)) & 1; r = (r >> 1) | (bit << 14); v = r & 1 ? 0.8 : -0.8; }
      d[i] = v;
    }
    return buf;
  }
  // 1 つの音（オシレーターかノイズ）を予約する
  voice(dst, w, f0, f1, t0, d, v, curve = 'exp', steps = 0, vib = 0, release = 0.012) {
    const c = this.ctx;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(v, t0 + 0.004);
    g.gain.setValueAtTime(v, Math.max(t0 + 0.004, t0 + d - release));
    g.gain.linearRampToValueAtTime(0, t0 + d);
    g.connect(dst);
    let src;
    if (w === 4) {
      src = c.createBufferSource(); src.buffer = this.noise; src.loop = true;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.8;
      bp.frequency.setValueAtTime(Math.max(40, f0), t0);
      if (f1 !== f0) bp.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t0 + d);
      src.connect(bp); bp.connect(g);
      // 開始位置は音ごとに決まった値（同じ音は同じ響き・測定で再現できる）。必ず止める（ループのノイズが鳴り続けないように）
      src.start(t0, ((f0 * 7 + d * 1000) % 997) / 2000); src.stop(t0 + d + 0.02);
    } else {
      src = c.createOscillator();
      if (w === 3) src.type = 'triangle'; else src.setPeriodicWave(this.waves[w] || this.waves[2]);
      const fr = src.frequency;
      fr.setValueAtTime(Math.max(20, f0), t0);
      if (f1 !== f0) {
        if (curve === 'step' && steps > 1) for (let i = 1; i < steps; i++) fr.setValueAtTime(f0 + (f1 - f0) * (i / (steps - 1)), t0 + d * i / steps);
        else if (curve === 'lin') fr.linearRampToValueAtTime(f1, t0 + d);
        else fr.exponentialRampToValueAtTime(Math.max(20, f1), t0 + d);
      }
      if (vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = vib; lg.gain.value = f0 * 0.06; l.connect(lg); lg.connect(fr); l.start(t0); l.stop(t0 + d + 0.02); }
      src.connect(g);
      src.start(t0); src.stop(t0 + d + 0.02);
    }
    return { src, g };
  }

  // ---------------------------------------------------------- 効果音
  // 同じ系統で鳴っている音より優先度が低ければ鳴らさない。高ければ前の音を止めて割り込む
  play(name, opt = {}) {
    if (!this.ready || !this.ctx) return false;
    const def = SFX[name]; if (!def) return false;
    const c = this.ctx, now = c.currentTime;
    const ch = this.channels[def.ch];
    if (ch && ch.end > now && ch.pri > def.pri) return false;
    if (ch && ch.end > now) { for (const n of ch.nodes) { try { n.g.gain.cancelScheduledValues(now); n.g.gain.setTargetAtTime(0, now, 0.004); n.src.stop(now + 0.03); } catch {} } this.stats.interrupted++; }
    const minor = def.pri <= 3 && !def.danger;
    let dst = minor ? this.minor : this.bus.sfx;
    if (this.spatial && def.pos && opt.pos) {
      const p = c.createPanner();
      p.panningModel = 'HRTF'; p.distanceModel = 'inverse';
      p.refDistance = def.danger ? 4 : 2.5; p.rolloffFactor = def.danger ? 0.25 : 0.6; p.maxDistance = 40;
      const [x, y, z] = opt.pos;
      if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z);
      p.connect(minor ? this.minor : this.bus.sfx); dst = p;
    }
    let t = Math.max(now, opt.at ?? 0) + 0.005; const nodes = [];
    for (const s of def.seg) {
      const start = s.par ? t - (def.seg[def.seg.indexOf(s) - 1]?.d || 0) : t;
      if (s.v > 0 && s.f > 0) nodes.push(this.voice(dst, s.w, s.f, s.to ?? s.f, start, s.d, s.v * (opt.gain ?? 1), s.curve, s.steps, s.vib));
      if (!s.par) t += s.d;
    }
    this.channels[def.ch] = { pri: def.pri, end: t, nodes };
    // 大事な音（優先度 5 以上・危険の予告）の間は曲を少し下げる（当時の基板で効果音が曲の声を奪ったのと同じ役割）
    if (def.pri >= 5 || def.danger) {
      const g = this.bus.music.gain, base = this.vol.music * 0.5, t0 = Math.max(now, opt.at ?? 0);
      g.cancelScheduledValues(t0); g.setTargetAtTime(base * 0.5, t0, 0.008); g.setTargetAtTime(base, t, 0.06);
      const m = this.minor.gain; m.cancelScheduledValues(t0); m.setTargetAtTime(0.35, t0, 0.008); m.setTargetAtTime(1, t, 0.06);
    }
    this.stats.played++;
    return true;
  }
  setListener(m) {
    // VR: 頭の位置と向き（three の Matrix4.elements）を聞き手へ
    if (!this.ctx) return;
    const L = this.ctx.listener, e = m;
    const pos = [e[12], e[13], e[14]], fw = [-e[8], -e[9], -e[10]], up = [e[4], e[5], e[6]];
    if (L.positionX) {
      const t = this.ctx.currentTime;
      L.positionX.setValueAtTime(pos[0], t); L.positionY.setValueAtTime(pos[1], t); L.positionZ.setValueAtTime(pos[2], t);
      L.forwardX.setValueAtTime(fw[0], t); L.forwardY.setValueAtTime(fw[1], t); L.forwardZ.setValueAtTime(fw[2], t);
      L.upX.setValueAtTime(up[0], t); L.upY.setValueAtTime(up[1], t); L.upZ.setValueAtTime(up[2], t);
    } else { L.setPosition(...pos); L.setOrientation(...fw, ...up); }
  }

  // ---------------------------------------------------------- 曲
  music(name, { restart = false } = {}) {
    if (!this.ready || !this.ctx) { this.pending = name; return; }
    if (this.songName === name && !restart && this.song) return;
    const c = this.ctx, prev = this.song;
    const song = name ? SONGS[name] : null;
    // ループ曲どうしの切り替え（通常 ⇄ ハンマー）は、前の曲の次の拍の頭で入れ替える（拍がずれない）
    let t0 = c.currentTime + 0.06;
    if (prev && prev.loop && song && song.loop) {
      const beats = (c.currentTime + 0.04 - prev.t0) / prev.spb;
      t0 = Math.max(t0, prev.t0 + Math.ceil(beats) * prev.spb);
    }
    this.stopMusic(t0);
    if (!song) return;
    const tracks = this.parsed[name];
    const spb = 60 / tracks[0].tempo / (song.loop ? (this.tempoK || 1) : 1);
    const gain = c.createGain(); gain.gain.value = song.gain ?? 1; gain.connect(this.bus.music);
    // ジングル（ミス・クリア・救出など）の間は効果音を少し下げ、曲の頭が埋もれないようにする
    if (!song.loop) this.duckFor(t0, this.musicDuration(name));
    this.song = { name, tracks, spb, t0, loop: song.loop, beats: Math.max(...tracks.map((t) => t.beats)), idx: tracks.map(() => 0), lap: 0, gain, nodes: [] };
    this.songName = name;
    this.schedule();
    this.timer = setInterval(() => this.schedule(), 40);
  }
  // クリア直前の盛り上げ: ゴールの 1 階下まで来た（最上階は装置が残り 1 つ）ら、面の曲に層を重ねる（次に予約する音から。拍は変えない）
  climax(on) { this.climaxOn = !!on; }
  // 急ぎのテンポ: 残り時間が少ないとき、ループ曲を k 倍の速さに。今の拍の位置を保ったまま速さだけ変える（音が飛ばない）
  hurry(k = 1) {
    if ((this.tempoK || 1) === k) return;
    this.tempoK = k;
    const s = this.song; if (!s || !s.loop || !this.ctx) return;
    const base = 60 / s.tracks[0].tempo, now = this.ctx.currentTime + 0.12;   // 先に予約した分（0.12 秒先まで）の後から変える
    const pos = (now - s.t0) / s.spb; s.spb = base / k; s.t0 = now - pos * s.spb;
  }
  schedule() {
    const s = this.song; if (!s || !this.ctx) return;
    const ahead = this.ctx.currentTime + 0.12;
    let finished = true;
    s.tracks.forEach((tr, ti) => {
      for (;;) {
        if (s.idx[ti] >= tr.notes.length) {
          if (!s.loop) break;
          if (s.tracks.every((t2, k) => s.idx[k] >= t2.notes.length)) { s.idx = s.tracks.map(() => 0); s.lap++; }
          else break;
        }
        const n = tr.notes[s.idx[ti]];
        const at = s.t0 + (s.lap * s.beats + n.t) * s.spb;
        if (at > ahead) { finished = false; break; }
        const d = n.d * s.spb * (n.q / 8);
        const node = this.voice(s.gain, n.w, n.f, n.f, at, Math.max(0.03, d), (n.v / 15) * 0.42, 'exp', 0, 0, Math.min(0.03, d * 0.3));
        s.nodes.push(node); if (s.nodes.length > 64) s.nodes.shift();
        // クリア直前の盛り上げ: 低音（1 声目）を 1 オクターブ上で旋律の音色で重ね、刻み（3 声目）の音を少し強く
        if (s.loop && this.climaxOn && (ti === 0 || ti === 2)) {
          const w2 = ti === 0 ? (s.tracks[1]?.notes[0]?.w ?? n.w) : n.w, f2 = ti === 0 ? n.f * 2 : n.f;
          const extra = this.voice(s.gain, w2, f2, f2, at, Math.max(0.03, d), (n.v / 15) * 0.42 * (ti === 0 ? 0.5 : 0.6), 'exp', 0, 0, Math.min(0.03, d * 0.3));
          s.nodes.push(extra); if (s.nodes.length > 64) s.nodes.shift(); s.climaxNotes = (s.climaxNotes || 0) + 1;
        }
        s.idx[ti]++;
        finished = false;
      }
    });
    if (!s.loop && finished && this.ctx.currentTime > s.t0 + s.beats * s.spb + 0.3) { const cb = s.onEnd; this.stopMusic(); cb && cb(); }
  }
  duckFor(t0, dur, k = 0.55) {
    const g = this.bus.sfx.gain, base = this.vol.sfx * 0.6;
    g.cancelScheduledValues(t0); g.setTargetAtTime(base * k, t0, 0.03); g.setTargetAtTime(base, t0 + dur, 0.12);
  }
  stopMusic(at = null) {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.song && this.ctx) {
      const now = Math.max(this.ctx.currentTime, at ?? 0);
      this.song.gain.gain.setTargetAtTime(0, now, 0.01);
      for (const n of this.song.nodes) { try { n.src.stop(now + 0.05); } catch {} }
      const g = this.song.gain; setTimeout(() => { try { g.disconnect(); } catch {} }, 200);
    }
    this.song = null; this.songName = null;
  }
  musicDuration(name) { const tr = this.parsed[name]; return tr ? Math.max(...tr.map((t) => t.beats)) * 60 / tr[0].tempo : 0; }

  // ---------------------------------------------------------- 追加の環境音（工事現場の風と遠い金属音。補助・既定は控えめ）
  ambient(on) {
    if (!this.ready || !this.ctx) return;
    if (on && !this.amb) {
      const c = this.ctx;
      const src = c.createBufferSource(); src.buffer = this.noise; src.loop = true; src.playbackRate.value = 0.25;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
      const g = c.createGain(); g.gain.value = 0.12;
      const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 0.06; lfo.connect(lg); lg.connect(g.gain);
      src.connect(lp); lp.connect(g); g.connect(this.bus.ambient); src.start(); lfo.start();
      this.amb = { src, lfo, g };
      this.ambTimer = setInterval(() => {
        if (!this.amb || Math.random() > 0.35) return;
        const t = c.currentTime + 0.02, f = [180, 240, 320][Math.floor(Math.random() * 3)];
        this.voice(this.bus.ambient, 3, f, f * 0.98, t, 0.35, 0.05);
      }, 1700);
    } else if (!on && this.amb) {
      try { this.amb.src.stop(); this.amb.lfo.stop(); } catch {}
      clearInterval(this.ambTimer); this.amb = null;
    }
  }
}
