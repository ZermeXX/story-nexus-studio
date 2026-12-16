import {test,expect} from 'bun:test';
import {createLocalUploadMock,sha256,verifyReceipt,MOCK_CHUNK} from '../src/lib/blompUploadMock';
test('local ZIP bytes and monotonic byte progress',async()=>{
 const file=new Blob([new Uint8Array(MOCK_CHUNK+7).fill(42)],{type:'application/zip'});
 const progress:number[]=[];
 const result=await createLocalUploadMock().upload(file,new AbortController().signal,n=>progress.push(n));
 expect(progress).toEqual([MOCK_CHUNK,MOCK_CHUNK+7]);
 expect(result.mode).toBe('local-mock');
 expect(()=>verifyReceipt(result,file.size,result.sha256)).not.toThrow();
 expect(result.sha256).toBe(await sha256(file));
});
test('quota fails closed and accounts cumulative bytes',async()=>{
 const t=createLocalUploadMock(100),s=new AbortController().signal;
 await t.upload(new Blob([new Uint8Array(80)]),s,()=>{});
 await expect(t.upload(new Blob([new Uint8Array(11)]),s,()=>{})).rejects.toThrow('LOCAL_MOCK_QUOTA_EXCEEDED');
});
test('concurrent reservations cannot exceed cap',async()=>{
 const t=createLocalUploadMock(100),s=new AbortController().signal;
 const a=t.upload(new Blob([new Uint8Array(60)]),s,()=>{});
 await expect(t.upload(new Blob([new Uint8Array(40)]),s,()=>{})).rejects.toThrow('LOCAL_MOCK_QUOTA_EXCEEDED');
 await a;
});
test('abort releases reservation and cannot produce success',async()=>{
 const t=createLocalUploadMock(100),c=new AbortController(),f=new Blob([new Uint8Array(80)]);
 await expect(t.upload(f,c.signal,()=>c.abort())).rejects.toThrow();
 expect((await t.upload(f,new AbortController().signal,()=>{})).bytes).toBe(80);
});
test('integrity mismatch and empty input rejected',async()=>{
 expect(()=>verifyReceipt({mode:'local-mock',bytes:1,sha256:'wrong'},1,'expected')).toThrow('INTEGRITY_MISMATCH');
 await expect(createLocalUploadMock().upload(new Blob([]),new AbortController().signal,()=>{})).rejects.toThrow('LOCAL_MOCK_QUOTA_EXCEEDED');
});
