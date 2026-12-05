// 通常画面の 3D 用の軽いブルーム（光のにじみ）。VR では使わない（負荷と酔いやすさのため）
// 色は画面の色のまま（sRGB）で扱う。流れ: 場面を半精度の描画先に描く → 明るい所だけ 1/4 の大きさに抜き出す → 1/4 と 1/8 でぼかす → 元の絵に足して画面へ
import * as THREE from 'three';

const VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const BRIGHT = `uniform sampler2D tSrc; uniform float uTh; varying vec2 vUv;
  void main() { vec3 c = texture2D(tSrc, vUv).rgb; float l = max(c.r, max(c.g, c.b));
    float k = clamp((l - uTh) / max(0.001, 1.0 - uTh), 0.0, 1.0); gl_FragColor = vec4(c * k * k, 1.0); }`;
const BLUR = `uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
  void main() { vec3 s = texture2D(tSrc, vUv).rgb * 0.2270270270;
    s += (texture2D(tSrc, vUv + uDir * 1.3846153846).rgb + texture2D(tSrc, vUv - uDir * 1.3846153846).rgb) * 0.3162162162;
    s += (texture2D(tSrc, vUv + uDir * 3.2307692308).rgb + texture2D(tSrc, vUv - uDir * 3.2307692308).rgb) * 0.0702702703;
    gl_FragColor = vec4(s, 1.0); }`;
const MIX = `uniform sampler2D tScene; uniform sampler2D tB1; uniform sampler2D tB2; uniform float uS; varying vec2 vUv;
  void main() { vec3 c = texture2D(tScene, vUv).rgb + (texture2D(tB1, vUv).rgb * 0.6 + texture2D(tB2, vUv).rgb * 0.9) * uS;
    gl_FragColor = vec4(c, 1.0); }`;

export class Bloom {
  constructor(renderer) {
    this.r = renderer; this.w = 0; this.h = 0;
    this.strength = 0.38; this.threshold = 0.85;
    const opt = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    // 場面の描画先は「画面と同じ色の扱い」にする（three は XR 用の描画先だけ画面と同じ sRGB 出力にするので、その印を借りる）。
    // こうすると、にじみ無しの時と同じ色になり、加算の光も画面と同じに重なる。半精度なので暗部の段差も出ない
    this.scene = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, colorSpace: THREE.SRGBColorSpace });
    this.scene.isXRRenderTarget = true;
    this.a1 = new THREE.WebGLRenderTarget(1, 1, opt); this.b1 = new THREE.WebGLRenderTarget(1, 1, opt);
    this.a2 = new THREE.WebGLRenderTarget(1, 1, opt); this.b2 = new THREE.WebGLRenderTarget(1, 1, opt);
    const mk = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false });
    this.mBright = mk(BRIGHT, { tSrc: { value: null }, uTh: { value: this.threshold } });
    this.mBlur = mk(BLUR, { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } });
    this.mMix = mk(MIX, { tScene: { value: this.scene.texture }, tB1: { value: this.a1.texture }, tB2: { value: this.a2.texture }, uS: { value: this.strength } });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mBright); this.quad.frustumCulled = false;
    this.qs = new THREE.Scene(); this.qs.add(this.quad); this.qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.sz = new THREE.Vector2();
  }
  setSize(w, h) {
    if (w === this.w && h === this.h) return; this.w = w; this.h = h;
    this.scene.setSize(w, h);
    const w1 = Math.max(1, w >> 2), h1 = Math.max(1, h >> 2), w2 = Math.max(1, w >> 3), h2 = Math.max(1, h >> 3);
    this.a1.setSize(w1, h1); this.b1.setSize(w1, h1); this.a2.setSize(w2, h2); this.b2.setSize(w2, h2);
  }
  pass(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.qs, this.qc); }
  blur(src, tmp, w, h) {
    const u = this.mBlur.uniforms; u.tSrc.value = src.texture; u.uDir.value.set(1 / w, 0); this.pass(this.mBlur, tmp);
    u.tSrc.value = tmp.texture; u.uDir.value.set(0, 1 / h); this.pass(this.mBlur, src);
  }
  render(scene, camera) {
    const r = this.r; r.getDrawingBufferSize(this.sz); this.setSize(this.sz.x | 0, this.sz.y | 0);
    const prev = r.getRenderTarget(), xr = r.xr.enabled; r.xr.enabled = false;
    r.setRenderTarget(this.scene); r.render(scene, camera);
    this.mBright.uniforms.uTh.value = this.threshold; this.mBright.uniforms.tSrc.value = this.scene.texture; this.pass(this.mBright, this.a1);
    this.blur(this.a1, this.b1, this.a1.width, this.a1.height);
    this.mBlur.uniforms.tSrc.value = this.a1.texture; this.mBlur.uniforms.uDir.value.set(0.5 / this.a1.width, 0.5 / this.a1.height); this.pass(this.mBlur, this.a2);   // 1/8 へ縮める
    this.blur(this.a2, this.b2, this.a2.width, this.a2.height);
    this.mMix.uniforms.uS.value = this.strength; this.pass(this.mMix, prev);
    r.xr.enabled = xr;
  }
  dispose() { for (const t of [this.scene, this.a1, this.b1, this.a2, this.b2]) t.dispose(); }
}
