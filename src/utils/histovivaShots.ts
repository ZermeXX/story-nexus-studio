// Histoviva-only shot data embedded in existing narrative scenes (payload v2).
// No storage, renderer, or network access here.
export type HistovivaShot={
 shot_id:string; image_prompt:string; motion_prompt:string;
 timing_status:'unresolved';
 asset_id?:string; asset_project_id?:string; sha256?:string; provenance_revision?:number;
 sources:string[]; rights_status:'unknown'|'cleared'|'restricted'; rights_evidence:string;
 review_status:'pending'|'reviewed'|'rejected'; review_evidence:string;
};
function object(v:unknown):Record<string,unknown>{
 if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Invalid Histoviva shot');
 return v as Record<string,unknown>;
}
function str(v:unknown,max:number,required=false):string{
 if(typeof v!=='string'||v.length>max||(required&&!v.trim()))throw Error('Invalid Histoviva text');
 return v;
}
function id(v:unknown):string{
 const s=str(v,256,true);
 if(!/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/.test(s))throw Error('Invalid Histoviva ID');
 return s;
}
export function projectHistovivaShots(v:unknown,ids:Set<string>):HistovivaShot[]{
 if(!Array.isArray(v)||v.length>1000)throw Error('Invalid Histoviva shots');
 return v.map(value=>{
  const a=object(value),shot_id=id(a.shot_id);
  if(ids.has(shot_id)||ids.size>=1000)throw Error('Duplicate or excess Histoviva shot ID');
  ids.add(shot_id);
  if(a.timing_status!=='unresolved'||['start_frame','end_frame','start_sample','end_sample','start_time','duration','duration_sec','anchor','manual_override','source_in_frame'].some(k=>a[k]!==undefined))throw Error('Histoviva timing requires alignment');
  if(!Array.isArray(a.sources)||a.sources.length>32)throw Error('Invalid Histoviva sources');
  const sources=a.sources.map(s=>str(s,2048,true));
  if(a.rights_status!=='unknown'&&a.rights_status!=='cleared'&&a.rights_status!=='restricted')throw Error('Invalid rights status');
  if(a.review_status!=='pending'&&a.review_status!=='reviewed'&&a.review_status!=='rejected')throw Error('Invalid review status');
  const rights_evidence=str(a.rights_evidence,2048),review_evidence=str(a.review_evidence,2048);
  const bound=['asset_id','asset_project_id','sha256','provenance_revision'].some(k=>a[k]!==undefined);
  let binding:Pick<HistovivaShot,'asset_id'|'asset_project_id'|'sha256'|'provenance_revision'>={};
  if(bound){
   const asset_id=id(a.asset_id),asset_project_id=str(a.asset_project_id,36,true),sha256=str(a.sha256,64,true);
   if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(asset_project_id)||!/^[0-9a-f]{64}$/.test(sha256)||!Number.isSafeInteger(a.provenance_revision)||Number(a.provenance_revision)<0)throw Error('Invalid Histoviva binding');
   binding={asset_id,asset_project_id,sha256,provenance_revision:Number(a.provenance_revision)};
  }
  if(a.rights_status==='cleared'&&(!bound||!rights_evidence.trim()||!sources.length))throw Error('Rights evidence required');
  if(a.review_status==='reviewed'&&(!bound||!review_evidence.trim()||!sources.length))throw Error('Review evidence required');
  return {shot_id,image_prompt:str(a.image_prompt,8192),motion_prompt:str(a.motion_prompt,8192),timing_status:'unresolved',...binding,sources,rights_status:a.rights_status,rights_evidence,review_status:a.review_status,review_evidence};
 });
}
