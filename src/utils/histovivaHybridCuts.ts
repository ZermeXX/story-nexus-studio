import {sceneCuts,speechCuts} from './histovivaCutSuggestions';
import type {HistovivaMasterBinding} from './histovivaMasterBinding';

type Evidence='start'|'pause'|'whisper'|'both'|'conflict'|'review'|'whisper-only';
type Qwen=ReturnType<typeof sceneCuts>;
type SpeechResponse={sha:string;segments:Parameters<typeof speechCuts>[0]};
export async function hybridSceneDraft(b:HistovivaMasterBinding,selected:string[],pcm:DataView,
 qwen:()=>Promise<unknown>,whisper:()=>Promise<SpeechResponse>){
 let primary:Qwen|undefined,secondary:number[]|undefined;
 let qwenFailure='',whisperFailure='',whisperStatus:'skipped'|'matched'|'failed'='skipped';
 try{primary=sceneCuts(await qwen(),b,selected,pcm)}catch(e){qwenFailure=String(e)}
 if(!primary||primary.agreed.slice(1).some(v=>!v)){
  try{
   const r=await whisper();
   if(r.sha!==b.master_audio.sha256)throw Error('Сменился WAV.');
   // Independent recognition: do not use the same pauses a second time as corroboration.
   secondary=speechCuts(r.segments,b,selected,pcm,false);
   whisperStatus='matched';
  }catch(e){whisperStatus='failed';whisperFailure=String(e)}
 }
 if(!primary&&!secondary)throw Error('Нет надёжного черновика. Qwen3: '+qwenFailure+' Whisper: '+whisperFailure);
 const samples=primary?.samples??secondary!;
 const evidence:Evidence[]=samples.map((s,i)=>{
  if(!i)return 'start';
  if(!primary)return 'whisper-only';
  if(secondary){
   if(Math.abs(s-secondary[i])>4800)return 'conflict';
   return primary.agreed[i]?'both':'whisper';
  }
  return primary.agreed[i]?'pause':'review';
 });
 return {samples,evidence,missing:primary?.missing??null,whisperStatus,whisperFailure,qwenFailure,secondary};
}
