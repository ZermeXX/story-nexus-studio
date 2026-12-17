import {masterClockArgs,checkMasterClock} from './histoviva-master-clock';
import {histovivaPreviewProfile} from '../src/utils/histovivaPreviewProfiles';
import {prepareMultiPreview} from './histoviva-local-preview-multi';
import {execFileSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync,rmSync,statSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {prepareLocalPreview,assertRendererBytes,sha256,RENDERER_COMMIT} from './histoviva-local-preview-core';

async function main(){
 const args=process.argv.slice(2);
 if(args.length!==6)throw Error('Usage: bun deployment/histoviva-local-preview.ts project.json master.wav shot-id still.png renderer-checkout new-output-directory');
 const [backup,wavPath,shotId,imagePath,checkout,target]=args;
 const read=(p:string,max:number)=>{if(statSync(p).size>max)throw Error('Input size limit');const data=readFileSync(p);if(data.length>max)throw Error('Input size limit');return data;};
 const wav=read(wavPath,128*1024*1024),raw=JSON.parse(read(backup,128*1024*1024).toString('utf8'));
 const multi=shotId==='--synthetic-multi';
 const request=multi?JSON.parse(read(imagePath,1024*1024).toString('utf8')):null;
 const images=multi?(Array.isArray(request.boundaries)&&request.boundaries.length>=2&&request.boundaries.length<=8?request.boundaries.map((_:unknown,i:number)=>read(resolve(imagePath,'..','still-'+i+'.png'),32*1024*1024)):(()=>{throw Error('Invalid diagnostic boundaries')})()):[read(imagePath,32*1024*1024)];
 const plan=multi?await prepareMultiPreview(raw,wav,images,request):await prepareLocalPreview(raw,wav,shotId,images[0]);
 const source=execFileSync('git',['-C',resolve(checkout),'show',RENDERER_COMMIT+':assemble_scenes.py'],{maxBuffer:1024*1024});
 assertRendererBytes(source);
 const work=mkdtempSync(join(tmpdir(),'nexus-diagnostic-'));
 try{
  const assets=join(work,'assets');mkdirSync(assets);
  if(multi){for(let i=0;i<images.length;i++)writeFileSync(join(assets,'still-'+i+'.png'),images[i]);}else writeFileSync(join(assets,'still.png'),images[0]);writeFileSync(join(assets,'master.wav'),wav);
  writeFileSync(join(work,'assemble_scenes.py'),source);
  writeFileSync(join(work,'manifest.json'),JSON.stringify(plan.manifest));
  const env={PATH:process.env.PATH??'/usr/bin:/bin',HOME:work,TMPDIR:work,NEXUS_LOCAL_ONLY:'1',PYTHONNOUSERSITE:'1',LANG:'C.UTF-8'};
  const run=(command:string,args:string[],capture=false)=>execFileSync(command,args,{cwd:work,env,timeout:180000,maxBuffer:8*1024*1024,stdio:capture?['ignore','pipe','pipe']:['ignore','ignore','pipe']});
  if(multi){
   const ranges=(plan.evidence as Awaited<ReturnType<typeof prepareMultiPreview>>['evidence']).ranges;
   for(let i=0;i<ranges.length;i++){const r=ranges[i];run('ffmpeg',['-v','error','-xerror','-i',join(assets,'master.wav'),'-af','atrim=start_sample='+r.start_sample+':end_sample='+r.end_sample+',asetpts=N/SR/TB','-c:a','pcm_s16le',join(assets,'segment-'+i+'.wav')]);}
  }
  const profile=histovivaPreviewProfile(multi?request.mode:'synthetic-diagnostic'),full=profile.resolution!=='720p';
  const {width,height}=profile;
  run('python3',['-I','assemble_scenes.py','manifest.json','--assets-dir','assets',...(full?[]:['--preview-only'])]);
  const name='diagnostic_unsynchronized_720p_preview.mp4',rawFile=join(work,'output',full?'diagnostic_unsynchronized.mp4':name),file=join(work,name);
  // Renderer concat/mux can introduce AAC priming offset into video timestamps.
  // Preserve every decoded frame; rebuild the CFR clock from frame index.
  const rawProbe=JSON.parse(run('ffprobe',['-v','error','-count_frames','-show_streams','-of','json',rawFile],true).toString());
  const rawVideo=rawProbe.streams.find((s:any)=>s.codec_type==='video');
  if(rawVideo?.codec_name!=='h264'||rawVideo.width!==width||rawVideo.height!==height||Number(rawVideo.nb_read_frames)!==plan.evidence.frames)throw Error('Unexpected source video before clock repair');
  run('ffmpeg',['-v','error','-xerror','-i',rawFile,...masterClockArgs(join(assets,'master.wav'),plan.evidence.frames),'-vf','setpts=N/(30*TB)','-r','30','-fps_mode','cfr','-c:v','libx264','-preset',full?'veryfast':'ultrafast','-crf',full?'20':'24','-pix_fmt','yuv420p',...(profile.resolution==='4k'?['-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-maxrate','45M','-bufsize','90M']:[]),'-movflags','+faststart',file]);
  checkMasterClock(file,plan.evidence.frames);
  const probe=JSON.parse(run('ffprobe',['-v','error','-count_frames','-show_streams','-of','json',file],true).toString());
  const video=probe.streams.find((s:any)=>s.codec_type==='video'),audio=probe.streams.find((s:any)=>s.codec_type==='audio');
  if(video?.codec_name!=='h264'||video.width!==width||video.height!==height||video.avg_frame_rate!=='30/1'||Number(video.start_time)!==0||Math.abs(Number(video.duration)-plan.evidence.frames/30)>1e-6||Number(video.nb_read_frames)!==plan.evidence.frames||audio?.codec_name!=='aac'||Number(audio.sample_rate)!==48000||audio.channels!==2||!Number.isFinite(Number(audio.duration))||Math.abs(Number(audio.duration)-plan.evidence.frames/30)>1/30+1e-6)throw Error('Physical MP4 validation failed: '+JSON.stringify({expectedFrames:plan.evidence.frames,video,audio}));
  if(profile.resolution==='4k'&&(video.color_space!=='bt709'||video.color_primaries!=='bt709'||video.color_transfer!=='bt709'))throw Error('Rec.709 metadata mismatch');
  run('ffmpeg',['-v','error','-xerror','-i',file,'-map','0:v:0','-map','0:a:0','-f','null','-']);
  const result={...plan.evidence,physical_mp4_verified:true,output_sha256:sha256(readFileSync(file)),output_bytes:statSync(file).size};
  const out=resolve(target);mkdirSync(out);
  try{copyFileSync(file,join(out,name));writeFileSync(join(out,'diagnostic-report.json'),JSON.stringify(result,null,2));}
  catch(e){rmSync(out,{recursive:true,force:true});throw e;}
  console.log(JSON.stringify(result,null,2));
 }finally{rmSync(work,{recursive:true,force:true});}
}
main().catch(e=>{console.error('Diagnostic export failed:',e instanceof Error?e.message:String(e));process.exitCode=1;});
