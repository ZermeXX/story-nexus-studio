import {statfsSync,statSync} from 'node:fs';
import {MOTION_BYTES,MEDIA_FILE_BYTES,ART_BYTES,STILL_BYTES} from '../src/utils/histovivaMediaBudget';
const MiB=1024*1024;
export const UHD_FRAME_BYTES=3840*2160*3/2;
/** Peak disk reservation, not a bitrate target. Includes VBV burst and container
 * headroom; intermediate video is bounded to one <=300-frame renderer batch. */
export function longDiskBudget(frames:number,masterBytes:number,mediaBytes:number,stillBytes=0,artBytes=32*MiB){
 if(!Number.isSafeInteger(frames)||frames<16*60*30||frames>20*60*30||
    !Number.isSafeInteger(masterBytes)||masterBytes<44||masterBytes>180*MiB||
    !Number.isSafeInteger(mediaBytes)||mediaBytes<0||mediaBytes>MOTION_BYTES+MEDIA_FILE_BYTES||!Number.isSafeInteger(stillBytes)||stillBytes<0||stillBytes>STILL_BYTES||!Number.isSafeInteger(artBytes)||artBytes<0||artBytes>ART_BYTES)
  throw Error('Invalid UHD disk budget inputs');
 const output=Math.ceil((frames/30*45256000+90000000)/8*1.02)+64*MiB;
 // Master + exact PCM pieces, Art, source media, decoded music, and a private
 // 10 s batch (renderer segments/cache/concat/preview, capped at ~46 Mbit/s).
 const work=2*masterBytes+mediaBytes+stillBytes+artBytes+(mediaBytes?230*MiB:0)+512*MiB+128*MiB;
 return {output,work};
}
export function assertLongDisk(outputDir:string,workDir:string,output:number,work:number){
 const a=statfsSync(outputDir),b=statfsSync(workDir);
 const same=statSync(outputDir).dev===statSync(workDir).dev;
 const need=(dir:string,available:number,required:number)=>{
  if(available<required)throw Error('Insufficient free disk for UHD '+dir+': required '+required+' bytes; available '+available+' bytes');
 };
 need('output',a.bavail*a.bsize,output+(same?work:0));
 if(!same)need('work',b.bavail*b.bsize,work);
}
