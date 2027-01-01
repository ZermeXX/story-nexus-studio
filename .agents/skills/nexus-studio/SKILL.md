---
name: nexus-studio
description: Разработка Story Nexus Studio, React, проверка интерфейса, экспорт и диагностика рецептов Nexus Motion.
---

# Проверка Studio

Из корня репозитория выполни `python3 .agents/skills/nexus-studio/check.py status`. Прочитай инструкцию нужного навыка командой `python3 .agents/skills/nexus-studio/check.py ИМЯ_НАВЫКА`, подставив имя из списка ниже. Если его нет, используй описанные ниже штатные проверки и укажи ограничение. Не устанавливай пакеты автоматически.

- **graphify**. При анализе зависимостей выполни `python3 .agents/skills/nexus-studio/check.py graph`. Это локальный срез Nexus Motion без медиаданных. Сверяй связи с импортами. Граф не покрывает весь репозиторий.
- **systematic-debugging**. Воспроизведи проблему на синтетическом примере, измени одно условие для контроля. Укажи наблюдение и причину отдельно. После минимальной правки повтори только нужный тест.
- **vercel-react-best-practices**. Проследи изменение от HyperFramesPanel.tsx до validateHyperFrames. Не дублируй состояние рецепта. Сравни число кадров до и после экспорта, включая повторное открытие проекта.
- **frontend-testing-debugging**. Используй штатную браузерную проверку `python3 .agents/skills/nexus-studio/check.py browser` (tests/browser-ui-isolation.py) в подготовленной среде Studio Regression. Проверь клавиатуру, мобильную ширину, уменьшение движения, общий черновик и два синтетических проекта. Укажи, какие режимы действительно проверены.
- **data-visualization**. Для диаграмм сверяй единицы, масштаб, пропуски и различие между фактом и гипотезой. Для карт дополнительно прочитай **geospatial-and-cartographic-visualization**. Проверь дату границ, источник, нормированные координаты и видимость маркеров. Приблизительный маршрут должен быть обозначен как гипотеза.

Запуск синтетических проверок: `python3 .agents/skills/nexus-studio/check.py map`, `python3 .agents/skills/nexus-studio/check.py infographic` или `python3 .agents/skills/nexus-studio/check.py recipe`. Отчитайся о команде и результате. Пропуск теста не означает PASS.
