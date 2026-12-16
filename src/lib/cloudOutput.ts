export const OUTPUT_PROVIDERS=['drive','mega','koofr','blomp','webdav'] as const;
export type OutputProvider=typeof OUTPUT_PROVIDERS[number];
export type CloudOutput={provider:OutputProvider;path:string;requiredBytes:number};
export const DEFAULT_CLOUD_OUTPUT:CloudOutput={provider:'drive',path:'',requiredBytes:0};
export const RUNNER_REPO='ZermeXX/story-nexus-render';
export const normalizeRunnerRepo=(repo:string)=>repo.trim().toLowerCase()==='zermexx/aetherflow-render'?RUNNER_REPO:repo.trim();
export const CLOUD_NAMES:Record<OutputProvider,string>={drive:'Google Drive',mega:'MEGA',koofr:'Koofr',blomp:'Blomp S3',webdav:'WebDAV'};
export function validateCloudOutput(o:CloudOutput){
 if(!OUTPUT_PROVIDERS.includes(o.provider))throw Error('Неизвестное хранилище');
 if(o.provider==='drive')return;
 if(!Number.isSafeInteger(o.requiredBytes)||o.requiredBytes<0)throw Error('Некорректная оценка объёма');
 if(o.path.length>240||!(o.provider==='blomp'?/^[A-Za-z0-9 _./@+-]+$/:/^[A-Za-z0-9 _./-]+$/).test(o.path)||o.path.split('/').some(p=>!p||p==='.'||p==='..'||p.trim()!==p))throw Error('Укажите папку латиницей, без начального /, двоеточия и ..');
}
/** Real dispatch policy only; local settings and pure serialization remain supported. */
export const BLOMP_REAL_EXPORT_BLOCKED='BLOMP_REAL_EXPORT_BLOCKED: Blomp доступен только в локальной симуляции. Выберите другое хранилище явно.';
export function assertRealCloudOutputAllowed(o:unknown):void{
 const provider=o&&typeof o==='object'?(o as {provider?:unknown}).provider:undefined;
 if(provider==='blomp')throw Error(BLOMP_REAL_EXPORT_BLOCKED);
 if(provider!=='drive'&&provider!=='mega'&&provider!=='koofr'&&provider!=='webdav')throw Error('REAL_CLOUD_OUTPUT_PROVIDER_BLOCKED');
}
/** Inspect routing fields only, not arbitrary text or local roundtrip metadata. */
export function assertManifestOutputAllowed(value:unknown,driveOnly=false):void{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('INVALID_EXPORT_MANIFEST');
 const root=value as Record<string,unknown>;
 const check=(provider:unknown)=>{
  assertRealCloudOutputAllowed({provider});
  if(driveOnly&&provider!=='drive')throw Error('DRIVE_ONLY_OUTPUT_REQUIRED');
 };
 if(Object.prototype.hasOwnProperty.call(root,'output_provider'))check(root.output_provider);
 if(Object.prototype.hasOwnProperty.call(root,'cloud_export')){
  const raw=root.cloud_export;
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('INVALID_EXPORT_MANIFEST');
  const cloud=raw as Record<string,unknown>;
  for(const key of ['provider','output_provider'])if(Object.prototype.hasOwnProperty.call(cloud,key))check(cloud[key]);
 }
}
export function cloudDispatchInputs(o:CloudOutput,repo:string,branch:string):Record<string,string>{
 validateCloudOutput(o);
 if(o.provider==='drive')return {};
 if(normalizeRunnerRepo(repo).toLowerCase()!==RUNNER_REPO.toLowerCase()||branch!=='main')throw Error('Альтернативные облака поддерживаются актуальным раннером story-nexus-render (main).');
 return {output_provider:o.provider,output_path:o.path,output_required_bytes:String(o.requiredBytes)};
}

// Browser-local output preferences, scoped exactly like the existing draft/copy state.
// Never persist tokens, run IDs, diagnostic results or arbitrary extra fields.
const outputPreferenceKey=(scope:string)=>'nexus.cloud-output.v1:'+encodeURIComponent(scope);
function projectCloudPreference(raw:unknown):CloudOutput{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('INVALID_CLOUD_PREFERENCE');
 const x=raw as Record<string,unknown>;
 if(typeof x.provider!=='string'||!OUTPUT_PROVIDERS.includes(x.provider as OutputProvider)||typeof x.path!=='string'||typeof x.requiredBytes!=='number'||!Number.isSafeInteger(x.requiredBytes)||x.requiredBytes<0)throw Error('INVALID_CLOUD_PREFERENCE');
 const value:CloudOutput=x.provider==='drive'?{...DEFAULT_CLOUD_OUTPUT}:{provider:x.provider as OutputProvider,path:x.path,requiredBytes:x.requiredBytes};
 validateCloudOutput(value);
 return value;
}
export function loadCloudOutputPreference(scope:string,storage?:Pick<Storage,'getItem'>):CloudOutput{
 try{const raw=(storage??globalThis.localStorage).getItem(outputPreferenceKey(scope));return raw?projectCloudPreference(JSON.parse(raw)):{...DEFAULT_CLOUD_OUTPUT};}catch{return {...DEFAULT_CLOUD_OUTPUT};}
}
export function saveCloudOutputPreference(scope:string,value:CloudOutput,storage?:Pick<Storage,'getItem'|'setItem'>):void{
 const clean=projectCloudPreference(value),target=storage??globalThis.localStorage,key=outputPreferenceKey(scope),raw=JSON.stringify(clean);
 target.setItem(key,raw);
 if(target.getItem(key)!==raw)throw Error('CLOUD_PREFERENCE_NOT_SAVED');
}
