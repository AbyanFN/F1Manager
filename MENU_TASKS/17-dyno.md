# 17 · Dyno dan Head of Powertrain

**Status — DONE**

Integrasikan alokasi empat sumbu, jam tersisa, rekrut dan lepas kepala divisi.

## Batas file

- Baca — `career-preview/submenus.js` (powertrain), `career-preview/garage.js` (power, recruit).
- Edit — `src/ui/gameMenu.ts` (renderPowertrainDynoCard, data-pt-field), `src/style.css`.
- Masukan — — 16 · menu-check.mjs (uji sementara) RW.
- File tambahan — [path | simbol | alasan | R/RW]
- File baru — tidak ada

## Uji dan penutupan

Cek tombol terkunci sebelum rekrut, ubah jam, jalankan sesi dan cek poin serta sisa jam.

- Hasil — Empat slider alokasi dan progress poin, sisa jam serta bagian rekrut. Sesi terkunci sebelum rekrut, 5 jam ICE menghasilkan +2.83 poin; pelepasan ditolak di in-house dan berhasil di customer. Uji Vite Chrome emulasi 568×320 dan 844×390, profil sementara; tsc --noEmit dan build preview lulus.
- Serah terima — 18 | menu-check.mjs | uji sementara | RW
- Tambahkan hasil ke [GAME_MENU.md](../GAME_MENU.md). Ikuti penutupan di [indeks](../GAME_MENU_TASKS.md). Lanjut otomatis ke [18](18-drivers.md). Kerjakan langsung tanpa menunggu instruksi.
