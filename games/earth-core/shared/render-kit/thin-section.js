// Seeded petrographic teaching models. A grain's optic axis rotates with the stage.
// Retardance is given in nm; the crossed-polars intensity follows Malus' law.
const minerals = {
  calcite: {delay:[1950,4700],plain:[224,218,195],cleavage:true},
  quartz: {delay:[100,252],plain:[223,225,215]},
  feldspar: {delay:[85,252],plain:[217,215,200],twins:true},
  mica: {delay:[810,1250],plain:[135,99,60],cleavage:true},
  olivine: {delay:[510,1150],plain:[208,216,183]},
  pyroxene: {delay:[280,660],plain:[164,185,144],cleavage:true},
  opaque: {delay:[0,0],plain:[24,23,21]}
};
const assemblages=[
  ['calcite','calcite','calcite','calcite','quartz','opaque'],
  ['quartz','feldspar','quartz','feldspar','feldspar','mica','opaque'],
  ['olivine','olivine','olivine','olivine','pyroxene','pyroxene','opaque']
];
function random(seed){
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
}
function interference(delay){
  return [620,540,455].map(wave=>{
    let light=0;
    for(const shift of [-35,-17,0,17,35])light+=Math.sin(Math.PI*delay/(wave+shift))**2;
    return 245*Math.sqrt(light/5);
  });
}
function mineralField(zone,size){
  const rng=random(14021+zone*51), n=zone===0?10:8, grids=[];
  const colors=[],axes=[], index=new Uint16Array(size*size), detail=new Uint8Array(index.length);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const types=assemblages[zone],name=types[Math.floor(rng()*types.length)],m=minerals[name];
    const axis=rng()*Math.PI,delay=m.delay[0]+rng()*(m.delay[1]-m.delay[0]);
    const id=colors.length;
    for(let twin=0;twin<2;twin++){
      colors.push({cross:interference(delay*(1-.14*twin)),plain:m.plain});
      axes.push(axis+twin*.39);
    }
    grids.push({x:i+.1+.8*rng(),y:j+.1+.8*rng(),id,m,rad:rng()*6.28,grain:rng()*50});
  }
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const qx=x*n/size+.11*Math.sin(y*.043+x*.017)+.045*Math.sin(x*.138+y*.123);
    const qy=y*n/size+.12*Math.cos(x*.04-y*.015)+.03*Math.sin(x*.176+y*.13);
    let best=Infinity,second=Infinity,grain=null;
    for(let j=Math.max(0,Math.floor(qy)-2);j<=Math.min(n-1,Math.floor(qy)+2);j++)
      for(let i=Math.max(0,Math.floor(qx)-2);i<=Math.min(n-1,Math.floor(qx)+2);i++){
        const cell=grids[j*n+i],d=(qx-cell.x)**2+(qy-cell.y)**2;
        if(d<best){second=best;best=d;grain=cell;}else if(d<second)second=d;
      }
    const axis=x*Math.cos(grain.rad)+y*Math.sin(grain.rad);
    const twin=grain.m.twins && Math.sin(axis*.47+Math.sin(x*.05)*.27)>0 ? 1 : 0;
    const edge=Math.min(1,Math.max(0,(second-best)*37));
    const cleft=grain.m.cleavage?Math.min(1,.59+Math.abs(Math.sin(axis*.32+grain.grain))*.8):1;
    const fracture=Math.abs(Math.sin(axis*.089+Math.sin(y*.049)*1.08+grain.grain));
    const p=y*size+x;
    index[p]=grain.id+twin;
    detail[p]=(170+39*rng()+22*Math.sin(axis*.031+grain.grain))*(.23+.77*edge)*cleft*(fracture<.027?.45:1);
  }
  return {colors,axes,index,detail};
}
export function attachLoupe(canvas,zone,angleControl,crossControl){
  const size=360,buffer=document.createElement('canvas');buffer.width=buffer.height=size;
  const source=buffer.getContext('2d'),out=canvas.getContext('2d'),frame=source.createImageData(size,size);
  const field=mineralField(zone,size),palette=new Uint8ClampedArray(field.colors.length*3);
  function paint(){
    const theta=Number(angleControl.value)*Math.PI/180,crossed=crossControl.checked;
    for(let id=0;id<field.colors.length;id++){
      const color=field.colors[id],factor=crossed ? Math.abs(Math.sin(2*(field.axes[id]+theta))) : 1;
      const base=crossed?color.cross:color.plain;
      for(let k=0;k<3;k++)palette[id*3+k]=3+base[k]*factor;
    }
    for(let i=0;i<field.index.length;i++){
      const channel=3*field.index[i],level=field.detail[i]/225;
      for(let k=0;k<3;k++)frame.data[i*4+k]=palette[channel+k]*level;
      frame.data[i*4+3]=255;
    }
    source.putImageData(frame,0,0);
    const cx=canvas.width/2;out.save();
    out.clearRect(0,0,canvas.width,canvas.height);out.translate(cx,cx);out.rotate(theta);
    out.drawImage(buffer,-cx,-cx,2*cx,2*cx);out.restore();
  }
  angleControl.oninput=()=>{paint();angleControl.nextElementSibling.textContent=angleControl.value+'°';};
  crossControl.onchange=paint;
  paint();
}
