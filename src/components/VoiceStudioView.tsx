import type {ConnectionHub,ProjectIdentity} from '../lib/connection-hub';
import {listProjectVoiceAccounts,executeProjectVoice} from '../lib/connection-voice';
import {diagnoseProvider,type HealthResult} from '../lib/connection-diagnostics';
import { assembleVoiceAudio } from '../lib/voice-assembly';
import { createVoiceMp3Encoder } from '../lib/voice-mp3-encoder';
import { prepareVoiceScript, splitVoiceScript } from '../lib/voice-segmentation';
import { fetchEdgeVoices, generateEdgeAudio } from '../lib/edge-tts-client';
import { generateVoiceSegments, type VoiceSegmentAudio } from '../lib/voice-sequential';
import { migrateVoiceCredentials, readVoiceCredential, writeVoiceCredential } from '../utils/credentialSafety';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Mic,
  Key,
  RefreshCw,
  Star,
  Play,
  Square,
  Download,
  CheckCircle2,
  Volume2,
  Wand2,
  Sparkles,
  FileAudio,
  Save,
  AlertTriangle,
  Globe
} from 'lucide-react';

export type VoiceProvider = 'elevenlabs' | 'edgetts';
export type VoiceLanguage =
  | 'all'
  | 'English US'
  | 'English UK'
  | 'Русский'
  | 'Українська'
  | 'Español'
  | 'Deutsch'
  | 'Français';
export type VoiceGenderFilter = 'all' | 'male' | 'female';

export interface StudioVoiceItem {
  id: string;
  name: string;
  provider: VoiceProvider;
  language: Exclude<VoiceLanguage, 'all'> | 'unknown';
  lang?: string;
  verifiedLanguages?: Array<Exclude<VoiceLanguage, 'all'>>;
  gender: 'male' | 'female' | 'universal';
  description: string;
  previewUrl?: string;
  labels?: Record<string, string>;
  isUniversal?: boolean;
}

interface ElevenLabsSubscriptionInfo {
  character_count: number;
  character_limit: number;
  tier?: string;
  loading?: boolean;
  error?: string;
}

interface AetherVoiceSettings {
  activeAccount: string;
  elevenKey1: string;
  elevenKey2: string;
  activeEngine: VoiceProvider;
  selectedLang: VoiceLanguage;
  selectedGender: VoiceGenderFilter;
  selectedVoiceId: string;
  favorites?: string[];
}

interface VoiceStudioViewProps {
  isolatedEditing?: boolean;
  productionStorageKey?: string;
  projectConnection?: {hub:ConnectionHub;scope:ProjectIdentity|null};
  initialPreferences?: Partial<Omit<AetherVoiceSettings, 'elevenKey1' | 'elevenKey2'>>;
  onPreferencesChange?: (prefs: Omit<AetherVoiceSettings, 'elevenKey1' | 'elevenKey2'>) => void;
  scriptText: string;
  onScriptTextChange: (text: string) => void;
  onProjectVoiceAsset?: (file:File,duration:number,authorized:()=>boolean,provider:'elevenlabs'|'edgetts')=>Promise<void>;
  onMasterVoiceoverReady: (fileName: string, audioFile?: File, durationSec?: number) => void;
  onNotify: (msg: string, type?: 'info' | 'error' | 'success') => void;
}

const LANGUAGE_TO_PREFIX_MAP: Record<Exclude<VoiceLanguage, 'all'>, string> = {
  'English US': 'en-US',
  'English UK': 'en-GB',
  Русский: 'ru',
  Українська: 'uk',
  Deutsch: 'de',
  Español: 'es',
  Français: 'fr'
};

export function classifyVoiceLanguage(labels: Record<string, string>): StudioVoiceItem['language'] {
  const lang = typeof labels.language === 'string' ? labels.language.trim().toLowerCase().replace(/_/g, '-') : '';
  const accent = typeof labels.accent === 'string' ? labels.accent.trim().toLowerCase() : '';
  if (['en-us','english us'].includes(lang)) return 'English US';
  if (['en-gb','english uk'].includes(lang)) return 'English UK';
  if (['en','english'].includes(lang)) {
    if (['american','us','american english'].includes(accent)) return 'English US';
    if (['british','uk','british english'].includes(accent)) return 'English UK';
  }
  if (['ru','ru-ru','russian','русский'].includes(lang)) return 'Русский';
  if (['uk','uk-ua','ukrainian','українська'].includes(lang)) return 'Українська';
  if (['de','de-de','german','deutsch'].includes(lang)) return 'Deutsch';
  if (['es','es-es','spanish','español'].includes(lang)) return 'Español';
  if (['fr','fr-fr','french','français'].includes(lang)) return 'Français';
  return 'unknown';
}

export function matchesStrictVoice(v: StudioVoiceItem, lang: VoiceLanguage, gender: VoiceGenderFilter) {
  return (lang === 'all' || v.language === lang || v.verifiedLanguages?.includes(lang)) && (gender === 'all' || v.gender === gender);
}

// Жестко зашитая структура пресетов Edge TTS по ключам "язык_пол"
const EDGE_TTS_PRESETS_BY_KEY: Record<string, StudioVoiceItem[]> = {
  'ru_male': [
    {
      id: 'ru-RU-DmitryNeural',
      name: 'Дмитрий (ru-RU-DmitryNeural)',
      provider: 'edgetts',
      language: 'Русский',
      lang: 'Русский (ru)',
      gender: 'male',
      description: 'Глубокий баритон для документального кино и тру-крайма',
      labels: { language: 'ru', gender: 'male', accent: 'russian' }
    }
  ],
  'ru_female': [
    {
      id: 'ru-RU-SvetlanaNeural',
      name: 'Светлана (ru-RU-SvetlanaNeural)',
      provider: 'edgetts',
      language: 'Русский',
      lang: 'Русский (ru)',
      gender: 'female',
      description: 'Чистый студийный женский голос с мягкой подачей',
      labels: { language: 'ru', gender: 'female', accent: 'russian' }
    }
  ],
  'en-US_male': [
    {
      id: 'en-US-GuyNeural',
      name: 'Guy (en-US-GuyNeural)',
      provider: 'edgetts',
      language: 'English US',
      lang: 'English US (en-US)',
      gender: 'male',
      description: 'Deep Narrative Documentary Male • Studio Neural',
      labels: { language: 'en-US', gender: 'male', accent: 'american' }
    },
    {
      id: 'en-US-ChristopherNeural',
      name: 'Christopher (en-US-ChristopherNeural)',
      provider: 'edgetts',
      language: 'English US',
      lang: 'English US (en-US)',
      gender: 'male',
      description: 'Authoritative Investigative Storyteller • Studio Neural',
      labels: { language: 'en-US', gender: 'male', accent: 'american' }
    }
  ],
  'en-US_female': [
    {
      id: 'en-US-JennyNeural',
      name: 'Jenny (en-US-JennyNeural)',
      provider: 'edgetts',
      language: 'English US',
      lang: 'English US (en-US)',
      gender: 'female',
      description: 'Warm Clear Broadcast Female • Studio Neural',
      labels: { language: 'en-US', gender: 'female', accent: 'american' }
    }
  ],
  'en-GB_male': [
    {
      id: 'en-GB-RyanNeural',
      name: 'Ryan (en-GB-RyanNeural)',
      provider: 'edgetts',
      language: 'English UK',
      lang: 'English UK (en-GB)',
      gender: 'male',
      description: 'British BBC-Style Documentary Narrator • Studio Neural',
      labels: { language: 'en-GB', gender: 'male', accent: 'british' }
    }
  ],
  'en-GB_female': [
    {
      id: 'en-GB-SoniaNeural',
      name: 'Sonia (en-GB-SoniaNeural)',
      provider: 'edgetts',
      language: 'English UK',
      lang: 'English UK (en-GB)',
      gender: 'female',
      description: 'Crisp British Narrator • Studio Neural',
      labels: { language: 'en-GB', gender: 'female', accent: 'british' }
    }
  ],
  'uk_male': [
    {
      id: 'uk-UA-OstapNeural',
      name: 'Остап (uk-UA-OstapNeural)',
      provider: 'edgetts',
      language: 'Українська',
      lang: 'Українська (uk)',
      gender: 'male',
      description: 'Виразний чоловічий дикторський голос • Studio Neural',
      labels: { language: 'uk', gender: 'male', accent: 'ukrainian' }
    }
  ],
  'uk_female': [
    {
      id: 'uk-UA-PolinaNeural',
      name: 'Поліна (uk-UA-PolinaNeural)',
      provider: 'edgetts',
      language: 'Українська',
      lang: 'Українська (uk)',
      gender: 'female',
      description: 'Природний жіночий студійний голос • Studio Neural',
      labels: { language: 'uk', gender: 'female', accent: 'ukrainian' }
    }
  ],
  'de_male': [
    {
      id: 'de-DE-ConradNeural',
      name: 'Conrad (de-DE-ConradNeural)',
      provider: 'edgetts',
      language: 'Deutsch',
      lang: 'Deutsch (de)',
      gender: 'male',
      description: 'Klangvoller Dokumentarfilm-Sprecher • Studio Neural',
      labels: { language: 'de', gender: 'male', accent: 'german' }
    }
  ],
  'de_female': [
    {
      id: 'de-DE-KatjaNeural',
      name: 'Katja (de-DE-KatjaNeural)',
      provider: 'edgetts',
      language: 'Deutsch',
      lang: 'Deutsch (de)',
      gender: 'female',
      description: 'Klare deutsche Erzählstimme • Studio Neural',
      labels: { language: 'de', gender: 'female', accent: 'german' }
    }
  ],
  'es_male': [
    {
      id: 'es-ES-AlvaroNeural',
      name: 'Alvaro (es-ES-AlvaroNeural)',
      provider: 'edgetts',
      language: 'Español',
      lang: 'Español (es)',
      gender: 'male',
      description: 'Narrador cinematográfico profundo • Studio Neural',
      labels: { language: 'es', gender: 'male', accent: 'spanish' }
    }
  ],
  'es_female': [
    {
      id: 'es-ES-ElviraNeural',
      name: 'Elvira (es-ES-ElviraNeural)',
      provider: 'edgetts',
      language: 'Español',
      lang: 'Español (es)',
      gender: 'female',
      description: 'Voz femenina cálida y clara • Studio Neural',
      labels: { language: 'es', gender: 'female', accent: 'spanish' }
    }
  ],
  'fr_male': [
    {
      id: 'fr-FR-HenriNeural',
      name: 'Henri (fr-FR-HenriNeural)',
      provider: 'edgetts',
      language: 'Français',
      lang: 'Français (fr)',
      gender: 'male',
      description: 'Voix masculine documentaire • Studio Neural',
      labels: { language: 'fr', gender: 'male', accent: 'french' }
    }
  ],
  'fr_female': [
    {
      id: 'fr-FR-DeniseNeural',
      name: 'Denise (fr-FR-DeniseNeural)',
      provider: 'edgetts',
      language: 'Français',
      lang: 'Français (fr)',
      gender: 'female',
      description: 'Voix féminine narrative • Studio Neural',
      labels: { language: 'fr', gender: 'female', accent: 'french' }
    }
  ]
};

const EDGE_TTS_PRESET_VOICES: StudioVoiceItem[] = Object.values(EDGE_TTS_PRESETS_BY_KEY).flat();

const DEFAULT_ELEVENLABS_VOICES: StudioVoiceItem[] = [
  {
    id: 'pNInz6obpgDQGcFmaJgB',
    name: 'Adam (Deep Documentary Baritone)',
    provider: 'elevenlabs',
    language: 'English US',
    lang: 'English US (en-US)',
    gender: 'male',
    description: 'ElevenLabs Multilingual v2 • Iconic Deep Mystery Narrator',
    labels: { language: 'en-US', accent: 'american', gender: 'male' }
  },
  {
    id: 'ErXwobaYiN019PkySvjV',
    name: 'Antoni (Crisp Storyteller)',
    provider: 'elevenlabs',
    language: 'English US',
    lang: 'English US (en-US)',
    gender: 'male',
    description: 'ElevenLabs Multilingual v2 • Paced Investigative Tone',
    labels: { language: 'en-US', accent: 'american', gender: 'male' }
  },
  {
    id: '21m00Tcm4TlvDq8ikWAM',
    name: 'Rachel (Calm Narrative Female)',
    provider: 'elevenlabs',
    language: 'English US',
    lang: 'English US (en-US)',
    gender: 'female',
    description: 'ElevenLabs Multilingual v2 • Smooth Broadcast Voice',
    labels: { language: 'en-US', accent: 'american', gender: 'female' }
  },
  {
    id: 'onwK4e9ZLuTAKqWW03F9',
    name: 'Daniel (British Documentary)',
    provider: 'elevenlabs',
    language: 'English UK',
    lang: 'English UK (en-GB)',
    gender: 'male',
    description: 'ElevenLabs Multilingual v2 • Authoritative UK Presenter',
    labels: { language: 'en-GB', accent: 'british', gender: 'male' }
  },
  {
    id: 'N2lVS1w4EtoT3dr4eOWO',
    name: 'Callum (Universal Multilingual)',
    provider: 'elevenlabs',
    language: 'English US',
    lang: 'universal',
    gender: 'universal',
    description: 'ElevenLabs Multilingual v2 • Другие / Универсальные (без явных меток языка/пола)',
    labels: {},
    isUniversal: true
  }
];

const YO_DICTIONARY: Array<[RegExp, string]> = [
  [/\bеще\b/gi, 'ещё'],
  [/\bвсе\b/gi, 'всё'],
  [/\bпленк([а-я]*)\b/gi, 'плёнк$1'],
  [/\bсъемк([а-я]*)\b/gi, 'съёмк$1'],
  [/\bтяжел([а-я]*)\b/gi, 'тяжёл$1'],
  [/\bчерн([а-я]*)\b/gi, 'чёрн$1'],
  [/\bзасекреченн([а-я]*)\b/gi, 'засекречённ$1'],
  [/\bвключен([а-я]*)\b/gi, 'включён$1'],
  [/\bотключен([а-я]*)\b/gi, 'отключён$1'],
  [/\bнашел\b/gi, 'нашёл'],
  [/\bпришел\b/gi, 'пришёл'],
  [/\bпроизошел\b/gi, 'произошёл'],
  [/\bтрех\b/gi, 'трёх'],
  [/\bчетырех\b/gi, 'четырёх'],
  [/\bлед\b/gi, 'лёд'],
  [/\bотчет([а-я]*)\b/gi, 'отчёт$1']
];

function numberToEnglishWords(n: number): string {
  if (isNaN(n) || n < 0) return String(n);
  if (n === 0) return 'zero';
  const ones = [
    '',
    'one',
    'two',
    'three',
    'four',
    'five',
    'six',
    'seven',
    'eight',
    'nine',
    'ten',
    'eleven',
    'twelve',
    'thirteen',
    'fourteen',
    'fifteen',
    'sixteen',
    'seventeen',
    'eighteen',
    'nineteen'
  ];
  const tens = [
    '',
    '',
    'twenty',
    'thirty',
    'forty',
    'fifty',
    'sixty',
    'seventy',
    'eighty',
    'ninety'
  ];

  if (n >= 1901 && n <= 1999) {
    const last = n % 100;
    const t = Math.floor(last / 10);
    const o = last % 10;
    const suffix =
      last < 10 ? `oh-${ones[last]}` : last < 20 ? ones[last] : `${tens[t]}${o ? '-' + ones[o] : ''}`;
    return `nineteen ${suffix}`;
  }
  if (n < 20) return ones[n];
  if (n < 100) {
    const t = Math.floor(n / 10);
    const o = n % 10;
    return `${tens[t]}${o ? '-' + ones[o] : ''}`;
  }
  if (n < 1000) {
    const h = Math.floor(n / 100);
    const rem = n % 100;
    return `${ones[h]} hundred${rem ? ' ' + numberToEnglishWords(rem) : ''}`;
  }
  return String(n);
}

function numberToRussianWordsSimple(n: number): string {
  const map: Record<number, string> = {
    1: 'один',
    2: 'два',
    3: 'три',
    5: 'пять',
    10: 'десять',
    12: 'двенадцать',
    14: 'четырнадцать',
    15: 'пятнадцать',
    20: 'двадцать',
    21: 'двадцать один',
    24: 'двадцать четыре',
    30: 'тридцать',
    40: 'сорок',
    45: 'сорок пять',
    50: 'пятьдесят',
    60: 'шестьдесят',
    90: 'девяносто',
    1974: 'тысяча девятьсот семьдесят четвёртом'
  };
  return map[n] || numberToEnglishWords(n);
}

/**
 * Чтение настроек дикторского цеха из localStorage ('aether_voice_settings' и 'config_voice_studio')
 */
export function loadVoiceStudioSettings(): Partial<AetherVoiceSettings> {
  try {
    migrateVoiceCredentials(localStorage, sessionStorage);
    const rawAether = localStorage.getItem('aether_voice_settings');
    if (rawAether) {
      const s = JSON.parse(rawAether) as Partial<AetherVoiceSettings>;
      const elKey1 = document.getElementById('eleven_key_1') as HTMLInputElement | null;
      const elKey2 = document.getElementById('eleven_key_2') as HTMLInputElement | null;
      const elEngine = document.getElementById('voice_engine_select') as HTMLSelectElement | null;
      const elLang = document.getElementById('voice_lang_select') as HTMLSelectElement | null;
      const elGender = document.getElementById('voice_gender_select') as HTMLSelectElement | null;
      const elVoice = document.getElementById('voice_id_select') as HTMLSelectElement | null;

      if (s.elevenKey1 && elKey1) elKey1.value = s.elevenKey1;
      if (s.elevenKey2 && elKey2) elKey2.value = s.elevenKey2;
      if (s.activeEngine && elEngine) elEngine.value = s.activeEngine;
      if (s.selectedLang && elLang) elLang.value = s.selectedLang;
      if (s.selectedGender && elGender) elGender.value = s.selectedGender;
      if (s.selectedVoiceId && elVoice) elVoice.value = s.selectedVoiceId;
      return s;
    }

    const rawConfig = localStorage.getItem('config_voice_studio');
    if (rawConfig) {
      const c = JSON.parse(rawConfig) as Record<string, unknown>;
      return {
        activeAccount: String(c.activeAccount || '1'),
        elevenKey1: readVoiceCredential(1),
        elevenKey2: readVoiceCredential(2),
        activeEngine: (c.provider as VoiceProvider) || 'edgetts',
        selectedLang: (c.selectedLanguage as VoiceLanguage) || 'English US',
        selectedGender: (c.selectedGender as VoiceGenderFilter) || 'all',
        selectedVoiceId: String(c.selectedVoiceId || 'en-US-ChristopherNeural'),
        favorites: Array.isArray(c.favorites) ? (c.favorites as string[]) : undefined
      };
    }
  } catch (err) {
    console.warn('Ошибка загрузки настроек голосов:', err);
  }
  return {};
}

/**
 * Фильтрация голосов (Edge TTS / ElevenLabs) по языку и полу
 */
export function filterAndPopulateVoices(
  voicesList: StudioVoiceItem[],
  langOverride?: string,
  genderOverride?: string
): StudioVoiceItem[] {
  const langEl = document.getElementById('voice_lang_select') as HTMLSelectElement | null;
  const genderEl = document.getElementById('voice_gender_select') as HTMLSelectElement | null;
  const lang = langOverride ?? langEl?.value ?? 'all';
  const gender = genderOverride ?? genderEl?.value ?? 'all';

  return voicesList.filter(voice => {
    const voiceLangStr = `${voice.lang || ''} ${voice.language || ''} ${voice.labels?.language || ''} ${voice.labels?.accent || ''}`.toLowerCase();
    const matchLang = lang === 'all' || voiceLangStr.includes(lang.toLowerCase());
    const matchGender =
      gender === 'all' ||
      voice.gender === 'universal' ||
      (voice.gender && voice.gender.toLowerCase() === gender.toLowerCase());
    return matchLang && matchGender;
  });
}

export const VoiceStudioView: React.FC<VoiceStudioViewProps> = ({
  isolatedEditing = false,
  productionStorageKey,
  projectConnection,
  initialPreferences,
  onPreferencesChange,
  scriptText,
  onScriptTextChange,
  onProjectVoiceAsset,
  onMasterVoiceoverReady,
  onNotify
}) => {
  const initialSavedConfig = useMemo(() => {
    if(isolatedEditing)return initialPreferences??{};
    if(!productionStorageKey)return loadVoiceStudioSettings();
    try{return JSON.parse(localStorage.getItem(productionStorageKey+':voice')??'{}') as Partial<AetherVoiceSettings>;}catch{return {};}
  }, []);

  // 1. Мульти-аккаунт ElevenLabs (2 API-ключа + активный аккаунт)
  const [apiKey1, setApiKey1] = useState<string>(
    () => isolatedEditing ? '' : readVoiceCredential(1)
  );
  const [apiKey2, setApiKey2] = useState<string>(
    () => isolatedEditing ? '' : readVoiceCredential(2)
  );
  const [apiKey3, setApiKey3] = useState(() => isolatedEditing ? '' : readVoiceCredential(3));
  const [apiKey4, setApiKey4] = useState(() => isolatedEditing ? '' : readVoiceCredential(4));
  const [activeKeySlot, setActiveKeySlot] = useState<1 | 2 | 3 | 4>(() => {
    if (initialSavedConfig.activeAccount === '3') return 3;
    if (initialSavedConfig.activeAccount === '4') return 4;
    if (initialSavedConfig.activeAccount === '2') return 2;
    if (initialSavedConfig.activeAccount === '1') return 1;
    if (isolatedEditing || productionStorageKey) return 1;
    const saved = Number(localStorage.getItem('elevenlabs_active_slot'));
    return saved === 2 || saved === 3 || saved === 4 ? saved : 1;
  });

  const [subInfo1, setSubInfo1] = useState<ElevenLabsSubscriptionInfo | null>(null);
  const [subInfo2, setSubInfo2] = useState<ElevenLabsSubscriptionInfo | null>(null);

  const [subInfo3, setSubInfo3] = useState<ElevenLabsSubscriptionInfo | null>(null);
  const [subInfo4, setSubInfo4] = useState<ElevenLabsSubscriptionInfo | null>(null);

  // Выбранный движок (ElevenLabs или Edge TTS)
  const [provider, setProvider] = useState<VoiceProvider>(
    () => initialSavedConfig.activeEngine || 'edgetts'
  );

  const [projectAccount,setProjectAccount]=useState('');
  const [,refreshAccounts]=useState(0);
  const [projectHealth,setProjectHealth]=useState<HealthResult|null>(null);
  const projectHub=projectConnection?.hub;
  const projectScope=projectConnection?.scope;
  const projectAccounts=isolatedEditing&&projectHub&&projectScope?listProjectVoiceAccounts(projectHub,projectScope,provider):[];
  const selectedProjectAccount=projectAccounts.find(a=>a.id===projectAccount);
  const grantIdentity=projectHub&&projectScope?projectHub.grantIdentity(projectScope,projectAccount):undefined;
  const projectIdentity=selectedProjectAccount&&projectScope?JSON.stringify([projectScope,provider,selectedProjectAccount.id,selectedProjectAccount.expiresAt,selectedProjectAccount.instance,grantIdentity]):'';
  useEffect(()=>{if(!projectHub)return;const timer=setInterval(()=>refreshAccounts(v=>v+1),500);return()=>clearInterval(timer);},[projectHub]);
  useEffect(()=>{setProjectAccount('');},[projectScope,provider]);
  useEffect(()=>{setProjectHealth(null);if(!projectIdentity||!projectHub||!projectScope)return;
   const controller=new AbortController();
   void executeProjectVoice(projectHub,projectScope,projectAccount,provider,(secret,signal)=>diagnoseProvider(provider,secret,signal),setProjectHealth,controller.signal).catch(()=>{});
   return()=>controller.abort();
  },[projectIdentity,projectHub,projectScope,projectAccount,provider]);
  const projectExecute=useCallback(async <T,>(transport:(secret:string,signal:AbortSignal)=>Promise<T>,signal:AbortSignal):Promise<T>=>{
    if(!projectHub||!projectScope||!projectIdentity||projectHub.grantIdentity(projectScope,projectAccount)!==grantIdentity)throw new Error('Project account required');
    let value!:T;
    await executeProjectVoice(projectHub,projectScope,projectAccount,provider,transport,v=>{value=v;},signal);
    return value;
  },[projectHub,projectScope,projectIdentity,projectAccount,provider,grantIdentity]);
  // 2. Каскадный фильтр голосов: Язык и Пол
  const [selectedLanguage, setSelectedLanguage] = useState<VoiceLanguage>(
    () => initialSavedConfig.selectedLang || 'English US'
  );
  const [genderFilter, setGenderFilter] = useState<VoiceGenderFilter>(
    () => initialSavedConfig.selectedGender || 'all'
  );

  // Каталог голосов ElevenLabs + состояние загрузки и ошибок сети
  const [elevenLabsVoices, setElevenLabsVoices] = useState<StudioVoiceItem[]>(
    isolatedEditing ? DEFAULT_ELEVENLABS_VOICES : []
  );
  const [voiceSearch, setVoiceSearch] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [catalogOwner, setCatalogOwner] = useState<{slot: number; key: string} | null>(null);
  const [loadingVoices, setLoadingVoices] = useState<boolean>(false);
  const [voicesFetchError, setVoicesFetchError] = useState<string | null>(null);

  // 3. Избранное (⭐ Favorites)
  const [favoriteVoiceIds, setFavoriteVoiceIds] = useState<string[]>(() => {
    if (Array.isArray(initialSavedConfig.favorites) && (isolatedEditing || productionStorageKey || initialSavedConfig.favorites.length > 0)) {
      return initialSavedConfig.favorites;
    }
    if (isolatedEditing || productionStorageKey) return [];
    try {
      const raw = localStorage.getItem('favorite_voices');
      return raw ? JSON.parse(raw) : ['en-US-ChristopherNeural', 'en-US-GuyNeural'];
    } catch {
      return ['en-US-ChristopherNeural', 'en-US-GuyNeural'];
    }
  });

  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(
    () => initialSavedConfig.selectedVoiceId || 'en-US-ChristopherNeural'
  );

  const [renderedPrimaryVoices, setRenderedPrimaryVoices] = useState<StudioVoiceItem[]>([]);
  const [renderedUniversalVoices, setRenderedUniversalVoices] = useState<StudioVoiceItem[]>([]);

  const [playingDemoId, setPlayingDemoId] = useState<string | null>(null);
  const [demoPaused, setDemoPaused] = useState(false);
  const [demoTime, setDemoTime] = useState(0);
  const [demoDuration, setDemoDuration] = useState(0);
  const [demoName, setDemoName] = useState('');
  const [isGeneratingMaster, setIsGeneratingMaster] = useState<boolean>(false);
  const generationLock = useRef(false);
  const generationAbort = useRef<AbortController | null>(null);
  const segmentRun = useRef<{provider:VoiceProvider; text:string; key:string; slot:number; voice:string; audio:VoiceSegmentAudio[]; uncertain?:boolean} | null>(null);
  const [segmentProgress, setSegmentProgress] = useState({done:0,total:0});
  const [generatedAudioUrl, setGeneratedAudioUrl] = useState<string>('');
  const [generatedDurationSec, setGeneratedDurationSec] = useState<number>(0);
  const [outputFileName,setOutputFileName]=useState('master_voiceover.mp3');
  const [importingAudio,setImportingAudio]=useState(false);
  const localAudioRef=useRef<HTMLInputElement>(null);
  const localImportLock=useRef(false);

  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (isolatedEditing) return;
    if (!writeVoiceCredential(1, apiKey1)) onNotify('Сессионное хранилище ElevenLabs недоступно', 'error');
  }, [apiKey1]);

  useEffect(() => {
    if (isolatedEditing) return;
    if (!writeVoiceCredential(2, apiKey2)) onNotify('Сессионное хранилище ElevenLabs недоступно', 'error');
  }, [apiKey2]);

  useEffect(() => {
    if (isolatedEditing) return;
    if (!writeVoiceCredential(3, apiKey3)) onNotify('Сессионное хранилище ElevenLabs недоступно', 'error');
  }, [apiKey3]);
  useEffect(() => {
    if (isolatedEditing) return;
    if (!writeVoiceCredential(4, apiKey4)) onNotify('Сессионное хранилище ElevenLabs недоступно', 'error');
  }, [apiKey4]);

  useEffect(() => {
    if (isolatedEditing || productionStorageKey) return;
    localStorage.setItem('elevenlabs_active_slot', String(activeKeySlot));
  }, [activeKeySlot]);

  useEffect(() => {
    if (isolatedEditing || productionStorageKey) return;
    localStorage.setItem('favorite_voices', JSON.stringify(favoriteVoiceIds));
  }, [favoriteVoiceIds]);

  useEffect(() => {
    const preferences={activeAccount:String(activeKeySlot),activeEngine:provider,selectedLang:selectedLanguage,selectedGender:genderFilter,selectedVoiceId,favorites:favoriteVoiceIds};
    if (isolatedEditing) onPreferencesChange?.(preferences);
    else if(productionStorageKey)try{localStorage.setItem(productionStorageKey+':voice',JSON.stringify(preferences));}catch{onNotify('Не удалось сохранить настройки озвучивания копии.','error');}
  }, [isolatedEditing,productionStorageKey,onPreferencesChange,activeKeySlot,provider,selectedLanguage,genderFilter,selectedVoiceId,favoriteVoiceIds]);

  const activeElevenLabsKey = ([apiKey1, apiKey2, apiKey3, apiKey4][activeKeySlot - 1]).trim();

  // ============================================================================
  // КНОПКА «💾 СОХРАНИТЬ НАСТРОЙКИ» (saveVoiceStudioSettings -> aether_voice_settings + config_voice_studio)
  // ============================================================================
  const saveVoiceStudioSettings = useCallback(() => {
    const checkedAccountRadio = document.querySelector(
      'input[name="eleven_account"]:checked'
    ) as HTMLInputElement | null;
    const settings: Omit<AetherVoiceSettings, 'elevenKey1' | 'elevenKey2'> = {
      activeAccount: checkedAccountRadio?.value || String(activeKeySlot),
      activeEngine: provider,
      selectedLang: selectedLanguage,
      selectedGender: genderFilter,
      selectedVoiceId,
      favorites: favoriteVoiceIds
    };

    if (isolatedEditing) { onPreferencesChange?.(settings); return; }
    if(productionStorageKey){try{localStorage.setItem(productionStorageKey+':voice',JSON.stringify(settings));onNotify('Настройки озвучивания копии сохранены.','success');}catch{onNotify('Не удалось сохранить настройки озвучивания копии.','error');}return;}
    localStorage.setItem('aether_voice_settings', JSON.stringify(settings));
    localStorage.setItem(
      'config_voice_studio',
      JSON.stringify({
        activeAccount: activeKeySlot,
        provider,
        selectedLanguage,
        selectedGender: genderFilter,
        selectedVoiceId,
        favorites: favoriteVoiceIds
      })
    );
    if (!writeVoiceCredential(1, apiKey1)) onNotify('Сессионное хранилище ElevenLabs недоступно', 'error');
    if (!writeVoiceCredential(2, apiKey2)) onNotify('Сессионное хранилище ElevenLabs недоступно', 'error');
    localStorage.setItem('elevenlabs_active_slot', String(activeKeySlot));
    if (!writeVoiceCredential(3, apiKey3)) onNotify('Сессионное хранилище ElevenLabs недоступно', 'error');
    if (!writeVoiceCredential(4, apiKey4)) onNotify('Сессионное хранилище ElevenLabs недоступно', 'error');
    localStorage.setItem('favorite_voices', JSON.stringify(favoriteVoiceIds));

    onNotify('💾 Настройки дикторского цеха сохранены!', 'success');
  }, [
    isolatedEditing,
    productionStorageKey,
    onPreferencesChange,
    activeKeySlot,
    apiKey1,
    apiKey2,
    apiKey3,
    apiKey4,
    provider,
    selectedLanguage,
    genderFilter,
    selectedVoiceId,
    favoriteVoiceIds,
    onNotify
  ]);

  // ============================================================================
  // ЕДИНАЯ ФУНКЦИЯ ФИЛЬТРАЦИИ renderFilteredVoices() + filterAndPopulateVoices()
  // ============================================================================
  const [edgeAccessToken, setEdgeAccessToken] = useState('');
  const [edgeTokenDraft, setEdgeTokenDraft] = useState('');
  const [edgeCatalogError, setEdgeCatalogError] = useState('');
  useEffect(() => { if (isolatedEditing) { setEdgeAccessToken(''); setEdgeTokenDraft(''); } }, [isolatedEditing]);
  const [edgeVoices, setEdgeVoices] = useState<StudioVoiceItem[]>([]);
  useEffect(() => {
    setEdgeVoices([]);
    setEdgeCatalogError('');
    if (provider !== 'edgetts' || (isolatedEditing ? !projectIdentity : !edgeAccessToken)) return;
    const controller = new AbortController();
    void (isolatedEditing ? projectExecute((secret,signal)=>fetchEdgeVoices(signal,secret),controller.signal) : fetchEdgeVoices(controller.signal, edgeAccessToken)).then(voices => {
      if (controller.signal.aborted) return;
      setEdgeVoices(voices.map(v => ({
        id:v.ShortName, name:v.ShortName, provider:'edgetts',
        language:classifyVoiceLanguage({language:v.Locale}),
        gender:v.Gender.toLowerCase()==='male'?'male':v.Gender.toLowerCase()==='female'?'female':'universal',
        description:v.Locale
      })));
    }).catch(() => { if (!controller.signal.aborted) { setEdgeVoices([]); setEdgeCatalogError('Каталог недоступен: проверьте доступ и настройки сервера.'); } });
    return () => controller.abort();
  }, [provider, isolatedEditing, edgeAccessToken,projectExecute,projectIdentity]);
  const edgeCatalog = isolatedEditing && !projectIdentity ? EDGE_TTS_PRESET_VOICES : edgeVoices;
  const renderFilteredVoices = useCallback(
    (
      targetProvider: VoiceProvider,
      targetLang: VoiceLanguage,
      targetGender: VoiceGenderFilter,
      elevenCatalog: StudioVoiceItem[]
    ) => {
      if (targetProvider === 'edgetts') {
        const matched = edgeCatalog.filter(v => matchesStrictVoice(v,targetLang,targetGender));
        setRenderedPrimaryVoices(matched);
        setRenderedUniversalVoices([]);
        if (!matched.some(v => v.id === selectedVoiceId)) setSelectedVoiceId('');
        return;
      }

      const matched = elevenCatalog.filter(v => matchesStrictVoice(v, targetLang, targetGender));
      setRenderedPrimaryVoices(matched.filter(v => v.language !== 'unknown' && v.gender !== 'universal'));
      setRenderedUniversalVoices(matched.filter(v => v.language === 'unknown' || v.gender === 'universal'));
      if (!matched.some(v => v.id === selectedVoiceId)) setSelectedVoiceId('');

    },
    [selectedVoiceId, edgeCatalog]
  );

  useEffect(() => {
    renderFilteredVoices(provider, selectedLanguage, genderFilter, elevenLabsVoices);
  }, [provider, selectedLanguage, genderFilter, elevenLabsVoices, renderFilteredVoices]);

  const handleProviderChange = (nextProvider: VoiceProvider) => {
    if (nextProvider !== provider) setSelectedVoiceId('');
    setProvider(nextProvider);
    setVoicesFetchError(null);
    renderFilteredVoices(nextProvider, selectedLanguage, genderFilter, elevenLabsVoices);
  };

  const handleLanguageChange = (nextLang: VoiceLanguage) => {
    setSelectedLanguage(nextLang);
    renderFilteredVoices(provider, nextLang, genderFilter, elevenLabsVoices);
  };

  const handleGenderTabClick = (nextGender: VoiceGenderFilter) => {
    setGenderFilter(nextGender);
    renderFilteredVoices(provider, selectedLanguage, nextGender, elevenLabsVoices);
  };

  // Проверка баланса символов через GET https://api.elevenlabs.io/v1/user/subscription
  const balanceRequestVersion = useRef([0, 0, 0, 0]);
  useEffect(() => () => { balanceRequestVersion.current = balanceRequestVersion.current.map(v => v + 1); }, []);
  const fetchSubscriptionBalance = useCallback(
    async (slot: 1 | 2 | 3 | 4, keyValue: string) => {
      if (isolatedEditing) return;
      const version = ++balanceRequestVersion.current[slot - 1];
      const isCurrent = () => balanceRequestVersion.current[slot - 1] === version;
      const cleanKey = keyValue.trim();
      const setTarget = [setSubInfo1, setSubInfo2, setSubInfo3, setSubInfo4][slot - 1];
      if (!cleanKey) { setTarget(null); return; }
      setTarget({ character_count: 0, character_limit: 0, loading: true });

      try {
        const res = await fetch('https://api.elevenlabs.io/v1/user/subscription', {
          headers: {
            'xi-api-key': cleanKey
          }
        });
        if (!res.ok) {
          throw new Error(res.status === 401 || res.status === 403 ? 'Ключ недействителен или нет доступа' : res.status === 429 ? 'Слишком много запросов' : `HTTP ${res.status}`);
        }
        const data = (await res.json()) as {
          character_count?: number;
          character_limit?: number;
          tier?: string;
        };
        if (typeof data.character_count !== 'number' || !Number.isFinite(data.character_count) || data.character_count < 0 || typeof data.character_limit !== 'number' || !Number.isFinite(data.character_limit) || data.character_limit < 0) throw new Error('Invalid subscription response');
        if (!isCurrent()) return;
        setTarget({
          character_count: data.character_count,
          character_limit: data.character_limit,
          tier: typeof data.tier === 'string' ? data.tier : undefined,
          loading: false
        });
        onNotify(`Баланс ElevenLabs Key #${slot} успешно обновлен!`, 'success');
      } catch (err) {
        if (!isCurrent()) return;
        const msg = err instanceof Error ? err.message : 'Ошибка сети';
        setTarget({
          character_count: 0,
          character_limit: 0,
          loading: false,
          error: `Баланс недоступен (${msg})`
        });
      }
    },
    [onNotify]
  );

  // Подгрузка каталога голосов ElevenLabs через GET https://api.elevenlabs.io/v1/voices
  const catalogRequestVersion = useRef(0);
  const notifyCatalogRef = useRef(onNotify);
  notifyCatalogRef.current = onNotify;
  const catalogAbort=useRef<AbortController|null>(null);
  const fetchElevenLabsVoicesCatalog = useCallback(async () => {
    catalogAbort.current?.abort();const controller=new AbortController();catalogAbort.current=controller;
    const version = ++catalogRequestVersion.current;
    const current = () => catalogRequestVersion.current === version;
    if (isolatedEditing && !projectIdentity) {setCatalogOwner(null);setElevenLabsVoices(DEFAULT_ELEVENLABS_VOICES);return;}
    setCatalogOwner(null);
    setElevenLabsVoices([]);
    setRenderedPrimaryVoices([]);
    setRenderedUniversalVoices([]);
    setLoadingVoices(false);
    if (!isolatedEditing && !activeElevenLabsKey) {
      setVoicesFetchError(
        'API-ключ ElevenLabs не указан в активном слоте. Подключите аккаунт для загрузки голосов.'
      );
      return;
    }

    setLoadingVoices(true);
    setVoicesFetchError(null);
    try {
      const load=async(secret:string,signal?:AbortSignal)=>{
        const res=await fetch('https://api.elevenlabs.io/v1/voices',{headers:{'xi-api-key':secret},signal,...(isolatedEditing?{redirect:'error' as const,credentials:'omit' as const}: {})});
        if(!res.ok)throw new Error('Catalog HTTP '+res.status);
        return res.json();
      };
      const data = (isolatedEditing?await projectExecute(load,controller.signal):await load(activeElevenLabsKey)) as {
        voices?: Array<{
          voice_id: string;
          name: string;
          labels?: Record<string, string>;
          preview_url?: string;
          category?: string;
          verified_languages?: unknown;
        }>;
      };

      if (!current()) return;
      if (!Array.isArray(data.voices)) throw new Error('Invalid voice catalog response');
      {
        const mapped: StudioVoiceItem[] = data.voices.filter(v => v && typeof v.voice_id === 'string' && typeof v.name === 'string').map(v => {
          const labelsObj = v.labels || {};
          const genderLabel = typeof labelsObj.gender === 'string' ? labelsObj.gender.trim().toLowerCase() : '';

          const gender: 'male' | 'female' | 'universal' =
            genderLabel === 'female' ? 'female' : genderLabel === 'male' ? 'male' : 'universal';

          const lang = classifyVoiceLanguage(labelsObj);
          const verifiedLanguages = Array.isArray(v.verified_languages) ? Array.from(new Set(v.verified_languages.flatMap((entry: unknown) => {
            if (!entry || typeof entry !== 'object') return [];
            const item = entry as Record<string, unknown>;
            const language = typeof item.language === 'string' ? item.language : '';
            const accent = typeof item.accent === 'string' ? item.accent : '';
            const classified = classifyVoiceLanguage({language, accent});
            return classified === 'unknown' ? [] : [classified];
          }))) : [];

          return {
            id: v.voice_id,
            name: `${v.name} (ElevenLabs)`,
            provider: 'elevenlabs',
            language: lang,
            verifiedLanguages,
            lang: Array.from(new Set([...(lang === 'unknown' ? [] : [lang]), ...verifiedLanguages])).join(' · ') || 'Не подтверждён',
            gender,
            description: `${v.category || 'Premade'} • ${labelsObj.description || labelsObj.use_case || 'Multilingual v2'}`,
            previewUrl: v.preview_url,
            labels: labelsObj,
            isUniversal: lang === 'unknown' || gender === 'universal'
          };
        });
        setElevenLabsVoices(mapped);
        setCatalogOwner({slot: activeKeySlot, key: isolatedEditing?projectIdentity:activeElevenLabsKey});
        notifyCatalogRef.current(`Загружено ${mapped.length} голосов из каталога ElevenLabs API!`, 'success');
      }
    } catch (err) {
      if (!current()) return;
      const msg = err instanceof Error ? err.message : 'Network error';
      setVoicesFetchError(
        `Не удалось загрузить каталог из сети ElevenLabs (${msg}). Каталог недоступен.`
      );
      notifyCatalogRef.current(`Ошибка сети ElevenLabs (${msg})`, 'info');
    } finally {
      if (current()) setLoadingVoices(false);
    }
  }, [activeElevenLabsKey, activeKeySlot, isolatedEditing,projectIdentity,projectExecute]);

  useEffect(() => {
    if (provider === 'elevenlabs') {
      void fetchElevenLabsVoicesCatalog();
    }
    return () => { ++catalogRequestVersion.current;catalogAbort.current?.abort(); };
  }, [provider, isolatedEditing, fetchElevenLabsVoicesCatalog]);

  const toggleFavoriteVoice = (voiceId: string) => {
    setFavoriteVoiceIds(prev =>
      prev.includes(voiceId) ? prev.filter(id => id !== voiceId) : [...prev, voiceId]
    );
  };

  const catalogVerified = (!isolatedEditing||!!projectIdentity) && !loadingVoices && catalogOwner?.slot === activeKeySlot && catalogOwner?.key === (isolatedEditing?projectIdentity:activeElevenLabsKey);
  const matchesVoiceSearch = (v: StudioVoiceItem) => `${v.name} ${v.description} ${v.lang}`.toLowerCase().includes(voiceSearch.trim().toLowerCase()) && (!favoritesOnly || favoriteVoiceIds.includes(v.id));
  const favoriteVoicesList = useMemo(() => {
    const allKnown = provider === 'edgetts' ? edgeCatalog : (isolatedEditing || catalogVerified ? elevenLabsVoices : []);
    const uniqueMap = new Map<string, StudioVoiceItem>();
    allKnown.forEach(item => {
      if (!uniqueMap.has(item.id)) uniqueMap.set(item.id, item);
    });
    return Array.from(uniqueMap.values()).filter(v => favoriteVoiceIds.includes(v.id) && matchesStrictVoice(v, selectedLanguage, genderFilter));
  }, [favoriteVoiceIds, elevenLabsVoices, edgeCatalog, provider, isolatedEditing, catalogVerified, selectedLanguage, genderFilter]);

  const allSelectableVoices = useMemo(
    () => [...renderedPrimaryVoices, ...renderedUniversalVoices],
    [renderedPrimaryVoices, renderedUniversalVoices]
  );

  const visibleCatalog = provider === 'edgetts' || isolatedEditing || catalogVerified;
  const visiblePrimary = visibleCatalog ? renderedPrimaryVoices.filter(matchesVoiceSearch) : [];
  const visibleUniversal = visibleCatalog ? renderedUniversalVoices.filter(matchesVoiceSearch) : [];
  const visibleCount = new Set([...visiblePrimary, ...visibleUniversal].map(v => v.id)).size;
  const controlVoice = allSelectableVoices.find(v => v.id === selectedVoiceId && v.provider === provider);
  const controlText = prepareVoiceScript(scriptText);
  React.useLayoutEffect(() => {
    return () => generationAbort.current?.abort();
  }, [scriptText, activeElevenLabsKey, activeKeySlot, selectedVoiceId, provider, isolatedEditing, edgeAccessToken, projectIdentity, onMasterVoiceoverReady]);
  const plannedSegments = useMemo(() => splitVoiceScript(controlText), [controlText]);
  const activeBalance = [subInfo1, subInfo2, subInfo3, subInfo4][activeKeySlot - 1];
  const remainingCredits = provider === 'elevenlabs' && activeBalance && !activeBalance.loading && !activeBalance.error ? Math.max(0, activeBalance.character_limit - activeBalance.character_count) : null;
  const controlChecks = [
    { label: 'Режим генерации / Generation mode', ok: (!isolatedEditing||!!projectIdentity) && (provider === 'elevenlabs' || edgeVoices.length > 0) },
    { label: 'API-ключ указан / Key entered', ok: isolatedEditing?!!projectIdentity:(provider === 'edgetts' ? Boolean(edgeAccessToken) : Boolean(activeElevenLabsKey)) },
    { label: 'Диктор выбран / Voice selected', ok: Boolean(controlVoice) && (provider === 'edgetts' ? edgeVoices.some(v => v.id === selectedVoiceId) : catalogVerified && elevenLabsVoices.some(v => v.id === selectedVoiceId)) },
    { label: 'Текст / Script', ok: /[\p{L}\p{N}]/u.test(controlText) },
  ];
  const controlCards = [
    ['Провайдер / Provider', provider === 'elevenlabs' ? 'ElevenLabs' : 'Edge TTS · Neural'],
    ['Аккаунт / Account', provider === 'elevenlabs' ? `#${activeKeySlot} · ${activeElevenLabsKey ? 'Ключ указан' : 'Нет ключа'}` : '—'],
    ['Баланс / Balance', 'См. панель аккаунтов / See accounts'],
    ['Диктор / Voice', controlVoice?.name || 'Не выбран'],
    ['Язык фильтра / Language', selectedLanguage],
    ['Аудио / Audio', isGeneratingMaster ? 'Генерация…' : generatedAudioUrl ? `Файл создан · ${generatedDurationSec.toFixed(1)} с` : 'Нет файла'],
  ];

  // Прослушивание демо-фразы голоса («▶ Прослушать демо»)
  const demoRequest = useRef<AbortController | null>(null);
  const demoObjectUrl = useRef<string | null>(null);
  const stopVoiceDemo = useCallback(() => {
    demoRequest.current?.abort();
    demoRequest.current = null;
    if (demoObjectUrl.current) URL.revokeObjectURL(demoObjectUrl.current);
    demoObjectUrl.current = null;
    const audio = audioPlayerRef.current;
    audioPlayerRef.current = null;
    if (audio) {
      audio.ontimeupdate = null;
      audio.ondurationchange = null;
      audio.onplay = null;
      audio.onpause = null;
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
    setPlayingDemoId(null);
    setDemoPaused(false);
    setDemoTime(0);
    setDemoDuration(0);
    setDemoName('');
  }, []);

  useEffect(() => {
    stopVoiceDemo();
    return stopVoiceDemo;
  }, [activeKeySlot, activeElevenLabsKey, provider, isolatedEditing, catalogVerified, edgeVoices, edgeAccessToken, projectIdentity, stopVoiceDemo]);

  useEffect(()=>{
    if(!isolatedEditing||!projectHub||!projectScope||grantIdentity===undefined)return;
    const invalidate=()=>{
      if(projectHub.grantIdentity(projectScope,projectAccount)===grantIdentity)return;
      stopVoiceDemo();generationAbort.current?.abort();catalogAbort.current?.abort();
      setProjectAccount('');
      refreshAccounts(v=>v+1);
    };
    const unsubscribe=projectHub.subscribe(invalidate);
    const timer=setTimeout(invalidate,Math.max(0,Math.min(2147483647,(selectedProjectAccount?.expiresAt??Date.now())-Date.now())));
    invalidate();
    return()=>{unsubscribe();clearTimeout(timer);};
  },[isolatedEditing,projectHub,projectScope,projectAccount,grantIdentity,selectedProjectAccount?.expiresAt,stopVoiceDemo]);

  const toggleDemoPause = () => {
    const audio = audioPlayerRef.current;
    if (!audio) return;
    if (!audio.paused) { audio.pause(); return; }
    void audio.play().catch(() => {
      if (audioPlayerRef.current !== audio) return;
      stopVoiceDemo();
      onNotify('Не удалось возобновить оригинальное демо', 'error');
    });
  };
  const formatDemoTime = (seconds: number) => `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${Math.floor(seconds % 60).toString().padStart(2, '0')}`;

  const handlePlayVoiceDemo = async (voice: StudioVoiceItem) => {
    if (isolatedEditing && (!projectIdentity||!projectHub||!projectScope||!projectHub.hasGrant(projectScope,projectAccount))) return;
    if (playingDemoId === voice.id && audioPlayerRef.current) { toggleDemoPause(); return; }
    stopVoiceDemo();
    if (provider === 'edgetts') {
      if (!edgeVoices.some(v => v.id === voice.id) || voice.provider !== provider) return;
      const controller = new AbortController();
      demoRequest.current = controller;
      try {
        const samples: Record<string,string> = {'Русский':'История хранит множество удивительных открытий.','Українська':'Історія зберігає багато дивовижних відкриттів.','Deutsch':'Die Geschichte birgt viele erstaunliche Entdeckungen.','Español':'La historia guarda muchos descubrimientos sorprendentes.','Français':'L’histoire recèle de nombreuses découvertes étonnantes.','English US':'History holds many remarkable discoveries.','English UK':'History holds many remarkable discoveries.'};
        const sample = samples[voice.language];
        if (!sample) throw new Error('Preview language unsupported');
        const result = await (isolatedEditing?projectExecute((secret,signal)=>generateEdgeAudio(sample,voice.id,signal,secret),controller.signal):generateEdgeAudio(sample, voice.id, controller.signal, edgeAccessToken));
        if (controller.signal.aborted || demoRequest.current !== controller) return;
        demoObjectUrl.current = URL.createObjectURL(result.blob);
        startDemoAudio(voice, demoObjectUrl.current);
      } catch { if (!controller.signal.aborted) onNotify('Edge TTS: демо недоступно', 'error'); }
      return;
    }
    if (provider !== 'elevenlabs' || !catalogVerified || !elevenLabsVoices.some(v => v.id === voice.id && v.previewUrl === voice.previewUrl)) {
      onNotify('Оригинальное демо недоступно для этого голоса', 'info');
      return;
    }
    let url: URL;
    try {
      url = new URL(voice.previewUrl || '');
      if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Invalid preview URL');
    } catch {
      onNotify('Оригинальное демо отсутствует или недоступно', 'info');
      return;
    }
    startDemoAudio(voice, url.href);
  };
  const startDemoAudio = (voice: StudioVoiceItem, source: string) => {
    const audio = new Audio(source);
    audioPlayerRef.current = audio;
    setPlayingDemoId(voice.id);
    setDemoName(voice.name);
    audio.ontimeupdate = () => { if (audioPlayerRef.current === audio) setDemoTime(Number.isFinite(audio.currentTime) ? audio.currentTime : 0); };
    audio.ondurationchange = () => { if (audioPlayerRef.current === audio) setDemoDuration(Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0); };
    audio.onplay = () => { if (audioPlayerRef.current === audio) setDemoPaused(false); };
    audio.onpause = () => { if (audioPlayerRef.current === audio) setDemoPaused(true); };
    const fail = () => {
      if (audioPlayerRef.current !== audio) return;
      stopVoiceDemo();
      onNotify('Не удалось воспроизвести оригинальное демо', 'error');
    };
    audio.onended = () => { if (audioPlayerRef.current === audio) stopVoiceDemo(); };
    audio.onerror = fail;
    void audio.play().catch(fail);
  };

  // Автоматический перевод чисел и дат в слова прописью + расстановка пауз и буквы «ё»
  const handleNormalizeNumbersAndPauses = () => {
    if (!scriptText.trim()) {
      onNotify('Введите или передайте текст сценария для подготовки дикторской разметки!', 'error');
      return;
    }

    let text = scriptText;

    const pauseTokens: string[] = [];
    text = text.replace(/\[(?:pause|пауза)\s+[\d.,]+s?с?\]/gi, m => {
      pauseTokens.push(m);
      return `__PAUSE_TOK_${pauseTokens.length - 1}__`;
    });

    text = text.replace(/\[(?:HOOK|THE BRIDGE|BODY SCRIPT|Shot|Visual)[^\]]*\]\s*/gi, '');

    const isCyrillic = /[а-яёА-ЯЁ]/.test(text);
    text = text.replace(/\b\d+\b/g, match => {
      const n = parseInt(match, 10);
      if (isNaN(n)) return match;
      return isCyrillic ? numberToRussianWordsSimple(n) : numberToEnglishWords(n);
    });

    YO_DICTIONARY.forEach(([regex, rep]) => {
      text = text.replace(regex, rep);
    });

    text = text.replace(/__PAUSE_TOK_(\d+)__/g, (_m, idx) => pauseTokens[Number(idx)] || '[pause 1.0s]');

    if (!/\[(?:pause|пауза)/i.test(text)) {
      text = text.replace(/\n\n+/g, '\n\n[pause 1.2s]\n\n');
    }

    onScriptTextChange(text.trim());
    onNotify(
      '🎙 Числа и даты переведены в слова прописью, расставлена буква «ё» и дикторские паузы [pause 1.2s]!',
      'success'
    );
  };

  // Кнопка «🎙 Сгенерировать master_voiceover.mp3 и подставить в манифест монтажа»
  const handleGenerateMasterVoiceover = async () => {
    if (isolatedEditing && !projectIdentity) { onNotify('Для генерации озвучивания подключите разрешённый аккаунт проекта', 'info'); return; }
    const cleanScript = scriptText.trim();
    if (!cleanScript) {
      onNotify('Текст сценария пуст — сначала введите или передайте сценарий из VerbaFlow!', 'error');
      return;
    }

    if (generationLock.current || localImportLock.current) return;
    generationLock.current = true;
    const controller = new AbortController();
    generationAbort.current = controller;
    setIsGeneratingMaster(true);
    try {
      if (provider === 'edgetts' && !edgeVoices.some(v => v.id === selectedVoiceId && matchesStrictVoice(v, selectedLanguage, genderFilter))) throw new Error('Выберите голос из актуального каталога Edge TTS.');
      if (provider === 'elevenlabs' && !isolatedEditing && !activeElevenLabsKey) throw new Error('Укажите API-ключ ElevenLabs.');
      if (provider === 'elevenlabs' && (!catalogVerified || !elevenLabsVoices.some(v => v.id === selectedVoiceId && matchesStrictVoice(v, selectedLanguage, genderFilter)))) throw new Error('Загрузите каталог активного аккаунта и выберите доступный голос.');
      if (!allSelectableVoices.some(v => v.id === selectedVoiceId && v.provider === provider)) throw new Error('Выберите доступный голос.');
      const cleanForTts = prepareVoiceScript(cleanScript);
      if (!cleanForTts || !/[\p{L}\p{N}]/u.test(cleanForTts)) throw new Error('Нет текста для озвучки.');
      const plan = splitVoiceScript(cleanForTts);
      const runKey=isolatedEditing?projectIdentity:provider==='elevenlabs'?activeElevenLabsKey:edgeAccessToken;
      const previous = segmentRun.current;
      const same = previous && previous.provider === provider && previous.text === cleanForTts && (previous.key===runKey && (isolatedEditing||provider==='edgetts'||previous.slot===activeKeySlot)) && previous.voice === selectedVoiceId;
      if (previous && !same) throw new Error('Сначала восстановите исходный сценарий, аккаунт и голос незавершённой сессии.');
      const run = same ? previous : {provider,text:cleanForTts,key:runKey,slot:provider === 'elevenlabs' ? activeKeySlot : 0,voice:selectedVoiceId,audio:[],uncertain:false};
      const estimatedRemaining = plan.slice(run.audio.length).reduce((n,s) => n + s.length, 0);
      if (provider === 'elevenlabs' && remainingCredits !== null && estimatedRemaining > remainingCredits) throw new Error('Недостаточно кредитов по последнему известному балансу.');
      if (run.uncertain && !window.confirm('Предыдущий запрос мог быть оплачен. Повторить незавершённый сегмент с риском повторного списания?')) return;
      segmentRun.current = run;
      const perform=async(secret:string,signal:AbortSignal)=>{
      const segments = await generateVoiceSegments(cleanForTts, async (segment) => {
      signal.throwIfAborted();
      if (provider === 'edgetts') return generateEdgeAudio(segment, selectedVoiceId, signal, secret);
      run.uncertain = true;
      const res = await fetch(
        `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(selectedVoiceId)}`,
        { method: 'POST', signal, ...(isolatedEditing?{redirect:'error' as const,credentials:'omit' as const}:{}), headers: { 'xi-api-key': secret, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
          body: JSON.stringify({ text: segment, model_id: 'eleven_multilingual_v2', voice_settings: { stability: 0.55, similarity_boost: 0.78 } }) }
      );
      if (!res.ok) throw new Error(`ElevenLabs HTTP ${res.status}`);
      const blob = await res.blob();
      if (!blob.size || !/^audio\/(mpeg|mp3)(?:;|$)/i.test(blob.type)) throw new Error('API не вернул MP3.');
      const bytes = new Uint8Array(await blob.slice(0, 3).arrayBuffer());
      if (!(bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) && !(bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) throw new Error('Некорректная сигнатура MP3.');
      const context = new AudioContext();
      let duration: number;
      try { duration = (await context.decodeAudioData(await blob.arrayBuffer())).duration; }
      finally { await context.close(); }
      if (!Number.isFinite(duration) || duration <= 0) throw new Error('Некорректная длительность аудио.');
      signal.throwIfAborted();
      run.uncertain = false;
      return {blob, duration};
      }, run.audio, (done,total) => setSegmentProgress({done,total}), signal);
      const master=await assembleVoiceAudio(segments, createVoiceMp3Encoder);signal.throwIfAborted();return master;
      };
      const {blob,duration}=await (isolatedEditing?projectExecute(perform,controller.signal):perform(runKey,controller.signal));
      controller.signal.throwIfAborted();
      if(isolatedEditing&&(!projectHub||!projectScope||projectHub.grantIdentity(projectScope,projectAccount)!==grantIdentity||!projectHub.listAccounts().some(a=>a.id===projectAccount&&a.instance===selectedProjectAccount?.instance)))throw new Error('Project account revoked');
      const file = new File([blob], 'master_voiceover.mp3', { type: 'audio/mpeg' });
      if(isolatedEditing){
        if(!onProjectVoiceAsset)throw new Error('Project asset storage unavailable');
        await onProjectVoiceAsset(file,duration,()=>!controller.signal.aborted&&!!projectHub&&!!projectScope&&projectHub.grantIdentity(projectScope,projectAccount)===grantIdentity&&projectHub.hasGrant(projectScope,projectAccount)&&projectHub.listAccounts().some(a=>a.id===projectAccount&&a.instance===selectedProjectAccount?.instance),provider);
      }
      controller.signal.throwIfAborted();
      if(isolatedEditing&&projectHub&&projectScope&&projectHub.grantIdentity(projectScope,projectAccount)!==grantIdentity)throw new Error('Project permission changed');
      const url = URL.createObjectURL(blob);
      if (generatedAudioUrl) URL.revokeObjectURL(generatedAudioUrl);
      setGeneratedAudioUrl(url);
      setOutputFileName(file.name);
      setGeneratedDurationSec(duration);
      onMasterVoiceoverReady(file.name, file, duration);
      segmentRun.current = null;
      onNotify(`${provider === 'elevenlabs' ? 'ElevenLabs' : 'Edge TTS'}: master_voiceover.mp3 (${duration.toFixed(1)} сек) готов.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      onNotify(`Ошибка генерации озвучки: ${msg}`, 'error');
    } finally {
      generationAbort.current = null;
      generationLock.current = false;
      setIsGeneratingMaster(false);
    }
  };

  // Bring an already recorded voiceover into the same production handoff.
  // Scoped projects keep their existing permission and persistent asset workflow.
  const importLocalVoiceover=async(file:File)=>{
    if(isolatedEditing||generationLock.current||localImportLock.current)return;
    if(!file.size||file.size>96*1024*1024||! /\.(mp3|wav|aac|m4a|flac|ogg|opus|webm)$/i.test(file.name)){
      onNotify('Выберите аудиофайл до 96 МБ.','error');return;
    }
    localImportLock.current=true;
    setImportingAudio(true);
    try{
      const context=new AudioContext();
      let duration:number;
      try{duration=(await context.decodeAudioData(await file.arrayBuffer())).duration;}
      finally{await context.close();}
      if(!Number.isFinite(duration)||duration<=0)throw new Error('Некорректная длительность аудио.');
      const url=URL.createObjectURL(file);
      if(generatedAudioUrl)URL.revokeObjectURL(generatedAudioUrl);
      setGeneratedAudioUrl(url);
      setOutputFileName(file.name);
      setGeneratedDurationSec(duration);
      onMasterVoiceoverReady(file.name,file,duration);
      onNotify('Локальная озвучка передана в Montage.','success');
    }catch(err){onNotify('Не удалось открыть аудио: '+(err instanceof Error?err.message:String(err)),'error');}
    finally{localImportLock.current=false;setImportingAudio(false);}
  };

  const handleDownloadMasterMp3 = () => {
    if (!generatedAudioUrl) return;
    const a = document.createElement('a');
    a.href = generatedAudioUrl;
    a.download = outputFileName;
    a.click();
    onNotify('📥 Файл '+outputFileName+' скачан на устройство!', 'success');
  };

  const [voicePanel,setVoicePanel]=useState("overview");
  return (
    <div className="bg-[#111622] border border-slate-800 rounded-2xl p-3 sm:p-5 space-y-4 min-w-0">
      {/* ШАПКА ДИКТОРСКОГО ЦЕХА (VOICE STUDIO) + КНОПКА «💾 СОХРАНИТЬ НАСТРОЙКИ» */}
      <header id="nexus-voice-overview" tabIndex={-1} aria-label="Nexus Voice premium header" className="min-w-0 rounded-2xl border border-indigo-400/25 bg-gradient-to-br from-[#111a30] via-[#0b101c] to-[#111622] p-3 sm:p-5 space-y-4">
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <div className="shrink-0 rounded-xl border border-indigo-400/30 bg-indigo-500/15 p-2.5">
              <Mic aria-hidden="true" className="h-6 w-6 text-indigo-300" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-semibold tracking-wider text-indigo-300">STORY NEXUS STUDIO · V9.0</p>
              <h2 className="text-xl font-bold text-slate-100 sm:text-2xl">Nexus Voice</h2>
              <p className="text-xs text-slate-400">Студия озвучки / Narration Studio</p>
            </div>
          </div>
          <span role="status" className="max-w-full break-words rounded-lg border border-slate-700 bg-slate-900/70 px-3 py-2 text-xs text-slate-200">{provider === 'elevenlabs' ? 'ElevenLabs · API' : 'Edge TTS · Neural'}</span>
        </div>
        <p className="text-xs leading-relaxed text-slate-400">Управление дикторами, аккаунтами и подготовкой звуковой дорожки. Генерация доступна через ElevenLabs с действующим ключом или через настроенный сервер Edge TTS.</p>

        {isolatedEditing&&projectConnection&&<div className="w-full min-w-0 max-w-full break-words rounded-xl border border-slate-700 p-3 space-y-2">
          <label className="grid min-w-0 gap-1">Аккаунт проекта / Project account
            <select className="block w-full min-w-0 max-w-full" aria-label="Project voice account" value={selectedProjectAccount?.id??''} onChange={e=>setProjectAccount(e.currentTarget.value)}>
              <option value="">Выберите разрешённый аккаунт / Select granted account</option>
              {projectAccounts.map((a,i)=><option key={a.id} value={a.id}>{a.provider} · #{i+1}</option>)}
            </select>
          </label>
          <p>{projectIdentity?(projectHealth?.status??'Checking…'):'Требуется разрешение Connection Hub / Connection Hub grant required'}</p>
          {projectIdentity&&projectHealth?.usage&&<p>Остаток / Remaining: {Math.max(0,projectHealth.usage.limit-projectHealth.usage.used)}</p>}
        </div>}
        {provider === 'edgetts' && !isolatedEditing && <div className="flex flex-wrap items-center gap-2">
          <input type="password" autoComplete="off" aria-label="Edge TTS access token" placeholder="Edge TTS access token" value={edgeTokenDraft} onChange={e=>setEdgeTokenDraft(e.target.value)} className="rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm" />
          <button type="button" onClick={()=>{setEdgeAccessToken(edgeTokenDraft.trim());setEdgeTokenDraft('');}} disabled={!edgeTokenDraft.trim()}>Подключить Edge</button>
          <button type="button" onClick={()=>{setEdgeAccessToken('');setEdgeTokenDraft('');}}>Отключить Edge</button>
          <span className="text-xs text-slate-400">{edgeCatalogError || (edgeVoices.length ? 'Каталог подключён' : 'Токен хранится только в памяти сессии')}</span>
        </div>}
        <div className="flex flex-wrap items-center gap-3">
          {/* Скрытый/синхронизированный селектор движка #voice_engine_select + кнопки */}
          <select
            id="voice_engine_select"
            value={provider}
            onChange={e => handleProviderChange(e.target.value as VoiceProvider)}
            className="sr-only"
            aria-label="Движок озвучки"
          >
            <option value="elevenlabs">elevenlabs</option>
            <option value="edgetts">edgetts</option>
          </select>

          <div className="flex flex-wrap items-center gap-2 bg-[#0b0f17] p-1.5 rounded-xl border border-slate-800">
            <button
              type="button"
              onClick={() => handleProviderChange('elevenlabs')}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                provider === 'elevenlabs'
                  ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              🎬 ElevenLabs API (Кинематографичный / AI)
            </button>
            <button
              type="button"
              onClick={() => handleProviderChange('edgetts')}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                provider === 'edgetts'
                  ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              ⚡ Microsoft Edge TTS (Neural)
            </button>
          </div>

          {/* Кнопка «💾 Сохранить настройки» (localStorage: aether_voice_settings) */}
          <button
            type="button"
            onClick={saveVoiceStudioSettings}
            className="bg-gradient-to-r from-amber-500 to-emerald-500 hover:from-amber-400 hover:to-emerald-400 text-slate-950 font-bold px-4 py-2.5 rounded-xl text-xs flex items-center gap-2 shadow-lg shadow-amber-500/20 cursor-pointer transition"
          >
            <Save className="w-4 h-4" />
            <span>💾 Сохранить настройки</span>
          </button>
        </div>
      </header>

      <nav aria-label="Nexus Voice navigation" className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-2 rounded-xl border border-slate-800 bg-[#0b0f17] p-2">
        {[
          ["overview", "Обзор / Overview"],
          ["accounts", "Аккаунты / Accounts"],
          ["library", "Дикторы / Voice Library"],
          ["script", "Сценарий / Script"],
          ["generation", "Генерация и аудио / Generation & Audio"],
        ].map(([id, label]) => (
          <button key={id} type="button" aria-pressed={voicePanel===id} onClick={() => setVoicePanel(id)} className={`min-w-0 break-words rounded-lg border px-3 py-2 text-left text-xs text-slate-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400 ${voicePanel===id?"border-cyan-400 bg-cyan-950/70":"border-slate-700 bg-slate-900 hover:border-indigo-400"}`}>{label}</button>
        ))}
      </nav>

      <section style={{display:voicePanel==="overview"?undefined:"none"}} aria-label="Nexus Voice Control Center" className="min-w-0 rounded-2xl border border-indigo-400/20 bg-[#0b0f17] p-3 sm:p-5 space-y-3">
        <h3 className="text-sm font-semibold text-indigo-300">Центр управления / Voice Control Center</h3>
        <dl className="grid min-w-0 grid-cols-2 lg:grid-cols-3 gap-2">
          {controlCards.map(([label, value]) => (
            <div key={label} className="min-w-0 rounded-lg border border-slate-800 bg-slate-900 p-3">
              <dt className="text-xs text-slate-400">{label}</dt>
              <dd className="break-words text-sm font-semibold text-slate-100">{value}</dd>
            </div>
          ))}
        </dl>
        <h4 className="text-xs font-semibold text-slate-200">Предварительная проверка / Preflight</h4>
        <ul className="grid min-w-0 grid-cols-1 sm:grid-cols-2 gap-2">
          {controlChecks.map(({label, ok}) => (
            <li key={label} className="flex min-w-0 items-start gap-2 text-xs text-slate-300">
              {ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" /> : <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />}
              <span className="break-words">{label} · {ok ? 'OK' : 'Не готово'}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-slate-400">Локальная проверка: действительность ключа, доступность голоса и квота подтверждаются только API.</p>
      </section>

      {/* 1. МУЛЬТИ-АККАУНТ ELEVENLABS (2 API-КЛЮЧА С РАДИОКНОПКАМИ И БАЛАНСОМ СИМВОЛОВ) */}
      <div style={{display:voicePanel==="accounts"?undefined:"none"}} id="nexus-voice-accounts" tabIndex={-1} role="region" aria-label="Voice accounts" className="scroll-mt-4 bg-[#0b0f17] border border-amber-500/30 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Key className="w-4 h-4 text-amber-400" />
            <h3 className="text-xs font-bold text-slate-100 uppercase tracking-wider">
              1. Мульти-аккаунт ElevenLabs (Сохранение в aether_voice_settings + Баланс символов GET /v1/user/subscription)
            </h3>
          </div>
          <span className="text-[11px] font-mono text-amber-300">
            Активный аккаунт: Account #{activeKeySlot}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* ElevenLabs API Key #1 (#eleven_key_1) */}
          <div
            className={`rounded-xl border p-4 space-y-3 transition ${
              activeKeySlot === 1
                ? 'bg-amber-500/10 border-amber-400/60'
                : 'bg-slate-900/70 border-slate-800'
            }`}
          >
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-xs font-bold text-amber-300 cursor-pointer">
                <input
                  type="radio"
                  name="eleven_account"
                  value="1"
                  checked={activeKeySlot === 1}
                  onChange={() => setActiveKeySlot(1)}
                  className="accent-amber-500 w-4 h-4"
                />
                <span>ElevenLabs Account 1 (Основной API-ключ)</span>
              </label>
              <button
                type="button"
                disabled={isolatedEditing || !apiKey1.trim() || !!subInfo1?.loading}
                onClick={() => fetchSubscriptionBalance(1, apiKey1)}
                className="text-[11px] bg-slate-800 hover:bg-slate-700 text-amber-300 px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${subInfo1?.loading ? 'animate-spin' : ''}`} />
                Проверить баланс
              </button>
            </div>

            <input
              id="eleven_key_1"
              type="password"
              value={apiKey1}
              disabled={isolatedEditing} onChange={e => { ++balanceRequestVersion.current[0]; setSubInfo1(null); setApiKey1(e.target.value); }}
              placeholder="sk_... (введите ElevenLabs API Key #1)"
              className="w-full bg-slate-950 border border-slate-700 focus:border-amber-400 rounded-lg px-3 py-2 text-xs font-mono text-slate-200 outline-none"
            />

            <div className="flex items-center justify-between text-[11px] font-mono">
              {subInfo1 ? (
                subInfo1.loading ? (
                  <span className="text-slate-400">Загрузка баланса…</span>
                ) : subInfo1.error ? (
                  <span className="text-rose-400">{subInfo1.error}</span>
                ) : (
                  <span className="text-emerald-300">
                    {subInfo1.tier && <span>Тариф: {subInfo1.tier} · </span>}
                    Использовано: <strong>{subInfo1.character_count.toLocaleString()}</strong> /{' '}
                    <strong>{subInfo1.character_limit.toLocaleString()}</strong> симв. (Остаток:{' '}
                    {Math.max(0, subInfo1.character_limit - subInfo1.character_count).toLocaleString()})
                    {subInfo1.character_limit > 0 && <span className="block mt-2">
                      Осталось {Math.max(0, 100 * (1 - subInfo1.character_count / subInfo1.character_limit)).toFixed(1)}%
                      <progress className="block w-full mt-1" aria-label="Остаток кредитов аккаунта 1" max={100} value={Math.max(0, 100 * (1 - subInfo1.character_count / subInfo1.character_limit))} />
                    </span>}
                  </span>
                )
              ) : (
                <span className="text-slate-500">
                  Нажмите «Проверить баланс» для запроса к /v1/user/subscription
                </span>
              )}
            </div>
          </div>

          {/* ElevenLabs API Key #2 (#eleven_key_2) */}
          <div
            className={`rounded-xl border p-4 space-y-3 transition ${
              activeKeySlot === 2
                ? 'bg-amber-500/10 border-amber-400/60'
                : 'bg-slate-900/70 border-slate-800'
            }`}
          >
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-xs font-bold text-amber-300 cursor-pointer">
                <input
                  type="radio"
                  name="eleven_account"
                  value="2"
                  checked={activeKeySlot === 2}
                  onChange={() => setActiveKeySlot(2)}
                  className="accent-amber-500 w-4 h-4"
                />
                <span>ElevenLabs Account 2 (Резервный API-ключ)</span>
              </label>
              <button
                type="button"
                disabled={isolatedEditing || !apiKey2.trim() || !!subInfo2?.loading}
                onClick={() => fetchSubscriptionBalance(2, apiKey2)}
                className="text-[11px] bg-slate-800 hover:bg-slate-700 text-amber-300 px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${subInfo2?.loading ? 'animate-spin' : ''}`} />
                Проверить баланс
              </button>
            </div>

            <input
              id="eleven_key_2"
              type="password"
              value={apiKey2}
              disabled={isolatedEditing} onChange={e => { ++balanceRequestVersion.current[1]; setSubInfo2(null); setApiKey2(e.target.value); }}
              placeholder="sk_... (введите ElevenLabs API Key #2)"
              className="w-full bg-slate-950 border border-slate-700 focus:border-amber-400 rounded-lg px-3 py-2 text-xs font-mono text-slate-200 outline-none"
            />

            <div className="flex items-center justify-between text-[11px] font-mono">
              {subInfo2 ? (
                subInfo2.loading ? (
                  <span className="text-slate-400">Загрузка баланса…</span>
                ) : subInfo2.error ? (
                  <span className="text-rose-400">{subInfo2.error}</span>
                ) : (
                  <span className="text-emerald-300">
                    {subInfo2.tier && <span>Тариф: {subInfo2.tier} · </span>}
                    Использовано: <strong>{subInfo2.character_count.toLocaleString()}</strong> /{' '}
                    <strong>{subInfo2.character_limit.toLocaleString()}</strong> симв. (Остаток:{' '}
                    {Math.max(0, subInfo2.character_limit - subInfo2.character_count).toLocaleString()})
                    {subInfo2.character_limit > 0 && <span className="block mt-2">
                      Осталось {Math.max(0, 100 * (1 - subInfo2.character_count / subInfo2.character_limit)).toFixed(1)}%
                      <progress className="block w-full mt-1" aria-label="Остаток кредитов аккаунта 2" max={100} value={Math.max(0, 100 * (1 - subInfo2.character_count / subInfo2.character_limit))} />
                    </span>}
                  </span>
                )
              ) : (
                <span className="text-slate-500">
                  Нажмите «Проверить баланс»
                </span>
              )}
            </div>
          </div>
          {/* ElevenLabs API Key #3 (#eleven_key_3) */}
          <div
            className={`rounded-xl border p-4 space-y-3 transition ${
              activeKeySlot === 3
                ? 'bg-amber-500/10 border-amber-400/60'
                : 'bg-slate-900/70 border-slate-800'
            }`}
          >
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-xs font-bold text-amber-300 cursor-pointer">
                <input
                  type="radio"
                  name="eleven_account"
                  value="3"
                  checked={activeKeySlot === 3}
                  onChange={() => setActiveKeySlot(3)}
                  className="accent-amber-500 w-4 h-4"
                />
                <span>ElevenLabs Account 3 (Резервный API-ключ)</span>
              </label>
              <button
                type="button"
                disabled={isolatedEditing || !apiKey3.trim() || !!subInfo3?.loading}
                onClick={() => fetchSubscriptionBalance(3, apiKey3)}
                className="text-[11px] bg-slate-800 hover:bg-slate-700 text-amber-300 px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${subInfo3?.loading ? 'animate-spin' : ''}`} />
                Проверить баланс
              </button>
            </div>

            <input
              id="eleven_key_3"
              type="password"
              value={apiKey3}
              disabled={isolatedEditing} onChange={e => { ++balanceRequestVersion.current[2]; setSubInfo3(null); setApiKey3(e.target.value); }}
              placeholder="sk_... (введите ElevenLabs API Key #3)"
              className="w-full bg-slate-950 border border-slate-700 focus:border-amber-400 rounded-lg px-3 py-2 text-xs font-mono text-slate-200 outline-none"
            />

            <div className="flex items-center justify-between text-[11px] font-mono">
              {subInfo3 ? (
                subInfo3.loading ? (
                  <span className="text-slate-400">Загрузка баланса…</span>
                ) : subInfo3.error ? (
                  <span className="text-rose-400">{subInfo3.error}</span>
                ) : (
                  <span className="text-emerald-300">
                    {subInfo3.tier && <span>Тариф: {subInfo3.tier} · </span>}
                    Использовано: <strong>{subInfo3.character_count.toLocaleString()}</strong> /{' '}
                    <strong>{subInfo3.character_limit.toLocaleString()}</strong> симв. (Остаток:{' '}
                    {Math.max(0, subInfo3.character_limit - subInfo3.character_count).toLocaleString()})
                    {subInfo3.character_limit > 0 && <span className="block mt-2">
                      Осталось {Math.max(0, 100 * (1 - subInfo3.character_count / subInfo3.character_limit)).toFixed(1)}%
                      <progress className="block w-full mt-1" aria-label="Остаток кредитов аккаунта 3" max={100} value={Math.max(0, 100 * (1 - subInfo3.character_count / subInfo3.character_limit))} />
                    </span>}
                  </span>
                )
              ) : (
                <span className="text-slate-500">
                  Нажмите «Проверить баланс»
                </span>
              )}
            </div>
          </div>
          {/* ElevenLabs API Key #4 (#eleven_key_4) */}
          <div
            className={`rounded-xl border p-4 space-y-3 transition ${
              activeKeySlot === 4
                ? 'bg-amber-500/10 border-amber-400/60'
                : 'bg-slate-900/70 border-slate-800'
            }`}
          >
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-xs font-bold text-amber-300 cursor-pointer">
                <input
                  type="radio"
                  name="eleven_account"
                  value="4"
                  checked={activeKeySlot === 4}
                  onChange={() => setActiveKeySlot(4)}
                  className="accent-amber-500 w-4 h-4"
                />
                <span>ElevenLabs Account 4 (Резервный API-ключ)</span>
              </label>
              <button
                type="button"
                disabled={isolatedEditing || !apiKey4.trim() || !!subInfo4?.loading}
                onClick={() => fetchSubscriptionBalance(4, apiKey4)}
                className="text-[11px] bg-slate-800 hover:bg-slate-700 text-amber-300 px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${subInfo4?.loading ? 'animate-spin' : ''}`} />
                Проверить баланс
              </button>
            </div>

            <input
              id="eleven_key_4"
              type="password"
              value={apiKey4}
              disabled={isolatedEditing} onChange={e => { ++balanceRequestVersion.current[3]; setSubInfo4(null); setApiKey4(e.target.value); }}
              placeholder="sk_... (введите ElevenLabs API Key #4)"
              className="w-full bg-slate-950 border border-slate-700 focus:border-amber-400 rounded-lg px-3 py-2 text-xs font-mono text-slate-200 outline-none"
            />

            <div className="flex items-center justify-between text-[11px] font-mono">
              {subInfo4 ? (
                subInfo4.loading ? (
                  <span className="text-slate-400">Загрузка баланса…</span>
                ) : subInfo4.error ? (
                  <span className="text-rose-400">{subInfo4.error}</span>
                ) : (
                  <span className="text-emerald-300">
                    {subInfo4.tier && <span>Тариф: {subInfo4.tier} · </span>}
                    Использовано: <strong>{subInfo4.character_count.toLocaleString()}</strong> /{' '}
                    <strong>{subInfo4.character_limit.toLocaleString()}</strong> симв. (Остаток:{' '}
                    {Math.max(0, subInfo4.character_limit - subInfo4.character_count).toLocaleString()})
                    {subInfo4.character_limit > 0 && <span className="block mt-2">
                      Осталось {Math.max(0, 100 * (1 - subInfo4.character_count / subInfo4.character_limit)).toFixed(1)}%
                      <progress className="block w-full mt-1" aria-label="Остаток кредитов аккаунта 4" max={100} value={Math.max(0, 100 * (1 - subInfo4.character_count / subInfo4.character_limit))} />
                    </span>}
                  </span>
                )
              ) : (
                <span className="text-slate-500">
                  Нажмите «Проверить баланс»
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 2. КАСКАДНЫЙ ФИЛЬТР ГОЛОСОВ (ЯЗЫК + ПОЛ) И БЛОК ⭐ ИЗБРАННЫЕ ГОЛОСА */}
      <div className="min-w-0 space-y-3" style={{display:["library","script","generation"].includes(voicePanel)?undefined:"none"}}>
        <div style={{display:voicePanel==="library"?undefined:"none"}} id="nexus-voice-library" tabIndex={-1} role="region" aria-label="Voice library" className="scroll-mt-4 min-w-0 xl:col-span-2 bg-[#0b0f17] border border-indigo-400/20 rounded-2xl p-3 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-emerald-400" />
              <h3 className="text-xs font-bold text-slate-100 uppercase tracking-wider">
                2. Каскадный фильтр голосов ({provider === 'edgetts' ? 'Microsoft Edge TTS Neural' : 'ElevenLabs Voices'})
              </h3>
            </div>

            {/* Табы фильтрации по полу + синхронизированный #voice_gender_select */}
            <div className="flex items-center gap-1.5 bg-slate-900 p-1 rounded-xl border border-slate-800 text-xs">
              <select
                id="voice_gender_select"
                value={genderFilter}
                onChange={e => handleGenderTabClick(e.target.value as VoiceGenderFilter)}
                className="sr-only"
                aria-label="Пол диктора"
              >
                <option value="all">all</option>
                <option value="male">male</option>
                <option value="female">female</option>
              </select>

              <button
                type="button"
                onClick={() => handleGenderTabClick('all')}
                className={`px-3 py-1 rounded-lg font-bold transition cursor-pointer ${
                  genderFilter === 'all'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                [ Все ]
              </button>
              <button
                type="button"
                onClick={() => handleGenderTabClick('male')}
                className={`px-3 py-1 rounded-lg font-bold transition cursor-pointer ${
                  genderFilter === 'male'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                [ 👨 Мужские ]
              </button>
              <button
                type="button"
                onClick={() => handleGenderTabClick('female')}
                className={`px-3 py-1 rounded-lg font-bold transition cursor-pointer ${
                  genderFilter === 'female'
                    ? 'bg-pink-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                [ 👩 Женские ]
              </button>
            </div>
          </div>

          {/* Селекторы #voice_lang_select и #voice_id_select */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-slate-900/70 border border-slate-800/90 rounded-xl p-3">
            <div className="space-y-1">
              <label htmlFor="voice_lang_select" className="text-[10px] font-bold uppercase text-slate-400 block">
                Язык озвучки (#voice_lang_select):
              </label>
              <select
                id="voice_lang_select"
                value={selectedLanguage}
                onChange={e => handleLanguageChange(e.target.value as VoiceLanguage)}
                className="w-full bg-slate-950 border border-slate-700 focus:border-emerald-400 rounded-lg px-3 py-2 text-xs font-semibold text-emerald-300 outline-none"
              >
                <option value="all">Все языки (All Languages)</option>
                <option value="English US">English US (en-US)</option>
                <option value="English UK">English UK (en-GB)</option>
                <option value="Русский">Русский (ru)</option>
                <option value="Українська">Українська (uk)</option>
                <option value="Español">Español (es)</option>
                <option value="Deutsch">Deutsch (de)</option>
                <option value="Français">Français (fr)</option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="voice_id_select" className="text-[10px] font-bold uppercase text-slate-400 block">
                Выбор диктора (#voice_id_select):
              </label>
              <select
                id="voice_id_select"
                value={selectedVoiceId}
                onChange={e => setSelectedVoiceId(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 focus:border-amber-400 rounded-lg px-3 py-2 text-xs font-semibold text-amber-300 outline-none"
              >
                {allSelectableVoices.length === 0 ? (
                  <option value="">Голоса не найдены по фильтру</option>
                ) : (
                  allSelectableVoices.map(v => (
                    <option key={`opt-${v.id}`} value={v.id}>
                      {v.name} ({v.gender || 'neutral'}, {v.language || 'universal'})
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          {/* Кнопки быстрого переключения языка + обновление каталога ElevenLabs */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                'all',
                'English US',
                'English UK',
                'Русский',
                'Українська',
                'Español',
                'Deutsch',
                'Français'
              ] as VoiceLanguage[]
            ).map(lang => (
              <button
                key={lang}
                type="button"
                onClick={() => handleLanguageChange(lang)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                  selectedLanguage === lang
                    ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {lang === 'all' ? 'Все языки' : lang}
              </button>
            ))}

            {provider === 'elevenlabs' && (
              <button
                type="button"
                onClick={fetchElevenLabsVoicesCatalog}
                disabled={loadingVoices}
                className="ml-auto bg-slate-800 hover:bg-slate-700 text-amber-300 px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingVoices ? 'animate-spin' : ''}`} />
                {loadingVoices ? 'Загрузка голосов...' : 'Обновить GET /v1/voices'}
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-2 items-center">
            <input aria-label="Search voices" placeholder="Поиск голосов..." value={voiceSearch} onChange={e => setVoiceSearch(e.target.value)} className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 flex-1" />
            <label className="text-xs text-slate-300"><input type="checkbox" checked={favoritesOnly} onChange={e => setFavoritesOnly(e.target.checked)} /> Только избранное</label>
            <span className="text-xs text-slate-400">{isolatedEditing ? 'Студийные пресеты' : provider === 'edgetts' ? 'Microsoft Neural API' : catalogVerified ? `API · Account #${activeKeySlot}` : 'Каталог не подтверждён'}</span>
          </div>
          {loadingVoices && (
            <div className="bg-amber-500/10 border border-amber-500/40 rounded-xl p-3.5 flex items-center gap-3 text-xs text-amber-300">
              <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
              <span className="font-semibold">
                Загрузка голосов из ElevenLabs API (/v1/voices)...
              </span>
            </div>
          )}

          {voicesFetchError && !loadingVoices && provider === 'elevenlabs' && (
            <div className="bg-rose-500/10 border border-rose-500/30 rounded-xl p-3 flex items-center gap-2.5 text-xs text-rose-300">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{voicesFetchError}</span>
            </div>
          )}

          {/* Блок «⭐ Избранные голоса» вверху списка */}
          {favoriteVoicesList.length > 0 && (
            <div className="bg-amber-500/5 border border-amber-500/30 rounded-xl p-3.5 space-y-2">
              <span className="text-[11px] font-bold uppercase text-amber-400 flex items-center gap-1.5">
                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" /> ⭐ Избранные голоса (favorites)
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {favoriteVoicesList.filter(matchesVoiceSearch).map(v => {
                  const isSelected = selectedVoiceId === v.id;
                  const isPlaying = playingDemoId === v.id && !demoPaused;
                  return (
                    <div
                      key={`fav-${v.id}`}
                      onClick={() => setSelectedVoiceId(v.id)}
                      className={`flex items-center justify-between gap-2 p-2.5 rounded-lg border text-xs cursor-pointer transition ${
                        isSelected
                          ? 'bg-amber-500/20 border-amber-400 text-slate-100'
                          : 'bg-slate-900/90 border-slate-800 text-slate-300 hover:border-amber-500/40'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-bold truncate flex items-center gap-1.5">
                          <span>
                            {v.gender === 'male' ? '👨' : v.gender === 'female' ? '👩' : '🌐'}
                          </span>
                          <span>{v.name}</span>
                        </div>
                        <span className="text-[10px] text-slate-400">{v.language}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            handlePlayVoiceDemo(v);
                          }}
                          disabled={(isolatedEditing && !projectIdentity) || (provider === 'edgetts' ? !edgeVoices.some(x => x.id === v.id) : !catalogVerified || !v.previewUrl)}
                          title={!v.previewUrl ? 'Оригинальное демо отсутствует' : 'Оригинальное демо ElevenLabs'}
                          className="bg-slate-800 hover:bg-slate-700 text-emerald-300 px-2 py-1 rounded text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          {isPlaying ? <span aria-hidden="true">Ⅱ</span> : <Play className="w-3 h-3" />}
                          Демо
                        </button>
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            toggleFavoriteVoice(v.id);
                          }}
                          className="p-1 text-amber-400 hover:text-amber-300 cursor-pointer"
                          title="Убрать из избранного"
                        >
                          <Star className="w-4 h-4 fill-amber-400" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {playingDemoId && (provider === 'edgetts' ? edgeVoices.length > 0 : catalogVerified) && (
            <section aria-label="Original voice preview player" className="rounded-xl border border-indigo-500/30 bg-slate-900 p-3 space-y-2">
              <div className="text-xs text-indigo-300">{provider === 'edgetts' ? 'Edge Neural Preview' : 'Original ElevenLabs Preview'}</div>
              <div className="text-sm font-bold text-slate-100">{demoName}</div>
              <progress aria-label="Preview progress" className="w-full accent-indigo-500" max={demoDuration || 1} value={Math.min(demoTime, demoDuration || 1)} />
              <div className="flex justify-between text-xs text-slate-400"><span>{formatDemoTime(demoTime)}</span><span>{demoDuration ? formatDemoTime(demoDuration) : '--:--'}</span></div>
              <div className="flex gap-2">
                <button type="button" onClick={toggleDemoPause} className="rounded bg-indigo-600 px-3 py-1 text-xs text-white">{demoPaused ? 'Play' : 'Pause'}</button>
                <button type="button" onClick={stopVoiceDemo} className="rounded bg-slate-700 px-3 py-1 text-xs text-white">Stop</button>
              </div>
            </section>
          )}
          <div role="status" aria-label="Matching voice count" className="text-xs text-slate-300">Подходящих голосов: {visibleCount}</div>
          {!loadingVoices && visibleCount === 0 && <div className="rounded-xl border border-slate-700 p-4 text-sm text-slate-400" role="status">{visibleCatalog ? 'Подходящих голосов нет. Измените фильтры или поисковый запрос.' : 'Каталог активного аккаунта не подтверждён. Подключите аккаунт или обновите каталог.'}</div>}
          {/* Основной список отфильтрованных голосов по языку и полу */}
          <div className="space-y-3 max-h-80 overflow-y-auto custom-scroll pr-1">
            {visiblePrimary.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {visiblePrimary.map(voice => {
                  const isFav = favoriteVoiceIds.includes(voice.id);
                  const isSelected = selectedVoiceId === voice.id;
                  const isPlaying = playingDemoId === voice.id && !demoPaused;

                  return (
                    <div
                      key={voice.id}
                      onClick={() => setSelectedVoiceId(voice.id)}
                      className={`p-3.5 rounded-xl border flex flex-col justify-between gap-2.5 cursor-pointer transition ${
                        isSelected
                          ? 'bg-emerald-500/15 border-emerald-400/70 shadow-[0_0_15px_rgba(52,211,153,0.15)]'
                          : 'bg-slate-900/80 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-slate-100 flex items-center gap-1.5">
                            <span>{voice.gender === 'male' ? '👨' : voice.gender === 'female' ? '👩' : '🌐'}</span>
                            <span>{voice.name}</span>
                          </div>
                          <p className="text-[11px] text-slate-400 mt-0.5">{voice.description}</p>
                        </div>
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            toggleFavoriteVoice(voice.id);
                          }}
                          className="text-slate-400 hover:text-amber-400 p-1 cursor-pointer"
                          title="Добавить / убрать из Избранного"
                        >
                          <Star
                            className={`w-4 h-4 ${
                              isFav ? 'fill-amber-400 text-amber-400' : 'text-slate-500'
                            }`}
                          />
                        </button>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
                        <span className="text-[10px] font-mono text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded">
                          {voice.language === 'unknown' ? 'Язык не подтверждён' : voice.language}
                        </span>

                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            handlePlayVoiceDemo(voice);
                          }}
                          disabled={(isolatedEditing && !projectIdentity) || (provider === 'edgetts' ? !edgeVoices.some(x => x.id === voice.id) : !catalogVerified || !voice.previewUrl)}
                          title={!voice.previewUrl ? 'Оригинальное демо отсутствует' : 'Оригинальное демо ElevenLabs'}
                          className="bg-slate-800 hover:bg-slate-700 text-amber-300 px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition"
                        >
                          {isPlaying ? (
                            <>
                              <span aria-hidden="true">Ⅱ</span> Пауза
                            </>
                          ) : (
                            <>
                              <Play className="w-3 h-3 fill-current" /> ▶ Прослушать демо
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Категория «Другие / Универсальные» */}
            {visibleUniversal.length > 0 && (
              <div className="pt-2 space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-indigo-300">
                  <Globe className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Голоса с неподтверждёнными метаданными</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {visibleUniversal.map(voice => {
                    const isFav = favoriteVoiceIds.includes(voice.id);
                    const isSelected = selectedVoiceId === voice.id;
                    const isPlaying = playingDemoId === voice.id && !demoPaused;

                    return (
                      <div
                        key={`univ-${voice.id}`}
                        onClick={() => setSelectedVoiceId(voice.id)}
                        className={`p-3.5 rounded-xl border flex flex-col justify-between gap-2.5 cursor-pointer transition ${
                          isSelected
                            ? 'bg-indigo-500/20 border-indigo-400/70'
                            : 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-xs font-bold text-slate-100 flex items-center gap-1.5">
                              <span>
                                {voice.gender === 'male'
                                  ? '👨'
                                  : voice.gender === 'female'
                                  ? '👩'
                                  : '🌐'}
                              </span>
                              <span>{voice.name}</span>
                            </div>
                            <p className="text-[11px] text-slate-400 mt-0.5">{voice.description}</p>
                          </div>
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              toggleFavoriteVoice(voice.id);
                            }}
                            className="text-slate-400 hover:text-amber-400 p-1 cursor-pointer"
                          >
                            <Star
                              className={`w-4 h-4 ${
                                isFav ? 'fill-amber-400 text-amber-400' : 'text-slate-500'
                              }`}
                            />
                          </button>
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
                          <span className="text-[10px] font-mono text-indigo-300 bg-indigo-500/10 border border-indigo-500/30 px-2 py-0.5 rounded">
                            Другие / Универсальные
                          </span>

                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              handlePlayVoiceDemo(voice);
                            }}
                            disabled={(isolatedEditing && !projectIdentity) || (provider === 'edgetts' ? !edgeVoices.some(x => x.id === voice.id) : !catalogVerified || !voice.previewUrl)}
                            title={!voice.previewUrl ? 'Оригинальное демо отсутствует' : 'Оригинальное демо ElevenLabs'}
                            className="bg-slate-800 hover:bg-slate-700 text-amber-300 px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition"
                          >
                            {isPlaying ? (
                              <>
                                <span aria-hidden="true">Ⅱ</span> Пауза
                              </>
                            ) : (
                              <>
                                <Play className="w-3 h-3 fill-current" /> ▶ Прослушать демо
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 3. ПРАВАЯ КОЛОНКА: ДИКТОРСКАЯ ПОДГОТОВКА ТЕКСТА + ГЕНЕРАЦИЯ MASTER_VOICEOVER.MP3 */}
        <div style={{display:["script","generation"].includes(voicePanel)?undefined:"none"}} id="nexus-voice-script" tabIndex={-1} role="region" aria-label="Voice script" className="scroll-mt-4 min-w-0 bg-[#0b0f17] border border-indigo-400/20 rounded-2xl p-3 sm:p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3" style={{display:voicePanel==="script"?undefined:"none"}}>
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <span className="text-xs font-bold text-amber-400 uppercase flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" /> Сценарий / Narration Script
              </span>
              <span className="text-[10px] font-mono bg-amber-500/15 border border-amber-500/30 text-amber-300 px-2 py-0.5 rounded">
                master_voiceover.mp3
              </span>
            </div>

            <button
              type="button"
              onClick={handleNormalizeNumbersAndPauses}
              className="w-full bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/50 text-indigo-200 font-bold py-2.5 px-3 rounded-xl text-xs flex items-center justify-center gap-2 cursor-pointer transition"
            >
              <Wand2 className="w-4 h-4" /> 🎙 Числа и даты прописью + паузы [pause 1.2s]
            </button>

            <textarea
              aria-label="Nexus Voice narration script"
              rows={12}
              value={scriptText}
              onChange={e => onScriptTextChange(e.target.value)}
              placeholder="Сюда автоматически поступает сценарий из VerbaFlow..."
              className="block w-full min-w-0 resize-y bg-slate-950 border border-slate-800 focus:border-amber-400 rounded-xl p-3 text-sm text-slate-200 leading-relaxed outline-none custom-scroll"
            />
            <div role="group" aria-label="Nexus Voice script statistics" className="grid min-w-0 grid-cols-2 gap-2 text-xs">
              <div className="min-w-0 rounded-lg border border-slate-800 bg-slate-900 p-2"><p className="text-slate-400">Слова / Words</p><p className="break-words font-semibold text-slate-100">{scriptText.trim() ? scriptText.trim().split(/\s+/u).length : 0}</p></div>
              <div className="min-w-0 rounded-lg border border-slate-800 bg-slate-900 p-2"><p className="text-slate-400">Символы / Characters</p><p className="break-words font-semibold text-slate-100">{scriptText.length}</p></div>
              <div className="col-span-2 rounded-lg border border-slate-800 bg-slate-900 p-2"><p className="text-slate-400">Оценка длительности / Estimate · 130 слов/мин</p><p className="font-semibold text-slate-100">{Math.ceil((scriptText.trim() ? scriptText.trim().split(/\s+/u).length : 0) * 60 / 130)} сек</p></div>
            </div>
          </div>

          <div style={{display:voicePanel==="generation"?undefined:"none"}} id="nexus-voice-generation" tabIndex={-1} role="region" aria-label="Voice generation and audio output" className="scroll-mt-4 space-y-2.5 pt-2 border-t border-slate-800">
            <div role="group" aria-label="Long script generation plan" className="rounded-xl border border-slate-700 p-3 text-xs text-slate-300 space-y-1">
              {!isGeneratingMaster && <button type="button" onClick={() => { if (segmentRun.current && window.confirm('Удалить незавершённую сессию? Уже выполненные запросы не возвращаются.')) { segmentRun.current = null; setSegmentProgress({done:0,total:0}); } }}>Сбросить незавершённую сессию</button>}
              {isGeneratingMaster && <button type="button" onClick={() => generationAbort.current?.abort()}>Остановить генерацию</button>}
              <p>Сегментов: {plannedSegments.length} · Оценка кредитов ElevenLabs: {provider === 'elevenlabs' ? controlText.length : 'Не используются'}</p>
              <p>Последний известный остаток: {provider === 'edgetts' ? 'Кредиты ElevenLabs не используются' : remainingCredits === null ? 'Не проверен' : remainingCredits.toLocaleString()}</p>
              <p>Оценка при 1 кредите за символ; фактическая стоимость зависит от тарифа.</p>
              {segmentProgress.total > 0 && <progress aria-label="Voice segment progress" className="w-full" max={segmentProgress.total} value={segmentProgress.done}/>}
              {plannedSegments.length > 1 && <p>Сегменты озвучиваются последовательно; повтор после неопределённой ошибки требует подтверждения.</p>}
            </div>
            <button
              type="button"
              onClick={handleGenerateMasterVoiceover}
              disabled={isGeneratingMaster||importingAudio}
              className="w-full bg-gradient-to-r from-amber-500 to-emerald-500 hover:from-amber-400 hover:to-emerald-400 text-slate-950 font-bold py-3 px-4 rounded-xl text-xs flex items-center justify-center gap-2 cursor-pointer transition shadow-lg shadow-amber-500/20 disabled:opacity-60"
            >
              <FileAudio className="w-4 h-4" />
              <span>
                {isGeneratingMaster
                  ? 'Синтез master_voiceover.mp3...'
                  : '🎙 Сгенерировать master_voiceover.mp3 (Автоподстановка в монтаж)'}
              </span>
            </button>

            {!isolatedEditing&&<div className="rounded-lg border border-slate-700 p-3 space-y-2">
              <input ref={localAudioRef} aria-label="Импорт готовой озвучки" type="file" accept="audio/*,.mp3,.wav,.aac,.m4a,.flac,.ogg,.opus,.webm" className="hidden" onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value='';if(f)void importLocalVoiceover(f);}}/>
              <button type="button" disabled={isGeneratingMaster||importingAudio} onClick={()=>localAudioRef.current?.click()} className="min-h-[44px] w-full rounded-lg border border-cyan-400/40 text-cyan-200 px-3 py-2 text-xs font-semibold disabled:opacity-50">{importingAudio?'Проверка аудио…':'Импорт готовой озвучки → Montage'}</button>
              <p className="text-xs text-slate-400">Для уже записанной озвучки. Без запросов к TTS и расходования кредитов.</p>
            </div>}
            <h3 className="text-xs font-semibold text-indigo-300">Результат / Audio Output</h3>
            {!generatedAudioUrl && <p className="rounded-lg border border-dashed border-slate-700 p-3 text-xs text-slate-400">Аудио ещё не создано / No audio generated yet.</p>}
            {generatedAudioUrl && (
              <div className="bg-emerald-950/30 border border-emerald-500/40 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" /> {outputFileName} ({generatedDurationSec.toFixed(1)} с)
                  </span>
                  <button
                    type="button"
                    onClick={handleDownloadMasterMp3}
                    className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold px-2.5 py-1 rounded-lg text-[11px] flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3 h-3" /> Скачать аудио
                  </button>
                </div>
                <audio aria-label="Nexus Voice generated audio" controls src={generatedAudioUrl} className="w-full min-w-0 h-10" />
                <p className="text-[10px] text-emerald-300/80 font-mono">
                  ✓ Автоматически привязано в master_audio.file_name манифеста монтажа
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
