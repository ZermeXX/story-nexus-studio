import {createHash} from 'node:crypto';
import {createReadStream,createWriteStream,lstatSync,mkdtempSync,rmSync} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {projectMusic,type MusicSource} from '../src/utils/histovivaRenderMedia';

export async function verifyLongMusic(source:MusicSource|undefined,requestPath:string,assets?:string){
 if(!source)return;
 projectMusic(source);
 const path=join(dirname(resolve(requestPath)),'music-source.bin'),before=lstatSync(path);
 if(!before.isFile()||before.size!==source.bytes)throw Error('Missing music bytes');
 const copy=assets?join(assets,'music-source.bin'):path;
 if(assets)await pipeline(createReadStream(path),createWriteStream(copy,{flags:'wx'}));
 const hash=createHash('sha256');for await(const b of createReadStream(copy,{highWaterMark:1048576}))hash.update(b);
 const after=lstatSync(path);
 if(before.ino!==after.ino||before.dev!==after.dev||before.size!==after.size||before.mtimeMs!==after.mtimeMs||before.ctimeMs!==after.ctimeMs||hash.digest('hex')!==source.sha256)throw Error('Music integrity mismatch');
 const args=['-v','error','-xerror','-nostdin','-protocol_whitelist','file,pipe','-f',source.format,'-i',copy,'-map','0:a:0','-vn','-sn','-dn','-ar','48000','-ac','2','-c:a','pcm_s16le','-t','1201'];
 // Preflight fully decodes locally; render uses the same normalized PCM as the mix.
 const temp=assets?undefined:mkdtempSync(join(tmpdir(),'nexus-music-'));
 try{
 const wav=join(assets??temp!,'music-pcm.wav');
 execFileSync('ffmpeg',[...args,'-f','wav','-n',wav],{timeout:180000,stdio:'ignore'});
 const p=JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','a:0','-show_entries','stream=duration_ts,time_base,sample_rate,channels','-of','json',wav],{encoding:'utf8',timeout:30000}));
 const s=p.streams?.[0];
 if(s?.time_base!=='1/48000'||s.sample_rate!=='48000'||s.channels!==2||!Number.isSafeInteger(s.duration_ts)||s.duration_ts<48000||s.duration_ts>1200*48000)throw Error('Music duration must be 1–1200 seconds');
 const end=lstatSync(path);
 if(before.ino!==end.ino||before.dev!==end.dev||before.size!==end.size||before.mtimeMs!==end.mtimeMs||before.ctimeMs!==end.ctimeMs)throw Error('Music changed during decode');
 return assets?{path:wav,samples:Number(s.duration_ts)}:undefined;
 }finally{if(temp)rmSync(temp,{recursive:true,force:true})}
}

// Preserve exact master sample clock. Leave headroom and suppress source clip audio.
export function mixedMasterArgs(master:string,frames:number,music:MusicSource,pcm:{path:string;samples:number}){
 const n=frames*1600,end=(music.repeat?n:Math.min(n,pcm.samples))/48000,fade=Math.min(1.5,end/2);
 const filter='[1:a:0]aresample=48000,atrim=end_sample='+n+',asetpts=N/SR/TB,pan=stereo|c0=c0|c1=c0,volume=0.85[voice];'+
 '[2:a:0]aresample=48000,atrim=end_sample='+n+',asetpts=N/SR/TB,volume='+music.gain+',afade=t=in:st=0:d='+fade+',afade=t=out:st='+Math.max(0,end-fade)+':d='+fade+',apad,atrim=end_sample='+n+'[bed];'+
 '[voice][bed]amix=inputs=2:duration=first:normalize=0,atrim=end_sample='+n+',asetpts=N/SR/TB[mix]';
 return ['-i',master,...(music.repeat?['-stream_loop','-1']:[]),'-i',pcm.path,'-filter_complex',filter,'-map','0:v:0','-map','[mix]','-ac','2','-c:a','aac','-b:a','256k','-movie_timescale','48000'];
}
