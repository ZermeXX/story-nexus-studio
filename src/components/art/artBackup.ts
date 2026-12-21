import {assetDigest,verifyAssetIntegrity,type AssetMetadata} from './assetMetadata';
import {ASSET_LIMIT,ASSET_TYPES,inspectVisualAsset,type VisualAsset} from './visualAssets';
import {validateProject,type ProjectRecord} from '../../design-system/projectRegistry';

import {ART_COUNT,ART_BYTES} from '../../utils/histovivaMediaBudget';
type Entry={id:string;name:string;mime:string;lastModified:number;size:number;sha256:string;base64:string;category:VisualAsset['category'];metadata?:AssetMetadata};
type Content={project:ProjectRecord;usedIds:string[];assets:Entry[]};
export type ArtBackupDescriptor=Omit<Entry,'base64'>;
export type ArtBackupManifest={project:ProjectRecord;usedIds:string[];assets:ArtBackupDescriptor[]};
export type ArtBackup={format:'nexus-art-catalog';version:1;content:Content;sha256:string};
const categories=['image','background','overlay','texture','reference'];
const validId=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=256;
const checksum=(v:unknown)=>assetDigest(new Blob([JSON.stringify(v)]));
function checkHistory(ids:unknown,assets:readonly {id:string}[]):asserts ids is string[]{
 if(!Array.isArray(ids)||ids.length>100000||!ids.every(validId)||new Set(ids).size!==ids.length||assets.some(a=>!a||!ids.includes(a.id)))throw new Error('Invalid ID history');
}
function checkCatalog(items:readonly VisualAsset[],production=false){
 if(items.length>(production?ART_COUNT:30)||items.reduce((n,a)=>n+a.file.size,0)>(production?ART_BYTES:ASSET_LIMIT))throw new Error('Backup quota');
 const ids=new Set<string>();
 for(const a of items){
  if(!validId(a.id)||ids.has(a.id)||!categories.includes(a.category)||!ASSET_TYPES.some(t=>t===a.file.type)||!a.file.size)throw new Error('Invalid backup asset');
  ids.add(a.id);
  if(a.metadata?.kind==='derivative'&&!items.some(p=>p.id===a.metadata?.parentAssetId&&p.metadata?.kind==='original'))throw new Error('Missing original');
 }
}
function encode(bytes:Uint8Array){let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);}
function cleanMetadata(m:AssetMetadata|undefined):AssetMetadata|undefined{
 if(!m)return undefined;
 const p=m.provenance;
 return {schemaVersion:m.schemaVersion,kind:m.kind,parentAssetId:m.parentAssetId,sha256:m.sha256,mimeType:m.mimeType,byteSize:m.byteSize,createdAt:m.createdAt,revision:m.revision,sourceType:m.sourceType,licenseStatus:m.licenseStatus,...(m.provenanceRevision===undefined?{}:{provenanceRevision:m.provenanceRevision}),...(p?{provenance:{sourceType:p.sourceType,sourceUrl:p.sourceUrl,author:p.author,license:p.license,comment:p.comment,reconstruction:p.reconstruction}}:{})};
}
async function describeCatalog<T extends ArtBackupDescriptor>(project:ProjectRecord,items:readonly VisualAsset[],usedIds:string[],describe:(a:VisualAsset)=>Promise<T>,production=false){
 if(!validateProject(project))throw new Error('Invalid project');
 checkCatalog(items,production);checkHistory(usedIds,items);
 const assets:T[]=[];
 for(const a of items){
  await verifyAssetIntegrity(a);await inspectVisualAsset(a.file);
  assets.push(await describe(a));
 }
 const content={project:{workspaceId:project.workspaceId,projectId:project.projectId,name:project.name,createdAt:project.createdAt,updatedAt:project.updatedAt,revision:project.revision,activeModule:project.activeModule,schemaVersion:project.schemaVersion,...(project.archived===undefined?{}:{archived:project.archived}),...(project.format===undefined?{}:{format:project.format})},usedIds:[...usedIds],assets};
 return content;
}
async function describeAsset(a:VisualAsset):Promise<ArtBackupDescriptor>{return {id:a.id,name:a.file.name,mime:a.file.type,lastModified:a.file.lastModified,size:a.file.size,sha256:await assetDigest(a.file),category:a.category,metadata:cleanMetadata(a.metadata)};}
export async function describeArtBackup(project:ProjectRecord,items:readonly VisualAsset[],usedIds:string[]):Promise<ArtBackupManifest>{return describeCatalog(project,items,usedIds,describeAsset);}
export async function describeRenderArt(project:ProjectRecord,items:readonly VisualAsset[],usedIds:string[]){
 if(project.workspaceId!=='histoviva')throw Error('Invalid render scope');
 const content=await describeCatalog(project,items,usedIds,describeAsset,true);
 return {format:'nexus-art-catalog',version:2,content,sha256:await checksum(content)};
}
export async function createArtBackup(project:ProjectRecord,items:readonly VisualAsset[],usedIds:string[]):Promise<ArtBackup>{
 const content=await describeCatalog(project,items,usedIds,async a=>{const d=await describeAsset(a);const {category,metadata,...prefix}=d;return {...prefix,base64:encode(new Uint8Array(await a.file.arrayBuffer())),category,metadata};});
 return {format:'nexus-art-catalog',version:1,content,sha256:await checksum(content)};
}
/** Validates only; never writes or remaps a catalog. Input must already be parsed from a bounded file. */
export async function validateArtBackup(input:unknown,project:ProjectRecord){
 const b=input as ArtBackup;
 if(!validateProject(project)||!b||b.format!=='nexus-art-catalog'||b.version!==1||!b.content||!validateProject(b.content.project))throw new Error('Invalid backup version');
 const c=b.content;
 return validateBackupContent(c,project,async()=>{if(await checksum(c)!==b.sha256)throw new Error('Backup checksum mismatch');},a=>typeof a.base64==='string'&&a.base64.length===Math.ceil(a.size/3)*4,a=>new Blob([Uint8Array.from(atob(a.base64),ch=>ch.charCodeAt(0))]));
}
/** Shared validation only; binary callers supply a checked envelope and bounded payload slices. */
export async function validateBackupContent<T extends ArtBackupDescriptor>(c:{project:ProjectRecord;usedIds:string[];assets:T[]},project:ProjectRecord,verifyEnvelope:()=>Promise<void>,checkEncoding:(a:T)=>boolean,readPayload:(a:T,index:number)=>Blob){
 if(!validateProject(project)||!c||!validateProject(c.project))throw new Error('Invalid backup version');
 if(c.project.workspaceId!==project.workspaceId||c.project.projectId!==project.projectId)throw new Error('Backup ownership mismatch');
 if(!Array.isArray(c.assets)||c.assets.length>30)throw new Error('Backup quota');
 checkHistory(c.usedIds,c.assets);
 let total=0;
 for(const a of c.assets){
  if(!a||!validId(a.id)||typeof a.name!=='string'||a.name.length>1024||!Number.isSafeInteger(a.lastModified)||a.lastModified<0||!Number.isSafeInteger(a.size)||a.size<=0||a.size>ASSET_LIMIT||!checkEncoding(a)||!ASSET_TYPES.some(t=>t===a.mime)||!categories.includes(a.category))throw new Error('Invalid backup asset');
  total+=a.size;if(total>ASSET_LIMIT)throw new Error('Backup quota');
 }
 await verifyEnvelope();
 const items:VisualAsset[]=[];
 for(const [index,a] of c.assets.entries()){
  const file=new File([readPayload(a,index)],a.name,{type:a.mime,lastModified:a.lastModified});
  if(file.size!==a.size||await assetDigest(file)!==a.sha256)throw new Error('Asset checksum mismatch');
  if(a.metadata!==undefined&&(!a.metadata||typeof a.metadata!=='object'||(a.metadata.provenance!==undefined&&(!a.metadata.provenance||typeof a.metadata.provenance!=='object'))))throw new Error('Invalid backup metadata');
  const item:VisualAsset={id:a.id,file,category:a.category,metadata:cleanMetadata(a.metadata)};
  await verifyAssetIntegrity(item);
  items.push({...item,...await inspectVisualAsset(file)});
 }
 checkCatalog(items);
 return {items,usedIds:[...c.usedIds]};
}

export const ART_BACKUP_FILE_LIMIT=80*1024*1024;
export async function readArtBackup(file:Blob,project:ProjectRecord){
 if(!(file instanceof Blob)||!file.size||file.size>ART_BACKUP_FILE_LIMIT)throw new Error('Backup file size');
 return validateArtBackup(JSON.parse(await file.text()),project);
}
