import {build} from 'esbuild';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
const sha=b=>createHash('sha256').update(b).digest('hex');
function chunk(id,bytes){
 const h=Buffer.alloc(8);h.write(id,0,'ascii');h.writeUInt32LE(bytes.length,4);
 return Buffer.concat([h,bytes,Buffer.alloc(bytes.length%2)]);
}
function riff(chunks){
 const body=Buffer.concat([Buffer.from('WAVE'),...chunks]);const h=Buffer.alloc(8);h.write('RIFF');h.writeUInt32LE(body.length,4);return Buffer.concat([h,body]);
}
function fmt(rate=16000,channels=1,bits=16,extended=false){
 const b=Buffer.alloc(extended?18:16);b.writeUInt16LE(1,0);b.writeUInt16LE(channels,2);b.writeUInt32LE(rate,4);b.writeUInt32LE(rate*channels*bits/8,8);b.writeUInt16LE(channels*bits/8,12);b.writeUInt16LE(bits,14);return b;
}
function wav(rate=16000,channels=1,bits=16,frames=16000,extended=false){
 const data=Buffer.alloc(frames*channels*bits/8);for(let i=0;i<data.length;i++)data[i]=(i*37+11)&255;
 return riff([chunk('JUNK',Buffer.from([7,8,9])),chunk('fmt ',fmt(rate,channels,bits,extended)),chunk('data',data)]);
}
function altered(b,fn){const c=Buffer.from(b);fn(c);return c;}
export async function runHistovivaVoiceInput(browser){
 const report={passed:false,completed:false,checks:[],blockers:[],external:[],pageErrors:[],note:'Synthetic PCM, read-only input diagnostics; no alignment, resampling, storage publication, or model use.'};
 let ctx;
 try{
  const bundle=await build({entryPoints:['src/utils/histovivaVoiceInput.ts'],bundle:true,write:false,format:'iife',globalName:'VoiceInput',platform:'browser'});
  ctx=await browser.newContext({serviceWorkers:'block'});
  const url='http://127.0.0.1:4173/histoviva-voice-input';
  await ctx.route('**/*',r=>{if(r.request().url()===url)return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Local Voice input fixture</title>'});report.external.push(r.request().url());return r.abort();});
  const page=await ctx.newPage();page.on('pageerror',e=>report.pageErrors.push(String(e)));page.on('websocket',w=>report.external.push(w.url()));
  await page.goto(url);await page.addScriptTag({content:bundle.outputFiles[0].text});
  const gate=async(name,fn)=>{try{report.checks.push({name,passed:true,detail:await fn()});}catch(e){const row={name,passed:false,error:String(e.stack||e)};report.checks.push(row);report.blockers.push(row);}};
  const inspect=bytes=>page.evaluate(async b=>{const blob=new Blob([new Uint8Array(b)],{type:'application/octet-stream'});return window.VoiceInput.inspectHistovivaWav(blob);},Array.from(bytes));
  const reject=async(bytes,re)=>assert.rejects(()=>inspect(bytes),re);
  const base=wav(),f=fmt(),d=chunk('data',Buffer.alloc(8)),fc=chunk('fmt ',f);
  await gate('integer PCM actual bytes and independent SHA256',async()=>{
   const rows=[];
   for(const [rate,channels,bits,frames,extended] of [[16000,1,16,16000,false],[48000,2,24,123,true],[8000,1,8,3,false],[192000,2,32,10,false]]){
    const b=wav(rate,channels,bits,frames,extended),v=await inspect(b);
    assert.equal(v.sha256,sha(b));assert.equal(v.sample_count,frames);assert.equal(v.duration_sec,frames/rate);assert.equal(v.channels,channels);assert.equal(v.sample_rate,rate);assert.equal(v.bits_per_sample,bits);assert.equal(v.block_align,channels*bits/8);assert.equal(v.byte_rate,rate*channels*bits/8);assert.equal(v.data_bytes,frames*channels*bits/8);assert.equal(v.data_offset,extended?58:56);assert.equal(v.file_bytes,b.length);assert.equal(v.storage_supported,false);assert.equal(v.alignment_status,'unresolved');assert.equal(v.within_existing_asset_byte_limit,true);rows.push(v);
   }
   return rows;
  });
  await gate('RIFF signatures and exact container length',async()=>{
   for(const b of [altered(base,b=>b.write('RIFX',0)),altered(base,b=>b.write('AVI ',8)),altered(base,b=>b.writeUInt32LE(12,4)),base.subarray(0,-1),Buffer.concat([base,Buffer.from([0])])])await reject(b,/RIFF|size/);
   return {rejected:5};
  });
  await gate('chunk bounds padding and ambiguous structure',async()=>{
   const cases=[[altered(base,b=>b.writeUInt32LE(0xffffffff,16)),/bounds/],[altered(base,b=>b[23]=1),/padding/],[riff([fc,fc,d]),/fmt/],[riff([fc,d,d]),/data/],[riff([d,fc]),/data/],[riff([fc]),/size|Missing/],[riff([fc,chunk('data',Buffer.alloc(0))]),/data/],[riff([fc,chunk('data',Buffer.alloc(3))]),/data/],[riff([fc,d,chunk('LIST',Buffer.from('wavl'))]),/segmented/],[riff([fc,d,Buffer.from('x')]),/header/],[riff([fc,d,...Array.from({length:4095},()=>chunk('JUNK',Buffer.alloc(0)))]),/count/]];
   for(const [b,re] of cases)await reject(b,re);return {rejected:cases.length};
  });
  await gate('unsupported codecs and inconsistent PCM metadata',async()=>{
   const cases=[[0,3,2,/format/],[0,65534,2,/format/],[2,0,2,/parameters/],[2,3,2,/parameters/],[4,7999,4,/parameters/],[4,192001,4,/parameters/],[14,12,2,/parameters/],[12,1,2,/blockAlign/],[8,1,4,/byteRate/]];
   for(const [off,val,width,re] of cases){const m=altered(f,b=>width===2?b.writeUInt16LE(val,off):b.writeUInt32LE(val,off));await reject(riff([chunk('fmt ',m),d]),re);}
   await reject(riff([chunk('fmt ',altered(fmt(16000,1,16,true),b=>b.writeUInt16LE(1,16))),d]),/format/);
   return {rejected:cases.length+1};
  });
  await gate('actual storage byte boundary and inspection cap',async()=>{
   const v=await page.evaluate(async()=>{
    function large(size){
     const header=new Uint8Array(44),d=new DataView(header.buffer);
     for(const [off,t] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])header.set(new TextEncoder().encode(t),off);
     d.setUint32(4,size-8,true);d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,16000,true);d.setUint32(28,32000,true);d.setUint16(32,2,true);d.setUint16(34,16,true);d.setUint32(40,size-44,true);
     const block=new Uint8Array(1048576),parts=[header];let left=size-44;while(left){const n=Math.min(left,block.length);parts.push(block.subarray(0,n));left-=n;}return new Blob(parts);
    }
    const a=await window.VoiceInput.inspectHistovivaWav(large(32*1048576));
    const b=await window.VoiceInput.inspectHistovivaWav(large(32*1048576+2));
    let refusal=false;try{await window.VoiceInput.inspectHistovivaWav(large(window.VoiceInput.WAV_INSPECTION_LIMIT+2));}catch(e){refusal=/inspection size limit/.test(String(e));}
    return {a,b,refusal};
   });
   assert.equal(v.a.within_existing_asset_byte_limit,true);assert.equal(v.b.within_existing_asset_byte_limit,false);assert.equal(v.a.storage_supported,false);assert.equal(v.b.storage_supported,false);assert.equal(v.b.sample_count,v.a.sample_count+1);assert.equal(v.refusal,true);
   return v;
  });
  const narration=(source,spoken,map)=>page.evaluate(args=>window.VoiceInput.inspectHistovivaNarration(...args),[source,spoken,map]);
  const span=(a,b,c,d,kind='copy',reason)=>({source_start:a,source_end:b,spoken_start:c,spoken_end:d,kind,...(reason===undefined?{}:{reason})});
  await gate('exact RU EN text identity and explicit normalization',async()=>{
   const source='Рим 80 AD. 😀',spoken='Рим восемьдесят AD. 😀',a=4,b=6,c=4,d=15;
   const map=[span(0,a,0,c),span(a,b,c,d,'replace','Explicit number pronunciation'),span(b,source.length,d,spoken.length)];
   const x=await narration(source,spoken,map);
   assert.equal(x.script_sha256,sha(Buffer.from(source,'utf8')));assert.equal(x.spoken_sha256,sha(Buffer.from(spoken,'utf8')));assert.deepEqual(x.normalization_map,map);assert.equal(x.span_units,'utf16');assert.equal(x.audio_text_verified,false);assert.equal(x.alignment_status,'unresolved');
   const exact='Rome\r\nРим 😀 ';const y=await narration(exact,exact,[span(0,exact.length,0,exact.length)]);assert.equal(y.script_sha256,sha(Buffer.from(exact)));assert.equal(y.script_sha256,y.spoken_sha256);
   const z=await narration('A!','A.',[span(0,1,0,1),span(1,2,1,1,'replace','Remove punctuation'),span(2,2,1,2,'replace','Insert punctuation')]);assert.equal(z.audio_text_verified,false);
   return {x,y,z};
  });
  await gate('reject incomplete or ambiguous normalization and invalid Unicode',async()=>{
   const cases=[['abc','abc',[],/map/],['abc','abc',[span(0,2,0,2)],/Incomplete/],['abc','abc',[span(1,3,0,3)],/coverage/],['abc','abc',[span(0,2,0,2),span(1,3,2,3)],/coverage/],['abc','abd',[span(0,3,0,3)],/copy/],['a','b',[span(0,1,0,1,'replace')],/reason/],['a','a',[span(0,1,0,1,'replace','No change')],/reason/],['😀','😀',[span(0,1,0,1),span(1,2,1,2)],/span/],['\ud800','a',[span(0,1,0,1,'replace','test')],/Unicode/],['é','e\u0301',[span(0,1,0,2)],/copy/],['a','a',[span(0,0,0,0),span(0,1,0,1)],/coverage/]];
   for(const [s,t,m,re] of cases)await assert.rejects(()=>narration(s,t,m),re);return {rejected:cases.length};
  });
  await gate('no writes and no invented timing fields',async()=>{
   const keys=await page.evaluate(async()=>({dbs:await indexedDB.databases(),local:localStorage.length,session:sessionStorage.length}));
   assert.deepEqual(keys.dbs,[]);assert.equal(keys.local,0);assert.equal(keys.session,0);
   const v=await inspect(base);for(const key of ['words','start_sample','end_sample','start_frame','end_frame','confidence'])assert.ok(!(key in v));
   return {...keys,sourceUnchanged:sha(base)===v.sha256};
  });
  report.completed=true;report.passed=report.checks.length===8&&report.checks.every(c=>c.passed)&&report.external.length===0&&report.pageErrors.length===0;
 }catch(e){report.blockers.push({setup:String(e.stack||e)});}
 finally{if(ctx)await ctx.close();await writeFile('screenshots/histoviva-voice-input.json',JSON.stringify(report,null,2));}
 if(!report.passed)throw Error('Histoviva Voice input failed: '+JSON.stringify(report.blockers));
}
