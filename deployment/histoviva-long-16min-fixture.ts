import {readFileSync,writeFileSync} from 'node:fs';
import {createAssetMetadata} from '../src/components/art/assetMetadata';
import {projectHistovivaMasterBinding} from '../src/utils/histovivaMasterBinding';
import {inspectLongMasterFile} from './histoviva-long-plan';
import {inspectHistovivaNarration} from '../src/utils/histovivaVoiceInput';
import {createProject} from '../src/design-system/projectRegistry';
import {sha256} from './histoviva-local-preview-core';
const root=process.argv[2];
if(!root)throw Error('Fixture directory required');
const image=readFileSync(root+'/still-0.png');
const project=createProject('histoviva','Synthetic 16-minute disk UHD test');
const script='First second third';
const map=[{source_start:0,source_end:script.length,spoken_start:0,spoken_end:script.length,kind:'copy'}];
const wav=await inspectLongMasterFile(root+'/master.wav');
if(wav.sample_count!==960*48000||wav.bits_per_sample!==24||wav.channels!==1||wav.sample_rate!==48000)throw Error('Expected real 16-minute PCM24');
const n=await inspectHistovivaNarration(script,script,map);
const master_audio=Object.fromEntries(['sha256','format','sample_rate','sample_count','channels','bits_per_sample','file_bytes','data_bytes','data_offset'].map(k=>[k,wav[k as keyof typeof wav]]));
const binding=projectHistovivaMasterBinding({project_id:project.projectId,revision:project.revision,source_text:script,spoken_text:script,script_sha256:n.script_sha256,spoken_sha256:n.spoken_sha256,normalization_map:n.normalization_map,span_units:'utf16',master_audio,audio_text_verified:false,alignment_status:'unresolved'});
const shot={shot_id:'shot1',image_prompt:'',motion_prompt:'',timing_status:'unresolved',asset_id:'asset1',asset_project_id:project.projectId,sha256:sha256(image),provenance_revision:0,sources:['synthetic fixture'],rights_status:'cleared',rights_evidence:'Generated color test pattern',review_status:'reviewed',review_evidence:'Synthetic test only'};
const payload={schemaVersion:2,script,seoScript:'',thumbnailTitle:'',thumbnailBadge:'',chapters:'',histoviva_master:binding,production:{fps:24,codec:'libx264',resolution:'1080p',loopHours:0,scenes:[],narrative_scenes:[{scene_id:'s1',scene_index:0,file_name:'',text_overlay:'',duration:2,start_time:0,transition:{type:'cut',duration_sec:0},shots:[shot,{...shot,shot_id:'shot2',asset_id:'asset2',sha256:sha256(readFileSync(root+'/still-1.png'))},{...shot,shot_id:'shot3',asset_id:'asset3',sha256:sha256(readFileSync(root+'/still-2.png'))}]}]}};
const content={project,payload,assets:[]};
writeFileSync(root+'/project.json',JSON.stringify({format:'story-nexus-project',version:1,content,sha256:sha256(JSON.stringify(content))}));

writeFileSync(root+'/boundaries.json',JSON.stringify({mode:'manual-long-4k-draft',project_id:project.projectId,revision:project.revision,wav_sha256:binding.master_audio.sha256,spoken_sha256:binding.spoken_sha256,boundaries:[{shotId:'shot1',wordId:'word:0:5',edge:'start',sample:0},{shotId:'shot2',wordId:'word:6:12',edge:'start',sample:319*48000},{shotId:'shot3',wordId:'word:13:18',edge:'start',sample:641*48000}]}));

const assets=[];
for(let i=0;i<3;i++){
 const bytes=readFileSync(root+'/still-'+i+'.png'),file=new File([Uint8Array.from(bytes)],'still-'+i+'.png',{type:'image/png'});
 const metadata=await createAssetMetadata(file);
 assets.push({id:'asset'+(i+1),name:file.name,mime:file.type,lastModified:file.lastModified,size:bytes.length,sha256:sha256(bytes),base64:bytes.toString('base64'),category:'image',metadata});
}
const art={project,usedIds:assets.map(a=>a.id),assets};
writeFileSync(root+'/art.json',JSON.stringify({format:'nexus-art-catalog',version:1,content:art,sha256:sha256(JSON.stringify(art))}));
