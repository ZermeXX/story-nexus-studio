import {brandFrames,projectBrand,brandBadgeEvents} from '../src/utils/histovivaBrand';
import {open} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {inspectHistovivaWavLayout,inspectHistovivaNarration} from '../src/utils/histovivaVoiceInput';
import {projectHistovivaMasterBinding} from '../src/utils/histovivaMasterBinding';
import {draftWords} from '../src/utils/histovivaAnchorDraft';
import {projectPayload} from '../src/utils/projectPayload';
import {validateProject} from '../src/design-system/projectRegistry';
import {sha256} from './histoviva-local-preview-core';
import {projectMusic,motionSourceKey,type MotionSource} from '../src/utils/histovivaRenderMedia';
import {projectLongMotion} from './histoviva-long-motion';
export const LONG_PCM_READ_BYTES=1024*1024;
/** Read-only disk preflight. Same PCM header validation as Voice; fixed-size hash buffer.
 * No upload, persistent WAV, generated alignment or new canonical fields. */
export async function inspectLongMasterFile(path:string){
 const f=await open(path,'r');
 try{
  const before=await f.stat();
  if(!before.isFile())throw Error('Master must be a regular file');
  const layout=await inspectHistovivaWavLayout(before.size,async(offset,length)=>{
   const b=Buffer.alloc(length);const {bytesRead}=await f.read(b,0,length,offset);
   return b.subarray(0,bytesRead);
  },true);
  const hash=createHash('sha256'),buffer=Buffer.alloc(LONG_PCM_READ_BYTES);
  for(let pos=0;pos<before.size;){
   const length=Math.min(buffer.length,before.size-pos),{bytesRead}=await f.read(buffer,0,length,pos);
   if(bytesRead!==length)throw Error('Master changed during read');hash.update(buffer.subarray(0,bytesRead));pos+=bytesRead;
  }
  const after=await f.stat();
  if(before.size!==after.size||before.mtimeMs!==after.mtimeMs||before.ctimeMs!==after.ctimeMs)throw Error('Master changed during read');
  return {...layout,sha256:hash.digest('hex')};
 }finally{await f.close();}
}
type Boundary={shotId:string;wordId:string;edge:'start';sample:number};
type MotionRange={shot_id:string;asset_id:string;start_frame:number;end_frame:number};
type MotionPiece=MotionRange&{start_sample:number;end_sample:number;motion_key?:string};
type MotionBatch={start_frame:number;end_frame:number;pieces:MotionPiece[]};
/** Each sequence clip starts a new bounded batch; no source restart or artificial gap.
 * Only the last clip may be shortened. Parent anchors and the PCM clock stay intact. */
export function buildMotionBatches(ranges:readonly MotionRange[],sources:readonly MotionSource[]=[]):MotionBatch[]{
 const batches:MotionBatch[]=[];
 let separate=false;
 const piece=(r:MotionRange,pos:number,end:number,key?:string):MotionPiece=>({shot_id:r.shot_id,asset_id:r.asset_id,start_frame:pos,end_frame:end,start_sample:pos*1600,end_sample:end*1600,...(key?{motion_key:key}:{})});
 for(const r of ranges){
  const entries=sources.filter(m=>m.shot_id===r.shot_id);
  if(entries[0]?.mode==='sequence'){
   let pos=r.start_frame;
   for(const m of entries){
    if(m.mode!=='sequence'||pos>=r.end_frame)throw Error('Unneeded or mixed motion sequence fragment: '+r.shot_id);
    const end=Math.min(r.end_frame,pos+m.duration_seconds*30);
    batches.push({start_frame:pos,end_frame:end,pieces:[piece(r,pos,end,motionSourceKey(m))]});pos=end;
   }
   if(pos!==r.end_frame)throw Error('Motion sequence does not cover shot: '+r.shot_id);
   separate=true;
  }else{
   for(let pos=r.start_frame;pos<r.end_frame;){
    let batch=batches[batches.length-1];
    if(separate||!batch||batch.pieces.length>=8||pos-batch.start_frame>=300){batch={start_frame:pos,end_frame:pos,pieces:[]};batches.push(batch);separate=false;}
    const end=Math.min(r.end_frame,batch.start_frame+300);
    batch.pieces.push(piece(r,pos,end));batch.end_frame=end;pos=end;
   }
  }
 }
 return batches;
}
/** Transient plan only. All timing remains unverified, canonical payload is unchanged.
 * Each render batch has <=8 shots and <=10 seconds of source PCM; split a long shot
 * without inventing word anchors. Frame/sample coverage is exact and contiguous. */
export async function prepareLongMontagePlan(raw:any,masterPath:string,request:any){
 if(!raw||raw.format!=='story-nexus-project'||raw.version!==1||!raw.content||raw.sha256!==sha256(JSON.stringify(raw.content)))throw Error('Project checksum mismatch');
 const {project}=raw.content;
 if(!validateProject(project)||project.workspaceId!=='histoviva'||project.archived)throw Error('Invalid Histoviva project');
 const payload=projectPayload(raw.content.payload,'histoviva');
 if(payload.schemaVersion!==2||!payload.histoviva_master)throw Error('V2 master required');
 const binding=projectHistovivaMasterBinding(payload.histoviva_master);
 if(!request||!['manual-long-4k-draft','synthetic-long-4k-pilot'].includes(request.mode)||request.project_id!==project.projectId||request.revision!==project.revision||binding.project_id!==project.projectId||binding.revision!==project.revision||request.wav_sha256!==binding.master_audio.sha256||request.spoken_sha256!==binding.spoken_sha256||payload.script!==binding.source_text)throw Error('Long draft scope mismatch');
 // Legacy boundary files omit these fields. Reject contradicting claims when supplied.
 if((request.script_sha256!==undefined&&request.script_sha256!==binding.script_sha256)||
    (request.production_ready!==undefined&&request.production_ready!==false)||
    (request.audio_text_verified!==undefined&&request.audio_text_verified!==false)||
    (request.alignment_status!==undefined&&request.alignment_status!=='unresolved'))throw Error('Invalid draft scope or verification claims');
 const narration=await inspectHistovivaNarration(payload.script,binding.spoken_text,binding.normalization_map);
 if(narration.script_sha256!==binding.script_sha256||narration.spoken_sha256!==binding.spoken_sha256||JSON.stringify(narration.normalization_map)!==JSON.stringify(binding.normalization_map))throw Error('Narration mismatch');
 const actual=await inspectLongMasterFile(masterPath),master=binding.master_audio;
 for(const key of ['sha256','format','sample_rate','sample_count','channels','bits_per_sample','file_bytes','data_bytes','data_offset'] as const)if(actual[key]!==master[key])throw Error('Master binding mismatch: '+key);
 if(master.sample_rate!==48000||master.channels!==1||![16,24].includes(master.bits_per_sample)||master.sample_count%1600||(request.mode==='synthetic-long-4k-pilot'?(master.sample_count<11*48000||master.sample_count>20*48000):(master.sample_count<16*60*48000||master.sample_count>20*60*48000)))throw Error('Long draft requires frame-aligned 48k mono PCM16/24 in selected duration range');
 const shots=payload.production?.narrative_scenes?.flatMap(s=>s.shots??[])??[];
 if(shots.length<2||shots.length>1000||!Array.isArray(request.boundaries)||request.boundaries.length!==shots.length)throw Error('Explicit canonical shot boundaries required');
 const words=new Map(draftWords(binding.spoken_text).map((w,i)=>[w.id,i]));
 const boundaries:Boundary[]=request.boundaries;
 let previousSample=-1,previousWord=-1;
 const ranges=shots.map((s,i)=>{
  const b=boundaries[i],word=b&&words.get(b.wordId);
  if(!b||b.shotId!==s.shot_id||b.edge!=='start'||word===undefined||word<=previousWord||!Number.isSafeInteger(b.sample)||b.sample%1600||b.sample<=previousSample||b.sample>=master.sample_count||(i===0&&b.sample!==0))throw Error('Invalid manual boundary');
  if(!s.asset_id||s.asset_project_id!==project.projectId||!s.sha256||s.rights_status!=='cleared'||s.review_status!=='reviewed')throw Error('Unbound or unreviewed image');
  previousSample=b.sample;previousWord=word;
  return {shot_id:s.shot_id,asset_id:s.asset_id,image_sha256:s.sha256,provenance_revision:s.provenance_revision,word_id:b.wordId,start_frame:b.sample/1600,end_frame:0};
 });
 for(let i=0;i<ranges.length;i++)ranges[i].end_frame=ranges[i+1]?.start_frame??master.sample_count/1600;
 const motion_sources=projectLongMotion(request.motion_sources,ranges);
 const batches=buildMotionBatches(ranges,motion_sources);
 const brand=projectBrand(request.brand),narration_frames=master.sample_count/1600;
 if(brand&&(brand.logo||brand.outro||brand.intro||brand.subscribe||brand.badges)&&request.mode!=='manual-long-4k-draft')throw Error('Brand assets require manual long 4K draft');
 const frames=brandFrames(narration_frames,brand);
 if(brand?.intro&&!ranges.some(r=>r.start_frame===brand.introAfterFrame))throw Error("Intro must use an existing shot boundary");
 const badgeEvents=brandBadgeEvents(brand,payload.production?.narrative_scenes??[],ranges);
 const music_source=projectMusic(request.music_source);
 return {...(brand?{brand,narration_frames,badgeEvents}:{}),...(music_source?{music_source}:{}),...(motion_sources?{motion_sources}:{}),mode:request.mode,project_id:project.projectId,revision:project.revision,wav_sha256:master.sha256,spoken_sha256:binding.spoken_sha256,master_audio:master,frames,fps:30,resolution:'4k',ranges,batches,pcm_read_buffer_bytes:LONG_PCM_READ_BYTES,anchor_status:'manual-unverified',audio_text_verified:false,alignment_status:'unresolved',production_ready:false,physical_mp4_verified:false};
}
