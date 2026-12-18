import {test,expect} from 'bun:test';
import {draftWords} from '../src/utils/histovivaAnchorDraft';
import {checkedSceneDraft,sceneCuts,montageWords,sceneRequest} from '../src/utils/histovivaSceneHandoff';
import type {HistovivaMasterBinding} from '../src/utils/histovivaMasterBinding';
import {speechSections} from '../src/utils/histovivaLongSpeechDraft';

const ids=['first','second','third'];
const choices=ids.map((_,i)=>({word:String(i+1),frame:''}));
function fixture(text='First second third'){
 const sample_count=480000;
 const binding={project_id:'project',revision:2,spoken_text:text,source_text:text,spoken_sha256:'spoken',script_sha256:'script',
  master_audio:{sha256:'wav',sample_count,sample_rate:48000,bits_per_sample:24,channels:1}} as HistovivaMasterBinding;
 const draft={version:'long-scene-draft-1',project_id:'project',spoken_sha256:'spoken',script_sha256:'script',wav_sha256:'wav',
  sample_count,sample_rate:48000,sections:speechSections('5.000021 2',sample_count,3),
  candidates:draftWords(text).map((w,i)=>({word_id:w.id,text:w.text,start_sample:i*160000+850,end_sample:i*160000+48000})),
  audio_text_verified:false,alignment_status:'unresolved',production_ready:false};
 return {binding,draft:checkedSceneDraft(draft,binding).draft};
}
test('EN and RU repeated words retain the exact occurrence and frame rounding',()=>{
 for(const text of ['First second first','Город спит город']){
  const {draft}=fixture(text);
  const cuts=sceneCuts(draft,ids,{},choices);
  expect(ids.map(id=>cuts[id].sample)).toEqual(['0','161600','321600']);
  expect(cuts.third.wordId).toBe(draftWords(text)[2].id);
 }
});
test('Restored or imported JSON cannot change scope, words, flags or coverage',()=>{
 const {draft,binding}=fixture();
 for(const patch of [{project_id:'foreign'},{script_sha256:'foreign'},{spoken_sha256:'foreign'},{wav_sha256:'foreign'},
  {sample_count:481600},{audio_text_verified:true},{alignment_status:'verified'},{production_ready:true},
  {sections:draft.sections.slice(1)},{sections:[{...draft.sections[0],start_sample:1},draft.sections[1]]},
  {candidates:draft.candidates.map((c,i)=>i===1?{...c,text:'changed'}:c)}]){
  expect(()=>checkedSceneDraft({...draft,...patch},binding)).toThrow();
 }
});
test('A new alignment never moves protected manual cuts and conflicts remain atomic',()=>{
 const {draft}=fixture();
 const saved=sceneCuts(draft,ids,{},[choices[0],{word:'2',frame:'105'},choices[2]]);
 const before=JSON.stringify(saved);
 draft.candidates[1]!.start_sample+=4800;
 expect(sceneCuts(draft,ids,saved,choices)).toEqual(saved);
 expect(()=>sceneCuts(draft,ids,saved,[choices[0],choices[2],choices[2]])).toThrow();
 expect(()=>sceneCuts(draft,ids,saved,[choices[0],choices[1],{word:'3',frame:'104'}])).toThrow();
 expect(JSON.stringify(saved)).toBe(before);
});
test('Missing, duplicate, out-of-order and unrepresentable anchors are rejected',()=>{
 const {draft}=fixture();
 for(const input of [[choices[0],choices[0],choices[2]],[choices[0],choices[2],choices[1]],
  [choices[0],choices[1],{word:'3',frame:'300'}],[choices[0],{word:'2',frame:'0'},choices[2]]])
  expect(()=>sceneCuts(draft,ids,{},input)).toThrow();
 expect(()=>sceneCuts(draft,['first','first','third'],{},choices)).toThrow();
 draft.candidates[1]=null;
 expect(()=>sceneCuts(draft,ids,{},choices)).toThrow();
});
test('Only the existing 16–20 minute range exports a manual long 4K request',()=>{
 const {draft,binding}=fixture(),marks=sceneCuts(draft,ids,{},choices);
 for(const duration of [72,959,960,1200,1201,1800]){
  binding.master_audio.sample_count=duration*48000;
  const request=sceneRequest(binding,ids,marks);
  expect(request.mode).toBe(duration>=960&&duration<=1200?'manual-long-4k-draft':'scene-boundaries-only');
  expect(request.production_ready).toBe(false);
  expect(request.audio_text_verified).toBe(false);
  expect(request.alignment_status).toBe('unresolved');
 }
});
test('word timeline respects rounded boundaries, locked cuts and missing intervals',()=>{
 for(const text of ['First second first','Город спит город']){
  const {draft}=fixture(text);
  const marks=sceneCuts(draft,ids,{},choices);
  const groups=()=>montageWords(draft,ids,marks).shots.map(s=>s.words.map(w=>w.ordinal));
  expect(groups()).toEqual([[1],[2],[3]]);
  marks.second.locked=true;
  marks.second.sample='176000';
  expect(groups()).toEqual([[1,2],[],[3]]);
  expect(marks.second.sample).toBe('176000');
  draft.candidates[1]=null;
  expect(montageWords(draft,ids,marks).missing).toEqual([2]);
  expect(groups()).toEqual([[1],[],[3]]);
 }
});
