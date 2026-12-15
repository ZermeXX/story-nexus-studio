import {describe,expect,test} from 'bun:test';
import {BLOMP_DIAGNOSTIC as D,makeBlompRequest,dispatchPayload,bindReceipt,interpret,capacitySatisfies} from '../src/lib/blompDiagnosticContract';
import {cloudDispatchInputs,DEFAULT_CLOUD_OUTPUT,RUNNER_REPO} from '../src/lib/cloudOutput';
const id='12345678-1234-4234-8234-123456789abc',t=1797346400000;
const read=makeBlompRequest(id,'read_only',t),write=makeBlompRequest(id,'write_probe',t,true);
const base={id:42,repository:D.repository,workflowId:D.workflowId,branch:D.branch,head:D.head,event:'workflow_dispatch',createdAt:t+1000};
const receipt=(mode:'read_only'|'write_probe')=>({...base,requestId:id,mode});
const run={...base,status:'completed',conclusion:'success',attempt:1};
const listing={mode:'read_only',backend:'s3',container_listing:'LIST_OK',prefix_listing:'LIST_OK',write_verified:false,object_read_verified:false,capacity:'unknown'};
const probe={provider:'blomp',connection:'verified',required_bytes:0,free_bytes:null,capacity:'unknown'};
const evidence=(mode:'read_only'|'write_probe',report:unknown)=>({runId:42,attempt:1,requestId:id,mode,report});
describe('isolated Blomp contract',()=>{
 test('private fixed dispatch',()=>expect(dispatchPayload(read)).toEqual({ref:D.branch,inputs:{request_id:id,output_provider:'blomp',output_path:'private',check_mode:'read_only',output_required_bytes:'0'}}));
 test('explicit write consent',()=>{expect(()=>makeBlompRequest(id,'write_probe',t)).toThrow('WRITE_CONFIRMATION_REQUIRED');expect(dispatchPayload(write).inputs.check_mode).toBe('write_probe');});
 test('reject arbitrary request identifiers',()=>expect(()=>makeBlompRequest('private-bucket','read_only',t)).toThrow('INVALID_REQUEST'));
 test('no receipt means no binding',()=>expect(()=>bindReceipt(read,null)).toThrow('UNBOUND_RUN'));
 test('reject mismatched receipt',()=>{for(const bad of [{requestId:'other'},{mode:'write_probe' as const},{head:'wrong'},{branch:'main'},{workflowId:1},{repository:'other/repo'},{event:'push'},{createdAt:t-1}])expect(()=>bindReceipt(read,{...receipt('read_only'),...bad})).toThrow('UNBOUND_RUN');});
 test('reject unrelated or retried run',()=>{for(const bad of [{id:43},{attempt:2},{head:'wrong'},{workflowId:1},{createdAt:t+2000}])expect(()=>interpret(read,receipt('read_only'),{...run,...bad},null)).toThrow('RUN_MISMATCH');});
 test('pending and failed never verified',()=>{expect(interpret(write,receipt('write_probe'),{...run,status:'in_progress'},null).state).toBe('pending');expect(interpret(write,receipt('write_probe'),{...run,conclusion:'failure'},evidence('write_probe',probe)).state).toBe('failed');});
 test('generic success without bound report is unverified',()=>expect(interpret(write,receipt('write_probe'),run,null).state).toBe('unverified'));
 test('reject stale and mismatched report',()=>{for(const bad of [{runId:43},{attempt:2},{requestId:'other'},{mode:'read_only' as const}])expect(interpret(write,receipt('write_probe'),run,{...evidence('write_probe',probe),...bad}).state).toBe('unverified');});
 test('listing cannot imply write or object read',()=>{const out=interpret(read,receipt('read_only'),run,evidence('read_only',listing));expect(out.state).toBe('listing_verified');expect(out.writeVerified).toBe(false);expect(out.objectReadVerified).toBe(false);expect(capacitySatisfies(out,0)).toBe(false);});
 test('reject report for opposite mode',()=>{expect(interpret(write,receipt('write_probe'),run,evidence('write_probe',listing)).state).toBe('unverified');expect(interpret(read,receipt('read_only'),run,evidence('read_only',probe)).state).toBe('unverified');});
 test('unknown capacity never meets positive requirement',()=>{const out=interpret(write,receipt('write_probe'),run,evidence('write_probe',probe));expect(out.state).toBe('probe_verified');expect(out.writeVerified).toBe(true);expect(capacitySatisfies(out,0)).toBe(true);expect(capacitySatisfies(out,1)).toBe(false);});
 test('known capacity and malformed reports',()=>{const out=interpret(write,receipt('write_probe'),run,evidence('write_probe',{...probe,free_bytes:100,capacity:'sufficient'}));expect(capacitySatisfies(out,100)).toBe(true);expect(capacitySatisfies(out,101)).toBe(false);for(const bad of [-1,NaN,1.5,'100'])expect(interpret(write,receipt('write_probe'),run,evidence('write_probe',{...probe,free_bytes:bad,capacity:'sufficient'})).state).toBe('unverified');});
 test('no raw report fields escape',()=>{const out=interpret(read,receipt('read_only'),run,evidence('read_only',{...listing,secret:'SYNTHETIC_SECRET',path:'PRIVATE_BUCKET'}));expect(JSON.stringify(out)).not.toContain('SYNTHETIC_SECRET');expect(JSON.stringify(out)).not.toContain('PRIVATE_BUCKET');});
 test('reject structurally forged write request before dispatch or binding',()=>{
  const forged={requestId:id,mode:'write_probe' as const,startedAt:t};
  expect(()=>dispatchPayload(forged)).toThrow('UNISSUED_REQUEST');
  expect(()=>bindReceipt(forged,receipt('write_probe'))).toThrow('UNISSUED_REQUEST');
  expect(()=>interpret(forged,receipt('write_probe'),run,evidence('write_probe',probe))).toThrow('UNISSUED_REQUEST');
 });
 test('reject copied or modified request even with valid UUID',()=>{
  expect(()=>dispatchPayload({...read})).toThrow('UNISSUED_REQUEST');
  expect(()=>dispatchPayload({...read,mode:'write_probe'})).toThrow('UNISSUED_REQUEST');
  expect(Object.isFrozen(read)).toBe(true);
 });
 test('receipt projection strips unexpected fields',()=>{
  const raw={...receipt('read_only'),secret:'SYNTHETIC_SECRET',path:'PRIVATE_BUCKET'};
  const bound=bindReceipt(read,raw);
  expect(bound).toEqual(receipt('read_only'));
  expect(JSON.stringify(bound)).not.toContain('SYNTHETIC_SECRET');
  expect(JSON.stringify(bound)).not.toContain('PRIVATE_BUCKET');
  expect(Object.isFrozen(bound)).toBe(true);
 });
 test('existing cloud dispatch unchanged',()=>{expect(cloudDispatchInputs(DEFAULT_CLOUD_OUTPUT,RUNNER_REPO,'main')).toEqual({});for(const provider of ['mega','koofr','blomp','webdav'] as const)expect(cloudDispatchInputs({provider,path:'bucket/Exports',requiredBytes:100},RUNNER_REPO,'main')).toEqual({output_provider:provider,output_path:'bucket/Exports',output_required_bytes:'100'});expect(()=>cloudDispatchInputs({provider:'blomp',path:'bucket/x',requiredBytes:0},RUNNER_REPO,D.branch)).toThrow();});
});
