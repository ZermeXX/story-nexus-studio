// Read-only Histoviva Voice input diagnostics; not an alignment or publication path.
// A deliberately bounded PCM subset. Inspection limit is NOT a storage quota.
export const WAV_INSPECTION_LIMIT=128*1024*1024;
// Metadata and local streaming inspection only; browser full-buffer limit stays 128 MiB.
export const LONG_WAV_INSPECTION_LIMIT=180*1024*1024;
export const SPEECH30_WAV_INSPECTION_LIMIT=260*1024*1024;
const EXISTING_ASSET_LIMIT=32*1024*1024;
const MAX_CHUNKS=4096,MAX_TEXT_UNITS=262144,MAX_MAP_ENTRIES=16384;

async function sha256(bytes:ArrayBuffer):Promise<string>{
 if(!globalThis.crypto?.subtle)throw Error('Web Crypto unavailable');
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}

/** Shared PCM layout validator. Reads bounded headers only; no audio bytes are materialized here. */
export async function inspectHistovivaWavLayout(fileSize:number,read:(offset:number,length:number)=>Promise<Uint8Array>,localLong:boolean|'speech30'=false){
 if(!Number.isSafeInteger(fileSize)||fileSize<44||fileSize>(localLong==='speech30'?SPEECH30_WAV_INSPECTION_LIMIT:localLong?LONG_WAV_INSPECTION_LIMIT:WAV_INSPECTION_LIMIT))throw Error('WAV inspection size limit');
 const bytes=async(offset:number,length:number)=>{const b=await read(offset,length);if(b.byteLength!==length)throw Error('WAV size mismatch');return b;};
 const view=(b:Uint8Array)=>new DataView(b.buffer,b.byteOffset,b.byteLength);
 const tag=(b:Uint8Array,offset=0)=>String.fromCharCode(...b.subarray(offset,offset+4));
 const header=await bytes(0,12);
 if(tag(header)!=='RIFF'||tag(header,8)!=='WAVE'||view(header).getUint32(4,true)+8!==fileSize)throw Error('Invalid RIFF/WAVE size or signature');
 let fmt:{channels:number;sample_rate:number;bits_per_sample:number;block_align:number;byte_rate:number}|undefined;
 let data:{offset:number;bytes:number}|undefined;
 let offset=12,chunks=0;
 while(offset<fileSize){
  if(++chunks>MAX_CHUNKS||fileSize-offset<8)throw Error('Invalid WAV chunk header or count');
  const h=await bytes(offset,8),kind=tag(h),size=view(h).getUint32(4,true),start=offset+8,end=start+size,next=end+(size%2);
  if(end>fileSize||next>fileSize)throw Error('Invalid WAV chunk bounds or padding');
  if(size%2&&(await bytes(end,1))[0]!==0)throw Error('Invalid WAV padding');
  if(kind==='fmt '){
   if(fmt||data||(size!==16&&size!==18))throw Error('Invalid or duplicate WAV fmt');
   const v=view(await bytes(start,size)),u16=(n:number)=>v.getUint16(n,true),u32=(n:number)=>v.getUint32(n,true);
   if(u16(0)!==1||(size===18&&u16(16)!==0))throw Error('Unsupported WAV PCM format');
   const channels=u16(2),sample_rate=u32(4),byte_rate=u32(8),block_align=u16(12),bits_per_sample=u16(14);
   if(![1,2].includes(channels)||sample_rate<8000||sample_rate>192000||![8,16,24,32].includes(bits_per_sample))throw Error('Unsupported PCM parameters');
   if(block_align!==channels*bits_per_sample/8||byte_rate!==sample_rate*block_align)throw Error('Invalid PCM blockAlign or byteRate');
   fmt={channels,sample_rate,bits_per_sample,block_align,byte_rate};
  }else if(kind==='data'){
   if(!fmt||data||!size||size%fmt.block_align!==0)throw Error('Invalid or duplicate WAV data');
   data={offset:start,bytes:size};
  }else if(kind==='LIST'&&size>=4&&tag(await bytes(start,4))==='wavl')throw Error('Unsupported segmented WAV data');
  offset=next;
 }
 if(!fmt||!data||offset!==fileSize)throw Error('Missing WAV fmt or data');
 const sample_count=data.bytes/fmt.block_align;
 return {format:'pcm-integer' as const,...fmt,sample_count,duration_sec:sample_count/fmt.sample_rate,data_offset:data.offset,data_bytes:data.bytes,file_bytes:fileSize};
}
/** Browser inspection retains existing size limit and WebCrypto checksum. */
export async function inspectHistovivaWav(file:Blob){
 if(!(file instanceof Blob)||file.size<44||file.size>WAV_INSPECTION_LIMIT)throw Error('WAV inspection size limit');
 const buffer=await file.arrayBuffer();
 if(buffer.byteLength!==file.size)throw Error('WAV size mismatch');
 const all=new Uint8Array(buffer);
 const layout=await inspectHistovivaWavLayout(file.size,async(offset,length)=>all.subarray(offset,offset+length));
 return {...layout,sha256:await sha256(buffer),within_existing_asset_byte_limit:file.size<=EXISTING_ASSET_LIMIT,storage_supported:false as const,alignment_status:'unresolved' as const};
}

/** Large master verification is confined to the existing local streaming inspector.
 * Small WAVs keep the original browser hashing path. No full browser buffer for large WAVs. */
export function histovivaMasterWavLimit(){
 return typeof location!=='undefined'&&location.origin==='http://127.0.0.1:3000'?SPEECH30_WAV_INSPECTION_LIMIT:WAV_INSPECTION_LIMIT;
}
export async function inspectHistovivaMasterWav(file:Blob){
 if(!(file instanceof Blob))throw Error('Invalid WAV');
 if(file.size<=WAV_INSPECTION_LIMIT)return inspectHistovivaWav(file);
 if(file.size>histovivaMasterWavLimit())throw Error('Local WAV inspection required');
 const layout=await inspectHistovivaWavLayout(file.size,async(offset,length)=>new Uint8Array(await file.slice(offset,offset+length).arrayBuffer()),'speech30');
 if(layout.sample_rate!==48000||layout.channels!==1||![16,24].includes(layout.bits_per_sample)||layout.sample_count%1600||layout.sample_count>86400000)throw Error('Invalid long PCM master');
 const response=await fetch('/local/histoviva/long-speech/inspect',{method:'POST',mode:'same-origin',redirect:'error',credentials:'omit',headers:{'Content-Type':'application/octet-stream'},body:file});
 if(!response.ok||!response.headers.get('content-type')?.includes('application/json'))throw Error('Local WAV inspection failed');
 const result=await response.json();
 if(!result||typeof result.sha256!=='string'||!/^[a-f0-9]{64}$/.test(result.sha256)||Object.entries(layout).some(([k,v])=>result[k]!==v))throw Error('Local WAV parameters mismatch');
 return {...layout,sha256:result.sha256,within_existing_asset_byte_limit:false,storage_supported:false as const,alignment_status:'unresolved' as const};
}

export type NarrationMapEntry={source_start:number;source_end:number;spoken_start:number;spoken_end:number;kind:'copy'|'replace';reason?:string};
function text(value:unknown):string{
 if(typeof value!=='string'||!value.trim()||value.length>MAX_TEXT_UNITS)throw Error('Invalid narration text');
 // TextEncoder replaces unpaired surrogates, so reject them before hashing.
 for(let i=0;i<value.length;i++){
  const c=value.charCodeAt(i);
  if(c>=0xd800&&c<=0xdbff){const n=value.charCodeAt(++i);if(!(n>=0xdc00&&n<=0xdfff))throw Error('Invalid narration Unicode');}
  else if(c>=0xdc00&&c<=0xdfff)throw Error('Invalid narration Unicode');
 }
 return value;
}
function boundary(s:string,n:unknown):n is number{
 return typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=s.length&&!(n>0&&n<s.length&&s.charCodeAt(n)>=0xdc00&&s.charCodeAt(n)<=0xdfff);
}
function record(v:unknown):Record<string,unknown>{
 if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Invalid normalization entry');
 return v as Record<string,unknown>;
}
/** Explicit contiguous UTF-16 spans; exact UTF-8 hashes; no implicit normalization.
 * The spoken text is supplied reference text, not proof of what audio contains. */
export function validateHistovivaNarration(sourceInput:unknown,spokenInput:unknown,mapInput:unknown){
 const source=text(sourceInput),spoken=text(spokenInput);
 if(!Array.isArray(mapInput)||!mapInput.length||mapInput.length>MAX_MAP_ENTRIES)throw Error('Invalid normalization map');
 let si=0,ti=0;
 const normalization_map:NarrationMapEntry[]=mapInput.map(value=>{
  const x=record(value),{source_start,source_end,spoken_start,spoken_end,kind,reason}=x;
  if(!boundary(source,source_start)||!boundary(source,source_end)||!boundary(spoken,spoken_start)||!boundary(spoken,spoken_end)||source_start!==si||spoken_start!==ti||source_end<si||spoken_end<ti||(source_end===si&&spoken_end===ti))throw Error('Invalid normalization span or coverage');
  const a=source.slice(si,source_end),b=spoken.slice(ti,spoken_end);
  si=source_end;ti=spoken_end;
  if(kind==='copy'){
   if(a!==b||reason!==undefined)throw Error('Invalid normalization copy');
   return {source_start,source_end,spoken_start,spoken_end,kind};
  }
  if(kind!=='replace'||a===b||typeof reason!=='string'||!reason.trim()||reason.length>1024)throw Error('Explicit normalization reason required');
  text(reason);
  return {source_start,source_end,spoken_start,spoken_end,kind,reason};
 });
 if(si!==source.length||ti!==spoken.length)throw Error('Incomplete normalization map');
 return {source,spoken,normalization_map};
}
export async function inspectHistovivaNarration(sourceInput:unknown,spokenInput:unknown,mapInput:unknown){
 const {source,spoken,normalization_map}=validateHistovivaNarration(sourceInput,spokenInput,mapInput);
 const encoder=new TextEncoder();
 return {script_sha256:await sha256(encoder.encode(source).buffer),spoken_sha256:await sha256(encoder.encode(spoken).buffer),source_units:source.length,spoken_units:spoken.length,span_units:'utf16' as const,normalization_map,audio_text_verified:false as const,alignment_status:'unresolved' as const};
}

