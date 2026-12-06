import {diagnoseProvider,type HealthResult} from '../lib/connection-diagnostics';
import {useEffect,useRef,useState} from 'react';
import {ConnectionHub,PROVIDERS,type ProviderId,type ProjectIdentity} from '../lib/connection-hub';
const names={elevenlabs:'ElevenLabs',edgetts:'Microsoft Edge TTS',gemini:'Google Gemini'};
const capabilityRu={tts:'Озвучивание',text:'Текст',image:'Изображения'} as const;
const authRu={'api-key':'API-ключ','server-token':'Серверный токен','server-managed':'Управляется сервером'} as const;
const statusRu={verified:'Проверено',unauthorized:'Нет доступа',limited:'Лимит запросов',unavailable:'Недоступно',timeout:'Тайм-аут',unsupported:'Не поддерживается'} as const;
export function ConnectionHubPanel({language,hub,scope,projectName}:{language:'ru'|'en';hub:ConnectionHub;scope:ProjectIdentity|null;projectName?:string}){
 const [provider,setProvider]=useState<ProviderId>('elevenlabs');
 const [accounts,setAccounts]=useState(()=>hub.listAccounts());
 const [notice,setNotice]=useState('');
 const [activity,setActivity]=useState<{id:string;scope:string;result:HealthResult}[]>([]);
 const [pending,setPending]=useState<string|null>(null);
 const lock=useRef(false);
 const scopeId=scope?JSON.stringify(scope):'';
 const current=useRef(scopeId);current.current=scopeId;
 async function check(id:string,provider:ProviderId){
  if(!scope||lock.current||!hub.hasGrant(scope,id))return;
  lock.current=true;setPending(id);
  try{await hub.execute(scope,id,provider,(secret,signal)=>diagnoseProvider(provider,secret,signal),result=>{
   if(current.current===scopeId)setActivity(old=>[{id,scope:scopeId,result},...old].slice(0,30));
  });}catch{ /* cancelled or unauthorized: no provider error text retained */ }
  finally{lock.current=false;setPending(null);}
 }
 const input=useRef<HTMLInputElement>(null);
 const t=(en:string,ru:string)=>language==='ru'?ru:en;
 useEffect(()=>{const timer=setInterval(()=>setAccounts(hub.listAccounts()),1000);return()=>{clearInterval(timer);};},[hub]);
 function add(){
  const secret=input.current?.value??'';
  if(input.current)input.current.value='';
  try{hub.addAccount(crypto.randomUUID(),provider,secret,Date.now()+3600000);setAccounts(hub.listAccounts());setNotice(t('Saved in memory; not verified','Сохранено в памяти; не проверено'));}
  catch{setNotice(t('Invalid credential','Некорректные данные подключения'));}
 }
 return <section aria-label="Nexus Connection Hub" className="rounded-2xl border border-slate-500/30 bg-slate-900/20 p-4 space-y-4">
 <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-semibold">Центр подключений Nexus</h2><p className="text-sm opacity-70">{t('Session connections · no automatic requests','Сессионные подключения · без автоматических запросов')}</p></div><span className="rounded-full border px-3 py-1 text-xs">{accounts.filter(a=>!a.expired).length} {t('configured','настроено')}</span></div>
 <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{(Object.keys(PROVIDERS) as ProviderId[]).map(id=><article key={id} className="rounded-xl border border-slate-500/30 p-4 space-y-2"><h3 className="font-semibold">{names[id]}</h3><p className="text-xs opacity-70">{Array.from(PROVIDERS[id].capabilities,cap=>language==='ru'?capabilityRu[cap]:cap).join(' · ')} · {language==='ru'?authRu[PROVIDERS[id].auth]:PROVIDERS[id].auth}</p><p className="text-sm">{id==='gemini'?t('Server configuration not verified','Серверная настройка не проверена'):accounts.some(a=>a.provider===id&&!a.expired)?t('Configured · not verified','Настроено · не проверено'):t('Not configured','Не настроено')}</p></article>)}</div>
 <div className="rounded-xl border border-slate-500/30 p-4 space-y-3"><h3 className="font-semibold">{t('Session account manager','Менеджер сессионных аккаунтов')}</h3><label className="block">{t('Provider','Провайдер')}<select aria-label="Connection provider" value={provider} onChange={e=>{if(input.current)input.current.value='';setProvider(e.currentTarget.value as ProviderId);}}><option value="elevenlabs">ElevenLabs</option><option value="edgetts">Microsoft Edge TTS</option></select></label><label className="block">{t('API key or access token','API-ключ или токен доступа')}<input ref={input} aria-label="Connection credential" type="password" autoComplete="off" spellCheck={false} className="w-full" /></label><button type="button" onClick={add}>{t('Add session account','Добавить сессионный аккаунт')}</button><p role="status">{notice}</p><p className="text-xs opacity-70">{t('Expires after one hour. No project permission is granted automatically.','Срок действия — один час. Разрешения проектам автоматически не выдаются.')}</p>
 {accounts.map((a,i)=><div key={a.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-500/30 py-2"><span>{names[a.provider]} · #{i+1} · {a.expired?t('Expired','Истёк'):t('Not verified','Не проверено')}</span><button type="button" aria-label={'Revoke account '+(i+1)} onClick={()=>{hub.revoke(a.id);setAccounts(hub.listAccounts());}}>{t('Revoke','Отозвать')}</button></div>)}
 <button type="button" onClick={()=>{hub.clear();setActivity([]);if(scope)hub.activate(scope);if(input.current)input.current.value='';setAccounts([]);setNotice('');}}>{t('Clear session','Очистить сессию')}</button></div><div className="rounded-xl border border-slate-500/30 p-4 space-y-3" aria-label="Project permissions"><h3>{t('Project permissions','Разрешения проекта')}</h3><p>{scope?projectName:t('No active project','Нет активного проекта')}</p><p>{t('Permissions apply to the current saved revision only.','Разрешения действуют только для текущей сохранённой ревизии.')}</p>{accounts.map((a,i)=><div key={a.id} className="flex flex-wrap gap-2 items-center"><span>{names[a.provider]} · #{i+1}</span><button type="button" aria-label={'Grant project account '+(i+1)} disabled={!scope||a.expired||hub.hasGrant(scope,a.id)} onClick={()=>{try{if(scope)hub.grant(scope,a.id);setAccounts(hub.listAccounts());}catch{setNotice(t('Permission rejected','Разрешение отклонено'));}}}>{t('Grant access','Разрешить доступ')}</button><button type="button" aria-label={'Deny project account '+(i+1)} disabled={!scope||!hub.hasGrant(scope,a.id)} onClick={()=>{if(scope)hub.deny(scope,a.id);setAccounts(hub.listAccounts());}}>{t('Revoke access','Отозвать доступ')}</button></div>)}</div><div className="rounded-xl border border-slate-500/30 p-4 space-y-3"><h3>{t('Connection diagnostics & usage','Диагностика и лимиты')}</h3><p>{t('Manual read-only checks; project permission required.','Ручные проверки без генерации; требуется разрешение проекта.')}</p>{accounts.map((a,i)=>{
 const allowed=!!scope&&hub.hasGrant(scope,a.id);
 const last=allowed?activity.find(x=>x.id===a.id&&x.scope===scopeId)?.result:undefined;
 const statuses={verified:t('Verified','Проверено'),unauthorized:t('Unauthorized','Нет доступа'),limited:t('Rate limited','Лимит запросов'),unavailable:t('Unavailable','Недоступно'),timeout:t('Timeout','Тайм-аут'),unsupported:t('Unsupported','Не поддерживается')};
 return <div key={a.id} className="border-t border-slate-500/30 py-2 space-y-1"><span>{names[a.provider]} · #{i+1}</span><button type="button" aria-label={'Test connection '+(i+1)} disabled={!allowed||pending!==null} onClick={()=>void check(a.id,a.provider)}>{pending===a.id?t('Checking…','Проверка…'):t('Test connection','Проверить подключение')}</button><p>{last?statuses[last.status]:t('Not verified','Не проверено')}</p>{last?.usage&&<p>{t('Used / limit','Использовано / лимит')}: {last.usage.used} / {last.usage.limit} · {t('Remaining','Остаток')}: {Math.max(0,last.usage.limit-last.usage.used)}</p>}{last?.voiceCount!==undefined&&<p>{t('Catalog voices','Голосов в каталоге')}: {last.voiceCount}</p>}</div>;
 })}<h4>{t('Request activity','Активность запросов')}</h4>{activity.filter(x=>x.scope===scopeId&&scope&&hub.hasGrant(scope,x.id)).map((x,i)=><p key={i}>{new Date(x.result.checkedAt).toLocaleTimeString()} · {x.result.elapsedMs} {t('ms','мс')} · {language==='ru'?statusRu[x.result.status]:x.result.status}</p>)}</div></section>;
}
