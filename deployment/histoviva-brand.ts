import {createHash} from 'node:crypto';
import {createReadStream,createWriteStream,lstatSync} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {join,isAbsolute} from 'node:path';
import {BRAND_ASSETS,brandKeys,type BrandSettings} from '../src/utils/histovivaBrand';
type Key=keyof typeof BRAND_ASSETS;
export async function verifyBrandFile(root:string|undefined,key:Key,copyDir?:string){
 if(!root||!isAbsolute(root))throw Error('Local Histoviva Brand Kit directory required');
 const a=BRAND_ASSETS[key],source=join(root,a.name),before=lstatSync(source);
 if(!before.isFile()||before.size!==a.bytes)throw Error('Brand asset missing or wrong size: '+key);
 const path=copyDir?join(copyDir,a.name):source;
 if(copyDir)await pipeline(createReadStream(source),createWriteStream(path,{flags:'wx',mode:0o600}));
 const h=createHash('sha256');for await(const b of createReadStream(path))h.update(b);
 const after=lstatSync(source);
 if(!after.isFile()||before.ino!==after.ino||before.dev!==after.dev||before.size!==after.size||before.mtimeMs!==after.mtimeMs||before.ctimeMs!==after.ctimeMs||h.digest('hex')!==a.sha256)throw Error('Brand asset checksum mismatch: '+key);
 return path;
}
export async function verifyBrand(brand:BrandSettings|undefined,root:string|undefined,copyDir?:string){
 const files:Partial<Record<Key,string>>={};
 if(brand)for(const key of brandKeys(brand))files[key]=await verifyBrandFile(root,key,copyDir);
 return {logo:brand?.logo?files[brand.logoVariant]:undefined,outro:files.outro};
}
// Apply only to narration frames, not the preserved final screen.
export function logoDecoderArgs(logo:string|undefined){
 return logo?['-i',logo,'-filter_complex_threads','1','-filter_complex','[1:v]scale=420:-1:flags=lanczos[mark];[0:v][mark]overlay=W-w-96:96:format=yuv420:repeatlast=1[v]','-map','[v]']:['-map','0:v:0'];
}
export function appendOutroAudio(args:string[],outro:string|undefined,narrationFrames:number){
 if(!outro)return args;
 const n=narrationFrames*1600,copy=[...args],f=copy.indexOf('-filter_complex'),map=copy.indexOf('-map');
 if(map<0)throw Error('Missing audio mapping');
 const end=(i:number)=>';['+i+':a:0]aresample=48000,atrim=end_sample=960000,asetpts=N/SR/TB[end];';
 if(f>=0){
  copy.splice(f,0,'-i',outro);
  copy[f+3]=copy[f+3]+end(3)+'[mix][end]concat=n=2:v=0:a=1[brand_audio]';
  const i=copy.indexOf('[mix]',f+4);if(i<0)throw Error('Missing existing mix');copy[i]='[brand_audio]';
 }else{
  const af=copy.indexOf('-af');
  if(af<0)throw Error('Missing master clock filter');
  copy.splice(af,2);
  const i=copy.indexOf('-map');
  copy.splice(i,0,'-i',outro,'-filter_complex','[1:a:0]aresample=48000,atrim=end_sample='+n+',asetpts=N/SR/TB,aformat=channel_layouts=stereo[voice]'+end(2)+'[voice][end]concat=n=2:v=0:a=1[brand_audio]');
  const j=copy.indexOf('1:a:0');if(j<0)throw Error('Missing master map');copy[j]='[brand_audio]';
 }
 return copy;
}
