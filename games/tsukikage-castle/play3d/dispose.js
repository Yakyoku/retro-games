// 消えた敵・弾・アイテムのモデルの形（と、そのモデルだけの材質）を GPU から片付ける（2026-12-09）。
// 以前は捨てずに残り、敵が湧いては消えるたびに形が増え続けていた（30 秒で 72→285）。
// shared: 残す材質の集まり（MAT）。userData.shared の付いた形・材質・絵も残す。keepTex: 残す絵（VR の文字の板など）
// 共有の材質の絵（MAT.gold.clone() のように写した材質は絵を共有する）も残す（2026-12-10）
export function disposeModel(m, shared, keepTex) {
  const keepMaps = new Set(); for (const x of shared) if (x && x.map) keepMaps.add(x.map);
  m.traverse((o) => {
    if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const x of ms) {
      if (shared.has(x) || x.userData.shared) continue;
      if (x.map && !x.map.userData.shared && x.map !== keepTex && !keepMaps.has(x.map)) x.map.dispose();
      x.dispose();
    }
  });
}
