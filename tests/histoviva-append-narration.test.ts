import {test,expect} from 'bun:test';
import {buildHistovivaMasterBinding} from '../src/utils/histovivaMasterBinding';
import {joinNarration,appendDraft} from '../src/utils/histovivaAppendNarration';
import {draftWords} from '../src/utils/histovivaAnchorDraft';
import type {LongSpeechDraft} from '../src/utils/histovivaLongSpeechDraft';
function wav(value:number){
 const a=new Uint8Array(44+3200),v=new DataView(a.buffer);
 for(const [o,t] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']] as const)a.set(new TextEncoder().encode(t),o);
 v.setUint32(4,a.length-8,true);v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,48000,true);v.setUint32(28,96000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);v.setUint32(40,3200,true);a.fill(value,44);return new Blob([a],{type:'audio/wav'});
}
async function binding(text:string,w:Blob){return buildHistovivaMasterBinding('p',2,text,text,[{source_start:0,source_end:text.length,spoken_start:0,spoken_end:text.length,kind:'copy'}],w);}
function draft(b:Awaited<ReturnType<typeof binding>>):LongSpeechDraft{return {version:'long-scene-draft-1',project_id:b.project_id,script_sha256:b.script_sha256,spoken_sha256:b.spoken_sha256,wav_sha256:b.master_audio.sha256,sample_rate:48000,sample_count:1600,sections:[{start_sample:0,end_sample:1600,start_word:0,end_word:1}],candidates:draftWords(b.spoken_text).map(w=>({word_id:w.id,text:w.text,start_sample:10,end_sample:1500})),audio_text_verified:false,alignment_status:'unresolved',production_ready:false};}
test('append retains byte-exact original PCM, text and word intervals',async()=>{
 const a=wav(13),v=wav(21),b=await binding('Stone',a),t=await binding('Reading',v);
 const {next,wav:combined}=await joinNarration(b,a,v,'Reading');
 expect(next.source_text).toBe('Stone\n\nReading');expect(next.master_audio.sample_count).toBe(3200);
 expect(new Uint8Array(await combined.slice(44,3244).arrayBuffer())).toEqual(new Uint8Array(await a.slice(44).arrayBuffer()));
 const old=draft(b),merged=appendDraft(b,next,old,draft(t)).draft;
 expect(merged.candidates[0]).toEqual(old.candidates[0]);expect(merged.candidates[1]?.start_sample).toBe(1610);
});
test('reject changed earlier master',async()=>{const b=await binding('Stone',wav(13));await expect(joinNarration(b,wav(5),wav(21),'Reading')).rejects.toThrow();});
