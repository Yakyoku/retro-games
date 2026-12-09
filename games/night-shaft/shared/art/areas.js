// 内装の区画（10 階ごと）。ゲーム上の区画（暗い・警備強化・資料庫）と同じ 3 つの帯（21〜30・11〜20・1〜10 階）に、
// 「どんな部屋の階か」を重ねる。家具の出やすさ・壁の色調・壁の案内板が変わる（2D・VR 共通の表）。
export const AREAS = {
  office: [
    { id: 'exec', surface: 'carpet', name: '役員フロア', en: 'EXECUTIVE', wash: 'rgba(70,30,5,0.16)', mul: [0.86, 0.78, 0.7], plate: '#2a1a10', ink: '#e8c48a',
      bag: { art: 3, plant: 3, shelf: 3, desk: 1, clock: 2, window: 3, cabinet: 1 } },
    { id: 'open', surface: 'carpet', name: '執務室', en: 'OPEN OFFICE', wash: null, mul: [1, 1, 1], plate: '#1e2530', ink: '#cfd8e3',
      bag: { desk: 7, printer: 2, cabinet: 2, board: 1, cooler: 1, clock: 1, window: 2 } },
    { id: 'lobby', surface: 'tile', name: '受付・会議室', en: 'LOBBY / MEETING', wash: 'rgba(255,240,220,0.07)', mul: [1.08, 1.06, 1.02], plate: '#f2ece2', ink: '#4f3b2c',
      bag: { board: 3, plant: 3, cooler: 2, art: 2, blinds: 1, window: 2, desk: 1 } },
  ],
  lab: [
    { id: 'server', surface: 'metal', name: 'サーバー室', en: 'SERVER ROOM', wash: 'rgba(10,30,80,0.22)', mul: [0.72, 0.8, 0.95], plate: '#0c1626', ink: '#7fe0e6',
      bag: { rack: 7, screen: 3, sign: 1 } },
    { id: 'wet', surface: 'tile', name: '実験室', en: 'LABORATORY', wash: null, mul: [1, 1, 1], plate: '#e6f0f2', ink: '#2d5560',
      bag: { bench: 5, glass: 2, tank: 2, screen: 1, plant: 1, window: 1 } },
    { id: 'store', surface: 'concrete', name: '試料保管庫', en: 'SAMPLE STORAGE', wash: 'rgba(40,70,40,0.14)', mul: [0.86, 0.95, 0.84], plate: '#1d2a1e', ink: '#9fe0a0',
      bag: { tank: 5, sign: 2, glass: 1, rack: 1 } },
  ],
  security: [
    { id: 'command', surface: 'tile', name: '監視司令室', en: 'COMMAND', wash: 'rgba(0,10,40,0.22)', mul: [0.74, 0.78, 0.9], plate: '#0b1220', ink: '#7fb8ff',
      bag: { monitors: 6, cam: 2, equip: 2, beacon: 1, window: 2 } },
    { id: 'armory', surface: 'concrete', name: '装備庫', en: 'ARMORY', wash: null, mul: [1, 1, 1], plate: '#26281f', ink: '#e05a4c',
      bag: { locker: 5, equip: 3, crates: 2, sign: 1 } },
    { id: 'garage', surface: 'concrete', name: '搬入口', en: 'LOADING DOCK', wash: 'rgba(130,100,30,0.12)', mul: [1.06, 1.0, 0.86], plate: '#d9b23a', ink: '#1c1d1a',
      bag: { crates: 4, fence: 3, beacon: 2, sign: 2, cam: 1, window: 1 } },
  ],
};
export const bandOf = (f) => (f >= 21 ? 0 : f >= 11 ? 1 : 2);
export const BAND_RANGE = ['21–30F', '11–20F', '1–10F'];
export function areaOf(theme, f) { const a = AREAS[theme]; return a ? a[bandOf(f)] : null; }

// 足もとの床の種類（足音を変える）: かご・エスカレーターは金属、それ以外は区画の床（区画の無い訓練棟はコンクリート）
export const SURFACES = ['carpet', 'tile', 'metal', 'concrete'];
export function surfaceAt(theme, f, { car = false, esc = false } = {}) {
  if (car || esc) return 'metal';
  const a = areaOf(theme, f); return (a && a.surface) || 'concrete';
}
