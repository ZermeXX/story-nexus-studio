import {useState} from 'react';
import {motionAsset,type MotionAsset} from '../utils/nexusMotion';
import type {NarrativeSceneItem} from './MontageCombineView';
import {actualVisualName} from '../utils/narrativeRenderIntegrity';
import {HYPERFRAMES_VERSION,validateHyperFrames,type HyperFramesRecipe} from '../utils/hyperframesRecipe';
function Editor({scene,fps,save}:{scene:NarrativeSceneItem;fps:number;save:(recipe:HyperFramesRecipe|undefined)=>void}){
 const source=actualVisualName(scene as unknown as Record<string,unknown>);
 const [frames,setFrames]=useState(String(scene.hyperframes?.frames??Math.round(scene.duration*fps)));
 const [regions,setRegions]=useState(scene.hyperframes?.highlights.map(row=>row.join(',')).join('\n')??'');
 const [mode,setMode]=useState(scene.hyperframes?.motion?'motion':scene.hyperframes?.evidence?'evidence':scene.hyperframes?.map?'map':scene.hyperframes?.infographic?'infographic':'highlights');
 const motionMode=mode==='motion';
 const [evidenceSource,setEvidenceSource]=useState(scene.hyperframes?.evidence?JSON.stringify(scene.hyperframes.evidence.source):'');
 const [evidenceItems,setEvidenceItems]=useState(scene.hyperframes?.evidence?JSON.stringify(scene.hyperframes.evidence.items,null,2):'');
 const [mapSource,setMapSource]=useState(scene.hyperframes?.map?JSON.stringify(scene.hyperframes.map.source):'');
 const [mapData,setMapData]=useState(scene.hyperframes?.map?JSON.stringify({routes:scene.hyperframes.map.routes,markers:scene.hyperframes.map.markers},null,2):'');
 const info=scene.hyperframes?.infographic;
 const [infoSource,setInfoSource]=useState(info?JSON.stringify(info.source):'');
 const [infoData,setInfoData]=useState(info?JSON.stringify({kind:info.kind,title:info.title,citation:info.citation,...('unit' in info?{unit:info.unit}:{}),items:info.items},null,2):'');
 function infoExample(kind:'timeline'|'bars'|'metrics'){
  const n=Number(frames),later=Math.max(0,n-1),base={kind,title:'Synthetic example',citation:'Replace with verified historical source'};
  const example=kind==='timeline'?{...base,items:[{date:'100 BCE',label:'Example event',frame:0,status:'hypothesis'},...(n>=2?[{date:'50 BCE',label:'Second example',frame:later,status:'hypothesis'}]:[])]}:kind==='bars'?{...base,unit:'items',items:[{label:'Example A',value:10,frame:0,end:n,status:'hypothesis'},{label:'Example B',value:5,frame:0,end:n,status:'hypothesis'}]}:{...base,unit:'items',items:[{label:'Example count',value:10,frame:0,status:'hypothesis'}]};
  setInfoData(JSON.stringify(example,null,2));setApproved(false);
 }
 const [layers,setLayers]=useState<(MotionAsset&{keys:string})[]>(()=>scene.hyperframes?.motion?.layers.map(l=>({file_name:l.file_name,sha256:l.sha256,keys:JSON.stringify(l.keyframes)}))??[]);
 const [layerInput,setLayerInput]=useState('');
 const [approved,setApproved]=useState(false);
 function addLayer(){
  try{
   const ref=motionAsset(JSON.parse(layerInput));const end=Number(frames)-1;
   if(layers.length>=3||end<1||!Number.isInteger(end)||layers.some(l=>l.file_name.toLowerCase()===ref.file_name.toLowerCase()))throw new Error('Нужны 2–3 разных слоя и минимум 2 кадра');
   const keys=layers.length===0?[[0,0,0,1.08,1],[end,.025,0,1.12,1]]:[[0,0,0,1,1],[end,layers.length===1?-.04:.08,0,1.08,1]];
   setLayers([...layers,{...ref,keys:JSON.stringify(keys)}]);setApproved(false);setLayerInput('');setError('');
  }catch(e){setError(e instanceof Error?e.message:String(e));}
 }
 const [error,setError]=useState('');
 function apply(){
  try{
   if(!approved)throw new Error('Подтвердите происхождение и права на исходник');
   const highlights=mode==='highlights'&&regions.trim()?regions.trim().split(/\r?\n/).map(line=>line.split(',').map(v=>v.trim()===''?NaN:Number(v))):[];
   const data=mode==='map'?JSON.parse(mapData):null;
   if(mode==='map'&&(!data||Object.keys(data).sort().join(',')!=='markers,routes'))throw new Error('Map: нужны только routes и markers');
   const graphic=mode==='infographic'?JSON.parse(infoData):null;
   if(mode==='infographic'&&(!graphic||Object.keys(graphic).sort().join(',')!==(graphic.kind==='timeline'?'citation,items,kind,title':'citation,items,kind,title,unit')))throw new Error('Infographic: проверьте поля kind, title, citation, items, unit (для чисел)');
   const recipe=validateHyperFrames({version:HYPERFRAMES_VERSION,frames:Number(frames),highlights,...(motionMode?{motion:{version:1,layers:layers.map(({keys,...ref})=>({...ref,keyframes:JSON.parse(keys)}))}}:{}),...(mode==='evidence'?{evidence:{version:1,source:JSON.parse(evidenceSource),items:JSON.parse(evidenceItems)}}:{}),...(mode==='map'?{map:{version:1,source:JSON.parse(mapSource),routes:data.routes,markers:data.markers}}:{}),...(mode==='infographic'?{infographic:{...graphic,version:1,source:JSON.parse(infoSource)}}:{})},source,scene.duration,fps);
   save(recipe);setError('');
  }catch(e){setError(e instanceof Error?e.message:String(e));}
 }
 return <div className="space-y-2">
  <p>Источник: {source||'не назначен'} · {scene.duration} с · {fps} FPS · {scene.hyperframes?'HyperFrames включён':'обычный FFmpeg'}</p>
  <label className="block">Утверждённое число кадров<input aria-label="HyperFrames frames" className="ml-2 bg-slate-900 border border-slate-600 rounded px-2" value={frames} onChange={e=>{setFrames(e.target.value);setApproved(false);}} type="number" min="1" step="1"/></label>
  <label>Режим <select aria-label="HyperFrames mode" value={mode} onChange={e=>{setMode(e.target.value);setApproved(false);}}><option value="highlights">Программная подсветка</option><option value="motion">Nexus Motion · 2.5D</option><option value="evidence">Nexus Motion · Evidence</option><option value="map">Nexus Motion · Map</option><option value="infographic">Nexus Motion · Infographic</option></select></label>
 {motionMode?<div className="space-y-2">
  <p className="text-xs">В Nexus Art скопируйте ссылки двух или трёх проверенных слоёв. Первый — непрозрачный JPG/PNG, совпадающий с источником сцены; следующие — прозрачные PNG. Все 16:9, те же файлы в папке исходников проекта. Порядок — от дальнего к переднему. Подтверждение прав относится ко всем слоям.</p>
  <label className="block">Ссылка слоя из Art<input aria-label="Motion asset reference" className="block w-full bg-slate-900 border rounded" value={layerInput} onChange={e=>setLayerInput(e.target.value)}/></label>
  <button type="button" disabled={layers.length>=3} onClick={addLayer}>Добавить слой</button>
  {layers.map((l,i)=><div key={l.file_name} className="border rounded p-2 space-y-1">
   <p className="break-all">{i===0?'Фон':`Слой ${i+1}`} · {l.file_name}</p>
   <label>Ключевые кадры JSON [кадр, x, y, масштаб, прозрачность]<textarea aria-label={'Motion keyframes '+(i+1)} rows={2} className="block w-full bg-slate-900 font-mono" value={l.keys} onChange={e=>{setLayers(layers.map((a,j)=>j===i?{...a,keys:e.target.value}:a));setApproved(false);}}/></label>
   <button type="button" onClick={()=>{setLayers(layers.filter((_,j)=>j!==i));setApproved(false);}}>Удалить слой</button>
  </div>)}
  <p className="text-xs">Кадры от 0 до {Number(frames)-1}; x/y — доли ширины/высоты, масштаб 1–1.5. Фон должен полностью закрывать кадр. Режим не совмещается с прямоугольными выделениями.</p>
 </div>:mode==='evidence'?<div className="space-y-2">
  <p className="text-xs">Скопируйте источник Evidence из библиотеки Nexus Art. JPG/PNG любой пропорции, точный исходный файл сцены. До восьми фрагментов последовательно: выделение слева, увеличенный фрагмент и английское пояснение справа.</p>
  <label className="block">Ссылка источника из Art<input aria-label="Evidence source reference" className="block w-full bg-slate-900 border rounded" value={evidenceSource} onChange={e=>{setEvidenceSource(e.target.value);setApproved(false);}}/></label>
  <button type="button" disabled={Number(frames)<4} onClick={()=>{setEvidenceItems(JSON.stringify([{region:[.1,.1,.3,.3],start:0,end:Number(frames),caption:"Detail of the source"}],null,2));setApproved(false);}}>Пример структуры фрагмента</button>
  <label className="block">Фрагменты JSON: region [x,y,w,h], start/end (кадры), caption (English, до 84 символов)<textarea aria-label="Evidence items" rows={7} className="block w-full bg-slate-900 border rounded font-mono" value={evidenceItems} onChange={e=>{setEvidenceItems(e.target.value);setApproved(false);}}/></label>
  <p className="text-xs">Координаты долевые от оригинала, интервалы не пересекаются и не меняют длительность сцены. Между интервалами показывается полный оригинал. Проверяйте подписи и права.</p>
 </div>:mode==='map'?<div className="space-y-2">
  <p className="text-xs">Выберите проверенную историческую карту в Nexus Art и скопируйте источник Evidence / Map. Маршрут задаётся координатами на самом изображении, не широтой/долготой. Данные не скачиваются из сети; автор подтверждает географию, датировку и статус.</p>
  <label className="block">Источник карты<input aria-label="Map source reference" className="block w-full bg-slate-900 border rounded" value={mapSource} onChange={e=>{setMapSource(e.target.value);setApproved(false);}}/></label>
  <button type="button" disabled={Number(frames)<2} onClick={()=>{setMapData(JSON.stringify({routes:[{points:[[.2,.4],[.5,.35],[.8,.6]],start:0,end:Number(frames),status:'hypothesis'}],markers:[{point:[.2,.4],frame:0,label:'Start',status:'documented'},{point:[.8,.6],frame:Number(frames)-1,label:'Possible destination',status:'hypothesis'}]},null,2));setApproved(false);}}>Пример структуры карты</button>
  <label className="block">Маршруты и маркеры JSON<textarea aria-label="Map routes and markers" rows={10} className="block w-full bg-slate-900 border rounded font-mono" value={mapData} onChange={e=>{setMapData(e.target.value);setApproved(false);}}/></label>
  <p className="text-xs">До 4 маршрутов (2–32 точки, start/end в кадрах) и 12 маркеров (point, frame, label). Координаты x/y от 0 до 1; подпись на английском до 28 символов. documented — подтверждённое, hypothesis — гипотеза, пунктир и отдельная легенда. Маршрут остаётся после появления до конца сцены, маркеры также остаются.</p>
 </div>:mode==='infographic'?<div className="space-y-2">
  <p className="text-xs">Выберите подтверждённый JPG/PNG-фон в Nexus Art и скопируйте источник. Графика накладывается без изменения исходника. Укажите проверенные даты, значения, единицы и ссылку/обозначение источника данных; примеры только синтетические.</p>
  <label className="block">Источник фона<input aria-label="Infographic source reference" className="block w-full bg-slate-900 border rounded" value={infoSource} onChange={e=>{setInfoSource(e.target.value);setApproved(false);}}/></label>
  <div className="flex flex-wrap gap-2">{(['timeline','bars','metrics'] as const).map((kind,i)=><button key={kind} type="button" disabled={Number(frames)<(kind==='bars'?2:1)} onClick={()=>infoExample(kind)}>{['Хронология','Сравнение','Показатели'][i]}</button>)}</div>
  <label className="block">Данные инфографики JSON<textarea aria-label="Infographic data" rows={12} className="block w-full bg-slate-900 border rounded font-mono" value={infoData} onChange={e=>{setInfoData(e.target.value);setApproved(false);}}/></label>
  <p className="text-xs">До 4 элементов, короткий английский текст, обязательная citation. Подтверждённое — documented, гипотеза — hypothesis. Хронология в заданном автором порядке; сравнение от нулевой базы в общих единицах; числа появляются целиком без вымышленных промежуточных значений. Подтверждайте факты и единицы вручную.</p>
 </div>:<label className="block">Выделения (x,y,w,h,start_frame,end_frame), по одному на строку<textarea aria-label="HyperFrames highlights" rows={3} value={regions} onChange={e=>setRegions(e.target.value)} placeholder="0.1,0.2,0.3,0.4,5,28" className="block w-full bg-slate-900 border border-slate-600 rounded p-2 font-mono"/></label>}
  <label className="flex gap-2 items-center"><input type="checkbox" checked={approved} onChange={e=>setApproved(e.target.checked)}/>{mode==='infographic'?'Исходник, права, сведения и единицы подтверждены':'Исходник и права использования подтверждены'}</label>
  <div className="flex gap-2"><button type="button" disabled={!approved} onClick={apply} className="rounded border border-amber-500 px-3 py-1 disabled:opacity-50">Применить HyperFrames</button>
  <button type="button" disabled={!scene.hyperframes} onClick={()=>save(undefined)} className="rounded border border-slate-600 px-3 py-1 disabled:opacity-50">Отключить</button></div>
  <p role="status">{error}</p>
 </div>;
}
export function HyperFramesPanel({scenes,fps,onSave,expanded}:{scenes:NarrativeSceneItem[];fps:number;expanded?:boolean;onSave:(index:number,recipe:HyperFramesRecipe|undefined)=>void}){
 const [selected,setSelected]=useState('');
 const index=scenes.findIndex(s=>s.scene_id===selected);
 const scene=index<0?undefined:scenes[index];
 return <details open={expanded||undefined} className="rounded-xl border border-amber-500/40 p-4 space-y-3">
  <summary className="cursor-pointer font-semibold">HyperFrames · подсветка / Nexus Motion (CPU)</summary>
  <p className="text-xs">Необязательная подготовка JPG/PNG перед FFmpeg. Мастер-WAV, длительность и переходы не меняются. Главный раннер main; защищённый кандидат preflight не поддерживает рецепт.</p>
  <label>Сцена<select className="ml-2 bg-slate-900 border border-slate-600 rounded" aria-label="HyperFrames scene" value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Выбрать</option>{scenes.map((s,i)=><option key={i} value={s.scene_id}>{s.scene_id}{s.hyperframes?' · HF':''}</option>)}</select></label>
  {scene&&<Editor key={JSON.stringify([scene.scene_id,actualVisualName(scene as unknown as Record<string,unknown>),scene.duration,fps,scene.hyperframes])} scene={scene} fps={fps} save={recipe=>onSave(index,recipe)}/>}
 </details>;
}
