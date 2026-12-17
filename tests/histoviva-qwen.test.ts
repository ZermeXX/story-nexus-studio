import {test,expect} from 'bun:test';
import {qwenRows} from '../src/lib/histoviva-qwen.server';
import {wordCuts} from '../src/utils/histovivaCutSuggestions';
import {draftWords} from '../src/utils/histovivaAnchorDraft';
import type {HistovivaMasterBinding} from '../src/utils/histovivaMasterBinding';

for(const [script,tokens] of [['Don’t wait, don’t.',["Don't","wait","don't"]],['Мы здесь, мы.',['Мы','здесь','мы']]] as const){
 test('Qwen3 to Montage: '+script,()=>{
  const words=qwenRows(script,tokens.map((text,i)=>({text,start:i*.5,end:i*.5+.4})),72000);
  const b={spoken_text:script,spoken_sha256:'text',master_audio:{sample_rate:48000,sha256:'wav',sample_count:72000}} as HistovivaMasterBinding;
  const selected=draftWords(script).map(w=>w.id);
  const data={version:1,wav_sha256:'wav',spoken_sha256:'text',words};
  expect(wordCuts(data,b,selected)).toEqual([0,24000,48000]);
  expect(()=>wordCuts({...data,wav_sha256:'other'},b,selected)).toThrow();
  expect(()=>wordCuts({...data,spoken_sha256:'other'},b,selected)).toThrow();
 });
}
test('Qwen3 rejects missing, incorrect and invalid word intervals',()=>{
 const first={text:'We',start:0,end:.25};
 expect(()=>qwenRows('We go',[first],48000)).toThrow();
 for(const patch of [{text:'stay'},{start:.1},{start:-1},{end:.5},{end:1.1},{end:NaN},{start:Infinity}]){
  expect(()=>qwenRows('We go',[first,{text:'go',start:.5,end:.8,...patch}],48000)).toThrow();
 }
});
