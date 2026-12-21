import {test} from 'node:test';
import assert from 'node:assert/strict';
import {IDBFactory} from 'fake-indexeddb';
import {openProjectDatabase,ProjectStorage} from '../src/utils/projectStorage';
import {createProject} from '../src/design-system/projectRegistry';
import {badgeFontPixels,brandBadgeEvents,defaultBrand,editorBrand,projectBrand,v8Style} from '../src/utils/histovivaBrand';

test('V8 editor starts with accepted defaults before the switch, preserves prior custom settings and validates optional shared font size',()=>{
 const fresh=editorBrand();
 assert.equal(fresh.badges,false);assert.equal(fresh.badgeVersion,8);
 assert.deepEqual(fresh.badgeStyle,v8Style());
 assert.deepEqual(editorBrand(defaultBrand()),fresh);
 const custom={...defaultBrand(),badgeStyle:{...defaultBrand().badgeStyle,fill:'#123456'}};
 assert.deepEqual(editorBrand(custom).badgeStyle,custom.badgeStyle);
 const b={...fresh,badges:true,badgeStyle:{...fresh.badgeStyle,fontScale:.8,textOpacity:.5,backgroundOpacity:.6,opacity:.4}};
 assert.deepEqual(projectBrand(b),b);
 assert.deepEqual(badgeFontPixels(b.badgeStyle),{title:124,subtitle:77});
 for(const fontScale of [.69,1.11,NaN,'1'])assert.throws(()=>projectBrand({...b,badgeStyle:{...b.badgeStyle,fontScale}}));
 const scenes=[{text_overlay:'DATE',shots:[{shot_id:'a'}]},{text_overlay:'LOCATION',shots:[{shot_id:'b'}]}];
 assert.deepEqual(brandBadgeEvents(b,scenes,[{shot_id:'a',start_frame:0,end_frame:180},{shot_id:'b',start_frame:180,end_frame:360}]),[{start:15,end:165,text:'DATE'},{start:195,end:345,text:'LOCATION'}]);
});
test('one profile including font size and independent colors/transparency persists across reopen',async()=>{
 const factory=new IDBFactory(),p=createProject('histoviva','V8 global test');
 let storage=new ProjectStorage(await openProjectDatabase(factory));
 const payload={schemaVersion:2 as const,script:'',seoScript:'',thumbnailTitle:'',thumbnailBadge:'',chapters:'',production:{fps:30 as const,codec:'libx264' as const,resolution:'4k' as const,loopHours:0,scenes:[],narrative_scenes:[]}};
 const b=editorBrand(),brand={...b,badgeStyle:{...b.badgeStyle,fontScale:.8,text:'#FEDCBA',fill:'#123456',accent:'#ABCDEF',background:'#112233',textOpacity:.4,opacity:.6,accentOpacity:.7,backgroundOpacity:.2}};
 try{await storage.createProject(p);await storage.saveProject(p,1,payload);await storage.histovivaRenderMedia(p.projectId,2,{media:{motion:[],brand},expected:''});}finally{storage.close()}
 storage=new ProjectStorage(await openProjectDatabase(factory));
 try{assert.deepEqual((await storage.histovivaRenderMedia(p.projectId,2)).media.brand,brand);}finally{storage.close()}
});
test('saved V8 global profile applies in private Blomp render input without mutating original manifest boundaries',async()=>{
 const {applySavedBrand}=await import('../src/lib/histoviva-uhd.server');
 const original={project_id:'project',revision:2,boundaries:[{sample:0},{sample:1600}],brand:editorBrand()};
 const saved={...editorBrand(),badgeStyle:{...v8Style(),fontScale:.9,fill:'#123456'}};
 const updated=applySavedBrand(original,saved);
 assert.deepEqual(updated.brand,saved);assert.deepEqual(updated.boundaries,original.boundaries);
 assert.deepEqual(original.brand,editorBrand());assert.equal(applySavedBrand(original,undefined),original);
});
