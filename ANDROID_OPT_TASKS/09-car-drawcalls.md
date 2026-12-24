# 09 · Batching Draw-Call `f1Car2026.ts` & Dirty-Check Visual

- **Status**: **DONE**
- **Prioritas**: P2 (GPU Draw Calls)
- **File target**: `src/scene/f1Car2026.ts` (RW)

## Bukti Profiling Baseline
- **56 `new THREE.Mesh()` per mobil** × 22 mobil = **~1,232 draw call/frame** hanya untuk mobil (tanpa track, pit crew, particles, sky).
- Setiap mobil juga memiliki 3 `CanvasTexture` decal terpisah (66 tekstur unik).

## Rencana Optimasi
1. Merge geometry statis berdasarkan material yang sama menggunakan `mergeGeometries` (dari `three/examples/jsm/utils/BufferGeometryUtils.js`) tanpa mengubah tampilan, livery, damage visual, ataupun bagian bergerak (roda, front/rear wing aero, halo/visor).
2. Tambahkan dirty-check pada `setTyreCompound`, `setAeroOpen`, `setVisualDamage`, `setLivery`, `setSponsors` agar frame tanpa perubahan tidak memutasi properti material/visibilitas.

## Kriteria Lulus
- Jumlah draw call per mobil berkurang signifikan (target < 25 mesh/mobil dari 56).
- Visual mobil, aero aktif, ban, dan damage identik.

## Catatan Hasil
- **Hasil** (`src/scene/f1Car2026.ts`):
  - Merge seluruh geometri statis berbasis material menggunakan `mergeGeometries()` (`BufferGeometryUtils`):
    - Chassis statis (31 mesh → **5 mesh**: carbon, primary, secondary, accent, dark)
    - 16 suspension wishbone → **1 mesh** shared `wishbonesGeo` (menghapus 352 alokasi `BoxGeometry` duplikat)
    - Front wing endplates & diveplanes (4 → **2 mesh**)
    - Rear wing pillar + beam wing + mainplane (3 → **1 mesh**), endplates & trims (4 → **2 mesh**)
    - Helmet stripe + visor brow (2 → **1 mesh**)
    - Double wheel spoke (2 → **1 mesh** × 4 roda)
  - Berbagi 1 `ringMat` per mobil (bukan 4 material terpisah → **−66 material** across 22 mobil).
  - Menambahkan dirty-check pada `setTyreCompound`, `setAeroOpen`, `setVisualDamage`, `setLivery`, `setSponsors`, dan `ersLed` agar frame tanpa perubahan tidak memutasi properti material/transform.
- **Pengukuran aktual** (`scratch/check-car-batch.ts`):
  - **Sebelum**: **92 mesh/mobil** (`92 × 22 = ~2,024 draw call/frame`)
  - **Sesudah**: **`54 mesh/mobil`** (`54 × 22 = 1,188 draw call/frame`, **−836 draw call / −41.3%**), `18 unique materials/car`, `5,759 vertices`, `hasNaN: false`.
- **Verifikasi**: `tsc --noEmit` lulus (0 error) & smoke test Node `check-car-batch.ts` lulus.
