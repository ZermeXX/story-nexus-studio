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
 return {logo:brand?.logo?files[brand.logoVariant]:undefined,outro:files.outro,...(files.intro?{intro:files.intro}:{}),...(files.subscribe?{subscribe:files.subscribe}:{}),...(files.badgeFont?{badgeFont:files.badgeFont,badgeLogo:files.primary}: {})};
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

 // Use the same verified master mix, insert the intro at an exact PCM boundary,
 // and mix the CTA only into its 150 narration frames.
export function applyBrandAudio(args:string[],files:{intro?:string;subscribe?:string;outro?:string},brand:BrandSettings|undefined,frames:number){
 if(!files.intro&&!files.subscribe)return appendOutroAudio(args,files.outro,frames);
 const copy=[...args],f=copy.indexOf('-filter_complex'),n=frames*1600;
 let filter:string,index:number;
 if(f>=0){filter=copy[f+1];copy.splice(f,2);index=3;copy[copy.indexOf('[mix]')]='[brand_audio]';}
 else{const af=copy.indexOf('-af');copy.splice(af,2);copy[copy.indexOf('1:a:0')]='[brand_audio]';filter='[1:a:0]aresample=48000,atrim=end_sample='+n+',asetpts=N/SR/TB,aformat=channel_layouts=stereo[mix]';index=2;}
 const inputs:string[]=[];let current='mix';
 const input=(path:string)=>{inputs.push('-i',path);return index++};
 if(files.subscribe){const i=input(files.subscribe),delay=brand!.subscribeAtFrame!*1600;
  filter+=';['+i+':a]aresample=48000,atrim=end_sample=240000,asetpts=N/SR/TB,volume=0.25,adelay='+delay+'S:all=1[cta];['+current+']volume=0.85:enable=\'between(t,'+(delay/48000)+','+((delay+240000)/48000)+')\'[ducked];[ducked][cta]amix=inputs=2:duration=first:normalize=0,atrim=end_sample='+n+',asetpts=N/SR/TB[withcta]';current='withcta';}
 if(files.intro){const i=input(files.intro),split=brand!.introAfterFrame!*1600;
  filter+=';['+current+']asplit=2[before0][after0];[before0]atrim=end_sample='+split+',asetpts=N/SR/TB[before];[after0]atrim=start_sample='+split+',asetpts=N/SR/TB[after];['+i+':a]aresample=48000,atrim=end_sample=288000,asetpts=N/SR/TB[intro];[before][intro][after]concat=n=3:v=0:a=1[withintro]';current='withintro';}
 if(files.outro){const i=input(files.outro);filter+=';['+i+':a]aresample=48000,atrim=end_sample=960000,asetpts=N/SR/TB[end];['+current+'][end]concat=n=2:v=0:a=1[withend]';current='withend';}
 filter+=';['+current+']anull[brand_audio]';
 copy.splice(copy.indexOf('-map'),0,...inputs,'-filter_complex',filter);
 return copy;
}
