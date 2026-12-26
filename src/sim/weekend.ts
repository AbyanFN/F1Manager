import type {
  CarSetupConfig,
  DriverState,
  SessionKind,
  TyreCompound,
  WeekendSessionId,
} from '../types';
import type { WeatherSnapshot } from './weather';
import { bindPracticeWeekend } from './carSetupAndPractice';
import {
  getRequiredCompoundForSession,
  isWetTrackFromRecommended,
} from './tyreAllocation';

export type CarRunPhase = 'GARAGE' | 'OUTLAP' | 'FLYING' | 'INLAP';

export interface DriverSetupState {
  setup: CarSetupConfig;
  optimal: CarSetupConfig;
  confidencePct: number; // 0..100 (built up across FP1/FP2/FP3 runs)
  acclimatizationPct: number; // 0..100 track familiarity
  feedback: [string, string, string, string, string];
  hasTestedRun: boolean;
}

export interface WeekendSessionMeta {
  id: WeekendSessionId;
  kind: SessionKind;
  title: string;
  durationSec: number;
  maxCars: number; // 10 for FP/Q1, 8 for Q2, 6 for Q3
  eliminateBottom: number; // 2 in Q1/Q2, 0 in Q3/FP
}

/**
 * 2026 FIA F1 Grand Prix Weekend Structure (11 Teams / 22 Drivers):
 * Standard Format (no Sprint at Bahrain 2026: FP1 -> FP2 -> FP3 -> Q1 -> Q2 -> Q3 -> RACE).
 * FIA 2026 22-Car Knockout Format: Q1 (22 -> 16, 6 out), Q2 (16 -> 10, 6 out), Q3 (Top 10 Pole).
 */
function buildSchedules(carCount: number, sprintLaps = 19): {
  standard: WeekendSessionMeta[];
  sprint: WeekendSessionMeta[];
} {
  // TASK-03: grid 12 tim / 24 mobil → Q1/SQ1 cut 8 mobil (24 → 16 → 10), format 22 mobil tetap 6-6-10.
  const q1Elim = carCount >= 24 ? 8 : carCount >= 20 ? 6 : carCount >= 16 ? 4 : 2;
  const q2Cars = Math.max(4, carCount - q1Elim);
  const q2Elim = carCount >= 20 ? 6 : carCount >= 16 ? 4 : 2;
  const q3Cars = Math.max(2, q2Cars - q2Elim);
  return {
    standard: [
      { id: 'FP1', kind: 'PRACTICE', title: 'FREE PRACTICE 1', durationSec: 1800, maxCars: carCount, eliminateBottom: 0 },
      { id: 'FP2', kind: 'PRACTICE', title: 'FREE PRACTICE 2', durationSec: 1800, maxCars: carCount, eliminateBottom: 0 },
      { id: 'FP3', kind: 'PRACTICE', title: 'FREE PRACTICE 3', durationSec: 1500, maxCars: carCount, eliminateBottom: 0 },
      { id: 'Q1', kind: 'QUALIFYING', title: 'QUALIFYING 1', durationSec: 1080, maxCars: carCount, eliminateBottom: q1Elim },
      { id: 'Q2', kind: 'QUALIFYING', title: 'QUALIFYING 2', durationSec: 900, maxCars: q2Cars, eliminateBottom: q2Elim },
      { id: 'Q3', kind: 'QUALIFYING', title: 'QUALIFYING 3 · POLE', durationSec: 720, maxCars: q3Cars, eliminateBottom: 0 },
      { id: 'RACE', kind: 'RACE', title: 'GRAND PRIX', durationSec: 0, maxCars: carCount, eliminateBottom: 0 },
    ],
    sprint: [
      { id: 'FP1', kind: 'PRACTICE', title: 'FREE PRACTICE 1', durationSec: 1800, maxCars: carCount, eliminateBottom: 0 },
      { id: 'SQ1', kind: 'QUALIFYING', title: 'SPRINT QUALI 1', durationSec: 720, maxCars: carCount, eliminateBottom: q1Elim },
      { id: 'SQ2', kind: 'QUALIFYING', title: 'SPRINT QUALI 2', durationSec: 600, maxCars: q2Cars, eliminateBottom: q2Elim },
      { id: 'SQ3', kind: 'QUALIFYING', title: 'SPRINT QUALI 3', durationSec: 480, maxCars: q3Cars, eliminateBottom: 0 },
      { id: 'SPRINT', kind: 'RACE', title: `SPRINT RACE (${Math.max(1, Math.round(sprintLaps))} LAPS)`, durationSec: 0, maxCars: carCount, eliminateBottom: 0 },
      { id: 'Q1', kind: 'QUALIFYING', title: 'QUALIFYING 1', durationSec: 1080, maxCars: carCount, eliminateBottom: q1Elim },
      { id: 'Q2', kind: 'QUALIFYING', title: 'QUALIFYING 2', durationSec: 900, maxCars: q2Cars, eliminateBottom: q2Elim },
      { id: 'Q3', kind: 'QUALIFYING', title: 'QUALIFYING 3 · POLE', durationSec: 720, maxCars: q3Cars, eliminateBottom: 0 },
      { id: 'RACE', kind: 'RACE', title: 'GRAND PRIX', durationSec: 0, maxCars: carCount, eliminateBottom: 0 },
    ],
  };
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export function createWeekendController(carCount: number, hasSprint = false, refLapSec = 95.4, sprintLaps = 19) {
  const { standard, sprint } = buildSchedules(carCount, sprintLaps);
  const schedule = hasSprint ? sprint : standard;
  let stageIdx = 0; // starts at FP1
  let clockSec = schedule[0].durationSec;
  let sessionFinished = false;

  const setupStates: DriverSetupState[] = Array.from({ length: carCount }, (_, i) => {
    const optimal: CarSetupConfig = {
      frontWing: 62 + ((i * 7) % 15) - 7,
      rearWing: 58 + ((i * 5) % 13) - 6,
      antiRoll: 52 + ((i * 9) % 15) - 7,
      camber: 48 + ((i * 3) % 11) - 5,
      toe: 44 + ((i * 11) % 13) - 6,
    };
    const initial: CarSetupConfig =
      i < 2
        ? { frontWing: 50, rearWing: 50, antiRoll: 50, camber: 50, toe: 50 }
        : {
            frontWing: clamp(optimal.frontWing + ((i % 3) - 1) * 6, 10, 95),
            rearWing: clamp(optimal.rearWing + (((i + 1) % 3) - 1) * 6, 10, 95),
            antiRoll: clamp(optimal.antiRoll + ((i % 2) === 0 ? 5 : -5), 10, 95),
            camber: clamp(optimal.camber + ((i % 2) === 1 ? 4 : -4), 10, 95),
            toe: clamp(optimal.toe + ((i % 3) - 1) * 5, 10, 95),
          };
    return {
      setup: initial,
      optimal,
      confidencePct: i < 2 ? 58 : 74 + (i % 5) * 3,
      acclimatizationPct: i < 2 ? 0 : 22,
      feedback: ['UNCHECKED', 'UNCHECKED', 'UNCHECKED', 'UNCHECKED', 'UNCHECKED'],
      hasTestedRun: false,
    };
  });

  const runPhase: CarRunPhase[] = Array(carCount).fill('GARAGE');
  const runTargetFlyingLaps = new Int32Array(carCount);
  const aiCooldownSec = new Float32Array(carCount);
  const eliminated = new Uint8Array(carCount);
  const lockedQualiPos = new Int32Array(carCount); // 1..10 once eliminated or after Q3
  const qualiBestLap = new Float64Array(carCount).fill(Infinity);
  let sprintGridOrder: number[] = Array.from({ length: carCount }, (_, i) => i);
  let finalGridOrder: number[] = Array.from({ length: carCount }, (_, i) => i);
  /** Sprint weekends re-open Parc Fermé between the Sprint and GP Qualifying. */
  let sprintSetupWindowOpen = false;
  /** Race Engineer setup-feedback boost per car (0..18 confidence points / acclimatisation scaling). */
  const engineerSetupBoost = new Float32Array(carCount);
  /** PU/component grid penalties per car index (places) applied when the starting grid is built. */
  let gridPenaltiesByCar: Record<number, number> = {};
  /** Rookie FP1 duty: which player car is handed to the reserve driver + their timing code. */
  let fp1RookieCarIdx: 0 | 1 | null = null;
  let fp1RookieCode: string | undefined;
  /** TASK-08: sinyal "FP1 baru saja dimulai" (sekali per weekend) untuk verifikasi Correlation Mismatch di FP1. */
  let fp1StartSignalPending = true; // schedule[0] selalu FP1
  /** TASK-08: FP1 weekend ini sudah pernah dimulai (tetap true setelah pindah sesi). */
  let fp1EverStarted = true;

  const practice = bindPracticeWeekend(setupStates, refLapSec, () => schedule[stageIdx].id,
    i => runPhase[i], i => stageIdx === 0 && fp1RookieCarIdx === i);

  function evaluateSetup(carIdx: number) {
    const st = setupStates[carIdx];
    if (!st) return;
    if (practice[carIdx]) {
      practice[carIdx].evaluate();
      return;
    }
    const keys: (keyof CarSetupConfig)[] = ['frontWing', 'rearWing', 'antiRoll', 'camber', 'toe'];
    let totalErr = 0;
    keys.forEach((k, idx) => {
      const diff = st.setup[k] - st.optimal[k];
      const absDiff = Math.abs(diff);
      totalErr += absDiff;
      if (absDiff <= 3) st.feedback[idx] = 'OPTIMAL ✓';
      else if (absDiff <= 8) st.feedback[idx] = 'GREAT';
      else if (absDiff <= 16) st.feedback[idx] = diff > 0 ? 'SLIGHT HIGH' : 'SLIGHT LOW';
      else st.feedback[idx] = diff > 0 ? 'TOO STIFF/HIGH' : 'TOO LOOSE/LOW';
    });
    const avgErr = totalErr / 5;
    st.confidencePct = Math.round(clamp(100 - avgErr * 2.1 + engineerSetupBoost[carIdx], 35, 100));
    st.hasTestedRun = true;
  }

  function resetWeekend() {
    stageIdx = 0;
    clockSec = schedule[0].durationSec;
    sessionFinished = false;
    sprintSetupWindowOpen = false;
    fp1StartSignalPending = true;
    fp1EverStarted = true;
    eliminated.fill(0);
    lockedQualiPos.fill(0);
    qualiBestLap.fill(Infinity);
    sprintGridOrder = Array.from({ length: carCount }, (_, i) => i);
    finalGridOrder = Array.from({ length: carCount }, (_, i) => i);
    runPhase.fill('GARAGE');
    runTargetFlyingLaps.fill(0);
    setupStates.forEach((st, i) => {
      if (i < 2) {
        st.setup = { frontWing: 50, rearWing: 50, antiRoll: 50, camber: 50, toe: 50 };
        st.confidencePct = 58;
        st.acclimatizationPct = 0;
        practice[i].reset();
        st.feedback = ['UNCHECKED', 'UNCHECKED', 'UNCHECKED', 'UNCHECKED', 'UNCHECKED'];
        st.hasTestedRun = false;
      } else {
        st.confidencePct = 76 + (i % 4) * 4;
        st.acclimatizationPct = 22;
      }
      aiCooldownSec[i] = 2 + i * 2.8;
    });
  }

  function initSessionStage(idx: number) {
    stageIdx = clamp(idx, 0, schedule.length - 1);
    const meta = schedule[stageIdx];
    practice.forEach(p => p.beginSession());
    if (meta.id === 'FP1') {
      // TASK-08: mobil turun perdana di FP1 → correlation proyek R&D lama terbongkar sekarang.
      fp1StartSignalPending = true;
      fp1EverStarted = true;
    }
    clockSec = meta.durationSec;
    sessionFinished = false;
    sprintSetupWindowOpen = false;
    runPhase.fill('GARAGE');
    runTargetFlyingLaps.fill(0);
    qualiBestLap.fill(Infinity);

    if (meta.kind === 'PRACTICE' || meta.id === 'Q1' || meta.id === 'SQ1' || meta.kind === 'RACE') {
      eliminated.fill(0);
      lockedQualiPos.fill(0);
    } else if (meta.kind === 'QUALIFYING' && meta.maxCars < carCount) {
      // Ensure dev-jumping straight into Q2/Q3 has the expected active car count (always keeping player cars active)
      let activeCount = 0;
      for (let i = 0; i < carCount; i++) if (!eliminated[i]) activeCount++;
      if (activeCount !== meta.maxCars) {
        eliminated.fill(0);
        lockedQualiPos.fill(0);
        for (let i = meta.maxCars; i < carCount; i++) {
          eliminated[i] = 1;
          lockedQualiPos[i] = i + 1;
        }
      }
    }

    for (let i = 0; i < carCount; i++) {
      aiCooldownSec[i] =
        meta.kind === 'QUALIFYING' ? 1.5 + i * 3.4 : 2.0 + (i % 5) * 3.0 + (i >= 5 ? 6 : 0);
    }
  }

  function finalizeTimedSession(drivers: DriverState[], wx: WeatherSnapshot) {
    if (sessionFinished) return;
    sessionFinished = true;
    const meta = schedule[stageIdx];

    if (meta.kind === 'PRACTICE') {
      practice.forEach(p => p.evaluate());
      // Top off acclimation slightly and evaluate player/AI setups if they went out
      for (let i = 0; i < carCount; i++) {
        if (!drivers[i].isPlayer) {
          setupStates[i].confidencePct = Math.min(98, setupStates[i].confidencePct + 6);
          setupStates[i].acclimatizationPct = Math.min(100, setupStates[i].acclimatizationPct + 24);
        }
        if (qualiBestLap[i] === Infinity) {
          qualiBestLap[i] = computeSimulatedLap(drivers[i], wx, 'PRACTICE');
        }
      }
      return;
    }

    if (meta.kind === 'QUALIFYING') {
      // Ensure every active (non-eliminated) car has a valid timed lap before ranking
      const activeIds: number[] = [];
      for (let i = 0; i < carCount; i++) {
        if (eliminated[i]) continue;
        activeIds.push(i);
        if (qualiBestLap[i] === Infinity) {
          qualiBestLap[i] = computeSimulatedLap(drivers[i], wx, 'QUALIFYING');
        }
      }
      activeIds.sort((a, b) => qualiBestLap[a] - qualiBestLap[b]);

      if (meta.eliminateBottom > 0) {
        const keep = activeIds.length - meta.eliminateBottom;
        for (let r = keep; r < activeIds.length; r++) {
          const cid = activeIds[r];
          eliminated[cid] = 1;
          lockedQualiPos[cid] = r + 1; // e.g. P9, P10 in Q1; P7, P8 in Q2
        }
      } else {
        // Final Q3 / SQ3 positions locked!
        activeIds.forEach((cid, r) => {
          lockedQualiPos[cid] = r + 1;
        });
        const fullOrder = Array.from({ length: carCount }, (_, i) => i).sort(
          (a, b) => (lockedQualiPos[a] || 99) - (lockedQualiPos[b] || 99),
        );
        if (meta.id === 'SQ3') sprintGridOrder = fullOrder;
        else finalGridOrder = fullOrder;
      }
    }
  }

  function computeSimulatedLap(d: DriverState, wx: WeatherSnapshot, kind: SessionKind): number {
    const st = setupStates[d.id];
    const setupGain = ((st?.confidencePct ?? 80) - 70) * 0.032; // -1.1s..+1.0s
    const skillGain = (d.personality.skill - 0.8) * 3.8;
    const qualiBonus = kind === 'QUALIFYING' ? -2.2 - (practice[d.id]?.qualiGain ?? 0) : 0;
    const wetPenalty =
      wx.waterDepthMm >= 2.3 ? 11.5 : wx.waterDepthMm >= 0.55 ? 6.2 : 0;
    const jitter = (Math.random() - 0.45) * 0.75;
    // Base lap time follows the active circuit's reference clean lap (Bahrain 95.4 s, Austria 66.2 s).
    return clamp(refLapSec + qualiBonus - skillGain - setupGain + wetPenalty + jitter, refLapSec - 3.9, refLapSec + 18.6);
  }

  function simulateRemainingSession(drivers: DriverState[], wx: WeatherSnapshot) {
    const meta = schedule[stageIdx];
    if (meta.kind === 'RACE') return;
    for (let i = 0; i < carCount; i++) {
      if (eliminated[i]) continue;
      if (meta.kind === 'PRACTICE') {
        setupStates[i].acclimatizationPct = Math.min(
          100,
          setupStates[i].acclimatizationPct + (drivers[i].isPlayer ? 28 : 30) * (1 + engineerSetupBoost[i] * 0.01),
        );
        evaluateSetup(i);
      }
      const simLap = computeSimulatedLap(drivers[i], wx, meta.kind);
      if (simLap < qualiBestLap[i]) qualiBestLap[i] = simLap;
    }
    clockSec = 0;
    finalizeTimedSession(drivers, wx);
  }

  function stepTimedSession(
    simDt: number,
    drivers: DriverState[],
    wx: WeatherSnapshot,
    inGarageFlags: boolean[],
    onSendCar: (carIdx: number, cmpd: TyreCompound, flyingLaps: number) => void,
    onCallCarIn: (carIdx: number) => void,
  ) {
    const meta = schedule[stageIdx];
    if (meta.kind === 'RACE' || sessionFinished) return;

    clockSec = Math.max(0, clockSec - simDt);

    for (let i = 0; i < carCount; i++) {
      if (eliminated[i]) {
        runPhase[i] = 'GARAGE';
        continue;
      }
      if (inGarageFlags[i] && runPhase[i] === 'INLAP') {
        runPhase[i] = 'GARAGE';
        if (meta.kind === 'PRACTICE') evaluateSetup(i);
      }

      // AI run scheduling
      if (!drivers[i].isPlayer && inGarageFlags[i]) {
        aiCooldownSec[i] -= simDt;
        const needMoreRuns =
          meta.kind === 'QUALIFYING'
            ? qualiBestLap[i] === Infinity || clockSec < 220
            : setupStates[i].acclimatizationPct < 88;
        if (aiCooldownSec[i] <= 0 && needMoreRuns && clockSec > 135) {
          // FIA Sprint Qualifying tyre rules: SQ1/SQ2 mandatory MEDIUM, SQ3 mandatory SOFT (lifted when wet).
          const isWet = isWetTrackFromRecommended(wx.recommendedTyre);
          const reqDry = getRequiredCompoundForSession(meta.id, isWet);
          const cmpd: TyreCompound =
            wx.recommendedTyre === 'WET'
              ? 'WET'
              : wx.recommendedTyre === 'INTER'
                ? 'INTER'
                : reqDry
                  ? reqDry
                  : meta.kind === 'QUALIFYING'
                    ? 'SOFT'
                    : i % 2 === 0
                      ? 'MEDIUM'
                      : 'SOFT';
          const flyLaps = meta.kind === 'QUALIFYING' ? 1 : 2;
          runPhase[i] = 'OUTLAP';
          runTargetFlyingLaps[i] = flyLaps;
          onSendCar(i, cmpd, flyLaps);
          aiCooldownSec[i] = meta.kind === 'QUALIFYING' ? 185 : 220;
        }
      }

      // If clock is nearly zero in Practice, let player/AI wrap up gracefully
      if (clockSec <= 5 && runPhase[i] === 'OUTLAP') {
        onCallCarIn(i);
      }
    }

    if (clockSec <= 0) {
      finalizeTimedSession(drivers, wx);
    }
  }

  return {
    hasSprint: () => hasSprint,
    isSprintWeekend: () => hasSprint,
    /**
     * Setup tuner availability (Parc Fermé):
     *  - Practice sessions: OPEN
     *  - Sprint weekend after the Sprint race, before GP Qualifying: OPEN again
     *  - Qualifying / Race: LOCKED
     */
    isSetupUnlocked() {
      const meta = schedule[stageIdx];
      if (meta.kind === 'PRACTICE') return true;
      return hasSprint && meta.id === 'SPRINT' && sprintSetupWindowOpen;
    },
    /** True strictly during the re-opened Parc Fermé window after SPRINT and before Q1. */
    isParcFermeReopened() {
      return hasSprint && schedule[stageIdx].id === 'SPRINT' && sprintSetupWindowOpen;
    },
    /** Called once the Sprint race finishes -> Parc Fermé re-opens for setup tuning. */
    markSprintComplete() {
      if (hasSprint) sprintSetupWindowOpen = true;
    },
    getSchedule: () => schedule,
    getMeta: () => schedule[stageIdx],
    getStageIndex: () => stageIdx,
    getClockSec: () => clockSec,
    isSessionFinished: () => sessionFinished,
    isEliminated: (carIdx: number) => Boolean(eliminated[carIdx]),
    getLockedPos: (carIdx: number) => lockedQualiPos[carIdx] ?? 0,
    getBestLap: (carIdx: number) => qualiBestLap[carIdx] ?? Infinity,
    getRunPhase: (carIdx: number) => runPhase[carIdx] ?? 'GARAGE',
    getSetupState: (carIdx: number) => setupStates[carIdx],
    setDriverSetupParam(carIdx: number, key: keyof CarSetupConfig, val: number) {
      const st = setupStates[carIdx];
      if (!st) return;
      st.setup[key] = clamp(Math.round(val), 0, 100);
    },
    getSetupPaceBonusFactor(carIdx: number) {
      const st = setupStates[carIdx];
      if (!st) return 1;
      // Dialed setup -> up to +1.0% pace; poor setup -> -0.6%
      return 1 + ((st.confidencePct - 70) / 30) * 0.008;
    },
    startCarRun(carIdx: number, flyingLaps: number) {
      runPhase[carIdx] = 'OUTLAP';
      runTargetFlyingLaps[carIdx] = Math.max(1, flyingLaps);
    },
    notifyLapCrossed(
      carIdx: number,
      lapTimeSec: number,
      isCleanFlying: boolean,
      onCallIn: () => void,
      minLapSec = 78,
    ) {
      const meta = schedule[stageIdx];
      if (meta.kind === 'RACE') return;
      const st = setupStates[carIdx];
      if (st && meta.kind === 'PRACTICE') {
        st.acclimatizationPct = Math.min(100, st.acclimatizationPct + 14 * (1 + engineerSetupBoost[carIdx] * 0.01));
        if (isCleanFlying) evaluateSetup(carIdx);
      }
      if (isCleanFlying && lapTimeSec > minLapSec && lapTimeSec < qualiBestLap[carIdx]) {
        qualiBestLap[carIdx] = lapTimeSec;
      }
      if (runPhase[carIdx] === 'OUTLAP') {
        runPhase[carIdx] = 'FLYING';
      } else if (runPhase[carIdx] === 'FLYING') {
        runTargetFlyingLaps[carIdx] -= 1;
        if (runTargetFlyingLaps[carIdx] <= 0) {
          runPhase[carIdx] = 'INLAP';
          onCallIn();
        }
      }
    },
    notifyEnteredGarage(carIdx: number) {
      runPhase[carIdx] = 'GARAGE';
      if (schedule[stageIdx].kind === 'PRACTICE') evaluateSetup(carIdx);
    },
    recordTimedLapDirect(carIdx: number, lapSec: number, minLapSec = 78) {
      if (lapSec > minLapSec && lapSec < qualiBestLap[carIdx]) qualiBestLap[carIdx] = lapSec;
    },
    simulateRemainingSession,
    stepTimedSession,
    advanceToNextSession(): WeekendSessionMeta {
      if (stageIdx < schedule.length - 1) {
        initSessionStage(stageIdx + 1);
      }
      return schedule[stageIdx];
    },
    jumpToRace() {
      const raceIdx = schedule.findIndex((s) => s.id === 'RACE');
      if (raceIdx >= 0) initSessionStage(raceIdx);
      return schedule[stageIdx];
    },
    setSprintLaps(laps: number) {
      const clean = Math.max(1, Math.round(laps));
      const sprintMeta = schedule.find((s) => s.id === 'SPRINT');
      if (sprintMeta) sprintMeta.title = `SPRINT RACE (${clean} LAPS)`;
    },
    getStartingGridOrder(): number[] {
      const isSprint = schedule[stageIdx].id === 'SPRINT';
      const qualified = isSprint ? sprintGridOrder : finalGridOrder;
      // FIA regulations: PU/component grid penalties apply only to the Grand Prix, never to the Sprint.
      if (isSprint) return [...qualified];
      // Preserve the qualifying order within the back-of-grid group.
      const back = qualified.filter(id => gridPenaltiesByCar[id] >= 15);
      const base = qualified.filter(id => !(gridPenaltiesByCar[id] >= 15));
      const entries = Object.entries(gridPenaltiesByCar)
        .map(([key, places]) => [Number(key), places] as const)
        .filter(([, places]) => places > 0 && places < 15)
        .sort((a, b) => a[0] - b[0]);
      for (const [carIdx, places] of entries) {
        const idx = base.indexOf(carIdx);
        if (idx < 0) continue;
        const target = Math.min(base.length - 1, idx + places);
        base.splice(idx, 1);
        base.splice(Math.min(base.length, target), 0, carIdx);
      }
      return base.concat(back);
    },
    /** Race Engineer setup-feedback rating (55..98) + driver affinity (%) → confidence/acclimatisation boost. */
    setRaceEngineerBoost(carIdx: number, setupFeedbackRating: number, affinityPct: number) {
      if (carIdx < 0 || carIdx >= carCount) return;
      engineerSetupBoost[carIdx] = clamp((setupFeedbackRating - 60) * 0.12 + affinityPct * 0.06, 0, 18);
    },
    /** Component/engine grid penalties (places per car index) applied to the starting grid copy. */
    setGridPenalties(penaltiesByCarIdx: Record<number, number>) {
      const next: Record<number, number> = {};
      for (const [key, value] of Object.entries(penaltiesByCarIdx ?? {})) {
        const idx = Number(key);
        next[idx] = Math.max(0, Math.floor(Number(value) || 0));
      }
      gridPenaltiesByCar = next;
    },
    /** Rookie FP1 duty for the current weekend (reserve driver takes over the given car). */
    setFp1RookieDriver(carIdx: 0 | 1 | null, rookieCode?: string) {
      fp1RookieCarIdx = carIdx;
      fp1RookieCode = rookieCode;
    },
    getFp1RookieDriver(): { carIdx: 0 | 1 | null; code?: string } {
      return { carIdx: fp1RookieCarIdx, code: fp1RookieCode };
    },
    /** TASK-08: FP1 weekend ini sudah dimulai (dipakai hub untuk reveal Correlation Mismatch). */
    hasFp1Started: () => fp1EverStarted,
    /** TASK-08: konsumsi sinyal FP1-baru-dimulai sekali — true tepat satu kali per awal FP1. */
    consumeFp1StartSignal(): boolean {
      const was = fp1StartSignalPending;
      fp1StartSignalPending = false;
      return was;
    },
    resetWeekend,
    initSessionStage,
  };
}
