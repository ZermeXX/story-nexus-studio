import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {MOTION_COUNT,MOTION_BYTES,MEDIA_FILE_BYTES,MAX_INPUT_PARTS,ART_BYTES,ART_COUNT,STILL_BYTES} from '../src/utils/histovivaMediaBudget';
import {validateMotionSources,validateRenderMedia,type MotionSource} from '../src/utils/histovivaRenderMedia';
import {projectLongMotion,readArtSource,verifyLongMotion} from '../deployment/histoviva-long-motion';
import {buildMotionBatches} from '../deployment/histoviva-long-plan';
import {inputSizes,receiveInputs} from '../src/lib/histoviva-uhd.server';
import {longDiskBudget} from '../deployment/histoviva-long-disk';
import {addVisualAsset,type VisualAsset} from '../src/components/art/visualAssets';
const sha=(data:Buffer)=>createHash('sha256').update(data).digest('hex');
const pngs=Array.from({length:124},(_,i)=>Buffer.from('transport-only-reference-'+i));
const ranges=pngs.map((p,i)=>({shot_id:'V-'+i,asset_id:'a-'+i,image_sha256:sha(p),start_frame:Math.floor(i*33000/124),end_frame:Math.floor((i+1)*33000/124)}));
const clips=ranges.flatMap((r,i)=>[0,1].map(j=>Buffer.from('transport-only-clip-'+i+'-'+j)));
const rows:MotionSource[]=ranges.flatMap((r,i)=>([[4,6],[6,4],[8,4]] as const)[i%3].map((duration_seconds,fragment_index)=>({shot_id:r.shot_id,asset_id:r.asset_id,image_sha256:r.image_sha256,mode:'sequence',fragment_index,duration_seconds,bytes:clips[2*i+fragment_index].length,sha256:sha(clips[2*i+fragment_index]),source:'test only',rights_evidence:'test only'})));
test('124 parents, 248 mixed fragments, 1100 seconds with exact continuous PCM coverage',()=>{
 const media=validateRenderMedia({motion:rows.map((meta,i)=>({meta,file:new Blob([new Uint8Array(clips[i])]),name:'clip-'+i+'.mp4'}))});
 const plan=buildMotionBatches(ranges,projectLongMotion(media.motion.map(x=>x.meta),ranges));
 assert.equal(plan.length,248);
 let end=0;
 for(const [i,b] of plan.entries()){
  assert.equal(b.pieces.length,1);
  const p=b.pieces[0];assert.equal(p.start_sample,end);assert.equal(p.end_sample,p.end_frame*1600);
  assert.equal(p.shot_id,rows[i].shot_id);assert(p.end_frame-p.start_frame<=240);end=p.end_sample;
 }
 assert.equal(end,52_800_000);
 assert.equal(plan.at(-1)?.end_frame,33000);
});
test('local receiver writes independently sized files for 248 clips and 124 separate Art references',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'nexus-capacity-'));
 try{
  const art={format:'nexus-art-catalog',version:2,content:{assets:ranges.map((r,i)=>({id:r.asset_id,mime:'image/png',sha256:r.image_sha256,size:pngs[i].length}))}};
  const request={mode:'manual-long-4k-draft',production_ready:false,audio_text_verified:false,alignment_status:'unresolved',motion_sources:rows};
  const parts=[Buffer.from('{}'),Buffer.from(JSON.stringify(request)),Buffer.from(JSON.stringify(art)),Buffer.from('PCM placeholder'),...clips,...pngs];
  const lengths=parts.map(p=>p.length);
  async function* chunks(){for(const p of parts){const mid=Math.floor(p.length/2);yield p.subarray(0,mid);yield p.subarray(mid)}}
  await receiveInputs(chunks(),dir,inputSizes(lengths.join(','),lengths.reduce((a,b)=>a+b,0)));
  for(const [i,r] of rows.entries())assert.equal(sha(await readFile(join(dir,'motion-'+i+'.mp4'))),r.sha256);
  for(const [i,r] of art.content.assets.entries())assert.equal(sha(readArtSource(art,r,i,join(dir,'boundaries.json'))),r.sha256);
  await writeFile(join(dir,'art-source-123.bin'),Buffer.alloc(pngs[123].length));
  assert.throws(()=>readArtSource(art,art.content.assets[123],123,join(dir,'boundaries.json')),/Art bytes mismatch/);
 }finally{await rm(dir,{recursive:true,force:true})}
});
test('large input still has hard count, per-file, total-byte and disk caps',()=>{
 const sample=rows[0],all=Array.from({length:MOTION_COUNT},(_,i)=>({...sample,shot_id:'s'+i}));
 assert.equal(validateMotionSources(all).length,MOTION_COUNT);
 assert.throws(()=>validateMotionSources([...all,{...sample,shot_id:'overflow'}]),/Invalid motion list/);
 assert.throws(()=>validateMotionSources(all.map(r=>({...r,bytes:MEDIA_FILE_BYTES}))),/Motion quota/);
 assert.throws(()=>validateMotionSources([{...sample,bytes:MEDIA_FILE_BYTES+1}]),/Invalid motion source/);
 const parts=Array(MAX_INPUT_PARTS).fill(1);assert.equal(inputSizes(parts.join(','),parts.length).length,MAX_INPUT_PARTS);
 assert.throws(()=>inputSizes([...parts,1].join(','),parts.length+1));
 const disk=longDiskBudget(33000,105_600_044,MOTION_BYTES,STILL_BYTES,ART_BYTES);
 assert(disk.work>MOTION_BYTES+STILL_BYTES+ART_BYTES);
 assert.throws(()=>longDiskBudget(33000,105_600_044,MOTION_BYTES+MEDIA_FILE_BYTES+1));
 assert.throws(()=>longDiskBudget(33000,105_600_044,1,0,ART_BYTES+1));
 const art=Array.from({length:ART_COUNT},(_,i)=>({id:'art'+i,file:new File(['a'],'a.png',{type:'image/png'}),category:'image' as const}));
 let items:VisualAsset[]=[];for(const a of art)items=addVisualAsset(items,a,true);
 assert.equal(items.length,ART_COUNT);
 assert.throws(()=>addVisualAsset(items,{...art[0],id:'overflow'},true));
 assert.throws(()=>addVisualAsset(art.slice(0,30),art[30]),/asset-limit/);
});
test('new binary Art path physically verifies one 4K source, rejects altered reference',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'nexus-binary-art-'));
 try{
  const video=join(dir,'motion-0.mp4');
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=blue:s=3840x2160:r=30:d=4','-vf','setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709','-an','-c:v','libx264','-threads','2','-preset','ultrafast','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',video]);
  const png=execFileSync('ffmpeg',['-v','error','-threads','2','-i',video,'-frames:v','1','-pix_fmt','rgb24','-threads','1','-c:v','png','-f','image2pipe','-'],{maxBuffer:32*1024*1024});
  await writeFile(join(dir,'art-source-0.bin'),png);
  const data=await readFile(video),entry={id:'a',mime:'image/png',size:png.length,sha256:sha(png)},art={version:2,content:{assets:[entry]}};
  const m:MotionSource={shot_id:'s',asset_id:'a',image_sha256:entry.sha256,mode:'sequence',fragment_index:0,duration_seconds:4,sha256:sha(data),bytes:data.length,source:'technical fixture',rights_evidence:'test only'};
  assert.equal((await verifyLongMotion([m],join(dir,'boundaries.json'),art)).size,1);
  await writeFile(join(dir,'art-source-0.bin'),Buffer.alloc(png.length));
  await assert.rejects(verifyLongMotion([m],join(dir,'boundaries.json'),art),/Art bytes mismatch/);
 }finally{await rm(dir,{recursive:true,force:true})}
});
