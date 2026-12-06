export const OUTPUT_PROVIDERS=['drive','mega','koofr','r2','webdav'] as const;
export type OutputProvider=typeof OUTPUT_PROVIDERS[number];
export type CloudOutput={provider:OutputProvider;path:string;requiredBytes:number};
export const DEFAULT_CLOUD_OUTPUT:CloudOutput={provider:'drive',path:'',requiredBytes:0};
export const RUNNER_REPO='ZermeXX/story-nexus-render';
export const normalizeRunnerRepo=(repo:string)=>repo.trim().toLowerCase()==='zermexx/aetherflow-render'?RUNNER_REPO:repo.trim();
export const CLOUD_NAMES:Record<OutputProvider,string>={drive:'Google Drive',mega:'MEGA',koofr:'Koofr',r2:'Cloudflare R2',webdav:'WebDAV'};
export function validateCloudOutput(o:CloudOutput){
 if(!OUTPUT_PROVIDERS.includes(o.provider))throw Error('Неизвестное хранилище');
 if(o.provider==='drive')return;
 if(!Number.isSafeInteger(o.requiredBytes)||o.requiredBytes<0)throw Error('Некорректная оценка объёма');
 if(o.path.length>240||!/^[A-Za-z0-9 _./-]+$/.test(o.path)||o.path.split('/').some(p=>!p||p==='.'||p==='..'||p.trim()!==p))throw Error('Укажите папку латиницей, без начального /, двоеточия и ..');
 if(o.provider==='r2'&&!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(o.path.split('/')[0]))throw Error('R2: сначала имя бакета, затем папка');
}
export function cloudDispatchInputs(o:CloudOutput,repo:string,branch:string):Record<string,string>{
 validateCloudOutput(o);
 if(o.provider==='drive')return {};
 if(normalizeRunnerRepo(repo).toLowerCase()!==RUNNER_REPO.toLowerCase()||branch!=='main')throw Error('Альтернативные облака поддерживаются актуальным раннером story-nexus-render (main).');
 return {output_provider:o.provider,output_path:o.path,output_required_bytes:String(o.requiredBytes)};
}
