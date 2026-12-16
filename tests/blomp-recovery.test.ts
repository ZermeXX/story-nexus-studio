import {test,expect} from 'bun:test';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {BlompMockLedger,MOCK_STORAGE_CAP} from '../src/lib/blompMockLedger.server';
import {DurableMultipartMock,newRecoveryOwner,recoverStoppedMockOwner,uploadRecoverableMock,deadline} from '../src/lib/blompRecovery.server';
const secret='a'.repeat(64);
async function fixture(fn:(l:BlompMockLedger,a:DurableMultipartMock,q:string,p:string)=>Promise<void>){
 const dir=mkdtempSync(join(tmpdir(),'blomp-recovery-')),q=join(dir,'quota.sqlite'),p=join(dir,'parts.sqlite');
 const l=new BlompMockLedger(q),a=new DurableMultipartMock(p);
 try{await fn(l,a,q,p);}finally{a.close();l.close();rmSync(dir,{recursive:true,force:true});}
}
function child(args:string[],crash=false){
 return new Promise<string>((resolve,reject)=>{
  const c=spawn(process.execPath,['tests/fixtures/blomp-recovery-worker.ts',...args]);let out='',err='';
  const timer=setTimeout(()=>c.kill('SIGKILL'),10000);
  c.stdout.on('data',d=>out+=d);c.stderr.on('data',d=>err+=d);
  c.on('error',e=>{clearTimeout(timer);reject(e);});
  c.on('close',(code,signal)=>{clearTimeout(timer);if(crash?signal==='SIGKILL'&&!!out.trim():code===0)resolve(out.trim());else reject(Error(err+' code='+code+' signal='+signal));});
 });
}
const bytes=Buffer.alloc(5*1024*1024+3,7),sha=createHash('sha256').update(bytes).digest('hex');
async function* source(){for(let i=0;i<bytes.length;i+=65536)yield bytes.subarray(i,i+65536);}
function opts(l:BlompMockLedger,a:DurableMultipartMock,owner=newRecoveryOwner()){return {ledger:l,adapter:a,owner,header:'Bearer '+secret,secret,source:source(),size:bytes.length,expectedSha256:sha,signal:new AbortController().signal};}
test('recoverable multipart succeeds with durable receipt',()=>fixture(async(l,a)=>{
 const o=opts(l,a);expect(await uploadRecoverableMock(o)).toEqual({mode:'local-mock',bytes:bytes.length,sha256:sha});expect(l.pending(o.owner)).toEqual([]);
}));
test('four processes compete on same storage quota',()=>fixture(async(l,a,q,p)=>{
 const n=await Promise.all(Array.from({length:4},()=>child(['race',q,p])));expect(n.map(Number).reduce((x,y)=>x+y,0)).toBe(10);expect(()=>l.reserve(Math.ceil(MOCK_STORAGE_CAP*.09))).toThrow('MOCK_QUOTA_DENIED');
}),20000);
test('SIGKILL leaves journal and parts; reopen and idempotent cleanup',()=>fixture(async(l,a,q,p)=>{
 const owner=newRecoveryOwner(),id=await child(['crash',q,p,owner],true);
 const reopened=new BlompMockLedger(q),remote=new DurableMultipartMock(p);
 try{
  expect(reopened.journal(id)?.phase).toBe('active');expect(reopened.state(id)).toBe('reserved');expect(remote.partCount(id)).toBe(1);
  await expect(recoverStoppedMockOwner(reopened,remote,owner,false)).rejects.toThrow('OWNER_NOT_CONFIRMED_STOPPED');
  await recoverStoppedMockOwner(reopened,remote,owner,true);await recoverStoppedMockOwner(reopened,remote,owner,true);
  expect(reopened.state(id)).toBe('aborted');expect(remote.partCount(id)).toBe(0);expect(()=>reopened.reserve(Math.floor(MOCK_STORAGE_CAP*.9))).not.toThrow();
 }finally{remote.close();reopened.close();}
}),20000);
test('crash before journal records begin is cleaned and fenced',()=>fixture(async(l,a)=>{
 const owner=newRecoveryOwner(),id=l.reserve(100,owner);l.advance(id,owner,'reserved','beginning');await a.begin(id);
 await recoverStoppedMockOwner(l,a,owner,true);expect(l.state(id)).toBe('aborted');await expect(a.begin(id)).rejects.toThrow();
}));
test('unknown completion retains quota across recovery',()=>fixture(async(l,a)=>{
 const owner=newRecoveryOwner(),id=l.reserve(Math.floor(MOCK_STORAGE_CAP*.9),owner);
 l.advance(id,owner,'reserved','beginning');await a.begin(id);l.advance(id,owner,'beginning','active',id);l.advance(id,owner,'active','completing');
 await recoverStoppedMockOwner(l,a,owner,true);await recoverStoppedMockOwner(l,a,owner,true);
 expect(l.state(id)).toBe('uncertain');expect(()=>l.reserve(1)).toThrow('MOCK_QUOTA_DENIED');
}));
test('stalled input times out and holds reservation',()=>fixture(async(l,a)=>{
 const o=opts(l,a);const stalled={ [Symbol.asyncIterator](){return {next:()=>new Promise<IteratorResult<Uint8Array>>(()=>{})};}};
 await expect(uploadRecoverableMock({...o,source:stalled,timeoutMs:20})).rejects.toThrow('MOCK_IO_TIMEOUT');
 expect(l.pending(o.owner)[0]?.phase).toBe('uncertain');expect(()=>l.reserve(Math.floor(MOCK_STORAGE_CAP*.9))).toThrow('MOCK_QUOTA_DENIED');
}));
test('failed recovery cleanup holds quota',()=>fixture(async(l,a)=>{
 const owner=newRecoveryOwner(),id=l.reserve(100,owner);a.abort=async()=>{throw Error('FAIL');};
 await recoverStoppedMockOwner(l,a,owner,true);expect(l.state(id)).toBe('uncertain');expect(()=>l.reserve(Math.floor(MOCK_STORAGE_CAP*.9))).toThrow('MOCK_QUOTA_DENIED');
}));
test('legacy finish cannot bypass recovery journal',()=>fixture(async(l,a)=>{
 const owner=newRecoveryOwner(),id=l.reserve(100,owner);expect(()=>l.finish(id,'aborted')).toThrow('INVALID_RESERVATION_TRANSITION');expect(l.state(id)).toBe('reserved');
}));
