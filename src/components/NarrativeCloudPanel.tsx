import {isWorkspaceId} from '../design-system/workspaces';
import {assertLegacyCompatible} from '../utils/histovivaLegacyGate';
import {useEffect,useRef,useState} from 'react';
import type {ProjectStorage} from '../utils/projectStorage';
import type {ProjectIdentity} from '../lib/connection-hub';
import {dispatchNarrativeCandidate,lookupNarrativeRun,cancelExactNarrativeRun,type NarrativeRun} from '../utils/narrativeRemoteDispatch';
import {verifyNarrativeDriveFolder,type TrackingRecord} from '../utils/narrativeCloudScope';
import {NARRATIVE_RENDER_SHA} from '../utils/narrativeRemoteDispatch';
type Task={requestId:string;scope:string;state:string;run:NarrativeRun|null};
const active=(r:NarrativeRun|null)=>!!r&&['queued','in_progress','waiting','pending','requested'].includes(r.status);
/** Session-only explicit authorization. Never use legacy credentials or automatically dispatch. */
export function NarrativeCloudPanel({scope,prepare,storage}:{scope:ProjectIdentity;prepare:(folder:string)=>string;storage:ProjectStorage}){
 const identity=JSON.stringify([scope.workspaceId,scope.projectId,scope.revision]);
 const token=useRef<HTMLInputElement>(null),folder=useRef<HTMLInputElement>(null),driveToken=useRef<HTMLInputElement>(null);
 const session=useRef<{secret:string;identity:string;requestId:string;controller:AbortController;runId?:number}|null>(null);
 const lock=useRef(false),mounted=useRef(false);
 const [task,setTask]=useState<Task|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[loaded,setLoaded]=useState(false);
 const saved=useRef<TrackingRecord|null>(null);
 useEffect(()=>{let live=true;mounted.current=true;void storage.narrativeTracking(scope,'read').then(r=>{if(!live)return;saved.current=r;if(r)setTask({requestId:r.requestId,scope:identity,state:'Reauthorize to recover exact run',run:null});setLoaded(true);},()=>{if(live)setMessage('Tracking storage unavailable');});return()=>{live=false;mounted.current=false;session.current?.controller.abort();session.current=null;lock.current=false;};},[identity,storage]);
 const current=(s:NonNullable<typeof session.current>)=>mounted.current&&session.current===s&&!s.controller.signal.aborted&&s.identity===identity;
 async function detach(){
  session.current?.controller.abort();session.current=null;lock.current=true;setBusy(true);
  try{if(saved.current)await storage.narrativeTracking(scope,'clear',saved.current);saved.current=null;if(mounted.current){setTask(null);setMessage('Local tracking cleared. Remote task may still exist.');}}catch{if(mounted.current)setMessage('Tracking storage unavailable');}finally{lock.current=false;if(mounted.current)setBusy(false);}
  if(token.current)token.current.value='';if(driveToken.current)driveToken.current.value='';
 }
 async function start(){
  if(!loaded||lock.current||session.current||task||saved.current)return;
  const secret=token.current?.value.trim()??'',root=folder.current?.value.trim()??'';
  const driveSecret=driveToken.current?.value.trim()??'';
  if(token.current)token.current.value='';if(driveToken.current)driveToken.current.value='';
  if(!driveSecret){setMessage('Drive session authorization required');return;}
  if(!secret||!(/^[A-Za-z0-9_-]{10,200}$/.test(root))){setMessage('Session token and explicit Drive folder ID required');return;}
  let payload:string;
  try{payload=prepare(root);}catch{setMessage('Manifest or asset references rejected');return;}
  const s={secret,identity,requestId:crypto.randomUUID(),controller:new AbortController()};
  session.current=s;lock.current=true;setBusy(true);setMessage('');
  let submitted=false;
  try{
   const verifyScope=async()=>{if(!isWorkspaceId(scope.workspaceId))throw Error('Invalid workspace');const snapshot=await storage.getSnapshot(scope.workspaceId,scope.projectId);if(!snapshot||snapshot.project.archived||String(snapshot.project.revision)!==scope.revision||!snapshot.payload)throw Error('Project revision or payload conflict');assertLegacyCompatible(snapshot.payload);};
   await verifyScope();if(!current(s))return;
   assertLegacyCompatible(JSON.parse(payload));
   await verifyNarrativeDriveFolder(scope,root,driveSecret,s.controller.signal);
   if(!current(s))return;
   await verifyScope();if(!current(s))return;
   const record={requestId:s.requestId,rendererSha:NARRATIVE_RENDER_SHA};
   await storage.narrativeTracking(scope,'write',record,()=>current(s));
   if(!current(s))return;
   saved.current=record;
   submitted=true;
   setTask({requestId:s.requestId,scope:identity,state:'Submitting',run:null});
   await dispatchNarrativeCandidate(payload,'preview',s.requestId,s.secret,s.controller.signal);
   if(current(s))setTask({requestId:s.requestId,scope:identity,state:'Accepted; run not confirmed',run:null});
  }catch{if(current(s)){if(submitted)setTask({requestId:s.requestId,scope:identity,state:'Dispatch uncertain; look up exact request',run:null});else{setMessage('Drive authorization or folder scope rejected');session.current=null;lock.current=false;setBusy(false);}}}
  finally{if(current(s)){lock.current=false;setBusy(false);}}
 }
 async function poll(){
  const s=session.current;if(!s||!current(s)||lock.current)return;
  lock.current=true;setBusy(true);
  try{
   const r=await lookupNarrativeRun(s.requestId,s.secret,s.controller.signal);
   if(!current(s))return;
   if(r&&s.runId!==undefined&&r.id!==s.runId)throw new Error('Run identity changed');
   if(r){const record={requestId:s.requestId,runId:r.id,rendererSha:NARRATIVE_RENDER_SHA};await storage.narrativeTracking(scope,'write',record,()=>current(s));if(!current(s))return;s.runId=r.id;saved.current=record;}
   setTask(old=>old&&old.requestId===s.requestId?{...old,run:r??old.run,state:r?r.status==='completed'?'Completed: '+(r.conclusion??'unknown'):'Confirmed: '+r.status:old.run?'Confirmed run temporarily unavailable':'Awaiting exact run'}:old);
  }catch{if(current(s))setMessage('Exact lookup failed; no unrelated task selected');}
  finally{if(current(s)){lock.current=false;setBusy(false);}}
 }
 useEffect(()=>{
  if(!task||task.run?.status==='completed')return;
  const timer=setInterval(()=>void poll(),5000);
  return()=>clearInterval(timer);
 },[task?.requestId,task?.run?.status,identity]);
 function recover(){
  if(lock.current||session.current||!task)return;
  const r=saved.current,secret=token.current?.value.trim()??'';
  if(token.current)token.current.value='';
  if(!secret||!r||r.requestId!==task.requestId){setMessage('Session token and saved identity required');return;}
  session.current={secret,identity,requestId:r.requestId,runId:r.runId,controller:new AbortController()};
  void poll();
 }
 async function cancel(){
  const s=session.current;if(!s||!current(s)||lock.current||!active(task?.run??null)||s.runId===undefined)return;
  lock.current=true;setBusy(true);
  try{
   const result=await cancelExactNarrativeRun(s.requestId,s.secret,s.controller.signal,fetch,s.runId);
   if(current(s)&&result.runId===s.runId)setTask(old=>old?{...old,state:'Cancellation accepted; awaiting confirmation'}:old);
  }catch{if(current(s))setMessage('Cancellation not confirmed');}
  finally{if(current(s)){lock.current=false;setBusy(false);}}
 }
 return <section aria-label="Nexus Cloud preflight" className="rounded-xl border border-indigo-500/40 p-4 space-y-3" data-project-id={scope.projectId} data-workspace-id={scope.workspaceId}>
 <h3 className="font-semibold">Nexus Cloud Render — preflight only</h3>
 <p>Explicit session authorization for this project revision. No production render or upload. Closing this module clears credentials; request identity is retained for this saved revision. Remote tasks may continue. Drive metadata is not proof of runner access.</p>
 <label>GitHub session token<input ref={token} aria-label="Narrative session token" type="password" autoComplete="off" spellCheck={false} disabled={!!task&&task.state!=='Reauthorize to recover exact run'}/></label>
 <label>Drive session token<input ref={driveToken} aria-label="Narrative Drive token" type="password" autoComplete="off" spellCheck={false} disabled={!!task}/></label>
 <label>Project Drive folder ID<input ref={folder} aria-label="Narrative Drive folder" autoComplete="off" disabled={!!task}/></label>
 <button type="button" disabled={!loaded||busy||!!task} onClick={()=>void start()}>Start narrative preflight</button>
 {task?.state==='Reauthorize to recover exact run'&&<button type="button" onClick={recover}>Recover exact run</button>}
 <button type="button" disabled={busy||!task||!session.current||task.run?.status==='completed'} onClick={()=>void poll()}>Refresh exact run</button>
 <button type="button" disabled={busy||!active(task?.run??null)||task?.state.startsWith('Cancellation accepted')} onClick={()=>void cancel()}>Cancel exact run</button>
 <button type="button" disabled={!task&&!busy} onClick={()=>void detach()}>Clear local tracking</button>
 {task&&<div aria-label="Narrative task"><p aria-label="Narrative request ID">{task.requestId}</p><p aria-label="Narrative task state">{task.state}</p>{task.run&&<a href={'https://github.com/ZermeXX/story-nexus-render/actions/runs/'+task.run.id} target="_blank" rel="noopener noreferrer">Run {task.run.id}</a>}</div>}
 <p role="status">{message}</p>
 </section>;
}
