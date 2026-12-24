# 01 · Optimasi Hot-Loop Driver AI

- **Status**: **DONE**
- **Prioritas**: P0 (CPU Sim)
- **File target**: `src/sim/driverAI.ts` (RW), `scratch/profile-android.ts` (RW)

## Bukti Profiling Baseline
- `createRaceAI.step(0.05) × 1000` (22 mobil): **201.09 ms** (0.201 ms/step desktop → ~1.2 ms/step Android).
- Pada kecepatan 30× dengan 24 substep/frame, AI sendiri menghabiskan ~29 ms/frame di Android (melebihi budget 16.6 ms / 60 fps).

## Rencana Optimasi
1. Audit seluruh body `step()` di `src/sim/driverAI.ts` untuk menemukan hotspot nyata (per-car track queries, repeated `Math.abs`/`smoothC`/`sampleIdeal`, nested O(N²) loops, allocations).
2. Cache hasil query `track.getCurvatureAt`, `track.getTargetSpeedKmh`, `track.getIdealLaneAt`, `track.getHalfWidthAt` per mobil per tick bila dipanggil berulang, serta ganti pembagian `/ L` berulang dengan perkalian `* invL`.
3. Hindari alokasi array/object sementara di dalam loop `step()` (gunakan buffer `Float32Array`/`Int16Array` yang sudah dialokasi saat `createRaceAI`).
4. Precompute konstanta/flag yang invariable di luar loop `for (let i = 0; i < n; i++)`.
5. Pertahankan **100% paritas perilaku AI**, racecraft, determinisme RNG, slipstream, overtaking, defending, dan track limits.

## Kriteria Lulus
- Benchmark `createRaceAI.step(0.05) × 1000` lebih cepat signifikan dibanding 201.09 ms dengan output deterministik identik.
- `tsc --noEmit` lulus dan uji regresi AI/sim lulus.
- `npm run build` lulus (atau terverifikasi bersama batch).

## Catatan Hasil
- **Benchmark sebelum**: `218.35 ms` (`check-ai-parity.ts`) / `201.09–213.27 ms` (`profile-android.ts`) untuk `createRaceAI.step(0.05) × 1000` (22 mobil).
- **Benchmark sesudah**: **`116.67 ms`** (**1.87× lebih cepat / −46.6% waktu CPU**).
- **Paritas deterministik**: `max parity diff vs baseline: 0` (identik hingga 9 desimal di semua 22 mobil setelah 1.000 step).
- **Perubahan utama** (`src/sim/driverAI.ts`):
  - Precompute konstanta offset jarak (`d15..d145 = .../L`) & cache 5 bobot `Math.exp` per nilai `simDt`.
  - Hoist `adaptiveOut` untuk menghapus alokasi objek 22×/step.
  - Precompute buffer flat `Float64Array`/`Float32Array`/`Uint8Array` per step & cache daftar tetangga dekat (`|dm| < 95m`) dalam `nearbyIdx`/`nearbyDm`, memangkas loop Bagian 7, 8b, 9, 11 dari O(22) menjadi O(tetangga dekat).
  - Pindahkan `smoothC` untuk keausan ban ke dalam `if (wearFactor > 0.1)` dan reuse `vNow` serta `halfW`.
- **Bug tertangkap & diperbaiki**: Kondisi guard Bagian 9 (`dm <= -7.0 && dm >= 7.0`) langsung diperbaiki menjadi `dm <= -7.0 || dm >= yieldDmMax`.
- **Verifikasi**: `tsc --noEmit` lulus, `scratch/check-ai-parity.ts` diff `0`.
