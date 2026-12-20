import {rememberVoice,sessionVoice,voiceSections} from '../utils/voiceSession';
import {HistovivaSceneHandoff} from './HistovivaSceneHandoff';
import {checkedSceneDraft} from '../utils/histovivaSceneHandoff';
import type {CutMap} from '../utils/histovivaSavedCuts';
import {useEffect,useMemo,useRef,useState} from 'react';
import type {ProjectSnapshot} from '../utils/workspaceProjectContext';
import type {ProjectStorage} from '../utils/projectStorage';
import {draftWords} from '../utils/histovivaAnchorDraft';
import {inspectHistovivaNarration,inspectHistovivaWavLayout,SPEECH30_WAV_INSPECTION_LIMIT} from '../utils/histovivaVoiceInput';
import {speechSections,validateLongSpeechDraft,type LongSpeechDraft,type LongSpeechPlan} from '../utils/histovivaLongSpeechDraft';
import {checkDraftFreshness} from '../utils/histovivaDraftFreshness';

type Master=Awaited<ReturnType<typeof inspectHistovivaWavLayout>>&{sha256:string};
const field='w-full min-w-0 rounded border border-studio-border bg-studio-bg p-2';
export function HistovivaLongSpeechPanel({snapshot,storage,disabled,onApplied}:{snapshot:ProjectSnapshot;storage:ProjectStorage;disabled:boolean;onApplied?:(marks:CutMap)=>void}){
 const project=snapshot.project,source=snapshot.payload?.script??'',binding=snapshot.payload?.histoviva_master;
 const current=binding&&binding.project_id===project.projectId&&binding.revision===project.revision&&binding.source_text===source;
 const ids=snapshot.payload?.production?.narrative_scenes?.flatMap(s=>s.shots?.map(x=>x.shot_id)??[])??[];
 const [draftKey,setDraftKey]=useState(0);
 const spoken=current?binding.spoken_text:source;
 const map=current?binding.normalization_map:[{source_start:0,source_end:source.length,spoken_start:0,spoken_end:source.length,kind:'copy'}];
 const words=useMemo(()=>draftWords(spoken),[spoken]);
 const [language,setLanguage]=useState<'en'|'ru'>('en'),[wav,setWav]=useState<File|null>(null),[master,setMaster]=useState<Master|null>(null);
 const [boundaries,setBoundaries]=useState(''),[wordEnd,setWordEnd]=useState('1'),[draft,setDraft]=useState<LongSpeechDraft|null>(null),[message,setMessage]=useState('');
 const [restoring,setRestoring]=useState(false);
 const [busy,setBusy]=useState(false),[page,setPage]=useState(0),[audioURL,setAudioURL]=useState('');
 const controller=useRef<AbortController|null>(null),audio=useRef<HTMLAudioElement|null>(null),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;controller.current?.abort()}},[]);
 useEffect(()=>{if(!wav){setAudioURL('');return}const url=URL.createObjectURL(wav);setAudioURL(url);return()=>URL.revokeObjectURL(url)},[wav]);
 const local=location.origin==='http://127.0.0.1:3000';
 async function fresh(){
  if(!await checkDraftFreshness(()=>storage.getSnapshot('histoviva',project.projectId),
    s=>!!s&&!s.project.archived&&s.project.revision===project.revision&&s.payload?.script===source&&
    JSON.stringify(s.payload?.histoviva_master)===JSON.stringify(binding)&&
    JSON.stringify(s.payload?.production?.narrative_scenes?.flatMap(scene=>scene.shots?.map(x=>x.shot_id)??[])??[])===JSON.stringify(ids)))throw Error('Проект изменился. Откройте его повторно.');
 }
 async function makePlan(m:Master,lines:string,l:'en'|'ru'){
  const n=await inspectHistovivaNarration(source,spoken,map);
  const plan:LongSpeechPlan={version:1,project_id:project.projectId,language:l,source_text:source,spoken_text:spoken,
   normalization_map:n.normalization_map,script_sha256:n.script_sha256,spoken_sha256:n.spoken_sha256,wav_sha256:m.sha256,sections:speechSections(lines,m.sample_count,words.length)};
  return plan;
 }
 async function saveKey(m:Master,l:'en'|'ru'){
  const n=await inspectHistovivaNarration(source,spoken,map);
  return 'histoviva:speech30:1:'+JSON.stringify([project.projectId,project.revision,n.script_sha256,n.spoken_sha256,m.sha256,l]);
 }
 async function restore(m:Master,l:'en'|'ru',file=wav){
  setDraft(null);setBoundaries('');setPage(0);
  try{
   const saved=localStorage.getItem(await saveKey(m,l));
   if(!saved){
    const lines=file&&voiceSections.get(file);
    if(lines&&alive.current){
     try{speechSections(lines,m.sample_count,words.length);setBoundaries(lines);setMessage('WAV проверен. Границы секций получены из Nexus Voice.')}
     catch{setMessage('Проверьте разделение секций вручную.')}
    }
    return false;
   }
   const r=JSON.parse(saved);
   if(typeof r.boundaries!=='string')throw Error('Неверный план.');
   const plan=await makePlan(m,r.boundaries,l);
   const verified=validateLongSpeechDraft(r.draft,plan,m.sample_count);
   if(alive.current){setBoundaries(r.boundaries);setDraft(verified)}
   return true;
  }catch{setMessage('Сохранённый черновик недоступен или повреждён.');return false}
 }
 async function post(kind:'inspect'|'align',body:Blob,signal:AbortSignal){
  const response=await fetch('/local/histoviva/long-speech/'+kind,{method:'POST',mode:'same-origin',redirect:'error',credentials:'omit',
   headers:{'Content-Type':'application/octet-stream'},body,signal});
  if(response.status===409)throw Error('Локальный анализ уже выполняется.');
  if(response.status===422&&response.headers.get('content-type')?.includes('application/json')){
   const failure=await response.json(),code=String(failure.error);
   if(code==='SPEECH30_MODEL_FAILED')throw Error('Локальная Qwen3 не завершила обработку. Проверьте установку, ресурсы и повторите расчёт.');
   const section=/^SPEECH30_SECTION_REJECTED:([1-9]\d{0,2})$/.exec(code);
   if(section)throw Error('Секция '+section[1]+' отклонена: слова или интервалы не прошли строгую проверку. Уточните границы.');
  }
  if(!response.ok||!response.headers.get('content-type')?.includes('application/json'))throw Error('Локальная проверка не выполнена. Проверьте WAV, секции и установку Qwen3.');
  return response.json();
 }
 async function attach(file?:File){
  if(controller.current)return;
  setMaster(null);setWav(null);setDraft(null);setBoundaries('');setMessage('');setPage(0);
  if(!file)return;
  const ac=new AbortController();controller.current=ac;setBusy(true);setMessage('Проверка WAV и SHA-256…');
  try{
   if(file.size>SPEECH30_WAV_INSPECTION_LIMIT)throw Error('WAV превышает допустимый размер.');
   await fresh();
   const layout=await inspectHistovivaWavLayout(file.size,async(offset,length)=>new Uint8Array(await file.slice(offset,offset+length).arrayBuffer()),'speech30');
   if(layout.sample_rate!==48000||layout.channels!==1||![16,24].includes(layout.bits_per_sample)||layout.sample_count%1600||layout.sample_count>86400000)throw Error('Нужен PCM16/24 48 кГц, моно, до 30 минут с целым числом кадров.');
   const m=await post('inspect',file,ac.signal) as Master;
   if(!/^[a-f0-9]{64}$/.test(m.sha256)||Object.entries(layout).some(([k,v])=>m[k as keyof Master]!==v))throw Error('Параметры WAV не совпадают.');
   if(file===sessionVoice(storage,binding)&&m.sha256!==binding?.master_audio.sha256)throw Error('Мастер изменился.');
   await fresh();ac.signal.throwIfAborted();
   if(alive.current){setMaster(m);setWav(file);setMessage('WAV проверен. Укажите границы секций.');if(await restore(m,language,file))setMessage('Черновик восстановлен.')}
  }catch(e){if(alive.current)setMessage(ac.signal.aborted?'Проверка отменена.':String(e))}
  finally{controller.current=null;if(alive.current)setBusy(false)}
 }
 async function align(){
  if(!wav||!master||controller.current||disabled)return;
  const ac=new AbortController();controller.current=ac;setBusy(true);setMessage('Локальный расчёт секций. Можно отменить.');
  try{
   await fresh();
   const plan=await makePlan(master,boundaries,language),text=new TextEncoder().encode(JSON.stringify(plan)),size=new ArrayBuffer(4);
   if(text.length>2*1024*1024)throw Error('Слишком большой план секций.');
   new DataView(size).setUint32(0,text.length);
   const result=validateLongSpeechDraft(await post('align',new Blob([size,text,wav]),ac.signal),plan,master.sample_count);
   await fresh();ac.signal.throwIfAborted();
   if(alive.current){
    setDraft(result);setPage(0);setDraftKey(v=>v+1);
    try{localStorage.setItem(await saveKey(master,language),JSON.stringify({boundaries,draft:result}));setMessage('Черновик рассчитан и сохранён в браузере. Проверьте слова на слух.')}
    catch{setMessage('Черновик рассчитан. Автосохранение недоступно, скачайте JSON.')}
   }
  }catch(e){if(alive.current)setMessage(ac.signal.aborted?'Расчёт отменён.':String(e))}
  finally{controller.current=null;if(alive.current)setBusy(false)}
 }
 async function importDraft(file?:File){
  if(!file||!master||!binding||!current||controller.current||disabled)return;
  const ac=new AbortController();controller.current=ac;setBusy(true);
  try{
   if(file.size>16*1024*1024||master.sha256!==binding.master_audio.sha256)throw Error('Проверьте размер JSON и привязку WAV.');
   const {draft:result,lines}=checkedSceneDraft(JSON.parse(await file.text()),binding);
   validateLongSpeechDraft(result,await makePlan(master,lines,language),master.sample_count);
   const key=await saveKey(master,language);
   await fresh();ac.signal.throwIfAborted();
   if(alive.current){
    setBoundaries(lines);setDraft(result);setPage(0);setDraftKey(v=>v+1);
    try{
     if(localStorage.getItem(key)===null){
      localStorage.setItem(key,JSON.stringify({boundaries:lines,draft:result}));
      setMessage('Черновик сохранён в этом браузере. Для восстановления выберите тот же WAV и язык.');
     }else setMessage('JSON открыт для этой сессии. Прежний черновик в браузере сохранён.');
    }catch{setMessage('JSON открыт для этой сессии. Хранилище браузера недоступно.')}
   }
  }catch(e){if(alive.current)setMessage('Импорт отклонён. '+String(e))}
  finally{controller.current=null;if(alive.current)setBusy(false)}
 }
 function download(){
  if(!draft)return;const url=URL.createObjectURL(new Blob([JSON.stringify(draft,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='histoviva-long-speech-draft.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 const voice=current?sessionVoice(storage,binding):null;
 if(!local)return <p>Длинный расчёт доступен в локальном режиме.</p>;
 return <details className="rounded border border-studio-border p-3 min-w-0" data-histoviva-long-speech>
  <summary>Озвучка до 30 минут</summary>
  <div className="grid gap-2 min-w-0 mt-2">
   <p>Локальный черновик Qwen3. PCM16/24, моно, 48 кГц. WAV не остаётся на сервере после расчёта. Для каждой секции укажите соответствующую часть текста.</p>
   <fieldset disabled={disabled||busy||restoring||!spoken.trim()} className="grid gap-2 min-w-0">
    <label>Язык <select className={field} aria-label="Long speech language" value={language} onChange={async e=>{
     const l=e.target.value==='ru'?'ru':'en';if(controller.current)return;setLanguage(l);setDraft(null);setMessage('');
     if(master){const ac=new AbortController();controller.current=ac;setRestoring(true);try{if(await restore(master,l))setMessage('Черновик восстановлен.')}finally{controller.current=null;if(alive.current)setRestoring(false)}}
    }}><option value="en">Английский</option><option value="ru">Русский</option></select></label>
    {current&&!voice&&<button type="button" onClick={async()=>{
     if(controller.current||restoring)return;
     setRestoring(true);
     try{
      const f=await storage.restoreLocalMaster(project.projectId,project.revision);
      await fresh();
      if(!alive.current)return;
      rememberVoice(storage,project.projectId,project.revision,f);
      await attach(f);
     }catch(e){if(alive.current)setMessage(String(e))}
     finally{if(alive.current)setRestoring(false)}
    }}>Восстановить WAV из браузера</button>}
    {voice&&<button type="button" onClick={()=>void attach(voice)}>Использовать мастер Nexus Voice</button>}
    <label>Исходный WAV<input className={field} aria-label="Long speech WAV" type="file" accept=".wav" onChange={e=>void attach(e.target.files?.[0])}/></label>
    {master&&<>
     <p>{(master.sample_count/48000).toFixed(3)} с · {words.length} слов · SHA-256 {master.sha256.slice(0,12)}…</p>
     {current&&master.sha256===binding.master_audio.sha256&&<label>Импорт меток JSON · сохраняется в браузере без замены прежнего черновика<input className={field} type="file" accept=".json" aria-label="Import speech draft" onChange={e=>{void importDraft(e.target.files?.[0]);e.target.value=''}}/></label>}
     {audioURL&&<audio ref={audio} src={audioURL} controls className="w-full"/>}
     <label>Последнее слово секции (номер от 1)<input className={field} type="number" min="1" max={words.length} value={wordEnd} onChange={e=>setWordEnd(e.target.value)}/></label>
     <small>{words.slice(Math.max(0,Number(wordEnd)-3),Number(wordEnd)+2).map((w,i)=>w.text).join(' ')}</small>
     <button type="button" onClick={()=>{if(audio.current){setBoundaries(v=>[v.trim(),audio.current!.currentTime.toFixed(6)+' '+wordEnd].filter(Boolean).join('\n'));setDraft(null)}}}>Добавить границу по позиции звука</button>
     <label>Границы секций (секунды и номер последнего слова, по одной в строке)
      <textarea aria-label="Long speech sections" className={field} rows={5} value={boundaries} onChange={e=>{setBoundaries(e.target.value);setDraft(null)}} placeholder={'35.5 120\n71.25 240'}/>
     </label>
     <small>Конец последней секции добавляется автоматически. Указанные слова и время должны совпадать на слух. Для английской речи предпочтительны секции около 30 секунд с границами по фразам. Максимум 60 с и 512 слов в секции.</small>
     <button type="button" onClick={()=>void align()}>Рассчитать длинную озвучку</button>
    </>}
   </fieldset>
   {busy&&<button type="button" onClick={()=>controller.current?.abort()}>Отменить расчёт</button>}
   {message&&<p role="status">{message}</p>}
   {draft&&<>
    <strong>Черновик: {draft.sections.length} секций, {draft.candidates.filter(Boolean).length}/{words.length} интервалов</strong>
    <small>Сохранение в браузере и экспорт JSON. Автоматическое применение в 4K-монтаж пока недоступно. Проверка речи не подтверждена.</small>
    {draft.candidates.some(r=>r===null)&&<p>Без интервала: {draft.candidates.filter(r=>r===null).length} слов. Прослушайте запись, уточните границы и разделите проблемные секции перед повторным расчётом.</p>}
    <button type="button" onClick={download}>Скачать черновик меток JSON</button>
    {current&&wav&&master?.sha256===binding.master_audio.sha256?
     <HistovivaSceneHandoff project={project} key={draftKey} binding={binding} ids={ids} wav={wav} draft={draft} fresh={fresh} disabled={disabled||busy||restoring}
      onApplied={marks=>onApplied?.(marks)} listen={sample=>{if(audio.current){audio.current.currentTime=Math.max(0,sample/48000-.4);void audio.current.play().catch(()=>{})}}}/>:
     <p>Для переноса меток привяжите этот WAV к текущей ревизии в Nexus Voice.</p>}
    <div className="grid gap-1">
     {draft.candidates.slice(page*50,page*50+50).map((r,i)=><button type="button" key={page*50+i} disabled={!r} className="text-left break-words" onClick={()=>{if(r&&audio.current){audio.current.currentTime=Math.max(0,r.start_sample/48000-.4);void audio.current.play().catch(()=>{})}}}>
      {page*50+i+1}. {words[page*50+i]?.text} · {r?(r.start_sample/48000).toFixed(3)+' с':'нет интервала'}
     </button>)}
     <div className="flex gap-2"><button type="button" disabled={!page} onClick={()=>setPage(p=>p-1)}>Назад</button><button type="button" disabled={(page+1)*50>=words.length} onClick={()=>setPage(p=>p+1)}>Далее</button></div>
    </div>
   </>}
  </div>
 </details>
}

