// Owner-approved Histoviva production requirements, 2026-12-21.
// Read-only guidance; does not change renderer, synthesize audio, or certify acceptance.
export const HISTOVIVA_PRODUCTION_PROFILE = {
  "standard": "HCQS-1.0",
  "approvedDate": "2026-12-21",
  "hook": {
    "minSeconds": 15,
    "maxSeconds": 30,
    "intro": "Echoes of Time",
    "introSeconds": 6,
    "order": [
      "hook",
      "brand_intro",
      "chapter_1"
    ],
    "rules": [
      {
        "id": "HOOK-01",
        "requirement": "Обязательный холодный хук каждого нового документального фильма Histoviva перед фирменным вступлением."
      },
      {
        "id": "HOOK-02",
        "requirement": "Фактическая длительность хука 15–30 с. До мастер-WAV только расчётная оценка по утверждённому темпу и паузам; точные границы — по принятым якорям."
      },
      {
        "id": "HOOK-03",
        "requirement": "Порядок: хук → неизменённое Echoes of Time (6 с, Brand Kit v2) → глава 1. Вступление используется один раз; хук не повторять в главе."
      },
      {
        "id": "HOOK-04",
        "requirement": "Начало сразу формулирует интригующий вопрос, загадку или противоречие, связанное с центральным тезисом; обещание раскрывается в фильме. Без пустых приветствий, пересказа названия и кликбейта."
      },
      {
        "id": "HOOK-05",
        "requirement": "Факты подтверждать источниками, гипотезы, мифы и легенды явно отделять от фактов (SCR-12–SCR-17); не выдумывать доказательства, цитаты, сенсации или решения неизвестных загадок."
      },
      {
        "id": "HOOK-06",
        "requirement": "Видеоряд поддерживает смысл хука: выразительная композиция, содержательная смена планов, подлинные архивы для доказательств, маркировка реконструкций; проверенные права, естественное движение, без подмены оригиналов."
      },
      {
        "id": "HOOK-07",
        "requirement": "A1: утверждённый Histoviva Voice B, глубокий мужской документальный голос EN, цель 135 слов/мин, допустимо 130–140 включительно; естественные паузы, стабильный тембр, без ускорения ради хронометража."
      },
      {
        "id": "HOOK-08",
        "requirement": "A1 — приоритет диктора; A2 музыка и A3 атмосфера поддерживают интригу, не маскируют слова. Плавные входы/выходы на границах хук/вступление/глава; неизменённый оригинальный звук Echoes of Time, без клиппинга. A4 эффекты по действующему HCQS."
      },
      {
        "id": "HOOK-09",
        "requirement": "Приёмка: проверить отсутствие повторов, источники/статусы, соответствие кадров тексту, фактическую длительность, мужской тембр, разборчивость и микс. До физического прослушивания/просмотра не присваивать PASS готовому хуку или фильму."
      }
    ]
  },
  "video": {
    "allowedGenerationSeconds": [
      4,
      6,
      8
    ],
    "defaultGenerationSeconds": 6,
    "outputFps": 30,
    "generationDurationIsNotEditDuration": true,
    "allowSemanticShotFragments": true,
    "allowSourceTrim": true,
    "allowNarrationRetiming": false,
    "preserveSourceShotMap": true,
    "rules": [
      {
        "id": "VID-01",
        "requirement": "Nexus Script: планировать генерируемые исходные видеоклипы только по 4, 6 или 8 секунд; 6 секунд — основной вариант, 4 — короткая деталь, 8 — продолжительный атмосферный план. Это не фиксированные интервалы фильма."
      },
      {
        "id": "VID-02",
        "requirement": "Nexus Art: в каждом Video Prompt для генерации явно указывать выбранную длительность; сохранять исходный файл, источник, права, SHA-256 и принадлежность к исходному shot_id. Для архивов, статичных изображений и утверждённых фирменных медиа ограничения 4/6/8 не применяются."
      },
      {
        "id": "VID-03",
        "requirement": "Nexus Montage: разрешено делить смысловой план на несколько монтажных фрагментов с сохранением родительского shot_id, исходной карты, текста, якорей и прав. Фрагменты имеют собственные идентификаторы/порядок и ссылки на источники, не заменяют исходные планы и не дублируют дикторский текст."
      },
      {
        "id": "VID-04",
        "requirement": "Подрезать видео неразрушающе по фактическим границам принятого мастер-WAV и подтверждённым якорям, с учётом переходов и абсолютных кадров 30 FPS CFR. Длительность фрагмента в фильме может отличаться от длительности исходника. Никакого изменения скорости, пауз или тембра диктора для подгонки."
      },
      {
        "id": "VID-05",
        "requirement": "При нехватке материала — дополнительный проверенный исходник или утверждённый статичный кадр; не скрывать пробелы, не зацикливать движение автоматически ради заполнения. Проверять визуальные стыки, смысл, права, покрытие и синхронность; до принятого мастер-WAV только расчётные оценки. Не ослаблять существующие ворота экспорта."
      }
    ]
  },
  "voice": {
    "name": "Histoviva Male Voice B",
    "language": "en",
    "gender": "male",
    "timbre": "mature low chest-resonant male bass-baritone",
    "model": "VoxCPM2 Q8_0 GGUF CPU",
    "targetWpm": 135,
    "minWpm": 130,
    "maxWpm": 140,
    "referenceWav": "Histoviva_Male_Voice_Sample_B_EN.wav",
    "referenceSha256": "a1f9ec43fbb234904ed66a76fb2b6810813e774647fe9e0ac43213b7d430a516",
    "referenceWpm": 132.64192139737992,
    "referenceOwnerAcceptance": "PASS_REFERENCE_ONLY",
    "fullSynthesisAuthorized": false,
    "productionMasterAccepted": false,
    "timbreStability": "Same approved reference and model configuration across chapters; check beginning, middle, end and joins; no silent substitution.",
    "mix": "A1 narration priority; A2 music ducked under speech; A3 appropriate ambience. Verify final mix; A4 per HCQS.",
    "assessment": "Untitled.xlsx is subjective: deeper resonant timbre, authoritative delivery and clearer accents; fatigue/retention claims unverified."
  }
} as const;
