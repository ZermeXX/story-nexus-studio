import {test,expect} from 'bun:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {request} from 'node:http';
import {BlompMockLedger,MOCK_STORAGE_CAP} from '../src/lib/blompMockLedger.server';
import {DurableMultipartMock,recoverStoppedMockOwner} from '../src/lib/blompRecovery.server';
import {startBlompLoopbackMock} from '../src/lib/blompLoopback.server';
async function fixture(fn: (s:Awaited<ReturnType<typeof startBlompLoopbackMock>>,l:BlompMockLedger,a:DurableMultipartMock)=>Promise<void>){
 const dir=mkdtempSync(join(tmpdir(),'blomp-http-')),l=new BlompMockLedger(join(dir,'q')),a=new DurableMultipartMock(join(dir,'p'));
 const s=await startBlompLoopbackMock({ledger:l,adapter:a,html:'',script:''});
 try{await fn(s,l,a);}finally{await s.close();a.close();l.close();rmSync(dir,{recursive:true,force:true});}
}
const bytes=Buffer.alloc(5*1024*1024+3,7),hash=createHash('sha256').update(bytes).digest('hex');
function headers(s:Awaited<ReturnType<typeof startBlompLoopbackMock>>,sha=hash){return {'Origin':s.origin,'Cookie':'blomp_test_session='+s.session,'Content-Type':'application/octet-stream','X-Blomp-Test':'1','X-Content-SHA256':sha};}
test('HTTP multipart receipt and persistent quota',()=>fixture(async(s,l)=>{
 const r=await fetch(s.origin+'/test/blomp-upload',{method:'POST',headers:headers(s),body:bytes});
 expect(r.status).toBe(200);expect(await r.json()).toEqual({mode:'local-mock',bytes:bytes.length,sha256:hash});expect(l.pending(s.owner)).toEqual([]);
 expect(()=>l.reserve(Math.floor(MOCK_STORAGE_CAP*.9))).toThrow('MOCK_QUOTA_DENIED');
}));
test('HTTP missing session and foreign origin denied before reserve',()=>fixture(async(s,l)=>{
 for(const h of [{...headers(s),Cookie:''},{...headers(s),Origin:'http://example.invalid'}]){
  expect((await fetch(s.origin+'/test/blomp-upload',{method:'POST',headers:h,body:bytes})).status).toBe(403);
 }
 expect(l.pending(s.owner)).toEqual([]);expect(l.reserve(Math.floor(MOCK_STORAGE_CAP*.9))).toBeTruthy();
}));
test('HTTP mismatched hash does not consume quota',()=>fixture(async(s,l)=>{
 expect((await fetch(s.origin+'/test/blomp-upload',{method:'POST',headers:headers(s,'0'.repeat(64)),body:bytes})).status).toBe(422);
 expect(l.reserve(Math.floor(MOCK_STORAGE_CAP*.9))).toBeTruthy();
}));
test('HTTP disconnect followed by stopped-owner cleanup holds uncertain bytes',()=>fixture(async(s,l,a)=>{
 const req=request(s.origin+'/test/blomp-upload',{method:'POST',headers:{...headers(s),'Content-Length':bytes.length}});
 req.on('error',()=>{});req.write(bytes.subarray(0,1024));
 for(let i=0;i<100&&!l.pending(s.owner).length;i++)await new Promise(r=>setTimeout(r,10));
 expect(l.pending(s.owner).length).toBe(1);
 const id=String(l.pending(s.owner)[0].id);
 req.destroy();
 await s.close();
 await recoverStoppedMockOwner(l,a,s.owner,true);
 for(const row of l.pending(s.owner))expect(row.phase).toBe('uncertain');
 const final=l.state(id);expect(['aborted','uncertain']).toContain(final);
 if(final==='aborted'){expect(a.inspect(id)?.state).toBe('aborted');expect(a.partCount(id)).toBe(0);expect(l.reserve(Math.floor(MOCK_STORAGE_CAP*.9))).toBeTruthy();}
 else{expect(()=>l.reserve(Math.floor(MOCK_STORAGE_CAP*.9))).toThrow('MOCK_QUOTA_DENIED');}
}),10000);
