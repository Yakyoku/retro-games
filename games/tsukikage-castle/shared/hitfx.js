// 武器ごとの命中の見た目（2D・3D 共通）。n: 火花の数、cols: 色、sp: 速さ、ring: 輪の大きさ、shake: 画面の揺れ（秒）
// 槍＝白金の火花、短剣＝細く速い青白、斧＝重く大きい橙と揺れ、火炎＝昇る火の粉
export const HIT_FX = {
  lance:  { n: 6,  cols: ['#fff6d0', '#ffcf6a'], sp: 6, ring: 0.6, shake: 0 },
  dagger: { n: 4,  cols: ['#f2f8ff', '#9fd8ff'], sp: 9, ring: 0.42, shake: 0 },
  axe:    { n: 12, cols: ['#fff0c0', '#ffa040', '#c86020'], sp: 5, ring: 0.9, shake: 0.07 },
  torch:  { n: 7,  cols: ['#ffe080', '#ff7a20', '#d03010'], sp: 3, ring: 0.5, shake: 0, rise: true },
};
export const hitFx = (w) => HIT_FX[w] || HIT_FX.lance;
