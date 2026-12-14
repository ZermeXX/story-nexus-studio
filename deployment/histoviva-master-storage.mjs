import {build} from 'esbuild';
import {writeFile} from 'node:fs/promises';
export async function runHistovivaMasterStorage(browser){
 const report={passed:false,completed:false,checks:[],external:[],pageErrors:[],blockers:[]};
 let ctx;
 try{
  const bundle=await build({stdin:{contents:`
 export {ProjectStorage,openProjectDatabase} from './src/utils/projectStorage';
 export {createProject} from './src/design-system/projectRegistry';
 export {checkHistovivaMasterBinding} from './src/utils/histovivaMasterBinding';
 `,resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'iife',globalName:'MasterFixture',platform:'browser'});
  ctx=await browser.newContext({serviceWorkers:'block'});
  const url='http://127.0.0.1:4173/histoviva-master-storage';
  await ctx.route('**/*',r=>{if(r.request().url()===url)return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Local master storage fixture</title>'});report.external.push(r.request().url());return r.abort()});
  const page=await ctx.newPage();page.on('pageerror',e=>report.pageErrors.push(String(e)));page.on('websocket',w=>report.external.push(w.url()));
  await page.goto(url);await page.addScriptTag({content:bundle.outputFiles[0].text});
  report.checks=await page.evaluate(async()=>{
   const A=window.MasterFixture,checks=[];
   const assert=(v,m='assertion failed')=>{if(!v)throw Error(m)};
   const eq=(a,b)=>assert(JSON.stringify(a)===JSON.stringify(b),'Mismatch');
   const rejects=async(fn,re)=>{try{await fn()}catch(e){assert(re.test(String(e)),String(e));return}throw Error('Expected refusal')};
   const gate=async(name,fn)=>{try{await fn();checks.push({name,passed:true})}catch(e){checks.push({name,passed:false,error:String(e.stack||e)})}};
   const source='Rome 44',spoken='Rome forty-four',map=[{source_start:0,source_end:5,spoken_start:0,spoken_end:5,kind:'copy'},{source_start:5,source_end:7,spoken_start:5,spoken_end:15,kind:'replace',reason:'number pronunciation'}];
   function wav(value=0){const a=new Uint8Array(48),v=new DataView(a.buffer);for(const [o,t] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])a.set(new TextEncoder().encode(t),o);v.setUint32(4,40,true);v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);v.setUint32(40,4,true);a[44]=value;return new Blob([a]);}
   const payload={schemaVersion:2,script:source,seoScript:'',thumbnailTitle:'',thumbnailBadge:'',chapters:'',production:{fps:24,codec:'libx264',resolution:'1080p',loopHours:0,scenes:[],narrative_scenes:[]}};
   let db=new A.ProjectStorage(await A.openProjectDatabase()),p=A.createProject('histoviva','Master fixture'),binding;
   const scope='histoviva';
   const snapshot=()=>db.getSnapshot(scope,p.projectId);
   try{
    await db.createProject(p,payload);
    await gate('bind actual bytes and persist metadata only',async()=>{
     p=await db.bindHistovivaMaster(p.projectId,p.revision,spoken,map,wav());const s=await snapshot();binding=s.payload.histoviva_master;
     assert(p.revision===2&&binding.revision===2&&binding.project_id===p.projectId);assert(binding.audio_text_verified===false&&binding.alignment_status==='unresolved');
     eq(await A.checkHistovivaMasterBinding(binding,p.projectId,p.revision,source,spoken,map,wav()),'current');
     const backup=await db.exportProject(scope,p.projectId,p.revision);eq(backup.content.assets,[]);
    });
    await gate('reopen IndexedDB and preserve exact binding',async()=>{db.close();db=new A.ProjectStorage(await A.openProjectDatabase());eq((await snapshot()).payload.histoviva_master,binding)});
    await gate('revision conflict leaves original unchanged',async()=>{await rejects(()=>db.bindHistovivaMaster(p.projectId,1,spoken,map,wav(1)),/scope conflict/);eq((await snapshot()).payload.histoviva_master,binding)});
    await gate('concurrent writers only one succeeds',async()=>{const results=await Promise.allSettled([db.bindHistovivaMaster(p.projectId,p.revision,spoken,map,wav()),db.bindHistovivaMaster(p.projectId,p.revision,spoken,map,wav(1))]);assert(results.filter(x=>x.status==='fulfilled').length===1);const s=await snapshot();p=s.project;binding=s.payload.histoviva_master;assert(p.revision===3)});
    await gate('normal save and create cannot forge master',async()=>{const s=await snapshot();const forged={...binding,revision:p.revision+1,master_audio:{...binding.master_audio,sha256:'0'.repeat(64)}};await rejects(()=>db.saveProject(p,p.revision,{...s.payload,histoviva_master:forged}),/Use bindHistovivaMaster/);await rejects(()=>db.createProject(A.createProject(scope,'Forged'),{...payload,histoviva_master:forged}),/Use bindHistovivaMaster/);eq((await snapshot()).payload.histoviva_master,binding)});
    await gate('backup import preserves history but not authority',async()=>{const archive=await db.exportProject(scope,p.projectId,p.revision);const copy=await db.importProject(scope,JSON.parse(JSON.stringify(archive)));const b=(await db.getSnapshot(scope,copy.projectId)).payload.histoviva_master;eq(b,binding);eq(await A.checkHistovivaMasterBinding(b,copy.projectId,copy.revision,source,spoken,map,wav()),'stale');const changed=JSON.parse(JSON.stringify(archive));changed.content.payload.histoviva_master.master_audio.sha256='0'.repeat(64);await rejects(()=>db.importProject(scope,changed),/checksum/);});
    await gate('runtime private writer cannot be called through JavaScript',async()=>{
     assert(typeof db.saveProjectInternal==='undefined');
     assert(typeof db['#saveProjectInternal']==='undefined');
     const s=await snapshot(),forged={...binding,project_id:p.projectId,revision:p.revision+1,master_audio:{...binding.master_audio,sha256:'0'.repeat(64)}};
     await rejects(()=>db.saveProject(p,p.revision,{...s.payload,histoviva_master:forged},[],true),/Use bindHistovivaMaster/);
     eq((await snapshot()).payload.histoviva_master,binding);
    });
    await gate('recomputed backup checksum cannot establish current binding in imported scope',async()=>{
     const archive=await db.exportProject(scope,p.projectId,p.revision);
     const rehash=async a=>{a.sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(a.content)))),b=>b.toString(16).padStart(2,'0')).join('');return a};
     const forged=JSON.parse(JSON.stringify(archive));
     Object.assign(forged.content.payload.histoviva_master,{project_id:p.projectId,revision:1});
     forged.content.payload.histoviva_master.master_audio.sha256='0'.repeat(64);
     const copy=await db.importProject(scope,await rehash(forged));
     const snap=await db.getSnapshot(scope,copy.projectId),b=snap.payload.histoviva_master;
     assert(copy.projectId!==b.project_id);eq(await A.checkHistovivaMasterBinding(b,copy.projectId,copy.revision,source,spoken,map,wav()),'stale');
     await rejects(()=>db.saveProject(copy,copy.revision,{...snap.payload,histoviva_master:{...b,project_id:copy.projectId,revision:copy.revision+1}}),/Use bindHistovivaMaster/);
     const invalid=JSON.parse(JSON.stringify(archive));invalid.content.payload.histoviva_master.audio_text_verified=true;
     await rehash(invalid);await rejects(()=>db.importProject(scope,invalid),/Invalid Histoviva master/);
     const wrong=JSON.parse(JSON.stringify(archive));await rehash(wrong);await rejects(()=>db.importProject('the_whisker_trio',wrong),/Workspace mismatch/);
     eq((await snapshot()).payload.histoviva_master,binding);
    });
    await gate('source edit and changed WAV invalidate historical binding',async()=>{const s=await snapshot();const previous=p.revision;p=await db.saveProject(p,p.revision,{...s.payload,script:source+'!'});assert(p.revision===previous+1);eq((await snapshot()).payload.histoviva_master,binding);eq(await A.checkHistovivaMasterBinding(binding,p.projectId,p.revision,source+'!',spoken,map,wav()),'stale');eq(await A.checkHistovivaMasterBinding(binding,binding.project_id,binding.revision,source,spoken,map), 'unavailable');});
   }finally{db.close()}
   return checks;
  });
  report.completed=true;report.blockers=report.checks.filter(x=>!x.passed);report.passed=report.checks.length===9&&!report.blockers.length&&!report.external.length&&!report.pageErrors.length;
 }catch(e){report.blockers.push({setup:String(e.stack||e)})}finally{if(ctx)await ctx.close();await writeFile('screenshots/histoviva-master-storage.json',JSON.stringify(report,null,2))}
 if(!report.passed)throw Error('Master storage acceptance failed: '+JSON.stringify(report.blockers));
}
