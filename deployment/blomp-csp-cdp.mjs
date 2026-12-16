import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,writeFile} from 'node:fs/promises';
const origin='http://127.0.0.1:4173',target='http://127.0.0.1:4174/csp-probe';
const report={passed:false,positive:{},application:{},native:{},cdp:{network:[],log:[]}};
await mkdir('evidence',{recursive:true});
const save=()=>writeFile('evidence/csp-cdp.json',JSON.stringify(report,null,2));
let hits=0;
const server=createServer((req,res)=>{
 if(req.url==='/csp-probe'){hits++;res.writeHead(200,{'Access-Control-Allow-Origin':'*','Cache-Control':'no-store'});res.end('probe-ok')}
 else{res.writeHead(200,{'Content-Type':'text/html'});res.end('<!doctype html><title>Control</title>')}
});
let browser;
try{
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(4174,'127.0.0.1',resolve)});
 browser=await chromium.launch();
 const ctx=await browser.newContext({serviceWorkers:'block'});
 // Test-only main-world capture before application installs its egress wrapper.
 await ctx.addInitScript(()=>{
  const native=window.fetch.bind(window);
  const events=[];
  document.addEventListener('securitypolicyviolation',e=>{
   if(e.effectiveDirective==='connect-src'&&e.blockedURI.startsWith('http://127.0.0.1:4174'))
    events.push({directive:e.effectiveDirective,blocked:e.blockedURI,disposition:e.disposition});
  });
  Object.defineProperty(window,'__localCspTest',{value:{native,events},configurable:false});
 });
 const page=await ctx.newPage();
 await page.goto('http://127.0.0.1:4174/control');
 report.positive.ok=await page.evaluate(async t=>(await (await fetch(t,{cache:'no-store'})).text())==='probe-ok',target);
 report.positive.hits=hits;
 const response=await page.goto(origin+'/story-nexus-studio/');
 await page.locator('#crown-splash').waitFor({state:'detached'});
 report.httpStatus=response?.status();
 report.meta=await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
 report.header=response?.headers()['content-security-policy']??null;
 const cdp=await ctx.newCDPSession(page);
 await cdp.send('Network.enable');await cdp.send('Log.enable');
 const requestIds=new Set();
 cdp.on('Network.requestWillBeSent',e=>{if(e.request.url===target)requestIds.add(e.requestId)});
 cdp.on('Network.loadingFailed',e=>{if(requestIds.has(e.requestId)||e.blockedReason==='csp')report.cdp.network.push({matchedTarget:requestIds.has(e.requestId),blockedReason:e.blockedReason??null})});
 cdp.on('Log.entryAdded',({entry:e})=>{if(e.source==='security'&&e.text.includes(target))report.cdp.log.push({source:e.source,level:e.level,mentionsTarget:true,mentionsCsp:/content security policy/i.test(e.text)})});
 report.sameOrigin=await page.evaluate(async()=> (await fetch(location.href,{cache:'no-store'})).ok);
 let before=hits;
 report.application=await page.evaluate(async t=>{let rejected=false,guard=false;try{await fetch(t)}catch(e){rejected=true;guard=e.message==='EXTERNAL_NETWORK_DISABLED'}return {rejected,guard}},target);
 report.application.hits=hits-before;
 before=hits;
 report.native=await page.evaluate(async t=>{
  let rejected=false;try{await window.__localCspTest.native(t,{cache:'no-store'})}catch{rejected=true}
  await new Promise(r=>setTimeout(r,1500));
  return {rejected,events:[...window.__localCspTest.events]};
 },target);
 report.native.hits=hits-before;
 await save();
 assert.equal(report.httpStatus,200);
 assert(report.positive.ok&&report.positive.hits===1&&report.sameOrigin);
 assert(report.meta?.split(';').some(s=>s.trim()==="connect-src 'self'"));
 assert(report.application.rejected&&report.application.guard&&report.application.hits===0);
 assert(report.native.rejected&&report.native.hits===0);
 assert(report.native.events.some(e=>e.directive==='connect-src'&&e.disposition==='enforce'&&e.blocked.startsWith('http://127.0.0.1:4174')));
 assert(report.cdp.network.some(e=>e.blockedReason==='csp'));
 assert(report.cdp.log.some(e=>e.mentionsCsp));
 report.passed=true;
}catch(e){report.errorType=e.name;console.error('CSP_CDP_FAILED',e.name)}
finally{if(browser)await browser.close();if(server.listening)await new Promise(r=>server.close(r));await save();console.log('CSP_CDP_RESULT',JSON.stringify(report))}
if(!report.passed)process.exitCode=1;
