/** Optional local motion input for the existing long draft renderer.
 * No new registry/renderer. An explicit 10 s source may repeat at each PCM piece.
 * Prior Art PNG remains mandatory and must match the clip's decoded first frame.
 */
import {createHash} from 'node:crypto';
import {createReadStream,createWriteStream,lstatSync,type Stats} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {dirname,join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
const MiB=1024*1024;
type Range={shot_id:string;asset_id:string;image_sha256:string};
export type LongMotion={shot_id:string;asset_id:string;image_sha256:string;sha256:string;bytes:number;mode:'repeat-per-piece';source:string;rights_evidence:string};
const fields=['shot_id','asset_id','image_sha256','sha256','bytes','mode','source','rights_evidence'];
const digest=(data:Buffer)=>createHash('sha256').update(data).digest('hex');
export function projectLongMotion(raw:unknown,ranges:readonly Range[]):LongMotion[]|undefined{
 if(raw===undefined)return undefined;
 if(!Array.isArray(raw)||!raw.length||raw.length>30)throw Error('Invalid motion source list');
 const seen=new Set<string>();let total=0;
 return raw.map((m:any)=>{
  if(!m||typeof m!=='object'||Array.isArray(m)||Object.keys(m).length!==fields.length||fields.some(k=>!Object.prototype.hasOwnProperty.call(m,k)))throw Error('Invalid motion source fields');
  const r=ranges.find(r=>r.shot_id===m.shot_id);
  if(!r||seen.has(m.shot_id)||m.asset_id!==r.asset_id||m.image_sha256!==r.image_sha256||typeof m.sha256!=='string'||!/^[a-f0-9]{64}$/.test(m.sha256)||!Number.isSafeInteger(m.bytes)||m.bytes<=0||m.bytes>64*MiB||m.mode!=='repeat-per-piece'||[m.source,m.rights_evidence].some(x=>typeof x!=='string'||!x.trim()||x.length>2048))throw Error('Invalid, duplicate or stale motion binding');
  total+=m.bytes;if(total>512*MiB)throw Error('Motion source quota');
  seen.add(m.shot_id);
  return {shot_id:m.shot_id,asset_id:m.asset_id,image_sha256:m.image_sha256,sha256:m.sha256,bytes:m.bytes,mode:m.mode,source:m.source,rights_evidence:m.rights_evidence};
 });
}
const same=(a:Stats,b:Stats)=>b.isFile()&&a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.mtimeMs===b.mtimeMs&&a.ctimeMs===b.ctimeMs;
async function fileHash(path:string,bytes:number){
 const h=createHash('sha256');let count=0;
 for await(const b of createReadStream(path,{highWaterMark:MiB})){count+=b.length;if(count>bytes)throw Error('Motion source changed');h.update(b);}
 if(count!==bytes)throw Error('Motion source size mismatch');return h.digest('hex');
}
const local=['-protocol_whitelist','file,pipe'];
const probe=(p:string)=>JSON.parse(execFileSync('ffprobe',['-v','error',...local,'-i',p,'-show_streams','-show_packets','-show_entries','stream=index,codec_type,codec_name,width,height,sample_aspect_ratio,avg_frame_rate,r_frame_rate,time_base,start_pts,duration_ts,color_space,color_primaries,color_transfer:packet=stream_index,pts,duration,size','-of','json'],{encoding:'utf8',timeout:30000,maxBuffer:2*MiB}));
const frameHash=(input:string,bytes?:Buffer)=>execFileSync('ffmpeg',['-v','error','-xerror','-nostdin',...local,...(bytes?['-f','image2pipe','-c:v','png']:[]),'-i',input,'-map','0:v:0','-frames:v','1','-pix_fmt','rgb24','-f','hash','-hash','sha256','-'],{input:bytes,encoding:'utf8',timeout:30000,maxBuffer:65536}).trim();
export async function verifyLongMotion(motion:LongMotion[]|undefined,requestPath:string,art:any,assets?:string){
 const files=new Map<string,string>();
 if(!motion)return files;
 for(const [i,m] of motion.entries()){
  // Only this deterministic sibling basename is accepted; no user-supplied path or URL.
  const name='motion-'+i+'.mp4',src=join(dirname(resolve(requestPath)),name),before=lstatSync(src);
  if(!before.isFile()||before.size!==m.bytes)throw Error('Missing, linked or changed motion source: '+name);
  const entry=art?.content?.assets?.find((a:any)=>a.id===m.asset_id);
  if(!entry||entry.mime!=='image/png'||entry.sha256!==m.image_sha256||typeof entry.base64!=='string'||!Number.isSafeInteger(entry.size)||entry.size<=0||entry.size>32*MiB||entry.base64.length!==Math.ceil(entry.size/3)*4)throw Error('Motion requires bound Art PNG');
  const png=Buffer.from(entry.base64,'base64');
  if(png.length!==entry.size||png.toString('base64')!==entry.base64||digest(png)!==m.image_sha256)throw Error('Motion reference PNG integrity mismatch');
  const path=assets?join(assets,name):src;
  if(assets)await pipeline(createReadStream(src,{highWaterMark:MiB}),createWriteStream(path,{flags:'wx'}));
  if(!same(before,lstatSync(src))||await fileHash(path,m.bytes)!==m.sha256)throw Error('Motion source SHA-256 mismatch: '+name);
  const d=probe(path),v=d.streams?.[0],packets=d.packets;
  if(d.streams?.length!==1||v?.codec_type!=='video'||v.codec_name!=='h264'||v.width!==3840||v.height!==2160||v.sample_aspect_ratio!=='1:1'||v.avg_frame_rate!=='30/1'||v.r_frame_rate!=='30/1'||v.start_pts!==0||[v.color_space,v.color_primaries,v.color_transfer].some(x=>x!=='bt709')||!Array.isArray(packets)||packets.length!==300)throw Error('Expected silent native UHD Rec.709 30 fps 10-second H.264 motion');
  const [num,den]=String(v.time_base).split('/').map(Number),ordered=packets.slice().sort((a:any,b:any)=>a.pts-b.pts);
  if(!Number.isSafeInteger(num)||!Number.isSafeInteger(den)||num<=0||den<=0||v.duration_ts*num!==10*den||ordered.some((p:any,k:number)=>p.stream_index!==v.index||!Number.isSafeInteger(p.pts)||p.pts*num*30!==k*den||!Number.isSafeInteger(p.duration)||p.duration*num*30!==den||!(Number(p.size)>0)))throw Error('Motion packet timeline mismatch');
  const progress=execFileSync('ffmpeg',['-v','error','-xerror','-nostdin','-threads','4',...local,'-i',path,'-map','0:v:0','-fps_mode','passthrough','-progress','pipe:1','-nostats','-f','null','-'],{encoding:'utf8',timeout:180000,maxBuffer:MiB});
  const frames=[...progress.matchAll(/^frame=(\d+)$/gm)].map(x=>Number(x[1]));
  if(frames.at(-1)!==300||frameHash(path)!==frameHash('pipe:0',png))throw Error('Motion decode or first-frame Art binding failed');
  if(!same(before,lstatSync(src)))throw Error('Motion source changed during validation');
  files.set(m.shot_id,name);
 }
 return files;
}
