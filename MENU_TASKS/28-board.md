# 28 · Board dan regulasi

**Status — DONE**

Visualisasikan target, kepercayaan, kontrak dan voting. Pertahankan dampak keputusan.

## Batas file

- Baca — `career-preview/visuals.js` (governance), `career-preview/mobile.css`.
- Edit — `src/ui/gameMenu.ts` (renderBoardTab, renderBoardContractCard, renderRegulationVoteCard), `src/style.css`.
- Masukan — — 27 · menu-check.mjs (uji sementara) RW.
- File tambahan — src/sim/careerState.ts | regulation voting exports, proposal | fixture voting valid | R
- File baru — tidak ada

## Uji dan penutupan

Cek posisi target, kontrak, status voting terbuka dan terkunci.

- Hasil — Kepercayaan/reputasi, posisi konstruktor & target, tekanan dan jumlah voting. P1 target P3, 72%/54%, satu terbuka satu diputuskan; suara YES tersimpan, dua tombol hilang dan VOTE TERCATAT. Uji Vite Chrome emulasi 568×320 dan 844×390, profil sementara; tsc --noEmit dan build preview lulus.
- Serah terima — 29 | menu-check.mjs | uji sementara | RW
- Tambahkan hasil ke [GAME_MENU.md](../GAME_MENU.md). Ikuti penutupan di [indeks](../GAME_MENU_TASKS.md). Lanjut otomatis ke [29](29-standings.md). Kerjakan langsung tanpa menunggu instruksi.

