/* Phase 1 verification: real databases, Career State v2, migration, daily career clock. */
import { getRound } from '../src/config/calendar2026';
import { setPreSeasonTestingEnabled } from '../src/sim/fastSessionSim';
import {
  DRIVERS_DATABASE,
  getDriverDbByCode,
  getDriverDbById,
  getDynamicSurnameMap,
  isSuperLicenceEligible,
} from '../src/data/driversDatabase';
import { CAR_ENGINEERS_DATABASE, RACE_ENGINEERS_DATABASE } from '../src/data/engineersDatabase';
import { SPONSORS_DATABASE } from '../src/data/sponsorsDatabase';
import {
  CAREER_SAVE_KEY_V1,
  advanceCareerRound,
  addDaysIso,
  atrAllocationPctForRank,
  buildAtrPeriodState,
  createDefaultCareerState,
  getConstructorRank,
  getCostCapStatus,
  getDaysUntilRace,
  getDriverProgress,
  loadCareerState,
  migrateV1ToV2,
  recordExpenditure,
} from '../src/sim/careerState';
import { advanceOneDay, continueDays, getAtrPeriodInfo, isSummerShutdown } from '../src/sim/careerClock';
import { getFeederStandings, simulateFeederRound } from '../src/sim/feederSeries';
import { careerStorageKeyForSlot } from '../src/sim/saveSlots';

let failures = 0;
function check(cond: boolean, label: string) {
  if (cond) console.log(`PASS  ${label}`);
  else {
    failures++;
    console.error(`FAIL  ${label}`);
  }
}

const store = new Map<string, string>();
(globalThis as unknown as { localStorage: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => {
    store.set(k, String(v));
  },
  removeItem: (k: string) => {
    store.delete(k);
  },
};

// ===== 1. Databases =====
console.log('\n[1] Databases');
check(DRIVERS_DATABASE.length >= 105, `Drivers DB >= 105 (got ${DRIVERS_DATABASE.length})`);
check(new Set(DRIVERS_DATABASE.map((d) => d.id)).size === DRIVERS_DATABASE.length, 'Driver IDs unique');
check(new Set(DRIVERS_DATABASE.map((d) => d.code)).size === DRIVERS_DATABASE.length, 'Driver codes unique');
const tierCounts: Record<string, number> = {};
for (const d of DRIVERS_DATABASE) tierCounts[d.tier] = (tierCounts[d.tier] ?? 0) + 1;
check(tierCounts.F1 === 22, `F1 active grid = 22 (got ${tierCounts.F1})`);
check(tierCounts.F1_RESERVE === 14, `F1_RESERVE = 14 (got ${tierCounts.F1_RESERVE})`);
check(tierCounts.F2 === 24, `F2 = 24 (got ${tierCounts.F2})`);
check(tierCounts.F3 === 22, `F3 = 22 (got ${tierCounts.F3})`);
check(tierCounts.F4 === 25, `F4 = 25 (got ${tierCounts.F4})`);
check(tierCounts.F1_ACADEMY === 6, `F1_ACADEMY = 6 (got ${tierCounts.F1_ACADEMY})`);
check(getDriverDbById('max_verstappen')?.code === 'VER', 'getDriverDbById max_verstappen = VER');
check(getDriverDbByCode('NOR')?.id === 'lando_norris', 'getDriverDbByCode NOR = lando_norris');
check(getDynamicSurnameMap().VER === 'VERSTAPPEN', 'Dynamic surname map VER = VERSTAPPEN');
check(isSuperLicenceEligible(getDriverDbById('max_verstappen')!) === true, 'VER is Super Licence eligible');
check(isSuperLicenceEligible(getDriverDbById('freddie_slater')!) === false, 'Freddie Slater NOT main-seat eligible');
check(CAR_ENGINEERS_DATABASE.length >= 40, `Car Engineers >= 40 (got ${CAR_ENGINEERS_DATABASE.length})`);
check(new Set(CAR_ENGINEERS_DATABASE.map((e) => e.id)).size === CAR_ENGINEERS_DATABASE.length, 'Car Engineer IDs unique');
check(CAR_ENGINEERS_DATABASE.every((e) => e.costCapExempt === true), 'All Car Engineers costCapExempt=true');
check(RACE_ENGINEERS_DATABASE.length >= 30, `Race Engineers >= 30 (got ${RACE_ENGINEERS_DATABASE.length})`);
check(new Set(RACE_ENGINEERS_DATABASE.map((e) => e.id)).size === RACE_ENGINEERS_DATABASE.length, 'Race Engineer IDs unique');
check(SPONSORS_DATABASE.length === 24, `Sponsors = 24 (got ${SPONSORS_DATABASE.length})`);
check(new Set(SPONSORS_DATABASE.map((s) => s.id)).size === 24, 'Sponsor IDs unique');
for (const tier of ['TITLE', 'PRINCIPAL', 'TECHNICAL', 'ASSOCIATE'] as const) {
  check(SPONSORS_DATABASE.filter((s) => s.tier === tier).length === 6, `Sponsor tier ${tier} = 6`);
}
check(
  SPONSORS_DATABASE.every((s) => s.liveryText.length <= 10 && s.liveryText === s.liveryText.toUpperCase()),
  'Sponsor liveryText <= 10 chars uppercase',
);

// ===== 2. Migration v1 -> v2 =====
console.log('\n[2] Career migration v1 -> v2');
store.clear();
store.set(
  CAREER_SAVE_KEY_V1,
  JSON.stringify({
    version: 1,
    currentRound: 6,
    raceCompletedThisRound: false,
    sprintCompletedThisRound: false,
    daysUntilRace: 5,
    balanceUsd: 12_345_678,
    costCapSpentM: 170.5,
    boardConfidence: 'High',
    teamPoints: { APX: 40, FER: 55 },
    driverPoints: { 0: 22, 1: 15 },
    carPartPerf: [92, 90, 89, 88, 87],
    facilityLevels: [
      { lvl: 4, cond: 95 },
      { lvl: 3, cond: 80 },
      { lvl: 3, cond: 90 },
      { lvl: 2, cond: 88 },
      { lvl: 3, cond: 95 },
      { lvl: 2, cond: 94 },
    ],
  }),
);
const migrated = loadCareerState();
check(migrated.version === 2, 'Loaded state version = 2');
check(migrated.currentRound === 6, 'Migrated currentRound = 6');
check(
  migrated.currentDateIso === addDaysIso(getRound(6).startDate, -5),
  `Migrated date = R6 start - 5 (${migrated.currentDateIso})`,
);
check(migrated.balanceUsd === 12_345_678, 'Migrated balanceUsd copied');
check(migrated.costCapSpentM === 170.5, 'Migrated costCapSpentM copied');
check(migrated.boardConfidence === 78, 'boardConfidence High -> 78');
check(migrated.teamPoints.FER === 55 && migrated.teamPoints[migrated.playerTeamId] === 40
  && !('APX' in migrated.teamPoints), 'Legacy APX points transferred to player team exactly once');
check(migrated.driverPoints[0] === 22, 'driverPoints migrated');
check(migrated.facilities.designCentre.lvl === 4, 'facilityLevels mapped (Design Centre lvl 4)');
const fwBp = migrated.partBlueprints.find((b) => b.partType === 'FRONT_WING' && b.specVersion === 1);
check(fwBp?.perfRating === 62, `Legacy carPartPerf mapped to rating 62 (got ${fwBp?.perfRating})`);
const slot = JSON.parse(store.get(careerStorageKeyForSlot('slot-1')) ?? 'null');
check(slot?.version === 2 && !store.has(CAREER_SAVE_KEY_V1), 'Migrated save stored in slot 1');
check(loadCareerState('slot-1').teamPoints[migrated.playerTeamId] === 40, 'Reload preserves points');
check(migrateV1ToV2(null).version === 2, 'migrateV1ToV2(null) safe');
// ===== 3. ATR period reset + Summer Shutdown freeze =====
console.log('\n[3] ATR reset & Summer Shutdown');
check(getAtrPeriodInfo('2026-01-01').periodIndex === 1, 'ATR period 1 starts Jan 1');
check(getAtrPeriodInfo('2026-03-02').periodIndex === 2, 'ATR period 2 starts Mar 2');
check(getAtrPeriodInfo('2026-07-01').periodIndex === 4, 'ATR period reset on Jul 1');
check(
  atrAllocationPctForRank(1) === 70 && atrAllocationPctForRank(3) === 80 &&
    atrAllocationPctForRank(11) === 120 && atrAllocationPctForRank(12) === 125,
  'ATR sliding scale including 11th and 12th teams',
);
const atrTest = buildAtrPeriodState(1, '2026-01-01', 10);
check(
  atrTest.allocationPct === 115 && atrTest.totalWtRuns === Math.round(320 * 1.15),
  'ATR P10 allocation 115% scales WT/CFD',
);
check(
  isSummerShutdown('2026-08-03') &&
    isSummerShutdown('2026-08-16') &&
    !isSummerShutdown('2026-08-17') &&
    !isSummerShutdown('2026-08-02'),
  'Summer shutdown 3-16 Aug boundaries',
);

const sAtr = createDefaultCareerState('2026-06-30');
sAtr.pendingObligations = [];
sAtr.activeSponsors = [];
const atrRes = advanceOneDay(sAtr);
check(atrRes.dateIso === '2026-07-01', 'advanceOneDay crosses to 2026-07-01');
check(sAtr.atrState.periodIndex === 4, `ATR periodIndex -> 4 (got ${sAtr.atrState.periodIndex})`);
check(atrRes.stopReasons.includes('atrPeriod'), 'ATR reset triggers Smart Stop reason');
check(
  sAtr.atrState.allocationPct === atrAllocationPctForRank(getConstructorRank(sAtr)),
  'ATR allocation recalculated from constructor ranking',
);
check(sAtr.atrState.remainingWtRuns === sAtr.atrState.totalWtRuns, 'ATR WT quota reset on new period');

const sShut = createDefaultCareerState('2026-08-02');
sShut.pendingObligations = [];
sShut.activeSponsors = [];
sShut.activeRdProjects.push({
  id: 'rd_test',
  partType: 'FRONT_WING',
  mode: 'DESIGN',
  season: 2026,
  engineersAllocated: 1,
  intensity: 'NORMAL',
  costUsd: 1_000_000,
  wtRuns: 10,
  cfdRuns: 100,
  totalDays: 5,
  daysRemaining: 5,
  targetSpecVersion: 2,
  perfGain: 5,
  startedIso: '2026-08-01',
});
sShut.manufacturingQueue.push({
  id: 'mfg_test',
  blueprintId: 'bp_FRONT_WING_2026_v1',
  partType: 'FRONT_WING',
  units: 1,
  speed: 'NORMAL',
  daysRemaining: 3,
  totalDays: 3,
  costUsd: 500_000,
});
const shutStart = advanceOneDay(sShut); // Aug 3
check(shutStart.shutdown === true && shutStart.stopReasons.includes('summerShutdownStart'), 'Shutdown starts Aug 3 with Smart Stop');
check(sShut.activeRdProjects[0].daysRemaining === 5, 'R&D frozen on shutdown day 1');
check(sShut.manufacturingQueue[0].daysRemaining === 3, 'Manufacturing frozen on shutdown day 1');
for (let i = 0; i < 13; i++) advanceOneDay(sShut); // Aug 4 .. Aug 16
check(sShut.currentDateIso === '2026-08-16', `Still at shutdown end date Aug 16 (got ${sShut.currentDateIso})`);
check(sShut.activeRdProjects[0].daysRemaining === 5, 'R&D still frozen on Aug 16');
check(sShut.manufacturingQueue[0].daysRemaining === 3, 'Manufacturing still frozen on Aug 16');
const shutEnd = advanceOneDay(sShut); // Aug 17
check(sShut.currentDateIso === '2026-08-17', `Date after shutdown = 2026-08-17 (got ${sShut.currentDateIso})`);
check(shutEnd.shutdown === false && shutEnd.stopReasons.includes('summerShutdownEnd'), 'Shutdown end Aug 17 triggers Smart Stop');
check(sShut.activeRdProjects[0].daysRemaining === 4, 'R&D resumes after shutdown (5 -> 4)');
check(sShut.manufacturingQueue[0].daysRemaining === 2, 'Manufacturing resumes after shutdown (3 -> 2)');
// ===== 4. continueDays smart stop & feeder race weekends =====
console.log('\n[4] continueDays & feeder simulation');
const r4 = getRound(4);
const sRace = createDefaultCareerState(addDaysIso(r4.startDate, -4));
sRace.currentRound = 4;
const period = getAtrPeriodInfo(sRace.currentDateIso);
sRace.atrState = buildAtrPeriodState(period.periodIndex, period.periodStartIso, getConstructorRank(sRace));
sRace.pendingObligations = [];
sRace.activeSponsors = [];
setPreSeasonTestingEnabled(sRace.seasonYear, false);
const cont = continueDays(sRace, 14);
check(cont.stoppedReason === 'raceWeekend', `continueDays stops at raceWeekend (got ${cont.stoppedReason})`);
check(sRace.currentDateIso === r4.startDate, `Arrived at R4 startDate ${r4.startDate}`);
check(getDaysUntilRace(sRace) === 0, 'getDaysUntilRace === 0 on race weekend');
check(cont.daysAdvanced === 4, `daysAdvanced = 4 (got ${cont.daysAdvanced})`);

const sFeed = createDefaultCareerState(getRound(1).startDate);
advanceCareerRound(sFeed);
const results = getFeederStandings(sFeed.feederBook, 'F3');
check(results.length === 22 && results[0].points > 0, 'Round 1 produces F3 standings');
check(results.every(r => getDriverProgress(sFeed, r.driverId).feederPts === r.points),
  'F3 points credited to each driver');
simulateFeederRound(sFeed);
check(sFeed.feederBook.rounds.F3?.length === 1 && sFeed.feederBook.rounds.F3[0].round === 1,
  'No duplicate or unscheduled F3 race at round 2');

// ===== 5. Expenditure & Cost Cap =====
console.log('\n[5] Expenditure & Cost Cap');
const sCap = createDefaultCareerState();
sCap.costCapSpentM = 214.5;
sCap.balanceUsd = 10_000_000;
const nonCapBefore = sCap.nonCapSpentM;
recordExpenditure(sCap, 1_000_000, 'RND', true);
const capStatus = getCostCapStatus(sCap);
check(capStatus.overCap === true && capStatus.spentM === 215.5, `Cost cap over breach detected (${capStatus.spentM})`);
check(sCap.balanceUsd === 9_000_000, 'Balance deducted by expenditure');
check(sCap.nonCapSpentM === nonCapBefore, 'Cap-included expense does not touch nonCap');
check(sCap.inbox[0].subject.includes('COST CAP BREACH'), 'FIA cost cap breach inbox generated');
const sNonCap = createDefaultCareerState();
const capBeforeNon = sNonCap.costCapSpentM;
const nonCapBeforeNon = sNonCap.nonCapSpentM;
recordExpenditure(sNonCap, 2_000_000, 'DRIVER_SALARY', false);
check(
  sNonCap.costCapSpentM === capBeforeNon && Math.abs(sNonCap.nonCapSpentM - (nonCapBeforeNon + 2)) < 1e-6,
  'Non-cap expenditure recorded to nonCapSpentM only',
);

// ===== Summary =====
console.log('\n===== PHASE 1 SMOKE TEST SUMMARY =====');
console.log(
  `Drivers: ${DRIVERS_DATABASE.length} · Car Engineers: ${CAR_ENGINEERS_DATABASE.length} · Race Engineers: ${RACE_ENGINEERS_DATABASE.length} · Sponsors: ${SPONSORS_DATABASE.length}`,
);
console.log(`Failures: ${failures}`);
if (failures > 0) process.exit(1);
console.log('PHASE 1 ALL CHECKS PASSED');

