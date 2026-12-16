import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
const origin='http://127.0.0.1:4173', out='evidence';
await mkdir(out,{recursive:true});
const browser=await chromium.launch();
const report={passed:false,csp:[],pat:[]};
const save=()=>writeFile(out+'/csp-pat.json',JSON.stringify(report,null,2));
let hits=0;
const probe=createServer((req,res)=>{
 if(req.url==='/csp-probe'){hits++;res.writeHead(200,{'Access-Control-Allow-Origin':'*','Cache-Control':'no-store'});res.end('probe-ok');}
 else {res.writeHead(200,{'Content-Type':'text/html'});res.end('<!doctype html><title>Local positive control</title>');}
});
try{
 const row={passed:false};report.csp.push(row);
 let ctx;
 try{
  await new Promise((resolve,reject)=>{probe.once('error',reject);probe.listen(4174,'127.0.0.1',resolve)});
  const target='http://127.0.0.1:4174/csp-probe';
  ctx=await browser.newContext({serviceWorkers:'block'});
  const page=await ctx.newPage();
  // Positive control: actual browser request on second origin, no interception.
  await page.goto('http://127.0.0.1:4174/control');
  row.positiveControl=await page.evaluate(async t=>(await (await fetch(t,{cache:'no-store'})).text())==='probe-ok',target);
  row.positiveHits=hits;
  const response=await page.goto(origin+'/story-nexus-studio/');
  await page.locator('#crown-splash').waitFor({state:'detached'});
  row.httpStatus=response?.status();
  row.deliveredCsp=await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  row.headerCsp=response?.headers()['content-security-policy']??null;
  row.sameOrigin=await page.evaluate(async()=>{try{return (await fetch(location.href,{cache:'no-store'})).ok}catch{return false}});
  const before=hits;
  row.negative=await page.evaluate(async target=>{
   const events=[];
   const listener=e=>{if(e.effectiveDirective==='connect-src')events.push({directive:e.effectiveDirective,blocked:e.blockedURI,disposition:e.disposition});};
   document.addEventListener('securitypolicyviolation',listener);
   let rejected=false;try{await fetch(target,{cache:'no-store'})}catch{rejected=true}
   await new Promise(resolve=>setTimeout(resolve,1500));
   document.removeEventListener('securitypolicyviolation',listener);
   return {rejected,events};
  },target);
  row.negativeHits=hits-before;
  await save();
  assert.equal(row.httpStatus,200);
  assert(row.positiveControl&&row.positiveHits===1&&row.sameOrigin);
  assert(row.deliveredCsp?.split(';').some(s=>s.trim()==="connect-src 'self'"));
  assert(row.negative.rejected);
  assert(row.negative.events.some(e=>e.directive==='connect-src'&&e.disposition==='enforce'&&e.blocked.startsWith('http://127.0.0.1:4174')));
  assert.equal(row.negativeHits,0);
  row.passed=true;
 }catch(e){row.errorType=e.name;console.error('CSP_GATE_FAILED',e.name)}
 finally{if(ctx)await ctx.close();if(probe.listening)await new Promise(resolve=>probe.close(resolve));await save();}
 for(const width of [1600,390]){
  const row={width,passed:false};report.pat.push(row);
  let c;
  try{
  c=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
  const external=[];await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===origin||['data:','blob:'].includes(u.protocol))return r.continue();external.push(u.origin);return r.abort()});
  const p=await c.newPage();p.on('websocket',w=>external.push(w.url()));
  const marker='SYNTHETIC_OFFLINE_PAT_NOT_A_SECRET';
  const open=async()=>{await p.getByRole('button',{name:/GitHub \/ Drive/}).click();await p.locator('#gh-modal').waitFor({state:'visible'})};
  await p.goto(origin+'/story-nexus-studio/');await p.locator('#crown-splash').waitFor({state:'detached'});
  await p.locator('button[title="Nexus Montage"]').click();await open();
  const d=p.locator('#gh-modal'),cloud=d.getByRole('region',{name:'Cloud output settings'});
  await d.locator('#gh-token').fill(marker);await d.locator('#gh-repo').fill('ZermeXX/story-nexus-render');await d.locator('#gh-branch').fill('main');
  await cloud.getByLabel('Output cloud provider').selectOption('blomp');await cloud.getByLabel('Output cloud path').fill('synthetic/acceptance');await cloud.getByLabel('Output required GB').fill('2');
  await cloud.locator('[data-blomp-mock]').getByRole('button',{name:'Симуляция read_only'}).click();
  await d.getByRole('button',{name:'Сохранить конфигурацию',exact:true}).click();await d.waitFor({state:'detached'});
  const inspect=()=>p.evaluate(marker=>({localClean:!Object.values(localStorage).some(v=>v.includes(marker)),sessionPresent:Object.values(sessionStorage).some(v=>v.includes(marker)),preferencesClean:Object.keys(localStorage).filter(k=>k.startsWith('nexus.cloud-output.v1:')).every(k=>Object.keys(JSON.parse(localStorage.getItem(k))).sort().join(',')==='path,provider,requiredBytes')}),marker);
  const before=await inspect();row.before=before;await save();assert(before.localClean&&before.sessionPresent&&before.preferencesClean);
  await p.reload();await p.locator('#crown-splash').waitFor({state:'detached'});await p.locator('button[title="Nexus Montage"]').click();await open();
  const after=await inspect();row.after=after;await save();assert(after.localClean&&after.sessionPresent&&after.preferencesClean);
  assert.equal(await cloud.locator('[data-blomp-mock]').getByRole('status').count(),0);
  const fresh=await c.newPage();await fresh.goto(origin+'/story-nexus-studio/');row.freshTabClean=await fresh.evaluate(m=>!Object.values(sessionStorage).some(v=>v.includes(m)),marker);await fresh.close();await save();assert(row.freshTabClean);

  row.external=external.length;await save();assert.deepEqual(external,[]);row.passed=true;
  }catch(e){row.errorType=e.name;console.error('PAT_GATE_FAILED',width,e.name)}
  finally{if(c)await c.close();await save();}
 }
 report.passed=report.csp.length===1&&report.csp.every(r=>r.passed)&&report.pat.length===2&&report.pat.every(r=>r.passed);
}finally{await browser.close();await save();}
if(!report.passed)process.exitCode=1;
