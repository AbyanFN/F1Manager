# 07 · Code-Splitting Sirkuit & `manualChunks` Vite

- **Status**: **DONE**
- **Prioritas**: P1 (Bundle / Cold Start)
- **File target**: `vite.config.ts` (RW), `src/scene/circuitTracks.ts` (RW), `src/scene/raceScene.ts` (RW)

## Bukti Profiling Baseline
- `dist/assets/index-*.js` = **1,489.50 kB** (gzip **462.05 kB**) dalam 1 chunk tunggal (`three` 1,283.9 KB source + 4 sirkuit 225.7 KB + `podiumCeremony` 42.9 KB + `gameMenu` 307.3 KB + `main` 247.7 KB).

## Rencana Optimasi
1. Pisahkan `three` ke chunk vendor di `vite.config.ts` (`manualChunks`).
2. Gunakan dynamic `import()` async untuk memuat sirkuit (`bahrainTrack`, `austriaTrack`, `melbourneTrack`, `shanghaiTrack`) dan `podiumCeremony` hanya saat dibutuhkan.
3. Pertahankan API transisi `setCircuit()` tanpa race condition.

## Kriteria Lulus
- Initial app chunk turun drastis & tidak ada lagi warning chunk > 500 kB untuk app code.
- `tsc --noEmit` & `npm run build` lulus.

## Catatan Hasil
- **Sebelum**: 1 chunk monolitik `dist/assets/index-BH0r95Zc.js` = **1,491.78 kB** (gzip **463.12 kB**).
- **Sesudah** (`vite.config.ts`, `src/scene/circuitTracks.ts`, `src/scene/raceScene.ts`):
  - `dist/assets/index-bZ0URlDY.js`: **`325.10 kB`** (gzip **`116.57 kB`**) — **−78.2%** ukuran chunk app awal!
  - `dist/assets/three-vendor-DaXzZ-pz.js`: `506.39 kB` (gzip `127.35 kB`) — cache vendor terpisah.
  - `dist/assets/game-menu-BKWiMln0.js`: `506.56 kB` (gzip `164.41 kB`) — chunk menu terpisah.
  - Lazy chunks (on-demand): `podiumCeremony` `18.69 kB`, `austriaTrack` `36.15 kB`, `melbourneTrack` `46.09 kB`, `shanghaiTrack` `48.67 kB` (**149.60 kB** / gzip `57.00 kB` ditunda dari boot awal).
  - Transisi `setCircuit()` dan `startVictoryCeremony()` dilindungi sequence token (`circuitLoadSeq`, `ceremonyReqSeq`, `disposed`) agar bebas race condition.
  - `tsc --noEmit` & `npm run build` lulus dalam **3.69s** (sebelumnya 5.09s).
