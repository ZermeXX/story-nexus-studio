import {useEffect,useRef,useState} from 'react';
import {loadCloudVoices,synthesizeCloud,type CloudProvider,type CloudVoice,type CloudConnection} from '../lib/cloud-voice';

const languages=[['en','Английский'],['ru','Русский'],['uk','Українська'],['de','Немецкий'],['es','Испанский'],['fr','Французский']];
const inputClass='block w-full min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100';
const buttonClass='min-h-[44px] rounded-lg border border-cyan-400/40 px-3 py-2 text-sm text-cyan-100 disabled:opacity-50';
export function CloudVoicePanel({provider,active,script,onSend,onBusy,blocked}:{provider:CloudProvider;active:boolean;script:string;onSend:(name:string,file:File,duration:number)=>void;onBusy:(busy:boolean)=>void;blocked:boolean}){
 const [credential,setCredential]=useState('');
 const [region,setRegion]=useState('westeurope');
 const [project,setProject]=useState('');
 const [language,setLanguage]=useState('en');
 const [gender,setGender]=useState('male');
 const [voices,setVoices]=useState<CloudVoice[]>([]);
 const [loaded,setLoaded]=useState(false);
 const [selected,setSelected]=useState('');
 const [text,setText]=useState('');
 const [name,setName]=useState('voiceover');
 const [used,setUsed]=useState(0);
 const [attempted,setAttempted]=useState(0);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [result,setResult]=useState<{blob:Blob;url:string;duration:number;voice:string}|null>(null);
 const lock=useRef(false),abort=useRef<AbortController|null>(null),urlRef=useRef('');
 const connection:CloudConnection={provider,credential,region:region.trim().toLowerCase(),project:project.trim()};
 const selectedVoice=voices.find(v=>v.id+'|'+v.locale===selected);
 const bytes=new TextEncoder().encode(text).length;
 const chars=Array.from(text).length;
 const filename=(name.trim().replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').replace(/\.mp3$/i,'')||'voiceover')+'.mp3';
 useEffect(()=>()=>{abort.current?.abort();if(urlRef.current)URL.revokeObjectURL(urlRef.current);},[]);
 useEffect(()=>{if(!active)abort.current?.abort();},[active]);
 function resetCatalog(){setLoaded(false);setVoices([]);setSelected('');setMessage('');}
 function changeAccount(){resetCatalog();setUsed(0);setAttempted(0);}
 async function run(action:(signal:AbortSignal)=>Promise<void>){
  if(lock.current||blocked||!active)return;
  lock.current=true;setBusy(true);onBusy(true);setMessage('');
  const c=new AbortController();abort.current=c;
  try{await action(c.signal);}catch(e){if(!c.signal.aborted)setMessage(e instanceof Error?e.message:String(e));}
  finally{lock.current=false;setBusy(false);onBusy(false);}
 }
 function load(){resetCatalog();void run(async signal=>{const list=await loadCloudVoices(connection,language,gender,signal);signal.throwIfAborted();setVoices(list);setLoaded(true);setMessage(list.length?'Каталог загружен.':'Нет подходящих голосов.');});}
 function generate(){
  if(!selectedVoice||!loaded||!text.trim()||bytes>4500||lock.current||blocked)return;
  if(!window.confirm('Отправить '+chars+' символов в '+(provider==='azure'?'Azure Speech':'Google Cloud TTS')+'? Провайдер может начислить плату согласно тарифу.'))return;
  void run(async signal=>{
   setAttempted(n=>n+chars);
   try{const audio=await synthesizeCloud(connection,selectedVoice,text,signal);signal.throwIfAborted();if(urlRef.current)URL.revokeObjectURL(urlRef.current);const url=URL.createObjectURL(audio.blob);urlRef.current=url;setResult({...audio,url,voice:selectedVoice.name});setUsed(n=>n+chars);setMessage('Аудио готово.');}
   catch(e){throw Error((e instanceof Error?e.message:String(e))+' · Возможное списание проверьте в консоли провайдера. Автоматических повторов нет.');}
  });
 }
 return <section aria-label={provider==='azure'?'Azure Speech workspace':'Google Cloud TTS workspace'} className="scroll-mt-44 rounded-2xl border border-cyan-400/30 bg-[#0b101c] p-3 sm:p-5 space-y-4 min-w-0">
 <h3 className="text-base font-bold text-cyan-100">{provider==='azure'?'Azure AI Speech':'Google Cloud Text-to-Speech'}</h3>
 <fieldset disabled={busy||blocked} className="space-y-4 min-w-0">
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
 <label className="block min-w-0 text-xs text-slate-300">{provider==='azure'?'Ключ ресурса Speech':'OAuth access token'}<input type="password" autoComplete="off" aria-label="Cloud speech credential" value={credential} onChange={e=>{setCredential(e.target.value);changeAccount();}} className={inputClass}/></label>
 {provider==='azure'?<label className="block min-w-0 text-xs text-slate-300">Регион ресурса<input aria-label="Azure speech region" value={region} onChange={e=>{setRegion(e.target.value);changeAccount();}} className={inputClass}/></label>:<label className="block min-w-0 text-xs text-slate-300">Google Cloud Project ID<input aria-label="Google Cloud project" value={project} onChange={e=>{setProject(e.target.value);changeAccount();}} className={inputClass}/></label>}
 </div>
 <p className="text-xs text-slate-400">Учётные данные только в памяти вкладки. {provider==='google'?'OAuth-токен имеет ограниченный срок действия; проект должен иметь включённый Cloud TTS API и биллинг.':'Регион должен совпадать с регионом ресурса Speech.'}</p>
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
 <label className="block min-w-0 text-xs text-slate-300">Язык<select aria-label="Cloud voice language" value={language} onChange={e=>{setLanguage(e.target.value);resetCatalog();}} className={inputClass}>{languages.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
 <label className="block min-w-0 text-xs text-slate-300">Пол<select aria-label="Cloud voice gender" value={gender} onChange={e=>{setGender(e.target.value);resetCatalog();}} className={inputClass}><option value="male">Мужской</option><option value="female">Женский</option></select></label>
 </div>
 <button type="button" disabled={!credential.trim()||busy} onClick={load} className={buttonClass}>{loaded?'Обновить голоса':'Загрузить голоса'}</button>
 <label className="block min-w-0 text-xs text-slate-300">Диктор · найдено {voices.length}<select aria-label="Cloud voice selection" value={selected} onChange={e=>setSelected(e.target.value)} className={inputClass}><option value="">Выберите диктора</option>{voices.map(v=><option key={v.id+'|'+v.locale} value={v.id+'|'+v.locale}>{v.name} · {v.locale} · {v.tier}</option>)}</select></label>
 <div className="rounded-xl border border-slate-700 p-3 space-y-1 text-xs text-slate-300">
 <p>Бесплатный тарифный лимит: {provider==='azure'?'F0 Neural — 500 000 символов/месяц':'Standard — до 4 000 000; Neural2 — до 1 000 000 символов/месяц. WaveNet — см. тариф.'}</p>
 <p>Успешные запросы в этой сессии: <strong>{used.toLocaleString('ru-RU')}</strong> символов. Отправлено (включая возможные ошибки): {attempted.toLocaleString('ru-RU')}.</p>
 <p>Фактический остаток аккаунта не доступен через TTS API. Сессионный счётчик не является биллингом. <a href={provider==='azure'?'https://portal.azure.com/':'https://console.cloud.google.com/billing'} target="_blank" rel="noreferrer" className="text-cyan-300 underline">Открыть консоль расходов</a></p>
 </div>
 <label className="block text-xs text-slate-300">Текст<textarea aria-label="Cloud narration text" value={text} onChange={e=>setText(e.target.value)} rows={7} className={inputClass}/></label>
 <button type="button" onClick={()=>setText(script)} className={buttonClass}>Вставить сценарий из Script</button>
 <p aria-label="Cloud text count" className="text-xs text-cyan-200">Символов: {chars} · UTF-8: {bytes} / 4500 байт</p>
 <button type="button" disabled={!loaded||!selectedVoice||!text.trim()||bytes>4500||busy} onClick={generate} className="min-h-[44px] w-full rounded-xl bg-cyan-400 px-3 py-2 font-bold text-slate-950 disabled:opacity-50">Сгенерировать озвучку</button>
 </fieldset>
 {busy&&<button type="button" onClick={()=>abort.current?.abort()} className={buttonClass}>Остановить запрос</button>}
 {message&&<p role="status" className="text-xs break-words text-amber-200">{message}</p>}
 {result&&<div className="rounded-xl border border-emerald-400/40 p-3 space-y-2"><p className="text-xs text-emerald-200">{result.voice} · {result.duration.toFixed(2)} с</p><audio aria-label="Cloud generated audio" controls src={result.url} className="w-full"/><label className="block min-w-0 text-xs text-slate-300">Название файла<input aria-label="Cloud audio filename" value={name} onChange={e=>setName(e.target.value)} className={inputClass}/></label><a href={result.url} download={filename} className="block rounded-lg bg-emerald-400 p-2 text-center font-bold text-slate-950">Скачать MP3</a><button type="button" disabled={busy||blocked} onClick={()=>onSend(filename,new File([result.blob],filename,{type:'audio/mpeg'}),result.duration)} className={buttonClass}>Передать в Montage</button></div>}
 </section>;
}
