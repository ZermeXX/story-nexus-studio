import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {bindHcqsDraftReceipt,HCQS_RECEIPT_FILE,HCQS_VALIDATOR_SHA256} from './histoviva-hcqs-handoff';

const digest=(value:string|Uint8Array)=>createHash('sha256').update(value).digest('hex');
type Plan={frames:number;project_id:string;revision:number;wav_sha256:string};
type Media={sha256:string;bytes:number};

/** Identity of the supplied snapshots, not a signature or a live-project lock.
 * The existing planner and renderer are still responsible for input validation. */
export function bindLongDraftInputs(plan:Plan,project:any,request:any,art:any){
 const p=project?.content?.project,a=art?.content?.project;
 if(project?.format!=='story-nexus-project'||project.version!==1||!p||project.sha256!==digest(JSON.stringify(project.content))||p.workspaceId!=='histoviva'||p.archived||p.projectId!==plan.project_id||p.revision!==plan.revision)throw Error('Project snapshot mismatch');
 if(!request||request.project_id!==plan.project_id||request.revision!==plan.revision||request.wav_sha256!==plan.wav_sha256)throw Error('Boundary snapshot mismatch');
 if(art?.format!=='nexus-art-catalog'||![1,2].includes(art.version)||!a||art.sha256!==digest(JSON.stringify(art.content))||a.workspaceId!==p.workspaceId||a.projectId!==p.projectId||a.revision!==p.revision||a.archived)throw Error('Art snapshot mismatch');
 return {schema:'histoviva-long-input-binding-v1',project_sha256:project.sha256 as string,boundary_request_sha256:digest(JSON.stringify(request)),art_catalog_sha256:art.sha256 as string,master_sha256:plan.wav_sha256};
}

/** Single report constructor for export and subsequent read-only verification. */
export function buildLongDraftReport(plan:Plan,inputs:ReturnType<typeof bindLongDraftInputs>,media:Media,receiptText:string,ffprobeText:string,exitCode:number,rendererCommit:string){
 const receipt:unknown=JSON.parse(receiptText);
 const verdict=bindHcqsDraftReceipt(exitCode,receipt,{...media,frames:plan.frames});
 const technical_qc={...verdict,media_sha256:media.sha256,validator_sha256:HCQS_VALIDATOR_SHA256,report_file:HCQS_RECEIPT_FILE,report_sha256:digest(receiptText)};
 return {...plan,renderer_commit:rendererCommit,physical_mp4_verified:true,output_sha256:media.sha256,output_bytes:media.bytes,technical_qc,art_catalog_sha256:inputs.art_catalog_sha256,input_binding:inputs,ffprobe_sha256:digest(ffprobeText),network_policy:'pinned renderer local-only; no independent capture',production_ready:false as const};
}

/** The entire expected report must match; old/unbound, altered and stale packages fail closed. */
export function assertLongDraftReport(stored:unknown,expected:ReturnType<typeof buildLongDraftReport>){
 if(!isDeepStrictEqual(stored,JSON.parse(JSON.stringify(expected))))throw Error('Stored draft report does not match current snapshots, media and QC');
}
