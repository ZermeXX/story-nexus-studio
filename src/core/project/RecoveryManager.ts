import type {ProjectScope,WorkspaceProjectContext} from '../../utils/workspaceProjectContext';
import type {ProjectPayload} from '../../utils/projectPayload';
import {DraftJournal} from './DraftJournal';
import {ProjectStateManager} from './ProjectStateManager';
import {comparePayloads} from './ConflictResolver';
export class RecoveryManager {
 private state:ProjectStateManager;
 constructor(private context:WorkspaceProjectContext,private journal:DraftJournal){this.state=new ProjectStateManager(context);}
 async inspect(scope:ProjectScope,session:string){
  const [saved,draft]=await Promise.all([this.context.read(scope),this.journal.read(scope,session)]);
  return {saved,draft,conflict:!!draft&&draft.baseRevision!==saved.project.revision,changed:draft&&saved.payload?comparePayloads(saved.payload,draft.payload):[]};
 }
 async restore(scope:ProjectScope,expectedRevision:number,payload:ProjectPayload){
  return this.state.save(scope,expectedRevision,payload);
 }
}
