import * as T from 'three';

// Pressure folds are modeled as a continuous many-layered solid. The edge of a
// single band can be followed up one limb, around the hinge and down the other.
export function pressureFolds(quest,texture,normal){
 const verts=[],uv=[],col=[],index=[];const across=quest?72:125;
 for(const side of [-1,1])for(let layer=0;layer<13;layer++){
  const start=verts.length/3;
  for(let i=0;i<=across;i++)for(let j=0;j<4;j++){
   const z=10-i/across*44,ph=z*.42+side*.6;
   const bend=Math.sin(ph+.63*Math.sin(ph*.52))+.30*Math.sin(ph*2+.6);
   const toe=Math.cos(ph*.56);
   const y=-2.94+layer*.302+bend*(1.15+.039*layer)+.13*Math.cos(z*1.8+layer*.13);
   const base=3.82+.63*Math.cos(z*.61)+.063*layer+.29*toe+.21*Math.sin(ph*2.+layer*.21);
   verts.push(side*(base+[1.3,.09,-.05,1.22][j]),y+[.04,0,.27,.31][j],z);
   uv.push(z*.38+j*.07,layer*.26+j*.05);
   const tone=.47+.28*Math.sin(layer*4.17+.6)+.09*Math.sin(z*.71);
   const v=[.54,1,.91,.62][j];const pale=layer%5===1;col.push((pale?.91:.30+tone*.48)*v,(pale?.75:.24+tone*.23)*v,(pale?.61:.25+tone*.20)*v);
   if(i&&j){let a=start+4*i+j;index.push(a-1,a-5,a,a,a-5,a-4);}
  }
 }
 const g=new T.BufferGeometry();
 for(const [name,arr,size] of [['position',verts,3],['color',col,3],['uv',uv,2]])g.setAttribute(name,new T.Float32BufferAttribute(arr,size));
 g.setIndex(index);g.computeVertexNormals();const m=new T.Mesh(g,new T.MeshPhysicalMaterial({map:texture,normalMap:normal,normalScale:new T.Vector2(.42,.42),vertexColors:true,side:T.DoubleSide,metalness:.17,roughness:.63,clearcoat:.1}));
 m.receiveShadow=true;return m;
}
// Pressure twinning and stepped cleavage. Several offset lamellae share a bed
// and principal axis while terminating on different oblique planes.
export function cleavage(){
 const p=[],uv=[],color=[];
 // A few broad twins expose flat fractured faces. The lip around a fracture
 // catches a thin moving highlight while its main face retains the iron patina.
 for(let k=0;k<6;k++){
  const h=.56+.48*Math.cos(k*1.72+.39)**2,offset=k*.13-.34,twist=k<3?-.31:.38;
  const outline=[[-.27,-.26],[-.12,-.39],[.20,-.31],[.30,.08],[.18,.31],[-.21,.28],[-.32,.13]];
  const rings=[[0,.94],[.88,1.],[.98,.84],[1.,.81]].map(([t,r])=>outline.map(([x,z])=>{
   const xx=x*Math.cos(twist)-z*Math.sin(twist),zz=x*Math.sin(twist)+z*Math.cos(twist);
   return [xx*r+offset+t*.12,t*h+(t>.5?zz*.45-xx*.16:0.),zz*r+k*.032];}));
  function tri(a,b,c,shade){for(const v of [a,b,c]){p.push(...v);uv.push(v[0]*2.6+v[2],v[1]*2.3+v[2]);color.push(shade,shade*(.90+.07*(k%2)),shade*(.76+.17*(k%2)));}}
  for(let level=0;level<3;level++)for(let j=0;j<outline.length;j++){
   const n=(j+1)%outline.length,t=(level===1?1.09:.68)+.19*Math.cos(k*2.9+j*3.4);
   tri(rings[level][j],rings[level+1][j],rings[level][n],t);tri(rings[level][n],rings[level+1][j],rings[level+1][n],t);}
  for(let j=1;j<outline.length-1;j++)tri(rings[3][0],rings[3][j+1],rings[3][j],.91+.08*Math.cos(k));
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('color',new T.Float32BufferAttribute(color,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals();return g;
}
export function convection(){
 const mat=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,uniforms:{phase:{value:0}},
 vertexShader:`varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`varying vec3 v;uniform float phase;
 float hash(vec2 p){return fract(sin(dot(p,vec2(93.31,172.17)))*22586.17);}
 float N(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
 void main(){vec3 d=normalize(v);vec2 uv=vec2(atan(d.x,-d.z),asin(d.y));float w=N(uv*4.+phase*.009)+.35*N(uv*11.);
 float curl=uv.y*6.+2.8*sin(uv.x*1.3+w*.7)+w*2.4;
 float layer=pow(.5+.5*cos(curl*2.),2.);
 float striae=.5+.5*sin(curl*8.+N(uv*32.)*2.1+phase*.055);
 float rim=exp(-abs(d.y-.04)*5.);
 vec3 deep=mix(vec3(.075,.026,.014),vec3(.58,.18,.05),.25+.75*layer);
 deep+=vec3(.23,.093,.022)*pow(striae,4.)*layer;
 vec3 haze=vec3(.76,.30,.095);
 gl_FragColor=vec4(mix(deep,haze,rim),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`});
 return new T.Mesh(new T.SphereGeometry(56,36,22),mat);
}
