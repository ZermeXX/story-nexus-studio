import {verifyBrand} from './histoviva-brand';
import {verifyLongMusic} from './histoviva-long-music';
/** Local, read-only re-verification of one existing draft against supplied snapshots.
 * No release, render, migration, persistence or external request. */
import {createHash} from 'node:crypto';
import {createReadStream,lstatSync,readFileSync,type Stats} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {prepareLongMontagePlan} from './histoviva-long-plan';
import {ART_COUNT,ART_BYTES,ART_FILE_BYTES} from '../src/utils/histovivaMediaBudget';
import {readArtSource,verifyLongMotion} from './histoviva-long-motion';
import {RENDERER_COMMIT,sha256} from './histoviva-local-preview-core';
import {HCQS_RECEIPT_FILE,HCQS_VALIDATOR_SHA256} from './histoviva-hcqs-handoff';
import {bindLongDraftInputs,buildLongDraftReport,assertLongDraftReport} from './histoviva-long-package';

const MiB=1024*1024,MAX_MEDIA=1200*52_000_000/8+512*MiB;
const same=(a:Stats,b:Stats)=>b.isFile()&&a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.mtimeMs===b.mtimeMs&&a.ctimeMs===b.ctimeMs;
async function main(){
 const [projectPath,masterPath,requestPath,artPath,directory,...extra]=process.argv.slice(2);
 if(!directory||extra.length)throw Error('Usage: bun deployment/histoviva-long-reopen.ts project.json master.wav boundaries.json existing-art-catalog.json draft-output-dir');
 const root=resolve(directory);
 if(!lstatSync(root).isDirectory())throw Error('Draft directory required');
 const snapshots=new Map<string,Stats>();
 const capture=(path:string,max:number)=>{
  const p=resolve(path),s=lstatSync(p);
  if(!s.isFile()||s.size<=0||s.size>max)throw Error('Missing, non-regular or oversized input: '+p);
  const prior=snapshots.get(p);if(prior&&!same(prior,s))throw Error('Input changed during verification');
  snapshots.set(p,s);return {p,s};
 };
 const ensure=(p:string,s:Stats)=>{if(!same(s,lstatSync(p)))throw Error('Input changed during verification');};
 const read=(path:string,max:number)=>{
  const {p,s}=capture(path,max),bytes=readFileSync(p);
  if(bytes.length!==s.size)throw Error('Input changed during read');ensure(p,s);return bytes;
 };
 const text=(bytes:Buffer)=>{const value=bytes.toString('utf8');if(!Buffer.from(value,'utf8').equals(bytes))throw Error('Invalid UTF-8 input');return value;};
 const json=(p:string,max:number)=>JSON.parse(text(read(p,max)));
 const raw=json(projectPath,16*MiB),request=json(requestPath,2*MiB),art=json(artPath,80*MiB);
 const master=capture(masterPath,180*MiB);
 const plan=await prepareLongMontagePlan(raw,master.p,request);
 ensure(master.p,master.s);
 if(art.version===2){
  const entries=art.content?.assets;
  if(!Array.isArray(entries)||entries.length>ART_COUNT)throw Error('Art catalog quota');
  let bytes=0;
  for(const [i,a] of entries.entries()){
   if(!Number.isSafeInteger(a?.size)||a.size<=0||a.size>ART_FILE_BYTES||(bytes+=a.size)>ART_BYTES)throw Error('Art catalog quota');
   const {p,s}=capture(join(dirname(resolve(requestPath)),'art-source-'+i+'.bin'),ART_FILE_BYTES);
   readArtSource(art,a,i,requestPath);ensure(p,s);
  }
 }
 await verifyLongMotion(plan.motion_sources,requestPath,art);
 await verifyLongMusic(plan.music_source,requestPath);
 await verifyBrand(plan.brand,process.env.NEXUS_HISTOVIVA_BRAND_DIR);
 const inputs=bindLongDraftInputs(plan,raw,request,art);
 const reportBytes=read(join(root,'report.json'),8*MiB),stored=JSON.parse(text(reportBytes));
 if(!isDeepStrictEqual(stored?.input_binding,inputs)||stored.production_ready!==false)throw Error('Stored draft inputs are stale, unbound or invalid');
 const receiptText=text(read(join(root,HCQS_RECEIPT_FILE),64*1024));
 const receipt=JSON.parse(receiptText),ffprobeText=text(read(join(root,'ffprobe.json'),8*MiB));
 const video=capture(join(root,'histoviva-4k-draft.mp4'),MAX_MEDIA);
 const hash=createHash('sha256');let count=0;
 for await(const chunk of createReadStream(video.p,{highWaterMark:MiB})){count+=chunk.length;if(count>video.s.size)throw Error('Media changed during read');hash.update(chunk);}
 if(count!==video.s.size)throw Error('Media changed during read');ensure(video.p,video.s);
 const media={sha256:hash.digest('hex'),bytes:count};
 // Reject missing/stale/inconsistent reports before invoking the expensive decoder.
 const expected=buildLongDraftReport(plan,inputs,media,receiptText,ffprobeText,receipt?.technical_profile_pass===true?0:2,RENDERER_COMMIT);
 assertLongDraftReport(stored,expected);
 const validator=read(fileURLToPath(new URL('./histoviva-hcqs-media.py',import.meta.url)),MiB);
 if(sha256(validator)!==HCQS_VALIDATOR_SHA256)throw Error('HCQS validator integrity mismatch');
 // Execute exactly the pinned bytes just read, not a subsequently mutable script path.
 const qc=spawnSync('python3',['-I','-c',validator.toString('utf8'),video.p,'--expected-frames',String(plan.frames)],{cwd:root,env:{PATH:process.env.PATH??'/usr/bin:/bin',LANG:'C.UTF-8',NEXUS_LOCAL_ONLY:'1',PYTHONNOUSERSITE:'1'},timeout:3*60*60*1000,maxBuffer:8*MiB,encoding:'utf8',stdio:['ignore','pipe','inherit']});
 if(qc.error||qc.signal||![0,2].includes(qc.status??-1))throw Error('HCQS re-verification failed');
 const fresh=JSON.parse(qc.stdout);
 if(!isDeepStrictEqual(fresh,receipt))throw Error('Stored QC differs from actual media re-verification');
 const actual=buildLongDraftReport(plan,inputs,media,receiptText,ffprobeText,qc.status!,RENDERER_COMMIT);
 assertLongDraftReport(stored,actual);
 for(const [p,s] of snapshots)ensure(p,s);
 const result={schema:'histoviva-long-reopen-v1',status:actual.technical_qc.technical_profile_pass?'current_package_technical_pass':'current_package_technical_blocked',package_verified:true,source_scope:'supplied_local_snapshots_not_live_project',project_id:plan.project_id,revision:plan.revision,input_binding:inputs,report_sha256:sha256(reportBytes),ffprobe_sha256:actual.ffprobe_sha256,media_sha256:media.sha256,media_bytes:media.bytes,frames:plan.frames,technical_qc:actual.technical_qc,production_ready:false,release_blocked:true};
 console.log(JSON.stringify(result,null,2));
 // 0 is technical-profile PASS only, 2 a verified but technical-profile blocked draft.
 process.exitCode=actual.technical_qc.technical_profile_pass?0:2;
}
main().catch(e=>{console.log(JSON.stringify({schema:'histoviva-long-reopen-v1',status:'package_blocked',package_verified:false,production_ready:false,release_blocked:true,error:e instanceof Error?e.message:String(e)},null,2));process.exitCode=3;});
