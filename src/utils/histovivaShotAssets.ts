import {AssetStore} from '../components/art/assetStore';
import {verifyAssetIntegrity,type Provenance} from '../components/art/assetMetadata';
import {ProjectStorage,openProjectDatabase} from './projectStorage';
import {validateProject,type ProjectRecord} from '../design-system/projectRegistry';
import {projectPayload} from './projectPayload';
import type {VisualAsset} from '../components/art/visualAssets';
import type {HistovivaShot} from './histovivaShots';

export type ShotAssetStatus='unbound'|'foreign'|'missing'|'legacy'|'stale'|'corrupt'|'matched';
export type ShotAssetCheck={scene_id:string;shot_id:string;status:ShotAssetStatus};
/** Read-only point-in-time integrity check. Matched is not legal/historical clearance,
 * alignment, or permission to render. Art catalog and project payload stay authoritative. */
export async function inspectHistovivaShotAssets(project:ProjectRecord){
 if(!validateProject(project)||project.workspaceId!=='histoviva'||project.archived)throw Error('Invalid Histoviva project');
 const storage=new ProjectStorage(await openProjectDatabase());
 let store:AssetStore|undefined;
 try{
  const snapshot=await storage.getSnapshot(project.workspaceId,project.projectId);
  if(!snapshot||snapshot.project.archived||snapshot.project.revision!==project.revision||snapshot.payload?.schemaVersion!==2)throw Error('Histoviva revision or schema conflict');
  const scenes=projectPayload(snapshot.payload,'histoviva').production!.narrative_scenes!;
  store=await AssetStore.open();
  const items=await store.list(project);
  const catalog=new Map(items.map(a=>[a.id,a]));
  // Each immutable File is hashed at most once per check, even if reused in shots.
  const integrity=new Map<string,Promise<boolean>>();
  const intact=(asset:VisualAsset)=>{
   let pending=integrity.get(asset.id);
   if(!pending){pending=verifyAssetIntegrity(asset).then(()=>true,()=>false);integrity.set(asset.id,pending);}
   return pending;
  };
  const provenance=(p:Provenance|undefined)=>p?[p.sourceType,p.sourceUrl,p.author,p.license,p.comment,p.reconstruction]:null;
  const fingerprint=(a:VisualAsset)=>JSON.stringify([a.id,a.file.size,a.file.type,a.metadata??null]);
  const check=async(s:HistovivaShot):Promise<ShotAssetStatus>=>{
   if(!s.asset_id)return 'unbound';
   if(s.asset_project_id!==project.projectId)return 'foreign';
   const a=catalog.get(s.asset_id);
   if(!a)return 'missing';
   const m=a.metadata;
   if(!m)return 'legacy';
   if(!await intact(a))return 'corrupt';
   if(m.sha256!==s.sha256||(m.provenanceRevision??0)!==s.provenance_revision)return 'stale';
   if(m.kind==='derivative'){
    const parent=catalog.get(m.parentAssetId!);
    if(!parent||parent.metadata?.kind!=='original'||!await intact(parent))return 'corrupt';
    if(JSON.stringify(provenance(parent.metadata.provenance))!==JSON.stringify(provenance(m.provenance)))return 'stale';
   }
   return 'matched';
  };
  const result:ShotAssetCheck[]=[];
  for(const scene of scenes)for(const shot of scene.shots!)result.push({scene_id:scene.scene_id,shot_id:shot.shot_id,status:await check(shot)});
  // Detect ordinary concurrent catalog/revision changes; this is not a render lock.
  const after=await store.list(project);
  if(JSON.stringify(items.map(fingerprint).sort())!==JSON.stringify(after.map(fingerprint).sort()))throw Error('Art catalog changed during check');
  const latest=await storage.getSnapshot(project.workspaceId,project.projectId);
  if(!latest||latest.project.archived||latest.project.revision!==project.revision)throw Error('Histoviva revision changed');
  return {checks:result,scenes,files:new Map(result.filter(c=>c.status==='matched').map(c=>{const shot=scenes.flatMap(s=>s.shots!).find(s=>s.shot_id===c.shot_id)!;return [c.shot_id,catalog.get(shot.asset_id!)!.file] as const;}))};
 }finally{store?.close();storage.close();}
}

export async function checkHistovivaShotAssets(project:ProjectRecord):Promise<ShotAssetCheck[]>{
 return (await inspectHistovivaShotAssets(project)).checks;
}
export type ShotReadinessReason='asset-unbound'|'asset-foreign'|'asset-missing'|'asset-legacy'|'asset-stale'|'asset-corrupt'|'rights-unconfirmed'|'review-unconfirmed'|'timing-unresolved';
/** Derived diagnostic only. v2 has no accepted alignment or renderer yet.
 * Evidence fields record human assertions; no automatic legal or historical verification. */
export async function checkHistovivaProductionReadiness(project:ProjectRecord){
 const {checks,scenes}=await inspectHistovivaShotAssets(project);
 const byId=new Map(checks.map(c=>[c.shot_id,c]));
 const shots=scenes.flatMap(scene=>scene.shots!.map(shot=>{
  const asset=byId.get(shot.shot_id);
  if(!asset||asset.scene_id!==scene.scene_id)throw Error('Histoviva readiness reference conflict');
  const reasons:ShotReadinessReason[]=[];
  if(asset.status!=='matched')reasons.push(`asset-${asset.status}`);
  const rightsRecorded=shot.rights_status==='cleared'&&!!shot.rights_evidence.trim()&&shot.sources.length>0;
  const reviewRecorded=shot.review_status==='reviewed'&&!!shot.review_evidence.trim()&&shot.sources.length>0;
  if(!rightsRecorded||asset.status!=='matched')reasons.push('rights-unconfirmed');
  if(!reviewRecorded||asset.status!=='matched')reasons.push('review-unconfirmed');
  reasons.push('timing-unresolved');
  return {...asset,rightsRecorded,reviewRecorded,timing_status:shot.timing_status,ready:false as const,reasons};
 }));
 const blockers=['renderer-incompatible','alignment-unavailable',...(shots.length===0?['no-shots']:[]),...(scenes.some(s=>s.shots!.length===0)?['empty-scene-shots']:[])];
 return {project_id:project.projectId,revision:project.revision,ready:false as const,blockers,shots};
}

/** Immutable verified local files, never a permission to render production. */
export async function resolveHistovivaDiagnosticImages(project:ProjectRecord){
 const {checks,files}=await inspectHistovivaShotAssets(project);
 if(checks.length<2||checks.length>8||checks.some(c=>c.status!=='matched'))throw Error('Art bindings unavailable or stale');
 return checks.map(c=>{const file=files.get(c.shot_id);if(!file||file.type!=='image/png'||file.size>1024*1024)throw Error('Diagnostic PNG limit');return {shotId:c.shot_id,file};});
}
