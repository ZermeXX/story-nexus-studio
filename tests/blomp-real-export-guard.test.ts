import {describe,expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {Transpiler} from 'bun';
import {assertManifestOutputAllowed,assertRealCloudOutputAllowed,BLOMP_REAL_EXPORT_BLOCKED,cloudDispatchInputs,RUNNER_REPO,DEFAULT_CLOUD_OUTPUT} from '../src/lib/cloudOutput';
const blocked={provider:'blomp',path:'bucket/fixture',requiredBytes:42};
const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
const montage=readFileSync(new URL('../src/components/MontageCombineView.tsx',import.meta.url),'utf8');
function slice(source:string,start:string,end:string){const i=source.indexOf(start),j=source.indexOf(end,i+start.length);if(i<0||j<0)throw Error('Missing handler');return source.slice(i,j);}
function compile(source:string,bindings:Record<string,unknown>,result:string){
 const js=new Transpiler({loader:'ts',target:'bun'}).transformSync(source+'\n;return '+result);
 const env={...bindings};
 if(result==='dispatchLoopWorkflow')delete env.dispatchLoopWorkflow;
 return new Function(...Object.keys(env),js)(...Object.values(env));
}
function forbidden(){throw Error('Forbidden side effect');}
function setup(output:unknown=blocked){
 const notices:string[]=[];
 const bindings={assertManifestOutputAllowed,assertRealCloudOutputAllowed,currentCloudRoute:{current:{scope:'draft:histoviva',output}},cloudOutput:output,outputScope:'draft:histoviva',
 showToast:(m:string)=>notices.push(m),onNotify:(m:string)=>notices.push(m),
 ghToken:{trim:forbidden},fetch:forbidden,setBatchQueue:forbidden,localStorage:{setItem:forbidden},
 isRunnerActive:false,isLoopDispatching:false,isRunnerBusy:false,isDispatching:false,isolatedEditing:false,
 activeRenderRequest:{current:null},openConfigModal:forbidden,onOpenConfigModal:forbidden,DEFAULT_CLOUD_OUTPUT,
 dispatchLoopWorkflow:forbidden,currentManifest:{},batchQueue:[{manifest:{},projectName:'fixture'}]};
 return {notices,bindings};
}
describe('Blomp real export fail closed',()=>{
 test('explicit allowlist; local serialization unchanged',()=>{
  for(const provider of ['drive','mega','koofr','webdav'])expect(()=>assertRealCloudOutputAllowed({provider})).not.toThrow();
  for(const value of [null,undefined,{}, {provider:'unknown'}, {provider:'BLOMP'}, {provider:0}])expect(()=>assertRealCloudOutputAllowed(value)).toThrow('REAL_CLOUD_OUTPUT_PROVIDER_BLOCKED');
  expect(()=>assertRealCloudOutputAllowed(blocked)).toThrow(BLOMP_REAL_EXPORT_BLOCKED);
  expect(cloudDispatchInputs(blocked as any,RUNNER_REPO,'main').output_provider).toBe('blomp');
 });
 for(const [label,preflight,override] of [['single',false,undefined],['preflight',true,undefined],['override',false,{}]] as const){
  test('Ambient '+label+' rejects before PAT and dispatch',async()=>{
   const {bindings,notices}=setup();
   const fn=compile(slice(app,'  const dispatchLoopWorkflow = async (','  dispatchLoopWorkflowRef.current = dispatchLoopWorkflow;'),bindings,'dispatchLoopWorkflow');
   await fn(preflight,override,{bypassActiveGuard:true});
   expect(notices).toEqual([BLOMP_REAL_EXPORT_BLOCKED]);
  });
 }
 for(const [name,end] of [['enqueueCurrentManifest','  const removeFromBatchQueue'],['startNextFromBatchQueue','  const dispatchLoopWorkflow = async']] as const){
  test(name+' does not change queue',()=>{
   const {bindings,notices}=setup();const fn=compile(slice(app,'  const '+name+' =',end),bindings,name);fn();expect(notices).toEqual([BLOMP_REAL_EXPORT_BLOCKED]);
  });
 }
 for(const renderMode of ['preview','master'])test('Montage '+renderMode+' rejects before PAT and dispatch',async()=>{
  const {bindings,notices}=setup();
  const source=slice(montage,'  const startNarrativeScenesRender = async () => {','\n  };')+'\n  };';
  const fn=compile(source,{...bindings,renderMode},'startNarrativeScenesRender');await fn();expect(notices).toEqual([BLOMP_REAL_EXPORT_BLOCKED]);
 });
 for(const changed of ['blocked','switch-provider','switch-scope'])test('automatic queue '+changed+' retains entry and marker',()=>{
  const {bindings,notices}=setup(changed==='blocked'?blocked:DEFAULT_CLOUD_OUTPUT);
  let callback:(()=>void)|undefined;
  const marker={current:null};
  const source=slice(app,"  useEffect(() => {\n    if (\n      renderStatus.status !== 'success'",'  const formatTime =');
  compile(source,{...bindings,renderStatus:{status:'success',runId:1},lastDispatchWasPreflightRef:{current:false},queueAutoConsumedRunRef:marker,dispatchLoopWorkflowRef:{current:forbidden},useEffect:(fn:()=>void)=>fn(),setTimeout:(fn:()=>void)=>{callback=fn;return 1},clearTimeout:()=>{},appendTerminalLog:forbidden},'undefined');
  if(changed==='blocked'){expect(callback).toBeUndefined();expect(notices).toEqual([BLOMP_REAL_EXPORT_BLOCKED]);}
  else{expect(callback).toBeDefined();if(changed==='switch-provider')bindings.currentCloudRoute.current.output=blocked;else bindings.currentCloudRoute.current.scope='draft:other';callback!();}
  expect(marker.current).toBeNull();
 });
 test('isolated narrative and strict preflight remain Drive-only by construction',()=>{
  const isolated=readFileSync(new URL('../src/design-system/IsolatedProjectEditor.tsx',import.meta.url),'utf8');
  const panel=isolated.match(/<MontageCombineView isolatedEditing[^\n]+/u)?.[0];expect(panel).toBeDefined();expect(panel).not.toContain('cloudOutput=');
  const remote=readFileSync(new URL('../src/utils/narrativeRemoteDispatch.ts',import.meta.url),'utf8');
  const strict=readFileSync(new URL('../src/utils/strictPreflightDispatch.ts',import.meta.url),'utf8');
  expect(remote).not.toContain('output_provider');expect(strict).not.toContain('output_provider');
  expect(remote).toContain("preflight_only:'true'");expect(strict).toContain("preflight_only:'true'");
 });
});

import {dispatchNarrativeCandidate,NARRATIVE_RENDER_SHA} from '../src/utils/narrativeRemoteDispatch';
const malicious=[{output_provider:'blomp'},{cloud_export:{provider:'blomp'}},{cloud_export:{output_provider:'blomp'}},{output_provider:'unknown'}];
describe('Manifest dispatch boundaries',()=>{
 test('known routing fields deny Blomp, preserve legitimate text and other providers',()=>{
  for(const m of malicious)expect(()=>assertManifestOutputAllowed(m)).toThrow();
  for(const provider of ['drive','mega','koofr','webdav'])expect(()=>assertManifestOutputAllowed({output_provider:provider,cloud_export:{provider},title:'Blomp history'})).not.toThrow();
  expect(()=>assertManifestOutputAllowed({cloud_export:{target_folder_id:'fixture'},title:'Blomp'},true)).not.toThrow();
  expect(()=>assertManifestOutputAllowed({output_provider:'mega'},true)).toThrow('DRIVE_ONLY_OUTPUT_REQUIRED');
 });
 for(const payload of malicious)test('Ambient override rejects manifest '+JSON.stringify(payload),async()=>{
  const {bindings,notices}=setup(DEFAULT_CLOUD_OUTPUT);
  const fn=compile(slice(app,'  const dispatchLoopWorkflow = async (','  dispatchLoopWorkflowRef.current = dispatchLoopWorkflow;'),bindings,'dispatchLoopWorkflow');
  await fn(false,payload,{bypassActiveGuard:true});expect(notices.length).toBe(1);expect(notices[0]).toMatch(/BLOCKED/);
 });
 test('restored queue refuses malicious manifest before mutation',()=>{
  const {bindings,notices}=setup(DEFAULT_CLOUD_OUTPUT);bindings.batchQueue[0].manifest=malicious[0];
  const fn=compile(slice(app,'  const startNextFromBatchQueue =','  const dispatchLoopWorkflow = async'),bindings,'startNextFromBatchQueue');fn();expect(notices).toEqual([BLOMP_REAL_EXPORT_BLOCKED]);
 });
 test('Montage merged manifest denied before PAT',async()=>{
  const {bindings,notices}=setup(DEFAULT_CLOUD_OUTPUT);
  const fn=compile(slice(montage,'  const startNarrativeScenesRender = async () => {','\n  };')+'\n  };',{...bindings,prepareValidatedManifestForOutput:()=>malicious[1]},'startNarrativeScenesRender');
  await fn();expect(notices).toEqual([BLOMP_REAL_EXPORT_BLOCKED]);
 });
 test('isolated panel denies payload before token getters',async()=>{
  const panel=readFileSync(new URL('../src/components/NarrativeCloudPanel.tsx',import.meta.url),'utf8');
  const notices:string[]=[];const token={get current(){return forbidden()}};
  const fn=compile(slice(panel,' async function start(){',' async function poll(){'),{loaded:true,lock:{current:false},session:{current:null},task:null,saved:{current:null},folder:{current:{value:'fixture12345'}},token,driveToken:token,prepare:()=>JSON.stringify(malicious[0]),assertManifestOutputAllowed,setMessage:(m:string)=>notices.push(m),verifyNarrativeDriveFolder:forbidden},'start');
  await fn();expect(notices).toEqual(['Manifest or asset references rejected']);
 });
 test('direct narrative boundary rejects before credentials and mocked request',async()=>{
  for(const m of malicious)await expect(dispatchNarrativeCandidate(JSON.stringify(m),'preview','12345678-1234-4234-8234-123456789012',{trim:forbidden} as any,new AbortController().signal,forbidden as any)).rejects.toThrow(/BLOCKED/);
 });
 test('benign Drive narrative uses existing preflight-only contract with synthetic requests',async()=>{
  const payload=JSON.stringify({cloud_export:{target_folder_id:'fixture'},title:'Blomp history'});const requests:any[]=[];
  const request=async (url:any,init:any)=>{requests.push({url,init});return requests.length===1?new Response(JSON.stringify({object:{sha:NARRATIVE_RENDER_SHA}}),{status:200}):new Response(null,{status:204});};
  await dispatchNarrativeCandidate(payload,'preview','12345678-1234-4234-8234-123456789012','SYNTHETIC',new AbortController().signal,request as any);
  expect(requests.length).toBe(2);expect(JSON.parse(requests[1].init.body).inputs.manifest_payload).toBe(payload);expect(JSON.parse(requests[1].init.body).inputs.preflight_only).toBe('true');
 });
});

import {normalizeRunnerRepo,CLOUD_NAMES} from '../src/lib/cloudOutput';
import {serializeCompactDispatchJson} from '../src/utils/manifestDispatch';
import {redactManifestCredentials,validateManifestSubtitles,createRenderRequest} from '../src/utils/narrativeRenderIntegrity';
const ambientSource=slice(app,'  const dispatchLoopWorkflow = async (','  dispatchLoopWorkflowRef.current = dispatchLoopWorkflow;');
const montageSource=slice(montage,'  const startNarrativeScenesRender = async () => {','\n  };')+'\n  };';
describe('Additional dispatch coverage',()=>{
 for(const phase of ['restored','changed-during-timer'])test('automatic queue rejects manifest '+phase,()=>{
  const {bindings,notices}=setup(DEFAULT_CLOUD_OUTPUT);
  let callback:(()=>void)|undefined;
  const marker={current:null};const before=JSON.stringify(bindings.batchQueue);
  if(phase==='restored')bindings.batchQueue[0].manifest=malicious[1];
  compile(slice(app,"  useEffect(() => {\n    if (\n      renderStatus.status !== 'success'",'  const formatTime ='),{...bindings,renderStatus:{status:'success',runId:1},lastDispatchWasPreflightRef:{current:false},queueAutoConsumedRunRef:marker,dispatchLoopWorkflowRef:{current:forbidden},useEffect:(fn:()=>void)=>fn(),setTimeout:(fn:()=>void)=>{callback=fn;return 1},clearTimeout:()=>{},appendTerminalLog:forbidden},'undefined');
  if(phase==='restored')expect(callback).toBeUndefined();
  else{expect(callback).toBeDefined();bindings.batchQueue[0].manifest=malicious[1];callback!();}
  expect(notices).toEqual([BLOMP_REAL_EXPORT_BLOCKED]);expect(marker.current).toBeNull();expect(bindings.batchQueue.length).toBe(JSON.parse(before).length);expect(bindings.batchQueue[0].manifest).toEqual(malicious[1]);
 });
 for(const payload of malicious)test('Ambient current manifest rejects '+JSON.stringify(payload),async()=>{
  const {bindings,notices}=setup(DEFAULT_CLOUD_OUTPUT);const fn=compile(ambientSource,{...bindings,currentManifest:payload},'dispatchLoopWorkflow');
  await fn(false);expect(notices.length).toBe(1);expect(notices[0]).toMatch(/BLOCKED/);
 });
 for(const provider of ['drive','mega','koofr','webdav'] as const)test('Ambient allowed '+provider+' dispatches synthetic request',async()=>{
  const output={provider,path:provider==='drive'?'':'fixture/out',requiredBytes:42};const {bindings,notices}=setup(output);
  const calls:any[]=[],states:boolean[]=[];
  const manifest={project_name:'Fixture',hours:3,calculated_project_duration_sec:10800,resolution:'1080p',video_codec:'h264',crf:23,export_settings:{},cloud_export:{target_folder_id:'fixture'},timeline_slots:[{file_name:'clip.mp4',inserts:[]}]};
  const fn=compile(ambientSource,{...bindings,currentManifest:manifest,ghToken:'SYNTHETIC',productionCopy:null,exportYoutubeSeoBlock:{},toEnglishChapterTitle:()=> 'Fixture',normalizeRunnerRepo,ghRepo:RUNNER_REPO,ghBranch:'main',cloudDispatchInputs,getScaleFilter:()=> '1080p',serializeCompactDispatchJson,lastDispatchWasPreflightRef:{current:false},setIsLoopDispatching:(v:boolean)=>states.push(v),fetch:async(url:string,init:any)=>{calls.push({url,init});return new Response(null,{status:204})},formatTimeHMS:()=> '03:00:00',showStatusBar:()=>{},appendTerminalLog:()=>{},sanitizeLogText:(x:string)=>x,setRenderStatus:forbidden},'dispatchLoopWorkflow');
  await fn(false);expect(calls.length).toBe(1);expect(calls[0].url).toEndWith('/render_loop.yml/dispatches');const body=JSON.parse(calls[0].init.body);expect(body.inputs.preflight_only).toBe('false');expect(body.inputs.output_provider).toBe(provider==='drive'?undefined:provider);expect(JSON.parse(body.inputs.manifest_payload).cloud_export).toEqual(manifest.cloud_export);expect(states).toEqual([true,false]);expect(notices.length).toBe(1);
 });
 for(const provider of ['drive','mega','koofr','webdav'] as const)for(const renderMode of ['preview','master'])test('Montage allowed '+provider+' '+renderMode+' synthetic dispatch',async()=>{
  const output={provider,path:provider==='drive'?'':'fixture/out',requiredBytes:42};const {bindings,notices}=setup(output);const calls:any[]=[],states:boolean[]=[];
  const manifest={project_name:'Fixture',total_scenes:1,cloud_export:{target_folder_id:'fixture'}};
  const fn=compile(montageSource,{...bindings,ghToken:'SYNTHETIC',prepareValidatedManifestForOutput:()=>manifest,cloudDispatchInputs,requireExplicitDriveFolder:false,gdriveFolderId:'fixture',buildCompactDispatchManifest:(v:unknown)=>v,narrativeAssetIssues:()=>[],validateManifestV8:()=>[],serializeCompactDispatchJson,createRenderRequest,setIsDispatching:(v:boolean)=>states.push(v),fetch:async(url:string,init:any)=>{calls.push({url,init});return new Response(null,{status:204})},onStartRenderStatus:()=>{},calcTotalDuration:()=>1,narrativeScenes:[],CLOUD_NAMES,renderMode},'startNarrativeScenesRender');
  await fn();expect(calls.length).toBe(1);expect(calls[0].url).toEndWith('/render_scenes.yml/dispatches');const body=JSON.parse(calls[0].init.body);expect(body.inputs.render_mode).toBe(renderMode);expect(body.inputs.output_provider).toBe(provider==='drive'?undefined:provider);expect(JSON.parse(body.inputs.manifest_payload)).toEqual(manifest);expect(states).toEqual([true,false]);expect(notices.length).toBe(1);
 });
 test('imported original survives actual roundtrip merge and is denied at dispatch',async()=>{
  const {bindings,notices}=setup(DEFAULT_CLOUD_OUTPUT);
  const mergeSource=slice(montage,'export function mergeManifestRoundTrip','export function validateManifestV8').replace('export function','function');
  const merge=compile(mergeSource,{},'mergeManifestRoundTrip');
  const baseline={project_name:'Fixture',cloud_export:{target_folder_id:'fixture'}};
  const original={...baseline,cloud_export:{...baseline.cloud_export,provider:'blomp'}};
  const generated={...baseline,project_name:'Edited'};
  const prepareSource=slice(montage,'  const prepareValidatedManifestForOutput =','  // Полный JSON-манифест');
  const prepare=compile(prepareSource,{roundTripRef:{current:{original,baseline}},buildNormalizedManifestForScenes:()=>generated,narrativeScenes:[],mergeManifestRoundTrip:merge,redactManifestCredentials,validateManifestSubtitles},'prepareValidatedManifestForOutput');
  expect(prepare().cloud_export.provider).toBe('blomp');expect(prepare().project_name).toBe('Edited');expect(original.project_name).toBe('Fixture');
  const fn=compile(montageSource,{...bindings,prepareValidatedManifestForOutput:prepare},'startNarrativeScenesRender');await fn();expect(notices).toEqual([BLOMP_REAL_EXPORT_BLOCKED]);
 });
});
