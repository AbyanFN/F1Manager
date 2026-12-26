# Serah terima F1 Manager Mobile

Proyek ada di `D:\GameAI\F1Manager`. Gunakan PowerShell dari root proyek. Perubahan masih di working tree dan belum di-commit. Lihat `git status --short` dan `git diff`. Tiga file baru yang diperlukan aplikasi ialah `src/boot.ts`, `src/ui/loading.css` dan `src/ui/motion.ts`. Folder `promo/` sudah ada sebelumnya, biarkan apa adanya.

**Lima prioritas pengguna (feedback FP, Sim Session, keseimbangan, AUTO, pengujian) sudah selesai pada 26 Desember 2026.** Rinciannya ada di bagian bawah. Bagian temuan Mercedes di bawah adalah keadaan sebelum perbaikan.

## Permintaan pengguna

- Perbaiki grafis mobile yang pecah, beri animasi loading dan transisi HUD ringan di menu serta race.
- Hentikan race setelah podium, perbarui klasemen F1 dan perkembangan F2, F3, F4.
- Audit AUTO dan tambah stok awal suku cadang.
- Tampilkan feedback pembalap saat mencari setup FP, mulai setelah lebih dari lima lap. Makin banyak lap, makin spesifik arahan bagian yang perlu dinaikkan atau diturunkan.
- Selidiki kenapa Mercedes 2026 sering gagal Q3 ketika semua sesi disimulasikan dan mobil pemain terasa lebih lambat dari AI. Jelaskan dengan hasil uji. Jangan menjamin Q3, pole atau kemenangan dengan bonus khusus Mercedes.

## Sudah dikerjakan dan pernah diuji

1. Grafis dan HUD. Antialiasing, resolusi adaptif mobile dan pilihan kualitas tersimpan, loading saat boot/pergantian sesi serta transisi ringan. File utama di `src/scene/raceScene.ts`, `src/boot.ts`, `src/ui/motion.ts`, `src/ui/loading.css`, `src/style.css`, `index.html`. Diuji di Chrome dengan emulasi layar sentuh. Belum divalidasi di HP Android fisik.
2. Akhir balapan. Satu alur CHEQUERED untuk live dan fast sim, penghentian simulasi serta audio, hasil dan poin, lanjut ronde, klasemen, sprint ke Q1. Seri junior diproses saat hasil GP dicatat. Pemulihan saat reload dibatasi pada GP yang sudah tercatat. Lihat `src/main.ts`, `src/ui/gameMenu.ts`, `src/sim/careerState.ts`. Uji browser beberapa ronde, sprint, reload dan klasemen serta tes karier lima musim pernah lulus.
3. AUTO. Sebelumnya hanya AI lawan yang dijadwalkan keluar garasi. Sekarang dua mobil pemain bisa keluar saat FP dan kualifikasi, mencatat waktu dan kembali. Jeda dan Hold saat red flag dihormati. Ada pengaman pit wajib dua kompon kering menjelang finis GP, pengecualian sprint, penundaan pit rutin jika rekan dekat sudah dipanggil, pengecekan stok ban dan pencatatan set terpakai. Lihat `src/main.ts`, `src/sim/weekend.ts`, `src/sim/teamStrategy.ts` dan `src/sim/tyreAllocation.ts`. Uji browser berhasil, termasuk saat soft habis AUTO memasang hard. Tes ini dilakukan sebelum perubahan durasi run FP terbaru.
4. Stok. Sebelumnya 2 cadangan per jenis di luar dua unit yang terpasang. Satu DNF menurut aturan game menghabiskan satu dari setiap jenis, sehingga bisa terlihat tinggal 1. Sekarang 3 cadangan untuk masing-masing dari 6 jenis part dasar saat karier atau musim baru. Save lama tidak diisi ulang. Kuota mesin dan ban tetap. Perbaikan pemakaian cadangan terakhir mencegah pengurangan ganda atau emergency palsu. Angka stok terlihat di kartu gudang. Lihat `src/sim/careerState.ts`, `src/sim/carDevelopment.ts`, `src/ui/hubGarage.ts`, `src/ui/hubSimple.css`. Tes lokal `scratch/check-all-features-sim.ts` telah disesuaikan untuk memeriksa 3 → 1 → 0 dan ketiadaan emergency saat unit terakhir cukup. Beberapa tes lama terpisah di scratch masih mengasumsikan stok 2.

## Temuan Mercedes sebelum perubahan terbaru

- Di `src/data/teamsDatabase.ts` Mercedes memiliki rating tertinggi 94, Ferrari 90, Red Bull dan McLaren 89. Ini data internal game.
- Uji karier baru pada ronde awal, trek kering, FP1 sampai Q3 disimulasikan melalui fungsi game. Lihat `scratch/motion-qa/pace-before.log`. Setelah FP3, RUS dan ANT mencatat 58 dan 57 lap bersih kumulatif, tetapi semua slider tetap 50. Kecocokan setup 83% dan 81%, sedangkan beberapa rival mencapai 98%. AI mendapat peningkatan otomatis setiap FP. Di uji ini kedua Mercedes lolos Q3 dengan hasil P10 dan P7. Simulasi race menghasilkan P8 dan P16. Ini satu sampel, belum mereproduksi persis kegagalan lolos Q3 milik pengguna.
- Fisika sebelumnya menghitung AI pada bobot minimum. Kedua Mercedes standar sekitar 7,74 kg di atas minimum. Dengan rumus game selisih ini bernilai sekitar 0,26 detik per lap 90 detik. Faktor ini dan selisih setup bisa merugikan pemain. Belum cukup bukti untuk menyimpulkan pengaruh skill atau peluang acak.
- Simulasi timed sebelumnya menempatkan semua mobil pada titik dan lajur sama sehingga slipstream dan dirty air dapat mengacaukan perbandingan. Simulasi memakai seed untuk sejumlah kejadian balapan. Jangan menyebut hasil Q semata-mata faktor keberuntungan.

## Selesai pada 26 Desember 2026: lima prioritas

### Yang berubah

- **Feedback FP** (`src/sim/carSetupAndPractice.ts`, `src/main.ts`, `src/ui/gameMenu.ts`, `index.html`, `src/style.css`). Masukan datang pada 6, 10 dan 15 lap bersih kumulatif per mobil per akhir pekan: arah, lalu rentang, lalu angka. Kejelasan bergantung pada kemampuan komunikasi pembalap dan race engineer. Tampil di notifikasi HUD, menu Setup, FP Garage dan hasil sesi. Tombol "Terapkan saran" juga mengubah slider manual. AUTO dan Sim Session tidak menyentuh slider yang diatur manual sepanjang akhir pekan itu.
- **Aturan sama untuk semua mobil.** Rival memakai `PracticeCar` yang sama, setup awal 50, tanpa bonus +6 per FP. Bensin kualifikasi 12 kg untuk semua. Mode default mobil pemain yang dikendalikan manual sama dengan rival di sesi FP dan Q sampai pemain memilih mode sendiri. Koefisien performa mobil kembali ke 0,0833. Nilai 0,20 membuat Mercedes menang 90 sampai 100%.
- **Sim Session** (`src/sim/fastSessionSim.ts`). Grid dihitung, waktu tepat di garis, stok ban, rencana pemain, cuaca per lap, Safety Car, lalu lintas, dan kesalahan pembalap. Tidak bergantung pada urutan mobil. `src/sim/weekendForm.ts` memberi variasi akhir pekan yang sama untuk live dan sim.
- **Strategi pit di sim.** Gaya tim dulu menahan ban melewati titik 34%, Mercedes rugi sampai 26 detik per balapan. Sekarang semua tim berhenti saat pit menghemat waktu.
- **AUTO live** (`src/main.ts`, `src/sim/teamStrategy.ts`, `src/sim/tyreAllocation.ts`). Tidak lagi memasang set bekas yang tidak cukup sampai finis, dan pit opsional batal bila set baru tidak jelas lebih baik. Hemat bensin dan pendinginan ban didahulukan dari rencana. Baterai di atas 90% dipakai di lintasan lurus. Berlaku juga untuk rival.

### Hasil ukur (simulasi, trek kering)

- Sebelum, 12 akhir pekan dengan pemain Mercedes: setup 83% lawan AI 94 sampai 98%, rata-rata grid 4,0, finis 6,3, tanpa pole dan tanpa kemenangan.
- Sesudah, 80 akhir pekan dengan pemain Mercedes: setup 99%, grid 2,9 sampai 3,6, masuk Q3 96 sampai 100%, menang 40 sampai 48%.
- Mercedes milik AI (pemain di Alpine atau Ferrari) berada di grid 3,6 sampai 4,2 dan menang 28 sampai 35%, di kelompok ronde yang berbeda, jadi tidak dibandingkan langsung.
- R&D: McLaren tanpa R&D 518 poin, dengan R&D penuh 644 dan juara di 2 dari 4 musim.

### Uji yang lulus

tsc, build, check:career, cap:sync, `check-2026-season`, `check-ai-boss`, `check-regulation-era`, full-race-audit, `pace`, `auto-pit`, `regression`. `scratch/motion-qa/live.cjs fp` dan `live.cjs race [0-6]` menjalankan game asli lebih cepat dari waktu nyata (perlu Chrome, tanpa menunggu gambar).

### Catatan

- `check-offtrack` punya kegagalan lama yang juga ada di kode sebelum pekerjaan ini.
- `check-all-features-sim` punya batas waktu 1,5 detik. Jangan jalankan bersamaan dengan uji berat.
- Belum diuji di HP Android fisik. Belum ada APK (perlu Android SDK dan JDK 21).
- Belum di-commit atau di-push. Pengguna meminta jangan push.

## Perintah uji lokal

```powershell
npm run check:career
node scratch/motion-qa/live.cjs fp
node scratch/motion-qa/live.cjs race 0
node scratch/motion-qa/auto-pit.mjs
node scratch/motion-qa/regression.mjs
npm run cap:sync
```

`auto-pit` dan `regression` memakai port yang sama, jalankan bergantian. Untuk keseimbangan, bundel `scratch/check-weekend-balance.ts` dan `scratch/check-rd-balance.ts` dengan esbuild. Pertahankan `pace-before.log` sebagai pembanding.
