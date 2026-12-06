import {useEffect,useRef,useState} from 'react';

type Balance={used:number;limit:number;at:number};
type Receipt={before:Balance;after:Balance|null;cost:number|null;uncertain:boolean};
async function readBalance(key:string,signal:AbortSignal):Promise<Balance>{
 const res=await fetch('https://api.elevenlabs.io/v1/user/subscription',{headers:{'xi-api-key':key},signal,credentials:'omit',redirect:'error'});
 if(!res.ok)throw Error('Баланс недоступен: HTTP '+res.status);
 const d=await res.json();
 if(!Number.isFinite(d.character_count)||d.character_count<0||!Number.isFinite(d.character_limit)||d.character_limit<0)throw Error('Некорректный ответ баланса');
 return {used:d.character_count,limit:d.character_limit,at:Date.now()};
}
const remaining=(b:Balance)=>Math.max(0,b.limit-b.used);
const fmt=(n:number|null)=>n===null?'—':n.toLocaleString('ru-RU');
export function PaidVoicePanel({apiKey,voiceId,voiceName,language,account,active,disabled,onBusy}:{apiKey:string;voiceId:string;voiceName:string;language:string;account:number;active:boolean;disabled:boolean;onBusy:(v:boolean)=>void}){
 const [text,setText]=useState('');
 const [name,setName]=useState('voiceover');
 const [balance,setBalance]=useState<Balance|null>(null);
 const [receipt,setReceipt]=useState<Receipt|null>(null);
 const [result,setResult]=useState<{url:string;duration:number;voice:string}|null>(null);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const abort=useRef<AbortController|null>(null);
 const lock=useRef(false);
 const urlRef=useRef('');
 const player=useRef<HTMLAudioElement>(null);
 useEffect(()=>()=>{abort.current?.abort();if(urlRef.current)URL.revokeObjectURL(urlRef.current);},[]);
 useEffect(()=>{if(result)void player.current?.play().catch(()=>{});},[result]);
 const refresh=async()=>{
  if(!apiKey||lock.current)return;
  lock.current=true;setBusy(true);onBusy(true);setMessage('');
  const c=new AbortController();abort.current=c;
  try{setBalance(await readBalance(apiKey,c.signal));}
  catch(e){if(!c.signal.aborted){setBalance(null);setMessage(String(e));}}
  finally{lock.current=false;if(!c.signal.aborted){setBusy(false);onBusy(false);}}
 };
 const refreshRef=useRef(refresh);refreshRef.current=refresh;
 useEffect(()=>{if(!active||!apiKey||disabled)return;void refreshRef.current();const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void refreshRef.current();},30000);return()=>window.clearInterval(timer);},[active,apiKey,disabled]);
 const generate=async()=>{
  if(disabled||lock.current||!apiKey||!voiceId||!text.trim()||text.length>10000)return;
  lock.current=true;setBusy(true);onBusy(true);setMessage('');setReceipt(null);
  const c=new AbortController();abort.current=c;
  let before:Balance|null=null,after:Balance|null=null,cost:number|null=null,submitted=false,success=false;
  try{
   before=await readBalance(apiKey,c.signal);setBalance(before);
   if(remaining(before)<text.length)throw Error('Недостаточно кредитов по консервативной оценке. Платный запрос не отправлен.');
   submitted=true;
   const res=await fetch('https://api.elevenlabs.io/v1/text-to-speech/'+encodeURIComponent(voiceId),{method:'POST',signal:c.signal,credentials:'omit',redirect:'error',headers:{'xi-api-key':apiKey,'Content-Type':'application/json',Accept:'audio/mpeg'},body:JSON.stringify({text,model_id:'eleven_multilingual_v2',voice_settings:{stability:0.55,similarity_boost:0.78}})});
   const raw=res.headers.get('character-cost');
   if(res.ok&&raw!==null&&raw.trim()!==''&&Number.isFinite(Number(raw))&&Number(raw)>=0)cost=Number(raw);
   if(!res.ok)throw Error('ElevenLabs HTTP '+res.status);
   const blob=await res.blob();
   const bytes=new Uint8Array(await blob.slice(0,3).arrayBuffer());
   if(!blob.size||!/^audio\/(mpeg|mp3)(?:;|$)/i.test(blob.type)||!(bytes[0]===73&&bytes[1]===68&&bytes[2]===51)&&!(bytes[0]===255&&(bytes[1]&224)===224))throw Error('API не вернул корректный MP3');
   const ctx=new AudioContext();
   let duration:number;
   try{duration=(await ctx.decodeAudioData(await blob.arrayBuffer())).duration;}finally{await ctx.close();}
   c.signal.throwIfAborted();
   if(!Number.isFinite(duration)||duration<=0)throw Error('Не удалось прочитать длительность аудио');
   if(urlRef.current)URL.revokeObjectURL(urlRef.current);
   const url=URL.createObjectURL(blob);urlRef.current=url;setResult({url,duration,voice:voiceName});success=true;
  }catch(e){if(!c.signal.aborted)setMessage(String(e)+(submitted?' Возможное списание проверяется; повтор не выполняется автоматически.':''));}
  finally{
   if(before&&submitted&&!c.signal.aborted){
    try{after=await readBalance(apiKey,c.signal);setBalance(after);}catch{setBalance(null);setMessage(m=>m+' Баланс после запроса не получен. Обновите его вручную.');}
    if(!c.signal.aborted)setReceipt({before,after,cost,uncertain:!success});
   }
   lock.current=false;if(!c.signal.aborted){setBusy(false);onBusy(false);}
  }
 };
 const filename=(name.trim().replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').replace(/\.mp3$/i,'')||'voiceover')+'.mp3';
 return <section aria-label="ElevenLabs paid voice workspace" className="rounded-2xl border border-cyan-400/40 bg-[#101b2c] p-3 sm:p-5 space-y-3">
 <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-base font-bold text-cyan-100">ElevenLabs · Платная озвучка</h3><span className="text-xs text-slate-300">Аккаунт #{account} · Multilingual v2</span></div>
 <p className="text-sm text-slate-200">Диктор: <strong>{voiceName||'Выберите в разделе «Дикторы»'}</strong> · {language}</p>
 <button type="button" disabled={!apiKey||busy||disabled} onClick={()=>void refresh()} className="rounded-lg border border-cyan-400/40 px-3 py-2 text-xs text-cyan-100 disabled:opacity-50">Обновить баланс</button>
 <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs" aria-label="ElevenLabs credit balance">
 {([['Лимит',balance?.limit??null],['Было доступно',receipt?remaining(receipt.before):balance?remaining(balance):null],['Списание API',receipt?.cost??null],['Осталось',balance?remaining(balance):null]] as const).map(([label,value])=><div key={label} className="rounded-lg border border-slate-700 bg-slate-950 p-2"><p className="text-slate-400">{label}</p><strong className="text-base text-cyan-100">{fmt(value)}</strong></div>)}
 </div>
 {balance&&<p className="text-xs text-slate-400">Использовано {fmt(balance.used)} · обновлено {new Date(balance.at).toLocaleTimeString()}</p>}
 {receipt&&<p className="text-xs text-slate-300">Изменение счётчика аккаунта: {receipt.after?fmt(receipt.after.used-receipt.before.used):'не подтверждено'}. {receipt.cost===null?'Точное списание конкретного запроса API не предоставил. ':''}Другие запросы аккаунта могут влиять на разницу. {receipt.uncertain?'Результат запроса не подтверждён.':''}</p>}
 <label className="block text-xs text-slate-300">Текст для озвучки<textarea aria-label="ElevenLabs paid text" value={text} onChange={e=>setText(e.target.value)} disabled={busy} maxLength={10000} rows={8} placeholder="Вставьте текст, который нужно озвучить…" className="mt-1 block w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-slate-100"/></label>
 <p aria-label="Paid voice character count" className="text-xs text-cyan-200">Символов: {text.length.toLocaleString('ru-RU')} / 10 000 · оценка до {text.length.toLocaleString('ru-RU')} кредитов</p>
 <button type="button" disabled={busy||disabled||!apiKey||!voiceId||!text.trim()} onClick={()=>void generate()} className="min-h-[44px] w-full rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 px-3 py-2 font-bold text-slate-950 disabled:opacity-50">{busy?'Обработка…':'Сгенерировать озвучку (платно)'}</button>
 {message&&<p role="status" className="text-xs text-amber-300 break-words">{message}</p>}
 {result&&<div className="rounded-xl border border-emerald-400/40 p-3 space-y-2"><p className="text-xs text-emerald-200">{result.voice} · {result.duration.toFixed(2)} с</p><audio ref={player} aria-label="Paid ElevenLabs audio" controls src={result.url} className="w-full"/><label className="block text-xs text-slate-300">Название файла<input aria-label="Paid audio filename" value={name} onChange={e=>setName(e.target.value)} className="mt-1 block w-full rounded-lg border border-slate-700 bg-slate-950 p-2"/></label><a download={filename} href={result.url} className="block rounded-lg bg-emerald-400 p-2 text-center font-bold text-slate-950">Сохранить / скачать MP3</a></div>}
 <p className="text-xs text-slate-400">Баланс обновляется при открытии, каждые 30 секунд в активном окне и до/после генерации. Прослушивание и скачивание готового файла не запускают новую генерацию.</p>
 </section>;
}
