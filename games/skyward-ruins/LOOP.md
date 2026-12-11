# LOOP.md — 2 時間ごとの自走の手順（定期実行がこのファイルを読んで動く）

## 毎回やること（1 回で 1 観点）
1. `git pull --rebase`（他作品のセッションも push する）
2. `web/progress.json` を読み、**いちばん低い観点**を 1 つ選ぶ。同点なら表の上にある方。
   2026-12-09 から「動き」（`motion.items`、対象外は除く）も候補に入れる。動きの根拠は `cd core-tests && dotnet run -c Release -- motion`（→ `web/motion-metrics.json`）で取り直し、根拠が数値で取れない観点は 8 点まで。
   Unity 成果物（`webgl/`）が無い間も**空回りしない**：Unity のビルドが要る観点でも、Unity なしで進められる改善
   （例: ui＝WebGL テンプレートのトップページ・設定画面のレイアウトを compile-check と Playwright で確認／stability＝Core テストの追加・長時間ボット・境界値・例外の洗い出し／
   release＝ドキュメント・CI スクリプト・公開ページの整備／play2d・play3d＝ボットの遊び方の解析で難度と手ごたえを数値で調整）を選ぶ。
   claudeCap に達している観点は、上限を超えるだけの新しい確かめ方（ツール・視点）がある場合に限り改善し、根拠があれば claudeCap を見直す。
   **同じ観点で改善を 3 回くり返しても点数が 1 点も上がらなければ**、やり方か観点の立て方が間違っていると判断し、視点・道具・測り方・手順を変えた別の方法に切り替える（例: 画面合成→ボットの統計、静的確認→長時間シミュレーション、作り手の目→遊ぶ人の目）。切り替えた内容は progress.json の観点の history（note に「方法の切り替え」）と plan に記録する（2026-12-12 藤田さんの依頼。それまでは「24 時間上がらなければ」）
   耳で聞く音・Quest 3・人の操作・子どもの感想は「週末の実機確認」に残すだけにして止まらず次へ進む。
3. その観点の「10 点に上げる具体策」から、1 回（約 25 分）で終わる改善を 1 つ実装する。
4. **実際に動かして確かめる**：素材を再生成（`node tools/gen-sprites.mjs` など）→ `cd core-tests && dotnet run`（209 項目以上が合格）→
   `dotnet bin/Debug/net8.0/CoreTests.dll preview ../tools/preview/sim` → `node tools/compose-frames.mjs` / `node tools/preview-models.mjs` で画面を撮り、画像を目で見る。
   Unity 側を触ったら `tools/compile-check` でコンパイル（エラー 0）と `python3 tools/ref-check.py`（名前で呼ぶ絵・モデル・音が実在するか。エラー 0）。
   難しさ・敵の配置を変えたら `cd core-tests && dotnet run -- curve` で 16 エリアの被弾数・クリア率を見て、急な壁や易しすぎる所がないか確かめる。列 same は「スクロール ±30 の範囲で被弾した種の数の最大」で、4/6 のように大きいときは種が違っても同じ場面で当たっている（hits は 1 つの場面を何本も数えている）。その場面は `CURVE_DETAIL=1`（被弾の瞬間の自機・敵・弾、クリアできなかった種）と `CURVE_FIRE=<エリア番号>`（撃った位置と撃った敵）で調べる。
   画面の配置を変えたら `node tools/touch-layout.mjs`・`node tools/ui-fit.mjs`（文字の大きさと設定の見える行数。タイトルから開いた設定も）・`node tools/vr-comfort.mjs 0.0045 0.70 0.70 45`・`node tools/vr-hud.mjs`（VR の UI が盤面に隠れないか）・`node tools/cam3d-fit.mjs new`・`node tools/title-card.mjs`（タイトルの重なりと守り手紹介カード）・`node tools/menu-header.mjs`（メニュー見出しのはみ出し）・`node tools/hud-fit.mjs`（2D の HUD の重なり）・`node tools/menu-rows.mjs`（メニュー行の文字のはみ出し）・`node tools/template-fit.mjs`（読み込みページで注記と「はじめる」が見えるか）・`node tools/template-flow.mjs`（読み込みページの流れとエラー表示）。画面の文言を変えたら `python3 tools/font-check.py`（足りない文字があれば `python3 tools/fetch-font.py`）。毎フレーム動く処理（Update・Draw・Hud.Tick など）を変えたら `python3 tools/alloc-check.py`（GC の元になる書き方が 0 件か。意図して残す行は `// alloc-ok: 理由`） ・Unity のクラス（MonoBehaviour・ScriptableObject）を足したり動かしたら `python3 tools/unity-names-check.py`（クラス名とファイル名が同じか。違うと保存で参照が消える） ・Unity の C# を変えたら `python3 tools/comment-code-check.py`（行の途中のコメントの後ろにコードが入り込んで実行されていない所が 0 件か）・Unity のビルドが出来たら CI の成果物 skyward-ruins-webgl を展開して `node tools/webgl-shots.mjs <dist> <出力>`（タイトル・設定・3D・一時停止・2D を実際に操作して撮影、fps とエラーも記録）・`SCENES=strip2d,strip3d node tools/webgl-shots.mjs <dist> <出力>`（撃ちながら切り返して 16 枚ずつ連続撮影、動きの流れを見る）・`SCENES=xr`（偽の navigator.xr で VR 開始・断られたときの案内・VR 専用設定を確認）・`SCENES=xrvr`（偽の XRSession を受け入れて VR のフレームループ・両眼の描画・VR の一時停止を確認）・`SCENES=touchfit DSF=2 node tools/webgl-shots.mjs <dist> <出力> 1180x820`（画面の大きさと画素比を変えてタッチのボタンの大きさ・位置を撮る）→ `python3 tools/touchfit-measure.py 1180x820 <出力>/touchfit.png`（画像からボタンの中心と半径を測り、計算とのずれが 4px 未満か）・`SCENES=xrvrpad`（偽のコントローラーで左スティックの移動と右トリガーの対空を確認）・`SOAK_MIN=8 node tools/webgl-soak.mjs <dist> <出力.json>`（長く遊ばせてタイトル⇔ゲームを往復し、WebAssembly・JS ヒープ・DOM の数とエラーを 15 秒ごとに記録。増え続けないか）・`node tools/webgl-move-latency.mjs <dist> <出力.json>` → `python3 tools/move-latency-measure.py <出力.json>`（矢印キーから自機が画面で動き出すまで。左上の印で計測側の遅れを較正）・`node tools/webgl-audio-mix.mjs <dist> <出力.json>`（実際に出る音のピーク・RMS・音割れ）・`node tools/webgl-audio-latency.mjs <dist> <出力.json>`（撃つ操作から発射音の開始までの遅れ。RATE=4 で遅い端末）・`node tools/webgl-profile.mjs <dist> <出力.json>`（CPU 4 倍で時間の内訳：描画・ゲーム本体・WebGL・音・GC）・`MENU="ArrowDown,Enter" SEC=8 node tools/webgl-record.mjs <dist> <出力>`（タイトルのメニューをキーで操作してから遊ぶ様子を連続撮影。POST= で録画の後のキー（結果→タイトル→ハイスコアなど。wait:ミリ秒・blur/focus・hide/show も可）。最後のキーの直前も保存。キーを取りこぼすなら WAIT=900。上キーは先頭から末尾へ回る）・`node tools/verify-next-build.mjs <dist> <出力>`（12/10〜11 のビルド待ちの直しをまとめて確認。2D の一時停止メニュー・一時停止のボタン・マウス操作・設定の ◀・撃ちながらのゲームオーバーで結果を読めるか は自動で合否、操作練習・コックピット・3D の一時停止は画像を目視。旧ビルド run48433810254 では自動 5 件とも不合格＝検出できることを確認済み）・`RATES=1,4,4,6 node tools/webgl-smoke.mjs <dist> <出力.json>`（遊んでいる間だけの fps と引っかかりの時刻。ゲームは <html data-sr-flow> で状態を知らせる） がすべて合格。
5. 厳しめに採点し直し、`progress.json` の score・reason・plan・updated と `history` を更新（上がらなければ上げない）。
6. `GAME=skyward-ruins VARIANT=all node tools/build-game.js`（リポジトリのルート）→ `node games/skyward-ruins/tools/check.js dist` が全部 OK。
7. コミットして作業ブランチと main に push（main は `git pull --rebase` してから）。
8. **Netlify への本番公開はこのセッションでは行わない**（公開は 1 日 1 回・日本時間 17 時台に、キャットウォー3D のセッションがまとめて行う。2026-12-08 藤田さんの依頼）。push まで。
9. 全観点が 10 点になったら、定期実行（12/12 から日本時間の偶数時 33 分の 1 本＝2 時間ごと。毎時 37 分の方は 12/10 から停止中）を止める（update_trigger で enabled=false）。
10. Unity のビルド確認は藤田さんの UNITY_PASSWORD 登録し直し待ち。登録の連絡があれば CI を動かして結果で採点し直す。報告は不要（朝夕 6 時にまとめ役のセッションが集める）。

## 守ること
- 作品フォルダ `games/skyward-ruins/` の外は変更しない。force push しない。
- 既存作品の再現はしない（独自デザインのまま改善する）。
- 耳で聞く音・Quest 3・子どもの感想は「週末の実機確認」に書き、Claude の判断で点を上げない。
