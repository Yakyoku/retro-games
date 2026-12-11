# CLAUDE.md — 月影の魔城（games/tsukikage-castle/）

この作品は Claude（Claude Code のクラウドセッション）で制作しました。決定事項・判断ログ・未解決をここに残す（次のセッションはまずこれを読む）。

## 目的
1985 年アーケード版『魔界村』の怪奇性・ユーモア・明快なアクションを参考にした**非公式の新規作品**を、
2D Web 版（デスクトップ・タブレット・スマホ）と 3D / VR Web 版（通常ブラウザの三人称 3D ＋ Quest 3 WebXR）で作る。
原作のキャラクター・絵・楽曲・面構成は再現しない。対象は大人（PROCESS.md §9 は適用しない）。

## 公開
- 2D: https://tsukikage-castle-2d-yk.netlify.app/ （siteId f7dd0e85-bb71-4150-a786-9bc26467a661、GAME=tsukikage-castle・VARIANT=2d）
- 3D/VR: https://tsukikage-castle-vr-yk.netlify.app/ （siteId dde0b43c-dd8c-484a-ae7b-a38107ee54fd、GAME=tsukikage-castle・VARIANT=vr）
- 更新: Netlify コネクタ deploy-site（上の siteId）が返す npx コマンドをリポジトリのルートで実行
- 復帰点: checkpoint/tsukikage-castle-<名前> ブランチ（タグは push できない）

## 構成の要点
- `shared/core.js` が唯一のゲームロジック（60Hz 固定・決定的・描画に依存しない）。2D と 3D はこれを描くだけ
- `shared/stages.js` の Builder でタイル格子（0 空・1 固い・2 片側足場・3 はしご・4 溶岩・5 水）と敵・アイテム・移動床・炎の柱・中間地点・ボスの間を組む
- `tools/reach.js` が実際の core で到達探索 → ステージを直したら必ず `node tools/reach.js` と `node --test tests/*.test.js`
- 画面遷移・メニュー・保存・入力は `shared/app.js`（2D/3D 共通）。HUD・メニューは `shared/ui.js` が Canvas に描く（3D 通常は重ね、VR は板に貼る）
- 骨格ポーズは `shared/anim.js`（2D の art.js と 3D の models.js が同じポーズを使う）。歩幅 STRIDE = 4·脚長·sin(振り幅 RUN_A) で足が滑らない（RUN_A は 2026-12-10 に 0.62→0.767、STRIDE 1.67→2.0u）

## 判断ログ
- 2026-11-12 依頼文に作品フォルダの指定が無かった。ルート README の「gothic-platformer / ASHEN KNIGHT」枠は別セッションの予定作と衝突しうるので、新しいフォルダ `games/tsukikage-castle/` にした
- 2026-11-12 Unity Editor・ライセンスがコンテナに無いことを確認し、依頼書の切り替え条件に従い Web 構成（Canvas 2D ＋ three.js r187 WebXR ＋ Web Audio）にした。依存の追加なし
- 2026-11-12 TypeScript は導入しなかった（リポジトリ共通の「ビルド不要・CDN なし」構成を優先）。型検査は未実施として記録
- 2026-11-12 原作の録音・楽曲は参照も同梱もしない。全曲・全効果音を新規に作った（原音忠実モードなし）。制作者は音を聴けないため聴感確認なし
- 2026-11-12 音源は VOIDBLOOM の自作 FM 音源を複製し、矩形波 3 声を追加、残響を削除（依頼書の「過剰なリバーブを加えない」）
- 2026-11-12 ステージの寸法は跳躍性能（頂点 1.69u、水平 3.0u）から逆算し、到達探索で全ステージ「無傷・通常操作」でボスの間まで行けることを確認。最初の版は塔の段差 +3u・穴幅 6u などで到達不能だったのを直した
- 2026-11-12 稼ぎ防止は「中間地点を通った時点の得点・撃破記録・取得記録の写し」に戻す規則で一貫させた。湧く亡者は区間ごとの上限付き、湧いた敵は武器を落とさない
- 2026-11-12 3D はキャラクターを z=0 の面で動かし、地形は奥行き 2.6u の箱。VR では箱庭の 4 面を材質ごとの切り抜き面で切る（renderer 全体の切り抜きだとコントローラーまで切れるため）
- 2026-11-12 Quest の負荷: 静的な飾りを材質ごとに結合（描画回数 334 → 削減）、点光源は 3 つを近い光源へ割り当て
- 2026-11-12 検証で見つけて直した不具合: 短いキー入力の取りこぼし（tapped で 1 フレーム保持）、ポーズを開いた Start が押し直し扱いになりポーズが点滅（releaseAll で押下中扱いに）、難易度変更でメニューのカーソルが先頭に戻る、VR のレーザーが無効な項目を選ぶ・スティックの選択を上書きし続ける、無敵デバッグで穴から天井へ戻る

- 2026-11-12 main への反映は、履歴を書き換えない merge（origin/main を開発ブランチへ統合 → main へ早送りで push）で行った。強制 push はしていない

### 2026-11-12 30 項目の改善（藤田さんの iPad の画面写真から）
依頼: タッチの丸が大きすぎて邪魔・画面をもっと広く使う・キャラクターをプロが作ったような滑らかなものに。
- タッチ（1〜6）: 大きさを画面の短い辺に合わせる（--u = 11vmin、46〜76px）。スティックは触れた場所に出て、離すと薄い目印だけ。ボタンは半透明・押すと縮む。
  ポーズは右上の角（他のボタンと重ならない）。背の低い画面は小さめの配置。HUD は右上のポーズボタンの分をあける
- 全画面（7〜9）: 16:9 の黒帯をやめ、画面の形に合わせて見える範囲を広げる（最低 24×13.5u、最大 32×18u。背の低い画面は 15% 寄せる）。
  core に setView を追加し、敵の出現・カメラ・弾の消去も見える範囲に合わせた（端での急な出現を防ぐ）。カメラの先読みを滑らかに
- 騎士（10〜17）: play2d/figures.js で作り直し。先細りの丸い手足、曲面の胸当て・草摺・3 枚重ねの肩当て・膝と肘の当て・籠手・板の靴、
  3 段の陰影＋月光の縁取り＋鏡面の光、面頬とのぞき穴・鶏冠・鋲・ばねで揺れる 3 本の羽根、7 点の鎖で揺れるマント（体の前へは回らない）、
  状態の切り替えをポーズの補間でなめらかに、鎧なしは上着のしわ・揺れる髪・驚いた顔
- 魔物（18〜22）: 8 種を同じ描き方で作り直し（亡者のあばらと顎、骸骨の骨の形と顎、夜魔の膜の翼と尾、牙獣・術者・跳ね鬼・鉄塊鬼・石像）。
  ボスは別のキャンバスに描いて月光色の影絵を左上にずらして重ね、縁を光らせる（予告の線が出る間は直接描く）
- 効果（23〜27）: 接地の影、着地・振り向き・足音の土煙、投げた武器の軌跡、命中の輪と放射線、テーマごとの漂う粒子（蛍・火の粉・しずく・塵）
- 環境（28〜30）: 地面の上端の面取りの光と揺れる草、画面下の手前の暗い影、火・溶岩・松明の暖色の光

### 2026-11-12 自己点検による 10 項目（プロの 2D アクションの水準と比べて最も見劣りする所から）
1. ボス 6 体を新しい描き方で作り直し（play2d/bosses.js）: 墓守の頭巾・つぎはぎ・鬼火のランタン・錆びたシャベル、魔女の乱れ髪と曲がった帽子と裂けた裾、
   沼獣の膜の背びれ・ぬめり・飛び出た目・ひげ、守護者の 3 段の羽根、炎騎士の溶岩の割れ目と燃える剣、魔城の主の赤い裏地・骨の冠・多眼・渦巻く宝珠
2. 地面を「描いた地形」に: 6×6 タイルの区画ごとに焼いて使い回す（最大 80 区画）。深さで暗くなる継ぎ目なしの塗り、埋まった石・根・骨・結晶、
   煉瓦の段（城のテーマ）、張り出す縁と月光、横の内側の影、下の庇と垂れる根、木目と釘の板、縄で結んだはしご
3. 小物: 墓石（3 形・苔・ひび・刻んだ十字・台座・月光の縁）、錆の柵
4. 背景の奥行き: 近景の層（中景を拡大して暗く塗り直す。壁で埋まるテーマには使わない）、霞の帯、回る月光の筋、月の前を流れる雲
5. 動きの誇張: 騎士は上昇で縦に伸び着地でつぶれる、被弾した敵がのけぞる、倒した敵は霊の炎になって昇る
6. 色調: 上は冷たく下は暖かいグラデーションを焼き込み
7. 武器・アイテム（play2d/fx.js）: 木目の柄と鋼の穂先、斧の回転の残像、本物の炎、金具の宝箱、光の柱の中の壺の武器、鎧
8. 敵の攻撃: 芯・光輪・尾の弾、渦の魔法弾、ジグザグの雷、ゆらぐ光線、破片が飛ぶ衝撃波、水滴
9. HUD: ゴシック調の飾り枠（角の菱形）、数え上がる得点、拾った物・中間地点・鎧破壊の知らせ、飾り付きのボス体力帯
10. タイトル: 丘で月を見上げる騎士（揺れるマントと羽根）、流れる霧、彫り込んだ金属の題字と金の飾り線、項目の飾り枠

### 2026-11-13 アーケード水準化（藤田さんの依頼: キャラクターと音が安っぽい）
見立て: 安っぽさの根は「なめらかなベクター絵＋グラデーション＋太い輪郭」（ブラウザの Flash 風）。1985 年のアーケードの質感は
「限られた色数のドット絵」。そこで世界の描き方そのものを変え、その上でキャラクター・動き・音を詰めた。
- 背景（30）: ①世界を 1 タイル約 24 ドットの低解像度で描き整数倍に拡大（ドットがにじまない）②11 段階の色の丸め ③弱い 4×4 網点 ④走査線（任意）
  ⑤設定「表示: ドット絵／なめらか」「網点」「走査線」⑥瞬く星 ⑦流れ星 ⑧月を横切る蝙蝠の群れ ⑨稲光（魔城・塔・村）⑩遠景の影絵の月光の縁
  ⑪中景の影絵の月光の縁 ⑫壁の松明（揺らぐ炎と光）⑬下がる鎖の揺れ ⑭はためく旗（城塞は赤・魔城は紫）⑮地下墓所と塔の蜘蛛の巣 ⑯墓の蝋燭
  ⑰溶岩の陽炎 ⑱溶岩の火の粉 ⑲水面に映る月 ⑳水面の波紋 ㉑地面を這う霧（墓地・洞窟・魔城）㉒ボス戦の赤い空 ㉓最終形態はさらに濃く
  ㉔ステージ開始の明転 ㉕クリア後の暗転 ㉖死亡時の暗転を深く ㉗輪郭は最低 1 ドット ㉘ドット表示では地形の区画を低解像度で焼く（軽い）
  ㉙HUD と文字は実画素のまま（にじまない）㉚画面情報に世界の解像度と倍率を表示（?debug=1）
- キャラクター（30）: ①頭を 1.27 倍（アーケードらしい頭身）②肩当てを大きく ③のぞき穴の光が脈打つ ④待機で辺りを見回す ⑤鎧なしは震える
  ⑥投げは大きく振りかぶって振り抜く ⑦被弾は白く光ってから赤く引く ⑧牙獣の鼻息 ⑨溜め中は鼻息が速く ⑩術者の魔法陣（回る二重の輪と星形）
  ⑪跳ね鬼の喉袋 ⑫鉄塊鬼の呼吸の湯気 ⑬石像の煙 ⑭夜魔のまばたき ⑮亡者の目のまたたき ⑯ボスの呼吸 ⑰振り向きは横幅をつぶして返す（騎士）
  ⑱同（魔物）⑲魔物の出現は弾むように ⑳拾い物の出現も弾む ㉑走り出しの前傾 ㉒急停止の後傾 ㉓上昇で伸び着地でつぶれる（前回から継続・強化）
  ㉔マントの計算を 6 回に（低い FPS でも暴れない）㉕ドット表示で輪郭が途切れない ㉖網点で鎧の陰影が当時の色数に ㉗被弾ののけぞり（継続）
  ㉘霊の炎（継続）㉙ボスの月光の縁（継続）㉚待機の呼吸と見回しが他の個体と同じ拍子にならない
- 動きの滑らかさ（30）: ①撃破の瞬間の静止（通常 0.04 秒・強敵 0.07 秒）②鎧破壊 0.09 秒 ③ボスの隙への命中 0.035 秒 ④ボス撃破 0.28 秒
  ⑤カメラを臨界減衰のばねで追従 ⑥カメラは論理カメラから最大 1.2u 以内（プレイヤーを見失わない）⑦揺れを周期の違う正弦の和に ⑧揺れの強さを指数で減衰
  ⑨粒子（火花）は減速しながら散る ⑩得点の数字は弾んでから昇る ⑪知らせは上から降りる ⑫ステージ名の帯は横から滑り込む ⑬メニューの選択帯が滑る
  ⑭ボスの体力は白い帯が遅れて縮む ⑮ポーズの暗幕がふわっとかかる ⑯明転・暗転 ⑰〜㉚ 上の背景・キャラクターの動き（松明・鎖・旗・霧・波紋・陽炎・
  蝙蝠・星・流れ星・まばたき・呼吸・振り向き・出現の弾み・前傾後傾）はすべて実時間で動き、FPS に依存しない
- 音（20）: ①矩形波を帯域制限（PolyBLEP）して耳に刺さる折り返しを除去 ②旋律の矩形波を 2 本重ねて少しずらす（厚み）③ビブラートは長い音だけ遅れて深く
  ④旋律に拍子の合った短いエコー（当時の作曲技法）⑤8 小節ごとのドラムのフィル ⑥対旋律のない曲に和音の 3 度・5 度の対旋律を自動で付加
  ⑦打楽器を 16kHz で作り直し（打撃音つきのバスドラム、胴と響き線のスネア、金属的なハイハット、クラッシュ）⑧12.5% の細い矩形波の音色を追加
  ⑨出力の低域カット 30Hz ⑩高域を 3dB 和らげる ⑪軽いコンプレッサーと持ち上げ ⑫鎧破壊・死亡・ボス撃破の瞬間だけ曲を下げる
  ⑬ポーズ中は曲を下げる ⑭連続する投擲・命中・敵弾の音を ±1 半音揺らす ⑮鎧破壊に高い金属の鳴りを重ねる ⑯咆哮を 2 層に ⑰矩形波の左右の広がり
  ⑱効果音の音程ずらしを音源側で対応 ⑲ScriptProcessor の予備経路も同じ処理 ⑳全曲・全効果音の NaN・音量・ループのテスト合格

- 2026-12-05 定期改善のルール変更（藤田さんの指示）: 最低点の観点が「週末の耳・実機確認待ち」だけで点が上がらないとき（音・VR）は飛ばして次に低い観点を直す。Netlify 公開は案A（キャットウォー3D のセッションが日本時間 17 時台にまとめて公開）になり、このセッションは GitHub への push まで。報告は日本語

- 2026-12-05 騎士（鎧あり）をドット絵に（play2d/pixelknight.js）: 兜・胸当て・肩当て・籠手・靴は手で置いた部品、手足とマントは骨格の関節に沿ってドット塗り、全体に 1 ドットの輪郭。設定「騎士の絵」でベクターに戻せる（save.knightArt）。パレットの 0 番は '.'（透明）に固定すること（数字のキーが先に並ぶ）

- 2026-12-05 区画の目印（shared/landmarks.js。2026-12-05 に play2d から移した: VR 版の公開物には play2d が入らないため）: 各ステージ 3 つを地形より奥に描く（backExtras から呼ぶ）。足元は groundY（下から埋まったタイルの上端）。地下墓所の上や水路の上は避けて置いた（村の目印は地上の両端、洞窟は地面のある島）。ドット表示の空は不透明度 0.9 で描いて印にし、印の残る画素だけ網点を弱める（render.js quantize）
- 2026-12-05 目印のドット絵化（landmarks.js pixelize）: 目印を 240×180 の作業板（1u=12 ドット）に描き、輝度 105 未満の画素だけを輪郭・月明かり・陰・素材で置き直す。目印ごとに作業板を持ち 1/15 秒ごとに描き直す。キャラの絵＝ベクターのときは従来の影絵。遠景の動きは ambience.js farMotion（drawSky の far 層の直後）
- 2026-12-05 3D の描画命令: 騎士は buildKnight の最後で mergeKnight（鎧／服の切り替えの組ごとに、骨・素材が同じ部品をまとめる。parts から参照される物は残す）。部品を 1 個ずつ Group に入れると親が別になりまとめられないので、回転は部品に焼き込む（守護者の羽根）。小さな部品（半径 0.09 未満）は影を落とさない。tests/models3d.test.js が部品数の上限を見張る
- 2026-12-05 3D の地形: 固い地形は buildTerrain で 24 列ずつの区画（BufferGeometry）にし、見える面だけを作る（背面・隣と接する面は作らない）。質感は stoneAtlas（岩肌｜上面を横に並べた 64×32 のドット絵、NearestFilter）1 枚、下面は頂点の色で暗くする。区画は userData.dynamic で mergeStatic から外す（まとめると画面外を省けず、頂点の色も消えて真っ黒になる）。VR の手元の表示は移動の手の grip に付けた板（wristTex/drawWrist、内容が変わったときだけ描き直し、毎フレーム目の方へ lookAt）
- 2026-12-05 2D のボスのドット絵: drawBossLit でドット表示（knightArt !== 'vector'）のときだけ、play2d/pixelboss.js の 24 ドット／単位の板（9×9 単位）に描いて pixelizeBoard（縁の網点・明るさ 8 段・1 ドット輪郭）してから bossCv へ拡大して貼る。1 秒 30 回だけ描き直す。予告の線を盤面に直接描く状態（sweepWind/diveWind）と図鑑はベクターのまま
- 2026-12-05 ドット表示の色の丸めは play2d/glquant.js（WebGL の 1 パス）。式は render.js の quantize（CPU）と同じで、WebGL が無い・失われたら CPU に戻る。GPU のときは低解像度キャンバスを willReadFrequently なしで作る（読み戻さないので GPU に置いたまま）。?quant=cpu で CPU に切り替えて比べられる。式を変えるときは両方を直すこと
- 2026-12-05 魔物のドット絵は play2d/pixelenemy.js（騎士と同じ作り方・関節の式はベクター版と同じ）。figures.js の ENEMY.<種類> の先頭で pixOn なら PIXEL_ENEMY を呼ぶ。pixOn は render.js が毎フレーム save.knightArt（設定名は「キャラの絵」）から決める

- 2026-12-05 ボスの登場は shared/anim.js の bossIntro(type, introT)（2D は drawBossLit の最後の貼り付けを足元中心に動かす・clip で足元より下を隠す・introFX で飾り、3D は poseBoss の後で group を動かす）。introT は core が bossIntro 中に毎 tick 入れる描画専用の値（ロジックは読まない、登場後は -1）。沼獣はふだん水の中で描かないので、登場中だけ描く

- 2026-12-05 待ち伏せ（stages.js の ambush(x0, x1, y, waves, reward)、core の updateAmbush/ambushWalls/spawnWave）: 囲いの中で接地すると 0.7 秒の予告後に波を出す。囲いの敵は e.amb（0 もありうるので == null で判定）、home は術者の出現位置のため残すが眠らせない。突破は g.killed に "amb<番号>" を入れる（中間地点の写し・死亡で戻る）。reach.js の replay は撃たないので noAmbush（待ち伏せの突破は tests/core.test.js の別の試験で撃って確かめる）

- 2026-12-05 難しさの曲線は tools/difficulty.js（到達探索の操作列を敵ありの無敵で再生し、撃たない走者が敵・弾・炎の柱に触れた回数／分を数える）。tests/core.test.js の到達の試験が「後のステージほど上がる」を見張るので、敵を足し引きしたら node tools/difficulty.js で確かめる

- 2026-12-05 魔城の主の形態ごとの攻撃: 1＝summon/ringWind/boneWind、2＝quakeWind/warpOut/ringWind、3＝hellWind/ringWind/sweepWind/warpOut（core の lord）。予兆の色（anim.js BOSS_TELL）と音（sfx.js BOSS_CUE）は「同じ合図＝同じ色」の試験があるので、新しい溜めを足すときは既存の組から選ぶ。冥府の火柱の安全な輪は eshot の mark に safe: true（当たり判定なし）

- 2026-12-05 縦長の画面: ui.js draw で rect.h > rect.w*1.15 なら s を 1080×1920 基準にし this.portrait を立てる（操作説明は図を縦 3 枚・art の高さ 3.6 倍、図鑑は説明を上に。2D の絵の位置は render.js drawZukan が同じ条件で決める）。説明の行（info）は枠の幅で折り返す。タイトルの項目は limT（下の案内より上）に収まるよう行の高さを詰める

## 未解決・未確認
- Quest 3 実機・50 インチ 4K 実機・GPU 付き環境での性能と見え方は未確認（headless は SwiftShader の CPU 描画）
- 聴感確認・原音比較は未実施
- 自動操作で全ボスを全武器で倒せることは確認済みだが、人が通しで遊んだ難易度の手応えは未確認
- 2D の絵は手続き的なベクター描画で、ドット絵のような描き込み密度は無い。プロの制作水準に達しているかは評価していない
- 3D のキャラクターは簡素な部品の組み合わせ（スキンメッシュではない）

### 2D の描画の重い所（2026-12-05 計測）
- 区間ごとの実測で、空（drawSky）は 0.1〜0.4ms・量子化 0.1〜0.4ms・UI 0.2ms と軽い。重いのは背景の目印のドット化（shared/landmarks.js の pixelize）とドット絵の魔物（play2d/pixelenemy.js の poly）だった。
- pixelize は位置だけで決まる係数を `pixTable`（テーマ・大きさ・ox ごとに 1 回）へ。係数は Float64Array（Float32 だと 1 段ずれる画素が出る）。STILL_LANDMARKS の目印は 1 回描いたら描き直さない。
- poly は行ごとに交点を求めて偶奇で塗る（判定の式は従来と同じ）。両方とも書き換え前の出力の指紋（sha1 先頭 16 桁）をテストで照合しているので、絵を変えたら指紋を更新すること。

### ボスの手置き部品（play2d/bossparts.js）
- bosses.js の絵の中で `anchor(ctx, b, '名前')` を呼ぶと、ドット表示のとき（render.js が b._anc = {} を用意した時だけ）その時点の変換行列を覚える。pixelizeBoard(cv, b) がドット化の後に BOSS_PARTS[type][名前](b) の部品を最近傍で貼る。
- 部品の座標: 1 ドット = 1/24u、rows は右向き・上の行から。ax, ay はアンカーの原点に重なるドット（ay は上向きのドット数。原点より下の部品は負）。
- 今あるのは墓守の face（普段／溜め・突進の怒り顔）と blade、魔女の face（詠唱で目が紫）と hat（同じアンカーに 2 つ。貼る順は BOSS_PARTS の並び）、魔王の face（左半分の行＋鏡写し。目は形態ごとに絵と同じ座標へ後から置く）、沼獣の eye と mouth（口を開けている間は null＝貼らない）、番人の face（鏡写し）、炎騎士の helm と sword。部品の関数が null を返すとその状態では貼らない。mk は行の右を '.' で埋める。ベクター表示・図鑑・3D には影響しない。

### 騎士の決めコマ（play2d/pixelknight.js）
- knightPose が P.runK（走りの半周期の位置）と P.throwE（投げてからの秒）を返す。bootKind(P, leg) が蹴り出し＝'toe'・接地＝'heel'・それ以外 'flat' を選び、靴の部品を差し替える。
- keyFX は輪郭の後に置く飾り: 蹴り出しの土ぼこり（runK 0.68〜0.88、後ろへ伸びた脚）と、振り抜きの弧の残像（throwE 0.03〜0.1、肩を中心に溜めの角度 3.0 から今の腕まで）。空いた画素にだけ置く。

### 塔の窓（play2d/render.js の中景 tower）
- 窓は壁の板を destination-out でくり抜き、窓の中（clip）に夜空・星・遠い灯台の塔・灯・光の帯を描いてから、石の枠・十字の桟・窓台を手前に描く。光の角度と灯台の位置は窓ごとに rr() で変わる（決定的）。
- ambience.js の塔の灯台の光は帯を太く明るくした（壁に隠れるので、見えるのは壁のない所だけ）。

### かすめた弾（shared/core.js の checkPlayerHazards）
- 当たり判定の箱を上下左右 0.45u 広げた箱に初めて入った弾に s.grazed を立て、'graze' {x, y, kind} を出す（無敵中・当たった時は出ない）。音は AUDIO_EVENTS.graze、絵は 2D の render.js（短い光の筋＋小さな閃光）と 3D の onEvents。

### 梯子・しゃがみのキーポーズ（shared/anim.js）
- CLIMB_KEYS（1 周期 = climbPhase 2、伸ばす→引き上げるを左右交互）と CROUCH_KEYS（入りの沈み過ぎ→落ち着き）。立ち上がりは core の setState が残す p.prev === 'crouch' と p.st < 0.1 で補間する（p.prev は絵だけに使う）。
- 後ろ姿（figures.js の knightBack）の脚は左右に分け、膝と足の高さだけ関節から取る。

### 隠し部屋（stages.js の secret・core.js の hitSecret / openSecret）
- `b.secret(x0, x1, y, wallX)`: 部屋の中（x0〜x1、高さ 2）とひびの壁の列 wallX を固い岩にして def.secrets に記録。周りの岩は呼ぶ側で用意する。
- 武器が壁の列に当たると hp−1（'wallHit'）、0 で g.tiles から部屋と壁を消し g.tilesVer を進め、宝を出す（'secretOpen'、500 点）。開けたことは g.killed の 'sec'+id、宝は 'secT'+id。
- 2D は tilesVer で地形の作り置きを捨て、ひび（secretCrack）と開いた部屋の奥（secretRoom）を描く。3D は部屋の範囲を地形から除き、別の岩の箱＋ひびの板を置いて開いたら隠す。
- 置き場所は到達探索の道と難しさの曲線（tests の「後のステージほど上がる」）を変えない所に。出発地点のすぐ横の列を変えると曲線が動いた（3 面・6 面は幅 1 の割れ目にした）。

### 図鑑の雑魚の頁（zukan.js の tell / dodge / how・render.js の zukanTell）
- ui.js の zukan が、説明と「こつ」の間に app.drawZukanTell(ctx, x, y, w, h, z, s) を呼ぶ（2D の描画側が登録。図鑑は 2D だけ）。左に tell の状態で止めた敵、右に dodge の種類ごとの図（騎士は drawKnight、攻撃の線は赤の点線、逃げ道は水色の矢印）。

### ステージ曲の形と拍の環境音（2026-12-06、藤田さんの許可で聴く前に作った）
- songs.js の form(def): chorus を持つ曲（ステージ 6 曲・boss・lastboss）は A(8)-B(8)-A(8)-C(8) の 32 小節。A の繰り返しの 8 小節目は chorus.turn（サビへの駆け上がり）、C は chorus.prog / chorus.bars。対旋律を書いた曲は A の繰り返しで休み、サビは autoCounter。
- synth.js の AMB_BEAT: テーマごとに [[何小節ごと, 何小節目], 拍, 音, 音程, 音量, 左右] を seqTick で PCM 2 番に鳴らす（ステージ曲だけ・効果音が PCM 2 を使っていない時だけ）。種類と音量は audio.js が {type:'amb'} で送る（環境音の音量・消音・ポーズに従う）。音は pcm.js の bell / drip / bubble。
- 聴感は未確認。週末に聴いて音量・音色・サビを直す。
- 2026-12-08 耳の代わりの測定 tools/mix.js（パートごとに鳴らし、250Hz 以下を弱めた RMS をループ 1 周で平均）。和音・書いた対旋律が旋律より 22〜27dB 小さく埋もれていた 7 曲の音量を上げた。tests/support.test.js が「旋律が最大・ベースは旋律 −3dB 以下・和音と書いた対旋律は −16.5dB 以内・環境音の拍は −15〜−30dB」を見張るので、音色や音量を変えたら node tools/mix.js で確かめる。
- 2026-12-08 伴奏の置き場所: songs.js の leadLow（小節ごとの旋律の最低音）と voiceUnder で、自動の分散和音（ARP の第 2 引数 o）と自動の対旋律を旋律の下に収まるオクターブ（12 か 0）に置く。tools/mix.js の overlap が重なりを測り、テストが「上に出る 2% 以下・2 半音以内 5% 以下」を見張る（書いた対旋律は対象外）。
- 2026-12-08 合図の音の埋もれ: tools/mix.js の masking(曲, 効果音, 曲の下げ幅) が帯域 7 つで効果音と曲（12 箇所の窓の最悪）を比べる。audio.js は bossWarn のとき曲を 0.5 秒 6dB 下げる（もっと深く下げている最中は上書きしない）。テストが全合図 +3dB 以上を見張るので、合図の音や曲の金物を変えたら確かめる。
- 2026-12-08 ステージの効果音の埋もれ: masking は効果音の鳴っている長さ（頂点 −30dB まで）だけで比べ、帯域のエネルギーは窓の数で割る。audio.js の DANGER（eShot・ghoulEmerge・impDive・casterAppear・ambushSpawn）で曲を 0.3 秒 3dB 下げる。亡者の出現は emerge＋emergeSq（中音域の層）。テストは 6 曲 × 20 種で 1 分半ほどかかる。
- 2026-12-08 耳に刺さる帯域: tools/mix.js の harshness(効果音) が 4〜12kHz の強さを塔の曲の最大と比べる（32kHz で鳴らす）。テストは +6dB 以内。合図の音を大きくするときは masking と harshness の両方を確かめる。
- 2026-12-08 サビの盛り上げ: song() の cFrom（サビの始まる小節 24）から、太鼓は CHORUS_DRUM の一段細かい型（頭は CHORUS_IN）、旋律と和音は v を 1 段上げ（ループの頭で戻す）、伸ばす和音は push に替える。tools/mix.js の sections がサビ C の音量を測り、テストが A・B より 0.3dB 以上大きいことを見張る。
- 2026-12-08 タッチの押せる範囲: iPhone SE/15・iPad mini/Pro を縦横で模して elementFromPoint で測定。ポーズ 22〜28px・小さめ設定の跳ぶ 39px が 44px 未満、跳ぶ・投げるの間 7px だったので、`.t-btn::before`（inset -4px、ポーズは 48px 角になるまで）で押せる範囲だけ広げ、投げるの位置を 6px 外へ。見た目の大きさは変えない。
- 2026-12-08 遅い CPU の模擬（CDP Emulation.setCPUThrottlingRate 4・844×390）: requestAnimationFrame の中の処理時間を測る。ボス戦が重く、原因はボスのドット化の描き直し。bossparts.js stampPart は逆行列の掛け算を直書き（transformPoint と同じ式の順）、pixelboss.js pixelizeBoard は透明画素を Uint32 で飛ばし・明るさの倍率を表（QTAB）に・輪郭探索を塗った外枠＋1 に絞る。solid の配列は使い回す（戻り値を持ち続けるなら写すこと）。tests/models3d.test.js の「速くした版と前の版の画素が一致」が書き換え前の実装と照合する。
- 2026-12-08 短い押しの持ち越し（shared/app.js frame）: input.endFrame()（tapped を消す）は、ゲームが 1 歩以上進んだフレームとメニューのフレームだけで呼ぶ。ヒットストップ中と 0 歩のフレーム（120Hz の画面で 2 回に 1 回）は消さずに次へ持ち越す。直す前は静止中・0 歩のフレームの短いジャンプが全部捨てられていた。tests/support.test.js の「静止中・0 歩のフレームの短い押しを落とさない」が本物の frame と Input で見張る。
- 2026-12-08 VR の文字の最小（shared/ui.js の minText・fs()、play3d/render3d.js drawUI）: VR の板に描くとき、板の高さと目から板の上の角までの距離から見かけ 0.85°（Quest 3 で約 21 画素）になる画素数を opt.minText で渡し、text() と直接 ctx.font を決める所（「いまここ」・凡例）は this.fs(px) でそれ以上にする。道のりの丸の半径も数字に合わせる。2D・3D の通常画面は minText 0 で変わらない。測り方は IWER（Quest 3）で fillText を記録し、変換行列の縦の倍率×文字の px を板の上の位置へ写して目からの角度を出す。
- 2026-12-08 VR の文字の最小の上限: minText は 1080 基準で 30 まで（それ以上は HUD の枠からはみ出す）。表示 0.6 倍・3m では 0.36° にとどまる。HUD の得点の数字は見出し（SCORE）の幅＋10 の後ろ（2D では従来どおり 92）、凡例は左端 8 で止める。
- 2026-12-08 VR の文字の板の拡大（render3d.js updateVR、vr.uiBoost）: 板の見かけの縦が 34° 未満（表示を小さく・遠く）なら、uiPlane だけを 34° になるまで拡大する（箱庭の外へはみ出す）。レーザーは uv で項目を選ぶので拡大しても合う。0.6 倍・3m で 2.6 倍、文字 0.98°。
- 2026-12-08 重い描き直しの重なりを避ける: landmarks.js の LM_STATS.redraws（目印を描き直すたびに +1）を render.js が毎フレームの頭で覚え、drawBossLit でそのフレームに目印が描き直されていたら、ボスの板の描き直しを 1 フレームだけ待つ（2 フレーム続けては待たない: _pbWaited）。
- 2026-12-08 曲の大きさ（tools/loudness.js）: BS.1770 の考え方（K 特性の 2 段ビクワッド・400ms 区間 75% 重なり・−70/−10 のゲート）で LUFS とピークを測る。songs.js の SONG_TRIM（dB）を getSongs が song.gain（倍率）にし、synth.js が曲の音量 mfade に掛ける（worklet へは init の songs で渡る）。ステージ 6 曲は −15.3 LUFS に揃えた。テスト「曲の大きさが揃い、割れない」が ±0.75 LU・ボス ≥ 平均 −0.5・ピーク < −1dBFS を見張る。曲の音色や音量を変えたら node tools/loudness.js で確かめて SONG_TRIM を合わせる。
- 2026-12-08 出力の頭打ち（synth.js softclip、export）: |x| ≤ 0.6 は x − 0.081x³（従来どおり）、その先は 0.6 での値・傾きを引き継ぐ tanh の肩（上限 1）。以前の式は 0.6 と 1.2 で値が飛んでいた。効果音を重ねる負荷（ボス曲＋1 秒 10〜15 個）で標本の約 0.5% が 0.6 を越える。テスト「出力の頭打ちはなめらかで段差がない」。
- 2026-12-08 直流除去と左右の広がり（synth.js）: 出力の低域通過の後・softclip の前に 10Hz の 1 次高域通過（dcK・dcXL/dcYL…）。PSG の uni（少しずらした 2 本目）は 1 本目を左寄り・2 本目を右寄り（L=(s1+0.6s2)k, R=(0.6s1+s2)k, k=0.62/0.8。左右の平均は従来どおり）。songs.js の getSongs が psg 1 番（伴奏）に [0,'p',1]（右 0.55）を入れる。テスト「曲に直流がなく、左右に少し広がる」（直流 < RMS の 1%・相関 0.85〜0.995・左右差 < 0.5dB）。
- 2026-12-08 効果音の大きさの順位（sfx.js・tools/loudness.js の eventLoudness）: bossBoom 1.8/1.6/1.4、pitFall 0.85、bossWeak 0.8/0.66、bossWeakRing 0.75、gate 1.4、新 tideRumble（地鳴り PCM 2 層）を tideWarn に。テスト「効果音の大きさが出来事の大事さの順になっている」。
- 2026-12-08 効果音の左右（audio.js の sfxPan・synth.js の playSfx(prog, slot, tr, pan)）: 出来事の x と主人公の x の差 / 9 を −1〜1 に。反対側を最大 −6dB（pL/pR）。FM・PSG・PCM の効果音に適用、曲は次の音で自分の左右に戻る。core.js の eShot・impDive・growl・casterAppear に x を足した（ボスの eShot は b.x）。テスト「敵の効果音が主人公から見た左右に聞こえる」。
- 2026-12-08 効果音の距離（audio.js の sfxGain・FULL、synth.js の playSfx の gain → v.g）: |x − 主人公 x| が 8 マスまで 1、そこから 22 マスで 0 に向かう直線、下限 0.45。FULL（tideWarn・bossDie・bossIntro・bossWarn・ambush・secretOpen・armorBreak・death）は 1。テスト「画面の外の遠い敵の効果音は小さく鳴る」。
- 2026-12-09 文字のコントラスト（ui.js）: 選べない項目 #6d6a63→#8d897e、メニューの案内 C.dim→#d4cdbd、タイトルの副題・ハイスコアの下に両端が消える帯 rgba(6,8,20,0.62)。測り方: ui.text を差し替えて文字の枠を記録 → R.render → 枠内の明るい 1 割の画素と文字色で WCAG 比（scratchpad の contrast.cjs、1280×720・390×844・1920×1080 で全部 4.5 以上）。
- 2026-12-09 スティックの 8 方向（input.js の stickDir(ax, ay, dz)）: 量 < dz+0.2 は中立、atan2 で横 ±30°・斜め 30〜60°・縦 60〜90°。pollPad と render3d.js の XR の移動の手で共通に使う（以前は軸ごとに 0.5／VR 0.55 で切り、1560 通りのうち 38% が抜けていた）。テスト「スティックを浅く・斜めに倒しても方向が抜けない」。
- 2026-12-09 点滅の測定と稲妻（ambience.js の lightning・app.js の設定名）: save.hurtFlash === false なら稲妻は 0.08→0.03 の 1 回だけ。設定名は「画面の閃き（被弾・稲妻）」（保存の項目名 hurtFlash はそのまま）。測り方: 画面を 48×27 に縮めて毎フレーム平均の相対輝度 → 0.1 以上の上下（暗い側 < 0.8）を数え、どの 1 秒も 3 回以下（scratchpad の flash.cjs）。テスト「画面の閃きをオフにすると稲妻は 1 回だけ・弱く光る」。
- 2026-12-09 VR の縦の追従（render3d.js の updateVR、_vrTy・_vrSecI）: 目標の高さは「主人公が地面に立っている or 盤面の端から 2.5 マス以内」のときだけ、1.5 マス以上ずれたら決め直す。跳んでいる間は箱庭を動かさない。測り方: IWER で world の位置を毎フレーム記録（scratchpad の vrmotion.cjs）。
- 2026-12-09 VR の縦の追従を play3d/vrfollow.js の vrFollowY(f, sy, wantY, p, py, dt, VH) に分けた（render3d は this._vrF を渡す）。端（VH/2−2.5）では寄せる速さ 1.5→6、主人公が中心から VH/2−1 を越えないよう止める（止めたときは目標も合わせて往復しない）。テスト「VR の箱庭は跳んでも動かず、段差には付いていく」。
- 2026-12-09 捨てるメモリの測定（scratchpad の alloc.cjs: CDP HeapProfiler.startSampling に includeObjectsCollectedByMajorGC/MinorGC）。pixelknight.js・pixelenemy.js の limb は Math.hypot → Math.sqrt(qx*qx+qy*qy)（2000 万画素で判定が一致）、騎士の奥の手足の色は段の番号で選ぶ（結果は以前と同じ）。synth.js の render は温めた後はほぼ作らない（node で 10 秒 0.2〜0.5MB。最初の数秒の多さは最適化前のため）。
- 2026-12-09 synth.js の render の最後の softclip は式を手で展開してある（大きな render からは関数が展開されないため）。softclip の式を変えるときは render の中の 2 行も同じに直すこと。
- 2026-12-09 3D のモデルの片付け（render3d.js の disposeModel）: models から消えた物体のモデルと setStage で捨てるモデルは、形（geometry.userData.shared でないもの）と MAT に無い材質（とその map）を dispose する。以前は残り続け、renderer.info.memory.geometries が 30 秒で 72→285。測り方: scratchpad の geoleak.cjs。モデル間で形や材質を共有するときは userData.shared を立てること。
- 2026-12-09 片付けの本体は play3d/dispose.js の disposeModel(m, shared, keepTex)（render3d は MAT と VR の文字の板の絵を渡す）。テスト「消えた敵のモデルの形を片付け、共有の材質は残す」（models3d.test.js）。長く遊んだときのメモリ: scratchpad の heapgrow.cjs（ごみ集めの後のヒープ・GPU の形と絵の数）。
- 2026-12-09 音源の慣らし（synth.js の warmUpSynth(sr, patches, samples, songs, sfx, blocks)）: worklet の init と ScriptProcessor の予備経路（120 ブロック）で、使い捨ての音源にボス曲と全効果音を鳴らして 240 ブロック空回しする（速い CPU で約 0.19 秒）。最初の 0.5 秒の 1 ブロックの平均 0.55→0.17ms。テスト「音源の慣らしは本番の音を変えない」。
- 2026-12-09 画面の揺れの設定（save.js の shake・shakeK(save, reduce)）: null＝端末に従う（prefers-reduced-motion: reduce なら 0、それ以外 1）、1・0.5・0 を選べる。render.js の sh と render3d.js のカメラの揺れに掛ける。設定の並びは「画面の揺れ」→「画面の閃き」。テスト「画面の揺れは端末の動きを減らす設定に従い、選んで変えられる」。確かめ方: Playwright の emulateMedia({ reducedMotion })（scratchpad の shakechk.cjs）。
- 2026-12-09 左右・上下の同時押し（input.js の state と this.socd）: 後から押した方を優先、片方を離すまで保つ（同時に押し始めたときだけ両方消す）。state() は 1 フレームに何度も呼ばれるが、入力が同じなら結果も同じ。テスト「左右を同時に押すと後から押した方へ進む」。
- 2026-12-09 VR のシステムメニュー・ヘッドセットを外したとき（render3d.js の onXRVisibility）: XR セッションの visibilitychange が visible 以外になったら入力をすべて離し、遊び中ならポーズ。visible に戻っても自動で再開しない。確かめ方: IWER の __xr.updateVisibilityState('visible-blurred')（scratchpad の xrvis.cjs）。
- 2026-12-09 端末に音を止められたとき（audio.js の watchState・held・onInterrupt）: ctx.onstatechange で running 以外になり、こちらが suspend() したのでなければ app の onInterrupt（遊び中ならポーズ）を呼び、0.5・1・2・4 秒後に resume を試す。app.js frame は決定・ポーズ・戻るの押下で止まった音を戻す。曲のつなぎ目は scratchpad の seam.mjs で測り段差なし。確かめ方: ブラウザで __app.audio.ctx.suspend() を直接呼ぶ（scratchpad の audint.cjs）。テスト「端末に止められた音は知らせてから再開を試し、自分で止めた時は触らない」。
- 2026-12-09 スマホのスピーカーでのベース（patches.js の SLAP BASS・DEEP BASS、tools/mix.js の phone）: 400Hz の 1 次高域通過 2 段でパートを測ると、ベースが旋律の −13〜−18.5dB に消えていた。SLAP は変調 tl −12・出力 tl −2/−4、DEEP は変調 tl −10・出力 tl +3 で −8.7〜−13.6dB に。mix.js の bass 差は −4.5〜−8（≤ −3 を保つ）。中間地点の音 0.7→0.85（ベースで埋もれたため）。テスト「スマホのスピーカーでもベースが聞こえる」（−14dB 以内）。ベースの音色を変えたら phone・masking・loudness を確かめる。
- 2026-12-09 メニューの案内とはみ出し（ui.js menu の hintH・y0・visH）: 枠の下の案内の行（選ぶ↑↓…）の 40s を中央寄せ・図鑑の位置・枠の高さの上限から差し引き、案内は枠の下端＋20s。収まらないときは（図・説明の行が無い一覧なら）見える高さを行の高さの倍数に切り、上に項目があれば ▲（題の下）、下にあれば ▼（枠の下端）。測り方: ui.text を差し替えて文字の枠を記録し、画面外・重なりを 8 寸法 × 10 画面で数える（scratchpad の overflow.cjs）。
- 2026-12-09 タッチの方向の円（input.js の touchDir(dx, dy, r)、touch.js の setStick）: 遊び max(8px, 0.28r) の外なら stickDir と同じ角度で 8 方向（以前は左右 |dx|>0.5|dy|・上下は遊び 1.6 倍で、12% が抜けていた）。テスト「タッチの方向の円は遊びの外ならどの向きにも入り…」。確かめ方: CDP Input.dispatchTouchEvent で指を動かす（scratchpad の touchdir.cjs、harness の open に touch: true, mobile: true）。
- 2026-12-09 評価「動き」（scores.json の criteria id movement・subs 32 観点）を追加: 別セッションからの依頼（利用者の許可付き）。足の位置の記録（core.js を走らせて knightPose→knightJoints、3D は補間なし・2D は描画と同じ指数補間）で接地足の滑り・めり込み・状態の切り替わりの関節の飛びを測り、progress/shots/foot-trace.jpg・json を根拠にした。点数は対象外を除いた平均の切り捨て（初回 6.56→6）。progress.js は subs のある観点の表を出す
- 2026-12-09 動き・つなぎ: 描く前のポーズの補間を anim.js の smoothPose(prev, target, dt, p) にまとめ、2D（render.js の knightFX）と 3D（render3d.js → poseKnight の 5 番目の引数）で共用。tests/movement.test.js が状態の切り替わりの関節の飛び 25cm 未満を確かめる
- 2026-12-09 動き・四足: 牙獣の脚の振りを anim.js の beastLegs(e, A)（BEAST_GAIT の歩き・駆け足の遅れ、脚は進んだ距離 A.walk×向きで回す）にまとめ、figures.js・pixelenemy.js・models.js で共用。脚の並びは [後・手前, 後・奥, 前・手前, 前・奥]
- 2026-12-09 動き・足音: core.js が走りの半歩ごとに出来事 step（x・armor）を出す。瞬間は anim.js の STEP_U=0.18（足が実際に床へ着くところ。走りの「接地」キーでは足がまだ 17cm 浮いている）と stepIndex(walkPhase)。2D の土煙も同じ stepIndex。音は pcm.js の step（低い「トッ」＋砂利）、sfx.js の step・stepArmor、着地音 land も小さく鳴らすようにした（以前は鳴らさない設定）
- 2026-12-09 動き・走り: anim.js の plantRun が走りの接地（半歩の STEP_U=0.12〜PLANT_END=0.62）で足を床に止める（腰はキーポーズのまま、腿と膝を 2 本の骨の逆運動学で解く。始まり 0.02・終わり 0.06 はキーと混ぜる）。smoothPose は走りが 0.1〜0.3 秒続くと補間を外す（腰と脚の時刻がずれると止めた足がずれる）。core.js の walkPhase は実際に進んだ距離で増やす（壁で足が滑らない）。足音の STEP_U も 0.18→0.12
- 2026-12-09 動き・歩き: 亡者・骸骨兵・鉄塊鬼の脚を anim.js の bipedLegs(e, A, 足の振れ幅, 上がり, 歩いているか) にまとめた（返り値 [奥, 手前] の u −1〜1 と h）。figures.js・pixelenemy.js は元の係数×u で前後、h を足と膝（半分）に足す。models.js は回転 u×係数と高さ h。歩幅は 4×振れ幅（接地中の足が体の速さで下がる）
- 2026-12-09 動き・方向転換: render3d.js の騎士の向き this.kyaw を指数 30/秒で寄せる。右 −0.45・左 −π+0.45（間に正面 −π/2）・梯子 π/2 のうち、今の角度にいちばん近い 2π の倍数違いを目標にする
- 2026-12-09 動き・ジャンプ着地: core.js が着地の直前の落ちる速さから landK=clamp(−vy/9, 0.3, 1.5) と landD=landT=0.07+0.05×landK を決める。anim.js の knightPose の着地の沈みと knightStretch のつぶれは landT/landD×landK に比例
- 2026-12-09 動き・視線: core.js の lookAt(g, p, dt) が p.look（上が +、±0.6）と p.lookK（0〜1）を毎 tick 寄せる（見た目だけ）。anim.js の knightPose は P.head −= look×0.9×lookK（見回しは lookK で消す）。pixelknight.js は P.head が ±0.22 を超えると兜を 1 ドット・覗き穴の光を 2 ドット上下（素顔も頭ごと 1 ドット）
- 2026-12-09 動き・足首: anim.js の knightPose が走りで P.ankF/ankB（+ でつま先が下）を決め、plantRun はかかとが上がるぶん足首を持ち上げてつま先（TOE=0.2）を床に残す。届かないところ・どの瞬間も、足首の高さからつま先が床より下に入らない角度に抑える。models.js は足の回転から引き、figures.js は足首を中心に靴を回し、pixelknight.js の bootKind は角度で靴を選ぶ
- 2026-12-09 動き・まばたき: anim.js の blinkK(time) が P.blink（0〜1）を決める（smoothPose は補間しない）。pixelknight.js は素顔の FACE から W・v を消して閉じた線、鎧は覗き穴の光を消す。figures.js も同じ。models.js は parts.eyeGlow・eyeL を縦につぶす
- 2026-12-09 動き・重心: 走りの体の上下を anim.js の runBob(v)（−RUN_BOB×cos(2π(v−0.37))、RUN_BOB=0.0385）に。接地のまん中（0.39）で一番低く、宙のまん中（0.91）で一番高い。人の部位の重さで測る重心の上下 11.4→9.1cm。腰の高さが変わったので足音・接地の STEP_U は 0.16（上の 0.12・0.18 の記述より新しい）。plantRun の床の位置も runBob(STEP_U) で決める
- 2026-12-09 動き・着地の足: anim.js の knightPose の着地で、着地前のポーズで床に着いている足（足首が床＋1cm 以内）は腰が沈んでも同じ x・床の高さに ikLeg（2 本の骨の逆運動学、plantRun と共用）で残す。宙の足は膝をたたみ、床より下へ入るときだけ床で止める。テスト「着地の沈み込みの間、床に着いた足は床の高さに残る」
- 2026-12-09 動き・待機: anim.js の idleMotion(time) が br（呼吸。位相に 0.37・0.11Hz の揺らぎ）・deep（ときどき深い息）・look（4.5 秒の区切りごとに hash で 45%・始まり・長さ・上下を決める）・shift（重心の前後）を返す。待機の脚は IDLE_FX（立ち姿の足首の前後位置）へ ikLeg で固定し、腰の上下（bob は 0 以下）を膝で受ける。鎧なしの腕を抱える形は脚・腕の既定値の後に置く（以前は上書きで消えていた）。テスト「待機: 呼吸の周期と見回しの間隔がばらつき…」
- 2026-12-09 動き・つなぎ（ばね）: smoothPose を臨界減衰のばねの解析解に（x(t)=目標+(d+(v+w·d)h)e^{−wh}、速さは prev._v に同じ形で持つ。w は以前の指数の速さ×1.8: 普通 27・やられ/死 43・投げ 108）。走りが 0.1〜0.3 秒続くと目標へ溶かす（fade、速さも 1−fade 倍）のは以前と同じ。テストの最初のコマの上限 25→10cm。比べ方: scratchpad の trans.mjs（指数の版を複製して並べて測る）
- 2026-12-09 動き・接触（補間の後の合わせ直し）: smoothPose の最後で、走りの間だけ ①目標のポーズで床に着いている足（床から 0.5cm 以内は完全、3cm まで少しずつ）を目標の足首の位置へ ikLeg で合わせ、②目標で床を離れたばかりの足は prev._lock（世界の x と重み）から 0.1 秒かけて離す（高さは目標の足に合わせる）。ばねの状態は合わせ直す前の脚の角度（prev._raw）で続ける。待機・止まるときは合わせない（立ち位置へ合わせると足が瞬間移動した: 50cm）。テスト「接触: 描く前の補間をかけても…滑らない（p90 3cm 未満）」。測り方: scratchpad の drawn.mjs（DUMP=1 で滑ったコマを出す）・startdbg.mjs
- 2026-12-09 動き・反応と重さ: 走り出し（run で p.prev が idle/crouch・p.st < 0.2）と急停止（idle で p.prev が run・p.st < 0.25）の形を anim.js の knightPose に入れた（走り出しは plantRun の前、止まりは待機の脚の ikLeg の前に置くので足は床に残る）。以前の render.js の startT/skidT（補間の状態に傾きを足していた・2D だけ）は消した。テスト「反応と重さ: 走り出しは体を前へ倒して…」
- 2026-12-09 動き・大きさ速さ: 二本足の雑魚の歩幅を anim.js の BIPED（natStride(v, L)=2.3L(v²/gL)^0.3、g=9.42u/s²、L は腰の高さ）から決める。amp＝足の前後の振れ幅（λ/4）・knee＝膝の振れ・rot＝3D の脚の回転。figures.js・pixelenemy.js・models.js の係数は BIPED を読む。速さ（config.js の ENEMIES.speed）や腰の高さを変えると歩幅も変わる。テスト「大きさ速さ: 二本足の雑魚の歩幅は…相似則に合い」
- 2026-12-09 動き・物とのやりとり（壁を押す）: core.js が接地・進む向きの壁に当たっている（p.hitWall === dir）間 p.pushK を 6/秒で 1 へ、離すと 8/秒で 0 へ（見た目だけ）。anim.js の pushPose（走りの plantRun の後）が PUSH の値で体を倒し、ikArm（肘は下）で両手を壁の面 0.34u に、ikLeg で足を床へ（前の足→後ろの足の順に持ち上げて置き直す。滑らせると接触のテストが落ちた）。テスト「物とのやりとり: 壁へ走ると壁を押す形になり…」
- 2026-12-09 動き・雑魚の足音: core.js の enemyStep(g, e)（export）が、BIPED のある種類が walk・接地の間、floor((x + phase/2.2)·face / (2·amp)) の変わり目（bipedLegs で足が着く瞬間）に 'eStep' {x, y, kind} を出す。画面の外 2u より遠い者は鳴らさない。向きを変えた瞬間は数え直す（stepF）。音は sfx.js の stepGhoul・stepBone・stepBrute（AUDIO_EVENTS.eStep、throttle 90ms）、2D は鉄塊鬼だけ土煙。テスト「足音タイミング: 二本足の雑魚の足音…」
- 2026-12-09 動き・アニメ原則（踏み切り）: anim.js の jumpKick(p)（jump かつ p.prev が run/idle/crouch のとき、0.12 秒は 1、続く 0.15 秒で 0）と JUMP_KICK（後ろの脚を伸ばす・前の膝を上げる・腕を振り上げる・つま先を伸ばす）を knightPose の跳躍の枝で混ぜる。smoothPose の速さは普通のまま（速くすると run→jump の最初のコマで 18cm 飛び、つなぎのテストが落ちた）。テスト「アニメ原則: 踏み切りの直後は…」
- 2026-12-09 動き・四足（作り直し）: anim.js の beastLegs(e, A) は 4 本の { dx（足先の前後 u）, h（上がり）, load（接地の体重 0〜1）} と bob・pitch（+ で頭が上がる）を返す。BEAST の walk（duty 0.65・0.8u/s）/gallop（duty 0.3・ENEMIES.beast.speed）の歩幅は natStride。以前の BEAST_GALLOP_K と sin の値は廃止。figures.js・pixelenemy.js（胴・たてがみ・頭は BB() で上下と傾きを掛ける）・models.js（脚は q.body の子なので −bob・−pitch で打ち消す）。テスト「四足: …接地中の足先は床で止まり、駆け足で胴が上下して背がしなる」
- 2026-12-09 動き・歩き（足の転がり）: anim.js の bipedLegs の返り値に roll（+ でつま先が下）と heel（接地中にかかとを上げるぶん＝sin(roll)、足首を 足の長さ×heel 上げる）を足した。footRoll(s, stance)・footPts(ax, ay, L, F)。足の長さは亡者 0.12・骸骨兵 0.11・鉄塊鬼 0.2。pixelenemy.js の footRow は足の裏の列を床に残る側を軸に傾ける。models.js は leg.userData.ft（足先の部品）を −roll − 脚の回転で回す。テスト「歩き: 二本足の雑魚の足はかかとから着き…」
- 2026-12-09 動き・方向転換（切り返しの踏ん張り）: core.js は地上で逆向きに全速（p.vx === −dir·speed）で走っていて向きを変えた瞬間（跳ぶフレームは除く）に p.revT = REV_T（0.13 秒）を置き、p.walkPhase を周期の REV_U（0.69＝後ろの脚が体の後ろ 0.12u の床に着いている所）へ合わせる。anim.js の revPose（走りの plantRun・pushPose の後）が k = ease(revT/REV_T) で前傾 0.38・腰 −0.08・前の膝の引き上げ（ikLeg で足首を前 0.17・床上 0.16 へ）・腕を脚と逆に振る形へ寄せ、蹴る足は腰を落としても床の同じ所に IK で残す。revT の間は turnT の後傾を止める。見た目だけで当たり判定・速さは変えない。テスト「方向転換」・shots/turn-brace
- 2026-12-09 動き・反応と重さ（滑り・重い敵）: core.js の地上の枝で前のフレームの速さ vx0 を覚え、全速から vx=0 になった瞬間（跳ぶ・投げの足止めは除く）と切り返し（revT を置く所）で 'skid' {x, y, dir（流れていた向き）, kind: 'stop'|'rev'} を出す。音は sfx.js の skid（AUDIO_EVENTS.skid、throttle 150）、2D は render.js の onEvents で流れた向きへ 7 粒、3D は onEvents の add で 14 粒。enemyStep は鉄塊鬼の一歩が騎士（接地）から 5u・高さ 1.5u 以内なら g.fx に shake 0.07。render3d.js のカメラの揺れは 0.08×min(1, 残り t/0.2)（以前は shake があれば一律 0.08）。テスト「反応と重さ（滑り）」「反応と重さ（重い敵）」・shots/skid-dust
- 2026-12-09 動き・アニメ原則（着地の揺り戻し）: anim.js の landEnv(p)（s=1−landT/landD。s<LAND_MAIN 0.62 は 1→0 の直線、その後 −LAND_OVER 0.22×sin で行き過ぎて戻る）を knightPose の着地と knightStretch が使う。core.js の landD は (0.07+0.05·landK)/LAND_MAIN（沈みから戻るまでは以前と同じ長さ）。腰の沈みは max(e,0) だけ（揺り戻しで腰を上げると脚が届かず足が浮く）、揺り戻しは胴の伸び・頭の上向き・腕とマントの跳ね上がり。テスト「アニメ原則（揺り戻し）」・shots/land-overshoot
- 2026-12-09 動き・待機（仕草）: anim.js の idleFidget(p)（idle・鎧あり・lookK ≤ 0.2 で、p.st − FIDGET.wait 3.5 秒を FIDGET.every 6 秒で区切り、各区切りの最初の dur 1.5 秒に hash01(n, 13) で 'cape'・'neck'・'gaunt' を選ぶ）と applyFidget（腕・頭・マント・胴だけを動かす）を待機の枝（鎧なしの腕の後・急停止の前）で混ぜ、P.fidget に種類を残す。脚は従来どおり IDLE_FX に ikLeg。テスト「待機（仕草）」・shots/idle-fidget
- 2026-12-09 動き・足首つま先（宙）: anim.js の AIR_ANK（upF 0.35・upB 0.5・fallF [0.3, −0.15]・fallB [0.4, −0.05]）を knightPose の跳躍・落下の枝で使う。落下は fallK = clamp(−vy/8)（頂点からの普通の着地は −8.4u/s）で補間。踏み切りの jumpKick の ankB はその後に混ぜる。テスト「足首つま先（宙）」・shots/air-ankle
- 2026-12-09 動き・口目（口の開き）: anim.js の mouthK(p, te, time) が P.mouth（0〜1）を返す（勝ち 0.5〜0.8・やられ 1→0.35・死 0.45・投げ te<0.18・あわて 14Hz・踏み切りの jumpKick×0.6、ほかは 0）。pixelknight.js の素顔は mouth > 0.25（勝ち以外）で FACE の 'M' を消し (9,10) から幅 2〜3・深さ 1〜3 の穴（上の段 W）、figures.js は楕円＋歯、models.js は parts.mouthB（clothHead に入る）の縦の倍率。テスト「口目（口の開き）」・shots/mouth-open
- 2026-12-09 動き・視線（振り向き）: core.js の lookAt が p.lookBack（0〜1）も寄せる。前 7u に見る相手がなく、後ろ 4u 以内に敵・弾がいて、地上の idle/run/crouch のときだけ 8/秒で 1 へ、それ以外は 8/秒で 0 へ（見た目だけ）。anim.js の knightPose は idle/run/crouch で P.lookBack を残し、頭 −0.1·sin(π·lb)・前傾 −0.04·lb。pixelknight.js は lookBack > 0.5 で兜（素顔は頭・髪・顔の画素も fx で）を左右反転、figures.js は頭の scale を −1、models.js は q.head.rotation.y = −0.85π·smoothstep。テスト「視線（振り向き）」・shots/look-back
- 2026-12-09 動き・低スペック（補間を 1 歩ごとに）: anim.js の PoseTrack(dt) を app.js が持ち（this.pose、createGame の前に reset）、step の直後に tick(player) で smoothPose を TICK ずつ進める（knightPose の時刻は PoseTrack 自身の t）。2D の knightFX・3D の騎士は app.pose.pose(alpha)（前の歩→今の歩を位置と同じ alpha で補間、'_' で始まる内部の値・blink・dead は補間しない）を使い、歩いていない画面（pose が無い）だけ従来のコマごとの smoothPose。ヒットストップ・ポーズ中は補間も止まる。テスト「低スペック」（app の frame と同じ貯め方で 30・20・15・144fps を再生）・shots/low-fps。測り方: scratchpad の lowfps.mjs・lowfpsb.cjs（rAF を間引く）
- 2026-12-09 動き・上下半身連動（肩のひねり）: anim.js の knightPose が走りで P.twist = TWIST(0.35)×(armF[0]−armB[0])/2（最大 0.21rad）を置く（既定 0、pushPose は 0 へ寄せる）。knightJoints は肩の前後 shF/shB = sh ± (0.05 + SH_X 0.15·sin(twist))·face を返し、腕はそこから。figures.js・pixelknight.js は腕と肩当てを shF/shB から描く（無ければ sh）。models.js は q.torso.rotation.y = twist（armF は z=+0.2）、頭は −twist で打ち消す。腰はひねらない（脚の着地が崩れる）。テスト「上下半身連動」・shots/shoulder-twist
- 2026-12-09 動き・カメラ（縦は足場の高さ）: core.js の updateCamera が g.camAnchor を持つ（地上・梯子・未設定なら p.y、宙では p.y > 基準 + CAM_UP(2.2) なら p.y − CAM_UP、基準より下なら p.y）。縦の目標は camAnchor + 2.6（縦長のステージは 2.2）。snap で基準も合わせる。画面外に出さない clamp は従来どおり。cam.y は敵の出現・眠りの判定にも使うが、到達・難しさの曲線のテストは変わらず通った。テスト「カメラ」・shots/cam-anchor。確かめ方: scratchpad の camb.cjs（2D・3D で 3 回跳んでカメラの上下を記録）
- 2026-12-09 動き・揺れ物（マント）: 2D のマントの鎖を shared/cape.js の CapeSim（CAPE: 7 点・0.14u・刻み 1/120 秒・減衰 0.94/60fps 相当・重力 16・拘束 4 回）にした。step(dt, ax, ay, face, frontX, floorY, time, solid) は付け根を前のコマ→今のコマへ直線で割り振り、刻みの残りは鎖ごと付け根の差だけずらした写し（out）を返す。solid(x, y) で固い升目に入った点はいちばん近い空いた面へ押し出し、その向きの速さを消す（render.js は tile(g, x, y) === T.SOLID を渡す）。テスト「揺れ物」・shots/cape-sim。測り方: scratchpad の cape.mjs（旧の式を複製して fps ごとに比べる）
- 2026-12-09 動き・足音タイミング（牙獣）: core.js の enemyStep は牙獣を beastStep へ回す。beastLegs と同じ式（d = (x + phase/2.2)·face、c = (d/stride − 位相) mod 1 < duty で接地）で脚ごとの接地を覚え、宙→接地に変わった脚が anim.js の BEAST_STEP（歩き 4 本・駆け足は対の先 [0, 2]）に入っていれば 'eStep' {kind: 'beast', gait, leg}。後ずさり（うろつきの vx が負）でも同じ判定で鳴る。歩き方・向きが変わった tick は数え直す。音は sfx.js の stepPaw（小）・stepGallop（tom＋step）、2D は駆け足に土煙 2 粒。テスト「足音タイミング（牙獣）」・shots/beast-steps。確かめ方: scratchpad の beaststep.cjs（audio.sfx を差し替えて鳴った時刻を記録）
- 2026-12-09 動き・重心（しゃがみ）: anim.js の crouchBalance(P) が、しゃがみの足首を待機と同じ床の位置（IDLE_FX）に置いたまま、腰の前後 P.hipX（既定 0、knightJoints の hip[0] = hipX·face、models.js は q.body.position.x）を bodyCom（SEG_MASS: 人の部位の重さ）の重心が両足のまん中に来るまで 4 回合わせる（落ち着いた形で −0.173 = CROUCH_HIPX）。脚は ikLeg で腰から足首へ解くので CROUCH_KEYS の脚の角度はもう使わない（腰の高さ・前傾・伸びだけ）。立ち上がりは hipX を CROUCH_HIPX→0 へ補間して同じく IK。smoothPose の③: crouch と立ち上がり 0.4 秒は、目標で床にある足首を補間の後で床に合わせ直す（両方とも同じ立ち位置なので瞬間移動しない）。直す前は足が 8cm 浮き重心が前足の真上だった。テスト「重心（しゃがみ）」・shots/crouch-com。測り方: scratchpad の com.mjs
- 2026-12-10 動き・接触（止まる）: smoothPose の④（idle・p.prev === 'run'・p.st < STOP.b 0.27）: 走りの間は毎コマ prev._feet（両足首の世界の位置）を覚え、止まった最初のコマで prev._stop（x0・y0・床に着いていたか）にする。宙の足（どちらも床なら前の足）を 0〜STOP.a 0.12 秒で立ち位置（目標の足首）へ ease で運び、高さは止まった瞬間の高さから置く瞬間に床へ。続けて床に残した足を STOP.a〜STOP.b で STOP.lift 7cm の弧で置き直す（2cm 未満のずれなら動かさない）。どちらも ikLeg（腰は補間のまま）。'_' で始まるので PoseTrack は補間しない。テスト「接触（止まる）」・shots/stop-steps。測り方: scratchpad の stopfeet.mjs（V=1 で毎コマの足の位置）・stopstrip.mjs（直す前の anim.js を oldc に置いて比べる）
- 2026-12-10 動き・つなぎ（着地→走り）: smoothPose の①②の合わせ直しは、補間の足首（r）から合わせる先へ 1 コマ FIX_STEP（0.09u）までしか動かさない（r が床から 3cm より上、または p.prev が fall/jump の走り）。床に着いた足の走り出しは従来どおり一度に合わせる（上限をかけると接触のテストの滑り p90 が 3.2cm になった）。合わせ方は角度の lerp から足首の位置の lerp＋ikLeg に変えた。直す前は着地→走りで宙の形の足が 1 コマ 46〜51cm 飛んでいた。テスト「つなぎ（着地→走り）」・shots/land-run。測り方: scratchpad の landrun.mjs（引数に oldc で直す前）・landdbg.mjs
- 2026-12-10 動き・やられ（打たれた向き）: core.js の hurtPlayer が p.hitBack（打った敵が騎士の背中側）を置き、killPlayer(g, cause, fromX) は打った敵の反対へ吹き飛ばす（vy 5・vx ±1.5、穴・溶岩・水は 0 で hitBack なし）。anim.js は hitBack のとき被弾を前へのつんのめり（前傾 0.45・腕を後ろへ）、死を DEAD_KEYS_BACK（よろめき→手を前に突いて膝→うつ伏せ 前傾 1.5→小さく弾む）にする。前からは従来どおり仰向け。テスト「やられ」・shots/hit-dir。確かめ方: scratchpad の hitdir.cjs（止めたら p.inv = 0 にしないと無敵の点滅で騎士が写らない）
- 2026-12-10 動き・走り（歩幅）: anim.js の RUN_A（腿の振り幅）を 0.62→0.767 にして STRIDE 1.67→2.0u（1 周期 2.07m・4u/s で 240 歩/分。直す前は 287 歩/分で脚が回りすぎていた）。STRIDE は RUN_A から決まり、core の stepIndex・REV_U・plantRun も同じ値を使うので足音・切り返し・接地の固定はそのまま合う。踏み切りの腕は KICK_ARM_IN 0.05 秒かけて JUMP_KICK へ入れる（後ろへ振っていた腕が 1 コマで 11.8cm 飛んでいた → 全位相で 7.9cm）。テスト「走り（歩幅）」・shots/run-stride。測り方: scratchpad の runbio.mjs（歩数・接地の時間・着地の足の位置）・rjall.mjs（全位相の走り→跳ぶ）
- 2026-12-10 動き・ジャンプ着地（その場）: smoothPose の⑤（idle・p.prev が fall/jump・p.st < LAND_FIX 0.3）: 目標で床にある足首のうち、着いた瞬間の補間の足首が LAND_NEAR 0.06u 以内の足はその場で床に合わせ、遠い足（宙で後ろへたたんでいた足）は着いた瞬間の位置（prev._land）から LAND_STEP 0.14 秒で立ち位置へ ease で運ぶ（高さは着いた瞬間の高さから置く瞬間に床へ・LAND_LIFT 4cm の弧）。その場の着地の最初のコマに腰の上下のばねの速さへ −9·landK·LAND_CARRY(0.35) を入れる（体が空中で急に止まらず沈みながら受ける。走りへの着地には入れない: 接触のテストの滑り p90 が 3.0cm になった）。直す前は補間で足が 5 コマ 3.3cm 浮き、後ろの足が床を 13cm 引きずった。テスト「ジャンプ着地（その場）」・shots/land-idle。測り方: scratchpad の landgap.mjs・landx.mjs・landknee.mjs
- 2026-12-10 動き・大きさ速さ（歩くボス）: 墓守・炎騎士の脚は anim.js の bossLegs(b)（BOSS_GAIT の L＝腰の高さ・lift、bossStride(type, v)＝natStride を脚の 1.8 倍で頭打ち）。core.js の updateBoss が AI の前後の x の差で bossGait(b, dx)（export）を呼び、b.gaitAmp（今の速さの歩幅の 1/4 へ 12/秒で寄せる）と b.gait（向きに対して進んだ距離 / (4·gaitAmp)）を持つ（見た目だけ）。2D の bosses.js は足先 x・上がり h から膝と靴を描き、3D の models.js は脚の回転 atan2(x, 脚の長さ − h) と高さ。以前は時刻の sin で回していて、止まっても脚が動き、歩くと足が床を滑った。テスト「大きさ速さ（ボス）」・shots/boss-gait。確かめ方: scratchpad の bossgait.mjs・bosswalk.cjs（debugWarpBoss の後に右へ歩いてボスの間に入る）
- 2026-12-10 動き・喜怒哀楽（兜でも体で）: core.js は拾った瞬間 p.joyT = JOY_T（0.6 秒）、ボス戦（bossState 'fight'・ボスが 14u 以内）の間 p.braveK を 3/秒で 1 へ（見た目だけ）。anim.js の knightPose は待機の枝で braveK の構え（BRAVE: 前傾・腰 −0.05・顎・腕を前へ。fidget の後・脚の ikLeg の前なので足は床のまま）、表情の直前に joyK の喜び（JOY_ARM へ前の腕を寄せ 2 回弾ませる・頭を上げる）を入れ、mood に 'joy'・'brave' が加わった（優先: 勝ち＞痛み＞あわて＞喜び＞力み＞構え＞不安＞平常）。のぞき穴の光の色は MOOD_EYE、素顔の表情は FACE_MOOD で既存の顔へ写す（pixelknight.js は同じ写しを直書き）。3D の騎士の光は材質を騎士ごとに clone して色を変える。吹き出しは render.js の knightEmote の MARK に joy・brave。テスト「喜怒哀楽（兜でも体で）」・shots/emotes-armor。確かめ方: scratchpad の emo.cjs・emo3.cjs（headless の 3D は 12fps なので腕が上がりきるまで 250ms 待つ）
- 2026-12-10 動き・物とのやりとり（拾う）: core.js は拾った瞬間に p.joyDx（物の中心の前後・向き込み）と p.joyDy（足元からの高さ）を残す。anim.js の grabK(joyT)（GRAB: 0〜reach 0.1 秒で伸ばし、hold 0.22 秒までつかみ、back 0.1 秒で離す）で前の手を ikArm で物へ、前傾 GRAB.lean・待機なら腰を GRAB.dip 落として脚を ikLeg で同じ足首へ解き直す。joyK は hold の後から掲げる（JOY_T は 0.9 秒）。P.grab・P.joy は PoseTrack の補間の対象外（pose(1) には残らない）。テスト「物とのやりとり（拾う）」・shots/pickup-grab。確かめ方: scratchpad の grab.cjs（宝を足元の前に置いて拾わせる）
- 2026-12-10 動き・個性（個体差）: anim.js の enemyQuirk(e) が e.phase（core の makeEnemy が g.rand で決める）から lean（QUIRK_TYPES の二本足 4 種だけ −0.05〜0.12）・lift（0.7〜1.3）・tempo（0.8〜1.25）を返し、enemyAnim が A.lean・A.liftK・bob の拍に入れる。bipedLegs は振り出しの上がりに A.liftK を掛ける（接地中の前後は変えないので滑らない）。2D は figures.js の drawEnemy で ctx.rotate(−A.lean)（足元が原点）、3D は poseEnemy で g.rotation.z = −A.lean（向きの rotation.y の内側）。テスト「個性（個体差）」・shots/enemy-quirk。確かめ方: scratchpad の quirk.cjs（歩いている亡者を写して phase を変えた 4 体を並べる）
- 2026-12-10 動き・攻撃の手応え（倒しきれない当たり）: hitfx.js の hitStop('enemyHit', weapon) = 0.022×武器の stop、app.js の handleEvents が enemyHit で hitstop を置く。anim.js の enemyAnim が knock（HIT_KNOCK 0.14×kick×face×ease(hitT/0.12)、体の座標の前が +）と jit（HIT_JIT 0.035×sin(time·95)×hitT/0.12、描画の時刻なのでヒットストップ中も震える）を返し、2D は drawEnemy の translate、3D は poseEnemy の g.position.x（×face で世界へ）に足す。当たり判定は動かさない。テスト「攻撃の手応え（倒しきれない当たり）」・shots/hit-knock。確かめ方: scratchpad の knock.cjs（体力 99 の亡者に槍を当てて hitT > 0.07 で止める）
- 2026-12-10 動き・四足（関節）: anim.js の beastLegJoints(hip, paw, front, sw)（BEAST_LEG: 上 a 0.3・中 b 0.27・下 c 0.18）が付け根→肘／膝→手首／飛節→足先の 3 節を返す。下の節は接地中は脚の線へ follow 0.6 だけ傾け（前足は立つ・後ろ足は飛節 hock 0.32 だけ後ろ）、振り出し sw（beastLegs の返り値に追加、0〜1）で前足は curl 1.25 で手首を折り・後ろ足は fold 0.7 だけ飛節を曲げる。上 2 節は 2 本の骨の IK（前足の肘は後ろ・後ろ足の膝は前）。届かないときは付け根→足先の 1 本の線に比で並べる（今の長さでは起きない）。figures.js・pixelenemy.js は 3 節を描き、models.js は節（cap）と関節の球と爪を g の子にして毎コマ関節から置く。mergeStatic の keep は q の中の { seg: [...] } のような入れ物の中も辿る（以前は配列と Object3D だけで、入れ物の中の部品がまとめられて消えた）。魔物のドット絵の指紋を更新。テスト「四足（関節）」・shots/beast-joints。確かめ方: scratchpad の beastj.cjs（敵に px・py・hitT などを入れないと描かれない）
- 2026-12-10 色覚の違い（tools/cvd.js の simulate・deltaE・closest、Machado 2009 の重さ 1.0 の行列＋CIELAB ΔE76）: ボスの予兆の色を anim.js の TELL_COL（orange・purple・white・water・red・green・warp）にまとめ、BOSS_TELL はそれを指す。1〜3 型・通常の見え方で最も近い 2 色が ΔE 26.6（以前 4.4: 1 型の術と瞬間移動）、暗い背景 #0a0c18 に対する明るさの比 3:1 以上（瞬間移動の青 3.4 がいちばん暗い）。色を変えるときは node tools/cvd.js で確かめる。テスト「ボスの予兆の色は色覚の違いでも見分けられ…」・shots/tell-cvd。確かめ方: scratchpad の tellcvd.cjs（墓守に 7 つの溜めをさせて撮影し、numpy で模擬の色に変える）
- 2026-12-10 スマホの HUD の文字（ui.js の hudScale(rect, s, opt)・HUD_MIN_CSS 10・HUD_HALF 470）: 2D は opt.cssPx（render.js の pxScale）、3D の通常画面は c.width / c.clientWidth を渡し、HUD と知らせだけ s を max(s, min(見出し 20 が 10 CSS px になる倍率, (rect.w/2 − reserveRight − safe.r)/HUD_HALF)) にする。VR の板は cssPx を渡さないので従来どおり。知らせは HUD の中央の枠の下（this.hudBot）より下に置く。測り方: scratchpad の textsize.cjs（ui.text を差し替えて文字の高さ × innerWidth/キャンバスの幅で CSS px、8 寸法 × 10 画面）・textsize_hud.cjs・overflow_hud.cjs・hudtouch.cjs（タッチ付き・一度タップして操作部を出す）。メニュー・操作説明・割り当ての文字（4〜9px）と縦持ちの HUD は未対応。テスト「HUD はスマホの横画面でも読める大きさで…」・shots/hud-phone
- 2026-12-10 スマホの一覧メニューの文字（ui.js の menuScale(app, rect, s, opt)・MENU_MIN_CSS 13・MENU_SCREENS）: settings・paused・gameover の画面で、図（art）のない一覧だけ s を max(s, min(項目 30 が 13 CSS px になる倍率, rect.w/900)) にする（cssPx を渡さない VR の板・タイトル・図鑑・割り当ての図は従来どおり）。大きくしたとき（this.menuBig）は枠の下の案内も 26。ポーズの地図は menu.id === 'pause' のときだけ（ポーズから開いた設定では出さない）。測り方: scratchpad の textsize_menu.cjs・overflow_menu.cjs（play を先に開かないとゲームオーバーの項目が g を読めず落ちる）・menushot.cjs（568×320 で前後）。テスト「設定・ポーズ・ゲームオーバーの一覧はスマホでも…」・shots/menu-phone
- 2026-12-10 地図の文字（ui.js の withMin(px, fn)・MAP_MIN_CSS 10）: ポーズとステージ開始の stageMap を描く間だけ minText を max(元, 10×cssPx) にする（VR の minText のほうが大きければそちら、終わったら戻す）。ポーズの枠は this.menuPw = min(W − 40ms, 760ms)（項目が短いので細く。他の一覧は 1240ms のまま）、地図の top・bot は実際の枠（(H − 40ms)/2 − hT/2）と案内の行の下端から、half は menuPw/2。横長の地図は凡例の行の分（fs(13s)）だけ下げ、縦長の凡例は地図の下端＋12s＋fs(13s)。確かめ方: scratchpad の bannershot.cjs（568×320 のステージ開始と塔のポーズ）・bannershot_d.cjs（1280×720）。テスト「地図の数字・凡例はスマホでも…」・shots/map-phone
- 2026-12-10 縦持ちの HUD（ui.js の hud の two・cy、hudScale の HUD_ROW 600）: this.portrait のとき中央の枠（ステージ・時間）を 2 段目（top + 92s）へ下ろし、hudBot・上の影もそれに合わせる。hudScale の fit は縦持ちなら (rect.w − reserveRight − safe.l − safe.r)/HUD_ROW。menu の「収まらないときは行の切れ目で区切る」は total > visH + 0.5・floor(visH/lh + 1e-6)（ちょうど収まるときに誤差で最後の行を切っていた）。確かめ方: scratchpad の ptouch.cjs（縦 3 寸法・タッチ付き・HUD の文字の CSS px と重なり、ポーズも撮る）。テスト「縦持ちの HUD は 2 段にして…」・shots/hud-portrait
- 2026-12-10 狭い横画面の操作説明（ui.js の howtoK(app, pw, s, opt)・HOWTO_K 1.7、controlsArt の only、app.js の howtoPage）: howto で縦持ちでなく cssPx があり、3 枚並べた 1 枚の幅が 230 CSS px 未満なら、図の行を HOWTO_K 倍の高さにして ctx.scale で 1 枚（app.howtoPage）だけ描き、下に「◀ 名前 n/3 ▶」と押せる範囲（hits の adj）を置く。図の項目は info のまま adj を持つ（キーで選ばれない。pointerPick は adj のある info を通す）、navigate は howto なら選んでいる項目によらず ←→ で items[0].adj。openHowto は使っている操作（pad → 1、touch・pointer: coarse → 2）の図から見せる。図の中の文字だけ最小を上げる案は、ラベル同士が重なって没にした。確かめ方: scratchpad の textsize_howto.cjs・overflow_howto.cjs・howtopg.cjs（タップでめくる）。テスト「狭い横画面の操作説明は図を 1 枚ずつ…」・shots/howto-phone
- 2026-12-10 割り当て画面の文字（ui.js の menuScale・padmapArt・PAD_MIN_CSS 9）: menuScale は art が keymap・padmap だけの一覧も大きくする（controls は howtoK が別に扱う）。padmapArt は withMin(9×cssPx) で描き、丸の中は padLabel が 3 文字以上なら '下右左上'[i]、肩・中央の札は文字の幅＋0.8 字・高さ 1.35 字まで広げる。Select・Start の札は gh×0.24 へ上げた。割り当ての画面は openSettings の後に開かないと screen が title のままで、測っても大きくならない（scratchpad の textsize_kp.cjs・overflow_kp.cjs・kpshot.cjs は設定から開く）。テスト「設定・ポーズ・ゲームオーバーの一覧は…」に割り当ての図の場合を追加・shots/keymap-phone
- 2026-12-10 操作説明の 4 枚目「きまり」（ui.js の howtoRules(ctx, lines, w, h, s)、app.howtoPages）: howtoK が効く狭い横画面では、図の下の説明の行（info）を高さ 0 にして描かず、図の板の 4 枚目に同じ HOWTO_K 倍で折り返して並べる（34s から板に収まるまで 1s ずつ下げる・段落の間 0.45 行）。ui.menu が app.howtoPages = HF ? 4 : 3 を置き、openHowto の adj はその数で回す。案内の行も menuBig（26）に。667×375 で説明 7.6→10.6px・案内 7.2→9px。縦持ちの操作説明（6.5〜7.6px）は未対応。確かめ方: scratchpad の ts_rules2.cjs・of_rules.cjs・howtopg.cjs（4 回めくる）。テスト「狭い横画面の操作説明は 4 枚目「きまり」に…」・shots/howto-rules
- 2026-12-10 縦持ちの操作説明（ui.js の howtoK・HOWTO_KP 2.2・HOWTO_PT 1.4）: 縦持ちで cssPx があるときも 1 枚ずつめくる形にし、倍率は HOWTO_KP、図の行の高さは it.h × HF × HOWTO_PT（縦 3 枚の 3.6 倍は使わない）。図を拡大せず幅いっぱいに描く案は文字が 4〜7px のままで没。「きまり」の折り返しは w − 90s（枠の線に近かった）。320×568 で図の文字 9〜13px・説明の行 13px。確かめ方: scratchpad の ts_p.cjs・of_p.cjs・ppg.cjs（375×667 でめくる）。shots/howto-portrait
- 2026-12-10 案内の行の大きさ（ui.js の HINT_MIN_CSS 10）: 枠の下の案内（選ぶ↑↓…）は cssPx があり タイトルでなければ max(元, min(10 CSS px, 画面の幅 − 24s に収まる大きさ, 34s))、位置は枠の下端 + max(20s, hz/2 + 6s)。操作説明の頁の名前（◀ 名前 n/4 ▶）も max(26s, min(10 CSS px, 34s))。320 幅の設定は幅で 8.5px に止まる。測り方: scratchpad の ts_h.cjs・of_h.cjs（設定の最後の行と案内の「重なり」は見えない切れた行なので無視してよい）。テスト「メニューの案内の行と…」・shots/hint-phone
- 2026-12-10 割り当ての図と説明の行（ui.js の PAD_MIN_CSS 9→10、menu の fi・li）: キーボードの図（keymapArt）も withMin(PAD_MIN_CSS×cssPx) で描く（縦持ち 6.8px だった）。一覧の説明の行（info）は menuBig（スマホで一覧を大きくした画面）なら 28s・行の高さ 28×30/22（以前 22s で 7.8〜9.5px）。折り返しの覚えのキーに fi を足した。重なりは overflow_kp.cjs で 0。テスト「割り当ての図と一覧の説明の行は…」・shots/keymap-phone（撮り直し）
- 2026-12-10 操作説明の図の倍率を高さから（ui.js の howtoK(app, pw, s, opt, H)・HOWTO_KMAX 2.6）: 1 枚ずつ出す横画面では、倍率を max(HOWTO_K, min(HOWTO_KMAX, (H − 344s)/250s))（344s = 上下の余白・題・案内・戻る）。H を渡さないときは従来の HOWTO_K。568×320 で 2.6 倍、図の文字 9.9〜13px。テスト「背の低い横画面の操作説明は…」・shots/howto-phone（撮り直し）。確かめ方: scratchpad の spg.cjs（568×320 で 4 頁）
- 2026-12-10 操作説明の「戻る」と短い案内（ui.js menu）: HF（1 枚ずつの操作説明）のときは項目の文字を max(30s, min(13 CSS px, 行の高さ×0.6))。枠の下の案内は 10 CSS px で幅に収まらなければ短い言い方（↑↓ 選ぶ　決定キー 決定　←→ 変更　戻るキー 戻る）に替える。縦持ちの図の倍率 HOWTO_KP 2.2→2.45。これで設定・操作説明・割り当て・ポーズは 8 寸法すべて 10 CSS px 以上（▼◀▶ の記号を除く）。タイトルと図鑑は未対応（scratchpad の ts_all.cjs で測る）。テスト「操作説明の「戻る」は…」
- 2026-12-10 図鑑の文字（ui.js の ZUKAN_MIN_CSS 10）: draw が zukan を withMin(10×cssPx) で描く。wrap は this.fs(size) で測って折り返す。予兆の色の札の大きさも this.fs、見出し「予兆の光の色」は札の高さの分だけ上へ。雑魚の図（render.js zukanTell）は 8 番目の引数 labPx（ui が this.fs(18s) を渡す）で見出しの大きさを受け、18s より大きいときは箱ごとの見出しをやめて「溜めの姿 → 避け方　{how}」の 1 行にまとめる（幅に入らなければ how だけ）。図鑑の一覧の項目も max(30s, min(10 CSS px, 行の高さ×0.6))。測り方: scratchpad の ts_z.cjs・zkshot.cjs（全魔物を見たことにして頁を撮り、文字の枠の重なりを数える）。テスト「図鑑の文字は…」・shots/zukan-phone
- 2026-12-10 タイトルの文字（ui.js の TITLE_MIN_CSS 10）: title() の m(px) = cssPx があれば max(px, min(10 CSS px, px×1.8))（副題・ハイスコア・制作注記・参考作品・音の案内）。タイトルの項目は図鑑と同じく max(30s, min(10 CSS px, 行の高さ×0.62))。枠の下の案内の幅合わせ（短い言い方）はタイトルにも効かせた。音の案内は案内の行から max(30s, 字の高さ×1.2) 上へ。確かめ方: scratchpad の ts_t.cjs・of_t.cjs・tshot.cjs・contrast.cjs（91 か所すべて 4.5 以上）。テスト「タイトルの文字は…」・shots/title-phone。これで UI は 10 点（実機の確認は人待ち）
- 2026-12-10 開始直前の押下の持ち越し（core.js の READY_BUF 0.2）: mode 'ready' の残り 0.2 秒に押した跳ぶ・投げるは p.buffer / p.atkBuf に覚え、GO の瞬間に通常の先行受付の長さ（bufferTime・attackBuffer）にして最初の play の歩で効かせる。それより前の押下は従来どおり捨てる。キーから画面までの遅れの測り方: scratchpad の lat.cjs（renderer.render を差し替えて、補間した騎士の位置が動いた最初のコマまでの時間。中央値 26〜33ms）。ブラウザでの確認は readyjump.cjs（2D は /play/、3D は /play3d/）。テスト「開始（READY→GO）の直前 0.2 秒に…」・shots/ready-jump
- 2026-12-10 タッチの遅れの測り方: scratchpad の tlat1.cjs（844×390・dpr 1・タッチを CDP で模擬。.t-jump の pointerdown と Space の keydown の e.timeStamp から騎士が動いた最初のコマまで）。同じ条件でキー 17ms・タッチ 41〜61ms だが、差は pointerdown が e.timeStamp から 20〜30ms（時々 300ms 超）遅れて届くブラウザ側の分で、処理が走ってからはキーと同じ。dpr 3 の headless は 13fps しか出ず遅れが大きく出るので、比べるときは dpr 1 で同じ条件にすること。入力は 10 点（実機は人待ち）
- 2026-12-10 ステージの作り直しの片付け（render3d.js の disposeGroup、dispose.js）: setStage と VR の額縁の作り直しは disposeModel で材質と絵まで捨てる（以前は形だけで、GPU の絵がステージごとに 13→48 と増えた）。ステージをまたいで使い回す絵は userData.shared（光の粒の _glowTex）。disposeModel は共有の材質（MAT など）の map も残す（.clone() した材質は絵を共有するため）。測り方: scratchpad の texleak.cjs（vr で IWER。6 ステージ 2 周の renderer.info.memory）・vrcalls.cjs（XR の 1 コマの描画命令: 道中 203〜327、両目ぶん）。テスト「ステージを作り直すと…」・shots/vr-stage-cycle
- 2026-12-10 起動の読み込み（tools/preload.js の modulePreloads・injectPreloads、build.js）: ビルドで遊ぶページ（play・play3d）の main.js から静的な import をたどり（import map の three・addons も解く）、`<link rel="modulepreload">` を import map の後・最初の <script src> の前に入れる（import map より先にモジュールを読み始めると import map が無視される）。import の連なりは 7 段（main→app→audio→synth→mml、three.module→three.core）。測り方: scratchpad の loadtime.cjs（RTT・BW の環境変数で応答を遅らせる。V=1 で読み込みの順と時刻）・preloadchk.cjs。往復 150ms・200KB/s で 2D 2.13→1.67 秒・3D 5.13→4.79 秒。3D の残りは three の転送（ミニファイには全作品共通の依存の追加が要るので見送り）。テスト tests/preload.test.js・shots/load-preload
- 2026-12-10 動き・足音タイミング（床の材質）: core.js の floorMat(g, b)（FLOOR_MAT: 墓地・村・洞窟 dirt、塔・城塞・魔城 stone。片側の足場 T.PLAT と移動床は wood。地形のない試験用の g は dirt）を step・land・eStep の mat に入れる。音は sfx.js の stepFor(mat, armor)（step・stepArmor・stepStone(Armor)・stepWood(Armor)）と land の landStone・landWood（雑魚の足音は mat を受け取るだけで今は同じ音）。2D の走りの土煙は土 2・石 1・木 0 粒（render.js knightFX）。テスト「足音タイミング（床の材質）」・shots/floor-steps。確かめ方: scratchpad の floormat.cjs（audio.sfx を差し替えて鳴った音の名前を数える。板の上へは 4 マス幅の T.PLAT を探して置く）
- 2026-12-10 動き・カメラ（横の追従）: 描くカメラのばねを shared/camfollow.js の camFollow(c, cx, cy, dt)（CAM_W 11 の臨界減衰・CAM_SUB 1/240 秒刻みで刻みの間は前後を補間・論理カメラから CAM_MAX 1.2u/0.8u 以内・6u 以上離れたら跳ぶ）にし、2D（render.js）と 3D の通常画面（render3d.js、VR 中は使わず null に戻す）で共用。返り値の rx・ry を描く。以前 3D は論理カメラ（core の g.cam、押し出しで 1 歩に速さが跳ぶ）をそのまま描いていた。補間なしの刻みだと 144Hz で 1・2 刻みが交互になり加速度 375u/s² の揺れが出た。テスト「カメラ（横の追従）」・shots/cam-follow。測り方: scratchpad の camacc.mjs（論理・描くカメラの加速度と fps 別）・cam3d.cjs（ブラウザの 3D で render の dt を使って速さの跳びを測る。performance.now で割ると headless の不揃いなコマで数字が暴れる）
- 2026-12-11 動き・揺れ物（3D のマント・羽根）: render3d.js の capeFollow(g, p, px, py, dt)（poseKnight と伸び縮みの後、鎧のある間だけ）が shared/cape.js の CapeSim を 2D と同じ引数（付け根＝マントの板の根元の世界の位置、frontX＝px + (肩 − 0.05)·face、地形は core の tile が SOLID）で進め、板の頂点を「行（根元 0〜裾 1）の割合の鎖の点 ＋ 静止の形での幅の向き（世界）」へ置いて worldToLocal で戻す。models.js の P.cape による曲げはその後で上書きされる（鎧なしでは使わない）。2D の羽根のばね（render.js knightFX の plA・plV）は 1/240 秒刻み＋補間（plO・plAcc）。テスト「揺れ物（3D のマント・羽根）」・shots/cape-3d。確かめ方: scratchpad の cape3d.cjs（render を包んで騎士の近くからもう 1 回描く。敵は 50ms ごとに消す）
- 2026-12-11 動き・反応と重さ（着地の重さ・3D の土ぼこり）: core.js は着地で landK > LAND_THUMP_K（1.12）のときだけ g.fx に { kind: 'thump', t: THUMP_T 0.2, a: landThump(landK)（0.05〜0.16u）} を置く（普通のジャンプは k≈1 で動かない）。thumpY(fx)（export）が画面の下へのずれ（60ms で沈みきり、ゆっくり戻る）を返し、2D（render.js、camFollow の後）・3D の通常画面（render3d.js、カメラの位置と lookAt の前）が cy から引く（shakeK に従う）。横の shake は 2D では pow(t,1.5)·0.7 で小さすぎて見えないので使わない。3D の土ぼこりは別の Points（this.dustP = makeParticles(true): 色に透明度の 4 成分・dustTex の丸い粒・加算でない・size 0.5・fog なし）で、land（土 4+6k・石は半分・木なし）と skid（土 8・石 4・木なし）を onEvents の dust() で出す（横へ低く広がって drag 4 で止まり、ゆっくり持ち上がって薄れる）。以前は光る粒（加算）で暗い茶色がほぼ見えなかった。2D の着地の土煙も 土 5+3k・石 3+3k・木なし。テスト「反応と重さ（着地の重さ）」・shots/land-weight。確かめ方: scratchpad の landthump.cjs（6u から落として着いた瞬間を撮る）
- 2026-12-11 動き・ジャンプ着地（着く前の準備）: core.js は lookAt の後で p.floorD（接地中 0、宙では surfaceBelow までの高さ、床が無ければ 9。見た目だけ）を置く。anim.js の reachK(p)（落ちる速さ 1u/s 以上・床までの時間 floorD/−vy が REACH.t 0.13 秒未満で ease(1 − tc/REACH.t)）で、knightPose の跳躍・落下の枝の最後（jumpKick の後）に REACH の脚（前 [0.28, 0.3]・後ろ [−0.12, 0.2]）・足首（前 −0.2・後ろ −0.1: 宙の AIR_ANK.fall より上げる。「足首つま先（宙）」のテストの「落ちるほどつま先が上がる」を崩さないため）・腕を前へ 0.35 を混ぜ、P.reach に残す。テスト「ジャンプ着地（着く前の準備）」・shots/land-reach。測り方: scratchpad の reach.mjs（PoseTrack で floorD を 9 にした場合と比べる）・reachshot.cjs（床までの時間で hitstop をかけて止めて撮る。3D は 12fps なので窓 0.1 秒）
- 2026-12-11 動き・方向転換（ドット絵の決めコマ）: pixelknight.js の bootKind は P.rev > 0.3 の後ろの脚を 'toe'（踏ん張りの足はつま先を立てる）、keyFX は P.rev > 0.2 で後ろの足から体の後ろへ床のすぐ上（OY−1）に筋（長さ 4+10·rev ドット・先は網点）・OY−2 に砂粒・筋の端に DUST を空いた画素へ置く。REV.lean 0.38→0.5。P.rev は smoothPose のばねで補間されるので切り返しの最初のコマは弱めに出る。テスト「方向転換（ドット絵の決めコマ）」（document を模して putImageData の画素を数える）・shots/rev-pixel。確かめ方: scratchpad の revpix.cjs（右へ走ってから左を押し、revT > 0.06 で hitstop をかけて撮る）
- 2026-12-11 動き・重心（投げ・壁押し）: anim.js の THROW_COM（[経過秒, 腰の前後 u]: 0→−0.04、溜め 0.03→−0.13、振り抜き 0.07→+0.09、0.12→+0.06、THROW_T→0）を keyed で引き、knightPose の投げの最後で idle（しゃがみ・着地の沈み・拾う間を除く）なら P.hipX に足して IDLE_FX へ ikLeg で脚を解き直す。重心（bodyCom）はふだん 1.2cm → 溜め −3.4cm → 振り抜き +5.9cm で、両足 −11.5〜+8cm の間。壁押しの重心は後ろの足と壁の手の間（測っただけで変更なし）。テスト「重心（投げ・壁押し）」・shots/throw-com。測り方: scratchpad の comthrow.mjs・throwcom.cjs（投げのキーは KeyZ/KeyJ。KeyX は跳ぶ）
- 2026-12-11 動き・接触（走り出し）: smoothPose の⑥（run・p.prev が idle/crouch・p.st < START.a 0.1）: 待機・しゃがみの間（③④⑤の早い return の中も）毎コマ両足首の世界の位置を prev._rest（向きは _restF）に覚え、走り出しの最初のコマで prev._start にする。目標の足首と 2cm 以上離れているか目標で宙にある足は、そこから目標の足首へ ease で運び START.lift 5cm の弧、床の同じ場所の足は動かさない（ikLeg）。運ぶ間はばねの速さを 0 に、目標で床にある足は lock に渡す（渡さないと運び終わりの次のコマで 6cm 床を滑った）。向きを変えて走り出すとき（_restF が違う）は合わせない（体ごと裏返す。合わせるとつなぎのテストで 23cm 飛んだ）。直す前は床に着いたまま 1 コマ 10〜18cm 滑った。テスト「接触（走り出し）」・shots/start-step。測り方: scratchpad の runstart.mjs・pops.mjs・startb.cjs
- 2026-12-11 動き・待機（鎧なしの仕草）: anim.js の idleFidget は鎧なしなら BARE_FIDGET（wait 2.5・every 5・dur 1.4、'rub'・'sneeze'・'peek'）を使う（armorT の間はしない）。applyFidget の sneeze は P.sneeze（口の開き。P.mouth は mouthK との max）、peek は P.peek（P.lookBack は p.lookBack との max なので、2D は頭が裏返り 3D は首が回る）。peek・sneeze は knightPose の既定値に 0 で入れてある（無い鍵を smoothPose のばねに通すと NaN になる）。テスト「待機（鎧なしの仕草）」・shots/bare-fidget。確かめ方: scratchpad の barefid.mjs・barefid.cjs（鎧を外して仕草ごとに止めて撮る）
- 2026-12-11 動き・待機（片膝）: anim.js の REST（after 30 秒・in 0.9 秒・step 0.14u・lift 0.06u・hip＝膝が床に着く腰の高さ・knee＝後ろの脚の角度）、restK(p, te)（idle・st ≥ after・lookK ≤ 0.2・braveK なし・投げなし・joyT なし・あわてなし）、applyRest（待機の脚の ikLeg の後: 前の足を 0〜0.4 で弧を描いて一歩前、0.3〜1 で腰を落とし後ろの脚を立ち姿の IK から膝つきの角度へ。途中で足首が床に入るときは ikLeg で床へ）。P.rest（0〜1）。仕草は after − 0.3 秒以降はしない（after を 12 秒にすると仕草が 2 種しか出ず、仕草のテストが落ちた）。腕は前の膝に手が来る角度 [0.05, −1.05]（関節を総当たりして決めた）。テスト「待機（片膝）」・shots/idle-rest。確かめ方: scratchpad の rest.mjs・restb.cjs（p.st を 29.5 にして待つ）
- 2026-12-11 動き・つなぎ（着地→走りの受け）: anim.js の LAND_RUN（t 0.16 秒・sink 0.07u・lean 0.14・head −0.1・arm）を knightPose の走りの枝で plantRun の前に入れる（p.prev が fall/jump・p.st < t、強さは landK を 0.5〜1.3 に収めて掛ける。P.landRun に残す）。腰を落とす前に両足首の位置を覚え、plantRun の後で宙の足（床 +0.5cm より上）だけ ikLeg で同じ位置へ戻す（戻さないと後ろの足が 2 コマ早く床に着いて 16cm 滑った）。テスト「つなぎ（着地→走り）の受け」・shots/land-run-absorb。測り方: scratchpad の landrun2.mjs・lrb.cjs（landRun > 0.4 で止めて撮る）
- 2026-12-11 動き・足首つま先（立っている間のかかと）: anim.js の heelUp(P, key, r)・HEEL（throwK 7・throwMax 0.55・brave 0.4）: 立ち位置（IDLE_FX）の足のつま先を床に残して足首を TOE·(1−cos r), TOE·sin r だけ動かし ikLeg で解き直し、足首角を r に。立ち投げは THROW_COM の腰の前後が +0.02 を越えた分、構えは P.brave に比例して後ろの足に掛ける。smoothPose の⑦: idle で目標の足首角 > 0 の足は、描く足首の高さから足首角を asin((高さ − 床)/TOE) に決め直す（ばねで脚と足首の進み方がずれて、つま先が 1.3cm 床に入った）。テストの「足は床の同じ所」はつま先で比べるように直した。shots/heel-lift。確かめ方: scratchpad の heelb.cjs（ankB > 0.2 で止める。投げを何度か押す）
- 2026-12-11 動き・物とのやりとり（手に持つ）: core.js は拾った瞬間に p.joyItem（kind・weapon・id −1）を残す（見た目だけ）。anim.js の heldItem(p)・HELD（scale 0.5・out 0.18 秒・c 0.3＝物の中心までの高さ）が { item, e（手へ寄った割合 GRAB.reach 秒で 0→1）, s（大きさ）, ox, oy（拾った場所、足元から前・上）} を返す。2D は render.js が drawKnight の直後に描く手の関節（knightJoints(fx.pose, 1).armF[1] に伸び縮みと向きの倍率を掛ける）へ drawItem を置き、3D は render3d.js が items の sync の後に p.joyItem をキーに itemModel を作り、parts.armF.hand の getWorldPosition へ置く（knight.updateMatrixWorld(true) を先に）。テスト「物とのやりとり（手に持つ）」・shots/pickup-held。確かめ方: scratchpad の heldb.cjs（足元の前に物を置き、拾ってからの秒で止めて撮る）
- 2026-12-11 動き・上下半身連動（投げ・待機・骨盤）: anim.js の THROW_TWIST（[経過秒, rad]）を投げの重み w で P.twist に混ぜる（梯子では混ぜない。w で混ぜないと走りながらの投げの終わりでひねりが跳ぶ）、待機は P.twist = IDLE_TWIST(0.07)·I.shift、走りは P.pelvis = −PELVIS_K(0.35)·twist。models.js は q.body.rotation.y = pelvis・q.torso.rotation.y = twist − pelvis（胴は腰の子）。2D は pelvis を使わない。描く溜めのひねりはばねで −0.1 程度にしか届かない（溜めが 0.03 秒と短いため）。テスト「上下半身連動（投げ・待機・骨盤）」・shots/throw-twist。確かめ方: scratchpad の twistb.cjs（3D は 12fps で溜めを撮り逃すので振り抜きだけ）
- 2026-12-11 動き・アニメ原則（重なり）: smoothPose の spring に速さの倍率 k を足し、DRAG（armF・armB 0.62、head 0.7）を idle・crouch・走り出し（run で p.prev が idle/crouch）だけで使う（投げ・跳躍・やられで使うと踏み切りの腕の振り上げと着地→走りのつなぎのテストが落ちた）。止まると腰→胴→腕→マントの順に落ち着く。テスト「アニメ原則（重なり）」（DRAG は export の可変の物なので、テストで 1 にして比べて戻す）・shots/stop-overlap。測り方: scratchpad の overlap.mjs（NODRAG=1 で比べる）・ovb.cjs
- 2026-12-11 動き・個性（大きさ・色）: anim.js の QUIRK（size 0.9〜1.1・tone 0.86〜1.1・warm 0.08）、enemyQuirk が size と tint（[r, g, b] の倍率）を返し、enemyAnim の A.size・A.tint に。bipedLegs の歩幅は 4·footAmp·A.size、core.js の enemyStep の区切りも amp·size（歩幅と絵の倍率をそろえないと接地の足が滑る）。2D は figures.js drawEnemy で ctx.scale(size)（猫背の回転の後）と setEnemyTint（pixelenemy.js の flush が輪郭 k 以外の色に掛ける）、3D は poseEnemy で g.scale に size を掛け、初回に材質を自分用に写して色に tint を掛ける（userData.tinted・ownMat。片付けは disposeModel が写した材質を捨てる）。テスト「個性（大きさ・色）」・shots/enemy-size。確かめ方: scratchpad の quirk2.cjs（大きさの順に 4 体並べる）
- 2026-12-11 動き・喜怒哀楽（哀・3D の喜び）: core.js の resetAttempt が復活（fresh でない）で p.sadT = SAD.t（1.8 秒、見た目だけ）。anim.js の sadK(p)（in 0.3・out 0.6 秒）で、idle・run（run は半分・上半身だけ）の間、投げ・構え・喜び・拾う・勝ちでなければ SAD（前傾 0.3・頭 0.42・腰 −0.05・腕を下げる・マントを下げる）を混ぜる。待機は腰を落としても ikLeg で足を同じ所に。mood 'sad'（喜びの次、力みより前）・MOOD_EYE.sad 暗い青・FACE_MOOD.sad = 'worried'（pixelknight.js も同じ写し）。3D はのぞき穴の光を暗く細く、2D の吹き出しは「…」と落ちるしずく。3D の喜びの腕は models.js で armF[0] が 1.8 を越えた分だけ肩を x 回転で手前へ開く（最大 0.5rad。手が頭より 0.4u 手前へ出る）。テスト「喜怒哀楽（哀）」・shots/emote-sad。確かめ方: scratchpad の sadb.cjs（p.sadT を入れて止める）・joyz.cjs（手と頭の世界の位置）
- 2026-12-11 動き・視線（雑魚が目で追う）: anim.js の GAZE（types＝首の高さ: 亡者 1.5・骸骨兵 1.6・鉄塊鬼 2.0、range 9u、max [−0.6, 0.7]rad、rate 5/秒、eye 1.2＝騎士の頭の高さ）と gazeTarget(e, px, py)（前にいる騎士だけ。背の高さは enemyQuirk の size を掛ける）。core.js の enemyGaze(g, e)（export、enemyStep の直後）が e.gaze を寄せる（見た目だけ、倒れた騎士なら 0 へ）。enemyAnim の A.gaze を 2D ベクター（亡者・骸骨兵の頭の rotate ×0.8、鉄塊鬼の兜 ×0.6）・ドット絵（亡者・骸骨兵の頭のスタンプを 0.12u×gaze 上下、鉄塊鬼の兜は首 [0.18, 1.0] を支点に rot）・3D（q.head.rotation.z）で使う。2D ベクターの騎士の振り向きは頭の横の倍率を cos(π·lookBack)（最小 0.3）にして途中の向きを挟む。テスト「視線（雑魚が目で追う）」・shots/enemy-gaze。確かめ方: scratchpad の gazeb.cjs（3 種を前に置き、騎士を 2.6u 持ち上げて止めて撮る）
- 2026-12-11 動き・足首つま先（しゃがみのかかと）: anim.js の crouchBalance(P, heel) は脚を解くたびに heelUp(P, 'legB', heel) を掛けてから重心を合わせる。しゃがみは HEEL.crouch 0.55 × ease(crouchK)、立ち上がりは HEEL.crouch × (1 − e) で下ろす。CROUCH_HIPX も同じかかとで決める。smoothPose の③は、目標でかかとを上げた足（目標の足首角 > 0）を目標の足首の位置と角度に合わせ、床の足も足首角を目標に合わせる（合わせないと立ち上がりの終わりにつま先が 0.5cm 床に入った）。テスト「重心（しゃがみ）」はつま先で比べ、かかとが 8cm 以上上がり・立てば下りるのも確かめる。shots/crouch-heel。確かめ方: scratchpad の crouchheel.cjs
- 2026-12-11 17:50 動き: 足を母指球（BALL 12cm）で前後 2 枚に折る footFlex を anim.js に入れ、3D・ベクター・ドットに反映。足首つま先 9→10、平均 9.68（toe-flex）
- 2026-12-11 動き・歩き（3D の膝）: anim.js の BIPED3（D＝腰の付け根から足首の高さ・a/b＝腿・すね、振れの端でも届くよう √(D²+amp²)×1.01 まで伸ばす・heel）、legIK2(x, y, a, b)（膝は前）、bipedLeg3(type, L) が th・kn・ft を返す。models.js の亡者・骸骨兵・鉄塊鬼の脚は腰の pivot の子に膝の pivot（userData.knee）、その子にすねと足先（userData.ft）。mergeStatic の mark は残す物の userData の中も辿る（以前は足先の部品がまとめられて、足の転がりが 3D で効いていなかった）。BIPED の rot はもう 3D で使わない。テスト「歩き（3D の膝）」（models3d.test.js）・shots/enemy-knee3d。測り方: scratchpad の slip3d.mjs・walk3d.cjs
- 2026-12-11 動き・走り（接地の長さ）: anim.js の PLANT_END 0.62→0.74。plantRun が蹴り出しでかかとを上げる間もつま先を床の同じ所に残す（足首角は 0.75 で頭打ち、離れる前の 0.06 はキーへ混ぜる）。止まっている接地 17%→23%。方向転換のテストの「蹴る足は床」は足首の高さでなくつま先の高さで見る（かかとが上がるため）。テスト「走り（接地の長さ）」・shots/run-pushoff。測り方: scratchpad の duty.mjs（つま先が床で止まっている割合）・duty2.mjs（1 周期の足首・つま先の高さと位置）・pushoff.cjs
- 2026-12-11 動き・やられ（落ちる・沈む）: anim.js の SINK（pit・lava・water ごとに f＝もがく速さ・arm・sw・lean・head・leg・cape・jolt）と sinkPose(P, k, t) を、p.cause が穴・溶岩・水の死で DEAD_KEYS の代わりに使う（腕を頭の上で振り・脚を蹴り・倒れない。溶岩は最初に跳ね上がる。P.dead は 0.45 秒から上げ魂は遅れて昇る。P.sink＝1、既定 0）。テスト「やられ（落ちる・沈む）」・shots/sink-death。確かめ方: scratchpad の sinkb.cjs（core の killPlayer を死因ごとに呼んで止めて撮る）
- 2026-12-11 動き・口目（兜の気合）: anim.js の KIAI（m0 0.3・m1 0.8・息穴 (0.25, −0.09)・n 3・glow 0.8）と visorBreath(P)（P.mouth から k、息の 3 つの位置・半径・濃さと光の倍率。閉じていくほど前へ広がって薄れる）。pixelknight.js は opt.breath（figures.js が渡す。pixelknight は import を持たない）を輪郭の後に空いた画素へ網点で置き、のぞき穴の光を 3 ドット＋白い芯に。figures.js は面頬の前に放射状の白、光は fierce×glow。3D は頭の子の InstancedMesh 1 つ（加算・色の明るさが濃さ）で、のぞき穴の光を太く長く。騎士の部品の上限 70→71（tests/models3d.test.js、息のぶん）。テスト「口目（兜の気合）」・shots/visor-kiai。確かめ方: scratchpad の kiaib.cjs（投げて te 0.03〜0.05・0.07〜0.11 で止めて撮る）
- 2026-12-11 動き・攻撃の手応え（本当の押し戻し）: anim.js の KNOCK（d 0.22u・t 0.1 秒・w＝重さの係数 亡者・骸骨兵 1・牙獣 0.6・鉄塊鬼 0.35、ほかは 0）。core.js の damageEnemy は倒しきれない当たりで接地・移動床でない敵に e.kbLeft = d·w を置き、敵の更新の AI の前の knockStep が e.kick の向きへ 1 tick に d/t·TICK ずつ e.x を動かす（前の縁が SOLID か、縁の足元が SOLID/PLAT でなければ止める＝穴へ落とさない）。enemyAnim の knock は残りの e.kbLeft を足す（当たった瞬間に押された所へ跳んで見え、e.x が追いつく）。到達探索・難しさの曲線は撃たないので変わらない。テスト「攻撃の手応え（本当の押し戻し）」（当てない場合との差で測る。敵の AI が自分で歩くため）・shots/hit-push。確かめ方: scratchpad の knock2.cjs
