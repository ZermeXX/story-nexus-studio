import type {ProjectPayload} from '../utils/projectPayload';
type Production=NonNullable<ProjectPayload['production']>;
type Render=NonNullable<Production['render']>;
const defaults:Render={crf:18,audioBitrate:320,actCrossfadeSec:1,internalCrossfadeSec:1,finalBlackEnabled:false,finalBlackSec:0,bitratePreset:'standard',transitionMode:'crossfade',useEmbeddedAudio:false};
export function ScopedRenderSettings({production,onChange}:{production:Production;onChange:(next:Production)=>void}){
 const render=production.render??defaults;
 function patch(change:Partial<Render>){onChange({...production,render:{...render,...change}});}
 return <section aria-label="Scoped render settings" className="space-y-2">
 <h3>Настройки рендера проекта</h3><p>Редактирование параметров. Запуск рендера доступен в производственном черновике.</p>
 {(['crf','actCrossfadeSec','internalCrossfadeSec','finalBlackSec'] as const).map(k=><label key={k}>{{crf:'Коэффициент качества CRF',actCrossfadeSec:'Переход между актами (сек.)',internalCrossfadeSec:'Внутренний переход (сек.)',finalBlackSec:'Чёрный экран (сек.)'}[k]}<input aria-label={'Render '+k} type="number" min={0} max={k==='crf'?51:undefined} step={k==='crf'?1:0.1} value={render[k]} onChange={e=>{if(e.target.value!==''&&e.target.validity.valid)patch({[k]:Number(e.target.value)});}}/></label>)}
 <label>Битрейт аудио<select aria-label="Render audio bitrate" value={render.audioBitrate} onChange={e=>patch({audioBitrate:Number(e.target.value) as Render['audioBitrate']})}>{[192,256,320].map(v=><option key={v}>{v}</option>)}</select></label>
 <label>Профиль битрейта<select aria-label="Render bitrate preset" value={render.bitratePreset} onChange={e=>patch({bitratePreset:e.target.value as Render['bitratePreset']})}>{(['standard','cinema','eco'] as const).map(v=><option key={v} value={v}>{{standard:'Стандартный',cinema:'Кинематографический',eco:'Экономный'}[v]}</option>)}</select></label>
 <label>Режим перехода<select aria-label="Render transition mode" value={render.transitionMode} onChange={e=>patch({transitionMode:e.target.value as Render['transitionMode']})}>{(['crossfade','pingpong'] as const).map(v=><option key={v} value={v}>{{crossfade:'Плавное смешивание',pingpong:'Прямой и обратный ход'}[v]}</option>)}</select></label>
 <label><input type="checkbox" checked={render.finalBlackEnabled} onChange={e=>patch({finalBlackEnabled:e.target.checked})}/> Чёрный экран в конце</label>
 <label><input type="checkbox" checked={render.useEmbeddedAudio} onChange={e=>patch({useEmbeddedAudio:e.target.checked})}/> Встроенный звук</label>
 </section>;
}
