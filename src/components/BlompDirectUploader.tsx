import {useRef,useState} from 'react';
import {CloudUpload} from 'lucide-react';
import {BLOMP_DEFAULT_FOLDER,BLOMP_UPLOAD_LIMIT,blompFolder,blompPath,type BlompPart} from '../utils/histovivaBlomp';

type Item={path:string;file:File;progress:number;status:'pending'|'sending'|'done'|'failed';part?:BlompPart;error?:string};
const field='w-full min-w-0 rounded-lg border border-slate-700 bg-slate-950 p-2 text-slate-100';
export function defaultBlompFolder(name:string,id=BLOMP_DEFAULT_FOLDER){
 return /voynich|войнич/i.test(name)?BLOMP_DEFAULT_FOLDER:(name.replace(/[^\p{L}\p{N}_ -]/gu,'_').trim().slice(0,150)||id);
}
async function upload(folder:string,item:Item,progress:(n:number)=>void):Promise<BlompPart>{
 // Compare the server's verified remote digest with the actual browser source.
 const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await item.file.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
 return new Promise((resolve,reject)=>{
  const xhr=new XMLHttpRequest();xhr.open('POST','/local/histoviva/blomp/upload');
  xhr.setRequestHeader('Content-Type','application/octet-stream');xhr.setRequestHeader('X-Nexus-Folder',encodeURIComponent(folder));xhr.setRequestHeader('X-Nexus-Path',encodeURIComponent(item.path));
  xhr.upload.onprogress=e=>{if(e.lengthComputable)progress(Math.floor(100*e.loaded/e.total));};
  xhr.onerror=()=>reject(Error('Сетевая ошибка'));xhr.onabort=()=>reject(Error('Прервано'));
  xhr.onload=()=>{try{const p=JSON.parse(xhr.responseText);if(xhr.status!==200||p.path!==item.path||p.bytes!==item.file.size||p.sha256!==sha256)throw Error(p.error??'SHA-256 или размер не совпадают');resolve({path:p.path,bytes:p.bytes,sha256:p.sha256});}catch(e){reject(e);}};
  xhr.send(item.file);
 });
}
export function useBlompUpload(initialFolder:string){
 const [folder,setFolder]=useState(initialFolder),[rows,setRows]=useState<Item[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const lock=useRef(false);
 function choose(files:FileList|null,directory:boolean){
  if(!files?.length||lock.current)return false;
  try{
   if(files.length>1200)throw Error('До 1200 файлов за один выбор.');
   const list=Array.from(files),name=directory?blompFolder(list[0].webkitRelativePath.split('/')[0]):blompFolder(folder),seen=new Set<string>();
   const next=list.map(file=>{
    const parts=file.webkitRelativePath.split('/');
    if(directory&&(parts.length<2||parts[0]!==name))throw Error('Неверная структура папки');
    const path=blompPath(directory?parts.slice(1).join('/'):file.name);
    if(seen.has(path)||file.size>BLOMP_UPLOAD_LIMIT)throw Error('Дубликат или размер свыше 256 МиБ: '+path);
    seen.add(path);return {path,file,progress:0,status:'pending' as const};
   });
   setFolder(name);setRows(next);setMessage('');return true;
  }catch(e){setMessage(String(e));return false;}
 }
 async function send(){
  if(lock.current)return;lock.current=true;setBusy(true);setMessage('');
  try{
   const target=blompFolder(folder);
   for(const [i,r] of rows.entries()){
    if(r.status==='done')continue;
    const patch=(p:Partial<Item>)=>setRows(old=>old.map((x,j)=>i===j?{...x,...p}:x));
    patch({status:'sending',progress:0,error:undefined});
    try{const part=await upload(target,r,n=>patch({progress:n}));patch({status:'done',progress:100,part});}
    catch(e){patch({status:'failed',error:String(e)});if(/BLOMP_(NOT_CONFIGURED|FREE_LIMIT|BUSY)/.test(String(e)))break;}
   }
  }catch(e){setMessage(String(e));}finally{setBusy(false);lock.current=false;}
 }
 function clear(){if(!lock.current){setRows([]);setMessage('');}}
 return {folder,setFolder,rows,busy,message,choose,send,clear};
}
export function BlompUploadFields({queue,disabled=false,folderLocked=false,onChoose}:{queue:ReturnType<typeof useBlompUpload>;disabled?:boolean;folderLocked?:boolean;onChoose?:()=>void}){
 const {folder,setFolder,rows,busy,message,choose,send}=queue;
 const done=rows.filter(r=>r.status==='done').length,failed=rows.filter(r=>r.status==='failed').length;
 const bytes=rows.reduce((sum,r)=>sum+r.file.size,0),sent=rows.reduce((sum,r)=>sum+(r.status==='done'?r.file.size:r.status==='sending'?r.file.size*r.progress/100:0),0);
 return <fieldset disabled={disabled||busy} data-blomp-upload-fields className="grid gap-2 min-w-0 text-sm">
  <label>Папка проекта Blomp<input aria-label="Папка проекта Blomp" className={field} value={folder} disabled={rows.length>0||folderLocked} onChange={e=>setFolder(e.target.value)}/></label>
  <label>Полная папка с подпапками<input aria-label="Загрузить папку в Blomp" className={field} type="file" multiple {...{webkitdirectory:''}} onChange={e=>{if(choose(e.target.files,true))onChoose?.();e.target.value='';}}/></label>
  <label>Отдельные файлы<input aria-label="Загрузить файлы в Blomp" className={field} type="file" multiple onChange={e=>{if(choose(e.target.files,false))onChoose?.();e.target.value='';}}/></label>
  <small className="text-slate-400">До 1200 файлов за выбор, 256 МиБ на файл. Сохраняются пути файлов; пустые подпапки не создаются. Передача последовательная, без перезаписи.</small>
  <button type="button" className="rounded-lg border border-cyan-500/40 bg-cyan-950/70 px-3 py-2 text-cyan-100 disabled:opacity-40" disabled={!rows.some(r=>r.status!=='done')} onClick={()=>void send()}>{failed?'Повторить неудачные загрузки в Blomp':'Загрузить в Blomp'}</button>
  {rows.length>0&&<button type="button" className="text-xs text-slate-300 underline justify-self-start" onClick={()=>{queue.clear();onChoose?.();}}>Очистить выбор</button>}
  <progress aria-label="Общий прогресс Blomp" className="w-full accent-cyan-400" max={100} value={bytes?Math.floor(sent/bytes*100):rows.length?Math.floor(done/rows.length*100):0}/>
  <p role="status">Подтверждено SHA-256: {done} / {rows.length} · Ошибок: {failed}{busy?' · Передача / проверка…':''} {message}</p>
  <div className="max-h-48 overflow-y-auto">{rows.map(r=><div key={r.path} className="text-xs break-all py-1 border-b border-slate-800">{r.path} · {r.status==='done'?'Проверено SHA-256: '+r.part!.sha256:r.status==='failed'?'Ошибка: '+r.error:r.status==='sending'?'Передача '+r.progress+'% (затем проверка)':'Ожидает'}</div>)}</div>
 </fieldset>;
}
export function BlompDirectUploader({projectName}:{projectName:string}){
 const queue=useBlompUpload(defaultBlompFolder(projectName));
 return <section data-blomp-direct-uploader className="mt-4 rounded-2xl bg-[#0b0f17] border border-slate-800 p-5 space-y-3 min-w-0">
  <h3 className="flex items-center gap-2 text-xs font-bold text-slate-100 uppercase tracking-wider"><CloudUpload className="w-5 h-5 text-cyan-400"/>Прямая загрузка проекта в Blomp S3</h3>
  <BlompUploadFields queue={queue}/>
  <small className="text-slate-400">Использует существующий локальный адаптер Blomp и бесплатный лимит сервера. Не запускает рендер и не меняет таймлайн.</small>
 </section>;
}
