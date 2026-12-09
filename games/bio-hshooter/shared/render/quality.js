// 端末ごとの描画の重さ（1 か所で管理する）
//   big   … 大画面（PC・4K）。すべて入り
//   phone … スマートフォン・タブレット（大画面版の ?lite もこれ）
//   quest … Meta Quest 3（WebXR。既定。?full で questFull）
//   questFull … Quest 3 で ?full を付けたとき（粒子などは大画面並み、VR 固有の削減だけ残す）
// 数値は「上限の数」か「倍率」。ここを変えれば world.js / atmosphere.js の全箇所に効く。
export const PROFILES = {
  big:       { particles: 3500, darkSprites: 1400, smoke: 1300, ribbons: 8000, skyTex: 4096, stars: 3000, decor: 300, ichorK: 1, boomSmokeMax: 6, liteBoom: false,
               flashLights: 3, outline: 2, fogLayers: 2, fogFaces: 12, spores: 800, ash: 360, reef: 520, rocks: 34, pillars: 80, arkParts: 90, arkDebris: 100, petals: 112, dripRate: 4, bubbleRate: 5, mistGap: 0.18, wisps: true },
  phone:     { particles: 1500, darkSprites: 700, smoke: 600, ribbons: 4000, skyTex: 2048, stars: 1500, decor: 140, ichorK: 0.6, boomSmokeMax: 3, liteBoom: true,
               flashLights: 1, outline: 1, fogLayers: 1, fogFaces: 6, spores: 380, ash: 180, reef: 260, rocks: 18, pillars: 40, arkParts: 45, arkDebris: 54, petals: 56, dripRate: 2, bubbleRate: 2.5, mistGap: 0.35, wisps: false },
  quest:     { particles: 1500, darkSprites: 700, smoke: 600, ribbons: 4000, skyTex: 2048, stars: 1500, decor: 140, ichorK: 0.6, boomSmokeMax: 3, liteBoom: true,
               flashLights: 1, outline: 1, fogLayers: 1, fogFaces: 6, spores: 380, ash: 120, reef: 260, rocks: 18, pillars: 40, arkParts: 45, arkDebris: 54, petals: 56, dripRate: 2, bubbleRate: 2.5, mistGap: 0.35, wisps: false },
  questFull: { particles: 3500, darkSprites: 1400, smoke: 1300, ribbons: 8000, skyTex: 4096, stars: 3000, decor: 300, ichorK: 1, boomSmokeMax: 6, liteBoom: false,
               flashLights: 1, outline: 1, fogLayers: 1, fogFaces: 6, spores: 800, ash: 120, reef: 260, rocks: 18, pillars: 40, arkParts: 45, arkDebris: 54, petals: 56, dripRate: 4, bubbleRate: 5, mistGap: 0.18, wisps: false },
};
export function profileName({ vr = false, lite = false } = {}) { return vr ? (lite ? 'quest' : 'questFull') : lite ? 'phone' : 'big'; }
export function qualityFor(opts) { return { name: profileName(opts), ...PROFILES[profileName(opts)] }; }
