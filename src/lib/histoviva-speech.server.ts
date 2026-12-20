import {registerVox} from './histoviva-vox.server';
import {registerLongSpeech} from './histoviva-long-speech.server';
import {registerQwen} from './histoviva-qwen.server';
import express,{type Express} from 'express';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,writeFile,rm,stat} from 'node:fs/promises';
import {join,isAbsolute} from 'node:path';
import {tmpdir} from 'node:os';
import {inspectHistovivaWav} from '../utils/histovivaVoiceInput';

const run=promisify(execFile);
const modelSHA='be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21';
export function registerSpeechPilot(app:Express){
 registerQwen(app);
 registerLongSpeech(app);
 registerVox(app);
 const dir=process.env.NEXUS_SPEECH_DIR,cliSHA=process.env.NEXUS_WHISPER_SHA256;
 if(!dir||!isAbsolute(dir)||!cliSHA||!(/^[a-f0-9]{64}$/).test(cliSHA))return;
 let busy=false;
 app.post('/local/histoviva/speech',(req,res,next)=>{
  if(req.socket.remoteAddress!=='127.0.0.1'||req.get('host')!=='127.0.0.1:3000'||req.get('origin')!=='http://127.0.0.1:3000'||
   req.get('sec-fetch-site')!=='same-origin'||!['ru','en'].includes(req.get('x-speech-language')??'')||!req.is('audio/wav')){
   res.sendStatus(403);return;
  }
  next();
 },express.raw({type:'audio/wav',limit:'12mb',inflate:false}),async(req,res)=>{
  if(busy){res.sendStatus(409);return}
  busy=true;
  let work:string|undefined;
  try{
   const a=await inspectHistovivaWav(new Blob([req.body]));
   if(a.sample_rate!==48000||a.sample_count%1600||a.sample_count>60*48000||a.sha256!==req.get('x-wav-sha256'))throw Error();
   work=await mkdtemp(join(tmpdir(),'nexus-speech-'));
   for(const [name,hash] of [['whisper-cli',cliSHA],['ggml-tiny.bin',modelSHA]]){
    const path=join(dir,name);
    if((await stat(path)).size>80000000)throw Error();
    const bytes=await readFile(path);
    if(createHash('sha256').update(bytes).digest('hex')!==hash)throw Error();
    await writeFile(join(work,name),bytes,{mode:name==='whisper-cli'?0o700:0o600,flag:'wx'});
   }
   const opts={cwd:work,env:{HOME:work,TMPDIR:work,LANG:'C.UTF-8',PATH:'/usr/bin:/bin'},timeout:120000,maxBuffer:1024*1024,killSignal:'SIGKILL' as const};
   await writeFile(join(work,'raw.pcm'),req.body.subarray(a.data_offset,a.data_offset+a.data_bytes));
   await run('ffmpeg',['-nostdin','-v','error','-f',a.bits_per_sample===8?'u8':'s'+a.bits_per_sample+'le','-ar','48000','-ac',String(a.channels),'-i','raw.pcm','-ar','16000','-ac','1','voice.wav'],opts);
   await run(join(work,'whisper-cli'),['-m','ggml-tiny.bin','-f','voice.wav','-l',req.get('x-speech-language')!,'-ng','-nfa','-t','2','-dtw','tiny','-ojf','-of','result'],opts);
   const path=join(work,'result.json');
   if((await stat(path)).size>2000000)throw Error();
   const data=JSON.parse(await readFile(path,'utf8'));
   res.set('Cache-Control','no-store').json({sha:a.sha256,segments:data.transcription});
  }catch{res.sendStatus(422)}
  finally{try{if(work)await rm(work,{recursive:true,force:true})}finally{busy=false}}
 });
}

