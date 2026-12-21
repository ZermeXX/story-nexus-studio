/** Optional local motion input for the existing long draft renderer.
 * No new registry/renderer. Legacy 10 s source may repeat; new 4/6/8 s fragments are sequential.
 * Prior Art PNG remains mandatory and must match the clip's decoded first frame.
 */
import {createHash} from 'node:crypto';
import {validateMotionSources,motionSourceKey,type MotionSource} from '../src/utils/histovivaRenderMedia';
import {readFileSync,createReadStream,createWriteStream,lstatSync,type Stats} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {dirname,join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
const MiB=1024*1024;
type Range={shot_id:string;asset_id:string;image_sha256:string};
export type LongMotion=MotionSource;
const digest=(data:Buffer)=>createHash('sha256').update(data).digest('hex');
export function projectLongMotion(raw:unknown,ranges:readonly Range[]):LongMotion[]|undefined{
 if(raw===undefined)return undefined;
 const rows=validateMotionSources(raw);
 if(!rows.length)throw Error('Invalid motion source list');
 for(const m of rows){
  const r=ranges.find(r=>r.shot_id===m.shot_id);
  if(!r||m.asset_id!==r.asset_id||m.image_sha256!==r.image_sha256)throw Error('Stale motion binding');
 }
 return rows.map(m=>({...m}));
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
// v1 remains the bounded legacy JSON envelope; v2 has descriptor-only Art.
export function readArtSource(art:any,entry:any,index:number,requestPath:string):Buffer{
 if(!Number.isSafeInteger(entry?.size)||entry.size<=0||entry.size>32*MiB)throw Error('Art source size');
 let data:Buffer;
 if(art.version===2){
  if('base64' in entry)throw Error('Unexpected inline Art');
  const path=join(dirname(resolve(requestPath)),'art-source-'+index+'.bin'),st=lstatSync(path);
  if(!st.isFile()||st.size!==entry.size)throw Error('Missing or invalid Art source');
  data=readFileSync(path);
  if(!same(st,lstatSync(path)))throw Error('Art source changed');
 }else{
  if(typeof entry.base64!=='string'||entry.base64.length!==Math.ceil(entry.size/3)*4)throw Error('Art encoding');
  data=Buffer.from(entry.base64,'base64');
  if(data.toString('base64')!==entry.base64)throw Error('Art encoding');
 }
 if(data.length!==entry.size||digest(data)!==entry.sha256)throw Error('Art bytes mismatch');
 return data;
}
export async function verifyLongMotion(motion:LongMotion[]|undefined,requestPath:string,art:any,assets?:string){
 const files=new Map<string,string>();
 if(!motion)return files;
 for(const [i,m] of motion.entries()){
  // Only this deterministic sibling basename is accepted; no user-supplied path or URL.
  const name='motion-'+i+'.mp4',src=join(dirname(resolve(requestPath)),name),before=lstatSync(src);
  if(!before.isFile()||before.size!==m.bytes)throw Error('Missing, linked or changed motion source: '+name);
  const entries=art?.content?.assets,index=entries?.findIndex((a:any)=>a.id===m.asset_id)??-1,entry=entries?.[index];
  if(!entry||entry.mime!=='image/png'||entry.sha256!==m.image_sha256)throw Error('Motion requires bound Art PNG');
  const png=readArtSource(art,entry,index,requestPath);
  const path=assets?join(assets,name):src;
  if(assets)await pipeline(createReadStream(src,{highWaterMark:MiB}),createWriteStream(path,{flags:'wx'}));
  if(!same(before,lstatSync(src))||await fileHash(path,m.bytes)!==m.sha256)throw Error('Motion source SHA-256 mismatch: '+name);
  const seconds=m.mode==='sequence'?m.duration_seconds:10,expectedFrames=seconds*30;
  const d=probe(path),v=d.streams?.[0],packets=d.packets;
  if(d.streams?.length!==1||v?.codec_type!=='video'||v.codec_name!=='h264'||v.width!==3840||v.height!==2160||v.sample_aspect_ratio!=='1:1'||v.avg_frame_rate!=='30/1'||v.r_frame_rate!=='30/1'||v.start_pts!==0||[v.color_space,v.color_primaries,v.color_transfer].some(x=>x!=='bt709')||!Array.isArray(packets)||packets.length!==expectedFrames)throw Error('Expected silent native UHD Rec.709 30 fps H.264 motion, '+seconds+' seconds');
  const [num,den]=String(v.time_base).split('/').map(Number),ordered=packets.slice().sort((a:any,b:any)=>a.pts-b.pts);
  if(!Number.isSafeInteger(num)||!Number.isSafeInteger(den)||num<=0||den<=0||v.duration_ts*num!==seconds*den||ordered.some((p:any,k:number)=>p.stream_index!==v.index||!Number.isSafeInteger(p.pts)||p.pts*num*30!==k*den||!Number.isSafeInteger(p.duration)||p.duration*num*30!==den||!(Number(p.size)>0)))throw Error('Motion packet timeline mismatch');
  const progress=execFileSync('ffmpeg',['-v','error','-xerror','-nostdin','-threads','4',...local,'-i',path,'-map','0:v:0','-fps_mode','passthrough','-progress','pipe:1','-nostats','-f','null','-'],{encoding:'utf8',timeout:180000,maxBuffer:MiB});
  const frames=[...progress.matchAll(/^frame=(\d+)$/gm)].map(x=>Number(x[1]));
  if(frames.at(-1)!==expectedFrames||frameHash(path)!==frameHash('pipe:0',png))throw Error('Motion decode or first-frame Art binding failed');
  if(!same(before,lstatSync(src)))throw Error('Motion source changed during validation');
  files.set(motionSourceKey(m),name);
 }
 return files;
}
