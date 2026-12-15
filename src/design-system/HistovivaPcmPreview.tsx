import {useEffect,useRef,useState} from 'react';
import {HistovivaAnchorDraft} from './HistovivaAnchorDraft';
import {openPcmPreview,sampleAtFraction} from '../utils/histovivaPcmPreview';
type Preview=Awaited<ReturnType<typeof openPcmPreview>>;
export function HistovivaPcmPreview({file,sha,draftText,draftDisabled=false,draftGuard}:{file:File;sha:string;draftText?:string;draftDisabled?:boolean;draftGuard?:()=>Promise<boolean>}){
 const [preview,setPreview]=useState<Preview|null>(null),[url,setUrl]=useState(''),[error,setError]=useState(''),[waveError,setWaveError]=useState(''),[mediaError,setMediaError]=useState('');
 const [cursor,setCursor]=useState(0),[zoom,setZoom]=useState(1),[loading,setLoading]=useState(false);
 const audio=useRef<HTMLAudioElement>(null),canvas=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{
  let live=true,objectUrl='';setPreview(null);setUrl('');setError('');setMediaError('');setCursor(0);setZoom(1);
  void openPcmPreview(file,sha).then(p=>{if(!live)return;objectUrl=URL.createObjectURL(file.slice(0,file.size,'audio/wav'));setPreview(p);setUrl(objectUrl)}).catch(()=>{if(live)setError('Не удалось проверить PCM WAV / SHA256.')});
  return ()=>{live=false;if(objectUrl)URL.revokeObjectURL(objectUrl)};
 },[file,sha]);
 const count=preview?.info.sample_count??1,rate=preview?.info.sample_rate??1;
 const span=Math.max(1,Math.ceil(count/zoom)),start=Math.max(0,Math.min(count-span,cursor-Math.floor(span/2))),end=start+span;
 useEffect(()=>{
  if(!preview)return;
  const controller=new AbortController();setLoading(true);setWaveError('');
  const ctx=canvas.current?.getContext('2d');ctx?.clearRect(0,0,800,160);
  void preview.peaks(start,end,800,controller.signal).then(p=>{
   if(controller.signal.aborted)return;
   const c=canvas.current,ctx=c?.getContext('2d');if(!c||!ctx)throw Error('Canvas unavailable');
   ctx.fillStyle='#10141e';ctx.fillRect(0,0,c.width,c.height);ctx.strokeStyle='#2dd4bf';ctx.beginPath();
   for(let ch=0;ch<p.channels;ch++){const h=c.height/p.channels,mid=(ch+.5)*h;
    for(let i=0;i<p.bins;i++){const x=(i+.5)*c.width/p.bins,k=i*p.channels+ch;ctx.moveTo(x,mid-p.max[k]*h*.45);ctx.lineTo(x,mid-p.min[k]*h*.45);}
   }ctx.stroke();setLoading(false);
  }).catch(()=>{if(!controller.signal.aborted){setWaveError('Не удалось прочитать форму волны.');setLoading(false)}});
  return ()=>controller.abort();
 },[preview,start,end]);
 const go=(n:number)=>{if(Number.isSafeInteger(n))setCursor(Math.max(0,Math.min(count-1,n)))};
 return <section data-manual-anchors-preview className="grid gap-2 min-w-0 rounded border border-studio-border p-3">
  <h3 className="font-semibold">Manual Anchors — прототип прослушивания</h3>
  <p>Только чтение. Курсор не подтверждает слово или тайминг. Ничего не сохраняется.</p>
  {error?<p role="alert">{error}</p>:!preview?<p>Проверка WAV / SHA256…</p>:<>
   <p className="break-all">SHA256: {preview.info.sha256}</p>
   <p>{rate} Гц · PCM{preview.info.bits_per_sample} · каналов: {preview.info.channels}</p>
   <audio ref={audio} src={url||undefined} controls preload="metadata" className="w-full min-w-0" onError={()=>setMediaError('Браузер не воспроизводит этот PCM WAV. Разметка не подтверждена.')}/>
   {mediaError&&<p role="alert">{mediaError}</p>}
   <div className="relative min-w-0">
    <canvas aria-label="Форма волны PCM" ref={canvas} width={800} height={160} className="block w-full h-40 rounded bg-studio-bg" onClick={e=>{const rect=e.currentTarget.getBoundingClientRect();if(rect.width>0)go(sampleAtFraction(start,end,(e.clientX-rect.left)/rect.width))}}/>
    <span aria-hidden="true" className="pointer-events-none absolute top-0 bottom-0 border-l border-yellow-400" style={{left:((cursor-start+.5)/span*100)+'%'}}/>
   </div>
   <p aria-live="polite">{loading?'Чтение PCM…':waveError||'Форма волны готова'}</p>
   <label className="grid gap-1">Масштаб<select aria-label="Wave zoom" value={zoom} onChange={e=>setZoom(Number(e.target.value))} className="w-full bg-studio-bg border border-studio-border rounded p-2">{[1,4,16,64,256,1024].map(z=><option key={z} value={z}>{z}×</option>)}</select></label>
   <label className="grid gap-1">Абсолютный sample<input aria-label="Sample cursor" type="number" min={0} max={count-1} step={1} value={cursor} onChange={e=>{if(e.target.value!=='')go(Number(e.target.value))}} className="w-full bg-studio-bg border border-studio-border rounded p-2"/></label>
   <input aria-label="Sample navigation" type="range" min={0} max={count-1} step={1} value={cursor} onChange={e=>go(Number(e.target.value))} className="w-full"/>
   <p data-pcm-position>{cursor} / {count-1} · {(cursor/rate).toFixed(6)} с</p>
   <div className="flex flex-wrap gap-2"><button type="button" disabled={cursor===0} onClick={()=>go(cursor-1)}>−1 sample</button><button type="button" disabled={cursor===count-1} onClick={()=>go(cursor+1)}>+1 sample</button><button type="button" onClick={()=>{if(audio.current&&Number.isFinite(audio.current.duration))audio.current.currentTime=cursor/rate}}>Перейти к позиции</button></div>
   <p>Время воспроизведения браузера приблизительное; координата курсора относится к оригинальному PCM.</p>
   {draftText!==undefined&&<HistovivaAnchorDraft key={sha+':'+draftText} text={draftText} cursor={cursor} count={count} disabled={draftDisabled||loading||!!waveError||!!mediaError} guard={draftGuard}/>}
  </>}
 </section>;
}
