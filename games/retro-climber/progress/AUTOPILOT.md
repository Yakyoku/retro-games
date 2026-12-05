# 30 分ごとの自走の手順（鉄骨レスキュー）

この作品は Claude（Claude Code のクラウドセッション）で制作しました。定期実行（30 分ずらした毎時 2 本）が起こすたびに、この手順を 1 回だけ行う。

## 毎回の手順
1. `git pull --rebase origin claude/determined-archimedes-626izy`（リポジトリのルート）。`games/retro-climber/` の外は変更しない
2. `games/retro-climber/progress/progress.json` を読み、**いちばん低い観点を 1 つ**選ぶ（同点なら表の上の観点）。
   その観点の「10 点に上げる具体策」のうち、Claude だけで確かめられるものを 1 つ（30 分で終わる大きさ）実装する。
   「週末の実機確認」の項目（耳で聞く音・Quest 3 実機・子どもの感想など）は点数の根拠にしない
3. 確かめる: `node games/retro-climber/tools/verify.mjs --quick`（静的点検・ビルド・主要シーンの撮影・音と足滑りの測定・テストをまとめて実行）に加え、
   `node games/retro-climber/tools/shoot.mjs <関係するシーン>` で実際に操作して撮影し、撮った画像を見て効果を確認する（例外 0 件が条件）
4. 採点し直す（厳しめ。撮影で確かめられた改善だけを加点。具体策が尽きたら次の具体策を書き足す）。
   `progress.json` の `items`（点数・理由・具体策）、`updated`（日本時間）、`history` に 1 行追加
5. コミットして push（コミットの末尾に指定の Co-Authored-By と Claude-Session の 2 行）。`dist/` と `.netlify/` はコミットしない
6. **公開は日本時間 17 時台で、その日まだ公開していない（`deploys` に今日の日付がない）ときだけ**。
   公開の前に点検を通す（失敗したら公開しない）。全シーン（`verify.mjs`）は 25 分ほどかかるので、17 時台の最初の回（17:07）で始める。
   時間が足りないときは `verify.mjs --quick` に、その日の各回で撮影済み（例外 0）のシーンを合わせて判断してよい
   Netlify コネクタの deploy-site（siteId 155c607d-bc38-4f77-bf08-0ef548b0ae26）が返すコマンドをリポジトリのルートで実行し、
   公開版の `/progress.html` と `/` を確かめ、`deploys` に日時を追記して push。終わったら `.netlify/` を消す。
   Netlify が使えない（要認証など）ときは公開せず、`history` にその旨を書く。17 時台以外は GitHub への push まで
7. **全観点が 10 点になったら**、定期実行 2 本（CLAUDE.md の「自走」に ID）を delete_trigger で止め、`history` に記録する
