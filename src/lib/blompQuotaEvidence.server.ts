import {DatabaseSync} from 'node:sqlite';
import {createHmac,timingSafeEqual,randomUUID} from 'node:crypto';
import {canReserve} from './v11/quota-guard';

// Local contract rehearsal only. No provider trust anchor has been established.
// A fixture MAC proves local provenance, not provider authenticity.
export function requireLiveBlompQuota():never{throw Error('NO_TRUSTED_PROVIDER_QUOTA_SOURCE');}
export type FixtureEvidence={
 source:'local-fixture';account:string;bucket:string;credentialFingerprint:string;
 issuedAt:number;expiresAt:number;limit:number;used:number;
 freePlan:true;zeroRequestCost:true;zeroTransferCost:true;hardStop:true;
};
const canonical=(e:FixtureEvidence)=>JSON.stringify([e.source,e.account,e.bucket,e.credentialFingerprint,e.issuedAt,e.expiresAt,e.limit,e.used,e.freePlan,e.zeroRequestCost,e.zeroTransferCost,e.hardStop]);
export function signFixtureEvidence(e:FixtureEvidence,key:Uint8Array){return createHmac('sha256',key).update(canonical(e)).digest('hex');}
type Binding=Pick<FixtureEvidence,'account'|'bucket'|'credentialFingerprint'>;
export class FixtureQuotaLedger{
 #db:DatabaseSync;#key:Buffer;#binding:Binding;
 constructor(path:string,key:Uint8Array,binding:Binding){
  if(key.byteLength!==32||!binding.account||!binding.bucket||! /^[a-f0-9]{64}$/.test(binding.credentialFingerprint))throw Error('INVALID_FIXTURE_CONFIG');
  this.#key=Buffer.from(key);this.#binding={...binding};
  this.#db=new DatabaseSync(path);
  this.#db.exec("PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS fixture_quota_reservation(id TEXT PRIMARY KEY,account TEXT NOT NULL,bytes INTEGER NOT NULL CHECK(bytes>0),state TEXT NOT NULL CHECK(state IN ('reserved','committed','uncertain','aborted'))); CREATE TABLE IF NOT EXISTS fixture_quota_snapshot(account TEXT PRIMARY KEY,issued INTEGER NOT NULL,mac TEXT NOT NULL)");
 }
 reserve(e:FixtureEvidence,mac:string,bytes:number){
  this.#db.exec('BEGIN IMMEDIATE');
  try{
   const now=Date.now(),b=this.#binding;
   if(e.source!=='local-fixture'||e.account!==b.account||e.bucket!==b.bucket||e.credentialFingerprint!==b.credentialFingerprint||! /^[a-f0-9]{64}$/.test(mac)||!timingSafeEqual(Buffer.from(mac,'hex'),Buffer.from(signFixtureEvidence(e,this.#key),'hex')))throw Error('UNTRUSTED_FIXTURE_EVIDENCE');
   if(!Number.isSafeInteger(e.issuedAt)||!Number.isSafeInteger(e.expiresAt)||e.issuedAt>now||e.expiresAt<=now||e.expiresAt<=e.issuedAt||e.expiresAt-e.issuedAt>60000)throw Error('STALE_FIXTURE_EVIDENCE');
   const previous=this.#db.prepare('SELECT issued,mac FROM fixture_quota_snapshot WHERE account=?').get(b.account);
   if(previous&&(Number(previous.issued)>e.issuedAt||(Number(previous.issued)===e.issuedAt&&previous.mac!==mac)))throw Error('FIXTURE_ROLLBACK');
   const held=Number(this.#db.prepare("SELECT COALESCE(SUM(bytes),0) AS n FROM fixture_quota_reservation WHERE account=? AND state!='aborted'").get(b.account)?.n);
   if(!canReserve({enabled:e.freePlan,verified:true,recurring:e.freePlan,zeroCost:e.zeroRequestCost===true&&e.zeroTransferCost===true,hardStop:e.hardStop,limit:e.limit,used:e.used,reserved:held,requested:bytes}))throw Error('FIXTURE_QUOTA_DENIED');
   const id=randomUUID();
   this.#db.prepare("INSERT INTO fixture_quota_reservation VALUES(?,?,?,'reserved')").run(id,b.account,bytes);
   this.#db.prepare('INSERT INTO fixture_quota_snapshot VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET issued=excluded.issued,mac=excluded.mac').run(b.account,e.issuedAt,mac);
   this.#db.exec('COMMIT');return {mode:'local-fixture' as const,id};
  }catch(err){this.#db.exec('ROLLBACK');throw err;}
 }
 // No automatic release or remote reconciliation. Even expired reservations hold.
 finish(id:string,state:'committed'|'uncertain'){
  if(state!=='committed'&&state!=='uncertain')throw Error('INVALID_FIXTURE_TRANSITION');
  const r=this.#db.prepare("UPDATE fixture_quota_reservation SET state=? WHERE id=? AND account=? AND state='reserved'").run(state,id,this.#binding.account);
  if(Number(r.changes)!==1)throw Error('INVALID_FIXTURE_TRANSITION');
 }
 close(){this.#db.close();this.#key.fill(0);}
}
