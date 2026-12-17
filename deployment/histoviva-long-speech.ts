import {open,readFile,writeFile,mkdtemp,rm,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {dirname,resolve,isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {inspectHistovivaWavLayout,inspectHistovivaNarration} from '../src/utils/histovivaVoiceInput';
import {draftWords} from '../src/utils/histovivaAnchorDraft';
import {qwenSceneCandidates,qwenToken} from '../src/lib/histoviva-qwen.server';

const run=promisify(execFile);
const READ=1024*1024,MAX=30*60*48000,SECTION=60*48000;
export async function inspectSpeechMaster(path:string){
 const f=await open(path,'r');
 try{
  const before=await f.stat();
  if(!before.isFile())throw Error('Expected regular WAV');
  const layout=await inspectHistovivaWavLayout(before.size,async(offset,length)=>{
   const b=Buffer.alloc(length);
   const {bytesRead}=await f.read(b,0,length,offset);
   return b.subarray(0,bytesRead);
  },'speech30');
  if(layout.sample_rate!==48000||layout.channels!==1||![16,24].includes(layout.bits_per_sample)||
    layout.sample_count>MAX||layout.sample_count%1600)throw Error('Expected frame-aligned 48k mono PCM16/24 up to 30 minutes');
  const hash=createHash('sha256'),buf=Buffer.alloc(READ);
  for(let pos=0;pos<before.size;){
   const n=Math.min(READ,before.size-pos),{bytesRead}=await f.read(buf,0,n,pos);
   if(bytesRead!==n)throw Error('WAV changed during inspection');
   hash.update(buf.subarray(0,n));pos+=n;
  }
  const after=await f.stat();
  if(after.size!==before.size||after.mtimeMs!==before.mtimeMs||after.ctimeMs!==before.ctimeMs)throw Error('WAV changed during inspection');
  return {...layout,sha256:hash.digest('hex')};
 }finally{await f.close()}
}
type Section={start_sample:number;end_sample:number;start_word:number;end_word:number};
type Master=Awaited<ReturnType<typeof inspectSpeechMaster>>;
export async function planSpeechSections(raw:any,master:Master){
 if(raw?.version!==1||!['en','ru'].includes(raw.language)||typeof raw.project_id!=='string'||!raw.project_id||raw.project_id.length>128||
    raw.wav_sha256!==master.sha256||!Array.isArray(raw.sections)||!raw.sections.length||raw.sections.length>120)throw Error('Invalid section plan or WAV hash');
 const n=await inspectHistovivaNarration(raw.source_text,raw.spoken_text,raw.normalization_map);
 if(n.script_sha256!==raw.script_sha256||n.spoken_sha256!==raw.spoken_sha256)throw Error('Narration hash mismatch');
 const words=draftWords(raw.spoken_text);
 let sample=0,word=0;
 const sections:Section[]=raw.sections.map((s:any)=>{
  const {start_sample,end_sample,start_word,end_word}=s??{};
  if(![start_sample,end_sample,start_word,end_word].every(Number.isSafeInteger)||
     start_sample!==sample||start_word!==word||end_sample<=sample||end_sample>master.sample_count||
     end_sample-start_sample>SECTION||end_word<=word||end_word>words.length||end_word-start_word>512)
   throw Error('Section gap, overlap or limit');
  sample=end_sample;word=end_word;
  return {start_sample,end_sample,start_word,end_word};
 });
 if(sample!==master.sample_count||word!==words.length)throw Error('Incomplete audio or text coverage');
 return {project_id:raw.project_id,language:raw.language as 'en'|'ru',script_sha256:n.script_sha256,spoken_sha256:n.spoken_sha256,wav_sha256:master.sha256,words,sections};
}

export function mergeSpeechSections(plan:Awaited<ReturnType<typeof planSpeechSections>>,results:unknown[]){
 if(results.length!==plan.sections.length)throw Error('Missing section results');
 return plan.sections.flatMap((s,i)=>{
  const text=plan.words.slice(s.start_word,s.end_word).map(w=>w.text).join(' ');
  try{return qwenSceneCandidates(text,results[i],s.end_sample-s.start_sample).map((r,j)=>
    r===null?null:{word_id:plan.words[s.start_word+j].id,text:r.text,start_sample:r.start_sample+s.start_sample,end_sample:r.end_sample+s.start_sample});}
  catch{throw Error('SPEECH30_SECTION_REJECTED:'+String(i+1))}
 });
}
export async function runLongSpeech(masterPath:string,raw:any,output:string,python:string,model:string,signal?:AbortSignal){
 if(!isAbsolute(python)||!isAbsolute(model))throw Error('Use explicit local Python and model paths');
 const master=await inspectSpeechMaster(masterPath),plan=await planSpeechSections(raw,master);
 const worker=resolve('deployment/histoviva-qwen.py'),target=resolve(output);
 const work=await mkdtemp(resolve(dirname(target),'.nexus-speech30-'));
 const opts={cwd:work,env:{HOME:work,TMPDIR:work,LANG:'C.UTF-8',PATH:'/usr/bin:/bin',HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1',HF_HUB_DISABLE_TELEMETRY:'1',TOKENIZERS_PARALLELISM:'false'},
  signal,timeout:60*60*1000,maxBuffer:1024*1024,killSignal:'SIGKILL' as const};
 try{
  const f=await open(masterPath,'r');
  try{
   const hash=createHash('sha256'),buf=Buffer.alloc(READ);
   // Copy only validated PCM sections in bounded buffers while hashing the exact source bytes.
   async function readRange(start:number,end:number,out?:Awaited<ReturnType<typeof open>>){
    for(let pos=start;pos<end;){
     signal?.throwIfAborted();
     const len=Math.min(READ,end-pos),{bytesRead}=await f.read(buf,0,len,pos);
     if(bytesRead!==len)throw Error('WAV changed during section read');
     const chunk=buf.subarray(0,len);hash.update(chunk);
     if(out){const {bytesWritten}=await out.write(chunk);if(bytesWritten!==len)throw Error('Incomplete PCM write')}
     pos+=len;
    }
   }
   signal?.throwIfAborted();
   await readRange(0,master.data_offset);
   for(let i=0;i<plan.sections.length;i++){
    signal?.throwIfAborted();
    const s=plan.sections[i],name='section-'+i+'.pcm',out=await open(resolve(work,name),'wx',0o600);
    try{await readRange(master.data_offset+s.start_sample*master.block_align,master.data_offset+s.end_sample*master.block_align,out)}
    finally{await out.close()}
    await run('ffmpeg',['-nostdin','-v','error','-f','s'+master.bits_per_sample+'le','-ar','48000','-ac','1','-i',name,'-ar','16000','-ac','1','voice-'+i+'.wav'],opts);
    await rm(resolve(work,name));
   }
   await readRange(master.data_offset+master.data_bytes,master.file_bytes);
   if(hash.digest('hex')!==master.sha256||(await f.stat()).size!==master.file_bytes)throw Error('Source hash changed');
  }finally{await f.close()}
  await writeFile(resolve(work,'request.json'),JSON.stringify(plan.sections.map(s=>({language:plan.language,text:plan.words.slice(s.start_word,s.end_word).map(w=>qwenToken(w.text)).join(' ')}))));
  try{await run(python,['-I',worker,model,'--batch'],opts)}catch{signal?.throwIfAborted();throw Error('SPEECH30_MODEL_FAILED')}
  const results=[];
  for(let i=0;i<plan.sections.length;i++){
   const path=resolve(work,'result-'+i+'.json');
   if((await stat(path)).size>1000000)throw Error('Section result size');
   results.push(JSON.parse(await readFile(path,'utf8')));
  }
  const candidates=mergeSpeechSections(plan,results);
  if((await inspectSpeechMaster(masterPath)).sha256!==master.sha256)throw Error('Source changed during alignment');
  const report={version:'long-scene-draft-1',project_id:plan.project_id,script_sha256:plan.script_sha256,spoken_sha256:plan.spoken_sha256,wav_sha256:plan.wav_sha256,
   sample_rate:48000,sample_count:master.sample_count,sections:plan.sections,candidates,
   audio_text_verified:false,alignment_status:'unresolved',production_ready:false};
  signal?.throwIfAborted();
  await writeFile(target,JSON.stringify(report,null,2),{flag:'wx',mode:0o600});
  return report;
 }finally{await rm(work,{recursive:true,force:true})}
}
if(import.meta.url===pathToFileURL(resolve(process.argv[1]??'')).href){
 const [wav,input,output]=process.argv.slice(2);
 if(!wav||!input||!output)throw Error('Usage: bun deployment/histoviva-long-speech.ts master.wav sections.json new-draft.json');
 if((await stat(input)).size>2*1024*1024)throw Error('Section plan size');
 const raw=JSON.parse(await readFile(input,'utf8'));
 const result=await runLongSpeech(wav,raw,output,process.env.NEXUS_QWEN_PYTHON??'',process.env.NEXUS_QWEN_DIR??'');
 console.log(JSON.stringify({sections:result.sections.length,words:result.candidates.length,missing:result.candidates.filter(x=>x===null).length}));
}

