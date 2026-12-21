import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {validateMotionSources,motionSourceKey,validateRenderMedia,type MotionSource} from '../src/utils/histovivaRenderMedia';
import {projectLongMotion,verifyLongMotion} from '../deployment/histoviva-long-motion';
import {buildMotionBatches} from '../deployment/histoviva-long-plan';
const range={shot_id:'V01-011',asset_id:'a1',image_sha256:'a'.repeat(64),start_frame:0,end_frame:500};
const base={shot_id:range.shot_id,asset_id:range.asset_id,image_sha256:range.image_sha256,sha256:'b'.repeat(64),bytes:4,source:'local fixture',rights_evidence:'original test only'};
const seq:MotionSource[]=[4,6,8].map((duration_seconds,fragment_index)=>({...base,mode:'sequence',duration_seconds:duration_seconds as 4|6|8,fragment_index}));
test('exact fragment/frame/sample coverage, last clip trim, unchanged legacy path',()=>{
 const rows=projectLongMotion(seq,[range])!;
 const batches=buildMotionBatches([range],rows);
 const pieces=batches.flatMap(b=>b.pieces);
 assert.deepEqual(pieces.map(p=>[p.start_frame,p.end_frame]),[[0,120],[120,300],[300,500]]);
 assert.deepEqual(pieces.map(p=>[p.start_sample,p.end_sample]),[[0,192000],[192000,480000],[480000,800000]]);
 assert.deepEqual(pieces.map(p=>p.motion_key),seq.map(motionSourceKey));
 assert(pieces.every(p=>p.shot_id===range.shot_id&&p.asset_id===range.asset_id));
 assert.deepEqual(buildMotionBatches([range]).flatMap(b=>b.pieces).map(p=>[p.start_frame,p.end_frame]),[[0,300],[300,500]]);
 const legacy:MotionSource={...base,mode:'repeat-per-piece'};
 assert.deepEqual(projectLongMotion([legacy],[range]),[legacy]);
 assert.deepEqual(buildMotionBatches([range],[legacy]),buildMotionBatches([range]));
 assert.deepEqual(validateRenderMedia({motion:seq.map(meta=>({meta,file:new Blob([new Uint8Array(4)]),name:'fixture.mp4'}))}).motion.length,3);
});
test('reject gap, redundant clip, duplicate index, invalid duration, mixed legacy and stale parent',()=>{
 assert.throws(()=>buildMotionBatches([range],seq.slice(0,2)),/does not cover/);
 assert.throws(()=>buildMotionBatches([{...range,end_frame:300}],seq),/Unneeded/);
 for(const bad of [[seq[1],seq[0]],[seq[0],seq[0]],[{...seq[0],duration_seconds:5}],[seq[0],{...base,mode:'repeat-per-piece'}],[{...seq[0],path:'/tmp/a'}]])assert.throws(()=>validateMotionSources(bad));
 assert.throws(()=>projectLongMotion([{...seq[0],asset_id:'bad'}],[range]),/Stale/);
});
test('physical native 4/6/8-second input checks, SHA-256 and decoded first-frame binding',async()=>{
 const tmp=mkdtempSync(join(tmpdir(),'nexus-motion-sequence-'));
 const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
 try{
  const entries:MotionSource[]=[];let png:Buffer|undefined;
  for(const [i,duration] of ([4,6,8] as const).entries()){
   const clip=join(tmp,'motion-'+i+'.mp4');
   execFileSync('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i','color=c=blue:s=3840x2160:r=30:d='+duration,'-vf','setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709','-an','-c:v','libx264','-threads','2','-preset','ultrafast','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-movflags','+faststart',clip]);
   if(!png)png=execFileSync('ffmpeg',['-v','error','-i',clip,'-frames:v','1','-pix_fmt','rgb24','-threads','1','-c:v','png','-f','image2pipe','-'],{maxBuffer:32*1024*1024});
   const bytes=readFileSync(clip);
   entries.push({...base,mode:'sequence',fragment_index:i,duration_seconds:duration,image_sha256:sha(png),sha256:sha(bytes),bytes:bytes.length});
  }
  const art={content:{assets:[{id:base.asset_id,mime:'image/png',sha256:sha(png!),size:png!.length,base64:png!.toString('base64')}]}};
  const verified=await verifyLongMotion(entries,join(tmp,'boundaries.json'),art);
  assert.equal(verified.size,3);
  assert.deepEqual([...verified.keys()],entries.map(motionSourceKey));
  await assert.rejects(verifyLongMotion([{...entries[0],duration_seconds:6} as MotionSource],join(tmp,'boundaries.json'),art),/Expected silent/);
 }finally{rmSync(tmp,{recursive:true,force:true})}
});
