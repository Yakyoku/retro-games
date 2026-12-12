// ツイン・ガーデン — 音（WebAudio の自作チップ音源。パルス 12.5/25/50%・三角波・ノイズ）
// 録音素材・外部 URL は使わない（すべてその場で合成）。AudioWorklet・AudioMixer 相当は使わず、標準ノードだけで組む（Safari・Quest Browser 対応）。
// 曲は「先読みスケジューラ」で AudioContext の時計に予約する。描画フレームとは独立なので、テンポ・音程はフレームレートで変わらない。
import { SONGS, parseMML, SONG_TRIM } from './songs.js';
import { C } from '../core/config.js';

// 効果音の音量倍率。計測（docs/audio-levels.json）で、ライン・ヒントの音が曲（RMS 約 −16dB）より 15〜19dB 小さく埋もれていたので上げた。
// 目標: 合図の音は曲より 5〜8dB 小さい程度、ピークは −3dB 以下
export const SFX_GAIN = { wrap: 3.4, unwrap: 4.4, hint: 2.2, move: 1.4, edge: 1.4, back: 1.3, empty: 1.4, grow: 1.6, warn: 2.2, powerEnd: 1.3, hit: 0.8, danger: 2.6, aim: 2.2 };
// 大事な効果音の間だけ曲を下げる倍率（0.5 で −6dB）。tools/audio-analyze.mjs で、効果音が曲に埋もれる量を測って決めた
export const DUCK = { warn: 0.5, danger: 0.6, hit: 0.5, unwrap: 0.6, hint: 0.6, power: 0.6, chest: 0.6, capture: 0.7, ok: 0.7, empty: 0.7 };

const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class Audio {
  constructor() {
    this.ctx = null;
    this.vol = { master: 0.8, bgm: 0.7, sfx: 0.85, mute: false };
    this.song = null;
    this.parsed = {};
    this.sfxVoices = [];
    this.paused = false;
    this.lastSfx = {};
  }

  get ready() { return !!this.ctx; }

  /** 開始ボタンなど、ユーザーの操作の中で呼ぶ（iOS Safari・Quest は操作なしでは鳴らない） */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC({ latencyHint: 'interactive' });
      this.initGraph(this.ctx);
      const c = this.ctx;
      this.applyVolume(true); // 最初は即座に（なめらかに寄せると、消音・小さい音量でも始まりの 0.1 秒ほどが元の大きさで鳴る）
      this.timer = setInterval(() => this.schedule(), 25);
      // 無音を 1 回鳴らして、iOS の音声を確実に開ける
      const b = c.createBuffer(1, 1, 22050), src = c.createBufferSource(); src.buffer = b; src.connect(c.destination); src.start(0);
    }
    if (this.ctx.state !== 'running' && !this.paused) this.ctx.resume().catch(() => {});
    return true;
  }

  /** 音の経路（マスター・曲・効果音）と波形・ノイズを、渡された AudioContext（または OfflineAudioContext）に作る */
  initGraph(c) {
    this.master = c.createGain();
    this.bgmBus = c.createGain();
    this.sfxBus = c.createGain();
    // 曲は「ダッキング」の段を通す（大事な効果音の間だけ曲を少し下げる。音量の設定とは別の段）
    this.duck = c.createGain();
    this.bgmBus.connect(this.duck).connect(this.master); this.sfxBus.connect(this.master);
    this.master.connect(c.destination);
    this.waves = {};
    for (const [k, duty] of [['p12', 0.125], ['p25', 0.25], ['p50', 0.5]]) this.waves[k] = pulseWave(c, duty);
    const n = c.createBuffer(1, c.sampleRate * 1, c.sampleRate);
    const d = n.getChannelData(0);
    let s = 0x1234;
    for (let i = 0; i < d.length; i++) { s ^= s << 7; s ^= s >> 9; s ^= s << 8; s &= 0xffff; d[i] = (s / 32768) - 1; }
    this.noise = n;
  }

  /**
   * 曲を音を出さずに書き出して、ピークと音の大きさ（RMS）を測る（tools/audio-measure.mjs から使う）。
   * 音量の設定は 1（マスター・曲とも）。曲の音量合わせ（SONG_TRIM）を掛けるかは trim で選ぶ
   */
  static async measureSong(name, { loops = 1, trim = true, sampleRate = 44100, raw = false } = {}) {
    const a = new Audio();
    const p = a.prep(name);
    const spb = 60 / p.bpm, len = p.length * spb * loops + 0.5;
    const c = new OfflineAudioContext(1, Math.ceil(len * sampleRate), sampleRate);
    a.ctx = c; a.initGraph(c);
    const k = trim ? (SONG_TRIM[name] ?? 1) : 1;
    for (let l = 0; l < loops; l++) for (const tr of p.tracks) for (const n of tr.notes) {
      const at = (l * p.length + n.t) * spb + 0.01;
      if (tr.wave === 'drum') a.drum(n.drum, at, tr.vol * k, a.bgmBus);
      else a.tone(tr.wave, midiHz(n.midi), at, n.d * spb, tr.vol * k, a.bgmBus, null);
    }
    const data = (await c.startRendering()).getChannelData(0);
    return raw ? { data, loopSec: p.length * spb, start: 0.01 } : stats(data);
  }

  /** 効果音 1 つを書き出して測る */
  static async measureSfx(name, arg = 3, sampleRate = 44100, raw = false) {
    const a = new Audio();
    const c = new OfflineAudioContext(1, Math.ceil(1.2 * sampleRate), sampleRate);
    a.ctx = c; a.initGraph(c);
    Object.defineProperty(c, 'state', { value: 'running' });
    a.sfx(name, arg);
    const data = (await c.startRendering()).getChannelData(0);
    return raw ? { data } : stats(data);
  }

  setVolume(v) { Object.assign(this.vol, v); this.applyVolume(); }
  applyVolume(now = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const set = (g, v) => { if (now) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(v, t); g.gain.value = v; } else g.gain.setTargetAtTime(v, t, 0.02); };
    set(this.master, this.vol.mute ? 0 : this.vol.master);
    set(this.bgmBus, this.vol.bgm);
    set(this.sfxBus, this.vol.sfx);
  }

  /** 一時停止・タブ非表示・VR の追跡喪失: 時計ごと止める（再開すると同じ位置から続く） */
  pause() { this.paused = true; if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {}); }
  resume() { this.paused = false; if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); }

  // ───────── 曲 ─────────
  prep(name) {
    if (!this.parsed[name]) {
      const s = SONGS[name];
      const tracks = s.tracks.map((tr) => ({ ...tr, ...parseMML(tr.mml, tr.wave === 'drum') }));
      this.parsed[name] = { ...s, tracks, length: Math.max(...tracks.map((t) => t.length)) };
    }
    return this.parsed[name];
  }

  /** 同じ曲が鳴っていれば何もしない（二重再生しない）。restart=true で頭から */
  /** tempo: テンポの倍率（同じテーマの後半の面ほど少し速く） */
  /** delay: 何秒後に始めるか（拍の頭でつなぐため。前の曲はそこまで鳴らしてから止める） */
  playSong(name, restart = false, fromBeat = 0, tempo = 1, delay = 0) {
    if (!this.ctx || !SONGS[name]) return;
    if (this.song && this.song.name === name && !restart) return;
    // 遅れて切り替えるとき（強化の終わりの次の拍の頭など）は、前の曲をその時刻まで先に予約しておく。
    // 予約は 0.18 秒先までしかしないので、そのままだと切り替えまでの残り（最大 1 拍）が無音になった
    if (delay > 0 && this.song) this.schedule(this.song, this.ctx.currentTime + 0.06 + delay);
    this.stopSong(delay > 0 ? this.ctx.currentTime + 0.06 + delay : 0);
    const p = this.prep(name);
    const spb = 60 / (p.bpm * tempo);
    fromBeat = p.loop ? ((fromBeat % p.length) + p.length) % p.length : Math.min(Math.max(0, fromBeat || 0), p.length);
    const idx = p.tracks.map((tr) => { const i = tr.notes.findIndex((n) => n.t >= fromBeat - 1e-9); return i < 0 ? tr.notes.length : i; });
    this.song = { name, p, spb, tempo, t0: this.ctx.currentTime + 0.06 + delay - fromBeat * spb, idx, loopN: 0, nodes: [] };
    this.schedule();
  }

  /**
   * 一時停止から戻るとき、止めた曲を同じ位置から続ける。ループしない曲（面の始まり・クリア・ミス・ボーナスの終わり）も
   * 途中からなら残りを鳴らす（前は繰り返す曲だけで、短い曲の途中で止めると次の曲まで無音だった）。終わっていたら何もしない
   */
  resumeSong(ps) {
    if (!ps || !SONGS[ps.name] || ps.name === 'title') return false;
    const p = this.prep(ps.name);
    if (!p.loop && ps.beat >= p.length - 1e-6) return false;
    this.playSong(ps.name, true, ps.beat, ps.tempo || 1);
    return true;
  }

  /** いま鳴っている曲と位置（拍）。一時停止から同じ位置で再開するのに使う */
  songPos() {
    const s = this.song;
    if (!s || !this.ctx) return null;
    return { name: s.name, beat: Math.max(0, (this.ctx.currentTime - s.t0) / s.spb), tempo: s.tempo || 1 };
  }

  stopSong(at = 0) {
    if (!this.song) return;
    const t = Math.max(this.ctx.currentTime, at || 0);
    for (const n of this.song.nodes) { try { n.g.gain.cancelScheduledValues(t); n.g.gain.setTargetAtTime(0, t, 0.01); n.o.stop(t + 0.05); } catch (e) { /* 終わっている */ } }
    this.song = null;
  }

  schedule(s = this.song, until = 0) {
    if (!s || !this.ctx || this.ctx.state !== 'running') return;
    const ahead = until ? until - 1e-6 : this.ctx.currentTime + 0.18;
    const { p, spb } = s;
    for (let k = 0; k < p.tracks.length; k++) {
      const tr = p.tracks[k];
      for (let guard = 0; guard < 64; guard++) {
        if (s.idx[k] >= tr.notes.length) {
          if (!p.loop) break;
          // 全トラックがループ末尾に着いたら次の周回へ
          if (s.idx.every((v, j) => v >= p.tracks[j].notes.length)) { s.loopN++; s.idx = p.tracks.map(() => 0); continue; }
          break;
        }
        const n = tr.notes[s.idx[k]];
        const at = s.t0 + (s.loopN * p.length + n.t) * spb;
        if (at > ahead) break;
        s.idx[k]++;
        if (at < this.ctx.currentTime - 0.05) continue; // 復帰直後など、過ぎた音は鳴らさない
        const v = tr.vol * (SONG_TRIM[s.name] ?? 1); // 曲ごとの音量合わせ（tools/audio-measure.mjs で測って決めた値）
        if (tr.wave === 'drum') this.drum(n.drum, at, v, this.bgmBus);
        else this.tone(tr.wave, midiHz(n.midi), at, n.d * spb, v, this.bgmBus, s.nodes);
      }
    }
    if (!p.loop && s.idx.every((v, j) => v >= p.tracks[j].notes.length) && this.ctx.currentTime > s.t0 + p.length * spb + 0.3 && s === this.song) this.song = null;
    if (s.nodes.length > 64) s.nodes.splice(0, s.nodes.length - 64);
  }

  tone(wave, hz, at, dur, vol, bus, keep, env = {}) {
    const c = this.ctx;
    const o = c.createOscillator();
    if (wave === 'tri') o.type = 'triangle'; else if (wave === 'sine') o.type = 'sine'; else o.setPeriodicWave(this.waves[wave] || this.waves.p50);
    o.frequency.setValueAtTime(hz, at);
    if (env.slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, hz * env.slide), at + dur);
    const g = c.createGain();
    const a = env.a ?? 0.004, rel = env.r ?? 0.03, sus = env.s ?? 0.7;
    const end = at + Math.max(0.02, dur * (env.gate ?? 0.9));
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + a);
    g.gain.setTargetAtTime(vol * sus, at + a, env.dcy ?? 0.08);
    g.gain.setValueAtTime(vol * sus, end);
    g.gain.linearRampToValueAtTime(0, end + rel);
    o.connect(g).connect(bus);
    o.start(at); o.stop(end + rel + 0.02);
    // 曲の低いベース（三角波 200Hz 未満）には、1 オクターブ上の細いパルスを薄く重ねる。
    // スマホ・タブレット・Quest の内蔵スピーカーは 300Hz より下がほぼ鳴らないので、ベースの動きがそこでも聞こえるように（tools/audio-analyze.mjs で測定）
    if (wave === 'tri' && hz < 200 && bus === this.bgmBus && this.waves.p12) {
      const o2 = c.createOscillator(); o2.setPeriodicWave(this.waves.p12); o2.frequency.setValueAtTime(hz * 2, at);
      const k = c.createGain(); k.gain.value = 0.22; o2.connect(k).connect(g);
      o2.start(at); o2.stop(end + rel + 0.02);
      if (keep) keep.push({ o: o2, g: k });
    }
    if (keep) keep.push({ o, g });
    return { o, g };
  }

  drum(kind, at, vol, bus) {
    const c = this.ctx;
    if (kind === 'k') {
      const o = c.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(150, at); o.frequency.exponentialRampToValueAtTime(42, at + 0.11);
      const g = c.createGain(); g.gain.setValueAtTime(vol * 1.6, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.14);
      o.connect(g).connect(bus); o.start(at); o.stop(at + 0.16);
      return;
    }
    const src = c.createBufferSource(); src.buffer = this.noise;
    const f = c.createBiquadFilter();
    const g = c.createGain();
    if (kind === 's') { f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = 0.7; g.gain.setValueAtTime(vol * 1.1, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.13); }
    else { f.type = 'highpass'; f.frequency.value = 7000; g.gain.setValueAtTime(vol * 0.45, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.035); }
    src.connect(f).connect(g).connect(bus);
    src.start(at, Math.random() * 0.5); src.stop(at + 0.15);
  }

  noiseHit(at, dur, vol, type, freq, bus = this.sfxBus) {
    const c = this.ctx;
    const src = c.createBufferSource(); src.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, at);
    const g = c.createGain(); g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    src.connect(f).connect(g).connect(bus); src.start(at); src.stop(at + dur + 0.02);
  }

  // ───────── 効果音（確定したゲームイベントから 1 回だけ呼ぶ） ─────────
  sfx(name, arg = 0, delay = null) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const c = this.ctx, t = c.currentTime + 0.005, B = this.sfxBus;
    // 同じ効果音の連打は 40ms 以内なら 1 回に（同時発音の上限の代わり）
    const now = performance.now();
    if (now - (this.lastSfx[name] || 0) < 40) return;
    this.lastSfx[name] = now;
    // 効果音ごとの音量合わせ（tools/audio-measure.mjs の計測で、曲の下に埋もれないよう決めた倍率）
    const k = SFX_GAIN[name] ?? 1;
    if (DUCK[name] && this.duck) { const gd = this.duck.gain; gd.cancelScheduledValues(t); gd.setTargetAtTime(DUCK[name], t, 0.01); gd.setTargetAtTime(1, t + 0.2, 0.09); }
    const T = (w, hz, at, d, v, env) => this.tone(w, hz, at, d, v * k, B, null, env);
    const NH = (at, d, v, type, f) => this.noiseHit(at, d, v * k, type, f, B);
    switch (name) {
      case 'move': T('p50', 880, t, 0.03, 0.08, { gate: 1 }); break;
      case 'best': { const d = delay ?? 0; for (let i = 0; i < 5; i++) T('p25', midiHz([84, 88, 91, 96, 100][i]), t + d + i * 0.07, 0.08, 0.11); T('p12', midiHz(96), t + d + 0.35, 0.32, 0.08); break; } // 自己ベスト: ド・ミ・ソの上がるきらめき（改善 208）
      case 'edge': T('p50', 440, t, 0.025, 0.09); T('p50', 440, t + 0.06, 0.025, 0.09); break; // つまみの端: 低いラの 2 打（改善 204）
      case 'ok': T('p25', 988, t, 0.05, 0.12); T('p25', 1319, t + 0.05, 0.08, 0.12); break;
      case 'back': T('p25', 659, t, 0.05, 0.1); T('p25', 494, t + 0.05, 0.07, 0.1); break;
      case 'wrap': T('p12', 1568, t, 0.035, 0.09, { gate: 1, slide: 1.12 }); break;
      case 'unwrap': T('p12', 1175, t, 0.035, 0.07, { gate: 1, slide: 0.88 }); break;
      case 'capture': {
        // 閉じた瞬間の「パチン」＋ 捕まえた数だけ上がる音階
        NH(t, 0.09, 0.32, 'bandpass', 3200);
        T('p50', 220, t, 0.06, 0.16, { slide: 3.5, gate: 1 });
        const n = Math.min(8, Math.max(1, arg));
        const sc = [0, 5, 9, 12, 17, 21, 24, 29]; // ソ・ド・ミの重ね（シを使わない: 春の曲はヘ長調でシ♭が鳴るので、シと半音でぶつかった〔tools/pitch-overlap.mjs の keyClash〕）
        for (let i = 0; i < n; i++) T('p25', midiHz(79 + sc[i]), t + 0.06 + i * 0.045, 0.06, 0.12); // 79 始まり: 76 だと月夜・草原の旋律と同じ高さに重なった（tools/pitch-overlap.mjs）
        // たくさん捕まえたときほど豪華に: 4 体以上で和音、8 体以上で高い音のきらめき
        const end = t + 0.06 + n * 0.045;
        if (n >= 4) for (const m of [64, 69, 73]) T('tri', midiHz(m + 15), end, 0.32, 0.14, { s: 0.6, dcy: 0.15, r: 0.12 });
        if (n >= 8) for (let i = 0; i < 6; i++) T('p12', midiHz(96 + [0, 4, 7, 12, 7, 12][i]), end + 0.05 + i * 0.035, 0.05, 0.07);
        break;
      }
      case 'empty': NH(t, 0.06, 0.18, 'bandpass', 2400); T('p50', 330, t, 0.05, 0.08, { slide: 1.5 }); break;
      case 'plant': for (let i = 0; i < 4; i++) T('tri', midiHz(84 + [0, 2, 7, 12][i]), t + i * 0.05, 0.08, 0.22); break;
      case 'grow': T('tri', midiHz(91), t, 0.05, 0.12); break;
      case 'power': for (let i = 0; i < 6; i++) T('p25', midiHz(72 + [0, 4, 7, 12, 16, 19][i]), t + i * 0.06, 0.09, 0.14); break;
      case 'powerEnd': for (let i = 0; i < 3; i++) T('p25', midiHz(84 - i * 5), t + i * 0.07, 0.08, 0.12); break;
      case 'hint': T('p12', midiHz(79), t, 0.09, 0.12); T('p12', midiHz(86), t + 0.12, 0.14, 0.12); break;
      case 'chest': for (let i = 0; i < 5; i++) T('p25', midiHz(79 + [0, 5, 9, 12, 17][i]), t + i * 0.07, 0.12, 0.14); NH(t, 0.3, 0.12, 'highpass', 6000); break;
      case 'gem': T('p12', midiHz(84 + arg * 2), t, 0.06, 0.13); T('tri', midiHz(96 + arg * 2), t + 0.05, 0.1, 0.18); break;
      case 'hit': NH(t, 0.25, 0.4, 'lowpass', 1400); T('p50', 600, t, 0.3, 0.18, { slide: 0.2, gate: 1 }); break;
      case 'bonusHit': for (let i = 0; i < 4; i++) T('p25', midiHz(84 + [0, 7, 12, 19][i]), t + i * 0.05, 0.08, 0.14); break;
      case 'bloom': for (let i = 0; i < 3; i++) T('tri', midiHz(84 + [0, 7, 12][i]), t + i * 0.07, 0.18, 0.1); break; // 月光花がまた咲いた（やわらかく上がる）
      case 'unfreeze': for (let i = 0; i < 3; i++) T('p25', midiHz(79 - i * 5), t + i * 0.04, 0.05, 0.09); break; // 敵が動き出す（短く下がる）
      case 'chain': { const k = Math.min(5, arg || 2), d = delay ?? 0.12; for (let i = 0; i < k; i++) T('p25', midiHz(79 + [0, 5, 9, 12, 17][i]), t + d + i * 0.045, 0.07, 0.14); break; } // れんさ: 数だけ上がる短いアルペジオ（捕獲の音のあと。delay は playEvents が捕獲の音階の終わりに合わせる）
      case 'land': { const d = delay ?? 0; NH(t + d, 0.07, 0.22, 'lowpass', 520); T('tri', midiHz(48), t + d, 0.07, 0.2, { slide: 0.7 }); break; } // ばね草の着地の「とん」（見た目の着地・土ぼこりと同じ時刻に）
      case 'spring': for (let i = 0; i < 3; i++) T('tri', midiHz(67 + [0, 5, 12][i]), t + i * 0.035, 0.06, 0.22); T('p25', midiHz(91), t + 0.1, 0.06, 0.08); break;
      case 'freeze': for (let i = 0; i < 6; i++) T('tri', midiHz(96 - [0, 3, 5, 8, 12, 15][i]), t + i * 0.05, 0.12, 0.16); // ド・ラ・ソ・ミ・ド・ラと下がる（減七の F#・D# は曲と半音でぶつかった） NH(t, 0.4, 0.12, 'highpass', 8000); break;
      case 'tick': T('p50', 1760, t, 0.02, 0.06, { gate: 1 }); break;
      case 'warn': T('p25', 880, t, 0.08, 0.1); break;
      case 'untangle': T('p25', midiHz(88), t, 0.05, 0.09); T('p25', midiHz(84), t + 0.06, 0.08, 0.09); break; // ほどけた: ふっと力が抜ける 2 音（ミ→ド）
      case 'huddle': for (let i = 0; i < 3; i++) T('p12', midiHz([88, 91, 96][i]), t + i * 0.09, 0.06, 0.1); break; // なかまよび: 「おいで」の呼び声
      case 'corner': { const d = delay ?? 0.12; for (let i = 0; i < 4; i++) T('p25', midiHz(79 + [0, 5, 9, 12][i]), t + d + i * 0.045, 0.07, 0.12); break; } // 角で閉じた: 捕獲（とれんさ）の音のあとに上がるきらめき
      case 'aim': T('p12', midiHz(84), t, 0.035, 0.06); T('p12', midiHz(91), t + 0.05, 0.05, 0.06); break; // ねらえる: 予告に捕まるものが入った小さな合図（ド→ソ）
      case 'danger': T('p50', 1175, t, 0.05, 0.07); T('p50', 1175, t + 0.09, 0.05, 0.07); break; // あぶない: 短い 2 打（曲の旋律より高いレ）
      default: break;
    }
  }
}

/** ピーク・RMS（どちらも dBFS）・クリップした標本の数 */
function stats(d) {
  let peak = 0, sum = 0, clip = 0, n = 0;
  for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; if (v >= 0.999) clip++; if (v > 1e-4) { sum += d[i] * d[i]; n++; } }
  const db = (x) => (x > 0 ? 20 * Math.log10(x) : -120);
  return { peakDb: +db(peak).toFixed(2), rmsDb: +db(Math.sqrt(sum / Math.max(1, n))).toFixed(2), clip };
}

function pulseWave(c, duty) {
  const N = 64, re = new Float32Array(N), im = new Float32Array(N);
  for (let n = 1; n < N; n++) im[n] = (2 / (n * Math.PI)) * Math.sin(n * Math.PI * duty);
  // 位相を揃えるため cos 成分を使う（矩形のデューティ比）
  for (let n = 1; n < N; n++) { re[n] = im[n]; im[n] = 0; }
  return c.createPeriodicWave(re, im, { disableNormalization: false });
}

/** 同じテーマ（4 面ずつ）の中で、後の面ほど曲を 3% ずつ速くする（1 面目 1.00 → 4 面目 1.09）。練習は 1 */
/** 曲の長さ（秒、テンポ 1）。いちばん長いトラックの拍 × 60/bpm */
export function songSec(name) {
  const s = SONGS[name];
  return Math.max(...s.tracks.map((tr) => parseMML(tr.mml, tr.wave === 'drum').length)) * 60 / s.bpm;
}
/** 自己ベストの音: クリアの曲（0.06 秒後に始まる）が終わった直後に鳴らす（改善 208） */
export const BEST_DELAY = 0.06 + songSec('clear') + 0.04;

export function stageTempo(game) { return game.def.lesson ? 1 : 1 + 0.03 * ((game.def.number - 1) % 4); }

/** 同じ tick の捕獲・れんさ・かどの音を順番に並べる（同時に始めると同じ高さの音が 60ms ずれて重なり、にごった。tools/pitch-overlap.mjs で測る）。
 * 捕獲の音階（0.06 秒から 0.045 秒刻み）の終わり → れんさ → かど の順に、それぞれの開始の遅れ（秒）を返す */
export function sfxSequence(events) {
  const cap = events.find((e) => e.type === 'capture' && e.items && e.items.length);
  const ch = events.find((e) => e.type === 'chain');
  const n = cap ? Math.min(8, Math.max(1, cap.n || cap.items.length)) : 0;
  // 4 体以上は音階の終わりに同じ高さの和音（79・83・86）が鳴るので、続きの音は 0.08 秒あけて別の動きに聞こえるようにする
  let at = cap ? 0.06 + n * 0.045 + (n >= 4 ? 0.08 : 0.02) : 0.12;
  const out = {};
  if (ch) { out.chain = at; at += Math.min(5, ch.n || 2) * 0.045 + 0.02; }
  out.corner = at;
  return out;
}

/** ゲームイベント → 効果音・曲（AUDIO_REFERENCE.md の対応表と同じ） */
export function playEvents(audio, game, events) {
  const seq = sfxSequence(events);
  for (const e of events) {
    switch (e.type) {
      case 'wrap': audio.sfx('wrap'); break;
      case 'unwrap': audio.sfx('unwrap'); break;
      case 'capture': audio.sfx(e.items.length ? 'capture' : 'empty', e.n || e.items.length); break;
      case 'plant': audio.sfx('plant'); break;
      case 'power': audio.sfx('power'); audio.playSong('power', true); break;
      case 'powerEnd': {
        audio.sfx('powerEnd');
        // 強化の曲の次の拍の頭で通常の曲へつなぐ
        const ps = audio.songPos();
        const delay = ps && ps.name === 'power' ? (1 - (ps.beat % 1)) * (60 / (SONGS.power.bpm * (ps.tempo || 1))) : 0;
        audio.playSong(game.def.theme, true, 0, stageTempo(game), delay);
        break;
      }
      case 'hint': audio.sfx('hint'); break;
      case 'chest': audio.sfx('chest'); break;
      case 'freeze': audio.sfx('freeze'); break;
      case 'spring': audio.sfx('spring'); audio.sfx('land', 0, C.springSec); break; // 跳ねの終わり（共通コアの springSec 後）に着地の音。2D・3D の土ぼこりも同じ時刻
      case 'danger': audio.sfx('danger'); break;
      case 'aim': audio.sfx('aim'); break;
      case 'corner': audio.sfx('corner', 0, seq.corner); break;
      case 'huddle': audio.sfx('huddle'); break;
      case 'untangle': audio.sfx('untangle'); break;
      case 'tangleHint': audio.sfx('hint'); break; // ほどき方の案内は、ヒントと同じ音
      case 'chain': audio.sfx('chain', e.n, seq.chain); break;
      case 'bloom': audio.sfx('bloom'); break;
      case 'unfreeze': audio.sfx('unfreeze'); break;
      case 'hurry': { const ps = audio.songPos(); if (ps && ps.name === 'bonus') audio.playSong('bonus', true, ps.beat * 1, 1.18); audio.sfx('warn'); break; } // ボーナス残り 5 秒: 同じ位置から速く
      case 'gem': audio.sfx('gem', e.count); break;
      case 'bonusHit': audio.sfx('bonusHit'); break;
      case 'miss': audio.sfx('hit'); audio.stopSong(); audio.playSong('miss', true, 0, 1, 0.26); break; // 0.26 秒あけてミスの曲（setTimeout だと、その間の一時停止・タイトルへの後で鳴り出した）
      case 'clear': audio.playSong('clear', true); break;
      case 'stage': audio.playSong('start', true); break;
      case 'go': audio.playSong(game.kind === 'bonus' ? 'bonus' : game.def.theme, true, 0, game.kind === 'bonus' ? 1 : stageTempo(game)); break;
      case 'bonusStart': audio.playSong('start', true); break;
      case 'bonusEnd': audio.playSong('bonusEnd', true); break;
      case 'gameover': audio.playSong('gameover', true); break;
      case 'complete': audio.playSong('ending', true); break;
      default: break;
    }
  }
}
