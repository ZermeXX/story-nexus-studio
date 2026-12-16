import {canReserve} from './v11/quota-guard';

// Local diagnostic limits only. Never a claim about the user's Blomp allowance.
export const MOCK_LIMIT=64*1024*1024;
export const MOCK_CHUNK=256*1024;
export type UploadReceipt={mode:'local-mock';bytes:number;sha256:string};
export type UploadProgress=(bytes:number)=>void;
export type UploadTransport={upload(file:Blob,signal:AbortSignal,onProgress:UploadProgress):Promise<UploadReceipt>};
export async function sha256(blob:Blob):Promise<string>{
 const bytes=await blob.arrayBuffer();
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
export function verifyReceipt(r:UploadReceipt,size:number,hash:string):void{
 if(r.mode!=='local-mock'||r.bytes!==size||r.sha256!==hash)throw Error('INTEGRITY_MISMATCH');
}
export function createLocalUploadMock(limit=MOCK_LIMIT):UploadTransport{
 let reserved=0,used=0;
 return {async upload(file,signal,onProgress){
  signal.throwIfAborted();
  if(!canReserve({enabled:true,verified:true,recurring:true,zeroCost:true,hardStop:true,limit,used,reserved,requested:file.size}))throw Error('LOCAL_MOCK_QUOTA_EXCEEDED');
  reserved+=file.size;
  try{
   const chunks:Blob[]=[];
   for(let offset=0;offset<file.size;offset+=MOCK_CHUNK){
    signal.throwIfAborted();
    const bytes=await file.slice(offset,offset+MOCK_CHUNK).arrayBuffer();
    signal.throwIfAborted();
    chunks.push(new Blob([bytes]));
    onProgress(Math.min(offset+bytes.byteLength,file.size));
    await new Promise<void>(resolve=>setTimeout(resolve,0));
   }
   const result={mode:'local-mock' as const,bytes:file.size,sha256:await sha256(new Blob(chunks))};
   signal.throwIfAborted();used+=file.size;return result;
  }finally{reserved-=file.size;}
 }};
}
