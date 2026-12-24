# 29 · Klasemen

**Status — DONE**

Buat tabel pembalap dan konstruktor mudah dibaca. Sorot tim pemain dan pertahankan semua posisi.

## Batas file

- Baca — `career-preview/mobile.css` (standings), `career-preview/visuals.js` (simplify).
- Edit — `src/ui/gameMenu.ts` (renderStandingsTab), `src/style.css`.
- Masukan — — 28 · menu-check.mjs (uji sementara) RW.
- File tambahan — src/ui/gameMenu.ts | attachDynamicListeners, sortedDriverStandings, sortedTeamStandings | tab dan verifikasi poin | RW
- File baru — tidak ada

## Uji dan penutupan

Uji data sebelum dan sesudah race, seluruh grid dan pergantian klasemen.

- Hasil — Tab konstruktor/pembalap/trofi, semua 11 tim/22 pembalap, tiga baris tim pemain disorot. Poin fixture seperti pascarace 25 Ferrari/Leclerc dan 18 pemain mengubah urutan, seluruh grid tetap tampil. Uji Vite Chrome emulasi 568×320 dan 844×390, profil sementara; tsc --noEmit dan build preview lulus.
- Serah terima — 30 | menu-check.mjs | uji sementara | RW
- Tambahkan hasil ke [GAME_MENU.md](../GAME_MENU.md). Ikuti penutupan di [indeks](../GAME_MENU_TASKS.md). Lanjut otomatis ke [30](30-integration.md). Kerjakan langsung tanpa menunggu instruksi.

