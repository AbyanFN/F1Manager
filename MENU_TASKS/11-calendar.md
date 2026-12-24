# 11 · Kalender dan sirkuit

**Status — DONE**

Tampilkan ronde, peta lintasan dan jadwal terpilih. Pertahankan detail dan akses ronde aktif.

## Batas file

- Baca — `career-preview/visuals.js` (calendar), `src/config/calendar2026.ts`.
- Edit — `src/ui/gameMenu.ts` (renderCalendarOrCircuits), `src/style.css`.
- Masukan — — 10 · menu-check.mjs (uji sementara) RW.
- File tambahan — src/ui/gameMenu.ts | helper peta, attachDynamicListeners | pilih ronde dan gambar lintasan | RW. src/main.ts | getMinimapPoints, impor trek | sumber peta per ronde | R. src/scene/circuitTracks.ts | CIRCUITS | data koordinat | R. src/scene/bahrainTrack.ts | BahrainTrack | tipe titik | R
- File baru — tidak ada

## Uji dan penutupan

Uji seri biasa dan sprint, kembali ke ronde aktif, cek sesi dan tanggal.

- Hasil — Pemilih ronde dan 24 skema ilustratif. R1 6–8 Mar FP3, R2 13–15 Mar SQ dan Sprint, kembali aktif serta profil R24 lulus. Uji Vite Chrome emulasi 568×320 dan 844×390 profil sementara, tsc --noEmit dan build preview lulus.
- Serah terima — 12 | menu-check.mjs | uji sementara | RW
- Tambahkan hasil ke [GAME_MENU.md](../GAME_MENU.md). Ikuti penutupan di [indeks](../GAME_MENU_TASKS.md). Lanjut otomatis ke [12](12-development.md). Kerjakan langsung tanpa menunggu instruksi.






Regresi 30 — Spesifisitas CSS diperbaiki; pada 568×320 dan 844×390 tepat satu ronde terlihat (aktif R4, R2, kembali R4); tsc dan build lulus.
