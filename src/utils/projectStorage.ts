import {inspectHeader} from '../components/art/assetHeader';
import {validateRenderMedia,emptyRenderMedia,validRenderReceipt,type RenderReceipt,type RenderMedia} from './histovivaRenderMedia';
import {rememberVoice,voiceSections,sessionVoice} from './voiceSession';
import {buildHistovivaMasterBinding,checkHistovivaMasterBinding} from './histovivaMasterBinding';
import {parseTracking,trackingKey,trackingValue,type TrackingRecord} from './narrativeCloudScope';
import type {ProjectIdentity} from '../lib/connection-hub';
import { projectPayload, type ProjectPayload } from './projectPayload';
import { createProject, projectFormat, projectMetadata, type ProjectRecord } from '../design-system/projectRegistry';
import { isWorkspaceId, type WorkspaceId } from '../design-system/workspaces';
export const DATABASE_NAME='aether_studio_v9';
export const DATABASE_VERSION=2;
export function openProjectDatabase(factory: IDBFactory = indexedDB): Promise<IDBDatabase> {
 return new Promise((resolve,reject)=>{
  const req=factory.open(DATABASE_NAME,DATABASE_VERSION);
  let blocked=false;
  req.onblocked=()=>{blocked=true;reject(new Error('Database upgrade blocked'));};
  req.onerror=()=>reject(req.error);
  req.onupgradeneeded=()=>{
   const db=req.result;
   if(!db.objectStoreNames.contains('projects')){
    const s=db.createObjectStore('projects',{keyPath:'projectId'});
    s.createIndex('workspaceId','workspaceId');s.createIndex('updatedAt','updatedAt');
   }
   if(!db.objectStoreNames.contains('workspace_state'))db.createObjectStore('workspace_state',{keyPath:'workspaceId'});
   if(!db.objectStoreNames.contains('project_assets'))db.createObjectStore('project_assets',{keyPath:['projectId','assetId']}).createIndex('projectId','projectId');
   if(!db.objectStoreNames.contains('project_revisions'))db.createObjectStore('project_revisions',{keyPath:['projectId','revision']}).createIndex('projectId','projectId');
   if(!db.objectStoreNames.contains('migration_backups'))db.createObjectStore('migration_backups',{keyPath:'backupId'}).createIndex('createdAt','createdAt');
   if(!db.objectStoreNames.contains('metadata'))db.createObjectStore('metadata',{keyPath:'key'});
  };
  req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>db.close();if(blocked)db.close();else reserveHistoricalProjectIds(db,factory).then(()=>resolve(db),e=>{db.close();reject(e);});};
 });
}
async function reserveHistoricalProjectIds(db:IDBDatabase,factory:IDBFactory):Promise<void>{
 const art=await new Promise<IDBDatabase|null>((resolve,reject)=>{
  const req=factory.open('nexus-art-assets-v1');
  let absent=false;
  req.onupgradeneeded=event=>{if(event.oldVersion===0){absent=true;req.transaction!.abort();}};
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>absent?resolve(null):reject(req.error);
  req.onblocked=()=>reject(new Error('Historical Art database blocked'));
 });
 if(!art)return;
 try{
  const names=['catalogs','usedIds','pendingDeletes'].filter(n=>art.objectStoreNames.contains(n));
  const keys=names.length?await transaction<IDBValidKey[]>(art,names,'readonly',(tx,done)=>{
   const requests=names.map(n=>tx.objectStore(n).getAllKeys());
   requests[requests.length-1].onsuccess=()=>done(requests.flatMap(r=>r.result));
  }):[];
  const ids=new Set<string>();
  for(const key of keys){
   if(typeof key!=='string')throw new Error('Invalid historical scope');
   const scope=JSON.parse(key);
   if(!Array.isArray(scope)||scope.length!==2||!isWorkspaceId(scope[0])||typeof scope[1]!=='string'||!scope[1])throw new Error('Invalid historical scope');
   ids.add(scope[1]);
  }
  await transaction<void>(db,['projects','metadata'],'readwrite',(tx,done)=>{
   const projects=tx.objectStore('projects'),metadata=tx.objectStore('metadata');
   for(const id of ids){
    const key='project-identity:'+id,existing=metadata.get(key),live=projects.get(id);
    live.onsuccess=()=>{if(existing.result===undefined)metadata.add({key,deleted:live.result===undefined});};
   }
   done(undefined);
  });
 }finally{art.close();}
}
function transaction<T>(db:IDBDatabase, stores:string[], mode:IDBTransactionMode, run:(tx:IDBTransaction,done:(v:T)=>void,fail:(e:unknown)=>void)=>void):Promise<T>{
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(stores,mode);let value:T;let error:unknown;
  tx.oncomplete=()=>resolve(value);
  tx.onabort=()=>reject(error??tx.error??new Error('Transaction aborted'));
  const fail=(e:unknown)=>{error=e;try{tx.abort();}catch{reject(e);}};
  try{run(tx,v=>{value=v;},fail);}catch(e){fail(e);}
 });
}
export type VoiceAssetMetadata={provider:'elevenlabs'|'edgetts';duration:number;createdAt:number;sourceRevision:number};
function voiceMetadata(value:unknown):VoiceAssetMetadata{
 const v=value as VoiceAssetMetadata;
 if(!v||!['elevenlabs','edgetts'].includes(v.provider)||!Number.isFinite(v.duration)||v.duration<=0||!Number.isSafeInteger(v.createdAt)||v.createdAt<=0||!Number.isSafeInteger(v.sourceRevision)||v.sourceRevision<1)throw new Error('Invalid voice metadata');
 return {provider:v.provider,duration:v.duration,createdAt:v.createdAt,sourceRevision:v.sourceRevision};
}
export interface ProjectAsset { assetId:string; name:string; blob:Blob; voice?:VoiceAssetMetadata }
async function assetDigest(blob:Blob):Promise<string>{
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
}
export class ProjectStorage {
 /** Tracking records live only in project-owned IndexedDB metadata. No credentials. */
 narrativeTracking(scope:ProjectIdentity,action:'read'|'write'|'clear',record?:TrackingRecord,authorized:()=>boolean=()=>true):Promise<TrackingRecord|null>{
  return transaction(this.db,['projects','metadata'],action==='read'?'readonly':'readwrite',(tx,done,fail)=>{
   const p=tx.objectStore('projects').get(scope.projectId);
   p.onsuccess=()=>{try{
    const project=projectMetadata(p.result);
    if(project.workspaceId!==scope.workspaceId||String(project.revision)!==scope.revision||project.archived||!authorized())throw new Error('Tracking scope unavailable');
    const store=tx.objectStore('metadata'),key=trackingKey(scope),r=store.get(key);
    r.onsuccess=()=>{try{
     if(!authorized())throw new Error('Tracking session expired');
     const old=parseTracking(r.result,scope);
     if(action==='read'){done(old);return;}
     if(!record)throw new Error('Tracking record required');
     if(action==='clear'){if(old?.requestId===record.requestId)store.delete(key);done(null);return;}
     if(old&&(old.requestId!==record.requestId||(old.runId!==undefined&&old.runId!==record.runId)))throw new Error('Tracking identity conflict');
     const w=store.put(trackingValue(scope,record));
     w.onsuccess=()=>{if(!authorized())fail(new Error('Tracking session expired'));else done(record);};
    }catch(e){fail(e);}};
   }catch(e){fail(e);}};
  });
 }

 async saveMasterVoiceover(workspaceId:WorkspaceId,projectId:string,expectedRevision:number,blob:Blob,authorized:()=>boolean,metadata:VoiceAssetMetadata):Promise<void>{
  if(blob.type!=='audio/mpeg'||blob.size<4||blob.size>32*1024*1024)throw new Error('Invalid voice asset');
  const record={projectId,assetId:'master-voiceover',name:'master_voiceover.mp3',blob,voice:voiceMetadata(metadata),sha256:await assetDigest(blob)};
  if(!authorized())throw new Error('Voice authorization expired');
  return transaction(this.db,['projects','project_assets'],'readwrite',(tx,done,fail)=>{
   const r=tx.objectStore('projects').get(projectId);
   r.onsuccess=()=>{try{
    const p=projectMetadata(r.result);
    if(p.workspaceId!==workspaceId||p.revision!==expectedRevision||p.archived||!authorized())throw new Error('Voice publication conflict');
    const write=tx.objectStore('project_assets').put(record);
    write.onsuccess=()=>{if(!authorized())fail(new Error('Voice authorization expired'));else done(undefined);};
   }catch(e){fail(e);}};
  });
 }
 async putAsset(workspaceId:WorkspaceId,projectId:string,asset:ProjectAsset):Promise<void>{
  if(!asset.assetId.trim()||!asset.name.trim()||!(asset.blob instanceof Blob))throw new Error('Invalid asset');
  const record={projectId,assetId:asset.assetId,name:asset.name,blob:asset.blob,sha256:await assetDigest(asset.blob)};
  return transaction(this.db,['projects','project_assets'],'readwrite',(tx,done,fail)=>{
   const r=tx.objectStore('projects').get(projectId);
   r.onsuccess=()=>{try{if(projectMetadata(r.result).workspaceId!==workspaceId)throw new Error('Workspace mismatch');tx.objectStore('project_assets').add(record);done(undefined);}catch(e){fail(e);}};
  });
 }
 /** Fixed image slots only; ownership checked in the write transaction. */
 async replaceProjectImage(workspaceId:WorkspaceId,projectId:string,slot:'A'|'B'|'C'|'art',blob:Blob):Promise<void>{
  return this.replaceProjectImages(workspaceId,projectId,[slot],blob);
 }
 async replaceProjectImages(workspaceId:WorkspaceId,projectId:string,slots:readonly ('A'|'B'|'C'|'art')[],blob:Blob):Promise<void>{
  if(!slots.length||slots.some(slot=>!['A','B','C','art'].includes(slot)))throw new Error('Invalid image slots');
  const slot=slots[0];
  if(!['A','B','C','art'].includes(slot)||!(blob instanceof Blob)||!blob.size||blob.size>32*1024*1024||!['image/png','image/jpeg','image/webp'].includes(blob.type))throw new Error('Invalid project image');
  const record={projectId,assetId:'project-image:'+slot,name:'project-image-'+slot,blob,sha256:await assetDigest(blob)};
  return transaction(this.db,['projects','project_assets'],'readwrite',(tx,done,fail)=>{
   const r=tx.objectStore('projects').get(projectId);
   r.onsuccess=()=>{try{if(!r.result||projectMetadata(r.result).workspaceId!==workspaceId)throw new Error('Workspace mismatch');for(const target of slots)tx.objectStore('project_assets').put({...record,assetId:'project-image:'+target,name:'project-image-'+target});done(undefined);}catch(e){fail(e);}};
  });
 }
 /** Frozen release cover, independent of subsequent edits to A/B/C. */
 async saveReleaseThumbnail(workspaceId:WorkspaceId,projectId:string,blob:Blob):Promise<void>{
  if(!(blob instanceof Blob)||!blob.size||blob.size>32*1024*1024||blob.type!=='image/png')throw new Error('Invalid release thumbnail');
  const record={projectId,assetId:'release-thumbnail',name:'release-thumbnail.png',blob,sha256:await assetDigest(blob)};
  return transaction(this.db,['projects','project_assets'],'readwrite',(tx,done,fail)=>{
   const p=tx.objectStore('projects').get(projectId);
   p.onsuccess=()=>{try{if(!p.result||projectMetadata(p.result).workspaceId!==workspaceId)throw new Error('Workspace mismatch');tx.objectStore('project_assets').put(record);done(undefined);}catch(e){fail(e);}};
  });
 }
 /** Delete only a fixed thumbnail slot owned by this project. */
 removeProjectThumbnail(workspaceId:WorkspaceId,projectId:string,slot:'A'|'B'|'C'):Promise<void>{
  if(!['A','B','C'].includes(slot))throw new Error('Invalid thumbnail slot');
  return transaction(this.db,['projects','project_assets'],'readwrite',(tx,done,fail)=>{
   const p=tx.objectStore('projects').get(projectId);
   p.onsuccess=()=>{try{
    if(!p.result||projectMetadata(p.result).workspaceId!==workspaceId)throw new Error('Workspace mismatch');
    tx.objectStore('project_assets').delete([projectId,'project-image:'+slot]);done(undefined);
   }catch(e){fail(e);}};
  });
 }
 listAssets(workspaceId:WorkspaceId,projectId:string):Promise<{assetId:string;name:string;size:number}[]>{
  return transaction(this.db,['projects','project_assets'],'readonly',(tx,done,fail)=>{
   const p=tx.objectStore('projects').get(projectId);
   p.onsuccess=()=>{try{if(!p.result||projectMetadata(p.result).workspaceId!==workspaceId){done([]);return;}
    const r=tx.objectStore('project_assets').index('projectId').getAll(projectId);
    r.onsuccess=()=>{try{done(r.result.map(a=>{if(!(a.blob instanceof Blob)||typeof a.name!=='string'||typeof a.assetId!=='string')throw new Error('Invalid stored asset');return {assetId:a.assetId,name:a.name,size:a.blob.size};}));}catch(e){fail(e);}};
   }catch(e){fail(e);}};
  });
 }
 async getAsset(workspaceId:WorkspaceId,projectId:string,assetId:string):Promise<ProjectAsset|null>{
  const result=await transaction<ProjectAsset & {sha256?:string} | null>(this.db,['projects','project_assets'],'readonly',(tx,done,fail)=>{
   const r=tx.objectStore('projects').get(projectId);
   r.onsuccess=()=>{try{if(!r.result||projectMetadata(r.result).workspaceId!==workspaceId){done(null);return;}
    const a=tx.objectStore('project_assets').get([projectId,assetId]);
    a.onsuccess=()=>{try{const v=a.result;if(!v){done(null);return;}if(!(v.blob instanceof Blob))throw new Error('Invalid stored asset');done({assetId:v.assetId,name:v.name,blob:v.blob,sha256:v.sha256,...(v.voice===undefined?{}:{voice:voiceMetadata(v.voice)})});}catch(e){fail(e);}};
   }catch(e){fail(e);}};
  });
  if(!result)return null;
  if(result.sha256!==undefined && await assetDigest(result.blob)!==result.sha256)throw new Error('Asset checksum mismatch');
  return {assetId:result.assetId,name:result.name,blob:result.blob,...(result.voice?{voice:result.voice}:{})};
 }
 /** Immutable snapshot of local media from one saved project revision. */
 async readProductionAssets(workspaceId:WorkspaceId,projectId:string,expectedRevision:number):Promise<ProjectAsset[]>{
  const records=await transaction<(ProjectAsset & {sha256:string})[]>(this.db,['projects','project_assets'],'readonly',(tx,done,fail)=>{
   const p=tx.objectStore('projects').get(projectId);
   p.onsuccess=()=>{try{
    const project=projectMetadata(p.result);
    if(project.workspaceId!==workspaceId||project.revision!==expectedRevision||project.archived)throw new Error('Production asset scope conflict');
    const req=tx.objectStore('project_assets').index('projectId').getAll(projectId);
    req.onsuccess=()=>{try{done(req.result.map(a=>{
     if(a.projectId!==projectId||typeof a.assetId!=='string'||typeof a.name!=='string'||!a.name.trim()||!(a.blob instanceof Blob)||!a.blob.size||typeof a.sha256!=='string')throw new Error('Invalid production asset');
     return {assetId:a.assetId,name:a.name,blob:a.blob,sha256:a.sha256,...(a.voice===undefined?{}:{voice:voiceMetadata(a.voice)})};
    }));}catch(e){fail(e);}};
   }catch(e){fail(e);}};
  });
  for(const a of records)if(await assetDigest(a.blob)!==a.sha256)throw new Error('Asset checksum mismatch');
  return records.map(({sha256,...asset})=>asset);
 }
 // Hash outside the IndexedDB transaction to avoid transaction inactivity.
 constructor(private readonly db:IDBDatabase){}
 close(){this.db.close();}
 createProject(input:ProjectRecord,payload?:ProjectPayload):Promise<void>{
  const p=projectMetadata(input);
  if(p.revision!==1)throw new Error('Initial revision must be 1');
  const content=payload===undefined?undefined:projectPayload(payload,p.workspaceId);
  if(content?.histoviva_master)throw Error('Use bindHistovivaMaster to create master metadata');
  return transaction(this.db,['projects','metadata'],'readwrite',(tx,done)=>{tx.objectStore('metadata').add({key:'project-identity:'+p.projectId,deleted:false});
   tx.objectStore('projects').add({...p,...(content===undefined?{}:{payload:content})});done(undefined);});
 }
 async importProject(workspaceId:WorkspaceId,input:unknown):Promise<ProjectRecord>{
  const obj=(v:unknown):Record<string,unknown>=>{if(!v||typeof v!=='object'||Array.isArray(v))throw new Error('Invalid backup object');return v as Record<string,unknown>;};
  const b=obj(input),content=obj(b.content);
  if(b.format!=='story-nexus-project'||b.version!==1||typeof b.sha256!=='string'||await assetDigest(new Blob([JSON.stringify(content)]))!==b.sha256)throw new Error('Invalid backup version or checksum');
  const source=projectMetadata(content.project);
  if(source.workspaceId!==workspaceId)throw new Error('Workspace mismatch');
  const payload=content.payload===null?undefined:projectPayload(content.payload,source.workspaceId);
  if(!Array.isArray(content.assets)||content.assets.length>1000)throw new Error('Invalid asset list');
  const copy=createProject(workspaceId,source.name+' — imported',projectFormat(source));
  if(payload?.histoviva_master?.project_id===copy.projectId)throw Error('Imported master scope collision');
  const assets:(ProjectAsset & {projectId:string;sha256:string})[]=[];const ids=new Set<string>();let total=0;
  for(const value of content.assets){
   const a=obj(value);
   if(typeof a.assetId!=='string'||!a.assetId.trim()||ids.has(a.assetId)||typeof a.name!=='string'||!a.name.trim()||typeof a.mime!=='string'||typeof a.base64!=='string'||typeof a.size!=='number'||!Number.isSafeInteger(a.size)||a.size<0||a.size>32*1024*1024||a.base64.length>Math.ceil(a.size/3)*4)throw new Error('Invalid backup asset');
   total+=a.size;if(total>64*1024*1024)throw new Error('Backup too large');
   const binary=atob(a.base64),bytes=Uint8Array.from(binary,ch=>ch.charCodeAt(0));
   const blob=new Blob([bytes],{type:a.mime});
   if(typeof a.sha256!=='string'||blob.size!==a.size||await assetDigest(blob)!==a.sha256)throw new Error('Asset checksum mismatch');
   ids.add(a.assetId);assets.push({projectId:copy.projectId,assetId:a.assetId,name:a.name,blob,sha256:a.sha256,...(a.assetId==='master-voiceover'&&a.voice!==undefined?{voice:voiceMetadata(a.voice)}:{})});
  }
  return transaction(this.db,['projects','project_assets','metadata'],'readwrite',(tx,done)=>{
   tx.objectStore('metadata').add({key:'project-identity:'+copy.projectId,deleted:false});
   tx.objectStore('projects').add({...copy,...(payload===undefined?{}:{payload})});
   for(const a of assets)tx.objectStore('project_assets').add(a);
   done(copy);
  });
 }
 async exportProject(workspaceId:WorkspaceId,projectId:string,expectedRevision:number){
  const snapshot=await transaction<{project:ProjectRecord;payload:ProjectPayload|null;assets:{assetId:string;name:string;blob:Blob;sha256?:string;voice?:VoiceAssetMetadata}[]}>(this.db,['projects','project_assets'],'readonly',(tx,done,fail)=>{
   const r=tx.objectStore('projects').get(projectId);
   r.onsuccess=()=>{try{
    const project=projectMetadata(r.result);
    if(project.workspaceId!==workspaceId||project.revision!==expectedRevision)throw new Error('Ownership or revision conflict');
    const payload=r.result.payload===undefined?null:projectPayload(r.result.payload,project.workspaceId);
    const a=tx.objectStore('project_assets').index('projectId').getAll(projectId);
    a.onsuccess=()=>done({project,payload,assets:a.result});
   }catch(e){fail(e);}};
  });
  const assets=[];
  for(const a of snapshot.assets){
   if(!(a.blob instanceof Blob)||typeof a.assetId!=='string'||typeof a.name!=='string')throw new Error('Invalid asset');
   const sha256=await assetDigest(a.blob);
   if(a.sha256!==undefined&&a.sha256!==sha256)throw new Error('Asset checksum mismatch');
   const bytes=new Uint8Array(await a.blob.arrayBuffer());
   let binary='';
   for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
   assets.push({assetId:a.assetId,name:a.name,mime:a.blob.type,size:bytes.length,sha256,base64:btoa(binary),...(a.assetId==='master-voiceover'&&a.voice!==undefined?{voice:voiceMetadata(a.voice)}:{})});
  }
  const content={project:snapshot.project,payload:snapshot.payload,assets};
  return {format:'story-nexus-project',version:1,content,sha256:await assetDigest(new Blob([JSON.stringify(content)]))};
 }
 duplicateProject(workspaceId:WorkspaceId,projectId:string,expectedRevision:number,name:string):Promise<ProjectRecord>{
  return transaction(this.db,['projects','project_assets','metadata'],'readwrite',(tx,done,fail)=>{
   const projects=tx.objectStore('projects'),assets=tx.objectStore('project_assets');
   const r=projects.get(projectId);
   r.onsuccess=()=>{try{
    const source=projectMetadata(r.result);
    if(source.workspaceId!==workspaceId||source.revision!==expectedRevision)throw new Error('Ownership or revision conflict');
    const copy=createProject(workspaceId,name,projectFormat(source));
    const payload=r.result.payload===undefined?undefined:projectPayload(r.result.payload,source.workspaceId);
    const a=assets.index('projectId').getAll(projectId);
    a.onsuccess=()=>{try{
     tx.objectStore('metadata').add({key:'project-identity:'+copy.projectId,deleted:false});
   projects.add({...copy,...(payload===undefined?{}:{payload})});
     for(const asset of a.result){
      if(!(asset.blob instanceof Blob)||typeof asset.assetId!=='string'||typeof asset.name!=='string')throw new Error('Invalid stored asset');
      assets.add({...asset,projectId:copy.projectId});
     }
     done(copy);
    }catch(e){fail(e);}};
   }catch(e){fail(e);}};
  });
 }
 archiveProject(workspaceId:WorkspaceId,projectId:string,expectedRevision:number):Promise<ProjectRecord>{
  return transaction(this.db,['projects','workspace_state','project_revisions'],'readwrite',(tx,done,fail)=>{
   const s=tx.objectStore('projects'),state=tx.objectStore('workspace_state');
   const r=s.get(projectId);
   r.onsuccess=()=>{try{
    const old=projectMetadata(r.result);
    if(old.workspaceId!==workspaceId||old.revision!==expectedRevision||old.archived)throw new Error('Ownership or revision conflict');
    const next=projectMetadata({...old,archived:true,revision:old.revision+1,updatedAt:Math.max(Date.now(),old.updatedAt)});
    tx.objectStore('project_revisions').add(r.result);
    s.put({...r.result,...next});
    const a=state.get(workspaceId);
    a.onsuccess=()=>{if(a.result?.projectId===projectId)state.delete(workspaceId);done(next);};
   }catch(e){fail(e);}};
  });
 }
 restoreProject(workspaceId:WorkspaceId,projectId:string,expectedRevision:number):Promise<ProjectRecord>{
  return transaction(this.db,['projects','project_revisions'],'readwrite',(tx,done,fail)=>{
   const s=tx.objectStore('projects'),r=s.get(projectId);
   r.onsuccess=()=>{try{
    const old=projectMetadata(r.result);
    if(old.workspaceId!==workspaceId||old.revision!==expectedRevision||!old.archived)throw new Error('Ownership or revision conflict');
    const next=projectMetadata({...old,archived:false,revision:old.revision+1,updatedAt:Math.max(Date.now(),old.updatedAt)});
    tx.objectStore('project_revisions').add(r.result);
    s.put({...r.result,...next});done(next);
   }catch(e){fail(e);}};
  });
 }
 deleteArchivedProject(workspaceId:WorkspaceId,projectId:string,expectedRevision:number,confirmedName:string):Promise<void>{
  return transaction(this.db,['projects','workspace_state','project_assets','project_revisions','metadata'],'readwrite',(tx,done,fail)=>{
   const projects=tx.objectStore('projects'),r=projects.get(projectId);
   r.onsuccess=()=>{try{
    const old=projectMetadata(r.result);
    if(old.workspaceId!==workspaceId||old.revision!==expectedRevision||!old.archived||old.name!==confirmedName)throw new Error('Ownership, archive or revision conflict');
    const a=tx.objectStore('workspace_state').get(workspaceId);
    a.onsuccess=()=>{try{
     if(a.result?.projectId===projectId)throw new Error('Cannot delete active project');
     for(const name of ['project_assets','project_revisions']){
      const store=tx.objectStore(name),cursor=store.index('projectId').openCursor(IDBKeyRange.only(projectId));
      cursor.onsuccess=()=>{const item=cursor.result;if(item){item.delete();item.continue();}};
     }
     tx.objectStore('metadata').delete('histoviva-wav:'+projectId);
     tx.objectStore('metadata').delete('histoviva-media:'+projectId);
     tx.objectStore('metadata').delete('histoviva-release:'+projectId);
     tx.objectStore('metadata').delete('histoviva-export:'+projectId);
     tx.objectStore('metadata').put({key:'project-identity:'+projectId,deleted:true});
     projects.delete(projectId);done(undefined);
    }catch(e){fail(e);}};
   }catch(e){fail(e);}};
  });
 }
 getSnapshot(workspaceId:WorkspaceId,projectId:string):Promise<{project:ProjectRecord;payload:ProjectPayload|null}|null>{
  return transaction(this.db,['projects'],'readonly',(tx,done,fail)=>{
   const r=tx.objectStore('projects').get(projectId);
   r.onsuccess=()=>{try{const p=r.result;done(p?.workspaceId===workspaceId?{project:projectMetadata(p),payload:p.payload===undefined?null:projectPayload(p.payload,workspaceId)}:null);}catch(e){fail(e);}};
  });
 }
 getProject(workspaceId:WorkspaceId,projectId:string):Promise<ProjectRecord|null>{
  return transaction(this.db,['projects'],'readonly',(tx,done,fail)=>{
   const r=tx.objectStore('projects').get(projectId);
   r.onsuccess=()=>{try{done(r.result?.workspaceId===workspaceId?projectMetadata(r.result):null);}catch(e){fail(e);}};
  });
 }
 listProjects(workspaceId:WorkspaceId):Promise<ProjectRecord[]>{
  if(!isWorkspaceId(workspaceId))throw new Error('Invalid workspace');
  return transaction(this.db,['projects'],'readonly',(tx,done,fail)=>{
   const r=tx.objectStore('projects').index('workspaceId').getAll(workspaceId);
   r.onsuccess=()=>{try{done(r.result.map(projectMetadata));}catch(e){fail(e);}};
  });
 }
 /** Save metadata only, through the existing compare-and-swap revision transaction. */
 // One local media selection per canonical project revision. No legacy editor or network.
 histovivaRenderMedia(projectId:string,revision:number,change?:{media:RenderMedia;expected:string}):Promise<{media:RenderMedia;token:string}>{
  if(change)validateRenderMedia(change.media);
  return transaction(this.db,['projects','metadata'],change?'readwrite':'readonly',(tx,done,fail)=>{
   const r=tx.objectStore('projects').get(projectId);
   r.onsuccess=()=>{try{
    const p=projectMetadata(r.result);
    if(p.workspaceId!=='histoviva'||p.archived||p.revision!==revision||r.result.payload?.schemaVersion!==2)throw Error('Media scope conflict');
    const store=tx.objectStore('metadata'),key='histoviva-media:'+projectId,q=store.get(key);
    q.onsuccess=()=>{try{
     const old=q.result?.revision===revision?q.result:null;
     const token=old?.token??'';
     if(!change){done({media:old?validateRenderMedia(old.media):emptyRenderMedia(),token});return}
     if(token!==change.expected)throw Error('Медиаданные изменены в другой вкладке. Откройте проект заново.');
     const next={media:change.media,token:crypto.randomUUID()};
     store.put({key,revision,...next});done(next);
    }catch(e){fail(e)}};
   }catch(e){fail(e)}};
  });
 }
 // Art edits may advance a revision without changing the already bound narration.
 async saveHistovivaScenes(projectId:string,revision:number,scenes:NonNullable<NonNullable<ProjectPayload['production']>['narrative_scenes']>){
  const s=await this.getSnapshot('histoviva',projectId);
  if(!s||s.project.archived||s.project.revision!==revision||s.payload?.schemaVersion!==2||!s.payload.production)throw Error('Scene revision conflict');
  const b=s.payload.histoviva_master,current=b?.revision===revision&&b.project_id===projectId&&b.source_text===s.payload.script;
  const payload={...s.payload,production:{...s.payload.production,narrative_scenes:scenes},...(current?{histoviva_master:{...b,revision:revision+1}}:{})};
  const wav=current?sessionVoice(this,b):null;
  const saved=await this.#saveProjectInternal(s.project,revision,payload,[],!!current,undefined,!!current);
  if(wav)rememberVoice(this,projectId,saved.revision,wav);
  return saved;
 }
 histovivaExportReceipt(projectId:string,revision:number,receipt?:RenderReceipt):Promise<RenderReceipt|null>{
  if(receipt)validRenderReceipt(receipt);
  return transaction(this.db,['projects','metadata'],receipt?'readwrite':'readonly',(tx,done,fail)=>{
   const r=tx.objectStore('projects').get(projectId);
   r.onsuccess=()=>{try{
    const p=projectMetadata(r.result),binding=r.result.payload?.histoviva_master;
    if(p.workspaceId!=='histoviva'||p.archived||p.revision!==revision||r.result.payload?.schemaVersion!==2)throw Error('Export scope conflict');
    const m=tx.objectStore('metadata'),key='histoviva-export:'+projectId,q=m.get('histoviva-media:'+projectId);
    q.onsuccess=()=>{try{
     const token=q.result?.revision===revision?q.result.token:'';
     if(receipt){
      if(binding?.revision!==revision||binding.master_audio.sha256!==receipt.wavSha||receipt.mediaToken!==token)throw Error('Export result is stale');
      m.put({key,revision,receipt});done(receipt);return;
     }
     const old=m.get(key);old.onsuccess=()=>{try{
      const saved=old.result?.revision===revision?validRenderReceipt(old.result.receipt):null;
      done(saved&&saved.mediaToken===token&&binding?.revision===revision&&saved.wavSha===binding.master_audio.sha256?saved:null);
     }catch(e){fail(e)}};
    }catch(e){fail(e)}};
   }catch(e){fail(e)}};
  });
 }
 async histovivaRelease(projectId:string,revision:number,change?:{title:string;description:string;tags:string;cover?:Blob;expected:string}){
  const cover=change?.cover;
  if(change&&([change.title,change.description,change.tags].some(v=>typeof v!=='string'||v.length>10000)||change.title.length>100||change.description.length>5000||change.tags.length>500))throw Error('Metadata limits');
  if(cover&&(cover.type!=='image/png'||!cover.size||cover.size>32*1024*1024))throw Error('Cover PNG required');
  if(cover){const [w,h]=inspectHeader(new Uint8Array(await cover.slice(0,33).arrayBuffer()),cover.type);if(w!==1280||h!==720)throw Error('Cover must be 1280×720');}
  const digest=cover?await assetDigest(cover):undefined;
  type Draft={token:string;title:string;description:string;tags:string;cover_sha256?:string};
  return transaction<Draft>(this.db,['projects','metadata','project_assets'],change?'readwrite':'readonly',(tx,done,fail)=>{
   const r=tx.objectStore('projects').get(projectId);
   r.onsuccess=()=>{try{
    const p=projectMetadata(r.result);
    if(p.workspaceId!=='histoviva'||p.archived||p.revision!==revision||r.result.payload?.schemaVersion!==2)throw Error('Release scope conflict');
    const m=tx.objectStore('metadata'),key='histoviva-release:'+projectId,q=m.get(key);
    q.onsuccess=()=>{try{
     const prior=q.result?.revision===revision?q.result as Draft:undefined;
     const old:Draft=prior?{token:prior.token,title:prior.title,description:prior.description,tags:prior.tags,cover_sha256:prior.cover_sha256}:{token:'',title:'',description:'',tags:''};
     if(!change){done(old);return}
     if(old.token!==change.expected)throw Error('Черновик изменён в другой вкладке.');
     const next:Draft={token:crypto.randomUUID(),title:change.title,description:change.description,tags:change.tags,cover_sha256:digest??old.cover_sha256};
     if(cover)tx.objectStore('project_assets').put({projectId,assetId:'release-thumbnail',name:'release-thumbnail.png',blob:cover,sha256:digest});
     m.put({key,revision,...next});done(next);
    }catch(e){fail(e)}};
   }catch(e){fail(e)}};
  });
 }
 async restoreLocalMaster(projectId:string,revision:number){
  const entry=await transaction<{wav:Blob;sections:string;sha:string}>(this.db,['projects','metadata'],'readonly',(tx,done,fail)=>{
   const r=tx.objectStore('projects').get(projectId);
   r.onsuccess=()=>{try{
    const p=projectMetadata(r.result),b=r.result.payload?.histoviva_master;
    if(p.workspaceId!=='histoviva'||p.archived||p.revision!==revision||b?.revision!==revision||b.project_id!==projectId)
     throw Error('Привязка устарела.');
    const v=tx.objectStore('metadata').get('histoviva-wav:'+projectId);
    v.onsuccess=()=>{
     if(v.result?.revision!==revision||!(v.result.wav instanceof Blob)||v.result.wav.size!==b.master_audio.file_bytes)
      return fail(Error('В браузере нет WAV для этой версии. Выберите исходный файл.'));
     done({wav:v.result.wav,sections:v.result.sections,sha:b.master_audio.sha256});
    };
   }catch(e){fail(e)}};
  });
  if(await assetDigest(entry.wav)!==entry.sha)throw Error('Сохранённый WAV повреждён.');
  const wav=new File([entry.wav],'nexus-voice.wav',{type:'audio/wav'});
  if(entry.sections)voiceSections.set(wav,entry.sections);
  return wav;
 }
 async appendHistovivaMaster(projectId:string,revision:number,source:string,spoken:string,map:unknown,oldWav:Blob,wav:File){
  const s=await this.getSnapshot('histoviva',projectId),b=s?.payload?.histoviva_master;
  if(!s||s.project.archived||s.project.revision!==revision||s.payload?.schemaVersion!==2||!b||b.source_text!==s.payload.script||
   !source.startsWith(b.source_text+'\n\n')||!spoken.startsWith(b.spoken_text+'\n\n')||
   await checkHistovivaMasterBinding(b,projectId,revision,b.source_text,b.spoken_text,b.normalization_map,oldWav)!=='current')throw Error('Append master scope conflict');
  const next=await buildHistovivaMasterBinding(projectId,revision+1,source,spoken,map,wav),a=b.master_audio,v=next.master_audio;
  if(a.format!==v.format||a.bits_per_sample!==v.bits_per_sample||a.sample_rate!==v.sample_rate||a.channels!==v.channels||v.sample_count<=a.sample_count||
   await assetDigest(oldWav.slice(a.data_offset,a.data_offset+a.data_bytes))!==await assetDigest(wav.slice(v.data_offset,v.data_offset+a.data_bytes)))throw Error('Original PCM must be identical');
  const saved=await this.#saveProjectInternal(s.project,revision,{...s.payload,script:source,histoviva_master:next},[],true,wav);
  rememberVoice(this,projectId,saved.revision,wav);return saved;
 }
 async bindHistovivaMaster(projectId:string,expectedRevision:number,spoken:string,map:unknown,wav:Blob,retain=false):Promise<ProjectRecord>{
  const snapshot=await this.getSnapshot('histoviva',projectId);
  if(!snapshot||snapshot.project.archived||snapshot.project.revision!==expectedRevision||snapshot.payload?.schemaVersion!==2)throw Error('Histoviva master scope conflict');
  const master=await buildHistovivaMasterBinding(projectId,expectedRevision+1,snapshot.payload.script,spoken,map,wav);
  const saved=await this.#saveProjectInternal(snapshot.project,expectedRevision,{...snapshot.payload,histoviva_master:master},[],true,retain?wav:undefined);
  if(typeof File!=="undefined"&&wav instanceof File)rememberVoice(this,projectId,saved.revision,wav);
  return saved;
 }
 async saveProject(input:ProjectRecord,expectedRevision:number,payload?:ProjectPayload,media:readonly {name:string;blob:Blob}[]=[]):Promise<ProjectRecord>{
  return this.#saveProjectInternal(input,expectedRevision,payload,media,false);
 }
 async #saveProjectInternal(input:ProjectRecord,expectedRevision:number,payload:ProjectPayload|undefined,media:readonly {name:string;blob:Blob}[],verifiedLocalInput:boolean,localWav?:Blob,carryMaster=false):Promise<ProjectRecord>{
  const p=projectMetadata(input);
  const content=payload===undefined?undefined:projectPayload(payload,p.workspaceId);
  if(media.length>100||media.reduce((n,a)=>n+a.blob.size,0)>96*1024*1024)throw new Error('Production media limit exceeded');
  const names=new Set<string>();
  const additions: (ProjectAsset & {projectId:string;sha256:string})[]=[];
  for(const a of media){
   if(typeof a.name!=='string'||!a.name.trim()||a.name.length>255||a.name==='.'||a.name==='..'||/[\\/\x00-\x1f]/.test(a.name)||!(a.blob instanceof Blob)||!a.blob.size||names.has(a.name))throw new Error('Invalid or duplicate production media');
   names.add(a.name);
   additions.push({projectId:p.projectId,assetId:'production-file:'+(expectedRevision+1)+':'+crypto.randomUUID(),name:a.name,blob:a.blob,sha256:await assetDigest(a.blob)});
  }
  return transaction(this.db,['projects','project_revisions',...(verifiedLocalInput?['metadata']:[]),...(additions.length?['project_assets']:[])],'readwrite',(tx,done,fail)=>{
   const s=tx.objectStore('projects');const r=s.get(p.projectId);
   r.onsuccess=()=>{try{
    const old=projectMetadata(r.result);
    if(old.workspaceId!==p.workspaceId||old.revision!==expectedRevision||p.revision!==expectedRevision||old.createdAt!==p.createdAt||old.archived||p.archived)throw new Error('Ownership or revision conflict');
    const next=projectMetadata({...p,revision:old.revision+1,updatedAt:Math.max(Date.now(),old.updatedAt)});
    const previous=r.result.payload===undefined?undefined:projectPayload(r.result.payload,p.workspaceId);
    if(previous?.schemaVersion===2&&content?.schemaVersion===1)throw new Error('Histoviva payload downgrade refused');
    if(content!==undefined&&!verifiedLocalInput&&JSON.stringify(content.histoviva_master)!==JSON.stringify(previous?.histoviva_master))throw Error('Use bindHistovivaMaster to change master metadata');
    if(verifiedLocalInput&&(!content?.histoviva_master||content.histoviva_master.project_id!==p.projectId||content.histoviva_master.revision!==next.revision||content.histoviva_master.source_text!==content.script))throw Error('Histoviva master scope conflict');
    if(carryMaster&&(!previous?.histoviva_master||previous.histoviva_master.revision!==old.revision||previous.script!==content?.script||JSON.stringify({...previous.histoviva_master,revision:next.revision})!==JSON.stringify(content?.histoviva_master)))throw Error('Unsafe master transfer');
    tx.objectStore('project_revisions').add({...old,...(previous===undefined?{}:{payload:previous})});
    if(verifiedLocalInput){
     const cache=tx.objectStore('metadata'),key='histoviva-wav:'+p.projectId;
     if(carryMaster){
      const existing=cache.get(key);
      existing.onsuccess=()=>{if(existing.result?.revision===old.revision)cache.put({...existing.result,revision:next.revision});};
     }else if(localWav)cache.put({key,revision:next.revision,wav:localWav,sections:voiceSections.get(localWav as File)??''});
     else cache.delete(key);
    }
    for(const asset of additions)tx.objectStore('project_assets').add(asset);
    const current=content??previous;s.put({...next,...(current===undefined?{}:{payload:current})});done(next);
   }catch(e){fail(e);}};
  });
 }
 getPayload(workspaceId:WorkspaceId,projectId:string):Promise<ProjectPayload|null>{
  return transaction(this.db,['projects'],'readonly',(tx,done,fail)=>{
   const r=tx.objectStore('projects').get(projectId);
   r.onsuccess=()=>{try{done(r.result?.workspaceId===workspaceId&&r.result.payload!==undefined?projectPayload(r.result.payload,workspaceId):null);}catch(e){fail(e);}};
  });
 }
 setActiveProject(workspaceId:WorkspaceId,projectId:string):Promise<void>{
  return transaction(this.db,['projects','workspace_state'],'readwrite',(tx,done,fail)=>{
   const r=tx.objectStore('projects').get(projectId);
   r.onsuccess=()=>{try{if(projectMetadata(r.result).workspaceId!==workspaceId||projectMetadata(r.result).archived)throw new Error('Workspace mismatch or archived project');tx.objectStore('workspace_state').put({workspaceId,projectId});done(undefined);}catch(e){fail(e);}};
  });
 }
 getActiveProject(workspaceId:WorkspaceId):Promise<ProjectRecord|null>{
  return transaction(this.db,['projects','workspace_state'],'readonly',(tx,done,fail)=>{
   const r=tx.objectStore('workspace_state').get(workspaceId);
   r.onsuccess=()=>{if(!r.result){done(null);return;}const p=tx.objectStore('projects').get(r.result.projectId);p.onsuccess=()=>{try{done(p.result?.workspaceId===workspaceId&&!p.result.archived?projectMetadata(p.result):null);}catch(e){fail(e);}};};
  });
 }
}
