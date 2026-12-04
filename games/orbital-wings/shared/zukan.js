// キャラクター図鑑のデータ。ボスは 1 回倒すと名前と紹介が開く（それまでは「？？？」）
export const ZUKAN = [
  { id: 'player', img: 'player.jpg', name: 'ウィング 07', en: 'ORBITAL WING 07', open: true,
    line: 'きみが乗る小さな戦闘機。カプセルを集めるとどんどん強くなる。うしろについてくる光の玉「ピコ」は、きみの動きをまねして一緒に撃ってくれる相棒。' },
  { id: 'boss1', img: 'boss1.jpg', name: 'イグニス', en: 'IGNIS CARRIER', stage: 1,
    line: '火山帯を守る空母。3 枚のよろいの奥に青いコアをかくしている。おこると太いビームを撃つ。' },
  { id: 'boss2', img: 'boss2.jpg', name: 'ワーデン', en: 'GATE WARDEN', stage: 2,
    line: '海底遺跡の門番。大きな目でじっとこちらを見ている。目をあけた時だけがチャンス。' },
  { id: 'boss3', img: 'boss3.jpg', name: 'コロッサス', en: 'COLOSSUS', stage: 3,
    line: '何千年も眠っていた石の巨人の頭。口から輪っかを吐く。じつは苔が生えているのを気にしている。' },
  { id: 'boss4', img: 'boss4.jpg', name: 'ツイン', en: 'TWIN CRUSHER', stage: 4,
    line: '工場のプレス機が意思を持ったもの。上下の腕でバチンと挟むのが大好き。腕が止まったら横へ逃げよう。' },
  { id: 'boss5', img: 'boss5.jpg', name: 'ヒドラ', en: 'HYDRA BRAIN', stage: 5,
    line: '3 本の腕を持つ生きた脳。まぶたをあけて、ひとみできみを追いかける。腕の先を落とすとおとなしくなる。' },
  { id: 'boss6', img: 'boss6.jpg', name: 'ヌクレ', en: 'NUCLEUS', stage: 6,
    line: '細胞の海のぬし。まわりの小さな細胞は倒してもまた生えてくる。ときどき体ごと突進してくる。' },
  { id: 'boss7', img: 'boss7.jpg', name: 'オメガ', en: 'OMEGA CORE', stage: 7,
    line: '要塞の中枢。壁 → 回る障壁 → むき出しの心臓、と 3 回すがたを変える最後の相手。' },
];
