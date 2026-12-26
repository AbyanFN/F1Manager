# F1 Manager Mobile 3D — Claude Code Guide

Game manajemen F1 3D mobile-first berbasis **Vite 6 + TypeScript 5 (`strict`) + Three.js 0.170**. Semua aset **100% prosedural** (geometri Three.js, tekstur canvas, sintesis Web Audio — tanpa file 3D/MP3 eksternal dan tanpa CDN). Saat ini **16 sirkuit 3D aktif** dari kalender 24 ronde F1 2026 (`src/scene/circuitTracks.ts`).

## Tech Stack & Environment
- Node.js ≥ 18 (`v22.17.0`), PowerShell 5.1 di Windows (**pakai `;` dan `$LASTEXITCODE`, jangan pakai `&&` atau `||`**).
- `tsconfig.json`: `strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`, `noFallthroughCasesInSwitch: true`, `noEmit: true`.

## Perintah Verifikasi Wajib
```powershell
npx tsc --noEmit
if ($LASTEXITCODE -eq 0) { npm run build }
# Untuk perubahan off-track / career / save / AI TP:
if ($LASTEXITCODE -eq 0) { npm run check:career }
# Untuk perubahan pit / Safety Car / sirkuit / fisika / AI on-track:
node scratch/check-pit-timing.mjs
node scratch/check-<circuit>-scene.mjs
node scratch/full-race-audit.mjs --circuit=<id>   # default Bahrain; target 4/4 ALL METRICS BALANCED & REALISTIC
```
*(Gunakan `/verify-project` atau subagent `audit-runner` agar output log panjang tidak memenuhi konteks utama.)*

## Peta Modul
- `src/config/` — Kalender 2026 (`calendar2026.ts`), naming mode, regulasi developer-only (`regulations.ts`).
- `src/data/` — Database statis 109 pembalap, 51 Car Engineer, 35 Race Engineer, 24 sponsor, 11 tim.
- `src/sim/` — Fisika, AI CMA-ES 27 gen, 16 `*Geometry.ts`, `careerState.ts`, `careerClock.ts`, `carDevelopment.ts`, `aiTeamPrincipal.ts`, `fastSessionSim.ts`, dll.
- `src/scene/` — 16 `*Track.ts`, `circuitTracks.ts`, `trackShared.ts`, `pitTiming.ts`, `pitCrew.ts`, `f1Car2026.ts`, `podiumCeremony.ts`, `raceScene.ts`.
- `src/ui/` — `gameMenu.ts` (Hub 12 tab + wizard), `hudPanels.ts`, `hubRaceAlerts.ts`, `startGate.ts`, `landscape.ts`.
- `src/audio/` — Sintesis Web Audio mesin V6 2026 & suara radio (`voices.bin` binary, jangan dibaca).
- `scripts/` — Audit & training headless (`full-race-audit.ts`, `train-ai.ts`, `train-strategy.ts`).
- `scratch/` — Harness tes aktif (`check-*.ts`, `feature-sim.ts`, `track-pipeline/**`) + artefak berat (`.xml`, `.bundle.js`, `.png`, `.jpg`, `.mjs`).

## Invarian Arsitektur Wajib
1. **Zero package npm baru & zero aset 3D/audio eksternal** untuk `V4-01` s/d `V4-22` (pengecualian khusus hanya `V4-23` Capacitor Android).
2. **Performa mobile Android low/mid-end:** **0 alokasi GC baru** di hot-loop `simulate()` / `animate()`, disposal bersih via `disposeObjectTree()`, dan tanpa `backdrop-filter: blur` baru di mobile HUD.
3. **Kompatibilitas save:** Semua field baru di `CareerStateV2` (`f1manager2026.career.v2` / `v1`) wajib merge-safe melalui normalizer.
4. **`src/config/regulations.ts` tetap developer-only** (read-only di UI pemain).
5. **Standar Pit/SC/Garage:** Setiap perubahan `*Track.ts`, `pitTiming.ts`, `pitCrew.ts`, atau pit/SC di `raceScene.ts` wajib mematuhi `TRACK_PIT_STANDARDS.md`.

## Protokol Konteks Hemat Token (WAJIB)
- **1 sesi = 1 task `NEXT`.** Buka `AGENT_TASK_V4_POLISH_AND_IMMERSION.md` hanya `L1–L60` untuk melihat Tabel Master, `Grep` heading `### \`V4-...\``, lalu `Read` kartu task tersebut saja (~35–50 baris).
- **Dilarang membaca penuh** 5 file monolit (`src/main.ts`, `src/ui/gameMenu.ts`, `src/sim/careerState.ts`, `src/scene/raceScene.ts`, `src/style.css`) atau log panjang (`DEV_LOG.md`, `CHANGELOG.md`, `AGENT_TASK_*.md`). Cek `docs/CODE_MAP.md` dulu, `Grep` simbolnya, lalu `Read` dengan `offset` + `limit <= 200` (atau delegasikan ke subagent `monolith-scout`).
- **Jangan memindai semua 16 sirkuit.** Gunakan hanya 2 referensi kanonik: `src/scene/monzaTrack.ts` (pit standar) atau `src/scene/madridTrack.ts` (pit custom OSM) + `src/scene/trackShared.ts` + `src/scene/pitTiming.ts`.
- **Dokumen rujukan (jangan disalin ke memori):** `docs/CODE_MAP.md`, `TRACK_PIT_STANDARDS.md`, `MECHANICS_AND_RULES.md`, `docs/CLAUDE_PROMPTS.md`.

## Skills & Subagents Proyek
- Skills: `/start-task [ID]`, `/verify-project`, `/log-handoff`
- Subagents: `monolith-scout` (cari simbol/baris di monolit), `audit-runner` (jalankan verifikasi & ringkas pass/fail)
- Rules berbasis path di `.claude/rules/` otomatis aktif sesuai file yang sedang dibuka/diedit.
