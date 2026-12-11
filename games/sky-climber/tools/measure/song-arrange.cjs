// 曲の構成（225 回目）: モダン音源の面の曲を実時間で鳴らし、0.1 秒ごとにステムの音量を記録する。
// 旋律（lead）がループの何回目で休むか、切り替わりがループの頭（拍の頭）とどれだけずれるか、まったく同じ音が戻るまでの時間を測る
const { mount, launch } = require(process.env.SERVE || './serve-src.cjs');
(async () => { const b = await launch(); const page = await b.newPage({ viewport: { width: 640, height: 480 } });
  await page.addInitScript(() => localStorage.setItem('skyclimber-yk.v1.settings', JSON.stringify({ quality: 'light', markers: false })));
  const o = await mount(page); await page.goto(o + '/index.html'); await page.waitForFunction(() => document.body.dataset.screen === 'top', null, { timeout: 240000 });
  const song = process.env.SONG || 'climb2', loops = +(process.env.LOOPS || 4.6);
  const r = await page.evaluate(async ({ song, loops, LOG }) => { const A = __sky.audio; await A.unlock(); const t0 = performance.now(); while (!A.modernReady && performance.now() - t0 < 120000) await new Promise((r) => setTimeout(r, 500));
    A.music(song, { loop: true }); const w0 = performance.now(); while (!(A.song && A.song.stems && A.song.name === song) && performance.now() - w0 < 120000) await new Promise((r) => setTimeout(r, 200));
    A.setIntensity({ height01: 1, danger: false, oneHand: false, lives: 3, loops: {} });
    const S = A.song, L = S.length, log = [];
    while (A.ctx.currentTime - S.t0 < L * loops) { await new Promise((r) => setTimeout(r, 100)); const el = A.ctx.currentTime - S.t0; log.push([+el.toFixed(2), +(el / L).toFixed(3), +(S.stems.lead.gain.value * S.arr.lead.gain.value).toFixed(3), +S.arr.chords.gain.value.toFixed(3)]); }
    /* 旋律が 0.5 を下回った・上回った時刻（ループ何回目のどこか） */
    const edges = []; for (let i = 1; i < log.length; i++) { const a = log[i - 1][2] >= 0.5, c = log[i][2] >= 0.5; if (a !== c) edges.push({ to: c ? 'on' : 'off', t: log[i][0], pass: Math.floor(log[i][1]), offsetSec: +((log[i][1] - Math.round(log[i][1])) * L).toFixed(2) }); }
    const restShare = log.filter((x) => x[2] < 0.5).length / log.length;
    return { song, loopSec: +L.toFixed(2), bpm: S.bpm, edges, restShare: +restShare.toFixed(3), samples: log.length, ...(LOG ? { log } : {}) };
  }, { song, loops, LOG: !!process.env.LOG });
  console.log(JSON.stringify(r)); await b.close(); })();
