// タイトルのアカネとソラの顔（改善 197）: 目が 2 つ・まばたき・動きを減らす設定で全部止まる
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TITLE_FACE } from '../shared/ui/dom-ui.js';

test('タイトルの顔は目 2 つ・ほっぺ・口がある', () => {
  assert.equal((TITLE_FACE.match(/class="eye"/g) || []).length, 2);
  assert.match(TITLE_FACE, /#ff9aa8/);
  assert.match(TITLE_FACE, /<path /);
});

test('動きを減らす設定では、タイトルの 2 人の動きとまばたきを全部止める（.dot.b の詳細度にも勝つ）', () => {
  const css = fs.readFileSync(new URL('../shared/ui/style.css', import.meta.url), 'utf8');
  const rm = css.match(/@media \(prefers-reduced-motion: reduce\) \{([^}]*)\}/);
  assert.ok(rm, '動きを減らす設定の決まりがない');
  for (const sel of ['.logo .dot', '.logo .dot.b', '.logo .dot .eye', '.logo .dot.b .eye']) assert.ok(rm[1].split('{')[0].split(',').map((s) => s.trim()).includes(sel), sel + ' が止まらない');
  for (const m of css.matchAll(/^(\.logo [^{]+)\{[^}]*animation:/gm)) {
    for (const sel of m[1].split(',').map((s) => s.trim())) assert.ok(rm[1].includes(sel), sel + ' の動きが動きを減らす設定で止まらない');
  }
});

test('結果の画面は よろこび、ゲームオーバーは しょんぼり の顔（改善 198）', async () => {
  const { titleFace } = await import('../shared/ui/dom-ui.js');
  const { buildMenu } = await import('../shared/ui/menus.js');
  assert.match(titleFace('joy'), /class="arc"/);
  assert.doesNotMatch(titleFace('joy'), /class="eye"/);
  assert.match(titleFace('sad'), /#bfe6ff/);
  assert.notEqual(titleFace('sad'), titleFace());
  const css = fs.readFileSync(new URL('../shared/ui/style.css', import.meta.url), 'utf8');
  const rm = css.match(/@media \(prefers-reduced-motion: reduce\) \{([^}]*)\}/)[1];
  for (const m of css.matchAll(/^(\.logo\.mood-[^{]+)\{[^}]*animation:/gm)) for (const sel of m[1].split(',').map((s) => s.trim())) assert.ok(rm.includes(sel), sel + ' が動きを減らす設定で止まらない');
  const { defaults } = await import('../shared/ui/save.js');
  const { DEFAULT_KEYS } = await import('../shared/ui/input.js');
  const app = { store: { data: defaults(), notice: '' }, variant: '2d', xrSupported: false, inXR: false, xrNote: '', input: { keys: { ...DEFAULT_KEYS }, lastDevice: 'key' }, settingsBack: 'title', nextLesson: null, lastStart: { difficulty: 'normal', mode: 'arcade', stage: 0 }, lastResultTitle: '', resultLines: () => [] };
  assert.equal(buildMenu(app, 'result').mood, 'joy');
  assert.equal(buildMenu(app, 'gameover').mood, 'sad');
  assert.equal(buildMenu(app, 'title').mood, undefined);
});

test('新記録ならゲームオーバーでもよろこび、きらめきを出す（改善 199）', async () => {
  const { buildMenu } = await import('../shared/ui/menus.js');
  const { defaults } = await import('../shared/ui/save.js');
  const { DEFAULT_KEYS } = await import('../shared/ui/input.js');
  const mk = (rec) => ({ store: { data: defaults(), notice: '' }, variant: '2d', xrSupported: false, inXR: false, xrNote: '', input: { keys: { ...DEFAULT_KEYS }, lastDevice: 'key' }, settingsBack: 'title', nextLesson: null, lastStart: { difficulty: 'normal', mode: 'arcade', stage: 0 }, lastResultTitle: '', lastNewRecord: rec, resultLines: () => [] });
  assert.equal(buildMenu(mk(true), 'gameover').mood, 'joy');
  assert.equal(buildMenu(mk(true), 'gameover').record, true);
  assert.equal(buildMenu(mk(false), 'gameover').mood, 'sad');
  assert.equal(buildMenu(mk(false), 'result').record, false);
  const css = fs.readFileSync(new URL('../shared/ui/style.css', import.meta.url), 'utf8');
  const rm = css.match(/@media \(prefers-reduced-motion: reduce\) \{([^}]*)\}/)[1];
  assert.ok(rm.includes('.logo.record .spark'));
});

test('黒目が見たい点を向く（改善 202）: 向きが合い、どの向きでも白目からはみ出さない、近いほど小さく動く', async () => {
  const { lookOffset, titleFace } = await import('../shared/ui/dom-ui.js');
  assert.equal((titleFace().match(/class="look"/g) || []).length, 2);
  assert.deepEqual(lookOffset(0, 0), { tx: 0, ty: 0 });
  for (let a = 0; a < 360; a += 15) {
    const dx = Math.cos(a * Math.PI / 180) * 400, dy = Math.sin(a * Math.PI / 180) * 400;
    const o = lookOffset(dx, dy);
    if (Math.abs(dx) > 1) assert.equal(Math.sign(o.tx), Math.sign(dx), `横 ${a}°`);
    if (Math.abs(dy) > 1) assert.equal(Math.sign(o.ty), Math.sign(dy), `縦 ${a}°`);
    // 黒目（中心 x+1, 19、半径 2.4）が白目（中心 x, 18、4×5）の内側: 中心の動ける範囲 1.6×2.6 の楕円に 1.15 の余裕
    const px = 1 + o.tx, py = 1 + o.ty, e = (px / 1.6) ** 2 + (py / 2.6) ** 2;
    assert.ok(e <= 1.15, `${a}° で白目からはみ出す ${e.toFixed(2)}`);
    const s = lookOffset(-dx, -dy, 'sad'); assert.ok(s.ty <= 0, 'しょんぼりは下を見ない');
  }
  const near = lookOffset(-40, 0), far = lookOffset(-400, 0);
  assert.ok(Math.abs(near.tx) < Math.abs(far.tx));
});

test('黒目の動きは CSS の変数で、動きを減らす設定ではすぐ切り替わる', () => {
  const css = fs.readFileSync(new URL('../shared/ui/style.css', import.meta.url), 'utf8');
  assert.match(css, /\.logo \.dot \.look \{ transform: translate\(calc\(var\(--tx/);
  assert.match(css, /prefers-reduced-motion: reduce\)[^\n]*\.logo \.dot \.look \{ transition: none; \}/);
  const src = fs.readFileSync(new URL('../shared/ui/dom-ui.js', import.meta.url), 'utf8');
  assert.match(src, /addEventListener\('pointermove'/);
  assert.match(src, /this\.aimFaces\(r\.left/);
});
