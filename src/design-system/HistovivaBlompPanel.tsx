import {useRef,useState} from 'react';
import {BLOMP_MANIFEST_LIMIT,manifestFromFiles,validateBlompManifest,type BlompManifest} from '../utils/histovivaBlomp';
import type {BrandSettings} from '../utils/histovivaBrand';
import type {ProjectSnapshot} from '../utils/workspaceProjectContext';
import {BlompUploadFields,defaultBlompFolder,useBlompUpload,blompLocalAvailable} from '../components/BlompDirectUploader';
const field='w-full min-w-0 rounded border border-studio-border bg-studio-bg p-2';
export function HistovivaBlompPanel({snapshot,disabled,savedBrand}:{snapshot:ProjectSnapshot;disabled:boolean;savedBrand?:BrandSettings}){
 const [mode,setMode]=useState<'blomp'|'local'>('blomp'),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[manifest,setManifest]=useState<BlompManifest|null>(null),[download,setDownload]=useState('');
 const queue=useBlompUpload(defaultBlompFolder(snapshot.project.name,snapshot.project.projectId));
 const {folder,setFolder,rows}=queue;
 const lock=useRef(false);
 function setCheckedManifest(raw:unknown){
  const m=validateBlompManifest(raw);
  if(rows.length&&m.folder!==folder)throw Error('Манифест относится к другой папке. Выберите её заново.');
  if(m.project_id!==snapshot.project.projectId||m.revision!==snapshot.project.revision)throw Error('Манифест не относится к текущей версии проекта.');
  setManifest(m);setFolder(m.folder);setMessage('Манифест выбран: '+m.parts.length+' частей. Проверка байтов выполняется при рендере.');
 }
 async function render(){
  if(!manifest||disabled||lock.current||!snapshot.payload||!blompLocalAvailable())return;
  lock.current=true;setBusy(true);setMessage('Получение материалов Blomp и проверка SHA-256. Затем штатный UHD-рендер.');setDownload('');
  try{
   const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(snapshot.payload)));
   const payload_sha256=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
   const r=await fetch('/local/histoviva/uhd',{method:'POST',mode:'same-origin',credentials:'omit',redirect:'error',headers:{'Content-Type':'application/octet-stream','X-Nexus-Blomp':'1'},body:new Blob([JSON.stringify({manifest,payload_sha256,...(savedBrand?{brand_override:savedBrand}:{})})],{type:'application/octet-stream'})});
   const result=await r.json();if(result.error||!r.ok||!/^\/local\/histoviva\/uhd\/[a-f0-9-]{36}$/.test(result.download??''))throw Error(result.error??'Рендер не подтверждён');
   setDownload(result.download);setMessage(result.blompStatus==='VERIFIED'?'MP4 и SHA-256 проверены в Blomp: '+result.blompPath:result.blompStatus==='HCQS_BLOCKED'?'HCQS не пройден. MP4 только в локальном черновике.':'MP4 локально, загрузка результата в Blomp не подтверждена.');
  }catch(e){setMessage(String(e));}finally{lock.current=false;setBusy(false);}
 }
 return <details open data-histoviva-blomp className="rounded border border-studio-border bg-studio-bg p-3 min-w-0">
  <summary className="font-semibold cursor-pointer">Nexus Montage · Хранилище проекта</summary>
  <fieldset disabled={disabled||busy||queue.busy} className="grid gap-2 mt-2 min-w-0">
   <label>Источник и результат<select aria-label="Хранилище проекта" className={field} value={mode} onChange={e=>setMode(e.target.value as typeof mode)}><option value="blomp">Blomp S3 (по умолчанию)</option><option value="local">Локальный режим</option></select></label>
   {mode==='local'?<small>Используйте существующие локальные материалы и границы монтажа ниже. Google Drive доступен в прежнем рабочем контуре.</small>:<>
    <BlompUploadFields queue={queue} disabled={disabled||busy} folderLocked={!!manifest} onChoose={()=>setManifest(null)}/>
    <button type="button" disabled={!rows.length||rows.some(r=>!r.part)} onClick={()=>{try{setCheckedManifest(manifestFromFiles(folder,snapshot.project.projectId,snapshot.project.revision,rows.map(r=>r.part!)));}catch(e){setMessage(String(e));}}}>Сопоставить файлы пакета рендера</button>
    <label>Импорт манифеста рендера<input aria-label="Манифест Blomp" className={field} type="file" accept=".json" onChange={async e=>{const f=e.target.files?.[0];if(!f)return;try{if(f.size>BLOMP_MANIFEST_LIMIT)throw Error('Манифест слишком большой');setCheckedManifest(JSON.parse(await f.text()));}catch(e){setManifest(null);setMessage(String(e));}}}/></label>
    {manifest&&<button type="button" onClick={()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(manifest,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='blomp-render-manifest.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}}>Сохранить манифест</button>}
    <button type="button" disabled={!manifest||!blompLocalAvailable()} onClick={()=>void render()}>Рендер из Blomp → Blomp</button>
    <small>Только готовый нативный пакет project.json, boundaries.json, art.json, master.wav и исходники. Сохранённый общий фирменный профиль проекта применяется к локальной копии пакета при рендере. Конфигурация rclone и бесплатный лимит задаются на сервере. Не меняет оригиналы, сценарий или ручные границы.</small>
   </>}
   {download&&<a href={download} download>Скачать локальный проверенный черновик</a>}
  </fieldset><p role="status">{busy?'Выполняется. ':''}{message}</p>
 </details>;
}
