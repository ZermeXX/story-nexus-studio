import {test,expect} from 'bun:test';
import {containRegion,parseUhdRecipes} from '../src/utils/histovivaUhdArt';
const entry={proxy:'S.jpg',parent:'original.jpg',proxy_sha256:'a'.repeat(64),parent_sha256:'b'.repeat(64),title:'The Rosetta Stone',caption:'Archive',credit:'Public domain',crop:[0.2,0.3,0.5,0.6]};
test('preparation fits portrait and widescreen without independent axis scaling',()=>{
 for(const [w,h] of [[2968,3882],[3840,2560],[1290,600]]){
  const r=containRegion(w,h,3648,1728);
  expect(Math.abs(r.width/r.height-w/h)).toBeLessThan(1e-10);
  expect(r.width).toBeLessThanOrEqual(3648);expect(r.height).toBeLessThanOrEqual(1728);
 }
});
test('recipe preserves exact proxy and original identity and refuses unsafe or incomplete geometry',()=>{
 expect(parseUhdRecipes([entry])).toEqual([entry]);
 for(const invalid of [{...entry,proxy:'../x.jpg'},{...entry,parent_sha256:'fake'},{...entry,crop:[0.8,0.2,0.5,0.6]}, {...entry,crop:[0,0,0,1]}])expect(()=>parseUhdRecipes([invalid])).toThrow();
 expect(()=>parseUhdRecipes([entry,entry])).toThrow();
});
