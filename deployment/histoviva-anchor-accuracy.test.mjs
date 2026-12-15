import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {evaluate,pcm} from './histoviva-anchor-accuracy.mjs';
const wav=Buffer.alloc(44+32000);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(16000,24);wav.writeUInt32LE(32000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(32000,40);
const sha256=createHash('sha256').update(wav).digest('hex');
function fixture(){return {version:1,mode:'synthetic',clips:['ru','en'].map(language=>{const text=language==='ru'?'😀 Рим Рим':'😀 Rome Rome',ids=language==='ru'?['word:3:6','word:7:10']:['word:3:7','word:8:12'];const required=ids.flatMap(wordId=>['start','end'].map(edge=>({wordId,edge})));const reference=required.map((x,i)=>({...x,sample:1000+i*2000,reviewerASample:1000+i*2000,reviewerBSample:1000+i*2000}));return {id:language,language,text,wav:language+'.wav',sha256,sampleRate:16000,sampleCount:16000,speaker:'synthetic',reviewerA:'a',reviewerB:'b',operatorId:'c',required,reference,operator:reference.map((x,i)=>({wordId:x.wordId,edge:x.edge,sample:x.sample+[0,800,1600,3200][i]}))}})}}
const run=m=>evaluate(m,()=>wav);
test('PCM and known RU/EN errors',()=>{assert.deepEqual(pcm(wav),{sampleRate:16000,sampleCount:16000,channels:1,bits:16});const r=run(fixture());for(const l of ['ru','en']){assert.equal(r.languages[l].median,75);assert.equal(r.languages[l].p95,200);assert.equal(r.languages[l].max,200);assert.equal(r.languages[l].coverage,1)}assert.equal(r.technicalThresholdPass,true);assert.equal(r.humanAccuracyAccepted,false)});
test('missing stays in denominator',()=>{const m=fixture();m.clips[0].operator.pop();const r=run(m);assert.equal(r.languages.ru.coverage,.75);assert.equal(r.technicalThresholdPass,false)});
test('threshold failure',()=>{const m=fixture();m.clips[0].operator[3].sample+=1600;assert.equal(run(m).technicalThresholdPass,false)});
for(const [name,mutate] of [
 ['wrong hash',m=>m.clips[0].sha256='0'.repeat(64)],
 ['wrong PCM',m=>m.clips[0].sampleRate=8000],
 ['duplicate required',m=>m.clips[0].required.push(m.clips[0].required[0])],
 ['duplicate operator',m=>m.clips[0].operator.push(m.clips[0].operator[0])],
 ['invalid UTF16',m=>m.clips[0].required[0].wordId='word:2:5'],
 ['missing reference',m=>m.clips[0].reference.pop()],
 ['out of bounds',m=>m.clips[0].operator[0].sample=16000],
 ['unresolved disagreement',m=>m.clips[0].reference[0].reviewerBSample++],
 ['same reviewer',m=>m.clips[0].reviewerB='a'],
 ['human without provenance',m=>m.mode='human']
])test(name,()=>{const m=fixture();mutate(m);assert.throws(()=>run(m))});
test('truncated WAV',()=>assert.throws(()=>pcm(wav.subarray(0,-1))));

import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,symlinkSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
test('CLI subprocess boundaries, immutable inputs and no human acceptance',()=>{
 const root=mkdtempSync(join(tmpdir(),'anchor-accuracy-')),dir=join(root,'fixture');
 try{
  mkdirSync(dir);const outside=join(root,'outside.wav');writeFileSync(outside,wav);
  for(const l of ['ru','en'])writeFileSync(join(dir,l+'.wav'),wav);
  symlinkSync(outside,join(dir,'link.wav'),'file');symlinkSync(root,join(dir,'linked'),'dir');
  const cli=fileURLToPath(new URL('./histoviva-anchor-accuracy.mjs',import.meta.url));
  const invoke=(name,m,expected,existing=false)=>{
   const input=join(dir,name+'.json'),output=join(dir,name+'.report.json'),bytes=JSON.stringify(m);
   writeFileSync(input,bytes);if(existing)writeFileSync(output,'sentinel');
   const r=spawnSync(process.execPath,[cli,input,output],{encoding:'utf8',timeout:10000});assert.equal(r.error,undefined);assert.equal(r.status,expected,r.stderr);
   assert.equal(readFileSync(input,'utf8'),bytes);assert.deepEqual(readFileSync(outside),wav);for(const l of ['ru','en'])assert.deepEqual(readFileSync(join(dir,l+'.wav')),wav);
   if(existing){assert.equal(readFileSync(output,'utf8'),'sentinel');return}
   if(expected===2){assert(!existsSync(output));return}
   const report=JSON.parse(readFileSync(output,'utf8'));assert.equal(report.humanAccuracyAccepted,false);return report;
  };
  const valid=invoke('valid',fixture(),0);for(const l of ['ru','en']){assert.equal(valid.languages[l].median,75);assert.equal(valid.languages[l].p95,200);assert.equal(valid.languages[l].max,200);assert.equal(valid.languages[l].coverage,1)}
  const missing=fixture();missing.clips[0].operator.pop();assert.equal(invoke('missing',missing,1).languages.ru.coverage,.75);
  const bad=fixture();bad.clips[0].sha256='0'.repeat(64);invoke('bad_hash',bad,2);invoke('existing',fixture(),2,true);
  const human=fixture();human.mode='human';for(const c of human.clips)Object.assign(c,{sourceUrl:'https://example.invalid',license:'synthetic',attribution:'synthetic',independentReviewDeclared:true,blindOperatorDeclared:true});invoke('human_claim',human,0);
  for(const [name,path] of [['traversal','../outside.wav'],['absolute',outside],['symlink','link.wav'],['parent_symlink','linked/outside.wav'],['windows_absolute','C:/outside.wav'],['windows_traversal','..\\outside.wav']]){const m=fixture();m.clips[0].wav=path;invoke(name,m,2)}
 }finally{rmSync(root,{recursive:true,force:true})}
});
