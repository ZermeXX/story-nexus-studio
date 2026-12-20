import {AssetStore} from '../components/art/assetStore';
import {verifyAssetIntegrity} from '../components/art/assetMetadata';
import type {ProjectRecord} from '../design-system/projectRegistry';
import type {HistovivaShot} from './histovivaShots';
import {checkPreparedStillBindings,projectPreparedStills,type StillAttachment} from './histovivaPreparedStills';
import {checkUhdPng} from './histovivaLongPreflight';
import {mediaDigest} from './histovivaRenderMedia';
export async function importPreparedStills(project:ProjectRecord,shots:HistovivaShot[],receipt:File,files:File[]){
 if(receipt.size>256*1024||files.length<1||files.length>30)throw Error('Некорректный пакет UHD.');
 const raw=JSON.parse(await receipt.text());
 if(raw.project_id!==project.projectId||!Number.isSafeInteger(raw.revision)||raw.revision<0||raw.revision>project.revision||!Array.isArray(raw.assets)||raw.assets.length!==files.length)throw Error('Пакет UHD относится к другому проекту.');
 const metas=projectPreparedStills(raw.assets.map((a:any)=>({asset_id:a.proxy_id,image_sha256:a.proxy_sha256,parent_id:a.parent_id,parent_sha256:a.parent_sha256,sha256:a.sha256,bytes:a.bytes})));
 const store=await AssetStore.open();
 try{
  const catalog=await store.list(project);checkPreparedStillBindings(metas,catalog,shots);
  const ids=new Set(metas.flatMap(m=>[m.asset_id,m.parent_id]));
  for(const a of catalog.filter(a=>ids.has(a.id)))await verifyAssetIntegrity(a);
  const results:StillAttachment[]=[];
  for(const [i,m] of metas.entries()){
   const a=raw.assets[i],match=files.filter(f=>f.name===a.file);
   if(match.length!==1||match[0].size!==m.bytes||a.width!==3840||a.height!==2160||JSON.stringify(a.source)!==JSON.stringify(catalog.find(v=>v.id===m.parent_id)?.metadata?.provenance))throw Error('Пакет UHD изменён или неоднозначен.');
   const file=match[0];await checkUhdPng(file);
   if(await mediaDigest(file)!==m.sha256)throw Error('SHA-256 UHD не совпадает: '+file.name);
   results.push({meta:m,file,name:file.name});
  }
  const after=await store.list(project);if(JSON.stringify(after.map(a=>[a.id,a.metadata]))!==JSON.stringify(catalog.map(a=>[a.id,a.metadata])))throw Error('Каталог Art изменился.');
  return results;
 }finally{store.close()}
}
