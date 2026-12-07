import {test,expect} from 'bun:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {SqliteQuota} from '../src/lib/v11/sqlite-quota.server';
const r={id:'mock',enabled:true,verified:true,recurring:true,zeroCost:true,hardStop:true,daily:100,monthly:200};
test('persistent shared reservations across connections',()=>{const dir=mkdtempSync(join(tmpdir(),'quota-'));try{const p=join(dir,'q.sqlite');const a=new SqliteQuota(p,[r]),b=new SqliteQuota(p,[r]);const d=new Date('2026-12-01');try{expect(a.reserve('mock',60,d)).toBe(true);expect(b.reserve('mock',31,d)).toBe(false);expect(b.reserve('mock',30,d)).toBe(true);}finally{a.close();b.close();}const c=new SqliteQuota(p,[r]);try{expect(c.reserve('mock',1,d)).toBe(false);expect(c.reserve('mock',90,new Date('2026-12-02'))).toBe(true);expect(c.reserve('mock',1,new Date('2026-12-03'))).toBe(false);}finally{c.close();}}finally{rmSync(dir,{recursive:true,force:true});}});
