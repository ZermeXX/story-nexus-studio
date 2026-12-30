import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeContinuousSceneTimings, readApprovedSceneBoundaries, protectApprovedSceneEdits, exactApprovedManifestTiming, readProgrammaticProduction, exportProgrammaticProduction } from '../src/utils/manifestV21';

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


function staticFixture(): Record<string, any> {
  const raw: Record<string, any> = fixture();
  const notes = raw.production_notes, inv = notes.invariants;
  inv.master_sha256 = 'a'.repeat(64);
  inv['30fps_total_frames'] = Math.round(inv.master_samples * 30 / rate);
  notes.production_ready = false;
  notes.programmatic_policy = {mode:'static_sources_v1',hyperframes:'BLOCKED',fps:30,resolution:[3840,2160],cpu_only:true,free_only:true};
  notes.master_wav = {path:'Master/original.wav',sha256:inv.master_sha256,sample_rate:rate,samples:inv.master_samples};
  notes.brand = {files:{frame:{path:'Brand/Histoviva_Master_Frame.png'}}};
  raw.master_audio = {file_name:notes.master_wav.path,duration_sec:raw.total_duration_sec,start_timecode:'00:00:00',volume:1,fade_in_sec:0,fade_out_sec:0};
  raw.export_settings = {resolution:'4k',fps:30,brand_identity:{enabled:false},lower_third_config:{enabled:false}};
  raw.timeline.forEach((row: Record<string, any>,i: number) => {
    row.file_name = row.scene_id+'.jpg';
    row.source_audio_enabled = row.brand_identity_visible = false;
    const ed = notes.editorial_by_scene[row.scene_id];
    ed.frame_required = i!==0;
    ed.programmatic_instruction = {scene_id:row.scene_id,start_sample:samples[i],end_sample:samples[i+1],
      frame_count:Math.round(samples[i+1]*30/rate)-Math.round(samples[i]*30/rate),
      frame_required:ed.frame_required,source:{path:row.file_name,release_allowed:false},
      status:'blocked',operation:'framed_layers',camera_instruction:'editorial only',layers:null,blockers:['missing layer']};
  });
  raw.scenes = structuredClone(raw.timeline);
  raw.drift_guard = {diff_sec:0,physical_render_verified:true};
  return raw;
}
test('static production import and export preserve registry, master, both arrays and planned drift',()=>{
  const raw = staticFixture(), before = structuredClone(raw);
  const plan = readProgrammaticProduction(raw)!;
  assert.equal(plan.jobs.length,3);
  assert.equal(plan.blocked,3);
  assert.equal(plan.ready,false);
  assert.equal(plan.jobs[0].job.camera_instruction,'editorial only');
  const out = exportProgrammaticProduction(raw);
  assert.deepEqual(raw,before);
  for(const key of Object.keys(raw).filter(k=>k!=='drift_guard')) assert.deepEqual(out[key],raw[key]);
  assert.deepEqual(out.drift_guard,plan.drift);
  assert.equal(plan.drift.physical_render_verified,false);
  assert.ok(plan.drift.diff_sec>0 && plan.drift.within_tolerance);
});
test('static import rejects any conflict in policy, source, slots, master, or branding',()=>{
  for(const change of [
    (m: Record<string, any>)=>{m.production_notes.programmatic_policy.hyperframes='ON';},
    (m: Record<string, any>)=>{delete m.production_notes.programmatic_policy;},
    (m: Record<string, any>)=>{m.timeline[0].hyperframes={};m.scenes=structuredClone(m.timeline);},
    (m: Record<string, any>)=>{m.master_audio.volume=.5;},
    (m: Record<string, any>)=>{m.export_settings.brand_identity.enabled=true;},
    (m: Record<string, any>)=>{m.timeline[0].file_name='replacement.jpg';m.scenes=structuredClone(m.timeline);},
    (m: Record<string, any>)=>{m.production_notes.editorial_by_scene.A.programmatic_instruction.frame_count++;},
    (m: Record<string, any>)=>{m.scenes.reverse();}
  ]) { const raw=staticFixture(); change(raw); assert.throws(()=>readProgrammaticProduction(raw)); }
  assert.equal(readProgrammaticProduction(fixture()),null);
});
