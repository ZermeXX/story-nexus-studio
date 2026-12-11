import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {performance} from 'node:perf_hooks';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {build}=require(process.env.ESBUILD_MODULE||'esbuild');
const source=resolve('ui-source'),out=resolve('art-storage-pressure');
const expected='03a469b3c7d83c032bb646f438e60e7421248129';
const origin='http://127.0.0.1:4173',url=origin+'/art-pressure-fixture';
// Chromium BucketContext caches quota allowance for up to 30s. Let the real clock
// expire cached grants after each CDP change; do not alter native IDB behavior.
const settleMs=35000;
async function settleQuota(){const start=performance.now();await sleep(settleMs);return Math.round(performance.now()-start);}
const report={passed:false,completed:false,checks:[],blockers:[],external:[],pageErrors:[],sourceCommit:null,sourceUnchanged:false,method:'Actual Chromium origin quota override via CDP; native IndexedDB errors, no injected storage failure; synthetic files; not physical disk or mobile acceptance.'};
await mkdir(out,{recursive:true});
const git=(...args)=>execFileSync('git',['-C',source,...args],{encoding:'utf8'}).trim();
let browser;
try{
 report.sourceCommit=git('rev-parse','HEAD');assert.equal(report.sourceCommit,expected);assert.equal(git('status','--porcelain'),'');
 const bundle=await build({stdin:{contents:`
 export {AssetStore} from "./src/components/art/assetStore";
 export {createArtBinaryPilot} from "./src/components/art/artBinaryPilot";
 export {createArtBackup} from "./src/components/art/artBackup";
 export {createAssetMetadata,assetDigest} from "./src/components/art/assetMetadata";
 export {inspectVisualAsset} from "./src/components/art/visualAssets";
 export {ProjectStorage,openProjectDatabase} from "./src/utils/projectStorage";
 export {createProject} from "./src/design-system/projectRegistry";
 export {ART_OPFS_ENABLED} from "./src/components/art/artOpfsBytes";
 `,resolveDir:source,loader:'ts'},bundle:true,write:false,format:'iife',globalName:'PressureFixture',platform:'browser'});
 browser=await chromium.launch({headless:true});report.browser=browser.version();
 for(const mode of ['add','restore-v1','restore-binary']){
  const row={mode,passed:false};let ctx,cdp,overrideSet=false;
  try{
   ctx=await browser.newContext({serviceWorkers:'block'});
   await ctx.route('**/*',route=>{if(route.request().url()===url)return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Art storage pressure</title>'});report.external.push(route.request().url());return route.abort();});
   const page=await ctx.newPage();page.on('pageerror',e=>report.pageErrors.push(String(e)));page.on('websocket',ws=>report.external.push(ws.url()));
   await page.goto(url);await page.addScriptTag({content:bundle.outputFiles[0].text});cdp=await ctx.newCDPSession(page);
   row.fixture=await page.evaluate(async mode=>{
    const A=window.PressureFixture;
    if(A.ART_OPFS_ENABLED!==false)throw Error('OPFS must be disabled');
    const storage=new A.ProjectStorage(await A.openProjectDatabase()),store=await A.AssetStore.open();
    const target=A.createProject('histoviva','Pressure target'),sentinel=A.createProject('histoviva','Independent sentinel');
    await storage.createProject(target);await storage.createProject(sentinel);
    async function make(id,size,seed){
     const c=document.createElement('canvas');c.width=c.height=size;const g=c.getContext('2d'),pixels=g.createImageData(size,size);let x=seed;
     for(let i=0;i<pixels.data.length;i+=4){x^=x<<13;x^=x>>>17;x^=x<<5;pixels.data[i]=x&255;pixels.data[i+1]=(x>>>8)&255;pixels.data[i+2]=(x>>>16)&255;pixels.data[i+3]=255;}
     g.putImageData(pixels,0,0);
     const blob=await new Promise(ok=>c.toBlob(ok,'image/png'));if(!blob)throw Error('PNG encoding failed');
     const file=new File([blob],id+'.png',{type:'image/png',lastModified:1700000000000});
     return {id,file,category:'image',metadata:await A.createAssetMetadata(file),...await A.inspectVisualAsset(file)};
    }
    const original=await make('retained-original',64,123),other=await make('sentinel-original',64,456),large=await make('incoming',1024,789);
    if(mode==='add')await store.add(target,original);
    await store.add(sentinel,other);
    const history=['retired-id',large.id];
    const archive=mode==='restore-v1'?new Blob([JSON.stringify(await A.createArtBackup(target,[large],history))],{type:'application/json'}):mode==='restore-binary'?await A.createArtBinaryPilot(target,[large],history):null;
    const snapshot=async(s,p)=>JSON.stringify(await s.exportBackup(p));
    const before=await snapshot(store,target),otherBefore=await snapshot(store,sentinel);
    const fileHash=await A.assetDigest(large.file),archiveHash=archive?await A.assetDigest(archive):null;
    const operate=async(s)=>mode==='add'?s.add(target,large):mode==='restore-v1'?s.restoreBackup(target,archive,()=>true):s.restoreBinaryBackup(target,archive,()=>true);
    window.fixture={A,store,storage,target,sentinel,large,archive,before,otherBefore,fileHash,archiveHash,snapshot,operate,history};
    return {bytes:large.file.size,fileHash,archiveBytes:archive?.size??0,archiveHash,flag:A.ART_OPFS_ENABLED,targetCount:JSON.parse(before).content.assets.length};
   },mode);
   assert.ok(row.fixture.bytes>2*1048576&&row.fixture.bytes<32*1048576);
   row.baseline=await cdp.send('Storage.getUsageAndQuota',{origin});
   assert.equal(row.baseline.overrideActive,false);
   // Leave a small margin for metadata, far less than the new payload.
   const limit=Math.ceil(row.baseline.usage)+256*1024;
   await cdp.send('Storage.overrideQuotaForOrigin',{origin,quotaSize:limit});overrideSet=true;
   row.constrained=await cdp.send('Storage.getUsageAndQuota',{origin});
   assert.equal(row.constrained.overrideActive,true);assert.equal(row.constrained.quota,limit);assert.ok(limit-row.baseline.usage<row.fixture.bytes);
   row.waitAfterOverrideMs=await settleQuota();
   row.effectiveBeforeWrite=await cdp.send('Storage.getUsageAndQuota',{origin});
   assert.equal(row.effectiveBeforeWrite.overrideActive,true);assert.equal(row.effectiveBeforeWrite.quota,limit);
   row.rejection=await page.evaluate(async()=>{
    const {store,operate}=window.fixture;
    const observed=[],original=IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction=function(...args){
     const tx=original.apply(this,args);
     if(tx.mode==='readwrite'&&tx.objectStoreNames.contains('catalogs')&&tx.objectStoreNames.contains('usedIds')){
      tx.addEventListener('abort',()=>observed.push({event:'abort',name:tx.error?.name??null}));
      tx.addEventListener('error',e=>observed.push({event:'error',name:e.target?.error?.name??null}));
      tx.addEventListener('complete',()=>observed.push({event:'complete',name:null}));
     }return tx;
    };
    let error=null;try{await operate(store);}catch(e){error={name:e?.name??null,message:String(e?.message??e)};}finally{IDBDatabase.prototype.transaction=original;}
    return {error,observed};
   });
   row.afterFailure=await page.evaluate(async()=>{
    const {A,store,target,sentinel,before,otherBefore,snapshot,large,archive,fileHash,archiveHash}=window.fixture;
    const targetBackup=await store.exportBackup(target);
    return {targetUnchanged:JSON.stringify(targetBackup)===before,sentinelUnchanged:await snapshot(store,sentinel)===otherBefore,ids:targetBackup.content.usedIds,assetCount:targetBackup.content.assets.length,sourceUnchanged:fileHash===await A.assetDigest(large.file)&&(!archive||archiveHash===await A.assetDigest(archive))};
   });
   row.usageAfterWrite=await cdp.send('Storage.getUsageAndQuota',{origin});
   assert.equal(row.rejection.error?.name,'QuotaExceededError');
   assert.ok(row.rejection.observed.some(e=>e.event==='abort'&&e.name==='QuotaExceededError'));
   assert.ok(!row.rejection.observed.some(e=>e.event==='complete'));
   assert.equal(row.afterFailure.targetUnchanged,true);assert.equal(row.afterFailure.sentinelUnchanged,true);assert.equal(row.afterFailure.sourceUnchanged,true);
   assert.equal(row.afterFailure.assetCount,mode==='add'?1:0);
   assert.deepEqual(row.afterFailure.ids,mode==='add'?['retained-original']:[]);
   await cdp.send('Storage.overrideQuotaForOrigin',{origin});overrideSet=false;
   row.reset=await cdp.send('Storage.getUsageAndQuota',{origin});assert.equal(row.reset.overrideActive,false);
   row.waitAfterResetMs=await settleQuota();
   row.effectiveBeforeRetry=await cdp.send('Storage.getUsageAndQuota',{origin});assert.equal(row.effectiveBeforeRetry.overrideActive,false);
   row.retry=await page.evaluate(async()=>{
    const {A,store,storage,target,sentinel,large,archive,before,otherBefore,fileHash,archiveHash,snapshot,operate}=window.fixture;
    store.close();const reopened=await A.AssetStore.open();
    try{
     const unchangedOnReopen=await snapshot(reopened,target)===before&&await snapshot(reopened,sentinel)===otherBefore;
     await operate(reopened);const after=await reopened.exportBackup(target);
     const expectedIds=archive?['retired-id',large.id]:['retained-original',large.id];
     const incoming=after.content.assets.find(a=>a.id===large.id);
     return {unchangedOnReopen,assetCount:after.content.assets.length,ids:[...after.content.usedIds].sort(),expectedIds:expectedIds.sort(),incomingHash:incoming?.sha256??null,incomingBytes:incoming?.size??null,sentinelUnchanged:await snapshot(reopened,sentinel)===otherBefore,sourceUnchanged:fileHash===await A.assetDigest(large.file)&&(!archive||archiveHash===await A.assetDigest(archive))};
    }finally{reopened.close();storage.close();}
   });
   assert.equal(row.retry.unchangedOnReopen,true);assert.equal(row.retry.assetCount,mode==='add'?2:1);assert.deepEqual(row.retry.ids,row.retry.expectedIds);assert.equal(row.retry.incomingHash,row.fixture.fileHash);assert.equal(row.retry.incomingBytes,row.fixture.bytes);assert.equal(row.retry.sentinelUnchanged,true);assert.equal(row.retry.sourceUnchanged,true);
   row.passed=true;
  }catch(e){row.error=String(e.stack||e);report.blockers.push({mode,error:row.error});}
  finally{
   if(overrideSet&&cdp){try{await cdp.send('Storage.overrideQuotaForOrigin',{origin});}catch(e){report.blockers.push({mode,error:'Quota reset: '+String(e)});}}
   if(ctx)await ctx.close();
  }
  report.checks.push(row);
 }
 report.sourceUnchanged=git('rev-parse','HEAD')===expected&&git('status','--porcelain')==='';
 report.completed=true;
 report.passed=report.checks.length===3&&report.checks.every(x=>x.passed)&&report.blockers.length===0&&report.external.length===0&&report.pageErrors.length===0&&report.sourceUnchanged;
}catch(e){report.blockers.push({setup:String(e.stack||e)});}
finally{if(browser)await browser.close();await writeFile(join(out,'art-storage-pressure.json'),JSON.stringify(report,null,2));}
if(!report.passed)throw Error('Storage pressure acceptance failed: '+JSON.stringify(report.blockers));
