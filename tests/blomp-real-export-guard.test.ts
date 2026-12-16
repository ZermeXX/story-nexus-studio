import {describe,expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {assertRealCloudOutputAllowed,BLOMP_REAL_EXPORT_BLOCKED,cloudDispatchInputs,RUNNER_REPO,DEFAULT_CLOUD_OUTPUT} from '../src/lib/cloudOutput';
const blocked={provider:'blomp',path:'bucket/fixture',requiredBytes:42};
const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
const montage=readFileSync(new URL('../src/components/MontageCombineView.tsx',import.meta.url),'utf8');
function slice(source:string,start:string,end:string){const i=source.indexOf(start),j=source.indexOf(end,i+start.length);if(i<0||j<0)throw Error('Missing handler');return source.slice(i,j);}
function compile(source:string,bindings:Record<string,unknown>,result:string){
 const js=ts.transpileModule(source+'\n;return '+result,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText;
 return new Function(...Object.keys(bindings),js)(...Object.values(bindings));
}
function forbidden(){throw Error('Forbidden side effect');}
function setup(output:unknown=blocked){
 const notices:string[]=[];
 const bindings={assertRealCloudOutputAllowed,currentCloudRoute:{current:{scope:'draft:histoviva',output}},cloudOutput:output,outputScope:'draft:histoviva',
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
