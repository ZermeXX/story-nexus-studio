import {build} from 'esbuild';
import {writeFile} from 'node:fs/promises';
export async function runHistovivaMasterUI(browser){
 const report={passed:false,checks:[],external:[],pageErrors:[],blockers:[]};
 const origin='http://127.0.0.1:4173',fixture=origin+'/master-ui-fixture';
 const bundle=await build({stdin:{contents:`export {ProjectStorage,openProjectDatabase} from './src/utils/projectStorage';export {createProject} from './src/design-system/projectRegistry';`,resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'iife',globalName:'MasterUIFixture',platform:'browser'});
 const bytes=Buffer.alloc(48);bytes.write('RIFF',0);bytes.writeUInt32LE(40,4);bytes.write('WAVEfmt ',8);bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);bytes.writeUInt32LE(16000,24);bytes.writeUInt32LE(32000,28);bytes.writeUInt16LE(2,32);bytes.writeUInt16LE(16,34);bytes.write('data',36);bytes.writeUInt32LE(4,40);
 for(const [width,height] of [[1600,1000],[390,844]]){
  const check={width,height,passed:false};
  const ctx=await browser.newContext({viewport:{width,height},serviceWorkers:'block'});
  try{
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.href===fixture)return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Master UI fixture</title>'});if(u.origin===origin||['data:','blob:'].includes(u.protocol))return r.continue();report.external.push(u.href);return r.abort()});
   const page=await ctx.newPage();page.on('pageerror',e=>report.pageErrors.push(String(e)));page.on('websocket',w=>report.external.push(w.url()));
   await page.goto(fixture);await page.addScriptTag({content:bundle.outputFiles[0].text});
   await page.evaluate(async()=>{const A=window.MasterUIFixture,s=new A.ProjectStorage(await A.openProjectDatabase());try{const p=A.createProject('histoviva','Master UI fixture');await s.createProject(p,{schemaVersion:2,script:'Rome 44',seoScript:'',thumbnailTitle:'',thumbnailBadge:'',chapters:'',production:{fps:24,codec:'libx264',resolution:'1080p',loopHours:0,scenes:[],narrative_scenes:[]}});await s.setActiveProject('histoviva',p.projectId)}finally{s.close()}});
   await page.goto(origin+'/story-nexus-studio/');await page.locator('#crown-splash').waitFor({state:'detached'});
   const panel=page.locator('[data-histoviva-master-panel]'),status=panel.locator('[data-master-status]'),wav=panel.getByLabel('Master WAV'),save=panel.getByRole('button',{name:'Сохранить привязку'}),verify=panel.getByRole('button',{name:'Проверить привязку'});
   await panel.locator('summary').click();if(await panel.getByLabel('Master source').getAttribute('readonly')===null)throw Error('Source editable');
   if(await panel.getByLabel('Master source').inputValue()!=='Rome 44'||!await save.isDisabled())throw Error('Invalid initial controls');
   await panel.getByLabel('Master spoken').fill('Rome forty-four');
   await panel.getByLabel('Master map').fill(JSON.stringify([{source_start:0,source_end:5,spoken_start:0,spoken_end:5,kind:'copy'},{source_start:5,source_end:7,spoken_start:5,spoken_end:15,kind:'replace',reason:'number pronunciation'}]));
   await wav.setInputFiles({name:'fixture.wav',mimeType:'audio/wav',buffer:bytes});await save.click();
   await panel.getByText('Ревизия: 2.',{exact:false}).waitFor({state:'attached'});
   await panel.locator('summary').click();
   await wav.setInputFiles({name:'fixture.wav',mimeType:'audio/wav',buffer:bytes});await verify.click();
   await panel.getByRole('status').filter({hasText:'Проверка выполнена для выбранной ревизии'}).waitFor();
   await status.filter({hasText:'current'}).waitFor();
   const preview=panel.locator('[data-manual-anchors-preview]');
   await preview.getByText('Форма волны готова',{exact:true}).waitFor();
   await preview.getByLabel('Sample cursor').fill('1');await preview.locator('[data-pcm-position]').filter({hasText:'1 / 1'}).waitFor();
   await preview.getByRole('button',{name:'−1 sample'}).click();await preview.locator('[data-pcm-position]').filter({hasText:'0 / 1'}).waitFor();
   await preview.getByLabel('Wave zoom').selectOption('4');await preview.getByText('Форма волны готова',{exact:true}).waitFor();
   const blobUrl=await preview.locator('audio').getAttribute('src');if(!blobUrl?.startsWith('blob:'))throw Error('Missing local audio URL');
   await page.screenshot({path:'screenshots/histoviva-master-ui-'+width+'.png',fullPage:true});
   await preview.screenshot({path:'screenshots/histoviva-manual-anchors-'+width+'.png'});
   const layout=await page.evaluate(()=>({viewport:innerWidth,width:document.documentElement.scrollWidth}));if(layout.width>layout.viewport+1)throw Error('Horizontal overflow');
   const changed=Buffer.from(bytes);changed[44]=1;await wav.setInputFiles({name:'changed.wav',mimeType:'audio/wav',buffer:changed});await verify.click();await panel.getByRole('status').filter({hasText:'Проверка выполнена для выбранной ревизии'}).waitFor();await status.filter({hasText:'stale'}).waitFor();
   await preview.waitFor({state:'detached'});if(await page.evaluate(async u=>{try{await fetch(u);return true}catch{return false}},blobUrl))throw Error('Blob URL not revoked');
   await page.reload();await panel.locator('summary').click();await verify.click();await panel.getByRole('status').filter({hasText:'Проверка выполнена для выбранной ревизии'}).waitFor();await status.filter({hasText:'unavailable'}).waitFor();
   if(await page.locator('.neon-dashboard-nav button:enabled,.nexus-workspace-content,.nexus-production-workbench').count())throw Error('Legacy module enabled');
   const map=panel.getByLabel('Master map'),validMap=await map.inputValue();
   const fixturePage=await ctx.newPage();
   await fixturePage.goto(fixture);await fixturePage.addScriptTag({content:bundle.outputFiles[0].text});
   const readBackup=()=>fixturePage.evaluate(async()=>{const A=window.MasterUIFixture,s=new A.ProjectStorage(await A.openProjectDatabase());try{const p=await s.getActiveProject('histoviva');return await s.exportProject('histoviva',p.projectId,p.revision)}finally{s.close()}});
   const before=await readBackup();
   if(before.content.payload.script!=='Rome 44'||before.content.assets.length!==0||before.content.payload.histoviva_master.audio_text_verified!==false||before.content.payload.histoviva_master.alignment_status!=='unresolved')throw Error('Canonical source or asset persistence mismatch');
   await wav.setInputFiles({name:'fixture.wav',mimeType:'audio/wav',buffer:bytes});
   await map.fill('{invalid');await save.click();
   await panel.getByRole('status').filter({hasText:'Некорректная карта'}).waitFor();
   if(JSON.stringify(await readBackup())!==JSON.stringify(before))throw Error('Invalid JSON changed project');
   await map.fill(validMap);await wav.setInputFiles({name:'broken.wav',mimeType:'audio/wav',buffer:Buffer.alloc(48)});await save.click();
   await panel.getByRole('status').filter({hasText:'Сохранение не выполнено: проверьте PCM WAV'}).waitFor();
   if(JSON.stringify(await readBackup())!==JSON.stringify(before))throw Error('Invalid WAV changed project');
   await verify.click();await panel.getByRole('status').filter({hasText:'Некорректный PCM WAV'}).waitFor();
   await wav.setInputFiles({name:'fixture.wav',mimeType:'audio/wav',buffer:bytes});
   await fixturePage.evaluate(async()=>{const A=window.MasterUIFixture,s=new A.ProjectStorage(await A.openProjectDatabase());try{const p=await s.getActiveProject('histoviva');await s.saveProject(p,p.revision)}finally{s.close()}});
   const newer=await readBackup();await save.click();await panel.getByRole('status').filter({hasText:'Конфликт ревизий'}).waitFor();await status.filter({hasText:'stale'}).waitFor();
   if(JSON.stringify(await readBackup())!==JSON.stringify(newer))throw Error('Conflict changed project');
   // Repeat conflict on a fresh project with no prior binding (the original regression).
   await fixturePage.evaluate(async()=>{const A=window.MasterUIFixture,s=new A.ProjectStorage(await A.openProjectDatabase());try{const p=A.createProject('histoviva','Unbound conflict');await s.createProject(p,{schemaVersion:2,script:'Rome 44',seoScript:'',thumbnailTitle:'',thumbnailBadge:'',chapters:'',production:{fps:24,codec:'libx264',resolution:'1080p',loopHours:0,scenes:[],narrative_scenes:[]}});await s.setActiveProject('histoviva',p.projectId)}finally{s.close()}});
   await page.reload();await panel.locator('summary').click();await wav.setInputFiles({name:'fixture.wav',mimeType:'audio/wav',buffer:bytes});
   await fixturePage.evaluate(async()=>{const A=window.MasterUIFixture,s=new A.ProjectStorage(await A.openProjectDatabase());try{const p=await s.getActiveProject('histoviva');await s.saveProject(p,p.revision)}finally{s.close()}});
   const unbound=await readBackup();await save.click();await panel.getByRole('status').filter({hasText:'Конфликт ревизий'}).waitFor();await status.filter({hasText:'stale'}).waitFor();
   if(JSON.stringify(await readBackup())!==JSON.stringify(unbound)||unbound.content.assets.length!==0||unbound.content.payload.histoviva_master)throw Error('Unbound conflict changed project');
   // Preserve all original tiny/invalid/stale fixtures, then add a separate non-silent visual gate.
   await fixturePage.evaluate(async()=>{const A=window.MasterUIFixture,s=new A.ProjectStorage(await A.openProjectDatabase());try{const p=A.createProject('histoviva','Non-silent PCM visual fixture');await s.createProject(p,{schemaVersion:2,script:'Rome 44',seoScript:'',thumbnailTitle:'',thumbnailBadge:'',chapters:'',production:{fps:24,codec:'libx264',resolution:'1080p',loopHours:0,scenes:[],narrative_scenes:[]}});await s.setActiveProject('histoviva',p.projectId)}finally{s.close()}});
   const tone=Buffer.alloc(44+64000);bytes.copy(tone,0,0,44);tone.writeUInt32LE(tone.length-8,4);tone.writeUInt32LE(64000,40);
   for(let i=0;i<32000;i++)tone.writeInt16LE(Math.round(Math.sin(i*Math.PI/40)*Math.sin(i*Math.PI/32000)*24000),44+i*2);
   await page.reload();await panel.locator('summary').click();await wav.setInputFiles({name:'non-silent.wav',mimeType:'audio/wav',buffer:tone});await save.click();await panel.getByText('Ревизия: 2.',{exact:false}).waitFor({state:'attached'});await panel.locator('summary').click();await wav.setInputFiles({name:'non-silent.wav',mimeType:'audio/wav',buffer:tone});await verify.click();await status.filter({hasText:'current'}).waitFor();
   await preview.getByText('Форма волны готова',{exact:true}).waitFor();
   const canvas=preview.getByLabel('Форма волны PCM');await canvas.evaluate(c=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let colored=0;for(let i=0;i<d.length;i+=4)if(d[i+1]>100&&d[i+2]>80)colored++;if(colored<100)throw Error('Non-silent canvas has no visible waveform')});
   await preview.getByLabel('Sample cursor').fill('16000');await preview.locator('[data-pcm-position]').filter({hasText:'16000 / 31999'}).waitFor();
   await preview.screenshot({path:'screenshots/histoviva-manual-anchors-tone-'+width+'.png'});
   await preview.getByLabel('Wave zoom').selectOption('4');await preview.getByText('Форма волны готова',{exact:true}).waitFor();
   await preview.getByRole('button',{name:'Перейти к позиции'}).click();await preview.locator('audio').evaluate(async a=>{a.muted=true;await a.play();await new Promise(r=>setTimeout(r,200));a.pause();if(!(a.currentTime>1&&a.duration===2))throw Error('Integrated audio playback did not advance')});
   check.nonSilentPlayback=true;
   const draft=preview.locator('[data-anchor-draft]');await draft.locator('[data-draft-count]').filter({hasText:'0'}).waitFor();
   const initialDraftBackup=await readBackup();
   await preview.getByLabel('Sample cursor').fill('100');await draft.getByRole('button',{name:'Начало из курсора'}).click();
   await preview.getByLabel('Sample cursor').fill('200');await draft.getByRole('button',{name:'Конец из курсора'}).click();
   await draft.locator('[data-draft-count]').filter({hasText:'2'}).waitFor();
   await draft.getByLabel('Draft correction').fill('110');await draft.getByRole('button',{name:'Исправить начало'}).click();
   await draft.locator('[data-draft-mark]').filter({hasText:'start · 110'}).waitFor();
   await draft.getByRole('button',{name:'Отменить якорь'}).click();await draft.locator('[data-draft-mark]').filter({hasText:'start · 100'}).waitFor();
   await draft.getByRole('button',{name:'Повторить якорь'}).click();await draft.locator('[data-draft-mark]').filter({hasText:'start · 110'}).waitFor();
   await draft.getByLabel('Draft correction').fill('210');await draft.getByRole('button',{name:'Исправить начало'}).click();await draft.getByRole('alert').waitFor();
   await draft.locator('[data-draft-mark]').filter({hasText:'start · 110'}).waitFor();
   await draft.getByLabel('Draft correction').fill('120');await draft.getByRole('button',{name:'Исправить начало'}).click();
   await draft.screenshot({path:'screenshots/histoviva-anchor-draft-'+width+'.png'});
   if(JSON.stringify(await readBackup())!==JSON.stringify(initialDraftBackup))throw Error('Draft persisted');
   await panel.getByLabel('Master spoken').fill('Changed');await draft.waitFor({state:'detached'});
   await page.reload();await panel.locator('summary').click();await wav.setInputFiles({name:'non-silent.wav',mimeType:'audio/wav',buffer:tone});await verify.click();await status.filter({hasText:'current'}).waitFor();await draft.locator('[data-draft-count]').filter({hasText:'0'}).waitFor();
   await preview.getByLabel('Sample cursor').fill('100');await draft.getByRole('button',{name:'Начало из курсора'}).click();await draft.locator('[data-draft-count]').filter({hasText:'1'}).waitFor();
   await wav.setInputFiles({name:'changed.wav',mimeType:'audio/wav',buffer:changed});await draft.waitFor({state:'detached'});
   check.anchorDraft=true;
   // Additional active-draft invalidation checks; retain all CI42 scenarios.
   await wav.setInputFiles({name:'non-silent.wav',mimeType:'audio/wav',buffer:tone});await verify.click();await status.filter({hasText:'current'}).waitFor();
   await draft.locator('[data-draft-count]').filter({hasText:'0'}).waitFor();
   await draft.getByRole('button',{name:'Начало из курсора'}).click();await draft.locator('[data-draft-count]').filter({hasText:'1'}).waitFor();
   const activeMap=await panel.getByLabel('Master map').inputValue();
   // Separate semantic-map mutation while a draft exists (different range kind).
   const semanticMap=JSON.stringify([{source_start:0,source_end:7,spoken_start:0,spoken_end:7,kind:'replace',reason:'synthetic alternate normalization'}]);
   await panel.getByLabel('Master map').fill(semanticMap);await draft.waitFor({state:'detached'});
   await panel.getByLabel('Master map').fill(activeMap);await verify.click();await status.filter({hasText:'current'}).waitFor();
   await draft.locator('[data-draft-count]').filter({hasText:'0'}).waitFor();
   await draft.getByRole('button',{name:'Начало из курсора'}).click();await draft.locator('[data-draft-count]').filter({hasText:'1'}).waitFor();
   check.semanticMapEditReset=true;
   await panel.getByLabel('Master map').fill(activeMap+' ');await draft.waitFor({state:'detached'});
   await panel.getByLabel('Master map').fill(activeMap);await verify.click();await status.filter({hasText:'current'}).waitFor();
   await draft.locator('[data-draft-count]').filter({hasText:'0'}).waitFor();
   await draft.getByRole('button',{name:'Начало из курсора'}).click();await draft.locator('[data-draft-count]').filter({hasText:'1'}).waitFor();
   await fixturePage.evaluate(async()=>{const A=window.MasterUIFixture,s=new A.ProjectStorage(await A.openProjectDatabase());try{const p=await s.getActiveProject('histoviva');await s.saveProject(p,p.revision)}finally{s.close()}});
   // Observe the original implementation without pressing Verify. This diagnostic records
   // the actual outcome rather than assuming a defect or weakening the explicit refusal gate.
   const observation={focusReturned:false,attachedAfterFocus:false,editAccepted:false,undoAccepted:false,redoAccepted:false};
   await page.bringToFront();await page.evaluate(()=>window.dispatchEvent(new Event('focus')));observation.focusReturned=true;
   await page.waitForTimeout(500);observation.attachedAfterFocus=await draft.count()>0;
   if(observation.attachedAfterFocus){
    const correction=draft.getByLabel('Draft correction'),edit=draft.getByRole('button',{name:'Исправить начало'}),undo=draft.getByRole('button',{name:'Отменить якорь'}),redo=draft.getByRole('button',{name:'Повторить якорь'});
    await correction.fill('123');if(await edit.isEnabled()){await edit.click();observation.editAccepted=await draft.locator('[data-draft-mark]').filter({hasText:'start · 123'}).count()>0;}
    if(await undo.isEnabled()){await undo.click();observation.undoAccepted=await draft.locator('[data-draft-mark]').filter({hasText:'start · 0'}).count()>0;}
    if(await redo.isEnabled()){await redo.click();observation.redoAccepted=await draft.locator('[data-draft-mark]').filter({hasText:'start · 123'}).count()>0;}
   }
   check.passiveCrossTabObservation=observation;
   if(observation.attachedAfterFocus||observation.editAccepted||observation.undoAccepted||observation.redoAccepted)throw Error('Passive stale draft protection failed');
   await status.filter({hasText:'stale'}).waitFor();
   await panel.screenshot({path:'screenshots/histoviva-cross-tab-before-verify-'+width+'.png'});
   const revisionBackup=await readBackup();await verify.click();await status.filter({hasText:'stale'}).waitFor();await draft.waitFor({state:'detached'});
   if(JSON.stringify(await readBackup())!==JSON.stringify(revisionBackup))throw Error('Active draft revision conflict changed project');
   check.activeDraftMapReset=true;check.activeDraftRevisionRefusal=true;


   // Fresh separate fixtures for operation-time guard, without focus or manual Verify after the conflicting write.
   for(const operation of ['edit','undo','redo','unavailable','concurrent']){
    await fixturePage.evaluate(async()=>{const A=window.MasterUIFixture,s=new A.ProjectStorage(await A.openProjectDatabase());try{const p=A.createProject('histoviva','Draft guard fixture');await s.createProject(p,{schemaVersion:2,script:'Rome 44',seoScript:'',thumbnailTitle:'',thumbnailBadge:'',chapters:'',production:{fps:24,codec:'libx264',resolution:'1080p',loopHours:0,scenes:[],narrative_scenes:[]}});await s.setActiveProject('histoviva',p.projectId)}finally{s.close()}});
    await page.reload();await panel.locator('summary').click();await wav.setInputFiles({name:'tone.wav',mimeType:'audio/wav',buffer:tone});await save.click();await panel.getByText('Ревизия: 2.',{exact:false}).waitFor({state:'attached'});await panel.locator('summary').click();await wav.setInputFiles({name:'tone.wav',mimeType:'audio/wav',buffer:tone});await verify.click();await status.filter({hasText:'current'}).waitFor();await preview.getByText('Форма волны готова',{exact:true}).waitFor();
    await draft.getByRole('button',{name:'Начало из курсора'}).click();await draft.locator('[data-draft-count]').filter({hasText:'1'}).waitFor();
    await draft.getByLabel('Draft correction').fill('123');await draft.getByRole('button',{name:'Исправить начало'}).click();await draft.locator('[data-draft-mark]').filter({hasText:'start · 123'}).waitFor();
    if(operation==='redo'){await draft.getByRole('button',{name:'Отменить якорь'}).click();await draft.locator('[data-draft-mark]').filter({hasText:'start · 0'}).waitFor()}
    const selector=operation==='undo'?'Отменить якорь':operation==='redo'?'Повторить якорь':'Исправить начало';
    await draft.getByLabel('Draft correction').fill('124');
    if(operation==='unavailable'){
     // Fault injection on the real IndexedDB transaction boundary in this test page only.
     await page.evaluate(()=>{window.originalDraftTransaction=IDBDatabase.prototype.transaction;IDBDatabase.prototype.transaction=function(){throw new DOMException('Injected storage failure','InvalidStateError')}});
    }else if(operation!=='concurrent'){
     await fixturePage.evaluate(async()=>{const A=window.MasterUIFixture,s=new A.ProjectStorage(await A.openProjectDatabase());try{const p=await s.getActiveProject('histoviva');await s.saveProject(p,p.revision)}finally{s.close()}});
    }
    const expectedBackup=await readBackup();
    if(operation==='concurrent'){
     await draft.getByRole('button',{name:selector}).evaluate(el=>{el.click();el.click()});
     await draft.locator('[data-draft-mark]').filter({hasText:'start · 124'}).waitFor();
     await draft.getByRole('button',{name:'Отменить якорь'}).click();await draft.locator('[data-draft-mark]').filter({hasText:'start · 123'}).waitFor();
     check.concurrentDraftOperations=true;
    }else{
     // DOM click avoids changing tab focus; verify the operation guard itself.
     await draft.getByRole('button',{name:selector}).evaluate(el=>el.click());
     await status.filter({hasText:'stale'}).waitFor();await draft.waitFor({state:'detached'});
     if(operation==='unavailable')await page.evaluate(()=>{IDBDatabase.prototype.transaction=window.originalDraftTransaction});
     check['draftGuard_'+operation]=true;
     await panel.screenshot({path:'screenshots/histoviva-cross-tab-'+operation+'-'+width+'.png'});
    }
    if(JSON.stringify(await readBackup())!==JSON.stringify(expectedBackup))throw Error('Draft guard changed backup: '+operation);
   }
   await fixturePage.close();
   check.passed=true;check.layout=layout;check.scenarios=['current','stale after completed WAV verification','unavailable after completed verification','invalid JSON atomic refusal','invalid WAV atomic refusal','revision conflict bound','revision conflict unbound','source unchanged','no persisted WAV'];
  }catch(e){check.error=String(e.stack||e)}finally{await ctx.close();report.checks.push(check)}
 }
 report.blockers=report.checks.filter(c=>!c.passed);report.passed=report.checks.length===2&&!report.blockers.length&&!report.external.length&&!report.pageErrors.length;
 await writeFile('screenshots/histoviva-master-ui.json',JSON.stringify(report,null,2));
 if(!report.passed)throw Error('Master UI failed: '+JSON.stringify(report.blockers));
}
