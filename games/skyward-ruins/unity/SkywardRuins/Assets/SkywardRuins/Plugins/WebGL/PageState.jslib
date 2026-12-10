// ゲームの今の状態（title / playing / paused / result と 2d / 3d）を <html data-sr-flow data-sr-mode> に書く。
// ブラウザでの自動確認（tools/webgl-smoke.mjs・webgl-shots.mjs）が、遊んでいる間だけの fps を数えるのに使う。
mergeInto(LibraryManager.library, {
  SR_SetPageState: function (flowPtr, modePtr) {
    var el = document.documentElement;
    el.setAttribute('data-sr-flow', UTF8ToString(flowPtr));
    el.setAttribute('data-sr-mode', UTF8ToString(modePtr));
  },
  // 描画の画素とページの CSS ピクセルの比（テンプレートの devicePixelRatio は最大 2）。タッチのボタンの大きさを CSS ピクセルで決めるのに使う
  SR_PixelRatio: function () {
    var c = Module['canvas'];
    if (!c || !c.clientWidth) return 1;
    return c.width / c.clientWidth;
  }
});
