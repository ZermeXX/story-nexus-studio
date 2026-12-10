import {chromium} from 'playwright';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

// Dedicated subprocess only: never terminate the preview browser or a user profile.
export async function runArtCrashPilot(){
 const report={cases:[],external:[],passed:false};
 const url='http://127.0.0.1:4173/art-crash-pilot';
 try{
 for(const stage of ['before-write','during-write','after-close','after-commit','after-rollback-commit']){
  const profile=await mkdtemp(join(tmpdir(),'nexus-art-crash-'));
  let ctx;
  const open=async()=>{
   ctx=await chromium.launchPersistentContext(profile,{serviceWorkers:'block'});
   await ctx.route('**/*',r=>{if(r.request().url()===url)return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Isolated Art crash fixture</title>'});report.external.push(r.request().url());return r.abort();});
   const p=ctx.pages()[0]??await ctx.newPage();await p.goto(url);return p;
  };
  try{
   let page=await open();
   const seed=await page.evaluate(async stage=>{
    const db=await new Promise((ok,no)=>{const q=indexedDB.open('art-crash-fixture',1);q.onupgradeneeded=()=>q.result.createObjectStore('catalog');q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);});
    const put=value=>new Promise((ok,no)=>{const t=db.transaction('catalog','readwrite');t.objectStore('catalog').put(value,'fixture');t.oncomplete=ok;t.onabort=()=>no(t.error);});
    const c=document.createElement('canvas');c.width=1920;c.height=1080;const g=c.getContext('2d');g.fillStyle='#183950';g.fillRect(0,0,c.width,c.height);g.fillStyle='#e0ac45';g.fillRect(80,60,240,160);
    const blob=await new Promise(ok=>c.toBlob(ok,'image/png'));
    const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await b.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
    const sha256=await hash(blob),record={id:'fixture',legacy:blob,sha256,locator:'idb',pending:true};
    try{
     await put(record);
     if(stage!=='before-write'){
      const root=await navigator.storage.getDirectory(),h=await root.getFileHandle('fixture.png',{create:true}),w=await h.createWritable();
      if(stage==='during-write'){await w.write(blob.slice(0,Math.floor(blob.size/2)));window.pendingFixtureWriter=w;}
      else{await w.write(blob);await w.close();if(await hash(await h.getFile())!==sha256)throw Error('Precommit mismatch');
       if(stage==='after-commit'||stage==='after-rollback-commit')await put({...record,locator:'opfs',pending:false});
       if(stage==='after-rollback-commit')await put({...record,locator:'idb',pending:false});
      }
     }
     return {sha256,bytes:blob.size,stage};
    }finally{db.close();}
   },stage);
   // Browser.crash deliberately terminates only this disposable Chromium instance.
   const cdp=await ctx.newCDPSession(page);
   const disconnected=new Promise(ok=>ctx.once('close',ok));
   let commandError=null;
   try{await cdp.send('Browser.crash');}catch(e){commandError=String(e);}
   let timer;
   try{await Promise.race([disconnected,new Promise((_,no)=>{timer=setTimeout(()=>no(Error('Browser did not terminate')),15000);})]);}finally{clearTimeout(timer);}
   ctx=undefined;
   page=await open();
   const recover=async()=>page.evaluate(async()=>{
    const db=await new Promise((ok,no)=>{const q=indexedDB.open('art-crash-fixture',1);q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);});
    const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await b.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
    const root=await navigator.storage.getDirectory();
    try{
     let r=await new Promise((ok,no)=>{const q=db.transaction('catalog').objectStore('catalog').get('fixture');q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);});
     if(!r||await hash(r.legacy)!==r.sha256)throw Error('Legacy lost');
     let valid=false;try{valid=await hash(await(await root.getFileHandle('fixture.png')).getFile())===r.sha256;}catch(e){if(e.name!=='NotFoundError')throw e;}
     let changed=0;
     if(r.pending||(r.locator==='opfs'&&!valid)){
      r={...r,locator:'idb',pending:false};
      await new Promise((ok,no)=>{const t=db.transaction('catalog','readwrite');t.objectStore('catalog').put(r,'fixture');t.oncomplete=ok;t.onabort=()=>no(t.error);});changed++;
     }
     if(r.locator==='idb')try{await root.removeEntry('fixture.png');changed++;}catch(e){if(e.name!=='NotFoundError')throw e;}
     const blob=r.locator==='opfs'?await(await root.getFileHandle('fixture.png')).getFile():r.legacy;
     const sha256=await hash(blob);if(sha256!==r.sha256)throw Error('Recovered digest');
     const bitmap=await createImageBitmap(blob);try{if(bitmap.width!==1920||bitmap.height!==1080)throw Error('Decoded dimensions');}finally{bitmap.close();}
     const entries=[];for await(const k of root.keys())entries.push(k);
     return {locator:r.locator,sha256,bytes:blob.size,changed,entries,legacyRetained:true};
    }finally{db.close();}
   });
   const first=await recover(),second=await recover(),expected=stage==='after-commit'?'opfs':'idb';
   if(first.locator!==expected||first.sha256!==seed.sha256||first.bytes!==seed.bytes||second.changed!==0||second.sha256!==seed.sha256||second.locator!==expected||second.entries.length!==(expected==='opfs'?1:0))throw Error('Crash recovery mismatch '+stage);
   report.cases.push({stage,seed,commandError,browserClosed:true,reopened:true,first,second,passed:true});
  }finally{try{await ctx?.close();}finally{await rm(profile,{recursive:true,force:true});}}
 }
 if(report.cases.length!==5||report.external.length)throw Error('Incomplete crash pilot');
 report.passed=true;
 }catch(e){report.error=String(e);}
 finally{await writeFile('screenshots/art-opfs-crash.json',JSON.stringify(report,null,2));}
 if(!report.passed)throw Error('Art crash pilot failed: '+report.error);
}
