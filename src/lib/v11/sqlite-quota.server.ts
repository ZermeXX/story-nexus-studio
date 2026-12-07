import {DatabaseSync} from 'node:sqlite';
import {canReserve} from './quota-guard';
import type {VerifiedRoute} from './quota-ledger.server';
export class SqliteQuota {
 private db:DatabaseSync;
 private routes:Map<string,VerifiedRoute>;
 constructor(path:string,routes:readonly VerifiedRoute[]=[]){
 this.routes=new Map(routes.map(r=>[r.id,Object.freeze({...r})]));
 this.db=new DatabaseSync(path);
 this.db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS usage(route TEXT, period TEXT, units INTEGER NOT NULL, PRIMARY KEY(route,period)); CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY, route TEXT NOT NULL, at TEXT NOT NULL, units INTEGER NOT NULL, decision TEXT NOT NULL);');
 }
 reserve(id:string,units:number,now=new Date()):boolean{
 const r=this.routes.get(id); if(!r||!Number.isSafeInteger(units)||units<=0||!Number.isFinite(now.getTime()))return false;
 const at=now.toISOString(), periods=[at.slice(0,10),at.slice(0,7)];
 this.db.exec('BEGIN IMMEDIATE');
 try{
 const get=this.db.prepare('SELECT units FROM usage WHERE route=? AND period=?');
 const allowed=[r.daily,r.monthly].every((limit,i)=>canReserve({...r,limit,used:Number(get.get(id,periods[i])?.units??0),reserved:0,requested:units}));
 if(allowed){const add=this.db.prepare('INSERT INTO usage VALUES(?,?,?) ON CONFLICT(route,period) DO UPDATE SET units=units+excluded.units');for(const p of periods)add.run(id,p,units);}
 this.db.prepare('INSERT INTO audit(route,at,units,decision) VALUES(?,?,?,?)').run(id,at,units,allowed?'reserved':'denied');
 this.db.exec('COMMIT');return allowed;
 }catch(e){this.db.exec('ROLLBACK');throw e;}
 }
 recordBlocked(){this.db.prepare('INSERT INTO audit(route,at,units,decision) VALUES(?,?,?,?)').run('api',new Date().toISOString(),0,'blocked');}
 close(){this.db.close();}
}
