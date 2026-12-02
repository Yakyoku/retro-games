import assert from 'node:assert/strict';
import test from 'node:test';
import {FrameSeries} from '../shared/frame-series.js';

test('unclamped callback intervals, nearest-rank tail and target/reference slot estimates',()=>{
  const s=new FrameSeries(5);
  for(const t of [0,10,20,30,50,1000])s.record(t,3,1,1200,600,600,600,600,600,30,9000,42,100);
  const r=s.report(72);
  assert.equal(r.sampleCount,5);assert.equal(r.durationMs,1000);
  assert.equal(r.p50Ms,10);assert.equal(r.p95Ms,950);assert.equal(r.meanCallbackHz,5);
  assert.equal(r.estimatedMissedReportedXRSlots,95);
  assert.equal(r.estimatedMissedGoalSlots,67);assert.equal(r.intervalsOver105PctOfGoal,2);
  assert.deepEqual(r.renderDimensions,[{buffer:[1200,600],views:[[600,600],[600,600]]}]);
});

test('capacity stops growth, duplicate and invalid timestamps stay out of samples',()=>{
  const s=new FrameSeries(2);
  for(const t of [100,NaN,99,100,116,140,160])s.record(t,1,0,3840,2160,0,0,0,0,40,300000,80,0);
  const r=s.report(60);
  assert.equal(r.sampleCount,2);assert.equal(r.invalidTimestamps,3);assert.equal(r.durationMs,40);
  assert.equal(r.estimatedMissedReportedXRSlots,null);
  assert.equal(r.p50Ms,16);assert.equal(r.p95Ms,24);
  assert.deepEqual(r.samples.map(s=>s[0]),[16,24]);assert.deepEqual(r.observedModes,['screen']);
  assert.equal(new FrameSeries().report(60).p50Ms,null);
});

test('segments preserve mode changes, render sizes and their own tail values',()=>{
  const s=new FrameSeries(8);
  s.record(0,1,1,800,400,400,400,400,400,10,2000,0,72);
  s.record(14,1,1,800,400,400,400,400,400,10,2000,0,72);
  s.record(28,1,1,800,400,400,400,400,400,11,2100,0,72);
  s.record(49,2,2,960,480,480,480,480,480,30,16000,440,90);
  const {segments}=s.report(72);
  assert.equal(segments.length,2);
  assert.deepEqual(segments.map(s=>[s.firstSample,s.mode,s.zone,s.p95Ms,s.reportedHz]),
    [[0,'diorama',1,14,72],[2,'cockpit',2,21,90]]);
  assert.equal(segments[1].peakPoints,440);
});
