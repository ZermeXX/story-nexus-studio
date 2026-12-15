import {build} from 'esbuild';
import {writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
export async function runHistovivaPcmMedia(browser){
 const report={passed:false,checks:[],external:[],pageErrors:[],blockers:[],scope:'Additional non-silent PCM playback and long-file waveform gates; no changes to previous tests.'};
 const bundle=await build({stdin:{contents:`export {openPcmPreview} from './src/utils/histovivaPcmPreview';`,resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'iife',globalName:'PcmMediaFixture',platform:'browser'});
 const ctx=await browser.newContext({serviceWorkers:'block'}),origin='http://127.0.0.1:4173',fixture=origin+'/pcm-media-fixture';
 try{
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.href===fixture)return r.fulfill({contentType:'text/html',body:'<!doctype html><title>PCM media fixture</title>'});if(u.protocol==='blob:')return r.continue();report.external.push(u.href);return r.abort()});
  const page=await ctx.newPage();page.on('pageerror',e=>report.pageErrors.push(String(e)));page.on('websocket',w=>report.external.push(w.url()));await page.goto(fixture);await page.addScriptTag({content:bundle.outputFiles[0].text});
  for(const bits of [8,16,24,32])for(const channels of [1,2]){
   const row={bits,channels,passed:false};
   try{
    const rate=16000,frames=rate*2,bytes=bits/8,align=bytes*channels,n=frames*align,b=Buffer.alloc(44+n);
    b.write('RIFF',0);b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(channels,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*align,28);b.writeUInt16LE(align,32);b.writeUInt16LE(bits,34);b.write('data',36);b.writeUInt32LE(n,40);
    for(let i=0;i<frames;i++)for(let ch=0;ch<channels;ch++){const v=Math.round(Math.sin(i*(ch+1)*Math.PI/40)*.5*(2**(bits-1)-1))+(bits===8?128:0);b.writeUIntLE(v<0?v+2**bits:v,44+i*align+ch*bytes,bytes)}
    const hash=createHash('sha256').update(b).digest('hex');
    const result=await page.evaluate(async({base64,hash,rate,frames})=>{
     const blob=new Blob([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))],{type:'audio/wav'}),p=await window.PcmMediaFixture.openPcmPreview(blob,hash),peaks=await p.peaks(0,frames,800),a=new Audio(),url=URL.createObjectURL(blob);a.muted=true;
     try{const ready=new Promise((res,rej)=>{a.onloadedmetadata=res;a.onerror=()=>rej(Error('Media error '+a.error?.code));});a.src=url;await Promise.race([ready,new Promise((_,rej)=>setTimeout(()=>rej(Error('Metadata timeout')),4000))]);await a.play();await new Promise(r=>setTimeout(r,300));const t=a.currentTime;a.pause();if(!(t>0&&Math.abs(a.duration-2)<.01))throw Error('Playback clock or duration');a.currentTime=.75;await new Promise((res,rej)=>{if(!a.seeking)return res();a.onseeked=res;setTimeout(()=>rej(Error('Seek timeout')),4000)});if(Math.abs(a.currentTime-.75)>.05)throw Error('Seek mismatch');if(Math.min(...peaks.min)>-.48||Math.max(...peaks.max)<.48)throw Error('Non-silent waveform missing');return {duration:a.duration,playedSeconds:t,seek:a.currentTime,bins:peaks.bins};}
     finally{a.pause();a.removeAttribute('src');a.load();URL.revokeObjectURL(url)}
    },{base64:b.toString('base64'),hash,rate,frames});Object.assign(row,result,{passed:true});
   }catch(e){row.error=String(e.stack||e)}report.checks.push(row)
  }
  // A 20-minute mono PCM16 fixture; measures actual elapsed time and maximum slice size,
  // not a claim about complete process RSS or peak browser memory.
  const long=await page.evaluate(async()=>{
   const frames=48000*1200,n=frames*2,head=new Uint8Array(44),v=new DataView(head.buffer);
   for(const [o,t] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])head.set(new TextEncoder().encode(t),o);
   v.setUint32(4,n+36,true);v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,48000,true);v.setUint32(28,96000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);v.setUint32(40,n,true);
   const blob=new Blob([head,new Uint8Array(n)]),start=performance.now(),digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join(''),p=await window.PcmMediaFixture.openPcmPreview(blob,digest);
   let maxSlice=0,reads=0;const original=blob.slice.bind(blob);Object.defineProperty(blob,'slice',{value:(a,b)=>{reads++;maxSlice=Math.max(maxSlice,b-a);return original(a,b)}});
   const result=await p.peaks(0,frames,800);if(result.bins!==800||maxSlice>1048576||reads<2)throw Error('Long WAV bounded reads');return {passed:true,fileBytes:blob.size,frames,reads,maxSlice,elapsedMs:performance.now()-start,peakProcessMemoryMeasured:false};
  });report.long=long;
 }catch(e){report.blockers.push(String(e.stack||e))}finally{await ctx.close()}
 report.passed=report.checks.length===8&&report.checks.every(x=>x.passed)&&report.long?.passed===true&&!report.external.length&&!report.pageErrors.length&&!report.blockers.length;
 await writeFile('screenshots/histoviva-pcm-media.json',JSON.stringify(report,null,2));if(!report.passed)throw Error('PCM media gates failed: '+JSON.stringify(report));
}
