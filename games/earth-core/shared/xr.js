import * as T from 'three';
import {makeModel,makeCockpit} from './xr/model.js';
import {makePanel} from './xr/panel.js';
import {snapTurn,immersiveSupported} from './xr/math.js';
import {temperature,pressure,hasSample} from './game-core.js';

export function installXR({view,state,actions,button}) {
  const renderer=view.renderer;
  let requestedHz=null,rateRequestStatus='not-requested';
  let session=null,resources=null,strings=null,pending=false;
  let mode=0,menu=false,selection=0,question=false,rest=false,align=true;
  let stickHeld=false,selectHeld=false,bHeld=false,xHeld=false;
  let recent='',expiry=0,menuSince=0,lastPanel=0,lastZone=-1,startedAt=0,zoom=1,yaw=0;
  let slow=0,headroom=0,foveation=.42,spinSpeed=0,zoomSpeed=0;
  let order=[0,1,2];
  let viewState={zone:0,depth:0,time:0,speed:0,steerX:0,steerY:0,sonar:-1,focus:.5,angle:0,gentle:true};
  const head=new T.Vector3(), heading=new T.Euler(0,0,0,'YXZ');
  function loadResources(){
    if(resources)return resources;
    const scene=new T.Scene();scene.background=new T.Color(0x111b22);
    scene.add(new T.HemisphereLight(0xfff2d4,0x6a798e,2.3));
    const light=new T.DirectionalLight(0xffecd5,2.6); light.position.set(-2,3,2);scene.add(light);
    const model=makeModel();const anchor=new T.Group();anchor.add(model.root);scene.add(anchor);
    model.root.position.set(0,.025,-1.2);
    const rig=new T.Group(),camera=new T.PerspectiveCamera(65,1,.035,80);
    rig.add(camera);scene.add(rig);
    const cockpit=makeCockpit(),hud=makePanel();
    camera.add(cockpit.group,hud.panel);
    return resources={scene,model,anchor,rig,camera,cockpit,hud};
  }
  function refreshModes(){
    const holder=document.querySelector('#xr-options');
    if(!holder||!strings)return;
    holder.replaceChildren();
    strings.modes.forEach((label,i)=>{
      const choice=document.createElement('button');choice.textContent=label;
      choice.setAttribute('aria-pressed',String(mode===i));
      choice.onclick=()=>{changeMode(i);refreshModes();};holder.append(choice);
    });
  }
  document.addEventListener('earth-menu',refreshModes);
  function changeMode(i){mode=i;align=true;stickHeld=false;lastPanel=0;}
  function pulse(input,strength=.3,ms=65){
    const p=input?.gamepad?.hapticActuators?.[0]?.pulse(strength,ms);
    p?.catch?.(()=>{});
  }
  function note(text,t){recent=text;expiry=t+2400;}
  function resetDrive(){actions.drive(0);}
  function closeXR(){
    resetDrive();session=null;pending=false;resources?.rig.removeFromParent();
    if(resources)resources.scene.add(resources.rig);
    if(view.craft)view.craft.visible=true;
    menu=false;question=false;rest=false;recent='';lastZone=-1;zoom=1;
    refreshModes();
  }
  function fail(error){
    const el=document.createElement('pre');el.setAttribute('role','alert');
    el.style.cssText='position:fixed;inset:10%;z-index:9999;background:#17232b;color:white;overflow:auto;white-space:pre-wrap;padding:18px';
    el.textContent=error.stack||String(error);el.onclick=()=>el.remove();document.body.append(el);
  }
  async function enter(){
    if(session||pending)return;pending=true;
    try{
      // requestSession must execute in the initiating button's activation.
      const active=await navigator.xr.requestSession('immersive-vr',{optionalFeatures:['local-floor','layers']});
      requestedHz=null;rateRequestStatus='not-requested';
      session=active;active.addEventListener('end',closeXR,{once:true});
      loadResources();
      renderer.xr.enabled=true;renderer.xr.setReferenceSpaceType('local');
      renderer.xr.setFramebufferScaleFactor(1);renderer.xr.setFoveation(foveation);
      await renderer.xr.setSession(active);
      requestedHz=null;rateRequestStatus='unsupported';
      if(active.supportedFrameRates?.includes(90)&&typeof active.updateTargetFrameRate==='function'){
        requestedHz=90;rateRequestStatus='pending';
        try{await active.updateTargetFrameRate(90);rateRequestStatus='accepted';}
        catch{rateRequestStatus='rejected';}
      }
      actions.start();align=true;lastPanel=0;startedAt=performance.now();rest=false;pending=false;
    }catch(e){if(session)await session.end().catch(()=>{});pending=false;fail(e);}
  }
  async function prepare(){
    if(!button||!await immersiveSupported(globalThis.navigator))return;
    const response=await fetch(new URL('./text/xr.json',import.meta.url));
    if(!response.ok)throw Error('XR text unavailable');
    strings=await response.json();button.hidden=false;button.onclick=enter;refreshModes();
  }
  prepare().catch(fail);
  function snapshot(){
    const r=resources, size=480;
    const target=new T.WebGLRenderTarget(size,size);
    target.texture.colorSpace=T.SRGBColorSpace;
    const lens=new T.PerspectiveCamera(74,1,.035,80);
    r.camera.getWorldPosition(lens.position);r.camera.getWorldQuaternion(lens.quaternion);
    const pixels=new Uint8Array(size*size*4);
    const original=renderer.getRenderTarget(), originalXR=renderer.xr.enabled;
    try{
      r.hud.panel.visible=false;renderer.xr.enabled=false;
      renderer.setRenderTarget(target);renderer.render(mode===0?r.scene:view.scene,lens);
      renderer.readRenderTargetPixels(target,0,0,size,size,pixels);
    }finally{
      renderer.setRenderTarget(original);renderer.xr.enabled=originalXR;r.hud.panel.visible=true;target.dispose();
    }
    const cv=document.createElement('canvas');cv.width=size;cv.height=size;
    const ctx=cv.getContext('2d'),data=ctx.createImageData(size,size);
    for(let y=0;y<size;y++) data.data.set(pixels.subarray(y*size*4,(y+1)*size*4),(size-1-y)*size*4);
    ctx.putImageData(data,0,0);
    return cv.toDataURL('image/jpeg',.8);
  }
  function ask(){
    question=true;menu=false;order=[0,1,2];selection=0;
    for(let i=order.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[order[i],order[j]]=[order[j],order[i]];}
  }
  function activate(input,t){
    if(rest){rest=false;startedAt=t;pulse(input);return;}
    if(question){
      if(!(state.notes&(1<<state.zone)))actions.answer(order[selection]);
      const q=actions.getQuestion();note(q.result||'',t);
      if(hasSample(state)&&!(state.notes&(1<<state.zone))){ask();pulse(input);return;}
      question=false;menu=false;actions.close();pulse(input);return;
    }
    if(menu){
      switch(selection){
        case 1:changeMode(1-mode);break;
        case 2:actions.capture(snapshot());note(strings.photo,t);break;
        case 3:actions.switchTool();break;
        case 4:actions.fast();break;
        case 5:
          actions.openMemo?.();ask();pulse(input);return;
        case 6:session.end().catch(fail);return;
      }
      menu=false;actions.close();pulse(input);return;
    }
    if(state.finished){actions.start();return;}
    if(state.echo&&!hasSample(state)){actions.collect(snapshot());note(strings.sample,t);pulse(input,.56,100);}
    else{actions.sonar();note(strings.scanning,t);pulse(input,.16,42);}
  }
  function inputFrame(t,dt){
    let throttle=0;
    for(const input of session.inputSources){
      const pad=input.gamepad;if(!pad)continue;
      const stickX=pad.axes[2]||0,stickY=pad.axes[3]||0;
      if(input.handedness==='left'){
        const x=Boolean(pad.buttons[4]?.pressed);
        if(x&&!xHeld)align=true;xHeld=x;
        throttle=Math.max(0,-stickY-.12)/.88;
      }
      if(input.handedness!=='right')continue;
      const b=Boolean(pad.buttons[5]?.pressed),trigger=Boolean(pad.buttons[0]?.pressed);
      if(b&&!bHeld){menu=!menu;question=false;selection=0;menuSince=t;actions.close();pulse(input,.18);}
      bHeld=b;
      if(menu||question){
        if(Math.abs(stickY)>.68&&!stickHeld){const length=question?3:strings.menu.length;selection=(selection+Math.sign(stickY)+length)%length;stickHeld=true;pulse(input,.13,24);}
        if(Math.abs(stickY)<.33)stickHeld=false;
      }else if(mode===0){
        const ease=1-Math.exp(-6*dt);
        spinSpeed+=(stickX*Math.abs(stickX)*.84-spinSpeed)*ease;
        zoomSpeed+=(-stickY*.35-zoomSpeed)*ease;
        resources.model.globe.rotation.y+=spinSpeed*dt;
        zoom=T.MathUtils.clamp(zoom+zoomSpeed*dt,.66,1.13);
      }else{
        const turn=snapTurn(stickX,stickHeld);
        if(turn){yaw+=turn;stickHeld=true;}
        if(Math.abs(stickX)<.33)stickHeld=false;
      }
      if(trigger&&!selectHeld&&t-menuSince>140)activate(input,t);selectHeld=trigger;
    }
    actions.drive(menu||question||rest?0:throttle);
  }
  function drawHud(t){
    const {hud}=resources;
    const modeName=strings.modes[mode], tool=strings[state.tool];
    const q=question?actions.getQuestion():null;
    if(rest){hud.paint('15 MIN',strings.break,strings.back,'');return;}
    if(q){
      const done=!!(state.notes&(1<<state.zone));
      hud.paint('MEMO',done?q.result:q.question,done?strings.back:'› '+q.choices[order[selection]],done?'':strings.menuControl);return;
    }
    if(menu){hud.paint('MENU   /   '+modeName,'› '+strings.menu[selection],String(selection+1).padStart(2,'0')+' / 07',strings.menuControl);return;}
    const zone=strings.zones[state.zone],science=state.zone>=2?strings.scientific:strings.controls2;
    const message=state.returning?strings.ascent[state.zone]:t<expiry?recent:(state.echo&&!hasSample(state)?strings.activeEcho:strings.controls);
    const label=state.finished?strings.end:state.returning?strings.home:zone+'   /   '+tool;
    hud.paint(label,Math.round(state.depth)+' km     '+temperature(state)+' °C     '+pressure(state).toFixed(1)+' GPa',science,message);
  }
  function frame(t,dt,frame){
    if(!session||!frame||!renderer.xr.isPresenting)return false;
    const r=resources;if(!r||!strings)return false;
    const pose=frame.getViewerPose(renderer.xr.getReferenceSpace());if(!pose)return true;
    if(align){
      head.set(pose.transform.position.x,pose.transform.position.y,pose.transform.position.z);
      const q=pose.transform.orientation; heading.setFromQuaternion(r.camera.quaternion.set(q.x,q.y,q.z,q.w),'YXZ');
      r.anchor.position.copy(head);r.anchor.rotation.y=heading.y;
      yaw=-heading.y;r.model.globe.rotation.y=-.48;align=false;
    }
    if(t-startedAt>=900000)rest=true;
    if(!menu&&!question&&actions.getPanel()==='memo')ask();
    inputFrame(t,dt);
    const target=1/(session.frameRate||90);
    slow=dt>target*1.14?slow+dt:0;headroom=dt<target*1.05?headroom+dt:0;
    if(slow>1||headroom>4){
      foveation=T.MathUtils.clamp(foveation+(slow>1?.1:-.05),.24,1);
      renderer.xr.setFoveation(foveation);slow=0;headroom=0;
    }
    r.cockpit.group.visible=mode===1;
    if(mode===0){
      if(r.rig.parent!==r.scene)r.scene.add(r.rig);
      r.rig.position.set(0,0,0);r.rig.rotation.y=0;
      r.model.root.scale.setScalar(zoom);r.model.update(state.depth,t*.001);
    }else{
      viewState.zone=state.zone;viewState.depth=state.depth;viewState.time=t*.001;viewState.speed=state.speed;
      viewState.sonar=state.scanAge<0?-1:Math.min(1,state.scanAge/3);
      view.update(viewState);view.craft.visible=false;
      if(r.rig.parent!==view.scene)view.scene.add(r.rig);
      r.rig.rotation.y=yaw;
      r.rig.position.set(-head.x*Math.cos(yaw)-head.z*Math.sin(yaw),.48-head.y,2.6+head.x*Math.sin(yaw)-head.z*Math.cos(yaw));
      r.cockpit.vignette.material.uniforms.opacity.value=.52*state.speed;
    }
    const raised=rest||menu||question;
    r.hud.panel.position.set(0,raised?-.01:-.52,-1.05);r.hud.panel.rotation.x=raised?0:-.28;
    if(t-lastPanel>100||lastZone!==state.zone){drawHud(t);lastPanel=t;lastZone=state.zone;}
    renderer.render(mode===0?r.scene:view.scene,r.camera);
    return true;
  }
  return {frame,get displayMode(){return mode===0?'diorama':'cockpit';},get requestedHz(){return requestedHz;},get rateRequestStatus(){return rateRequestStatus;}};
}
