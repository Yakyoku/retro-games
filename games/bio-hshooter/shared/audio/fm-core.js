// VOIDBLOOM — FM 音源と曲の再生器（純粋な JS。AudioWorklet でも Node でも動く）
// 当時のアーケード基板の質感を目指した構成: 4 オペレータ FM × 8 音 ＋ 粗い PCM（8bit・8kHz・補間なし）× 4。
// 音色の作り方（アルゴリズム 8 種・フィードバック・ADSR の段階）は FM 音源一般の仕組みに沿う。
// 旋律・リズム・効果音は songs.js / sfx.js にすべて新しく書き起こした。

export const FM_CH = 8, PCM_CH = 4, TPQ = 48; // 4 分音符 = 48 tick
// 効果音の全体の持ち上げ（+4 dB）。tools/loudness.mjs で効果音の多くが曲より 6〜20 dB 小さく埋もれやすかったため（2026-12-05）
export const SFX_BOOST = 1.6;
// 音楽・効果音（自走 168）: 同じ効果音が 0.25 秒以内に続けて鳴ると 1 回ごとに ×REP_STEP（下限 REP_MIN）、鳴りやむと REP_REC 秒の時定数で 1 へ戻す。
// 連射・命中・小さな爆発など繰り返しの多い音だけ（sfx.js の rep: true）。単発の大事な合図は下げない（聞き疲れの元は繰り返す音）
export const REP_GAP = 0.25, REP_STEP = 0.9, REP_MIN = 0.62, REP_REC = 0.35;
export function repGain(sy, prog) {
  if (!prog || !prog.rep) return 1;
  const m = sy.rep || (sy.rep = new Map()), now = (sy.now || 0) / sy.sr, r = m.get(prog);
  if (!r) { m.set(prog, { t: now, g: 1 }); return 1; }
  const dt = now - r.t; let g = 1 - (1 - r.g) * Math.exp(-dt / REP_REC);
  if (dt < REP_GAP) g = Math.max(REP_MIN, g * REP_STEP);
  r.t = now; r.g = g; return g;
}
const SINE_BITS = 12, SINE_N = 1 << SINE_BITS, SINE_MASK = SINE_N - 1;
const SINE = new Float32Array(SINE_N);
for (let i = 0; i < SINE_N; i++) SINE[i] = Math.sin((i / SINE_N) * Math.PI * 2);
const DB_N = 1400; // 0.1dB 刻み 0〜140dB
const DB2LIN = new Float32Array(DB_N + 1);
for (let i = 0; i <= DB_N; i++) DB2LIN[i] = Math.pow(10, -(i / 10) / 20);
const MOD_DEPTH = 2.0;                            // 変調の深さ（位相の周期数）
const FB_TABLE = [0, 1 / 128, 1 / 64, 1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2];
const MUL = (m) => (m === 0 ? 0.5 : m);

// アルゴリズム: 各オペレータの変調元と、出力に出すオペレータ（0 = M1, 1 = M2, 2 = C1, 3 = C2 の順に計算）
// [mods: op ごとの変調元リスト, carriers]
export const ALGS = [
  [[[], [0], [1], [2]], [3]],             // 0: 1→2→3→4
  [[[], [], [0, 1], [2]], [3]],           // 1: (1+2)→3→4
  [[[], [], [1], [0, 2]], [3]],           // 2: (1 + 2→3)→4
  [[[], [0], [], [1, 2]], [3]],           // 3: (1→2 + 3)→4
  [[[], [0], [], [2]], [1, 3]],           // 4: 1→2, 3→4
  [[[], [0], [0], [0]], [1, 2, 3]],       // 5: 1→(2,3,4)
  [[[], [0], [], []], [1, 2, 3]],         // 6: 1→2, 3, 4
  [[[], [], [], []], [0, 1, 2, 3]],       // 7: 1+2+3+4
];

const rateSec = (r) => 0.0006 * Math.pow(2, (31 - Math.max(0, Math.min(31, r))) / 2.35); // AR: 31 → 0.6ms, 0 → 約 6 秒
const rateDbps = (r) => (r <= 0 ? 0 : 2.2 * Math.pow(2, Math.min(31, r) / 3.0));       // DR: 31 → 2800 dB/s

class Op {
  constructor() { this.phase = 0; this.out = 0; this.state = 4; this.att = 140; this.lin = 0; this.p = null; this.inc = 0; }
}
class Channel {
  constructor() {
    this.ops = [new Op(), new Op(), new Op(), new Op()];
    this.patch = null; this.alg = 7; this.fb = 0; this.fb1 = 0; this.fb2 = 0;
    this.note = 60; this.bend = 0; this.slide = 0; this.vol = 1; this.panL = 1; this.panR = 1; this.vib = 0; this.detune = 0;
    this.echo = 0; this.on = false; this.owner = 'music'; this.velAmp = 1;
  }
}

export class FMSynth {
  constructor(sr = 48000) {
    this.sr = sr;
    this.fm = Array.from({ length: FM_CH }, () => new Channel());
    this.pcm = Array.from({ length: PCM_CH }, () => ({ buf: null, pos: 0, step: 0, vol: 0, panL: 1, panR: 1, echo: 0, owner: 'music' }));
    this.patches = [];
    this.samples = {};
    this.lfoPhase = 0; this.lfoRate = 5.2 / sr;
    this.master = 0.6; this.musicVol = 1; this.sfxVol = 1;
    // エコー（宇宙の残響。当時の基板には無いが、静けさのために薄く足す）
    this.dlen = Math.floor(sr * 0.75); this.dL = new Float32Array(this.dlen); this.dR = new Float32Array(this.dlen); this.dpos = 0;
    this.dtime = Math.floor(sr * 0.33); this.dfb = 0.38; this.dmix = 0.28;
    this.lpL = 0; this.lpR = 0; this.lpK = 1 - Math.exp(-2 * Math.PI * 11500 / sr); // 出力の低域通過（基板の DAC 後段のこもり）
    this.seq = null; this.sfx = []; this.idleFade = 1;
    this.meter = new Float32Array(FM_CH + PCM_CH);
  }

  // ---------- 音色・サンプル ----------
  setPatches(list) { this.patches = list; }
  setSamples(map) { this.samples = map; }

  programChannel(c, patch) {
    if (!patch) return;
    c.patch = patch; c.alg = patch.alg; c.fb = patch.fb || 0; c.vib = patch.vib || 0;
  }

  noteFreq(c) { return 440 * Math.pow(2, (c.note + c.bend - 69) / 12 + c.detune / 1200); }

  keyOn(ch, note, vel = 1) {
    const c = this.fm[ch]; if (!c.patch) return;
    c.note = note; c.bend = 0; c.on = true; c.velAmp = vel;
    for (let i = 0; i < 4; i++) {
      const o = c.ops[i], p = c.patch.ops[i];
      o.p = p;
      const ks = (p.ks || 0) * Math.max(0, note - 48) / 12;
      o.arInc = 1 - Math.exp(-1 / (rateSec(p.ar + ks) * this.sr / 5));
      o.d1 = rateDbps(p.d1r + ks) / this.sr; o.d2 = rateDbps(p.d2r + ks) / this.sr; o.rr = rateDbps(p.rr * 2 + 1 + ks) / this.sr;
      o.sl = (p.d1l || 0) * 3; o.tlLin = DB2LIN[Math.min(DB_N, Math.round((p.tl || 0) * 7.5))];
      const wasOff = o.state === 4;
      if (wasOff || c.patch.reset !== false) o.phase = 0;
      if (wasOff) o.lin = 0; else if (o.state !== 0) o.lin = DB2LIN[Math.min(DB_N, (o.att * 10) | 0)];
      o.state = 0;
      if (p.ar >= 31) { o.lin = 1; o.att = 0; o.state = 1; }
    }
    c.fb1 = c.fb2 = 0;
  }
  keyOff(ch) { const c = this.fm[ch]; c.on = false; for (const o of c.ops) if (o.state < 3) { if (o.state === 0) o.att = o.lin > 0 ? -20 * Math.log10(o.lin) : 140; o.state = 3; } }

  pcmPlay(ch, name, pitch = 0, vol = 1, pan = 3) {
    const v = this.pcm[ch], smp = this.samples[name]; if (!smp) return;
    v.buf = smp.data; v.pos = 0; v.step = (smp.rate / this.sr) * Math.pow(2, pitch / 12); v.vol = vol;
    v.panL = pan & 1 ? 1 : 0; v.panR = pan & 2 ? 1 : 0;
  }

  // ---------- 曲 ----------
  playSong(song, opts = {}) {
    for (let ch = 0; ch < FM_CH; ch++) { if (this.fm[ch].owner === 'music') this.keyOff(ch); }
    this.idleFade = 1;
    if (!song) { this.seq = null; return; }
    this.songGain = song.gain ?? 1; // 曲ごとの音量の補正（songs.js の SONG_GAIN_DB）
    const tracks = song.tracks.map((t) => ({ ...t, i: 0, tick: 0, base: 0, done: false, offAt: -1, vol: 12, pan: 3, gate: 7, patch: 0, echo: 0, detune: 0, vib: -1 }));
    this.seq = { song, tracks, tick: 0, acc: 0, spt: this.sr * 60 / (song.tempo * TPQ), fade: 1, fadeStep: 0 };
    this.dtime = Math.max(1, Math.min(this.dlen - 1, Math.floor(this.sr * (song.echoBeats ? song.echoBeats * 60 / song.tempo : 0.33))));
    this.dfb = song.echoFb ?? 0.36;
    if (opts.fadeIn) { this.seq.fade = 0; this.seq.fadeStep = 1 / (this.sr * opts.fadeIn); }
  }
  fadeOut(sec = 1.5) { if (this.seq) this.seq.fadeStep = -1 / (this.sr * sec); }

  seqTick() {
    const q = this.seq;
    for (const t of q.tracks) {
      if (t.done) continue;
      if (t.kind === 'fm' && t.offAt >= 0 && t.tick >= t.offAt) { if (this.fm[t.ch].owner === 'music') this.keyOff(t.ch); t.offAt = -1; }
      for (;;) {
        if (t.i < t.events.length) {
          const ev = t.events[t.i];
          if (t.tick >= t.base + ev[0]) { t.i++; this.applyEvent(t, ev); continue; }
          break;
        }
        if (t.tick >= t.base + t.endTick) {
          if (t.loopIdx >= 0 && t.endTick > t.loopTick) { t.base += t.endTick - t.loopTick; t.i = t.loopIdx; continue; }
          t.done = true;
        }
        break;
      }
      t.tick++;
    }
    q.tick++;
  }

  applyEvent(t, ev) {
    const [, type, a, b, c2] = ev;
    const fm = t.kind === 'fm';
    const own = fm ? this.fm[t.ch].owner === 'music' : this.pcm[t.ch].owner === 'music';
    switch (type) {
      case 'n': // ノート: a = MIDI, b = 長さ tick, c2 = ゲート長 tick
        if (fm) {
          if (!own) break;
          const c = this.fm[t.ch];
          this.programChannel(c, this.patches[t.patch]);
          c.vol = volCurve(t.vol); c.panL = t.pan & 1 ? 1 : 0; c.panR = t.pan & 2 ? 1 : 0; c.echo = t.echo; c.detune = t.detune; c.slide = 0;
          if (t.vib >= 0) c.vib = t.vib;
          this.keyOn(t.ch, a, 1);
          t.offAt = t.tick + c2;
        } else if (own) {
          this.pcmPlay(t.ch, a, b || 0, volCurve(t.vol), t.pan); this.pcm[t.ch].echo = t.echo;
        }
        break;
      case '@': t.patch = a; break;
      case 'v': t.vol = a; break;
      case 'p': t.pan = a; break;
      case 'y': t.echo = a / 9; break;
      case 'D': t.detune = a; break;
      case 'M': t.vib = a; break;
      case 't': this.seq.spt = this.sr * 60 / (a * TPQ); break;
    }
  }

  // ---------- 効果音 ----------
  // prog: { ch: 'fm' | 'pcm', steps: [[tick, kind, ...]], prio }
  playSfx(prog, slot, tr = 0) {
    if (!prog) return;
    const chs = prog.ch === 'pcm' ? [2, 3] : [7, 6];
    let ch = slot ?? null;
    if (ch == null) {
      // 空いている枠、なければ優先度の低いもの・古いもの
      const busy = this.sfx.filter((x) => x.kind === prog.ch);
      ch = chs.find((c) => !busy.some((x) => x.ch === c));
      if (ch == null && prog.ch === 'fm' && ((prog.prio || 0) >= 5 || prog.borrow)) {
        // 大事な合図は、今の曲が使っていない FM の声（0〜5）を借りる（曲の音は奪わない。咆哮＋弱点の合図で 2 枠が埋まっても溜めの段階の音が鳴る）
        const used = new Set(this.seq ? this.seq.tracks.filter((t) => t.kind === 'fm').map((t) => t.ch) : []);
        ch = [5, 4, 3, 2, 1, 0].find((c) => !used.has(c) && this.fm[c].owner === 'music' && !this.sfx.some((x) => x.kind === 'fm' && x.ch === c)) ?? null;
      }
      if (ch == null) {
        const victim = busy.filter((x) => (x.prog.prio || 0) <= (prog.prio || 0)).sort((a, b) => (a.prog.prio || 0) - (b.prog.prio || 0) || a.start - b.start)[0]; // 優先度の一番低いものから（同じなら古いもの）。大事な合図どうしで消し合わない
        if (!victim) return;
        ch = victim.ch; this.sfx.splice(this.sfx.indexOf(victim), 1);
      }
    }
    const v = { prog, ch, tr: tr || 0, g: repGain(this, prog), kind: prog.ch, i: 0, t: 0, acc: this.sr / 120 - 1, /* 手触り（自走 124 の続き）: 最初の段は次の 1 サンプルで鳴らす（acc 0 から始めると 1/120 秒＝8.3ms 待っていた） */ spt: this.sr / 120, start: this.sfxClock = (this.sfxClock || 0) + 1 };
    if (prog.ch === 'fm') { const c = this.fm[ch]; c.owner = 'sfx'; this.keyOff(ch); } else this.pcm[ch].owner = 'sfx';
    this.sfx.push(v);
  }
  sfxTick(v) {
    const steps = v.prog.steps;
    while (v.i < steps.length && steps[v.i][0] <= v.t) {
      const s = steps[v.i++];
      if (v.kind === 'fm') {
        const c = this.fm[v.ch];
        if (s[1] === 'on') { this.programChannel(c, this.patches[s[3]]); c.vol = (s[4] ?? 1) * this.sfxVol * SFX_BOOST * v.g; c.panL = c.panR = 1; c.echo = s[6] || 0; c.detune = 0; c.slide = (s[5] || 0) / this.sr; this.keyOn(v.ch, s[2] + v.tr, 1); }
        else if (s[1] === 'off') this.keyOff(v.ch);
        else if (s[1] === 'slide') c.slide = s[2] / this.sr;
      } else if (s[1] === 'pcm') { this.pcmPlay(v.ch, s[2], (s[3] || 0) + v.tr, (s[4] ?? 1) * this.sfxVol * SFX_BOOST * v.g, 3); this.pcm[v.ch].echo = s[5] || 0; }
    }
    v.t++;
    return v.i >= steps.length && v.t > (v.prog.len || 0);
  }

  // ---------- 出力 ----------
  render(L, R, n, off = 0) {
    this.now = (this.now || 0) + n; // 繰り返しの音量の下げ（repGain）の時計（サンプル数）
    const sr = this.sr, fmc = this.fm, pcm = this.pcm; let q = this.seq;
    const dL = this.dL, dR = this.dR, dlen = this.dlen;
    for (let k = 0; k < n; k++) {
      if (q) {
        q.acc += 1;
        while (q.acc >= q.spt) { q.acc -= q.spt; this.seqTick(); }
        if (q && q.fadeStep) { q.fade += q.fadeStep; if (q.fade >= 1) { q.fade = 1; q.fadeStep = 0; } if (q.fade <= 0) { q.fade = 0; q.fadeStep = 0; this.seq = null; q = null; this.idleFade = 0; for (let c = 0; c < FM_CH; c++) if (fmc[c].owner === 'music') this.keyOff(c); } }
      }
      if (this.sfx.length) {
        for (let j = this.sfx.length - 1; j >= 0; j--) {
          const v = this.sfx[j]; v.acc += 1;
          let done = false;
          while (v.acc >= v.spt) { v.acc -= v.spt; if (this.sfxTick(v)) { done = true; break; } }
          if (done) {
            if (v.kind === 'fm') { this.keyOff(v.ch); this.fm[v.ch].owner = 'release'; v.rel = 0; }
            else this.pcm[v.ch].owner = 'music';
            this.sfx.splice(j, 1);
          }
        }
      }
      this.lfoPhase += this.lfoRate; if (this.lfoPhase >= 1) this.lfoPhase -= 1;
      const lfo = SINE[(this.lfoPhase * SINE_N) & SINE_MASK];
      const mfade = (q ? q.fade : this.idleFade) * this.musicVol * (this.songGain ?? 1);
      let sl = 0, sr2 = 0, el = 0, er = 0;
      for (let ci = 0; ci < FM_CH; ci++) {
        const c = fmc[ci];
        if (!c.patch) continue;
        const ops = c.ops;
        if (ops[0].state === 4 && ops[1].state === 4 && ops[2].state === 4 && ops[3].state === 4) { if (c.owner === 'release') c.owner = 'music'; continue; }
        if (c.slide) c.bend += c.slide;
        const f = 440 * Math.pow(2, (c.note + c.bend - 69) / 12 + (c.detune + c.vib * lfo) / 1200) / sr;
        const alg = ALGS[c.alg], mods = alg[0], cars = alg[1];
        let outSum = 0;
        for (let i = 0; i < 4; i++) {
          const o = ops[i], p = o.p;
          if (!p) continue;
          // 包絡線
          let amp;
          switch (o.state) {
            case 0: o.lin += (1.0 - o.lin) * o.arInc; if (o.lin >= 0.999) { o.lin = 1; o.att = 0; o.state = 1; } amp = o.lin; break;
            case 1: o.att += o.d1; if (o.att >= o.sl) { o.att = o.sl; o.state = 2; } amp = DB2LIN[(o.att * 10) | 0]; break;
            case 2: o.att += o.d2; if (o.att >= 96) { o.att = 140; o.state = 4; } amp = DB2LIN[Math.min(DB_N, (o.att * 10) | 0)]; break;
            case 3: o.att += o.rr; if (o.att >= 96) { o.att = 140; o.state = 4; } amp = DB2LIN[Math.min(DB_N, (o.att * 10) | 0)]; break;
            default: amp = 0;
          }
          // 位相と変調
          o.phase += f * MUL(p.mul) * (1 + (p.dt || 0) * 0.0007);
          if (o.phase >= 1) o.phase -= Math.floor(o.phase);
          let m = 0;
          const ms = mods[i];
          for (let j = 0; j < ms.length; j++) m += ops[ms[j]].out;
          if (i === 0 && c.fb) m = (c.fb1 + c.fb2) * 0.5 * FB_TABLE[c.fb] * 4;
          else m *= MOD_DEPTH;
          const ph = o.phase + m;
          const v = SINE[((ph - Math.floor(ph)) * SINE_N) & SINE_MASK] * amp * o.tlLin;
          o.out = v;
          if (i === 0) { c.fb2 = c.fb1; c.fb1 = v; }
        }
        for (let j = 0; j < cars.length; j++) outSum += ops[cars[j]].out;
        const g = outSum * c.vol * c.velAmp * (c.owner === 'music' ? mfade : 1) / Math.max(1, cars.length * 0.7);
        this.meter[ci] = Math.max(this.meter[ci] * 0.9995, Math.abs(g));
        sl += g * c.panL; sr2 += g * c.panR;
        if (c.echo) { el += g * c.panL * c.echo; er += g * c.panR * c.echo; }
      }
      for (let pi = 0; pi < PCM_CH; pi++) {
        const v = pcm[pi];
        if (!v.buf) continue;
        const idx = v.pos | 0; // 補間しない（粗さを残す）
        if (idx >= v.buf.length) { v.buf = null; continue; }
        const g = v.buf[idx] * v.vol * (v.owner === 'music' ? mfade : 1);
        v.pos += v.step;
        this.meter[FM_CH + pi] = Math.max(this.meter[FM_CH + pi] * 0.9995, Math.abs(g));
        sl += g * v.panL; sr2 += g * v.panR;
        if (v.echo) { el += g * v.echo; er += g * v.echo; }
      }
      // エコー（左右交差）
      const rp = (this.dpos - this.dtime + dlen) % dlen;
      const yl = dL[rp], yr = dR[rp];
      dL[this.dpos] = el * 0.6 + yr * this.dfb; dR[this.dpos] = er * 0.6 + yl * this.dfb;
      this.dpos = (this.dpos + 1) % dlen;
      let ol = (sl + yl * this.dmix * 3) * this.master * 0.32, or = (sr2 + yr * this.dmix * 3) * this.master * 0.32;
      this.lpL += (ol - this.lpL) * this.lpK; this.lpR += (or - this.lpR) * this.lpK;
      L[off + k] = softclip(this.lpL); R[off + k] = softclip(this.lpR);
    }
  }
}

function softclip(x) { return x > 1.2 ? 1 : x < -1.2 ? -1 : x - (x * x * x) / 4.32 * (Math.abs(x) > 0.6 ? 1 : 0.35); }
export const volCurve = (v) => (v <= 0 ? 0 : Math.pow(10, -(15 - Math.min(15, v)) * 2.4 / 20));
