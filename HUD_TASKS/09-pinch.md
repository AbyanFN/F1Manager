# 09 · Zoom dua jari

**Status: DONE**  
**Masukan:** 08 DONE. `index.html` 242–245: `.cam-pill-bar` kini hanya berisi kontrol zoom lama `#zoom-in-btn` dan `#zoom-out-btn` (6 `.cam-btn` + `.cam-sep` sudah dihapus); listener klik lama di `src/main.ts` 4049–4050 (`sceneCtrl.zoomBy(±0.7)`). CSS terkait: `.cam-pill-bar` `src/style.css` 701–706, `.zoom-btn` 739–751, mobile 6303–6310 & 6448. Kamera sekarang berupa dropdown di bar atas: markup `#cam-pick` / `#cam-cur-btn` / `#cam-cur-label` / `#cam-menu` (`index.html` 191–199, opsi `.cam-opt[data-cam]`), style `src/style.css` 520–613 & 6317–6351, logika `src/main.ts` 3958–4050 (`activeRaceCam`, `CAMERA_LABELS`, `syncCameraUi`, `setCameraMenuOpen`, `applyRaceCamera`, `chooseRaceCamera`; call site 4065, 4607, 4945, 4977, 5013). Alasan: 09 menghapus kontrol zoom lama bersamaan dengan gestur pinch dan tidak boleh mengembalikan `.cam-btn` atau menambah zoom ke dropdown kamera. Izin baca/edit 09 mengikuti Batas file 09 (`index.html`, `src/style.css`, `src/main.ts`); jangan ubah helper/dropdown kamera kecuali diperlukan untuk 09.  
**Prasyarat:** 01–08 DONE di indeks.  
**Indeks:** [GAME_HUD_TASKS.md](../GAME_HUD_TASKS.md)

> **PENTING — jangan buka file yang tidak diperlukan.** Ikuti aturan indeks. Satu tugas per sesi. Jika bukan NEXT atau sesi perbaikan yang ditunjuk, jangan mulai.

## Batas file

- **Boleh baca/edit** — index.html, src/style.css, src/main.ts. Hanya bagian tugas ini. Indeks dan file tugas aktif boleh diperbarui.
- **Cari terbatas** — zoomBy, zoom-in-btn, zoom-out-btn, Camera presets & Zoom, fingers().
- **Kondisional** — 08 untuk pemicu preset. src/scene/raceScene.ts hanya bagian input kamera dan zoom jika pengendali ada di sana. Jangan mengubah fisika.
- **Kondisional umum** — GAME_HUD_PLAN.html hanya baca potongan referensi visual terkait jika spesifikasi belum cukup. package.json hanya baca bagian scripts bila perintah uji belum diketahui. Boleh menjalankan toolchain proyek tanpa menelusuri file dependensi. Jika ada uji HUD yang diketahui, catat path spesifik dan alasan sebelum membaca atau mengubah uji fitur ini. File baru dari tugas terdahulu hanya jika tercatat di Masukan atau serah terima untuk ID ini. [10](./10-cards.md) hanya untuk status dan Masukan setelah lulus.
- **Dilarang** — semua file lain. Termasuk dokumen desain umum, log lama, task lain tanpa rujukan, database, konten HQ/karier, fisika, AI balapan, .env, .git, dist dan node_modules. Jangan pindai proyek secara global. Jangan mengubah prototipe atau fitur lain.

## Hasil yang diminta

Pasang pinch di permukaan lintasan, gunakan zoom kamera 3D yang ada beserta batasnya. Hapus tombol −/+ HUD dan binding usangnya. Pertahankan orbit Top satu jari, roda mouse dan penanganan gesture yang ada. Jangan skalakan seluruh HUD atau menyalin transform ilustrasi.

## Uji penerimaan

Uji renggang/rapat pada perangkat multitouch atau emulasi dua pointer, rotasi, pointercancel, pergantian kamera dan sentuh panel. Cek HUD tidak berubah ukuran. Catat perangkat fisik atau emulator dengan jelas.

## Catatan eksekusi wajib

- 2026-12-19 — Windows, Node 22.17.0, Chrome headless profil sementara, emulasi sentuh CDP di game FP1 Bahrain 3D. Tanpa perangkat fisik.
- Path kondisional — `package.json` bagian scripts (baca untuk menentukan perintah uji), `src/scene/raceScene.ts` bagian input kamera dan zoom saja (`zoomBy`, handler gestur, preset dan batas zoom, baca/edit untuk integrasi pinch karena main.ts memanggil pengendali scene).
- Perubahan — hapus bar dan tombol ± di `index.html`, aturan terkait di `src/style.css` serta listener klik di `src/main.ts`. Di `src/scene/raceScene.ts` gunakan pinch canvas dan `applyZoom` yang ada (0,45–3), sinkronkan jarak saat kontak berakhir, pakai batas lensa TV untuk T-Cam. Dokumentasi di file ini, indeks dan header 10.
- `npm.cmd run build` (tsc + Vite) lulus termasuk setelah revisi akhir, peringatan ukuran chunk >500 kB. `npm.cmd run dev -- --host 127.0.0.1 --port 5194 --strictPort` lalu Enter FP1 in 3D. CDP Input.dispatchTouchEvent di Top, 740×360 dan 932×430, jarak 100→300→100 px memberi zoomScale 1→0,568→1. Skala viewport tetap 1, tombol kamera 78×22 dan minimap 86×64 sebelum/sesudah. Ulang setelah rotasi emulasi 932×430→430×932→932×430 lulus.
- Uji regresi — geser satu jari 60 px di Top mengubah yaw −0,42. Ganti preset via dropdown mereset zoom ke 1. Pinch terdeteksi di TV, Heli, Chase dan T-Cam. Panel Paddock menutupi lintasan, pinch pada panel tidak mencatat pointer kamera dan zoom tetap 1. Desktop 1366×768 roda −120 menghasilkan 1→0,9352.
- Bug dan uji ulang — T-Cam semula mengabaikan zoom, kini FOV 53,81°→38,76° saat direnggangkan. Risiko lompatan saat tiga kontak menjadi dua diperbaiki di `onPointerUp`. Uji ulang jarak baru 120→130 px menghasilkan 1→0,9784. touchCancel memicu pointercancel, peta pointer kosong dan jarak 0. Gestur berikutnya berfungsi. Tidak ada penghambat teramati.
- Serah terima 10 — tidak ada ketergantungan atau izin tambahan.

**STOP wajib.** Jika belum lulus, dokumentasikan BLOCKED di sini dan indeks. Jika lulus, ikuti prosedur penutupan indeks. Tandai DONE di sini dan indeks, ubah 10 menjadi NEXT di indeks dan header file penerus, isi Masukan lalu berhenti. Jangan mulai 10.
