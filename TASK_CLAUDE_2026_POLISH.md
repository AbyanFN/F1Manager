# TASK_CLAUDE_2026_POLISH — 2026 Wizard Redesign, Power Unit Logic, Mode B Scenarios, Driver/Staff Picker & Final QA

Dokumen spesifikasi lengkap untuk dikerjakan oleh Claude di workspace `d:\GameAI\F1Manager` (Windows, PowerShell 5.1, Node v22).

## Konteks Terkini & Aturan Ketat
- Patch musim **F1 2026 asli** sudah diterapkan di workspace:
  - 11 tim asli (`MER, FER, RBR, MCL, RBS, ALP, HAA, AUD, WIL, AST, CAD`; `APX` sudah diganti `RBS` dengan migrasi save legacy `APX → MER`).
  - Default tim: `MER` (`DEFAULT_PLAYER_TEAM_SHORT`), mulai di **Round 1 Melbourne**.
  - Works PU relative delta fix sudah diterapkan di `src/sim/powertrainProgram.ts` (`getBaselinePowertrainPowerPct`) sehingga tim Works pemain tidak lagi terkena penalti `-3.5%` maupun double-count terhadap AI.
  - Uji browser E2E Start Gate, Mode A, Mode B, Team Principal, dan Save Slots sudah lulus (`0` console/page error).
  - Uji regresi terakhir: `build`, `check:career`, `check-2026-season.ts`, `check-v4-all.ts`, `v4-14`, `v4-15`, `check-monaco-scene` (`113 ms`), `check-garage-order`, `check-pit-timing`, `check-pit-stop-all-tracks` (`16/16`), `full-race-audit`, `train:ai`, `train:strategy` **PASS**. Satu gate tersisa di `train:principals` (`17/18 PASS`).
- **Aturan Wajib**:
  - **JANGAN** jalankan `git reset`, `git checkout`, `git commit`, atau `git push` tanpa persetujuan eksplisit user setelah semua laporan verifikasi selesai.
  - Zero new npm packages & zero external 3D/audio assets.
  - Zero alokasi GC baru di hot-loop `simulate()` / `animate()`, dan tanpa `backdrop-filter: blur` baru di HUD mobile.
  - Jangan menurunkan ambang batas test mana pun (termasuk `<120 ms` Monaco dan gate `train:principals`).
  - Save lama `v1`/`v2` (termasuk `APX`) harus tetap kompatibel (merge-safe).
  - Gunakan sintaks PowerShell 5.1 (`;` dan cek `$LASTEXITCODE`, jangan `&&`/`||`).

---

## Task 1 — Luluskan `train:principals --eval-only` 18/18 PASS
- Kondisi saat ini: `npm.cmd run train:principals -- --eval-only` menghasilkan **17/18 PASS**. Satu gate meleset tipis `0.002`:
  - `Competitive Spread (min/max season): 0.048 / 0.173` (target `>= 0.050 / <= 0.260`).
- **Yang harus dikerjakan**:
  1. Investigasi penyebab `min season spread` turun ke `0.048` di `src/sim/aiTeamPrincipal.ts`, `src/sim/aiPrincipalPolicy.ts`, dan `scripts/train-ai-principals.ts` pada grid F1 2026 baru (`MER 94 .. CAD 73`).
  2. Lakukan kalibrasi/retrain policy (`npm.cmd run train:principals`) atau tuning minimal yang sah sampai **18/18 ALL GATES PASSED**.
  3. Pastikan tuning **tidak** merusak realisme klasemen 1 musim di `scratch/check-2026-season.ts` (`MER, FER, RBR, MCL` tetap bersaing di Top 4, `CAD` tetap di papan bawah).

---

## Task 2 — Logika Paket Teknis (TRC) & Power Unit (Works vs Customer) di New Career Wizard
Saat ini tim pabrikan asli seperti **Ferrari (`FER`)** atau **Red Bull (`RBR`)** tetap ditampilkan pilihan `PAKET TEKNIS · CUSTOMER TRC vs FULL WORKS` di wizard — ini membingungkan karena secara default mereka sudah **Full Works & mesin sendiri**.

- **Mode A — Tim Works (`MER`, `FER`, `RBR`, `AUD`, `AST`)**:
  - **Sembunyikan** picker `Customer TRC vs Full Works` dan pemilihan pemasok PU di wizard.
  - Ganti dengan **1 badge/pill ringkas read-only** (mis. `⚙ Full Works · Ferrari 067/26`) + catatan 1 baris: *"Tim pabrikan default Full Works & mesin sendiri — perubahan paket musim depan bisa diatur in-game di tab Cars."*
- **Mode A — Tim Customer (`MCL`, `RBS`, `ALP`, `HAA`, `WIL`, `CAD`)**:
  - Tampilkan pilihan **Program Mesin (PU)**:
    1. **Sewa Mesin Pabrikan (`CUSTOMER_PU`)**: pilih 1 dari 5 pabrikan 2026 (`MERCEDES`, `FERRARI`, `RBPT_FORD`, `HONDA`, `AUDI`; default = pemasok asli 2026 timnya) dengan info ringkas biaya sewa/musim & karakter delta PU.
    2. **Bangun Mesin Sendiri (`IN_HOUSE`)**: hanya tersedia/selectable jika kas awal cukup untuk investasi pembukaan `Powertrain & Dyno Centre` (tampilkan estimasi biaya luar-cap secara jelas, atau disabled dengan tooltip singkat jika dana kurang).
  - Tampilkan **1 toggle ringkas** `Customer TRC` (`Hemat $16M Cost Cap · +1 Slot R&D · suspensi terkunci ke pemasok`).
- **Mode B — Buat Tim Sendiri (Tim ke-12)**:
  - Bisa memilih **Sewa Mesin Pabrikan (1 dari 5 pabrikan)** + toggle **Customer TRC**, **atau** **Buat Mesin Sendiri (`IN_HOUSE`)** jika skenario/modal mencukupi (otomatis aktif pada skenario `FACTORY_WORKS`).
- **Kontrak Backend (`src/sim/careerState.ts` & `src/sim/powertrainProgram.ts`)**:
  - Tambahkan parameter opsional backward-compatible `puChoice?: PowertrainChoice | null` pada `createCareerStateForTeam(...)` dan `createCareerStateForCustomTeam(...)` (default `null` = perilaku bawaan tim saat ini sehingga test lama tetap kompatibel 100%).
  - Pastikan tim Works di awal tetap menolak override `CUSTOMER_TRC` di wizard, sementara in-game transisi musim depan di `Cars → Powertrain / Development` tetap berjalan seperti biasa.

---

## Task 3 — Redesign Visual Pilihan Tim (Mode A) — Kurangi Teks, Lebih Scannable
Perbaiki UI wizard Mode A di `src/ui/gameMenu.ts` dan `src/style.css` agar jauh lebih visual, modern, dan tidak penuh teks di **Desktop (`1280×720`)** maupun **Mobile Landscape (`844×390`)**:
1. **Strip 11 Tim**: Tetap 1 baris chip livery di atas, tambahkan cue kecil rating mobil / tier (mis. dot warna + angka `94`, `90`, dst.).
2. **Visual Hero Card Tim**:
   - **Kolom kiri**: SVG mobil lebih besar + badge singkat (`WORKS` / `CUSTOMER`, `TIER`, `CAR 90`).
   - **Kolom kanan**:
     - **4 Stat Bar visual compact**: `Mobil` (rating/100), `Fasilitas` (avg Lv/5), `Reputasi` (/100), `Kas` ($M).
     - **2 Mini Driver Card** berdampingan: nomor balap (`#16`), nama, badge `OVR`, dan nama **Race Engineer** tepat di bawahnya.
     - **1 baris** target Board (mis. `Target: P1 Konstruktor`).
   - Hapus paragraf berulang (`draftNote` panjang, deskripsi dobel).
3. **Toggle Pre-Season Testing Compact**:
   - Ganti kartu paragraf 3 baris `PRE-SEASON TESTING 3 HARI BAHRAIN` dengan **1 baris toggle switch ringkas**: `Pre-Season Testing (3 Hari)` + tombol `[ON] / [OFF]`.

---

## Task 4 — 3 Skenario Baru Mode B (Total 6 Skenario) & Transparansi Anggaran
File utama: `src/sim/careerState.ts` (`CUSTOM_TEAM_PRESETS`, `buildCustomTeamEntry`, `createCareerStateForCustomTeam`), `src/ui/gameMenu.ts`, `src/style.css`.

### 4A. Perbaiki 3 Skenario Lama (tetap fasilitas klasik Level 1)
1. **`UNDERDOG` — Underdog Privateer**:
   - **Perbaikan bug kas minus hari ke-1**: naikkan `startingBalanceUsd` dari `$18_000_000` menjadi **`$22_000_000`** (agar setelah sewa PU `$17.5M` + FIA Entry `$0.68M`, sisa bersih ~$3.82M sebelum belanja roster — tetap sangat ketat tapi tidak langsung defisit `-$0.18M`). Perbarui `blurb`.
2. **`MIDFIELD` — Midfield Challenger**: `$35M`, Rep `48`, Rating `78`, Target P8+, Fasilitas klasik Lv.1.
3. **`BILLIONAIRE` — Billionaire Takeover**: `$75M`, Rep `62`, Rating `83`, Target P6+, Fasilitas klasik Lv.1.

*(Catatan: tetap jaga `UNDERDOG`, `MIDFIELD`, `BILLIONAIRE` pada fasilitas klasik Level 1 agar invariant test `check-all-features-sim.ts` yang sudah ada tidak rusak.)*

### 4B. Tambahkan 3 Skenario Baru Unik
4. **`FACTORY_WORKS` — Factory Works Entry (Pabrikan Baru)**:
   - Modal: `$65_000_000` · Rep: `58` · Rating: `77` · Board Confidence: `60` · Target: `Posisi 7 atau lebih tinggi`.
   - Keunikan: Langsung berstatus **`WORKS` / `IN_HOUSE`**, `powertrainDyno` mulai **Lvl 2** (tanpa biaya sewa PU tahunan), otomatis mendapat `Head of Powertrain` free-agent bawaan (atau bisa pilih di tab Staf). Fasilitas klasik lainnya Lv.1.
5. **`YOUTH_ACADEMY` — Youth Academy Project (Skuad Talenta Muda)**:
   - Modal: `$28_000_000` · Rep: `42` · Rating: `75` · Board Confidence: `58` · Target: `Posisi 9 atau lebih tinggi`.
   - Keunikan: Fasilitas `scouting` & `raceSimulator` mulai **Lvl 2** (lainnya Lv.1). Auto-pick pembalap memprioritaskan talenta muda usia `<= 23` dengan potensi tinggi.
6. **`FALLEN_GIANT` — Fallen Giant Revival (Bangkitkan Legenda)**:
   - Modal: `$26_000_000` · **Reputasi tinggi `72`** · Rating: `75` · Board Confidence: `52` · Target: `Posisi 6 atau lebih tinggi`.
   - Keunikan: `designCentre` & `windTunnel` mulai **Lvl 2**, **tetapi kondisi tua `55%`** (butuh biaya maintenance/perbaikan di musim berjalan). Fasilitas lain Lv.1 kondisi normal.

### 4C. Live Budget Bar Transparan di Wizard Mode B
Tampilkan bar anggaran ringkas yang selalu terlihat di atas tab Mode B:
`Modal Awal → PU & Entry → Pembalap → Staf → Sisa Kas`
- Jika pengguna mengganti skenario, pemasok PU, mode `IN_HOUSE`, pembalap, atau staf, **semua angka langsung update live**.
- Jika sisa kas `< 0`, tampilkan peringatan merah yang jelas dan cegah lanjut sebelum user menyesuaikan pilihan.

---

## Task 5 — Mode B: Pilih Pembalap & Staf Awal (Manual + Otomatis Sesuai Kriteria + Bajak Tim F1 dengan Buyout)
Tambahkan 2 tab/sub-langkah baru di Mode B (`ct-studio`):
Alur tab: **`Identitas` → `Skenario` → `Mesin` → `Pembalap` → `Staf` → `Profil TP` → `Mulai`**.

### 5A. Tab Pembalap (Car #1, Car #2, opsional Reserve)
- **Pool Kandidat**:
  - **Free Agent & F1 Reserve** (`currentTeamShort === null`, termasuk reserve 2026) + **F2 eligible Super Licence** (`superLicencePts >= 40 && age >= 18`).
  - **Pembalap aktif dari 11 tim F1 2026** (bertanda badge tim asalnya + **biaya buyout/signing** — boleh dibajak selama sisa kas mencukupi!).
- Filter ringkas: `Semua` · `Free Agent` · `Bajak Tim F1` · `Talenta Muda (≤23)`.
- Kartu/baris kandidat menampilkan: Nama, Usia, Badge Tim/Free Agent, `OVR`, `POT`, `Biaya Awal (Signing/Buyout)`, Gaji/musim.
- Tombol cepat **`Isi Otomatis`**: memilih 2 pembalap utama (+ opsional reserve) terbaik sesuai sisa kas & karakter skenario (mis. `YOUTH_ACADEMY` memprioritaskan `age <= 23` + potensi).

### 5B. Tab Staf (3 Kepala Teknis + 2 Race Engineer)
Jabatan:
- Kepala Teknis: `TECHNICAL_DIRECTOR`, `HEAD_OF_AERO`, `CHIEF_DESIGNER`.
- Trackside: `Race Engineer Car #1`, `Race Engineer Car #2`.
- **Pool Kandidat**: Free Agent **dan** staf aktif 11 tim F1 2026 (bertanda badge tim + biaya buyout, boleh dibajak selama kas cukup).
- **2 Mode Pemilihan**:
  1. **Manual**: pilih satu per satu tiap jabatan dengan filter (`Semua` · `Free Agent` · `Bajak Tim F1`). Tampilkan `OVR`, spesialisasi utama, biaya buyout/signing, dan dampak ke sisa kas.
  2. **Otomatis (Sesuai Kriteria User)**:
     - **Fokus Tim**: `Hemat Budget` · `Seimbang` · `Fokus Aero/Kecepatan` · `Fokus R&D & Riset` · `Strategi & Pit`.
     - **Pool**: `Free Agent Saja` vs `Izinkan Bajak Tim F1`.
     - **Batas Alokasi Budget Staf**: `Hemat (≤20% sisa kas)` · `Standar (≤35%)` · `All-In (≤55%)`.
     - Klik **`Cari Otomatis`** → sistem mengisi 5 slot staf terbaik sesuai bobot rating & batas budget, menampilkan ringkasan total biaya. User tetap bisa **ganti manual** 1–2 slot setelahnya.

### 5C. Invariant Kritis Saat Bajak Pembalap/Staf dari 11 Tim Asli (AI Backfill)
Di `createCareerStateForCustomTeam(..., initialRoster?)` (`src/sim/careerState.ts`):
- Tambahkan parameter opsional backward-compatible `initialRoster?: CustomTeamRosterOverride | null` (jika `null`/`undefined`, tetap memakai `getCustomTeamRoster()` default agar seluruh test lama tetap 100% lulus).
- **WAJIB — Zero Duplicate Drivers (24 pembalap unik di 12 tim)**:
  - Jika pemain membajak pembalap aktif dari tim AI (mis. membajak `SAI` dari `WIL` atau `VER` dari `RBR`), `state.aiTeamRosters[teamShort]` untuk tim yang dibajak **otomatis diisi ulang** dari reserve tim tersebut atau pool F1-ready/F2-eligible yang belum terpakai.
  - Verifikasi juga di `src/main.ts` (`syncPlayerTeamGridFromCareer` / boot 24 mobil) agar grid 3D membaca `state.aiTeamRosters` sehingga **tidak pernah ada 2 mobil dengan pembalap yang sama**.
- **Staf yang dibajak**:
  - Catat biaya buyout/signing secara transparan (luar Cost Cap atau sesuai aturan `staffMarket.ts` yang sudah ada) pada `balanceUsd`, dan isi `state.carEngineers` / `state.raceEngineers` + `state.driverEngineerAffinity` (bila race engineer memiliki afinitas bawaan dengan driver terkait).

---

## Task 6 — 3 Perbaikan Minor UX Start Gate & Save Slots
1. **Sinkronisasi Nama Profil di Greeting Wizard (`src/ui/gameMenu.ts`, `src/ui/startGate.ts`)**:
   - Bungkus nama profil pada subtitle wizard `"Selamat datang, ..."` (sekitar `gameMenu.ts:1744`) dengan `<span data-sg-profile>${esc(profileName)}</span>` agar `syncProfileLabels()` langsung memperbaruinya saat user selesai Sign-In lokal.
   - Pastikan saat `openNewCareerWizard()` atau masuk ke step `PROFILE` (Mode A/B), `principalName` selalu membaca `getLocalProfileName()` terbaru bila belum diubah manual oleh user.
2. **Hapus Slot Terakhir di Start Gate = `0/5 TERISI` (`src/sim/saveSlots.ts`, `src/main.ts`, `src/ui/startGate.ts`)**:
   - Saat user menghapus slot terakhir yang terisi di Start Gate sehingga semua 5 slot kosong, `reloadCareerStateFromActiveSlot` **jangan** diam-diam menuliskan save default `MER` kembali ke Slot 1 di `localStorage`.
   - Biarkan tampil **`0/5 TERISI`** sampai user menekan `BARU`, `Masuk ke paddock`, atau menyelesaikan New Career Wizard.
   - Pastikan kompatibilitas legacy migration (`v1`/`v2`/`APX` → `slot-1`) tetap berjalan normal pada boot pertama.
3. **Judul Kartu Save Slots di Hub `Beranda → Karier` (`src/style.css`)**:
   - Pada grid 3 kolom `1280×720`, nama tim panjang seperti `Nusantara Racing` terpotong `Nusantara Rac...` karena 2 badge (`AKTIF`, `24M`). Perbaiki `.hm-saveslots-card .save-slot-grid` / `.save-slot-title strong` (mis. naikkan `minmax` atau izinkan wrap rapi hingga 2 baris) tanpa merusak layout 5 tombol aksi.

---

## Task 7 — Penyempurnaan `scratch/check-2026-season.ts` & Suite Verifikasi Penuh
1. Di `scratch/check-2026-season.ts`:
   - Periksa kenapa `Player R&D Started` sebelumnya bernilai `0` (cek syarat `getLeadEngineerRecommendation` / `startRdProject` / `atrState`). Perbaiki pemanggilan audit sehingga pemain benar-benar memulai, memproduksi, dan memasang upgrade R&D sepanjang 24 ronde musim 2026 (Mode A & Mode B).
   - Simpan snapshot nama pembalap Mode B (`DOO & DRU`) **sebelum** rollover 2027 agar log akhir menampilkan roster musim 2026 secara akurat (tampilkan roster pasca-rollover 2027 di baris terpisah).
2. Tambahkan test assertion baru (di `scratch/check-2026-polish.ts` atau di dalam `check-v4-all.ts` / `check-2026-season.ts`):
   - Works vs Customer PU rules (`FER`/`RBR` default Works; `MCL`/`RBS` bisa pilih pemasok PU atau `IN_HOUSE` jika dana cukup).
   - 6 skenario Mode B (`UNDERDOG` kas awal positif ~$3.82M; `FACTORY_WORKS` Lvl 2 In-House; `YOUTH_ACADEMY` Scouting/Sim Lvl 2; `FALLEN_GIANT` Rep 72 & Design/WT Lvl 2 kondisi 55%).
   - Mode B pilih pembalap & staf manual + auto-pick berbasis kriteria + **bajak pembalap dari 11 tim F1 asli → AI backfill → tetap 24 pembalap unik di 12 tim**.
   - Hapus semua Save Slots → tetap `0/5 TERISI` tanpa auto-reseed ke `localStorage`.
3. **Jalankan seluruh verifikasi (PowerShell 5.1, pisah dengan `;` bukan `&&`)**:
   - `npm.cmd run build` (`tsc && vite build` — 0 error)
   - `npm.cmd run check:career` (`check-all-features-sim`, `check-task22`, `check-v3-all`)
   - `npx esbuild scratch/check-2026-season.ts --bundle --platform=node --format=esm --outfile=node_modules/.cache/check-2026-season.mjs; if ($LASTEXITCODE -eq 0) { node node_modules/.cache/check-2026-season.mjs }`
   - `node node_modules/.cache/run-v4-all.mjs` (`TOTAL FAILED: 0 []`, termasuk `legacy APX save migration`)
   - `scratch/check-v4-14.ts`, `scratch/check-v4-15.ts`, `scratch/check-monaco-scene.ts` (wajib `<120 ms` cold build, `0 OBSTRUCTIONS`), `scratch/check-garage-order.ts`, `scratch/check-pit-timing.ts`, `scratch/check-pit-stop-all-tracks.ts` (`16/16`)
   - `npm.cmd run train:ai -- --eval-only`
   - `npm.cmd run train:strategy -- --eval-only`
   - `npm.cmd run train:principals -- --eval-only` (**wajib 18/18 ALL GATES PASSED**)
4. **Uji E2E Browser (`1280×720` & `844×390`)**:
   - Hapus semua slot → pastikan `0/5 TERISI`.
   - Sign-In profil lokal → pastikan greeting Wizard langsung pakai nama profil baru.
   - Cek **Mode A**: pilih `FER`/`RBR` (badge `Full Works` tanpa picker TRC/PU), pilih `MCL`/`RBS` (picker PU + toggle TRC), cek Hero Card visual (4 stat bar, 2 kartu mini pembalap + race engineer, toggle Pre-Season 1 baris).
   - Cek **Mode B**: pastikan **6 skenario** tampil + Live Budget Bar + pilih `FACTORY_WORKS` / `YOUTH_ACADEMY` / `FALLEN_GIANT` + pilih Pembalap (manual & auto-pick, uji bajak 1 pembalap tim F1) + pilih Staf (**Cari Otomatis sesuai kriteria** & ubah 1 manual) → mulai karier → pastikan Hub & Klasemen **12 tim / 24 pembalap unik** tanpa duplikat, judul kartu Save Slots di `Beranda → Karier` rapi, `0` console/page error.
   - Ambil screenshot desktop & mobile landscape untuk memastikan tidak ada overlap/clipping.
5. Perbarui `CHANGELOG.md` dan `DEV_LOG.md` secara ringkas setelah semua lulus.
6. **Laporkan semua hasil & metrik lengkap ke user, lalu tunggu persetujuan eksplisit sebelum `git commit` & `git push`.**
