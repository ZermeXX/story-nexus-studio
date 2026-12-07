import {useEffect,useLayoutEffect,useState,useRef} from 'react';
import type {ProjectStorage} from '../utils/projectStorage';
import type {ProjectScope} from '../utils/workspaceProjectContext';
export type ImageSlot='A'|'B'|'C'|'art';
export type ProjectImageUrls=Partial<Record<ImageSlot|'release',string>>;
export function ProjectImagePanel({storage,scope,onUrls,acquireWrite,releaseWrite,busy,refresh=0}:{storage:ProjectStorage;scope:ProjectScope;onUrls:(urls:ProjectImageUrls)=>void;acquireWrite:()=>boolean;releaseWrite:()=>void;busy:boolean;refresh?:number}){
 const [urls,setUrls]=useState<ProjectImageUrls>({});
 const [message,setMessage]=useState('');
 const [loading,setLoading]=useState(true);
 const owned=useRef<ProjectImageUrls>({});
 const live=useRef(false);
 const retired=useRef(new Set<string>());
 // Revoke replaced URLs only after React commits the new image sources.
 useLayoutEffect(()=>{
  const active=new Set(Object.values(urls));
  for(const url of retired.current){if(!active.has(url)){URL.revokeObjectURL(url);retired.current.delete(url);}}
 },[urls]);
 useEffect(()=>{
  live.current=true;let cancelled=false;setLoading(true);
  void (async()=>{const next:ProjectImageUrls={};try{
   for(const slot of ['A','B','C','art'] as const){const asset=await storage.getAsset(scope.workspaceId,scope.projectId,'project-image:'+slot);if(asset)next[slot]=URL.createObjectURL(asset.blob);}
   const release=await storage.getAsset(scope.workspaceId,scope.projectId,'release-thumbnail');if(release)next.release=URL.createObjectURL(release.blob);
   if(cancelled){Object.values(next).forEach(URL.revokeObjectURL);return;}
   const previous=owned.current;Object.values(previous).forEach(url=>retired.current.add(url));owned.current=next;setUrls(next);onUrls(next);
  }catch{Object.values(next).forEach(URL.revokeObjectURL);if(!cancelled)setMessage('Не удалось восстановить изображения');}finally{if(!cancelled)setLoading(false);}})();
  return()=>{cancelled=true;};
 },[storage,scope.workspaceId,scope.projectId,refresh]);
 useEffect(()=>{
  live.current=true;
  return()=>{live.current=false;Object.values(owned.current).forEach(URL.revokeObjectURL);retired.current.forEach(URL.revokeObjectURL);retired.current.clear();owned.current={};};
 },[storage,scope.workspaceId,scope.projectId]);
 async function attach(slot:ImageSlot,file:File){
  if(!acquireWrite())return;setMessage('');
  try{
   // Decode before writing: reject mislabeled or corrupt image inputs.
   if(file.size>32*1024*1024)throw new Error('Image too large');
   const bitmap=await createImageBitmap(file);bitmap.close();
   await storage.replaceProjectImage(scope.workspaceId,scope.projectId,slot,file);
   if(!live.current)return;
   const previous=owned.current[slot],next={...owned.current,[slot]:URL.createObjectURL(file)};
   if(previous)retired.current.add(previous);owned.current=next;setUrls(next);onUrls(next);
   setMessage('Изображение сохранено: '+slot);
  }catch{if(live.current)setMessage('Изображение отклонено');}finally{releaseWrite();}
 }
 return <section aria-label="Persistent project images"><h3>Сохранённые изображения проекта</h3>
 <p>PNG, JPEG или WebP. Загрузите фон или готовое изображение. Файлы сохраняются локально в этом проекте.</p>
 {(['A','B','C','art'] as const).map(slot=><div key={slot}><label>Изображение проекта {slot}<input aria-label={'Project image '+slot} type="file" accept="image/png,image/jpeg,image/webp" disabled={busy||loading} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void attach(slot,file);}}/></label>{urls[slot]&&<img alt={'Сохранённое изображение '+slot} src={urls[slot]} width={160}/>}</div>)}
 {urls.release&&<img alt="Сохранённая обложка проекта" src={urls.release} width={160}/>}
 <p role="status">{message}</p></section>;
}
