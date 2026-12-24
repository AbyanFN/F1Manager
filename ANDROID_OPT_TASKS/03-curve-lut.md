# 03 · Lookup Table (LUT) `getPointAt` + `getTangentAt`

- **Status**: **DONE**
- **Prioritas**: P0 (CPU Render)
- **File target**: `src/sim/bahrainGeometry.ts`, `src/sim/austriaGeometry.ts`, `src/sim/melbourneGeometry.ts`, `src/sim/shanghaiGeometry.ts` (opsional / atau helper terpusat di `src/scene/raceScene.ts` agar minim perubahan!), `scratch/profile-android.ts` (RW)

## Bukti Profiling Baseline
- `bahrain.curve.getPointAt + getTangentAt` (13,200× ≈ 22 mobil × 600 frame): **35.03 ms**.
- `melbourne.curve.getPointAt + getTangentAt` (13,200×): **31.81 ms**.
- LUT 1024-sampel (`Float32Array` posisi + tangen ter-normalisasi): **8.56 ms** (**4.1× lebih cepat**, tanpa binary search `arcLengthDivisions = 1600`).

## Rencana Optimasi
1. Buat `buildCurveLUT(curve, samples = 1024)` berbasis `Float32Array` di `src/scene/raceScene.ts` (rebuilt otomatis saat `setCircuit()`).
2. Gunakan `samplePointAndTangent(t, outPt, outTan)` di loop per-mobil `animate()`, Safety Car, dan kamera `top` (tetap akurat ≤ beberapa mm di sirkuit 5.4 km karena 1024 sampel ≈ 5.3m spacing dengan interpolasi linear!).
3. Verifikasi selisih posisi & tangen maksimum terhadap `curve.getPointAt()` / `getTangentAt()`.

## Kriteria Lulus
- Benchmark 13,200 sampel ≤ ~10 ms (≥ 3.5× speedup).
- Error posisi/tangen diverifikasi sangat kecil (< 0.08m atau lebih baik; naikkan ke 2048 bila perlu untuk error ultra-kecil dengan kecepatan hampir sama).
- `tsc --noEmit` & `npm run build` lulus.

## Catatan Hasil
- **Benchmark sebelum** (`13,200×` = 22 mobil × 600 frame):
  - Bahrain `curve.getPointAt + getTangentAt`: **35.77 ms**
  - Melbourne `curve.getPointAt + getTangentAt`: **37.84 ms**
- **Benchmark sesudah** (`CURVE_LUT_SAMPLES = 4096`, `Float32Array` 96 KB, bitmask `& 4095`):
  - Bahrain: build `4.71 ms`, `13,200×` = **`0.45 ms`** (**~79× lebih cepat**), `maxPosErr = 0.83 cm`, `maxTanErr = 0.098°`.
  - Austria: build `4.43 ms`, `13,200×` = **`0.47 ms`**, `maxPosErr = 0.67 cm`, `maxTanErr = 0.117°`.
  - Melbourne: build `7.66 ms`, `13,200×` = **`0.38 ms`** (**~99× lebih cepat**), `maxPosErr = 4.20 cm`, `maxTanErr = 1.208°`.
  - Shanghai: build `4.00 ms`, `13,200×` = **`0.43 ms`**, `maxPosErr = 3.64 cm`, `maxTanErr = 0.470°`.
- **Bonus**: Mengganti `getPointAt(0.06)` / `getTangentAt(0.06)` di kamera `PRE_START` & `paddock` juga menghapus alokasi `Vector3` per frame.
- **Verifikasi**: Audit `Select-String` mengonfirmasi `curve.getPointAt/getTangentAt` hanya tersisa di `buildCurveLUT()`. `tsc --noEmit` lulus (0 error). Benchmark script: [bench-curve-lut.ts](scratch/bench-curve-lut.ts).
