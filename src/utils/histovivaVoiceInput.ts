// Read-only Histoviva Voice input diagnostics; not an alignment or publication path.
// A deliberately bounded PCM subset. Inspection limit is NOT a storage quota.
export const WAV_INSPECTION_LIMIT=128*1024*1024;
const EXISTING_ASSET_LIMIT=32*1024*1024;
const MAX_CHUNKS=4096,MAX_TEXT_UNITS=262144,MAX_MAP_ENTRIES=16384;

async function sha256(bytes:ArrayBuffer):Promise<string>{
 if(!globalThis.crypto?.subtle)throw Error('Web Crypto unavailable');
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}

/** sample_count counts sample frames per channel, not interleaved scalar values. */
export async function inspectHistovivaWav(file:Blob){
 if(!(file instanceof Blob)||file.size<44||file.size>WAV_INSPECTION_LIMIT)throw Error('WAV inspection size limit');
 const buffer=await file.arrayBuffer();
 if(buffer.byteLength!==file.size)throw Error('WAV size mismatch');
 const v=new DataView(buffer);
 const tag=(offset:number)=>String.fromCharCode(v.getUint8(offset),v.getUint8(offset+1),v.getUint8(offset+2),v.getUint8(offset+3));
 const u16=(offset:number)=>v.getUint16(offset,true),u32=(offset:number)=>v.getUint32(offset,true);
 if(tag(0)!=='RIFF'||tag(8)!=='WAVE'||u32(4)+8!==buffer.byteLength)throw Error('Invalid RIFF/WAVE size or signature');
 let fmt:{channels:number;sample_rate:number;bits_per_sample:number;block_align:number;byte_rate:number}|undefined;
 let data:{offset:number;bytes:number}|undefined;
 let offset=12,chunks=0;
 while(offset<buffer.byteLength){
  if(++chunks>MAX_CHUNKS||buffer.byteLength-offset<8)throw Error('Invalid WAV chunk header or count');
  const kind=tag(offset),size=u32(offset+4),start=offset+8,end=start+size,next=end+(size%2);
  if(end>buffer.byteLength||next>buffer.byteLength)throw Error('Invalid WAV chunk bounds or padding');
  if(size%2&&v.getUint8(end)!==0)throw Error('Invalid WAV padding');
  if(kind==='fmt '){
   if(fmt||data||(size!==16&&size!==18))throw Error('Invalid or duplicate WAV fmt');
   if(u16(start)!==1||(size===18&&u16(start+16)!==0))throw Error('Unsupported WAV PCM format');
   const channels=u16(start+2),sample_rate=u32(start+4),byte_rate=u32(start+8),block_align=u16(start+12),bits_per_sample=u16(start+14);
   if(![1,2].includes(channels)||sample_rate<8000||sample_rate>192000||![8,16,24,32].includes(bits_per_sample))throw Error('Unsupported PCM parameters');
   if(block_align!==channels*bits_per_sample/8||byte_rate!==sample_rate*block_align)throw Error('Invalid PCM blockAlign or byteRate');
   fmt={channels,sample_rate,bits_per_sample,block_align,byte_rate};
  }else if(kind==='data'){
   if(!fmt||data||!size||size%fmt.block_align!==0)throw Error('Invalid or duplicate WAV data');
   data={offset:start,bytes:size};
  }else if(kind==='LIST'&&size>=4&&tag(start)==='wavl')throw Error('Unsupported segmented WAV data');
  offset=next;
 }
 if(!fmt||!data||offset!==buffer.byteLength)throw Error('Missing WAV fmt or data');
 const sample_count=data.bytes/fmt.block_align;
 return {format:'pcm-integer' as const,...fmt,sample_count,duration_sec:sample_count/fmt.sample_rate,data_offset:data.offset,data_bytes:data.bytes,file_bytes:file.size,sha256:await sha256(buffer),within_existing_asset_byte_limit:file.size<=EXISTING_ASSET_LIMIT,storage_supported:false as const,alignment_status:'unresolved' as const};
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
