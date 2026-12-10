// 武器ごとの命中の見た目（2D・3D 共通）。n: 火花の数、cols: 色、sp: 速さ、ring: 輪の大きさ、shake: 画面の揺れ（秒）
// shape: 粒の形（spark=四角, streak=細い線, shard=破片, ember=火の粉）、flash: 命中点の十字の閃光の大きさ、extra: 追加の破片の数
// stop: 当てた瞬間の静止の倍率（槍＝基準・短剣＝止めない・斧＝長く重い・火炎＝短く）
// 槍＝白金の十字の閃光と火花、短剣＝細く速い青白の線、斧＝重く大きい橙の破片と揺れ、火炎＝昇る火の粉
export const HIT_FX = {
  lance:  { stop: 1, n: 9,  cols: ['#fff6d0', '#ffcf6a'], sp: 7, ring: 0.65, shake: 0, shape: 'spark', flash: 0.9 },
  dagger: { stop: 0, n: 8,  cols: ['#f2f8ff', '#9fd8ff'], sp: 13, ring: 0.42, shake: 0, shape: 'streak', flash: 0.5 },
  axe:    { stop: 1.9, n: 12, cols: ['#fff0c0', '#ffa040', '#c86020'], sp: 6, ring: 1.0, shake: 0.09, shape: 'spark', flash: 1.2, extra: 7 },
  torch:  { stop: 0.6, n: 12, cols: ['#ffe080', '#ff7a20', '#d03010'], sp: 3, ring: 0.5, shake: 0, rise: true, shape: 'ember', flash: 0.7 },
};
export const hitFx = (w) => HIT_FX[w] || HIT_FX.lance;

// 当てた瞬間の静止（秒）。雑魚を倒した／ボスの弱点に当てたときに武器ごとの倍率をかける。短剣でも強敵を倒したときだけ一瞬止める
export function hitStop(type, weapon, strong) {
  const k = hitFx(weapon).stop ?? 1;
  if (type === 'enemyDie') return Math.max(strong ? 0.025 : 0, (strong ? 0.07 : 0.04) * k);
  if (type === 'bossHit') return 0.035 * k;
  if (type === 'enemyHit') return 0.022 * k; // 倒しきれない当たり（鉄塊鬼・石像など体力の多い敵）も一瞬止めて「入った」を伝える
  return 0;
}
