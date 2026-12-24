# 06 · Lazy-Load Bank Suara `voices.bin` (2.17 MB)

- **Status**: **DONE**
- **Prioritas**: P1 (RAM / Startup)
- **File target**: `src/audio/hudRadioVoice.ts` (RW), `src/main.ts` (R/RW minimal)

## Bukti Profiling Baseline
- `src/audio/hudRadioVoice.ts` baris 16 langsung memanggil `fetch(voices.bin)` (2,173.20 kB) saat modul di-import — bahkan saat pemain baru di layar Login / Home Hub atau saat suara dimatikan.

## Rencana Optimasi
1. Ubah pemuatan `voices.bin` menjadi `preload()` lazy (idempotent promise) yang dipanggil saat:
   - pengguna mengaktifkan tombol `Voice ON`, atau
   - sesi balap aktif mulai berjalan, atau
   - pertama kali `speak()` dipanggil (fallback ke SpeechSynthesis selama loading).
2. Jangan menahan 2.17 MB ArrayBuffer sebelum dibutuhkan.

## Kriteria Lulus
- Saat halaman dibuka di menu awal, tidak ada fetch `voices.bin` sebelum dipicu.
- Saat balapan dimulai / Voice ON, suara lokal tetap berjalan normal.

## Catatan Hasil
- **Hasil** (`src/audio/hudRadioVoice.ts`, `src/main.ts`):
  - Menghapus eager `fetch(voices.bin)` (2,173.20 kB) pada waktu boot/import.
  - Menambahkan `preload()` idempotent yang hanya memicu unduhan saat:
    1. pengguna mengaktifkan `SFX` ketika `Voice ON`,
    2. pengguna mengaktifkan `Voice ON` ketika `SFX` aktif, atau
    3. pertama kali `speak()` dipanggil (dengan fallback `SpeechSynthesis` otomatis selama loading).
  - Saat gagal jaringan, `bankPromise` di-reset agar dapat retry saat kesempatan berikut; saat berhasil, tidak pernah di-fetch ulang.
- **Penghematan startup Android**: **−2.17 MB** unduhan jaringan & RAM `ArrayBuffer` sebelum suara radio benar-benar dibutuhkan.
- **Verifikasi**: `tsc --noEmit` lulus (0 error).
