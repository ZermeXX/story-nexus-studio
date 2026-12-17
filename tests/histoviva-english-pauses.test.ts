import {test,expect} from 'bun:test';
import {speechCuts,pauseCuts} from '../src/utils/histovivaCutSuggestions';
import {draftWords} from '../src/utils/histovivaAnchorDraft';
import type {HistovivaMasterBinding} from '../src/utils/histovivaMasterBinding';

const spoken_text='At dawn gates opened';
const binding={spoken_text,master_audio:{sample_rate:48000,sample_count:192000,data_bytes:384000,channels:1,bits_per_sample:16}} as HistovivaMasterBinding;
const ids=draftWords(spoken_text).map(w=>w.id);
function audio(){
 const samples=new Int16Array(192000);
 for(let i=0;i<4;i++)samples.fill(8000,i*48000,i*48000+24000);
 return new DataView(samples.buffer);
}
function align(second:number,third:number){
 const tokens=spoken_text.split(' ').map((text,i)=>({text:text+' ',t_dtw:[0,90,second,third][i],p:0.95}));
 return speechCuts([{tokens}],binding,[ids[0],ids[2],ids[3]],audio());
}
test('English scene anchors tolerate a separate internal pause only with speech timing',()=>{
 expect(align(220,320)).toEqual([0,96000,144000]);
 expect(()=>pauseCuts(audio(),1,16,3)).toThrow();
});
test('missing or shared pause keeps all original word times',()=>{
 expect(align(220,350)).toEqual([0,105600,168000]);
 expect(align(190,220)).toEqual([0,91200,105600]);
});
test('two plausible onsets keep speech timing',()=>{
 const pcm=audio();
 new Int16Array(pcm.buffer).fill(0,102000,120000).fill(8000,119040,126240);
 const tokens=['At ','dawn ','gates ','opened'].map((text,i)=>({text,t_dtw:[0,90,220,310][i],p:1}));
 expect(speechCuts([{tokens}],binding,[ids[0],ids[2],ids[3]],pcm)).toEqual([0,105600,148800]);
});
