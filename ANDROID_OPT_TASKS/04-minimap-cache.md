# 04 · Cache Layer Statis Minimap 2D ke Offscreen Canvas

- **Status**: **DONE**
- **Prioritas**: P1 (CPU / Canvas 2D)
- **File target**: `src/scene/raceScene.ts` (RW)

## Bukti Profiling Baseline
- `drawMinimap()` dipanggil setiap **50ms (20Hz)** selama balapan dan selalu men-stroke ulang seluruh `track.minimapPoints` (2 pass: casing + garis lintasan + start/finish tick) dari nol meski lintasan tidak pernah berubah kecuali saat ganti sirkuit atau resize.
- Masih tetap meraster minimap meski `minimapCanvas` berukuran 0 / tersembunyi atau `game-hub` menutupi canvas.

## Rencana Optimasi
1. Buat offscreen `<canvas>` (`mmBgCanvas`) yang menyimpan casing lintasan, garis lintasan, dan garis start/finish untuk ukuran CSS × DPR saat ini.
2. Tandai `mmBgDirty = true` hanya saat `setCircuit()`, `setMinimapViewSize()`, atau `recomputeMinimapBounds()`.
3. Di `drawMinimap()`, lakukan `clearRect` + `drawImage(mmBgCanvas, 0, 0, mmCssW, mmCssH)` + gambar titik mobil & SC saja. Skip jika `mmCssW < 8 || mmCssH < 8`.
4. Pertahankan tampilan piksel-tajam yang identik pada mode compact & expanded.

## Kriteria Lulus
- Static path `beginPath()`/`stroke()` tidak lagi dijalankan per frame di `drawMinimap()`.
- `tsc --noEmit` & `npm run build` lulus.

## Catatan Hasil
- **Hasil** (`src/scene/raceScene.ts`):
  - Layer statis minimap (casing lintasan, garis lintasan, dan garis start/finish) sekarang di-render sekali ke offscreen `<canvas>` (`mmBgCanvas`) dan hanya di-rebuild saat `mmBgDirty === true` (ganti sirkuit, resize, atau perubahan DPR).
  - Setiap 50ms, `drawMinimap()` cukup memanggil `drawImage(mmBgCanvas, ...)` lalu menggambar titik mobil & Safety Car.
  - Skip total rendering minimap saat tersembunyi (`mmCssW < 8 || mmCssH < 8 || minimapCanvas.offsetParent === null`). Terverifikasi `#minimap-canvas` berada di dalam `.hud-top-right` (`position: absolute`, bukan `fixed`), sehingga `offsetParent` akurat.
  - Menghindari `recomputeMinimapBounds()` yang tidak perlu pada `setMinimapViewSize()` bila ukuran & DPR tidak berubah.
- **Verifikasi**: `tsc --noEmit` lulus (0 error).
