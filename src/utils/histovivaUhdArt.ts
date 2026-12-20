import {assetDigest,verifyAssetIntegrity} from '../components/art/assetMetadata';
import type {VisualAsset} from '../components/art/visualAssets';
import {checkUhdPng} from './histovivaLongPreflight';

export type UhdRecipe={proxy:string;parent:string;proxy_sha256:string;parent_sha256:string;title:string;caption:string;credit:string;crop?:[number,number,number,number]};
const hex=(s:unknown)=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const label=(s:unknown,max:number)=>typeof s==='string'&&s.trim().length>0&&s.length<=max&&!/[\x00-\x1f]/.test(s);
export function parseUhdRecipes(raw:unknown):UhdRecipe[]{
 if(!Array.isArray(raw)||!raw.length||raw.length>30)throw Error('Нужны 1–30 рецептов UHD.');
 const names=new Set<string>();
 return raw.map(r=>{
  if(!r||!label(r.proxy,255)||!label(r.parent,255)||/[\\/]/.test(r.proxy)||/[\\/]/.test(r.parent)||names.has(r.proxy)||!hex(r.proxy_sha256)||!hex(r.parent_sha256)||!label(r.title,100)||!label(r.caption,150)||!label(r.credit,120))throw Error('Некорректный рецепт UHD.');
  names.add(r.proxy);
  if(r.crop!==undefined&&(!Array.isArray(r.crop)||r.crop.length!==4||r.crop.some((v:unknown)=>typeof v!=='number'||!Number.isFinite(v)||v<0)||r.crop[2]<=0||r.crop[3]<=0||r.crop[0]+r.crop[2]>1||r.crop[1]+r.crop[3]>1))throw Error('Некорректная область оригинала.');
  return {proxy:r.proxy,parent:r.parent,proxy_sha256:r.proxy_sha256,parent_sha256:r.parent_sha256,title:r.title,caption:r.caption,credit:r.credit,...(r.crop?{crop:[...r.crop] as UhdRecipe['crop']}:{})};
 });
}
export function containRegion(sw:number,sh:number,width:number,height:number){
 if(![sw,sh,width,height].every(x=>Number.isFinite(x)&&x>0))throw Error('Invalid geometry');
 const scale=Math.min(width/sw,height/sh);
 return {width:sw*scale,height:sh*scale,scale};
}
export async function prepareUhdArt(items:readonly VisualAsset[],recipe:UhdRecipe){
 const unique=(name:string,sha:string)=>{const a=items.filter(a=>a.file.name===name&&a.metadata?.sha256===sha);if(a.length!==1)throw Error('Источник не найден или неоднозначен: '+name);return a[0]};
 const proxy=unique(recipe.proxy,recipe.proxy_sha256),parent=unique(recipe.parent,recipe.parent_sha256);
 if(proxy.metadata?.kind!=='derivative'||proxy.metadata.parentAssetId!==parent.id||parent.metadata?.kind!=='original'||!parent.metadata.provenance?.sourceUrl||!parent.metadata.provenance.author||!parent.metadata.provenance.license||JSON.stringify(proxy.metadata.provenance)!==JSON.stringify(parent.metadata.provenance))throw Error('Нарушена цепочка оригинала и производного изображения.');
 await verifyAssetIntegrity(proxy);await verifyAssetIntegrity(parent);
 const img=await createImageBitmap(parent.file);
 const canvas=document.createElement('canvas');canvas.width=3840;canvas.height=2160;
 try{
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas unavailable');
  const [x,y,w,h]=recipe.crop??[0,0,1,1],sx=x*img.width,sy=y*img.height,sw=w*img.width,sh=h*img.height;
  const fit=containRegion(sw,sh,3648,1728);
  ctx.fillStyle='#101418';ctx.fillRect(0,0,3840,2160);ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  ctx.drawImage(img,sx,sy,sw,sh,(3840-fit.width)/2,(1800-fit.height)/2,fit.width,fit.height);
  ctx.fillStyle='#cdaa68';ctx.fillRect(120,1815,3600,6);
  const draw=(text:string,font:string,color:string,x:number,y:number,max:number,align:CanvasTextAlign='left')=>{
   ctx.font=font;ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline='top';
   if(ctx.measureText(text).width>max)throw Error('Подпись не помещается: '+text);
   ctx.fillText(text,x,y);
  };
  draw(recipe.title,'114px Liberation Serif, serif','#faf4e8',120,1857,2750);
  draw(recipe.caption,'57px DejaVu Sans, sans-serif','#d1c4aa',123,2010,2750);
  draw('H I S T O V I V A','48px DejaVu Sans, sans-serif','#cdaa68',3720,1905,820,'right');
  draw(recipe.credit,'42px DejaVu Sans, sans-serif','#b4b7bb',3720,2022,1700,'right');
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('PNG unavailable')),'image/png'));
  const file=new File([blob],recipe.proxy.replace(/\.[^.]+$/,'')+'-uhd.png',{type:'image/png'});
  await checkUhdPng(file);
  return {file,receipt:{proxy_id:proxy.id,parent_id:parent.id,proxy_sha256:recipe.proxy_sha256,parent_sha256:recipe.parent_sha256,sha256:await assetDigest(file),bytes:file.size,width:3840,height:2160,source_width:img.width,source_height:img.height,crop:[x,y,w,h],scale:fit.scale,source:parent.metadata.provenance,recipe}};
 }finally{img.close();canvas.width=1;canvas.height=1}
}
