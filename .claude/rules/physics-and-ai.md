---
paths:
  - "src/sim/driverAI.ts"
  - "src/sim/f1Physics.ts"
  - "src/sim/aiPolicy.ts"
  - "src/sim/strategyPolicy.ts"
  - "src/sim/raceRules.ts"
  - "src/sim/raceDirector.ts"
  - "src/sim/weather.ts"
  - "src/sim/weekend.ts"
  - "src/sim/tyreAllocation.ts"
  - "src/sim/teamStrategy.ts"
  - "src/sim/teamRadio.ts"
  - "scripts/**"
---

# Rules: Physics, Race Rules & CMA-ES AI

- **Sinkronisasi fisika 3D vs Headless:** Jika mengubah rumus kecepatan, keausan ban, efek setup/R&D, `carPerf`, confidence, atau grip cuaca di `src/sim/f1Physics.ts` atau loop 3D `src/main.ts`, pastikan input & formula di `src/sim/fastSessionSim.ts` tetap selaras.
- **AI terlatih CMA-ES:** Hormati struktur 27 gen pada `aiPolicy.ts` / `driverAI.ts` dan policy strategi di `strategyPolicy.ts`. Jangan merusak parameter hasil training tanpa re-audit.
- **Aturan FIA 2026:** Konsultasikan `MECHANICS_AND_RULES.md` bila menyentuh aturan tyre allocation, Sprint Qualifying, mandatory compounds, track limits, atau Safety Car/Red Flag.
- **Audit balance wajib setelah edit:**
  - `npx tsc --noEmit` dan `npm run build`
  - `node scratch/full-race-audit.mjs` (Bahrain default; untuk perubahan lintas sirkuit uji juga `--melbourne`, `--shanghai`, `--austria`, `--circuit=monza`, `--circuit=madrid`) — target 4/4 `ALL METRICS BALANCED & REALISTIC`.
  - `npm run check:career` bila menyentuh `fastSessionSim.ts`, `weekend.ts`, `tyreAllocation.ts`, atau `raceRules.ts`.
