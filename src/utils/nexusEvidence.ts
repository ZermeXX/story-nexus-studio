import {motionAsset,type MotionAsset} from './nexusMotion';

export type EvidenceItem = {region:[number,number,number,number];start:number;end:number;caption:string};
export type NexusEvidence = {version:1;source:MotionAsset;items:EvidenceItem[]};
function object(v:unknown,keys:string):Record<string,unknown>{
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).sort().join(',')!==keys)throw new Error('Invalid Evidence fields');
 return v as Record<string,unknown>;
}
export function readEvidence(value:unknown,frames:number):NexusEvidence{
 const e=object(value,'items,source,version');
 if(e.version!==1||!Number.isInteger(frames)||frames<4||frames>3600||!Array.isArray(e.items)||e.items.length<1||e.items.length>8)throw new Error('Evidence: 1–8 sequential items, minimum four frames');
 const source=motionAsset(object(e.source,'file_name,sha256'));
 let previous=0;
 const items=e.items.map((v:unknown)=>{
  const a=object(v,'caption,end,region,start');
  if(!Array.isArray(a.region)||a.region.length!==4||a.region.some(n=>typeof n!=='number'||!Number.isFinite(n)))throw new Error('Invalid Evidence region');
  const [x,y,w,h]=a.region;
  if(x<0||y<0||w<.01||h<.01||x+w>1||y+h>1||typeof a.start!=='number'||typeof a.end!=='number'||!Number.isInteger(a.start)||!Number.isInteger(a.end)||a.start<previous||a.end-a.start<4||a.end>frames||typeof a.caption!=='string'||a.caption!==a.caption.trim()||!a.caption.length||a.caption.length>84||!/^[ -~]+$/.test(a.caption))throw new Error('Evidence: region, non-overlapping frame interval or English caption invalid');
  previous=a.end;
  return {region:[x,y,w,h] as EvidenceItem['region'],start:a.start,end:a.end,caption:a.caption};
 });
 return {version:1,source,items};
}
