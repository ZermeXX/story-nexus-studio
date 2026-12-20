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
 const [kind,setKind]=useState<'music'|'motion'>('music');
 const lock=useRef(false);
 useEffect(()=>{
  let active=true;
  storage.histovivaRenderMedia(project.projectId,project.revision).then(v=>{if(active){setMedia(v.media);setToken(v.token)}}).catch(e=>{if(active)setMessage(String(e))});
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
     next={...media,motion:[...media.motion.filter(x=>x.meta.shot_id!==id),{meta:{...shared,shot_id:id,asset_id:shot.asset_id,image_sha256:shot.sha256,mode:'repeat-per-piece'},file,name:file.name}]};
    }
   }
   const saved=await storage.histovivaRenderMedia(project.projectId,project.revision,{media:validateRenderMedia(next),expected:token});
   setMedia(saved.media);setToken(saved.token);setMessage('Сохранено для этой версии проекта. Физический формат и контрольные суммы будут проверены рендерером.');
   setFile(null);setSource('');setRights('');
  }catch(e){setMessage(String(e))}
  finally{lock.current=false;setBusy(false)}
 }
 const field='w-full min-w-0 rounded border border-studio-border bg-studio-bg p-2';
 return <details data-histoviva-media className="rounded border border-studio-border bg-studio-bg p-3 min-w-0">
  <summary className="cursor-pointer font-semibold">Nexus Ambient · музыка и движущиеся планы</summary>
  <fieldset disabled={disabled||busy||token===null} className="grid gap-2 mt-2 min-w-0">
   <small>Файлы остаются в этом браузере для текущей версии проекта. Озвучка и ручные границы не изменяются.</small>
   <label>Материал<select aria-label="Материал" className={field} value={kind} onChange={e=>{setKind(e.target.value as typeof kind);setFile(null)}}><option value="music">Музыкальная подложка</option><option value="motion">Движущийся план</option></select></label>
   {kind==='music'?<>
    <label>Громкость музыки · {Math.round(gain*100)}%<input type="range" min="0.01" max="0.12" step="0.01" value={gain} onChange={e=>setGain(Number(e.target.value))}/></label>
    <label><input type="checkbox" checked={repeat} onChange={e=>setRepeat(e.target.checked)}/> Повторять музыку до конца фильма</label>
   </>:<>
    <label>Кадр<select aria-label="Кадр" className={field} value={id} onChange={e=>setId(e.target.value)}><option value="">Выберите кадр</option>{shots.filter(s=>s.asset_id&&s.sha256&&s.rights_status==='cleared'&&s.review_status==='reviewed').map(s=><option key={s.shot_id} value={s.shot_id}>{s.shot_id}</option>)}</select></label>
    <small>MP4 без звука, 10 с, 3840×2160, 30 fps, H.264 Rec.709. Первый кадр должен совпадать с привязанным PNG. Существующий рендерер повторяет клип по частям плана.</small>
   </>}
   <input aria-label="Локальный медиаматериал" key={kind+':'+token} type="file" accept={kind==='music'?'.wav,.mp3':'.mp4'} className={field} onChange={e=>setFile(e.target.files?.[0]??null)}/>
   <label>Источник и автор<input className={field} maxLength={2048} value={source} onChange={e=>setSource(e.target.value)}/></label>
   <label>Лицензия / разрешение коммерческого использования<textarea className={field} maxLength={2048} value={rights} onChange={e=>setRights(e.target.value)}/></label>
   <button type="button" disabled={!file||!source.trim()||!rights.trim()} onClick={()=>void save()}>Сохранить материал для 4K</button>
   {media.music&&<div className="break-all">Музыка: {media.music.name} · {Math.round(media.music.meta.gain*100)}% <button type="button" onClick={()=>void save({...media,music:undefined})}>Удалить музыку</button></div>}
   {media.motion.map(row=><div className="break-all" key={row.meta.shot_id}>{row.meta.shot_id}: {row.name} <button type="button" onClick={()=>void save({...media,motion:media.motion.filter(v=>v!==row)})}>Удалить план</button></div>)}
  </fieldset><small role="status">{busy?'Сохранение…':message}</small>
 </details>;
}
