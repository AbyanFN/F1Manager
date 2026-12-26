# Game Menu mobile · catatan fitur

Antrean dan aturan eksekusi ada di [GAME_MENU_TASKS.md](GAME_MENU_TASKS.md). Tambahkan entri singkat per task setelah diuji. Tuliskan perilaku, file/simbol, bukti, batasan dan penerus. Baca hanya bagian yang dirujuk.

## 01 · Notifikasi sesi aktif · DONE

Saat sesi berlangsung, buka ☰ → Menu tim. Race kembali ke sesi yang sama dengan waktu, lap dan status pause yang dipertahankan. Tanpa sesi, Race nonaktif. Banner memberi pintasan ke lintasan ketika ada SC/VSC, bendera merah, hujan, permintaan pit dari radio tim atau hasil sesi. Tekan +N untuk berganti pesan, × untuk mengabaikan satu kondisi. Pesan yang ditutup tidak berulang selama kondisi yang sama masih aktif di menu. Kembali ke lintasan mengosongkan daftar. Notifikasi ini hanya di dalam game.

`src/main.ts` menghubungkan `updateHubIncidents` ke tick sesi dan `returnToLiveSession`. `src/ui/hubRaceAlerts.ts` mengelola pesan dan `src/ui/hubRaceAlerts.css` mengatur posisi banner. Permintaan pit berasal dari radioIssues dengan cooldown simulasi yang sudah ada. Tidak ada pit otomatis dari tombol notifikasi.

Uji Chrome headless dengan profil sementara, 568×320 dan 844×390. Kontrol QA game memicu hujan, SC, VSC dan merah. Saat hujan deras dalam race, VER meminta pit di menu Cars. +1, tutup, kembali ke track dan pembersihan banner berhasil. TypeScript dan build prototype lulus. Belum diuji pada HP fisik. [Bukti pit](career-preview/alert-pit.png) · [Bukti SC](career-preview/alert-sc.png). Penerus 02 menjaga akses banner saat mengubah dock.

## 02 · Navigasi menu landscape · DONE

Dock, header, tombol Menu dan area aman mobile mengikuti preview: header setinggi `--bar` dengan judul italic uppercase, strip status dipindah ke header saat mobile (tetap di footer desktop), Continue oranye, dock grid 5 kolom dengan aksen oranye, Race berupa pill oranye saat aktif dan abu redup saat nonaktif, Menu membuka overlay 20 kolom dengan backdrop. Dock menutup otomatis saat hub disembunyikan.

`src/ui/gameMenu.ts` (`bindStaticListeners`) menyinkronkan posisi strip lewat matchMedia dan menutup dock lewat MutationObserver; `src/style.css` memuat aturan mobile baru. Uji headless Chrome 844×390 dan 568×320 touch lulus 49/49 cek per profil termasuk buka/tutup Menu, Cars ↔ Home, portrait, Race setelah FP1, dan tap notifikasi saat dock tertutup/terbuka. Desktop 1280×800 tetap. `tsc --noEmit` dan build preview lulus. Belum diuji pada HP fisik. [Bukti 844](career-preview/menu-844.png) · [568](career-preview/menu-568.png) · [Menu](career-preview/menu-open-844.png) · [Race aktif](career-preview/menu-race-568.png). Penerus 03 mewarisi aturan mobile hub dan `bindStaticListeners`.

## 03 · Layar awal dan masuk · DONE

Layar awal overlay penuh bergaya preview tampil di atas hub: landing dengan petunjuk karier tersimpan (baca saja dari `f1manager2026.career.v2`) dan profil lokal, tombol "Lanjutkan karier"/"Masuk ke paddock", "Masuk dengan profil", dan "Lanjut sebagai tamu". Sign in lokal hanya meminta nama pengguna (wajib, maks 28 karakter, tanpa kata sandi) dan menyimpan `{name, guest}` di `f1manager2026.account.v1`. Kembali/Escape dari sign in ke landing; tombol "Layar awal · Profil" di bar Home membuka ulang gerbang. Bypass otomatis di preview/demo, dan `GameMenu.html` demo kembali langsung ke hub tanpa error setelah `import.meta.url` preview diberi URL valid.

`src/ui/startGate.ts` (`initStartGate`, `getLocalProfileName`) mengatur gerbang dan profil lokal; `index.html` memuat markup `#start-gate`; `src/style.css` mengatur tampilan responsif; `src/main.ts` memanggil `initStartGate`; `src/ui/gameMenu.ts` (`renderNewCareerBar`) menambah tombol buka ulang. Uji headless Chrome profil sementara 844×390 dan 568×320 touch lulus 43/43 cek per profil, desktop 1280×800 lulus 43/43, termasuk kembali dari sign in lalu membuka ulang karier lama tanpa reset, reload, tamu, dan penolakan nama kosong. Regresi hub mobile 844×390 lulus 49/49; desktop tidak berubah. `tsc --noEmit` dan build preview lulus. Belum diuji pada HP fisik. [Bukti 844](career-preview/login-844.png) · [568](career-preview/login-568.png). Penerus 04 mewarisi palet/gerbang dan akses `renderNewCareerBar` untuk memilih mode karier.

## 04 · Pilihan mode karier · DONE

Wizard karier baru dibuka pada langkah pilihan mode dengan sapaan profil lokal dan dua jalur visual: "Pimpin tim yang ada" (ikon bendera checkered) dan "Buat tim sendiri" (ikon plus oranye). Jalur A menampilkan 11 tim; memilih tim hanya mengisi draft terpisah dari save aktif dan tombol mulai baru aktif setelah tim dipilih. Jalur B memakai form tim ke-12 dengan draft yang bertahan saat kembali ke pilihan mode. Tombol kembali ke pilihan mode, Batal, ✕, backdrop, dan perpindahan jalur tidak mengubah tim aktif; memulai karier tetap eksplisit dan tim kustom tetap memuat ulang ke grid 24 mobil.

`src/ui/gameMenu.ts` (`renderNewCareerWizard`, `newCareerWizardStep`, `newCareerTeamDraft`) dan `src/style.css` (`.hm-nc-*`) mengatur pemilih jalur, draft bar, dan navigasi langkah. Uji headless Chrome profil sementara 844×390 touch, 568×320 touch, dan desktop 1280×800 lulus 27/27 cek per profil, termasuk dua jalur, kembali ke pilihan mode, draft bertahan, batal/✕ tanpa perubahan save, mulai eksplisit tim existing, validasi tim kustom, dan commit tim kustom NUS setelah reload. `tsc --noEmit`, build preview, dan demo `GameMenu.html` lulus. [Bukti 844](career-preview/mode-844.png) · [568](career-preview/mode-568.png). Penerus 05 mewarisi `newCareerTeamDraft`/`newCareerCustomDraft` dan modal wizard untuk pemilih/edit tim.

## 05 · Pilih dan edit tim · DONE

Pemilih tim Mode A menampilkan 11 tombol livery bergradasi warna asli. Memilih tim menampilkan hero tim (mobil SVG, identitas, markas, PU, rating, lineup, fasilitas, kas, target, serta "Identitas awal" berupa nama + swatch/hex). Dua opsi tersedia: "Pakai langsung" dan "Edit identitas"; memilih tim lain hanya mengganti draft dan save aktif tetap utuh. Editor identitas menyediakan nama tim, color picker native, palet 7 warna, dan pratinjau mobil/nama/hex langsung. "Batalkan edit" mengembalikan identitas/warna asli; "Lanjut ke profil" meneruskan draft nama + warna ke langkah Profil Team Principal (badge pakai langsung/hasil edit, principal dari profil lokal), dan mulai eksplisit menerapkan override nama/livery yang bertahan setelah reload.

`src/ui/gameMenu.ts` (`renderModeATeamPicker`, `renderModeATeamEditor`, `renderProfileDraftStep`, `NewCareerProfileDraft`, `applyStoredTeamLiveryOverrides`) dan `src/style.css` (`.hm-nc-livery-*`, `.hm-nc-edit-*`, `.hm-nc-profile-*`) mengatur alur ini. Uji headless Chrome profil sementara 844×390 touch, 568×320 touch, dan desktop 1280×800 lulus 32/32 cek per profil: pilih FER lalu MCL, edit warna/nama, batalkan edit mengembalikan MCL asli, edit ulang "Garuda Racing" `#2288ff` diteruskan ke profil tanpa mengubah save APX, "Pakai langsung" meneruskan MCL asli `#FF7A00`, dan commit edit tampil di hub serta bertahan setelah reload. Regresi task 04 lulus 27/27 di ketiga profil; `tsc --noEmit`, build preview, dan demo `GameMenu.html` lulus. [Pemilih 844](career-preview/team-844.png) · [568](career-preview/team-568.png) · [Edit 844](career-preview/team-edit-844.png) · [568](career-preview/team-edit-568.png). Penerus 06 mewarisi langkah edit warna/palet dan draft profil untuk jalur buat tim sendiri.

## 06 · Buat tim sendiri · DONE

Editor tiga tab dengan pratinjau SVG di renderCustomTeamForm dan src/style.css. Chrome Vite touch 568×320 dan 844×390 lulus nama kosong, APX bentrok, preset, pramusim, livery GRD, kembali dari profil dan save APX tetap utuh. TypeScript lulus. [568](career-preview/custom-568.png) · [844](career-preview/custom-844.png). Penerus 07.

## 07 · Profil principal dan konfirmasi · DONE

Profil nama, negara dan empat avatar disimpan di CareerStateV2.principal setelah konfirmasi. Chrome Vite touch 568×320 dan 844×390 lulus batal tanpa reset, konfirmasi MCL dan GRD, kembali ke Home dan reload profil Sari. TypeScript dan build preview lulus. [568](career-preview/principal-568.png) · [844](career-preview/principal-844.png). Penerus 08.

## 08 · Dashboard Home · DONE

Panel live-home di renderHome dan src/style.css memakai data karier. Panduan dipindah ke bawah agar kontrol terlihat. Vite Chrome touch 568×320 dan 844×390 lulus cek saldo, tahun, tim, panel, masuk event dan kembali, pembatalan wizard, kalender serta Cars. [568](career-preview/home-game-568.png) · [844](career-preview/home-game-844.png). Penerus 09.

## 09 · Persiapan weekend · DONE

Weekend mobile di renderHomePrepCard dan src/style.css memisahkan Jadwal, Target, Ban dan Simulasi. Vite Chrome 568×320 dan 844×390 lulus FP1 → menu → Race (30:00 → 29:58), akhir sesi, Q1, sprint Miami via save uji (lap 1 sebelum dan sesudah kembali), serta simulasi race. Ronde selesai lebih awal semula tertahan di Continue. Perbaikan handleContinue diuji ulang hingga Next Round dari R4 ke R5. TypeScript dan build preview lulus. [568](career-preview/weekend-game-568.png) · [844](career-preview/weekend-game-844.png). Penerus 10.

- 10 · Inbox — Dua panel gulir dan penghitung Inbox. Kosong, pesan panjang, 8→7 unread dan callback race lulus. Uji Vite Chrome emulasi 568×320 dan 844×390 profil sementara, tsc --noEmit dan build preview lulus.

- 11 · Kalender dan sirkuit — Pemilih ronde dan 24 skema ilustratif. R1 6–8 Mar FP3, R2 13–15 Mar SQ dan Sprint, kembali aktif serta profil R24 lulus. Uji Vite Chrome emulasi 568×320 dan 844×390 profil sementara, tsc --noEmit dan build preview lulus.

- 12 · Development — Integrasi career-preview/development.js dan CSS setelah binding. Enam komponen, Design/Riset, Auto/Manual, biaya $1.49M→$3.35M, input 999 dibatasi 4 teknisi, proyek bertambah satu. Uji Vite Chrome emulasi 568×320 dan 844×390 profil sementara, tsc --noEmit dan build preview lulus.

- 13 · Pusat R&D — Panel laporan responsif, progres dan tombol kembali melekat. Sembilan pintasan pulang-pergi, proyek 20 hari, feedback uji ke fokus 60/20/20 lulus. Ringkasan panjang dapat dibuka. Uji Vite Chrome emulasi 568×320 dan 844×390 profil sementara, tsc --noEmit dan build preview lulus.

- 14 · Warehouse & fitting — Pilihan spec, diagram, rating, tiga kecepatan dan progres. Uji 7–8 spec, nol stok terkunci, dua unit ke C1/C2, saldo −$384580 dan antrean +1 selama 14 hari. Uji Vite Chrome emulasi 568×320 dan 844×390 profil sementara, tsc --noEmit dan build preview lulus.

- 15 · Power Unit Pool — Rak kondisi dan pilihan unit per mobil. Swap C1 tanpa perubahan C2. Pembelian $2.5M menambah satu unit, penalti pertama +10 dan berikutnya +5. Harness sementara dihapus. Uji Vite Chrome emulasi 568×320 dan 844×390 profil sementara, tsc --noEmit dan build preview lulus.

- 16 · Powertrain dan pasokan — Tiga panel program/pasokan/fasilitas dengan metrik dan aksi asli. Kontrak 2028 terkunci, in-house terbaca, pasokan terkunci sebelum L3, upgrade $8M menaikkan level satu. Uji Vite Chrome emulasi 568×320 dan 844×390, profil sementara; tsc --noEmit dan build preview lulus.

- 17 · Dyno dan Head of Powertrain — Empat slider alokasi dan progress poin, sisa jam serta bagian rekrut. Sesi terkunci sebelum rekrut, 5 jam ICE menghasilkan +2.83 poin; pelepasan ditolak di in-house dan berhasil di customer. Uji Vite Chrome emulasi 568×320 dan 844×390, profil sementara; tsc --noEmit dan build preview lulus.

- 18 · Line-up dan FP1 — Dua profil dengan grafik atribut dan panel kontrak/permintaan; tab cadangan FP1. Kedua profil dan kontrak terbuka, permintaan tampil, rookie C1 aktif lalu OFF. Uji Vite Chrome emulasi 568×320 dan 844×390, profil sementara; tsc --noEmit dan build preview lulus.

- 19 · Junior Academy — Grafik OVR, potensi, lisensi dan kapasitas; alasan larangan terbaca. Slot 4/4 penuh, usia 17 dan lisensi 39 terkunci; usia 18/lisensi 40 layak. Pinjaman CAD terjadwal dan ketiga promosi (cadangan/C1/C2) berhasil. Uji Vite Chrome emulasi 568×320 dan 844×390, profil sementara; tsc --noEmit dan build preview lulus.

- 20 · Latihan pembalap — Pencarian dan pemilih pembalap, radar enam atribut, progress XP serta program. Max QUALI_PACE, 47 XP dan Lando AUTO, 62 XP; radar diverifikasi terhadap keenam atribut, tanpa overflow. Harness sementara dihapus. Uji Vite Chrome emulasi 568×320 dan 844×390, profil sementara; tsc --noEmit dan build preview lulus.

- 21 · Scouting dan perbandingan — Pencarian, urutan skor diketahui, favorit maksimum tiga dan perbandingan lintas seri; F3 tanpa laporan tetap rentang/?, scout +1, favorit F3/F2 tampil, lepas berhasil, kandidat dipilih. Uji Vite Chrome emulasi 568×320 dan 844×390, profil sementara; tsc --noEmit dan build preview lulus.

- 22 · Negosiasi pembalap — Panel tawaran terpisah, target gaji, semua field, riwayat dan tombol kembali. Kursi C2, bonus $1.5M, klausul aktif; main F2 ditolak lisensi, reserve Alex Dunne ACCEPTED $0.3M/tahun ×2; akses kembali lulus. Uji Vite Chrome emulasi 568×320 dan 844×390, profil sementara; tsc --noEmit dan build preview lulus.

- 23 · Staf dan kru pit — Grafik OVR tiga lead dan affinity dua engineer, pemilih latihan staf, kalender tujuh hari serta fatigue/XP. Manual tujuh kontrol, Senin SPEED_DRILL tersimpan, AUTO tujuh hari, statistik 12/0/0 dan lima staf lulus. Uji Vite Chrome emulasi 568×320 dan 844×390, profil sementara; tsc --noEmit dan build preview lulus.

- 24 · Rekrutmen engineer — Pencarian nama/posisi, pilihan jenis, perbandingan tiga kandidat berbasis data publik, semua tawaran. OVR ?? tetap tersembunyi, scout +1, dua kandidat dibandingkan, car/race ditolak dana $0 dengan kebutuhan $27.5M/$10.7M. Uji Vite Chrome emulasi 568×320 dan 844×390, profil sementara; tsc --noEmit dan build preview lulus.

- 25 · Fasilitas — Pemilih delapan fasilitas, level segmented, kondisi, efek dan biaya. Upgrade level 1→2 $4M, perawatan 60→100 $0.5M, maksimum dan dana $0 terkunci serta kembali delapan fasilitas. Uji Vite Chrome emulasi 568×320 dan 844×390, profil sementara; tsc --noEmit dan build preview lulus.

- 26 · Keuangan — Ringkasan kas/cap, rincian kategori, cicilan dan opsi darurat. Kas $1M, spend $44M, headroom $171M; pinjaman $15M→$16M kas, total $16.8M/12 cicilan; investor +$25M. Uji Vite Chrome emulasi 568×320 dan 844×390, profil sementara; tsc --noEmit dan build preview lulus.

- 27 · Sponsor — Tab kontrak/agenda/market dan filter tier, trust, detail pembayaran/decal. Slot kosong lalu QuantumFlow TECHNICAL aktif dengan +$4M, QFLOW tampil, agenda ATTEND ada, reputasi 0 menghasilkan 23 locked. Sinkronisasi decal memakai aksi sign asli; visual 3D belum diperiksa. Uji Vite Chrome emulasi 568×320 dan 844×390, profil sementara; tsc --noEmit dan build preview lulus.

- 28 · Board dan regulasi — Kepercayaan/reputasi, posisi konstruktor & target, tekanan dan jumlah voting. P1 target P3, 72%/54%, satu terbuka satu diputuskan; suara YES tersimpan, dua tombol hilang dan VOTE TERCATAT. Uji Vite Chrome emulasi 568×320 dan 844×390, profil sementara; tsc --noEmit dan build preview lulus.

- 29 · Klasemen — Tab konstruktor/pembalap/trofi, semua 11 tim/22 pembalap, tiga baris tim pemain disorot. Poin fixture seperti pascarace 25 Ferrari/Leclerc dan 18 pemain mengubah urutan, seluruh grid tetap tampil. Uji Vite Chrome emulasi 568×320 dan 844×390, profil sementara; tsc --noEmit dan build preview lulus.
- 11 · Koreksi regresi Kalender — aturan CSS ronde tersembunyi; tepat satu ronde terlihat di kedua viewport, tsc dan build lulus.

- 30 · Regresi menu lengkap — Regresi Chrome Vite profil sementara 568×320 dan 844×390: Mode A FER 11 tim/22 mobil, Mode B TST 12/24; 21 menu/submenu dapat dibuka; FP1–FP3, Q1–Q3 dan race Bahrain fast-sim menampilkan hasil dan kembali HQ (44/15/12/10 poin konstruktor teratas); masuk FP1 live dan kembali via Race aktif; badge Inbox 2→1. Reload save uji tanpa pressureAndTargets, regulationVoting, pitCrewTraining memulihkan ketiganya dan mempertahankan saldo $12.345.678. Desktop 1280×720 navigasi lulus, overlay potret 390×844 terbuka dan landscape 844×390 tertutup. Bug kalender task 11 diperbaiki serta diuji ulang tepat satu ronde terlihat. tsc --noEmit dan build preview lulus. Emulasi Chrome, HP fisik belum diuji.

- 31 · Tampilan sederhana Hub (2026-12-25) — `src/ui/hubSimple.ts` dan `hubSimple.css` merapikan DOM di akhir `render()`: daftar keputusan di Beranda (`collectHubTodos`), label Indonesia, kartu pelengkap terlipat, daftar panjang dibatasi 6 baris. Tampilan lama: Panduan → Pakai tampilan lama (`f1m_hub_view_v1`). Cadangan: `scratch/hub-restore-2026-12-25/`. Emulasi 568×320, 844×390 dan 1366×768, tsc, build dan check:career lulus. HP fisik belum diuji.
- 32 · Rekrutmen, negosiasi, Pengembangan (2026-12-25): `src/ui/hubMarket.ts` menyusun kartu kandidat, layar negosiasi, dan ringkasan R&D untuk tampilan sederhana; atribut `data-*` sama dengan tampilan lama. `render()` menyimpan posisi gulir selama halaman yang dilihat sama (`viewKey`). HP fisik belum diuji.
- 33 · Peta mobil (2026-12-25): `carMap()` di `hubMarket.ts` menggantikan radar perbandingan pada tampilan sederhana; warna dan angka per komponen dari peringkat `computeGridCarComparison`.
- 34 · Gudang & Stok mesin visual (2026-12-25): `hubGarage.ts` (`garage()`, `engineStock()`) menggantikan dropdown dan ID komponen pada tampilan sederhana; harga dan lama produksi dari `quoteManufacture()`, yang juga dipakai `orderManufacture()`.
- 35 · Fasilitas visual (2026-12-25): `facilities()` di `hubGarage.ts` menampilkan level, kondisi, dan efek sekarang ke level berikutnya dari `facilityStat()` di `gameMenu.ts`.
- 36 · Foto wajah (2026-12-25): `face()` di `src/ui/faces.ts` memakai siluet polos sampai ada gambar `src/ui/faces/<id>.webp|png|jpg`; daftar id di `src/ui/faces/DAFTAR_ID.md`. Tab Staf memakai `crew()` dan `racePairs()` di `hubMarket.ts`.
