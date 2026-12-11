import {build} from 'esbuild';
import {writeFile} from 'node:fs/promises';
export async function runHistovivaContract(browser){
 const report={passed:false,completed:false,checks:[],blockers:[],external:[],pageErrors:[],note:'Original nine storage gates retained; legacy boundary refusals and derived readiness added; synthetic files only, no actual renderer dispatch or alignment.'};
 let ctx;
 try{
  const bundle=await build({stdin:{contents:`
 export {projectPayload,migrateHistovivaPayload} from './src/utils/projectPayload';
 export {narrativeScenes} from './src/utils/narrativeSceneProjection';
 export {checkHistovivaShotAssets,checkHistovivaProductionReadiness} from './src/utils/histovivaShotAssets';
 export {assertLegacyCompatible} from './src/utils/histovivaLegacyGate';
 export {hydrateCombine,captureCombine} from './src/utils/nativeCombineBinding';
 export {applyModulePatch} from './src/utils/scopedModulePersistence';
 export {validateScenarioInput,narrativeAssetIssues} from './src/utils/narrativeRenderIntegrity';
 export {serializeCompactDispatchJson} from './src/utils/manifestDispatch';
 export {dispatchNarrativeCandidate} from './src/utils/narrativeRemoteDispatch';
 export {parseV21ManifestObject} from './src/utils/manifestV21';
 export {AssetStore} from './src/components/art/assetStore';
 export {createAssetMetadata,createDerivative,assetDigest} from './src/components/art/assetMetadata';
 export {inspectVisualAsset} from './src/components/art/visualAssets';
 export {ProjectStorage,openProjectDatabase} from './src/utils/projectStorage';
 export {createProject} from './src/design-system/projectRegistry';
 export {ART_OPFS_ENABLED} from './src/components/art/artOpfsBytes';
 `,resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'iife',globalName:'HistovivaFixture',platform:'browser'});
  ctx=await browser.newContext({serviceWorkers:'block'});
  const url='http://127.0.0.1:4173/histoviva-contract';
  await ctx.route('**/*',r=>{if(r.request().url()===url)return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Histoviva contract fixture</title>'});report.external.push(r.request().url());return r.abort();});
  const page=await ctx.newPage();page.on('pageerror',e=>report.pageErrors.push(String(e)));page.on('websocket',w=>report.external.push(w.url()));
  await page.goto(url);await page.addScriptTag({content:bundle.outputFiles[0].text});
  const result=await page.evaluate(async()=>{
   const A=window.HistovivaFixture,checks=[];
   const assert=(value,message='assertion')=>{if(!value)throw Error(message);};
   const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
   const equal=(a,b)=>assert(JSON.stringify(stable(a))===JSON.stringify(stable(b)),'Mismatch: '+JSON.stringify(a)+' !== '+JSON.stringify(b));
   const rejects=async(fn,pattern)=>{try{await fn();}catch(e){assert(pattern.test(String(e)),String(e));return;}throw Error('Expected refusal');};
   const gate=async(name,fn)=>{try{checks.push({name,passed:true,detail:await fn()});}catch(e){checks.push({name,passed:false,error:String(e.stack||e)});}};
   const scene={scene_id:'scene-1',scene_index:1,file_name:'legacy.png',text_overlay:'',start_time:0,duration:10,transition:{type:'cut',duration_sec:0},prompt_ru:'Legacy prompt'};
   const legacy={schemaVersion:1,script:'Narration',seoScript:'',thumbnailTitle:'',thumbnailBadge:'',chapters:'',production:{fps:24,codec:'libx264',resolution:'1080p',loopHours:0,scenes:[],narrative_scenes:[scene]}};
   const migrated=A.migrateHistovivaPayload(legacy,'histoviva');
   const shot=(shot_id,extra={})=>({shot_id,image_prompt:'Historically reviewed illustration draft',motion_prompt:'',timing_status:'unresolved',sources:[],rights_status:'unknown',rights_evidence:'',review_status:'pending',review_evidence:'',...extra});
   const withShots=(shots)=>({...migrated,production:{...migrated.production,narrative_scenes:[{...scene,shots}]}});
   let storage,store;
   try{
    await gate('legacy projection and explicit migration',async()=>{
     equal(A.projectPayload(legacy),legacy);equal(A.projectPayload(legacy,'the_whisker_trio'),legacy);
     assert(migrated.schemaVersion===2);equal(migrated.production.narrative_scenes,[{...scene,shots:[]}]);
     equal(A.migrateHistovivaPayload(migrated,'histoviva'),migrated);equal(legacy.schemaVersion,1);
     await rejects(()=>A.migrateHistovivaPayload(legacy,'the_whisker_trio'),/workspace/);
     return {oldVersion:legacy.schemaVersion,newVersion:migrated.schemaVersion,shots:0,legacyTimingUnchanged:true};
    });
    await gate('version workspace and downgrade projection gates',async()=>{
     await rejects(()=>A.projectPayload(migrated),/workspace/);await rejects(()=>A.projectPayload(migrated,'the_whisker_trio'),/workspace/);
     await rejects(()=>A.projectPayload({...migrated,schemaVersion:3},'histoviva'),/schema/);
     await rejects(()=>A.projectPayload({...withShots([shot('one')]),schemaVersion:1},'histoviva'),/require payload v2/);
     await rejects(()=>A.projectPayload({...migrated,production:undefined},'histoviva'),/requires narrative/);
    });
    await gate('bounded allowlist and unresolved timing',async()=>{
     const input=withShots([shot('shot-1',{image_prompt:'Image prompt',motion_prompt:'Separate motion prompt',sources:['Archive reference'],extraSecret:'not persisted'})]);
     const p=A.projectPayload(input,'histoviva'),s=p.production.narrative_scenes[0].shots[0];
     equal(s.image_prompt,'Image prompt');equal(s.motion_prompt,'Separate motion prompt');equal(s.sources,['Archive reference']);assert(!('extraSecret'in s));assert(!('start_frame'in s));equal(s.timing_status,'unresolved');
     equal(A.projectPayload(JSON.parse(JSON.stringify(p)),'histoviva'),p);
     await rejects(()=>A.projectPayload(withShots([shot('s',{start_frame:12})]),'histoviva'),/timing/);
     await rejects(()=>A.projectPayload(withShots([shot('s',{timing_status:'exact'})]),'histoviva'),/timing/);
     await rejects(()=>A.projectPayload(withShots([shot('s',{asset_id:'a'})]),'histoviva'),/Histoviva/);
     await rejects(()=>A.projectPayload(withShots([shot('s',{rights_status:'cleared'})]),'histoviva'),/evidence/);
     await rejects(()=>A.projectPayload(withShots([shot('s',{review_status:'reviewed'})]),'histoviva'),/evidence/);
     await rejects(()=>A.projectPayload(withShots([shot('s',{image_prompt:'x'.repeat(8193)})]),'histoviva'),/text/);
     await rejects(()=>A.projectPayload(withShots([shot('same'),shot('same')]),'histoviva'),/Duplicate/);
     const x=withShots([shot('same')]);x.production.narrative_scenes.push({...scene,scene_id:'scene-2',scene_index:2,shots:[shot('same')]});
     await rejects(()=>A.projectPayload(x,'histoviva'),/Duplicate/);
    });
    await gate('100 unique shots without requiring 100 assets',async()=>{
     const p=A.projectPayload(withShots(Array.from({length:100},(_,i)=>shot('shot-'+i))),'histoviva');equal(p.production.narrative_scenes[0].shots.length,100);
     equal(A.projectPayload(JSON.parse(JSON.stringify(p)),'histoviva'),p);
     await rejects(()=>A.projectPayload(withShots(Array.from({length:1001},(_,i)=>shot('x'+i))),'histoviva'),/shots/);
    });
    storage=new A.ProjectStorage(await A.openProjectDatabase());store=await A.AssetStore.open();
    let p=A.createProject('histoviva','Contract fixture');
    await storage.createProject(p,legacy);
    const storedLegacy=await storage.getPayload(p.workspaceId,p.projectId);
    equal(storedLegacy,legacy);
    p=await storage.saveProject(p,p.revision,A.migrateHistovivaPayload(storedLegacy,'histoviva'));
    const f=await (async()=>{const c=document.createElement('canvas');c.width=64;c.height=32;const g=c.getContext('2d');g.fillStyle='#aa8844';g.fillRect(0,0,64,32);return new File([await new Promise(ok=>c.toBlob(ok,'image/png'))],'fixture.png',{type:'image/png',lastModified:1700000000000});})();
    const inspected=await A.inspectVisualAsset(f),metadata=await A.createAssetMetadata(f);
    const original={id:'original',category:'image',file:f,metadata,...inspected};
    await store.add(p,original);
    await store.add(p,{id:'legacy',category:'image',file:f,...inspected});
    await store.add(p,{...original,id:'retired'});await store.remove(p,'retired');
    const derivative=await A.createDerivative(original,f,'derivative');await store.addDerivative(p,derivative,()=>true);
    const foreign=A.createProject('histoviva','Other project');await storage.createProject(foreign,legacy);await store.add(foreign,original);
    const binding={asset_id:'original',asset_project_id:p.projectId,sha256:metadata.sha256,provenance_revision:0};
    const shots=[shot('match',binding),shot('reuse',binding),shot('unbound'),shot('foreign',{...binding,asset_project_id:foreign.projectId}),shot('missing',{...binding,asset_id:'retired'}),shot('legacy',{...binding,asset_id:'legacy'}),shot('stale-hash',{...binding,sha256:'0'.repeat(64)}),shot('stale-revision',{...binding,provenance_revision:1}),shot('derivative',{...binding,asset_id:'derivative'}),shot('review-record',{...binding,sources:['Synthetic test source'],rights_status:'cleared',rights_evidence:'Fixture only',review_status:'reviewed',review_evidence:'Fixture only'})];
    const canonical=A.projectPayload(withShots(shots),'histoviva');
    await gate('IndexedDB migration save reopen and downgrade protection',async()=>{
     p=await storage.saveProject(p,p.revision,canonical);
     const reopen=new A.ProjectStorage(await A.openProjectDatabase());try{equal(await reopen.getPayload(p.workspaceId,p.projectId),canonical);}finally{reopen.close();}
     await rejects(()=>storage.saveProject(p,p.revision,legacy),/downgrade/);equal((await storage.getSnapshot(p.workspaceId,p.projectId)).project.revision,p.revision);equal(await storage.getPayload(p.workspaceId,p.projectId),canonical);
     await rejects(()=>storage.saveProject({...p,workspaceId:'the_whisker_trio'},p.revision,canonical),/workspace/);
     return {revision:p.revision,shotCount:shots.length};
    });
    await gate('existing ArtStore scoped resolution and actual hashes',async()=>{
     const r=await A.checkHistovivaShotAssets(p);equal(r.map(x=>[x.shot_id,x.status]),[['match','matched'],['reuse','matched'],['unbound','unbound'],['foreign','foreign'],['missing','missing'],['legacy','legacy'],['stale-hash','stale'],['stale-revision','stale'],['derivative','matched'],['review-record','matched']]);
     equal(await A.assetDigest(f),metadata.sha256);equal((await store.list(foreign)).length,1);assert(A.ART_OPFS_ENABLED===false);return r;
    });
    await gate('project backup JSON roundtrip and copied scope refusal',async()=>{
     const archive=await storage.exportProject(p.workspaceId,p.projectId,p.revision);
     const imported=await storage.importProject('histoviva',JSON.parse(JSON.stringify(archive)));
     const duplicate=await storage.duplicateProject('histoviva',p.projectId,p.revision,'Duplicate fixture');
     assert(imported.projectId!==p.projectId&&duplicate.projectId!==p.projectId);
     for(const copy of [imported,duplicate]){
      equal(await storage.getPayload('histoviva',copy.projectId),canonical);
      const r=await A.checkHistovivaShotAssets(copy);
      assert(r.every(x=>x.status===(x.shot_id==='unbound'?'unbound':'foreign')));
     }
     await rejects(()=>storage.importProject('the_whisker_trio',archive),/Workspace mismatch/);
     equal(await storage.getPayload('histoviva',p.projectId),canonical);
     return {archiveVersion:archive.version,payloadVersion:archive.content.payload.schemaVersion,sourceUnchanged:true,copiesForeign:true};
    });
    await gate('provenance revision invalidates prior visual binding',async()=>{
     await store.saveProvenance(p,'original',undefined,{sourceType:'illustration',sourceUrl:'',author:'Fixture',license:'Unverified',comment:'Changed',reconstruction:false},0);
     const r=await A.checkHistovivaShotAssets(p),find=id=>r.find(x=>x.shot_id===id)?.status;
     equal(find('match'),'stale');equal(find('reuse'),'stale');equal(find('derivative'),'stale');equal(find('review-record'),'stale');
     equal(await storage.getPayload('histoviva',p.projectId),canonical);
     equal((await store.list(p)).find(x=>x.id==='original').metadata.licenseStatus,'unknown');
     await rejects(()=>A.checkHistovivaShotAssets({...p,revision:p.revision-1}),/revision/);
     return r;
    });
    await gate('legacy Ambient and V1 project backup remain v1',async()=>{
     const a=A.createProject('the_whisker_trio','Ambient fixture');await storage.createProject(a,legacy);
     const archived=await storage.exportProject(a.workspaceId,a.projectId,a.revision),copy=await storage.importProject(a.workspaceId,archived);
     equal(await storage.getPayload(a.workspaceId,copy.projectId),legacy);equal(archived.content.payload.schemaVersion,1);
     await rejects(()=>A.checkHistovivaShotAssets(a),/Invalid Histoviva project/);
    });
    await gate('legacy boundaries reject canonical or raw shot data before projection or dispatch',async()=>{
     const pattern=/Histoviva v2 requires a compatible editor and renderer/;
     const raw={scenes:[{...scene,shots:[]}]};
     const disguised={schemaVersion:1,production:{narrative_scenes:[{...scene,shots:[]}]}};
     for(const v of [migrated,canonical,raw,disguised,{content:{payload:canonical}},{timeline:{scenes:raw.scenes}},[{shot_id:'x'}]]){
      await rejects(()=>A.assertLegacyCompatible(v),pattern);
     }
     await rejects(()=>A.hydrateCombine(canonical),pattern);
     await rejects(()=>A.captureCombine(canonical,{}),pattern);
     await rejects(()=>A.captureCombine(legacy,{narrative_scenes:raw.scenes}),pattern);
     await rejects(()=>A.applyModulePatch(canonical,{module:'verbaflow',script:'x',chapters:''}),pattern);
     await rejects(()=>A.applyModulePatch(legacy,{module:'combine',narrativeScenes:raw.scenes}),pattern);
     await rejects(()=>A.validateScenarioInput(raw),pattern);
     await rejects(()=>A.parseV21ManifestObject(canonical),pattern);
     await rejects(()=>A.narrativeAssetIssues(raw),pattern);
     await rejects(()=>A.serializeCompactDispatchJson(canonical),pattern);
     let requests=0;const request=async()=>{requests++;throw Error('Unexpected network');};
     for(const v of [canonical,raw,{content:{payload:canonical}}])await rejects(()=>A.dispatchNarrativeCandidate(JSON.stringify(v),'preview',crypto.randomUUID(),'fixture-only',new AbortController().signal,request,true),pattern);
     equal(requests,0);
     A.assertLegacyCompatible(legacy);A.hydrateCombine(legacy);A.validateScenarioInput({scenes:[scene]});A.parseV21ManifestObject({scenes:[scene]});
     const plain={scenes:[scene]};equal(A.serializeCompactDispatchJson(plain).payload,JSON.stringify(plain));
     equal(await storage.getPayload(p.workspaceId,p.projectId),canonical);
     return {legacyPassed:true,blockedBeforeNetwork:true,requests,sourceUnchanged:true};
    });
    await gate('derived readiness blocks every unresolved shot and never infers review from hash match',async()=>{
     const r=await A.checkHistovivaProductionReadiness(p);
     assert(r.ready===false&&r.blockers.includes('renderer-incompatible')&&r.blockers.includes('alignment-unavailable'));
     equal(r.shots.length,10);
     const row=id=>r.shots.find(s=>s.shot_id===id);
     for(const s of r.shots){assert(s.ready===false&&s.reasons.includes('timing-unresolved'));if(s.status!=='matched')assert(s.reasons.includes('asset-'+s.status)&&s.reasons.includes('rights-unconfirmed')&&s.reasons.includes('review-unconfirmed'));}
     const matched=row('stale-revision');equal(matched.status,'matched');assert(!matched.rightsRecorded&&!matched.reviewRecorded);assert(matched.reasons.includes('rights-unconfirmed')&&matched.reasons.includes('review-unconfirmed'));
     const reviewed=row('review-record');assert(reviewed.rightsRecorded&&reviewed.reviewRecorded);equal(reviewed.status,'stale');assert(reviewed.reasons.includes('rights-unconfirmed')&&reviewed.reasons.includes('review-unconfirmed'));
     for(const [id,status] of [['unbound','unbound'],['foreign','foreign'],['missing','missing'],['legacy','legacy'],['stale-hash','stale']])equal(row(id).status,status);
     equal(await storage.getPayload(p.workspaceId,p.projectId),canonical);
     await rejects(()=>A.checkHistovivaProductionReadiness({...p,revision:p.revision-1}),/revision/);
     return r;
    });
    await gate('empty registry and genuine corrupted local File are blocked',async()=>{
     const empty=A.createProject('histoviva','Empty contract fixture');await storage.createProject(empty,migrated);
     const er=await A.checkHistovivaProductionReadiness(empty);assert(er.ready===false&&er.blockers.includes('no-shots')&&er.blockers.includes('empty-scene-shots'));equal(er.shots,[]);
     let damaged=A.createProject('histoviva','Corrupt fixture');await storage.createProject(damaged,migrated);
     await store.add(damaged,original);
     const bs={...binding,asset_project_id:damaged.projectId};
     const good=withShots([shot('damaged',{...bs,sources:['Fixture'],rights_status:'cleared',rights_evidence:'Fixture only',review_status:'reviewed',review_evidence:'Fixture only'}),shot('restricted',{...bs,rights_status:'restricted',review_status:'rejected'})]);
     damaged=await storage.saveProject(damaged,damaged.revision,good);
     const before=await A.checkHistovivaProductionReadiness(damaged);
     equal(before.shots[0].status,'matched');equal(before.shots[0].reasons,['timing-unresolved']);assert(before.ready===false);
     assert(before.shots[1].reasons.includes('rights-unconfirmed')&&before.shots[1].reasons.includes('review-unconfirmed'));
     const bytes=new Uint8Array(await f.arrayBuffer());bytes[bytes.length-1]^=1;
     const replacement=new File([bytes],f.name,{type:f.type,lastModified:f.lastModified});
     assert(replacement.size===f.size&&await A.assetDigest(replacement)!==metadata.sha256);
     // Test-only corruption of the isolated synthetic catalog, never a production writer.
     const db=await new Promise((ok,no)=>{const req=indexedDB.open('nexus-art-assets-v1',3);req.onsuccess=()=>ok(req.result);req.onerror=()=>no(req.error);});
     try{await new Promise((ok,no)=>{const tx=db.transaction('catalogs','readwrite'),catalog=tx.objectStore('catalogs'),key=JSON.stringify([damaged.workspaceId,damaged.projectId]),req=catalog.get(key);req.onsuccess=()=>{catalog.put(req.result.map(a=>a.id==='original'?{...a,file:replacement}:a),key);};tx.oncomplete=ok;tx.onabort=()=>no(tx.error);});}finally{db.close();}
     const after=await A.checkHistovivaProductionReadiness(damaged);
     assert(after.shots.every(s=>s.status==='corrupt'&&s.reasons.includes('asset-corrupt')&&s.reasons.includes('rights-unconfirmed')&&s.reasons.includes('review-unconfirmed')&&s.reasons.includes('timing-unresolved')));
     equal(await storage.getPayload(damaged.workspaceId,damaged.projectId),A.projectPayload(good,'histoviva'));
     equal(await A.assetDigest((await store.list(foreign))[0].file),metadata.sha256);
     return {empty:er,before,after,actualBytesChanged:true,independentProjectUnchanged:true};
    });
    await storage.setActiveProject('histoviva',p.projectId);
    return {checks,ui:{v2:p.projectId,v1:foreign.projectId,payload:canonical,revision:p.revision}};
   }finally{store?.close();storage?.close();}
  });
  report.checks=result.checks;
  const ui={name:'actual legacy editor v2 read-only guard desktop and mobile',passed:false};
  try{
   await ctx.unroute('**/*');
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin==='http://127.0.0.1:4173'||u.protocol==='data:'||u.protocol==='blob:')return r.continue();report.external.push(r.request().url());return r.abort();});
   await page.setViewportSize({width:1600,height:1000});await page.goto('http://127.0.0.1:4173/story-nexus-studio/');
   const blocked=page.locator('[data-histoviva-v2-blocked]'),nav=page.locator('.neon-dashboard-nav'),buttons=nav.locator('button'),picker=page.getByRole('combobox',{name:'Isolated project'});
   const assertBlocked=async()=>{if(await buttons.count()!==7||await nav.locator('button:enabled').count()||await page.locator('.nexus-workspace-content,.nexus-production-workbench').count()||await picker.inputValue()!==result.ui.v2)throw Error('v2 mounted or enabled legacy editor');};
   await blocked.waitFor({state:'visible',timeout:30000});
   await assertBlocked();
   await page.locator('#crown-splash').waitFor({state:'detached',timeout:30000});
   const noticeVisible=async()=>{const bounds=await blocked.evaluate(el=>{const r=el.getBoundingClientRect();return {top:r.top,bottom:r.bottom,viewport:innerHeight,aboveLibrary:r.bottom<=document.getElementById('nexus-project-library').getBoundingClientRect().top};});if(bounds.top<0||bounds.bottom>bounds.viewport||!bounds.aboveLibrary)throw Error('v2 warning outside initial viewport '+JSON.stringify(bounds));return bounds;};
   const desktopNotice=await noticeVisible();
   await page.screenshot({path:'screenshots/histoviva-v2-blocked-desktop.png',fullPage:true});
   await page.setViewportSize({width:390,height:844});
   await blocked.waitFor({state:'visible'});
   const layout=await page.evaluate(()=>({viewport:innerWidth,documentWidth:document.documentElement.scrollWidth}));
   if(layout.documentWidth>layout.viewport+1)throw Error('v2 mobile overflow '+JSON.stringify(layout));
   const mobileNotice=await noticeVisible();
   await page.screenshot({path:'screenshots/histoviva-v2-blocked-mobile.png',fullPage:true});
   await picker.selectOption(result.ui.v1);await blocked.waitFor({state:'detached'});
   const script=nav.locator('button[title="Nexus Script"]');await script.waitFor({state:'visible'});
   await script.click();await page.locator('.nexus-workspace-content[data-studio="verbaflow"]').waitFor({state:'visible'});
   if(await blocked.count())throw Error('v1 blocked unexpectedly');
   await page.getByRole('button',{name:'Библиотека проектов',exact:true}).click();await picker.waitFor({state:'visible'});
   await picker.selectOption(result.ui.v2);await blocked.waitFor({state:'visible'});
   await page.reload();await blocked.waitFor({state:'visible'});
   await assertBlocked();
   // Serve the existing test bundle as a same-origin external script, without bypassing CSP.
   const fixtureScript=new URL('/__recovery_fixture__/histoviva-contract.js',page.url()).href;
   await ctx.route(fixtureScript,r=>r.fulfill({contentType:'application/javascript',body:bundle.outputFiles[0].text}));
   try{await page.addScriptTag({url:fixtureScript});}finally{await ctx.unroute(fixtureScript);}
   const snapshot=await page.evaluate(async id=>{const A=window.HistovivaFixture,s=new A.ProjectStorage(await A.openProjectDatabase());try{return await s.getSnapshot('histoviva',id);}finally{s.close();}},result.ui.v2);
   const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
   if(snapshot.project.revision!==result.ui.revision||JSON.stringify(stable(snapshot.payload))!==JSON.stringify(stable(result.ui.payload)))throw Error('Blocked project mutated');
   ui.passed=true;ui.detail={layout,desktopNotice,mobileNotice,splashRemoved:true,legacyModulesAbsent:true,v1Available:true,reloadBlocked:true,payloadUnchanged:true,revisionUnchanged:true,screenshots:['histoviva-v2-blocked-desktop.png','histoviva-v2-blocked-mobile.png']};
  }catch(e){ui.error=String(e.stack||e);}
  report.checks.push(ui);report.blockers=report.checks.filter(x=>!x.passed);report.completed=true;
  report.passed=report.checks.length===13&&report.checks.every(x=>x.passed)&&report.external.length===0&&report.pageErrors.length===0;
 }catch(e){report.blockers.push({setup:String(e.stack||e)});}
 finally{if(ctx)await ctx.close();await writeFile('screenshots/histoviva-contract.json',JSON.stringify(report,null,2));}
 if(!report.passed)throw Error('Histoviva contract acceptance failed: '+JSON.stringify(report.blockers));
}
