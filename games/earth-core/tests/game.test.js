import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createState,scan,collect,tick,serialize,restore,hasSample,neededTool,STOPS,BOUNDS} from '../shared/game-core.js';
const json=p=>JSON.parse(readFileSync(new URL('../shared/'+p,import.meta.url)));
test('六つの採取地点を巡って中心から帰還する。通常航行は約16分',()=>{
 const s=createState(),input={drive:1};
 const seen=new Set();
 for(let i=0;i<120*1200&&!s.finished;i++){
   if(!s.returning&&!seen.has(s.zone)){scan(s);seen.add(s.zone);}
   if(s.echo&&!hasSample(s))assert.ok(collect(s));
   s.tool=neededTool(s);tick(s,input);
 }
 assert.equal(seen.size,6);assert.equal(s.samples,63);assert.equal(s.depth,0);assert.equal(s.finished,true);assert.ok(s.elapsed>=900&&s.elapsed<=1200);
});
test('ソナーの往復より前に採取できず、未採取では境界の前で止まる',()=>{
 const s=createState(),input={drive:1,fast:true};
 for(let i=0;i<4000;i++)tick(s,input);
 assert.equal(s.zone,0);assert.ok(s.depth<=2.83);assert.equal(collect(s),false);
 scan(s);for(let i=0;i<120;i++)tick(s,input);
 assert.equal(collect(s),true);assert.equal(collect(s),false);
 for(let i=0;i<400;i++)tick(s,input);assert.equal(s.zone,1);
 s.guesses[1]=2;s.notes=1;
 const saved=restore(serialize(s));assert.equal(serialize(saved),serialize(s));assert.equal(restore('broken').depth,0);
});
test('描画の頻度にかかわらず同じ120Hz入力列で同じ状態になる',()=>{
 const a=createState(),b=createState(),input={drive:1};
 for(let i=0;i<1500;i++)tick(a,input);
 for(let frame=0;frame<250;frame++)for(let n=0;n<6;n++)tick(b,input);
 assert.deepEqual(a,b);
});
test('ゾーンと採取データ、数値の区間に矛盾がない',()=>{
 const zones=json('zones/zones.json'),facts=json('facts/facts.json');
 assert.equal(zones.length,STOPS.length);
 for(const [i,z] of zones.entries()){assert.equal(z.startKm,BOUNDS[i]);assert.equal(z.endKm,BOUNDS[i+1]);assert.ok(facts.find(f=>f.id===z.sampleId));}
 for(const f of facts){for(const key of ['id','name','reading','value','role','summary','source','url'])assert.ok(f[key]);assert.ok(['確実','要確認'].includes(f.certainty));}
});
test('操縦席と図鑑の漢字にはすべて読みがある',()=>{
 const walk=v=>{if(typeof v==='string'){
   const bare=v.replace(/\{[^{}|]+\|[ぁ-ゖァ-ヺー]+\}/gu,'');assert.doesNotMatch(bare,/\p{Script=Han}/u);
 }else if(v&&typeof v==='object')Object.values(v).forEach(walk);};
 for(const file of readdirSync(new URL('../shared/text/',import.meta.url))){
   if(file.endsWith('.json'))walk(json('text/'+file));
 }
});
