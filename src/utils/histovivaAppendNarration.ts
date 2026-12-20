import {buildHistovivaMasterBinding,checkHistovivaMasterBinding,type HistovivaMasterBinding} from './histovivaMasterBinding';
import {inspectHistovivaMasterWav,inspectHistovivaNarration} from './histovivaVoiceInput';
import {draftWords} from './histovivaAnchorDraft';
import {checkedSceneDraft} from './histovivaSceneHandoff';
import {speechSections,validateLongSpeechDraft,type LongSpeechDraft} from './histovivaLongSpeechDraft';
import {openCuts} from './histovivaSavedCuts';
import type {ProjectStorage} from './projectStorage';
const speechKey=(b:HistovivaMasterBinding,l:string)=>'histoviva:speech30:1:'+JSON.stringify([b.project_id,b.revision,b.script_sha256,b.spoken_sha256,b.master_audio.sha256,l]);
const cutKey=(b:HistovivaMasterBinding,ids:string[])=>'histoviva:montage:1:'+JSON.stringify([b.project_id,b.script_sha256,b.spoken_sha256,b.master_audio.sha256,ids]);
export async function joinNarration(b:HistovivaMasterBinding,oldWav:Blob,suffixWav:Blob,suffix:string){
 if(await checkHistovivaMasterBinding(b,b.project_id,b.revision,b.source_text,b.spoken_text,b.normalization_map,oldWav)!=='current')throw Error('Исходный WAV не совпадает с привязкой.');
 const a=b.master_audio,v=await inspectHistovivaMasterWav(suffixWav);
 for(const m of [a,v])if(m.sample_rate!==48000||m.channels!==1||m.bits_per_sample!==16||m.sample_count%1600)throw Error('Для добавления нужен PCM16 48 кГц, моно, с целым числом кадров.');
 const n=a.data_bytes+v.data_bytes;if(n>1800*96000)throw Error('Превышен предел 30 минут.');
 const header=new ArrayBuffer(44),d=new DataView(header),t=new Uint8Array(header);
 t.set(new TextEncoder().encode('RIFF'),0);d.setUint32(4,n+36,true);t.set(new TextEncoder().encode('WAVEfmt '),8);
 d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,48000,true);d.setUint32(28,96000,true);d.setUint16(32,2,true);d.setUint16(34,16,true);t.set(new TextEncoder().encode('data'),36);d.setUint32(40,n,true);
 const extension='\n\n'+suffix.trim(),source=b.source_text+extension,spoken=b.spoken_text+extension;
 const map=[...b.normalization_map,{source_start:b.source_text.length,source_end:source.length,spoken_start:b.spoken_text.length,spoken_end:spoken.length,kind:'copy' as const}];
 const wav=new File([header,oldWav.slice(a.data_offset,a.data_offset+a.data_bytes),suffixWav.slice(v.data_offset,v.data_offset+v.data_bytes)],'nexus-voice-extended.wav',{type:'audio/wav'});
 const next=await buildHistovivaMasterBinding(b.project_id,b.revision+1,source,spoken,map,wav);return {next,wav,suffixAudio:v};
}
export function appendDraft(b:HistovivaMasterBinding,next:HistovivaMasterBinding,old:LongSpeechDraft,tail:LongSpeechDraft){
 const checked=checkedSceneDraft(old,b).draft,words=draftWords(next.spoken_text),prefix=draftWords(b.spoken_text),samples=b.master_audio.sample_count,count=prefix.length;
 if(!next.spoken_text.startsWith(b.spoken_text+'\n\n')||prefix.some((w,i)=>w.id!==words[i]?.id||w.text!==words[i]?.text)||tail.candidates.length!==words.length-count||tail.sample_count+samples!==next.master_audio.sample_count)throw Error('Нарушена граница продолжения текста.');
 const sections=[...checked.sections,...tail.sections.map(s=>({start_sample:s.start_sample+samples,end_sample:s.end_sample+samples,start_word:s.start_word+count,end_word:s.end_word+count}))];
 const candidates=[...checked.candidates,...tail.candidates.map((w,i)=>w?{word_id:words[count+i].id,text:w.text,start_sample:w.start_sample+samples,end_sample:w.end_sample+samples}:null)];
 return checkedSceneDraft({...checked,script_sha256:next.script_sha256,spoken_sha256:next.spoken_sha256,wav_sha256:next.master_audio.sha256,sample_count:next.master_audio.sample_count,sections,candidates},next);
}
export async function extendNarration(storage:ProjectStorage,b:HistovivaMasterBinding,oldWav:Blob,ids:string[],suffix:string,signal:AbortSignal,onStatus:(s:string)=>void,onTail?:(f:File)=>void,retry?:{wav:File;boundaries:string;draft?:unknown}){
 suffix=suffix.trim();if(!suffix||suffix.length>3600)throw Error('Дополнение должно содержать 1–3600 символов.');
 if(await checkHistovivaMasterBinding(b,b.project_id,b.revision,b.source_text,b.spoken_text,b.normalization_map,oldWav)!=='current')throw Error('Исходный WAV не совпадает с привязкой.');
 const language='en',oldKey=speechKey(b,language),oldRaw=localStorage.getItem(oldKey);
 if(!oldRaw)throw Error('Сначала восстановите принятый пословный черновик.');
 const old=checkedSceneDraft(JSON.parse(oldRaw).draft,b).draft;
 const cuts=await openCuts(b,b.project_id,b.revision,b.source_text,ids,oldWav,'long'),oldCut=localStorage.getItem(cutKey(b,ids));
 if(!oldCut||ids.some(id=>!cuts.marks[id]?.wordId||!cuts.marks[id]?.sample))throw Error('Сначала восстановите и сохраните все границы монтажа.');
 const ensure=async()=>{signal.throwIfAborted();cuts.assertFresh();const s=await storage.getSnapshot('histoviva',b.project_id);if(!s||s.project.revision!==b.revision||JSON.stringify(s.payload?.histoviva_master)!==JSON.stringify(b)||localStorage.getItem(oldKey)!==oldRaw)throw Error('Исходный проект или метки изменились.');};
 await ensure();
 onStatus(retry?'Nexus Voice: проверка сохранённого дополнения…':'Nexus Voice: озвучивание только дополнения…');
 const response=retry?null:await fetch('/local/histoviva/vox',{method:'POST',mode:'same-origin',redirect:'error',credentials:'omit',signal,headers:{'Content-Type':'text/plain;charset=utf-8'},body:suffix});
 if(response&&(!response.ok||!response.headers.get('content-type')?.startsWith('audio/wav')))throw Error('Nexus Voice не завершил синтез дополнения.');
 const tailFile=retry?.wav??new File([await response!.blob()],'nexus-voice-addition.wav',{type:'audio/wav'});
 const {next,wav,suffixAudio}=await joinNarration(b,oldWav,tailFile,suffix);onTail?.(tailFile);
 const suffixMap=[{source_start:0,source_end:suffix.length,spoken_start:0,spoken_end:suffix.length,kind:'copy'}];
 const info=await inspectHistovivaNarration(suffix,suffix,suffixMap);
 const plan={version:1,project_id:b.project_id,language,source_text:suffix,spoken_text:suffix,normalization_map:info.normalization_map,script_sha256:info.script_sha256,spoken_sha256:info.spoken_sha256,wav_sha256:suffixAudio.sha256,sections:speechSections(retry?.boundaries??(response?.headers.get('X-Nexus-Sections')??'').split(',').join('\n'),suffixAudio.sample_count,draftWords(suffix).length)};
 onStatus('Nexus Voice: точная разметка только новых слов…');let raw:unknown=retry?.draft;
 if(raw===undefined){
  const bytes=new TextEncoder().encode(JSON.stringify(plan)),len=new ArrayBuffer(4);new DataView(len).setUint32(0,bytes.length);
  const aligned=await fetch('/local/histoviva/long-speech/align',{method:'POST',mode:'same-origin',redirect:'error',credentials:'omit',signal,headers:{'Content-Type':'application/octet-stream'},body:new Blob([len,bytes,tailFile])});
  if(!aligned.ok)throw Error('Новые слова не прошли автоматическую разметку; исходный проект не изменён.');raw=await aligned.json();
 }
 const tail=validateLongSpeechDraft(raw,plan,suffixAudio.sample_count);
 if(tail.candidates.some(w=>w===null))throw Error('У дополнения нет меток слов '+tail.candidates.flatMap((w,i)=>w?[]:[i+1]).join(', ')+'; исходный проект не изменён.');
 const combined=appendDraft(b,next,old,tail);
 if(next.master_audio.sample_count<960*48000||next.master_audio.sample_count>1200*48000)throw Error('Новая длительность '+(next.master_audio.sample_count/48000).toFixed(2)+' с вне 16–20 минут; исходный проект не изменён.');
 await ensure();
 const newSpeech=speechKey(next,language),newCut=cutKey(next,ids);
 if(localStorage.getItem(newSpeech)!==null||localStorage.getItem(newCut)!==null)throw Error('Новая привязка уже существует.');
 const future=await openCuts(next,next.project_id,next.revision,next.source_text,ids,wav,'long');
 try{future.save(cuts.marks);localStorage.setItem(newSpeech,JSON.stringify({boundaries:combined.lines,draft:combined.draft}));await storage.appendHistovivaMaster(b.project_id,b.revision,next.source_text,next.spoken_text,next.normalization_map,oldWav,wav)}
 catch(e){localStorage.removeItem(newSpeech);localStorage.removeItem(newCut);throw e}
 return {duration:next.master_audio.sample_count/48000,words:combined.draft.candidates.length,locked:Object.values(cuts.marks).filter(m=>m.locked).length,wav,tailFile};
}
