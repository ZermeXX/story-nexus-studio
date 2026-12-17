import {useEffect,useRef,useState} from 'react';
import {inspectHistovivaWav} from '../utils/histovivaVoiceInput';

type Props={
 suggestions:(listen:(sample:number)=>Promise<void>)=>import("react").ReactNode;
 wav:File; hash:string; shots:string[]; images:Record<string,File>;
 samples:string[]; mark:(id:string,sample:number)=>void;
};

export function HistovivaSyncMonitor({wav,hash,shots,images,samples,mark,suggestions}:Props){
 const audio=useRef<HTMLAudioElement>(null);
 const [source,setSource]=useState<{url:string;count:number;file:File;hash:string}>();
 const [error,setError]=useState('');
 const [urls,setUrls]=useState<Record<string,string>>({});
 const [frame,setFrame]=useState(0);
 useEffect(()=>{
  let cancelled=false,url='';
  setError('');setSource(undefined);setFrame(0);
  void inspectHistovivaWav(wav).then(info=>{
   if(cancelled)return;
   if(info.sha256!==hash)throw Error('Выберите WAV, привязанный к проекту.');
   if(info.sample_rate!==48000||info.sample_count%1600)throw Error('Нужен WAV 48 кГц с целым числом кадров при 30 кадрах/с.');
   url=URL.createObjectURL(wav);
   setSource({url,count:info.sample_count,file:wav,hash});
  }).catch(e=>{if(!cancelled)setError(String(e))});
  return ()=>{cancelled=true;if(url)URL.revokeObjectURL(url)};
 },[wav,hash]);
 useEffect(()=>{
  const next=Object.fromEntries(Object.entries(images).map(([id,file])=>[id,URL.createObjectURL(file)]));
  setUrls(next);
  return ()=>Object.values(next).forEach(url=>URL.revokeObjectURL(url));
 },[images]);
 useEffect(()=>{
  const el=audio.current;
  if(!el)return;
  let raf=0;
  const tick=()=>{
   cancelAnimationFrame(raf);
   setFrame(Math.min((source?.count??1600)/1600-1,Math.floor(el.currentTime*30)));
   if(!el.paused&&!el.ended)raf=requestAnimationFrame(tick);
  };
  const events=['play','pause','seeked','ended','timeupdate'];
  events.forEach(name=>el.addEventListener(name,tick));
  return ()=>{cancelAnimationFrame(raf);events.forEach(name=>el.removeEventListener(name,tick))};
 },[source]);
 if(!source||source.file!==wav||source.hash!==hash)return <p>{error||'Проверка WAV…'}</p>;
 const starts=samples.map(s=>s?.trim()?Number(s):NaN);
 const valid=starts.every((s,i)=>Number.isSafeInteger(s)&&s%1600===0&&s<source.count&&(i?s>starts[i-1]:s===0));
 const current=valid?shots[starts.filter(s=>s<=frame*1600).length-1]:undefined;
 return <section className="grid gap-2 min-w-0">
  <strong>Синхронизация по голосу · 30 кадров/с</strong>
  <audio className="w-full min-w-0" ref={audio} src={source.url} controls/>
  {current&&urls[current]?<img className="w-full aspect-video object-contain" src={urls[current]} alt={current}/>:<p>Укажите начало каждой сцены по порядку. Первая начинается с нуля.</p>}
  <p>Кадр {frame} · {(frame/30).toFixed(3)} с · {current}</p>
  <div className="flex flex-wrap gap-2">{[-1,1].map(d=><button type="button" key={d} onClick={()=>{
   const el=audio.current;if(!el)return;
   el.pause();el.currentTime=(Math.max(0,Math.min(source.count/1600-1,frame+d))+.01)/30;
  }}>{d<0?'−1 кадр':'+1 кадр'}</button>)}</div>
  <p>Остановите звук на нужном слове и выберите сцену. Внизу укажите слово для каждой метки.</p>
  <div className="flex flex-wrap gap-2">{shots.map((id,i)=><button type="button" key={id} onClick={()=>{
   const el=audio.current;if(!el)return;
   el.pause();mark(id,i?Math.min(source.count-1600,Math.round(el.currentTime*30)*1600):0);
  }}>{i?'Начало сцены '+(i+1):'Сцена 1 с нуля'}</button>)}</div>
  {!valid&&<p>Для просмотра нужны возрастающие метки в пределах WAV.</p>}
  {suggestions(async sample=>{
   const el=audio.current;
   if(!el)throw Error('WAV недоступен.');
   el.pause();
   el.currentTime=Math.max(0,sample/48000-0.4);
   await el.play();
  })}
 </section>;
}
