# 09 · Persiapan weekend

**Status — DONE**

Rapikan urutan sesi, target, ban, setup dan simulasi. Bedakan masuk sesi baru dari kembali ke sesi berjalan.

## Batas file

- Baca — `src/main.ts` (returnToLiveSession, onStartOrResumeRace), `career-preview/mobile.css` (.hm-wk-step).
- Edit — `src/ui/gameMenu.ts` (renderHomePrepCard, renderFastSimCard, handleContinue), `src/style.css`.
- Masukan — 08 · RW src/ui/gameMenu.ts (homePanel, renderHome, renderHomePrepCard), node_modules/menu-flow.cjs (uji sementara).
- File tambahan — R index.html (dev-session-select, se-hub-btn, pr-hub-btn), src/main.ts (devJumpToSession, configureWeekendForRound, onFastSimulate), src/config/calendar2026.ts (sprint), src/ui/gameMenu.ts (renderPreRaceTargetCard, data-fastsim, updateSessionButton) · uji transisi sesi.
- File baru — career-preview/weekend-game-568.png dan career-preview/weekend-game-844.png · bukti · R

## Uji dan penutupan

Coba FP1 → menu → Race, kualifikasi, sprint, akhir sesi dan Next Round. Timer dan lap tidak reset saat kembali.

- Hasil — Weekend mobile di renderHomePrepCard dan src/style.css memisahkan Jadwal, Target, Ban dan Simulasi. Vite Chrome 568×320 dan 844×390 lulus FP1 → menu → Race (30:00 → 29:58), akhir sesi, Q1, sprint Miami via save uji (lap 1 sebelum dan sesudah kembali), serta simulasi race. Ronde selesai lebih awal semula tertahan di Continue. Perbaikan handleContinue diuji ulang hingga Next Round dari R4 ke R5. TypeScript dan build preview lulus.
- Serah terima — 10 · R src/ui/gameMenu.ts (render, attachDynamicListeners) untuk integrasi Inbox.
- Tambahkan hasil ke [GAME_MENU.md](../GAME_MENU.md). Ikuti penutupan di [indeks](../GAME_MENU_TASKS.md). Lanjut otomatis ke [10](10-inbox.md). Kerjakan langsung tanpa menunggu instruksi.
