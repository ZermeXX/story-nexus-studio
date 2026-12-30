import { chromium } from 'playwright';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
await mkdir('screenshots',{recursive:true});
const browser=await chromium.launch();
const page=await browser.newPage({viewport:{width:1600,height:1000}});
const results=[];
const responsive=[];
const compact=[];
const scrollChecks=[];
const persistence=[];
const dashboardBanners=[];
const selectionChecks=[];
const productionChecks=[];
const migrationChecks=[];
const expectedNav=['Script','Voice','Art','Montage','Ambient','Cover','Growth','Prompts'].map(name=>'Nexus '+name);
const validNav=names=>names.length===expectedNav.length&&new Set(names).size===expectedNav.length&&expectedNav.every(name=>names.includes(name));
async function assertSelection(name,stage){
  const states=await page.locator('.neon-dashboard-nav > button').evaluateAll(buttons=>buttons.map(b=>{
    const css=getComputedStyle(b);
    return {name:b.title,pressed:b.getAttribute('aria-pressed')==='true',border:css.borderTopColor,shadow:css.boxShadow,background:css.backgroundColor,transition:css.transitionDuration,animation:css.animationName};
  }));
  const active=states.filter(b=>b.pressed);
  const inactive=states.filter(b=>!b.pressed);
  const passed=validNav(states.map(b=>b.name))&&active.length===1&&active[0].name==='Nexus '+name&&active[0].shadow!=='none'&&active[0].border!=='rgba(0, 0, 0, 0)'&&inactive.every(b=>b.shadow==='none'&&b.border==='rgba(0, 0, 0, 0)'&&b.background==='rgba(0, 0, 0, 0)')&&states.every(b=>b.transition.split(',').every(v=>parseFloat(v)===0)&&b.animation==='none');
  selectionChecks.push({name,stage,passed,states});
  if(!passed)throw Error('Studio highlight mismatch: '+JSON.stringify({name,stage,states}));
}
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
  await page.locator('.neon-dashboard').waitFor();
  await page.locator('.neon-hero-art').waitFor();
  await page.locator('.neon-hero-art').evaluate(img=>img.decode());
  await page.waitForFunction(()=>document.querySelectorAll('.neon-dashboard-nav img.neon-symbol').length===8);
  await page.locator('.neon-dashboard-nav img.neon-symbol').evaluateAll(imgs=>Promise.all(imgs.map(img=>img.decode())));
  if(await page.locator('.neon-library').isVisible())throw Error('Library must be closed on first launch');
  if(await page.locator('.neon-actions button').count()!==4)throw Error('Expected four dashboard actions');
  await page.screenshot({path:'screenshots/dashboard-first-launch.png',fullPage:true});
  const homeLink=page.getByRole('link',{name:'На главную — Story Nexus Studio'});
  await homeLink.waitFor({state:'visible'});
  const homeStyles=await homeLink.evaluate(el=>{
    const header=el.closest('header'),controls=[el,...header.querySelectorAll('button:not(:disabled)')];
    return {href:el.getAttribute('href'),logo:el.querySelector('img').getAttribute('src'),controls:controls.map(x=>({cursor:getComputedStyle(x).cursor,selection:getComputedStyle(x).userSelect,caret:getComputedStyle(x).caretColor}))};
  });
  if(!homeStyles.href.endsWith('/story-nexus-studio/')||!homeStyles.logo.endsWith('crown-favicon.png')||homeStyles.controls.some(c=>c.cursor!=='pointer'||c.selection!=='none'||c.caret!=='rgba(0, 0, 0, 0)'))throw Error('Header navigation styles incorrect: '+JSON.stringify(homeStyles));
  await page.locator('button[title="Nexus Voice"]').click();
  await page.getByRole('button',{name:/^Project library$|^Библиотека проектов$/}).click();
  const helpResults=[];
  for(const width of [390,768,1600]){
    await page.setViewportSize({width,height:844});
    const help=page.locator('.neon-library .nexus-help-trigger:visible').first();
    await help.scrollIntoViewIfNeeded();
    const before=await help.boundingBox();
    await help.click();
    const floating=page.locator('.nexus-help-floating[data-help-open="true"]');
    await floating.waitFor({state:'visible'});
    const bounds=async()=>floating.evaluate(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:innerWidth,height:innerHeight};});
    const inside=r=>r.x>=0&&r.y>=0&&r.right<=r.width+1&&r.bottom<=r.height+1;
    if(!inside(await bounds()))throw Error('Help popup exceeds viewport');
    await floating.getByRole('button',{name:'Подробнее',exact:true}).click();
    if(!inside(await bounds()))throw Error('Expanded help exceeds viewport');
    const after=await help.boundingBox();
    if(Math.abs(before.x-after.x)>2||Math.abs(before.y-after.y)>2)throw Error('Help trigger moved during opening');
    await page.screenshot({path:'screenshots/context-help-'+width+'.png'});
    await page.keyboard.press('Escape');
    await floating.waitFor({state:'detached'});
    helpResults.push({width,passed:true});
  }
  await page.setViewportSize({width:1600,height:1000});
  await writeFile('screenshots/context-help-checks.json',JSON.stringify(helpResults,null,2));
  await page.evaluate(()=>window.__nexusHomeNavigationMarker='preserve');
  await homeLink.focus();
  await page.keyboard.press('Enter');
  await page.locator('.neon-hero[data-studio="verbaflow"]').waitFor({state:'visible'});
  await page.locator('.neon-library').waitFor({state:'hidden'});
  if(await page.evaluate(()=>window.__nexusHomeNavigationMarker)!=='preserve')throw Error('Home link reloaded the page');
  await writeFile('screenshots/header-home-checks.json',JSON.stringify({homeStyles,keyboardHome:true,noReload:true},null,2));

  // Check every approved empty-workspace banner, not just the active native editors.
  const startHeadings=new Set();
  const dashboardMap={Script:'verbaflow',Voice:'voice',Art:'art',Montage:'combine',Ambient:'loop',Cover:'thumb',Growth:'seo'};
  for(const [name,key] of Object.entries(dashboardMap)){
    const button=page.locator('button[title="Nexus '+name+'"]');
    await button.click();
    const hero=page.locator('.neon-hero[data-studio="'+key+'"]');
    await hero.waitFor({state:'visible'});
    await assertSelection(name,'dashboard');
    const workbench=page.locator('.nexus-production-workbench');
    const id=key==='art'?'editor':key;
    const panel=workbench.locator('#view-'+id);
    await panel.waitFor({state:'visible'});
    if(await workbench.locator('.studio-view:visible').count()!==1||await panel.locator('button,input,textarea,select').count()===0)throw Error('Full production tools missing: '+name);
    startHeadings.add(await panel.getAttribute('id'));

    // Geometry and hit-testing catch full-screen layers that cover real navigation.
    await page.evaluate(()=>window.scrollTo(0,0));
    const shell=await page.evaluate(()=>{
      const nav=document.querySelector('.neon-dashboard-nav'),hero=document.querySelector('.neon-hero'),toolbar=document.querySelector('.nexus-production-toolbar');
      const rect=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,bottom:r.bottom}};
      const hit=el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+Math.min(r.height/2,30)))};
      return {nav:rect(nav),hero:rect(hero),toolbar:rect(toolbar),navVisible:hit(nav.querySelector('button')),heroVisible:hit(hero)};
    });
    const names=await page.locator('.neon-dashboard-nav > button').evaluateAll(els=>els.map(el=>el.title));
    if(!validNav(names))throw Error('Duplicate or missing studio menu item: '+JSON.stringify(names));
    if(!shell.navVisible||!shell.heroVisible||shell.toolbar.y-shell.hero.bottom>80||shell.toolbar.y<shell.hero.bottom-2)throw Error('Production shell visually obstructed: '+JSON.stringify(shell));
    const caretReport=await panel.evaluate(el=>{
      const editable='input:not([type]),input[type=text],input[type=password],input[type=search],input[type=email],input[type=url],input[type=tel],input[type=number],textarea,[contenteditable=true],[contenteditable=plaintext-only]';
      const visible=x=>x.getClientRects().length>0;
      const nonEditors=[...el.querySelectorAll('button,button *,summary,a[href],h2,h3,p,dt,dd,label,span')].filter(x=>visible(x)&&!x.closest(editable));
      const failures=nonEditors.filter(x=>getComputedStyle(x).caretColor!=='rgba(0, 0, 0, 0)').map(x=>({tag:x.tagName,text:x.textContent?.slice(0,50),caret:getComputedStyle(x).caretColor}));
      const editors=[...el.querySelectorAll(editable)].filter(x=>visible(x)&&!x.matches(':disabled,[readonly]'));
      return {nonEditors:nonEditors.length,editors:editors.length,failures,editorFailures:editors.filter(x=>getComputedStyle(x).caretColor==='rgba(0, 0, 0, 0)').map(x=>x.getAttribute('aria-label')||x.tagName)};
    });
    if(!caretReport.nonEditors||caretReport.failures.length||caretReport.editorFailures.length)throw Error('Caret policy failed in '+name+': '+JSON.stringify(caretReport));
    await writeFile('screenshots/caret-policy-'+key+'.json',JSON.stringify(caretReport,null,2));
    if(key==='voice'){
      await panel.getByRole('button',{name:/Microsoft Edge TTS \(Neural\)/}).click();
      const edge=panel.locator('[data-edge-connection]');
      const token=edge.getByLabel('Edge TTS access token',{exact:true});
      const connect=edge.getByRole('button',{name:'Подключить Edge',exact:true});
      const disconnect=edge.getByRole('button',{name:'Отключить Edge',exact:true});
      await edge.waitFor({state:'visible'});
      if(!await connect.isDisabled()||!await disconnect.isDisabled())throw Error('Empty Edge credentials allow connection');
      await token.fill('ci-style-only-token');
      if(!await connect.isEnabled())throw Error('Edge connect does not enable after token entry');
      await token.fill('');
      for(const width of [390,768,1600]){
        await page.setViewportSize({width,height:1000});
        const layout=await edge.evaluate(el=>{
          const fields=[...el.querySelectorAll('input,button')].map(x=>{const r=x.getBoundingClientRect(),c=getComputedStyle(x);return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,height:r.height,width:r.width,border:parseFloat(c.borderTopWidth),radius:parseFloat(c.borderTopLeftRadius),caret:c.caretColor};});
          const parent=el.getBoundingClientRect();
          return {fields,viewport:innerWidth,parentLeft:parent.left,parentRight:parent.right};
        });
        if(layout.fields.length!==3||layout.fields.some(f=>f.height<43||f.width<=0||f.border<1||f.radius<6||f.left<layout.parentLeft-1||f.right>layout.parentRight+1||f.right>layout.viewport+1))throw Error('Edge controls layout: '+JSON.stringify(layout));
        if(layout.fields[0].caret==='rgba(0, 0, 0, 0)'||layout.fields.slice(1).some(f=>f.caret!=='rgba(0, 0, 0, 0)'))throw Error('Edge caret policy mismatch');
        await edge.screenshot({path:'screenshots/edge-connection-'+width+'.png'});
      }
      await page.setViewportSize({width:1600,height:1000});
      const tabs=panel.getByRole('navigation',{name:'Nexus Voice navigation'});
      const regions=['Nexus Voice Control Center','Voice accounts','Voice library','Voice script','Voice generation and audio output'];
      for(let i=0;i<regions.length;i++){
        await tabs.getByRole('button').nth(i).click();
        const active=await tabs.getByRole('button').nth(i).getAttribute('aria-pressed');
        if(active!=='true')throw Error('Voice tab selection missing');
        const region=panel.locator('[aria-label="'+regions[i]+'"]');
        await region.waitFor({state:'visible'});
        for(let j=0;j<regions.length;j++)if(j!==i&&!(i===4&&j===3)&&await panel.locator('[aria-label="'+regions[j]+'"]').isVisible())throw Error('Voice tools overlap: '+regions[j]);
        await page.screenshot({path:'screenshots/production-voice-tab-'+i+'.png'});
      }
      await tabs.getByRole('button').first().click();
    }

    if(key==='seo'){
      const tabs=panel.getByRole('navigation',{name:'Nexus Growth tools'});
      const ids=['titles','description','chapters','tags','release','export','shorts','reference'];
      const before=await panel.locator('input:not([type=file]),textarea,select').evaluateAll(els=>els.map(el=>[el.value,el.checked]));
      for(let i=0;i<ids.length;i++){
        await tabs.getByRole('button').nth(i).click();
        if(await tabs.getByRole('button').nth(i).getAttribute('aria-pressed')!=='true')throw Error('Growth tab not selected: '+ids[i]);
        await panel.locator('[data-growth-panel="'+ids[i]+'"]').waitFor({state:'visible'});
        if(await panel.locator('[data-growth-panel]:visible').count()!==1)throw Error('Growth tabs overlap');
        await page.screenshot({path:'screenshots/production-growth-tab-'+ids[i]+'.png'});
      }
      await tabs.getByRole('button').last().click();
      if(await panel.locator('[data-growth-panel]:visible').count()!==ids.length)throw Error('Growth all-tools mode incomplete');
      await tabs.getByRole('button').first().click();
      const after=await panel.locator('input:not([type=file]),textarea,select').evaluateAll(els=>els.map(el=>[el.value,el.checked]));
      if(JSON.stringify(before)!==JSON.stringify(after))throw Error('Growth tabs changed input state');
    }
    if(key==='art'){
      const canvas=panel.locator('[data-art-viewport]');
      await canvas.waitFor({state:'visible'});
      for(const id of ['mask','geometry','transform','effects','timeline','export','import']){
        const tab=panel.locator('[data-art-nav="'+id+'"]');
        await tab.click();
        if(await tab.getAttribute('aria-pressed')!=='true')throw Error('Art tab selection failed: '+id);
        await canvas.waitFor({state:'visible'});
        const tool=id==='transform'?'geometry':id;
        if(id!=='import'&&id!=='export'){
          await panel.locator('[data-art-inspector] > [data-art-tool="'+tool+'"]').waitFor({state:'visible'});
          if(await panel.locator('[data-art-inspector] > [data-art-tool]:visible').count()!==1)throw Error('Art tools overlap: '+id);
        }
        await page.screenshot({path:'screenshots/production-art-tab-'+id+'.png'});
      }
    }
    if(key==='thumb'){
      const tabs=panel.locator('[data-v10-tabs="cover"] button');
      const preview=panel.locator('[data-cover-preview-panel]');
      for(let i=0;i<await tabs.count();i++){
        await tabs.nth(i).click();
        if(await tabs.nth(i).getAttribute('aria-pressed')!=='true')throw Error('Cover tab selection failed');
        await preview.waitFor({state:'visible'});
        const selected=['all','source','text','badges','effects','export','gallery'][i];
        const shown=await panel.locator('[data-v10-panel]:visible').evaluateAll(els=>els.map(el=>el.dataset.v10Panel));
        if(!shown.length||(selected!=='all'&&shown.some(x=>!x.split(' ').includes(selected))))throw Error('Cover panels overlap: '+JSON.stringify(shown));
        if(selected==='text'&&await panel.locator('[data-cover-badges]').isVisible())throw Error('Badge tools overlap typography');
        if(selected==='badges'&&await panel.locator('[data-cover-text-controls]').isVisible())throw Error('Typography overlaps badge tools');
        await page.screenshot({path:'screenshots/production-cover-tab-'+i+'.png'});
      }
      await tabs.nth(1).click();
    }
    if(key==='loop'){
      const tabs=panel.locator('[data-ambient-tab]');
      const ids=['manifest','acts','audio','transitions','render'];
      const before=await panel.locator('input:not([type=file]),textarea,select').evaluateAll(els=>els.map(el=>[el.value,el.checked]));
      for(const id of ids){
        const tab=tabs.filter({hasText:({manifest:'Манифест',acts:'Акты',audio:'Аудио',transitions:'Переходы',render:'Рендер'})[id]});
        await tab.click();
        if(await tab.getAttribute('aria-pressed')!=='true')throw Error('Ambient tab selection failed: '+id);
        const shown=await panel.locator('[data-ambient-panel]:visible').evaluateAll(els=>els.map(el=>el.dataset.ambientPanel));
        if(!shown.length||shown.some(x=>x!==id))throw Error('Ambient panels overlap: '+JSON.stringify(shown));
        await page.screenshot({path:'screenshots/production-ambient-tab-'+id+'.png'});
      }
      await panel.locator('[data-ambient-tab="all"]').click();
      if(await panel.locator('[data-ambient-panel]:visible').count()!==9)throw Error('Ambient all mode incomplete');
      await panel.locator('[data-ambient-tab="manifest"]').click();
      const after=await panel.locator('input:not([type=file]),textarea,select').evaluateAll(els=>els.map(el=>[el.value,el.checked]));
      if(JSON.stringify(before)!==JSON.stringify(after))throw Error('Ambient tabs changed input state');
      await panel.getByRole('button',{name:/Импортировать JSON-манифест/}).waitFor({state:'visible'});
      await panel.getByRole('button',{name:/Экспорт JSON/}).waitFor({state:'visible'});
    }
    if(key==='combine'){
      const tabs=panel.locator('[data-v10-tabs="montage"] button');
      const ids=['all','media','audio','subtitles','style','timeline','motion','render'];
      for(let i=0;i<ids.length;i++){
        await tabs.nth(i).click();
        const visible=await panel.locator('[data-v10-panel]:visible').evaluateAll(els=>els.map(el=>el.dataset.v10Panel));
        if(!visible.length||(i>0&&visible.some(x=>x!==ids[i])))throw Error('Montage panels overlap: '+JSON.stringify(visible));
        await panel.locator('[data-v10-montage-preview]').waitFor({state:'visible'});
        await page.screenshot({path:'screenshots/production-montage-tab-'+ids[i]+'.png'});
      }
      await tabs.nth(1).click();
      const dialogChecks=[];
      for(const width of [390,768,1600]){
        await page.setViewportSize({width,height:900});
        await workbench.getByRole('button',{name:'Облачные хранилища',exact:true}).click();
        const dialog=page.locator('#gh-modal');
        await dialog.locator('#gh-token').waitFor({state:'visible'});
        await dialog.locator('#gdrive-folder-id').waitFor({state:'visible'});
        const layout=await dialog.evaluate(el=>{
          const r=el.getBoundingClientRect(),close=el.querySelector('button[aria-label="Закрыть"]'),c=close.getBoundingClientRect(),heading=el.querySelector('h3').getBoundingClientRect();
          return {modal:el.matches(':modal'),inside:r.left>=0&&r.top>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1,closeHit:close.contains(document.elementFromPoint(c.x+c.width/2,c.y+c.height/2)),headingVisible:heading.top>=r.top&&heading.bottom<=r.bottom,closeHeight:c.height,bodyLocked:document.body.style.overflow==='hidden'};
        });
        if(!layout.modal||!layout.inside||!layout.closeHit||!layout.headingVisible||layout.closeHeight<43||!layout.bodyLocked)throw Error('GitHub configuration dialog overlap: '+JSON.stringify(layout));
        await page.screenshot({path:'screenshots/production-connections-'+width+'.png'});
        if(width===1600)await page.screenshot({path:'screenshots/production-connections.png'});
        if(width===768)await page.keyboard.press('Escape');else await dialog.getByRole('button',{name:'Закрыть',exact:true}).click();
        await dialog.waitFor({state:'detached'});
        dialogChecks.push({width,...layout});
      }
      await page.setViewportSize({width:1600,height:1000});
      await writeFile('screenshots/config-dialog-layout.json',JSON.stringify(dialogChecks,null,2));
      // Mock GitHub responses only, never send a real cloud probe or credentials.
      const cloudChecks=[];
      let cloudRequest=null;
      let cloudCalls=0;
      const cloudRoute='https://api.github.com/repos/ZermeXX/story-nexus-render/actions/**';
      await page.route(cloudRoute,async route=>{
        const req=route.request(),url=new URL(req.url());
        const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'};
        if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
        if(req.headers()['authorization']!=='Bearer ci-cloud-only')throw Error('Cloud preflight credential mismatch');
        if(url.pathname.endsWith('/cloud_check.yml/dispatches')){
          cloudRequest=req.postDataJSON();cloudCalls++;
          return route.fulfill({status:204,headers:cors});
        }
        if(url.pathname.endsWith('/cloud_check.yml/runs')){
          return route.fulfill({headers:cors,json:{workflow_runs:[{id:777,display_title:'Cloud check wrong-id',status:'completed',conclusion:'success'},{id:778,display_title:'Cloud check '+cloudRequest.inputs.request_id,status:'completed',conclusion:cloudRequest.inputs.output_provider==='webdav'?'failure':'success'}]}});
        }
        if(url.pathname.endsWith('/runs/778/jobs'))return route.fulfill({headers:cors,json:{jobs:[{steps:[{name:'Cloud free bytes: '+(cloudRequest.inputs.output_provider==='blomp'?'unknown':'12000000000'),conclusion:'success'}]}]}});
        return route.fulfill({status:400,headers:cors});
      });
      try{
        await workbench.getByRole('button',{name:'Облачные хранилища',exact:true}).click();
        const dialog=page.locator('#gh-modal');
        await dialog.locator('#gh-token').fill('ci-cloud-only');
        await dialog.locator('#gh-repo').fill('ZermeXX/story-nexus-render');
        await dialog.locator('#gh-branch').fill('main');
        const cloud=dialog.getByRole('region',{name:'Cloud output settings'});
        const provider=cloud.getByLabel('Output cloud provider');
        const initial=await provider.inputValue();
        if(initial!=='drive')throw Error('Google Drive not default');
        const options=await provider.locator('option').evaluateAll(els=>els.map(el=>el.value));
        if(JSON.stringify(options)!==JSON.stringify(['drive','mega','koofr','blomp','webdav']))throw Error('Cloud provider list mismatch');
        const deepcloud=cloud.locator('[data-deepcloud-manual]');
        if(await deepcloud.getByRole('link',{name:'Открыть DeepCloud',exact:true}).getAttribute('href')!=='https://deepcloud.space/')throw Error('DeepCloud manual route invalid');
        await deepcloud.screenshot({path:'screenshots/cloud-output-deepcloud-manual.png'});
        for(const id of ['mega','koofr','blomp','webdav']){
          await provider.selectOption(id);
          const path=id==='blomp'?'ci+alias@example.com/Exports':'Histoviva/Exports';
          await cloud.getByLabel('Output cloud path').fill(path);
          await cloud.getByLabel('Output required GB').fill('10');
          await cloud.getByRole('button',{name:'Проверить подключение и место',exact:true}).click();
          await cloud.getByRole('button',{name:'Обновить результат',exact:true}).waitFor();
          if(cloudRequest.ref!=='main'||cloudRequest.inputs.output_provider!==id||cloudRequest.inputs.output_path!==path||cloudRequest.inputs.output_required_bytes!=='10000000000'||!cloudRequest.inputs.request_id)throw Error('Cloud input contract mismatch');
          await cloud.getByRole('button',{name:'Обновить результат',exact:true}).click();
          const expected=id==='webdav'?'Проверка не пройдена':id==='blomp'?'Остаток места не предоставлен':'Свободно: 12 ГБ';
          await cloud.getByRole('status').filter({hasText:expected}).waitFor();
          await cloud.screenshot({path:'screenshots/cloud-output-'+id+'.png'});
          cloudChecks.push({provider:id,passed:true,fixtureOnly:true,expected});
        }
        await provider.selectOption('mega');
        await cloud.getByLabel('Output cloud path').fill('../unsafe');
        await cloud.getByRole('button',{name:'Проверить подключение и место',exact:true}).click();
        await cloud.getByRole('status').filter({hasText:'Укажите папку'}).waitFor();
        if(cloudCalls!==4)throw Error('Unsafe path reached GitHub');
        await provider.selectOption('drive');
        if(await cloud.getByLabel('Output cloud path').count())throw Error('Alternative destination leaks into Drive');
        await dialog.getByRole('button',{name:'Закрыть',exact:true}).click();
        await dialog.waitFor({state:'detached'});
      }finally{await page.unroute(cloudRoute);}
      await writeFile('screenshots/cloud-output-checks.json',JSON.stringify(cloudChecks,null,2));

      await page.evaluate(()=>window.scrollTo(0,Math.min(220,document.documentElement.scrollHeight-innerHeight)));
      const unobstructed=await page.evaluate(()=>{const h=document.querySelector('.nexus-smart-header'),hero=document.querySelector('.neon-hero');return {position:getComputedStyle(h).position,headerBottom:h.getBoundingClientRect().bottom,heroTop:hero.getBoundingClientRect().top};});
      if(['sticky','fixed'].includes(unobstructed.position)||unobstructed.headerBottom>unobstructed.heroTop+1)throw Error('Header overlays studio banner: '+JSON.stringify(unobstructed));
      await page.evaluate(()=>window.scrollTo(0,0));
      await writeFile('screenshots/header-banner-layout.json',JSON.stringify(unobstructed,null,2));
    }
    const image=hero.locator('img.neon-hero-art');
    await image.waitFor({state:'visible'});
    const metrics=await image.evaluate(async(img)=>{
      await img.decode();
      return {src:img.currentSrc,width:img.naturalWidth,height:img.naturalHeight,border:getComputedStyle(img.parentElement).borderTopWidth};
    });
    if(!metrics.src.endsWith('/approved/banner-'+key+'.webp')||metrics.width<1200||metrics.height<350||parseFloat(metrics.border)<1||await button.getAttribute('aria-pressed')!=='true')throw Error('Invalid approved banner: '+name);
    dashboardBanners.push({name,key,...metrics});
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.screenshot({path:'screenshots/dashboard-empty-'+name+'.png',fullPage:true});
  }
  if(startHeadings.size!==7)throw Error('Production studio panels are not distinct');

  // Exercise original manifest handlers, not just the existence of controls.
  const fullStudio=page.locator('.nexus-production-workbench');
  const channel=fullStudio.getByLabel('Канал производственного черновика',{exact:true});
  const previousChannel=await channel.inputValue();
  for(const [id,label] of [['the_whisker_trio','The Whisker Trio'],['histoviva','HISTOVIVA']]){
    await channel.selectOption(id);
    await page.waitForFunction(expected=>document.querySelector('.nexus-header-context .nexus-header-item strong')?.textContent===expected,label);
  }
  await channel.selectOption(previousChannel);
  await writeFile('screenshots/production-channel-sync.json',JSON.stringify({passed:true,restored:previousChannel},null,2));

  await page.locator('button[title="Nexus Ambient"]').click();
  const loop=fullStudio.locator('#view-loop');
  await loop.waitFor({state:'visible'});
  await loop.locator('[data-ambient-tab="manifest"]').click();
  const exportButton=loop.getByRole('button',{name:/Экспорт JSON/});
  const readManifest=async()=>{
    const [download]=await Promise.all([page.waitForEvent('download'),exportButton.click()]);
    return JSON.parse(await readFile(await download.path(),'utf8'));
  };
  const originalManifest=await readManifest();
  if(!Array.isArray(originalManifest.timeline_slots)||!originalManifest.timeline_slots.length)throw Error('Original loop export has no timeline slots');
  const expectedName='CI manifest round trip';
  const fixtureManifest={...originalManifest,project_name:expectedName};
  await page.locator('button[title="Nexus Script"]').click();
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),fullStudio.getByRole('button',{name:'Импорт JSON',exact:true}).click()]);
  await chooser.setFiles({name:'ci-manifest-roundtrip.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixtureManifest))});
  await page.locator('button[title="Nexus Ambient"]').click();
  await fullStudio.locator('#production-import-status').filter({hasText:'Манифест: ci-manifest-roundtrip.json'}).waitFor({state:'visible'});
  const stack=fullStudio.locator('[data-production-toast-stack]');
  const notification=stack.locator('span').filter({hasText:'ci-manifest-roundtrip.json'}).first();
  await notification.waitFor({state:'visible'});
  const noticeLayout=await stack.evaluate(el=>{const r=el.getBoundingClientRect(),h=document.querySelector('.nexus-smart-header').getBoundingClientRect();return {top:r.top,right:r.right,bottom:r.bottom,headerBottom:h.bottom,viewportWidth:innerWidth,viewportHeight:innerHeight};});
  if(noticeLayout.top<noticeLayout.headerBottom||noticeLayout.right>noticeLayout.viewportWidth+1||noticeLayout.bottom>noticeLayout.viewportHeight+1)throw Error('Production notification overlaps header or viewport: '+JSON.stringify(noticeLayout));
  await page.screenshot({path:'screenshots/production-import-notification.png'});
  await writeFile('screenshots/production-toast-layout.json',JSON.stringify(noticeLayout,null,2));
  const importedManifest=await readManifest();
  if(importedManifest.project_name!==expectedName||importedManifest.timeline_slots.length!==originalManifest.timeline_slots.length)throw Error('Manifest import/export round trip failed');
  await page.locator('button[title="Nexus Script"]').click();
  if(await fullStudio.getByRole('button',{name:'Google Drive: вход и файлы',exact:true}).count())throw Error('Cloud file control leaked into Script');
  await page.locator('button[title="Nexus Ambient"]').click();
  await fullStudio.getByRole('button',{name:'Google Drive: вход и файлы',exact:true}).click();
  const uploader=fullStudio.locator('#production-drive-upload');
  await uploader.getByRole('button',{name:'Sign in with Google'}).waitFor({state:'visible'});
  await page.screenshot({path:'screenshots/production-drive-oauth.png'});
  await writeFile('screenshots/production-manifest-roundtrip.json',JSON.stringify({passed:true,projectName:importedManifest.project_name,slotCount:importedManifest.timeline_slots.length,driveSignInVisible:true},null,2));
  await page.locator('button[title="Nexus Script"]').click();
  const scriptPanel=fullStudio.locator('#view-verbaflow');
  const sample='The ancient archive reveals a remarkable discovery.';
  await scriptPanel.getByLabel('Nexus Script source text',{exact:true}).fill(sample);
  await scriptPanel.getByLabel('Nexus Script working text',{exact:true}).fill(sample);
  await scriptPanel.getByRole('button',{name:/Результат.*Дикторский цех/}).click();
  const voicePanel=fullStudio.locator('#view-voice');
  await voicePanel.waitFor({state:'visible'});
  await voicePanel.getByRole('navigation',{name:'Nexus Voice navigation'}).getByRole('button',{name:'Сценарий / Script',exact:true}).click();
  const transferred=await voicePanel.getByLabel('Nexus Voice narration script',{exact:true}).inputValue();
  if(!transferred.includes('ancient archive'))throw Error('Script-to-Voice handoff lost text');
  await page.screenshot({path:'screenshots/production-script-to-voice.png'});
  // Decode an actual one-second PCM WAV locally; no live provider keys or billing.
  await voicePanel.getByRole('navigation',{name:'Nexus Voice navigation'}).getByRole('button',{name:'Генерация и аудио / Generation & Audio',exact:true}).click();
  const wav=Buffer.alloc(44+16000*2);
  wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(16000,24);wav.writeUInt32LE(32000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);
  wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);
  for(let i=0;i<16000;i++)wav.writeInt16LE(Math.round(2000*Math.sin(2*Math.PI*440*i/16000)),44+i*2);
  await voicePanel.getByLabel('Импорт готовой озвучки',{exact:true}).setInputFiles({name:'ci-voice-transfer.wav',mimeType:'audio/wav',buffer:wav});
  const audio=voicePanel.getByLabel('Nexus Voice generated audio',{exact:true});
  await audio.waitFor({state:'visible'});
  await audio.evaluate(el=>new Promise((resolve,reject)=>{if(el.readyState>=1)return resolve();el.addEventListener('loadedmetadata',resolve,{once:true});el.addEventListener('error',reject,{once:true});}));
  if(Math.abs(await audio.evaluate(el=>el.duration)-1)>0.05)throw Error('Imported voice duration mismatch');
  const [audioDownload]=await Promise.all([page.waitForEvent('download'),voicePanel.getByRole('button',{name:'Скачать аудио',exact:true}).click()]);
  if(audioDownload.suggestedFilename()!=='ci-voice-transfer.wav'||!Buffer.from(await readFile(await audioDownload.path())).equals(wav))throw Error('Voice download changed the original audio');
  await page.locator('button[title="Nexus Montage"]').click();
  const montage=fullStudio.locator('#view-combine');
  await montage.locator('[data-v10-tabs="montage"] button').filter({hasText:'Звук и видео'}).click();
  await montage.locator('[data-master-audio-name]').filter({hasText:'ci-voice-transfer.wav'}).waitFor({state:'visible'});
  const audioMetadata=await montage.locator('[data-master-audio-metadata]').innerText();
  if(!audioMetadata.includes(wav.length+' байт')||!audioMetadata.includes('1.00 с'))throw Error('Voice-to-Montage audio metadata mismatch: '+audioMetadata);
  if(await montage.locator('[data-master-audio-local]').getByRole('button',{name:'Загрузить в Google Drive',exact:true}).count()!==1)throw Error('New audio incorrectly marked uploaded');
  await page.screenshot({path:'screenshots/production-voice-to-montage.png'});

  await page.locator('button[title="Nexus Art"]').click();
  const artPanel=fullStudio.locator('#view-editor');
  const previousImage=await page.evaluate(()=>window.selectedMasterThumbnail??null);
  const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=320;c.height=180;const x=c.getContext('2d');x.fillStyle='#26a7ca';x.fillRect(0,0,320,180);return c.toDataURL('image/png').split(',')[1];});
  await artPanel.locator('[data-art-nav="import"]').click();
  await artPanel.locator('[data-art-tool="import"] input[type=file]').setInputFiles({name:'ci-art-transfer.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await artPanel.locator('[data-art-viewport]').getByText('ci-art-transfer.png',{exact:true}).waitFor();
  await artPanel.getByRole('button',{name:/Применить к Обложке A|Apply to Cover A/}).click();
  const coverPanel=fullStudio.locator('#view-thumb');
  await coverPanel.waitFor({state:'visible'});
  await page.waitForFunction(old=>typeof window.selectedMasterThumbnail==='string'&&window.selectedMasterThumbnail.startsWith('data:image/png')&&window.selectedMasterThumbnail!==old,previousImage);
  await coverPanel.locator('[data-cover-preview-panel]').waitFor({state:'visible'});
  await page.screenshot({path:'screenshots/production-art-to-cover.png'});
  await writeFile('screenshots/production-handoff.json',JSON.stringify({passed:true,scriptToVoice:true,artToCover:true,localVoiceToMontage:true,audioBytes:wav.length,audioDurationSec:1},null,2));
  {
  // Separate browser context prevents test credentials/preferences touching other checks.
  const voiceTest=await browser.newPage({viewport:{width:1600,height:1000}});
  const queries=[];
  let paidRequests=0,usedCredits=100,balanceRequests=0;
  const mp3Fixture=Buffer.from('SUQzBAAAAAAAIlRTU0UAAAAOAAADTGF2ZjYxLjcuMTAzAAAAAAAAAAAAAAD/81jAAAAAAAAAAAAASW5mbwAAAA8AAAAHAAADqABOTk5OTk5OTk5OTk5OTmxsbGxsbGxsbGxsbGxsiYmJiYmJiYmJiYmJiYmnp6enp6enp6enp6enp6fExMTExMTExMTExMTExOLi4uLi4uLi4uLi4uLi//////////////////8AAAAATGF2YzYxLjE5AAAAAAAAAAAAAAAAJAQgAAAAAAAAA6jG75MyAAAAAAAAAAAAAAD/8zjEABO4Zow/TxgAC9bbtwr1er1er1ezv36sTiGKhrLeJuJuOMhBoGghisZHgIA+D4Pn8o7Ln+UdOdPnOX85y/u6fdlATB8+sPggGJQBg++TBA5l393Lg+D4PoARFIwGBAIBAIAAAA0pYb//8zjEEBkpjq2/maAC/99pT936VI01DBQw+nWRB6YEQoXMiFQMUxBQWTgGIiBb0aizhQQoIhv+OaOaTRFiLf+TI5o5pNEWIt/+Yl0mTIvF4x//y6XUjIyRBVn+WCoKiIKgrf//7JFjIJnjX4b/8zjEChdQehwB30AAANgERgHIEUYFiATGBYAiZg8gnCZiUH7Gn/imhhyYeMYTUDvmDMBfpgBoKeYE8AbmANABZKAAIVO83ECRqu6FZS5H+f38mr/T9u3+m1P/V70L12rVIAX///k/qgxZkyH/8zjECxXIdhwSz/hkEyYjO/MAfAcjARgO8wMcLWMS6dIjKKQ7wwKIDNMpiI41cTNp/MuhAFCkv0yWBpy5VPbV2Ln0z/rtKfrf2ff/T/tKXI67du7c3qs+5CoBk5RG5f2pSUlSUMMSLZe4RgL/8zjEEhZAdlgXXRgAAYYCAUYZBQaE84avEAAg4KwBMCAUAoBNbp43T09sQiwfB8HDgnPlwQ4kOcMco7hjlHcEOUdwxyjuGOUdwxymqGOJHWWco6oCTDCCCQEQUiJw1Q/5jgQ8hZlDX+bE4a7/8zjEGBrpnnxTmpAA/08t/wD+AtANixZpECnw0MLMA3jFjJk0OmPhjAMTjNidBKbLRr+OeMwLnJscwc9f/zMmCbMy4Xzv/+YF86YGZ0wMzv/ULiosJRU7/9QlFQkVYEitTEFNRTMuMTAwVVX/8zjECwAAA0gBwAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVU=','base64');
  const fixture=[
    {voice_id:'ci-en-m',name:'English Male',labels:{language:'en',gender:'male'}},
    {voice_id:'ci-us-m',name:'American Male',labels:{language:'en',accent:'american',gender:'male'}},
    {voice_id:'ci-en-f',name:'English Female',labels:{language:'en',gender:'female'}},
    {voice_id:'ci-ru-f',name:'Russian Female',labels:{language:'ru',gender:'female'},verified_languages:[{language:'en'}]},
    {voice_id:'ci-uk-m',name:'Ukrainian Male',labels:{language:'uk',gender:'male'}},
    {voice_id:'ci-de-m',name:'German Male',labels:{language:'de',gender:'male'},verified_languages:[{language:'en'}]},
    {voice_id:'ci-unknown',name:'Unknown',labels:{gender:'male'},verified_languages:[{language:'en'}]},
    {voice_id:'ci-no-gender',name:'No Gender',labels:{language:'en'}}
  ];
  try{
    await voiceTest.route('https://api.elevenlabs.io/**',async route=>{
      const url=new URL(route.request().url());
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'}});
      if(url.pathname==='/v1/user/subscription'){
        balanceRequests++;
        return route.fulfill({json:{character_count:usedCredits,character_limit:1000,tier:'creator'},headers:{'access-control-allow-origin':'*'}});
      }
      if(url.pathname==='/v1/text-to-speech/ci-en-m'&&route.request().method()==='POST'){
        if(route.request().headers()['xi-api-key']!=='ci-only-voice-key')throw Error('Wrong paid account');
        const data=route.request().postDataJSON();
        if(data.text!=='Hello Brian.'||data.model_id!=='eleven_multilingual_v2')throw Error('Paid preview text/model changed');
        paidRequests++;usedCredits+=7;
        return route.fulfill({status:200,body:mp3Fixture,headers:{'content-type':'audio/mpeg','character-cost':'7','access-control-allow-origin':'*','access-control-expose-headers':'character-cost'}});
      }
      if(url.pathname!=='/v2/voices')return route.fulfill({status:400,body:'Unexpected request'});
      if(route.request().headers()['xi-api-key']!=='ci-only-voice-key')throw Error('Wrong catalog account');
      queries.push({language:url.searchParams.get('language'),gender:url.searchParams.get('gender'),token:url.searchParams.get('next_page_token')});
      // Deliberately mixed response proves client filtering, not just API parameters.
      const second=url.searchParams.has('next_page_token');
      await route.fulfill({json:{voices:second?[fixture[1],...fixture.slice(4)]:fixture.slice(0,4),has_more:!second,next_page_token:second?null:'ci-next'},headers:{'access-control-allow-origin':'*'}});
    });
    await voiceTest.goto(page.url());
    await voiceTest.locator('.neon-dashboard').waitFor();
    await voiceTest.locator('button[title="Nexus Voice"]').click();
    const panel=voiceTest.locator('#view-voice');
    const nav=panel.getByRole('navigation',{name:'Nexus Voice navigation'});
    await panel.getByRole('button',{name:/ElevenLabs API \(Кинематографичный/}).click();
    await nav.getByRole('button',{name:'Аккаунты / Accounts',exact:true}).click();
    await panel.locator('#eleven_key_1').fill('ci-only-voice-key');
    await nav.getByRole('button',{name:'Дикторы / Voice Library',exact:true}).click();
    const picker=panel.locator('#voice_id_select');
    const getIds=()=>picker.locator('option').evaluateAll(els=>els.map(el=>el.value).filter(Boolean).sort());
    for(const [lang,gender,apiLang,expected] of [['English','male','en',['ci-en-m','ci-us-m']],['Русский','female','ru',['ci-ru-f']],['Українська','male','uk',['ci-uk-m']],['Українська','female','uk',[]]]){
      await panel.locator('#voice_lang_select').selectOption(lang);
      await panel.locator('#voice_gender_select').selectOption(gender);
      await voiceTest.waitForFunction(()=>document.querySelector('#voice_id_select')?.options.length===1);
      const before=queries.length;
      await panel.getByRole('button',{name:'Загрузить голоса',exact:true}).click();
      await panel.getByRole('button',{name:'Обновить голоса',exact:true}).waitFor();
      await voiceTest.waitForFunction(ids=>JSON.stringify([...document.querySelector('#voice_id_select').options].map(o=>o.value).filter(Boolean).sort())===JSON.stringify(ids),expected);
      if(JSON.stringify(await getIds())!==JSON.stringify(expected))throw Error('Voice filter mismatch');
      const requests=queries.slice(before);
      if(requests.length!==2||requests.some(q=>q.language!==apiLang||q.gender!==gender)||requests[1].token!=='ci-next')throw Error('Voice API filters/pagination mismatch');
      await voiceTest.screenshot({path:'screenshots/voice-strict-'+apiLang+'-'+gender+'.png'});
    }
    const before=queries.length;
    await panel.getByRole('button',{name:'Обновить голоса',exact:true}).click();
    await panel.getByRole('button',{name:'Обновить голоса',exact:true}).waitFor();
    if(queries.length!==before+2)throw Error('Voice refresh did not request API');
    await writeFile('screenshots/voice-strict-filter.json',JSON.stringify({passed:true,fixtureOnly:true,queries},null,2));
    await panel.locator('#voice_lang_select').selectOption('English');
    await panel.locator('#voice_gender_select').selectOption('male');
    await panel.getByRole('button',{name:'Загрузить голоса',exact:true}).click();
    await picker.locator('option[value="ci-en-m"]').waitFor({state:'attached'});
    await picker.selectOption('ci-en-m');
    await nav.getByRole('button',{name:'Генерация и аудио / Generation & Audio',exact:true}).click();
    const paid=panel.getByRole('region',{name:'ElevenLabs paid voice workspace'});
    await paid.getByLabel('ElevenLabs paid text',{exact:true}).fill('Hello Brian.');
    await paid.getByLabel('Paid voice character count',{exact:true}).filter({hasText:'Символов: 12'}).waitFor();
    await paid.getByRole('button',{name:'Сгенерировать озвучку (платно)',exact:true}).click();
    await paid.getByLabel('Paid ElevenLabs audio',{exact:true}).waitFor({state:'visible'});
    const player=paid.getByLabel('Paid ElevenLabs audio',{exact:true});
    await player.evaluate(el=>new Promise((resolve,reject)=>{if(el.readyState>=1)return resolve();el.addEventListener('loadedmetadata',resolve,{once:true});el.addEventListener('error',reject,{once:true});}));
    if(!(await player.evaluate(el=>Number.isFinite(el.duration)&&el.duration>0)))throw Error('Paid MP3 not playable');
    await player.evaluate(async el=>{el.currentTime=0;await el.play();});
    await voiceTest.waitForFunction(()=>document.querySelector('[aria-label="Paid ElevenLabs audio"]').currentTime>0);
    await paid.getByRole('button',{name:'Сгенерировать озвучку (платно)',exact:true}).waitFor();
    const numbers=await paid.getByLabel('ElevenLabs credit balance',{exact:true}).locator('strong').allTextContents();
    if(numbers.map(x=>x.replace(/\s/g,'')).join(',')!=='1000,900,7,893'||paidRequests!==1||balanceRequests<2)throw Error('Paid credit receipt mismatch '+JSON.stringify(numbers));
    await paid.getByLabel('Paid audio filename',{exact:true}).fill('Brian-test');
    const [paidDownload]=await Promise.all([voiceTest.waitForEvent('download'),paid.getByRole('link',{name:'Сохранить / скачать MP3'}).click()]);
    if(paidDownload.suggestedFilename()!=='Brian-test.mp3'||!Buffer.from(await readFile(await paidDownload.path())).equals(mp3Fixture)||paidRequests!==1)throw Error('Paid audio download mismatch or duplicate billing');
    await voiceTest.screenshot({path:'screenshots/voice-paid-workspace.png'});
    await writeFile('screenshots/voice-paid-checks.json',JSON.stringify({passed:true,fixtureOnly:true,paidRequests,balanceRequests,creditsBefore:900,cost:7,creditsAfter:893},null,2));
    const cloudChecks=[];
    let azureRequests=0,googleRequests=0;
    await voiceTest.route('https://*.tts.speech.microsoft.com/**',async route=>{
      const req=route.request(),url=new URL(req.url());
      const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'};
      if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
      if(req.headers()['ocp-apim-subscription-key']!=='ci-azure-key'||url.hostname!=='westeurope.tts.speech.microsoft.com')throw Error('Azure account/region mismatch');
      if(url.pathname==='/cognitiveservices/voices/list')return route.fulfill({headers:cors,json:[
       {ShortName:'en-US-GuyNeural',DisplayName:'Guy',Locale:'en-US',Gender:'Male',VoiceType:'Neural'},
       {ShortName:'en-US-JennyNeural',DisplayName:'Jenny',Locale:'en-US',Gender:'Female',VoiceType:'Neural'},
       {ShortName:'ru-RU-DmitryNeural',DisplayName:'Dmitry',Locale:'ru-RU',Gender:'Male',VoiceType:'Neural'},
       {ShortName:'uk-UA-PolinaNeural',DisplayName:'Polina',Locale:'uk-UA',Gender:'Female',VoiceType:'Neural'}]});
      if(url.pathname==='/cognitiveservices/v1'&&req.method()==='POST'){
       if(!req.postData().includes('name="en-US-GuyNeural"')||!req.postData().includes('Hello &amp; world')||req.headers()['x-microsoft-outputformat']!=='audio-24khz-96kbitrate-mono-mp3')throw Error('Azure synthesis payload mismatch');
       azureRequests++;return route.fulfill({body:mp3Fixture,headers:{...cors,'content-type':'audio/mpeg'}});
      }
      return route.fulfill({status:400,headers:cors});
    });
    await voiceTest.route('https://texttospeech.googleapis.com/**',async route=>{
      const req=route.request(),url=new URL(req.url());
      const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'};
      if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
      if(req.headers()['authorization']!=='Bearer ci-google-token'||req.headers()['x-goog-user-project']!=='ci-voice-project')throw Error('Google account mismatch');
      if(url.pathname==='/v1/voices'){
       if(!['en','ru','uk'].includes(url.searchParams.get('languageCode')))throw Error('Google language filter absent');
       return route.fulfill({headers:cors,json:{voices:[
        {name:'en-US-Standard-B',languageCodes:['en-US'],ssmlGender:'MALE'},
        {name:'en-US-Standard-C',languageCodes:['en-US'],ssmlGender:'FEMALE'},
        {name:'ru-RU-Standard-A',languageCodes:['ru-RU'],ssmlGender:'FEMALE'},
        {name:'uk-UA-Wavenet-A',languageCodes:['uk-UA'],ssmlGender:'FEMALE'},
        {name:'en-US-Standard-X',languageCodes:['en-US'],ssmlGender:'NEUTRAL'}]}});
      }
      if(url.pathname==='/v1/text:synthesize'&&req.method()==='POST'){
       const d=req.postDataJSON();if(d.voice.name!=='en-US-Standard-B'||d.voice.languageCode!=='en-US'||d.input.text!=='Hello & world'||d.audioConfig.audioEncoding!=='MP3')throw Error('Google synthesis payload mismatch');
       googleRequests++;return route.fulfill({headers:cors,json:{audioContent:mp3Fixture.toString('base64')}});
      }
      return route.fulfill({status:400,headers:cors});
    });
    for(const [provider,regionName,cred,expected] of [['Azure Speech','Azure Speech workspace','ci-azure-key','en-US-GuyNeural|en-US'],['Google Cloud TTS','Google Cloud TTS workspace','ci-google-token','en-US-Standard-B|en-US']]){
      await panel.getByRole('button',{name:provider,exact:true}).click();
      const cloud=panel.getByRole('region',{name:regionName,exact:true});
      await cloud.getByLabel('Cloud speech credential').fill(cred);
      if(provider==='Google Cloud TTS')await cloud.getByLabel('Google Cloud project').fill('ci-voice-project');
      const picker=cloud.getByLabel('Cloud voice selection');
      for(const [language,gender,ids] of [['ru','female',provider==='Azure Speech'?[]:['ru-RU-Standard-A|ru-RU']],['uk','female',provider==='Azure Speech'?['uk-UA-PolinaNeural|uk-UA']:['uk-UA-Wavenet-A|uk-UA']],['en','male',[expected]]]){
       await cloud.getByLabel('Cloud voice language').selectOption(language);
       await cloud.getByLabel('Cloud voice gender').selectOption(gender);
       await cloud.getByRole('button',{name:'Загрузить голоса',exact:true}).click();
       await cloud.getByRole('button',{name:'Обновить голоса',exact:true}).waitFor();
       const actual=await picker.locator('option').evaluateAll(els=>els.map(o=>o.value).filter(Boolean));
       if(JSON.stringify(actual)!==JSON.stringify(ids))throw Error(provider+' strict filter mismatch: '+JSON.stringify(actual));
      }
      await picker.selectOption(expected);
      await cloud.getByLabel('Cloud narration text').fill('Hello & world');
      await cloud.getByLabel('Cloud text count').filter({hasText:'Символов: 13'}).waitFor();
      voiceTest.once('dialog',d=>d.accept());
      await cloud.getByRole('button',{name:'Сгенерировать озвучку',exact:true}).click();
      const audio=cloud.getByLabel('Cloud generated audio');
      await audio.waitFor({state:'visible'});
      await audio.evaluate(async el=>{await el.play();});
      await voiceTest.waitForFunction(()=>[...document.querySelectorAll('[aria-label="Cloud generated audio"]')].some(el=>el.currentTime>0));
      await cloud.getByLabel('Cloud audio filename').fill('ci-cloud-voice');
      const [download]=await Promise.all([voiceTest.waitForEvent('download'),cloud.getByRole('link',{name:'Скачать MP3',exact:true}).click()]);
      if(download.suggestedFilename()!=='ci-cloud-voice.mp3'||!Buffer.from(await readFile(await download.path())).equals(mp3Fixture))throw Error(provider+' MP3 mismatch');
      const engineId=provider==='Azure Speech'?'azure':'google';
      await voiceTest.evaluate(()=>window.scrollTo(0,0));
      await voiceTest.screenshot({path:'screenshots/cloud-voice-'+engineId+'.png',fullPage:true});
      const sentName='ci-'+engineId+'-handoff.mp3';
      await cloud.getByLabel('Cloud audio filename').fill(sentName);
      await cloud.getByRole('button',{name:'Передать в Montage',exact:true}).click();
      await voiceTest.locator('button[title="Nexus Montage"]').click();
      const cloudMontage=voiceTest.locator('#view-combine');
      await cloudMontage.locator('[data-v10-tabs="montage"] button').filter({hasText:'Звук и видео'}).click();
      await cloudMontage.locator('[data-master-audio-name]').filter({hasText:sentName}).waitFor({state:'visible'});
      const metadata=await cloudMontage.locator('[data-master-audio-metadata]').innerText();
      if(!metadata.includes(mp3Fixture.length+' байт'))throw Error(provider+' handoff lost original MP3 size: '+metadata);
      await voiceTest.screenshot({path:'screenshots/cloud-voice-'+engineId+'-montage.png'});
      await voiceTest.locator('button[title="Nexus Voice"]').click();
      cloudChecks.push({provider,passed:true,fixtureOnly:true,filters:true,playback:true,download:true,montage:true});
    }
    if(azureRequests!==1||googleRequests!==1)throw Error('Cloud duplicate synthesis');
    await writeFile('screenshots/cloud-voice-checks.json',JSON.stringify(cloudChecks,null,2));

  }finally{await voiceTest.close();}
  }



  await homeLink.click();
  await page.locator('.neon-studio-start[data-studio-start="verbaflow"]').waitFor({state:'visible'});
  const headerLayout=await page.locator('.nexus-header-actions>button').evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect();return {top:r.top,height:r.height,width:r.width};}));
  if(headerLayout.length!==3||headerLayout.some(r=>Math.abs(r.top-headerLayout[0].top)>1||Math.abs(r.height-headerLayout[0].height)>1||Math.abs(r.width-headerLayout[0].width)>1))throw Error('Header actions not aligned: '+JSON.stringify(headerLayout));
  const headerBorders=await page.locator('.nexus-smart-header button,.nexus-smart-header .nexus-header-item,.nexus-smart-header .nexus-header-status').evaluateAll(els=>els.map(el=>({text:el.textContent.trim(),width:parseFloat(getComputedStyle(el).borderTopWidth),style:getComputedStyle(el).borderTopStyle})));
  if(headerBorders.length<6||headerBorders.some(x=>x.width<1||x.style==='none'))throw Error('Missing approved header border');
  await writeFile('screenshots/header-borders.json',JSON.stringify(headerBorders,null,2));
  await page.locator('button[title="Nexus Script"]').click();
  await page.getByRole('button',{name:/^Project library$|^Библиотека проектов$/}).click();
  await page.getByLabel('New project name',{exact:true}).waitFor();
  await page.locator('button[title="Nexus Voice"]').click();
  if(await page.locator('.neon-library').isVisible())throw Error('Library remained open after studio navigation');
  await page.locator('button[title="Nexus Script"]').click();
  await page.getByRole('button',{name:/^Project library$|^Библиотека проектов$/}).click();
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
  // Use a fresh page lifecycle for isolated-library acceptance: the full workbench
  // intentionally remains mounted while hidden, to preserve its unsaved media.
  await page.reload();
  await page.locator('.neon-dashboard-nav').waitFor({state:'visible'});
  await page.getByRole('button',{name:/^Project library$|^Библиотека проектов$/}).click();
  await page.getByLabel('Isolated workspace',{exact:true}).waitFor({state:'visible'});
  for(const workspace of ['histoviva','the_whisker_trio']){
    await page.getByLabel('Isolated workspace',{exact:true}).selectOption(workspace);
    await page.locator('[data-project-state="empty"]').waitFor({state:'attached'});
    await page.locator('.neon-dashboard-nav').waitFor();
    for(const width of [390,768,1024,1600]){
      await page.setViewportSize({width,height:1000});
      const layout=await page.locator('.neon-dashboard').evaluate(el=>({width:el.clientWidth,overflow:document.documentElement.scrollWidth-innerWidth,fields:el.querySelectorAll('textarea').length,emptyWidth:el.querySelector('.neon-dashboard-main').getBoundingClientRect().width,nav:el.querySelectorAll('.neon-dashboard-nav button').length}));
      if(layout.overflow>0||layout.fields||layout.emptyWidth<layout.width*.5||layout.nav!==expectedNav.length)throw new Error('Empty workspace layout: '+JSON.stringify(layout));
      const headerMetrics=await page.locator('.nexus-smart-header').evaluate(header=>{
        const h=header.getBoundingClientRect(),context=header.querySelector('.nexus-header-context').getBoundingClientRect(),actions=header.querySelector('.nexus-header-actions').getBoundingClientRect();
        const buttons=[...header.querySelectorAll('.nexus-header-actions>button')].map(el=>{const r=el.getBoundingClientRect();return {width:r.width,height:r.height,top:r.top,left:r.left,right:r.right};});
        return {width:h.width,height:h.height,contextWidth:context.width,actionsWidth:actions.width,buttons};
      });
      const minWidth=width<=600?100:width<=1050?115:150;
      if(headerMetrics.buttons.length!==3||headerMetrics.buttons.some(b=>b.width<minWidth||b.height<44||b.height>100)||headerMetrics.actionsWidth<headerMetrics.width*(width<=1050?.8:.55)||headerMetrics.height>(width<=600?320:240))throw Error('Header controls collapsed at '+width+': '+JSON.stringify(headerMetrics));
      await writeFile('screenshots/header-'+workspace+'-'+width+'.json',JSON.stringify(headerMetrics,null,2));
      await page.screenshot({path:'screenshots/empty-'+workspace+'-'+width+'.png',fullPage:true});
    }
  }
  await page.getByLabel('Isolated workspace',{exact:true}).selectOption('histoviva');
  await page.screenshot({path:'screenshots/home.png',fullPage:true});
  if(await page.locator('.nexus-header-actions').getByRole('button',{name:/Центр подключений|Connection Hub/}).count())throw Error('Obsolete global connection action present');
  await page.getByRole('button',{name:/^Project library$|^Библиотека проектов$/}).click();
  const hubButton=page.getByRole('button',{name:'Разрешения и доступ проекта',exact:true});
  await hubButton.click();
  const hubHeading=page.locator('[aria-label="Nexus Connection Hub"] h2');
  await hubHeading.waitFor({state:'visible'});
  const closePosition=await page.locator('.neon-hub-topbar').evaluate(el=>{const bar=el.getBoundingClientRect(),button=el.querySelector('button').getBoundingClientRect();return {right:Math.abs(bar.right-button.right),left:button.left-bar.left};});
  if(closePosition.right>5||closePosition.left<0)throw Error('Connection close button is not aligned right');
  const hub=page.getByRole('dialog',{name:'Connection Hub'});
  await hub.getByRole('article').filter({hasText:'Microsoft Edge TTS'}).getByRole('button',{name:'Выбрать',exact:true}).click();
  if(await hub.getByLabel('Connection provider').inputValue()!=='edgetts')throw Error('Provider card did not select Edge TTS');
  await hub.getByRole('article').filter({hasText:'ElevenLabs'}).getByRole('button',{name:'Выбрать',exact:true}).click();
  const hubIcon=await hubHeading.evaluate(el=>getComputedStyle(el,'::before').backgroundImage);
  await writeFile('screenshots/hub-icon.json',JSON.stringify({background:hubIcon},null,2));
  if(!hubIcon.includes('/ai-models.png'))throw new Error('AI Models icon binding failed');
  await writeFile('screenshots/usability-checks.json',JSON.stringify({distinctProductionPanels:startHeadings.size,headerLayout,closePosition,providerSelection:true,libraryClosesOnNavigation:true},null,2));
  await page.screenshot({path:'screenshots/connection-hub.png'});
  await page.getByRole('dialog',{name:'Connection Hub'}).getByRole('button',{name:/^(Close|Закрыть)$/}).click();
  for(const [workspace,format,name,modules] of [
    ['histoviva','video','HISTOVIVA CI Preview',studios],
    ['the_whisker_trio','video','The Whisker Trio CI Preview',studios],
    ['the_whisker_trio','ambient','The Whisker Trio Ambient CI Preview',['Ambient']]
  ]){
    try {
      await page.getByRole('button',{name:/^Project library$|^Библиотека проектов$/}).click();
      await page.getByLabel('Isolated workspace',{exact:true}).selectOption(workspace);
      await page.getByLabel('Project format',{exact:true}).selectOption(format);
      await page.getByLabel('New project name',{exact:true}).fill(name);
      await page.getByRole('button',{name:/Create isolated project|Создать независимый проект/}).click();
      await page.locator('.nexus-header-context strong').filter({hasText:name}).waitFor();
      await page.locator('.neon-dashboard-nav').waitFor({state:'visible'});
      await page.screenshot({path:'screenshots/active-'+workspace+'-'+format+'.png',fullPage:true});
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
          await assertSelection(studio,'workbench');
          const expected={Script:'Native VerbaFlow',Voice:'Native Voice Studio',Art:'Native Image Art Editor',Montage:'Native Montage Combine',Cover:'Native Thumbnail Studio',Growth:'Native YouTube SEO',Ambient:'Scoped Loop settings'}[studio];
          const panel=page.locator('.neon-dashboard-main .nexus-workspace-content > fieldset[aria-label]').filter({hasNot:page.locator('fieldset[aria-label="Local project assets"]')});
          await panel.waitFor({state:'visible'});
          const label=await panel.getAttribute('aria-label');
          if(studio!=='Ambient'&&studio!=='Cover'&&label!==expected)throw Error('Wrong workbench: '+label);
          const border=await panel.evaluate(el=>getComputedStyle(el.parentElement).borderTopWidth);
          if(parseFloat(border)<1)throw Error('Missing studio border');
          await page.screenshot({path:'screenshots/'+workspace+'-'+format+'-'+studio+'.png',fullPage:true});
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
            // A one-panel import layout has no scrollable inspector beside the canvas.
            // Verify its actual compact geometry, then exercise sticky scrolling against
            // the full editing inspector, retaining the same strict scroll assertion.
            const compactPreview=page.locator('[data-art-viewport]').first();
            await compactPreview.scrollIntoViewIfNeeded();
            const compactRect=await compactPreview.evaluate(el=>{const r=el.getBoundingClientRect();const header=document.querySelector('.nexus-smart-header').getBoundingClientRect();return {top:r.top,bottom:r.bottom,headerBottom:header.bottom,height:r.height,viewport:innerHeight};});
            if(compactRect.height>compactRect.viewport||compactRect.bottom<=compactRect.headerBottom)throw Error('Compact Art canvas not accessible: '+JSON.stringify(compactRect));
            await toggle.click();
            if(await toggle.getAttribute('aria-pressed')!=='false')throw Error('Art full inspector unavailable');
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
            if(studio==='Art')await page.locator('[data-art-compact-toggle]').click();
          }
          const bindings=await page.evaluate(()=>['.nexus-help-trigger','.nexus-card-menu [data-nexus-export]','[aria-label="Persistent project images"] h3','[aria-label="Nexus Connection Hub"] h2','.nexus-workspace-content > details > summary'].map(selector=>{const el=document.querySelector(selector);return {selector,matched:!!el,visible:!!el?.getClientRects().length,before:el?getComputedStyle(el,'::before').backgroundImage:null,after:el?getComputedStyle(el,'::after').backgroundImage:null}}));
          for(const width of [390,768,1024]){
            await page.setViewportSize({width,height:844});
            const metrics=await page.evaluate(()=>({width:innerWidth,pageWidth:document.documentElement.scrollWidth,overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth)}));
            responsive.push({name,studio,...metrics});
            if(width===390&&name==='HISTOVIVA CI Preview')await page.screenshot({path:'screenshots/mobile-'+studio+'.png'});
          }
          await page.setViewportSize({width:1600,height:1000});
          results.push({name,studio,status:'captured',layout,bindings,keyboard:{tab:forward,shiftTab:returned,enter:true}});
          console.log(JSON.stringify({name,studio,layout}));
        }catch(e){results.push({name,studio,status:'failed',error:String(e)});}
      }
    }catch(e){results.push({name,status:'failed',error:String(e)});}
  }
  // Exercise actual storage through the UI, in the isolated browser profile.
  await page.getByRole('button',{name:/^Project library$|^Библиотека проектов$/}).click();
  const projectId=await page.getByLabel('Isolated project',{exact:true}).inputValue();
  if(!projectId)throw Error('Persistence test requires an active ambient project');
  const ambient=page.locator('button[title="Nexus Ambient"]');
  await ambient.click();
  const fps=page.getByLabel('Loop fps',{exact:true});
  await fps.waitFor({state:'visible'});
  const original=await fps.inputValue();
  const changed=original==='30'?'60':'30';
  await fps.selectOption(changed);
  if(await fps.inputValue()!==changed)throw Error('Ambient setting did not change');
  const saveButton=page.getByRole('button',{name:/^Save project$|^Сохранить проект$/});
  await saveButton.click();
  await page.waitForFunction(()=>document.querySelector('.nexus-header-status')?.getAttribute('data-state')==='saved');
  await page.reload();
  await page.locator('.neon-dashboard-nav').waitFor();
  await page.getByRole('button',{name:/^Project library$|^Библиотека проектов$/}).click();
  await page.getByLabel('Isolated workspace',{exact:true}).selectOption('the_whisker_trio');
  const picker=page.getByLabel('Isolated project',{exact:true});
  await picker.selectOption(projectId);
  await page.locator('.nexus-header-context strong').filter({hasText:'The Whisker Trio Ambient CI Preview'}).waitFor();
  await ambient.click();
  await fps.waitFor({state:'visible'});
  const restored=await fps.inputValue();
  persistence.push({projectId,original,changed,restored,passed:restored===changed});
  if(restored!==changed)throw Error('Saved Ambient setting lost after reload');
  await page.screenshot({path:'screenshots/persistence-after-reload.png',fullPage:true});
  if(await page.locator('[aria-label="Help language"]').count())throw Error('Unexpected UI language selector');
  if(!await page.locator('.nexus-header-brand').innerText().then(s=>s.includes('V1.0')))throw Error('Wrong release branding');
  await page.getByRole('button',{name:'Производственный черновик',exact:true}).click();
  const production=page.locator('.nexus-production-workbench');
  await production.waitFor({state:'visible'});
  for(const [name,id] of Object.entries({Script:'verbaflow',Voice:'voice',Art:'editor',Montage:'combine',Ambient:'loop',Cover:'thumb',Growth:'seo'})){
    await page.locator('button[title="Nexus '+name+'"]').click();
    const panel=production.locator('#view-'+id);
    await panel.waitFor({state:'visible'});
    const passed=await page.locator('.neon-dashboard-nav').count()===1&&await page.locator('.nexus-smart-header').count()===1&&await production.locator('.studio-view:visible').count()===1&&await panel.locator('button,input,textarea,select').count()>0;
    productionChecks.push({name,id,passed});
    if(!passed)throw Error('Production workbench missing: '+name);
    await page.screenshot({path:'screenshots/production-'+name+'.png',fullPage:true});
  }
  await page.getByRole('button',{name:/^Project library$|^Библиотека проектов$/}).click();
  await production.waitFor({state:'hidden'});
  if(await page.getByLabel('Isolated project',{exact:true}).inputValue()!==projectId)throw Error('Scoped project changed by opening production draft');
  // Use a deterministic saved draft in the isolated CI browser, never a real user's data.
  await page.reload();
  await page.locator('.neon-dashboard-nav').waitFor();
  await page.getByRole('button',{name:/^Project library$|^Библиотека проектов$/}).click();
  await page.getByLabel('Isolated workspace',{exact:true}).selectOption('histoviva');
  await page.getByLabel('New project name',{exact:true}).waitFor();
  const fixture={version:1,project:{name:'Проверка переноса V1.0',seo_script_text:'SEO',thumb_title:'Title',thumb_badge:'Badge',verbaflow_chapters_txt:'Intro'},verbaflow:{source_text:'Контрольный сценарий переноса'},render_settings:{video_fps:30,video_codec:'libx264',loop_resolution:'4k',loop_hours:3,timeline_slots:[],video_crf:20,audio_bitrate_kbps:320,act_crossfade_sec:90,internal_loop_crossfade_sec:1,final_black_screen_enabled:true,final_black_screen_sec:2,bitrate_preset:'cinema',seamless_transition_mode:'crossfade',use_embedded_audio:true}};
  const raw=JSON.stringify(fixture);
  await page.evaluate(raw=>localStorage.setItem('aether_workspace_draft',raw),raw);
  const prior=await page.getByLabel('Isolated project',{exact:true}).locator('option').evaluateAll(a=>a.map(x=>x.value));
  await page.getByText('Перенос производственного черновика',{exact:true}).click();
  await page.getByLabel('Включить сохранённые настройки SEO, озвучивания и обложек').uncheck();
  await page.getByRole('button',{name:'Проверить черновик перед переносом'}).click();
  await page.getByTestId('migration-preview').waitFor();
  await page.getByRole('button',{name:'Создать копию в библиотеке'}).click();
  await page.getByTestId('migration-message').filter({hasText:'Копия черновика добавлена'}).waitFor();
  const after=await page.getByLabel('Isolated project',{exact:true}).locator('option').evaluateAll(a=>a.map(x=>x.value));
  const imported=after.find(id=>!prior.includes(id));
  const originalPreserved=await page.evaluate(raw=>localStorage.getItem('aether_workspace_draft')===raw,raw);
  const existingPreserved=prior.every(id=>after.includes(id));
  if(!imported||after.length!==prior.length+1||!originalPreserved||!existingPreserved)throw Error('Migration did not preserve source and existing projects');
  await page.getByRole('button',{name:'Проверить черновик перед переносом'}).click();
  await page.getByRole('button',{name:'Создать копию в библиотеке'}).click();
  await page.getByTestId('migration-message').filter({hasText:'уже перенесён'}).waitFor();
  const repeated=await page.getByLabel('Isolated project',{exact:true}).locator('option').count();
  if(repeated!==after.length)throw Error('Repeated migration duplicated project');
  migrationChecks.push({passed:true,originalPreserved,existingPreserved,repeatedImportPreserved:true});
  await page.screenshot({path:'screenshots/migration-v1.png',fullPage:true});
  // Test the new reverse transfer with a real browser File and IndexedDB transaction.
  const readProject=async()=>page.evaluate(async id=>{
    const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('aether_studio_v9');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});
    try{
      const tx=db.transaction(['projects','project_assets'],'readonly');
      const read=q=>new Promise((resolve,reject)=>{q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});
      const [project,assets]=await Promise.all([read(tx.objectStore('projects').get(id)),read(tx.objectStore('project_assets').index('projectId').getAll(id))]);
      return {revision:project.revision,script:project.payload.script,assets:await Promise.all(assets.map(async a=>({id:a.assetId,name:a.name,sha256:a.sha256,text:await a.blob.text()})))};
    }finally{db.close();}
  },imported);
  const beforeReturn=await readProject();
  await page.getByLabel('Isolated project',{exact:true}).selectOption(imported);
  await page.locator('.nexus-header-context strong').filter({hasText:fixture.project.name}).waitFor();
  await page.getByRole('button',{name:'Открыть производственную копию проекта',exact:true}).click();
  await page.getByRole('dialog',{name:'Открыть производственную копию?'}).getByRole('button',{name:'Открыть копию',exact:true}).click();
  await production.waitFor({state:'visible'});
  const copyKey='nexus-production-copy:histoviva:'+imported+':'+beforeReturn.revision;
  await page.waitForFunction(key=>{const value=localStorage.getItem(key);return !!value&&JSON.parse(value).updated_at>0&&localStorage.getItem(key+':seo')!==null&&localStorage.getItem(key+':voice')!==null&&localStorage.getItem(key+':thumbnails')!==null;},copyKey);
  await production.getByText('Локальные медиафайлы проекта',{exact:false}).first().click();
  const fileText='1\n00:00:00,000 --> 00:00:01,000\nCI media\n';
  await production.getByLabel('Выбрать медиафайлы (до 96 МБ суммарно)').setInputFiles({name:'ci-return.srt',mimeType:'application/x-subrip',buffer:Buffer.from(fileText)});
  await production.getByText('К возврату: 1 файлов',{exact:false}).waitFor();
  await production.getByRole('button',{name:'Вернуть изменения в библиотеку',exact:true}).click();
  const returnDialog=page.getByRole('dialog',{name:'Вернуть изменения в библиотеку?'});
  await returnDialog.waitFor({state:'visible'});
  if(!(await returnDialog.innerText()).includes('Новых вложений: 1'))throw Error('Return attachment confirmation missing');
  await page.screenshot({path:'screenshots/production-return-confirmation.png'});
  await returnDialog.getByRole('button',{name:'Сохранить новую ревизию',exact:true}).click();
  await production.waitFor({state:'detached'});
  const afterReturn=await readProject();
  const originalStillPreserved=await page.evaluate(raw=>localStorage.getItem('aether_workspace_draft')===raw,raw);
  const returnedAsset=afterReturn.assets.find(a=>a.name==='ci-return.srt'&&a.id.startsWith('production-file:'));
  if(afterReturn.revision!==beforeReturn.revision+1||afterReturn.script!==beforeReturn.script||!returnedAsset||returnedAsset.text!==fileText||!returnedAsset.sha256||!originalStillPreserved||beforeReturn.assets.some(a=>!afterReturn.assets.some(b=>a.id===b.id&&a.sha256===b.sha256)))throw Error('Production return did not preserve revision, source or media');
  Object.assign(migrationChecks[0],{reverseTransferPassed:true,mediaReturnPassed:true,originalStillPreserved,revision:afterReturn.revision});
  await page.screenshot({path:'screenshots/production-return-saved.png',fullPage:true});
  await page.locator('button[title="Nexus Voice"]').click();
  await page.locator('fieldset[aria-label="Native Voice Studio"]').waitFor({state:'visible'});
  // Home deliberately saves pending edits, including Voice preferences initialized on mount.
  // Exercise a real unsaved edit rather than demanding that the revision stay unchanged.
  const editedScript=afterReturn.script+'\nПроверка сохранения при возврате на главную.';
  await page.getByRole('navigation',{name:'Nexus Voice navigation'}).getByRole('button',{name:'Сценарий / Script',exact:true}).click();
  await page.getByLabel('Nexus Voice narration script',{exact:true}).fill(editedScript);
  await page.waitForFunction(()=>document.querySelector('.nexus-header-status')?.getAttribute('data-state')==='dirty');
  await homeLink.click();
  await page.locator('.neon-hero[data-studio="verbaflow"]').waitFor({state:'visible'});
  await page.locator('.neon-library').waitFor({state:'hidden'});
  await page.waitForFunction(()=>document.querySelector('.nexus-header-status')?.getAttribute('data-state')==='saved');
  const afterHome=await readProject();
  if(afterHome.revision!==afterReturn.revision+1||afterHome.script!==editedScript||JSON.stringify(afterHome.assets)!==JSON.stringify(afterReturn.assets))throw Error('Home link failed to save pending project edits or preserve assets');
  await writeFile('screenshots/header-home-active-checks.json',JSON.stringify({passed:true,previousRevision:afterReturn.revision,savedRevision:afterHome.revision,editedScriptSaved:true,assetsPreserved:true},null,2));
  await page.locator('.nexus-header-context strong').filter({hasText:fixture.project.name}).waitFor();
  await page.screenshot({path:'screenshots/header-home-active-project.png',fullPage:true});




}catch(e){console.error('Browser acceptance failed:',e);results.push({status:'failed',error:String(e)});}
finally{await writeFile('screenshots/migration-checks.json',JSON.stringify(migrationChecks,null,2));await writeFile('screenshots/production-checks.json',JSON.stringify(productionChecks,null,2));await writeFile('screenshots/selection-checks.json',JSON.stringify(selectionChecks,null,2));await writeFile('screenshots/dashboard-banners.json',JSON.stringify(dashboardBanners,null,2));await writeFile('screenshots/persistence.json',JSON.stringify(persistence,null,2));await writeFile('screenshots/scroll-checks.json',JSON.stringify(scrollChecks,null,2));await writeFile('screenshots/compact.json',JSON.stringify(compact,null,2));await writeFile('screenshots/responsive.json',JSON.stringify(responsive,null,2));await browser.close();await writeFile('screenshots/report.json',JSON.stringify(results,null,2));}
if(migrationChecks.length!==1||migrationChecks.some(r=>!r.passed||!r.reverseTransferPassed||!r.mediaReturnPassed)||productionChecks.length!==7||productionChecks.some(r=>!r.passed)||selectionChecks.length!==20||selectionChecks.some(r=>!r.passed)||dashboardBanners.length!==7||persistence.length!==1||persistence.some(r=>!r.passed)||results.length!==13||results.some(r=>r.status==='failed')||scrollChecks.length!==6||scrollChecks.some(r=>!r.passed)||responsive.length!==39||responsive.some(r=>r.overflow>0))process.exitCode=1;
