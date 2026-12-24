# 17 · Prioritas bendera dan start

**Status: DONE**  
**Masukan:** 16 DONE. Tidak ada izin tambahan.  
**Prasyarat:** 01–16 DONE di indeks.  
**Indeks:** [GAME_HUD_TASKS.md](../GAME_HUD_TASKS.md)

> **PENTING — jangan buka file yang tidak diperlukan.** Ikuti aturan indeks. Satu tugas per sesi. Jika bukan NEXT atau sesi perbaikan yang ditunjuk, jangan mulai.

## Batas file

- **Boleh baca/edit** — index.html, src/style.css, src/main.ts. Hanya bagian tugas ini. Indeks dan file tugas aktif boleh diperbarui.
- **Cari terbatas** — renderFlagBanner, flag-banner, flag-label, lampu start, prioritas saat layar ramai.
- **Kondisional** — 01, 02, 06, 15 hanya jika perlu koordinasi posisi. Jangan membuka kontrol balapan selain pengikat HUD.
- **Kondisional umum** — GAME_HUD_PLAN.html hanya baca potongan referensi visual terkait jika spesifikasi belum cukup. package.json hanya baca bagian scripts bila perintah uji belum diketahui. Boleh menjalankan toolchain proyek tanpa menelusuri file dependensi. Jika ada uji HUD yang diketahui, catat path spesifik dan alasan sebelum membaca atau mengubah uji fitur ini. File baru dari tugas terdahulu hanya jika tercatat di Masukan atau serah terima untuk ID ini. [18](./18-replay.md) hanya untuk status dan Masukan setelah lulus.
- **Dilarang** — semua file lain. Termasuk dokumen desain umum, log lama, task lain tanpa rujukan, database, konten HQ/karier, fisika, AI balapan, .env, .git, dist dan node_modules. Jangan pindai proyek secara global. Jangan mengubah prototipe atau fitur lain.

## Hasil yang diminta

Alokasikan slot prioritas layar atas untuk lampu start, bendera merah dan progres kembali, SC dengan estimasi, kuning dan hijau. Pertahankan logika balapan. Sediakan status untuk menunda pesan radio dan replay yang bertabrakan. Jangan menutupi perintah pit.

## Uji penerimaan

Uji start, hijau, kuning, SC, merah dan restart dengan panel terbuka. Peralihan membersihkan pesan usang dan menjaga keterbacaan pada layar pendek.

## Catatan eksekusi wajib

- 19 Desember 2026 — Windows, PowerShell, Node 22.17.0, Vite 6.4.6, Chrome headless profil sementara. Emulasi HP landscape 568×320 dan 896×414, desktop 1366×768. Tanpa HP fisik.
- Path kondisional — package.json, baca scripts saja untuk perintah uji. HUD_TASKS/01-layout.md dan HUD_TASKS/15-pit.md, baca hanya serah terima terkait posisi slot HUD dan panel pit untuk koordinasi ruang.
- Edit src/main.ts (renderFlagBanner, PANEL_FLAG_TEXT, urutan render HUD), src/style.css (slot atas, lampu dan mode panel), index.html (progres dan SKIP). Progres merah menggantikan banner di HP. Desktop mempertahankan dua baris. Status penundaan aktif di luar GREEN. Logika balapan tetap. Administrasi GAME_HUD_TASKS.md, file ini dan hanya Status/Masukan HUD_TASKS/18-replay.md.
- npm.cmd run build (tsc && vite build) lulus, exit 0, peringatan chunk >500 kB. npm.cmd run dev -- --host 127.0.0.1 --port 5187 --strictPort untuk cek awal, lalu node via stdin dengan Vite createServer lokal port 5191 dan Chrome CDP. Race → Sim Session → Proceed hingga balapan → PIT saat start. Pada kedua HP, game asli menampilkan biru, 1–5 lampu merah, lalu GREEN dengan lampu tersembunyi. Pindah pembalap lewat tombol panel.
- Uji transisi memakai plugin Vite sementara di memori yang menyuntikkan input hanya ke renderFlagBanner di game. 19 kondisi per konfigurasi mencakup start, hijau, kuning, VSC/ending, SC keluar/estimasi/menunggu/bersih/masuk, merah kembali 5/22 lalu 22/22, timer ditahan, hitung mundur, servis, restart, hijau dan finis. Insiden dan restart memakai input terkontrol, bukan insiden alami. Lulus pada kedua HP tanpa panel dan dengan PIT kiri/kanan, serta desktop tanpa panel dan PIT kiri. Cek ukuran dan potongan teks, irisan panel HP, hit-test BOX dan SKIP tanpa mengirim perintah, lampu, progres, ETA, penghapusan pesan dan status penundaan.
- Temuan awal di 568×320 — banner start menjorok sekitar 30px ke panel. Mode ringkas saat panel terbuka membatasi lebar maksimum terukur ke 88,1px dan 92,3px di kedua HP. Perbaikan pembulatan SC menghasilkan 2m 00s untuk 119,8s. Skrip uji semula memilih panel tersembunyi sesudah pindah mobil. Setelah memilih panel terlihat, uji ulang kedua sisi lulus 76/76 tanpa benturan teramati.
- Serah terima 18 dan 19 — baca src/main.ts fungsi renderFlagBanner dan index.html #flag-banner untuk status slot. Baca dataset.flag (RaceFlag) dan dataset.deferMessages ('true' selama selain GREEN) sebelum menampilkan replay atau radio yang bertabrakan. Tidak ada izin edit tambahan.

**STOP wajib.** Jika belum lulus, dokumentasikan BLOCKED di sini dan indeks. Jika lulus, ikuti prosedur penutupan indeks. Tandai DONE di sini dan indeks, ubah 18 menjadi NEXT di indeks dan header file penerus, isi Masukan lalu berhenti. Jangan mulai 18.
