import {assertManifestOutputAllowed} from '../lib/cloudOutput';
import {assertLegacyCompatible} from './histovivaLegacyGate';
export const NARRATIVE_RENDER_REPO='ZermeXX/story-nexus-render';
export const NARRATIVE_RENDER_REF='feature/ci323-narrative-identity';
export const NARRATIVE_RENDER_SHA='0b62c41f59d7dfc444bda606b567d5db4e9c4972';
const API='https://api.github.com/repos/'+NARRATIVE_RENDER_REPO;
export type NarrativeRun={id:number;display_title:string;head_sha:string;head_branch:string;event:string;status:string;conclusion?:string|null};
const headers=(token:string)=>{if(!token.trim()||/[\r\n]/.test(token))throw new Error('GitHub authorization required');return {Authorization:'Bearer '+token.trim(),Accept:'application/vnd.github+json','Content-Type':'application/json','X-GitHub-Api-Version':'2022-11-28'};};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function exactNarrativeRun(runs:NarrativeRun[],requestId:string):NarrativeRun|null{
 if(!uuid.test(requestId))throw new Error('Invalid request identity');
 const matches=runs.filter(r=>r.display_title==='Nexus narrative '+requestId&&r.head_sha===NARRATIVE_RENDER_SHA&&r.head_branch===NARRATIVE_RENDER_REF&&r.event==='workflow_dispatch'&&Number.isSafeInteger(r.id)&&r.id>0);
 if(matches.length>1)throw new Error('Ambiguous narrative run');
 return matches[0]??null;
}
export async function dispatchNarrativeCandidate(payload:string,mode:'preview'|'master',requestId:string,token:string,signal:AbortSignal,request:typeof fetch=fetch,preflightOnly=true){
 if(!uuid.test(requestId))throw new Error('Invalid request identity');
 const manifest=JSON.parse(payload);
 assertLegacyCompatible(manifest);
 assertManifestOutputAllowed(manifest,true);
 const h=headers(token);
 const ref=await request(API+'/git/ref/heads/'+encodeURIComponent(NARRATIVE_RENDER_REF),{headers:h,signal,redirect:'error',cache:'no-store'});
 if(!ref.ok||(await ref.json())?.object?.sha!==NARRATIVE_RENDER_SHA)throw new Error('Renderer SHA not confirmed');
 if(!preflightOnly)throw new Error('Candidate production render disabled pending acceptance');
 signal.throwIfAborted();
 const response=await request(API+'/actions/workflows/render_scenes.yml/dispatches',{method:'POST',headers:h,signal,redirect:'error',cache:'no-store',body:JSON.stringify({ref:NARRATIVE_RENDER_REF,inputs:{request_id:requestId,expected_renderer_sha:NARRATIVE_RENDER_SHA,manifest_payload:payload,render_mode:mode,preflight_only:'true'}})});
 signal.throwIfAborted();
 if(response.status!==204)throw new Error('Dispatch not accepted: HTTP '+response.status);
 return {accepted:true as const,requestId,runConfirmed:false as const};
}
export async function lookupNarrativeRun(requestId:string,token:string,signal?:AbortSignal,request:typeof fetch=fetch){
 if(!uuid.test(requestId))throw new Error('Invalid request identity');
 const r=await request(API+'/actions/workflows/render_scenes.yml/runs?event=workflow_dispatch&branch='+encodeURIComponent(NARRATIVE_RENDER_REF)+'&per_page=100',{headers:headers(token),signal,redirect:'error',cache:'no-store'});
 signal?.throwIfAborted();
 if(!r.ok)throw new Error('Narrative lookup failed');
 const data=await r.json();signal?.throwIfAborted();
 return exactNarrativeRun(Array.isArray(data.workflow_runs)?data.workflow_runs:[],requestId);
}
export async function cancelExactNarrativeRun(requestId:string,token:string,signal?:AbortSignal,request:typeof fetch=fetch,expectedRunId?:number){
 const run=await lookupNarrativeRun(requestId,token,signal,request);
 if(!run||(expectedRunId!==undefined&&run.id!==expectedRunId)||!['queued','in_progress','waiting','pending','requested'].includes(run.status))throw new Error('No exact cancellable run');
 signal?.throwIfAborted();
 const result=await request(API+'/actions/runs/'+run.id+'/cancel',{method:'POST',headers:headers(token),signal,redirect:'error',cache:'no-store'});
 signal?.throwIfAborted();
 if(result.status!==202)throw new Error('Cancellation not accepted: HTTP '+result.status);
 return {accepted:true as const,runId:run.id,cancelled:false as const};
}
