import * as T from 'three';
export function erratic(detail,variant){
 const g=new T.IcosahedronGeometry(1,detail),p=g.attributes.position;
 const groups=new Map(),phase=variant*2.73;
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
  const shift=.12*Math.sin(x*3.7+z*2.3+phase)*Math.cos(y*4.1-phase)+.052*Math.sin(z*5.4+y*3.1);
  const grain=.028*Math.sin(y*11.+x*3+phase)*Math.cos(z*7.1-x*2);
  const f=1+shift+grain;
  const X=x*f+y*.072,Y=Math.min(.83-.15*x+.07*z,y*f),Z=Math.min(.88+.11*y+.06*x,z*f);
  p.setXYZ(i,X,Y,Z);
  // UV seam vertices stay duplicated, but share a lighting normal with
  // neighbors on the same lithic face. Fresh cleavage retains sharper edges.
  const key=[X,Y,Z].map(v=>Math.round(v*10000)).join(',');
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(i);
 }
 g.computeVertexNormals();const normals=g.attributes.normal;
 for(const ids of groups.values()){
  const ns=ids.map(i=>new T.Vector3().fromBufferAttribute(normals,i));
  for(let j=0;j<ids.length;j++){
   const sum=new T.Vector3();for(const n of ns)if(n.dot(ns[j])>.76)sum.add(n);
   sum.normalize();normals.setXYZ(ids[j],sum.x,sum.y,sum.z);
  }
 }
 return g;
}
