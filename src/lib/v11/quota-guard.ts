export type Policy = {enabled:boolean; verified:boolean; recurring:boolean; zeroCost:boolean; hardStop:boolean; limit:number; used:number; reserved:number; requested:number};
// Pure preflight only. Production must reserve atomically on the server.
export function canReserve(p:Policy):boolean {
 return p.enabled === true && p.verified === true && p.recurring === true && p.zeroCost === true && p.hardStop === true && [p.limit,p.used,p.reserved,p.requested].every(Number.isSafeInteger) && p.limit > 0 && p.used >= 0 && p.reserved >= 0 && p.requested > 0 && p.used+p.reserved+p.requested <= Math.floor(p.limit*0.9);
}
