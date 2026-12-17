import {test,expect} from 'bun:test';
import {speechCuts} from '../src/utils/histovivaCutSuggestions';
import {draftWords} from '../src/utils/histovivaAnchorDraft';
import type {HistovivaMasterBinding} from '../src/utils/histovivaMasterBinding';

function align(script:string,heard:string,p=0.9){
 const binding={spoken_text:script,master_audio:{sample_rate:48000,sample_count:96000,data_bytes:192000,channels:1,bits_per_sample:16}} as HistovivaMasterBinding;
 const selected=draftWords(script).map(w=>w.id);
 return speechCuts([{tokens:[{text:'We ',t_dtw:0,p:1},{text:heard,t_dtw:100,p}]}],binding,selected,new DataView(new ArrayBuffer(192000)));
}
test('EN apostrophe typography preserves original word IDs and times',()=>{
 expect(align("We don’t","don't")).toEqual([0,48000]);
 expect(align("We don't","DON’T")).toEqual([0,48000]);
});
test('EN missing, changed, extra and uncertain words still fail',()=>{
 for(const heard of ["","dont","do","don't go"])expect(()=>align("We don’t",heard)).toThrow(/расходится/);
 expect(()=>align("We don’t","don't",0.4)).toThrow(/уверенность/);
});
