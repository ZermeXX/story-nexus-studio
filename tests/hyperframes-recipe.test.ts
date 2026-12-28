import {test,expect} from 'bun:test';
import {readHyperFrames,validateHyperFrames} from '../src/utils/hyperframesRecipe';
import {narrativeScenes} from '../src/utils/narrativeSceneProjection';
import {validateManifestV8} from '../src/components/MontageCombineView';
const recipe={version:'0.10.75',frames:60,highlights:[[.1,.2,.3,.4,5,28]]};
test('HyperFrames recipe checks frame count, local raster and bounds',()=>{
 expect(validateHyperFrames(recipe,'scan.jpg',2,30)).toEqual(recipe);
 for(const [name,dur,fps] of [['clip.mp4',2,30],['../scan.jpg',2,30],['scan.jpg',3,30],['scan.jpg',2,24]] as const)expect(()=>validateHyperFrames(recipe,name,dur,fps)).toThrow();
 expect(()=>readHyperFrames({...recipe,highlights:[[.9,0,.5,.5,0,20]]})).toThrow();
});
test('scene persistence preserves recipe without changing voice or timing',()=>{
 const scene={scene_id:'S1',scene_index:1,file_name:'scan.jpg',text_overlay:'',duration:2,start_time:0,voiceover_file:'voice.wav',transition:{type:'cut',duration_sec:0},hyperframes:recipe};
 expect(narrativeScenes([scene])[0]).toMatchObject(scene);
});
test('V8 compact dispatch rejects incompatible HyperFrames recipe',()=>{
 const scene={scene_id:'S1',duration_sec:2,assets:{video_file:'scan.jpg',voiceover_file:'voice.wav'},hyperframes:recipe};
 const m={manifest_version:'8.1',project_name:'Fixture',timeline:[scene],export_settings:{resolution:'4k',video_codec:'libx264',aspect_ratio:'16:9',fps:30,crf:18,preset:'veryfast',bitrate_mbps:35,audio_bitrate_kbps:320,preview_duration_sec:0}};
 expect(validateManifestV8(m).filter(x=>x.severity==='error')).toEqual([]);
 expect(validateManifestV8({...m,timeline:[{...scene,hyperframes:{...recipe,frames:59}}]}).some(x=>x.severity==='error')).toBe(true);
});

import {applyVisualDna,readMotion} from '../src/utils/nexusMotion';
import {narrativeAssetIssues} from '../src/utils/narrativeRenderIntegrity';
import {motionAssetFromLibrary} from '../src/components/art/motionAsset';
import {createAssetMetadata} from '../src/components/art/assetMetadata';

const motionRecipe={version:'0.10.75',frames:60,highlights:[],motion:{version:1,layers:[
 {file_name:'scan.jpg',sha256:'a'.repeat(64),keyframes:[[0,0,0,1.08,1],[59,.04,0,1.12,1]]},
 {file_name:'front.png',sha256:'b'.repeat(64),keyframes:[[0,0,0,1,1],[59,-.1,0,1,1]]}
]}};
test('Motion extends legacy recipe, persists independently and checks every input reference',()=>{
 expect(validateHyperFrames(motionRecipe,'scan.jpg',2,30)).toEqual(motionRecipe);
 expect(()=>validateHyperFrames(motionRecipe,'different.jpg',2,30)).toThrow();
 expect(()=>readHyperFrames({...motionRecipe,highlights:recipe.highlights})).toThrow();
 for(const mutation of ['path','hash','end','coverage','unknown','duplicate']){
  const m=structuredClone(motionRecipe.motion);
  const [bg,fg]=m.layers;
  if(mutation==='path')fg.file_name='../front.png';
  if(mutation==='hash')fg.sha256='bad';
  if(mutation==='end')fg.keyframes[1][0]=58;
  if(mutation==='coverage')bg.keyframes[0][1]=.2;
  if(mutation==='unknown')Object.assign(fg,{html:'<script>'});
  if(mutation==='duplicate')fg.file_name=bg.file_name;
  expect(()=>readMotion(m,60)).toThrow();
 }
 const scene={scene_id:'motion',scene_index:1,file_name:'scan.jpg',text_overlay:'',duration:2,start_time:0,voiceover_file:'voice.wav',transition:{type:'cut',duration_sec:0},hyperframes:motionRecipe};
 expect(narrativeScenes([scene])[0]).toMatchObject(scene);
 const m={timeline:[scene]};
 expect(narrativeAssetIssues(m,new Set(['scan.jpg','voice.wav','front.png']))).toEqual([]);
 expect(narrativeAssetIssues(m,new Set(['scan.jpg','voice.wav'])).some(e=>e.includes('Motion layer'))).toBe(true);
});
test('visual DNA preserves 124 synthetic scene boundaries, voices, transitions and opted-in recipe',()=>{
 const scenes=Array.from({length:124},(_,i)=>({scene_id:`S${i}`,duration:2.123+i*.01,start_time:i*2.2,voiceover_file:`V${i}.wav`,voice_start:0,voice_end:2,transition:{type:'cut',duration_sec:0},camera_movement:'static',visual_style:'original',...(i===1?{hyperframes:motionRecipe}:{})}));
 const result=applyVisualDna(scenes,['pan_right'],'new style');
 expect(result[1]).toBe(scenes[1]);
 for(const [i,s] of result.entries()){
  expect({...s,camera_movement:scenes[i].camera_movement,visual_style:scenes[i].visual_style}).toEqual(scenes[i]);
 }
 expect(result[0].camera_movement).toBe('pan_right');
});
test('Art Motion handoff requires recorded provenance and actual digest',async()=>{
 const file=new File([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAKAAAABaCAIAAACwpMoFAAAA6ElEQVR4nO3RAQkAIBDAwNf+nTWFCOMuwWBr5gxd+3cAbxkcZ3CcwXEGxxkcZ3CcwXEGxxkcZ3CcwXEGxxkcZ3CcwXEGxxkcZ3CcwXEGxxkcZ3CcwXEGxxkcZ3CcwXEGxxkcZ3CcwXEGxxkcZ3CcwXEGxxkcZ3CcwXEGxxkcZ3CcwXEGxxkcZ3CcwXEGxxkcZ3CcwXEGxxkcZ3CcwXEGxxkcZ3CcwXEGxxkcZ3CcwXEGxxkcZ3CcwXEGxxkcZ3CcwXEGxxkcZ3CcwXEGxxkcZ3CcwXEGxxkcZ3CcwXEGxxkcZ3CcwXEGx12XgwGzABAepQAAAABJRU5ErkJggg=='),c=>c.charCodeAt(0))],'asset.png',{type:'image/png'});
 const metadata=await createAssetMetadata(file);
 const asset={id:'x',file,category:'image' as const,width:160,height:90,metadata};
 await expect(motionAssetFromLibrary(asset)).rejects.toThrow();
 const approved={...asset,metadata:{...metadata,provenance:{sourceType:'illustration' as const,sourceUrl:'',author:'fixture',license:'self-created',comment:'fixture',reconstruction:false}}};
 expect(await motionAssetFromLibrary(approved)).toEqual({file_name:'asset.png',sha256:metadata.sha256});
 await expect(motionAssetFromLibrary({...approved,file:new File(['changed'],'asset.png',{type:'image/png'})})).rejects.toThrow();
});
