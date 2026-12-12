# PROGRESS_LOOP — 120 分ごとの自己改善（定期実行で毎回この手順）

この作品は Claude（Claude Code のクラウドセッション）で制作しました。進捗ページ: `progress.html`（データは `progress.json`）。

## 毎回の手順
1. `cd /home/user/retro-games && git fetch origin`。作業ツリーに変更がなく、`git diff --quiet HEAD origin/main -- games/twin-garden` なら `git reset --hard origin/main` で main に合わせて始める（作業ブランチへの統合コミットを pull --rebase すると古いコミットが再生されて衝突するため）。そうでなければ `git pull --rebase origin main`。`node_modules` が無ければ `npm ci`
2. `progress.json` を読み、**いちばん低い観点を 1 つ**選ぶ（同点なら表の上から）。「動き」（2026-12-09 追加、観点表 https://claude.ai/artifact/8PqWE1CzxLi3chGfXkALGD ）は `motion.items` の 32 項目のうちいちばん低い項目を直し、`node tools/motion-audit.mjs` で測り直して項目の点と平均（切り捨て）を更新する。根拠のない項目は 8 点まで。ただし「週末待ち」の観点（下記の上限に達しているもの）は飛ばす
3. その観点の「10 点に上げる具体策」から、1 回で終わる改善を 1 つ選んで実装する（終わっても Claude だけでできる作業が残っていれば続ける）。`games/twin-garden/` の外は変更しない。ゲームのルール・判定を変えたら試験も足す
4. 確かめる: 作品フォルダで `node --test tests/*.test.js` と `node tools/check.js`（どちらも合格が必須）。
   `VARIANT=all node tools/build.js && IWER_JS=<scratchpad>/iwer/node_modules/iwer/build/iwer.min.js node tools/eval-shots.mjs <scratchpad>/evalN` で実際に操作して撮影し、変えた場面の画像を自分の目で見る（IWER が無ければ scratchpad で `npm i iwer@2`）
5. 採点し直す（厳しめ。全観点を見直してよい。改善が画面で確かめられないなら点を上げない）。`progress.json` の `score`・`why`・`plan`・`updated` を更新し、`history` に 1 行足す
6. `CLAUDE.md` の判断ログに 1 行。コミットして、まず `git pull --rebase origin main` → `git push origin HEAD:main`（他作品と競合して拒否されたら pull --rebase して再試行）。
   次に作業ブランチ: `git push origin HEAD:claude/dazzling-cray-sfcy32`。rebase で書き換わって拒否されたら、force push はせず、
   `M=$(git commit-tree HEAD^{tree} -p HEAD -p origin/claude/dazzling-cray-sfcy32 -m "作業ブランチを main に合わせる")` → `git push origin $M:refs/heads/claude/dazzling-cray-sfcy32`（内容は main と同じ。main には押さない）
7. **公開（Netlify）は日本時間 17:00〜17:59 の回だけ**、かつ各サイト 1 日 1 回まで（`progress.json` の `lastDeploy` に日付を記録して判定）。それ以外の時間は GitHub への push まで。公開したら実 URL で起動とエラーなしを確かめる
   - 公開の前に、Netlify コネクタ（netlify-open-deployments）で各サイトの最新の公開日時を見る。今日（日本時間）すでに公開があれば公開しない。17 時台の公開は「キャットウォー 3D タワーディフェンス制作」のセッションがツイン・ガーデン（2D・VR）も含めてまとめて行うので、まだ済んでいなくても自分では公開せず、その時点の状況（各サイトの最新の公開日時）を日本語で報告する（重ねるとクレジットが余計に減る）
   - Netlify の認証切れを利用者に伝える前に、必ずコネクタの読み取り（netlify-open-deployments など）を実際に呼んで確かめる。読めるなら認証は有効なので、利用者に作業を頼まない
8. 全観点が 10 点（週末待ちの観点は上限）になったら、定期実行 2 本を削除して止め、その旨を報告する

## 週末待ちの観点（Claude だけでは 10 点にできない）
- 「音」は耳で聞かないと評価できないため、Claude だけの改善では **8 点を上限**とする。週末の試聴の結果を受けて 9〜10 点を付ける
- 12/8 の依頼で方針を変更: 人が確かめる項目は「週末の実機確認」に残すだけにして止まらない
- 12/12 の依頼で決まりを変更（3 回ルール）: **同じ観点で改善を 3 回くり返しても点数が 1 点も上がらなければ、やり方か観点の立て方が間違っていると判断し、視点・道具・測り方・手順を変えた別の方法に切り替える**。切り替えた内容は `progress.json` の `switches` と history に記録する。「10 点の条件」が人の確認だけになっている観点は、条件そのものを Claude が測れる形（自動測定の合格基準）に立て直すのも切り替えに含める

## 定期実行
- 12/12 から 120 分ごと（日本時間 1・3・5…23 時の 07 分）の 1 本 trig_01TMe96YmdecKWaGr5ddQfVH でこのセッションを起こす。毎時 37 分の trig_01PZzGWc7Xdrm6c5UeZv2zrG は止めたまま（消していない）。全観点 10 点で 2 本とも削除

## 10 点を保つ条件（12/12 の 3 回ルールで立て直した合格基準）
- 安定性 `node tools/stability-gate.mjs`・遊びの核 `node tools/core-gate.mjs`・ステージ `node tools/stages-gate.mjs`・ほかは `node tools/axis-gate.mjs <ui|feedback|controls|visual2d|visual3d|character|motion|sound>`（結果は docs/*-gate.json）
- 変更したら関係する観点のゲートを走らせ、不合格ならその観点を 9 に戻して直す。人が確かめる項目は progress.json の weekend
- 2026-12-12 に全 11 観点が合格（10 点）になり、定期実行は 2 本とも削除した
