# 10 · Dua kartu dengan dial menyatu

**Status: DONE**  
**Masukan:** 09 DONE. Tidak ada ketergantungan atau izin tambahan.  
**Prasyarat:** 01–09 DONE di indeks.  
**Indeks:** [GAME_HUD_TASKS.md](../GAME_HUD_TASKS.md)

> **PENTING — jangan buka file yang tidak diperlukan.** Ikuti aturan indeks. Satu tugas per sesi. Jika bukan NEXT atau sesi perbaikan yang ditunjuk, jangan mulai.

## Batas file

- **Boleh baca/edit** — index.html, src/style.css, src/main.ts. Hanya bagian tugas ini. Indeks dan file tugas aktif boleh diperbarui.
- **Cari terbatas** — drv-box-0, drv-box-1, tel-dial-svg, arc-spd, syncUI, sideDial.
- **Kondisional** — 01 untuk ruang kartu, 05 untuk lebar kontrol. Hanya jika perlu, baca kontrak RPM dan gigi di src/types.ts.
- **Kondisional umum** — GAME_HUD_PLAN.html hanya baca potongan referensi visual terkait jika spesifikasi belum cukup. package.json hanya baca bagian scripts bila perintah uji belum diketahui. Boleh menjalankan toolchain proyek tanpa menelusuri file dependensi. Jika ada uji HUD yang diketahui, catat path spesifik dan alasan sebelum membaca atau mengubah uji fitur ini. File baru dari tugas terdahulu hanya jika tercatat di Masukan atau serah terima untuk ID ini. [11](./11-quick-menu.md) hanya untuk status dan Masukan setelah lulus.
- **Dilarang** — semua file lain. Termasuk dokumen desain umum, log lama, task lain tanpa rujukan, database, konten HQ/karier, fisika, AI balapan, .env, .git, dist dan node_modules. Jangan pindai proyek secara global. Jangan mengubah prototipe atau fitur lain.

## Hasil yang diminta

Pasang dial animasi di dalam setiap kartu horizontal, simetris di dua sudut bawah. Tampilkan posisi, kode, kompon, umur ban dan fokus aktif. Pertahankan busur biru kecepatan, hijau gas, merah rem, RPM, gigi dan AERO/MOM. Dua dial aktif secara default. Tidak perlu tombol pembanding prototipe. Sisakan tempat untuk status dan ikon peringatan.

## Uji penerimaan

Bandingkan dua mobil saat akselerasi, pengereman, ganti gigi, pit, DNF, jeda dan lanjut. ID unik, tidak ada timer baru per kartu. Tombol tengah tetap bebas dan tab lama tetap dapat diakses.

## Catatan eksekusi wajib

- 19 Desember 2026 · Windows, PowerShell, Node 22.17, Chrome 159 headless (profil sementara, emulasi viewport, tanpa HP fisik).
- Baca saja — package.json bagian scripts untuk perintah build/dev dan GAME_HUD_PLAN.html bagian sideDial untuk arah dan proporsi dial.
- index.html menambah .drv-code dan .drv-life. src/main.ts memakai d.code dan sisa umur ban d.tyreLife (%) di syncUI. cornerCards/placeDial memindahkan SVG asli saat media berubah, tanpa kloning atau timer. src/style.css memasang grid cermin hingga tinggi 480px landscape. Header ringkas menyisakan ruang status, menyembunyikan nama panjang, AI, emosi dan confidence di mobile. Fokus ditandai bingkai dan kode sian. Dokumentasi di file ini, GAME_HUD_TASKS.md dan header HUD_TASKS/11-quick-menu.md.
- npm.cmd run build (tsc && vite build) lulus dengan peringatan ukuran chunk. npm.cmd run dev -- --host 127.0.0.1 untuk percobaan awal. Setelah koneksi Edge gagal, uji melalui Node stdin, Vite createServer lokal dan Chrome DevTools Protocol. Masuk FP1 3D, SEND VER/NOR, pilih tiap tab TEL/SET/TAC/PIT/TEL pada kedua kartu dan ganti viewport 568×320 → 896×414 → 1366×768 → 568×320. Hit test pusat tiap tab, panel, fokus dan lebar konten lulus. Dial 85/104 px tetap terlihat di HP, kontrol tengah 4 px di atas kartu. Desktop kembali ke TEL 106 px. Tidak ada ID kartu ganda.
- FP1 30×, 90 sampel kedua mobil. Pit keluar 80 km/j gigi 1, indikator PIT, lalu gigi 1–8, gas penuh pada 257/217 km/j, rem aktif pada 115/153 km/j. Warna busur biru/hijau/merah sesuai. Jeda 550 ms stabil 305/312 km/j dan 12254/9132 RPM, berubah lagi setelah lanjut. Uji tambahan dengan injeksi sementara dalam memori Vite pada src/main.ts saja — DNF bergantian menghasilkan NC/OUT, RPM dan gigi kosong serta ketiga offset 100, mobil lain tetap aktif. Kondisi MOM dipaksakan pada mobil kedua, dial pertama AERO dan kedua MOM. Tanpa perubahan data tersimpan atau file uji.
- Tidak ada bug baru teramati dalam cakupan. Header desktop saat pit lebih lebar dari area 286 px (300/305 px), sama setelah dua span baru dilepas di DOM uji. Tata letak desktop lama dibiarkan.
- Serah terima 11 — baca/edit khusus menu kartu di index.html (.drv-body, .drv-tabs), src/style.css (.race-stage .drv-card, .drv-body) dan src/main.ts (activeDrvTabs, syncUI, handler .drv-tab-btn). Pertahankan cornerCards/placeDial dan satu .tel-dial-wrap per kartu agar kedua dial tetap hidup.

**STOP wajib.** Jika belum lulus, dokumentasikan BLOCKED di sini dan indeks. Jika lulus, ikuti prosedur penutupan indeks. Tandai DONE di sini dan indeks, ubah 11 menjadi NEXT di indeks dan header file penerus, isi Masukan lalu berhenti. Jangan mulai 11.
