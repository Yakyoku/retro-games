import * as T from 'three';
const V=(x,y,z)=>new T.Vector3(x,y,z);
export function combine(jobs,material){
 let vertices=0;
 const parts=jobs.map(([geo,mat])=>{const g=geo.index?geo.toNonIndexed():geo;g.applyMatrix4(mat);vertices+=g.attributes.position.count;return g});
 const data=new T.BufferGeometry();
 for(const [k,n] of [['position',3],['normal',3],['uv',2]]){
  const arr=new Float32Array(vertices*n);let i=0;
  for(const p of parts){if(p.attributes[k])arr.set(p.attributes[k].array,i);i+=p.attributes.position.count*n}
  data.setAttribute(k,new T.BufferAttribute(arr,n));
 }
 return new T.Mesh(data,material);
}
export function makeCraft(){
 const craft=new T.Group(), drill=new T.Group();
 const amber=new T.MeshPhysicalMaterial({color:0xd99030,metalness:.67,roughness:.34,clearcoat:.18}),
 steel=new T.MeshPhysicalMaterial({color:0x828d89,metalness:.88,roughness:.32}),
 black=new T.MeshPhysicalMaterial({color:0x26312e,metalness:.82,roughness:.4}),
 glass=new T.MeshPhysicalMaterial({color:0x163c44,metalness:.67,roughness:.12,clearcoat:1}),
 lamp=new T.MeshBasicMaterial({color:new T.Color(2.2,1.9,1.2)}), red=new T.MeshStandardMaterial({color:0xff681d,emissive:0xba3205});
 const buckets=new Map();let parent=craft;
 function part(geo,material,x=0,y=0,z=0,rot=[0,0,0],scale=[1,1,1]){
 const mat=new T.Matrix4().compose(V(x,y,z),new T.Quaternion().setFromEuler(new T.Euler(...rot)),V(...scale));
 const key=parent.uuid+material.uuid;
 if(!buckets.has(key)) buckets.set(key,{parent,material,list:[]});
 buckets.get(key).list.push([geo,mat]);
 }
 function lathe(profile,m,x=0,y=0,z=0){part(new T.LatheGeometry(profile.map(([ax,r])=>new T.Vector2(r,ax)),64),m,x,y,z,[0,0,-Math.PI/2]);}
 function ring(x,r,thick,m,y=0,z=0){part(new T.TorusGeometry(r,thick,8,56),m,x,y,z,[0,Math.PI/2,0]);}
 function pipe(points,r,m){
 const curve=new T.CatmullRomCurve3(points.map(v=>V(...v)),false,'centripetal');
 part(new T.TubeGeometry(curve,Math.max(12,points.length*4),r,8),m);
 }
 lathe([[-1.23,.01],[-1.18,.29],[-.93,.51],[-.72,.58],[.25,.58],[.59,.52],[.86,.34],[.91,.18]],amber);
 for(const x of [-.86,-.68,.29,.56])ring(x,x>.5?.525:x<-.8?.53:.583,.023,black);
 for(const z of [-1,1]){
  part(new T.SphereGeometry(.41,40,24),glass,.06,.12,.51*z,[0,0,0],[1.07,.91,.45]);
  for(const r of [.405,.446]){
   part(new T.TorusGeometry(r,.026,8,48),r>.42?black:steel,.06,.12,.55*z,[0,0,0],[1.07,.91,1]);
  }
  for(let i=0;i<12;i++){const a=i*Math.PI/6;part(new T.CylinderGeometry(.027,.027,.036,6),steel,.06+.449*Math.cos(a)*1.07,.12+.449*Math.sin(a)*.91,z*.568,[Math.PI/2,0,0]);}
  for(let i=0;i<3;i++)part(new T.BoxGeometry(.025,.58,.055),black,-.5-i*.09,-.02,z*.555,[0,0,-.08]);
  pipe([[-1.35,-.61,.44*z],[-1.2,-.76,.5*z],[-.89,-.83,.5*z],[.75,-.83,.5*z],[1.03,-.7,.46*z]],.055,steel);
  for(const x of [-.72,.49])pipe([[x,-.34,z*.34],[x-.08,-.7,z*.48],[x-.14,-.81,z*.5]],.055,black);
  lathe([[-.21,.045],[-.2,.117],[.12,.117],[.2,.15],[.22,.15]],black,.52,.34,.36*z);
  part(new T.CircleGeometry(.114,32),lamp,.748,.34,.36*z,[0,Math.PI/2,0]);
  pipe([[-.8,.43,z*.31],[-.65,.65,z*.29],[.28,.63,z*.28],[.44,.43,z*.32]],.032,steel);
 }
 // Radiator fins, pressure hatch, antenna and aft thruster nozzles.
 for(let i=0;i<8;i++)part(new T.BoxGeometry(.048,.12,.43),black,-.84+i*.074,.574,0);
 part(new T.CylinderGeometry(.26,.3,.095,32),steel,.04,.566,0);
 part(new T.CylinderGeometry(.2,.2,.058,32),black,.04,.64,0);
 pipe([[-.6,.56,0],[-.65,.83,0],[-.73,.92,0]],.026,steel);
 part(new T.SphereGeometry(.05,12,8),red,-.73,.92,0);
 for(const z of [-.21,.21]){lathe([[-.26,.12],[-.2,.16],[.13,.15],[.18,.10]],black,-1.1,0,z);ring(-1.35,.115,.025,steel,0,z);}
 lathe([[.79,.31],[.89,.36],[1.06,.35],[1.11,.27]],steel);
 parent=drill;
 lathe([[1.02,.23],[1.19,.31],[1.88,.06],[1.98,.008]],black);
 for(let k=0;k<3;k++){
  const points=[];
  for(let i=0;i<=48;i++){let f=i/48,a=f*Math.PI*2.4+k*2*Math.PI/3,r=.35*(1-f)+.017;points.push([1.08+f*.87,Math.sin(a)*r,Math.cos(a)*r]);}
  pipe(points,.047,steel);
 }
 for(const b of buckets.values())b.parent.add(combine(b.list,b.material));
 craft.add(drill);craft.userData.drill=drill;
 return craft;
}
