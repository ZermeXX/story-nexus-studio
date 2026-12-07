/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  Sparkles,
  RefreshCw,
  Mic,
  Film,
  ShieldAlert,
  Wand2,
  Copy,
  Check,
  Download,
  ArrowRight,
  Zap,
  Droplets,
  Gem,
  Clock,
  SlidersHorizontal,
  Volume2,
  Trash2,
  FileText,
  Layers,
  TrendingUp,
  Globe,
  Video,
  Upload,
  ListTree
} from 'lucide-react';
import type { NarrativeSceneItem } from './MontageCombineView';
import { AnimatedNumber, AnimatedDurationText } from './MotionMetrics';
import {
  VerbaLanguage,
  VerbaTone,
  VerbaRewriteMode,
  VerbaHookCard,
  VerbaScenePromptCard,
  VoiceoverCleanStats,
  CameraMovementVector,
  TimedDocumentChapter,
  analyzeVerbaTelemetry,
  buildXrayTokens,
  localRewriteScript,
  localGenerateHooks,
  localSliceToScenes,
  prepareVoiceoverScript,
  extractWordTokens,
  calculateSceneDurationFromWords,
  pickAntiRepeatCameraVectors,
  splitTextIntoTimedChapters,
  AI_CLICHE_RULES,
  WATER_BALLAST_RULES
} from '../utils/verbaFlowLinguistics';
import {
  V21_SUBTITLE_LANGUAGES,
  V21_SUBTITLE_LANG_LABELS,
  V21SubtitleLang,
  buildSidecarSrtForLanguage,
  sanitizeSlugForFilename
} from '../utils/manifestV21';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

type SubmoduleId = 'rewrite' | 'hooks' | 'voiceprep' | 'scenes' | 'xray';

interface VerbaFlowTextWorkbenchProps {
  sourceText: string;
  onSourceTextChange: (text: string) => void;
  onImportManifestJson?: (raw: Record<string, unknown>, fileName: string) => void;
  projectName?: string;
  narrativeScenes?: NarrativeSceneItem[];
  onUpdateSceneSubtitle?: (sceneIdx: number, lang: V21SubtitleLang, text: string) => void;
  strictSceneDurationLock?: boolean;
  onStrictSceneDurationLockChange?: (locked: boolean) => void;
  sidecarBurnInVideo?: boolean;
  onSidecarBurnInVideoChange?: (burnIn: boolean) => void;
  exportSeparateSrtFiles?: boolean;
  onExportSeparateSrtFilesChange?: (separate: boolean) => void;
  selectedSubtitleLanguages?: V21SubtitleLang[];
  onSelectedSubtitleLanguagesChange?: (langs: V21SubtitleLang[]) => void;
  onSendToVoiceStudio?: (voiceReadyText: string) => void;
  onSendScenesToTimeline: (scenes: NarrativeSceneItem[], fullScriptText: string) => void;
  onSendToYoutubeSeo: (fullScriptText: string, scenes: NarrativeSceneItem[]) => void;
  onSendChaptersToYoutubeSeo?: (
    chaptersTxt: string,
    chaptersCount: number,
    totalDurationFormatted: string
  ) => void;
  onNotify: (msg: string, type?: 'info' | 'error' | 'success') => void;
}

const TONE_OPTIONS: Array<{ id: VerbaTone; label: string }> = [
  { id: 'doc', label: '🎬 Документальный жанр' },
  { id: 'storyteller', label: '🎙️ Живой рассказчик' },
  { id: 'truecrime', label: '🕵️ Расследование / Тру-крайм' },
  { id: 'scipop', label: '🧠 Научпоп' },
  { id: 'dynamic', label: '🔥 Динамичный' },
  { id: 'neutral', label: '⚖️ Нейтральный' }
];

const MODE_OPTIONS: Array<{ id: VerbaRewriteMode; label: string; hint: string }> = [
  { id: 'humanize', label: 'Очеловечивание', hint: 'Ритм и живая речь' },
  { id: 'deep_rewrite', label: 'Глубокий рерайт 95%+', hint: 'Перестройка фраз' },
  { id: 'dry_water', label: 'Сушка воды', hint: 'Только факты и суть' },
  { id: 'gentle_edit', label: 'Бережная редактура', hint: 'Чистка клише и ё' }
];

const SUBMODULES: Array<{
  id: SubmoduleId;
  emoji: string;
  title: string;
  subtitle: string;
}> = [
  {
    id: 'rewrite',
    emoji: '🔄',
    title: 'Рерайтинг & Анти-ИИ',
    subtitle: 'Тональность, ритмика, факты'
  },
  {
    id: 'hooks',
    emoji: '🪝',
    title: 'YouTube-Хуки & Переделка',
    subtitle: '15-сек хук и пак из 5'
  },
  {
    id: 'voiceprep',
    emoji: '🎙️',
    title: 'Дикторский цех',
    subtitle: 'Числа прописью, «Ё», паузы'
  },
  {
    id: 'scenes',
    emoji: '🎬',
    title: 'Видео-промты по сценам',
    subtitle: 'Тайминг (words/2.2), камера, SFX'
  },
  {
    id: 'xray',
    emoji: '🛡️',
    title: 'Проверка (Цветовой рентген)',
    subtitle: 'Штампы, вода, повторы'
  }
];

const DEFAULT_DEMO_SAMPLE_RU =
  'В современном мире не секрет, что история альпийской метеостанции 1978 года играет ключевую роль в архивах. На сегодняшний день, как известно, персонал подписал неразглашение на 50 лет, и станцию закрыли за 24 ч. На самом деле, стоит отметить, что приборы на высоте 3.5 км продолжали передавать сигнал со скоростью 120 м/с ещё три недели. Таким образом, важно понимать, что официальная версия о лавине вызывает вопросы.';

const DEFAULT_DEMO_SAMPLE_EN =
  "In today's world it is no secret that the 1978 Alpine weather station incident plays a crucial role in declassified archives. As is well known, the crew signed a 50-year non-disclosure agreement and evacuated the outpost in 24 hrs. Basically, it is worth noting that instruments at 3.5 km altitude kept transmitting a 120 m/s signal for three full weeks. In conclusion, the official avalanche story leaves major questions.";

export const VerbaFlowTextWorkbench: React.FC<VerbaFlowTextWorkbenchProps> = ({
  sourceText,
  onSourceTextChange,
  onImportManifestJson,
  projectName = 'Aether_Production',
  narrativeScenes = [],
  onUpdateSceneSubtitle,
  strictSceneDurationLock = true,
  onStrictSceneDurationLockChange,
  sidecarBurnInVideo = false,
  onSidecarBurnInVideoChange,
  exportSeparateSrtFiles = true,
  onExportSeparateSrtFilesChange,
  selectedSubtitleLanguages,
  onSelectedSubtitleLanguagesChange,
  onSendToVoiceStudio,
  onSendScenesToTimeline,
  onSendToYoutubeSeo,
  onSendChaptersToYoutubeSeo,
  onNotify
}) => {
  const [activeSubmodule, setActiveSubmodule] = useState<SubmoduleId>('rewrite');
  const [outputLanguage, setOutputLanguage] = useState<VerbaLanguage>('ru');
  const [localSubtitleLangs, setLocalSubtitleLangs] = useState<V21SubtitleLang[]>(['EN', 'RU']);
  const [previewSrtLang, setPreviewSrtLang] = useState<V21SubtitleLang>('EN');
  const [localStrictLock, setLocalStrictLock] = useState<boolean>(strictSceneDurationLock);
  const [localBurnInVideo, setLocalBurnInVideo] = useState<boolean>(sidecarBurnInVideo);
  const [localExportSeparate, setLocalExportSeparate] = useState<boolean>(exportSeparateSrtFiles);

  const activeSubLangs = selectedSubtitleLanguages ?? localSubtitleLangs;
  const activeStrictLock = onStrictSceneDurationLockChange ? strictSceneDurationLock : localStrictLock;
  const activeBurnIn = onSidecarBurnInVideoChange ? sidecarBurnInVideo : localBurnInVideo;
  const activeExportSeparate = onExportSeparateSrtFilesChange ? exportSeparateSrtFiles : localExportSeparate;

  const toggleSubLang = (lang: V21SubtitleLang) => {
    const exists = activeSubLangs.includes(lang);
    const next = exists
      ? activeSubLangs.length > 1
        ? activeSubLangs.filter(l => l !== lang)
        : activeSubLangs
      : [...activeSubLangs, lang];
    if (onSelectedSubtitleLanguagesChange) {
      onSelectedSubtitleLanguagesChange(next);
    } else {
      setLocalSubtitleLangs(next);
    }
    if (!exists) {
      setPreviewSrtLang(lang);
    }
  };

  const handleDownloadSingleSidecarSrt = (lang: V21SubtitleLang) => {
    const slug = sanitizeSlugForFilename(projectName);
    const content = buildSidecarSrtForLanguage(narrativeScenes, lang);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}_${lang}.srt`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`📥 Субтитры ${slug}_${lang}.srt скачаны (${narrativeScenes.length} сцен)!`, 'success');
  };

  const handleDownloadAllSidecarSrt = () => {
    const slug = sanitizeSlugForFilename(projectName);
    activeSubLangs.forEach((lang, idx) => {
      window.setTimeout(() => {
        const content = buildSidecarSrtForLanguage(narrativeScenes, lang);
        const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${slug}_${lang}.srt`;
        a.click();
        URL.revokeObjectURL(url);
      }, idx * 140);
    });
    onNotify(
      `📦 Экспортировано ${activeSubLangs.length} отдельных .SRT файлов (${activeSubLangs.join(', ')})!`,
      'success'
    );
  };

  const [editorHistory, setEditorHistory] = useState<{past: string[]; present: string; future: string[]}>(() => ({past: [], present: sourceText, future: []}));
  const workingText = editorHistory.present;
  const editorHasUncommittedText = workingText !== sourceText;
  useEffect(() => {
    if (!editorHasUncommittedText) return;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warnBeforeUnload);
    return () => window.removeEventListener('beforeunload', warnBeforeUnload);
  }, [editorHasUncommittedText]);
  const downloadEditorRecovery = () => {
    const blob = new Blob([workingText], {type: 'text/plain;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = sanitizeSlugForFilename(projectName) + '_script_recovery.txt';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const [editorNarrationWpm, setEditorNarrationWpm] = useState(130);
  const [editorSelection, setEditorSelection] = useState({start: 0, end: 0});
  const selectedEditorText = workingText.slice(editorSelection.start, editorSelection.end);
  const selectedEditorWords = extractWordTokens(selectedEditorText).length;
  const selectedEditorSeconds = Math.round(selectedEditorWords * 60 / editorNarrationWpm);
  const updateEditorSelection = (field: HTMLTextAreaElement) => setEditorSelection({start: field.selectionStart, end: field.selectionEnd});
  useEffect(() => { setEditorSelection({start: 0, end: 0}); }, [sourceText, workingText]);
  const editorNarrationWords = extractWordTokens(workingText).length;
  const editorNarrationSeconds = Math.round(editorNarrationWords * 60 / editorNarrationWpm);
  const editorNarrationFormatted = [Math.floor(editorNarrationSeconds / 60), editorNarrationSeconds % 60].map(n => String(n).padStart(2, '0')).join(':');

  const setWorkingText = (value: string | ((previous: string) => string)) => {
    setEditorHistory(history => {
      const next = typeof value === 'function' ? value(history.present) : value;
      return next === history.present ? history : {past: [...history.past, history.present].slice(-30), present: next, future: []};
    });
  };
  const undoEditorChange = () => setEditorHistory(history => history.past.length ? {
    past: history.past.slice(0, -1), present: history.past[history.past.length - 1], future: [history.present, ...history.future]
  } : history);
  const redoEditorChange = () => setEditorHistory(history => history.future.length ? {
    past: [...history.past, history.present].slice(-30), present: history.future[0], future: history.future.slice(1)
  } : history);
  const [editorFocusMode, setEditorFocusMode] = useState(false);
  const editorFocusRef = useRef<HTMLDialogElement | null>(null);
  useEffect(() => {
    const dialog = editorFocusRef.current;
    if (editorFocusMode && dialog && !dialog.open) dialog.showModal();
    if (!editorFocusMode && dialog?.open) dialog.close();
  }, [editorFocusMode]);
  const [editorFind, setEditorFind] = useState('');
  const [editorReplacement, setEditorReplacement] = useState('');
  const editorResultRef = useRef<HTMLTextAreaElement | null>(null);
  const [editorTransferStatus, setEditorTransferStatus] = useState('');
  const importEditorFile = async (file: File) => {
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('Максимальный размер файла — 2 МБ');
      if (!/\.(txt|md|json)$/i.test(file.name)) throw new Error('Поддерживаются TXT, MD и JSON');
      const raw = new TextDecoder('utf-8', {fatal: true}).decode(await file.arrayBuffer());
      const parsed = /\.json$/i.test(file.name) ? JSON.parse(raw) : raw;
      const next = typeof parsed === 'string' ? parsed : parsed?.workingText;
      if (typeof next !== 'string' || !next.trim() || next.includes('\u0000')) throw new Error('Файл не содержит корректного сценария');
      if (!window.confirm('Заменить рабочий текст? Слов: ' + extractWordTokens(next).length)) return;
      setWorkingText(next);
      setEditorTransferStatus('Сценарий импортирован');
    } catch (error) {
      setEditorTransferStatus(error instanceof Error ? error.message : 'Ошибка импорта');
    }
  };
  const exportEditorFile = (format: 'txt' | 'md' | 'json', original = false) => {
    const value = original ? sourceText : workingText;
    const payload = format === 'json' ? JSON.stringify({version: 1, workingText: value, words: extractWordTokens(value).length, characters: Array.from(value).length, narrationWpm: editorNarrationWpm, estimatedSeconds: Math.round(extractWordTokens(value).length * 60 / editorNarrationWpm)}, null, 2) : value;
    const url = URL.createObjectURL(new Blob([payload], {type: format === 'json' ? 'application/json' : 'text/plain;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = sanitizeSlugForFilename(projectName) + (original ? '_source.' : '_script.') + format;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const editorMatchCount = editorFind ? workingText.split(editorFind).length - 1 : 0;
  const findNextEditorMatch = () => {
    const field = editorResultRef.current;
    if (!field || !editorFind) return;
    let index = workingText.indexOf(editorFind, field.selectionEnd);
    if (index < 0) index = workingText.indexOf(editorFind);
    if (index >= 0) {
      field.focus();
      field.setSelectionRange(index, index + editorFind.length);
      updateEditorSelection(field);
    }
  };


  useEffect(() => {
    setEditorHistory({past: [], present: sourceText, future: []});
    if (sourceText.trim()) {
      setSceneCards(localSliceToScenes(sourceText, tone, outputLanguage));
      setHookCards(localGenerateHooks(sourceText, tone, outputLanguage).hooks);
    }
  }, [sourceText]);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [lastEngineLabel, setLastEngineLabel] = useState<string>('Локальный движок готов');

  // 0. Загрузка документов (.pdf, .txt, .md) и авто-разбивка на главы
  const docFileInputRef = useRef<HTMLInputElement | null>(null);
  const [isReadingDocument, setIsReadingDocument] = useState<boolean>(false);
  const [loadedDocumentMeta, setLoadedDocumentMeta] = useState<{
    name: string;
    pages?: number;
  } | null>(null);
  const [documentChapters, setDocumentChapters] = useState<TimedDocumentChapter[]>([]);
  const [chaptersSummary, setChaptersSummary] = useState<{
    totalWords: number;
    totalDurationFormatted: string;
  } | null>(null);

  // 1. Настройки Рерайтинг & Анти-ИИ
  const [tone, setTone] = useState<VerbaTone>('doc');
  const [rewriteMode, setRewriteMode] = useState<VerbaRewriteMode>('humanize');
  const [preserveFacts, setPreserveFacts] = useState<boolean>(true);
  const [numbersToWords, setNumbersToWords] = useState<boolean>(false);

  // 2. Настройки Хуков
  const [hookGenerationMode, setHookGenerationMode] = useState<'single15' | 'pack5'>('pack5');
  const [hookCards, setHookCards] = useState<VerbaHookCard[]>(() =>
    localGenerateHooks(sourceText, 'doc', 'ru').hooks
  );
  const [appliedHookId, setAppliedHookId] = useState<string>('');

  // 3. Настройки Дикторского цеха
  const [stripAds, setStripAds] = useState<boolean>(true);
  const [stripTimecodes, setStripTimecodes] = useState<boolean>(true);
  const [stripStageNotes, setStripStageNotes] = useState<boolean>(true);
  const [voiceNumbersToWords, setVoiceNumbersToWords] = useState<boolean>(true);
  const [expandAbbr, setExpandAbbr] = useState<boolean>(true);
  const [restoreYo, setRestoreYo] = useState<boolean>(true);
  const [insertBreathingPauses, setInsertBreathingPauses] = useState<boolean>(true);
  const [voiceReadyText, setVoiceReadyText] = useState<string>('');
  const [voiceStats, setVoiceStats] = useState<VoiceoverCleanStats | null>(null);

  // 4. Видео-промты по сценам
  const [sceneCards, setSceneCards] = useState<VerbaScenePromptCard[]>(() =>
    localSliceToScenes(sourceText, 'doc', 'ru')
  );

  // 5. Цветовой рентген
  const [selectedXrayIndex, setSelectedXrayIndex] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<string>('');

  // Клиентский парсинг документов .pdf (pdfjs-dist) / .txt / .md
  const handleDocumentFileUpload = async (file: File) => {
    const lowerName = file.name.toLowerCase();
    const isJson = lowerName.endsWith('.json') || file.type === 'application/json';
    if (isJson) {
      try {
        const rawJsonText = await file.text();
        const parsed = JSON.parse(rawJsonText);
        if (!parsed || typeof parsed !== 'object') {
          onNotify('Некорректный JSON-файл сценария/манифеста.', 'error');
          return;
        }
        onImportManifestJson?.(parsed as Record<string, unknown>, file.name);
        setLoadedDocumentMeta({ name: file.name });
        setLastEngineLabel(`JSON-манифест загружен (${file.name})`);
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        onNotify(`Ошибка чтения JSON «${file.name}»: ${msg}`, 'error');
        return;
      }
    }

    const isPdf = lowerName.endsWith('.pdf') || file.type === 'application/pdf';
    const isText =
      lowerName.endsWith('.txt') ||
      lowerName.endsWith('.md') ||
      lowerName.endsWith('.markdown') ||
      file.type.startsWith('text/');

    if (!isPdf && !isText) {
      onNotify('Поддерживаются файлы .json, .txt, .md и .pdf!', 'error');
      return;
    }

    setIsReadingDocument(true);
    try {
      let extracted = '';
      let pagesCount: number | undefined;

      if (isPdf) {
        const buffer = await file.arrayBuffer();
        const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
        const pdfDoc = await loadingTask.promise;
        pagesCount = pdfDoc.numPages;

        const pageTexts: string[] = [];
        for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
          const page = await pdfDoc.getPage(pageNum);
          const textContent = await page.getTextContent();
          const linesMap = new Map<number, string[]>();

          for (const item of textContent.items) {
            if (!('str' in item) || !item.str) continue;
            const yCoord = Array.isArray(item.transform) ? Math.round(item.transform[5] / 4) * 4 : 0;
            const bucket = linesMap.get(yCoord) || [];
            bucket.push(item.str);
            linesMap.set(yCoord, bucket);
          }

          const sortedY = Array.from(linesMap.keys()).sort((a, b) => b - a);
          const pageLines = sortedY
            .map(y => (linesMap.get(y) || []).join(' ').replace(/\s{2,}/g, ' ').trim())
            .filter(Boolean);
          if (pageLines.length > 0) {
            pageTexts.push(pageLines.join('\n'));
          }
        }
        extracted = pageTexts.join('\n\n').trim();
      } else {
        extracted = (await file.text()).replace(/\r\n/g, '\n').trim();
      }

      if (!extracted) {
        onNotify(
          isPdf
            ? 'PDF загружен, но текстовый слой пуст (возможно, это скан без OCR).'
            : 'Файл документа пуст!',
          'error'
        );
        return;
      }

      onSourceTextChange(extracted);
      setWorkingText(extracted);
      setSceneCards(localSliceToScenes(extracted, tone, outputLanguage));
      setLoadedDocumentMeta({ name: file.name, pages: pagesCount });
      setDocumentChapters([]);
      setChaptersSummary(null);
      setLastEngineLabel(
        isPdf ? `PDF импортирован (${pagesCount} стр.)` : `Документ импортирован (${file.name})`
      );
      onNotify(
        isPdf
          ? `📄 PDF «${file.name}» (${pagesCount} стр., ${extractWordTokens(extracted).length} слов) загружен! Нажмите «📑 Разбить на главы и таймкоды».`
          : `📄 Файл «${file.name}» (${extractWordTokens(extracted).length} слов) загружен!`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      onNotify(`Не удалось прочитать документ «${file.name}»: ${msg}`, 'error');
    } finally {
      setIsReadingDocument(false);
    }
  };

  const handleSplitDocumentChapters = () => {
    const targetText = (sourceText || workingText).trim();
    if (!targetText) {
      onNotify('Сначала загрузите документ (.pdf, .txt, .md) или вставьте текст!', 'error');
      return;
    }

    const res = splitTextIntoTimedChapters(targetText, 130);
    if (res.chapters.length === 0) {
      onNotify('Недостаточно текста для выделения логических глав.', 'error');
      return;
    }

    setDocumentChapters(res.chapters);
    setChaptersSummary({
      totalWords: res.totalWords,
      totalDurationFormatted: res.totalDurationFormatted
    });
    onNotify(
      `📑 Разбито на ${res.chapters.length} глав • хронометраж ${res.totalDurationFormatted} (при темпе 130 слов/мин)!`,
      'success'
    );
  };

  const handleUpdateChapterTitle = (idx: number, nextTitle: string) => {
    setDocumentChapters(prev =>
      prev.map((ch, i) => (i === idx ? { ...ch, title: nextTitle } : ch))
    );
  };

  const chaptersOutputTxt = useMemo(
    () => documentChapters.map(ch => `${ch.timecode} ${ch.title.trim() || `Глава ${ch.index}`}`).join('\n'),
    [documentChapters]
  );

  const handleSendDocumentChaptersToSeo = () => {
    if (documentChapters.length === 0) return;
    const totalFmt = chaptersSummary?.totalDurationFormatted || '00:00';
    if (onSendChaptersToYoutubeSeo) {
      onSendChaptersToYoutubeSeo(chaptersOutputTxt, documentChapters.length, totalFmt);
    } else {
      const mapped = buildSyncedMontageScenes(workingText || sourceText);
      onSendToYoutubeSeo(workingText || sourceText, mapped);
    }
  };

  // Сквозные живые метрики (Telemetry Bar) — пересчет при каждом вводе
  const analyzedText =
    activeSubmodule === 'voiceprep' && voiceReadyText
      ? voiceReadyText
      : workingText || sourceText;

  const telemetry = useMemo(
    () => analyzeVerbaTelemetry(analyzedText, sourceText),
    [analyzedText, sourceText]
  );

  const xrayTokens = useMemo(
    () => buildXrayTokens(workingText || sourceText),
    [workingText, sourceText]
  );

  const copyWithFeedback = (val: string, id: string, message: string) => {
    navigator.clipboard.writeText(val);
    setCopiedId(id);
    onNotify(message, 'success');
    setTimeout(() => setCopiedId(''), 1800);
  };

  // Переключение выходного языка RU / EN (US Native)
  const handleSelectLanguage = (lang: VerbaLanguage) => {
    setOutputLanguage(lang);
    const base = (workingText || sourceText).trim();
    if (base) {
      const nextHooks = localGenerateHooks(base, tone, lang);
      setHookCards(nextHooks.hooks);
      const nextScenes = localSliceToScenes(base, tone, lang);
      setSceneCards(nextScenes);
      if (voiceReadyText) {
        const nextVoice = prepareVoiceoverScript(
          lang === 'en' ? nextHooks.rewrittenBody : base,
          {
            stripAds,
            stripTimecodes,
            stripStageNotes,
            numbersToWords: voiceNumbersToWords,
            expandAbbr,
            restoreYo: lang === 'ru' && restoreYo,
            insertBreathingPauses,
            language: lang
          }
        );
        setVoiceReadyText(nextVoice.text);
        setVoiceStats(nextVoice.stats);
      }
    }
    onNotify(
      lang === 'en'
        ? '🇺🇸 Выходной язык VerbaFlow: English (US Native) — хуки, рерайт и числа прописью на английском'
        : '🇷🇺 Выходной язык VerbaFlow: Русский — восстановление «Ё», русские числительные и штампы',
      'info'
    );
  };

  // ============================================================================
  // ВЫЗОВ GEMINI API (/api/gemini/verbaflow) + МГНОВЕННЫЙ ЛОКАЛЬНЫЙ FALLBACK
  // ============================================================================
  const handleRunRewrite = async () => {
    const input = sourceText.trim();
    if (!input) {
      onNotify('Введите исходный текст для переработки!', 'error');
      return;
    }

    setIsProcessing(true);
    try {
      const resp = await fetch('/api/gemini/verbaflow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'rewrite',
          text: input,
          tone,
          mode: rewriteMode,
          preserveFacts,
          numbersToWords,
          language: outputLanguage
        })
      });

      if (resp.ok) {
        const json = await resp.json();
        if (json.ok && json.data?.rewrittenText) {
          const out = String(json.data.rewrittenText).trim();
          setWorkingText(out);
          setLastEngineLabel(
            outputLanguage === 'en' ? 'Gemini API • US English' : 'Gemini API • RU'
          );
          onNotify(
            outputLanguage === 'en'
              ? 'Script rewritten in natural US English via Gemini API!'
              : 'Текст переработан через Gemini API с анти-ИИ ритмикой!',
            'success'
          );
          setIsProcessing(false);
          return;
        }
      }
    } catch {
      // Переходим на локальный лингвистический fallback
    }

    const fallbackOut = localRewriteScript(input, {
      tone,
      mode: rewriteMode,
      preserveFacts,
      numbersToWords,
      language: outputLanguage
    });
    setWorkingText(fallbackOut);
    setLastEngineLabel(
      outputLanguage === 'en'
        ? 'Локальный движок • US English'
        : 'Локальный лингвистический обработчик'
    );
    onNotify(
      outputLanguage === 'en'
        ? 'Сценарий переработан на естественном US English!'
        : 'Рерайт выполнен локальным лингвистическим движком VerbaFlow!',
      'success'
    );
    setIsProcessing(false);
  };

  const handleGenerateHooks = async () => {
    const input = (workingText || sourceText).trim();
    if (!input) {
      onNotify('Введите текст для генерации YouTube-хуков!', 'error');
      return;
    }

    setIsProcessing(true);
    try {
      const resp = await fetch('/api/gemini/verbaflow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'hooks',
          text: input,
          tone,
          hookStyle: hookGenerationMode,
          language: outputLanguage
        })
      });

      if (resp.ok) {
        const json = await resp.json();
        if (json.ok && Array.isArray(json.data?.hooks) && json.data.hooks.length > 0) {
          const mapped: VerbaHookCard[] = json.data.hooks.map(
            (h: Omit<VerbaHookCard, 'id'>, idx: number) => ({
              id: `gemini-hook-${idx}`,
              archetype: h.archetype || 'paradox',
              archetypeLabel: h.archetypeLabel || 'Hook',
              durationSec: Number(h.durationSec) || 14,
              visualCue: h.visualCue || '',
              hookText: h.hookText || ''
            })
          );
          setHookCards(mapped);
          if (json.data.rewrittenBody && hookGenerationMode === 'single15') {
            setWorkingText(String(json.data.rewrittenBody).trim());
          }
          setLastEngineLabel(
            outputLanguage === 'en' ? 'Gemini API • US English' : 'Gemini API • RU'
          );
          onNotify(
            outputLanguage === 'en'
              ? '5 US English YouTube hooks generated via Gemini!'
              : 'Пак YouTube-хуков сгенерирован через Gemini!',
            'success'
          );
          setIsProcessing(false);
          return;
        }
      }
    } catch {
      // Локальный fallback
    }

    const local = localGenerateHooks(input, tone, outputLanguage);
    setHookCards(local.hooks);
    if (hookGenerationMode === 'single15') {
      setWorkingText(`${local.hooks[0].hookText}\n\n${local.rewrittenBody}`);
    }
    setLastEngineLabel(
      outputLanguage === 'en'
        ? 'Локальный движок • US English'
        : 'Локальный лингвистический обработчик'
    );
    onNotify(
      outputLanguage === 'en'
        ? 'Сгенерированы 5 хуков на естественном US English!'
        : 'Хуки и структура удержания собраны локальным движком VerbaFlow!',
      'success'
    );
    setIsProcessing(false);
  };

  const handleApplyHookToText = (card: VerbaHookCard) => {
    const baseBody = (workingText || sourceText).trim();
    const cleanedBody = baseBody
      .replace(/^\[HOOK[^\]]*\]\n?[\s\S]*?\n\n/i, '')
      .trim();
    const nextCombined = `${card.hookText}\n\n${cleanedBody}`;
    setWorkingText(nextCombined);
    setAppliedHookId(card.id);
    onNotify(`Хук «${card.archetypeLabel}» применён к началу сценария!`, 'success');
  };

  const handleRunVoicePrep = () => {
    const rawBase = (workingText || sourceText).trim();
    if (!rawBase) {
      onNotify('Нет текста для подготовки к озвучке!', 'error');
      return;
    }
    const baseForLang =
      outputLanguage === 'en'
        ? localRewriteScript(rawBase, {
            tone,
            mode: 'humanize',
            preserveFacts: true,
            numbersToWords: false,
            language: 'en'
          })
        : rawBase;

    const { text, stats } = prepareVoiceoverScript(baseForLang, {
      stripAds,
      stripTimecodes,
      stripStageNotes,
      numbersToWords: voiceNumbersToWords,
      expandAbbr,
      restoreYo: outputLanguage === 'ru' && restoreYo,
      insertBreathingPauses,
      language: outputLanguage
    });
    setVoiceReadyText(text);
    setVoiceStats(stats);
    onNotify(
      outputLanguage === 'en'
        ? `US English Voiceover Script ready: ${stats.convertedNumbers} numbers spelled out (1978 → nineteen seventy-eight), ${stats.insertedBreathingPauses} breathing pauses!`
        : `Дикторский текст готов: чисел прописью ${stats.convertedNumbers}, букв «Ё» ${stats.restoredYo}, пауз дыхания ${stats.insertedBreathingPauses}!`,
      'success'
    );
  };

  const handleSliceScenes = async () => {
    const base = (workingText || sourceText).trim();
    if (!base) {
      onNotify('Введите сценарий для покадровой разбивки!', 'error');
      return;
    }

    setIsProcessing(true);
    try {
      const resp = await fetch('/api/gemini/verbaflow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'scenes',
          text: base,
          tone,
          language: outputLanguage
        })
      });

      if (resp.ok) {
        const json = await resp.json();
        if (json.ok && Array.isArray(json.data?.scenes) && json.data.scenes.length > 0) {
          const rawScenes = json.data.scenes as Array<Partial<VerbaScenePromptCard>>;
          const camVectors = pickAntiRepeatCameraVectors(rawScenes.length);
          let cursor = 0;
          const formatMMSS = (sec: number) => {
            const m = Math.floor(sec / 60);
            const s = Math.round(sec % 60);
            return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
          };

          let prevHistDate = '';
          let prevHistLoc = '';
          const normalized: VerbaScenePromptCard[] = rawScenes.map((sc, idx) => {
            const line = String(sc.scriptLine || '').trim();
            const wc = Math.max(1, extractWordTokens(line).length);
            const dur = calculateSceneDurationFromWords(wc);
            const startStr = formatMMSS(cursor);
            const endStr = formatMMSS(cursor + dur);
            cursor += dur;
            const cam = camVectors[idx];
            const rawDate = String(sc.historical_date || '').trim().slice(0, 26);
            const rawLoc = String(sc.historical_location || '').trim().slice(0, 36);
            const isRepeat =
              idx > 0 &&
              rawDate.toLowerCase() === prevHistDate.toLowerCase() &&
              rawLoc.toLowerCase() === prevHistLoc.toLowerCase();
            const finalDate = isRepeat ? '' : rawDate;
            const finalLoc = isRepeat ? '' : rawLoc;
            if (rawDate || rawLoc) {
              prevHistDate = rawDate;
              prevHistLoc = rawLoc;
            }
            return {
              sceneIndex: idx + 1,
              startTime: startStr,
              timecodeRange: `${startStr}–${endStr}`,
              durationSec: dur,
              wordCount: wc,
              cameraMove: cam,
              visualStyle: sc.visualStyle || 'Historical Oil Painting & Chiaroscuro',
              scriptLine: line,
              promptEn: String(sc.promptEn || ''),
              promptRu: String(sc.promptRu || ''),
              sfx: String(sc.sfx || ''),
              historical_date: finalDate,
              historical_location: finalLoc
            };
          });

          setSceneCards(normalized);
          setLastEngineLabel('Gemini API • Synced Timing');
          onNotify(
            `Сценарий разбит на ${normalized.length} сцен (тайминг words/2.2 сек + анти-повтор векторов камеры)!`,
            'success'
          );
          setIsProcessing(false);
          return;
        }
      }
    } catch {
      // Локальный fallback
    }

    const localScenes = localSliceToScenes(base, tone, outputLanguage);
    setSceneCards(localScenes);
    setLastEngineLabel('Локальный лингвистический обработчик');
    onNotify(
      `Сформировано ${localScenes.length} сцен (длительность пропорциональна числу слов: words / 2.2 сек, анти-повтор камеры)!`,
      'success'
    );
    setIsProcessing(false);
  };

  // Замена или удаление одного выделенного сегмента в X-Ray
  const handleReplaceXrayToken = (tokenIndex: number, replacement: string) => {
    const updatedTokens = xrayTokens.map((tok, idx) => {
      if (idx !== tokenIndex) return tok.text;
      if (!replacement) return '';
      const first = tok.text[0];
      if (first && first === first.toUpperCase() && first !== first.toLowerCase()) {
        return replacement[0].toUpperCase() + replacement.slice(1);
      }
      return replacement;
    });
    const nextText = updatedTokens
      .join('')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\s+([,.!?])/g, '$1')
      .replace(/^[,.\s]+/, '')
      .trim();
    setWorkingText(nextText);
    setSelectedXrayIndex(null);
    onNotify(
      replacement ? `Заменено на «${replacement}»` : 'Штамп удалён из текста',
      'success'
    );
  };

  const handleCleanAllXrayIssues = () => {
    let next = (workingText || sourceText).trim();
    for (const rule of AI_CLICHE_RULES) {
      const rep = rule.replacements.find(r => r !== '') || '';
      next = next.replace(rule.pattern, rep);
    }
    for (const rule of WATER_BALLAST_RULES) {
      next = next.replace(rule.pattern, '');
    }
    next = next.replace(/[ \t]{2,}/g, ' ').replace(/\s+([,.!?])/g, '$1').trim();
    setWorkingText(next);
    setSelectedXrayIndex(null);
    onNotify('Все обнаруженные ИИ-штампы и словесная вода очищены!', 'success');
  };

  // ============================================================================
  // СКВОЗНОЙ КОНВЕЙЕР В АКТУАЛЬНЫЕ ЦЕХА СТУДИИ AETHER COMBINE
  // ============================================================================
  const handleOpenInternalVoicePrep = () => {
    const base = (workingText || sourceText).trim();
    if (!base) {
      onNotify('Текст пуст — введите сценарий для подготовки к озвучке!', 'error');
      return;
    }
    const baseForLang =
      outputLanguage === 'en'
        ? localRewriteScript(base, {
            tone,
            mode: 'humanize',
            preserveFacts: true,
            numbersToWords: false,
            language: 'en'
          })
        : base;

    const prepared = prepareVoiceoverScript(baseForLang, {
      stripAds: true,
      stripTimecodes: true,
      stripStageNotes: true,
      numbersToWords: true,
      expandAbbr: true,
      restoreYo: outputLanguage === 'ru',
      insertBreathingPauses: true,
      language: outputLanguage
    });
    setVoiceReadyText(prepared.text);
    setVoiceStats(prepared.stats);
    setActiveSubmodule('voiceprep');
    onSendToVoiceStudio?.(prepared.text);
    onNotify(
      outputLanguage === 'en'
        ? '🎙️ Открыт подмодуль «Дикторский цех» (US English: числа и даты переведены в слова прописью + паузы дыхания)!'
        : '🎙️ Открыт подмодуль «Дикторский цех» (Числа прописью, «Ё» и паузы дыхания готовы)!',
      'success'
    );
  };

  const buildSyncedMontageScenes = (baseScript: string): NarrativeSceneItem[] => {
    const rawScenes =
      sceneCards.length > 0
        ? sceneCards
        : localSliceToScenes(baseScript, tone, outputLanguage);
    const antiRepeatVectors = pickAntiRepeatCameraVectors(rawScenes.length);

    let cursorSec = 0;
    const formatMMSS = (sec: number) => {
      const m = Math.floor(sec / 60);
      const s = Math.round(sec % 60);
      return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    };

    return rawScenes.map((sc, idx) => {
      const wc = Math.max(1, extractWordTokens(sc.scriptLine).length);
      const syncedDuration = calculateSceneDurationFromWords(wc);
      const startTime = formatMMSS(cursorSec);
      cursorSec += syncedDuration;
      const camMove: CameraMovementVector =
        idx > 0 && sc.cameraMove === antiRepeatVectors[idx - 1]
          ? antiRepeatVectors[idx]
          : sc.cameraMove || antiRepeatVectors[idx];

      const histDate = String(sc.historical_date || '').trim().slice(0, 26);
      const histLoc = String(sc.historical_location || '').trim().slice(0, 36);

      return {
        scene_index: idx + 1,
        scene_id: `SCENE_${String(idx + 1).padStart(3, '0')}`,
        title: sc.promptRu.slice(0, 64),
        file_name: '',
        start_time: startTime,
        duration: syncedDuration,
        camera_movement: camMove,
        visual_style: sc.visualStyle || 'Historical Oil Painting & Chiaroscuro',
        transition: {
          type: 'crossfade',
          duration_sec: 0.6
        },
        text_overlay: sc.scriptLine,
        ai_video_prompt: sc.promptEn.includes(camMove)
          ? sc.promptEn
          : `${sc.promptEn} [camera: ${camMove}]`,
        prompt_ru: sc.promptRu,
        sfx: sc.sfx,
        ...(histDate ? { historical_date: histDate } : {}),
        ...(histLoc ? { historical_location: histLoc } : {})
      };
    });
  };

  const handleTransferScenesToRenderTimeline = () => {
    const base = (workingText || sourceText).trim();
    if (!base) {
      onNotify('Сначала введите или сформируйте сценарий для разбивки на сцены!', 'error');
      return;
    }
    const mappedForMontage = buildSyncedMontageScenes(base);
    if (mappedForMontage.length === 0) {
      onNotify('Не удалось выделить сцены из текста!', 'error');
      return;
    }
    onSendScenesToTimeline(mappedForMontage, base);
  };

  const handleTransferToYoutubeSeo = () => {
    const base = (workingText || sourceText).trim();
    if (!base) {
      onNotify('Текст пуст — нечего передавать в YouTube SEO!', 'error');
      return;
    }
    const mappedForSeo = buildSyncedMontageScenes(base);
    onSendToYoutubeSeo(base, mappedForSeo);
  };

  const updateSceneCard = (idx: number, patch: Partial<VerbaScenePromptCard>) => {
    setSceneCards(prev =>
      prev.map((item, i) => (i === idx ? { ...item, ...patch } : item))
    );
  };

  const handleDownloadVoiceTxt = () => {
    const content =
      voiceReadyText ||
      prepareVoiceoverScript(workingText || sourceText, {
        language: outputLanguage
      }).text;
    if (!content.trim()) return;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download =
      outputLanguage === 'en'
        ? 'verbaflow_voiceover_us_en.txt'
        : 'verbaflow_voiceover_ru.txt';
    a.click();
    URL.revokeObjectURL(url);
    onNotify(
      `Файл ${
        outputLanguage === 'en'
          ? 'verbaflow_voiceover_us_en.txt'
          : 'verbaflow_voiceover_ru.txt'
      } скачан!`,
      'success'
    );
  };

  return (
    <div className="rounded-2xl bg-[#090D16]/90 backdrop-blur-xl border border-white/[0.08] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.85)] p-3.5 sm:p-6 space-y-5 sm:space-y-6">
      {/* ШАПКА ВКЛАДКИ + ПЕРЕКЛЮЧАТЕЛЬ ЯЗЫКА RU / EN (US) + КНОПКИ СКВОЗНОГО КОНВЕЙЕРА */}
      <div className="flex min-w-0 flex-col gap-4 rounded-xl border border-indigo-400/20 bg-gradient-to-br from-indigo-950/40 to-[#090D16] p-3 sm:p-5">
        <div className="min-w-0 space-y-1.5">
          <div className="text-[10px] font-bold uppercase tracking-widest text-indigo-300">Story Nexus Studio · V9</div>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-50 [text-wrap:balance]">
              Nexus Script
            </h2>

            {/* ПЕРЕКЛЮЧАТЕЛЬ ЯЗЫКА ГЕНЕРАЦИИ RU / EN (US NATIVE) */}
            <div
              role="group"
              aria-label="Выходной язык генерации VerbaFlow"
              className="inline-flex items-center rounded-xl bg-[#131B2E] p-1 border border-white/[0.08]"
            >
              <button
                type="button"
                onClick={() => handleSelectLanguage('ru')}
                className={`px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition flex items-center gap-1.5 ${
                  outputLanguage === 'ru'
                    ? 'bg-amber-500/20 text-amber-200 border border-amber-400/45 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <span>🇷🇺 Русский</span>
              </button>
              <button
                type="button"
                onClick={() => handleSelectLanguage('en')}
                className={`px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition flex items-center gap-1.5 ${
                  outputLanguage === 'en'
                    ? 'bg-sky-500/20 text-sky-200 border border-sky-400/45 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Globe className="w-3.5 h-3.5 text-sky-300" />
                <span>🇺🇸 English (US Native)</span>
              </button>
            </div>

            <span className="text-xs text-slate-400 font-medium">
              {lastEngineLabel}
            </span>
          </div>
          <p className="text-xs text-slate-400 max-w-3xl">
            {outputLanguage === 'en'
              ? 'Режим 🇺🇸 English (US Native): все хуки, рерайт сценария и Дикторский цех (1978 → nineteen seventy-eight) генерируют чистый английский текст под американскую озвучку'
              : 'Сквозная текстовая лаборатория: анти-ИИ ритмика, YouTube-хуки, дикторская нормализация, покадровые видео-промты (words / 2.2 сек) и цветовой рентген'}
          </p>
        </div>

        <button type="button" className="min-h-[44px] rounded-xl border border-cyan-400/45 bg-cyan-500/15 text-cyan-200 text-sm font-bold xl:hidden" onClick={() => setEditorFocusMode(true)}>{outputLanguage === 'en' ? 'Open text editor' : 'Открыть текстовый редактор'}</button>

        {/* БЫСТРЫЕ КНОПКИ СКВОЗНОГО КОНВЕЙЕРА AETHER COMBINE */}
        <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4 [&>button]:min-w-0 [&>button]:whitespace-normal [&>button]:text-left [&>button>span]:break-words">
          <motion.button
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.97 }}
            type="button"
            onClick={() => docFileInputRef.current?.click()}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/45 text-cyan-200 text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Upload className="w-4 h-4 shrink-0 text-cyan-300" />
            <span>📄 Загрузить сценарий (.txt / .md / .json)</span>
          </motion.button>
          <motion.button
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.97 }}
            type="button"
            onClick={handleOpenInternalVoicePrep}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#131B2E] hover:bg-[#19233b] border border-emerald-400/35 text-emerald-300 text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Mic className="w-4 h-4 shrink-0" />
            <span>🎙️ Результат → в Дикторский цех</span>
          </motion.button>

          <motion.button
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.97 }}
            type="button"
            onClick={handleTransferToYoutubeSeo}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#131B2E] hover:bg-[#19233b] border border-sky-400/35 text-sky-300 text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <TrendingUp className="w-4 h-4 shrink-0" />
            <span>📈 Сценарий → в YouTube SEO</span>
          </motion.button>

          <motion.button
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.97 }}
            type="button"
            onClick={handleTransferScenesToRenderTimeline}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 text-xs font-extrabold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer shadow-[0_8px_24px_-6px_rgba(245,158,11,0.45)]"
          >
            <Film className="w-4 h-4 shrink-0" />
            <span>🎬 Сцены → в Повествовательный монтаж</span>
          </motion.button>
        </div>
      </div>

      {/* СКВОЗНОЙ ЖИВОЙ ДАШБОРД МЕТРИК (TELEMETRY BAR) — 4 КАРТОЧКИ В РЕАЛЬНОМ ВРЕМЕНИ */}
      <details className="space-y-2 rounded-xl border border-indigo-400/20 p-2" aria-label="Nexus Script analytics">
      <summary className="cursor-pointer min-h-[44px] flex items-center text-sm font-semibold text-indigo-200">Аналитика сценария</summary>
      <p className="text-xs text-slate-400">Аналитика сценария · локальные эвристики, не проверка авторства или плагиата. Хронометраж приблизительный.</p>
      <div className="grid min-w-0 grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4 gap-2.5 sm:gap-3.5">
        {/* Карточка 1: Человечность (Анти-ИИ) */}
        <motion.div
          layout
          className="min-w-0 rounded-xl bg-[#131B2E]/90 border border-indigo-400/15 p-3 sm:p-4 flex flex-col justify-between gap-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              Ритмика текста (эвристика)
            </span>
            <span
              className={`text-lg font-mono font-extrabold tabular-nums ${
                telemetry.humanityScore >= 75
                  ? 'text-emerald-400'
                  : telemetry.humanityScore >= 50
                  ? 'text-amber-300'
                  : 'text-rose-400'
              }`}
            >
              <AnimatedNumber value={telemetry.humanityScore} suffix="%" />
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[#090D16] overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                telemetry.humanityScore >= 75
                  ? 'bg-emerald-400'
                  : telemetry.humanityScore >= 50
                  ? 'bg-amber-400'
                  : 'bg-rose-500'
              }`}
              style={{ width: `${telemetry.humanityScore}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400 font-mono tabular-nums">
            <span>Burstiness: <AnimatedNumber value={telemetry.burstinessPercent} suffix="%" /></span>
            <span aria-hidden="true">·</span>
            <span className={telemetry.totalClichesCount > 0 ? 'text-rose-300' : 'text-emerald-300'}>
              ИИ-штампов: <AnimatedNumber value={telemetry.totalClichesCount} />
            </span>
          </div>
        </motion.div>

        {/* Карточка 2: Без воды (Плотность) */}
        <motion.div
          layout
          className="min-w-0 rounded-xl bg-[#131B2E]/90 border border-indigo-400/15 p-3 sm:p-4 flex flex-col justify-between gap-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <Droplets className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              💧 Без воды (Плотность)
            </span>
            <span
              className={`text-lg font-mono font-extrabold tabular-nums ${
                telemetry.densityPercent >= 72
                  ? 'text-sky-300'
                  : telemetry.densityPercent >= 50
                  ? 'text-amber-300'
                  : 'text-rose-400'
              }`}
            >
              <AnimatedNumber value={telemetry.densityPercent} suffix="%" />
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[#090D16] overflow-hidden">
            <div
              className="h-full bg-sky-400 transition-all duration-300"
              style={{ width: `${telemetry.densityPercent}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400 font-mono tabular-nums">
            <span>Предложений: <AnimatedNumber value={telemetry.sentenceCount} /></span>
            <span aria-hidden="true">·</span>
            <span className={telemetry.totalWaterCount > 0 ? 'text-sky-300' : 'text-emerald-300'}>
              Балласт: <AnimatedNumber value={telemetry.totalWaterCount} />
            </span>
          </div>
        </motion.div>

        {/* Карточка 3: Уникальность */}
        <motion.div
          layout
          className="min-w-0 rounded-xl bg-[#131B2E]/90 border border-indigo-400/15 p-3 sm:p-4 flex flex-col justify-between gap-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <Gem className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              Лексическая новизна
            </span>
            <span
              className={`text-lg font-mono font-extrabold tabular-nums ${
                telemetry.uniquenessPercent >= 75
                  ? 'text-indigo-300'
                  : telemetry.uniquenessPercent >= 40
                  ? 'text-amber-300'
                  : 'text-slate-300'
              }`}
            >
              <AnimatedNumber value={telemetry.uniquenessPercent} suffix="%" />
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[#090D16] overflow-hidden">
            <div
              className="h-full bg-indigo-400 transition-all duration-300"
              style={{ width: `${telemetry.uniquenessPercent}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400 font-mono tabular-nums">
            <span>3-граммы: <AnimatedNumber value={100 - telemetry.shingleOverlapPercent} suffix="%" /> нов.</span>
            <span aria-hidden="true">·</span>
            <span>Лексика: <AnimatedNumber value={telemetry.lexicalDiversityPercent} suffix="%" /></span>
          </div>
        </motion.div>

        {/* Карточка 4: Объём и тайминг диктора (130 сл/мин) */}
        <motion.div
          layout
          className="min-w-0 rounded-xl bg-[#131B2E]/90 border border-indigo-400/15 p-3 sm:p-4 flex flex-col justify-between gap-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              Объём и тайминг
            </span>
            <span className="text-lg font-mono font-extrabold text-amber-300 tabular-nums">
              <AnimatedDurationText totalSeconds={telemetry.narrationSeconds} />
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-300 font-mono tabular-nums">
            <span>Слов: <AnimatedNumber value={telemetry.wordCount} /></span>
            <span className="text-slate-400">130 сл/мин (~2.2 сл/с)</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400 font-mono tabular-nums">
            <span className={telemetry.remainingDigitsCount > 0 ? 'text-amber-300' : 'text-emerald-300'}>
              Цифр: {telemetry.remainingDigitsCount}
            </span>
            <span aria-hidden="true">·</span>
            <span>Букв «Ё»: {telemetry.yoCount}</span>
            <span aria-hidden="true">·</span>
            <span>Повт.: {telemetry.repeatWordsCount}</span>
          </div>
        </motion.div>
      </div>
      </details>

      {/* ОСНОВНАЯ РАБОЧАЯ СЕТКА: ПЕРЕКЛЮЧАТЕЛЬ 5 ПОДМОДУЛЕЙ СЛЕВА + СЦЕНА МОДУЛЯ СПРАВА */}
      <div className="grid min-w-0 grid-cols-1 xl:grid-cols-12 gap-3 sm:gap-5 items-start">
        {/* ЛЕВЫЙ ПЕРЕКЛЮЧАТЕЛЬ ПОДМОДУЛЕЙ (горизонтальный свайп на <1024px, вертикальный на lg+) */}
        <aside className="xl:col-span-3 space-y-2.5 min-w-0">
          <div className="rounded-xl bg-[#131B2E]/75 border border-indigo-400/20 p-2 grid grid-cols-2 xl:grid-cols-1 gap-1.5" role="group" aria-label="Nexus Script tools">
            {SUBMODULES.map(mod => {
              const isActive = activeSubmodule === mod.id;
              return (
                <button
                  key={mod.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setActiveSubmodule(mod.id)}
                  className={`relative min-w-0 w-full min-h-[44px] text-left rounded-lg px-3 py-2.5 flex items-center lg:items-start gap-2.5 cursor-pointer transition-colors overflow-hidden ${
                    isActive
                      ? 'text-slate-50'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.03]'
                  }`}
                >
                  {isActive && (
                    <motion.div
                      layoutId="verbaFlowActiveSubmodule"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-gradient-to-r from-indigo-500/25 via-violet-500/10 to-transparent border border-indigo-400/40"
                    />
                  )}
                  <span className="relative z-10 text-base leading-none lg:mt-0.5 select-none">
                    {mod.emoji}
                  </span>
                  <div className="relative z-10 min-w-0">
                    <div className="text-xs font-bold leading-snug break-words">{mod.title}</div>
                    <div className="text-[11px] text-slate-400 truncate hidden lg:block">{mod.subtitle}</div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* БЫСТРЫЙ ПРЕСЕТ / ОЧИСТКА ИСХОДНИКА */}
          <div className="rounded-xl bg-[#131B2E]/60 border border-white/[0.08] p-3.5 space-y-2.5">
            <div className="text-xs font-semibold text-slate-300 flex items-center justify-between">
              <span>Быстрый тест текста</span>
              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                {telemetry.charCount} симв.
              </span>
            </div>
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const sample =
                    outputLanguage === 'en' ? DEFAULT_DEMO_SAMPLE_EN : DEFAULT_DEMO_SAMPLE_RU;
                  onSourceTextChange(sample);
                  setWorkingText(sample);
                  onNotify(
                    outputLanguage === 'en'
                      ? 'Loaded English sample with AI clichés, numbers (1978, 50, 24), and units!'
                      : 'Загружен текст со штампами, водой, цифрами и без «Ё» для проверки!',
                    'info'
                  );
                }}
                className="w-full px-3 py-2 rounded-lg bg-[#090D16] hover:bg-slate-900 border border-white/[0.08] text-xs text-amber-300 font-semibold text-left cursor-pointer transition"
              >
                {outputLanguage === 'en'
                  ? 'Load US English test draft'
                  : 'Загрузить текст с ИИ-штампами'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setWorkingText(sourceText);
                  onNotify('Рабочий текст сброшен к исходнику', 'info');
                }}
                className="w-full px-3 py-2 rounded-lg bg-[#090D16] hover:bg-slate-900 border border-white/[0.08] text-xs text-slate-300 font-medium text-left cursor-pointer transition"
              >
                Синхронизировать с исходником
              </button>
            </div>
          </div>
        </aside>

        {/* ПРАВАЯ РАБОЧАЯ ЗОНА АКТИВНОГО ПОДМОДУЛЯ */}
        <div className="min-w-0 xl:col-span-9 space-y-5">
          <AnimatePresence mode="wait">
            {/* =================================================================
                ПОДМОДУЛЬ 1: 🔄 РЕРАЙТИНГ & АНТИ-ИИ
               ================================================================= */}
            {activeSubmodule === 'rewrite' && (
              <motion.div
                key="rewrite"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
                className="space-y-4"
              >
                <div className="rounded-xl bg-[#131B2E]/80 border border-white/[0.08] p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
                    <div className="flex items-center gap-2">
                      <SlidersHorizontal className="w-4 h-4 text-amber-400" />
                      <h3 className="text-sm font-bold text-slate-100">
                        Параметры рерайтинга &amp; Анти-ИИ ({outputLanguage === 'en' ? '🇺🇸 US English Output' : '🇷🇺 Русский'})
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={handleRunRewrite}
                      disabled={isProcessing}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 hover:from-emerald-300 hover:to-cyan-300 text-slate-950 text-xs font-extrabold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      {isProcessing ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <Wand2 className="w-4 h-4" />
                      )}
                      <span>
                        {outputLanguage === 'en'
                          ? 'Переработать на US English'
                          : 'Переработать сценарий'}
                      </span>
                    </button>
                  </div>

                  {/* Тональность */}
                  <div className="space-y-1.5">
                    <span className="text-xs font-semibold text-slate-300 block">
                      Тональность повествования:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {TONE_OPTIONS.map(t => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setTone(t.id)}
                          className={`min-h-[40px] sm:min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer border transition ${
                            tone === t.id
                              ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                              : 'bg-[#090D16] border-white/[0.08] text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Режим */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {MODE_OPTIONS.map(m => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setRewriteMode(m.id)}
                        className={`p-2.5 rounded-xl border text-left cursor-pointer transition ${
                          rewriteMode === m.id
                            ? 'bg-indigo-500/15 border-indigo-400/50 text-slate-100'
                            : 'bg-[#090D16] border-white/[0.08] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <div className="text-xs font-bold">{m.label}</div>
                        <div className="text-[11px] text-slate-400">{m.hint}</div>
                      </button>
                    ))}
                  </div>

                  {/* Тумблеры */}
                  <div className="flex flex-wrap items-center gap-4 pt-1">
                    <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={preserveFacts}
                        onChange={e => setPreserveFacts(e.target.checked)}
                        className="accent-emerald-400 w-4 h-4"
                      />
                      <span>Сохранять 100% фактов (имена, даты, цифры контекста)</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={numbersToWords}
                        onChange={e => setNumbersToWords(e.target.checked)}
                        className="accent-amber-400 w-4 h-4"
                      />
                      <span>
                        {outputLanguage === 'en'
                          ? 'Переводить цифры в английские слова (1978 → nineteen seventy-eight)'
                          : 'Переводить цифры в слова прописью'}
                      </span>
                    </label>
                  </div>
                </div>

                {/* ПАНЕЛЬ ЗАГРУЗКИ ДОКУМЕНТОВ (PDF / TXT / MD) И АВТО-РАЗБИВКИ НА ГЛАВЫ */}
                <div className="rounded-xl bg-[#0b0f19]/90 border border-cyan-500/25 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={docFileInputRef}
                        type="file"
                        accept=".json,.pdf,.txt,.md,.markdown,application/json,application/pdf,text/plain,text/markdown"
                        className="hidden"
                        onChange={e => {
                          const f = e.target.files?.[0];
                          if (f) void handleDocumentFileUpload(f);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => docFileInputRef.current?.click()}
                        disabled={isReadingDocument}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/45 text-cyan-200 text-xs font-bold flex items-center gap-2 cursor-pointer transition disabled:opacity-60"
                      >
                        {isReadingDocument ? (
                          <RefreshCw className="w-4 h-4 animate-spin text-cyan-300" />
                        ) : (
                          <Upload className="w-4 h-4 text-cyan-300" />
                        )}
                        <span>
                          {isReadingDocument
                            ? 'Чтение документа...'
                            : '📄 Загрузить документ (.pdf, .txt, .md)'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={handleSplitDocumentChapters}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-200 text-xs font-bold flex items-center gap-2 cursor-pointer transition"
                      >
                        <ListTree className="w-4 h-4 text-amber-300" />
                        <span>📑 Разбить на главы и таймкоды</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums">
                      {loadedDocumentMeta && (
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/35 text-emerald-300">
                          {loadedDocumentMeta.name}
                          {loadedDocumentMeta.pages ? ` (${loadedDocumentMeta.pages} стр.)` : ''}
                        </span>
                      )}
                      <span className="text-slate-400">
                        Темп: <strong className="text-amber-300">130 слов/мин</strong>
                      </span>
                    </div>
                  </div>

                  {/* Интерактивный список глав и таймкодов */}
                  {documentChapters.length > 0 && (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                      className="rounded-xl bg-[#111827]/90 border border-amber-400/30 p-3.5 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-bold text-amber-300">
                            📑 Главы сценария ({documentChapters.length})
                          </span>
                          <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                            • {chaptersSummary?.totalWords || 0} слов •{' '}
                            <strong className="text-emerald-300">
                              {chaptersSummary?.totalDurationFormatted || '00:00'}
                            </strong>
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              copyWithFeedback(
                                chaptersOutputTxt,
                                'copy-chapters',
                                'Список глав с таймкодами скопирован!'
                              )
                            }
                            className="min-h-[40px] sm:min-h-[34px] px-2.5 py-1 rounded-lg bg-[#090D16] hover:bg-slate-900 border border-white/[0.1] text-[11px] text-slate-200 flex items-center gap-1 cursor-pointer"
                          >
                            {copiedId === 'copy-chapters' ? (
                              <Check className="w-3 h-3 text-emerald-400" />
                            ) : (
                              <Copy className="w-3 h-3 text-amber-300" />
                            )}
                            <span>Копировать</span>
                          </button>

                          <button
                            type="button"
                            onClick={handleSendDocumentChaptersToSeo}
                            className="min-h-[40px] sm:min-h-[34px] px-3 py-1.5 rounded-lg bg-gradient-to-r from-emerald-400 to-cyan-400 hover:from-emerald-300 hover:to-cyan-300 text-slate-950 text-[11px] font-extrabold flex items-center gap-1.5 cursor-pointer transition"
                          >
                            <TrendingUp className="w-3.5 h-3.5" />
                            <span>В output_chapters.txt (YouTube SEO) →</span>
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5 max-h-56 overflow-y-auto custom-scrollbar pr-1">
                        {documentChapters.map((ch, idx) => (
                          <div
                            key={`doc-ch-${ch.index}`}
                            className="flex flex-wrap sm:flex-nowrap items-center gap-2 bg-[#090D16]/90 border border-white/[0.06] rounded-lg px-2.5 py-1.5 text-xs"
                          >
                            <span className="font-mono font-bold text-amber-300 bg-amber-500/15 border border-amber-400/30 px-2 py-0.5 rounded tabular-nums shrink-0">
                              {ch.timecode}
                            </span>
                            <input
                              type="text"
                              value={ch.title}
                              onChange={e => handleUpdateChapterTitle(idx, e.target.value)}
                              className="flex-1 min-w-[120px] bg-transparent border border-transparent focus:border-cyan-400/50 rounded px-1.5 py-0.5 text-xs font-semibold text-slate-100 outline-none"
                            />
                            <span className="text-[10px] font-mono text-slate-400 tabular-nums shrink-0">
                              {ch.wordCount} сл. • ~{ch.durationSec}с
                            </span>
                          </div>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </div>

                {/* ДВУХКОЛОНОЧНЫЙ РЕДАКТОР: ИСХОДНИК / РЕЗУЛЬТАТ */}
                <div className="grid min-w-0 grid-cols-1 lg:grid-cols-2 items-start gap-3 sm:gap-4">
                  <div className="min-w-0 rounded-xl bg-[#131B2E]/70 border border-white/[0.08] p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-200">
                        Исходный текст / Черновик (RU или EN)
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          onSourceTextChange('');
                          setLoadedDocumentMeta(null);
                          setDocumentChapters([]);
                          setChaptersSummary(null);
                        }}
                        className="text-xs text-slate-400 hover:text-rose-300 cursor-pointer shrink-0 whitespace-nowrap min-h-[44px] px-2"
                      >
                        Очистить
                      </button>
                    </div>
                    <textarea
                      rows={12}
                      aria-label="Nexus Script source text"
                      value={sourceText}
                      onChange={e => onSourceTextChange(e.target.value)}
                      spellCheck={true}
                      placeholder="Загрузите документ (.pdf, .txt, .md) кнопкой выше или вставьте длинный текст сценария..."
                      className="block w-full min-w-0 resize-y bg-[#090D16] border border-white/[0.08] focus:border-amber-400/60 rounded-xl p-3.5 text-sm text-slate-100 leading-relaxed outline-none custom-scrollbar"
                    />
                  </div>

                  <div className="min-w-0 rounded-xl bg-[#131B2E]/70 border border-emerald-400/25 p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-emerald-300">
                        Готовый результат ({outputLanguage === 'en' ? '🇺🇸 US English' : '🇷🇺 Русский'})
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          copyWithFeedback(workingText, 'copy-res', 'Результат скопирован!')
                        }
                        className="px-2.5 py-1 rounded-lg bg-[#090D16] hover:bg-slate-900 border border-white/[0.08] text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap min-h-[44px]"
                      >
                        {copiedId === 'copy-res' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-amber-400" />
                        )}
                        <span>Копировать</span>
                      </button>
                    </div>
                    <textarea
                      ref={editorResultRef}
                      rows={12}
                      aria-label="Nexus Script working text"
                      onSelect={e => updateEditorSelection(e.currentTarget)}
                      value={workingText}
                      onChange={e => setWorkingText(e.target.value)}
                      spellCheck={true}
                      placeholder="Здесь появится переработанный сценарий..."
                      className="block w-full min-w-0 resize-y bg-[#090D16] border border-white/[0.08] focus:border-emerald-400/60 rounded-xl p-3.5 text-sm text-slate-100 leading-relaxed outline-none custom-scrollbar"
                    />
                    <details className="rounded-lg border border-indigo-400/20 p-2">
                      <summary className="cursor-pointer text-sm text-indigo-200">Импорт, экспорт и хронометраж</summary>
                    <div role="group" aria-label="Nexus Script import export" className="flex w-full min-w-0 flex-wrap items-center gap-2 rounded-lg border border-indigo-400/20 p-2">
                      <label className="block w-full min-w-0 text-xs text-slate-300">Импорт TXT / MD / JSON
                        <input aria-label="Import working script" type="file" accept=".txt,.md,.json" className="block w-full min-w-0 max-w-full text-xs" onChange={e => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (file) void importEditorFile(file); }} />
                      </label>
                      {(['txt', 'md', 'json'] as const).map(format => <button key={format} type="button" onClick={() => exportEditorFile(format)} className="min-h-[44px] rounded border border-indigo-400/30 px-3 text-xs">Экспорт {format.toUpperCase()}</button>)}
                      <button type="button" onClick={() => exportEditorFile('txt', true)} className="min-h-[44px] rounded border border-indigo-400/30 px-3 text-xs">Исходник TXT</button>
                      <span role="status" className="text-xs text-slate-300">{editorTransferStatus}</span>
                    </div>
                    <div role="group" aria-label="Nexus Script recovery controls" className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-400/20 p-2">
                      <span className="text-xs text-amber-200">{editorHasUncommittedText ? 'Рабочий текст отличается от исходного' : 'Рабочий текст совпадает с исходным'}</span>
                      <button type="button" disabled={!workingText} onClick={downloadEditorRecovery} className="min-h-[44px] rounded border border-amber-400/30 px-3 text-xs text-amber-200 disabled:opacity-40">Скачать резервный текст</button>
                      <button type="button" disabled={!editorHasUncommittedText} onClick={() => { if (window.confirm('Заменить исходный сценарий рабочим текстом?')) onSourceTextChange(workingText); }} className="min-h-[44px] rounded border border-amber-400/30 px-3 text-xs text-amber-200 disabled:opacity-40">Применить к исходнику</button>
                    </div>
                    <div role="status" aria-label="Nexus Script selection analytics" className="flex flex-wrap gap-2 text-xs text-slate-300">
                      <span>Выделено: {selectedEditorWords} слов</span>
                      <span>{Array.from(selectedEditorText).length} симв.</span>
                      <span>~{Math.floor(selectedEditorSeconds / 60)}:{String(selectedEditorSeconds % 60).padStart(2, '0')}</span>
                    </div>
                    <div role="group" aria-label="Nexus Script narration estimate" className="min-w-0 rounded-lg border border-indigo-400/20 p-2 space-y-2">
                      <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-300">
                        <label htmlFor="nexus-editor-wpm">Темп диктора: {editorNarrationWpm} слов/мин</label>
                        <span aria-live="polite">~{editorNarrationFormatted} · {editorNarrationWords} слов</span>
                      </div>
                      <input id="nexus-editor-wpm" aria-label="Narration words per minute" type="range" min={80} max={200} step={5} value={editorNarrationWpm} onChange={e => setEditorNarrationWpm(Number(e.target.value))} className="w-full accent-indigo-400" />
                      <div className="flex flex-wrap gap-2">
                        {[100, 130, 160].map(wpm => <button key={wpm} type="button" aria-pressed={editorNarrationWpm === wpm} onClick={() => setEditorNarrationWpm(wpm)} className="min-h-[44px] rounded border border-indigo-400/30 px-3 text-xs text-indigo-200">{wpm}</button>)}
                      </div>
                      <p className="text-xs text-slate-400">Оценка рабочего текста без пауз; не изменяет длительность сцен или настройки озвучки.</p>
                    </div>
                    </details>
                    <button type="button" onClick={() => setEditorFocusMode(true)} className="min-h-[44px] rounded border border-indigo-400/30 px-3 text-xs text-indigo-200">Полноэкранный редактор</button>
                    <dialog ref={editorFocusRef} aria-label="Nexus Script focus editor" onClose={() => setEditorFocusMode(false)} className="fixed inset-0 m-auto h-[95dvh] w-[96vw] max-w-none max-h-none rounded-xl border border-indigo-400/30 bg-[#090D16] p-3 text-slate-100 backdrop:bg-black/80">
                      <div className="flex h-full min-h-0 flex-col gap-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h2 className="text-sm font-bold">Nexus Script — Полноэкранный редактор</h2>
                          <div className="flex flex-wrap gap-2">
                            <button type="button" disabled={!editorHistory.past.length} onClick={undoEditorChange} className="min-h-[44px] px-3 disabled:opacity-40">Отменить</button>
                            <button type="button" disabled={!editorHistory.future.length} onClick={redoEditorChange} className="min-h-[44px] px-3 disabled:opacity-40">Повторить</button>
                            <button type="button" onClick={() => setEditorFocusMode(false)} className="min-h-[44px] rounded border border-indigo-400/30 px-3">Закрыть</button>
                          </div>
                        </div>
                        <div role="status" className="text-xs text-slate-300">Выделено: {selectedEditorWords} слов · {Array.from(selectedEditorText).length} симв. · ~{selectedEditorSeconds} сек</div>
                        <textarea aria-label="Nexus Script focus working text" onSelect={e => updateEditorSelection(e.currentTarget)} value={workingText} onChange={e => setWorkingText(e.target.value)} className="min-h-0 w-full flex-1 resize-none rounded-lg border border-white/10 bg-[#131B2E] p-4 text-base leading-relaxed outline-none" />
                      </div>
                    </dialog>
                    <div role="group" aria-label="Nexus Script editor history" className="flex flex-wrap gap-2">
                      <button type="button" aria-label="Undo working text" disabled={!editorHistory.past.length} onClick={undoEditorChange} className="min-h-[44px] rounded border border-indigo-400/30 px-3 text-xs text-indigo-200 disabled:opacity-40">↶ Отменить</button>
                      <button type="button" aria-label="Redo working text" disabled={!editorHistory.future.length} onClick={redoEditorChange} className="min-h-[44px] rounded border border-indigo-400/30 px-3 text-xs text-indigo-200 disabled:opacity-40">↷ Повторить</button>
                    </div>
                    <details className="rounded-lg border border-indigo-400/20 p-2">
                      <summary className="cursor-pointer min-h-[44px] flex items-center text-xs text-indigo-200">Поиск и замена</summary>
                    <div role="group" aria-label="Nexus Script find and replace" className="grid min-w-0 gap-2 rounded-lg border border-indigo-400/20 p-2">
                      <input aria-label="Find in working text" value={editorFind} onChange={e => setEditorFind(e.target.value)} placeholder="Найти текст" className="min-w-0 w-full rounded bg-[#090D16] p-2 text-sm text-slate-100" />
                      <input aria-label="Replacement text" value={editorReplacement} onChange={e => setEditorReplacement(e.target.value)} placeholder="Заменить на" className="min-w-0 w-full rounded bg-[#090D16] p-2 text-sm text-slate-100" />
                      <div className="flex flex-wrap items-center gap-2">
                        <span role="status" className="text-xs text-slate-300">Совпадений: {editorMatchCount}</span>
                        <button type="button" disabled={!editorMatchCount} onClick={findNextEditorMatch} className="min-h-[44px] rounded border border-indigo-400/30 px-3 text-xs text-indigo-200 disabled:opacity-40">Найти далее</button>
                        <button type="button" disabled={!editorMatchCount} onClick={() => { if (editorFind && window.confirm('Заменить все совпадения в рабочем тексте?')) setWorkingText(text => text.split(editorFind).join(editorReplacement)); }} className="min-h-[44px] rounded border border-indigo-400/30 px-3 text-xs text-indigo-200 disabled:opacity-40">Заменить всё</button>
                      </div>
                    </div>
                    </details>

                  </div>
                </div>
              </motion.div>
            )}

            {/* =================================================================
                ПОДМОДУЛЬ 2: 🪝 YOUTUBE-ХУКИ & ПЕРЕДЕЛКА
               ================================================================= */}
            {activeSubmodule === 'hooks' && (
              <motion.div
                key="hooks"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
                className="space-y-4"
              >
                <div className="rounded-xl bg-[#131B2E]/80 border border-white/[0.08] p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 bg-[#090D16] p-1 rounded-xl border border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => setHookGenerationMode('single15')}
                      className={`min-h-[40px] sm:min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition ${
                        hookGenerationMode === 'single15'
                          ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      15-сек хук-загадка + переделка
                    </button>
                    <button
                      type="button"
                      onClick={() => setHookGenerationMode('pack5')}
                      className={`min-h-[40px] sm:min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition ${
                        hookGenerationMode === 'pack5'
                          ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Пак из 5 вариантов хука ({outputLanguage === 'en' ? 'US EN' : 'RU'})
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleGenerateHooks}
                    disabled={isProcessing}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 text-xs font-extrabold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    {isProcessing ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    <span>
                      {outputLanguage === 'en'
                        ? 'Generate 5 Hooks (US English)'
                        : 'Сгенерировать хуки'}
                    </span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {hookCards.map(card => {
                    const isApplied = appliedHookId === card.id;
                    return (
                      <div
                        key={card.id}
                        className={`rounded-xl bg-[#131B2E]/85 border p-4 flex flex-col justify-between gap-3 transition ${
                          isApplied
                            ? 'border-emerald-400/50 bg-emerald-950/15'
                            : 'border-white/[0.08]'
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-amber-300">
                              {card.archetypeLabel}
                            </span>
                            <span className="font-mono tabular-nums text-slate-400">
                              ~{card.durationSec} сек
                            </span>
                          </div>
                          <p className="text-sm text-slate-100 leading-relaxed">
                            {card.hookText}
                          </p>
                          {card.visualCue && (
                            <p className="text-xs text-slate-400">
                              Кадр: {card.visualCue}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                          <button
                            type="button"
                            onClick={() =>
                              copyWithFeedback(card.hookText, card.id, 'Хук скопирован!')
                            }
                            className="text-xs text-slate-400 hover:text-slate-200 flex items-center gap-1 cursor-pointer"
                          >
                            {copiedId === card.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>Копировать</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleApplyHookToText(card)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition ${
                              isApplied
                                ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-300'
                                : 'bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200'
                            }`}
                          >
                            {isApplied ? 'Применён к тексту ✓' : 'Применить этот хук к тексту'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Текущий сценарий с применённым хуком */}
                <div className="rounded-xl bg-[#131B2E]/70 border border-white/[0.08] p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-200">
                      Итоговый сценарий с активным хуком
                    </span>
                    <span className="text-xs font-mono tabular-nums text-slate-400">
                      {telemetry.wordCount} слов · {telemetry.narrationFormatted}
                    </span>
                  </div>
                  <textarea
                    rows={6}
                    value={workingText}
                    onChange={e => setWorkingText(e.target.value)}
                    className="w-full bg-[#090D16] border border-white/[0.08] rounded-xl p-3 text-sm text-slate-100 leading-relaxed outline-none custom-scrollbar"
                  />
                </div>
              </motion.div>
            )}

            {/* =================================================================
                ПОДМОДУЛЬ 3: 🎙️ ДИКТОРСКИЙ ЦЕХ (RU & US ENGLISH VOICEOVER)
               ================================================================= */}
            {activeSubmodule === 'voiceprep' && (
              <motion.div
                key="voiceprep"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
                className="space-y-4"
              >
                <div className="rounded-xl bg-[#131B2E]/80 border border-white/[0.08] p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
                    <div>
                      <h3 className="text-sm font-bold text-slate-100">
                        Очистка и нормализация под озвучку ({outputLanguage === 'en' ? '🇺🇸 English US Voiceover' : '🇷🇺 Русский диктор'})
                      </h3>
                      <p className="text-xs text-slate-400">
                        {outputLanguage === 'en'
                          ? 'Удаление рекламы и таймкодов, 1978 → nineteen seventy-eight, разворот km/m/s и расстановка дыхательных пауз [pause 1.2s]'
                          : 'Удаление рекламы и таймкодов, 1978 → тысяча девятьсот семьдесят восьмого, разворот сокращений, «Ё» и паузы дыхания'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleRunVoicePrep}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 text-xs font-extrabold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Mic className="w-4 h-4" />
                      <span>
                        {outputLanguage === 'en'
                          ? 'Prepare US English Voiceover'
                          : 'Подготовить текст для диктора'}
                      </span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                    {[
                      { label: 'Удалить рекламу и спонсоров', checked: stripAds, set: setStripAds },
                      { label: 'Удалить таймкоды [00:15]', checked: stripTimecodes, set: setStripTimecodes },
                      { label: 'Удалить ремарки [Кадр: ...]', checked: stripStageNotes, set: setStripStageNotes },
                      {
                        label:
                          outputLanguage === 'en'
                            ? 'Числа и годы в слова (1978 → nineteen seventy-eight)'
                            : 'Числа, даты и % прописью',
                        checked: voiceNumbersToWords,
                        set: setVoiceNumbersToWords
                      },
                      {
                        label:
                          outputLanguage === 'en'
                            ? 'Развернуть km, m/s, hrs, e.g.'
                            : 'Развернуть км, г., м/с, тыс.',
                        checked: expandAbbr,
                        set: setExpandAbbr
                      },
                      outputLanguage === 'en'
                        ? {
                            label: 'Расставить паузы дыхания [pause 1.2s]',
                            checked: insertBreathingPauses,
                            set: setInsertBreathingPauses
                          }
                        : {
                            label: 'Восстановить букву «Ё»',
                            checked: restoreYo,
                            set: setRestoreYo
                          }
                    ].map(opt => (
                      <label
                        key={opt.label}
                        className="flex items-center gap-2 rounded-lg bg-[#090D16] border border-white/[0.08] px-3 py-2 text-slate-200 cursor-pointer select-none"
                      >
                        <input
                          type="checkbox"
                          checked={opt.checked}
                          onChange={e => opt.set(e.target.checked)}
                          className="accent-emerald-400 w-4 h-4 shrink-0"
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>

                  {voiceStats && (
                    <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-emerald-300 bg-emerald-950/20 border border-emerald-500/30 rounded-lg px-3.5 py-2">
                      <span>Чисел прописью: {voiceStats.convertedNumbers}</span>
                      <span aria-hidden="true">·</span>
                      <span>Сокращений: {voiceStats.expandedAbbreviations}</span>
                      <span aria-hidden="true">·</span>
                      <span>Пауз дыхания: {voiceStats.insertedBreathingPauses}</span>
                      {outputLanguage === 'ru' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Букв «Ё»: {voiceStats.restoredYo}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>
                        Удалено мусора: {voiceStats.removedAds + voiceStats.removedTimecodes + voiceStats.removedStageNotes}
                      </span>
                    </div>
                  )}
                </div>

                <div className="rounded-xl bg-[#131B2E]/70 border border-emerald-400/25 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                      <FileText className="w-4 h-4" />
                      Готовый дикторский сценарий ({outputLanguage === 'en' ? 'US English Native' : 'Русский'})
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          copyWithFeedback(
                            voiceReadyText || workingText,
                            'voice-copy',
                            'Дикторский текст скопирован!'
                          )
                        }
                        className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#090D16] border border-white/[0.08] text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedId === 'voice-copy' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-amber-400" />
                        )}
                        <span>Копировать</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadVoiceTxt}
                        className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#090D16] border border-white/[0.08] text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Скачать .txt</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleTransferScenesToRenderTimeline}
                        className="min-h-[40px] px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-xs font-bold text-emerald-300 flex items-center gap-1.5 cursor-pointer"
                      >
                        <span>Синхронизировать с Монтажом</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={12}
                    value={voiceReadyText || workingText}
                    onChange={e => setVoiceReadyText(e.target.value)}
                    placeholder="Нажмите «Подготовить текст для диктора», чтобы развернуть все цифры и даты в слова прописью..."
                    className="w-full bg-[#090D16] border border-white/[0.08] rounded-xl p-3.5 text-sm font-mono text-emerald-100 leading-relaxed outline-none custom-scrollbar"
                  />
                </div>
              </motion.div>
            )}

            {/* =================================================================
                ПОДМОДУЛЬ 4: 🎬 ВИДЕО-ПРОМТЫ ПО СЦЕНАМ (АВТО-ТАЙМИНГ WORDS/2.2 + АНТИ-ПОВТОР КАМЕРЫ)
               ================================================================= */}
            {activeSubmodule === 'scenes' && (
              <motion.div
                key="scenes"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
                className="space-y-4"
              >
                <div className="rounded-xl bg-[#131B2E]/80 border border-white/[0.08] p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-100">
                      Покадровая разбивка на сцены и видео-промты ({sceneCards.length})
                    </h3>
                    <p className="text-xs text-slate-400">
                      Авто-расчёт <code className="text-emerald-300 font-mono">duration = words / 2.2 сек</code> под темп диктора и чередование векторов камеры (<code className="text-amber-300 font-mono">zoom_in / zoom_out / pan_left / pan_right</code> без повторов)
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSliceScenes}
                      disabled={isProcessing}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-[#090D16] hover:bg-slate-900 border border-indigo-400/40 text-indigo-200 text-xs font-bold flex items-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-60"
                    >
                      {isProcessing ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <Layers className="w-4 h-4" />
                      )}
                      <span>Разбить текст на сцены</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleTransferScenesToRenderTimeline}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 text-xs font-extrabold flex items-center gap-2 whitespace-nowrap cursor-pointer"
                    >
                      <Film className="w-4 h-4" />
                      <span>Отправить в Повествовательный монтаж</span>
                    </button>
                  </div>
                </div>

                {sceneCards.length === 0 ? (
                  <div className="rounded-xl bg-[#131B2E]/60 border border-white/[0.08] p-8 text-center space-y-3">
                    <p className="text-sm text-slate-300">
                      Сцены ещё не сформированы. Нажмите «Разбить текст на сцены».
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3 max-h-[600px] overflow-y-auto custom-scrollbar pr-1">
                    {sceneCards.map((sc, idx) => (
                      <div
                        key={`scene-card-${sc.sceneIndex}`}
                        className="rounded-xl bg-[#131B2E]/85 border border-white/[0.08] p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-2">
                          <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono tabular-nums">
                            <span className="font-bold text-amber-300">
                              Сцена #{sc.sceneIndex}
                            </span>
                            <span className="text-slate-500">·</span>
                            <span className="text-sky-300">{sc.timecodeRange}</span>
                            <span className="text-slate-500">·</span>
                            <span className="text-slate-400">{sc.wordCount || extractWordTokens(sc.scriptLine).length} сл.</span>
                            <span className="text-slate-500">·</span>
                            <label className="flex items-center gap-1 text-slate-300">
                              <span>Длит.:</span>
                              <input
                                type="number"
                                min={2}
                                max={30}
                                step={0.5}
                                value={sc.durationSec}
                                onChange={e =>
                                  updateSceneCard(idx, {
                                    durationSec: Math.max(2, Number(e.target.value) || 5)
                                  })
                                }
                                className="w-14 bg-[#090D16] border border-white/[0.1] rounded px-1.5 py-0.5 text-center text-emerald-300 font-bold outline-none"
                              />
                              <span>с</span>
                            </label>
                            <span className="text-slate-500">·</span>
                            <span className="inline-flex items-center gap-1 text-indigo-300 bg-indigo-500/15 border border-indigo-400/30 px-2 py-0.5 rounded">
                              <Video className="w-3 h-3" />
                              {sc.cameraMove || 'zoom_in'}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              copyWithFeedback(
                                sc.promptEn,
                                `sc-${sc.sceneIndex}`,
                                `promptEn сцены #${sc.sceneIndex} скопирован!`
                              )
                            }
                            className="text-xs text-amber-300 hover:text-amber-200 flex items-center gap-1 cursor-pointer"
                          >
                            {copiedId === `sc-${sc.sceneIndex}` ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>Копировать promptEn</span>
                          </button>
                        </div>

                        <p className="text-sm text-slate-100 font-medium leading-relaxed">
                          «{sc.scriptLine}»
                        </p>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                          <div className="space-y-1">
                            <span className="text-[11px] font-semibold text-emerald-300 block">
                              promptEn (Kling / Veo / Sora)
                            </span>
                            <textarea
                              rows={3}
                              value={sc.promptEn}
                              onChange={e => updateSceneCard(idx, { promptEn: e.target.value })}
                              className="w-full bg-[#090D16] border border-white/[0.08] rounded-lg p-2.5 font-mono text-xs text-emerald-200 outline-none focus:border-emerald-400/50"
                            />
                          </div>
                          <div className="space-y-2">
                            <div>
                              <span className="text-[11px] font-semibold text-sky-300 block mb-1">
                                promptRu (Визуальное описание)
                              </span>
                              <input
                                type="text"
                                value={sc.promptRu}
                                onChange={e => updateSceneCard(idx, { promptRu: e.target.value })}
                                className="w-full bg-[#090D16] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-sky-400/50"
                              />
                            </div>
                            <div>
                              <span className="text-[11px] font-semibold text-amber-300 flex items-center gap-1 mb-1">
                                <Volume2 className="w-3 h-3" /> Рекомендация по звуку (SFX)
                              </span>
                              <input
                                type="text"
                                value={sc.sfx}
                                onChange={e => updateSceneCard(idx, { sfx: e.target.value })}
                                className="w-full bg-[#090D16] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-amber-100 outline-none focus:border-amber-400/50"
                              />
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-xs">
                          <div>
                            <span className="text-[10px] font-semibold text-amber-300/90 block mb-1">
                              Дата / Эпоха (historical_date)
                            </span>
                            <input
                              type="text"
                              value={sc.historical_date || ''}
                              placeholder="Напр.: 575 г. до н. э. или XI век н. э."
                              onChange={e => updateSceneCard(idx, { historical_date: e.target.value })}
                              className="w-full bg-[#090D16] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-amber-200 placeholder:text-slate-600 outline-none focus:border-amber-400/50"
                            />
                          </div>
                          <div>
                            <span className="text-[10px] font-semibold text-cyan-300/90 block mb-1">
                              Локация / Место (historical_location)
                            </span>
                            <input
                              type="text"
                              value={sc.historical_location || ''}
                              placeholder="Напр.: Вавилон, Месопотамия"
                              onChange={e => updateSceneCard(idx, { historical_location: e.target.value })}
                              className="w-full bg-[#090D16] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-cyan-200 placeholder:text-slate-600 outline-none focus:border-cyan-400/50"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </motion.div>
            )}

            {/* =================================================================
                ПОДМОДУЛЬ 5: 🛡️ ПРОВЕРКА (ЦВЕТОВОЙ РЕНТГЕН ТЕКСТА)
               ================================================================= */}
            {activeSubmodule === 'xray' && (
              <motion.div
                key="xray"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
                className="space-y-4"
              >
                <div className="rounded-xl bg-[#131B2E]/80 border border-white/[0.08] p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-rose-400" />
                      Цветовой рентген текста
                    </h3>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-rose-500/80 inline-block" />
                        Красный — ИИ-штампы ({telemetry.totalClichesCount})
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-sky-400/80 inline-block" />
                        Голубой — вода ({telemetry.totalWaterCount})
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-amber-400/80 inline-block" />
                        Янтарный — повторы ({telemetry.repeatWordsCount})
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleCleanAllXrayIssues}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-rose-200 text-xs font-bold flex items-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Удалить все штампы и воду в 1 клик</span>
                  </button>
                </div>

                {/* ИНТЕРАКТИВНЫЙ РЕНТГЕН-ПРОСМОТР С КЛИКАБЕЛЬНЫМИ ТОКЕНАМИ */}
                <div className="rounded-xl bg-[#090D16] border border-white/[0.08] p-5 leading-loose text-sm text-slate-100 min-h-[200px]">
                  {xrayTokens.length === 0 ? (
                    <span className="text-slate-500">Введите текст для рентген-анализа...</span>
                  ) : (
                    xrayTokens.map((tok, idx) => {
                      if (tok.kind === 'normal') {
                        return <span key={idx}>{tok.text}</span>;
                      }
                      const isSelected = selectedXrayIndex === idx;
                      const styleMap = {
                        cliche:
                          'bg-rose-500/25 text-rose-100 border-b-2 border-rose-400 hover:bg-rose-500/40',
                        water:
                          'bg-sky-500/25 text-sky-100 border-b-2 border-sky-400 hover:bg-sky-500/40',
                        repeat:
                          'bg-amber-500/25 text-amber-100 border-b-2 border-amber-400 hover:bg-amber-500/40'
                      };
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setSelectedXrayIndex(isSelected ? null : idx)}
                          title={`${tok.reason} — нажмите для замены`}
                          className={`inline px-1 py-0.5 rounded mx-0.5 cursor-pointer transition ${
                            styleMap[tok.kind]
                          } ${isSelected ? 'ring-2 ring-white/70' : ''}`}
                        >
                          {tok.text}
                        </button>
                      );
                    })
                  )}
                </div>

                {/* ПАНЕЛЬ МГНОВЕННОЙ ЗАМЕНЫ В 1 КЛИК ДЛЯ ВЫБРАННОГО ФРАГМЕНТА */}
                {selectedXrayIndex !== null && xrayTokens[selectedXrayIndex] && xrayTokens[selectedXrayIndex].kind !== 'normal' && (
                  <div className="rounded-xl bg-[#131B2E] border border-amber-400/40 p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs">
                        <span className="font-bold text-slate-100">
                          «{xrayTokens[selectedXrayIndex].text}»
                        </span>
                        <span className="text-slate-400 ml-2">
                          — {xrayTokens[selectedXrayIndex].reason}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedXrayIndex(null)}
                        className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        Закрыть
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {(xrayTokens[selectedXrayIndex].replacements || [])
                        .filter(Boolean)
                        .map((rep, rIdx) => (
                          <button
                            key={rIdx}
                            type="button"
                            onClick={() => handleReplaceXrayToken(selectedXrayIndex, rep)}
                            className="min-h-[40px] sm:min-h-[34px] px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-xs font-semibold text-emerald-200 cursor-pointer"
                          >
                            Заменить на «{rep}»
                          </button>
                        ))}
                      <button
                        type="button"
                        onClick={() => handleReplaceXrayToken(selectedXrayIndex, '')}
                        className="min-h-[40px] sm:min-h-[34px] px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-xs font-semibold text-rose-200 cursor-pointer"
                      >
                        Удалить фрагмент
                      </button>
                    </div>
                  </div>
                )}

                {/* СВОДКА НАЙДЕННЫХ ШТАМПОВ И ВОДЫ С КНОПКАМИ БЫСТРОГО ИСПРАВЛЕНИЯ */}
                {(telemetry.clichesFound.length > 0 || telemetry.waterFound.length > 0) && (
                  <div className="rounded-xl bg-[#131B2E]/70 border border-white/[0.08] p-4 space-y-2.5">
                    <div className="text-xs font-bold text-slate-200">
                      Быстрые правки (клик по фразе в тексте выше или здесь):
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {telemetry.clichesFound.map((c, idx) => (
                        <button
                          key={`cliche-btn-${idx}`}
                          type="button"
                          onClick={() => {
                            const rep = c.replacements[0] || '';
                            const escaped = c.phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                            const next = workingText
                              .replace(new RegExp(escaped, 'gi'), rep)
                              .replace(/[ \t]{2,}/g, ' ')
                              .trim();
                            setWorkingText(next);
                            onNotify(
                              rep ? `Штамп «${c.phrase}» заменён на «${rep}»` : `Штамп «${c.phrase}» удалён`,
                              'success'
                            );
                          }}
                          className="min-h-[40px] sm:min-h-[34px] px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-xs text-rose-200 cursor-pointer"
                        >
                          Убрать «{c.phrase}» ({c.count}×)
                        </button>
                      ))}
                      {telemetry.waterFound.map((w, idx) => (
                        <button
                          key={`water-btn-${idx}`}
                          type="button"
                          onClick={() => {
                            const escaped = w.phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                            const next = workingText
                              .replace(new RegExp(`${escaped},?\\s*`, 'gi'), '')
                              .replace(/[ \t]{2,}/g, ' ')
                              .trim();
                            setWorkingText(next);
                            onNotify(`Удалена вода «${w.phrase}»`, 'success');
                          }}
                          className="min-h-[40px] sm:min-h-[34px] px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-xs text-sky-200 cursor-pointer"
                        >
                          Высушить «{w.phrase}» ({w.count}×)
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* v2.2-FINAL MULTI-LANGUAGE SIDECAR SRT GENERATOR & STRICT SCENE SYNC */}
      <div className="rounded-2xl bg-[#0b0f19]/95 border border-white/[0.08] backdrop-blur-md p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div>
            <h3 className="text-xs sm:text-sm font-bold text-slate-100 uppercase tracking-wider flex items-center gap-2">
              <Globe className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>Multi-Language Sidecar SRT Export &amp; Strict Scene Sync (v2.2-FINAL)</span>
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Раздельный экспорт субтитров <code className="text-cyan-300">&lt;project_name&gt;_&lt;LANG&gt;.srt</code> строго по <code className="text-emerald-300">[voice_start → voice_end]</code> (Zero Overlap, без вшивания в кадр)
            </p>
          </div>
          <span className="text-[10.5px] font-mono bg-cyan-500/15 border border-cyan-400/35 text-cyan-200 px-2.5 py-1 rounded-lg">
            {activeSubLangs.length} языков • {narrativeScenes.length} сцен
          </span>
        </div>

        {/* 2 чекбокса v2.1 */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <label className="flex items-center gap-2.5 bg-[#111827]/90 border border-white/[0.08] hover:border-cyan-400/40 rounded-xl px-3.5 py-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={activeStrictLock}
              onChange={e => {
                if (onStrictSceneDurationLockChange) onStrictSceneDurationLockChange(e.target.checked);
                else setLocalStrictLock(e.target.checked);
              }}
              className="accent-cyan-400 w-4 h-4 shrink-0"
            />
            <div>
              <span className="font-bold text-cyan-200 block">
                Strict Scene Duration Lock (prevent voice speed stretching)
              </span>
              <span className="text-[10.5px] text-slate-400">
                Фиксирует длину дикторских фраз под хронометраж сцен (без atempo / растягивания голоса)
              </span>
            </div>
          </label>

          <label className="flex items-center gap-2.5 bg-[#111827]/90 border border-white/[0.08] hover:border-emerald-400/40 rounded-xl px-3.5 py-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={activeExportSeparate && !activeBurnIn}
              onChange={e => {
                const checked = e.target.checked;
                if (onExportSeparateSrtFilesChange) onExportSeparateSrtFilesChange(checked);
                else setLocalExportSeparate(checked);
                if (onSidecarBurnInVideoChange) onSidecarBurnInVideoChange(!checked ? true : false);
                else setLocalBurnInVideo(!checked);
              }}
              className="accent-emerald-400 w-4 h-4 shrink-0"
            />
            <div>
              <span className="font-bold text-emerald-300 block">
                Multi-Language Sidecar SRT Generator (burn_in_video: false, export_separate_srt_files: true)
              </span>
              <span className="text-[10.5px] text-slate-400">
                Отдельные дорожки для YouTube CC без хардсаба поверх 4K-кадра
              </span>
            </div>
          </label>
        </div>

        {/* Мульти-селектор языков (EN, RU, FR, DE, ES, PT, IT, JA) */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
              Активные языки субтитров (кликните для включения/исключения):
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleDownloadSingleSidecarSrt(previewSrtLang)}
                className="min-h-[34px] px-3 py-1 rounded-lg bg-[#111827] hover:bg-slate-800 border border-white/[0.12] text-cyan-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Скачать {sanitizeSlugForFilename(projectName)}_{previewSrtLang}.srt</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadAllSidecarSrt}
                className="min-h-[34px] px-3.5 py-1 rounded-lg bg-gradient-to-r from-emerald-500 to-cyan-500 hover:brightness-110 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Экспортировать все ({activeSubLangs.length} .SRT)</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {V21_SUBTITLE_LANGUAGES.map(lang => {
              const isSelected = activeSubLangs.includes(lang);
              const isInspecting = previewSrtLang === lang;
              return (
                <div key={lang} className="inline-flex items-center rounded-xl overflow-hidden border border-white/[0.08] bg-[#111827]">
                  <button
                    type="button"
                    onClick={() => toggleSubLang(lang)}
                    className={`px-3 py-1.5 text-xs font-mono font-bold transition cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-500/20 text-emerald-300 border-r border-emerald-400/30'
                        : 'text-slate-400 hover:text-slate-200 border-r border-white/[0.06]'
                    }`}
                    title={`Включить/отключить ${V21_SUBTITLE_LANG_LABELS[lang]}`}
                  >
                    {isSelected ? '✓ ' : ''}{lang}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewSrtLang(lang)}
                    className={`px-2 py-1.5 text-[10px] font-mono cursor-pointer transition ${
                      isInspecting
                        ? 'bg-cyan-500/25 text-cyan-200 font-bold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                    title={`Просмотреть и редактировать реплики ${lang}`}
                  >
                    {V21_SUBTITLE_LANG_LABELS[lang]}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Предпросмотр и редактирование реплик из timeline[].subtitles */}
        {narrativeScenes.length > 0 && (
          <div className="rounded-xl bg-[#080c14]/90 border border-white/[0.08] p-3 space-y-2 max-h-60 overflow-y-auto custom-scroll">
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 pb-1 border-b border-white/[0.06]">
              <span>
                Редактор реплик • Язык: <strong className="text-cyan-300">{previewSrtLang}</strong> (из <code className="text-amber-300">timeline[].subtitles.{previewSrtLang}</code>)
              </span>
              <span>Первые {Math.min(narrativeScenes.length, 40)} сцен</span>
            </div>
            {narrativeScenes.slice(0, 40).map((sc, sIdx) => {
              const currentLine =
                sc.subtitles?.[previewSrtLang] ||
                sc.subtitles?.[previewSrtLang.toLowerCase()] ||
                (previewSrtLang === 'EN' ? sc.text_overlay : '') ||
                '';
              return (
                <div
                  key={`${sc.scene_id}-${sIdx}`}
                  className="grid grid-cols-12 gap-2 items-center text-xs"
                >
                  <span className="col-span-3 sm:col-span-2 font-mono text-[10.5px] text-amber-300 truncate">
                    #{sIdx + 1} {sc.scene_id} ({sc.duration}s)
                  </span>
                  <input
                    type="text"
                    value={currentLine}
                    onChange={e => onUpdateSceneSubtitle?.(sIdx, previewSrtLang, e.target.value)}
                    placeholder={`Текст субтитров [${previewSrtLang}] для ${sc.scene_id}...`}
                    className="col-span-9 sm:col-span-10 bg-[#111827] border border-white/[0.08] focus:border-cyan-400 rounded-lg px-2.5 py-1 text-xs text-slate-100 outline-none"
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
