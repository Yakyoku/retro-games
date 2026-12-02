import {receiverPacket,receiverTrace} from './audio/receiver.js';
import {thumbnail} from './field-notes.js';
import {BOUNDS} from './game-core.js';

const palette=['#c19e70','#dfbf99','#929c6c','#a76249','#ef9b52','#f2d39f'];
const $=id=>document.getElementById(id);
const tau=2*Math.PI;
const toRadians=deg=>deg*Math.PI/180;
const safePhoto=url=>typeof url==='string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(url);
const chartWidth=520,chartHeight=118;

export function installObservations({strings,ruby,sheet,state,audio,volume,photos,zoneNames,availableAtlas,notebook}){
  const css=document.createElement('link');css.rel='stylesheet';css.href=new URL('./observations.css',import.meta.url);document.head.append(css);
  const t=key=>ruby(strings[key]);
  const btn=(key,id=key)=>'<button type="button" id="obs-'+id+'">'+t(key)+'</button>';
  let cancel=()=>{};
  function stop(){cancel();cancel=()=>{};}
  const back=fn=>{$('obs-back').onclick=()=>{stop();fn();};};
  function show(key,content,returnTo){
    stop();
    sheet('observation',key,content+'<div class="obs-actions">'+btn('back')+'</div>');
    $('sheet').classList.add('observation-sheet');back(returnTo);
  }
  function receiver(returnTo,saved={}){
    let liquid=saved.medium?saved.medium==='liquid':state.zone===4,frame=0,run=0,tones=[],lastMode='';
    const readings={};
    function arrival(mode,medium,phase){
      if(!mode)return strings.notMeasured;
      if((phase==='P'&&mode==='sOnly')||(phase==='S'&&mode==='pOnly'))return strings.notHeard;
      if(phase==='S'&&medium==='liquid')return strings.noArrival;
      return (phase==='P'?'0.56':'1.12')+' '+strings.seconds;
    }
    function comparison(){
      return '<table class="wave-readings"><caption>'+t('mediumCompare')+'</caption><thead><tr><td></td><th>P</th><th>S</th></tr></thead><tbody>'+
        ['solid','liquid'].map(m=>'<tr><th>'+t(m)+'</th>'+['P','S'].map(k=>'<td>'+ruby(arrival(readings[m],m,k))+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
    }
    show('receiver','<p>'+t('receiverIntro')+'</p><div class="obs-actions">'+btn('solid')+btn('liquid')+'</div>'+
      '<canvas id="obs-trace" class="obs-graphic" width="780" height="177"></canvas><div class="obs-actions">'+btn('both')+btn('pOnly')+btn('sOnly')+
      '</div><p id="obs-message" class="obs-result" role="status"></p><p>'+t('p')+'<br>'+t('s')+'</p><div id="obs-comparison"></div><small class="obs-sub">'+t('sonified')+'<br>'+t('receiverLimit')+'</small><div id="obs-record"></div>',returnTo);
    const chart=$('obs-trace'),g=chart.getContext('2d'),duration=2;
    function plot(progress,mode){
      g.setTransform(1.5,0,0,1.5,0,0);g.clearRect(0,0,chartWidth,chartHeight);
      g.strokeStyle='#263a3b';g.lineWidth=.7;g.beginPath();
      for(let x=36;x<chartWidth;x+=30){g.moveTo(x,0);g.lineTo(x,chartHeight);}g.stroke();
      for(const [i,letter] of ['P','S'].entries()){
        const y=34+51*i,col=i?'#86d0bb':'#edbd76';
        g.fillStyle=col;g.font='15px monospace';g.fillText(letter,12,y+4);
        g.strokeStyle='#476059';g.beginPath();g.moveTo(36,y);g.lineTo(509,y);g.stroke();
        if(mode===(i?'pOnly':'sOnly'))continue;
        g.strokeStyle=col;g.lineWidth=1.8;g.beginPath();
        for(let x=0;x<=Math.min(473,473*progress);x++){
          const dt=x/473*duration-(i?1.12:.56);
          const sample=receiverTrace(letter,dt,liquid)*(i?28:23);
          if(!x)g.moveTo(36,y);else g.lineTo(36+x,y+sample);
        }g.stroke();
      }
      if(progress>0&&progress<1){g.strokeStyle='#ffdf9d80';g.beginPath();g.moveTo(36+473*progress,4);g.lineTo(36+473*progress,114);g.stroke();}
    }
    function abort(){
      run++;cancelAnimationFrame(frame);
      for(const o of tones){try{o.stop();}catch{}}
      tones=[];
    }
    function select(isLiquid){
      abort();liquid=isLiquid;lastMode='';save.disabled=true;plot(0,'both');$('obs-message').textContent='';$('obs-comparison').innerHTML=comparison();
      $('obs-solid').setAttribute('aria-pressed',String(!liquid));$('obs-liquid').setAttribute('aria-pressed',String(liquid));
    }
    function finish(mode){
      lastMode=mode;save.disabled=false;readings[liquid?'liquid':'solid']=mode;
      $('obs-comparison').innerHTML=comparison();
      $('obs-message').innerHTML=t(mode==='pOnly'?'pArrived':liquid?'absent':mode==='sOnly'?'sArrived':'arrived');
    }
    async function play(mode){
      abort();save.disabled=true;lastMode='';const ticket=run;$('obs-message').innerHTML=t('listening');
      await audio.start();if(run!==ticket)return;audio.setVolume(volume());
      const base=audio.ctx.currentTime+.06;
      for(const phase of ['P','S']){
        if(mode===(phase==='P'?'sOnly':'pOnly'))continue;
        const source=receiverPacket(audio.ctx,audio.fxBus,{phase,liquid,time:base+(phase==='P'?.56:1.12)});
        if(source)tones.push(source);
      }
      function draw(){
        if(ticket!==run)return;
        const progress=Math.min(1,Math.max(0,(audio.ctx.currentTime-base)/duration));plot(progress,mode);
        if(progress<1){frame=requestAnimationFrame(draw);return;}
        finish(mode);
      }
      draw();
    }
    $('obs-solid').onclick=()=>select(false);$('obs-liquid').onclick=()=>select(true);
    for(const key of ['both','pOnly','sOnly'])$('obs-'+key).onclick=()=>play(key);
    const save=notebook.attach($('obs-record'),()=>{
      if(!lastMode)return null;
      const medium=liquid?'liquid':'solid';
      return {kind:'receiver',settings:{medium,mode:lastMode},conditions:strings[medium]+' · '+strings[lastMode],
        result:'P　'+arrival(lastMode,medium,'P')+'　／　S　'+arrival(lastMode,medium,'S'),image:thumbnail(chart)};
    });
    select(liquid);cancel=abort;
    if(['both','pOnly','sOnly'].includes(saved.mode)){plot(1,saved.mode);finish(saved.mode);}
  }
  function compass(returnTo,saved={}){
    show('compass','<p>'+t('compassIntro')+'</p><div class="obs-field-grid"><canvas id="obs-field" width="680" height="344"></canvas>'+
      '<svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52" fill="#182729" stroke="#708b7c"/><path d="M60 10v8m50 42h-8M60 110v-8M10 60h8" stroke="#ced5bd"/><text x="60" y="33" text-anchor="middle" fill="#e8d8b4">N</text><path id="obs-base-needle" class="obs-needle" d="M60 22V57" stroke="#d3d9be" stroke-width="2" stroke-dasharray="3 3"/><g id="obs-needle" class="obs-needle"><path d="M60 20 65 60 60 64 55 60Z" fill="#e5886e"/><path d="M60 100 65 60 60 56 55 60Z" fill="#e0d8c1"/></g><circle cx="60" cy="60" r="4" fill="#cfb58c"/></svg></div>'+
      '<div class="obs-legend"><span><i style="background:#e1aa6b"></i>'+t('flow')+'</span><span><i style="background:#7cae8c"></i>'+t('field')+'</span><span><i style="background:#faf1d4"></i>'+t('station')+'</span></div>'+
      '<label class="obs-label"><span>'+t('latitude')+'<br><small>'+t('east')+' <output id="obs-lon-val">45°</output></small></span><input id="obs-lon" type="range" min="0" max="180" value="45"></label>'+
      '<label class="obs-label"><span>'+t('time')+' <output id="obs-clock"></output></span><input id="obs-age" type="range" min="0" max="100" value="0"></label><p>'+t('compassCaption')+'<br>'+t('compassContext')+'</p><strong id="obs-bearing"></strong><br><small class="obs-sub">'+t('compassModel')+'</small><div id="obs-record"></div>',returnTo);
    const g=$('obs-field').getContext('2d'),x0=145,y0=86,r=65;
    let time=0,lon=45,frame=0,previous=0,bearing=0,baseline=0;
    function angleAt(epoch){
      const lat=toRadians(76),magLat=toRadians(79+4*Math.sin(epoch*3.3)),delta=toRadians(-15+epoch*105-lon);
      return Math.atan2(Math.cos(magLat)*Math.sin(delta),Math.cos(lat)*Math.sin(magLat)-Math.sin(lat)*Math.cos(magLat)*Math.cos(delta))*180/Math.PI;
    }
    function label(angle){return strings[angle<0?'west':'eastSide']+Math.abs(angle).toFixed(1)+'°';}
    function reading(){return strings.compassBaseline+' '+label(baseline)+' → '+strings.compassNow+' '+label(bearing);}
    function update(){
      time=+$('obs-age').value/100;lon=+$('obs-lon').value;$('obs-lon-val').textContent=lon+'°';
      $('obs-clock').textContent=Math.round(time*100)+' / 100';
      baseline=angleAt(0);bearing=angleAt(time);
      $('obs-needle').style.transform='rotate('+bearing+'deg)';
      $('obs-base-needle').style.transform='rotate('+baseline+'deg)';
      $('obs-bearing').innerHTML=t('compassReading')+'<br>'+ruby(reading());
    }
    if(Number.isFinite(saved.lon))$('obs-lon').value=saved.lon;
    if(Number.isFinite(saved.age))$('obs-age').value=saved.age;
    notebook.attach($('obs-record'),()=>({kind:'compass',settings:{lon,age:Math.round(time*100)},
      conditions:strings.east+lon+'° · '+strings.compassClock+' '+Math.round(time*100)+'/100',result:reading()}));
    function draw(ms){
      frame=requestAnimationFrame(draw);if(ms-previous<34)return;previous=ms;
      g.setTransform(2,0,0,2,0,0);g.clearRect(0,0,340,172);
      g.save();g.translate(x0,y0);g.rotate(-.16+time*.28);
      g.strokeStyle='#7cae8ca8';g.lineWidth=.85;
      // Dipole meridian field lines use r = L sin²(theta), clipped by the surface.
      for(const side of [-1,1])for(const L of [82,101,127,157]){
        const edge=Math.asin(Math.sqrt(r/L));g.beginPath();
        for(let i=0;i<=70;i++){const a=edge+(Math.PI-2*edge)*i/70,rr=L*Math.sin(a)**2;
          const x=side*rr*Math.sin(a),y=-rr*Math.cos(a);if(!i)g.moveTo(x,y);else g.lineTo(x,y);}g.stroke();
      }
      g.restore();g.save();g.translate(x0,y0);
      for(const [scale,col] of [[1,'#8b9b83'],[.985,'#674746'],[.546,'#b66132'],[.192,'#f3cc7c']]){
        g.fillStyle=col;g.beginPath();g.arc(0,0,r*scale,0,tau);g.fill();}
      g.strokeStyle='#e1aa6b';g.lineWidth=1.4;
      for(let i=0;i<7;i++){
        const theta=i*tau/7,rx=4.5+1.2*Math.sin(i+time*4),ry=10+Math.sin(i-time*2),cx=Math.cos(theta)*24,cy=Math.sin(theta)*24;
        g.save();g.translate(cx,cy);g.rotate(theta);g.beginPath();g.ellipse(0,0,rx,ry,0,0,tau);g.stroke();
        const a=ms*.0016*(i%2?1:-1)+theta+time*5;g.fillStyle='#ffdf9c';g.beginPath();g.arc(rx*Math.cos(a),ry*Math.sin(a),1.7,0,tau);g.fill();g.restore();}
      const observerX=Math.cos(toRadians(76))*Math.sin(toRadians(lon))*r,observerY=-Math.sin(toRadians(76))*r;
      g.fillStyle='#faf1d4';g.beginPath();g.arc(observerX,observerY,3.5,0,tau);g.fill();
      g.strokeStyle='#faf1d485';g.setLineDash([2,3]);g.beginPath();g.moveTo(observerX,observerY);g.lineTo(100,-56);g.lineTo(159,-56);g.stroke();g.restore();
    }
    $('obs-lon').oninput=$('obs-age').oninput=update;update();draw(0);cancel=()=>cancelAnimationFrame(frame);
  }
  function atlas(returnTo,saved={}){
    let selected=Number.isInteger(saved.zone)&&saved.zone>=0&&saved.zone<6?saved.zone:state.finished?5:state.zone;
    const photo=z=>[photos['p'+z],photos['s'+z]].find(safePhoto);
    const buttons=zoneNames.map((name,z)=>'<button type="button" data-obs-layer="'+z+'"><i class="obs-swatch" style="background:'+palette[z]+'"></i>'+ruby(name)+'</button>').join('');
    show('atlas','<p>'+t('atlasIntro')+'</p><div class="obs-atlas-grid"><svg viewBox="0 0 220 220" id="obs-section"></svg><figure><div id="obs-image"></div><figcaption id="obs-caption"></figcaption></figure></div><div class="obs-layer-list">'+buttons+'</div><p>'+t('atlasHelp')+'</p><small class="obs-sub">'+t('atlasLimit')+'</small><div id="obs-record"></div>',returnTo);
    const labels=document.querySelectorAll('[data-obs-layer]');
    const svg=$('obs-section'),ns='http://www.w3.org/2000/svg';
    function element(tag,props,parent){const node=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(props))node.setAttribute(k,v);parent.append(node);return node;}
    const radii=BOUNDS.map(d=>100*(1-d/BOUNDS.at(-1))),defs=element('defs',{},svg);
    zoneNames.forEach((_,z)=>{
      const r=radii[z],src=photo(z);
      if(src){
        const pattern=element('pattern',{id:'obs-pattern-'+z,patternUnits:'userSpaceOnUse',x:110-r,y:110-r,width:r*2,height:r*2},defs);
        element('image',{href:src,width:2*r,height:2*r,preserveAspectRatio:'xMidYMid slice'},pattern);
      }
      const el=element('circle',{cx:110,cy:110,r,fill:src?'url(#obs-pattern-'+z+')':palette[z]},svg);
      el.onclick=()=>select(z);
    });
    const pin=element('circle',{r:3.5,fill:'#fff4c9',stroke:'#172124','stroke-width':1.5,'pointer-events':'none'},svg);
    function select(z){
      selected=z;const img=$('obs-image'),src=photo(z);img.replaceChildren();
      save.disabled=!!src;
      if(src){
        const el=new Image();
        el.onload=()=>{if(el.parentNode===img)save.disabled=false;};
        el.src=src;el.alt=zoneNames[z].replace(/\{([^|}]+)\|[^}]+\}/g,'$1');img.append(el);
      }
      else img.innerHTML=t('missing');
      $('obs-caption').innerHTML='<strong>'+ruby(zoneNames[z])+'</strong><br>'+BOUNDS[z].toLocaleString()+'–'+BOUNDS[z+1].toLocaleString()+' km · '+t('thickness')+' '+(BOUNDS[z+1]-BOUNDS[z]).toLocaleString()+' km'+(src?'<br>'+t(src===photos['p'+z]?'photoNote':'sampleNote'):'');
      const radius=(radii[z]+radii[z+1])/2;
      pin.setAttribute('cx',110+radius*.707);pin.setAttribute('cy',110-radius*.707);
      labels.forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.obsLayer===z)));
    }
    const save=notebook.attach($('obs-record'),()=>{
      const z=selected,img=$('obs-image').querySelector('img');
      const source=!img?'missing':photo(z)===photos['p'+z]?'photoNote':'sampleNote';
      return {kind:'atlas',settings:{zone:z},conditions:zoneNames[z]+' · '+strings[source],
        result:strings.photoRange+' '+BOUNDS[z]+'–'+BOUNDS[z+1]+' km · '+strings.thickness+' '+(BOUNDS[z+1]-BOUNDS[z])+' km',image:thumbnail(img)};
    });
    labels.forEach(b=>b.onclick=()=>select(+b.dataset.obsLayer));select(selected);
  }
  function links(parent,returnTo,mode='book'){
    const row=document.createElement('div');row.className='obs-actions';
    const add=(key,fn)=>{const b=document.createElement('button');b.type='button';b.id='open-'+key;b.innerHTML=t(key);b.onclick=()=>fn(returnTo);row.append(b);};
    add('fieldNotes',notebook.list);
    if(mode!=='ending'){add('receiver',receiver);add('compass',compass);}
    if(availableAtlas())add('atlas',atlas);
    parent.querySelector('h2').after(row);
  }
  return {stop,links,receiver,compass,atlas};
}
