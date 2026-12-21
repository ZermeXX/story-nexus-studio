import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {defaultBrand,projectBrand,brandFrames,brandBadgeEvents,v8Style} from '../src/utils/histovivaBrand';
import {verifyBrand,applyBrandAudio} from '../deployment/histoviva-brand';
import {masterClockArgs,checkMasterClock} from '../deployment/histoviva-master-clock';
import {mixedMasterArgs} from '../deployment/histoviva-long-music';
import {relayDecorated,relayBrandVideo} from '../deployment/histoviva-long-stream';
const root=process.env.NEXUS_HISTOVIVA_BRAND_DIR!;
const b={...defaultBrand(),intro:true,introAfterFrame:180,subscribe:true,subscribeAtFrame:300,badges:true,badgeVersion:8 as const,badgeStyle:v8Style()};
test('approved components coexist on source clock; invalid placement rejected',()=>{
 assert.deepEqual(projectBrand(b),b);assert.equal(brandFrames(600,b),780);
 assert.throws(()=>brandFrames(400,b));assert.throws(()=>brandFrames(600,{...b,subscribeAtFrame:100}));
 const scenes=[{text_overlay:'UPANO VALLEY\n500 BC – 600 AD',shots:[{shot_id:'a'}]}];
 assert.deepEqual(brandBadgeEvents(b,scenes,[{shot_id:'a',start_frame:0,end_frame:180}]),[{start:15,end:165,text:scenes[0].text_overlay}]);
 assert.throws(()=>brandBadgeEvents(b,scenes,[{shot_id:'a',start_frame:290,end_frame:600}]));
});
test('physical new files, exact mixed audio clock and real alpha relay',async()=>{
 const files=await verifyBrand(b,root);assert.ok(files.intro&&files.subscribe&&files.badgeFont&&files.badgeLogo);
 const dir=mkdtempSync(join(tmpdir(),'brand-new-'));
 const run=(args:string[])=>execFileSync('ffmpeg',['-v','error','-xerror',...args],{stdio:'inherit'});
 try{
  const wav=join(dir,'voice.wav'),bed=join(dir,'bed.wav'),body=join(dir,'body.mp4'),badge=join(dir,'badge.mov');
  run(['-f','lavfi','-i','sine=sample_rate=48000:duration=20','-c:a','pcm_s16le',wav]);
  run(['-f','lavfi','-i','sine=sample_rate=48000:duration=20','-ac','2','-c:a','pcm_s16le',bed]);
  for(const [i,args] of [masterClockArgs(wav,600),mixedMasterArgs(wav,600,{gain:.08,repeat:false} as any,{path:bed,samples:960000})].entries()){
   // mixed fixture requires stereo
   const out=join(dir,'audio'+i+'.mp4');
   run(['-f','lavfi','-i','color=s=32x32:r=30:d=26',...applyBrandAudio(args,files,b,600),'-c:v','libx264',out]);checkMasterClock(out,780);
  }
  run(['-f','lavfi','-i','color=c=blue:s=3840x2160:r=30:d=1','-c:v','libx264','-threads','2',body]);
  execFileSync('python3',['-I','deployment/histoviva-v8-panel.py',JSON.stringify({start:0,end:90,text:'UPANO VALLEY\n500 BC – 600 AD',style:b.badgeStyle}),files.badgeLogo!,files.badgeFont!,badge],{stdio:'inherit'});
  let bytes=0;const write=async(v:Uint8Array)=>{bytes+=v.length};
  await relayDecorated(body,10,0,320,{subscribe:files.subscribe,subscribeAt:300},process.env,dir,write);
  await relayDecorated(body,10,0,30,{badge,badgeAt:0},process.env,dir,write);
  assert.equal(bytes,20*3840*2160*1.5);
  // Physically check new intro relay only; no repeated original outro test.
  bytes=0;await relayBrandVideo(files.intro!,180,undefined,undefined,process.env,dir,write);assert.equal(bytes,180*3840*2160*1.5);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
