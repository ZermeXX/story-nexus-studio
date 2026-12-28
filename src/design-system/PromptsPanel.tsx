import {useEffect,useId,useRef,useState} from 'react';
import {Button,Input,Panel,Select,StatusBadge,Toggle} from './components';
import {NexusConfirmDialog} from './NexusConfirmDialog';
import type {ProjectStorage} from '../utils/projectStorage';
import {blankPrompt,filterPrompts,groupPrompts,PROMPT_LANGUAGES,parsePromptBackup,promptBackup,PROMPT_CATEGORIES,PROMPT_MAX_BYTES,PROMPT_STATUS,type PromptCategory,type PromptLanguage,type PromptDraft,type PromptEntry,type PromptLibrary,type PromptMutation} from '../utils/promptLibrary';

const categories:Record<PromptCategory,string>={research:'Исследования',script:'Сценарий',art:'Изображения и видео',voice:'Озвучивание',ambient:'Атмосфера',montage:'Монтаж',cover:'Обложки',growth:'Продвижение',development:'Разработка'};
const statuses={draft:'Не проверен',reviewed:'Проверен',rejected:'Отклонён'} as const;
const touch='min-h-11';
export function PromptsPanel({storage,active}:{storage:ProjectStorage;active:boolean}){
 const [library,setLibrary]=useState<PromptLibrary|null>(null);
 const [draft,setDraft]=useState<PromptDraft|null>(null);
 const [editingId,setEditingId]=useState<string|undefined>();
 const [editingGroup,setEditingGroup]=useState<string|undefined>();
 const [query,setQuery]=useState(''),[category,setCategory]=useState<PromptCategory|'all'>('all'),[favorites,setFavorites]=useState(false);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 const [deleting,setDeleting]=useState<{entry:PromptEntry;whole:boolean}|null>(null);
 const pending=useRef(false),mounted=useRef(false);
 const textId=useId();
 const titleRef=useRef<HTMLDivElement>(null);
 const initialDraft=useRef<PromptDraft|null>(null),editorTrigger=useRef<HTMLElement|null>(null);
 const dirty=!!draft&&JSON.stringify(draft)!==JSON.stringify(initialDraft.current);
 useEffect(()=>{
  if(!dirty)return;
  const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
  window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);
 },[dirty]);
 function failure(e:unknown){setError(e instanceof Error?e.message:'Операция не выполнена.');}
 async function load(){
  if(pending.current)return;pending.current=true;setBusy(true);setError('');
  try{const data=await storage.promptLibrary();if(mounted.current)setLibrary(data);}
  catch(e){if(mounted.current)failure(e);}
  finally{pending.current=false;if(mounted.current)setBusy(false);}
 }
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{if(active&&!draft)void load();},[active,storage]); // Preserve unsaved editor when navigating away.
 async function mutate(mutation:PromptMutation,success:string){
  if(!library||pending.current)return false;
  pending.current=true;setBusy(true);setError('');setMessage('');
  try{const next=await storage.promptLibrary(library.revision,mutation);if(mounted.current){setLibrary(next);setMessage(mutation.type==='import'?'Импорт: добавлено '+next.added+', пропущено дубликатов '+next.skipped+'. Новые записи требуют проверки.':success);}return true;}
  catch(e){if(mounted.current)failure(e);return false;}
  finally{pending.current=false;if(mounted.current)setBusy(false);}
 }
 function edit(trigger:HTMLElement,entry?:PromptEntry,groupId?:string,language:PromptLanguage='ru'){
  editorTrigger.current=trigger;
  setEditingId(entry?.id);setEditingGroup(entry?.groupId??groupId);
  const next=entry?{language:entry.language,title:entry.title,text:entry.text,category:entry.category,source:entry.source,license:entry.license,status:entry.status,favorite:entry.favorite}:{...blankPrompt(),language};
  initialDraft.current=next;setDraft(next);
  setError('');setMessage('');requestAnimationFrame(()=>titleRef.current?.querySelector('input')?.focus());
 }
 function closeEditor(){
  setDraft(null);initialDraft.current=null;
  const trigger=editorTrigger.current;editorTrigger.current=null;
  requestAnimationFrame(()=>{if(trigger?.isConnected&&trigger.getClientRects().length)trigger.focus();else{const add=document.getElementById('nexus-prompts-add');if(add?.getClientRects().length)add.focus();}});
 }
 function update<K extends keyof PromptDraft>(key:K,value:PromptDraft[K]){setDraft(d=>d?{...d,[key]:value,...((key==='text'||key==='source'||key==='license'||key==='language')&&value!==d[key]?{status:'draft' as const}:{})}:d);}
 async function copy(entry:PromptEntry){
  try{await navigator.clipboard.writeText(entry.text);setError('');setMessage('Промпт скопирован.');}
  catch{setError('Не удалось скопировать. Откройте текст и скопируйте вручную.');}
 }
 async function importFile(file:File){
  if(pending.current||busy||draft||!library)return;
  try{
   if(file.size>PROMPT_MAX_BYTES)throw Error('Файл превышает 2176 КиБ.');
   // Lock reads as well as writes so another import cannot race the file.
   pending.current=true;setBusy(true);
   let entries:PromptEntry[];
   try{entries=parsePromptBackup(await file.text());}finally{pending.current=false;setBusy(false);}
   if(mounted.current)await mutate({type:'import',entries},'');
  }catch(e){failure(e);}
 }
 function download(){
  if(!library)return;
  try{const url=URL.createObjectURL(new Blob([promptBackup(library.entries)],{type:'application/json'}));
   const link=document.createElement('a');link.href=url;link.download='nexus-prompts-v2.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);setMessage('Резервная копия подготовлена.');
  }catch(e){failure(e);}
 }
 const allGroups=groupPrompts(library?.entries??[]);
 const matched=new Set(filterPrompts(library?.entries??[],query,category,favorites).map(e=>e.groupId));
 const displayed=allGroups.filter(group=>matched.has(group[0].groupId));
 const availableLanguages=PROMPT_LANGUAGES.filter(lang=>!library?.entries.some(e=>e.groupId===editingGroup&&e.id!==editingId&&e.language===lang));
 return <Panel aria-label="Nexus Prompts" className="nexus-prompts grid gap-4">
  <header className="grid gap-1"><h2 className="text-studio-page font-semibold">Nexus Prompts</h2><p className="text-studio-muted">Локальная библиотека текстов, общая для каналов. Промпты не выполняются автоматически.</p></header>
  <div className="flex flex-wrap gap-2">
   <Button id="nexus-prompts-add" className={touch} variant="primary" disabled={!library||busy||!!draft} onClick={e=>edit(e.currentTarget)}>Добавить промпт</Button>
   <Button className={touch} disabled={busy||!!draft} onClick={()=>void load()}>Обновить список</Button>
   <Button className={touch} disabled={!library||busy||!!draft} onClick={download}>Экспорт JSON</Button>
   <label className="grid gap-1 text-studio-body">Импорт JSON<input aria-label="Импорт промптов JSON" type="file" accept=".json,application/json" disabled={!library||busy||!!draft} onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value='';if(f)void importFile(f);}} className="max-w-full min-h-11"/></label>
  </div>
  {busy&&<p role="status">Работа с локальной библиотекой…</p>}
  {message&&<p role="status" className="text-studio-success">{message}</p>}
  {error&&<p role="alert" className="text-studio-text">{error}</p>}
  {draft&&<Panel className="grid gap-3" aria-label="Редактор промпта">
   <h3 className="text-studio-section font-semibold">{editingId?'Редактировать промпт':'Новый промпт'}</h3>
   <Select label="Язык промпта" aria-label="Язык промпта" value={draft.language} className={touch} disabled={busy||availableLanguages.length===1} onChange={e=>update('language',e.target.value as PromptLanguage)}>{availableLanguages.map(lang=><option key={lang} value={lang}>{lang==='ru'?'Русский (RU)':'English (EN)'}</option>)}</Select>
   <div ref={titleRef}><Input label="Название промпта" value={draft.title} maxLength={160} className={touch} disabled={busy} onChange={e=>update('title',e.target.value)}/></div>
   <Select label="Категория" aria-label="Категория" value={draft.category} className={touch} disabled={busy} onChange={e=>update('category',e.target.value as PromptCategory)}>{PROMPT_CATEGORIES.map(c=><option key={c} value={c}>{categories[c]}</option>)}</Select>
   <label htmlFor={textId} className="grid gap-1">Текст промпта<textarea id={textId} rows={9} value={draft.text} maxLength={20000} disabled={busy} className="w-full min-w-0 rounded-studio-control border border-studio-border bg-studio-bg p-3 text-studio-text" onChange={e=>update('text',e.target.value)}/></label>
   <Input label="Источник" value={draft.source} maxLength={500} className={touch} disabled={busy} onChange={e=>update('source',e.target.value)}/>
   <Input label="Лицензия / права" value={draft.license} maxLength={300} className={touch} disabled={busy} onChange={e=>update('license',e.target.value)}/>
   <Select label="Статус проверки" aria-label="Статус проверки" value={draft.status} className={touch} disabled={busy} onChange={e=>update('status',e.target.value as PromptDraft['status'])}>{PROMPT_STATUS.map(s=><option key={s} value={s}>{statuses[s]}</option>)}</Select>
   <Toggle label="В избранном" checked={draft.favorite} disabled={busy} onCheckedChange={v=>update('favorite',v)}/>
   <div className="flex flex-wrap gap-2"><Button className={touch} variant="primary" disabled={busy||!draft.title.trim()||!draft.text.trim()} onClick={()=>void mutate({type:'save',draft,id:editingId,groupId:editingGroup},'Промпт сохранён.').then(ok=>{if(ok)closeEditor();})}>Сохранить промпт</Button><Button className={touch} disabled={busy} onClick={()=>{closeEditor();setError('');}}>Отмена</Button></div>
  </Panel>}
  <div className="grid gap-2 sm:grid-cols-2">
   <Input label="Поиск промптов" type="search" className={touch} value={query} onChange={e=>setQuery(e.target.value)}/>
   <Select label="Фильтр категории" aria-label="Фильтр категории" className={touch} value={category} onChange={e=>setCategory(e.target.value as PromptCategory|'all')}><option value="all">Все категории</option>{PROMPT_CATEGORIES.map(c=><option key={c} value={c}>{categories[c]}</option>)}</Select>
   <Toggle label="Только избранные" checked={favorites} onCheckedChange={setFavorites}/>
  </div>
  {library&&<p className="text-studio-muted" aria-live="polite">Найдено: {displayed.length} из {allGroups.length}</p>}
  <div className="grid gap-3">{displayed.map(group=><Panel key={group[0].groupId} className="grid gap-3 min-w-0" aria-label={group[0].title}>
   {group.map(entry=><section key={entry.id} aria-label={entry.language==='ru'?'Русский (RU)':'English (EN)'} className="grid gap-2 min-w-0">
   <p className="text-studio-muted font-semibold">{entry.language==='ru'?'Русский (RU)':'English (EN)'}</p>
   <div className="flex flex-wrap items-start justify-between gap-2"><h3 className="min-w-0 break-words text-studio-section">{entry.title}</h3><StatusBadge status={entry.status==='reviewed'?'success':entry.status==='rejected'?'error':'warning'} label={statuses[entry.status]}/></div>
   <p className="text-studio-muted break-words">{categories[entry.category]} · v{entry.version}.0</p>
   <p className="text-studio-muted break-words">Источник: {entry.source||'Не указан'} · Права: {entry.license||'Не указаны'}</p>
   <details><summary className="min-h-11 cursor-pointer">Текст промпта</summary><pre className="whitespace-pre-wrap break-words font-sans text-studio-body">{entry.text}</pre></details>
   <div className="flex flex-wrap gap-2"><Button className={touch} onClick={()=>void copy(entry)}>Копировать</Button><Button className={touch} aria-pressed={entry.favorite} disabled={busy||!!draft} onClick={()=>void mutate({type:'favorite',id:entry.id},'Избранное обновлено.')}>{entry.favorite?'★ В избранном':'☆ В избранное'}</Button><Button className={touch} disabled={busy||!!draft} onClick={e=>edit(e.currentTarget,entry)}>Редактировать</Button><Button className={touch} disabled={busy||!!draft} variant="ghost" onClick={()=>setDeleting({entry,whole:false})}>Удалить</Button></div>
   </section>)}
   {group.length===1&&<Button className={touch} disabled={busy||!!draft} onClick={e=>edit(e.currentTarget,undefined,group[0].groupId,group[0].language==='ru'?'en':'ru')}>{group[0].language==='ru'?'Добавить English (EN)':'Добавить русский (RU)'}</Button>}
   {group.length>1&&<Button className={touch} variant="ghost" disabled={busy||!!draft} onClick={()=>setDeleting({entry:group[0],whole:true})}>Удалить карточку</Button>}
  </Panel>)}</div>
  {library&&!displayed.length&&<p>Нет промптов по выбранным условиям.</p>}
  {active&&deleting&&<NexusConfirmDialog title={deleting.whole?'Удалить карточку?':'Удалить промпт?'} message={deleting.entry.title+(deleting.whole?' — оба языковых варианта будут удалены.':' — будет удалён только выбранный языковой вариант.')} cancelLabel="Отмена" confirmLabel="Удалить" danger onCancel={()=>setDeleting(null)} onConfirm={()=>{const target=deleting;setDeleting(null);void mutate(target.whole?{type:'deleteGroup',id:target.entry.groupId}:{type:'delete',id:target.entry.id},'Промпт удалён.');}}/>}
 </Panel>;
}
