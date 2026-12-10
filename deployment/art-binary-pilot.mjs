import {build} from 'esbuild';
import {writeFile} from 'node:fs/promises';

export async function runArtBinaryPilot(browser){
 const report={passed:false,checks:[],blockers:[],external:[]};
 let ctx;
 try{
  const bundle=await build({stdin:{contents:`
   export {createArtBinaryPilot,readArtBinaryPilot} from './src/components/art/artBinaryPilot';
   export {createArtBackup,readArtBackup} from './src/components/art/artBackup';
   export {AssetStore} from './src/components/art/assetStore';
   export {ART_OPFS_ENABLED} from './src/components/art/artOpfsBytes';
   export {ProjectStorage,openProjectDatabase} from './src/utils/projectStorage';
   export {createProject} from './src/design-system/projectRegistry';
   export {createAssetMetadata,createDerivative,assetDigest} from './src/components/art/assetMetadata';
  `,resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'iife',globalName:'BinaryFixture',platform:'browser'});
  ctx=await browser.newContext({serviceWorkers:'block'});
  const url='http://127.0.0.1:4173/art-binary-pilot';
  await ctx.route('**/*',r=>{if(r.request().url()===url)return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Binary archive fixture</title>'});report.external.push(r.request().url());return r.abort();});
  const page=await ctx.newPage();await page.goto(url);await page.addScriptTag({content:bundle.outputFiles[0].text});
  const result=await page.evaluate(async()=>{
   const A=window.BinaryFixture,checks=[];
   const test=async(name,fn)=>{try{const detail=await fn();checks.push({name,passed:detail===true||detail?.passed===true,detail});}catch(e){checks.push({name,passed:false,detail:String(e)});}};
   const reject=async(fn,pattern)=>{try{await fn();return {passed:false,error:'Unexpected acceptance'};}catch(e){return {passed:pattern.test(String(e)),error:String(e)};}};
   const storage=new A.ProjectStorage(await A.openProjectDatabase()),store=await A.AssetStore.open();
   try{
    const p=A.createProject('histoviva','Isolated binary archive');await storage.createProject(p);
    const png=async(name,color)=>{const c=document.createElement('canvas');c.width=320;c.height=180;const g=c.getContext('2d');g.fillStyle=color;g.fillRect(0,0,320,180);return new File([await new Promise(ok=>c.toBlob(ok,'image/png'))],name,{type:'image/png',lastModified:1700000000000});};
    const file=await png('original.png','#183950');
    const original={id:'original',file,category:'image',metadata:{...await A.createAssetMetadata(file),provenance:{sourceType:'illustration',sourceUrl:'https://example.invalid/source',author:'Fixture',license:'Fixture only',comment:'Synthetic reconstruction',reconstruction:true},provenanceRevision:1}};
    const derivative=await A.createDerivative(original,await png('derivative.png','#456789'),'derivative');
    const legacy={id:'legacy',file:await png('legacy.png','#778899'),category:'reference'};
    const items=[original,derivative,legacy],ids=['retired-id',...items.map(a=>a.id)];
    const archive=await A.createArtBinaryPilot(p,items,ids),v1=await A.createArtBackup(p,items,ids);
    const decoded=await A.readArtBinaryPilot(archive,p);
    const signature=async(a)=>({id:a.id,name:a.file.name,type:a.file.type,lastModified:a.file.lastModified,size:a.file.size,sha256:await A.assetDigest(a.file),category:a.category,metadata:a.metadata});
    // Metadata is a JSON object, not an ordered sequence of keys. Preserve all
    // values and array order; only normalize object key insertion order.
    const canonical=v=>Array.isArray(v)?v.map(canonical):v!==null&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
    const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
    const historySame=(a,b)=>a.length===b.length&&new Set(a).size===a.length&&new Set(b).size===b.length&&same([...a].sort(),[...b].sort());
    const signatures=async(xs)=>JSON.stringify(canonical(await Promise.all(xs.map(signature))));
    const compare=async(actual,expected)=>{const a=await signature(actual),e=await signature(expected);return {passed:same(a,e),actual:a,expected:e};};
    const expected=await signatures(items);
    const header=await archive.slice(0,12).arrayBuffer(),len=new DataView(header).getUint32(8);
    const manifest=JSON.parse(await archive.slice(12,12+len).text()),payload=archive.slice(12+len);
    const repack=async(edit,rehash=true,bytes=payload)=>{
     const m=structuredClone(manifest);edit(m.content);
     if(rehash)m.sha256=await A.assetDigest(new Blob([JSON.stringify(m.content)]));
     const encoded=new TextEncoder().encode(JSON.stringify(m)),h=new Uint8Array(12);h.set(new TextEncoder().encode('NARTBIN1'));new DataView(h.buffer).setUint32(8,encoded.length);
     return new Blob([h,encoded,bytes]);
    };
    await test('production gate remains disabled',async()=>A.ART_OPFS_ENABLED===false);
    await test('original roundtrip SHA256 and metadata',async()=>compare(decoded.items[0],original));
    await test('derivative roundtrip and lineage',async()=>same(await signature(decoded.items[1]),await signature(derivative))&&decoded.items[1].metadata.parentAssetId===original.id);
    await test('legacy without metadata',async()=>decoded.items[2].metadata===undefined&&same(await signature(decoded.items[2]),await signature(legacy)));
    await test('provenance and ID history',async()=>await signatures(decoded.items)===expected&&JSON.stringify(decoded.usedIds)===JSON.stringify(ids));
    await test('V1 compatibility',async()=>{const old=await A.readArtBackup(new Blob([JSON.stringify(v1)]),p);return await signatures(old.items)===expected&&JSON.stringify(old.usedIds)===JSON.stringify(ids)&&v1.version===1;});
    await test('wrong owner',()=>reject(()=>A.readArtBinaryPilot(archive,A.createProject('histoviva','Other project')),/ownership mismatch/));
    await test('manifest checksum',async()=>{const bad=await repack(c=>{c.project.name='Changed';},false);return reject(()=>A.readArtBinaryPilot(bad,p),/manifest checksum/);});
    await test('payload checksum',async()=>{const bytes=new Uint8Array(await payload.arrayBuffer());bytes[0]^=1;return reject(()=>A.readArtBinaryPilot(new Blob([archive.slice(0,12+len),bytes]),p),/Asset checksum mismatch/);});
    await test('truncated archive',()=>reject(()=>A.readArtBinaryPilot(archive.slice(0,-1),p),/payload length/));
    await test('trailing bytes',()=>reject(()=>A.readArtBinaryPilot(new Blob([archive,new Uint8Array(1)]),p),/payload length/));
    await test('duplicate asset ID',async()=>{const bad=await repack(c=>{c.assets[2].id=c.assets[0].id;});return reject(()=>A.readArtBinaryPilot(bad,p),/Invalid backup asset/);});
    await test('missing original parent',async()=>{const bad=await repack(c=>{c.assets[1].metadata.parentAssetId='missing';});return reject(()=>A.readArtBinaryPilot(bad,p),/Missing original/);});
    await test('count quota',async()=>{const bad=await repack(c=>{c.assets=Array.from({length:31},()=>c.assets[0]);});return reject(()=>A.readArtBinaryPilot(bad,p),/Binary manifest/);});
    await test('byte quota',async()=>{const bad=await repack(c=>{c.assets[0].size=32*1024*1024;c.assets[1].size=1;});return reject(()=>A.readArtBinaryPilot(bad,p),/Backup quota/);});
    await test('archive file quota',()=>reject(()=>A.readArtBinaryPilot(new Blob(Array(81).fill(new Uint8Array(1024*1024))),p),/Binary archive size/));
    await test('restore through existing AssetStore',async()=>{
     if((await store.list(p)).length!==0)throw Error('Catalog not empty');
     const validatedV1=await A.createArtBackup(p,decoded.items,decoded.usedIds),blob=new Blob([JSON.stringify(validatedV1)]);
     await store.restoreBackup(p,blob,()=>true);
     const reopened=await A.AssetStore.open();
     try{const actual=await reopened.list(p),backup=await reopened.exportBackup(p);
      return {passed:await signatures(actual)===expected&&historySame(backup.content.usedIds,ids),count:actual.length,ids:backup.content.usedIds};
     }finally{reopened.close();}
    });
    await test('repeat restore refused without change',async()=>{
     const before=await store.exportBackup(p);
     const refusal=await reject(()=>store.restoreBackup(p,new Blob([JSON.stringify(v1)]),()=>true),/Restore requires unused catalog/);
     const after=await store.exportBackup(p);
     return {passed:refusal.passed&&await signatures(await store.list(p))===expected&&historySame(after.content.usedIds,ids)&&same(before,after),error:refusal.error,backupUnchanged:same(before,after),ids:after.content.usedIds};
    });
    return {checks,archiveBytes:archive.size,rawBytes:payload.size,v1Bytes:new Blob([JSON.stringify(v1)]).size,manifestBytes:len};
   }finally{store.close();storage.close();}
  });
  Object.assign(report,result);report.blockers=report.checks.filter(c=>!c.passed);report.completed=true;
  report.passed=report.checks.length===18&&report.blockers.length===0&&report.external.length===0;
 }catch(e){report.error=String(e);}
 finally{if(ctx)await ctx.close();await writeFile('screenshots/art-binary-pilot.json',JSON.stringify(report,null,2));}
 if(!report.passed)throw Error('Art binary pilot gate: '+(report.error??report.blockers.map(b=>b.name).join(', ')));
}
