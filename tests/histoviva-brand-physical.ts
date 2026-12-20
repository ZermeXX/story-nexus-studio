/** Operator-only physical component check using supplied approved files, no generated replacements. */
import {spawn,execFileSync} from 'node:child_process';
import {resolve,join} from 'node:path';
import {verifyBrand,appendOutroAudio} from '../deployment/histoviva-brand';
import {checkedChild,relayBrandVideo} from '../deployment/histoviva-long-stream';
import {masterClockArgs,checkMasterClock} from '../deployment/histoviva-master-clock';
import {defaultBrand} from '../src/utils/histovivaBrand';
import assert from 'node:assert/strict';
async function main(){
 const [root,dir]=process.argv.slice(2).map(p=>resolve(p));
 const files=await verifyBrand({...defaultBrand(),logo:true,outro:true},root);
 const reserve=await verifyBrand({...defaultBrand(),logo:true,logoVariant:'reserve'},root);
 const out=join(dir,'brand-component.mp4'),body=join(dir,'body.mp4'),voice=join(dir,'voice.wav'),frames=660;
 const audio=appendOutroAudio(masterClockArgs(voice,60),files.outro,60);
 const encoder=spawn('ffmpeg',['-v','error','-xerror','-nostdin','-f','rawvideo','-pixel_format','yuv420p','-video_size','3840x2160','-framerate','30','-i','pipe:0','-filter_threads','1','-filter_complex_threads','1',...audio,'-vf','setpts=N/(30*TB),setsar=1,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709','-r','30','-fps_mode','cfr','-c:v','libx264','-preset','veryfast','-b:v','40M','-pix_fmt','yuv420p','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-maxrate','45M','-bufsize','90M','-movflags','+faststart','-threads','2','-n',out],{stdio:['pipe','ignore','inherit']});
 const done=checkedChild(encoder,'Brand physical check');let error:Error|undefined;
 encoder.stdin.on('error',e=>{error=e});
 const write=(b:Uint8Array)=>new Promise<void>((yes,no)=>{if(error||encoder.stdin.destroyed)return no(error??Error('Closed encoder'));encoder.stdin.write(b,e=>e?no(e):yes())});
 try{
 await relayBrandVideo(body,60,files.logo,undefined,process.env,dir,write);
 for(let i=0;i<2;i++)await relayBrandVideo(files.outro!,300,undefined,i*300,process.env,dir,write);
 encoder.stdin.end();await done.done;
 }finally{encoder.stdin.destroy();done.stop();await done.done.catch(()=>{})}
 checkMasterClock(out,frames);
 const p=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',out],{encoding:'utf8'})),v=p.streams.find((s:any)=>s.codec_type==='video');
 assert.equal(Number(v.nb_frames),frames);assert.equal(v.width,3840);assert.equal(v.height,2160);assert.equal(v.avg_frame_rate,'30/1');assert.equal(Number(v.duration),22);
 assert.ok(reserve.logo);
 execFileSync('ffmpeg',['-v','error','-xerror','-threads','2','-i',out,'-f','null','-'],{stdio:'inherit'});
 console.log('PASS component: 660 UHD frames, 22 s, 48 kHz exact clock and full decode');
}
main().catch(e=>{console.error(e);process.exitCode=1});
