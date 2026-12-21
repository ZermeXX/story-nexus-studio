import {HISTOVIVA_PRODUCTION_PROFILE} from '../utils/histovivaProductionProfile';
import {sessionVoice,voiceSections} from '../utils/voiceSession';
import {useCallback,useEffect,useRef,useState} from 'react';
import {checkDraftFreshness} from '../utils/histovivaDraftFreshness';
import {HistovivaPcmPreview} from './HistovivaPcmPreview';
import type {ProjectSnapshot} from '../utils/workspaceProjectContext';
import type {ProjectStorage} from '../utils/projectStorage';
import {checkHistovivaMasterBinding} from '../utils/histovivaMasterBinding';
import {WAV_INSPECTION_LIMIT,validateHistovivaNarration,inspectHistovivaMasterWav,histovivaMasterWavLimit} from '../utils/histovivaVoiceInput';

type Status='current'|'stale'|'unavailable';
export function HistovivaMasterPanel({snapshot,storage,disabled,onBind}:{snapshot:ProjectSnapshot;storage:ProjectStorage;disabled:boolean;onBind:(spoken:string,map:unknown,wav:Blob,retain:boolean)=>Promise<void>}){
 const source=snapshot.payload?.script??'',binding=snapshot.payload?.histoviva_master;
 const [spoken,setSpoken]=useState((binding?.source_text===source?binding.spoken_text:source));
 const [mapText,setMapText]=useState(()=>JSON.stringify((binding?.source_text===source?binding.normalization_map:undefined)??(source.length?[{source_start:0,source_end:source.length,spoken_start:0,spoken_end:source.length,kind:'copy'}]:[]),null,2));
 const [retain,setRetain]=useState(false);
 const [wav,setWav]=useState<File|null>(()=>sessionVoice(storage,binding));
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const initial:Status=binding&&(binding.project_id!==snapshot.project.projectId||binding.revision!==snapshot.project.revision||binding.source_text!==source)?'stale':'unavailable';
 const [status,setStatus]=useState<Status>(initial);
 const lock=useRef(false);
 const generation=useRef(0),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;generation.current++}},[]);
 const invalidate=useCallback(()=>{generation.current++;setStatus('stale');setMessage('Конфликт ревизий или хранилище недоступно. Черновик удалён. Повторно откройте проект.')},[]);
 const guardDraft=useCallback(async()=>{
  const token=generation.current;
  if(status!=='current'||!binding||disabled||lock.current)return false;
  const ok=await checkDraftFreshness(()=>storage.getSnapshot('histoviva',snapshot.project.projectId),fresh=>!!fresh&&!fresh.project.archived&&fresh.project.revision===snapshot.project.revision&&fresh.payload?.schemaVersion===2&&fresh.payload.script===source&&JSON.stringify(fresh.payload.histoviva_master)===JSON.stringify(binding));
  if(!alive.current||token!==generation.current)return false;
  if(!ok){invalidate();return false}return true;
 },[status,binding,disabled,storage,snapshot.project.projectId,snapshot.project.revision,source,invalidate]);
 useEffect(()=>{
  if(status!=='current')return;
  let active=true;
  const recheck=()=>{if(active&&!lock.current)void guardDraft()};
  const visible=()=>{if(document.visibilityState==='visible')recheck()};
  window.addEventListener('focus',recheck);document.addEventListener('visibilitychange',visible);
  return()=>{active=false;generation.current++;window.removeEventListener('focus',recheck);document.removeEventListener('visibilitychange',visible)};
 },[status,guardDraft]);
 const reset=()=>{generation.current++;setStatus(binding?'stale':'unavailable');setMessage('')};
 async function act(save:boolean){
  if(lock.current||disabled||busy)return;
  generation.current++;lock.current=true;setBusy(true);setMessage('');
  let failureStatus:Status=binding?'stale':'unavailable';
  let failureMessage='Некорректная карта нормализации или дикторский текст.';
  try{
   if(mapText.length>8*1024*1024)throw Error('Map too large');
   const map=JSON.parse(mapText);
   validateHistovivaNarration(source,spoken,map);
   failureMessage='Не удалось проверить актуальность ревизии.';
   const fresh=await storage.getSnapshot('histoviva',snapshot.project.projectId);
   if(!fresh||fresh.project.archived||fresh.project.revision!==snapshot.project.revision||fresh.payload?.schemaVersion!==2||fresh.payload.script!==source){setStatus('stale');setMessage('Конфликт ревизий. Повторно откройте проект.');return;}
   failureMessage='Некорректный PCM WAV или файл не выбран.';
   // Preserve explicit malformed-WAV diagnostics for the existing short-file workflow.
   // Large files with a binding are hashed once by the binding check.
   if(wav&&!save&&(!fresh.payload.histoviva_master||wav.size<=WAV_INSPECTION_LIMIT))await inspectHistovivaMasterWav(wav);
   if(save){if(!wav)throw Error('WAV missing');try{await onBind(spoken,map,wav,retain);}catch(e){const latest=await storage.getSnapshot('histoviva',snapshot.project.projectId);if(!latest||latest.project.revision!==snapshot.project.revision){failureStatus='stale';failureMessage='Конфликт ревизий. Повторно откройте проект.';}else failureMessage='Сохранение не выполнено: проверьте PCM WAV и хранилище.';throw e;}return;}
   const actual=fresh.payload.histoviva_master;
   setStatus(actual?await checkHistovivaMasterBinding(actual,fresh.project.projectId,fresh.project.revision,source,spoken,map,wav??undefined):'unavailable');
   setMessage('Проверка выполнена для выбранной ревизии. Совпадение речи с текстом не подтверждено.');
  }catch{setStatus(failureStatus);setMessage(failureMessage);}
  finally{lock.current=false;setBusy(false)}
 }
 const vox=useRef<AbortController|null>(null);
 const [generating,setGenerating]=useState(false);
 const [url,setUrl]=useState('');
 const input=useRef<HTMLInputElement>(null);
 useEffect(()=>()=>vox.current?.abort(),[]);
 useEffect(()=>{
  if(!wav){setUrl('');return}
  const u=URL.createObjectURL(wav);setUrl(u);return()=>URL.revokeObjectURL(u);
 },[wav]);
 async function synthesize(){
  if(lock.current||disabled||busy)return;
  const controller=new AbortController();vox.current=controller;
  lock.current=true;setGenerating(true);setBusy(true);setMessage('VoxCPM2 создаёт озвучку на этом компьютере…');
  try{
   validateHistovivaNarration(source,spoken,JSON.parse(mapText));
   const current=async()=>{
    const s=await storage.getSnapshot('histoviva',snapshot.project.projectId);
    controller.signal.throwIfAborted();
    if(!s||s.project.archived||s.project.revision!==snapshot.project.revision||s.payload?.script!==source)throw Error('Проект изменился. Откройте его повторно.');
   };
   await current();
   const r=await fetch('/local/histoviva/vox',{method:'POST',mode:'same-origin',redirect:'error',credentials:'omit',signal:controller.signal,headers:{'Content-Type':'text/plain;charset=utf-8'},body:spoken});
   if(r.status===412)throw Error('Нужен точный утверждённый WAV голоса B (NEXUS_VOX_SPEAKER). Подмена тембра запрещена.');
   if(r.status===409)throw Error('Локальный синтез занят.');
   if(r.status===400)throw Error('Разделите текст на части до 720 символов на предложение и до 120 секций.');
   if(!r.ok||!r.headers.get('content-type')?.startsWith('audio/wav'))throw Error('Синтез недоступен. Проверьте установку VoxCPM2 на локальном сервере.');
   if(r.headers.get('X-Nexus-Voice-Reference-SHA256')!==HISTOVIVA_PRODUCTION_PROFILE.voice.referenceSha256)throw Error('Сервер не подтвердил утверждённый референс B. Результат не принят.');
   const file=new File([await r.blob()],'nexus-voice.wav',{type:'audio/wav'});
   await inspectHistovivaMasterWav(file);await current();
   const lines=r.headers.get('X-Nexus-Sections');
   if(lines)voiceSections.set(file,lines.split(',').join('\n'));
   if(input.current)input.current.value='';
   const actualWpm=Number(r.headers.get('X-Nexus-Voice-WPM'));
   const paceOK=Number.isFinite(actualWpm)&&actualWpm>=130&&actualWpm<=140;
   reset();setWav(file);setMessage('Voice B · '+(Number.isFinite(actualWpm)?actualWpm.toFixed(1):'—')+' слов/мин. '+(paceOK?'Темп в допуске. ':'Темп вне допуска — кандидат, не принимайте без исправления. ')+'Прослушайте результат и проверьте речь. Для следующего запуска сохраните WAV в браузере или скачайте файл.');
  }catch(e){if(alive.current)setMessage(controller.signal.aborted?'Синтез отменён.':String(e))}
  finally{vox.current=null;lock.current=false;if(alive.current){setGenerating(false);setBusy(false)}}
 }
 const field='w-full min-w-0 rounded border border-studio-border bg-studio-bg p-2';
 return <details data-histoviva-master-panel className="rounded border border-studio-border bg-studio-bg p-3 min-w-0">
  <summary className="cursor-pointer font-semibold">Nexus Voice — привязка мастер-аудио V2</summary>
  <div className="grid gap-3 min-w-0 mt-3">
   <p>По умолчанию WAV доступен до закрытия сеанса. Для восстановления в этом браузере отметьте сохранение WAV перед привязкой. Новая привязка заменит прежний локальный WAV или удалит его при снятой отметке.</p>
   <label><input type="checkbox" disabled={disabled||busy} checked={retain} onChange={e=>setRetain(e.target.checked)}/> Сохранить WAV и границы синтеза в этом браузере</label>
   <p>Ревизия: {snapshot.project.revision}. Статус последней проверки: <strong data-master-status aria-live="polite" className="inline-block rounded px-2 py-1 font-bold" style={{background:status==='current'?'#153e32':status==='stale'?'#553b18':'#303447',color:status==='current'?'#b5f5d5':status==='stale'?'#ffe1a0':'#e0e4f4'}}>{status}</strong>. Речь не проверена; выравнивание не выполнено.</p>
   {binding&&<p className="break-all">SHA-256 WAV: {binding.master_audio.sha256}<br/>PCM: {binding.master_audio.sample_rate} Гц, {binding.master_audio.sample_count} семплов на канал.</p>}
   <label className="grid gap-1 min-w-0">Исходный текст<textarea aria-label="Master source" className={field} rows={4} readOnly value={source}/></label>
   <label className="grid gap-1 min-w-0">Дикторский текст<textarea aria-label="Master spoken" className={field} rows={4} maxLength={262144} disabled={disabled||busy} value={spoken} onChange={e=>{setSpoken(e.target.value);setWav(null);if(input.current)input.current.value="";reset()}}/></label>
   <label className="grid gap-1 min-w-0">Карта нормализации (JSON, UTF-16)<small>Укажите точные диапазоны исходного и дикторского текста. Для замен необходима причина. Соответствия не создаются автоматически.</small><textarea aria-label="Master map" className={field} rows={6} maxLength={8*1024*1024} disabled={disabled||busy} value={mapText} onChange={e=>{setMapText(e.target.value);reset()}}/></label>
   <label className="grid gap-1 min-w-0">Локальный PCM WAV<input ref={input} aria-label="Master WAV" className={field} type="file" accept=".wav,audio/wav,audio/x-wav" disabled={disabled||busy} onChange={e=>{const f=e.target.files?.[0];reset();if(f&&f.size>histovivaMasterWavLimit()){e.target.value='';setWav(null);setMessage('Файл превышает предел проверки WAV.');}else setWav(f??null)}}/></label>
   {location.origin==='http://127.0.0.1:3000'&&(generating?<button type="button" onClick={()=>vox.current?.abort()}>Отменить синтез</button>:<button type="button" className={field} disabled={disabled||busy||!spoken.trim()} onClick={()=>void synthesize()}>Озвучить локально · VoxCPM2 / Voice B</button>)}
   {wav&&url&&<><audio className="w-full" controls src={url}/><a href={url} download="nexus-voice.wav">Скачать WAV</a></>}
   <div className="grid grid-cols-1 sm:grid-cols-2 gap-2"><button className="min-h-12 w-full px-3 py-2" type="button" disabled={disabled||busy||!wav} onClick={()=>void act(true)}>Сохранить привязку</button><button className="min-h-12 w-full px-3 py-2" type="button" disabled={disabled||busy} onClick={()=>void act(false)}>Проверить привязку</button></div>
   {status==='current'&&wav&&binding&&binding.project_id===snapshot.project.projectId&&binding.revision===snapshot.project.revision&&binding.source_text===source&&binding.spoken_text===spoken&&wav.size<=WAV_INSPECTION_LIMIT&&<HistovivaPcmPreview key={binding.master_audio.sha256+":"+binding.revision} file={wav} sha={binding.master_audio.sha256} draftText={spoken} draftDisabled={disabled||busy} draftGuard={guardDraft}/>}
   {status==='current'&&wav&&wav.size>WAV_INSPECTION_LIMIT&&<p>Длинный мастер проверен. Прослушивание и пословный черновик доступны в Nexus Montage.</p>}
   <p role="status">{busy&&!generating?'Локальная проверка…':message}</p>
  </div>
 </details>
}
