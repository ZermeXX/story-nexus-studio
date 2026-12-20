import {test,expect} from 'bun:test';
import {checkPreparedStillBindings,projectPreparedStills,noStillMotionOverlap,STILL_LIMIT} from '../src/utils/histovivaPreparedStills';
import {validateRenderMedia} from '../src/utils/histovivaRenderMedia';
import {longDiskBudget} from '../deployment/histoviva-long-disk';
import type {AssetMetadata} from '../src/components/art/assetMetadata';
const h=(x:string)=>x.repeat(64);
const source={sourceType:'archival' as const,sourceUrl:'https://example.org/',author:'archive',license:'public domain',comment:'',reconstruction:false};
const parent={kind:'original',sha256:h('a'),provenance:source} as AssetMetadata;
const proxy={kind:'derivative',parentAssetId:'origin',sha256:h('b'),provenance:source,provenanceRevision:2} as AssetMetadata;
const meta={asset_id:'proxy',image_sha256:h('b'),parent_id:'origin',parent_sha256:h('a'),sha256:h('c'),bytes:1};
const catalog=[{id:'origin',metadata:parent},{id:'proxy',metadata:proxy}];
const shots=[{asset_id:'proxy',sha256:h('b'),provenance_revision:2}];
test('prepared still is bound to the existing derivative and verified original, not a new shot',()=>{
 expect(projectPreparedStills([meta])).toEqual([meta]);
 checkPreparedStillBindings([meta],catalog,shots);
 for(const wrong of [{...meta,parent_sha256:h('d')},{...meta,image_sha256:h('d')},{...meta,parent_id:'different'}])expect(()=>checkPreparedStillBindings([wrong],catalog,shots)).toThrow();
 expect(()=>checkPreparedStillBindings([meta],catalog,[{...shots[0],provenance_revision:3}])).toThrow();
 expect(()=>checkPreparedStillBindings([meta],catalog,[])).toThrow();
});
test('independent bounded render quota and no silent motion replacement',()=>{
 expect(()=>projectPreparedStills(Array.from({length:4},(_,i)=>({...meta,asset_id:'a'+i,bytes:32*1048576})))).toThrow();
 expect(()=>projectPreparedStills([meta,meta])).toThrow();
 expect(()=>noStillMotionOverlap([meta],[{asset_id:'proxy'}])).toThrow();
 const blob=new Blob(['a'],{type:'image/png'});validateRenderMedia({motion:[],stills:[{meta,file:blob,name:'x.png'}]});
 expect(()=>validateRenderMedia({motion:[],stills:[{meta,file:new Blob(['bad']),name:'x.png'}]})).toThrow();
 const base=longDiskBudget(28800,92000000,0),next=longDiskBudget(28800,92000000,0,STILL_LIMIT);
 expect(next.work-base.work).toBe(STILL_LIMIT);expect(next.output).toBe(base.output);
});
test('binary upload routes prepared PNG separately after music and rejects false size',async()=>{
 const {mkdtemp,readFile,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join}=await import('node:path');
 const {inputSizes,receiveInputs}=await import('../src/lib/histoviva-uhd.server');
 const {default:assert}=await import('node:assert/strict');
 const run=async(bytes:number)=>{
  const dir=await mkdtemp(join(tmpdir(),'nexus-still-input-'));
  try{
   const request={mode:'manual-long-4k-draft',audio_text_verified:false,production_ready:false,alignment_status:'unresolved',prepared_stills:[{...meta,bytes}],music_source:{source:'archive',rights_evidence:'license',sha256:h('9'),bytes:2,format:'mp3',gain:0.05,repeat:false}};
   const parts=[Buffer.from('{}'),Buffer.from(JSON.stringify(request)),Buffer.from('{}'),Buffer.from('wav'),Buffer.from('mu'),Buffer.from('x')],body=Buffer.concat(parts);
   async function* chunks(){yield body.subarray(0,9);yield body.subarray(9)}
   await receiveInputs(chunks(),dir,inputSizes(parts.map(p=>p.length).join(','),body.length));
   assert.equal((await readFile(join(dir,'prepared-0.png'))).toString(),'x');
   assert.equal((await readFile(join(dir,'music-source.bin'))).toString(),'mu');
  }finally{await rm(dir,{recursive:true,force:true})}
 };
 await run(1);await assert.rejects(run(2),/UHD still size mismatch/);
});
