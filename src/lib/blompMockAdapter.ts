// Synthetic-only UI adapter. No network, credentials, paths or live evidence.
import {BLOMP_DIAGNOSTIC as D,makeBlompRequest,dispatchPayload,interpret,capacitySatisfies,type BlompMode} from './blompDiagnosticContract';
export function simulateBlomp(mode:BlompMode,confirmWrite:boolean,requiredBytes:number){
 const request=makeBlompRequest('12345678-1234-4234-8234-123456789abc',mode,1000,confirmWrite);
 const payload=dispatchPayload(request);
 const base={id:42,repository:D.repository,workflowId:D.workflowId,branch:D.branch,head:D.head,event:'workflow_dispatch',createdAt:2000};
 const receipt={...base,requestId:payload.inputs.request_id,mode};
 const report=mode==='read_only'?{mode,backend:'s3',container_listing:'LIST_OK',prefix_listing:'LIST_OK',write_verified:false,object_read_verified:false,capacity:'unknown'}:{provider:'blomp',connection:'verified',required_bytes:0,free_bytes:null,capacity:'unknown'};
 const result=interpret(request,receipt,{...base,status:'completed',conclusion:'success',attempt:1},{runId:42,attempt:1,requestId:request.requestId,mode,report});
 return {synthetic:true as const,result,capacitySufficient:capacitySatisfies(result,requiredBytes)};
}
