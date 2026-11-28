import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {aggregate} from '../tools/build-progress.js';

test('progress weights credit only inspected, published work',()=>{
 const raw=JSON.parse(readFileSync(new URL('../progress/progress.json',import.meta.url)));
 assert.equal(raw.zones.length,6);
 assert.equal(raw.items.filter(i=>/^zone[1-6]$/.test(i.id)).length,6);
 const current=aggregate(raw);
 assert.ok(current.percent>=0 && current.percent<=100);
 const sample={updatedAt:raw.updatedAt,items:[
 {id:'a',weight:1,status:'作業中'},
 {id:'b',weight:3,status:'できた（実機未確認）'},
 {id:'c',weight:2,status:'完了（実機で確認済み）'},
 {id:'d',weight:4,status:'後回し',reason:'検証待ち'}]};
 assert.deepEqual(aggregate(sample),{percent:50,verified:20,unverified:30});
 assert.throws(()=>aggregate({...sample,items:[...sample.items,sample.items[0]]}));
});
