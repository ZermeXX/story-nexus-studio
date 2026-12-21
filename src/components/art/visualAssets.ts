import {type AssetMetadata,validateAssetLineage} from './assetMetadata';
import {inspectHeader} from './assetHeader';
import {ART_COUNT,ART_BYTES} from '../../utils/histovivaMediaBudget';
export const ASSET_LIMIT=32*1024*1024;
export const ASSET_TYPES=['image/png','image/jpeg','image/webp'] as const;
export type VisualAsset={id:string;file:File;metadata?:AssetMetadata;width?:number;height?:number;thumbnail?:string;category:'image'|'background'|'overlay'|'texture'|'reference'};
export function addVisualAsset(items:readonly VisualAsset[],asset:VisualAsset,production=false):VisualAsset[]{
 if(!ASSET_TYPES.some(t=>t===asset.file.type)||asset.file.size===0||items.length>=(production?ART_COUNT:30)||items.reduce((n,a)=>n+a.file.size,0)+asset.file.size>(production?ART_BYTES:ASSET_LIMIT)||asset.file.size>ASSET_LIMIT)throw new Error('asset-limit-or-type');
 validateAssetLineage(items,asset);
 return [...items,asset];
}
export function searchVisualAssets(items:readonly VisualAsset[],query:string,category:string){const q=query.trim().toLowerCase();return items.filter(a=>(category==='all'||a.category===category)&&a.file.name.toLowerCase().includes(q));}

export function validAssetDimensions(w:number,h:number){return Number.isInteger(w)&&Number.isInteger(h)&&w>0&&h>0&&w<=8192&&h<=8192&&w*h<=24000000;}
export async function inspectVisualAsset(file:File){
 if(!ASSET_TYPES.some(t=>t===file.type)||!file.size||file.size>ASSET_LIMIT)throw new Error('invalid file');
 inspectHeader(new Uint8Array(await file.slice(0,1024*1024).arrayBuffer()),file.type);
 const bitmap=await createImageBitmap(file);
 try{
  const {width,height}=bitmap;
  if(!validAssetDimensions(width,height))throw new Error('dimensions');
  const canvas=document.createElement('canvas'),scale=Math.min(1,160/Math.max(width,height));
  canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('canvas');
  ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
  return {width,height,thumbnail:canvas.toDataURL('image/png')};
 }finally{bitmap.close();}
}
