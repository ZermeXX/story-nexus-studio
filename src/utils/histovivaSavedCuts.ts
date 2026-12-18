import {checkHistovivaMasterBinding,type HistovivaMasterBinding} from './histovivaMasterBinding';
import {draftWords} from './histovivaAnchorDraft';

export type CutMap=Record<string,{wordId:string;sample:string;locked?:boolean}>;

export async function openCuts(b:HistovivaMasterBinding,projectId:string,revision:number,script:string,ids:string[],wav:Blob,profile:'diagnostic'|'long'='diagnostic'){
 if(await checkHistovivaMasterBinding(b,projectId,revision,script,b.spoken_text,b.normalization_map,wav)!=='current')
  throw Error('Сценарий или WAV не совпадает с привязкой проекта.');
 if(new Set(ids).size!==ids.length||ids.length<2||ids.length>(profile==='long'?1000:8))throw Error('Проверьте список сцен.');
 const scope=JSON.stringify([projectId,b.script_sha256,b.spoken_sha256,b.master_audio.sha256,ids]);
 const key='histoviva:montage:1:'+scope;
 const order=new Map(draftWords(b.spoken_text).map((w,i)=>[w.id,i]));
 function validated(input:CutMap){
  let last=-1,word=-1;
  return Object.fromEntries(ids.map((id,i)=>{
   const m=input?.[id];
   if(!m||typeof m.wordId!=='string'||typeof m.sample!=='string'||typeof m.locked!=='boolean')throw Error('Повреждённый черновик.');
   if(m.wordId){
    const index=order.get(m.wordId);
    if(index===undefined||index<=word)throw Error('Проверьте порядок слов.');
    word=index;
   }
   if(m.sample!==''){
    const n=Number(m.sample);
    if(!Number.isSafeInteger(n)||String(n)!==m.sample||n%1600||n<=last||n>=b.master_audio.sample_count||(i===0?n!==0:n===0))
     throw Error('Проверьте порядок и шаг меток.');
    last=n;
   }else if(m.locked)throw Error('Нет времени защищённой метки.');
   return [id,{wordId:m.wordId,sample:m.sample,locked:m.locked}];
  })) as CutMap;
 }
 let previous=localStorage.getItem(key);
 const saved=previous===null?null:JSON.parse(previous);
 if(previous!==null&&saved?.scope!==scope)throw Error('Неверная привязка меток.');
 const marks=previous===null?{}:validated(saved.marks);
 function assertFresh(){
  if(localStorage.getItem(key)!==previous)throw Error('Метки изменены в другой вкладке. Откройте проект повторно.');
 }
 return {marks,assertFresh,save(next:CutMap){
  const rows=validated(next);
  assertFresh();
  const value=JSON.stringify({scope,marks:rows});
  localStorage.setItem(key,value);
  previous=value;
 }};
}

export function mergeCuts(ids:string[],current:CutMap,starts:number[],count:number){
 let last=-1;
 return Object.fromEntries(ids.map((id,i)=>{
  const m=current[id];
  const sample=m?.locked?Number(m.sample):starts[i];
  if(!Number.isSafeInteger(sample)||sample%1600||sample<=last||sample>=count||(!i&&sample!==0))
   throw Error('Черновик конфликтует с ручной меткой. Предыдущие метки сохранены.');
  last=sample;
  return [id,{wordId:m?.wordId??'',sample:String(sample),locked:!!m?.locked}];
 }));
}
