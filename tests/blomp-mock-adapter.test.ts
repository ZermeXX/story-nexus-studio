import {test,expect} from 'bun:test';
import {simulateBlomp} from '../src/lib/blompMockAdapter';
test('read simulation does not verify writes',()=>{const x=simulateBlomp('read_only',false,0);expect(x.synthetic).toBe(true);expect(x.result.writeVerified).toBe(false);expect(x.capacitySufficient).toBe(false);});
test('write simulation requires consent and cannot verify capacity',()=>{expect(()=>simulateBlomp('write_probe',false,0)).toThrow();const x=simulateBlomp('write_probe',true,1);expect(x.synthetic).toBe(true);expect(x.result.state).toBe('probe_verified');expect(x.capacitySufficient).toBe(false);});
