import {build} from 'esbuild';
import {writeFile} from 'node:fs/promises';

export async function runArtBackup100Pilot(browser){
 const report={passed:false,external:[],rejected:[]};
 const url='http://127.0.0.1:4173/art-backup100-pilot';
 const context=await browser.newContext({serviceWorkers:'block'});
 try{
  // Bundle real existing validators for this disposable test only.
  const bundle=await build({stdin:{contents:`
   export {createArtBackup,validateArtBackup,readArtBackup} from './src/components/art/artBackup';
   export {createAssetMetadata,verifyAssetIntegrity,assetDigest} from './src/components/art/assetMetadata';
   export {inspectVisualAsset} from './src/components/art/visualAssets';
   export {createProject,validateProject} from './src/design-system/projectRegistry';
  `,resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'iife',globalName:'ArtFixture',platform:'browser'});
  await context.route('**/*',r=>{if(r.request().url()===url)return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Isolated backup pilot</title>'});report.external.push(r.request().url());return r.abort();});
  const page=await context.newPage();await page.goto(url);await page.addScriptTag({content:bundle.outputFiles[0].text});
  report.phases=[];
  await page.exposeFunction('recordBackupPilotPhase',event=>{report.phases.push(event);});
  const proof=await page.evaluate(async()=>{
   const phase=async name=>window.recordBackupPilotPhase({name});
   await phase('seed');
   const A=window.ArtFixture,cap=64*1024*1024;
   const owner=A.createProject('histoviva','Backup pilot'),other=A.createProject('histoviva','Other owner');
   const root=await navigator.storage.getDirectory();
   const source=await root.getDirectoryHandle('source',{create:true}),backup=await root.getDirectoryHandle('backup',{create:true});
   const items=[],entries=[];let total=0;
   const write=async(dir,name,blob)=>{const h=await dir.getFileHandle(name,{create:true}),w=await h.createWritable();try{await w.write(blob);await w.close();}catch(e){await w.abort().catch(()=>{});throw e;}};
   const read=async(dir,name)=>(await dir.getFileHandle(name)).getFile();
   const digestJSON=v=>A.assetDigest(new Blob([JSON.stringify(v)]));
   for(let i=0;i<100;i++){
    const c=document.createElement('canvas');c.width=i%10===0?3840:1920;c.height=i%10===0?2160:1080;
    const g=c.getContext('2d');g.fillStyle='#183950';g.fillRect(0,0,c.width,c.height);g.fillStyle='#e0ac45';g.fillRect(20+i*10,60,240,160);g.fillStyle='white';g.font='64px sans-serif';g.fillText('Backup fixture '+i,100,400);
    const blob=await new Promise(ok=>c.toBlob(ok,'image/png'));if(!blob)throw Error('PNG encoding');
    const id='asset-'+i,name=id+'.png',file=new File([blob],name,{type:'image/png',lastModified:1700000000000+i});
    const parent=i>=50?'asset-'+(i-50):null;
    const metadata={...await A.createAssetMetadata(file,parent),sourceType:'illustration',provenanceRevision:1,provenance:{sourceType:'illustration',sourceUrl:'',author:'Synthetic CI fixture',license:'',comment:'Backup acceptance',reconstruction:true}};
    const item={id,file,category:'image',metadata};
    await A.verifyAssetIntegrity(item);const inspected=await A.inspectVisualAsset(file);
    total+=file.size;if(total>cap)throw Error('Pilot byte cap');
    await write(source,name,file);
    const stored=await read(source,name);if(await A.assetDigest(stored)!==metadata.sha256)throw Error('Source digest');
    await write(backup,name,stored);
    entries.push({id,name,mime:file.type,lastModified:file.lastModified,size:file.size,sha256:metadata.sha256,category:item.category,metadata,width:inspected.width,height:inspected.height});
    if(i<2)items.push(item);
    c.width=1;c.height=1;
   }
   const usedIds=[...entries.map(e=>e.id),'previously-deleted-id'];
   const content={project:owner,usedIds,assets:entries};
   const manifest={format:'nexus-art-catalog-pilot',version:2,content,sha256:await digestJSON(content)};
   await write(backup,'manifest.json',new Blob([JSON.stringify(manifest)]));
   const parsed=JSON.parse(await(await read(backup,'manifest.json')).text());
   // Prototype manifest validator: no production v2 format is registered.
   const validate=async(m,target)=>{
    if(!m||m.format!=='nexus-art-catalog-pilot'||m.version!==2||!A.validateProject(target)||!A.validateProject(m.content?.project))throw Error('Invalid format');
    const c=m.content;if(c.project.workspaceId!==target.workspaceId||c.project.projectId!==target.projectId)throw Error('Owner mismatch');
    if(!Array.isArray(c.assets)||c.assets.length!==100||!Array.isArray(c.usedIds)||c.usedIds.length>1000||new Set(c.usedIds).size!==c.usedIds.length||c.usedIds.some(id=>typeof id!=='string'||!id||id.length>256))throw Error('Count/history');
    if(await digestJSON(c)!==m.sha256)throw Error('Manifest checksum');
    const ids=new Set();let bytes=0;
    for(const e of c.assets){
     if(!e||!/^asset-[0-9]{1,2}$/.test(e.id)||ids.has(e.id)||!c.usedIds.includes(e.id)||e.name!==e.id+'.png'||e.mime!=='image/png'||e.category!=='image'||!Number.isSafeInteger(e.size)||e.size<=0||e.size>cap||!Number.isSafeInteger(e.lastModified)||e.lastModified<0||!e.metadata||e.sha256!==e.metadata.sha256)throw Error('Invalid entry');
     ids.add(e.id);bytes+=e.size;if(bytes>cap)throw Error('Byte cap');
     if(e.metadata.kind==='derivative'&&!c.assets.some(p=>p.id===e.metadata.parentAssetId&&p.metadata.kind==='original'))throw Error('Missing original');
    }
    for(const e of c.assets){
     const stored=await read(backup,e.name),file=new File([stored],e.name,{type:e.mime,lastModified:e.lastModified});
     if(file.size!==e.size||await A.assetDigest(file)!==e.sha256)throw Error('Asset checksum');
     await A.verifyAssetIntegrity({id:e.id,file,category:e.category,metadata:e.metadata});
     const v=await A.inspectVisualAsset(file);if(v.width!==e.width||v.height!==e.height)throw Error('Dimensions');
    }
    return c;
   };
   await phase('validate initial backup');
   const valid=await validate(parsed,owner);
   await phase('negative cases');
   const rejected=[];
   const reject=async(name,fn,expected)=>{let error;try{await fn();}catch(e){error=String(e);}if(!error||!error.includes(expected))throw Error('Expected rejection '+name+' got '+error);rejected.push({name,error});await window.recordBackupPilotPhase({name:'negative case rejected',case:name,error});};
   const modified=async fn=>{const m=JSON.parse(JSON.stringify(parsed));fn(m.content);m.sha256=await digestJSON(m.content);return m;};
   await reject('wrong project',()=>validate(parsed,other),'Owner mismatch');
   await reject('manifest checksum',()=>validate({...parsed,sha256:'0'.repeat(64)},owner),'Manifest checksum');
   await reject('duplicate ID',async()=>validate(await modified(c=>{c.assets[99]=c.assets[0];}),owner),'Invalid entry');
   await reject('missing original',async()=>validate(await modified(c=>{c.assets[99].metadata.parentAssetId='missing';}),owner),'Missing original');
   await reject('path traversal',async()=>validate(await modified(c=>{c.assets[0].name='../asset-0.png';}),owner),'Invalid entry');
   // OPFS File objects are snapshots and may become unreadable after replacement.
   // Materialize the bounded original bytes before intentionally corrupting the fixture.
   await phase('materialize corruption fixture');
   const saved=new Blob([await (await read(backup,'asset-0.png')).arrayBuffer()],{type:'image/png'});
   if(await A.assetDigest(saved)!==entries[0].sha256)throw Error('Saved fixture digest');
   await write(backup,'asset-0.png',new Blob([new Uint8Array([0])]));
   await reject('damaged bytes',()=>validate(parsed,owner),'Asset checksum');
   await phase('repair corruption fixture');
   await write(backup,'asset-0.png',saved);
   if(await A.assetDigest(await read(backup,'asset-0.png'))!==entries[0].sha256)throw Error('Repair fixture digest');
   // Real v1 implementation remains unchanged and enforces its original ownership and quota.
   await phase('legacy v1');
   const legacy=await A.createArtBackup(owner,items,items.map(x=>x.id));
   const legacyResult=await A.readArtBackup(new Blob([JSON.stringify(legacy)]),owner);
   if(legacyResult.items.length!==2||legacyResult.usedIds.length!==2)throw Error('v1 roundtrip');
   for(let i=0;i<2;i++)if(legacyResult.items[i].id!==items[i].id||await A.assetDigest(legacyResult.items[i].file)!==items[i].metadata.sha256||JSON.stringify(legacyResult.items[i].metadata)!==JSON.stringify(items[i].metadata))throw Error('v1 content mismatch');
   await reject('v1 wrong owner',()=>A.validateArtBackup(legacy,other),'Backup ownership mismatch');
   await reject('v1 count cap',()=>A.validateArtBackup({...legacy,content:{...legacy.content,assets:Array(31).fill(legacy.content.assets[0])}},owner),'Backup quota');
   // Restore after full validation into empty disposable storage; original source remains unchanged.
   await phase('restore 100 images');
   const restored=await root.getDirectoryHandle('restored',{create:true});
   await validate(parsed,owner);
   for(const e of valid.assets){await write(restored,e.name,await read(backup,e.name));}
   await write(restored,'manifest.json',new Blob([JSON.stringify(parsed)]));
   const restoredManifest=JSON.parse(await(await read(restored,'manifest.json')).text());
   if(JSON.stringify(restoredManifest)!==JSON.stringify(parsed))throw Error('Restored metadata mismatch');
   let verified=0,originals=0,derivatives=0;
   for(const e of restoredManifest.content.assets){
    const f=new File([await read(restored,e.name)],e.name,{type:e.mime,lastModified:e.lastModified});
    await A.verifyAssetIntegrity({id:e.id,file:f,category:e.category,metadata:e.metadata});
    const v=await A.inspectVisualAsset(f);
    if(await A.assetDigest(f)!==e.sha256||await A.assetDigest(await read(source,e.name))!==e.sha256||v.width!==e.width||v.height!==e.height)throw Error('Restore readback');
    verified++;if(e.metadata.kind==='original')originals++;else derivatives++;
   }
   await phase('final readback');
   if(verified!==100||originals!==50||derivatives!==50||rejected.length!==8||new Set(entries.map(e=>e.sha256)).size!==100)throw Error('Incomplete pilot');
   return {verified,originals,derivatives,total,owner:{workspaceId:owner.workspaceId,projectId:owner.projectId},metadataPreserved:true,usedIdsPreserved:restoredManifest.content.usedIds.length===101,legacyVersion:legacy.version,legacyVerified:2,rejected,manifest:restoredManifest};
  });
  Object.assign(report,proof);
  if(!report.usedIdsPreserved)throw Error('ID history');
  report.cleanup=await page.evaluate(async()=>{const root=await navigator.storage.getDirectory();const names=[];for await(const k of root.keys())names.push(k);for(const k of names)await root.removeEntry(k,{recursive:true});let n=0;for await(const _ of root.keys())n++;return n;});
  if(report.cleanup!==0||report.external.length)throw Error('Cleanup/network');
  report.passed=true;
 }catch(e){report.error=String(e);}
 finally{await context.close();await writeFile('screenshots/art-opfs-backup100.json',JSON.stringify(report,null,2));}
 if(!report.passed)throw Error('Art backup 100 pilot failed: '+report.error);
}
