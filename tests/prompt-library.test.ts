import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {IDBFactory} from 'fake-indexeddb';
import {openProjectDatabase,ProjectStorage} from '../src/utils/projectStorage';
import {createProject} from '../src/design-system/projectRegistry';
import {blankPrompt,initialPrompts,changePrompts,parsePromptBackup,promptBackup,filterPrompts,groupPrompts,PROMPT_KEY,PROMPT_MAX_BYTES} from '../src/utils/promptLibrary';
const draft={...blankPrompt(),title:'Test',text:'<img src=x onerror=alert(1)>',source:'local',license:'test'};
test('seed, CRUD, exact duplicate normalization, version and favorite',()=>{
 let entries=initialPrompts();assert.equal(entries.length,6);
 entries=changePrompts(entries,{type:'save',draft}).entries;
 const item=entries.at(-1)!;assert.equal(item.version,1);
 assert.throws(()=>changePrompts(entries,{type:'save',draft:{...draft,text:'\r\n'+draft.text+'\n'}}),/уже есть/);
 entries=changePrompts(entries,{type:'save',id:item.id,draft:{...draft,text:'changed'}}).entries;
 assert.equal(entries.at(-1)?.version,2);
 entries=changePrompts(entries,{type:'favorite',id:item.id}).entries;
 assert.equal(entries.at(-1)?.version,2);assert.equal(filterPrompts(entries,'CHANGED','all',true).length,1);
 assert.equal(changePrompts(entries,{type:'delete',id:item.id}).entries.length,6);
});
test('allowlisted JSON, bounded import, merge collision and no overwrite',()=>{
 const seeds=initialPrompts();assert.deepEqual(parsePromptBackup(promptBackup(seeds)),seeds);
 const incoming={...seeds[0],text:'new',title:'Imported',status:'reviewed' as const};
 const result=changePrompts(seeds,{type:'import',entries:[seeds[0],incoming,incoming]});
 assert.equal(result.added,1);assert.equal(result.skipped,2);
 assert.deepEqual(result.entries.slice(0,6),seeds);
 assert.notEqual(result.entries.at(-1)?.id,incoming.id);assert.equal(result.entries.at(-1)?.status,'draft');
 assert.throws(()=>parsePromptBackup(JSON.stringify({schema:'nexus-prompts',version:2,entries:[{...incoming,command:'run'}]})));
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
  const start=await a.promptLibrary();assert.equal(start.entries.length,6);
  const writes=await Promise.allSettled([a.promptLibrary(start.revision,{type:'save',draft}),b.promptLibrary(start.revision,{type:'save',draft:{...draft,text:'other'}})]);
  assert.equal(writes.filter(w=>w.status==='fulfilled').length,1);
  let now=await b.promptLibrary();assert.equal(now.entries.length,7);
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

test('independent languages, versions, review, grouping and deletion',()=>{
 const seeds=initialPrompts();assert.equal(groupPrompts(seeds).length,3);
 const ru=seeds[0],en=seeds[1];assert.equal(ru.groupId,en.groupId);assert.equal(en.status,'draft');
 const {id,groupId,version,...enDraft}=en;
 let entries=changePrompts(seeds,{type:'save',id,draft:{...enDraft,text:'English revised',status:'reviewed'}}).entries;
 assert.deepEqual(entries[0],ru);assert.equal(entries[1].version,2);assert.equal(entries[1].status,'reviewed');
 assert.throws(()=>changePrompts(entries,{type:'save',groupId,draft:{...draft,language:'en'}}),/язык уже есть/);
 entries=changePrompts(entries,{type:'delete',id}).entries;
 assert.deepEqual(entries[0],ru);assert.equal(groupPrompts(entries).length,3);
 entries=changePrompts(entries,{type:'save',groupId,draft:{...draft,language:'en'}}).entries;
 assert.equal(groupPrompts(entries)[0].length,2);
 const restored=changePrompts([], {type:'import',entries:parsePromptBackup(promptBackup(entries))}).entries;
 assert.equal(groupPrompts(restored)[0].length,2);assert.ok(restored.every(e=>e.status==='draft'));
 assert.equal(groupPrompts(changePrompts(entries,{type:'deleteGroup',id:groupId}).entries).length,2);
});
test('v1 JSON and one-time IndexedDB migration preserve custom/deleted records',async()=>{
 const factory=new IDBFactory(),db=await openProjectDatabase(factory);
 const ru=initialPrompts()[0];const {language,groupId,...legacy}=ru;
 const custom={...legacy,id:'custom',title:'Custom',text:'my exact text',version:7,status:'reviewed' as const};
 const old=[legacy,custom];
 const fromFile=parsePromptBackup(JSON.stringify({schema:'nexus-prompts',version:1,entries:old}));
 assert.equal(fromFile[1].text,custom.text);assert.equal(fromFile[1].version,7);
 await new Promise<void>((resolve,reject)=>{const tx=db.transaction('metadata','readwrite');tx.objectStore('metadata').put({key:PROMPT_KEY,revision:9,entries:old});tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);});
 const a=new ProjectStorage(db);
 try{
  let library=await a.promptLibrary();assert.equal(library.revision,10);assert.equal(library.entries.length,3);
  assert.deepEqual(library.entries[1],fromFile[1]);assert.equal(library.entries[2].language,'en');assert.equal(library.entries[2].groupId,ru.id);
  assert.deepEqual(await a.promptLibrary(),library);
  library=await a.promptLibrary(library.revision,{type:'delete',id:library.entries[2].id});
  assert.equal((await a.promptLibrary()).entries.length,2);
 }finally{a.close();}
 const reopened=new ProjectStorage(await openProjectDatabase(factory));try{assert.equal((await reopened.promptLibrary()).entries.length,2);}finally{reopened.close();}
});
