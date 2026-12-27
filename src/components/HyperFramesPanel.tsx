import {useState} from 'react';
import type {NarrativeSceneItem} from './MontageCombineView';
import {actualVisualName} from '../utils/narrativeRenderIntegrity';
import {HYPERFRAMES_VERSION,validateHyperFrames,type HyperFramesRecipe} from '../utils/hyperframesRecipe';
function Editor({scene,fps,save}:{scene:NarrativeSceneItem;fps:number;save:(recipe:HyperFramesRecipe|undefined)=>void}){
 const source=actualVisualName(scene as unknown as Record<string,unknown>);
 const [frames,setFrames]=useState(String(scene.hyperframes?.frames??Math.round(scene.duration*fps)));
 const [regions,setRegions]=useState(scene.hyperframes?.highlights.map(row=>row.join(',')).join('\n')??'');
 const [approved,setApproved]=useState(false);
 const [error,setError]=useState('');
 function apply(){
  try{
   if(!approved)throw new Error('Подтвердите происхождение и права на исходник');
   const highlights=regions.trim()?regions.trim().split(/\r?\n/).map(line=>line.split(',').map(v=>v.trim()===''?NaN:Number(v))):[];
   const recipe=validateHyperFrames({version:HYPERFRAMES_VERSION,frames:Number(frames),highlights},source,scene.duration,fps);
   save(recipe);setError('');
  }catch(e){setError(e instanceof Error?e.message:String(e));}
 }
 return <div className="space-y-2">
  <p>Источник: {source||'не назначен'} · {scene.duration} с · {fps} FPS · {scene.hyperframes?'HyperFrames включён':'обычный FFmpeg'}</p>
  <label className="block">Утверждённое число кадров<input aria-label="HyperFrames frames" className="ml-2 bg-slate-900 border border-slate-600 rounded px-2" value={frames} onChange={e=>setFrames(e.target.value)} type="number" min="1" step="1"/></label>
  <label className="block">Выделения (x,y,w,h,start_frame,end_frame), по одному на строку<textarea aria-label="HyperFrames highlights" rows={3} value={regions} onChange={e=>setRegions(e.target.value)} placeholder="0.1,0.2,0.3,0.4,5,28" className="block w-full bg-slate-900 border border-slate-600 rounded p-2 font-mono"/></label>
  <label className="flex gap-2 items-center"><input type="checkbox" checked={approved} onChange={e=>setApproved(e.target.checked)}/>Исходник и права использования подтверждены</label>
  <div className="flex gap-2"><button type="button" disabled={!approved} onClick={apply} className="rounded border border-amber-500 px-3 py-1 disabled:opacity-50">Применить HyperFrames</button>
  <button type="button" disabled={!scene.hyperframes} onClick={()=>save(undefined)} className="rounded border border-slate-600 px-3 py-1 disabled:opacity-50">Отключить</button></div>
  <p role="status">{error}</p>
 </div>;
}
export function HyperFramesPanel({scenes,fps,onSave}:{scenes:NarrativeSceneItem[];fps:number;onSave:(index:number,recipe:HyperFramesRecipe|undefined)=>void}){
 const [selected,setSelected]=useState('');
 const index=scenes.findIndex(s=>s.scene_id===selected);
 const scene=index<0?undefined:scenes[index];
 return <details className="rounded-xl border border-amber-500/40 p-4 space-y-3">
  <summary className="cursor-pointer font-semibold">HyperFrames · программная подсветка (CPU)</summary>
  <p className="text-xs">Необязательная подготовка JPG/PNG перед FFmpeg. Мастер-WAV, длительность и переходы не меняются. Главный раннер main; защищённый кандидат preflight не поддерживает рецепт.</p>
  <label>Сцена<select className="ml-2 bg-slate-900 border border-slate-600 rounded" aria-label="HyperFrames scene" value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Выбрать</option>{scenes.map((s,i)=><option key={i} value={s.scene_id}>{s.scene_id}{s.hyperframes?' · HF':''}</option>)}</select></label>
  {scene&&<Editor key={JSON.stringify([scene.scene_id,scene.file_name,scene.duration,fps,scene.hyperframes])} scene={scene} fps={fps} save={recipe=>onSave(index,recipe)}/>}
 </details>;
}
