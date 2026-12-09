import * as THREE from '../../../../node_modules/three/build/three.module.js';   /* 群れの傾きの向きの確かめ: 曲がる内側の翼が下がっているか */
const v=12, path=(x)=>({z:-120+18*Math.sin(x/40),dz:(18/40)*Math.cos(x/40),ddz:-(18/1600)*Math.sin(x/40)});
let ok=0,bad=0,maxB=0;
for(let x=-340;x<340;x+=7){const pp=path(x);const yaw=-Math.atan(pp.dz),yr=v*pp.ddz/(1+pp.dz*pp.dz),bank=Math.max(-0.6,Math.min(0.6,Math.atan(v*yr/9.8)*2.2));maxB=Math.max(maxB,Math.abs(bank));
 if(Math.abs(pp.ddz)<1e-3)continue;
 const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(bank,yaw,0,'YXZ'));
 const tipA=new THREE.Vector3(-1,0.25,-0.5).applyQuaternion(q), tipB=new THREE.Vector3(-1,0.25,0.5).applyQuaternion(q);
 /* 曲がる中心の側: ddz>0 なら +z 側へ曲がる */ const inner = pp.ddz>0 ? (tipA.z>tipB.z?tipA:tipB) : (tipA.z<tipB.z?tipA:tipB), outer = inner===tipA?tipB:tipA;
 if(inner.y<outer.y)ok++;else bad++;}
console.log({ok,bad,maxBankDeg:+(maxB*57.3).toFixed(1)});
