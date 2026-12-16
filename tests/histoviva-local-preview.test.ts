import {test,expect} from 'bun:test';
import {buildHistovivaMasterBinding} from '../src/utils/histovivaMasterBinding';
import {createProject} from '../src/design-system/projectRegistry';
import {prepareLocalPreview,sha256,assertRendererBytes} from '../deployment/histoviva-local-preview-core';
async function fixture(){
 const project=createProject('histoviva','Diagnostic');
 const samples=32000,wav=new Uint8Array(44+samples*2),v=new DataView(wav.buffer);
 for(const [o,t] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']] as const)wav.set(new TextEncoder().encode(t),o);
 v.setUint32(4,wav.length-8,true);v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);v.setUint32(40,samples*2,true);
 const image=Uint8Array.from([137,80,78,71,13,10,26,10,0]),source='Rome',map=[{source_start:0,source_end:4,spoken_start:0,spoken_end:4,kind:'copy'}];
 const binding=await buildHistovivaMasterBinding(project.projectId,project.revision,source,source,map,new Blob([wav]));
 const shot={shot_id:'shot1',image_prompt:'',motion_prompt:'',timing_status:'unresolved',asset_id:'asset1',asset_project_id:project.projectId,sha256:sha256(image),provenance_revision:0,sources:['fixture'],rights_status:'cleared',rights_evidence:'fixture',review_status:'reviewed',review_evidence:'fixture'};
 const payload={schemaVersion:2,script:source,seoScript:'',thumbnailTitle:'',thumbnailBadge:'',chapters:'',histoviva_master:binding,production:{fps:24,codec:'libx264',resolution:'1080p',loopHours:0,scenes:[],narrative_scenes:[{scene_id:'s1',scene_index:0,file_name:'',text_overlay:'',duration:2,start_time:0,transition:{type:'cut',duration_sec:0},shots:[shot]}]}};
 const content={project,payload,assets:[]};
 const backup=()=>({format:'story-nexus-project',version:1,content,sha256:sha256(JSON.stringify(content))});
 return {backup,content,shot,image,wav,binding};
}
test('diagnostic plan uses actual binding; never claims production or alignment',async()=>{
 const f=await fixture(),p=await prepareLocalPreview(f.backup(),f.wav,'shot1',f.image);
 expect(p.evidence.frames).toBe(60);expect(p.evidence.production_ready).toBe(false);expect(p.evidence.audio_text_verified).toBe(false);expect(p.evidence.alignment_status).toBe('unresolved');expect(p.manifest.master_audio.file_name).toBe('master.wav');
 expect(JSON.stringify(p.manifest)).not.toContain('gdrive');
});
test('rejects corrupted WAV, foreign still, stale revision, altered backup and unreviewed shot',async()=>{
 const f=await fixture();const altered=f.wav.slice();altered[44]=1;
 await expect(prepareLocalPreview(f.backup(),altered,'shot1',f.image)).rejects.toThrow();
 await expect(prepareLocalPreview(f.backup(),f.wav,'shot1',Uint8Array.from([...f.image,1]))).rejects.toThrow();
 await expect(prepareLocalPreview({...f.backup(),sha256:'0'.repeat(64)},f.wav,'shot1',f.image)).rejects.toThrow();
 f.content.project.revision++;await expect(prepareLocalPreview(f.backup(),f.wav,'shot1',f.image)).rejects.toThrow();f.content.project.revision--;
 f.shot.review_status='pending';await expect(prepareLocalPreview(f.backup(),f.wav,'shot1',f.image)).rejects.toThrow();
});
test('rejects unknown renderer bytes',()=>expect(()=>assertRendererBytes(new Uint8Array([1]))).toThrow());
