import {build} from 'esbuild';
import {writeFile} from 'node:fs/promises';
export async function runArtBinaryRestore(browser){
 const report={passed:false,checks:[],blockers:[],external:[],measurements:[],measurement:'Full restore from binary Blob through V1 bridge or native API; elapsed performance.now; CDP sampled V8 heap, not RSS or true peak'};
 try{
 const bundle=await build({stdin:{contents:`
 export {AssetStore} from './src/components/art/assetStore';
 export {createArtBinaryPilot,readArtBinaryPilot} from './src/components/art/artBinaryPilot';
 export {createArtBackup} from './src/components/art/artBackup';
 export {createAssetMetadata,assetDigest} from './src/components/art/assetMetadata';
 export {ProjectStorage,openProjectDatabase} from './src/utils/projectStorage';
 export {createProject} from './src/design-system/projectRegistry';
 export {ART_OPFS_ENABLED} from './src/components/art/artOpfsBytes';
 `,resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'iife',globalName:'RestoreFixture',platform:'browser'});
 async function context(fn){
 const ctx=await browser.newContext({serviceWorkers:'block'});
 try{const url='http://127.0.0.1:4173/art-binary-restore';
 await ctx.route('**/*',r=>{if(r.request().url()===url)return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Restore fixture</title>'});report.external.push(r.request().url());return r.abort();});
 const page=await ctx.newPage();await page.goto(url);await page.addScriptTag({content:bundle.outputFiles[0].text});return await fn(page,ctx);
 }finally{await ctx.close();}
 }
 async function setup(page,count){return page.evaluate(async count=>{
 const A=window.RestoreFixture,p=A.createProject('histoviva','Binary restore fixture'),storage=new A.ProjectStorage(await A.openProjectDatabase()),store=await A.AssetStore.open();await storage.createProject(p);
 const items=[],c=document.createElement('canvas');c.width=1024;c.height=1024;const g=c.getContext('2d');
 for(let i=0;i<count;i++){const pixels=g.createImageData(1024,1024);let x=i+12345;for(let j=0;j<pixels.data.length;j+=4){x^=x<<13;x^=x>>>17;x^=x<<5;pixels.data[j]=x&255;pixels.data[j+1]=(x>>>8)&255;pixels.data[j+2]=(x>>>16)&255;pixels.data[j+3]=255;}g.putImageData(pixels,0,0);const file=new File([await new Promise(ok=>c.toBlob(ok,'image/png'))],i+'.png',{type:'image/png',lastModified:1700000000000});items.push({id:'asset-'+i,file,category:'image',metadata:await A.createAssetMetadata(file)});}
 const ids=['retired',...items.map(a=>a.id)],archive=await A.createArtBinaryPilot(p,items,ids);
 window.fixture={A,p,storage,store,items,ids,archive,hash:await A.assetDigest(archive)};
 return {bytes:items.reduce((n,a)=>n+a.file.size,0),archiveBytes:archive.size,hashes:items.map(a=>a.metadata.sha256)};
 },count);}
 const names=['native roundtrip','authorization denied','stale revision','wrong owner','corrupted archive','repeat restore','concurrent restore','transaction authorization abort'];
 for(const name of names){
 let row={name,passed:false};
 try{row={name,...await context(async page=>{await setup(page,1);return page.evaluate(async name=>{
 const {A,p,storage,store,items,ids,archive,hash}=window.fixture;
 const refusal=async(fn,pattern)=>{try{await fn();return false;}catch(e){return pattern.test(String(e));}};
 const snapshot=async()=>{const b=await store.exportBackup(p);return JSON.stringify(b);};
 const empty=async()=>{const b=await store.exportBackup(p);return b.content.assets.length===0&&b.content.usedIds.length===0;};
 const valid=async()=>{const b=await store.exportBackup(p),expected=await A.createArtBackup(p,items,ids);return b.content.assets.length===items.length&&JSON.stringify(b.content.assets)===JSON.stringify(expected.content.assets)&&JSON.stringify([...b.content.usedIds].sort())===JSON.stringify([...ids].sort());};
 const run=()=>store.restoreBinaryBackup(p,archive,()=>true);let passed=false,detail={};
 if(name==='native roundtrip'){await run();passed=await valid();}
 if(name==='authorization denied'){passed=await refusal(()=>store.restoreBinaryBackup(p,archive,()=>false),/Project revision conflict/)&&await empty();}
 if(name==='stale revision'){passed=await refusal(()=>store.restoreBinaryBackup({...p,revision:p.revision+1},archive,()=>true),/Project revision conflict/)&&await empty();}
 if(name==='wrong owner'){const other=A.createProject('histoviva','Other');await storage.createProject(other);passed=await refusal(()=>store.restoreBinaryBackup(other,archive,()=>true),/ownership mismatch/)&&await empty()&&(await store.list(other)).length===0;}
 if(name==='corrupted archive'){const bad=new Blob([archive.slice(0,-1)]);passed=await refusal(()=>store.restoreBinaryBackup(p,bad,()=>true),/payload length/)&&await empty();}
 if(name==='repeat restore'){await run();const before=await snapshot();passed=await refusal(run,/Restore requires unused catalog/)&&before===await snapshot()&&await valid();}
 if(name==='concurrent restore'){const second=await A.AssetStore.open();try{const results=await Promise.allSettled([run(),second.restoreBinaryBackup(p,archive,()=>true)]);detail.results=results.map(x=>x.status==='fulfilled'?'fulfilled':String(x.reason));passed=results.filter(x=>x.status==='fulfilled').length===1&&results.some(x=>x.status==='rejected'&&/Restore requires unused catalog/.test(String(x.reason)))&&await valid();}finally{second.close();}}
 if(name==='transaction authorization abort'){let calls=0;passed=await refusal(()=>store.restoreBinaryBackup(p,archive,()=>++calls<=3),/Authorization expired/)&&await empty();detail.calls=calls;}
 const sourceUnchanged=hash===await A.assetDigest(archive)&&JSON.stringify(await Promise.all(items.map(a=>A.assetDigest(a.file))))===JSON.stringify(items.map(a=>a.metadata.sha256));
 store.close();storage.close();return {passed:passed&&sourceUnchanged&&A.ART_OPFS_ENABLED===false,sourceUnchanged,...detail};
 },name);})};}catch(e){row.error=String(e);}
 report.checks.push(row);if(!row.passed)report.blockers.push(row);
 }
 for(const count of [1,4,7])for(let repeat=0;repeat<3;repeat++)for(const mode of (repeat%2?['native','bridge']:['bridge','native'])){
 const row={count,repeat,mode,passed:false};
 try{await context(async(page,ctx)=>{
 row.fixture=await setup(page,count);const cdp=await ctx.newCDPSession(page);await cdp.send('HeapProfiler.collectGarbage');const start=await cdp.send('Runtime.getHeapUsage'),samples=[start];let active=true;
 const poll=(async()=>{while(active){await new Promise(ok=>setTimeout(ok,20));if(active)samples.push(await cdp.send('Runtime.getHeapUsage'));}})();
 try{row.result=await page.evaluate(async mode=>{const {A,p,store,archive,items,ids,hash}=window.fixture;const t=performance.now();if(mode==='native')await store.restoreBinaryBackup(p,archive,()=>true);else{const d=await A.readArtBinaryPilot(archive,p);const b=await A.createArtBackup(p,d.items,d.usedIds);await store.restoreBackup(p,new Blob([JSON.stringify(b)]),()=>true);}const ms=performance.now()-t;const b=await store.exportBackup(p);return {ms,hashes:b.content.assets.map(a=>a.sha256),ids:b.content.usedIds,sourceUnchanged:hash===await A.assetDigest(archive),expectedIds:ids};},mode);}finally{active=false;await poll;}
 samples.push(await cdp.send('Runtime.getHeapUsage'));row.maxObservedUsedSize=Math.max(...samples.map(x=>x.usedSize));row.maxObservedBackingStorageSize=samples.every(x=>typeof x.backingStorageSize==='number')?Math.max(...samples.map(x=>x.backingStorageSize)):null;row.samples=samples.length;
 row.passed=row.fixture.bytes<=32*1024*1024&&row.result.sourceUnchanged&&JSON.stringify(row.result.hashes)===JSON.stringify(row.fixture.hashes)&&JSON.stringify([...row.result.ids].sort())===JSON.stringify([...row.result.expectedIds].sort());
 });}catch(e){row.error=String(e);}
 report.measurements.push(row);if(!row.passed)report.blockers.push(row);
 }
 report.completed=true;report.passed=report.checks.length===8&&report.measurements.length===18&&report.blockers.length===0&&report.external.length===0;
 }catch(e){report.error=String(e);}finally{await writeFile('screenshots/art-binary-restore.json',JSON.stringify(report,null,2));}
 if(!report.passed)throw Error('Native restore acceptance failed: '+(report.error??JSON.stringify(report.blockers)));
}
