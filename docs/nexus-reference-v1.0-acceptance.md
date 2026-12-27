# Nexus Reference v1.0 — integration acceptance

**Decision:** PASS — accepted for the tested local/synthetic integration scope.
**Date:** 2026-12-28 (Europe/Kyiv).
**Policy:** FREE ONLY, CPU, HCQS-1.0 unchanged; main only.

## Accepted revision and CI evidence

- Repository: [ZermeXX/story-nexus-studio](https://github.com/ZermeXX/story-nexus-studio), branch `main`.
- Tested implementation: [`fe732f03d1b42575f432b5972fac92eb12e4ba9f`](https://github.com/ZermeXX/story-nexus-studio/commit/fe732f03d1b42575f432b5972fac92eb12e4ba9f).
- [Studio Regression #52188935600 (run 641)](https://github.com/ZermeXX/story-nexus-studio/actions/runs/52188935600): completed / success.
- [Regression job #161383803481](https://github.com/ZermeXX/story-nexus-studio/actions/runs/52188935600/job/161383803481): completed / success. Unit suite: **191 pass, 0 fail**.
- Typecheck, CI321 static audit, build, pinned narrative FFmpeg integration, browser IndexedDB acceptance and synthetic loop renderer integration all passed.

## Feature-specific acceptance

All four tests in `tests/reference-analysis.test.ts` passed:
- Canonical URL allowlist; reject insecure URLs and omit tracking parameters.
- Public metadata request and explicit unavailability; no fabricated metadata.
- SRT measured speech statistics, no invented TXT timing, malformed input rejected.
- Report allowlist and isolated module patch preserve production and source text.

The actual browser log contains `NEXUS_REFERENCE_EXPORT_RELOAD_ISOLATION_PASS` and `NEXUS_GROWTH_METADATA_EXPORT_RELOAD_ISOLATION_PASS`. The browser fixture exercised the Reference tab, unavailable-link metadata path, SRT and TXT import, JSON and Markdown export, saved project reload, and isolation between Histoviva and The Whisker Trio synthetic projects. The SRT fixture checks 24 words/min; TXT has no measured words/min. Raw transcript text is excluded from persisted/exported reports.

Prior local validation also passed the scoped patch test against 124 synthetic scenes (`NEXUS_REFERENCE_SCOPED_PATCH_124_SYNTHETIC_SCENES_PASS`); this was not a test of the actual Voynich shot map.

## Scope and limitations

Nexus Reference is an optional tool inside the isolated Nexus Growth editor. It analyses original/authorized subtitle or text inputs and can request available public YouTube metadata. It stores only the validated report; source transcript text is not persisted. Its output is advisory and does not modify a script, voice binding, timeline, existing production assets or scene durations. It does not download or copy third-party videos, generate a film or publish anything.

Successful live metadata retrieval for a real third-party video was not independently verified; the success and unavailable responses were controlled fixtures. SRT metrics are measured over the subtitle span, not word-level speech alignment, montage cuts, audience retention, visual style or historical fact verification. No live film production acceptance is implied. Live Edge Functional Acceptance and isolated V9 preview packaging/upload were skipped, not passed.

No new dependencies, paid API calls, GPU use, new branches, publication, changes to HCQS-1.0, V1.0, HyperFrames 0.10.75, Voynich master WAV, the 124 approved boundaries or Voynich production materials. No tests, renders or workflow reruns were performed for this documentation-only acceptance. The tested implementation revision remains the SHA above; the documentation commit does not claim new code acceptance.
