import {test,expect} from 'bun:test';
import {hybridSceneDraft} from '../src/utils/histovivaHybridCuts';
import {draftWords} from '../src/utils/histovivaAnchorDraft';
import type {HistovivaMasterBinding} from '../src/utils/histovivaMasterBinding';
const spoken_text='We wait';
const b={spoken_text,spoken_sha256:'text',master_audio:{sha256:'wav',sample_rate:48000,sample_count:96000,data_bytes:192000,channels:1,bits_per_sample:16}} as HistovivaMasterBinding;
const selected=draftWords(spoken_text).map(w=>w.id);
const quiet=new DataView(new ArrayBuffer(192000));
const pcm=new Int16Array(96000);pcm.fill(8000,0,24000);pcm.fill(8000,48000,72000);
const pauses=new DataView(pcm.buffer);
const qwen=async()=>({version:'scene-draft-1',wav_sha256:'wav',spoken_sha256:'text',candidates:[{text:'We',start_sample:0,end_sample:24000},{text:'wait',start_sample:48000,end_sample:72000}]});
const speech=(t=100,text='wait',sha='wav')=>async()=>({sha,segments:[{tokens:[{text:'We ',t_dtw:0,p:1},{text,t_dtw:t,p:.9}]}]});
const fail=async()=>{throw Error('Unavailable')};
test('Pause agreement skips Whisper',async()=>{
 let called=false;
 const r=await hybridSceneDraft(b,selected,pauses,qwen,async()=>{called=true;return speech()()});
 expect(called).toBe(false);expect(r.evidence).toEqual(['start','pause']);
});
test('Whisper corroborates an unconfirmed boundary, or marks conflict without moving it',async()=>{
 const r=await hybridSceneDraft(b,selected,quiet,qwen,speech());
 expect(r.evidence).toEqual(['start','whisper']);
 const other=await hybridSceneDraft(b,selected,quiet,qwen,speech(140));
 expect(other.evidence).toEqual(['start','conflict']);expect(other.samples).toEqual([0,48000]);
});
test('Rerouting to Whisper requires strict full-text recognition and WAV hash',async()=>{
 const r=await hybridSceneDraft(b,selected,quiet,fail,speech());
 expect(r.evidence).toEqual(['start','whisper-only']);
 for(const asr of [speech(100,'go'),speech(100,'wait','old'),fail]){
  await expect(hybridSceneDraft(b,selected,quiet,fail,asr)).rejects.toThrow();
  expect((await hybridSceneDraft(b,selected,quiet,qwen,asr)).evidence).toEqual(['start','review']);
 }
});
