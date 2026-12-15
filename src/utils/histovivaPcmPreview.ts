import {inspectHistovivaWav} from './histovivaVoiceInput';
export type PcmInfo=Awaited<ReturnType<typeof inspectHistovivaWav>>;
export const PCM_READ_LIMIT=1024*1024;
export function pcmValue(v:DataView,offset:number,bits:number):number{
 switch(bits){
 case 8:return (v.getUint8(offset)-128)/128;
 case 16:return v.getInt16(offset,true)/32768;
 case 24:{const n=v.getUint8(offset)|(v.getUint8(offset+1)<<8)|(v.getUint8(offset+2)<<16);return ((n<<8)>>8)/8388608;}
 case 32:return v.getInt32(offset,true)/2147483648;
 default:throw Error('Unsupported PCM width');
 }
}
export function sampleAtFraction(start:number,end:number,fraction:number){
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||!Number.isFinite(fraction))throw Error('Invalid sample window');
 return Math.min(end-1,start+Math.round(Math.max(0,Math.min(1,fraction))*(end-start-1)));
}
export async function openPcmPreview(file:Blob,expectedSha:string){
 const info=await inspectHistovivaWav(file);
 if(info.sha256!==expectedSha)throw Error('WAV SHA256 mismatch');
 // Bind immutable Blob to validated geometry; no caller-supplied metadata.
 return {info,async peaks(start:number,end:number,width:number,signal?:AbortSignal){
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end>info.sample_count||end<=start||!Number.isSafeInteger(width)||width<1||width>2048)throw Error('Invalid waveform range');
  const bins=Math.min(width,end-start),min=new Float32Array(bins*info.channels).fill(1),max=new Float32Array(bins*info.channels).fill(-1);
  const frames=Math.max(1,Math.floor(PCM_READ_LIMIT/info.block_align)),bytes=info.bits_per_sample/8;
  for(let s=start;s<end;s+=frames){
   if(signal?.aborted)throw Error('Cancelled');
   const n=Math.min(frames,end-s),offset=info.data_offset+s*info.block_align;
   const buffer=await file.slice(offset,offset+n*info.block_align).arrayBuffer();
   if(signal?.aborted)throw Error('Cancelled');
   if(buffer.byteLength!==n*info.block_align)throw Error('Short PCM read');
   const view=new DataView(buffer);
   for(let j=0;j<n;j++){
    const bin=Math.floor((s+j-start)*bins/(end-start));
    for(let ch=0;ch<info.channels;ch++){
     const x=pcmValue(view,j*info.block_align+ch*bytes,info.bits_per_sample),i=bin*info.channels+ch;
     if(x<min[i])min[i]=x;if(x>max[i])max[i]=x;
    }
   }
  }
  return {min,max,bins,channels:info.channels};
 }};
}
