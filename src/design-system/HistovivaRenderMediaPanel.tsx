import {HistovivaBlompPanel} from './HistovivaBlompPanel';
import {MOTION_COUNT,MOTION_BYTES} from '../utils/histovivaMediaBudget';
import {HISTOVIVA_PRODUCTION_PROFILE} from '../utils/histovivaProductionProfile';
import {editorBrand,v8Style,badgeFontPixels,type BrandSettings,BadgeStyle} from '../utils/histovivaBrand';
import {useEffect,useRef,useState} from 'react';
import type {ProjectSnapshot} from '../utils/workspaceProjectContext';
import type {ProjectStorage} from '../utils/projectStorage';
import {emptyRenderMedia,mediaDigest,MiB,validateRenderMedia,type RenderMedia} from '../utils/histovivaRenderMedia';

export function HistovivaRenderMediaPanel({snapshot,storage,disabled}:{snapshot:ProjectSnapshot;storage:ProjectStorage;disabled:boolean}){
 const {project,payload}=snapshot;
 const shots=payload?.production?.narrative_scenes?.flatMap(s=>s.shots??[])??[];
 const [media,setMedia]=useState(emptyRenderMedia),[token,setToken]=useState<string|null>(null);
 const [file,setFile]=useState<File|null>(null),[id,setId]=useState(''),[source,setSource]=useState(''),[rights,setRights]=useState('');
 const [gain,setGain]=useState(0.08),[repeat,setRepeat]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [brand,setBrand]=useState(()=>editorBrand()),[brandStatus,setBrandStatus]=useState<Record<string,boolean>>({});
 const [kind,setKind]=useState<'music'|'motion'>('music');
 const [motionSeconds,setMotionSeconds]=useState<4|6|8>(HISTOVIVA_PRODUCTION_PROFILE.video.defaultGenerationSeconds);
 const lock=useRef(false);
 useEffect(()=>{
  let active=true;
  if(location.origin==='http://127.0.0.1:3000')fetch('/local/histoviva/brand-status',{mode:'same-origin',credentials:'omit',redirect:'error'}).then(r=>r.ok?r.json():{}).then(v=>{if(active)setBrandStatus(v)}).catch(()=>{});
  storage.histovivaRenderMedia(project.projectId,project.revision).then(v=>{if(active){setMedia(v.media);setToken(v.token);setBrand(editorBrand(v.media.brand))}}).catch(e=>{if(active)setMessage(String(e))});
  return()=>{active=false};
 },[project.projectId,project.revision,storage]);
 async function save(next?:RenderMedia){
  if(disabled||token===null||lock.current)return;
  lock.current=true;setBusy(true);setMessage('');
  try{
   if(!next){
    if(!file||file.size>64*MiB||!source.trim()||!rights.trim())throw Error('Выберите файл и укажите источник и коммерческие права (до 64 МиБ).');
    const shared={sha256:await mediaDigest(file),bytes:file.size,source:source.trim(),rights_evidence:rights.trim()};
    if(kind==='music'){
     const format=file.name.toLowerCase().endsWith('.wav')?'wav':file.name.toLowerCase().endsWith('.mp3')?'mp3':null;
     if(!format)throw Error('Требуется WAV или MP3.');
     next={...media,music:{meta:{...shared,format,gain,repeat},file,name:file.name}};
    }else{
     const shot=shots.find(s=>s.shot_id===id);
     if(!shot?.asset_id||!shot.sha256||shot.rights_status!=='cleared'||shot.review_status!=='reviewed'||!file.name.toLowerCase().endsWith('.mp4'))throw Error('Требуется проверенный кадр Nexus Art и MP4.');
     const existing=media.motion.filter(x=>x.meta.shot_id===id);
     if(existing.some(x=>x.meta.mode!=='sequence'))throw Error('Сначала удалите прежнюю 10-секундную привязку для этого плана.');
     next={...media,motion:[...media.motion,{meta:{...shared,shot_id:id,asset_id:shot.asset_id,image_sha256:shot.sha256,mode:'sequence',fragment_index:existing.length,duration_seconds:motionSeconds},file,name:file.name}]};
    }
   }
   const saved=await storage.histovivaRenderMedia(project.projectId,project.revision,{media:validateRenderMedia(next),expected:token});
   setMedia(saved.media);setToken(saved.token);setMessage('Сохранено для этой версии проекта. Физический формат и контрольные суммы будут проверены рендерером.');
   setFile(null);setSource('');setRights('');
  }catch(e){setMessage(String(e))}
  finally{lock.current=false;setBusy(false)}
 }
 const setStyle=(patch:Partial<BadgeStyle>)=>setBrand(prev=>({...prev,badgeVersion:8,badgeStyle:{...prev.badgeStyle,...patch}}));
 const rgba=(hex:string,a:number)=>'rgba('+[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)).join(',')+','+a+')';
 const style=brand.badgeStyle,pixels=badgeFontPixels(style);
 const field='w-full min-w-0 rounded border border-studio-border bg-studio-bg p-2';
 return <><HistovivaBlompPanel snapshot={snapshot} savedBrand={media.brand} disabled={disabled||busy||token===null}/><details data-histoviva-media className="rounded border border-studio-border bg-studio-bg p-3 min-w-0">
  <summary className="cursor-pointer font-semibold">Nexus Montage · фирменное оформление и локальные медиаматериалы</summary>
  <fieldset disabled={disabled||busy||token===null} className="grid gap-2 mt-2 min-w-0">
  <small>HCQS-1.0 · исходники {HISTOVIVA_PRODUCTION_PROFILE.video.allowedGenerationSeconds.join(' / ')} с; основной {HISTOVIVA_PRODUCTION_PROFILE.video.defaultGenerationSeconds} с. {HISTOVIVA_PRODUCTION_PROFILE.video.rules.filter(rule=>(["VID-03","VID-04","VID-05"] as readonly string[]).includes(rule.id)).map(rule=>rule.requirement).join(' ')}</small>
  <small>Добавляйте клипы в порядке монтажа. Финальный фрагмент подрезается на границе исходного плана; недостаток или лишние фрагменты блокируют экспорт. Прежние 10-секундные привязки сохранены.</small>
   <fieldset className="grid gap-2 rounded border border-studio-border p-2 min-w-0"><legend>Histoviva · фирменное оформление</legend>
   <label><input type="checkbox" checked={brand.logo} disabled={!brandStatus[brand.logoVariant]&&!brand.logo} onChange={e=>setBrand({...brand,logo:e.target.checked})}/> Золотой логотип</label>
   <label>Вариант<select className={field} value={brand.logoVariant} onChange={e=>{const logoVariant=e.target.value as BrandSettings['logoVariant'];setBrand({...brand,logoVariant,logo:brand.logo&&!!brandStatus[logoVariant]})}}><option value="primary">Основной · чёрно-золотой</option><option value="reserve">Резервный · сине-золотой</option></select></label>
   <label><input type="checkbox" checked={brand.outro} disabled={!brandStatus.outro&&!brand.outro} onChange={e=>setBrand({...brand,outro:e.target.checked})}/> Конечная заставка · 20 с (со своим звуком)</label>
   <small>Заставка добавляется после диктора; общий хронометраж не более 20 мин. Файлы проверяются локально по SHA-256.</small>
   <label><input type="checkbox" checked={brand.intro} disabled={!brandStatus.intro&&!brand.intro} onChange={e=>setBrand({...brand,intro:e.target.checked,introAfterFrame:brand.introAfterFrame??0})}/> Echoes of Time · 6 с</label>
   {brand.intro&&<label>Кадр после крючка (существующая граница плана, 30 FPS)<input className={field} type="number" min="1" step="1" value={brand.introAfterFrame??0} onChange={e=>setBrand({...brand,introAfterFrame:Number(e.target.value)})}/></label>}
   <label><input type="checkbox" checked={brand.subscribe} disabled={!brandStatus.subscribe&&!brand.subscribe} onChange={e=>setBrand({...brand,subscribe:e.target.checked,subscribeAtFrame:brand.subscribeAtFrame??0})}/> Golden Subscribe · 5 с</label>
   {brand.subscribe&&<label>Кадр начала подписки (30 FPS, по дикторской шкале)<input className={field} type="number" min="0" step="1" value={brand.subscribeAtFrame??0} onChange={e=>setBrand({...brand,subscribeAtFrame:Number(e.target.value)})}/></label>}
   <label><input type="checkbox" checked={brand.badges} disabled={(!brandStatus.badgeFont||!brandStatus.primary)&&!brand.badges} onChange={e=>setBrand(prev=>({...prev,badges:e.target.checked,badgeVersion:8}))}/> Фирменные плашки V8</label>
   <details open className="min-w-0"><summary className="cursor-pointer">Общий профиль плашек V8</summary>
   <p>Один профиль для всех подписей сцен. Шрифт Raleway Bold (утверждённый оригинал).</p>
   <div data-v8-style-preview className="grid gap-2 rounded border border-studio-border bg-studio-bg p-2" aria-label="Схематичный предпросмотр общего профиля">
    {['HISTOVIVA · DATE','HISTOVIVA · LOCATION'].map(label=><div key={label} className="flex min-w-0 items-stretch rounded overflow-hidden" style={{border:'1px solid '+rgba(style.accent,style.accentOpacity)}}>
      <span aria-hidden className="w-[12%] shrink-0" style={{background:rgba(style.fill,style.opacity)}}/>
      <span className="flex-1 min-w-0 truncate px-2 py-2 font-bold" style={{backgroundColor:rgba(style.background,style.backgroundOpacity),color:rgba(style.text,style.textOpacity),fontSize:(14*(style.fontScale??1))+'px'}}>{label}</span>
    </div>)}
    <small>Схема цветов и прозрачности; в физическом рендере применяется оригинальный Raleway Bold.</small>
   </div>
   <label className="grid gap-1 min-w-0">Размер текста · {Math.round((style.fontScale??1)*100)}% ({pixels.title}/{pixels.subtitle} px в 4K)
    <input aria-label="Badge font scale" className="w-full" type="range" min=".7" max="1.1" step=".05" value={style.fontScale??1} onChange={e=>setStyle({fontScale:Number(e.target.value)})}/>
   </label>
   <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
   {(['text','fill','accent','background'] as const).map((k,i)=><label key={k} className="grid gap-1 min-w-0">{['Текст','Заливка','Акцент','Фон'][i]}<input className="w-full h-9 cursor-pointer" aria-label={'Badge '+k} type="color" value={brand.badgeStyle[k]} onChange={e=>setStyle({[k]:e.target.value})}/></label>)}
   </div>
   <div className="mt-3 grid gap-3 sm:grid-cols-2">
   {(['textOpacity','opacity','accentOpacity','backgroundOpacity'] as const).map((k,i)=><label key={k} className="grid gap-1 min-w-0">{['Непрозрачность текста','Непрозрачность заливки','Непрозрачность акцента','Непрозрачность фона'][i]} · {Math.round(brand.badgeStyle[k]*100)}%<input className="w-full" aria-label={'Badge '+k} type="range" min="0" max="1" step=".01" value={brand.badgeStyle[k]} onChange={e=>setStyle({[k]:Number(e.target.value)})}/></label>)}
   <label className="grid gap-1 min-w-0">Длительность · {brand.badgeStyle.duration} с<input className="w-full" type="range" min="3" max="6" step=".1" value={brand.badgeStyle.duration} onChange={e=>setStyle({duration:Number(e.target.value)})}/></label>
   </div>
   <button type="button" onClick={()=>setBrand(prev=>({...prev,badgeVersion:8,badgeStyle:v8Style()}))}>Восстановить утверждённый профиль V8</button>
   </details>
   {(!brandStatus.primary||!brandStatus.reserve||!brandStatus.outro)&&<small>Не все оригиналы найдены в локальном каталоге NEXUS_HISTOVIVA_BRAND_DIR.</small>}
   <button type="button" onClick={()=>void save({...media,brand})}>Сохранить оформление проекта</button>
   </fieldset>
   <small>Файлы остаются в этом браузере для текущей версии проекта. Озвучка и ручные границы не изменяются.</small>
   <label>Материал<select aria-label="Материал" className={field} value={kind} onChange={e=>{setKind(e.target.value as typeof kind);setFile(null)}}><option value="music">Музыкальная подложка</option><option value="motion">Движущийся план</option></select></label>
   {kind==='music'?<>
    <label>Громкость музыки · {Math.round(gain*100)}%<input type="range" min="0.01" max="0.12" step="0.01" value={gain} onChange={e=>setGain(Number(e.target.value))}/></label>
    <label><input type="checkbox" checked={repeat} onChange={e=>setRepeat(e.target.checked)}/> Повторять музыку до конца фильма</label>
   </>:<>
    <label>Кадр<select aria-label="Кадр" className={field} value={id} onChange={e=>setId(e.target.value)}><option value="">Выберите кадр</option>{shots.filter(s=>s.asset_id&&s.sha256&&s.rights_status==='cleared'&&s.review_status==='reviewed').map(s=><option key={s.shot_id} value={s.shot_id}>{s.shot_id}</option>)}</select></label>
    <label>Длительность исходника<select className={field} value={motionSeconds} onChange={e=>setMotionSeconds(Number(e.target.value) as 4|6|8)}>{HISTOVIVA_PRODUCTION_PROFILE.video.allowedGenerationSeconds.map(v=><option key={v} value={v}>{v} с</option>)}</select></label>
    <small>MP4 без звука, 3840×2160, 30 FPS, H.264 Rec.709. Каждый первый кадр должен совпадать с привязанным PNG. Последовательность без повторения; подрезка последнего фрагмента.</small>
   </>}
   <input aria-label="Локальный медиаматериал" key={kind+':'+token} type="file" accept={kind==='music'?'.wav,.mp3':'.mp4'} className={field} onChange={e=>setFile(e.target.files?.[0]??null)}/>
   <label>Источник и автор<input className={field} maxLength={2048} value={source} onChange={e=>setSource(e.target.value)}/></label>
   <label>Лицензия / разрешение коммерческого использования<textarea className={field} maxLength={2048} value={rights} onChange={e=>setRights(e.target.value)}/></label>
   <button type="button" disabled={!file||!source.trim()||!rights.trim()} onClick={()=>void save()}>Сохранить материал для 4K</button>
   {media.music&&<div className="break-all">Музыка: {media.music.name} · {Math.round(media.music.meta.gain*100)}% <button type="button" onClick={()=>void save({...media,music:undefined})}>Удалить музыку</button></div>}
   <small>Клипы: {media.motion.length}/{MOTION_COUNT} · {(media.motion.reduce((n,r)=>n+r.meta.bytes,0)/MiB).toFixed(1)} / {MOTION_BYTES/MiB} МиБ. Доступность места проверяется при экспорте.</small>
   {media.motion.map(row=><div className="break-all" key={row.meta.shot_id+':'+(row.meta.mode==='sequence'?row.meta.fragment_index:'legacy')}>{row.meta.shot_id}: {row.name} {row.meta.mode==='sequence'?' · фрагмент '+(row.meta.fragment_index+1)+' · '+row.meta.duration_seconds+' с':' · прежний режим'} <button type="button" disabled={media.motion.filter(v=>v.meta.shot_id===row.meta.shot_id).at(-1)!==row} onClick={()=>void save({...media,motion:media.motion.filter(v=>v!==row)})}>Удалить последний фрагмент</button></div>)}
  </fieldset><small role="status">{busy?'Сохранение…':message}</small>
 </details></>;
}
