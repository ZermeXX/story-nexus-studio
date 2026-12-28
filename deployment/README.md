<div align="center">

<img src="../docs/readme-studio.svg" alt="Story Nexus Studio" width="100%">

# Развёртывание и обслуживание

[Главная студии](../README.md) &nbsp;·&nbsp; [Раннер](https://github.com/ZermeXX/story-nexus-render) &nbsp;·&nbsp; [Хранилища](https://github.com/ZermeXX/story-nexus-render/blob/main/docs/cloud-output.md)

</div>

> [!IMPORTANT]
> Локальный запуск, запуск CPU-рендера и публикация Pages — разные операции. Эта инструкция не разрешает облачные задания, выпуск или развёртывание.

```mermaid
flowchart LR
 A["Локальный интерфейс"] --> B["Манифест"]
 B --> C["Авторизованный раннер"]
 C --> D["Файлы и QC"]
 classDef ui fill:#33265b,stroke:#a78bfa,color:#fff
 classDef run fill:#123f49,stroke:#53e1d2,color:#fff
 class A,B ui
 class C,D run
```

## Репозитории

| Репозиторий | Ответственность |
| :--- | :--- |
| [story-nexus-studio](https://github.com/ZermeXX/story-nexus-studio) | Интерфейс React/TypeScript, сборка и развёртывание GitHub Pages. |
| [story-nexus-render](https://github.com/ZermeXX/story-nexus-render) | Исполняемый CPU-раннер Python/FFmpeg, сборка сцен, циклов и роликов, контроль качества. |

Старые Python-зеркала в студии не используются вместо основного облачного раннера.

## Локальная среда

Установите Bun. Для подключения к облачным функциям нужны соответствующие авторизованные аккаунты и настроенный раннер; для локального запуска интерфейса они не заменяют установку зависимостей.

```bash
git clone --branch main https://github.com/ZermeXX/story-nexus-studio.git
cd story-nexus-studio
bun install --frozen-lockfile
bun run dev
```

Сервер: `http://localhost:3000`. Статический интерфейс: `bun run dev:static`.

Команды для санкционированной проверки и сборки:

```bash
bun run typecheck
bun test
bun run build
bun run preview
```

Не запускайте повторные регрессии, облачные рендеры и публикацию без необходимости и отдельного разрешения.

## Подключения и хранилище

| Настройка | Назначение |
| :--- | :--- |
| GitHub PAT | Запуск разрешённых задач через `workflow_dispatch`, чтение журналов и отмена заданий. |
| Репозиторий и ветка | `ZermeXX/story-nexus-render`, `main`, если используется текущий основной раннер. |
| Google OAuth / папка Drive | Авторизованный доступ к исходникам и результатам. |
| Telegram | Необязательные уведомления при настроенной интеграции. |

Для облачного рендера ранее применялись следующие параметры в секретах репозитория раннера:

```text
RCLONE_CONFIG или RCLONE_CONFIG_BASE64
GDRIVE_FOLDER_ID
GDRIVE_CLIENT_ID / GDRIVE_CLIENT_SECRET
TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID
```

Точный набор зависит от выбранного подключения и действующей конфигурации раннера; не создавайте лишних секретов и не используйте платные услуги.

## Безопасность

- Токены GitHub и Google OAuth хранятся в `sessionStorage`; параметры репозитория и папки — в `localStorage`.
- Не добавляйте ключи, токены, конфигурации с учётными данными и приватные производственные материалы в Git.
- Приватные ключи сервисных аккаунтов должны оставаться на стороне раннера.
- Пользуйтесь имеющимися механизмами очистки манифеста и маскирования секретов в журналах.
- Не обходите контроль целостности субтитров, изоляцию проектов и принятые ограничения HCQS-1.0.

## Автоматизация и публикация

| Процесс | Текущее состояние |
| :--- | :--- |
| [Studio Regression](../.github/workflows/studio-regression.yml) | Автоматическая проверка при изменениях `main`, запросах на слияние в `main` и ручном запуске. |
| [Развёртывание Pages](../.github/workflows/deploy.yml) | Исторический автоматический триггер указывает на удалённую ветку `hotfix/pages-production`; предусмотрен ручной запуск. Автоматическое развёртывание из `main` не настроено этим файлом. |
| [AI Fix Web](../.github/workflows/ai-fix-web.yml) | Исторический процесс с автоматическим созданием PR; не применять при политике одной рабочей ветки и запрете платных API. |

[Существующая страница студии](https://zermexx.github.io/story-nexus-studio/) может отличаться от текущего содержимого `main`. Обновление документации само по себе не является релизом или разрешением на публикацию.

## Структура

```text
story-nexus-studio/
├── .github/workflows/   # автоматизация
├── deployment/          # ресурсы и инструкции развёртывания
├── docs/                # отчёты и контрольные точки
├── public/              # статические ресурсы
├── src/
│   ├── components/      # редакторы студии
│   └── utils/           # проверки, хранение, манифесты
├── tests/               # автоматические проверки
├── server.ts            # локальный сервер
└── README.md            # описание проекта
```

## Контрольные точки

- [Релиз V1.0](../docs/RELEASE_V1.0.md)
- [Историческая приёмка Premium Neon / Crown](V10-CROWN-STABLE.md)
- [HyperFrames 0.10.75](../docs/hyperframes-0.10.75-acceptance.md)
- [Nexus Reference 1.0](../docs/nexus-reference-v1.0-acceptance.md)
- [Nexus Motion 1.0](../docs/nexus-motion-acceptance.md)
- [NDQ-1.0](../docs/nexus-design-quality-1.0.md)
- [Nexus Prompts 1.1 RU/EN](../docs/nexus-prompts-v1-1.md)

**FREE ONLY · CPU · HCQS-1.0 · Только main.** Не изменять принятые материалы, мастер-WAV и длительности сцен без отдельного согласования.
