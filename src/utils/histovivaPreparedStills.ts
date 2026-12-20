// Render-only derivatives: the canonical Art catalog and shot IDs remain unchanged.
import type {AssetMetadata} from '../components/art/assetMetadata';
export const STILL_LIMIT=96*1048576;
export type PreparedStill={asset_id:string;image_sha256:string;parent_id:string;parent_sha256:string;sha256:string;bytes:number};
export type StillAttachment={meta:PreparedStill;file:Blob;name:string};
const hex=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const id=(v:unknown)=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,255}$/.test(v);
export function projectPreparedStills(raw:unknown):PreparedStill[]{
 if(raw===undefined)return [];
 if(!Array.isArray(raw)||raw.length>30)throw Error('Invalid UHD still list');
 const seen=new Set<string>();let total=0;
 return raw.map(m=>{
  if(!m||Object.keys(m).length!==6||!id(m.asset_id)||!id(m.parent_id)||m.asset_id===m.parent_id||!hex(m.image_sha256)||!hex(m.parent_sha256)||!hex(m.sha256)||!Number.isSafeInteger(m.bytes)||m.bytes<=0||m.bytes>32*1048576||seen.has(m.asset_id))throw Error('Invalid UHD still binding');
  seen.add(m.asset_id);total+=m.bytes;if(total>STILL_LIMIT)throw Error('UHD still quota');
  return {asset_id:m.asset_id,image_sha256:m.image_sha256,parent_id:m.parent_id,parent_sha256:m.parent_sha256,sha256:m.sha256,bytes:m.bytes};
 });
}
type ArtEntry={id:string;metadata?:AssetMetadata};
type Range={asset_id?:string;sha256?:string;image_sha256?:string;provenance_revision?:number};
export function checkPreparedStillBindings(rows:PreparedStill[],catalog:readonly ArtEntry[],shots:readonly Range[]){
 const byId=new Map(catalog.map(a=>[a.id,a.metadata]));
 for(const m of rows){
  const proxy=byId.get(m.asset_id),parent=byId.get(m.parent_id),bound=shots.filter(s=>s.asset_id===m.asset_id);
  if(!bound.length||bound.some(s=>(s.sha256??s.image_sha256)!==m.image_sha256||(s.provenance_revision??0)!==(proxy?.provenanceRevision??0))||proxy?.kind!=='derivative'||proxy.sha256!==m.image_sha256||proxy.parentAssetId!==m.parent_id||parent?.kind!=='original'||parent.sha256!==m.parent_sha256||!parent.provenance?.sourceUrl||!parent.provenance.author||!parent.provenance.license||JSON.stringify(proxy.provenance)!==JSON.stringify(parent.provenance))throw Error('UHD still source missing or stale: '+m.asset_id);
 }
}
export function noStillMotionOverlap(stills:PreparedStill[],motion:readonly {asset_id:string}[]){
 if(motion.some(m=>stills.some(s=>s.asset_id===m.asset_id)))throw Error('UHD still and existing moving plan conflict; preserve both inputs and resolve explicitly');
}
