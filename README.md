# F1 Manager Mobile 3D — 16 Sirkuit 3D 1:1 F1 2026 (termasuk MadRing Madrid & Monza)

Game F1 Manager 3D berbasis web/mobile (Vite + TypeScript + Three.js) dengan simulasi mekanik balap FIA 2026 lengkap: **22 pembalap / 11 tim**, **Team Principal Hub 12 tab**, **Full Race Weekend (FP1–FP3 → Q1–Q3 → 57 Lap GP)**, Pitwall 6-Monitor, Team Radio F1 Live, dan selebrasi podium 3D bergaya karakter **Lollipopman**.
**Multi-sirkuit 3D 1:1:** Ronde 1 **Albert Park Circuit Melbourne (5.278 km, 14 tikungan, 58 lap)**, Ronde 2 **Shanghai International Circuit (5.451 km, 16 tikungan, 56 lap — lebar trek variabel 13.2–20 m)**, Ronde 4 **Bahrain International Circuit (5.412 km, 15 tikungan asli, 57 lap)**, dan Ronde 10 **Red Bull Ring Austria (4.326 km, 71 lap, 10 tikungan)**, Ronde 15 **Autodromo Nazionale Monza (5.793 km, 11 tikungan, 53 lap)**, dan Ronde 16 **MadRing — Madrid Street Circuit / IFEMA (5.414 km, 22 tikungan + Curve 23, 57 lap, elevasi +2,00..+33,41 m)** — total 16 sirkuit 3D terdaftar di `src/scene/circuitTracks.ts` (termasuk Suzuka, Barcelona, Jeddah, Miami, Montreal, Monaco, Silverstone, Spa, Hungaroring, Zandvoort).
Centerline Bahrain & Austria didigitasi dari peta resmi Wikimedia Commons, Melbourne dari **OSM relation 280443 "Albert Park Circuit"** (309 node, 5.296 km), Shanghai dari **OSM relation 2094941 "Shanghai International Circuit"** (257 node, 5.445 km), Monza dari **OSM relation 284565** (293 node, 5.793 km), dan Madrid dari **OSM relation 18813472 "MadRing"** (22 way GP, 215 node, 5.429 m → 5.414 m; elevasi **EU-DEM 25 m**, pit lane OSM way 1552567031) — semuanya diskalakan tepat ke panjang FIA, dengan racing line *Out → Late Apex Kerb → Full-Width Exit* yang 100% legal FIA (2 ban dalam di kerb, 2 ban luar di dalam garis putih); sejak v0.3.3 anchor line dihaluskan menjadi *feasible smooth line* agar fisiknya bisa diikuti AI tanpa wajib menempel kerb setiap apex. Sejak v0.3.6 trek mendukung **lebar aspal variabel** (`getHalfWidthAt(t)`: Shanghai 13.2 m di T7–T10 hingga 20 m di T14/T15, Madrid 12–25 m sesuai tabel resmi) yang dipakai renderer, AI track-limits, dan deteksi kerb.

> Semua aset 100% prosedural (geometri Three.js, tekstur canvas, sintesis Web Audio) — **tanpa file 3D/MP3 eksternal dan tanpa CDN**, sehingga ringan untuk HP kelas bawah.

## Tech Stack

| Komponen | Versi |
| :--- | :--- |
| Node.js | ≥ 18 (diuji pada `v22.17.0`) |
| Vite | `6.4.6` |
| TypeScript | `5.9.x` (`strict`, `noUnusedLocals`, `noUnusedParameters`) |
| Three.js | `0.170.0` |
| Audio | Web Audio API (prosedural) |

## Setup & Menjalankan

```powershell
cd d:\GameAI\F1Manager
npm install          # sinkronisasi dependency (idempoten)
npm run dev          # dev server: http://localhost:5173/  (HMR + host LAN)
```

Perintah verifikasi wajib setelah setiap perubahan:

```powershell
npx tsc --noEmit     # typecheck strict -> harus exit 0
npm run build        # tsc && vite build -> dist/ (harus exit 0)
npm run preview      # pratinjau build produksi
```

## Skrip Headless (Audit & AI Training)

Jalankan `npm run check:career` untuk simulasi karier deterministik, migrasi save, Fast Sim 24 mobil dan regresi AI Team Principal. Tes memakai penyimpanan dalam memori. Kalender dimulai di Bahrain R4 2026 dan berakhir setelah 117 GP pada akhir 2030. Hasil GP kalender dibuat oleh skrip, sedangkan Fast Sim menjalankan fisika sesi secara terpisah.

Untuk memeriksa produksi, jalankan `npx tsc --noEmit` dan `npm run build`. Audit lintasan memakai `scripts/full-race-audit.ts` secara terpisah dengan konfigurasi default Bahrain serta opsi `--melbourne`, `--shanghai` dan `--austria` satu per satu.

```powershell
# Audit full-stack 4 skenario 57 lap (22 mobil / 11 tim / Auto-Manager ON)
.\node_modules\.bin\esbuild.cmd scripts/full-race-audit.ts --bundle --platform=node --format=esm --outfile=scratch/full-race-audit.mjs
node scratch/full-race-audit.mjs
node scratch/full-race-audit.mjs --austria    # Sirkuit Austria / Red Bull Ring 71 lap
node scratch/full-race-audit.mjs --melbourne  # Albert Park Melbourne 58 lap
node scratch/full-race-audit.mjs --shanghai   # Shanghai International Circuit 56 lap
node scratch/full-race-audit.mjs --circuit=monza    # Monza 53 lap (Round 15)
node scratch/full-race-audit.mjs --circuit=madrid   # MadRing Madrid 57 lap (Round 16)

# Smoke test off-track Phase 1–4 (database, career state, clock, car dev, sponsorship, recruitment, staff, weekend)
.\node_modules\.bin\esbuild.cmd scratch/check-offtrack.ts --bundle --platform=node --format=esm --outfile=scratch/check-offtrack.mjs
node scratch/check-offtrack.mjs

# Feature Simulation Harness off-track Phase 1–5 (config JSON → laporan MD/JSON + exit code 0/1)
.\node_modules\.bin\esbuild.cmd scratch/feature-sim.ts --bundle --platform=node --format=esm --outfile=scratch/feature-sim.mjs
node scratch/feature-sim.mjs                                              # default: scratch/feature-sim.config.json
node scratch/feature-sim.mjs --check-only                                 # validasi skema config saja
node scratch/feature-sim.mjs --json                                       # ringkasan JSON ke stdout
node scratch/feature-sim.mjs --config scratch/feature-sim.scenarios/01-season-cycle.json
node scratch/feature-sim.mjs --config scratch/feature-sim.scenarios/02-youth-academy.json
node scratch/feature-sim.mjs --config scratch/feature-sim.scenarios/03-staff-radio-weekend.json
# Laporan: scratch/feature-sim-report.md + .json (skenario: scratch/feature-sim-report-<nama>.md + .json)

# CMA-ES cornering / wheel-to-wheel AI trainer
npm run train:ai

# CMA-ES Auto-Manager & 11-team strategy trainer
.\node_modules\.bin\esbuild.cmd scripts/train-strategy.ts --bundle --platform=node --format=esm --outfile=scratch/train-strategy.mjs
node scratch/train-strategy.mjs
```

## Struktur Proyek

```
index.html                 Shell UI mobile-first (386 DOM id)
src/main.ts                Koordinator 10 Hz simulasi + wiring seluruh modul
src/config/
  regulations.ts           Developer-only FIA 2026 regulation patch system
  calendar2026.ts          Kalender resmi 24 seri 2026 + jadwal 3 hari + sprint points
src/scene/                 Melbourne / Albert Park 1:1, Shanghai 1:1 (16 turn, lebar variabel),
                           Bahrain 1:1 (15-turn real layout), Austria / Red Bull Ring 1:1,
                           Monza 1:1 (Round 15), MadRing Madrid 1:1 (Round 16, IFEMA + EU-DEM),
                           circuitTracks (registry), mobil F1 2026, chibi pit crew,
                           podium Lollipopman, race engine
src/sim/                   Geometri (melbourneGeometry, shanghaiGeometry, bahrainGeometry,
                           austriaGeometry, monzaGeometry, madridGeometry, dll), AI CMA-ES
                           (27 gen), fisika, cuaca, aturan FIA, weekend, radio
src/sim/careerState.ts     CareerStateV2 (localStorage v2, migrasi v1→v2, Cost Cap, inbox)
src/sim/careerClock.ts     Jam karir harian: ATR, Summer Shutdown, R&D, gardening leave, scouting, PR
src/sim/carDevelopment.ts  R&D Design/Research, manufaktur, damage/fallback, PU pool, pit crew
src/sim/sponsorship.ts     Sponsor market, livery decal config, evaluasi weekend, PR obligation
src/sim/recruitment.ts     Scouting + Fog-of-War, FIA Super Licence, negosiasi kontrak, akademi, rookie FP1
src/sim/staffMarket.ts     Hire Car/Race Engineer, Gardening Leave, affinity & team radio info
src/data/                  Database 109 pembalap, 51 Car Engineer, 35 Race Engineer, 24 sponsor
src/ui/gameMenu.ts         Team Principal Hub 12 tab + career save/load (off-track Fase 1–4)
src/audio/f1Audio.ts       Sintesis mesin V6 Turbo-Hybrid 2026 + squelch radio
scripts/                   Audit & training headless (esbuild + node)
scratch/feature-sim.ts     Feature Simulation Harness off-track Fase 1–5 (config JSON → laporan MD/JSON)
scratch/feature-sim.config.json + scratch/feature-sim.scenarios/  Tur default + 3 skenario contoh
                           (01-season-cycle, 02-youth-academy, 03-staff-radio-weekend)
```

## Dokumentasi

- `CHANGELOG.md` — riwayat perubahan per tanggal (Added/Changed/Verified).
- `GAME_DESIGN.md` — Game Design Document (visi, UI/UX, milestone).
- `MECHANICS_AND_RULES.md` — Regulasi FIA 2026, racing line, fisika, AI terlatih.
- `DEV_LOG.md` — Handoff arsitektur, benchmark, konvensi, blueprint roadmap, dan **Change Log (§7)**.

## Catatan Build Rilis

Tombol `DEV` (`DEV: FP1..RACE`, `DEV ↻`, `DEV 🏁`), **DEV CIRCUIT SWITCHER** di Team HQ (Melbourne ↔ Shanghai ↔ Bahrain ↔ Austria untuk ganti 3D track saat testing), dan overlay **🧪 QA TEST PANEL** (semua fitur: session jump, race control, weather, pit, crash lab, utilitas) dipakai untuk QA internal — **hapus/sembunyikan sebelum packaging** (Capacitor Android APK / PWA).
Akses: Race View 3D → tombol **`HQ`** di top-right bar → drawer `TEAM HQ` → `DEV CIRCUIT SWITCHER` / `🧪 OPEN FULL QA TEST PANEL`.
