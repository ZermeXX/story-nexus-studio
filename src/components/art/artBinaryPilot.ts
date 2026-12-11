// Isolated pilot: binary envelope around the existing V1 validator.
// No storage writes, paths, compression, new registry or runtime activation.
import {describeArtBackup,validateBackupContent,ART_BACKUP_FILE_LIMIT,type ArtBackupManifest} from './artBackup';
import {assetDigest} from './assetMetadata';
import {ASSET_LIMIT,type VisualAsset} from './visualAssets';
import type {ProjectRecord} from '../../design-system/projectRegistry';
const magic='NARTBIN1';
const encoder=new TextEncoder();
const hash=(v:unknown)=>assetDigest(new Blob([JSON.stringify(v)]));
export async function createArtBinaryPilot(project:ProjectRecord,items:readonly VisualAsset[],ids:string[]){
 const content=await describeArtBackup(project,items,ids);
 const manifest=encoder.encode(JSON.stringify({content,sha256:await hash(content)}));
 const header=new Uint8Array(12);header.set(encoder.encode(magic));new DataView(header.buffer).setUint32(8,manifest.length);
 const out=new Blob([header,manifest,...items.map(a=>a.file)],{type:'application/octet-stream'});
 if(out.size>ART_BACKUP_FILE_LIMIT)throw Error('Binary archive size');
 return out;
}
export async function readArtBinaryPilot(file:Blob,project:ProjectRecord){
 if(!(file instanceof Blob)||file.size<12||file.size>ART_BACKUP_FILE_LIMIT)throw Error('Binary archive size');
 const header=await file.slice(0,12).arrayBuffer();
 if(new TextDecoder().decode(header.slice(0,8))!==magic)throw Error('Binary archive version');
 const length=new DataView(header).getUint32(8);
 if(!length||length>ART_BACKUP_FILE_LIMIT-ASSET_LIMIT||12+length>file.size)throw Error('Binary manifest size');
 const m=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await file.slice(12,12+length).arrayBuffer()));
 const c=m?.content;
 if(!c||!Array.isArray(c.assets)||c.assets.length>30||!Array.isArray(c.usedIds)||c.usedIds.length>100000)throw Error('Binary manifest');
 if(c.project?.workspaceId!==project.workspaceId||c.project?.projectId!==project.projectId)throw Error('Backup ownership mismatch');
 if(await hash(c)!==m.sha256)throw Error('Binary manifest checksum');
 let offset=12+length,total=0;
 for(const a of c.assets){
  if(!a||!Number.isSafeInteger(a.size)||a.size<=0||a.size>ASSET_LIMIT||'base64' in a)throw Error('Binary entry size');
  total+=a.size;if(total>ASSET_LIMIT)throw Error('Backup quota');
 }
 if(offset+total!==file.size)throw Error('Binary payload length');
 return validateBackupContent(c as ArtBackupManifest,project,async()=>{},a=>!('base64' in a),a=>{const bytes=file.slice(offset,offset+a.size);offset+=a.size;return bytes;});
}
