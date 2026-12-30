import {useEffect,useRef,useState} from 'react';
import {MAX_SUBTITLE_BYTES} from '../utils/subtitleIntegrity';
import {analyzeReferenceText,lookupReferenceMetadata,parseReferenceUrl,referenceMarkdown,validateReferenceReport,type ReferenceReport} from '../utils/referenceAnalysis';

export function NexusReferencePanel({report,onChange,sessionOnly=false}:{report?:ReferenceReport;onChange:(report:ReferenceReport|undefined)=>void;sessionOnly?:boolean}){
 const [url,setUrl]=useState(report?.source?.url??'');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const operation=useRef<AbortController|null>(null);
 const latestChange=useRef(onChange);latestChange.current=onChange;
 useEffect(()=>()=>{operation.current?.abort();operation.current=null;},[]);
 const perform=async(action:(signal:AbortSignal)=>Promise<ReferenceReport>)=>{
  if(operation.current)return;
  const controller=new AbortController();operation.current=controller;setBusy(true);setError('');
  try{
   const result=validateReferenceReport(await action(controller.signal));
   if(!controller.signal.aborted&&operation.current===controller)latestChange.current(result);
  }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Анализ не выполнен');}
  finally{if(operation.current===controller){operation.current=null;setBusy(false);}}
 };
 const analyzeLink=()=>void perform(async signal=>{
  const parsed=parseReferenceUrl(url);
  // Timeout only the request; a timeout is an explicitly unavailable metadata result.
  const request=new AbortController();
  const abort=()=>request.abort();
  signal.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(abort,8000);
  try{
   const source=await lookupReferenceMetadata(parsed,request.signal);
   return {version:1,source,transcript:report?.source?.videoId===source.videoId?report.transcript:null};
  }finally{clearTimeout(timer);signal.removeEventListener('abort',abort);}
 });
 const importFile=(file:File)=>void perform(async()=>{
  const ext=file.name.toLowerCase().split('.').pop();
  if(ext!=='srt'&&ext!=='txt')throw new Error('Выберите SRT или TXT');
  if(file.size>MAX_SUBTITLE_BYTES)throw new Error('Лимит файла: 2 МБ');
  const parsed=url.trim()?parseReferenceUrl(url):null;
  const source=parsed&&report?.source?.videoId===parsed.videoId?report.source:parsed;
  const raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await file.arrayBuffer());
  return {version:1,source,transcript:analyzeReferenceText(raw,ext)};
 });
 const download=(format:'json'|'md')=>{
  if(!report)return;
  const r=validateReferenceReport(report);
  const blob=new Blob([format==='json'?JSON.stringify(r,null,2)+'\n':referenceMarkdown(r)],{type:format==='json'?'application/json':'text/markdown'});
  const href=URL.createObjectURL(blob),a=document.createElement('a');a.href=href;a.download='reference-report.'+format;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),1000);
 };
 return <section aria-label="Nexus Reference" className="rounded-2xl border border-emerald-500/40 bg-[#0b0f17] p-4 space-y-4 min-w-0">
  <h3 className="text-lg font-semibold text-emerald-200">Nexus Reference v1.0</h3>
  <p className="text-xs text-slate-300">Анализ только доступных данных. Без скачивания видео, копирования сценария, платных API и изменения таймлайна.</p>
  {sessionOnly&&<p className="text-xs text-slate-300">Отчёт временный, только для текущего производственного канала и черновика. Для сохранения скачайте JSON или Markdown до перезагрузки страницы.</p>}
  <label className="block text-sm text-slate-200">Ссылка YouTube
   <input type="url" value={url} disabled={busy} onChange={e=>setUrl(e.target.value)} placeholder="https://www.youtube.com/watch?v=…" className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-100"/>
  </label>
  <button type="button" disabled={busy||!url.trim()} onClick={analyzeLink} className="rounded-lg bg-emerald-800 px-4 py-2 text-white disabled:opacity-50">Анализ ссылки</button>
  <label className="block text-sm text-slate-200">Импорт разрешённой расшифровки SRT/TXT (UTF-8, до 2 МБ)
   <input type="file" accept=".srt,.txt" disabled={busy} className="mt-1 block w-full text-xs" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)importFile(file);}}/>
  </label>
  {busy&&<p role="status">Анализ выполняется…</p>}
  {error&&<p role="alert" className="text-red-300">{error}</p>}
  {report&&<div className="space-y-3">
   <h4 className="font-semibold text-slate-100">Отчёт по референсу</h4>
   <pre aria-label="Reference report" className="whitespace-pre-wrap break-words text-xs text-slate-200 bg-slate-950 rounded-lg p-3">{referenceMarkdown(report)}</pre>
   <div className="flex flex-wrap gap-2">
    <button type="button" disabled={busy} onClick={()=>download('json')} className="rounded-lg border border-emerald-500 px-3 py-2 text-emerald-100">Скачать JSON</button>
    <button type="button" disabled={busy} onClick={()=>download('md')} className="rounded-lg border border-emerald-500 px-3 py-2 text-emerald-100">Скачать Markdown</button>
    <button type="button" disabled={busy} onClick={()=>{onChange(undefined);setError('');setUrl('');}} className="rounded-lg border border-slate-600 px-3 py-2 text-slate-200">Очистить отчёт</button>
   </div>
   <p className="text-xs text-slate-400">{sessionOnly?'Отчёт не записывается в проект или черновик.':'Отчёт сохраняется через обычное сохранение текущего проекта.'} Исходная расшифровка не сохраняется.</p>
  </div>}
 </section>;
}
