import {test,expect} from 'bun:test';
import {readEvidence} from '../src/utils/nexusEvidence';
import {readHyperFrames,validateHyperFrames} from '../src/utils/hyperframesRecipe';
import {narrativeScenes} from '../src/utils/narrativeSceneProjection';
import {narrativeAssetIssues} from '../src/utils/narrativeRenderIntegrity';
import {applyVisualDna} from '../src/utils/nexusMotion';
import {evidenceAssetFromLibrary,motionAssetFromLibrary} from '../src/components/art/motionAsset';
import {createAssetMetadata} from '../src/components/art/assetMetadata';
const evidence={version:1,source:{file_name:'scan.png',sha256:'a'.repeat(64)},items:[{region:[.1,.2,.2,.3],start:3,end:13,caption:'Red marker'},{region:[.7,.6,.2,.3],start:17,end:27,caption:'Green marker'}]};
const recipe={version:'0.10.75',frames:30,highlights:[],evidence};
test('Evidence validates and preserves exact scene timing and audio',()=>{
 expect(validateHyperFrames(recipe,'scan.png',1,30)).toEqual(recipe);
 expect(()=>validateHyperFrames(recipe,'other.png',1,30)).toThrow();
 expect(()=>validateHyperFrames(recipe,'scan.png',2,30)).toThrow();
 expect(()=>readHyperFrames({...recipe,highlights:[[0,0,.5,.5,0,10]]})).toThrow();
 expect(()=>readHyperFrames({...recipe,motion:{}})).toThrow();
 const scene={scene_id:'S1',scene_index:1,file_name:'scan.png',text_overlay:'',duration:1,start_time:7,voiceover_file:'voice.wav',voice_start:3,voice_end:4,transition:{type:'cut',duration_sec:0},hyperframes:recipe};
 expect(narrativeScenes([scene])[0]).toMatchObject(scene);
 expect(applyVisualDna([scene],['pan_right'],'other')[0]).toBe(scene);
 expect(narrativeAssetIssues({timeline:[scene]},new Set(['scan.png','voice.wav']))).toEqual([]);
 expect(narrativeAssetIssues({timeline:[{...scene,file_name:'other.png'}]},new Set(['other.png','voice.wav'])).some(e=>e.includes('Evidence'))).toBe(true);
});
test('Evidence rejects invalid intervals, bounds, references and markup fields',()=>{
 for(const mutate of [(e:any)=>e.items[1].start=10,(e:any)=>e.items[0].end=4,(e:any)=>e.items[1].end=31,(e:any)=>e.items[0].region=[.9,0,.2,.2],(e:any)=>e.items[0].caption='bad\nline',(e:any)=>e.source.file_name='../scan.png',(e:any)=>e.source.sha256='bad',(e:any)=>e.items[0].html='script']){
  const e=structuredClone(evidence);mutate(e);expect(()=>readEvidence(e,30)).toThrow();
 }
});
test('Evidence accepts verified portrait archival source but legacy Motion still requires 16:9',async()=>{
 const file=new File([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAB4AAAAoCAIAAABmcd1FAAAAGklEQVR4nO3BgQAAAADDoPlTn+AGVQEAAMA3DjgAAca5+xgAAAAASUVORK5CYII='),c=>c.charCodeAt(0))],'portrait.png',{type:'image/png'});
 const metadata=await createAssetMetadata(file);
 const asset={id:'p',file,category:'image' as const,width:30,height:40,metadata};
 await expect(evidenceAssetFromLibrary(asset)).rejects.toThrow();
 const approved={...asset,metadata:{...metadata,provenance:{sourceType:'illustration' as const,sourceUrl:'',author:'fixture',license:'self-created',comment:'fixture',reconstruction:false}}};
 expect(await evidenceAssetFromLibrary(approved)).toEqual({file_name:'portrait.png',sha256:metadata.sha256});
 await expect(motionAssetFromLibrary(approved)).rejects.toThrow();
 await expect(evidenceAssetFromLibrary({...approved,file:new File(['modified'],'portrait.png',{type:'image/png'})})).rejects.toThrow();
});
