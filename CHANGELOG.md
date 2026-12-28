# Changelog

## 2026-12-28 - Sirkuit Mexico City (Hermanos Rodríguez) R20 1:1
- Sirkuit 3D baru `mexico`: `src/sim/mexicoGeometry.ts`, `src/scene/mexicoSite.ts`, `src/scene/mexicoTrack.ts`. Sumber OSM, citra satelit Esri, dan data resmi FIA/F1: `scratch/mexico/RESEARCH.md` dan `scratch/mexico/osm-sat-notes.md`.
- Geometri 4.304,00 m, 17 tikungan `RLRLRRLRLRLRLRLRR` (CW), lebar 11,0-19,6 m dari knot ukur satelit (T1 19,5 m; T13 17,0 m; T14-T16 12,5-13,1 m; T5/T6 minimum 11,0 m), relief 3,0 m, clean lap 83,00 s; pit lane kanan 806,57 m (entry 0.9511 / exit 0.1385), zona limit 80 km/jam 320,0 m; gedung paddock lurus 303,36 m dari OSM way `377679570` (`name=Paddock`, rel -236,05..+67,31 m, centre -84,37 m, front 29,5 / depth 27 / back 56,5 m), 11 garasi tim jarak 20 m (rel -216..-16 m), 13 tribun (5 grandstand + 8 bleacher; `377679562` = Estadio GNP Norte, bukan gedung pit), stadium GNP Seguros, kubah Palacio de los Deportes, 10 kamera.
- `pitLossSec` Mexico City 22,5 -> 21,78 (F1.com 2026). Wiring `circuitTracks.ts`, `calendar2026.ts` (`is3dReady: true`), dan `AUDIT_CIRCUITS.mexico`; audit `--circuit=mexico` 4/4 `ALL METRICS BALANCED & REALISTIC ✓` (final 16:47-16:55: Dry FL 80,30 s / avg 86,36; Wet FL 99,80 s; Heavy Wet avg 109,18 s; Weekend FL 79,30 s; dry stops 1,41; nondeterministik).
- Verifikasi (16:47-16:55): `npx tsc --noEmit` exit 0; `check-mexico-scene` ALL PASSED (build 47 ms, max 47,4 ms; 288 mesh; 0 invalid index; clearance gedung 9,20 m; tribun terketat 2,24 m; kamera bebas clipping); `check-pit-timing` ALL PASSED termasuk Mexico (pitLane 27,6 s; SC keluar 16,7 s); `npm run build` exit 0 (5,43 s); preview WebGL `aerial`/`overview`/`pit`/`stadium`/`pitlane`/`t12`/`peraltada` diperiksa visual.
- Catatan aproksimasi: centerline OSM (bukan as aspal, ±3 m), elevasi sintetis 3 m, lebar esses T6-T12 fallback poligon OSM, bangunan/landmark/props prosedural, urutan garasi default; penampang Paddock dari satelit (front 29,5 vs OSM 27,24-28,04; back dipotong 56,5 vs OSM 57,7-68,20).

## 2026-12-28 - Sirkuit Interlagos R21
- Sirkuit 3D baru `interlagos`: `src/sim/interlagosGeometry.ts`, `src/scene/interlagosSite.ts`, `src/scene/interlagosTrack.ts`. Sumber dan pendekatan: `scratch/interlagos/RESEARCH.md`.
- Zona batas kecepatan pit 368 -> 397 m dan dua belokan di jalan keluar pit ditahan 85 km/jam (`exitBendEndT` baru di `pitTiming.ts`, opsional). Kehilangan waktu pit 21,9 detik, angka F1.com 21,83.
- Ambang stop kering di audit 1,6-2,7 -> 1,5-2,5, berdasarkan balapan kering 2025.
- Uji pit lulus dengan batas khusus Interlagos yang disetujui pemilik: total jalan pit maksimal 45 detik (hasil 43,7) dan Safety Car keluar maksimal 40 detik (hasil 38,6).

## 2026-12-28 - Data hari pertama musim 2026 dan perapian sebelum beta
- Rating mobil disetel ke keadaan Melbourne 2026: Mercedes paling cepat, Williams lebih lambat, Aston Martin dan Cadillac paling belakang. Koefisien fisika tidak berubah.
- OVR awal musim: Antonelli 84, Lindblad 74, Colapinto 76, Lawson 79, Hülkenberg 84, Piastri 90.
- Cadangan baru: Giovinazzi, Vesti, Iwasa, Vandoorne. Staf Cadillac memakai Tomlinson dan McQuilliam. Nama resmi Haas dan Williams diperbarui.
- Waktu sesi berhenti selama Setup dibuka dan berjalan lagi saat ditutup.
- Teks Setup memakai bahasa Indonesia. Teks dan tombol di layar balapan lebih besar.

## 2026-12-28 - Start balapan mirip F1 asli
- Akselerasi start disamakan dengan mobil F1 asli: 0-100 sekitar 2,6 detik (dulu 1,25), mobil depan 0-200 sekitar 4,3 detik (dulu 2,45). Di luar fase start akselerasi tetap.
- Tiap start berbeda: reaksi, grip, dan sesekali start buruk dengan roda berputar.
- Pembalap mencari celah dan condong ke sisi dalam T1, lalu menahan jalurnya saat mengerem. Mobil belakang tidak lagi tertahan di lurusan start.
- Kamera TV mengikuti rombongan depan dari udara sampai sekitar 7 detik setelah lampu padam; kamera lain kembali ke mobilnya setelah 2,6 detik.

## 2026-12-28 - Tampilan Balapan 2D
- Pilihan tampilan 3D atau peta trek 2D satu layar; 30x otomatis memakai 2D dan kembali ke 3D saat kecepatan turun.
- Menu kamera di 2D berupa satu baris tipis: Trek, Ikuti, Paddock.
- 2D lebih ringan (animasi model 3D dilewati) dan ditawarkan sekali kepada pemain saat 3D tersendat.
- Mode 2D penuh: model 3D tidak dimuat, dengan replay kecelakaan dan podium versi 2D. Alert 3D berat hanya muncul sekali.
- Peta: posisi dan nama mobil, pit lane, sektor, warna bendera, Safety Car, mobil celaka, perkiraan posisi setelah pit, ketuk mobil untuk memilih, zoom dan mode Ikuti.

## 2026-12-28 - Sirkuit Singapura R18: pit diperbaiki
- `pitLossSec` Singapura 27,5 -> 22,5: angka lama berlaku untuk batas pit 60 km/jam, sekarang 80 (F1.com 2026: 22,44 detik).
- Jarak jalur cepat ke boks 3,7 -> 4,85 m. Mobil melambat di tikungan masuk (80 km/jam) dan keluar pit (82 km/jam) lewat `exitBendT` / `exitBendSpeedKmh` opsional di `src/scene/pitTiming.ts`.
- Uji pit Singapura sekarang berjalan (sebelumnya berhenti dengan error), dan lulus dengan batas khusus yang disetujui pemilik (hilang bersih minimal 19 detik, total maksimal 37 detik): hasilnya 19,4 dan 36,6 detik. Sumber dan pendekatan: `scratch/singapore/RESEARCH.md`.

## 2026-12-28 - Sirkuit Austin (COTA) R19 1:1
- Sirkuit 3D baru `austin`: `src/sim/austinGeometry.ts`, `src/scene/austinSite.ts`, `src/scene/austinTrack.ts`. Data OSM, citra satelit, dan tinggi USGS. Sumber dan pendekatan: `scratch/austin/RESEARCH.md`.
- `pitLossSec` Austin 22,0 -> 20 (F1.com 2026: 19,90 detik). Batas uji pit di `scratch/check-pit-stop-all-tracks.ts` memakai angka yang sama.
- Audit 4/4, uji pit, dan dua akhir pekan penuh di game (kering + Safety Car, hujan + VSC) lulus.

## 2026-12-26 - Perbaikan 6 Bug Sebelum Beta & Awal Permainan
- Kualifikasi/latihan live: melewati garis sesaat setelah keluar garasi tidak lagi mengakhiri out lap (`src/main.ts`). Waktu cadangan run AI naik dari 2 ke 2,35 x lap acuan (`src/sim/weekend.ts`).
- Waktu lap dan sektor live dihitung tepat di garis, tidak lagi dibulatkan ke tick 10 Hz (`onLapCrossed(carIndex, pendingSec)` di `src/scene/raceScene.ts`).
- Tombol menuju balapan, langkah sesi, setup, dan simulasi di Hub mengikuti kalender (`weekendOpen` / `goToRaceWeekend` di `src/ui/gameMenu.ts`).
- Beranda: kartu acara sponsor membuka Agenda PR, dan tawaran tim lain untuk staf ikut tampil.
- Peringatan radio bensin memakai hitungan yang sama dengan kartu HUD (`fuelMarginLaps`).
- "Masuk ke paddock" dengan slot kosong membuka pemilihan tim. Petunjuk singkat muncul sekali di latihan pertama.

## 2026-12-26 - Bos Tim AI Memutuskan Sendiri dengan Saran Engineer
- Jadwal riset yang dipatok (ronde 22, 10, dst.) dihapus. Tiap Team Principal AI menyusun sendiri campuran upgrade, riset, RUSH, dan ukuran proyek (x1/x1,5/x2) dari sisa waktu, kas, Cost Cap, posisi, selisih poin, dan regulasi musim depan (`planDevelopment` di `src/sim/aiTeamPrincipal.ts`).
- Team Principal AI punya keterampilan strategi/teknis/finansial dan OVR (`principalSkills`, `principalOvr` di `src/sim/careerState.ts`). OVR rendah = lebih sering salah taksir. Save lama terisi otomatis.
- Technical Director, Head of Aero, dan Chief Designer tiap tim AI memberi saran sesuai rating mereka; bos menimbangnya. Engineer yang direkrut pemain berhenti memberi saran ke tim lamanya.
- Riset kini makin banyak makin kecil tambahannya. Hasil mobil baru bergantung pada keterampilan bos + engineer dan kecocokan konsep per era regulasi (`conceptFit`, tersimpan di save). Catch-up ATR tim bawah dinaikkan 0,096 -> 0,30.
- Uji baru `scratch/check-ai-boss.ts`; `train:principals --eval-only` 18/18 tanpa mengubah ambang.
## 2026-12-26 - Keseimbangan R&D Tim Papan Depan
- Gain R&D pemain (Design & Research) kini mengecil saat mobil mendekati rival terbaik: penuh bila tertinggal >= 4,5%, turun linear sampai 30% saat setara (`getFrontRunnerGainFactor` di `src/sim/carDevelopment.ts`). Persentasenya tampil di form proyek R&D. Proyek yang sudah berjalan tidak berubah.
- Simulasi musim 2026 (8 variasi per tim, `scratch/check-rd-balance.ts`): gelar MER/FER/RBR/MCL dengan R&D turun dari 30/32 menjadi 15/32; HAA, AUD, WIL, AST, CAD tidak berubah.

## 2026-12-26 — Polish Karier 2026: Wizard, Skenario & Slot Kosong
- Wizard Mode A: 11 chip livery dengan rating, kartu tim visual, badge `⚙ Full Works` untuk 5 tim pabrikan, serta pilihan 5 pemasok PU / mesin sendiri + toggle Customer TRC untuk 6 tim customer.
- Wizard Mode B: 7 langkah, 6 skenario (UNDERDOG $22M, baru: FACTORY_WORKS, YOUTH_ACADEMY, FALLEN_GIANT), bar anggaran langsung, pilih pembalap & staf manual atau otomatis termasuk membajak dari tim F1; tim AI mengisi kursi yang kosong (selalu 24 pembalap unik).
- Slot kosong tetap `0/5 TERISI` sampai karier benar-benar dimulai; nama profil di wizard selalu terbaru; judul slot boleh 2 baris.
- AI Team Principal dilatih ulang (`train:principals` 18/18). Tes musim 2026 kini benar-benar menjalankan R&D pemain di dalam cost cap; tes baru `scratch/check-2026-polish.ts`.

## 2026-12-26 — Simulation Audit Terpadu & Live Browser Bug Hunt (V4-22)
- Mengoptimalkan cold build `createMonacoTrack` dari **185–190 ms** menjadi **58–114 ms** (**5/5 run PASS `< 120 ms`**, `0 OBSTRUCTIONS`) tanpa menurunkan ambang uji melalui `precomputeCentripetalArcLengths` + memo profil (`monacoGeometry.ts`), flat typed-array clearance grid & batching tekstur/instancing (`trackShared.ts`), serta `buildPrismGeometry`, `buildUniformFrames`, `setInstY`, dan LCG pohon (`monacoTrack.ts`).
- Mengekspor helper murni `shouldRearmRainWarning` & `resolveRadioMaxSimAgeSec` (`src/sim/teamRadio.ts` → `src/main.ts`), memperkuat uji radio rain rearm/anti-stale/30x cooldown, dan merapikan instruksi bundling `AuditRenderer` di `scratch/check-v4-all.ts`.
- Memperbaiki koridor `.incident-toast` di layar `<=700px` saat panel cepat kiri/kanan terbuka dan menyembunyikan `.pit-row-pill` selama `.f1-radio-box` tampil pada landscape pendek `<=1024px` (`src/style.css`), serta memperbaiki guard toggle SC & tombol desktop di harness QA `scratch/check-v4-all.ts`.
- Menutup gerbang pre-APK `V4-22` dengan **0 bug terbuka** (`BUG_HUNT_V4_REPORT.md`): `tsc`/`build`/`check:career` exit 0, `check-v4-all` `TOTAL FAILED: 0`, pit `16/16`, `full-race-audit` `16/16 + Spa 4/4`, 3 eval AI PASS (`principals` `18/18`), dan Browser QA Suite **8/8 kombinasi (`END errors 0`)**.

## 2026-12-26 — Procedural Race & Pitwall SFX Suite & 3-Channel Audio Mixer (V4-18)
- Memperluas `src/audio/f1Audio.ts` (100% Web Audio API prosedural, 0 file eksternal, master limiter, cleanup one-shot anti-leak, pause aman saat `document.hidden`/`pagehide`, serta peredaman otomatis saat `15x`/`30x`): `playStartLightBeep(index)` & `playLightsOutTone()`, `playPitWheelGun(slowStop?)` (termasuk efek macet slow stop), `updateSurfaceSfx(onKerb, lockupIntensity, waterDepthMm)` (node persisten kerb/screech/rain + guntur jarang saat storm), `playFlagAlert(kind)` (`SC`/`VSC`/`RED`/`CALLOUT`/`GREEN`), dan `playCrowdCheer()`.
- Menambahkan Audio Mixer 3-kanal (`engineVol`, `sfxVol`, `voiceVol` 0–100%, persist `localStorage` `f1m_audio_mixer_v1`) yang terhubung ke `src/audio/hudRadioVoice.ts` (`RadioVoiceMixerHooks` + `syncVolume()`), tampil di kartu Hub Settings (`AUDIO MIXER · 3-CHANNEL`) dan popover inline `#audio-mixer-popover` di `#hud-menu-card`.
- Verifikasi live browser desktop (`1280×720`) & mobile landscape (`844×390`): 0 console/page error (SFX OFF & ON), persistensi slider lintas reload, Start Lights / `15x` / `30x` / Podium / Test / Reset berfungsi bersih; `npx tsc --noEmit`, `npm run build` (4.31s), dan `npm run check:career` semua exit `0`.

## 2026-12-26 — Polish Mobile Race HUD (V4-21)
- Merombak strip `#timed-session-bar` (`FP1–FP3`/`SQ1–Q3`) agar ergonomis di layar pendek (`568×320`–`915×412`): status `IN GARAGE / OUTLAP / FLYING / INLAP`, tombol 1-ketuk `OUT`/`BOX` (terkunci aman saat transisi `GARAGE_EXIT`/`GARAGE_ENTRY`), Setup Confidence `%`, dan `Sim Session` compact tanpa clipping atau overlap dengan Leaderboard/Minimap.
- Menambahkan strip `#d0-set-plan`/`#d1-set-plan` 1–2 ketuk di tab `SET` menuju tab `PIT` (pre-select kompon rencana/callout), menghilangkan vertical overflow di tab `PIT`/`SET` pada `568×320`, serta menambahkan aksen warna tim (`--drv-team-color`) untuk semua 11–12 tim (termasuk Mode B).
- Memasang `#audio-mixer-popover` inline di dalam `#hud-menu-card` (`onChange` di `hudPanels.ts`, 0 clipping), membatasi posisi `#pit-broadcast-popup` & `.setup-card`, merapikan koridor `.f1-radio-box`/`#strat-callout` serta safe-area `.hub-race-alert`, dan menyembunyikan HUD balap selama `.ceremony-overlay` agar podium bebas overlap di semua ukuran layar (`0 console error`).

## 2026-12-26 — Multi-Slot Career Save (5 Slot) & Backup `.json` (V4-19)
- Ditambahkan `src/sim/saveSlots.ts` (registry `f1manager2026.slots.v1`, `slot-1..slot-5`) dengan isolasi penuh per slot untuk `CareerStateV2` (`f1manager2026.career.slot.<id>.v2`), `tyreAllocation` (`f1m_tyre_allocation_slot_<id>_v1`), dan `preSeasonTesting` (`f1m_pre_season_testing_slot_<id>_v1`) serta auto-migrasi aman dari save legacy `v2`/`v1` ke `slot-1`.
- Mendukung duplikat, hapus (konfirmasi 2-ketuk `YAKIN?`), serta Export/Import backup `.json` (`f1m-slot-<n>-<team>-<season>.json`) dengan validasi skema ketat yang menolak JSON corrupt tanpa merusak slot tujuan.
- UI 5 kartu slot visual (nama tim + strip warna, musim/ronde, saldo, waktu simpan, `MAIN`/`DUPLIKAT`/`HAPUS`/`EXPORT`/`IMPORT`) hadir di Start Gate dan Settings/Save Hub modal dengan reload bersih termasuk transisi grid 22 vs 24 mobil.

## 2026-12-25 — Kalibrasi Evolusioner AI Team Principals (V4-16)
- Ekstraksi 32 parameter keputusan AI Team Principal ke `src/sim/aiPrincipalPolicy.ts` (`AiPrincipalPolicyGenome`, `AI_PRINCIPAL_POLICY_BOUNDS`, `TRAINED_AI_PRINCIPAL_POLICY`, akses runtime zero-GC) meliputi keseimbangan Design vs Research (adaptif terhadap Major Regulation Reset & gap poin), Cost Cap/Board Panic/fasilitas, Grey Area, Silly Season/TP turnover, dan bobot voting regulasi FIA.
- Trainer headless multi-musim `scripts/train-ai-principals.ts` (`npm run train:principals`, 5 musim 2026–2031 × 24 GP × 5 seed = 600 GP dengan sep-CMA-ES) menaikkan fitness dari `33.60` ke `90.91` (`--eval-only` 18/18 PASS): Cost Cap breach turun `2.56 → 0.32/musim`, Grey Area `10.72 → 4.00/musim`, min kas `$9.6M → $25.1M`, spread `0.090` (0% saturasi 1.18/0.85), Major Reset research boost `2.12×`, voting alignment `100%`.
- Disiplin Cost Cap di `src/sim/aiTeamPrincipal.ts` diperketat (hanya `DESIGN_AGGRESSOR` saat Board Panic yang boleh melewati cap termasuk batas `$4M` grey-area), `skillFactor` kini menghitung `designCentre` + `windTunnel`, serta ATR/decay rollover diseimbangkan agar grid dinamis dan realistis.

## 2026-12-25 — Perbaikan Logika Race Team Radio (V4-17)
- Radio balap kini memakai konteks dinamis (`RadioContext`) sesuai sirkuit aktif (tanpa hardcode `"Sakhir"` / `"Turn 10"` / `"Turn 13"`), posisi (di P1 fokus memperlebar jarak, bukan menyuruh menyalip), serta bendera (`SC`/`VSC`/`YELLOW`/`RED`/`PRE_START`/garasi/DNF).
- Ditambahkan deteksi ban salah 2 arah (`WRONG_TYRE_HEAVY_WET` dan `WRONG_TYRE_DRY` setelah 8 dtk kering) serta event kunci `SC_DEPLOYED`/`VSC_DEPLOYED` (terhubung ke callout strategi `V4-12`), `PIT_SLOW_STOP`, dan `FINISH_RESULT` (menang/podium/poin/finis/DNF).
- Kebocoran cooldown & emosi diperbaiki dengan mengecek `!radioIssues.has(key)` sebelum memicu radio spontan, dan `radioRainWarned` hanya aktif jika peringatan hujan benar-benar terkirim serta di-reset saat trek kembali kering.
- Antrean radio kini memakai nama tim penuh, surname/callsign resmi di `hud-warning`, filter anti-stale + cooldown sim-time untuk `15x`/`30x`, dan tetap menjaga kontrak 2-beat/urgent `hudRadioVoice.ts`.

## 2026-12-25 — Drama Personel & Morale Staf (V4-15)
- Team Principal rival kini punya nama dan bisa pensiun, dipecat setelah 2 musim gagal, atau dibajak tim papan atas. Arah tim ikut berubah dan beritanya masuk Inbox.
- Head of Aero atau Chief Designer bisa dipromosikan menjadi Technical Director dari tab Staff, tanpa gardening leave.
- Pembalap dengan Performance Exit Clause bisa meminta Retention Bonus atau hengkang jika tim finis jauh di bawah target Board. Tim AI bisa mengganti pembalap yang flop di R12–R16.
- Morale staf kini memengaruhi R&D, pit stop, dan Dyno. Head of Powertrain ikut latihan mingguan. Save lama tetap bisa dipakai.

## 2026-12-25 — Eureka, Mata-mata Paddock & Politik FIA (V4-14)
- Engineer menemukan celah regulasi 2–4 kali per musim, lebih sering setelah aturan baru, atau dicari lewat Hunt Loophole ($0.5M). Pilih dalam 7 hari: buat prototipe rahasia, minta klarifikasi FIA, atau tolak.
- Heat 45–64% kini berisiko inspeksi mendadak, fotografer paddock bisa memotret part rahasia, dan denda kecurangan dibatasi 35% kas.
- Protes rival memakai Evidence Meter. Tim AI saling memprotes, mencurigai pemain yang dominan, dan bisa memilih berlawanan di voting FIA. Suara 1–2 tim bisa dilobi sekali per musim.
- Semua ini ada di sub-tab baru Cars → Grey Area. Save lama tetap bisa dipakai.

## 2026-12-25 — Training AI Balapan & Strategi Multi-Sirkuit (V4-13)
- AI driver dilatih ulang di Bahrain, Austria, Monaco, dan Melbourne (start 22 mobil, hujan deras, duel, ban aus, blue flag): lebih cepat dan lebih berani menyalip. Di Spa kontak antar mobil masih lebih sering.
- Strategi tim AI dan AUTO dilatih untuk GP kering, hujan, SC/VSC telat, dan Sprint: lebih sering memanfaatkan stop murah saat SC/VSC, Sprint kering tetap tanpa stop.
- AUTO tidak lagi bolak-balik ganti mode pace dan fuel tiap beberapa detik, dan tim tidak lagi pit beruntun hanya untuk menutup undercut.
- Script baru `npm run train:strategy`; `--eval-only` untuk mengukur tanpa melatih.
- `full-race-audit.ts` sekarang memakai keausan aspal tiap sirkuit, bukan Bahrain untuk semua. Batas pit stop kering juga per sirkuit, diambil dari balapan asli 2023–2026. Ban sekarang lebih cepat aus di Melbourne, Austria, dan Montreal, jadi jumlah pit stop di sana mendekati balapan asli.

## 2026-12-25 — Menu HUD Balapan Lebih Halus
- Menu ☰, PIT, kecepatan, kamera, dan kartu driver merespons lebih ringan: peta kecil, papan posisi, dan tombol tidak lagi memaksa hitung ulang tata letak, dan teks HUD hanya ditulis saat berubah (`src/main.ts`, `src/scene/raceScene.ts`).
- Panel ☰ dan kartu driver muncul dengan animasi geser singkat (0.16 dtk), mati otomatis bila perangkat meminta gerakan dikurangi.

## 2026-12-25 — Strategi Hujan Tim AI yang Realistis
- Pit wall AI kini membandingkan seluruh urutan pit yang mungkin dalam 10 lap ke depan (`src/sim/weatherStrategy.ts`): tetap di ban kering saat gerimis singkat, ganti inter saat gerimis bertahan, dan langsung ke wet bila hujan deras segera datang. Ban basah dilepas sekali saja saat trek mengering.
- Tiap tim beda keberanian. Race engineer lemah salah membaca hujan yang akan datang, jadi lebih sering terlalu cepat, terlambat, atau berhenti dua kali. AUTO, saran pit pemain, pilihan ban saat red flag, dan Fast Sim memakai titik peralihan yang sama.
- Ban kering kini lebih cepat kehilangan grip di atas 0.75 mm air, titik peralihan ke inter 0.85 mm (sebelumnya rekomendasi 0.55 mm). Radar memakai rumus air yang sama dengan trek dan panjang lap sirkuit.
- Planner menjadikan rencana hujan sebagai Engineer Pick bila peluang hujan >= 60% dan rencana itu lebih cepat; rencana kering terbaik tetap ada sebagai Dry Gamble.
- Ban hujan baru dipasang setelah aspal mulai lembap, dan ban hujan yang masih sehat (>= 50%) tidak lagi diganti hanya karena Safety Car.
- HUD: saran pit ditulis lengkap ("Hujan: Ganti ban basah di lap 6") dan naik ke bawah bendera; pause dan daftar kecepatan berada di antara kartu driver sampai lebar 1099 px; confidence dan mood tampil di kartu mobile.
- Planner strategi: tombol "Ganti" di tiap stint membuka pilihan ban per jenis (set baru/bekas, tukar set antar stint), dan baris "Sisa ban" selalu menampilkan set yang belum dipakai rencana.
- Audit balapan: trek basah dan kering bertahap dengan radar, tidak lagi instan. Waktu di ban yang salah kini dihitung sejak 1.0 mm.

## 2026-12-25 — Strategi Pit per Race Engineer & HUD Balapan Baru
- Planner menyediakan 5–7 template per driver (Engineer Pick, Undercut, Long Overcut, Soft Attack, Hard Reverse, Extra Stop / Plan B, Wet Hedge saat ada hujan) yang bergeser menurut driver dan rating race engineer, plus kartu `Manual` untuk mengatur stop, ban, dan pace sendiri (`src/sim/raceStrategyPlanner.ts`).
- AI punya rencana balapan sendiri (`src/sim/aiRacePlan.ts`): enam template dengan ban start, waktu pit, dan keberanian cuaca berbeda. Engineer lemah lebih sering salah waktu dan salah baca ban. Audit balapan ikut memakai rencana ini.
- HUD balapan baru: tombol PIT dan speed di bawah tengah, kartu driver berisi gap depan/belakang, TYRE, FUEL, ERS, dan rencana stop berikutnya. Menekan PIT lagi menutup menunya. HUD lama tetap ada di menu balapan (`HUD: Baru` / `HUD: Lama`); salinan file sebelum perubahan ada di `scratch/hud-restore-2026-12-25/`.
- Perkiraan REJOIN saat SC/VSC memakai hasil ukur di Bahrain (0.48 / 0.38 dari pit loss sirkuit, sebelumnya tebakan 0.55). Menu PIT tidak lagi meluber di 568x320. Completion Log V4-10 dan V4-13 s/d V4-23 yang salah salin dibetulkan.
- Verifikasi: audit Bahrain/Austria/Melbourne/Shanghai/Monza/Madrid 24/24 BALANCED, uji browser 568x320 s/d 1280x760, `tsc`/`build`/`check:career` exit 0.

## 2026-12-25 — V4-12 (Live Pitwall Strategy Assistant & Upgrade AI Strategy)
- Kartu PIT dan Pitwall MON-06 menampilkan `PLAN: BOX Lxx → Kompon` (on schedule / in window / overdue) dan `REJOIN ~Px (+gap behind XXX)` termasuk pit loss sirkuit, penalti, dan ganti sayap. Callout pill (undercut, cover rival, SC/VSC free stop, crossover hujan) mengisi target pit dengan satu ketuk.
- Mode AUTO mengikuti rencana pemain (lap pit, kompon, pace per stint) dan beradaptasi saat SC/VSC, hujan, ban kritis, atau sayap rusak.
- AI: dua mobil satu tim yang berjarak < 4 s tidak lagi antre di pit kecuali saat SC, dan keputusan ban basah/kering memakai prediksi genangan 1–2 lap ke depan.
- Verifikasi: smoke 31/31, audit Bahrain/Austria/Melbourne/Shanghai 16/16 BALANCED, uji browser, `tsc`/`build`/`check:career` exit 0.

## 2026-12-25 — V4-11 (Original Mobile-First Pre-Race Tyre Strategy Editor)
- Menambahkan engine strategi deterministik `src/sim/raceStrategyPlanner.ts` (zero dependency baru): degradasi non-linear per kompon (`TYRE_THERMAL_MATRIX`, `getTyreThermalZone`, `getCircuitSurface`, *Tyre Cliff* `<30%`), `buildWeatherProfileFromSystem`/`detectWeatherCrossovers`, binding stok asli `tyreAllocation.ts` (Fresh 100% / Scrubbed 92–96% termasuk set pre-race `MOUNTED`, anti double-use), generator 3–4 preset (`Optimal`, `Undercut`, `Long Overcut`, `Wet Hedge`, `0-Stop Sprint`), deteksi double-stack, dan validasi FIA 2-Compound Dry Rule (GP saja).
- Menambahkan modal 2-kolom `#strategy-planner-modal` (`index.html`, `src/style.css` tanpa `backdrop-filter: blur`) dengan inline SVG ringan (Weather Ribbon gradasi, marker Crossover, garis *Tyre Cliff* 30%, handle pit draggable + tombol `-1L/+1L`), popover pilih set ban nyata, pill pace `PUSH/BAL/SAVE`, badge `⚠ DOUBLE STACK`, tombol `#hm-open-strategy-btn` di Hub (`src/ui/gameMenu.ts`), serta integrasi pre-race & `LOCK STRATEGY & START →` di `src/main.ts`.
- Terverifikasi: smoke test strategi `6/6` PASS, uji browser live `844×390` & `568×320` PASS (0 console error, 0 clipped button), serta `npx tsc --noEmit`, `npm run build`, dan `npm run check:career` semua exit `0`.

## 2026-12-25 — V4-03d (Garasi 3D: Palang, Kesejajaran & Pandangan ke Garasi)
- Palang di atas garasi kini di bawah atap (4.35 m) dan di samping pintu, jadi tidak menutupi nama tim. Lantai dasar garasi Zandvoort dinaikkan ke 4.7 m.
- Garasi Barcelona dan Zandvoort sejajar dengan box (selisih <= 0.05 m). Garasi yang terhalang bangunan dibuka: Cadillac di Montreal, Mercedes di Silverstone, lima tim di Monaco.
- `scratch/check-pit-visuals.ts` kini memeriksa pandangan ke layar garasi, tinggi palang, dan kesejajaran bay (batas 0.5 m), 16/16 lulus.

## 2026-12-25 — V4-04 (3D Camera Calibration: T-Cam Lock, TV/Top/Chase/Paddock & Garage)
- Memperbaiki seluruh sistem kamera 3D di `src/scene/raceScene.ts`: `T-Cam` rigid-lock di atas airbox tanpa lag longitudinal + damping arah pandang (`[46, 62]`), `Top` & `Paddock` konsisten memakai `camCarIdx`, `Paddock` side-agnostic & `samplePitFrame` aware (`pitWallMidT`), serta `TV` reset/clamp `activeBroadcastIdx` saat ganti sirkuit/mobil dan clamp FOV final `[20, 56]`.
- Menambahkan smooth `pull` saat transisi speed `1x..30x` (follow offset relatif terhadap mobil), ground clearance minimum `1.2 m` (`estimateGroundY` dengan filter overpass), garage-aware framing di semua 6 preset (kompensasi origin `samplePitFrame`, clamp `≥ 2.2 m` di depan fasad), zero-GC pinch zoom, dan `RaceSceneController.getCameraState()`.
- Terverifikasi: smoke test headless 4 sirkuit (`bahrain`, `monaco`, `austria`, `spa`) PASS untuk semua 6 preset + `PRE_START` + `inGarage` + `GARAGE_EXIT` + `1x..30x` + pinch zoom; `npx tsc --noEmit`, `npm run build`, dan `npm run check:career` semua exit `0`.

## 2026-12-25 — V4-10 (FIA Sprint Qualifying Tyre Rules & Parc Fermé Re-Open)
- Menerapkan aturan resmi FIA Sprint Qualifying di `src/sim/tyreAllocation.ts` & `src/sim/weekend.ts`: ekspor `getRequiredCompoundForSession`, `isCompoundAllowedForSession`, `getSessionCompoundLockReason`, dan `isWetTrackFromRecommended`; SQ1/SQ2 kering wajib `MEDIUM` (prioritas Fresh 100%, fallback scrubbed terbaik), SQ3 kering wajib `SOFT` (Fresh/Scrubbed), dicabut otomatis saat `INTER`/`WET`. Durasi SQ `12m/10m/8m` (`720/600/480s`) & eliminasi 22 (`6-6-10`) / 24 (`8-6-10`) terverifikasi.
- Menampilkan keterangan UI alasan kompon terkunci / trek basah di panel alokasi ban (`src/main.ts`), toast & banner `PARC FERMÉ RE-OPENED · UBAH SETUP SEBELUM GP QUALIFYING` di modal akhir Sprint dan Hub Home (`src/ui/gameMenu.ts`), memperbaiki transisi `SPRINT → Q1` (tanpa reset ke FP1), serta mengunci ulang Parc Fermé otomatis saat `Q1` dimulai.
- Terverifikasi: smoke test penuh Sprint Weekend (22 & 24 mobil × DRY/INTER/WET) PASS; `npx tsc --noEmit`, `npm run build`, dan `npm run check:career` semua exit `0`.

## 2026-12-25 — V4-09 (Real FIA Sprint Distance ~100 km, Fuel ~1/3 & 0-Stop Strategy)
- Menambahkan `sprintDistanceKm: 100`, `computeSprintLaps()`, dan `computeSprintFuelKg()` di `src/config/regulations.ts` (Shanghai 19L, Miami 19L, Montreal 23L, Silverstone 17L, Zandvoort 24L, Singapore 21L; beban fuel awal Sprint 35.1–36.3 kg).
- Memisahkan `GP_TOTAL_LAPS` vs `ACTIVE_SESSION_LAPS` di `src/main.ts`, judul dinamis `SPRINT RACE (XX LAPS)` + `setSprintLaps()` serta isolasi grid penalty PU GP dari `SPRINT` di `src/sim/weekend.ts`, dan flag `isSprint` (default 0-stop kering kecuali ban `< 10%`, hujan, atau kerusakan sayap; tanpa wajib 2 kompon) di `src/sim/teamStrategy.ts` & `src/sim/fastSessionSim.ts`.
- Terverifikasi: smoke test 6 sirkuit Sprint 2026 + GP 57L/108 kg/2 kompon + exceptions hujan/kerusakan/isolasi grid penalty PASS; `npx tsc --noEmit`, `npm run build`, dan `npm run check:career` semua exit `0`.

## 2026-12-25 — V4-08 (Full 22/24 LiveConfidence, AI Race Emotions & Adaptability)
- Mengaktifkan `LiveConfidence` penuh untuk seluruh grid 22/24 mobil (zero-GC primitif + `reset()`, ekspor `ConfidenceEvent` & `ConfidenceRunner`) di `src/sim/driverConfidence.ts`, `src/main.ts` (`preparedScore` AI, inisialisasi & loop `for`), dan `src/sim/fastSessionSim.ts` (`PURPLE`/`SLOW_STOP`, `finalConfidence`, reusable `inputs`/`runners`).
- Menambahkan dinamika `emotion.stability` balapan untuk AI di `src/main.ts` (overtake `+3`, disalip `-2`, dirty air lama `-2`, slow stop `-5/-7`, kontak/damage `-5..-8`, recovery clean air `+0.04/s`) tanpa memicu radio/log pemain, serta menghubungkan `CarPhysicsInput.adaptability` (0..100, default 80) di `src/sim/f1Physics.ts` untuk peluruhan `outLapWarmup` lebih cepat & penalti transisi cuaca (`waterDepthMm` 0.25–1.5 mm / perubahan cepat).
- Terverifikasi: smoke test 22/24 mobil (`adaptability` 95 vs 55 warm-up `1.218x`, crossover `+0.644%`, ramp `+0.645%`, zero radio leak), `scripts/full-race-audit.ts` 4/4 skenario `BALANCED & REALISTIC ✓`, `tsc --noEmit`, `npm run build`, dan `npm run check:career` semua exit `0`.

## 2026-12-25 — V4-07 (Tyre Thermal Matrix, Circuit Climate & Fuel Calibration)
- Menambahkan `TYRE_THERMAL_MATRIX` & `getTyreThermalZone()` di `src/sim/f1Physics.ts` (SOFT 90–102°C, MED 95–108°C, HARD 100–114°C, INTER 65–85°C, WET 45–65°C) dengan ambang graining/blistering per kompon (menghapus graining palsu ban `WET`), menyinkronkan warning suhu HUD (`src/main.ts`), serta mengkalibrasi `thermalLoadWear` khusus kompon kering & `getWetTyreFactor('WET')`.
- Menghubungkan `trackTempC` ke target suhu ban, `airTempC` + `altitudeHeatBiasC` (Mexico `+7°C`, Austria/Interlagos `+2°C`) + `coolingEfficiency` (langsung menurunkan target PU/rem), `cornerBias` (`FL`/`FR`/`REAR`/`BALANCED` di 24 sirkuit `CIRCUIT_CLIMATES`), `gripMult` ke `env.gripFactor`, dan konsumsi bensin proporsional `refLapSec` (plus wiring `setCircuitParams`, `airTempC`, `climateKey`, `onPitComplete`, dan `abrasionMult` di `src/main.ts` & `src/sim/fastSessionSim.ts`).
- Terverifikasi: smoke test komparatif (`LV 17.5°C` vs `HU 44.5°C` vs `Mexico` vs `Heavy Rain WET` vs fuel `AUS`/`BAH`/`SPA`) lulus 100%, `scripts/full-race-audit.ts` lulus **16/16 sirkuit (64/64 skenario `BALANCED & REALISTIC ✓`)**, `tsc --noEmit`, `npm run build`, dan `npm run check:career` semua exit `0`.

## 2026-12-25 — V4-03c (Safety Car keluar dan masuk pit)
- Safety Car mengikuti jalan pit sampai ujungnya, lalu menunggu di `halfWidth - 1.6` m sisi pit (bukan 4.4/4.8 m tetap); batas pit limiter ikut berlaku. Slot parkir Monza mundur 8 m.
- Asersi Safety Car baru di `check-pit-stop-all-tracks` (opsi `--sc-only`, `--no-field`) dan `check-pit-timing`: 16/16 lulus. Monaco dikecualikan untuk jarak ke fast lane (2.5 m, standar 3.5 m).
- Safety Car parkir dan berangkat tanpa lompatan, masuk pit lewat titik terdekat jalan pit (tidak memotong rumput), mengerem sebelum tikungan, dan pulang ke pit juga setelah bendera hijau. Tes memeriksa lompatan, arah, dan aspal per langkah di 16 sirkuit.

## 2026-12-25 — V4-06 (Stylized F1 Vinyl 3D Character Redesign)
- Menambahkan modul shared ringan `src/scene/characterModels.ts` (0 aset eksternal, tanpa cache geometri global agar aman `disposeObjectTree()`): sculpted full-face F1 helmet, wrap-around glossy iridium visor (tanpa mata kartun), rear ducktail spoiler, generator livery helm deterministik `256×128`, tekstur race suit matte/satin `128×128`, HANS collar, dan pointed racing boots.
- Menerapkan rig baru secara konsisten di `src/scene/podiumCeremony.ts` (repaint canvas in-place per pembalap), `src/scene/pitCrew.ts` (shared geometry 99 mekanik, visor `smoked-dark` + radio ear-cup), dan kokpit `src/scene/f1Car2026.ts` (turun ke **53 mesh/mobil** ≤ 56, tambah opsional `setDriverHelmet` & parameter `driverCode` pada `setLivery`).
- Terverifikasi: `check-podium`, `check-car-batch`, `check-pit-visuals` (16/16 sirkuit), `validateIndexedGeometries()` 0 error & disposal/re-create bersih, cek visual browser Bahrain FP1 (0 console error), `tsc --noEmit`, `npm run build`, dan `npm run check:career` semuanya lulus exit `0`.
