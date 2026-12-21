import {checkPreparedStillBindings} from './histovivaPreparedStills';
import {mediaDigest,validateRenderMedia,validRenderReceipt} from './histovivaRenderMedia';
import {AssetStore} from '../components/art/assetStore';
import {ProjectStorage,openProjectDatabase} from './projectStorage';
import type {sceneRequest} from './histovivaSceneHandoff';

export async function renderUhd(request:ReturnType<typeof sceneRequest>,wav:File,check:()=>Promise<void>){
 const db=new ProjectStorage(await openProjectDatabase());
 let store:AssetStore|undefined;
 try{
  const s=await db.getSnapshot('histoviva',request.project_id);
  if(!s||s.project.archived||s.project.revision!==request.revision||s.payload?.schemaVersion!==2)
   throw Error('Проект изменился.');
  // Send the bound WAV separately. Do not serialize unrelated project media.
  const content={project:s.project,payload:s.payload,assets:[]};
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(content)));
  const sha256=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
  const project={format:'story-nexus-project',version:1,content,sha256};
  store=await AssetStore.open();
  const {catalog:art,files:artFiles}=await store.exportRenderCatalog(s.project);
  const selection=await db.histovivaRenderMedia(request.project_id,request.revision);
  const media=validateRenderMedia(selection.media);
  const shots=s.payload.production?.narrative_scenes?.flatMap(x=>x.shots??[])??[];
  for(const row of media.motion){
   const shot=shots.find(x=>x.shot_id===row.meta.shot_id);
   if(!shot||shot.asset_id!==row.meta.asset_id||shot.sha256!==row.meta.image_sha256||await mediaDigest(row.file)!==row.meta.sha256)throw Error('Движущийся план устарел.');
  }
  if(media.music&&await mediaDigest(media.music.file)!==media.music.meta.sha256)throw Error('Музыкальный файл изменился.');
  const stills=media.stills??[];
  checkPreparedStillBindings(stills.map(r=>r.meta),art.content.assets,shots);
  for(const row of stills)if(await mediaDigest(row.file)!==row.meta.sha256)throw Error('UHD PNG изменился.');
  const complete={...request,...(media.brand?{brand:media.brand}:{}),...(stills.length?{prepared_stills:stills.map(r=>r.meta)}:{}),...(media.motion.length?{motion_sources:media.motion.map(x=>x.meta)}:{}),...(media.music?{music_source:media.music.meta}:{})};
  const parts=[project,complete,art].map(obj=>new Blob([JSON.stringify(obj)]));
  parts.push(wav,...media.motion.map(x=>x.file),...(media.music?[media.music.file]:[]),...stills.map(r=>r.file),...artFiles);
  await check();
  if((await db.histovivaRenderMedia(request.project_id,request.revision)).token!==selection.token)throw Error('Медиаданные изменились.');
  const r=await fetch('/local/histoviva/uhd',{method:'POST',mode:'same-origin',redirect:'error',credentials:'omit',
   headers:{'X-Nexus-Sizes':parts.map(p=>p.size).join(',')},body:new Blob(parts,{type:'application/octet-stream'})});
  if(r.status===409)throw Error('4K-экспорт уже выполняется.');
  if((!r.ok&&r.status!==507)||!r.headers.get('content-type')?.includes('application/json'))
   throw Error('Экспорт не подтверждён. Проверьте NEXUS_UHD_RENDERER, FFmpeg, каталог Art и свободное место.');
  const result=await r.json();
  if(result.error==='disk'){
   const gb=(n:number)=>(n/1e9).toFixed(2)+' ГБ';
   const detail=Number.isSafeInteger(result.requiredBytes)&&Number.isSafeInteger(result.availableBytes)
    ?' '+(result.scope==='work'?'Рабочий диск':'Диск экспорта')+': нужно '+gb(result.requiredBytes)+', доступно '+gb(result.availableBytes)+'.':'';
   throw Error('Недостаточно свободного места для 4K.'+detail);
  }
  if(typeof result.path!=='string'||typeof result.technical!=='boolean'||typeof result.download!=='string'||!/^\/local\/histoviva\/uhd\/[a-f0-9-]{36}$/.test(result.download))throw Error('Нет отчёта экспорта.');
  const receipt=validRenderReceipt({download:result.download,sha256:result.sha256,bytes:result.bytes,frames:result.frames,technical:result.technical,mediaToken:selection.token,wavSha:request.wav_sha256});
  try{await check();await db.histovivaExportReceipt(request.project_id,request.revision,receipt)}
  catch{return {message:'MP4 создан, но текущие границы или материалы изменились. Скачайте файл как прежний черновик.',download:receipt.download}}
  return {message:'Версия '+request.revision+'. Черновой MP4 проверен. '+(result.technical?'Технический профиль пройден. ':'Технический профиль НЕ пройден. ')+'Файл на компьютере студии — '+result.path,download:result.download as string};
 }finally{store?.close();db.close()}
}
