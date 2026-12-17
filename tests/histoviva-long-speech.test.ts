import {test,expect} from 'bun:test';
import {planSpeechSections,mergeSpeechSections} from '../deployment/histoviva-long-speech';
import {inspectHistovivaNarration} from '../src/utils/histovivaVoiceInput';
import {synchronizeTimeline,timelineDuration} from '../src/utils/timelineSynchronization';
import type {TimelineSlot} from '../src/App';
const max=1800*48000,section=60*48000;
const master={sha256:'wav',sample_count:max} as Awaited<ReturnType<typeof import('../deployment/histoviva-long-speech').inspectSpeechMaster>>;
async function fixture(){
 const source_text=Array(30).fill('History').join(' ');
 const normalization_map=[{source_start:0,source_end:source_text.length,spoken_start:0,spoken_end:source_text.length,kind:'copy'}];
 const n=await inspectHistovivaNarration(source_text,source_text,normalization_map);
 return {version:1,project_id:'test',language:'en',wav_sha256:'wav',source_text,spoken_text:source_text,normalization_map,script_sha256:n.script_sha256,spoken_sha256:n.spoken_sha256,sections:Array.from({length:30},(_,i)=>({start_sample:i*section,end_sample:(i+1)*section,start_word:i,end_word:i+1}))};
}
test('30 minute plan covers every PCM sample and every word, with absolute section offsets',async()=>{
 const raw=await fixture(),p=await planSpeechSections(raw,master);
 const results=p.sections.map(()=>[{text:'History',start:0,end:.5}]);
 const rows=mergeSpeechSections(p,results);
 expect(rows.length).toBe(30);
 expect(rows[29]?.start_sample).toBe(29*section);
 expect(p.sections[29].end_sample).toBe(max);
 results[1]=[{text:'History',start:0,end:0}];
 expect(mergeSpeechSections(p,results)[1]).toBeNull();
});
test('Rejected stale hash, missing section, gap, overlap and out-of-bounds model output',async()=>{
 const raw=await fixture(),p=await planSpeechSections(raw,master);
 await expect(planSpeechSections({...raw,wav_sha256:'other'},master)).rejects.toThrow();
 await expect(planSpeechSections({...raw,spoken_sha256:'other'},master)).rejects.toThrow();
 await expect(planSpeechSections({...raw,sections:raw.sections.slice(0,-1)},master)).rejects.toThrow();
 for(const offset of [-1,1]){
  const sections=raw.sections.map((s,i)=>i===1?{...s,start_sample:s.start_sample+offset}:s);
  await expect(planSpeechSections({...raw,sections},master)).rejects.toThrow();
 }
 expect(()=>mergeSpeechSections(p,[])).toThrow();
 expect(()=>mergeSpeechSections(p,p.sections.map(()=>[{text:'History',start:0,end:61}]))).toThrow();
});
test('Ambient 3 hours has 10800 seconds independent of speech cap',()=>{
 const slot=(id:string):TimelineSlot=>({slot_index:1,slot_id:id,title:id,asset_id:id,file_name:id+'.mp4',source_clip_duration_sec:10,internal_loop_crossfade_sec:1,slot_duration_sec:100,inserts:[],slot_transition_out:{type:'xfade',duration_sec:1.5}});
 for(const fps of [24,30,60]){
  const slots=synchronizeTimeline(['a','b','c'].map(slot),3,fps);
  expect(timelineDuration(slots)).toBe(10800);
 }
});
