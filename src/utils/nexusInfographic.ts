import {motionAsset,type MotionAsset} from './nexusMotion';

export type InfoStatus='documented'|'hypothesis';
type InfoBase={label:string;frame:number;status:InfoStatus};
type InfoHeader={version:1;source:MotionAsset;title:string;citation:string};
export type NexusInfographic=InfoHeader&(
 {kind:'timeline';items:(InfoBase&{date:string})[]}
 |{kind:'bars';unit:string;items:(InfoBase&{value:number;end:number})[]}
 |{kind:'metrics';unit:string;items:(InfoBase&{value:number})[]}
);
function exact(v:unknown,keys:string):Record<string,unknown>{
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).sort().join(',')!==keys)throw new Error('Invalid Infographic fields');
 return v as Record<string,unknown>;
}
function label(v:unknown,max:number):string{
 if(typeof v!=='string'||v!==v.trim()||v.length<1||v.length>max||!/^[ -~]+$/.test(v))throw new Error('Infographic: short printable English text required');
 return v;
}
function valueNumber(v:unknown):number{
 if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>1e12||Number(v.toFixed(3))!==v)throw new Error('Infographic: non-negative value up to 10^12, at most three decimal places');
 return v;
}
function base(a:Record<string,unknown>,frames:number):InfoBase{
 if(typeof a.frame!=='number'||!Number.isInteger(a.frame)||a.frame<0||a.frame>=frames||(a.status!=='documented'&&a.status!=='hypothesis'))throw new Error('Infographic: frame or historical status invalid');
 return {label:label(a.label,38),frame:a.frame,status:a.status};
}
export function readInfographic(value:unknown,frames:number):NexusInfographic{
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid Infographic object');
 const kind=(value as Record<string,unknown>).kind;
 if(kind!=='timeline'&&kind!=='bars'&&kind!=='metrics')throw new Error('Invalid Infographic kind');
 const a=exact(value,kind==='timeline'?'citation,items,kind,source,title,version':'citation,items,kind,source,title,unit,version');
 if(a.version!==1||!Number.isInteger(frames)||frames<1||frames>3600||!Array.isArray(a.items)||a.items.length<(kind==='bars'?2:1)||a.items.length>4)throw new Error('Infographic: 1–4 items (at least two for bars)');
 const header:InfoHeader={version:1,source:motionAsset(exact(a.source,'file_name,sha256')),title:label(a.title,48),citation:label(a.citation,90)};
 if(kind==='timeline'){
  let last=-1;
  const items=a.items.map((v:unknown)=>{
   const i=exact(v,'date,frame,label,status'),b=base(i,frames);
   if(b.frame<=last)throw new Error('Timeline frames must be strictly increasing');
   last=b.frame;return {...b,date:label(i.date,18)};
  });
  return {...header,kind,items};
 }
 const unit=label(a.unit,16);
 if(kind==='bars'){
  const items=a.items.map((v:unknown)=>{
   const i=exact(v,'end,frame,label,status,value'),b=base(i,frames);
   if(typeof i.end!=='number'||!Number.isInteger(i.end)||i.end-b.frame<2||i.end>frames)throw new Error('Bars require at least two frames');
   return {...b,value:valueNumber(i.value),end:i.end};
  });
  if(!items.some(i=>i.value>0))throw new Error('At least one bar must be positive');
  return {...header,kind,unit,items};
 }
 return {...header,kind,unit,items:a.items.map((v:unknown)=>{const i=exact(v,'frame,label,status,value');return {...base(i,frames),value:valueNumber(i.value)};})};
}
