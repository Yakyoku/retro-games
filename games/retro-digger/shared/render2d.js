// 2D の描画（Canvas 2D・ベクター）。画素を拡大せず、表示解像度（devicePixelRatio 込み）でそのまま描くので 4K でも輪郭が崩れない。
// 土の層は面ごと・大きさが変わったときだけ描き直し、掘削跡は増えた分だけ足す（毎フレーム全体を作り直さない）。
import { THEMES } from './stages.js';
import { rockOpportunity, lureOpportunity, catchSlide, dustTint, bandAt, heroGaze, pouncePose, RUBBLE_STAY, rockLoosePose, shake2d, spawnCount, frameDt, popupPose, inflateAmount, inflateRecovering, airPunch, HOP_CONTACT_SEC, hopPose, makeSway, swayStep, blendTo, spreadOffsets, tunnelLimit, smokeLag, popPose, POP_SWELL, motionTrack, responsePose, rockLandPose, rockFallStretch, wallSqueeze, wallSqueezeSides, lookEase, angerEase } from './rules.js';
import { edgeOpen, isOpen as edgeOpenCell } from './game2d.js';
import { RULES, TUNE2D } from './config.js';
import { PAL, drawHero, drawChaser, drawFire, drawRock, drawFlame, turnTrack } from './sprites2d.js';
const REDUCE_MOTION = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; // 12/11: OS の「視差効果を減らす」では画面を揺らさない
const DODGE = new WeakMap(), ROCKOPP = new WeakMap(); const THREAT = new WeakMap(), TURNS = new WeakMap(), SWAYS = new WeakMap(), SPREAD = new WeakMap(), RESP = new WeakMap(); // 主人公・敵ごとの向き変えのつなぎ（見た目だけ）

const SPR = 1.28; // キャラクターの描画倍率（当たり判定は変えない）

export function createRenderer2D(canvas) {
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, S = 0, ox = 0, oy = 0, skyH = 0, dpr = 1;
  let dirt = null, rim = null, inner = null, lip = null, stampN = 0, boardRef = null, themeRef = null;
  const sparks = [];

  let stripH = 0;
  function layout(g) {
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    const cw = canvas.clientWidth, ch = canvas.clientHeight;
    W = Math.round(cw * dpr); H = Math.round(ch * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const b = g.board;
    // 盤（14 × 16 セル）＋ 上に空 1.6 セル。縦長の画面ではそのまま、横長では中央
    const rowsTotal = b.rows + 1.6;
    const reserveTop = 0.0;
    S = Math.floor(Math.min(W / (b.cols + 0.4), (H * (1 - reserveTop)) / (rowsTotal + 0.3)));
    skyH = 1.6 * S;
    ox = Math.round((W - b.cols * S) / 2); oy = Math.round((H - (rowsTotal * S)) / 2);
    // 縦長の画面（左右にパネルの余地がない）で下に余りがあれば、盤を少し上へ寄せて下に情報の帯を出す
    stripH = 0;
    const slack = H - rowsTotal * S;
    if (ox - S * 0.6 < S * 3.2 && slack > S * 2.6) { stripH = Math.min(slack - S * 0.35, S * 3.0); oy = Math.round((H - rowsTotal * S - stripH) / 2); }
    buildDirt(g); rebuildTunnels(g);
  }
  const X = (x) => ox + (x + 0.5) * S;
  const Y = (y) => oy + skyH + (y + 0.5) * S;

  function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  // ---- 土の層（地層 4 段＋粒・小石・層ごとの模様） ----
  function buildDirt(g) {
    const b = g.board, th = THEMES[b.theme];
    themeRef = th;
    const w = b.cols * S, h = (b.rows - 1) * S; // 1 行目から下
    dirt = mk(w, h);
    const c = dirt.getContext('2d');
    const bands = th.bands;
    const bh = h / 4;
    let seed = 99 + g.stageIndex * 31;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 4; i++) {
      const y0 = i * bh;
      const grd = c.createLinearGradient(0, y0, 0, y0 + bh);
      grd.addColorStop(0, shade(bands[i], 0.08)); grd.addColorStop(1, shade(bands[i], -0.06));
      c.fillStyle = grd; c.fillRect(0, y0, w, bh + 1);
      // 層の境目: 波打つ線
      if (i > 0) {
        c.fillStyle = shade(bands[i], -0.25);
        c.beginPath(); c.moveTo(0, y0);
        for (let x = 0; x <= w; x += S / 4) c.lineTo(x, y0 + Math.sin(x / S * 1.7 + i) * S * 0.08);
        c.lineTo(w, y0 + S * 0.12); c.lineTo(0, y0 + S * 0.12); c.fill();
      }
      // 粒（表示面積に合わせた密度。4K でも粗く見えない）
      const n = Math.floor((w * bh) / (S * S) * 26);
      for (let k = 0; k < n; k++) {
        const x = rnd() * w, y = y0 + rnd() * bh, r = (0.02 + rnd() * 0.05) * S;
        c.fillStyle = rnd() < 0.5 ? shade(bands[i], 0.18) : shade(bands[i], -0.2);
        c.globalAlpha = 0.55; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
      }
      c.globalAlpha = 1;
      // 層ごとの模様（小石・結晶・溶岩の筋）
      const m = Math.floor(w / S * 1.2);
      for (let k = 0; k < m; k++) {
        const x = rnd() * w, y = y0 + rnd() * bh;
        if (th.id === 'soil') pebble(c, x, y, (0.1 + rnd() * 0.12) * S, shade(bands[i], -0.3), shade(bands[i], 0.25));
        else if (th.id === 'crystal') crystal(c, x, y, (0.12 + rnd() * 0.16) * S, rnd(), i);
        else lavaVein(c, x, y, S, rnd);
      }
      // 層ごとの小物（大きめで数は少なく）: 土=化石（巻き貝・骨）と木の根、結晶=大きな結晶の束、火山=赤く光る熱い岩
      const props = Math.max(1, Math.floor(w / S * 0.35));
      for (let k = 0; k < props; k++) {
        const x = S * 0.6 + rnd() * (w - S * 1.2), y = y0 + S * 0.4 + rnd() * (bh - S * 0.8), kind = rnd();
        if (th.id === 'soil') { if (i === 0 && kind < 0.6) root(c, x, y0, S, rnd); else if (kind < 0.5) ammonite(c, x, y, S * (0.22 + rnd() * 0.1), shade(bands[i], 0.35), shade(bands[i], -0.35)); else bone(c, x, y, S * 0.35, rnd() * 3, shade(bands[i], 0.45)); }
        else if (th.id === 'crystal') for (let q = 0; q < 3; q++) crystal(c, x + (q - 1) * S * 0.16, y + Math.abs(q - 1) * S * 0.08, (0.26 + rnd() * 0.12) * S, -0.3 + q * 0.3, (i + q) % 4);
        else hotRock(c, x, y, S * (0.2 + rnd() * 0.12));
      }
    }
    if (b.hard) for (let r = 1; r < b.rows; r++) for (let cc = 0; cc < b.cols; cc++) if (b.hard[r * b.cols + cc]) bedrock(c, cc * S, (r - 1) * S, S);
  }
  // 黒い岩盤（X）: 掘れない玄武岩の柱。セルいっぱいの四角に縦の柱 3 本（落ちる岩＝丸い灰色とはっきり違う形と色）
  function bedrock(c, x0, y0, S) {
    const p = S * 0.03, w = S - p * 2;
    c.save(); c.shadowColor = 'rgba(0,0,0,0.55)'; c.shadowBlur = S * 0.1; c.shadowOffsetY = S * 0.03;
    c.fillStyle = '#141118'; rr(c, x0 + p, y0 + p, w, w, S * 0.08); c.fill(); c.restore();
    for (let k = 0; k < 3; k++) {
      const cx = x0 + p + w * (k + 0.5) / 3, cw = w / 3 - S * 0.04, top = y0 + p + S * (0.06 + (k % 2) * 0.08);
      const g = c.createLinearGradient(cx - cw / 2, 0, cx + cw / 2, 0); g.addColorStop(0, '#2c2734'); g.addColorStop(0.5, '#3b3545'); g.addColorStop(1, '#221e29');
      c.fillStyle = g; c.fillRect(cx - cw / 2, top + S * 0.08, cw, y0 + p + w - S * 0.05 - top - S * 0.08);
      c.fillStyle = '#56506a'; c.beginPath(); c.ellipse(cx, top + S * 0.08, cw / 2, S * 0.06, 0, 0, 7); c.fill(); // 柱の頭（六角の面を楕円で）
      c.fillStyle = 'rgba(255,255,255,0.18)'; c.beginPath(); c.ellipse(cx - cw * 0.15, top + S * 0.07, cw * 0.2, S * 0.025, 0, 0, 7); c.fill();
    }
    c.strokeStyle = '#08060a'; c.lineWidth = Math.max(1, S * 0.035); rr(c, x0 + p, y0 + p, w, w, S * 0.08); c.stroke();
  }
  function ammonite(c, x, y, r, light, dark) {
    c.strokeStyle = dark; c.lineWidth = r * 0.18; c.lineCap = 'round'; c.beginPath();
    for (let a = 0; a < 6 * Math.PI; a += 0.2) { const rr2 = r * (1 - a / (6.5 * Math.PI)); c.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2 * 0.85); }
    c.stroke(); c.strokeStyle = light; c.lineWidth = r * 0.07; c.stroke();
  }
  function bone(c, x, y, L, a, col) {
    c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = col; c.globalAlpha = 0.75;
    c.fillRect(-L / 2, -L * 0.07, L, L * 0.14);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) { c.beginPath(); c.arc(sx * L / 2, sy * L * 0.09, L * 0.1, 0, 7); c.fill(); }
    c.restore(); c.globalAlpha = 1;
  }
  function root(c, x, y0, S, rnd) {
    c.strokeStyle = 'rgba(70,40,18,0.55)'; c.lineCap = 'round';
    let px = x, py = y0; c.lineWidth = S * 0.06; c.beginPath(); c.moveTo(px, py);
    for (let k = 0; k < 6; k++) { px += (rnd() - 0.5) * S * 0.5; py += S * (0.2 + rnd() * 0.25); c.lineTo(px, py); c.lineWidth = Math.max(1, c.lineWidth * 0.85); }
    c.stroke();
  }
  function hotRock(c, x, y, r) {
    const g = c.createRadialGradient(x, y, r * 0.1, x, y, r * 1.6); g.addColorStop(0, 'rgba(255,150,60,0.45)'); g.addColorStop(1, 'rgba(255,90,30,0)');
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 1.6, 0, 7); c.fill();
    c.fillStyle = '#3a2420'; c.beginPath(); c.ellipse(x, y, r, r * 0.75, 0.4, 0, 7); c.fill();
    c.strokeStyle = '#ff9a3a'; c.lineWidth = r * 0.12; c.beginPath(); c.moveTo(x - r * 0.5, y); c.lineTo(x, y + r * 0.2); c.lineTo(x + r * 0.4, y - r * 0.2); c.stroke();
  }
  function pebble(c, x, y, r, dark, light) {
    c.fillStyle = dark; c.beginPath(); c.ellipse(x, y, r, r * 0.72, 0.3, 0, 7); c.fill();
    c.fillStyle = light; c.globalAlpha = 0.7; c.beginPath(); c.ellipse(x - r * 0.3, y - r * 0.25, r * 0.35, r * 0.22, 0.3, 0, 7); c.fill(); c.globalAlpha = 1;
  }
  function crystal(c, x, y, r, a, band) {
    const cols = ['#bff6ff', '#9fd8ff', '#d6b8ff', '#ffc8f0'];
    c.save(); c.translate(x, y); c.rotate(a * 6.28);
    c.fillStyle = cols[band % 4]; c.globalAlpha = 0.85;
    c.beginPath(); c.moveTo(0, -r); c.lineTo(r * 0.45, 0); c.lineTo(0, r * 0.7); c.lineTo(-r * 0.45, 0); c.closePath(); c.fill();
    c.fillStyle = '#fff'; c.globalAlpha = 0.6; c.beginPath(); c.moveTo(0, -r); c.lineTo(r * 0.15, -r * 0.1); c.lineTo(-r * 0.1, 0); c.closePath(); c.fill();
    c.restore(); c.globalAlpha = 1;
  }
  function lavaVein(c, x, y, S, rnd) {
    c.strokeStyle = '#ff7a2a'; c.globalAlpha = 0.35; c.lineWidth = S * 0.035; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x, y);
    for (let i = 0; i < 4; i++) { x += (rnd() - 0.3) * S * 0.4; y += (rnd() - 0.5) * S * 0.3; c.lineTo(x, y); }
    c.stroke(); c.globalAlpha = 1;
  }

  // ---- 掘削跡（縁と内側の 2 層） ----
  function rebuildTunnels(g) {
    const b = g.board;
    const w = b.cols * S, h = (b.rows - 0.5) * S;
    rim = mk(w, h); inner = mk(w, h); lip = mk(w, h); stampN = 0; boardRef = b;
    addStamps(g);
  }
  function addStamps(g) {
    const b = g.board;
    if (b !== boardRef) { rebuildTunnels(g); return; }
    const rc = rim.getContext('2d'), ic = inner.getContext('2d'), lc = lip.getContext('2d');
    lc.fillStyle = shade(themeRef.bands[0], 0.25);
    const th = themeRef;
    rc.fillStyle = shade(th.bands[3], -0.45);
    const tw = 0.86 * S, rw = 0.98 * S;
    for (; stampN < b.stamps.length; stampN++) {
      const [x, y] = b.stamps[stampN];
      const cx = (x + 0.5) * S, cy = (y + 0.5 - 0.5) * S; // inner/rim の原点は 1 行目の上端の半セル上
      rr(lc, cx - rw / 2, cy - rw / 2 + S * 0.06, rw, rw, rw * 0.42); lc.fill(); // 下の縁に光（別の層なので暗い縁に上書きされない）
      rr(rc, cx - rw / 2, cy - rw / 2, rw, rw, rw * 0.42); rc.fill();
      ic.fillStyle = th.tunnel; rr(ic, cx - tw / 2, cy - tw / 2, tw, tw, tw * 0.4); ic.fill();
    }
  }

  // ---- 1 フレーム ----
  let lastDrawT = null; const RUBBLE = new WeakMap();
  function draw(g, alpha, t) {
    if (!dirt || g.board !== boardRef) layout(g);
    addStamps(g);
    const b = g.board, th = themeRef;
    const fdt = frameDt(lastDrawT, t); lastDrawT = t; // 12/10: 粒は実際の経過時間で動かす（フレームが落ちても速さ・量が同じ）
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // 画面の揺れ（破裂・岩の着地）。周期の違う正弦で、乱数のちらつきにしない
    let shx = 0, shy = 0;
    if (!REDUCE_MOTION) for (const f of g.fx) if (f.kind === 'shake') { const Q = shake2d(f.t, f.amp, t); shx += Q.x * S; shy += Q.y * S; } // 12/11: 3D と同じばねで下へ沈んで戻る（視差効果を減らす設定では揺らさない）
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0d0a10'); bg.addColorStop(0.5, shade(th.bands[3], -0.78)); bg.addColorStop(1, '#060405');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    // 空と地表
    const sg = ctx.createLinearGradient(0, oy, 0, oy + skyH + S);
    sg.addColorStop(0, th.sky[0]); sg.addColorStop(1, th.sky[1]);
    ctx.fillStyle = sg; ctx.fillRect(ox, oy, b.cols * S, skyH + S);
    drawSkyDeco(th, t);
    // 地表の草・地面の線
    ctx.fillStyle = th.id === 'volcano' ? '#5a2a1a' : th.id === 'crystal' ? '#3e5ab0' : '#5fae3a';
    ctx.fillRect(ox, oy + skyH + S * 0.92, b.cols * S, S * 0.12);
    ctx.translate(Math.round(shx), Math.round(shy));
    // 土
    ctx.drawImage(dirt, ox, oy + skyH + S);
    ctx.drawImage(lip, ox, oy + skyH + S * 0.5);
    ctx.drawImage(rim, ox, oy + skyH + S * 0.5);
    ctx.drawImage(inner, ox, oy + skyH + S * 0.5);
    // 枠
    ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = Math.max(1, S * 0.03);
    ctx.strokeRect(ox, oy, b.cols * S, skyH + b.rows * S);

    const L = (a, b2) => a + (b2 - a) * alpha;
    // 岩
    for (const rk of g.rocks) {
      if (rk.state === 'gone') { // 自走 169 回目: 崩れた破片は床に RUBBLE_STAY 秒残ってから土に沈んで消える
        const R = RUBBLE.get(rk); if (!R || R.done) continue;
        if (R.goneAt == null) R.goneAt = t;
        const age = t - R.goneAt; if (age > RUBBLE_STAY || age < 0) { R.done = true; continue; }
        drawRock(ctx, X(rk.c), Y(rk.y), S, th.id, 1, t, { rubbleAge: Math.max(1e-3, age) }); continue;
      }
      if (rk.state === 'landed') { const R = RUBBLE.get(rk) || (RUBBLE.set(rk, {}), RUBBLE.get(rk)); R.goneAt = null; }
      const y = L(rk.py, rk.y);
      let wob = 0;
      const RL = rk.state === 'loose' ? rockLoosePose(rk.t, g.diff.warn, t) : null; // 自走 166 回目: 揺れが強まり、最後に持ち上がってためてから落ちる
      if (RL) wob = RL.dx * S;
      // 12/9: 落ちる間は速さで縦に少し伸び、着地でつぶれて揺り戻し、土ぼこりが立ってから崩れる
      const LP = rk.state === 'landed' ? rockLandPose(rk.t) : null;
      const pose = LP || (rk.state === 'fall' ? rockFallStretch((rk.vy || 0) / TUNE2D.rockFall) : RL ? { sx: RL.sx, sy: RL.sy } : null);
      drawRock(ctx, X(rk.c) + wob, Y(y) + (RL ? RL.dy * S : 0), S, th.id, LP ? LP.crumble : 0, t, pose);
      { // 自走 186 回目: 岩の好機（落ちる道に敵が入った）を、岩のふちの淡い光と下向きの小さな矢印で知らせる（0.15 秒でならし、点滅させない）
        const OS = ROCKOPP.get(rk) || (ROCKOPP.set(rk, { v: 0, t }), ROCKOPP.get(rk)), bd = g.board, on = g.phase === 'play' && (rockOpportunity((c, r) => r < bd.rows && edgeOpenCell(bd, c, r), bd.rows, rk, g.enemies) || lureOpportunity((c, r) => r < bd.rows && edgeOpenCell(bd, c, r), rk, g.player, g.enemies)) ? 1 : 0; // 12/12: 誘い込みの好機も光らせる
        OS.v += (on - OS.v) * Math.min(1, Math.max(0, t - OS.t) / 0.15); OS.t = t;
        if (OS.v > 0.02) { const cx = X(rk.c), cy = Y(y), pul = 0.75 + 0.25 * Math.sin(t * 6);
          ctx.save(); ctx.globalAlpha = OS.v * pul; ctx.strokeStyle = th.accent || '#ffd35a'; ctx.lineWidth = Math.max(1.5, S * 0.06); ctx.beginPath(); ctx.arc(cx, cy, S * 0.52, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = th.accent || '#ffd35a'; const ay = cy + S * 0.62 + Math.sin(t * 6) * S * 0.04; ctx.beginPath(); ctx.moveTo(cx - S * 0.13, ay); ctx.lineTo(cx + S * 0.13, ay); ctx.lineTo(cx, ay + S * 0.15); ctx.closePath(); ctx.fill(); ctx.restore(); } }
      if (rk.state === 'loose') { // 砂がこぼれる・警告
        { // 落ちる道筋と着地点（3D の床の赤い輪と同じ役目）。下の通路を通って止まる所まで
          const b = g.board; let r = rk.r; while (r + 1 < b.rows && b.open[(r + 1) * b.cols + rk.c] && !g.rocks.some((o) => o !== rk && o.state !== 'gone' && o.c === rk.c && Math.round(o.y) === r + 1)) r++;
          if (r > rk.r) {
            const k = 0.5 + 0.5 * Math.sin(t * 12), top = Y(y) + S * 0.5, bot = Y(r) + S * 0.5;
            ctx.fillStyle = `rgba(255,60,50,${(0.10 + 0.08 * k).toFixed(3)})`; ctx.fillRect(X(rk.c) - S * 0.4, top, S * 0.8, bot - top);
            ctx.strokeStyle = `rgba(255,70,60,${(0.55 + 0.4 * k).toFixed(3)})`; ctx.lineWidth = Math.max(2, S * 0.07);
            ctx.beginPath(); ctx.moveTo(X(rk.c) - S * 0.42, bot - S * 0.04); ctx.lineTo(X(rk.c) + S * 0.42, bot - S * 0.04); ctx.stroke();
          }
        }
        for (let i = 0; i < 3; i++) {
          const ph = (t * 2.2 + i * 0.33) % 1;
          ctx.fillStyle = th.bands[0]; ctx.globalAlpha = 1 - ph;
          ctx.beginPath(); ctx.arc(X(rk.c) + (i - 1) * S * 0.2, Y(y) + S * (0.45 + ph * 0.6), S * 0.04, 0, 7); ctx.fill();
        }
        ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t * 18);
        warnMark(X(rk.c), Y(y) - S * 0.75, S * 0.32);
        ctx.globalAlpha = 1;
      }
    }
    // チュートリアルの目印
    if (g.tut && !g.tut.done) {
      const tg = (g.tutTargets || [])[g.tut.step];
      if (tg) {
        const k = 0.5 + 0.5 * Math.sin(t * 6);
        ctx.strokeStyle = `rgba(255,211,90,${0.5 + 0.5 * k})`; ctx.lineWidth = S * 0.08;
        ctx.beginPath(); ctx.arc(X(tg[0]), Y(tg[1]), S * (0.32 + 0.08 * k), 0, 7); ctx.stroke();
        ctx.fillStyle = 'rgba(255,211,90,0.25)'; ctx.fill();
      }
    }
    // 炎
    for (const f of g.fires) drawFlame(ctx, X(f.x), Y(f.y), f.dir === 'left' ? -1 : 1, f.reach, S, t);
    // 敵
    const P = g.player;
    // 掘ったときの土くれは主人公・敵より奥に描く（体の上に重なると顔に見える）
    for (const f of g.fx) {
      if (f.kind !== 'crumb') continue;
      const k = f.t / f.life;
      { // 掘ったときの土くれ（その深さの地層の色。進む向きの逆と横へ散って落ちる）
        const band = th.bands[Math.min(3, Math.max(0, Math.floor((f.r - 1) / Math.max(1, (g.board.rows - 1) / 4))))];
        ctx.fillStyle = band; ctx.strokeStyle = 'rgba(30,15,8,0.55)'; ctx.lineWidth = Math.max(1, S * 0.012); ctx.globalAlpha = 1 - k * k;
        for (let i = 0; i < 6; i++) {
          const h = Math.abs(Math.sin((Math.floor(f.x * 4) * 12.9898 + Math.floor(f.y * 4) * 78.233 + i * 37.7)) * 43758.5453) % 1;
          const a = -Math.PI / 2 + (i / 5 - 0.5) * 2.6 + (h - 0.5) * 0.4, sp = 0.3 + h * 0.35; // 掘った面から上へ扇形に跳ね、重さで落ちる（主人公の体に重ならない）
          const ox = Math.cos(a) * sp * k, oy = Math.sin(a) * sp * k - 0.35 * k + 1.1 * k * k;
          ctx.beginPath(); ctx.arc(X(f.x + ox), Y(f.y + oy), S * (0.05 + h * 0.05) * (1 - k * 0.35), 0, 7); ctx.fill(); ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
    }
    // 12/9: 重なった敵は見た目だけ押し離して描く（0.1 秒でならす。当たり判定はそのまま）
    const solid = g.enemies.filter((e) => e.alive && e.state !== 'ghost' && e.state !== 'ghostWarn' && e.state !== 'pop' && e.state !== 'crushed');
    const bd2 = g.board, sp = spreadOffsets(solid, (e) => [L(e.px, e.x), L(e.py, e.y)], 0.9, 0.42, (e) => { const c = Math.round(e.x), r = Math.round(e.y); return (dx, dy) => edgeOpen(bd2, c, r, c + dx, r + dy) || Math.abs(dx ? e.x - c : e.y - r) > 0.05; }); // 12/9: 土の壁へはみ出さない
    for (const e of g.enemies) {
      const so = SPREAD.get(e) || (SPREAD.set(e, { x: 0, y: 0, t }), SPREAD.get(e)), tg = sp.get(e) || [0, 0], kk = Math.min(1, Math.max(0, t - so.t) * 10); so.t = t;
      so.x += (tg[0] - so.x) * kk; so.y += (tg[1] - so.y) * kk;
      if (g.phase === 'play') { so.vx = (e.x - (e.px ?? e.x)) / RULES.tick; so.vy = (e.y - (e.py ?? e.y)) / RULES.tick; } // 自走 178 回目: 追いついた瞬間は勢いで少し滑って止まる（以前は 1 tick でぴたりと止まった）
      const CS = g.phase === 'miss' ? catchSlide(g.phaseT, so.vx || 0, so.vy || 0) : [0, 0];
      const x = X(L(e.px, e.x) + so.x + CS[0]), y = Y(L(e.py, e.y) + so.y + CS[1]);
      const amt = inflateAmount(e.inf, g.diff.pumpsToPop);
      const recovering = inflateRecovering(e.inf);
      const ldx = L(P.px, P.x) - L(e.px, e.x), ldy = L(P.py, P.y) - L(e.py, e.y), ld = Math.max(0.5, Math.hypot(ldx, ldy)); const lookX = ldx / ld, lookY = ldy / ld; // 自走 156 回目: 主人公への向き（以前は左右・上下の符号だけで、斜めの向きが読めなかった）
      const fright = rockFright2d(g, e);
      const tn = turnTrack(TURNS.get(e) || (TURNS.set(e, {}), TURNS.get(e)), e.face, t);
      const footL = Math.abs(e.x - (e.px ?? e.x)) / RULES.tick * HOP_CONTACT_SEC / (e.type !== 'fire' && e.state === 'walk' ? e.hr ?? 1 : 1) / SPR; // 横に進むときだけ（描画単位）
      // 触角のしなり（体の加速に遅れてついてくるばね）。位置はセル、上向きを正。跳ねの高さも入れる
      const sw = SWAYS.get(e) || (SWAYS.set(e, makeSway()), SWAYS.get(e));
      const hp = e.state === 'walk' && !amt ? hopPose(e.anim).lift * 0.09 * SPR : 0;
      swayStep(sw, L(e.px, e.x), -L(e.py, e.y) + hp, 0, t);
      const moving = e.type === 'fire' ? e.state === 'walk' : e.state !== 'wait' && e.state !== 'ghost' && e.state !== 'ghostWarn';
      const hopW = blendTo(sw, !amt && moving ? 1 : 0, t); // 跳ね・揺れの重み（状態が変わると 0.12 秒でつなぐ）
      // 12/9: 敵の踏み出し・止まり。歩きで実際に進み始めたら前へ倒れ込み、止まると勢いでのめって揺り戻す（列で待つ・膨らむ・角で止まる）
      const RS = RESP.get(e) || (RESP.set(e, {}), RESP.get(e)), mv = e.state === 'walk' && !amt && Math.hypot(e.x - (e.px ?? e.x), e.y - (e.py ?? e.y)) > 1e-4;
      const MT = motionTrack(RS, mv, t), resp = e.state === 'walk' || e.state === 'inflated' ? responsePose(MT.go, MT.still) : null;
      // 12/9: 膨らむと通路の壁に押されて平たくなる（土にはみ出さない）
      let squeeze = null;
      if (amt > 0) { const c = Math.round(e.x), r = Math.round(e.y), bd = g.board;
        const sides = { u: !edgeOpen(bd, c, r, c, r - 1), d: !edgeOpen(bd, c, r, c, r + 1), l: !edgeOpen(bd, c, r, c - 1, r), r: !edgeOpen(bd, c, r, c + 1, r) };
        const rad = 0.38 * (1 + amt * (e.type === 'chaser' ? 0.95 : 0.9)) * SPR; squeeze = wallSqueezeSides(rad, sides, { x: L(e.px, e.x) - c, y: L(e.py, e.y) - r }); } // 自走 155 回目: 曲がり角・片側だけ土でも、壁に押し付けられて平たくなる
      const sqx = squeeze ? (squeeze.dx || 0) * S : 0, sqy = squeeze ? (squeeze.dy || 0) * S : 0; // 壁から離れる向きへずらす（ピクセル）
      const st = { sink: e.state === 'ghostWarn' ? e.t / Math.max(0.6, g.diff.warn) : 0, squeeze, state: e.state, t: e.t, anim: e.anim, face: e.face, flip: tn.flip, turnP: tn.p, resp, footL, spd: Math.abs(e.x - (e.px ?? e.x)) / RULES.tick / SPR, vspd: (e.y - (e.py ?? e.y)) / RULES.tick / SPR, gaitRate: e.fr ?? 1, smoke: smokeLag(sw, Math.abs(e.x - (e.px ?? e.x)) / RULES.tick / SPR, t), anger: angerEase(sw, e.state === 'charge' || e.state === 'breath' ? 1 : 0, t), smokeV: smokeLag(sw.smv || (sw.smv = {}), (e.y - (e.py ?? e.y)) / RULES.tick / SPR, t), sway: sw, hopW, amt, recovering, punch: airPunch(e.inf), ceil: edgeOpen(g.board, Math.round(e.x), Math.round(e.y), Math.round(e.x), Math.round(e.y) - 1) ? null : (Math.round(e.y) - L(e.py, e.y) - 0.56) / SPR, dustRGB: dustTint(THEMES[g.board.theme].bands[bandAt(e.y, g.board.rows)]), joyT: e.type !== 'fire' && g.phase === 'miss' ? g.phaseT : null, pounce: e.type !== 'fire' && e.state === 'walk' && !amt && !P.dead ? pouncePose(Math.hypot(ldx, ldy)) : null, dir: [lookX, lookY], look: lookEase(sw, fright ? 0 : lookX, fright ? -1.3 : lookY, t), // 12/9: 目線は 0.06 秒の時定数で動く（1 コマで跳ばない）
        wake: e.state === 'wait' ? e.wake - e.t : 0, warn: g.diff.warn, fright, blinkOff: (e.id ?? g.enemies.indexOf(e)) * 0.91 };
      if (e.state === 'pop') { // 12/9: 破裂の前ぶれ。もうひと回り膨らんで震え、白く光ってから消える
        const pp = popPose(e.t); if (!pp) continue;
        Object.assign(st, { state: 'swell', amt: 1, recovering: false, punch: pp.punch, hopW: 0 });
        const xx = x + sqx + pp.jit * S * SPR, y2 = y + sqy;
        if (e.type === 'chaser') drawChaser(ctx, xx, y2, S * SPR, st, t); else drawFire(ctx, xx, y2, S * SPR, st, t);
        // 自走 154 回目: 白い光を円から、その敵の形（ボイランは釜・煙突・足）どおりの白い光と、ひと回り大きな淡い光の縁に（以前は丸い光でボイランの形と合わなかった）
        popFlash(ctx, xx, y2, S * SPR, st, t, pp.flash, e.type === 'chaser' ? drawChaser : drawFire);
        continue;
      }
      if (e.type === 'chaser') drawChaser(ctx, x + sqx, y + sqy, S * SPR, st, t); else drawFire(ctx, x + sqx, y + sqy, S * SPR, st, t);
    }
    // ホース（主人公 → 先端／敵）
    const px = X(L(P.px, P.x)), py = Y(L(P.py, P.y));
    if (g.pump.state !== 'idle' && !P.dead) {
      let tx, ty;
      if (g.pump.state === 'attached' && g.pump.target) { const so = SPREAD.get(g.pump.target); tx = X(g.pump.target.x + (so?.x || 0)); ty = Y(g.pump.target.y + (so?.y || 0)); }
      else { const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[P.face]; tx = px + d[0] * g.pump.len * S; ty = py + d[1] * g.pump.len * S; }
      hose(px, py, tx, ty, g.pump.state === 'attached', t, g.pump.cool);
    }
    // 主人公
    const htn = turnTrack(TURNS.get(P) || (TURNS.set(P, {}), TURNS.get(P)), P.face, t);
    // 自走 143 回目: 近くの敵（3.2 セル以内、近いほど強い）に身構える。急に切り替わらないよう 0.15 秒でならす（見た目だけ）
    let nd = 1e9, ne = null; for (const e of g.enemies) if (e.alive && e.state !== 'pop' && e.state !== 'crushed' && !(e.inf && e.inf.stage > 0)) { const dd = Math.hypot(e.x - P.x, e.y - P.y); if (dd < nd) { nd = dd; ne = e; } }
    const thS = THREAT.get(P) || (THREAT.set(P, { v: 0, t }), THREAT.get(P)), thT = g.phase === 'play' ? Math.max(0, Math.min(1, (3.2 - nd) / 1.6)) : 0;
    thS.v += (thT - thS.v) * (t < thS.t || t - thS.t > 0.2 ? 1 : 1 - Math.exp(-(t - thS.t) / 0.15)); thS.t = t;
    const gz = ne ? heroGaze(L(ne.px, ne.x) - L(P.px, P.x), L(ne.py, ne.y) - L(P.py, P.y), thS.v, P.face === 'left' ? -1 : 1) : [0, 0]; // 自走 172 回目: 近い敵を目で追う
    // 自走 180 回目: 近くで岩が落ち始めたら（横 1.6 セル以内・主人公より上）驚いて跳び退く。1 回の落下で 1 回だけ
    { const DS = DODGE.get(P) || (DODGE.set(P, { t0: -9, seen: new WeakSet() }), DODGE.get(P));
      if (g.phase === 'play' && !P.dead) for (const rk of g.rocks) if (rk.state === 'fall' && !DS.seen.has(rk)) { DS.seen.add(rk); const dy = P.y - rk.y; if (Math.abs(P.x - rk.c) < 1.6 && dy > -0.5 && dy < 5 && t - DS.t0 > 0.5) DS.t0 = t; } }
    const hst = { gaze: lookEase(thS, gz[0], gz[1], t), threat: thS.v, face: P.face, turn: htn, moving: P.moving, walk: P.walk / (SPR * 1.12), still: P.still, go: P.go || 0, idle: g.phase === 'play' && g.pump.state === 'idle' ? P.idle || 0 : 0, dead: P.dead, deadT: g.phase === 'miss' ? g.phaseT : 0, cause: P.cause,
      pumping: g.pump.state === 'attached' ? 1 - g.pump.cool / RULES.pumpInterval : -1, shooting: g.pump.state === 'shoot',
      dodgeT: !P.dead && t - DODGE.get(P).t0 < 1 ? t - DODGE.get(P).t0 : null, dustRGB: dustTint(THEMES[g.board.theme].bands[bandAt(P.y, g.board.rows)]), guard: P.guard, digging: P.digT > 0 && P.moving, cheer: !P.dead && (g.phase === 'clear' || g.phase === 'done'), cheerT: g.phase === 'clear' ? g.phaseT : undefined };
    if (!(P.guard > 0 && Math.floor(t * 12) % 2)) drawHero(ctx, px, py, S * SPR, hst, t);
    // 破裂などの効果
    for (const f of g.fx) {
      const k = f.t / f.life;
      if (f.kind === 'pop' && f.t >= POP_SWELL) burst(X(f.x), Y(f.y), S, (f.t - POP_SWELL) / (f.life - POP_SWELL), f.type); // 前ぶれの後に飛ぶ
      if (f.kind === 'hit') { // ポンプが刺さった瞬間: 白い星が開いて消える
        const R = S * (0.38 + k * 0.4); ctx.save(); ctx.translate(X(f.x), Y(f.y) - S * 0.15); ctx.rotate(k * 0.6); ctx.globalAlpha = Math.min(1, 1.6 * (1 - k));
        ctx.fillStyle = '#fff3a0'; ctx.strokeStyle = '#3a1e0c'; ctx.lineWidth = S * 0.045; ctx.lineJoin = 'round'; ctx.beginPath();
        for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, rr2 = i % 2 ? R * 0.35 : R; ctx.lineTo(Math.cos(a) * rr2, Math.sin(a) * rr2); }
        ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
      }
      if (f.kind === 'blocked') { // ポンプが土で止まった: 土ぼこりと「土」の印
        ctx.globalAlpha = 1 - k; ctx.fillStyle = th.bands[0];
        for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; ctx.beginPath(); ctx.arc(X(f.x) + Math.cos(a) * S * (0.15 + k * 0.35), Y(f.y) + Math.sin(a) * S * (0.15 + k * 0.35), S * 0.07, 0, 7); ctx.fill(); }
        ctx.font = `900 ${Math.round(S * 0.42)}px system-ui, "Hiragino Sans", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = '#3a1e0c'; rr(ctx, X(f.x) - S * 0.27, Y(f.y) - S * 0.85 - S * 0.27, S * 0.54, S * 0.54, S * 0.12); ctx.fill();
        ctx.fillStyle = '#ffd9a0'; ctx.fillText('土', X(f.x), Y(f.y) - S * 0.85); ctx.globalAlpha = 1;
      }
      if (f.kind === 'dust') { ctx.fillStyle = th.bands[1]; ctx.globalAlpha = 1 - k; for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI; ctx.beginPath(); ctx.arc(X(f.x) + Math.cos(a) * S * (0.3 + k * 0.6), Y(f.y) - Math.sin(a) * S * k * 0.4, S * 0.09 * (1 - k * 0.5), 0, 7); ctx.fill(); } ctx.globalAlpha = 1; }
    }
    // 掘るときの粉じん
    if (hst.digging && !P.dead) {
      for (let n = spawnCount(0.6, fdt); n > 0 && sparks.length < 40; n--) sparks.push({ x: px + (Math.random() - 0.5) * S * 0.5, y: py + (Math.random() - 0.3) * S * 0.4, vx: (Math.random() - 0.5) * S * 2, vy: -Math.random() * S * 2, t: 0 });
    }
    for (const s of sparks) { s.t += fdt; s.x += s.vx * fdt; s.y += s.vy * fdt; s.vy += S * 6 * fdt; }
    for (let i = sparks.length - 1; i >= 0; i--) if (sparks[i].t > 0.45) sparks.splice(i, 1);
    ctx.fillStyle = th.bands[0];
    for (const s of sparks) { ctx.globalAlpha = 1 - s.t / 0.45; ctx.fillRect(s.x, s.y, S * 0.06, S * 0.06); }
    ctx.globalAlpha = 1;
    // 得点の表示
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const p of g.popups) {
      const PP = popupPose(p.t, 1.2), k = PP.rise;
      ctx.globalAlpha = PP.alpha;
      ctx.font = `800 ${Math.round(S * (p.big ? 0.62 : 0.44))}px ui-monospace, "Cascadia Mono", Consolas, monospace`;
      // 盤の端で文字が切れないよう、横位置を盤の内側に収める
      const half = ctx.measureText(p.text).width / 2 + S * 0.15;
      const px = Math.max(ox + half, Math.min(ox + boardRef.cols * S - half, X(p.x)));
      const py = Y(p.y) - S * (0.4 + k * 0.7); ctx.save(); ctx.translate(px, py + S * 0.2); ctx.scale(PP.sx, PP.sy); // 足元を支点につぶれ・伸び
      ctx.lineWidth = S * 0.1; ctx.strokeStyle = '#1a0d05'; ctx.strokeText(p.text, 0, -S * 0.2);
      ctx.fillStyle = p.hit > 1 ? `hsl(${(p.t * 600) % 360}, 95%, 65%)` : p.big ? '#ffe66b' : '#fff'; ctx.fillText(p.text, 0, -S * 0.2); ctx.restore();
    }
    ctx.globalAlpha = 1;
    // 開始前の待機（敵の目が点滅）＝ drawChaser 内。ステージ名
    sidePanels(g, t); bottomStrip(g, t);
    if (g.phase === 'ready') banner(b.name, `STAGE ${g.stageIndex + 1}`);
    if (g.phase === 'clear' && g.phaseT > 0.35 && !g.tut) clearBanner(g.phaseT - 0.35);
    // いそげ（敵が速い間は盤の縁が赤く脈打つ）／のこり 1 体
    if (g.hurry && g.phase === 'play') { ctx.strokeStyle = `rgba(255,80,50,${0.35 + 0.25 * Math.sin(t * 6)})`; ctx.lineWidth = S * 0.18; ctx.strokeRect(ox + S * 0.09, oy + S * 0.09, boardRef.cols * S - S * 0.18, skyH + boardRef.rows * S - S * 0.18); }
    if (g.phase === 'play' && g.playT != null) {
      const tags = []; if (g.hurry) tags.push(['いそげ！', '#ff6a4a']); if (g.lastOne) tags.push(['のこり 1 体！', '#ffd35a']);
      ctx.textAlign = 'right'; ctx.textBaseline = 'top'; ctx.font = `900 ${Math.round(S * 0.5)}px system-ui, "Hiragino Sans", "Noto Sans JP", sans-serif`;
      tags.forEach(([txt, col], i) => { const x = ox + boardRef.cols * S - S * 0.3, y = oy + S * (0.25 + i * 0.65); ctx.lineWidth = S * 0.1; ctx.strokeStyle = '#1a0d05'; ctx.strokeText(txt, x, y); ctx.fillStyle = col; ctx.fillText(txt, x, y); });
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  // 横長の画面で盤の左右に空きがあるとき: 左に地層の資料と目標、右に敵の図鑑（残り）と岩の数。
  // 画面の上の得点表示（DOM）と重ならないよう、上から 22% より下に置く
  function sidePanels(g, t) {
    const free = ox - S * 0.6; if (free < S * 3.2) return;
    const pw = Math.min(free, S * 6), py = Math.max(H * 0.22, oy + skyH);
    const goalLines = (g.board.goal || '').length ? Math.min(6, Math.ceil((g.board.goal || '').length * S * 0.34 / (pw - S * 0.7)) + 1) : 0;
    const perRow = Math.max(1, Math.floor((pw - S * 0.7) / (S * 1.05)));
    const phL = S * (0.35 + 0.45 + 0.8 + 4 * 0.58 + 0.3 + 0.5 + 0.35) + goalLines * S * 0.46;
    const phR = S * (0.35 + 0.45 + 0.9 + 0.3 + 0.55 + 0.4 + 0.5 + 0.35) + Math.ceil(g.enemies.length / perRow) * S * 1.1;
    const th = themeRef;
    const panel = (x, ph) => { ctx.fillStyle = 'rgba(14,9,7,0.72)'; rr(ctx, x, py, pw, ph, S * 0.4); ctx.fill(); ctx.strokeStyle = 'rgba(255,220,170,0.16)'; ctx.lineWidth = Math.max(1, S * 0.03); ctx.stroke(); };
    const txt = (str, x, y, size, col, weight = 700, align = 'left') => { ctx.fillStyle = col; ctx.font = `${weight} ${Math.round(size)}px system-ui, "Hiragino Sans", "Noto Sans JP", sans-serif`; ctx.textAlign = align; ctx.textBaseline = 'top'; ctx.fillText(str, x, y); };
    const wrap = (str, maxW, size) => { ctx.font = `600 ${Math.round(size)}px system-ui, "Hiragino Sans", "Noto Sans JP", sans-serif`; const out = []; let line = ''; for (const ch of str) { if (ctx.measureText(line + ch).width > maxW && !'、。！？）」'.includes(ch)) { out.push(line); line = ch; } else line += ch; } if (line) out.push(line); return out; };
    // 小さな横長の画面（スマホ横など）では、文字が 9px を切るので中身を絞った簡易版にする（12/8 画面の大きさの総当たりで発見）
    if (S / dpr < 28) {
      const big = Math.max(S * 0.5, 13 * dpr), small = Math.max(S * 0.32, 12 * dpr), cp = Math.max(S * 0.3, 8 * dpr);
      const lx2 = ox - S * 0.4 - pw, ph2 = cp * 2 + big * 1.3 + small * 1.5;
      const panel2 = (x, h) => { ctx.fillStyle = 'rgba(14,9,7,0.72)'; rr(ctx, x, py, pw, h, S * 0.4); ctx.fill(); };
      panel2(lx2, ph2); let yy = py + cp;
      txt(th.name, lx2 + cp, yy, big, '#ffffff', 900); yy += big * 1.3;
      th.bands.forEach((c, i) => { ctx.fillStyle = c; rr(ctx, lx2 + cp + i * (small * 1.4), yy, small * 1.2, small * 1.1, small * 0.2); ctx.fill(); });
      const rx2 = ox + boardRef.cols * S + S * 0.4, alive2 = g.enemies.filter((e) => e.alive).length;
      const ic = Math.min(S * 0.95, (pw - cp * 2) / Math.max(1, g.enemies.length) * 0.95, big * 2);
      panel2(rx2, cp * 2 + big * 1.3 + ic * 1.05); yy = py + cp;
      txt(`のこり ${alive2} / ${g.enemies.length}`, rx2 + cp, yy, big, alive2 === 1 ? '#ffd35a' : '#ffffff', 900); yy += big * 1.3;
      g.enemies.forEach((e, i) => {
        const cx = rx2 + cp + i * ic + ic / 2, cy = yy + ic / 2, st = { state: e.alive ? 'walk' : 'wait', anim: t + i, face: 'right', amt: 0, look: [0, 0], t: 0 };
        ctx.globalAlpha = e.alive ? 1 : 0.28; if (e.type === 'chaser') drawChaser(ctx, cx, cy, ic, st, t); else drawFire(ctx, cx, cy, ic, st, t); ctx.globalAlpha = 1;
      });
      return;
    }
    // 左: 地層の資料
    const lx = ox - S * 0.4 - pw; panel(lx, phL);
    const pad = S * 0.35; let y = py + pad;
    txt('STRATA', lx + pad, y, S * 0.28, '#ffc93c', 800); y += S * 0.45;
    txt(th.name, lx + pad, y, S * 0.5, '#ffffff', 900); y += S * 0.8;
    const names = ['表層', '中層', '深層', '最深部'];
    th.bands.forEach((c, i) => { ctx.fillStyle = c; rr(ctx, lx + pad, y, S * 0.7, S * 0.45, S * 0.1); ctx.fill(); txt(names[i], lx + pad + S * 0.9, y + S * 0.05, S * 0.32, '#e7dccf', 600); y += S * 0.58; });
    y += S * 0.3;
    if (g.board.goal) { txt('この面の目標', lx + pad, y, S * 0.3, '#ffc93c', 800); y += S * 0.5; }
    for (const line of wrap(g.board.goal || '', pw - pad * 2, S * 0.32).slice(0, 6)) { txt(line, lx + pad, y, S * 0.32, '#e7dccf', 600); y += S * 0.46; }
    // 右: 敵の図鑑（残り）
    const rx = ox + boardRef.cols * S + S * 0.4; panel(rx, phR);
    y = py + pad;
    txt('ENEMIES', rx + pad, y, S * 0.28, '#ffc93c', 800); y += S * 0.45;
    const alive = g.enemies.filter((e) => e.alive).length;
    txt(`のこり ${alive} / ${g.enemies.length}`, rx + pad, y, S * 0.48, alive === 1 ? '#ffd35a' : '#ffffff', 900); y += S * 0.9;
    const per = Math.max(1, Math.floor((pw - pad * 2) / (S * 1.05)));
    g.enemies.forEach((e, i) => {
      const cx = rx + pad + (i % per) * S * 1.05 + S * 0.5, cy = y + Math.floor(i / per) * S * 1.1 + S * 0.5;
      const st = { state: e.alive ? 'walk' : 'wait', anim: t + i, face: 'right', amt: 0, look: [0, 0], t: 0 };
      ctx.globalAlpha = e.alive ? 1 : 0.28;
      if (e.type === 'chaser') drawChaser(ctx, cx, cy, S * 0.95, st, t); else drawFire(ctx, cx, cy, S * 0.95, st, t);
      ctx.globalAlpha = 1;
      if (!e.alive) { ctx.strokeStyle = '#ff6a4a'; ctx.lineWidth = S * 0.08; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(cx - S * 0.3, cy - S * 0.3); ctx.lineTo(cx + S * 0.3, cy + S * 0.3); ctx.moveTo(cx + S * 0.3, cy - S * 0.3); ctx.lineTo(cx - S * 0.3, cy + S * 0.3); ctx.stroke(); }
    });
    y += Math.ceil(g.enemies.length / per) * S * 1.1 + S * 0.3;
    const rocksLeft = g.rocks.filter((r) => r.state === 'held').length;
    txt(`落とせる岩 ${rocksLeft}`, rx + pad, y, S * 0.34, '#e7dccf', 700); y += S * 0.55;
    txt('プクモ: 道をたどる・砂で土を抜ける', rx + pad, y, S * 0.26, '#b9a99a', 600); y += S * 0.4;
    txt('ボイラン: 溜めてから炎（土で止まる）', rx + pad, y, S * 0.26, '#b9a99a', 600);
  }
  // 縦長の画面の下の帯: 地層の名前と目標（左）、のこりの敵（右）
  function bottomStrip(g, t) {
    if (!stripH) return;
    const x0 = ox, w = boardRef.cols * S, y0 = oy + (boardRef.rows + 1.6) * S + S * 0.3, h = stripH - S * 0.3;
    ctx.fillStyle = 'rgba(14,9,7,0.72)'; rr(ctx, x0, y0, w, h, S * 0.4); ctx.fill();
    ctx.strokeStyle = 'rgba(255,220,170,0.16)'; ctx.lineWidth = Math.max(1, S * 0.03); ctx.stroke();
    const pad = S * 0.35, th = themeRef;
    const txt = (str, x, y, size, col, weight = 700, align = 'left') => { ctx.fillStyle = col; ctx.font = `${weight} ${Math.round(size)}px system-ui, "Hiragino Sans", "Noto Sans JP", sans-serif`; ctx.textAlign = align; ctx.textBaseline = 'top'; ctx.fillText(str, x, y); };
    let y = y0 + pad;
    th.bands.forEach((c, i) => { ctx.fillStyle = c; rr(ctx, x0 + pad + i * S * 0.42, y + S * 0.08, S * 0.36, S * 0.36, S * 0.08); ctx.fill(); });
    txt(th.name, x0 + pad + S * 1.85, y, S * 0.44, '#ffffff', 900);
    y += S * 0.68;
    // 目標は左半分に 2 行まで（行頭に句読点を置かない）
    const maxW = w * 0.56 - pad; ctx.font = `600 ${Math.round(S * 0.3)}px system-ui, "Hiragino Sans", "Noto Sans JP", sans-serif`;
    const lines = []; let line = ''; for (const ch of (g.board.goal || '')) { if (ctx.measureText(line + ch).width > maxW && !'、。！？）」'.includes(ch)) { lines.push(line); line = ch; } else line += ch; } if (line) lines.push(line);
    const maxL = Math.max(1, Math.floor((y0 + h - pad - y) / (S * 0.42)));
    lines.slice(0, maxL).forEach((l, i) => txt(i === maxL - 1 && lines.length > maxL ? l.slice(0, -1) + '…' : l, x0 + pad, y + i * S * 0.42, S * 0.3, '#e7dccf', 600));
    // 右: のこりの敵
    const rx = x0 + w * 0.6, alive = g.enemies.filter((e) => e.alive).length;
    txt(`のこり ${alive} / ${g.enemies.length}`, rx, y0 + pad, S * 0.42, alive === 1 ? '#ffd35a' : '#ffffff', 900);
    const per = Math.max(1, Math.floor((x0 + w - pad - rx) / (S * 0.82)));
    g.enemies.forEach((e, i) => {
      const cx = rx + (i % per) * S * 0.82 + S * 0.38, cy = y0 + pad + S * 1.05 + Math.floor(i / per) * S * 0.85;
      if (cy + S * 0.35 > y0 + h) return;
      ctx.globalAlpha = e.alive ? 1 : 0.28;
      const st = { state: e.alive ? 'walk' : 'wait', anim: t + i, face: 'right', amt: 0, look: [0, 0], t: 0 };
      if (e.type === 'chaser') drawChaser(ctx, cx, cy, S * 0.75, st, t); else drawFire(ctx, cx, cy, S * 0.75, st, t);
      ctx.globalAlpha = 1;
    });
  }
  function banner(main, sub) {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const cx = ox + boardRef.cols * S / 2, cy = oy + skyH + boardRef.rows * S * 0.42;
    ctx.fillStyle = 'rgba(8,6,12,0.72)'; rr(ctx, cx - S * 5, cy - S * 1.3, S * 10, S * 2.6, S * 0.5); ctx.fill();
    ctx.fillStyle = '#ffd35a'; ctx.font = `800 ${Math.round(S * 0.5)}px ui-monospace, Consolas, monospace`; ctx.fillText(sub, cx, cy - S * 0.55);
    ctx.fillStyle = '#fff'; ctx.font = `800 ${Math.round(S * 0.75)}px system-ui, "Hiragino Sans", "Noto Sans JP", sans-serif`; ctx.fillText(main, cx, cy + S * 0.35);
  }
  // クリア: 文字がはずんで現れ、星が回る
  function clearBanner(k) {
    const cx = ox + boardRef.cols * S / 2, cy = oy + skyH + boardRef.rows * S * 0.4;
    const pop = Math.min(1, k / 0.25); const sc = pop < 1 ? 0.6 + 0.55 * pop : 1 + 0.04 * Math.sin(k * 8);
    ctx.save(); ctx.translate(cx, cy); ctx.scale(sc, sc);
    ctx.fillStyle = 'rgba(8,6,12,0.7)'; rr(ctx, -S * 5.4, -S * 1.15, S * 10.8, S * 2.3, S * 0.6); ctx.fill();
    for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 + k * 2; ctx.fillStyle = i % 2 ? '#ffd35a' : '#7dffd0'; star(Math.cos(a) * S * 5, Math.sin(a) * S * 1.4, S * 0.22); }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `900 ${Math.round(S * 1.05)}px ui-monospace, "Cascadia Mono", Consolas, monospace`;
    ctx.lineWidth = S * 0.16; ctx.strokeStyle = '#5a2a10'; ctx.strokeText('STAGE CLEAR!', 0, 0);
    ctx.fillStyle = '#ffe66b'; ctx.fillText('STAGE CLEAR!', 0, 0);
    ctx.restore();
    // 帯の横で主人公がノズルを掲げて跳ねる（帯に隠れても喜びが見えるように）
    if (pop >= 1) { const hop = Math.abs(Math.sin(k * 7)) * S * 0.45;
      drawHero(ctx, cx - S * 6.25, cy + S * 0.35 - hop, S * SPR * 1.15, { face: 'right', moving: false, walk: 0, cheer: true, pumping: -1 }, k); }
  }
  function drawSkyDeco(th, t) {
    // 地表の小物: 遠くの丘・雲（地表を歩く敵や主人公の背景）
    const b = boardRef; const base = oy + skyH + S * 0.92;
    ctx.fillStyle = th.id === 'volcano' ? 'rgba(60,20,20,0.6)' : th.id === 'crystal' ? 'rgba(30,40,110,0.55)' : 'rgba(40,110,60,0.45)';
    ctx.beginPath(); ctx.moveTo(ox, base);
    for (let i = 0; i <= 28; i++) { const x = ox + i / 28 * b.cols * S; ctx.lineTo(x, base - S * (0.5 + 0.35 * Math.sin(i * 0.9) + 0.2 * Math.sin(i * 2.3))); }
    ctx.lineTo(ox + b.cols * S, base); ctx.fill();
    if (th.id === 'volcano') { ctx.fillStyle = '#ff9a4a'; ctx.globalAlpha = 0.25 + 0.1 * Math.sin(t * 2); ctx.beginPath(); ctx.arc(ox + b.cols * S * 0.8, base - S * 1.0, S * 0.5, 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < 3; i++) { const x = ox + ((i * 0.37 + t * 0.012) % 1) * b.cols * S, y = oy + S * (0.35 + i * 0.25); cloud(x, y, S * (0.35 + i * 0.08)); }
  }
  function cloud(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.arc(x + r, y + r * 0.2, r * 0.8, 0, 7); ctx.arc(x - r, y + r * 0.25, r * 0.7, 0, 7); ctx.fill(); }
  function warnMark(x, y, r) {
    ctx.fillStyle = '#ffd35a'; ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y + r * 0.8); ctx.lineTo(x - r, y + r * 0.8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#2a1500'; ctx.font = `900 ${Math.round(r * 1.2)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', x, y + r * 0.2);
  }
  function hose(x1, y1, x2, y2, attached, t, cool) {
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#2a2a33'; ctx.lineWidth = S * 0.16; line(x1, y1, x2, y2);
    ctx.strokeStyle = attached ? '#ff6b4a' : '#e8e2d0'; ctx.lineWidth = S * 0.09; line(x1, y1, x2, y2);
    if (attached) { // 送気の玉がホースを流れる
      const k = 1 - Math.max(0, cool) / RULES.pumpInterval;
      ctx.fillStyle = '#fff3c4';
      ctx.beginPath(); ctx.arc(x1 + (x2 - x1) * k, y1 + (y2 - y1) * k, S * 0.11, 0, 7); ctx.fill();
    }
    // 先端（ノズル）
    ctx.fillStyle = '#c9ced8'; ctx.beginPath(); ctx.arc(x2, y2, S * 0.12, 0, 7); ctx.fill();
  }
  function line(a, b2, c, d) { ctx.beginPath(); ctx.moveTo(a, b2); ctx.lineTo(c, d); ctx.stroke(); }
  function burst(x, y, S, k, type) {
    const col = type === 'fire' ? '#ffb347' : '#7dffd0';
    const body = type === 'fire' ? '#ff7a3a' : '#5fe0b5';
    // 白い光の輪
    ctx.globalAlpha = Math.max(0, 1 - k * 2.2); ctx.strokeStyle = '#fff'; ctx.lineWidth = S * 0.14 * (1 - k);
    ctx.beginPath(); ctx.arc(x, y, S * (0.4 + k * 1.6), 0, 7); ctx.stroke();
    // 体のかけら（放物線を描いて飛ぶ）
    ctx.globalAlpha = 1 - k;
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * 6.283 + 0.7; const v = S * (1.6 + (i % 3) * 0.5);
      const fx = x + Math.cos(a) * v * k, fy = y + Math.sin(a) * v * k + S * 2.2 * k * k;
      ctx.fillStyle = i % 3 ? body : '#ffffff';
      ctx.beginPath(); ctx.ellipse(fx, fy, S * 0.14 * (1 - k * 0.5), S * 0.09 * (1 - k * 0.5), a + k * 6, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1 - k;
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * 6.283 + 0.3; const d = S * (0.3 + k * 1.1);
      ctx.fillStyle = i % 2 ? col : '#fff';
      star(x + Math.cos(a) * d, y + Math.sin(a) * d, S * 0.13 * (1 - k * 0.6));
    }
    ctx.fillStyle = '#fff'; ctx.font = `900 ${Math.round(S * 0.55)}px system-ui, "Hiragino Sans", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (k < 0.6) { const s = 1 + Math.min(1, k * 8) * 0.35; ctx.save(); ctx.translate(x, y - S * 0.15); ctx.scale(s, s); ctx.lineWidth = S * 0.09; ctx.strokeStyle = '#1a0d05'; ctx.strokeText('ポン！', 0, 0); ctx.fillText('ポン！', 0, 0); ctx.restore(); }
    ctx.globalAlpha = 1;
  }
  function star(x, y, r) { ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283 - 1.57; const rr2 = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2); } ctx.closePath(); ctx.fill(); }

  return { draw, layout, get cell() { return S; }, get hasStrip() { return stripH > 0; }, stripRect: () => stripH > 0 && boardRef ? { x: ox / dpr, y: (oy + (boardRef.rows + 1.6) * S + S * 0.3) / dpr, w: boardRef.cols * S / dpr, h: (stripH - S * 0.3) / dpr } : null, boardRect: () => ({ x: ox / dpr, y: oy / dpr, w: (boardRef ? boardRef.cols * S : 0) / dpr, h: (boardRef ? (boardRef.rows + 1.6) * S : 0) / dpr }) };
}

export function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
export function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const f = (v) => Math.max(0, Math.min(255, Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k))));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
export { PAL };

// 真上の岩が揺れ始めた／落ちてくる敵の「怖がり度」0〜1（見上げて汗をかき、震える。12/9: 頭上の岩に誰も反応していなかった）
// 破裂の白い光を敵の形で描く（別のキャンバスに敵を描き、その上だけを白で塗る → 本体に重ねる・少し大きくして淡い縁）
const FLASH = { c: null };
export function popFlash(ctx, x, y, size, st, t, a, draw) {
  if (a <= 0.01 || typeof document === 'undefined') return;
  const n = Math.ceil(size * 3.2), c = FLASH.c || (FLASH.c = document.createElement('canvas'));
  if (c.width < n || c.height < n) { c.width = n; c.height = n; }
  const k = c.getContext('2d'); k.setTransform(1, 0, 0, 1, 0, 0); k.globalCompositeOperation = 'source-over'; k.globalAlpha = 1; k.clearRect(0, 0, c.width, c.height);
  draw(k, n / 2, n / 2, size, st, t);
  k.globalCompositeOperation = 'source-atop'; k.fillStyle = '#ffffff'; k.fillRect(0, 0, n, n); k.globalCompositeOperation = 'source-over';
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.3 * a; const g = 1.14; ctx.drawImage(c, 0, 0, n, n, x - n * g / 2, y - n * g / 2, n * g, n * g); ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 0.8 * a; ctx.drawImage(c, 0, 0, n, n, x - n / 2, y - n / 2, n, n); ctx.restore();
}
export function rockFright2d(g, e) {
  if (!e.alive || e.state === 'ghost' || e.state === 'ghostWarn' || e.state === 'pop' || e.state === 'crushed') return 0;
  let f = 0;
  for (const rk of g.rocks) {
    if (rk.state !== 'loose' && rk.state !== 'fall') continue;
    const dy = e.y - rk.y;
    if (Math.abs(e.x - rk.c) < 0.8 && dy > 0.2 && dy < 5) f = Math.max(f, rk.state === 'fall' ? 1 : Math.min(1, rk.t * 4));
  }
  return f;
}

