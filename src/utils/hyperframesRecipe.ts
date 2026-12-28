import {readInfographic,type NexusInfographic} from './nexusInfographic';
import {readMap,type NexusMap} from './nexusMap';
import {readEvidence,type NexusEvidence} from './nexusEvidence';
import {readMotion,type NexusMotion} from './nexusMotion';
export const HYPERFRAMES_VERSION = '0.10.75' as const;
export type Highlight = [number,number,number,number,number,number];
export type HyperFramesRecipe = {version:typeof HYPERFRAMES_VERSION;frames:number;highlights:Highlight[];motion?:NexusMotion;evidence?:NexusEvidence;map?:NexusMap;infographic?:NexusInfographic};
export function readHyperFrames(value:unknown):HyperFramesRecipe {
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid HyperFrames recipe');
 const a=value as Record<string,unknown>;
 if(!['frames,highlights,version','frames,highlights,motion,version','evidence,frames,highlights,version','frames,highlights,map,version','frames,highlights,infographic,version'].includes(Object.keys(a).sort().join(','))||a.version!==HYPERFRAMES_VERSION||typeof a.frames!=='number'||!Number.isInteger(a.frames)||a.frames<1||a.frames>3600||!Array.isArray(a.highlights)||a.highlights.length>32)throw new Error('Invalid HyperFrames recipe');
 const frames=a.frames;
 const highlights=a.highlights.map((v:unknown)=>{
  if(!Array.isArray(v)||v.length!==6||v.some(n=>typeof n!=='number'||!Number.isFinite(n)))throw new Error('Invalid highlight');
  const [x,y,w,h,start,end]=v;
  if(x<0||y<0||w<=0||h<=0||x+w>1||y+h>1||!Number.isInteger(start)||!Number.isInteger(end)||start<0||start>=end||end>frames)throw new Error('Invalid highlight bounds');
  return [...v] as Highlight;
 });
 const motion=Object.hasOwn(a,'motion')?readMotion(a.motion,frames):undefined;
 const evidence=Object.hasOwn(a,'evidence')?readEvidence(a.evidence,frames):undefined;
 const map=Object.hasOwn(a,'map')?readMap(a.map,frames):undefined;
 const infographic=Object.hasOwn(a,'infographic')?readInfographic(a.infographic,frames):undefined;
 if((motion||evidence||map||infographic)&&highlights.length)throw new Error('Nexus Motion and static highlights must be separate recipes');
 return {version:HYPERFRAMES_VERSION,frames,highlights,...(motion?{motion}:{}),...(evidence?{evidence}:{}),...(map?{map}:{}),...(infographic?{infographic}:{})};
}
export function validateHyperFrames(value:unknown,source:string,duration:unknown,fps:unknown):HyperFramesRecipe{
 const r=readHyperFrames(value);
 if(typeof fps!=='number'||![24,30,60].includes(fps)||typeof duration!=='number'||!Number.isFinite(duration)||duration<=0||r.frames>fps*60||Math.abs(r.frames-duration*fps)>.500001)throw new Error('HyperFrames: frame count does not match approved scene duration / FPS');
 if(!source||source.length>255||/[\/\\:\x00-\x1f\x7f]/.test(source)||!/\.(png|jpe?g)$/i.test(source))throw new Error('HyperFrames: approved PNG/JPEG filename required');
 if(r.motion&&r.motion.layers[0].file_name!==source)throw new Error('Nexus Motion: first layer must be the scene source');
 if(r.evidence&&r.evidence.source.file_name!==source)throw new Error('Evidence: approved source must match scene source');
 if(r.map&&r.map.source.file_name!==source)throw new Error('Map: approved source must match scene source');
 if(r.infographic&&r.infographic.source.file_name!==source)throw new Error('Infographic: approved source must match scene source');
 return r;
}
