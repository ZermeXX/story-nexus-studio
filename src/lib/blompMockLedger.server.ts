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
 }
 reserve(bytes:number):string{
  this.#db.exec('BEGIN IMMEDIATE');
  try{
   const used=Number(this.#db.prepare("SELECT COALESCE(SUM(bytes),0) AS n FROM blomp_mock_upload WHERE state!='aborted'").get()?.n);
   if(!canReserve({enabled:true,verified:true,recurring:true,zeroCost:true,hardStop:true,limit:MOCK_STORAGE_CAP,used,reserved:0,requested:bytes}))throw Error('MOCK_QUOTA_DENIED');
   const id=randomUUID();
   this.#db.prepare("INSERT INTO blomp_mock_upload VALUES(?,?,'reserved')").run(id,bytes);
   this.#db.exec('COMMIT');return id;
  }catch(e){this.#db.exec('ROLLBACK');throw e;}
 }
 finish(id:string,state:'committed'|'aborted'|'uncertain'){
  const r=this.#db.prepare("UPDATE blomp_mock_upload SET state=? WHERE id=? AND state='reserved'").run(state,id);
  if(Number(r.changes)!==1)throw Error('INVALID_RESERVATION_TRANSITION');
 }
 state(id:string){return this.#db.prepare('SELECT state FROM blomp_mock_upload WHERE id=?').get(id)?.state;}
 close(){this.#db.close();}
}
