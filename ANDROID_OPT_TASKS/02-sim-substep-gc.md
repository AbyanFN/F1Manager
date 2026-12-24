# 02 · Eliminasi Alokasi GC di `simulate()` & `animate()` (`raceScene.ts`)

- **Status**: **DONE**
- **Prioritas**: P0 (CPU / GC)
- **File target**: `src/scene/raceScene.ts` (RW)

## Bukti Profiling Baseline
- `simulate(h)` dipanggil hingga **24× per frame** pada kecepatan 30× dan mengalokasikan:
  - `new Float32Array(carCount)` (`liveBaseSpeed`)
  - `new Int16Array(carCount).fill(-1)` (`queueAhead`)
  - `[]` (`activeQueue`)
  - `new Map<string, number>()` (`boxOccupantByTeam`)
  - `new Map<string, number>()` (`exitNearBoxByTeam`)
- `animate()` mengalokasikan per frame:
  - `new Map<string, number>()` (`activePriority`)
  - `new Map<string, boolean>()` (`hasSecondQueued`)
  - `new THREE.Vector3(0, 0.8, 0)` di kamera TV
  - `cars[i].root.position.clone()` di partikel spray/smoke/lockup (hingga 22× tiap 55ms saat hujan)
  - `origin.add(new THREE.Vector3(...))` di `spawnDebris` / `spawnSparks`.

## Rencana Optimasi
1. Hoist seluruh TypedArray, Array, Map, dan `THREE.Vector3` scratch buffer ke scope closure `createRaceScene`, lalu `.clear()` / `.fill(-1)` / `.length = 0` per tick.
2. Hilangkan seluruh `new THREE.Vector3` dan `.clone()` di dalam `animate()`, `spawnDebris`, `spawnSparks`, dan kamera TV.
3. Pertahankan 100% perilaku fisika, pit double-stack, partikel, dan kamera.

## Kriteria Lulus
- Nol alokasi `Map`/`Float32Array`/`Int16Array`/`Vector3` di hot-path `simulate()` dan `animate()` (dicek via grep & benchmark).
- `tsc --noEmit` & `npm run build` lulus.

## Catatan Hasil
- **Hasil**: Seluruh alokasi di hot-path `simulate()` (hingga 24×/frame @ 30×), `animate()`, `spawnDebris()`, `spawnSparks()`, dan `spawnSmoke()` telah dieliminasi.
  - Hoist `liveBaseSpeed`, `queueAhead`, `activeQueue`, `boxOccupantByTeam`, `exitNearBoxByTeam`, `activePriority`, `hasSecondQueued`, `activeStopPool`, dan `particleOriginTmp` ke scope closure `createRaceScene`.
  - Reuse object `ActivePitStopInfo` per tim di `activeStopPool`.
  - Ganti `origin.add(new THREE.Vector3(...))` dan `cars[i].root.position.clone()` serta `desiredLook.copy(carPos).add(new THREE.Vector3(0, 0.8, 0))` dengan `.set(...)` / scratch vector.
- **Verifikasi**: Audit `Select-String` mengonfirmasi **0** alokasi `Map`/`Float32Array`/`Int16Array`/`Vector3`/`.clone()` di dalam loop `simulate()` & `animate()`. `tsc --noEmit` lulus (0 error).
