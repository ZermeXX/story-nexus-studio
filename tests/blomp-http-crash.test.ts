import {test,expect} from 'bun:test';
import {spawn} from 'node:child_process';
import {request} from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {BlompMockLedger,MOCK_STORAGE_CAP} from '../src/lib/blompMockLedger.server';
import {DurableMultipartMock,newRecoveryOwner,recoverStoppedMockOwner} from '../src/lib/blompRecovery.server';
test('HTTP server SIGKILL retains reservation then verified cleanup',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'blomp-http-crash-')),q=join(dir,'q'),p=join(dir,'p'),owner=newRecoveryOwner();
 const l=new BlompMockLedger(q),a=new DurableMultipartMock(p);
 const c=spawn(process.execPath,['tests/fixtures/blomp-http-crash-worker.ts',q,p,owner]);
 const closed=new Promise<string|null>(resolve=>c.once('close',(_,sig)=>resolve(sig)));
 let req:ReturnType<typeof request>|undefined;
 try{
  const config=await new Promise<{origin:string;session:string}>((resolve,reject)=>{
   let out='';const timer=setTimeout(()=>reject(Error('START_TIMEOUT')),5000);
   c.stdout.on('data',d=>{out+=d;if(out.includes('\n')){clearTimeout(timer);try{resolve(JSON.parse(out.trim()));}catch(e){reject(e);}}});
   c.once('error',e=>{clearTimeout(timer);reject(e);});c.once('close',()=>{clearTimeout(timer);reject(Error('EARLY_EXIT'));});
  });
  req=request(config.origin+'/test/blomp-upload',{method:'POST',headers:{Origin:config.origin,Cookie:'blomp_test_session='+config.session,'Content-Type':'application/octet-stream','Content-Length':6*1024*1024,'X-Blomp-Test':'1','X-Content-SHA256':'0'.repeat(64)}});
  req.on('error',()=>{});req.write(Buffer.alloc(5*1024*1024));
  let id='';
  for(let i=0;i<80;i++){id=String(l.pending(owner)[0]?.id??'');if(id&&a.partCount(id)===1)break;await new Promise(r=>setTimeout(r,10));}
  expect(id).not.toBe('');expect(a.partCount(id)).toBe(1);expect(l.state(id)).toBe('reserved');
  c.kill('SIGKILL');expect(await closed).toBe('SIGKILL');
  await recoverStoppedMockOwner(l,a,owner,true);await recoverStoppedMockOwner(l,a,owner,true);
  expect(l.state(id)).toBe('aborted');expect(a.partCount(id)).toBe(0);expect(l.reserve(Math.floor(MOCK_STORAGE_CAP*.9))).toBeTruthy();
 }finally{req?.destroy();c.kill('SIGKILL');await closed;a.close();l.close();rmSync(dir,{recursive:true,force:true});}
},15000);
