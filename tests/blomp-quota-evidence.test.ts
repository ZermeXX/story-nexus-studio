import {test,expect} from 'bun:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {FixtureQuotaLedger,signFixtureEvidence,requireLiveBlompQuota,type FixtureEvidence} from '../src/lib/blompQuotaEvidence.server';
const key=Buffer.alloc(32,7),binding={account:'fixture-account',bucket:'fixture-bucket',credentialFingerprint:'a'.repeat(64)};
function evidence():FixtureEvidence{const now=Date.now();return {source:'local-fixture',...binding,issuedAt:now-100,expiresAt:now+30000,limit:1000,used:100,freePlan:true,zeroRequestCost:true,zeroTransferCost:true,hardStop:true};}
function fixture(fn:(a:FixtureQuotaLedger,b:FixtureQuotaLedger)=>void){const dir=mkdtempSync(join(tmpdir(),'blomp-evidence-')),p=join(dir,'quota');const a=new FixtureQuotaLedger(p,key,binding),b=new FixtureQuotaLedger(p,key,binding);try{fn(a,b);}finally{a.close();b.close();rmSync(dir,{recursive:true,force:true});}}
test('live evidence source unconditionally denied',()=>expect(()=>requireLiveBlompQuota()).toThrow('NO_TRUSTED_PROVIDER_QUOTA_SOURCE'));
test('fixture MAC and account credential binding',()=>fixture(a=>{const e=evidence(),mac=signFixtureEvidence(e,key);expect(()=>a.reserve({...e,used:0},mac,1)).toThrow('UNTRUSTED_FIXTURE_EVIDENCE');for(const changed of [{...e,account:'other'},{...e,bucket:'other'},{...e,credentialFingerprint:'b'.repeat(64)}])expect(()=>a.reserve(changed,signFixtureEvidence(changed,key),1)).toThrow('UNTRUSTED_FIXTURE_EVIDENCE');}));
test('expired and future evidence rejected',()=>fixture(a=>{const e=evidence();for(const v of [{...e,issuedAt:Date.now()-2000,expiresAt:Date.now()-1000},{...e,issuedAt:Date.now()+10000},{...e,expiresAt:Date.now()+120000}])expect(()=>a.reserve(v,signFixtureEvidence(v,key),1)).toThrow('STALE_FIXTURE_EVIDENCE');}));
test('zero cost and hard stop mandatory',()=>fixture(a=>{const e=evidence();for(const flag of ['freePlan','zeroRequestCost','zeroTransferCost','hardStop'] as const){const v={...e,[flag]:false} as unknown as FixtureEvidence;expect(()=>a.reserve(v,signFixtureEvidence(v,key),1)).toThrow('FIXTURE_QUOTA_DENIED');}}));
test('shared persistent reservation and uncertain hold',()=>fixture((a,b)=>{const e=evidence(),mac=signFixtureEvidence(e,key);const r=a.reserve(e,mac,800);expect(r.mode).toBe('local-fixture');a.finish(r.id,'uncertain');expect(()=>b.reserve(e,mac,1)).toThrow('FIXTURE_QUOTA_DENIED');expect(()=>b.finish(r.id,'committed')).toThrow('INVALID_FIXTURE_TRANSITION');}));
test('snapshot rollback and same timestamp alteration denied',()=>fixture((a,b)=>{const e=evidence();a.reserve(e,signFixtureEvidence(e,key),1);for(const v of [{...e,issuedAt:e.issuedAt-1},{...e,used:0}])expect(()=>b.reserve(v,signFixtureEvidence(v,key),1)).toThrow('FIXTURE_ROLLBACK');}));
