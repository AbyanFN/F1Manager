# 07 · Profil principal dan konfirmasi

**Status — DONE**

Hubungkan nama, negara dan avatar ke ringkasan tim. Terapkan karier baru hanya setelah konfirmasi.

## Batas file

- Baca — `career-preview/menu.js` (avatar, dashboard), `career-preview/setup.js` (launch.fresh).
- Edit — `src/ui/gameMenu.ts` (renderNewCareerWizard), `src/sim/careerState.ts` (profil, save/load), `src/style.css`.
- Masukan — 06 · RW src/ui/gameMenu.ts (profil, commit), node_modules/menu-flow.cjs (uji sementara).
- File tambahan — —
- File baru — career-preview/principal-568.png dan career-preview/principal-844.png · bukti · R

## Uji dan penutupan

Uji kedua mode pada profil sementara. Batal tidak menimpa save. Konfirmasi membuka Home dan profil bertahan setelah reload.

- Hasil — Profil nama, negara dan empat avatar disimpan di CareerStateV2.principal setelah konfirmasi. Chrome Vite touch 568×320 dan 844×390 lulus batal tanpa reset, konfirmasi MCL dan GRD, kembali ke Home dan reload profil Sari. TypeScript dan build preview lulus.
- Serah terima — 08 · RW src/ui/gameMenu.ts (renderNewCareerBar, renderHome), node_modules/menu-flow.cjs (uji sementara), R src/sim/careerState.ts (principal).
- Tambahkan hasil ke [GAME_MENU.md](../GAME_MENU.md). Ikuti penutupan di [indeks](../GAME_MENU_TASKS.md). Lanjut otomatis ke [08](08-home.md). Kerjakan langsung tanpa menunggu instruksi.
