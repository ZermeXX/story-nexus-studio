import {readHyperFrames} from './hyperframesRecipe';
import { preserveSrt } from './subtitleIntegrity';
type Obj=Record<string,unknown>;
const obj=(v:unknown):Obj=>v&&typeof v==='object'&&!Array.isArray(v)?v as Obj:{};
export function validNarrativeStart(value:unknown):boolean {
 if(typeof value==='number')return Number.isFinite(value)&&value>=0&&value<=864000;
 if(typeof value!=='string')return false;
 const t=value.trim();
 if(/^\d+(?:\.\d+)?$/.test(t))return Number(t)<=864000;
 const parts=t.split(':');
 if(parts.length!==2&&parts.length!==3)return false;
 if(!/^\d+$/.test(parts[0])||!parts.slice(1,-1).every(p=>/^[0-5]?\d$/.test(p))||!/^[0-5]?\d(?:\.\d+)?$/.test(parts[parts.length-1]))return false;
 return parts.reduce((n,p)=>n*60+Number(p),0)<=864000;
}
export function validateScenarioInput(raw:Obj):void {
 const nested=obj(raw.timeline);
 const list=[raw.timeline,raw.scenes,raw.timeline_slots,raw.slots,raw.items,nested.scenes,nested.timeline_slots,nested.slots].find(Array.isArray) as unknown[]|undefined;
 if(!list)return;
 if(list.length>2000)throw new Error('Scenario exceeds 2000 scenes');
 const ids=new Set<string>();
 list.forEach((value,i)=>{
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid scene '+(i+1));
  const s=obj(value);
  const id=String(s.scene_id||s.slot_id||s.id||'scene_'+String(i+1).padStart(2,'0')).trim();
  if(!id||ids.has(id))throw new Error('Duplicate or blank scene ID');
  ids.add(id);
  const start=s.start_time??s.start_sec??s.timecode;
  if(start!==undefined&&!validNarrativeStart(start))throw new Error('Invalid scene start');
  const duration=s.duration_sec??s.duration??s.slot_duration_sec;
  if(duration!==undefined&&((typeof duration!=='number'&&typeof duration!=='string')||String(duration).trim()===''||!Number.isFinite(Number(duration))||Number(duration)<=0||Number(duration)>86400))throw new Error('Invalid scene duration');
 });
}
export function actualVisualName(scene:Obj):string {
 const assets=obj(scene.assets);
 return [scene.file_name,scene.video_file,assets.video_file].find(v=>typeof v==='string'&&v.trim())?.toString().trim()??'';
}
export function safeMediaName(value:string):boolean {
 return value.length>0&&value.length<=255&&value!=='.'&&value!=='..'&&!/[\/\\:\x00-\x1f\x7f]/.test(value);
}
/** Reference-only preflight; actual existence requires a scoped inventory/runner. */
export function narrativeAssetIssues(manifest:unknown,inventory?:ReadonlySet<string>):string[] {
 const m=obj(manifest),scenes=Array.isArray(m.timeline)?m.timeline:Array.isArray(m.scenes)?m.scenes:[];
 const errors:string[]=[];
 for(const [i,value] of scenes.entries()){
  const s=obj(value),a=obj(s.assets),name=actualVisualName(s)||String(a.image_reference||s.image_reference||'').trim();
  if(!safeMediaName(name))errors.push('Scene '+(i+1)+': missing or unsafe visual reference');
  else if(inventory&&!inventory.has(name))errors.push('Scene '+(i+1)+': asset absent from inventory');
  if(s.hyperframes!==undefined){try{const r=readHyperFrames(s.hyperframes);if(r.infographic&&r.infographic.source.file_name!==name)errors.push('Scene '+(i+1)+': Infographic source must match scene source');if(r.map&&r.map.source.file_name!==name)errors.push('Scene '+(i+1)+': Map source must match scene source');if(r.evidence&&r.evidence.source.file_name!==name)errors.push('Scene '+(i+1)+': Evidence source must match scene source');if(r.motion){if(r.motion.layers[0].file_name!==name)errors.push('Scene '+(i+1)+': Motion background must match scene source');for(const layer of r.motion.layers)if(inventory&&!inventory.has(layer.file_name))errors.push('Scene '+(i+1)+': Motion layer absent from inventory');}}catch{errors.push('Scene '+(i+1)+': invalid HyperFrames recipe');}}
  for(const key of ['voiceover_file','audio_file','image_reference','video_file']){
   const ref=a[key]??s[key];if(typeof ref==='string'&&ref.trim()&&(!safeMediaName(ref.trim())||(inventory&&!inventory.has(ref.trim()))))errors.push('Scene '+(i+1)+': invalid '+key);
  }
 }
 return errors;
}
const secretKeys=/^(?:bot_token|telegram_bot_token|github_token|gh_token|drive_token|access_token|refresh_token|api_key|authorization|password|secret|client_secret)$/i;
export function redactManifestCredentials(value:unknown):unknown {
 if(Array.isArray(value))return value.map(redactManifestCredentials);
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([k])=>!secretKeys.test(k)).map(([k,v])=>[k,redactManifestCredentials(v)]));
 return value;
}
export function validateManifestSubtitles(manifest:unknown):void {
 const sub=obj(obj(manifest).subtitles_burn_in);
 if(typeof sub.srt_content==='string'&&sub.srt_content.trim())preserveSrt(sub.srt_content);
}
export function createRenderRequest(){
 const controller=new AbortController();
 return {requestId:crypto.randomUUID(),signal:controller.signal,cancel:()=>controller.abort()};
}
