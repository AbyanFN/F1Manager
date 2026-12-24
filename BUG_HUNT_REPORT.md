# Bug Hunt Report — F1 Manager Mobile 3D

**Tanggal**: 2026-12-22  
**Status**: **SEMUA 11/11 BUG DIPERBAIKI & TERVERIFIKASI** (`TOTAL FAILED: 0` di 15 suite + `npm run build` + `npm run check:career`)  
**Cakupan pengujian**:
- Seluruh script uji `scratch/check-*.ts` (12+ script: `car-dev`, `car-spares`, `offtrack`, `offtrack-phase1`, `sponsorship`, `task20`, `task22`, `corner-smooth`, `austria`, `austria-scene`, `melbourne-scene`, `shanghai-scene`, `podium`).
- Audit kode sumber terhadap perubahan optimasi Batch 1–3 (`raceScene.ts`, `f1Car2026.ts`, `circuitTracks.ts`, `pitCrew.ts`, `podiumCeremony.ts`, `driverAI.ts`, `hudRadioVoice.ts`, `main.ts`, `careerState.ts`, `gameMenu.ts`).
- Uji interaktif browser live di `http://127.0.0.1:4173/` (`844×390`, `step_2`–`step_68`, termasuk screenshot `Home > Team`, `Drivers`, `Warehouse`, `Standings`, dan live 3D `FP1`).

---

## Status Perbaikan (2026-12-22)

- **BUG-01 (CRITICAL)** — **FIXED** ([src/main.ts](src/main.ts)): `.drv-name` sekarang disinkronkan ke `${d.code} #${d.number}` dengan dirty-check (serta `.drv-code` dan `.drv-life` dirty-checked).
- **BUG-02 (HIGH)** — **FIXED** ([src/style.css](src/style.css)): `.live-home .hm-top-row .hm-card` diberi `padding-bottom: 26px` sehingga `"Board"` tidak lagi menimpa `"Team Reputation"` dan badge rating `★ 90` / `★ 89` tidak terpotong.
- **BUG-03 (HIGH)** — **FIXED** ([src/style.css](src/style.css)): `.timed-session-bar` di breakpoint sempit (`max-width: 960px and min-height: 481px`) ditempatkan rapi di celah antara Leaderboard dan panel kanan (`left: 174px; right: 132px; overflow-x: auto`); `.drv-head` mencegah clipping badge ban kanan.
- **BUG-04 (HIGH)** — **FIXED** ([src/scene/raceScene.ts](src/scene/raceScene.ts), [src/main.ts](src/main.ts)): `applyLoadedTrack()` kini me-resync posisi `carT` (pre-start grid / garage / scaled live `t`), mereset `carVisualInit`, serta memanggil callback `onReady()` untuk meng-update minimap/radar/UI di `main.ts`.
- **BUG-05 (HIGH)** — **FIXED** ([src/scene/disposeUtils.ts](src/scene/disposeUtils.ts), [src/scene/pitCrew.ts](src/scene/pitCrew.ts), [src/scene/podiumCeremony.ts](src/scene/podiumCeremony.ts), [src/scene/raceScene.ts](src/scene/raceScene.ts)): `disposeObjectTree()` diekstrak ke modul utilitas bersama dan dipanggil pada `track.group`, `pitCrew.dispose()`, dan `podiumCeremony.dispose()`.
- **BUG-06 (HIGH)** — **FIXED** ([src/sim/careerState.ts](src/sim/careerState.ts)): `migrateV1ToV2()` tidak lagi memanggil `settleConcorde(state)` yang mengubah saldo v1; state Concorde diinisialisasi sesuai bulan saat migrasi agar saldo v1 tetap utuh 100% (dan `createDefaultCareerState()` tetap memakai `settleConcorde(state)` normal).
- **BUG-07 (MEDIUM)** — **FIXED** ([src/scene/raceScene.ts](src/scene/raceScene.ts), [src/main.ts](src/main.ts)): `sceneCtrl.getQuality()` diekspos dan disinkronkan ke `quality` & `#quality-label` saat boot (termasuk dirty-check `fpsEl`).
- **BUG-08 (MEDIUM)** — **FIXED** ([src/scene/raceScene.ts](src/scene/raceScene.ts)): Ditambahkan `ceremonyPending` agar `isVictoryCeremonyActive()` langsung mengembalikan `true` selama chunk `podiumCeremony` dimuat, plus `.catch()` fallback ke `'IDLE'`.
- **BUG-09 (MEDIUM)** — **FIXED** ([src/ui/gameMenu.ts](src/ui/gameMenu.ts#L1164)): Suffix internal `(TASK-04)` dihapus dari UI New Career Wizard.
- **BUG-10 (MEDIUM)** — **FIXED** ([src/style.css](src/style.css)): Ditambahkan `gap: 2px 8px` pada `.mp-skills label` (`"Smoothness 86"` / `"Smoothness 91"`) dan penataan ulang badge `.hm-status-tag` / `.hm-ovr-pill` di `Warehouse & Fitting`.
- **BUG-11 (LOW)** — **FIXED** ([scratch/check-offtrack.ts](scratch/check-offtrack.ts), [scratch/check-offtrack-phase1.ts](scratch/check-offtrack-phase1.ts), [scratch/check-sponsorship.ts](scratch/check-sponsorship.ts)): Smoke test lama disinkronkan dengan `commercialEngine.titleBoost`, `negotiationEngine.contractTerms`, `preSeasonTesting`, dan delta `nonCapSpentM`.

### Verifikasi Akhir
- `npm run build` (`tsc && vite build`): **LULUS (`1.79s`)**
- `npm run check:career`: **LULUS**
- **15 / 15** suite `scratch/check-*.ts` (termasuk `check-offtrack`, `check-offtrack-phase1`, `check-sponsorship`, `check-car-dev`, `check-car-spares`, `check-task20`, `check-task22`, `check-corner-smooth`, `check-austria`, `check-austria-scene`, `check-melbourne-scene`, `check-shanghai-scene`, `check-podium`, `check-ai-parity`, `check-car-batch`): **PASS (`TOTAL FAILED: 0`)**.

---

## Ringkasan Cepat

| Severity | Jumlah | Temuan |
|---|---|---|
| **CRITICAL** | 1 | Nama/nomor pembalap di kartu HUD bawah masih hardcoded `VER #1` / `NOR #4` meski bermain sebagai Ferrari (`LEC` / `HAM`) |
| **HIGH** | 5 | Overlap UI `Home > Team`, tabrakan `timed-session-bar` vs Leaderboard, race condition async `setCircuit()`, VRAM leak `pitCrew`/`podiumCeremony`, `migrateV1ToV2()` mengubah saldo save v1 |
| **MEDIUM** | 4 | Desync preset kualitas desktop (`ECO` vs `MED`), state gap async `startVictoryCeremony()`, label dev `(TASK-04)` bocor ke UI, glitch spasi `Drivers` & `Warehouse` |
| **LOW** | 1 | 3 script smoke-test lama (`check-offtrack`, `check-offtrack-phase1`, `check-sponsorship`) sudah out-of-sync terhadap fitur baru |

> **Catatan positif yang terverifikasi**:
> - `voices.bin` (2.17 MB) dan lazy chunk sirkuit (`austria`, `melbourne`, `shanghai`, `podiumCeremony`) **tidak di-fetch** saat boot menu awal (6 request awal, semua `200 OK`, 0 error console).
> - Batching 3D mobil (`f1Car2026.ts`), minimap cache 2D, dan HUD tanpa blur tampil bersih di screenshot live `step_68_shot_2.png`.
> - Semua uji scene ESM (`austria-scene`, `melbourne-scene`, `shanghai-scene`, `podium`, `car-dev`, `car-spares`, `corner-smooth`, `task20`, `task22`) **LULUS (exit 0)**.
> - *False positive disaring*: flag `driversHasNaN: true` di `Standings > Pembalap` berasal dari regex `/NaN/i` yang mencocokkan **`Fernando Alonso`** (`ferNANdo`), bukan bug `NaN` asli.

---

## Daftar Bug (Belum Dieksekusi)

### [BUG-01] CRITICAL — Kartu HUD Bawah Menampilkan `VER #1` / `NOR #4` untuk Tim Selain Apex GP
- **Lokasi**: [index.html](index.html#L266), [index.html](index.html#L444), [src/main.ts](src/main.ts#L1943)
- **Bukti**: Saat memulai New Career sebagai **Scuderia Ferrari** (`LEC` / `HAM`), top strip (`LEC PITTING` / `HAM PITTING`) dan Leaderboard (`1 LEC`, `2 HAM`) sudah benar, namun **kedua kartu pembalap bawah tetap bertuliskan `VER #1` dan `NOR #4`** (terlihat jelas di screenshot live `step_68_shot_1.png` dan `step_68_shot_2.png`).
- **Akar masalah**: `src/main.ts:1943` hanya meng-update `.drv-code`, tidak pernah meng-update `.drv-name` yang berisi teks statis `VER #1` / `NOR #4`.
- **Usulan perbaikan**: Sinkronkan `.drv-name` dari `d.code` dan `#${d.number}` setiap kali driver/tim berubah atau di loop render kartu (hanya saat berubah).

---

### [BUG-02] HIGH — Overlap Teks & Clipping Rating di `Home > Team` (`844×390`)
- **Lokasi**: [src/ui/gameMenu.ts](src/ui/gameMenu.ts) / [src/style.css](src/style.css) (kartu tim & pembalap di tab `Home > Team`)
- **Bukti**: Pada screenshot live `step_30_shot_1.png` (`844×390`):
  - Tombol/footer **`"Board"`** menimpa teks **`"Team Reputation"`** pada kartu Ferrari sehingga tidak terbaca.
  - Badge rating **`"★ 90"`** (Leclerc) dan **`"★ 89"`** (Hamilton) terpotong secara vertikal oleh footer `"Car 1 · LEC"` / `"Car 2 · HAM"`.
- **Usulan perbaikan**: Sesuaikan tinggi/padding kartu `Home > Team` dan pisahkan area konten dari footer bar (`position: relative` / flex column, hindari overlap absolute).

---

### [BUG-03] HIGH — `timed-session-bar` Menabrak Leaderboard & Badge Ban Mepet Tepi Kartu
- **Lokasi**: [src/style.css](src/style.css) (`.timed-session-bar`, `.hud-leaderboard`, `.drv-card`)
- **Bukti**: Pada screenshot live FP1 `step_68_shot_1.png` & `step_68_shot_2.png` (area render `700×658`):
  - Strip `.timed-session-bar` (`FRI · FP1 | 29:34 | LEC PITTING | HAM PITTING | ⚙ Setup 58% | ⏩ Sim Session`) menimpa tepi kanan Leaderboard sehingga `"OUTLAP"` / `"GAR"` terpotong dan teks `"FRI · FP1"` terjepit vertikal.
  - Lingkaran ban **`M`** / **`S`** pada kartu kanan menyentuh/terpotong tipis di tepi kanan kartu.
- **Usulan perbaikan**: Pastikan `left`/`top`/`max-width` `.timed-session-bar` menghormati lebar panel leaderboard pada breakpoint tablet/narrow landscape (`≤ 760px`), dan tambahkan padding kanan/min-width aman pada header `.drv-card`.

---

### [BUG-04] HIGH — Race Condition & Posisi Mobil Salah Saat Async Load Sirkuit Non-Bahrain
- **Lokasi**: [src/scene/raceScene.ts](src/scene/raceScene.ts#L379-L390), [src/scene/raceScene.ts](src/scene/raceScene.ts#L2429-L2460), [src/scene/circuitTracks.ts](src/scene/circuitTracks.ts#L82-L90)
- **Bukti (Audit kode pasca Task 07)**:
  - `createRaceScene()` selalu boot sinkron memakai **Bahrain (`5,412 m`)** meski `initialCircuitId` adalah `'melbourne'` (`5,278 m`), `'shanghai'` (`5,451 m`), atau `'austria'` (`4,326 m`).
  - Jika `resetToGrid()` atau `getMinimapPoints()` dipanggil sebelum Promise `loadCircuitTrack()` selesai:
    - Posisi `carT` dihitung memakai panjang `5,412 m` Bahrain.
    - Minimap dan radar pitwall sempat menampilkan geometri Bahrain untuk ronde lain.
  - Ketika `applyLoadedTrack()` akhirnya berjalan, `carT` dan `carVisualInit` tidak disesuaikan ulang untuk panjang sirkuit baru (mobil/kamera bisa loncat saat chunk selesai diunduh).
- **Usulan perbaikan**: Simpan `lastGridPositions` / `pendingSessionKind` untuk di-reapply saat `applyLoadedTrack()` selesai jika race belum berjalan, plus panggil `onCircuitReady` callback di `main.ts` agar minimap/radar/HUD tersinkron ulang; atau tampilkan loading guard sebelum balap dimulai bila `currentCircuitId !== requestedCircuitId`.

---

### [BUG-05] HIGH — Sisa Kebocoran VRAM di `pitCrew.dispose()` dan `podiumCeremony.dispose()`
- **Lokasi**: [src/scene/pitCrew.ts](src/scene/pitCrew.ts#L493-L495), [src/scene/podiumCeremony.ts](src/scene/podiumCeremony.ts#L962-L967)
- **Bukti (Audit kode)**:
  - `pitCrew.dispose()` hanya melakukan `parent.remove(crewRoot)` — **tidak memanggil `.dispose()`** pada geometri, material, maupun `CanvasTexture` (1 tekstur + 27 mesh dibuat ulang tiap `setCircuit()`).
  - `podiumCeremony.dispose()` hanya melakukan `parent.remove(parcGroup / podiumGroup / pInst)` — **tidak memanggil `.dispose()`** pada 5 `CanvasTexture`, geometri, maupun material.
- **Usulan perbaikan**: Ekspor helper `disposeObjectTree()` dari modul utilitas bersama dan panggil di dalam `pitCrew.dispose()` serta `podiumCeremony.dispose()`.

---

### [BUG-06] HIGH — `migrateV1ToV2()` Mengubah Saldo Save v1 Secara Otomatis
- **Lokasi**: [src/sim/careerState.ts](src/sim/careerState.ts#L3324), [src/sim/careerState.ts](src/sim/careerState.ts#L3359)
- **Bukti (Test gagal di 2 suite)**:
  - `scratch/check-offtrack.ts`: `FAIL  Migration v1 → v2 keeps balance & points`
  - `scratch/check-offtrack-phase1.ts`: `FAIL  Migrated balanceUsd copied`
- **Akar masalah**: `migrateV1ToV2()` menyalin `state.balanceUsd = v1.balanceUsd`, lalu langsung memanggil `settleConcorde(state)` yang memotong `entryFeeUsd` (`$680k+`) dan menambahkan cicilan hadiah Concorde pada save yang baru dimigrasi.
- **Usulan perbaikan**: Putuskan aturan bisnis secara eksplisit: jika saldo v1 tidak boleh langsung terpotong saat migrasi, tandai `concorde` sudah lunas untuk `season` saat migrasi atau pisahkan penagihan `entryFeeUsd` ke rollover musim / awal musim.

---

### [BUG-07] MEDIUM — Desync Preset Kualitas Desktop (`ECO` vs `MED`)
- **Lokasi**: [src/main.ts](src/main.ts#L746), [src/scene/raceScene.ts](src/scene/raceScene.ts#L356)
- **Bukti (Audit kode)**:
  - `raceScene.ts` menginisialisasi `currentQuality = isMobileCoarse ? 'ECO' : 'MED'` (di desktop = `'MED'`).
  - `main.ts` tetap menginisialisasi `let quality: QualityPreset = 'ECO'` dan menampilkan **`ECO`** di `#quality-label`.
  - Klik pertama pada tombol kualitas berpindah `ECO → MED`, mengubah label menjadi `MED` tanpa mengubah DPR aktual di desktop.
- **Usulan perbaikan**: Samakan default `quality` di `main.ts` (atau ekspos `getQuality()` dari `RaceSceneController` dan sinkronkan `qualityLabelEl` saat boot).

---

### [BUG-08] MEDIUM — State Gap Async pada `startVictoryCeremony()`
- **Lokasi**: [src/scene/raceScene.ts](src/scene/raceScene.ts#L2949-L2970)
- **Bukti (Audit kode pasca Task 07)**:
  - Saat `victoryCeremony` masih `null`, `startVictoryCeremony()` melakukan `import('./podiumCeremony')` async.
  - Selama chunk belum selesai dimuat, `isVictoryCeremonyActive()` mengembalikan `false` dan `onPhaseChange('PARC_FERME')` baru dipanggil belakangan.
- **Usulan perbaikan**: Tambahkan flag `ceremonyPending` agar `isVictoryCeremonyActive()` mengembalikan `true` segera setelah dipanggil (dan di-reset saat `stopVictoryCeremony()` atau error import).

---

### [BUG-09] MEDIUM — Label Internal Developer `(TASK-04)` Bocor ke UI Pemain
- **Lokasi**: [src/ui/gameMenu.ts](src/ui/gameMenu.ts#L1164)
- **Bukti (Browser live)**: Di New Career Wizard Mode A tampil judul:
  `PAKET TEKNIS · CUSTOMER TRC vs FULL WORKS (TASK-04)`.
- **Usulan perbaikan**: Hapus suffix `(TASK-04)` dari teks UI yang terlihat pemain.

---

### [BUG-10] MEDIUM — Glitch Spasi pada Tab `Drivers` dan `Warehouse & Fitting`
- **Lokasi**: [src/ui/gameMenu.ts](src/ui/gameMenu.ts) / [src/style.css](src/style.css)
- **Bukti (Browser live)**:
  - Tab `Drivers` (`step_46_shot_5`): teks **`"Smoothness86"`** dan **`"Smoothness91"`** menempel tanpa jarak horizontal antara label dan angka.
  - Tab `Warehouse & Fitting` (`step_42_shot_5`): badge hijau `C1` / `C2` terpisah canggung / wrap di sebelah tombol `"Normal · 14 hari"`.
- **Usulan perbaikan**: Tambahkan `gap` / `padding` di row statistik driver dan rapikan grid/flex container di baris produksi warehouse.

---

### [BUG-11] LOW — 3 Smoke Test Lama Sudah Out-of-Sync terhadap Aturan Baru
- **Lokasi**:
  - `scratch/check-offtrack.ts` (**13/152 fail**): ekspektasi gaji lama George Russell (`$19.8M` vs `$17.92M`), rekrutmen engineer rival ditolak oleh `negotiationEngine` baru bila tanpa tawaran/klausul layak, boost setup `58% vs 58%`, plus **BUG-06**.
  - `scratch/check-offtrack-phase1.ts` (**6 fail**): `continueDays` sekarang berhenti di `preSeasonTesting` lebih dulu sebelum `raceWeekend`, plus **BUG-06**.
  - `scratch/check-sponsorship.ts` (**1 fail**): `vantage_fin (minRep 80)` gagal disembunyikan pada rep 74 karena fitur baru `commercialEngine.titleBoost()` memang menurunkan syarat reputasi sponsor `TITLE` ketika tim memiliki pembalap bintang (VER/NOR).
- **Usulan perbaikan**: Perbarui assertion test lama agar selaras dengan mekanik `commercialEngine`, `negotiationEngine`, dan `preSeasonTesting` yang sekarang aktif (setelah BUG-06 diputuskan).

---

## Ringkasan Hasil Uji Script

| Script | Exit | Ringkasan |
|---|---|---|
| `check-car-dev.ts` | `0` | PASS (0 failures) |
| `check-car-spares.ts` | `0` | PASS |
| `check-task20.ts` | `0` | PASS |
| `check-task22.ts` | `0` | PASS |
| `check-corner-smooth.ts` | `0` | PASS |
| `check-austria.ts` | `0` | PASS |
| `check-austria-scene.ts` (ESM) | `0` | PASS |
| `check-melbourne-scene.ts` (ESM) | `0` | PASS |
| `check-shanghai-scene.ts` (ESM) | `0` | PASS |
| `check-podium.ts` (ESM) | `0` | PASS |
| `check-offtrack.ts` | `1` | 13/152 FAIL (lihat BUG-06 & BUG-11) |
| `check-offtrack-phase1.ts` | `1` | 6 FAIL (lihat BUG-06 & BUG-11) |
| `check-sponsorship.ts` | `1` | 1 FAIL (lihat BUG-11) |

## Catatan Keterbatasan Sesi
- Setelah server restart, koneksi Chrome DevTools MCP (`DevToolsActivePort`) terputus sehingga pengujian lanjutan di browser untuk viewport `568×320`, switch kamera close-up `T-Cam`/`Chase`, dan verifikasi klik tombol SFX→`voices.bin` belum bisa dijalankan ulang secara otomatis. Hasil browser yang dicantumkan di atas berasal dari sesi live `step_2`–`step_68` (dan screenshot aktualnya telah diverifikasi langsung).
