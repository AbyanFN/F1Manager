# 02 · Buka dan tutup panel

**Status: DONE**  
**Masukan:** 01 DONE. Kerangka HUD mobile landscape ada di src/style.css blok `HUD MOBILE LANDSCAPE SKELETON (01-layout)` baris 5668–6006 (scope `.race-stage`, media `(orientation: landscape) and (max-height: 480px)`; variabel `--hud-safe-t/r/b/l`, `--hud-edge`, `--hud-gap`, `--hud-topbar-h`, `--hud-flag-h`, `--hud-timed-h`, `--hud-card-h`, `--hud-below-bar`, `--hud-row-top` + `:has(.timed-session-bar:not(.hidden))`; area `.hud-top-right`/`.top-icon-bar`, `.hud-leaderboard`, `.hud-bottom-center`, `.drv-card` tinggi 120px dengan `.drv-panes` scroll internal, `.flag-banner`, `.timed-session-bar`). Semua ID/elemen lama dipertahankan; desktop tidak berubah. Tidak ada file baru yang diteruskan.  
**Prasyarat:** 01 DONE di indeks.  
**Indeks:** [GAME_HUD_TASKS.md](../GAME_HUD_TASKS.md)

> **PENTING — jangan buka file yang tidak diperlukan.** Ikuti aturan indeks. Satu tugas per sesi. Jika bukan NEXT atau sesi perbaikan yang ditunjuk, jangan mulai.

## Batas file

- **Boleh baca/edit** — index.html, src/style.css, src/main.ts. Hanya bagian tugas ini. Indeks dan file tugas aktif boleh diperbarui.
- **Cari terbatas** — closePanel, openers, quickPanel.
- **Kondisional** — 01 jika kelas pembungkus diperlukan. Boleh buat src/ui/hudPanels.ts bila logika perlu dipisah.
- **Kondisional umum** — GAME_HUD_PLAN.html hanya baca potongan referensi visual terkait jika spesifikasi belum cukup. package.json hanya baca bagian scripts bila perintah uji belum diketahui. Boleh menjalankan toolchain proyek tanpa menelusuri file dependensi. Jika ada uji HUD yang diketahui, catat path spesifik dan alasan sebelum membaca atau mengubah uji fitur ini. File baru dari tugas terdahulu hanya jika tercatat di Masukan atau serah terima untuk ID ini. [03](./03-menu.md) hanya untuk status dan Masukan setelah lulus.
- **Dilarang** — semua file lain. Termasuk dokumen desain umum, log lama, task lain tanpa rujukan, database, konten HQ/karier, fisika, AI balapan, .env, .git, dist dan node_modules. Jangan pindai proyek secara global. Jangan mengubah prototipe atau fitur lain.

## Hasil yang diminta

Sediakan satu pengendali panel HUD. Ketuk pemicu yang sama untuk menutup, ketuk pemicu lain untuk pindah, ketuk lintasan atau Escape untuk menutup. Ketukan dalam panel tidak bocor ke lintasan. Sinkronkan aria-expanded. Panel tidak mengubah jeda atau kecepatan. Hubungkan satu panel HUD yang sudah ada sebagai bukti.

## Uji penerimaan

Ulang buka → pilih isi → tutup → pindah panel 10 kali. Satu aksi per ketuk, tak ada listener ganda. Keluar dan masuk balapan lagi. Catat API registrasi dan pembersihan untuk tugas berikut.

## Catatan eksekusi wajib

- **Tanggal dan lingkungan** — 2026-12-19 08:29 (lokal). Windows 11 Home Single Language, Node v22.17.0, TypeScript 5.7.2 (`node_modules`), Vite 6.0.3, Chrome 159.0.8154.108 mode `--headless=new` + CDP (emulasi viewport/touch + SwiftShader, **bukan perangkat HP fisik**). Vite dev server `http://127.0.0.1:5199`. Skrip uji CDP diletakkan di `%TEMP%/f1hud02` (di luar repo) dan dihapus setelah sesi.
- **Path kondisional, simbol, alasan dan hak akses**
  - `src/ui/hudPanels.ts` (baru, diizinkan tugas) — `createHudPanels`, `HudPanelHooks`, `HudPanelDefinition`, `HudPanelController`, `HudPanelControllerOptions`. Alasan: memisahkan logika pengendali panel. Hak baca/edit.
  - `src/main.ts` — import `createHudPanels`/`HudPanelHooks`; blok `// Top-right drawers (Car Livery / Team HQ)` (`drawerButtons`, `drawerCarEl`, `drawerTeamEl`, `drawerHooks`, `hudPanels`); `closeHqDrawer()`, `openQaPanel()`, `devJumpToSession()`, `onOpenCarLivery()`, listener `.close-drawer`. Alasan: menghubungkan panel HUD yang ada (drawer Car/HQ) ke pengendali. Hak baca/edit.
  - `src/style.css` — `.drawer-backdrop` (base, baris ~2394) dan rule baru `.race-stage .drawer-backdrop` di blok `HUD MOBILE LANDSCAPE SKELETON (01-layout)` (media `(orientation: landscape) and (max-height: 480px)`). Alasan: backdrop drawer tidak boleh menutupi top bar agar pemicu panel lain tetap bisa diketuk (switch 1 ketuk). Hak baca/edit `src/style.css`.
  - `index.html` — tidak diubah (tidak perlu elemen/ID baru).
  - `HUD_TASKS/03-menu.md` — hanya dibuka untuk status + Masukan administratif.
- **Perubahan dan file aktual**
  - `src/ui/hudPanels.ts`: satu pengendali panel. `createHudPanels(definitions, { escapeKey? })` mengembalikan `{ open, close, toggle, isOpen, activeId, sync, destroy }`. Definisi: `{ id, panel, content?, triggers?, hooks? }`; `hooks.setOpen(open, panel)` / `hooks.isOpen(panel)` opsional, default toggle/baca kelas `hidden`. Perilaku: klik trigger (handler di elemen trigger + `stopPropagation`) → toggle/switch; klik di `content` panel (default = panel) → tetap terbuka, `stopPropagation` (tidak bocor ke dokumen/#race-stage/lintasan); klik root panel di luar `content` (backdrop) → tutup; klik di luar semua panel/trigger (lintasan/HUD lain) → tutup; `Escape` → tutup; `aria-expanded` semua trigger disinkronkan saat inisialisasi, tiap perubahan, dan lewat `sync()` (untuk perubahan kelas `hidden` dari kode eksternal); `destroy()` melepas semua listener. Tidak menyentuh jeda/kecepatan simulasi.
  - `src/main.ts`: drawer `drawer-car` (id `car`) dan `drawer-team` (id `team`) didaftarkan dengan `content: .drawer-card`, `triggers: .top-icon-btn[data-drawer="car"|"team"]`, `hooks: drawerHooks` (menjaga kelas `active`, kamera `inspect` saat Car / restore `activeRaceCam` saat tutup, `syncUI()`). Tombol Race (`data-drawer="none"`) menutup panel + restore kamera. `.close-drawer` → `hudPanels.close()`. `closeHqDrawer()` → `hudPanels.close()`. `onOpenCarLivery()` → `hudPanels.open('car')`. `devJumpToSession()` tetap menyembunyikan drawer langsung lalu `hudPanels.sync()`. Listener drawer lama dihapus (diganti controller), jadi tidak ada listener ganda.
  - `src/style.css`: `.drawer-backdrop { inset: 46px 0 0 0; }` (desktop; top bar ~40px) dan pada media landscape skeleton `.race-stage .drawer-backdrop { inset: calc(var(--hud-safe-t) + var(--hud-edge) + var(--hud-topbar-h) + var(--hud-gap)) 0 0 0; }`. Kartu drawer tetap muat dan tidak menimpa top bar.

- **Perintah, langkah uji, hasil dan bukti**
  - `node ./node_modules/typescript/bin/tsc --noEmit` → exit 0.
  - `node ./node_modules/vite/bin/vite.js build --outDir node_modules/.cache/vite-build-02 --emptyOutDir` → `✓ built in 4.90s`, exit 0 (hanya peringatan ukuran chunk >500 kB yang sudah ada).
  - Uji interaksi nyata di game (Chrome headless via CDP; event mouse/touch/keys asli lewat `Input.dispatchMouseEvent` / `Input.dispatchTouchEvent` / `Input.dispatchKeyEvent`; hit-test `elementFromPoint` dicek sebelum tiap tap). Alur: muat ulang → hub → klik `#hm-go-race-btn` (ENTER FP1 IN 3D) → race stage. Viewport: **568×320 dsf2 mobile** (HP landscape kecil), **915×412 dsf2 mobile** (HP landscape lebar), **1366×768 dsf1 desktop**. Dua viewport mobile juga diuji dengan touch tap (`touchStart/touchEnd`); desktop dengan mouse.
  - Langkah & hasil yang sama lulus di ketiga viewport (mutation observer pada class drawer menghitung aksi per ketuk; spy klik di `document`, `#race-stage`, `#gl-canvas`):
    1. Awal: kedua drawer tertutup, `aria-expanded` Car/HQ = `false`, kecepatan 1x.
    2. Tap Car → Car terbuka (1 mutasi class, aria true, kelas `active` pindah, 0 leak).
    3. Tap kontrol di dalam panel (preset PAPAYA) → panel tetap terbuka, kontrol aktif, 0 mutasi, 0 leak.
    4. Tap Car lagi → tertutup (1 mutasi, aria false, `active` kembali ke Race).
    5. Buka Car lalu tap HQ → pindah panel (Car tertutup, HQ terbuka, aria sinkron, 1 mutasi per drawer, 0 leak).
    6. Tombol ✕ `.close-drawer` → tertutup. Geometri: barBottom 32/32/40, cardTop 70/116/299 → kartu di bawah top bar dan di dalam viewport.
    7. Escape → tertutup, aria false. Tap backdrop kiri (area lintasan gelap) → tertutup, 0 leak.
    8. Jeda/kecepatan: pause `0` lalu buka/isi/switch/Escape → tetap `0`; `4x` lalu buka/tutup → tetap `4`; panel tidak mengubah jeda/kecepatan.
    9. Loop 10× buka → pilih isi → tutup/pindah (pemicu sama, switch Car↔HQ, Escape bergantian) → semua 1 aksi per ketuk, 0 leak.
    10. Keluar ke hub (`#open-hub-btn`): panel tertutup + aria false; masuk race lagi (`#hm-go-race-btn`): buka/tutup/switch tetap 1 mutasi per ketuk (tidak ada listener ganda).
    11. Touch (2 viewport mobile): tap Car buka, tap isi tetap terbuka tanpa leak, tap backdrop tutup.
    Hasil akhir: **EXIT=0, FAILURES: 0** untuk ketiga viewport. Satu log error halaman berupa 404 resource (bukan HUD; kemungkinan favicon).
  - Uji jalur default + API (browser nyata, dynamic import `/src/ui/hudPanels.ts`, dua panel uji ber-kelas `hidden` + trigger di DOM halaman): init hidden & aria `false`, open, switch, klik isi tidak menutup/tidak leak ke document, pemicu sama menutup, Escape menutup, klik luar menutup, `sync()` menyinkronkan aria setelah perubahan kelas eksternal, `open()`/`toggle()` API, `destroy()` melepas listener → **API DEFAULT-PATH OK** (exit 0).
  - Keterbatasan: emulasi Chrome headless (SwiftShader, touch emulation) — bukan HP fisik; audio tidak diuji (tidak relevan untuk panel).
- **Bug, perbaikan, uji ulang atau penghambat**
  - Bug dalam cakupan: `.drawer-backdrop` (`inset: 0`, z-index 30) menutupi `.top-icon-bar` (z-index 10) sehingga saat panel terbuka pemicu lain tidak bisa diketuk → switch 1 ketuk tidak mungkin dan kartu menutupi bar. Perbaikan CSS di atas (backdrop mulai di bawah top bar). Uji ulang: hit-test Car/HQ = true pada ketiga viewport, geometri kartu tidak menimpa bar, seluruh suite lulus 0 FAIL.
  - Typo pada skrip uji sementara (bukan kode game) diperbaiki lalu dijalankan ulang; tidak ada bug lain teramati.
  - Penghambat: tidak ada. Tidak mengklaim bebas bug di luar cakupan uji.
- **Serah terima per ID tujuan — 03-menu.md**
  - Path & simbol: `src/ui/hudPanels.ts` → `createHudPanels`, `HudPanelHooks`, `HudPanelDefinition`, `HudPanelController`, `HudPanelControllerOptions`; contoh wiring di `src/main.ts` blok `// Top-right drawers (Car Livery / Team HQ)` (`drawerHooks`, `hudPanels`, `drawerButtons`).
  - Alasan: pengendali panel HUD tunggal siap pakai untuk menu ringkas (buka/tutup pemicu sama, switch pemicu lain, Escape/klik luar, klik dalam panel tidak bocor, `aria-expanded` sinkron, tidak mengubah jeda/kecepatan).
  - Izin baca/edit: `src/ui/hudPanels.ts`, `index.html`, `src/style.css`, `src/main.ts` sesuai batas file tugas 03 (jangan memperluas izin berantai).
  - Pemakaian: daftarkan `{ id, panel, content?, triggers?, hooks? }`; panel baru yang memakai kelas `hidden` saat tertutup cukup memakai hook default. Pastikan pemicu tidak tertutup elemen panel/backdrop (ikuti pola `.drawer-backdrop` yang menyisakan top bar). Satu controller untuk semua panel; jangan membuat controller kedua/duplikat listener; panggil `sync()` bila kode lain mengubah `hidden` langsung, dan `destroy()` hanya bila controller dibuang.

**Status: DONE.** Lanjutkan hanya sesuai indeks; jangan mulai 03 di sesi ini.

