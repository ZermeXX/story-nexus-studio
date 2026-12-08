# Состояние проекта — 2026-12-07

## Проверенный базовый снимок перед коммитом регламента

- main: `443df8d91be75465dcad82fd1e665a50fc43a3db` (не изменять).
- feature/v1.1-connection-hub: `f692d315e7c4256f083d29801674e1154803604d` (25-й коммит), CI 47837710678 completed/success.
- feature/ui-v9-restore-preview: `29a2cab67389ceea1dd1490c30fa6a687332f0e6`; состояние интерфейса и CI этой ветки требуют отдельной проверки.

## Согласованный приоритет

Вернуться к Nexus Script, первой вкладке, восстановить последний фактический этап V10 Crown UI по истории и коду. Получить реальные скриншоты desktop/mobile, оценить редактор, закрепление кнопок, сворачиваемые настройки. Это направления проверки, не подтверждённые текущие дефекты. Исправлять по одному этапу, проверять CI и показывать новые скриншоты перед переходом к следующей студии. Не переносить изменения между ветками без согласования.

Порядок: Nexus Script → Nexus Ambient → Nexus Cover → Nexus Art → Nexus Voice → Nexus Montage → Nexus Growth.

## V1.1 — отложенные задачи

AutoClip и Hyperframes заморожены, не устанавливать и не активировать. Сохранены исходные M01 JSON в docs/v1.1/m01-results/. Подробный GHSA аудит требует проверки результата задания 47837155278; не считать завершённым без проверки артефакта. Архитектура собственных Historical Maps (Art) и Shorts Maker (Montage) сохранена в docs/v1.1/native-media-architecture.json и native-media-roadmap.md; реализация N01–N06 отложена до согласованного этапа соответствующих студий. Нулевой бюджет платных API.

## Правила продолжения

Прочитать AGENTS.md и PROJECT_RULES.md. Проверить HEAD, CI, фактические файлы и актуальный интерфейс. Не выдавать планы за результаты. Обновить этот файл после каждого этапа с проверенным коммитом, CI, открытыми проблемами и следующей задачей. Этот снимок предшествует коммиту самого регламента.

## 2026-12-07 — Nexus Script progress

UI branch feature/ui-v9-restore-preview: commit 243fa5036e0d7d6914a1af6cfc75ca8b4e57799e, Premium Neon Preview 47842507462 success; artifact 16067814809 inspected. Desktop 1600×3970 versus baseline 1600×4448; editors aligned, import/export collapsed. Mobile 390×844 still does not show editor. Full-page screenshot navigation overlap remains unverified in ordinary viewport. Follow-up commit 5a0f20c9e77595494b10e1b75c0b3ee2fce6b6d7 collapses analytics and find/replace; CI and functional verification pending. Next: inspect new screenshots and test buttons, import/export, undo/redo, search, mobile scroll. No other studios or stable branch changes intended; no release.

## Nexus Script — third review

5a0f20c9: Preview 47843661443 success, artifact 16070787550 inspected (1600×3803 desktop, 390×844 mobile). Regression 47843661352 failed at obsolete analytics region locator; advanced editor checks not reached. Header/module geometry passed at 320/390/768/1280/1920. Mobile editor remains below fold; ordinary viewport overlap not yet verified. c6383a91026b1f6ac815dd12bd06320361845cdb updates tests to open collapsed controls and uses two-column mobile tool grid. CI and screenshots pending. No release. Next verify actual functionality and viewport screenshots before further changes.

## Nexus Script — fourth review

c6383a910: Preview 47844943523 success, artifact 16070389499 inspected; desktop 1600×3803, mobile 390×844, two-column tools confirmed. Regression 47844943331 completed/success; functional results not yet verified. Commit 40fd4ca14427fd5dce473832fb183b4b1818aba3 adds mobile shortcut to existing focus editor and targeted viewport captures/hit-test. New CI pending. No release. Verify focus editor, source hit-test, and advanced editor tests before further changes.

## Nexus Script — fifth review

40fd4ca: Preview 47845934563 success, artifact 16072310117 inspected: desktop and mobile source editor viewport and mobile focus dialog captured; source hit-test passed at both widths. Regression 47845934638 last checked in progress. Previous c6383a910 regression 47844943331 success with NEXUS_SCRIPT_PREMIUM_UI_PASS and NEXUS_SCRIPT_ADVANCED_EDITOR_PASS. Mobile clear/copy labels wrap awkwardly. d200e34df65d04447d1c8afe85719c92bd36a12b adjusts labels, touch targets, editor rows 16 to 12 and Russian focus title; pending CI and visual verification. No global layout changes or release. Next verify screenshots and regression, then assess remaining whitespace and action access.

## Nexus Script — sixth review

40fd4ca regression 47845934638 success. d200e34 regression 47846682817 and preview 47846682844 success. Artifact 16070833127 inspected: clear/copy labels no longer wrap, 12-row fields, Russian focus title, source viewport hit-test passed. Desktop internal tool sidebar wastes width. Commit 256133bb280744ea5f124bd686f2e2a63b4ecb05 moves Script submodule navigation above workspace, five columns desktop/two mobile; demo controls retained. New CI and visual acceptance pending. No release. Verify editor width and vertical access before further changes.

## Nexus Script — seventh review checkpoint

256133bb280744ea5f124bd686f2e2a63b4ecb05: 47847526257 in_progress ; 47847526557 in_progress . Typecheck, static audit, unit-test step and regression build completed successfully; browser acceptance and preview capture not yet confirmed at checkpoint. No additional UI changes pending evidence. Next inspect actual preview artifact, measure editor width and vertical access, verify functional acceptance and only then decide final acceptance. No release.

## Nexus Script — seventh visual acceptance

256133bb: preview 47847526557 success, artifact 16073210390 inspected. Desktop 1600x1000 and mobile 390x844 editor captures obtained; full desktop page 3937px. Responsive report Script overflow zero at 390/768/1024. Source editor accessible; desktop sticky header partially obscures processing button at captured scroll position, not proof of persistent inaccessibility. Regression 47847526257 completed/success. Final acceptance pending targeted button reachability and regression evidence. No UI change without confirmed functional defect; no release.

## Nexus Script — targeted acceptance

Regression 47847526257 at 256133bb: both jobs successful; logs explicitly confirm NEXUS_SCRIPT_PREMIUM_UI_PASS and NEXUS_SCRIPT_ADVANCED_EDITOR_PASS. Test-only preview commit 1577c78e46e1f605350d913f114c115eb916ce22 adds measured source/working editor rectangles, toolbar button geometry and centered processing-button hit test at 1600/390, JSON and viewport screenshots. No application changes. CI: [[47852317375,"Studio Regression","in_progress",null]]. Final acceptance pending actual new artifacts; disabled button state recorded separately from geometric reachability. No release.

## Nexus Script — acceptance 2026-12-07

Accepted for experimental UI baseline 1577c78e46e1f605350d913f114c115eb916ce22. Regression 47852317375 and Preview 47852317414 completed successfully. Artifact 16074931285 contains actual script-acceptance-1600.json and script-acceptance-390.json and five targeted PNGs. Desktop source and working fields each 509×303 px; five toolbar buttons in one row, toolbar 1102 px; page height 3937 px. Mobile fields each 286×303 px; toolbar 320 px, two columns; page height 6653 px. Processing button reachable and enabled after centered scrolling at both widths. Long mobile page remains a usability limitation mitigated by existing focus editor; no evidence of inaccessible button at tested positions. Acceptance limited to tested UI and regression scope, not live AI generation or all scroll positions. No further UI changes, no release, stable V1.0 untouched. Next studio: Nexus Ambient, subject to user direction.

## Nexus Ambient — initial review

Script accepted baseline 1577c78e unchanged. Artifact 16074931285 Ambient desktop 1600×2754, module 551px, zero overflow 390/768/1024; no mobile PNG because capture condition excluded Whisker Trio. Source reviewed: scoped duration 3–10h, render settings, timeline/inserts, local assets, JSON manifest and strict preflight; actual production dispatch disabled. Renderer export requires embedded audio, crossfade, no final black/custom mastering, exact timeline duration. Existing authenticated preflight not invoked. Desktop raw controls lack visual grouping. Commit 33cfbdfb31100f4237116415dcde6963eb7dc6ac adds Ambient-only CSS and mobile/desktop viewport capture plus duration preset checks. CI pending; no new dependencies, no production activation or release. Next inspect new artifacts and verify timeline/export regression and actual layout before further changes.

## Nexus Ambient — second review

33cfbdfb: Preview 47855390695 and Regression 47855390574 success. Artifact 16075911997 inspected: desktop viewport 1600×1000, mobile viewport and mobile overview 390×844, full desktop 1600×3800 (previous 2754). Logs confirm timeline/mastering persistence, invalid values rejected, manifest contract, real media preflight, synthetic and advanced loop render, zero module overflow at 320/390/768/1280/1920. Mobile duration presets occupy four separate rows; desktop render controls waste horizontal space. CSS-only Ambient-scoped commit febf3c885ece97c5cce24582c309317f1726ad73 attempts two-column mobile presets and desktop render grid; actual result pending CI [[47859690223,"Premium Neon Preview","in_progress",null],[47859690314,"Studio Regression","queued",null]]. No external activation, no release. Individual browser insert/edit/export actions and production-scale rendering not yet independently verified. Next inspect new screenshots and targeted functional logs.

## Nexus Ambient — third review checkpoint

[[47859690223,"in_progress",null],[47859690314,"in_progress",null]]. New screenshots not yet retrieved. Source confirms raw technical field keys displayed in render and timeline controls. Commit c1562cce9d604d756341ece133184fae496bdc2a replaces visible labels with plain English, retains aria-labels, data keys and handlers. Individual browser scene/insert/download actions still unverified. Next obtain artifacts and test these actions locally in CI. No release or service activation.

## Nexus Ambient — fourth review

[[47859690223,"completed","success"],[47859690314,"completed","success"],[47860001995,"completed","success"],[47860002317,"in_progress",null]]. Actual artifacts 16076558297 and 16078891259 extracted: full desktop 1600×3660, down 140px from 3800; desktop render grid and clearer labels visually confirmed. Mobile screenshots obtained. Test-only commit 2bb2ce5f9fad19d4ba8fa1cd41ec12ef918aac64 adds local synthetic scene, insert add/edit/remove, CRF/audio bitrate, actual download and JSON assertions, then mastering edit (custom mastering unsupported by export). No live service or upload invoked by added test. New test results pending; no acceptance yet. Existing workflow includes unrelated live audio artifact; no new service activation requested. No release.

## Nexus Ambient — fifth review

[[47860624403,"completed","success"],[47860624452,"in_progress",null],[47860002317,"completed","success"]]. Artifact 16077132830 extracted and inspected: ambient-functional.json confirms scene, insert add/remove, download, CRF20, bitrate256, LUFS -16. Downloaded manifest has 10800s, 3840x2160, 24fps, libx264, empty inserts, CI_LOCAL_ONLY folder placeholder. No production render implied. Desktop 3660px. Source of inherited regression confirms automatic live Edge TTS activation and synthetic speech requests. Preview-only commit c3dbb4a752df54e87e083f5226901751dacfb195 restricts live Edge job to explicit manual dispatch on legacy feature/v9-workspace-isolation and adds Ambient-scoped desktop mastering grid. New CI and screenshots pending. No new external service activation or deployment; prior inherited CI did perform live calls. Stable V1.0 and Script application code untouched.

## Nexus Ambient — acceptance checkpoint

Preview 47861255139 success, prior regression 47860624452 success, current regression 47861255081 in_progress/null. Live Edge job skipped in current regression. Artifact 16079160480 from c3dbb4a752df54e87e083f5226901751dacfb195 inspected: desktop 1600x3716 full (+56 vs 3660, -84 vs 3800), desktop mastering grid visually confirmed, functional JSON and downloaded manifest confirm scene, insert add/remove, CRF20, bitrate256, LUFS edit -16, 10800s 4K24 libx264 manifest. Production rendering not verified; export fixed mastering, no cloud dispatch tested. Full-page capture shows sticky navigation overlay and raw asset/preflight controls; ordinary viewport verification and current regression completion required before unconditional acceptance. No new application changes or deployment in this review.

## Nexus Ambient — local assets review

Regression 47861255081 completed/success; Live Edge skipped. Reopened actual artifact 16079160480 viewport PNGs: desktop sticky header covers a fragment of explanatory text at captured scroll offset, no visible action covered; mobile duration viewport unobstructed. Static images cannot establish reachability at every scroll position. Full-page crop confirms adjacent unstyled local asset and preflight controls. Commit e9d55207691771a7bbc0d99a802ee5c854cb8f90 changes only Ambient-scoped Project assets CSS, no handlers or external dispatch changes. New CI [[47862251133,"Premium Neon Preview","in_progress",null],[47862250976,"Studio Regression","in_progress",null]]; acceptance pending new evidence. Production-scale render and custom mastering export remain unverified/limited. No deployment.

## Histoviva — mandatory AV synchronization architecture

Approved requirement recorded in [histoviva-av-sync.md](v1.1/histoviva-av-sync.md). Existing narrative scene projection, voice assembly, subtitle validation and renderer audit reviewed; extend existing contract, not Ambient timeline. Word alignment and local end-to-end assembly remain unimplemented/unverified; WhisperX candidate blocked pending license/dependency/resource audit. Documentation only; current Ambient acceptance remains active, accepted Script unchanged. No installation, service activation or release.

## Histoviva — production standard

[Production standard](v1.1/histoviva-production-standard.md) extends the existing [AV sync architecture](v1.1/histoviva-av-sync.md) with research, script, voice, shot cards, visual provenance, QC and delivery. Reviewed actual Voice segmentation, Art metadata and Montage scene contract; no duplicate registry/renderer. Architecture CI 47866796791 completed/success. Documentation only; Ambient acceptance remains the active stage. No implementation, installation or release.

## Nexus Ambient — scoped acceptance / Nexus Cover initial audit

CI 47873945548, 47862251133 and 47862250976 completed/success; Live Edge Functional Acceptance skipped. Actual artifact 16078733818 from e9d55207691771a7bbc0d99a802ee5c854cb8f90 inspected: desktop 1600x1000, mobile 390x844, full desktop 1600x4046 (246px above original 3800). Functional JSON confirms scene, insert add/remove, download, CRF20, bitrate256, loudness edit -16; manifest 10800s 4K24 libx264, CI_LOCAL_ONLY. Desktop two-column audio settings visible; sticky header clips explanatory text at captured scroll, not visible controls. Mobile duration controls visible. Accept scoped editing and local JSON export only; production render, custom mastering export and all-scroll reachability not verified. Full page grew, not a compactness improvement. Nexus Cover initial visual audit of same artifact: desktop scroll shows local sources, typography, canvas and mobile preview; stale Flux.1 AI Horde instruction despite external generation disabled, 3h placeholder in Histoviva, clipped comparison label; mobile initial viewport consumed by navigation. Full desktop 1600x3110. Verify source and functional behavior before fixes. Active stage Nexus Cover; no application changes, no publication. Both Histoviva standards remain mandatory.

## Nexus Cover — first scoped correction

CI 47874955974 success. UI branch commit cb45a9ab2d1781b9bfdf9ec6557a6420b786cf9b changes only ThumbnailStudioView.tsx: local canvas guidance, no fabricated 3h fallback for isolated preview, unknown end-screen window, wrap A/B/C comparison label. Source shows isolatedEditing guard on external generation and conditional external buttons; full network isolation not yet proven. New CI and actual desktop/mobile screenshots pending. Local import, typography, effects, persistence, export and mobile reachability still require browser acceptance; no Cover acceptance. No external service invoked, no release. Both Histoviva standards remain mandatory.

## Cover — browser acceptance checkpoint

CI 47876604649 and 47876603918 success, Live Edge skipped. Artifact 16083239615 inspected: desktop 1600x1000, full 1600x3110, mobile 390x844; zero horizontal overflow at 390/768/1024 in both workspaces. Local guidance and wrapped compare label visible; unknown duration blank, end screen dash; mobile initial viewport still navigation. IsolatedProjectEditor does not pass manifestDurationBadge to Cover, so actual Histoviva duration binding remains unresolved. Test-only UI commit f0273a90085bfdb82e753f6ba647bb2d19645cd8 adds fresh-context Cover acceptance with blocked external HTTP(S), synthetic PNG import A/B/C, title edits, contrast preset, comparison, actual 720p PNG signature/dimensions, save/reload and editor hit test at desktop/mobile. Tests not yet confirmed; external attempts blocked in new test context only, not proof of global isolation. No acceptance, no app changes or publication. Both Histoviva standards remain mandatory.

## Cover — failed functional acceptance and test correction

47889520513 failed, 47889520651 success, Live Edge skipped. Artifact 16090334286 actual cover-functional.json: external attempted fonts.googleapis.com (blocked), slots=[], mobile=[]. report.json: title input hidden, fill timeout 30s after import A. No exported PNG or functional editor screenshots. Test-only commit 63cec2a21ed39864519d148998b790ddbd977ccc explicitly selects tool panels and records error in evidence. External font dependency remains unresolved; do not waive isolation gate. Histoviva duration binding remains deferred until verified authoritative timeline; no fabricated duration. Cover not accepted, Art not started. No app or stable changes, no publication.

## Cover — shared font dependency investigation

At 2026-12-08 checkpoint, CI 47971287434 and regression 47971287479 still running; Live Edge skipped. Exact external font source confirmed in root index.html: preconnect to fonts.googleapis.com and fonts.gstatic.com and Google Fonts stylesheet with 32 families. Tree contains no WOFF/TTF files. Proposed remediation: vendor exact licensed font variants and script subsets with pinned upstream revisions, hashes and per-family license notices; preserve CSS family/weight mappings and compare all accepted studio screenshots before replacing global links. Do not remove links or allowlist network requests merely to pass CI. No font binaries or licenses verified yet, no global changes. Narrative scene projection validates start_time and positive duration but has no final alignment approval or master hash; do not treat estimated scene end as final duration. Keep unknown Cover duration until authoritative final timeline exists. Cover remains unaccepted; Art not started.

## Cover — functional success, font isolation gate remains

CI 47971287434 failure solely at external HTTP assertion (two fonts.googleapis.com attempts); 47971287479 regression success, Live Edge skipped. Artifact 16128191522 confirms A/B/C import, title edits, contrast, compare, reload, PNG 1280x720 121988 bytes, title hit tests 1600/390. No Cover acceptance. Pinned upstream Google Fonts inventory at 1179807583d55291a13604e30b6affd988d08bb4 lists 32 families, 31 OFL.txt and one apache/specialelite/LICENSE.txt. See [font inventory](v1.1/font-localization-inventory.json) for upstream blob IDs and requested weights. License text, binary SHA256, glyph coverage and visual parity still unverified. No runtime migration, no changes to accepted studios, no publication.

## Font license text checkpoint

Retrieved all 32 original license texts from pinned Google Fonts revision 1179807583d55291a13604e30b6affd988d08bb4. Identified 31 SIL OFL 1.1 and Special Elite Apache 2.0 from text, not directory alone. Preserve original copyright and license notices, verify Apache NOTICE applicability and per-binary metadata. Inventory updated. No font bytes, SHA-256, cmap/weight checks, runtime migration or new CI completed. Cover remains blocked on network isolation; Art not started. No stable or accepted studio changes.

## Pinned font acquisition tool

UI commit 80709655a0896d8bf5668d11e1523302649ac087 adds deployment/font-audit.py, deployment/font-inventory.json and read-only font-audit workflow. Pinned upstream acquisition, Git blob and size verification, SHA256 report, requested normal weights, Russian/Ukrainian cmap checks, license copies and candidate CSS. CI evidence pending. FontTools 4.55.3 is a CI-only dependency, not yet supply-chain audited. No font assets committed, no index.html change, no visual parity or network acceptance yet. No release or AI calls. Cover remains unaccepted.

## Font artifact and security gate

CI 47972964488 success, artifact 16128946572 downloaded and independently SHA256 checked: 75 entries, 43 TTF and 32 licenses, zero mismatches against report. Preview 47972964053 failure, regression 47972964042 success, Live Edge skipped. Report records requested weights and Cyrillic gaps. FontTools 4.55.3 affected by GHSA-768j-98cg-p3fv / CVE-2025-66034 (varLib CLI path, not invoked by TTFont audit). UI commit cb2af1baa114820271b7a8d7d81e2af886813eca pins patched 4.60.2; rerun required. No runtime assets or CSS installed; no acceptance or publication. Source https://github.com/advisories/GHSA-768j-98cg-p3fv


## Cover — local font integration checkpoint

UI HEAD 861c2fe6598c6d49ab9f62c933c5fb5d214bf8d4 vendors original fonts, licenses, report and local CSS; index.html references %BASE_URL%fonts/fonts.css instead of Google Fonts. Prior CI 47981378073 audit and 47981378165 regression succeeded at cb2af1baa114820271b7a8d7d81e2af886813eca; Live Edge skipped. New HEAD queried for push, pull_request and workflow_dispatch runs and combined status: no entries returned. New visual regression, zero external requests, PNG export and desktop/mobile screenshots not verified. Cover remains unaccepted; Art not started. No stable changes, release or external AI activation in this checkpoint. Next obtain CI for actual UI HEAD and inspect evidence; do not waive isolation or visual parity gates.

## Cover — one-time vendor workflow removed / regression checkpoint

2026-12-08: UI HEAD 467d9f5075e1c8a763036cbcb74f4c47aaa5824c removes only .github/workflows/font-vendor.yml after successful vendor run 47981782246. Studio Regression 48013885947 at this HEAD is in_progress; job 147298132005 completed typecheck, static audit, tests, build and pinned Narrative FFmpeg integration; Browser IndexedDB acceptance running; synthetic loop and preview ZIP pending. Artifact list empty at query time. Live Edge skipped. No new visual or Cover A/B/C acceptance, PNG, desktop/mobile screenshots or zero-external-request evidence yet. Do not accept Cover or start Art until verified. Both Histoviva standards remain mandatory. No UI changes, deployment, external AI activation or stable V1.0 changes in this checkpoint.

## Cover — regression 556 passed; visual acceptance blocked

2026-12-08: Studio Regression 48013885947 completed/success at UI HEAD 467d9f5075e1c8a763036cbcb74f4c47aaa5824c; Live Edge skipped. Artifact 16146607955 (studio-v9-isolated-preview, 7452928 bytes) downloaded into working environment and independently SHA256 verified: b9aa8720357419c0a1c88d006b83797159b3b8f4b65e1adfdba8146aa686dc38. Actual extracted build contains local font CSS and assets. Local Chromium/Playwright navigation with external routing blocked failed with ERR_BLOCKED_BY_ADMINISTRATOR before UI rendered; no screenshots, PNG export, new A/B/C or zero-external-attempt evidence. Existing Preview CI must run against current HEAD; direct workflow dispatch unavailable in current connector. Do not rerun old SHA as substitute or waive acceptance. Cover unaccepted, Art not started. No application changes, external AI activation, stable V1.0 changes or publication. Both Histoviva standards remain mandatory.

## Cover — existing Preview CI safely triggered

2026-12-08: UI HEAD e4b594065b341221801ba91b22cddeaf1d228c77 differs from 467d9f5075e1c8a763036cbcb74f4c47aaa5824c by one comment in deployment/capture-neon.mjs only. Existing .github/workflows/premium-neon.yml has contents: read, experimental branch guard and deployment/** push trigger; unchanged. Preview 48014815292 and regression 48014815335 actually launched, initially in_progress. Existing Cover test checks A/B/C, titles, contrast, comparison, actual 1280x720 PNG, reload, desktop/mobile hit tests and zero attempted external HTTP(S) in a fresh Cover context, not global isolation. Project rules and both Histoviva standards retrieved. Acceptance requires new artifacts and visual inspection; Cover not accepted, Art not started. No app logic, test criteria, permissions, stable V1.0, publication or AI activation changed.

## Cover — functional acceptance passed; final visual review checkpoint

2026-12-08: UI HEAD e4b594065b341221801ba91b22cddeaf1d228c77. Preview 48014815292 and regression 48014815335 completed/success; Live Edge skipped. Actual artifact 16146184595 downloaded, independently SHA256 verified (9cf57ac76a6ed45d031607f43303b5701a6fa8ff83182a0d61352e019e13671e), extracted and six original desktop/mobile viewport PNGs visually inspected. cover-functional.json passed=true, external=[], slots A/B/C, contrast=true, reload=true, hit tests 1600/390 true; actual PNG 1280x720 107217 bytes. 13 captures, 39 responsive cases zero overflow, 6 sticky checks passed. Script geometry matches prior accepted record (509/286px width, 303px height, desktop 3937px, mobile 6654 vs 6653). Ambient full PNG 4046px and Cover 3110px match earlier recorded dimensions. Prior original images not independently re-opened for pixel comparison. Ambient sticky header still clips explanatory text; Cover desktop canvas C shows simulated feed title CI COVER A, investigate intended title binding before unconditional acceptance. Functional Cover gate passed in tested context only; global isolation, final duration binding and exhaustive UI parity not proven. No production render or publication. Art remains deferred pending final visual review. No app or stable V1.0 changes, no external AI activation. Both Histoviva standards remain mandatory.

## Nexus Cover — scoped final acceptance / Art audit opened

2026-12-08: UI HEAD e4b594065b341221801ba91b22cddeaf1d228c77 accepted for tested local Cover workflow. Prior CI 48014815292 and 48014815335 success, Live Edge skipped. ThumbnailStudioView.tsx confirms shared editable youtubeVideoHeading independent of slotConfigs[item.slot].topText; canvas C vs video heading A is intended A/B/C comparison of thumbnails for one video, not slot binding defect. No code fix. Original prior artifacts 16074931285 (Script), 16078733818 (Ambient), 16128191522 (Cover) downloaded and six matching viewport PNGs compared against 16146184595. Changed pixel fractions desktop/mobile: Script 0.089/0.002%, Ambient 3.062/5.455%, Cover 7.294/9.875%; equal image dimensions in each pair. Visual inspection found no new blocking layout defect; local font changes visibly affect Cover canvas. Prior Ambient sticky text clipping, global network isolation, authoritative final duration binding and exhaustive production acceptance remain outside scope. Cover accepted only for tested local import/edit/compare/reload/export and responsive scenarios, not live generation or publication. Next active stage: Nexus Art technical and visual audit under both Histoviva standards. No application code changes, stable V1.0 changes, AI activation or release.

## Nexus Art — architecture and reachability audit

2026-12-08: Cover acceptance retained. Actual Art paths: src/components/art/{VisualAssetLibrary,AssetInspector,ArtWorkspace}.tsx, assetMetadata.ts, assetStore.ts, visualAssets.ts, artDocument.ts; src/design-system/IsolatedProjectEditor.tsx. Source confirms UUID, SHA256, original/derivative lineage, provenance (source, author, license, reconstruction), revision checks, IndexedDB and locks, backup/lifecycle support. License status remains unknown; no legal verification. Catalog limits 30 files/32 MiB, global 128 MiB incl thumbnails, image dimensions <=8192 each/24 MP. This may not accommodate 90–100 shots plus derivatives; measure before changing quotas. Existing Art-to-Cover A flattened handoff confirmed; direct Art asset ID to Montage, canonical shot_id and separate image/motion prompts not confirmed by inspected contracts. Do not duplicate canonical registry. Existing Art desktop rail consumes 104–132px and sticky viewport scrolls internally; mobile reachability needs measurement. Test-only UI commit 4ab158f134793240c4c7033c032ed42d495f8e83 adds 7 tool reachability checks at 1600/390, screenshots and JSON, retains prior gates. No runtime change; new CI evidence pending. Both Histoviva standards remain mandatory. No stable changes, external AI activation or publication.

## Nexus Art — reachability evidence, scoped layout/localization fixes

2026-12-08: Preview 48017826442 failed; Regression 48017826481 success, Live Edge skipped. Actual archives 16148032613 and 16149525010 independently SHA256 verified (0fc63c6206f9ad93ea71d5c969496a9fb812e132d17d4c284dd9392115b3224b / 630345c2de9a5f11799bd4683c5871677008a777191448c3a49b63a0b9f9fd3b). Extracted art-accessibility.json and 16 PNGs; all 14 panel measurements overflow=0, 13 hits true, desktop geometry hit false after centering 1084px panel in 1000px viewport (top -42.2px). This alone does not establish inaccessible controls. Contact sheets reviewed: desktop rail wastes width, viewport content 1109 vs client 840, clipped canvas at captured scroll, mixed labels. Actual regression logs include CI308_ART_FUNCTIONAL_BASELINE_PASS 16 16 (PNG dimensions), CI316_ART_HISTORY_BROWSER_PASS, CI320_ART_LIFECYCLE_BROWSER_PASS, CI320_ART_PROVENANCE_BROWSER_PASS, CI321_ART_RESTORE_BROWSER_PASS and catalog/persistence/security passes. Art source fixes 454a313276d90efacc8f689532fc8f91c04eef3a horizontal rail and start alignment/scroll margins; test commit 0bdfb9c2cbc326749729d2fa49e33069aee79f89 retains hit/overflow/active gates and adds trial click on actual first enabled control. Runs 48029398963 and 48029398887 initially running. Latest UI HEAD 6806b620f87f6b43d5689b8d022d7dbbbd9032f9 localizes three canvas captions/status strings only. Current runs: [{"id":48029685792,"name":"Studio Regression","status":"in_progress","conclusion":null},{"id":48029685688,"name":"Premium Neon Preview","status":"in_progress","conclusion":null}]. No final acceptance or new PNG evidence for fixes yet. Art backup also enforces 30 assets/32 MiB, base64 JSON with 80 MiB file cap; 100 distinct shots plus originals/derivatives exceed current count and likely byte limits depending on file sizes. Do not raise quotas without resource tests; assess local file-backed storage and canonical registry extension, not duplicate catalog. Existing narrativeSceneProjection allowlist omits shot_id/asset_id; no direct Art catalog-to-Montage binding proven. Both standards remain mandatory. No stable changes, external AI activation, merge or publication. Art stays active.
