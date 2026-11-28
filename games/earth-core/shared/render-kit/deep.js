import * as T from 'three';

// Pressure folds are modeled as a continuous many-layered solid. The edge of a
// single band can be followed up one limb, around the hinge and down the other.
export function pressureFolds(quest,texture,normal){
 const verts=[],uv=[],col=[],index=[];const across=quest?72:125;
 for(const side of [-1,1])for(let layer=0;layer<13;layer++){
  const start=verts.length/3;
  for(let i=0;i<=across;i++)for(let j=0;j<4;j++){
   const z=10-i/across*44,ph=z*.42+side*.6;
   const bend=Math.sin(ph)+.24*Math.sin(ph*2+.6);
   const toe=Math.cos(ph*.56);
   const y=-2.59+layer*.235+bend*(1.04+.027*layer)+.13*Math.cos(z*1.8+layer*.13);
   const base=4.5+.61*Math.cos(z*.61)+.11*layer+.29*toe;
   verts.push(side*(base+[1.3,.12,0,1.22][j]),y+[.04,0,.20,.23][j],z);
   uv.push(z*.38+j*.07,layer*.26+j*.05);
   const tone=.47+.28*Math.sin(layer*4.17+.6)+.09*Math.sin(z*.71);
   const v=[.54,1,.91,.62][j];col.push((.34+tone*.56)*v,(.14+tone*.39)*v,(.12+tone*.27)*v);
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
 for(let k=0;k<6;k++){
  const h=.58+.43*Math.sin(k*1.46+.64)**2,offset=k*.115-.32;
  const outline=[[-.18,-.31],[.14,-.37],[.23,.24],[.13,.34],[-.22,.24]];
  const low=outline.map(([x,z])=>[x+offset,-.04,z+k*.035]),
   top=outline.map(([x,z])=>[x*.85+offset+.16,h+z*.28+x*.32,z*.92+k*.035]);
  function tri(a,b,c,shade){for(const v of [a,b,c]){p.push(...v);uv.push(v[0]*2.6+v[2],v[1]*2.3+v[2]);color.push(shade,shade*.95,shade*.84);}}
  for(let j=0;j<5;j++){const n=(j+1)%5,t=.7+.27*Math.cos(k*2.9+j*3.4);
   tri(low[j],top[j],low[n],t);tri(low[n],top[j],top[n],t);}
  for(let j=1;j<4;j++)tri(top[0],top[j+1],top[j],.86+.09*Math.sin(k));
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
