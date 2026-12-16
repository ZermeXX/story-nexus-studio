import {useEffect,useRef,useState} from 'react';
import {createLocalUploadMock,MOCK_LIMIT,sha256,verifyReceipt,type UploadTransport} from '../lib/blompUploadMock';

type Item={id:number;file:File;bytes:number;status:'queued'|'uploading'|'verified'|'error'|'cancelled';error?:string};
const btn='min-h-[44px] rounded-lg border border-cyan-400/40 px-3 py-2 text-sm text-cyan-100 disabled:opacity-50';
export function BlompUploadPanel({testTransport}:{testTransport?:UploadTransport}={}){
 const [items,setItems]=useState<Item[]>([]);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const seq=useRef(0),locked=useRef(false),abort=useRef<AbortController|null>(null);
 const transport=useRef(testTransport??createLocalUploadMock());
 const input=useRef<HTMLInputElement>(null);
 useEffect(()=>()=>abort.current?.abort(),[]);
 function add(files:File[]){
  if(locked.current)return;
  setMessage('');
  const valid=files.filter(f=>f.size>0&&f.size<=Math.floor(MOCK_LIMIT*0.9));
  if(valid.length!==files.length)setMessage('Пустые файлы или файлы сверх локального лимита отклонены.');
  const fresh=valid.map(file=>({id:++seq.current,file,bytes:0,status:'queued' as const}));
  setItems(prev=>[...prev,...fresh].slice(0,100));
 }
 function patch(id:number,change:Partial<Item>){setItems(prev=>prev.map(x=>x.id===id?{...x,...change}:x));}
 async function start(){
  if(locked.current)return;
  const pending=items.filter(x=>x.status!=='verified');
  if(!pending.length)return;
  locked.current=true;setBusy(true);setMessage('');
  const c=new AbortController();abort.current=c;
  try{
   for(const item of pending){
    if(c.signal.aborted)break;
    patch(item.id,{status:'uploading',bytes:0,error:undefined});
    try{
     const hash=await sha256(item.file);
     c.signal.throwIfAborted();
     const receipt=await transport.current.upload(item.file,c.signal,bytes=>patch(item.id,{bytes}));
     c.signal.throwIfAborted();
     verifyReceipt(receipt,item.file.size,hash);
     patch(item.id,{status:'verified',bytes:item.file.size});
    }catch(e){patch(item.id,{status:c.signal.aborted?'cancelled':'error',error:c.signal.aborted?'Отменено':e instanceof Error?e.message:'Ошибка'});}
   }
  }finally{locked.current=false;abort.current=null;setBusy(false);}
 }
 return <div className="min-w-0 space-y-3 rounded-2xl border border-cyan-500/35 bg-[#0b0f17] p-4" data-blomp-upload-mock>
  <h3 className="text-sm font-bold text-cyan-100">Blomp · локальная проверка загрузчика</h3>
  <p className="text-xs text-amber-200">OFFLINE MOCK: байты обрабатываются локально, в Blomp ничего не отправляется. {testTransport?'Изолированный HTTP MOCK; очистка списка не сбрасывает серверную квоту.':'Лимит симуляции 64 МиБ, резерв безопасности 10%.'} Реальная квота не проверена.</p>
  <div className="rounded-xl border-2 border-dashed border-cyan-500/40 p-4 text-center" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();add(Array.from(e.dataTransfer.files));}}>
   <input ref={input} type="file" multiple hidden onChange={e=>{add(Array.from(e.target.files??[]));e.target.value='';}}/>
   <p className="text-sm text-slate-100">Перетащите ZIP, видео, аудио или другие файлы</p>
   <button type="button" disabled={busy} className={btn} onClick={()=>input.current?.click()}>Выбрать файлы</button>
  </div>
  <div className="flex flex-wrap gap-2">
   <button type="button" className={btn} disabled={busy||!items.some(x=>x.status!=='verified')} onClick={()=>void start()}>Проверить локально / повторить</button>
   <button type="button" className={btn} disabled={!busy} onClick={()=>abort.current?.abort()}>Отменить</button>
   <button type="button" className={btn} disabled={busy} onClick={()=>{setItems([]);transport.current=testTransport??createLocalUploadMock();setMessage('');}}>Очистить</button>
  </div>
  {message&&<p role="status" className="text-xs text-amber-200">{message}</p>}
  <div className="max-h-64 overflow-y-auto space-y-2">{items.map(x=><div key={x.id} className="min-w-0 rounded-lg border border-slate-700 p-2">
   <p className="break-all text-xs text-slate-100">{x.file.name} · {x.file.size} байт</p>
   <progress aria-label={'Локальная обработка '+x.file.name} className="w-full" max={x.file.size} value={x.bytes}/>
   <p className="break-words text-xs text-slate-300">{x.status==='verified'?'SHA256 совпал · НЕ загружено в облако':x.status==='uploading'?'Локальная обработка':x.status==='queued'?'В очереди':x.error} · {Math.floor(x.bytes/x.file.size*100)}%</p>
  </div>)}</div>
  <a href="https://dashboard.blomp.com/" target="_blank" rel="noopener noreferrer" className={btn+' inline-flex items-center'}>Реальная загрузка через кабинет Blomp</a>
 </div>;
}
