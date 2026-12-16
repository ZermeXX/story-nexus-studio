import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const origin='http://127.0.0.1:4173';
const browser=await chromium.launch();
await mkdir('/tmp/blomp-full-ui',{recursive:true});
try{
 for(const width of [1600,390]){
  const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
  const external=[],errors=[],sockets=[];
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===origin||['data:','blob:'].includes(u.protocol))return r.continue();external.push(u.origin);return r.abort()});
  const page=await ctx.newPage();
  page.on('pageerror',()=>errors.push('PAGE_ERROR'));
  page.on('websocket',w=>{if(new URL(w.url()).host!==new URL(origin).host)sockets.push('EXTERNAL_SOCKET')});
  try{
   await page.goto(origin+'/');
   await page.locator('#crown-splash').waitFor({state:'detached',timeout:30000});
   await page.locator('button[title="Nexus Montage"]').click();
   const open=async()=>{await page.getByRole('button',{name:/GitHub \/ Drive/}).click();await page.locator('#gh-modal').waitFor({state:'visible'});};
   await open();
   const dialog=page.locator('#gh-modal'), cloud=dialog.getByRole('region',{name:'Cloud output settings'});
   const provider=cloud.getByLabel('Output cloud provider');
   await dialog.locator('#gh-token').fill('SYNTHETIC_OFFLINE_PAT_NOT_A_SECRET');
   await dialog.locator('#gh-repo').fill('ZermeXX/story-nexus-render');
   await dialog.locator('#gh-branch').fill('main');
   await provider.selectOption('blomp');
   const panel=cloud.locator('[data-blomp-mock]');
   const read=panel.getByRole('button',{name:'Симуляция read_only'});
   const write=panel.getByRole('button',{name:'Симуляция write_probe'});
   const consent=panel.getByRole('checkbox');
   assert.equal(await cloud.getByRole('button',{name:'Проверить подключение и место'}).count(),0);
   assert.equal(await dialog.locator('#gh-token').inputValue(),'SYNTHETIC_OFFLINE_PAT_NOT_A_SECRET');
   await read.click();assert.match(await panel.getByRole('status').innerText(),/запись не проверялась/);
   await cloud.getByLabel('Output required GB').fill('1');
   await consent.check();await write.click();
   assert.match(await panel.getByRole('status').innerText(),/Достаточность места не подтверждена/);
   assert.equal(await write.isDisabled(),true);
   assert.equal(await dialog.evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   await panel.screenshot({path:'/tmp/blomp-full-ui/mock-'+width+'.png'});
   await consent.check();await dialog.locator('#gh-branch').fill('experiment/synthetic');
   assert.equal(await write.isDisabled(),true);assert.equal(await panel.getByRole('status').count(),0);
   await dialog.locator('#gh-branch').fill('main');
   await read.click();await cloud.getByLabel('Output cloud path').fill('synthetic/fixture');
   assert.equal(await panel.getByRole('status').count(),0);
   for(const p of ['drive','mega','koofr','webdav']){
    await provider.selectOption(p);assert.equal(await panel.count(),0);
    if(p!=='drive')assert.equal(await cloud.getByRole('button',{name:'Проверить подключение и место'}).isEnabled(),true);
   }
   await provider.selectOption('blomp');assert.equal(await panel.getByRole('status').count(),0);
   await dialog.getByRole('button',{name:'Закрыть',exact:true}).click();
   await dialog.waitFor({state:'detached'});
   await page.locator('button[title="Nexus Ambient"]').click();
   await open();
   assert.equal(await dialog.locator('#gh-token').inputValue(),'');
   assert.equal(await dialog.getByLabel('Output cloud provider').inputValue(),'drive');
   await dialog.getByRole('button',{name:'Закрыть',exact:true}).click();
   // Save only synthetic nonsecret output settings, then reload the actual app.
   await page.locator('button[title="Nexus Montage"]').click();await open();
   await dialog.locator('#gh-repo').fill('ZermeXX/story-nexus-render');
   await dialog.locator('#gh-branch').fill('main');
   await provider.selectOption('blomp');
   await cloud.getByLabel('Output cloud path').fill('synthetic/Histoviva');
   await cloud.getByLabel('Output required GB').fill('2');
   await read.click();
   await dialog.getByRole('button',{name:'Сохранить конфигурацию',exact:true}).click();
   await dialog.waitFor({state:'detached'});
   await page.reload();await page.locator('#crown-splash').waitFor({state:'detached',timeout:30000});
   await page.locator('button[title="Nexus Montage"]').click();await open();
   assert.equal(await provider.inputValue(),'blomp');
   assert.equal(await cloud.getByLabel('Output cloud path').inputValue(),'synthetic/Histoviva');
   assert.equal(await cloud.getByLabel('Output required GB').inputValue(),'2');
   assert.equal(await panel.getByRole('status').count(),0);
   assert.equal(await write.isDisabled(),true);
   await dialog.getByRole('button',{name:'Закрыть',exact:true}).click();
   console.log('BLOMP_PERSISTENCE_PASS width='+width);
   assert.deepEqual(external,[]);assert.deepEqual(errors,[]);assert.deepEqual(sockets,[]);
   console.log('BLOMP_FULL_UI_PASS width='+width+' external=0 errors=0 sockets=0');
  }finally{await ctx.close()}
 }
}finally{await browser.close()}
