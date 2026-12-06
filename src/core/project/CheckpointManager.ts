import type {ProjectStorage} from '../../utils/projectStorage';
import type {ProjectScope} from '../../utils/workspaceProjectContext';
export const CHECKPOINT_LIMIT=20;
export class CheckpointManager {
 constructor(private storage:ProjectStorage){}
 list(scope:ProjectScope){return this.storage.recoveryHistory(scope.workspaceId,scope.projectId);}
}
