import {useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
export type HelpLanguage='ru'|'en';
export type HelpEntry={summary:string;effect:string;whenOn:string;whenOff:string;recommended:string;example:string;limitations:string};
export type BilingualHelp=Record<HelpLanguage,HelpEntry>;
export function ContextHelp({entry,language='ru'}:{entry:BilingualHelp;language?:HelpLanguage}){
 const id=useId();
 const root=useRef<HTMLDivElement>(null);
 const trigger=useRef<HTMLButtonElement>(null);
 const floating=useRef<HTMLDivElement>(null);
 const [open,setOpen]=useState(false);
 const [hover,setHover]=useState(false);
 const [details,setDetails]=useState(false);
 const visible=open||hover;
 const close=()=>{setOpen(false);setHover(false);setDetails(false);};
 useLayoutEffect(()=>{
  if(!visible)return;
  const place=()=>{
   const anchor=trigger.current, panel=floating.current;
   if(!anchor||!panel)return;
   const r=anchor.getBoundingClientRect(), gap=8, margin=12;
   if(r.bottom<0||r.top>window.innerHeight||r.right<0||r.left>window.innerWidth){close();return;}
   const w=Math.min(360,window.innerWidth-2*margin);
   panel.style.width=w+'px';
   const below=window.innerHeight-r.bottom-gap-margin, above=r.top-gap-margin;
   const useAbove=below<Math.min(panel.scrollHeight+24,240)&&above>below;
   const room=Math.max(80,useAbove?above:below);
   panel.style.maxHeight=Math.min(room,420)+'px';
   const h=panel.getBoundingClientRect().height;
   panel.style.left=Math.max(margin,Math.min(r.right-w,window.innerWidth-w-margin))+'px';
   panel.style.top=Math.max(margin,Math.min(useAbove?r.top-gap-h:r.bottom+gap,window.innerHeight-h-margin))+'px';
   panel.style.visibility='visible';
  };
  place();
  window.addEventListener('resize',place);
  window.addEventListener('scroll',place,true);
  return()=>{window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true);};
 },[visible,open,details]);
 useEffect(()=>{
  if(!visible)return;
  const outside=(event:PointerEvent)=>{if(event.target instanceof Node&&!root.current?.contains(event.target)&&!floating.current?.contains(event.target))close();};
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){close();trigger.current?.focus();event.stopPropagation();}};
  document.addEventListener('pointerdown',outside);
  document.addEventListener('keydown',escape);
  return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};
 },[visible]);
 const h=entry[language],ru=language==='ru';
 const fields=[ [ru?'Что меняет':'Effect',h.effect],[ru?'Когда использовать':'When to use',h.whenOn],[ru?'Когда не использовать':'When not to use',h.whenOff],[ru?'Рекомендуемое значение':'Recommended',h.recommended],[ru?'Пример':'Example',h.example],[ru?'Ограничения':'Limitations',h.limitations] ];
 return <div ref={root} className="nexus-help">
 <button ref={trigger} type="button" className="nexus-help-trigger" aria-label={ru?'Справка':'Help'} aria-expanded={open} aria-controls={open?id:undefined} aria-describedby={!open&&hover?id:undefined} onPointerEnter={e=>{if(e.pointerType==='mouse'&&!open)setHover(true);}} onPointerLeave={()=>setHover(false)} onBlur={()=>setHover(false)} onKeyDown={e=>{if(open&&e.key==='Tab'&&!e.shiftKey){const first=floating.current?.querySelector<HTMLButtonElement>('button');if(first){e.preventDefault();first.focus();}}}} onClick={()=>{setOpen(v=>!v);setHover(false);setDetails(false);}}>ⓘ</button>
 {visible&&createPortal(<div ref={floating} id={id} role={open?'dialog':'tooltip'} aria-label={ru?'Контекстная справка':'Context help'} className="nexus-help-floating" data-help-open={open} onKeyDown={e=>{if(!open||e.key!=='Tab')return;const buttons=floating.current?.querySelectorAll('button');if(!buttons?.length)return;if(e.shiftKey&&e.target===buttons[0]){e.preventDefault();trigger.current?.focus();}else if(!e.shiftKey&&e.target===buttons[buttons.length-1]){e.preventDefault();close();trigger.current?.focus();}}} style={{position:'fixed',visibility:'hidden',zIndex:2147483000,pointerEvents:open?'auto':'none',boxSizing:'border-box',overflow:'auto',overflowWrap:'anywhere',padding:14,border:'1px solid #7563aa',borderRadius:12,background:'#182238',color:'#edf2ff',boxShadow:'0 12px 30px #0009',fontFamily:'inherit',fontSize:14,lineHeight:1.5}}>
 <p style={{margin:0}}>{h.summary}</p>
 {open&&<><div style={{display:'flex',flexWrap:'wrap',gap:8,marginTop:10}}><button type="button" style={{minHeight:36,padding:'6px 10px',border:'1px solid #7563aa',borderRadius:8}} aria-expanded={details} onClick={()=>setDetails(v=>!v)}>{details?(ru?'Свернуть':'Show less'):(ru?'Подробнее':'Learn more')}</button><button type="button" style={{minHeight:36,padding:'6px 10px',border:'1px solid #7563aa',borderRadius:8}} onClick={()=>{close();trigger.current?.focus();}}>{ru?'Закрыть':'Close'}</button></div>{details&&<dl>{fields.map(([label,value])=><div key={label} style={{padding:'8px 0',borderTop:'1px solid #43516b'}}><dt style={{fontWeight:700,color:'#9ce5ff'}}>{label}</dt><dd style={{margin:0}}>{value}</dd></div>)}</dl>}</>}
 </div>,document.body)}
 </div>;
}
