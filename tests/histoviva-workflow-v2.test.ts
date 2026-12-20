import {test} from 'bun:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import {openProjectDatabase,ProjectStorage} from '../src/utils/projectStorage';
import {createProject} from '../src/design-system/projectRegistry';
import type {ProjectPayload} from '../src/utils/projectPayload';
import {checkHistovivaMasterBinding} from '../src/utils/histovivaMasterBinding';
import {voiceSections} from '../src/utils/voiceSession';
const text='One two.';
const map=[{source_start:0,source_end:text.length,spoken_start:0,spoken_end:text.length,kind:'copy'}];
function wav(){
 const a=Buffer.alloc(44+3200);a.write('RIFF');a.writeUInt32LE(a.length-8,4);a.write('WAVEfmt ',8);a.writeUInt32LE(16,16);a.writeUInt16LE(1,20);a.writeUInt16LE(1,22);a.writeUInt32LE(48000,24);a.writeUInt32LE(96000,28);a.writeUInt16LE(2,32);a.writeUInt16LE(16,34);a.write('data',36);a.writeUInt32LE(3200,40);
 return new File([new Uint8Array(a)],'voice.wav',{type:'audio/wav'});
}
test('native art revision preserves the exact bound master, release fields do not invalidate it, script edits do',async()=>{
 const db=new ProjectStorage(await openProjectDatabase());
 try{
  const p=createProject('histoviva','V2 module workflow');
  const payload:ProjectPayload={schemaVersion:2,script:text,seoScript:'',thumbnailTitle:'',thumbnailBadge:'',chapters:'',production:{fps:30,codec:'libx264',resolution:'4k',loopHours:0,scenes:[],narrative_scenes:[]}};
  await db.createProject(p,payload);
  const audio=wav();voiceSections.set(audio,'test');
  const bound=await db.bindHistovivaMaster(p.projectId,1,text,map,audio,true);
  const changed=await db.saveHistovivaScenes(p.projectId,bound.revision,[{scene_id:'one',scene_index:0,title:'Chapter',file_name:'',text_overlay:'',start_time:0,duration:1,transition:{type:'cut',duration_sec:0},shots:[]}]);
  const s=await db.getSnapshot('histoviva',p.projectId),master=s!.payload!.histoviva_master!;
  const restored=await db.restoreLocalMaster(p.projectId,changed.revision);
  assert.equal(await checkHistovivaMasterBinding(master,p.projectId,changed.revision,text,text,map,restored),'current');
  assert.equal(voiceSections.get(restored),'test');
  assert.equal(master.audio_text_verified,false);
  const one=await db.histovivaRelease(p.projectId,changed.revision,{title:'Draft',description:'Local',tags:'history',expected:''});
  assert.equal((await db.histovivaRelease(p.projectId,changed.revision)).title,'Draft');
  await assert.rejects(db.histovivaRelease(p.projectId,changed.revision,{title:'Stale',description:'',tags:'',expected:''}));
  assert.ok(one.token);
  assert.equal((await db.getSnapshot('histoviva',p.projectId))!.project.revision,changed.revision);
  // Media selection can coexist with release data at the same project revision.
  const mb=new Blob([new Uint8Array([1,2,3])]),meta={source:'Original',rights_evidence:'Fixture',sha256:'a'.repeat(64),bytes:3,format:'wav' as const,gain:.08,repeat:false};
  const selected=await db.histovivaRenderMedia(p.projectId,changed.revision,{media:{motion:[],music:{file:mb,meta,name:'fixture.wav'}},expected:''});
  const receipt={download:'/local/histoviva/uhd/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',sha256:'b'.repeat(64),bytes:2000,frames:28800,technical:false,mediaToken:selected.token,wavSha:master.master_audio.sha256};
  await db.histovivaExportReceipt(p.projectId,changed.revision,receipt);
  assert.deepEqual(await db.histovivaExportReceipt(p.projectId,changed.revision),receipt);
  assert.equal((await db.histovivaRenderMedia(p.projectId,changed.revision)).media.music?.meta.bytes,3);
  await assert.rejects(db.histovivaRenderMedia(p.projectId,changed.revision,{media:{motion:[]},expected:''}));
  await db.histovivaRenderMedia(p.projectId,changed.revision,{media:{motion:[]},expected:selected.token});
  assert.equal(await db.histovivaExportReceipt(p.projectId,changed.revision),null);
  const revised=await db.saveProject(s!.project,changed.revision,{...s!.payload!,script:'Changed.'});
  await assert.rejects(db.restoreLocalMaster(p.projectId,revised.revision));
  await assert.rejects(db.histovivaRenderMedia(p.projectId,changed.revision));
 }finally{db.close()}
});
