// 月影の魔城 — 魔物図鑑の文（名前は config.js と同じ）。倒すと「見つけた」になり、絵と説明が見られる
// tell / dodge / how: 雑魚の溜めの姿（core の状態名）と避け方の図の種類・一言（図鑑の「溜めの姿 → 避け方」）
// tells: ボスの予兆（core の状態名と攻撃の名前）。図鑑で順に再生し、予兆の光の色と攻撃の対応を覚えられるようにする
export const ZUKAN = [
  { kind: 'enemy', type: 'ghoul', tell: 'emerge', dodge: 'wait', how: '立ち上がってからねらう',  where: 'ステージ 1・2', text: '墓の土から腕を突き出して這い出てくる亡者。動きはのろいが、気づくと数が増えている。', tip: '出てくる途中は当たらない。立ち上がった瞬間をねらおう。' },
  { kind: 'enemy', type: 'skeleton', tell: 'windup', dodge: 'crouch', how: 'しゃがんで骨をかわす',  where: 'ステージ 1〜3', text: '錆びた兜をかぶった骸骨の兵。間合いを取りながら、自分の骨を引き抜いて投げてくる。', tip: '腕を振り上げたら骨が来る合図。しゃがむか跳んでかわそう。' },
  { kind: 'enemy', type: 'imp', tell: 'warn', dodge: 'side', how: '横へ走って急降下をよける',  where: 'ステージ 1・3・4', text: 'いたずら好きの小さな夜の魔物。空中でにやにや笑い、羽を震わせたら一直線に急降下する。', tip: '羽を細かく震わせたら急降下の合図。' },
  { kind: 'enemy', type: 'beast', tell: 'windup', dodge: 'jump', how: '跳んで突進を越える',  where: 'ステージ 1・5', text: '背中に棘の並んだ猪のような獣。鼻息を荒くして後ろ足をかいたら、まっすぐ突進してくる。', tip: '突進の後は止まって息をつく。そこが反撃の好機。' },
  { kind: 'enemy', type: 'caster', tell: 'cast', dodge: 'shoot', how: '魔法陣が光る間に倒す',  where: 'ステージ 2・3', text: '骨の仮面で顔を隠した術者。姿を消しては現れ、足元に魔法陣を描いて紫の弾を放つ。', tip: '魔法陣が光っている間に倒せば、弾は出ない。' },
  { kind: 'enemy', type: 'hopper', tell: 'windup', dodge: 'away', how: '着地する所から離れる',  where: 'ステージ 2・3', text: '沼に棲む角の生えた蛙の鬼。喉をふくらませて力をため、大きく跳ねて飛びかかる。', tip: '喉がふくらんだら跳ぶ合図。着地の場所を見て離れよう。' },
  { kind: 'enemy', type: 'brute', tell: 'windup', dodge: 'arc', how: '斧の弧で金棒の上から',  where: 'ステージ 5・6', text: '棘の金棒を担いだ巨体の鬼。鉄の兜と肩当てで身を固め、9 発当てないと倒れない。', tip: '構えている間は正面の槍・短剣を金棒で弾く。振り下ろした後の隙か、背中か、斧の弧でねらおう。' },
  { kind: 'enemy', type: 'turret', tell: 'warn', dodge: 'jump', how: '跳んで魔弾を越える',  where: 'ステージ 2・4・6', text: '壁や天井に据えられた呪いの石像。口の奥が赤く光ると、魔弾を吐き出す。', tip: '口が赤くなったら発射の合図。光る前に近づいて斧で。' },
  { kind: 'boss', type: 'gravekeeper', tells: [['chargeWind', '突進'], ['slamWind', '叩きつけ'], ['lanternWind', '追う鬼火']], where: 'ステージ 1 のボス', text: '墓地を守る大男の墓守。緑の鬼火のランタンを提げ、大シャベルで地面ごと叩きつける。', tip: '体をかがめたら突進。シャベルを振り上げたら叩きつけ。' },
  { kind: 'boss', type: 'witch', tells: [['fanWind', '扇の魔弾'], ['diveWind', '急降下'], ['boltWind', '時間差の落雷']], where: 'ステージ 2 のボス', text: '箒に乗って宵の空を舞う魔女。扇のように広がる魔弾をばらまき、ときどき地上に降りる。', tip: '降りてきたときが一番の攻め時。' },
  { kind: 'boss', type: 'riverbeast', tells: [['ripple', '跳びかかり'], ['geyserWind', '間欠泉']], where: 'ステージ 3 のボス', text: '地下水路の沼に潜む巨大な獣。水面の波紋から跳び上がり、大きな口で襲いかかる。', tip: '波紋の位置から出てくる場所が分かる。' },
  { kind: 'boss', type: 'warden', tells: [['featherWind', '羽根投げ'], ['diveWind', '急降下'], ['rainWind', '羽根の雨']], where: 'ステージ 4 のボス', text: '塔のてっぺんを守る青銅の翼の番人。止まり木で羽を休め、狙いを定めて急降下する。', tip: '目が赤くなったら急降下。落ちてくる線から外れよう。' },
  { kind: 'boss', type: 'flameknight', tells: [['waveWind', '炎の波'], ['ballWind', '火の玉'], ['slashWind', '斬り'], ['eruptWind', '火柱']], where: 'ステージ 5 のボス', text: '炎に包まれた黒鉄の騎士。燃える大剣で炎の波と火の玉を放つ、魔城の門番。', tip: '剣を高く掲げたら炎の波。跳んで越えよう。' },
  { kind: 'boss', type: 'lord', tells: [['ringWind', '光の輪'], ['sweepWind', 'なぎ払う光'], ['summon', '手下を呼ぶ'], ['warpOut', '瞬間移動'], ['boneWind', '骨の噴水'], ['quakeWind', '地を這う衝撃波'], ['hellWind', '冥府の火柱']], where: 'ステージ 6 のボス', text: '月影の魔城の主。冠と五つの目を持ち、瞬間移動と光の輪であらゆる方向から攻めてくる。', tip: '骨の噴水は落ちる所の間へ、衝撃波は 2 回跳び、火柱は金の輪へ走る。' },
];
