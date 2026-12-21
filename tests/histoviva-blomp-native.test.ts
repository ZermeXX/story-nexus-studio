import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {blompPath,manifestFromFiles,validateBlompManifest,type BlompPart} from '../src/utils/histovivaBlomp';
import {openBlomp,blompSettings,acquireBlomp} from '../src/lib/histoviva-blomp.server';
import {receiveInputs,inputSizes} from '../src/lib/histoviva-uhd.server';
const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
const config='[blomp]\ntype = s3\nprovider = Other\n';
const env={BLOMP_RCLONE_CONFIG:config,NEXUS_BLOMP_ROOT:'bucket/Histoviva',NEXUS_BLOMP_FREE_LIMIT_BYTES:'100000'};
const part=(path:string,b:Buffer):BlompPart=>({path,bytes:b.length,sha256:sha(b)});
test('manifest maps nested paths in exact native package order; rejects duplicate, traversal and missing index',()=>{
 const files=['sources/master.wav','meta/art.json','meta/boundaries.json','meta/project.json','clips/motion-1.mp4','clips/motion-0.mp4','art/art-source-0.bin'].map(p=>part(p,Buffer.from(p)));
 const m=manifestFromFiles('Histoviva_The_Voynich_Manuscript','project-1',2,files);
 assert.deepEqual(m.parts.map(p=>p.path),['meta/project.json','meta/boundaries.json','meta/art.json','sources/master.wav','clips/motion-0.mp4','clips/motion-1.mp4','art/art-source-0.bin']);
 for(const x of ['../x','/x','a//b','a\\b','a:b','a/../b'])assert.throws(()=>blompPath(x));
 assert.throws(()=>validateBlompManifest({...m,parts:[...m.parts,m.parts[0]]}));
 assert.throws(()=>manifestFromFiles(m.folder,m.project_id,m.revision,files.filter(p=>!p.path.endsWith('motion-0.mp4'))));
 assert.throws(()=>blompSettings({}));assert.throws(()=>blompSettings({...env,BLOMP_RCLONE_CONFIG:'[blomp]\ntype=local\n'}));
 assert.equal(blompSettings(env).root,'bucket/Histoviva');
 const release=acquireBlomp();try{assert.throws(acquireBlomp,/BUSY/);}finally{release();}
});
test('mock rclone transfer preserves folders, hashes, idempotence, conflict and quota; native receiveInputs consumes remote stream',async()=>{
 const root=await mkdtemp(join(tmpdir(),'nexus-blomp-test-')),bin=join(root,'bin'),remote=join(root,'remote'),work=join(root,'work');
 await mkdir(bin);await mkdir(remote);await mkdir(work);
 const exe=join(bin,'rclone');
 // Explicit offline process double, not an S3 or live-account test.
 await writeFile(exe,`#!/usr/bin/env node
const fs=require('node:fs'),path=require('node:path');
const args=process.argv.slice(2),i=args.findIndex(x=>['cat','size','copyto'].includes(x)),op=args[i],at=x=>path.join(process.env.BLOMP_TEST_REMOTE,x.replace(/^blomp:/,''));
if(op==='cat'){const p=at(args[i+1]);if(!fs.existsSync(p))process.exit(1);process.stdout.write(fs.readFileSync(p));}
else if(op==='size'){const walk=p=>fs.existsSync(p)?fs.readdirSync(p,{withFileTypes:true}).reduce((n,x)=>n+(x.isDirectory()?walk(path.join(p,x.name)):fs.statSync(path.join(p,x.name)).size),0):0;process.stdout.write(JSON.stringify({bytes:walk(at(args[i+1]))}));}
else if(op==='copyto'){const src=args[i+1],dst=at(args[i+2]);if(fs.existsSync(dst))process.exit(1);fs.mkdirSync(path.dirname(dst),{recursive:true});fs.copyFileSync(src,dst,fs.constants.COPYFILE_EXCL);}else process.exit(2);
`,{mode:0o700});
 const oldPath=process.env.PATH,oldRemote=process.env.BLOMP_TEST_REMOTE;process.env.PATH=bin+':'+oldPath;process.env.BLOMP_TEST_REMOTE=remote;
 try{
  const a=await openBlomp(work,env);
  try{
   const folder='Film',request={mode:'manual-long-4k-draft',audio_text_verified:false,production_ready:false,alignment_status:'unresolved'};
   const raw=[Buffer.from('{}'),Buffer.from(JSON.stringify(request)),Buffer.from('{}'),Buffer.from('PCM test')];
   const parts=raw.map((b,i)=>part(['meta/project.json','meta/boundaries.json','meta/art.json','sources/master.wav'][i],b));
   for(const [i,p] of parts.entries()){
    const local=join(work,'local-'+i);await writeFile(local,raw[i]);await a.put(folder+'/'+p.path,local,p);await a.put(folder+'/'+p.path,local,p);
    assert.deepEqual(await readFile(join(remote,'bucket/Histoviva',folder,p.path)),raw[i]);
   }
   const lengths=parts.map(p=>p.bytes),dest=join(root,'inputs');await mkdir(dest);
   async function* stream(){for(const p of parts)yield* a.read(folder+'/'+p.path,p);}
   const result=await receiveInputs(stream(),dest,inputSizes(lengths.join(','),lengths.reduce((n,v)=>n+v,0)));
   assert.deepEqual(await readFile(result.paths[3]),raw[3]);
   const altered=Buffer.from('different');const alteredFile=join(work,'altered');await writeFile(alteredFile,altered);
   await assert.rejects(a.put(folder+'/'+parts[0].path,alteredFile,part(parts[0].path,altered)));
   assert.deepEqual(await readFile(join(remote,'bucket/Histoviva',folder,parts[0].path)),raw[0]);
   await assert.rejects(async()=>{for await(const _ of a.read(folder+'/'+parts[0].path,{...parts[0],sha256:'a'.repeat(64)})){}},/HASH_MISMATCH/);
   const limited=await openBlomp(work,{...env,NEXUS_BLOMP_FREE_LIMIT_BYTES:'1'});
   try{await assert.rejects(limited.put(folder+'/another',alteredFile,part('another',altered)),/FREE_LIMIT/);}finally{await limited.close();}
  }finally{await a.close();}
  assert(!(await readdir(work)).some(n=>n.startsWith('.blomp-config-')));
 }finally{process.env.PATH=oldPath;if(oldRemote===undefined)delete process.env.BLOMP_TEST_REMOTE;else process.env.BLOMP_TEST_REMOTE=oldRemote;await rm(root,{recursive:true,force:true});}
});
