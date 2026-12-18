import {describe,test,expect} from 'bun:test';
import {projectLongMotion} from '../deployment/histoviva-long-motion';
const range={shot_id:'s1',asset_id:'a1',image_sha256:'a'.repeat(64)};
const motion={...range,sha256:'b'.repeat(64),bytes:100,mode:'repeat-per-piece',source:'local test',rights_evidence:'test only'};
describe('explicit bounded long motion',()=>{
 test('old static request remains unchanged',()=>expect(projectLongMotion(undefined,[range])).toBeUndefined());
 test('valid local motion binding',()=>expect(projectLongMotion([motion],[range])).toEqual([motion]));
 test('reject stale, duplicate, arbitrary path, oversized or implicit repeat',()=>{
  for(const bad of [[motion,motion],[{...motion,asset_id:'other'}],[{...motion,image_sha256:'c'.repeat(64)}],[{...motion,path:'/tmp/arbitrary'}],[{...motion,bytes:64*1024*1024+1}],[{...motion,mode:'native'}],[{...motion,rights_evidence:''}]])expect(()=>projectLongMotion(bad,[range])).toThrow();
 });
});
