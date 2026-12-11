import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
const origin='http://127.0.0.1:4173';
const studios=[['Script','verbaflow'],['Voice','voice'],['Art','art'],['Montage','combine'],['Ambient','loop'],['Cover','thumb'],['Growth','seo']];
const report={checks:[],external:[],pageErrors:[],passed:false};
await mkdir('screenshots',{recursive:true});
const browser=await chromium.launch();
try{
 for(const [width,height] of [[1600,1000],[390,844]]){
  const ctx=await browser.newContext({viewport:{width,height},serviceWorkers:'block'});
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===origin||['data:','blob:'].includes(u.protocol))return r.continue();report.external.push(u.href);return r.abort()});
  const page=await ctx.newPage();
  page.on('pageerror',e=>report.pageErrors.push(String(e)));
  page.on('websocket',w=>report.external.push(w.url()));
  try{
   await page.goto(origin+'/story-nexus-studio/');
   await page.locator('#crown-splash').waitFor({state:'detached'});
   for(const [name,id] of studios){
    const check={name,width,height,passed:false};
    try{
     await page.locator('button[title="Nexus '+name+'"]').click({timeout:10000});
     const hero=page.locator('.neon-hero[data-studio="'+id+'"]');
     await hero.waitFor({state:'visible',timeout:10000});
     await page.waitForFunction(s=>{const img=document.querySelector('.neon-hero[data-studio="'+s+'"] img');return img&&img.complete&&img.naturalWidth>0},id,{timeout:10000});
     const layout=await page.evaluate(()=>({viewport:innerWidth,width:document.documentElement.scrollWidth}));
     if(layout.width>layout.viewport+1)throw Error('Horizontal overflow '+JSON.stringify(layout));
     await page.screenshot({path:'screenshots/recovery-'+id+'-'+width+'.png',fullPage:true});
     check.passed=true;check.layout=layout;
    }catch(e){check.error=String(e);try{await page.screenshot({path:'screenshots/recovery-failed-'+id+'-'+width+'.png',fullPage:true})}catch(captureError){check.captureError=String(captureError)}}
    report.checks.push(check);
   }
  }finally{await ctx.close()}
 }
}finally{
 await browser.close();
 report.passed=report.checks.length===14&&report.checks.every(c=>c.passed)&&!report.external.length&&!report.pageErrors.length;
 await writeFile('screenshots/recovery-seven-studios.json',JSON.stringify(report,null,2));
}
if(!report.passed)throw Error('Seven studio visual smoke failed: '+JSON.stringify(report));
