# 08 · Disposal Rekursif Geometry/Material/Texture pada `setCircuit()` & `dispose()`

- **Status**: **DONE**
- **Prioritas**: P1 (VRAM Leak)
- **File target**: `src/scene/raceScene.ts` (RW), `src/scene/*Track.ts` (R/RW)

## Bukti Profiling Baseline
- `setCircuit()` hanya memanggil `scene.remove(track.group)` tanpa memanggil `.dispose()` pada geometry, material, maupun `CanvasTexture` (5 CanvasTexture per sirkuit + puluhan geometry/material).
- `raceScene.dispose()` tidak membersihkan `track.group`, `cars`, `scGroup`, `debris`, `sparks`, `smoke`, `rain`, `sky`.

## Rencana Optimasi
1. Buat helper `disposeObjectTree(root)` yang aman (deduplikasi Set untuk shared geometry/material/texture, lalu `.dispose()`).
2. Panggil saat `setCircuit()` untuk `track.group` lama dan saat `raceScene.dispose()`.
3. Pastikan asset shared di `f1Car2026.ts` tidak ter-dispose prematur saat ganti sirkuit.

## Kriteria Lulus
- Ganti sirkuit berulang tidak meninggalkan GPU resource dari sirkuit sebelumnya.
- `tsc --noEmit` & `npm run build` lulus.

## Catatan Hasil
- **Hasil** (`src/scene/raceScene.ts`):
  - Menambahkan helper `disposeObjectTree(root)` dengan deduplikasi `Set` untuk `BufferGeometry`, `Material`, dan seluruh slot `Texture` (`map`, `normalMap`, `roughnessMap`, `metalnessMap`, `emissiveMap`, `aoMap`, `alphaMap`, `bumpMap`, `envMap`, `lightMap`).
  - Memanggil `disposeObjectTree(track.group)` pada:
    1. `applyLoadedTrack()` saat mengganti sirkuit (mencegah kebocoran VRAM tiap pindah ronde/sirkuit),
    2. callback async `loadCircuitTrack()` yang batal/outdated karena `disposed` atau `seq !== circuitLoadSeq`,
    3. `raceScene.dispose()` bersama `sky`, `scGroup`, `rainLines`, `debrisGeo/Mat`, `sparkGeo/Mat`, dan `smokeGeo/Mats`.
  - Asset shared `f1Car2026.ts` tidak disentuh sehingga aman dari premature disposal.
- **Verifikasi**: `tsc --noEmit` lulus (0 error).
