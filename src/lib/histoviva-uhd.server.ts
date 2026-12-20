import type {Express} from 'express';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,open,readFile,rm,stat,mkdir} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {join,isAbsolute} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';

const limits=[16,2,80,180],names=['project.json','boundaries.json','art.json','master.wav'];
export function inputSizes(header:string,length:number){
 const sizes=header.split(',').map(Number);
 if(sizes.length!==4||sizes.some((n,i)=>!Number.isSafeInteger(n)||n<=0||n>limits[i]*1048576)||
    sizes.reduce((a,b)=>a+b,0)!==length)throw Error('Invalid sizes');
 return sizes;
}
// Keep the WAV binary. File names and paths never come from the browser.
export async function receiveInputs(body:AsyncIterable<Buffer>,dir:string,sizes:number[]){
 const paths=names.map(n=>join(dir,n));
 let i=0,file:Awaited<ReturnType<typeof open>>|undefined;
 try{
  for await(const chunk of body){
   let offset=0;
   while(offset<chunk.length){
    if(i===4)throw Error('Trailing data');
    file??=await open(paths[i],'wx',0o600);
    const n=Math.min(chunk.length-offset,sizes[i]);
    await file.writeFile(chunk.subarray(offset,offset+n));
    offset+=n;sizes[i]-=n;
    if(!sizes[i]){await file.close();file=undefined;i++}
   }
  }
  if(i!==4)throw Error('Incomplete upload');
 }finally{await file?.close()}
 const request=JSON.parse(await readFile(paths[1],'utf8'));
 if(request?.mode!=='manual-long-4k-draft'||request.motion_sources!==undefined||
    request.production_ready!==false||request.audio_text_verified!==false||request.alignment_status!=='unresolved')
  throw Error('Invalid mode');
 return {paths,request};
}

export function registerUhd(app:Express,root:string,privateDir:string){
 const checkout=process.env.NEXUS_UHD_RENDERER;
 if(!checkout||!isAbsolute(checkout))return;
 let busy=false;
 app.post('/local/histoviva/uhd',async(req,res)=>{
  if(req.socket.remoteAddress!=='127.0.0.1'||req.get('host')!=='127.0.0.1:3000'||
    req.get('origin')!=='http://127.0.0.1:3000'||req.get('sec-fetch-site')!=='same-origin'||
    !req.is('application/octet-stream')||req.get('content-encoding')){res.sendStatus(403);return}
  if(busy){res.sendStatus(409);return}
  busy=true;
  let work:string|undefined,heartbeat:ReturnType<typeof setInterval>|undefined;
  let status=422,result:{path:string;technical:boolean}|{error:string}={error:'render'};
  try{
   const sizes=inputSizes(req.get('x-nexus-sizes')??'',Number(req.get('content-length')));
   work=await mkdtemp(join(privateDir,'.uhd-input-'));
   const {paths:[project,cuts,art,wav],request}=await receiveInputs(req,work,sizes);
   const dir=join(privateDir,'exports');
   await mkdir(dir,{recursive:true,mode:0o700});
   const target=join(dir,randomUUID());
   // A long render can outlive the browser's response-header timeout.
   // JSON allows leading whitespace. The final object alone carries the verdict.
   res.set('Cache-Control','no-store').type('application/json');
   heartbeat=setInterval(()=>{if(!res.destroyed)res.write(' ')},20000);
   await promisify(execFile)('bun',[join(root,'deployment/histoviva-long-render.ts'),project,wav,cuts,art,checkout,target],
    {cwd:root,env:{PATH:process.env.PATH,HOME:work,TMPDIR:work,LANG:'C.UTF-8'},maxBuffer:16777216});
   const report=JSON.parse(await readFile(join(target,'report.json'),'utf8'));
   const path=join(target,'histoviva-4k-draft.mp4');
   const hash=createHash('sha256');
   for await(const chunk of createReadStream(path))hash.update(chunk);
   if(report.project_id!==request.project_id||report.revision!==request.revision||report.wav_sha256!==request.wav_sha256||
      report.physical_mp4_verified!==true||report.production_ready!==false||report.output_bytes!==(await stat(path)).size||
      report.output_sha256!==hash.digest('hex'))throw Error('Invalid render result');
   result={path,technical:report.technical_qc.technical_profile_pass===true};status=200;
  }catch(e){
   const disk=String(e).includes('Insufficient free disk');
   status=disk?507:422;
   result={error:disk?'disk':'render'};
  }finally{
   clearInterval(heartbeat);
   try{if(work)await rm(work,{recursive:true,force:true})}
   catch{result={error:'cleanup'};status=500}
   busy=false;
  }
  if(!res.destroyed){
   if(!res.headersSent)res.status(status).type('application/json');
   res.end(JSON.stringify(result));
  }
 });
}
