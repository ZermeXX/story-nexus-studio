import { describe, expect, test } from 'bun:test';
import { cloudOutputInputs } from '../src/utils/cloudOutput';
describe('cloud output dispatch', () => {
  test('Drive retains legacy payload', () => expect(cloudOutputInputs('drive','../ignored')).toEqual({}));
  test('Blomp sends only routing inputs', () => expect(cloudOutputInputs('blomp','bucket/Histoviva/Exports')).toEqual({output_provider:'blomp',output_path:'bucket/Histoviva/Exports',output_required_bytes:'0'}));
  test('reject unsafe or missing paths', () => { for (const path of ['', 'bucket', '/bucket/folder','bucket/../folder','bucket//folder','bucket:folder','bucket/ folder','bucket/folder\n']) expect(()=>cloudOutputInputs('blomp',path)).toThrow(); });
});
