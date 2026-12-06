import {useEffect,useState} from 'react';
import type {ProjectScope,ProjectSnapshot} from '../../utils/workspaceProjectContext';
import type {ProjectStorage} from '../../utils/projectStorage';
import type {ProjectPayload} from '../../utils/projectPayload';
import {DraftJournal} from '../../core/project/DraftJournal';
import {CheckpointManager} from '../../core/project/CheckpointManager';
import {comparePayloads} from '../../core/project/ConflictResolver';
export function RecoveryDialog({storage,scope,saved,onRestore,onClose}:{storage:ProjectStorage;scope:ProjectScope;saved:ProjectSnapshot;onRestore:(payload:ProjectPayload,session?:string,sha?:string)=>Promise<void>;onClose:()=>void}){
 const [drafts,setDrafts]=useState<Awaited<ReturnType<DraftJournal['discover']>>>([]);
 const [history,setHistory]=useState<ProjectSnapshot[]>([]);
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 useEffect(()=>{let live=true;Promise.all([new DraftJournal(storage).discover(scope),new CheckpointManager(storage).list(scope)]).then(([d,h])=>{if(live){setDrafts(d);setHistory(h);}},()=>{if(live)setError('Recovery data unavailable');});return()=>{live=false;};},[storage,scope.workspaceId,scope.projectId]);
 async function restore(payload:ProjectPayload,session?:string,sha?:string){setBusy(true);setError('');try{await onRestore(payload,session,sha);onClose();}catch{setError('Recovery conflict or storage failure. Existing versions retained.');}finally{setBusy(false);}}
 return <section role="dialog" aria-label="Project recovery" className="space-y-2 border rounded p-3">
 <h2>Project Recovery Center</h2><button disabled={busy} onClick={onClose}>Close recovery</button>
 {error&&<p role="alert">{error}</p>}
 <h3>Draft journal</h3>{drafts.map(d=><div key={d.session}>{d.corrupt?'Corrupt draft retained':d.record&&<><p>Draft revision {d.record.baseRevision}{d.record.baseRevision!==saved.project.revision?' — conflict':''}</p><p>Changed fields: {saved.payload?comparePayloads(saved.payload,d.record.payload).join(', '):'unknown'}</p><button disabled={busy} onClick={()=>void restore(d.record!.payload,d.session,d.record!.sha256)}>Restore draft as new revision</button></>}</div>)}
 <h3>Recovery History</h3>{history.map(h=><div key={h.project.revision}>Revision {h.project.revision} <button disabled={busy||!h.payload} onClick={()=>h.payload&&void restore(h.payload)}>Restore checkpoint</button></div>)}
 </section>;
}
