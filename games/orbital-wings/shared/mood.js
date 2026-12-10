// 顔のない敵（ウォーカー）の気持ちを、構え・アンテナ・バイザーで読めるようにする（見た目だけ。ルールの位置・当たり判定・乱数は変えない）。
// 2D・3D・計測（tests/motion.mjs）が同じ式を使う。st は敵ごとの描画の状態。
//   fear（おびえ）: 撃たれた瞬間に 1 へ跳ね、0.6 秒で傷の分（体力の減った割合 × 0.7）まで下がって残る。→ 腰を落として縮こまる・アンテナが垂れる・バイザーの光が震えて弱まる
//   rage（いきり）: 跳んで撃つ前のため（crouch）と、自機が前 6 単位以内にいる時。→ 胴を起こして前へ乗り出す・アンテナが立つ・バイザーが強く光る
// 両方が同時に強い時は fear を優先して rage を弱める（おびえながら構える）。
export const MOOD = { fearDecay: 0.6, wound: 0.7, near: 6, attack: 0.12, release: 0.3, sink: 0.2, lean: 0.2, droop: 0.9, tremble: 0.03 };
export function walkerMood(st, e, px, dt) {
  if (st.hp0 === undefined) st.hp0 = e.hp;
  const hit = st.hp !== undefined && e.hp < st.hp; st.hp = e.hp;
  const wound = st.hp0 > 0 ? MOOD.wound * Math.max(0, 1 - e.hp / st.hp0) : 0;
  st.spike = hit ? 1 : Math.max(0, (st.spike || 0) - dt / MOOD.fearDecay);
  const fearT = Math.max(wound, st.spike);
  const ahead = (px - e.x) * (e.vx >= 0 ? 1 : -1);   // 進む向きの前にいるか
  const rageT = Math.max(e.crouch > 0 ? 1 : 0, ahead > 0 && ahead < MOOD.near ? 0.5 * (1 - ahead / MOOD.near) + 0.2 : 0) * (1 - 0.6 * fearT);
  const ease = (cur, tgt) => cur + (tgt - cur) * Math.min(1, dt / (tgt > cur ? MOOD.attack : MOOD.release));
  st.fear = hit ? Math.max(st.fear || 0, 0.8) : ease(st.fear || 0, fearT);   // 撃たれた時は一気にすくむ（驚きは速い）
  st.rage = ease(st.rage || 0, rageT);
  st.mt = (st.mt || 0) + dt;
  const tr = st.fear * MOOD.tremble * Math.sin(st.mt * 55);
  return { fear: st.fear, rage: st.rage, sink: st.fear * MOOD.sink, lean: st.rage * MOOD.lean - st.fear * MOOD.lean * 0.6, droop: st.fear * MOOD.droop - st.rage * 0.25, tremble: tr, visor: 0.5 + st.rage * 0.6 - st.fear * 0.3 };
}

// 砲台（顔も脚もない）: おびえは walkerMood と同じ式（撃たれて跳ね、傷の分が残る）→ 砲身が少し引っ込み、狙いが小刻みに震え、核の灯が速く瞬く。
// いきりは撃つ前 0.5 秒（ttf = 撃つまでの tick）→ 核の灯が強まり、砲身が少し前へ出る。
export const TURRET_MOOD = { lead: 30, retract: 0.12, shake: 0.06, push: 0.06 };
export function turretMood(st, e, ttf, dt) {
  if (st.hp0 === undefined) st.hp0 = e.hp;
  const hit = st.hp !== undefined && e.hp < st.hp; st.hp = e.hp;
  const wound = st.hp0 > 0 ? MOOD.wound * Math.max(0, 1 - e.hp / st.hp0) : 0;
  st.spike = hit ? 1 : Math.max(0, (st.spike || 0) - dt / MOOD.fearDecay);
  const fearT = Math.max(wound, st.spike), rageT = (ttf < TURRET_MOOD.lead ? 1 - ttf / TURRET_MOOD.lead : 0) * (1 - 0.5 * fearT);
  const ease = (cur, tgt) => cur + (tgt - cur) * Math.min(1, dt / (tgt > cur ? MOOD.attack : MOOD.release));
  st.fear = hit ? Math.max(st.fear || 0, 0.8) : ease(st.fear || 0, fearT);
  st.rage = rageT > (st.rage || 0) ? rageT : ease(st.rage || 0, rageT);   // 撃つ前は時計どおりに高まる（遅らせない）
  st.mt = (st.mt || 0) + dt;
  return { fear: st.fear, rage: st.rage, slide: st.rage * TURRET_MOOD.push - st.fear * TURRET_MOOD.retract, shake: st.fear * TURRET_MOOD.shake * Math.sin(st.mt * 47),
    blink: st.fear > 0.05 ? 0.5 + 0.5 * Math.sin(st.mt * (8 + 30 * st.fear)) : 1, lamp: 1 + st.rage * 0.8 };
}
