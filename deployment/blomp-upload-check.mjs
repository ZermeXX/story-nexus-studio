import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,writeFile,mkdtemp,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const origin='http://127.0.0.1:4173';
await mkdir('screenshots',{recursive:true});
const browser=await chromium.launch();
const report=[];
try{
 for(const width of [1600,390]){
  const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
  const external=[],errors=[],sockets=[];
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===origin||['data:','blob:'].includes(u.protocol))return r.continue();external.push(u.origin);return r.abort()});
  const page=await ctx.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  page.on('websocket',w=>{if(new URL(w.url()).host!==new URL(origin).host)sockets.push('EXTERNAL_SOCKET')});
  try{
   await page.goto(origin+'/story-nexus-studio/');
   await page.locator('#crown-splash').waitFor({state:'detached',timeout:30000});
   await page.locator('button[title="Nexus Ambient"]').click();
   await page.getByRole('button',{name:/Google Drive/i}).filter({hasNotText:/Sign in/}).first().count();
   const section=page.getByRole('region',{name:'Загрузка файлов в облако'});
   if(!await section.isVisible()){
    const trigger=page.locator('button').filter({hasText:/Загрузить|Google Drive/});
    const matching=await trigger.all();
    for(const candidate of matching){if(await candidate.isVisible()&&(await candidate.innerText()).includes('Google Drive')){await candidate.click();break;}}
   }
   await section.waitFor({state:'visible'});
   const google=section.getByRole('button',{name:'Google Drive',exact:true}),blomp=section.getByRole('button',{name:'Blomp',exact:true});
   assert.equal(await google.getAttribute('aria-pressed'),'true');
   const driveInput=section.locator('input[type="file"]').first();
   assert.match(await driveInput.getAttribute('accept'),/video/);
   await section.screenshot({path:'screenshots/google-'+width+'.png'});
   await blomp.click();
   const panel=section.locator('[data-blomp-upload-mock]');
   await panel.waitFor({state:'visible'});
   const input=panel.locator('input[type=file]');
   const start=panel.getByRole('button',{name:'Проверить локально / повторить'});
   const cancel=panel.getByRole('button',{name:'Отменить'});
   const clear=panel.getByRole('button',{name:'Очистить'});
   await input.setInputFiles({name:'evidence.zip',mimeType:'application/zip',buffer:Buffer.from('PK\x03\x04 synthetic')});
   await panel.getByText('evidence.zip',{exact:false}).waitFor();
   await google.click();assert.equal(await panel.isVisible(),false);
   await blomp.click();await panel.getByText('evidence.zip',{exact:false}).waitFor();
   await start.click();await panel.getByText(/SHA256 совпал/).waitFor();
   await panel.screenshot({path:'screenshots/blomp-'+width+'.png'});
   await clear.click();
   const dt=await page.evaluateHandle(()=>{const d=new DataTransfer();d.items.add(new File([new Uint8Array(1024*1024*8)],'cancel.zip'));return d;});
   await panel.locator('[class*="border-dashed"]').dispatchEvent('drop',{dataTransfer:dt});
   await start.click();await cancel.click();await panel.getByText(/Отменено/).waitFor();
   await start.click();await panel.getByText(/SHA256 совпал/).waitFor();
   await clear.click();
   await input.setInputFiles({name:'empty.zip',mimeType:'application/zip',buffer:Buffer.alloc(0)});
   await panel.getByRole('status').getByText(/отклонены/).waitFor();
   assert.equal(await start.isDisabled(),true);
   const quotaDir=await mkdtemp(join(tmpdir(),'blomp-quota-'));
   try{
    const quotaFiles=['quota-a.zip','quota-b.zip'].map(name=>join(quotaDir,name));
    for(const file of quotaFiles)await writeFile(file,Buffer.alloc(32*1024*1024));
    await input.setInputFiles(quotaFiles);
    console.log('QUOTA_FIXTURES',width,JSON.stringify(await Promise.all(quotaFiles.map(async file=>({name:file.split('/').pop(),bytes:(await stat(file)).size})))));
    console.log('QUOTA_QUEUE_BEFORE',width,await panel.innerText());
   await start.click();await panel.getByText(/LOCAL_MOCK_QUOTA_EXCEEDED/).waitFor();
   assert.equal(await panel.getByText(/SHA256 совпал/).count(),1);
   }finally{
    try{console.log('QUOTA_QUEUE_FINAL',width,await panel.innerText());}
    finally{await rm(quotaDir,{recursive:true,force:true});}
   }
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   assert.deepEqual(external,[]);assert.deepEqual(errors,[]);assert.deepEqual(sockets,[]);
   report.push({width,passed:true,external,errors,sockets});console.log('BLOMP_UPLOAD_PASS',width);
  }finally{await ctx.close();}
 }
}finally{await writeFile('screenshots/blomp-upload.json',JSON.stringify(report,null,2));await browser.close();}
