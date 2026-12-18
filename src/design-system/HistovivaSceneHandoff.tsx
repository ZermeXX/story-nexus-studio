import {useEffect,useMemo,useRef,useState} from 'react';
import type {HistovivaMasterBinding} from '../utils/histovivaMasterBinding';
import type {LongSpeechDraft} from '../utils/histovivaLongSpeechDraft';
import {draftWords} from '../utils/histovivaAnchorDraft';
import {openCuts,type CutMap} from '../utils/histovivaSavedCuts';
import {checkedSceneDraft,sceneCuts,sceneRequest,type SceneChoice} from '../utils/histovivaSceneHandoff';

type Props={
 binding:HistovivaMasterBinding; ids:string[]; wav:File; draft:LongSpeechDraft;
 disabled:boolean; fresh:()=>Promise<void>; listen:(sample:number)=>void;
 onApplied:(marks:CutMap)=>void;
};
const field='w-full min-w-0 rounded border border-studio-border bg-studio-bg p-2';
function clock(frame:number){
 const ms=Math.round(frame*1000/30);
 return String(Math.floor(ms/60000)).padStart(2,'0')+':'+((ms%60000)/1000).toFixed(3).padStart(6,'0');
}
export function HistovivaSceneHandoff({binding:b,ids,wav,draft,disabled,fresh,listen,onApplied}:Props){
 const words=useMemo(()=>draftWords(b.spoken_text),[b.spoken_text]);
 const session=useRef<Awaited<ReturnType<typeof openCuts>>|null>(null);
 const live=useRef(true),lock=useRef(false);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [choices,setChoices]=useState<SceneChoice[]>([]),[saved,setSaved]=useState<CutMap>({});
 const [applied,setApplied]=useState(false),[page,setPage]=useState(0);
 useEffect(()=>{live.current=true;return()=>{live.current=false}},[]);
 async function run(action:'open'|'apply'|'export'){
  if(disabled||lock.current)return;
  lock.current=true;setBusy(true);setMessage('');
  try{
   await fresh();
   if(!live.current)return;
   checkedSceneDraft(draft,b);
   if(action==='open'){
    const store=await openCuts(b,b.project_id,b.revision,b.source_text,ids,wav,'long');
    await fresh();
    if(!live.current)return;
    store.assertFresh();
    const order=new Map(words.map((w,i)=>[w.id,String(i+1)]));
    session.current=store;setSaved(store.marks);
    setChoices(ids.map((id,i)=>{
     const m=store.marks[id];
     return {word:order.get(m?.wordId)??(i===0?'1':''),frame:m?.locked?String(Number(m.sample)/1600):''};
    }));
    setMessage(Object.keys(store.marks).length?'Сохранённые границы восстановлены.':'Укажите начальное слово каждого кадра.');
    return;
   }
   const store=session.current;
   if(!store)throw Error('Сначала откройте метки.');
   store.assertFresh();
   const next=sceneCuts(draft,ids,saved,choices);
   if(action==='apply'){
    store.save(next);setSaved(next);setApplied(true);onApplied(next);
    setMessage('Границы сохранены в этом браузере. Защищено меток: '+ids.filter(id=>next[id].locked).length+'.');
   }else{
    if(!applied||JSON.stringify(next)!==JSON.stringify(saved))throw Error('Сначала примените изменения.');
    const request=sceneRequest(b,ids,next);
    const url=URL.createObjectURL(new Blob([JSON.stringify(request,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='histoviva-scene-boundaries.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    setMessage('Скачаны границы '+ids.length+' кадров. Рендер не запускался.');
   }
  }catch(e){if(live.current)setMessage(String(e))}
  finally{lock.current=false;if(live.current)setBusy(false)}
 }
 function change(i:number,patch:Partial<SceneChoice>){
  setChoices(rows=>rows.map((row,j)=>j===i?{...row,...patch}:row));
  setApplied(false);setMessage('');
 }
 const seconds=draft.sample_count/48000;
 if(ids.length<2||ids.length>1000)return <p>Добавьте от 2 до 1000 кадров в сцены проекта для переноса меток.</p>;
 return <fieldset data-scene-handoff disabled={disabled||busy} className="grid gap-2 min-w-0 rounded border border-studio-border p-2">
  <legend>Границы монтажа · {ids.length}</legend>
  {(seconds<960||seconds>1200)&&<small>Доступен только план границ. Длинный 4K-рендер рассчитан на 16–20 минут.</small>}
  {!choices.length?<button type="button" onClick={()=>void run('open')}>Открыть метки монтажа</button>:<>
   <small>Выберите номер слова. Время в минутах и секундах, точность — один кадр при 30 кадрах/с. Ручное значение защищено от перерасчёта.</small>
   <div className="grid gap-3 min-w-0 md:grid-cols-2 xl:grid-cols-3">
   {ids.slice(page*12,page*12+12).map((id,j)=>{
    const i=page*12+j,row=choices[i],word=draft.candidates[Number(row.word)-1],old=saved[id];
    const frame=row.frame!==''?Number(row.frame):old?.locked?Number(old.sample)/1600:i===0?0:word?Math.round(word.start_sample/1600):null;
    return <div key={id} className="flex flex-col gap-1 min-w-0 border-t border-studio-border py-2">
     <strong className="break-all">{id}{old?.locked?' · защищено':''}</strong>
     <label>Слово начала<input className={field} aria-label={'Scene word '+(i+1)} type="number" min="1" max={words.length} disabled={!!old?.locked&&!!old.wordId} value={row.word} onChange={e=>change(i,{word:e.target.value})}/></label>
     <span className="break-words">{word?word.text:row.word?'Нет интервала':'Выберите слово'}{frame!==null?' · '+clock(frame):''}</span>
     {i>0&&<label>Ручной видеокадр<input className={field} aria-label={'Scene frame '+(i+1)} type="number" min="1" max={draft.sample_count/1600-1} placeholder={old?.locked?String(Number(old.sample)/1600):word?String(Math.round(word.start_sample/1600)):'Авто'} value={row.frame} onChange={e=>change(i,{frame:e.target.value})}/></label>}
     {old?.sample&&<small>Сохранено: {clock(Number(old.sample)/1600)}</small>}
     <button type="button" className="mt-auto" disabled={!word||frame===null||frame<0||frame*1600>=draft.sample_count} onClick={()=>listen(frame!*1600)}>Прослушать переход</button>
    </div>;
   })}
   </div>
   {ids.length>12&&<div className="flex gap-2"><button type="button" disabled={!page} onClick={()=>setPage(page-1)}>Назад по кадрам</button><button type="button" disabled={(page+1)*12>=ids.length} onClick={()=>setPage(page+1)}>Следующие кадры</button></div>}
   <button type="button" onClick={()=>void run('apply')}>Применить границы к монтажу</button>
   <button type="button" disabled={!applied} onClick={()=>void run('export')}>Скачать границы JSON</button>
  </>}
  <small role="status">{busy?'Проверка меток…':message}</small>
 </fieldset>;
}
