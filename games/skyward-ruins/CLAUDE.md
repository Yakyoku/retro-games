# games/skyward-ruins/CLAUDE.md — 作品の記録

## 判断ログ
- 2026-11-12 依頼は既存アーケード作品の再制作だったが、既存作品の名称・キャラクター・造形・音楽・面構成の再現はできないため、仕組みは依頼どおり・デザインはすべて独自に変更（SPEC.md 冒頭）。仮称 Skyward Ruins
- エンジンは依頼どおり Unity。Unity が無かったので 6000.0.64f1 LTS＋WebGL Support を /opt/unity に展開（4.5GB＋1.2GB）。ライセンス未認証でビルド不可 → 利用者の Unity ID が必要。別エンジンには切り替えていない
- ゲーム論理を UnityEngine 非依存の Core に分離 → .NET 8 でテスト（209 項目）。Unity 層は Editor 同梱 DLL＋パッケージのソースで dotnet コンパイルして検証（tools/compile-check）
- URP（WebXR Export 0.20 以降の推奨）、Linear（Unity 6 で WebXR Export の要件）、WebGL2 のみ、スレッドなし（クロスオリジン分離不要）、Brotli＋Netlify _headers
- URP アセットはリフレクションで生成（エディタ処理を URP のソースに依存させない）
- 頭部追跡は Input System の TrackedPoseDriver（<XRHMD>/centerEye*）。WebXR Export のサンプルは旧 TrackedPoseDriver なので、実機で動かなければ legacyinputhelpers の TrackedPoseDriver に切り替える
- フォントは Noto Sans JP Medium のサブセット（GitHub raw が使えず Google Fonts の text= 配信で取得）
- 2026-12-08 tools/font-check.py で、画面の文字のうち 63 字（▼・「今の向きを正面に」の今向正・設定の水・守り手紹介の文）がフォントに無く、WebGL では空白になると判明 → tools/fetch-font.py で 645 字に取り直し。文言を足したら font-check.py を通す
- Netlify：既存の `skyward-ruins-unity` は別物として触らず、新規 `skyward-ruins-cloud-yk` を作成
- ルートの package.json には依存を足していない。GitHub Actions のワークフローは作品フォルダ外（.github/）になるため ci/ に置き、配置は利用者の確認後
- 2026-12-06 藤田さんが案B（このセッションから .github/workflows へ push）を承認 → .github/workflows/skyward-ruins-unity.yml を配置。Netlify 公開の工程は「17時台に1日1回」の決まりに合わせ手動実行のときだけに限定
- 2026-12-06 CI 実行結果：Secrets は UNITY_EMAIL・UNITY_PASSWORD・UNITY_LICENSE が登録済み。Unity は起動するが認証で停止。ULF は「Machine bindings don't match」（家の PC 専用の ULF のため CI では使えない）、メール＋パスワードは「Invalid Credential（143.002）」。Unity ID のパスワード／2 段階認証／Google 等でのサインイン登録を藤田さんに確認待ち
- 2026-12-08 Netlify の _headers の `*` は後ろ全部に一致する書き方で、`/Build/*.wasm.br` のような拡張子指定は効かない恐れがある（効かないと Brotli のファイルに Content-Encoding: br が付かず、Unity のローダーが「.br を解釈できない」で止まる。decompressionFallback は false）→ tools/build.js で webgl/Build の実在ファイルを 1 つずつ正確なパスで書く（拡張子の行は予備で残す）。偽のビルドで生成を確認
- 2026-12-08 VR の UI キャンバス（正面 1.7m・高さ 0.84〜2.06m）は World Space で奥行き判定されるため、45° 起こした卓上盤面（奥の端 高さ 1.62m・奥行き 1.62m）の陰に約 55% が隠れる（タイトル・一時停止のメニュー、HUD の下段）と計算で判明（tools/vr-hud.mjs）→ UI の素材を unity_GUIZTestMode=Always の UIF.OnTop にして常に手前に描く。キャンバスを動かす案は、見上げが 30° を超えるので採らない
- 2026-12-09 CI の認証失敗を全件確認：12/6〜12/8 16:11 UTC は「Invalid Credential（143.002）」、12/8 17:40 UTC 以降の約 20 回は「User is blocked due to continuous failures（132.182）」＝失敗の繰り返しでアカウントが一時ブロック。自走の push（unity/ の変更）のたびにワークフローが自動でログインを試み、ブロックを長引かせていた。ULF は毎回「Machine bindings don't match」。→ 認証が直るまで unity/・ci/ を変える push はしない。再実行は手動（workflow_dispatch）で 1 回だけ
- 2026-12-09 藤田さんの判断で CI を手動実行だけに変更。手動で 1 回だけ実行（run 48247598222）→ ブロックは解けていたが「Invalid Credential（143.002）」。登録済みの UNITY_EMAIL と UNITY_PASSWORD の組を Unity が受け付けていない。再実行はせず藤田さんの確認待ち
- 2026-12-09 藤田さんの依頼で評価に「動き」32 観点を追加（キャラクターの動き 観点表）。core-tests に motion 計測（自機の反応・慣性・傾きの切り替え、空の敵の旋回・速さ・同時出現・重なり、戦車の移動）を作り web/motion-metrics.json に出す。初回は対象 18・対象外 14、113/180。低いのは 9 動きのつなぎ（傾きが 1 フレームで 32° 跳ぶ）・21 まばたき（全機そろって 0.5〜1 秒ごと）・31 戦車が動かない（各 4）
- 2026-12-09 見た目だけの動きの式（自機の傾き・まばたき）は Core/Looks.cs に置き、View2D/View3D と core-tests の motion 計測で同じ式を使う（表示側に式を書いて計測側で再現する二重管理をやめる）。傾きは 1 フレーム最大 3°、2D は 7° 未満で正面の絵。まばたきは uid のハッシュで機体ごとに間隔・長さ・位相を決める
- 2026-12-09 戦車は横の道しか見ておらず、縦の道（幅 1 マス）では毎フレーム反転して止まっていた → Sim.DriveTank で縦横の道をたどり、行き止まりで 0.35 秒止まって車体を回してから曲がる。速さ 12・加速 40 は Sim 内の定数（SPEC の表に無い見た目寄りの値）。決定性の記録値は Easy/1 のハッシュだけ変わった
- 2026-12-09 自機に加減速を入れた（Tuning.playerAccelFrames 3・playerStopFrames 2、SPEC の表にも追加）。速度はベクトルで目標へ近づける（軸ごとだと斜めの加速中だけ速くなる）。ボット 24 本の被弾は前後で同じ（0.42 回/10 分）。決定性の記録値は全体を取り直した
- 2026-12-09 藤田さんが Unity ID をメール＋パスワードでログインできる状態にして Secrets を登録し直し（原因は Google ログインで Unity 用パスワードが無かったこと）。手動実行 1 回（run 48300453814）でログイン成功。生成後の検証で止まった原因は、UIRoot・MenuView・AreaAsset がクラス名と違うファイルにあり Unity がプレハブ・アセットに保存できなかったこと → 同名ファイルへ分け、tools/unity-names-check.py を追加。手動実行に publish 入力（既定 false）を足し、ログイン確認の実行で本番へ公開しないようにした
- 2026-12-09 描画フレームと論理（60 回/秒）をつなぐ時計を Core/FrameClock.cs に分け、GameRunner と core-tests で同じ式を使う。旧方式（maxStepsPerFrame 5・溢れたら acc=0）は 10fps で遊びが 0.833 倍・表示が毎フレーム 17% ずれた → maxStepsPerFrame 6（1 フレームは 0.1 秒で切るので 6 回で足りる）・溢れても整数ステップだけ捨てる。決定性の記録値は変わらない（Sim は同じ）
- 2026-12-09 藤田さんの依頼で手動実行 1 回（run 48408912142、publish=false）→ Unity のログイン・生成・EditMode テスト 5/5・WebGL ビルド・ヘッドレス Chromium での動作確認（tools/webgl-smoke.mjs）がすべて成功、コンソールのエラー 0。撮影で 2D の画面下の操作説明が残機・武器の表示と重なっていたので、キーボード操作では説明の帯（26）をゲーム画面の外に空け、3D は始めの 10 秒だけ表示に変更
- 2026-12-09 実ビルドの撮影（tools/webgl-shots.mjs）で、横長のタイトルの制作注記が副題・メニューに重なっていた。原因は ProjectBuilder の CanvasScaler で `screenMatchMode = Expand` が前の行のコメントの後ろに入り込み実行されていなかったこと（既定の幅合わせで横長は UI が 1.6 倍）→ 行を分けて直し、tools/comment-code-check.py で同じ誤りを検出するようにした
- 2026-12-10 藤田さんの依頼で手動実行 1 回（run 48433810254、publish=false）→ ログイン・生成・EditMode 5/5・WebGL ビルド・ブラウザ確認（エラー 0）すべて成功。横長タイトル・HUD の操作説明・一時停止の重複・VR 専用設定の 4 つの直しが実画面で効いたのを撮影で確認（tools/preview/ci/*-run48433810254.png）。CPU 4 倍の遅い端末相当では 100ms 超のフレームが 54 回（前回 9 回、ソフトウェア描画のぶれもある）→ 次の改善候補
- 2026-12-10 CPU 4 倍の引っかかり 54 回は、自動操作がゲームオーバーになりタイトル画面（3D 背景）を測っていたのが主因と判明（同じビルドで 3 回測ると 49・6・83 回、多い回は 500ms の 1 回の後ずっと 120〜150ms）→ ゲームの状態を <html data-sr-flow / data-sr-mode> に書く PageState（Runtime/Services/PageState.cs＋Plugins/WebGL/PageState.jslib、WebGL のビルドだけで働く）を足し、webgl-smoke.mjs は遊んでいるフレームだけを数える。状態が変わった時だけ呼ぶ（毎フレームは呼ばない）
- 2026-12-10 タッチのボタン半径 TouchLayout.Unit の上下限（56〜150）が Unity の画素のままで、画素比 2 の端末（テンプレートが devicePixelRatio を最大 2 に）では CSS で 28〜75 に縮み、iPad 横で半径 113 のはずが 71 だった（webgl-shots.mjs の touchfit を DSF=2 で撮って発見）→ 上下限は CSS ピクセルにそろえ、画素比は jslib（SR_PixelRatio＝canvas の画素 ÷ CSS 幅）で画面の幅が変わった時だけ取る。HUD の数字はドット書体（Core/PixelFont＋Runtime/UI/PixelText）
- 2026-12-10 藤田さんの依頼で自走の定期実行を 30 分ごと → 1 時間ごと（毎時 07 分の 1 本。37 分の方は enabled=false）
- 2026-12-10 実ビルドを CPU 4 倍遅くしてプロファイル（tools/webgl-profile.mjs）：描画（SwiftShader）55％・wasm 37％・GC 0％ → 引っかかりはガベージではない。wasm の中身を調べるため ProjectBuilder で debugSymbolMode = External（関数名を Build/*.symbols.json に出し wasm は軽いまま）。symbols は tools/build.js で公開から外し、CI の成果物 skyward-ruins-webgl-symbols に残す（.github/workflows/skyward-ruins-unity.yml に 1 ステップ追加）
- 2026-12-10 実ビルドの最終出力を測る tools/webgl-audio-mix.mjs（destination の手前に AnalyserNode）：音割れ 0・ピーク −6dB・RMS 中央値 −28dB（全体音量 80%）→ 既定の全体音量を 100% に（ピーク約 −4dB）。保存済みの設定は変わらない
- 2026-12-10 実ビルドの録画（tools/webgl-record.mjs）で 2 つの不具合を発見：①2D の結果・一時停止のメニューが HUD（不透明な 2D の画面）の後ろに隠れる → HUD をメニューより後ろの兄弟に（Hud.Create で SetAsFirstSibling）②撃つキーを押したまま再出撃すると動けない（全部を離すまで全部を無視していた）→ 移動・対空・対地を別々に止める Core/InputGate（InputRouter と core-tests で同じ式）。録画ツールの自動操作は DOM の KeyboardEvent では届かないことがあり、Playwright の実キー入力で撃つキーは叩く
- 2026-12-10 実ビルドの操作練習の録画で、練習の途中でゲームオーバーになっていた（GameRunner に「残機切れで止めない」のコメントだけで処理が空）→ Core の Sim に Endless（最後の 1 機を減らさない。既定 false なので決定性の記録値は変わらない）を足し、操作練習だけ有効。知らせ（AREA・再出撃）で練習の文が消えたままになる不具合は、Hud.MessageShowing が false になったら出し直す
- 2026-12-10 タッチ（とマウス）には遊んでいる間の一時停止の手段が無かった（Esc とパッドの Start だけ）→ 右上に一時停止のボタン（TouchLayout.PauseButton、Safe の上から 2.1U・右から 0.6U、見た目は丸と縦棒 2 本で文字なし）。VR 以外では入力方法に関係なくいつも出す。tools/touch-layout.mjs に一時停止の検査を追加（同時に、未定義だった safe.yMax を直した）
- 2026-12-10 マウスだけでは遊べなかった → 遊んでいる間のクリックでマウス操作に切り替え、自機がカーソルへ向かう（式は Core/MouseSteer、GameRunner が HudNorm と Hud.ScreenToGameNorm で同じ 0〜1 の尺度にそろえる）・左クリック対空・右クリック対地。タップから作られるクリックは直前 0.6 秒のタッチで除き、メニューのクリックでは切り替えない（InputRouter.MouseCanStart）
- 2026-12-11 再出撃の直後、近くの敵が無敵の間に撃った弾が無敵が切れた直後に毎回当たっていた（エリア 6・7・8・14・15、dotnet run -- respawn で計測）→ 再出撃から無敵＋1 秒（Sim.Calm）は 130 より近い敵が撃たない（Tuning.respawnNoFireNear 130・respawnCalm 1.0、SPEC の表には無い安全側の値）。golden の記録値を取り直した（ボットの曲線は不変）
- 2026-12-11 ボットの難しさの曲線でエリア 12・13・16 の被弾が増えていた原因を過去のコミットで二分して調べた：12 は自機の加減速（54d9d5e8）、13・16 は Heavy・Shard の出現のゆらし（36391455）から。ゆらしは乱数の種でなく出現 ID のハッシュなので、ボットの道筋が種によらずそろい、6 本の種が同じ場面で当たって数が膨らむ（16 は 8 回中 7 回がスクロール 1203〜1214、Crosser の列が画面中央の同じ点から 0.35 秒おきに 4 発の狙い弾）。13 のクリア 83% は 1 本の種が同じ Crosser の列（スクロール 536）で 2 回続けてやられたため。遺跡の配置や弾の設計の壁ではなくボットの弱点（真下から来る狙い弾の列の下へ寄っていく）と判断し、ゲームは変えず、曲線に same の列と CURVE_FIRE を足して偏りを見分けられるようにした
- 2026-12-11 実ビルドの設定のページを撮影したら、値を変える行の ◀ が全部見えず、マウス・タッチでは値を下げられなかった（◀ の位置を押しても 80% のまま）。MenuView の Anchor が (x0, y0, x1, y1) で y を使わず、◀ だけ (0, 0, 0, 0.14) と書かれて幅 0 → Anchor を横の範囲 (x0, x1) だけにした。verify-next-build.mjs に自動判定を追加
- 2026-12-11 タイトルから開いた設定は 16:10 の PC で 17 行のうち 3 行ずつしか見えなかった（tools/ui-fit.mjs は中央のメニューしか数えておらず見逃していた → 「タイトルから」の列を追加）。送りが要り CSS で 44px 以上を保てる画面だけ行 48・間 6 に詰める（MenuView.RowHCompact）。スマホは詰めない
- 2026-12-11 16:10（キャンバス 960×600）のタイトルは 2 段組の判定（メニュー幅 700 固定・左の段 330 以上）を満たさず 1 段組になり、メニュー 7 行のうち 3 行ずつしか見えなかった → 2 段組のメニュー幅を 584〜700 の可変（TitleController.WideMenuW、左の段 352 を残す）。title-card.mjs に 16:10 を追加
- 2026-12-11 2 段組にならない横長（4:3・iPad 横 1180×820 は縦横比 1.44）もタイトルのメニューが 3 行ずつ → 横長の 1 段組では作品名の帯を上 26% に詰め、メニューの上端を 0.725 に（TitleController.low）。行の詰めと合わせて 5 行
- 2026-12-11 実ビルドの 3D を撃ちながら録画したら、GAME OVER の結果が約 0.15 秒で消えて新しいゲームが始まっていた。撃つキー（Z・パッドの South・左クリック）がメニューの決定を兼ねるため → MenuPage.lockSeconds（出してから操作を受け付けない秒数）を足し、結果は 1.0 秒。一時停止は Esc で開くので付けない
- 2026-12-11 実ビルドで 0 点のゲームオーバーが「ハイスコア 0 記録更新！」になり、ハイスコアの一覧に 0 が残っていた → SaveService.Submit は 0 点を記録しない、一覧は 0 点の行を出さない。webgl-record.mjs に録画の後のキー（POST）を追加
- 2026-12-11 実ビルドでタブを隠す（visibilitychange だけ、blur なし）と遊びが止まらず残機が減った → PageState.jslib の SR_TakeHidden（隠れた事実を覚え、戻って最初のフレームで返す）を InputRouter が毎フレーム問い合わせて一時停止。ウィンドウのフォーカス喪失（blur）での一時停止は実ビルドで動作を確認済み
- 2026-12-11 今日の Unity 側の直しを別の目で見直し：SR_TakeHidden は「今隠れているか」を返さない（隠れたまま描画が続くと毎フレーム一時停止する恐れ。WebXR の没入中など）・VR の間は問い合わせない、VR では行を詰めない、画面の大きさ・画素比が変わったらメニューを組み直す、作品名の帯を詰めるのは縦横比 1.05 以上
- 2026-12-11 実ビルドで操作の割当を試すと、割り当てた Z が同じフレームでメニューの決定にもなって割当がやり直しになり（次の ↓ が「上」に入った）、重なりの検査も無く上下とも ↓ でメニューが動かなくなった → InputRouter は割当が終わったフレームのメニュー入力を読まない・Esc で取りやめ・重なりは Core/KeyBind.Assign で入れ替え（予備の WASD とは予備を空に）。verify-next-build.mjs に目視の「キーの再割当」
- 2026-12-11 実ビルドで一時停止中に Esc を押しても再開できなかった（メニューが「戻る＝再開」にした同じフレームで GameRunner が同じ Esc を一時停止キーとして読み直す。パッドの Start も同じ）→ InputRouter が 1 回の押下を一時停止かメニュー操作の一方にだけ使う（menuFrame・pauseFrame。更新の順序によらない）。verify-next-build.mjs に自動判定、旧ビルドで不合格（黄色 3456→3456）を確認
- 2026-12-11 実ビルドでミュート ON のまま音のプレビューを開くと何も鳴らず理由も出なかった → SettingsMenu.PreviewFooter でミュート・音量 0 の理由を出す。難易度の切り替えで練習エリアの行が出入りしてもカーソルが正しいこと、設定の ON/OFF の決定は実ビルドで確認済み
- 2026-12-11 藤田さんの承認で手動実行 1 回（run 48803104600、publish=false）→ すべて成功。verify-next-build.mjs の自動判定 7/7 合格、目視（キーの再割当の入れ替え・ミュート中のプレビュー・0 点を記録しない・操作練習・3D の一時停止の見出し）も確認。CI の測定で遊んでいる間の 100ms 超は CPU 4 倍で 0・6 倍で 6。ui 6→7・stability 7→8・play2d 7→8
- 2026-12-11 新しいビルドの 16:10 の 2 段組タイトルで、左の段（幅 344）の副題が「…シュー」で切れ、制作注記の 3 行目に「た。」だけが出ていた → 2 段組では作品名の帯 0.52〜1・副題 0.30〜0.52・注記 0.02〜0.29 にし、決めた位置で 2 行に折る（Services.NoticeTwoLines。文言は同じ）。tools/title-wrap.py でゲームのフォントの幅を測って確認。0 点の結果は「ハイスコア 0」の行も出さない
- 2026-12-11 公開サイトは今も制作状況のページ（ゲームの成果物は CI にしか無く、17 時台の一括公開はリポジトリから作るので載らない）。公開の道筋（CI の publish か、成果物をリポジトリに入れるか）は藤田さんの判断待ち。ワークフローの Secrets の登録確認に NETLIFY_AUTH_TOKEN を足した（値は出さない。手動実行だけなので push では動かない）。release 3→4
- 2026-12-11 新しいビルドを画素比 2 で撮り、タッチボタンの大きさ（12/10 の CSS ピクセルの直し）が iPad 縦横・スマホ縦で計算と 1px 以内で合うのを確認。touchfit-measure.py が iPad 横で 2D の畑を対地ボタンの橙と数えて 15px ずれと出していた → 橙の判定に r > g + 25 を足した
- 2026-12-11 新しいビルドのスマホ横（844×390）のタイトルも 2 段組で、副題が約 9px・注記の 2 行が帯からはみ出していた → 同日の 2 段組の直しで収まることを title-wrap.py（スマホ横を追加）で確認。webgl-shots.mjs の settings の場面は ↓ 6 回でハイスコアを撮っていた → ↓ 5 回
- 2026-12-11 webgl-record.mjs に STOP_AT=result（ゲームオーバーで自動操作をやめる）と POST の until:状態（<html data-sr-flow> を待つ）を追加。時間まかせだとゲームが終わる前に結果を撮ろうとして画面を取り違えた。新しいビルドで得点ありの結果→ハイスコアの流れを確認
- 2026-12-11 スマホ縦（390×844）で一時停止のボタンがゲーム画面の右上にかかり敵と AREA 名を隠していた → TouchLayout.PauseButton は 2D の縦持ちで対空の 1.62U 上がゲーム画面の下（Hud が入れる TouchLayout.GameBottomPx）に収まればそこへ。Hud.Layout2D は、ゲーム画面が縮まない時だけ帯を一時停止の分まで高くする（iPhone SE・15 縦は 14%・9% 縮むので今までどおり右上）。touch-layout.mjs に同じ式と「ゲーム画面の上／外」の表示
- 2026-12-12 藤田さんの依頼で定期実行を 120 分ごと（CRON_TZ=Asia/Tokyo 33 0-22/2 * * *、名前「Skyward Ruins 自走改善（2時間ごと）」）に変更。決まりも「24 時間上がらなければ」→「同じ観点で 3 回改善しても 1 点も上がらなければ、やり方か観点の立て方を変え、切り替えを progress.json に記録」（LOOP.md・定期実行の指示文）
- 2026-12-12 その決まりで ui（4 回 7 点のまま）を「不具合探し」から「読めるか」の測定に切り替え：tools/text-contrast.py（撮影から WCAG のコントラスト比）。副題（黄色）が明るい所で 1.3〜2.0:1、3D の SCORE が 3.6:1 → 副題の下に黒 0.72 の帯（Linear 合成で α 0.63 以上が要る）、HUD は Shadow→Outline、VR の案内にも Outline。progress.json の method の古い記述（Unity 未ビルド）も直した
- 2026-12-12 2D の視点切り替え（敵弾の見分けやすさ）：tools/bullet-visibility.py で敵弾の輪・縁の色を地表パレット 4 系統×16 色×明るさ 3 段の 192 通りと比べ、最悪でも ΔE 50（目安 30 以上）。弾の大きさはスマホ横で約 7〜10 CSS px。2D は固定解像度の描画なので弾だけ拡大はしない。play2d は据え置き
- 2026-12-12 3D の視点切り替え（画面の 3D の読みやすさ）：tools/bullet3d-size.mjs で敵弾が盤面の奥で何 CSS px かを計算すると、スマホ横 5.1・iPhone SE 縦 5.7 で目安 6 未満 → gen-models.mjs の敵弾の球を半径 2.4→3.0（当たり判定 enemyBulletRadius 2.2 は不変、2D の 7 ドットより小さい）。全画面で 6.3px 以上。models.json を作り直した。play3d は据え置き（ビルド待ち）
- 2026-12-12 bullet3d-size.mjs に敵の大きさ（全頂点を奥に置いて画面に写した外接枠の長い辺、目安 12 CSS px）を追加。スマホ横の奥でレーダーだけ 11.x px（土台の幅 9 が当たり判定の半径 7 より小さい）→ 土台を幅 11・皿を約 1.2 倍（gen-models.mjs）。空 7 種・地上 7 種すべて 12px 以上
- 2026-12-12 tools/ground3d-contrast.py：3D の地上の目標と地表の色差（見える面積で重み・太陽の向きで明るさ）。初版は三角形の数で重みを付けて側面に偏ったので面積に直した。灰色の石が道と同じ明るさでトーチカ 11%・レーダー 14% → 土台・上面を STONE_L #d0c8b0、トーチカの赤い屋根を拡大。石柱の金と青緑の目が先細りの柱の中に埋まっていたのを外へ（gen-models.mjs）。石柱の青銅は森と砂の間で 23%、実画面で目安を校正する
- 2026-12-12 藤田さんの「成果物をデプロイ」の依頼で、公開の道筋は B（成果物をリポジトリへ）を選んだ（A は NETLIFY_AUTH_TOKEN の登録が不明で、藤田さんの作業が要る恐れ）。確認済みの実ビルド run 48803104600 の成果物から Unity の出力（index.html・Build・TemplateData・WebXR のライセンス）を webgl/ に入れた（約 12MB）。build-game.js で Unity 版の配信、webgl-smoke.mjs でエラー 0。12/12 の見た目の直し（3D の弾・敵・地上の目標、副題の帯・HUD の縁取りなど）は次の CI ビルドまで入っていない。定期実行は藤田さんの依頼で止めたまま
- 2026-12-12 藤田さんの承認で手動実行 1 回（run 48954313708、publish=false）→ 全工程成功。最新（12/12 の直しを含む）の Unity 出力で webgl/ を差し替え、build-game.js と webgl-smoke.mjs でエラー 0。公開は 17 時台のまとめ公開に含めてもらう
- 地形チャンク高 120 とエリア長 3240（=27 本）を合わせ、エリア切替で帯を描き直さない

## 調整値
SPEC.md の表（Tuning.cs と一致）。

## 未確認事項
TEST_REPORT.md §7 と HANDOFF.md を参照。
