import {useEffect,useMemo,useRef,useState} from 'react';
import {draftWords,emptyDraft,setDraftMark,undoDraft,redoDraft} from '../utils/histovivaAnchorDraft';
import type {DraftEdge} from '../utils/histovivaAnchorDraft';
export function HistovivaAnchorDraft({text,cursor,count,disabled:parentDisabled,guard}:{text:string;cursor:number;count:number;disabled:boolean;guard?:()=>Promise<boolean>}){
 const words=useMemo(()=>draftWords(text),[text]),[selected,setSelected]=useState(''),[history,setHistory]=useState(emptyDraft),[error,setError]=useState('');
 const id=selected||words[0]?.id||'',word=words.find(w=>w.id===id);
 const [manual,setManual]=useState('');
 const pageSize=100,pageCount=Math.max(1,Math.ceil(words.length/pageSize)),pageIndex=Math.max(0,Math.floor(words.findIndex(w=>w.id===id)/pageSize));
 const visibleWords=useMemo(()=>words.slice(pageIndex*pageSize,(pageIndex+1)*pageSize),[words,pageIndex]);
 const pending=useRef(false),mounted=useRef(true),[checking,setChecking]=useState(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 const disabled=parentDisabled||checking||!guard;
 const latestDisabled=useRef(parentDisabled);latestDisabled.current=parentDisabled;
 const run=async(change:()=>void)=>{if(disabled||pending.current||!guard)return;pending.current=true;setChecking(true);try{if(await guard()&&mounted.current&&!latestDisabled.current)change()}catch{if(mounted.current)setError('Проверка актуальности не выполнена.')}finally{pending.current=false;if(mounted.current)setChecking(false)}};
 const apply=(edge:DraftEdge,sample:number)=>void run(()=>{try{setHistory(setDraftMark(history,words,id,edge,sample,count));setError('')}catch{setError('Недопустимая граница: проверьте порядок слов и диапазон PCM.')}});
 const field='w-full min-w-0 rounded border border-studio-border bg-studio-bg p-2';
 return <section data-anchor-draft className="grid gap-2 min-w-0 rounded border border-studio-border p-2">
  <h4 className="font-semibold">Ручные якоря — временный черновик RU/EN</h4>
  <p>Только оперативная память. Слова не подтверждены. При изменении WAV, текста, карты или ревизии черновик удаляется.</p>
  {pageCount>1&&<label className="grid gap-1">Страница слов<select aria-label="Draft word page" className={field} disabled={disabled||!words.length} value={pageIndex} onChange={e=>{setSelected(words[Number(e.target.value)*pageSize]?.id||'');setError('');setManual('')}}>{Array.from({length:pageCount},(_,i)=><option key={i} value={i}>{i*pageSize+1}–{Math.min((i+1)*pageSize,words.length)}</option>)}</select></label>}
  <label className="grid gap-1">Слово и точное вхождение<select aria-label="Draft word" className={field} value={id} disabled={disabled||!words.length} onChange={e=>{setSelected(e.target.value);setError('');setManual('')}}>{visibleWords.map(w=><option key={w.id} value={w.id}>{w.text} · №{w.occurrence} · [{w.start}, {w.end})</option>)}</select></label>
  {word&&<p className="break-all" data-draft-word>{word.id} · UTF-16 [{word.start}, {word.end})</p>}
  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
   <button type="button" disabled={disabled||!word} onClick={()=>apply('start',cursor)}>Начало из курсора</button>
   <button type="button" disabled={disabled||!word} onClick={()=>apply('end',cursor)}>Конец из курсора</button>
  </div>
  <label className="grid gap-1">Ручная коррекция sample (конец может равняться длине WAV)<input aria-label="Draft correction" className={field} type="number" min={0} max={count} step={1} value={manual} onChange={e=>setManual(e.target.value)} disabled={disabled}/></label>
  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
   <button type="button" disabled={disabled||!word||manual.trim()===''} onClick={()=>apply('start',Number(manual))}>Исправить начало</button>
   <button type="button" disabled={disabled||!word||manual.trim()===''} onClick={()=>apply('end',Number(manual))}>Исправить конец</button>
  </div>
  {error&&<p role="alert">{error}</p>}
  <div className="flex flex-wrap gap-2"><button type="button" disabled={disabled||!history.past.length} onClick={()=>void run(()=>{setHistory(undoDraft(history));setError('')})}>Отменить якорь</button><button type="button" disabled={disabled||!history.future.length} onClick={()=>void run(()=>{setHistory(redoDraft(history));setError('')})}>Повторить якорь</button></div>
  <p data-draft-count aria-live="polite">Границ в черновике: {history.present.length}</p>
  <div className="max-h-48 overflow-auto min-w-0">{history.present.map(m=><p key={m.wordId+':'+m.edge} className="break-all" data-draft-mark>{words.find(w=>w.id===m.wordId)?.text} · {m.wordId} · {m.edge} · {m.sample}</p>)}</div>
 </section>
}
