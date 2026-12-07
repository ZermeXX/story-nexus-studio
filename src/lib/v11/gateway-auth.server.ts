import {timingSafeEqual} from 'node:crypto';
export function authorized(header:string|undefined,secret:string|undefined):boolean{
 if(!secret||! /^[a-f0-9]{64}$/i.test(secret)||!header)return false;
 const a=Buffer.from(header),b=Buffer.from('Bearer '+secret);
 return a.length===b.length&&timingSafeEqual(a,b);
}
