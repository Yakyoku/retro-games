import * as T from 'three';
import {Reflector} from '../../vendor/addons/objects/Reflector.js';

// A shallow mineral spring. Grazing views reflect the photographed walls;
// looking down reveals a gravel bed, tinted by the path through the water.
export function spring(bed){
 const shader={
  name:'UndergroundSpring',
  uniforms:{...Reflector.ReflectorShader.uniforms,uTime:{value:0},bed:{value:bed}},
  vertexShader:`uniform mat4 textureMatrix;varying vec4 reflected;varying vec3 surface;
  void main(){surface=(modelMatrix*vec4(position,1.)).xyz;reflected=textureMatrix*vec4(position,1.);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec4 reflected;varying vec3 surface;uniform float uTime;uniform sampler2D tDiffuse,bed;
  void main(){
    vec2 p=surface.xz;float t=uTime*.68;
    vec2 slope=vec2(.58*sin(p.x*3.3+p.y*2.1-t)+.35*cos(p.y*12.4+p.x*5.6+t*1.4),
      .58*cos(p.y*3.8+p.x*.83+t*.6)+.31*sin(p.x*7.3-p.y*8.2-t*.96));
    vec3 V=normalize(cameraPosition-surface),N=normalize(vec3(slope.x*.022,1.,slope.y*.026));
    float facing=clamp(dot(N,V),0.,1.),fresnel=.035+.965*pow(1.-facing,4.);
    vec2 uv=clamp(reflected.xy/reflected.w+slope*(.0016+.0024*facing),.002,.998);
    vec3 mirror=texture2D(tDiffuse,uv).rgb;
    vec3 gravel=texture2D(bed,(p+slope*.038)*.37).rgb;
    vec3 depth=mix(vec3(.025,.065,.059),gravel*vec3(.53,.67,.60),.24+.56*facing);
    vec3 col=mix(depth,mirror*.90,clamp(fresnel+.16,.0,.94));
    gl_FragColor=vec4(col,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`
 };
 const m=new Reflector(new T.PlaneGeometry(20,58),{clipBias:.002,textureWidth:384,textureHeight:256,multisample:0,shader});
 m.material.uniforms.bed.value=bed;m.rotation.x=-Math.PI/2;m.position.set(0,-2.11,-13);
 const draw=m.onBeforeRender.bind(m);let last=-Infinity;
 const lastEye=new T.Vector3(),lastQuat=new T.Quaternion();
 m.onBeforeRender=(r,s,c)=>{const t=m.material.uniforms.uTime.value;
  if(Math.abs(t-last)>.085||lastEye.distanceToSquared(c.position)>.0003||lastQuat.angleTo(c.quaternion)>.015){
   last=t;lastEye.copy(c.position);lastQuat.copy(c.quaternion);draw(r,s,c);
  }
 };
 return m;
}
