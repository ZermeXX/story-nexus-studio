// Legacy consumers cannot interpret canonical shots, even when empty.
export const HISTOVIVA_LEGACY_ERROR='Histoviva v2 requires a compatible editor and renderer';
export function assertLegacyCompatible(value:unknown):void{
 const stack:unknown[]=[value],seen=new Set<object>();
 while(stack.length){
  const next=stack.pop();
  if(!next||typeof next!=='object'||seen.has(next))continue;
  seen.add(next);
  if(Array.isArray(next)){for(const item of next)stack.push(item);continue;}
  const x=next as Record<string,unknown>;
  if(x.schemaVersion===2||Object.prototype.hasOwnProperty.call(x,'shots')||Object.prototype.hasOwnProperty.call(x,'shot_id'))throw Error(HISTOVIVA_LEGACY_ERROR);
  for(const k of ['content','payload','production','narrative_scenes','scenes','timeline','timeline_slots','slots','items'])if(x[k]!==undefined)stack.push(x[k]);
 }
}
