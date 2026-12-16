import {draftWords,emptyDraft,setDraftMark} from '../src/utils/histovivaAnchorDraft';
import {histovivaPreviewProfile} from '../src/utils/histovivaPreviewProfiles';
import {projectPayload} from '../src/utils/projectPayload';
import {prepareLocalPreview,sha256} from './histoviva-local-preview-core';

type Boundary={shotId:string;wordId:string;edge:'start'|'end';sample:number};
export async function prepareMultiPreview(raw:any,wav:Uint8Array,images:Uint8Array[],request:any){
 const payload=projectPayload(raw?.content?.payload,'histoviva'),binding=payload.histoviva_master;
 if(!binding||request.project_id!==binding.project_id||request.revision!==binding.revision||request.wav_sha256!==binding.master_audio.sha256||request.spoken_sha256!==binding.spoken_sha256)throw Error('Diagnostic anchor scope mismatch');
 const shots=payload.production?.narrative_scenes?.flatMap(s=>s.shots??[])??[];
 if(shots.length<2||shots.length>8||images.length!==shots.length||!Array.isArray(request.boundaries)||request.boundaries.length!==shots.length)throw Error('Require two to eight canonical shots and explicit boundaries');
 const profile=histovivaPreviewProfile(request.mode),full=profile.resolution!=='720p';
 const rate=binding.master_audio.sample_rate,count=binding.master_audio.sample_count;
 if(rate!==48000||count%1600!==0||count>profile.maxSeconds*48000)throw Error('Diagnostic requires frame-aligned 48k PCM within the selected duration limit');
 const words=draftWords(binding.spoken_text);
 let history=emptyDraft();
 const boundaries:Boundary[]=request.boundaries;
 const plans=[];
 for(let i=0;i<shots.length;i++){
  const b=boundaries[i];
  if(!b||b.shotId!==shots[i].shot_id||b.edge!=='start'||!Number.isSafeInteger(b.sample)||b.sample%1600!==0||b.sample>=count||(i===0?b.sample!==0:b.sample<=boundaries[i-1].sample))throw Error('Invalid explicit shot boundary');
  history=setDraftMark(history,words,b.wordId,b.edge,b.sample,count);
  if(history.present.length!==i+1)throw Error('Duplicate anchor');
  plans.push(await prepareLocalPreview(raw,wav,b.shotId,images[i]));
  if(profile.resolution==='4k'){const png=images[i];if(png.length<24||String.fromCharCode(...png.subarray(12,16))!=='IHDR')throw Error('PNG dimensions unavailable');const view=new DataView(png.buffer,png.byteOffset,png.byteLength);if(view.getUint32(16)<3840||view.getUint32(20)<2160)throw Error('4K preview requires source PNG at least 3840x2160');}
 }
 const ranges=boundaries.map((b,i)=>({shot_id:b.shotId,word_id:b.wordId,start_sample:b.sample,end_sample:boundaries[i+1]?.sample??count,start_frame:b.sample/1600,end_frame:(boundaries[i+1]?.sample??count)/1600,image_sha256:sha256(images[i])}));
 const first=plans[0];
 const timeline=ranges.map((r,i)=>({...first.manifest.timeline[0],file_name:'still-'+i+'.png',duration_sec:(r.end_frame-r.start_frame)/30,ambient_audio:{file_name:'segment-'+i+'.wav',volume:1}}));
 return {manifest:{...first.manifest,timeline,export_settings:{...first.manifest.export_settings,resolution:profile.resolution,...(full?{preset:'veryfast',crf:20,bitrate_mbps:profile.bitrate}: {})}},evidence:{...first.evidence,mode:full?request.mode:'synthetic-multishot-diagnostic',resolution:profile.resolution,frames:count/1600,ranges,anchor_status:full?'manual-unverified':'synthetic-only',production_ready:false,audio_text_verified:false,alignment_status:'unresolved'}};
}
