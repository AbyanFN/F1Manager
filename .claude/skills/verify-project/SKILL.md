---
name: verify-project
description: Jalankan verifikasi build & tes sesuai file yang berubah (tsc, vite build, check:career, pit timing, circuit audit) dan laporkan tabel pass/fail ringkas.
---

Jalankan verifikasi proyek dengan sintaks Windows PowerShell 5.1 (**gunakan `;` dan cek `$LASTEXITCODE`, jangan pakai `&&`**). Untuk menghindari banjir log di konteks utama, delegasikan eksekusi berat ke subagent **`audit-runner`** bila tersedia.

1. Wajib selalu:
   - `npx tsc --noEmit`
   - `if ($LASTEXITCODE -eq 0) { npm run build }`
2. Cek kondisional berdasarkan file yang berubah:
   - Jika menyentuh `src/sim/career*`, `src/sim/carDevelopment.ts`, `src/sim/aiTeamPrincipal.ts`, `src/sim/fastSessionSim.ts`, `src/ui/gameMenu.ts`, atau fitur off-track: jalankan `npm run check:career`.
   - Jika menyentuh `src/scene/pitTiming.ts`, `src/scene/pitCrew.ts`, `src/scene/raceScene.ts`, atau pit/SC di `*Track.ts`: jalankan `node scratch/check-pit-timing.mjs` (rebuild dulu via `esbuild` bila `scratch/check-pit-timing.mjs` usang dibanding `src/`).
   - Jika menyentuh sirkuit spesifik (`<id>Track.ts` / `<id>Geometry.ts`): jalankan `node scratch/check-<id>-scene.mjs` (bila ada) dan `node scratch/full-race-audit.mjs --circuit=<id>`.
   - Jika menyentuh fisika/AI (`driverAI.ts`, `f1Physics.ts`, `aiPolicy.ts`, `strategyPolicy.ts`): jalankan `node scratch/full-race-audit.mjs` (dan sirkuit terdampak).
3. Laporkan hasil dalam tabel ringkas:
   | Check | Exit | Ringkasan / Metrik Kunci / Error |
   Jangan menempelkan stdout penuh yang lolos. Jika ada kegagalan, tampilkan hanya baris error penting.
