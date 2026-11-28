import * as T from 'three';
import {edgeDepths,modelRadius,probePosition} from './math.js';

const rockColors = ['#b19473','#8d8073','#878153','#953e32','#f29b44','#ffe6a5'];
const shades = rockColors.map(x=>new T.Color(x));

// Each exposed meridian is a half-disc: its vertical diameter is the polar axis.
function halfRing(inner, outer, phi) {
  const positions=[], indices=[];
  for(let i=0;i<=96;i++){
    const theta=i*Math.PI/96;
    for (const r of [inner,outer]) positions.push(-Math.cos(phi)*Math.sin(theta)*r,Math.cos(theta)*r,Math.sin(phi)*Math.sin(theta)*r);
    const j=i*2;
    if(i) indices.push(j-2,j-1,j,j,j-1,j+1);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function makeModel() {
  const globe=new T.Group();
  const surface=new T.TextureLoader().load(new URL('../../assets/xr/surface.webp', import.meta.url).href);
  surface.colorSpace=T.SRGBColorSpace;
  // SphereGeometry normalizes U to the swept segment. Restore the omitted quarter.
  const skin=new T.SphereGeometry(.5,96,64,.75*Math.PI,1.5*Math.PI);
  const uv=skin.getAttribute('uv');
  for(let i=0;i<uv.count;i++) uv.setX(i, .75*uv.getX(i) + .08);
  globe.add(new T.Mesh(skin,new T.MeshStandardMaterial({map:surface,roughness:.67,metalness:.13})));
  const time={value:0};
  for(let z=0;z<6;z++){
    const material=new T.ShaderMaterial({
      side:T.DoubleSide,
      uniforms:{t:time,base:{value:shades[z]},layer:{value:z}},
      vertexShader:'varying vec3 p; void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:`uniform float t;uniform vec3 base;uniform int layer;varying vec3 p;
        float hash(vec2 v){return fract(sin(dot(v,vec2(41.73,289.17)))*14259.83);}
        float noise(vec2 v){vec2 f=fract(v);f=f*f*(3.-2.*f);vec2 i=floor(v);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
        void main(){
          vec2 q=vec2(length(p.xz),p.y);float r=length(q);float a=atan(q.y,q.x);
          float grain=noise(q*850.)*.13+noise(q*143.)*.24;
          float folds=sin(r*130.+3.*sin(a*6.+r*14.)+noise(q*14.)*7.);
          float vein=smoothstep(.90,1.,folds)*.19;
          vec3 c=base*(.69+grain+folds*.14+vein);
          if(layer==4){float u=sin(r*170.-a*18.+sin(a*6.+r*45.+t*.13)*3.);
            c=base*(.67+u*.14+smoothstep(.55,1.,u)*.40+grain*.7);}
          if(layer==5){vec2 d=q*64.;float facets=noise(floor(d)+step(fract(d.x),fract(d.y)));
            c=base*(.72+facets*.39);}
          float light=(p.x>0.?.94:.62)+.14*clamp(p.y+.55,0.,1.);
          gl_FragColor=vec4(c*light,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`.replace(/#include (<[^>]+>)\s+}/g,'#include $1\n}')
    });
    for(const phi of [.75*Math.PI,2.25*Math.PI]) globe.add(new T.Mesh(halfRing(modelRadius(edgeDepths[z+1]),modelRadius(edgeDepths[z]),phi),material));
  }
  const marker=new T.Mesh(new T.OctahedronGeometry(.006),new T.MeshBasicMaterial({color:0xffffff,toneMapped:false}));
  const haloCanvas=document.createElement('canvas');haloCanvas.width=haloCanvas.height=64;
  const ctx=haloCanvas.getContext('2d');const g=ctx.createRadialGradient(32,32,1,32,32,32);
  g.addColorStop(0,'#efffff');g.addColorStop(.2,'#97edec');g.addColorStop(1,'rgba(89,219,212,0)');
  ctx.fillStyle=g;ctx.fillRect(0,0,64,64);
  const halo=new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(haloCanvas),blending:T.AdditiveBlending,transparent:true,depthWrite:false}));
  halo.scale.setScalar(.044); marker.add(halo);globe.add(marker);
  // A brass instrument ring sits below the specimen and provides a stable horizon.
  const plinth=new T.Group(); const base=new T.Mesh(new T.CylinderGeometry(.34,.36,.025,96),new T.MeshStandardMaterial({color:0x263942,metalness:.64,roughness:.42}));
  plinth.add(base);
  const ring=new T.Mesh(new T.TorusGeometry(.33,.0018,6,96),new T.MeshBasicMaterial({color:0xc3a474}));
  ring.rotateX(Math.PI/2);ring.position.y=.014;plinth.add(ring);
  const lines=[];
  for(let i=0;i<120;i++){
    const a=i*Math.PI/60, r=i%10===0?.29:i%5===0?.3:.315;
    lines.push(r*Math.cos(a),.014,r*Math.sin(a),.326*Math.cos(a),.014,.326*Math.sin(a));
  }
  const ticks=new T.BufferGeometry();ticks.setAttribute('position',new T.Float32BufferAttribute(lines,3));
  plinth.add(new T.LineSegments(ticks,new T.LineBasicMaterial({color:0x839899})));
  plinth.position.y=-.55;
  const root=new T.Group();root.add(globe,plinth);
  return {root,globe,update(depth,seconds){probePosition(depth,marker.position);halo.scale.setScalar(.04+.003*Math.sin(seconds*2.6));time.value=seconds;}};
}

export function makeCockpit(){
  const group=new T.Group();
  const matte=new T.MeshStandardMaterial({color:0x384246,metalness:.72,roughness:.42});
  const trim=new T.MeshStandardMaterial({color:0xa8844e,metalness:.72,roughness:.38});
  const windowPoints=[[-.49,-.30],[-.59,-.16],[-.56,.22],[-.37,.36],[.37,.36],[.56,.22],[.59,-.16],[.49,-.30],[-.49,-.30]];
  const curve=new T.CatmullRomCurve3(windowPoints.slice(0,-1).map(([x,y])=>new T.Vector3(x,y,-.62+.13*Math.abs(x))),true,'centripetal',.4);
  group.add(new T.Mesh(new T.TubeGeometry(curve,96,.018,8,true),matte));
  const gasket=new T.Mesh(new T.TubeGeometry(curve,96,.006,6,true),trim);gasket.scale.set(.966,.956,1);group.add(gasket);
  const vignette=new T.Mesh(new T.PlaneGeometry(3,3),new T.ShaderMaterial({
    transparent:true,depthWrite:false,depthTest:false,uniforms:{opacity:{value:0}},
    vertexShader:'varying vec2 v;void main(){v=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec2 v;uniform float opacity;void main(){gl_FragColor=vec4(.012,.018,.025,smoothstep(.23,.65,length(v*vec2(.85,1.)))*opacity);}'
  }));
  vignette.position.z=-.49;vignette.renderOrder=9;group.add(vignette);
  return {group,vignette};
}
