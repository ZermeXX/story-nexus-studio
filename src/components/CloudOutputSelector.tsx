import React from 'react';
import { cloudOutputInputs, type OutputProvider } from '../utils/cloudOutput';
export function CloudOutputSelector({provider,path,onProvider,onPath,disabled}: {provider:OutputProvider;path:string;onProvider:(v:OutputProvider)=>void;onPath:(v:string)=>void;disabled:boolean}) {
  let error = '';
  try { cloudOutputInputs(provider,path); } catch(e) { error = (e as Error).message; }
  return <fieldset disabled={disabled} className="space-y-2 rounded-xl border border-white/15 p-3 text-xs text-slate-300">
    <legend className="font-bold">Хранилище результата</legend>
    <select aria-label="Хранилище результата" value={provider} onChange={e=>onProvider(e.target.value==='blomp'?'blomp':'drive')} className="w-full bg-slate-900 rounded-lg border border-slate-600 p-2">
      <option value="drive">Google Drive (по умолчанию)</option>
      <option value="blomp">Blomp S3</option>
    </select>
    {provider==='blomp' && <><label className="block">Bucket / папка Blomp
      <input aria-label="Bucket / папка Blomp" value={path} onChange={e=>onPath(e.target.value)} placeholder="bucket/Histoviva/Exports" className="w-full bg-slate-900 rounded-lg border border-slate-600 p-2" />
    </label>{error && <p role="alert" className="text-amber-300">{error}</p>}<p>Ключи только в GitHub Secrets. Раннер проверит запись и чтение перед рендером. Свободное место может быть неизвестно.</p></>}
    <p>Исходные медиа остаются в Google Drive. Выбор действует до перезагрузки страницы; автоматического перехода на другое облако нет.</p>
  </fieldset>;
}
