# 16 · Powertrain dan pasokan

**Status — DONE**

Pisahkan program, kontrak pasokan dan fasilitas. Tampilkan metrik, status terkunci dan aksi musim depan.

## Batas file

- Baca — `career-preview/garage.js` (power), `career-preview/garage.css` (.pit-engine).
- Edit — `src/ui/gameMenu.ts` (renderPowertrainProgramCard, renderPowertrainSupplyCard, renderCarsPowertrainTab), `src/style.css`.
- Masukan — — 15 · src/ui/gameMenu.ts (renderCarsPuTab) R.
- File tambahan — src/ui/gameMenu.ts | attachDynamicListeners | navigasi panel | RW
- File baru — menu-check.mjs | uji sementara Vite/CDP | 17–20 | RW

## Uji dan penutupan

Cek customer dan in-house, kontrak aktif, akses detail dan upgrade saat anggaran cukup.

- Hasil — Tiga panel program/pasokan/fasilitas dengan metrik dan aksi asli. Kontrak 2028 terkunci, in-house terbaca, pasokan terkunci sebelum L3, upgrade $8M menaikkan level satu. Uji Vite Chrome emulasi 568×320 dan 844×390, profil sementara; tsc --noEmit dan build preview lulus.
- Serah terima — 17 | menu-check.mjs | uji sementara | RW
- Tambahkan hasil ke [GAME_MENU.md](../GAME_MENU.md). Ikuti penutupan di [indeks](../GAME_MENU_TASKS.md). Lanjut otomatis ke [17](17-dyno.md). Kerjakan langsung tanpa menunggu instruksi.

