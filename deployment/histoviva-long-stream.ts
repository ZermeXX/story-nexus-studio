import {logoDecoderArgs} from './histoviva-brand';
import {spawn,execFileSync,type ChildProcess} from 'node:child_process';
import {mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import type {BrandSettings,BadgeEvent} from '../src/utils/histovivaBrand';
import {join} from 'node:path';
import {UHD_FRAME_BYTES} from './histoviva-long-disk';
type Env=NodeJS.ProcessEnv;
export function checkedChild(child:ChildProcess,label:string){
 let settled=false;
 const done=new Promise<void>((resolve,reject)=>{
  child.once('error',e=>{settled=true;reject(e)});
  child.once('close',(code,signal)=>{settled=true;if(code===0&&!signal)resolve();else reject(Error(label+' exited: '+(signal??code)))});
 });
 // The encoder may fail while the next renderer batch is running.
 void done.catch(()=>{});
 return {done,stop(){if(!settled)child.kill('SIGKILL')}};
}
/** A byte-exact bounded relay, with backpressure. No raw frame files. */
export async function relayFrames(source:AsyncIterable<Uint8Array>,frames:number,write:(b:Uint8Array)=>Promise<void>,frameBytes=UHD_FRAME_BYTES){
 if(!Number.isSafeInteger(frames)||frames<=0||frames>300||!Number.isSafeInteger(frameBytes)||frameBytes<=0)throw Error('Invalid batch frame count');
 const expected=frames*frameBytes;let received=0;
 for await(const b of source){
  received+=b.length;if(received>expected)throw Error('Renderer batch contains extra frames');
  await write(b);
 }
 if(received!==expected)throw Error('Renderer batch is truncated');
}
// One bounded decoder path for the original outro and branded narration.
export async function relayBrandVideo(path:string,count:number,logo:string|undefined,start:number|undefined,env:Env,cwd:string,write:(b:Uint8Array)=>Promise<void>){
 const decoder=spawn('ffmpeg',['-v','error','-xerror','-nostdin','-threads','2','-i',path,...logoDecoderArgs(logo),...(start===undefined?[]:['-vf','trim=start_frame='+start+':end_frame='+(start+count)]),'-an','-sn','-dn','-fps_mode','passthrough','-pix_fmt','yuv420p','-f','rawvideo','pipe:1'],{cwd,env,stdio:['ignore','pipe','inherit']});
 const decoded=checkedChild(decoder,'Brand/batch decoder');
 try{await relayFrames(decoder.stdout,count,write);await decoded.done;}
 finally{decoded.stop();await decoded.done.catch(()=>{})}
}
// Each overlay is sliced on the source narration clock; no reuse of stale overlay frames.
export async function relayDecorated(path:string,count:number,offset:number,clock:number,opts:{logo?:string;subscribe?:string;subscribeAt?:number;badge?:string;badgeAt?:number},env:Env,cwd:string,write:(b:Uint8Array)=>Promise<void>){
 const inputs=['-i',path],filters=['[0:v]trim=start_frame='+offset+':end_frame='+(offset+count)+',setpts=PTS-STARTPTS[base]'];let current='base',i=1;
 const overlay=(asset:string,start:number,x:string,y:string,scale?:string)=>{
  inputs.push('-i',asset);const k=i++,a='overlay'+k,v='layer'+k;
  filters.push('['+k+':v]'+(scale?'scale='+scale+',':'')+'trim=start_frame='+start+',setpts=PTS-STARTPTS['+a+']','['+current+']['+a+']overlay='+x+':'+y+':format=yuv420:eof_action='+(scale?'repeat':'pass')+':repeatlast='+(scale?'1':'0')+'['+v+']');current=v;
 };
 if(opts.logo)overlay(opts.logo,0,'W-w-96','96','420:-1');
 if(opts.subscribe)overlay(opts.subscribe,clock-opts.subscribeAt!,'0','0');
 if(opts.badge)overlay(opts.badge,clock-opts.badgeAt!,'185','1615');
 const decoder=spawn('ffmpeg',['-v','error','-xerror','-nostdin','-threads','2',...inputs,'-filter_complex_threads','1','-filter_complex',filters.join(';'),'-map','['+current+']','-an','-sn','-dn','-fps_mode','passthrough','-pix_fmt','yuv420p','-f','rawvideo','pipe:1'],{cwd,env,stdio:['ignore','pipe','inherit']});
 const child=checkedChild(decoder,'Decorated narration decoder');
 try{await relayFrames(decoder.stdout,count,write);await child.done}finally{child.stop();await child.done.catch(()=>{})}
}
export async function streamLongRender(opts:{work:string;assets:string;encoderArgs:string[];env:Env;batches:{start_frame:number;end_frame:number;pieces:unknown[]}[];timeline:unknown[];sequencePaths?:ReadonlyMap<number,string>;manifest:(timeline:unknown[])=>unknown;frames:number;logo?:string;outro?:string;intro?:string;subscribe?:string;badgeFont?:string;badgeLogo?:string;brand?:BrandSettings;badgeEvents?:BadgeEvent[];probe:(path:string)=>any}){
 const {work,assets,env,batches,timeline,manifest,frames,probe}=opts;
 const encoder=spawn('ffmpeg',['-v','error','-xerror','-nostdin','-f','rawvideo','-pixel_format','yuv420p','-video_size','3840x2160','-framerate','30','-i','pipe:0',...opts.encoderArgs],{cwd:work,env,stdio:['pipe','ignore','inherit']});
 const encoded=checkedChild(encoder,'Final encoder');
 let inputError:Error|undefined;
 encoder.stdin.on('error',e=>{inputError=e});
 const write=(b:Uint8Array)=>new Promise<void>((resolve,reject)=>{
  if(inputError||encoder.stdin.destroyed){reject(inputError??Error('Final encoder input closed'));return}
  encoder.stdin.write(b,e=>e?reject(e):resolve());
 });
 let offset=0,cursor=0,inserted=0; const badges=new Map<number,string>();
 const deadline=setTimeout(()=>encoded.stop(),3*60*60*1000);
 try{
  for(const [i,b] of batches.entries()){
   const count=b.end_frame-b.start_frame;
   if(b.start_frame!==cursor||count<=0||count>300||b.pieces.length<1||b.pieces.length>8)throw Error('Invalid render batch');
   const dir=join(work,'batch-'+i);mkdirSync(dir);
   try{
    const direct=opts.sequencePaths?.get(i);
    const path=direct??join(dir,'output','long_unverified_draft.mp4');
    if(direct){if(b.pieces.length!==1)throw Error('Invalid sequence batch');}
    else{
    writeFileSync(join(dir,'manifest.json'),JSON.stringify(manifest(timeline.slice(offset,offset+b.pieces.length))),{flag:'wx'});
    const rendered=checkedChild(spawn('python3',['-I',join(work,'assemble_scenes.py'),'manifest.json','--assets-dir',assets],{cwd:dir,env:{...env,HOME:dir,TMPDIR:dir},stdio:['ignore','ignore','inherit']}),'Pinned renderer');
    try{await Promise.race([rendered.done,encoded.done.then(()=>{throw Error('Final encoder exited before source completed')})])}
    finally{rendered.stop();await rendered.done.catch(()=>{})}
    const v=probe(path).streams.find((s:any)=>s.codec_type==='video');
    if(v?.codec_name!=='h264'||v.width!==3840||v.height!==2160||v.avg_frame_rate!=='30/1'||Number(v.nb_frames)!==count)throw Error('Renderer batch profile mismatch');
    }
    if(!opts.intro&&!opts.subscribe&&!opts.badgeEvents?.length){
     if(direct)await relayDecorated(path,count,0,b.start_frame,{logo:opts.logo},env,dir,write);
     else await relayBrandVideo(path,count,opts.logo,undefined,env,dir,write);
    }
    else{
     const introAt=opts.brand?.introAfterFrame,subAt=opts.brand?.subscribeAtFrame;
     const edges=[b.start_frame,b.end_frame,...(opts.intro?[introAt!]:[]),...(opts.subscribe?[subAt!,subAt!+150]:[]),...(opts.badgeEvents??[]).flatMap(e=>[e.start,e.end])].filter(p=>p>=b.start_frame&&p<=b.end_frame);
     const split=[...new Set(edges)].sort((a,b)=>a-b);
     for(let j=0;j<split.length-1;j++){
      const start=split[j],end=split[j+1];
      if(opts.intro&&start===introAt){await relayBrandVideo(opts.intro,180,undefined,undefined,env,dir,write);inserted+=180;}
      const event=opts.badgeEvents?.find(e=>e.start<=start&&e.end>start);
      let badge:string|undefined;
      if(event){
       badge=badges.get(event.start);
       if(!badge){badge=join(work,'v8-'+event.start+'.mov');execFileSync('python3',['-I',fileURLToPath(new URL('./histoviva-v8-panel.py',import.meta.url)),JSON.stringify({...event,style:opts.brand!.badgeStyle}),opts.badgeLogo!,opts.badgeFont!,badge],{env,cwd:dir,stdio:'inherit',timeout:120000});badges.set(event.start,badge);}
      }
      const sub=opts.subscribe&&subAt!<=start&&start<subAt!+150?opts.subscribe:undefined;
      await relayDecorated(path,end-start,start-b.start_frame,start,{logo:opts.logo,subscribe:sub,subscribeAt:subAt,badge,badgeAt:event?.start},env,dir,write);
      if(event&&end===event.end){rmSync(badge!,{force:true});badges.delete(event.start);}
     }
    }
    offset+=b.pieces.length;cursor=b.end_frame;
   }finally{rmSync(dir,{recursive:true,force:true})}
  }
  if(opts.outro){
   const v=probe(opts.outro).streams.find((s:any)=>s.codec_type==='video');
   if(v?.codec_name!=='h264'||v.width!==3840||v.height!==2160||v.avg_frame_rate!=='30/1'||Number(v.nb_frames)!==600)throw Error('Brand outro profile mismatch');
   for(let i=0;i<2;i++){
    await relayBrandVideo(opts.outro,300,undefined,i*300,env,work,write);cursor+=300;
   }
  }
  if(cursor+inserted!==frames||offset!==timeline.length)throw Error('Incomplete render batch coverage');
  encoder.stdin.end();
  await encoded.done;
 }finally{clearTimeout(deadline);encoder.stdin.destroy();encoded.stop();await encoded.done.catch(()=>{})}
}
