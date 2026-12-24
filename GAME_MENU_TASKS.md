# Game Menu mobile · 30/30 DONE

**SELESAI**

## Instruksi untuk agen pelaksana

1. Saat ditugaskan menjalankan antrean ini, mulai dari NEXT, kerjakan satu fitur pada satu waktu lalu otomatis lanjut sampai akhir dalam sesi yang sama. Jangan minta konfirmasi rutin. Baca hanya aturan ini dan file aktif. Fokus integrasi tampilan prototype ke game mobile landscape. Cek yang sudah tersedia, pertahankan fungsi lama dan desktop. Jangan mengulang fitur yang sudah lolos uji. Antrean HUD terpisah.
2. Baca cuplikan simbol pada daftar Baca/Edit dan Masukan saja, seperlunya. Edit hanya lingkup task aktif. Jangan memuat bundle HTML, seluruh source, log panjang, riwayat chat atau task lain. Gunakan pencarian terbatas per path. R = baca, RW = baca dan edit.
3. Jika membutuhkan file tambahan, isi kolom File tambahan sebelum membukanya dengan path tepat, simbol, alasan dan R/RW. File baru harus dicatat sebelum dibuat. Jangan memperluas lingkup fitur. Untuk kode yang dipakai lagi, teruskan path dan izin minimum ke Masukan task tujuan.
4. Uji pada profil sementara, landscape 568×320 dan 844×390. Gunakan `node node_modules/typescript/bin/tsc --noEmit` dan uji game asli lewat Vite. Bila preview terpengaruh, jalankan `node career-preview/build.mjs`. GameMenu.html dan CareerPreview.html hanya output build, jangan diedit manual. Bedakan browser emulasi dan HP fisik.
5. Izin administrasi tiap task mencakup indeks ini, file aktif, tambahan baris di [GAME_MENU.md](GAME_MENU.md) dan hanya status/Masukan file penerus. Jika belum lolos, catat BLOCKED beserta alasan di indeks dan task. Perbaiki dan uji ulang. Jika ada kendala nyata, simpan alasannya, tetapkan satu task independen sebagai NEXT dan lanjutkan. Kembali ke BLOCKED sebelum verifikasi akhir. Jangan tandai DONE tanpa bukti.
6. Jika lulus, isi bukti uji, perubahan, file baru dan serah terima. Tambahkan satu entri dokumentasi, tandai **DONE** di kedua tempat. Ubah satu penerus WAITING → **NEXT** di file dan indeks, perbarui tautan atas dan jumlah DONE. Cek konsistensi dan langsung jalankan NEXT. Berhenti hanya saat semua DONE atau seluruh pekerjaan yang tersisa benar-benar terblokir. Setelah semuanya lulus, ubah header ke SELESAI tanpa NEXT.

## Indeks

| ID | Fitur | Status |
|---|---|---|
| 01 | [Notifikasi sesi aktif](MENU_TASKS/01-alerts.md) | DONE |
| 02 | [Navigasi menu landscape](MENU_TASKS/02-dock.md) | DONE |
| 03 | [Layar awal dan masuk](MENU_TASKS/03-login.md) | DONE |
| 04 | [Pilihan mode karier](MENU_TASKS/04-mode.md) | DONE |
| 05 | [Pilih dan edit tim](MENU_TASKS/05-team.md) | DONE |
| 06 | [Buat tim sendiri](MENU_TASKS/06-custom.md) | DONE |
| 07 | [Profil principal dan konfirmasi](MENU_TASKS/07-principal.md) | DONE |
| 08 | [Dashboard Home](MENU_TASKS/08-home.md) | DONE |
| 09 | [Persiapan weekend](MENU_TASKS/09-weekend.md) | DONE |
| 10 | [Inbox](MENU_TASKS/10-inbox.md) | DONE |
| 11 | [Kalender dan sirkuit](MENU_TASKS/11-calendar.md) | DONE |
| 12 | [Development](MENU_TASKS/12-development.md) | DONE |
| 13 | [Pusat R&D](MENU_TASKS/13-research.md) | DONE |
| 14 | [Warehouse & fitting](MENU_TASKS/14-warehouse.md) | DONE |
| 15 | [Power Unit Pool](MENU_TASKS/15-units.md) | DONE |
| 16 | [Powertrain dan pasokan](MENU_TASKS/16-power.md) | DONE |
| 17 | [Dyno dan Head of Powertrain](MENU_TASKS/17-dyno.md) | DONE |
| 18 | [Line-up dan FP1](MENU_TASKS/18-drivers.md) | DONE |
| 19 | [Junior Academy](MENU_TASKS/19-academy.md) | DONE |
| 20 | [Latihan pembalap](MENU_TASKS/20-training.md) | DONE |
| 21 | [Scouting dan perbandingan](MENU_TASKS/21-scouting.md) | DONE |
| 22 | [Negosiasi pembalap](MENU_TASKS/22-negotiation.md) | DONE |
| 23 | [Staf dan kru pit](MENU_TASKS/23-staff.md) | DONE |
| 24 | [Rekrutmen engineer](MENU_TASKS/24-hiring.md) | DONE |
| 25 | [Fasilitas](MENU_TASKS/25-facilities.md) | DONE |
| 26 | [Keuangan](MENU_TASKS/26-finance.md) | DONE |
| 27 | [Sponsor](MENU_TASKS/27-sponsors.md) | DONE |
| 28 | [Board dan regulasi](MENU_TASKS/28-board.md) | DONE |
| 29 | [Klasemen](MENU_TASKS/29-standings.md) | DONE |
| 30 | [Regresi menu lengkap](MENU_TASKS/30-integration.md) | DONE |






