import {test,expect} from 'bun:test';
import {pauseCuts,wordCuts} from '../src/utils/histovivaCutSuggestions';
import {draftWords} from '../src/utils/histovivaAnchorDraft';
import type {HistovivaMasterBinding} from '../src/utils/histovivaMasterBinding';

const text='Да да Yes';
const b={spoken_text:text,spoken_sha256:'script',master_audio:{sha256:'voice',sample_rate:48000,sample_count:144000}} as HistovivaMasterBinding;
const words=draftWords(text),ids=words.map(w=>w.id);
const data={version:1,spoken_sha256:'script',wav_sha256:'voice',words:words.map((w,i)=>({text:w.text,start_sample:i*48000+200,end_sample:i*48000+32000}))};
test('word cuts preserve occurrence and snap absolute starts',()=>{
 expect(wordCuts(data,b,ids)).toEqual([0,48000,96000]);
 expect(wordCuts(data,b,[ids[0],ids[2]])).toEqual([0,96000]);
});
test('reject stale hashes, reordered, missing, overlapping or colliding marks',()=>{
 for(const key of ['wav_sha256','spoken_sha256'])expect(()=>wordCuts({...data,[key]:'changed'},b,ids)).toThrow();
 for(const selection of [ids.slice().reverse(),['',ids[1]],[ids[0],ids[0]]])expect(()=>wordCuts(data,b,selection)).toThrow();
 for(const row of [{text:'No'},{start_sample:0},{end_sample:144001},{start_sample:47600.5}]){
  const copy=structuredClone(data);Object.assign(copy.words[1],row);expect(()=>wordCuts(copy,b,ids)).toThrow();
 }
 const copy=structuredClone(data);copy.words[0].end_sample=300;copy.words[1].start_sample=400;
 expect(()=>wordCuts(copy,b,ids)).toThrow();
});
test('stereo pauses ignore leading/trailing silence, short gaps and refuse ambiguous counts',()=>{
 const pcm=new DataView(new ArrayBuffer(144000*4));
 for(const start of [14400,48000,96000])for(let i=start;i<start+19200;i++)if(i<start+9000||i>start+9500)pcm.setInt16(i*4+2,6000,true);
 expect(pauseCuts(pcm,2,16,3)).toEqual([0,48000,96000]);
 expect(()=>pauseCuts(pcm,2,16,2)).toThrow();
 expect(()=>pauseCuts(new DataView(new ArrayBuffer(96000)),1,16,2)).toThrow();
});

import {speechCuts} from '../src/utils/histovivaCutSuggestions';
test('speech pilot ignores decoder timestamps and rejects an incorrect or uncertain word',()=>{
 const pcm=new DataView(new ArrayBuffer(288000));
 const master={...b,master_audio:{...b.master_audio,data_bytes:288000,channels:1,bits_per_sample:16}};
 const tokens=['[_BEG_]',' Да',' да',' Yes','[_TT_145]'].map((text,i)=>({text,t_dtw:(i-1)*100,p:0.94}));
 const run=()=>speechCuts([{tokens}],master,ids,pcm);
 expect(run()).toEqual([0,48000,96000]);
 tokens[2].p=0.1;expect(run).toThrow();
 tokens[2].p=0.99;tokens[2].text=' нет';expect(run).toThrow();
 tokens[2].text=' да';tokens[2].t_dtw=-1;expect(run).toThrow();
});
test('speech pilot refines nearby starts from measured pauses',()=>{
 const pcm=new DataView(new ArrayBuffer(288000));
 for(const start of [0,48000,96000])for(let j=start;j<start+24000;j++)pcm.setInt16(j*2,10000,true);
 const master={...b,master_audio:{...b.master_audio,data_bytes:288000,channels:1,bits_per_sample:16}};
 const tokens=[' Да',' да',' Yes'].map((text,i)=>({text,t_dtw:i*100+20,p:0.95}));
 expect(speechCuts([{tokens}],master,ids,pcm)).toEqual([0,48000,96000]);
});
test('quiet Russian phrase gaps survive attenuation and a single loud click',()=>{
 for(const amplitude of [160,6400]){
  const pcm=new DataView(new ArrayBuffer(288000));
  for(const start of [0,48000,96000])for(let i=start;i<start+24000;i++)pcm.setInt16(i*2,i%2?amplitude:-amplitude,true);
  pcm.setInt16(100,32000,true);
  expect(pauseCuts(pcm,1,16,3)).toEqual([0,48000,96000]);
 }
});
test('constant background is not a phrase and a single impulse cannot create a draft',()=>{
 const pcm=new DataView(new ArrayBuffer(288000));
 for(let i=0;i<144000;i++)pcm.setInt16(i*2,80,true);
 pcm.setInt16(122,31000,true);
 expect(()=>pauseCuts(pcm,1,16,3)).toThrow();
});
test('Russian mismatch reports the first divergent occurrence and never returns pause marks',()=>{
 const pcm=new DataView(new ArrayBuffer(288000));
 const master={...b,master_audio:{...b.master_audio,data_bytes:288000,channels:1,bits_per_sample:16}};
 const tokens=[' Да',' нет',' Yes'].map((text,i)=>({text,t_dtw:i*100,p:1}));
 expect(()=>speechCuts([{tokens}],master,ids,pcm)).toThrow('Слово №2 в сценарии «да», распознано «нет»');
});
