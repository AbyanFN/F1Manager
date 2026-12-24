# 04 · Pilihan mode karier

**Status — DONE**

Tampilkan dua jalur visual. Pakai tim yang ada atau buat tim sendiri. Pisahkan draft dari save aktif.

## Batas file

- Baca — `career-preview/menu.js` (mode, show).
- Edit — `src/ui/gameMenu.ts` (renderNewCareerWizard), `src/style.css`.
- Masukan — 03 · R `src/ui/startGate.ts` (`getLocalProfileName`) untuk sapaan nama profil di layar pilihan mode; R `src/ui/gameMenu.ts` (`renderNewCareerWizard`, state wizard, listener `data-team-pick`/`data-nc-mode`, `resetUiStateForCareer`) sebagai dasar alur draft terpisah dari save aktif.
- File tambahan — tidak ada file tambahan di luar `src/ui/gameMenu.ts` dan `src/style.css` yang sudah tercantum di Edit; `src/ui/startGate.ts` hanya dibaca (R).
- File baru — `career-preview/mode-844.png`, `career-preview/mode-568.png` | bukti visual pemilihan mode karier task 04 | referensi task 05+ | R

## Uji dan penutupan

Coba dua jalur, kembali ke pilihan mode dan batalkan tanpa mengubah tim aktif.

- Hasil — Wizard karier baru kini dibuka pada langkah pilihan mode dengan sapaan nama profil lokal dan dua kartu jalur visual: **Pimpin tim yang ada** (ikon bendera checkered, membuka daftar 11 tim F1 2026) dan **Buat tim sendiri** (ikon plus oranye, membuka form tim ke-12). Kartu jalur tersusun berdampingan tanpa scroll di modal pada 844×390 dan 568×320. Jalur A: memilih tim hanya mengisi `newCareerTeamDraft` (kartu `aria-pressed`, baris draft, tombol `#hm-start-team-draft` nonaktif sampai tim dipilih) dan tidak menyentuh save aktif; tombol "Kembali ke pilihan mode" mengembalikan ke pemilih jalur. Jalur B: input nama/singkatan tim hanya memperbarui draft yang sama dan tetap bertahan saat kembali ke pilihan mode; validasi kosong tetap menolak tanpa commit. Tombol **BATAL**, **✕**, backdrop, maupun berpindah jalur tidak mengubah tim aktif/save; memulai karier tetap eksplisit lewat tombol mulai (tim existing langsung commit; tim kustom memicu reload grid 24 mobil seperti sebelumnya). Uji headless Chrome profil sementara: 844×390 touch, 568×320 touch, dan desktop 1280×800 mouse masing-masing lulus 27/27 cek. Skenario: masuk profil Racer26 → buka wizard → cek dua jalur visual & sapaan → Jalur A pilih tim draft → kembali → Jalur B isi "Nusantara Racing"/"NUS" → kembali → draft B bertahan → Batal & ✕ → save aktif tetap APX/Apex GP utuh → mulai eksplisit Jalur A (FER) → Jalur B kosong ditolak → Jalur B valid commit `customTeam` NUS lalu reload dan tampil di hub. Tidak ada bug kode; kegagalan awal berasal dari skrip uji yang belum menunggu reload Mode B dan threshold ukuran desktop, lalu lulus setelah skrip diperbaiki. `tsc --noEmit`, `node career-preview/build.mjs`, dan cek demo `GameMenu.html` (tanpa error runtime) lulus. [Bukti 844](career-preview/mode-844.png) · [568](career-preview/mode-568.png).
- Serah terima — 05 · `src/ui/gameMenu.ts` (`newCareerWizardStep`, `newCareerTeamDraft`, `newCareerCustomDraft`, `renderNewCareerWizard`, listener `[data-nc-path]`/`[data-nc-back]`/`[data-team-pick]`, `#hm-start-team-draft`) RW; `src/style.css` (`.hm-nc-*`) RW; `src/data/teamsDatabase.ts` (`TEAMS_DATABASE`, `TeamShort`) R; `src/ui/startGate.ts` (`getLocalProfileName`) R. Alur draft tim existing dan kustom sudah terpisah dari save aktif untuk dilanjutkan ke pemilih/edit tim dan profil.
- Tambahkan hasil ke [GAME_MENU.md](../GAME_MENU.md). Ikuti penutupan di [indeks](../GAME_MENU_TASKS.md). Lanjut otomatis ke [05](05-team.md). Kerjakan langsung tanpa menunggu instruksi.
