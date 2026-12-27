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
