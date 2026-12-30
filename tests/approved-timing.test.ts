import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeContinuousSceneTimings, readApprovedSceneBoundaries, protectApprovedSceneEdits, exactApprovedManifestTiming } from '../src/utils/manifestV21';

const rate=48000;
const samples=[0,575520,1091040,1295861];
const ids=['A','B','C'];
function fixture() {
  const rows=ids.map((scene_id,i)=>({scene_id,start_sec:samples[i]/rate,end_sec:samples[i+1]/rate,duration_sec:(samples[i+1]-samples[i])/rate,camera_movement:'static',transition:'cut'}));
  return {manifest_version:'8.1',total_duration_sec:samples.at(-1)!/rate,scenes:structuredClone(rows),timeline:rows,overlays:[],
    production_notes:{invariants:{boundaries_unchanged:true,sample_rate:rate,master_samples:samples.at(-1),shot_map_count:ids.length},
      editorial_by_scene:Object.fromEntries(ids.map((id,i)=>[id,{boundary:{id,start_sample:samples[i],end_sample:samples[i+1],spoken_start_sample:samples[i],spoken_end_sample:samples[i+1]-123},individual_decision:'preserve'}]))}};
}

test('approved slots remain sample exact regardless of global pause or stale voice timing',()=>{
  const raw=fixture(), b=readApprovedSceneBoundaries(raw)!;
  const scenes=raw.timeline.map((r,i)=>({scene_id:r.scene_id,scene_index:i+1,start_time:r.start_sec,duration:r.duration_sec,approved_boundary:b.get(r.scene_id),voice_start:100,voice_end:999}));
  for (const pad of [0,.35,5]) {
    const timings=computeContinuousSceneTimings(scenes,.2,pad);
    assert.deepEqual(timings.map(t=>Math.round(t.segStart*rate)),samples.slice(0,-1));
    assert.deepEqual(timings.map(t=>Math.round(t.segEnd*rate)),samples.slice(1));
    assert.equal(timings.at(-1)!.segEnd,raw.total_duration_sec);
  }
  assert.equal(protectApprovedSceneEdits(scenes,scenes.map(s=>({...s,duration:12}))),scenes);
  assert.equal(protectApprovedSceneEdits(scenes,[...scenes].reverse()),scenes);
  assert.equal(protectApprovedSceneEdits(scenes,scenes.slice(1)),scenes);
  assert.equal(protectApprovedSceneEdits(scenes,scenes.map(s=>({...s,approved_boundary:undefined}))),scenes);
  const edited=scenes.map(s=>({...s,text_overlay:'new'}));
  assert.equal(protectApprovedSceneEdits(scenes,edited),edited);
  const restored=JSON.parse(JSON.stringify(scenes));
  assert.deepEqual(computeContinuousSceneTimings(restored),computeContinuousSceneTimings(scenes));
});

test('canonical export preserves metadata and reimports both exact arrays',()=>{
  const raw=fixture(), b=readApprovedSceneBoundaries(raw)!;
  const output=exactApprovedManifestTiming(raw,b);
  assert.deepEqual(output.production_notes,raw.production_notes);
  assert.deepEqual(output.scenes,output.timeline);
  assert.deepEqual(readApprovedSceneBoundaries(JSON.parse(JSON.stringify(output))),b);
  assert.equal(output.total_duration_sec,raw.total_duration_sec);
});

test('corrupt approved manifests fail closed, ordinary projects stay editable',()=>{
  const raw=fixture();
  raw.timeline[0].duration_sec=15;
  assert.throws(()=>readApprovedSceneBoundaries(raw),/Approved timeline conflict/);
  const ordinary=[{scene_id:'A',scene_index:1,start_time:0,duration:6}];
  const edited=[{...ordinary[0],duration:9}];
  assert.equal(readApprovedSceneBoundaries({timeline:ordinary}),null);
  assert.equal(protectApprovedSceneEdits(ordinary,edited),edited);
  assert.equal(computeContinuousSceneTimings(edited).at(-1)!.segEnd,9);
});
