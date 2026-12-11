// Re-run existing preview acceptance after local font integration.
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
await mkdir('screenshots',{recursive:true});
const browser=await chromium.launch();
const page=await browser.newPage({viewport:{width:1600,height:1000}});
const results=[];
const responsive=[];
const compact=[];
const scrollChecks=[];
const studios=['Script','Voice','Art','Montage','Cover','Growth'];
try {
  await page.route('**/assets/*.js',route=>route.request().resourceType()==='script'?route.abort():route.continue());
  await page.goto('http://127.0.0.1:4173/story-nexus-studio/');
  const splash=page.locator('#crown-splash');
  await splash.waitFor({state:'visible'});
  const brand=await page.evaluate(async()=>{
    const img=document.querySelector('#crown-splash img');
    await img.decode();
    const links=[...document.querySelectorAll('link[rel="icon"]')];
    const icons=await Promise.all(links.map(async l=>{const response=await fetch(l.href);return {url:l.href,ok:response.ok,type:response.headers.get('content-type')};}));
    return {logo:img.currentSrc,width:img.naturalWidth,height:img.naturalHeight,animation:getComputedStyle(img).animationName,icons};
  });
  await writeFile('screenshots/brand.json',JSON.stringify(brand,null,2));
  if(!brand.logo.endsWith('/crown-studio-logo.png')||!brand.width||brand.animation==='none'||brand.icons.length!==2||brand.icons.some(i=>!i.ok||!i.type?.startsWith('image/')))throw new Error('Crown branding failed');
  await page.screenshot({path:'screenshots/crown-splash.png'});
  await page.unroute('**/assets/*.js');
  await page.reload();
  await splash.waitFor({state:'detached'});
  await page.getByLabel('New project name',{exact:true}).waitFor();
  const icons=await page.evaluate(async()=>{
    return Promise.all(['help','export','storage','ai-models','settings'].map(async name=>{
      const image=new Image(); image.src=new URL('premium-neon/'+name+'.png',document.baseURI).href;
      try{await image.decode();return {name,loaded:true,width:image.naturalWidth,height:image.naturalHeight};}
      catch{return {name,loaded:false};}
    }));
  });
  await writeFile('screenshots/icons.json',JSON.stringify(icons,null,2));
  if(icons.some(i=>!i.loaded))throw new Error('Original PNG decode failed');
  const cssIcons=await page.evaluate(async()=>{
    const rules=[...document.styleSheets].flatMap(s=>{try{return [...s.cssRules]}catch{return []}});
    const results=[];
    for(const name of ['help','export','storage','ai-models','settings']){
      const rule=rules.filter(r=>r.style?.backgroundImage?.includes('/'+name+'.png')).at(-1);
      if(!rule){results.push({name,loaded:false,reason:'CSS rule missing'});continue;}
      const selector=rule.selectorText;
      const pseudo=selector.match(/::(before|after)$/)?.[0];
      const el=document.querySelector(selector.replace(/::(before|after)$/,''));
      const background=el?getComputedStyle(el,pseudo||null).backgroundImage:rule.style.backgroundImage;
      const url=background.match(/url\(["']?([^"')]+)["']?\)/)?.[1];
      const image=new Image();
      try{image.src=new URL(url,document.baseURI).href;await image.decode();results.push({name,selector,matched:!!el,background,url:image.src,loaded:true});}
      catch{results.push({name,selector,matched:!!el,background,loaded:false});}
    }
    return results;
  });
  await writeFile('screenshots/css-icons.json',JSON.stringify(cssIcons,null,2));
  if(cssIcons.some(i=>!i.loaded))throw new Error('CSS PNG decode failed');
  await page.screenshot({path:'screenshots/home.png',fullPage:true});
  const hubButton=page.getByRole('button',{name:/^Connection Hub$|^Центр подключений$/});
  await hubButton.click();
  const hubHeading=page.locator('[aria-label="Nexus Connection Hub"] h2');
  await hubHeading.waitFor({state:'visible'});
  const hubIcon=await hubHeading.evaluate(el=>getComputedStyle(el,'::before').backgroundImage);
  await writeFile('screenshots/hub-icon.json',JSON.stringify({background:hubIcon},null,2));
  if(!hubIcon.includes('/ai-models.png'))throw new Error('AI Models icon binding failed');
  await hubButton.click();
  for(const [workspace,format,name,modules] of [
    ['histoviva','video','HISTOVIVA CI Preview',studios],
    ['the_whisker_trio','video','The Whisker Trio CI Preview',studios],
    ['the_whisker_trio','ambient','The Whisker Trio Ambient CI Preview',['Ambient']]
  ]){
    try {
      await page.getByLabel('Isolated workspace',{exact:true}).selectOption(workspace);
      await page.getByLabel('Project format',{exact:true}).selectOption(format);
      await page.getByLabel('New project name',{exact:true}).fill(name);
      await page.getByRole('button',{name:/Create isolated project|Создать независимый проект/}).click();
      await page.locator('.nexus-header-context strong').filter({hasText:name}).waitFor();
      for(const studio of modules){
        try {
          const button=page.locator('button[title="Nexus '+studio+'"]');
          await button.focus();
          await page.keyboard.press('Tab');
          const forward=await button.evaluate(el=>document.activeElement!==document.body&&document.activeElement!==el);
          await page.keyboard.press('Shift+Tab');
          const returned=await button.evaluate(el=>el===document.activeElement);
          if(!forward||!returned)throw new Error('Keyboard focus roundtrip failed: '+studio);
          await page.keyboard.press('Enter');
          await page.waitForFunction(s=>document.querySelector('button[title="Nexus '+s+'"]')?.getAttribute('aria-pressed')==='true',studio);
          await page.screenshot({path:'screenshots/'+workspace+'-'+format+'-'+studio+'.png',fullPage:true});
          if(studio==='Script'&&workspace==='histoviva'){
            for(const width of [1600,390]){
              await page.setViewportSize({width,height:width===390?844:1000});
              const source=page.getByLabel('Nexus Script source text',{exact:true});
              const working=page.getByLabel('Nexus Script working text',{exact:true});
              const tools=page.getByRole('group',{name:'Nexus Script tools',exact:true});
              const process=page.getByRole('button',{name:'Переработать сценарий',exact:true});
              const metrics=await page.evaluate(()=>{
                const rect=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y+scrollY,width:r.width,height:r.height}};
                const group=document.querySelector('[aria-label="Nexus Script tools"]');
                return {viewport:innerWidth,pageHeight:document.documentElement.scrollHeight,source:rect(document.querySelector('[aria-label="Nexus Script source text"]')),working:rect(document.querySelector('[aria-label="Nexus Script working text"]')),tools:rect(group),buttons:[...group.querySelectorAll('button')].map(rect)};
              });
              await process.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
              await page.waitForTimeout(200);
              metrics.processing=await process.evaluate(el=>{const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {reachable:!!hit&&el.contains(hit),disabled:el.disabled,scrollY,top:r.top,bottom:r.bottom};});
              await page.screenshot({path:'screenshots/script-processing-'+width+'.png'});
              await writeFile('screenshots/script-acceptance-'+width+'.json',JSON.stringify(metrics,null,2));
              if(!metrics.processing.reachable||metrics.source.width<=0||metrics.working.width<=0||metrics.buttons.length!==5|| (width===1600&&new Set(metrics.buttons.map(b=>Math.round(b.y))).size!==1))throw new Error('Script layout acceptance failed at '+width);

              await source.scrollIntoViewIfNeeded();
              await page.screenshot({path:'screenshots/script-editor-viewport-'+width+'.png'});
              const hit=await source.evaluate(el=>{const r=el.getBoundingClientRect();const x=r.left+r.width/2,y=Math.max(0,r.top)+Math.min(r.bottom,innerHeight)/2-Math.max(0,r.top)/2;return document.elementFromPoint(x,y)===el;});
              if(!hit)throw new Error('Script source editor obscured at '+width);
              if(width===390){
                await page.getByRole('button',{name:/Открыть текстовый редактор|Open text editor/}).click();
                const dialog=page.getByRole('dialog',{name:'Nexus Script focus editor'});
                await dialog.waitFor({state:'visible'});
                await page.screenshot({path:'screenshots/script-mobile-focus.png'});
                await page.keyboard.press('Escape');
                await dialog.waitFor({state:'hidden'});
              }
            }
            await page.setViewportSize({width:1600,height:1000});
          }
          if(studio==='Ambient'){
            for(const width of [1600,390]){
              await page.setViewportSize({width,height:width===390?844:1000});
              await page.locator('[aria-label="Scoped Loop settings"]').scrollIntoViewIfNeeded();
              await page.screenshot({path:'screenshots/ambient-viewport-'+width+'.png'});
              await page.getByRole('button',{name:'Loop preset 5 hours',exact:true}).click();
              if(await page.getByLabel('Exact loop hours').inputValue()!=='5')throw new Error('Ambient duration preset failed');
              await page.getByRole('button',{name:'Loop preset 3 hours',exact:true}).click();
              if(await page.getByLabel('Exact loop hours').inputValue()!=='3')throw new Error('Ambient duration reset failed');
            }
            await page.setViewportSize({width:1600,height:1000});
          }
          if(studio==='Ambient'&&format==='ambient'){
            const panel=page.getByRole('region',{name:'Scoped timeline and mastering'});
            await panel.getByRole('button',{name:'Add timeline slot',exact:true}).click();
            await panel.getByLabel('Slot title 1',{exact:true}).fill('CI synthetic scene');
            await panel.getByLabel('Slot filename 1',{exact:true}).fill('synthetic.mp4');
            await panel.getByLabel('Slot duration 1',{exact:true}).fill('10800');
            await panel.getByRole('button',{name:'Add insert to slot 1',exact:true}).click();
            await panel.getByLabel('Insert filename 1.1',{exact:true}).fill('insert.mp4');
            if(await panel.getByLabel('Insert filename 1.1',{exact:true}).inputValue()!=='insert.mp4')throw Error('Insert edit failed');
            await panel.getByRole('button',{name:'Remove insert 1.1',exact:true}).click();
            if(await panel.getByLabel('Insert filename 1.1',{exact:true}).count())throw Error('Insert removal failed');
            const render=page.getByRole('region',{name:'Scoped render settings'});
            await render.getByLabel('Render crf',{exact:true}).fill('20');
            await render.getByLabel('Render audio bitrate',{exact:true}).selectOption('256');
            await render.getByText('Embedded audio',{exact:true}).click();
            await panel.getByLabel('Export Drive folder ID',{exact:true}).fill('CI_LOCAL_ONLY');
            const pending=page.waitForEvent('download',{timeout:10000});
            await panel.getByRole('button',{name:'Download loop manifest JSON',exact:true}).click();
            const download=await pending;
            await download.saveAs('screenshots/ambient-test-manifest.json');
            const manifest=JSON.parse(await (await import('node:fs/promises')).readFile('screenshots/ambient-test-manifest.json','utf8'));
            if(manifest.timeline_slots[0].slot_duration_sec!==10800||manifest.timeline_slots[0].inserts.length!==0||manifest.export_settings.crf!==20||manifest.export_settings.audio_bitrate!=='256k')throw Error('Downloaded manifest mismatch');
            await panel.getByLabel('integrated_lufs',{exact:true}).fill('-16');
            if(await panel.getByLabel('integrated_lufs',{exact:true}).inputValue()!=='-16')throw Error('Mastering edit failed');
            await writeFile('screenshots/ambient-functional.json',JSON.stringify({scene:true,insertAdded:true,insertRemoved:true,download:true,videoQuality:20,audioBitrate:256,targetLoudness:-16},null,2));
          }
          const layout=await page.evaluate(()=>{
            const el=document.querySelector('.nexus-workspace-content > fieldset');
            const rect=el?.getBoundingClientRect();
            return {pageHeight:document.documentElement.scrollHeight,viewportHeight:innerHeight,studioTop:rect?Math.round(rect.top+scrollY):null,studioHeight:rect?Math.round(rect.height):null,horizontalOverflow:Math.max(0,document.documentElement.scrollWidth-innerWidth)};
          });
          const tabs=page.locator('.nexus-v10-tool-tabs');
          if(await tabs.count()){
            const buttons=tabs.locator('button');
            const inputs=()=>page.locator('.nexus-workspace-content > fieldset').evaluate(el=>Array.from(el.querySelectorAll('input:not([type=file]),textarea,select')).map(x=>[x.value,x.checked]));
            await buttons.first().click();
            const before=JSON.stringify(await inputs());
            for(let i=1;i<await buttons.count();i++){
              await buttons.nth(i).click();
              if(await buttons.nth(i).getAttribute('aria-pressed')!=='true')throw new Error('Tool switch failed');
              await page.waitForTimeout(250);
              const visual=await tabs.evaluate(el=>{const b=[...el.querySelectorAll('button')];const active=b.filter(x=>x.getAttribute('aria-pressed')==='true');return {count:active.length,distinct:active.length===1&&b.filter(x=>x!==active[0]).every(x=>getComputedStyle(x).backgroundColor!==getComputedStyle(active[0]).backgroundColor)}});
              if(visual.count!==1||!visual.distinct)throw new Error('Active tab visual state failed: '+JSON.stringify(await tabs.evaluate(el=>[...el.querySelectorAll('button')].map(b=>({label:b.textContent,pressed:b.getAttribute('aria-pressed'),background:getComputedStyle(b).backgroundColor})))));
              compact.push({workspace,studio,tool:await buttons.nth(i).innerText(),...await page.evaluate(()=>({pageHeight:document.documentElement.scrollHeight,studioHeight:Math.round(document.querySelector('.nexus-workspace-content > fieldset').getBoundingClientRect().height)}))});
              await page.screenshot({path:'screenshots/'+workspace+'-'+studio+'-tool-'+i+'.png'});
            }
            await buttons.first().click();
            if(before!==JSON.stringify(await inputs()))throw new Error('Tool switch changed input state');
          }
          if(studio==='Art'){
            const toggle=page.locator('[data-art-compact-toggle]');
            if(await toggle.getAttribute('aria-pressed')!=='true')await toggle.click();
            const rail=page.locator('[data-art-nav]');
            for(let i=0;i<await rail.count();i++){
              await rail.nth(i).click();
              await page.screenshot({path:'screenshots/'+workspace+'-Art-tool-'+i+'.png'});
              compact.push({workspace,studio,tool:await rail.nth(i).innerText(),...await page.evaluate(()=>({pageHeight:document.documentElement.scrollHeight,studioHeight:Math.round(document.querySelector('.nexus-workspace-content > fieldset').getBoundingClientRect().height)}))});
            }
            await rail.first().click();
            if(workspace==='histoviva'){
              const evidence=[];
              for(const width of [1600,390]){
                await page.setViewportSize({width,height:width===390?844:1000});
                const checks=[];
                for(const id of ['import','geometry','transform','mask','effects','timeline','export']){
                  const button=page.locator('[data-art-nav="'+id+'"]');
                  await button.click();
                  const target=page.locator('[data-art-tool="'+id+'"]').first();
                  await target.waitFor({state:'visible'});
                  const buttonState=await button.getAttribute('aria-pressed');
                  await target.evaluate(el=>el.scrollIntoView({block:'start',inline:'nearest'}));
                  const geometry=await target.evaluate(el=>{const r=el.getBoundingClientRect();const x=Math.max(1,Math.min(innerWidth-1,r.left+r.width/2));const y=Math.max(1,Math.min(innerHeight-1,r.top+Math.min(20,r.height/2)));return {top:r.top,width:r.width,height:r.height,hit:el.contains(document.elementFromPoint(x,y)),overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth)};});
                  const controls=target.locator('button:visible:not([disabled]), input:visible:not([disabled]), select:visible:not([disabled]), textarea:visible:not([disabled])');
                  const reachable=await controls.count()>0;
                  if(reachable)await controls.first().click({trial:true,timeout:5000});
                  checks.push({id,buttonState,...geometry,reachable});
                  await page.screenshot({path:'screenshots/art-access-'+width+'-'+id+'.png'});
                }
                const viewport=page.locator('[data-art-viewport]').first();
                await viewport.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest'}));
                await page.screenshot({path:'screenshots/art-viewport-'+width+'.png'});
                evidence.push({width,checks,viewport:await viewport.evaluate(el=>{const r=el.getBoundingClientRect();return {top:r.top,width:r.width,height:r.height,clientHeight:el.clientHeight,scrollHeight:el.scrollHeight};})});
              }
              await writeFile('screenshots/art-accessibility.json',JSON.stringify(evidence,null,2));
              await page.setViewportSize({width:1600,height:1000});
              await rail.first().click();
              if(evidence.some(e=>e.checks.some(c=>c.buttonState!=='true'||c.overflow>0||!c.hit||!c.reachable)))throw Error('Art tool reachability failed');
              const artProof={geometry:[],exports:[],};
              try{
                const canvas=page.locator('[data-art-viewport] canvas').first();
                for(const width of [1600,390]){
                  await page.setViewportSize({width,height:width===390?844:1000});
                  await canvas.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest'}));
                  const m=await canvas.evaluate(el=>{
                    const r=el.getBoundingClientRect(),v=el.closest('[data-art-viewport]'),vr=v.getBoundingClientRect();
                    const points=[.1,.5,.9].flatMap(x=>[.1,.5,.9].map(y=>{const px=r.left+r.width*x,py=r.top+r.height*y;return {x:px,y:py,hit:document.elementFromPoint(px,py)===el};}));
                    return {width:innerWidth,canvasWidth:r.width,canvasHeight:r.height,backingWidth:el.width,backingHeight:el.height,top:r.top,bottom:r.bottom,viewportTop:vr.top,viewportBottom:vr.bottom,scrollTop:v.scrollTop,scrollHeight:v.scrollHeight,clientHeight:v.clientHeight,points};
                  });
                  artProof.geometry.push(m);
                  const dock=page.locator('[data-art-viewport] [role="toolbar"]').first();
                  const buttons=dock.getByRole('button');
                  const dockChecks=[];
                  for(let i=0;i<await buttons.count();i++){
                    const btn=buttons.nth(i);
                    const label=await btn.innerText();
                    let error=null;
                    try{await btn.click({trial:true,timeout:3000});}catch(e){error=String(e);}
                    const metrics=await btn.evaluate(el=>{const r=el.getBoundingClientRect(),d=el.closest('[role="toolbar"]');return {hit:el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),scrollLeft:d.scrollLeft,clientWidth:d.clientWidth,scrollWidth:d.scrollWidth};});
                    dockChecks.push({label,error,...metrics});
                  }
                  m.dock=dockChecks;
                  await page.screenshot({path:'screenshots/art-dock-'+width+'.png'});
                  await canvas.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest'}));
                  await page.screenshot({path:'screenshots/art-canvas-'+width+'.png'});
                }
                await page.setViewportSize({width:1600,height:1000});
                const root=page.locator('[data-art-workspace]');
                await root.locator('[data-art-language="ru"]').click();
                const fixture=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=640;c.height=360;const g=c.getContext('2d');g.fillStyle='#183950';g.fillRect(0,0,640,360);g.fillStyle='#e0ac45';g.fillRect(80,60,240,160);g.fillStyle='#57b9a7';g.beginPath();g.arc(470,220,65,0,Math.PI*2);g.fill();return c.toDataURL('image/png').split(',')[1];});
                const old=await root.locator('[data-art-document-version]').getAttribute('data-art-source-revision');
                await root.locator('input[type="file"][accept="image/*"]').setInputFiles({name:'art-export-fixture.png',mimeType:'image/png',buffer:Buffer.from(fixture,'base64')});
                await page.waitForFunction(old=>document.querySelector('[data-art-document-version]')?.getAttribute('data-art-source-revision')!==old,old);
                for(const [w,h] of [[1920,1080],[3840,2160]]){
                  await root.locator('[data-art-nav="geometry"]').click();
                  const preset=root.locator('[data-art-tool="geometry"]').getByRole('button',{name:new RegExp(w+'\\s*×\\s*'+h)});
                  await preset.first().click();
                  await root.locator('[data-art-nav="export"]').click();
                  const pending=page.waitForEvent('download',{timeout:60000});
                  await root.getByRole('button',{name:'Скачать PNG (Lossless)',exact:true}).click();
                  const download=await pending;
                  const path='screenshots/art-export-'+w+'x'+h+'.png';
                  await download.saveAs(path);
                  const bytes=await (await import('node:fs/promises')).readFile(path);
                  const sha256=(await import('node:crypto')).createHash('sha256').update(bytes).digest('hex');
                  const record={width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20),bytes:bytes.length,sha256};
                  artProof.exports.push(record);
                  if(bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||record.width!==w||record.height!==h)throw Error('Art production PNG dimensions');
                }
                if(artProof.geometry.some(m=>m.dock.length!==7||m.dock.some(c=>c.error||!c.hit)))throw Error('Art dock actionability failed');
                artProof.passed=true;
              }catch(e){artProof.error=String(e);throw e;}finally{
                await writeFile('screenshots/art-production.json',JSON.stringify(artProof,null,2));
                await page.setViewportSize({width:1600,height:1000});
                await rail.first().click();
              }
            }
          }
          const previewSelector={Cover:'[data-cover-preview-panel]',Montage:'[data-v10-montage-preview]',Art:'[data-art-viewport]'}[studio];
          if(previewSelector){
            const preview=page.locator(previewSelector).first();
            await preview.waitFor({state:'visible'});
            await page.evaluate(()=>window.scrollTo(0,0));
            const start=await preview.evaluate(el=>({top:el.getBoundingClientRect().top,ancestors:(()=>{const a=[];for(let p=el.parentElement;p;p=p.parentElement)a.push({tag:p.tagName,cls:p.className,overflow:getComputedStyle(p).overflow,height:p.clientHeight});return a})(),sticky:getComputedStyle(el).position,offset:parseFloat(getComputedStyle(el).top)}));
            const target=Math.max(0,start.top-start.offset)+180;
            await page.evaluate(y=>window.scrollTo(0,y),target);
            await page.waitForTimeout(200);
            const end=await preview.evaluate(el=>({top:el.getBoundingClientRect().top,bottom:el.getBoundingClientRect().bottom,scrollY:window.scrollY,viewport:innerHeight}));
            const passed=start.sticky==='sticky'&&end.scrollY>=target-5&&Math.abs(end.top-start.offset)<=8&&end.bottom>0&&end.top<end.viewport;
            scrollChecks.push({workspace,studio,start,end,target,passed});
            await page.screenshot({path:'screenshots/'+workspace+'-'+studio+'-scroll.png'});
            await page.evaluate(()=>window.scrollTo(0,0));
          }
          const bindings=await page.evaluate(()=>['.nexus-help-trigger','.nexus-card-menu [data-nexus-export]','[aria-label="Persistent project images"] h3','[aria-label="Nexus Connection Hub"] h2','.nexus-workspace-content > details > summary'].map(selector=>{const el=document.querySelector(selector);return {selector,matched:!!el,visible:!!el?.getClientRects().length,before:el?getComputedStyle(el,'::before').backgroundImage:null,after:el?getComputedStyle(el,'::after').backgroundImage:null}}));
          for(const width of [390,768,1024]){
            await page.setViewportSize({width,height:844});
            const metrics=await page.evaluate(()=>({width:innerWidth,pageWidth:document.documentElement.scrollWidth,overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth)}));
            responsive.push({name,studio,...metrics});
            if(width===390&&(name==='HISTOVIVA CI Preview'||studio==='Ambient'))await page.screenshot({path:'screenshots/mobile-'+studio+'.png'});
          }
          await page.setViewportSize({width:1600,height:1000});
          results.push({name,studio,status:'captured',layout,bindings,keyboard:{tab:forward,shiftTab:returned,enter:true}});
          console.log(JSON.stringify({name,studio,layout}));
        }catch(e){results.push({name,studio,status:'failed',error:String(e)});}
      }
    }catch(e){results.push({name,status:'failed',error:String(e)});}
  }

  // Standalone OPFS pilot: disposable context and synthetic bytes, no application storage.
  const pilotContext=await browser.newContext({serviceWorkers:'block'});
  const pilotPage=await pilotContext.newPage();
  const pilotOrigin='http://127.0.0.1:4173';
  const pilotExternal=[];
  const pilot={cases:[],external:pilotExternal};
  try{
    await pilotContext.route('**/*',route=>{
      const u=new URL(route.request().url());
      if(u.origin===pilotOrigin&&u.pathname==='/opfs-pilot-local')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Isolated OPFS pilot</title>'});
      pilotExternal.push(u.origin);return route.abort();
    });
    await pilotPage.goto(pilotOrigin+'/opfs-pilot-local');
    const result=await pilotPage.evaluate(async()=>{
      const MiB=1024*1024, size=2*MiB;
      if(!isSecureContext||!navigator.storage?.getDirectory)throw Error('OPFS unavailable');
      const root=await navigator.storage.getDirectory(), name='histoviva-pilot-'+crypto.randomUUID();
      const dir=await root.getDirectoryHandle(name,{create:true});
      const cases=[], before=await navigator.storage.estimate();
      const hashes=[];
      const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
      let count=0;
      try{
        if(typeof before.quota!=='number'||before.quota-(before.usage??0)<500*MiB)throw Error('Insufficient reported headroom for bounded pilot');
        for(const target of [30,90,100,200]){
          const started=performance.now();
          for(;count<target;count++){
            const bytes=new Uint8Array(size);
            for(let i=0;i<size;i+=65536)crypto.getRandomValues(bytes.subarray(i,Math.min(size,i+65536)));
            const hash=await digest(bytes);
            const handle=await dir.getFileHandle('fixture-'+count+'.bin',{create:true});
            const writer=await handle.createWritable();
            try{await writer.write(bytes);await writer.close();}catch(e){await writer.abort().catch(()=>{});throw e;}
            hashes.push(hash);
          }
          const writeMs=performance.now()-started, readStart=performance.now();
          let verified=0, actualBytes=0;
          for(let i=0;i<target;i++){
            const file=await (await dir.getFileHandle('fixture-'+i+'.bin')).getFile();
            if(file.size!==size||await digest(await file.arrayBuffer())!==hashes[i])throw Error('OPFS integrity mismatch '+i);
            actualBytes+=file.size;verified++;
          }
          cases.push({target,verified,actualBytes,writeMs,readMs:performance.now()-readStart,estimate:await navigator.storage.estimate(),heap:performance.memory?{usedJSHeapSize:performance.memory.usedJSHeapSize,totalJSHeapSize:performance.memory.totalJSHeapSize}:null});
        }
        const abortHandle=await dir.getFileHandle('abort.bin',{create:true});
        const writer=await abortHandle.createWritable();await writer.write(new Uint8Array(1024));await writer.abort();
        if((await abortHandle.getFile()).size!==0)throw Error('Aborted write visible');
        return {before,cases,abortVerified:true};
      }finally{await root.removeEntry(name,{recursive:true});}
    });
    Object.assign(pilot,result);
    pilot.cleanup=await pilotPage.evaluate(async()=>{const root=await navigator.storage.getDirectory();let count=0;for await(const _ of root.values())count++;return {entries:count,estimate:await navigator.storage.estimate()};});
    if(pilot.cleanup.entries!==0||pilotExternal.length)throw Error('Pilot cleanup or network isolation failed');
    pilot.passed=true;
  }catch(e){pilot.error=String(e);}
  finally{await writeFile('screenshots/art-opfs-pilot.json',JSON.stringify(pilot,null,2));await pilotContext.close();}
  if(!pilot.passed)throw Error('OPFS pilot failed: '+pilot.error);

  // Image persistence pilot: isolated origin, no app or catalog writes.
  const imgContext=await browser.newContext({serviceWorkers:'block'});
  const imgPage=await imgContext.newPage(), imageProof={external:[],files:[],reload:false};
  const imageUrl='http://127.0.0.1:4173/opfs-image-pilot';
  try{
    await imgContext.route('**/*',route=>{if(route.request().url()===imageUrl)return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Image persistence pilot</title>'});imageProof.external.push(route.request().url());return route.abort();});
    await imgPage.goto(imageUrl);
    imageProof.files=await imgPage.evaluate(async()=>{
      const root=await navigator.storage.getDirectory(),dir=await root.getDirectoryHandle('image-pilot',{create:true});
      const estimate=await navigator.storage.estimate();
      if((estimate.quota??0)-(estimate.usage??0)<128*1024*1024)throw Error('Insufficient pilot headroom');
      const out=[];let total=0;
      for(let i=0;i<100;i++){
        const c=document.createElement('canvas');c.width=i%10===0?3840:1920;c.height=i%10===0?2160:1080;
        const g=c.getContext('2d');g.fillStyle='#183950';g.fillRect(0,0,c.width,c.height);g.fillStyle='#e0ac45';g.fillRect(i*7,60,240,160);g.fillStyle='white';g.font='64px sans-serif';g.fillText('Fixture '+i,100,400);
        const blob=await new Promise(resolve=>c.toBlob(resolve,'image/png'));if(!blob)throw Error('PNG encode failed');
        total+=blob.size;if(total>64*1024*1024)throw Error('Pilot byte cap exceeded');
        const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
        const name='fixture-'+i+'.png',handle=await dir.getFileHandle(name,{create:true}),writer=await handle.createWritable();await writer.write(blob);await writer.close();
        out.push({name,width:c.width,height:c.height,bytes:blob.size,sha256});c.width=1;c.height=1;
      }
      return out;
    });
    await imgPage.reload();
    imageProof.verified=await imgPage.evaluate(async records=>{
      const dir=await (await navigator.storage.getDirectory()).getDirectoryHandle('image-pilot');let verified=0;
      for(const r of records){const file=await (await dir.getFileHandle(r.name)).getFile();const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
        const bitmap=await createImageBitmap(file);try{if(sha!==r.sha256||file.size!==r.bytes||bitmap.width!==r.width||bitmap.height!==r.height)throw Error('Image reload mismatch '+r.name);verified++;}finally{bitmap.close();}}
      return verified;
    },imageProof.files);
    imageProof.reload=true;
    imageProof.cleanup=await imgPage.evaluate(async()=>{const root=await navigator.storage.getDirectory();await root.removeEntry('image-pilot',{recursive:true});let n=0;for await(const _ of root.values())n++;return n;});
    if(imageProof.verified!==100||imageProof.cleanup!==0||imageProof.external.length)throw Error('Image pilot integrity/cleanup');
    imageProof.passed=true;
  }catch(e){imageProof.error=String(e);}
  finally{await writeFile('screenshots/art-opfs-images.json',JSON.stringify(imageProof,null,2));await imgContext.close();}
  if(!imageProof.passed)throw Error('OPFS image pilot failed: '+imageProof.error);

  // Disposable migration protocol prototype; never touches application DB or catalog.
  const recoveryContext=await browser.newContext({serviceWorkers:'block'});
  const recoveryPage=await recoveryContext.newPage();
  const recoveryUrl='http://127.0.0.1:4173/art-recovery-pilot';
  const recovery={cases:[],external:[]};
  try {
    await recoveryContext.route('**/*',r=>{if(r.request().url()===recoveryUrl)return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Migration recovery test</title>'});recovery.external.push(r.request().url());return r.abort();});
    await recoveryPage.goto(recoveryUrl);
    for(const stage of ['before-write','aborted-write','after-close','after-commit','tampered-file','missing-file','rollback']){
      await recoveryPage.evaluate(async stage=>{
        const db=await new Promise((res,rej)=>{const q=indexedDB.open('art-recovery-fixture',1);q.onupgradeneeded=()=>q.result.createObjectStore('catalog');q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error);});
        const put=value=>new Promise((res,rej)=>{const t=db.transaction('catalog','readwrite');t.objectStore('catalog').put(value,stage);t.oncomplete=res;t.onabort=()=>rej(t.error);});
        const bytes=new Uint8Array([1,9,3,7,stage.length]);
        const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
        const record={id:stage,sha256:hash,legacy:new Blob([bytes]),locator:'idb',pending:true};
        try{
          await put(record);
          if(stage==='before-write')return;
          const root=await navigator.storage.getDirectory(),handle=await root.getFileHandle(stage+'.bin',{create:true}),writer=await handle.createWritable();
          await writer.write(bytes);
          if(stage==='aborted-write'){await writer.abort();return;}
          await writer.close();
          const read=await (await handle.getFile()).arrayBuffer();
          const check=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',read)),x=>x.toString(16).padStart(2,'0')).join('');
          if(check!==hash)throw Error('Precommit integrity');
          if(stage==='after-close')return;
          await put({...record,locator:'opfs',pending:false});
          if(stage==='tampered-file'){const w=await handle.createWritable();await w.write(new Uint8Array([0]));await w.close();}
          if(stage==='missing-file')await root.removeEntry(stage+'.bin');
        }finally{db.close();}
      },stage);
      await recoveryPage.reload();
      const result=await recoveryPage.evaluate(async stage=>{
        const db=await new Promise((res,rej)=>{const q=indexedDB.open('art-recovery-fixture',1);q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error);});
        const get=()=>new Promise((res,rej)=>{const t=db.transaction('catalog'),q=t.objectStore('catalog').get(stage);q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error);});
        const put=v=>new Promise((res,rej)=>{const t=db.transaction('catalog','readwrite');t.objectStore('catalog').put(v,stage);t.oncomplete=res;t.onabort=()=>rej(t.error);});
        const digest=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await b.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
        const root=await navigator.storage.getDirectory();
        try{
          let r=await get();
          if(!r||await digest(r.legacy)!==r.sha256)throw Error('Legacy data lost');
          let valid=false;
          try{valid=await digest(await (await root.getFileHandle(stage+'.bin')).getFile())===r.sha256;}catch(e){if(e.name!=='NotFoundError')throw e;}
          if(r.pending||!valid||stage==='rollback'){r={...r,locator:'idb',pending:false};await put(r);try{await root.removeEntry(stage+'.bin');}catch(e){if(e.name!=='NotFoundError')throw e;}}
          const expected=stage==='after-commit'?'opfs':'idb';
          if(r.locator!==expected)throw Error('Wrong recovery state');
          // Repeat recovery decision and ensure authoritative state remains readable.
          const again=await get();if(again.pending||again.locator!==expected)throw Error('Recovery not settled');
          const source=again.locator==='opfs'?await (await root.getFileHandle(stage+'.bin')).getFile():again.legacy;
          if(await digest(source)!==again.sha256)throw Error('Recovered bytes invalid');
          // Bounded backup fixture and tamper rejection; no production backup format change.
          const backup={id:again.id,sha256:again.sha256,bytes:Array.from(new Uint8Array(await source.arrayBuffer()))};
          const restore=async b=>{if(b.id!==stage||b.bytes.length>1024||await digest(new Blob([new Uint8Array(b.bytes)]))!==b.sha256)throw Error('Invalid backup');return new Blob([new Uint8Array(b.bytes)]);};
          if(await digest(await restore(JSON.parse(JSON.stringify(backup))))!==again.sha256)throw Error('Restore mismatch');
          let rejected=false;try{await restore({...backup,bytes:[0]});}catch{rejected=true;}
          if(!rejected)throw Error('Tamper accepted');
          return {stage,locator:again.locator,legacyRetained:true,backupRoundtrip:true,tamperRejected:rejected};
        }finally{db.close();}
      },stage);
      recovery.cases.push(result);
    }
    recovery.cleanup=await recoveryPage.evaluate(async()=>{const root=await navigator.storage.getDirectory();for await(const name of root.keys())await root.removeEntry(name,{recursive:true});await new Promise((res,rej)=>{const q=indexedDB.deleteDatabase('art-recovery-fixture');q.onsuccess=res;q.onerror=()=>rej(q.error);q.onblocked=()=>rej(Error('Cleanup blocked'));});let entries=0;for await(const _ of root.keys())entries++;return entries;});
    if(recovery.cases.length!==7||recovery.external.length||recovery.cleanup!==0)throw Error('Recovery pilot incomplete');
    recovery.passed=true;
  }catch(e){recovery.error=String(e);}
  finally{await writeFile('screenshots/art-opfs-recovery.json',JSON.stringify(recovery,null,2));await recoveryContext.close();}
  if(!recovery.passed)throw Error('Recovery pilot failed: '+recovery.error);

  await (await import('./art-opfs-restart.mjs')).runArtRestartPilot();
  await (await import('./art-opfs-crash.mjs')).runArtCrashPilot();
  await (await import('./art-opfs-backup100.mjs')).runArtBackup100Pilot(browser);
  await (await import('./art-opfs-mirror.mjs')).runArtMirrorPilot(browser);
  await (await import('./art-opfs-store-integration.mjs')).runArtStoreMirrorIntegration(browser);
  await (await import('./art-opfs-store-crash.mjs')).runArtStoreCrashIntegration();
  await (await import('./art-opfs-store-overquota.mjs')).runArtStoreOverQuota(browser);
  await (await import('./art-opfs-store-rollback-faults.mjs')).runArtStoreRollbackFaults(browser);
  await (await import('./art-binary-pilot.mjs')).runArtBinaryPilot(browser);
  await (await import('./art-binary-benchmark.mjs')).runArtBinaryBenchmark(browser);
  await (await import('./art-binary-restore.mjs')).runArtBinaryRestore(browser);
  await (await import('./histoviva-contract.mjs')).runHistovivaContract(browser);
  await (await import('./histoviva-voice-input.mjs')).runHistovivaVoiceInput(browser);

  // Cover-only acceptance in a fresh browser context; deny external HTTP(S).
  const coverContext=await browser.newContext({viewport:{width:1600,height:1000},acceptDownloads:true,serviceWorkers:'block'});
  const cover=await coverContext.newPage();
  const external=[];
  await coverContext.route('**/*',route=>{
    const u=new URL(route.request().url());
    if(['http:','https:'].includes(u.protocol)&&u.origin!=='http://127.0.0.1:4173'){external.push(u.origin);return route.abort();}
    return route.continue();
  });
  const evidence={external,slots:[],mobile:[]};
  try{
    await cover.goto('http://127.0.0.1:4173/story-nexus-studio/');
    await cover.getByLabel('Isolated workspace',{exact:true}).selectOption('histoviva');
    await cover.getByLabel('Project format',{exact:true}).selectOption('video');
    await cover.getByLabel('New project name',{exact:true}).fill('Cover isolated acceptance');
    await cover.getByRole('button',{name:/Create isolated project|Создать независимый проект/}).click();
    await cover.locator('.nexus-header-context strong').filter({hasText:'Cover isolated acceptance'}).waitFor();
    const open=()=>cover.locator('button[title="Nexus Cover"]').click();
    const tool=label=>cover.locator('[data-v10-tabs="cover"]').getByRole('button',{name:label,exact:true}).click();
    await open();
    await tool('Типографика');
    const title=cover.getByLabel('Верхняя строка заголовка',{exact:true});
    const slot=id=>cover.locator('[data-cover-slot="'+id+'"]');
    const canvas=cover.locator('[data-cover-main-canvas]').first();
    const image=await cover.evaluate(()=>{const c=document.createElement('canvas');c.width=320;c.height=180;const g=c.getContext('2d');g.fillStyle='#2875ac';g.fillRect(0,0,320,180);g.fillStyle='#d9a335';g.fillRect(80,40,160,100);return c.toDataURL('image/png').split(',')[1];});
    for(const id of ['A','B','C']){
      await slot(id).click();
      await cover.getByLabel('Native thumbnail background',{exact:true}).setInputFiles({name:'fixture-'+id+'.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});
      await cover.waitForFunction(id=>document.querySelector('[data-cover-slot="'+id+'"]')?.getAttribute('data-cover-source')==='own',id);
      await title.fill('CI COVER '+id);
      if(await title.inputValue()!=='CI COVER '+id)throw Error('Title edit failed '+id);
      evidence.slots.push(id);
    }
    await slot('A').click();
    await tool('Эффекты');
    const effect=cover.getByRole('button',{name:/Кино-контраст YouTube/});
    await effect.click();
    const panel=cover.locator('[data-v10-panel="effects"]');
    if(!(await panel.innerText()).includes('128%'))throw Error('Contrast preset not reflected');
    evidence.effect=true;
    await tool('Все');
    const compare=cover.locator('[data-cover-compare-toggle]');
    await compare.click();
    await cover.locator('[data-cover-feed-card="desktop-A"]').waitFor({state:'visible'});
    await cover.screenshot({path:'screenshots/cover-functional-compare.png'});
    await compare.click();
    await canvas.waitFor({state:'visible'});
    await tool('Экспорт');
    const downloadPromise=cover.waitForEvent('download',{timeout:20000});
    await cover.getByRole('button',{name:'720p PNG (1280×720)',exact:true}).click();
    const download=await downloadPromise;
    await download.saveAs('screenshots/cover-functional-export.png');
    const png=await (await import('node:fs/promises')).readFile('screenshots/cover-functional-export.png');
    if(png.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||png.readUInt32BE(16)!==1280||png.readUInt32BE(20)!==720)throw Error('PNG export invalid');
    evidence.png={width:1280,height:720,bytes:png.length};
    const save=cover.getByRole('button',{name:/^Quick save$|^Быстрое сохранение$/});
    if(await save.isEnabled())await save.click();
    await cover.waitForFunction(()=>document.querySelector('.nexus-header-status')?.getAttribute('data-state')==='saved');
    await cover.reload();
    await cover.locator('.nexus-project-card').filter({hasText:'Cover isolated acceptance'}).locator('button').first().click();
    await open();
    await tool('Типографика');
    for(const id of ['A','B','C']){
      await slot(id).click();
      if(await title.inputValue()!=='CI COVER '+id||await slot(id).getAttribute('data-cover-source')!=='own')throw Error('Reload persistence failed '+id);
    }
    evidence.reload=true;
    for(const width of [1600,390]){
      await cover.setViewportSize({width,height:width===390?844:1000});
      await title.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
      await cover.waitForTimeout(200);
      const hit=await title.evaluate(el=>{const r=el.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===el;});
      evidence.mobile.push({width,hit});
      await cover.screenshot({path:'screenshots/cover-editor-'+width+'.png'});
      if(!hit)throw Error('Cover title obscured '+width);
    }
    if(external.length)throw Error('External HTTP attempted: '+external.join(','));
    evidence.passed=true;
  }catch(e){evidence.error=String(e);throw e;}finally{
    await writeFile('screenshots/cover-functional.json',JSON.stringify(evidence,null,2));
    await coverContext.close();
  }
}catch(e){results.push({status:'failed',error:String(e)});}
finally{await writeFile('screenshots/scroll-checks.json',JSON.stringify(scrollChecks,null,2));await writeFile('screenshots/compact.json',JSON.stringify(compact,null,2));await writeFile('screenshots/responsive.json',JSON.stringify(responsive,null,2));await browser.close();await writeFile('screenshots/report.json',JSON.stringify(results,null,2));}
if(results.length!==13||results.some(r=>r.status==='failed')||scrollChecks.length!==6||scrollChecks.some(r=>!r.passed)||responsive.length!==39||responsive.some(r=>r.overflow>0))process.exitCode=1;
