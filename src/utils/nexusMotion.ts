// Bounded, data-only composition. Coordinates are fractions of the output canvas.
export type MotionAsset = {file_name:string;sha256:string};
export type MotionKeyframe = [frame:number,x:number,y:number,scale:number,opacity:number];
export type MotionLayer = MotionAsset & {keyframes:MotionKeyframe[]};
export type NexusMotion = {version:1;layers:MotionLayer[]};
const object=(v:unknown):Record<string,unknown>=>{
 if(!v||typeof v!=='object'||Array.isArray(v))throw new Error('Invalid Nexus Motion object');
 return v as Record<string,unknown>;
};
const exact=(v:Record<string,unknown>,keys:string)=>{if(Object.keys(v).sort().join(',')!==keys)throw new Error('Invalid Nexus Motion fields');};
export function motionAsset(value:unknown):MotionAsset{
 const a=object(value);
 if(typeof a.file_name!=='string'||a.file_name!==a.file_name.trim()||a.file_name.length>255||/[\/\\:\x00-\x1f\x7f]/.test(a.file_name)||!/\.(png|jpe?g)$/i.test(a.file_name)||typeof a.sha256!=='string'||!/^[0-9a-f]{64}$/.test(a.sha256))throw new Error('Nexus Motion: approved JPG/PNG name and SHA-256 required');
 return {file_name:a.file_name,sha256:a.sha256};
}
export function readMotion(value:unknown,frames:number):NexusMotion{
 const m=object(value);exact(m,'layers,version');
 if(m.version!==1||!Number.isInteger(frames)||frames<2||frames>3600||!Array.isArray(m.layers)||m.layers.length<2||m.layers.length>3)throw new Error('Nexus Motion: 2–3 layers and at least 2 frames required');
 const names=new Set<string>();
 const layers=m.layers.map((v:unknown,i:number)=>{
  const l=object(v);exact(l,'file_name,keyframes,sha256');
  const ref=motionAsset(l),name=ref.file_name.toLowerCase();
  if(names.has(name)||(i>0&&!name.endsWith('.png')))throw new Error('Nexus Motion: unique names and PNG overlay layers required');
  names.add(name);
  if(!Array.isArray(l.keyframes)||l.keyframes.length<2||l.keyframes.length>8)throw new Error('Nexus Motion: 2–8 keyframes per layer');
  let last=-1;
  const keyframes=l.keyframes.map((k:unknown)=>{
   if(!Array.isArray(k)||k.length!==5||k.some(x=>typeof x!=='number'||!Number.isFinite(x)))throw new Error('Invalid Nexus Motion keyframe');
   const [f,x,y,s,o]=k;
   if(!Number.isInteger(f)||f<=last||f>=frames||Math.abs(x)>.2||Math.abs(y)>.2||s<1||s>1.5||o<0||o>1||(i===0&&(o!==1||Math.abs(x)>(s-1)/2+1e-9||Math.abs(y)>(s-1)/2+1e-9)))throw new Error('Nexus Motion: invalid frame, transform or background coverage');
   last=f;return [...k] as MotionKeyframe;
  });
  if(keyframes[0][0]!==0||last!==frames-1)throw new Error('Nexus Motion: keyframes must span entire scene');
  return {...ref,keyframes};
 });
 return {version:1,layers};
}
/** Reference DNA applies style only; it must never rewrite timing, transitions or an opted-in composition. */
export function applyVisualDna<T extends {hyperframes?:unknown;camera_movement?:unknown;visual_style?:unknown}, C extends NonNullable<T['camera_movement']>>(scenes:readonly T[],vectors:readonly C[],style:string):T[]{
 if(!vectors.length)return [...scenes];
 return scenes.map((scene,i)=>scene.hyperframes!==undefined?scene:{...scene,camera_movement:vectors[i%vectors.length],visual_style:style});
}
