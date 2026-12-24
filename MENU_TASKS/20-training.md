# 20 · Latihan pembalap

**Status — DONE**

Integrasikan radar kemampuan, XP, program dan pencarian pembalap.

## Batas file

- Baca — `career-preview/garage.js` (drivers), `career-preview/submenus.js` (people).
- Edit — `src/ui/gameMenu.ts` (renderTraining), `src/style.css`.
- Masukan — — 19 · menu-check.mjs (uji sementara) RW.
- File tambahan — src/ui/gameMenu.ts | attachDynamicListeners, data-training | pencarian dan pilihan kartu | RW
- File baru — tidak ada

## Uji dan penutupan

Pilih dua pembalap, ubah program manual dan otomatis, cek XP dan grafik sesuai data.

- Hasil — Pencarian dan pemilih pembalap, radar enam atribut, progress XP serta program. Max QUALI_PACE, 47 XP dan Lando AUTO, 62 XP; radar diverifikasi terhadap keenam atribut, tanpa overflow. Harness sementara dihapus. Uji Vite Chrome emulasi 568×320 dan 844×390, profil sementara; tsc --noEmit dan build preview lulus.
- Serah terima — 21 | src/ui/gameMenu.ts | menu mobile | R
- Tambahkan hasil ke [GAME_MENU.md](../GAME_MENU.md). Ikuti penutupan di [indeks](../GAME_MENU_TASKS.md). Lanjut otomatis ke [21](21-scouting.md). Kerjakan langsung tanpa menunggu instruksi.

