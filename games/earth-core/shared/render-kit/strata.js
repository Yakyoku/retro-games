// Precipitated calcite builds up at spill lips. Each rim follows a slightly
// different drainage path and fades into the existing stone at both ends.
import * as T from 'three';

function mineralGrain(quest) {
  const size = quest ? 128 : 256;
  const relief = new Float32Array(size * size);
  const rough = new Uint8Array(size * size * 4);
  const normals = new Uint8Array(rough.length);
  let seed = 94829;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const u = x / size * Math.PI * 2, v = y / size * Math.PI * 2;
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const grains = seed / 4294967296;
      const ripple = Math.sin(11 * v + 4 * Math.sin(2 * u + Math.cos(v)) + 2 * Math.sin(4 * u - v));
      const seam = Math.max(0, ripple - .48);
      relief[i] = .24 * grains + .35 * seam + .10 * Math.sin(19 * v + Math.sin(6 * u));
      const r = Math.round(93 + 70 * grains + 40 * seam);
      rough.set([r,r,r,255], i*4);
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = relief[y*size + (x+1)%size] - relief[y*size + (x+size-1)%size];
      const dy = relief[((y+1)%size)*size + x] - relief[((y+size-1)%size)*size + x];
      const inv = 1 / Math.hypot(dx,dy,1);
      normals.set([128-126*dx*inv,128-126*dy*inv,128+126*inv,255],4*(y*size+x));
    }
  }
  return [normals,rough].map(data => {
    const tex = new T.DataTexture(data,size,size);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = T.LinearMipmapLinearFilter;
    tex.magFilter = T.LinearFilter;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  });
}

export function makeStrata(quest = false) {
  const group = new T.Group();
  const positions = [], uvs = [], colors = [], indices = [];
  const segments = quest ? 50 : 142;
  // Profile from submerged tread to bright crest, recessed underlip and foot.
  const section = [[0,.76],[.30,.77],[.62,.79],[.83,.87],[.93,1],[.985,.94],[1,.69],[1.01,.28],[1,0]];
  const steps = 6, columns = steps * (section.length-1) + 1;
  const ivory = new T.Color(0xe1c793), ochre = new T.Color(0x927657), damp = new T.Color(0x72644c), color = new T.Color();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const z = -13.2 + t*21.4;
    const patch = Math.pow(Math.max(0,Math.sin(t*Math.PI)),.58);
    for (let j = 0; j < columns; j++) {
      const tier = Math.min(steps-1, Math.floor(j/(section.length-1)));
      const [f,h] = section[j-tier*(section.length-1)];
      const v = (tier+f)/steps;
      const nearPool = Math.exp(-((z - 3.3)**2) / 9);
      const side = -4.62 + .74*Math.sin(z*.41) + .43*Math.cos(z*.17) + .52*nearPool;
      const runnel = .35*Math.sin(z*.95+v*2.8)+.16*Math.sin(z*2.6-v*2.2)
                   +.10*Math.sin(z*4.8+v*3.7);
      const scallop = .22*Math.cos(z*1.25 + Math.sin(z*.83) + v*4);
      const x = side + patch*(.3 + v*(3.58 + .65*Math.cos(z*.37) + nearPool*.42) + runnel + scallop);
      const stepHeight = .25+.034*Math.sin(z*.52)+.039*nearPool;
      const ripple = .018*Math.sin(z*4.7+v*5) + .009*Math.sin(z*13+v*5);
      const elevation = (steps-tier-1+h)*stepHeight + .05*Math.cos(z*.29) + ripple;
      const y = -2.19 + patch*elevation;
      positions.push(x,y,z);
      uvs.push(z*.62,(x*.75-y*.55));
      const calcite = T.MathUtils.clamp(.22+.63*h**4+.24*Math.sin(z*.56+v*2.2)+.1*Math.cos(z*3.8+v*16),0,1);
      const deposit = .78+.22*Math.sin(z*2.9+v*13+1.9*Math.sin(z*1.33-v*8));
      color.copy(ochre).lerp(ivory,calcite).lerp(damp,.52*(1-h)).multiplyScalar(deposit);
      colors.push(color.r,color.g,color.b);
      if (i && j) {
        const a = (i-1)*columns+j-1, b = a+columns;
        indices.push(a,b,b+1,a,b+1,a+1);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const [normalMap,roughnessMap] = mineralGrain(quest);
  const material = new T.MeshPhysicalMaterial({
    vertexColors:true, normalMap, normalScale:new T.Vector2(.68,.68), roughnessMap,
    roughness:.95, metalness:0, ior:1.49, clearcoat:.29, clearcoatRoughness:.18
  });
  const terrace = new T.Mesh(geometry,material);
  terrace.name = 'Calcite rimstone bank';
  terrace.castShadow = terrace.receiveShadow = true;
  group.add(terrace);
  return group;
}
