import {useState} from 'react';
import {simulateBlomp} from '../lib/blompMockAdapter';
const button='min-h-[44px] rounded-lg border border-cyan-400/40 bg-cyan-950/50 px-3 py-2 text-xs font-semibold text-cyan-100 disabled:opacity-50';
export function BlompMockPanel({requiredBytes}:{requiredBytes:number}){
 const [confirmed,setConfirmed]=useState(false);
 const [message,setMessage]=useState('');
 function simulate(mode:'read_only'|'write_probe'){
  try{
   const x=simulateBlomp(mode,confirmed,requiredBytes);
   setMessage('СИМУЛЯЦИЯ: '+(x.result.state==='listing_verified'?'листинг LIST_OK; запись не проверялась.':'тест записи и чтения — mock PASS.')+' Свободное место неизвестно.'+(requiredBytes>0?' Достаточность места не подтверждена.':'')+' Реальное подключение не проверялось.');
  }catch{setMessage('СИМУЛЯЦИЯ: проверка отклонена.');}
  setConfirmed(false);
 }
 return <div data-blomp-mock className="min-w-0 rounded-xl border border-cyan-500/30 bg-slate-950/50 p-3 space-y-3">
 <h4 className="text-sm font-semibold text-cyan-100">Blomp · OFFLINE MOCK</h4>
 <p className="text-xs text-slate-300">Только синтетические данные. Реальные запросы, запись и проверка облака отключены.</p>
 <div className="flex flex-wrap gap-2"><button type="button" className={button} onClick={()=>simulate('read_only')}>Симуляция read_only</button><button type="button" className={button} disabled={!confirmed} onClick={()=>simulate('write_probe')}>Симуляция write_probe</button></div>
 <label className="flex items-center gap-2 min-h-[44px] text-xs text-slate-300"><input type="checkbox" checked={confirmed} onChange={e=>{setConfirmed(e.target.checked);setMessage('');}}/>Подтверждаю только симуляцию записи</label>
 {message&&<p role="status" className="break-words text-xs text-cyan-100">{message}</p>}
 </div>;
}
