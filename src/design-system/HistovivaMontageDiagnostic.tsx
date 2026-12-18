import {HistovivaLongSpeechPanel} from './HistovivaLongSpeechPanel';
import {openCuts,mergeCuts,type CutMap} from '../utils/histovivaSavedCuts';
import {HistovivaAutoCuts} from './HistovivaAutoCuts';
import {HistovivaSyncMonitor} from './HistovivaSyncMonitor';
import {useEffect,useRef,useState} from 'react';
import type {ProjectSnapshot} from '../utils/workspaceProjectContext';
import type {ProjectStorage} from '../utils/projectStorage';
import {resolveHistovivaDiagnosticImages} from '../utils/histovivaShotAssets';
import {HISTOVIVA_PREVIEW_PROFILES,histovivaPreviewProfile,type HistovivaPreviewMode} from '../utils/histovivaPreviewProfiles';
import {draftWords} from '../utils/histovivaAnchorDraft';
export function HistovivaMontageDiagnostic(props:{snapshot:ProjectSnapshot;storage:ProjectStorage;disabled:boolean}){
 const {project,payload}=props.snapshot;
 return <MontageSession key={JSON.stringify([project.projectId,project.revision,payload?.histoviva_master?.master_audio.sha256,payload?.histoviva_master?.script_sha256,payload?.histoviva_master?.spoken_sha256,payload?.production?.narrative_scenes?.flatMap(s=>s.shots?.map(x=>x.shot_id)??[])])} {...props}/>;
}
function MontageSession({snapshot,storage,disabled}:{snapshot:ProjectSnapshot;storage:ProjectStorage;disabled:boolean}){
 const binding=snapshot.payload?.histoviva_master,shots=snapshot.payload?.production?.narrative_scenes?.flatMap(s=>s.shots??[])??[];
 const words=draftWords(binding?.spoken_text??'');
 const [wav,setWav]=useState<File|null>(null),[images,setImages]=useState<Record<string,File>>({}),[marks,setMarks]=useState<CutMap>({});
 const [fileKey,setFileKey]=useState(0);
 const [unsaved,setUnsaved]=useState(false);
 const [notice,setNotice]=useState('');
 const session=useRef<Awaited<ReturnType<typeof openCuts>>|null>(null),generation=useRef(0);
 const ids=shots.map(s=>s.shot_id);
 async function attach(file?:File){
  const n=++generation.current;
  setWav(null);setResult(null);setMarks({});setUnsaved(false);session.current=null;
  if(!file||!binding){setNotice('');return}
  setNotice('Проверка сценария и WAV…');
  try{
   const draft=await openCuts(binding,snapshot.project.projectId,snapshot.project.revision,snapshot.payload?.script??'',ids,file);
   if(n!==generation.current||!alive.current)return;
   session.current=draft;setMarks(draft.marks);setWav(file);
   setNotice(Object.keys(draft.marks).length?'Метки восстановлены.':'Метки сохраняются в этом браузере.');
  }catch(e){if(n===generation.current)setNotice('Не удалось открыть метки. '+String(e))}
 }
 function edit(next:CutMap){
  setResult(null);setMarks(next);
  try{
   if(!session.current)throw Error('Выберите WAV.');
   session.current.save(Object.fromEntries(ids.map(id=>[id,next[id]??{wordId:'',sample:'',locked:false}])));
   setUnsaved(false);setNotice('Метки сохранены в этом браузере.');
  }catch(e){setUnsaved(true);setNotice('Изменения не сохранены. '+String(e))}
 }
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[result,setResult]=useState<{url:string;sha:string}|null>(null);
 const lock=useRef(false),alive=useRef(true),controller=useRef<AbortController|null>(null);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;controller.current?.abort()}},[]);
 useEffect(()=>()=>{if(result)URL.revokeObjectURL(result.url)},[result]);
 const [artReady,setArtReady]=useState(false);
 async function loadArt(){
  setArtReady(false);setImages({});setResult(null);
  try{const rows=await resolveHistovivaDiagnosticImages(snapshot.project);if(!alive.current)return;setImages(Object.fromEntries(rows.map(r=>[r.shotId,r.file])));setArtReady(true);setMessage('Связанные PNG из Nexus Art проверены.');}catch{if(alive.current)setMessage('Связанные изображения недоступны или устарели.');}
 }
 useEffect(()=>{if(shots.length>=2&&shots.length<=8)void loadArt()},[snapshot.project.projectId,snapshot.project.revision]);
 const [mode,setMode]=useState<HistovivaPreviewMode>('synthetic-diagnostic');
 const profile=histovivaPreviewProfile(mode);
 const local=location.origin==='http://127.0.0.1:3000';
 const ready=!!binding&&shots.length>=2&&shots.length<=8&&local;
 const toBase64=async(file:File,max:number)=>{if(file.size>max)throw Error('File limit');const a=new Uint8Array(await file.arrayBuffer());let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s);};
 async function render(){
  if(!ready||!binding||!wav||lock.current||disabled)return;lock.current=true;setBusy(true);setResult(null);setMessage('');
  const ac=new AbortController();controller.current=ac;
  try{
   session.current?.assertFresh();
   const verified=await resolveHistovivaDiagnosticImages(snapshot.project);
   const project=await storage.exportProject('histoviva',snapshot.project.projectId,snapshot.project.revision);
   const request={mode,project_id:binding.project_id,revision:binding.revision,wav_sha256:binding.master_audio.sha256,spoken_sha256:binding.spoken_sha256,boundaries:shots.map(s=>({shotId:s.shot_id,wordId:marks[s.shot_id]?.wordId,edge:'start',sample:marks[s.shot_id]?.sample?.trim()?Number(marks[s.shot_id].sample):null}))};
   const payload={project,request,wav:await toBase64(wav,profile.maxSeconds===60?12*1024*1024:2*1024*1024),images:await Promise.all(verified.map(s=>toBase64(s.file,1024*1024)))};
   const response=await fetch('/local/histoviva/diagnostic',{method:'POST',headers:{'Content-Type':'application/json','X-Nexus-Diagnostic':'1'},body:JSON.stringify(payload),signal:ac.signal});
   if(!response.ok)throw Error('Local export rejected');
   const data=await response.json(),report=data.report;
   if(report.resolution!==profile.resolution)throw Error('Wrong resolution');
   if(report.physical_mp4_verified!==true||report.production_ready!==false||report.audio_text_verified!==false||report.alignment_status!=='unresolved'||report.project_id!==snapshot.project.projectId||report.revision!==snapshot.project.revision)throw Error('Invalid report');
   const bytes=Uint8Array.from(atob(data.mp4),c=>c.charCodeAt(0));
   const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
   if(sha!==report.output_sha256)throw Error('Checksum mismatch');
   const fresh=await storage.getSnapshot('histoviva',snapshot.project.projectId);
   if(!alive.current||!fresh||fresh.project.archived||fresh.project.revision!==snapshot.project.revision||JSON.stringify(fresh.payload?.histoviva_master)!==JSON.stringify(binding))throw Error('Stale project');
   await resolveHistovivaDiagnosticImages(snapshot.project);
   if(!alive.current)throw Error('Closed project');
   session.current?.assertFresh();
   setResult({url:URL.createObjectURL(new Blob([bytes],{type:'video/mp4'})),sha});setMessage('Физический диагностический MP4 проверен.');
  }catch{if(alive.current)setMessage('Экспорт не выполнен: проверьте локальный сервер, файлы, границы и ревизию.');}finally{lock.current=false;controller.current=null;if(alive.current)setBusy(false);}
 }
 const field='w-full min-w-0 max-w-full rounded border border-studio-border bg-studio-bg p-2';
 return <details data-histoviva-montage-diagnostic className="rounded border border-studio-border bg-studio-bg p-3 min-w-0"><summary className="cursor-pointer font-semibold">Nexus Montage — локальный диагностический экспорт V2</summary><div className="grid gap-3 min-w-0 mt-3">
 <p>2–8 связанных PNG. 720p/1440p/4K: до 10 секунд; 1080p: до 60 секунд. Для 4K необходимы исходные PNG не менее 3840×2160. Финальный стандарт — 4K; этот экспорт только черновой. Не подтверждает синхронизацию речи. WAV не сохраняется в проекте.</p>
 <HistovivaLongSpeechPanel snapshot={snapshot} storage={storage} disabled={disabled||busy||unsaved}
  onApplied={next=>{
   generation.current++;session.current=null;setResult(null);setWav(null);setFileKey(v=>v+1);
   if(ids.length<=8){setMarks(next);setNotice('Границы перенесены. Для ручной правки выберите WAV повторно.');}
  }}/>
 {!ready?<p>Требуются локальный сервер 127.0.0.1:3000, мастер-привязка и 2–8 канонических изображений.</p>:<fieldset disabled={disabled||busy} className="grid gap-2 min-w-0">
 <label>Разрешение черновика<select aria-label="Montage preview profile" className={field} value={mode} onChange={e=>{setMode(e.target.value as HistovivaPreviewMode);setResult(null)}}>{Object.entries(HISTOVIVA_PREVIEW_PROFILES).map(([key,value])=><option key={key} value={key}>{value.width}×{value.height} · {value.maxSeconds} сек</option>)}</select></label>
 <label>PCM WAV<input key={fileKey} aria-label="Diagnostic WAV" className={field} type="file" accept=".wav" onChange={e=>{void attach(e.target.files?.[0])}}/></label>
 <small role="status">{notice||'Для восстановления меток выберите исходный WAV.'}</small>
 {wav&&binding&&<HistovivaSyncMonitor wav={wav} hash={binding.master_audio.sha256} images={images}
  suggestions={listen=><HistovivaAutoCuts listen={listen} key={JSON.stringify([binding.project_id,binding.revision,shots.map(s=>[s.shot_id,marks[s.shot_id]])])}
   binding={binding} wav={wav} selected={shots.map(s=>marks[s.shot_id]?.wordId??'')}
   apply={starts=>{
    try{edit(mergeCuts(ids,marks,starts,binding.master_audio.sample_count));setMessage('Защищённые метки оставлены на месте. Прослушайте переходы.')}
    catch(e){setNotice(String(e))}
   }}/>}
  shots={shots.map(s=>s.shot_id)} samples={shots.map(s=>marks[s.shot_id]?.sample??'')}
  mark={(id,sample)=>{edit({...marks,[id]:{wordId:marks[id]?.wordId??'',sample:String(sample),locked:true}})}}/>}
 {shots.map((s,i)=><div key={s.shot_id} className="grid gap-1 min-w-0"><strong>{s.shot_id}</strong><p data-art-bound={images[s.shot_id]?'true':'false'}>{images[s.shot_id]?'Nexus Art: '+images[s.shot_id].name:'Nexus Art: связь недоступна'}</p><label>Якорь начала<select disabled={!wav} aria-label={'Diagnostic word '+i} className={field} value={marks[s.shot_id]?.wordId??''} onChange={e=>{const wordId=e.target.value;edit({...marks,[s.shot_id]:{wordId,sample:marks[s.shot_id]?.sample??'',locked:!!marks[s.shot_id]?.locked}})}}><option value="">Выберите слово</option>{words.map(w=><option key={w.id} value={w.id}>{w.text} · {w.start}</option>)}</select></label><label>Семпл начала<input disabled={!wav} aria-label={'Diagnostic sample '+i} className={field} type="number" min="0" step="1600" value={marks[s.shot_id]?.sample??''} onChange={e=>{const sample=e.target.value;edit({...marks,[s.shot_id]:{wordId:marks[s.shot_id]?.wordId??'',sample,locked:sample!==''}})}}/></label>{marks[s.shot_id]?.sample&&<label><input type="checkbox" aria-label={'Защитить метку '+(i+1)} checked={!!marks[s.shot_id].locked} onChange={e=>edit({...marks,[s.shot_id]:{...marks[s.shot_id],locked:e.target.checked}})}/> Защитить от перерасчёта</label>}</div>)}
 <button type="button" onClick={()=>void loadArt()}>Проверить изображения Nexus Art</button><button type="button" disabled={unsaved||!artReady||!wav||shots.some(s=>!images[s.shot_id]||!marks[s.shot_id]?.wordId||!marks[s.shot_id]?.sample?.trim())} onClick={()=>void render()}>Создать диагностический MP4</button></fieldset>}
 <p role="status">{busy?'Локальный монтаж…':message}</p>{result&&<div className="grid gap-2 min-w-0"><video className="w-full max-w-full" controls src={result.url}/><p className="break-all">SHA-256: {result.sha}</p><a href={result.url} download="histoviva-diagnostic.mp4">Скачать MP4</a></div>}
 </div></details>
}

