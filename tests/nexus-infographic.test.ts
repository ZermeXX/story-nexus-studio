import {test,expect} from 'bun:test';
import {readInfographic} from '../src/utils/nexusInfographic';
import {readHyperFrames,validateHyperFrames} from '../src/utils/hyperframesRecipe';
import {narrativeScenes} from '../src/utils/narrativeSceneProjection';
import {narrativeAssetIssues} from '../src/utils/narrativeRenderIntegrity';
import {applyVisualDna} from '../src/utils/nexusMotion';
import {validateManifestV8} from '../src/components/MontageCombineView';
const header={version:1,source:{file_name:'background.png',sha256:'a'.repeat(64)},title:'Synthetic example',citation:'Synthetic data only'};
const base=[{label:'Example A',frame:3,status:'documented'},{label:'Example B',frame:17,status:'hypothesis'}];
const timeline={...header,kind:'timeline',items:[{...base[0],date:'100 BCE'},{...base[1],date:'50 BCE'}]};
const bars={...header,kind:'bars',unit:'items',items:[{...base[0],value:100,end:20},{...base[1],value:50,end:28}]};
const metrics={...header,kind:'metrics',unit:'items',items:[{...base[0],value:1234.125},{...base[1],value:50}]};
test('Infographic modes persist, dispatch V8 and preserve scene, audio and DNA timing',()=>{
 for(const infographic of [timeline,bars,metrics]){
  const recipe={version:'0.10.75',frames:30,highlights:[],infographic};
  expect(validateHyperFrames(recipe,'background.png',1,30)).toEqual(recipe);
  expect(()=>validateHyperFrames(recipe,'other.png',1,30)).toThrow();
  expect(()=>validateHyperFrames(recipe,'background.png',2,30)).toThrow();
  expect(()=>readHyperFrames({...recipe,highlights:[[0,0,.5,.5,0,10]]})).toThrow();
  expect(()=>readHyperFrames({...recipe,map:{}})).toThrow();
  const scene={scene_id:'S1',scene_index:1,file_name:'background.png',text_overlay:'',duration:1,start_time:7,voiceover_file:'voice.wav',voice_start:3,voice_end:4,transition:{type:'cut',duration_sec:0},hyperframes:recipe};
  expect(narrativeScenes([scene])[0]).toMatchObject(scene);
  expect(applyVisualDna([scene],['pan_right'],'other')[0]).toBe(scene);
  expect(narrativeAssetIssues({timeline:[scene]},new Set(['background.png','voice.wav']))).toEqual([]);
  expect(narrativeAssetIssues({timeline:[{...scene,file_name:'other.png'}]},new Set(['other.png','voice.wav'])).some(e=>e.includes('Infographic'))).toBe(true);
  const m={manifest_version:'8.1',project_name:'Fixture',timeline:[{scene_id:'S1',duration_sec:1,assets:{video_file:'background.png',voiceover_file:'voice.wav'},hyperframes:recipe}],export_settings:{resolution:'4k',video_codec:'libx264',aspect_ratio:'16:9',fps:30,crf:18,preset:'veryfast',bitrate_mbps:35,audio_bitrate_kbps:320,preview_duration_sec:0}};
  expect(validateManifestV8(m).filter(x=>x.severity==='error')).toEqual([]);
 }
});
test('Infographic rejects invalid data, timing, status and sources',()=>{
 for(const mutate of [(e:any)=>e.items[0].value=-1,(e:any)=>e.items[0].value=1e13,(e:any)=>e.items[0].value=1.0001,(e:any)=>e.items[0].value=true,(e:any)=>e.items.forEach((i:any)=>i.value=0),(e:any)=>e.items[0].end=4,(e:any)=>e.items[0].status='unknown',(e:any)=>e.items[0].label='a\nb',(e:any)=>e.source.file_name='../background.png',(e:any)=>e.source.sha256='bad',(e:any)=>e.items[0].html='evil',(e:any)=>e.items=[],(e:any)=>delete e.citation,(e:any)=>e.unit='']){
  const e=structuredClone(bars);mutate(e);expect(()=>readInfographic(e,30)).toThrow();
 }
 const e=structuredClone(timeline);e.items[1].frame=3;expect(()=>readInfographic(e,30)).toThrow();
 expect(readInfographic({...metrics,items:[{...metrics.items[0],value:0}]},30).items).toHaveLength(1);
});
