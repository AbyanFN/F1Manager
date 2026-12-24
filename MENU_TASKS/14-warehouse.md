# 14 · Warehouse & fitting

**Status — DONE**

Tampilkan stok dan rating per spec, tiga kecepatan produksi, fitting C1/C2 dan progres antrean.

## Batas file

- Baca — `career-preview/submenus.js` (warehouse), `career-preview/development.js` (diagram), `career-preview/garage.css` (.pit-job).
- Edit — `src/ui/gameMenu.ts` (renderCarsWarehouseTab), `src/style.css`.
- Masukan — — 13 · menu-check.mjs (uji sementara) RW.
- File tambahan — src/ui/gameMenu.ts | attachDynamicListeners, import diagram | pemilih stok | RW
- File baru — tidak ada

## Uji dan penutupan

Pesan satu part, cek biaya dan slot, pasang ke kedua mobil saat tersedia. Cek stok nol dan banyak spec.

- Hasil — Pilihan spec, diagram, rating, tiga kecepatan dan progres. Uji 7–8 spec, nol stok terkunci, dua unit ke C1/C2, saldo −$384580 dan antrean +1 selama 14 hari. Uji Vite Chrome emulasi 568×320 dan 844×390 profil sementara, tsc --noEmit dan build preview lulus.
- Serah terima — 15 | menu-check.mjs | uji sementara | RW
- Tambahkan hasil ke [GAME_MENU.md](../GAME_MENU.md). Ikuti penutupan di [indeks](../GAME_MENU_TASKS.md). Lanjut otomatis ke [15](15-units.md). Kerjakan langsung tanpa menunggu instruksi.

