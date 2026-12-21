import {brandFrames,brandBadgeEvents} from './histovivaBrand';
import {AssetStore} from '../components/art/assetStore';
import {ProjectStorage,openProjectDatabase} from './projectStorage';
import {checkPreparedStillBindings} from './histovivaPreparedStills';
import {mediaDigest} from './histovivaRenderMedia';
import {inspectHeader} from '../components/art/assetHeader';
import type {ProjectRecord} from '../design-system/projectRegistry';
import {draftWords} from './histovivaAnchorDraft';
import {checkHistovivaMasterBinding,type HistovivaMasterBinding} from './histovivaMasterBinding';
import type {sceneRequest} from './histovivaSceneHandoff';
import {inspectHistovivaShotAssets} from './histovivaShotAssets';
import type {HistovivaShot} from './histovivaShots';
import {LONG_WAV_INSPECTION_LIMIT} from './histovivaVoiceInput';

type Request=ReturnType<typeof sceneRequest>;
export function checkLongBoundaries(b:HistovivaMasterBinding,shots:HistovivaShot[],r:Request){
 const m=b.master_audio;
 if(r.mode!=='manual-long-4k-draft'||r.project_id!==b.project_id||r.revision!==b.revision||
    r.wav_sha256!==m.sha256||r.script_sha256!==b.script_sha256||r.spoken_sha256!==b.spoken_sha256||
    r.production_ready!==false||r.audio_text_verified!==false||r.alignment_status!=='unresolved')
  throw Error('Границы не соответствуют текущей привязке.');
 if(m.sample_rate!==48000||m.channels!==1||![16,24].includes(m.bits_per_sample)||m.file_bytes>LONG_WAV_INSPECTION_LIMIT||
    m.sample_count%1600||m.sample_count<960*48000||m.sample_count>1200*48000)
  throw Error('Для длинного 4K нужен PCM16/24, 48 кГц, моно, 16–20 минут.');
 if(shots.length<2||shots.length>1000||new Set(shots.map(s=>s.shot_id)).size!==shots.length||
    !Array.isArray(r.boundaries)||r.boundaries.length!==shots.length)throw Error('Изменился список кадров.');
 const order=new Map(draftWords(b.spoken_text).map((w,i)=>[w.id,i]));
 let last=-1,word=-1;
 for(const [i,s] of shots.entries()){
  const cut=r.boundaries[i],index=cut&&order.get(cut.wordId);
  if(!cut||cut.shotId!==s.shot_id||cut.edge!=='start'||index===undefined||index<=word||
    !Number.isSafeInteger(cut.sample)||cut.sample%1600||cut.sample<=last||cut.sample>=m.sample_count||(i===0&&cut.sample!==0))
   throw Error('Проверьте границу кадра '+s.shot_id+'.');
  if(!s.asset_id||s.asset_project_id!==b.project_id||!s.sha256)throw Error('Нет привязки Nexus Art для '+s.shot_id+'.');
  if(s.rights_status!=='cleared'||s.review_status!=='reviewed'||!s.sources.length||!s.rights_evidence.trim()||!s.review_evidence.trim())
   throw Error('Для '+s.shot_id+' нужны сведения о правах и проверке изображения.');
  last=cut.sample;word=index;
 }
 return m.sample_count/1600;
}

export async function checkUhdPng(file:File){
 if(file.type!=='image/png')throw Error('Требуется PNG.');
 const [w,h]=inspectHeader(new Uint8Array(await file.slice(0,33).arrayBuffer()),file.type);
 if(w<3840||h<2160)throw Error('Размер '+w+'×'+h+'. Требуется от 3840×2160.');
 const image=await createImageBitmap(file);
 try{if(image.width!==w||image.height!==h)throw Error('Размер PNG не совпадает с заголовком.');}
 finally{image.close();}
}

// Point-in-time check only. Disk render independently verifies its own input copies.
export async function preflightLongScenes(project:ProjectRecord,b:HistovivaMasterBinding,wav:File,request:Request){
 if(await checkHistovivaMasterBinding(b,project.projectId,project.revision,b.source_text,b.spoken_text,b.normalization_map,wav)!=='current')
  throw Error('Мастер WAV или сценарий изменился. Повторите привязку.');
 const first=await inspectHistovivaShotAssets(project);
 if(first.scenes.some(s=>!s.shots?.length))throw Error('В проекте есть сцена без кадров.');
 const shots=first.scenes.flatMap(s=>s.shots??[]);
 const frames=checkLongBoundaries(b,shots,request);
 const storage=new ProjectStorage(await openProjectDatabase()),art=await AssetStore.open();
 const seen=new Set<string>();
 try{
 const selection=await storage.histovivaRenderMedia(project.projectId,project.revision);
 const prepared=selection.media.stills??[];
 checkPreparedStillBindings(prepared.map(r=>r.meta),await art.list(project),shots);
 for(const [i,shot] of shots.entries()){
  const file=first.files.get(shot.shot_id),status=first.checks[i]?.status;
  if(!file||status!=='matched'){
   const reason=status==='missing'?'изображение отсутствует':status==='stale'?'изменилось изображение или его описание':'не удалось подтвердить целостность изображения';
   throw Error(shot.shot_id+': '+reason+' в Nexus Art.');
  }
  if(seen.has(shot.asset_id!))continue;
  try{const still=prepared.find(r=>r.meta.asset_id===shot.asset_id);
   if(still){if(await mediaDigest(still.file)!==still.meta.sha256)throw Error('UHD SHA-256 mismatch');await checkUhdPng(new File([still.file],still.name,{type:'image/png'}))}
   else await checkUhdPng(file)}catch(e){throw Error(shot.shot_id+': проверьте PNG. '+String(e))}
  seen.add(shot.asset_id!);
 }
 const after=await inspectHistovivaShotAssets(project);
 if(JSON.stringify(after.scenes)!==JSON.stringify(first.scenes)||after.checks.some(c=>c.status!=='matched'))
  throw Error('Данные Nexus Art изменились в процессе проверки.');
 if((await storage.histovivaRenderMedia(project.projectId,project.revision)).token!==selection.token)throw Error('UHD материалы изменились.');
 const brand=selection.media.brand;
 const ranges=request.boundaries.map((b,i)=>({shot_id:b.shotId,start_frame:b.sample/1600,end_frame:request.boundaries[i+1]?.sample/1600||frames}));
 if(brand?.intro&&!ranges.some(r=>r.start_frame===brand.introAfterFrame))throw Error('Вступление должно стоять на существующей границе плана.');
 brandBadgeEvents(brand,first.scenes,ranges);
 return {frames:brandFrames(frames,brand),images:seen.size,production_ready:false};
 }finally{art.close();storage.close()}
}
