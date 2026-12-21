import {draftWords} from '../utils/histovivaAnchorDraft';
import express,{type Express} from 'express';
import {createReadStream} from 'node:fs';
import {mkdtemp,readFile,writeFile,rm,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join,isAbsolute} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {HISTOVIVA_PRODUCTION_PROFILE} from '../utils/histovivaProductionProfile';
import {inspectHistovivaWav} from '../utils/histovivaVoiceInput';

const run=promisify(execFile);
const model='VoxCPM2-Q8_0.gguf',projector='mmproj-VoxCPM2-BF16.gguf';
export async function readApprovedVoiceB(path:string|undefined){
 if(!path||!isAbsolute(path)||(await stat(path)).size!==3517518)throw Error('VOICE_B_REFERENCE_REQUIRED');
 const data=await readFile(path);
 if(data.length!==3517518||createHash('sha256').update(data).digest('hex')!==HISTOVIVA_PRODUCTION_PROFILE.voice.referenceSha256)throw Error('VOICE_B_REFERENCE_REQUIRED');
 return data;
}
export function voiceParts(text:string){
 if(!text.trim()||text.length>40000||text.includes('\0'))throw Error('Invalid narration');
 const parts:string[]=[];
 for(const line of text.split(/\r?\n/)){
  let part='';
  for(const phrase of line.trim().split(/(?<=[.!?…])\s+/u)){
   if(phrase.length>720)throw Error('Split long sentence');
   if(part&&part.length+phrase.length>=720){parts.push(part);part=''}
   part=part?part+' '+phrase:phrase;
  }
  if(part)parts.push(part);
 }
 if(parts.length>120)throw Error('Too many sections');
 return parts;
}
export function registerVox(app:Express){
 const dir=process.env.NEXUS_VOX_DIR,cli=process.env.NEXUS_VOX_CLI,hash=process.env.NEXUS_VOX_CLI_SHA256;
 if(!dir||!cli||!isAbsolute(dir)||!isAbsolute(cli)||!hash||!(/^[a-f0-9]{64}$/).test(hash))return;
 let busy=false;
 app.post('/local/histoviva/vox',(req,res,next)=>{
  if(req.socket.remoteAddress!=='127.0.0.1'||req.get('host')!=='127.0.0.1:3000'||req.get('origin')!=='http://127.0.0.1:3000'||req.get('sec-fetch-site')!=='same-origin'||!req.is('text/plain')){res.sendStatus(403);return}
  next();
 },express.text({limit:'160kb',inflate:false}),async(req,res)=>{
  if(busy){res.sendStatus(409);return}
  let parts:string[];
  try{parts=voiceParts(req.body)}catch{res.sendStatus(400);return}
  // Never fall back to the model's unconditioned default voice.
  let approved:Buffer;
  try{approved=await readApprovedVoiceB(process.env.NEXUS_VOX_SPEAKER)}catch{res.status(412).json({error:'VOICE_B_REFERENCE_REQUIRED'});return}
  if(busy){res.sendStatus(409);return}
  busy=true;
  const ac=new AbortController();
  res.once('close',()=>ac.abort());
  let work:string|undefined;
  try{
   for(const [path,expected] of [[cli,hash],[join(dir,model),'b09cd3afab454f23922632fd474aa0d5d667e128e8bf36e81e77ec7e71fac64b'],[join(dir,projector),'2d0be367461d11e12a8544487491936a8f1d61d70d5313bb25dd50a4693be2ee']]){
    const h=createHash('sha256');
    for await(const chunk of createReadStream(path,{signal:ac.signal}))h.update(chunk);
    if(h.digest('hex')!==expected)throw Error('Installation mismatch');
   }
   work=await mkdtemp(join(tmpdir(),'nexus-vox-'));
   const opts={cwd:work,env:{HOME:work,TMPDIR:work,LANG:'C.UTF-8',PATH:'/usr/bin:/bin'},timeout:600000,signal:ac.signal,maxBuffer:2097152,killSignal:'SIGKILL' as const};
   const chunks:Buffer[]=[];
   let bytes=0,words=0;
   const boundaries:string[]=[];
   const speaker=join(work,HISTOVIVA_PRODUCTION_PROFILE.voice.referenceWav);
   await writeFile(speaker,approved,{mode:0o600,flag:'wx'});
   for(const [i,text] of parts.entries()){
    const out=join(work,i+'.wav');
    await run(cli,['-m',join(dir,model),'--mmproj',join(dir,projector),'-ngl','0','-t','6','--seed','20261222','--tts-speaker-file',speaker,'-p',text,'-o',out],opts);
    if((await stat(out)).size>16000000)throw Error('Take too large');
    const raw=await readFile(out);
    const a=await inspectHistovivaWav(new Blob([Uint8Array.from(raw)]));
    if(a.channels!==1||a.sample_rate!==48000||a.bits_per_sample!==16||!a.data_bytes)throw Error('Invalid PCM');
    const pcm=raw.subarray(a.data_offset,a.data_offset+a.data_bytes);
    const pad=(3200-pcm.length%3200)%3200+(i+1<parts.length?48000:0);
    bytes+=pcm.length+pad;
    words+=draftWords(text).length;
    if(i+1<parts.length)boundaries.push((bytes/96000).toFixed(6)+' '+words);
    if(bytes>1800*96000)throw Error('Over 30 minutes');
    chunks.push(pcm,Buffer.alloc(pad));
   }
   const header=Buffer.alloc(44);
   header.write('RIFF');header.writeUInt32LE(bytes+36,4);header.write('WAVEfmt ',8);
   header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(1,22);
   header.writeUInt32LE(48000,24);header.writeUInt32LE(96000,28);header.writeUInt16LE(2,32);header.writeUInt16LE(16,34);
   header.write('data',36);header.writeUInt32LE(bytes,40);
   const wpm=req.body.trim().split(/\s+/u).length*60/(bytes/96000);
   res.set('X-Nexus-Voice-Reference-SHA256',HISTOVIVA_PRODUCTION_PROFILE.voice.referenceSha256);
   res.set('X-Nexus-Voice-WPM',wpm.toFixed(4));
   res.set('X-Nexus-Sections',boundaries.join(','));
   res.set('Cache-Control','no-store').type('audio/wav').send(Buffer.concat([header,...chunks]));
  }catch{if(!res.destroyed&&!res.headersSent)res.sendStatus(422)}
  finally{try{if(work)await rm(work,{recursive:true,force:true})}finally{busy=false}}
 });
}
