# CODE_MAP — Indeks 5 File Monolit `F1Manager`

Gunakan peta ini sebelum `Grep` + `Read` parsial (`offset` + `limit <= 200`). Nomor baris bersifat patokan hasil scan 2026-12-25; selalu konfirmasi baris presisi via `Grep` jika file sudah berubah.

---

## 1. `src/main.ts` (5.956 baris)
Koordinator 10 Hz simulasi, binding DOM HUD, runtime weekend/circuit, Fast Session Sim, & QA panel.

| Rentang Baris | Isi / Simbol Kunci |
| :--- | :--- |
| `L1–L333` | Imports, konstanta & DOM refs |
| `L334–L572` | `teamLiveryFor`, `syncPlayerTeamGridFromCareer`, `syncPlayerRosterFromCareer`, `syncPitEngineer`, `syncSponsorsAndCrewFromCareer` |
| `L573–L724` | Radio system (`signalRadio`, `endRadio`, `displayRadioExchange`, `tickRadio`, `showRadio`) |
| `L725–L884` | `preparedScore`, `confidenceBadge`, `raceStartingGrid`, `lastStopLap` |
| `L885–L993` | `resetTyreAllocationForWeekend`, `configureWeekendForRound`, `applyCircuitRuntime`, `syncCircuitRuntime`, `refreshCircuitDebugUi`, `setDebugCircuit` |
| `L994–L1302` | `addEngineerLog`, `showToast`, `renderFlagBanner`, `enterRedFlagPitLaneService`, `completeRedFlagAndRestart` |
| `L1303–L1978` | `recordStewardPoints`, formatting lap/clock/sector, `selectViewedDriver`, `renderLeaderboard`, `scrollLeaderboardToFocus` |
| `L1979–L2487` | `tacticsRestriction`, `updateWarning`, `syncUI`, `renderTimedSessionBar` |
| `L2488–L2571` | TASK-10: FIA Tyre Allocation & Mandatory Tyre Return helpers |
| `L2572–L2918` | TASK-24: Fast Session Sim (`runFastTimedSession`, `runFastQualifyingFull`, `runFastRace`, `runFastPreSeasonTestDay`) |
| `L2919–L3466` | Tyre allocation panel HTML/action, modals (`renderSetupModal`, `renderSessionEndModal`, `renderIncidentReplayPip`, `renderPitBroadcastPopup`, `renderPostRaceModal`) |
| `L3467–L3951` | Telemetry trace buffers, `drawTraceOscilloscope`, `drawTrackRadar`, `renderPaddockTelemetry`, `bindTacticsHelp` |
| `L3952–L4577` | HUD controls: `openPit`, leaderboard toggle, speed-up compact menu, grip chip, minimap expand, Pitwall quick cmd, V6 audio toggle, camera preset dropdown |
| `L4647–L5175` | `launchPostRaceCeremony`, `triggerDevFinishPodium`, `triggerDevRaceStart`, `startWeekendSession`, `sendOrRecallTimedCar`, `devJumpToSession` |
| `L5176–L5715` | `closeHqDrawer`, `ensureTrackCamera`, `toggleAutoManage`, `requestTeamSwap`, `qaRaceControl`/`qaRunPitTest`/`qaRunDoubleStack`/`qaForceWeather`/`qaCrashTest`, QA Panel, `renderCircuitSwitcherButtons`, livery/sponsor inputs, `returnToLiveSession`, `updateHubIncidents` |

---

## 2. `src/scene/raceScene.ts` (3.674 baris)
Engine Three.js, kamera broadcast/T-cam/garasi, state machine pit/SC/red flag, minimap, dan replay ring-buffer.

| Rentang Baris | Isi / Simbol Kunci |
| :--- | :--- |
| `L55–L370` | Exported interfaces: `CarSimInput`, `CarPitInfo`, `RaceSceneController` |
| `L371–L496` | `createRaceScene`, inisialisasi Three.js `scene`, `camera`, & mesh `scGroup` (Safety Car) |
| `L671–L829` | State array per mobil (`carT`, `carLane`, `carVisT`, dll.), state pit (`pitPhase`, `pitBoxTimer`, `pitCompound`, dll.), `markDnf` |
| `L830–L989` | AI per driver, camera presets, 3D ring-buffer instant crash replay (`stopIncidentReplay`, `captureCarFrame`), pointer/wheel/pinch/resize |
| `L991–L1173` | Minimap bounds, backing store DPR, `rebuildMinimapBg`, `drawMinimap` |
| `L1174–L1297` | V4-03 dual-bay garage parking & metrics (`refreshGarageMetrics`, `refreshGarageSlots`, `garageStallTFor`, `placeCarParkedInGarage`, `halfWidthAtPitT`) |
| `L1298–L2158` | **`simulate(h)` hot loop** — AI, dinamika, pit state machine (`ENTRY`/`BOX`/`EXIT`/`RED_RETURN`/`GARAGE_*`), Safety Car, tabrakan (**0 GC alloc!**) |
| `L2159–L2995` | **`animate(now)` render loop** — interpolasi visual, lampu, update kamera (**0 GC alloc!**) |
| `L2996–L3674` | `applyLoadedTrack`, `requestCircuit`, dan return objek `RaceSceneController` |

---

## 3. `src/sim/careerState.ts` (4.349 baris)
Schema `CareerStateV2`, seluruh normalizer merge-safe, storage/migrasi v1→v2, Cost Cap, dan rollover musim.

| Rentang Baris | Isi / Simbol Kunci |
| :--- | :--- |
| `L68–L496` | Core types: Car Dev, TASK-06 sub-atribut focus, TASK-08 weight/correlation, PU pool, roster/staff, sponsor/PR, facilities |
| `L497–L719` | TASK-03 Mode B (12th team), TASK-04 Customer TRC, TASK-09 Grey Area & Heat Meter, `DriverLoan` |
| `L720–L1650` | TASK-20 pressure/targets (`normalizePressureAndTargets`), TASK-21 pit crew training (`normalizePitCrewTrainingState`), TASK-22 AI TP (`normalizeAiTeamRosters`, `normalizeAiTeamPrincipals`), TASK-23 regulation voting (`normalizeRegulationVotingState`) |
| `L2208–L2629` | Helper & normalizer TRC (`normalizeTrcSupplier`), weight (`normalizeWeightProgram`), grey-area (`normalizeGreyAreaProgram`) |
| `L2630–L3486` | Date UTC helpers, perf profile, ATR periods, default builders, `createCareerStateForTeam`, `normalizeCustomTeamInput`, `createCareerStateForCustomTeam` |
| `L3487–L3863` | Storage & migration: `loadCareerState`, `saveCareerState` |
| `L3864–L4222` | Inbox, expenditure, Cost Cap, `transferPlayerTeam`, transisi TRC |
| `L4223–L4523+` | Roster progression, `recordCareerGP`, `advanceCareerRound` |

---

## 4. `src/ui/gameMenu.ts` (6.804 baris)
Team Principal Hub 12 tab, New Career Wizard (Mode A/B), dan seluruh listener off-track.

| Rentang Baris | Isi / Simbol Kunci |
| :--- | :--- |
| `L319–L492` | `HubTab`, `GameMenuOptions`, `fmtDate`, `esc`, `renderSillySeasonTicker`, helper warna livery |
| `L493–L805` | `createGameMenu`, internal state, `save`, `syncLoanSeats`, Dual Naming resolvers (`driverDisplayName`, `sponsorDisplayName`, dll.) |
| `L806–L1278` | `renderDriverNegotiationPanel`, `engineerTerms`, `renderStaffMarket` |
| `L1279–L1781` | New Career Wizard: Mode A/B, `renderNewCareerTrcPicker`, `renderNewCareerPreSeasonToggle`, livery editor |
| `L1782–L2480` | Tab Home (`renderHomeClock`, driver/team/standings/prep/events/pressure banner, `renderHome`), `renderFastSimCard`, `renderPreSeasonTestingCard` |
| `L2481–L2757` | `renderInbox`, `renderCalendarOrCircuits` |
| `L2758–L3717` | Tab Cars: kartu TRC, R&D focus, feedback, weight, correlation, grey-area, `renderCarsDevTab`, `renderCarsWarehouseTab`, `renderCarsPuTab`, `renderCarsPowertrainTab`, `renderCarsTab` |
| `L3718–L4805` | `renderDriversTab`, `renderStaffOffers`, `renderStaffProfileModal`, `renderStaffTab`, `renderBoardContractCard`, `renderBoardTab`, `renderFinancesTab` |
| `L4806–L5212` | `renderStandingsTab`, `updateSessionButton`, `handleContinue`, `render()` |
| `L5213–L6639` | `attachDynamicListeners(contentEl)` (pola `otNotice` + `save()` + `render()`) |
| `L6640–L6804` | `bindStaticListeners()` |

---

## 5. `src/style.css` (8.642 baris)
Seluruh style HUD balap, modal, menu karier, mobile landscape, dan UI V3.

| Rentang Baris | Isi / Blok Style |
| :--- | :--- |
| `L1–L3341` | Race HUD & base layout |
| `L3342–L4687` | Modal & overlay utama |
| `L4688–L5718` | Off-Track Systems v0.4.0 Phase 1–4 (sponsorship, recruitment, scouting, negotiation) |
| `L5719–L5997` | TASK-03 Mode B wizard & TASK-06 R&D focus |
| `L5998–L8022` | Mobile / short-landscape & HUD upgrades |
| `L8023–L8849` | V3 Fase 1: Visual-First Driver Profile Modal & F1.com Standings |
| `L8850+` | V3-13: Paddock Dilemmas, FIA Prize Giving Gala & Next-Year Car Launch Concept |

---

## 6. Indeks Cepat Modul Non-Monolit
- **Referensi sirkuit kanonik:** `src/scene/monzaTrack.ts` (pit standar), `src/scene/madridTrack.ts` (pit custom OSM), `src/scene/trackShared.ts`, `src/scene/pitTiming.ts`, `src/scene/circuitTracks.ts`.
- **16 Sirkuit 3D:** `melbourne`, `shanghai`, `suzuka`, `bahrain`, `jeddah`, `miami`, `montreal`, `monaco`, `barcelona`, `austria`, `silverstone`, `spa`, `hungaroring`, `zandvoort`, `monza`, `madrid` (masing-masing punya `src/scene/<id>Track.ts` + `src/sim/<id>Geometry.ts`).
- **Config & Data:** `src/config/calendar2026.ts`, `src/config/namingMode.ts`, `src/config/regulations.ts` (dev-only), `src/data/*.ts`.
- **Scripts Audit/Training:** `scripts/full-race-audit.ts`, `scripts/train-ai.ts`, `scripts/train-strategy.ts`.
