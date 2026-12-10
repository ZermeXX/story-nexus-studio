import {build} from 'esbuild';
import {readFile,writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';

export async function runArtStoreRollbackFaults(browser){
 const report={passed:false,checks:[],blockers:[],external:[]};
 const url='http://127.0.0.1:4173/art-store-rollback-faults';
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
  const names=['abort rollback journal','abort rollback finalization','delete failure before removal','delete failure after removal'];
  for(const name of names){
   const ctx=await browser.newContext({serviceWorkers:'block'});let detail,passed=false;
   try{
    await ctx.route('**/*',r=>{if(r.request().url()===url)return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Rollback fault fixture</title>'});report.external.push(r.request().url());return r.abort();});
    const page=await ctx.newPage();await page.goto(url);await page.addScriptTag({content:bundle.outputFiles[0].text});
    detail=await page.evaluate(async name=>{
     const A=window.QuotaFixture;if(!A.ART_OPFS_ENABLED)throw Error('Test gate');
     const storage=new A.ProjectStorage(await A.openProjectDatabase()),store=await A.AssetStore.open();
     const p=A.createProject('histoviva','Rollback fault fixture');await storage.createProject(p);
     const c=document.createElement('canvas');c.width=640;c.height=360;c.getContext('2d').fillRect(0,0,640,360);
     const file=new File([await new Promise(ok=>c.toBlob(ok,'image/png'))],'fixture.png',{type:'image/png'});
     const item={id:'fixture',file,category:'image',metadata:await A.createAssetMetadata(file)};
     const put=IDBObjectStore.prototype.put,remove=FileSystemDirectoryHandle.prototype.removeEntry;
     let hits=0,deleteCalls=0;
     try{
      await store.add(p,item);await store.stageOpfsMirror(p,item.id);
      const get=async()=> (await store.list(p))[0];
      const m=(await get()).opfsMirror;
      if(m?.state!=='verified')throw Error('Fixture not verified');
      const root=await navigator.storage.getDirectory(),dir=await(await root.getDirectoryHandle('nexus-art-mirror-v1')).getDirectoryHandle(p.projectId);
      const unknown=await dir.getFileHandle('unknown-fixture.bin',{create:true}),w=await unknown.createWritable();await w.write(new Uint8Array(37));await w.close();
      const unknownHash=await A.assetDigest(await unknown.getFile());
      const snapshot=async()=>{
       const a=await get(),files=[];for await(const [n,h] of dir.entries())if(h.kind==='file')files.push({name:n,size:(await h.getFile()).size});
       files.sort((a,b)=>a.name.localeCompare(b.name));
       return {state:a.opfsMirror?.state??null,token:a.opfsMirror?.token??null,reserved:a.opfsMirror?.bytes??0,original:await A.assetDigest(a.file),metadata:JSON.stringify(a.metadata),unknown:await A.assetDigest(await unknown.getFile()),files};
      };
      const before=await snapshot();
      IDBObjectStore.prototype.put=function(value,key){
       const result=put.call(this,value,key);
       if(this.name==='catalogs'&&Array.isArray(value)&&value.length===1&&value[0].id===item.id){
        const state=value[0].opfsMirror?.state;
        if((name==='abort rollback journal'&&state==='rollback')||(name==='abort rollback finalization'&&!state)){
         hits++;this.transaction.abort();
        }
       }
       return result;
      };
      FileSystemDirectoryHandle.prototype.removeEntry=async function(n,...args){
       if(n===m.token+'.bin'){
        deleteCalls++;
        if(name==='delete failure before removal'){hits++;throw new DOMException('Injected deletion failure','NotAllowedError');}
        if(name==='delete failure after removal'){await remove.call(this,n,...args);hits++;throw new DOMException('Injected post-delete failure','NotReadableError');}
       }
       return remove.call(this,n,...args);
      };
      let error;
      try{await store.rollbackOpfsMirror(p,item.id);}catch(e){error={name:e.name,message:String(e)};}
      finally{IDBObjectStore.prototype.put=put;FileSystemDirectoryHandle.prototype.removeEntry=remove;}
      const interrupted=await snapshot();
      const initialAbort=name==='abort rollback journal',fileRetained=initialAbort||name==='delete failure before removal';
      const integrity=s=>s.original===item.metadata.sha256&&s.metadata===before.metadata&&s.unknown===unknownHash;
      const intermediate=integrity(interrupted)&&interrupted.state===(initialAbort?'verified':'rollback')&&interrupted.token===m.token&&interrupted.reserved===file.size&&interrupted.files.some(f=>f.name===m.token+'.bin')===fileRetained;
      // Retry the explicit request if the first journal never committed. Otherwise
      // reopen to exercise automatic recovery of the durable rollback journal.
      if(initialAbort)await store.rollbackOpfsMirror(p,item.id);
      const reopened=await A.AssetStore.open();reopened.close();
      const after=await snapshot();
      const again=await A.AssetStore.open();again.close();const second=await snapshot();
      const expectedError=name==='delete failure before removal'?'NotAllowedError':name==='delete failure after removal'?'NotReadableError':null;
      const errorOK=expectedError?error?.name===expectedError:!!error&&/abort/i.test(error.message);
      return {passed:hits===1&&errorOK&&deleteCalls===(initialAbort?0:1)&&intermediate&&integrity(after)&&after.state===null&&after.reserved===0&&after.files.length===1&&after.files[0].name==='unknown-fixture.bin'&&after.files[0].size===37&&JSON.stringify(after)===JSON.stringify(second),error,hits,deleteCalls,before,interrupted,after,second};
     }finally{IDBObjectStore.prototype.put=put;FileSystemDirectoryHandle.prototype.removeEntry=remove;store.close();storage.close();}
    },name);
    passed=detail.passed===true;
   }catch(e){detail={error:String(e)};}
   finally{await ctx.close();}
   report.checks.push({name,passed,detail});if(!passed)report.blockers.push({name,detail});
  }
  report.completed=true;
  report.passed=report.checks.length===names.length&&report.checks.every(c=>c.passed)&&report.blockers.length===0&&report.external.length===0;
 }catch(e){report.error=String(e);}
 finally{await writeFile('screenshots/art-opfs-store-rollback-faults.json',JSON.stringify(report,null,2));}
 if(!report.passed)throw Error('ArtStore rollback fault gate: '+(report.error??report.blockers.map(b=>b.name).join(', ')));
}
