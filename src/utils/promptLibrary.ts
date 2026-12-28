// Plain-text utility library. No network, execution or project payload integration.
export const PROMPT_CATEGORIES=['research','script','art','voice','ambient','montage','cover','growth','development'] as const;
export type PromptCategory=typeof PROMPT_CATEGORIES[number];
export const PROMPT_STATUS=['draft','reviewed','rejected'] as const;
export type PromptStatus=typeof PROMPT_STATUS[number];
export type PromptDraft={title:string;text:string;category:PromptCategory;source:string;license:string;status:PromptStatus;favorite:boolean};
export type PromptEntry=PromptDraft&{id:string;version:number};
export type PromptLibrary={revision:number;entries:PromptEntry[]};
export const PROMPT_KEY='nexus-prompts:v1';
export const PROMPT_MAX_BYTES=2*1024*1024;
export const PROMPT_MAX_ENTRIES=400;
const MAX_TEXT=20000;
const guard='Сохрани 13 правил, два стандарта, HCQS-1.0, NDQ-1.0, Legacy Gate, Premium Neon, FREE ONLY и CPU. Без изменения GitHub и утверждённых производственных материалов без отдельного разрешения.';
const seed=(id:string,title:string,category:PromptCategory,text:string):PromptEntry=>({id,title,category,text:text+' '+guard,source:'Оригинальная инструкция Histoviva',license:'Оригинальный текст; внешняя лицензия не применяется',status:'reviewed',favorite:false,version:1});
export function initialPrompts():PromptEntry[]{return [
 seed('histoviva-source-v1','Проверка исторических источников','research','Для каждого существенного исторического утверждения установи первоисточник, автора, дату, независимость подтверждений и возможную заинтересованность автора. Раздели сведения на подтверждённые факты, обоснованные гипотезы, предания и неподтверждённые утверждения. Для архивных материалов отдельно проверь происхождение и права использования. Не выдумывай отсутствующие доказательства. Представь утверждение, источник, статус достоверности и ограничения.'),
 seed('histoviva-paper-v1','Анализ научных исследований','research','Изучи доступный оригинал научной публикации. Определи исследовательский вопрос, методологию, фактические результаты, ограничения и альтернативные интерпретации. Отдели выводы авторов от собственных предположений. Установи, какие выводы допустимо использовать в документальном фильме без искажения научного смысла. Представь доказательства, ограничения и допустимые формулировки для сценария.'),
 seed('histoviva-premortem-v1','Предупреждение технических сбоев','development','Перед новой критической или ресурсоёмкой операцией Story Nexus Studio или Story Nexus Render определи до трёх наиболее существенных рисков. Для каждого укажи основание, ранний признак сбоя, способ предотвращения и безопасное восстановление. Используй существующие результаты проверок. Не повторяй принятую регрессию без необходимости. Не запускай операции без разрешения. Представь риски, меры защиты и обоснованное решение READY или BLOCKED. Только main; не изменяй принятый мастер-WAV, 124 границы и материалы Voynich R2.')
];}
export function blankPrompt():PromptDraft{return {title:'',text:'',category:'research',source:'',license:'',status:'draft',favorite:false};}
function record(value:unknown,keys:readonly string[]):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!keys.includes(k)))throw Error('Недопустимая структура библиотеки промптов.');
 return value as Record<string,unknown>;
}
function bounded(value:unknown,max:number,required=false):string{
 if(typeof value!=='string'||value.length>max||required&&!value.trim())throw Error('Некорректное или слишком длинное текстовое поле.');
 return value;
}
const fields=['title','text','category','source','license','status','favorite'] as const;
function draftValues(v:Record<string,unknown>):PromptDraft{
 if(!PROMPT_CATEGORIES.includes(v.category as PromptCategory)||!PROMPT_STATUS.includes(v.status as PromptStatus)||typeof v.favorite!=='boolean')throw Error('Некорректная категория или статус.');
 return {title:bounded(v.title,160,true).trim(),text:bounded(v.text,MAX_TEXT,true),category:v.category as PromptCategory,source:bounded(v.source,500),license:bounded(v.license,300),status:v.status as PromptStatus,favorite:v.favorite};
}
export function validatePromptDraft(value:unknown):PromptDraft{return draftValues(record(value,fields));}
function entry(value:unknown):PromptEntry{
 const v=record(value,[...fields,'id','version']);
 const id=bounded(v.id,100,true);
 if(!/^[a-zA-Z0-9_-]+$/.test(id)||!Number.isSafeInteger(v.version)||Number(v.version)<1)throw Error('Некорректная версия или идентификатор.');
 return {...draftValues(v),id,version:Number(v.version)};
}
// Normalize line endings and surrounding whitespace only; case and internal whitespace matter.
const contentKey=(text:string)=>text.replace(/\r\n?/g,'\n').trim();
function sizeCheck(entries:PromptEntry[]){
 if(entries.length>PROMPT_MAX_ENTRIES||new TextEncoder().encode(JSON.stringify({schema:'nexus-prompts',version:1,entries})).length>PROMPT_MAX_BYTES)throw Error('Превышен лимит библиотеки (400 записей или 2 МиБ).');
}
export function validatePromptEntries(value:unknown,allowDuplicates=false):PromptEntry[]{
 if(!Array.isArray(value)||value.length>PROMPT_MAX_ENTRIES)throw Error('Некорректный список промптов.');
 const entries=value.map(entry);sizeCheck(entries);
 if(!allowDuplicates&&(new Set(entries.map(e=>e.id)).size!==entries.length||new Set(entries.map(e=>contentKey(e.text))).size!==entries.length))throw Error('Дубликат промпта или идентификатора.');
 return entries;
}
export function parsePromptBackup(raw:string):PromptEntry[]{
 if(new TextEncoder().encode(raw).length>PROMPT_MAX_BYTES)throw Error('Файл превышает 2 МиБ.');
 const v=record(JSON.parse(raw),['schema','version','entries']);
 if(v.schema!=='nexus-prompts'||v.version!==1)throw Error('Неизвестный формат резервной копии.');
 return validatePromptEntries(v.entries,true);
}
export function promptBackup(entries:PromptEntry[]):string{
 return JSON.stringify({schema:'nexus-prompts',version:1,entries:validatePromptEntries(entries)});
}
export type PromptMutation={type:'save';draft:PromptDraft;id?:string}|{type:'delete';id:string}|{type:'favorite';id:string}|{type:'import';entries:PromptEntry[]};
export function changePrompts(old:PromptEntry[],mutation:PromptMutation):{entries:PromptEntry[];added:number;skipped:number}{
 const current=validatePromptEntries(old);let next=current;let added=0,skipped=0;
 if(mutation.type==='import'){
  const incoming=validatePromptEntries(mutation.entries,true),ids=new Set(current.map(e=>e.id)),texts=new Set(current.map(e=>contentKey(e.text)));next=[...current];
  for(const item of incoming){
   const key=contentKey(item.text);if(texts.has(key)){skipped++;continue;}
   let id=item.id;while(ids.has(id))id=crypto.randomUUID();
   // Imported review labels are assertions from another file, not trusted review.
   next.push({...item,id,status:'draft'});ids.add(id);texts.add(key);added++;
  }
 } else if(mutation.type==='save'){
  const draft=validatePromptDraft(mutation.draft);
  const previous=mutation.id===undefined?undefined:current.find(e=>e.id===mutation.id);
  if(mutation.id!==undefined&&!previous)throw Error('Промпт больше не существует.');
  if(current.some(e=>e.id!==previous?.id&&contentKey(e.text)===contentKey(draft.text)))throw Error('Такой текст уже есть в библиотеке.');
  const changed=previous&&fields.some(k=>k!=='favorite'&&previous[k]!==draft[k]);
  const saved={...draft,id:previous?.id??crypto.randomUUID(),version:previous?(changed?previous.version+1:previous.version):1};
  next=previous?current.map(e=>e.id===previous.id?saved:e):[...current,saved];added=previous?0:1;
 } else {
  if(!current.some(e=>e.id===mutation.id))throw Error('Промпт больше не существует.');
  next=mutation.type==='delete'?current.filter(e=>e.id!==mutation.id):current.map(e=>e.id===mutation.id?{...e,favorite:!e.favorite}:e);
 }
 return {entries:validatePromptEntries(next),added,skipped};
}
export function promptLibraryRecord(value:unknown):PromptLibrary{
 const v=record(value,['key','revision','entries']);
 if(v.key!==PROMPT_KEY||!Number.isSafeInteger(v.revision)||Number(v.revision)<1)throw Error('Некорректная библиотека промптов.');
 return {revision:Number(v.revision),entries:validatePromptEntries(v.entries)};
}
export function filterPrompts(entries:PromptEntry[],query:string,category:PromptCategory|'all',favorites:boolean):PromptEntry[]{
 const q=query.trim().toLocaleLowerCase();
 return entries.filter(e=>(category==='all'||e.category===category)&&(!favorites||e.favorite)&&(!q||[e.title,e.text,e.source,e.license].some(s=>s.toLocaleLowerCase().includes(q))));
}
