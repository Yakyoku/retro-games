// Sky Climber VR — 窓の奥の部屋（インテリアマッピング）。窓 1 枚の板に、光線と箱の交差を計算して
// 奥の壁・床・天井・側壁・家具・カーテン・照明を描く。部屋の 3D モデルを置かずに奥行きが出る（両眼でも正しい視差）。
import * as THREE from 'three';

export function makeInteriorMaterial({ winW, winH, sillH, theme }) {
  const night = theme === 'night', dusk = theme === 'dusk';
  return new THREE.ShaderMaterial({
    uniforms: {
      uDay: { value: night ? 0.08 : dusk ? 0.55 : 1.0 },
      uWarm: { value: new THREE.Color(night ? 0xffbf78 : dusk ? 0xffd09a : 0xfff0d8).multiplyScalar(night ? 1.5 : dusk ? 1.2 : 1) },
      uFogColor: { value: new THREE.Color(0x9fb4c8) }, uFogDensity: { value: 0.0 },
      uTime: { value: 0 },
      uBlind: { value: theme === 'tower' ? 1 : 0 },   // 229 回目: 超高層ビル（事務所）はカーテンでなく横型のブラインド
      /* 309 回目: 人物の影。窓の板は影の地図を受けないので、人物の背後が窓だと影がまったく落ちず「光が平たい」（初見 2 人の共通の中）。
         world.js が骨の位置から胴・脚・腕のカプセル 7 本を渡し、ここで太陽の向きへ窓の面に投影して暗くする（夜は月明かりより室内の灯りが強いので出さない） */
      uCA: { value: Array.from({ length: 7 }, () => new THREE.Vector3(0, -999, 0)) }, uCB: { value: Array.from({ length: 7 }, () => new THREE.Vector3(0, -999, 0)) },
      uCR: { value: [0, 0, 0, 0, 0, 0, 0] }, uSun: { value: new THREE.Vector3(0, 1, 1) },
      uShK: { value: night ? 0 : dusk ? 0.45 : 0.62 },   // .5 では撮った画で影が読めなかった
    },
    vertexShader: /* glsl */`
      attribute vec4 aRoom; // x=種(0-1) y=照明(0/1) z=カーテン(0-1) w=模様
      varying vec3 vLocal; varying vec3 vCam; varying vec4 vRoom; varying float vDist; varying vec4 vDeep; varying vec3 vW;
      void main() {
        mat4 m = modelMatrix;
        #ifdef USE_INSTANCING
          m = modelMatrix * instanceMatrix;
        #endif
        vec4 wp = m * vec4(position, 1.0); vW = wp.xyz;
        vCam = (inverse(m) * vec4(cameraPosition, 1.0)).xyz;
        vLocal = position; vRoom = aRoom;
        vec4 mv = viewMatrix * wp; vDist = -mv.z;
        gl_Position = projectionMatrix * mv;
        /* 深さは板ではなく部屋の中（板から 0.35m 奥の面）で書く。窓の中に立つ住人（板より奥 0.05〜0.1m）が板に隠されて、頭と胴・肩と腕のあいだがすいて見えていた（189 回目）。
           板と奥の面は平行なので、カメラから見て同じ画素の奥の点は板の点の一次式＝頂点で求めて補間しても正しい */
        float sd = (vCam.z + 0.35) / max(vCam.z, 1e-3);
        vDeep = projectionMatrix * viewMatrix * (m * vec4(vCam + (position - vCam) * sd, 1.0));
      }`,
    fragmentShader: /* glsl */`
      uniform float uDay; uniform vec3 uWarm; uniform vec3 uFogColor; uniform float uFogDensity; uniform float uTime; uniform float uBlind;
      varying vec3 vLocal; varying vec3 vCam; varying vec4 vRoom; varying float vDist; varying vec4 vDeep; varying vec3 vW;
      uniform vec3 uCA[7]; uniform vec3 uCB[7]; uniform float uCR[7]; uniform vec3 uSun; uniform float uShK;
      float bodyShadow() {   // 窓の面（この画素の z）へ太陽の向きに投影したカプセルとの距離で、柔らかい影の濃さ
        if (uShK <= 0.0) return 0.0;
        vec2 pc0 = uCB[1].xy - uSun.xy * (uCB[1].z - vW.z) / uSun.z; if (dot(vW.xy - pc0, vW.xy - pc0) > 4.0) return 0.0;   // 腰の影から 2m より遠い画素は計算しない（窓の画素すべてで 7 本を調べると重い）
        float sh = 0.0;
        for (int i = 0; i < 7; i++) {
          vec3 a = uCA[i], b = uCB[i];
          vec2 pa = a.xy - uSun.xy * (a.z - vW.z) / uSun.z, pb = b.xy - uSun.xy * (b.z - vW.z) / uSun.z;
          vec2 ab = pb - pa, ap = vW.xy - pa; float h = clamp(dot(ap, ab) / max(dot(ab, ab), 1e-5), 0.0, 1.0);
          float d = length(ap - ab * h), dz = mix(a.z, b.z, h) - vW.z;   // 壁から離れているほど影はぼける
          float soft = 0.05 + 0.08 * dz;
          sh = max(sh, 1.0 - smoothstep(uCR[i] - soft, uCR[i] + soft, d));
        }
        return sh * uShK;
      }
      const float W = ${winW.toFixed(3)}; const float H = ${winH.toFixed(3)}; const float SILL = ${sillH.toFixed(3)};
      vec3 pal(float t) { return 0.55 + 0.35 * cos(6.2831 * (vec3(0.0, 0.33, 0.67) + t)); }
      float hash(float n) { n = fract(n * 0.1031); n *= n + 33.33; n *= n + n; return fract(n); }   // sin を使わない（画素ごとにぶれない）
      void main() {
        gl_FragDepth = clamp(vDeep.z / vDeep.w * 0.5 + 0.5, 0.0, 1.0);
        vec3 ro = vLocal, rd = normalize(vLocal - vCam);
        float seed = floor(vRoom.x * 1023.0 + 0.5) / 1023.0;   // 補間の誤差で乱数が画素ごとに変わらないよう丸める
        float D = 2.6 + hash(seed * 91.0) * 1.6;           // 部屋の奥行き
        float RW = 2.8;                                     // 部屋の幅（窓より広い）
        float FY = -H * 0.5 - SILL, CY = FY + 2.55;         // 床と天井の高さ
        // 箱の内側の面との交差
        float tz = (-D - ro.z) / rd.z;
        float tx = ((rd.x > 0.0 ? RW * 0.5 : -RW * 0.5) - ro.x) / rd.x;
        float ty = ((rd.y > 0.0 ? CY : FY) - ro.y) / rd.y;
        float t = min(tz, min(tx, ty));
        vec3 p = ro + rd * t;
        /* 326 回目: どの部屋も「縞の壁紙と額 1 枚」で繰り返しが分かった（初見 2 人の共通の中）→ 壁の色の幅を広げ、壁紙を部屋ごとに 4 種類（無地・縦縞・水玉・腰板張り）に。
           横の壁も同じ壁紙。奥の壁には時計かポスターを足す（部屋ごと） */
        vec3 wallC = mix(pal(seed * 3.1) * 0.85, vec3(0.86, 0.84, 0.80), 0.3 + 0.4 * hash(seed * 79.0));
        float wpk = hash(seed * 83.0);
        vec2 wq = t == tz ? vec2(p.x, p.y) : vec2(p.z, p.y);
        vec3 wallP = wallC;
        if (wpk < 0.25) wallP = wallC;
        else if (wpk < 0.5) wallP = wallC * (0.92 + 0.08 * step(0.5, fract(wq.x * (4.0 + vRoom.w * 6.0))));
        else if (wpk < 0.75) { vec2 dq = fract(wq * 7.0) - 0.5; wallP = mix(wallC, wallC * (0.78 + 0.3 * pal(seed * 9.7)), 1.0 - smoothstep(0.12, 0.17, length(dq))); }
        else { float wy = wq.y - FY; wallP = wy < 0.9 ? mix(vec3(0.42, 0.3, 0.2), wallC * 0.7, 0.35) * (0.9 + 0.1 * step(0.08, fract(wq.x * 3.0))) : wallC; if (abs(wy - 0.9) < 0.025) wallP = vec3(0.3, 0.21, 0.13); }
        vec3 c;
        if (t == tz) { // 奥の壁: 壁紙・額縁・棚・時計かポスター
          c = wallP;
          { float dk = hash(seed * 89.0); vec2 cp = vec2(p.x - (hash(seed * 97.0) - 0.5) * 1.6, p.y - (FY + 1.95));
            if (dk > 0.55) { float r = length(cp); if (r < 0.13) c = r > 0.11 ? vec3(0.2) : vec3(0.95, 0.94, 0.9) * (abs(cp.x) < 0.006 && cp.y > 0.0 && cp.y < 0.08 || abs(cp.y) < 0.006 && cp.x > 0.0 && cp.x < 0.06 ? 0.2 : 1.0); }
            else if (dk < 0.3) { vec2 pp = vec2(p.x + (hash(seed * 97.0) - 0.5) * 1.4, p.y - (FY + 1.45)); if (abs(pp.x) < 0.2 && abs(pp.y) < 0.3) c = pp.y > 0.12 ? pal(seed * 13.0 + 0.6) : mix(pal(seed * 19.0), vec3(0.95), step(0.5, fract(pp.y * 6.0)) * 0.4); } }
          vec2 fr = vec2(p.x - (hash(seed * 7.0) - 0.5) * 1.2, p.y - (FY + 1.55));
          if (abs(fr.x) < 0.32 && abs(fr.y) < 0.22) c = abs(fr.x) > 0.28 || abs(fr.y) > 0.18 ? vec3(0.35, 0.24, 0.14) : pal(seed * 11.0 + 0.3) * 0.8;
          if (abs(p.y - (FY + 1.0)) < 0.02 && abs(p.x + 0.6) < 0.5) c = vec3(0.4, 0.3, 0.2);
        } else if (t == tx) { c = wallP * 0.8; }
        else if (rd.y < 0.0) { // 床: 板張り
          float plank = fract(p.z * 5.0); c = vec3(0.45, 0.32, 0.2) * (0.8 + 0.2 * hash(floor(p.z * 5.0) + seed * 13.0)) * (plank < 0.04 ? 0.7 : 1.0);
          if (hash(seed * 3.0) > 0.5) c = mix(c, pal(seed * 5.0) * 0.6, step(abs(p.x), 0.8) * step(abs(p.z + D * 0.5), 0.6)); // じゅうたん
        } else { c = vec3(0.92, 0.9, 0.86); }
        // 家具（部屋ごとに種類が違う: ソファ・本棚・机とテレビ）: 光線と箱の交差
        float kind = hash(seed * 41.0);
        vec3 fsz = kind < 0.4 ? vec3(1.3, 0.72, 0.75) : kind < 0.7 ? vec3(0.95, 1.85, 0.34) : vec3(1.2, 0.55, 0.5);
        vec3 bmin = vec3(-1.1 + hash(seed * 17.0) * 0.9, FY, -D + 0.04), bmax = bmin + fsz;
        vec3 i0 = (bmin - ro) / rd, i1 = (bmax - ro) / rd;
        vec3 tmin = min(i0, i1), tmax = max(i0, i1);
        float tn = max(max(tmin.x, tmin.y), tmin.z), tf = min(min(tmax.x, tmax.y), tmax.z);
        float tvGlow = 0.0;
        if (tn < tf && tn > 0.0 && tn < t) { t = tn; vec3 q = ro + rd * tn; p = q;
          vec3 fc = pal(seed * 23.0 + 0.5);
          if (kind < 0.4) { c = fc * (q.y > bmax.y - 0.01 ? 0.8 : 0.55); if (q.y > bmin.y + 0.42 && q.z < bmin.z + 0.2) c *= 0.8; }              // ソファ（背もたれ）
          else if (kind < 0.7) { vec2 sh = vec2((q.x - bmin.x) * 14.0, (q.y - FY) / 0.37); c = mix(vec3(0.36, 0.25, 0.16), pal(floor(sh.x) * 0.37 + floor(sh.y) * 0.21 + seed) * 0.7, step(0.12, fract(sh.y)) * step(0.1, fract(sh.x))); } // 本棚（背表紙）
          else { c = vec3(0.32, 0.22, 0.14) * (q.y > bmax.y - 0.01 ? 1.0 : 0.7); }                                                                     // 机
        }
        /* 302 回目: 部屋の中が「単色の壁と床に家具 1 つ」で、どの窓も同じに見えた（初見 2 人の共通の中）→ 横の壁ぎわの中ほどに 2 つ目の家具を置く（部屋ごとに
           背の高い観葉植物・フロアランプ・小さな丸テーブル代わりの台。置く側も部屋ごと）。光線と箱の交差を 1〜2 回足すだけ */
        { float k2 = hash(seed * 53.0), sd = hash(seed * 61.0) > 0.5 ? 1.0 : -1.0, zc = -D * (0.35 + 0.3 * hash(seed * 67.0)), xc = sd * (RW * 0.5 - 0.32);
          for (int j = 0; j < 2; j++) {
            vec3 bn, bx; vec3 col;
            if (k2 < 0.4) { bn = j == 0 ? vec3(xc - 0.16, FY, zc - 0.16) : vec3(xc - 0.3, FY + 0.38, zc - 0.3); bx = j == 0 ? vec3(xc + 0.16, FY + 0.38, zc + 0.16) : vec3(xc + 0.3, FY + 1.45, zc + 0.3); }
            else if (k2 < 0.7) { bn = j == 0 ? vec3(xc - 0.03, FY, zc - 0.03) : vec3(xc - 0.2, FY + 1.3, zc - 0.2); bx = j == 0 ? vec3(xc + 0.03, FY + 1.3, zc + 0.03) : vec3(xc + 0.2, FY + 1.6, zc + 0.2); }
            else { bn = j == 0 ? vec3(xc - 0.05, FY, zc - 0.05) : vec3(xc - 0.35, FY + 0.6, zc - 0.35); bx = j == 0 ? vec3(xc + 0.05, FY + 0.6, zc + 0.05) : vec3(xc + 0.35, FY + 0.66, zc + 0.35); }
            vec3 a0 = (bn - ro) / rd, a1 = (bx - ro) / rd, mn = min(a0, a1), mx = max(a0, a1);
            float n0 = max(max(mn.x, mn.y), mn.z), f0 = min(min(mx.x, mx.y), mx.z);
            if (k2 < 0.4 && j == 1) { vec3 rr = vec3(0.3, 0.55, 0.3), oc = (ro - vec3(xc, FY + 0.95, zc)) / rr, dr = rd / rr;   // 葉は箱でなく楕円体（四角い塊に見えないように）
              float A = dot(dr, dr), Bq = dot(oc, dr), Cq = dot(oc, oc) - 1.0, disc = Bq * Bq - A * Cq; n0 = 1e9; f0 = 0.0; if (disc > 0.0) { n0 = (-Bq - sqrt(disc)) / A; f0 = n0 + 1.0; } }
            if (n0 < f0 && n0 > 0.0 && n0 < t) { vec3 q = ro + rd * n0;
              if (k2 < 0.4) col = j == 0 ? vec3(0.55, 0.3, 0.2) : vec3(0.17, 0.34, 0.15) * (0.55 + 0.6 * hash(floor(q.x * 30.0) + floor(q.y * 24.0) * 7.0 + floor(q.z * 30.0) * 13.0)) * (0.7 + 0.45 * clamp((q.y - FY - 0.6) / 0.8, 0.0, 1.0));   // 鉢と葉（葉はまだらに）
              else if (k2 < 0.7) col = j == 0 ? vec3(0.15) : vRoom.y > 0.5 ? vec3(1.6, 1.25, 0.8) : vec3(0.85, 0.8, 0.7);   // 柱と笠（点いた部屋は光る）
              else col = j == 0 ? vec3(0.2, 0.15, 0.1) : vec3(0.5, 0.36, 0.22) * (q.y > bx.y - 0.01 ? 1.0 : 0.7);   // 脚と天板
              c = col; t = n0; p = q; } } }
        // テレビ（机の部屋）: 奥の壁の画面が明滅して、部屋を青白く照らす
        if (kind >= 0.7) { vec3 tvc = vec3(bmin.x + 0.6, FY + 1.05, -D + 0.02); float ttv = (tvc.z - ro.z) / rd.z; vec3 q = ro + rd * ttv;
          float fl = 0.55 + 0.45 * sin(uTime * 7.0 + seed * 90.0) * sin(uTime * 2.3 + seed * 30.0);
          if (abs(q.x - tvc.x) < 0.42 && abs(q.y - tvc.y) < 0.25 && ttv < t + 0.05) { c = mix(vec3(0.25, 0.45, 1.0), vec3(1.0, 0.85, 0.7), 0.5 + 0.5 * sin(uTime * 1.3 + q.x * 9.0)) * fl * 2.2; t = ttv; p = q; tvGlow = -1.0; }
          else tvGlow = fl * vRoom.y; }
        // 人影（点いた部屋の一部）: 奥をゆっくり横切る
        if (vRoom.y > 0.5 && hash(seed * 77.0) > 0.6) { float px = sin(uTime * 0.25 + seed * 50.0) * 0.9, tp = (-D * 0.62 - ro.z) / rd.z; vec3 q = ro + rd * tp;
          float body = step(abs(q.x - px), 0.19) * step(FY, q.y) * step(q.y, FY + 1.42) + step(length(q.xy - vec2(px, FY + 1.58)), 0.13);
          if (body > 0.0 && tp < t) { c = vec3(0.08, 0.07, 0.09); t = tp; p = q; } }
        // 照明: 点いた部屋は天井の灯りから、消えた部屋は窓からの外光が奥へ減る
        float lit = vRoom.y;
        vec3 lamp = vec3(0.0, CY - 0.05, -D * 0.5);
        float ld = length(p - lamp);
        vec3 light = mix(vec3(0.0), uWarm * (1.35 / (0.6 + ld * ld * 0.35)), lit);
        light += vec3(0.75, 0.8, 0.9) * uDay * (0.55 / (1.0 + (-p.z) * 0.55));
        if (tvGlow > 0.0) light += vec3(0.25, 0.4, 0.9) * tvGlow * 0.5 / (0.5 + (-p.z + D) * 0.4);
        if (tvGlow < 0.0) light = vec3(1.0);
        // 天井と壁・床と壁の入隅を少し暗く（接する所の陰）
        light *= 0.72 + 0.28 * smoothstep(0.0, 0.35, min(min(p.y - FY, CY - p.y), min(RW * 0.5 - abs(p.x), p.z + D)) + 0.02);
        if (t == ty && rd.y > 0.0 && lit > 0.5) light += uWarm * smoothstep(0.35, 0.0, length(p.xz - lamp.xz)) * 2.5; // 天井の灯り
        c *= light + 0.04;
        // カーテン: 窓のすぐ奥（z=-0.18）の布。左右から閉じる量は部屋ごと。ひだの陰影つき
        float tc = (-0.18 - ro.z) / rd.z; vec3 pc = ro + rd * tc;
        float open = mix(0.15, 0.85, vRoom.z);
        if (uBlind > 0.5) {
          // ブラインド: 上から下ろした横の羽根（下ろす量は部屋ごと）。羽根の間からわずかに奥が見える
          /* 303 回目: 超高層は「同じシャッターの窓の繰り返し」（初見 2 人）→ 部屋の 35% はブラインドを上げきり（上 8% だけ）、色も白・生成り・灰の 3 種に */
          float bOpen = hash(seed * 29.0) < 0.35 ? 0.92 : open;
          if (pc.y > H * 0.5 - H * (1.0 - bOpen) && tc < t) {
            float sv = (H * 0.5 - pc.y) * 14.0, sl = fract(sv), aa = 1.0 - smoothstep(0.25, 0.6, fwidth(sv));   // 羽根 7cm。画面で羽根が細かすぎる所は縞を薄める（遠くで出ていたモアレ）
            float slat = mix(0.78, sl < 0.82 ? 0.82 + 0.18 * smoothstep(0.0, 0.82, sl) : 0.35, aa);
            sl = mix(0.0, sl, aa);
            float bk = hash(seed * 37.0); vec3 bc = mix(bk < 0.4 ? vec3(0.86, 0.87, 0.88) : bk < 0.7 ? vec3(0.84, 0.78, 0.66) : vec3(0.58, 0.6, 0.63), pal(seed * 17.0 + 0.4), 0.12) * slat;
            vec3 lb = vec3(0.6, 0.62, 0.66) * uDay * 1.1 + uWarm * lit * 0.9 + 0.05;
            c = sl < 0.82 ? bc * lb : mix(c, bc * lb, 0.6);
          }
        } else if (abs(pc.x) > W * 0.5 * open && tc < t) {
          float sway = sin(uTime * 1.1 + seed * 30.0 + pc.y * 2.0) * 0.012 * (0.5 - pc.y / H);  // 風でゆれる（すそほど大きい）
          float fold = 0.72 + 0.28 * sin((pc.x + sway) * 45.0 + seed * 20.0);
          vec3 cc = mix(pal(seed * 31.0 + 0.1), vec3(0.95, 0.93, 0.88), 0.45) * fold;
          c = cc * (vec3(0.6, 0.62, 0.66) * uDay * 1.1 + uWarm * lit * 0.9 + 0.05);
        }
        // 窓ガラスの奥の暗さ（窓の縁ほど少し暗い）
        c *= 1.0 - 0.3 * smoothstep(0.33, 0.5, max(abs(vLocal.x) / W, abs(vLocal.y) / H));
        c *= mix(vec3(1.0), 0.75 + 0.5 * pal(seed * 9.0), 0.25 * lit);   // 部屋ごとの灯りの色味
        float fog = 1.0 - exp(-uFogDensity * uFogDensity * vDist * vDist);
        // 271 回目: 点いた部屋の灯りの真下や西日の差す部屋が 1.5 倍を超え、光のにじみ（閾値 1.15）で窓ごと白く飛んでいた → テレビ以外は 1.1 で頭打ちにする（なめらかに寄せる）
        if (tvGlow >= 0.0) { float mx = max(max(c.r, c.g), c.b); if (mx > 0.9) c *= (0.9 + 0.2 * (1.0 - exp(-(mx - 0.9) * 3.0))) / mx; }
        c *= 1.0 - bodyShadow();
        gl_FragColor = vec4(mix(c, uFogColor, fog), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
