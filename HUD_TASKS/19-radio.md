# 19 · Team Radio visual dan bip

**Status: DONE**  
**Masukan:** 18 DONE. Baca index.html (#replay-pip.hidden) dan src/main.ts (renderIncidentReplayPip) untuk mengenali ruang atas yang sedang dipakai. Tidak ada izin edit replay. Lihat rujukan 16 dan 17 di indeks.  
**Prasyarat:** 01–18 DONE di indeks.  
**Indeks:** [GAME_HUD_TASKS.md](../GAME_HUD_TASKS.md)

> **PENTING — jangan buka file yang tidak diperlukan.** Ikuti aturan indeks. Satu tugas per sesi. Jika bukan NEXT atau sesi perbaikan yang ditunjuk, jangan mulai.

## Batas file

- **Boleh baca/edit** — index.html, src/style.css, src/main.ts. Hanya bagian tugas ini. Indeks dan file tugas aktif boleh diperbarui.
- **Cari terbatas** — radio-toast, displayRadioExchange, RadioExchange, playRadioBeep, tickRadio.
- **Kondisional** — 16–18 untuk pemicu dan prioritas. src/sim/teamRadio.ts hanya kontrak RadioExchange dan penghasil dialog terkait bila perlu. src/audio/f1Audio.ts hanya playRadioBeep dan status SFX bila perlu. Boleh buat src/ui/hudRadio.ts.
- **Kondisional umum** — GAME_HUD_PLAN.html hanya baca potongan referensi visual terkait jika spesifikasi belum cukup. package.json hanya baca bagian scripts bila perintah uji belum diketahui. Boleh menjalankan toolchain proyek tanpa menelusuri file dependensi. Jika ada uji HUD yang diketahui, catat path spesifik dan alasan sebelum membaca atau mengubah uji fitur ini. File baru dari tugas terdahulu hanya jika tercatat di Masukan atau serah terima untuk ID ini. [20](./20-voices.md) hanya untuk status dan Masukan setelah lulus.
- **Dilarang** — semua file lain. Termasuk dokumen desain umum, log lama, task lain tanpa rujukan, database, konten HQ/karier, fisika, AI balapan, .env, .git, dist dan node_modules. Jangan pindai proyek secara global. Jangan mengubah prototipe atau fitur lain.

## Hasil yang diminta

Gunakan event asli untuk perintah atau peringatan baru. Hindari duplikasi event lama. Strip tim, identitas, urgensi, gelombang 22 batang, pesan engineer lalu balasan setelah 1,05 dtk, atau pembalap saja. Bip mengikuti SFX. Fallback tanpa suara manusia mengikuti 5 atau 3,8 dtk. Antre/tunda saat SC, bendera kritis dan Pit, buang pesan basi. Sediakan pengait mulai, selesai dan batal untuk suara tugas 20. Jangan tambahkan tombol demo di rilis.

## Uji penerimaan

Uji dua arah, driver saja, SFX mati, masalah baru vs menetap, jeda, pesan mendesak, overlap Pit/SC/replay dan keluar layar. Pastikan timer lama tidak mengubah pesan baru, log tidak ganda. Catat kontrak event dan aturan prioritas.

## Catatan eksekusi wajib

- 19 Desember 2026 · Windows, PowerShell, Node 22.17, Vite 6.4.6 dan Chrome headless dengan profil sementara. Emulasi HP landscape 640×360 dan 932×430 serta desktop 1366×768. Tidak diuji di HP fisik atau lewat pengeras suara.
- Baca saja — HUD_TASKS/16-warnings.md dan HUD_TASKS/17-flags.md hanya serah terima 19 untuk hud-warning dan deferMessages. index.html dan src/style.css untuk struktur radio, animasi dan ruang replay. package.json bagian scripts untuk build. src/sim/teamRadio.ts untuk RadioExchange, handleCommand dan maybeEmitSpontaneous beserta cooldown. src/audio/f1Audio.ts untuk playRadioBeep dan SFX.
- Edit src/main.ts untuk antrean dan tampilan radio. Gunakan kembali strip warna tim, identitas, 22 batang dan bip. hud-warning memicu pembalap saja saat masalah muncul atau naik ke merah. Pemulihan stabil 1 detik mengaktifkan ulang peringatan. Saring pengulangan ban aus, ban salah saat basah dan sayap rusak pada keluaran dialog tanpa mengubah efek simulasi. Edit dokumentasi GAME_HUD_TASKS.md, HUD_TASKS/19-radio.md dan hanya header HUD_TASKS/20-voices.md.
- Prioritas — maksimal enam pesan, mendesak dahulu lalu urutan masuk. Perintah yang sudah berubah dan antrean berumur ≥12 detik dibuang. Pit terbuka, deferMessages saat non-GREEN dan replay terlihat membatalkan siaran aktif serta menahan pesan baru. Jeda membekukan waktu siaran. Keluar layar membatalkan dan membersihkan antrean. Satu log saat mulai. Tidak ada timeout balasan terpisah.
- npm run build (tsc && vite build) lulus, peringatan bundel >500 kB. Uji Node inline dengan Vite createServer dan Chrome DevTools Protocol di game FP1. Ekspos fungsi hanya dalam memori server uji. Klik kontrol game melalui DOM. Kondisikan suhu melalui driver uji, SC melalui dataset banner dan replay melalui kelas hidden, tanpa menyimulasikan insiden penuh.
- 640×360 — Push dengan SFX aktif, 22 batang, lebar isi 318/318 px, balasan 1.066 ms dan selesai 5.000 ms. Dua bip 1240→1660 Hz. Suhu 107°C menetap, satu pesan tanpa engineer selesai 3.817 ms dan nol bip saat SFX mati. Conserve disela suhu kritis 117°C, bip 1480→1980 Hz, balasan lama tidak muncul.
- 932×430 — jeda 1,6 detik menggeser balasan ke 2.649 ms. Buka kartu dan Pit, Push tertahan tanpa bip hingga Set. SC membatalkan sebelum balasan, Conserve tertahan hingga GREEN. Kembali ke menu saat siaran membatalkan tanpa balasan susulan. Desktop — replay 12,4 detik membuang Push, Conserve berikutnya membalas setelah 1.051 ms tanpa luapan horizontal. AnalyserNode pada osilator bip mencatat konteks running dan puncak 1. Dua pembaruan suhu kritis memberi satu start dan satu sisipan log RADIO VER.
- Perbaikan dan uji ulang — peringatan margin jarak balapan sempat memotong Push saat FP1. Batasi radio bahan bakar ke RACE, lalu Push selesai di FP1. Suhu yang melintasi ambang berulang sempat memicu banyak siaran. Uji 107→90→107°C dalam satu detik kini satu siaran. Setelah normal 1,25 detik, suhu tinggi memicu satu pesan baru. Pengukuran audio diulang pada halaman baru setelah instrumentasi ganda menyebabkan rekursi di skrip uji.
- Serah terima 20 — src/main.ts baca/edit hanya integrasi suara pada signalRadio, tickRadio dan endRadio. CustomEvent pada document bernama hud-radio-start, hud-radio-reply, hud-radio-finish dan hud-radio-cancel membawa objek detail RadioExchange yang sama. Saat engineerLine null, start langsung untuk pembalap. Baca saja src/sim/teamRadio.ts tipe RadioExchange dan src/audio/f1Audio.ts isEnabled/playRadioBeep untuk sinkronisasi SFX.

**STOP wajib.** Jika belum lulus, dokumentasikan BLOCKED di sini dan indeks. Jika lulus, ikuti prosedur penutupan indeks. Tandai DONE di sini dan indeks, ubah 20 menjadi NEXT di indeks dan header file penerus, isi Masukan lalu berhenti. Jangan mulai 20.
