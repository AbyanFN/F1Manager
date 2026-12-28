# Track Pit Scene, Safety Car & Garage 3D Standards (24 Sirkuit F1 2026)

> **Status:** Hasil audit teknis 2026-12-25 atas 16 sirkuit 3D aktif (`src/scene/*Track.ts`) + spesifikasi target untuk 8 sirkuit R17–R24 (`src/config/calendar2026.ts`).  
> **Wajib dibaca** oleh AI agent mana pun sebelum mengubah kode pit lane, animasi pit stop, Safety Car, garage bay 3D, atau membangun sirkuit baru R17–R24.  
> **Task implementasi perbaikan:** `V4-03b`, `V4-03c`, `V4-03d` di [AGENT_TASK_V4_POLISH_AND_IMMERSION.md](AGENT_TASK_V4_POLISH_AND_IMMERSION.md).

---

## 1. Audit Durasi Pit Stop 24 Sirkuit (Real F1 vs Game Saat Ini vs Target)

Sumber angka game: simulasi headless siklus `ENTRY → BOX (2.4 s) → EXIT` pada 16 sirkuit 3D (`raceScene.ts` + `pitTiming.ts` + `trackShared.ts`), dibandingkan terhadap waktu tempuh balap pada busur yang sama (`raceArc`) untuk mendapatkan **Net Pit Loss**.  
Di simulasi cepat & HUD saat ini, angka masih di-hardcode:
- `src/sim/fastSessionSim.ts`: `PIT_LOSS_SEC = 21.5` (semua sirkuit sama).
- `src/main.ts:2345`: `const loss = 23` (estimasi rejoin HUD semua sirkuit sama).
- `src/scene/bahrainTrack.ts`: `speedLimitKmh` opsional — hanya `monacoTrack.ts` (`60`) dan `madridTrack.ts` (`60`, **salah!**) yang meng-override default `80 km/h`.

| R | Circuit | 3D | Real Limit | Real Speed Zone | Real Net Loss | Game Limit | Game `laneM` / `ent→wE` / `wallM` | Game Total Pit | Game Box Crawl (`24b`) | Game Net Loss | Delta vs Real | Status / Akar Masalah |
|---:|---|:---:|---:|---:|---:|---:|---|---:|---:|---:|---:|---|
| 1 | Melbourne (Albert Park) | YES (STD) | 80 | ~281 m | 19.0–21.0 s | 80 | 723 / 602 / 391 m | **39.1 s** | 5.4 s | **27.4 s** | **+7.4 s** | Limit aktif 602 m (2.1× real) + box crawl 5.4 s |
| 2 | Shanghai | YES (STD) | 80 | ~390–420 m | 22.0–24.0 s | 80 | 779 / 751 / 665 m | **44.1 s** | 5.4 s | **30.7 s** | **+7.7 s** | `wallM` 665 m & limit 751 m + box crawl 5.4 s |
| 3 | Suzuka | YES (STD) | 80 | ~390–410 m | 21.5–23.5 s | 80 | 898 / 784 / 680 m | **48.4 s** | 5.4 s | **34.2 s** | **+11.7 s** | `wallM` 680 m & limit 784 m + box crawl 5.4 s |
| 4 | Bahrain | YES (STD) | 80 | ~400 m | 22.0–24.0 s | 80 | 963 / 520 / 346 m | **36.7 s** | 5.4 s | **23.7 s** | **+0.7 s** | Net dekat real, total bengkak krn box crawl 5.4 s & limit 173 m pra-wall |
| 5 | Jeddah | YES (STD) | 80 | ~360–400 m | 20.0–21.5 s | 80 | 887 / 740 / 636 m | **48.4 s** | 5.4 s | **33.9 s** | **+13.1 s** | `wallM` 636 m & limit 740 m + box crawl 5.4 s |
| 6 | Miami | YES (STD) | 80 | ~376 m | 19.5–21.0 s | 80 | 807 / 633 / 455 m | **44.4 s** | 5.4 s | **29.3 s** | **+9.0 s** | Limit 179 m sebelum wall (633 m total) + box crawl 5.4 s |
| 7 | Montreal | YES (STD) | 80 | ~360–390 m | 18.5–20.5 s | 80 | 584 / 497 / 375 m | **34.2 s** | 5.4 s | **23.8 s** | **+4.3 s** | Limit 122 m pra-wall + box crawl 5.4 s |
| 8 | Monaco | YES (CUST) | **60** | ~310–330 m | 20.5–22.5 s | **60** | 621 / 344 / 270 m | **35.1 s** | 5.5 s | **21.5 s** | **0.0 s** | Net pas, box crawl 5.5 s bikin animasi lambat |
| 9 | Barcelona | YES (STD) | 80 | ~548 m | 22.5–24.5 s | 80 | 1057 / 880 / 759 m | **51.8 s** | 5.4 s | **38.0 s** | **+14.5 s** | **Terburuk net loss**: `wallM` 759 m / limit 880 m + box crawl |
| 10 | Austria | YES (STD) | 80 | ~359 m | 20.0–21.5 s | 80 | 727 / 415 / 277 m | **32.9 s** | 5.4 s | **21.3 s** | **+0.6 s** | Net bagus, total bengkak krn box crawl 5.4 s |
| 11 | Silverstone | YES (STD) | 80 | ~457–509 m | 20.5–22.5 s | 80 | 689 / 530 / 412 m | **37.5 s** | 5.4 s | **25.5 s** | **+4.0 s** | Limit 118 m pra-wall + box crawl 5.4 s |
| 12 | Spa | YES (STD) | 80 | ~400 m | 18.5–20.5 s | 80 | 784 / 574 / 392 m | **43.2 s** | 5.4 s | **21.5 s** | **+2.0 s** | Total pit 43.2 s krn limit 182 m pra-wall + box crawl 5.4 s |
| 13 | Hungaroring | YES (STD) | 80 | ~365 m | 20.5–22.0 s | 80 | 1117 / 821 / 312 m | **51.8 s** | 5.4 s | **32.7 s** | **+11.4 s** | `entryT=0.9114` aktifkan limit **509 m sebelum wall**! |
| 14 | Zandvoort | YES (STD) | 60/80* | ~240–250 m | 18.5–21.0 s | 80 | 801 / 437 / 172 m | **35.9 s** | 5.4 s | **22.7 s** | **+3.0 s** | Limit 265 m pra-wall + box crawl 5.4 s (*FIA 60 klasik / 80 modern) |
| 15 | Monza | YES (STD) | 80 | ~400 m | 23.0–25.0 s | 80 | 738 / 599 / 400 m | **38.2 s** | 5.4 s | **29.5 s** | **+5.5 s** | Limit 199 m pra-wall + box crawl 5.4 s + entry kink & swerve 10.3 m |
| 16 | Madrid (MadRing) | YES (CUST) | **80** | ~350–400 m (total road 901 m) | 21.0–22.5 s | **60** | 987 (901 m) / 591 / 109 m | **53.9 s** | 5.5 s | **32.8 s** | **+11.0 s** | **Terburuk total**: limit salah `60` (hrs `80`) & aktif 482 m pra-wall + box crawl |
| 17 | Baku | NO (fallback Bahrain) | 80 | ~380 m | 20.5–21.5 s | *80* | *belum 3D* | *36.7 s* | *5.4 s* | *21.5 / 23 s* | — | FastSim `21.5 s` / HUD `23 s` hardcode; siapkan target `pitLossSec: 21.0` |
| 18 | Singapore | YES (CUST) | 80 (FIA 2026) | tidak ditemukan | 22,44 s (F1.com 2026) | 80 | 862 / 393 / 677 m | **36.6 s** | 1.6 s per 24 m | **19.4 s** | **-3.1 s** | `pitLossSec: 22.5`; uji pit lulus 2026-12-28 dengan batas khusus (net >= 19 s, total <= 37 s karena jalan pit 862 m; disetujui pemilik); lihat `scratch/singapore/RESEARCH.md` |
| 19 | Austin (COTA) | YES (CUST) | 80 | 394 m | 19,9 s (F1.com 2026) | 80 | 238 / 394 / 244 m | **33.1 s** | 1.6 s per 24 m | **18.3 s** | **-1.6 s** | `pitLossSec: 20`; uji pit lulus 2026-12-28 |
| 20 | Mexico City | YES (CUST) | 80 | 320 m (zona limit) | 21,78 s (F1.com 2026) | 80 | 807 / 365 / 365 m | **27.6 s** | 1.6 s per 24 m | — | — | `pitLossSec: 21.78`; pit sisi KANAN, entry 0.9511 (rel -468.71) / exit 0.1385 (+337.86), lane 806.57 m; zona limit 0.98914..0.06349 (rel -304.98..+15.02, 320.0 m, 80 km/jam); gedung Paddock lurus OSM way `377679570` (`name=Paddock`) rel -236.05..+67.31 m (303.36 m, centre -84.37, front 29.5 / depth 27 / back 56.5 m; penampang satelit: wall 7.5-9.75, aspal 10-20.75, opening 21-29.25, face 29.5); 11 garasi rel -216..-16 m (step 20 m, bay 16.2 m, tinggi 4.6 m); 13 tribun = 5 grandstand + 8 bleacher (`377679562` = Estadio GNP Norte 150x26x21, bukan gedung pit); clearance terketat gedung 9.20 m / tribun 2.24 m; uji scene + pit lulus 2026-12-28 16:47-16:55; lihat `scratch/mexico/RESEARCH.md` |
| 21 | Interlagos | YES (CUST) | 80 | ~397 m (jalan pit OSM 1.372 m) | 21,83 s (F1.com 2026) | 80 | 1436 / 397 / 554 m | **43.7 s** | 1.6 s per 24 m | **21.9 s** | **+0.1 s** | `pitLossSec: 21.83`; total 43,7 s dan Safety Car keluar 38,6 s melewati batas umum (34 s dan 30 s) karena panjang jalan pit asli; uji pit lulus 2026-12-28 dengan batas khusus 45 s dan 40 s (disetujui pemilik); lihat `scratch/interlagos/RESEARCH.md` |
| 22 | Las Vegas | NO (fallback Bahrain) | 80 | ~400 m | 21.0–22.5 s | *80* | *belum 3D* | *36.7 s* | *5.4 s* | *21.5 / 23 s* | — | Target speed-limit zone ~400 m, `pitLossSec: 22.0` |
| 23 | Qatar (Lusail) | NO (fallback Bahrain) | 80 | ~400 m | 25.5–27.0 s | *80* | *belum 3D* | *36.7 s* | *5.4 s* | *21.5 / 23 s* | **-4.5 s** | Net loss tinggi krn straight kencang; `pitLossSec: 26.0` |
| 24 | Abu Dhabi (Yas Marina) | NO (fallback Bahrain) | 80 | ~400 m | 21.5–22.5 s | *80* | *belum 3D* | *36.7 s* | *5.4 s* | *21.5 / 23 s* | — | Exit tunnel bawah trek (`samplePitFrame`), pisah speed-limit line sebelum tunnel; `pitLossSec: 22.0` |

> **Ringkasan temuan durasi:** Di 16 sirkuit 3D, **total waktu pit lane 32.9–53.9 detik** (hampir 2× terlalu panjang di Madrid/Barcelona/Hungaroring/Suzuka/Jeddah) disebabkan oleh dua faktor gabungan:
> 1. **Garis `pitLimit` tidak terpisah dari `entryT`/`wallStartT`** — mobil dipaksa jalan 80/60 km/h sepanjang 120–509 m sebelum garis pit wall dimulai (paling parah Hungaroring 509 m, Madrid 482 m, Barcelona/Suzuka/Jeddah/Shanghai `wallM` 636–759 m).
> 2. **Madrid salah `speedLimitKmh: 60`** (seharusnya `80 km/h` sesuai sirkuit permanen/semi-permanen FIA modern, kecuali ada keputusan desain khusus).
> 3. **Merayap 24 m terakhir ke pit box (`5.4–5.5 s`)** akibat formula linear `Math.max(3.5, distToBox * 2.2)`.

**Pengecualian zona limit di atas 450 m (disetujui pemilik, 2026-12-25).** Tabel di atas adalah hasil audit awal; untuk tiga sirkuit ini angka di bawah yang berlaku. Batas per sirkuit ada di `MAX_SPAN_M` (`scratch/check-pit-stop-all-tracks.ts`); 13 sirkuit lain tetap 280–450 m.

| Sirkuit | Zona di game | Status angka zona | Net / total di game | Data nyata |
|---|---|---|---|---|
| Madrid | 550 m | Bersumber: 550 m antar garis limit (auto-motor-und-sport) | 19.40 / 32.55 s | Pit loss 25 s (Pirelli); sumber lain ~22 s tanpa waktu berhenti; waktu pit lane 2026 median 31.48 s, tercepat 30.62 s (formula1.com) |
| Spa | 453 m | **Perkiraan:** ~451 m (Pitbrain, bukan angka resmi), +2 m karena 451 m memberi net 16.48 s (batas 16.5) | 16.52 / 33.70 s | Pit loss 18.4 s (median 104 stop 2022–2026, f1chronicle); waktu pit lane 2026 ~23.1 s |
| Shanghai | 465 m | **Perkiraan** dari waktu pit lane 2026 (stop 2.5 s, 80 km/h); panjang asli tidak ditemukan | 20.02 / 32.95 s | Pit loss 24 s (angka Pirelli via formulasteele); waktu pit lane 2026 median 23.39 s, tercepat 22.43 s |

- "Total" di game dihitung sepanjang jalan pit fisik, jadi tidak sebanding langsung dengan waktu pit lane resmi (antar garis).
- Pintu keluar pit Madrid di game (188 m setelah S/F, sebelum T1) **bukan** posisi asli (458 m, setelah T1–T2); dipendekkan agar total < 34 s.
- `pitLossSec` tidak diubah: Shanghai 23, Spa 19.5, Madrid 21.75.
- **Jarak box Madrid di game 21.5 m** (6 + 5 box, jeda antar grup 110 m, 89 m di antaranya tanpa box tim; box cadangan untuk tim ke-12 ada di jeda itu). Angka asli sekitar 36 m per tim hanya perkiraan kasar, bukan data resmi. 36 m tidak muat: jalan pit baru cukup lebar setelah hall P12 (s 248) dan sudah menyatu ke trek dari s 600. Jarak dan jeda diperkecil bersama dengan perbandingan yang sama.
- **Jarak box Zandvoort 20.5 m** (0..205 m setelah S/F); dibatasi tikungan jalan masuk pit dan ujung lurus.
- **Double stack:** mobil kedua berhenti sekitar 6.5 m di belakang pusat box sendiri. Ruang ke box tim di belakangnya paling sempit di Monaco (6.5 m, 0.77 m dari jalur fast lane), Monza (7.4 m), Zandvoort (8.3 m), dan Madrid (9.9 m). Jarak box minimal agar muat: sekitar 13 m. Supaya mobil tim di belakang bisa keluar melewati mobil yang antre, jarak box perlu sekitar 18.5 m ke atas; di bawah itu mobil menunggu di box.
- **22 mobil sekaligus:** semua selesai, tidak bersentuhan, fast lane tidak berhenti lebih dari 3 s (`checkFullField`).

---

## 2. Audit Detail 4 Area Bug Tambahan (16 Sirkuit 3D)

### A. Animasi Masuk/Keluar Pit & Box Turn-In Terlalu Lambat + Patah
- **Box crawl linear 5.4–5.5 s (`src/scene/raceScene.ts:1707`):**  
  `targetSpeed = Math.min(pitLimit, Math.max(3.5, distToBox * 2.2))` membuat mobil merayap ~5.4 s di 24 m terakhir (pada 1 m terakhir kecepatan tinggal `3.5 km/h ≈ 0.97 m/s`).  
  **Solusi standar:** profil deselerasi fisik konstan:
  $$v(d) = \min\!\left(\text{pitLimit},\; \max\!\left(7,\; \sqrt{2 \cdot a_{\text{box}} \cdot d} \cdot 3.6\right)\right), \quad a_{\text{box}} \approx 14.5\text{ m/s}^2$$
  plus jendela belok adaptif `clamp(|box - fast| * 2.6, 15, 25)` m → waktu 24 m terakhir turun dari **5.4 s → ~1.6–1.9 s**.
- **Monza entry kink & gap 10.3 m (`src/scene/monzaTrack.ts:65–85`):**  
  `PIT_EDGE_KNOTS` membuat `right` melompat melewati `hw` di `u = 5275`, memicu lonjakan target lateral **`1.76 m/step`** di `computePitPathLane`. Selain itu, selisih `MONZA_PIT_FAST_LAT (10.2)` vs `MONZA_PIT_BOX_LAT (20.5)` = **10.3 m** (2× sirkuit standar 5.0–6.5 m) sehingga mobil memotong tajam 25°–33° saat masuk/keluar box.
- **Lateral smoothing terasa mengambang (`src/scene/raceScene.ts:2367`):**  
  Dua tahap low-pass `carVisLane` + `maxLatRate = 6.8` & `trackRate = 9.0` pada kecepatan merayap membuat mobil lambat menyesuaikan arah ke kotak pit. Perlu `trackRate = 13.5`, `maxLatRate = 9.0` khusus fase box turn-in/out serta scaling yaw/steering halus di kecepatan 5–80 km/h.
- **Test regresi basi (`scratch/check-pit-stop-all-tracks.ts`):**  
  Masih mengasumsikan posisi idle lama `pitCrew.ts` (`facadeLocalX + 2.4`), padahal `V4-03 Round 2` memindahkannya ke `facadeLocalX + 0.55`. Akibatnya test saat ini gagal di Melbourne (`initial idle x=-4.950 != -6.800`).

> **Status 2026-12-25:** temuan B dan C di bawah adalah kondisi **sebelum** perbaikan. Sebagian besar sudah beres; sisa pekerjaan ada di Completion Log `V4-03c` dan `V4-03d`. Cek otomatisnya: `scratch/check-pit-visuals.ts`.

### B. Penempatan & Jalur Keluar Safety Car (SC) Menghalangi / Keluar Aspal
- **Madrid:** `src/scene/pitTiming.ts:95` meng-hardcode `0.056` untuk semua track `samplePitFrame` (khusus Monaco), sehingga SC Madrid parkir tepat di tengah barisan garasi (`FER +3.9 m`, `MCL -4.3 m`, menghalangi 10 tim!).
- **Zandvoort:** `scParkT = 0.1012` parkir **`-0.5 m` tepat di atas pit box CAD**.
- **Austria:** `scParkT = 0.0860` (`268 m`) parkir **sebelum pit box CAD (`286 m`)** dan hanya `+8.5 m` dari AUD — menghalangi CAD.
- **Melbourne & Shanghai:** `scParkLane = boxLaneOffset` (`22.2` / `20.0`) di `wallEndT - 0.002` berada **`12.7 m` / `7.1 m` di luar aspal pit** (koridor aspal sudah menyempit ke `[7.3, 9.5]` / `[8.5, 12.9]`).
- **Monza:** SC parkir di `afterSF = +33.4 m, lat = 20.5`, tepat di titik penyempitan `PIT_EDGE_KNOTS` (`22.5 → 20.0 m`) samping gedung Hospitality (`24.2 m`), hanya `11.6 m` sebelum `wallEnd`, lalu saat `EXITING_PIT` memotong diagonal `20.5 → +4.4` melintasi fast lane & ujung pit wall.
- **Jeddah & Montreal (pit sisi kiri, `pitSide = -1`):** `src/scene/raceScene.ts:2001` meng-hardcode `scLane → +4.4` (sisi KANAN!) saat `EXITING_PIT`, sehingga SC menyeberang memotong seluruh lintasan balap!
- **Bahrain:** SC hanya `+15.7 m` di depan pit box CAD (ruang keluar sempit).

### C. Inkonsistensi Visual Garage Bay 3D (16 Sirkuit)
- **Masih tampilan lama (pre-`V4-02`, tanpa `buildTeamGarageBays`):**
  - **`monacoTrack.ts`:** masih memakai kotak datar `#262d36` tanpa relung epoxy, garis 2 stall, gantry boom, rak ban Pirelli, maupun layar telemetri.
  - **`madridTrack.ts`:** masih memakai `PlaneGeometry` `#0b1220` menempel di atas blok solid `pb_ground`.
- **Elevation Drift (`dY` lantai garasi vs aspal pit) pada 9 sirkuit miring** (karena `buildTeamGarageBays` masih rata `y = 0` di satu `pitBuilding.position.y`):
  - **Hungaroring:** `dY = [+0.03, +3.11] m` (melayang 3.11 m!)
  - **Barcelona:** `dY = [-1.41, +1.10] m` (rentang 2.51 m) + **`maxAlongErr = 3.7 m`** (bay bergeser dari pit box!)
  - **Silverstone:** `dY = [-0.83, +1.23] m` + **Tiang Start Gantry berdiri `5.0 m` tepat di depan Bay 5 (AST) menghalangi bukaan garasi!**
  - **Monza:** `dY = [-0.86, +0.89] m` (rentang 1.75 m)
  - **Spa:** `dY = [-1.19, +0.42] m` (tenggelam 1.19 m)
  - **Suzuka:** `dY = [-0.04, +1.16] m`
  - **Zandvoort:** `dY = [-0.76, -0.15] m` (semua bay tenggelam)
  - **Shanghai:** `dY = [-0.58, +0.03] m`
- **Gantry Boom Melayang di Atas Atap/Lantai 2 (`gantryY > wallTop`) pada 6 sirkuit** (efek workaround audit headroom `5.2 m` di `V4-02`):
  - **Zandvoort:** `gantryY = 6.45 m` vs `wallTop = 4.0 m` (**+2.45 m di atas atap!**)
  - **Hungaroring:** `6.55 m` vs `5.2 m` (**+1.4 m**)
  - **Spa:** `6.90 m` vs `5.8 m` (**+1.1 m**)
  - **Monza:** `6.55 m` vs `5.6 m` (**+0.9 m**)
  - **Montreal:** `5.75 m` vs `5.1 m` (**+0.6 m**)
  - **Silverstone:** `6.60 m` vs `6.4 m` (**+0.2 m**)

---

## 3. Hard Contract & Checklist Wajib untuk Track Baru (R17–R24) & Maintenance

Setiap AI agent yang membuat sirkuit baru atau menyentuh file `*Track.ts` / `raceScene.ts` / `pitTiming.ts` **WAJIB** memenuhi 5 invarian berikut:

1. **Pemisahan Garis Speed Limit Pit (`speedLimitStartT` / `speedLimitEndT`):**
   - Selalu pisahkan jalan pit fisik (`laneStartT` / `laneEndT`) dari zona batas kecepatan FIA (`speedLimitStartT` / `speedLimitEndT`, rentang tipikal **280–450 m**, kecuali Madrid/Spa/Shanghai, lihat §1; default `80 km/h`, `60 km/h` hanya Monaco/opsional Zandvoort; Singapore 80 sejak 2025).
   - Target **Net Pit Loss** wajib berada dalam **±2.0 s** dari benchmark F1 nyata dan **Total Pit Lane Time 22–34 s** (jangan 40–54 s).
   - Khusus **Interlagos (R21)** (jalan pit ~1.140 m) & **Abu Dhabi (R24)** (tunnel exit), wajib pisahkan `speedLimitStartT/EndT` (~397 m / ~400 m).
   - Daftarkan `pitLossSec` per sirkuit di `CircuitDefinition` (`circuitTracks.ts`) untuk dipakai bersama oleh `fastSessionSim.ts` dan estimasi rejoin HUD (`main.ts`).

2. **Koridor Pit Mulus & Jarak Fast ↔ Box Proporsional:**
   - Jaga `|boxLaneOffset - fastLaneOffset|` pada kisaran **4.8–7.0 m** (untuk apron lebar seperti Monza, sejajarkan `fastLaneOffset` dekat garis divider sehingga belokan box tidak ekstrem).
   - Knot tepi pit entry/exit harus melebar/menyempit monoton dari `hw` dengan lonjakan maksimum antar-step `< 0.5 m` (0 kink).

3. **Invarian Parkir & Jalur Keluar Safety Car:**
   - Sediakan `scParkT` & `scParkLane` eksplisit di `PitLaneInfo` (jangan pernah andalkan hardcode `0.056` milik Monaco).
   - `scParkT` wajib berada **≥ 18 m setelah `lastTeamBoxT`** (tidak pernah di tengah atau sebelum pit box tim).
   - `(scParkT, scParkLane)` wajib berada di dalam `[pitEdgeLeft + 1.2, pitEdgeRight - 1.2]`.
   - `|scParkLane - fastLaneOffset| >= 3.5 m` (tidak menghalangi fast lane).
   - Minimal `≥ 14 m` ruang bersih sebelum titik penyempitan pit exit (atau kantong SC terdedikasi).
   - Saat `EXITING_PIT` dan `WAITING_LEADER`, SC wajib merge ke **`pitSign * Math.max(2.0, halfWidthAt(t) - 1.6)`** (sadar sisi kiri/kanan, dilarang hardcode `+4.4`/`+4.8`).

4. **Standar Visual Garage Bay 3D (Semua Sirkuit, Termasuk Custom `samplePitFrame`):**
   - Semua sirkuit wajib memakai `buildTeamGarageBays()` (atau mode recessed setara dengan lantai epoxy mengilap, garis 2 stall warna tim, partisi interior, LED ceiling, gantry boom di atas box, rak ban Pirelli S/M/H, tool chest, layar telemetri, dan fascia atlas tajam).
   - Wajib mengirim offset elevasi per-bay `bayY` jika kemiringan pit straight `> 0.25 m`, sehingga **`|garageFloorY[i] - trackY(boxT[i])| <= 0.15 m`** untuk semua 11 bay.
   - `gantryY` wajib berada di bawah `wallHeight` (`bayHeight + 0.15 .. wallHeight - 0.25`, tipikal `4.2–4.5 m`); audit koridor wajib mengecualikan bagian overhead gantry (`*_garage_equipment` / `*_garage_accents`) dengan `minY >= trackY + 3.8 m`.
   - **0 raycast occluder** antara pit box `(boxPos, y=1.8 m)` tiap tim dan dinding layar telemetri belakang garasi.
   - **`maxAlongErr <= 0.5 m`** antara pusat bay dan `teamBoxes[team]`.

5. **Gerbang Regresi Otomatis Tunggal:**
   - Setiap perubahan track/pit/SC/garage wajib meloloskan `scratch/check-pit-stop-all-tracks.ts` (yang diperluas di `V4-03b..V4-03d` untuk memverifikasi kelima invarian di atas di seluruh sirkuit 3D aktif) + `npx tsc --noEmit` + `npm run build` + `npm run check:career`.
