# 24 · Rekrutmen engineer

**Status — DONE**

Integrasikan filter posisi, scouting, perbandingan, gaji, buyout, masa tunggu dan seluruh opsi rekrut.

## Batas file

- Baca — `career-preview/garage.js` (recruit), `career-preview/submenus.js` (personnel).
- Edit — `src/ui/gameMenu.ts` (renderStaffMarket, renderCarMarketRow, renderRaceMarketRow), `src/style.css`.
- Masukan — — 23 · menu-check.mjs (uji sementara) RW.
- File tambahan — src/ui/gameMenu.ts | attachDynamicListeners | filter posisi dan perbandingan | RW
- File baru — tidak ada

## Uji dan penutupan

Uji dua jenis engineer, kandidat belum dikenal, scouting, pembandingan dan tawaran dengan anggaran terbatas.

- Hasil — Pencarian nama/posisi, pilihan jenis, perbandingan tiga kandidat berbasis data publik, semua tawaran. OVR ?? tetap tersembunyi, scout +1, dua kandidat dibandingkan, car/race ditolak dana $0 dengan kebutuhan $27.5M/$10.7M. Uji Vite Chrome emulasi 568×320 dan 844×390, profil sementara; tsc --noEmit dan build preview lulus.
- Serah terima — 25 | menu-check.mjs | uji sementara | RW
- Tambahkan hasil ke [GAME_MENU.md](../GAME_MENU.md). Ikuti penutupan di [indeks](../GAME_MENU_TASKS.md). Lanjut otomatis ke [25](25-facilities.md). Kerjakan langsung tanpa menunggu instruksi.

