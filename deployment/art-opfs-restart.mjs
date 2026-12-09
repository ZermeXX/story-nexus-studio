import {chromium} from 'playwright';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

export async function runArtRestartPilot(){
 const profile=await mkdtemp(join(tmpdir(),'nexus-art-restart-'));
 const url='http://127.0.0.1:4173/art-restart-pilot';
 const report={external:[],cases:[],passed:false};
 let ctx;
 const open=async()=>{
  ctx=await chromium.launchPersistentContext(profile,{serviceWorkers:'block'});
  await ctx.route('**/*',r=>{if(r.request().url()===url)return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Isolated Art restart pilot</title>'});report.external.push(r.request().url());return r.abort();});
  const p=ctx.pages()[0]??await ctx.newPage();await p.goto(url);return p;
 };
 try{
  let p=await open();
  // Fixture records use the existing Art metadata field names. No application catalog is opened.
  report.seed=await p.evaluate(async()=>{
   const db=await new Promise((ok,no)=>{const q=indexedDB.open('art-restart-fixture',1);q.onupgradeneeded=()=>q.result.createObjectStore('catalog');q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);});
   const root=await navigator.storage.getDirectory();
   const digest=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await b.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
   const records=[];
   try{
    for(let i=0;i<3;i++){
     const c=document.createElement('canvas');c.width=1920;c.height=1080;const g=c.getContext('2d');g.fillStyle='#183950';g.fillRect(0,0,c.width,c.height);g.fillStyle='#e0ac45';g.fillRect(50+i*100,60,240,160);
     const blob=await new Promise(ok=>c.toBlob(ok,'image/png'));if(!blob)throw Error('PNG encode');
     const id='fixture-'+i,sha256=await digest(blob);
     const metadata={schemaVersion:2,kind:i===2?'derivative':'original',parentAssetId:i===2?'fixture-0':null,sha256,mimeType:'image/png',byteSize:blob.size,createdAt:Date.now(),revision:1,sourceType:'illustration',licenseStatus:'unknown',provenance:{sourceType:'illustration',sourceUrl:'',author:'CI fixture',license:'',comment:'Synthetic test image',reconstruction:true}};
     const r={id,metadata,legacy:blob,locator:'idb',pending:true};
     const put=v=>new Promise((ok,no)=>{const t=db.transaction('catalog','readwrite');t.objectStore('catalog').put(v,id);t.oncomplete=ok;t.onabort=()=>no(t.error);});
     await put(r);
     const h=await root.getFileHandle(id+'.png',{create:true}),w=await h.createWritable();await w.write(blob);await w.close();
     if(await digest(await h.getFile())!==sha256)throw Error('Precommit digest');
     if(i!==1)await put({...r,locator:'opfs',pending:false});
     records.push({id,metadata});
    }
    return records;
   }finally{db.close();}
  });
  await ctx.close();ctx=undefined;report.closedFirstBrowser=true;
  p=await open();report.reopenedPersistentProfile=true;
  // Install test-only recovery function in each page; use real Web Locks across tabs.
  const install=async page=>page.evaluate(()=>{
   window.recoverFixture=async()=>navigator.locks.request('art-restart-fixture-write',async()=>{
    const db=await new Promise((ok,no)=>{const q=indexedDB.open('art-restart-fixture',1);q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);});
    const root=await navigator.storage.getDirectory(),digest=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await b.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
    const all=()=>new Promise((ok,no)=>{const q=db.transaction('catalog').objectStore('catalog').getAll();q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);});
    let changed=0;const output=[];
    try{
     for(let r of await all()){
      if(await digest(r.legacy)!==r.metadata.sha256)throw Error('Legacy digest');
      let valid=false;try{valid=await digest(await(await root.getFileHandle(r.id+'.png')).getFile())===r.metadata.sha256;}catch(e){if(e.name!=='NotFoundError')throw e;}
      if(r.pending||(r.locator==='opfs'&&!valid)){
       r={...r,locator:'idb',pending:false};
       await new Promise((ok,no)=>{const t=db.transaction('catalog','readwrite');t.objectStore('catalog').put(r,r.id);t.oncomplete=ok;t.onabort=()=>no(t.error);});changed++;
       try{await root.removeEntry(r.id+'.png');}catch(e){if(e.name!=='NotFoundError')throw e;}
      }
      const blob=r.locator==='opfs'?await(await root.getFileHandle(r.id+'.png')).getFile():r.legacy;
      if(await digest(blob)!==r.metadata.sha256)throw Error('Recovered digest');
      output.push({id:r.id,locator:r.locator,metadata:r.metadata});
     }
     return {changed,output};
    }finally{db.close();}
   });
  });
  await install(p);
  const second=await ctx.newPage();await second.goto(url);await install(second);
  const concurrent=await Promise.all([p.evaluate(()=>window.recoverFixture()),second.evaluate(()=>window.recoverFixture())]);
  if(concurrent.reduce((n,x)=>n+x.changed,0)!==1||JSON.stringify(concurrent[0].output)!==JSON.stringify(concurrent[1].output)||concurrent[0].output.length!==3)throw Error('Concurrent recovery mismatch');
  report.cases.push({name:'concurrent recovery',passed:true,changes:concurrent.map(x=>x.changed)});
  const repeat=await p.evaluate(()=>window.recoverFixture());
  if(repeat.changed!==0||JSON.stringify(repeat.output)!==JSON.stringify(concurrent[0].output))throw Error('Non-idempotent recovery');
  report.cases.push({name:'idempotent recovery',passed:true});
  // Chromium CDP quota override, isolated origin. Verify actual QuotaExceededError on write/close.
  const cdp=await ctx.newCDPSession(p);
  await cdp.send('Storage.overrideQuotaForOrigin',{origin:new URL(url).origin,quotaSize:1});
  try{
   const quota=await p.evaluate(async()=>{
    const root=await navigator.storage.getDirectory();let w,err;
    try{const h=await root.getFileHandle('quota-fixture.bin',{create:true});w=await h.createWritable();await w.write(new Uint8Array(1024*1024));await w.close();}catch(e){err=e.name;await w?.abort().catch(()=>{});}
    try{await root.removeEntry('quota-fixture.bin');}catch(e){if(e.name!=='NotFoundError')throw e;}
    return err;
   });
   if(quota!=='QuotaExceededError')throw Error('Expected quota refusal, got '+quota);
   report.cases.push({name:'actual quota refusal',passed:true,error:quota});
  }finally{await cdp.send('Storage.overrideQuotaForOrigin',{origin:new URL(url).origin});await cdp.detach();}
  const afterQuota=await p.evaluate(()=>window.recoverFixture());
  if(afterQuota.changed!==0||JSON.stringify(afterQuota.output)!==JSON.stringify(repeat.output))throw Error('Quota changed catalog');
  report.backup=await p.evaluate(async()=>{
   const db=await new Promise((ok,no)=>{const q=indexedDB.open('art-restart-fixture',1);q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);});
   const root=await navigator.storage.getDirectory(),digest=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await b.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
   try{
    const rows=await new Promise((ok,no)=>{const q=db.transaction('catalog').objectStore('catalog').getAll();q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);});
    const backup=[];
    for(const r of rows){const file=r.locator==='opfs'?await(await root.getFileHandle(r.id+'.png')).getFile():r.legacy;backup.push({id:r.id,metadata:r.metadata,bytes:Array.from(new Uint8Array(await file.arrayBuffer()))});}
    const restore=async input=>{
     if(input.length!==3||new Set(input.map(x=>x.id)).size!==3)throw Error('Invalid count/ID');
     const restored=[];
     for(const r of input){
      if(!/^fixture-[0-2]$/.test(r.id)||r.bytes.length>1024*1024||r.bytes.some(x=>!Number.isInteger(x)||x<0||x>255)||r.metadata.mimeType!=='image/png'||r.metadata.byteSize!==r.bytes.length)throw Error('Invalid fixture');
      if(r.metadata.kind==='derivative'&&!input.some(x=>x.id===r.metadata.parentAssetId&&x.metadata.kind==='original'))throw Error('Missing parent');
      const blob=new Blob([new Uint8Array(r.bytes)],{type:'image/png'});if(await digest(blob)!==r.metadata.sha256)throw Error('Backup digest');
      const bitmap=await createImageBitmap(blob);try{if(bitmap.width!==1920||bitmap.height!==1080)throw Error('Backup dimensions');}finally{bitmap.close();}
      restored.push({id:r.id,metadata:r.metadata,blob});
     }
     return restored;
    };
    const restored=await restore(JSON.parse(JSON.stringify(backup)));
    if(JSON.stringify(restored.map(({id,metadata})=>({id,metadata})))!==JSON.stringify(rows.map(({id,metadata})=>({id,metadata}))))throw Error('Metadata changed');
    let rejected=0;
    for(const bad of [backup.map((x,i)=>i?x:{...x,bytes:[0]}),backup.map((x,i)=>i===2?{...x,metadata:{...x.metadata,parentAssetId:'missing'}}:x),[backup[0],backup[0],backup[2]]]){try{await restore(bad);}catch{rejected++;}}
    if(rejected!==3)throw Error('Bad backup accepted');
    // Restore to a disposable OPFS subdirectory, read back every file.
    const dest=await root.getDirectoryHandle('restored',{create:true});
    for(const r of restored){const h=await dest.getFileHandle(r.id+'.png',{create:true}),w=await h.createWritable();await w.write(r.blob);await w.close();if(await digest(await h.getFile())!==r.metadata.sha256)throw Error('Restore disk digest');}
    await root.removeEntry('restored',{recursive:true});
    return {images:restored.length,metadataPreserved:true,tamperRejected:rejected,bytes:backup.reduce((n,x)=>n+x.bytes.length,0)};
   }finally{db.close();}
  });
  await second.close();
  report.cleanup=await p.evaluate(async()=>{const root=await navigator.storage.getDirectory();for(const name of Array.from(await (async()=>{const a=[];for await(const k of root.keys())a.push(k);return a;})()))await root.removeEntry(name,{recursive:true});await new Promise((ok,no)=>{const q=indexedDB.deleteDatabase('art-restart-fixture');q.onsuccess=ok;q.onerror=()=>no(q.error);q.onblocked=()=>no(Error('Cleanup blocked'));});let n=0;for await(const _ of root.keys())n++;return n;});
  if(report.cleanup!==0||report.external.length)throw Error('Cleanup/network');
  report.passed=true;
 }catch(e){report.error=String(e);}
 finally{try{await ctx?.close();}finally{await rm(profile,{recursive:true,force:true});await writeFile('screenshots/art-opfs-restart.json',JSON.stringify(report,null,2));}}
 if(!report.passed)throw Error('Art persistent restart pilot failed: '+report.error);
}
