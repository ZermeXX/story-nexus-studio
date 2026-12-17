import {inspectHistovivaNarration,inspectHistovivaMasterWav,validateHistovivaNarration,WAV_INSPECTION_LIMIT,LONG_WAV_INSPECTION_LIMIT,SPEECH30_WAV_INSPECTION_LIMIT,type NarrationMapEntry} from './histovivaVoiceInput';
export interface HistovivaMasterBinding {
 project_id:string;
 revision:number;
 source_text:string;
 spoken_text:string;
 script_sha256:string;
 spoken_sha256:string;
 normalization_map:NarrationMapEntry[];
 span_units:'utf16';
 master_audio:{sha256:string;format:'pcm-integer';sample_rate:number;sample_count:number;channels:number;bits_per_sample:number;file_bytes:number;data_bytes:number;data_offset:number};
 audio_text_verified:false;
 alignment_status:'unresolved';
}
const fail=()=>{throw Error('Invalid Histoviva master binding')};
const obj=(x:unknown):Record<string,unknown>=>{if(!x||typeof x!=='object'||Array.isArray(x))throw Error('Invalid Histoviva master binding');return x as Record<string,unknown>};
const int=(x:unknown,min:number,max:number):number=>{if(typeof x!=='number'||!Number.isSafeInteger(x)||x<min||x>max)throw Error('Invalid Histoviva master integer');return x};
const hash=(x:unknown):string=>{if(typeof x!=='string'||! /^[a-f0-9]{64}$/.test(x))throw Error('Invalid Histoviva master hash');return x};
function exact(x:Record<string,unknown>,keys:string[]){if(Object.keys(x).length!==keys.length||keys.some(k=>!Object.prototype.hasOwnProperty.call(x,k)))fail();}
export function projectHistovivaMasterBinding(input:unknown):HistovivaMasterBinding{
 const x=obj(input);
 exact(x,['project_id','revision','source_text','spoken_text','script_sha256','spoken_sha256','normalization_map','span_units','master_audio','audio_text_verified','alignment_status']);
 if(typeof x.project_id!=='string'||!x.project_id||x.project_id.length>128||x.span_units!=='utf16'||x.audio_text_verified!==false||x.alignment_status!=='unresolved')throw Error('Invalid Histoviva master identity or verification state');
 const {source,spoken,normalization_map}=validateHistovivaNarration(x.source_text,x.spoken_text,x.normalization_map);
 const a=obj(x.master_audio);
 exact(a,['sha256','format','sample_rate','sample_count','channels','bits_per_sample','file_bytes','data_bytes','data_offset']);
 if(a.format!=='pcm-integer')fail();
 const sample_rate=int(a.sample_rate,8000,192000),sample_count=int(a.sample_count,1,WAV_INSPECTION_LIMIT),channels=int(a.channels,1,2),bits_per_sample=int(a.bits_per_sample,8,32),file_bytes=int(a.file_bytes,44,SPEECH30_WAV_INSPECTION_LIMIT),data_bytes=int(a.data_bytes,1,file_bytes),data_offset=int(a.data_offset,44,file_bytes);
 if(file_bytes>WAV_INSPECTION_LIMIT){
  // Preserve previously valid disk-only bindings; new extended profiles are frame-aligned.
  const legacy=file_bytes<=LONG_WAV_INSPECTION_LIMIT&&sample_rate===48000&&channels===1&&bits_per_sample===24&&sample_count<=20*60*48000;
  if(!legacy&&(sample_rate!==48000||channels!==1||![16,24].includes(bits_per_sample)||sample_count>86400000||sample_count%1600))fail();
 }
 if(![8,16,24,32].includes(bits_per_sample)||data_bytes!==sample_count*channels*bits_per_sample/8||data_offset+data_bytes+(data_bytes%2)>file_bytes)fail();
 return {project_id:x.project_id,revision:int(x.revision,1,Number.MAX_SAFE_INTEGER),source_text:source,spoken_text:spoken,script_sha256:hash(x.script_sha256),spoken_sha256:hash(x.spoken_sha256),normalization_map,span_units:'utf16',master_audio:{sha256:hash(a.sha256),format:'pcm-integer',sample_rate,sample_count,channels,bits_per_sample,file_bytes,data_bytes,data_offset},audio_text_verified:false,alignment_status:'unresolved'};
}
export async function buildHistovivaMasterBinding(projectId:string,revision:number,source:string,spoken:string,map:unknown,wav:Blob):Promise<HistovivaMasterBinding>{
 const n=await inspectHistovivaNarration(source,spoken,map),a=await inspectHistovivaMasterWav(wav);
 return projectHistovivaMasterBinding({project_id:projectId,revision,source_text:source,spoken_text:spoken,script_sha256:n.script_sha256,spoken_sha256:n.spoken_sha256,normalization_map:n.normalization_map,span_units:'utf16',master_audio:{sha256:a.sha256,format:a.format,sample_rate:a.sample_rate,sample_count:a.sample_count,channels:a.channels,bits_per_sample:a.bits_per_sample,file_bytes:a.file_bytes,data_bytes:a.data_bytes,data_offset:a.data_offset},audio_text_verified:false,alignment_status:'unresolved'});
}
// Derived status only: no persisted claim of alignment, availability, or freshness.
export async function checkHistovivaMasterBinding(input:unknown,projectId:string,revision:number,source:string,spoken:string,map:unknown,wav?:Blob):Promise<'current'|'stale'|'unavailable'>{
 try{
  const b=projectHistovivaMasterBinding(input);
  if(b.project_id!==projectId||b.revision!==revision||b.source_text!==source||b.spoken_text!==spoken)return 'stale';
  const n=await inspectHistovivaNarration(source,spoken,map);
  if(n.script_sha256!==b.script_sha256||n.spoken_sha256!==b.spoken_sha256||JSON.stringify(n.normalization_map)!==JSON.stringify(b.normalization_map))return 'stale';
  if(!wav)return 'unavailable';
  const actual=await buildHistovivaMasterBinding(projectId,revision,source,spoken,map,wav);
  return JSON.stringify(actual)===JSON.stringify(b)?'current':'stale';
 }catch{return 'stale'}
}
