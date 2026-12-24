# 16 · Peringatan di kartu

**Status: DONE**  
**Masukan:** 15 DONE. Tidak ada izin tambahan dari 15. Lihat serah terima 13 untuk 16 di HUD_TASKS/13-set.md terkait sumber dan ambang Set.  
**Prasyarat:** 01–15 DONE di indeks.  
**Indeks:** [GAME_HUD_TASKS.md](../GAME_HUD_TASKS.md)

> **PENTING — jangan buka file yang tidak diperlukan.** Ikuti aturan indeks. Satu tugas per sesi. Jika bukan NEXT atau sesi perbaikan yang ditunjuk, jangan mulai.

## Batas file

- **Boleh baca/edit** — index.html, src/style.css, src/main.ts. Hanya bagian tugas ini. Indeks dan file tugas aktif boleh diperbarui.
- **Cari terbatas** — syncUI bagian SET, drv-box-, checkAlerts, alarms.
- **Kondisional** — 10, 13 dan 14 jika menyentuh slot kartu. src/ui/hudResources.ts hanya bila tercatat oleh 13.
- **Kondisional umum** — GAME_HUD_PLAN.html hanya baca potongan referensi visual terkait jika spesifikasi belum cukup. package.json hanya baca bagian scripts bila perintah uji belum diketahui. Boleh menjalankan toolchain proyek tanpa menelusuri file dependensi. Jika ada uji HUD yang diketahui, catat path spesifik dan alasan sebelum membaca atau mengubah uji fitur ini. File baru dari tugas terdahulu hanya jika tercatat di Masukan atau serah terima untuk ID ini. [17](./17-flags.md) hanya untuk status dan Masukan setelah lulus.
- **Dilarang** — semua file lain. Termasuk dokumen desain umum, log lama, task lain tanpa rujukan, database, konten HQ/karier, fisika, AI balapan, .env, .git, dist dan node_modules. Jangan pindai proyek secara global. Jangan mengubah prototipe atau fitur lain.

## Hasil yang diminta

Ikon saja untuk termometer ≥102°C, merah ≥110°C, pompa saat margin lap negatif, baterai saat ERS <30%. Pakai nilai dan pembulatan Set. Tampilkan hanya masalah aktif, bisa tiga bersamaan, hapus saat pulih. Sediakan label aksesibel. Keluarkan sinyal transisi untuk radio tanpa menambah timer per frame.

## Uji penerimaan

Uji 101/102/109/110°C, delta −0,1/0/+0,1 lap, ERS 29/30/31%, kombinasi tiga masalah, pemulihan dan isolasi dua kartu. Pastikan ikon tidak menutupi dial, panel atau tombol.

## Catatan eksekusi wajib

- 19 Desember 2026 — Windows, PowerShell, Node 22.17.0, Chrome Headless 159. Emulasi sentuh landscape 568×320 dan 915×412, desktop 1440×900 dengan mouse. Tanpa perangkat fisik.
- Baca terbatas catatan serah terima HUD_TASKS/13-set.md (syncUI SET, ambang dan pembulatan), HUD_TASKS/10-cards.md (placeDial, .tel-dial-wrap) dan HUD_TASKS/14-tactics.md (pemisahan panel) untuk slot kartu.
- index.html (#drv-warnings), src/style.css (.drv-warnings) dan src/main.ts (cardWarnings, updateWarning, syncUI SET) — tiga SVG berlabel di bawah header mobile. Ambang memakai nilai mentah Set, label memakai teks angka Set. Sinyal saat level berubah tanpa timer. Administrasi di sini, GAME_HUD_TASKS.md dan HUD_TASKS/17-flags.md.
- npm.cmd run build (tsc && vite build) lulus, peringatan chunk >500 kB. Port sandbox 5186 tidak terjangkau. Jalankan npm.cmd run dev -- --host 127.0.0.1 --port 5187 --strictPort di luar sandbox. Node lewat Chrome DevTools Protocol membuka race-stage game lokal dengan Hub disembunyikan. Akses sementara di memori untuk mengatur drivers, physics.getCar, carLaps dan hasCrossedLaunchSf lalu memanggil syncUI berulang.
- Ketiga ukuran lulus untuk urutan (°C, margin lap, ERS %) (101,+0.1,31), (102,0,30), (109,−0.1,29), (110,−0.1,29), (109.9,−0.01,29.9), (101.9,0,30). Termometer kuning mulai 102, merah mulai 110, pompa hanya saat negatif, baterai di bawah 30. Label sesuai Set. Delapan transisi per urutan termasuk pemulihan, tanpa duplikat. Kartu kedua tetap normal, lalu diuji sendiri dan bersamaan dengan tiga masalah per kartu.
- Pada kedua HP, sentuh area ikon → Set → Data → tutup pada tiap kartu. SVG 20×20 di dalam kartu, tanpa irisan dengan dial, header, AERO, PIT tengah, panel dan tab. Sentuhan mencapai .drv-trigger. Satu dial per kartu. Desktop ikon tersembunyi, klik SET dan TEL di kedua kartu. Tidak ada bug teramati dalam cakupan uji.
- Serah terima 17 — tidak ada izin tambahan.
- Serah terima 19 — src/main.ts, baca updateWarning dan edit hanya sambungan listener radio untuk CustomEvent hud-warning yang merambat ke document. detail memuat driver (0/1), resource (tyre/fuel/ers), previous dan level (amber/red atau string kosong saat normal). Gunakan transisi ini agar radio tidak berulang setiap frame.

**STOP wajib.** Jika belum lulus, dokumentasikan BLOCKED di sini dan indeks. Jika lulus, ikuti prosedur penutupan indeks. Tandai DONE di sini dan indeks, ubah 17 menjadi NEXT di indeks dan header file penerus, isi Masukan lalu berhenti. Jangan mulai 17.
