import {sceneCuts,type SceneChoice} from './histovivaSceneHandoff';
import type {LongSpeechDraft} from './histovivaLongSpeechDraft';
import type {CutMap} from './histovivaSavedCuts';

// Fill gaps only. Existing word selections and manual frame numbers are anchors.
export function suggestSceneWords(d:LongSpeechDraft,ids:string[],saved:CutMap,rows:SceneChoice[]){
 const out=rows.map(r=>({...r}));
 if(!out.length||out.length!==ids.length)throw Error('Откройте метки.');
 const points:{word:number;frame:number;gap:number}[]=[];
 let end=0;
 d.candidates.forEach((r,i)=>{
  if(!r)return;
  const frame=Math.round(r.start_sample/1600);
  if(frame<d.sample_count/1600&&frame!==points.at(-1)?.frame)
   points.push({word:i+1,frame,gap:Math.min(48000,Math.max(0,r.start_sample-end))});
  end=r.end_sample;
 });
 if(!out[0].word||(!d.candidates[Number(out[0].word)-1]&&out[0].word==='1'&&!saved[ids[0]]?.locked)){
  if(!points.length)throw Error('Нет размеченных слов.');
  out[0].word=String(points[0].word);
 }
 function anchor(i:number){
  if(i===out.length)return {word:d.candidates.length+1,frame:d.sample_count/1600};
  const row=out[i],word=Number(row.word),w=d.candidates[word-1];
  if(!w)throw Error('Проверьте слово для кадра '+(i+1));
  return {word,frame:i===0?0:row.frame!==''?Number(row.frame):Math.round(w.start_sample/1600)};
 }
 for(let left=0;left<out.length;){
  let right=left+1;
  while(right<out.length&&!out[right].word){
   if(out[right].frame!==''||saved[ids[right]]?.locked)throw Error('Укажите слово ручной метки.');
   right++;
  }
  const a=anchor(left),b=anchor(right),n=right-left-1;
  if(n){
   const pool=points.filter(p=>p.word>a.word&&p.word<b.word&&p.frame>a.frame&&p.frame<b.frame);
   if(pool.length<n)throw Error('Между метками недостаточно разных слов с временем.');
   const step=(b.frame-a.frame)/(n+1);
   let first=0;
   for(let j=1;j<=n;j++){
    let best=first,score=Infinity;
    for(let k=first;k<=pool.length-(n-j+1);k++){
     const p=pool[k],dist=p.frame-(a.frame+step*j);
     const cost=Math.abs(dist)-Math.min(step*.28,36)*p.gap/48000;
     if(cost<score){best=k;score=cost}
     if(dist>score+36)break;
    }
    out[left+j].word=String(pool[best].word);first=best+1;
   }
  }
  left=right;
 }
 sceneCuts(d,ids,saved,out);
 return out;
}
