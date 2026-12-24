# 25 · Fasilitas

**Status — DONE**

Tampilkan kondisi, level, efek dan biaya dengan kontrol per fasilitas.

## Batas file

- Baca — `career-preview/visuals.js` (facilities), `career-preview/setup.js` (instruments).
- Edit — `src/ui/gameMenu.ts` (renderFacilitiesTab), `src/style.css`.
- Masukan — — 24 · menu-check.mjs (uji sementara) RW.
- File tambahan — src/ui/gameMenu.ts | attachDynamicListeners | kembali ke daftar pilihan fasilitas | RW
- File baru — tidak ada

## Uji dan penutupan

Coba upgrade, batas level, dana kurang, perawatan dan kembali ke daftar.

- Hasil — Pemilih delapan fasilitas, level segmented, kondisi, efek dan biaya. Upgrade level 1→2 $4M, perawatan 60→100 $0.5M, maksimum dan dana $0 terkunci serta kembali delapan fasilitas. Uji Vite Chrome emulasi 568×320 dan 844×390, profil sementara; tsc --noEmit dan build preview lulus.
- Serah terima — 26 | menu-check.mjs | uji sementara | RW
- Tambahkan hasil ke [GAME_MENU.md](../GAME_MENU.md). Ikuti penutupan di [indeks](../GAME_MENU_TASKS.md). Lanjut otomatis ke [26](26-finance.md). Kerjakan langsung tanpa menunggu instruksi.

