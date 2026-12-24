# 18 · Replay insiden mini

**Status: DONE**  
**Masukan:** 17 DONE. Baca src/main.ts (renderFlagBanner) dan index.html (#flag-banner) untuk menunda replay yang bertabrakan saat dataset.deferMessages === 'true'. dataset.flag memuat RaceFlag. Tidak ada izin edit tambahan.  
**Prasyarat:** 01–17 DONE di indeks.  
**Indeks:** [GAME_HUD_TASKS.md](../GAME_HUD_TASKS.md)

> **PENTING — jangan buka file yang tidak diperlukan.** Ikuti aturan indeks. Satu tugas per sesi. Jika bukan NEXT atau sesi perbaikan yang ditunjuk, jangan mulai.

## Batas file

- **Boleh baca/edit** — index.html, src/style.css, src/main.ts. Hanya bagian tugas ini. Indeks dan file tugas aktif boleh diperbarui.
- **Cari terbatas** — renderIncidentReplayPip, replay-pip, rp-close-btn.
- **Kondisional** — 15 dan 17 untuk prioritas. src/scene/raceScene.ts hanya bila fungsi tampilan replay yang dipanggil langsung memang ada di sana.
- **Kondisional umum** — GAME_HUD_PLAN.html hanya baca potongan referensi visual terkait jika spesifikasi belum cukup. package.json hanya baca bagian scripts bila perintah uji belum diketahui. Boleh menjalankan toolchain proyek tanpa menelusuri file dependensi. Jika ada uji HUD yang diketahui, catat path spesifik dan alasan sebelum membaca atau mengubah uji fitur ini. File baru dari tugas terdahulu hanya jika tercatat di Masukan atau serah terima untuk ID ini. [19](./19-radio.md) hanya untuk status dan Masukan setelah lulus.
- **Dilarang** — semua file lain. Termasuk dokumen desain umum, log lama, task lain tanpa rujukan, database, konten HQ/karier, fisika, AI balapan, .env, .git, dist dan node_modules. Jangan pindai proyek secara global. Jangan mengubah prototipe atau fitur lain.

## Hasil yang diminta

Rapikan jendela replay yang sudah ada. Pertahankan jeda muncul, slow motion dan label waktu benturan. Tutup manual, sembunyikan saat prioritas tinggi atau panel pit terbuka, jangan putar ulang insiden usang. Tidak ada perubahan fisika tabrakan.

## Uji penerimaan

Uji satu insiden, dua insiden berdekatan, tutup, buka Pit, SC serta keluar dari layar. Pastikan satu replay dan pembersihan render/timer.

## Catatan eksekusi wajib

- Tanggal dan lingkungan — 19 Desember 2026, Windows, Node 22.17.0, Chrome headless via CDP, profil sementara. Emulasi viewport dan sentuhan, tanpa HP fisik.
- Path kondisional, simbol, alasan dan hak akses — package.json (scripts, baca untuk perintah uji). src/scene/raceScene.ts (getReplayStatus, stopIncidentReplay dan siklus render PiP yang dipanggil langsung, baca/edit hanya replay).
- Perubahan dan file aktual — index.html dan src/style.css untuk tombol tutup berlabel dan PiP landscape ringkas. src/main.ts untuk prioritas bendera, Pit, keluar layar. src/scene/raceScene.ts untuk satu klip terbaru, penundaan dan pembersihan. Dokumentasi di file ini, GAME_HUD_TASKS.md dan header HUD_TASKS/19-radio.md.
- Perintah — npm.cmd run dev -- --host 127.0.0.1 --port 5191 --strictPort. Node/CDP menjalankan game 3D FP1 dengan akses sementara di main.ts ke qaCrashTest, rules.triggerFlag, syncUI dan sceneCtrl. Akses dilepas sebelum npm.cmd run build (tsc dan Vite lulus, 59 modul, peringatan chunk >500 kB).
- 568×320 — GREEN, SPIN_360 tunggal, PiP 187 px, T-3.0s → IMPACT (60%) → T+0.2s → tersembunyi dan progres nol. Jeda 2,2 detik dan laju 9,5 frame/detik dari rekaman 15 Hz dipertahankan. SPIN_360 lalu LOCKUP_WIDE selang 400 ms, masih tersembunyi setelah 1,2 detik, hanya klip kedua muncul. Tutup via klik dan uji ulang sentuh CDP di (358,58) menghasilkan active=false dan progres nol. Buka kartu lalu Pit saat klip lain aktif, PiP hilang dan tetap tertutup setelah panel ditutup.
- 915×412 — SC sebelum tampil menahan progres nol, GREEN singkat setelah klip siap membuka PiP 238 px. SC saat berjalan menghentikannya. Tahan SC hingga kedaluwarsa lalu GREEN, tidak muncul lagi. Keluar ke Hub saat aktif dan kembali, progres nol. Desktop 1366×768 — PiP 236 px, Pit menghentikan klip. Keluar ke Hub saat jeda lalu kembali dan tunggu 3 detik, tetap tersembunyi.
- Bug dan uji ulang — sebelumnya render tersembunyi masih memajukan kursor dan jeda bisa tersisa saat render dijeda. Sekarang klip siap menunggu maksimal 2,2 detik tambahan, klip terputus dibuang. stopIncidentReplay menolkan timer, kursor dan sisa rekaman serta menyembunyikan viewport. Uji di atas lulus tanpa bug teramati dalam cakupan.
- Serah terima 19 — baca index.html (#replay-pip.hidden) dan src/main.ts (renderIncidentReplayPip) untuk mengenali ruang atas yang sedang dipakai. Tidak ada izin edit replay.

**STOP wajib.** Jika belum lulus, dokumentasikan BLOCKED di sini dan indeks. Jika lulus, ikuti prosedur penutupan indeks. Tandai DONE di sini dan indeks, ubah 19 menjadi NEXT di indeks dan header file penerus, isi Masukan lalu berhenti. Jangan mulai 19.
