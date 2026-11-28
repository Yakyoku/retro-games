import * as T from 'three';
import {makeOptics} from './optics.js';
import {makeCraft} from './model.js';
import {makeWorld,skins,random} from './geology.js';

const DEPTH_BOUNDS=[0,3,40,660,2890,5150,6371];
function studio(renderer){
 const W=128,H=64,raw=new Uint16Array(W*H*4);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const a=x/W,b=y/H;
  const strip=(cx,cy,rx,ry)=>Math.exp(-((a-cx)**2/rx**2+(b-cy)**2/ry**2));
  const cool=strip(.71,.53,.077,.20)*4.2+strip(.05,.66,.038,.12)*1.6;
  const warm=strip(.31,.61,.085,.14)*5.9;const base=.052+.24*b;
  const n=(y*W+x)*4;
  raw[n]=T.DataUtils.toHalfFloat(base+warm+cool*.57);
  raw[n+1]=T.DataUtils.toHalfFloat(base+warm*.76+cool*.82);
  raw[n+2]=T.DataUtils.toHalfFloat(base+warm*.47+cool);raw[n+3]=T.DataUtils.toHalfFloat(1);
 }
 const tx=new T.DataTexture(raw,W,H,T.RGBAFormat,T.HalfFloatType);tx.mapping=T.EquirectangularReflectionMapping;tx.needsUpdate=true;
 const pm=new T.PMREMGenerator(renderer),rt=pm.fromEquirectangular(tx);tx.dispose();pm.dispose();return rt.texture;
}
function glowTexture(){
 const cv=document.createElement('canvas');cv.width=cv.height=128;
 const ctx=cv.getContext('2d'),gr=ctx.createRadialGradient(64,64,0,64,64,64);
 gr.addColorStop(0,'rgba(255,255,255,1)');gr.addColorStop(.16,'rgba(255,255,255,.62)');gr.addColorStop(.53,'rgba(255,255,255,.13)');gr.addColorStop(1,'rgba(255,255,255,0)');ctx.fillStyle=gr;ctx.fillRect(0,0,128,128);return new T.CanvasTexture(cv);
}
export function createView(canvas,{quest=false}={}){
 const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance',preserveDrawingBuffer:true});
 renderer.info.autoReset=false;renderer.shadowMap.enabled=!quest;renderer.shadowMap.type=T.PCFSoftShadowMap;
 renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(47,1,.045,100);
 scene.fog=new T.FogExp2(0x48605f,.052);scene.background=scene.fog.color;scene.environment=studio(renderer);scene.environmentIntensity=.49;
 const earth=makeWorld(quest),world=earth.group,craft=makeCraft(),tex=glowTexture();scene.add(world,craft);
 const sky=new T.HemisphereLight(0xb8e1e0,0x6b564b,.53);scene.add(sky);
 const key=new T.DirectionalLight(0xffddba,2.45);key.position.set(-4,5,-2);key.target.position.set(.6,-1,-4);scene.add(key,key.target);key.castShadow=!quest;Object.assign(key.shadow.camera,{left:-9,right:9,top:9,bottom:-9,near:.1,far:26});key.shadow.mapSize.set(1024,1024);key.shadow.normalBias=.033;key.shadow.bias=-.00022;craft.traverse(m=>{if(m.isMesh){m.castShadow=true;m.receiveShadow=true;}});
 const fills=[[0xffc781,30,-2.5,1.8,2],[0xa0d6cd,105,1,1.2,-12],[0xffddab,29,3,1,-3],[0x9bbec3,110,-2,2,-24]];
 const lights=fills.map(([c,p,x,y,z])=>{const l=new T.PointLight(c,p,24);l.position.set(x,y,z);world.add(l);return l;});
 const glowMat=new T.SpriteMaterial({map:tex,color:0xbceae4,transparent:true,opacity:.42,depthWrite:false,blending:T.AdditiveBlending});
 const haze=new T.Sprite(glowMat);haze.position.set(.9,1.8,-20);haze.scale.set(13,7,1);world.add(haze);
 const beamMat=new T.SpriteMaterial({map:tex,color:0xffe5bc,transparent:true,opacity:.26,rotation:-.17,depthWrite:false,blending:T.AdditiveBlending});
 const beam=new T.Sprite(beamMat);beam.position.set(2.2,.3,-1);beam.scale.set(3,.54,1);craft.add(beam);
 const rng=random(891),particleN=quest?220:640,pa=new Float32Array(particleN*3),baseColors=new Float32Array(pa.length);
 for(let i=0;i<particleN;i++){pa[i*3]=(rng()-.5)*15;pa[i*3+1]=(rng()-.5)*7;pa[i*3+2]=7-rng()*40;const br=.34+rng()*.64;baseColors.set([br,br*.95,br*.85],i*3);}
 const pg=new T.BufferGeometry();pg.setAttribute('position',new T.BufferAttribute(pa,3));pg.setAttribute('color',new T.BufferAttribute(baseColors,3));
 const particles=new T.Points(pg,new T.PointsMaterial({map:tex,size:.045,vertexColors:true,opacity:.55,transparent:true,depthWrite:false,blending:T.AdditiveBlending}));world.add(particles);
 const pulse=new T.Mesh(new T.TorusGeometry(1,.008,5,110),new T.MeshBasicMaterial({color:0x8ce9d3,transparent:true,opacity:0,depthWrite:false}));world.add(pulse);
 const shadow=new T.Mesh(new T.PlaneGeometry(4.7,2.5),new T.MeshBasicMaterial({map:tex,color:0,transparent:true,opacity:.68,depthWrite:false}));shadow.rotation.x=-Math.PI/2;shadow.position.set(-.95,-2.01,0);world.add(shadow);
 const optics=quest?null:makeOptics(renderer,camera);
 const eye=new T.Vector3(),look=new T.Vector3();let prev=-1;
 function update({zone=0,time=0,speed=0,steerX=0,steerY=0,sonar=-1,angle=0,focus=0,shot=null,gentle=true,depth=0,lampBearing=null}={}){
  zone=Math.max(0,Math.min(5,zone|0));
  if(zone!==prev){
   earth.zone(zone);const palette=skins[zone];scene.fog.color.setHex(palette[3]);scene.fog.density=zone===4?.061:.047;
   sky.color.setHex(zone<2?0xc7e5e3:palette[4]);key.color.setHex(zone<3?0xffe5c9:0xffdbb4);
   lights[1].color.setHex(palette[4]);lights[3].color.setHex(palette[4]);glowMat.color.setHex(palette[4]);prev=zone;
  }
  const examining=lampBearing!==null;
  key.intensity=examining?2.45:gentle?1.87:1.55;
  renderer.toneMappingExposure=examining?.95:gentle?1.02:.89;
  if(examining){
   const azimuth=lampBearing*Math.PI/180, target=earth.fossil.position;
   key.target.position.copy(target);
   key.position.set(target.x+4*Math.sin(azimuth),target.y+1.4,target.z+3*Math.cos(azimuth));
   lights[2].position.set(target.x+1.3*Math.sin(azimuth),target.y+.20,target.z+.85*Math.cos(azimuth));
   lights[2].intensity=8;sky.intensity=.22;
  }else{
   key.position.set(-4,5,-2);key.target.position.set(.6,-1,-4);
   lights[2].position.set(3,1,-3);lights[2].intensity=29;sky.intensity=.53;
  }
  const drift=Math.sin(time*.83),bob=Math.sin(time*1.35+.2);
  craft.position.set(-1.02+steerX*.49, -.38+bob*.055+steerY*.31,-.09+Math.cos(time*.5)*.075);
  craft.rotation.set(.014*drift-steerY*.06,.70+steerX*.1+.025*drift,.016*bob+steerY*.07);
  craft.userData.drill.rotation.x=time*(1.7+speed*13);particles.position.set(Math.sin(time*.12)*.18,Math.cos(time*.16)*.19,Math.sin(time*.33)*.36);
  earth.coreChamber.material.uniforms.phase.value=time;earth.fluid.material.uniforms.uTime.value=time;if(earth.pool)earth.pool.material.uniforms.uTime.value=time;
  // The camera advances continuously inside the current chamber as samples are collected.
  const start=DEPTH_BOUNDS[zone],end=DEPTH_BOUNDS[zone+1];
  const travel=T.MathUtils.clamp((depth-start)/(end-start),0,1);
  world.position.z=shot?0:travel*4.4;
  pulse.visible=sonar>=0&&sonar<=1;if(pulse.visible){pulse.position.set(.47,-.1,-1-sonar*7);pulse.scale.setScalar(.23+4.4*sonar);pulse.material.opacity=.55*Math.sin(Math.PI*sonar);}
  const view=shot||'play';
  if(view==='fossil'){
   const f=earth.fossil.position;eye.set(f.x-.66,f.y+.28,f.z+3.2);look.set(f.x,f.y-(camera.aspect<1?.52:.35),f.z);camera.fov=camera.aspect<1?49:40;
  }else if(view==='wide'){eye.set(3,1.9,8.9);look.set(-.19,-.42,-3.4);camera.fov=48;}
  else if(view==='mid'){eye.set(1,.76,4.9);look.set(-.31,-.33,-1.2);camera.fov=42;}
  else if(view==='close'){eye.set(.94,.17,zone===4?1.7:1.95);look.set(2.55,zone===4?-1.2:-.49,-3.2);camera.fov=30;}
  else {eye.set(2.05+angle*2.7,.91+steerY*.16,5.85-focus*.81);look.set(-.04+steerX*.34,-.31+steerY*.26,-3.45);camera.fov=46;}
  if(camera.aspect<1.1&&view!=='close'&&view!=='fossil'){
   // Keep both the craft and the starboard specimen in a tall viewport.
   const narrow=1.1-camera.aspect;look.x+=.93*narrow;look.z+=.8*narrow;
   eye.z+=2.2*narrow;camera.fov=2*T.MathUtils.radToDeg(Math.atan(Math.tan(T.MathUtils.degToRad(camera.fov*.5))*Math.min(2.45,1.27/camera.aspect)));
  }
  if(optics){const u=optics.u;u.focal.value=eye.distanceTo(look)+focus*2.7;u.aperture.value=focus===0?.63:1.65;u.thermal.value=(zone===1||zone===4)?1:0;u.clock.value=time;}
  // XR tracking owns the head camera while the session is presenting.
  if(!renderer.xr.isPresenting){camera.position.copy(eye);camera.lookAt(look);camera.updateProjectionMatrix();}
 }
 function resize(w,h,ratio=1){optics?.resize(w,h,ratio);renderer.setPixelRatio(ratio);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
 // Prepare material variants while the loading screen still owns the canvas.
 for(let i=0;i<6;i++){earth.zone(i);renderer.compile(scene,camera);}
 prev=-1;update();
 function draw(){if(optics&&!renderer.xr.isPresenting)optics.draw(scene);else renderer.render(scene,camera);}
 return {renderer,scene,camera,update,resize,draw,world,craft,earth};
}
