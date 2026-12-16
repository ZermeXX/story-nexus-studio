import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const origin='http://127.0.0.1:4173';
const browser=await chromium.launch();
await mkdir('/tmp/blomp-ui-screens',{recursive:true});
try{
 for(const width of [1600,390]){
  const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
  const external=[],errors=[];
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===origin||['data:','blob:'].includes(u.protocol))return r.continue();external.push(u.origin);return r.abort()});
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(String(e)));
  try{
   const response=await page.goto(origin+'/deployment/blomp-ui-fixture.html');
   assert.equal(response?.status(),200);
   const panel=page.locator('[data-blomp-mock]');await panel.waitFor();
   const write=page.getByRole('button',{name:'Симуляция write_probe'});
   assert.equal(await write.isDisabled(),true);
   assert.equal(await page.getByRole('button',{name:'Проверить подключение и место'}).count(),0);
   await page.getByRole('button',{name:'Симуляция read_only'}).click();
   assert.match(await panel.getByRole('status').innerText(),/запись не проверялась/);
   await page.getByLabel('Output required GB').fill('1');
   await page.getByRole('checkbox',{name:'Подтверждаю только симуляцию записи'}).check();
   await write.click();assert.match(await panel.getByRole('status').innerText(),/Достаточность места не подтверждена/);
   assert.equal(await write.isDisabled(),true);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   await page.screenshot({path:'/tmp/blomp-ui-screens/mock-'+width+'.png',fullPage:true});
   for(const provider of ['drive','mega','koofr','webdav']){
    await page.getByLabel('Output cloud provider').selectOption(provider);
    assert.equal(await panel.count(),0);
    if(provider!=='drive')assert.equal(await page.getByRole('button',{name:'Проверить подключение и место'}).isDisabled(),true);
   }
   await page.getByLabel('Output cloud provider').selectOption('blomp');
   assert.equal(await panel.getByRole('status').count(),0);
   assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
   console.log('BLOMP_UI_PASS width='+width+' external=0 errors=0');
  }finally{await ctx.close()}
 }
}finally{await browser.close()}
