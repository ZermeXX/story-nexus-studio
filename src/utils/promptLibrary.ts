// Plain-text utility library. No network, execution or project payload integration.
export const PROMPT_CATEGORIES=['research','script','art','voice','ambient','montage','cover','growth','development'] as const;
export type PromptCategory=typeof PROMPT_CATEGORIES[number];
export const PROMPT_STATUS=['draft','reviewed','rejected'] as const;
export type PromptStatus=typeof PROMPT_STATUS[number];
export const PROMPT_LANGUAGES=['ru','en'] as const;
export type PromptLanguage=typeof PROMPT_LANGUAGES[number];
export type PromptDraft={language:PromptLanguage;title:string;text:string;category:PromptCategory;source:string;license:string;status:PromptStatus;favorite:boolean};
export type PromptEntry=PromptDraft&{id:string;groupId:string;version:number};
export type PromptLibrary={revision:number;entries:PromptEntry[]};
export const PROMPT_KEY='nexus-prompts:v1';
const LEGACY_MAX_BYTES=2*1024*1024;
// Reserve bounded space for language/group identifiers of existing maximum-size backups.
export const PROMPT_MAX_BYTES=LEGACY_MAX_BYTES+128*1024;
export const PROMPT_MAX_ENTRIES=400;
const MAX_TEXT=20000;
const guard='Сохрани 13 правил, два стандарта, HCQS-1.0, NDQ-1.0, Legacy Gate, Premium Neon, FREE ONLY и CPU. Без изменения GitHub и утверждённых производственных материалов без отдельного разрешения.';
const seed=(id:string,title:string,category:PromptCategory,text:string):PromptEntry=>({id,groupId:id,language:'ru',title,category,text:text+' '+guard,source:'Оригинальная инструкция Histoviva',license:'Оригинальный текст; внешняя лицензия не применяется',status:'reviewed',favorite:false,version:1});
function russianSeeds():PromptEntry[]{return [
 seed('histoviva-source-v1','Проверка исторических источников','research','Для каждого существенного исторического утверждения установи первоисточник, автора, дату, независимость подтверждений и возможную заинтересованность автора. Раздели сведения на подтверждённые факты, обоснованные гипотезы, предания и неподтверждённые утверждения. Для архивных материалов отдельно проверь происхождение и права использования. Не выдумывай отсутствующие доказательства. Представь утверждение, источник, статус достоверности и ограничения.'),
 seed('histoviva-paper-v1','Анализ научных исследований','research','Изучи доступный оригинал научной публикации. Определи исследовательский вопрос, методологию, фактические результаты, ограничения и альтернативные интерпретации. Отдели выводы авторов от собственных предположений. Установи, какие выводы допустимо использовать в документальном фильме без искажения научного смысла. Представь доказательства, ограничения и допустимые формулировки для сценария.'),
 seed('histoviva-premortem-v1','Предупреждение технических сбоев','development','Перед новой критической или ресурсоёмкой операцией Story Nexus Studio или Story Nexus Render определи до трёх наиболее существенных рисков. Для каждого укажи основание, ранний признак сбоя, способ предотвращения и безопасное восстановление. Используй существующие результаты проверок. Не повторяй принятую регрессию без необходимости. Не запускай операции без разрешения. Представь риски, меры защиты и обоснованное решение READY или BLOCKED. Только main; не изменяй принятый мастер-WAV, 124 границы и материалы Voynich R2.')
];}
const guardEn='Preserve all 13 rules, both standards, HCQS-1.0, NDQ-1.0, Legacy Gate, Premium Neon, FREE ONLY and CPU. Do not modify GitHub or approved production materials without separate permission.';
const translations:Record<string,[string,string]>={
 'histoviva-source-v1':['Historical source verification','For every material historical claim, identify the primary source, author, date, independence of corroboration and potential author bias. Separate established facts, supported hypotheses, traditions and unverified claims. Verify the provenance and usage rights of archival materials separately. Never invent missing evidence. Present the claim, source, reliability status and limitations.'],
 'histoviva-paper-v1':['Scientific research analysis','Read the available original scientific publication. Identify the research question, methodology, actual findings, limitations and alternative interpretations. Distinguish the authors’ conclusions from your own assumptions. Determine which findings can be used in a documentary without distorting their scientific meaning. Present evidence, limitations and suitable wording for the script.'],
 'histoviva-premortem-v1':['Technical failure prevention','Before a new critical or resource-intensive Story Nexus Studio or Story Nexus Render operation, identify up to three material risks. For each, state the evidence, early failure indicator, prevention and safe recovery. Reuse existing verification results. Do not repeat accepted regression unnecessarily. Do not execute operations without permission. Present risks, safeguards and a reasoned READY or BLOCKED decision. Main only; do not alter the accepted master WAV, 124 boundaries or Voynich R2 materials.']
};
function englishSeed(ru:PromptEntry):PromptEntry{
 const [title,text]=translations[ru.id];
 return {...ru,id:ru.id+'-en',language:'en',title,text:text+' '+guardEn,source:'Original Histoviva instruction',license:'Original text; no external license applies',status:'draft',favorite:false,version:1};
}
export function initialPrompts():PromptEntry[]{return russianSeeds().flatMap(ru=>[ru,englishSeed(ru)]);}
export function blankPrompt():PromptDraft{return {language:'ru',title:'',text:'',category:'research',source:'',license:'',status:'draft',favorite:false};}
function record(value:unknown,keys:readonly string[]):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!keys.includes(k)))throw Error('Недопустимая структура библиотеки промптов.');
 return value as Record<string,unknown>;
}
function bounded(value:unknown,max:number,required=false):string{
 if(typeof value!=='string'||value.length>max||required&&!value.trim())throw Error('Некорректное или слишком длинное текстовое поле.');
 return value;
}
const legacyFields=['title','text','category','source','license','status','favorite'] as const;
const fields=[...legacyFields,'language'] as const;
function draftValues(v:Record<string,unknown>):PromptDraft{
 if(!PROMPT_LANGUAGES.includes(v.language as PromptLanguage)||!PROMPT_CATEGORIES.includes(v.category as PromptCategory)||!PROMPT_STATUS.includes(v.status as PromptStatus)||typeof v.favorite!=='boolean')throw Error('Некорректная категория или статус.');
 return {language:v.language as PromptLanguage,title:bounded(v.title,160,true).trim(),text:bounded(v.text,MAX_TEXT,true),category:v.category as PromptCategory,source:bounded(v.source,500),license:bounded(v.license,300),status:v.status as PromptStatus,favorite:v.favorite};
}
export function validatePromptDraft(value:unknown):PromptDraft{return draftValues(record(value,fields));}
function entry(value:unknown,legacy=false):PromptEntry{
 const v=record(value,legacy?[...legacyFields,'id','version']:[...fields,'id','groupId','version']);
 const id=bounded(v.id,100,true),groupId=legacy?id:bounded(v.groupId,100,true);
 if(!/^[a-zA-Z0-9_-]+$/.test(id)||!/^[a-zA-Z0-9_-]+$/.test(groupId)||!Number.isSafeInteger(v.version)||Number(v.version)<1)throw Error('Некорректная версия или идентификатор.');
 return {...draftValues(legacy?{...v,language:'ru'}:v),id,groupId,version:Number(v.version)};
}
// Normalize line endings and surrounding whitespace only; case and internal whitespace matter.
const contentKey=(text:string)=>text.replace(/\r\n?/g,'\n').trim();
function sizeCheck(entries:PromptEntry[]){
 if(entries.length>PROMPT_MAX_ENTRIES||new TextEncoder().encode(JSON.stringify({schema:'nexus-prompts',version:2,entries})).length>PROMPT_MAX_BYTES)throw Error('Превышен лимит библиотеки (400 вариантов или 2176 КиБ).');
}
export function validatePromptEntries(value:unknown,allowDuplicates=false,legacy=false):PromptEntry[]{
 if(!Array.isArray(value)||value.length>PROMPT_MAX_ENTRIES)throw Error('Некорректный список промптов.');
 const entries=value.map(v=>entry(v,legacy));sizeCheck(entries);
 if(!allowDuplicates&&(new Set(entries.map(e=>e.id)).size!==entries.length||new Set(entries.map(e=>e.groupId+':'+e.language)).size!==entries.length||new Set(entries.map(e=>contentKey(e.text))).size!==entries.length))throw Error('Дубликат промпта или идентификатора.');
 return entries;
}
export function parsePromptBackup(raw:string):PromptEntry[]{
 if(new TextEncoder().encode(raw).length>PROMPT_MAX_BYTES)throw Error('Файл превышает 2176 КиБ.');
 const v=record(JSON.parse(raw),['schema','version','entries']);
 if(v.schema!=='nexus-prompts'||(v.version!==1&&v.version!==2))throw Error('Неизвестный формат резервной копии.');
 if(v.version===1&&new TextEncoder().encode(raw).length>LEGACY_MAX_BYTES)throw Error('Файл v1 превышает 2 МиБ.');
 return validatePromptEntries(v.entries,true,v.version===1);
}
export function promptBackup(entries:PromptEntry[]):string{
 return JSON.stringify({schema:'nexus-prompts',version:2,entries:validatePromptEntries(entries)});
}
export type PromptMutation={type:'save';draft:PromptDraft;id?:string;groupId?:string}|{type:'delete';id:string}|{type:'deleteGroup';id:string}|{type:'favorite';id:string}|{type:'import';entries:PromptEntry[]};
export function changePrompts(old:PromptEntry[],mutation:PromptMutation):{entries:PromptEntry[];added:number;skipped:number}{
 const current=validatePromptEntries(old);let next=current;let added=0,skipped=0;
 if(mutation.type==='import'){
  const incoming=validatePromptEntries(mutation.entries,true),ids=new Set(current.map(e=>e.id)),texts=new Set(current.map(e=>contentKey(e.text)));next=[...current];
  const mapped=new Map<string,string>();
  for(const item of incoming){
   const key=contentKey(item.text);if(texts.has(key)){skipped++;continue;}
   let id=item.id;while(ids.has(id))id=crypto.randomUUID();
   // Imported review labels are assertions from another file, not trusted review.
   let groupId=mapped.get(item.groupId)??item.groupId;
   // A collided card is linked only if a matching local variant proves identity.
   if(!mapped.has(item.groupId)&&next.some(e=>e.groupId===groupId)){
    const matching=incoming.some(i=>i.groupId===item.groupId&&next.some(e=>e.groupId===groupId&&e.language===i.language&&contentKey(e.text)===contentKey(i.text)));
    if(!matching)groupId=crypto.randomUUID();
   }
   if(next.some(e=>e.groupId===groupId&&e.language===item.language))groupId=crypto.randomUUID();
   mapped.set(item.groupId,groupId);
   next.push({...item,id,groupId,status:'draft'});ids.add(id);texts.add(key);added++;
  }
 } else if(mutation.type==='save'){
  const draft=validatePromptDraft(mutation.draft);
  const previous=mutation.id===undefined?undefined:current.find(e=>e.id===mutation.id);
  if(mutation.id!==undefined&&!previous)throw Error('Промпт больше не существует.');
  if(current.some(e=>e.id!==previous?.id&&contentKey(e.text)===contentKey(draft.text)))throw Error('Такой текст уже есть в библиотеке.');
  if(mutation.groupId&&!current.some(e=>e.groupId===mutation.groupId))throw Error('Карточка больше не существует.');
  const id=previous?.id??crypto.randomUUID(),groupId=previous?.groupId??mutation.groupId??id;
  if(current.some(e=>e.id!==id&&e.groupId===groupId&&e.language===draft.language))throw Error('Этот язык уже есть в карточке.');
  const changed=previous&&fields.some(k=>k!=='favorite'&&previous[k]!==draft[k]);
  const saved={...draft,id,groupId,version:previous?(changed?previous.version+1:previous.version):1};
  next=previous?current.map(e=>e.id===previous.id?saved:e):[...current,saved];added=previous?0:1;
 } else if(mutation.type==='deleteGroup'){
  if(!current.some(e=>e.groupId===mutation.id))throw Error('Карточка больше не существует.');
  next=current.filter(e=>e.groupId!==mutation.id);
 } else {
  if(!current.some(e=>e.id===mutation.id))throw Error('Промпт больше не существует.');
  next=mutation.type==='delete'?current.filter(e=>e.id!==mutation.id):current.map(e=>e.id===mutation.id?{...e,favorite:!e.favorite}:e);
 }
 return {entries:validatePromptEntries(next),added,skipped};
}
// Same IndexedDB key and store; one-time migration, never resurrect deleted seeds.
export function promptLibraryRecord(value:unknown):PromptLibrary{
 const v=record(value,['key','revision','entries','format']);
 if(v.key!==PROMPT_KEY||!Number.isSafeInteger(v.revision)||Number(v.revision)<1||(v.format!==undefined&&v.format!==2))throw Error('Некорректная библиотека промптов.');
 const legacy=v.format===undefined;
 let entries=validatePromptEntries(v.entries,false,legacy);
 if(legacy){
  for(const original of russianSeeds()){
   const saved=entries.find(e=>e.id===original.id&&e.text===original.text);
   if(!saved)continue;
   const en=englishSeed(original);
   if(entries.some(e=>e.id===en.id||contentKey(e.text)===contentKey(en.text)))continue;
   // If a legacy library is at capacity, preserve every existing record.
   try{entries=validatePromptEntries([...entries,en]);}catch{ /* capacity retained */ }
  }
 }
 return {revision:Number(v.revision)+(legacy?1:0),entries};
}
export function groupPrompts(entries:PromptEntry[]):PromptEntry[][]{
 const groups=new Map<string,PromptEntry[]>();
 for(const entry of entries){const group=groups.get(entry.groupId)??[];group.push(entry);groups.set(entry.groupId,group);}
 return [...groups.values()].map(group=>group.sort((a,b)=>a.language===b.language?0:a.language==='ru'?-1:1));
}
export function filterPrompts(entries:PromptEntry[],query:string,category:PromptCategory|'all',favorites:boolean):PromptEntry[]{
 const q=query.trim().toLocaleLowerCase();
 return entries.filter(e=>(category==='all'||e.category===category)&&(!favorites||e.favorite)&&(!q||[e.title,e.text,e.source,e.license].some(s=>s.toLocaleLowerCase().includes(q))));
}
