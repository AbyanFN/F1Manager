# 26 · Keuangan

**Status — DONE**

Ringkas arus kas, cost cap, merchandise, pinjaman dan pendanaan darurat. Simpan rincian per kategori.

## Batas file

- Baca — `career-preview/visuals.js` (balance, cost-cat), `career-preview/mobile.css`.
- Edit — `src/ui/gameMenu.ts` (renderFinancesTab, renderEmergencyFunding), `src/style.css`.
- Masukan — — 25 · menu-check.mjs (uji sementara) RW.
- File tambahan — [path | simbol | alasan | R/RW]
- File baru — tidak ada

## Uji dan penutupan

Cocokkan total terhadap data game, cek biaya, batas dana, rincian dan aksi pendanaan.

- Hasil — Ringkasan kas/cap, rincian kategori, cicilan dan opsi darurat. Kas $1M, spend $44M, headroom $171M; pinjaman $15M→$16M kas, total $16.8M/12 cicilan; investor +$25M. Uji Vite Chrome emulasi 568×320 dan 844×390, profil sementara; tsc --noEmit dan build preview lulus.
- Serah terima — 27 | menu-check.mjs | uji sementara | RW
- Tambahkan hasil ke [GAME_MENU.md](../GAME_MENU.md). Ikuti penutupan di [indeks](../GAME_MENU_TASKS.md). Lanjut otomatis ke [27](27-sponsors.md). Kerjakan langsung tanpa menunggu instruksi.
