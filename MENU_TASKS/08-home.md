# 08 · Dashboard Home

**Status — DONE**

Integrasikan panel ringkas Overview, Team, Events dan Career. Pertahankan data tim, peringatan, pintasan dan Continue.

## Batas file

- Baca — `career-preview/setup.js` (showPanel), `career-preview/mobile.css` (.mp-panel), `career-preview/visuals.js` (simplify).
- Edit — `src/ui/gameMenu.ts` (renderHome, renderHomeEventsCard, renderHomeTeamCard), `src/style.css`.
- Masukan — 07 · RW src/ui/gameMenu.ts (renderNewCareerBar), node_modules/menu-flow.cjs (uji sementara), R src/sim/careerState.ts (principal).
- File tambahan — R src/ui/gameMenu.ts (render, data-jump, handleContinue), src/style.css (breakpoint dock), index.html (header) untuk navigasi.
- File baru — career-preview/home-game-568.png dan career-preview/home-game-844.png · bukti · R

## Uji dan penutupan

Pindah panel, buka event dan kembali. Cek saldo, tanggal dan tim terhadap save.

- Hasil — Panel live-home di renderHome dan src/style.css memakai data karier. Panduan dipindah ke bawah agar kontrol terlihat. Vite Chrome touch 568×320 dan 844×390 lulus cek saldo, tahun, tim, panel, masuk event dan kembali, pembatalan wizard, kalender serta Cars.
- Serah terima — 09 · RW src/ui/gameMenu.ts (homePanel, renderHome, renderHomePrepCard), node_modules/menu-flow.cjs (uji sementara).
- Tambahkan hasil ke [GAME_MENU.md](../GAME_MENU.md). Ikuti penutupan di [indeks](../GAME_MENU_TASKS.md). Lanjut otomatis ke [09](09-weekend.md). Kerjakan langsung tanpa menunggu instruksi.
