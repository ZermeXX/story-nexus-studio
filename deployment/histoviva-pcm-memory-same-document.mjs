import {chromium} from 'playwright';
import {build} from 'esbuild';
import {readFileSync,readdirSync} from 'node:fs';
import {writeFile,mkdir,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';

// Dedicated Chromium instance. Linux /proc RSS is resident memory, not unique physical memory.
export async function runHistovivaPcmMemorySameDocument(){
 const report={passed:false,scope:'isolated real PCM preview component, synthetic 20-minute WAV, 10 cycles in one document; no forced GC between cycles',method:{rss:'sum of simultaneous VmRSS of dedicated browser process tree; shared pages may be counted multiple times',peak:'largest observed simultaneous sum, sampled every 25ms; not exact continuous high-water mark',hwm:'individual process VmHWM, not summed as a simultaneous peak',heap:'CDP Runtime.getHeapUsage usedSize/totalSize and optional backingStorageSize/embedderHeapUsedSize; stage snapshots, not RSS',cleanup:'natural settle after each cycle; explicit CDP GC only before baseline and after cycle 10; no universal leak claim'},samples:[],stages:[],cycles:[],external:[],pageErrors:[],blockers:[]};
 const dir=await mkdtemp(join(tmpdir(),'histoviva-pcm-memory-'));
 let ctx,browser,cdp,timer,root,phase='startup',started=performance.now();
 const delay=ms=>new Promise(r=>setTimeout(r,ms));
 function sample(){
  const rows=[];
  for(const name of readdirSync('/proc')){
   if(!/^\d+$/.test(name))continue;
   try{
    const s=readFileSync('/proc/'+name+'/status','utf8'),get=k=>Number(s.match(new RegExp('^'+k+':\\s+(\\d+)','m'))?.[1]??0);
    rows.push({pid:Number(name),ppid:get('PPid'),rssKiB:get('VmRSS'),hwmKiB:get('VmHWM')});
   }catch{}
  }
  const ids=new Set([root]);let changed=true;
  while(changed){changed=false;for(const p of rows)if(ids.has(p.ppid)&&!ids.has(p.pid)){ids.add(p.pid);changed=true}}
  const processes=rows.filter(p=>ids.has(p.pid));
  if(!processes.some(p=>p.pid===root))throw Error('Chromium root missing');
  const row={ms:Math.round(performance.now()-started),phase,rssKiB:processes.reduce((s,p)=>s+p.rssKiB,0),processes};report.samples.push(row);return row;
 }
 async function checkpoint(name){
  phase=name;const rss=sample();const heap=await cdp.send('Runtime.getHeapUsage');report.stages.push({name,ms:rss.ms,rssKiB:rss.rssKiB,heap});
 }
 try{
  const bundle=await build({stdin:{contents:`import React from 'react';import {createRoot} from 'react-dom/client';import {HistovivaPcmPreview} from './src/design-system/HistovivaPcmPreview';const root=createRoot(document.getElementById('root'));window.mount=(file,sha)=>root.render(React.createElement(HistovivaPcmPreview,{file,sha}));window.unmount=()=>root.render(null);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'iife',platform:'browser',define:{'process.env.NODE_ENV':'"production"'}});
  // Persistent context gives a unique --user-data-dir to identify the correct Chromium root.
  ctx=await chromium.launchPersistentContext(dir,{headless:true,serviceWorkers:'block',viewport:{width:1600,height:1000}});
  browser=ctx.browser();
  for(const name of readdirSync('/proc')){
   if(!/^\d+$/.test(name))continue;
   try{const args=readFileSync('/proc/'+name+'/cmdline','utf8').split('\0');if(args.includes('--user-data-dir='+dir)&&!args.some(a=>a.startsWith('--type='))){if(root)throw Error('Multiple Chromium roots');root=Number(name)}}catch(e){if(e.message==='Multiple Chromium roots')throw e}
  }
  if(!root)throw Error('Cannot identify dedicated Chromium PID');
  report.rootPid=root;report.browserVersion=browser?.version()??null;
  const page=ctx.pages()[0]??await ctx.newPage(),fixture='http://127.0.0.1:4173/pcm-memory-fixture';
  await ctx.route('**/*',r=>{const u=r.request().url();if(u===fixture)return r.fulfill({contentType:'text/html',body:'<!doctype html><div id="root"></div>'});if(u.startsWith('blob:'))return r.continue();report.external.push(u);return r.abort()});
  page.on('pageerror',e=>report.pageErrors.push(String(e)));page.on('websocket',w=>report.external.push(w.url()));
  await page.goto(fixture);await page.addScriptTag({content:bundle.outputFiles[0].text});
  cdp=await ctx.newCDPSession(page);await cdp.send('HeapProfiler.enable');
  // Generate exact fixture on disk, independent SHA256 from Node; no base64 copy into JS.
  const frames=48000*1200,n=frames*2,b=Buffer.alloc(44+n);b.write('RIFF',0);b.writeUInt32LE(n+36,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(48000,24);b.writeUInt32LE(96000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n,40);
  for(let i=0;i<frames;i+=4800)b.writeInt16LE(i%9600?16000:-16000,44+i*2);
  const hash=createHash('sha256').update(b).digest('hex'),file=join(dir,'fixture.wav');await writeFile(file,b);
  report.fixture={bytes:b.length,frames,sha256:hash,rate:48000,bits:16,channels:1,durationSeconds:1200};
  await page.evaluate(()=>{const input=document.createElement('input');input.type='file';input.id='fixture';document.body.append(input)});
  // Install once; retain only bounded scalar counters, never references to PCM buffers.
  await page.evaluate(()=>{
   const fresh=()=>({digestCalls:0,digestStart:null,digestEnd:null,slices:0,sliceBytes:0,maxSlice:0});
   window.pcmCounters=fresh();window.resetPcmCounters=()=>{window.pcmCounters=fresh()};
   window.pcmDocumentToken=crypto.randomUUID();
   const digest=crypto.subtle.digest.bind(crypto.subtle);
   crypto.subtle.digest=async(...args)=>{const c=window.pcmCounters;c.digestCalls++;c.digestStart=performance.now();try{return await digest(...args)}finally{c.digestEnd=performance.now()}};
   const slice=Blob.prototype.slice;Blob.prototype.slice=function(...args){if(args.length===2&&args[1]-args[0]<=1048576){const c=window.pcmCounters,n=args[1]-args[0];c.slices++;c.sliceBytes+=n;c.maxSlice=Math.max(c.maxSlice,n)}return slice.apply(this,args)};
  });
  const documentToken=await page.evaluate(()=>window.pcmDocumentToken);
  report.documentToken=documentToken;report.reloads=0;report.forcedGcBetweenCycles=0;
  let navigations=0;page.on('framenavigated',f=>{if(f===page.mainFrame())navigations++});
  await cdp.send('HeapProfiler.collectGarbage');await delay(300);await checkpoint('baseline');
  timer=setInterval(()=>{try{sample()}catch(e){report.blockers.push(String(e));clearInterval(timer)}},25);
  for(let i=1;i<=10;i++){
   const prefix='cycle-'+i;phase=prefix+'-select';await page.locator('#fixture').setInputFiles(file);
   await checkpoint(prefix+'-selected');
   await page.evaluate(()=>window.resetPcmCounters());
   const originTime=await page.evaluate(()=>performance.now());const nodeTime=performance.now()-started;
   phase=prefix+'-hash-and-initial-waveform';
   await page.evaluate(sha=>window.mount(document.querySelector('#fixture').files[0],sha),hash);
   const preview=page.locator('[data-manual-anchors-preview]');await preview.getByText('Форма волны готова',{exact:true}).waitFor({timeout:60000});
   await checkpoint(prefix+'-initial-waveform-ready');
   const url=await preview.locator('audio').getAttribute('src');if(!url?.startsWith('blob:'))throw Error('Missing Blob URL');
   for(const z of ['4','16','64','256','1024','1']){
    phase=prefix+'-zoom-'+z;await preview.getByLabel('Wave zoom').selectOption(z);await preview.getByText('Форма волны готова',{exact:true}).waitFor({timeout:60000});await checkpoint(phase);
   }
   const counters=await page.evaluate(()=>({...window.pcmCounters}));if(counters.digestCalls!==1||counters.digestStart===null||counters.digestEnd===null||counters.slices<2||counters.maxSlice>1048576)throw Error('Incomplete PCM instrumentation');
   phase=prefix+'-cleanup';await page.evaluate(()=>{window.unmount();document.querySelector('#fixture').value=''});
   await preview.waitFor({state:'detached'});
   if(await page.evaluate(async u=>{try{await fetch(u);return true}catch{return false}},url))throw Error('Blob URL still accessible');
   await delay(1000);await checkpoint(prefix+'-natural-cleanup');
   if(await page.evaluate(()=>window.pcmDocumentToken)!==documentToken||navigations!==0)throw Error('Unexpected document navigation');
   report.cycles.push({cycle:i,originTime,nodeTime,counters,blobRevoked:true,naturalCleanup:true,documentUnchanged:true});
   await page.evaluate(()=>window.resetPcmCounters());
  }
  await delay(5000);await checkpoint('final-natural-settle');
  await cdp.send('HeapProfiler.collectGarbage');await delay(500);await checkpoint('final-forced-gc');
  report.reloads=navigations;
  report.peakObservedRSSKiB=Math.max(...report.samples.map(s=>s.rssKiB));
  report.passed=report.cycles.length===10&&report.reloads===0&&!report.external.length&&!report.pageErrors.length&&!report.blockers.length;
 }catch(e){report.blockers.push(String(e.stack||e))}finally{clearInterval(timer);await ctx?.close();await rm(dir,{recursive:true,force:true});await mkdir('screenshots',{recursive:true});await writeFile('screenshots/histoviva-pcm-memory-same-document.json',JSON.stringify(report,null,2))}
 if(!report.passed)throw Error('Same-document PCM memory measurement incomplete: '+JSON.stringify(report.blockers));
}
