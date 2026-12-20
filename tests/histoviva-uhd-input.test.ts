import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {inputSizes,receiveInputs} from '../src/lib/histoviva-uhd.server';

test('reject missing, excess and oversized UHD parts',()=>{
 for(const header of ['1,2,3','0,2,3,4','1,1,1,1','1,2,3,4,5','1,-1,6,4'])assert.throws(()=>inputSizes(header,10));
 assert.throws(()=>inputSizes('1,2,3,190000000',190000006));
});
test('stream input sections across arbitrary boundaries and reject incomplete or synthetic requests',async()=>{
 const request={mode:'manual-long-4k-draft',audio_text_verified:false,production_ready:false,alignment_status:'unresolved'};
 async function receive(mode:string,change:number){
  const dir=await mkdtemp(join(tmpdir(),'nexus-input-'));
  try{
   const parts=[Buffer.from('{}'),Buffer.from(JSON.stringify({...request,mode})),Buffer.from('[]'),Buffer.from([255,1,3,0,9])];
   const body=Buffer.concat(parts);
   async function *chunks(){
    yield body.subarray(0,3);
    yield body.subarray(3,-3);
    yield body.subarray(-3,body.length+change);
    if(change>0)yield Buffer.from([0]);
   }
   const {paths}=await receiveInputs(chunks(),dir,inputSizes(parts.map(p=>p.length).join(','),body.length));
   for(const [i,path] of paths.entries())assert.deepEqual(await readFile(path),parts[i]);
  }finally{await rm(dir,{recursive:true,force:true})}
 }
 await receive(request.mode,0);
 await assert.rejects(receive(request.mode,-1),/Incomplete/);
 await assert.rejects(receive(request.mode,1),/Trailing/);
 await assert.rejects(receive('synthetic-long-4k-pilot',0),/Invalid mode/);
});
