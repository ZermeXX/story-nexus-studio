import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {mkdtemp,writeFile,rm,open,stat,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import type {Express,Request} from 'express';
import {blompPath,blompFolder,BLOMP_UPLOAD_LIMIT,type BlompPart} from '../utils/histovivaBlomp';
import {MiB} from '../utils/histovivaMediaBudget';
import {assertLongDisk} from '../../deployment/histoviva-long-disk';
const run=promisify(execFile);
export function blompSettings(env=process.env){
 const config=env.BLOMP_RCLONE_CONFIG,root=env.NEXUS_BLOMP_ROOT,limit=Number(env.NEXUS_BLOMP_FREE_LIMIT_BYTES);
 if(!config||!root||!Number.isSafeInteger(limit)||limit<=0||config.length>65536)throw Error('BLOMP_NOT_CONFIGURED');
 const section=config.match(/^\[blomp\]\s*$([\s\S]*?)(?=^\[|$(?![\s\S]))/m)?.[1];
 if(!section||!/^\s*type\s*=\s*s3\s*$/mi.test(section))throw Error('BLOMP_NOT_CONFIGURED');
 return {config,root:blompPath(root),limit};
}
export function localBlompRequest(req:Request){return req.socket.remoteAddress==='127.0.0.1'&&req.get('host')==='127.0.0.1:3000'&&req.get('origin')==='http://127.0.0.1:3000'&&req.get('sec-fetch-site')==='same-origin'&&!req.get('content-encoding');}
export async function shaFile(file:string){
 const h=createHash('sha256');let bytes=0;for await(const b of createReadStream(file)){h.update(b);bytes+=b.length;}return {bytes,sha256:h.digest('hex')};
}
export type BlompTransport={read:(path:string,part:BlompPart)=>AsyncIterable<Buffer>;put:(path:string,file:string,part:BlompPart)=>Promise<void>;close:()=>Promise<void>};
export async function openBlomp(privateDir:string,env=process.env):Promise<BlompTransport>{
 const {config,root,limit}=blompSettings(env);
 const dir=await mkdtemp(join(privateDir,'.blomp-config-')),cfg=join(dir,'rclone.conf');
 try{await writeFile(cfg,config,{mode:0o600,flag:'wx'});}catch(e){await rm(dir,{recursive:true,force:true});throw e;}
 const remote=(path:string)=>'blomp:'+root+'/'+blompPath(path);
 const args=['--config',cfg,'--transfers','1','--checkers','1','--retries','2','--low-level-retries','2','--contimeout','15s','--timeout','60s'];
 async function* read(path:string,part:BlompPart){
  const child=spawn('rclone',[...args,'cat',remote(path),'--count',String(part.bytes+1)],{stdio:['ignore','pipe','ignore']});
  const done=new Promise<number|null>((resolve,reject)=>{child.once('error',reject);child.once('close',resolve)});void done.catch(()=>{});
  const deadline=setTimeout(()=>child.kill(),30*60*1000);deadline.unref();
  const h=createHash('sha256');let count=0;
  try{for await(const b of child.stdout){count+=b.length;if(count>part.bytes)throw Error('BLOMP_SIZE_MISMATCH');h.update(b);yield b;}
   if(await done!==0||count!==part.bytes||h.digest('hex')!==part.sha256)throw Error('BLOMP_HASH_MISMATCH');
  }finally{clearTimeout(deadline);child.kill();await done.catch(()=>{});}
 }
 async function put(path:string,file:string,part:BlompPart){
  // An exact object is idempotent; conflicting objects must not be overwritten.
  const check=async()=>{for await(const _ of read(path,part)){};};
  try{await check();return;}catch{}
  const actual=await shaFile(file);if(actual.bytes!==part.bytes||actual.sha256!==part.sha256)throw Error('BLOMP_LOCAL_HASH_MISMATCH');
  const usage=JSON.parse((await run('rclone',[...args,'size','blomp:'+root,'--json'],{maxBuffer:65536,timeout:120000})).stdout);
  if(!Number.isSafeInteger(usage.bytes)||usage.bytes<0||usage.bytes+part.bytes>limit)throw Error('BLOMP_FREE_LIMIT');
  await run('rclone',[...args,'copyto',file,remote(path),'--immutable','--s3-no-check-bucket'],{timeout:30*60*1000,maxBuffer:65536});
  await check();
 }
 return {read,put,close:()=>rm(dir,{recursive:true,force:true})};
}
let active=false;
export function acquireBlomp(){if(active)throw Error('BLOMP_BUSY');active=true;return ()=>{active=false;};}
export function registerBlompUploads(app:Express,privateDir:string){
 app.post('/local/histoviva/blomp/upload',async(req,res)=>{
  if(!localBlompRequest(req)||!req.is('application/octet-stream')){res.sendStatus(403);return;}
  let release:()=>void;try{release=acquireBlomp();}catch{res.status(409).json({error:'BLOMP_BUSY'});return;}
  let work:string|undefined,transport:BlompTransport|undefined;
  try{
   const folder=blompFolder(decodeURIComponent(req.get('x-nexus-folder')??'')),path=blompPath(decodeURIComponent(req.get('x-nexus-path')??'')),bytes=Number(req.get('content-length'));
   if(!Number.isSafeInteger(bytes)||bytes<=0||bytes>BLOMP_UPLOAD_LIMIT)throw Error('BLOMP_SIZE_LIMIT');
   transport=await openBlomp(privateDir);assertLongDisk(privateDir,privateDir,0,bytes+64*MiB);
   work=await mkdtemp(join(privateDir,'.blomp-upload-'));const file=join(work,'input.bin');const stream=await open(file,'wx',0o600);let count=0;const h=createHash('sha256');
   try{for await(const chunk of req){const b=Buffer.from(chunk);count+=b.length;if(count>bytes)throw Error('BLOMP_SIZE_MISMATCH');h.update(b);await stream.writeFile(b);}}finally{await stream.close();}
   if(count!==bytes)throw Error('BLOMP_SIZE_MISMATCH');
   const part={path,bytes,sha256:h.digest('hex')};await transport.put(folder+'/'+path,file,part);
   res.set('Cache-Control','no-store').json(part);
  }catch(e){const code=e instanceof Error&&/^BLOMP_[A-Z_]+$/.test(e.message)?e.message:'BLOMP_TRANSFER_FAILED';res.status(422).json({error:code});}
  finally{await transport?.close().catch(()=>{});if(work)await rm(work,{recursive:true,force:true}).catch(()=>{});release();}
 });
}
