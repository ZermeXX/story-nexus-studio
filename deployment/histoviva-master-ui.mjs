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
   await status.filter({hasText:'current'}).waitFor();
   await page.screenshot({path:'screenshots/histoviva-master-ui-'+width+'.png',fullPage:true});
   const layout=await page.evaluate(()=>({viewport:innerWidth,width:document.documentElement.scrollWidth}));if(layout.width>layout.viewport+1)throw Error('Horizontal overflow');
   const changed=Buffer.from(bytes);changed[44]=1;await wav.setInputFiles({name:'changed.wav',mimeType:'audio/wav',buffer:changed});await verify.click();await status.filter({hasText:'stale'}).waitFor();
   await page.reload();await panel.locator('summary').click();await verify.click();await status.filter({hasText:'unavailable'}).waitFor();
   if(await page.locator('.neon-dashboard-nav button:enabled,.nexus-workspace-content,.nexus-production-workbench').count())throw Error('Legacy module enabled');
   check.passed=true;check.layout=layout;
  }catch(e){check.error=String(e.stack||e)}finally{await ctx.close();report.checks.push(check)}
 }
 report.blockers=report.checks.filter(c=>!c.passed);report.passed=report.checks.length===2&&!report.blockers.length&&!report.external.length&&!report.pageErrors.length;
 await writeFile('screenshots/histoviva-master-ui.json',JSON.stringify(report,null,2));
 if(!report.passed)throw Error('Master UI failed: '+JSON.stringify(report.blockers));
}
