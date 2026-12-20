import {renderUhd} from '../utils/histovivaUhd';
import {suggestSceneWords} from '../utils/autoSceneWords';
import {useEffect,useMemo,useRef,useState} from 'react';
import type {HistovivaMasterBinding} from '../utils/histovivaMasterBinding';
import type {LongSpeechDraft} from '../utils/histovivaLongSpeechDraft';
import {draftWords} from '../utils/histovivaAnchorDraft';
import {openCuts,type CutMap} from '../utils/histovivaSavedCuts';
import {checkedSceneDraft,sceneCuts,montageWords,sceneRequest,type SceneChoice} from '../utils/histovivaSceneHandoff';

import type {ProjectRecord} from './projectRegistry';
import {preflightLongScenes} from '../utils/histovivaLongPreflight';

type Props={
 project:ProjectRecord;
 binding:HistovivaMasterBinding; ids:string[]; wav:File; draft:LongSpeechDraft;
 disabled:boolean; fresh:()=>Promise<void>; listen:(sample:number)=>void;
 onApplied:(marks:CutMap)=>void;
};
const field='w-full min-w-0 rounded border border-studio-border bg-studio-bg p-2';
function clock(frame:number){
 const ms=Math.round(frame*1000/30);
 return String(Math.floor(ms/60000)).padStart(2,'0')+':'+((ms%60000)/1000).toFixed(3).padStart(6,'0');
}
export function HistovivaSceneHandoff({project,binding:b,ids,wav,draft,disabled,fresh,listen,onApplied}:Props){
 const words=useMemo(()=>draftWords(b.spoken_text),[b.spoken_text]);
 const session=useRef<Awaited<ReturnType<typeof openCuts>>|null>(null);
 const live=useRef(true),lock=useRef(false);
 const [download,setDownload]=useState('');
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [choices,setChoices]=useState<SceneChoice[]>([]),[saved,setSaved]=useState<CutMap>({});
 const [applied,setApplied]=useState(false),[page,setPage]=useState(0);
 useEffect(()=>{live.current=true;return()=>{live.current=false}},[]);
 async function run(action:'open'|'apply'|'words'|'export'|'preflight'|'render'){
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
    let summary='';
    if(action==='preflight'||action==='render'){
     const report=await preflightLongScenes(project,b,wav,request);
     await fresh();
     if(!live.current)return;
     store.assertFresh();
     if(action==='render'){
      setMessage('Идёт экспорт 4K. Оставьте студию открытой до получения отчёта.');
      const result=await renderUhd(request,wav,async()=>{
       await fresh();store.assertFresh();
       if(!live.current)throw Error('Панель закрыта.');
      });
      if(live.current){setMessage(result.message);setDownload(result.download);}
      return;
     }
     summary='Проверка пройдена. Кадров монтажа: '+ids.length+', PNG: '+report.images+', видеокадров: '+report.frames+'. ';
    }else request.mode='scene-boundaries-only';
    const url=URL.createObjectURL(new Blob([JSON.stringify(action==='words'?{...request,mode:'scene-word-plan-v1',sample_rate:48000,fps:30,...montageWords(draft,ids,next)}:request,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download=action==='words'?'histoviva-scene-words.json':action==='preflight'?'histoviva-4k-boundaries.json':'histoviva-scene-boundaries.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    setMessage(summary+'Подготовлен '+(action==='preflight'?'файл границ для 4K':action==='words'?'пословный план сцен':'план границ без рендера')+'. Рендер не запускался.');
   }
  }catch(e){if(live.current)setMessage((action==='preflight'?'Проверка не пройдена. ':'')+(e instanceof Error?e.message:String(e)))}
  finally{lock.current=false;if(live.current)setBusy(false)}
 }
 function change(i:number,patch:Partial<SceneChoice>){
  setChoices(rows=>rows.map((row,j)=>j===i?{...row,...patch}:row));
  setApplied(false);setMessage('');
 }
 const [picker,setPicker]=useState(-1);
 const timeline=useMemo(()=>applied?montageWords(draft,ids,saved):null,[applied,draft,ids,saved]);
 const seconds=draft.sample_count/48000;
 if(ids.length<2||ids.length>1000)return <p>Добавьте от 2 до 1000 кадров в сцены проекта для переноса меток.</p>;
 return <fieldset data-scene-handoff disabled={disabled||busy} className="grid gap-2 min-w-0 rounded border border-studio-border p-2">
  <legend>Границы монтажа · {ids.length}</legend>
  {(seconds<960||seconds>1200)&&<small>Доступен только план границ. Длинный 4K-рендер рассчитан на 16–20 минут.</small>}
  {!choices.length?<button type="button" onClick={()=>void run('open')}>Открыть метки монтажа</button>:<>
   <button type="button" disabled={!choices.some(r=>!r.word)} onClick={()=>{
    try{
     session.current?.assertFresh();
     setChoices(suggestSceneWords(draft,ids,saved,choices));setApplied(false);
     setMessage('Свободные границы распределены по времени и паузам. Проверьте и примените изменения.');
    }catch(e){setMessage(String(e))}
   }}>Заполнить пустые границы по паузам</button>
   <small>Выберите номер слова. Время в минутах и секундах, точность — один кадр при 30 кадрах/с. Ручное значение защищено от перерасчёта.</small>
   <div className="grid gap-3 min-w-0 md:grid-cols-2 xl:grid-cols-3">
   {ids.slice(page*12,page*12+12).map((id,j)=>{
    const i=page*12+j,row=choices[i],word=draft.candidates[Number(row.word)-1],old=saved[id];
    const frame=row.frame!==''?Number(row.frame):old?.locked?Number(old.sample)/1600:i===0?0:word?Math.round(word.start_sample/1600):null;
    return <div key={id} className="flex flex-col gap-1 min-w-0 border-t border-studio-border py-2">
     <strong className="break-all">{id}{old?.locked?' · защищено':''}</strong>
     <label>Слово начала<input className={field} aria-label={'Scene word '+(i+1)} type="number" min="1" max={words.length} disabled={!!old?.locked&&!!old.wordId} value={row.word} onChange={e=>change(i,{word:e.target.value})}/></label>
     <span className="break-words">{word?word.text:row.word?'Нет интервала':'Выберите слово'}{frame!==null?' · '+clock(frame):''}</span>
     <button type="button" disabled={!!old?.locked&&!!old.wordId} aria-expanded={picker===i} onClick={()=>setPicker(picker===i?-1:i)}>Выбрать из текста</button>
     {picker===i&&<select className={field} size={6} aria-label={'Слова озвучки для кадра '+(i+1)} disabled={!!old?.locked&&!!old.wordId} value={row.word} onChange={e=>{change(i,{word:e.target.value});setPicker(-1)}}>
      <option disabled value="">Начало кадра</option>
      {draft.candidates.map((w,k)=><option key={k} disabled={!w} value={k+1}>{k+1} · {words[k].text} · {w?clock(Math.round(w.start_sample/1600)):'нет метки'}</option>)}
     </select>}
     {timeline&&<details><summary>Слов в кадре · {timeline.shots[i].words.length}</summary>
      <div className="grid max-h-48 overflow-auto">{timeline.shots[i].words.map(w=><button type="button" className="text-left break-words" key={w.word_id} onClick={()=>listen(w.start_sample)}>▶ {clock(w.start_sample/1600)} · {w.text}</button>)}</div>
     </details>}
     {i>0&&<label>Ручной видеокадр<input className={field} aria-label={'Scene frame '+(i+1)} type="number" min="1" max={draft.sample_count/1600-1} placeholder={old?.locked?String(Number(old.sample)/1600):word?String(Math.round(word.start_sample/1600)):'Авто'} value={row.frame} onChange={e=>change(i,{frame:e.target.value})}/></label>}
     {old?.sample&&<small>Сохранено: {clock(Number(old.sample)/1600)}</small>}
     <button type="button" className="mt-auto" disabled={!word||frame===null||frame<0||frame*1600>=draft.sample_count} onClick={()=>listen(frame!*1600)}>Прослушать переход</button>
    </div>;
   })}
   </div>
   {ids.length>12&&<div className="flex gap-2"><button type="button" disabled={!page} onClick={()=>setPage(page-1)}>Назад по кадрам</button><button type="button" disabled={(page+1)*12>=ids.length} onClick={()=>setPage(page+1)}>Следующие кадры</button></div>}
   <button type="button" onClick={()=>void run('apply')}>Применить границы к монтажу</button>
   <button type="button" disabled={!applied} onClick={()=>void run('export')}>Скачать план границ JSON</button>
   {timeline&&<>
    <small>Слова распределены по ближайшему видеокадру начала. Без временной метки осталось слов — {timeline.missing.length}.</small>
    <button type="button" onClick={()=>void run('words')}>Скачать пословный план сцен JSON</button>
   </>}
   {seconds>=960&&seconds<=1200&&<>
    <small>Для 4K проверяются текущий проект, WAV, метки и связанные PNG из Nexus Art. При изменении файлов повторите проверку.</small>
    <button className="min-h-12 rounded border border-cyan-500/60 bg-cyan-950/40 p-2 font-semibold" type="button" disabled={!applied} onClick={()=>void run('preflight')}>Проверить и скачать границы для 4K</button>
    {location.origin==='http://127.0.0.1:3000'&&<button type="button" className="min-h-12 rounded border border-cyan-500/60 bg-cyan-950/40 p-2 font-semibold" disabled={!applied} onClick={()=>void run('render')}>Экспортировать черновой MP4 4K · голос, PNG и медиаматериалы</button>}
   </>}
  </>}
  {download&&<a className="min-h-12 rounded border border-cyan-500/60 p-2" href={download} download>Скачать последний черновой MP4 4K</a>}
  <small className="break-words" role="status">{busy&&!message?'Проверка данных…':message}</small>
 </fieldset>;
}
