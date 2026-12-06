import {projectPayload,type ProjectPayload} from '../../utils/projectPayload';
import type {ProjectStorage} from '../../utils/projectStorage';
import type {ProjectScope} from '../../utils/workspaceProjectContext';
export type DraftRecord={version:1;baseRevision:number;createdAt:number;payload:ProjectPayload;sha256:string};
export async function digest(value:unknown){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)))),b=>b.toString(16).padStart(2,'0')).join('');}
export class DraftJournal {
 constructor(private storage:ProjectStorage){}
 async write(scope:ProjectScope,session:string,baseRevision:number,input:ProjectPayload){
  if(!Number.isSafeInteger(baseRevision)||baseRevision<1)throw new Error('Invalid base revision');
  const payload=projectPayload(input);
  const body={version:1 as const,baseRevision,createdAt:Date.now(),payload};
  if(/(?:sk-[a-zA-Z0-9_-]{16,}|AIza[a-zA-Z0-9_-]{30,}|Bearer\s+[a-zA-Z0-9._-]{12,})/.test(JSON.stringify(body)))throw new Error('Possible credential in draft');
  const record={...body,sha256:await digest(body)};
  await this.storage.recoveryRecord(scope.workspaceId,scope.projectId,session,'write',record);
  return record;
 }
 async read(scope:ProjectScope,session:string):Promise<DraftRecord|null>{
  const raw=await this.storage.recoveryRecord(scope.workspaceId,scope.projectId,session,'read') as DraftRecord|null;
  if(!raw)return null;
  const {sha256,...body}=raw;
  if(body.version!==1||!Number.isSafeInteger(body.baseRevision)||body.baseRevision<1||!Number.isFinite(body.createdAt)||await digest(body)!==sha256)throw new Error('Invalid recovery checksum');
  return {...body,payload:projectPayload(body.payload),sha256};
 }
 async discover(scope:ProjectScope){
  const sessions=await this.storage.recoverySessions(scope.workspaceId,scope.projectId);
  return Promise.all(sessions.map(async session=>{try{return {session,record:await this.read(scope,session),corrupt:false};}catch{return {session,record:null,corrupt:true};}}));
 }
 clear(scope:ProjectScope,session:string,sha256:string){return this.storage.recoveryRecord(scope.workspaceId,scope.projectId,session,'clear',sha256);}
}
