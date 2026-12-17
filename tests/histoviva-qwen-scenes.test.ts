import {test,expect} from 'bun:test';
import {qwenRows,qwenSceneCandidates} from '../src/lib/histoviva-qwen.server';
import {sceneCuts,wordCuts} from '../src/utils/histovivaCutSuggestions';
import {draftWords} from '../src/utils/histovivaAnchorDraft';
import type {HistovivaMasterBinding} from '../src/utils/histovivaMasterBinding';

const text='We see the gates';
const words=draftWords(text), selected=[words[0].id,words[3].id];
const rows=[{text:'We',start:0,end:.2},{text:'see',start:.2,end:.4},{text:'the',start:.4,end:.4},{text:'gates',start:1,end:1.5}];
const b={spoken_text:text,spoken_sha256:'text',master_audio:{sha256:'wav',sample_rate:48000,sample_count:96000,data_bytes:192000,channels:1,bits_per_sample:16}} as HistovivaMasterBinding;
const pcm=new Int16Array(96000);pcm.fill(8000,0,24000);pcm.fill(8000,48000,72000);
const audio=new DataView(pcm.buffer);
const draft=(r=rows)=>({version:'scene-draft-1',wav_sha256:'wav',spoken_sha256:'text',candidates:qwenSceneCandidates(text,r,96000)});
test('Internal zero duration is explicit, scene candidates separate from word timing',()=>{
 const d=draft();
 expect(d.candidates[2]).toBeNull();
 expect(sceneCuts(d,b,selected,audio)).toEqual({samples:[0,48000],agreed:[false,true],missing:1});
 expect(()=>qwenRows(text,rows,96000)).toThrow();
 expect(()=>wordCuts(d,b,selected)).toThrow();
});
test('Missing scene anchor, stale hashes and reversed order are rejected',()=>{
 const d=draft();
 expect(()=>sceneCuts(d,b,[words[0].id,words[2].id],audio)).toThrow();
 expect(()=>sceneCuts({...d,wav_sha256:'old'},b,selected,audio)).toThrow();
 expect(()=>sceneCuts({...d,spoken_sha256:'old'},b,selected,audio)).toThrow();
 expect(()=>sceneCuts(d,b,[...selected].reverse(),audio)).toThrow();
});
test('Malformed model results remain rejected',()=>{
 for(const patch of [{text:'other'},{start:.3,end:.3},{start:.5,end:.4},{start:-1},{end:2.1},{end:NaN}]){
  expect(()=>draft(rows.map((r,i)=>i===2?{...r,...patch}:r))).toThrow();
 }
});
test('No corroborating pause does not produce an agreement label',()=>{
 expect(sceneCuts(draft(),b,selected,new DataView(new ArrayBuffer(192000))).agreed).toEqual([false,false]);
});
