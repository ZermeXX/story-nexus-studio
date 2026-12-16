import {createHash} from 'node:crypto';
import {authorized} from './v11/gateway-auth.server';
import {BlompMockLedger} from './blompMockLedger.server';

export const PART_BYTES=5*1024*1024;
export type PartReceipt={number:number;etag:string};
export type MockReceipt={mode:'local-mock';bytes:number;sha256:string};
// This contract is not a live S3 implementation. No network, URL or credentials.
export interface MockMultipart {
 begin(id:string):Promise<void>;
 part(id:string,number:number,bytes:Uint8Array):Promise<PartReceipt>;
 complete(id:string,parts:readonly PartReceipt[]):Promise<MockReceipt>;
 abort(id:string):Promise<void>;
}
export class MemoryMockMultipart implements MockMultipart{
 #active=new Map<string,{hash:ReturnType<typeof createHash>;bytes:number;parts:PartReceipt[]}>();
 async begin(id:string){if(this.#active.has(id))throw Error('DUPLICATE_UPLOAD');this.#active.set(id,{hash:createHash('sha256'),bytes:0,parts:[]});}
 async part(id:string,number:number,bytes:Uint8Array){
  const x=this.#active.get(id);
  if(!x||number!==x.parts.length+1||bytes.length===0||bytes.length>PART_BYTES)throw Error('INVALID_PART');
  const r={number,etag:createHash('sha256').update(bytes).digest('hex')};
  x.hash.update(bytes);x.bytes+=bytes.length;x.parts.push(r);return r;
 }
 async complete(id:string,parts:readonly PartReceipt[]):Promise<MockReceipt>{
  const x=this.#active.get(id);
  if(!x||!parts.length||JSON.stringify(x.parts)!==JSON.stringify(parts))throw Error('INVALID_COMPLETION');
  const r={mode:'local-mock' as const,bytes:x.bytes,sha256:x.hash.digest('hex')};this.#active.delete(id);return r;
 }
 async abort(id:string){this.#active.delete(id);}
 get activeCount(){return this.#active.size;}
}
export async function uploadMockMultipart(options:{
 header:string|undefined;secret:string|undefined;ledger:BlompMockLedger;adapter:MockMultipart;
 source:AsyncIterable<Uint8Array>;size:number;expectedSha256:string;signal:AbortSignal;
 progress?:(bytes:number)=>void;
}):Promise<MockReceipt>{
 const {header,secret,ledger,adapter,source,size,expectedSha256,signal,progress}=options;
 if(!authorized(header,secret))throw Error('UNAUTHORIZED');
 if(!/^[a-f0-9]{64}$/.test(expectedSha256))throw Error('INVALID_SHA256');
 signal.throwIfAborted();
 const id=ledger.reserve(size);
 let completionAttempted=false;
 try{
  await adapter.begin(id);signal.throwIfAborted();
  const hash=createHash('sha256'),parts:PartReceipt[]=[];
  let buffer=Buffer.alloc(PART_BYTES),filled=0,total=0,sent=0;
  async function flush(){
   signal.throwIfAborted();
   const n=parts.length+1,chunk=buffer.subarray(0,filled);
   const receipt=await adapter.part(id,n,chunk);
   if(receipt.number!==n||!receipt.etag)throw Error('INVALID_PART_RECEIPT');
   signal.throwIfAborted();parts.push(receipt);sent+=filled;filled=0;progress?.(sent);
  }
  for await(const chunk of source){
   signal.throwIfAborted();
   if(!(chunk instanceof Uint8Array)||chunk.byteLength>size-total)throw Error('SIZE_MISMATCH');
   total+=chunk.byteLength;hash.update(chunk);
   for(let i=0;i<chunk.byteLength;){
    const n=Math.min(PART_BYTES-filled,chunk.byteLength-i);
    buffer.set(chunk.subarray(i,i+n),filled);filled+=n;i+=n;
    if(filled===PART_BYTES)await flush();
   }
  }
  signal.throwIfAborted();
  if(total!==size||hash.digest('hex')!==expectedSha256)throw Error('INTEGRITY_MISMATCH');
  if(filled)await flush();
  signal.throwIfAborted();completionAttempted=true;
  const result=await adapter.complete(id,parts);
  if(result.mode!=='local-mock'||result.bytes!==size||result.sha256!==expectedSha256)throw Error('RECEIPT_MISMATCH');
  signal.throwIfAborted();ledger.finish(id,'committed');return result;
 }catch(e){
  let cleaned=false;
  try{await adapter.abort(id);cleaned=true;}catch{}
  // Never release uncertain completion or failed cleanup.
  ledger.finish(id,cleaned&&!completionAttempted?'aborted':'uncertain');
  throw e;
 }
}
