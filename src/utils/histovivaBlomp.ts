import {MAX_INPUT_PARTS,MiB,MOTION_BYTES,ART_BYTES,MEDIA_FILE_BYTES} from './histovivaMediaBudget';
export const BLOMP_MANIFEST_LIMIT=2*MiB;
export const BLOMP_UPLOAD_LIMIT=256*MiB;
export const BLOMP_DEFAULT_FOLDER='Histoviva_The_Voynich_Manuscript';
export const BLOMP_MAX_PACKAGE=MOTION_BYTES+ART_BYTES+MEDIA_FILE_BYTES+96*MiB+278*MiB;
export function blompPath(value:unknown):string{
 if(typeof value!=='string'||!value||value.length>512||value.split('/').some(s=>!s||s.length>180||s==='.'||s==='..'||s.trim()!==s||!/^[\p{L}\p{N} _.,@()+-]+$/u.test(s)))throw Error('Недопустимый путь Blomp');
 return value;
}
export function blompFolder(value:unknown):string{
 const s=blompPath(value);if(s.includes('/')||s.startsWith('.'))throw Error('Требуется имя папки проекта');return s;
}
export type BlompPart={path:string;bytes:number;sha256:string};
export type BlompManifest={format:'nexus-blomp-render';version:1;project_id:string;revision:number;folder:string;parts:BlompPart[]};
export function validateBlompManifest(raw:unknown):BlompManifest{
 const m=raw as BlompManifest;
 if(!m||m.format!=='nexus-blomp-render'||m.version!==1||typeof m.project_id!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(m.project_id)||!Number.isSafeInteger(m.revision)||m.revision<1||!Array.isArray(m.parts)||m.parts.length<4||m.parts.length>MAX_INPUT_PARTS)throw Error('Неверный манифест рендера Blomp');
 const folder=blompFolder(m.folder),seen=new Set<string>();let total=0;
 const parts=m.parts.map((p,i)=>{
  const path=blompPath(p?.path);
  if(path.startsWith(folder+'/')||seen.has(path)||!Number.isSafeInteger(p.bytes)||p.bytes<=0||p.bytes>([16,2,80,180][i]??64)*MiB||typeof p.sha256!=='string'||!/^[a-f0-9]{64}$/.test(p.sha256))throw Error('Неверная запись манифеста Blomp');
  seen.add(path);total+=p.bytes;if(total>BLOMP_MAX_PACKAGE)throw Error('Превышен лимит пакета');
  return {path,bytes:p.bytes,sha256:p.sha256};
 });
 return {format:m.format,version:1,project_id:m.project_id,revision:m.revision,folder,parts};
}
// Only the deterministic package produced for the existing native renderer is inferred.
// Relative paths are preserved; no instruction-only manifest is treated as a render package.
export function manifestFromFiles(folder:string,project_id:string,revision:number,files:BlompPart[]){
 const byName=new Map<string,BlompPart>();for(const f of files){const name=f.path.split('/').at(-1)!;if(byName.has(name))throw Error('Повторяющееся имя: '+name);byName.set(name,f);}
 const order:BlompPart[]=[];
 for(const name of ['project.json','boundaries.json','art.json','master.wav']){const f=byName.get(name);if(!f)throw Error('Нет '+name+' в пакете рендера');order.push(f);}
 for(const [prefix,suffix] of [['motion-','.mp4'],['music-source','.bin'],['prepared-','.png'],['art-source-','.bin']]){
  if(prefix==='music-source'){const f=byName.get(prefix+suffix);if(f)order.push(f);continue;}
  const group=files.filter(f=>{const n=f.path.split('/').at(-1)!;return n.startsWith(prefix)&&n.endsWith(suffix)&&/^\d+$/.test(n.slice(prefix.length,-suffix.length));});
  for(let i=0;i<group.length;i++){const f=byName.get(prefix+i+suffix);if(!f)throw Error('Пропущен номер '+prefix+i);order.push(f);}
 }
 return validateBlompManifest({format:'nexus-blomp-render',version:1,folder,project_id,revision,parts:order});
}
