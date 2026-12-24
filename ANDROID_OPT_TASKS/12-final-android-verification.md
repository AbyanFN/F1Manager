# 12 · Verifikasi Regresi Menyeluruh & Laporan Akhir

- **Status**: **DONE**
- **Prioritas**: P3 (QA / Verify)
- **File target**: `ANDROID_OPTIMIZATION_TASKS.md` (RW)

## Rencana Verifikasi
1. Jalankan `tsc --noEmit` dan `npm run build` bersih.
2. Jalankan `npm run check:career` untuk memastikan tidak ada regresi data karier / gameplay.
3. Jalankan `scratch/profile-android.ts` dan bandingkan seluruh metrik sebelum vs sesudah.
4. Jalankan audit balap headless / regression check yang tersedia.
5. Susun checklist pengujian HP fisik Android (Chrome & Chrome Desktop mode) untuk metrik GPU/suara yang tidak dapat diukur penuh di Node.

## Kriteria Lulus
- Semua check & build lulus tanpa error/regresi.
- Checkpoint & laporan akhir terupdate lengkap.

## Catatan Hasil
- **`npm run build` (`tsc && vite build`)**: **LULUS** dalam **3.99s** (vs baseline `5.18s`).
  - `dist/assets/index-BXrN6iLc.js`: **`326.10 kB`** (gzip **`117.54 kB`**) — turun dari `1,489.50 kB` (gzip `462.05 kB`) (**−78.1%**).
  - `dist/assets/three-vendor-D0jeWriL.js`: `510.18 kB` (gzip `128.30 kB`) — vendor chunk terpisah.
  - `dist/assets/game-menu-BKWiMln0.js`: `506.56 kB` (gzip `164.41 kB`) — chunk menu terpisah.
  - Lazy chunks: `podiumCeremony` `18.69 kB`, `austriaTrack` `36.15 kB`, `melbourneTrack` `46.09 kB`, `shanghaiTrack` `48.67 kB`.
- **`npm run check:career`**: **LULUS** (musim 2026–2030, 117 GP, 154 driver, TASK-22 AI Team Principal OK).
- **Full-Race Headless Audit (`scripts/full-race-audit.ts`, 4 sirkuit × 4 skenario = 16 balapan)**: **16/16 `ALL METRICS BALANCED & REALISTIC ✓`**
  - Bahrain (57 lap): Dry, Crossover, Heavy Wet, Full Weekend ✓
  - Austria / Red Bull Ring (71 lap): Dry, Crossover, Heavy Wet, Full Weekend ✓
  - Melbourne / Albert Park (58 lap): Dry, Crossover, Heavy Wet, Full Weekend ✓
  - Shanghai (56 lap): Dry, Crossover, Heavy Wet, Full Weekend ✓
- **Benchmark Akhir vs Baseline**:
  - `createRaceAI.step(0.05) × 1000`: **`201.09–218.35 ms` → `108.64–125.49 ms`** (best warm run `61.47 ms`), **`max parity diff vs baseline: 0`**.
  - `curve.getPointAt + getTangentAt` (`13,200×`): Bahrain `35.03 ms` → **`1.35 ms`** (best `0.45 ms`, `err ≤ 0.83 cm`); Melbourne `31.81 ms` → **`1.43 ms`** (best `0.38 ms`, `err ≤ 4.20 cm`).
  - `f1Car2026`: **`92 → 54 mesh/mobil`** (`2,024 → 1,188 draw call` × 22 mobil, **−41.3%**), `hasNaN: false`.
  - CSS `backdrop-filter: blur`: **14 selector** di-nonaktifkan di mobile landscape / coarse pointer.
  - Audio `voices.bin`: **2.17 MB** lazy-load (tidak di-fetch saat boot menu).
  - Hot-loop GC `simulate()`/`animate()`: **0 alokasi** `Map`/`TypedArray`/`Vector3`/`.clone()`.
  - Disposal VRAM `setCircuit()`/`dispose()`: **rekursif deduplicated `.dispose()`**.
- **Checklist Pengujian HP Fisik Android (belum diuji di hardware dalam sesi headless ini)**:
  1. Buka di Chrome Android (landscape): pastikan `voices.bin` tidak di-fetch di Network tab sebelum SFX aktif + Voice ON.
  2. Cek transisi ganti sirkuit (R1 Melbourne ↔ R2 Shanghai ↔ R4 Bahrain ↔ R10 Austria) tanpa flicker atau VRAM spike.
  3. Verifikasi kontras HUD tanpa `backdrop-filter` di atas lintasan terang (Bahrain/Melbourne) dan gelap/hujan.
  4. Cek kestabilan FPS di kecepatan `1×`, `4×`, `15×`, `30×` serta adaptive DPR step-down/up.
  5. Uji suara radio di Chrome Android mode mobile & mode desktop, plus pause/resume saat tab pindah ke background.
