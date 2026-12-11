import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const source=resolve('docs/tools/histoviva-inventory.html');
const out=resolve('inventory-acceptance');
const sha=b=>createHash('sha256').update(b).digest('hex');
const MiB=1048576;
await mkdir(out,{recursive:true});
const report={passed:false,completed:false,checks:[],blockers:[],external:[],pageErrors:[],sourceSha256:sha(await readFile(source)),browser:null,fixtures:[],screenshots:[],notes:['Actual Chromium file://, offline context, Playwright file inputs and download events; no physical mobile device or OS file picker test.','Quota byte boundaries tested by direct call of unchanged summarize function with synthetic rows; file count and global projection also tested through UI.']};
let browser,dir;
async function check(name,fn){try{const detail=await fn();report.checks.push({name,passed:true,detail});}catch(e){const row={name,passed:false,error:String(e.stack||e)};report.checks.push(row);report.blockers.push(row);}}
async function session(viewport,fn,mobile=false){
 const context=await browser.newContext({viewport,offline:true,acceptDownloads:true,serviceWorkers:'block',isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1});
 const page=await context.newPage();
 const observe=req=>{if(/^https?:|^wss?:|^ftp:/i.test(req.url()))report.external.push(req.url());};
 context.on('request',observe);
 await context.route('**/*',route=>{const url=route.request().url();if(/^https?:|^wss?:|^ftp:/i.test(url)){return route.abort();}return route.continue();});
 page.on('pageerror',e=>report.pageErrors.push(String(e)));
 page.on('websocket',ws=>report.external.push(ws.url()));
 try{
  await page.goto(pathToFileURL(source).href);
  assert.equal(await page.evaluate(()=>Boolean(isSecureContext&&crypto.subtle&&createImageBitmap)),true);
  assert.equal(await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content').then(s=>s.includes("connect-src 'none'")),true);
  return await fn(page);
 }finally{await context.close();}
}
async function run(page,originals,derivatives=[],projects='2',other='0'){
 await page.locator('#originals').setInputFiles(originals);
 await page.locator('#derivatives').setInputFiles(derivatives);
 await page.locator('#projects').fill(projects);await page.locator('#other').fill(other);
 await page.locator('#run').click();
 await page.locator('#save:enabled').waitFor({timeout:90000});
 return download(page);
}
async function download(page){
 const [d]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
 assert.equal(d.suggestedFilename(),'histoviva-inventory-report.json');
 const p=await d.path();assert.ok(p);
 return JSON.parse(await readFile(p,'utf8'));
}
function verifyTotals(r){
 const s=r.summary, valid=r.files.filter(f=>f.status==='ok');
 const raw=r.files.reduce((a,f)=>a+f.bytes,0),thumb=valid.reduce((a,f)=>a+f.thumbnailChargeBytes,0);
 assert.equal(s.rawBytes,raw);assert.equal(s.thumbnailChargeBytes,thumb);
 assert.equal(s.chargedBytes,raw+thumb);assert.equal(s.projectedGlobalBytes,(raw+thumb)*s.analogousProjects+s.otherChargedBytes);
 assert.equal(s.allMirroredChargeBytes,2*raw+thumb);
 assert.equal(s.processed,r.files.length);assert.equal(s.valid,valid.length);
 const hashes=r.files.map(f=>f.sha256).filter(Boolean);
 assert.equal(s.uniqueHashes,new Set(hashes).size);assert.equal(s.duplicateEntries,hashes.length-new Set(hashes).size);
}
try{
 browser=await chromium.launch({headless:true});
 report.browser=browser.version();
 dir=await mkdtemp(join(tmpdir(),'histoviva-inventory-'));
 const fixtures=await session({width:1280,height:900},async page=>page.evaluate(async()=>{
  const list=[];
  for(const [format,mime,w,h,i] of [['png','image/png',320,180,1],['jpg','image/jpeg',240,360,2],['webp','image/webp',192,108,3]]){
   const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
   const ctx=canvas.getContext('2d');ctx.fillStyle='rgb('+i*50+',80,150)';ctx.fillRect(0,0,w,h);ctx.fillStyle='#e7c36d';ctx.fillRect(3,5,Math.floor(w/3),Math.floor(h/3));
   const blob=await new Promise(ok=>canvas.toBlob(ok,mime,.85));if(!blob||blob.type!==mime)throw Error('Fixture encoding failed: '+mime);
   const bitmap=await createImageBitmap(blob);const t=document.createElement('canvas');const scale=Math.min(1,160/Math.max(bitmap.width,bitmap.height));t.width=Math.max(1,Math.round(bitmap.width*scale));t.height=Math.max(1,Math.round(bitmap.height*scale));t.getContext('2d').drawImage(bitmap,0,0,t.width,t.height);bitmap.close();
   list.push({name:'fixture-'+i+'.'+format,mime,w,h,bytes:Array.from(new Uint8Array(await blob.arrayBuffer())),thumbnailChargeBytes:2*t.toDataURL('image/png').length,thumbnailWidth:t.width,thumbnailHeight:t.height});
  }return list;
 }));
 for(const f of fixtures){f.buffer=Buffer.from(f.bytes);delete f.bytes;f.path=join(dir,f.name);await writeFile(f.path,f.buffer);report.fixtures.push({name:f.name,mime:f.mime,width:f.w,height:f.h,bytes:f.buffer.length,sha256:sha(f.buffer),thumbnailChargeBytes:f.thumbnailChargeBytes});}
 const duplicate=join(dir,'duplicate.png');await writeFile(duplicate,fixtures[0].buffer);
 const bad=join(dir,'damaged.png');await writeFile(bad,Buffer.from('not an image'));
 const truncated=join(dir,'truncated.png');await writeFile(truncated,fixtures[0].buffer.subarray(0,24));
 const oversize=Buffer.from(fixtures[0].buffer.subarray(0,24));oversize.writeUInt32BE(8193,16);const big=join(dir,'large-dimensions.png');await writeFile(big,oversize);
 await check('desktop local selection PNG JPEG WebP SHA256 duplicate canvas download',()=>session({width:1280,height:900},async page=>{
  const r=await run(page,fixtures.map(f=>f.path),[duplicate]);verifyTotals(r);assert.equal(r.schemaVersion,1);assert.equal(r.summary.fullyMeasured,true);assert.equal(r.summary.originals,3);assert.equal(r.summary.derivatives,1);assert.equal(r.summary.uniqueHashes,3);assert.equal(r.summary.duplicateEntries,1);assert.equal(r.files[3].duplicateOf,1);assert.equal(r.summary.compare.current.overall,true);assert.equal(r.summary.compare.candidate.overall,true);
  for(let i=0;i<4;i++){const f=fixtures[i%3],v=r.files[i];assert.equal(v.status,'ok');assert.equal(v.sha256,sha(f.buffer));assert.equal(v.bytes,f.buffer.length);assert.equal(v.mime,f.mime);assert.equal(v.width,f.w);assert.equal(v.height,f.h);assert.equal(v.decodedWidth,f.w);assert.equal(v.decodedHeight,f.h);assert.equal(v.thumbnailChargeBytes,f.thumbnailChargeBytes);assert.equal(v.thumbnailWidth,f.thumbnailWidth);assert.equal(v.thumbnailHeight,f.thumbnailHeight);assert.equal(v.mimeMismatch,false);}
  for(const f of fixtures)assert.equal(sha(await readFile(f.path)),sha(f.buffer));
  assert.equal(sha(await readFile(duplicate)),sha(fixtures[0].buffer));
  const numericColumns=await page.locator('#rows tr:first-child td:nth-child(3), #rows tr:first-child td:nth-child(4)').evaluateAll(cells=>cells.map(c=>getComputedStyle(c).whiteSpace));assert.deepEqual(numericColumns,['nowrap','nowrap']);
  await writeFile(join(out,'desktop-inventory.json'),JSON.stringify(r,null,2));await page.screenshot({path:join(out,'desktop.png'),fullPage:true});report.screenshots.push('desktop.png');
  return {summary:r.summary,sourceUnchanged:true,numericColumns};
 }));
 await check('mobile viewport actual file processing and JSON download',()=>session({width:390,height:844},async page=>{
  const r=await run(page,[fixtures[1].path]);verifyTotals(r);assert.equal(r.summary.fullyMeasured,true);assert.equal(r.files[0].sha256,sha(fixtures[1].buffer));assert.equal(r.files[0].thumbnailChargeBytes,fixtures[1].thumbnailChargeBytes);
  const layout=await page.evaluate(()=>{const w=document.getElementById('tablewrap'),t=w.querySelector('table');const initial={viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,tableWidth:w.clientWidth,contentWidth:w.scrollWidth,actualTableWidth:t.getBoundingClientRect().width,numericWhiteSpace:getComputedStyle(t.querySelector('tbody td:nth-child(3)')).whiteSpace,focusable:w.tabIndex===0,accessibleRegion:w.getAttribute('role')==='region'&&Boolean(w.getAttribute('aria-label'))};w.scrollLeft=w.scrollWidth;const right=w.scrollLeft;const last=t.querySelector('tbody td:last-child').getBoundingClientRect(),region=w.getBoundingClientRect();const lastColumnReachable=last.right<=region.right+1;w.scrollLeft=0;return {...initial,right,lastColumnReachable};});assert.ok(layout.documentWidth<=layout.viewport+1);assert.ok(layout.actualTableWidth>=760);assert.ok(layout.contentWidth>layout.tableWidth);assert.ok(layout.right>0);assert.equal(layout.lastColumnReachable,true);assert.equal(layout.numericWhiteSpace,'nowrap');assert.equal(layout.focusable,true);assert.equal(layout.accessibleRegion,true);
  await page.screenshot({path:join(out,'mobile-emulated.png'),fullPage:true});report.screenshots.push('mobile-emulated.png');await writeFile(join(out,'mobile-inventory.json'),JSON.stringify(r,null,2));return layout;
 },true));
 await check('invalid header truncated decode and dimension bounds',()=>session({width:1280,height:900},async page=>{
  const r=await run(page,[bad,truncated,big,fixtures[0].path]);verifyTotals(r);assert.equal(r.summary.errors,3);assert.equal(r.summary.valid,1);assert.equal(r.summary.fullyMeasured,false);assert.equal(r.summary.compare.current.overall,null);assert.equal(r.summary.compare.candidate.overall,null);assert.equal(r.files[2].width,8193);assert.match(r.files[2].error,/размеры/);for(const v of r.files.slice(0,3))assert.equal(v.status,'error');return r.files.map(v=>({name:v.name,status:v.status,error:v.error}));
 }));
 await check('declared MIME mismatch not eligible',()=>session({width:1280,height:900},async page=>{
  const r=await run(page,[{name:'wrong.jpg',mimeType:'image/jpeg',buffer:fixtures[0].buffer}]);verifyTotals(r);const f=r.files[0];assert.equal(f.format,'PNG');assert.equal(f.mimeMismatch,true);assert.equal(f.currentSingleFileEligible,false);assert.equal(f.candidateSingleFileEligible,false);assert.equal(r.summary.compare.current.overall,false);assert.equal(r.summary.compare.candidate.overall,false);return f;
 }));
 await check('31 selected records, duplicates counted, current vs proposed',()=>session({width:1280,height:900},async page=>{
  const files=Array.from({length:31},(_,i)=>({name:'repeat-'+i+'.png',mimeType:'image/png',buffer:fixtures[0].buffer}));
  const r=await run(page,files);verifyTotals(r);assert.equal(r.summary.selected,31);assert.equal(r.summary.fullyMeasured,true);assert.equal(r.summary.duplicateEntries,30);assert.equal(r.summary.compare.current.countFits,false);assert.equal(r.summary.compare.current.overall,false);assert.equal(r.summary.compare.candidate.overall,true);return r.summary;
 }));
 await check('global projection and other storage input',()=>session({width:1280,height:900},async page=>{
  const r=await run(page,[fixtures[0].path],[],'2','128');verifyTotals(r);assert.equal(r.summary.otherChargedBytes,128*MiB);assert.equal(r.summary.compare.current.globalFits,false);assert.equal(r.summary.compare.candidate.globalFits,true);
  const s=await run(page,[fixtures[0].path],[],'2','256');verifyTotals(s);assert.equal(s.summary.compare.candidate.globalFits,false);return [r.summary,s.summary];
 }));
 await check('exact count raw global boundaries in actual page function',()=>session({width:1280,height:900},async page=>{
  const cases=await page.evaluate(()=>{
   const M=1048576,result=[];
   for(const [name,count,raw,global] of [['current',30,32*M,128*M],['candidate',150,112*M,256*M]]){
    for(const [test,n,b,g] of [['at limit',count,raw,global],['count+1',count+1,raw,global],['raw+1',count,raw+1,global],['global+1',count,raw,global+1]]){
     const rows=Array.from({length:n},(_,i)=>({status:'ok',format:'PNG',role:'original',bytes:i===0?b:0,thumbnailChargeBytes:0,sha256:String(i),currentSingleFileEligible:true,candidateSingleFileEligible:true}));
     const s=summarize(rows,n,true,1,g-b);result.push({name,test,overall:s.compare[name].overall,countFits:s.compare[name].countFits,rawFits:s.compare[name].rawFits,globalFits:s.compare[name].globalFits});
    }
   }return result;
  });assert.equal(cases.length,8);for(const c of cases){assert.equal(c.overall,c.test==='at limit');if(c.test==='count+1')assert.equal(c.countFits,false);if(c.test==='raw+1')assert.equal(c.rawFits,false);if(c.test==='global+1')assert.equal(c.globalFits,false);}return cases;
 }));
 await check('stop during first async file and export partial JSON',()=>session({width:1280,height:900},async page=>{
  await page.locator('#originals').setInputFiles(fixtures.map(f=>f.path));
  await page.evaluate(()=>{document.getElementById('run').click();document.getElementById('stop').click();});
  await page.locator('#save:enabled').waitFor({timeout:30000});const r=await download(page);verifyTotals(r);assert.equal(r.summary.selected,3);assert.equal(r.summary.processed,1);assert.equal(r.summary.complete,false);assert.equal(r.summary.fullyMeasured,false);assert.equal(r.summary.compare.current.overall,null);assert.equal(r.summary.compare.candidate.overall,null);assert.equal(r.files[0].sha256,sha(fixtures[0].buffer));return r.summary;
 }));
 report.completed=true;report.passed=report.checks.length===8&&report.blockers.length===0&&report.external.length===0&&report.pageErrors.length===0&&report.screenshots.length===2;
}catch(e){report.blockers.push({name:'setup',error:String(e.stack||e)});}
finally{if(browser)await browser.close();if(dir)await rm(dir,{recursive:true,force:true});await writeFile(join(out,'inventory-browser.json'),JSON.stringify(report,null,2));}
if(!report.passed)throw Error('Inventory browser acceptance failed: '+JSON.stringify({blockers:report.blockers,external:report.external,pageErrors:report.pageErrors}));
