import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {longDiskBudget,assertLongDisk,UHD_FRAME_BYTES} from '../deployment/histoviva-long-disk';
import {relayFrames,checkedChild} from '../deployment/histoviva-long-stream';
import {spawn} from 'node:child_process';

test('UHD reserves one capped final output plus bounded work, never a whole raw-video file',()=>{
 const a=longDiskBudget(28800,960*48000*2+44,0);
 const b=longDiskBudget(36000,1200*48000*3+44,576*1048576);
 assert.ok(a.output>960*45e6/8&&a.output<6e9);
 assert.ok(b.output>1200*45e6/8&&b.output<7.1e9);
 assert.ok(b.work<2e9);
 assert.equal(UHD_FRAME_BYTES,12441600);
 for(const n of [28799,36001,28800.1,NaN])assert.throws(()=>longDiskBudget(n,44,0));
 assert.throws(()=>longDiskBudget(28800,44,-1));
 assert.throws(()=>assertLongDisk(tmpdir(),tmpdir(),Number.MAX_SAFE_INTEGER,1),/Insufficient free disk for UHD output: required .* bytes; available .* bytes/);
});
test('batch relay preserves ordered chunks and rejects missing or extra frame bytes',async()=>{
 async function *parts(sizes:number[]){let n=0;for(const size of sizes)yield Uint8Array.from({length:size},()=>n++);}
 const got:number[]=[];
 await relayFrames(parts([3,1,4]),2,async b=>{got.push(...b)},4);
 assert.deepEqual(got,[0,1,2,3,4,5,6,7]);
 await assert.rejects(relayFrames(parts([7]),2,async()=>{},4),/truncated/);
 await assert.rejects(relayFrames(parts([9]),2,async()=>{},4),/extra frames/);
 await assert.rejects(relayFrames(parts([]),301,async()=>{},4),/Invalid batch/);
 await assert.rejects(relayFrames(parts([4]),1,async()=>{throw Error('encoder closed')},4),/encoder closed/);
});
test('child exit failure cannot become a completed render',async()=>{
 await checkedChild(spawn(process.execPath,['-e','process.exit(0)'],{stdio:'ignore'}),'test').done;
 await assert.rejects(checkedChild(spawn(process.execPath,['-e','process.exit(2)'],{stdio:'ignore'}),'test').done,/exited: 2/);
});

test('batch orchestration cleans each batch and preserves exact frame order without generating media',async()=>{
 const {mkdtemp,writeFile,readFile,readdir,rm,mkdir}=await import('node:fs/promises');
 const {join}=await import('node:path');
 const {streamLongRender}=await import('../deployment/histoviva-long-stream');
 const root=await mkdtemp(join(tmpdir(),'nexus-stream-unit-'));
 try{
  const bin=join(root,'bin'),work=join(root,'work'),assets=join(work,'assets');
  await mkdir(bin);await mkdir(work);await mkdir(assets);
  const fakePython='#!'+process.execPath+'\nconst fs=require("node:fs");const m=JSON.parse(fs.readFileSync("manifest.json","utf8"));if(m.timeline.length!==1)process.exit(2);fs.mkdirSync("output");';
  const fakeFfmpeg='#!'+process.execPath+'\nconst fs=require("node:fs");const a=process.argv.slice(2);if(a.includes("pipe:1")){const n=Number(process.cwd().split("batch-").pop());process.stdout.write(Buffer.alloc('+UHD_FRAME_BYTES+',n+1));}else{let count=0;process.stdin.on("data",b=>{for(const n of b){if(n!==Math.floor(count/'+UHD_FRAME_BYTES+')+1)process.exit(2);count++}});process.stdin.on("end",()=>{if(count!==2*'+UHD_FRAME_BYTES+')process.exit(3);fs.writeFileSync("relay-receipt.txt",String(count))});}';
  await writeFile(join(bin,'python3'),fakePython,{mode:0o700});
  await writeFile(join(bin,'ffmpeg'),fakeFfmpeg,{mode:0o700});
  await streamLongRender({work,assets,env:{PATH:bin+':'+process.env.PATH},batches:[{start_frame:0,end_frame:1,pieces:[{}]},{start_frame:1,end_frame:2,pieces:[{}]}],timeline:[{id:1},{id:2}],frames:2,manifest:timeline=>({timeline}),probe:()=>({streams:[{codec_type:'video',codec_name:'h264',width:3840,height:2160,avg_frame_rate:'30/1',nb_frames:'1'}]}),encoderArgs:[]});
  assert.equal(await readFile(join(work,'relay-receipt.txt'),'utf8'),String(2*UHD_FRAME_BYTES));
  assert.deepEqual((await readdir(work)).sort(),['assets','relay-receipt.txt']);
 }finally{await rm(root,{recursive:true,force:true})}
});
