# AGENT TASK V3: Off-Track Realism, Visual-First UI & AI Audit Fixes

> **STATUS:** `V3-00` (Fase 1) SELESAI. Sisa 14 Micro-Tasks (`V3-01` s/d `V3-14`) — **1 Sesi = 1 Task**.
> Dokumen ini dirancang agar setiap agent bekerja **presisi, hemat token, minim konflik, dan Visual-First**.

---

## 0. PROTOKOL HEMAT TOKEN ("1 SESI = 1 TASK" + ZERO-WASTE READ)

1. **SATU SESI = HANYA 1 TASK `NEXT`!** Baca **`L1–L62`** file ini untuk melihat task `NEXT` di Tabel Master, lalu gunakan `Select-String -Path AGENT_TASK_V3_OFFTRACK_REALISM.md -Pattern "### .V3-"` dan `read_file` **HANYA ~25 baris kartu task `NEXT` tersebut**. **DILARANG baca seluruh dokumen ini sekaligus.**
2. **HANYA BACA & UBAH FILE DI WHITELIST TASK TERSEBUT (+ `Upstream Notes`-nya).** Dilarang scan glob massal atau membaca file besar secara penuh (`src/main.ts`, `src/ui/gameMenu.ts`, `src/sim/careerState.ts`, `src/style.css` wajib pakai `Select-String` lalu `read_file` slice 40–120 baris).
3. **GLOBAL BLACKLIST (DILARANG BACA/UBAH kecuali tertulis eksplisit di kartu task):**
   - Semua geometri & scene 3D track (`src/sim/*Geometry.ts`, `src/scene/*Track.ts`, `circuitTracks.ts`, `f1Car2026.ts`, `pitCrew.ts`, `podiumCeremony.ts`, `raceScene.ts`), audio (`src/audio/**`), `scripts/train-*.ts`, `career-preview/**`.
4. **PRINSIP DESAIN WAJIB — VISUAL-FIRST (MINIM TEKS):**
   - Hindari paragraf panjang. Utamakan **inline SVG ringan** (radar, ring gauge, sparkline), **progress bar berwarna**, **rank/form pills**, dan **kartu ikon KPI**. Zero aset eksternal & zero package npm baru.
5. **ATURAN TEKNIS WINDOWS & SAVE COMPATIBILITY:**
   - PowerShell 5.1 pakai `;` bukan `&&`. Wajib `strict`, `noUnusedLocals`, `noUnusedParameters`.
   - Semua field baru di `CareerStateV2` wajib **merge-safe** di `loadCareerState()` agar save lama tidak rusak.
   - `src/config/regulations.ts` tetap developer-only (read-only di UI).
6. **4 LANGKAH PENUTUP WAJIB SEBELUM STOP:**
   1. Jalankan `npx tsc --noEmit; if ($LASTEXITCODE -eq 0) { npm run build }; if ($LASTEXITCODE -eq 0) { npm run check:career }` + smoke test fitur task ini (semua wajib exit `0`).
   2. Update **Tabel Master**: ubah `V3-NN` → `DONE` dan `V3-(NN+1)` → `NEXT`.
   3. Isi **`Completion Log`** di `V3-NN`, dan tambahkan **`Upstream Notes`** (path file + simbol API baru) ke kartu `V3-XX` hilir yang terdampak.
   4. Tambah 2–4 baris ringkas ke paling atas `CHANGELOG.md` (baca `L1–L25` saja), lalu **BERHENTI TOTAL**.

---

## 1. TABEL MASTER STATUS (`V3-00` s/d `V3-14`)

| ID | Fitur (1 Task = 1 Fitur) | Status | Ringkasan / Tanggal |
| :---: | :--- | :---: | :--- |
| `V3-00` | Poin FIA 2026, Fix AI Physics Leak & Double-Growth, Profil Pembalap Visual & Standings | `DONE` | 2026-12-23 — `driverHistory.ts`, `f1Physics.isPlayer`, Countback/90%/Partial Pts, Driver Profile Modal, F1.com Standings |
| `V3-01` | Engine Simulasi Feeder Series FIA (F2 / F3 / F4 / F1 Academy + Appendix L Rolling 3-Yr SL) | `DONE` | 2026-12-24 — Simulasi feeder, SL 3 musim, promosi & arsip |
| `V3-02` | Tab Klasemen Visual F2 / F3 / F4 / F1 Academy (Klik Nama → Profil Pembalap) | `DONE` | 2026-12-24 — Klasemen feeder, filter regional & profil |
| `V3-03` | Sistem OVR Berbobot & Pertumbuhan Semua Pembalap (Pemain + AI + Feeder + Kurva Usia) | `DONE` | 2026-12-24 — XP balapan, potensi dinamis, usia & sinkronisasi |
| `V3-04` | Visual Car Comparison / Grid Ranking (`#1..#12`, SVG Radar + Rank Bars + 1-Klik Upgrade) | `DONE` | 2026-12-24 — Radar 6 aspek, peringkat & akses R&D |
| `V3-05` | Developing Mobil Realistis (Spec Mobil Baru Tiap Musim, Peran Engineer & AI Upgrade Per Part) | `DONE` | 2026-12-24 — Riset per part, spesifikasi v1, engineer & AI 70/30 |
| `V3-06` | Profil Staf Visual, Morale, Counter-Offer Poaching & Koneksi Penuh Race Engineer | `DONE` | 2026-12-24 — Profil, morale, tawaran rival, pit & strategi |
| `V3-07` | Optimasi AI On-Track (Blue Flag), Strategy (Cover-Undercut/Fuel), AI PU Wear & Fast Sim | `DONE` | 2026-12-24 — Blue flag, undercut, bahan bakar, PU & Fast Sim |
| `V3-08` | Rollover Bersih (`puPool`/`rookieFp1`), Wajib 4× Rookie FP1, Gearbox RNC, Back-of-Grid & ATR 1 Jan/1 Jul | `DONE` | 2026-12-24 — Reset musim, FP1, GBX, grid & ATR |
| `V3-09` | Super Licence Penalty Points (12 Poin = 1-Race Ban) & Reserve Driver Substitution | `DONE` | 2026-12-24 — Poin 365 hari, ban, absen medis & pengganti |
| `V3-10` | Ekonomi Realistis (Payroll Bulanan, Freight GP, SVG Cashflow Sparkline & Facility Wear) | `DONE` | 2026-12-24 — Gaji, utilitas, logistik GP, keausan & Ledger |
| `V3-11` | Jatuh Tempo Kontrak Pembalap/Staf (`contractEndYear`) & Durasi/Termination Sponsor | `DONE` | 2026-12-24 — Peta kontrak, EXPIRING & Renewal, durasi/terminasi sponsor |
| `V3-12` | True AI-to-AI Silly Season (Transfer Kursi & Staf Nyata + Sync Grid AI di `main.ts`) | `DONE` | 2026-12-24 — `aiTeamRosters` merge-safe, transfer AI nyata + ticker Inbox visual, sync identitas mobil AI |
| `V3-13` | Paddock Dilemmas Visual, FIA Prize Giving Gala & Next-Year Car Launch Concept | `DONE` | 2026-12-24 — `paddockEvents.ts` (dilema 3-GP + chip dampak, gala 6 trofi + finansial, 4 konsep launch +12 pts), modal/card visual & gate `carLaunchConcept` |
| `V3-14` | Verifikasi Menyeluruh V3, Multi-Season Fuzzing (2026–2030) & Audit Regresi Final | `DONE` | 2026-12-24 — `scratch/check-v3-all.ts` (9 group, fuzz 5 musim 117 GP), hardening save/finance/AI/feeder, `check:career` exit 0 |

---

## 2. KARTU SPESIFIKASI PER TASK

### `V3-00` — Poin FIA 2026, Fix AI Leak & Profil Pembalap Visual (`DONE`)
- **Completion Log:** `DONE (2026-12-23)` | Files: `src/sim/driverHistory.ts` (baru), `src/config/regulations.ts`, `src/config/calendar2026.ts`, `src/sim/f1Physics.ts`, `src/sim/fastSessionSim.ts`, `src/sim/careerClock.ts`, `src/sim/careerState.ts`, `src/main.ts`, `src/ui/gameMenu.ts`, `src/style.css`, `scratch/check-v3-fase1.ts`.
- **Shared APIs untuk Task Hilir:**
  - `src/sim/driverHistory.ts`: `ChampionshipBookState`, `DriverAllTimeStats`, `DriverCareerSeasonEntry`, `createDefaultChampionshipBook`, `normalizeChampionshipBook`, `getDriverAllTimeStats`, `compareFiaCountback`, `recordGpToChampionshipBook`, `recordSprintToChampionshipBook`, `archiveSeasonInChampionshipBook`, `getDriverTeammateH2H`, `getWdcDriverIds`.
  - `CareerStateV2.championshipBook` (merge-safe di `loadCareerState`, arsip otomatis di `advanceCareerRound`).
  - `gameMenu.ts`: `renderDriverLink(dbId, labelHtml, cls?)` (membuka `#hm-drvprofile-backdrop`), `renderOvrRingSvg(ovr, accent)`, `renderProfileRadarSvg(axes, accent)`.
  - `f1Physics.ts`: `CarPhysicsInput.isPlayer?: boolean` mengisolasi modifier pemain (`ptMods`/`wMods`/`greyMods`) dari mobil AI.

---

### `V3-01` — Engine Simulasi Feeder Series FIA (`src/sim/feederSeries.ts`)
- **Detail Mekanisme:**
  - Buat `src/sim/feederSeries.ts` menggantikan `simulateFeederMonth` acak di `careerClock.ts`.
  - 4 kategori mengikuti kalender F1: **FIA F2** (14 ronde: Quali + Sprint reverse Top 10 `[10,8,6,5,4,3,2,1]` + Feature `[25,18,15,12,10,8,6,4,2,1]` + `+2` Pole + `+1` FL), **FIA F3** (10 ronde: Sprint Top 10 `[10..1]` + Feature + `+2/+1`), **F4** (7–8 ronde regional Italian/British/Spanish/UAE), **F1 Academy** (7 ronde).
  - Skor tiap ronde dihitung deterministik dari **6 atribut pembalap (`developDriver`) + kekuatan tim feeder (Prema/Invicta/ART/Campos > papan bawah) + cuaca + peluang insiden/DNF (~8–12%)**.
  - **Super Licence FIA Appendix L:** catat `slHistory: Array<{ season: number; pts: number; source: string }>` di `DriverProgressEntry`; poin SL diberikan di akhir musim sesuai peringkat klasemen akhir (`F2: 40-40-40-30-20-10-8-6-4-3`; `F3: 30-25-20-15-12-9-7-5-3-2`; `F4: 12-10-7-5-3-2-1`; `F1 Academy: 10-7-5-3-1`) dan total SL dihitung sebagai **rolling 3 musim terakhir** (+ bonus FP1 rookie).
  - **Promosi Nyata (Rollover):** Juara F2 dilarang ikut F2 lagi (naik ke `F1_RESERVE`/bursa F1); cek batas usia FIA (`F3 ≥ 16`, `F2 ≥ 17`, `F1 ≥ 18 & SL ≥ 40`); arsipkan hasil klasemen & trofi juara feeder ke `state.championshipBook.career[id]` (memakai `getDriverAllTimeStats`) sehingga langsung muncul di Driver Profile Modal!
  - Persist `state.feederBook` di `CareerStateV2` (merge-safe di `loadCareerState`).
- **File Baru:** `src/sim/feederSeries.ts`
- **Read Whitelist:** `src/sim/driverHistory.ts` (`L1–L95`, `L380–L440`), `src/sim/careerClock.ts` (`L165–L205`, `L390–L425`), `src/sim/regenGenerator.ts` (`L125–L190`), `src/sim/careerState.ts` (`L2050–L2110`, `L3470–L3525`, `L3990–L4055`), `src/data/driversDatabase.ts` (`L1–L45`, `L175–L295`).
- **Edit Whitelist:** `src/sim/feederSeries.ts`, `src/sim/careerState.ts`, `src/sim/careerClock.ts`, `src/sim/regenGenerator.ts`.
- **Upstream Notes:** [V3-00] `CareerStateV2.championshipBook` + `getDriverAllTimeStats(book, driverId)` + `DriverCareerSeasonEntry` (sudah mendukung `series: 'F1'|'F2'|'F3'|'F4'|'F1_ACADEMY'`) tersedia di `src/sim/driverHistory.ts`.
- **Completion Log:** `DONE (2026-12-24)` | `src/sim/feederSeries.ts` (baru), `careerClock.ts`, `careerState.ts`, `regenGenerator.ts`. Kalender deterministik, 4 wilayah F4, arsip trofi, SL rolling & promosi. tsc, build, check:career dan smoke 2026–2029 exit 0.

---

### `V3-02` — Tab Klasemen Visual F2 / F3 / F4 / F1 Academy
- **Detail Mekanisme:**
  - Perluas tab **Standings** di `gameMenu.ts` dengan sub-tab bar visual: `F1` (`Teams + Drivers + Matrix`) | `FIA F2` | `FIA F3` | `F4` | `F1 Academy`.
  - Tiap klasemen feeder menampilkan: Pos badge, **Nama Pembalap klik-buka Profil (`renderDriverLink`)**, badge Tim Feeder, chip Akademi (highlight khusus anak akademi pemain!), Wins/Poles ikon, progress bar poin relatif ke leader, dan **pill proyeksi SL** (`+40 SL`, `+30 SL`, dst.), plus tombol filter sub-seri F4 (`ALL / Italian / British / Spanish / UAE`).
  - Visual-first, minim teks, responsif sampai 360px.
- **File Baru:** *(tidak ada)*
- **Read Whitelist:** `src/sim/feederSeries.ts` (header & export), `src/ui/gameMenu.ts` (slice `renderStandingsTab` & `attachDynamicListeners`), `src/style.css` (100 baris terakhir).
- **Edit Whitelist:** `src/ui/gameMenu.ts`, `src/style.css`.
- **Upstream Notes:** [V3-00] `renderDriverLink(dbId, labelHtml)` sudah ada di `gameMenu.ts` dan membuka `#hm-drvprofile-backdrop`. *(V3-01 akan menambahkan API `feederBook` & helper klasemen di sini).*
- **Upstream Notes:** [V3-01] `src/sim/feederSeries.ts` — `FEEDER_CALENDAR`, `FeederSeries`, `FeederBook`, `FeederStanding`, `getFeederStandings(state.feederBook, series)`, `simulateFeederRound(state)`, `finishFeederSeason(state, displayName)`. `src/sim/careerState.ts` — `CareerStateV2.feederBook.rounds[series]`, `DriverProgressEntry.slHistory`. F4 terpisah Italian/British/Spanish/UAE.
- **Completion Log:** `DONE (2026-12-24)` | `src/ui/gameMenu.ts`, `src/style.css` — sub-tab seri, filter F4, tautan profil, sorotan akademi, statistik dan proyeksi SL. tsc, build, check:career dan smoke render/listener exit 0. Tanpa API publik baru.

---

### `V3-03` — Sistem OVR Berbobot & Pertumbuhan Semua Pembalap (Pemain + AI + Feeder)
- **Detail Mekanisme:**
  - Hapus pemotongan paksa `initialBand` di `driverDevelopment.ts` agar OVR awal sesuai nilai DB asli (`F4 46–59`, `F1_ACADEMY 52–62`, `F3 57–68`, `F2 64–76`, `F1_RESERVE 71–78`, `F1 77–95`).
  - **Rumus OVR Berbobot:** `computeWeightedOvr(p) = round(0.30*pace + 0.22*racecraft + 0.18*smoothness + 0.14*consistency + 0.10*wetSkill + 0.06*adaptability)` — wajib dipakai setiap kali atribut berubah (latihan, Race XP, maupun penuaan!).
  - **Race XP Semua Pembalap:** setelah tiap GP F1 (`recordCareerGP`) & tiap ronde feeder (`feederSeries.ts`), semua pembalap (Pemain + AI F1 + Feeder + Akademi) menerima XP sesuai performa × **kurva usia 5 fase** (`15–20: 1.6×`, `21–25: 1.2×`, `26–32: 0.6×`, `33–36: 0.15× / pace -1 di 35+`, `37+: pace -1.5..-2 & adaptability -1 → OVR ikut turun alami!`).
  - **Dynamic Potential:** simpan `potential` dinamis di `DriverProgressEntry`; rookie champion F3/F2 mendapat *Breakthrough* (`+2..+4` potensial), stagnan 3 musim di papan bawah F2 mengalami *Stagnation* (`-2..-4`).
  - **Sync Penuh ke Race:** di `main.ts` (`syncPlayerRosterFromCareer` / sync driver AI), ikutkan `wetSkill` (mis. modifier grip hujan di `f1Physics`/`main.ts`) dan pastikan perubahan atribut hasil training/aging langsung memengaruhi pace AI & pemain.
- **File Baru:** *(tidak ada)*
- **Read Whitelist:** `src/sim/driverDevelopment.ts`, `src/sim/regenGenerator.ts` (`L120–L170`), `src/sim/careerState.ts` (`DriverProgressEntry`, `recordCareerGP`), `src/main.ts` (`L450–L475`).
- **Edit Whitelist:** `src/sim/driverDevelopment.ts`, `src/sim/regenGenerator.ts`, `src/sim/careerState.ts`, `src/main.ts`, `src/sim/feederSeries.ts` (hook Race XP feeder).
- **Upstream Notes:** *(V3-01 akan menambahkan hook ronde feeder di sini).*
- **Upstream Notes:** [V3-01] `src/sim/feederSeries.ts` — `FEEDER_CALENDAR`, `FeederSeries`, `FeederBook`, `FeederStanding`, `getFeederStandings(state.feederBook, series)`, `simulateFeederRound(state)`, `finishFeederSeason(state, displayName)`. `src/sim/careerState.ts` — `CareerStateV2.feederBook.rounds[series]`, `DriverProgressEntry.slHistory`. F4 terpisah Italian/British/Spanish/UAE.
- **Completion Log:** `DONE (2026-12-24)` | `src/sim/driverDevelopment.ts`, `careerState.ts`, `feederSeries.ts`, `regenGenerator.ts`, `src/main.ts`. OVR berbobot, XP GP/feeder, usia 37+ ×0,05, potensi rookie dan stagnasi kuartil bawah F2. tsc, build, check:career dan smoke 109 pembalap exit 0.

---

### `V3-04` — Visual Car Comparison / Grid Ranking (`#1..#12`, SVG Radar + Rank Bars + 1-Klik Upgrade)
- **Detail Mekanisme:**
  - Tambah helper `computeGridCarComparison(state, carIndex)` di `carDevelopment.ts` yang memeringkat seluruh 11–12 tim pada 6 aspek (`lowSpeedCorner`, `highSpeedDownforce`, `straightTopSpeed`, `dirtyAirTolerance`, `coolingEfficiency`, `tyrePreservation`) → menghasilkan rank `#1..#12`, nilai `%`, rata-rata grid, leader `#1`, dan mapping part terkait (`FRONT_WING`, `UNDERFLOOR`, `REAR_WING`, `SIDEPODS`, `SUSPENSION`).
  - Render kartu visual **Car Performance & Grid Ranking** di paling atas `Cars → Development` (minim teks):
    - **Dual/Triple Overlay SVG Radar 6 Sumbu:** Mobil Kita (solid warna tim) vs Rata-rata Grid (putus-putus) vs Pembanding pilihan (dropdown: `#1 Leader` / tim rival mana pun) + toggle `Car #1 / Car #2`.
    - **6 Rank Bar Gauges Warna-Kode:** pill `#Rank / N` (hijau Top 3, kuning Midfield, merah Bottom 3), delta `%` ke `#1`, dan tombol panah 1-klik `↑ UPGRADE` yang langsung memilih `partType` terkait di panel R&D Designer!
- **File Baru:** *(tidak ada)*
- **Read Whitelist:** `src/sim/carDevelopment.ts` (`L500–L615`), `src/ui/gameMenu.ts` (slice `renderCarsDevTab` & `data-rd-field`), `src/style.css` (80 baris terakhir).
- **Edit Whitelist:** `src/sim/carDevelopment.ts`, `src/ui/gameMenu.ts`, `src/style.css`.
- **Upstream Notes:** [V3-00] Contoh SVG radar ringan sudah ada di `renderProfileRadarSvg` (`gameMenu.ts`).
- **Completion Log:** `DONE (2026-12-24)` | `src/sim/carDevelopment.ts`, `src/ui/gameMenu.ts`, `src/style.css`. Radar tiga profil, pilihan mobil dan rival, enam indikator peringkat serta tombol Upgrade ke Designer. tsc, build, check:career dan smoke 11/12 tim, render & klik exit 0.

---

### `V3-05` — Developing Mobil Realistis (Spec Baru Tiap Musim, Peran Engineer & AI Upgrade Per Part)
- **Detail Mekanisme:**
  - **Konversi `nextSeasonResearchPts` per Part & Mobil Baru Musim Berikutnya:** simpan `nextSeasonResearchByPart: Record<PartType, number>` (merge-safe). Saat Season Rollover (`advanceCareerRound`), bentuk blueprint baru `bp_<PART>_<nextSeason>_v1` dengan rating dari baseline musim lalu + konversi riset per part − regulasi baru, lalu pasang ke Car #1/#2 dengan stok spare awal (2 cadangan per part).
  - **Peran Spesifik Car Engineer (`±12–18%`, bukan `2,6%`):** `HEAD_OF_AERO` dominan di `FRONT_WING/REAR_WING/UNDERFLOOR` + tekan risiko Correlation; `CHIEF_DESIGNER` dominan di `CHASSIS/SUSPENSION/SIDEPODS`, efisiensi bobot & diskon/kecepatan manufaktur; `TECHNICAL_DIRECTOR` mempercepat durasi R&D & bonus Research musim depan.
  - **Diminishing Returns per Spec:** `v1→v2` gain penuh (`1.0×`), `v3` (`0.85×`), `v4` (`0.70×`), `v5+` (`0.55×`) agar rating tidak mentok 100 di musim 1.
  - **AI Upgrade Spesifik per Part (`aiTeamPrincipal.ts`):** ubah `applyAiTeamPaceGain(state, short, gainPct, partType?)` agar saat AI menyelesaikan upgrade `partType`, 70% gain masuk ke atribut utama part tersebut (+30% minor ke atribut lain) — karakter unik tiap tim rival (top speed vs downforce) terjaga & langsung terlihat di Visual Car Comparison `V3-04`!
- **File Baru:** *(tidak ada)*
- **Read Whitelist:** `src/sim/carDevelopment.ts` (`L210–L260`, `L595–L730`), `src/sim/aiTeamPrincipal.ts` (`L150–L265`), `src/sim/careerState.ts` (`advanceCareerRound`, `nextSeasonResearchPts`), `src/sim/careerClock.ts` (`completeRdProject`).
- **Edit Whitelist:** `src/sim/carDevelopment.ts`, `src/sim/aiTeamPrincipal.ts`, `src/sim/careerState.ts`, `src/sim/careerClock.ts`.
- **Upstream Notes:** [V3-00] Legacy `progressRivalAiDevelopment` sudah dihapus dari `careerClock.ts`.
- **Upstream Notes:** [V3-04] `src/sim/carDevelopment.ts` — `computeGridCarComparison(state, carIndex)` memakai `computeCarProfile` dan `state.rivalTeamRatings`. Hasil `player, rivals, count, axes` memuat nilai indeks (100% netral), rata-rata, peringkat, leader, deltaPct dan partType.
- **Completion Log:** `DONE (2026-12-24)` | `src/sim/carDevelopment.ts`, `careerState.ts`, `careerClock.ts`, `aiTeamPrincipal.ts`. Riset per part, v1 pascaregulasi untuk dua mobil + 2 spare, peran engineer, gain v2–v5+ dan AI 70/30. tsc, build, check:career dan smoke exit 0.

---

### `V3-06` — Profil Staf Visual, Morale, Counter-Offer Poaching & Koneksi Penuh Race Engineer
- **Detail Mekanisme:**
  - **Clickable Staff Profile Modal (`renderStaffProfileModal`):** klik nama Car Engineer, Race Engineer, atau Head of Powertrain di tab Staff/Market/Training membuka modal visual (OVR ring SVG, bar rating 4–6 atribut, **Morale gauge**, gaji & akhir kontrak, status Gardening Leave, riwayat tim/gelar).
  - **Staff Morale & Counter-Offer Poaching:** simpan `staffMorale: Record<string, number>` (merge-safe) & `pendingPoachOffers` di `CareerStateV2`. Saat AI Team Principal mencoba membajak staf pemain (`maybePoachStaff` di `aiTeamPrincipal.ts`), kirim penawaran resmi ke Inbox & tab Staff dengan tombol **Counter-Offer (naikkan gaji)** atau **Lepaskan (terima buyout)**.
  - **Koneksi Penuh Race Engineer:** `pitSync` mengurangi waktu pit stop mobil masing-masing (`±0.12 dtk`) & risiko slow-gun; `strategyCalls` meningkatkan akurasi saran pitwall/undercut di `teamStrategy.ts`/`main.ts`.
  - **Fix Bug Scouting Staf:** di `recruitment.ts`, ganti hardcode `eng.currentTeamShort === 'APX'` → `eng.currentTeamShort === state.playerTeamId`.
- **File Baru:** *(tidak ada)*
- **Read Whitelist:** `src/sim/staffMarket.ts`, `src/sim/recruitment.ts` (`L130–L165`), `src/sim/aiTeamPrincipal.ts` (`L275–L325`), `src/data/engineersDatabase.ts` (`L1–L70`), `src/ui/gameMenu.ts` (slice `renderStaffTab`), `src/main.ts` (slice `syncSponsorsAndCrewFromCareer`).
- **Edit Whitelist:** `src/sim/staffMarket.ts`, `src/sim/recruitment.ts`, `src/sim/aiTeamPrincipal.ts`, `src/sim/careerState.ts`, `src/ui/gameMenu.ts`, `src/main.ts`, `src/style.css`.
- **Upstream Notes:** [V3-00] Pola modal visual (`hm-dp-*`, `renderOvrRingSvg`) sudah ada di `gameMenu.ts` & `style.css`.
- **Upstream Notes:** [V3-05] `src/sim/careerState.ts` — `CareerStateV2.nextSeasonResearchByPart` dan pemasangan v1 di `advanceCareerRound`. `src/sim/aiTeamPrincipal.ts` — `applyAiTeamPaceGain(state, teamShort, gainPct, partType?)`. `src/sim/carDevelopment.ts` — `previewRdProject` sudah menghitung peran engineer dan faktor spec.
- **Completion Log:** `DONE (2026-12-24)` | `src/sim/staffMarket.ts`, `recruitment.ts`, `aiTeamPrincipal.ts`, `careerState.ts`, `src/ui/gameMenu.ts`, `src/main.ts`, `src/style.css`. Profil 3 jenis staf, morale, tawaran Inbox/Staff, scouting, pitSync dan saran undercut. tsc, build, check:career dan smoke simulasi/render exit 0. Akhir kontrak tanpa data ditandai “Belum tercatat”.

---

### `V3-07` — Optimasi AI Balap (Blue Flag), Strategy (Cover-Undercut/Fuel), AI PU Wear & Fast Sim
- **Detail Mekanisme:**
  - **Blue Flag (`driverAI.ts`):** tambahkan field opsional `lap?: number` di `AICarFrame`; jika mobil di belakang unggul ≥ 1 lap dan jarak < 35 m, mobil lapped otomatis minggir off-line & sedikit angkat gas (tidak bertahan).
  - **Strategy AI (`teamStrategy.ts`):** tambahkan parameter opsional `fuelBurnPerLapRef` (skala per panjang sirkuit, tidak flat `1.78` Bahrain) + logika **Cover-the-Undercut** (jika rival tepat di belakang baru pit 1 lap lalu & jarak < 3.5 s, segera balas pit untuk jaga posisi!).
  - **AI PU Wear & Grid Penalty:** lacak keausan PU sederhana per tim AI di `aiTeamPrincipals` → kirim `puWearPct` aktual ke `f1Physics` & sesekali beri penalti grid `+10/+5` di paruh kedua musim saat AI ganti komponen ekstra!
  - **Upgrade `fastSessionSim.ts`:** gunakan `TEAM_PROFILES` (`teamStrategy.ts`) untuk pit threshold/stint DNA tiap tim, skalakan peluang crash dengan `consistency` pembalap & `waterDepthMm`, dan simulasikan peluang SC/VSC deterministik ringan.
- **File Baru:** *(tidak ada)*
- **Read Whitelist:** `src/sim/driverAI.ts` (`L40–L70`, `L675–L735`, `L925–L975`), `src/sim/teamStrategy.ts` (`L190–L235`, `L360–L435`), `src/sim/fastSessionSim.ts` (`L180–L345`), `src/sim/aiTeamPrincipal.ts`, `src/main.ts` (`L5885–L5925`).
- **Edit Whitelist:** `src/sim/driverAI.ts`, `src/sim/teamStrategy.ts`, `src/sim/fastSessionSim.ts`, `src/sim/aiTeamPrincipal.ts`, `src/main.ts`.
- **Upstream Notes:** [V3-00] `f1Physics.ts` sudah mengisolasi `isPlayer` — aman mengirim `puWearPct` AI tanpa mencampuri modifier pemain. Wajib tetap lulus audit regresi!
- **Upstream Notes:** [V3-03] `src/sim/driverDevelopment.ts` — `developDriver`, `computeWeightedOvr`, `driverAgeFactor`, `awardRaceXp`, `ageDriver`, `normalizeDriverGrowth`. `src/sim/careerState.ts` — `DriverProgressEntry.potential/raceXp/f2BottomStreak`. XP sudah diberikan di `recordCareerGP` dan `simulateFeederRound`.
- **Upstream Notes:** [V3-04] `src/sim/carDevelopment.ts` — `computeGridCarComparison(state, carIndex)` memakai `computeCarProfile` dan `state.rivalTeamRatings`. Hasil `player, rivals, count, axes` memuat nilai indeks (100% netral), rata-rata, peringkat, leader, deltaPct dan partType.
- **Upstream Notes:** [V3-05] `src/sim/careerState.ts` — `CareerStateV2.nextSeasonResearchByPart` dan pemasangan v1 di `advanceCareerRound`. `src/sim/aiTeamPrincipal.ts` — `applyAiTeamPaceGain(state, teamShort, gainPct, partType?)`. `src/sim/carDevelopment.ts` — `previewRdProject` sudah menghitung peran engineer dan faktor spec.
- **Upstream Notes:** [V3-06] `src/sim/staffMarket.ts` — `raceEngineerEffects(state, seat)`, `submitStaffBid`, `resolveStaffBid`. `src/sim/careerState.ts` — `staffMorale`, `pendingPoachOffers`, `staffRecords[id]` (salaryM, contractEndYear opsional, employer, teams, titles). Buyout dicadangkan saat penawaran. Counter membayar selisih gaji. Kursi dilepas memakai ID kosong.
- **Completion Log:** `DONE (2026-12-24)` | `src/sim/driverAI.ts`, `teamStrategy.ts`, `fastSessionSim.ts`, `aiTeamPrincipal.ts`, `src/main.ts`. Blue flag, cover undercut, konsumsi per sirkuit, PU deterministik dan penalti grid, Fast Sim berbasis profil tim, konsistensi, hujan dan SC/VSC. tsc, build, check:career serta smoke batas jarak, strategi, PU dan Fast Sim exit 0.

---

### `V3-08` — Rollover Bersih, Wajib 4× Rookie FP1, Pool Gearbox (RNC), Back-of-Grid & ATR 1 Jan/1 Jul
- **Detail Mekanisme:**
  - **Rollover Hygiene (`advanceCareerRound`):** reset `puPool` kedua mobil ke 0% wear & kuota baru, reset `rookieFp1Counts` ke `[0, 0]`, `fp1RookieProcessedRound = 0`, dan bersihkan `pendingGridPenalty`/`pendingPitLaneStart`.
  - **Wajib 4× Rookie FP1 (2×/mobil):** validasi syarat rookie resmi FIA (pengalaman ≤ 2 GP starts); pengingat Inbox mulai R18; di akhir R24 denda FIA `$350k`/sesi terlewat + penalti Board `-4`/sesi.
  - **Gearbox RNC Pool & Back-of-Grid (≥ 15):** tambah kuota `GBX` (4 gratis/musim, ekstra `$1.2M` Cost Cap + `+5` grid places) di `carDevelopment.ts`/`careerState.ts`; di `weekend.ts` `getStartingGridOrder()`, penalti kumulatif **≥ 15 posisi** otomatis memindahkan mobil ke barisan belakang grid (diurutkan antar mobil Back-of-Grid berdasarkan waktu kualifikasi).
  - **ATR 11–12 Tim & Kunci 1 Jan / 1 Jul:** perluas `atrAllocationPctForRank` sampai rank 12 (`70%` naik `+5%` per posisi hingga `120%`/`125%`); di `careerClock.ts`, persentase alokasi ATR hanya dihitung ulang dari klasemen pada **1 Jan** dan **1 Jul** (6 periode tetap mereset jatah WT/CFD).
- **File Baru:** *(tidak ada)*
- **Read Whitelist:** `src/sim/careerState.ts` (`PU_COMPONENT_TYPES`, `atrAllocationPctForRank`, `advanceCareerRound`), `src/sim/carDevelopment.ts` (`L1485–L1635`), `src/sim/weekend.ts` (`L430–L475`), `src/sim/careerClock.ts` (`L270–L295`), `src/sim/recruitment.ts` (`L620–L671`).
- **Edit Whitelist:** `src/sim/careerState.ts`, `src/sim/carDevelopment.ts`, `src/sim/weekend.ts`, `src/sim/careerClock.ts`, `src/sim/recruitment.ts`, `src/ui/gameMenu.ts` (tampilan GBX di sub-tab PU).
- **Upstream Notes:** [V3-00] `getDriverAllTimeStats(book, id).starts` tersedia untuk mengecek syarat rookie FIA `starts <= 2`.
- **Upstream Notes:** [V3-05] `src/sim/careerState.ts` — `CareerStateV2.nextSeasonResearchByPart` dan pemasangan v1 di `advanceCareerRound`. `src/sim/aiTeamPrincipal.ts` — `applyAiTeamPaceGain(state, teamShort, gainPct, partType?)`. `src/sim/carDevelopment.ts` — `previewRdProject` sudah menghitung peran engineer dan faktor spec.
- **Upstream Notes:** [V3-07] `src/sim/aiTeamPrincipal.ts` — `aiPowerUnit(state, team, round?)` menghitung ulang kondisi PU dari musim, tim dan ronde. `applyAiPuGridDrops(state, order, cars)` dipakai `raceStartingGrid()` di `src/main.ts`. `src/sim/driverAI.ts` — `bindAiRaceLaps`, `AICarFrame.lap?`. `src/sim/teamStrategy.ts` — `StrategyContext.fuelBurnPerLapRef?`, `lastPitLap?`. `src/sim/fastSessionSim.ts` — `FastSimCar.consistency?` (0–1).
- **Completion Log:** `DONE (2026-12-24)` | `src/sim/careerState.ts`, `carDevelopment.ts`, `weekend.ts`, `careerClock.ts`, `recruitment.ts`, `src/ui/gameMenu.ts`. Reset musim, validasi dan denda FP1, GBX merge-safe, back-of-grid ≥15 dan ATR 11–12 tim. tsc, build, check:career dan smoke save lama, grid, FP1, rollover serta 6 periode ATR exit 0.

---

### `V3-09` — Super Licence Penalty Points (12 Poin = 1-Race Ban) & Reserve Substitution
- **Detail Mekanisme:**
  - Tambah `penaltyPoints: Record<string, Array<{ dateIso: string; pts: number; reason: string }>>` & `activeRaceBan: Record<string, number>` + `unavailableDriver: { seat: 0|1; round: number; reason: string } | null` di `CareerStateV2` (merge-safe).
  - Insiden serius di balapan (collision penalty / unsafe release / DSQ) memberi `1–3` Penalty Points (kedaluwarsa otomatis setelah 365 hari di `careerClock.ts`). Tembus **12 poin** → **1-Race Ban** di GP berikutnya (poin reset ke 0 setelah menjalani ban).
  - Tambahkan juga peluang kecil realistis (~1.5%/GP) pembalap utama absen 1 GP karena sakit/cedera ringan.
  - Saat pembalap utama kena Ban/Absen → **Reserve Driver** (atau pembalap darurat ber-SL jika Reserve kosong, biaya `$400k`) otomatis turun di kursi tersebut untuk 1 GP penuh; poin WDC tetap tercatat ke `dbId` Reserve berkat `V3-00`!
  - Tampilkan chip Penalty Points (`X/12`) di Driver Profile Modal & banner visual di Home bila Reserve turun menggantikan.
- **File Baru:** *(tidak ada)*
- **Read Whitelist:** `src/sim/careerState.ts`, `src/sim/careerClock.ts`, `src/sim/recruitment.ts`, `src/main.ts` (slice `syncPlayerRosterFromCareer` & `recordRaceResult`), `src/ui/gameMenu.ts` (`renderDriverProfileModal`).
- **Edit Whitelist:** `src/sim/careerState.ts`, `src/sim/careerClock.ts`, `src/sim/recruitment.ts`, `src/main.ts`, `src/ui/gameMenu.ts`.
- **Upstream Notes:** [V3-00] Poin WDC sudah memakai `driverDbId` di `championshipBook` sehingga Reserve Driver yang tampil 1 GP langsung muncul terpisah di WDC!
- **Upstream Notes:** [V3-03] `src/sim/driverDevelopment.ts` — `developDriver`, `computeWeightedOvr`, `driverAgeFactor`, `awardRaceXp`, `ageDriver`, `normalizeDriverGrowth`. `src/sim/careerState.ts` — `DriverProgressEntry.potential/raceXp/f2BottomStreak`. XP sudah diberikan di `recordCareerGP` dan `simulateFeederRound`.
- **Upstream Notes:** [V3-08] `src/sim/careerState.ts` — `PuComponentType` kini mencakup `GBX`, `advanceCareerRound` mereset pool, tugas FP1 dan penalti. `src/sim/recruitment.ts` — `setFp1RookieDuty` dan `processFp1RookieSession` mensyaratkan ≤2 start GP khusus FP1. `src/sim/weekend.ts` — `getStartingGridOrder` mengelompokkan penalti ≥15 di belakang.
- **Completion Log:** `DONE (2026-12-24)` | `src/sim/careerState.ts`, `careerClock.ts`, `recruitment.ts`, `src/main.ts`, `src/ui/gameMenu.ts`. Poin 365 hari, ban 1 GP, absen medis, reserve/darurat, chip profil dan banner Home. tsc, build, check:career dan smoke simulasi, roster, banner, dua ban serta reload exit 0.

---

### `V3-10` — Ekonomi Realistis (Payroll Bulanan, Freight GP, SVG Cashflow Sparkline & Facility Wear)
- **Detail Mekanisme:**
  - **Hapus Kas Artifisial Per-Race:** hapus `1_250_000 + racePtsThisRound * 85_000` di `recordRaceResult` & `350_000` di `recordSprintResult` (sesuaikan test bila perlu) — pemasukan murni dari Concorde, Sponsor, Merchandise, Personal Backing, Customer PU, & Target Bonus.
  - **Payroll Bulanan & Freight GP:** tiap tanggal 1 di `careerClock.ts`, potong gaji bulanan (`1/12` gaji tahunan driver aktif + reserve + Car/Race Engineers + Head of Powertrain + operasional utilitas fasilitas, pisahkan Cap vs Non-Cap sesuai regulasi FIA); tiap berangkat GP, potong biaya freight/logistik (`$350k` Eropa, `$750k` flyaway).
  - **Facility Wear Nyata:** `facilities[id].cond` berkurang `-2..-5%` saat dipakai R&D/manufaktur/latihan/balapan. Jika `< 70%`, durasi R&D melambat & risiko correlation naik — tombol `MAINTAIN ($0.5M)` kini strategis!
  - **Visual Finances:** simpan `cashflowHistory` (12 bulan terakhir) → render **SVG Cashflow Sparkline** + bar Income vs Expense bulan ini (minim teks) di tab `Finances → Ledger`.
- **File Baru:** *(tidak ada)*
- **Read Whitelist:** `src/sim/careerClock.ts`, `src/sim/careerState.ts`, `src/sim/carDevelopment.ts`, `src/ui/gameMenu.ts` (slice `renderFinancesTab` & `recordRaceResult`), `src/style.css`.
- **Edit Whitelist:** `src/sim/careerClock.ts`, `src/sim/careerState.ts`, `src/sim/carDevelopment.ts`, `src/ui/gameMenu.ts`, `src/style.css`.
- **Upstream Notes:** *(pastikan `npm run check:career` tetap seimbang cashflow-nya 2026–2030 tanpa bangkrut tak wajar).*
- **Upstream Notes:** [V3-06] `src/sim/staffMarket.ts` — `raceEngineerEffects(state, seat)`, `submitStaffBid`, `resolveStaffBid`. `src/sim/careerState.ts` — `staffMorale`, `pendingPoachOffers`, `staffRecords[id]` (salaryM, contractEndYear opsional, employer, teams, titles). Buyout dicadangkan saat penawaran. Counter membayar selisih gaji. Kursi dilepas memakai ID kosong.
- **Upstream Notes:** [V3-08] `src/sim/careerState.ts` — `PuComponentType` kini mencakup `GBX`, `advanceCareerRound` mereset pool, tugas FP1 dan penalti. `src/sim/recruitment.ts` — `setFp1RookieDuty` dan `processFp1RookieSession` mensyaratkan ≤2 start GP khusus FP1. `src/sim/weekend.ts` — `getStartingGridOrder` mengelompokkan penalti ≥15 di belakang.
- **Upstream Notes:** [V3-09] `src/sim/careerState.ts` — `addLicencePenalty`, `penaltyPointTotal`, `raceDriverForSeat(state, seat)`. `penaltyPoints`, `activeRaceBan`, `servingRaceBans`, `unavailableDriver`, `raceReplacements` tersimpan per save. `activeSeats` tetap kontrak utama. Pengganti darurat dibayar sekali $400k di luar Cost Cap saat pergantian ronde.
- **Completion Log:** `DONE (2026-12-24)` | `src/sim/careerClock.ts`, `careerState.ts`, `carDevelopment.ts`, `src/ui/gameMenu.ts`, `src/style.css`. Hapus kas otomatis GP/sprint, payroll tanggal 1, utilitas $10k/level, freight per GP, keausan dan Ledger SVG 12 bulan. tsc, build, check:career 2026–2030 serta smoke ekonomi, save lama dan render exit 0.

---

### `V3-11` — Jatuh Tempo Kontrak Pembalap/Staf (`contractEndYear`) & Durasi/Termination Sponsor
- **Detail Mekanisme:**
  - Simpan `contracts: Record<string, { endYear: number; salaryM: number; role: string }>` di `CareerStateV2` (diisi awal dari DB `contractEndYear` driver + default `2026..2028` untuk staf, merge-safe).
  - Mulai R12 tahun berakhirnya kontrak, tampilkan badge visual `EXPIRING` + notifikasi Inbox + tombol **Renew Contract** (pakai `negotiationEngine.ts`). Jika tidak diperpanjang hingga rollover, pembalap/staf hengkang (diganti Reserve/Free Agent darurat jika seat kosong).
  - **Sponsor Berdurasi (`1–3 musim`) & Termination:** tambah `endSeason` di `ActiveSponsorState`; jika `trustPct <= 15` dua ronde beruntun atau terjadi skandal DSQ Grey Area, sponsor bisa memutus kontrak + penalti reputasi; saat kontrak habis, tawarkan perpanjangan sesuai reputasi & Fame terbaru.
- **File Baru:** *(tidak ada)*
- **Read Whitelist:** `src/sim/careerState.ts`, `src/sim/recruitment.ts`, `src/sim/staffMarket.ts`, `src/sim/sponsorship.ts`, `src/ui/gameMenu.ts` (`renderDriversTab`, `renderStaffTab`, `renderFinancesTab`).
- **Edit Whitelist:** `src/sim/careerState.ts`, `src/sim/recruitment.ts`, `src/sim/staffMarket.ts`, `src/sim/sponsorship.ts`, `src/ui/gameMenu.ts`.
- **Upstream Notes:** *(V3-06 & V3-10 akan menambahkan detail staf & payroll).*
- **Upstream Notes:** [V3-03] `src/sim/driverDevelopment.ts` — `developDriver`, `computeWeightedOvr`, `driverAgeFactor`, `awardRaceXp`, `ageDriver`, `normalizeDriverGrowth`. `src/sim/careerState.ts` — `DriverProgressEntry.potential/raceXp/f2BottomStreak`. XP sudah diberikan di `recordCareerGP` dan `simulateFeederRound`.
- **Upstream Notes:** [V3-06] `src/sim/staffMarket.ts` — `raceEngineerEffects(state, seat)`, `submitStaffBid`, `resolveStaffBid`. `src/sim/careerState.ts` — `staffMorale`, `pendingPoachOffers`, `staffRecords[id]` (salaryM, contractEndYear opsional, employer, teams, titles). Buyout dicadangkan saat penawaran. Counter membayar selisih gaji. Kursi dilepas memakai ID kosong.
- **Upstream Notes:** [V3-09] `src/sim/careerState.ts` — `addLicencePenalty`, `penaltyPointTotal`, `raceDriverForSeat(state, seat)`. `penaltyPoints`, `activeRaceBan`, `servingRaceBans`, `unavailableDriver`, `raceReplacements` tersimpan per save. `activeSeats` tetap kontrak utama. Pengganti darurat dibayar sekali $400k di luar Cost Cap saat pergantian ronde.
- **Upstream Notes:** [V3-10] `src/sim/careerState.ts` — `cashflowHistory`, `CashflowMonth`, `syncCashflow(state)`, `chargeRaceFreight(state)`, `wearFacility(state, id, amount)`. `src/sim/careerClock.ts` — `monthlyPayroll` memakai gaji DB pembalap dan `staffRecords[id].salaryM` atau gaji DB staf. Periksa biaya kontrak di muka saat mengubah negosiasi.
- **Completion Log:** `DONE (2026-12-24)` | `src/sim/careerState.ts`, `src/sim/recruitment.ts`, `src/sim/staffMarket.ts`, `src/sim/sponsorship.ts`, `src/ui/gameMenu.ts`. `contracts` merge-safe, EXPIRING + Renew Contract (R12), expiry rollover dengan promosi Reserve/Free Agent, durasi sponsor 1–3 musim, terminasi trust ≤15% 2 GP/DSQ Grey Area (−3 Reputasi), perpanjangan sponsor sesuai reputasi & Fame. tsc, build, check:career dan smoke kontrak/renewal/rollover/sponsor exit 0. Tanpa file baru & tanpa API selain di bawah.

---

### `V3-12` — True AI-to-AI Silly Season (Transfer Kursi & Staf Nyata)
- **Detail Mekanisme:**
  - Simpan `aiTeamRosters: Record<string, [string, string]>` di `CareerStateV2` (diinisialisasi dari `TEAMS_DATABASE`, merge-safe).
  - Saat Season Rollover di `aiTeamPrincipal.ts`: untuk setiap kursi AI yang pembalapnya pensiun, kontraknya habis, atau performanya jauh di bawah ekspektasi tim, AI Team Principal **benar-benar menandatangani transfer pembalap baru** (bintang pindah ke tim Contender, juara F2 promosi ke kursi AI papan bawah/akademi induknya, pembalap lama ke Free Agent) + kirim 1 ringkasan visual **Silly Season Transfer Ticker** ke Inbox!
  - Di `main.ts`, sinkronkan identitas 20 mobil AI (`code`, `number`, `dbId`, `personality`, `character`, radio engineer) dari `state.aiTeamRosters` sehingga perubahan grid AI langsung tampil nyata di balapan 3D, Fast Sim, Standings, dan Team Radio!
- **File Baru:** *(tidak ada)*
- **Read Whitelist:** `src/sim/aiTeamPrincipal.ts` (`L320–L365`, `L505–L560`), `src/sim/careerState.ts`, `src/sim/regenGenerator.ts`, `src/main.ts` (`syncPlayerTeamGridFromCareer` & `syncPlayerRosterFromCareer`).
- **Edit Whitelist:** `src/sim/aiTeamPrincipal.ts`, `src/sim/careerState.ts`, `src/main.ts`, `src/ui/gameMenu.ts`.
- **Upstream Notes:** [V3-00] `championshipBook.drivers` sudah memakai `driverDbId`, sehingga pembalap AI yang pindah tim antar-musim otomatis mencatat riwayat tim baru di Career Timeline!
- **Upstream Notes:** [V3-03] `src/sim/driverDevelopment.ts` — `developDriver`, `computeWeightedOvr`, `driverAgeFactor`, `awardRaceXp`, `ageDriver`, `normalizeDriverGrowth`. `src/sim/careerState.ts` — `DriverProgressEntry.potential/raceXp/f2BottomStreak`. XP sudah diberikan di `recordCareerGP` dan `simulateFeederRound`.
- **Upstream Notes:** [V3-06] `src/sim/staffMarket.ts` — `raceEngineerEffects(state, seat)`, `submitStaffBid`, `resolveStaffBid`. `src/sim/careerState.ts` — `staffMorale`, `pendingPoachOffers`, `staffRecords[id]` (salaryM, contractEndYear opsional, employer, teams, titles). Buyout dicadangkan saat penawaran. Counter membayar selisih gaji. Kursi dilepas memakai ID kosong.
- **Upstream Notes:** [V3-07] `src/sim/aiTeamPrincipal.ts` — `aiPowerUnit(state, team, round?)` menghitung ulang kondisi PU dari musim, tim dan ronde. `applyAiPuGridDrops(state, order, cars)` dipakai `raceStartingGrid()` di `src/main.ts`. `src/sim/driverAI.ts` — `bindAiRaceLaps`, `AICarFrame.lap?`. `src/sim/teamStrategy.ts` — `StrategyContext.fuelBurnPerLapRef?`, `lastPitLap?`. `src/sim/fastSessionSim.ts` — `FastSimCar.consistency?` (0–1).
- **Upstream Notes:** [V3-09] `src/sim/careerState.ts` — `addLicencePenalty`, `penaltyPointTotal`, `raceDriverForSeat(state, seat)`. `penaltyPoints`, `activeRaceBan`, `servingRaceBans`, `unavailableDriver`, `raceReplacements` tersimpan per save. `activeSeats` tetap kontrak utama. Pengganti darurat dibayar sekali $400k di luar Cost Cap saat pergantian ronde.
- **Upstream Notes:** [V3-10] `src/sim/careerState.ts` — `cashflowHistory`, `CashflowMonth`, `syncCashflow(state)`, `chargeRaceFreight(state)`, `wearFacility(state, id, amount)`. `src/sim/careerClock.ts` — `monthlyPayroll` memakai gaji DB pembalap dan `staffRecords[id].salaryM` atau gaji DB staf. Periksa biaya kontrak di muka saat mengubah negosiasi.
- **Upstream Notes:** [V3-11] `src/sim/careerState.ts` — `CareerStateV2.contracts` (`endYear/salaryM/role`), `sponsorRenewals`, `syncRosterContracts`, `advanceCareerRound` (notifikasi EXPIRING R12, `expireRosterContracts` promosi Reserve/Free Agent saat rollover, `expireSponsorDeals`). `src/sim/recruitment.ts` — `renewalTerms(state, id)`, `renewContract(state, id)`. `src/sim/sponsorship.ts` — `ActiveSponsorState.endSeason/lowTrustRound`, `sponsorDuration(tier)` (1–3 musim), terminasi trust ≤15% 2 GP atau DSQ Grey Area di `evaluateWeekendSponsors`. `gameMenu.ts` — badge `EXPIRING`, `data-renew-contract`, label `RENEW`.
- **Completion Log:** `DONE (2026-12-24)` | Files: `src/sim/careerState.ts`, `src/sim/aiTeamPrincipal.ts`, `src/main.ts`, `src/ui/gameMenu.ts` (+ penyesuaian asersi test V3-01 di `scratch/check-all-features-sim.ts`: promosi F2 kini `F1`/`F1_RESERVE`). `CareerStateV2.aiTeamRosters` + `defaultAiTeamRosters`/`normalizeAiTeamRosters` merge-safe (save lama tanpa field & data korup pulih, 22 id unik, tim pemain ikut `activeSeats`). `runAiSillySeason` di `rolloverAiTeamPrincipals`: RETIRE/CONTRACT/FORM/SOLD, STAR/PROMO/ACADEMY/FREE_AGENT, fallback ≥1 kursi tiap rollover, update kontrak DB + mirror `regen.drivers`, Inbox `Silly Season Transfer Ticker` (body `team|in|origin|out|exit|kind`). `main.ts` `syncPlayerRosterFromCareer` sinkron `code/number/dbId/personality/character/emotion` 20 mobil AI (22 Mode B) dari roster; engineer lookup pakai `d.dbId`. `gameMenu.ts` `renderSillySeasonTicker` visual chip/badge. Verifikasi: tsc, build, check:career, smoke 4 musim (migrasi save lama, transfer+ticker, mapping grid) exit 0.

---

### `V3-13` — Paddock Dilemmas Visual, FIA Prize Giving Gala & Next-Year Car Launch Concept
- **Detail Mekanisme:**
  - Buat `src/sim/paddockEvents.ts`: 1–2 dilema kontekstual per 3 GP (dipicu event nyata: tabrakan rekan setim, rumor transfer, lonjakan rival, dokumenter paddock, krisis kas) dengan 2–3 tombol pilihan cepat yang menampilkan **chip dampak visual** (`+3 Rep`, `-4 Morale`, `+$500k`) — minim teks!
  - **FIA Prize Giving Gala Modal** (tampil sekali saat rollover pasca R24): kartu trofi visual WDC, WCC, DHL Fastest Lap, DHL Pit Stop, Pirelli Pole, Rookie of the Year, serta ringkasan finansial musim.
  - **Next-Year Car Launch Concept** (pra-musim sebelum Pre-Season Testing): pilih 1 dari 4 arah konsep (`Balanced`, `High Downforce`, `Low Drag Speed`, `Tyre & Cooling`) yang membagi bonus `nextSeasonResearchPts` secara visual sebelum tes 3 hari Bahrain.
- **File Baru:** `src/sim/paddockEvents.ts`
- **Read Whitelist:** `src/sim/careerClock.ts`, `src/sim/careerState.ts`, `src/sim/driverHistory.ts`, `src/ui/gameMenu.ts` (modal render & Home), `src/style.css`.
- **Edit Whitelist:** `src/sim/paddockEvents.ts`, `src/sim/careerClock.ts`, `src/sim/careerState.ts`, `src/ui/gameMenu.ts`, `src/style.css`.
- **Upstream Notes:** *(V3-05 sudah menyediakan `nextSeasonResearchByPart` & pembentukan Spec mobil musim baru).*
- **Upstream Notes:** [V3-05] `src/sim/careerState.ts` — `CareerStateV2.nextSeasonResearchByPart` dan pemasangan v1 di `advanceCareerRound`. `src/sim/aiTeamPrincipal.ts` — `applyAiTeamPaceGain(state, teamShort, gainPct, partType?)`. `src/sim/carDevelopment.ts` — `previewRdProject` sudah menghitung peran engineer dan faktor spec.
- **Upstream Notes:** [V3-10] `src/sim/careerState.ts` — `cashflowHistory`, `CashflowMonth`, `syncCashflow(state)`, `chargeRaceFreight(state)`, `wearFacility(state, id, amount)`. `src/sim/careerClock.ts` — `monthlyPayroll` memakai gaji DB pembalap dan `staffRecords[id].salaryM` atau gaji DB staf. Periksa biaya kontrak di muka saat mengubah negosiasi.
- **Upstream Notes:** [V3-12] `src/sim/careerState.ts` — `CareerStateV2.aiTeamRosters` (short → `[driverId, driverId]`), `defaultAiTeamRosters()`, `normalizeAiTeamRosters(raw, playerTeamShort?, playerDriverIds?)` (merge-safe; 22 id unik). `src/sim/aiTeamPrincipal.ts` — `rolloverAiTeamPrincipals` memanggil `runAiSillySeason` (vacancy RETIRE/CONTRACT/FORM/SOLD → STAR/PROMO/ACADEMY/FREE_AGENT, fallback ≥1 kursi, update `DRIVERS_DATABASE.contractEndYear/salaryM/currentTeamShort` + mirror `state.regen.drivers`), Inbox `role: 'Silly Season Transfer Ticker'` tag `CONTRACT` body baris `teamShort|inCode|origin|outCode|exit|kind`; `aiDriverCode(id)` fallback slug pensiunan. `src/main.ts` — `syncPlayerRosterFromCareer` memetakan slot AI (seat ≥2) dari `st.aiTeamRosters[teamShort][slotIndex]` (plus `raceReplacements`), update `code/number/dbId/personality/character/emotion`; `syncSponsorsAndCrewFromCareer` pakai `d.dbId` untuk radio engineer AI. `src/ui/gameMenu.ts` — `renderSillySeasonTicker(mail)` merender baris ticker jadi chip; tim V3-13/V3-14 bisa memakai roster AI ini untuk logika paddock/gala/fuzz multi-musim.
- **Completion Log:** `DONE (2026-12-24)` | Files: `src/sim/paddockEvents.ts` (baru), `src/sim/careerState.ts`, `src/sim/careerClock.ts`, `src/ui/gameMenu.ts`, `src/style.css`.
  - **State & merge-safe:** `CareerStateV2.paddockEvents` (`PaddockEventsState`: `version/seasonYear/nextDueRound/active/resolved/gala/launch`) dinormalisasi `normalizePaddockEventsState` di `loadCareerState` (save lama/corrupt → default aman; musim beda → `active`/`launch` lama dibuang, `resolved` disimpan ≤40; gala pending & award invalid tersaring).
  - **Paddock Dilemmas:** `ensurePaddockEvents` idempoten — 1–2 dilema tiap ~3 GP (`nextDueRound = min(25, round+3)`, cooldown 6 ronde per jenis, rotasi deterministik `(seasonYear+round) % kandidat`), detektor event nyata `TEAMMATE_CLASH` (kedua pembalap DNF/DSQ di ronde terakhir), `TRANSFER_RUMOR` (kontrak berakhir ≤ tahun+1 / email ticker), `RIVAL_SURGE` (rival > poin pemain), `DOCUMENTARY` (marketability ≥85), `CASH_CRISIS` (kas < $6M / bulan negatif), fallback `PADDOCK_MEDIA`. 2–3 pilihan dengan chip dampak (`chipsForImpact` → `+3 Rep`, `-4 Morale`, `+2 Board`, `+$500k`, `+6 Res`): `resolvePaddockDilemma` menerapkan ke `teamReputation`/`reputationHistory`, `boardConfidence`, `balanceUsd`, `driverProgression[id].seasonMorale` (2 pembalap aktif, clamp 0–100), `nextSeasonResearchPts` + split merata `nextSeasonResearchByPart`; pilihan invalid/duplikat ditolak.
  - **FIA Prize Giving Gala:** `capturePaddockGala(state, season)` dipanggil di `advanceCareerRound` sebelum `seasonYear += 1` & `archiveSeasonInChampionshipBook`; 6 award (`WDC`, `WCC`, `FASTEST_LAP`, `PIT_STOP`, `POLE`, `ROOKIE`) dihitung dari `championshipBook` (Countback FIA, `fastestLaps`, `fastestPitStops/pitStopPoints`, `poles`, rookie via `getDriverAllTimeStats` prior F1) dengan fallback `seasonHistory`/argumen `champions`; `finance` dari `cashflowHistory` bulan musim tutup, `balanceUsd`, `concorde.prizeUsd`, `costCapSpentM/nonCapSpentM`. `pending: true` sampai `dismissPaddockGala` (sekali); snapshot & status dismiss bertahan di save/reload.
  - **Next-Year Car Launch Concept:** `beginPaddockSeason(state, state.seasonYear)` setelah `launchNextSeasonCar` membuat `launch` pending musim baru (`baseCarryPts = nextSeasonResearchPts`, `grantPts = 12`, `poolPts = carry + 12`); save lama pasca-2026 tanpa `launch` dibuatkan `ensurePaddockEvents` (pending bila sebelum deadline, auto `BALANCED` bila `currentRound > 1`, `raceCompletedThisRound`, atau tanggal ≥ start R1). `previewLaunchConcept`/`allocateLaunchPoints` membagi pool ke 6 part sesuai bobot 4 konsep (`BALANCED` 1/6; `HIGH_DOWNFORCE` UF .30/FW .27/RW .23; `LOW_DRAG_SPEED` RW .30/CH .22/SP .18; `TYRE_COOLING` SU .32/SP .28/CH .18), sisa pembulatan ke part terberat (atau FW untuk Balanced); `applyLaunchConcept` sekali saja men-set `nextSeasonResearchPts = pool` + `nextSeasonResearchByPart = allocated`; pilihan invalid/`apply` kedua ditolak.
  - **Clock & UI:** `advanceOneDay` memanggil `ensurePaddockEvents` tiap tick; stop reason `carLaunchConcept` muncul di H-3..H-1 GP pembuka sebelum `preSeasonTesting` selama launch pending, dan auto-apply `BALANCED` (event `CAR LAUNCH CONCEPT · Balanced (auto)`) saat `raceWeekend` tiba. `gameMenu.ts`: kartu Home `PADDOCK DILEMMAS` (tombol pilihan + chip) & `NEXT-YEAR CAR LAUNCH CONCEPT` (CTA pool/bonus atau bar alokasi terpilih), modal Gala (6 kartu trofi + bar IN/OUT + KPI Net/Prize/Cap) dan modal Launch (4 opsi + preview bar alokasi), auto-open modal launch sekali per musim, `RUN TEST DAY` terkunci saat launch pending, `handleContinue` membuka modal launch saat berhenti `carLaunchConcept`. CSS V3-13 ditambahkan di akhir `src/style.css` (termasuk responsive ≤760px/≤460px).
  - **Verifikasi:** `npx tsc --noEmit`, `npm run build`, `npm run check:career` (check-all-features-sim 5 musim + check-task22) semua exit `0`; smoke temp V3-13 (970 asersi: defaults/normalisasi, dilema + efek + kadensi + detektor, rollover gala 6 trofi + finansial + dismiss + save/reload, 4 konsep + jumlah alokasi + double-apply ditolak, legacy + auto-apply tanggal/ronde/raceCompleted, gate H-3/H-2/H-1 + auto H-0 + `continueDays`, fuzz 3 musim 2026–2029) exit `0`; file temp dihapus.

---

### `V3-14` — Verifikasi Menyeluruh V3, Multi-Season Fuzzing (2026–2030) & Audit Regresi Final
- **Detail Mekanisme:**
  - Buat/perluas `scratch/check-v3-all.ts` dan daftarkan di script `npm run check:career` (`package.json`) untuk menguji lintas 5 musim (2026–2030): poin FIA 2026, Feeder F2/F3/F4 + Appendix L rolling SL, OVR berbobot & aging, Car Comparison, Spec mobil baru, Staf Counter-Offer, Blue Flag/AI PU wear, Gearbox/Back-of-Grid/ATR 1 Jan & 1 Jul, Penalty Points 12-ban + Reserve Sub, Payroll/Facility Wear, Kontrak jatuh tempo, AI-to-AI Silly Season, dan Paddock/Gala.
  - Perbaiki setiap edge-case / NaN / save-migration error hingga `tsc --noEmit`, `npm run build`, dan seluruh suite lulus `0 failures`.
- **File Baru:** `scratch/check-v3-all.ts`
- **Read Whitelist:** `package.json`, `scratch/check-all-features-sim.ts`, `scratch/check-v3-fase1.ts` (dan file `src/` yang bermasalah bila ditemukan bug).
- **Edit Whitelist:** `scratch/check-v3-all.ts`, `package.json`, plus perbaikan bug di `src/` bila ada.
- **Upstream Notes:** *(diisi oleh V3-01..V3-13).*
- **Upstream Notes:** [V3-03] `src/sim/driverDevelopment.ts` — `developDriver`, `computeWeightedOvr`, `driverAgeFactor`, `awardRaceXp`, `ageDriver`, `normalizeDriverGrowth`. `src/sim/careerState.ts` — `DriverProgressEntry.potential/raceXp/f2BottomStreak`. XP sudah diberikan di `recordCareerGP` dan `simulateFeederRound`.
- **Upstream Notes:** [V3-04] `src/sim/carDevelopment.ts` — `computeGridCarComparison(state, carIndex)` memakai `computeCarProfile` dan `state.rivalTeamRatings`. Hasil `player, rivals, count, axes` memuat nilai indeks (100% netral), rata-rata, peringkat, leader, deltaPct dan partType.
- **Upstream Notes:** [V3-05] `src/sim/careerState.ts` — `CareerStateV2.nextSeasonResearchByPart` dan pemasangan v1 di `advanceCareerRound`. `src/sim/aiTeamPrincipal.ts` — `applyAiTeamPaceGain(state, teamShort, gainPct, partType?)`. `src/sim/carDevelopment.ts` — `previewRdProject` sudah menghitung peran engineer dan faktor spec.
- **Upstream Notes:** [V3-06] `src/sim/staffMarket.ts` — `raceEngineerEffects(state, seat)`, `submitStaffBid`, `resolveStaffBid`. `src/sim/careerState.ts` — `staffMorale`, `pendingPoachOffers`, `staffRecords[id]` (salaryM, contractEndYear opsional, employer, teams, titles). Buyout dicadangkan saat penawaran. Counter membayar selisih gaji. Kursi dilepas memakai ID kosong.
- **Upstream Notes:** [V3-07] `src/sim/aiTeamPrincipal.ts` — `aiPowerUnit(state, team, round?)` menghitung ulang kondisi PU dari musim, tim dan ronde. `applyAiPuGridDrops(state, order, cars)` dipakai `raceStartingGrid()` di `src/main.ts`. `src/sim/driverAI.ts` — `bindAiRaceLaps`, `AICarFrame.lap?`. `src/sim/teamStrategy.ts` — `StrategyContext.fuelBurnPerLapRef?`, `lastPitLap?`. `src/sim/fastSessionSim.ts` — `FastSimCar.consistency?` (0–1).
- **Upstream Notes:** [V3-08] `src/sim/careerState.ts` — `PuComponentType` kini mencakup `GBX`, `advanceCareerRound` mereset pool, tugas FP1 dan penalti. `src/sim/recruitment.ts` — `setFp1RookieDuty` dan `processFp1RookieSession` mensyaratkan ≤2 start GP khusus FP1. `src/sim/weekend.ts` — `getStartingGridOrder` mengelompokkan penalti ≥15 di belakang.
- **Upstream Notes:** [V3-09] `src/sim/careerState.ts` — `addLicencePenalty`, `penaltyPointTotal`, `raceDriverForSeat(state, seat)`. `penaltyPoints`, `activeRaceBan`, `servingRaceBans`, `unavailableDriver`, `raceReplacements` tersimpan per save. `activeSeats` tetap kontrak utama. Pengganti darurat dibayar sekali $400k di luar Cost Cap saat pergantian ronde.
- **Upstream Notes:** [V3-10] `src/sim/careerState.ts` — `cashflowHistory`, `CashflowMonth`, `syncCashflow(state)`, `chargeRaceFreight(state)`, `wearFacility(state, id, amount)`. `src/sim/careerClock.ts` — `monthlyPayroll` memakai gaji DB pembalap dan `staffRecords[id].salaryM` atau gaji DB staf. Periksa biaya kontrak di muka saat mengubah negosiasi.
- **Upstream Notes:** [V3-11] `src/sim/careerState.ts` — `contracts`, `sponsorRenewals`, `syncRosterContracts`, `expireRosterContracts` (rollover), `expireSponsorDeals`. `src/sim/recruitment.ts` — `renewalTerms`, `renewContract`. `src/sim/sponsorship.ts` — `ActiveSponsorState.endSeason/lowTrustRound`, `sponsorDuration`, terminasi trust ≤15% 2 GP / DSQ Grey Area. Uji: save lama tanpa `contracts`/`endSeason`, renewal R12, rollover promosi Reserve, durasi & terminasi sponsor.
- **Upstream Notes:** [V3-12] `src/sim/careerState.ts` — `CareerStateV2.aiTeamRosters`, `defaultAiTeamRosters()`, `normalizeAiTeamRosters()`. `src/sim/aiTeamPrincipal.ts` — `rolloverAiTeamPrincipals`/`runAiSillySeason` (transfer AI nyata tiap rollover: STAR/PROMO/ACADEMY/FREE_AGENT + exit RETIRE/CONTRACT/FORM/SOLD, fallback ≥1 kursi) dan email `role: 'Silly Season Transfer Ticker'` (body `teamShort|inCode|origin|outCode|exit|kind`). `src/main.ts` — `syncPlayerRosterFromCareer` sinkron 20 mobil AI (22 Mode B) dari roster ke `code/number/dbId/personality/character/emotion`, `syncSponsorsAndCrewFromCareer` pakai `d.dbId`. `src/ui/gameMenu.ts` — `renderSillySeasonTicker`. Fuzz 2026–2030: cek `aiTeamRosters` 22 id unik tanpa duplikat/tim pemain bocor, kontrak AI valid, dan Inbox ticker 6 kolom valid.
- **Upstream Notes:** [V3-13] `src/sim/paddockEvents.ts` — `PaddockEventsState`, `PADDOCK_DILEMMA_KINDS` (`TEAMMATE_CLASH`/`TRANSFER_RUMOR`/`RIVAL_SURGE`/`DOCUMENTARY`/`CASH_CRISIS`/`PADDOCK_MEDIA`), `PADDOCK_KIND_ICON`, `chipsForImpact`, `formatPaddockCash`, `createDefaultPaddockEventsState`, `normalizePaddockEventsState`, `ensurePaddockEvents`, `resolvePaddockDilemma` (efek ke `teamReputation`, `boardConfidence`, `balanceUsd`, `driverProgression[id].seasonMorale`, `nextSeasonResearchPts/ByPart`), `capturePaddockGala`, `dismissPaddockGala`, `beginPaddockSeason`, `LAUNCH_CONCEPTS`/`LAUNCH_CONCEPT_ORDER`/`LAUNCH_CONCEPT_GRANT_PTS` (12), `allocateLaunchPoints`, `previewLaunchConcept`, `applyLaunchConcept`, `getPendingLaunch`, `isLaunchConceptPending`. `src/sim/careerState.ts` — `CareerStateV2.paddockEvents` (merge-safe di `loadCareerState`), `advanceCareerRound` memanggil `capturePaddockGala` (sebelum `seasonYear += 1`/arsip) + `beginPaddockSeason` (setelah `launchNextSeasonCar`) + `ensurePaddockEvents` di akhir. `src/sim/careerClock.ts` — `advanceOneDay` memanggil `ensurePaddockEvents` tiap tick; stop reason `carLaunchConcept` di H-3..H-1 GP pembuka (sebelum `preSeasonTesting`), auto-apply `BALANCED` saat `raceWeekend` tiba; `dayInfo`/`preSeasonTestDay` tetap sama sehingga V3-14 bisa menguji `carLaunchConcept` lalu `preSeasonTesting`. `src/ui/gameMenu.ts` — kartu `renderPaddockDilemmasCard`/`renderLaunchConceptCard` di Home, modal `renderPaddockGalaModal`/`renderLaunchConceptModal`, `RUN TEST DAY` terkunci saat launch pending, `handleContinue` mengenali stop `carLaunchConcept`.
- **Completion Log:** `DONE (2026-12-24)` | Files: `scratch/check-v3-all.ts` (baru), `package.json`, `src/sim/careerState.ts`, `src/sim/aiTeamPrincipal.ts`, `src/sim/feederSeries.ts`, `src/data/driversDatabase.ts` (+ hardening `src/sim/driverHistory.ts`, `src/sim/driverDevelopment.ts`, `src/sim/paddockEvents.ts`).
  - **Suite V3-14:** 9 group berurutan — database/defaults/seed career, FIA book/poin/sprint/countback/archive, driver growth/aging/feeder standings/lisensi, car comparison/PU wear-dyno/AI principal/silly season, finance/kontrak/sponsor/penalti/reserve sub, paddock dilemmas/gala/launch concepts, weekend grid/strategi/blue flag AI/pre-season testing, corrupt save & migrasi legacy merge-safe, dan fuzz multi-musim 2026–2030 (loop hari, race weekend 117 GP, 1710 hari, 5 rollover, 5 gala, 4 launch, 5 ticker, 59 reload, regen 10 rookie/musim).
  - **Bug nyata diperbaiki:** `careerState.ts` `import { getSponsorById }` + normalisasi `activeSponsors` merge-safe (`tier/signedIso/endSeason/trustPct/weekendsEvaluated/streakPoints`; `fameBonusPct` hanya bila angka finite, `lowTrustRound` hanya integer) → roundtrip save/load & save korup aman; `aiTeamPrincipal.ts` `runAiSillySeason` saat tanpa pengganti memulihkan pembalap ke kursi asal + DB/kontrak via `aiSetDriverSeat` (tidak lagi menyisakan `currentTeamShort=null`), tanpa duplikasi bila sudah duduk/protected; `feederSeries.ts` normalisasi `championshipBook` in-place di `finishFeederSeason` agar referensi `book` di `advanceCareerRound` tidak basi saat arsip/reset musim; `driversDatabase.ts` `syncDriverDatabase()` tanpa pool meng-clone driver dasar murni sehingga mutasi AI karier sebelumnya tidak bocor ke karier baru/reset.
  - **Registrasi & verifikasi akhir:** `package.json` `check:career` menjalankan `check-all-features-sim.ts`, `check-task22.ts`, lalu `check-v3-all.ts` (propagate exit code). `npx tsc --noEmit` exit 0; `npm run build` exit 0; `npm run check:career` exit 0 — kedua suite lama lulus + `ALL V3-14 CHECKS PASSED` (`V3 FUZZ OK`: races 117, days 1710, galaSeen 5, dilemmas 64, preSeasonDays 15, launches 4, tickers 5, rollovers 5, reloads 59).
