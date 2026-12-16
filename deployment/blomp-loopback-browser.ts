import {chromium} from 'playwright';
import {build} from 'esbuild';
import {mkdtemp,rm,mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {BlompMockLedger} from '../src/lib/blompMockLedger.server';
import {DurableMultipartMock} from '../src/lib/blompRecovery.server';
import {startBlompLoopbackMock} from '../src/lib/blompLoopback.server';
const bundle=await build({entryPoints:['deployment/blomp-loopback-fixture.tsx'],bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}});
const dir=await mkdtemp(join(tmpdir(),'blomp-browser-'));
const ledger=new BlompMockLedger(join(dir,'q')),adapter=new DurableMultipartMock(join(dir,'p'));
const s=await startBlompLoopbackMock({ledger,adapter,html:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script src="/fixture.js"></script>',script:bundle.outputFiles[0].text});
const browser=await chromium.launch();
await mkdir('screenshots',{recursive:true});
const results=[];
try{
 for(const width of [1600,390]){
  const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
  const external=[],errors=[],sockets=[];let posts=0;
  await ctx.addCookies([{name:'blomp_test_session',value:s.session,url:s.origin,httpOnly:true,sameSite:'Strict'}]);
  await ctx.route('**/*',r=>{if(new URL(r.request().url()).origin!==s.origin){external.push(r.request().url());return r.abort();}if(r.request().method()==='POST')posts++;return r.continue();});
  try{
   const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('websocket',w=>sockets.push(w.url()));
   await page.goto(s.origin);
   const panel=page.locator('[data-blomp-upload-mock]');
   const dt=await page.evaluateHandle(()=>{const d=new DataTransfer();d.items.add(new File([new Uint8Array(5*1024*1024+7).fill(7)],'http.zip'));return d;});
   await panel.locator('[class*="border-dashed"]').dispatchEvent('drop',{dataTransfer:dt});
   await panel.getByText(/http.zip/).waitFor();
   await panel.getByRole('button',{name:'Проверить локально / повторить'}).click();
   await panel.getByText(/SHA256 совпал/).waitFor();
   assert.equal(posts,1);assert.deepEqual(ledger.pending(s.owner),[]);assert.deepEqual(external,[]);assert.deepEqual(errors,[]);assert.deepEqual(sockets,[]);
   await page.screenshot({path:'screenshots/blomp-http-fixture-'+width+'.png'});
   results.push({width,posts,external,errors,sockets,passed:true});
  }finally{await ctx.close();}
 }
}finally{await browser.close();await s.close();adapter.close();ledger.close();await rm(dir,{recursive:true,force:true});await writeFile('screenshots/blomp-http.json',JSON.stringify(results,null,2));}
