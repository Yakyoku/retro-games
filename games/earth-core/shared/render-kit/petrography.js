import * as T from 'three';

// Keep the photographed relief. Add mineral species and bedding in object space
// so a freshly broken face and the surrounding unbroken rock agree at an edge.
export function petrography(material, layer, specimen=false){
 const uniform={value:layer};
 material.onBeforeCompile=program=>{
  program.uniforms.rockLayer=uniform;program.uniforms.specimenGrade={value:specimen?1:0};
  program.vertexShader='varying vec3 grainPoint;varying float fractureFace;\n'+program.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
   grainPoint=mat3(modelMatrix)*position;fractureFace=smoothstep(.45,.88,abs(normal.z));
   #ifdef USE_INSTANCING
    grainPoint=mat3(modelMatrix)*mat3(instanceMatrix)*position+fract(instanceMatrix[3].xyz*.871)*8.;
   #endif
  `);
  program.fragmentShader=`
   varying vec3 grainPoint;varying float fractureFace;
   uniform float rockLayer, specimenGrade;
   float strataHash(vec2 p){vec3 a=fract(p.xyx*vec3(.1031,.11369,.13787));a+=dot(a,a.yzx+19.19);return fract((a.x+a.y)*a.z);}
   float fabric(vec2 p){
    vec2 cell=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(strataHash(cell),strataHash(cell+vec2(1.,0.)),f.x),mix(strataHash(cell+vec2(0.,1.)),strataHash(cell+1.),f.x),f.y);
   }
  `+program.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
   vec3 op=grainPoint;
   vec2 section=vec2(op.x+.49*op.z,op.y+.31*op.z);
   float warp=fabric(section*2.65)+.24*fabric(section*8.14);
   float grains=.48*fabric(op.xy*79.+warp*2.3)+.29*fabric(op.zy*67.-warp*3.9)+.23*fabric(op.xz*93.+1.2);
   float coarse=.53*fabric(op.xy*26.+warp*2.)+.31*fabric(op.yz*19.-warp*2.)+.16*fabric(op.zx*33.);
   float fidelity=1.-smoothstep(.012,.075,length(fwidth(section)));
   if(rockLayer<.5){
    float bed=section.y*8.1+.43*section.x+.41*sin(section.x*2.1)+warp*.54;
    float marl=smoothstep(.48,.95,sin(bed*3.14159+.34*sin(bed*1.43)));
    vec3 sediment=mix(vec3(.64,.50,.41),vec3(1.16,1.05,.91),marl);
    float sand=smoothstep(.59,.87,grains)*fidelity;
    diffuseColor.rgb=diffuseColor.rgb*sediment*(.78+.39*coarse)+vec3(.058,.047,.036)*sand;
   }else if(rockLayer<1.5){
    vec3 mineral=mix(vec3(.17,.13,.12),vec3(.44,.285,.216),smoothstep(.24,.6,coarse));
    mineral=mix(mineral,vec3(.56,.54,.49),smoothstep(.48,.66,grains));
    mineral=mix(mineral,vec3(.055,.05,.051),1.-smoothstep(.29,.40,grains+.20*(coarse-.5)));
    diffuseColor.rgb=mix(diffuseColor.rgb,mineral*(.65+.52*warp),.35*fidelity+.16*specimenGrade+.06);
   }else if(rockLayer<2.5){
    vec3 peridotite=mix(vec3(.060,.068,.049),vec3(.19,.235,.114),smoothstep(.24,.66,coarse+.19*(grains-.5)));
    diffuseColor.rgb=mix(diffuseColor.rgb,peridotite*(.73+.46*grains),.32*fidelity+.13*specimenGrade+.11);
   }else if(rockLayer<3.5){
    float folded=section.y*6.5+.82*sin(section.x*2.65+1.4*sin(section.x*1.5))+.72*section.x+.35*warp;
    float seam=pow(.5+.5*cos(folded*4.7),11.);
    float lens=smoothstep(.09,.87,sin(folded*2.36+.83*sin(folded*1.2)));
    vec3 band=mix(vec3(.070,.062,.073),vec3(.26,.16,.13),lens);
    band=mix(band,vec3(.52,.37,.25),seam*.69);
    if(specimenGrade>.5){
     // Two oblique shear planes truncate the pale lenses. Pinching the dark
     // mineral films into discontinuous streaks avoids repeated full-width bands.
     float slip=section.x*.79-section.y+.37*warp-.14;
     float offset=.52*smoothstep(-.017,.016,slip)-.31*smoothstep(-.03,.02,slip-.55);
     float bed=folded+offset+.27*fabric(section*4.9)+.12*fabric(section*9.8);
     float persistence=smoothstep(.23,.71,fabric(vec2(section.x*3.2+bed*.23,bed*.73)));
     float darkLens=smoothstep(.14,.87,sin(bed*3.42+sin(bed*1.72)))*persistence;
     float darkFilm=pow(.5+.5*cos(bed*6.9+.45*sin(bed*1.7)),13.)*
                  smoothstep(.35,.68,fabric(section*5.4+bed*.36));
     float mineral=smoothstep(.34,.64,coarse+.32*(grains-.5));
     vec3 fracture=mix(vec3(.255,.202,.172),vec3(.52,.43,.345),mineral);
     fracture=mix(fracture,vec3(.145,.126,.132),darkLens*.76+darkFilm*.19);
     float seamLip=exp(-abs(slip)*104.)*(.31+.69*grains);
     fracture=mix(fracture,vec3(.61,.52,.40),seamLip*.69);
     diffuseColor.rgb=mix(diffuseColor.rgb,fracture*(.64+.60*grains),.75)*mix(.37,1.,fractureFace);
    }else diffuseColor.rgb=mix(diffuseColor.rgb,band*(.64+.54*grains),.23);
   }else if(rockLayer>4.5){
    float striation=section.x*37.+section.y*5.+warp*.60;
    float cut=smoothstep(.84,.99,cos(striation*2.1))*fidelity;
    diffuseColor.rgb*=vec3(.78,.80,.84)*(.8+.32*coarse+.28*cut);
   }
  `);
 };
 material.customProgramCacheKey=()=> 'earth-petrography-v1';
 return uniform;
}

// A chipped lens with a tilted fracture plane facing the sample camera.
export function pressureSpecimen(){
 const contour=[[-.90,-.24],[-.82,.20],[-.55,.42],[-.44,.40],[-.37,.53],[.06,.6],
  [.52,.46],[.58,.33],[.72,.30],[.88,.15],[.74,-.30],[.56,-.35],[.54,-.30],[.37,-.46],
  [.15,-.50],[-.34,-.51],[-.62,-.36]];
 contour.sort((a,b)=>Math.atan2(b[1],b[0])-Math.atan2(a[1],a[0]));
 const pts=[],uv=[];
 const rings=[[-.55,.64],[-.32,.98],[.08,1.],[.31,.91]].map(([z,r],i)=>
  contour.map(([x,y],j)=>new T.Vector3(x*r+(3-i)*.035,y*r+.035*Math.sin(j*2.6+i),
   z+.12*x+.065*y+.028*Math.sin(j*3.28+i))));
 function face(a,b,c){for(const v of [a,b,c]){pts.push(...v);uv.push(v.x+.24*v.z,v.y+.22*v.z);}}
 const count=contour.length;
 for(let i=0;i<3;i++)for(let j=0;j<count;j++){
  const k=(j+1)%count;
  face(rings[i][j],rings[i][k],rings[i+1][j]);face(rings[i+1][j],rings[i][k],rings[i+1][k]);
 }
 for(let j=1;j<count-1;j++)face(rings[0][0],rings[0][j],rings[0][j+1]);
 // A fracture face cuts through interlocking grains. Their different
 // fracture heights catch the lamp independently within the same specimen.
 const fracture=[rings[3]];
 for(let i=1;i<=5;i++){
  const scale=1-i/6;
  fracture.push(rings[3].map((edge,j)=>{
   const r=scale+.013*Math.sin(j*1.21+i*2.5);
   const x=edge.x*r,y=edge.y*r;
   const slip=.79*x-y+.06;
   const relief=.022*Math.sin(x*13.4+y*7.2)+.018*Math.cos(y*22.-x*4.8)+.014*Math.sin(j*3.8+i*23.);
   const z=.31+.12*x+.065*y+relief+.028*Math.tanh(slip*24.);
   return new T.Vector3(x,y,z);
  }));
 }
 const frontStart=pts.length/3;
 for(let i=0;i<fracture.length-1;i++)for(let j=0;j<count;j++){
  const k=(j+1)%count;
  face(fracture[i][j],fracture[i+1][j],fracture[i][k]);
  face(fracture[i][k],fracture[i+1][j],fracture[i+1][k]);
 }
 const inner=fracture[fracture.length-1],middle=new T.Vector3(0,0,.33);
 for(let j=0;j<count;j++)face(inner[j],middle,inner[(j+1)%count]);
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(pts,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 g.computeVertexNormals();
 // Weld normals only on the continuous fracture surface. Weight by actual
 // triangle area so a sliver at the edge cannot dominate its neighbors.
 const pos=g.attributes.position,norm=g.attributes.normal,sums=new Map(),keys=[];
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
 for(let i=frontStart;i<pos.count;i+=3){
  a.fromBufferAttribute(pos,i);b.fromBufferAttribute(pos,i+1);c.fromBufferAttribute(pos,i+2);
  b.sub(a).cross(c.sub(a));if(b.z<0)b.negate();
  for(let j=i;j<i+3;j++){
   const key=[pos.getX(j),pos.getY(j),pos.getZ(j)].join(',');keys.push(key);
   if(!sums.has(key))sums.set(key,new T.Vector3());
   sums.get(key).add(b);
  }
 }
 for(const n of sums.values())n.normalize();
 for(let j=frontStart;j<pos.count;j++){const n=sums.get(keys[j-frontStart]);norm.setXYZ(j,n.x,n.y,n.z);}
 return g;
}
