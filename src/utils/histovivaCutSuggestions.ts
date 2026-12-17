import {draftWords} from './histovivaAnchorDraft';
import type {HistovivaMasterBinding} from './histovivaMasterBinding';
import {pcmValue} from './histovivaPcmPreview';

function cuts(starts:number[],count:number){
 const result=starts.map((s,i)=>i?Math.round(s/1600)*1600:0);
 if(result.some((s,i)=>s>=count||(i>0&&s<=result[i-1])))throw Error('Метки совпадают или выходят за последний кадр.');
 return result;
}

// 10 ms windows. Leading and trailing silence never create a scene.
function pauseOnsets(pcm:DataView,channels:number,bits:number){
 const stride=channels*bits/8,count=pcm.byteLength/stride;
 if(![1,2].includes(channels)||![8,16,24,32].includes(bits)||!count||count%1600||count>60*48000)throw Error('Нужен PCM 48 кГц до 60 секунд с целым числом кадров.');
 const levels:number[]=[];

 for(let pos=0;pos<count;pos+=480){
  const length=Math.min(count-pos,480);
  let energy=0;
  for(let i=0;i<length*channels;i++){
   const x=pcmValue(pcm,pos*stride+i*bits/8,bits);
   energy+=x*x;
  }
  levels.push(Math.sqrt(energy/(length*channels)));
 }
 // Estimate recording level without scaling the WAV or letting one click set the threshold.
 const sorted=[...levels].sort((a,b)=>a-b);
 const floor=sorted[Math.floor(levels.length*0.1)];
 const speech=sorted[Math.floor(levels.length*0.95)];
 if(speech<0.001||speech<floor*5)throw Error('Нет уверенного разделения речи и тишины.');
 const threshold=Math.min(0.01,Math.max(0.0002,speech*0.05,floor*3));
 const starts:number[]=[];
 let voiced=0,silence=0;
 for(let i=0;i<levels.length;i++){
  const pos=i*480;
  if(levels[i]<threshold){silence++;continue}
  if(silence>=25&&voiced>=10){starts.push(pos);voiced=0}
  silence=0;voiced++;
 }
 if(voiced<10)throw Error('Недостаточно речи после паузы.');
 return starts;
}

export function pauseCuts(pcm:DataView,channels:number,bits:number,scenes:number){
 const starts=pauseOnsets(pcm,channels,bits);
 const count=pcm.byteLength/(channels*bits/8);
 if(starts.length!==scenes-1)throw Error('Найдено пауз: '+starts.length+'. Нужно '+(scenes-1)+'. Уточните метки вручную.');
 return cuts([0,...starts],count);
}

export function wordCuts(raw:unknown,b:HistovivaMasterBinding,selected:string[]){
 const data=raw as Record<string,unknown>,words=draftWords(b.spoken_text),master=b.master_audio;
 if(data?.version!==1||data.wav_sha256!==master.sha256||data.spoken_sha256!==b.spoken_sha256||
    master.sample_rate!==48000||master.sample_count%1600||!Array.isArray(data.words)||data.words.length!==words.length)
  throw Error('Проверьте хеши WAV и текста, частоту и количество слов.');
 const starts=new Map<string,number>();
 let end=0;
 for(const [i,row] of data.words.entries()){
  if(row?.text!==words[i].text||!Number.isSafeInteger(row.start_sample)||!Number.isSafeInteger(row.end_sample)||
    row.start_sample<end||row.end_sample<=row.start_sample||row.end_sample>master.sample_count)
   throw Error('Ошибка в слове или интервале №'+(i+1));
  starts.set(words[i].id,row.start_sample);end=row.end_sample;
 }
 let last=-1;
 return cuts(selected.map(id=>{
  const start=starts.get(id);
  if(start===undefined||start<=last)throw Error('Выберите слова начала сцен по порядку.');
  last=start;return start;
 }),master.sample_count);
}

type Token={text:string;t_dtw:number;p:number};
export function speechCuts(segments:{tokens:Token[]}[],b:HistovivaMasterBinding,selected:string[],pcm:DataView,refinePauses=true){
 const a=b.master_audio,expected=draftWords(b.spoken_text);
 if(a.sample_rate!==48000||a.sample_count%1600||a.sample_count>2880000||pcm.byteLength!==a.data_bytes)throw Error('Проверьте WAV.');
 const observed:{text:string;sample:number;score:number}[]=[];
 for(const segment of segments){
  let text='';
  const spans:{start:number;end:number;token:Token}[]=[];
  for(const token of segment.tokens){
   if(/^\[_(BEG_|TT_[0-9]+)\]$/.test(token.text))continue;
   spans.push({start:text.length,end:text.length+token.text.length,token});text+=token.text;
  }
  for(const word of draftWords(text)){
   const parts=spans.filter(s=>s.start<word.end&&s.end>word.start);
   const t=parts[0].token.t_dtw;
   if(!Number.isSafeInteger(t)||t<0||t*480>=a.sample_count)throw Error('Нет точного времени слова.');
   observed.push({text:word.text,sample:t*480,score:Math.min(...parts.map(s=>s.token.p))});
  }
 }
 const normalize=(s:string)=>s.normalize('NFC').toLowerCase().replace(/’/g,"'").replace(/ё/g,'е');
 const mismatch=expected.findIndex((w,i)=>!observed[i]||normalize(w.text)!==normalize(observed[i].text));
 if(observed.length!==expected.length||mismatch>=0){
  const i=mismatch<0?expected.length:mismatch;
  const wanted=expected[i]?.text.slice(0,64)??'конец текста';
  const heard=observed[i]?.text.slice(0,64)??'конец записи';
  throw Error('Речь расходится с текстом. Слово №'+(i+1)+' в сценарии «'+wanted+'», распознано «'+heard+'». Метки сохранены. Можно отдельно найти смены сцен по паузам.');
 }
 let previous=-1;
 const starts=selected.map((id,i)=>{
  const index=expected.findIndex(w=>w.id===id);
  if(index<=previous)throw Error('Выберите слова начала сцен по порядку.');
  previous=index;
  const row=observed[index];
  if(i&&!(row.score>=0.5&&row.score<=1))throw Error('Низкая уверенность в начале сцены '+(i+1)+'. Проверьте вручную.');
  return row.sample;
 });
 if(starts.some((v,i)=>i&&v<=starts[i-1]))throw Error('Неоднозначные времена слов.');
 if(!refinePauses)return cuts(starts,a.sample_count);
 // Prefer a nearby measured onset only if all scene boundaries agree.
 try{
  const onsets=pauseOnsets(pcm,a.channels,a.bits_per_sample);
  const refined=[0];
  for(const start of starts.slice(1)){
   const nearby=onsets.filter(s=>Math.abs(s-start)<=19200);
   if(nearby.length!==1||nearby[0]<=refined[refined.length-1])break;
   refined.push(nearby[0]);
  }
  if(refined.length===starts.length)return cuts(refined,a.sample_count);
 }catch{/* No reliable pause sequence. Keep the word timings. */}
 return cuts(starts,a.sample_count);
}

// A draft can omit internal word intervals. It cannot certify subtitles or speech.
export function sceneCuts(raw:unknown,b:HistovivaMasterBinding,selected:string[],pcm:DataView){
 const data=raw as Record<string,unknown>,a=b.master_audio,words=draftWords(b.spoken_text);
 if(data?.version!=='scene-draft-1'||data.wav_sha256!==a.sha256||data.spoken_sha256!==b.spoken_sha256||
    !Array.isArray(data.candidates)||data.candidates.length!==words.length||selected.length<2||selected.length>8||
    a.sample_rate!==48000||a.sample_count%1600||a.sample_count>2880000||pcm.byteLength!==a.data_bytes)
  throw Error('Проверьте WAV, текст и выбранные сцены.');
 const starts=new Map<string,number>();
 let end=0,missing=0;
 for(const [i,row] of data.candidates.entries()){
  if(row===null){missing++;continue}
  if(row?.text!==words[i].text||!Number.isSafeInteger(row.start_sample)||!Number.isSafeInteger(row.end_sample)||
     row.start_sample<end||row.end_sample<=row.start_sample||row.end_sample>a.sample_count)
   throw Error('Неверный интервал слова №'+(i+1));
  starts.set(words[i].id,row.start_sample);
  end=row.end_sample;
 }
 const times=selected.map((id,i)=>{
  const start=starts.get(id);
  if(start===undefined)throw Error('Сцена '+(i+1)+': нет точного начала слова. Проверьте метку вручную.');
  return start;
 });
 if(times.some((t,i)=>i&&t<=times[i-1]))throw Error('Проверьте порядок сцен.');
 let onsets:number[]=[];
 try{onsets=pauseOnsets(pcm,a.channels,a.bits_per_sample)}catch{/* No independent pause evidence. */}
 const samples=cuts(times,a.sample_count);
 const agreed=samples.map((s,i)=>i>0&&onsets.filter(p=>Math.abs(s-p)<=4800).length===1&&
  onsets.some(p=>Math.abs(s-p)<=4800&&samples.slice(1).filter(t=>Math.abs(t-p)<=4800).length===1));
 return {samples,agreed,missing};
}
