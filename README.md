<div align="center">

**English** · [Русский](README.ru.md)

# STORY NEXUS STUDIO V1.0
</div>

---

## V1.0 · Production Workspace

**From script to cloud-rendered video.**

AI-assisted video production workspace for Histoviva and The Whisker Trio: Nexus Script, Voice, Art, Cover, Montage, Ambient, Growth and Shorts. V1.0 has been published and passed automated release acceptance.

[![Release](https://img.shields.io/badge/Release-V1.0-2ea44f?style=for-the-badge)](docs/RELEASE_V1.0.md)
[![Renderer](https://img.shields.io/badge/Renderer-V8.1-D4A64E?style=for-the-badge)](https://github.com/ZermeXX/aetherflow-render)
[![Live](https://img.shields.io/badge/Live-Studio-00B8D9?style=for-the-badge)](https://zermexx.github.io/story-nexus-studio/)

## Status

V1.0 was originally published on December 6, 2026. The stable Premium Neon V1.0 acceptance checkpoint dated December 7, 2026 is `e3a3eee606ac6cb6a581bc2b6bc58faec95920ba` on `hotfix/pages-production`. [Deploy](https://github.com/ZermeXX/story-nexus-studio/actions/runs/47777496572) and both regressions ([1](https://github.com/ZermeXX/story-nexus-studio/actions/runs/47777496487), [2](https://github.com/ZermeXX/story-nexus-studio/actions/runs/47777502783)) succeeded; each regression passed 184 tests with zero failures. Recovery branch: [restore/premium-neon-v1.0-2026-12-07](https://github.com/ZermeXX/story-nexus-studio/tree/restore/premium-neon-v1.0-2026-12-07). All seven studios passed the tested scenarios. Live Edge acceptance was skipped; external cloud/ElevenLabs browser tests used controlled fixtures, not real user credentials. The renderer retains its V8.1 contract. Real-account cloud rendering and exhaustive manual acceptance remain outside this checkpoint.

[Release record and limitations](docs/RELEASE_V1.0.md) · [Proposed V1.1 roadmap](docs/ROADMAP_V1.1.md) (Russian)

## Production modules

| Studio module | Existing capabilities |
|---|---|
| Nexus Script | Scripts, chapters, narration normalization and multilingual SRT |
| Nexus Montage | Scene timeline, hybrid synchronization, audio mixer, broadcast graphics |
| Nexus Ambient | Multi-hour loops, act transitions and inserts |
| Nexus Cover | A/B/C thumbnails and feed preview |
| Nexus Art | Image editing, background removal, resizing and branding |
| Nexus Growth | Titles, descriptions, chapters, tags and release cards |
| Nexus Voice / Nexus Shorts | Voice and short-form production capabilities |

HISTOVIVA and The Whisker Trio have separate project workspaces in V1.0. Ambient is reserved for The Whisker Trio.

## Architecture

```mermaid
flowchart LR
 S[Browser Studio] -->|Manifest| R[GitHub Actions renderer]
 S --> D[(Google Drive)]
 D --> R
 R -->|FFmpeg and QC| D
 R --> T[Telegram]
```

The browser is the control center; heavy rendering runs in the separate renderer repository. Python mirrors in Studio are not the executable production pipeline.

## Quick start

```bash
git clone --branch hotfix/pages-production https://github.com/ZermeXX/story-nexus-studio.git
cd story-nexus-studio
bun install
bun run dev
bun run typecheck
bun test
bun run build
```

## Production workflow

Import and validate the manifest, configure scenes, export JSON, run a 720p preview, inspect qc_report.json and review the actual video and audio before launching the 4K master. Lossless round-trip preserves the original manifest version; migration is a separate operation.

## Security and configuration

Google OAuth and GitHub PAT are session credentials; repository, branch and folder identifiers are configuration. Never commit tokens or service account private keys. Renderer secrets include RCLONE_CONFIG (or RCLONE_CONFIG_BASE64), GDRIVE_FOLDER_ID and optional Google OAuth and Telegram credentials. See the Russian technical reference for the original configuration tables, historical QC and repository layout.

## Development and validation

React 19 · TypeScript · Vite · Bun · Canvas · Google Drive API · GitHub Actions.

Use [Actions](https://github.com/ZermeXX/story-nexus-studio/actions) to inspect regression results. Passing CI does not establish production acceptance. Do not deploy a development branch as the live studio without review.

## License

Apache 2.0. See [LICENSE](LICENSE).

[Full Russian technical reference](README.ru.md)
