import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
const origin='http://127.0.0.1:4173', out='evidence';
await mkdir(out,{recursive:true});
const browser=await chromium.launch();
const report={passed:false,csp:[],pat:[]};
try{
 const ctx=await browser.newContext({serviceWorkers:'block'});
 const page=await ctx.newPage();
 // The forbidden target is a second loopback origin, not Blomp or any external service.
 // No Playwright route interception for this CSP probe.
 await page.goto(origin+'/story-nexus-studio/');
 const result=await page.evaluate(async()=>{
  const target='http://127.0.0.1:4174/csp-probe';
  const violation=new Promise(resolve=>document.addEventListener('securitypolicyviolation',e=>{if(e.effectiveDirective==='connect-src')resolve({directive:e.effectiveDirective,blocked:e.blockedURI,disposition:e.disposition});},{once:true}));
  let rejected=false;try{await fetch(target)}catch{rejected=true}
  const event=await Promise.race([violation,new Promise(resolve=>setTimeout(()=>resolve(null),3000))]);
  return {rejected,event};
 });
 assert(result.rejected&&result.event?.directive==='connect-src'&&result.event.disposition==='enforce');
 assert(result.event.blocked.startsWith('http://127.0.0.1:4174'));
 report.csp.push({passed:true,...result});
 await ctx.close();
 for(const width of [1600,390]){
  const c=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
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
  const before=await inspect();assert(before.localClean&&before.sessionPresent&&before.preferencesClean);
  await p.reload();await p.locator('#crown-splash').waitFor({state:'detached'});await p.locator('button[title="Nexus Montage"]').click();await open();
  const after=await inspect();assert(after.localClean&&after.sessionPresent&&after.preferencesClean);
  assert.equal(await cloud.locator('[data-blomp-mock]').getByRole('status').count(),0);
  const fresh=await c.newPage();await fresh.goto(origin+'/story-nexus-studio/');assert(await fresh.evaluate(m=>!Object.values(sessionStorage).some(v=>v.includes(m)),marker));await fresh.close();
  assert.deepEqual(external,[]);report.pat.push({width,passed:true,before,after,freshTabClean:true,external:0});await c.close();
 }
 report.passed=true;
}finally{await browser.close();await writeFile(out+'/csp-pat.json',JSON.stringify(report,null,2))}
