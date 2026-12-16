import {BlompUploadPanel} from './BlompUploadPanel';
import {useId,useState,type ReactNode} from 'react';

/** Manual file upload navigation; independent of render output preferences. */
export function CloudUploadTabs({children}:{children:ReactNode}){
 const [active,setActive]=useState<'drive'|'blomp'>('drive');
 const id=useId();
 const button='min-h-[44px] min-w-0 flex-1 rounded-lg border px-3 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300';
 return <section aria-label="Загрузка файлов в облако" className="min-w-0 space-y-3">
  <div role="group" aria-label="Облачное хранилище" className="flex gap-2">
   <button type="button" aria-pressed={active==='drive'} aria-controls={id+'-drive'} onClick={()=>setActive('drive')} className={button+(active==='drive'?' border-emerald-400/60 bg-emerald-950/40 text-emerald-100':' border-slate-700 text-slate-300')}>Google Drive</button>
   <button type="button" aria-pressed={active==='blomp'} aria-controls={id+'-blomp'} onClick={()=>setActive('blomp')} className={button+(active==='blomp'?' border-cyan-400/60 bg-cyan-950/40 text-cyan-100':' border-slate-700 text-slate-300')}>Blomp</button>
  </div>
  <div id={id+'-drive'} hidden={active!=='drive'}>{children}</div>
  <div id={id+'-blomp'} hidden={active!=='blomp'}>
   <BlompUploadPanel/>
  </div>
 </section>;
}
