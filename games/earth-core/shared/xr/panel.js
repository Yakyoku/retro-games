import * as T from 'three';

// At 1.05 m, 35 px on a 1024 px wide, 0.91 m panel subtends 1.7°.
export function makePanel(){
  const canvas=document.createElement('canvas'); canvas.width=1024;canvas.height=384;
  const ctx=canvas.getContext('2d');
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
  const material=new T.MeshBasicMaterial({map:texture,transparent:true,toneMapped:false,depthTest:false,depthWrite:false});
  const panel=new T.Mesh(new T.PlaneGeometry(.91,.34125),material);panel.renderOrder=20;
  let last='';
  function paint(heading,first,second,third,accent='#8ce3d6'){
    const key=heading+first+second+third;
    if(last===key)return;last=key;
    ctx.clearRect(0,0,1024,384);
    ctx.fillStyle='rgba(11,25,30,.94)';ctx.beginPath();ctx.roundRect(2,2,1020,380,18);ctx.fill();
    ctx.fillStyle=accent;ctx.fillRect(2,27,7,330);
    const lines=[heading,first,second,third];
    for(let i=0;i<4;i++){
      ctx.fillStyle=i===0?accent:i===1?'#f2ede3':'#bdcdcb';
      ctx.font=(i===1?'600 46px':'36px')+' sans-serif';
      ctx.fillText(lines[i],34,69+i*86,956);
    }
    texture.needsUpdate=true;
  }
  return {panel,paint};
}
