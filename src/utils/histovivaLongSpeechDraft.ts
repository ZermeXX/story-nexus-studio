import {draftWords} from './histovivaAnchorDraft';

export type SpeechSection={start_sample:number;end_sample:number;start_word:number;end_word:number};
export type LongSpeechPlan={version:1;project_id:string;language:'en'|'ru';source_text:string;spoken_text:string;normalization_map:unknown;script_sha256:string;spoken_sha256:string;wav_sha256:string;sections:SpeechSection[]};
export type LongSpeechDraft={version:'long-scene-draft-1';project_id:string;script_sha256:string;spoken_sha256:string;wav_sha256:string;sample_rate:48000;sample_count:number;sections:SpeechSection[];candidates:({word_id:string;text:string;start_sample:number;end_sample:number}|null)[];audio_text_verified:false;alignment_status:'unresolved';production_ready:false};

export function speechSections(text:string,count:number,wordCount:number):SpeechSection[]{
 if(!Number.isSafeInteger(count)||count<1||count>86400000||count%1600||!wordCount)throw Error('Неверная длина WAV или пустой текст.');
 const pairs=text.trim()?text.trim().split(/\r?\n/).map(line=>{
  const parts=line.trim().split(/\s+/);
  if(parts.length!==2||!/^\d+(\.\d{1,6})?$/.test(parts[0])||!/^\d+$/.test(parts[1]))throw Error('Строка границы: секунды и номер последнего слова.');
  return [Math.round(Number(parts[0])*48000),Number(parts[1])];
 }):[];
 if(pairs.length>=120)throw Error('Максимум 120 секций.');
 pairs.push([count,wordCount]);
 let start=0,word=0;
 return pairs.map(([end,endWord])=>{
  if(!Number.isSafeInteger(end)||!Number.isSafeInteger(endWord)||end<=start||end>count||end-start>2880000||
     endWord<=word||endWord>wordCount||endWord-word>512)throw Error('Каждая секция должна быть не длиннее 60 секунд и содержать 1–512 последовательных слов.');
  const section={start_sample:start,end_sample:end,start_word:word,end_word:endWord};
  start=end;word=endWord;return section;
 });
}

export function validateLongSpeechDraft(value:unknown,plan:Pick<LongSpeechPlan,'project_id'|'spoken_text'|'script_sha256'|'spoken_sha256'|'wav_sha256'|'sections'>,count:number):LongSpeechDraft{
 const d=value as LongSpeechDraft,words=draftWords(plan.spoken_text);
 if(!d||d.version!=='long-scene-draft-1'||d.project_id!==plan.project_id||d.script_sha256!==plan.script_sha256||
    d.spoken_sha256!==plan.spoken_sha256||d.wav_sha256!==plan.wav_sha256||d.sample_rate!==48000||d.sample_count!==count||
    d.audio_text_verified!==false||d.alignment_status!=='unresolved'||d.production_ready!==false||
    JSON.stringify(d.sections)!==JSON.stringify(plan.sections)||!Array.isArray(d.candidates)||d.candidates.length!==words.length)
  throw Error('Черновик не совпадает с WAV, сценарием или секциями.');
 let last=0;
 for(const section of plan.sections){
  last=section.start_sample;
  for(let i=section.start_word;i<section.end_word;i++){
   const r=d.candidates[i];
   if(r===null)continue;
   if(!r||r.word_id!==words[i].id||r.text!==words[i].text||!Number.isSafeInteger(r.start_sample)||
      !Number.isSafeInteger(r.end_sample)||r.start_sample<last||r.end_sample<=r.start_sample||r.end_sample>section.end_sample)
    throw Error('Неверный интервал слова '+(i+1));
   last=r.end_sample;
  }
 }
 return d;
}

