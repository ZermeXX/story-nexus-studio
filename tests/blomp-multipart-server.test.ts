import {test,expect} from 'bun:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {BlompMockLedger,MOCK_STORAGE_CAP} from '../src/lib/blompMockLedger.server';
import {MemoryMockMultipart,uploadMockMultipart,PART_BYTES} from '../src/lib/blompMultipart.server';
const secret='a'.repeat(64);
async function fixture(fn:(ledger:BlompMockLedger,path:string)=>Promise<void>){
 const dir=mkdtempSync(join(tmpdir(),'blomp-mock-')),path=join(dir,'quota.sqlite'),l=new BlompMockLedger(path);
 try{await fn(l,path);}finally{l.close();rmSync(dir,{recursive:true,force:true});}
}
const bytes=Buffer.alloc(PART_BYTES+17,42),hash=createHash('sha256').update(bytes).digest('hex');
async function* source(){for(let i=0;i<bytes.length;i+=65536)yield bytes.subarray(i,i+65536);}
function opts(ledger:BlompMockLedger,adapter=new MemoryMockMultipart(),signal=new AbortController().signal){return {ledger,adapter,header:'Bearer '+secret,secret,source:source(),size:bytes.length,expectedSha256:hash,signal};}
test('stream multipart bytes and independent digest',()=>fixture(async l=>{
 const a=new MemoryMockMultipart(),progress:number[]=[];
 expect(await uploadMockMultipart({...opts(l,a),progress:n=>progress.push(n)})).toEqual({mode:'local-mock',bytes:bytes.length,sha256:hash});
 expect(progress).toEqual([PART_BYTES,bytes.length]);expect(a.activeCount).toBe(0);
}));
test('authorization rejects before quota or adapter',()=>fixture(async l=>{
 const a=new MemoryMockMultipart();await expect(uploadMockMultipart({...opts(l,a),header:'bad'})).rejects.toThrow('UNAUTHORIZED');
 expect(a.activeCount).toBe(0);expect(l.reserve(Math.floor(MOCK_STORAGE_CAP*.9))).toBeTruthy();
}));
test('persistent quota and atomic competing reservations',()=>fixture(async(l,path)=>{
 const n=Math.floor(MOCK_STORAGE_CAP*.9),id=l.reserve(n);const second=new BlompMockLedger(path);
 try{expect(second.state(id)).toBe('reserved');expect(()=>second.reserve(1)).toThrow('MOCK_QUOTA_DENIED');l.finish(id,'aborted');expect(second.reserve(n)).toBeTruthy();}finally{second.close();}
}));
test('cancel aborts parts and releases reservation',()=>fixture(async l=>{
 const a=new MemoryMockMultipart(),c=new AbortController();
 await expect(uploadMockMultipart({...opts(l,a,c.signal),progress:()=>c.abort()})).rejects.toThrow();
 expect(a.activeCount).toBe(0);expect(l.reserve(Math.floor(MOCK_STORAGE_CAP*.9))).toBeTruthy();
}));
test('hash mismatch aborts and releases reservation',()=>fixture(async l=>{
 const a=new MemoryMockMultipart();await expect(uploadMockMultipart({...opts(l,a),expectedSha256:'0'.repeat(64)})).rejects.toThrow('INTEGRITY_MISMATCH');
 expect(a.activeCount).toBe(0);expect(l.reserve(Math.floor(MOCK_STORAGE_CAP*.9))).toBeTruthy();
}));
test('size mismatch fails closed',()=>fixture(async l=>{
 const a=new MemoryMockMultipart();await expect(uploadMockMultipart({...opts(l,a),size:bytes.length-1})).rejects.toThrow('SIZE_MISMATCH');expect(a.activeCount).toBe(0);
}));
test('uncertain completion retains quota',()=>fixture(async l=>{
 const a=new MemoryMockMultipart();a.complete=async()=>{throw Error('UNKNOWN_COMPLETION');};
 await expect(uploadMockMultipart(opts(l,a))).rejects.toThrow('UNKNOWN_COMPLETION');
 expect(()=>l.reserve(Math.floor(MOCK_STORAGE_CAP*.9))).toThrow('MOCK_QUOTA_DENIED');
}));
test('failed cleanup retains quota',()=>fixture(async l=>{
 const a=new MemoryMockMultipart();a.abort=async()=>{throw Error('ABORT_FAILED');};
 await expect(uploadMockMultipart({...opts(l,a),expectedSha256:'0'.repeat(64)})).rejects.toThrow('INTEGRITY_MISMATCH');
 expect(()=>l.reserve(Math.floor(MOCK_STORAGE_CAP*.9))).toThrow('MOCK_QUOTA_DENIED');
}));
