import {execFileSync} from 'node:child_process';

// Always encode the verified PCM once, independently of intermediate clip boundaries.
export function masterClockArgs(master:string, frames:number){
 if(!Number.isSafeInteger(frames)||frames<=0)throw Error('Invalid master clock');
 return ['-i',master,'-map','0:v:0','-map','1:a:0','-af',
  'aresample=48000,atrim=end_sample='+frames*1600+',asetpts=N/SR/TB',
  '-ac','2','-c:a','aac','-b:a','256k','-movie_timescale','48000'];
}

export function checkMasterClock(file:string,frames:number){
 const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','a:0',
  '-show_entries','stream=time_base,start_pts,duration_ts:packet=pts,duration','-of','json',file],
  {encoding:'utf8',maxBuffer:16*1024*1024}));
 const stream=probe.streams?.[0], packets=probe.packets;
 const end=frames*1600;
 if(stream?.time_base!=='1/48000'||stream.start_pts!==0||stream.duration_ts!==end||
    !Array.isArray(packets)||!packets.length)throw Error('Master interval mismatch');
 let next=packets[0].pts, zero=false;
 if(next>0||next< -2048)throw Error('Invalid AAC priming');
 for(const p of packets){
  if(!Number.isSafeInteger(p.pts)||p.pts!==next||!Number.isSafeInteger(p.duration)||p.duration<=0)
   throw Error('Discontinuous master clock');
  if(p.pts===0)zero=true;
  next+=p.duration;
 }
 if(!zero||next!==end)throw Error('Master boundary mismatch');
}
