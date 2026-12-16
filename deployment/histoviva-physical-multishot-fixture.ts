import {readFileSync,writeFileSync} from 'node:fs';
import {buildHistovivaMasterBinding} from '../src/utils/histovivaMasterBinding';
import {createProject} from '../src/design-system/projectRegistry';
import {sha256} from './histoviva-local-preview-core';
const root=process.argv[2];
if(!root)throw Error('Fixture directory required');
const wav=readFileSync(root+'/master.wav'),image=readFileSync(root+'/still-0.png');
const project=createProject('histoviva','Synthetic diagnostic');
const script='First second third';
const map=[{source_start:0,source_end:script.length,spoken_start:0,spoken_end:script.length,kind:'copy'}];
const binding=await buildHistovivaMasterBinding(project.projectId,project.revision,script,script,map,new Blob([Uint8Array.from(wav)]));
const shot={shot_id:'shot1',image_prompt:'',motion_prompt:'',timing_status:'unresolved',asset_id:'asset1',asset_project_id:project.projectId,sha256:sha256(image),provenance_revision:0,sources:['synthetic fixture'],rights_status:'cleared',rights_evidence:'Generated color test pattern',review_status:'reviewed',review_evidence:'Synthetic test only'};
const payload={schemaVersion:2,script,seoScript:'',thumbnailTitle:'',thumbnailBadge:'',chapters:'',histoviva_master:binding,production:{fps:24,codec:'libx264',resolution:'1080p',loopHours:0,scenes:[],narrative_scenes:[{scene_id:'s1',scene_index:0,file_name:'',text_overlay:'',duration:2,start_time:0,transition:{type:'cut',duration_sec:0},shots:[shot,{...shot,shot_id:'shot2',asset_id:'asset2',sha256:sha256(readFileSync(root+'/still-1.png'))},{...shot,shot_id:'shot3',asset_id:'asset3',sha256:sha256(readFileSync(root+'/still-2.png'))}]}]}};
const content={project,payload,assets:[]};
writeFileSync(root+'/project.json',JSON.stringify({format:'story-nexus-project',version:1,content,sha256:sha256(JSON.stringify(content))}));

writeFileSync(root+'/boundaries.json',JSON.stringify({mode:'synthetic-diagnostic',project_id:project.projectId,revision:project.revision,wav_sha256:binding.master_audio.sha256,spoken_sha256:binding.spoken_sha256,boundaries:[{shotId:'shot1',wordId:'word:0:5',edge:'start',sample:0},{shotId:'shot2',wordId:'word:6:12',edge:'start',sample:48000},{shotId:'shot3',wordId:'word:13:18',edge:'start',sample:96000}]}));
