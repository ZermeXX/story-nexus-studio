import {test,expect} from 'bun:test';
import {mkdtempSync,rmSync,openSync,writeSync,ftruncateSync,closeSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {inspectLongMasterFile,prepareLongMontagePlan,LONG_PCM_READ_BYTES} from '../deployment/histoviva-long-plan';
import {createProject} from '../src/design-system/projectRegistry';
import {sha256} from '../deployment/histoviva-local-preview-core';
function wav(path:string,seconds:number,bits:number){
 const size=seconds*48000*(bits/8),h=Buffer.alloc(44);h.write('RIFF');h.writeUInt32LE(size+36,4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);h.writeUInt32LE(48000,24);h.writeUInt32LE(48000*bits/8,28);h.writeUInt16LE(bits/8,32);h.writeUInt16LE(bits,34);h.write('data',36);h.writeUInt32LE(size,40);
 const fd=openSync(path,'wx');try{writeSync(fd,h);ftruncateSync(fd,size+44);}finally{closeSync(fd);}
}
test('16 and 20 minute disk PCM preflight covers all frames with bounded batches; rejects mismatches',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'nexus-long-test-'));
 try{
 for(const [seconds,bits] of [[960,16],[1200,24]]){
  const path=join(dir,seconds+'.wav');wav(path,seconds,bits);const a=await inspectLongMasterFile(path);
  expect(a.sample_count).toBe(seconds*48000);expect(a.bits_per_sample).toBe(bits);
  const project=createProject('histoviva','Synthetic long PCM preflight'),script='First second third',map=[{source_start:0,source_end:script.length,spoken_start:0,spoken_end:script.length,kind:'copy'}];
  const master_audio=Object.fromEntries(['sha256','format','sample_rate','sample_count','channels','bits_per_sample','file_bytes','data_bytes','data_offset'].map(k=>[k,a[k as keyof typeof a]]));
  const binding={project_id:project.projectId,revision:project.revision,source_text:script,spoken_text:script,script_sha256:sha256(script),spoken_sha256:sha256(script),normalization_map:map,span_units:'utf16',master_audio,audio_text_verified:false,alignment_status:'unresolved'};
  const shot={shot_id:'shot1',image_prompt:'',motion_prompt:'',timing_status:'unresolved',asset_id:'asset1',asset_project_id:project.projectId,sha256:'a'.repeat(64),provenance_revision:0,sources:['synthetic'],rights_status:'cleared',rights_evidence:'test',review_status:'reviewed',review_evidence:'test'};
  const payload={schemaVersion:2,script,seoScript:'',thumbnailTitle:'',thumbnailBadge:'',chapters:'',histoviva_master:binding,production:{fps:24,codec:'libx264',resolution:'1080p',loopHours:0,scenes:[],narrative_scenes:[{scene_id:'s1',scene_index:0,file_name:'',text_overlay:'',duration:2,start_time:0,transition:{type:'cut',duration_sec:0},shots:[shot,{...shot,shot_id:'shot2'},{...shot,shot_id:'shot3'}]}]}};
  const content={project,payload,assets:[]},raw={format:'story-nexus-project',version:1,content,sha256:sha256(JSON.stringify(content))};
  const request={mode:'manual-long-4k-draft',project_id:project.projectId,revision:project.revision,wav_sha256:a.sha256,spoken_sha256:sha256(script),boundaries:[{shotId:'shot1',wordId:'word:0:5',edge:'start',sample:0},{shotId:'shot2',wordId:'word:6:12',edge:'start',sample:48000*seconds/3},{shotId:'shot3',wordId:'word:13:18',edge:'start',sample:48000*seconds*2/3}]};
  const plan=await prepareLongMontagePlan(raw,path,request);
  expect(plan.frames).toBe(seconds*30);expect(plan.pcm_read_buffer_bytes).toBe(LONG_PCM_READ_BYTES);expect(plan.production_ready).toBe(false);expect(plan.physical_mp4_verified).toBe(false);
  let frame=0;for(const b of plan.batches){expect(b.start_frame).toBe(frame);expect(b.end_frame-b.start_frame).toBeLessThanOrEqual(300);expect(b.pieces.length).toBeLessThanOrEqual(8);for(const p of b.pieces){expect(p.start_frame).toBe(frame);expect(p.start_sample).toBe(frame*1600);frame=p.end_frame;expect(p.end_sample).toBe(frame*1600);}expect(b.end_frame).toBe(frame);}expect(frame).toBe(plan.frames);
  await expect(prepareLongMontagePlan(raw,path,{...request,revision:999})).rejects.toThrow();
  const fd=openSync(path,'r+');try{writeSync(fd,Buffer.from([1]),0,1,44);}finally{closeSync(fd);}
  await expect(prepareLongMontagePlan(raw,path,request)).rejects.toThrow('Master binding mismatch');
 }
 }finally{rmSync(dir,{recursive:true,force:true});}
},30000);
