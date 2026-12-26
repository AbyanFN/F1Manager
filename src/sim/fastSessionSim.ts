/**
 * TASK-24: Fast & Realistic Session Simulation (`⚡ Simulate`) + Pre-Season Testing 3 Hari Bahrain.
 *
 * Headless simulation yang memanggil `f1Physics.step` (engine fisika 3D yang sama) dengan `CarPhysicsInput`
 * yang identik dengan loop 3D `src/main.ts` (skillFactor, paceMode, setup pace bonus, rd bonus, PU wear,
 * car weight, grey-area, confidence, wet factor, wear tyre per detik). Tidak memakai `Math.random()` — semua
 * jitter/insiden memakai RNG deterministik (`seededUnit`) sehingga hasil `⚡ Simulate` reproducible & selaras 3D.
 *
 * Efek samping sengaja TIDAK dilakukan di modul ini (kecuali pre-season): pemanggilan `weekend.recordTimedLapDirect`,
 * `commitTyreSessionEnd`, `gameMenu.recordRaceResult` dsb. tetap di `src/main.ts` supaya 100% memakai jalur 3D.
 */
import type {
  CarDamageState,
  CarPerformanceProfile,
  FuelMode,
  PaceMode,
  TyreCompound,
  WeekendSessionId,
} from '../types';
import { computeSprintFuelKg, computeSprintLaps } from '../config/regulations';
import { createF1Physics, tyreLifePenalty, type CarPhysicsInput } from './f1Physics';
import { LiveConfidence, type ConfidenceRunner } from './driverConfidence';
import { wearReferenceScale } from './f1Physics';
import { getCircuitSurface, INTER_CROSSOVER_MM, WET_CROSSOVER_MM } from './weather';
import { computeCorrelationRiskPct, getCarPuWearPct, revealCorrelationAtFp1 } from './carDevelopment';
import { getDaysUntilRace, type CareerStateV2 } from './careerState';
import { getActivePreSeasonTestingStorageKey } from './saveSlots';

// ===== Deterministic helpers (no Math.random anywhere in this module) =====
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic unit value 0..1 derived from a seed string. */
function seededUnit(seed: string): number {
  return (hashStr(seed) % 100000) / 100000;
}

/** Simulation sub-step (detik). 0.75 s ≈ 1/134 lap Bahrain → ~60–150 ms untuk satu sesi penuh. */
const SIM_DT_SEC = 0.75;
/** Pit loss (in-lap + stationary + out-lap) di Bahrain ≈ 21.5 s. */
const DEFAULT_PIT_LOSS_SEC = 21.5;
const MIN_TYRE_LIFE = 2;
/** Peluang crash per lap per mobil (deterministik per seed). */
const CRASH_CHANCE_PER_LAP = 0.0012;
const MAX_PIT_STOPS = 3;

// ===== Public types =====
export type FastSimMode = 'SESSION' | 'QUALI_FULL' | 'RACE' | 'REMAINDER';

import { DEFAULT_PLAYER_TEAM_SHORT } from '../data/teamsDatabase';
import { getTeamProfile } from './teamStrategy';
import type { AiRacePlan } from './aiRacePlan';
import { getPracticeCar } from './carSetupAndPractice';
import { bell } from './weekendForm';
import { computeWetFactor, type LapWeatherPoint, type StrategyPacePlan } from './raceStrategyPlanner';

export interface FastSimCar {
  consistency?: number;
  /** Index mobil di `drivers[]` — HARUS sama dengan index array (dipakai store practice 0/1). */
  carIdx: number;
  active: boolean;
  isPlayer: boolean;
  teamShort: string;
  code: string;
  /** Template pit AI (default: DNA tim saja), sama dengan `StrategyContext.racePlan` di 3D. */
  racePlan?: AiRacePlan | null;
  /** Pace 0..1, the same value the 3D loop uses (driver progression, else personality.skill). */
  skill: number;
  /** 0..100, default 80. */
  wetSkill?: number;
  /** Race start slot, 0 = pole. */
  gridSlot?: number;
  /** Remainder of a live race: metres into the current lap, fuel left and tyres already used. */
  startDistM?: number;
  fuelKg?: number;
  usedCompounds?: TyreCompound[];
  /** Sets left in the garage per compound. Omitted = unlimited. */
  stock?: Partial<Record<TyreCompound, number>>;
  /** The player's locked race plan. */
  plan?: { endLap: number; compound: TyreCompound; pace: StrategyPacePlan }[] | null;
  paceMode: PaceMode;
  fuelMode: FuelMode;
  /** weekend.getSetupPaceBonusFactor(carIdx). */
  setupPaceBonusFactor: number;
  /** gameMenu.getRdPaceBonusFactor(carIdx). */
  rdPaceBonusFactor: number;
  /** Multiplier tambahan (`weekendForm` untuk semua mobil, sandbagging pre-season AI). */
  paceScale?: number;
  carPerf?: CarPerformanceProfile;
  puWearPct: number;
  tyre: TyreCompound;
  tyreLife: number;
  confidenceScore?: number;
  /** driverProgression adaptability (0..100, default 80). */
  adaptability?: number;
  /** driverProgression smoothness (skala keausan ban). */
  smoothness?: number;
  damage: CarDamageState;
  /** Mobil tidak turun (DNF sejak awal). */
  dnf: boolean;
  wetSpeedMult: number;
  wetWearMult: number;
  wetTempBias: number;
}

export interface FastSimRequest {
  sessionId: WeekendSessionId;
  kind: 'PRACTICE' | 'QUALIFYING' | 'RACE';
  /** Seed deterministik, mis. `${seasonYear}:${round}:${sessionId}`. */
  seed: string;
  refLapSec: number;
  trackLengthM: number;
  /** Net pit loss sirkuit (detik), dari `getPitLossSec()`. */
  pitLossSec?: number;
  /** Durasi sesi timed (FP/Q). 0 untuk race. */
  durationSec: number;
  /** Jumlah lap race (diabaikan untuk timed session). */
  raceLaps: number;
  /** Aturan wajib 2 compound kering (Grand Prix, bukan Sprint). */
  requireTwoCompounds: boolean;
  /** True saat sesi Sprint FIA (~100 km, fuel proporsional, default 0-stop kering tanpa wajib 2 kompon). */
  isSprint?: boolean;
  waterDepthMm: number;
  trackTempC: number;
  airTempC?: number;
  climateKey?: string;
  cars: FastSimCar[];
  /** Water and temperature per race lap; without it the weather stays as it is now. */
  weatherByLap?: LapWeatherPoint[];
  /** Practice: the car is in the garage with new feedback. Returns its setup pace factor after the change. */
  onPracticeStop?: (carIdx: number) => number;
  /** Race remainder: lap yang sudah ditempuh tiap mobil di 3D. */
  lapsDone?: number[];
}

export interface FastSimEntry {
  carIdx: number;
  active: boolean;
  lapsRun: number;
  bestLapSec: number;
  lastLapSec: number;
  avgLapSec: number;
  /** Waktu total sesi (race) atau waktu sesi berjalan (timed). */
  totalTimeSec: number;
  tyreLife: number;
  finalCompound: TyreCompound;
  usedCompounds: TyreCompound[];
  pitStops: number;
  dnf: boolean;
  crashed: boolean;
  topSpeedKmh: number;
  finalConfidence?: number;
  finalFuelKg?: number;
}

export interface FastSimResult {
  kind: 'PRACTICE' | 'QUALIFYING' | 'RACE';
  sessionId: WeekendSessionId;
  seed: string;
  entries: FastSimEntry[];
  fastestCarIdx: number;
  fastestLapSec: number;
  elapsedMs: number;
  initialFuelKg?: number;
}

// ===== Core headless engine =====
const DRY_COMPOUNDS: TyreCompound[] = ['SOFT', 'MEDIUM', 'HARD'];
const isDryCompound = (c: TyreCompound) => DRY_COMPOUNDS.includes(c);

/** Seconds a stop now saves over the rest of the race, before the time lost in the pit lane. Wear per lap in %. */
function stopGainSec(life: number, wearPerLap: number, remLaps: number, lapSec: number): number {
  let gain = 0;
  for (let k = 1; k <= remLaps; k++) {
    gain += tyreLifePenalty(Math.max(MIN_TYRE_LIFE, life - k * wearPerLap)) - tyreLifePenalty(Math.max(MIN_TYRE_LIFE, 100 - k * wearPerLap));
  }
  return gain * lapSec;
}

/** Compound kering berikutnya: utamakan compound yang belum dipakai (aturan 2 compound kering FIA). */
function nextDryCompound(
  current: TyreCompound,
  used: TyreCompound[],
  remLaps: number,
  has: (c: TyreCompound) => boolean,
): TyreCompound | null {
  const order: TyreCompound[] = remLaps <= 12 ? ['SOFT', 'MEDIUM', 'HARD'] : ['MEDIUM', 'HARD', 'SOFT'];
  const stocked = order.filter(has);
  return stocked.find((c) => !used.includes(c) && c !== current) ?? stocked.find((c) => c !== current) ?? stocked[0] ?? null;
}

function baseWearPerSecFor(c: TyreCompound): number {
  return c === 'SOFT' ? 0.049 : c === 'MEDIUM' ? 0.034 : c === 'HARD' ? 0.024 : c === 'INTER' ? 0.028 : 0.022;
}

/** Ambang pit: compound lunak butuh penggantian lebih awal. */
function pitThresholdFor(c: TyreCompound): number {
  return c === 'SOFT' ? 18 : c === 'MEDIUM' ? 14 : c === 'HARD' ? 10 : 12;
}

/**
 * Simulasi headless berbasis fisika nyata (lihat header modul).
 *  - `kind === 'RACE'`  → balapan/Sprint sampai `raceLaps` lap (pit stop, crash, DNF, mandatory 2 compound).
 *  - `kind === 'PRACTICE' | 'QUALIFYING'` → sesi timed selama `durationSec` (best lap).
 */
export function simulateSession(req: FastSimRequest): FastSimResult {
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const cars = req.cars;
  const n = cars.length;
  const trackLen = Math.max(500, req.trackLengthM);
  const refLap = Math.max(30, req.refLapSec);
  const refKmh = (trackLen / refLap) * 3.6;
  const surface = req.climateKey ? getCircuitSurface(req.climateKey) : null;
  const physics = createF1Physics(n, trackLen);
  physics.setCircuitParams({
    trackLengthM: trackLen,
    refLapSec: refLap,
    gripMult: surface?.gripMult ?? 1,
    cornerBias: surface?.cornerBias ?? 'BALANCED',
    altitudeHeatBiasC: surface?.altitudeHeatBiasC ?? 0,
  });
  physics.reset();
  const isRace = req.kind === 'RACE';
  const isSprint = req.isSprint ?? req.sessionId === 'SPRINT';
  const requireTwoCompounds = !isSprint && req.requireTwoCompounds;
  const isPractice = req.kind === 'PRACTICE';
  const isQuali = req.kind === 'QUALIFYING';
  let isWet = req.waterDepthMm >= INTER_CROSSOVER_MM;  const sprintFuelKg = isSprint
    ? computeSprintFuelKg(trackLen, Math.max(1, Math.floor(req.raceLaps || computeSprintLaps(trackLen))))
    : null;
  const initialFuelKg = sprintFuelKg ?? (req.kind === 'QUALIFYING' ? 12 : isRace ? 108 : 54.6);
  if (!isRace) {
    for (let i = 0; i < n; i++) physics.getCar(i).fuelKg = initialFuelKg;
  }
  if (sprintFuelKg !== null) {
    const burnRef = 1.78 * (trackLen / 5412);
    for (let i = 0; i < n; i++) {
      const done = req.lapsDone?.[i] ?? 0;
      physics.getCar(i).fuelKg = Math.max(3, sprintFuelKg - done * burnRef);
    }
  }

  if (isRace) {
    for (let i = 0; i < n; i++) {
      const left = cars[i].fuelKg;
      if (left !== undefined) physics.getCar(i).fuelKg = left;
    }
  }

  // Profil kecepatan basis per fraksi lap (0..1): rata-rata 1, tetapi waktu lap = refLap × 1.048 → dinormalkan
  // dengan faktor `1 / 0.9539` agar satu lap referensi fisik = `refLapSec` (paritas 3D).
  const shapeAt = (t: number) => 1.048285 * (1 + 0.3 * Math.cos(4 * Math.PI * t));
  const baseKmhAt = (t: number) => refKmh * shapeAt(t);

  const speedNow = new Float64Array(n);
  const accelNow = new Float64Array(n);
  const lapDist = new Float64Array(n);
  const lapClock = new Float64Array(n);
  const lapsRun = new Int32Array(n);
  const lapLimit = new Int32Array(n);
  const finished = new Uint8Array(n);
  const crashed = new Uint8Array(n);
  const totalTime = new Float64Array(n);
  const bestLap = new Float64Array(n).fill(Infinity);
  const lastLap = new Float64Array(n);
  const lapSum = new Float64Array(n);
  const lapCount = new Int32Array(n);
  const topSpeed = new Float64Array(n);
  const pitTimer = new Float64Array(n);
  const pitStops = new Int32Array(n);
  const wingRepaired = new Uint8Array(n);
  const tyreLife = new Float64Array(n);
  const lapStartLife = Float64Array.from(cars, (c) => clamp(c.tyreLife, 0, 100));
  const compound: TyreCompound[] = [];
  const usedCompounds: TyreCompound[][] = [];
  const plans = cars.map(c => getTeamProfile(c.teamShort ?? DEFAULT_PLAYER_TEAM_SHORT));
  const liveConf: LiveConfidence[] = new Array(n);
  const runners: ConfidenceRunner[] = new Array(n);
  const progressBuf = new Float64Array(n);
  const gapAheadM = new Float64Array(n).fill(Infinity);
  const aheadOf = new Int32Array(n);
  /** Speed relative to the circuit's own speed profile: this step and the last one. */
  const paceStep = new Float64Array(n);
  const paceRef = new Float64Array(n);
  const order: number[] = new Array(n);
  const compareOrder = (a: number, b: number) => progressBuf[b] - progressBuf[a];
  const inputs: CarPhysicsInput[] = new Array(n);
  let bestSessionLap = Infinity;
  let water = clamp(req.waterDepthMm, 0, 5);
  let trackTempC = req.trackTempC;
  let airTempC = req.airTempC;
  let weatherLap = 0;
  const setupFactor = new Float64Array(n);
  const lapPace = new Float64Array(n).fill(1);

  const passMarginKmh = new Float64Array(n).fill(13);
  const planIdx = new Int32Array(n);
  const paceNow: PaceMode[] = cars.map((c) => c.paceMode);
  const stock = cars.map((c) => (c.stock ? { ...c.stock } : null));
  /** Laps since leaving the garage: 0 = out lap, 1 = flying lap (qualifying). */
  const runLap = new Int32Array(n);
  const qualiRunSec = refLap * 3 + 60;

  /** Small, repeatable variation: nobody drives the same lap twice, and steady drivers vary least. */

  const rollLap = (i: number) => {
    const c = cars[i];
    const loose = 1 - clamp(c.consistency ?? 0.85, 0, 1);
    const key = `lap:${c.code}:${lapsRun[i]}`;
    const mistake = seededUnit(`${req.seed}:${key}:m`) < (0.015 + loose * 0.12) * (1 + water * 0.4)
      ? 0.004 + seededUnit(`${req.seed}:${key}:s`) * 0.011 : 0;
    lapPace[i] = 1 + bell(`${req.seed}:${key}`) * (0.0035 + loose * 0.012) - mistake;
    passMarginKmh[i] = 11 + seededUnit(`${req.seed}:${key}:p`) * 6;
  };
  const applyWater = (i: number) => {
    const w = computeWetFactor(compound[i], water);
    inputs[i].wetSpeedMult = w.speedMult;
    inputs[i].wetWearMult = w.wearMult;
    inputs[i].wetTempBias = w.tempBias;
  };
  const applyPlanPace = (i: number) => {
    const stint = cars[i].plan?.[planIdx[i]];
    if (stint) paceNow[i] = stint.pace === 'BALANCED' ? 'STANDARD' : stint.pace;
  };
  let neutralUntil = 0;
  const neutralization: { flag: 'SC' | 'VSC' } = { flag: 'VSC' };

  for (let i = 0; i < n; i++) {
    const c = cars[i];
    tyreLife[i] = clamp(c.tyreLife, 0, 100);
    compound.push(c.tyre);
    usedCompounds.push([...new Set([...(c.usedCompounds ?? []), c.tyre])]);
    setupFactor[i] = c.setupPaceBonusFactor;

    // Eight metres between grid slots, exactly as painted on the 3D grid.
    if (isRace) lapDist[i] = c.startDistM ?? -(c.gridSlot ?? 0) * 8;
    const target = Math.max(0, Math.floor(req.raceLaps) - (req.lapsDone?.[i] ?? 0));
    lapLimit[i] = isRace ? target : 0;
    if (isRace && target <= 0) finished[i] = 1;
    liveConf[i] = new LiveConfidence(c.confidenceScore ?? 60);
    runners[i] = { id: i, position: i + 1, gapSeconds: 0, inPit: false, dnf: !c.active || c.dnf };
    order[i] = i;
    inputs[i] = {
      confidenceScore: isRace ? liveConf[i].score : undefined,
      cleanAir: !isRace,
      sceneTiming: true,
      t: 0,
      lane: 0.5,
      idealLane: 0.5,
      speedKmh: 0,
      accelMs2: 0,
      cornerW: 0,
      tyre: c.tyre,
      tyreLife: tyreLife[i],
      paceMode: c.paceMode,
      fuelMode: c.fuelMode,
      inPit: false,
      flag: 'GREEN',
      waterDepthMm: req.waterDepthMm,
      trackTempC: req.trackTempC,
      airTempC: req.airTempC,
      wetSpeedMult: c.wetSpeedMult,
      wetWearMult: c.wetWearMult,
      wetTempBias: c.wetTempBias,
      damage: c.damage,
      dnf: !c.active || c.dnf,
      carPerf: c.carPerf,
      puWearPct: c.puWearPct,
      adaptability: c.adaptability,
      isPlayer: c.isPlayer,
    };
    applyWater(i);
    rollLap(i);
    if (isRace) {
      const done = req.lapsDone?.[i] ?? 0;
      while (c.plan && planIdx[i] < c.plan.length - 1 && done >= c.plan[planIdx[i]].endLap) planIdx[i]++;
      applyPlanPace(i);
    }
  }

  const duration = isRace ? 0 : Math.max(30, req.durationSec);
  const maxSimTime = isRace ? Math.max(300, (Math.max(1, Math.floor(req.raceLaps)) + 4) * refLap * 1.85) : duration;

  const onLapComplete = (i: number, lapTime: number) => {
    const c = cars[i];
    lapsRun[i]++;
    lastLap[i] = lapTime;
    lapSum[i] += lapTime;
    lapCount[i]++;
    const timed = !isQuali || runLap[i] === 1;
    if (timed && lapTime < bestLap[i]) bestLap[i] = lapTime;
    runLap[i]++;
    rollLap(i);
    if (isQuali && runLap[i] === 3) {
      runLap[i] = 0;
      pitTimer[i] = Math.max(60, duration - clock - refLap * 2.15);
      if (duration - clock < refLap * 2.1) finished[i] = 1;
    }
    if (isPractice) {
      const garage = getPracticeCar(c.carIdx);
      garage?.crossTimingLine(tyreLife[i], true);
      if (req.onPracticeStop && garage?.takeReport()) {
        garage.endRun();
        setupFactor[i] = req.onPracticeStop(c.carIdx);
        pitTimer[i] = 45;
      }
    }
    if (!isRace) return;
    if (lapTime < bestSessionLap) {
      bestSessionLap = lapTime;
      liveConf[i].event('PURPLE');
    }
    // Insiden (deterministik per seed+mobil+lap) → DNF.
    const consistency = clamp(c.consistency ?? .85, 0, 1);
    const crashRisk = CRASH_CHANCE_PER_LAP * (1 + (.85 - consistency) * 2)
      * (1 + water * .45) * (clock < neutralUntil ? .2 : 1);
    if (seededUnit(`${req.seed}:crash:${c.carIdx}:${lapsRun[i]}`) < crashRisk) {
      crashed[i] = 1;
      speedNow[i] = 0;
      const draw = seededUnit(`${req.seed}:neutral:${c.carIdx}:${lapsRun[i]}`);
      if (clock >= neutralUntil && draw < .85) {
        neutralization.flag = draw < .33 + water * .05 ? 'SC' : 'VSC';
        neutralUntil = clock + refLap * (neutralization.flag === 'SC' ? 2.5 : 1);
      }
      return;
    }
    const plan = plans[i];
    const neutral = clock < neutralUntil;
    const remLaps = Math.max(0, lapLimit[i] - lapsRun[i]);
    // Too close to the flag, a change of tyre type no longer earns the stop back.
    const wrongWet = remLaps > 3 && (isWet ? isDryCompound(compound[i]) : !isDryCompound(compound[i]));
    const criticalDamage = !wingRepaired[i] && (c.damage.frontWing < 58 || c.damage.rearWing < 55);
    const plan3d = !isWet && isDryCompound(compound[i]) ? c.plan : null;
    const nextStint = plan3d?.[planIdx[i] + 1];
    const raceLap = lapsRun[i] + (req.lapsDone?.[i] ?? 0);
    let shouldPit = false;
    if (isSprint) {
      const criticalTyre = tyreLife[i] < 10 && remLaps > 3;
      shouldPit = criticalTyre || wrongWet || criticalDamage;
    } else {
      const mustUseSecondCompound =
        requireTwoCompounds &&
        !isWet &&
        isDryCompound(compound[i]) &&
        usedCompounds[i].length < 2 &&
        raceLap >= Math.max(1, Math.floor(req.raceLaps * (.61 - .12 * plan.undercutBias)));
      const threshold = Math.max(8, pitThresholdFor(compound[i]) + plan.pitThreshold - 30 + (c.racePlan?.pitThresholdShift ?? 0));
      // Team style moves the stop a little, but no pit wall leaves a car on dead tyres when a stop earns its
      // time back, or stops for tyres that would have reached the flag. Same rule for every car.
      const wearPerLap = Math.max(0.5, lapStartLife[i] - tyreLife[i]);
      const gain = stopGainSec(tyreLife[i], wearPerLap, remLaps, refLap) - (req.pitLossSec ?? DEFAULT_PIT_LOSS_SEC) * (neutral ? .62 : 1);
      const calm = clamp(31 + (threshold - 23) * .35, 26, 36);
      const wornOut = neutral
        ? tyreLife[i] <= Math.max(threshold, plan.scGambleThreshold + (c.racePlan?.scShift ?? 0)) && (gain > 0 || tyreLife[i] < 12)
        : (tyreLife[i] <= calm && gain > 2) || (tyreLife[i] < 12 && remLaps > 3);
      const planned = plan3d ? nextStint !== undefined && isDryCompound(nextStint.compound) &&
        raceLap >= plan3d[planIdx[i]].endLap - (neutral ? 8 : 0) : false;
      // Never flag down a dry race on one compound: the last chance is three laps from home.
      const lastChance = requireTwoCompounds && !isWet && isDryCompound(compound[i]) && usedCompounds[i].length < 2 && remLaps <= 3;
      // A plan replaces wear and compound triggers; a tyre past its cliff always comes in.
      shouldPit = planned || lastChance || (plan3d ? tyreLife[i] < 10 && remLaps > 3 : wornOut || mustUseSecondCompound) || wrongWet || criticalDamage;
    }
    const has = (t: TyreCompound) => !stock[i] || (stock[i]![t] ?? 0) > 0;
    const pickNext = (): TyreCompound | null => {
      if (isWet) {
        const first: TyreCompound = water >= WET_CROSSOVER_MM ? 'WET' : 'INTER';
        const other: TyreCompound = first === 'WET' ? 'INTER' : 'WET';
        return has(first) ? first : has(other) ? other : null;
      }
      const needSecond = requireTwoCompounds && usedCompounds[i].filter(isDryCompound).length < 2 && isDryCompound(compound[i]);
      if (nextStint && isDryCompound(nextStint.compound) && has(nextStint.compound) &&
        (!needSecond || !usedCompounds[i].includes(nextStint.compound) || plan3d!.slice(planIdx[i] + 2).some((s) => !usedCompounds[i].includes(s.compound)))) return nextStint.compound;
      if (isSprint) {
        const short: TyreCompound = remLaps <= 10 ? 'SOFT' : 'MEDIUM';
        if (has(short)) return short;
      }
      return nextDryCompound(compound[i], isDryCompound(compound[i]) ? usedCompounds[i] : [], remLaps, has);
    };
    const next = shouldPit && lapsRun[i] < lapLimit[i] ? pickNext() : null;
    lapStartLife[i] = tyreLife[i];
    const maxStops = MAX_PIT_STOPS + (wrongWet ? 3 : 0);
    if (pitStops[i] < maxStops && next && !(wrongWet && next === compound[i])) {      pitStops[i]++;
      if (criticalDamage) wingRepaired[i] = 1;
      const pitJitter = seededUnit(`${req.seed}:pit:${c.carIdx}:${lapsRun[i]}`) * 1.6;
      // Net loss already includes the nominal stationary time. Centre the variation on it.
      pitTimer[i] = (req.pitLossSec ?? DEFAULT_PIT_LOSS_SEC) * (neutral ? .62 : 1) + pitJitter - 0.8;
      if (pitJitter > 1.25) liveConf[i].event('SLOW_STOP');
      if (stock[i]) stock[i]![next] = (stock[i]![next] ?? 1) - 1;
      if (c.plan && planIdx[i] < c.plan.length - 1) planIdx[i]++;
      applyPlanPace(i);
      compound[i] = next;
      applyWater(i);
      tyreLife[i] = 100;
      lapStartLife[i] = 100;
      if (!usedCompounds[i].includes(next)) usedCompounds[i].push(next);
      physics.onPitComplete(i, next);
    }
    if (lapsRun[i] >= lapLimit[i]) finished[i] = 1;
  };

  let clock = 0;
  // Qualifying: a lap already started counts after the flag, and a session cut short still allows one lap.
  if (isQuali && duration < qualiRunSec) runLap.fill(1);
  const stillOut = () => isQuali && cars.some((c, i) => c.active && !c.dnf && !finished[i] && pitTimer[i] <= 0 &&
    (runLap[i] === 1 || !Number.isFinite(bestLap[i])));
  while (clock < maxSimTime || (clock < maxSimTime + refLap * 3 && stillOut())) {
    const dt = clock < maxSimTime ? Math.min(SIM_DT_SEC, maxSimTime - clock) : SIM_DT_SEC;
    if (isRace && req.weatherByLap?.length) {
      const lead = order[0];
      const lap = lapsRun[lead] + (req.lapsDone?.[lead] ?? 0) + 1;
      if (lap !== weatherLap) {
        weatherLap = lap;
        const wx = req.weatherByLap[Math.min(req.weatherByLap.length, lap) - 1];
        water = clamp(wx.waterDepthMm, 0, 5);
        isWet = water >= INTER_CROSSOVER_MM;
        trackTempC = wx.trackTempC;
        airTempC = wx.airTempC;
        for (let i = 0; i < n; i++) applyWater(i);
      }
    }
    const flag = clock < neutralUntil ? neutralization.flag : 'GREEN';
    for (let i = 0; i < n; i++) {
      const c = cars[i];
      const running = c.active && !c.dnf && !crashed[i] && !finished[i];
      const tFrac = (((lapDist[i] / trackLen) % 1) + 1) % 1;
      const baseKmh = baseKmhAt(tFrac);
      const inp = inputs[i];
      inp.confidenceScore = isRace ? liveConf[i].score : undefined;
      inp.t = tFrac;
      inp.speedKmh = running ? speedNow[i] : 0;
      inp.accelMs2 = running ? accelNow[i] : 0;
      inp.cornerW = clamp((285 - baseKmh) / 150, 0, 1);
      // Out and in laps of a qualifying run are slow, as in 3D.
      if (isQuali) paceNow[i] = runLap[i] === 1 ? c.paceMode : 'CONSERVE';
      inp.paceMode = paceNow[i];
      inp.waterDepthMm = water;
      inp.trackTempC = trackTempC;
      inp.airTempC = airTempC;
      inp.tyre = compound[i];
      inp.tyreLife = tyreLife[i];
      inp.inPit = pitTimer[i] > 0;
      inp.flag = flag;
      inp.dnf = !running;
      inp.adaptability = c.adaptability;
    }
    physics.step(dt, inputs);
    paceRef.set(paceStep);


    for (let i = 0; i < n; i++) {
      const c = cars[i];
      if (!c.active || c.dnf || crashed[i] || finished[i]) {
        speedNow[i] = 0;
        accelNow[i] = 0;
        continue;
      }
      const snap = physics.getCar(i);
      // Model kecepatan identik dengan loop 3D `src/main.ts` (tanpa aero/ERS boost garis lurus).
      const skillFactor = 1 + (c.skill - 0.85) * 0.046 + (isWet ? ((c.wetSkill ?? 80) - 80) * 0.0004 : 0);
      const paceFactor = paceNow[i] === 'PUSH' ? 1.014 : paceNow[i] === 'CONSERVE' ? 0.986 : 1.0;
      const speedScale =
        skillFactor * paceFactor * (c.paceScale ?? 1) * c.rdPaceBonusFactor * setupFactor[i] * lapPace[i] * snap.speedMultiplier;
      const tFrac = (((lapDist[i] / trackLen) % 1) + 1) % 1;
      // Behind the Safety Car the field closes up on the car ahead.
      const gapM = isRace ? gapAheadM[i] : Infinity;
      const limit = flag === 'SC' ? (gapM > 25 ? 210 : 145) : flag === 'VSC' ? 200 : 342;
      let kmh = pitTimer[i] > 0 ? 0 : Math.min(limit, baseKmhAt(tFrac) * speedScale + snap.slipstreamKmh);
      // Following closely: only a clear speed advantage gets a car past, otherwise it waits.
      if (gapM < 16 && kmh > 0) {
        // Both cars are compared with last step's numbers, so the processing order never matters.
        const aheadPace = paceRef[aheadOf[i]];
        const mine = kmh / baseKmhAt(tFrac);
        if (aheadPace > 0 && mine > aheadPace && (mine - aheadPace) * refKmh < passMarginKmh[i]) kmh *= aheadPace / mine;
      }
      paceStep[i] = kmh / baseKmhAt(tFrac);
      accelNow[i] = (kmh - speedNow[i]) / 3.6 / Math.max(0.05, dt);
      speedNow[i] = kmh;
      if (kmh > topSpeed[i]) topSpeed[i] = kmh;

      const clockBefore = lapClock[i];
      lapClock[i] = clockBefore + dt;
      totalTime[i] += dt;

      if (pitTimer[i] > 0) {
        pitTimer[i] = Math.max(0, pitTimer[i] - dt);
      } else if (kmh > 0) {
        const ds = (kmh / 3.6) * dt;
        const remain = trackLen - lapDist[i];
        if (ds >= remain) {
          const tCross = remain / (kmh / 3.6);
          lapDist[i] = ds - remain;
          lapClock[i] = dt - tCross;
          onLapComplete(i, clockBefore + tCross);
          // The race ends at the line, not at the end of the simulation step.
          if (isRace && finished[i]) totalTime[i] -= dt - tCross;
        } else {
          lapDist[i] += ds;
          // Keausan ban: rumus identik dengan loop 3D `src/main.ts` (baseWearPerSec × circuitWearScale × pace × fizik).
          const paceWear = paceNow[i] === 'PUSH' ? 1.38 : paceNow[i] === 'STANDARD' ? 1.0 : 0.7;
          const circuitWearScale =
            wearReferenceScale(refLap, trackLen, isSprint) * (surface?.abrasionMult ?? 1) * (1 + (80 - (c.smoothness ?? 80)) * 0.002);
          tyreLife[i] = Math.max(
            MIN_TYRE_LIFE,
            tyreLife[i] - baseWearPerSecFor(compound[i]) * circuitWearScale * paceWear * snap.wearMultiplier * dt,
          );
        }
      }
    }
    clock += dt;
    if (isRace) {
      let allDone = true;
      for (let i = 0; i < n; i++) {
        const isOut = !cars[i].active || cars[i].dnf || Boolean(crashed[i]);
        progressBuf[i] = isOut ? -1000000 : (lapsRun[i] + (req.lapsDone?.[i] ?? 0)) * trackLen + lapDist[i];
        if (!isOut && !finished[i]) {
          allDone = false;
        }
      }
      order.sort(compareOrder);
      const leaderProg = progressBuf[order[0]];
      for (let rank = 0; rank < n; rank++) {
        const id = order[rank];
        const ahead = order[rank - 1];
        const free = rank === 0 || Boolean(finished[ahead]) || pitTimer[ahead] > 0;
        gapAheadM[id] = free ? Infinity : progressBuf[ahead] - progressBuf[id];
        if (!free) aheadOf[id] = ahead;
        const r = runners[id];
        const isOut = !cars[id].active || cars[id].dnf || Boolean(crashed[id]);
        r.position = rank + 1;
        r.gapSeconds = isOut ? 999 : Math.max(0, ((leaderProg - progressBuf[id]) / trackLen) * refLap);
        r.inPit = pitTimer[id] > 0;
        r.dnf = isOut;
      }
      const isGreen = flag === 'GREEN';
      for (let i = 0; i < n; i++) {
        liveConf[i].tick(dt, runners[i], runners, Math.max(1, lapsRun[i] + 1), isGreen, physics.getCar(i).dirtyAirLossPct, false);
      }
      if (allDone) break;
    }
  }



  const entries: FastSimEntry[] = cars.map((c, i) => ({
    carIdx: c.carIdx,
    active: c.active && !c.dnf,
    lapsRun: lapsRun[i],
    bestLapSec: bestLap[i],
    lastLapSec: lastLap[i],
    avgLapSec: lapCount[i] > 0 ? lapSum[i] / lapCount[i] : Infinity,
    totalTimeSec: totalTime[i],
    tyreLife: tyreLife[i],
    finalCompound: compound[i],
    usedCompounds: [...usedCompounds[i]],
    pitStops: pitStops[i],
    dnf: Boolean(crashed[i]) || c.dnf,
    crashed: Boolean(crashed[i]),
    topSpeedKmh: topSpeed[i],
    finalConfidence: isRace ? liveConf[i].score : undefined,
    finalFuelKg: Number(physics.getCar(i).fuelKg.toFixed(2)),
  }));

  let fastestCarIdx = -1;
  let fastestLapSec = Infinity;
  for (const e of entries) {
    if (e.active && e.bestLapSec < fastestLapSec) {
      fastestLapSec = e.bestLapSec;
      fastestCarIdx = e.carIdx;
    }
  }
  const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    kind: req.kind,
    sessionId: req.sessionId,
    seed: req.seed,
    entries,
    fastestCarIdx,
    fastestLapSec,
    elapsedMs: Math.max(0, endedAt - startedAt),
    initialFuelKg,
  };
}

/** `⚡ Simulate FP/Q` & `⚡ Sim Remainder` sesi timed (best lap + eliminasi tetap diurus weekend controller). */
export function simulateTimedSession(req: FastSimRequest): FastSimResult {
  return simulateSession(req);
}

/** `⚡ Simulate Sprint / Race` (lap penuh, pit stop, crash; PU wear & target dievaluasi `recordRaceResult`). */
export function simulateRaceSession(req: FastSimRequest): FastSimResult {
  return simulateSession(req);
}

// ===== Pre-Season Testing 3 Hari Bahrain (Toggle ON/OFF, TASK-24) =====
export const PRE_SEASON_TESTING_STORAGE_KEY = 'f1m_pre_season_testing_v1';
export const PRE_SEASON_TESTING_VERSION = 1;
export const PRE_SEASON_TESTING_DAYS = 3;

export type PreSeasonProgram = 'AERO_CORRELATION' | 'LONG_RUN_TYRE' | 'PU_CHECK' | 'GLORY_RUN';

export interface PreSeasonProgramMeta {
  id: PreSeasonProgram;
  label: string;
  blurb: string;
  /** Durasi sesi tes (detik) — dipakai `simulateSession`. */
  durationSec: number;
  /** Bonus Track Familiarity (%) dari lap bersih nyata. */
  familiarityPct: number;
}

export const PRE_SEASON_PROGRAMS: PreSeasonProgramMeta[] = [
  {
    id: 'AERO_CORRELATION',
    label: 'Aero Correlation',
    blurb: 'Cocokkan data wind tunnel vs lintasan — membongkar Correlation Bug lebih awal (H-3 s/d H-1).',
    durationSec: 900,
    familiarityPct: 5,
  },
  {
    id: 'LONG_RUN_TYRE',
    label: 'Long-Run Tyre / Cooling',
    blurb: 'Stint panjang mengukur degradasi ban & suhu PU pada aspal Bahrain.',
    durationSec: 1500,
    familiarityPct: 6,
  },
  {
    id: 'PU_CHECK',
    label: 'Power Unit Check',
    blurb: 'Dyno + reliabilitas: laporan kondisi PU kedua mobil tanpa menambah wear balapan.',
    durationSec: 720,
    familiarityPct: 4,
  },
  {
    id: 'GLORY_RUN',
    label: 'Glory Run',
    blurb: 'Satu lap bahan bakar rendah untuk headline time & kepercayaan diri pembalap.',
    durationSec: 600,
    familiarityPct: 3,
  },
];

export interface PreSeasonTestDayRecord {
  day: number;
  program: PreSeasonProgram | null;
  done: boolean;
  summary: string;
}

export interface PreSeasonTestingState {
  version: number;
  seasonYear: number;
  enabled: boolean;
  days: PreSeasonTestDayRecord[];
  familiarityBonusPct: number;
  lastNote: string;
}

function createPreSeasonTestingState(seasonYear: number): PreSeasonTestingState {
  return {
    version: PRE_SEASON_TESTING_VERSION,
    seasonYear,
    enabled: true,
    days: Array.from({ length: PRE_SEASON_TESTING_DAYS }, (_, i) => ({
      day: i + 1,
      program: null,
      done: false,
      summary: '',
    })),
    familiarityBonusPct: 0,
    lastNote: '',
  };
}

function hasLocalStorage(): boolean {
  return typeof localStorage !== 'undefined';
}

/** Baca state tes pramusim (localStorage). Musim berbeda → reset otomatis. */
export function loadPreSeasonTestingState(
  seasonYear: number,
  storageKey?: string,
): PreSeasonTestingState {
  const fallback = createPreSeasonTestingState(seasonYear);
  if (!hasLocalStorage()) return fallback;
  try {
    // Compatibility guard for legacy harnesses injecting PRE_SEASON_TESTING_STORAGE_KEY directly.
    const isDefaultSlot = storageKey === undefined;
    const resolvedKey = storageKey ?? getActivePreSeasonTestingStorageKey();
    let raw = localStorage.getItem(resolvedKey);
    if (isDefaultSlot) {
      const injectedLegacy = localStorage.getItem(PRE_SEASON_TESTING_STORAGE_KEY);
      if (injectedLegacy !== null) {
        localStorage.removeItem(PRE_SEASON_TESTING_STORAGE_KEY);
        raw = injectedLegacy;
      }
    }
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PreSeasonTestingState> | null;
    if (!parsed || typeof parsed !== 'object') return fallback;
    if (Number(parsed.seasonYear) !== seasonYear) return fallback;
    const merged = createPreSeasonTestingState(seasonYear);
    merged.enabled = parsed.enabled !== false;
    merged.familiarityBonusPct = Number.isFinite(Number(parsed.familiarityBonusPct))
      ? clamp(Number(parsed.familiarityBonusPct), 0, 60)
      : 0;
    merged.lastNote = typeof parsed.lastNote === 'string' ? parsed.lastNote : '';
    const days = Array.isArray(parsed.days) ? parsed.days : [];
    merged.days = merged.days.map((base) => {
      const src = days.find((d) => Number(d?.day) === base.day);
      if (!src) return base;
      return {
        day: base.day,
        program: PRE_SEASON_PROGRAMS.some((p) => p.id === src.program) ? (src.program as PreSeasonProgram) : null,
        done: src.done === true,
        summary: typeof src.summary === 'string' ? src.summary : '',
      };
    });
    return merged;
  } catch {
    return fallback;
  }
}

export function savePreSeasonTestingState(
  next: PreSeasonTestingState,
  storageKey = getActivePreSeasonTestingStorageKey(),
): void {
  if (!hasLocalStorage()) return;
  try {
    localStorage.setItem(storageKey, JSON.stringify(next));
  } catch {
    /* storage penuh / mode privat → state tetap hidup di memori pemanggil */
  }
}

/** Toggle ON/OFF Pre-Season Testing (New Career Wizard & Hub Settings). */
export function setPreSeasonTestingEnabled(
  seasonYear: number,
  enabled: boolean,
  storageKey = getActivePreSeasonTestingStorageKey(),
): PreSeasonTestingState {
  const st = loadPreSeasonTestingState(seasonYear, storageKey);
  st.enabled = enabled;
  st.lastNote = enabled
    ? `Pre-Season Testing ${seasonYear} ON · 3 hari Bahrain (H-3 s/d H-1 sebelum GP pembuka).`
    : `Pre-Season Testing ${seasonYear} OFF · tidak ada sesi tes pramusim.`;
  savePreSeasonTestingState(st, storageKey);
  return st;
}

/** Ronde pembuka musim: selalu R1 (Australian Grand Prix, Melbourne). */
export function seasonOpeningRound(_seasonYear: number): number {
  return 1;
}

export interface PreSeasonDayStatus {
  day: number;
  daysUntilRace: number;
  done: boolean;
  program: PreSeasonProgram | null;
  enabled: boolean;
}

/**
 * Hari tes pramusim yang sedang aktif (H-3 = Hari 1, H-2 = Hari 2, H-1 = Hari 3) sebelum GP pembuka musim.
 * Mengembalikan `null` bila toggle OFF, di luar jendela, atau musim sudah berganti.
 */
export function preSeasonTestDay(
  state: CareerStateV2,
  storageKey = getActivePreSeasonTestingStorageKey(),
): PreSeasonDayStatus | null {
  const st = loadPreSeasonTestingState(state.seasonYear, storageKey);
  if (!st.enabled) return null;
  if (state.raceCompletedThisRound) return null;
  if (state.currentRound !== seasonOpeningRound(state.seasonYear)) return null;
  let daysUntil = 0;
  try {
    daysUntil = getDaysUntilRace(state);
  } catch {
    return null;
  }
  if (daysUntil < 1 || daysUntil > PRE_SEASON_TESTING_DAYS) return null;
  const day = PRE_SEASON_TESTING_DAYS - daysUntil + 1;
  const rec = st.days.find((d) => d.day === day);
  return {
    day,
    daysUntilRace: daysUntil,
    done: rec?.done === true,
    program: rec?.program ?? null,
    enabled: st.enabled,
  };
}

export interface PreSeasonTestOutcome {
  ok: boolean;
  day: number;
  program: PreSeasonProgram;
  message: string;
  familiarityBonusPct: number;
}

/**
 * Terapkan hasil satu hari Pre-Season Testing.
 * Familiarity TIDAK ditambahkan di sini — lap bersih nyata sudah dikreditkan `PracticeCar.finishLap`
 * (carSetupAndPractice) saat `simulateSession` berjalan; fungsi ini mencatat hari, bonus laporan,
 * membongkar Correlation Bug lebih awal (Aero Correlation) dan merangkum data PU/ban.
 */
export function applyPreSeasonTestDay(
  state: CareerStateV2,
  program: PreSeasonProgram,
  result: FastSimResult | null,
  storageKey = getActivePreSeasonTestingStorageKey(),
): PreSeasonTestOutcome {
  const meta = PRE_SEASON_PROGRAMS.find((p) => p.id === program) ?? PRE_SEASON_PROGRAMS[0];
  const dayInfo = preSeasonTestDay(state, storageKey);
  if (!dayInfo) {
    return { ok: false, day: 0, program, message: 'Pre-Season Testing window tidak aktif (toggle OFF atau di luar H-3 s.d. H-1 GP pembuka).', familiarityBonusPct: 0 };
  }
  const st = loadPreSeasonTestingState(state.seasonYear, storageKey);
  const record = st.days.find((d) => d.day === dayInfo.day);
  if (!record || record.done) {
    return { ok: false, day: dayInfo.day, program, message: `Hari tes ${dayInfo.day} sudah dijalankan musim ini.`, familiarityBonusPct: st.familiarityBonusPct };
  }

  const playerEntries = (result?.entries ?? []).filter((e) => e.carIdx <= 1 && Number.isFinite(e.bestLapSec));
  const bestLap = playerEntries.reduce((m, e) => Math.min(m, e.bestLapSec), Infinity);
  const lines: string[] = [];
  if (Number.isFinite(bestLap)) lines.push(`Best lap pemain ${bestLap.toFixed(3)} s`);

  if (program === 'AERO_CORRELATION') {
    const riskPct = Math.round(computeCorrelationRiskPct(state, { mode: 'DESIGN', intensity: 'NORMAL' }));
    const revealed = revealCorrelationAtFp1(state);
    const mismatched = revealed.filter((c) => c.status === 'MISMATCH').length;
    lines.push(`risiko korelasi ${riskPct}%`);
    lines.push(
      mismatched > 0
        ? `${mismatched} blueprint MISMATCH terbongkar lebih awal — perbaiki di Cars → Development sebelum FP1`
        : 'tidak ada Correlation Bug pada blueprint berjalan',
    );
  } else if (program === 'LONG_RUN_TYRE') {
    const wear = playerEntries.map((e) => `C${e.carIdx + 1} sisa ban ${e.tyreLife.toFixed(0)}%`).join(' · ');
    const avg = playerEntries.map((e) => `avg ${e.avgLapSec.toFixed(3)} s`).join(' · ');
    lines.push(wear || 'data ban tidak tersedia');
    if (avg) lines.push(avg);
  } else if (program === 'PU_CHECK') {
    const pu0 = getCarPuWearPct(state, 0);
    const pu1 = getCarPuWearPct(state, 1);
    lines.push(`kondisi PU Car #1 ${pu0.toFixed(0)}% · Car #2 ${pu1.toFixed(0)}%`);
    lines.push('tanpa tambahan wear balapan (sesi tes di luar pool race)');
  } else {
    const top = playerEntries.reduce((m, e) => Math.max(m, e.topSpeedKmh), 0);
    lines.push(top > 0 ? `top speed ${top.toFixed(0)} km/h` : 'glory run selesai');
    lines.push('kepercayaan diri pembalap naik untuk GP pembuka');
  }

  const message = `PRE-SEASON DAY ${dayInfo.day}/3 · ${meta.label.toUpperCase()} · ${lines.join(' · ')} (familiarity +${meta.familiarityPct}%)`;
  record.program = program;
  record.done = true;
  record.summary = message;
  st.familiarityBonusPct = clamp(st.familiarityBonusPct + meta.familiarityPct, 0, 60);
  st.lastNote = message;
  savePreSeasonTestingState(st, storageKey);
  return { ok: true, day: dayInfo.day, program, message, familiarityBonusPct: st.familiarityBonusPct };
}

/** Ringkasan singkat state tes pramusim untuk UI Hub. */
export function preSeasonTestingSummary(
  seasonYear: number,
  storageKey = getActivePreSeasonTestingStorageKey(),
): string {
  const st = loadPreSeasonTestingState(seasonYear, storageKey);
  if (!st.enabled) return 'OFF';
  const done = st.days.filter((d) => d.done).length;
  return `ON · ${done}/${PRE_SEASON_TESTING_DAYS} hari · familiarity +${st.familiarityBonusPct}%`;
}

