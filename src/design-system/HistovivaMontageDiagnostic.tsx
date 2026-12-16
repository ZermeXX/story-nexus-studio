import {useEffect,useRef,useState} from 'react';
import type {ProjectSnapshot} from '../utils/workspaceProjectContext';
import type {ProjectStorage} from '../utils/projectStorage';
import {resolveHistovivaDiagnosticImages} from '../utils/histovivaShotAssets';
import {draftWords} from '../utils/histovivaAnchorDraft';
export function HistovivaMontageDiagnostic({snapshot,storage,disabled}:{snapshot:ProjectSnapshot;storage:ProjectStorage;disabled:boolean}){
 const binding=snapshot.payload?.histoviva_master,shots=snapshot.payload?.production?.narrative_scenes?.flatMap(s=>s.shots??[])??[];
 const words=draftWords(binding?.spoken_text??'');
 const [wav,setWav]=useState<File|null>(null),[images,setImages]=useState<Record<string,File>>({}),[marks,setMarks]=useState<Record<string,{wordId:string;sample:string}>>({});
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
 const [full,setFull]=useState(false);
 const local=location.origin==='http://127.0.0.1:3000';
 const ready=!!binding&&shots.length>=2&&shots.length<=8&&local;
 const toBase64=async(file:File,max:number)=>{if(file.size>max)throw Error('File limit');const a=new Uint8Array(await file.arrayBuffer());let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s);};
 async function render(){
  if(!ready||!binding||!wav||lock.current||disabled)return;lock.current=true;setBusy(true);setResult(null);setMessage('');
  const ac=new AbortController();controller.current=ac;
  try{
   const verified=await resolveHistovivaDiagnosticImages(snapshot.project);
   const project=await storage.exportProject('histoviva',snapshot.project.projectId,snapshot.project.revision);
   const request={mode:full?'manual-fullhd-preview':'synthetic-diagnostic',project_id:binding.project_id,revision:binding.revision,wav_sha256:binding.master_audio.sha256,spoken_sha256:binding.spoken_sha256,boundaries:shots.map(s=>({shotId:s.shot_id,wordId:marks[s.shot_id]?.wordId,edge:'start',sample:marks[s.shot_id]?.sample?.trim()?Number(marks[s.shot_id].sample):null}))};
   const payload={project,request,wav:await toBase64(wav,full?12*1024*1024:2*1024*1024),images:await Promise.all(verified.map(s=>toBase64(s.file,1024*1024)))};
   const response=await fetch('/local/histoviva/diagnostic',{method:'POST',headers:{'Content-Type':'application/json','X-Nexus-Diagnostic':'1'},body:JSON.stringify(payload),signal:ac.signal});
   if(!response.ok)throw Error('Local export rejected');
   const data=await response.json(),report=data.report;
   if(full&&report.resolution!=='1080p')throw Error('Wrong resolution');
   if(report.physical_mp4_verified!==true||report.production_ready!==false||report.audio_text_verified!==false||report.alignment_status!=='unresolved'||report.project_id!==snapshot.project.projectId||report.revision!==snapshot.project.revision)throw Error('Invalid report');
   const bytes=Uint8Array.from(atob(data.mp4),c=>c.charCodeAt(0));
   const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
   if(sha!==report.output_sha256)throw Error('Checksum mismatch');
   const fresh=await storage.getSnapshot('histoviva',snapshot.project.projectId);
   if(!alive.current||!fresh||fresh.project.archived||fresh.project.revision!==snapshot.project.revision||JSON.stringify(fresh.payload?.histoviva_master)!==JSON.stringify(binding))throw Error('Stale project');
   await resolveHistovivaDiagnosticImages(snapshot.project);
   if(!alive.current)throw Error('Closed project');
   setResult({url:URL.createObjectURL(new Blob([bytes],{type:'video/mp4'})),sha});setMessage('Физический диагностический MP4 проверен.');
  }catch{if(alive.current)setMessage('Экспорт не выполнен: проверьте локальный сервер, файлы, границы и ревизию.');}finally{lock.current=false;controller.current=null;if(alive.current)setBusy(false);}
 }
 const field='w-full min-w-0 max-w-full rounded border border-studio-border bg-studio-bg p-2';
 return <details data-histoviva-montage-diagnostic className="rounded border border-studio-border bg-studio-bg p-3 min-w-0"><summary className="cursor-pointer font-semibold">Nexus Montage — локальный диагностический экспорт V2</summary><div className="grid gap-3 min-w-0 mt-3">
 <p>2–8 связанных PNG. Диагностика 720p до 10 секунд или ручной черновик Full HD до 60 секунд. Не подтверждает синхронизацию речи. WAV не сохраняется в проекте.</p>
 {!ready?<p>Требуются локальный сервер 127.0.0.1:3000, мастер-привязка и 2–8 канонических изображений.</p>:<fieldset disabled={disabled||busy} className="grid gap-2 min-w-0">
 <label><input type="checkbox" aria-label="Full HD manual preview" checked={full} onChange={e=>{setFull(e.target.checked);setResult(null)}}/> Full HD 1920×1080 · ручные границы, без подтверждения речи</label>
 <label>PCM WAV<input aria-label="Diagnostic WAV" className={field} type="file" accept=".wav" onChange={e=>{setWav(e.target.files?.[0]??null);setResult(null)}}/></label>
 {shots.map((s,i)=><div key={s.shot_id} className="grid gap-1 min-w-0"><strong>{s.shot_id}</strong><p data-art-bound={images[s.shot_id]?'true':'false'}>{images[s.shot_id]?'Nexus Art: '+images[s.shot_id].name:'Nexus Art: связь недоступна'}</p><label>Якорь начала<select aria-label={'Diagnostic word '+i} className={field} value={marks[s.shot_id]?.wordId??''} onChange={e=>{const wordId=e.target.value;setMarks(v=>({...v,[s.shot_id]:{wordId,sample:v[s.shot_id]?.sample??''}}));setResult(null)}}><option value="">Выберите слово</option>{words.map(w=><option key={w.id} value={w.id}>{w.text} · {w.start}</option>)}</select></label><label>Семпл начала<input aria-label={'Diagnostic sample '+i} className={field} type="number" min="0" step="1600" value={marks[s.shot_id]?.sample??''} onChange={e=>{const sample=e.target.value;setMarks(v=>({...v,[s.shot_id]:{wordId:v[s.shot_id]?.wordId??'',sample}}));setResult(null)}}/></label></div>)}
 <button type="button" onClick={()=>void loadArt()}>Проверить изображения Nexus Art</button><button type="button" disabled={!artReady||!wav||shots.some(s=>!images[s.shot_id]||!marks[s.shot_id]?.wordId||!marks[s.shot_id]?.sample?.trim())} onClick={()=>void render()}>Создать диагностический MP4</button></fieldset>}
 <p role="status">{busy?'Локальный монтаж…':message}</p>{result&&<div className="grid gap-2 min-w-0"><video className="w-full max-w-full" controls src={result.url}/><p className="break-all">SHA-256: {result.sha}</p><a href={result.url} download="histoviva-diagnostic.mp4">Скачать MP4</a></div>}
 </div></details>
}
