import {createHash} from 'node:crypto';
import {projectPayload} from '../src/utils/projectPayload';
import {validateProject} from '../src/design-system/projectRegistry';
import {checkHistovivaMasterBinding} from '../src/utils/histovivaMasterBinding';

export const RENDERER_COMMIT='cdde33c74eb58f8ed78b43005bca23a2036c6724';
export const RENDERER_BLOB='eefa65ff725d53c66163ed80338f8ed0be2906d4';
export const sha256=(bytes:Uint8Array|string)=>createHash('sha256').update(bytes).digest('hex');
const obj=(x:unknown):Record<string,unknown>=>{
 if(!x||typeof x!=='object'||Array.isArray(x))throw Error('Invalid project backup');
 return x as Record<string,unknown>;
};
export function assertRendererBytes(bytes:Uint8Array){
 const h=createHash('sha1').update('blob '+bytes.byteLength+'\0').update(bytes).digest('hex');
 if(h!==RENDERER_BLOB)throw Error('Renderer blob mismatch');
}
/** Local diagnostic only: one still and first ten seconds of WAV.
 * Not a canonical shot timing, legacy dispatch, alignment or release approval.
 */
export async function prepareLocalPreview(raw:unknown,wav:Uint8Array,shotId:string,image:Uint8Array){
 const backup=obj(raw),content=obj(backup.content);
 if(backup.format!=='story-nexus-project'||backup.version!==1||backup.sha256!==sha256(JSON.stringify(content)))throw Error('Backup integrity mismatch');
 const project=content.project;
 if(!validateProject(project)||project.workspaceId!=='histoviva'||project.archived)throw Error('Invalid Histoviva project');
 const payload=projectPayload(content.payload,'histoviva'),binding=payload.histoviva_master;
 if(payload.schemaVersion!==2||!binding)throw Error('V2 master required');
 if(await checkHistovivaMasterBinding(binding,project.projectId,project.revision,payload.script,binding.spoken_text,binding.normalization_map,new Blob([Uint8Array.from(wav)]))!=='current')throw Error('Master binding stale');
 const shot=payload.production?.narrative_scenes?.flatMap(s=>s.shots??[]).find(s=>s.shot_id===shotId);
 if(!shot||shot.asset_project_id!==project.projectId||!shot.asset_id||shot.sha256!==sha256(image)||shot.rights_status!=='cleared'||shot.review_status!=='reviewed')throw Error('Selected still not bound or reviewed');
 if(image.byteLength<8||image.byteLength>32*1024*1024||![137,80,78,71,13,10,26,10].every((v,i)=>image[i]===v))throw Error('PNG required');
 const fps=30,frames=Math.min(300,Math.floor(binding.master_audio.sample_count*fps/binding.master_audio.sample_rate));
 if(frames<30)throw Error('At least one second of PCM required');
 const manifest={project_name:'diagnostic_unsynchronized',timeline:[{file_name:'still.png',ambient_audio:{file_name:'master.wav',volume:1},duration_sec:frames/fps,video_duration_mode:'freeze',camera_movement:'static',source_audio_enabled:false,adaptive_audio:false,audio_ducking:false,transition:'cut',brand_identity_visible:false}],master_audio:{file_name:'master.wav'},export_settings:{fps,resolution:'720p',preset:'ultrafast',crf:24,brand_identity:{enabled:false},lower_third_config:{enabled:false}}};
 const evidence={mode:'diagnostic-unsynchronized' as const,project_id:project.projectId,revision:project.revision,shot_id:shotId,image_sha256:shot.sha256,wav_sha256:binding.master_audio.sha256,backup_sha256:backup.sha256,renderer_commit:RENDERER_COMMIT,frames,fps,audio_text_verified:false as const,alignment_status:'unresolved' as const,production_ready:false as const};
 return {manifest,evidence};
}
