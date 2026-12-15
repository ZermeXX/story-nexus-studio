import { chromium } from 'playwright';
import { build } from 'esbuild';
import { mkdir,writeFile,readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const origin='http://127.0.0.1:4173',fixture=origin+'/anchor-load-fixture',out=process.env.LOAD_OUT||'screenshots';
const hash=x=>createHash('sha256').update(x).digest('hex');
const stats=a=>{const s=[...a].sort((a,b)=>a-b);return {n:s.length,p50:s[Math.ceil(s.length*.5)-1],p95:s[Math.ceil(s.length*.95)-1],max:s.at(-1),raw:a}};
const bundle=await build({stdin:{contents:"export {ProjectStorage,openProjectDatabase} from './src/utils/projectStorage';export {createProject} from './src/design-system/projectRegistry';",resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'iife',globalName:'LoadFixture',platform:'browser'});
const widthFilter=Number(process.env.LOAD_WIDTH),wordFilter=Number(process.env.LOAD_WORDS);
assert([1600,390].includes(widthFilter)&&[800,4000,8000].includes(wordFilter),'Explicit isolated scenario required');
const report={passed:false,checks:[],external:[],pageErrors:[],browser:null,method:'Trusted Playwright clicks; browser capture-phase timestamp to expected DOM plus two animation frames; no CPU throttling; heap after explicit CDP GC; viewport emulation only.'};
await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true});report.browser=browser.version();
try{
for(const [width,height] of [[1600,1000],[390,844]])for(const [words,marks,edits] of [[800,30,20],[4000,150,100],[8000,300,200]]){
 if(width!==widthFilter||words!==wordFilter)continue;
 const c={width,height,words,marks,edits,passed:false};report.checks.push(c);
 const ctx=await browser.newContext({viewport:{width,height},serviceWorkers:'block'});
 let page;
 try{
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.href===fixture)return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Load fixture</title>'});if(u.origin===origin||['data:','blob:'].includes(u.protocol))return r.continue();report.external.push(u.href);return r.abort()});
 page=await ctx.newPage();page.on('pageerror',e=>report.pageErrors.push(String(e)));page.on('websocket',w=>report.external.push(w.url()));
 const helper=await ctx.newPage();helper.on('pageerror',e=>report.pageErrors.push(String(e)));helper.on('websocket',w=>report.external.push(w.url()));
 const source=Array.from({length:words},(_,i)=>i%2?'Rome':'Рим').join(' ');
 await helper.goto(fixture);await helper.addScriptTag({content:bundle.outputFiles[0].text});
 await helper.evaluate(async script=>{const A=window.LoadFixture,s=new A.ProjectStorage(await A.openProjectDatabase());try{const p=A.createProject('histoviva','Anchor load fixture');await s.createProject(p,{schemaVersion:2,script,seoScript:'',thumbnailTitle:'',thumbnailBadge:'',chapters:'',production:{fps:24,codec:'libx264',resolution:'1080p',loopHours:0,scenes:[],narrative_scenes:[]}});await s.setActiveProject('histoviva',p.projectId)}finally{s.close()}},source);
 const backup=()=>helper.evaluate(async()=>{const A=window.LoadFixture,s=new A.ProjectStorage(await A.openProjectDatabase());try{const p=await s.getActiveProject('histoviva');return await s.exportProject('histoviva',p.projectId,p.revision)}finally{s.close()}});
 const bytes=Buffer.alloc(44+64000);bytes.write('RIFF',0);bytes.writeUInt32LE(bytes.length-8,4);bytes.write('WAVEfmt ',8);bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);bytes.writeUInt32LE(16000,24);bytes.writeUInt32LE(32000,28);bytes.writeUInt16LE(2,32);bytes.writeUInt16LE(16,34);bytes.write('data',36);bytes.writeUInt32LE(64000,40);
 for(let i=0;i<32000;i++)bytes.writeInt16LE(Math.round(Math.sin(i*Math.PI/40)*1000),44+i*2);
 await page.goto(origin+'/story-nexus-studio/');await page.locator('#crown-splash').waitFor({state:'detached'});
 const panel=page.locator('[data-histoviva-master-panel]'),status=panel.locator('[data-master-status]'),wav=panel.getByLabel('Master WAV'),file={name:'synthetic.wav',mimeType:'audio/wav',buffer:bytes};
 await panel.locator('summary').click();assert.equal(await panel.getByLabel('Master source').inputValue(),source);
 await wav.setInputFiles(file);await panel.getByRole('button',{name:'Сохранить привязку'}).click();await panel.getByText('Ревизия: 2.',{exact:false}).waitFor({state:'attached'});await panel.locator('summary').click();await wav.setInputFiles(file);await panel.getByRole('button',{name:'Проверить привязку'}).click();await status.filter({hasText:'current'}).waitFor();
 const draft=panel.locator('[data-anchor-draft]'),select=draft.getByLabel('Draft word',{exact:true}),correction=draft.getByLabel('Draft correction'),edit=draft.getByRole('button',{name:'Исправить начало'}),undo=draft.getByRole('button',{name:'Отменить якорь'}),redo=draft.getByRole('button',{name:'Повторить якорь'}),rows=draft.locator('[data-draft-mark]');
 await draft.waitFor();
 const paged=words>100,pageSelect=draft.getByLabel('Draft word page',{exact:true});
 const expectedIds=Array.from(source.matchAll(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu),m=>'word:'+m.index+':'+(m.index+m[0].length));
 assert.equal(expectedIds.length,words);
 const options=()=>select.locator('option').evaluateAll(a=>a.map(x=>x.value));
 if(paged){
  assert.equal(await pageSelect.locator('option').count(),Math.ceil(words/100));const all=[];
  for(let p=0;p<Math.ceil(words/100);p++){await pageSelect.selectOption(String(p));const actual=await options();assert(actual.length<=100);assert.deepEqual(actual,expectedIds.slice(p*100,(p+1)*100));all.push(...actual)}
  assert.deepEqual(all,expectedIds);
  await pageSelect.selectOption('0');await pageSelect.focus();await pageSelect.press('ArrowDown');assert.equal(await pageSelect.inputValue(),'1');assert.deepEqual(await options(),expectedIds.slice(100,200));await pageSelect.press('ArrowUp');assert.equal(await pageSelect.inputValue(),'0');
  await select.focus();await select.press('ArrowDown');assert.equal(await select.inputValue(),expectedIds[1]);await select.selectOption(expectedIds[0]);
 }else assert.deepEqual(await options(),expectedIds);
 c.wordCoverage={total:words,allIdsVerified:true,maxOptions:paged?100:words,keyboardArrowVerified:paged,pageKeyboardVerified:paged};

 const before=await backup();assert.equal(before.content.payload.histoviva_master.audio_text_verified,false);assert.equal(before.content.payload.histoviva_master.alignment_status,'unresolved');assert.equal(before.content.assets.length,0);c.backupBefore=hash(JSON.stringify(before));
 await page.bringToFront();
 const cdp=await ctx.newCDPSession(page);const heap=async()=>{await cdp.send('HeapProfiler.collectGarbage');return (await cdp.send('Runtime.getHeapUsage')).usedSize};c.heapBefore=await heap();
 const times={populate:[],edit:[],undo:[],redo:[]};
 if(process.env.LOAD_AB){
  await page.evaluate(()=>{performance.clearMarks('anchor-ab-render');performance.clearMeasures('anchor-ab-options');performance.clearMeasures('anchor-ab-guard');const select=document.querySelector('[data-anchor-draft] select[aria-label="Draft word"]');if(!select)throw Error('Missing select');window.__anchorABMutations={childList:0,added:0,removed:0,attributes:0,characterData:0,disabled:0};window.__anchorABObserver=new MutationObserver(records=>{for(const m of records){window.__anchorABMutations[m.type]++;if(m.type==='attributes'&&m.attributeName==='disabled'&&m.target===select)window.__anchorABMutations.disabled++;window.__anchorABMutations.added+=m.addedNodes.length;window.__anchorABMutations.removed+=m.removedNodes.length}});window.__anchorABObserver.observe(select,{subtree:true,childList:true,attributes:true,characterData:true})});
 }
 // Diagnostic samples use browser-native observation; no production hooks or storage overrides.
 const diagnostic=[];
 const profile=async()=>{await cdp.send('Performance.enable');const v=await cdp.send('Performance.getMetrics');return Object.fromEntries(v.metrics.filter(m=>['ScriptDuration','LayoutDuration','RecalcStyleDuration','TaskDuration','Nodes','JSHeapUsedSize'].includes(m.name)).map(m=>[m.name,m.value]))};
 const profileStart=await profile();
 await page.evaluate(()=>{window.__loadLongTasks=[];if(PerformanceObserver.supportedEntryTypes.includes('longtask')){window.__loadObserver=new PerformanceObserver(l=>{for(const e of l.getEntries())window.__loadLongTasks.push({start:e.startTime,duration:e.duration})});window.__loadObserver.observe({type:'longtask',buffered:false})}});

 const click=async(button,expected,n)=>{await button.evaluate(el=>el.addEventListener('click',()=>{window.__loadStart=performance.now()},{capture:true,once:true}));await button.click();await page.waitForFunction(({expected,n})=>{const d=document.querySelector('[data-anchor-draft]');if(!d)return false;const a=[...d.querySelectorAll('[data-draft-mark]')];return a.length===n&&(n===0||a.some(x=>x.textContent.endsWith(expected)))&&!d.querySelector('[role=alert]')},{expected,n});return page.evaluate(async()=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return performance.now()-window.__loadStart})};
 if(process.env.LOAD_AB){
  const probeStart=await profile();
  c.disabledProbe=await select.evaluate(el=>{const values=[];for(let i=0;i<8;i++){const old=el.disabled,t=performance.now();try{el.disabled=!old;getComputedStyle(el).color;void el.offsetWidth;}finally{el.disabled=old;getComputedStyle(el).color;void el.offsetWidth;}values.push(performance.now()-t)}return values});
  c.disabledProbe={raw:c.disabledProbe,stats:stats(c.disabledProbe),before:probeStart,after:await profile(),note:'Diagnostic DOM toggle with forced style/layout, no user operation or guard bypass; original disabled state restored synchronously.'};
  await page.evaluate(()=>{for(const k of Object.keys(window.__anchorABMutations))window.__anchorABMutations[k]=0});
 }
 const ids=expectedIds;
 for(let i=0;i<marks;i++){if(paged&&i%100===0)await pageSelect.selectOption(String(Math.floor(i/100)));await select.selectOption(ids[i]);await correction.fill(String(i*100));times.populate.push(await click(edit,ids[i]+' · start · '+i*100,i+1))}
 const last=ids[marks-1],base=(marks-1)*100;
 for(let i=1;i<=edits;i++){const v=base+(i%2?1:2);await correction.fill(String(v));times.edit.push(await click(edit,last+' · start · '+v,marks))}
 const final=await rows.allTextContents();c.heapLoaded=await heap();
 // One read-only IndexedDB snapshot timing probe in helper realm; not the guard itself.
 c.snapshotProbe=await helper.evaluate(async()=>{const A=window.LoadFixture,s=new A.ProjectStorage(await A.openProjectDatabase());try{const p=await s.getActiveProject('histoviva'),samples=[];for(let i=0;i<10;i++){const t=performance.now();await s.getSnapshot('histoviva',p.projectId);samples.push(performance.now()-t)}return samples}finally{s.close()}});
 await page.bringToFront();

 const history=Math.min(100,marks+edits);const expectedState=k=>k>0?{sample:base+(k%2?1:2),n:marks,id:last}:k===0?{sample:base,n:marks,id:last}:{sample:(marks+k-1)*100,n:marks+k,id:ids[marks+k-1]};
 for(let j=1;j<=history;j++){const e=expectedState(edits-j);times.undo.push(await click(undo,e.id+' · start · '+e.sample,e.n))}
 assert(await undo.isDisabled(),'Undo cap');for(let j=history-1;j>=0;j--){const e=expectedState(edits-j);times.redo.push(await click(redo,e.id+' · start · '+e.sample,e.n))}
 assert(await redo.isDisabled(),'Redo exhausted');assert.deepEqual(await rows.allTextContents(),final);c.history=history;c.heapAfterRedo=await heap();
 c.profile={before:profileStart,after:await profile(),longTasks:await page.evaluate(()=>window.__loadLongTasks),snapshotProbe:stats(c.snapshotProbe),limitations:'CDP aggregates include test automation; snapshot probe is independent, not guard timing; React render cost not independently isolated.'};
 if(process.env.LOAD_AB){
  c.ab=await page.evaluate(()=>({renderInvocations:performance.getEntriesByName('anchor-ab-render','mark').length,optionConstruction:performance.getEntriesByName('anchor-ab-options','measure').map(e=>e.duration),guard:performance.getEntriesByName('anchor-ab-guard','measure').map(e=>e.duration),mutations:window.__anchorABMutations,options:document.querySelector('[data-anchor-draft] select[aria-label="Draft word"]').options.length}));
  c.ab.variant=process.env.LOAD_AB;assert.equal(c.ab.guard.length,marks+edits+2*history,'Full guard timing coverage');assert(c.ab.renderInvocations>0);assert.equal(c.ab.options,paged?Math.min(100,words-Math.floor((marks-1)/100)*100):words);assert(c.ab.optionConstruction.length>0);
  c.ab.guardStats=stats(c.ab.guard);c.ab.optionsStats=c.ab.optionConstruction.length?stats(c.ab.optionConstruction):null;
 }
 c.timings=Object.fromEntries(Object.entries(times).map(([k,v])=>[k,stats(v)]));
 c.layout=await page.evaluate(()=>({viewport:innerWidth,scroll:document.documentElement.scrollWidth}));assert(c.layout.scroll<=width+1);
 await page.screenshot({path:out+'/anchor-load-'+width+'-'+words+'.png'});c.backupAfter=hash(JSON.stringify(await backup()));assert.equal(c.backupAfter,c.backupBefore);
 await page.reload();await page.locator('#crown-splash').waitFor({state:'detached'});assert.equal(await draft.count(),0);c.heapAfterReload=await heap();assert.equal(hash(JSON.stringify(await backup())),c.backupBefore);c.passed=true;
 }catch(e){c.error=String(e.stack||e);if(page)await page.screenshot({path:out+'/anchor-load-failure-'+width+'-'+words+'.png'}).catch(()=>{})}finally{await ctx.close();console.log(JSON.stringify(c));await writeFile(out+'/histoviva-anchor-load.json',JSON.stringify(report,null,2))}
}
}finally{await browser.close();report.passed=report.checks.length===1&&report.checks.every(c=>c.passed)&&!report.external.length&&!report.pageErrors.length;await writeFile(out+'/histoviva-anchor-load.json',JSON.stringify(report,null,2));}
if(!report.passed)process.exitCode=1;
