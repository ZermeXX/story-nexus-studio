import {test,expect} from 'bun:test';
import {checkDraftFreshness} from '../src/utils/histovivaDraftFreshness';
test('draft freshness accepts only matching current snapshot',async()=>{expect(await checkDraftFreshness(async()=>({rev:2}),s=>s.rev===2)).toBe(true);expect(await checkDraftFreshness(async()=>({rev:3}),s=>s.rev===2)).toBe(false);expect(await checkDraftFreshness(async()=>null,s=>s!==null)).toBe(false)});
test('draft freshness fails closed on storage rejection, predicate error and timeout',async()=>{expect(await checkDraftFreshness(async()=>{throw Error('closed')},()=>true)).toBe(false);expect(await checkDraftFreshness(async()=>1,()=>{throw Error('invalid')})).toBe(false);expect(await checkDraftFreshness(()=>new Promise(()=>{}),()=>true,10)).toBe(false)});
