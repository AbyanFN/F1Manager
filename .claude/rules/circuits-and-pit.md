---
paths:
  - "src/scene/*Track.ts"
  - "src/scene/*TrackData.ts"
  - "src/sim/*Geometry.ts"
  - "src/scene/pitTiming.ts"
  - "src/scene/trackShared.ts"
  - "src/scene/circuitTracks.ts"
  - "src/scene/raceScene.ts"
  - "src/scene/pitCrew.ts"
---

# Rules: Circuits, Pit Lane, Safety Car & Garage 3D

- **Standar wajib:** Baca bagian relevan di `TRACK_PIT_STANDARDS.md` sebelum mengubah pit lane, animasi pit stop, Safety Car, garage bay 3D, atau membangun sirkuit baru R17–R24.
- **Referensi kanonik (hemat konteks):** Jangan membaca seluruh 16 `*Track.ts` / `*Geometry.ts`. Gunakan hanya:
  - `src/scene/monzaTrack.ts` untuk sirkuit dengan pit lane standar (`pitSide`).
  - `src/scene/madridTrack.ts` untuk sirkuit dengan pit lane custom OSM (`samplePitFrame`).
  - `src/scene/trackShared.ts` dan `src/scene/pitTiming.ts` untuk helper bersama.
- **Wrap-safe pit math:** Selalu gunakan helper di `src/scene/pitTiming.ts` (`wrapPitT`, `pitFwdT`, `inPitArc`, `isBeforePitWall`, `isPastPitWall`, dll.). Jangan menulis perbandingan raw `t` melintasi seam `0/1` untuk entry/wall/exit.
- **Kontrak sirkuit 3D:** Kembalikan objek kompatibel `BahrainTrack`. Gunakan `buildTeamGarageBays()` untuk garage bay 3D, `validateIndexedGeometries()` untuk verifikasi mesh, dan pastikan disposal bersih via `disposeObjectTree()`.
- **Hot-loop 3D:** Di dalam `simulate()` dan `animate()` (`src/scene/raceScene.ts`), **0 alokasi GC baru** per frame (hindari `new THREE.Vector3()`, `.map()`, `.filter()`, object literal baru).
- **Wiring sirkuit baru (3 tempat wajib):**
  1. `src/scene/circuitTracks.ts` (`CircuitId`, `CIRCUITS`, `CIRCUIT_BY_ROUND`, dynamic import `loadCircuitTrack`).
  2. `src/config/calendar2026.ts` (`trackLengthM`, `is3dReady: true`).
  3. `scripts/full-race-audit.ts` (`AUDIT_CIRCUITS.<id>`).
- **Verifikasi wajib setelah edit:**
  - `npx tsc --noEmit` dan `npm run build`
  - `node scratch/check-pit-timing.mjs` (untuk perubahan pit/SC/wrap-around)
  - `node scratch/check-<circuit>-scene.mjs` (0 terrain poke-through & 0 corridor obstruction)
  - `node scratch/full-race-audit.mjs --circuit=<id>` (4/4 `ALL METRICS BALANCED & REALISTIC`)
