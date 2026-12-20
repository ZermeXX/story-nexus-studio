import type {RenderReceipt} from '../utils/histovivaRenderMedia';
import {useEffect,useRef,useState} from 'react';
import type {ProjectSnapshot} from '../utils/workspaceProjectContext';
import type {ProjectStorage} from '../utils/projectStorage';
import {AssetStore} from '../components/art/assetStore';
import {createAssetMetadata,verifyAssetIntegrity} from '../components/art/assetMetadata';
import {inspectVisualAsset,type VisualAsset} from '../components/art/visualAssets';
import type {HistovivaShot} from '../utils/histovivaShots';
import {checkUhdPng} from '../utils/histovivaLongPreflight';
import {ThumbnailStudioView} from '../components/ThumbnailStudioView';

type Props={snapshot:ProjectSnapshot;storage:ProjectStorage;disabled:boolean;onChanged:()=>Promise<void>};
const box='rounded border border-studio-border bg-studio-bg p-3 min-w-0';
const field='w-full min-w-0 rounded border border-studio-border bg-studio-bg p-2';
export function HistovivaScriptPanel({snapshot,storage,disabled,onChanged}:Props){
 const [text,setText]=useState(snapshot.payload?.script??''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 return <details className={box}><summary className="cursor-pointer font-semibold">Nexus Script · сценарий V2</summary>
 <fieldset disabled={disabled||busy} className="grid gap-2 mt-2">
  <textarea aria-label="Сценарий V2" rows={10} className={field} value={text} onChange={e=>setText(e.target.value)}/>
  <small>Изменение сценария требует повторной привязки озвучки. Старый мастер не считается текущим.</small>
  <button type="button" disabled={!text.trim()||text===snapshot.payload?.script} onClick={async()=>{
   if(!snapshot.payload||busy)return;setBusy(true);
   try{await storage.saveProject(snapshot.project,snapshot.project.revision,{...snapshot.payload,script:text});await onChanged()}
   catch(e){setMessage(String(e))}finally{setBusy(false)}
  }}>Сохранить сценарий V2</button>
 </fieldset><small role="status">{message}</small></details>
}
export function HistovivaArtPanel({snapshot,storage,disabled,onChanged}:Props){
 const {project,payload}=snapshot,scenes=payload?.production?.narrative_scenes??[];
 const [items,setItems]=useState<VisualAsset[]>([]),[file,setFile]=useState<File|null>(null),[asset,setAsset]=useState('');
 const [scene,setScene]=useState(scenes[0]?.scene_id??''),[shot,setShot]=useState(''),[title,setTitle]=useState('');
 const [source,setSource]=useState(''),[author,setAuthor]=useState(''),[license,setLicense]=useState(''),[review,setReview]=useState(false);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const lock=useRef(false);
 async function run(fn:()=>Promise<void>){
  if(lock.current||disabled)return;lock.current=true;setBusy(true);setMessage('');
  try{const s=await storage.getSnapshot('histoviva',project.projectId);if(!s||s.project.revision!==project.revision||s.project.archived)throw Error('Проект изменился.');await fn()}
  catch(e){setMessage(String(e))}finally{lock.current=false;setBusy(false)}
 }
 async function list(){
  const db=await AssetStore.open();try{setItems(await db.list(project))}finally{db.close()}
 }
 async function add(){
  if(!file||!license.trim()||!source.trim()||!author.trim())throw Error('Выберите PNG и заполните сведения об источнике.');
  await checkUhdPng(file);
  const provenance={sourceType:'reference' as const,sourceUrl:source.trim(),author:author.trim(),license:license.trim(),comment:'Imported for V2',reconstruction:false};
  const a:VisualAsset={id:crypto.randomUUID(),file,category:'image',...await inspectVisualAsset(file),metadata:{...await createAssetMetadata(file),provenance,provenanceRevision:1}};
  const db=await AssetStore.open();try{await db.add(project,a);setItems(await db.list(project));setAsset(a.id);setMessage('PNG сохранён в каталоге Nexus Art. Теперь привяжите кадр.')}finally{db.close()}
 }
 async function bind(){
  const db=await AssetStore.open();try{
   const a=(await db.list(project)).find(v=>v.id===asset),m=a?.metadata,p=m?.provenance;
   if(!a||!m||!p?.sourceUrl||!p.author||!p.license||!review)throw Error('Проверьте права и изображение.');
   await verifyAssetIntegrity(a);await checkUhdPng(a.file);
   const previous=scenes.find(s=>s.scene_id===scene)?.shots?.find(x=>x.shot_id===shot);
   if(shot&&!previous)throw Error('Кадр изменился.');
   const next:HistovivaShot={shot_id:previous?.shot_id??crypto.randomUUID(),image_prompt:previous?.image_prompt??title,motion_prompt:previous?.motion_prompt??'',timing_status:'unresolved',asset_id:a.id,asset_project_id:project.projectId,sha256:m.sha256,provenance_revision:m.provenanceRevision??0,sources:[p.sourceUrl],rights_status:'cleared',rights_evidence:p.author+' · '+p.license,review_status:'reviewed',review_evidence:'Подтверждение владельцем проекта в Nexus Art'};
   const existing=scenes.find(s=>s.scene_id===scene);
   if(!existing&&!title.trim())throw Error('Укажите название новой сцены.');
   const updated=existing?scenes.map(s=>s.scene_id===scene?{...s,shots:previous?s.shots!.map(x=>x.shot_id===shot?next:x):[...(s.shots??[]),next]}:s):
    [...scenes,{scene_id:crypto.randomUUID(),scene_index:scenes.length,title:title.trim(),file_name:'',text_overlay:'',duration:1,start_time:0,transition:{type:'cut' as const,duration_sec:0},shots:[next]}];
   await storage.saveHistovivaScenes(project.projectId,project.revision,updated);await onChanged();
  }finally{db.close()}
 }
 return <details className={box}><summary className="cursor-pointer font-semibold">Nexus Art · каталог и планы V2</summary>
 <fieldset disabled={disabled||busy} className="grid gap-2 mt-2 min-w-0">
  <button type="button" onClick={()=>void run(list)}>Открыть каталог проекта</button>
  <label>UHD PNG<input type="file" accept=".png" className={field} onChange={e=>setFile(e.target.files?.[0]??null)}/></label>
  <input className={field} aria-label="URL источника PNG" placeholder="URL источника" value={source} onChange={e=>setSource(e.target.value)} maxLength={2048}/>
  <input className={field} aria-label="Автор PNG" placeholder="Автор" value={author} onChange={e=>setAuthor(e.target.value)} maxLength={2048}/>
  <input className={field} aria-label="Лицензия PNG" placeholder="Лицензия" value={license} onChange={e=>setLicense(e.target.value)} maxLength={2048}/>
  <button type="button" disabled={!file} onClick={()=>void run(add)}>Импортировать в Nexus Art</button>
  <label>Изображение<select className={field} value={asset} onChange={e=>{setAsset(e.target.value);setReview(false)}}><option value="">Выберите PNG</option>{items.filter(a=>a.file.type==='image/png').map(a=><option key={a.id} value={a.id}>{a.file.name}</option>)}</select></label>
  <label>Сцена<select className={field} value={scene} onChange={e=>{setScene(e.target.value);setShot('')}}><option value="">Новая сцена</option>{scenes.map(s=><option key={s.scene_id} value={s.scene_id}>{s.title||s.scene_id}</option>)}</select></label>
  {scene&&<label>План<select className={field} value={shot} onChange={e=>setShot(e.target.value)}><option value="">Добавить план</option>{scenes.find(s=>s.scene_id===scene)?.shots?.map(s=><option key={s.shot_id} value={s.shot_id}>{s.image_prompt||s.shot_id}</option>)}</select></label>}
  <label>Название нового плана / сцены<input className={field} value={title} onChange={e=>setTitle(e.target.value)} maxLength={256}/></label>
  <label><input type="checkbox" checked={review} onChange={e=>setReview(e.target.checked)}/> Я проверил изображение и разрешение на коммерческое использование</label>
  <button type="button" disabled={!asset||!review} onClick={()=>void run(bind)}>Привязать PNG к плану проекта</button>
  <small>{scenes.length} сцен · {scenes.flatMap(s=>s.shots??[]).length} планов. Время устанавливается в Montage по мастер-WAV.</small>
 </fieldset><small role="status">{busy?'Обработка…':message}</small></details>
}
export function HistovivaReleasePanel({snapshot,storage,disabled}:Omit<Props,'onChanged'>){
 const {project,payload}=snapshot;
 const [draft,setDraft]=useState({token:'',title:'',description:'',tags:'',cover_sha256:undefined as string|undefined});
 const [cover,setCover]=useState<Blob>(),[title,setTitle]=useState(payload?.thumbnailTitle??''),[badge,setBadge]=useState(payload?.thumbnailBadge??'');
 const [receipt,setReceipt]=useState<RenderReceipt|null>(null);
 const [show,setShow]=useState(false),[loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 useEffect(()=>{let live=true;storage.histovivaRelease(project.projectId,project.revision).then(v=>{if(live){setDraft({...v,cover_sha256:v.cover_sha256});setLoaded(true)}}).catch(e=>{if(live)setMessage(String(e))});return()=>{live=false}},[storage,project.projectId,project.revision]);
 async function save(){
  if(busy||disabled||!loaded)return;setBusy(true);
  try{
   if(cover){const bmp=await createImageBitmap(cover);try{if(bmp.width!==1280||bmp.height!==720)throw Error('Требуется PNG 1280×720.')}finally{bmp.close()}}
   const v=await storage.histovivaRelease(project.projectId,project.revision,{title:draft.title,description:draft.description,tags:draft.tags,cover,expected:draft.token});
   setDraft({...v,cover_sha256:v.cover_sha256});setCover(undefined);setMessage('Обложка и метаданные сохранены для этой версии. Публикация не выполнялась.');
  }catch(e){setMessage(String(e))}finally{setBusy(false)}
 }
 return <details className={box}><summary className="cursor-pointer font-semibold">Nexus Cover · Nexus Growth</summary>
 <fieldset disabled={disabled||busy||!loaded} className="grid gap-2 mt-2 min-w-0">
  <button type="button" onClick={async()=>{try{setReceipt(await storage.histovivaExportReceipt(project.projectId,project.revision));setMessage('Проверены сохранённые сведения о последнем экспорте.')}catch(e){setMessage(String(e))}}}>Найти последний MP4 проекта</button>
  {receipt&&<div className="break-all"><a href={receipt.download} download>Скачать MP4</a> · {receipt.frames} кадров · {receipt.technical?'технический профиль пройден':'технический профиль не пройден'}<br/><small>SHA-256 {receipt.sha256}. Это ранее созданный черновик. После изменения меток требуется новый экспорт.</small></div>}
  <button type="button" onClick={()=>setShow(!show)}>{show?'Закрыть редактор обложки':'Открыть Nexus Cover'}</button>
  {show&&<ThumbnailStudioView isolatedEditing thumbTitle={title} onThumbTitleChange={setTitle} thumbBadge={badge} onThumbBadgeChange={setBadge} scriptContext={payload?.script??''}
    onProjectReleaseThumbnail={blob=>{setCover(blob);setMessage('Обложка подготовлена. Сохраните пакет.')}} onNotify={setMessage}/>}
  <label>Готовая PNG 1280×720<input type="file" accept=".png" className={field} onChange={e=>setCover(e.target.files?.[0])}/></label>
  <small>{cover?'Новая обложка выбрана':draft.cover_sha256?'Обложка сохранена · '+draft.cover_sha256.slice(0,12):'Обложка не прикреплена к этой версии'}</small>
  <label>Название видео<input className={field} maxLength={100} value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
  <label>Описание<textarea className={field} rows={5} maxLength={5000} value={draft.description} onChange={e=>setDraft({...draft,description:e.target.value})}/></label>
  <label>Теги<input className={field} maxLength={500} value={draft.tags} onChange={e=>setDraft({...draft,tags:e.target.value})}/></label>
  <button type="button" onClick={()=>void save()}>Сохранить закрытый черновик выпуска</button>
 </fieldset><small role="status">{message}</small></details>
}
