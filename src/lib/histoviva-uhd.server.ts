import {BRAND_ASSETS,projectBrand} from '../utils/histovivaBrand';
import {verifyBrandFile} from '../../deployment/histoviva-brand';
import {projectPreparedStills,noStillMotionOverlap,STILL_LIMIT} from '../utils/histovivaPreparedStills';
import type {Express} from 'express';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,open,readFile,rm,stat,mkdir,rename} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {join,isAbsolute} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';

import {projectMusic,type MotionSource} from '../utils/histovivaRenderMedia';
import {MAX_INPUT_PARTS,MOTION_COUNT,MOTION_BYTES,MEDIA_FILE_BYTES,ART_COUNT,ART_BYTES,ART_FILE_BYTES} from '../utils/histovivaMediaBudget';
import {assertLongDisk} from '../../deployment/histoviva-long-disk';

const limits=[16,2,80,180],names=['project.json','boundaries.json','art.json','master.wav'];
export function inputSizes(header:string,length:number){
 const sizes=header.split(',').map(Number);
 if(sizes.length<4||sizes.length>MAX_INPUT_PARTS||sizes.some((n,i)=>!Number.isSafeInteger(n)||n<=0||n>(limits[i]??64)*1048576)||
    sizes.slice(4).reduce((a,b)=>a+b,0)>MOTION_BYTES+MEDIA_FILE_BYTES+STILL_LIMIT+ART_BYTES||
    sizes.reduce((a,b)=>a+b,0)!==length)throw Error('Invalid sizes');
 return sizes;
}
// Keep the WAV binary. File names and paths never come from the browser.
export async function receiveInputs(body:AsyncIterable<Buffer>,dir:string,sizes:number[]){
 const declared=[...sizes];
 const paths=sizes.map((_,i)=>join(dir,names[i]??'media-'+(i-4)+'.bin'));
 let i=0,file:Awaited<ReturnType<typeof open>>|undefined;
 try{
  for await(const chunk of body){
   let offset=0;
   while(offset<chunk.length){
    if(i===paths.length)throw Error('Trailing data');
    file??=await open(paths[i],'wx',0o600);
    const n=Math.min(chunk.length-offset,sizes[i]);
    await file.writeFile(chunk.subarray(offset,offset+n));
    offset+=n;sizes[i]-=n;
    if(!sizes[i]){await file.close();file=undefined;i++}
   }
  }
  if(i!==paths.length)throw Error('Incomplete upload');
 }finally{await file?.close()}
 const request=JSON.parse(await readFile(paths[1],'utf8'));
 if(request?.mode!=='manual-long-4k-draft'||request.production_ready!==false||request.audio_text_verified!==false||request.alignment_status!=='unresolved')
  throw Error('Invalid mode');
 projectBrand(request.brand);
 const motion:MotionSource[]=request.motion_sources??[];
 if(!Array.isArray(motion)||motion.length>MOTION_COUNT||motion.some(m=>!Number.isSafeInteger(m?.bytes)||m.bytes<=0||m.bytes>MEDIA_FILE_BYTES)||motion.reduce((n,m)=>n+m.bytes,0)>MOTION_BYTES)throw Error('Media part count mismatch');
 const music=projectMusic(request.music_source);
 const stills=projectPreparedStills(request.prepared_stills);
 const art=JSON.parse(await readFile(paths[2],'utf8'));
 const refs=art?.version===2?art.content?.assets:[];
 if(!Array.isArray(refs)||refs.length>ART_COUNT||refs.some(a=>!Number.isSafeInteger(a?.size)||a.size<=0||a.size>ART_FILE_BYTES)||refs.reduce((n,a)=>n+a.size,0)>ART_BYTES||
    paths.length!==4+motion.length+(music?1:0)+stills.length+refs.length)throw Error('Media part count mismatch');
 noStillMotionOverlap(stills,motion);
 if(declared.slice(4,4+motion.length+(music?1:0)).reduce((n,v)=>n+v,0)>MOTION_BYTES+MEDIA_FILE_BYTES)throw Error('Media quota');
 for(const [j,m] of motion.entries()){
  if(!m||m.bytes!==declared[4+j])throw Error('Motion size mismatch');
  await rename(paths[4+j],join(dir,'motion-'+j+'.mp4'));
 }
 if(music){
  if(music.bytes!==declared[4+motion.length])throw Error('Music size mismatch');
  await rename(paths[4+motion.length],join(dir,'music-source.bin'));
 }
 for(const [j,m] of stills.entries()){
  const i=4+motion.length+(music?1:0)+j;
  if(m.bytes!==declared[i])throw Error('UHD still size mismatch');
  await rename(paths[i],join(dir,'prepared-'+j+'.png'));
 }
 for(const [j,a] of refs.entries()){const i=4+motion.length+(music?1:0)+stills.length+j;if(a.size!==declared[i])throw Error('Art part size mismatch');await rename(paths[i],join(dir,'art-source-'+j+'.bin'));}
 return {paths:paths.slice(0,4),request};
}

export function registerUhd(app:Express,root:string,privateDir:string){
 const brandRoot=process.env.NEXUS_HISTOVIVA_BRAND_DIR;
 app.get('/local/histoviva/brand-status',async(req,res)=>{
  if(req.socket.remoteAddress!=='127.0.0.1'||req.get('host')!=='127.0.0.1:3000'||req.get('sec-fetch-site')!=='same-origin'){res.sendStatus(403);return}
  const entries=await Promise.all((Object.keys(BRAND_ASSETS) as (keyof typeof BRAND_ASSETS)[]).map(async k=>{try{await verifyBrandFile(brandRoot,k);return [k,true]}catch{return [k,false]}}));
  res.set('Cache-Control','no-store').json(Object.fromEntries(entries));
 });
 const checkout=process.env.NEXUS_UHD_RENDERER;
 if(!checkout||!isAbsolute(checkout))return;
 // Only the local operator can choose storage roots. The browser supplies no paths.
 const exportRoot=process.env.NEXUS_UHD_OUTPUT_DIR??join(privateDir,'exports');
 const workRoot=process.env.NEXUS_UHD_WORK_DIR??privateDir;
 if(!isAbsolute(exportRoot)||!isAbsolute(workRoot))throw Error('UHD storage directories must be absolute');
 // Stream a previously verified private output. No generic file paths or public routes.
 app.get('/local/histoviva/uhd/:id',async(req,res)=>{
  if(req.socket.remoteAddress!=='127.0.0.1'||req.get('host')!=='127.0.0.1:3000'||req.get('sec-fetch-site')!=='same-origin'||
     !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(req.params.id)){res.sendStatus(403);return}
  try{
   const dir=join(exportRoot,req.params.id),path=join(dir,'histoviva-4k-draft.mp4');
   const report=JSON.parse(await readFile(join(dir,'report.json'),'utf8'));
   if(report.physical_mp4_verified!==true||report.production_ready!==false||report.output_bytes!==(await stat(path)).size)throw Error('Missing output');
   res.set('Cache-Control','no-store').download(path,'histoviva-4k-draft.mp4');
  }catch{if(!res.headersSent)res.sendStatus(404)}
 });
 let busy=false;
 app.post('/local/histoviva/uhd',async(req,res)=>{
  if(req.socket.remoteAddress!=='127.0.0.1'||req.get('host')!=='127.0.0.1:3000'||
    req.get('origin')!=='http://127.0.0.1:3000'||req.get('sec-fetch-site')!=='same-origin'||
    !req.is('application/octet-stream')||req.get('content-encoding')){res.sendStatus(403);return}
  if(busy){res.sendStatus(409);return}
  busy=true;
  let work:string|undefined,heartbeat:ReturnType<typeof setInterval>|undefined;
  let status=422,result:{path:string;technical:boolean;download:string;sha256:string;bytes:number;frames:number}|{error:string;requiredBytes?:number;availableBytes?:number;scope?:string}={error:'render'};
  try{
   const sizes=inputSizes(req.get('x-nexus-sizes')??'',Number(req.get('content-length')));
   await mkdir(exportRoot,{recursive:true,mode:0o700});
   await mkdir(workRoot,{recursive:true,mode:0o700});
   assertLongDisk(exportRoot,workRoot,0,sizes.reduce((a,b)=>a+b,0)+64*1048576);
   work=await mkdtemp(join(workRoot,'.uhd-input-'));
   const {paths:[project,cuts,art,wav],request}=await receiveInputs(req,work,sizes);
   const id=randomUUID(),target=join(exportRoot,id);
   // A long render can outlive the browser's response-header timeout.
   // JSON allows leading whitespace. The final object alone carries the verdict.
   res.set('Cache-Control','no-store').type('application/json');
   heartbeat=setInterval(()=>{if(!res.destroyed)res.write(' ')},20000);
   await promisify(execFile)(process.execPath,[...(process.versions.bun?[]:['--import','tsx']),join(root,'deployment/histoviva-long-render.ts'),project,wav,cuts,art,checkout,target],
    {cwd:root,env:{PATH:process.env.PATH,HOME:work,TMPDIR:work,NEXUS_UHD_WORK_DIR:workRoot,NEXUS_HISTOVIVA_BRAND_DIR:brandRoot,LANG:'C.UTF-8'},maxBuffer:16777216});
   const report=JSON.parse(await readFile(join(target,'report.json'),'utf8'));
   const path=join(target,'histoviva-4k-draft.mp4');
   const hash=createHash('sha256');
   for await(const chunk of createReadStream(path))hash.update(chunk);
   if(report.project_id!==request.project_id||report.revision!==request.revision||report.wav_sha256!==request.wav_sha256||
      report.input_binding?.boundary_request_sha256!==createHash('sha256').update(JSON.stringify(request)).digest('hex')||
      report.physical_mp4_verified!==true||report.production_ready!==false||report.output_bytes!==(await stat(path)).size||
      report.output_sha256!==hash.digest('hex'))throw Error('Invalid render result');
   result={path,technical:report.technical_qc.technical_profile_pass===true,download:'/local/histoviva/uhd/'+id,sha256:report.output_sha256,bytes:report.output_bytes,frames:report.frames};status=200;
  }catch(e){
   const disk=String(e).match(/Insufficient free disk for UHD (output|work): required (\d+) bytes; available (\d+) bytes/);
   status=disk?507:422;
   result=disk?{error:'disk',scope:disk[1],requiredBytes:Number(disk[2]),availableBytes:Number(disk[3])}:{error:'render'};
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
