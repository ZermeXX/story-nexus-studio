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
