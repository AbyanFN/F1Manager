# AGENT TASK HANDOFF — Off-Track F1 Management Systems (`v0.4.1`, Fase 1–5 SELESAI)

> **STATUS (2026-12-17): FASE 1, FASE 2, FASE 3 & FASE 4 SELESAI & TERVERIFIKASI. RILIS `0.4.0` SUDAH DI-BUMP.**
> - **Fase 1–3:** `src/data/driversDatabase.ts` (109 pembalap), `src/data/engineersDatabase.ts` (51 Car + 35 Race Engineers), `src/data/sponsorsDatabase.ts` (24 sponsor), `src/sim/careerState.ts`, `src/sim/careerClock.ts`, `src/sim/carDevelopment.ts`, `src/sim/sponsorship.ts`; test regresi `scratch/check-offtrack-phase1.ts` (0 failures), `scratch/check-car-dev.ts` (0 failures / 69 checks), `scratch/check-sponsorship.ts` (0 failures / 60 checks).
> - **Fase 4 (BARU — SELESAI):** `src/sim/recruitment.ts` (scouting + Fog-of-War, FIA Super Licence, negosiasi kontrak, promosi akademi, rookie FP1), `src/sim/staffMarket.ts` (hire Car/Race Engineer, Gardening Leave, affinity, radio info), `src/sim/teamRadio.ts` (map dinamis `setActiveEngineers`/`setDriverSurnames` + scaling emosi), `src/sim/weekend.ts` (`setRaceEngineerBoost`, `setGridPenalties` + grid copy, rookie FP1 slot), wiring `src/main.ts` (`syncPlayerRosterFromCareer()`, extended `syncSponsorsAndCrewFromCareer()`, `processFp1RookieSession` di `onStartOrResumeRace`), UI Drivers/Staff FUNGSIONAL di `src/ui/gameMenu.ts`, CSS Fase 4, konsolidasi test `scratch/check-offtrack.ts` (**152 checks, 0 failures**).
> - **Verifikasi Final `0.4.0` (semua lulus):**
>   - `npx tsc --noEmit` → exit `0`.
>   - `npm run build` → exit `0` (`43 modules transformed`, `built in 3.81s`, JS `1,093.67 kB / gzip 327.15 kB`, CSS `74.97 kB / gzip 14.76 kB`, `index.html 74.80 kB / gzip 12.85 kB`).
>   - `node scratch/check-offtrack.mjs` → `Checks: 152 · Failures: 0` → `OFFTRACK PHASE 1–4 ALL CHECKS PASSED`.
>   - `node scratch/check-offtrack-phase1.mjs` / `check-car-dev.mjs` / `check-sponsorship.mjs` → `Failures: 0` (regresi).
>   - `node scratch/full-race-audit.mjs` (Bahrain) → **4/4 `ALL METRICS BALANCED & REALISTIC ✓`**.
> - **Rilis:** `package.json` + `package-lock.json` = **`0.4.0`**; `CHANGELOG.md` final `[0.4.0] — 2026-12-17` (Phase 1–4); `DEV_LOG.md` Bagian 8–11 (Fase 1–4); `README.md` modul off-track + skrip smoke test.
> - **FASE 5 — SELESAI (2026-12-17, rilis `0.4.1`):** Feature Simulation Harness — `scratch/feature-sim.ts` (1.983 baris → `scratch/feature-sim.mjs` 230.3kb), `scratch/feature-sim.config.json` (tur default 34 action + 5 auto round, 59 expectation + 1 expected-fail), `scratch/feature-sim.scenarios/` (`01-season-cycle` 40 exp, `02-youth-academy` 45 exp + 1 expected-fail, `03-staff-radio-weekend` 61 exp + 1 expected-fail). **Tidak ada perubahan mekanik `src/`**; versi `package.json` + `package-lock.json` = `0.4.1`; `CHANGELOG.md` `[0.4.1] — 2026-12-17`; `DEV_LOG.md` Bagian 12; `README.md` bagian Skrip Headless. Detail implementasi & nomor baris: **Bagian 6.4** + `DEV_LOG.md` Bagian 12.

---

## 0. ATURAN WAJIB — Baca/Ubah File & Teknis

> **JANGAN baca seluruh repository / scan glob massal / `read_file` penuh `src/main.ts` atau `src/scene/raceScene.ts`.** Gunakan rentang baris presisi atau `Select-String -Context` sangat sempit.

### A. File yang boleh dibaca/diubah
| File | Status | Rentang / Catatan |
| :--- | :---: | :--- |
| `src/data/driversDatabase.ts` | READ + EDIT (jika perlu) | Selesai, full. Ekspor: `DRIVERS_DATABASE`, `getDriverDbById`, `getDriverDbByCode`, `getDriversByTier`, `isSuperLicenceEligible`, `getDynamicSurnameMap`, `DriverDbEntry`, `DriverTier`. |
| `src/data/engineersDatabase.ts` | READ + EDIT (jika perlu) | Selesai, full. Ekspor: `CAR_ENGINEERS_DATABASE`, `RACE_ENGINEERS_DATABASE`, `getCarEngineerById`, `getRaceEngineerById`, `computeCarEngineerRatings`, `computeRaceEngineerRatings`, `CarEngineerDbEntry`, `RaceEngineerDbEntry`, `CarEngineerRole`. |
| `src/data/sponsorsDatabase.ts` | READ + EDIT (jika perlu) | Selesai, full. Ekspor: `SPONSORS_DATABASE`, `getSponsorById`, `getSponsorsByTier`, `SponsorDbEntry`, `SponsorTier`, `SponsorTargetKind`, `SponsorTechPerk`. |

| `src/sim/careerState.ts` | READ + EDIT | Selesai, full. **Baca interface & helper sebelum menulis modul Fase 3–4.** |
| `src/sim/careerClock.ts` | READ + EDIT | Selesai, full. Penyelesaian R&D/manufaktur/gardening leave/scouting/PR obligation sudah ada — modul baru cukup mengisi queue/project. |
| `src/sim/carDevelopment.ts` | READ + EDIT | **BARU (Fase 2, 611 baris).** Ekspor: `computeCarProfile`, `previewRdProject`, `startRdProject`, `orderManufacture`, `fitPartToCar`, `applyPostRaceCarDamage`, `applySessionPuWear`, `getCarPuWearPct`, `swapPuComponent`, `buyExtraPuComponent`, `resetPendingGridPenalty`, `getPitCrewBaseSec`, `getMfgDiscountPct`, `getRdSpeedBonusPct` + tipe terkait. |
| `src/sim/sponsorship.ts` | READ + EDIT | **BARU (Fase 3, 404 baris).** Ekspor: `getAvailableSponsorOffers`, `buildSponsorConfig`, `signSponsorDeal`, `evaluateWeekendSponsors`, `resolveObligation` + tipe `SponsorQualResult`, `SponsorRaceResult`, `SignSponsorResult`, `SponsorEvaluationEntry`, `SponsorWeekendEvaluation`, `ResolveObligationResult`. |
| `src/sim/recruitment.ts` | READ + EDIT | **BARU (Fase 4).** Ekspor: `getScoutDurationDays`, `getMaxAcademySlots`, `isDriverScouted`, `isCarEngineerScouted`, `isRaceEngineerScouted`, `getDisplayedDriverInfo`, `getDisplayedCarEngineer`, `getDisplayedRaceEngineer`, `startScoutDriver`, `startScoutEngineer`, `canSignMainSeat`, `canSignReserve`, `canJoinAcademy`, `swapTeamDriver`, `getExpectedDriverSalary`, `createDriverNegotiation`, `resolveDriverNegotiation`, `getActiveDriverEntry`, `promoteFromAcademy`, `setFp1RookieDuty`, `processFp1RookieSession` + tipe terkait. |
| `src/sim/staffMarket.ts` | READ + EDIT | **BARU (Fase 4).** Ekspor: `hireCarEngineer`, `hireRaceEngineer`, `getDriverEngineerAffinity`, `increaseRaceEngineerAffinity`, `getRaceEngineerInfoForDriver`, `getCarEngineerRatingsAggregate` + tipe `HireEngineerResult`, `RaceEngineerRadioInfo`, `CarEngineerRatingsAggregate`. |
| `src/ui/gameMenu.ts` | READ + EDIT | Full (~2420 baris). `renderDriverNegotiationPanel` **L311**, `renderCarMarketRow` **L353**, `renderRaceMarketRow` **L387**, `renderStaffMarket` **L417**; `renderDriversTab` **L1274**, `renderStaffTab` **L1442**, `renderBoardTab` **L1563**, `renderFinancesTab` **L1608**; `attachDynamicListeners` **L1914** (Fase 2 mulai ~L2040, Fase 3 **L2123–2144**, Fase 4 **L2145–2257**); `recordRaceResult` **L2313** (`increaseRaceEngineerAffinity` L2350), `recordSprintResult` **L2357**, `getCarPerformanceProfile` **L2401**. |
| `src/types.ts` | READ + EDIT | Full. `CarPerformanceProfile`, `DriverState.gridPenaltyPlaces?`, `dbId?`, `SponsorConfig` sudah ada. |
| `src/config/regulations.ts` | **READ-ONLY** | Full. Jangan ekspos `REGULATIONS_2027_PREVIEW` ke UI pemain. |
| `src/config/calendar2026.ts` | **READ-ONLY** | L1–L90 saja (`CalendarRound2026`, `CALENDAR_2026`, `getRound`, `GP_POINTS`, `SPRINT_POINTS`). |
| `src/sim/teamRadio.ts` | READ + EDIT | **L1–L160** (`ENGINEER_BY_DRIVER`, `SURNAME_BY_CODE`, `ActiveEngineerInfo`, `setActiveEngineers` L75, `setDriverSurnames` L79, `adjustDriverEmotion` L85, `getEng`/`getSurname` di dalam `createTeamRadioSystem`). |
| `src/sim/f1Physics.ts` | READ + EDIT | Sudah diubah Fase 2 (`carPerf?` L24, `puWearPct?` L26, termal L262, `cornerPerf` L366, wear divisor L384). Fase 3–5 tidak perlu ubah fisika lagi. |
| `src/sim/weekend.ts` | READ + EDIT | Closure state Fase 4 **L114–120**; `evaluateSetup` **L137**; `simulateRemainingSession` **L273**; `notifyLapCrossed` **L402**; return object **L341+** (`getStartingGridOrder` **L438**, `setRaceEngineerBoost` **L454**, `setGridPenalties` **L459**, `setFp1RookieDriver` **L468**, `getFp1RookieDriver` **L472**). |
| `src/scene/raceScene.ts` | READ + EDIT | **JANGAN BACA PENUH.** Hanya **L95–120** (interface controller; `setSponsors` + `setPlayerPitCrewBaseSec` L104–105), **L780–800** (`TEAM_CREW_BASE_SEC`), **L1065–1085** (pemakaian crewBase), **L2570–2595** (return object / `setSponsors` L2580 / `setPlayerPitCrewBaseSec` L2584). |
| `src/main.ts` | READ + EDIT | **JANGAN BACA PENUH.** Potongan aktual pasca-Fase 4 (~4330 baris): **L1–50** (import), **L156–253** (grid `drivers`; `teamRadio` ~L264; `sponsorInputSyncHook` ~L248), **L250–320** (`syncPlayerRosterFromCareer` **L257**, `syncSponsorsAndCrewFromCareer` **L279**), **L380–510** (`physics` ~L396, `let gameMenu` ~L411, `weekend` ~L420, `configureWeekendForRound` **L490**, sync **L509**), sprint/race finish block (~L760–800; `recordRaceResult` call), `physics.step` (~L3950+), `createGameMenu` (~L3785–3852; `onSyncCareer` **L3850**, post-init sync **L3853**), `onStartOrResumeRace` (`processFp1RookieSession` **L3803**), boot restore (~L4290–4298; sync **L4296**). Untuk titik lain pakai `Select-String -Context` maks sempit. |
| `src/style.css` | READ + APPEND | 5411 baris (braces 825/825); komponen `hm-ot-*` Fase 1 mulai L4380, Fase 2 mulai L5187, Fase 3 mulai L5274, Fase 4 mulai **L5363**. Append style baru di akhir pakai `editor` (JANGAN `Set-Content`). |
| `index.html` | READ-ONLY | L1–90 cukup; `#hub-*` sudah utuh. |
| `package.json`, `package-lock.json`, `CHANGELOG.md`, `DEV_LOG.md`, `README.md` | READ + EDIT | Versi rilis **`0.4.0`** sudah di-bump; `CHANGELOG.md` `[0.4.0] — 2026-12-17` final; `DEV_LOG.md` Bagian 8–11; `README.md` modul off-track + skrip smoke test. Fase 5 cukup menambah dokumentasi harness (dan bump versi bila perlu). |

### B. BLACKLIST — DILARANG BACA & UBAH
- Geometri/scene 3D & track: `src/sim/bahrainGeometry.ts`, `austriaGeometry.ts`, `melbourneGeometry.ts`, `shanghaiGeometry.ts`, `centerlineSmooth.ts`, `src/scene/bahrainTrack.ts`, `austriaTrack.ts`, `melbourneTrack.ts`, `shanghaiTrack.ts`, `circuitTracks.ts`.
- Model 3D & audio: `src/scene/f1Car2026.ts`, `pitCrew.ts`, `podiumCeremony.ts`, `src/audio/f1Audio.ts`.
- AI & aturan balap on-track: `src/sim/driverAI.ts`, `aiPolicy.ts`, `strategyPolicy.ts`, `teamStrategy.ts`, `raceRules.ts`, `raceDirector.ts`, `weather.ts`.
- Riset & training: `scratch/**` (kecuali membuat/menjalankan test baru & CLI audit), `scripts/train-ai.ts`, `scripts/train-strategy.ts`. `scripts/full-race-audit.ts` TIDAK perlu dibaca/diubah — hanya dijalankan via CLI untuk audit regresi.

### C. Aturan Teknis Wajib
1. Windows PowerShell 5.1: jangan `Get-Content`/`Set-Content` untuk mengedit file. Pakai tool `editor`. Chaining shell pakai `;`. Tidak ada `git` di environment ini.
2. Zero external assets: tanpa npm package baru, gambar eksternal, font CDN, atau asset audio/3D. UI memakai HTML/CSS/SVG inline ringan.
3. TypeScript strict (`strict`, `noUnusedLocals`, `noUnusedParameters`). Wajib `npx tsc --noEmit` & `npm run build` exit `0` di akhir SETIAP fase.
4. Backward compatibility audit headless: parameter baru di `f1Physics.ts`, `weekend.ts`, `teamRadio.ts` WAJIB opsional dengan default identik v0.3.6 (audit `scripts/full-race-audit.ts` harus tetap `ALL METRICS BALANCED & REALISTIC ✓`).
5. Regulasi developer-only: nilai `src/config/regulations.ts` hanya dibaca; tidak boleh ada input/tombol pengubah regulasi di UI.
6. Tool `editor` membatasi payload ~6000 karakter/call — pecah edit file besar menjadi beberapa call (pakai penanda sementara lalu replace; hapus penanda setelah selesai).
7. Jangan hapus/ubah file blacklist.
8. **Fix CSS Fase 2 dipertahankan:** blok `.hm-ot-*` Fase 1 harus tetap top-level (bukan nested di dalam `.hm-wk-note`); jangan hapus penutup blok `.hm-wk-note`.

---

## 1. API Fase 1 & Fase 2 yang Sudah Tersedia (Gunakan, Jangan Duplikasi)

### `src/sim/careerState.ts` — field penting `CareerStateV2`
- Identitas/kalender: `seasonYear`, `currentDateIso`, `currentRound`, `raceCompletedThisRound`, `sprintCompletedThisRound`, `teamReputation`, `reputationHistory`, `boardConfidence` (0..100).
- Keuangan: `balanceUsd`, `costCapSpentM`, `nonCapSpentM`, `costCapWarned`, `costCapLowWarned`.
- Roster: `activeSeats { car1DriverId, car2DriverId, reserveDriverId }`, `academyDriverIds`, `fp1RookieDriverIdx: 0|1|null`, `rookieFp1Counts: [n,n]`, `fp1RookieProcessedRound`.
- Staf: `carEngineers { TECHNICAL_DIRECTOR, HEAD_OF_AERO, CHIEF_DESIGNER }` (default `pat_symonds`, `guillaume_dezoteux`, `tim_goss`), `raceEngineers { car1EngineerId, car2EngineerId }` (default `gianpiero_lambiase`, `will_joseph`), `driverEngineerAffinity: Record<"driverDbId::engineerId", number>`, `gardeningLeaveQueue: GardeningLeaveEntry[]`.
- Mobil (Fase 2): `atrState`, `partBlueprints`, `activeRdProjects`, `manufacturingQueue`, `warehouseStock`, `fittedSpecs { car1, car2 }`, `nextSeasonResearchPts`, `puPool { car1, car2 }`, `pendingGridPenalty { car1, car2 }`.
- Lain: `rivalTeamRatings`, `driverProgression` (per driverDbId: ovr/pace/racecraft/smoothness/superLicencePts/age/feederPts), `scoutingReports`, `activeScouts`, `negotiations`, `activeSponsors`, `pendingObligations`, `inbox`, `nextMailId`, `facilities`.
- Field `RdProject`: `{ id, partType, mode:'DESIGN'|'RESEARCH', season, engineersAllocated, intensity:'NORMAL'|'INTENSE'|'RUSHED', costUsd, wtRuns, cfdRuns, totalDays, daysRemaining, targetSpecVersion, perfGain, startedIso }`.
- Field `ManufacturingOrder`: `{ id, blueprintId, partType, units, speed:'NORMAL'|'RUSH'|'EMERGENCY', daysRemaining, totalDays, costUsd }`.
- Field `GardeningLeaveEntry`: `{ engineerId, kind:'CAR'|'RACE', role, targetSlot, daysRemaining, totalDays, startedIso }`.
- Field `ActiveScout`: `{ id, targetId, targetKind, daysRemaining, totalDays, startedIso }`.
- Field `DriverNegotiation`: `{ id, driverId, role:'MAIN'|'RESERVE'|'ACADEMY', seat?, offerSalaryM, offerYears, signingBonusM, offerRole, countersRemaining, status, counterSalaryM?, counterBonusM?, feedback, createdIso }`.
- Field `ActiveSponsorState`: `{ tier, sponsorId, signedIso, trustPct, weekendsEvaluated, streakPoints }`; `PendingObligation`: `{ id, sponsorId, title, payUsd, dueIso, raceRound, resolved:'PENDING'|'ATTENDED'|'SKIPPED'|'EXPIRED' }`.
- Helper tersedia: `recordExpenditure(state, amountUsd, category, countsTowardCostCap)`, `getCostCapStatus(state)`, `addInboxEmail(state, {from, role, subject, body, tag})`, `adjustTeamReputation`, `adjustBoardConfidence`, `getBoardConfidenceLabel`, `getDaysUntilRace`, `advanceCareerRound`, `getConstructorRank`, `getDriverProgress`, `affinityKey(driverId, engineerId)`, `addDaysIso`, `daysBetweenIso`, `parseIsoDate`, `formatIsoDate`, `partRatingToMultiplier`, `multiplierToPartRating`, `neutralCarProfile`, `createDefaultPuPool`, `clampNum`, `PART_TYPES`, `PART_TYPE_META` (`baseCostM/baseDays/unitCostM/mapsTo`), `PU_COMPONENT_TYPES`, `PU_FREE_QUOTA` (`ICE 4, TC 4, MGUK 3, ES 3, CE 3`), `PU_EXTRA_COST_M` (`ICE 2.5, TC 2.0, MGUK 2.2, ES 1.6, CE 1.5`), `PU_COMPONENT_LABELS`, `FACILITY_IDS`, `FACILITY_META`.
- Kategori `ExpenditureCategory`: `RND`, `MANUFACTURING`, `CRASH_REPAIR`, `PU_EXTRA`, `FACILITY`, `FACILITY_UPGRADE`, `PR`, `DRIVER_SALARY`, `DRIVER_BUYOUT`, `CAR_ENGINEER_SALARY`, `CAR_ENGINEER_BUYOUT`, `RACE_ENGINEER_SALARY`, `RACE_ENGINEER_BUYOUT`, `OPERATIONS`.

### `src/sim/careerClock.ts` — penyelesaian sudah ditangani (JANGAN duplikasi)
- `advanceOneDay(state)`: ATR reset 6 periode/tahun (`01-01, 03-02, 05-01, 07-01, 08-30, 10-29`; `atrAllocationPctForRank` 70..115%); FIA Summer Shutdown `YYYY-08-03` s/d `YYYY-08-16` (R&D & manufaktur freeze; gardening leave/scouting tetap jalan); R&D selesai (`DESIGN` → blueprint baru `bp_<PART>_<season>_v<ver>` stok 0, `perfRating = prev + perfGain` clamp 0..100; `RESEARCH` → `nextSeasonResearchPts += round(perfGain)`); manufaktur selesai → `warehouseStock += units`; gardening leave selesai → aktifkan `carEngineers[role]` / `raceEngineers` + affinity default; scouting selesai → `scoutingReports[scoutKey(...)]`; PR obligation due → Smart Stop `obligationDue`, overdue → `EXPIRED` + `-3` reputasi; feeder simulasi tgl 28; rival AI mingguan.
- `continueDays(state, maxDays)` Smart Stop: race weekend, R&D/manufaktur/scout/gardening leave selesai, obligation due, ATR boundary, shutdown start/end, negosiasi baru hari itu.
- `scoutKey(kind, targetId)` diekspor.

### `src/sim/carDevelopment.ts` — API Fase 2 (pakai, jangan tulis ulang)
- `computeCarProfile(state, carIndex: 0|1): CarPerformanceProfile` — baseline 1.0; clamp 0.85..1.18.
- `previewRdProject(state, req): { costUsd, totalDays, perfGain }` (tanpa mutasi) & `startRdProject(state, req) → { ok, message, project? }`.
- `orderManufacture(state, blueprintId, units, speed) → { ok, message, order? }`; `fitPartToCar(state, blueprintId, carIndex) → { ok, message }`.
- `applyPostRaceCarDamage(state, damages: PostRaceDamageInput[]) → { destroyed, fallbacks, emergencyNeeded }` (`PostRaceDamageInput = { frontWing, floor, sidepods, rearWing, suspension, powerUnit, dnf }`).
- `applySessionPuWear(state, 'PRACTICE'|'QUALIFYING'|'SPRINT'|'RACE', puTempPeak=100) → { events, lowCondition }`; `getCarPuWearPct(state, carIndex)`; `swapPuComponent(state, carIndex, type, componentId)`; `buyExtraPuComponent(state, carIndex, type) → { ok, message, gridPenaltyPlaces }`; `resetPendingGridPenalty(state)`.
- `getPitCrewBaseSec(state)` (lvl3 = 2.20s), `getMfgDiscountPct(state)` (%), `getRdSpeedBonusPct(state)` (%).

### `src/sim/sponsorship.ts` — API Fase 3 (SUDAH ADA — pakai, jangan tulis ulang)
- `getAvailableSponsorOffers(state, tier: SponsorTier): SponsorDbEntry[]` — filter tier + `teamReputation >= minReputation` + exclude sponsor aktif di slot tier tsb.
- `buildSponsorConfig(state): SponsorConfig` — `TITLE → sidepodText ('APEX')`, `PRINCIPAL → rearWingText ('ORBIT')`, `TECHNICAL → noseText ('PRECISION')`, `textColor '#f8fafc'`.
- `signSponsorDeal(state, sponsorId) → { ok, message, sponsor?, config }` — upfront non-Cap (`balanceUsd +=`), replace slot tier (`trustPct 60, weekendsEvaluated 0, streakPoints 0`), jadwalkan PR obligation race berikutnya (`startDate − (3 + hash%5)`, dedupe sponsor+round), inbox `SPONSOR`.
- `evaluateWeekendSponsors(state, qualResults, raceResults, fastestPitTeam) → { metCount, missedCount, netUsd, entries }` — `perRaceUsd` selalu dibayar; met → `+targetBonusUsd`, trust `min(100,+5)`, rep `+1`; miss → `−missPenaltyUsd`, trust `max(0,-8)`, rep `-1`; streak naik saat double-points / reset 0; 1 email ringkasan `SPONSOR`.
- `resolveObligation(state, obligationId, attend, drivers?) → { ok, message, reputationDelta, cashUsd }` — Attend: `cash = round(payUsd × (1 + hospitality.lvl × 0.05))`, rep `+2`, pemain `stability −3` + mood recompute; Skip: rep `-3`, pemain `stability +2` (clamp 100).
- Tipe: `SponsorQualResult { carId, code, position, gridPosition? }`, `SponsorRaceResult { carId, code, position, dnf, gridPosition? }`, `SignSponsorResult`, `SponsorEvaluationEntry`, `SponsorWeekendEvaluation`, `ResolveObligationResult`.

### `src/sim/recruitment.ts` — API Fase 4 (SUDAH ADA — pakai, jangan tulis ulang)
- Scouting/Fog: `getScoutDurationDays(kind, tier?)`; `getMaxAcademySlots(state)`; `isDriverScouted/isCarEngineerScouted/isRaceEngineerScouted`; `getDisplayedDriverInfo` → `{ scouted, ovrText, potentialText, ovr?, potential? }`; `getDisplayedCarEngineer/getDisplayedRaceEngineer` → `{ scouted, ovrText, ovr? }`; `startScoutDriver(state,id)` & `startScoutEngineer(state,id,kind)` → `{ ok, message, scout? }`.
- Kelayakan/kursi: `canSignMainSeat/canSignReserve/canJoinAcademy` → `{ ok, reason }`; `swapTeamDriver(state, seat:1|2, driverId)` → `{ ok, message }`; `promoteFromAcademy(state, driverId, 'RESERVE'|'MAIN', seat?)`.
- Negosiasi: `getExpectedDriverSalary(state, driverId, role, offerRole)`; `createDriverNegotiation(state, driverId, offer)` → `{ ok, message, negotiation? }`; `resolveDriverNegotiation(state, negotiationId, drivers?)` → `{ ok, status, message }`; `getActiveDriverEntry(state, driverId)` → `ActiveDriverEntry | null`.
- Rookie FP1: `setFp1RookieDuty(state, idx:0|1|null)`; `processFp1RookieSession(state)`.

### `src/sim/staffMarket.ts` — API Fase 4 (SUDAH ADA — pakai, jangan tulis ulang)
- `hireCarEngineer(state, engineerId, role)` & `hireRaceEngineer(state, engineerId, carIndex:0|1)` → `{ ok, message, gardeningLeaveDays }`.
- `getDriverEngineerAffinity(state, driverId, engineerId)`, `increaseRaceEngineerAffinity(state)`, `getRaceEngineerInfoForDriver(state, driverId, fallbackCode?, teamShort?)` → `{ callsign, commSkill, affinity }`, `getCarEngineerRatingsAggregate(state)`.

### `src/sim/teamRadio.ts` + `src/sim/weekend.ts` — API Fase 4
- `setActiveEngineers(engByCode: Record<string, { callsign; commSkill; affinity }>)`, `setDriverSurnames(map)`; `adjustDriverEmotion` scaling (default map kosong = identik v0.3.6).
- `weekend.setRaceEngineerBoost(carIdx, setupFeedbackRating, affinityPct)`, `weekend.setGridPenalties(byCar)`, `weekend.setFp1RookieDriver(carIdx, code?)`, `weekend.getFp1RookieDriver()`, `weekend.getStartingGridOrder()` (sudah menerapkan penalti pada copy).

### `src/ui/gameMenu.ts` — titik integrasi UI
- Semua aksi dinamis ditangani `attachDynamicListeners(contentEl)` (query data-attribute). Handler Fase 2 (`data-rd-field`, `data-rd-start`, `data-mfg`/`data-mfg-speed`, `data-fit`/`data-fit-car`, `data-pu-swap`, `data-pu-buy`) mulai ~**L2040**; Fase 3 (`data-sponsor-sign`, `data-ob-resolve`) **L2123–2144**; Fase 4 (`data-fp1-rookie`, `data-scout-tier`, `data-scout-driver`, `data-neg-select`, `data-neg-field`, `data-neg-offer`, `data-quick-main`, `data-academy-promote`, `data-market-kind`, `data-market-scout`, `data-hire-car`, `data-hire-race`) **L2145–2257**.
- Return API saat ini: `isVisible`, `show(tab)`, `hide()`, `getCurrentRound()`, `getCurrentRoundInfo()`, `recordRaceResult(sortedDrivers, fastestLapDriverId, damages?, fastestPitTeam?)`, `recordSprintResult(sortedDrivers, damages?)`, `resetCareer()`, `getRdPaceBonusFactor(_carIdx = 0)` → **selalu `1`**, `getCarPerformanceProfile(carIdx = 0)`, `render()`. **Pertahankan semua signature lama** (dipanggil `main.ts`); tambahkan parameter opsional/method baru dengan aman.
- `opts.onSyncCareer?.()` dipanggil di `save()` (setelah mutasi state) dan saat init; `main.ts` sudah mengisi `onSyncCareer()` → `syncSponsorsAndCrewFromCareer()` (**L3850**). Fase 5 tidak perlu mengubah mekanisme ini.
- Closure state: Fase 2 `rdDraft`, `otNotice`; Fase 4 `scoutTierFilter` (`DriverTier | 'ALL'`), `negTargetId`, `negDraft`, `staffMarketKind`. Helper UI baru: `resetNegDraftForDriver`, `submitDriverOffer`, `renderDriverNegotiationPanel`, `renderCarMarketRow`, `renderRaceMarketRow`, `renderStaffMarket`, `engineerNameForSeat`, `affinityForSeat`, `renderRdDesignerCard`, `renderCarsDevTab`, `renderCarsWarehouseTab`, `renderCarsPuTab`, `facilityEffectNow`, `fittedRating`, `costCapBar`, `subTabBar`, `driverLabelForSeat`, `driverOvrForSeat`, `drvFullName`, `fmtDate`, `esc`.
- Sub-tab FUNGSIONAL: `renderDriversTab` (MY_TEAM/ACADEMY/SCOUTING), `renderStaffTab` (LEADS/RACE_ENG/MARKET), `renderFinancesTab` (SPONSORS), `renderBoardTab` (Sponsor Trust), `renderCarsTab` (DEV/WAREHOUSE/PU).
- Style: append CSS baru di akhir `src/style.css` (pakai class `hm-ot-*` yang ada; mobile-first; jangan baca CSS race HUD).

### Nomor baris aktual `src/main.ts` (pasca-Fase 4)
- Import **L1–50** (`carDevelopment` L13, `buildSponsorConfig` L14, `getCareerState, saveCareerState` L15, `driversDatabase` helpers L16, `getRaceEngineerById` L17, `staffMarket` L18, `processFp1RookieSession` L19, `teamRadio` L20–27); grid `drivers` **L156–253** (`teamRadio` ~L264); `sponsorInputSyncHook` ~L248; `syncPlayerRosterFromCareer()` **L257–276**; `syncSponsorsAndCrewFromCareer()` **L279–317**.
- `physics` ~L396; `let gameMenu` ~L411; `weekend` ~L420; `configureWeekendForRound()` **L490** (`syncCircuitRuntime()` ~L508, `syncSponsorsAndCrewFromCareer()` **L509**).
- Sprint/Race selesai ~**L755–795** (`recordSprintResult`, `fastestPitTeam`, `gameMenu?.recordRaceResult(...)`); `physics.step(...)` ~**L3950+** (`carPerf`/`puWearPct`, `rdBonus`).
- `createGameMenu({...})` ~**L3785–3851** (`onStartOrResumeRace` memanggil `processFp1RookieSession` **L3803** sebelum `startWeekendSession()`; `onSyncCareer` **L3850**); post-init sync **L3853**; `sponsorInputSyncHook` diisi ~**L3755–3765** (input livery ~L3720–3726).
- Startup restore round & boot ~**L4290–4298** (`savedRound`, `syncCircuitRuntime()`, `syncSponsorsAndCrewFromCareer()` **L4296**, `startWeekendSession('FP1')`, `gameMenu.show('home')`).

### Nomor baris aktual file lain
- `f1Physics.ts`: `CarPhysicsInput.carPerf?` **L24**, `puWearPct?` **L26**; `NEUTRAL_CAR_PERF` **L57–64**; `perf`/`puWear` **L151–152**; dirty air **L191–192**; `coolRate`/`targetPu` **L260–263**; `thRate`/`carcassTemp` **L285–290**; `cornerPerf`/`aeroDelta`/`puDerate` **L366–376**; `wearMultiplier` L384; return object **L390+**.
- `raceScene.ts`: interface return **L95–120** (`setSponsors` L103, `setPlayerPitCrewBaseSec` **L105**); `TEAM_CREW_BASE_SEC` **L783–795**; pemakaian `crewBase` L1072; `setSponsors` impl **L2580–2582**; `setPlayerPitCrewBaseSec` impl **L2584–2586**.
- `weekend.ts`: closure Fase 4 **L114–120**; `evaluateSetup` **L137**; `resetWeekend` **L141–166**; finalize grid ~**L226–250**; `simulateRemainingSession` ~**L265–282** (acclimatization boost L273); return object **L341+**; `notifyLapCrossed` ~**L391–417** (boost L402); `getStartingGridOrder` **L438**; `setRaceEngineerBoost` **L454**; `setGridPenalties` **L459**; `setFp1RookieDriver` **L468**; `getFp1RookieDriver` **L472**; `resetWeekend`/`initSessionStage` ~**L440+** (akhir object).
- `teamRadio.ts`: const maps **L48–62**; `ActiveEngineerInfo` **L64**; `setActiveEngineers` **L75**; `setDriverSurnames` **L79**; `adjustDriverEmotion` **L85**; `createTeamRadioSystem` **L107**; `getEng`/`getSurname` L112–118; `reset` ~L120; `handleCommand` **L127+**.
- `gameMenu.ts` (~2420 baris): `renderDriverNegotiationPanel` **L311**; `renderCarMarketRow` **L353**; `renderRaceMarketRow` **L387**; `renderStaffMarket` **L417**; `renderCarsDevTab` **L1096**; `renderCarsWarehouseTab` **L1140**; `renderCarsPuTab` **L1206**; `renderCarsTab` **L1255**; `renderDriversTab` **L1274**; `renderStaffTab` **L1442**; `renderBoardTab` **L1563**; `renderFinancesTab` **L1608**; `attachDynamicListeners` **L1914** (Fase 4 **L2145–2257**); `recordRaceResult` **L2313** (`increaseRaceEngineerAffinity` **L2350**); `recordSprintResult` **L2357**; `getRdPaceBonusFactor` ~L2398; `getCarPerformanceProfile` **L2401**.
- `recruitment.ts` (~632 baris): `getScoutDurationDays` L101; `getMaxAcademySlots` L123; `isDriverScouted` L132; `isCarEngineerScouted` L139; `isRaceEngineerScouted` L146; `getDisplayedDriverInfo` L153; `getDisplayedCarEngineer` L169; `getDisplayedRaceEngineer` L176; `startScoutDriver` L184; `startScoutEngineer` L220; `canSignMainSeat` L262; `canSignReserve` L278; `canJoinAcademy` L290; `swapTeamDriver` L310; `getExpectedDriverSalary` L354; `createDriverNegotiation` L363; `resolveDriverNegotiation` L431; `getActiveDriverEntry` L529; `promoteFromAcademy` L560; `setFp1RookieDuty` L592; `processFp1RookieSession` L608.
- `staffMarket.ts` (~303 baris): `hireCarEngineer` L63; `hireRaceEngineer` L136; `getDriverEngineerAffinity` L214; `increaseRaceEngineerAffinity` L224; `getRaceEngineerInfoForDriver` L240; `getCarEngineerRatingsAggregate` L278.
- `style.css`: Fase 1 `hm-ot-*` mulai **L4380**; Fase 2 mulai **L5187**; Fase 3 mulai **L5274**; Fase 4 mulai **L5363** (akhir file **5411**, braces 825/825).

---

## 2. FASE 3 — SELESAI (Sponsorship, Livery 3D Binding, PR Obligations & Cost Cap Ledger)

> **STATUS: SELESAI & TERVERIFIKASI (2026-12-17).** Implementasi: `src/sim/sponsorship.ts` (404 baris), wiring `src/main.ts` (`syncSponsorsAndCrewFromCareer()` L244 + `sponsorInputSyncHook` L241), UI `gameMenu.ts` sub-tab SPONSORS (L1339–1422) + handler `data-sponsor-sign`/`data-ob-resolve` (L1808–1826) + Board Sponsor Trust (L1264), CSS L5274, test `scratch/check-sponsorship.ts` (60 checks PASS). `package.json` masih `0.3.6`. Spesifikasi di bawah dipertahankan sebagai referensi implementasi — **jangan diulang/diubah saat Fase 4**.

### 3.1 `src/sim/sponsorship.ts` (SUDAH ADA — pakai, jangan tulis ulang)
- `getAvailableSponsorOffers(state, tier: SponsorTier): SponsorDbEntry[]` → filter `SPONSORS_DATABASE` tier tsb dengan `state.teamReputation >= s.minReputation` (jangan tampilkan yang sudah aktif di slot tier yang sama).
- `signSponsorDeal(state, sponsorId)` → `{ ok, message, sponsor?, config: SponsorConfig }`:
  - Cari sponsor (`getSponsorById`); reject jika `teamReputation < minReputation`.
  - **Upfront fee** `sponsor.upfrontUsd` ditambahkan ke `state.balanceUsd` (income non-Cap — JANGAN lewat `recordExpenditure`).
  - Set/replace `state.activeSponsors` untuk `sponsor.tier` → `{ tier, sponsorId, signedIso: state.currentDateIso, trustPct: 60, weekendsEvaluated: 0, streakPoints: 0 }`.
  - Jadwalkan PR obligation race berikutnya: `targetRound = raceCompletedThisRound ? min(24, currentRound+1) : currentRound`; `dueIso = addDaysIso(getRound(targetRound).startDate, -(3 + hash%5))`; push hanya jika `dueIso >= state.currentDateIso` dan belum ada obligation sponsor+round sama; `title = sponsor.obligationTitle`, `payUsd = sponsor.obligationPayUsd`, `resolved:'PENDING'`. (`careerClock.scheduleSponsorObligations` juga otomatis membuat saat due bila belum ada.)
  - Kirim inbox email (`tag:'SPONSOR'`); return `config` dari `buildSponsorConfig(state)`.
- `buildSponsorConfig(state): SponsorConfig`: `sidepodText = active(TITLE)?.liveryText ?? 'APEX'`; `rearWingText = active(PRINCIPAL)?.liveryText ?? 'ORBIT'`; `noseText = active(TECHNICAL)?.liveryText ?? 'PRECISION'`; `textColor = '#f8fafc'`. (ASSOCIATE tanpa slot decal utama.)
- `evaluateWeekendSponsors(state, qualResults, raceResults, fastestPitTeam)`:
  - Input: `qualResults: Array<{ carId:number; code:string; position:number }>`; `raceResults: Array<{ carId:number; code:string; position:number; dnf:boolean }>`; `fastestPitTeam: string | null`.
  - Pemain (`carId 0|1`): `bestRacePos`, `pointsBoth` (kedua mobil finish `<=10` & tidak dnf), `q3Both` (kedua mobil qual `<=10`; fallback `gridPosition` bila qualResults kosong), `top3/podium`, `fastestPit = fastestPitTeam === 'APX'`, `streak` (tambah `streakPoints` bila double points finish, reset 0 bila tidak; `STREAK_POINTS` met bila `streakPoints >= 3`).
  - Mapping `SponsorTargetKind`: `TOP_3`/`PODIUM` → ada mobil pemain finish <=3; `TOP_5` → ada <=5; `POINTS_BOTH`; `Q3_BOTH`; `FASTEST_PIT`; `STREAK_POINTS`.
  - Tiap `activeSponsors`: selalu `balanceUsd += sponsor.perRaceUsd`; jika met → `+= targetBonusUsd`, `trustPct = min(100,+5)`, `adjustTeamReputation(+1)`; miss → `balanceUsd -= missPenaltyUsd`, `trustPct = max(0,-8)`, `adjustTeamReputation(-1)`; `weekendsEvaluated++`.
  - Kirim 1 email ringkasan (`tag:'SPONSOR'`); return `{ metCount, missedCount, netUsd, entries }`.
- `resolveObligation(state, obligationId, attend: boolean, drivers?: DriverState[])` → `{ ok, message, reputationDelta, cashUsd }`:
  - Cari obligation `resolved === 'PENDING'`.
  - **Attend**: `cash = round(payUsd * (1 + facilities.hospitality.lvl * 0.05))` → `balanceUsd += cash`; `adjustTeamReputation(+2)`; driver pemain (`isPlayer`): `emotion.stability = max(0, stability - 3)`, `mood = computeEmotionMood(stability)` (import dari `../types`). Inbox.
  - **Skip**: `adjustTeamReputation(-3)`; driver pemain `stability = min(100, +2)`; Inbox.
  - Set `resolved = attend ? 'ATTENDED' : 'SKIPPED'`.

### 3.2 Wiring `main.ts` + `gameMenu.ts`

> **STATUS: SELESAI (Fase 3).** Butir di bawah adalah catatan implementasi yang sudah selesai; nomor baris lama — lihat Bagian 1 & `DEV_LOG.md` Bagian 10 untuk nomor aktual.
- **`src/main.ts`**:
  - Import `buildSponsorConfig` dari `./sim/sponsorship`.
  - **SUDAH ADA (Fase 3):** `syncSponsorsAndCrewFromCareer()` **L244–250** (`setSponsors(buildSponsorConfig(st))` + `setPlayerPitCrewBaseSec` + `sponsorInputSyncHook`). Fase 4 cukup menambah `teamRadio` setters, `weekend` boost/penalty/rookie, dan roster di dalam fungsi ini. Dipanggil di 4 titik: `configureWeekendForRound` **L441**, `opts.onSyncCareer` **L3778–3779**, post-init **L3782**, boot restore **L4225**. **Jangan ganti nama/struktur fungsi.**
  - L715–744: `fastestPitTeam` sudah dihitung & dikirim ke `recordRaceResult`; `evaluateWeekendSponsors` sudah dipanggil di dalam `recordRaceResult` (Fase 3). Sprint tidak evaluasi sponsor (akhir GP weekend saja).
- **`src/ui/gameMenu.ts`**:
  - `renderFinancesTab` (**L1284**) sub-tab `SPONSORS`: 4 slot aktif + target + trust; **Bursa Sponsor** per tier memakai `getAvailableSponsorOffers(state, tier)` dengan tombol `SIGN` (`data-sponsor-sign="id"`) → `signSponsorDeal(state, id)` → `save()` (memicu `onSyncCareer` → decal 3D berubah) → `render()`. Tampilkan info `techPerk` untuk TECHNICAL.
  - PR Obligations: tombol **Attend** (`data-ob-resolve="id:1"`) / **Skip** (`data-ob-resolve="id:0"`) → `resolveObligation(state, id, attend, opts.getDrivers())` → `save()` → `render()`.
  - `recordRaceResult(sortedDrivers, fastestLapDriverId, damages?, fastestPitTeam?)` (**L1810**): rename `_fastestPitTeam` → `fastestPitTeam`, lalu setelah poin + damage/PU (Fase 2), panggil `evaluateWeekendSponsors(state, qualResults, raceResults, fastestPitTeam ?? null)` — `qualResults` dari `opts.getDrivers().map(d => ({ carId: d.id, code: d.code, position: d.gridPosition }))`, `raceResults` dari `sortedDrivers.map(d => ({ carId: d.id, code: d.code, position: d.position, dnf: d.dnf || d.dsq }))`; lalu `save();`.
  - `renderBoardTab` (**L1243**): tampilkan trust sponsor ringkas & compliance Cost Cap (sudah ada), Rookie FP1 `0/2`, history reputasi (sudah ada).
  - Tambah CSS ringan (kartu offer sponsor, tombol Attend/Skip) append di akhir `src/style.css`.
  - **Verifikasi Fase 3:** test headless (`scratch/check-sponsorship.ts` atau langsung ke `scratch/check-offtrack.ts`): `signSponsorDeal` menambah upfront & slot aktif + `buildSponsorConfig` mapping; `evaluateWeekendSponsors` met/miss (trust & balance berubah, inbox muncul); `resolveObligation` attend/skip (reputasi & cash & emotion). Gate `tsc` + `build`.

---

## 3. FASE 4 — SELESAI (Rekrutmen Driver & Engineer, Scouting, Gardening Leave, Team Radio, Weekend Wiring)

> **STATUS: SELESAI & TERVERIFIKASI (2026-12-17).** Implementasi: `src/sim/recruitment.ts` (~632 baris), `src/sim/staffMarket.ts` (~303 baris), `src/sim/teamRadio.ts` (map dinamis), `src/sim/weekend.ts` (boost/penalti/rookie), `src/main.ts` (roster in-place + sync + `processFp1RookieSession`), `src/ui/gameMenu.ts` (Drivers/Staff FUNGSIONAL), `src/style.css` L5363, `scratch/check-offtrack.ts` (152 checks PASS). Spesifikasi di bawah dipertahankan sebagai referensi — **jangan diulang/diubah saat Fase 5**; nomor baris aktual lihat Bagian 1 & `DEV_LOG.md` Bagian 11.

**Gate wajib:** `npx tsc --noEmit ; npm run build` exit `0`.

### 4.1 Buat `src/sim/recruitment.ts`
- **Scouting**
  - Durasi: `F1`/`F1_RESERVE` `5` hari, `F2` `8`, `F3` `11`, `F4`/`F1_ACADEMY` `14`. Engineer (Car/Race) `6` hari. Export `getScoutDurationDays(...)`.
  - Kapasitas paralel = `state.facilities.scouting.lvl`; tolak bila `activeScouts.length >= lvl` atau duplikat target sedang discout.
  - `startScoutDriver(state, driverId)` & `startScoutEngineer(state, engineerId, kind: 'CAR_ENGINEER'|'RACE_ENGINEER')` → `{ ok, message, scout? }`: push `ActiveScout { id, targetId, targetKind, daysRemaining: totalDays, totalDays, startedIso: state.currentDateIso }` (penyelesaian oleh `careerClock` → `scoutingReports[scoutKey(...)]`).
  - Fog-of-War: F1 active grid selalu diketahui (`tier === 'F1'`). Helper `isDriverScouted(state, driverId)` (F1 true atau `scoutingReports[scoutKey('DRIVER', id)]?.complete`), `isCarEngineerScouted` (currentTeamShort === 'APX' true atau report complete), `isRaceEngineerScouted`. `getDisplayedDriverInfo(state, driverId)` → `{ scouted, ovrText, potentialText, ovr?, potential? }` (tidak scouted: `'64–72?'` & `'?'`; scouted: progression `ovr` & DB `potential`); engineer: `ovr` atau `'??'`.
  - `getMaxAcademySlots(state) = Math.min(6, facilities.scouting.lvl + 2)` (lvl2 → 4, lvl5 → 6).
- **Kelayakan kursi FIA**
  - `canSignMainSeat(state, driverId)` → `{ ok, reason }`: butuh `progression.superLicencePts >= 40 && effectiveAge >= 18`; alasan jelas sebut SL saat ini.
  - `canSignReserve(state, driverId)` → minimal tier `F3/F2/F1_RESERVE/F1` & `age >= 17`.
  - `canJoinAcademy(state, driverId)` → tier `F4/F1_ACADEMY/F3/F2` & `age <= 22` & slot tersisa.
  - `swapTeamDriver(state, seat: 1 | 2, driverId)` → `{ ok, message }`: validasi `canSignMainSeat`; ganti `state.activeSeats.car1DriverId/car2DriverId`; reset affinity driver baru dengan race engineer aktif ke `eng.baseAffinityDrivers[newCode] ?? 42`; inbox; `main.ts` sync roster akan memperbarui `drivers[seat]`.

- **Negosiasi kontrak**
  - `createDriverNegotiation(state, driverId, offer: { role:'MAIN'|'RESERVE'|'ACADEMY'; seat?: 1|2; salaryM; years: 1..4; signingBonusM; offerRole:'STAR'|'EQUAL'|'SUPPORT' })` → `{ ok, message, negotiation? }`: validasi kelayakan sesuai role (MAIN `canSignMainSeat` + `seat` 1|2; RESERVE `canSignReserve`; ACADEMY `canJoinAcademy`); push `DriverNegotiation` `{ countersRemaining:3, status:'PENDING', feedback, createdIso: state.currentDateIso }` ke `state.negotiations`.
  - `resolveDriverNegotiation(state, negotiationId, drivers?: DriverState[])` → `{ ok, status, message }`:
    - Skor kecocokan dari `progression.ovr`, `entry.salaryM`, marketability, `offerRole`, `teamReputation` (74 baseline), `years`, `signingBonusM`. Contoh `expectedSalary = entry.salaryM * (ovr>=88?1.35 : ovr>=80?1.1 : ovr>=70?0.85 : 0.55) * (role==='ACADEMY'?0.6:role==='RESERVE'?0.8:1) * (offerRole==='STAR'?1.15:offerRole==='SUPPORT'?0.85:1)`; rasio tawaran + bonus + reputasi.
    - Memenuhi threshold → **ACCEPTED**: MAIN → `swapTeamDriver(state, seat!, driverId)`; RESERVE → `activeSeats.reserveDriverId = driverId` (hapus dari academy bila ada); ACADEMY → push ke `academyDriverIds` (cek slot). Biaya: `recordExpenditure(state, (signingBonusM + salaryM)*1e6, 'DRIVER_SALARY', false)` (non-cap); buyout `entry.buyoutM*1e6` bila `entry.currentTeamShort !== null && !== 'APX'` → `recordExpenditure(..., 'DRIVER_BUYOUT', false)`; tolak jika balance kurang. Email inbox `tag:'CONTRACT'`.
    - Belum & `countersRemaining > 0` → `countersRemaining--`, `status:'COUNTERED'`, set `counterSalaryM` / `counterBonusM` (naik ~10–25%), `feedback`; maks 3 counter lalu `CLOSED`/`REJECTED`.
  - `getActiveDriverEntry(state, driverId)`: gabungkan DB entry + progression (ovr/pace/racecraft/smoothness/SL/age/feederPts).
  - `promoteFromAcademy(state, driverId, target: 'RESERVE' | 'MAIN', seat?: 1|2)` → validasi & logika setara (hapus dari `academyDriverIds`).
- **Rookie FP1**
  - `setFp1RookieDuty(state, idx: 0 | 1 | null)` → `{ ok, message }`: butuh `reserveDriverId` saat idx bukan null; set `state.fp1RookieDriverIdx`.
  - `processFp1RookieSession(state)` (dipanggil sekali per race weekend dari UI/main): jika `idx !== null && reserveDriverId && state.fp1RookieProcessedRound !== state.currentRound` → reserve progression `superLicencePts = min(60, +2)`, `state.rookieFp1Counts[idx]++`, `fp1RookieProcessedRound = state.currentRound`, inbox/log.

### 4.2 Buat `src/sim/staffMarket.ts`
- **Car Design Engineers (3 kursi `TECHNICAL_DIRECTOR`, `HEAD_OF_AERO`, `CHIEF_DESIGNER`) — Cost Cap Exempt**
  - `hireCarEngineer(state, engineerId, role)` → `{ ok, message, gardeningLeaveDays }`: validasi engineer & role; reject jika sudah aktif/queue; biaya `buyoutM*1e6` bila `currentTeamShort !== null && !== 'APX'` + salary `salaryM*1e6`, keduanya `recordExpenditure(..., 'CAR_ENGINEER_SALARY'/'CAR_ENGINEER_BUYOUT', false)` (**non-cap**; tolak jika balance kurang).
  - `gardeningLeaveDays > 0` → push `GardeningLeaveEntry { engineerId, kind:'CAR', role, targetSlot: role, daysRemaining: gardeningLeaveDays, totalDays, startedIso }` (`careerClock` yang mengaktifkan saat selesai). `0` (Free Agent/F2–F3 Tech Lead) → langsung `state.carEngineers[role] = engineerId` + inbox.
- **Race Engineers (2 kursi `car1` / `car2`) — masuk Cost Cap**
  - `hireRaceEngineer(state, engineerId, carIndex: 0 | 1)` → `{ ok, message, gardeningLeaveDays }`: salary `salaryM*1e6` via `recordExpenditure(state, salary, 'RACE_ENGINEER_SALARY', true)` (Cost Cap); buyout non-cap (`RACE_ENGINEER_BUYOUT`, false) bila dari rival; tolak jika balance kurang.
  - Gardening leave sama (`kind:'RACE'`, `role:'RACE_ENGINEER'`, `targetSlot: carIndex === 0 ? 'car1' : 'car2'`); jika 0 langsung set `state.raceEngineers.car1EngineerId/car2EngineerId` + affinity `baseAffinityDrivers[driverCode] ?? 42` + inbox.
- **Affinity & helper radio**
  - `getDriverEngineerAffinity(state, driverId, engineerId)`: `state.driverEngineerAffinity[affinityKey(...)]` atau `engineer.baseAffinityDrivers[driverCode] ?? 42`.
  - `increaseRaceEngineerAffinity(state)` (dipanggil setelah tiap GP): untuk kedua kursi `+4%` clamp 100 di `driverEngineerAffinity[affinityKey(driverId, engineerId)]`.
  - `getRaceEngineerInfoForDriver(state, driverId: string, fallbackCode?: string, teamShort?: string)` → `{ callsign, commSkill, affinity }`: pemain pakai engineer aktif (`state.raceEngineers`) → `callsign: eng.radioCallsign`, `commSkill: eng.ratings.communication/100`, `affinity: getDriverEngineerAffinity(...)`; AI cari engineer DB dengan `pairedDriverCode === code` / `baseAffinityDrivers[code]` / `currentTeamShort === teamShort`, default `{ callsign:'RACE ENG', commSkill:0.7, affinity:50 }`.
  - `getCarEngineerRatingsAggregate(state)` (opsional untuk carDevelopment): rata-rata rating per spesialisasi 3 engineer aktif.

### 4.3 Ubah file lama (backward-compatible) + UI Drivers/Staff + Wiring `main.ts`
- **`src/sim/teamRadio.ts` (hanya L1–L160)**:
  - Ganti map hardcoded statis menjadi map dinamis module-level + ekspor setter:
    - `export function setActiveEngineers(engByCode: Record<string, { callsign: string; commSkill: number; affinity: number }>)`
    - `export function setDriverSurnames(map: Record<string, string>)`
  - Default map engineer **kosong** (biar `getEng` fallback tetap `ENGINEER_BY_DRIVER[code] ?? 'RACE ENG'` dan perilaku v0.3.6 tidak berubah sebelum setter dipanggil); default surname tetap map lama.
  - `getEng(code)` → `activeEngineers[code]?.callsign ?? ENGINEER_BY_DRIVER[code] ?? 'RACE ENG'`; `getSurname(code)` → `driverSurnames[code] ?? SURNAME_BY_CODE[code] ?? code`.
  - `adjustDriverEmotion(d, delta)`: jika ada info engineer aktif untuk `d.code`: delta negatif dikali `clamp(1 - commSkill*0.35 - (affinity/100)*0.25, 0.25, 1)`; delta positif dikali `1 + commSkill*0.1`. Jika tidak ada info → identik v0.3.6.
- **`src/sim/weekend.ts`**:
  - Tambah closure state default netral: `const engineerSetupBoost = new Float32Array(carCount); let gridPenaltiesByCar: Record<number, number> = {}; let fp1RookieCarIdx: 0 | 1 | null = null; let fp1RookieCode: string | undefined;`
  - `evaluateSetup` L130: `st.confidencePct = Math.round(clamp(100 - avgErr * 2.1 + engineerSetupBoost[carIdx], 35, 100));`
  - `simulateRemainingSession` (L263–268) & `notifyLapCrossed` (L394–396): kalikan penambahan `acclimatizationPct` dengan `(1 + engineerSetupBoost[carIdx] * 0.01)` (default 0 → identik).
  - Return object tambah method (dekat `getLockedPos` L365 atau sebelum `resetWeekend`):
    - `setRaceEngineerBoost(carIdx, setupFeedbackRating, affinityPct)` → `engineerSetupBoost[carIdx] = clamp((setupFeedbackRating - 60) * 0.12 + affinityPct * 0.06, 0, 18)`.
    - `setGridPenalties(penaltiesByCarIdx: Record<number, number>)` → simpan copy `Math.max(0, Math.floor(p))`.
    - `getStartingGridOrder()` (L431–432) → ambil array dasar (`SPRINT` ? `sprintGridOrder` : `finalGridOrder`), buat copy, terapkan penalti: untuk tiap `[carIdx, places]` dgn `places>0`, pindahkan car dari posisi sekarang ke belakang `places` posisi (`insert di min(len-1, idx + places)`); return copy (jangan mutasi grid asli agar tak dobel).
    - `setFp1RookieDriver(carIdx: 0 | 1 | null, rookieCode?: string)` + `getFp1RookieDriver(): { carIdx: 0|1|null; code?: string }`.
    - Jangan reset penalti di `resetWeekend` (career sync mengatur ulang tiap round).
- **`src/main.ts`**:
  - Import `getDynamicSurnameMap` dari `./data/driversDatabase` dsb., `setActiveEngineers`, `setDriverSurnames` dari `./sim/teamRadio`, helper `staffMarket` & `recruitment`.
  - Tambah `syncPlayerRosterFromCareer()`: untuk seat 0/1 bandingkan `drivers[seat].dbId` vs `state.activeSeats.car1DriverId/car2DriverId`; jika beda/undefined → ambil DB entry & update in-place `drivers[seat]`: `code`, `number`, `dbId`, `personality` (copy entry.personality), `character` (copy entry.character), `teamShort:'APX'`, `teamColor:'#00d2ff'`; reset `emotion.stability = 70`, `mood = computeEmotionMood(70)` (pertahankan livery/tyre/dll).
  - **Fungsi `syncSponsorsAndCrewFromCareer()` SUDAH ADA (L244–250)** — tambahkan di dalamnya: `syncPlayerRosterFromCareer()`, `teamRadio.setDriverSurnames({ ...getDynamicSurnameMap(), [player1.code]: surname1, [player2.code]: surname2 })`, `teamRadio.setActiveEngineers(mapSemuaDriverCode)` (pakai `getRaceEngineerInfoForDriver(st, driverDbId, code, teamShort)`), `weekend.setRaceEngineerBoost(0, eng1.ratings.setupFeedback, affinity1)` & seat 1, `weekend.setFp1RookieDriver(st.fp1RookieDriverIdx, reserveDb?.code)`, `weekend.setGridPenalties({ 0: st.pendingGridPenalty.car1, 1: st.pendingGridPenalty.car2 })`. (`setSponsors` & `setPlayerPitCrewBaseSec` sudah terpasang.)
  - **Penting:** sync sudah dipanggil di 4 titik (L441, L3778–3779, L3782, L4225) termasuk setelah `weekend = createWeekendController(...)` di `configureWeekendForRound` (**L422–441**) dan restore (**L4214–4225**).
  - Saat race weekend dimulai (`onStartOrResumeRace` di blok `createGameMenu` **L3716–3781** sebelum `startWeekendSession()`), panggil `processFp1RookieSession(getCareerState())`.

- **`src/ui/gameMenu.ts`**:
  - Sub-tab Drivers (**L1027**):
    1. **MY_TEAM**: tombol `FP1 Rookie Duty` (`data-fp1-rookie="0|1|off"`, disabled bila reserve null) → `setFp1RookieDuty`; tampilkan affinity + nama Race Engineer (dari `getRaceEngineerInfoForDriver` / engineer DB).
    2. **ACADEMY**: daftar akademi + progress bar `Super Licence (xx/40)`, tombol `Promote Reserve` / `Promote Main` (`promoteFromAcademy`) sesuai kelayakan.
    3. **SCOUTING**: filter tier (`ALL | F1 | F1_RESERVE | F2 | F3 | F4 | F1_ACADEMY`) via closure state; daftar driver dengan Fog-of-War (`getDisplayedDriverInfo`), tombol `Send Scout` (`startScoutDriver`; tampilkan sisa hari scout aktif), panel negosiasi ringkas (role MAIN seat1/2 / RESERVE / ACADEMY, salaryM, years, signingBonusM, offerRole, tombol Offer → `createDriverNegotiation` lalu `resolveDriverNegotiation` & tampilkan feedback/counter; tombol `Sign as Main Driver` terkunci dengan alasan jelas bila SL<40 / usia<18).
  - Sub-tab Staff (**L1123**):
    1. **LEADS**: sudah menampilkan 3 Car Engineer + Gardening Leave queue.
    2. **RACE_ENG**: sudah menampilkan 2 Race Engineer + affinity.
    3. **MARKET**: toggle `Car Engineers` vs `Race Engineers`; daftar dari database dengan fog (`isCarEngineerScouted` / `isRaceEngineerScouted`), label `Free Agent (Instant)` vs `F1 Rival (Gardening Leave X days)`, tombol `Scout` (`startScoutEngineer`) & `Hire` (pilih role untuk Car Engineer / pilih Car1/Car2 untuk Race Engineer → `hireCarEngineer` / `hireRaceEngineer`), tampilkan salary/buyout/ovr.
  - `recordRaceResult` (**L1886**): tambah `increaseRaceEngineerAffinity(state)` setelah `evaluateWeekendSponsors` (**L1921**) & sebelum `save()`; `resetPendingGridPenalty(state)` sudah dipanggil Fase 2 setelah race selesai.
  - CSS append untuk komponen market/negosiasi/filter/fog (`.hm-ot-market-row`, `.hm-ot-fog`, dll).
  - **Verifikasi Fase 4:** test headless (`scratch/check-offtrack.ts`): tolak main seat SL<40; scouting membuka fog-of-war (`startScoutDriver` → `advanceOneDay` sampai selesai → `isDriverScouted` true & OVR terbuka); hire Car Engineer dari tim F1 rival → masuk `gardeningLeaveQueue` `daysRemaining > 0`, setelah hari habis pindah ke `state.carEngineers[role]`; free agent langsung aktif; ganti Race Engineer lalu `setActiveEngineers` → radio `handleCommand` memakai `engineerName` callsign baru; `processFp1RookieSession` menambah SL reserve & `rookieFp1Counts`; `weekend.setGridPenalties` memindahkan mobil di `getStartingGridOrder()`. Gate `tsc` + `build`.
  - **Catatan `main.ts` roster sync:** `drivers[seat].gridPosition`/`id` tetap dipakai `recordRaceResult` untuk poin; pastikan `syncPlayerRosterFromCareer()` mempertahankan `id`, `gridPosition`, `tyre`, `livery`, `emotion` object reference (`drivers[0]`/`drivers[1]` dipakai `simInputs` & `raceScene` tiap tick). Jangan ganti array `drivers` dengan objek baru (banyak referensi `const drvs = drivers` di tick 10Hz).

---

## 4. Checklist Verifikasi Akhir Fase 4 — ✅ SEMUA LULUS (2026-12-17)

> **STATUS: LULUS.** `npx tsc --noEmit` exit `0`; `npm run build` exit `0` (`43 modules transformed`, `built in 3.81s`); `node scratch/check-offtrack.mjs` → `Checks: 152 · Failures: 0`; regresi Fase 1–3 0 failures; audit Bahrain 4/4 ✓; `package.json`/`package-lock.json` = `0.4.0`; `CHANGELOG.md` `[0.4.0] — 2026-12-17`; `DEV_LOG.md` Bagian 8–11; `README.md` diperbarui. Checklist di bawah dipertahankan sebagai referensi — Fase 5 jangan mengulang perubahan `src/`.

### 4.1 Typecheck & Build Produksi
```powershell
npx tsc --noEmit
npm run build
```
Keduanya wajib exit `0`. Catat jumlah modules & ukuran output final.

### 4.2 Smoke Test Headless Off-Track (`scratch/check-offtrack.ts`)
Buat test headless (esbuild + node) yang menguji **seluruh** mekanik off-track & database (boleh mengimpor/menyalin assertion dari `scratch/check-offtrack-phase1.ts` + `scratch/check-car-dev.ts` + `scratch/check-sponsorship.ts` + menambah Fase 4; ketiganya sudah PASS: 0 failures). Minimal mencakup:
- Database `>=105` drivers lintas F4/F3/F2/F1 Academy/F1 Reserve/F1, `>=40` Car Engineers, `>=30` Race Engineers, `24` Sponsors, semua ID unik.
- Migrasi `v1 → v2` aman tanpa error (mock `localStorage` di Node).
- `advanceOneDay` melewati **ATR Reset** & **FIA Summer Shutdown** (R&D/manufaktur berhenti 14 hari Agustus, lalu lanjut).
- Siklus **Design → Warehouse Manufacture → Fit ke Car #1 → Crash Damage menghancurkan stok gudang → Emergency Manufacture** & pemotongan Cost Cap (`$215M`).
- Penambahan komponen PU ekstra memicu **Grid Penalty `+10` lalu `+5`**.
- Rekrutmen: penolakan Main Seat bila **Super Licence `< 40`**; scouting membuka fog-of-war; Hire Car Engineer (`costCapExempt: true`) dari tim rival memicu **Gardening Leave**; pergantian Race Engineer mengubah nama radio aktif (`teamRadio`).
- Sponsorship: sign menambah upfront & livery config mapping; evaluasi target met/miss; PR obligation attend/skip.
```powershell
.\node_modules\.bin\esbuild.cmd scratch/check-offtrack.ts --bundle --platform=node --format=esm --outfile=scratch/check-offtrack.mjs
node scratch/check-offtrack.mjs
```

### 4.3 Audit Regresi Balapan 3D/Sim (`scripts/full-race-audit.ts`)
```powershell
.\node_modules\.bin\esbuild.cmd scripts/full-race-audit.ts --bundle --platform=node --format=esm --outfile=scratch/full-race-audit.mjs
node scratch/full-race-audit.mjs
node scratch/full-race-audit.mjs --melbourne
node scratch/full-race-audit.mjs --shanghai
```
Semua skenario wajib tetap `ALL METRICS BALANCED & REALISTIC ✓` (catatan historis v0.3.6: Austria 3/4 karena item batas bawah `Dry FL 62.30s` yang sudah ada sebelumnya; 3 skenario lain 4/4). Fase 2 sudah memverifikasi Bahrain 4/4 ✓.

### 4.4 Update Dokumentasi Proyek (Setelah Semua Tes Lulus)
- Bump `package.json` & `package-lock.json` versi `0.3.6 → 0.4.0`.
- Finalisasi entri `[0.4.0]` di `CHANGELOG.md` (hapus label IN PROGRESS, tambah detail Fase 4 + hasil verifikasi final).
- Tambah/rapikan ringkasan teknis Fase 4 di `DEV_LOG.md` (Bagian 8–10 sudah ada untuk Fase 1–3).
- Perbarui `README.md` daftar modul & fitur off-track baru.
- Opsional sinkronisasi `GAME_DESIGN.md` / `MECHANICS_AND_RULES.md`; jangan ekspos nilai developer-only regulations preview ke UI pemain.

---

## 5. Catatan / Jebakan yang Sudah Ditemukan (Fase 1–4)

- **Nomor baris `main.ts` pasca-Fase 3** (dokumen lama bergeser): `physics.step` **L3887**; `recordRaceResult` call **L744**; `createGameMenu` **L3716–3781**; `onSyncCareer` **L3778**; `syncSponsorsAndCrewFromCareer` **L244** (dipanggil L441, L3778–3779, L3782, L4225); boot restore **L4214–4228**; `simInputs.push` **L4115**. Lihat daftar lengkap Bagian 1.
- `careerState.ts` memakai `ACTIVE_REGULATIONS.specs.costCapUsdM` untuk Cost Cap ($215M) — jangan hardcode angka berbeda; jangan ekspos `REGULATIONS_2027_PREVIEW`.
- `continueDays` stop reason race weekend = `'raceWeekend'`; `handleContinue()` di `gameMenu` sudah otomatis memanggil `opts.onStartOrResumeRace()` saat `stoppedReason === 'raceWeekend'` dan `!raceCompletedThisRound`. Jangan rusak alur ini.
- `state` di `gameMenu.ts` adalah `let state = getCareerState()` dan di-`resetCareer()` diganti objek baru (`resetCareerState()`); jangan simpan alias `const teamPoints = state.teamPoints` (basi setelah reset) — gunakan `state.teamPoints` langsung.
- `careerClock.advanceOneDay` membuat email feeder bulanan dan rival dev mingguan; test `continueDays` ke race weekend sebaiknya kosongkan `pendingObligations` & `activeSponsors` dulu agar tidak berhenti di obligation due.
- Saat `npm run build` sekarang `41 modules transformed` (`built in 3.08s`, JS `1,057.59 kB / gzip 318.26 kB`, CSS `74.25 kB / gzip 14.60 kB`); warning chunk >500 kB sudah ada sebelumnya dan bukan error.
- **Fase 2 — `getRdPaceBonusFactor` sekarang selalu mengembalikan `1`** karena performa mobil diterapkan via `carPerf` (`CarPerformanceProfile`) di `f1Physics`. Jangan menambah bonus pace kedua di `main.ts` (double counting).
- **Fase 3 — `recordRaceResult` parameter ke-4 sudah di-rename menjadi `fastestPitTeam`** dan `evaluateWeekendSponsors(state, qualResults, raceResults, fastestPitTeam ?? null)` dipanggil di dalamnya sebelum `save()` (qual dari `opts.getDrivers().map(d => ({ carId: d.id, code: d.code, position: d.gridPosition, gridPosition: d.gridPosition }))`, race dari `sortedDrivers.map(d => ({ carId: d.id, code: d.code, position: d.position, dnf: d.dnf || d.dsq, gridPosition: d.gridPosition }))`).
- **Fase 2/3 — `damages` dikirim dari `main.ts` L723** sebagai `drivers.map(d => ({ ...d.damage, dnf: d.dnf }))` (bentuk `PostRaceDamageInput`). `applyPostRaceCarDamage` hanya memproses index 0 & 1 (mobil pemain).
- **Fase 2/3 — urutan `recordRaceResult`:** poin + board/reputasi + cash → `applyPostRaceCarDamage` → `applySessionPuWear(state, 'RACE', 104)` → `resetPendingGridPenalty` → `evaluateWeekendSponsors` → `save()`. Fase 4 menambahkan `increaseRaceEngineerAffinity(state)` setelah `evaluateWeekendSponsors` & sebelum `save()`.
- **Fase 3 — `evaluateWeekendSponsors`:** `perRaceUsd` selalu dibayar lalu bonus/penalti diterapkan; `adjustTeamReputation` dipanggil per sponsor aktif (met `+1`, miss `-1`; `+1/-1` juga dipanggil di `recordRaceResult` untuk hasil balapan, total keduanya wajar); email ringkasan hanya dikirim bila ada ≥1 sponsor aktif. `Q3_BOTH` memakai `qualResults[].position` (gameMenu mengirim `gridPosition`) dengan fallback `gridPosition` bila `qualResults` kosong.
- **Fase 3 — `sponsorInputSyncHook` (main.ts L241, diisi L3690–3695):** setiap `save()` di gameMenu memanggil `opts.onSyncCareer` → `sceneCtrl.setSponsors(buildSponsorConfig(st))` + menimpa nilai input drawer livery dengan decal sponsor aktif. Ini by design (deal sponsor mengendalikan decal 3D); edit manual di drawer hanya bertahan sampai save berikutnya.
- **Fase 3 — `resolveObligation`:** memakai `computeEmotionMood` dari `../types`; mood hanya dihitung ulang untuk driver `isPlayer`. Cash Attend memakai `Math.round(payUsd * (1 + hospitality.lvl * 0.05))`. Obligation `resolved !== 'PENDING'` ditolak.
- **Fase 3 — `getAvailableSponsorOffers`** mengecualikan sponsor aktif di tier tsb dan memfilter `minReputation`; UI menampilkan sponsor terkunci dari `getSponsorsByTier(tier)` (read-only) agar pemain tahu syarat reputasi.
- **Fase 3 — CSS:** append mulai L5274 (`.hm-ot-sponsor-*`); total 5361 baris; tetap append di akhir file.
- **Fase 2 — CSS fix:** blok `hm-ot-*` Fase 1 semula tertanam di dalam `.hm-wk-note` (kurang `}` di L4377, ada `}` nyasar setelah `@media`). Sudah diperbaiki; pastikan append CSS berikutnya di akhir file (bukan menyisip ke dalam blok).
- **Fase 2 — stok awal blueprint baseline = 2 unit** (`warehouseStock['bp_<PART>_2026_v1'] = 2`, terpasang di car1 & car2). Satu kerusakan pada satu mobil menurunkan stok ke 1 (tanpa fallback/emergency); kerusakan kedua (atau stok di-set 1) baru memicu fallback/emergency. Ini sesuai spec.
- **Fase 2 — PU extra grid penalty:** first per tipe per mobil `+10`, berikutnya `+5`, akumulasi di `pendingGridPenalty[carKey]`; `resetPendingGridPenalty` dipanggil di `recordRaceResult` (setara "setelah dipakai"). Fase 4 `weekend.setGridPenalties` membaca nilai ini saat weekend dibangun, jadi jangan reset di `resetWeekend`.
- **Fase 2 — `f1Physics` backward compatibility:** `carPerf` & `puWearPct` wajib opsional; default `NEUTRAL_CAR_PERF` & `100` menghasilkan output bit-identik v0.3.6 (sudah diverifikasi test parity & audit Bahrain 4/4).
- **Fase 2/3 — test:** `scratch/check-car-dev.ts` (69 checks, PASS) + `scratch/check-sponsorship.ts` (60 checks, PASS) + `scratch/check-offtrack-phase1.ts` (PASS) — referensi assertion. Saat Fase 4 selesai gabungkan ke `scratch/check-offtrack.ts`.
- **Fase 4 — `computeExpectedSalary` (recruitment.ts) memakai floor `$0.05M`** dan `resolveDriverNegotiation` memakai `Math.max(0.05, ...)` yang sama; jangan ubah floor hanya di satu tempat (rasio gaji pembalap F4 bergaji sangat kecil bisa mismatch → offer dianggap rendah).
- **Fase 4 — `applyPostRaceCarDamage(...).emergencyNeeded` adalah array string**, bukan boolean (`result.emergencyNeeded.length > 0`).
- **Fase 4 — affinity disimpan per `affinityKey(driverDbId, engineerId)`**; `swapTeamDriver` & `completeGardeningLeave` menulis `baseAffinityDrivers[code] ?? 42`. `increaseRaceEngineerAffinity` dipanggil di `recordRaceResult` **L2350** setelah `evaluateWeekendSponsors`.
- **Fase 4 — `teamRadio.handleCommand` memakai `performance.now()` cooldown 2.8 dtk per driver**; di test Node `performance.now()` bisa < 2800 → wajib override `performance.now` sebelum memanggil `handleCommand` (gunakan `Object.defineProperty(globalThis, 'performance', ...)`).
- **Fase 4 — `weekend.getStartingGridOrder()` mengembalikan copy dengan penalti** (tidak memutasi `finalGridOrder`/`sprintGridOrder`); `resetWeekend` tidak menghapus penalti — career sync (`syncSponsorsAndCrewFromCareer`) yang mengatur ulang tiap round.
- **Fase 4 — `syncPlayerRosterFromCareer()` WAJIB update in-place** `drivers[seat]` (referensi dipakai 10 Hz tick, `simInputs`, `raceScene`). Jangan mengganti array/objek driver. `dbId` di-stamp agar sync berikutnya early-return.
- **Fase 4 — `onStartOrResumeRace` memanggil `processFp1RookieSession(getCareerState())`** dan `saveCareerState(st)` sebelum `startWeekendSession()`; `fp1RookieProcessedRound` mencegah dobel per round.
- **Fase 4 — test:** `scratch/check-offtrack.ts` (152 checks) adalah konsolidasi Fase 1–4 dan wajib tetap lulus; test Fase 5 sebaiknya MEMBACA/menjalankan modul yang sama (bukan menyalin rumus).
- Sebelum selesai: hapus semua penanda sementara, pastikan tidak ada `__CARDEV_APPEND__`/`__CARS_HELPERS__`/`__TASK_APPEND__`/marker tertinggal, jalankan ulang `npx tsc --noEmit ; npm run build ; node scratch/check-offtrack.mjs` di akhir.

---

## 6. FASE 5 — Feature Simulation Harness (SELESAI — 2026-12-17, rilis `0.4.1`)

> **Status:** SELESAI & TERVERIFIKASI. Implementasi: `scratch/feature-sim.ts` (1.983 baris → bundle `scratch/feature-sim.mjs` 230.3kb), `scratch/feature-sim.config.json` (135 baris), `scratch/feature-sim.scenarios/{01-season-cycle,02-youth-academy,03-staff-radio-weekend}.json`. Dokumentasi: `CHANGELOG.md` `[0.4.1]`, `DEV_LOG.md` Bagian 12, `README.md`. **Tidak ada perubahan pada `src/`.** Ringkasan implementasi & peta baris: **Bagian 6.4** di bawah; spesifikasi 6.1–6.3 dipertahankan sebagai referensi.
>
> **Tujuan:** menyediakan **file konfigurasi yang bisa dibaca & ditulis manusia** + **runner simulasi** untuk menjalankan **semua fitur off-track Fase 1–4** secara berurutan dan menghasilkan laporan yang mudah diaudit. Fase 5 **tidak menambah mekanik baru di `src/`**; fokus pada harness, skenario, laporan, dokumentasi, dan verifikasi regresi.

### 6.1 Deliverable yang harus dibuat
1. **`scratch/feature-sim.config.json`** — konfigurasi skenario default yang ramah dibaca/diedit (JSON murni):
   - Field atas: `schemaVersion: 1`, `name`, `description`, `startDateIso` (mis. `"2026-04-01"`), `currentRound` (opsional), `roundsToSimulate`, `seed`, `reportBase` (`"scratch/feature-sim-report"`), `persistStatePath` (opsional), `failFast`.
   - `initialOverrides` (opsional): `balanceUsd`, `teamReputation`, `facilities` level, `activeSponsors`, `pendingObligations` (biasanya `[]` agar Smart Stop stabil saat simulasi panjang), `activeSeats`.
   - `actions[]` — array `{ "kind": "...", "params": {...}, "label": "..." }`. **Kind wajib didukung:**
     - Inti: `CONTINUE_DAYS` (`{ days }` → `continueDays(state, days)`; catat `stoppedReason` & events), `ADVANCE_ROUND` (`advanceCareerRound`), `RACE_RESULT` (`{ qual: SponsorQualResult[], race: SponsorRaceResult[], fastestPitTeam }` → `evaluateWeekendSponsors` + `increaseRaceEngineerAffinity` + `resetPendingGridPenalty`), `SPRINT_RESULT`.
     - Fase 2: `START_RD` (`{ partType, mode, wtRuns, cfdRuns, engineersAllocated, intensity }`), `ORDER_MFG` (`{ blueprintId, units, speed }`), `FIT_PART` (`{ blueprintId, carIndex }`), `APPLY_DAMAGE` (`{ damages: PostRaceDamageInput[] }`), `APPLY_PU_WEAR` (`{ session, tempPeak }`), `SWAP_PU` (`{ carIndex, type, componentId }`), `BUY_PU_EXTRA` (`{ carIndex, type }`), `UPGRADE_FACILITY` (`{ facilityId }`), `MAINTAIN_FACILITY` (`{ facilityId }`).
     - Fase 3: `SIGN_SPONSOR` (`{ sponsorId }`), `EVALUATE_WEEKEND` (sama seperti `RACE_RESULT`), `RESOLVE_OBLIGATION` (`{ obligationId, attend }`).
     - Fase 4: `SCOUT_DRIVER` (`{ driverId }`), `SCOUT_ENGINEER` (`{ engineerId, kind }`), `START_NEGOTIATION` (`{ driverId, role, seat?, salaryM?, salaryFactor?, years, signingBonusM?, signingBonusFactor?, offerRole }` — bila `salaryM` kosong pakai `getExpectedDriverSalary × salaryFactor`), `RESOLVE_NEGOTIATION` (`{ negotiationId }` atau `{ driverId }`), `HIRE_CAR_ENGINEER` (`{ engineerId, role }`), `HIRE_RACE_ENGINEER` (`{ engineerId, carIndex }`), `SET_FP1_ROOKIE` (`{ idx: 0|1|null }`), `PROCESS_FP1_ROOKIE`, `PROMOTE_ACADEMY` (`{ driverId, target, seat? }`), `SWAP_DRIVER` (`{ seat, driverId }`), `INCREASE_AFFINITY`.
     - Weekend/radio check: `WEEKEND_CHECK` (`{ setupFeedbackCar0, affinityCar0, penalties: {0?:n,1?:n}, rookieIdx?, rookieCode? }` → `createWeekendController`, set boost/penalty/rookie, jalankan `notifyLapCrossed` untuk membandingkan confidence, laporkan `getStartingGridOrder()` & `getFp1RookieDriver()`), `RADIO_CHECK` (`{ code, kind: RadioCommandKind }` → `setActiveEngineers` dari `getRaceEngineerInfoForDriver` seluruh grid lalu `createTeamRadioSystem().handleCommand` dengan driver dummy; laporkan `engineerName`, `driverSurname`, scaling emosi).
   - `expectations[]` — assertion deklaratif: `{ "path": "balanceUsd", "op": ">=", "value": 0 }`, `{ "path": "activeSeats.car1DriverId", "op": "==", "value": "..." }`, `{ "afterActionIndex": n }`. Operator minimal: `==`, `!=`, `>=`, `<=`, `>`, `<`, `truthy`, `falsy`, `includes`, `length>=`, `length==`. Path dotted + index array (`driverProgression.max_verstappen.ovr`, `inbox.0.tag`).
   - `scenarios` opsional: bila ada, runner menjalankan tiap skenario dengan base config lalu menulis satu laporan gabungan.
2. **`scratch/feature-sim.ts`** — runner TypeScript (di-bundle esbuild → `scratch/feature-sim.mjs`), **tanpa dependency baru**:
   - Baca config: default `scratch/feature-sim.config.json`, atau `--config <path>`; `--check-only` (validasi skema tanpa eksekusi), `--json` (ringkas ke stdout).
   - Puaskan `localStorage` in-memory (seperti `scratch/check-offtrack.ts`) sebelum memanggil `loadCareerState`/`createDefaultCareerState`.
   - Determinisme: tidak memakai `Math.random()`/`Date.now()` untuk logika; RNG ber-seed (mulberry32/xorshift dari `seed`) hanya untuk bagian stokastik; tanggal selalu dari `state.currentDateIso`.
   - Dispatch action lewat `Record<ActionKind, handler>` + validasi unknown kind → gagal jelas. Gunakan **API Fase 1–4 langsung** (jangan menyalin rumus): `careerState`, `careerClock`, `carDevelopment`, `sponsorship`, `recruitment`, `staffMarket`, `teamRadio`, `weekend`.
   - Ringkasan metrik bertahap (setelah tiap action): `dateIso`, `round`, `balanceUsd`, `costCapSpentM`, `nonCapSpentM`, `teamReputation`, `boardConfidence`, jumlah inbox, `activeSponsors` (tier/trust/weekendsEvaluated), `pendingObligations` (status), `partBlueprints`, `warehouseStock`, `fittedSpecs`, `activeRdProjects`, `manufacturingQueue`, `puPool` wear, `gardeningLeaveQueue`, `activeScouts`, `scoutingReports`, `academyDriverIds`, `activeSeats`, `driverEngineerAffinity`, `rookieFp1Counts`, `fp1RookieProcessedRound`.
   - Keluaran: `scratch/feature-sim-report.md` (tabel timeline action + metrik + hasil expectation ✅/❌ + ringkasan per fase) dan `scratch/feature-sim-report.json` (machine-readable `{ config, timeline, metrics, expectations: [{pass, actual, expected, label}], summary }`). Opsional tulis state akhir ke `persistStatePath`.
   - Exit code `0` bila semua expectation lulus; `1` bila ada yang gagal/validasi config gagal (cetak daftar gagal).
3. **Skenario contoh (disarankan) `scratch/feature-sim.scenarios/`**:
   - `01-season-cycle.json` — siklus musim disederhanakan: CONTINUE_DAYS melewati ATR reset & Summer Shutdown, R&D → manufaktur → fit, damage/emergency, PU extra (+10/+5), sponsor sign + evaluasi 3 weekend (met/miss/streak), PR attend/skip, race result + affinity, upgrade fasilitas.
   - `02-youth-academy.json` — scouting F3/F4 + engineer (fog → OVR), negosiasi counter → revisi → ACCEPTED (RESERVE/ACADEMY/MAIN + buyout), promosi akademi, rookie FP1 (SL +2), swap driver + affinity.
   - `03-staff-radio-weekend.json` — hire Car Engineer rival (gardening leave → aktif) & free agent, hire Race Engineer rival/free agent, `getRaceEngineerInfoForDriver` + `RADIO_CHECK` callsign baru, `WEEKEND_CHECK` grid penalty & engineer boost, sponsor TECHNICAL → mfg discount/perf.
4. **Dokumentasi:** update `README.md` (cara menjalankan `.\node_modules\.bin\esbuild.cmd scratch/feature-sim.ts --bundle --platform=node --format=esm --outfile=scratch/feature-sim.mjs ; node scratch/feature-sim.mjs ; node scratch/feature-sim.mjs --config scratch/feature-sim.scenarios/01-season-cycle.json`), `CHANGELOG.md` (tambah bagian Phase 5 di `[Unreleased]` atau `[0.4.1]` sesuai aturan rilis), `DEV_LOG.md` Bagian 12, dan perbarui Bagian 6 file ini menjadi status selesai + nomor baris.

### 6.2 Aturan & batasan Fase 5
- Zero external assets/packages (cukup `node:fs`, `node:path`, `node:process` + modul repo). PowerShell 5.1: chaining `;`, pakai tool `editor` untuk menulis file, jangan `Set-Content`.
- **Jangan mengubah mekanik `src/*`** kecuali menemukan bug nyata; bila ada bug: catat di laporan, buat perbaikan minimal, tambahkan assertion regresi ke `scratch/check-offtrack.ts` (atau test Fase 5), dan update `CHANGELOG.md`/`DEV_LOG.md`. Jangan menyentuh file blacklist (geometri, scene 3D, audio, AI on-track, `regulations.ts`, `calendar2026.ts`).
- Jalankan `npx tsc --noEmit` & `npm run build` tetap exit `0` (tsconfig hanya `src`, tetapi jangan merusak build). Jalankan `node scratch/check-offtrack.mjs` → tetap 152 checks / 0 failures. Audit Bahrain `node scratch/full-race-audit.mjs` → tetap 4/4 ✓.
- Config default `scratch/feature-sim.config.json` **harus lulus 0 failure** saat dijalankan tanpa argumen; skenario contoh juga harus lulus (atau tandai ekspektasi yang memang diharapkan gagal dengan `expectFailure: true` dan jelaskan).
- Laporan harus deterministik (dua kali run → isi `.json` identik kecuali timestamp yang memang tidak dipakai) dan tidak menulis ke `src/`, `index.html`, `dist/`, atau `node_modules/`.

### 6.3 Gate verifikasi Fase 5 (jalankan setelah implementasi)
```powershell
npx tsc --noEmit
npm run build
.\node_modules\.bin\esbuild.cmd scratch/feature-sim.ts --bundle --platform=node --format=esm --outfile=scratch/feature-sim.mjs
node scratch/feature-sim.mjs
node scratch/feature-sim.mjs --config scratch/feature-sim.scenarios/01-season-cycle.json
node scratch/feature-sim.mjs --config scratch/feature-sim.scenarios/02-youth-academy.json
node scratch/feature-sim.mjs --config scratch/feature-sim.scenarios/03-staff-radio-weekend.json
node scratch/check-offtrack.mjs
node scratch/full-race-audit.mjs
```
Semua wajib exit `0` (kecuali skenario negatif yang sengaja ditandai `expectFailure: true`), lalu finalisasi dokumentasi (Bagian 6 file ini, `CHANGELOG.md`, `DEV_LOG.md`, `README.md`) dan bump versi bila diperlukan.

### 6.4 Implementasi Fase 5 (SELESAI) — peta baris & hasil verifikasi

**File baru**
- `scratch/feature-sim.ts` (1.983 baris) — runner; bundle `scratch/feature-sim.mjs` (230.3kb) via `.\node_modules\.bin\esbuild.cmd scratch/feature-sim.ts --bundle --platform=node --format=esm --outfile=scratch/feature-sim.mjs`. Peta baris: tipe config/`PHASE_BY_KIND` **L1–207**; shim `localStorage` + `mulberry32` **L209–230**; `resolvePath` **L252**; `applyOp` **L277**; `snapshotMetrics` **L325**; `handleContinueDays` **L508**; `handleAdvanceRound` **L543**; `handleRaceResult` **L554**; `handleSprintResult` **L596**; `handleAutoRound` **L628**; `handleStartRd` **L680**; `handleOrderMfg` **L694**; `handleFitPart` **L705**; `handleApplyDamage` **L717**; `handleApplyPuWear` **L726**; `handleSwapPu` **L738**; `handleBuyPuExtra` **L746**; `handleUpgradeFacility` **L760**; `handleMaintainFacility` **L786**; `handleSignSponsor` **L797**; `handleResolveObligation` **L809**; `handleScoutDriver` **L832**; `handleScoutEngineer` **L844**; `handleStartNegotiation` **L855**; `handleResolveNegotiation` **L879**; `handleHireCarEngineer` **L909**; `handleHireRaceEngineer` **L927**; `handleSetFp1Rookie` **L950**; `handleProcessFp1Rookie` **L962**; `handlePromoteAcademy` **L981**; `handleSwapDriver` **L1002**; `handleIncreaseAffinity` **L1020**; `handleWeekendCheck` **L1043**; `buildDummyDriver` **L1086**; `handleRadioCheck` **L1129**; `HANDLERS` **L1185**; `validateConfig` **L1237**; `applyOverrides` **L1436**; `evaluateExpectation` **L1524**; `executeRun` **L1548**; `buildMarkdownRun` **L1688**; `writeReport` **L1770**; `main` **L1822**.
- `scratch/feature-sim.config.json` (135 baris) — `default-offtrack-tour`: 34 action + `roundsToSimulate: 5`, 59 expectation + 1 expected-fail; `reportBase: scratch/feature-sim-report`; `persistStatePath: scratch/feature-sim-final-state.json`.
- `scratch/feature-sim.scenarios/01-season-cycle.json` (102 baris, 40 exp, `roundsToSimulate: 12`); `02-youth-academy.json` (93 baris, 45 exp + 1 expected-fail); `03-staff-radio-weekend.json` (92 baris, 61 exp + 1 expected-fail).
- Laporan hasil run (deterministik, tanpa timestamp): `scratch/feature-sim-report.md/.json`, `scratch/feature-sim-report-01-season-cycle.*`, `-02-youth-academy.*`, `-03-staff-radio-weekend.*`, `scratch/feature-sim-final-state.json`.

**Semantik & ekstensi (lihat `DEV_LOG.md` Bagian 12 untuk detail)**
- `CONTINUE_DAYS` mendukung `repeat: true` + `stopOn[]` (default `['raceWeekend','negotiationPending']`) agar bisa melewati Smart Stop sekunder.
- `roundsToSimulate` menjalankan `AUTO_ROUND` setelah `actions[]`: maju sampai race weekend → `RACE_RESULT` sintetis P1/P2 (sponsor eval + affinity + grid penalty reset + `GP_POINTS` + hadiah + PU wear RACE) → sprint sintetis bila `getRound().isSprint` → `advanceCareerRound`; round yang sudah di-race eksplisit langsung di-advance.
- `START_NEGOTIATION` menerima `salaryFactor`/`signingBonusFactor` (× `getExpectedDriverSalary`); `RESOLVE_NEGOTIATION` menerima `driverId`; `RESOLVE_NEGOTIATION` mengembalikan `ok=true` juga untuk `COUNTERED`; `RESOLVE_OBLIGATION` menerima `obligationId: "first"`.
- `UPGRADE_FACILITY`/`MAINTAIN_FACILITY` meniru handler UI (`$4M` / `$0.5M`, Cost Cap).
- Expectation `actionResult.*` membaca entri timeline; `includes` array mendukung substring string & `JSON.stringify` item; `expectFailure: true` membalik hasil assertion.
- `scenarios[]` = shallow-merge dengan base, satu laporan gabungan di `reportBase` base.

**Verifikasi Fase 5 (semua lulus):**
| Cek | Hasil |
| :--- | :--- |
| `npx tsc --noEmit` | exit `0` |
| `npm run build` | exit `0` — `built in 3.45s`, JS `1,093.67 kB / gzip 327.15 kB`, CSS `74.97 kB / gzip 14.76 kB` |
| `node scratch/feature-sim.mjs` | `59/59 passed · 1 expected-fail` (39 action, 0 failed), exit `0`; deterministik (hash JSON sama pada 2 run) |
| `node scratch/feature-sim.mjs --check-only` / `--json` | `CONFIG OK` / ringkasan JSON; config invalid/missing/argumen salah → exit `1` |
| `01-season-cycle.json` | `40/40 passed`, exit `0` |
| `02-youth-academy.json` | `45/45 passed · 1 expected-fail`, exit `0` |
| `03-staff-radio-weekend.json` | `61/61 passed · 1 expected-fail`, exit `0` |
| `node scratch/check-offtrack.mjs` | `Checks: 152 · Failures: 0` |
| `node scratch/full-race-audit.mjs` | **4/4 `ALL METRICS BALANCED & REALISTIC ✓`** |

**Rilis:** `package.json` + `package-lock.json` = **`0.4.1`**; `CHANGELOG.md` `[0.4.1] — 2026-12-17`; `DEV_LOG.md` Bagian 12; `README.md` (Skrip Headless + struktur proyek).