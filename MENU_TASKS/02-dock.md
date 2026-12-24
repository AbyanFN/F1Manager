# 02 · Navigasi menu landscape

**Status — DONE**

Samakan dock, header, tombol Menu dan area aman game mobile dengan preview. Race tetap hanya untuk kembali. Pertahankan tampilan desktop.

## Batas file

- Baca — `career-preview/mobile.css` (#hub-dock), `career-preview/setup.js` (updateHeader), `src/ui/landscape.ts`.
- Edit — `index.html` (#game-hub), `src/style.css` (.hub-nav-btn), `src/ui/gameMenu.ts` (bindStaticListeners, updateSessionButton).
- Masukan — 01 · R `src/ui/hubRaceAlerts.ts` (createHubRaceAlerts) dan `src/ui/hubRaceAlerts.css` (.hub-race-alert) untuk cek posisi dan tap. RW `src/ui/hubRaceAlerts.css` hanya jika perlu menyesuaikan jarak dock.
- File tambahan — `career-preview/setup.js` (struktur header & pemindahan strip) | R; `career-preview/layout.html` (shell preview) | R; `src/main.ts` (open-hub-btn/returnToLiveSession untuk alur uji FP1) | R
- File baru — `career-preview/menu-844.png`, `menu-568.png`, `menu-open-844.png`, `menu-race-568.png` | bukti visual task 02 | referensi task 03+ | R

## Uji dan penutupan

Buka dan tutup Menu, pindah Cars ↔ Home, coba portrait, Race nonaktif di awal dan aktif setelah keluar dari FP1. Pastikan notifikasi bisa diketuk.

- Hasil — Header mobile disamakan dengan preview: tinggi `--bar`, latar #0d111a, judul uppercase italic, Help 40px, strip status dipindah ke header lewat matchMedia (desktop tetap di footer), Continue oranye. Dock grid 5 kolom, tombol setinggi `--bar`, hover/active oranye, Race pill oranye saat aktif dan abu redup saat nonaktif, badge kanan, Menu membuka overlay absolute 20 kolom + backdrop; padding aman bawah dan tinggi footer terjaga. Dock kini menutup otomatis saat hub disembunyikan. Uji headless Chrome profil sementara 844×390 dan 568×320 touch: 49/49 cek lulus per profil (buka/tutup Menu lewat tombol, tap luar, Escape; Cars ↔ Home; tab sekunder lewat Menu; portrait menampilkan gerbang putar lalu tertutup saat landscape; Race nonaktif di awal, aktif setelah keluar FP1, Race mengembalikan ke sesi; banner hujan muncul dan bisa diketuk saat dock tertutup maupun mengembang). Desktop 1280×800 tidak berubah. `tsc --noEmit` dan `node career-preview/build.mjs` lulus. Bug dock tersisa terbuka setelah kembali lewat pintasan alert diperbaiki dengan MutationObserver di bindStaticListeners dan diuji ulang. [Bukti 844](career-preview/menu-844.png) · [568](career-preview/menu-568.png) · [Menu](career-preview/menu-open-844.png) · [Race aktif](career-preview/menu-race-568.png).
- Serah terima — 03 · `index.html` (#game-hub, header/dock) R; `src/style.css` (aturan mobile `#game-hub`, `.hub-top-bar`, `#hub-dock`, media ≤780/740/660/565) RW; `src/ui/gameMenu.ts` (`bindStaticListeners`, `updateSessionButton`) RW; `src/ui/hubRaceAlerts.css` tidak diubah, posisi alert tetap di atas dock.
- Tambahkan hasil ke [GAME_MENU.md](../GAME_MENU.md). Ikuti penutupan di [indeks](../GAME_MENU_TASKS.md). Lanjut otomatis ke [03](03-login.md). Kerjakan langsung tanpa menunggu instruksi.
