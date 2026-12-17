import express,{type Express} from 'express';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,writeFile,rm,stat} from 'node:fs/promises';
import {join,isAbsolute,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {inspectHistovivaWav} from '../utils/histovivaVoiceInput';
import {draftWords} from '../utils/histovivaAnchorDraft';

const run=promisify(execFile);
export const qwenToken=(s:string)=>s.replace(/’/g,"'").replace(/-/g,'');
export function qwenRows(text:string,rows:unknown,count:number){
 return checkedRows(text,rows,count,false);
}

// Scene candidates are never a word-timing file. Missing durations remain explicit.
export function qwenSceneCandidates(text:string,rows:unknown,count:number){
 return checkedRows(text,rows,count,true).map(r=>r.start_sample===r.end_sample?null:r);
}

function checkedRows(text:string,rows:unknown,count:number,sceneOnly:boolean){
 const words=draftWords(text);
 if(!Array.isArray(rows)||!words.length||rows.length!==words.length)throw Error('Word count');
 let previous=0;
 return words.map(({text},i)=>{
  const row=rows[i];
  if(row?.text!==qwenToken(text)||!Number.isFinite(row.start)||!Number.isFinite(row.end))throw Error('Word mismatch');
  const start_sample=Math.round(row.start*48000),end_sample=Math.round(row.end*48000);
  if(row.start<0||start_sample<previous||row.end<row.start||end_sample<start_sample||(end_sample===start_sample&&(!sceneOnly||row.end!==row.start||start_sample>=count))||end_sample>count)throw Error('Interval');
  previous=end_sample;
  return {text,start_sample,end_sample};
 });
}

export function registerQwen(app:Express){
 const python=process.env.NEXUS_QWEN_PYTHON,model=process.env.NEXUS_QWEN_DIR;
 if(!python||!model||!isAbsolute(python)||!isAbsolute(model))return;
 const worker=resolve('deployment/histoviva-qwen.py');
 let busy=false;
 app.post('/local/histoviva/qwen',(req,res,next)=>{
  if(req.socket.remoteAddress!=='127.0.0.1'||req.get('host')!=='127.0.0.1:3000'||
     req.get('origin')!=='http://127.0.0.1:3000'||req.get('sec-fetch-site')!=='same-origin'||
     !['en','ru'].includes(req.get('x-speech-language')??'')||!req.is('application/octet-stream')){
   res.sendStatus(403);return;
  }
  next();
 },express.raw({type:'application/octet-stream',limit:'12mb',inflate:false}),async(req,res)=>{
  if(busy){res.sendStatus(409);return}
  busy=true;
  let work:string|undefined;
  let result:unknown;
  try{
   const body:Buffer=req.body;
   const length=body.readUInt32BE(0);
   if(!length||length>32768||length+4>=body.length)throw Error();
   const bytes=body.subarray(4,4+length),wav=body.subarray(4+length);
   const spoken_sha256=createHash('sha256').update(bytes).digest('hex');
   const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
   const words=draftWords(text);
   if(spoken_sha256!==req.get('x-spoken-sha256')||!words.length||words.length>512)throw Error();
   const a=await inspectHistovivaWav(new Blob([new Uint8Array(wav)]));
   if(a.sample_rate!==48000||a.sample_count%1600||a.sample_count>60*48000||a.sha256!==req.get('x-wav-sha256'))throw Error();
   work=await mkdtemp(join(tmpdir(),'nexus-qwen-'));
   const opts={cwd:work,env:{HOME:work,TMPDIR:work,LANG:'C.UTF-8',PATH:'/usr/bin:/bin',
    HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1',HF_HUB_DISABLE_TELEMETRY:'1',TOKENIZERS_PARALLELISM:'false'},
    timeout:180000,maxBuffer:1024*1024,killSignal:'SIGKILL' as const};
   await writeFile(join(work,'raw.pcm'),wav.subarray(a.data_offset,a.data_offset+a.data_bytes));
   await writeFile(join(work,'request.json'),JSON.stringify({language:req.get('x-speech-language'),text:words.map(w=>qwenToken(w.text)).join(' ')}));
   await run('ffmpeg',['-nostdin','-v','error','-f',a.bits_per_sample===8?'u8':'s'+a.bits_per_sample+'le',
    '-ar','48000','-ac',String(a.channels),'-i','raw.pcm','-ar','16000','-ac','1','voice.wav'],opts);
   await run(python,['-I',worker,model],opts);
   const path=join(work,'result.json');
   if((await stat(path)).size>1000000)throw Error();
   const rows=JSON.parse(await readFile(path,'utf8'));
   result=req.get('x-qwen-mode')==='scenes'
    ?{version:'scene-draft-1',wav_sha256:a.sha256,spoken_sha256,candidates:qwenSceneCandidates(text,rows,a.sample_count)}
    :{version:1,wav_sha256:a.sha256,spoken_sha256,words:qwenRows(text,rows,a.sample_count)};
  }catch{result=undefined}
  finally{
   try{if(work)await rm(work,{recursive:true,force:true,maxRetries:2})}
   catch{result=undefined}
   busy=false;
  }
  if(!result){res.sendStatus(422);return}
  res.set('Cache-Control','no-store').json(result);
 });
}
