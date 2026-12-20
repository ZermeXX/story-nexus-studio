import {HistovivaScriptPanel,HistovivaArtPanel,HistovivaReleasePanel} from './HistovivaPreparationPanels';
import {HistovivaRenderMediaPanel} from './HistovivaRenderMediaPanel';
import {HistovivaMontageDiagnostic} from './HistovivaMontageDiagnostic';
import {HistovivaMasterPanel} from './HistovivaMasterPanel';
import {assertLegacyCompatible} from '../utils/histovivaLegacyGate';
import {AppShell,type NeonStudio} from './NeonDashboard';
import {previewLegacyDraft,readLegacyMigrationInput,migrateLegacyDraft,previewProjectProduction,openProjectProductionCopy,previewProductionReturn,type MigrationPreview} from '../utils/legacyMigration';
import {ConnectionHub} from '../lib/connection-hub';
import {ConnectionHubPanel} from './ConnectionHubPanel';
import {NexusToast,type NexusToastKind} from './NexusToast';
import {NexusConfirmDialog} from './NexusConfirmDialog';
import {saveUiLanguage,uiText} from './uiLanguage';
import {ContextHelp} from './ContextHelp';
import type {ComponentType} from 'react';
import {projectHelp} from './helpLibrary';
import {synchronizeTimeline,timelineDuration} from '../utils/timelineSynchronization';
import {LoopDurationControls} from '../components/LoopDurationControls';
import {LoopBuilderHeader} from '../components/LoopBuilderHeader';
import {ScopedRenderSettings} from './ScopedRenderSettings';
import {ProjectImagePanel,type ProjectImageUrls} from './ProjectImagePanel';
import {ThumbnailStudioView} from '../components/ThumbnailStudioView';
import {VoiceStudioView} from '../components/VoiceStudioView';
import {ImageArtEditorView} from '../components/ImageArtEditorView';
import type {ComponentProps} from 'react';
import {legacyExtras} from '../utils/legacyExtras';
import {ScopedTimelinePanel,ScopedAssetPanel} from './ScopedTimelinePanel';
import {MontageCombineView} from '../components/MontageCombineView';
import {hydrateCombine,captureCombine} from '../utils/nativeCombineBinding';
import {loadActiveRenderJob,type AetherCombineDraftSlice} from '../utils/aetherPersistence';
import {VerbaFlowTextWorkbench} from '../components/VerbaFlowTextWorkbench';
import {YouTubeSeoView} from '../components/YouTubeSeoView';
import {createDefaultYoutubeSeoState,type YoutubeSeoState} from '../utils/englishExport';
import type {NarrativeSceneItem} from '../components/MontageCombineView';
import {applyModulePatch} from '../utils/scopedModulePersistence';
import type {ProjectPayload} from '../utils/projectPayload';
import type {SetStateAction} from 'react';
import {projectPayload} from '../utils/projectPayload';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {openProjectDatabase,ProjectStorage,type ProjectAsset} from '../utils/projectStorage';
import {WorkspaceProjectContext,type ProjectSnapshot} from '../utils/workspaceProjectContext';
import {CHANNEL_PROFILES,allowsModule,readWorkspaceSelection,type WorkspaceId} from './workspaces';
import {createProject,projectFormat,allowsProjectFormat,defaultProjectFormat,type ProjectRecord,type ProjectFormat} from './projectRegistry';
function migrationNoticeRu(item:string):string{
 const labels:Record<string,string>={'draft root':'Корневые поля черновика',project:'Проект',verbaflow:'Сценарий','render settings':'Настройки рендера',combine:'Монтаж',SEO:'SEO',voice:'Озвучивание',thumbnails:'Обложки'};
 const count=item.match(/^(.+): (\d+) omitted or changed fields$/);
 if(count)return (labels[count[1]]??'Раздел')+': '+count[2]+' — пропущено или изменено полей';
 const notices:Record<string,string>={'binary assets and external file availability not migrated':'Медиафайлы не загружаются в облако автоматически; наличие внешних файлов нужно проверить отдельно','thumbnail slots not included':'Слоты обложек не включены','standalone SEO state not included':'Отдельные настройки SEO не включены','voice preferences not included':'Настройки озвучивания не включены','production scene summaries not included':'Краткие описания сцен не включены','library project name unchanged':'Название проекта в библиотеке остаётся прежним'};
 return notices[item]??'Неизвестное ограничение переноса — требуется проверка.';
}
function allowsProjectModule(p:ProjectRecord,tab:Parameters<typeof allowsModule>[1]){return allowsModule(p.workspaceId,tab)&& (tab!=='loop'||projectFormat(p)==='ambient');}

/** Single V1.0 shell: scoped project library and the existing production workbench. */
export function IsolatedProjectEditor({ProductionWorkbench}:{ProductionWorkbench?:ComponentType<{studio:NeonStudio;onSelect:(studio:NeonStudio)=>void;onWorkspaceChange?:(workspace:WorkspaceId)=>void;productionCopy?:{key:string;workspaceId:WorkspaceId;assets?:readonly ProjectAsset[]};onReturnCopy?:(raw:string,media:readonly File[])=>void}>;onExit?:()=>void}){
 const [productionOpen,setProductionOpen]=useState(false);
 const [migration,setMigration]=useState<{preview:MigrationPreview;raw:string;moduleSnapshots:(string|null)[];workspace:WorkspaceId;includeModules:boolean}|null>(null);
 const [migrationMessage,setMigrationMessage]=useState('');
 const [includeMigrationModules,setIncludeMigrationModules]=useState(true);
 const [productionMounted,setProductionMounted]=useState(false);
 const [productionCopy,setProductionCopy]=useState<{key:string;workspaceId:WorkspaceId;name:string;project:ProjectRecord;assets:readonly ProjectAsset[]}|undefined>();
 const [returnPreview,setReturnPreview]=useState<{raw:string;seoRaw:string|null;voiceRaw:string|null;thumbnailsRaw:string|null;media:readonly File[];omitted:string[]}|null>(null);
 const [productionPreview,setProductionPreview]=useState<{project:ProjectRecord;omitted:string[]}|null>(null);
 const [productionStudio,setProductionStudio]=useState<NeonStudio>('combine');
 const [productionWorkspace,setProductionWorkspace]=useState<WorkspaceId>(()=>readWorkspaceSelection());
 const storage=useRef<ProjectStorage|null>(null);
 const context=useRef<WorkspaceProjectContext|null>(null);
 const locked=useRef(false);
 const language='ru' as const;
 useEffect(()=>{saveUiLanguage('ru');},[]);
 const t=(en:string,ru:string)=>uiText(language,en,ru);
 const [hubOpen,setHubOpen]=useState(false);
 const [dashboardStudio,setDashboardStudio]=useState<NeonStudio>('verbaflow');
 const [libraryOpen,setLibraryOpen]=useState(false);
 const [hub]=useState(()=>new ConnectionHub());
 useEffect(()=>()=>hub.clear(),[hub]);
 const [ready,setReady]=useState(false);
 const [workspace,setWorkspace]=useState<WorkspaceId>('histoviva');
 useEffect(()=>{setMigration(null);setMigrationMessage('');},[workspace,includeMigrationModules]);
 const [projects,setProjects]=useState<ProjectRecord[]>([]);
 const [active,setActive]=useState<ProjectSnapshot|null>(null);
 const legacyBlocked=active?.payload?.schemaVersion===2;
 const hubScope=useMemo(()=>active&&active.payload?.schemaVersion!==2?{workspaceId:active.project.workspaceId,projectId:active.project.projectId,revision:String(active.project.revision)}:null,[active]);

 const [name,setName]=useState('');
 const [format,setFormat]=useState<ProjectFormat>('video');
 const [script,setScript]=useState('');
 const [chapters,setChapters]=useState('');
 const [seo,setSeo]=useState('');
 const [title,setTitle]=useState('');
 const [badge,setBadge]=useState('');
 const [production,setProduction]=useState('');
 const [extras,setExtras]=useState('');
 const [nativeTab,setNativeTab]=useState<'none'|'verbaflow'|'seo'|'combine'|'loop'|'thumb'|'voice'|'art'>('none');
 const [notification,setNotification]=useState<{message:string;kind:NexusToastKind}>({message:'',kind:'info'});
 const notice=notification.message;
 const setNotice=useCallback((message:string,kind:NexusToastKind='info')=>{setNotification({message,kind});},[]);
 const [archiveTarget,setArchiveTarget]=useState<ProjectRecord|null>(null);
 const [deleteDialog,setDeleteDialog]=useState<{project:ProjectRecord;step:1|2;value:string}|null>(null);
 const [nameDialog,setNameDialog]=useState<{project:ProjectRecord;mode:'rename'|'duplicate';value:string}|null>(null);
 const [imageUrls,setImageUrls]=useState<ProjectImageUrls>({});
 const [artInput,setArtInput]=useState<{dataUrl:string;label:string;nonce:number}|null>(null);
 const combineInvalid=useRef(false);
 const [dirty,setDirty]=useState(false);
 const [busy,setBusy]=useState(false);
 useEffect(()=>{if(!busy&&hubScope)hub.activate(hubScope);else hub.deactivate();},[hub,hubScope,busy]);
 const [assetBusy,setAssetBusy]=useState(false);
 const imageWrite=useRef(false);
 function acquireAssetWrite(){if(legacyBlocked||locked.current||imageWrite.current||!context.current)return false;imageWrite.current=true;setAssetBusy(true);return true;}
 function releaseAssetWrite(){imageWrite.current=false;setAssetBusy(false);}

 const [imageRefresh,setImageRefresh]=useState(0);
 const [error,setError]=useState('');
 function hydrate(snapshot:ProjectSnapshot|null){
  if(snapshot?.payload?.schemaVersion===2){setProductionOpen(false);setProductionMounted(false);setProductionCopy(undefined);setLibraryOpen(true);}
  combineInvalid.current=false;setNativeTab('none');setNotice('');setArtInput(null);
  setProduction(snapshot?.payload?.production===undefined?'':JSON.stringify(snapshot.payload.production,null,2));setExtras(snapshot?.payload?.legacyExtras===undefined?'':JSON.stringify(snapshot.payload.legacyExtras,null,2));
  if(snapshot?.project.projectId!==active?.project.projectId)setImageUrls({});
  setActive(snapshot);setScript(snapshot?.payload?.script??'');setChapters(snapshot?.payload?.chapters??'');setSeo(snapshot?.payload?.seoScript??'');setTitle(snapshot?.payload?.thumbnailTitle??'');setBadge(snapshot?.payload?.thumbnailBadge??'');setDirty(false);
 }
 useEffect(()=>{
  let cancelled=false;let owned:ProjectStorage|undefined;
  void (async()=>{try{
   const db=await openProjectDatabase();if(cancelled){db.close();return;}
   owned=new ProjectStorage(db);const c=new WorkspaceProjectContext(owned);
   const initial=await c.openWorkspace('histoviva');if(cancelled)return;
   storage.current=owned;context.current=c;setProjects(initial.projects);hydrate(initial.active);setReady(true);
  }catch{if(!cancelled)setError('Не удалось открыть базу проектов. Сохранённые данные не изменены.');}})();
  return()=>{cancelled=true;owned?.close();storage.current=null;context.current=null;};
 },[]);
 useEffect(()=>{
  if(!dirty)return;
  const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};
  window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);
 },[dirty]);
 async function run(action:(c:WorkspaceProjectContext)=>Promise<void>){
  if(locked.current||imageWrite.current||assetBusy||!context.current)return;
  hub.deactivate();locked.current=true;setBusy(true);setError('');
  try{await action(context.current);}catch{setError('Операция не выполнена. Текущие изменения сохранены в редакторе. Повторите после устранения конфликта хранилища.');}
  finally{locked.current=false;setBusy(false);}
 }
 async function save(c:WorkspaceProjectContext){
  if(combineInvalid.current)throw new Error('Unpersistable Montage changes');
  if(!active?.payload||!dirty)return;
  // One atomic revision, retaining other module data from the loaded snapshot.
  const scope={workspaceId:active.project.workspaceId,projectId:active.project.projectId};
  const input={...active.payload,script,chapters,seoScript:seo,thumbnailTitle:title,thumbnailBadge:badge,production:production.trim()?JSON.parse(production):undefined,legacyExtras:extras.trim()?JSON.parse(extras):undefined};
  assertLegacyCompatible(input);
  const validated=projectPayload(input);
  // Reject silent projection loss rather than claiming a complete round trip.
  const equal=(a:unknown,b:unknown):boolean=>{
   if(Object.is(a,b))return true;
   if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
   const x=a as Record<string,unknown>,y=b as Record<string,unknown>;
   const keys=Object.keys(x).filter(k=>x[k]!==undefined);
   return keys.length===Object.keys(y).filter(k=>y[k]!==undefined).length&&keys.every(k=>Object.prototype.hasOwnProperty.call(y,k)&&equal(x[k],y[k]));
  };
  if(!equal(input,validated))throw new Error('Unsupported production fields');
  const screen=(v:unknown):void=>{if(typeof v==='string'&&/-----BEGIN [^-]*PRIVATE KEY-----|\bgh[pousr]_[A-Za-z0-9_]{20,}|\bgithub_pat_[A-Za-z0-9_]{20,}|\bya29\.[A-Za-z0-9_-]+/i.test(v))throw new Error('Possible credential');if(v&&typeof v==='object')Object.values(v).forEach(screen);};
  screen(validated);
  const next=await c.save(scope,active.project.revision,validated);
  hydrate(next);setProjects(list=>list.map(p=>p.projectId===next.project.projectId?next.project:p));
 }
 async function changeWorkspace(next:WorkspaceId){
  await run(async c=>{await save(c);const data=await c.openWorkspace(next);setWorkspace(next);setProjects(data.projects);hydrate(data.active);});
 }
 async function select(id:string,studio?:NeonStudio){
  await run(async c=>{await save(c);const next=await c.select({workspaceId:workspace,projectId:id});hydrate(next);if(studio&&next.payload&&next.payload.schemaVersion!==2&&allowsProjectModule(next.project,studio)){setNativeTab(studio);setLibraryOpen(false);}});
 }
 async function importProject(file:File){
  await run(async ()=>{
   if(dirty||!storage.current)throw new Error('Save current changes before importing');
   if(file.size>96*1024*1024)throw new Error('Backup too large');
   const copy=await storage.current.importProject(workspace,JSON.parse(await file.text()));
   setProjects(list=>[...list,copy]);
  });
 }
 async function exportProject(p:ProjectRecord){
  await run(async ()=>{
   if(dirty||!storage.current)throw new Error('Save current changes before exporting');
   const backup=await storage.current.exportProject(p.workspaceId,p.projectId,p.revision);
   const url=URL.createObjectURL(new Blob([JSON.stringify(backup)],{type:'application/json'}));
   try{
    const link=document.createElement('a');link.href=url;link.download='story-nexus-'+p.projectId+'.json';
    document.body.appendChild(link);link.click();link.remove();
   }finally{window.setTimeout(()=>URL.revokeObjectURL(url),30000);}
  });
 }
 async function duplicateProject(p:ProjectRecord){
  setNameDialog({project:p,mode:'duplicate',value:p.name+t(" — copy"," — копия")});
 }
 async function duplicateProjectConfirmed(p:ProjectRecord,proposed:string){
  if(proposed===null||!proposed.trim())return;
  await run(async c=>{
   if(dirty)throw new Error('Save current changes before duplicating');
   const copy=await c.duplicate({workspaceId:p.workspaceId,projectId:p.projectId},p.revision,proposed);
   setProjects(list=>[...list,copy]);
  });
 }
 async function deleteArchivedProject(p:ProjectRecord){
  setDeleteDialog({project:p,step:1,value:''});
 }
 async function confirmDelete(p:ProjectRecord,name:string){
  if(name!==p.name)return;
  await run(async ()=>{
   if(dirty||!storage.current||active?.project.projectId===p.projectId)throw new Error('Cannot delete active project or while changes are unsaved');
   await storage.current.deleteArchivedProject(p.workspaceId,p.projectId,p.revision,name);
   setProjects(list=>list.filter(item=>item.projectId!==p.projectId));
  });
 }
 async function restoreProject(p:ProjectRecord){
  await run(async ()=>{
   if(dirty||!storage.current)throw new Error('Save current changes before restoring');
   const next=await storage.current.restoreProject(p.workspaceId,p.projectId,p.revision);
   setProjects(list=>list.map(item=>item.projectId===p.projectId?next:item));
  });
 }
 async function archiveProject(p:ProjectRecord){
  setArchiveTarget(p);
 }
 async function confirmArchive(p:ProjectRecord){
  await run(async ()=>{
   if(dirty||!storage.current)throw new Error('Save current changes before archiving');
   const next=await storage.current.archiveProject(p.workspaceId,p.projectId,p.revision);
   setProjects(list=>list.map(item=>item.projectId===p.projectId?next:item));
   if(active?.project.projectId===p.projectId){hydrate(null);setNativeTab('none');}
  });
 }
 async function renameProject(p:ProjectRecord){
  setNameDialog({project:p,mode:'rename',value:p.name});
 }
 async function renameProjectConfirmed(p:ProjectRecord,proposed:string){
  if(proposed===null||!proposed.trim()||proposed.trim()===p.name)return;
  await run(async c=>{
   if(dirty)throw new Error('Save current changes before renaming');
   const next=await c.rename({workspaceId:p.workspaceId,projectId:p.projectId},p.revision,proposed);
   setProjects(list=>list.map(item=>item.projectId===p.projectId?next.project:item));
   if(active?.project.projectId===p.projectId)setActive(next);
  });
 }
 function inspectProductionDraft(){
  setMigration(null);setMigrationMessage('');
  try{
   const input=readLegacyMigrationInput(localStorage,includeMigrationModules);
   if(input.raw===null){setMigrationMessage('Сохранённый производственный черновик отсутствует.');return;}
   const preview=previewLegacyDraft(input.raw,workspace,input.modules);
   setMigration({preview,raw:input.raw,moduleSnapshots:input.snapshots,workspace,includeModules:includeMigrationModules});
  }catch{setMigrationMessage('Черновик не соответствует поддерживаемому формату. Исходные данные не изменены. Можно отключить перенос дополнительных модулей и повторить проверку.');}
 }
 async function confirmProductionImport(){
  const pending=migration;if(!pending||pending.workspace!==workspace)return;
  await run(async c=>{
   if(dirty)throw new Error('Save current project first');
   const db=await openProjectDatabase();
   try{
    const result=await migrateLegacyDraft(db,localStorage,pending.workspace,true,pending.includeModules,{raw:pending.raw,snapshots:pending.moduleSnapshots});
    if(result.status==='missing')throw new Error('Draft missing');
    const snapshot=await c.openWorkspace(workspace);
    setProjects(snapshot.projects);setMigration(null);
    setMigrationMessage(result.status==='already_imported'?'Этот черновик уже перенесён. Исходные данные сохранены.':'Копия черновика добавлена в библиотеку. Исходные данные и текущий проект сохранены.');
   }finally{db.close();}
  });
 }
 function inspectProjectProduction(){
  if(!active?.payload||dirty||busy||assetBusy||productionMounted)return;
  try{setProductionPreview({project:active.project,omitted:previewProjectProduction(active.project,active.payload).omitted});}
  catch{setError('Не удалось подготовить производственную копию. Данные проекта не изменены.');}
 }
 async function confirmProjectProduction(){
  const pending=productionPreview;setProductionPreview(null);
  if(!pending||productionMounted||dirty||!ProductionWorkbench)return;
  await run(async c=>{
   if(loadActiveRenderJob()?.status==='running')throw new Error('Active shared render');
   const snapshot=await c.read({workspaceId:pending.project.workspaceId,projectId:pending.project.projectId});
   if(!snapshot.payload||snapshot.project.revision!==pending.project.revision)throw new Error('Project revision changed');
   if(!storage.current)throw new Error('Storage unavailable');
   const assets=await storage.current.readProductionAssets(snapshot.project.workspaceId,snapshot.project.projectId,snapshot.project.revision);
   const copy=openProjectProductionCopy(localStorage,snapshot.project,snapshot.payload);
   setProductionCopy({key:copy.key,workspaceId:snapshot.project.workspaceId,name:snapshot.project.name,project:snapshot.project,assets});
   setProductionStudio(projectFormat(snapshot.project)==='ambient'?'loop':'combine');setProductionMounted(true);setProductionOpen(true);setLibraryOpen(false);setHubOpen(false);
  });
 }
 async function inspectProductionReturn(raw:string,media:readonly File[]){
  const copy=productionCopy;if(!copy||dirty||busy||assetBusy)return;
  await run(async c=>{
   const snapshot=await c.read({workspaceId:copy.workspaceId,projectId:copy.project.projectId});
   if(!snapshot.payload||snapshot.project.revision!==copy.project.revision||localStorage.getItem(copy.key)!==raw)throw new Error('Production copy or revision changed');
   const seoRaw=localStorage.getItem(copy.key+':seo'),voiceRaw=localStorage.getItem(copy.key+':voice'),thumbnailsRaw=localStorage.getItem(copy.key+':thumbnails');
   const preview=previewProductionReturn(raw,snapshot.project,snapshot.payload,seoRaw,voiceRaw,thumbnailsRaw);
   setReturnPreview({raw,seoRaw,voiceRaw,thumbnailsRaw,media:media.slice(),omitted:preview.omitted});
  });
 }
 async function confirmProductionReturn(){
  const pending=returnPreview,copy=productionCopy;setReturnPreview(null);
  if(!pending||!copy||dirty||busy||assetBusy)return;
  await run(async c=>{
   const scope={workspaceId:copy.workspaceId,projectId:copy.project.projectId};
   const snapshot=await c.read(scope);
   if(!snapshot.payload||snapshot.project.revision!==copy.project.revision||localStorage.getItem(copy.key)!==pending.raw||localStorage.getItem(copy.key+':seo')!==pending.seoRaw||localStorage.getItem(copy.key+':voice')!==pending.voiceRaw||localStorage.getItem(copy.key+':thumbnails')!==pending.thumbnailsRaw||loadActiveRenderJob(copy.key+':render')?.status==='running')throw new Error('Production copy or revision changed');
   const preview=previewProductionReturn(pending.raw,snapshot.project,snapshot.payload,pending.seoRaw,pending.voiceRaw,pending.thumbnailsRaw);
   const saved=await c.save(scope,copy.project.revision,preview.payload,pending.media.map(file=>({name:file.name,blob:file})));
   if(workspace===scope.workspaceId){setProjects(list=>list.map(p=>p.projectId===scope.projectId?saved.project:p));if(active?.project.projectId===scope.projectId)hydrate(saved);}
   setProductionOpen(false);setProductionMounted(false);setProductionCopy(undefined);setLibraryOpen(true);setNotice('Изменения производственной копии сохранены новой ревизией проекта. Исходный черновик сохранён.','success');
  });
 }
 async function create(){
  await run(async c=>{await save(c);const next=await c.create(workspace,name,allowsProjectFormat(workspace,format)?format:defaultProjectFormat(workspace));const selected=await c.select({workspaceId:workspace,projectId:next.project.projectId});setProjects(await c.openWorkspace(workspace).then(x=>x.projects));hydrate(selected);setName('');});
 }
 async function createDocumentaryV2(){
  if(!storage.current||workspace!=='histoviva'||!name.trim())return;
  await run(async c=>{
   await save(c);
   const p=createProject('histoviva',name,'video');
   await storage.current!.createProject(p,{schemaVersion:2,script:'',seoScript:'',thumbnailTitle:'',thumbnailBadge:'',chapters:'',production:{fps:30,codec:'libx264',resolution:'4k',loopHours:0,scenes:[],narrative_scenes:[]}});
   const selected=await c.select({workspaceId:'histoviva',projectId:p.projectId});setProjects(await storage.current!.listProjects('histoviva'));hydrate(selected);setName('');
  });
 }
 async function refreshV2(projectId:string){
  if(!storage.current||!active||active.project.projectId!==projectId)throw Error('Project changed');
  const snapshot=await storage.current.getSnapshot('histoviva',projectId);
  if(!snapshot)throw Error('Project disappeared');
  setProjects(list=>list.map(p=>p.projectId===projectId?snapshot.project:p));
  if((await storage.current.getActiveProject('histoviva'))?.projectId===projectId)hydrate(snapshot);
 }
 // Native components use the same draft as the JSON editor, never global LocalStorage.
 function currentDraft():ProjectPayload{
  assertLegacyCompatible(active?.payload);
  if(!active?.payload)throw new Error('No project');
  return projectPayload({...active.payload,script,chapters,seoScript:seo,thumbnailTitle:title,thumbnailBadge:badge,production:production.trim()?JSON.parse(production):undefined,legacyExtras:extras.trim()?JSON.parse(extras):undefined});
 }
 function goHome(){
  if(!ready||locked.current||assetBusy||busy)return;
  void run(async c=>{
   if(!productionOpen)await save(c);
   setProductionOpen(false);setNativeTab('none');setDashboardStudio('verbaflow');setLibraryOpen(false);setHubOpen(false);
   window.scrollTo({top:0,behavior:'auto'});
  });
 }
 function openNative(tab:'verbaflow'|'seo'|'combine'|'loop'|'thumb'|'voice'|'art'){
  if(legacyBlocked||!active?.payload||!allowsProjectModule(active.project,tab))return;
  // Save and validate advanced JSON before mounting a native component.
  void run(async c=>{await save(c);setNativeTab(tab);});
 }
 function transferScenes(scenes:NarrativeSceneItem[],fullScript:string){
  try{
   const draft=currentDraft();
   const next=applyModulePatch(draft,{module:'combine',narrativeScenes:scenes});
   setProduction(JSON.stringify(next.production,null,2));setScript(fullScript);setSeo(fullScript);setDirty(true);setNotice('Сцены перенесены в текущий черновик проекта.','success');
  }catch{setNotice('Перенос сцен отклонён: формат данных не поддерживается. Черновик сохранён.','error');}
 }
 function updateNativeSeo(action:SetStateAction<YoutubeSeoState>){
  try{
   const draft=currentDraft();
   const previous=(draft.legacyExtras?.seo as YoutubeSeoState|undefined)??createDefaultYoutubeSeoState(workspace==='histoviva'?'Historical Doc':'Cozy Ambient');
   const next=typeof action==='function'?action(previous):action;
   const projected=applyModulePatch(draft,{module:'seo',seoScript:seo,seo:{tone:next.tone,selectedTitleId:next.selectedTitleId,titles:next.titles.map(t=>({id:t.id,category:t.category,categoryRu:t.categoryRu,title:t.title})),description:next.description,tagsString:next.tagsString}});
   setExtras(JSON.stringify(projected.legacyExtras,null,2));setDirty(true);
  }catch{setNotice('Изменения SEO отклонены. Черновик сохранён.','error');}
 }
 const combineCapture=useRef<(slice:AetherCombineDraftSlice)=>void>(()=>{});
 combineCapture.current=slice=>{
  try{
   const next=captureCombine(currentDraft(),slice);
   combineInvalid.current=false;
   const p=JSON.stringify(next.production,null,2),e=JSON.stringify(next.legacyExtras,null,2);
   if(p!==production||e!==extras){setProduction(p);setExtras(e);setDirty(true);}
  }catch{combineInvalid.current=true;setDirty(true);setError('Изменения монтажа не соответствуют формату проекта. Устраните ошибку перед закрытием редактора.');}
 };
 const onCombineChange=useRef((slice:AetherCombineDraftSlice)=>combineCapture.current(slice)).current;
 function changeLoop(key:'fps'|'codec'|'resolution'|'loopHours',value:string){
  try{
   const draft=currentDraft(),prev=draft.production??{fps:24,codec:'libx264',resolution:'4k',loopHours:3,scenes:[]};
   const next=projectPayload({...draft,production:{...prev,[key]:key==='fps'||key==='loopHours'?Number(value):value,...(key==='loopHours'&&prev.timeline_slots?{timeline_slots:synchronizeTimeline(prev.timeline_slots,Number(value),prev.fps)}:{})}});
   setProduction(JSON.stringify(next.production,null,2));setDirty(true);
  }catch{setNotice('Недопустимая настройка цикла или обрезка существующего таймлайна. Изменения не сохранены.','warning');}
 }
 const captureExtras=useRef<(section:'thumbnails'|'voice',value:unknown)=>void>(()=>{});
 captureExtras.current=(section,value)=>{
  try{const draft=currentDraft();const next=legacyExtras({...draft.legacyExtras,[section]:value});const encoded=JSON.stringify(next,null,2);if(encoded!==extras){setExtras(encoded);setDirty(true);}}
  catch{setError('Настройки модуля не поддерживаются');}
 };
 const onSlots=useRef<NonNullable<ComponentProps<typeof ThumbnailStudioView>['onSlotsChange']>>(value=>captureExtras.current('thumbnails',value)).current;
 const onProjectMasterReady=useRef(()=>{}).current;
 const onVoice=useRef<NonNullable<ComponentProps<typeof VoiceStudioView>['onPreferencesChange']>>(value=>captureExtras.current('voice',value)).current;
 async function persistNativeImage(slots:('A'|'B'|'C'|'art')[],source:Blob|string,nextTab?:'art'|'thumb'){
  if(!active||!storage.current||locked.current||imageWrite.current||assetBusy)return;
  const db=storage.current,scope={workspaceId:active.project.workspaceId,projectId:active.project.projectId};
  if(!acquireAssetWrite())return;setError('');
  try{
   if(typeof source==='string'&&!/^data:image\/(png|jpeg|webp);base64,/i.test(source))throw new Error('Only local raster data accepted');
   const blob=typeof source==='string'?await (await fetch(source)).blob():source;
   if(blob.size>32*1024*1024)throw new Error('Image too large');
   const bitmap=await createImageBitmap(blob);bitmap.close();
   await db.replaceProjectImages(scope.workspaceId,scope.projectId,slots,blob);
   setImageRefresh(v=>v+1);setNotice('Изображение сохранено: '+slots.join(', '),'success');
   if(nextTab){setArtInput(null);setNativeTab(nextTab);}
  }catch{setError('Не удалось сохранить изображение. Существующие изображения сохранены.');}
  finally{releaseAssetWrite();}
 }
 const [voiceAssetUrl,setVoiceAssetUrl]=useState('');
 useEffect(()=>{
  setVoiceAssetUrl('');let cancelled=false;let url='';
  if(active&&storage.current)void storage.current.getAsset(active.project.workspaceId,active.project.projectId,'master-voiceover').then(asset=>{
   if(cancelled||!asset)return;url=URL.createObjectURL(asset.blob);setVoiceAssetUrl(url);
  }).catch(()=>{});
  return()=>{cancelled=true;if(url)URL.revokeObjectURL(url);};
 },[active,imageRefresh]);
 async function persistVoiceAsset(file:File,duration:number,authorized:()=>boolean,provider:'elevenlabs'|'edgetts'){
  if(!active||!storage.current||!authorized()||!acquireAssetWrite())throw new Error('Project voice publication unavailable');
  const db=storage.current,p=active.project;
  try{await db.saveMasterVoiceover(p.workspaceId,p.projectId,p.revision,file,authorized,{provider,duration,createdAt:Date.now(),sourceRevision:p.revision});setImageRefresh(v=>v+1);setNotice(t('Project voiceover saved','Озвучка проекта сохранена'),'success');}
  finally{releaseAssetWrite();}
 }
 async function attachReleaseThumbnail(blob:Blob){
  if(!active||!storage.current||!acquireAssetWrite())return;
  const db=storage.current,scope=active.project;setError('');
  try{await db.saveReleaseThumbnail(scope.workspaceId,scope.projectId,blob);setImageRefresh(v=>v+1);setNotice('Обложка проекта сохранена','success');}
  catch{setError('Не удалось сохранить обложку. Существующее вложение сохранено.');}
  finally{releaseAssetWrite();}
 }
 async function removeNativeThumbnail(slot:'A'|'B'|'C'){
  if(!active||!storage.current||!acquireAssetWrite())return;
  const db=storage.current,scope=active.project;
  setError('');
  try{await db.removeProjectThumbnail(scope.workspaceId,scope.projectId,slot);setImageRefresh(v=>v+1);setNotice('Изображение удалено: '+slot,'success');}
  catch{setError('Не удалось удалить изображение. Существующий файл сохранён.');}
  finally{releaseAssetWrite();}
 }
 const artSource=useMemo(()=>artInput??(imageUrls.art?{dataUrl:imageUrls.art,label:'Сохранённое изображение проекта',nonce:0}:null),[artInput,imageUrls.art]);
 const nativeDraft=(()=>{if(legacyBlocked||nativeTab==='none'||!active?.payload||!allowsProjectModule(active.project,nativeTab))return null;try{return currentDraft();}catch{return null;}})();
 const field=(label:string,value:string,set:(v:string)=>void)=><label className="grid gap-1">{label}<textarea aria-label={label} value={value} disabled={legacyBlocked||assetBusy||busy||!active?.payload||nativeTab!=='none'} onChange={e=>{set(e.currentTarget.value);setDirty(true);}} className="min-h-20 rounded border border-studio-border bg-studio-bg p-2"/></label>;
 const projectFields = active?.payload&&<><details><summary>{t('Shared project fields','Общие поля проекта')}</summary>{field(t('VerbaFlow script','Сценарий VerbaFlow'),script,setScript)}{field(t('Chapters','Главы'),chapters,setChapters)}{field(t('SEO script','Сценарий SEO'),seo,setSeo)}{field(t('Thumbnail title','Заголовок обложки'),title,setTitle)}{field(t('Thumbnail badge','Метка обложки'),badge,setBadge)}</details>
 <details><summary>{t("Advanced production settings (JSON)","Расширенные настройки (JSON)")}</summary><p>{t("Only supported typed fields are accepted. Do not enter credentials. Empty text removes the corresponding optional section.","Допустимы только поддерживаемые поля. Не вводите ключи доступа. Пустой текст удаляет соответствующий необязательный раздел.")}</p>{field(t('Production settings JSON','Настройки производства JSON'),production,setProduction)}{field(t('Module settings JSON','Настройки модулей JSON'),extras,setExtras)}</details>
 <button type="button" disabled={!dirty||busy||!active?.payload} onClick={()=>void run(save)}>{t("Save project","Сохранить проект")}</button>
 <p role="status">{busy?t("Saving or loading…","Сохранение или загрузка…"):dirty?t("Unsaved changes","Не сохранено"):t("Project loaded","Проект загружен")}</p></>;
 const projectLibrary = <section id="nexus-project-library" tabIndex={-1} className="nexus-project-picker" aria-label="My projects"><h2>{t("My projects","Мои проекты")}</h2><button id="project-access-action" type="button" aria-expanded={hubOpen} onClick={()=>setHubOpen(true)}>Разрешения и доступ проекта</button>{ProductionWorkbench&&active?.payload&&<div className="nexus-help-row"><button type="button" disabled={legacyBlocked||dirty||busy||assetBusy||productionMounted} onClick={inspectProjectProduction}>Открыть производственную копию проекта</button>{productionMounted&&<small>Для открытия другого черновика сохраните работу и перезагрузите страницу.</small>}</div>}<details className="nexus-migration"><summary>Перенос производственного черновика</summary><p>Создаётся отдельная копия в выбранном канале. Существующие проекты и исходный черновик не перезаписываются. Медиафайлы необходимо привязать отдельно.</p><label><input type="checkbox" checked={includeMigrationModules} disabled={busy||assetBusy} onChange={ev=>setIncludeMigrationModules(ev.target.checked)}/> Включить сохранённые настройки SEO, озвучивания и обложек</label><button type="button" disabled={!ready||busy||assetBusy||dirty} onClick={inspectProductionDraft}>Проверить черновик перед переносом</button>{migration&&<div className="space-y-2" data-testid="migration-preview"><p>Проект: <strong>{migration.preview.project.name}</strong></p><p>Канал: {CHANNEL_PROFILES[migration.workspace].name}</p><p>Ограничения переноса:</p><ul>{migration.preview.omitted.map((item,i)=><li key={i}>{migrationNoticeRu(item)}</li>)}</ul><button type="button" disabled={busy||assetBusy||dirty} onClick={()=>void confirmProductionImport()}>Создать копию в библиотеке</button><button type="button" onClick={()=>setMigration(null)}>Отмена</button></div>}{migrationMessage&&<p role="status" data-testid="migration-message">{migrationMessage}</p>}</details><div className="nexus-channel-cards">{Object.values(CHANNEL_PROFILES).map(p=><button type="button" key={p.id} aria-pressed={workspace===p.id} disabled={assetBusy||!ready||busy} onClick={()=>void changeWorkspace(p.id)}><span>{p.id==='histoviva'?'HISTOVIVA':'The Whisker Trio'}</span><small>{p.id==='histoviva'?'История · Документальные видео':'Видео · Короткие ролики · Атмосфера'}</small></button>)}</div>
 <label className="grid gap-1">{t("Workspace","Канал")}<select aria-label="Isolated workspace" value={workspace} disabled={assetBusy||!ready||busy} onChange={e=>{const id=e.currentTarget.value;if(id==='histoviva'||id==='the_whisker_trio')void changeWorkspace(id);}}>{Object.values(CHANNEL_PROFILES).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
 <label className="grid gap-1">{t("Project","Проект")}<select aria-label="Isolated project" value={active?.project.projectId??''} disabled={assetBusy||!ready||busy} onChange={e=>{if(e.currentTarget.value)void select(e.currentTarget.value);}}><option value="" disabled>{t("Select project","Выберите проект")}</option>{projects.filter(p=>!p.archived).map(p=><option key={p.projectId} value={p.projectId}>{p.name}</option>)}</select></label>
 <div className="nexus-help-row"><label>{t("New project name","Название нового проекта")}<input aria-label="New project name" value={name} disabled={assetBusy||!ready||busy} onChange={e=>setName(e.currentTarget.value)}/></label><ContextHelp language={language} entry={projectHelp.name}/></div>
 <div className="nexus-help-row"><label>{language==='ru'?'Формат проекта':'Project format'}<select aria-label="Project format" value={allowsProjectFormat(workspace,format)?format:defaultProjectFormat(workspace)} disabled={assetBusy||!ready||busy} onChange={e=>{const v=e.currentTarget.value;if(allowsProjectFormat(workspace,v))setFormat(v);}}><option value="video">Видео</option><option value="shorts">Короткие ролики</option>{workspace==='the_whisker_trio'&&<option value="ambient">Атмосферное видео</option>}</select></label><ContextHelp language={language} entry={projectHelp.format}/></div><button type="button" disabled={assetBusy||!ready||busy||!name.trim()} onClick={()=>void create()}>{t("Create isolated project","Создать независимый проект")}</button>{workspace==='histoviva'&&<button type="button" disabled={assetBusy||!ready||busy||!name.trim()} onClick={()=>void createDocumentaryV2()}>Создать документальный проект V2</button>}<div className="nexus-help-row"><label>{t("Import project backup","Импорт резервной копии")}<input type="file" aria-label={t("Import project backup","Импорт резервной копии")} accept=".json,application/json" disabled={assetBusy||!ready||busy||dirty} onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value="";if(file)void importProject(file);}}/></label><ContextHelp language={language} entry={projectHelp.importBackup}/></div><div className="nexus-project-cards">{projects.filter(p=>!p.archived).map(p=><article className="nexus-project-card" key={p.projectId}><button type="button" aria-pressed={active?.project.projectId===p.projectId} disabled={assetBusy||!ready||busy} onClick={()=>void select(p.projectId)}><span className="nexus-card-cover" aria-hidden="true" data-format={projectFormat(p)}>{projectFormat(p)==='ambient'?'∞':projectFormat(p)==='shorts'?'▯':'▣'}</span><span className="nexus-card-name">{p.name}</span><small>{p.workspaceId==='histoviva'?'HISTOVIVA':'The Whisker Trio'} · {projectFormat(p)==='ambient'?t("Ambient","Эмбиент"):projectFormat(p)==='shorts'?'Короткий ролик':t("Video","Видео")}</small><small>{t("Created","Создан")}: <time dateTime={new Date(p.createdAt).toISOString()}>{new Date(p.createdAt).toLocaleDateString(language==='ru'?'ru-RU':'en-GB')}</time></small><small>{t("Updated","Изменён")}: <time dateTime={new Date(p.updatedAt).toISOString()}>{new Date(p.updatedAt).toLocaleDateString(language==='ru'?'ru-RU':'en-GB')}</time></small><span className="nexus-card-state">{active?.project.projectId===p.projectId?t("Active project","Активный проект"):t("Open project","Открыть проект")}</span></button><details className="nexus-card-menu"><summary aria-label={t("Project actions","Действия проекта")+": "+p.name}>{t("Actions","Действия")} ···</summary><button type="button" disabled={assetBusy||!ready||busy} onClick={()=>void select(p.projectId)}>{t("Open","Открыть")}</button><div className="nexus-help-row"><button type="button" disabled={assetBusy||!ready||busy||dirty} onClick={()=>void renameProject(p)}>{t("Rename","Переименовать")}</button><ContextHelp language={language} entry={projectHelp.rename}/></div><div className="nexus-help-row"><button type="button" disabled={assetBusy||!ready||busy||dirty} onClick={()=>void duplicateProject(p)}>{t("Duplicate","Дублировать")}</button><ContextHelp language={language} entry={projectHelp.duplicate}/></div><div className="nexus-help-row"><button data-nexus-export type="button" disabled={assetBusy||!ready||busy||dirty} onClick={()=>void exportProject(p)}>{t("Export project","Экспорт проекта")}</button><ContextHelp language={language} entry={projectHelp.exportBackup}/></div><div className="nexus-help-row"><button type="button" disabled={assetBusy||!ready||busy||dirty} onClick={()=>void archiveProject(p)}>{t("Archive project","Архивировать проект")}</button><ContextHelp language={language} entry={projectHelp.archive}/></div><button type="button" disabled={assetBusy||!ready||busy||active?.project.projectId!==p.projectId||!dirty||combineInvalid.current} onClick={()=>void run(save)}>{t("Save changes","Сохранить изменения")}</button><button type="button" disabled={assetBusy||!ready||busy} onClick={()=>void run(async c=>{await save(c);const next=await c.select({workspaceId:p.workspaceId,projectId:p.projectId});hydrate(next);setNativeTab('verbaflow');})}>{t("Open script studio","Открыть студию сценариев")}</button></details></article>)}</div><details className="nexus-card-menu" data-project-archive><summary>{t("Archived projects","Архив проектов")} ({projects.filter(p=>p.archived).length})</summary>{projects.filter(p=>p.archived).map(p=><div key={p.projectId}><span>{p.name}</span><div className="nexus-help-row"><button type="button" disabled={assetBusy||!ready||busy||dirty} onClick={()=>void restoreProject(p)}>{t("Restore project","Восстановить проект")}</button><ContextHelp language={language} entry={projectHelp.restore}/></div><div className="nexus-help-row"><button type="button" disabled={assetBusy||!ready||busy||dirty} onClick={()=>void deleteArchivedProject(p)}>{t("Delete archived project","Удалить архивный проект")}</button><ContextHelp language={language} entry={projectHelp.remove}/></div><div className="nexus-help-row"><button data-nexus-export type="button" disabled={assetBusy||!ready||busy||dirty} onClick={()=>void exportProject(p)}>{t("Export project","Экспорт проекта")}</button><ContextHelp language={language} entry={projectHelp.exportBackup}/></div></div>)}</details>{active?.payload&&nativeTab!=='none'&&<button type="button" disabled={busy||assetBusy} onClick={()=>void run(async c=>{await save(c);setNativeTab('none');setLibraryOpen(true);})}>Редактировать общие настройки проекта</button>}{nativeTab==='none'&&projectFields}</section>;
 return <main className="nexus-preview mx-auto space-y-4 p-4 text-studio-text">
 <header className="nexus-brand nexus-smart-header"><a className="nexus-header-identity" href={import.meta.env.BASE_URL} aria-label="На главную — Story Nexus Studio" title="На главную" onClick={e=>{if(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();goHome();}}><img src={import.meta.env.BASE_URL+'crown-favicon.png'} alt="" width={48} height={48}/><div className="nexus-header-brand"><h1 className="text-xl font-semibold">Story Nexus Studio</h1><p>V1.0</p></div></a><div className="nexus-header-context"><div className="nexus-header-item"><small>{t("Channel","Канал")}</small><strong>{(productionOpen?productionCopy?.workspaceId??productionWorkspace:workspace)==='histoviva'?'HISTOVIVA':'The Whisker Trio'}</strong></div><div className="nexus-header-item"><small>{t("Active project","Активный проект")}</small><strong title={productionOpen?undefined:active?.project.name}>{productionOpen?(productionCopy?.name??'Общий производственный черновик'):active?.project.name??t("No project","Нет проекта")}</strong></div><span className="nexus-header-status" data-state={productionOpen?'idle':error?'error':busy||assetBusy?'busy':dirty?'dirty':active?.payload?'saved':'idle'} role="status">{productionOpen?'Производственный режим':error?t("Check error","Проверьте ошибку"):busy||assetBusy?t("Working…","Выполняется…"):dirty?t("Unsaved changes","Не сохранено"):active?.payload?t("Saved locally","Сохранено локально"):t("No active draft","Нет активного черновика")}</span></div><div className="nexus-header-actions"><button type="button" disabled={productionOpen||!dirty||busy||assetBusy||!active?.payload||combineInvalid.current} onClick={()=>void run(save)}>{t("Quick save","Быстрое сохранение")}</button><button type="button" onClick={()=>{setProductionOpen(false);setLibraryOpen(true);requestAnimationFrame(()=>document.getElementById("nexus-project-library")?.scrollIntoView({block:"start"}));}}>{t("Project library","Библиотека проектов")}</button>{ProductionWorkbench&&<button type="button" aria-pressed={productionOpen} disabled={legacyBlocked||assetBusy||busy||dirty} onClick={()=>{if(productionOpen){goHome();}else{setProductionMounted(true);setProductionOpen(true);setProductionStudio(nativeTab==='none'?dashboardStudio:nativeTab);setLibraryOpen(false);setHubOpen(false);}}}>{productionOpen?'На главную':productionCopy?'Продолжить производственную копию':'Производственный черновик'}</button>}</div></header>
 {legacyBlocked&&<p data-histoviva-v2-blocked role="alert" className="rounded border border-studio-border bg-studio-bg p-3">Histoviva v2: прежние редакторы и рендер заблокированы. Используйте штатные панели V2 ниже.</p>}
 {legacyBlocked&&active?.payload&&active.project.workspaceId==='histoviva'&&!active.project.archived&&storage.current&&<HistovivaScriptPanel key={'v2-script:'+active.project.projectId+':'+active.project.revision} snapshot={active} storage={storage.current} disabled={busy||assetBusy||dirty} onChanged={()=>refreshV2(active.project.projectId)}/>}
 {legacyBlocked&&active?.payload&&active.project.workspaceId==='histoviva'&&!active.project.archived&&storage.current&&<HistovivaMasterPanel key={'voice:'+active.project.projectId+':'+active.project.revision} snapshot={active} storage={storage.current} disabled={busy||assetBusy||dirty} onBind={async(spoken,map,wav,retain)=>{
  if(locked.current||imageWrite.current||assetBusy||dirty||!storage.current||!context.current)throw Error('Project busy');
  locked.current=true;setBusy(true);hub.deactivate();
  try{const scope={workspaceId:active.project.workspaceId,projectId:active.project.projectId};
   await storage.current.bindHistovivaMaster(scope.projectId,active.project.revision,spoken,map,wav,retain);
   const next=await context.current.read(scope);hydrate(next);setProjects(list=>list.map(p=>p.projectId===next.project.projectId?next.project:p));
  }finally{locked.current=false;setBusy(false);}
 }}/>}


 {legacyBlocked&&active?.payload&&active.project.workspaceId==='histoviva'&&!active.project.archived&&storage.current&&<HistovivaArtPanel key={'v2-art:'+active.project.projectId+':'+active.project.revision} snapshot={active} storage={storage.current} disabled={busy||assetBusy||dirty} onChanged={()=>refreshV2(active.project.projectId)}/>}
 {legacyBlocked&&active?.payload&&active.project.workspaceId==='histoviva'&&!active.project.archived&&storage.current&&<HistovivaRenderMediaPanel key={'media:'+active.project.projectId+':'+active.project.revision} snapshot={active} storage={storage.current} disabled={busy||assetBusy||dirty}/>}
 {legacyBlocked&&active?.payload&&active.project.workspaceId==='histoviva'&&!active.project.archived&&storage.current&&<HistovivaMontageDiagnostic key={'montage:'+active.project.projectId+':'+active.project.revision} snapshot={active} storage={storage.current} disabled={busy||assetBusy||dirty}/>}
 {legacyBlocked&&active?.payload&&active.project.workspaceId==='histoviva'&&!active.project.archived&&storage.current&&<HistovivaReleasePanel key={'v2-release:'+active.project.projectId+':'+active.project.revision} snapshot={active} storage={storage.current} disabled={busy||assetBusy||dirty}/>}
 {hubOpen&&<div className="neon-hub-overlay"><section role="dialog" aria-modal="true" aria-label="Connection Hub"><div className="neon-hub-topbar"><div><strong>Подключения и доступ</strong><small>Выберите сервис, добавьте ключ и разрешите доступ проекту.</small></div><button type="button" onClick={()=>setHubOpen(false)}>{t("Close","Закрыть")}</button></div><ConnectionHubPanel language={language} hub={hub} scope={busy?null:hubScope} projectName={active?.project.name}/> <details><summary>{t("Production capabilities","Возможности производства")}</summary><p>{t("Project-scoped editing. Production rendering is disabled. Authorized strict preflight is available in ambient projects only.","Изолированное редактирование проектов. Полный рендер доступен в производственном черновике. Изолированные проекты пока поддерживают предварительную проверку в эмбиент-проектах.")}</p></details>
 </section></div>}
 {returnPreview&&productionCopy&&<NexusConfirmDialog title="Вернуть изменения в библиотеку?" message={productionCopy.name+' — обновится только исходная ревизия проекта, если она не менялась. Общий черновик и производственная копия сохраняются. Новых вложений: '+returnPreview.media.length+' ('+(returnPreview.media.reduce((n,f)=>n+f.size,0)/1048576).toFixed(2)+' МБ). Исходные файлы не заменяются. Ограничения: '+returnPreview.omitted.map(migrationNoticeRu).join('; ')} cancelLabel="Отмена" confirmLabel="Сохранить новую ревизию" onCancel={()=>setReturnPreview(null)} onConfirm={()=>void confirmProductionReturn()}/>}
 {productionPreview&&<NexusConfirmDialog title="Открыть производственную копию?" message={productionPreview.project.name+' — отдельный черновик этой ревизии. Общий производственный черновик и проект в библиотеке не перезаписываются. Если копия уже существует, она будет открыта повторно. Учётные данные подключений остаются сессионными. Параметры озвучивания, обложек, SEO и адреса облачного хранилища сохраняются отдельно. Перед загрузкой укажите папку Google Drive для этой копии. Ограничения: '+productionPreview.omitted.map(migrationNoticeRu).join('; ')} cancelLabel="Отмена" confirmLabel="Открыть копию" onCancel={()=>setProductionPreview(null)} onConfirm={()=>void confirmProjectProduction()}/>}
 {deleteDialog&&<NexusConfirmDialog key={'delete-'+deleteDialog.step} danger title={deleteDialog.step===1?t("Delete archived project?","Удалить архивный проект?"):t("Confirm project name","Подтвердите название проекта")} message={deleteDialog.step===1?deleteDialog.project.name+" — "+t("Permanently delete local project data? Export a backup first. Cloud files will not be deleted.","Безвозвратно удалить локальные данные? Сначала экспортируйте копию. Облачные файлы не удаляются."):t("Enter the exact project name to confirm deletion","Введите точное название проекта для подтверждения удаления")+": "+deleteDialog.project.name} input={deleteDialog.step===2?{label:t("Exact project name","Точное название проекта"),value:deleteDialog.value,onChange:value=>setDeleteDialog(current=>current?{...current,value}:null)}:undefined} cancelLabel={t("Cancel","Отмена")} confirmLabel={deleteDialog.step===1?t("Continue","Продолжить"):t("Delete permanently","Удалить навсегда")} confirmDisabled={deleteDialog.step===2&&deleteDialog.value!==deleteDialog.project.name} onCancel={()=>setDeleteDialog(null)} onConfirm={()=>{if(deleteDialog.step===1){setDeleteDialog({...deleteDialog,step:2});return;}const target=deleteDialog;setDeleteDialog(null);void confirmDelete(target.project,target.value);}}/>}
 {nameDialog&&<NexusConfirmDialog title={nameDialog.mode==='rename'?t("Rename project","Переименовать проект"):t("Duplicate project","Дублировать проект")} message={nameDialog.project.name} input={{label:t("Project name","Название проекта"),value:nameDialog.value,onChange:value=>setNameDialog(current=>current?{...current,value}:null)}} cancelLabel={t("Cancel","Отмена")} confirmLabel={nameDialog.mode==='rename'?t("Rename","Переименовать"):t("Duplicate","Дублировать")} confirmDisabled={!nameDialog.value.trim()||(nameDialog.mode==='rename'&&nameDialog.value.trim()===nameDialog.project.name)} onCancel={()=>setNameDialog(null)} onConfirm={()=>{const target=nameDialog;setNameDialog(null);void (target.mode==='rename'?renameProjectConfirmed(target.project,target.value):duplicateProjectConfirmed(target.project,target.value));}}/>}
 {archiveTarget&&<NexusConfirmDialog title={t("Archive project?","Архивировать проект?")} message={archiveTarget.name+" — "+t("Data will be retained.","Данные будут сохранены.")} cancelLabel={t("Cancel","Отмена")} confirmLabel={t("Archive","Архивировать")} onCancel={()=>setArchiveTarget(null)} onConfirm={()=>{const target=archiveTarget;setArchiveTarget(null);void confirmArchive(target);}}/>}

 {!ready&&!error&&<section className="nexus-startup" role="status"><img src={import.meta.env.BASE_URL+'crown-favicon.png'} width={72} height={72} alt=""/><h2>Story Nexus Studio</h2><p>{t("Opening project library…","Открываем библиотеку проектов…")}</p><div className="nexus-loading-track" aria-hidden="true"><span/></div></section>}
 {!ready&&error&&<section className="nexus-startup" role="alert"><h2>{t("Unable to open Studio","Не удалось открыть Studio")}</h2><p>{error}</p><button type="button" onClick={()=>window.location.reload()}>Повторить</button></section>}

 {error&&<section style={{display:'flex',alignItems:'flex-start',gap:12,padding:12,border:'1px solid #a64e65',borderRadius:12,background:'linear-gradient(120deg,#351c2c,#211c36)',color:'#ffe5eb'}}><span aria-hidden="true" style={{color:'#ff91aa',fontSize:22}}>!</span><div role="alert" style={{flex:1,minWidth:0,overflowWrap:'anywhere'}}><strong>{t("Check error","Проверьте ошибку")}</strong><p style={{margin:'4px 0 0'}}>{error}</p></div></section>}
 <AppShell selected={productionOpen?productionStudio:nativeTab==='none'?dashboardStudio:nativeTab} ru={true} onSettings={()=>{setLibraryOpen(true);requestAnimationFrame(()=>document.getElementById("project-access-action")?.focus());}} allowed={tab=>!legacyBlocked&&(productionOpen||(!libraryOpen&&nativeTab==='none')||!active?.payload||allowsProjectModule(active.project,tab))} disabled={!ready||busy||assetBusy} persistentWorkbench={!legacyBlocked&&productionMounted&&ProductionWorkbench?<div hidden={!productionOpen} style={productionOpen?undefined:{display:'none'}} className="nexus-production-workbench" data-studio={productionStudio}><details className="nexus-production-note" style={{margin:"0",padding:"4px 8px",fontSize:"12px"}}><summary style={{cursor:"pointer"}}>{productionCopy?"О производственной копии":"О производственном черновике"}</summary><p>{productionCopy?'Производственная копия проекта. Изменения основного черновика сохраняются отдельно; исходный проект и общий черновик не изменяются. Учётные данные подключений общие для сессии. Настройки озвучивания, обложек, SEO, очередь рендера, пресеты и адреса облачных подключений изолированы.':'Производственный черновик: полный набор инструментов, импорт манифестов и облачный рендер. Сохранённый черновик можно перенести в библиотеку через проверяемое создание копии. Автоматическая перезапись проектов исключена.'}</p></details><ProductionWorkbench studio={productionStudio} onSelect={setProductionStudio} onWorkspaceChange={setProductionWorkspace} productionCopy={productionCopy} onReturnCopy={(raw,media)=>void inspectProductionReturn(raw,media)}/></div>:null} workbench={productionOpen?<></>:!legacyBlocked&&active?.payload&&nativeDraft&&nativeTab!=='none'?( <section className="nexus-workspace-content" data-studio={nativeTab}>
 {notice&&<NexusToast kind={notification.kind} title={notification.kind==='success'?t("Success","Успешно"):notification.kind==='warning'?t("Warning","Внимание"):notification.kind==='error'?t("Error","Ошибка"):t("Notification","Уведомление")} message={notice} durationMs={notification.kind==='success'?6000:undefined} dismissLabel={t("Dismiss notification","Закрыть уведомление")} onDismiss={()=>setNotice('')}/>}
 {nativeDraft&&nativeTab==='verbaflow'&&<fieldset disabled={busy} key={active?.project.projectId+':verbaflow'} aria-label="Native VerbaFlow">
 <VerbaFlowTextWorkbench sourceText={script} onSourceTextChange={v=>{setScript(v);setDirty(true);}} projectName={active?.project.name} narrativeScenes={nativeDraft.production?.narrative_scenes??[]} onSendToVoiceStudio={v=>{setScript(v);setDirty(true);setNativeTab("voice");}} onSendScenesToTimeline={(scenes,v)=>{transferScenes(scenes,v);setNativeTab("combine");}} onSendToYoutubeSeo={(v,scenes)=>{if(scenes.length)transferScenes(scenes,v);else{setSeo(v);setDirty(true);}setNativeTab('seo');}} onSendChaptersToYoutubeSeo={v=>{setChapters(v);setDirty(true);}} onNotify={setNotice}/>
 </fieldset>}
 {nativeDraft&&nativeTab==='seo'&&<fieldset disabled={busy} key={active?.project.projectId+':seo'} aria-label="Native YouTube SEO">
 <YouTubeSeoView metadataDraftOnly={workspace==='histoviva'&&projectFormat(active!.project)==='video'} projectName={active?.project.name??''} scriptContext={seo||script} narrativeScenes={nativeDraft.production?.narrative_scenes??[]} loopSlots={nativeDraft.production?.timeline_slots??[]} externalChaptersTxt={chapters} onClearExternalChapters={()=>{setChapters('');setDirty(true);}} seoState={(nativeDraft.legacyExtras?.seo as YoutubeSeoState|undefined)??createDefaultYoutubeSeoState(workspace==='histoviva'?'Historical Doc':'Cozy Ambient')} onSeoStateChange={updateNativeSeo} onApplyTitleToThumbnail={v=>{setTitle(v);setDirty(true);}} onNotify={setNotice}/>
 </fieldset>}
 {nativeDraft&&nativeTab==='combine'&&<fieldset disabled={busy} key={active?.project.projectId+':combine'} aria-label="Native Montage Combine">
 <MontageCombineView isolatedEditing projectScope={{workspaceId:active!.project.workspaceId,projectId:active!.project.projectId}} projectRevision={String(active!.project.revision)} projectStorage={storage.current??undefined} ghToken="" ghRepo="" ghBranch="" gdriveFolderId="" onGdriveFolderIdChange={()=>{}} driveUser={null} driveToken={null} onDriveAuthChange={()=>{}} initialCombineDraft={hydrateCombine(nativeDraft)} onCombineDraftChange={onCombineChange} transferredScript="" onClearTransferredScript={()=>{}} onOpenConfigModal={()=>setNotice('Для облачного рендера откройте производственный черновик.','warning')} onStartRenderStatus={()=>{}} onCancelRenderRun={()=>{}} onNotify={setNotice} encodeManifestBase64={()=>''} terminalStatus="idle" terminalSeconds={0} terminalLogs={[]} onClearTerminalLogs={()=>{}}/>
 </fieldset>}
 {nativeDraft&&nativeTab==='loop'&&<fieldset disabled={busy||assetBusy} aria-label="Scoped Loop settings">
 <LoopBuilderHeader loopProjectName={active?.project.name??''} videoCodec={nativeDraft.production?.codec??'libx264'} videoCrf={nativeDraft.production?.render?.crf??18} videoFps={nativeDraft.production?.fps??24} audioBitrateKbps={nativeDraft.production?.render?.audioBitrate??320} actCrossfadeSec={nativeDraft.production?.render?.actCrossfadeSec??1} internalLoopCrossfadeSec={nativeDraft.production?.render?.internalCrossfadeSec??1} slotCount={nativeDraft.production?.timeline_slots?.length??0} totalInsertsCount={nativeDraft.production?.timeline_slots?.reduce((n,s)=>n+s.inserts.length,0)??0} durationLabel={'Target '+(nativeDraft.production?.loopHours??3)+'h'}/>
 <p>{t("Shared native header with scoped editing panels. Legacy manifest import and render dispatch are not mounted.","Настройки текущего проекта. Импорт производственного манифеста и запуск рендера доступны в производственном черновике.")}</p>
 {(['fps','codec','resolution','loopHours'] as const).map(k=><label key={k}>{{fps:'Частота кадров',codec:'Видеокодек',resolution:'Разрешение',loopHours:'Длительность (часы)'}[k]}<select aria-label={'Loop '+k} value={String(nativeDraft.production?.[k]??({fps:24,codec:'libx264',resolution:'4k',loopHours:3}[k]))} onChange={e=>changeLoop(k,e.target.value)}>{({fps:['24','30','60'],codec:['libx264','libx265'],resolution:['720p','1080p','2k','4k'],loopHours:['3','4','5','6','7','8','9','10']}[k]).map(v=><option key={v}>{v}</option>)}</select></label>)}
 <LoopDurationControls loopHours={nativeDraft.production?.loopHours??3} durationSummary={nativeDraft.production?.timeline_slots?.length?'Calculated timeline: '+timelineDuration(nativeDraft.production.timeline_slots).toFixed(3)+' sec (excluding final black)':'No timeline slots yet; target only.'} onPreset={hours=>changeLoop('loopHours',String(hours))} onExact={value=>{const n=Number(value);if(Number.isInteger(n)&&n>=3&&n<=10)changeLoop('loopHours',value);}}/>
 <ScopedRenderSettings production={nativeDraft.production??{fps:24,codec:'libx264',resolution:'4k',loopHours:3,scenes:[]}} onChange={next=>{try{const validated=projectPayload({...nativeDraft,production:next});setProduction(JSON.stringify(validated.production,null,2));setDirty(true);}catch{setNotice('Недопустимые настройки рендера','error');}}}/>
 <ScopedTimelinePanel production={nativeDraft.production??{fps:24,codec:'libx264',resolution:'4k',loopHours:3,scenes:[]}} onChange={next=>{try{const validated=projectPayload({...nativeDraft,production:next});setProduction(JSON.stringify(validated.production,null,2));setDirty(true);}catch{setNotice('Недопустимые настройки таймлайна','error');}}}/>
 </fieldset>}
 {nativeDraft&&nativeTab==='loop'&&active&&storage.current&&<fieldset disabled={busy||assetBusy} key={active.project.projectId+':assets'}>
 <ScopedAssetPanel storage={storage.current} scope={{workspaceId:active.project.workspaceId,projectId:active.project.projectId}} payload={nativeDraft} busy={busy||assetBusy} acquireWrite={acquireAssetWrite} releaseWrite={releaseAssetWrite} saveBeforeAttach={async()=>{if(!context.current||dirty)throw new Error('Save project and reopen Loop settings before attaching');}}/>
 </fieldset>}


 {nativeDraft&&nativeTab==='thumb'&&<fieldset disabled={busy||assetBusy} key={active?.project.projectId+':thumb'} aria-label="Native Thumbnail Studio">
 <ThumbnailStudioView isolatedEditing onProjectReleaseThumbnail={blob=>void attachReleaseThumbnail(blob)} onProjectImageRemove={slot=>void removeNativeThumbnail(slot)} onProjectImageData={(slot,url)=>void persistNativeImage([slot],url)} onProjectImageFile={(slot,file)=>void persistNativeImage([slot],file)} projectImageUrls={imageUrls} initialSlots={nativeDraft.legacyExtras?.thumbnails as ComponentProps<typeof ThumbnailStudioView>['initialSlots']} onSlotsChange={onSlots} thumbTitle={title} onThumbTitleChange={v=>{setTitle(v);setDirty(true);}} thumbBadge={badge} onThumbBadgeChange={v=>{setBadge(v);setDirty(true);}} scriptContext={script} onSendToArtEditor={dataUrl=>void persistNativeImage(['art'],dataUrl,'art')} onNotify={setNotice}/>
 </fieldset>}
 {nativeDraft&&nativeTab==='voice'&&<fieldset disabled={busy||assetBusy} key={active?.project.projectId+':voice'} aria-label="Native Voice Studio">
 {voiceAssetUrl&&<div className="min-w-0 max-w-full"><p>{t('Stored master voiceover','Сохранённая озвучка')}</p><audio aria-label="Stored master voiceover" controls src={voiceAssetUrl} className="w-full max-w-full"/><a href={voiceAssetUrl} download="master_voiceover.mp3">master_voiceover.mp3</a></div>}
 <button type="button" onClick={()=>setHubOpen(true)}>Подключить диктора для проекта</button>
 <VoiceStudioView isolatedEditing onProjectVoiceAsset={persistVoiceAsset} projectConnection={{hub,scope:busy?null:hubScope}} initialPreferences={nativeDraft.legacyExtras?.voice as ComponentProps<typeof VoiceStudioView>['initialPreferences']} onPreferencesChange={onVoice} scriptText={script} onScriptTextChange={v=>{setScript(v);setDirty(true);}} onMasterVoiceoverReady={onProjectMasterReady} onNotify={setNotice}/>
 </fieldset>}
 {nativeDraft&&nativeTab==='art'&&<fieldset disabled={busy||assetBusy} key={active?.project.projectId+':art'} aria-label="Native Image Art Editor">
 <p>{t("Apply to cover A saves the flattened art result and cover A atomically. Unsaved canvas edits remain temporary.","Применение к обложке A сохраняет изображение и обложку одной операцией. Несохранённые изменения холста временные.")}</p>
 <ImageArtEditorView workspace={workspace} incomingAsset={artSource} onApplyToThumbnailCoverA={url=>void persistNativeImage(['art','A'],url,'thumb')} onNotify={setNotice}/>
 </fieldset>}
 {active&&storage.current&&<ProjectImagePanel key={active.project.projectId+':images'} storage={storage.current} scope={{workspaceId:active.project.workspaceId,projectId:active.project.projectId}} refresh={imageRefresh} onUrls={setImageUrls} acquireWrite={acquireAssetWrite} releaseWrite={releaseAssetWrite} busy={busy||assetBusy}/>}
 {projectFields}
 </section>):undefined} onSelect={tab=>{if(legacyBlocked)return;if(productionOpen){setProductionStudio(tab);return;}if((libraryOpen||nativeTab!=='none')&&active?.payload){setLibraryOpen(false);setDashboardStudio(tab);openNative(tab);return;}if(!ProductionWorkbench)return;void run(async c=>{await save(c);setDashboardStudio(tab);setProductionStudio(tab);setProductionMounted(true);setProductionOpen(true);setLibraryOpen(false);setHubOpen(false);});}} onLibrary={()=>setLibraryOpen(true)} onNew={()=>{setLibraryOpen(true);requestAnimationFrame(()=>document.querySelector<HTMLInputElement>('[aria-label="New project name"]')?.focus());}} onArchive={()=>{setLibraryOpen(true);requestAnimationFrame(()=>{const d=document.querySelector<HTMLDetailsElement>('#nexus-project-library > details[data-project-archive]');if(d){d.open=true;d.scrollIntoView();}});}}>{projects.filter(p=>!p.archived&&allowsProjectModule(p,dashboardStudio)).slice().sort((a,b)=>b.updatedAt-a.updatedAt).slice(0,5).map(p=><button className="neon-recent-row" key={p.projectId} disabled={busy||assetBusy||!ready} onClick={()=>void select(p.projectId,dashboardStudio)}>{p.name}</button>)}{!projects.some(p=>!p.archived&&allowsProjectModule(p,dashboardStudio))&&<p>Нет совместимых проектов в выбранном канале.</p>}</AppShell>
 {!productionOpen&&(!nativeDraft||nativeTab==='none')&&<div className="neon-library" data-open={libraryOpen}>{projectLibrary}</div>}
 {active&&!active.payload&&<p role="alert">{t("Project has no payload. Editing disabled.","Проект не содержит данных. Редактирование отключено.")}</p>}
 <div className="nexus-workspace-layout" data-project-state={active?.payload?"active":"empty"}>
 {!active?.payload&&<section className="nexus-empty-state" aria-label="Empty workspace"><h2>{t("Choose or create a project","Выберите или создайте проект")}</h2><p>{t("Studio tools become available after opening a project.","Инструменты студии доступны после открытия проекта.")}</p></section>}
 </div>
 {!productionOpen&&nativeDraft&&nativeTab!=='none'&&libraryOpen?projectLibrary:null}
 </main>;
}
