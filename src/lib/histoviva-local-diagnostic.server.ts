import {histovivaPreviewProfile} from '../utils/histovivaPreviewProfiles';
import express,{type Express} from 'express';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,writeFile,readFile,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
const execute=promisify(execFile);
export function registerHistovivaLocalDiagnostic(app:Express,root:string,checkout:string){
 let busy=false;
 app.post('/local/histoviva/diagnostic', (req,res,next)=>{
  if(req.socket.remoteAddress!=='127.0.0.1'||req.get('host')!=='127.0.0.1:3000'||req.get('origin')!=='http://127.0.0.1:3000'||req.get('sec-fetch-site')!=='same-origin'||req.get('x-nexus-diagnostic')!=='1'||!req.is('application/json')){res.sendStatus(403);return;}
  next();
 },express.json({limit:'24mb'}),async(req,res)=>{
  if(busy){res.sendStatus(409);return;}busy=true;let work:string|undefined;
  try{
   const b=req.body;
   if(!b||!b.project||!Array.isArray(b.images)||b.images.length<2||b.images.length>8)throw Error('Invalid request');
   const profile=histovivaPreviewProfile(b.request?.mode);
   const decode=(s:unknown,max:number)=>{if(typeof s!=='string'||s.length>Math.ceil(max/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(s))throw Error('Invalid media');const data=Buffer.from(s,'base64');if(data.length>max||data.toString('base64')!==s)throw Error('Invalid media');return data;};
   work=await mkdtemp(join(tmpdir(),'nexus-ui-diagnostic-'));
   await writeFile(join(work,'project.json'),JSON.stringify(b.project));
   await writeFile(join(work,'boundaries.json'),JSON.stringify(b.request));
   await writeFile(join(work,'master.wav'),decode(b.wav,profile.maxSeconds===60?12*1024*1024:2*1024*1024));
   for(let i=0;i<b.images.length;i++)await writeFile(join(work,'still-'+i+'.png'),decode(b.images[i],1024*1024));
   const out=join(work,'output');
   await execute('bun',[resolve(root,'deployment/histoviva-local-preview.ts'),join(work,'project.json'),join(work,'master.wav'),'--synthetic-multi',join(work,'boundaries.json'),resolve(checkout),out],{cwd:root,env:{PATH:process.env.PATH??'/usr/bin:/bin',HOME:work,TMPDIR:work,LANG:'C.UTF-8'},timeout:240000,maxBuffer:2*1024*1024});
   const report=JSON.parse(await readFile(join(out,'diagnostic-report.json'),'utf8'));
   const video=await readFile(join(out,'diagnostic_unsynchronized_720p_preview.mp4'));
   if(report.resolution!==profile.resolution||report.physical_mp4_verified!==true||report.production_ready!==false||report.audio_text_verified!==false||report.alignment_status!=='unresolved'||report.output_sha256!==createHash('sha256').update(video).digest('hex'))throw Error('Invalid physical output');
   if(video.length>96*1024*1024)throw Error('Output limit');
   res.set('Cache-Control','no-store').json({report,mp4:video.toString('base64')});
  }catch{if(!res.headersSent)res.status(422).json({error:'LOCAL_DIAGNOSTIC_FAILED'});}
  finally{if(work)await rm(work,{recursive:true,force:true}).catch(()=>{});busy=false;}
 });
}
