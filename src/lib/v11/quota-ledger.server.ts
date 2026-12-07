import {canReserve} from './quota-guard';
export type VerifiedRoute = Readonly<{id:string; enabled:boolean; verified:boolean; recurring:boolean; zeroCost:boolean; hardStop:boolean; daily:number; monthly:number}>;
// Single-process reference ledger. No production transport is connected.
export class QuotaLedger {
 #routes=new Map<string,VerifiedRoute>(); #used=new Map<string,number>();
 constructor(routes:readonly VerifiedRoute[]=[]){for(const r of routes){if(this.#routes.has(r.id))throw new Error('Duplicate route');this.#routes.set(r.id,Object.freeze({...r}));}}
 reserve(id:string,units:number,now:Date=new Date()):boolean{
 const r=this.#routes.get(id);if(!r||!Number.isFinite(now.getTime()))return false;
 const day=now.toISOString().slice(0,10),month=day.slice(0,7);const keys=[JSON.stringify([id,day]),JSON.stringify([id,month])];const used=keys.map(k=>this.#used.get(k)??0);
 if(![r.daily,r.monthly].every((limit,i)=>canReserve({...r,limit,used:used[i],reserved:0,requested:units})))return false;
 // Charge pessimistically before dispatch; no automatic refund on uncertain outcome.
 keys.forEach((k,i)=>this.#used.set(k,used[i]+units));return true;
 }
}
