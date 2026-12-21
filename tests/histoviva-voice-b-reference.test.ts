import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readApprovedVoiceB} from '../src/lib/histoviva-vox.server';
test('missing and same-size substituted reference never pass Voice B gate',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'voice-b-test-'));
 try{
  await assert.rejects(readApprovedVoiceB(undefined),/VOICE_B_REFERENCE_REQUIRED/);
  await assert.rejects(readApprovedVoiceB('relative.wav'),/VOICE_B_REFERENCE_REQUIRED/);
  const file=join(dir,'unapproved.wav');await writeFile(file,Buffer.alloc(3517518));
  await assert.rejects(readApprovedVoiceB(file),/VOICE_B_REFERENCE_REQUIRED/);
  if(process.env.TEST_APPROVED_VOICE_B)assert.equal((await readApprovedVoiceB(process.env.TEST_APPROVED_VOICE_B)).length,3517518);
 }finally{await rm(dir,{recursive:true,force:true})}
});
