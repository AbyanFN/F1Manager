# 27 · Sponsor

**Status — DONE**

Tampilkan slot, penawaran, pembayaran di muka dan per GP, kewajiban dan status terkunci.

## Batas file

- Baca — `career-preview/submenus.js` (sponsor), `career-preview/submenus.css` (.deck-offers).
- Edit — `src/ui/gameMenu.ts` (renderFinancesTab, sponsor), `src/style.css`.
- Masukan — — 26 · menu-check.mjs (uji sementara) RW.
- File tambahan — src/ui/gameMenu.ts | attachDynamicListeners | navigasi kontrak/agenda/market | RW
- File baru — tidak ada

## Uji dan penutupan

Pilih tier dan sponsor, cek kontrak aktif, slot kosong/penuh dan aksi livery.

- Hasil — Tab kontrak/agenda/market dan filter tier, trust, detail pembayaran/decal. Slot kosong lalu QuantumFlow TECHNICAL aktif dengan +$4M, QFLOW tampil, agenda ATTEND ada, reputasi 0 menghasilkan 23 locked. Sinkronisasi decal memakai aksi sign asli; visual 3D belum diperiksa. Uji Vite Chrome emulasi 568×320 dan 844×390, profil sementara; tsc --noEmit dan build preview lulus.
- Serah terima — 28 | menu-check.mjs | uji sementara | RW
- Tambahkan hasil ke [GAME_MENU.md](../GAME_MENU.md). Ikuti penutupan di [indeks](../GAME_MENU_TASKS.md). Lanjut otomatis ke [28](28-board.md). Kerjakan langsung tanpa menunggu instruksi.

