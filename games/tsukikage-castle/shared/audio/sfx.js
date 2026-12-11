// 月影の魔城 — 効果音（すべてこの作品のために新しく作った音。録音や既存作品の音は使っていない）
// fm:  [tick(1/120 秒), 'on', MIDI, 音色番号, 音量, 音程の滑り(半音/秒)] / [tick, 'off'] / [tick, 'slide', 半音/秒]
// psg: [tick, 'on', MIDI, 矩形波音色, 音量, 滑り] / [tick, 'off']
// pcm: [tick, 'pcm', サンプル名, 音程(半音), 音量]
// prio: 高いほど優先（同じ枠が埋まっているとき、低い音を止めて鳴らす）
import { P } from './patches.js';
const fm = (prio, steps, len) => ({ ch: 'fm', prio, steps, len });
const sq = (prio, steps, len) => ({ ch: 'psg', prio, steps, len });
const pcm = (prio, steps, len) => ({ ch: 'pcm', prio, steps, len });

export const SFX = {
  // 武器
  throwLance: fm(2, [[0, 'on', 70, P.SFX_THROW, 0.42, -50], [7, 'off']], 14),
  throwDagger: fm(2, [[0, 'on', 82, P.SFX_THROW, 0.36, -70], [5, 'off']], 10),
  throwAxe: fm(2, [[0, 'on', 64, P.SFX_THROW, 0.4, 30], [5, 'on', 68, P.SFX_THROW, 0.34, -30], [12, 'off']], 18),
  throwTorch: fm(2, [[0, 'on', 52, P.SFX_THROW, 0.45, 20], [10, 'off']], 18),
  burn: pcm(1, [[0, 'pcm', 'noise', 4, 0.45]], 30),
  whoosh: pcm(1, [[0, 'pcm', 'noise', 14, 0.22]], 8), // 投擲の風切り（重ね用）
  clinkSq: sq(1, [[0, 'on', 103, 0, 0.36, 0], [2, 'off']], 4), // 弾かれた金属の余韻
  clink: fm(1, [[0, 'on', 92, P.SFX_CLANG, 0.6, 0], [3, 'off']], 8), // 鋭さ 4.3→4.0 acum（2026-12-12、音を下げて埋もれないよう少し大きく）
  graze: sq(1, [[0, 'on', 101, 0, 0.3, -90], [3, 'off']], 5), // 弾がかすめた（高く短い擦れ）
  grazeAir: pcm(1, [[0, 'pcm', 'noise', 18, 0.3]], 5), // かすめた風
  // 命中・撃破
  hit: fm(3, [[0, 'on', 84, P.SFX_CLANG, 0.62, -40], [4, 'off']], 10),
  hitBody: pcm(2, [[0, 'pcm', 'tom', 5, 0.55]], 8), // 命中の肉の手応え（打撃層）
  hitSq: sq(1, [[0, 'on', 100, 0, 0.3, -120], [3, 'off']], 5), // 命中の高いきらめき（金属層）
  killBody: fm(3, [[0, 'on', 40, P.SFX_THUD, 0.5, -14], [10, 'off']], 20), // 撃破の低い胴鳴り（余韻層）
  // 武器ごとの命中（短剣は軽く高く、斧は重く低く、火炎は焦げる音）
  hitDagger: fm(3, [[0, 'on', 89, P.SFX_CLANG, 0.32, -60], [3, 'off']], 7),
  hitDaggerSq: sq(1, [[0, 'on', 103, 0, 0.14, -70], [2, 'off']], 4), // 速い音程の落ち方を緩め、粗さ 45→11（短剣は連射するので聞き疲れしない）
  hitAxe: fm(3, [[0, 'on', 70, P.SFX_CLANG, 0.46, -30], [3, 'on', 58, P.SFX_THUD, 0.42, -20], [9, 'off']], 16),
  hitAxeBody: pcm(3, [[0, 'pcm', 'crunch', -2, 0.48]], 14),
  hitFire: pcm(2, [[0, 'pcm', 'noise', 8, 0.32]], 12),
  hitFireFm: fm(2, [[0, 'on', 62, P.SFX_THUD, 0.3, 24], [5, 'off']], 10),
  bellShake: fm(4, [[0, 'on', 79, P.SFX_CLANG, 0.42, 0], [4, 'on', 74, P.SFX_CLANG, 0.36, 0], [10, 'on', 79, P.SFX_CLANG, 0.3, 0], [16, 'off']], 30), // 鐘が揺れて鳴る（予告）
  bossHitBody: pcm(3, [[0, 'pcm', 'crunch', -5, 0.5]], 14),
  bossHitRing: sq(2, [[0, 'on', 91, 0, 0.2, -30], [6, 'off']], 10),
  bossWeakRing: pcm(4, [[0, 'pcm', 'ring', 4, 0.75]], 30),
  kill: pcm(4, [[0, 'pcm', 'crunch', 0, 0.75]], 30),
  killSq: sq(3, [[0, 'on', 76, 1, 0.5, -60], [16, 'off']], 24),
  bossHit: fm(3, [[0, 'on', 72, P.SFX_CLANG, 0.44, -30], [5, 'off']], 12),
  bossWeak: fm(4, [[0, 'on', 79, P.SFX_CLANG, 0.8, -20], [3, 'on', 86, P.SFX_CLANG, 0.66, -20], [8, 'off']], 16), // 弱点への命中は普通の命中より大きく
  bossBoom: pcm(9, [[0, 'pcm', 'boom', 0, 1.8], [40, 'pcm', 'boom', -3, 1.6], [90, 'pcm', 'rumble', 0, 1.4]], 220), // ボス撃破はいちばんの見せ場（2026-12-08 大きさの順位を見直して上げた）
  // プレイヤー
  armorBreak: fm(8, [[0, 'on', 88, P.SFX_CLANG, 0.6, -24], [3, 'on', 76, P.SFX_CLANG, 0.6, -36], [9, 'on', 64, P.SFX_CLANG, 0.5, -40], [22, 'off']], 40),
  armorCrunch: pcm(8, [[0, 'pcm', 'crunch', 3, 0.8], [6, 'pcm', 'ring', 0, 0.55]], 90),
  hurtSq: sq(7, [[0, 'on', 88, 1, 0.6, -90], [14, 'off']], 20),
  land: pcm(0, [[0, 'pcm', 'tom', 10, 0.18]], 6),
  step: pcm(0, [[0, 'pcm', 'step', 0, 0.2]], 4),       // 足音（素足・胴着）
  skid: pcm(0, [[0, 'pcm', 'noise', -2, 0.16], [2, 'pcm', 'noise', 3, 0.1], [5, 'pcm', 'step', -3, 0.12]], 10), // 急停止・切り返し: 靴底が床をこする「ザッ」（低めの擦れ 2 枚＋踏ん張りの一歩）
  stepArmor: pcm(0, [[0, 'pcm', 'step', 3, 0.22]], 4), // 足音（鎧: 少し高く硬い）
  // 床の材質ごとの足音（2026-12-10）: 土は上の 2 つ。石は高く短い「コッ」＋かすかな硬い擦れ、木は胴の鳴る「コトッ」（板の響き＝高い太鼓）
  stepStone: pcm(0, [[0, 'pcm', 'step', 6, 0.17], [0, 'pcm', 'noise', 14, 0.035]], 4),
  stepStoneArmor: pcm(0, [[0, 'pcm', 'step', 9, 0.19], [0, 'pcm', 'noise', 16, 0.045]], 4),
  stepWood: pcm(0, [[0, 'pcm', 'tom', 14, 0.11], [1, 'pcm', 'step', 1, 0.12]], 6),
  stepWoodArmor: pcm(0, [[0, 'pcm', 'tom', 16, 0.12], [1, 'pcm', 'step', 4, 0.13]], 6),
  landStone: pcm(0, [[0, 'pcm', 'tom', 13, 0.15], [0, 'pcm', 'noise', 12, 0.04]], 6),
  landWood: pcm(0, [[0, 'pcm', 'tom', 18, 0.16], [2, 'pcm', 'tom', 11, 0.08]], 8),
  stepGhoul: pcm(0, [[0, 'pcm', 'step', -5, 0.1], [3, 'pcm', 'noise', 7, 0.05]], 8), // 亡者: 引きずる湿った足（低く短い＋すれる音）
  stepBone: pcm(0, [[0, 'pcm', 'step', 12, 0.1]], 4),  // 骸骨兵: 骨の乾いた「カッ」（高く）
  stepPaw: pcm(0, [[0, 'pcm', 'step', 5, 0.06]], 4),   // 牙獣のうろつき: 肉球の軽い「トッ」（小さく）
  stepGallop: pcm(0, [[0, 'pcm', 'tom', -4, 0.2], [1, 'pcm', 'step', -2, 0.16]], 8), // 牙獣の駆け足: 重い「ドドッ」（突進の接近の合図にもなる）
  stepBrute: pcm(0, [[0, 'pcm', 'tom', -9, 0.32], [1, 'pcm', 'step', -10, 0.22]], 12), // 鉄塊鬼: 重い「ドスッ」
  pitFall: sq(6, [[0, 'on', 84, 0, 0.85, -40], [60, 'off']], 70),
  // アイテム
  weaponGet: fm(6, [[0, 'on', 72, P.SFX_CHIME, 0.5, 0], [8, 'on', 79, P.SFX_CHIME, 0.5, 0], [16, 'on', 84, P.SFX_CHIME, 0.5, 0], [30, 'off']], 50),
  treasure: fm(5, [[0, 'on', 84, P.SFX_CHIME, 0.48, 0], [8, 'on', 91, P.SFX_CHIME, 0.45, 0], [22, 'off']], 40),
  armorGet: fm(6, [[0, 'on', 67, P.SFX_CHIME, 0.8, 0], [6, 'on', 72, P.SFX_CHIME, 0.8, 0], [12, 'on', 76, P.SFX_CHIME, 0.8, 0], [18, 'on', 79, P.SFX_CHIME, 0.8, 0], [36, 'off']], 60),
  checkpoint: sq(2, [[0, 'on', 79, 3, 0.85, 0], [6, 'on', 84, 3, 0.85, 0], [16, 'off']], 24),
  // 敵
  emerge: pcm(1, [[0, 'pcm', 'rumble', 6, 0.9]], 40),
  emergeSq: sq(2, [[0, 'on', 57, 3, 0.85, 30], [6, 'on', 60, 3, 0.85, 30], [12, 'on', 63, 3, 0.9, 40], [22, 'off']], 26), // 土を割って這い出る（地鳴りが曲の低音に埋もれないよう中音域の層を重ねる）
  impDive: sq(3, [[0, 'on', 96, 4, 0.8, -50], [26, 'off']], 32),
  growl: fm(4, [[0, 'on', 40, P.SFX_ROAR, 0.55, -6], [40, 'off']], 60),
  growlDeep: fm(4, [[0, 'on', 33, P.SFX_ROAR, 0.6, -4], [50, 'off']], 70),
  appear: fm(3, [[0, 'on', 60, P.SFX_ZAP, 0.55, 60], [18, 'off']], 26),
  bone: sq(2, [[0, 'on', 81, 1, 0.95, 20], [8, 'off']], 12),
  orb: fm(3, [[0, 'on', 76, P.SFX_ZAP, 0.38, -40], [14, 'off']], 22),
  fireball: pcm(3, [[0, 'pcm', 'noise', 0, 1.0]], 20),
  water: pcm(3, [[0, 'pcm', 'swell', 6, 1.0]], 30),
  splash: pcm(2, [[0, 'pcm', 'noise', 7, 0.95]], 24),
  feather: fm(3, [[0, 'on', 90, P.SFX_THROW, 0.32, -40], [6, 'off']], 12),
  thud: fm(5, [[0, 'on', 36, P.SFX_THUD, 0.75, -10], [16, 'off']], 30),
  thudRumble: pcm(4, [[0, 'pcm', 'rumble', 3, 0.5]], 40),
  tideRumble: pcm(6, [[0, 'pcm', 'rumble', 0, 1.45], [24, 'pcm', 'rumble', -2, 1.3]], 70), // 溶岩が満ちる前の地鳴り（危険の知らせなので地響きより大きく・長く）
  thudSoft: fm(1, [[0, 'on', 43, P.SFX_THUD, 0.4, -10], [8, 'off']], 16),
  jet: pcm(2, [[0, 'pcm', 'noise', -3, 0.5]], 40),
  // ボス
  warn: sq(6, [[0, 'on', 93, 2, 0.9, 0], [5, 'off'], [9, 'on', 93, 2, 0.9, 0], [14, 'off']], 20),
  // ボスの予備動作ごとの合図（警告音に重ねる。音を聞けば次の攻撃が分かる）
  cueCharge: pcm(6, [[0, 'pcm', 'noise', -14, 0.55], [5, 'pcm', 'noise', -16, 0.45], [13, 'pcm', 'tom', -8, 0.95], [21, 'pcm', 'tom', -8, 1.0]], 34), // 鼻を 2 度鳴らし、足で地面を 2 度掻く（突進の構え。急降下の風切りと聞き分ける）
  cueSlam: fm(6, [[0, 'on', 36, P.SFX_THUD, 1.0, 24], [36, 'off']], 46), // 地鳴りがせり上がる（叩きつけ）
  cueSpell: fm(6, [[0, 'on', 67, P.SFX_ZAP, 0.5, 0], [5, 'on', 71, P.SFX_ZAP, 0.5, 0], [10, 'on', 74, P.SFX_ZAP, 0.5, 0], [15, 'on', 79, P.SFX_ZAP, 0.56, 40], [30, 'off']], 40), // 詠唱の上がる分散和音（弾を撃つ）
  cueDive: fm(6, [[0, 'on', 70, P.SFX_THROW, 0.6, 30], [28, 'off']], 36), // 高く上昇する風切り（急降下）
  cueFlap: pcm(6, [[0, 'pcm', 'noise', -6, 0.7], [9, 'pcm', 'noise', -4, 0.7], [18, 'pcm', 'noise', -2, 0.8]], 34), // 3 度の羽ばたき（羽根を撒く）
  cueRipple: pcm(6, [[0, 'pcm', 'swell', -7, 1.0], [5, 'pcm', 'drip', -5, 0.9], [11, 'pcm', 'drip', 0, 0.85], [14, 'pcm', 'swell', -2, 0.8], [19, 'pcm', 'drip', 4, 0.8]], 40), // 泡立つ水（水柱）。曲の金物（2.8〜5.6kHz）に埋もれないよう、低めのうねりと水滴（0.9〜2.2kHz）で作る
  cueBlade: fm(6, [[0, 'on', 76, P.SFX_CLANG, 0.8, 30], [4, 'on', 83, P.SFX_CLANG, 0.7, 40], [14, 'off']], 24), // 刃を返す金属音（斬撃）
  cueSweep: fm(6, [[0, 'on', 66, P.SFX_ZAP, 0.9, -30], [30, 'off']], 44), // 高く鋭い刃の唸りが振り下ろされる（薙ぎ払い。叩きつけの低い地鳴りと聞き分ける）
  cueSummon: fm(6, [[0, 'on', 50, P.SFX_ROAR, 0.45, 0], [12, 'on', 49, P.SFX_ROAR, 0.45, 0], [24, 'on', 48, P.SFX_ROAR, 0.5, 0], [44, 'off']], 56), // 下がっていく低い呪文（召喚）
  cueWarp: fm(6, [[0, 'on', 84, P.SFX_ZAP, 0.6, -80], [18, 'off']], 26), // 消える音（瞬間移動）
  roar: fm(7, [[0, 'on', 36, P.SFX_ROAR, 0.6, -3], [12, 'on', 31, P.SFX_ROAR, 0.56, -2], [80, 'off']], 100),
  slash: fm(5, [[0, 'on', 60, P.SFX_THROW, 0.55, -60], [10, 'off']], 16),
  zapBig: fm(6, [[0, 'on', 55, P.SFX_ZAP, 0.5, 30], [30, 'off']], 40),
  gate: pcm(7, [[0, 'pcm', 'rumble', 0, 1.4]], 120),
  // 進行・画面
  tally: sq(2, [[0, 'on', 96, 3, 0.25, 0], [2, 'off']], 4),
  uiMove: sq(1, [[0, 'on', 84, 1, 0.3, 0], [3, 'off']], 6),
  uiSelect: fm(2, [[0, 'on', 79, P.SFX_CHIME, 0.4, 0], [5, 'on', 86, P.SFX_CHIME, 0.36, 0], [12, 'off']], 20),
  uiBack: sq(1, [[0, 'on', 72, 1, 0.3, 0], [4, 'on', 67, 1, 0.3, 0], [8, 'off']], 12),
  pause: sq(3, [[0, 'on', 88, 3, 0.35, 0], [6, 'on', 76, 3, 0.35, 0], [14, 'off']], 20),
};

// 命中・撃破・投擲・着弾は 2〜3 層（打撃＝FM／余韻・肉＝PCM／金属のきらめき＝矩形波）を別の音源枠で同時に鳴らす。
// ゲームの出来事 → 音。by は 1 つの音か音の配列を返す。throttle: 同じ音を続けて鳴らさない最短間隔（ms）。
// origin: 'arcade' = 当時のアクションゲームでも鳴るのが普通の出来事 / 'added' = 本作で追加した出来事の音（AUDIO_REFERENCE.md に記録）
// 走りの足音の音色: 床の材質（core の floorMat: dirt・stone・wood）× 鎧の有無
export function stepFor(mat, armor) {
  const base = mat === 'stone' ? 'stepStone' : mat === 'wood' ? 'stepWood' : 'step';
  return armor ? (base === 'step' ? 'stepArmor' : base + 'Armor') : base;
}
export const AUDIO_EVENTS = {
  fire: { by: (e) => [({ lance: 'throwLance', dagger: 'throwDagger', axe: 'throwAxe', torch: 'throwTorch' })[e.weapon], 'whoosh'], throttle: 40, origin: 'arcade' },
  burn: { sfx: ['burn'], throttle: 120, origin: 'arcade' },
  clink: { sfx: ['clink', 'clinkSq'], throttle: 60, origin: 'arcade' },
  graze: { sfx: ['graze', 'grazeAir'], throttle: 150, origin: 'added' },
  wallHit: { sfx: ['thudSoft', 'clinkSq'], throttle: 60, origin: 'added' }, // ひびの入った壁に当てた
  secretOpen: { sfx: ['thudRumble', 'checkpoint'], origin: 'added' }, // 隠し部屋の壁が崩れた // 敵の弾がかすめた（ニアミス）
  guard: { sfx: ['clink', 'clinkSq'], throttle: 60, origin: 'added' }, // 鉄塊鬼が金棒で弾いた
  bellShake: { sfx: ['bellShake'], throttle: 200, origin: 'arcade' },
  bellLand: { sfx: ['bossHitBody', 'bossWeakRing'], throttle: 200, origin: 'arcade' },
  enemyHit: { by: (e) => HIT_SFX[e.weapon] || HIT_SFX.lance, throttle: 50, origin: 'arcade' },
  enemyDie: { sfx: ['kill', 'killSq', 'killBody'], throttle: 40, origin: 'arcade' },
  bossHit: { by: (e) => (e.weak ? ['bossWeak', 'bossHitBody', 'bossWeakRing'] : e.weapon === 'axe' ? ['hitAxe', 'bossHitBody', 'bossHitRing'] : e.weapon === 'dagger' ? ['hitDagger', 'bossHitBody', 'hitDaggerSq'] : e.weapon === 'torch' ? ['hitFireFm', 'hitFire', 'bossHitRing'] : ['bossHit', 'bossHitBody', 'bossHitRing']), throttle: 60, origin: 'arcade' },
  bossDie: { sfx: ['bossBoom'], origin: 'arcade' },
  armorBreak: { sfx: ['armorBreak', 'armorCrunch', 'hurtSq'], origin: 'arcade' },
  death: { by: (e) => (e.cause === 'pit' || e.cause === 'lava' || e.cause === 'water' ? 'pitFall' : null), origin: 'arcade' },
  weaponGet: { sfx: ['weaponGet'], origin: 'arcade' },
  treasure: { sfx: ['treasure'], origin: 'arcade' },
  armorGet: { sfx: ['armorGet'], origin: 'arcade' },
  checkpoint: { sfx: ['checkpoint'], origin: 'added' },
  ambush: { sfx: ['gate', 'warn'], origin: 'added' }, // 待ち伏せで囲いが閉じる
  ambushWave: { sfx: ['warn'], origin: 'added' },
  ambushSpawn: { sfx: ['appear'], throttle: 120, origin: 'added' },
  ambushClear: { sfx: ['treasure', 'checkpoint'], origin: 'added' },
  ghoulEmerge: { sfx: ['emerge', 'emergeSq'], throttle: 200, origin: 'arcade' },
  impDive: { sfx: ['impDive'], throttle: 150, origin: 'added' },
  growl: { by: (e) => (e.deep ? 'growlDeep' : 'growl'), throttle: 300, origin: 'added' },
  casterAppear: { sfx: ['appear'], throttle: 150, origin: 'arcade' },
  eShot: { by: (e) => ({ bone: 'bone', orb: 'orb', fan: 'orb', wisp: 'orb', geyser: 'splash', ring: 'zapBig', fireball: 'fireball', flame: 'fireball', water: 'water', feather: 'feather', pillar: 'zapBig', beam: 'zapBig' })[e.kind], throttle: 70, origin: 'arcade' },
  splash: { sfx: ['splash'], throttle: 120, origin: 'added' },
  thud: { by: (e) => (e.soft ? 'thudSoft' : ['thud', 'thudRumble']), throttle: 80, origin: 'arcade' },
  jet: { sfx: ['jet'], throttle: 300, origin: 'added' },
  tideWarn: { sfx: ['tideRumble'], throttle: 500, origin: 'added' }, // 溶岩が満ちる前の地鳴り
  bossWarn: { by: (e) => ['warn', BOSS_CUE[e.kind]], throttle: 150, origin: 'added' },
  bossRoar: { sfx: ['roar'], throttle: 300, origin: 'arcade' },
  slash: { sfx: ['slash'], origin: 'arcade' },
  summon: { sfx: ['zapBig'], origin: 'arcade' },
  bossIntro: { sfx: ['gate'], origin: 'arcade' },
  tally: { sfx: ['tally'], throttle: 50, origin: 'arcade' },
  land: { by: (e) => [({ stone: 'landStone', wood: 'landWood' })[e.mat] || 'land'], throttle: 100, origin: 'added' }, // 着地音（小さく）
  step: { by: (e) => [stepFor(e.mat, e.armor)], throttle: 60, origin: 'added' },
  skid: { sfx: ['skid'], throttle: 150, origin: 'added' }, // 急停止・切り返しの滑り
  eStep: { by: (e) => [e.kind === 'beast' ? (e.gait === 'gallop' ? 'stepGallop' : 'stepPaw') : ({ ghoul: 'stepGhoul', skeleton: 'stepBone', brute: 'stepBrute' })[e.kind]], throttle: 90, origin: 'added' }, // 雑魚の足音: 描く足が床に着く瞬間 // 走りの足音: かかとが着く瞬間（2D の土煙と同じ時）
};
// ボスの予備動作（core の状態名）→ 合図の音
// 武器ごとの命中音（FM・PCM・矩形波の別々の枠に重ねる）
export const HIT_SFX = { lance: ['hit', 'hitBody', 'hitSq'], dagger: ['hitDagger', 'hitBody', 'hitDaggerSq'], axe: ['hitAxe', 'hitAxeBody', 'clinkSq'], torch: ['hitFireFm', 'hitFire', 'hitSq'] };
export const BOSS_CUE = {
  chargeWind: 'cueCharge', slamWind: 'cueSlam', fanWind: 'cueSpell', ringWind: 'cueSpell', ballWind: 'cueSpell', waveWind: 'cueSpell', eruptWind: 'cueSlam', boltWind: 'cueSpell',
  diveWind: 'cueDive', featherWind: 'cueFlap', rainWind: 'cueFlap', ripple: 'cueRipple', geyserWind: 'cueRipple', slashWind: 'cueBlade', sweepWind: 'cueSweep', summon: 'cueSummon', boneWind: 'cueSpell', quakeWind: 'cueSlam', hellWind: 'cueSweep', lanternWind: 'cueSummon', warpOut: 'cueWarp',
};
// 曲の切り替え（出来事 → 曲）
export function songFor(evt, stageIndex) {
  switch (evt.type) {
    case 'go': return 'stage' + (stageIndex + 1);
    case 'bossFight': return stageIndex === 5 ? 'lastboss' : 'boss';
    case 'bossIntro': return null; // 門が閉じる音のあいだは無音
    case 'death': return 'death';
    case 'gameOver': return 'gameover';
    case 'stageClear': return 'clear';
    case 'ending': return 'ending';
    default: return undefined;
  }
}
// 曲の速さ: 遊んでいる間だけ、残り 30 秒で 1.08 倍・10 秒で 1.16 倍、鎧を失っていればさらに 0.04 倍速める（当時の「急げ」の演出）
export function musicTempo(g) {
  if (!g || g.mode !== 'play' || g.god) return 1;
  let k = g.time < 10 ? 1.16 : g.time < 30 ? 1.08 : 1;
  if (g.player && !g.player.armor) k += 0.04;
  return k;
}
// 後半の盛り上げ: 中間地点を越えたら（中間地点からの再開も）ステージ曲の打楽器を一段厚くする
export function musicDrive(g) { return !!g && g.mode === 'play' && g.cp >= 0 && !g.boss; }
