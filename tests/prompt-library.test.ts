import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {IDBFactory} from 'fake-indexeddb';
import {openProjectDatabase,ProjectStorage} from '../src/utils/projectStorage';
import {createProject} from '../src/design-system/projectRegistry';
import {blankPrompt,initialPrompts,changePrompts,parsePromptBackup,promptBackup,filterPrompts,PROMPT_MAX_BYTES} from '../src/utils/promptLibrary';
const draft={...blankPrompt(),title:'Test',text:'<img src=x onerror=alert(1)>',source:'local',license:'test'};
test('seed, CRUD, exact duplicate normalization, version and favorite',()=>{
 let entries=initialPrompts();assert.equal(entries.length,3);
 entries=changePrompts(entries,{type:'save',draft}).entries;
 const item=entries.at(-1)!;assert.equal(item.version,1);
 assert.throws(()=>changePrompts(entries,{type:'save',draft:{...draft,text:'\r\n'+draft.text+'\n'}}),/уже есть/);
 entries=changePrompts(entries,{type:'save',id:item.id,draft:{...draft,text:'changed'}}).entries;
 assert.equal(entries.at(-1)?.version,2);
 entries=changePrompts(entries,{type:'favorite',id:item.id}).entries;
 assert.equal(entries.at(-1)?.version,2);assert.equal(filterPrompts(entries,'CHANGED','all',true).length,1);
 assert.equal(changePrompts(entries,{type:'delete',id:item.id}).entries.length,3);
});
test('allowlisted JSON, bounded import, merge collision and no overwrite',()=>{
 const seeds=initialPrompts();assert.deepEqual(parsePromptBackup(promptBackup(seeds)),seeds);
 const incoming={...seeds[0],text:'new',title:'Imported',status:'reviewed' as const};
 const result=changePrompts(seeds,{type:'import',entries:[seeds[0],incoming,incoming]});
 assert.equal(result.added,1);assert.equal(result.skipped,2);
 assert.deepEqual(result.entries.slice(0,3),seeds);
 assert.notEqual(result.entries.at(-1)?.id,incoming.id);assert.equal(result.entries.at(-1)?.status,'draft');
 assert.throws(()=>parsePromptBackup(JSON.stringify({schema:'nexus-prompts',version:1,entries:[{...incoming,command:'run'}]})));
 assert.throws(()=>parsePromptBackup(' '.repeat(PROMPT_MAX_BYTES+1)));
 assert.throws(()=>parsePromptBackup('{"schema":"other","version":1,"entries":[]}'));
});
test('same existing IndexedDB, atomic revision, no reseed, project untouched',async()=>{
 const factory=new IDBFactory();
 const a=new ProjectStorage(await openProjectDatabase(factory)),b=new ProjectStorage(await openProjectDatabase(factory));
 try{
  const p=createProject('histoviva','Synthetic');await a.createProject(p);
  const payload={schemaVersion:1 as const,script:'LOCKED',chapters:'',seoScript:'',thumbnailTitle:'',thumbnailBadge:''};
  await a.saveProject(p,1,payload);const snapshot=await a.getProject('histoviva',p.projectId);
  const start=await a.promptLibrary();assert.equal(start.entries.length,3);
  const writes=await Promise.allSettled([a.promptLibrary(start.revision,{type:'save',draft}),b.promptLibrary(start.revision,{type:'save',draft:{...draft,text:'other'}})]);
  assert.equal(writes.filter(w=>w.status==='fulfilled').length,1);
  let now=await b.promptLibrary();assert.equal(now.entries.length,4);
  await assert.rejects(a.promptLibrary(now.revision,{type:'import',entries:[{...now.entries[0],version:0}]}));
  assert.deepEqual(await a.promptLibrary(),now);
  for(const e of now.entries)now=await a.promptLibrary(now.revision,{type:'delete',id:e.id});
  assert.equal((await b.promptLibrary()).entries.length,0);
  assert.deepEqual(await a.getProject('histoviva',p.projectId),snapshot);
  assert.deepEqual(await a.getPayload('histoviva',p.projectId),payload);
 }finally{a.close();b.close();}
 const reopened=new ProjectStorage(await openProjectDatabase(factory));
 try{assert.equal((await reopened.promptLibrary()).entries.length,0);}finally{reopened.close();}
});
