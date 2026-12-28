import {test,expect} from 'bun:test';
import {readMap} from '../src/utils/nexusMap';
import {readHyperFrames,validateHyperFrames} from '../src/utils/hyperframesRecipe';
import {narrativeScenes} from '../src/utils/narrativeSceneProjection';
import {narrativeAssetIssues} from '../src/utils/narrativeRenderIntegrity';
import {applyVisualDna} from '../src/utils/nexusMotion';
import {validateManifestV8} from '../src/components/MontageCombineView';
const map={version:1,source:{file_name:'map.png',sha256:'a'.repeat(64)},routes:[{points:[[.1,.4],[.9,.4]],start:3,end:20,status:'documented'},{points:[[.6,.6],[.6,.85]],start:14,end:25,status:'hypothesis'}],markers:[{point:[.18,.75],frame:7,label:'Start',status:'documented'},{point:[.84,.75],frame:24,label:'Possible destination',status:'hypothesis'}]};
const recipe={version:'0.10.75',frames:30,highlights:[],map};
test('Map persists, dispatches V8 and preserves scene, audio and DNA timing',()=>{
 expect(validateHyperFrames(recipe,'map.png',1,30)).toEqual(recipe);
 expect(()=>validateHyperFrames(recipe,'other.png',1,30)).toThrow();
 expect(()=>validateHyperFrames(recipe,'map.png',2,30)).toThrow();
 expect(()=>readHyperFrames({...recipe,highlights:[[0,0,.5,.5,0,10]]})).toThrow();
 expect(()=>readHyperFrames({...recipe,evidence:{}})).toThrow();
 const scene={scene_id:'S1',scene_index:1,file_name:'map.png',text_overlay:'',duration:1,start_time:7,voiceover_file:'voice.wav',voice_start:3,voice_end:4,transition:{type:'cut',duration_sec:0},hyperframes:recipe};
 expect(narrativeScenes([scene])[0]).toMatchObject(scene);
 expect(applyVisualDna([scene],['pan_right'],'other')[0]).toBe(scene);
 expect(narrativeAssetIssues({timeline:[scene]},new Set(['map.png','voice.wav']))).toEqual([]);
 expect(narrativeAssetIssues({timeline:[{...scene,file_name:'other.png'}]},new Set(['other.png','voice.wav'])).some(e=>e.includes('Map'))).toBe(true);
 const m={manifest_version:'8.1',project_name:'Fixture',timeline:[{scene_id:'S1',duration_sec:1,assets:{video_file:'map.png',voiceover_file:'voice.wav'},hyperframes:recipe}],export_settings:{resolution:'4k',video_codec:'libx264',aspect_ratio:'16:9',fps:30,crf:18,preset:'veryfast',bitrate_mbps:35,audio_bitrate_kbps:320,preview_duration_sec:0}};
 expect(validateManifestV8(m).filter(x=>x.severity==='error')).toEqual([]);
});
test('Map rejects invalid fields, points, frame order, status, and unsafe source',()=>{
 for(const mutate of [(e:any)=>e.routes[0].points[0]=[-.1,.4],(e:any)=>e.routes[0].points[1]=e.routes[0].points[0],(e:any)=>e.routes[0].end=31,(e:any)=>e.routes[0].end=4,(e:any)=>e.markers[0].frame=true,(e:any)=>e.markers[0].label='a\\nb',(e:any)=>e.routes[0].status='unknown',(e:any)=>e.source.file_name='../map.png',(e:any)=>e.source.sha256='bad',(e:any)=>e.markers[0].html='script',(e:any)=>{e.routes=[];e.markers=[]},(e:any)=>e.markers=Array(13).fill(e.markers[0])]){
  const e=structuredClone(map);mutate(e);expect(()=>readMap(e,30)).toThrow();
 }
 expect(readMap({...map,routes:[]},30).markers).toEqual(map.markers);
 expect(readMap({...map,markers:[]},30).routes).toEqual(map.routes);
});
