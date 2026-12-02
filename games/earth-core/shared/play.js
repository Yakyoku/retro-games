import {fieldNotes,thumbnail} from './field-notes.js';
import {installObservations} from './observations.js';
import {attachLoupe} from './render-kit/thin-section.js';
import {BOUNDS,STEP,createState,tick,position,temperature,pressure,neededTool,hasSample,scan,collect,serialize,restore} from './game-core.js';
const $=id=>document.getElementById(id);
const earthColors=['#987956','#dcc4a0','#91a46c','#a45f48','#f1a355','#e8d5a6'];
function disk(){
 const radii=BOUNDS.slice(0,-1).map(d=>30*(1-d/6371));
 return '<svg id="disk" viewBox="0 0 68 68" aria-hidden="true">'+radii.map((r,i)=>'<circle cx="34" cy="34" r="'+r+'" fill="'+earthColors[i]+'"/>').join('')+'<path d="M34 34 12.8 12.8" stroke="#40352c" stroke-width="1"/><circle id="probe" cx="13" cy="13" r="2.6" fill="white" stroke="#263137" stroke-width="1.1"/></svg>';
}
function diagram(index){
 const icons=[
 '<path d="M4 53Q70 6 135 48T265 32M4 64Q70 17 138 58T265 42" fill="none" stroke="#b57948"/><circle cx="135" cy="44" r="29" fill="#1a2829" stroke="#d9c9a5"/><path d="m149 22-8 27-20 18 9-29z" fill="#c95f44"/><path d="m141 49-20 18 9-29z" fill="#eadabd"/>',
 '<path d="M12 75Q120 30 260 65" stroke="#799781" fill="none" stroke-width="2"/><path d="M15 6C78 9 98 29 136 48M45 0C92 4 120 27 152 46M105 0Q165 18 180 47M165 0Q202 10 208 53" stroke="#90d7bc" fill="none"/><path d="m114 42 20 4 18-10 20 10 23-8" stroke="#b7f3cd" fill="none" stroke-width="4"/>',
 '<path d="m0 45 65-4 31 1 18-6 43 4 112-3M0 60l64-4 31 1 18-6 44 4 112-3" fill="none" stroke="#ab9074"/><path d="m145 6-30 24 11 5-29 32" fill="none" stroke="#d6ae76" stroke-width="3"/><path d="M162 13q20 15 2 30m12-39q31 24 1 52" fill="none" stroke="#d78f69"/>',
 '<path d="M0 63q51-4 80-13l33-30 22 2 35 33 98 14" fill="#596059" stroke="#c1ae88"/><path d="M95 73q8-13 21-17l8-36 5 1-3 39q8 4 17 14" fill="#c16b42"/><path d="M125 18q7-9-4-14m13 15q14-13 4-20" fill="none" stroke="#d0bda5"/>'
 ];
 return '<svg class="connection-art" viewBox="0 0 270 82" aria-hidden="true">'+icons[index]+'</svg>';
}
function failure(error){
  let box=$('failure'); if(!box){box=document.createElement('pre');box.id='failure';document.body.append(box);}
  box.textContent=error?.stack || String(error);
}
window.addEventListener('error',e=>failure(e.error||e.message));
window.addEventListener('unhandledrejection',e=>failure(e.reason));
const ruby=s=>String(s).replace(/\{([^{}|]+)\|([^{}|]+)\}/g,'<ruby>$1<rt>$2</rt></ruby>');
const plain=s=>String(s).replace(/\{([^{}|]+)\|([^{}|]+)\}/g,'$2');
const get=async path=>{const res=await fetch(new URL(path,import.meta.url));if(!res.ok)throw Error(res.url+' '+res.status);return res.json();};
const prefix='hidden-world:earth-core:';
const read=(k,f)=>{try{return JSON.parse(localStorage.getItem(prefix+k))??f;}catch{return f;}};
async function main(){
  const [w,zones,facts,{createView},{createAudio},{installXR}]=await Promise.all([get('text/play.json'),get('zones/zones.json'),get('facts/facts.json'),import('./render-kit/view.js'),import('./audio/audio.js'),import('./xr.js')]);
  const t=id=>ruby(w[id]), btn=(id,txt,cls='')=>'<button id="'+id+'" class="'+cls+'">'+t(txt)+'</button>';
  const p=new URLSearchParams(location.search), quest=document.body.hasAttribute('data-quest')||p.get('profile')==='quest'||/OculusBrowser|Quest/i.test(navigator.userAgent), review=p.has('review');
  const tablet=!quest&&(document.body.hasAttribute('data-tablet')||matchMedia('(pointer: coarse)').matches);
  document.body.classList.toggle('tablet-ui',tablet);
  let cruising=false, activePointer=null;
  const state=restore(JSON.stringify(read('voyage',null))), config={volume:1,gentle:true,quality:'auto',camera:'chase',...read('settings',{})};
  let found=(read('collection',0)|state.samples)&63;
  const photos=read('photos',{}),input={drive:0,fast:false}, audio=createAudio();
  let started=false,panel='',reviewTime=12,shot=null,reviewFrozen=review,pointer=0,keyDrive=0,padDrive=0,xrDrive=0,tiltX=0,tiltY=0,focus=0,angle=0,toastUntil=0,angleX=0,angleY=0,acc=0,lastTime=0,hudTime=0,saveTime=0,prevDepth=state.depth,prevSpeed=0,visualIdle=0,scaleIndex=0,under=0,over=0,fps=60,pendingSnap='',lastZone=-1,previousHeat=0,lastEcho=0,padMask=0,stickNav=0,restShown=false,choices=[],result='';
  const fmt=new Intl.NumberFormat('ja-JP',{maximumFractionDigits:1});
  const write=(k,v)=>{try{localStorage.setItem(prefix+k,JSON.stringify(v));return true;}catch{notify('storage');return false;}};
  const save=()=>{if(started && !review)write('voyage',JSON.parse(serialize(state)));};
  document.body.insertAdjacentHTML('afterbegin','<canvas id="world"></canvas><div id="lens" aria-hidden="true"></div><div id="ui"><section class="zone chrome"><div class="eyebrow" id="layer"></div><h2 id="zone"></h2><small id="forecast"></small></section><nav class="topnav">'+btn('book','book')+btn('memo','memo')+btn('photo','photo')+btn('menu','menu')+'</nav><div id="reticle"></div><button id="specimen" hidden>◇　'+t('collect')+'</button><aside class="telemetry">'+disk()+'<div class="eyebrow">DEPTH / '+t('depth')+'</div><div class="number"><span id="depth"></span> <small>km</small></div><div class="compare" id="compare"></div><div class="meters"><span>'+t('temperature')+' <b id="temp"></b></span><span>'+t('pressure')+' <b id="pressure"></b></span></div><div class="layer-scale" title="0 – 6,371 km"><i id="marker"></i></div></aside><div id="toast" class="toast" hidden></div><div id="echograph" hidden><span class="eyebrow">SEISMOGRAM</span><canvas id="trace" width="246" height="56"></canvas></div><div id="ascent" hidden></div><div class="actions"><span class="pilot">'+t('drive')+'　/　'+t('click')+'</span><div class="controls">'+btn('scan','sonar')+btn('collect','collect')+btn('tool','cool')+btn('fast','fast')+'</div></div></div><section id="cover"><div class="cover-inner"><div class="eyebrow">FIELD EXPEDITION　/　'+t('series')+'</div><h1>'+t('title')+'</h1><div class="target"><b>'+t('titleDepth')+'</b> 6,371 km</div><p>'+t('fiction')+'</p><div class="cover-links">'+btn('start',state.elapsed&&!state.finished?'resume':'start','primary')+btn('vr','vr')+btn('title-book','book')+'<a class="btn" href="../../sound-test.html">'+t('audio')+'</a><a class="btn" href="../../">'+t('back')+'</a></div><footer>'+w.credits.map(ruby).join('<br>')+'</footer></div></section><div class="overlay" id="overlay" hidden><section id="sheet" role="dialog" aria-modal="true"></section></div><aside id="debug" hidden><output></output><select id="jump"></select></aside>');
  if(tablet){
    document.querySelector('.pilot').innerHTML=t('touchHint');
    document.querySelector('.controls').insertAdjacentHTML('afterbegin',btn('cruise','touchCruise'));
    $('cruise').onclick=()=>setCruise(!cruising);
    setCruise(false);
  }
  function setCruise(on){
    cruising=on;
    if(!tablet)return;
    $('cruise').setAttribute('aria-pressed',String(on));
    $('cruise').innerHTML=(on?'Ⅱ　':'▷　')+t(on?'touchBrake':'touchCruise');
  }
  $('vr').hidden=true;$('title-book').hidden=!found;$('title-book').onclick=()=>openBook();$('ui').hidden=true;
  const observationText=await get('text/observations.json');
  for(const id of ['receiver','compass','atlas','fieldNotes'])w[id]=observationText[id];
  let atlasUnlocked=read('atlas-unlocked',false);
  if(state.finished&&!atlasUnlocked){atlasUnlocked=true;write('atlas-unlocked',true);}
  const notebook=fieldNotes({read,write,strings:observationText,ruby,sheet,onChange:()=>{$('title-book').hidden=false;},
    restore(note,back){
      if(note.kind==='lamp')openFossilLamp(back,note.settings);
      else if(note.kind==='loupe')openLoupe(note.settings.zone,note.settings,back);
      else observations[note.kind](back,note.settings);
    }
  });
  $('title-book').hidden=!found&&!notebook.count();
  const observations=installObservations({strings:observationText,ruby,sheet,state,audio,volume:()=>config.volume,photos,zoneNames:w.zones,availableAtlas:()=>atlasUnlocked,notebook});
  const coreWindow=document.createElement('button');coreWindow.id='core-observe';coreWindow.hidden=true;coreWindow.innerHTML=t('compass');
  coreWindow.onclick=()=>observations.compass(close);$('ui').append(coreWindow);
  $('echograph').insertAdjacentHTML('beforeend',btn('echo-receiver','receiver'));
  $('echo-receiver').onclick=()=>observations.receiver(close);
  const canvas=$('world'), view=await createView(canvas,{quest}), renderer=view.renderer;
  const viewState={zone:0,depth:0,time:0,speed:0,steerX:0,steerY:0,sonar:-1,focus:0,angle:0,gentle:true,shot:null};
  renderer.info.autoReset=false;
  const {makeCockpit}=await import('./xr/model.js');
  const cabin=makeCockpit();cabin.group.visible=false;view.camera.add(cabin.group);view.scene.add(view.camera);
  const landmark=view.camera.position.clone();
  const soundState={zone:0,depth:0,speed:0,sonar:0,heat:0,panel:false};
  function resize(){if(!renderer.xr?.isPresenting)view.resize(innerWidth,innerHeight,Math.min(devicePixelRatio||1,quest?1.5:2.5)*(config.quality==='light'?.7:config.quality==='high'?1:[1,.85,.7][scaleIndex]));}
  resize();window.addEventListener('resize',resize);
  function notify(id){toastUntil=performance.now()+4700;if($('toast')){$('toast').hidden=false;$('toast').innerHTML=t(id);}}
  function start(){
    if(state.finished){Object.assign(state,createState());prevDepth=0;}
    started=true;$('cover').hidden=true;$('ui').hidden=false;close();
    audio.start().then(()=>audio.setVolume(+config.volume)).catch(failure);
    if(!state.elapsed)openMemo();
  }
  function sheet(type,title,html,closing=true){
    observations.stop();
    input.drive=keyDrive=pointer=padDrive=xrDrive=0;
    activePointer=null;setCruise(false);
    panel=type;$('overlay').hidden=false;$('overlay').className='overlay '+(type==='photo'?'photo-overlay':'');
    $('sheet').className=type==='photo'?'photo-sheet':'';
    $('sheet').innerHTML='<h2>'+t(title)+'</h2>'+html+(closing?btn('dismiss','close'):'');
    if($('dismiss'))$('dismiss').onclick=close;
    $('sheet').querySelector('button,input,select')?.focus({preventScroll:true});
  }
  function close(){observations.stop();document.body.classList.remove('photo-active');panel='';$('overlay').hidden=true;if(state.finished&&started)ending();}
  function openMenu(){
    if(panel==='menu'){close();return;}
    sheet('menu','menu','<label>'+t('volume')+'<input id="volume" type="range" min="0" max="1" step=".01" value="'+config.volume+'"></label><label>'+t('gentle')+'<input type="checkbox" id="gentle" '+(config.gentle?'checked':'')+'></label><label>'+t('quality')+'<select id="quality">'+['auto','high','light'].map(id=>'<option value="'+id+'">'+t(id)+'</option>').join('')+'</select></label><label>'+t('camera')+'<select id="pc-camera"><option value="chase">'+t('chase')+'</option><option value="window">'+t('window')+'</option></select></label><div id="xr-options"></div><p>'+(tablet?t('touchHelp')+'</p><p>'+t('touchAim'):t('controls')+'</p><p>'+t('keys')+'</p><p>'+t('pad'))+'</p><div class="panel-actions">'+btn('full','fullscreen')+btn('reset','reset')+'<a class="btn" href="../../">'+t('back')+'</a></div>');
    $('pc-camera').value=config.camera;$('pc-camera').onchange=e=>{config.camera=e.target.value;write('settings',config);};
    $('quality').value=config.quality;$('quality').onchange=e=>{config.quality=e.target.value;resize();write('settings',config);};
    $('volume').oninput=e=>{config.volume=+e.target.value;audio.setVolume(config.volume);write('settings',config);};
    $('gentle').onchange=e=>{config.gentle=e.target.checked;write('settings',config);};
    $('full').hidden=tablet&&!document.fullscreenEnabled;
    $('full').onclick=full;$('reset').onclick=()=>{sheet('reset','reset',btn('confirm','confirm')+btn('keep','keep'),false);$('confirm').onclick=()=>{Object.assign(state,createState());for(const k of Object.keys(photos))delete photos[k];found=0;atlasUnlocked=false;write('observations-v1',[]);$('title-book').hidden=true;write('atlas-unlocked',false);write('collection',0);write('photos',photos);prevDepth=0;input.fast=false;save();start();};$('keep').onclick=openMenu;};
    observations.links($('sheet'),openMenu);
    document.dispatchEvent(new Event('earth-menu'));
  }
  function full(){if(document.fullscreenElement)document.exitFullscreen()?.catch(()=>{});else document.documentElement.requestFullscreen?.().catch(()=>{});}
  function qData(){const z=state.zone;return {question:plain(w.questions[z]),choices:w.choices[z].map(plain),result:plain(result)};}
  function openMemo(){
    const z=state.zone,done=!!(state.notes & (1<<z)),guessed=state.guesses[z]>=0;
    choices=[0,1,2];
    for(let i=2;i>0;i--){const j=Math.floor(Math.random()*(i+1));[choices[i],choices[j]]=[choices[j],choices[i]];}
    result=done?w.reasons[z]:guessed&&!hasSample(state)?w.waiting:'';
    sheet('memo','memo','<p>'+ruby(w.questions[z])+'</p><p>'+ruby(result||w.ask)+'</p>'+(!done&&(!guessed||hasSample(state))?choices.map(i=>'<button class="choice" data-index="'+i+'">'+ruby(w.choices[z][i])+'</button>').join(''):''));
    for(const b of $('sheet').querySelectorAll('.choice'))b.onclick=()=>answer(+b.dataset.index);
  }
  function answer(i){
    if(!Number.isInteger(i)||i<0||i>2||(panel!=='memo'&&!renderer.xr?.isPresenting))return;
    const z=state.zone;state.guesses[z]=i;
    if(!hasSample(state)){save();close();notify('noteSaved');return;}
    if(i===w.answers[z]){state.notes|=1<<z;result=w.reasons[z];openMemo();}
    else {openMemo();result=w.retry;$('sheet').querySelectorAll('p')[1].innerHTML=t('retry');}
    save();
  }
  let lampBearing=-55;
  const ot=key=>ruby(observationText[key]);
  function openFossilLamp(back=null,saved={}){
    if(Number.isFinite(saved.angle))lampBearing=Math.max(-82,Math.min(82,saved.angle));
    document.body.classList.remove('photo-active');
    sheet('fossil','fossilLamp','<p>'+t('lampHint')+'</p><label class="instrument-slider"><span>'+t('lampBearing')+'</span><input id="lamp-bearing" type="range" min="-82" max="82" step="1" value="'+lampBearing+'"><output>'+lampBearing+'°</output></label>'+
      '<div class="obs-actions"><button id="lamp-left">'+ot('leftLight')+'</button><button id="lamp-right">'+ot('rightLight')+'</button><div id="lamp-record"></div></div><small class="lamp-limit obs-sub">'+ot('lampModelLimit')+'</small>'+(back?btn('lamp-book','bookBack'):''));
    $('overlay').classList.add('fossil-inspection');
    const control=$('lamp-bearing');
    control.oninput=()=>{lampBearing=Number(control.value);control.nextElementSibling.textContent=lampBearing+'°';};
    for(const [id,bearing] of [['lamp-left',-65],['lamp-right',65]]){
      $(id).onclick=()=>{control.value=bearing;control.oninput();};
    }
    notebook.attach($('lamp-record'),()=>{
      // Render the exact selected lighting before copying the observation.
      frame(performance.now());
      const patch=document.createElement('canvas');patch.width=patch.height=32;
      const ctx=patch.getContext('2d');
      ctx.drawImage(canvas,canvas.width*.38,canvas.height*.29,canvas.width*.24,canvas.height*.24,0,0,32,32);
      const pixels=ctx.getImageData(0,0,32,32).data,values=[];
      for(let i=0;i<pixels.length;i+=4)values.push(.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2]);
      values.sort((a,b)=>a-b);
      const contrast=Math.round((values[921]-values[102])/255*100);
      return {kind:'lamp',settings:{angle:lampBearing},conditions:w.lampBearing+' '+lampBearing+'°',
        result:observationText.lampContrast+' '+contrast+' / 100',image:thumbnail(canvas)};
    });
    if(back)$('lamp-book').onclick=back;
  }
  function openLoupe(z,saved={},back=openBook){
    if(!Number.isInteger(z)||z<0||z>2||!(found & (1<<z)))return;
    sheet('loupe','loupe','<p>'+ruby(w.slideMaterials[z])+'</p><div class="slide-window"><canvas id="thin-section" width="360" height="360" aria-label="'+plain(w.slideMaterials[z])+'"></canvas><i aria-hidden="true"></i></div><p>'+t('slideHint')+'</p><label class="instrument-switch"><span>'+t('crossPolars')+'</span><input id="analyzer" type="checkbox" checked></label><label class="instrument-slider"><span>'+t('slideAngle')+'</span><input id="slide-angle" type="range" min="0" max="180" step="1" value="0"><output>0°</output></label><output id="grain-light"></output><p class="obs-sub">'+ot('grainModel')+'<br>'+ot('scopeModel')+'</p><div id="slide-record"></div>'+btn('loupe-book','bookBack'));
    const stage=$('slide-angle'),cross=$('analyzer'),slide=$('thin-section');
    if(Number.isFinite(saved.angle))stage.value=saved.angle;
    if(typeof saved.crossed==='boolean')cross.checked=saved.crossed;
    stage.nextElementSibling.textContent=stage.value+'°';
    attachLoupe(slide,z,stage,cross);
    let light=0;
    function meter(){
      const pixels=slide.getContext('2d').getImageData(178,178,5,5).data;
      let luma=0;
      for(let i=0;i<pixels.length;i+=4)luma+=.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2];
      light=Math.round(luma/(25*255)*100);
      $('grain-light').innerHTML=ot('readLight')+'　'+light+' / 100';
    }
    stage.addEventListener('input',meter);cross.addEventListener('change',meter);meter();
    notebook.attach($('slide-record'),()=>({kind:'loupe',settings:{zone:z,angle:Number(stage.value),crossed:cross.checked},
      conditions:w.zones[z]+' · '+stage.value+'° · '+observationText[cross.checked?'analyzerOn':'analyzerOff'],
      result:observationText.grainLight+' '+light+' / 100',image:thumbnail(slide)}));
    $('loupe-book').onclick=back;
  }
  function openBook(){
    let cards='';for(let z=0;z<6;z++){if(!(found&(1<<z)))continue;
      const f=facts.find(f=>f.id===zones[z].sampleId),photo=photos['s'+z];
      cards+='<article class="card">'+(photo?'<img src="'+photo+'" alt="">':'<span></span>')+'<div><strong>'+ruby(w.samples[z])+'</strong><br><small>'+f.value+'<br>'+f.summary+'</small><p>'+ruby(w.compares[z])+'</p>'+(f.certainty==='要確認'?t('unknown'):'')+(z===0?btn('book-lamp','fossilLamp','instrument-launch'):'')+(z<=2?'<button class="instrument-launch" data-slide="'+z+'">'+t('loupe')+'</button>':'')+'</div></article>';
    }
    const images=Object.keys(photos).filter(k=>k.startsWith('p')).map(k=>'<img class="thumb" src="'+photos[k]+'" alt="">').join('');
    sheet('book','book',(cards||'<p>'+t('empty')+'</p>')+'<h3>'+t('photos')+'</h3>'+(images||'<p>'+t('noPhoto')+'</p>')+'<h3>'+t('realDiff')+'</h3><p>'+t('diff1')+'</p><p>'+t('diff2')+'</p><p>'+t('diff3')+'</p>');
    observations.links($('sheet'),openBook);
    if($('book-lamp'))$('book-lamp').onclick=()=>openFossilLamp(openBook);
    for(const control of $('sheet').querySelectorAll('[data-slide]'))control.onclick=()=>openLoupe(Number(control.dataset.slide));

  }
  function capture(key){pendingSnap=key||'p'+state.zone;if(!renderer.xr?.isPresenting&&window.earthReady)saveShot();}
  const photoCanvas=document.createElement('canvas');photoCanvas.width=540;const photoContext=photoCanvas.getContext('2d');
  function saveShot(){
    const key=pendingSnap;pendingSnap='';
    photoCanvas.height=Math.min(720,Math.round(540*canvas.height/Math.max(1,canvas.width)));
    photoContext.drawImage(canvas,0,0,540,photoCanvas.height);
    if(panel==='photo'){
      const overlay=document.createElement('canvas');overlay.width=540;overlay.height=photoCanvas.height;
      const ui=overlay.getContext('2d'),cx=540*.46,cy=overlay.height*.48,radius=Math.max(cx,cy);
      ui.filter='blur('+(2-focus*1.8)+'px)';ui.drawImage(canvas,0,0,540,overlay.height);ui.filter='none';
      const iris=ui.createRadialGradient(cx,cy,radius*(.34+focus*.21),cx,cy,radius);iris.addColorStop(0,'transparent');iris.addColorStop(1,'black');
      ui.globalCompositeOperation='destination-in';ui.fillStyle=iris;ui.fillRect(0,0,540,overlay.height);photoContext.drawImage(overlay,0,0);
    }
    photos[key]=photoCanvas.toDataURL('image/jpeg',.76);
    if(write('photos',photos)&&key[0]==='p'){audio.play('photo');notify('saved');}
  }
  function photo(){if(panel==='photo'){capture();return;}
    document.body.classList.add('photo-active');document.body.style.setProperty('--lens-radius','34%');document.body.style.setProperty('--lens-blur','2px');angle=focus=0;sheet('photo','photo','<label>'+t('angle')+'<input id="angle" type="range" min="-1" max="1" step=".01" value="0"></label><label>'+t('focus')+'<input id="focus" type="range" min="-1" max="1" step=".01" value="0"></label><div class="panel-actions">'+btn('snap','snap','primary')+(state.zone===0?btn('photo-lamp','fossilLamp'):'')+'</div>');
    if($('photo-lamp'))$('photo-lamp').onclick=()=>openFossilLamp();
    $('angle').oninput=e=>{angle=+e.target.value;};$('focus').oninput=e=>{focus=+e.target.value;document.body.style.setProperty('--lens-radius',(34+focus*21)+'%');document.body.style.setProperty('--lens-blur',(2-focus*1.8)+'px');};$('snap').onclick=()=>capture();
  }
  function sonar(){if(panel||state.returning||state.finished)return;scan(state);lastEcho=0;audio.play('sonar');notify('scanning');}
  function sample(image){if(panel||state.returning||state.finished)return;if(!collect(state)){notify(hasSample(state)?'sampled':state.scanAge>=0?'scanning':'firstScan');return;}
    found|=1<<state.zone;write('collection',found);if(typeof image==='string'&&image.startsWith('data:image/jpeg;base64,')){photos['s'+state.zone]=image;write('photos',photos);}else capture('s'+state.zone);audio.play('collect');notify('sampled');save();
    if(state.guesses[state.zone]===w.answers[state.zone])state.notes|=1<<state.zone;
    openMemo();save();
  }
  function inspect(){if(!state.echo||hasSample(state))sonar();else sample();}
  function changeTool(){state.tool=state.tool==='cool'?'armor':'cool';audio.play(state.tool);save();hud();}
  function boost(){input.fast=!input.fast;audio.play('boost');hud();}
  function ending(){if(!atlasUnlocked){atlasUnlocked=true;write('atlas-unlocked',true);}sheet('ending','endTitle','<p>'+t('endText')+'</p><div class="panel-actions">'+btn('endbook','endBook')+btn('again','start')+'<a class="btn" href="../../">'+t('back')+'</a></div>',false);observations.links($('sheet'),ending,'ending');$('endbook').onclick=openBook;$('again').onclick=start;}
  let returnStage=-1;
  const scope=$('trace').getContext('2d');
  function trace(){
    const age=state.scanAge,liquid=state.zone===4,arrival=.55+state.zone*.09;
    $('echograph').hidden=age<0||panel!=='';if($('echograph').hidden)return;
    scope.clearRect(0,0,246,56);scope.lineWidth=1;scope.strokeStyle='#718b7e';
    for(let i=0;i<2;i++){const y=13+i*28;scope.beginPath();scope.moveTo(19,y);scope.lineTo(246,y);scope.stroke();scope.fillStyle='#f3d998';scope.fillText(i?'S':'P',3,y+4);
      scope.beginPath();scope.strokeStyle=i?'#aad6cb':'#ecca8c';scope.lineWidth=1.6;
      for(let x=0;x<Math.min(222,age*78);x++){const secs=x/78,lead=secs-(arrival*(i?1.42:1));const a=lead<0||liquid&&i?0:Math.sin(lead*(i?47:66))*Math.exp(-lead*5.2)*12;
      if(!x)scope.moveTo(19,y);else scope.lineTo(19+x,y+a);}scope.stroke();
    }
  }
  function hud(){
    coreWindow.hidden=state.zone!==4||state.returning||!!panel;
    const z=state.zone;if(lastZone!==z){$('zone').innerHTML=ruby(w.zones[z]);$('layer').textContent='STRATUM　'+String(z+1).padStart(2,'0')+' / 06';$('forecast').innerHTML=zones[z].prediction?t('forecast'):'';lastZone=z;}
    $('depth').textContent=state.depth<10?state.depth.toFixed(2):fmt.format(state.depth);
    $('temp').textContent='≈'+temperature(state)+'°C';$('pressure').textContent='≈'+pressure(state).toFixed(2)+' GPa';
    $('marker').style.left=(100*state.depth/6371)+'%';
    const dp=34-(1-state.depth/6371)*21.21;$('probe').setAttribute('cx',dp);$('probe').setAttribute('cy',dp);trace();
    $('ascent').hidden=!state.returning;
    if(state.returning){const stage=Math.min(3,Math.floor((1-state.depth/6371)*4));if(stage!==returnStage){returnStage=stage;$('ascent').innerHTML=diagram(stage)+'<p>'+ruby(w.returnLines[stage])+'</p>';}}
    else returnStage=-1;
    $('compare').innerHTML=state.depth<12?t('school')+' × '+fmt.format(state.depth*40):t('route')+' × '+fmt.format(state.depth/400);
    $('tool').innerHTML=t(state.tool);$('fast').setAttribute('aria-pressed',String(input.fast));
    const now=performance.now();if(now>toastUntil){let msg=state.returning?'':state.heat>.57?w[neededTool(state)==='cool'?'needCool':'needArmor']:position(state)>=.92&&!hasSample(state)?w.gate:state.echo&&!hasSample(state)?w.ready:'';
      $('toast').hidden=!msg;if(msg)$('toast').innerHTML=ruby(msg);}
    if(p.has('debug')){const r=renderer.info.render;$('debug').querySelector('output').textContent=Math.round(fps)+' fps  '+r.calls+' draws  '+r.triangles+' tris  '+(position(state)*100).toFixed(0)+'% / gate 94%  ';}
  }
  const actions={start,close,drive:n=>{xrDrive=n;},steer:(x,y)=>{tiltX=x;tiltY=y;},sonar,collect:sample,photo,openMemo,capture:image=>{if(typeof image==='string'&&image.startsWith('data:image/jpeg;base64,')){photos['p'+state.zone]=image;write('photos',photos);audio.play('photo');}else capture();},menu:openMenu,switchTool:changeTool,fast:boost,answer,getQuestion:qData,getPanel:()=>panel,inspect};
  const xr=await installXR({view,canvas,state,actions,button:$('vr')});
  $('start').onclick=start;$('specimen').onclick=sample;
  for(const [id,fn] of Object.entries({menu:openMenu,book:openBook,memo:openMemo,photo,scan:sonar,collect:sample,tool:changeTool,fast:boost}))$(id).onclick=fn;
  function steer(e){tiltX=(e.clientX/innerWidth-.5)*2;tiltY=(e.clientY/innerHeight-.5)*2;}
  let pressedAt=0, pressX=0,pressY=0,dragged=false;
  canvas.onpointerdown=e=>{
    if(!started||panel||e.button!==0||activePointer!==null)return;
    activePointer=e.pointerId;pointer=1;pressedAt=performance.now();
    pressX=e.clientX;pressY=e.clientY;dragged=false;
    if(e.pointerType!=='touch')steer(e);
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove=e=>{
    if(e.pointerId!==activePointer)return;
    if(e.pointerType==='touch'){
      const dx=e.clientX-pressX,dy=e.clientY-pressY;
      dragged ||= Math.hypot(dx,dy)>10;
      tiltX=Math.max(-1,Math.min(1,dx/80));tiltY=Math.max(-1,Math.min(1,dy/80));
    }else steer(e);
  };
  function lift(e,inspectTap){
    if(e.pointerId!==activePointer)return;
    const tap=inspectTap&&!dragged&&performance.now()-pressedAt<270;
    activePointer=null;pointer=0;
    if(e.pointerType==='touch')tiltX=tiltY=0;
    if(tap)inspect();
  }
  canvas.onpointerup=e=>lift(e,true);
  canvas.onpointercancel=canvas.onlostpointercapture=e=>lift(e,false);
  function pauseInput(){
    activePointer=null;pointer=keyDrive=padDrive=xrDrive=tiltX=tiltY=0;
    setCruise(false);
  }
  window.addEventListener('blur',pauseInput);
  document.addEventListener('visibilitychange',()=>{if(document.hidden){pauseInput();save();}});
  window.addEventListener('keydown',e=>{if(!started||e.target.matches('input,select'))return;if(['ArrowUp',' '].includes(e.key))e.preventDefault();if(e.key==='Escape'&&!e.repeat){panel?close():openMenu();return;}if(panel)return;
    if(['w','W','ArrowUp',' '].includes(e.key))keyDrive=1;
    if(e.repeat)return;switch(e.key.toLowerCase()){case'f':full();break;case'e':inspect();break;case'q':changeTool();break;case'p':photo();break;case'r':boost();break;case'm':openMemo();break;case'b':openBook();break;case'arrowleft':case'a':tiltX=-1;break;case'arrowright':case'd':tiltX=1;break;}
  });
  window.addEventListener('keyup',e=>{if(['w','W','ArrowUp',' '].includes(e.key))keyDrive=0;if(['a','d','ArrowLeft','ArrowRight'].includes(e.key))tiltX=0;});
  window.addEventListener('pagehide',save);
  function setReview(zone=1,framing='wide',time=12){
    state.zone=Math.min(5,Math.max(0,Number(zone)-1));state.depth=BOUNDS[state.zone]+(BOUNDS[state.zone+1]-BOUNDS[state.zone])*.36;prevDepth=state.depth;
    shot=framing;reviewTime=time;reviewFrozen=true;panel='';started=true;$('cover').hidden=$('overlay').hidden=true;$('ui').hidden=false;hud();
  }
  window.earthReview=setReview;
  if(review)setReview(p.get('zone')||1,p.get('shot')||'wide',12);
  if(p.has('debug')){$('debug').hidden=false;$('jump').innerHTML=zones.map(z=>'<option value="'+z.id+'">'+z.id+'</option>').join('');$('jump').onchange=e=>{setReview(e.target.value,null,12);reviewFrozen=false;};}
  const recordFrame=p.get('debug')==='1'
    ? await (await import('./frame-profiler.js')).installProfiler({renderer,state,xr,panel:$('debug')})
    : null;
  const settings=document.createEvent('Event');settings.initEvent('earth-render-ready',false,false);
  function frame(ms,xrFrame){
    renderer.info.reset();
    const dt=lastTime?Math.min(.5,(ms-lastTime)/1000):0;lastTime=ms;
    if(dt>0)fps+=(1/dt-fps)*.07;
    if(!renderer.xr?.isPresenting && started&&!reviewFrozen&&!panel&&config.quality==='auto'){
      over=dt>0&&dt<1/(60*.99)?over+dt:0;under=dt>.01755?under+dt:0;
      if(under>.8&&scaleIndex<2){scaleIndex++;resize();under=0;}
      if(over>3&&scaleIndex>0){scaleIndex--;resize();over=0;}
    }
    if(!reviewFrozen&&!renderer.xr?.isPresenting){
      const pads=navigator.getGamepads?.(),gp=pads?.[0];
      padDrive=0;
      if(gp){
        let mask=0;for(let i=0;i<Math.min(gp.buttons.length,16);i++)if(gp.buttons[i].pressed)mask|=1<<i;
        const edge=mask&~padMask;padMask=mask;
        if(!started || panel){
          const axis=Math.abs(gp.axes[1])>.55?Math.sign(gp.axes[1]):0;
          const step=(edge&(1<<13))?1:(edge&(1<<12))?-1:axis!==stickNav?axis:0;stickNav=axis;
          const container=started?$('sheet'):$('cover');
          if(step){const buttons=Array.from(container.querySelectorAll('button:not([hidden]),a,input,select'));
            const idx=buttons.indexOf(document.activeElement);buttons[(idx+step+buttons.length)%buttons.length]?.focus();}
          if(edge&1){const focused=container.contains(document.activeElement)?document.activeElement:null;
            (focused||container.querySelector('button:not([hidden]),a'))?.click();}
          if((edge&2)&&panel)close();
        } else {
          padDrive=Math.max(0,-(gp.axes[1]||0));if(Math.abs(gp.axes[0])>.12)tiltX=gp.axes[0];
          if(edge&1)inspect();if(edge&2)changeTool();if(edge&4)boost();if(edge&8)photo();
          if(edge&(1<<9))openMenu();if(edge&(1<<8))openBook();
        }
      }
    }
    if(started&&!panel&&!reviewFrozen){
      const z=state.zone,d=state.depth,ret=state.returning;
      input.drive=Math.max(xrDrive,pointer,keyDrive,padDrive,Number(cruising));acc+=dt;
      while(acc>=STEP){
        prevDepth=state.depth;prevSpeed=state.speed;tick(state,input);acc-=STEP;
        if(!ret&&z!==state.zone){prevDepth=state.depth;acc=0;break;}
      }
      if(!ret&&state.returning)audio.play('finish');
      if(!state.returning&&!state.finished&&z!==state.zone){audio.play('zone');openMemo();save();}
      if(state.echo&&!lastEcho){audio.play('echo');notify(state.zone===4?'echoLiquid':'echoSolid');}
      lastEcho=state.echo;if(state.setback&&!previousHeat){audio.play('warn');notify('hot');}previousHeat=state.setback;
      if(!ret && d<12&&state.depth>=12)notify('hole');if(!ret && d<150&&state.depth>=150)notify('diamond');
      if(!restShown&&state.elapsed>=900){restShown=true;notify('rest');}
      if(state.finished){audio.play('finish');ending();save();}
      if((saveTime+=dt)>=4){saveTime=0;save();}
    }
    if(!panel||!started)visualIdle+=dt;
    angleX+=(tiltX-angleX)*(1-Math.exp(-dt*4));angleY+=(tiltY-angleY)*(1-Math.exp(-dt*4));
    viewState.zone=state.zone;viewState.depth=prevDepth+(state.depth-prevDepth)*(acc/STEP);
    viewState.time=reviewFrozen?reviewTime:visualIdle;viewState.speed=reviewFrozen?.35:prevSpeed+(state.speed-prevSpeed)*(acc/STEP);
    viewState.steerX=angleX;viewState.steerY=angleY;viewState.sonar=state.scanAge<0?-1:Math.min(1,state.scanAge/2.6);
    viewState.focus=panel==='photo'?focus:0;viewState.angle=panel==='photo'?angle:0;viewState.gentle=config.gentle;viewState.shot=shot;
    viewState.lampBearing=panel==='fossil'?lampBearing:null;
    if(panel==='fossil'){viewState.zone=0;viewState.depth=0;viewState.shot='fossil';}

    if(!xr?.frame?.(ms,dt,xrFrame)){
      cabin.group.visible=started&&config.camera==='window'&&!shot&&panel!=='photo'&&panel!=='fossil';view.craft.visible=!cabin.group.visible;
      view.update(viewState);
      if(cabin.group.visible){
        view.camera.position.set(-.62+angleX*.55,-.39+angleY*.34,1.45);
        view.camera.lookAt(.45+angleX*1.3,-.58+angleY,-5);
        view.camera.fov=62;view.camera.updateProjectionMatrix();
        cabin.group.scale.set(view.camera.aspect*.59,.90,1);cabin.vignette.material.uniforms.opacity.value=.18*state.speed;
      }
      if(view.draw)view.draw();else renderer.render(view.scene,view.camera);
    }
    const mark=$('specimen');mark.hidden=!started||!!panel||!state.echo||hasSample(state)||state.returning||renderer.xr?.isPresenting;
    if(!mark.hidden){
      const obj=state.zone===0?view.earth.fossil:view.earth.sample;
      obj.getWorldPosition(landmark);landmark.project(view.camera);
      mark.style.left=Math.max(8,Math.min(90,(landmark.x+1)*50))+'%';mark.style.top=Math.max(15,Math.min(73,(1-landmark.y)*50))+'%';
    }
    if(pendingSnap)saveShot();
    if((hudTime+=dt)>.12||!window.earthReady){
      hudTime=0;hud();soundState.zone=state.zone;soundState.depth=state.depth;soundState.speed=panel?0:state.speed;soundState.heat=state.heat;soundState.panel=!!panel;soundState.text=!!panel||!$('toast').hidden;soundState.sonar=state.scanAge;audio.update(soundState);
    }
    if(!window.earthReady){window.earthReady=true;document.dispatchEvent(settings);}
  }
  if(review){window.earthView=view;window.renderReview=(z,v,t)=>{renderer.setAnimationLoop(null);setReview(z,v,t);frame(performance.now());return renderer.info.render;};}
  hud();
  // Only RAF callbacks enter the timing log; photo/review redraws are excluded.
  renderer.setAnimationLoop(recordFrame?(ms,xrFrame)=>{frame(ms,xrFrame);recordFrame(ms,xrFrame);}:frame);
}
main().catch(failure);
