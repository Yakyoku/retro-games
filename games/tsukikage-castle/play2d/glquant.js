// ドット表示の「色の丸め＋4×4 網点」を GPU（WebGL の 1 パス）で行う。
// 従来は毎フレーム getImageData → JS で全画素 → putImageData（画素の読み戻しで重い）。結果は render.js の quantize（CPU）と同じ式。
// 不透明度 254 未満の画素（空の印）は網点を 0.15 に弱める。WebGL が使えない・失敗したら null を返し、呼び出し側は CPU に戻る。
const VS = `attribute vec2 p; varying vec2 uv; void main() { uv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); gl_Position = vec4(p, 0.0, 1.0); }`;
const FS = `precision highp float;
uniform sampler2D tex; uniform vec2 size; varying vec2 uv;
float bayer(float x, float y) {
  // B = [0,8,2,10, 12,4,14,6, 3,11,1,9, 15,7,13,5]（行 y・列 x）
  float i = y * 4.0 + x;
  if (i < 0.5) return 0.0; if (i < 1.5) return 8.0; if (i < 2.5) return 2.0; if (i < 3.5) return 10.0;
  if (i < 4.5) return 12.0; if (i < 5.5) return 4.0; if (i < 6.5) return 14.0; if (i < 7.5) return 6.0;
  if (i < 8.5) return 3.0; if (i < 9.5) return 11.0; if (i < 10.5) return 1.0; if (i < 11.5) return 9.0;
  if (i < 12.5) return 15.0; if (i < 13.5) return 7.0; if (i < 14.5) return 13.0; return 5.0;
}
void main() {
  vec4 c = texture2D(tex, uv);
  float px = floor(uv.x * size.x), py = floor(uv.y * size.y);
  float a = floor(c.a * 255.0 + 0.5);
  float amp = a < 254.0 ? 0.15 : 0.7;
  float d = (bayer(mod(px, 4.0), mod(py, 4.0)) / 16.0 - 0.5) * 25.5 * amp;
  vec3 v = floor(c.rgb * 255.0 + 0.5);
  vec3 q = clamp(floor((v + d) / 255.0 * 10.0 + 0.5), 0.0, 10.0) * 25.5;
  gl_FragColor = vec4(floor(q) / 255.0, 1.0);
}`;
export function createGLQuant() {
  try {
    if (typeof document === 'undefined') return null;
    const cv = document.createElement('canvas');
    const gl = cv.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    if (!gl) return null;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    const uSize = gl.getUniformLocation(prog, 'size');
    let lost = false; cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
    return {
      canvas: cv,
      // src（低解像度の世界のキャンバス）を丸めて、自分のキャンバスに描く。描けたら true
      run(src, w, h) {
        if (lost || gl.isContextLost()) return false;
        if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
        gl.viewport(0, 0, w, h);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
        gl.uniform2f(uSize, w, h);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        return true;
      },
    };
  } catch (e) { console.warn('glquant: CPU に戻す', e && e.message); return null; }
}
