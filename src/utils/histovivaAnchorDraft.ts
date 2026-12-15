// Ephemeral manual draft. No storage, timing inference or verification authority.
export type DraftWord={id:string;text:string;start:number;end:number;occurrence:number};
export type DraftEdge='start'|'end';
export type DraftMark={wordId:string;edge:DraftEdge;sample:number;confidence:null};
export type DraftHistory={past:DraftMark[][];present:DraftMark[];future:DraftMark[][]};
export const emptyDraft=():DraftHistory=>({past:[],present:[],future:[]});
export function draftWords(text:string):DraftWord[]{
 const seen=new Map<string,number>();
 return Array.from(text.matchAll(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:[’'-][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*/gu),m=>{
  const start=m.index!,end=start+m[0].length,key=m[0].toLowerCase(),occurrence=(seen.get(key)??0)+1;seen.set(key,occurrence);
  return {id:'word:'+start+':'+end,text:m[0],start,end,occurrence};
 });
}
export function setDraftMark(history:DraftHistory,words:DraftWord[],wordId:string,edge:DraftEdge,sample:number,count:number):DraftHistory{
 const index=words.findIndex(w=>w.id===wordId);
 if(index<0||!['start','end'].includes(edge)||!Number.isSafeInteger(count)||count<1||!Number.isSafeInteger(sample)||sample<0||sample>count||(edge==='start'&&sample===count))throw Error('Invalid draft coordinate');
 const order=(m:DraftMark)=>words.findIndex(w=>w.id===m.wordId)*2+(m.edge==='end'?1:0);
 const mark:DraftMark={wordId,edge,sample,confidence:null},position=order(mark);
 const others=history.present.filter(m=>m.wordId!==wordId||m.edge!==edge);
 for(const m of others){const p=order(m);if(p<0|| (p<position&&m.sample>sample)||(p>position&&m.sample<sample)||(m.wordId===wordId&&m.sample===sample))throw Error('Inconsistent draft boundaries')}
 if(history.present.some(m=>m.wordId===wordId&&m.edge===edge&&m.sample===sample))return history;
 const present=[...others,mark].sort((a,b)=>order(a)-order(b));
 return {past:[...history.past,history.present].slice(-100),present,future:[]};
}
export function undoDraft(h:DraftHistory):DraftHistory{return h.past.length?{past:h.past.slice(0,-1),present:h.past[h.past.length-1],future:[h.present,...h.future]}:h}
export function redoDraft(h:DraftHistory):DraftHistory{return h.future.length?{past:[...h.past,h.present],present:h.future[0],future:h.future.slice(1)}:h}
