import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {canReserve} from './v11/quota-guard';

// Only synthetic policy; no claim of verified provider capacity.
export const MOCK_STORAGE_CAP=128*1024*1024;
export class BlompMockLedger {
 #db:DatabaseSync;
 constructor(path:string){
  this.#db=new DatabaseSync(path);
  this.#db.exec("PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS blomp_mock_upload(id TEXT PRIMARY KEY, bytes INTEGER NOT NULL CHECK(bytes>0), state TEXT NOT NULL CHECK(state IN ('reserved','committed','aborted','uncertain')))");
  this.#db.exec("PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS blomp_mock_journal(id TEXT PRIMARY KEY REFERENCES blomp_mock_upload(id), owner TEXT NOT NULL, phase TEXT NOT NULL CHECK(phase IN ('reserved','beginning','active','completing','committed','aborted','uncertain')), multipart_id TEXT)");
 }
 reserve(bytes:number, recoveryOwner?:string):string{
  if(recoveryOwner!==undefined&&!/^[a-f0-9-]{36}$/.test(recoveryOwner))throw Error('INVALID_OWNER');
  this.#db.exec('BEGIN IMMEDIATE');
  try{
   const used=Number(this.#db.prepare("SELECT COALESCE(SUM(bytes),0) AS n FROM blomp_mock_upload WHERE state!='aborted'").get()?.n);
   if(!canReserve({enabled:true,verified:true,recurring:true,zeroCost:true,hardStop:true,limit:MOCK_STORAGE_CAP,used,reserved:0,requested:bytes}))throw Error('MOCK_QUOTA_DENIED');
   const id=randomUUID();
   this.#db.prepare("INSERT INTO blomp_mock_upload VALUES(?,?,'reserved')").run(id,bytes);
   if(recoveryOwner!==undefined)this.#db.prepare("INSERT INTO blomp_mock_journal(id,owner,phase) VALUES(?,?,'reserved')").run(id,recoveryOwner);
   this.#db.exec('COMMIT');return id;
  }catch(e){this.#db.exec('ROLLBACK');throw e;}
 }
 finish(id:string,state:'committed'|'aborted'|'uncertain'){
  const r=this.#db.prepare("UPDATE blomp_mock_upload SET state=? WHERE id=? AND state='reserved' AND NOT EXISTS(SELECT 1 FROM blomp_mock_journal WHERE id=?)").run(state,id,id);
  if(Number(r.changes)!==1)throw Error('INVALID_RESERVATION_TRANSITION');
 }
 // Recovery operations are synchronous CAS transitions on the shared database.
 journal(id:string){return this.#db.prepare('SELECT id,owner,phase,multipart_id FROM blomp_mock_journal WHERE id=?').get(id);}
 pending(owner:string){return this.#db.prepare("SELECT id,owner,phase,multipart_id FROM blomp_mock_journal WHERE owner=? AND phase NOT IN ('committed','aborted')").all(owner);}
 advance(id:string,owner:string,from:string,to:'beginning'|'active'|'completing',multipartId?:string){
  if(!((from==='reserved'&&to==='beginning')||(from==='beginning'&&to==='active')||(from==='active'&&to==='completing')))throw Error('INVALID_PHASE');
  if(to==='active'&&multipartId!==id)throw Error('INVALID_MOCK_MULTIPART_ID');
  const r=this.#db.prepare("UPDATE blomp_mock_journal SET phase=?,multipart_id=COALESCE(?,multipart_id) WHERE id=? AND owner=? AND phase=? AND EXISTS(SELECT 1 FROM blomp_mock_upload WHERE id=? AND state='reserved')").run(to,multipartId??null,id,owner,from,id);
  if(Number(r.changes)!==1)throw Error('JOURNAL_CONFLICT');
 }
 settle(id:string,owner:string,from:string,to:'committed'|'aborted'|'uncertain'){
  if(to==='committed'&&from!=='completing'||to==='aborted'&&!['reserved','beginning','active','uncertain'].includes(from)||to==='uncertain'&&!['reserved','beginning','active','completing','uncertain'].includes(from))throw Error('INVALID_PHASE');
  this.#db.exec('BEGIN IMMEDIATE');
  try{
   const r=this.#db.prepare('UPDATE blomp_mock_journal SET phase=? WHERE id=? AND owner=? AND phase=?').run(to,id,owner,from);
   if(Number(r.changes)!==1)throw Error('JOURNAL_CONFLICT');
   const q=this.#db.prepare("UPDATE blomp_mock_upload SET state=? WHERE id=? AND state IN ('reserved','uncertain')").run(to,id);
   if(Number(q.changes)!==1)throw Error('INVALID_RESERVATION_TRANSITION');
   this.#db.exec('COMMIT');
  }catch(e){this.#db.exec('ROLLBACK');throw e;}
 }
 state(id:string){return this.#db.prepare('SELECT state FROM blomp_mock_upload WHERE id=?').get(id)?.state;}
 close(){this.#db.close();}
}
