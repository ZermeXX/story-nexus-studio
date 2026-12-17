import {useCallback,useEffect,useRef,useState} from 'react';
import {checkDraftFreshness} from '../utils/histovivaDraftFreshness';
import {HistovivaPcmPreview} from './HistovivaPcmPreview';
import type {ProjectSnapshot} from '../utils/workspaceProjectContext';
import type {ProjectStorage} from '../utils/projectStorage';
import {checkHistovivaMasterBinding} from '../utils/histovivaMasterBinding';
import {WAV_INSPECTION_LIMIT,validateHistovivaNarration,inspectHistovivaMasterWav,histovivaMasterWavLimit} from '../utils/histovivaVoiceInput';

type Status='current'|'stale'|'unavailable';
export function HistovivaMasterPanel({snapshot,storage,disabled,onBind}:{snapshot:ProjectSnapshot;storage:ProjectStorage;disabled:boolean;onBind:(spoken:string,map:unknown,wav:Blob)=>Promise<void>}){
 const source=snapshot.payload?.script??'',binding=snapshot.payload?.histoviva_master;
 const [spoken,setSpoken]=useState(binding?.spoken_text??source);
 const [mapText,setMapText]=useState(()=>JSON.stringify(binding?.normalization_map??(source.length?[{source_start:0,source_end:source.length,spoken_start:0,spoken_end:source.length,kind:'copy'}]:[]),null,2));
 const [wav,setWav]=useState<File|null>(null);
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
   if(save){if(!wav)throw Error('WAV missing');try{await onBind(spoken,map,wav);}catch(e){const latest=await storage.getSnapshot('histoviva',snapshot.project.projectId);if(!latest||latest.project.revision!==snapshot.project.revision){failureStatus='stale';failureMessage='Конфликт ревизий. Повторно откройте проект.';}else failureMessage='Сохранение не выполнено: проверьте PCM WAV и хранилище.';throw e;}return;}
   const actual=fresh.payload.histoviva_master;
   setStatus(actual?await checkHistovivaMasterBinding(actual,fresh.project.projectId,fresh.project.revision,source,spoken,map,wav??undefined):'unavailable');
   setMessage('Проверка выполнена для выбранной ревизии. Совпадение речи с текстом не подтверждено.');
  }catch{setStatus(failureStatus);setMessage(failureMessage);}
  finally{lock.current=false;setBusy(false)}
 }
 const field='w-full min-w-0 rounded border border-studio-border bg-studio-bg p-2';
 return <details data-histoviva-master-panel className="rounded border border-studio-border bg-studio-bg p-3 min-w-0">
  <summary className="cursor-pointer font-semibold">Nexus Voice — привязка мастер-аудио V2</summary>
  <div className="grid gap-3 min-w-0 mt-3">
   <p>Сохраняются только текст и метаданные. WAV не сохраняется в проекте. Для больших WAV доступна локальная потоковая проверка PCM16/24, моно, 48 кГц, до 30 минут. После сохранения или перезагрузки выберите его снова для проверки.</p>
   <p>Ревизия: {snapshot.project.revision}. Статус последней проверки: <strong data-master-status aria-live="polite" className="inline-block rounded px-2 py-1 font-bold" style={{background:status==='current'?'#153e32':status==='stale'?'#553b18':'#303447',color:status==='current'?'#b5f5d5':status==='stale'?'#ffe1a0':'#e0e4f4'}}>{status}</strong>. Речь не проверена; выравнивание не выполнено.</p>
   {binding&&<p className="break-all">SHA-256 WAV: {binding.master_audio.sha256}<br/>PCM: {binding.master_audio.sample_rate} Гц, {binding.master_audio.sample_count} семплов на канал.</p>}
   <label className="grid gap-1 min-w-0">Исходный текст<textarea aria-label="Master source" className={field} rows={4} readOnly value={source}/></label>
   <label className="grid gap-1 min-w-0">Дикторский текст<textarea aria-label="Master spoken" className={field} rows={4} maxLength={262144} disabled={disabled||busy} value={spoken} onChange={e=>{setSpoken(e.target.value);reset()}}/></label>
   <label className="grid gap-1 min-w-0">Карта нормализации (JSON, UTF-16)<small>Укажите точные диапазоны исходного и дикторского текста. Для замен необходима причина. Соответствия не создаются автоматически.</small><textarea aria-label="Master map" className={field} rows={6} maxLength={8*1024*1024} disabled={disabled||busy} value={mapText} onChange={e=>{setMapText(e.target.value);reset()}}/></label>
   <label className="grid gap-1 min-w-0">Локальный PCM WAV<input aria-label="Master WAV" className={field} type="file" accept=".wav,audio/wav,audio/x-wav" disabled={disabled||busy} onChange={e=>{const f=e.target.files?.[0];reset();if(f&&f.size>histovivaMasterWavLimit()){e.target.value='';setWav(null);setMessage('Файл превышает предел проверки WAV.');}else setWav(f??null)}}/></label>
   <div className="grid grid-cols-1 sm:grid-cols-2 gap-2"><button className="min-h-12 w-full px-3 py-2" type="button" disabled={disabled||busy||!wav} onClick={()=>void act(true)}>Сохранить привязку</button><button className="min-h-12 w-full px-3 py-2" type="button" disabled={disabled||busy} onClick={()=>void act(false)}>Проверить привязку</button></div>
   {status==='current'&&wav&&binding&&binding.project_id===snapshot.project.projectId&&binding.revision===snapshot.project.revision&&binding.source_text===source&&binding.spoken_text===spoken&&wav.size<=WAV_INSPECTION_LIMIT&&<HistovivaPcmPreview key={binding.master_audio.sha256+":"+binding.revision} file={wav} sha={binding.master_audio.sha256} draftText={spoken} draftDisabled={disabled||busy} draftGuard={guardDraft}/>}
   {status==='current'&&wav&&wav.size>WAV_INSPECTION_LIMIT&&<p>Длинный мастер проверен. Прослушивание и пословный черновик доступны в Nexus Montage.</p>}
   <p role="status">{busy?'Локальная проверка…':message}</p>
  </div>
 </details>
}
