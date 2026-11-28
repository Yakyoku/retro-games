import * as T from 'three';
import {combine} from './model.js';
export function random(seed){return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);}
const clamp=(v,l,h)=>Math.max(l,Math.min(v,h));
export const skins=[
 [0xe7be90,0x536563,0x90705b,0x42666a,0x98c1b9],
 [0xcfb8a5,0x463430,0xad7660,0x512c22,0xf38f4a],
 [0xbec695,0x294135,0x899864,0x354d37,0xb5cc7d],
 [0xa45e4b,0x512722,0x7c4032,0x5b2b24,0xff865b],
 [0xe59c66,0x744327,0xda854d,0xad5c2b,0xffcf82],
 [0xd5bb92,0x756653,0xc7ac7e,0x7e7057,0xffe5ac]
];
const loader=new T.TextureLoader();
function map(base,kind){
 const tex=loader.load(new URL('../../assets/geology/'+base+'-'+kind+'.webp',import.meta.url).href);
 tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=4;
 if(kind==='Diffuse')tex.colorSpace=T.SRGBColorSpace;
 return tex;
}
function scan(name){const packed=map(name,'arm');return new T.MeshPhysicalMaterial({
 map:map(name,'Diffuse'),normalMap:map(name,'nor_gl'),normalScale:new T.Vector2(1.35,1.35),
 roughnessMap:packed,aoMap:packed,aoMapIntensity:.95,roughness:.94,metalness:.045,vertexColors:true,side:T.DoubleSide
});}
function ribs(z,a){return .36*Math.sin(z*.69+a*4.7)+.17*Math.sin(z*1.87-a*9)+.08*Math.cos(z*4.8+a*8);}
function center(z){return Math.sin(z*.145+1)*1.55+Math.sin(z*.33)*.42;}
function ellipse(z){return 6.75+Math.sin(z*.46)*.85+Math.sin(z*.16+1)*1.2;}
function cave(wall,quest){
 const pos=[],uv=[],colors=[],idx=[];const length=quest?100:160,around=quest?64:112;
 for(let k=0;k<=length;k++){
 const z=14-k/length*58;
 for(let j=0;j<=around;j++){
 const a=j/around*2*Math.PI,si=Math.sin(a),co=Math.cos(a);
 const bed=si*5.6+.32*Math.sin(z*.24+a)+.13*z;
 const stratum=.5+.5*Math.sin(bed*4.1+.7*Math.sin(bed*1.5));
 const edge=.62*stratum**5+.12*Math.cos(bed*11)+ribs(z,a);
 const x=center(z)+co*(ellipse(z)+edge),y=-.45+si*(si<0?1.95:5.5+.65*Math.sin(z*.25))+edge*Math.abs(co)*.46;
 pos.push(x,y,z);uv.push(-z*.245,a*2.3+.045*Math.sin(z*.29));
 const shade=.68+.27*stratum+.05*Math.sin(bed*17);
 colors.push(shade,shade*(.92+stratum*.05),shade*(.85+stratum*.09));
 if(k&&j){const n=k*(around+1)+j;idx.push(n-1,n-around-2,n,n,n-around-2,n-around-1);}
 }}
 let g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(idx);g.computeVertexNormals();
 return new T.Mesh(g,wall);
}
function crystalGeometry(){
 const p=[],n=[],uv=[],rng=random(93);const cnt=6;
 const ring=[-.04,0,.76,.99].map((y,i)=>Array.from({length:cnt},(_,j)=>{const a=j/cnt*Math.PI*2;return new T.Vector3(Math.cos(a)*[.46,.52,.39,.07][i]+i*.045,y+.055*rng(),Math.sin(a)*[.46,.52,.39,.07][i]);}));
 const add=(a,b,c)=>{const norm=b.clone().sub(a).cross(c.clone().sub(a)).normalize();for(const v of [a,b,c]){p.push(...v);n.push(...norm);uv.push(v.x+.5,v.y);}};
 for(let h=0;h<3;h++)for(let j=0;j<cnt;j++){const e=(j+1)%cnt;add(ring[h][j],ring[h+1][j],ring[h][e]);add(ring[h][e],ring[h+1][j],ring[h+1][e]);}
 const g=new T.BufferGeometry();for(const [a,arr,l] of [['position',p,3],['normal',n,3],['uv',uv,2]])g.setAttribute(a,new T.Float32BufferAttribute(arr,l));return g;
}
function shell(){
 const pts=[],ids=[],uv=[],color=[];let steps=220,sides=26;
 for(let i=0;i<=steps;i++)for(let j=0;j<=sides;j++){
  const f=i/steps,t=f*13.8,r=.09*Math.exp(f*2.05),b=j/sides*Math.PI*2,rad=r*(1+(.28+.025*Math.cos(t*23))*Math.cos(b));
  pts.push(Math.cos(t)*rad,Math.sin(t)*rad,r*Math.sin(b)*.47);uv.push(f*2,j/sides);
  const s=.66+.28*Math.pow(.5+.5*Math.sin(t*23),2);color.push(s,s*.92,s*.78);
  if(i&&j){const k=i*(sides+1)+j;ids.push(k-1,k-sides-2,k,k,k-sides-2,k-sides-1);}
 }
 const g=new T.BufferGeometry();g.setIndex(ids);for(const [a,arr,l] of [['position',pts,3],['uv',uv,2],['color',color,3]])g.setAttribute(a,new T.Float32BufferAttribute(arr,l));g.computeVertexNormals(); return g;
}
function water(quest){
 const uniforms={uTime:{value:0},liquid:{value:0},warm:{value:new T.Color(0xc78c36)},cold:{value:new T.Color(0x325555)}};
 const geo=new T.PlaneGeometry(22,60,quest?48:100,quest?80:125);geo.rotateX(-Math.PI/2);
 const mat=new T.ShaderMaterial({uniforms,vertexShader:`
 varying vec3 vP;uniform float uTime,liquid;
 void main(){vec3 p=position;float d=length(p.xz-vec2(1.,0.));
 p.y+=liquid*(.17*sin(d*1.9-uTime*.75+atan(p.z,p.x)*2.)+.06*sin(p.z*2.4+p.x*.72+uTime*.36));
 vP=p;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
 fragmentShader:`varying vec3 vP;uniform float uTime,liquid;uniform vec3 cold,warm;
 float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.545);}
 float noise(vec2 x){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
 void main(){vec2 p=vP.xz;float t=uTime*.28;float d=length(p-vec2(1.,0.));float a=atan(p.y,p.x);
 float w=noise(vec2(p.x*1.3+t,p.y*5.2))+.45*noise(vec2(p.x*4.,p.y*13.+t));
 float ripple=.5+.5*sin((d*2.8+2.*a+w*.65-t)*3.);
 float reflection=smoothstep(.59,1.12,w)*(.35+.65*pow(ripple,4.));
 vec3 col=mix(vec3(.015,.067,.061),vec3(.08,.21,.195),reflection)+vec3(.48,.49,.35)*pow(reflection,4.);
 if(liquid>.01){float bands=.5+.5*sin(d*2.+a*2.-t+w*.38);float flowing=noise(vec2(d*1.8+sin(a*4.-t),a*6.+t*.3));col=mix(vec3(.22,.062,.023),vec3(1.14,.53,.16),.25+.75*flowing)+vec3(2.5,1.15,.4)*pow(bands,6.)*(.45+.55*flowing)+vec3(3.8,2.7,1.6)*pow(ripple,20.)*(.22+reflection);}
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`});
 const m=new T.Mesh(geo,mat);m.position.set(0,-2.06,-13);return m;
}
export function makeWorld(quest){
 const group=new T.Group(),rng=random(193);const wall=scan('rock_face'),boulder=scan('rock_boulder_cracked'),floor=scan('rock_ground_02');
 boulder.vertexColors=false;floor.vertexColors=false;
 const tunnel=cave(wall,quest);group.add(tunnel);
 const s=new T.Object3D(), geo=new T.IcosahedronGeometry(1,quest?2:3);
 const pp=geo.attributes.position;
 for(let i=0;i<pp.count;i++){const x=pp.getX(i),y=pp.getY(i),z=pp.getZ(i),h=1+.12*Math.sin(x*8+z*3)*Math.cos(y*7)+.08*Math.sin(z*8+y*3);pp.setXYZ(i,x*h,y*h,z*h);}
 geo.computeVertexNormals();
 const original={map:boulder.map,normal:boulder.normalMap,wall:wall.map,wallN:wall.normalMap};
 for(const tex of [boulder.map,boulder.normalMap,boulder.roughnessMap])tex.repeat.set(2.5,2.3);
 const minerals=[0,1,2].map(i=>['','-normal'].map((suffix,j)=>{const tex=loader.load(new URL('../../assets/geology/mineral-'+i+suffix+'.webp',import.meta.url).href);tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.set(2.3,2.3);tex.anisotropy=4;if(!j)tex.colorSpace=T.SRGBColorSpace;return tex;}));
 const rocks=new T.InstancedMesh(geo,boulder,quest?154:260);
 for(let i=0;i<rocks.count;i++){
 const z=10-rng()*49,side=rng()<.5?-1:1,near=i%3===0,size=near?.2+rng()*.76:.70+rng()*1.5;
 s.position.set(center(z)+side*(near?2.3+rng()*3.9:ellipse(z)*(.74+rng()*.29)),-2.15+(near?0:rng()*1.5),z);
 s.rotation.set(rng()*.6,rng()*5,.18+rng()*.5);s.scale.set(size*(1.25+rng()),size*(.28+rng()*.34),size*(.69+rng()*.75));s.updateMatrix();rocks.setMatrixAt(i,s.matrix);
 rocks.setColorAt(i,new T.Color().setScalar(.72+rng()*.36));
 }
 group.add(rocks);
 const shelf=new T.InstancedMesh(geo,floor,quest?64:108);
 for(let i=0;i<shelf.count;i++){let z=11-rng()*52;s.position.set((rng()-.5)*12,-2.52,z);s.rotation.set(rng()*.19,rng()*6,rng()*.21);s.scale.set(.4+rng()*2.5,.16+rng()*.62,.5+rng()*2.2);s.updateMatrix();shelf.setMatrixAt(i,s.matrix);}
 group.add(shelf);
 const calcite=new T.MeshPhysicalMaterial({color:0xd3ad82,roughness:.5,metalness:.09,map:wall.map,normalMap:wall.normalMap,clearcoat:.14});
 const crystalMat=new T.MeshPhysicalMaterial({color:0xe9d6ac,metalness:.42,roughness:.24,clearcoat:.64,side:T.DoubleSide});
 const crystals=new T.InstancedMesh(crystalGeometry(),crystalMat,quest?96:160);
 for(let i=0;i<crystals.count;i++){
 let z=6-rng()*40,side=i%2?1:-1,span=.35+rng();
 s.position.set(center(z)+side*(3.2+rng()*3),-1.89+rng()*.4,z);s.scale.set(span*.56,span*(1.2+rng()*1.6),span*.71);
 s.rotation.set((rng()-.5)*.74,rng()*6,(rng()-.5)*.9);s.updateMatrix();crystals.setMatrixAt(i,s.matrix);
 crystals.setColorAt(i,new T.Color().setScalar(.6+rng()*.5));}
 group.add(crystals);
 const columns=new T.InstancedMesh(crystalGeometry(),crystalMat,quest?100:180);
 for(let i=0;i<columns.count;i++){const z=8-rng()*36,side=i%2?1:-1,h=1.1+rng()**2*5.4;s.position.set(center(z)+side*(3.4+rng()*2.7),-2.13,z);s.rotation.set((rng()-.5)*.86,rng()*6,side*(.27+rng()*.78));s.scale.set(.36+rng()*1.6,h,.25+rng()*.95);s.updateMatrix();columns.setMatrixAt(i,s.matrix);columns.setColorAt(i,new T.Color().setRGB(.71+rng()*.27,.65+rng()*.22,.53+rng()*.18));}
 group.add(columns);
 const form=[];for(let i=0;i<18;i++){let f=i/17;form.push(new T.Vector2(.008+.37*f**2.15+.025*f*Math.sin(i*.67),f));}
 const stal=new T.InstancedMesh(new T.LatheGeometry(form,10),calcite,quest?60:94);
 for(let i=0;i<stal.count;i++){const z=8-rng()*45,x=(rng()-.5)*10,ceil=4.9*Math.sqrt(clamp(1-(x/ellipse(z))**2,0,1))-.35,len=.43+rng()**2*2.9;
 s.position.set(center(z)+x,ceil-len,z);s.rotation.set((rng()-.5)*.21,rng()*6,(rng()-.5)*.15);s.scale.set(len*(.54+rng()*.6),len,len*(.4+rng()*.71));s.updateMatrix();stal.setMatrixAt(i,s.matrix);}
 group.add(stal);
 const fossil=new T.Mesh(shell(),new T.MeshPhysicalMaterial({color:0xf1cd92,roughness:.51,metalness:.15,vertexColors:true,side:T.DoubleSide}));
 fossil.position.set(2.63,-.42,-2.9);fossil.rotation.set(-.18,-.46,-.58);fossil.scale.setScalar(.92);group.add(fossil);
 const sampleRock=new T.Mesh(geo,boulder);sampleRock.scale.set(1.28,1.17,.87);sampleRock.position.set(2.87,-.94,-3.67);group.add(sampleRock);
 const sample=new T.Mesh(crystalGeometry(),crystalMat);sample.position.set(2.53,-.62,-3.21);sample.scale.set(.92,1.15,.8);sample.rotation.z=-.25;group.add(sample);
 const fluid=water(quest);group.add(fluid); for(const m of [rocks,shelf,stal,columns,crystals,sampleRock,sample,fossil]){m.castShadow=true;m.receiveShadow=true;}tunnel.receiveShadow=true;
 return {group,fluid,fossil,sample,layers:{cliff:tunnel,boulder:rocks,floor:shelf,fossil,stal,prism:crystals,column:columns,water:fluid,sample},zone(i){
 const p=skins[i],material=i>=1&&i<=3?minerals[i-1]:null;
 wall.map=material?.[0]||original.wall;wall.normalMap=material?.[1]||original.wallN;boulder.map=material?.[0]||original.map;boulder.normalMap=material?.[1]||original.normal;
 wall.color.setHex(material?0xb2aba1:p[0]);boulder.color.setHex(material?0xafa799:i===0?0x968677:p[0]);floor.color.setHex(p[0]);crystalMat.color.setHex(p[4]);
 const iron=i>=4;wall.metalness=iron?.8:.06;wall.roughness=iron?.43:.93;
 wall.emissive.setHex(p[3]);wall.emissiveIntensity=iron?.27:.025;
 boulder.metalness=iron?.81:.12;boulder.roughness=iron?.34:.86;
 stal.visible=i===0;crystals.visible=i===2;columns.visible=i===5;crystalMat.metalness=i===5?.92:.33;crystalMat.roughness=i===5?.27:.35;rocks.visible=i!==4&&i!==5;shelf.visible=i!==4;tunnel.visible=i!==4;
 fossil.visible=i===0;sample.visible=i!==0&&i!==4;sampleRock.visible=i!==4;
 fluid.visible=i===0||i===1||i===4;fluid.position.y=i===4?-.98:-1.92;
 fluid.material.uniforms.liquid.value=i===4?1:i===1?.8:0; fluid.material.uniforms.cold.value.setHex(p[1]);
 }};
}
