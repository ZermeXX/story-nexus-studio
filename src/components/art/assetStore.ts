import {ART_OPFS_ENABLED,ArtOpfsBytes,prepareArtMirror,validateMirror,type ArtOpfsMirror} from './artOpfsBytes';
import {openProjectDatabase,ProjectStorage} from '../../utils/projectStorage';
import {createArtBackup,describeRenderArt,readArtBackup,type ArtBackup} from './artBackup';
import {readArtBinaryPilot} from './artBinaryPilot';
import {inspectVisualAsset} from './visualAssets';
import {verifyAssetIntegrity,validateProvenance,type Provenance} from './assetMetadata';
import {validateProject,type ProjectRecord} from '../../design-system/projectRegistry';
import {ART_BYTES,ART_COUNT} from '../../utils/histovivaMediaBudget';
import {addVisualAsset,type VisualAsset} from './visualAssets';
export function assetScope(project:ProjectRecord){if(!validateProject(project)||project.archived)throw new Error('Invalid project');return JSON.stringify([project.workspaceId,project.projectId]);}
type MirroredAsset=VisualAsset&{opfsMirror?:ArtOpfsMirror};
// Pending/rollback reservations stay charged until exact-file cleanup succeeds.
function chargedBytes(a:MirroredAsset):number{
 const base=a.file.size+(a.thumbnail?.length??0)*2;
 if(!a.opfsMirror)return base;
 const m=a.opfsMirror;
 if(!Number.isSafeInteger(m.bytes)||m.bytes!==a.file.size||m.bytes<=0)throw new Error('Invalid OPFS reservation');
 return base+m.bytes;
}
export class AssetStore {
 constructor(private db:IDBDatabase){}
 static async open():Promise<AssetStore>{return new Promise((resolve,reject)=>{const r=indexedDB.open('nexus-art-assets-v1',3);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('catalogs'))r.result.createObjectStore('catalogs');if(!r.result.objectStoreNames.contains('pendingDeletes'))r.result.createObjectStore('pendingDeletes');if(r.result.objectStoreNames.contains('usedIds'))return;const ids=r.result.createObjectStore('usedIds');const cursor=r.transaction!.objectStore('catalogs').openCursor();cursor.onsuccess=()=>{const c=cursor.result;if(c){ids.put([...new Set((c.value as VisualAsset[]).map(a=>a.id))],c.key);c.continue();}};};r.onblocked=()=>reject(new Error('Asset database upgrade blocked'));r.onerror=()=>reject(r.error);r.onsuccess=()=>{r.result.onversionchange=()=>r.result.close();const store=new AssetStore(r.result);store.recoverPendingDeletes().then(()=>resolve(store),e=>{store.close();reject(e);});};});}
 close(){this.db.close();}
 list(project:ProjectRecord):Promise<VisualAsset[]>{const key=assetScope(project);return new Promise((resolve,reject)=>{const tx=this.db.transaction('catalogs','readonly');const r=tx.objectStore('catalogs').get(key);tx.oncomplete=()=>resolve(r.result??[]);tx.onabort=()=>reject(tx.error);});}
 // Measure only the Art namespace, under the existing catalog lock. Known
 // payloads are already reserved; charge any excess and every unknown file.
 private async unreservedMirrorBytes():Promise<number>{
  const rows=await new Promise<{key:IDBValidKey;items:MirroredAsset[]}[]>((resolve,reject)=>{
   const tx=this.db.transaction('catalogs','readonly'),r=tx.objectStore('catalogs').openCursor(),out:{key:IDBValidKey;items:MirroredAsset[]}[]=[];
   r.onsuccess=()=>{const c=r.result;if(c){out.push({key:c.key,items:c.value});c.continue();}};
   tx.oncomplete=()=>resolve(out);tx.onabort=()=>reject(tx.error);
  });
  const known=new Map<string,number>();
  for(const row of rows)for(const a of row.items){
   if(!a.opfsMirror)continue;
   const m=a.opfsMirror;chargedBytes(a);
   const scope=JSON.parse(String(row.key));
   if(!Array.isArray(scope)||scope.length!==2||m.scope!==row.key||m.assetId!==a.id||! /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(m.token))throw new Error('Invalid OPFS reservation scope');
   const key=scope[1]+'/'+m.token+'.bin';
   if(known.has(key))throw new Error('Duplicate OPFS reservation');
   known.set(key,m.bytes);
  }
  const root=await navigator.storage.getDirectory();let dir:FileSystemDirectoryHandle;
  try{dir=await root.getDirectoryHandle('nexus-art-mirror-v1');}catch(e){if(e instanceof DOMException&&e.name==='NotFoundError')return 0;throw e;}
  let extra=0,entries=0;
  const scan=async(d:FileSystemDirectoryHandle,prefix:string,depth:number):Promise<void>=>{
   if(depth>16)throw new Error('OPFS accounting depth');
   for await(const [name,h] of d.entries()){
    if(++entries>100000)throw new Error('OPFS accounting entry limit');
    const path=prefix+name;
    if(h.kind==='directory')await scan(h as FileSystemDirectoryHandle,path+'/',depth+1);
    else{const size=(await(h as FileSystemFileHandle).getFile()).size;extra+=Math.max(0,size-(known.get(path)??0));if(!Number.isSafeInteger(extra))throw new Error('OPFS accounting overflow');}
   }
  };
  await scan(dir,'',0);return extra;
 }
 // Only native documentary V2 scopes receive the larger local catalog budget.
 private async productionScopes():Promise<Set<string>>{
  const storage=new ProjectStorage(await openProjectDatabase());
  try{
   const scopes=new Set<string>();
   for(const p of await storage.listProjects('histoviva')){
    const snap=await storage.getSnapshot(p.workspaceId,p.projectId);
    if(snap?.payload?.schemaVersion===2)scopes.add(assetScope({...p,archived:false}));
   }
   return scopes;
  }finally{storage.close();}
 }
 private async change(project:ProjectRecord,update:(items:VisualAsset[],production:boolean)=>VisualAsset[],authorized:()=>boolean=()=>true,restore=false,extraIds:readonly string[]=[]):Promise<void>{const key=assetScope(project);const extra=ART_OPFS_ENABLED?await this.unreservedMirrorBytes():0;const expanded=await this.productionScopes(),production=expanded.has(key);return new Promise((resolve,reject)=>{const tx=this.db.transaction(['catalogs','usedIds'],'readwrite'),s=tx.objectStore('catalogs'),ids=tx.objectStore('usedIds'),r=s.get(key),history=ids.get(key);let error:unknown; history.onsuccess=()=>{try{if(!authorized())throw new Error('Authorization expired');const previous:VisualAsset[]=r.result??[];const next=update(previous,production);if(production&&(next.length>ART_COUNT||next.reduce((n,a)=>n+a.file.size,0)>ART_BYTES))throw Error('asset-limit-or-type');const used=new Set<string>(history.result??[]);for(const a of previous)used.add(a.id);const active=new Set(previous.map(a=>a.id));for(const a of next){if(!restore&&!active.has(a.id)&&used.has(a.id))throw new Error('Asset ID already used');used.add(a.id);}for(const id of extraIds)used.add(id);if(extraIds.length&&used.size>100000)throw new Error('Invalid ID history');ids.put([...used],key);const all=s.openCursor();let total=next.reduce((n,a)=>n+chargedBytes(a),0),other=0;all.onsuccess=()=>{try{const c=all.result;if(c){if(c.key!==key){const bytes=(c.value as VisualAsset[]).reduce((n,a)=>n+chargedBytes(a),0);if(expanded.has(String(c.key))===production)total+=bytes;else other+=bytes;}c.continue();}else{if(total+extra>(production?2*ART_BYTES:128*1024*1024)||other>(production?128*1024*1024:2*ART_BYTES))throw new Error('global quota');if(!authorized())throw new Error('Authorization expired');const write=s.put(next,key);write.onsuccess=()=>{if(!authorized()){error=new Error('Authorization expired');tx.abort();}};}}catch(e){error=e;tx.abort();}};}catch(e){error=e;tx.abort();}};tx.oncomplete=()=>resolve();tx.onabort=()=>reject(error??tx.error??new Error('Art transaction aborted'));});}
 private exclusive<T>(work:()=>Promise<T>):Promise<T>{if(!navigator.locks)return Promise.reject(new Error('Asset write lock unavailable'));return navigator.locks.request('nexus-art-catalog-write',work);}
 private async checkedChange(project:ProjectRecord,update:(items:VisualAsset[],production:boolean)=>VisualAsset[]){
  return this.exclusive(async()=>{
  const storage=new ProjectStorage(await openProjectDatabase());
  try{
   const snapshot=await storage.getSnapshot(project.workspaceId,project.projectId),current=snapshot?.project;
   if(!current||current.archived||current.revision!==project.revision)throw new Error('Project revision conflict');
   const previous=await this.list(project);
   const next=update(previous,snapshot?.payload?.schemaVersion===2&&project.workspaceId==='histoviva');
   // Clean mirror before dropping its only authoritative journal. Retain originals
   // until the catalog transaction commits; compensation must not resurrect locators.
   if(ART_OPFS_ENABLED)for(const a of previous as MirroredAsset[])if(a.opfsMirror&&!next.some(n=>n.id===a.id))await this.rollbackMirrorLocked(project,a);
   const compensated=await this.list(project);
   await this.change(project,update);
   try{const confirmed=await storage.getProject(project.workspaceId,project.projectId);if(!confirmed||confirmed.archived||confirmed.revision!==project.revision)throw new Error('Project revision conflict after write');}catch(e){await this.change(project,()=>compensated,()=>true,true);throw e;}
  }finally{storage.close();}
  });
 }
 /** Dormant mirror-only migration. Original File and all existing quotas remain authoritative.
  * Do not enable until deletion/recovery lifecycle and device acceptance are complete.
  */
 async stageOpfsMirror(project:ProjectRecord,id:string){
  if(!ART_OPFS_ENABLED)throw new Error('Art OPFS disabled');
  return this.exclusive(async()=>{
   const storage=new ProjectStorage(await openProjectDatabase());
   try{
    const check=async()=>{const p=await storage.getProject(project.workspaceId,project.projectId);if(!p||p.archived||p.revision!==project.revision)throw new Error('Project revision conflict');};
    await check();
    const item=(await this.list(project)).find(a=>a.id===id) as (VisualAsset&{opfsMirror?:ArtOpfsMirror})|undefined;
    if(!item||item.opfsMirror)throw new Error('Asset missing or already journaled');
    const mirror=await prepareArtMirror(project,item);
    const bytes=new ArtOpfsBytes(await navigator.storage.getDirectory());
    await check();
    await this.change(project,items=>items.map(a=>a.id===id?{...a,opfsMirror:mirror}:a));
    // On any failure leave pending/verified journal and retained File for explicit recovery.
    await bytes.stage(project,item,mirror);
    try{
     await check();
     await this.change(project,items=>items.map(a=>a.id===id?{...a,opfsMirror:{...mirror,state:'verified'}}:a));
     await check();
    }catch(e){
     // The retained original and journal are still under the global catalog lock.
     // A changed project revision must not prevent compensation of our own token.
     const current=(await this.list(project)).find(a=>a.id===id) as MirroredAsset|undefined;
     if(current?.opfsMirror?.token===mirror.token)await this.rollbackMirrorLocked(project,current);
     throw e;
    }
   }finally{storage.close();}
  });
 }
 async rollbackOpfsMirror(project:ProjectRecord,id:string){
  if(!ART_OPFS_ENABLED)throw new Error('Art OPFS disabled');
  return this.exclusive(async()=>{
   const storage=new ProjectStorage(await openProjectDatabase());
   try{
    const check=async()=>{const p=await storage.getProject(project.workspaceId,project.projectId);if(!p||p.archived||p.revision!==project.revision)throw new Error('Project revision conflict');};
    await check();
    const item=(await this.list(project)).find(a=>a.id===id) as (VisualAsset&{opfsMirror?:ArtOpfsMirror})|undefined;
    if(!item)throw new Error('Asset missing');
    if(!item.opfsMirror)return;
    await this.rollbackMirrorLocked(project,item);
    await check();
   }finally{storage.close();}
  });
 }
 /** Caller holds existing catalog lock. Works on an archived/deleted scope only
  * when invoked by the existing lifecycle journal, never by an external caller.
  */
 private async rollbackMirrorLocked(project:ProjectRecord,item:MirroredAsset){
  if(!item.opfsMirror)return;
  const scope={...project,archived:false};
  validateMirror(scope,item,item.opfsMirror);
  await verifyAssetIntegrity(item);
  const mirror:ArtOpfsMirror={...item.opfsMirror,state:'rollback'};
  await this.transitionMirrorRollbackLocked(scope,item,mirror,false);
  await new ArtOpfsBytes(await navigator.storage.getDirectory()).rollback(scope,item,mirror);
  await this.transitionMirrorRollbackLocked(scope,item,mirror,true);
 }
 /** Narrow recovery transaction: no arbitrary updater, no new asset/ID, no
  * replacement of original bytes or metadata, and no new reservation.
  * Caller holds the same global Web Lock; finalization follows exact cleanup.
  */
 private async transitionMirrorRollbackLocked(project:ProjectRecord,item:MirroredAsset,mirror:ArtOpfsMirror,finish:boolean):Promise<void>{
  if(!ART_OPFS_ENABLED)throw new Error('Art OPFS disabled');
  validateMirror(project,item,mirror);
  if(mirror.state!=='rollback')throw new Error('Rollback transition required');
  const key=assetScope(project);
  return new Promise((resolve,reject)=>{
   const tx=this.db.transaction('catalogs','readwrite'),catalog=tx.objectStore('catalogs'),r=catalog.get(key);
   let failure:unknown;
   r.onsuccess=()=>{try{
    const previous:MirroredAsset[]=r.result??[];
    const matches=previous.filter(a=>a.id===item.id);
    if(matches.length!==1)throw new Error('Rollback asset conflict');
    const live=matches[0],m=live.opfsMirror;
    if(!m)throw new Error('Rollback journal missing');
    validateMirror(project,live,m);
    if(m.token!==mirror.token||m.scope!==mirror.scope||m.sha256!==mirror.sha256||m.bytes!==mirror.bytes||(finish&&m.state!=='rollback'))throw new Error('Rollback journal conflict');
    const next=previous.map(a=>{
     if(a!==live)return a;
     if(!finish)return {...a,opfsMirror:{...m,state:'rollback' as const}};
     const {opfsMirror:_,...original}=a;return original;
    });
    if(next.length!==previous.length||next.reduce((n,a)=>n+chargedBytes(a),0)>previous.reduce((n,a)=>n+chargedBytes(a),0))throw new Error('Rollback cannot increase reservation');
    catalog.put(next,key);
   }catch(e){failure=e;tx.abort();}};
   tx.oncomplete=()=>resolve();tx.onabort=()=>reject(failure??tx.error??new Error('Rollback transaction aborted'));
  });
 }

 private async recoverMirrorsLocked(storage:ProjectStorage){
  const scopes=await new Promise<string[]>((resolve,reject)=>{
   const tx=this.db.transaction('catalogs','readonly'),r=tx.objectStore('catalogs').getAllKeys();
   tx.oncomplete=()=>resolve(r.result.map(String));tx.onabort=()=>reject(tx.error);
  });
  for(const key of scopes){
   const [workspaceId,projectId]=JSON.parse(key);
   const project=await storage.getProject(workspaceId,projectId);
   if(!project)continue; // absent projects handled by existing deletion journal
   const scope={...project,archived:false};
   for(const a of await this.list(scope) as MirroredAsset[]){
    const m=a.opfsMirror;if(!m)continue;
    if(m.state!=='verified'){await this.rollbackMirrorLocked(scope,a);continue;}
    validateMirror(scope,a,m);
    await verifyAssetIntegrity(a);
    try{await new ArtOpfsBytes(await navigator.storage.getDirectory()).read(scope,a,m);}
    catch(e){
     // Only confirmed missing/corrupt bytes justify deleting a registered copy.
     // Permission or transient read errors fail closed.
     if(!(e instanceof DOMException&&e.name==='NotFoundError')&&!(e instanceof Error&&['OPFS size mismatch','OPFS digest mismatch'].includes(e.message)))throw e;
     await this.rollbackMirrorLocked(scope,a);
    }
   }
  }
 }
 /** Read-only lifecycle snapshot, including archived projects; never exposes deleted catalogs. */
 async lifecycleSnapshot(project:ProjectRecord):Promise<VisualAsset[]>{
  if(!validateProject(project))throw new Error('Invalid project');
  return this.exclusive(async()=>{
   const storage=new ProjectStorage(await openProjectDatabase());
   try{
    const check=async()=>{const current=await storage.getProject(project.workspaceId,project.projectId);if(!current||current.revision!==project.revision||!!current.archived!==!!project.archived)throw new Error('Project revision conflict');};
    await check();
    const items=await this.list({...project,archived:false});
    for(const item of items)await verifyAssetIntegrity(item);
    await check();
    return items;
   }finally{storage.close();}
  });
 }
 async exportBackup(project:ProjectRecord):Promise<ArtBackup>{return this.exportCatalog(project,false) as Promise<ArtBackup>;}
 async exportRenderCatalog(project:ProjectRecord){return this.exportCatalog(project,true) as Promise<{catalog:Awaited<ReturnType<typeof describeRenderArt>>;files:File[]}>;}
 private async exportCatalog(project:ProjectRecord,render:boolean){
  if(!validateProject(project))throw new Error('Invalid project');
  return this.exclusive(async()=>{
   const storage=new ProjectStorage(await openProjectDatabase());
   try{
    const check=async()=>{const current=await storage.getProject(project.workspaceId,project.projectId);if(!current||current.revision!==project.revision||!!current.archived!==!!project.archived)throw new Error('Project revision conflict');};
    await check();
    const key=assetScope({...project,archived:false});
    const snapshot=await new Promise<{items:VisualAsset[];usedIds:string[]}>((resolve,reject)=>{
     const tx=this.db.transaction(['catalogs','usedIds'],'readonly'),a=tx.objectStore('catalogs').get(key),h=tx.objectStore('usedIds').get(key);
     tx.oncomplete=()=>resolve({items:a.result??[],usedIds:h.result??[]});tx.onabort=()=>reject(tx.error);
    });
    if(render&&(await storage.getSnapshot(project.workspaceId,project.projectId))?.payload?.schemaVersion!==2)throw Error('Invalid render scope');
    const result=render?{catalog:await describeRenderArt(project,snapshot.items,snapshot.usedIds),files:snapshot.items.map(a=>a.file)}:await createArtBackup(project,snapshot.items,snapshot.usedIds);
    await check();return result;
   }finally{storage.close();}
  });
 }
 /** Restore only into a never-used catalog of the same live project. No overwrite or ID resurrection. */
 async restoreBackup(project:ProjectRecord,file:Blob,authorized:()=>boolean){
  assetScope(project);
  return this.#restoreValidatedBackup(project,await readArtBackup(file,project),authorized);
 }
 /** Experimental binary entrypoint; accepts only an archive, never arbitrary decoded records. */
 async restoreBinaryBackup(project:ProjectRecord,file:Blob,authorized:()=>boolean){
  assetScope(project);
  return this.#restoreValidatedBackup(project,await readArtBinaryPilot(file,project),authorized);
 }
 async #restoreValidatedBackup(project:ProjectRecord,decoded:Awaited<ReturnType<typeof readArtBackup>>,authorized:()=>boolean){
  return this.exclusive(async()=>{
   const storage=new ProjectStorage(await openProjectDatabase());
   try{
    const check=async()=>{const current=await storage.getProject(project.workspaceId,project.projectId);if(!current||current.archived||current.revision!==project.revision||!authorized())throw new Error('Project revision conflict');};
    await check();
    const key=assetScope(project);
    const empty=await new Promise<boolean>((resolve,reject)=>{
     const tx=this.db.transaction(['catalogs','usedIds'],'readonly'),a=tx.objectStore('catalogs').get(key),h=tx.objectStore('usedIds').get(key);
     tx.oncomplete=()=>resolve(!(a.result??[]).length&&!(h.result??[]).length);tx.onabort=()=>reject(tx.error);
    });
    if(!empty)throw new Error('Restore requires unused catalog');
    await check();
    await this.change(project,items=>{if(items.length)throw new Error('Restore requires unused catalog');return decoded.items;},authorized,false,decoded.usedIds);
    try{await check();}catch(e){
     // No previous records existed. Retain reserved IDs after compensation, fail closed.
     await this.change(project,()=>[]);
     throw e;
    }
   }finally{storage.close();}
  });
 }
 private journal(key:string,project?:ProjectRecord):Promise<void>{
  return new Promise((resolve,reject)=>{const tx=this.db.transaction('pendingDeletes','readwrite'),j=tx.objectStore('pendingDeletes');if(project)j.put(project,key);else j.delete(key);tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error);});
 }
 private pending():Promise<ProjectRecord[]>{
  return new Promise((resolve,reject)=>{const tx=this.db.transaction('pendingDeletes','readonly'),r=tx.objectStore('pendingDeletes').getAll();tx.oncomplete=()=>resolve(r.result);tx.onabort=()=>reject(tx.error);});
 }
 private async recoverOne(db:IDBDatabase,project:ProjectRecord){
  const key=assetScope({...project,archived:false});
  // Hold a readwrite project transaction while the Art transaction runs.
  // Keep it active with reads so project creation cannot race the cleanup.
  await new Promise<void>((resolve,reject)=>{
   const tx=db.transaction('projects','readwrite'),store=tx.objectStore('projects');
   let finished=false, failed=false, failure:unknown;
   tx.oncomplete=()=>failed?reject(failure):resolve();
   tx.onabort=()=>reject(failure??tx.error);
   const first=store.get(project.projectId);
   first.onsuccess=()=>{
    if(first.result!==undefined){finished=true;return;}
    const cleanup=(async()=>{
     const scope={...project,archived:false};
     if(ART_OPFS_ENABLED)for(const a of await this.list(scope) as MirroredAsset[])if(a.opfsMirror)await this.rollbackMirrorLocked(scope,a);
     await this.change(scope,()=>[]);
    })();
    cleanup.then(()=>{finished=true;},e=>{failed=true;failure=e;finished=true;});
    const keepAlive=()=>{if(!finished){const r=store.get(project.projectId);r.onsuccess=keepAlive;}};
    keepAlive();
   };
  });
  await this.journal(key);
 }
 /** Reserve surviving historical Art scopes before journal cleanup. Never overwrite a tombstone. */
 private async reserveHistoricalScopes(db:IDBDatabase){
  const keys=await new Promise<IDBValidKey[]>((resolve,reject)=>{
   const tx=this.db.transaction(['catalogs','usedIds','pendingDeletes'],'readonly');
   const requests=['catalogs','usedIds','pendingDeletes'].map(name=>tx.objectStore(name).getAllKeys());
   tx.oncomplete=()=>resolve(requests.flatMap(r=>r.result));
   tx.onabort=()=>reject(tx.error??new Error('Historical scope scan aborted'));
  });
  const ids=new Set<string>();
  for(const key of keys){
   if(typeof key!=='string')throw new Error('Invalid historical scope');
   const scope=JSON.parse(key);
   if(!Array.isArray(scope)||scope.length!==2||typeof scope[1]!=='string'||!scope[1])throw new Error('Invalid historical scope');
   ids.add(scope[1]);
  }
  await new Promise<void>((resolve,reject)=>{
   const tx=db.transaction(['projects','metadata'],'readwrite'),projects=tx.objectStore('projects'),metadata=tx.objectStore('metadata');
   for(const id of ids){
    const key='project-identity:'+id,existing=metadata.get(key),live=projects.get(id);
    live.onsuccess=()=>{if(existing.result===undefined)metadata.add({key,deleted:live.result===undefined});};
   }
   tx.oncomplete=()=>resolve();
   tx.onabort=()=>reject(tx.error??new Error('Historical identity reservation aborted'));
  });
 }
 async recoverPendingDeletes(){
  return this.exclusive(async()=>{
   const db=await openProjectDatabase();
   try{await this.reserveHistoricalScopes(db);for(const project of await this.pending()){if(!validateProject(project)||!project.archived)throw new Error('Invalid Art deletion journal');await this.recoverOne(db,project);}if(ART_OPFS_ENABLED)await this.recoverMirrorsLocked(new ProjectStorage(db));}finally{db.close();}
  });
 }
 /** Journal before deletion; only an absent global project key permits cleanup. */
 async deleteArchivedWithArt(project:ProjectRecord,confirmedName:string){
  if(!validateProject(project)||!project.archived||confirmedName!==project.name)throw new Error('Archive confirmation required');
  return this.exclusive(async()=>{
   const db=await openProjectDatabase(),storage=new ProjectStorage(db);
   try{
    const current=await storage.getProject(project.workspaceId,project.projectId);
    if(!current?.archived||current.revision!==project.revision||current.createdAt!==project.createdAt||current.name!==confirmedName)throw new Error('Project revision conflict');
    await this.journal(assetScope({...project,archived:false}),project);
    await storage.deleteArchivedProject(project.workspaceId,project.projectId,project.revision,confirmedName);
    await this.recoverOne(db,project);
   }finally{storage.close();}
  });
 }
 async add(project:ProjectRecord,asset:VisualAsset){if(asset.metadata?.kind==='derivative')throw new Error('Use derivative save');await verifyAssetIntegrity(asset);return this.checkedChange(project,(items,production)=>addVisualAsset(items,asset,production));}
 async addDerivative(project:ProjectRecord,asset:VisualAsset,authorized:()=>boolean){
  if(asset.metadata?.kind!=='derivative')throw new Error('Derivative required');
  await verifyAssetIntegrity(asset);
  const inspected=await inspectVisualAsset(asset.file);
  return this.exclusive(async()=>{
  const db=await openProjectDatabase(),storage=new ProjectStorage(db);
  try{
   const current=await storage.getProject(project.workspaceId,project.projectId);
   if(!current||current.archived||current.revision!==project.revision||!authorized())throw new Error('Project revision conflict');
   const parent=(await this.list(project)).find(a=>a.id===asset.metadata?.parentAssetId);
   if(!parent||parent.metadata?.kind!=='original')throw new Error('Missing original');
   await verifyAssetIntegrity(parent);
   const latest=await storage.getProject(project.workspaceId,project.projectId);
   if(!latest||latest.archived||latest.revision!==project.revision)throw new Error('Project revision conflict');
   await this.change(project,(items,production)=>{const live=items.find(a=>a.id===parent.id);if(!live||live.metadata?.sha256!==parent.metadata?.sha256)throw new Error('Original changed');return addVisualAsset(items,{...asset,...inspected,metadata:{...asset.metadata!,provenance:live.metadata?.provenance?{...live.metadata.provenance}:undefined}},production);},authorized);
   try{
    const confirmed=await storage.getProject(project.workspaceId,project.projectId);
    if(!confirmed||confirmed.archived||confirmed.revision!==project.revision||!authorized())throw new Error('Project revision conflict after write');
   }catch(e){
    await this.change(project,items=>items.filter(a=>!(a.id===asset.id&&a.metadata?.sha256===asset.metadata?.sha256&&a.metadata?.parentAssetId===asset.metadata?.parentAssetId)));
    throw e;
   }
  }finally{storage.close();}
  });
 }
 async saveProvenance(project:ProjectRecord,id:string,expected:Provenance|undefined,provenance:Provenance,expectedRevision:number=0){
  validateProvenance(provenance);
  return this.exclusive(async()=>{
  const storage=new ProjectStorage(await openProjectDatabase());
  try{
   const current=await storage.getProject(project.workspaceId,project.projectId);
   if(!current||current.archived||current.revision!==project.revision)throw new Error('Project revision conflict');
   const asset=(await this.list(project)).find(a=>a.id===id);
   if(!asset?.metadata)throw new Error('Metadata required');
   await verifyAssetIntegrity(asset);
   const latest=await storage.getProject(project.workspaceId,project.projectId);
   if(!latest||latest.archived||latest.revision!==project.revision)throw new Error('Project revision conflict');
   const same=(a:Provenance|undefined,b:Provenance|undefined)=>JSON.stringify(a)===JSON.stringify(b);
   if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0||expectedRevision>Number.MAX_SAFE_INTEGER-2)throw new Error('Metadata conflict');
   const next={...provenance},nextRevision=expectedRevision+1;
   await this.change(project,items=>{
    const a=items.find(a=>a.id===id);
    if(!a?.metadata||a.metadata.sha256!==asset.metadata?.sha256||(a.metadata.provenanceRevision??0)!==expectedRevision||!same(a.metadata.provenance,expected))throw new Error('Metadata conflict');
    return items.map(x=>x.id===id?{...x,metadata:{...a.metadata!,provenance:next,provenanceRevision:nextRevision}}:x);
   });
   try{
    const confirmed=await storage.getProject(project.workspaceId,project.projectId);
    if(!confirmed||confirmed.archived||confirmed.revision!==project.revision)throw new Error('Project revision conflict after write');
   }catch(e){
    await this.change(project,items=>items.map(a=>a.id===id&&a.metadata&&a.metadata.sha256===asset.metadata?.sha256&&a.metadata.provenanceRevision===nextRevision&&same(a.metadata.provenance,next)?{...a,metadata:{...a.metadata,provenance:expected,provenanceRevision:nextRevision+1}}:a));
    throw e;
   }
  }finally{storage.close();}
  });
 }
 remove(project:ProjectRecord,id:string){return this.checkedChange(project,items=>{if(items.some(a=>a.metadata?.parentAssetId===id))throw new Error('Original has derivatives');return items.filter(a=>a.id!==id);});}
 recategorize(project:ProjectRecord,id:string,category:VisualAsset['category']){return this.checkedChange(project,items=>items.map(a=>a.id===id?{...a,category}:a));}
 clear(project:ProjectRecord){return this.exclusive(async()=>{
  if(ART_OPFS_ENABLED)for(const a of await this.list(project) as MirroredAsset[])if(a.opfsMirror)await this.rollbackMirrorLocked(project,a);
  await this.change(project,()=>[]);
 });}
}
