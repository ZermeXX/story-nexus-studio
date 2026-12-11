import {assetDigest,verifyAssetIntegrity} from './assetMetadata';
import {inspectVisualAsset,type VisualAsset} from './visualAssets';
import {validateProject,type ProjectRecord} from '../../design-system/projectRegistry';

/** Deliberately disabled until lifecycle, migration and device acceptance. No runtime toggle. */
export const ART_OPFS_ENABLED:boolean=false;
export type ArtOpfsMirror=Readonly<{version:1;scope:string;assetId:string;sha256:string;bytes:number;token:string;state:'pending'|'verified'|'rollback'}>;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const scopeOf=(p:ProjectRecord)=>{
 if(!validateProject(p)||p.archived)throw new Error('Invalid project');
 return JSON.stringify([p.workspaceId,p.projectId]);
};
export function validateMirror(p:ProjectRecord,a:VisualAsset,m:ArtOpfsMirror){
 if(!m||m.version!==1||m.scope!==scopeOf(p)||m.assetId!==a.id||!a.metadata||m.sha256!==a.metadata.sha256||! /^[a-f0-9]{64}$/.test(m.sha256)||m.bytes!==a.file.size||m.bytes!==a.metadata.byteSize||!uuid.test(m.token)||!['pending','verified','rollback'].includes(m.state))throw new Error('Invalid OPFS mirror');
}
export async function prepareArtMirror(p:ProjectRecord,a:VisualAsset):Promise<ArtOpfsMirror>{
 if(!a.metadata)throw new Error('Verified metadata required');
 await verifyAssetIntegrity(a);
 await inspectVisualAsset(a.file);
 return {version:1,scope:scopeOf(p),assetId:a.id,sha256:a.metadata.sha256,bytes:a.file.size,token:crypto.randomUUID(),state:'pending'};
}
/** No index: filenames derive exclusively from the authoritative catalog journal.
 * Caller must hold AssetStore's existing global write lock and persist pending state first.
 * Root injected by tests; production caller uses the browser origin root only when enabled.
 */
export class ArtOpfsBytes {
 constructor(private readonly root:FileSystemDirectoryHandle){}
 private async directory(p:ProjectRecord,a:VisualAsset,m:ArtOpfsMirror,create:boolean){
  validateMirror(p,a,m);
  const namespace=await this.root.getDirectoryHandle('nexus-art-mirror-v1',{create});
  return namespace.getDirectoryHandle(p.projectId,{create});
 }
 async stage(p:ProjectRecord,a:VisualAsset,m:ArtOpfsMirror){
  validateMirror(p,a,m);
  if(m.state!=='pending')throw new Error('Pending journal required');
  await verifyAssetIntegrity(a);
  const dir=await this.directory(p,a,m,true),name=m.token+'.bin';
  // Never overwrite a prior file or an unexpected collision.
  try{await dir.getFileHandle(name);throw new Error('OPFS token already exists');}catch(e){if(!(e instanceof DOMException)||e.name!=='NotFoundError')throw e;}
  const h=await dir.getFileHandle(name,{create:true}),w=await h.createWritable();
  try{await w.write(a.file);await w.close();}catch(e){await w.abort().catch(()=>{});throw e;}
  await this.read(p,a,m);
 }
 async read(p:ProjectRecord,a:VisualAsset,m:ArtOpfsMirror):Promise<File>{
  validateMirror(p,a,m);
  if(m.state==='rollback')throw new Error('Rollback in progress');
  const dir=await this.directory(p,a,m,false),stored=await(await dir.getFileHandle(m.token+'.bin')).getFile();
  if(stored.size!==m.bytes)throw new Error('OPFS size mismatch');
  // Materialize an independent snapshot before releasing the caller's lock.
  const file=new File([await stored.arrayBuffer()],a.file.name,{type:a.file.type,lastModified:a.file.lastModified});
  if(await assetDigest(file)!==m.sha256)throw new Error('OPFS digest mismatch');
  await verifyAssetIntegrity({...a,file});
  return file;
 }
 async rollback(p:ProjectRecord,a:VisualAsset,m:ArtOpfsMirror){
  validateMirror(p,a,m);
  if(m.state!=='rollback')throw new Error('Rollback journal required');
  await verifyAssetIntegrity(a); // never discard mirror if retained original is invalid
  let dir:FileSystemDirectoryHandle;
  try{dir=await this.directory(p,a,m,false);}catch(e){if(e instanceof DOMException&&e.name==='NotFoundError')return;throw e;}
  // Exact names only, under the same catalog lock. Never sweep unrelated entries.
  for(const name of [m.token+'.bin',m.token+'.bin.crswap']){
   try{await dir.removeEntry(name);}catch(e){if(!(e instanceof DOMException)||e.name!=='NotFoundError')throw e;}
  }
 }
}
