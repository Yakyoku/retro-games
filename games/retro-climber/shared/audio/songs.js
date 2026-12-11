// 鉄骨レスキュー — 曲（すべて自作。既存作品の旋律は使っていない）。
// 当時のアーケードの作法: 短く覚えやすいフレーズ、2〜3 声、四角波と三角波、残響なし。
// gain は曲ごとの音量（測定でループ -29dB・ジングル -26dB にそろえた）。loop: true の曲はループ（全トラックの拍数をそろえる。tests/audio.test.js で確認）。
export const SONGS = {
  // 開始の合図（約 2.6 秒）: 跳ね上がる分散和音で「さあ登るぞ」
  start: { loop: false, gain: 0.92, tracks: [
    't168 @1 v13 q6 o5 l16 c e g >c< g >c e8 r16 d16 c8 r8 g8 >c4',
    't168 @3 v14 q7 o3 l8 c g c g e g <g >g c4 r4',
    't168 @4 v6 q2 l16 o4 c r c r c c c r c r c c c8 r8 c8 c4',
  ] },
  // 最上階（ゴンザとの対決）の開始の合図（約 2.4 秒）: 開始の合図と同じ形を短調（ニ短調）・低めにして、導音（ド♯）で緊張を残す
  startBoss: { loop: false, gain: 0.92, tracks: [
    't150 @1 v13 q6 o4 l16 d f a >d< a >d f8 r16 e16 c+8 r8 a8 >d4',
    't150 @3 v14 q7 o2 l8 d a d a f a <a >a d4 r4',
    't150 @4 v6 q2 l16 o4 c r c r c c c r c r c c c8 r8 c8 c4',
  ] },
  // 面の背景（ループ・8 小節の A-B 構成）: 低音の歩くような反復に、まばらな合いの手
  stage: { loop: true, gain: 1.33, tracks: [
    't132 @3 q5 o3 l8 v12 c v6 >c< v12 g v6 >g< v12 a v6 >a< v12 g v6 >g< v12 f v6 >f< v12 c v6 >c< v12 d v6 >d< v12 g v6 >g< v12 c v6 >c< v12 g v6 >g< v12 a v6 >a< v12 g v6 >g< v12 f v6 >f< v12 e v6 >e< v12 d v6 >d< v12 g v6 >g< v12 f v6 >f< v12 f v6 >f< v12 a v6 >a< v12 a v6 >a< v12 g v6 >g< v12 g v6 >g< v12 e v6 >e< v12 e v6 >e< v12 f v6 >f< v12 f v6 >f< v12 a v6 >a< v12 a v6 >a< v12 g v6 >g< v12 g v6 >g< v12 g v6 >g< v12 g v6 >g<',   // 低音の休符にオクターブ上の弱い裏拍（拍が途切れない）
    't132 @0 v7 q4 o5 l8 r2 e g r4 r2 f a r4 r2 e g r4 r2 d f e d r4 a >c< b a r4 g b a g r4 f a g f e d c4 r2 r4 g4 r4',
    't132 @4 v4 q2 o4 l8 c r c c c r c c c r c c c c c r c r c c c r c c c r c c c c c r c r c c c r c c c r c c c c c r c r c c c r c c c r c c c c c r',   // 刻み（ノイズ）。2 拍目と 4 拍目の裏で前へ進む感じ
  ] },
  // 第2面 搬送設備（ループ・32 拍の A-B 構成）: ベルトの規則正しさを短調寄りの機械的な反復で
  conveyor: { loop: true, gain: 1.23, tracks: [
    't144 @3 q5 o3 l8 v12 a v6 >a< v12 e v6 >e< v12 a v6 >a< v12 e v6 >e< v12 f v6 >f< v12 c v6 >c< v12 f v6 >f< v12 g v6 >g< v12 a v6 >a< v12 e v6 >e< v12 a v6 >a< v12 e v6 >e< v12 d v6 >d< v12 e v6 >e< v12 g v6 >g< v12 e v6 >e< v12 d v6 >d< v12 d v6 >d< v12 f v6 >f< v12 f v6 >f< v12 e v6 >e< v12 e v6 >e< v12 c v6 >c< v12 c v6 >c< v12 d v6 >d< v12 d v6 >d< v12 f v6 >f< v12 f v6 >f< v12 e v6 >e< v12 e v6 >e< v12 e v6 >e< v12 e v6 >e<',
    't144 @0 v7 q4 o5 l8 r4 a >c< b a r4 e g a g r4 f a >c< b a g e r4 a >c d c< b a g e4 r4 d f e d r4 c e d c r4 <b >d c <b a g+ a4 r2 r4 e4> r4',
    't144 @4 v4 q2 o4 l8 c r c c c r c c c r c c c c c r c r c c c r c c c r c c c c c r c r c c c r c c c r c c c c c r c r c c c r c c c r c c c c c r',   // 刻み（ノイズ）。2 拍目と 4 拍目の裏で前へ進む感じ
  ] },
  // 第3面 昇降機（ループ・32 拍の A-B 構成）: 上がっていく分散和音（夜の昇降機）
  lift: { loop: true, gain: 1.1, tracks: [
    't126 @3 q6 o3 l8 v12 c v6 g v12 >c< v6 g v12 d v6 a v12 >d< v6 a v12 e v6 b v12 >e< v6 b v12 f v6 >c< v12 f v6 >c< v12 c v6 g v12 >c< v6 g v12 d v6 a v12 >d< v6 a v12 g v6 >d< v12 g v6 >d< v12 g v6 b v12 >d< v6 <b v12 a v6 >a< v12 a v6 >a< v12 f v6 >f< v12 f v6 >f< v12 g v6 >g< v12 g v6 >g< v12 e v6 >e< v12 e v6 >e< v12 f v6 >f< v12 f v6 >f< v12 d v6 >d< v12 d v6 >d< v12 g v6 >g< v12 g v6 >g< v12 g v6 >g< v12 g v6 >g<',
    't126 @1 v6 q5 o5 l8 r2 c d e g r2 d e f a r2 e f g >c< r4 g f e d c4 r4 a g e c r4 g f d <b> r4 f e c <a> b >c d e g4< r1',
    't126 @4 v4 q2 o4 l8 c r c c c r c c c r c c c c c r c r c c c r c c c r c c c c c r c r c c c r c c c r c c c c c r c r c c c r c c c r c c c c c r',   // 刻み（ノイズ）。2 拍目と 4 拍目の裏で前へ進む感じ
  ] },
  // 第4面 鉄塔（ループ・32 拍の A-B 構成）: 縦に 2 画面ぶん登り続ける面。前は第1面と同じ曲だった。
  // 速めの 150 で、低音が階段のように上がり（ホ短調→ト長調）、旋律は上へ跳ねてから下りて答える
  tower: { loop: true, gain: 1.24, tracks: [
    't150 @3 q5 o3 l8 v12 e v6 >e< v12 e v6 >e< v12 g v6 >g< v12 g v6 >g< v12 c v6 >c< v12 c v6 >c< v12 d v6 >d< v12 d v6 >d< v12 e v6 >e< v12 e v6 >e< v12 g v6 >g< v12 g v6 >g< v12 a v6 >a< v12 a v6 >a< v12 b v6 >b< v12 b v6 >b< v12 c v6 >c< v12 c v6 >c< v12 d v6 >d< v12 d v6 >d< v12 e v6 >e< v12 e v6 >e< v12 f+ v6 >f+< v12 f+ v6 >f+< v12 g v6 >g< v12 g v6 >g< v12 a v6 >a< v12 a v6 >a< v12 b v6 >b< v12 b v6 >b< v12 b v6 >b< v12 b v6 >b<',
    't150 @0 v7 q4 o5 l8 r4 e g b4 a g e4 r4 c d e4 r4 e g b4 >d4< a4 g f+ e4 r4 r4 g a b4 >c< b >d4 c< b a4 r4 r4 b >c d e d4< b4 r2 r4',
    't150 @4 v4 q2 o4 l8 c r c c c r c c c r c c c c c r c r c c c r c c c r c c c c c r c r c c c r c c c r c c c c c r c r c c c r c c c r c c c c c r',   // 刻み（ノイズ）
  ] },
  // 第4面 最上階（ループ・32 拍の A-B 構成）: 緊張感のある低音の歩みと短い合図
  summit: { loop: true, gain: 1.16, tracks: [
    't138 @3 q5 o3 l8 v13 d v6 >d< v13 d v6 >d< v13 f v6 >f< v13 e v6 >e< v13 d v6 >d< v13 d v6 >d< v13 a- v6 >a-< v13 g v6 >g< v13 d v6 >d< v13 d v6 >d< v13 f v6 >f< v13 e v6 >e< v13 c v6 >c< v13 c+ v6 >c+< v13 d v6 >d< v13 a v6 >a< v13 g v6 >g< v13 g v6 >g< v13 b- v6 >b-< v13 b- v6 >b-< v13 a v6 >a< v13 a v6 >a< v13 f v6 >f< v13 f v6 >f< v13 g v6 >g< v13 g v6 >g< v13 e v6 >e< v13 e v6 >e< v13 a v6 >a< v13 a v6 >a< v13 a v6 >a< v13 a v6 >a<',
    't138 @0 v7 q4 o5 l8 r2 d f a4 r2 c e g4 r2 d f a >d< r2 c+ e a4 r4 g b- >d< c <b-> r4 a >c< b- a r4 g f e f g a4 r4 r1',
    't138 @4 v4 q2 o4 l8 c r c c c r c c c r c c c c c r c r c c c r c c c r c c c c c r c r c c c r c c c r c c c c c r c r c c c r c c c r c c c c c r',   // 刻み（ノイズ）。2 拍目と 4 拍目の裏で前へ進む感じ
  ] },
  // チュートリアル（ループ・やわらかい）
  training: { loop: true, gain: 0.91, tracks: [
    't112 @3 v11 q6 o3 l4 c g a g f c d g',
    't112 @1 v6 q5 o5 l8 r4 e g r4 c e r4 f a g f e d',
  ] },
  // ハンマー（ループ・速い）: 道具を持っている間だけ流れる
  hammer: { loop: true, gain: 0.88, tracks: [
    't176 @2 v10 q4 o5 l16 c c >c< c a- a- >a-< a- b- b- >b-< b- g g >g< g c c >c< c a- a- >a-< a- b- b- >b-< b- >c< b- a- g',
    't176 @3 v13 q5 o3 l8 c c a- a- b- b- g g c c a- a- b- b- >c< g',
  ] },
  // ミス（約 2 秒）: くるくる落ちて「しょんぼり」
  miss: { loop: false, gain: 1.4, tracks: [
    't150 @1 v13 q7 o5 l16 b a+ b a+ b a+ b a+ q8 g8 e8 c8 <g8 q7 e4 c4',
    't150 @3 v12 q6 o3 l8 r2 c <g e c4',
  ] },
  // 面クリア（約 3 秒）
  clear: { loop: false, gain: 1.02, tracks: [
    't160 @1 v13 q6 o5 l8 g >c e d c< g >c4 e d e g >c4',
    't160 @3 v13 q6 o3 l8 c g e g f a g b >c4< g4 >c4',
    't160 @4 v5 q2 l8 o4 c r c r c r c r c c c r c4',
  ] },
  // 救出・エンディング（約 9 秒）
  rescue: { loop: false, gain: 1.02, tracks: [
    't126 @1 v12 q7 o5 l8 e g >c4< b a g4 e f g4 a b >c2< g a b >c d e4 d c2.',
    't126 @0 v8 q6 o4 l8 c e g e c f a f <b >d g d c e g e f a >c< a <b >d g b >c4 <g4 >c2.',
    't126 @3 v12 q6 o3 l4 c c f f g g c c f f g g c g >c2.',
  ] },
  // ゲームオーバー（約 3 秒）
  gameover: { loop: false, gain: 1.05, tracks: [
    't96 @1 v11 q7 o4 l8 g f e d e4 c4 <b4 >c2',
    't96 @3 v12 q7 o3 l4 c <a f g >c2',
  ] },
  // タイトル（ループ・控えめ）
  title: { loop: true, gain: 0.86, tracks: [
    't120 @1 v8 q6 o5 l8 c4 e g >c4< b a g4 e f g2 a4 g f e4 d e c2',
    't120 @3 v11 q6 o3 l4 c g c g f >c< g d c g f g c2',
  ] },
};
