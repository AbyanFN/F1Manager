# 30 · Regresi menu lengkap

**Status — DONE**

Validasi alur karier sampai kembali dari race, kesetaraan fungsi, orientation lock dan data lama. Catat bug per fitur, jangan ubah fitur dalam task pengujian.

## Batas file

- Baca — `index.html` (#game-hub), `src/main.ts` (returnToLiveSession), `src/ui/gameMenu.ts` (render), `career-preview/build.mjs`, `package.json` (scripts).
- Edit — Dokumentasi saja.
- Masukan — — 29 · menu-check.mjs (uji sementara) RW.
- File tambahan — [path | simbol | alasan | R/RW]
- File baru — tidak ada; harness sementara dihapus.

## Uji dan penutupan

Uji kedua mode dengan profil sementara, nav seluruh submenu, hasil FP/Q/Race, notifikasi, reload dan cek desktop.

- Hasil — Regresi Chrome Vite profil sementara 568×320 dan 844×390: Mode A FER 11 tim/22 mobil, Mode B TST 12/24; 21 menu/submenu dapat dibuka; FP1–FP3, Q1–Q3 dan race Bahrain fast-sim menampilkan hasil dan kembali HQ (44/15/12/10 poin konstruktor teratas); masuk FP1 live dan kembali via Race aktif; badge Inbox 2→1. Reload save uji tanpa pressureAndTargets, regulationVoting, pitCrewTraining memulihkan ketiganya dan mempertahankan saldo $12.345.678. Desktop 1280×720 navigasi lulus, overlay potret 390×844 terbuka dan landscape 844×390 tertutup. Bug kalender task 11 diperbaiki serta diuji ulang tepat satu ronde terlihat. tsc --noEmit dan build preview lulus. Emulasi Chrome, HP fisik belum diuji.
- Serah terima — SELESAI; tidak ada task penerus.
- Tambahkan hasil ke [GAME_MENU.md](../GAME_MENU.md). Ikuti penutupan di [indeks](../GAME_MENU_TASKS.md). Tutup antrean setelah lulus. Verifikasi seluruh indeks.



