この作品は OpenAI Codex（クラウド）で制作しました。使用ソフトは Three.js、Node.js、Python、Chromium、FFmpeg です。

# 地球のまんなかへ
「かくれた世界たんけん」より。架空の探査艇で地下 6,371 km を旅する親子向けのブラウザゲーム。

作品フォルダで `npm ci && npm test && npm run build`。続いて `python -m http.server 3000 --directory dist` を実行して http://localhost:3000/ を開く。Quest の没入表示には信頼された HTTPS が必要。
進捗は progress/index.html、調整・実測記録は docs/NOTES.md を参照。

## あそびかた
タイトルで探検を始め、まず予想を選ぶ。マウスを長押しして進み、ソナーを撃つ。反応が返ったらサンプルを採取すると、その場の写真が図鑑に入る。装備を切り替え、必要に応じて早送りを使える。最後は中心から地表へ戻る。

- 素材の見本は gallery.html、音の試聴は sound-test.html、出典の一覧は tools/preview-facts.html。
- 親子のうち Quest は大人向け。HTTPS で同じ入口を開いて Quest 版を選び、「VR に入る」。断面模型が初期表示。B でメニュー、右トリガーで決定。
- 進行・図鑑は端末ごとに保存。端末間の同期は行わない。
- 共用ビルドを使う場合はリポジトリのルートで npm ci の後、GAME=earth-core VARIANT=all node tools/build-game.js。単独ビルドに使う Three.js の固定バージョンは作品側の package-lock.json に記録。
- 撮影は作品をポート3000で配信し、Python Playwright・Pillow・Chromium がある環境で node tools/shoot.js 6。1巡目の再撮影には Git タグ earth-core-v1-kit が必要。

## タブレットと観察道具
入口の「タブレットで遊ぶ」をタップ。「すすむ」で航行を始め、指で風景をなぞって舵を取る。詳しい操作と検査は [タブレット版](docs/tablet.md) を参照。

- 最初の層の「撮影」または採取済みの化石の図鑑からライトを左右に振る。
- 石灰岩・花こう岩・かんらん岩の試料を採取して図鑑を開くと、薄片模型を偏光ルーペで回せる。
- 図鑑またはメニューの受信機で、P波・S波と媒質を選んで聞き比べる。外核の観察窓では観測点と時代を変えられる。
- 帰還後の「わたしの地球断面図」は、自分で撮った各層の写真を使う。手動撮影がない層は採取時の写真が入る。
