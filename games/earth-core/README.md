この作品は OpenAI Codex（クラウド）で制作しました。使用ソフトは Three.js、Node.js、Python、Chromium、FFmpeg です。

# 地球のまんなかへ
「かくれた世界たんけん」より。架空の探査艇で地下 6,371 km を旅する親子向けのブラウザゲーム。

作品フォルダで `npm ci && npm test && npm run build`。続いて `python -m http.server 3000 --directory dist` を実行して http://localhost:3000/ を開く。Quest の没入表示には信頼された HTTPS が必要。
進捗は progress/index.html、調整・実測記録は docs/NOTES.md を参照。
