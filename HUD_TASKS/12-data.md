# 12 · Telemetri Data

**Status: DONE**  
**Masukan:** 11 DONE. Baca/edit hanya telemetri Data di index.html (#d0-pane-tel, #d1-pane-tel), src/style.css (.tel-grid, .drv-panes), src/main.ts (syncUI bagian TEL). Pertahankan quickTabs, placeDial dan satu .tel-dial-wrap per kartu agar dial hidup saat Data tertutup.  
**Prasyarat:** 01–11 DONE di indeks.  
**Indeks:** [GAME_HUD_TASKS.md](../GAME_HUD_TASKS.md)

> **PENTING — jangan buka file yang tidak diperlukan.** Ikuti aturan indeks. Satu tugas per sesi. Jika bukan NEXT atau sesi perbaikan yang ditunjuk, jangan mulai.

## Batas file

- **Boleh baca/edit** — index.html, src/style.css, src/main.ts. Hanya bagian tugas ini. Indeks dan file tugas aktif boleh diperbarui.
- **Cari terbatas** — syncUI bagian TEL, tel-dial-wrap, dataMenu, currentLap.
- **Kondisional** — 10–11 untuk dial dan tab. src/types.ts hanya definisi telemetri yang hilang.
- **Kondisional umum** — GAME_HUD_PLAN.html hanya baca potongan referensi visual terkait jika spesifikasi belum cukup. package.json hanya baca bagian scripts bila perintah uji belum diketahui. Boleh menjalankan toolchain proyek tanpa menelusuri file dependensi. Jika ada uji HUD yang diketahui, catat path spesifik dan alasan sebelum membaca atau mengubah uji fitur ini. File baru dari tugas terdahulu hanya jika tercatat di Masukan atau serah terima untuk ID ini. [13](./13-set.md) hanya untuk status dan Masukan setelah lulus.
- **Dilarang** — semua file lain. Termasuk dokumen desain umum, log lama, task lain tanpa rujukan, database, konten HQ/karier, fisika, AI balapan, .env, .git, dist dan node_modules. Jangan pindai proyek secara global. Jangan mengubah prototipe atau fitur lain.

## Hasil yang diminta

Pertahankan dial detail, kecepatan, RPM, gear, gas/rem, AERO/MOM, waktu lap berjalan/terakhir, S1–S3 dengan penanda sektor aktif dan catatan terbaik, kompon, sisa ban, suhu, fuel dan ERS. Kompres menjadi indikator dan angka. Gunakan data kedua mobil secara terpisah.

## Uji penerimaan

Bandingkan nilai dengan HUD sumber, termasuk pergantian sektor dan lap, PB/FL, jeda, pit dan DNF. Tanpa ID duplikat atau animasi ganda.

## Catatan eksekusi wajib

- Tanggal dan lingkungan — 19 Desember 2026, Windows, PowerShell, Node 22.17.0, Vite 6.4.6, Chrome headless dengan profil sementara. Emulasi landscape 667×375 dan 915×412, desktop 1440×900. Tanpa HP fisik.
- Path kondisional, simbol, alasan dan hak akses — package.json, scripts, baca saja untuk menentukan build dan uji.
- Perubahan dan file aktual — index.html menambahkan kompon dan ERS di kedua panel TEL. src/style.css menata LAP/LAST dan S1–S3 sejajar pada mobile, dengan tanda aktif, PB/FL dan strip sumber daya. src/main.ts mengisi data tiap mobil di syncUI TEL dan menonaktifkan busur kecepatan serta AERO/MOM saat DNF. Dial, quickTabs dan placeDial tetap dipakai. Administrasi di GAME_HUD_TASKS.md, HUD_TASKS/12-data.md dan header HUD_TASKS/13-set.md.
- Perintah — npm.cmd run build (tsc && vite build) lulus sebelum dan sesudah perbaikan, dengan peringatan ukuran chunk. Server CLI lokal tidak terjangkau dari Chrome sehingga uji memakai node lewat stdin, Vite createServer di 127.0.0.1:5194 dan Chrome --headless=new lewat CDP.
- Game FP1 — ENTER FP1 IN 3D, SEND VER dan NOR, pilih 30×, buka kartu → Data. Kedua sektor aktif berpindah S1 → S2 → S3 → S1, LAST VER 1:42.00 pb-green dan NOR 1:39.00 fl-purple. Jeda 900 ms mempertahankan nilai. Dial kartu tertutup tetap berubah. Pindah ukuran dan buka Data NOR. Tinggi panel terpakai/tersedia 90/90 px di kedua HP dan 118/118 px di desktop tanpa overflow. Dua dial, tidak ada ID duplikat atau animasi ganda teramati.
- Bug dan uji ulang — simulasi DNF NOR hanya di input tampilan TEL lewat transform Vite sementara saat game berjalan, tanpa mengubah simulasi balapan. Sebelum perbaikan offset kecepatan 41.2 meski OUT. Sesudahnya OUT/DNF, tanpa sektor aktif, ketiga offset 100.0, AERO nonaktif, VER tetap berjalan. DNF alami tidak diuji. Matikan injeksi, BOX VER → VER PITTING → kecepatan 0. Pemeriksaan dalam memori pada 228 pembaruan per mobil menemukan nol selisih terhadap sumber TEL untuk kecepatan, RPM, gear, waktu lap, sektor aktif dan waktunya, kompon, sisa ban, suhu, fuel dan ERS. Tidak ada skrip uji tersimpan.
- Serah terima 13 — tidak ada izin tambahan. Pertahankan satu dial per kartu dan pisahkan indikator Set dari Data.

**STOP wajib.** Jika belum lulus, dokumentasikan BLOCKED di sini dan indeks. Jika lulus, ikuti prosedur penutupan indeks. Tandai DONE di sini dan indeks, ubah 13 menjadi NEXT di indeks dan header file penerus, isi Masukan lalu berhenti. Jangan mulai 13.
