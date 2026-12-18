import {draftWords} from './histovivaAnchorDraft';
import type {HistovivaMasterBinding} from './histovivaMasterBinding';
import {speechSections,validateLongSpeechDraft,type LongSpeechDraft} from './histovivaLongSpeechDraft';
import {mergeCuts,type CutMap} from './histovivaSavedCuts';

// Reconstruct the plan from the current canonical text. Never trust imported
// section starts, coverage, verification flags or word positions.
export function checkedSceneDraft(value:unknown,b:HistovivaMasterBinding){
 const d=value as LongSpeechDraft, count=b.master_audio.sample_count;
 if(!Array.isArray(d?.sections)||!d.sections.length||d.sections.length>120||
    b.master_audio.sample_rate!==48000||b.master_audio.channels!==1||![16,24].includes(b.master_audio.bits_per_sample))
  throw Error('Проверьте секции и формат мастер-аудио.');
 const lines=d.sections.slice(0,-1).map(s=>(s.end_sample/48000).toFixed(6)+' '+s.end_word).join('\n');
 const sections=speechSections(lines,count,draftWords(b.spoken_text).length);
 // The v1 draft has no language field. Validation uses exact text, never a guessed language.
 const draft=validateLongSpeechDraft(d,{...b,wav_sha256:b.master_audio.sha256,sections},count);
 return {draft,lines};
}

export type SceneChoice={word:string;frame:string};
export function sceneCuts(draft:LongSpeechDraft,ids:string[],saved:CutMap,choices:SceneChoice[]){
 if(ids.length<2||ids.length>1000||ids.length!==choices.length||new Set(ids).size!==ids.length)
  throw Error('Нужны 2–1000 разных кадров проекта.');
 let lastWord=0;
 const starts:number[]=[];
 const current:CutMap=Object.fromEntries(ids.map((id,i)=>{
  const choice=choices[i],n=Number(choice.word),word=draft.candidates[n-1],old=saved[id];
  if(!Number.isSafeInteger(n)||String(n)!==choice.word||n<=lastWord||!word)
   throw Error('Кадр '+(i+1)+': выберите следующее слово с интервалом.');
  if(old?.locked&&old.wordId&&old.wordId!==word.word_id)
   throw Error('Кадр '+(i+1)+': слово защищено ручной меткой.');
  lastWord=n;
  starts.push(i===0?0:Math.round(word.start_sample/1600)*1600);
  if(choice.frame!==''&&!/^(0|[1-9]\d*)$/.test(choice.frame))throw Error('Укажите целый номер видеокадра.');
  const locked=choice.frame!==''||!!old?.locked;
  const sample=choice.frame!==''?String(Number(choice.frame)*1600):old?.sample??'';
  return [id,{wordId:word.word_id,sample,locked}];
 }));
 return mergeCuts(ids,current,starts,draft.sample_count);
}

export function sceneRequest(b:HistovivaMasterBinding,ids:string[],marks:CutMap){
 const count=b.master_audio.sample_count;
 const mode=count>=16*60*48000&&count<=20*60*48000?'manual-long-4k-draft':'scene-boundaries-only';
 return {mode,project_id:b.project_id,revision:b.revision,script_sha256:b.script_sha256,
  spoken_sha256:b.spoken_sha256,wav_sha256:b.master_audio.sha256,
  boundaries:ids.map(shotId=>({shotId,wordId:marks[shotId].wordId,edge:'start',sample:Number(marks[shotId].sample)})),
  audio_text_verified:false,alignment_status:'unresolved',production_ready:false};
}

// Same frame clock as sceneCuts. Keep original PCM intervals, including words
// crossing a manual cut. Missing intervals cannot be assigned by time.
export function montageWords(draft:LongSpeechDraft,ids:string[],marks:CutMap){
 const shots=ids.map((shotId,i)=>({
  shotId,start:Number(marks[shotId].sample),
  end:i+1<ids.length?Number(marks[ids[i+1]].sample):draft.sample_count,
  words:[] as (NonNullable<LongSpeechDraft['candidates'][number]>&{ordinal:number})[]
 }));
 const missing:number[]=[];
 let index=0;
 draft.candidates.forEach((word,i)=>{
  if(!word){missing.push(i+1);return}
  const start=Math.round(word.start_sample/1600)*1600;
  while(index+1<shots.length&&start>=shots[index].end)index++;
  shots[index].words.push({...word,ordinal:i+1});
 });
 return {shots,missing};
}
