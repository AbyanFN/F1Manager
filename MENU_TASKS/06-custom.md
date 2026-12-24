# 06 · Buat tim sendiri

**Status — DONE**

Susun nama, kode unik, warna dan livery dalam langkah ringkas. Pertahankan opsi TRC serta pramusim.

## Batas file

- Baca — `career-preview/menu.js` (liveries, palette), `src/sim/careerState.ts` (isCustomTeamShortAvailable).
- Edit — `src/ui/gameMenu.ts` (renderCustomTeamForm, renderNewCareerTrcPicker, renderNewCareerPreSeasonToggle), `src/style.css`.
- Masukan — 05 · RW `src/ui/gameMenu.ts` (`renderNewCareerWizard`, `renderProfileDraftStep`, `NewCareerProfileDraft`, `newCareerProfileDraft`, `newCareerTeamEditDraft`, listener `[data-nc-edit-field]`/`[data-nc-paint]`, `#hm-nc-profile-back`, `startNewCareerWithTeam`) untuk menyatukan draft tim kustom ke langkah profil & pola edit warna; R `src/ui/startGate.ts` (`getLocalProfileName`) untuk principal; 04 · R `src/ui/gameMenu.ts` (`renderCustomTeamForm`, `renderNewCareerTrcPicker`, `renderNewCareerPreSeasonToggle`, `startNewCareerWithCustomTeam`, `newCareerCustomDraft`) sebagai dasar form tim ke-12; R `src/data/teamsDatabase.ts` (`TEAMS_DATABASE`, `TeamLiveryColors`) untuk palet/livery.
- File tambahan — R src/sim/careerState.ts (validasi, getPlayerTeam, buildCustomTeamEntry, CUSTOM_TEAM_PRESETS, resetCareerStateForCustomTeam), index.html (kontrol awal), node_modules/live-test.cjs (peluncur Chrome) dan RW node_modules/menu-flow.cjs (uji sementara 06–09).
- File baru — `career-preview/custom-844.png`, `career-preview/custom-568.png` | bukti visual editor tim sendiri task 06 | referensi task 07+ | R

## Uji dan penutupan

Coba kode bentrok, nama kosong, kembali dan lanjut dengan draft valid. Pastikan roster belum direset.

- Hasil — Editor tiga tab dengan pratinjau SVG di renderCustomTeamForm dan src/style.css. Chrome Vite touch 568×320 dan 844×390 lulus nama kosong, APX bentrok, preset, pramusim, livery GRD, kembali dari profil dan save APX tetap utuh. TypeScript lulus.
- Serah terima — 07 · RW src/ui/gameMenu.ts (NewCareerProfileDraft, renderProfileDraftStep, startNewCareerWithTeam, startNewCareerWithCustomTeam), src/style.css (profil), node_modules/menu-flow.cjs (uji sementara).
- Tambahkan hasil ke [GAME_MENU.md](../GAME_MENU.md). Ikuti penutupan di [indeks](../GAME_MENU_TASKS.md). Lanjut otomatis ke [07](07-principal.md). Kerjakan langsung tanpa menunggu instruksi.
