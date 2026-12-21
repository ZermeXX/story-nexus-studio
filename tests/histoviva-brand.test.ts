import {test} from 'node:test';
import assert from 'node:assert/strict';
import {IDBFactory} from 'fake-indexeddb';
import {openProjectDatabase,ProjectStorage} from '../src/utils/projectStorage';
import {createProject} from '../src/design-system/projectRegistry';
import {defaultBrand,projectBrand,brandFrames,brandKeys} from '../src/utils/histovivaBrand';
import {validateRenderMedia} from '../src/utils/histovivaRenderMedia';
import {verifyBrand,appendOutroAudio} from '../deployment/histoviva-brand';
import {masterClockArgs,checkMasterClock} from '../deployment/histoviva-master-clock';
import {mixedMasterArgs} from '../deployment/histoviva-long-music';
import {execFileSync} from 'node:child_process';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
test('legacy defaults, single global style, original gates, master frame limit',()=>{
 const b=defaultBrand();assert.equal(projectBrand(undefined),undefined);assert.deepEqual(projectBrand(b),b);
 assert.deepEqual(brandKeys(b),[]);assert.deepEqual(brandKeys({...b,logo:true,outro:true}),['primary','outro']);
 assert.deepEqual(brandKeys({...b,logo:true,logoVariant:'reserve'}),['reserve']);
 for(const key of ['intro','subscribe','badges'])assert.throws(()=>projectBrand({...b,[key]:true}));
 for(const style of [{opacity:2},{background:'wrong'},{font:'remote'},{duration:7}])assert.throws(()=>projectBrand({...b,badgeStyle:{...b.badgeStyle,...style}}));
 assert.equal(brandFrames(28800,b),28800);assert.equal(brandFrames(35400,{...b,outro:true}),36000);
 assert.throws(()=>brandFrames(35401,{...b,outro:true}));
 assert.throws(()=>validateRenderMedia({motion:[],brand:{...b,intro:true} as any}));
});
test('project preferences survive IndexedDB reopen, cannot overwrite stale token or cross projects',async()=>{
 const factory=new IDBFactory(),p=createProject('histoviva','Brand Test'),q=createProject('histoviva','Other');
 let s=new ProjectStorage(await openProjectDatabase(factory));
 const payload={schemaVersion:2 as const,script:'',seoScript:'',thumbnailTitle:'',thumbnailBadge:'',chapters:'',production:{fps:30 as const,codec:'libx264' as const,resolution:'4k' as const,loopHours:0,scenes:[],narrative_scenes:[]}};
 const brand={...defaultBrand(),logo:true,outro:true,badgeStyle:{...defaultBrand().badgeStyle,fill:'#123456'}};
 try{await s.createProject(p);await s.createProject(q);await s.saveProject(p,1,payload);await s.saveProject(q,1,payload);
 const saved=await s.histovivaRenderMedia(p.projectId,2,{media:{motion:[],brand},expected:''});
 await assert.rejects(s.histovivaRenderMedia(p.projectId,2,{media:{motion:[]},expected:''}));
 assert.notEqual(saved.token,'');assert.equal((await s.histovivaRenderMedia(q.projectId,2)).media.brand,undefined);
 }finally{s.close()}
 s=new ProjectStorage(await openProjectDatabase(factory));
 try{assert.deepEqual((await s.histovivaRenderMedia(p.projectId,2)).media.brand,brand);
 await assert.rejects(s.histovivaRenderMedia(p.projectId,1));}finally{s.close()}
});
test('missing asset fails closed; disabled does not require a local directory',async()=>{
 assert.deepEqual(await verifyBrand(defaultBrand(),undefined),{logo:undefined,outro:undefined});
 await assert.rejects(verifyBrand({...defaultBrand(),logo:true},undefined));
 const dir=await mkdtemp(join(tmpdir(),'brand-test-'));
 try{await writeFile(join(dir,'Histoviva_Logo_01_Dark_Gold_Transparent.png'),'bad');await assert.rejects(verifyBrand({...defaultBrand(),logo:true},dir));}
 finally{await rm(dir,{recursive:true,force:true})}
});
test('actual outro audio joins both existing master paths with exact packet clock',async(t)=>{
 const root=process.env.NEXUS_HISTOVIVA_BRAND_DIR;if(!root){t.skip('Approved local assets not installed');return}
 const {outro}=await verifyBrand({...defaultBrand(),outro:true},root);
 const dir=await mkdtemp(join(tmpdir(),'brand-audio-'));
 try{const voice=join(dir,'voice.wav'),bed=join(dir,'bed.wav');
 execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','sine=sample_rate=48000:duration=2','-c:a','pcm_s16le',voice]);
 execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','sine=sample_rate=48000:duration=1','-ac','2','-c:a','pcm_s16le',bed]);
 const mixed=mixedMasterArgs(voice,60,{gain:.08,repeat:false} as any,{path:bed,samples:48000});
 for(const [i,args] of [masterClockArgs(voice,60),mixed].entries()){
 const out=join(dir,i+'.mp4');
 execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=s=32x32:r=30:d=22',...appendOutroAudio(args,outro,60),'-c:v','libx264',out]);
 checkMasterClock(out,660);
 }
 }finally{await rm(dir,{recursive:true,force:true})}
});
test('existing local server exposes only verified asset availability to same-origin loopback',async(t)=>{
 const root=process.env.NEXUS_HISTOVIVA_BRAND_DIR;if(!root){t.skip('Approved local assets not installed');return}
 const {registerUhd}=await import('../src/lib/histoviva-uhd.server');
 let handler:any;
 registerUhd({get:(path:string,fn:any)=>{if(path==='/local/histoviva/brand-status')handler=fn},post:()=>{}} as any,'.','.');
 assert.equal(typeof handler,'function');
 async function invoke(host:string,site:string,remote:string){
  let status=200,data:unknown;
  const res={sendStatus:(v:number)=>{status=v},set:()=>res,json:(v:unknown)=>{data=v}};
  await handler({socket:{remoteAddress:remote},get:(k:string)=>k==='host'?host:site},res);
  return {status,data};
 }
 assert.deepEqual(await invoke('127.0.0.1:3000','same-origin','127.0.0.1'),{status:200,data:{primary:true,reserve:true,outro:true,intro:true,subscribe:true,badgeFont:true}});
 assert.equal((await invoke('127.0.0.1:3000','cross-site','127.0.0.1')).status,403);
 assert.equal((await invoke('127.0.0.1:3000','same-origin','192.0.2.1')).status,403);
});
