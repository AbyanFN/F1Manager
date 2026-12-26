---
paths:
  - "src/sim/career*.ts"
  - "src/sim/carDevelopment.ts"
  - "src/sim/aiTeamPrincipal.ts"
  - "src/sim/fastSessionSim.ts"
  - "src/sim/sponsorship.ts"
  - "src/sim/recruitment.ts"
  - "src/sim/staffMarket.ts"
  - "src/sim/pressureAndTargets.ts"
  - "src/sim/negotiationEngine.ts"
  - "src/sim/commercialEngine.ts"
  - "src/sim/greyAreaInnovation.ts"
  - "src/sim/powertrainProgram.ts"
  - "src/sim/paddockEvents.ts"
  - "src/sim/driverDevelopment.ts"
  - "src/sim/driverHistory.ts"
  - "src/sim/feederSeries.ts"
  - "src/sim/regenGenerator.ts"
---

# Rules: Career State, Off-Track Sim & AI Team Principal

- **Kompatibilitas save lama (wajib merge-safe):** Setiap field baru di `CareerStateV2` (`f1manager2026.career.v2` / migrasi `v1`) wajib punya default di `buildCareerBase()` dan fungsi `normalize*()` yang dipanggil di `loadCareerState()`. Save lama tidak boleh crash atau mereset data negatif/valid (mis. nilai Cost Cap / delta proposal).
- **Idempotensi tick & race-end:** Semua operasi harian/mingguan di `careerClock.advanceOneDay` dan pasca-balapan di `recordCareerGP` / `advanceCareerRound` wajib dijaga key idempotensi (`lastWeeklyIso`, `lastRaceKey`, `appliedSeason`, dsb.) agar reload/re-run tidak membayar atau memotong dua kali.
- **RNG deterministik:** Jangan pakai `Math.random()` di `fastSessionSim.ts`, `aiTeamPrincipal.ts`, atau simulasi deterministik lain — gunakan seeded RNG (`seededUnit(seed)`).
- **Isolasi state AI vs pemain:** Modul `aiTeamPrincipal.ts` hanya mengelola tim AI; jangan pernah memodifikasi `greyAreaProgram` atau roster milik pemain secara langsung (interaksi dilakukan lewat `suspiciousRivals`, tekanan kontrak/bid, atau email inbox).
- **`src/config/regulations.ts` developer-only:** Jangan mengekspos mutasi regulasi dev ke UI pemain.
- **Verifikasi wajib setelah edit:**
  - `npx tsc --noEmit` dan `npm run build`
  - `npm run check:career` (wajib exit 0; tes deterministik R4 2026 → R24 2030, migrasi save, Fast Sim 24 mobil, dan regresi AI TP).
