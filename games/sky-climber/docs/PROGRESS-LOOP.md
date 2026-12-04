# 評価と改善の仕組み（Sky Climber VR）— Claude Code で運用

この作品は Claude（Claude Code のクラウドセッション）で制作しました。2026-12-05 に藤田さんの依頼（別チャット経由）で導入。

## 1 回ぶんの手順（約 30 分ごとに定期実行で起こされる）
1. `games/sky-climber/progress.json` を読み、いちばん点の低い観点を 1 つ選ぶ（同点なら上にあるもの。直前の回と同じ観点が 3 回続いたら次に低いものへ）
   - progress.json で `"waiting": true` の観点は実機確認待ちなので選ばない（結果をもらったら外す）
2. その観点の「10 点に上げる具体策」から 1 つ、30 分で終わる大きさの改善を実装する（自分の作品フォルダの中だけ）
3. 実際に操作して確かめる: scratchpad の `ev.cjs`（ソースを直接配信・キーボードで登る・撮影）や設定資料ページの撮影。scratchpad が消えていたら作り直す。`node --test tests/*.test.js` と `node tools/check.js` も通す
4. 撮った画面を見て厳しめに採点し直し、progress.json の該当観点（score・reason・plan）、updated、round、history を更新する。確かめられなかったことで点を上げない
5. コミットして作業ブランチ claude/quirky-heisenberg-yfx39d に push（`git pull --rebase` のあと）
6. 全観点が 10 点になったら、定期実行（Sky Climber 改善ループ A/B）を止める。耳・Quest 3・子どもの感想など実機でしか確かめられない点は「週末の実機確認」に書き、Claude だけで 10 点にはしない（＝実機確認の結果をもらうまでループは上限で頭打ちになる。全観点が「これ以上は実機確認待ち」になったら、定期実行を止めて報告する）

## 公開の決まり
- Netlify への公開は 1 日 1 回、日本時間の 17 時台だけ（使用量を抑えるため）。それ以外は GitHub への push まで
- 17 時台の回で、その日まだ公開していなければ公開する（`netlify-sites.json` の lastDeploy を見る・更新する）。Netlify コネクタが使えないときは公開せず、その旨を進捗ページの履歴に書く
