# 22 · Negosiasi pembalap

**Status — DONE**

Tampilkan target gaji, kelayakan, buyout, syarat, riwayat, semua field dan opsi tawaran cepat.

## Batas file

- Baca — `career-preview/garage.js` (drivers, pit-exit), `career-preview/garage.css` (.deck-contract).
- Edit — `src/ui/gameMenu.ts` (renderDriverNegotiationPanel, data-neg-offer), `src/style.css`.
- Masukan — — 21 · menu-check.mjs (uji sementara) RW.
- File tambahan — src/ui/gameMenu.ts | attachDynamicListeners, data-neg-select | akses kembali dan pemilihan kandidat | RW
- File baru — tidak ada

## Uji dan penutupan

Ganti kursi, bonus dan klausul. Kirim tawaran dari save uji dan cek hasil serta akses kembali.

- Hasil — Panel tawaran terpisah, target gaji, semua field, riwayat dan tombol kembali. Kursi C2, bonus $1.5M, klausul aktif; main F2 ditolak lisensi, reserve Alex Dunne ACCEPTED $0.3M/tahun ×2; akses kembali lulus. Uji Vite Chrome emulasi 568×320 dan 844×390, profil sementara; tsc --noEmit dan build preview lulus.
- Serah terima — 23 | menu-check.mjs | uji sementara | RW
- Tambahkan hasil ke [GAME_MENU.md](../GAME_MENU.md). Ikuti penutupan di [indeks](../GAME_MENU_TASKS.md). Lanjut otomatis ke [23](23-staff.md). Kerjakan langsung tanpa menunggu instruksi.

