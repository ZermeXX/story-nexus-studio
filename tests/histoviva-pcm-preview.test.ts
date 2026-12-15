import {test,expect} from 'bun:test';
import {openPcmPreview,sampleAtFraction,PCM_READ_LIMIT} from '../src/utils/histovivaPcmPreview';
import {inspectHistovivaWav} from '../src/utils/histovivaVoiceInput';
function wav(bits:number,channels:number,frames=4){
 const bytes=bits/8,align=bytes*channels,n=frames*align,a=new Uint8Array(44+n+(n%2)),v=new DataView(a.buffer);
 for(const [o,t] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']] as const)a.set(new TextEncoder().encode(t),o);
 v.setUint32(4,a.length-8,true);v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,channels,true);v.setUint32(24,48000,true);v.setUint32(28,48000*align,true);v.setUint16(32,align,true);v.setUint16(34,bits,true);v.setUint32(40,n,true);
 for(let i=0;i<frames;i++)for(let ch=0;ch<channels;ch++){const x=i===1+ch?-1:i===3?0.5:0,o=44+i*align+ch*bytes,value=Math.round(x*2**(bits-1))+(bits===8?128:0);for(let k=0;k<bytes;k++)a[o+k]=(value>>>(8*k))&255;}
 return new Blob([a]);
}
for(const bits of [8,16,24,32])for(const channels of [1,2])test('original PCM '+bits+'/'+channels,async()=>{
 const f=wav(bits,channels),info=await inspectHistovivaWav(f),p=await openPcmPreview(f,info.sha256),x=await p.peaks(0,4,4);
 for(let ch=0;ch<channels;ch++){expect(x.min[(1+ch)*channels+ch]).toBe(-1);expect(x.max[3*channels+ch]).toBe(.5);}
 const overview=await p.peaks(0,4,1);expect(overview.min[0]).toBe(-1);expect(overview.max[0]).toBe(.5);
 await expect(p.peaks(-1,4,4)).rejects.toThrow();await expect(p.peaks(0,5,4)).rejects.toThrow();await expect(p.peaks(0,4,2049)).rejects.toThrow();
});
test('hash mismatch, malformed WAV, cancellation and bounded reads',async()=>{
 const f=wav(16,2,PCM_READ_LIMIT/4+10),info=await inspectHistovivaWav(f);
 await expect(openPcmPreview(f,'0'.repeat(64))).rejects.toThrow();await expect(openPcmPreview(new Blob(['bad']),info.sha256)).rejects.toThrow();
 const p=await openPcmPreview(f,info.sha256),sizes:number[]=[],original=f.slice.bind(f);
 Object.defineProperty(f,'slice',{value:(start:number,end:number)=>{sizes.push(end-start);return original(start,end)}});
 const x=await p.peaks(0,info.sample_count,800);expect(x.bins).toBe(800);expect(sizes.length).toBeGreaterThan(1);expect(Math.max(...sizes)).toBeLessThanOrEqual(PCM_READ_LIMIT);
 const a=new AbortController();a.abort();await expect(p.peaks(0,4,4,a.signal)).rejects.toThrow();
 expect(sampleAtFraction(100,200,0)).toBe(100);expect(sampleAtFraction(100,200,1)).toBe(199);expect(sampleAtFraction(100,200,2)).toBe(199);expect(()=>sampleAtFraction(1,1,0)).toThrow();
});
