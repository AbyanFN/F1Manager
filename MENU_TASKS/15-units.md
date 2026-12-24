# 15 · Power Unit Pool

**Status — DONE**

Bandingkan kondisi unit per mobil. Tampilkan stok, unit terpasang, harga ekstra dan penalti grid.

## Batas file

- Baca — `career-preview/submenus.js` (powerUnits), `career-preview/garage.js` (units), `career-preview/garage.css` (.pit-rack).
- Edit — `src/ui/gameMenu.ts` (renderCarsPuTab), `src/style.css`.
- Masukan — — 14 · menu-check.mjs (uji sementara) RW.
- File tambahan — src/ui/gameMenu.ts | attachDynamicListeners PU | sambungkan rak ke swap | RW
- File baru — tidak ada

## Uji dan penutupan

Ganti unit mobil 1, periksa mobil 2, beli ekstra di save uji dan cek penalti.

- Hasil — Rak kondisi dan pilihan unit per mobil. Swap C1 tanpa perubahan C2. Pembelian $2.5M menambah satu unit, penalti pertama +10 dan berikutnya +5. Harness sementara dihapus. Uji Vite Chrome emulasi 568×320 dan 844×390 profil sementara, tsc --noEmit dan build preview lulus.
- Serah terima — 16 | src/ui/gameMenu.ts | renderCarsPuTab | acuan tampilan dua mobil | R
- Tambahkan hasil ke [GAME_MENU.md](../GAME_MENU.md). Ikuti penutupan di [indeks](../GAME_MENU_TASKS.md). Lanjut otomatis ke [16](16-power.md). Kerjakan langsung tanpa menunggu instruksi.

