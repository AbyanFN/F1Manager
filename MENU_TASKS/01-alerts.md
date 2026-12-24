# 01 · Notifikasi sesi aktif

**Status — DONE**

Saat menu tim terbuka, tampilkan flag, hujan dan permintaan pit radio. Satu ketukan kembali ke sesi yang sama.

## Batas file

- Baca — `src/sim/teamRadio.ts` (maybeEmitSpontaneous), `src/sim/weather.ts` (getSnapshot), `src/ui/gameMenu.ts` (hasLiveSession).
- Edit — `src/main.ts` (updateHubIncidents), `src/ui/hubRaceAlerts.ts`, `src/ui/hubRaceAlerts.css`.
- Masukan — —
- File tambahan — R `index.html` (kontrol QA), R `GAME_HUD_TASKS.md` (pola administrasi).
- File baru — RW `src/ui/hubRaceAlerts.ts` dan `src/ui/hubRaceAlerts.css` untuk banner. Bukti `career-preview/alert-pit.png` dan `career-preview/alert-sc.png`.

## Uji dan penutupan

SC + hujan, ganti pesan, tutup, Green, VSC, merah, pit dan kembali tanpa reset.

- Hasil — Lulus TypeScript dan build preview. Chrome headless 568×320 menguji flag, hujan, +1, tutup dan kembali. 844×390 menguji VER minta pit karena lintasan basah di Cars. Tanpa HP fisik.
- Serah terima — 02 menerima akses banner dan CSS untuk uji dock.
- [Dokumentasi](../GAME_MENU.md) diperbarui. Lanjut otomatis ke [02](02-dock.md). Kerjakan langsung tanpa menunggu instruksi.
