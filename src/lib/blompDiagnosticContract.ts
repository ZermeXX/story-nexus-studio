// Isolated mock-only diagnostic contract. No transport, UI, storage or export.
export const BLOMP_DIAGNOSTIC = Object.freeze({
 repository:'ZermeXX/story-nexus-render',workflow:'cloud_check.yml',workflowId:443292694,
 branch:'experiment/blomp-safe-diagnostics',head:'b35d650537706d213eb2c0eddfa2ffe6c6eace89',
});
export type BlompMode='read_only'|'write_probe';
type Request=Readonly<{requestId:string;mode:BlompMode;startedAt:number}>;
type Identity={id:number;repository:string;workflowId:number;branch:string;head:string;event:string;createdAt:number};
type Receipt=Identity&{requestId:string;mode:BlompMode};
type Run=Identity&{status:string;conclusion:string|null;attempt:number};
type Evidence={runId:number;attempt:number;requestId:string;mode:BlompMode;report:unknown};
const issuedRequests=new WeakSet<Request>();
function assertIssued(r:Request){
 if(!r||!issuedRequests.has(r))throw Error('UNISSUED_REQUEST');
}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const positive=(n:number)=>Number.isSafeInteger(n)&&n>0;
const safeBytes=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
export function makeBlompRequest(requestId:string,mode:BlompMode,startedAt:number,confirmWrite=false):Request{
 if(!uuid.test(requestId)||!positive(startedAt)||(mode!=='read_only'&&mode!=='write_probe'))throw Error('INVALID_REQUEST');
 if(mode==='write_probe'&&confirmWrite!==true)throw Error('WRITE_CONFIRMATION_REQUIRED');
 const request=Object.freeze({requestId,mode,startedAt});
 issuedRequests.add(request);
 return request;
}
export function dispatchPayload(request:Request){
 assertIssued(request);
 return {ref:BLOMP_DIAGNOSTIC.branch,inputs:{request_id:request.requestId,output_provider:'blomp',output_path:'private',check_mode:request.mode,output_required_bytes:'0'}};
}
function identity(x:Identity,r:Request){
 return positive(x.id)&&x.repository===BLOMP_DIAGNOSTIC.repository&&x.workflowId===BLOMP_DIAGNOSTIC.workflowId&&x.branch===BLOMP_DIAGNOSTIC.branch&&x.head===BLOMP_DIAGNOSTIC.head&&x.event==='workflow_dispatch'&&positive(x.createdAt)&&x.createdAt>=r.startedAt;
}
// Trusted adapter inputs only; never manufacture these from a run-title match.
export function bindReceipt(r:Request,x:Receipt|null){
 assertIssued(r);
 if(!x||!identity(x,r)||x.requestId!==r.requestId||x.mode!==r.mode)throw Error('UNBOUND_RUN');
 return Object.freeze({id:x.id,repository:x.repository,workflowId:x.workflowId,branch:x.branch,head:x.head,event:x.event,createdAt:x.createdAt,requestId:x.requestId,mode:x.mode});
}
const categories=new Set(['LIST_OK','AUTH_FAILED','ACCESS_DENIED','CONTAINER_NOT_FOUND','ENDPOINT_ERROR','QUOTA_EXCEEDED','CONFIG_ERROR','TIMEOUT','LOCAL_EXEC_ERROR','UNKNOWN_ERROR','CONFIG_OR_USAGE_ERROR','DIRECTORY_NOT_FOUND','FILE_NOT_FOUND','TEMPORARY_ERROR','TRANSFER_LIMIT','TIME_LIMIT','S3_INVALID_ACCESS_KEY_ID','S3_SIGNATURE_MISMATCH','S3_TOKEN_EXPIRED','S3_INVALID_TOKEN','S3_CLOCK_SKEW','HTTP_401']);
type Result={state:'pending'|'failed'|'unverified'|'listing_verified'|'probe_verified';writeVerified:boolean;objectReadVerified:boolean;capacity:'unknown'|'known';freeBytes:number|null;containerListing?:string;prefixListing?:string};
const empty=(state:Result['state']):Result=>({state,writeVerified:false,objectReadVerified:false,capacity:'unknown',freeBytes:null});
export function interpret(r:Request,receipt:Receipt|null,run:Run,e:Evidence|null):Result{
 const bound=bindReceipt(r,receipt);
 if(!identity(run,r)||run.id!==bound.id||run.createdAt!==bound.createdAt||run.attempt!==1)throw Error('RUN_MISMATCH');
 if(run.status!=='completed')return empty('pending');
 if(run.conclusion!=='success')return empty('failed');
 if(!e||e.runId!==run.id||e.attempt!==run.attempt||e.requestId!==r.requestId||e.mode!==r.mode)return empty('unverified');
 const raw=e.report;
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return empty('unverified');
 const p=raw as Record<string,unknown>;
 if(r.mode==='read_only'){
  if(p.mode!=='read_only'||(p.backend!=='s3'&&p.backend!=='swift')||p.write_verified!==false||p.object_read_verified!==false||p.capacity!=='unknown'||typeof p.container_listing!=='string'||typeof p.prefix_listing!=='string'||!categories.has(p.container_listing)||!categories.has(p.prefix_listing)||p.prefix_listing!=='LIST_OK')return empty('unverified');
  return {...empty('listing_verified'),containerListing:p.container_listing,prefixListing:p.prefix_listing};
 }
 if(p.provider!=='blomp'||p.connection!=='verified'||p.required_bytes!==0||('mode' in p&&p.mode!=='write_probe'))return empty('unverified');
 if(p.free_bytes===null&&p.capacity==='unknown')return {...empty('probe_verified'),writeVerified:true,objectReadVerified:true};
 if(safeBytes(p.free_bytes)&&p.capacity==='sufficient')return {...empty('probe_verified'),writeVerified:true,objectReadVerified:true,capacity:'known',freeBytes:p.free_bytes};
 return empty('unverified');
}
export function capacitySatisfies(result:Result,requiredBytes:number):boolean{
 if(!safeBytes(requiredBytes))throw Error('INVALID_REQUIRED_BYTES');
 return result.state==='probe_verified'&&(requiredBytes===0||(result.capacity==='known'&&safeBytes(result.freeBytes)&&result.freeBytes>=requiredBytes));
}
