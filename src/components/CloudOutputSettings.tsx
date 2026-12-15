import {useEffect,useRef,useState} from 'react';
import {BlompMockPanel} from './BlompMockPanel';
import {CLOUD_NAMES,OUTPUT_PROVIDERS,RUNNER_REPO,cloudDispatchInputs,type CloudOutput,type OutputProvider} from '../lib/cloudOutput';
const fmt=(n:number)=> (n/1e9).toLocaleString('ru-RU',{maximumFractionDigits:2})+' ГБ';
const css='w-full min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100';
export function CloudOutputSettings({value,onChange,token,repo,branch}:{value:CloudOutput;onChange:(value:CloudOutput)=>void;token:string;repo:string;branch:string}){
 const [message,setMessage]=useState('');
 const [runId,setRunId]=useState<number|null>(null);
 const [requestId,setRequestId]=useState('');
 const [busy,setBusy]=useState(false);
 const abort=useRef<AbortController|null>(null);
 const lock=useRef(false);
 const scope=JSON.stringify([value,token,repo,branch]);
 useEffect(()=>{abort.current?.abort();lock.current=false;setBusy(false);setRequestId('');setRunId(null);setMessage('');return()=>abort.current?.abort();},[scope]);
 const headers={Accept:'application/vnd.github+json',Authorization:'Bearer '+token.trim(),'Content-Type':'application/json','X-GitHub-Api-Version':'2022-11-28'};
 const base='https://api.github.com/repos/'+RUNNER_REPO+'/actions';
 async function run(action:(signal:AbortSignal)=>Promise<void>){
   if(lock.current)return;
   lock.current=true;setBusy(true);const c=new AbortController();abort.current=c;
   try{await action(c.signal);}catch(e){if(!c.signal.aborted)setMessage(e instanceof Error?e.message:String(e));}
   finally{if(!c.signal.aborted){lock.current=false;setBusy(false);}}
 }
 function dispatch(){
   if(value.provider==='blomp')return;
   void run(async signal=>{
     const inputs=cloudDispatchInputs(value,repo,branch);
     if(!token.trim())throw Error('Сначала укажите GitHub PAT.');
     const id=crypto.randomUUID();
     const res=await fetch(base+'/workflows/cloud_check.yml/dispatches',{method:'POST',headers,signal,credentials:'omit',redirect:'error',body:JSON.stringify({ref:'main',inputs:{...inputs,request_id:id}})});
     if(!res.ok)throw Error('Проверка не запущена: HTTP '+res.status);
     signal.throwIfAborted();setRunId(null);setRequestId(id);setMessage('Проверка принята GitHub. Нажмите «Обновить результат».');
   });
 }
 function refresh(){
   if(value.provider==='blomp')return;
   void run(async signal=>{
     if(!requestId)return;
     const read=async(url:string)=>{const r=await fetch(url,{headers,signal,credentials:'omit',redirect:'error'});if(!r.ok)throw Error('GitHub HTTP '+r.status);return r.json();};
     const list=await read(base+'/workflows/cloud_check.yml/runs?event=workflow_dispatch&branch=main&per_page=30');
     const match=list.workflow_runs?.find((r:{display_title:string})=>r.display_title==='Cloud check '+requestId);
     signal.throwIfAborted();
     if(!match){setMessage('Запуск ещё не появился в списке GitHub.');return;}
     if(!Number.isSafeInteger(match.id))throw Error('Некорректный ID запуска.');
     setRunId(match.id);
     if(match.status!=='completed'){setMessage('Проверка выполняется: '+match.status);return;}
     if(match.conclusion!=='success'){setMessage('Проверка не пройдена. Откройте отчёт раннера: возможны ошибки доступа или нехватка места.');return;}
     const jobs=await read(base+'/runs/'+match.id+'/jobs');
     const step=jobs.jobs?.flatMap((j:{steps?:{name:string;conclusion:string}[]})=>j.steps??[]).find((s:{name:string;conclusion:string})=>s.conclusion==='success'&&/^Cloud free bytes: (unknown|[0-9]+)$/.test(s.name));
     const raw=step?.name.split(': ')[1];
     signal.throwIfAborted();
     if(raw&&raw!=='unknown'&&Number.isSafeInteger(Number(raw)))setMessage('Чтение, запись и удаление подтверждены. Свободно: '+fmt(Number(raw)));
     else setMessage('Чтение, запись и удаление подтверждены. Остаток места не предоставлен API; смотрите отчёт раннера.');
   });
 }
 return <section aria-label="Cloud output settings" className="space-y-3 rounded-xl border border-cyan-500/30 bg-slate-950/50 p-3">
 <label className="block text-xs text-slate-300">Хранилище результата<select aria-label="Output cloud provider" value={value.provider} onChange={e=>onChange({...value,provider:e.target.value as OutputProvider,path:e.target.value==='blomp'?'':'Histoviva/Exports'})} className={css}>{OUTPUT_PROVIDERS.map(id=><option key={id} value={id}>{CLOUD_NAMES[id]}</option>)}</select></label>
 {value.provider==='drive'?<p className="text-xs text-slate-400">Существующий маршрут Google Drive сохраняется без изменений.</p>:<>
 <label className="block text-xs text-slate-300">{value.provider==='blomp'?'Bucket Blomp / папка':'Папка назначения'}<input aria-label="Output cloud path" placeholder={value.provider==='blomp'?'bucket/Histoviva/Exports':'Histoviva/Exports'} className={css} value={value.path} onChange={e=>onChange({...value,path:e.target.value})}/></label>
 <label className="block text-xs text-slate-300">Минимум свободного места, ГБ (0 — только проверка доступа)<input type="number" min={0} max={1000000} step="0.1" aria-label="Output required GB" className={css} value={value.requiredBytes/1e9} onChange={e=>onChange({...value,requiredBytes:Math.round(Number(e.target.value)*1e9)})}/></label>
 {value.provider==='blomp'&&<BlompMockPanel key={JSON.stringify([value,repo,branch])} requiredBytes={value.requiredBytes}/>}
 <p className="text-xs text-slate-300">В GitHub Secrets раннера {value.provider==='blomp'?<code>BLOMP_RCLONE_CONFIG</code>:<code>RCLONE_CONFIG</code>} нужен remote <code>{value.provider}:</code>. Не заменяйте действующий RCLONE_CONFIG для Google Drive. Токены облака не вводятся в браузер. Исходники остаются в Google Drive; выгрузка результата идёт в выбранную папку.</p>
 {value.provider!=='blomp'&&<><div className="flex flex-wrap gap-2">
 <button type="button" disabled={busy||!token.trim()} onClick={dispatch} className="min-h-[44px] rounded-lg border border-cyan-400/40 bg-cyan-950/50 px-3 py-2 text-xs font-semibold text-cyan-100 disabled:opacity-50">Проверить подключение и место</button>
 {requestId&&<button type="button" disabled={busy} onClick={refresh} className="min-h-[44px] rounded-lg border border-slate-600 px-3 py-2 text-xs text-slate-200 disabled:opacity-50">Обновить результат</button>}
 </div>
 {message&&<p role="status" className="break-words text-xs text-cyan-100">{message}</p>}
 {runId!==null&&<a className="text-xs text-cyan-300 underline" target="_blank" rel="noreferrer" href={'https://github.com/'+RUNNER_REPO+'/actions/runs/'+runId}>Отчёт проверки GitHub Actions</a>}
 </>}
 <a className="block text-xs text-cyan-300 underline" target="_blank" rel="noreferrer" href={'https://github.com/'+RUNNER_REPO+'/blob/main/docs/cloud-output.md'}>Инструкция настройки rclone</a>
 </>}
 <div className="rounded-lg border border-slate-700 p-3 space-y-2" data-deepcloud-manual><h4 className="text-sm font-semibold text-cyan-100">DeepCloud · ручная загрузка</h4><p className="text-xs text-slate-300">Украинское хранилище. Автоматическая выгрузка пока недоступна: публичный API не подтверждён. Скачайте готовый файл из настроенного облака и загрузите его в DeepCloud.</p><a href="https://deepcloud.space/" target="_blank" rel="noreferrer" className="inline-flex min-h-[44px] items-center rounded-lg border border-cyan-400/40 px-3 py-2 text-sm font-medium text-cyan-200">Открыть DeepCloud</a></div>
 </section>;
}
