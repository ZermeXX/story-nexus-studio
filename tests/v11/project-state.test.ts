import {test,expect} from 'bun:test';
import {IDBFactory} from 'fake-indexeddb';
import {openProjectDatabase,ProjectStorage} from '../../src/utils/projectStorage';
import {WorkspaceProjectContext,emptyProjectPayload} from '../../src/utils/workspaceProjectContext';
import {AutosaveQueue,ProjectStateManager,autosaveWait} from '../../src/core/project/ProjectStateManager';
test('autosave debounce and maximum deadline',()=>{
 expect(autosaveWait(0,0,0)).toBe(2000);
 expect(autosaveWait(0,14000,14000)).toBe(1000);
 expect(autosaveWait(0,16000,16000)).toBe(0);
});
test('queue serializes and survives rejected writes',async()=>{
 const q=new AutosaveQueue(),events:string[]=[];
 let release!:()=>void;
 const gate=new Promise<void>(r=>{release=r;});
 const first=q.enqueue(async()=>{events.push('first');await gate;throw new Error('failure');});
 const second=q.enqueue(async()=>{events.push('second');return 2;});
 await Promise.resolve();expect(events).toEqual(['first']);
 release();await expect(first).rejects.toThrow();expect(await second).toBe(2);
 expect(events).toEqual(['first','second']);
});
test('scoped snapshots persist, reject stale revisions and preserve V10 payload',async()=>{
 const db=new ProjectStorage(await openProjectDatabase(new IDBFactory())),c=new WorkspaceProjectContext(db),m=new ProjectStateManager(c);
 try{
 const h=await c.create('histoviva','H'),w=await c.create('the_whisker_trio','W');
 const scope={workspaceId:'histoviva' as const,projectId:h.project.projectId};
 const payload={...emptyProjectPayload(),script:'first',thumbnailTitle:'retained'};
 const saved=m.save(scope,1,payload);payload.script='mutated';
 expect((await saved).payload?.script).toBe('first');
 await expect(m.save(scope,1,payload)).rejects.toThrow();
 await expect(m.save({...scope,workspaceId:'the_whisker_trio'},2,payload)).rejects.toThrow();
 const next=await m.save(scope,2,{...payload,script:'second'});
 expect(next.project.revision).toBe(3);
 expect((await c.read(scope)).payload?.thumbnailTitle).toBe('retained');
 expect((await c.read({workspaceId:'the_whisker_trio',projectId:w.project.projectId})).payload).toEqual(emptyProjectPayload());
 }finally{db.close();}
});
