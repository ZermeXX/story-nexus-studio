import {build} from 'esbuild';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {chromium} from 'playwright';

export async function runArtStoreCrashIntegration(){
 const report={passed:false,checks:[],blockers:[],external:[],crashes:[]};
 const url='http://127.0.0.1:4173/art-store-crash-integration';
 const record=(name,passed,detail)=>{report.checks.push({name,passed:!!passed,detail});if(!passed)report.blockers.push({name,detail});};
 let bundle;
 try{
  bundle=await build({stdin:{contents:`
   export {ART_OPFS_ENABLED,ArtOpfsBytes} from './src/components/art/artOpfsBytes';
   export {AssetStore} from './src/components/art/assetStore';
   export {ProjectStorage,openProjectDatabase} from './src/utils/projectStorage';
   export {createProject} from './src/design-system/projectRegistry';
   export {createAssetMetadata,assetDigest} from './src/components/art/assetMetadata';
  `,resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'iife',globalName:'CrashStore',platform:'browser',plugins:[{name:'isolated-test-gate',setup(build){build.onLoad({filter:/artOpfsBytes[.]ts$/},async args=>{
   const source=await readFile(args.path,'utf8'),marker='export const ART_OPFS_ENABLED:boolean=false;';
   if(source.split(marker).length!==2)throw Error('Default gate changed');
   report.testGateTransformCount=(report.testGateTransformCount??0)+1;
   return {contents:source.replace(marker,'export const ART_OPFS_ENABLED:boolean=true;'),loader:'ts',resolveDir:dirname(args.path)};
  });}}]});
  if(report.testGateTransformCount!==1)throw Error('Expected one test transform');
  const open=async profile=>{
   const ctx=await chromium.launchPersistentContext(profile,{serviceWorkers:'block'});
   await ctx.route('**/*',r=>{if(r.request().url()===url)return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Isolated AssetStore crash integration</title>'});report.external.push(r.request().url());return r.abort();});
   const page=ctx.pages()[0]??await ctx.newPage();await page.goto(url);await page.addScriptTag({content:bundle.outputFiles[0].text});
   return {ctx,page};
  };
  const seed=async page=>page.evaluate(async()=>{
   const A=window.CrashStore;if(!A.ART_OPFS_ENABLED)throw Error('Test gate');
   const storage=new A.ProjectStorage(await A.openProjectDatabase()),store=await A.AssetStore.open();
   const project=A.createProject('histoviva','Crash fixture');await storage.createProject(project);
   const c=document.createElement('canvas');c.width=640;c.height=360;const g=c.getContext('2d');g.fillStyle='#183950';g.fillRect(0,0,640,360);g.fillStyle='#e0ac45';g.fillRect(40,40,120,80);
   const file=new File([await new Promise(ok=>c.toBlob(ok,'image/png'))],'fixture.png',{type:'image/png'});
   const item={id:'fixture',file,category:'image',metadata:await A.createAssetMetadata(file)};
   await store.add(project,item);window.fixture={project,store,storage,item};
   return {project,sha256:item.metadata.sha256,bytes:file.size};
  });
  const audit=async(page,seed)=>page.evaluate(async seed=>{
   const A=window.CrashStore,store=await A.AssetStore.open(),root=await navigator.storage.getDirectory();
   try{
    const a=(await store.list(seed.project)).find(x=>x.id==='fixture'),files=[];
    try{const d=await(await root.getDirectoryHandle('nexus-art-mirror-v1')).getDirectoryHandle(seed.project.projectId);for await(const [name,h] of d.entries())files.push({name,kind:h.kind,size:h.kind==='file'?(await h.getFile()).size:null});}catch(e){if(e.name!=='NotFoundError')throw e;}
    return {originalRetained:!!a&&await A.assetDigest(a.file)===seed.sha256,journal:a?.opfsMirror??null,files,physicalBytes:files.reduce((n,f)=>n+(f.size??0),0)};
   }finally{store.close();}
  },seed);
  for(const stage of ['pending-before-write','pending-after-close','verified-after-commit','rollback-after-file-removal']){
   const profile=await mkdtemp(join(tmpdir(),'art-store-crash-'));let ctx;
   const evidence={stage};
   try{
    let opened=await open(profile);ctx=opened.ctx;let page=opened.page;
    const fixture=await seed(page);evidence.seed=fixture;
    await page.evaluate(async stage=>{
     const A=window.CrashStore,f=window.fixture;
     // Pause at actual method boundaries with a pending promise, never return from
     // the interrupted operation and never release the existing catalog lock.
     const pause=async()=>{window.crashCheckpoint=true;await new Promise(()=>{});};
     const proto=A.ArtOpfsBytes.prototype,originalStage=proto.stage,originalRollback=proto.rollback;
     if(stage==='pending-before-write')proto.stage=async()=>pause();
     if(stage==='pending-after-close')proto.stage=async function(...args){await originalStage.apply(this,args);await pause();};
     if(stage==='rollback-after-file-removal'){
      await f.store.stageOpfsMirror(f.project,'fixture');
      proto.rollback=async function(...args){await originalRollback.apply(this,args);await pause();};
      void f.store.rollbackOpfsMirror(f.project,'fixture').catch(e=>window.crashError=String(e));
     }else if(stage==='verified-after-commit'){
      await f.store.stageOpfsMirror(f.project,'fixture');window.crashCheckpoint=true;
     }else void f.store.stageOpfsMirror(f.project,'fixture').catch(e=>window.crashError=String(e));
    },stage);
    await page.waitForFunction(()=>window.crashCheckpoint||window.crashError,{},{timeout:15000});
    if(await page.evaluate(()=>window.crashError))throw Error(await page.evaluate(()=>window.crashError));
    evidence.before=await page.evaluate(async()=>{
     const f=window.fixture,a=(await f.store.list(f.project))[0];return {journal:a.opfsMirror,sha256:await window.CrashStore.assetDigest(a.file)};
    });
    const expectedState=stage==='verified-after-commit'?'verified':stage==='rollback-after-file-removal'?'rollback':'pending';
    if(evidence.before.journal?.state!==expectedState||evidence.before.sha256!==fixture.sha256)throw Error('Wrong crash checkpoint');
    const cdp=await ctx.newCDPSession(page),closed=new Promise(ok=>ctx.once('close',ok));let timer;
    try{await cdp.send('Browser.crash');}catch(e){evidence.crashCommand=String(e);}
    try{await Promise.race([closed,new Promise((_,no)=>{timer=setTimeout(()=>no(Error('Browser did not close')),15000);})]);}finally{clearTimeout(timer);}
    evidence.browserClosed=true;ctx=undefined;
    opened=await open(profile);ctx=opened.ctx;page=opened.page;
    evidence.first=await audit(page,fixture);evidence.second=await audit(page,fixture);
    const verified=stage==='verified-after-commit',expected=verified?fixture.bytes:0;
    const ok=[evidence.first,evidence.second].every(a=>a.originalRetained&&a.physicalBytes===expected&&a.files.length===(verified?1:0)&&(verified?a.journal?.state==='verified'&&a.files[0].name===a.journal.token+'.bin':a.journal===null));
    record('crash '+stage,ok,evidence);evidence.passed=ok;
   }catch(e){evidence.error=String(e);record('crash '+stage,false,evidence);}
   finally{try{await ctx?.close();}finally{await rm(profile,{recursive:true,force:true});evidence.profileRemoved=true;report.crashes.push(evidence);}}
  }
  const profile=await mkdtemp(join(tmpdir(),'art-store-reconcile-'));let ctx;
  try{
   const opened=await open(profile);ctx=opened.ctx;const page=opened.page,fixture=await seed(page);
   const results=await page.evaluate(async()=>{
    const A=window.CrashStore,f=window.fixture,root=await navigator.storage.getDirectory();
    await f.store.stageOpfsMirror(f.project,'fixture');
    const a=(await f.store.list(f.project))[0],m=a.opfsMirror;
    const dir=await(await root.getDirectoryHandle('nexus-art-mirror-v1')).getDirectoryHandle(f.project.projectId);
    const h=await dir.getFileHandle(m.token+'.bin');
    const size=(await h.getFile()).size;
    // Same-size corruption: must fail digest rather than only size validation.
    const w=await h.createWritable();await w.write(new Uint8Array(size));await w.close();
    let rejected=false;try{await new A.ArtOpfsBytes(root).read(f.project,a,m);}catch(e){rejected=String(e).includes('digest mismatch');}
    const extra=await dir.getFileHandle('unknown-fixture.bin',{create:true}),ew=await extra.createWritable();await ew.write(new Uint8Array(37));await ew.close();
    return {size,rejected,token:m.token};
   });
   record('same-size corruption rejected by adapter',results.rejected,results);
   const reopened=await audit(page,fixture);
   record('verified corrupt mirror reconciled on open',reopened.originalRetained&&reopened.journal===null&&reopened.files.every(f=>f.name!==results.token+'.bin'),reopened);
   record('unknown file preserved rather than blindly deleted',reopened.files.some(f=>f.name==='unknown-fixture.bin'&&f.size===37),reopened);
   const reconcile=await page.evaluate(async()=>{
    const A=window.CrashStore,f=window.fixture,root=await navigator.storage.getDirectory();
    const dir=await(await root.getDirectoryHandle('nexus-art-mirror-v1')).getDirectoryHandle(f.project.projectId);
    // Physical payload audit under existing lock. Unknown bytes must be reported,
    // not silently counted as zero; this is a diagnostic, not production accounting.
    return navigator.locks.request('nexus-art-catalog-write',async()=>{
     const items=await f.store.list(f.project);const reserved=items.reduce((n,a)=>n+(a.opfsMirror?.bytes??0),0);
     const files=[];for await(const [name,h] of dir.entries())if(h.kind==='file')files.push({name,bytes:(await h.getFile()).size});
     const physical=files.reduce((n,f)=>n+f.bytes,0);
     const known=new Set(items.filter(a=>a.opfsMirror).map(a=>a.opfsMirror.token+'.bin'));
     return {reserved,physical,unknownBytes:files.filter(f=>!known.has(f.name)).reduce((n,f)=>n+f.bytes,0),files};
    });
   });
   record('physical audit detects untracked bytes',reconcile.unknownBytes===37&&reconcile.physical===reconcile.files.reduce((n,f)=>n+f.bytes,0),reconcile);
   const quota=await page.evaluate(async()=>{
    const A=window.CrashStore,f=window.fixture,root=await navigator.storage.getDirectory();
    const dir=await(await root.getDirectoryHandle('nexus-art-mirror-v1')).getDirectoryHandle(f.project.projectId);
    const cap=128*1024*1024,unknown=37,original=f.item.file.size;
    // Without unknown bytes the proposed mirror fits exactly. With them it must fail.
    let left=cap-original*2;const fillers=[];
    let calls=0;const stage=A.ArtOpfsBytes.prototype.stage;
    try{
     while(left>0){
      const p=A.createProject('histoviva','Quota boundary fixture');await f.storage.createProject(p);
      const size=Math.min(32*1024*1024,left);
      await f.store.add(p,{id:'padding',file:new File([new Uint8Array(size)],'padding.png',{type:'image/png'}),category:'image'});
      fillers.push(p);left-=size;
     }
     A.ArtOpfsBytes.prototype.stage=async function(...args){calls++;return stage.apply(this,args);};
     let error;try{await f.store.stageOpfsMirror(f.project,'fixture');}catch(e){error=String(e);}
     const a=(await f.store.list(f.project))[0],unknownFile=await(await dir.getFileHandle('unknown-fixture.bin')).getFile();
     const denied=error?.includes('global quota')&&calls===0&&!a.opfsMirror&&await A.assetDigest(a.file)===f.item.metadata.sha256&&unknownFile.size===unknown;
     // Remove ONLY our explicitly created test filler; unknown OPFS remains.
     await f.store.clear(fillers[fillers.length-1]);
     await f.store.stageOpfsMirror(f.project,'fixture');
     const m=(await f.store.list(f.project))[0].opfsMirror;
     const accepted=m?.state==='verified'&&calls===1&&(await(await dir.getFileHandle(m.token+'.bin')).getFile()).size===original;
     await f.store.rollbackOpfsMirror(f.project,'fixture');
     return {denied,accepted,error,calls,cap,unknown,original,unknownRetained:(await(await dir.getFileHandle('unknown-fixture.bin')).getFile()).size===unknown};
    }finally{A.ArtOpfsBytes.prototype.stage=stage;for(const p of fillers)await f.store.clear(p);}
   });
   record('production physical unknown-byte accounting',quota.denied&&quota.accepted&&quota.unknownRetained,quota);
   const second=await ctx.newPage();await second.goto(url);await second.addScriptTag({content:bundle.outputFiles[0].text});
   await page.evaluate(async()=>{
    const A=window.CrashStore,f=window.fixture;
    await f.store.rollbackOpfsMirror(f.project,'fixture');
    await f.store.stageOpfsMirror(f.project,'fixture');
    window.deleteMirror=(await f.store.list(f.project))[0].opfsMirror;
   });
   const outcomes=await Promise.allSettled([
    page.evaluate(()=>window.fixture.store.remove(window.fixture.project,'fixture')),
    second.evaluate(async p=>{const store=await window.CrashStore.AssetStore.open();try{return (await store.list(p)).length;}finally{store.close();}},fixture.project)
   ]);
   const final=await audit(page,fixture);
   record('concurrent delete and recovery serialize',outcomes.every(x=>x.status==='fulfilled')&&!final.originalRetained&&final.journal===null&&final.files.length===1&&final.files[0].name==='unknown-fixture.bin',{outcomes,final});
   await page.evaluate(()=>{window.fixture.store.close();window.fixture.storage.close();});
  }finally{try{await ctx?.close();}finally{await rm(profile,{recursive:true,force:true});}}
  report.completed=true;
  report.passed=report.checks.length===10&&report.checks.every(c=>c.passed)&&report.blockers.length===0&&report.external.length===0;
 }catch(e){report.error=String(e);}
 finally{await writeFile('screenshots/art-opfs-store-crash.json',JSON.stringify(report,null,2));}
 if(!report.passed)throw Error('ArtStore crash integration gate: '+(report.error??report.blockers.map(b=>b.name).join(', ')));
}
