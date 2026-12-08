import React, { useRef, useState, useLayoutEffect } from 'react';

const tools = [
  ['import','Импорт','Import','Загрузите исходное изображение. Применение к обложке A передаёт готовый арт.','Load a source image. Use Apply to Cover A to send the flattened artwork to the cover.'],
  ['geometry','Размер','Geometry','Настройте размер, кадрирование и масштаб. Contain сохраняет весь кадр, Cover заполняет холст.','Adjust dimensions, crop and scale. Contain preserves the whole image; Cover fills the frame.'],
  ['transform','Поворот','Transform','Поверните или отразите изображение.','Rotate or flip the image.'],
  ['mask','Маска','Mask','Удалите фон или настройте волшебную палочку. Начните с малого допуска; ошибку можно отменить.','Remove the background or adjust the magic wand. Start with low tolerance and undo unwanted changes.'],
  ['effects','Эффекты','Effects','Настройте цвет и резкость.','Adjust color and sharpness. Reset effects restores the default values.'],
  ['timeline','Таймлайн','Timeline','Создайте историческую схему или прозрачную вставку.','Create a historical timeline or transparent overlay.'],
  ['export','Экспорт','Export','Скачивание файла не равно сохранению в проект.','Downloading a file is not the same as saving to the project.'],
] as const;
type Tool = typeof tools[number][0];
type Language = 'ru' | 'en';

export function ArtToolRail({language, active, onSelect}: {language: Language; active: Tool; onSelect: (tool: Tool) => void}) {
  return <nav aria-label={language === 'ru' ? 'Инструменты Nexus Art' : 'Nexus Art tools'} className="flex flex-wrap gap-2 min-w-0">
    {tools.map(([id,ru,en]) => <button key={id} type="button" data-art-nav={id} aria-pressed={active === id}
      onClick={() => onSelect(id)} className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 ${active === id ? 'border-cyan-400 text-cyan-200 bg-cyan-500/15' : 'border-white/10 text-white/80 bg-white/5'}`}>{language === 'ru' ? ru : en}</button>)}
  </nav>;
}

export function ArtWorkspace({children, language, onLanguageChange}: React.PropsWithChildren<{language: Language; onLanguageChange: (language: Language) => void}>) {
  const root = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<Tool>('import');
  const [help, setHelp] = useState(false);
  const [compact, setCompact] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    el.dataset.artCompact = String(compact);
    el.dataset.artActive = active;
    el.dataset.artCollapsed = String(collapsed);
  }, [compact, active, collapsed]);
  const current = tools.find(tool => tool[0] === active)!;
  function select(tool: Tool) {
    setActive(tool);
    setCollapsed(false);
    if (root.current) { root.current.dataset.artActive = tool; root.current.dataset.artCollapsed = 'false'; }
    const target = root.current?.querySelector<HTMLElement>(`[data-art-tool="${tool}"]`);
    target?.focus({preventScroll:true});
    target?.scrollIntoView({block:'start', inline:'nearest'});
  }
  return <div ref={root} data-art-workspace className="space-y-4 w-full max-w-full min-w-0 overflow-x-clip">
    <style>{`
      [data-art-workspace][data-art-collapsed="true"] [data-art-inspector] { display:none; }
      [data-art-workspace][data-art-collapsed="true"] [data-art-viewport] { grid-column:1 / -1; }
      [data-art-workspace][data-art-compact="true"] [data-art-inspector] > [data-art-tool] { display:none; }
      [data-art-workspace][data-art-compact="true"][data-art-active="mask"] [data-art-inspector] > [data-art-tool="mask"],
      [data-art-workspace][data-art-compact="true"][data-art-active="geometry"] [data-art-inspector] > [data-art-tool="geometry"],
      [data-art-workspace][data-art-compact="true"][data-art-active="transform"] [data-art-inspector] > [data-art-tool="geometry"],
      [data-art-workspace][data-art-compact="true"][data-art-active="effects"] [data-art-inspector] > [data-art-tool="effects"],
      [data-art-workspace][data-art-compact="true"][data-art-active="timeline"] [data-art-inspector] > [data-art-tool="timeline"],
      [data-art-workspace][data-art-compact="true"][data-art-active="import"] [data-art-inspector] > [data-art-tool],
      [data-art-workspace][data-art-compact="true"][data-art-active="export"] [data-art-inspector] > [data-art-tool] { display:block; }
      @media(min-width:1280px){[data-art-workspace] [data-art-viewport]{position:sticky;top:150px;align-self:start;max-height:calc(100dvh - 160px);overflow:auto;}}
      [data-art-workspace] { --art-accent:#67e8f9; --art-panel-radius:16px; }
      [data-art-workspace] [data-art-shell] { border-radius:var(--art-panel-radius); }
      [data-art-workspace] [data-art-nav] { overflow-wrap:anywhere; }
      [data-art-workspace] button:focus-visible { outline:2px solid #67e8f9; outline-offset:2px; }
      [data-art-workspace] [data-art-tool] { scroll-margin-top:150px; }
      [data-art-workspace] [data-art-viewport] { scroll-padding-top:12px; }
      @media(max-width:900px) { [data-art-workspace] [data-art-tool] { scroll-margin-top:12px; } }
      @media(min-width:1280px) { [data-art-workspace] [data-art-shell] nav { display:grid; grid-template-columns:repeat(7,minmax(0,1fr)); } }
    `}</style>
    <div data-art-shell className="aether-surface rounded-2xl border border-cyan-400/20 p-3 space-y-3 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
        <h2 className="text-base font-bold text-cyan-100">Nexus Art · {language === 'ru' ? 'Рабочая область' : 'Workspace'}</h2>
        <div className="flex flex-wrap gap-2">
          {(['ru','en'] as const).map(lang => <button key={lang} type="button" aria-pressed={language === lang} data-art-language={lang} onClick={() => onLanguageChange(lang)} className="min-h-[44px] px-3 rounded-lg border border-white/15 focus-visible:outline focus-visible:outline-cyan-300">{lang.toUpperCase()}</button>)}
          <button type="button" data-art-help-toggle aria-expanded={help} onClick={() => setHelp(v => !v)} className="min-h-[44px] px-3 rounded-lg border border-white/15 focus-visible:outline focus-visible:outline-cyan-300">{language === 'ru' ? 'Помощь' : 'Smart Help'}</button>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" data-art-compact-toggle aria-pressed={compact} onClick={() => {setCompact(v => !v); setCollapsed(false);}} className="min-h-[44px] px-2 rounded-lg border border-white/15 text-xs">{language === 'ru' ? 'Активный инструмент' : 'Active tool'}</button>
        <button type="button" data-art-collapse-toggle aria-expanded={!collapsed} onClick={() => setCollapsed(v => !v)} className="min-h-[44px] px-2 rounded-lg border border-white/15 text-xs">{language === 'ru' ? (collapsed ? 'Показать настройки' : 'Скрыть настройки') : (collapsed ? 'Show inspector' : 'Hide inspector')}</button>
      </div>
      <ArtToolRail language={language} active={active} onSelect={select}/>
      {help && <p data-art-help role="status" className="text-sm text-white/80 break-words">{current[language === 'ru' ? 3 : 4]}</p>}
    </div>
    {children}
  </div>;
}

export function ArtInspector({children}: React.PropsWithChildren) {
  return <section data-art-inspector aria-label="Art inspector" className="order-2 xl:col-span-5 space-y-4 min-w-0">{children}</section>;
}
export function ArtCanvasViewport({children}: React.PropsWithChildren) {
  return <section data-art-viewport aria-label="Art canvas and export" className="order-1 xl:col-span-7 space-y-4 min-w-0">{children}</section>;
}
