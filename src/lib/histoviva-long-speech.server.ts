import type {Express,Request} from 'express';
import {mkdtemp,open,rm} from 'node:fs/promises';
import {isAbsolute,join} from 'node:path';
import {tmpdir} from 'node:os';
import {inspectSpeechMaster,runLongSpeech} from '../../deployment/histoviva-long-speech';
import {SPEECH30_WAV_INSPECTION_LIMIT} from '../utils/histovivaVoiceInput';

const PLAN_LIMIT=2*1024*1024;
async function receive(req:Request,path:string,alignment:boolean,signal:AbortSignal){
 const length=Number(req.get('content-length'));
 const max=SPEECH30_WAV_INSPECTION_LIMIT+(alignment?PLAN_LIMIT+4:0);
 if(!Number.isSafeInteger(length)||length<44||length>max)throw Error('Invalid upload size');
 let total=0,written=0,prefix=Buffer.alloc(0),plan:unknown,need=alignment?4:0;
 const f=await open(path,'wx',0o600);
 try{
  for await(const value of req.iterator({destroyOnReturn:false})){
   signal.throwIfAborted();
   let chunk=Buffer.isBuffer(value)?value:Buffer.from(value);
   total+=chunk.length;
   if(total>length)throw Error('Upload size mismatch');
   while(need>0&&chunk.length){
    const n=Math.min(need-prefix.length,chunk.length);
    prefix=Buffer.concat([prefix,chunk.subarray(0,n)]);chunk=chunk.subarray(n);
    if(prefix.length!==need)break;
    if(plan===undefined&&need===4){
     const bytes=prefix.readUInt32BE();if(bytes<5||bytes>PLAN_LIMIT||bytes+4+44>length)throw Error('Invalid section plan size');
     prefix=Buffer.alloc(0);need=bytes;
    }else{
     plan=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(prefix));
     prefix=Buffer.alloc(0);need=0;
    }
   }
   if(need===0&&chunk.length){
    written+=chunk.length;if(written>SPEECH30_WAV_INSPECTION_LIMIT)throw Error('WAV too large');
    const result=await f.write(chunk);if(result.bytesWritten!==chunk.length)throw Error('Incomplete upload write');
   }
  }
  if(need||total!==length||written<44||alignment&&!plan)throw Error('Incomplete upload');
  return plan;
 }finally{await f.close()}
}

export function registerLongSpeech(app:Express){
 const python=process.env.NEXUS_QWEN_PYTHON,model=process.env.NEXUS_QWEN_DIR;
 if(!python||!model||!isAbsolute(python)||!isAbsolute(model))return;
 let busy=false;
 for(const alignment of [false,true]){
  app.post('/local/histoviva/long-speech/'+(alignment?'align':'inspect'),async(req,res)=>{
   if(req.socket.remoteAddress!=='127.0.0.1'||req.get('host')!=='127.0.0.1:3000'||req.get('origin')!=='http://127.0.0.1:3000'||
      req.get('sec-fetch-site')!=='same-origin'||!req.is('application/octet-stream')||
      (req.get('content-encoding')??'identity')!=='identity'){res.sendStatus(403);return}
   if(busy){res.sendStatus(409);return}busy=true;
   let work:string|undefined,result:unknown,error='SPEECH30_INVALID_INPUT';
   const controller=new AbortController();
   const cancel=()=>controller.abort();
   req.once('aborted',cancel);res.once('close',cancel);
   try{
    work=await mkdtemp(join(tmpdir(),'nexus-speech30-upload-'));
    const wav=join(work,'master.wav');
    const plan=await receive(req,wav,alignment,controller.signal);
    controller.signal.throwIfAborted();
    result=alignment?await runLongSpeech(wav,plan,join(work,'result.json'),python,model,controller.signal):await inspectSpeechMaster(wav);
   }catch(e){
    result=undefined;req.resume();
    if(e instanceof Error&&/^(SPEECH30_MODEL_FAILED|SPEECH30_SECTION_REJECTED:[1-9]\d{0,2})$/.test(e.message))error=e.message;
   }
   finally{
    try{if(work)await rm(work,{recursive:true,force:true,maxRetries:2})}catch{result=undefined}
    req.removeListener('aborted',cancel);res.removeListener('close',cancel);busy=false;
   }
   if(controller.signal.aborted||res.destroyed)return;
   if(!result){res.set('Cache-Control','no-store').status(422).json({error});return}
   res.set('Cache-Control','no-store').json(result);
  });
 }
}

