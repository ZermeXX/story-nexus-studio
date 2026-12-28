# Nexus Design Quality 1.0 (NDQ-1.0) — 3/3

**Статус: 3/3 — PASS, NDQ-1.0 принят и завершён 28.12.2026.** Стандарт утверждён владельцем проекта. Это внутренний стандарт UI, не новый производственный модуль.

## Принятые требования NDQ-1.0

1. Преемственность Premium Neon и Legacy Gate.
2. Повторное использование существующих токенов и компонентов.
3. Согласованная типографика и стабильная ширина числовых показателей.
4. Адаптивность; основные сенсорные элементы от 44 CSS px.
5. Доступность: фокус, клавиатура, семантические состояния, контраст нормального текста от 4,5:1.
6. Микроанимации на существующих токенах 150/220 мс, с учётом prefers-reduced-motion.
7. Производительность: минимизация несущественного декора и лишних перерисовок.
8. Ясные статусы операций и ошибок.
9. FREE ONLY, CPU, без новых внешних установщиков, API и зависимостей.
10. Целевая функциональная проверка и Studio Regression.

NDQ-1.0 не отменяет 13 действующих правил, два стандарта и HCQS-1.0.

## Этап 1/3: согласованность Premium Neon

- Базовый HEAD: acc779626d54b5102bf4d7ad2673b57ac03d9300.
- Функциональный коммит: 0cca7c1e1574831f7c72f2f2eeb2014345be8f90.
- `src/index.css`: геометрия оболочки использует существующие токены радиуса, отступа и сенсорного размера; устранено перекрытие 32/44 px кнопки справки, сохранён вычисленный размер 44 px.
- `deployment/premium-neon-layout.css`: объединены перекрывающиеся объявления псевдоэлемента справки; сохранены исходная иконка и размер шрифта.
- Палитры Premium Neon и канальные акценты оставлены самостоятельными; намеренные переопределения не удалены. Установщик с исходным blob cfcae495fde5c36f916f797149704da5548f73f8 проверен отдельно, не изменён.
- Тесты расширены в существующих `tests/premium_neon_browser.py` и `tests/browser-ui-isolation.py`. В реальной собранной оболочке проверены размер справки 44×44, min-height поля 44, радиус 12; временное изменение общего токена до 46 px распространяется на оба контрола и восстанавливается.

## Приёмка

[Studio Regression 52242058610](https://github.com/ZermeXX/story-nexus-studio/actions/runs/52242058610), job 161553550058, **completed / success**, HEAD 0cca7c1e1574831f7c72f2f2eeb2014345be8f90.

- TypeScript, CI321 static audit, сборка: PASS.
- Bun: 201 pass, 0 fail.
- Семь утверждённых баннеров: хеши подтверждены.
- `NDQ_PREMIUM_NEON_CASCADE_PASS`: 390×844 и 1280×900.
- `NEXUS_HEADER_LAYOUT_PASS`: 320×640, 390×844, 768×1024, 1280×800, 1920×1080.
- `NEXUS_ADAPTIVE_MODULE_MATRIX_PASS`: PASS.
- Browser IndexedDB acceptance (UI, storage, connection hub, growth), закреплённая интеграция Narrative FFmpeg, synthetic loop renderer integration: PASS.
- Live Edge Functional Acceptance и упаковка/выгрузка изолированного preview: штатно SKIPPED для main. GitHub Pages не запускался.
- Визуальное сравнение скриншотов пиксель-в-пиксель не проводилось; подтверждены целевые вычисленные параметры и имеющаяся функциональная/адаптивная регрессия.

Новых зависимостей, веток, модулей, публикации, изменений Legacy Gate, производственных данных Voynich R2, мастер-WAV, 124 границ или кода Render нет. Локальный Chromium недоступен: физическая браузерная проверка выполнена штатным GitHub Actions.

## Этап 2/3: доступность и мобильное управление

- Базовый HEAD: 71fa027513ab85e84096b5b0905742f692e08689.
- Функциональный коммит: 8272318480d717999b2bf88b4455a4f739a11c1e.
- Корректирующий коммит: 6aee80ae21d33c99e4eaa82200c9de9cf487d553.
- Nexus Ambient: пресеты длительности сообщают выбранное состояние через aria-pressed; удалена несвязанная метка, точное поле использует существующий 44 px токен. Расчёт и синхронизация таймингов неизменны.
- Nexus Cover: A/B/C — группа нативных кнопок с aria-pressed вместо tablist/tab без tabpanel; управление Enter/Space. Меню копирования сообщает aria-expanded/aria-controls, Escape закрывает меню с возвратом фокуса. Целевые кнопки копирования и V10 tool tabs используют общий токен --studio-touch-height.
- Первый прогон [52243422058](https://github.com/ZermeXX/story-nexus-studio/actions/runs/52243422058) — FAIL: после копирования блокировка fieldset на время защищённой записи в IndexedDB сбрасывала фокус. Исправлена исключительно эта причина: восстановление фокуса после снятия блокировки, без изменения механизма записи или ослабления защиты. Если пользователь перевёл фокус на иной элемент, он не перехватывается.
- Изолированные синтетические браузерные проверки добавлены в существующий tests/browser-ui-isolation.py. Новых зависимостей, модулей, веток, внешних API, публикации или изменений Legacy Gate, 13 правил, двух стандартов, HCQS-1.0 и производственных материалов Voynich R2 нет.

### Приёмка этапа 2/3

[Studio Regression 52243822754](https://github.com/ZermeXX/story-nexus-studio/actions/runs/52243822754), job 161559190813, **completed / success**, HEAD 6aee80ae21d33c99e4eaa82200c9de9cf487d553.

- TypeScript, CI321 static audit, сборка: PASS; Bun 201 pass, 0 fail.
- NDQ_TOUCH_COVER_PASS: 390×844, Chromium с эмуляцией touch; переключение варианта и инструмента, высота tool tabs от 44 CSS px.
- NDQ_AMBIENT_KEYBOARD_TOUCH_PASS: Space, выбранное состояние, фокус и высота поля на 390×844.
- NDQ_COVER_COPY_KEYBOARD_PASS: Enter/Space, Escape, ARIA-состояния, возврат фокуса после записи.
- NDQ_PREMIUM_NEON_CASCADE_PASS: 390×844 и 1280×900; NEXUS_ADAPTIVE_MODULE_MATRIX_PASS.
- Browser suite exit codes: UI=0 audit=0 hub=0 growth=0; CI321_FINAL_AUDIT_PASS; CI323_NARRATIVE_FFMPEG_PASS; SYNTHETIC_LOOP_RENDER_PASS.
- Live Edge Functional Acceptance и упаковка/выгрузка изолированного preview штатно пропущены для main. Публикация не запускалась.
- Ограничение: проверены указанные целевые сценарии и штатная регрессия; не полный аудит WCAG, не тест на физическом телефоне или со скринридером.

## Этап 3/3: микроанимации и итоговая приёмка

- Базовый HEAD: d5010b75927d3e8e13fb0e0c9e1470a3e4337a8f.
- Функциональный коммит: 34fe49d116de7fde59c917a8eaf5f23959774f78.
- Коррекция теста: 4f6a9ae99f76549510d5fe0a64b01392f776dccf.
- В src/index.css базовые микроанимации и переходы оболочки используют существующие токены --studio-motion-fast (150 мс) и --studio-motion-normal (220 мс). При reduced motion отключены декоративные hover/active-трансформации, CSS-переходы целевых контролов и анимации spin/pulse/bounce/ping; дискретные состояния навигации не изменены.
- В src/main.tsx существующая библиотека Motion получает общую настройку reducedMotion="user". Motion layout/transform учитывают системную настройку; это не глобальный запрет всех opacity-анимаций.
- В src/App.tsx системное reduced motion имеет приоритет над декоративным живым фоном без перезаписи сохранённого режима, кнопка переключения сообщает эффективное состояние и блокируется на время ограничения; плавная прокрутка к вставке заменяется мгновенной при reduced motion. Код анимации фильмов, производственные длительности и Legacy Gate не менялись.
- Первый прогон [52247721845](https://github.com/ZermeXX/story-nexus-studio/actions/runs/52247721845) — FAIL: браузерная проверка Motion Cover прошла, но строковое сравнение CSS-длительностей после смены media preference не прошло. Точные исходные вычисленные значения в первом журнале отсутствуют. Исправлен исключительно тест: ожидание фактического media query и сравнение миллисекунд (150/220, длительность заголовка 150, при reduce 0), с числовой диагностикой без ослабления проверки. Функциональный код не изменён.

### Приёмка этапа 3/3

[Studio Regression 52248162605](https://github.com/ZermeXX/story-nexus-studio/actions/runs/52248162605), job 161572967339, **completed / success**, HEAD 4f6a9ae99f76549510d5fe0a64b01392f776dccf.

- TypeScript, CI321 static audit, сборка: PASS; Bun 201 pass, 0 fail.
- NDQ_REDUCED_MOTION_COVER_PASS: 390×844, touch Chromium; статичный Motion layout highlight при смене варианта, отсутствие движения кнопки и перехода.
- NDQ_MOTION_TOKEN_SWITCH_PASS: переключение системной настройки без перезагрузки; значения 150/220 мс в обычном режиме, 0 мс при reduced motion.
- NDQ_REDUCED_MOTION_BACKDROP_PASS: сохранённый live не запускается при reduced motion; восстановление при no-preference, повторная остановка при reduce без изменения сохранённого предпочтения.
- NDQ_PREMIUM_NEON_CASCADE_PASS, NDQ_TOUCH_COVER_PASS, NDQ_AMBIENT_KEYBOARD_TOUCH_PASS, NDQ_COVER_COPY_KEYBOARD_PASS и NEXUS_ADAPTIVE_MODULE_MATRIX_PASS — PASS.
- LEGACY_BOOT_MIGRATION_PASS; browser suite exit codes UI=0 audit=0 hub=0 growth=0; CI321_FINAL_AUDIT_PASS; CI323_NARRATIVE_FFMPEG_PASS; SYNTHETIC_LOOP_RENDER_PASS.
- Live Edge Functional Acceptance и упаковка/выгрузка preview штатно пропущены для main; публикация не запускалась.

## Итог NDQ-1.0

Все три утверждённых этапа приняты. Premium Neon, Legacy Gate, 13 правил, два стандарта, HCQS-1.0, FREE ONLY и CPU сохранены. Новых зависимостей, модулей, веток, публикации, изменений Story Nexus Render, Voynich R2, мастер-WAV и 124 границ нет. Стандарт применяется к UI и не меняет художественную анимацию и монтаж фильма.

Проверка ограничена целевыми браузерными сценариями Chromium, эмуляцией touch/media preference и штатной регрессией. Не заявляется полный аудит WCAG, проверка физического телефона, скринридера, всех Motion-анимаций или всех браузеров. Документальная приёмка не требует повторного запуска тестов.
