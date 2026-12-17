import {test,expect} from 'bun:test';
import {speechSections,validateLongSpeechDraft,type LongSpeechPlan} from '../src/utils/histovivaLongSpeechDraft';
const spoken_text='First second third fourth';
const sections=speechSections('40 2',3840000,4);
const plan:LongSpeechPlan={version:1,project_id:'test',language:'en',source_text:spoken_text,spoken_text,normalization_map:[],script_sha256:'script',spoken_sha256:'text',wav_sha256:'wav',sections};
const draft={version:'long-scene-draft-1',project_id:'test',script_sha256:'script',spoken_sha256:'text',wav_sha256:'wav',sample_rate:48000,sample_count:3840000,sections,
 audio_text_verified:false,alignment_status:'unresolved',production_ready:false,candidates:[
 {word_id:'word:0:5',text:'First',start_sample:0,end_sample:48000},null,
 {word_id:'word:13:18',text:'third',start_sample:1920000,end_sample:1968000},
 {word_id:'word:19:25',text:'fourth',start_sample:1968000,end_sample:2016000}]};
test('Long speech final section auto covers last sample and word',()=>{
 expect(sections).toEqual([{start_sample:0,end_sample:1920000,start_word:0,end_word:2},{start_sample:1920000,end_sample:3840000,start_word:2,end_word:4}]);
 expect(()=>speechSections('',3840000,4)).toThrow();
 for(const value of ['61 2','40 4','40 0','40.5 2\n39 3','40 2\n50 2','40 NaN'])
  expect(()=>speechSections(value,3840000,4)).toThrow();
});
test('Long draft restoration requires same project, hashes, coverage and absolute word intervals',()=>{
 expect(validateLongSpeechDraft(draft,plan,3840000)).toEqual(draft);
 for(const patch of [{project_id:'other'},{wav_sha256:'other'},{spoken_sha256:'other'},{script_sha256:'other'},{sample_count:48000},{production_ready:true},{sections:[]}]){
  expect(()=>validateLongSpeechDraft({...draft,...patch},plan,3840000)).toThrow();
 }
 expect(()=>validateLongSpeechDraft({...draft,candidates:draft.candidates.map((r,i)=>i===2?{...r,start_sample:1}:r)},plan,3840000)).toThrow();
 expect(()=>validateLongSpeechDraft({...draft,candidates:draft.candidates.map((r,i)=>i===3?{...r,text:'other'}:r)},plan,3840000)).toThrow();
});

import {synchronizeTimeline,timelineDuration} from '../src/utils/timelineSynchronization';
import type {TimelineSlot} from '../src/App';
test('Ambient remains independent, exactly 3–10 hours at each supported frame rate',()=>{
 const slots=[{slot_duration_sec:300,slot_transition_out:{type:'xfade',duration_sec:2},inserts:[]},{slot_duration_sec:300,slot_transition_out:{type:'none',duration_sec:0},inserts:[]}] as unknown as TimelineSlot[];
 for(let h=3;h<=10;h++)for(const fps of [24,30,60]){
  expect(Math.round(timelineDuration(synchronizeTimeline(slots,h,fps))*fps)).toBe(h*3600*fps);
 }
 expect(()=>synchronizeTimeline(slots,2,30)).toThrow();
 expect(()=>synchronizeTimeline(slots,11,30)).toThrow();
});
