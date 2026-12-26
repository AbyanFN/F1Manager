# Bug Hunt Report V4 — F1 Manager Mobile 3D (`V4-22` Pre-APK Gate)

**Tanggal**: 2026-12-26  
**Status**: **SEMUA BUG DIPERBAIKI & TERVERIFIKASI** (`TOTAL FAILED: 0`, `END errors 0`, **0 bug terbuka** — lulus gerbang wajib sebelum `V4-23` Android APK)  
**Cakupan**:
- **Part A — Headless Simulation Audit**: 16 sirkuit 3D (`V4-01..V4-06` + `V4-03b..V4-03d`), Thermal/Cooling/Adaptability (`V4-07..V4-08`), 6 seri Sprint 2026 (`V4-09..V4-10`), `full-race-audit` (Bahrain, Austria, Melbourne, Shanghai 16/16 + Spa 4/4), 3 layer AI `--eval-only` (`V4-13`, `V4-16`), Loophole/FIA & Drama Personel (`V4-14..V4-15`), Race Team Radio (`V4-17`), Multi-Slot Save & Migrasi (`V4-19`), serta `npm run check:career` (V3 + TASK-22 fuzz).
- **Part B — Live Browser QA Suite** (`http://127.0.0.1:5234/qa`): **8/8 kombinasi** (`568×320`, `844×390`, `915×412`, `1280×720` × Slot 1 Ferrari 22 mobil & Slot 2 Quartz Mode B 24 mobil), alur penuh `Start Gate → 12 Hub Tabs (Eureka Loophole, Paddock Suspicion, Promosi Staf) → FP1 (Garage Out/In) → Q1 → Strategy Planner → Race (6 Kamera, Speed 1x..30x, Mixer, Radio, Pit Stop 3D, Heavy Rain + Safety Car) → Podium`.

---

## Ringkasan Perbaikan (`V4-22`)

### Perbaikan Tahap Awal `V4-22` (sudah masuk sebelum lanjutan sesi ini)
1. **Pit Lane, Pit Box & Safety Car Monaco** (`src/scene/monacoTrack.ts`, `src/scene/pitTiming.ts`): penyesuaian jarak fast lane, pit box, dan posisi parkir Safety Car agar memenuhi invarian `TRACK_PIT_STANDARDS.md`.
2. **Disposal Resource Three.js & Race Condition `setCircuit`** (`src/scene/disposeUtils.ts`, `src/scene/raceScene.ts`): pembersihan resource penuh saat perpindahan sirkuit dan pencegahan race condition load asinkron.
3. **Kamera T-Cam Rigid Lock & Pemilihan Kamera** (`src/scene/raceScene.ts`): penguncian T-Cam dan kestabilan perpindahan 6 preset kamera.
4. **Keausan Ban Mobil Parkir di Garasi** (`src/main.ts`, `src/sim/f1Physics.ts`): mencegah keausan ban untuk mobil yang masih berada di dalam garasi saat FP/Qualy (diverifikasi ulang lewat `parked wear` di 8/8 suite browser).
5. **Sinkronisasi Waktu Simulasi Saat FPS Rendah** (`src/main.ts`, `src/scene/raceScene.ts`): menjaga laju waktu simulasi tetap sinkron pada frame lambat.
6. **Jarak Sprint Singapore & Keausan Sprint** (`src/config/regulations.ts`, `src/sim/fastSessionSim.ts`): perbaikan jarak lap ~100 km Singapore dan keausan ban sesi Sprint (6/6 seri Sprint PASS).
7. **Rollback Transaksi Multi-Slot Save Saat Storage Gagal** (`src/sim/saveSlots.ts`): rollback penuh seluruh key saat kuota `localStorage` gagal agar slot tujuan tetap utuh 100%.
8. **Identitas Pembalap Dinamis pada UI** (`src/main.ts`): sinkronisasi identitas pembalap aktif (`LEC`/`HAM`, `ARO`/`BRO`, dll.) tanpa hardcode `VER`/`NOR` (diverifikasi di modal Setup & HUD pada 8/8 kombinasi browser).
9. **Tumpang Tindih Pesan Safety Car di Layar Kecil** (`src/style.css`): penataan ulang posisi banner flag/SC pada landscape pendek (diverifikasi ulang pada `568×320` dan `844×390`).

### Perbaikan Tahap Lanjutan `V4-22` (2026-12-26)
1. **Performa Cold Build Monaco `< 120 ms` Tanpa Menurunkan Ambang** ([src/sim/monacoGeometry.ts](src/sim/monacoGeometry.ts), [src/scene/trackShared.ts](src/scene/trackShared.ts), [src/scene/monacoTrack.ts](src/scene/monacoTrack.ts)):
   - `monacoGeometry.ts`: menambahkan `precomputeCentripetalArcLengths()` zero-GC (2400 divisi tetap, `len=3337.01m`, `lap=77.00s` eksak) dan memoization profil immutabel (`cachedMonacoProfile`).
   - `trackShared.ts`: mengganti spatial hash `Map` dengan flat typed-array grid (`30 m` cell, ring early-out) di `createTrackClearanceHelper()`; menambahkan opsi `flatUpNormals` & `skipUpCheck` di `buildRibbonGeometry()`; mengoptimalkan `makeAsphaltTexture()`, `makeCrowdTexture()`, `makeGarageEpoxyTexture()`, dan `makeGarageFasciaAtlas()` (batching `fillStyle`/`beginPath`); menulis matriks & linear RGB ter-cache langsung di `buildTeamGarageBays()`; serta memakai ulang `unitBox` di `createGrandstand()`.
   - `monacoTrack.ts`: mengganti `ExtrudeGeometry` dengan `buildPrismGeometry()` terindeks (termasuk reuse `garageUpperGeo` & hull yacht); memakai `buildUniformFrames()` sekali + subsampling (`SAMPLES = 800`, `f550` 400, `f250` 200, `refFrames` 80) dengan offset cek barrier `±4.25 m` sesuai panjang `8.5 m`; memakai ulang `asphaltTex` dan sample `pitStrip`; LCG PRNG untuk pohon; serta direct `instanceMatrix.array` via `setInstY()`.
   - **Hasil**: turun dari **185–190 ms** → **58–114 ms** (**5/5 cold run PASS**, `0 OBSTRUCTIONS`, `249 indexedMeshes`, `15 grandstands`).
2. **Helper & Pengujian Radio Rain Rearm + Anti-Stale** ([src/sim/teamRadio.ts](src/sim/teamRadio.ts), [src/main.ts](src/main.ts), [scratch/check-v4-all.ts](scratch/check-v4-all.ts)):
   - Mengekspor `shouldRearmRainWarning()` dan `resolveRadioMaxSimAgeSec()` dari `src/sim/teamRadio.ts` dan menyambungkannya ke `src/main.ts` (`displayRadioExchange` & loop cuaca).
   - Memperkuat uji `radio` di `scratch/check-v4-all.ts`: siklus rearm hujan pasca cooldown global 26 s, batas TTL `1x` (120 s) / `15x`–`30x` (90 s), keutuhan tag finis (`DNF`/`WIN`/`PODIUM`/`POINTS`/`FINISH` = `Infinity` sim-age namun tetap tunduk pada wall-clock 12 s & `valid()`), invalidasi konteks (`inPit`/`dnf`/`flag`/`waterDepthMm >= 1.2`), serta global cooldown `30x` (300 s).
   - Merapikan komentar header `scratch/check-v4-all.ts` agar memuat perintah esbuild + plugin `AuditRenderer` yang dapat langsung direproduksi.
3. **Koridor `.incident-toast` & Anti-Overlap `.pit-row-pill` vs `.f1-radio-box`** ([src/style.css](src/style.css)):
   - Di `@media (max-width: 700px)` landscape pendek: menempatkan `.incident-toast` di koridor aman saat `#drv-quick-0` atau `#drv-quick-1` terbuka agar banner penalti tidak terpotong di kiri pada `568×320`.
   - Di `@media (max-width: 1024px)` landscape pendek: menyembunyikan `.pit-row-pill` sementara `.f1-radio-box:not(.hidden)` tampil (mengikuti pola `#strat-callout`), menghilangkan sedikit overlap antara pill `FAST PIT` dan kartu `TEAM RADIO` pada `915×412`.
4. **Ketahanan Harness Browser QA** ([scratch/check-v4-all.ts](scratch/check-v4-all.ts)):
   - Hanya mengklik `[data-qa-rc="sc"]` (yang bersifat *toggle*) bila `g.flag() !== 'SC'` agar tidak mematikan Safety Car yang baru otomatis dipicu oleh `HEAVY_RAIN`.
   - Menjaga klik toggle mobile `[aria-controls="drv-quick-0"]` dengan `if (visible(...))` agar run desktop `1280×720` berjalan bersih sampai Podium.

---

## Hasil Verifikasi Part A — Headless Simulation Audit

| Pengujian | Hasil | Catatan |
|---|---|---|
| `npx tsc --noEmit` | **PASS (exit 0)** | Dijalankan ulang pasca edit CSS terakhir |
| `npm run build` | **PASS (exit 0)** | `built in 8.21s`, 115 modul |
| `npm run check:career` | **PASS (exit 0)** | 5 musim 2026–2030, TASK-22, `ALL V3-14 CHECKS PASSED` |
| `scratch/check-monaco-scene.ts` (5 cold run) | **PASS 5/5 (exit 0)** | `104, 104, 114, 111, 58 ms` (`< 120 ms`), `len=3337.01m`, `lap=77.00s`, `0 OBSTRUCTIONS` |
| `scratch/check-monza-scene.ts` | **PASS (exit 0)** | `0 OBSTRUCTIONS`, `len=5793.00m`, `indexedMeshes=619` |
| `scratch/check-madrid-scene.ts` | **PASS (exit 0)** | `0 OBSTRUCTIONS`, `len=5413.99m`, `indexedMeshes=404` |
| `scratch/check-v4-all.ts` (bundled w/ `AuditRenderer`) | **PASS (exit 0)** | `TOTAL FAILED: 0 []` (thermal, 6 Sprint, radio rearm/anti-stale, saves/rollback, 22/24 × 16 sirkuit, disposal) |
| `scratch/check-pit-stop-all-tracks.ts` | **PASS 16/16 (exit 0)** | Semua 16 sirkuit lulus gate pit & pit crew |
| `scratch/check-pit-timing.ts` | **PASS (exit 0)** | `ALL PIT TIMING CHECKS PASSED ✔` |
| `scratch/check-pit-visuals.ts` | **PASS (exit 0)** | `ALL CIRCUITS PASS` |
| `scratch/check-v4-01-pitlane.ts` | **PASS 14/14 (exit 0)** | `maxOver=0.000` |
| `scratch/check-garage-order.ts` | **PASS (exit 0)** | `GARAGE ORDER: ALL CIRCUITS PASS` |
| `scratch/check-car-batch.ts` | **PASS (exit 0)** | `53 meshes/car`, `19 mats`, `5829 verts`, `hasNaN: false` |
| `scratch/check-podium.ts` | **PASS (exit 0)** | `ALL PODIUM CEREMONY CHECKS PASSED` |
| `scratch/check-v4-14.ts` | **PASS (exit 0)** | `V4-14 SMOKE: ALL PASS` |
| `scratch/check-v4-15.ts` | **PASS 7/7 (exit 0)** | `V4-15 SMOKE: 7/7 PASS` |
| `scripts/full-race-audit.ts` (Bahrain, Austria, Melbourne, Shanghai + Spa) | **PASS (exit 0)** | 16/16 + Spa 4/4 `ALL METRICS BALANCED & REALISTIC ✓` |
| `npm.cmd run train:ai -- --eval-only` | **PASS (exit 0)** | Trained fitness `121.7` vs default `53.6` |
| `npm.cmd run train:strategy -- --eval-only` | **PASS (exit 0)** | Trained fitness `40.5` vs default `30.5` |
| `npm.cmd run train:principals -- --eval-only` | **PASS 18/18 (exit 0)** | Fitness `89.49`, spread `0.090`, sat `0.0%`, min kas `$25.1M`, voting `100.0%` |

---

## Hasil Verifikasi Part B — Live Browser QA Suite (8/8 Kombinasi)

Server QA terisolasi: `http://127.0.0.1:5234/qa` · Hasil akhir: **`END errors 0`**

| Viewport | Slot / Tim | Grid | Hub 12 Tab + Grey/Staff | FP1 Garage Out/In | Q1 | Strategy | 6 Cams / 1x..30x / Mixer / Radio / Pit / Heavy Rain + SC | Podium | Errors |
|---|---|---:|:---:|:---:|:---:|:---:|:---:|:---:|---:|
| `568×320` | Slot 1 · Ferrari (`FER`) | 22 | PASS | PASS | PASS | PASS | PASS (`SC WAITING_LEADER`) | PASS (`LEC`) | **0** |
| `568×320` | Slot 2 · Quartz (`QAT`) | 24 | PASS | PASS | PASS | PASS | PASS (`SC WAITING_LEADER`) | PASS (`ARO`) | **0** |
| `844×390` | Slot 1 · Ferrari (`FER`) | 22 | PASS | PASS | PASS | PASS | PASS (`SC WAITING_LEADER`) | PASS (`LEC`) | **0** |
| `844×390` | Slot 2 · Quartz (`QAT`) | 24 | PASS | PASS | PASS | PASS | PASS (`SC WAITING_LEADER`) | PASS (`ARO`) | **0** |
| `915×412` | Slot 1 · Ferrari (`FER`) | 22 | PASS | PASS | PASS | PASS | PASS (`pitVisibleDuringRadio: false`) | PASS (`LEC`) | **0** |
| `915×412` | Slot 2 · Quartz (`QAT`) | 24 | PASS | PASS | PASS | PASS | PASS (`pitVisibleDuringRadio: false`) | PASS (`ARO`) | **0** |
| `1280×720` | Slot 1 · Ferrari (`FER`) | 22 | PASS | PASS | PASS | PASS | PASS (`SC WAITING_LEADER`) | PASS (`LEC`) | **0** |
| `1280×720` | Slot 2 · Quartz (`QAT`) | 24 | PASS | PASS | PASS | PASS | PASS (`SC WAITING_LEADER`) | PASS (`ARO`) | **0** |

**Pemeriksaan visual akhir**:
- `568×320`, `844×390`, `915×412`, dan `1280×720` bersih tanpa overlap pada pesan Safety Car, `CHEQUERED FLAG`, leaderboard, minimap, driver cards, `PARC FERMÉ`, maupun Podium (`final_step_99.png`: `ARO #50`, `LEC #16`, `BRO #34` di podium Australia dengan banner `SC · AWAITING LEADER PICKUP` dan `STORM / LOW GRIP` rapi).
- Pada `915×412`, `.pit-row-pill` (`FAST PIT`) tersembunyi bersih selama `.f1-radio-box` (`TEAM RADIO`) tampil sehingga tidak ada lagi tabrakan visual.

---

## Catatan & Batasan
- **Belum ada pekerjaan Android APK (`V4-23`)** — task `V4-22` hanya membuka gerbang menuju `V4-23`.
- Server QA `http://127.0.0.1:5234/qa` yang sudah aktif dari sesi sebelumnya digunakan langsung dan dibiarkan berjalan (tidak dihentikan paksa karena berada di luar proses sandbox ini).
- `V4-20` pada Tabel Master tetap dibiarkan sesuai status sebelumnya (tidak diubah di sesi ini).
