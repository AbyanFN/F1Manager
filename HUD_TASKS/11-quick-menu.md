# 11 · Menu kartu satu baris

**Status: DONE**  
**Masukan:** 10 DONE. Baca/edit khusus menu kartu di index.html (.drv-body, .drv-tabs), src/style.css (.race-stage .drv-card, .drv-body) dan src/main.ts (activeDrvTabs, syncUI, handler .drv-tab-btn). Pertahankan cornerCards/placeDial dan satu .tel-dial-wrap per kartu agar dial tetap aktif saat tab berganti.  
**Prasyarat:** 01–10 DONE di indeks.  
**Indeks:** [GAME_HUD_TASKS.md](../GAME_HUD_TASKS.md)

> **PENTING — jangan buka file yang tidak diperlukan.** Ikuti aturan indeks. Satu tugas per sesi. Jika bukan NEXT atau sesi perbaikan yang ditunjuk, jangan mulai.

## Batas file

- **Boleh baca/edit** — index.html, src/style.css, src/main.ts. Hanya bagian tugas ini. Indeks dan file tugas aktif boleh diperbarui.
- **Cari terbatas** — drv-tab-btn, activeDrvTabs, quickPanel, driver(i.
- **Kondisional** — 02 dan 10 untuk API panel dan struktur kartu.
- **Kondisional umum** — GAME_HUD_PLAN.html hanya baca potongan referensi visual terkait jika spesifikasi belum cukup. package.json hanya baca bagian scripts bila perintah uji belum diketahui. Boleh menjalankan toolchain proyek tanpa menelusuri file dependensi. Jika ada uji HUD yang diketahui, catat path spesifik dan alasan sebelum membaca atau mengubah uji fitur ini. File baru dari tugas terdahulu hanya jika tercatat di Masukan atau serah terima untuk ID ini. [12](./12-data.md) hanya untuk status dan Masukan setelah lulus.
- **Dilarang** — semua file lain. Termasuk dokumen desain umum, log lama, task lain tanpa rujukan, database, konten HQ/karier, fisika, AI balapan, .env, .git, dist dan node_modules. Jangan pindai proyek secara global. Jangan mengubah prototipe atau fitur lain.

## Hasil yang diminta

Ketuk kartu untuk menampilkan Data, Set, Taktik, Pit dalam satu baris di atas kartu terkait. Awalnya hanya empat tab. Konten terbuka ke atas, tab aktif meringkas, kartu menutup. Panel mengikuti sisi pembalap. Gunakan isi lama sampai masing-masing fitur diperbarui.

## Uji penerimaan

Coba kedua sisi, ganti kartu dari panel terbuka, tutup dengan pemicu/luar, cek target aksi tetap driver yang benar dan dial terus bergerak. Panel tidak menutupi kartu atau kontrol tengah.

## Catatan eksekusi wajib

- 19 Desember 2026 — Windows, Node 22.17, Chrome headless profil sementara, emulasi viewport dan input sentuh CDP 640×360 dan 915×412, desktop 1366×768. Game nyata, tanpa perangkat fisik.
- Path kondisional (baca saja) — HUD_TASKS/02-panels.md dan HUD_TASKS/10-cards.md hanya serah terima API panel dan kartu untuk integrasi. package.json hanya scripts untuk menentukan perintah build dan uji.
- index.html menambah pemicu dan panel tiap sisi. src/main.ts memakai hudPanels, quickTabs dan placeDial untuk memindah isi lama saat mode layar berubah. src/style.css menata tab satu baris di bawah konten yang dapat digulir. Administrasi di file ini, GAME_HUD_TASKS.md dan header HUD_TASKS/12-data.md.
- npm.cmd run build (tsc && vite build) lulus, peringatan chunk >500 kB. npm.cmd run dev -- --host 127.0.0.1 --port 5174, Node CDP, Race → FP1 Bahrain → SEND VER dan NOR. Di kedua ukuran sentuh, buka kartu kiri dan kanan, cek empat tab saja, buka Data/Taktik/Pit/Set, ketuk Set lagi, pindah sisi saat Data terbuka, tutup lewat kartu dan luar. Lulus. Batas panel di atas kartu, tanpa irisan dengan tombol sesi dan kecepatan atau luapan horizontal pada semua tab. Dial 640×360 berubah dari 179/131 ke 282/252 km/jam, 915×412 dari 92/78 ke 140/119. Indikator pace kiri/kanan 2/2 → Push kiri 3/2 → Conserve kanan 3/1 → Standard kiri 2/1 → Standard kanan 2/2. Desktop kembali ke tab vertikal, PIT kanan tetap menyisakan TEL kiri.
- Uji awal menemukan tab lama terbuka kembali dan irisan dengan kontrol tengah. Reset langsung di pemicu, batasi lebar dan tinggi panel, sembunyikan panel tertutup secara eksplisit. Uji ulang di atas lulus.
- Serah terima 12 — 11 DONE. Baca/edit hanya telemetri Data di index.html (#d0-pane-tel, #d1-pane-tel), src/style.css (.tel-grid, .drv-panes), src/main.ts (syncUI bagian TEL). Pertahankan quickTabs, placeDial dan satu .tel-dial-wrap per kartu agar dial hidup saat Data tertutup.

**STOP wajib.** Jika belum lulus, dokumentasikan BLOCKED di sini dan indeks. Jika lulus, ikuti prosedur penutupan indeks. Tandai DONE di sini dan indeks, ubah 12 menjadi NEXT di indeks dan header file penerus, isi Masukan lalu berhenti. Jangan mulai 12.
