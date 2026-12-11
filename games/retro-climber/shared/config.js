// 鉄骨レスキュー — 調整値の一元管理（推奨初期設定。原作の数値ではない）。
// ここ以外にルールの数値を書かない。変更したら CLAUDE.md の「調整値」に最終値と理由を残す。
export const DT = 1 / 60;           // 論理の固定刻み（秒）。描画は補間する


export const DIFFICULTY = {
  easy:   { id: 'easy',   label: 'やさしい',   lives: 5, time: 240, barrelSpeed: 2.0, barrelInterval: 4.0, ladderChance: 0.22, midCheckpoint: true,  hazardScale: 1.25 },
  normal: { id: 'normal', label: '標準',       lives: 3, time: 180, barrelSpeed: 2.6, barrelInterval: 3.0, ladderChance: 0.32, midCheckpoint: false, hazardScale: 1.0 },
  hard:   { id: 'hard',   label: 'むずかしい', lives: 3, time: 150, barrelSpeed: 3.1, barrelInterval: 2.3, ladderChance: 0.42, midCheckpoint: false, hazardScale: 0.82 },
};
export const DIFF_ORDER = ['easy', 'normal', 'hard'];
// 2 周目以降（第4面の救出のあと、続けて第1面から）: 周ごとに樽を速く・間隔を短く・危険の周期を短く（最大 3 周目まで強くなる）
export const LOOP = { barrelSpeed: 1.12, barrelInterval: 0.86, hazardScale: 0.9, ladderChance: 0.06, liftSpeed: 1.15, maxLevel: 3, bonusLife: 1 };   // liftSpeed: 第3面（樽がない）にも効かせる

const JUMP_APEX = 1.1;   // m
const GRAVITY = 14.0;    // m/s²（頂点 1.1m・滞空 約 0.79 秒・全速で約 2.4m 跳べる）

export const MOVE = {
  walk: 3.0,              // m/s
  airAccel: 14.0,         // 空中で目標速度へ近づく加速度（m/s²）
  groundAccel: 24.0,      // 地上の走り出しの加速度（m/s²）。0→3m/s を約 0.12 秒（押した次の tick から動く）
  groundDecel: 40.0,      // 地上で止まる・切り返すときの減速度（m/s²）。3m/s→0 を約 0.08 秒
  climb: 1.4,             // m/s
  pullUp: 0.3,            // はしごの上端で体を引き上げる見た目の秒数（0.2 だと手先の加速度が 1 フレーム 4.5cm を超えた。motion-check の transitions）
  gravity: GRAVITY,
  jumpApex: JUMP_APEX,
  // 固定刻みの積分（速度→位置の順）で頂点がちょうど 1.1m になる初速
  jumpV: GRAVITY * DT / 2 + Math.sqrt((GRAVITY * DT / 2) ** 2 + 2 * GRAVITY * JUMP_APEX),
  maxFall: 16,
  coyote: 0.10,           // s
  jumpBuffer: 0.12,       // s
  width: 0.46,            // 当たりの幅（m）
  height: 0.95,           // 当たりの高さ（m）
  ladderSnap: 0.32,       // はしごをつかめる横の距離
  ladderEndSnap: 0.28,    // はしごの上端・下端で乗り降りできる高さの差
  stepUp: 0.14,           // 継ぎ目の段差を歩いて越えられる高さ
};

export const BARREL = { radius: 0.28, ladderWait: 0.3, ladderSpeed: 1.5, fallVx: 0.9, removeBelow: -2.0 };
export const CRATE = { w: 0.6, h: 0.5 };
export const BOLT = { radius: 0.22, speed: 2.6, hopV: 3.6 };
export const BOT = { w: 0.5, h: 0.6, speed: 1.1 };

// hitStop: ハンマーで壊した瞬間に画面全体を止める秒数（ヒットストップ。重いものほど長い）
export const HAMMER = { hitStop: { barrel: 0.05, crate: 0.05, bolt: 0.05, bot: 0.067 }, duration: 8.0, cooldown: 0.45, swing: 0.22, activeFrom: 0.04, reach: 1.0, height: 1.25 };
export const DEVICE = { reachX: 0.8, reachY: 0.6 };

export const SCORE = { jumpOver: 100, smash: 200, device: 300, clear: 1000, perSecond: 10, bonus: 500, close: 50 };
// ぎりぎりの跳び越し: 障害物の上端から足までが margin（m）未満で越えたら SCORE.close を足す（危ない跳び方の見返り）
export const CLOSE = { margin: 0.3 };
// 連続跳び越し: 前の跳び越しから window 秒以内に次を跳び越すと倍率が上がる（最大 max 倍）。ミスで切れる
export const COMBO = { window: 4.0, max: 4 };
// 2D のカメラ: 縦長の画面（幅/高さ < 0.8）の「追従」で映す幅（m）。面の幅（16m＋余白）より狭くして主人公を大きく映す
export const CAM2D = { portraitWidth: 10, compactPx: 500, compactHeight: 8.5 };   // 縦長の追従で映す幅（m）／背の低い横長の画面（px 未満）の追従で映す高さ（m）

export const LIFE = { invuln: 2.0, dyingTime: 2.0, safeRadius: 3.2, minRestoreTime: 45 };

export const TIMING = { introTime: 2.2, clearTime: 3.6, rescueTime: 6.0, throwLift: 0.7, throwRelease: 0.18 };

export const SAVE_KEY = 'retro-climber:save';      // ブラウザー保存キー（作品ごとに分ける）
export const SAVE_VERSION = 1;

// 大きさと動きの速さ（「動き」17）: 体の高さ（m）と、周期の動き（揺れ・足踏み・震え）の速さの倍率。
// 倍率は振り子と同じく √(主人公の高さ ÷ その体の高さ)。大きいゴンザはゆっくり重く、小さいロボはせわしなく動く。
// 移動の速さはゲームの都合で誇張している（主人公 3 m/秒＝身長の 3.2 倍/秒、ジャンプ 1.1m＝身長の 1.16 倍。昔のアクションの約束ごと）
// 1 歩の長さ（m）: 体の大きさに見合った歩き方（Alexander の動的相似: 1 周期の歩幅 ≒ 2.3×股の高さ×フルード数^0.3、フルード数＝速さ²÷(9.8×股の高さ)）。
// 股の高さ 0.4305m。最高速 3m/s では π/5.4＝0.582m（足の滑りが最小の値）で頭打ち、ゆっくりでは 0.12m まで。core の歩く位相（足音）と models の脚の両方で使う
export const HIP_H = 0.4305;
// 歩く位相のずらし: 脚（models の runLegs）は 位相＋STEP_PH0 が π の倍数のときに片足が着地する。足音（core の step）も同じ位相で鳴らす
export const STEP_PH0 = Math.PI / 2 + 0.33;
export const gaitStep = (v) => Math.max(0.12, Math.min(Math.PI / 5.4, 1.15 * HIP_H * (v * v / (9.8 * HIP_H)) ** 0.3));
export const SIZE = { hero: 1.04, mina: 1.15, giant: 2.82, bot: 0.64 };   // 安全帽・髪の先までの見えている高さ（tools/motion-check.mjs の size で測った値）
export const TEMPO = Object.fromEntries(Object.entries(SIZE).map(([k, h]) => [k, +Math.sqrt(SIZE.hero / h).toFixed(3)]));
