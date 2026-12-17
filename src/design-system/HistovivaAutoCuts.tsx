import {useEffect,useRef,useState} from 'react';
import type {HistovivaMasterBinding} from '../utils/histovivaMasterBinding';
import {pauseCuts,wordCuts,speechCuts} from '../utils/histovivaCutSuggestions';

export function HistovivaAutoCuts({binding,wav,selected,apply}:{
 binding:HistovivaMasterBinding;wav:File;selected:string[];apply:(starts:number[])=>void;
}){
 const [proposal,setProposal]=useState<number[]>([]);
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const seq=useRef(0);
 useEffect(()=>()=>{seq.current++},[]);
 async function recognize(language:'ru'|'en'){
  const id=++seq.current;
  setProposal([]);setError('');setBusy(true);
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
   if(id===seq.current)setProposal(result);
  }catch(e){if(id===seq.current)setError(String(e))}
  finally{if(id===seq.current)setBusy(false)}
 }
 async function suggest(file?:File){
  const id=++seq.current;
  setProposal([]);setError('');setBusy(true);
  try{
   const a=binding.master_audio;
   if(file&&file.size>2000000)throw Error('JSON больше 2 МБ.');
   const result=file?wordCuts(JSON.parse(await file.text()),binding,selected):
    pauseCuts(new DataView(await wav.slice(a.data_offset,a.data_offset+a.data_bytes).arrayBuffer()),a.channels,a.bits_per_sample,selected.length);
   if(id===seq.current)setProposal(result);
  }catch(e){if(id===seq.current)setError(e instanceof SyntaxError?'Некорректный JSON.':String(e))}
  finally{if(id===seq.current)setBusy(false)}
 }
 return <div className="grid gap-2 min-w-0">
  <button type="button" disabled={busy} onClick={()=>void suggest()}>Найти смены сцен по паузам</button>
  <small>Паузы от 0,25 с. Проверьте на слух и укажите слова начала сцен перед экспортом.</small>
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
  {proposal.length>0&&<><p>Предложенные начала сцен, с · {proposal.map(s=>(s/48000).toFixed(3)).join(' · ')}</p>
   <button type="button" onClick={()=>{apply(proposal);setProposal([])}}>Заменить метки этим черновиком</button></>}
 </div>;
}
