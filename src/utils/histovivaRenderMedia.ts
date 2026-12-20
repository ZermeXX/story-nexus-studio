import {projectBrand,type BrandSettings} from './histovivaBrand';
import {projectPreparedStills,noStillMotionOverlap,type StillAttachment} from './histovivaPreparedStills';
// Local V2 attachments are scoped to a saved project revision and never travel through cloud APIs.
export const MiB=1048576;
export type SourceEvidence={source:string;rights_evidence:string};
export type MusicSource=SourceEvidence&{sha256:string;bytes:number;format:'wav'|'mp3';gain:number;repeat:boolean};
export type MotionSource=SourceEvidence&{shot_id:string;asset_id:string;image_sha256:string;sha256:string;bytes:number;mode:'repeat-per-piece'};
export type RenderMedia={brand?:BrandSettings;stills?:StillAttachment[];music?:{meta:MusicSource;file:Blob;name:string};motion:{meta:MotionSource;file:Blob;name:string}[]};
export const emptyRenderMedia=():RenderMedia=>({motion:[]});
const hash=(x:unknown)=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const evidence=(x:unknown)=>typeof x==='string'&&!!x.trim()&&x.length<=2048;
export function validSource(x:SourceEvidence&{sha256:string;bytes:number}){
 return !!x&&hash(x.sha256)&&Number.isSafeInteger(x.bytes)&&x.bytes>0&&x.bytes<=64*MiB&&evidence(x.source)&&evidence(x.rights_evidence);
}
export function projectMusic(raw:unknown):MusicSource|undefined{
 if(raw===undefined)return;
 const a=raw as MusicSource;
 if(!a||Object.keys(a).length!==7||!validSource(a)||!['wav','mp3'].includes(a.format)||
 !Number.isFinite(a.gain)||a.gain<0.01||a.gain>0.12||typeof a.repeat!=='boolean')throw Error('Invalid music source');
 return {source:a.source,rights_evidence:a.rights_evidence,sha256:a.sha256,bytes:a.bytes,format:a.format,gain:a.gain,repeat:a.repeat};
}
export function validateRenderMedia(media:RenderMedia){
 projectBrand(media?.brand);
 const rows=media?.motion;
 if(!Array.isArray(rows)||rows.length>30)throw Error('Invalid motion list');
 if(media.music&&(!projectMusic(media.music.meta)||!(media.music.file instanceof Blob)||media.music.file.size!==media.music.meta.bytes))throw Error('Invalid music attachment');
 const seen=new Set<string>();let total=0;
 for(const row of rows){
  const m=row?.meta;
  if(!m||!validSource(m)||!evidence(m.shot_id)||!evidence(m.asset_id)||!hash(m.image_sha256)||m.mode!=='repeat-per-piece'||seen.has(m.shot_id)||!(row.file instanceof Blob)||row.file.size!==m.bytes)throw Error('Invalid motion attachment');
  total+=m.bytes;seen.add(m.shot_id);
 }
 if(total>512*MiB)throw Error('Motion quota');
 if(media.stills!==undefined){
  if(!Array.isArray(media.stills))throw Error('Invalid still attachments');
  const stills=projectPreparedStills(media.stills.map(r=>r?.meta));noStillMotionOverlap(stills,rows.map(r=>r.meta));
  if(media.stills.some((r,i)=>!(r.file instanceof Blob)||r.file.type!=='image/png'||r.file.size!==stills[i].bytes||!evidence(r.name)))throw Error('Invalid still attachment');
 }
 return media;
}
export async function mediaDigest(blob:Blob){
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),v=>v.toString(16).padStart(2,'0')).join('');
}

export type RenderReceipt={download:string;sha256:string;bytes:number;frames:number;technical:boolean;mediaToken:string;wavSha:string};
export function validRenderReceipt(r:RenderReceipt){
 if(!r||!/^\/local\/histoviva\/uhd\/[a-f0-9-]{36}$/.test(r.download)||!hash(r.sha256)||!hash(r.wavSha)||
  !Number.isSafeInteger(r.bytes)||r.bytes<=0||!Number.isSafeInteger(r.frames)||r.frames<28800||r.frames>36000||
  typeof r.technical!=='boolean'||typeof r.mediaToken!=='string')throw Error('Invalid local export receipt');
 return r;
}
