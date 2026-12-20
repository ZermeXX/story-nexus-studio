import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {loadPinnedRenderer} from '../deployment/histoviva-pinned-renderer';

test('standalone renderer rejects unpinned bytes, oversized files and relative paths',()=>{
 const dir=mkdtempSync(join(tmpdir(),'nexus-pinned-'));
 try{
  const altered=join(dir,'assemble_scenes.py');
  writeFileSync(altered,'print("unverified")');
  assert.throws(()=>loadPinnedRenderer(altered),/Renderer blob mismatch/);
  writeFileSync(altered,Buffer.alloc(1024*1024+1));
  assert.throws(()=>loadPinnedRenderer(altered),/Invalid pinned renderer location/);
  assert.throws(()=>loadPinnedRenderer('assemble_scenes.py'),/absolute/);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
