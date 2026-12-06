import type {ProjectScope,ProjectSnapshot,WorkspaceProjectContext} from '../../utils/workspaceProjectContext';
import type {ProjectPayload} from '../../utils/projectPayload';

/** Serializes writes; expected revisions remain explicit, never silently rebased. */
export class AutosaveQueue {
 private tail:Promise<unknown>=Promise.resolve();
 enqueue<T>(write:()=>Promise<T>):Promise<T>{
  const result=this.tail.then(write);
  this.tail=result.catch(()=>undefined);
  return result;
 }
}
export class ProjectStateManager {
 private queue=new AutosaveQueue();
 constructor(private context:WorkspaceProjectContext){}
 save(scope:ProjectScope,revision:number,payload:ProjectPayload):Promise<ProjectSnapshot>{
  const target={...scope},snapshot=structuredClone(payload);
  return this.queue.enqueue(()=>this.context.save(target,revision,snapshot));
 }
}
export const AUTOSAVE_DELAY=2000;
export const AUTOSAVE_MAX_INTERVAL=15000;
export function autosaveWait(first:number,last:number,now:number):number{
 return Math.max(0,Math.min(last+AUTOSAVE_DELAY,first+AUTOSAVE_MAX_INTERVAL)-now);
}
