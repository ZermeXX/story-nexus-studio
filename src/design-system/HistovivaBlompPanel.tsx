import {useRef,useState} from 'react';
import {BLOMP_DEFAULT_FOLDER,BLOMP_MANIFEST_LIMIT,BLOMP_UPLOAD_LIMIT,blompFolder,blompPath,manifestFromFiles,validateBlompManifest,type BlompManifest,type BlompPart} from '../utils/histovivaBlomp';
import type {BrandSettings} from '../utils/histovivaBrand';
import type {ProjectSnapshot} from '../utils/workspaceProjectContext';
type Item={path:string;file:File;progress:number;status:'pending'|'sending'|'done'|'failed';part?:BlompPart};
const field='w-full min-w-0 rounded border border-studio-border bg-studio-bg p-2';
function upload(folder:string,item:Item,progress:(n:number)=>void):Promise<BlompPart>{
 return new Promise((resolve,reject)=>{
  const xhr=new XMLHttpRequest();xhr.open('POST','/local/histoviva/blomp/upload');
  xhr.setRequestHeader('Content-Type','application/octet-stream');xhr.setRequestHeader('X-Nexus-Folder',encodeURIComponent(folder));xhr.setRequestHeader('X-Nexus-Path',encodeURIComponent(item.path));
  xhr.upload.onprogress=e=>{if(e.lengthComputable)progress(Math.floor(100*e.loaded/e.total));};
  xhr.onerror=()=>reject(Error('Сетевая ошибка'));xhr.onabort=()=>reject(Error('Прервано'));
  xhr.onload=()=>{try{const p=JSON.parse(xhr.responseText);if(xhr.status!==200||p.path!==item.path||p.bytes!==item.file.size||!/^[a-f0-9]{64}$/.test(p.sha256))throw Error(p.error??'Неверный отчёт');resolve(p);}catch(e){reject(e);}};
  xhr.send(item.file);
 });
}
export function HistovivaBlompPanel({snapshot,disabled,savedBrand}:{snapshot:ProjectSnapshot;disabled:boolean;savedBrand?:BrandSettings}){
 const [mode,setMode]=useState<'blomp'|'local'>('blomp'),[folder,setFolder]=useState(()=>/voynich|войнич/i.test(snapshot.project.name)?BLOMP_DEFAULT_FOLDER:(snapshot.project.name.replace(/[^a-zA-Z0-9_ -]/g,'_').trim().slice(0,150)||snapshot.project.projectId)),[rows,setRows]=useState<Item[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[manifest,setManifest]=useState<BlompManifest|null>(null),[download,setDownload]=useState('');
 const lock=useRef(false);
 const choose=(files:FileList|null,directory:boolean)=>{
  if(!files?.length||lock.current)return;
  try{
   if(files.length>1200)throw Error('До 1200 файлов за один выбор.');
   const list=Array.from(files),name=directory?blompFolder(list[0].webkitRelativePath.split('/')[0]):blompFolder(folder),seen=new Set<string>();
   const next=list.map(file=>{const path=blompPath(directory?file.webkitRelativePath.split('/').slice(1).join('/'):file.name);
    if(seen.has(path)||!file.size||file.size>BLOMP_UPLOAD_LIMIT)throw Error('Дубликат или неподдерживаемый размер файла: '+path);seen.add(path);return {path,file,progress:0,status:'pending' as const};});
   setFolder(name);setRows(next);setManifest(null);setMessage('');
  }catch(e){setMessage(String(e));}
 };
 async function send(){
  if(disabled||lock.current)return;lock.current=true;setBusy(true);setMessage('');
  try{
   const target=blompFolder(folder);
   for(const [i,r] of rows.entries()){
    if(r.status==='done')continue;
    const patch=(p:Partial<Item>)=>setRows(old=>old.map((x,j)=>i===j?{...x,...p}:x));
    patch({status:'sending',progress:0});
    try{const part=await upload(target,r,n=>patch({progress:n}));patch({status:'done',progress:100,part});}
    catch(e){patch({status:'failed'});setMessage(String(e));break;}
   }
  }finally{setBusy(false);lock.current=false;}
 }
 function setCheckedManifest(raw:unknown){
  const m=validateBlompManifest(raw);
  if(rows.some(r=>r.status==='done')&&m.folder!==folder)throw Error('Манифест относится к другой папке. Выберите её заново.');
  if(m.project_id!==snapshot.project.projectId||m.revision!==snapshot.project.revision)throw Error('Манифест не относится к текущей версии проекта.');
  setManifest(m);setFolder(m.folder);setMessage('Манифест выбран: '+m.parts.length+' частей. Проверка байтов выполняется при рендере.');
 }
 async function render(){
  if(!manifest||disabled||lock.current||!snapshot.payload)return;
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
  <fieldset disabled={disabled||busy} className="grid gap-2 mt-2 min-w-0">
   <label>Источник и результат<select aria-label="Хранилище проекта" className={field} value={mode} onChange={e=>setMode(e.target.value as typeof mode)}><option value="blomp">Blomp S3 (по умолчанию)</option><option value="local">Локальный режим</option></select></label>
   {mode==='local'?<small>Используйте существующие локальные материалы и границы монтажа ниже. Google Drive доступен в прежнем рабочем контуре.</small>:<>
    <label>Папка проекта Blomp<input className={field} value={folder} disabled={rows.some(r=>r.status==='done')||!!manifest} onChange={e=>setFolder(e.target.value)}/></label>
    <label>Полная папка<input aria-label="Загрузить папку в Blomp" className={field} type="file" multiple {...{webkitdirectory:''}} onChange={e=>choose(e.target.files,true)}/></label>
    <label>Отдельные файлы<input aria-label="Загрузить файлы в Blomp" className={field} type="file" multiple onChange={e=>choose(e.target.files,false)}/></label>
    <small>До 256 МиБ на файл. Передача последовательная, без перезаписи; 100% передачи не означает проверку удалённой копии.</small>
    <button type="button" disabled={!rows.some(r=>r.status!=='done')} onClick={()=>void send()}>Загрузить / повторить неудачные загрузки в Blomp</button>
    <p>Подтверждено SHA-256: {rows.filter(r=>r.status==='done').length} / {rows.length}</p>
    <div className="max-h-48 overflow-y-auto">{rows.map(r=><div key={r.path} className="text-sm break-all">{r.path} · {r.status==='done'?'Проверено':r.status==='failed'?'Ошибка':r.status==='sending'?'Передача '+r.progress+'%':'Ожидает'}</div>)}</div>
    <button type="button" disabled={!rows.length||rows.some(r=>!r.part)} onClick={()=>{try{setCheckedManifest(manifestFromFiles(folder,snapshot.project.projectId,snapshot.project.revision,rows.map(r=>r.part!)));}catch(e){setMessage(String(e));}}}>Сопоставить файлы пакета рендера</button>
    <label>Импорт манифеста рендера<input aria-label="Манифест Blomp" className={field} type="file" accept=".json" onChange={async e=>{const f=e.target.files?.[0];if(!f)return;try{if(f.size>BLOMP_MANIFEST_LIMIT)throw Error('Манифест слишком большой');setCheckedManifest(JSON.parse(await f.text()));}catch(e){setManifest(null);setMessage(String(e));}}}/></label>
    {manifest&&<button type="button" onClick={()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(manifest,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='blomp-render-manifest.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}}>Сохранить манифест</button>}
    <button type="button" disabled={!manifest} onClick={()=>void render()}>Рендер из Blomp → Blomp</button>
    <small>Только готовый нативный пакет project.json, boundaries.json, art.json, master.wav и исходники. Сохранённый общий фирменный профиль проекта применяется к локальной копии пакета при рендере. Конфигурация rclone и бесплатный лимит задаются на сервере. Не меняет оригиналы, сценарий или ручные границы.</small>
   </>}
   {download&&<a href={download} download>Скачать локальный проверенный черновик</a>}
  </fieldset><p role="status">{busy?'Выполняется. ':''}{message}</p>
 </details>;
}
