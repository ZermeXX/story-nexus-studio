import {test,expect} from 'bun:test';
import {checkLongBoundaries,checkUhdPng} from '../src/utils/histovivaLongPreflight';
import {sceneRequest} from '../src/utils/histovivaSceneHandoff';
import type {HistovivaMasterBinding} from '../src/utils/histovivaMasterBinding';
import type {HistovivaShot} from '../src/utils/histovivaShots';

const master={project_id:'project',revision:2,spoken_text:'Start end',script_sha256:'script',spoken_sha256:'spoken',
 master_audio:{sample_rate:48000,channels:1,bits_per_sample:24,sample_count:960*48000,file_bytes:138240044,sha256:'wav'}} as HistovivaMasterBinding;
const shots=['s1','s2'].map(shot_id=>({shot_id,asset_id:'image',asset_project_id:'project',sha256:'hash',
 rights_status:'cleared',review_status:'reviewed',sources:['fixture'],rights_evidence:'test',review_evidence:'test'} as HistovivaShot));
const request=sceneRequest(master,['s1','s2'],{s1:{wordId:'word:0:5',sample:'0'},s2:{wordId:'word:6:9',sample:'1600',locked:true}});
test('Preflight preserves manual frame positions and permits a shared source',()=>{
 const before=JSON.stringify(request);
 expect(checkLongBoundaries(master,shots,request)).toBe(28800);
 expect(JSON.stringify(request)).toBe(before);
});
test('Preflight rejects wrong hashes, revision, scope and readiness claims',()=>{
 for(const patch of [{project_id:'x'},{revision:3},{script_sha256:'x'},{spoken_sha256:'x'},{wav_sha256:'x'},
  {mode:'scene-boundaries-only'},{production_ready:true},{audio_text_verified:true},{alignment_status:'verified'}]){
  expect(()=>checkLongBoundaries(master,shots,{...request,...patch})).toThrow();
 }
});
test('Missing review, rights, ownership and shot order block 4K',()=>{
 for(const patch of [{asset_id:''},{asset_project_id:'x'},{rights_status:'unknown'},{review_status:'pending'},
  {rights_evidence:' '},{review_evidence:''},{sources:[]},{shot_id:'s1'}]){
  expect(()=>checkLongBoundaries(master,[shots[0],{...shots[1],...patch} as HistovivaShot],request)).toThrow();
 }
 expect(()=>checkLongBoundaries(master,[...shots].reverse(),request)).toThrow();
});
test('Preflight refuses misaligned, repeated, missing and out-of-range cuts',()=>{
 const [a,b]=request.boundaries;
 for(const boundaries of [[a],[a,{...b,sample:0}],[a,{...b,sample:1601}],[a,{...b,sample:960*48000}],[a,{...b,wordId:a.wordId}],[a,{...b,edge:'end'}]]){
  expect(()=>checkLongBoundaries(master,shots,{...request,boundaries})).toThrow();
 }
});
test('A draft cannot bypass the long PCM profile by changing mode',()=>{
 for(const patch of [{sample_count:1800*48000},{sample_count:960*48000-1600},{sample_count:1200*48000+1600},
  {sample_rate:44100},{channels:2},{bits_per_sample:8},{file_bytes:181*1024*1024}]){
  expect(()=>checkLongBoundaries({...master,master_audio:{...master.master_audio,...patch}},shots,request)).toThrow();
 }
});
test('Invalid PNG signature and small dimensions fail before bitmap decode',async()=>{
 const header=Buffer.from('89504e470d0a1a0a0000000d494844520000078000000438080200000000000000','hex');
 for(const bytes of [Buffer.alloc(33),header]){
  await expect(checkUhdPng(new File([bytes],'fixture.png',{type:'image/png'}))).rejects.toThrow();
 }
});
