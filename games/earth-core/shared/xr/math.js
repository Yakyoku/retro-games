export const RADIUS_KM = 6371;
export const edgeDepths = [0, 3, 40, 660, 2890, 5150, RADIUS_KM];

export function modelRadius(depth) {
  return .5 * (1 - Math.min(1, Math.max(0, depth / RADIUS_KM)));
}

// Position on the right cut face, 0.7 mm above the radial section.
export function probePosition(depth, position) {
  const radius = modelRadius(depth);
  const horizontal = radius * Math.sin(.75);
  const plane = Math.SQRT1_2;
  return position.set(horizontal * plane - .0007, radius * Math.cos(.75), horizontal * plane + .0007);
}

export function snapTurn(axis, wasHeld) {
  if (Math.abs(axis) < .33) return 0;
  if (wasHeld || Math.abs(axis) < .72) return 0;
  return -Math.sign(axis) * Math.PI / 6;
}

export async function immersiveSupported(nav) {
  try { return Boolean(await nav?.xr?.isSessionSupported('immersive-vr')); }
  catch { return false; }
}
