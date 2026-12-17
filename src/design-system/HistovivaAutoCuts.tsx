import {draftWords} from '../utils/histovivaAnchorDraft';
import {useEffect,useRef,useState} from 'react';
import type {HistovivaMasterBinding} from '../utils/histovivaMasterBinding';
import {hybridSceneDraft} from '../utils/histovivaHybridCuts';
import {pauseCuts,wordCuts,speechCuts} from '../utils/histovivaCutSuggestions';

export function HistovivaAutoCuts({binding,wav,selected,apply,listen}:{
 listen:(sample:number)=>Promise<void>;binding:HistovivaMasterBinding;wav:File;selected:string[];apply:(starts:number[])=>void;
}){
 const [proposal,setProposal]=useState<number[]>([]);
 const [agreement,setAgreement]=useState<string[]>([]);
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const [source,setSource]=useState('');
 const seq=useRef(0);
 const words=proposal.length?draftWords(binding.spoken_text):[];
 useEffect(()=>()=>{seq.current++},[]);
 const [language,setLanguage]=useState<'en'|'ru'>('en');
 async function alignQwen(){
  const id=++seq.current;
  setProposal([]);setAgreement([]);setError('');setBusy(true);
  try{
   if(selected.some(s=>!s))throw Error('Выберите первое слово каждой сцены.');
   const a=binding.master_audio;
   if(location.origin!=='http://127.0.0.1:3000'||a.sample_count>2880000)throw Error('Только локальный режим до 60 секунд.');
   const text=new TextEncoder().encode(binding.spoken_text);
   if(text.length>32768||draftWords(binding.spoken_text).length>512)throw Error('Слишком длинный текст для Qwen3.');
   const size=new ArrayBuffer(4);
   new DataView(size).setUint32(0,text.length);
   const pcm=new DataView(await wav.slice(a.data_offset,a.data_offset+a.data_bytes).arrayBuffer());
   const result=await hybridSceneDraft(binding,selected,pcm,async()=>{
   const response=await fetch('/local/histoviva/qwen',{method:'POST',mode:'same-origin',redirect:'error',credentials:'omit',
    headers:{'Content-Type':'application/octet-stream','x-speech-language':language,'x-qwen-mode':'scenes',
     'x-wav-sha256':a.sha256,'x-spoken-sha256':binding.spoken_sha256},body:new Blob([size,text,wav])});
   if(response.status===409)throw Error('Qwen3 уже обрабатывает запись.');
   if(!response.ok||!response.headers.get('content-type')?.includes('application/json'))
    throw Error('Qwen3 не вернул метки. Проверьте локальную установку, WAV и текст.');
   return response.json();
   },async()=>{
    if(id!==seq.current)throw Error('Проект изменился.');
    const response=await fetch('/local/histoviva/speech',{method:'POST',mode:'same-origin',redirect:'error',credentials:'omit',
     headers:{'Content-Type':'audio/wav','x-speech-language':language,'x-wav-sha256':a.sha256},body:wav});
    if(!response.ok||!response.headers.get('content-type')?.includes('application/json'))throw Error('Whisper недоступен.');
    return response.json();
   });
   if(id===seq.current){
    const note=result.whisperStatus==='failed'?' · Whisper не подтвердил: '+result.whisperFailure:'';
    setSource((result.missing===null?'Резервный черновик Whisper':'Сцены Qwen3 · слов без длительности: '+result.missing)+
     ' · '+language.toUpperCase()+note+'. Проверьте переходы на слух.');
    setAgreement(result.evidence);setProposal(result.samples);
   }
  }catch(e){if(id===seq.current)setError(String(e))}
  finally{if(id===seq.current)setBusy(false)}
 }
 async function recognize(language:'ru'|'en'){
  const id=++seq.current;
  setProposal([]);setAgreement([]);setError('');setBusy(true);
  try{
   if(selected.some(s=>!s))throw Error('Сначала выберите начальное слово для каждой сцены.');
   const a=binding.master_audio;
   if(location.origin!=='http://127.0.0.1:3000'||a.sample_count>2880000)throw Error('Только локальный режим до 60 секунд.');
   const response=await fetch('/local/histoviva/speech',{method:'POST',mode:'same-origin',redirect:'error',credentials:'omit',
    headers:{'Content-Type':'audio/wav','x-speech-language':language,'x-wav-sha256':a.sha256},body:wav});
   if(!response.ok||!response.headers.get('content-type')?.includes('application/json'))throw Error('Распознавание недоступно. Проверьте локальную установку Whisper Tiny и WAV.');
   const data=await response.json();
   if(data.sha!==a.sha256)throw Error('Сменился WAV.');
   const pcm=new DataView(await wav.slice(a.data_offset,a.data_offset+a.data_bytes).arrayBuffer());
   const result=speechCuts(data.segments,binding,selected,pcm);
   if(id===seq.current){setSource('По распознанным словам');setProposal(result)}
  }catch(e){if(id===seq.current)setError(String(e))}
  finally{if(id===seq.current)setBusy(false)}
 }
 async function suggest(file?:File){
  const id=++seq.current;
  setProposal([]);setAgreement([]);setError('');setBusy(true);
  try{
   const a=binding.master_audio;
   if(file&&file.size>2000000)throw Error('JSON больше 2 МБ.');
   const result=file?wordCuts(JSON.parse(await file.text()),binding,selected):
    pauseCuts(new DataView(await wav.slice(a.data_offset,a.data_offset+a.data_bytes).arrayBuffer()),a.channels,a.bits_per_sample,selected.length);
   if(id===seq.current){setSource(file?'По таймкодам слов':'По паузам · совпадение слов не проверено');setProposal(result)}
  }catch(e){if(id===seq.current)setError(e instanceof SyntaxError?'Некорректный JSON.':String(e))}
  finally{if(id===seq.current)setBusy(false)}
 }
 return <div className="grid gap-2 min-w-0">
  <button type="button" disabled={busy} onClick={()=>void suggest()}>Найти смены сцен по паузам</button>
  <small>Паузы от 0,25 с. Порог подстраивается под громкость. Проверьте на слух и укажите слова начала сцен перед экспортом.</small>
  <details><summary>Автоматическая синхронизация</summary>
   <p>Qwen3 и паузы, при расхождении — локальный Whisper. До 60 секунд и 512 слов. Выберите первые слова сцен.</p>
   <div className="flex flex-wrap gap-2">
    <select aria-label="Язык Qwen3" disabled={busy} value={language} onChange={e=>{setLanguage(e.target.value==='ru'?'ru':'en');setProposal([]);setError('')}}>
     <option value="en">Английский</option><option value="ru">Русский</option>
    </select>
    <button type="button" disabled={busy} onClick={()=>void alignQwen()}>Рассчитать переходы</button>
   </div>
  </details>
  <details><summary>По речи · локальный эксперимент</summary>
   <p>Нужен установленный Whisper Tiny. Возможны ошибки, особенно в русской речи. Выберите слова начала сцен и язык записи. Проверьте предложенные границы на слух.</p>
   <div className="flex flex-wrap gap-2">{(['ru','en'] as const).map(l=><button key={l} type="button" disabled={busy} onClick={()=>void recognize(l)}>{l==='ru'?'Русская речь':'Английская речь'}</button>)}</div>
  </details>
  {busy&&<p>Анализ записи…</p>}
  <details><summary>По таймкодам слов</summary>
   <p>Сначала выберите слова в сценах ниже. Загрузите JSON с интервалами всех слов по порядку в семплах WAV 48 кГц.</p>
   <code className="block break-all">{JSON.stringify({version:1,wav_sha256:binding.master_audio.sha256,spoken_sha256:binding.spoken_sha256,words:[{text:'Пример',start_sample:0,end_sample:24000}]})}</code>
   <input className="w-full min-w-0" aria-label="Таймкоды слов" type="file" accept=".json" disabled={busy} onChange={e=>{
    const file=e.target.files?.[0];e.target.value='';if(file)void suggest(file);
   }}/>
  </details>
  {error&&<p role="alert">{error}</p>}
  {proposal.length>0&&<><strong>{source}</strong>
   <small>Прослушивание начнётся за 0,4 с до метки. До применения изображение следует прежним меткам.</small>
   {proposal.map((sample,i)=>{
    const anchor=words.find(w=>w.id===selected[i]);
    return <button type="button" key={i} className="text-left break-words" onClick={()=>void listen(sample).catch(()=>setError('Не удалось запустить WAV. Проверьте плеер.'))}>
     {agreement.length>0&&i>0&&(({pause:'Совпадает с паузой',whisper:'Совпадает с Whisper',both:'Пауза и Whisper',conflict:'Расхождение · проверить вручную',review:'Проверить вручную','whisper-only':'Только Whisper · проверить вручную'} as Record<string,string>)[agreement[i]]+' · ')}Слушать · сцена {i+1} · {(sample/48000).toFixed(3)} с {anchor?'· «'+anchor.text+'» №'+anchor.occurrence:''}
    </button>;
   })}
   <button type="button" onClick={()=>{apply(proposal);setProposal([])}}>Заменить метки этим черновиком</button></>}
 </div>;
}
