import {HISTOVIVA_PRODUCTION_PROFILE} from './histovivaProductionProfile';
import {projectBrand,type BrandSettings} from './histovivaBrand';
import {projectPreparedStills,noStillMotionOverlap,type StillAttachment} from './histovivaPreparedStills';
// Local V2 attachments are scoped to a saved project revision and never travel through cloud APIs.
import {MiB,MOTION_COUNT,MOTION_BYTES,MEDIA_FILE_BYTES} from './histovivaMediaBudget';
export {MiB};
export type SourceEvidence={source:string;rights_evidence:string};
export type MusicSource=SourceEvidence&{sha256:string;bytes:number;format:'wav'|'mp3';gain:number;repeat:boolean};
export type MotionSource=SourceEvidence&{shot_id:string;asset_id:string;image_sha256:string;sha256:string;bytes:number}&({mode:'repeat-per-piece'}|{mode:'sequence';fragment_index:number;duration_seconds:typeof HISTOVIVA_PRODUCTION_PROFILE.video.allowedGenerationSeconds[number]});
export const motionSourceKey=(m:MotionSource)=>JSON.stringify([m.shot_id,m.mode==='sequence'?m.fragment_index:null]);
export type RenderMedia={brand?:BrandSettings;stills?:StillAttachment[];music?:{meta:MusicSource;file:Blob;name:string};motion:{meta:MotionSource;file:Blob;name:string}[]};
export const emptyRenderMedia=():RenderMedia=>({motion:[]});
const hash=(x:unknown)=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const evidence=(x:unknown)=>typeof x==='string'&&!!x.trim()&&x.length<=2048;
export function validSource(x:SourceEvidence&{sha256:string;bytes:number}){
 return !!x&&hash(x.sha256)&&Number.isSafeInteger(x.bytes)&&x.bytes>0&&x.bytes<=MEDIA_FILE_BYTES&&evidence(x.source)&&evidence(x.rights_evidence);
}
export function projectMusic(raw:unknown):MusicSource|undefined{
 if(raw===undefined)return;
 const a=raw as MusicSource;
 if(!a||Object.keys(a).length!==7||!validSource(a)||!['wav','mp3'].includes(a.format)||
 !Number.isFinite(a.gain)||a.gain<0.01||a.gain>0.12||typeof a.repeat!=='boolean')throw Error('Invalid music source');
 return {source:a.source,rights_evidence:a.rights_evidence,sha256:a.sha256,bytes:a.bytes,format:a.format,gain:a.gain,repeat:a.repeat};
}
export function validateMotionSources(rows:unknown):MotionSource[]{
 if(!Array.isArray(rows)||rows.length>MOTION_COUNT)throw Error('Invalid motion list');
 const seen=new Map<string,{mode:MotionSource['mode'];count:number}>();let total=0;
 const base=['shot_id','asset_id','image_sha256','sha256','bytes','mode','source','rights_evidence'];
 for(const m of rows){
  if(!m||typeof m!=='object'||Array.isArray(m)||!validSource(m)||!evidence(m.shot_id)||!evidence(m.asset_id)||!hash(m.image_sha256)||!['repeat-per-piece','sequence'].includes(m.mode))throw Error('Invalid motion source');
  const fields=m.mode==='sequence'?[...base,'fragment_index','duration_seconds']:base;
  if(Object.keys(m).length!==fields.length||fields.some(k=>!Object.prototype.hasOwnProperty.call(m,k)))throw Error('Invalid motion fields');
  const prev=seen.get(m.shot_id);
  if(m.mode==='sequence'){
   if(!HISTOVIVA_PRODUCTION_PROFILE.video.allowedGenerationSeconds.includes(m.duration_seconds)||!Number.isSafeInteger(m.fragment_index)||m.fragment_index!==(prev?.count??0)||(prev&&prev.mode!=='sequence'))throw Error('Invalid motion sequence');
  }else if(prev)throw Error('Duplicate legacy motion');
  seen.set(m.shot_id,{mode:m.mode,count:(prev?.count??0)+1});
  total+=m.bytes;
 }
 if(total>MOTION_BYTES)throw Error('Motion quota');
 return rows as MotionSource[];
}
export function validateRenderMedia(media:RenderMedia){
 projectBrand(media?.brand);
 const rows=media?.motion;
 if(!Array.isArray(rows)||rows.length>MOTION_COUNT)throw Error('Invalid motion list');
 if(media.music&&(!projectMusic(media.music.meta)||!(media.music.file instanceof Blob)||media.music.file.size!==media.music.meta.bytes))throw Error('Invalid music attachment');
 validateMotionSources(rows.map(r=>r?.meta));
 for(const row of rows)if(!(row.file instanceof Blob)||row.file.size!==row.meta.bytes)throw Error('Invalid motion attachment');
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
