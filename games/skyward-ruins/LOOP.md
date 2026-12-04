# LOOP.md — 30 分ごとの自走の手順（定期実行がこのファイルを読んで動く）

## 毎回やること（1 回で 1 観点）
1. `git pull --rebase`（他作品のセッションも push する）
2. `web/progress.json` を読み、**いちばん低い観点**を 1 つ選ぶ。同点なら表の上にある方。
   ただし `blocked` に書いた「Unity のライセンスが無いと上げられない観点」（play2d・play3d・ui・stability・release）は、
   `webgl/` に Unity 成果物が無い間は飛ばして、次に低い観点を選ぶ。
   さらに、各観点の `claudeCap`（Claude だけで確かめて上げられる上限）に達している観点も飛ばす。
   全観点が上限に達していたら、何も変えずに「上限に到達・利用者の確認待ち（Unity ライセンス／週末の実機確認）」と短く報告して終わる。
   利用者から週末の実機確認の結果が届いたら、その内容で claudeCap を見直す。
3. その観点の「10 点に上げる具体策」から、1 回（約 25 分）で終わる改善を 1 つ実装する。
4. **実際に動かして確かめる**：素材を再生成（`node tools/gen-sprites.mjs` など）→ `cd core-tests && dotnet run`（209 項目以上が合格）→
   `dotnet bin/Debug/net8.0/CoreTests.dll preview ../tools/preview/sim` → `node tools/compose-frames.mjs` / `node tools/preview-models.mjs` で画面を撮り、画像を目で見る。
   Unity 側を触ったら `tools/compile-check` でコンパイル（エラー 0）。
5. 厳しめに採点し直し、`progress.json` の score・reason・plan・updated と `history` を更新（上がらなければ上げない）。
6. `GAME=skyward-ruins VARIANT=all node tools/build-game.js`（リポジトリのルート）→ `node games/skyward-ruins/tools/check.js dist` が全部 OK。
7. コミットして作業ブランチと main に push（main は `git pull --rebase` してから）。
8. **公開は日本時間 17 時台に 1 日 1 回だけ**：今が JST 17:00〜17:59 で、`progress.json` の `lastDeployJST` が今日でなければ、Netlify の deploy-site（サイト ID 63cf70d2-76cb-470f-be03-a99a0e46dfed）で公開し、`lastDeployJST` と HANDOFF.md の公開記録を更新。それ以外の時間は push まで。
9. 全観点が 10 点になったら、定期実行（2 本）を止める（update_trigger で enabled=false）。

## 守ること
- 作品フォルダ `games/skyward-ruins/` の外は変更しない。force push しない。
- 既存作品の再現はしない（独自デザインのまま改善する）。
- 耳で聞く音・Quest 3・子どもの感想は「週末の実機確認」に書き、Claude の判断で点を上げない。
