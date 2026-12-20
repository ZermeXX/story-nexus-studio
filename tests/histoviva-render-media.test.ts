import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {inputSizes,receiveInputs} from '../src/lib/histoviva-uhd.server';
import {projectMusic,validateRenderMedia} from '../src/utils/histovivaRenderMedia';
import {verifyLongMusic,mixedMasterArgs} from '../deployment/histoviva-long-music';
import {execFileSync} from 'node:child_process';
const sha=(v:Buffer)=>createHash('sha256').update(v).digest('hex');
const music=(data:Buffer)=>({sha256:sha(data),bytes:data.length,source:'Original fixture',rights_evidence:'Original test tone',format:'wav' as const,gain:.08,repeat:false});
test('transport only accepts declared companion bytes and assigns deterministic names',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'nexus-media-test-'));
 try{
  const clip=Buffer.from([9,8,7]),song=Buffer.from([1,2,3,4]),desc=music(song);
  const request={mode:'manual-long-4k-draft',production_ready:false,audio_text_verified:false,alignment_status:'unresolved',motion_sources:[{bytes:clip.length}],music_source:desc};
  const parts=[Buffer.from('{}'),Buffer.from(JSON.stringify(request)),Buffer.from('{}'),Buffer.from([5]),clip,song];
  const body=Buffer.concat(parts);
  async function* chunks(){for(let i=0;i<body.length;i+=13)yield body.subarray(i,i+13)}
  await receiveInputs(chunks(),dir,inputSizes(parts.map(p=>p.length).join(','),body.length));
  assert.deepEqual(await readFile(join(dir,'motion-0.mp4')),clip);
  assert.deepEqual(await readFile(join(dir,'music-source.bin')),song);
  assert.throws(()=>projectMusic({...desc,gain:1}));
  assert.throws(()=>projectMusic({...desc,rights_evidence:''}));
  assert.throws(()=>validateRenderMedia({music:{meta:desc,file:new Blob([new Uint8Array([0])]),name:'a.wav'},motion:[]}));
  assert.throws(()=>inputSizes('1,1,1,1,'+String(65*1048576),65*1048576+4));
 }finally{await rm(dir,{recursive:true,force:true})}
});
test('music decoder and mix use exact master clock, preserve two channels and reject changed bytes',async()=>{
 // Audio-only unit/integration check. No video or film output is created.
 const dir=await mkdtemp(join(tmpdir(),'nexus-mix-test-'));
 try{
  const source=join(dir,'music-source.bin'),voice=join(dir,'voice.wav'),copy=join(dir,'assets');
  await import('node:fs/promises').then(fs=>fs.mkdir(copy));
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=1.5','-c:a','pcm_s16le','-f','wav',source]);
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','sine=frequency=1000:sample_rate=48000:duration=2','-c:a','pcm_s16le',voice]);
  const bytes=await readFile(source),desc=music(bytes),path=join(dir,'boundaries.json');
  const pcm=await verifyLongMusic(desc,path,copy);assert.ok(pcm);assert.equal(pcm.samples,72000);
  for(const repeat of [false,true]){
   const args=mixedMasterArgs(voice,60,{...desc,repeat},pcm),index=args.indexOf('-filter_complex');
   const raw=execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','anullsrc=r=48000:cl=mono',...args.slice(0,index+2),'-map','[mix]','-c:a','pcm_s16le','-f','s16le','-'],{maxBuffer:500000});
   assert.equal(raw.length,2*48000*2*2);
   let peak=0;for(let i=0;i<raw.length;i+=2)peak=Math.max(peak,Math.abs(raw.readInt16LE(i)));
   assert.ok(peak>1000&&peak<32767);
  }
  await writeFile(source,Buffer.alloc(bytes.length));
  await assert.rejects(verifyLongMusic(desc,path),/integrity mismatch/);
 }finally{await rm(dir,{recursive:true,force:true})}
});
