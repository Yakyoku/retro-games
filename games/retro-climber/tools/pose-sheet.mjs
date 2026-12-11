// 鉄骨レスキュー — 動きのコマ並べ（「動き」観点の連続スクショ）。本物のモデル（models.js）を論理と同じ状態で動かし、横に並べて 1 枚に撮る。
// 使い方（ビルド後）: node games/retro-climber/tools/pose-sheet.mjs [run|walk|close|turn|stepturn|talk|gait|mount|botbreak|belt|thumb|bonk|grab|jump|hit|climb|hands|gaze|idle|faces|all] → progress/shots/pose-<名前>.jpg
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const here = join(dirname(fileURLToPath(import.meta.url)), '..'), dist = join(here, 'dist');
const require = createRequire(import.meta.url);
const pw = require(existsSync('/opt/node-tools/node_modules/playwright') ? '/opt/node-tools/node_modules/playwright' : 'playwright');
const O = 'https://retro-climber.test';
const want = process.argv[2] || 'all';
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await b.newPage({ viewport: { width: 1600, height: 420 } });
await page.route(O + '/**', (r) => { let p = new URL(r.request().url()).pathname; if (p.endsWith('/')) p += 'index.html'; const f = join(dist, p); if (!existsSync(f) || statSync(f).isDirectory()) return r.fulfill({ status: 404, body: '' }); r.fulfill({ status: 200, contentType: { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json' }[extname(f)] || 'application/octet-stream', body: readFileSync(f) }); });
await page.goto(O + '/build-info.json');
await page.setContent('<!doctype html><html><body style="margin:0;background:#20262e"><canvas id="c" width="1600" height="420"></canvas></body></html>');
await page.addScriptTag({ type: 'importmap', content: JSON.stringify({ imports: { three: O + '/vendor/three/three.module.js', 'three/addons/': O + '/vendor/three/addons/' } }) });
const names = want === 'all' ? ['run', 'walk', 'close', 'turn', 'stepturn', 'talk', 'gait', 'mount', 'botbreak', 'belt', 'thumb', 'bonk', 'grab', 'jump', 'hit', 'climb', 'hands', 'gaze', 'idle', 'faces'] : [want];
for (const name of names) {
  const labels = await page.evaluate(async ([name, O]) => {
    const THREE = await import('three');
    const { makeHero, poseHero, makeCaptive, poseCaptive, makeBot, poseBot, breakBot } = await import(O + '/shared/render/models.js');
    const core = await import(O + '/shared/core.js');
    const r = window.__r || (window.__r = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true }));
    r.setSize(1600, 420, false);
    const sc = new THREE.Scene(); sc.background = new THREE.Color(0x20262e);
    sc.add(new THREE.HemisphereLight(0xdfe8ff, 0x403830, 1.6)); const dl = new THREE.DirectionalLight(0xffffff, 2.2); dl.position.set(2, 5, 6); sc.add(dl);
    const N = 8, cam = new THREE.OrthographicCamera(-N * 0.55, N * 0.55, 1.12, -0.06, 0.1, 50); cam.position.set(0, 0, 10); cam.lookAt(0, 0, 0);
    // やられ: 原因ごと・時間ごとのコマ（樽は左から当たる＝右へ飛ばされる）
    if (name === 'hit') {
      const F = [['barrel', 1, 0.07, '樽(左から) 0.07秒 ひるむ'], ['barrel', 1, 0.35, '樽 0.35秒 飛ばされる'], ['barrel', 1, 1.2, '樽 1.2秒 右へ倒れる'], ['steam', -1, 0.4, '蒸気 0.4秒 跳び上がる'], ['steam', -1, 1.3, '蒸気 1.3秒 しりもち'], ['fall', 0, 0.5, '落下 ばたつく'], ['crush', 0, 0.4, '昇降機 つぶれる'], ['time', 0, 1.6, '時間切れ がっくり']];
      const labels = [];
      F.forEach(([c, hd, T, lb], i) => { const h = makeHero(); h.rotation.y = 0.62; const n = Math.round(T * 60);
        for (let k = 0; k <= n; k++) { h.position.set(0, 0, 0); poseHero(h, { state: 'dead', vy: 0, moving: false, walkPhase: 0, climbPhase: 0, hammer: 0, swingT: 0, landT: 0, pullT: 0, deadT: k / 60, deathCause: c, hitDir: hd, facing: 1 }, 1 / 60); }
        h.position.x += (i - (F.length - 1) / 2) * 1.1; h.position.y += 0.25; sc.add(h); labels.push(lb); });
      const floor = new THREE.Mesh(new THREE.BoxGeometry(N * 1.2, 0.05, 0.6), new THREE.MeshStandardMaterial({ color: 0x8a3a2a })); floor.position.y = 0.225; sc.add(floor);
      cam.top = 1.5; cam.updateProjectionMatrix(); r.render(sc, cam); return labels;
    }
    // 視線: 樽（茶色の球）が近づいた向きへ顔を向ける。左から: 危険なし・前・後ろ（上体もひねる）・前の上・前の下
    if (name === 'faces') {
      // 主人公の表情（顔を正面から拡大）: ふつう・おびえ・力み（はしご）・力み（振る）・やる気（ハンマー）・ミス
      const B = { state: 'ground', vy: 0, moving: false, walkPhase: 0, climbPhase: 0, hammer: 0, swingT: 0, landT: 0, pullT: 0, deadT: 0, facing: 1 };
      const F = [['ふつう', {}], ['おびえ', { fear: 1 }], ['力み（はしご）', { state: 'climb' }], ['力み（振る）', { hammer: 5, swingT: 0.15 }], ['やる気（ハンマー）', { hammer: 5 }], ['ミス', { state: 'dead', deadT: 0.05, deathCause: 'time' }], ['勝利', { victory: true }]], labels = [];
      F.forEach(([lb, st], i) => { const h = makeHero(); for (let k = 0; k < 30; k++) poseHero(h, { ...B, ...st }, 1 / 60);
        h.userData.torso.rotation.set(0, 0, 0); h.userData.head.rotation.set(0, 0, 0); h.userData.body.position.y = 0; h.rotation.set(0, 0, 0); h.position.set(i * 0.4 - 1.4, 0, 0); sc.add(h); labels.push(lb); });
      cam.left = -1.6; cam.right = 1.6; cam.top = 1.2; cam.bottom = 0.36; cam.updateProjectionMatrix(); r.render(sc, cam); return labels.concat(['']);   /* 縦横比を画面と同じに */
    }
    if (name === 'idle') {
      // 長い放置の仕草: 待機を続けたときの各仕草のいちばん大きいところ（6.9・16.9・26.9 秒）と、ふつうの待機
      const B = { state: 'ground', vy: 0, moving: false, walkPhase: 0, climbPhase: 0, hammer: 0, swingT: 0, landT: 0, pullT: 0, deadT: 0, facing: 1 };
      const F = [['待機 3 秒', 3], ['伸び 6.9 秒', 6.9], ['安全帽を直す 16.9 秒', 16.9], ['手をかざして見上げる 26.9 秒', 26.9], ['あくび 36.9 秒', 36.9], ['人さし指で上を指さす 46.9 秒', 46.9]], labels = [];
      F.forEach(([lb, sec], i) => { const h = makeHero(); h.rotation.y = 0.62; h.position.set((i + 1 - 3.5) * 0.975, 0, 0); for (let k = 0; k < Math.round(sec * 60); k++) poseHero(h, B, 1 / 60); sc.add(h); labels.push(lb); });
      cam.left = -3.9; cam.right = 3.9; cam.top = 1.5; cam.bottom = -0.1; cam.updateProjectionMatrix(); r.render(sc, cam); return [''].concat(labels, ['']);   /* 8 枠の 2〜7 枠目に 6 体 */
    }
    if (name === 'gaze') {
      const B = { state: 'ground', vy: 0, moving: false, walkPhase: 0, climbPhase: 0, hammer: 0, swingT: 0, landT: 0, pullT: 0, deadT: 0, facing: 1 };
      const F = [['危険なし', null], ['前', [0.9, 0]], ['後ろ', [-0.9, 0]], ['前の上', [0.7, 0.55]], ['前の下', [0.7, -0.7]]], labels = [];
      const bm = new THREE.MeshStandardMaterial({ color: 0x8a5a2b });
      F.forEach(([lb, v], i) => { const h = makeHero(); h.rotation.y = 0.62; const X = i * 1.1 - 3.85; h.position.set(X, 0, 0);
        for (let k = 0; k < 40; k++) poseHero(h, v ? { ...B, fear: 1, look: { dx: v[0], dy: v[1] } } : B, 1 / 60); sc.add(h);
        if (v) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), bm); b.position.set(X + v[0] * 0.55, 0.85 + v[1] * 0.6, 0.3); sc.add(b); }
        labels.push(lb); });
      cam.left = -4.4; cam.right = 4.4; cam.top = 1.6; cam.bottom = -0.1; cam.updateProjectionMatrix(); r.render(sc, cam); return labels.concat(['', '', '']);
    }
    // ハンマーをつかむ: 取った瞬間から 0.35 秒（手を伸ばしてつかみ、頭の上へ掲げて見上げる → 構えへ）
    if (name === 'grab') {
      const B = { state: 'ground', vy: 0, moving: false, walkPhase: 0, climbPhase: 0, swingT: 0, landT: 0, pullT: 0, deadT: 0, facing: 1 };
      const labels = [];
      [-1, 0, 3, 7, 11, 15, 19, 30].forEach((f, i) => { const h = makeHero(); h.rotation.y = 0.62;
        for (let k = 0; k < 40; k++) poseHero(h, { ...B, hammer: 0 }, 1 / 60);
        for (let k = 0; k <= f; k++) poseHero(h, { ...B, hammer: 8, grabT: Math.max(0, 0.35 - k / 60) }, 1 / 60);
        h.position.set((i - 3.5) * 1.1, 0, 0); sc.add(h); labels.push(f < 0 ? '取る前' : `${f}f`); });
      cam.top = 1.75; cam.bottom = -0.05; cam.updateProjectionMatrix(); r.render(sc, cam); return labels;
    }
    // 走り方の違い: 左 4 体＝テツの小走り（小刻み・上下が小さい）、右 4 体＝ミナのスキップ風（歩幅が大きく跳ね、頭を左右に傾け、腕を外へ開く）。それぞれ 1 歩を 4 等分
    if (name === 'gait') {
      const B = { state: 'ground', vy: 0, moving: true, speedK: 1, walkPhase: 0, climbPhase: 0, hammer: 0, swingT: 0, landT: 0, pullT: 0, deadT: 0, facing: 1 }, labels = [];
      [0, 1, 2, 3].forEach((q, i) => { const h = makeHero(); h.rotation.y = 0.62; const n = 60 + Math.round(q * 0.19 * 60 / 2); for (let k = 0; k < n; k++) poseHero(h, { ...B, walkPhase: k * 0.27 }, 1 / 60); h.position.set((i - 3.5) * 1.1, 0, 0); sc.add(h); labels.push(`テツ ${q}/4 歩`); });
      [0, 1, 2, 3].forEach((q, i) => { const m = makeCaptive(); m.rotation.y = 0.62; const n = 60 + Math.round(q * 0.3 * 60 / 2); for (let k = 0; k < n; k++) poseCaptive(m, { state: 'run', yaw: 0.62 }, 1 / 60); m.userData.bub.visible = false; m.position.set((i + 0.5) * 1.1, 0, 0); sc.add(m); labels.push(`ミナ ${q}/4 歩`); });
      cam.top = 1.75; cam.bottom = -0.05; cam.updateProjectionMatrix(); r.render(sc, cam); return labels;
    }
    // ゆっくり歩き（アナログスティックを少し倒す、0.6m/秒）: 論理の 1 歩に 2 歩の小さな歩き。接地中の足は床に止まり、両足が同時に着く瞬間がある。1 周期を 8 等分（横から）
    if (name === 'walk') {
      const B = { state: 'ground', vy: 0, moving: true, speedK: 0.2, walkPhase: 0, climbPhase: 0, hammer: 0, swingT: 0, landT: 0, pullT: 0, deadT: 0, facing: 1 }, labels = [], { gaitStep } = await import(O + '/shared/config.js'), dph = 0.6 * Math.PI / gaitStep(0.6) / 60;
      for (let i = 0; i < 8; i++) { const h = makeHero(); h.rotation.y = Math.PI / 2; const n = 90 + Math.round(i * (Math.PI / dph) / 8); for (let k = 0; k < n; k++) poseHero(h, { ...B, walkPhase: k * dph }, 1 / 60); h.position.set((i - 3.5) * 1.1, 0, 0); sc.add(h); labels.push(`${i}/8 周期`); }
      const floor = new THREE.Mesh(new THREE.BoxGeometry(9, 0.05, 0.6), new THREE.MeshStandardMaterial({ color: 0x8a3a2a })); floor.position.y = -0.025; sc.add(floor);
      cam.top = 1.35; cam.bottom = -0.1; cam.updateProjectionMatrix(); r.render(sc, cam); return labels;
    }
    // ロボを壊した（右向きに打った）: 上の半球が回りながら飛んで落ち、台はつぶれて傾き、火花が散る（0.8 秒で消える）
    if (name === 'botbreak') {
      const labels = [];
      [-1, 0, 4, 8, 14, 20, 30, 44].forEach((f, i) => { const o = makeBot(); o.rotation.y = 0.5; for (let k = 0; k < 30; k++) poseBot(o, { x: 0, dir: 1, idx: 0, paused: true }, 1 / 60, k / 60);
        if (f >= 0) { breakBot(o, 1); for (let k = 0; k <= f; k++) poseBot(o, { x: 0, dir: 1, idx: 0 }, 1 / 60, 0.5 + k / 60); }
        o.position.set((i - 3.5) * 1.1, 0, 0); sc.add(o); labels.push(f < 0 ? '打つ前' : `${f}f`); });
      const floor = new THREE.Mesh(new THREE.BoxGeometry(9, 0.05, 0.6), new THREE.MeshStandardMaterial({ color: 0x8a3a2a })); floor.position.y = -0.025; sc.add(floor);
      cam.top = 1.2; cam.bottom = -0.1; cam.updateProjectionMatrix(); r.render(sc, cam); return labels;
    }
    // ベルトの上で踏ん張る（横から。右向きに立つ）: ふつうに立つ・右へ運ばれる（前へ）・左へ運ばれる（後ろへ）を 2 つの時刻で
    if (name === 'belt') {
      const B = { state: 'ground', vy: 0, moving: false, walkPhase: 0, climbPhase: 0, hammer: 0, swingT: 0, landT: 0, pullT: 0, deadT: 0, facing: 1 }, labels = [];
      [['ふつうに立つ', 0, 90], ['→ 運ばれる 0.2秒', 1, 12], ['→ 運ばれる 1.5秒', 1, 90], ['← 運ばれる 0.2秒', -1, 12], ['← 運ばれる 1.5秒', -1, 90]].forEach(([lb, bv, n], i) => { const h = makeHero(); h.rotation.y = Math.PI / 2; for (let k = 0; k < 60; k++) poseHero(h, B, 1 / 60); for (let k = 0; k < n; k++) poseHero(h, { ...B, beltV: bv }, 1 / 60); h.position.set((i + 1.5) * 0.9 - 3.6, 0, 0); sc.add(h); labels.push(lb); });
      cam.left = -3.6; cam.right = 3.6; cam.top = 1.5; cam.bottom = -0.1; cam.updateProjectionMatrix(); r.render(sc, cam); return [''].concat(labels, ['', '']);
    }
    // 口ぱく: ミナの「たすけて！」（おびえ顔）と「ありがとう」（ふつうの顔）が出てからの口（顔を正面から拡大）
    if (name === 'talk') {
      const labels = [];
      [['たすけて 0f', 'scared', 0, 0], ['たすけて 4f', 'scared', 0, 4], ['たすけて 9f', 'scared', 0, 9], ['たすけて 27f', 'scared', 0, 27], ['ありがとう 4f', 'idle', 1, 4], ['ありがとう 9f', 'idle', 1, 9], ['ありがとう 50f', 'idle', 1, 50], ['話し終わり', 'idle', 1, 70]].forEach(([lb, st, th, f], i) => {
        const m = makeCaptive(); for (let k = 0; k < 40; k++) poseCaptive(m, { state: 'run', yaw: 0 }, 1 / 60);
        for (let k = 0; k <= f; k++) poseCaptive(m, { state: st, thanks: !!th, yaw: 0 }, 1 / 60);
        const u = m.userData; u.bub.visible = u.thx.visible = false; u.torso.rotation.set(0, 0, 0); u.head.rotation.set(0, 0, 0); u.body.position.y = 0;
        for (const a of u.arms || []) a.sh && a.sh.rotation.set(0, 0, 0);
        m.position.set(i * 0.4 - 1.4, 0, 0); sc.add(m); labels.push(lb); });
      cam.left = -1.6; cam.right = 1.6; cam.top = 1.24; cam.bottom = 0.4; cam.updateProjectionMatrix(); r.render(sc, cam); return labels;   /* 縦横比を画面と同じに（3.2×0.84） */
    }
    // 頭を梁にぶつけた: 跳び上がりで頭が当たった瞬間から 0.3 秒（首をすくめる・安全帽がぐらつく・目をつぶる）
    if (name === 'bonk') {
      const B = { state: 'air', vy: 0, moving: false, walkPhase: 0, climbPhase: 0, hammer: 0, swingT: 0, landT: 0, pullT: 0, deadT: 0, facing: 1 };
      const labels = [], beam = new THREE.MeshStandardMaterial({ color: 0xc0392b });
      [-1, 0, 2, 4, 6, 9, 12, 18].forEach((f, i) => { const h = makeHero(); h.rotation.y = 0.62;
        for (let k = 0; k < 30; k++) poseHero(h, { ...B, vy: 2 }, 1 / 60);
        for (let k = 0; k <= f; k++) poseHero(h, { ...B, bonkT: Math.max(0, 0.3 - k / 60) }, 1 / 60);
        h.position.set((i - 3.5) * 1.1, 0, 0); sc.add(h);
        const bm = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.1, 0.5), beam); bm.position.set(h.position.x, 1.27, 0); sc.add(bm);
        labels.push(f < 0 ? '当たる前' : `${f}f`); });
      cam.top = 1.75; cam.bottom = -0.05; cam.updateProjectionMatrix(); r.render(sc, cam); return labels;
    }
    // 手と指: 状態ごとの手袋（手だけを 5 倍に拡大。上段は手の甲側、下段は親指側から）
    // 親指を立てる（装置を正しく入れた直後 0.9 秒）: 体のコマと、手前の手の拡大（5 倍）
    // ぎりぎりの跳び越し（closeCall）: 樽の上を越える瞬間から。空中で脚を抱え込んで見下ろし（おびえ顔）、着地して止まったら「ほっ」と肩を落とす
    if (name === 'close') {
      const B = { state: 'ground', vy: 0, moving: false, walkPhase: 0, climbPhase: 0, hammer: 0, swingT: 0, landT: 0, pullT: 0, deadT: 0, facing: 1 }, labels = [], g = 14, v0 = 5.5;
      // 0〜47f: 空中（23f で頂点・樽の上）、48f〜: 着地（landT 0.16）→ 立つ
      const st = (k) => k < 47 ? { ...B, state: 'air', vy: v0 - g * k / 60 } : { ...B, landT: Math.max(0, 0.16 - (k - 47) / 60) };
      const yAt = (k) => k < 47 ? Math.max(0, v0 * k / 60 - g * (k / 60) ** 2 / 2) : 0;
      [16, 22, 28, 38, 50, 66, 80, 96].forEach((f, i) => { const h = makeHero(); h.rotation.y = Math.PI / 2; for (let k = 0; k < 40; k++) poseHero(h, B, 1 / 60);
        for (let k = 0; k <= f; k++) { if (k === 20) h.userData.closeT = 0.9; poseHero(h, st(k), 1 / 60); }
        h.position.set((i - 3.5) * 1.1, yAt(f) * 0.5, 0); sc.add(h); labels.push(f < 47 ? `空中 ${f}f${f >= 20 ? '（越えた後）' : ''}` : `着地 +${f - 47}f`); });
      const floor = new THREE.Mesh(new THREE.BoxGeometry(9, 0.05, 0.6), new THREE.MeshStandardMaterial({ color: 0x8a3a2a })); floor.position.y = -0.025; sc.add(floor);
      cam.top = 1.75; cam.bottom = -0.1; cam.updateProjectionMatrix(); r.render(sc, cam); return labels;
    }
    if (name === 'thumb') {
      const B = { state: 'ground', vy: 0, moving: false, walkPhase: 0, climbPhase: 0, hammer: 0, swingT: 0, landT: 0, pullT: 0, deadT: 0, facing: 1 }, labels = [];
      [-1, 3, 9, 20, 40, 56].forEach((f, i) => { const h = makeHero(); h.rotation.y = 0.62; for (let k = 0; k < 40; k++) poseHero(h, B, 1 / 60); if (f >= 0) { h.userData.thumbT = 0.9; for (let k = 0; k <= f; k++) poseHero(h, B, 1 / 60); }
        h.position.set((i + 0.5) * 1.1 - 4.4, 0, 0); sc.add(h); labels.push(f < 0 ? '入れる前' : `${f}f`);
        if (f === 20) { const R = h.userData.arms[1]; for (const [row, ry] of [[0, Math.PI / 2], [1, 0]]) { const c = R.hand.clone(true); c.position.set(2.75 + row * 1.1, 0.7, 0); c.rotation.set(0, ry, Math.PI); c.scale.setScalar(5); sc.add(c); } } });
      cam.top = 1.6; cam.bottom = -0.05; cam.updateProjectionMatrix(); r.render(sc, cam); return labels.concat(['20f の手（横）', '20f の手（正面）']);
    }
    if (name === 'hands') {
      const B = { state: 'ground', vy: 0, moving: false, walkPhase: 0, climbPhase: 0, hammer: 0, swingT: 0, landT: 0, pullT: 0, deadT: 0, facing: 1 };
      const F = [['自然（立つ）', {}], ['こぶし（走る）', { moving: true, speedK: 1 }], ['握る（はしご）', { state: 'climb' }], ['開く（おびえ）', { fear: 1 }]];
      const labels = [];
      F.forEach(([lb, st], i) => { const h = makeHero(); for (let k = 0; k < 30; k++) poseHero(h, { ...B, ...st }, 1 / 60);
        for (const [row, ry] of [[0, Math.PI / 2], [1, 0]]) { const c = h.userData.arms[0].hand.clone(true); c.position.set((i * 2 + row - 3.5) * 1.0, 0.75, 0); c.rotation.set(0, ry, 0); c.scale.setScalar(5); sc.add(c); }
        labels.push(lb, lb); });
      cam.top = 1.1; cam.updateProjectionMatrix(); r.render(sc, cam); return labels;
    }
    // はしご: 横から見たコマ（横木 0.3m 間隔は青。体が 1.4m/秒で上がる間、手が横木に留まり、届かなくなると持ち替える）
    // はしごの上端から下りる（横から）: 足場に立つ → しゃがんで縁をつかむ → 脚を横木へ下ろし、登る姿勢で下りはじめる
    if (name === 'mount') {
      const labels = [], rungM = new THREE.MeshStandardMaterial({ color: 0x2aa0c8 }), floorM = new THREE.MeshStandardMaterial({ color: 0xc0392b });
      const tick = [-1, 0, 4, 8, 12, 16, 20, 30];
      tick.forEach((f, i) => { const grp = new THREE.Group(); const h = makeHero(); grp.add(h); const top = 2.05; let y = top;
        const B = { vy: 0, moving: false, walkPhase: 0, hammer: 0, swingT: 0, landT: 0, pullT: 0, deadT: 0, facing: 1 };
        for (let k = 0; k < 30; k++) { h.position.set(0, top, 0.24); h.rotation.y = 0.62; poseHero(h, { ...B, state: 'ground', climbPhase: 0 }, 1 / 60); }
        if (f >= 0) { h.rotation.y = Math.PI; for (let k = 0; k <= f; k++) { if (k > 18) y = top - 0.02 - (k - 18) / 60 * 1.4; else y = top - 0.02; h.position.set(0, y, 0.24); poseHero(h, { ...B, state: 'climb', climbPhase: y * 4.5, heroY: y, rungBase: 0.25, ladderTop: top, mountT: Math.max(0, 0.3 - k / 60) }, 1 / 60); } }
        for (let k = 0; k < 7; k++) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.42, 8), rungM); r.rotation.z = Math.PI / 2; r.position.set(0, 0.25 + k * 0.3, 0); grp.add(r); }
        for (const sx of [-0.21, 0.21]) { const rl = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, top + 0.6, 8), rungM); rl.position.set(sx, (top + 0.6) / 2, 0); grp.add(rl); }   // 支柱（床の 0.6m 上まで）
        const fl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.9), floorM); fl.position.set(0, top - 0.04, 0.55); grp.add(fl);
        grp.rotation.y = -Math.PI / 2; grp.position.set((i - (tick.length - 1) / 2) * 1.1, -top + 0.3, 0); sc.add(grp); labels.push(f < 0 ? '足場に立つ' : `${f}f`); });
      cam.top = 1.6; cam.bottom = -0.9; cam.updateProjectionMatrix(); r.render(sc, cam); return labels;
    }
    if (name === 'pull') {
      // はしごの上端で体を引き上げる: はしごを 40 フレーム登ったあと、引き上げの何フレーム目か
      const labels = [], tick = [0, 3, 6, 9, 12, 15, 18, 24];
      tick.forEach((f, i) => { const h = makeHero(); h.rotation.y = Math.PI / 2; const B = { vy: 0, moving: false, walkPhase: 0, hammer: 0, swingT: 0, landT: 0, deadT: 0, facing: 1 };
        for (let k = 0; k < 40; k++) poseHero(h, { ...B, state: 'climb', climbPhase: k * 0.1, pullT: 0 }, 1 / 60);
        for (let k = 0; k <= f; k++) poseHero(h, { ...B, state: 'ground', climbPhase: 0, pullT: Math.max(0, 0.3 - k / 60) }, 1 / 60);
        h.position.x = (i - (tick.length - 1) / 2) * 1.1; sc.add(h); labels.push(`${f}f`); });
      r.render(sc, cam); return labels;
    }
    if (name === 'climb') {
      const labels = [], rungM = new THREE.MeshStandardMaterial({ color: 0x2aa0c8 });
      const tick = [0, 4, 8, 12, 16, 20, 24, 28];
      tick.forEach((f, i) => { const grp = new THREE.Group(); const h = makeHero(); h.rotation.y = Math.PI; grp.add(h); let y = 0;
        for (let k = 0; k <= 40 + f; k++) { y = (k - 40) / 60 * 1.4 + 0.6; h.position.set(0, y, 0.24); poseHero(h, { state: 'climb', vy: 0, moving: false, walkPhase: 0, climbPhase: y * 4.5, hammer: 0, swingT: 0, landT: 0, pullT: 0, deadT: 0, facing: 1, heroY: y, rungBase: 0.25 }, 1 / 60); }
        for (let k = 0; k < 8; k++) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.42, 8), rungM); r.rotation.z = Math.PI / 2; r.position.set(0, 0.25 + k * 0.3, 0); grp.add(r); }
        grp.rotation.y = -Math.PI / 2; grp.position.set((i - (tick.length - 1) / 2) * 1.1, -0.6 - (y - 0.6), 0); sc.add(grp); labels.push(`${f}f 体 ${(y).toFixed(2)}m`); });
      cam.top = 1.6; cam.updateProjectionMatrix(); r.render(sc, cam); return labels;
    }
    // 論理で状態を作る（右へ走る→離す、右→左の切り返し、ジャンプ）
    const g = core.createGame({ stage: 0, difficulty: 'easy', seed: 1 }); g.phase = 'play'; g.barrels.length = 0; if (g.boss) g.boss.timer = 1e9;
    for (let i = 0; i < 30; i++) core.step(g, {});
    const plan = name === 'run' ? [[1, 0], [1, 2], [1, 4], [1, 8], [1, 20], [0, 4], [0, 8], [0, 12]]
      : name === 'turn' ? [[1, 30], [-1, 1], [-1, 2], [-1, 3], [-1, 4], [-1, 6], [-1, 9], [-1, 20]]
      : name === 'stepturn' ? [[0, 30], [-1, 1], [0, 2], [0, 2], [0, 3], [0, 3], [0, 4], [0, 20]]   // その場の向き変え（左を一瞬だけ押す）: 足の踏み替え
      : [[0, 10], ['j', 1], ['j', 8], ['j', 12], ['j', 12], ['j', 12], ['j', 4], ['j', 6]];
    const heroes = [], labels = []; let tick = 0;
    // 各コマ: 指定の入力で指定 tick 進め、その状態のポーズを（表示と同じ向きの式で）1/60 秒ずつ追いかけて作る
    const h = makeHero(); let yaw = Math.PI / 2 - 0.5, yv = 0;
    const state = () => { const p = g.player; return { state: p.state, vy: p.vy, moving: p.moving, speedK: Math.min(1, Math.abs(p.vx) / 3), braking: !!p.braking, walkPhase: p.walkPhase, climbPhase: 0, hammer: 0, swingT: 0, landT: p.landT, pullT: 0, deadT: 0, facing: p.facing, groundH: p.state === 'air' ? Math.max(0, p.y - y0g) : 0, settle: settleT > 0 ? { k: settleK, t: 1 - settleT / 0.35 } : null }; }; const y0g = g.player.y;
    let runK = 0, settleK = 0, settleT = 0;   // 止まり際の余韻（world.js と同じ式）
    let jumped = false;
    for (const [inp, n] of plan) {
      for (let i = 0; i < n; i++) {
        const x = inp === 'j' ? 0 : inp; const jp = inp === 'j' && !jumped; if (jp) jumped = true;
        core.step(g, { x, jump: inp === 'j' && tick < 3, jumpPressed: jp }); tick++;
        { const p = g.player, sp = Math.min(1, Math.abs(p.vx) / 3); if (p.state !== 'ground' || (p.moving && !p.braking)) { runK = p.state === 'ground' ? Math.max(sp, runK - 0.05) : 0; if (p.state !== 'ground') settleT = 0; } else if (sp < 0.05 && runK > 0.5) { settleK = runK; settleT = 0.35; runK = 0; } settleT = Math.max(0, settleT - 1 / 60); }
        const p = g.player, turn = p.moving || p.state === 'air' ? Math.PI / 2 - 0.5 : 0.62, target = p.facing > 0 ? turn : -turn;
        { const dy = target - yaw; yv += (169 * dy - 26 * yv) / 60; const st = Math.max(-0.35, Math.min(0.35, yv / 60)); yaw += st; yv = st * 60; } h.rotation.y = yaw; h.userData.yawV = yv; poseHero(h, state(), 1 / 60);
      }
      const c = h.clone(true); c.position.set((heroes.length - (plan.length - 1) / 2) * 1.1, g.player.y, 0); c.rotation.y = h.rotation.y;
      // clone は userData を共有するが、姿勢（関節の回転）はコピーされる
      heroes.push(c); sc.add(c);
      const p = g.player; labels.push(`${tick}f v=${p.vx.toFixed(1)}${p.braking ? ' 踏ん張り' : ''}${settleT > 0 ? ' 余韻' : ''}${p.state === 'air' ? ' 空中' : ''}`);
    }
    { const y0 = heroes[0].position.y; heroes.forEach((c) => { c.position.y -= y0; }); } if (name === 'jump') { cam.top = 2.3; cam.updateProjectionMatrix(); }
    const floor = new THREE.Mesh(new THREE.BoxGeometry(N * 1.2, 0.05, 0.6), new THREE.MeshStandardMaterial({ color: 0x8a3a2a })); floor.position.y = -0.025; sc.add(floor);
    r.render(sc, cam);
    return labels;
  }, [name, O]);
  await page.evaluate((labels) => { document.querySelectorAll('.lb').forEach((e) => e.remove()); labels.forEach((t, i) => { const d = document.createElement('div'); d.className = 'lb'; d.textContent = t; Object.assign(d.style, { position: 'absolute', top: '6px', left: (i * 200 + 6) + 'px', width: '188px', textAlign: 'center', color: '#ffe9a8', font: '600 15px sans-serif' }); document.body.appendChild(d); }); }, labels);
  await page.screenshot({ path: join(here, 'progress', 'shots', `pose-${name}.jpg`), type: 'jpeg', quality: 82 });
  console.log(name, labels.join(' | '));
}
await b.close();
