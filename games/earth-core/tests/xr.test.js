import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {edgeDepths,modelRadius,probePosition,snapTurn,immersiveSupported} from '../shared/xr/math.js';
import {BOUNDS} from '../shared/game-core.js';

test('the cutaway has a one-metre diameter and preserves geological thickness',()=>{
  assert.deepEqual(edgeDepths,BOUNDS);
  assert.equal(modelRadius(0),.5);
  assert.equal(modelRadius(6371),0);
  const crust=modelRadius(0)-modelRadius(40);
  assert.ok(Math.abs(crust-.5*40/6371)<1e-12);
  const p=new Vector3();
  for (const depth of edgeDepths){
    probePosition(depth,p);p.x+=.0007;p.z-=.0007;
    assert.ok(Math.abs(p.length()-modelRadius(depth))<1e-12);
    assert.ok(Math.abs(p.x-p.z)<1e-12);
  }
});
test('stick snap turn has a 30 degree step and neutral hysteresis',()=>{
  assert.equal(snapTurn(.81,false),-Math.PI/6);assert.equal(snapTurn(-.81,false),Math.PI/6);
  assert.equal(snapTurn(.8,true),0);assert.equal(snapTurn(.4,false),0);
});
test('XR capability check accepts missing, denied and supported WebXR',async()=>{
  assert.equal(await immersiveSupported({}),false);
  assert.equal(await immersiveSupported({xr:{isSessionSupported:()=>Promise.reject()}}),false);
  assert.equal(await immersiveSupported({xr:{isSessionSupported:(s)=>s==='immersive-vr'}}),true);
});
