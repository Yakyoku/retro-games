// ゲームの今の状態（title / playing / paused / result と 2d / 3d）を <html data-sr-flow data-sr-mode> に書く。
// ブラウザでの自動確認（tools/webgl-smoke.mjs・webgl-shots.mjs）が、遊んでいる間だけの fps を数えるのに使う。
mergeInto(LibraryManager.library, {
  SR_SetPageState: function (flowPtr, modePtr) {
    var el = document.documentElement;
    el.setAttribute('data-sr-flow', UTF8ToString(flowPtr));
    el.setAttribute('data-sr-mode', UTF8ToString(modePtr));
  },
  // タブが隠れたか（前回の問い合わせ以降に 1 度でも）。隠れている間はブラウザが描画を止めて Unity の Update も来ないので、
  // 隠れた事実を覚えておき、戻って最初のフレームで 1 を返して消す。初回の呼び出しで visibilitychange を聞き始める
  SR_TakeHidden: function () {
    if (!Module['srVis']) {
      Module['srVis'] = 1; Module['srHid'] = document.hidden ? 1 : 0;
      document.addEventListener('visibilitychange', function () { if (document.hidden) Module['srHid'] = 1; });
    }
    // 今隠れているかは見ない（隠れたまま描画が続く場合に毎フレーム 1 を返して一時停止が解けなくなる。WebXR の没入中など）
    var h = Module['srHid'] ? 1 : 0; Module['srHid'] = 0; return h;
  },
  // 描画の画素とページの CSS ピクセルの比（テンプレートの devicePixelRatio は最大 2）。タッチのボタンの大きさを CSS ピクセルで決めるのに使う
  SR_PixelRatio: function () {
    var c = Module['canvas'];
    if (!c || !c.clientWidth) return 1;
    return c.width / c.clientWidth;
  }
});
