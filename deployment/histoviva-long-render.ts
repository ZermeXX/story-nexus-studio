import {applyBrandAudio,verifyBrand} from './histoviva-brand';
import {brandFrames,projectBrand,brandKeys,BRAND_ASSETS} from '../src/utils/histovivaBrand';
import {verifyPreparedStillFiles,verifyUhdPng} from './histoviva-long-stills';
import {projectPreparedStills,noStillMotionOverlap} from '../src/utils/histovivaPreparedStills';
import {verifyLongMusic,mixedMasterArgs} from './histoviva-long-music';
import {masterClockArgs,checkMasterClock} from './histoviva-master-clock';
import {createHash} from 'node:crypto';
import {createReadStream,createWriteStream,readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync,statSync,renameSync} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {execFileSync,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {HCQS_VALIDATOR_SHA256,HCQS_RECEIPT_FILE} from './histoviva-hcqs-handoff';
import {bindLongDraftInputs,buildLongDraftReport} from './histoviva-long-package';
import {join,resolve,dirname,isAbsolute} from 'node:path';
import {longDiskBudget,assertLongDisk} from './histoviva-long-disk';
import {streamLongRender} from './histoviva-long-stream';
import {prepareLongMontagePlan} from './histoviva-long-plan';
import {ART_COUNT,ART_BYTES} from '../src/utils/histovivaMediaBudget';
import {readArtSource,verifyLongMotion} from './histoviva-long-motion';
import {motionSourceKey} from '../src/utils/histovivaRenderMedia';
import {RENDERER_COMMIT,sha256} from './histoviva-local-preview-core';
import {loadPinnedRenderer} from './histoviva-pinned-renderer';
import {verifyAssetIntegrity,type AssetMetadata} from '../src/components/art/assetMetadata';
import {validateProject} from '../src/design-system/projectRegistry';
const readJson=(p:string,max:number)=>{if(!statSync(p).isFile()||statSync(p).size>max)throw Error('Input limit');const b=readFileSync(p);if(b.length>max)throw Error('Input limit');return JSON.parse(b.toString('utf8'));};
const hashFile=async(p:string)=>{const h=createHash('sha256');for await(const b of createReadStream(p,{highWaterMark:1024*1024}))h.update(b);return h.digest('hex');};
async function verifyInputs(raw:any,master:string,request:any,art:any,requestPath:string,assets?:string){
  const plan=await prepareLongMontagePlan(raw,master,request);
  const a=art?.content,project=raw.content.project;
  if(art?.format!=='nexus-art-catalog'||![1,2].includes(art.version)||!a||art.sha256!==sha256(JSON.stringify(a))||!validateProject(a.project)||a.project.workspaceId!==project.workspaceId||a.project.projectId!==project.projectId||a.project.revision!==project.revision||a.project.archived||!Array.isArray(a.assets)||a.assets.length>(art.version===2?ART_COUNT:30)||!Array.isArray(a.usedIds)||a.usedIds.length>100000||new Set(a.usedIds).size!==a.usedIds.length)throw Error('Art catalog scope or checksum mismatch');
  const stills=projectPreparedStills(request.prepared_stills);noStillMotionOverlap(stills,plan.motion_sources??[]);
  const catalog=new Map<string,{meta:AssetMetadata;name:string}>();
  let total=0;
  for(const [index,entry] of a.assets.entries()){
   if(!entry||typeof entry.id!=='string'||!entry.id||entry.id.length>256||catalog.has(entry.id)||!a.usedIds.includes(entry.id)||!Number.isSafeInteger(entry.size)||entry.size<=0||entry.size>32*1024*1024||typeof entry.name!=='string'||!['image/png','image/jpeg','image/webp'].includes(entry.mime)||!entry.metadata)throw Error('Invalid Art entry');
   total+=entry.size;if(total>(art.version===2?ART_BYTES:32*1024*1024))throw Error('Art quota');
   const data=readArtSource(art,entry,index,requestPath);
   const file=new File([new Uint8Array(data)],entry.name,{type:entry.mime});
   await verifyAssetIntegrity({id:entry.id,file,category:entry.category,metadata:entry.metadata});
   const name='art-'+catalog.size+(entry.mime==='image/png'?'.png':entry.mime==='image/jpeg'?'.jpg':'.webp');
   if(plan.ranges.some(r=>r.asset_id===entry.id)&&!stills.some(m=>m.asset_id===entry.id)){
    if(entry.mime!=='image/png')throw Error('UHD source dimensions required');
    verifyUhdPng(data,entry.id);
    if(assets)writeFileSync(join(assets,name),data,{flag:'wx'});
   }
   catalog.set(entry.id,{meta:entry.metadata,name});
  }
  const provenance=(m:AssetMetadata)=>JSON.stringify(m.provenance?[m.provenance.sourceType,m.provenance.sourceUrl,m.provenance.author,m.provenance.license,m.provenance.comment,m.provenance.reconstruction]:null);
  for(const r of plan.ranges){
   const e=catalog.get(r.asset_id);if(!e||e.meta.sha256!==r.image_sha256||(e.meta.provenanceRevision??0)!==r.provenance_revision)throw Error('Art binding missing or stale: '+r.shot_id);
   if(e.meta.kind==='derivative'){const original=catalog.get(e.meta.parentAssetId!);if(!original||original.meta.kind!=='original'||provenance(original.meta)!==provenance(e.meta))throw Error('Art lineage mismatch');}
  }
  const prepared=verifyPreparedStillFiles(stills,[...catalog.entries()].map(([id,value])=>({id,metadata:value.meta})),plan.ranges,requestPath,assets);
  for(const [id,name] of prepared)catalog.get(id)!.name=name;
  const motionFiles=await verifyLongMotion(plan.motion_sources,requestPath,art,assets);
  const music=await verifyLongMusic(plan.music_source,requestPath,assets);
  return {plan,catalog,motionFiles,music};
}
async function main(){
 const args=process.argv.slice(2);
 if(args[0]==='--preflight'){
  if(args.length!==5)throw Error('Usage: --preflight project.json master.wav boundaries.json art.json');
  const [,project,master,boundaries,art]=args;
  const request=readJson(boundaries,2*1024*1024);
  if(request?.mode!=='manual-long-4k-draft')throw Error('Manual long 4K request required');
  const {plan}=await verifyInputs(readJson(project,16*1024*1024),master,request,readJson(art,80*1024*1024),boundaries);
  await verifyBrand(plan.brand,process.env.NEXUS_HISTOVIVA_BRAND_DIR);
  console.log(JSON.stringify({inputs_checked:true,project_id:plan.project_id,revision:plan.revision,shots:plan.ranges.length,
   png_files:new Set(plan.ranges.map(r=>r.asset_id)).size,frames:plan.frames,batches:plan.batches.length,
   production_ready:false,physical_mp4_verified:false,alignment_status:'unresolved',audio_text_verified:false}));
  return;
 }
 const [projectPath,masterPath,requestPath,artPath,checkout,target,...extra]=args;
 if(!target||extra.length)throw Error('Usage: bun deployment/histoviva-long-render.ts project.json master.wav boundaries.json existing-art-catalog.json renderer-checkout new-output-dir');
 const raw=readJson(projectPath,16*1024*1024),request=readJson(requestPath,2*1024*1024),art=readJson(artPath,80*1024*1024);
 const targetPath=resolve(target),parent=dirname(targetPath);
 const compact=request.mode==='manual-long-4k-draft';
 const workRoot=process.env.NEXUS_UHD_WORK_DIR??parent;
 if(!isAbsolute(workRoot))throw Error('UHD work directory must be absolute');
 const masterSize=statSync(masterPath).size;
 const mediaBytes=(Array.isArray(request.motion_sources)?request.motion_sources.reduce((n:number,m:any)=>n+(Number(m?.bytes)||0),0):0)+(request.music_source?Number(request.music_source.bytes):0);
 if(compact){
  const frames=brandFrames(raw?.content?.payload?.histoviva_master?.master_audio?.sample_count/1600,projectBrand(request.brand));
  const budget=longDiskBudget(frames,masterSize,mediaBytes,projectPreparedStills(request.prepared_stills).reduce((n,m)=>n+m.bytes,0),art.version===2?art.content.assets.reduce((n:number,a:any)=>n+a.size,0):32*1024*1024);
  assertLongDisk(parent,workRoot,budget.output,budget.work+(request.brand?brandKeys(projectBrand(request.brand)!).reduce((n,k)=>n+BRAND_ASSETS[k].bytes,0):0)+(request.brand?.badges?64*1024*1024:0));
 }else{
  // Preserve the already accepted short synthetic CLI path.
  if(request.mode!=='synthetic-long-4k-pilot')throw Error('Invalid long render mode');
  assertLongDisk(parent,workRoot,0,Math.ceil(20*52e6/8*5+512*1024*1024));
 }
 // Use exactly the accepted action-3 validator bytes from the local checkout.
 const qcSource=readFileSync(fileURLToPath(new URL('./histoviva-hcqs-media.py',import.meta.url)));
 if(sha256(qcSource)!==HCQS_VALIDATOR_SHA256)throw Error('HCQS validator integrity mismatch');
 const work=mkdtempSync(join(workRoot,'.nexus-long-'));
 let stage:string|undefined,ownedOutput=false,success=false;
 try{
  const assets=join(work,'assets');mkdirSync(assets);
  const qcScript=join(work,'hcqs-media.py');writeFileSync(qcScript,qcSource,{flag:'wx'});
  const master=join(assets,'master.wav'),size=statSync(masterPath).size;
  if(size<44||size>180*1024*1024||!statSync(masterPath).isFile())throw Error('Master input limit');
  await pipeline(createReadStream(masterPath,{start:0,end:size-1,highWaterMark:1024*1024}),createWriteStream(master,{flags:'wx'}));
  const {plan,catalog,motionFiles,music}=await verifyInputs(raw,master,request,art,requestPath,assets);
  const brand=await verifyBrand(plan.brand,process.env.NEXUS_HISTOVIVA_BRAND_DIR,assets);
  const narrationFrames=plan.master_audio.sample_count/1600;
  // Private verified master copy, only bounded piece WAVs; exact PCM24 retained.
  const timeline=[];let previousPiece:typeof plan.batches[number]['pieces'][number]|undefined;const bits=plan.master_audio.bits_per_sample,align=bits/8;
  for(const b of plan.batches)for(const piece of b.pieces){
   const i=timeline.length,segment='pcm-'+i+'.wav',bytes=(piece.end_sample-piece.start_sample)*align;
   const h=Buffer.alloc(44);h.write('RIFF');h.writeUInt32LE(bytes+36+(bytes%2),4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);h.writeUInt32LE(48000,24);h.writeUInt32LE(48000*align,28);h.writeUInt16LE(align,32);h.writeUInt16LE(bits,34);h.write('data',36);h.writeUInt32LE(bytes,40);
   const dest=join(assets,segment);writeFileSync(dest,h,{flag:'wx'});
   await pipeline(createReadStream(master,{start:plan.master_audio.data_offset+piece.start_sample*align,end:plan.master_audio.data_offset+piece.end_sample*align-1,highWaterMark:1024*1024}),createWriteStream(dest,{flags:'a'}));
   if(bytes%2)writeFileSync(dest,Buffer.alloc(1),{flag:'a'});
   if(statSync(dest).size!==44+bytes+(bytes%2))throw Error('PCM piece size mismatch');
   const continuation=previousPiece!==undefined&&previousPiece.shot_id===piece.shot_id&&previousPiece.asset_id===piece.asset_id&&previousPiece.end_frame===piece.start_frame&&previousPiece.end_sample===piece.start_sample&&!piece.motion_key&&!previousPiece.motion_key;
   const legacy=plan.motion_sources?.find(m=>m.shot_id===piece.shot_id&&m.mode==='repeat-per-piece');
   const motion=piece.motion_key?motionFiles.get(piece.motion_key):legacy?motionFiles.get(motionSourceKey(legacy)):undefined;
   if(piece.motion_key&&!motion)throw Error('Missing verified motion fragment');
   timeline.push({...(continuation?{allow_video_reuse:true}:{}),file_name:motion??catalog.get(piece.asset_id)!.name,ambient_audio:{file_name:segment,volume:1},duration_sec:(piece.end_frame-piece.start_frame)/30,video_duration_mode:'freeze',...(motion?{camera_policy:'native'}:{}),camera_movement:'static',source_audio_enabled:false,adaptive_audio:false,audio_ducking:false,transition:'cut',brand_identity_visible:false});
   previousPiece=piece;
  }
  const source=loadPinnedRenderer(resolve(checkout));
  writeFileSync(join(work,'assemble_scenes.py'),source);
  const makeManifest=(pieces:unknown[],includeMaster=false)=>({project_name:'long_unverified_draft',timeline:pieces,...(includeMaster?{master_audio:{file_name:'master.wav'}}:{}),export_settings:{fps:30,resolution:'4k',preset:'veryfast',crf:20,bitrate_mbps:35,preview_duration_sec:3,brand_identity:{enabled:false},lower_third_config:{enabled:false}}});
  const env={PATH:process.env.PATH??'/usr/bin:/bin',HOME:work,TMPDIR:work,NEXUS_LOCAL_ONLY:'1',PYTHONNOUSERSITE:'1',LANG:'C.UTF-8'};
  const run=(command:string,args:string[],capture=false)=>execFileSync(command,args,{cwd:work,env,timeout:3*60*60*1000,maxBuffer:8*1024*1024,stdio:capture?['ignore','pipe','inherit']:['ignore','inherit','inherit']});
  const probe=(p:string,count=true)=>JSON.parse(run('ffprobe',['-v','error',...(count?['-count_frames']:[]),'-show_streams','-of','json',p],true).toString());
  // Stage on the final filesystem so verified output is renamed, never copied.
  stage=mkdtempSync(join(parent,'.nexus-output-'));
  const file=join(stage,'draft.mp4');
  const audioArgs=applyBrandAudio(plan.music_source&&music?mixedMasterArgs(master,narrationFrames,plan.music_source,music):masterClockArgs(master,narrationFrames),brand,plan.brand,narrationFrames);
  const encoderArgs=[...audioArgs,'-vf','setpts=N/(30*TB),setsar=1,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709','-r','30','-fps_mode','cfr','-c:v','libx264','-preset','veryfast','-b:v','40M','-pix_fmt','yuv420p','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-maxrate','45M','-bufsize','90M','-movflags','+faststart',file];
  // Validated sequential sources are decoded directly and cut on the PCM frame clock.
  // Do not re-mux a temporary AAC segment: its encoder delay can shorten the clip.
  const sequencePaths=new Map<number,string>();
  for(const [i,b] of plan.batches.entries()){
   if(!b.pieces.some(p=>p.motion_key))continue;
   const name=b.pieces.length===1&&motionFiles.get(b.pieces[0].motion_key!);
   if(!name)throw Error('Invalid verified sequence batch');
   sequencePaths.set(i,join(assets,name));
  }
  if(compact||sequencePaths.size){
   // Same pinned renderer, one bounded batch at a time. The final encoder
   // sees a continuous frame stream and the complete original audio clock.
   await streamLongRender({work,assets,env,batches:plan.batches,timeline,sequencePaths,frames:plan.frames,...brand,brand:plan.brand,badgeEvents:plan.badgeEvents,manifest:pieces=>makeManifest(pieces),probe:p=>probe(p,false),encoderArgs:['-filter_threads','1','-filter_complex_threads','1',...encoderArgs.slice(0,-1),'-threads','2',file]});
  }else{
   writeFileSync(join(work,'manifest.json'),JSON.stringify(makeManifest(timeline,true)));
   run('python3',['-I','assemble_scenes.py','manifest.json','--assets-dir','assets']);
   const sourceVideo=join(work,'output','long_unverified_draft.mp4'),before=probe(sourceVideo).streams.find((s:any)=>s.codec_type==='video');
   if(before?.codec_name!=='h264'||before.width!==3840||before.height!==2160||Number(before.nb_read_frames)!==plan.frames)throw Error('Renderer output mismatch');
   run('ffmpeg',['-v','error','-xerror','-i',sourceVideo,...encoderArgs]);
  }
  checkMasterClock(file,plan.frames);
  const result=probe(file),v=result.streams.find((s:any)=>s.codec_type==='video'),audio=result.streams.find((s:any)=>s.codec_type==='audio');
  if(v?.codec_name!=='h264'||v.width!==3840||v.height!==2160||v.avg_frame_rate!=='30/1'||Number(v.nb_read_frames)!==plan.frames||Number(v.start_time)!==0||Math.abs(Number(v.duration)-plan.frames/30)>1e-6||v.color_space!=='bt709'||v.color_primaries!=='bt709'||v.color_transfer!=='bt709'||audio?.codec_name!=='aac'||audio.sample_rate!=='48000'||audio.channels!==2||!Number.isFinite(Number(audio.duration))||Math.abs(Number(audio.duration)-plan.frames/30)>1/30+1e-6)throw Error('Long physical output mismatch');
  // The existing final xerror decode is now performed by the accepted validator,
  // which also checks actual packet clocks/bitrate; no additional full decode pass.
  const qc=spawnSync('python3',['-I',qcScript,file,'--expected-frames',String(plan.frames)],{cwd:work,env,timeout:3*60*60*1000,maxBuffer:8*1024*1024,encoding:'utf8',stdio:['ignore','pipe','inherit']});
  if(qc.error||qc.signal||![0,2].includes(qc.status??-1))throw Error('HCQS technical validator failed');
  const receipt:unknown=JSON.parse(qc.stdout);
  const output_sha256=await hashFile(file),output_bytes=statSync(file).size;
  const receiptText=JSON.stringify(receipt,null,2)+'\n';
  const ffprobeText=JSON.stringify(result,null,2);
  const report=buildLongDraftReport(plan,bindLongDraftInputs(plan,raw,request,art),{sha256:output_sha256,bytes:output_bytes},receiptText,ffprobeText,qc.status!,RENDERER_COMMIT);
  mkdirSync(targetPath);ownedOutput=true;
  renameSync(file,join(targetPath,'histoviva-4k-draft.mp4'));
  writeFileSync(join(targetPath,HCQS_RECEIPT_FILE),receiptText,{flag:'wx'});
  writeFileSync(join(targetPath,'report.json'),JSON.stringify(report,null,2));writeFileSync(join(targetPath,'ffprobe.json'),ffprobeText);
  console.log('HCQS_DRAFT_QC',report.technical_qc.status);
  success=true;console.log('LONG_UHD_DRAFT_PHYSICAL_PASS');
 }finally{if(ownedOutput&&!success)rmSync(targetPath,{recursive:true,force:true});if(stage)rmSync(stage,{recursive:true,force:true});rmSync(work,{recursive:true,force:true});}
}
main().catch(e=>{console.error('Long draft failed:',e instanceof Error?e.message:String(e));process.exitCode=1;});
