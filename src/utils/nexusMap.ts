import {motionAsset,type MotionAsset} from './nexusMotion';

export type MapPoint=[number,number];
export type MapStatus='documented'|'hypothesis';
export type MapRoute={points:MapPoint[];start:number;end:number;status:MapStatus};
export type MapMarker={point:MapPoint;frame:number;label:string;status:MapStatus};
export type NexusMap={version:1;source:MotionAsset;routes:MapRoute[];markers:MapMarker[]};
function object(value:unknown,keys:string):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(',')!==keys)throw new Error('Invalid Map fields');
 return value as Record<string,unknown>;
}
function point(v:unknown):MapPoint{
 if(!Array.isArray(v)||v.length!==2||v.some(n=>typeof n!=='number'||!Number.isFinite(n)||n<0||n>1))throw new Error('Map coordinates must be normalized source pixels');
 return [v[0],v[1]];
}
function status(v:unknown):MapStatus{
 if(v!=='documented'&&v!=='hypothesis')throw new Error('Map: classify each route and marker as documented or hypothesis');
 return v;
}
export function readMap(value:unknown,frames:number):NexusMap{
 const m=object(value,'markers,routes,source,version');
 if(m.version!==1||!Number.isInteger(frames)||frames<1||frames>3600||!Array.isArray(m.routes)||m.routes.length>4||!Array.isArray(m.markers)||m.markers.length>12||!m.routes.length&&!m.markers.length)throw new Error('Map requires 1–4 routes and/or 1–12 markers');
 const source=motionAsset(object(m.source,'file_name,sha256'));
 const routes=m.routes.map((v:unknown)=>{
  const r=object(v,'end,points,start,status');
  if(!Array.isArray(r.points)||r.points.length<2||r.points.length>32||typeof r.start!=='number'||typeof r.end!=='number'||!Number.isInteger(r.start)||!Number.isInteger(r.end)||r.start<0||r.end-r.start<2||r.end>frames)throw new Error('Map route: 2–32 points and at least two frames');
  const points=r.points.map(point);
  if(points.some(([x,y],i)=>i>0&&Math.hypot(x-points[i-1][0],y-points[i-1][1])<.000001))throw new Error('Map route has duplicate adjacent points');
  return {points,start:r.start,end:r.end,status:status(r.status)};
 });
 const markers=m.markers.map((v:unknown)=>{
  const a=object(v,'frame,label,point,status');
  if(typeof a.frame!=='number'||!Number.isInteger(a.frame)||a.frame<0||a.frame>=frames||typeof a.label!=='string'||a.label!==a.label.trim()||! /^[ -~]{1,28}$/.test(a.label))throw new Error('Map marker: valid frame and short English label required');
  return {point:point(a.point),frame:a.frame,label:a.label,status:status(a.status)};
 });
 return {version:1,source,routes,markers};
}
