import {test,expect} from 'bun:test';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {SqliteQuota} from '../src/lib/v11/sqlite-quota.server';
import {mockRoute,runMock} from '../src/lib/v11/mock-gateway.server';
test('four independent processes share atomic quota',async()=>{const dir=mkdtempSync(join(tmpdir(),'nexus-multi-'));const p=join(dir,'q.sqlite');try{new SqliteQuota(p,[mockRoute]).close();const counts=await Promise.all(Array.from({length:4},()=>new Promise<number>((resolve,reject)=>{const c=spawn(process.execPath,['tests/fixtures/v11-quota-worker.ts',p]);let out='',err='';c.stdout.on('data',d=>out+=d);c.stderr.on('data',d=>err+=d);c.on('error',reject);c.on('close',code=>code===0?resolve(Number(out.trim())):reject(Error(err)));})));expect(counts.reduce((a,b)=>a+b,0)).toBe(90);}finally{rmSync(dir,{recursive:true,force:true});}},20000);
test('mock consumes quota without network',()=>{const q=new SqliteQuota(':memory:',[mockRoute]);try{for(let i=0;i<90;i++)expect(runMock(q).status).toBe(200);expect(runMock(q).status).toBe(429);}finally{q.close();}});
