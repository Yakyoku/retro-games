// ツイン・ガーデン — 調整値（推奨する初期設定。原作の再現値ではない）
// 変更したら GAME_DESIGN.md の「最終値と変更理由」に記録すること。

export const TICK_HZ = 60;
export const DT = 1 / TICK_HZ;

export const BOARD = { w: 24, h: 18 };
BOARD.area = BOARD.w * BOARD.h;               // 432
BOARD.diag = Math.hypot(BOARD.w, BOARD.h);    // 30

export const C = {
  playerSpeed: 5.0,          // 単位/秒
  playerRadius: 0.25,
  enemyRadius: 0.36,
  mushRadius: 0.3,
  patrolSpeed: 2.0,
  chaserSpeed: 2.6,
  chaserRetargetTicks: 30,   // 0.5 秒
  chaserTurnRate: 2.4,       // rad/秒
  enemyMinStartDist: 3.0,

  energyStart: 100, energyMax: 150, energyDrain: 1.5,
  plantSproutSec: 10, plantMatureSec: 20,
  plantHealSprout: 15, plantHealMature: 25,
  powerSec: 8, powerEndEnergy: 100,

  invulnSec: 2,
  introSec: 1.2, missSec: 1.6, clearSec: 2.0, bonusIntroSec: 2.2, bonusEndSec: 2.6,

  pts: { mush: 100, patrol: 200, chaser: 300, plant: 10, chest: 500, gem: 100 },
  multStep: 0.25, multMax: 2.0,

  // 囲み判定の許容誤差（盤面に対する相対値）
  minLoopArea: 0.001 * BOARD.area,     // 0.432 単位²未満の囲みは不成立
  boundaryTol: 0.0017 * BOARD.diag,    // 0.05 単位以内の境界上は「内側」
  touchTol: 0.004 * BOARD.diag,        // 0.12 単位以内に端が既存ラインへ触れたら閉じる
  endMeetDist: 0.5,                    // 赤と青の端がこの距離まで近づいたら両端が出会った
  edgeTol: 0.3,                        // 外周の辺からこの距離以内で「辺に到達」

  treasureMaxArea: 0.08 * BOARD.area,  // 34.56 単位² 以下の囲みで宝箱を発見
  gemCount: 6, gemSpeed: 2.0,
  gemMarks: ['star', 'moon', 'heart', 'leaf', 'drop', 'bell'],

  mushWanderSpeed: 0.35, mushWanderRadius: 0.6,
  mushPush: 0.2,        // 回収対象どうしの押し合い（重なりかけたら 1 tick に重なりの半分×この割合ずつ離す。見た目の群れの自然さ）
  huddleLeft: 3,         // なかまよび: 回収対象がこの数以下（2 匹以上）になると、残りが真ん中へ集まる
  huddleSpeed: 0.9,      // 集まる速さ（単位/秒。家が動き、キノコの子はふらつきながらついていく）
  huddleNear: 0.9,       // 真ん中からこの距離まで寄ったら止まる
  tangleHintPegs: 3, tangleHintSec: 12, // 杭 3 本以上に掛けたまま 12 秒囲めないと、ほどき方を 1 回だけ教える（面ごと）

  bonusSec: 20,
  hurrySec: 5,           // ボーナスの残りがこの秒になると曲を速めて「あと N びょう！」
  freezeSec: 3,          // 月光花を囲むと敵が止まる時間（秒）
  chainSec: 4,           // れんさ: 前の捕獲から 4 秒以内にまた捕まえると、1 つにつき +10%（最大 +40%）
  dangerDist: 1.9,       // 敵がこの距離まで近づくと「あぶない」の音（こわがりの顔〔2.4〕より近く。鳴りすぎないように）
  dangerCoolSec: 4,      // 「あぶない」の音を続けて鳴らさない時間（秒）
  aimCoolSec: 1.5,       // 「ねらえる」（予告の形に捕まるものが入った）の合図を続けて鳴らさない時間（秒）
  chainMax: 5,           // れんさの数の上限（上乗せは最大 +40%）
  bloomRegrowSec: 30,    // 月光花がまた咲くまで（秒）
  streamSpeed: 1.6,      // 夕暮れの池の流れが自機を運ぶ速さ（単位/秒）
  springSec: 0.35,      // ばね草（4 面）で跳ねている時間（秒）
  springSpeed: 6.0,     // 跳ねている間に足される速さ（単位/秒）。0.35 秒で約 2 単位先へ
  springRadius: 0.6,    // ばね草に乗ったとみなす距離
  springCoolSec: 1.0,   // 同じばね草がまた跳ねるまで（秒）
};

export const DIFFICULTY = {
  practice: { id: 'practice', label: '練習', ruby: 'れんしゅう', enemyMul: 1.0, drainMul: 0, lives: Infinity, enemies: false, record: 'practice' },
  easy:     { id: 'easy', label: 'やさしい', ruby: '', enemyMul: 0.7, drainMul: 0.7, lives: 5, enemies: true, record: 'easy' },
  normal:   { id: 'normal', label: '標準', ruby: 'ひょうじゅん', enemyMul: 1.0, drainMul: 1.0, lives: 3, enemies: true, record: 'normal' },
  hard:     { id: 'hard', label: '難しい', ruby: 'むずかしい', enemyMul: 1.25, drainMul: 1.25, lives: 3, enemies: true, record: 'hard' },
};

/** 同じ囲みで捕まえた回収対象と敵の合計 n に対する倍率 */
export function multiplier(n) { return n <= 1 ? 1 : Math.min(C.multMax, 1 + C.multStep * (n - 1)); }
