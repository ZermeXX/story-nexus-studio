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
 return new Function(...Object.keys(bindings),js)(...Object.values(bindings));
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
