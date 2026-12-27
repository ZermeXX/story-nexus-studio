import {MAX_SUBTITLE_BYTES,preserveSrt} from './subtitleIntegrity.ts';

export type ReferenceSource = {videoId:string;url:string;metadata:'not-requested'|'unavailable'|'available';title?:string;author?:string};
export type ReferenceTextStats = {format:'srt'|'txt';words:number;sentences:number;questions:number;paragraphs:number;cueCount:number|null;spanSeconds:number|null;wordsPerMinute:number|null;first30Words:number|null;overlappingCues:boolean};
export type ReferenceReport = {version:1;source:ReferenceSource|null;transcript:ReferenceTextStats|null};
const idPattern=/^[A-Za-z0-9_-]{11}$/;
const hosts=new Set(['youtube.com','www.youtube.com','m.youtube.com','youtu.be']);
export function parseReferenceUrl(raw:string):ReferenceSource {
 if(raw.length>2048)throw new Error('Слишком длинная ссылка');
 let u:URL;try{u=new URL(raw.trim());}catch{throw new Error('Введите HTTPS-ссылку YouTube');}
 if(u.protocol!=='https:'||!hosts.has(u.hostname)||u.username||u.password||u.port)throw new Error('Разрешены только HTTPS-ссылки YouTube');
 const parts=u.pathname.split('/').filter(Boolean);
 const id=u.hostname==='youtu.be'&&parts.length===1?parts[0]:u.pathname==='/watch'?u.searchParams.get('v'):parts.length===2&&['shorts','live','embed'].includes(parts[0])?parts[1]:null;
 if(!id||!idPattern.test(id))throw new Error('Некорректный идентификатор YouTube');
 return {videoId:id,url:'https://www.youtube.com/watch?v='+id,metadata:'not-requested'};
}
const safeLabel=(v:unknown):string|undefined=>typeof v==='string'&&v.trim()?v.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,300):undefined;
/** Explicit request, public metadata only. No credentials, redirects, media, scraping or paid APIs. */
export async function lookupReferenceMetadata(source:ReferenceSource,signal:AbortSignal,fetcher:typeof fetch=fetch):Promise<ReferenceSource>{
 const clean=parseReferenceUrl(source.url);
 const endpoint=new URL('https://www.youtube.com/oembed');
 endpoint.searchParams.set('url',clean.url);endpoint.searchParams.set('format','json');
 try{
  const res=await fetcher(endpoint,{signal,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
  if(!res.ok)throw new Error('Metadata unavailable');
  const data:unknown=await res.json();
  if(!data||typeof data!=='object')throw new Error('Metadata unavailable');
  const obj=data as Record<string,unknown>,title=safeLabel(obj.title),author=safeLabel(obj.author_name);
  if(!title&&!author)throw new Error('Metadata unavailable');
  return {...clean,metadata:'available',...(title?{title}:{}),...(author?{author}:{})};
 }catch{return {...clean,metadata:'unavailable'};}
}
const countWords=(text:string)=>Array.from(text.matchAll(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu)).length;
const stripMarkup=(text:string)=>text.replace(/<[^>\n]*>/g,' ').replace(/\{\\[^}\n]*\}/g,' ');
function ms(t:string){const [h,m,s,f]=t.split(/[:,]/).map(Number);return ((h*60+m)*60+s)*1000+f;}
export function analyzeReferenceText(raw:string,format:'srt'|'txt'):ReferenceTextStats{
 if(new TextEncoder().encode(raw).length>MAX_SUBTITLE_BYTES)throw new Error('Лимит файла: 2 МБ');
 const normalized=raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
 if(!normalized||normalized.includes('\u0000'))throw new Error('Пустой или некорректный текст');
 let text=normalized, paragraphs=normalized.split(/\n[ \t]*\n+/).length,cueCount:number|null=null,spanSeconds:number|null=null,first30Words:number|null=null,overlappingCues=false;
 if(format==='srt'){
  preserveSrt(raw);
  const cues=normalized.split(/\n[ \t]*\n+/).map(block=>{
   const [,timing,...body]=block.split('\n');
   const times=timing.match(/\d{2,}:[0-5]\d:[0-5]\d,\d{3}/g)!;
   return {start:ms(times[0]),end:ms(times[1]),text:stripMarkup(body.join(' '))};
  }).sort((a,b)=>a.start-b.start);
  cueCount=cues.length;paragraphs=0;text=cues.map(c=>c.text).join(' ');
  let end=cues[0].start;
  for(const c of cues){if(c.start<end)overlappingCues=true;end=Math.max(end,c.end);}
  spanSeconds=(end-cues[0].start)/1000;
  // Only fully covered cues: no invented word-level timestamps.
  first30Words=cues.filter(c=>c.end<=30000).reduce((n,c)=>n+countWords(c.text),0);
 }
 const words=countWords(text);
 if(!words)throw new Error('Текст не содержит слов');
 const sentences=(text.match(/[.!?…]+(?=\s|$)/g)||[]).length;
 return {format,words,sentences,questions:(text.match(/\?/g)||[]).length,paragraphs,cueCount,spanSeconds,wordsPerMinute:spanSeconds&&!overlappingCues?Math.round(words*60/spanSeconds):null,first30Words,overlappingCues};
}
export function validateReferenceReport(input:unknown):ReferenceReport{
 const object=(v:unknown):Record<string,unknown>=>{if(!v||typeof v!=='object'||Array.isArray(v))throw new Error('Invalid reference report');return v as Record<string,unknown>;};
 const a=object(input);if(a.version!==1)throw new Error('Invalid reference version');
 let source:ReferenceSource|null=null,transcript:ReferenceTextStats|null=null;
 if(a.source!==null){
  const s=object(a.source);
  if(typeof s.url!=='string')throw new Error('Invalid reference URL');
  const parsed=parseReferenceUrl(s.url);
  if(s.url!==parsed.url||s.videoId!==parsed.videoId||!['not-requested','unavailable','available'].includes(String(s.metadata)))throw new Error('Invalid reference source');
  const metadata=s.metadata as ReferenceSource['metadata'];
  const title=safeLabel(s.title),author=safeLabel(s.author);
  if(metadata==='available'&&!title&&!author)throw new Error('Missing metadata');
  source={...parsed,metadata,...(metadata==='available'&&title?{title}:{}),...(metadata==='available'&&author?{author}:{})};
 }
 if(a.transcript!==null){
  const t=object(a.transcript);
  const int=(v:unknown,min=0,max=MAX_SUBTITLE_BYTES):number=>{if(typeof v!=='number'||!Number.isSafeInteger(v)||v<min||v>max)throw new Error('Invalid reference metric');return v;};
  if(t.format!=='srt'&&t.format!=='txt'||typeof t.overlappingCues!=='boolean')throw new Error('Invalid transcript format');
  const words=int(t.words,1),sentences=int(t.sentences),questions=int(t.questions),paragraphs=int(t.paragraphs);
  if(t.format==='txt'){
   if(t.cueCount!==null||t.spanSeconds!==null||t.wordsPerMinute!==null||t.first30Words!==null||t.overlappingCues||!paragraphs)throw new Error('Invalid TXT metrics');
   transcript={format:'txt',words,sentences,questions,paragraphs,cueCount:null,spanSeconds:null,wordsPerMinute:null,first30Words:null,overlappingCues:false};
  }else{
   if(paragraphs!==0||typeof t.spanSeconds!=='number'||!Number.isFinite(t.spanSeconds)||t.spanSeconds<=0||t.spanSeconds>Number.MAX_SAFE_INTEGER/1000)throw new Error('Invalid SRT span');
   const expected=t.overlappingCues?null:Math.round(words*60/t.spanSeconds);
   if(t.wordsPerMinute!==expected)throw new Error('Invalid speech rate');
   transcript={format:'srt',words,sentences,questions,paragraphs,cueCount:int(t.cueCount,1),spanSeconds:t.spanSeconds,wordsPerMinute:expected,first30Words:int(t.first30Words,0,words),overlappingCues:t.overlappingCues};
  }
 }
 if(!source&&!transcript)throw new Error('Empty reference report');
 return {version:1,source,transcript};
}
export function referenceMarkdown(report:ReferenceReport):string{
 const r=validateReferenceReport(report),s=r.source,t=r.transcript;
 const plain=(v:string)=>v.replace(/[\\`*_{}\[\]()<>#!|~]/g,'\\$&');
 const lines=['# Nexus Reference v1.0','', '## Источник'];
 if(s)lines.push('- YouTube: '+s.url,'- Метаданные: '+({available:'доступны',unavailable:'недоступны', 'not-requested':'не запрашивались'}[s.metadata]),...(s.title?['- Название: '+plain(s.title)]:[]),...(s.author?['- Автор: '+plain(s.author)]:[]));
 else lines.push('- Локальный текст без ссылки');
 lines.push('','## Измеренные текстовые признаки');
 if(t){
  lines.push('- Формат: '+t.format.toUpperCase(),'- Слов: '+t.words,'- Конечные знаки предложений (приблизительно): '+t.sentences,'- Вопросительные знаки: '+t.questions);
  if(t.format==='txt')lines.push('- Абзацев: '+t.paragraphs,'- Темп речи: недоступен без таймкодов');
  else lines.push('- Субтитровых блоков: '+t.cueCount,'- Интервал субтитров, с: '+t.spanSeconds,'- Средний темп текста, слов/мин: '+(t.wordsPerMinute??'недоступен (перекрытие блоков)'),'- Слов в полностью завершённых блоках до 00:30: '+t.first30Words);
 }else lines.push('- Нет разрешённой расшифровки; содержание не анализировалось.');
 lines.push('','## Рекомендации (не автоматические выводы)','- Проверить начало на ясный оригинальный хук и вопрос зрителя.','- Проверить переходы между смысловыми блоками и темп диктора.','- Сформировать собственный сценарий и проверить исторические факты, гипотезы и происхождение материалов по HCQS-1.0.','','## Ограничения','- Субтитры не определяют монтажные склейки, удержание, визуальный стиль или достоверность фактов.','- Исходный текст не сохраняется и не экспортируется.','- Не изменяет сценарий, звук, таймлайн, длительность сцен или рендер.','');
 return lines.join('\n');
}
