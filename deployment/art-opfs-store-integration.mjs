import {build} from 'esbuild';
import {readFile,writeFile} from 'node:fs/promises';

// Only this in-memory test bundle enables the dormant methods. No dist files are changed.
export async function runArtStoreMirrorIntegration(browser){
 const report={passed:false,checks:[],blockers:[],external:[]};
 const url='http://127.0.0.1:4173/art-store-mirror-integration';
 const ctx=await browser.newContext({serviceWorkers:'block'});
 try{
  const bundle=await build({stdin:{contents:`
   export {ART_OPFS_ENABLED,ArtOpfsBytes} from './src/components/art/artOpfsBytes';
   export {AssetStore,assetScope} from './src/components/art/assetStore';
   export {ProjectStorage,openProjectDatabase} from './src/utils/projectStorage';
   export {createProject} from './src/design-system/projectRegistry';
   export {createAssetMetadata,assetDigest} from './src/components/art/assetMetadata';
  `,resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'iife',globalName:'StoreFixture',platform:'browser',plugins:[{name:'isolated-test-gate',setup(build){build.onLoad({filter:/artOpfsBytes[.]ts$/},async args=>{
   const source=await readFile(args.path,'utf8'),marker='export const ART_OPFS_ENABLED:boolean=false;';
   if(source.split(marker).length!==2)throw Error('Default gate changed');
   report.testGateTransformCount=(report.testGateTransformCount??0)+1;
   return {contents:source.replace(marker,'export const ART_OPFS_ENABLED:boolean=true;'),loader:'ts',resolveDir:args.path.slice(0,args.path.lastIndexOf('/'))};
  });}}]});
  if(report.testGateTransformCount!==1)throw Error('Expected exactly one isolated gate transformation, got '+(report.testGateTransformCount??0));
  await ctx.route('**/*',r=>{if(r.request().url()===url)return r.fulfill({contentType:'text/html',body:'<!doctype html><title>ArtStore isolated integration</title>'});report.external.push(r.request().url());return r.abort();});
  const page=await ctx.newPage();await page.goto(url);await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.exposeFunction('recordArtStoreCheck',x=>report.checks.push(x));
  await page.exposeFunction('recordArtStoreBlocker',x=>report.blockers.push(x));
  await page.evaluate(async()=>{
   const A=window.StoreFixture;
   const check=async(name,ok)=>{await window.recordArtStoreCheck({name,passed:!!ok});if(!ok)throw Error(name);};
   const observe=async(name,ok,detail)=>{await window.recordArtStoreCheck({name,passed:!!ok,detail});if(!ok)await window.recordArtStoreBlocker({name,detail});};
   const reject=async(fn,expected)=>{try{await fn();return false;}catch(e){return String(e).includes(expected);}};
   await check('test-only gate enabled',A.ART_OPFS_ENABLED===true);
   const root=await navigator.storage.getDirectory(),storage=new A.ProjectStorage(await A.openProjectDatabase());
   let store=await A.AssetStore.open();
   const p=A.createProject('histoviva','Isolated mirror integration');
   await storage.createProject(p);
   const c=document.createElement('canvas');c.width=640;c.height=360;const g=c.getContext('2d');g.fillStyle='#214357';g.fillRect(0,0,640,360);
   const blob=await new Promise(ok=>c.toBlob(ok,'image/png')),file=new File([blob],'fixture.png',{type:'image/png'});
   const make=async id=>({id,file,category:'image',metadata:await A.createAssetMetadata(file)});
   const get=async(p,id)=>(await store.list(p)).find(a=>a.id===id);
   const exists=async(p,m)=>{try{const dir=await(await root.getDirectoryHandle('nexus-art-mirror-v1')).getDirectoryHandle(p.projectId);await dir.getFileHandle(m.token+'.bin');return true;}catch(e){if(e.name==='NotFoundError')return false;throw e;}};
   const retained=async a=>!!a&&await A.assetDigest(a.file)===a.metadata.sha256;
   const originalStage=A.ArtOpfsBytes.prototype.stage;
   try{
    await store.add(p,await make('first'));
    await store.stageOpfsMirror(p,'first');
    let a=await get(p,'first'),m=a.opfsMirror;
    await check('verified journal in existing catalog',m?.state==='verified'&&await exists(p,m)&&await retained(a));
    store.close();store=await A.AssetStore.open();
    a=await get(p,'first');
    await check('journal survives reopen',a.opfsMirror?.token===m.token&&await retained(a));
    await check('stale revision refused',await reject(()=>store.stageOpfsMirror({...p,revision:p.revision+1},'first'),'Project revision conflict'));
    await store.rollbackOpfsMirror(p,'first');await store.rollbackOpfsMirror(p,'first');
    a=await get(p,'first');await check('explicit rollback twice',!a.opfsMirror&&!await exists(p,m)&&await retained(a));
    await store.add(p,await make('failed'));
    A.ArtOpfsBytes.prototype.stage=async()=>{throw Error('injected write failure');};
    await check('injected failure propagated',await reject(()=>store.stageOpfsMirror(p,'failed'),'injected write failure'));
    A.ArtOpfsBytes.prototype.stage=originalStage;
    a=await get(p,'failed');await check('pending journal and original survive failure',a.opfsMirror?.state==='pending'&&await retained(a));
    store.close();store=await A.AssetStore.open();
    a=await get(p,'failed');
    await observe('automatic pending recovery',!a.opfsMirror&&await retained(a),'Pending state must be reconciled on reopen without removing original');
    if(a.opfsMirror)await store.rollbackOpfsMirror(p,'failed');
    await store.add(p,await make('deleted'));await store.stageOpfsMirror(p,'deleted');m=(await get(p,'deleted')).opfsMirror;
    await store.remove(p,'deleted');
    await observe('asset deletion cleans mirror',!await exists(p,m),'Removing catalog row must not strand mirror bytes');
    // Use a fresh project for archive/delete to exercise the real lifecycle.
    const archivedProject=A.createProject('histoviva','Archive fixture');await storage.createProject(archivedProject);
    await store.add(archivedProject,await make('archived'));await store.stageOpfsMirror(archivedProject,'archived');
    m=(await get(archivedProject,'archived')).opfsMirror;
    const archived=await storage.archiveProject(archivedProject.workspaceId,archivedProject.projectId,archivedProject.revision);
    const snapshot=await store.lifecycleSnapshot(archived);
    await check('archive retains original and mirror',snapshot.length===1&&await retained(snapshot[0])&&await exists(archived,m));
    await store.deleteArchivedWithArt(archived,archived.name);
    await observe('archived deletion cleans mirror',!await exists(archived,m),'Archived deletion journal must cover OPFS bytes before catalog removal');
    // Revision changes while OPFS stage is underway; use the real project transaction.
    await store.add(p,await make('conflict'));
    let newer;
    A.ArtOpfsBytes.prototype.stage=async function(...args){await originalStage.apply(this,args);newer=await storage.saveProject({...p,name:'Revision changed'},p.revision);};
    await check('post-write revision conflict refused',await reject(()=>store.stageOpfsMirror(p,'conflict'),'Project revision conflict'));
    A.ArtOpfsBytes.prototype.stage=originalStage;
    a=await get(newer,'conflict');
    await observe('revision conflict compensated',!a.opfsMirror&&await retained(a),'Failed operation must roll back journal and mirror, or explicitly retain recoverable pending journal');
    if(a.opfsMirror)await store.rollbackOpfsMirror(newer,'conflict');
    // Test origin quota refusal without changing application limits.
    await store.add(newer,await make('quota'));
    // Real catalog quota test: fill the logical byte budget using legitimate File
    // sizes in disposable projects, then reserve a mirror. No limit override.
    const cap=128*1024*1024;
    const used=(await store.list(newer)).reduce((n,a)=>n+a.file.size+(a.thumbnail?.length??0)*2,0);
    const padding=cap-used-file.size+1;
    const fillers=[];
    let remaining=padding;
    while(remaining>0){
     const owner=A.createProject('histoviva','Quota filler');await storage.createProject(owner);
     const size=Math.min(32*1024*1024,remaining);
     // Legacy fixture has no metadata; the existing store accepts legacy Files.
     await store.add(owner,{id:'padding',file:new File([new Uint8Array(size)],'padding.png',{type:'image/png'}),category:'image'});
     fillers.push(owner);remaining-=size;
    }
    let stageCalls=0;
    A.ArtOpfsBytes.prototype.stage=async function(...args){stageCalls++;return originalStage.apply(this,args);};
    try{
     await check('physical reservation refuses before OPFS write',await reject(()=>store.stageOpfsMirror(newer,'quota'),'global quota')&&stageCalls===0);
     const q=await get(newer,'quota');
     await check('failed reservation leaves no journal',!q.opfsMirror&&await retained(q));
     await store.clear(fillers[fillers.length-1]);
     await store.stageOpfsMirror(newer,'quota');
     const qm=(await get(newer,'quota')).opfsMirror;
     await check('reservation succeeds after freeing quota',qm?.state==='verified'&&await exists(newer,qm));
     await store.rollbackOpfsMirror(newer,'quota');
     await check('reservation rollback releases journal and file',!(await get(newer,'quota')).opfsMirror&&!await exists(newer,qm));
    }finally{A.ArtOpfsBytes.prototype.stage=originalStage;for(const owner of fillers)await store.clear(owner);}

    await window.recordArtStoreCheck({name:'quota fixture prepared',passed:true});
    window.artQuotaFixture={project:newer,store,storage,root,retained,get,exists};
   }finally{A.ArtOpfsBytes.prototype.stage=originalStage;}
  });
  const cdp=await ctx.newCDPSession(page);
  await cdp.send('Storage.overrideQuotaForOrigin',{origin:new URL(url).origin,quotaSize:1});
  try{
   await page.evaluate(async()=>{
    const f=window.artQuotaFixture;let error;
    try{await f.store.stageOpfsMirror(f.project,'quota');}catch(e){error={name:e.name,message:String(e)};}
    await window.recordArtStoreCheck({name:'browser quota refusal',passed:error?.name==='QuotaExceededError',detail:error??'Unexpected success'});
    if(error?.name!=='QuotaExceededError')await window.recordArtStoreBlocker({name:'browser quota refusal',detail:error??'Unexpected success'});
   });
  }finally{await cdp.send('Storage.overrideQuotaForOrigin',{origin:new URL(url).origin});await cdp.detach();}
  await page.evaluate(async()=>{
   const f=window.artQuotaFixture,a=await f.get(f.project,'quota'),ok=await f.retained(a);
   await window.recordArtStoreCheck({name:'quota original retained',passed:ok});
   if(!ok)throw Error('Quota lost original');
   if(a.opfsMirror)await f.store.rollbackOpfsMirror(f.project,'quota');
   // Application reservation gate is exercised above at the unchanged global cap.
   f.store.close();f.storage.close();
  });
  report.completed=true;
  report.passed=report.checks.length>0&&report.checks.every(c=>c.passed)&&report.blockers.length===0&&report.external.length===0;
 }catch(e){report.error=String(e);}
 finally{await ctx.close();await writeFile('screenshots/art-opfs-store-integration.json',JSON.stringify(report,null,2));}
 // Mandatory activation gate. Known incomplete lifecycle must not be mistaken for acceptance.
 if(!report.passed)throw Error('ArtStore integration gate: '+(report.error??report.blockers.map(x=>x.name).join(', ')));
}
