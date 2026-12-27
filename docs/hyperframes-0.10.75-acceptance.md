# HyperFrames 0.10.75 — integration acceptance

**Decision:** PASS — integration acceptance for the tested synthetic/local scope.
**Date:** 2026-12-27 (Europe/Kyiv).
**Policy:** FREE ONLY, CPU, HCQS-1.0 unchanged; main only.

## Accepted revisions and CI

| Repository | Tested revision | Evidence |
|---|---|---|
| Story Nexus Studio | `3488a7fc426e88bd0e62ba9df9b8636790109592` | [Studio Regression #52173175074](https://github.com/ZermeXX/story-nexus-studio/actions/runs/52173175074) — completed/success |
| Story Nexus Render | `4a6d3cc23ff95d23b209a9e49439b765d334ff8d` | [Renderer V8.1 Regression #52172975148](https://github.com/ZermeXX/story-nexus-render/actions/runs/52172975148), [CI #52172975087](https://github.com/ZermeXX/story-nexus-render/actions/runs/52172975087) — both completed/success |

Studio typecheck, static audit, unit tests, build, pinned narrative FFmpeg integration, browser IndexedDB acceptance and synthetic loop integration passed. Live Edge Functional Acceptance, isolated V9 preview packaging and upload were skipped; they are not claimed as passed.

## Physical acceptance already performed

- CPU HyperFrames asset → native FFmpeg segment: 1280×720, 30 FPS, 60 frames / 2 s; 3840×2160, 30 FPS, 30 frames / 1 s. Segment QC passed; UHD fully decoded.
- Synthetic mixed two-scene end-to-end montage: 1280×720, 30 FPS, 90 video frames; video and audio stream durations 3.000 s, A/V stream delta 0 ms. Complete decode passed. Container duration 3.021029 s. SHA-256: `77c2b71eabb62afabbc07024b33cb24e65ce0935d26c26b502f0431a3c0bb4bd`.
- Existing FFmpeg 7.1.6 compatibility issue resolved by explicit output FPS; existing QC thresholds and frame locks retained.
- Isolated Chromium panel interaction passed: explicit opt-in/disable, unchanged timing/voice reference, other scene unchanged. Studio full regression subsequently passed.
- No tests or renders repeated to create this record.

## Scope and production gate

HyperFrames is an optional visual-asset pre-render stage for approved local PNG/JPEG inputs, with validated frame-coordinate highlights, silent H.264 output and existing native FFmpeg handoff. Default FFmpeg path remains in place. Recipe persists in the scene and is validated on export; the main renderer supports it. The older pinned preflight-only candidate is not enabled for HyperFrames. No live cloud production render, real archive imagery or actual documentary master WAV was processed in this integration acceptance. Real-scene archival provenance, rights, framing and production acceptance remain required before film use.

Neither V1.0, HCQS-1.0, the Voynich master-WAV, its 124 boundaries nor production materials were modified. No film publication, new branch, paid API or GPU use. This documentation-only acceptance record is not a new tested code revision; the accepted code revisions remain those listed above.
