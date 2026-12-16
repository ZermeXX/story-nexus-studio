import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID} from 'node:crypto';
import {authorized} from './v11/gateway-auth.server';
import {BlompMockLedger} from './blompMockLedger.server';
import {PART_BYTES,type MockReceipt} from './blompMultipart.server';

// Offline-only durable mock. A deterministic local multipart ID equals reservation ID.
// No remote semantics, credentials, network endpoints or actual uploaded object bytes.
export class DurableMultipartMock{
 #db:DatabaseSync;
 constructor(path:string){
  this.#db=new DatabaseSync(path);
  this.#db.exec("PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS mock_parts_upload(id TEXT PRIMARY KEY,state TEXT NOT NULL CHECK(state IN ('active','complete','aborted')),bytes INTEGER,sha TEXT); CREATE TABLE IF NOT EXISTS mock_parts(id TEXT NOT NULL REFERENCES mock_parts_upload(id),n INTEGER NOT NULL,data BLOB NOT NULL,PRIMARY KEY(id,n))");
 }
 async begin(id:string){
  this.#db.prepare("INSERT INTO mock_parts_upload(id,state) VALUES(?,'active')").run(id);
 }
 async part(id:string,n:number,data:Uint8Array){
  const r=this.#db.prepare("INSERT INTO mock_parts SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM mock_parts_upload WHERE id=? AND state='active') AND ?=(SELECT COUNT(*)+1 FROM mock_parts WHERE id=?)").run(id,n,data,id,n,id);
  if(Number(r.changes)!==1)throw Error('INVALID_MOCK_PART');
 }
 async complete(id:string,size:number,expected:string):Promise<MockReceipt>{
  this.#db.exec('BEGIN IMMEDIATE');
  try{
   if(this.inspect(id)?.state!=='active')throw Error('INVALID_MOCK_COMPLETION');
   const hash=createHash('sha256');let bytes=0;
   for(const r of this.#db.prepare('SELECT data FROM mock_parts WHERE id=? ORDER BY n').iterate(id)){
    const data=r.data as Uint8Array;hash.update(data);bytes+=data.byteLength;
   }
   const sha256=hash.digest('hex');
   if(bytes!==size||sha256!==expected)throw Error('MOCK_INTEGRITY_MISMATCH');
   this.#db.prepare("UPDATE mock_parts_upload SET state='complete',bytes=?,sha=? WHERE id=?").run(bytes,sha256,id);
   this.#db.prepare('DELETE FROM mock_parts WHERE id=?').run(id);
   this.#db.exec('COMMIT');return {mode:'local-mock',bytes,sha256};
  }catch(e){this.#db.exec('ROLLBACK');throw e;}
 }
 inspect(id:string){return this.#db.prepare('SELECT state,bytes,sha FROM mock_parts_upload WHERE id=?').get(id);}
 async abort(id:string){
  this.#db.exec('BEGIN IMMEDIATE');
  try{
   if(this.inspect(id)?.state==='complete')throw Error('ALREADY_COMPLETE');
   // Tombstone also fences a late begin using this deterministic ID.
   this.#db.prepare("INSERT INTO mock_parts_upload(id,state) VALUES(?,'aborted') ON CONFLICT(id) DO UPDATE SET state='aborted'").run(id);
   this.#db.prepare('DELETE FROM mock_parts WHERE id=?').run(id);
   this.#db.exec('COMMIT');
  }catch(e){this.#db.exec('ROLLBACK');throw e;}
 }
 partCount(id:string){return Number(this.#db.prepare('SELECT COUNT(*) AS n FROM mock_parts WHERE id=?').get(id)?.n);}
 close(){this.#db.close();}
}

// Bounds waiting, not arbitrary asynchronous work. On timeout retain quota;
// never treat a timed-out Promise as proof of remote cancellation.
export async function deadline<T>(work:()=>Promise<T>,ms:number):Promise<T>{
 if(!Number.isSafeInteger(ms)||ms<1||ms>30000)throw Error('INVALID_DEADLINE');
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{return await Promise.race([Promise.resolve().then(work),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('MOCK_IO_TIMEOUT')),ms);})]);}
 finally{if(timer!==undefined)clearTimeout(timer);}
}
export function newRecoveryOwner(){return randomUUID();}
type Journal={id:string;owner:string;phase:string;multipart_id:string|null};
// Caller must prove old owner is stopped; no automatic lease expiry, no stealing
// active sessions. Only the explicit local recovery harness calls this routine.
export async function recoverStoppedMockOwner(ledger:BlompMockLedger,adapter:DurableMultipartMock,owner:string,confirmedStopped:boolean,ms=1000){
 if(confirmedStopped!==true)throw Error('OWNER_NOT_CONFIRMED_STOPPED');
 for(const raw of ledger.pending(owner)){
  const j=raw as unknown as Journal;
  // Completion ambiguity is held even when local receipt exists: no trusted
  // expected digest in this recovery record. Never silently release capacity.
  if(j.phase==='completing'||j.phase==='uncertain'||adapter.inspect(j.id)?.state==='complete'){
   if(j.phase!=='uncertain')ledger.settle(j.id,owner,j.phase,'uncertain');
   continue;
  }
  try{
   await deadline(()=>adapter.abort(j.id),ms);
   if(adapter.inspect(j.id)?.state!=='aborted'||adapter.partCount(j.id)!==0)throw Error('CLEANUP_UNVERIFIED');
  }catch{ledger.settle(j.id,owner,j.phase,'uncertain');continue;}
  ledger.settle(j.id,owner,j.phase,'aborted');
 }
}
export async function uploadRecoverableMock(o:{
 ledger:BlompMockLedger;adapter:DurableMultipartMock;owner:string;header:string|undefined;secret:string|undefined;
 source:AsyncIterable<Uint8Array>;size:number;expectedSha256:string;signal:AbortSignal;timeoutMs?:number;
}):Promise<MockReceipt>{
 if(!authorized(o.header,o.secret))throw Error('UNAUTHORIZED');
 if(!/^[a-f0-9]{64}$/.test(o.expectedSha256))throw Error('INVALID_SHA256');
 const ms=o.timeoutMs??1000;
 if(!Number.isSafeInteger(ms)||ms<1||ms>30000)throw Error('INVALID_DEADLINE');
 o.signal.throwIfAborted();
 const id=o.ledger.reserve(o.size,o.owner);let phase='reserved',uncertain=false;
 const run=async<T>(fn:()=>Promise<T>)=>{
  o.signal.throwIfAborted();
  try{const value=await deadline(fn,ms);o.signal.throwIfAborted();return value;}
  catch(e){if(e instanceof Error&&e.message==='MOCK_IO_TIMEOUT')uncertain=true;throw e;}
 };
 let iterator:AsyncIterator<Uint8Array>|undefined;
 try{
  o.ledger.advance(id,o.owner,phase,'beginning');phase='beginning';
  await run(()=>o.adapter.begin(id));
  o.ledger.advance(id,o.owner,phase,'active',id);phase='active';
  iterator=o.source[Symbol.asyncIterator]();
  const hash=createHash('sha256'),buffer=Buffer.alloc(PART_BYTES);
  let total=0,filled=0,n=0;
  const flush=async()=>{await run(()=>o.adapter.part(id,++n,buffer.subarray(0,filled)));filled=0;};
  while(true){
   const next=await run(()=>iterator!.next());if(next.done)break;
   const chunk=next.value;
   if(!(chunk instanceof Uint8Array)||chunk.byteLength>o.size-total)throw Error('SIZE_MISMATCH');
   total+=chunk.byteLength;hash.update(chunk);
   for(let i=0;i<chunk.byteLength;){
    const count=Math.min(PART_BYTES-filled,chunk.byteLength-i);buffer.set(chunk.subarray(i,i+count),filled);filled+=count;i+=count;
    if(filled===PART_BYTES)await flush();
   }
  }
  if(total!==o.size||hash.digest('hex')!==o.expectedSha256)throw Error('INTEGRITY_MISMATCH');
  if(filled)await flush();
  o.signal.throwIfAborted();
  o.ledger.advance(id,o.owner,phase,'completing');phase='completing';
  const receipt=await run(()=>o.adapter.complete(id,o.size,o.expectedSha256));
  if(receipt.mode!=='local-mock'||receipt.bytes!==o.size||receipt.sha256!==o.expectedSha256)throw Error('RECEIPT_MISMATCH');
  o.ledger.settle(id,o.owner,phase,'committed');return receipt;
 }catch(e){
  if(iterator?.return){try{await deadline(()=>iterator!.return!(),ms);}catch{uncertain=true;}}
  if(!uncertain&&phase!=='completing'){
   try{await deadline(()=>o.adapter.abort(id),ms);if(o.adapter.inspect(id)?.state!=='aborted'||o.adapter.partCount(id)!==0)throw Error('CLEANUP_UNVERIFIED');}
   catch{uncertain=true;}
  }
  o.ledger.settle(id,o.owner,phase,uncertain||phase==='completing'?'uncertain':'aborted');throw e;
 }
}
