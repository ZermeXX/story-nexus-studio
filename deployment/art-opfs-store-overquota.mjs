import {build} from 'esbuild';
import {readFile,writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';

export async function runArtStoreOverQuota(browser){
 const report={passed:false,checks:[],blockers:[],external:[]};
 const url='http://127.0.0.1:4173/art-store-overquota';
 try{
  const bundle=await build({stdin:{contents:`
   export {ART_OPFS_ENABLED,ArtOpfsBytes} from './src/components/art/artOpfsBytes';
   export {AssetStore} from './src/components/art/assetStore';
   export {ProjectStorage,openProjectDatabase} from './src/utils/projectStorage';
   export {createProject} from './src/design-system/projectRegistry';
   export {createAssetMetadata,assetDigest} from './src/components/art/assetMetadata';
  `,resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'iife',globalName:'QuotaFixture',platform:'browser',plugins:[{name:'isolated-test-gate',setup(build){build.onLoad({filter:/artOpfsBytes[.]ts$/},async args=>{
   const source=await readFile(args.path,'utf8'),marker='export const ART_OPFS_ENABLED:boolean=false;';
   if(source.split(marker).length!==2)throw Error('Default gate changed');
   report.testGateTransformCount=(report.testGateTransformCount??0)+1;
   return {contents:source.replace(marker,'export const ART_OPFS_ENABLED:boolean=true;'),loader:'ts',resolveDir:dirname(args.path)};
  });}}]});
  if(report.testGateTransformCount!==1)throw Error('Expected one test transform');
  const names=['missing verified','oversized verified','access denied','transient read error','nested unknown quota','over-cap explicit rollback','over-cap missing recovery','over-cap corrupt recovery','over-cap pending recovery'];
  for(const name of names){
   const ctx=await browser.newContext({serviceWorkers:'block'});
   let detail,passed=false;
   try{
    await ctx.route('**/*',r=>{if(r.request().url()===url)return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Isolated over-quota fixture</title>'});report.external.push(r.request().url());return r.abort();});
    const page=await ctx.newPage();await page.goto(url);await page.addScriptTag({content:bundle.outputFiles[0].text});
    detail=await page.evaluate(async name=>{
     const A=window.QuotaFixture;if(!A.ART_OPFS_ENABLED)throw Error('Test gate');
     const storage=new A.ProjectStorage(await A.openProjectDatabase()),store=await A.AssetStore.open();
     const project=A.createProject('histoviva','Over-quota fixture');await storage.createProject(project);
     const c=document.createElement('canvas');c.width=640;c.height=360;const g=c.getContext('2d');g.fillStyle='#183950';g.fillRect(0,0,640,360);
     const file=new File([await new Promise(ok=>c.toBlob(ok,'image/png'))],'fixture.png',{type:'image/png'});
     const item={id:'fixture',file,category:'image',metadata:await A.createAssetMetadata(file)};
     const cap=128*1024*1024,bytes=file.size,root=await navigator.storage.getDirectory();
     const proto=A.ArtOpfsBytes.prototype,stage=proto.stage,read=proto.read;
     const get=async()=> (await store.list(project))[0];
     const retained=async()=>{const a=await get();return !!a&&await A.assetDigest(a.file)===item.metadata.sha256;};
     const write=async(dir,n,size)=>{const h=await dir.getFileHandle(n,{create:true}),w=await h.createWritable();await w.write(new Uint8Array(size));await w.close();};
     const open=async()=>{try{const s=await A.AssetStore.open();s.close();return null;}catch(e){return {name:e.name,message:String(e)};}};
     const fillers=[];
     const fill=async size=>{while(size>0){const p=A.createProject('histoviva','Quota padding');await storage.createProject(p);const n=Math.min(size,32*1024*1024);await store.add(p,{id:'padding',file:new File([new Uint8Array(n)],'padding.png',{type:'image/png'}),category:'image'});fillers.push(p);size-=n;}};
     try{
      await store.add(project,item);
      if(name==='over-cap pending recovery'){
       proto.stage=async()=>{throw Error('fixture interrupted before write');};
       let interrupted=false;try{await store.stageOpfsMirror(project,item.id);}catch(e){interrupted=String(e).includes('fixture interrupted before write');}
       proto.stage=stage;if(!interrupted)throw Error('Pending fixture not reached');
      }else if(name!=='nested unknown quota')await store.stageOpfsMirror(project,item.id);
      const m=(await get()).opfsMirror;
      const ns=await root.getDirectoryHandle('nexus-art-mirror-v1',{create:true}),dir=await ns.getDirectoryHandle(project.projectId,{create:true});
      const nested=await(await dir.getDirectoryHandle('nested',{create:true})).getDirectoryHandle('deeper',{create:true});
      const unknown='unknown-fixture.bin',unknownSize=37;
      const unknownDigest=await A.assetDigest(new Blob([new Uint8Array(unknownSize)]));
      const unknownOK=async()=>{const b=await(await nested.getFileHandle(unknown)).getFile();return b.size===unknownSize&&await A.assetDigest(b)===unknownDigest;};
      const exists=async()=>{if(!m)return false;try{await dir.getFileHandle(m.token+'.bin');return true;}catch(e){if(e.name==='NotFoundError')return false;throw e;}};
      const initialState=m?.state??null;
      if(name==='nested unknown quota'){
       await fill(cap-2*bytes);await write(nested,unknown,unknownSize);
       let calls=0;proto.stage=async function(...args){calls++;return stage.apply(this,args);};
       let error;try{await store.stageOpfsMirror(project,item.id);}catch(e){error=String(e);}
       const refused=error?.includes('global quota')&&calls===0&&!(await get()).opfsMirror;
       await store.clear(fillers.pop());
       await store.stageOpfsMirror(project,item.id);
       const accepted=(await get()).opfsMirror?.state==='verified'&&calls===1;
       await store.rollbackOpfsMirror(project,item.id);
       return {passed:refused&&accepted&&await retained()&&await unknownOK(),refused,accepted,error,calls,cap,bytes,unknownSize};
      }
      if(!m)throw Error('Missing fixture journal');
      if(name.startsWith('over-cap'))await fill(cap-2*bytes);
      await write(nested,unknown,unknownSize);
      if(name==='missing verified'||name==='over-cap missing recovery')await dir.removeEntry(m.token+'.bin');
      if(name==='oversized verified')await write(dir,m.token+'.bin',bytes+19);
      if(name==='over-cap corrupt recovery')await write(dir,m.token+'.bin',bytes);
      if(name==='access denied'||name==='transient read error'){
       const expected=name==='access denied'?'NotAllowedError':'NotReadableError';
       proto.read=async()=>{throw new DOMException('Injected test read failure',expected);};
       const error=await open();proto.read=read;
       const unchanged=(await get()).opfsMirror?.token===m.token&&await exists();
       const retry=await open();
       return {passed:error?.name===expected&&unchanged&&!retry&&(await get()).opfsMirror?.state==='verified'&&await retained()&&await unknownOK(),error,unchanged,retry,initialState,injected:true};
      }
      // Ordinary writes must remain blocked even when rollback is allowed.
      let ordinaryDenied=null,ordinaryError=null;
      if(name.startsWith('over-cap')){
       try{await store.add(project,{...item,id:'forbidden-extra'});ordinaryDenied=false;}
       catch(e){ordinaryError=String(e);ordinaryDenied=ordinaryError.includes('global quota');}
      }
      let error;
      if(name==='over-cap explicit rollback'){try{await store.rollbackOpfsMirror(project,item.id);}catch(e){error={name:e.name,message:String(e)};}}
      else error=await open();
      const after=await get(),originalRetained=await retained(),unknownRetained=await unknownOK(),mirrorExists=await exists();
      let second=null;
      if(!error)second=await open();
      const noExtra=!(await store.list(project)).some(a=>a.id==='forbidden-extra');
      let restageDenied=null,restageError=null,stageCalls=0;
      if(name.startsWith('over-cap')&&!error){
       proto.stage=async function(...args){stageCalls++;return stage.apply(this,args);};
       try{await store.stageOpfsMirror(project,item.id);restageDenied=false;}catch(e){restageError=String(e);restageDenied=restageError.includes('global quota');}
       proto.stage=stage;
      }
      const final=await get();
      const guarded=!name.startsWith('over-cap')||(ordinaryDenied===true&&noExtra&&restageDenied===true&&stageCalls===0&&!final.opfsMirror);
      return {passed:!error&&!second&&!after.opfsMirror&&!mirrorExists&&originalRetained&&unknownRetained&&guarded,error,second,initialState,afterState:after.opfsMirror?.state??null,mirrorExists,originalRetained,unknownRetained,ordinaryDenied,ordinaryError,noExtra,restageDenied,restageError,stageCalls,cap,bytes,unknownSize};
     }finally{proto.stage=stage;proto.read=read;store.close();storage.close();}
    },name);
    passed=detail.passed===true;
   }catch(e){detail={error:String(e)};}
   finally{await ctx.close();}
   report.checks.push({name,passed,detail});if(!passed)report.blockers.push({name,detail});
  }
  report.completed=true;
  report.passed=report.checks.length===names.length&&report.checks.every(c=>c.passed)&&report.external.length===0;
 }catch(e){report.error=String(e);}
 finally{await writeFile('screenshots/art-opfs-store-overquota.json',JSON.stringify(report,null,2));}
 if(!report.passed)throw Error('ArtStore over-quota gate: '+(report.error??report.blockers.map(b=>b.name).join(', ')));
}
