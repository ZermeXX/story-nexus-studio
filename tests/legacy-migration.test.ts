import {test,expect} from 'bun:test';
import {IDBFactory} from 'fake-indexeddb';
import {openProjectDatabase,ProjectStorage} from '../src/utils/projectStorage';
import {migrateLegacyDraft,previewLegacyDraft,previewProjectProduction,openProjectProductionCopy,projectProductionDraftKey,previewProductionReturn,LEGACY_DRAFT_KEY} from '../src/utils/legacyMigration';
const draft={version:1,project:{name:'EP02',seo_script_text:'SEO',thumb_title:'Title',thumb_badge:'Badge',verbaflow_chapters_txt:'Intro'},verbaflow:{source_text:'Narration'},render_settings:{video_fps:24,video_codec:'libx264',loop_resolution:'4k',loop_hours:3,timeline_slots:[],video_crf:20,audio_bitrate_kbps:320,act_crossfade_sec:90,internal_loop_crossfade_sec:1,final_black_screen_enabled:true,final_black_screen_sec:2,bitrate_preset:'cinema',seamless_transition_mode:'crossfade',use_embedded_audio:true},combine:{secret:'fixture-only'}};
const local=(raw:string|null)=>({getItem:(k:string)=>k===LEGACY_DRAFT_KEY?raw:null} as Storage);
test('preview validates and reports omitted data',()=>{
 const p=previewLegacyDraft(JSON.stringify(draft),'histoviva');
 expect(p.payload.script).toBe('Narration');expect(p.omitted.length).toBeGreaterThan(0);
 expect(JSON.stringify(p.payload)).not.toContain('fixture-only');
 expect(()=>previewLegacyDraft('{','histoviva')).toThrow();
 expect(()=>previewLegacyDraft(JSON.stringify({...draft,version:99}),'histoviva')).toThrow();
 expect(()=>previewLegacyDraft(JSON.stringify({...draft,verbaflow:{source_text:'-----BEGIN PRIVATE KEY-----'}}),'histoviva')).toThrow();
});
test('atomic partial import, repeated import and workspace conflict',async()=>{
 const db=await openProjectDatabase(new IDBFactory()),s=new ProjectStorage(db);
 const raw=JSON.stringify(draft),l=local(raw);
 try{
 await expect(migrateLegacyDraft(db,l,'histoviva',false)).rejects.toThrow();
 expect(await migrateLegacyDraft(db,local(null),'histoviva',true)).toEqual({status:'missing'});
 const [a,b]=await Promise.all([migrateLegacyDraft(db,l,'histoviva',true),migrateLegacyDraft(db,l,'histoviva',true)]);
 expect([a.status,b.status].sort()).toEqual(['already_imported','imported_partial']);
 if(a.status==='missing'||b.status==='missing')throw new Error('Missing result');
 expect(a.projectId).toBe(b.projectId);
 expect(await s.getPayload('histoviva',a.projectId)).not.toBeNull();
 expect(await s.getActiveProject('histoviva')).toBeNull();
 expect(l.getItem(LEGACY_DRAFT_KEY)).toBe(raw);
 await expect(migrateLegacyDraft(db,l,'the_whisker_trio',true)).rejects.toThrow();
 expect((await s.listProjects('histoviva')).length).toBe(1);
 }finally{s.close();}
});

import {restoreMigrationBackup,rollbackLegacyImport} from '../src/utils/legacyMigration';
test('rollback preserves backup and legacy; recovery creates a distinct project',async()=>{
 const db=await openProjectDatabase(new IDBFactory()),s=new ProjectStorage(db);
 const raw=JSON.stringify(draft),l=local(raw);
 try{
 const a=await migrateLegacyDraft(db,l,'histoviva',true);
 if(a.status==='missing')throw new Error('Missing');
 await expect(rollbackLegacyImport(db,'the_whisker_trio',a.projectId)).rejects.toThrow();
 await s.setActiveProject('histoviva',a.projectId);
 await expect(rollbackLegacyImport(db,'histoviva',a.projectId)).rejects.toThrow();
 const other=await restoreMigrationBackup(db,'histoviva');
 await s.setActiveProject('histoviva',other.projectId);
 await rollbackLegacyImport(db,'histoviva',a.projectId);
 expect(await s.getProject('histoviva',a.projectId)).toBeNull();
 expect(l.getItem(LEGACY_DRAFT_KEY)).toBe(raw);
 await expect(migrateLegacyDraft(db,l,'histoviva',true)).rejects.toThrow();
 expect(other.projectId).not.toBe(a.projectId);
 expect(await s.getPayload('histoviva',other.projectId)).toEqual(previewLegacyDraft(raw,'histoviva').payload);
 await expect(restoreMigrationBackup(db,'the_whisker_trio')).rejects.toThrow();
 }finally{s.close();}
});
test('migration transaction conflict rolls back all new records',async()=>{
 const db=await openProjectDatabase(new IDBFactory()),s=new ProjectStorage(db);
 try{
 await new Promise<void>((resolve,reject)=>{const tx=db.transaction('migration_backups','readwrite');tx.objectStore('migration_backups').add({backupId:'legacy-draft-v1-import'});tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error);});
 await expect(migrateLegacyDraft(db,local(JSON.stringify(draft)),'histoviva',true)).rejects.toThrow();
 expect(await s.listProjects('histoviva')).toEqual([]);
 }finally{s.close();}
});

const scene={scene_index:1,scene_id:'s1',file_name:'scene.mp4',start_time:0,duration:8,text_overlay:'Upano',camera_policy:'cinematic',video_duration_mode:'hybrid',allow_video_reuse:false,transition:{type:'fade',duration_sec:0.5},brand_identity_visible:true,cta_config:{enabled:true,style:'subscribe_bell',show_sec:[1,7],click_sec:3,bell_sec:5,sfx_enabled:true,sfx_volume:1},audio_processing:{video_ambient_mute:false,sfx_gain_db:1},subtitles:{en:'Hello',ru:'Привет'},historical_location:'Upano Valley'};
test('narrative scene migration preserves supported fields and drops unknown properties',async()=>{
 const db=await openProjectDatabase(new IDBFactory()),s=new ProjectStorage(db);
 const raw=JSON.stringify({...draft,combine:{narrative_scenes:[{...scene,apiKey:'fixture-only',audio_processing:{...scene.audio_processing,token:'fixture-only'}}]}});
 try{
 const result=await migrateLegacyDraft(db,local(raw),'histoviva',true);
 if(result.status==='missing')throw new Error('Missing');
 expect((await s.getPayload('histoviva',result.projectId))?.production?.narrative_scenes).toEqual([scene]);
 const recovered=await restoreMigrationBackup(db,'histoviva');
 expect((await s.getPayload('histoviva',recovered.projectId))?.production?.narrative_scenes).toEqual([scene]);
 expect(()=>previewLegacyDraft(JSON.stringify({...draft,combine:{narrative_scenes:[scene,scene]}}),'histoviva')).toThrow();
 }finally{s.close();}
});

test('global module import requires opt-in and excludes voice credentials',async()=>{
 const raw=JSON.stringify({...draft,render_settings:{...draft.render_settings,loop_draft_mode:false,continuous_bed:{enabled:true,asset_id:'bed',bed_audio_weight:0.7,token:'fixture-only'}}});
 const records:Record<string,string>={[LEGACY_DRAFT_KEY]:raw,ac_youtube_seo_state_v1:JSON.stringify({tone:'Historical Doc',selectedTitleId:'A',titles:[{id:'A',category:'Intrigue',categoryRu:'Интрига',title:'Amazon'}],description:'Description',tagsString:'history'}),aether_voice_settings:JSON.stringify({activeEngine:'edgetts',selectedLang:'English US',selectedGender:'all',selectedVoiceId:'voice',elevenKey1:'fixture-only'})};
 const l={getItem:(k:string)=>records[k]??null} as Storage;
 const db=await openProjectDatabase(new IDBFactory()),s=new ProjectStorage(db);
 try{
 expect(previewLegacyDraft(raw,'histoviva').payload.legacyExtras?.seo).toBeUndefined();
 const result=await migrateLegacyDraft(db,l,'histoviva',true,true);
 if(result.status==='missing')throw new Error('Missing');
 const p=await s.getPayload('histoviva',result.projectId);
 expect(p?.legacyExtras?.seo?.titles[0].title).toBe('Amazon');
 expect(p?.legacyExtras?.voice?.selectedVoiceId).toBe('voice');
 expect(p?.legacyExtras?.render?.loop_draft_mode).toBe(false);
 expect(JSON.stringify(p)).not.toContain('fixture-only');
 expect(records[LEGACY_DRAFT_KEY]).toBe(raw);
 }finally{s.close();}
});

test('thumbnail v2 and v1 snapshots preserve allowed fields and branding',async()=>{
 const raw=JSON.stringify({...draft,combine:{export_settings:{brand_identity:{enabled:true,name:'HISTOVIVA',episode_label:'EP02 | Amazon'},lower_third_config:{enabled:true,style:'histoviva_broadcast_en',emblem_path:'histoviva_emblem_gold_v2.png',show_sec:[0.5,5.5],anim_sec:0.55,bar_bg_rgba:[10,14,18,214]}}}});
 for(const version of ['v1','v2']){
 const slots=version==='v1'?{A:{title:'Amazon',badgeTexts:['DOCUMENTARY'],badgePositions:['left']}}:{A:{topText:'Amazon',hookLayout:{xPct:50,autoFitBottomToTop:false},presetBadges:{documentary:{enabled:true,position:'left',token:'fixture-only'}},apiKey:'fixture-only'},B:{topText:'B'},C:{topText:'C'}};
 const records:Record<string,string>={[LEGACY_DRAFT_KEY]:raw,['aether_thumb_abc_slots_'+version]:JSON.stringify(slots)};
 const l={getItem:(k:string)=>records[k]??null} as Storage;
 const db=await openProjectDatabase(new IDBFactory()),s=new ProjectStorage(db);
 try{
 const result=await migrateLegacyDraft(db,l,'histoviva',true,true);
 if(result.status==='missing')throw new Error('Missing');
 const p=await s.getPayload('histoviva',result.projectId);
 expect(p?.legacyExtras?.thumbnails?.A?.[version==='v1'?'title':'topText']).toBe('Amazon');
 expect(p?.legacyExtras?.branding?.lower_third_config?.emblem_path).toBe('histoviva_emblem_gold_v2.png');
 expect(JSON.stringify(p)).not.toContain('fixture-only');
 const copy=await restoreMigrationBackup(db,'histoviva');
 expect(await s.getPayload('histoviva',copy.projectId)).toEqual(p);
 }finally{s.close();}
 }
});
test('corrupted backup rejects recovery and rollback without deleting project',async()=>{
 const db=await openProjectDatabase(new IDBFactory()),s=new ProjectStorage(db);
 try{
 const result=await migrateLegacyDraft(db,local(JSON.stringify(draft)),'histoviva',true);
 if(result.status==='missing')throw new Error('Missing');
 await new Promise<void>((resolve,reject)=>{const tx=db.transaction('migration_backups','readwrite'),store=tx.objectStore('migration_backups'),r=store.get('legacy-draft-v1-import');r.onsuccess=()=>store.put({...r.result,payload:{...r.result.payload,script:'corrupt'}});tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error);});
 await expect(restoreMigrationBackup(db,'histoviva')).rejects.toThrow('Backup checksum mismatch');
 await expect(rollbackLegacyImport(db,'histoviva',result.projectId)).rejects.toThrow('Backup checksum mismatch');
 expect(await s.getProject('histoviva',result.projectId)).not.toBeNull();
 }finally{s.close();}
});

test('combine settings and V21 locks survive migration and recovery',async()=>{
 const combine={project_name:'EP02',rhythm_profile:'historical_storytelling',dna_reference_input:'reference',last_applied_dna_summary:'summary',selected_overlays:['lower_thirds','warm_glow'],lower_third_style:'sky_news',ambient_audio:{file_name:'bed.wav',volume:0.45,loop_full_duration:true},master_audio:{file_name:'voice.wav',start_timecode:'00:00:00',volume:1,fade_in_sec:1,fade_out_sec:2,duration_sec:304.5},master_audio_duration_sec:304.5,burn_in_srt_enabled:false,upload_srt_to_drive_enabled:true,subtitle_language:'en-US',srt_filename:'en.srt',srt_text_content:'Example',shorts_auto_slice_enabled:true,shorts_slice_count:3,shorts_hook_texts:['A','B','C'],v21_locks:{hardFrameLock:true,apadAtrimLock:true,continuousVoiceMaster:true,zeroSpeechOverlap:true,dynamicXfadeTransitions:true,decoupledVideoXfadeOnly:true,autoMuteFlaggedClips:false,youtubeLoudnorm:true,integratedLufs:-14,truePeakDbtp:-1.5,voiceoverLeadInSec:0.2,voiceoverSentencePadSec:0.35},export_settings:{resolution:'4k',aspect_ratio:'16:9',video_codec:'libx264',profile:'high',pix_fmt:'yuv420p',cfr:true,preset:'medium',draft_mode:false,bitrate_mbps:46,bitrate_cap:'on',crf:18,fps:24,audio_bitrate_kbps:320,preview_duration_sec:0,subtitles:{enabled:true,burn_in:false,upload_srt:true,language:'en',target_language:'en-US',srt_filename:'en.srt',srt_content:'Example'}}};
 const raw=JSON.stringify({...draft,combine:{...combine,apiKey:'fixture-only',v21_locks:{...combine.v21_locks,token:'fixture-only'}}});
 const db=await openProjectDatabase(new IDBFactory()),s=new ProjectStorage(db);
 try{
 const result=await migrateLegacyDraft(db,local(raw),'histoviva',true);
 if(result.status==='missing')throw new Error('Missing');
 const p=await s.getPayload('histoviva',result.projectId);
 expect(p?.legacyExtras?.combine).toEqual(combine);
 expect(JSON.stringify(p)).not.toContain('fixture-only');
 const copy=await restoreMigrationBackup(db,'histoviva');
 expect(await s.getPayload('histoviva',copy.projectId)).toEqual(p);
 }finally{s.close();}
});

import {collectAssetNames,attachMigrationAsset,auditMigrationAssets} from '../src/utils/migrationAssets';
test('completeness report counts omitted fields without revealing names or values',()=>{
 const raw=JSON.stringify({...draft,combine:{project_name:'EP02',private_fixture_name:'private_fixture_value',v21_locks:{hardFrameLock:false,hidden_fixture:'secret_fixture'}}});
 const p=previewLegacyDraft(raw,'histoviva');
 expect(p.omitted).toContain('combine: 2 omitted or changed fields');
 expect(JSON.stringify(p.omitted)).not.toContain('private_fixture');
 expect(JSON.stringify(p.omitted)).not.toContain('secret_fixture');
 expect(p.payload.legacyExtras?.combine?.v21_locks).toEqual({hardFrameLock:false});
});
test('referenced assets can be attached and checked without crossing workspace boundaries',async()=>{
 const db=await openProjectDatabase(new IDBFactory()),s=new ProjectStorage(db);
 const raw=JSON.stringify({...draft,combine:{narrative_scenes:[scene],master_audio:{file_name:'voice.wav',volume:1}}});
 try{
 const r=await migrateLegacyDraft(db,local(raw),'histoviva',true);
 if(r.status==='missing')throw new Error('Missing');
 const p=await s.getPayload('histoviva',r.projectId);
 expect(collectAssetNames(p!)).toEqual(['scene.mp4','voice.wav']);
 expect((await auditMigrationAssets(s,'histoviva',r.projectId)).map(a=>a.status)).toEqual(['unverified','unverified']);
 await attachMigrationAsset(s,'histoviva',r.projectId,'scene.mp4',new Blob(['test media']));
 const ref={name:'voice.wav',fileId:'fixtureFile123',folderId:'fixtureFolder123'};
 expect((await auditMigrationAssets(s,'histoviva',r.projectId,[ref])).map(a=>a.status)).toEqual(['local_verified','external_unverified']);
 expect((await auditMigrationAssets(s,'histoviva',r.projectId,[ref],async()=>false)).map(a=>a.status)).toEqual(['local_verified','missing']);
 expect((await auditMigrationAssets(s,'histoviva',r.projectId,[ref],async()=>true)).map(a=>a.status)).toEqual(['local_verified','external_verified']);
 await expect(attachMigrationAsset(s,'the_whisker_trio',r.projectId,'scene.mp4',new Blob(['x']))).rejects.toThrow();
 await expect(attachMigrationAsset(s,'histoviva',r.projectId,'unknown.mp4',new Blob(['x']))).rejects.toThrow();
 await expect(rollbackLegacyImport(db,'histoviva',r.projectId)).rejects.toThrow();
 }finally{s.close();}
});

import {persistExternalAssetReferences,readExternalAssetReferences} from '../src/utils/migrationAssets';
test('external registry persists across reopen and blocks unsafe rollback',async()=>{
 const factory=new IDBFactory(),db=await openProjectDatabase(factory),s=new ProjectStorage(db);
 try{
 const r=await migrateLegacyDraft(db,local(JSON.stringify({...draft,combine:{narrative_scenes:[scene]}})),'histoviva',true);
 if(r.status==='missing')throw new Error('Missing');
 const refs=[{name:'scene.mp4',fileId:'fixtureFile123',folderId:'fixtureFolder123'}];
 await persistExternalAssetReferences(db,'histoviva',r.projectId,refs);
 await expect(persistExternalAssetReferences(db,'the_whisker_trio',r.projectId,refs)).rejects.toThrow();
 const reopened=await openProjectDatabase(factory);
 try{
 expect(await readExternalAssetReferences(reopened,'histoviva',r.projectId)).toEqual(refs);
 expect(await readExternalAssetReferences(reopened,'the_whisker_trio',r.projectId)).toEqual([]);
 await expect(rollbackLegacyImport(reopened,'histoviva',r.projectId)).rejects.toThrow();
 }finally{reopened.close();}
 }finally{s.close();}
});

import {createDriveAssetVerifier} from '../src/utils/migrationAssets';
test('recovery copies verified binary and external references atomically',async()=>{
 const db=await openProjectDatabase(new IDBFactory()),s=new ProjectStorage(db);
 try{
 const r=await migrateLegacyDraft(db,local(JSON.stringify({...draft,combine:{narrative_scenes:[scene]}})),'histoviva',true);
 if(r.status==='missing')throw new Error('Missing');
 await attachMigrationAsset(s,'histoviva',r.projectId,'scene.mp4',new Blob(['fixture media']));
 const refs=[{name:'scene.mp4',fileId:'fixtureFile123',folderId:'fixtureFolder123'}];
 await persistExternalAssetReferences(db,'histoviva',r.projectId,refs);
 const copy=await restoreMigrationBackup(db,'histoviva');
 expect(copy.projectId).not.toBe(r.projectId);
 expect(await readExternalAssetReferences(db,'histoviva',copy.projectId)).toEqual(refs);
 expect((await auditMigrationAssets(s,'histoviva',copy.projectId,refs))[0].status).toBe('local_verified');
 expect(await (await s.getAsset('histoviva',copy.projectId,'legacy-file:scene.mp4'))?.blob.text()).toBe('fixture media');
 await new Promise<void>((resolve,reject)=>{const tx=db.transaction('project_assets','readwrite'),store=tx.objectStore('project_assets'),q=store.get([r.projectId,'legacy-file:scene.mp4']);q.onsuccess=()=>store.put({...q.result,blob:new Blob(['corrupt'])});tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error);});
 await expect(restoreMigrationBackup(db,'histoviva')).rejects.toThrow('Asset checksum mismatch');
 expect((await s.listProjects('histoviva')).length).toBe(2);
 }finally{s.close();}
});
test('Drive verification checks exact metadata and distinguishes authorization failure',async()=>{
 const ref={name:'scene.mp4',fileId:'fixtureFile123',folderId:'fixtureFolder123'};
 const data={id:ref.fileId,name:ref.name,parents:[ref.folderId],trashed:false,mimeType:'video/mp4'};
 const make=(body:unknown,status=200)=>createDriveAssetVerifier('fixture-token',(async()=>new Response(JSON.stringify(body),{status})) as typeof fetch);
 expect(await make(data)(ref)).toBe(true);
 expect(await make({...data,parents:['other']})(ref)).toBe(false);
 expect(await make({...data,trashed:true})(ref)).toBe(false);
 expect(await make({},404)(ref)).toBe(false);
 await expect(make({},403)(ref)).rejects.toThrow('HTTP 403');
});

test('confirmation rejects a draft changed after preview without creating a project',async()=>{
 const db=await openProjectDatabase(new IDBFactory()),s=new ProjectStorage(db);
 try{
 const raw=JSON.stringify(draft);
 const changed=JSON.stringify({...draft,verbaflow:{source_text:'Updated since preview'}});
 await expect(migrateLegacyDraft(db,local(changed),'histoviva',true,false,{raw,snapshots:[]})).rejects.toThrow('Draft changed since preview');
 expect(await s.listProjects('histoviva')).toEqual([]);
 }finally{s.close();}
});

test('reverse projection preserves typed settings without using another production draft',()=>{
 const preview=previewLegacyDraft(JSON.stringify({...draft,combine:{narrative_scenes:[scene],secret:'fixture-only'}}),'histoviva');
 const result=previewProjectProduction(preview.project,preview.payload);
 expect(result.draft.project.name).toBe('EP02');
 expect(result.draft.verbaflow.source_text).toBe('Narration');
 expect(result.draft.render_settings.video_fps).toBe(24);
 expect(result.draft.combine?.narrative_scenes).toEqual([scene]);
 expect(result.draft.render_settings.expected_video_filename).toBeUndefined();
 expect(JSON.stringify(result)).not.toContain('fixture-only');
 expect(result.omitted).toContain('binary assets and external file availability not migrated');
 expect(()=>previewProjectProduction({...preview.project,archived:true},preview.payload)).toThrow();
 expect(()=>previewProjectProduction(preview.project,{...preview.payload,script:'-----BEGIN PRIVATE KEY-----'})).toThrow();
});

test('production copies are revision-scoped, resumable and never overwrite the shared draft',()=>{
 const preview=previewLegacyDraft(JSON.stringify(draft),'histoviva');
 const values=new Map<string,string>([[LEGACY_DRAFT_KEY,'original shared draft']]);
 const storage={getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>{values.set(key,value);}} as unknown as Storage;
 const first=openProjectProductionCopy(storage,preview.project,preview.payload);
 expect(first.resumed).toBe(false);
 expect(first.key).toBe(projectProductionDraftKey(preview.project));
 expect(values.get(LEGACY_DRAFT_KEY)).toBe('original shared draft');
 const edited=JSON.stringify({...JSON.parse(values.get(first.key)!),verbaflow:{source_text:'Edited copy'}});
 values.set(first.key,edited);
 expect(openProjectProductionCopy(storage,preview.project,preview.payload).resumed).toBe(true);
 expect(values.get(first.key)).toBe(edited);
 const second=openProjectProductionCopy(storage,{...preview.project,revision:2},preview.payload);
 expect(second.key).not.toBe(first.key);
 expect(second.resumed).toBe(false);
 expect(values.get(first.key)).toBe(edited);
 expect(values.get(LEGACY_DRAFT_KEY)).toBe('original shared draft');
 values.set(second.key,'invalid');
 expect(()=>openProjectProductionCopy(storage,{...preview.project,revision:2},preview.payload)).toThrow();
 expect(values.get(second.key)).toBe('invalid');
});

test('production return retains library-only modules and scene summaries',()=>{
 const preview=previewLegacyDraft(JSON.stringify(draft),'histoviva');
 const original={...preview.payload,legacyExtras:{...preview.payload.legacyExtras,voice:{selectedVoiceId:'voice-original'}},production:{...preview.payload.production!,scenes:[{id:'summary',text:'Library summary',durationSec:5}]}};
 const returned=previewProductionReturn(JSON.stringify({...draft,project:{...draft.project,name:'Different name'},verbaflow:{source_text:'Updated narration'}}),preview.project,original);
 expect(returned.payload.script).toBe('Updated narration');
 expect(returned.payload.legacyExtras?.voice?.selectedVoiceId).toBe('voice-original');
 expect(returned.payload.production?.scenes).toEqual(original.production.scenes);
 expect(returned.omitted).toContain('library project name unchanged');
 expect(original.script).toBe('Narration');
 expect(()=>previewProductionReturn(JSON.stringify(draft),{...preview.project,archived:true},original)).toThrow();
});

test('full library-production-library cycle creates a revision and rejects stale updates',async()=>{
 const db=await openProjectDatabase(new IDBFactory()),store=new ProjectStorage(db);
 const {WorkspaceProjectContext}=await import('../src/utils/workspaceProjectContext');
 const ctx=new WorkspaceProjectContext(store);
 const shared=JSON.stringify(draft);
 const values=new Map<string,string>([[LEGACY_DRAFT_KEY,shared]]);
 const storage={getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>{values.set(key,value);}} as unknown as Storage;
 try{
  const imported=await migrateLegacyDraft(db,storage,'histoviva',true);
  if(imported.status==='missing')throw new Error('Missing import');
  const scope={workspaceId:imported.workspaceId,projectId:imported.projectId};
  const before=await ctx.read(scope);
  const other=await ctx.create('the_whisker_trio','Other channel');
  const copy=openProjectProductionCopy(storage,before.project,before.payload!);
  const seed=JSON.parse(values.get(copy.key)!);
  seed.verbaflow.source_text='Revised narration';
  seed.render_settings.video_fps=60;
  const raw=JSON.stringify(seed);storage.setItem(copy.key,raw);
  const returned=previewProductionReturn(raw,before.project,before.payload!);
  const after=await ctx.save(scope,before.project.revision,returned.payload);
  expect(after.project.revision).toBe(before.project.revision+1);
  expect(after.payload?.script).toBe('Revised narration');
  expect(after.payload?.production?.fps).toBe(60);
  await expect(ctx.save(scope,before.project.revision,returned.payload)).rejects.toThrow('Project revision conflict');
  expect((await ctx.read({workspaceId:'the_whisker_trio',projectId:other.project.projectId})).payload).toEqual(other.payload);
  expect(storage.getItem(LEGACY_DRAFT_KEY)).toBe(shared);
  expect(storage.getItem(copy.key)).toBe(raw);
  const next=openProjectProductionCopy(storage,after.project,after.payload!);
  expect(next.key).not.toBe(copy.key);
  expect(JSON.parse(storage.getItem(next.key)!).verbaflow.source_text).toBe('Revised narration');
 }finally{store.close();}
});

test('SEO production state is seeded independently and explicitly returned',()=>{
 const preview=previewLegacyDraft(JSON.stringify(draft),'histoviva');
 const seo={tone:'Historical Doc',selectedTitleId:'A',titles:[{id:'A',category:'Intrigue',categoryRu:'Интрига',title:'Original'}],description:'Original description',tagsString:'history'};
 const original={...preview.payload,legacyExtras:{...preview.payload.legacyExtras,seo}};
 const values=new Map<string,string>([[LEGACY_DRAFT_KEY,JSON.stringify(draft)],['ac_youtube_seo_state_v1','shared SEO']]);
 const storage={getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>{values.set(key,value);}} as unknown as Storage;
 const copy=openProjectProductionCopy(storage,preview.project,original);
 expect(JSON.parse(storage.getItem(copy.key+':seo')!)).toEqual(seo);
 const edited=JSON.stringify({...seo,description:'Revised description'});
 storage.setItem(copy.key+':seo',edited);
 expect(openProjectProductionCopy(storage,preview.project,original).resumed).toBe(true);
 expect(storage.getItem(copy.key+':seo')).toBe(edited);
 const returned=previewProductionReturn(storage.getItem(copy.key)!,preview.project,original,edited);
 expect(returned.payload.legacyExtras?.seo?.description).toBe('Revised description');
 expect(storage.getItem('ac_youtube_seo_state_v1')).toBe('shared SEO');
});

test('voice and thumbnail settings round-trip without overwriting shared preferences',()=>{
 const preview=previewLegacyDraft(JSON.stringify(draft),'histoviva');
 const voice={activeAccount:'4',activeEngine:'edgetts',selectedLang:'English US',selectedGender:'all',selectedVoiceId:'Original voice',favorites:['Original voice']};
 const thumbnails={A:{topText:'Original title',bottomText:'Original subtitle'}};
 const original={...preview.payload,legacyExtras:{...preview.payload.legacyExtras,voice,thumbnails}};
 const values=new Map<string,string>([[LEGACY_DRAFT_KEY,JSON.stringify(draft)],['aether_voice_settings','shared voice'],['aether_thumb_abc_slots_v2','shared thumbnails']]);
 const storage={getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>{values.set(key,value);}} as unknown as Storage;
 const copy=openProjectProductionCopy(storage,preview.project,original);
 expect(JSON.parse(storage.getItem(copy.key+':voice')!)).toEqual(voice);
 expect(JSON.parse(storage.getItem(copy.key+':thumbnails')!)).toEqual(thumbnails);
 const editedVoice=JSON.stringify({...voice,selectedVoiceId:'Revised voice'});
 const editedThumbs=JSON.stringify({A:{...thumbnails.A,topText:'Revised title'}});
 storage.setItem(copy.key+':voice',editedVoice);storage.setItem(copy.key+':thumbnails',editedThumbs);
 expect(openProjectProductionCopy(storage,preview.project,original).resumed).toBe(true);
 const returned=previewProductionReturn(storage.getItem(copy.key)!,preview.project,original,null,editedVoice,editedThumbs);
 expect(returned.payload.legacyExtras?.voice?.selectedVoiceId).toBe('Revised voice');
 expect(returned.payload.legacyExtras?.thumbnails?.A?.topText).toBe('Revised title');
 expect(storage.getItem('aether_voice_settings')).toBe('shared voice');
 expect(storage.getItem('aether_thumb_abc_slots_v2')).toBe('shared thumbnails');
});

import {loadProductionConnectionTargets,saveProductionConnectionTargets} from '../src/utils/aetherPersistence';
test('production routing targets never inherit the shared Drive folder or persist credentials',()=>{
 const values=new Map<string,string>([['ac_gdrive_folder_id','shared-folder'],['ac_gh_repo','shared-repo']]);
 const storage={getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>{values.set(k,v);}};
 const defaults={repo:'shared-repo',branch:'main'};
 const a='nexus-production-copy:histoviva:a:1',b='nexus-production-copy:the_whisker_trio:b:1';
 expect(loadProductionConnectionTargets(storage,a,defaults)).toEqual({...defaults,driveFolderId:''});
 const targets={repo:'render-repo',branch:'test',driveFolderId:'folder-a',github_token:'fixture-secret'};
 saveProductionConnectionTargets(storage,a,targets);
 expect(loadProductionConnectionTargets(storage,a,defaults)).toEqual({repo:'render-repo',branch:'test',driveFolderId:'folder-a'});
 expect(loadProductionConnectionTargets(storage,b,defaults)).toEqual({...defaults,driveFolderId:''});
 expect(values.get(a+':targets')).not.toContain('fixture-secret');
 expect(values.get('ac_gdrive_folder_id')).toBe('shared-folder');
 expect(values.get('ac_gh_repo')).toBe('shared-repo');
});

test('production media snapshot verifies checksums and project ownership',async()=>{
 const db=await openProjectDatabase(new IDBFactory()),store=new ProjectStorage(db);
 try{
  const preview=previewLegacyDraft(JSON.stringify(draft),'histoviva');
  await store.createProject(preview.project,preview.payload);
  const p=preview.project;
  await store.putAsset(p.workspaceId,p.projectId,{assetId:'fixture-media',name:'clip.mp4',blob:new Blob(['fixture clip'],{type:'video/mp4'})});
  const assets=await store.readProductionAssets(p.workspaceId,p.projectId,p.revision);
  expect(assets.length).toBe(1);
  expect(await assets[0].blob.text()).toBe('fixture clip');
  await expect(store.readProductionAssets('the_whisker_trio',p.projectId,p.revision)).rejects.toThrow('Production asset scope conflict');
  await expect(store.readProductionAssets(p.workspaceId,p.projectId,p.revision+1)).rejects.toThrow('Production asset scope conflict');
  await new Promise<void>((resolve,reject)=>{const tx=db.transaction('project_assets','readwrite'),os=tx.objectStore('project_assets'),req=os.get([p.projectId,'fixture-media']);req.onsuccess=()=>os.put({...req.result,blob:new Blob(['modified'])});tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error);});
  await expect(store.readProductionAssets(p.workspaceId,p.projectId,p.revision)).rejects.toThrow('Asset checksum mismatch');
  expect(await assets[0].blob.text()).toBe('fixture clip');
 }finally{store.close();}
});

test('return media and project revision commit atomically and keep original files',async()=>{
 const db=await openProjectDatabase(new IDBFactory()),store=new ProjectStorage(db);
 const {WorkspaceProjectContext}=await import('../src/utils/workspaceProjectContext');
 const ctx=new WorkspaceProjectContext(store);
 try{
  const preview=previewLegacyDraft(JSON.stringify(draft),'histoviva');
  const p=preview.project,scope={workspaceId:p.workspaceId,projectId:p.projectId};
  await store.createProject(p,preview.payload);
  await store.putAsset(p.workspaceId,p.projectId,{assetId:'original-audio',name:'voice.mp3',blob:new Blob(['original'],{type:'audio/mpeg'})});
  const incoming=[{name:'voice.mp3',blob:new Blob(['new voice'],{type:'audio/mpeg'})}];
  const after=await ctx.save(scope,p.revision,{...preview.payload,script:'Revised with media'},incoming);
  expect(after.project.revision).toBe(p.revision+1);
  const assets=await store.readProductionAssets(p.workspaceId,p.projectId,after.project.revision);
  expect(assets.length).toBe(2);
  expect(await assets.find(a=>a.assetId==='original-audio')!.blob.text()).toBe('original');
  expect(await assets.find(a=>a.assetId.startsWith('production-file:'))!.blob.text()).toBe('new voice');
  await expect(ctx.save(scope,p.revision,preview.payload,incoming)).rejects.toThrow();
  await expect(ctx.save(scope,after.project.revision,preview.payload,[...incoming,...incoming])).rejects.toThrow();
  await expect(ctx.save(scope,after.project.revision,preview.payload,[{name:'../unsafe.mp4',blob:new Blob(['x'])}])).rejects.toThrow();
  expect((await ctx.read(scope)).project.revision).toBe(after.project.revision);
  expect((await store.listAssets(p.workspaceId,p.projectId)).length).toBe(2);
  expect(await store.listAssets('the_whisker_trio',p.projectId)).toEqual([]);
 }finally{store.close();}
});
