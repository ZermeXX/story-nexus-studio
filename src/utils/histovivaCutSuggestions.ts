import {draftWords} from './histovivaAnchorDraft';
import type {HistovivaMasterBinding} from './histovivaMasterBinding';
import {pcmValue} from './histovivaPcmPreview';

function cuts(starts:number[],count:number){
 const result=starts.map((s,i)=>i?Math.round(s/1600)*1600:0);
 if(result.some((s,i)=>s>=count||(i>0&&s<=result[i-1])))throw Error('Метки совпадают или выходят за последний кадр.');
 return result;
}

// 10 ms windows. Leading and trailing silence never create a scene.
export function pauseCuts(pcm:DataView,channels:number,bits:number,scenes:number){
 const stride=channels*bits/8,count=pcm.byteLength/stride;
 if(![1,2].includes(channels)||![8,16,24,32].includes(bits)||!count||count%1600||count>60*48000)throw Error('Нужен PCM 48 кГц до 60 секунд с целым числом кадров.');
 const starts:number[]=[];
 let voiced=0,silence=0;
 for(let pos=0;pos<count;pos+=480){
  const length=Math.min(count-pos,480);
  let energy=0;
  for(let i=0;i<length*channels;i++){
   const x=pcmValue(pcm,pos*stride+i*bits/8,bits);
   energy+=x*x;
  }
  if(energy<length*channels*0.0001){silence++;continue}
  if(silence>=25&&voiced>=10){starts.push(pos);voiced=0}
  silence=0;voiced++;
 }
 if(voiced<10||starts.length!==scenes-1)throw Error('Найдено пауз: '+starts.length+'. Нужно '+(scenes-1)+'. Уточните метки вручную.');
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
