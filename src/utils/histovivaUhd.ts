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
  const art=await store.exportBackup(s.project);
  const parts=[project,request,art].map(obj=>new Blob([JSON.stringify(obj)]));
  parts.push(wav);
  await check();
  const r=await fetch('/local/histoviva/uhd',{method:'POST',mode:'same-origin',redirect:'error',credentials:'omit',
   headers:{'X-Nexus-Sizes':parts.map(p=>p.size).join(',')},body:new Blob(parts,{type:'application/octet-stream'})});
  if(r.status===409)throw Error('4K-экспорт уже выполняется.');
  if(r.status===507)throw Error('Недостаточно места. Требуется около 40 ГБ.');
  if(!r.ok||!r.headers.get('content-type')?.includes('application/json'))
   throw Error('Экспорт не подтверждён. Проверьте NEXUS_UHD_RENDERER, Bun, FFmpeg, каталог Art и свободное место.');
  const result=await r.json();
  if(result.error==='disk')throw Error('Недостаточно места. Требуется около 40 ГБ.');
  if(typeof result.path!=='string'||typeof result.technical!=='boolean')throw Error('Нет отчёта экспорта.');
  return 'Версия '+request.revision+'. Черновой MP4 проверен. '+(result.technical?'Технический профиль пройден. ':'Технический профиль НЕ пройден. ')+'Файл на компьютере студии — '+result.path;
 }finally{store?.close();db.close()}
}
