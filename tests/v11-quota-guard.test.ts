import {test,expect} from 'bun:test';
import {canReserve} from '../src/lib/v11/quota-guard';
import {providerRegistry} from '../src/lib/v11/provider-registry';
const p={enabled:true,verified:true,recurring:true,zeroCost:true,hardStop:true,limit:100,used:80,reserved:5,requested:5};
test('all candidates disabled and unique',()=>{expect(providerRegistry.every(x=>!x.enabled)).toBe(true);expect(new Set(providerRegistry.map(x=>x.provider_id)).size).toBe(providerRegistry.length)});
test('reserve boundary',()=>{expect(canReserve(p)).toBe(true);expect(canReserve({...p,requested:6})).toBe(false)});
test('fail closed',()=>{for(const k of ['enabled','verified','recurring','zeroCost','hardStop'] as const)expect(canReserve({...p,[k]:false})).toBe(false);for(const n of [NaN,Infinity,-1,0,1.5])expect(canReserve({...p,requested:n})).toBe(false)});
