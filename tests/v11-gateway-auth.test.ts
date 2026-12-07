import {test,expect} from 'bun:test';
import {authorized} from '../src/lib/v11/gateway-auth.server';
test('fail closed and exact bearer',()=>{const key='a'.repeat(64);expect(authorized('Bearer '+key,key)).toBe(true);expect(authorized('Bearer '+key,undefined)).toBe(false);expect(authorized('Bearer x','x')).toBe(false);expect(authorized('Bearer '+'b'.repeat(64),key)).toBe(false);expect(authorized(undefined,key)).toBe(false);});
