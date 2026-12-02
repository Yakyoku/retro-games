import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {aggregate,independentReview} from '../tools/build-progress.js';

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


test('the published independent review survives rebuilding the progress page',()=>{
 const data=JSON.parse(readFileSync(new URL('../progress/progress.json',import.meta.url)));
 const page=readFileSync(new URL('../progress/index.html',import.meta.url),'utf8');
 const section=independentReview(data.independentReview);
 // SHA-256 of the independently authored section retrieved from production on December 2.
 assert.equal(createHash('sha256').update(section).digest('hex'),
  'a1dfa110792af436a7faf4156b237d3d064726f0248ac2b367c6f4c0ea431eb0');
 assert.ok(page.includes(section));
 assert.deepEqual(data.independentReview.scores.map(item=>item.score),[8,6,8,8,8,6]);
});
