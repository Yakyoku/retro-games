# AUTOLOOP — 30 分ごとの自走の手順

この作品は Claude（Claude Code のクラウドセッション）で制作しました。利用者の依頼（2026-12-04）で、30 分ごとにこのセッションを起こして改善を続ける。

## 毎回やること（1 回 = 1 観点）
1. `git pull --rebase origin main`（ほかの作品のセッションも push している）。`npm ci` が必要なら実行
2. `progress-data.js` を読み、**点数がいちばん低い観点を 1 つ**選ぶ（同点なら表の上にあるもの）。その観点の「10 点に上げる具体策」から、30 分で終わる大きさの改善を 1 つ行う
3. **実際に操作して確かめる**: `GAME=retro-digger VARIANT=all node tools/build-game.js`（ルートで）→ ヘッドレス Chromium で dist を開き（サーバーは立てず、Playwright のリクエスト差し替え）、デバッグの全滅キーに頼らず実際に操作して画面を撮る。
   `node tools/check.js` と `node --test tests/*.test.js` も通す
4. 撮った画面を見て**採点し直す**（厳しめに。見ていないことで点を上げない）。`progress-data.js` の score・reason・plan・updated・history を更新
5. commit して `claude/confident-dirac-88tlfo` と `main` に push（ルートの CLAUDE.md の約束）
6. **公開は日本時間 17:00〜17:59 の間だけ、1 日 1 回**。`progress-data.js` の `lastDeploy.date`（日本時間の日付）が今日でなければ、Netlify コネクタの deploy-site（siteId `142a4957-ffb6-45ed-bf0b-b5b7d60e1304`）が返すコマンドをリポジトリのルートで実行し（ルートの `dist/` を消してから）、
   本番 URL で進捗ページとゲームが開くことを確かめ、`lastDeploy` を更新して commit・push。できた `.netlify/` は消す（コミットしない）。それ以外の時間は GitHub への push まで
7. 全観点が 10 点になったら、定期実行「PUMP PATROL 自走（:07）」「PUMP PATROL 自走（:37）」を止める（list_triggers で探して delete_trigger）

## 決まり
- 変更は `games/retro-digger/` の中だけ。他の作品・ルートの設定は触らない
- 耳で聞く音・Quest 3 実機・子どもの感想は採点に混ぜず「週末の実機確認」に書く
- Netlify コネクタが認証切れで使えないときは公開せず、その旨を進捗ページの history と報告に書く

## 2026-12-05 18:28 の変更（持ち主の依頼: 待ち時間をなくす）
- 1 回の改善が終わっても、10 点未満の観点が残り、実機確認や持ち主の手が要らない作業があれば、ターンを終えずに次の改善へ進む
- ターンを終えるときは send_later で 5 分後に自分を起こす（定期実行の最短間隔は 1 時間で、5 分ごとの cron は拒否されたため）
- 1 時間ごとの定期実行 2 本（:07・:37）は、5 分後の起床が途切れたときの予備として残す。プロンプトの先頭は「前の回の作業が続いていればそれを仕上げる」
- 全観点が 10 点になったら 2 本とも止め、5 分後の起床も入れない。Netlify 公開は従来どおり 1 日 1 回・17 時台だけ
