// 月影の魔城 — HUD・メニュー・字幕の描画（Canvas 2D。2D 版は画面の上に重ね、3D/VR 版は板に貼る）
// すべて実際の画素数で描くので、4K でも文字がにじまない。座標の基準は 1920×1080（s 倍して描く）。
import { CREDIT, REFERENCE, TITLE } from './app.js';
import { WEAPONS, BOSSES, DIFFICULTY } from './config.js';
import { BOSS_TELL } from './anim.js';
import { T as TL, getStages } from './stages.js';
import { ACTIONS, keyLabel, padLabel, padStyle } from './input.js';

const FONT = '"Hiragino Mincho ProN","Yu Mincho","Noto Serif JP","Noto Serif CJK JP",serif';
const SANS = '"Hiragino Sans","Yu Gothic UI","Meiryo","Noto Sans JP","Noto Sans CJK JP",system-ui,sans-serif';
export const TITLE_MIN_CSS = 10, ZUKAN_MIN_CSS = 10, HINT_MIN_CSS = 10, PAD_MIN_CSS = 10, HOWTO_K = 1.7, HOWTO_KMAX = 2.6, HOWTO_KP = 2.45, HOWTO_PT = 1.4, MAP_MIN_CSS = 10, MENU_MIN_CSS = 13, MENU_SCREENS = { settings: 1, paused: 1, gameover: 1 };
export const HUD_MIN_CSS = 10, HUD_HALF = 470, HUD_ROW = 600; // HUD_ROW: 縦持ちで 1 段目に並べる左右の枠の幅（s の単位） // HUD の見出しの最小（CSS px）と、中央から右端までに要る幅（s の単位: 中央の枠の半分 150＋すき間 20＋右の枠 266＋余白 34）
const C = { ink: '#f2ead8', dim: '#b9b2a2', gold: '#f3c86a', red: '#ff6a4d', blue: '#8fc8ff', panel: 'rgba(10,12,24,0.86)', line: 'rgba(243,200,106,0.55)' };

export class UI {
  constructor() { this.hits = []; this.hover = -1; }
  // rect: { x, y, w, h } 描く範囲（デバイス画素）。safe: { l, r, t, b } セーフエリア（デバイス画素）
  // 被弾の閃き: 最初の 2〜3 フレームは画面全体を白く、そのあと赤い縁が引いていく（k: 1→0、0.28 秒）
  hurtFlash(ctx, k, rect) {
    ctx.save();
    if (k > 0.8) { ctx.fillStyle = `rgba(255,250,240,${(k - 0.8) / 0.2 * 0.55})`; ctx.fillRect(0, 0, rect.w, rect.h); }
    const r = Math.max(rect.w, rect.h) * 0.75, gr = ctx.createRadialGradient(rect.w / 2, rect.h / 2, r * 0.45, rect.w / 2, rect.h / 2, r);
    gr.addColorStop(0, 'rgba(255,40,30,0)'); gr.addColorStop(1, `rgba(255,40,30,${0.55 * Math.min(1, k * 1.3)})`);
    ctx.fillStyle = gr; ctx.fillRect(0, 0, rect.w, rect.h);
    ctx.restore();
  }
  draw(ctx, app, rect, opt = {}) {
    const portrait = rect.h > rect.w * 1.15, s = portrait ? Math.min(rect.w / 1080, rect.h / 1920) : Math.min(rect.w / 1920, rect.h / 1080); // 縦長の画面は 1080×1920 を基準に（横基準だと文字が小さすぎる）
    this.portrait = portrait; this.s = s; this.rect = rect; this.hits = []; this.hudBot = 0;
    this.minText = opt.minText || 0; // VR: 板の上の文字の最小の高さ（画素）。3D 版が目からの距離で決める（見かけ 0.85° 以上）
    ctx.save();
    ctx.translate(rect.x, rect.y);
    ctx.textBaseline = 'middle';
    const g = app.g;
    if (g && (app.screen === 'play' || app.screen === 'paused' || app.screen === 'gameover' || app.screen === 'settings' && g)) this.hud(ctx, app, rect, this.hudScale(rect, s, opt), opt);
    if (g && app.screen === 'play') this.banners(ctx, app, rect, s, opt);
    if (g && app.flash > 0) this.hurtFlash(ctx, app.flash, rect);
    if (app.screen === 'title') this.title(ctx, app, rect, s, opt);
    if (app.screen === 'ending') this.ending(ctx, app, rect, s);
    if (app.screen === 'zukan') this.withMin(ZUKAN_MIN_CSS * (opt.cssPx || 0), () => this.zukan(ctx, app, rect, s)); // スマホでは図鑑の文字を 10 CSS px 以上に（分類・見つけた数が 6.5px だった）
    // ポーズ・ゲームオーバーの暗幕はふわっとかかる
    if (app.g && (app.screen === 'paused' || app.screen === 'gameover')) { this.dim = Math.min(1, (this.dim || 0) + 0.12); ctx.fillStyle = `rgba(0,0,8,${0.45 * this.dim})`; ctx.fillRect(0, 0, rect.w, rect.h); } else this.dim = 0;
    const ms = this.menuScale(app, rect, s, opt);
    this.menuPw = app.menu && app.menu.id === 'pause' ? Math.min(rect.w - 40 * ms, 760 * ms) : Math.min(rect.w - 40 * ms, 1240 * ms); // ポーズの項目は短いので枠を細く（大きくした文字でも縦長の塔の地図を左の余白に置ける）
    this.menuBig = ms > s * 1.05; // 大きくしたときは枠の下の案内の行も 1.3 倍（スマホで 8 → 11 CSS px）
    if (app.g && app.screen === 'paused' && app.menu && app.menu.id === 'pause') { const hT = (app.menu.items.length * 64 + 110) * ms, top = Math.max(30 * ms, (rect.h - 40 * ms) / 2 - hT / 2); this.withMin(MAP_MIN_CSS * (opt.cssPx || 0), () => this.stageMap(ctx, app.g, rect.w, rect.h, s, this.dim, { pause: true, top, bot: top + hT + 40 * ms, half: this.menuPw / 2 })); } // ポーズ中は今の面の地図と現在地（ポーズから開いた設定などの長い一覧では出さない: 枠と案内の行に重なっていた）
    if (app.menu && app.screen !== 'play') this.menu(ctx, app, rect, ms, opt);
    if (app.toast) this.toast(ctx, app, rect, this.hudScale(rect, s, opt));
    if (app.debug && opt.debugText) { ctx.font = `${14 * s}px ui-monospace,monospace`; ctx.fillStyle = '#9f9'; ctx.textAlign = 'left'; opt.debugText.split('\n').forEach((l, i) => ctx.fillText(l, 20 * s, rect.h - (120 - i * 20) * s)); }
    ctx.restore();
  }
  // HUD の大きさ: 画面の高さ基準の s のままだとスマホの横画面（高さ 320〜390px）で文字が 6〜8 CSS px になるので、
  // いちばん小さい見出し（HI、20）が HUD_MIN_CSS（CSS px）になるまで HUD だけ大きくする。左右の枠と中央の枠が重ならない幅（HUD_HALF）で頭打ち。
  // opt.cssPx（キャンバスの画素 / CSS px）を渡さない描き方（VR の板）は今までどおり s
  hudScale(rect, s, opt) {
    if (!opt.cssPx) return s;
    const want = HUD_MIN_CSS * opt.cssPx / 20, fit = this.portrait ? (rect.w - (opt.reserveRight || 0) - (opt.safe ? opt.safe.r + opt.safe.l : 0)) / HUD_ROW : (rect.w / 2 - (opt.reserveRight || 0) - (opt.safe ? opt.safe.r : 0)) / HUD_HALF; // 縦持ちは中央の枠を 2 段目へ下ろすので、左右の枠だけが 1 段目に収まればよい
    return Math.max(s, Math.min(want, fit));
  }
  // 一覧のメニュー（設定・ポーズ・ゲームオーバー）の大きさ: スマホでは項目の文字（30）が MENU_MIN_CSS（CSS px）になるまで大きくする。
  // 収まらない分は既存の ▲▼ の送りで見せる。幅は 900（s の単位）が入るところで頭打ち。図のある画面・タイトル・図鑑は今までどおり
  menuScale(app, rect, s, opt) {
    const m = app.menu;
    if (!opt.cssPx || !m || !MENU_SCREENS[app.screen] || m.items.some((it) => it.art && it.art !== 'keymap' && it.art !== 'padmap')) return s; // 割り当ての図は一覧と同じ倍率で大きくする（入りきらない分は ▲▼ の送り）
    return Math.max(s, Math.min(MENU_MIN_CSS * opt.cssPx / 30, rect.w / 900));
  }
  // 地図の数字・凡例・「いまここ」は画面の高さ基準だとスマホで 4〜6 CSS px になるので、描く間だけ文字の最小を MAP_MIN_CSS（CSS px）に上げる（丸の大きさも fs で文字に合う）
  withMin(px, fn) { const m = this.minText; this.minText = Math.max(m || 0, px); try { fn(); } finally { this.minText = m; } }
  fs(px) { return Math.max(px, this.minText || 0); } // 文字の大きさ（VR の最小に合わせる）
  text(ctx, str, x, y, size, color = C.ink, align = 'left', font = SANS, weight = 600, shadow = true) {
    size = this.fs(size);
    ctx.font = `${weight} ${size}px ${font}`; ctx.textAlign = align;
    if (shadow) { ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.fillText(str, x + size * 0.06, y + size * 0.07); }
    ctx.fillStyle = color; ctx.fillText(str, x, y);
  }
  // ゴシック調の飾り枠（半透明の地・金の細線・角の菱形）
  panel(ctx, x, y, w, h, s) {
    ctx.save();
    roundRect(ctx, x, y, w, h, 10 * s);
    const gr = ctx.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, 'rgba(12,12,30,0.72)'); gr.addColorStop(1, 'rgba(4,4,14,0.6)'); ctx.fillStyle = gr; ctx.fill();
    ctx.strokeStyle = 'rgba(243,200,106,0.55)'; ctx.lineWidth = 1.5 * s; ctx.stroke();
    roundRect(ctx, x + 4 * s, y + 4 * s, w - 8 * s, h - 8 * s, 7 * s); ctx.strokeStyle = 'rgba(243,200,106,0.18)'; ctx.lineWidth = 1 * s; ctx.stroke();
    ctx.fillStyle = '#f3c86a';
    for (const [cx, cy] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) { ctx.beginPath(); ctx.moveTo(cx, cy - 6 * s); ctx.lineTo(cx + 6 * s, cy); ctx.lineTo(cx, cy + 6 * s); ctx.lineTo(cx - 6 * s, cy); ctx.closePath(); ctx.fill(); }
    ctx.restore();
  }
  hud(ctx, app, rect, s, opt) {
    const g = app.g, p = g.player, pad = (opt.safe ? opt.safe.l : 0) + 34 * s, top = (opt.safe ? opt.safe.t : 0) + 40 * s;
    const W = rect.w;
    // 上の帯（読みやすさのための薄い影）
    const two = !!this.portrait, cy = two ? top + 92 * s : top; // 縦持ちは 2 段: 1 段目に得点と残機・鎧・武器、2 段目の中央にステージと時間
    const grd = ctx.createLinearGradient(0, 0, 0, (two ? 210 : 120) * s); grd.addColorStop(0, 'rgba(0,0,8,0.45)'); grd.addColorStop(1, 'rgba(0,0,8,0)');
    ctx.fillStyle = grd; ctx.fillRect(0, 0, W, (two ? 210 : 120) * s);
    // 得点は数え上がる（大きく増えたときも 0.5 秒ほどで追いつく）
    if (this.dsG !== g) { this.dsG = g; this.ds = g.score; }
    this.ds += (g.score - this.ds) * 0.18; if (Math.abs(g.score - this.ds) < 1) this.ds = g.score;
    const shown = Math.round(this.ds), rising = shown !== g.score;
    this.panel(ctx, pad - 16 * s, top - 26 * s, 270 * s, 82 * s, s);
    const rr = rect.w - (opt.safe ? opt.safe.r : 0) - 34 * s - (opt.reserveRight || 0);
    this.panel(ctx, rr - 250 * s, top - 26 * s, 266 * s, 82 * s, s);
    this.panel(ctx, W / 2 - 150 * s, cy - 30 * s, 300 * s, 86 * s, s); this.hudBot = cy + 56 * s;
    ctx.font = `600 ${this.fs(22 * s)}px ${SANS}`; const nx = pad + Math.max(92 * s, ctx.measureText('SCORE').width + 10 * s); // VR で文字を大きくしても数字と重ならない
    this.text(ctx, 'SCORE', pad, top, 22 * s, C.dim); this.text(ctx, String(shown).padStart(7, '0'), nx, top, 34 * s, rising ? '#fff3c0' : C.ink, 'left', 'ui-monospace,Consolas,monospace', 700);
    this.text(ctx, 'HI', pad, top + 38 * s, 20 * s, C.dim); this.text(ctx, String(Math.max(g.hi, g.score)).padStart(7, '0'), nx, top + 38 * s, 26 * s, C.gold, 'left', 'ui-monospace,Consolas,monospace', 700);
    // 中央: ステージと時間
    const tm = Math.max(0, Math.ceil(g.time)), mm = Math.floor(tm / 60), ss = String(tm % 60).padStart(2, '0');
    const warn = tm <= 30 && g.mode === 'play' && (app.t * 2) % 1 < 0.5;
    this.text(ctx, `STAGE ${g.stageIndex + 1}${g.loop > 1 ? '・2周目' : ''}　${g.def.name}`, W / 2, cy - 4 * s, 22 * s, C.dim, 'center');
    this.text(ctx, `TIME ${mm}:${ss}`, W / 2, cy + 32 * s, 36 * s, warn ? C.red : C.ink, 'center', 'ui-monospace,Consolas,monospace', 700);
    // 右: 残機・鎧・武器
    const rx = W - (opt.safe ? opt.safe.r : 0) - 34 * s - (opt.reserveRight || 0);
    for (let i = 0; i < g.lives; i++) this.helm(ctx, rx - i * 34 * s - 14 * s, top - 2 * s, 13 * s, true);
    this.text(ctx, `×${g.lives}`, rx - g.lives * 34 * s - 6 * s, top, 22 * s, C.dim, 'right');
    // 鎧
    const ax = rx - 160 * s, ay = top + 40 * s;
    this.armorIcon(ctx, ax, ay, 15 * s, p.armor, p.armorT);
    this.text(ctx, p.armor ? '鎧' : '鎧なし', ax + 24 * s, ay, 22 * s, p.armor ? C.blue : C.red);
    this.weaponIcon(ctx, rx - 18 * s, ay, 18 * s, g.weapon);
    this.text(ctx, WEAPONS[g.weapon].name, rx - 46 * s, ay, 22 * s, C.gold, 'right');
    // ボス
    if (g.boss && (g.bossState === 'fight' || g.bossState === 'intro')) {
      const b = g.boss, bw = 720 * s, bx = W / 2 - bw / 2, by = rect.h - 64 * s - (opt.safe ? opt.safe.b : 0) - (opt.reserveBottom || 0);
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(bx - 6 * s, by - 34 * s, bw + 12 * s, 58 * s);
      this.text(ctx, BOSSES[b.type].name, bx, by - 16 * s, 22 * s, C.ink);
      const k = Math.max(0, b.hp / b.max);
      ctx.fillStyle = '#2a0c10'; ctx.fillRect(bx, by, bw, 14 * s);
      // 減った分は白い帯がゆっくり追いかけて縮む
      if (this.lagB !== b) { this.lagB = b; this.lag = k; } this.lag = Math.max(k, this.lag - 0.006);
      ctx.fillStyle = 'rgba(255,240,220,0.85)'; ctx.fillRect(bx, by, bw * this.lag, 14 * s);
      const hg = ctx.createLinearGradient(bx, 0, bx + bw, 0); hg.addColorStop(0, '#ff5a3c'); hg.addColorStop(1, '#ffb347');
      ctx.fillStyle = hg; ctx.fillRect(bx, by, bw * k, 14 * s);
      ctx.strokeStyle = C.line; ctx.lineWidth = 2 * s; ctx.strokeRect(bx, by, bw, 14 * s);
      // 両端の飾り（角と菱形）
      ctx.fillStyle = '#f3c86a';
      for (const [ex, d] of [[bx, -1], [bx + bw, 1]]) { ctx.beginPath(); ctx.moveTo(ex, by - 6 * s); ctx.lineTo(ex + d * 16 * s, by + 7 * s); ctx.lineTo(ex, by + 20 * s); ctx.lineTo(ex + d * 5 * s, by + 7 * s); ctx.closePath(); ctx.fill(); }
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(bx, by + 1 * s, bw * k, 3 * s);
      const weak = ['stun', 'landed', 'onLand', 'perch', 'recover', 'tired'].includes(b.st);
      if (weak) this.text(ctx, '隙あり', bx + bw, by - 16 * s, 22 * s, C.gold, 'right');
    }
  }
  helm(ctx, x, y, r, on) {
    ctx.save(); ctx.translate(x, y);
    const gr = ctx.createLinearGradient(-r, -r, r, r); gr.addColorStop(0, '#e8f2ff'); gr.addColorStop(1, '#5d7590');
    ctx.fillStyle = on ? gr : '#444';
    ctx.beginPath(); ctx.moveTo(-r, r * 0.8); ctx.quadraticCurveTo(-r * 1.05, -r, 0, -r); ctx.quadraticCurveTo(r * 1.05, -r, r, r * 0.8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#10141c'; ctx.fillRect(-r * 0.7, -r * 0.05, r * 1.4, r * 0.22);
    ctx.fillStyle = '#d23a2a'; ctx.beginPath(); ctx.ellipse(0, -r * 1.05, r * 0.25, r * 0.5, 0, 0, 7); ctx.fill();
    ctx.restore();
  }
  armorIcon(ctx, x, y, r, on, t) {
    ctx.save(); ctx.translate(x, y);
    const k = on && t < 0 ? 1 + Math.sin(-t * 30) * 0.15 : 1; ctx.scale(k, k);
    ctx.fillStyle = on ? '#a9c4e6' : '#5a2a2a';
    ctx.beginPath(); ctx.moveTo(-r, -r * 0.7); ctx.lineTo(r, -r * 0.7); ctx.lineTo(r * 0.8, r * 0.4); ctx.quadraticCurveTo(0, r * 1.2, -r * 0.8, r * 0.4); ctx.closePath(); ctx.fill();
    if (!on) { ctx.strokeStyle = '#ff6a4d'; ctx.lineWidth = r * 0.18; ctx.beginPath(); ctx.moveTo(-r * 0.4, -r * 0.6); ctx.lineTo(0.1 * r, 0); ctx.lineTo(-r * 0.2, r * 0.6); ctx.stroke(); }
    ctx.restore();
  }
  weaponIcon(ctx, x, y, r, w) {
    ctx.save(); ctx.translate(x, y); ctx.lineCap = 'round';
    if (w === 'lance') { ctx.strokeStyle = '#d7e3ef'; ctx.lineWidth = r * 0.18; ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(r * 0.6, 0); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(r * 1.1, 0); ctx.lineTo(r * 0.5, -r * 0.3); ctx.lineTo(r * 0.5, r * 0.3); ctx.fill(); }
    if (w === 'dagger') { ctx.fillStyle = '#e8eef5'; ctx.beginPath(); ctx.moveTo(r, 0); ctx.lineTo(-r * 0.1, -r * 0.25); ctx.lineTo(-r * 0.1, r * 0.25); ctx.fill(); ctx.fillStyle = '#c49a3a'; ctx.fillRect(-r * 0.25, -r * 0.4, r * 0.15, r * 0.8); ctx.fillRect(-r * 0.8, -r * 0.1, r * 0.6, r * 0.2); }
    if (w === 'axe') { ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = r * 0.2; ctx.beginPath(); ctx.moveTo(-r * 0.2, r); ctx.lineTo(r * 0.1, -r * 0.9); ctx.stroke(); ctx.fillStyle = '#cfd8e2'; ctx.beginPath(); ctx.moveTo(0, -r * 0.8); ctx.quadraticCurveTo(r * 1.1, -r * 0.6, r * 0.9, r * 0.1); ctx.lineTo(0, -r * 0.2); ctx.fill(); }
    if (w === 'torch') { ctx.fillStyle = '#6b4320'; ctx.fillRect(-r * 0.12, -r * 0.1, r * 0.24, r * 1.1); const gr = ctx.createRadialGradient(0, -r * 0.4, 0, 0, -r * 0.4, r * 0.8); gr.addColorStop(0, '#fff3b0'); gr.addColorStop(0.5, '#ff8a2a'); gr.addColorStop(1, 'rgba(255,60,20,0)'); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, -r * 0.4, r * 0.8, 0, 7); ctx.fill(); }
    ctx.restore();
  }
  banners(ctx, app, rect, s, opt = {}) {
    const g = app.g, W = rect.w, H = rect.h;
    if (app.notice && app.notice.t > 0) {
      const n = app.notice, a = Math.min(1, n.t * 3, (2.2 - n.t) * 5);
      ctx.save(); ctx.globalAlpha = Math.max(0, a); ctx.translate(0, -(1 - Math.max(0, Math.min(1, (2.2 - n.t) * 5))) * 30 * s); // 上から降りてくる
      ctx.font = `700 ${30 * s}px ${FONT}`; const w = ctx.measureText(n.msg).width + 90 * s, y = 150 * s;
      this.panel(ctx, W / 2 - w / 2, y - 26 * s, w, 52 * s, s);
      this.text(ctx, n.msg, W / 2, y, 30 * s, n.col || C.gold, 'center', FONT, 700);
      ctx.restore();
    }
    const card = (l1, l2, a = 1) => {
      ctx.save(); ctx.globalAlpha = a; ctx.translate((1 - Math.min(1, a)) * W * 0.08, 0); // 横から滑り込む
      ctx.fillStyle = 'rgba(4,6,16,0.72)'; ctx.fillRect(0, H / 2 - 90 * s, W, 180 * s);
      ctx.strokeStyle = C.line; ctx.lineWidth = 2 * s; ctx.beginPath(); ctx.moveTo(0, H / 2 - 90 * s); ctx.lineTo(W, H / 2 - 90 * s); ctx.moveTo(0, H / 2 + 90 * s); ctx.lineTo(W, H / 2 + 90 * s); ctx.stroke();
      this.text(ctx, l1, W / 2, H / 2 - 28 * s, 34 * s, C.gold, 'center', FONT, 700);
      this.text(ctx, l2, W / 2, H / 2 + 30 * s, 56 * s, C.ink, 'center', FONT, 700);
      ctx.restore();
    };
    if (g.mode === 'ready') { const a = Math.min(1, g.modeT * 3); card(`STAGE ${g.stageIndex + 1}${g.loop > 1 ? '（2周目）' : ''}`, g.cp >= 0 ? `${g.def.name}　—　中間地点から` : g.def.name, a); this.withMin(MAP_MIN_CSS * (opt.cssPx || 0), () => this.stageMap(ctx, g, W, H, s, a)); }
    if (g.mode === 'bossIntro') card('— 守護者 —', BOSSES[g.boss.type].name, Math.min(1, (1.8 - g.modeT) * 3, g.modeT * 3));
    if (g.mode === 'clear') {
      const t = g.tally;
      card('STAGE CLEAR', `残り時間 ${t.time} 秒 × 10 ＝ ${t.bonus} 点`);
      const st0 = g.stageStats || g.stats, items = [['倒した魔物', `${g.stats.kills - st0.kills} 体`], ['見つけた宝', `${g.stats.treasures - st0.treasures} 個`], ['やられた回数', `${g.stats.deaths - st0.deaths} 回`]];
      const a2 = Math.max(0, Math.min(1, (-g.modeT - 0.4) * 3)); // modeT は減っていく（結果画面では負の経過） ctx.save(); ctx.globalAlpha = a2;
      items.forEach(([k, v], i) => { const x = W / 2 + (i - 1) * 300 * s, y = H / 2 + 130 * s; this.panel(ctx, x - 130 * s, y - 34 * s, 260 * s, 68 * s, s); this.text(ctx, k, x, y - 12 * s, 20 * s, C.dim, 'center', SANS, 600); this.text(ctx, v, x, y + 16 * s, 28 * s, i === 2 && v === '0 回' ? C.gold : C.ink, 'center', FONT, 700); });
      ctx.restore();
    }
    if (g.mode === 'dying' && g.player.cause === 'time') card('', '時間切れ');
  }
  title(ctx, app, rect, s, opt) {
    const W = rect.w, H = rect.h, m = (px) => (opt.cssPx ? Math.max(px, Math.min(TITLE_MIN_CSS * opt.cssPx, px * 1.8)) : px); // スマホでは題の下の文字を 10 CSS px まで（項目 8.9・参考作品 7.1・案内 5.9px だった）
    const y0 = H * 0.2;
    ctx.save();
    ctx.shadowColor = 'rgba(150,190,255,0.55)'; ctx.shadowBlur = 40 * s;
    const gr = ctx.createLinearGradient(0, y0 - 80 * s, 0, y0 + 80 * s); gr.addColorStop(0, '#f6f0ff'); gr.addColorStop(0.55, '#b9c9ef'); gr.addColorStop(1, '#6f7fb0');
    ctx.font = `700 ${150 * s}px ${FONT}`; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    // 彫り込んだ金属の題字: 暗い彫り → 鋼のグラデーション → 上の縁の光 → 下の金の飾り線
    ctx.strokeStyle = '#05060f'; ctx.lineWidth = 14 * s; ctx.strokeText(TITLE, W / 2, y0 + 4 * s);
    ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(243,200,106,0.7)'; ctx.lineWidth = 4 * s; ctx.strokeText(TITLE, W / 2, y0);
    ctx.fillStyle = gr; ctx.fillText(TITLE, W / 2, y0);
    ctx.save(); ctx.beginPath(); ctx.rect(0, y0 - 80 * s, W, 50 * s); ctx.clip(); ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillText(TITLE, W / 2, y0); ctx.restore();
    ctx.restore();
    const lw = 560 * s, ly = y0 + 70 * s;
    const lg = ctx.createLinearGradient(W / 2 - lw / 2, 0, W / 2 + lw / 2, 0); lg.addColorStop(0, 'rgba(243,200,106,0)'); lg.addColorStop(0.5, 'rgba(243,200,106,0.9)'); lg.addColorStop(1, 'rgba(243,200,106,0)');
    ctx.fillStyle = lg; ctx.fillRect(W / 2 - lw / 2, ly, lw, 2 * s);
    ctx.fillStyle = '#f3c86a'; ctx.beginPath(); ctx.moveTo(W / 2, ly - 8 * s); ctx.lineTo(W / 2 + 8 * s, ly + 1 * s); ctx.lineTo(W / 2, ly + 10 * s); ctx.lineTo(W / 2 - 8 * s, ly + 1 * s); ctx.closePath(); ctx.fill();
    { // 副題とハイスコアの下にだけ薄い夜の帯（縦長の画面では月に重なり、文字と背景の明るさの比が 1.7 まで落ちていた）
      const bw = 640 * s, by = y0 + 80 * s, bh = 104 * s, bg = ctx.createLinearGradient(W / 2 - bw / 2, 0, W / 2 + bw / 2, 0);
      bg.addColorStop(0, 'rgba(6,8,20,0)'); bg.addColorStop(0.18, 'rgba(6,8,20,0.62)'); bg.addColorStop(0.82, 'rgba(6,8,20,0.62)'); bg.addColorStop(1, 'rgba(6,8,20,0)');
      ctx.fillStyle = bg; ctx.fillRect(W / 2 - bw / 2, by, bw, bh);
    }
    this.text(ctx, app.variant === '2d' ? '2D 版　横スクロール・アクション' : '3D / VR 版　ジオラマ・アクション', W / 2, y0 + 108 * s, m(30 * s), C.gold, 'center', FONT, 600);
    // 制作注記（開始前に見える位置。小さすぎず、操作ボタンに重ならない）
    const fy = H - 92 * s - (opt.reserveBottom || 0);
    ctx.fillStyle = 'rgba(4,6,14,0.7)'; ctx.fillRect(W / 2 - 700 * s, fy - 34 * s, 1400 * s, 92 * s);
    this.text(ctx, CREDIT, W / 2, fy - 6 * s, m(30 * s), C.ink, 'center');
    this.text(ctx, REFERENCE, W / 2, fy + 32 * s, m(24 * s), C.dim, 'center');
    const hi = app.save.hi[app.diff];
    this.text(ctx, `HI SCORE ${String(hi).padStart(7, '0')}（${DIFFICULTY[app.diff].label}）`, W / 2, y0 + 160 * s, m(26 * s), C.dim, 'center', 'ui-monospace,Consolas,monospace', 600);
    if (!app.started) this.text(ctx, 'クリック・タップ・いずれかのボタンで音が鳴ります', W / 2, fy - 70 * s - Math.max(30 * s, m(20 * s) * 1.2), m(20 * s), C.dim, 'center');
    if (app.saveStatus === 'corrupt') this.text(ctx, '保存データが壊れていたため初期化しました', W / 2, fy - 74 * s - Math.max(30 * s, m(20 * s) * 1.2), m(20 * s), C.red, 'center');
  }
  ending(ctx, app, rect, s) {
    const W = rect.w, H = rect.h, g = app.g;
    const lines = ['魔城の主は月影とともに崩れ落ち、', '夜明けの光が墓地の丘を照らした。', '騎士は錆びた兜を脱ぎ、帰り道についた。', '', `最終得点 ${g.score}　（${DIFFICULTY[app.diff].label}${g.loop > 1 ? '・2周目' : ''}）`, '', CREDIT];
    lines.forEach((l, i) => this.text(ctx, l, W / 2, H * 0.16 + i * 52 * s, (i === 6 ? 26 : 34) * s, i === 4 ? C.gold : C.ink, 'center', FONT, 600));
  }
  menu(ctx, app, rect, s, opt) {
    const mn = app.menu, W = rect.w, H = rect.h;
    const items = mn.items;
    const isTitle0 = app.screen === 'title', limT = H - 212 * s - (opt.reserveBottom || 0); // タイトルの項目は「選ぶ↑↓」の案内と音の案内より上に収める
    const lh = isTitle0 ? Math.max(17 * s, Math.min(64 * s, (limT - H * 0.43 - 28 * s) / mn.items.length)) : 64 * s, infoH = 46 * s;
    const pw0 = this.menuPw && app.screen !== 'title' ? this.menuPw : Math.min(W - 40 * s, 1240 * s);
    const fi = (this.menuBig && app.screen !== 'title' ? 28 : 22) * s, li = fi * 30 / 22; // 説明の行: 一覧を大きくした画面（スマホ）は 28（22 では 7.8px だった）
    ctx.save(); ctx.font = `500 ${fi}px ${SANS}`;
    const infoLines = (it) => { const label = typeof it.label === 'function' ? it.label() : it.label, key = label + '|' + Math.round(pw0) + '|' + Math.round(fi); if (it._wk === key) return it._wl; // 説明の行は枠の幅で折り返す（縦長の画面で切れない）
      const out = []; let cur = ''; for (const ch of label) { if (ctx.measureText(cur + ch).width > pw0 - 80 * s && cur) { out.push(cur); cur = ch.trim() ? ch : ''; } else cur += ch; } if (cur) out.push(cur); it._wk = key; it._wl = out; return out; };
    for (const it of items) if (it.info && !it.art) infoLines(it);
    ctx.restore();
    const HF = this.howtoK(app, pw0, s, opt, H); // 狭い横画面の操作説明は図を 1 枚ずつ HF 倍で
    app.howtoPages = HF ? 4 : 3; if (HF) this.menuBig = true; // 4 枚目は説明の行（きまり）。案内の行も大きく
    const ih = (it) => (it.art ? (HF && it.art === 'controls' ? it.h * s * HF * (this.portrait ? HOWTO_PT : 1) : it.h * s * (this.portrait ? (it.art === 'controls' ? 3.6 : it.art === 'keymap' ? 1.8 : 1) : 1)) : it.info ? (HF ? 0 : Math.max(infoH, it._wl.length * li + 16 * s)) : lh); // HF のときは説明の行を図の 4 枚目「きまり」にまとめる // 縦長は図を縦に 3 枚並べる
    const hTotal = items.reduce((a, it) => a + ih(it), 0) + 110 * s;
    const pw = pw0;
    const isTitle = app.screen === 'title';
    const hintH = isTitle ? 0 : 40 * s; // 枠の下の案内の行（選ぶ↑↓…）の分をあける。以前は図鑑で画面の下に切れ、長い設定では枠の線に重なっていた
    let y = isTitle ? H * 0.43 : app.screen === 'zukan' ? H - hTotal - 24 * s - hintH : Math.max(30 * s, (H - hintH) / 2 - hTotal / 2);
    const y0 = y;
    const x = W / 2 - pw / 2;
    const maxH = (isTitle ? H * 0.43 : H) - 2 * 30 * s;
    ctx.fillStyle = C.panel; ctx.strokeStyle = C.line; ctx.lineWidth = 2 * s;
    const ph = Math.min(hTotal, isTitle ? Math.max(limT - y, mn.items.length * lh) : H - 60 * s - hintH);
    if (!isTitle) { roundRect(ctx, x, y, pw, ph, 18 * s); ctx.fill(); ctx.stroke(); this.text(ctx, mn.title, W / 2, y + 46 * s, 40 * s, C.gold, 'center', FONT, 700); y += 96 * s; }
    else this.panel(ctx, x + 6 * s, y - 14 * s, pw - 12 * s, Math.min(hTotal - 110 * s, ph) + 28 * s, s); // タイトルの項目にも飾り枠（背景の木と重なっても読める）
    void maxH;
    // 選択中の項目が見えるようにずらす
    let off = 0; let acc = 0;
    for (let i = 0; i < mn.sel; i++) acc += ih(items[i]);
    let visH = ph - (isTitle ? 0 : 110 * s);
    const total = items.reduce((a, it) => a + ih(it), 0);
    if (!isTitle && total > visH + 0.5 && items.every((it) => !it.art && !it.info)) visH = Math.floor(visH / lh + 1e-6) * lh; // 0.5 と 1e-6: ちょうど収まるときに小数の誤差で最後の行を切らない（縦持ちのポーズで 4 行目が ▼ に隠れていた） // 収まらないときは行の切れ目で区切る（最後の行が半分に切れない）
    if (acc + lh > visH) off = acc + lh - visH;
    ctx.save(); ctx.beginPath(); ctx.rect(x, y - 6 * s, pw, visH + 6 * s); ctx.clip();
    let yy = y - off;
    items.forEach((it, i) => {
      const h = ih(it);
      const label = typeof it.label === 'function' ? it.label() : it.label;
      if (yy + h > y - 10 * s && yy < y + visH + 10 * s) {
        if (HF && it.art === 'controls') { const pg = Math.min(app.howtoPage || 0, 3), NM = ['キーボード', 'コントローラー', 'タッチ', 'きまり'], sel = true;
          ctx.save(); ctx.translate(x, yy); ctx.scale(HF, HF);
          if (pg < 3) this.controlsArt(ctx, 0, 0, pw / HF, (h - 40 * s) / HF, s, app, pg);
          else this.howtoRules(ctx, items.filter((o) => o.info && !o.art).map((o) => (typeof o.label === 'function' ? o.label() : o.label)), pw / HF, (h - 40 * s) / HF, s);
          ctx.restore();
          if (sel) { ctx.strokeStyle = C.gold; ctx.lineWidth = 2 * s; roundRect(ctx, x + 34 * s, yy + 2 * s, pw - 68 * s, h - 42 * s, 16 * s); ctx.stroke(); }
          this.text(ctx, `◀　${NM[pg]}　${pg + 1} / 4　▶`, x + pw / 2, yy + h - 18 * s, Math.max(26 * s, Math.min(HINT_MIN_CSS * opt.cssPx, 34 * s)), sel ? C.gold : C.dim, 'center', SANS, 700);
          this.hits.push({ i, x: rect.x + x, y: rect.y + yy, w: pw, h, adj: true }); }
        else if (it.art === 'keymap') this.withMin(PAD_MIN_CSS * (opt.cssPx || 0), () => this.keymapArt(ctx, x, yy, pw, h, s, app)); else if (it.art === 'padmap') this.withMin(PAD_MIN_CSS * (opt.cssPx || 0), () => this.padmapArt(ctx, x, yy, pw, h, s, app)); // コントローラーの図の役目の名前（15）はスマホで 5〜6 CSS px だったので最小を上げる（丸の中は 1 文字にしたので重ならない） else if (it.art) this.controlsArt(ctx, x, yy, pw, h, s, app);
        else if (it.info) { if (!HF) { const L = it._wl || [label]; L.forEach((ln, j) => this.text(ctx, ln, x + 40 * s, yy + h / 2 + (j - (L.length - 1) / 2) * li, fi, C.dim, 'left', SANS, 500, false)); } }
        else {
          const sel = i === mn.sel;
          if (sel) { this.selY = this.selY == null || this.selMenu !== mn ? yy : this.selY + (yy - this.selY) * 0.3; this.selMenu = mn; // 選択の帯は滑って移る
            ctx.fillStyle = 'rgba(243,200,106,0.16)'; roundRect(ctx, x + 18 * s, this.selY + 4 * s, pw - 36 * s, h - 8 * s, 10 * s); ctx.fill(); ctx.fillStyle = C.gold; ctx.beginPath(); ctx.moveTo(x + 36 * s, yy + h / 2 - 12 * s); ctx.lineTo(x + 54 * s, yy + h / 2); ctx.lineTo(x + 36 * s, yy + h / 2 + 12 * s); ctx.fill(); }
          this.text(ctx, label, isTitle ? W / 2 : x + 70 * s, yy + h / 2, HF ? Math.max(30 * s, Math.min(MENU_MIN_CSS * opt.cssPx, lh * 0.6)) : (app.screen === 'zukan' || isTitle) && opt.cssPx ? Math.max(30 * s, Math.min(ZUKAN_MIN_CSS * opt.cssPx, lh * 0.62)) : 30 * s, it.disabled ? '#8d897e' : sel ? '#fff8e6' : C.ink, isTitle ? 'center' : 'left', SANS, sel ? 700 : 500);
          if (it.adj && sel) this.text(ctx, '◀ ▶', x + pw - 40 * s, yy + h / 2, 24 * s, C.gold, 'right');
          if (!it.disabled) this.hits.push({ i, x: rect.x + x, y: rect.y + yy, w: pw, h, adj: !!it.adj });
        }
      }
      yy += h;
    });
    ctx.restore();
    // 枠に収まらない項目があるときは、上・下にまだ項目があることを矢印で示す（隠れた設定に気づける）
    if (!isTitle && off > 1) this.text(ctx, '▲', W / 2, y - 9 * s, 16 * s, C.gold, 'center');
    if (!isTitle && total - off > visH + 1) this.text(ctx, '▼', W / 2, Math.min(y0 + ph - 7 * s, y + visH + 8 * s), 18 * s, C.gold, 'center');
    const L = app.input.labels();
    let hintS = `選ぶ ↑↓　決定 ${L.ok}　値を変える ←→　戻る ${L.back}`, hz = (this.menuBig && !isTitle ? 26 : 20) * s;
    if (opt.cssPx) { ctx.font = `600 ${hz}px ${SANS}`; let fit = hz * (W - 24 * s) / Math.max(1, ctx.measureText(hintS).width);
      if (fit < HINT_MIN_CSS * opt.cssPx) { const sh = `↑↓ 選ぶ　${L.ok} 決定　←→ 変更　${L.back} 戻る`, f2 = hz * (W - 24 * s) / Math.max(1, ctx.measureText(sh).width); if (f2 > fit) { hintS = sh; fit = f2; } } /* 幅が足りない縦持ちは短い言い方に */ hz = Math.max(hz, Math.min(HINT_MIN_CSS * opt.cssPx, fit, 34 * s)); } // スマホでは案内の行も 10 CSS px まで（画面の幅と下の余白 40s に収まる範囲で）
    this.text(ctx, hintS, W / 2, (isTitle ? H - 162 * s - (opt.reserveBottom || 0) : y0 + ph + Math.max(20 * s, hz / 2 + 6 * s)), hz, '#d4cdbd', 'center'); // 案内の行は霧の明るい所でも 4.5:1 以上（画面の文字と背景の明るさの比を測って 4.2 → 5 以上に）
  }
  // 割り当ての図（キーボード）: 動作ごとに役目の色の札と、今のキーの絵。選んでいる動作を明るく
  keymapArt(ctx, x, y, pw, h, s, app) {
    const ACT = { left: '#9fe8ff', right: '#9fe8ff', up: '#a8e8a0', down: '#a8e8a0', jump: C.gold, attack: '#ff8a7a', pause: '#c8c0e8' };
    const NM = { left: '左', right: '右', up: '上', down: '下', jump: 'ジャンプ', attack: '攻撃', pause: 'ポーズ' };
    const cur = app.menu && app.menu.items[app.menu.sel] && app.menu.items[app.menu.sel].act0, n = ACTIONS.length, P = this.portrait;
    const cols = P ? 4 : n, rows = Math.ceil(n / cols), gap = 12 * s, cw = (pw - 80 * s - gap * (cols - 1)) / cols, ch = (h - 16 * s - gap * (rows - 1)) / rows;
    ACTIONS.forEach((a, i) => {
      const cx = x + 40 * s + (i % cols) * (cw + gap), cy = y + 8 * s + Math.floor(i / cols) * (ch + gap), on = a === cur, col = ACT[a];
      ctx.globalAlpha = cur && !on ? 0.55 : 1;
      ctx.fillStyle = on ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.04)'; roundRect(ctx, cx, cy, cw, ch, 12 * s); ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = (on ? 3 : 1.5) * s; ctx.stroke();
      this.text(ctx, NM[a], cx + cw / 2, cy + 24 * s, 20 * s, col, 'center', SANS, 700);
      const ks = app.input.keys[a] || [], kh = Math.min(46 * s, (ch - 56 * s) / Math.max(1, ks.length) - 6 * s);
      ks.forEach((k, j) => { const lb = keyLabel(k), kw = Math.min(cw - 16 * s, Math.max(kh * 1.2, lb.length * 15 * s + 18 * s)), kx = cx + cw / 2 - kw / 2, ky = cy + 46 * s + j * (kh + 6 * s);
        ctx.fillStyle = 'rgba(0,0,0,0.45)'; roundRect(ctx, kx, ky + 3 * s, kw, kh, 7 * s); ctx.fill(); ctx.fillStyle = '#2a2838'; roundRect(ctx, kx, ky, kw, kh, 7 * s); ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1.5 * s; ctx.stroke();
        this.text(ctx, lb, kx + kw / 2, ky + kh / 2, Math.min(kh * 0.5, 19 * s), '#f4eee0', 'center', SANS, 700); });
      ctx.globalAlpha = 1;
    });
  }
  // 割り当ての図（コントローラー）: 標準配置のボタンの位置に、割り当てた動作の色と名前を付ける
  padmapArt(ctx, x, y, pw, h, s, app) {
    const ACT = { jump: C.gold, attack: '#ff8a7a', pause: '#c8c0e8', back: '#9fe8ff' }, NM = { jump: 'ジャンプ', attack: '攻撃', pause: 'ポーズ', back: '戻る' };
    const cur = app.menu && app.menu.items[app.menu.sel] && app.menu.items[app.menu.sel].act0, style = padStyle(app.input.padId);
    const gw = Math.min(pw - 120 * s, 520 * s), gh = Math.min(h - 30 * s, gw * 0.42), gx = x + pw / 2 - gw / 2, gy = y + 18 * s;
    ctx.fillStyle = '#26243a'; ctx.strokeStyle = 'rgba(220,210,190,0.55)'; ctx.lineWidth = 2 * s;
    ctx.beginPath(); ctx.moveTo(gx + gw * 0.2, gy); ctx.lineTo(gx + gw * 0.8, gy); ctx.quadraticCurveTo(gx + gw, gy, gx + gw * 0.98, gy + gh * 0.6); ctx.quadraticCurveTo(gx + gw * 0.95, gy + gh, gx + gw * 0.8, gy + gh); ctx.quadraticCurveTo(gx + gw * 0.68, gy + gh, gx + gw * 0.62, gy + gh * 0.78); ctx.lineTo(gx + gw * 0.38, gy + gh * 0.78); ctx.quadraticCurveTo(gx + gw * 0.32, gy + gh, gx + gw * 0.2, gy + gh); ctx.quadraticCurveTo(gx + gw * 0.05, gy + gh, gx + gw * 0.02, gy + gh * 0.6); ctx.quadraticCurveTo(gx, gy, gx + gw * 0.2, gy); ctx.closePath(); ctx.fill(); ctx.stroke();
    const d = gh * 0.1, dx = gx + gw * 0.22, dy = gy + gh * 0.4; ctx.fillStyle = 'rgba(159,232,255,0.8)'; ctx.fillRect(dx - d * 1.5, dy - d * 0.5, d * 3, d); ctx.fillRect(dx - d * 0.5, dy - d * 1.5, d, d * 3);
    this.text(ctx, '移動（固定）', dx, gy + gh * 0.72, 15 * s, '#9fe8ff', 'center', SANS, 700);
    const bx = gx + gw * 0.76, by = gy + gh * 0.4, o = gh * 0.17, r = gh * 0.085;
    const POS = { 0: [bx, by + o], 1: [bx + o, by], 2: [bx - o, by], 3: [bx, by - o], 8: [gx + gw * 0.42, gy + gh * 0.24], 9: [gx + gw * 0.58, gy + gh * 0.24], 4: [gx + gw * 0.2, gy - 4 * s], 5: [gx + gw * 0.8, gy - 4 * s] };
    const owner = {}; for (const a of Object.keys(NM)) owner[app.input.pad[a]] = a;
    for (const [i, [px, py]] of Object.entries(POS)) {
      const a = owner[i], col = a ? ACT[a] : null, on = a && a === cur, small = i >= 4;
      ctx.globalAlpha = cur && a && !on ? 0.6 : 1;
      ctx.fillStyle = col || '#3a3848'; ctx.beginPath(); if (small) { const lb0 = padLabel(style, +i), fz = this.fs(r * 0.55); ctx.font = `800 ${fz}px ${SANS}`; const bw = Math.max(r * 2.6, ctx.measureText(lb0).width + fz * 0.8), bh = Math.max(r, fz * 1.35); roundRect(ctx, px - bw / 2, py - bh / 2, bw, bh, bh / 2); } else ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill(); // 肩・中央の札は文字の最小を上げてもはみ出さない幅に
      if (on) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5 * s; ctx.stroke(); }
      const lb0 = padLabel(style, +i), lb = !small && lb0.length > 2 ? '下右左上'[+i] : lb0; // 機種の分からないコントローラーの「下ボタン」などは丸に入らず役目の名前に重なっていたので、丸の中は 1 文字に
      this.text(ctx, lb, px, py + 1, (small ? r * 0.55 : r * 0.9), col ? '#1a1420' : '#bdb6c8', 'center', SANS, 800);
      if (a) { const right = px >= bx - 1 && !small, left = +i === 2; this.text(ctx, NM[a], left ? px - r - 8 * s : right ? px + r + 8 * s : px, small ? py - r - 4 * s : (left || right) ? py : py + r + 14 * s, 15 * s, col, left ? 'right' : right ? 'left' : 'center', SANS, 700); }
      ctx.globalAlpha = 1;
    }
  }
  // 操作説明の図: キーボード・コントローラー・タッチの 3 枚。ボタンの絵に役目を添える
  // 狭い横画面（3 枚並べると 1 枚の幅が 230 CSS px 未満）の操作説明は、図を 1 枚ずつ 1.7 倍で出す（図の中の文字が 3〜7 → 6〜11 CSS px）
  howtoRules(ctx, lines, w, h, s) { // 狭い横画面の操作説明の 4 枚目: 説明の行を図と同じ倍率の板に折り返して並べる（文字が収まる大きさまで下げる）
    let fz = 34 * s, out; const LH = (o) => o.reduce((a, l) => a + (l ? 1.22 : 0.45), 0) * fz;
    for (; ; fz -= 1 * s) {
      ctx.font = `500 ${fz}px ${SANS}`; out = [];
      for (const ln of lines) { let cur = ''; for (const ch of ln) { if (ctx.measureText(cur + ch).width > w - 90 * s && cur) { out.push(cur); cur = ch.trim() ? ch : ''; } else cur += ch; } if (cur) out.push(cur); out.push(null); }
      out.pop(); if (LH(out) <= h - 24 * s || fz <= 12 * s) break;
    }
    let y = h / 2 - LH(out) / 2 + 0.61 * fz; // 段落の間は 0.45 行
    for (const ln of out) { if (ln) { this.text(ctx, ln, 40 * s, y, fz, '#d4cdbd', 'left', SANS, 500, false); y += 1.22 * fz; } else y += 0.45 * fz; }
  }
  howtoK(app, pw, s, opt, H) { if (app.screen !== 'howto' || !opt.cssPx) return 0; if (this.portrait) return HOWTO_KP; // 縦持ちも 1 枚ずつ大きく（縦 3 枚では図の文字 4〜7px・説明の行 6.5〜7.6px だった）
    if ((pw - 116 * s) / 3 / opt.cssPx >= 230) return 0;
    return H ? Math.max(HOWTO_K, Math.min(HOWTO_KMAX, (H - 344 * s) / 250 / s)) : HOWTO_K; } // 背の低い横画面は、縦にあいている分だけ図をさらに大きく（上下の余白・題・案内・戻るの 344s を除いた高さ）
  controlsArt(ctx, x, y, pw, h, s, app, only = null) {
    const n = only != null ? 1 : 3, gap = 18 * s, P = this.portrait || only != null, cw = P ? pw - 80 * s : (pw - 80 * s - gap * (n - 1)) / n, ch = P ? (h - 12 * s - gap * (n - 1)) / n : h - 12 * s, now = app.t || 0;
    const ACT = { move: '#9fe8ff', jump: C.gold, atk: '#ff8a7a', pause: '#c8c0e8', climb: '#a8e8a0' };
    const key = (kx, ky, kw, kh, label, col, cap) => {
      ctx.fillStyle = 'rgba(0,0,0,0.45)'; roundRect(ctx, kx, ky + 3 * s, kw, kh, 7 * s); ctx.fill();
      ctx.fillStyle = '#2a2838'; roundRect(ctx, kx, ky, kw, kh, 7 * s); ctx.fill();
      ctx.strokeStyle = col || 'rgba(220,210,190,0.6)'; ctx.lineWidth = 2 * s; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.08)'; roundRect(ctx, kx + 3 * s, ky + 3 * s, kw - 6 * s, kh * 0.45, 5 * s); ctx.fill();
      this.text(ctx, label, kx + kw / 2, ky + kh / 2, Math.min(kh * 0.5, 20 * s), '#f4eee0', 'center', SANS, 700);
      if (cap) this.text(ctx, cap, kx + kw / 2, ky + kh + 16 * s, 17 * s, col, 'center', SANS, 700);
    };
    const btn = (bx, by, r, label, col, cap, capDy = 1) => {
      ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.beginPath(); ctx.arc(bx, by + 3 * s, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = col ? col : '#3a3848'; ctx.globalAlpha = col ? 0.9 : 1; ctx.beginPath(); ctx.arc(bx, by, r, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.5 * s; ctx.stroke();
      if (label) this.text(ctx, label, bx, by + 1, r * 0.95, col ? '#1a1420' : '#e8e0d0', 'center', SANS, 800);
      if (cap) this.text(ctx, cap, bx, by + capDy * (r + 15 * s), 16 * s, col || C.dim, 'center', SANS, 700);
    };
    ['キーボード', 'コントローラー', 'タッチ'].forEach((title, i) => {
      if (only != null && i !== only) return;
      const cx0 = x + 40 * s + (P && only == null ? 0 : only != null ? 0 : i * (cw + gap)), cy0 = y + 6 * s + (only != null ? 0 : P ? i * (ch + gap) : 0), mx = cx0 + cw / 2;
      ctx.fillStyle = 'rgba(255,255,255,0.04)'; roundRect(ctx, cx0, cy0, cw, ch, 14 * s); ctx.fill(); ctx.strokeStyle = 'rgba(243,200,106,0.35)'; ctx.lineWidth = 1.5 * s; ctx.stroke();
      this.text(ctx, title, mx, cy0 + 24 * s, 22 * s, C.gold, 'center', FONT, 700);
      const top = cy0 + 50 * s, k = Math.min(cw / 360, (ch - 70 * s) / 190); // 図の倍率（cw・ch は既に画面の倍率込み）
      if (i === 0) {
        const u = 40 * k, ax = mx - 150 * k, ay = top + 20 * k;
        key(ax + u * 1.1, ay, u, u, '↑', ACT.climb); key(ax, ay + u * 1.1, u, u, '←', ACT.move); key(ax + u * 1.1, ay + u * 1.1, u, u, '↓', ACT.climb); key(ax + u * 2.2, ay + u * 1.1, u, u, '→', ACT.move);
        this.text(ctx, '移動', ax + u * 1.6, ay + u * 2.55, 17 * s, ACT.move, 'center', SANS, 700); this.text(ctx, '↑↓ はしご・↓ しゃがむ', ax + u * 1.6, ay + u * 3.1, 14 * s, ACT.climb, 'center', SANS, 600);
        key(mx + 30 * k, ay + u * 1.1, u, u, 'Z', ACT.atk, '攻撃'); key(mx + 30 * k + u * 1.2, ay + u * 1.1, u * 2.2, u, 'Space', ACT.jump, 'ジャンプ');
        key(mx + 30 * k, ay - u * 0.1, u * 1.2, u * 0.8, 'Esc', ACT.pause); this.text(ctx, 'ポーズ', mx + 30 * k + u * 1.4, ay + u * 0.3, 15 * s, ACT.pause, 'left', SANS, 700);
        this.text(ctx, 'A D / W S・X・J でも同じ', mx, cy0 + ch - 16 * s, 14 * s, C.dim, 'center', SANS, 500);
      } else if (i === 1) {
        const gw = 300 * k, gh = 140 * k, gx = mx - gw / 2, gy = top + 10 * k;
        ctx.fillStyle = '#26243a'; ctx.strokeStyle = 'rgba(220,210,190,0.55)'; ctx.lineWidth = 2 * s;
        ctx.beginPath(); ctx.moveTo(gx + gw * 0.2, gy); ctx.lineTo(gx + gw * 0.8, gy); ctx.quadraticCurveTo(gx + gw, gy, gx + gw * 0.98, gy + gh * 0.55); ctx.quadraticCurveTo(gx + gw * 0.97, gy + gh * 1.05, gx + gw * 0.8, gy + gh); ctx.quadraticCurveTo(gx + gw * 0.68, gy + gh * 0.95, gx + gw * 0.62, gy + gh * 0.72); ctx.lineTo(gx + gw * 0.38, gy + gh * 0.72); ctx.quadraticCurveTo(gx + gw * 0.32, gy + gh * 0.95, gx + gw * 0.2, gy + gh); ctx.quadraticCurveTo(gx + gw * 0.03, gy + gh * 1.05, gx + gw * 0.02, gy + gh * 0.55); ctx.quadraticCurveTo(gx, gy, gx + gw * 0.2, gy); ctx.fill(); ctx.stroke();
        // 十字キー
        const dx = gx + gw * 0.24, dy = gy + gh * 0.38, d = 13 * k; ctx.fillStyle = ACT.move; ctx.globalAlpha = 0.9; ctx.fillRect(dx - d * 1.5, dy - d * 0.5, d * 3, d); ctx.fillRect(dx - d * 0.5, dy - d * 1.5, d, d * 3); ctx.globalAlpha = 1;
        this.text(ctx, '移動', dx, gy + gh * 0.72, 16 * s, ACT.move, 'center', SANS, 700);
        // 右の 4 ボタン（下＝ジャンプ、左＝攻撃）
        const bx = gx + gw * 0.76, by = gy + gh * 0.38, r = 12 * k, o = 22 * k;
        btn(bx, by - o, r, '', null); btn(bx + o, by, r, '', null);
        btn(bx, by + o, r, 'A', C.gold); btn(bx - o, by, r, 'X', ACT.atk);
        this.text(ctx, 'ジャンプ', bx + 34 * k, by + o + 2 * k, 15 * s, C.gold, 'left', SANS, 700); this.text(ctx, '攻撃', bx - o - r - 6 * k, by + 1, 15 * s, ACT.atk, 'right', SANS, 700);
        ctx.fillStyle = ACT.pause; roundRect(ctx, gx + gw * 0.55, gy + gh * 0.2, 22 * k, 9 * k, 4 * k); ctx.fill(); this.text(ctx, 'Start ポーズ', gx + gw * 0.5, gy - 12 * k, 14 * s, ACT.pause, 'center', SANS, 700);
        this.text(ctx, '左スティックでも移動・×/□ の配置も同じ位置', mx, cy0 + ch - 16 * s, 14 * s, C.dim, 'center', SANS, 500);
      } else {
        const tw = 300 * k, th = 150 * k, tx = mx - tw / 2, ty = top + 4 * k;
        ctx.fillStyle = '#141420'; ctx.strokeStyle = 'rgba(220,210,190,0.55)'; ctx.lineWidth = 3 * s; roundRect(ctx, tx, ty, tw, th, 16 * k); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(120,140,220,0.12)'; roundRect(ctx, tx + 8 * k, ty + 8 * k, tw - 16 * k, th - 16 * k, 10 * k); ctx.fill();
        const pulse = 0.5 + 0.5 * Math.sin(now * 4);
        ctx.strokeStyle = ACT.move; ctx.lineWidth = 2 * s; ctx.beginPath(); ctx.arc(tx + tw * 0.2, ty + th * 0.66, 30 * k, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = ACT.move; ctx.globalAlpha = 0.6 + 0.3 * pulse; ctx.beginPath(); ctx.arc(tx + tw * 0.2 + 12 * k * Math.sin(now * 2), ty + th * 0.66, 12 * k, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
        this.text(ctx, '移動', tx + tw * 0.2, ty + th * 0.25, 16 * s, ACT.move, 'center', SANS, 700);
        btn(tx + tw * 0.68, ty + th * 0.7, 17 * k, '投', ACT.atk); btn(tx + tw * 0.86, ty + th * 0.55, 17 * k, '跳', C.gold);
        this.text(ctx, '攻撃', tx + tw * 0.68, ty + th * 0.7 - 28 * k, 15 * s, ACT.atk, 'center', SANS, 700); this.text(ctx, 'ジャンプ', tx + tw * 0.86, ty + th * 0.55 + 30 * k, 15 * s, C.gold, 'center', SANS, 700);
        btn(tx + tw - 20 * k, ty + 20 * k, 10 * k, 'II', ACT.pause);
        this.text(ctx, '左右の指で同時に押せる', mx, cy0 + ch - 16 * s, 14 * s, C.dim, 'center', SANS, 500);
      }
    });
  }
  // ステージの地図の帯: 6 面の道のり（済んだ面・今の面）と、今の面の地形の影絵（始点・中間地点・溶岩・水・ボスの間）
  stageMap(ctx, g, W, H, s, a, o = {}) { // o.pause: ポーズ画面（メニューの上下に分け、現在地・待ち伏せの印も出す）
    const def = g.def; this._maps = this._maps || {};
    let m = this._maps[def.id];
    if (!m && typeof document !== 'undefined') {
      const cv = document.createElement('canvas'); cv.width = def.W; cv.height = def.H; const c = cv.getContext('2d'), img = c.createImageData(def.W, def.H);
      for (let y = 0; y < def.H; y++) for (let x = 0; x < def.W; x++) { const v = def.tiles[y * def.W + x], o = ((def.H - 1 - y) * def.W + x) * 4; const col = v === TL.SOLID ? [120, 120, 150, 255] : v === TL.PLAT ? [150, 140, 120, 255] : v === TL.LADDER ? [170, 150, 100, 200] : v === TL.LAVA ? [255, 110, 30, 255] : v === TL.WATER ? [60, 150, 220, 255] : null; if (col) img.data.set(col, o); }
      c.putImageData(img, 0, 0); m = this._maps[def.id] = cv;
    }
    ctx.save(); ctx.globalAlpha = a;
    // 6 面の道のり
    const n = getStages().length, y0 = o.pause ? o.top - 46 * s : H / 2 - 128 * s, gap = 70 * s, x0 = W / 2 - gap * (n - 1) / 2;
    ctx.strokeStyle = 'rgba(200,190,160,0.5)'; ctx.lineWidth = 3 * s; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + gap * (n - 1), y0); ctx.stroke();
    for (let i = 0; i < n; i++) { const x = x0 + gap * i, cur = i === g.stageIndex, done = i < g.stageIndex; ctx.fillStyle = cur ? C.gold : done ? 'rgba(230,220,190,0.9)' : 'rgba(40,40,60,0.95)'; ctx.strokeStyle = cur ? '#fff8e0' : 'rgba(200,190,160,0.7)'; ctx.lineWidth = 2 * s; ctx.beginPath(); ctx.arc(x, y0, Math.max((cur ? 13 : 9) * s, this.fs((cur ? 15 : 12) * s) * 0.66), 0, Math.PI * 2); ctx.fill(); ctx.stroke(); this.text(ctx, String(i + 1), x, y0 + 1 * s, (cur ? 15 : 12) * s, cur || done ? '#201810' : C.dim, 'center', SANS, 700); }
    // 今の面の地形の影絵
    if (m) {
      const tall = def.H > def.W, bw = Math.min(W * 0.8, 1100 * s), bh = (tall ? (o.pause ? 300 : 200) : 100) * s, k = Math.min(bw / def.W, bh / def.H), w = def.W * k, h = def.H * k;
      let bx = W / 2 - w / 2, by = H / 2 + 100 * s;
      if (o.pause) { if (tall && W / 2 - o.half > w + 30 * s) { bx = (W / 2 - o.half) / 2 - w / 2; by = H / 2 - h / 2; } else if (tall) { by = Math.min(o.bot + 10 * s, H - h - 30 * s); } else by = Math.min(H - h - 24 * s, o.bot + 12 * s + this.fs(13 * s)); } // 横長の地図は上に凡例の行がある（案内の行に重ならない）
      ctx.fillStyle = 'rgba(4,6,16,0.72)'; ctx.fillRect(bx - 10 * s, by - 8 * s, w + 20 * s, h + 16 * s);
      ctx.imageSmoothingEnabled = false; ctx.drawImage(m, bx, by, w, h); ctx.imageSmoothingEnabled = true;
      const P = (x, y) => [bx + x * k, by + (def.H - y) * k];
      const mark = (x, y, col, r) => { const [px, py] = P(x, y); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(px, py, r * s, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#0a0a14'; ctx.lineWidth = 1.5 * s; ctx.stroke(); };
      for (const c of g.cps) mark(c.x, c.y + 1, C.gold, 4);
      if (def.boss) mark(def.boss.x0 + 12, (def.boss.y0 ?? 3) + 2, '#ff5a4a', 6);
      const st = g.cp >= 0 && g.cps[g.cp] ? g.cps[g.cp] : def.start; mark(st.x, st.y + 1, '#9fe8ff', 5);
      if (o.pause) {
        for (const am of g.ambushes || []) { const [px, py] = P((am.x0 + am.x1) / 2, am.y + 1.5), r = 5 * s; ctx.fillStyle = am.st === 'done' ? 'rgba(150,140,170,0.6)' : '#c890ff'; ctx.beginPath(); ctx.moveTo(px, py - r); ctx.lineTo(px + r, py); ctx.lineTo(px, py + r); ctx.lineTo(px - r, py); ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#0a0a14'; ctx.lineWidth = 1.5 * s; ctx.stroke(); } // 待ち伏せ（菱形。破ったものは灰色）
        const p = g.player, [hx, hy] = P(p.x, p.y + 1), pulse = 0.5 + 0.5 * Math.sin((typeof performance !== 'undefined' ? performance.now() : 0) / 160);
        ctx.strokeStyle = `rgba(255,255,255,${0.4 + 0.6 * pulse})`; ctx.lineWidth = 2 * s; ctx.beginPath(); ctx.arc(hx, hy, (7 + 4 * pulse) * s, 0, Math.PI * 2); ctx.stroke();
        mark(p.x, p.y + 1, '#ffffff', 4);
        ctx.font = `700 ${this.fs(15 * s)}px ${SANS}`; ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText('いまここ', hx, hy - 12 * s);
        const lx = tall ? bx + w / 2 : bx + w, ly = tall ? by + h + 12 * s + this.fs(13 * s) : by - 14 * s; // 縦長は地図の下（文字を大きくしても地図に重ならない） ctx.textAlign = tall ? 'center' : 'right'; ctx.font = `600 ${this.fs(13 * s)}px ${SANS}`; ctx.fillStyle = 'rgba(220,215,240,0.85)';
        const LG = [['◆', '#c890ff', tall ? '待伏' : '待ち伏せ'], ['●', C.gold, tall ? '中間' : '中間地点'], ['●', '#ff5a4a', tall ? 'ボス' : 'ボスの間']], gw = (t) => ctx.measureText(t).width;
        let tw = LG.reduce((a, [m, , t]) => a + gw(m + ' ' + t) + 14 * s, 0), lx0 = Math.max(8 * s, tall ? lx - tw / 2 : lx - tw); ctx.textAlign = 'left'; // 左の端からはみ出さない
        for (const [m, col, t] of LG) { ctx.fillStyle = col; ctx.fillText(m, lx0, ly); ctx.fillStyle = 'rgba(220,215,240,0.9)'; ctx.fillText(' ' + t, lx0 + gw(m), ly); lx0 += gw(m + ' ' + t) + 14 * s; } // 印の色をそろえた凡例
      }
    }
    ctx.restore();
  }
  // 魔物図鑑: 右側に名前・出る場所・説明・攻略のこつ（絵は描画側が左側に描く）
  zukan(ctx, app, rect, s) {
    const z = app.zukanEntry(), W = rect.w, H = rect.h;
    const P = this.portrait, x = P ? W * 0.04 : W * 0.5, y = 50 * s, w = P ? W * 0.92 : W * 0.47, h = P ? Math.max(640 * s, H * 0.33) : H * 0.58; // 縦長は上に説明、絵はその下
    this.panel(ctx, x, y, w, h, s);
    const seen = z.seen;
    this.text(ctx, z.kind === 'boss' ? 'ボス' : '魔物', x + 36 * s, y + 46 * s, 22 * s, z.kind === 'boss' ? '#ff9a7a' : C.dim, 'left', SANS, 700);
    this.text(ctx, seen ? z.name : '？？？', x + 36 * s, y + 98 * s, 52 * s, C.gold, 'left', FONT, 700);
    this.text(ctx, z.where, x + 36 * s, y + 150 * s, 22 * s, C.dim, 'left', SANS, 500);
    if (seen) this.text(ctx, `倒した数 ${z.kills} ${z.kind === 'boss' ? '回' : '体'}`, x + w - 36 * s, y + 150 * s, 24 * s, z.kills >= (z.kind === 'boss' ? 3 : 50) ? C.gold : C.ink, 'right', SANS, 700);
    const wrap = (str, yy, size, color, maxLines) => { size = this.fs(size); ctx.font = `500 ${size}px ${SANS}`; let line = '', n = 0; for (const ch of str) { if (ctx.measureText(line + ch).width > w - 72 * s) { this.text(ctx, line, x + 36 * s, yy + n * size * 1.55, size, color, 'left', SANS, 500); line = ch; if (++n >= maxLines) return; } else line += ch; } if (line) this.text(ctx, line, x + 36 * s, yy + n * size * 1.55, size, color, 'left', SANS, 500); };
    if (seen && z.tells) { // 予兆の光の色と攻撃の対応（左の絵で今再生している予兆を明るく）
      const many = z.tells.length > 5, fs = this.fs((many ? 19 : 22) * s), gap = 10 * s; let yy = y + h - (many ? 222 : 205) * s; // 6 個以上は 2 段に折り返す
      this.text(ctx, '予兆の光の色', x + 36 * s, yy - Math.max(32 * s, this.fs(22 * s) / 2 + fs * 0.85 + 6 * s), 22 * s, C.gold, 'left', SANS, 700);
      ctx.save(); ctx.font = `700 ${fs}px ${SANS}`; ctx.textBaseline = 'middle';
      let xx = x + 36 * s;
      z.tells.forEach(([st, n], i) => { const c = BOSS_TELL[st] || [255, 255, 255], on = i === (app.zkTell || 0), ww = ctx.measureText(n).width + fs * 1.7;
        if (xx + ww > x + w - 30 * s) { xx = x + 36 * s; yy += fs * 2; }
        ctx.globalAlpha = on ? 1 : 0.6; ctx.fillStyle = on ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.35)'; roundRect(ctx, xx, yy - fs * 0.85, ww, fs * 1.7, fs * 0.85); ctx.fill();
        if (on) { ctx.strokeStyle = `rgb(${c})`; ctx.lineWidth = 2 * s; ctx.stroke(); }
        ctx.fillStyle = `rgb(${c})`; ctx.beginPath(); ctx.arc(xx + fs * 0.8, yy, fs * 0.4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#eef0ff'; ctx.textAlign = 'left'; ctx.fillText(n, xx + fs * 1.4, yy + 1); xx += ww + gap; });
      ctx.restore();
    }
    if (seen && z.dodge && app.drawZukanTell) { // 雑魚: 溜めの姿 → 避け方の図（描くのは 2D の描画側）
      const sy = y + 300 * s, sh = y + h - 160 * s - sy;
      if (sh > 60 * s) app.drawZukanTell(ctx, x + 36 * s, sy, w - 72 * s, sh, z, s, this.fs(18 * s)); // 見出しの大きさもスマホの最小に合わせて渡す
    }
    if (seen) { wrap(z.text, y + 215 * s, 32 * s, C.ink, z.tells || z.dodge ? 2 : 4); this.text(ctx, 'こつ', x + 36 * s, y + h - 125 * s, 26 * s, C.gold, 'left', SANS, 700); wrap(z.tip, y + h - 80 * s, 30 * s, '#d8e8ff', 2); }
    else wrap('まだ倒していない魔物。倒すと姿と説明が分かる。', y + 215 * s, 32 * s, C.dim, 3);
    this.text(ctx, `見つけた数 ${app.zukanCount()} / ${app.zukanTotal()}`, x + w - 36 * s, y + 46 * s, 22 * s, C.dim, 'right', SANS, 600);
  }
  toast(ctx, app, rect, s) {
    const W = rect.w;
    ctx.save(); ctx.globalAlpha = Math.min(1, app.toast.t * 3);
    ctx.font = `600 ${26 * s}px ${SANS}`; const w = ctx.measureText(app.toast.msg).width + 60 * s;
    const y = Math.max(140 * s, this.hudBot + 14 * s); // HUD の中央の枠の下（スマホで HUD を大きくしたときも重ならない）
    ctx.fillStyle = 'rgba(10,10,20,0.9)'; roundRect(ctx, W / 2 - w / 2, y, w, 56 * s, 28 * s); ctx.fill();
    this.text(ctx, app.toast.msg, W / 2, y + 28 * s, 26 * s, C.ink, 'center');
    ctx.restore();
  }
  // ポインターの位置（デバイス画素）→ 項目と左右
  pick(px, py) {
    for (const h of this.hits) if (px >= h.x && px <= h.x + h.w && py >= h.y && py <= h.y + h.h) {
      let side = 0; if (h.adj) { if (px < h.x + h.w * 0.28) side = -1; else if (px > h.x + h.w * 0.72) side = 1; }
      return { i: h.i, side };
    }
    return null;
  }
}
export function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
