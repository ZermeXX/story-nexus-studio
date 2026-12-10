import {build} from 'esbuild';
import {writeFile} from 'node:fs/promises';

export async function runArtMirrorPilot(browser){
 const report={passed:false,external:[],checks:[]};
 const url='http://127.0.0.1:4173/art-mirror-pilot';
 const ctx=await browser.newContext({serviceWorkers:'block'});
 try{
  const bundle=await build({stdin:{contents:`
   export {ART_OPFS_ENABLED,ArtOpfsBytes,prepareArtMirror} from './src/components/art/artOpfsBytes';
   export {AssetStore} from './src/components/art/assetStore';
   export {createProject} from './src/design-system/projectRegistry';
   export {createAssetMetadata,assetDigest} from './src/components/art/assetMetadata';
  `,resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'iife',globalName:'MirrorFixture',platform:'browser'});
  await ctx.route('**/*',r=>{if(r.request().url()===url)return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Art mirror pilot</title>'});report.external.push(r.request().url());return r.abort();});
  const page=await ctx.newPage();await page.goto(url);await page.addScriptTag({content:bundle.outputFiles[0].text});
  report.checks=await page.evaluate(async()=>{
   const A=window.MirrorFixture,checks=[];
   const check=(name,ok)=>{if(!ok)throw Error(name);checks.push({name,passed:true});};
   const reject=async(name,fn,expected)=>{let e;try{await fn();}catch(x){e=String(x);}check(name,!!e&&e.includes(expected));};
   check('default disabled',A.ART_OPFS_ENABLED===false);
   // Must reject before touching any DB, even with an unusable DB instance.
   const store=new A.AssetStore(undefined);
   const project=A.createProject('histoviva','Mirror fixture');
   await reject('stage disabled',()=>store.stageOpfsMirror(project,'fixture'),'Art OPFS disabled');
   await reject('rollback disabled',()=>store.rollbackOpfsMirror(project,'fixture'),'Art OPFS disabled');
   const root=await navigator.storage.getDirectory(),adapter=new A.ArtOpfsBytes(root);
   const c=document.createElement('canvas');c.width=640;c.height=360;const g=c.getContext('2d');g.fillStyle='#184050';g.fillRect(0,0,640,360);
   const blob=await new Promise(ok=>c.toBlob(ok,'image/png')),file=new File([blob],'fixture.png',{type:'image/png'});
   const asset={id:'fixture',file,category:'image',metadata:await A.createAssetMetadata(file)};
   const m=await A.prepareArtMirror(project,asset);
   const other=A.createProject('histoviva','Other');
   await reject('cross project',()=>adapter.stage(other,asset,m),'Invalid OPFS mirror');
   await reject('unsafe token',()=>adapter.stage(project,asset,{...m,token:'../x'}),'Invalid OPFS mirror');
   await navigator.locks.request('nexus-art-catalog-write',async()=>{
    await adapter.stage(project,asset,m);
    const verified={...m,state:'verified'};
    const read=await adapter.read(project,asset,verified);
    check('readback hash',await A.assetDigest(read)===asset.metadata.sha256);
    await reject('no overwrite',()=>adapter.stage(project,asset,m),'OPFS token already exists');
    const dir=await(await root.getDirectoryHandle('nexus-art-mirror-v1')).getDirectoryHandle(project.projectId);
    const h=await dir.getFileHandle(m.token+'.bin'),w=await h.createWritable();await w.write(new Uint8Array([1]));await w.close();
    await reject('corruption rejected',()=>adapter.read(project,asset,verified),'OPFS size mismatch');
    check('independent read snapshot',await A.assetDigest(read)===asset.metadata.sha256);
    const unrelated=await dir.getFileHandle('unrelated.bin',{create:true});
    await adapter.rollback(project,asset,{...m,state:'rollback'});
    await adapter.rollback(project,asset,{...m,state:'rollback'});
    check('rollback leaves unrelated entry',(await unrelated.getFile()).size===0);
    await reject('mirror removed',()=>adapter.read(project,asset,verified),'NotFoundError');
    check('original retained',await A.assetDigest(asset.file)===asset.metadata.sha256);
    await dir.removeEntry('unrelated.bin');
    let remaining=0;for await(const _ of dir.keys())remaining++;
    check('no residual fixture files',remaining===0);
   });
   await root.removeEntry('nexus-art-mirror-v1',{recursive:true});
   return checks;
  });
  if(report.checks.length!==13||report.external.length)throw Error('Incomplete mirror pilot '+report.checks.length);
  report.passed=true;
 }catch(e){report.error=String(e);}
 finally{await ctx.close();await writeFile('screenshots/art-opfs-mirror.json',JSON.stringify(report,null,2));}
 if(!report.passed)throw Error('Art mirror pilot failed: '+report.error);
}
