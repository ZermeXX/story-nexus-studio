export const HYPERFRAMES_VERSION = '0.10.75' as const;
export type Highlight = [number,number,number,number,number,number];
export type HyperFramesRecipe = {version:typeof HYPERFRAMES_VERSION;frames:number;highlights:Highlight[]};
export function readHyperFrames(value:unknown):HyperFramesRecipe {
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid HyperFrames recipe');
 const a=value as Record<string,unknown>;
 if(Object.keys(a).sort().join(',')!=='frames,highlights,version'||a.version!==HYPERFRAMES_VERSION||typeof a.frames!=='number'||!Number.isInteger(a.frames)||a.frames<1||a.frames>3600||!Array.isArray(a.highlights)||a.highlights.length>32)throw new Error('Invalid HyperFrames recipe');
 const frames=a.frames;
 const highlights=a.highlights.map((v:unknown)=>{
  if(!Array.isArray(v)||v.length!==6||v.some(n=>typeof n!=='number'||!Number.isFinite(n)))throw new Error('Invalid highlight');
  const [x,y,w,h,start,end]=v;
  if(x<0||y<0||w<=0||h<=0||x+w>1||y+h>1||!Number.isInteger(start)||!Number.isInteger(end)||start<0||start>=end||end>frames)throw new Error('Invalid highlight bounds');
  return [...v] as Highlight;
 });
 return {version:HYPERFRAMES_VERSION,frames,highlights};
}
export function validateHyperFrames(value:unknown,source:string,duration:unknown,fps:unknown):HyperFramesRecipe{
 const r=readHyperFrames(value);
 if(typeof fps!=='number'||![24,30,60].includes(fps)||typeof duration!=='number'||!Number.isFinite(duration)||duration<=0||r.frames>fps*60||Math.abs(r.frames-duration*fps)>.500001)throw new Error('HyperFrames: frame count does not match approved scene duration / FPS');
 if(!source||source.length>255||/[\/\\:\x00-\x1f\x7f]/.test(source)||!/\.(png|jpe?g)$/i.test(source))throw new Error('HyperFrames: approved PNG/JPEG filename required');
 return r;
}
