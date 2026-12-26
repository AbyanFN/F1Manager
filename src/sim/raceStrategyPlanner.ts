/**
 * V4-11: Pre-Race Tyre Strategy Planner Engine (Pure, Deterministic, Physics-Faithful).
 *
 * Uses the real V4-07 compound thermal matrix (`TYRE_THERMAL_MATRIX` / `getTyreThermalZone`),
 * circuit surface abrasiveness (`getCircuitSurface`), Sprint distance/fuel (`computeSprintFuelKg`),
 * and real weekend tyre allocation (`tyreAllocation.ts`: Fresh 100% / Scrubbed 92–96%, no double-use).
 */
import type { PaceMode, TyreCompound, WeatherCondition } from '../types';
import { computeSprintFuelKg } from '../config/regulations';
import { TYRE_THERMAL_MATRIX, getTyreThermalZone, wearReferenceScale, type TyreThermalZone } from './f1Physics';
import { isSlickCompound, type DriverTyreInventory, type TyreSet } from './tyreAllocation';
import {
  getCircuitClimate,
  getCircuitSurface,
  INTER_CROSSOVER_MM,
  tyreWaterSpeed,
  waterAfter,
  WET_CROSSOVER_MM,
  type WeatherSnapshot,
} from './weather';

export const TYRE_CLIFF_PCT = 30;
export const MAX_STRATEGY_STINTS = 4;
const MIN_TYRE_LIFE = 4;

export type StrategyPacePlan = 'PUSH' | 'BALANCED' | 'CONSERVE';

export type StrategyPresetId =
  | 'OPTIMAL'
  | 'AGGRESSIVE_UNDERCUT'
  | 'SOFT_ATTACK'
  | 'HARD_REVERSE'
  | 'ALT_STOPS'
  | 'LONG_OVERCUT'
  | 'WET_CROSSOVER'
  | 'SPRINT_NO_STOP';

export interface LapWeatherPoint {
  lap: number;
  condition: WeatherCondition;
  rainPct: number;
  waterDepthMm: number;
  trackTempC: number;
  airTempC: number;
}

export interface WeatherCrossoverMarker {
  lap: number;
  from: 'DRY' | 'INTER' | 'WET';
  to: 'DRY' | 'INTER' | 'WET';
  label: string;
  waterDepthMm: number;
}

export interface StrategyStintDraft {
  startLap: number;
  endLap: number;
  compound: TyreCompound;
  setId: string | null;
  startLifePct: number;
  fresh: boolean;
  pace: StrategyPacePlan;
}

export interface StintTelemetryPoint {
  lap: number;
  stintIndex: number;
  compound: TyreCompound;
  lifePct: number;
  lapTimeSec: number;
  carcassTempC: number;
  thermalZone: TyreThermalZone;
  waterDepthMm: number;
}

export interface ActiveRaceStrategyStint {
  startLap: number;
  endLap: number;
  compound: TyreCompound;
  setId: string | null;
  startLifePct: number;
  fresh: boolean;
  pace: StrategyPacePlan;
  pitWindow: [number, number];
  endLifePct: number;
  cliffLap: number | null;
  avgLapSec: number;
}

export interface StrategyValidationResult {
  valid: boolean;
  dryCompoundRuleSatisfied: boolean;
  requiresTwoDryCompounds: boolean;
  distinctDryCompounds: TyreCompound[];
  duplicateSetIds: string[];
  missingSetStints: number[];
  belowCliffStints: number[];
  warnings: string[];
  errors: string[];
}

export interface ActiveRaceStrategyPlan {
  carIdx: number;
  sessionId: 'RACE' | 'SPRINT';
  isSprint: boolean;
  totalLaps: number;
  presetId: StrategyPresetId | 'CUSTOM';
  presetLabel: string;
  stints: ActiveRaceStrategyStint[];
  pitLaps: number[];
  totalRaceTimeSec: number;
  baselineDeltaSec: number;
  validation: StrategyValidationResult;
  curve: StintTelemetryPoint[];
  lockedAtMs?: number;
}

export interface StrategyPresetOption {
  id: StrategyPresetId;
  label: string;
  tagline: string;
  plan: ActiveRaceStrategyPlan;
}

export interface DoubleStackConflict {
  car1Lap: number;
  car2Lap: number;
  gapLaps: number;
  label: string;
}

export interface DoubleStackWarning {
  hasConflict: boolean;
  conflicts: DoubleStackConflict[];
}

export interface StrategyPlannerContext {
  carIdx: number;
  sessionId: 'RACE' | 'SPRINT';
  isSprint: boolean;
  totalLaps: number;
  trackLengthM: number;
  refLapSec: number;
  pitLossSec: number;
  /** Race engineer `strategyCalls` (0..100): how sharp the templates are. Default: a perfect read. */
  engineerRating?: number;
  /** Driver code + race, so each driver gets their own variation of a template. */
  driverSeed?: string;
  /** 0..1, moves attack and long-run templates to suit the driver. */
  aggression?: number;
  climateKey: string;
  smoothness?: number;
  tyrePreservation?: number;
  inventory?: DriverTyreInventory | null;
  weatherByLap: LapWeatherPoint[];
}

export interface SelectableTyreSetOption {
  set: TyreSet;
  inUseByStint: number | null;
  available: boolean;
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

const TARGET_RAIN: Record<WeatherCondition, number> = {
  CLEAR: 0,
  CLOUDY: 0.02,
  LIGHT_RAIN: 0.45,
  HEAVY_RAIN: 0.95,
};

const COMPOUND_CYCLE_ORDER: TyreCompound[] = ['SOFT', 'MEDIUM', 'HARD', 'INTER', 'WET'];
const PACE_CYCLE_ORDER: StrategyPacePlan[] = ['PUSH', 'BALANCED', 'CONSERVE'];

export function toPhysicsPaceMode(pace: StrategyPacePlan): PaceMode {
  if (pace === 'PUSH') return 'PUSH';
  if (pace === 'CONSERVE') return 'CONSERVE';
  return 'STANDARD';
}

export function formatPaceShort(pace: StrategyPacePlan): string {
  if (pace === 'PUSH') return 'PUSH';
  if (pace === 'CONSERVE') return 'SAVE';
  return 'BAL';
}

export function formatRaceTimeSec(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '--:--.-';
  const totalTenths = Math.round(sec * 10);
  const h = Math.floor(totalTenths / 36000);
  const m = Math.floor((totalTenths % 36000) / 600);
  const s = Math.floor((totalTenths % 600) / 10);
  const t = totalTenths % 10;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${t}`;
  }
  return `${m}:${String(s).padStart(2, '0')}.${t}`;
}

export function formatDeltaSec(deltaSec: number): string {
  if (!Number.isFinite(deltaSec) || Math.abs(deltaSec) < 0.05) return 'BASE';
  return `${deltaSec > 0 ? '+' : ''}${deltaSec.toFixed(1)}s`;
}

function getBaseWearPerSec(c: TyreCompound): number {
  return c === 'SOFT' ? 0.049 : c === 'MEDIUM' ? 0.034 : c === 'HARD' ? 0.024 : c === 'INTER' ? 0.028 : 0.022;
}

function getCompoundSpeedMult(c: TyreCompound): number {
  return c === 'SOFT'
    ? 1.0135
    : c === 'MEDIUM'
      ? 1.0
      : c === 'HARD'
        ? 0.9895
        : c === 'INTER'
          ? 0.992
          : 0.978;
}

function getPaceWearMult(p: StrategyPacePlan): number {
  return p === 'PUSH' ? 1.38 : p === 'CONSERVE' ? 0.7 : 1.0;
}

function getPaceSpeedMult(p: StrategyPacePlan): number {
  return p === 'PUSH' ? 1.014 : p === 'CONSERVE' ? 0.986 : 1.0;
}

/** Water factor of the live track; wear and heat match `getWetTyreFactor` in `src/sim/weather.ts`. */
export function computeWetFactor(
  tyre: TyreCompound,
  waterDepthMm: number,
): { speedMult: number; wearMult: number; tempBias: number } {
  const d = waterDepthMm;
  if (tyre === 'INTER') {
    if (d < 0.25) return { speedMult: 0.942, wearMult: 2.35, tempBias: 11 };
    if (d <= 2.25) {
      return { speedMult: tyreWaterSpeed(tyre, d), wearMult: 1.05, tempBias: -2 };
    }
    return { speedMult: tyreWaterSpeed(tyre, d), wearMult: 1.35, tempBias: -5 };
  }
  if (tyre === 'WET') {
    if (d < 0.8) return { speedMult: 0.882, wearMult: 2.9, tempBias: 14 };
    if (d < 2.0) return { speedMult: 0.904, wearMult: 1.65, tempBias: 4 };
    return {
      speedMult: tyreWaterSpeed(tyre, d),
      wearMult: 0.95,
      tempBias: -3,
    };
  }
  if (d < 0.45) return { speedMult: 1.0, wearMult: 1.0, tempBias: -d * 3 };
  return {
    speedMult: tyreWaterSpeed(tyre, d),
    wearMult: 0.9,
    tempBias: -Math.min(18, d * 6),
  };
}

function bandForWater(waterMm: number): 'DRY' | 'INTER' | 'WET' {
  if (waterMm >= WET_CROSSOVER_MM) return 'WET';
  if (waterMm >= INTER_CROSSOVER_MM) return 'INTER';
  return 'DRY';
}

/**
 * Builds a lap-by-lap weather profile without mutating the live weather system.
 * Reads `forecast[1]` (`+2L` slot) shifted back by 2 laps so it reflects the underlying timeline cleanly.
 */
export function buildWeatherProfileFromSystem(
  totalLaps: number,
  refLapSec: number,
  getSnapshotAtLap: (lap: number) => WeatherSnapshot,
): LapWeatherPoint[] {
  const laps = Math.max(1, Math.floor(totalLaps));
  const stepSec = clamp(refLapSec, 55, 140);
  const first = getSnapshotAtLap(1);
  const out: LapWeatherPoint[] = [];

  let simMm = clamp(first.waterDepthMm, 0, 4.0);
  const baseAir = first.airTempC;
  const baseTrack = first.trackTempC;
  const baseRain = TARGET_RAIN[first.condition];
  const baseCloud = first.cloudCover;

  out.push({
    lap: 1,
    condition: first.condition,
    rainPct: first.forecast[0]?.rainPct ?? Math.round(baseRain * 100),
    waterDepthMm: simMm,
    trackTempC: baseTrack,
    airTempC: baseAir,
  });

  for (let lap = 2; lap <= laps; lap++) {
    const srcSnap =
      lap === 2 ? getSnapshotAtLap(1) : getSnapshotAtLap(Math.max(1, lap - 2));
    const slot = lap === 2 ? srcSnap.forecast[0] : srcSnap.forecast[1];
    const cond: WeatherCondition = slot?.condition ?? first.condition;
    const rainPct = slot?.rainPct ?? (cond === 'HEAVY_RAIN' ? 91 : cond === 'LIGHT_RAIN' ? 68 : cond === 'CLOUDY' ? 22 : 4);
    const tr = TARGET_RAIN[cond];
    const cloud = cond === 'HEAVY_RAIN' ? 1.0 : cond === 'LIGHT_RAIN' ? 0.85 : cond === 'CLOUDY' ? 0.55 : 0.08;
    const rainDelta = tr - baseRain;
    const cloudDelta = cloud - baseCloud;
    const trackTempC = baseTrack - cloudDelta * 5.5 - rainDelta * 8.5;
    simMm = waterAfter(simMm, tr, trackTempC, first.windKmh + rainDelta * 9, stepSec);
    out.push({
      lap,
      condition: cond,
      rainPct,
      waterDepthMm: simMm,
      trackTempC,
      airTempC: baseAir - rainDelta * 3.2,
    });
  }
  return out;
}

/** Creates a constant dry weather profile (useful for headless tests or fallback). */
export function buildDryWeatherProfile(
  totalLaps: number,
  climateKey = 'bahrain',
): LapWeatherPoint[] {
  const c = getCircuitClimate(climateKey);
  const laps = Math.max(1, Math.floor(totalLaps));
  const out: LapWeatherPoint[] = [];
  for (let lap = 1; lap <= laps; lap++) {
    out.push({
      lap,
      condition: 'CLEAR',
      rainPct: 4,
      waterDepthMm: 0,
      trackTempC: c.baseTrackTempC,
      airTempC: c.baseAirTempC,
    });
  }
  return out;
}

/** Detects crossover laps where the optimal tyre band switches between DRY, INTER and WET. */
export function detectWeatherCrossovers(
  weatherByLap: LapWeatherPoint[],
): WeatherCrossoverMarker[] {
  const markers: WeatherCrossoverMarker[] = [];
  if (weatherByLap.length < 2) return markers;
  let prevBand = bandForWater(weatherByLap[0].waterDepthMm);
  for (let i = 1; i < weatherByLap.length; i++) {
    const pt = weatherByLap[i];
    const nextBand = bandForWater(pt.waterDepthMm);
    if (nextBand !== prevBand) {
      markers.push({
        lap: pt.lap,
        from: prevBand,
        to: nextBand,
        label: nextBand === 'DRY' ? 'DRY' : nextBand,
        waterDepthMm: pt.waterDepthMm,
      });
      prevBand = nextBand;
    }
  }
  return markers;
}

/** Returns all non-returned sets for a car (includes pre-race MOUNTED set), Fresh 100% first. */
export function getAvailableSetsForPlanner(
  inventory: DriverTyreInventory | null | undefined,
): TyreSet[] {
  if (!inventory) return [];
  return inventory.sets
    .filter((s) => s.status !== 'RETURNED')
    .slice()
    .sort((a, b) => {
      if (a.fresh !== b.fresh) return a.fresh ? -1 : 1;
      return b.lifePct - a.lifePct || a.id.localeCompare(b.id);
    });
}

function findBestUnusedSet(
  inventory: DriverTyreInventory | null | undefined,
  compound: TyreCompound,
  usedIds: Set<string>,
): TyreSet | null {
  const sets = getAvailableSetsForPlanner(inventory);
  for (let i = 0; i < sets.length; i++) {
    const s = sets[i];
    if (s.compound === compound && !usedIds.has(s.id)) return s;
  }
  return null;
}

/**
 * Binds real Fresh/Scrubbed sets from `tyreAllocation` to each stint without double-using any set.
 * Preserves valid manually selected `setId`s; if a duplicate is explicitly forced, leaves it intact
 * so validation can flag `duplicateSetIds`.
 */
export function assignSetsToStints(
  drafts: StrategyStintDraft[],
  inventory?: DriverTyreInventory | null,
  preserveExplicitDuplicates = false,
): StrategyStintDraft[] {
  const allSets = getAvailableSetsForPlanner(inventory);
  const byId = new Map<string, TyreSet>();
  for (const s of allSets) byId.set(s.id, s);

  const usedIds = new Set<string>();
  const resolved: Array<StrategyStintDraft | null> = new Array(drafts.length).fill(null);

  // Pass 1: preserve valid explicitly selected setIds.
  for (let i = 0; i < drafts.length; i++) {
    const d = drafts[i];
    if (!inventory) {
      resolved[i] = { ...d };
      continue;
    }
    if (d.setId) {
      const real = byId.get(d.setId);
      if (real && real.compound === d.compound) {
        if (preserveExplicitDuplicates || !usedIds.has(real.id)) {
          usedIds.add(real.id);
          resolved[i] = {
            ...d,
            setId: real.id,
            startLifePct: real.lifePct,
            fresh: real.fresh,
          };
        }
      }
    }
  }

  // Pass 2: auto-fill unassigned stints preferring Fresh 100%, then highest Scrubbed life%.
  for (let i = 0; i < drafts.length; i++) {
    if (resolved[i]) continue;
    const d = drafts[i];
    if (!inventory) {
      resolved[i] = { ...d };
      continue;
    }
    const picked = findBestUnusedSet(inventory, d.compound, usedIds);
    if (picked) {
      usedIds.add(picked.id);
      resolved[i] = {
        ...d,
        setId: picked.id,
        startLifePct: picked.lifePct,
        fresh: picked.fresh,
      };
    } else {
      resolved[i] = {
        ...d,
        setId: null,
        startLifePct: 100,
        fresh: true,
      };
    }
  }

  return resolved as StrategyStintDraft[];
}

export function getSelectableSetsForStint(
  inventory: DriverTyreInventory | null | undefined,
  drafts: StrategyStintDraft[],
  stintIndex: number,
  compoundFilter?: TyreCompound,
): SelectableTyreSetOption[] {
  const sets = getAvailableSetsForPlanner(inventory);
  return sets
    .filter((s) => (compoundFilter ? s.compound === compoundFilter : true))
    .map((set) => {
      let inUseByStint: number | null = null;
      for (let i = 0; i < drafts.length; i++) {
        if (i !== stintIndex && drafts[i].setId === set.id) {
          inUseByStint = i;
          break;
        }
      }
      return {
        set,
        inUseByStint,
        available: inUseByStint === null,
      };
    });
}

function normalizeDraftRanges(drafts: StrategyStintDraft[], totalLaps: number): StrategyStintDraft[] {
  const total = Math.max(1, Math.floor(totalLaps));
  if (drafts.length === 0) {
    return [
      {
        startLap: 1,
        endLap: total,
        compound: 'MEDIUM',
        setId: null,
        startLifePct: 100,
        fresh: true,
        pace: 'BALANCED',
      },
    ];
  }
  const out: StrategyStintDraft[] = drafts.map((d) => ({ ...d }));
  out[0].startLap = 1;
  for (let i = 0; i < out.length; i++) {
    const remaining = out.length - 1 - i;
    const maxEnd = Math.max(out[i].startLap, total - remaining);
    out[i].endLap = clamp(Math.round(out[i].endLap), out[i].startLap, maxEnd);
    if (i < out.length - 1) {
      out[i + 1].startLap = out[i].endLap + 1;
    }
  }
  out[out.length - 1].endLap = total;
  return out;
}

function weatherAtLap(weatherByLap: LapWeatherPoint[], lap: number): LapWeatherPoint {
  if (weatherByLap.length === 0) {
    return {
      lap,
      condition: 'CLEAR',
      rainPct: 4,
      waterDepthMm: 0,
      trackTempC: 30,
      airTempC: 24,
    };
  }
  const idx = clamp(lap - 1, 0, weatherByLap.length - 1);
  return weatherByLap[idx];
}

function simulateStintLapLife(
  lifeStart: number,
  compound: TyreCompound,
  pace: StrategyPacePlan,
  wx: LapWeatherPoint,
  refLapSec: number,
  circuitWearScale: number,
  tyrePreservation: number,
  trackGripMult: number,
  fuelKg: number,
): { lifeEnd: number; lapTimeSec: number; carcassTempC: number; thermalZone: TyreThermalZone } {
  const thermalWin = TYRE_THERMAL_MATRIX[compound];
  const wet = computeWetFactor(compound, wx.waterDepthMm);
  const trackTempBias = (wx.trackTempC - 32) * 0.38;
  const paceTempBias = pace === 'PUSH' ? 8.0 : pace === 'CONSERVE' ? -6.5 : 0;
  const carcassTempC =
    thermalWin.baseTargetC + trackTempBias + paceTempBias + wet.tempBias + 1.2;
  const thermalZone = getTyreThermalZone(compound, carcassTempC);

  // Average grip / pace over the lap using current tyre life (3-phase Pirelli curve).
  let lifePenalty: number;
  if (lifeStart >= 70) {
    lifePenalty = (100 - lifeStart) * 0.00018;
  } else if (lifeStart >= TYRE_CLIFF_PCT) {
    lifePenalty = 30 * 0.00018 + (70 - lifeStart) * 0.00042;
  } else {
    lifePenalty = 30 * 0.00018 + 40 * 0.00042 + (TYRE_CLIFF_PCT - lifeStart) * 0.0024;
  }

  const thermalGripDelta =
    carcassTempC < thermalWin.optMin
      ? -clamp((thermalWin.optMin - carcassTempC) / 22, 0, 1) * 0.012
      : carcassTempC > thermalWin.optMax
        ? -clamp((carcassTempC - thermalWin.optMax) / 18, 0, 1) * 0.014
        : 0.0025;

  const fuelBonus = (54 - fuelKg) * 0.00028;
  const rawSpeedMult = clamp(
    trackGripMult *
      getCompoundSpeedMult(compound) *
      getPaceSpeedMult(pace) *
      wet.speedMult *
      (1 + fuelBonus + thermalGripDelta) *
      (1 - lifePenalty),
    0.72,
    1.07,
  );
  const lapTimeSec = refLapSec / rawSpeedMult;

  // Thermal & wear multipliers aligned with f1Physics.ts
  const isWetCompound = !isSlickCompound(compound);
  const winSpan = Math.max(10, thermalWin.optMax - thermalWin.optMin);
  const baseThermalLoad =
    compound === 'HARD' ? 0.14 : compound === 'MEDIUM' ? 0.1 : compound === 'SOFT' ? 0.04 : 0;
  const thermalLoadWear = isWetCompound
    ? 0
    : baseThermalLoad + clamp((carcassTempC - thermalWin.optMin) / winSpan, 0, 1) * 0.08;
  const tempOverheatWear =
    carcassTempC > thermalWin.optMax ? (carcassTempC - thermalWin.optMax) * 0.03 : 0;
  const blisterExtra =
    carcassTempC > thermalWin.hotBlisterC
      ? clamp((carcassTempC - thermalWin.hotBlisterC) * 0.025, 0, 0.25)
      : 0;
  const physWearMult = clamp(
    ((1 + thermalLoadWear + tempOverheatWear + blisterExtra) * wet.wearMult) /
      (0.85 + tyrePreservation * 0.15),
    0.55,
    2.2,
  );

  // Two sub-steps per lap produce a smooth non-linear bend as life crosses the 30% Tyre Cliff.
  const baseWear =
    getBaseWearPerSec(compound) * circuitWearScale * getPaceWearMult(pace) * physWearMult;
  let life = lifeStart;
  const halfDt = lapTimeSec * 0.5;
  for (let sub = 0; sub < 2; sub++) {
    let nonLinearWear: number;
    if (life >= 70) {
      nonLinearWear = 0.86;
    } else if (life >= TYRE_CLIFF_PCT) {
      nonLinearWear = 1.0 + ((70 - life) / 40) * 0.24;
    } else {
      nonLinearWear = 1.24 + ((TYRE_CLIFF_PCT - life) / TYRE_CLIFF_PCT) * 0.85;
    }
    life = Math.max(MIN_TYRE_LIFE, life - baseWear * nonLinearWear * halfDt);
  }

  return { lifeEnd: life, lapTimeSec, carcassTempC, thermalZone };
}

/**
 * Evaluates a list of stint drafts into a full telemetry curve, lap time total, pit windows,
 * and FIA/inventory validation result.
 */
export function evaluateStrategyPlan(
  ctx: StrategyPlannerContext,
  rawDrafts: StrategyStintDraft[],
  presetId: StrategyPresetId | 'CUSTOM' = 'CUSTOM',
  presetLabel = 'Custom Strategy',
  baselineTimeSec?: number,
  opts?: { preserveExplicitDuplicates?: boolean },
): ActiveRaceStrategyPlan {
  const totalLaps = Math.max(1, Math.floor(ctx.totalLaps));
  const refLapSec = Math.max(45, ctx.refLapSec);
  const surface = getCircuitSurface(ctx.climateKey);
  const smoothness = ctx.smoothness ?? 80;
  const tyrePreservation = ctx.tyrePreservation ?? 1.0;
  const circuitWearScale =
    wearReferenceScale(refLapSec, ctx.trackLengthM, ctx.isSprint) * surface.abrasionMult * (1 + (80 - smoothness) * 0.002);

  const normalized = normalizeDraftRanges(rawDrafts, totalLaps);
  const boundDrafts = assignSetsToStints(
    normalized,
    ctx.inventory,
    Boolean(opts?.preserveExplicitDuplicates),
  );

  const initialFuelKg = ctx.isSprint
    ? computeSprintFuelKg(ctx.trackLengthM, totalLaps)
    : 108;
  const distScale = clamp(ctx.trackLengthM / 5412, 0.58, 1.4);
  let fuelKg = initialFuelKg;

  const curve: StintTelemetryPoint[] = [];
  const stintResults: ActiveRaceStrategyStint[] = [];
  const pitLaps: number[] = [];
  const belowCliffStints: number[] = [];
  let totalRaceTimeSec = 0;

  for (let sIdx = 0; sIdx < boundDrafts.length; sIdx++) {
    const d = boundDrafts[sIdx];
    let life = clamp(d.startLifePct, MIN_TYRE_LIFE, 100);
    let cliffLap: number | null = null;
    let stintTimeSum = 0;
    let lapCount = 0;

    if (sIdx > 0) {
      totalRaceTimeSec += ctx.pitLossSec + 0.65;
      pitLaps.push(d.startLap - 1);
    }

    for (let lap = d.startLap; lap <= d.endLap; lap++) {
      const wx = weatherAtLap(ctx.weatherByLap, lap);
      const paceFuelDelta = d.pace === 'PUSH' ? 0.12 : d.pace === 'CONSERVE' ? -0.1 : 0;
      const burn = clamp(1.78 + paceFuelDelta, 1.15, 2.3) * distScale;

      const step = simulateStintLapLife(
        life,
        d.compound,
        d.pace,
        wx,
        refLapSec,
        circuitWearScale,
        tyrePreservation,
        surface.gripMult,
        fuelKg,
      );
      fuelKg = Math.max(2, fuelKg - burn);
      life = step.lifeEnd;
      if (cliffLap === null && life < TYRE_CLIFF_PCT) {
        cliffLap = lap;
      }
      totalRaceTimeSec += step.lapTimeSec;
      stintTimeSum += step.lapTimeSec;
      lapCount++;

      curve.push({
        lap,
        stintIndex: sIdx,
        compound: d.compound,
        lifePct: Math.round(life * 10) / 10,
        lapTimeSec: step.lapTimeSec,
        carcassTempC: Math.round(step.carcassTempC * 10) / 10,
        thermalZone: step.thermalZone,
        waterDepthMm: wx.waterDepthMm,
      });
    }

    if (life < TYRE_CLIFF_PCT) belowCliffStints.push(sIdx);

    stintResults.push({
      startLap: d.startLap,
      endLap: d.endLap,
      compound: d.compound,
      setId: d.setId,
      startLifePct: d.startLifePct,
      fresh: d.fresh,
      pace: d.pace,
      pitWindow: [d.endLap, d.endLap],
      endLifePct: Math.round(life * 10) / 10,
      cliffLap,
      avgLapSec: lapCount > 0 ? stintTimeSum / lapCount : refLapSec,
    });
  }

  // Compute Pit Window pill brackets for each non-final stint.
  for (let i = 0; i < stintResults.length - 1; i++) {
    const cur = stintResults[i];
    const next = stintResults[i + 1];
    const minLap = Math.max(cur.startLap + 1, cur.endLap - 2);
    const maxCap = cur.cliffLap ? Math.min(cur.endLap + 2, cur.cliffLap) : cur.endLap + 2;
    const maxLap = Math.max(minLap, Math.min(next.endLap - 1, maxCap));
    cur.pitWindow = [minLap, maxLap];
  }

  // Validation: duplicate sets, missing stock, FIA 2-Compound Dry Rule, Tyre Cliff warnings.
  const seenSetCounts = new Map<string, number>();
  const missingSetStints: number[] = [];
  for (let i = 0; i < stintResults.length; i++) {
    const st = stintResults[i];
    if (st.setId) {
      seenSetCounts.set(st.setId, (seenSetCounts.get(st.setId) ?? 0) + 1);
    } else if (ctx.inventory) {
      missingSetStints.push(i);
    }
  }
  const duplicateSetIds: string[] = [];
  seenSetCounts.forEach((cnt, id) => {
    if (cnt > 1) duplicateSetIds.push(id);
  });

  const distinctDryCompounds: TyreCompound[] = [];
  for (const st of stintResults) {
    if (isSlickCompound(st.compound) && !distinctDryCompounds.includes(st.compound)) {
      distinctDryCompounds.push(st.compound);
    }
  }
  const planUsesWet = stintResults.some((s) => !isSlickCompound(s.compound));
  const trackStartsWet = (ctx.weatherByLap[0]?.waterDepthMm ?? 0) >= INTER_CROSSOVER_MM;
  const requiresTwoDryCompounds = !ctx.isSprint && !planUsesWet && !trackStartsWet;
  const dryCompoundRuleSatisfied =
    !requiresTwoDryCompounds || distinctDryCompounds.length >= 2;

  const errors: string[] = [];
  const warnings: string[] = [];
  if (!dryCompoundRuleSatisfied) {
    errors.push('FIA Rule: GP kering wajib minimal 2 kompon dry berbeda');
  }
  if (duplicateSetIds.length > 0) {
    errors.push(`Set ban dipakai ganda: ${duplicateSetIds.join(', ')}`);
  }
  if (missingSetStints.length > 0) {
    errors.push(`Stok ban habis pada Stint ${missingSetStints.map((i) => i + 1).join(', ')}`);
  }
  if (belowCliffStints.length > 0) {
    warnings.push(
      `Tyre Cliff (<30%) di Stint ${belowCliffStints.map((i) => i + 1).join(', ')}`,
    );
  }

  const valid = errors.length === 0;
  const base = baselineTimeSec ?? totalRaceTimeSec;

  return {
    carIdx: ctx.carIdx,
    sessionId: ctx.sessionId,
    isSprint: ctx.isSprint,
    totalLaps,
    presetId,
    presetLabel,
    stints: stintResults,
    pitLaps,
    totalRaceTimeSec,
    baselineDeltaSec: totalRaceTimeSec - base,
    validation: {
      valid,
      dryCompoundRuleSatisfied,
      requiresTwoDryCompounds,
      distinctDryCompounds,
      duplicateSetIds,
      missingSetStints,
      belowCliffStints,
      warnings,
      errors,
    },
    curve,
  };
}

function makeDraftsFromSequence(
  compounds: TyreCompound[],
  pitLaps: number[],
  totalLaps: number,
  paces?: StrategyPacePlan[],
): StrategyStintDraft[] {
  const drafts: StrategyStintDraft[] = [];
  let start = 1;
  for (let i = 0; i < compounds.length; i++) {
    const end = i < pitLaps.length ? pitLaps[i] : totalLaps;
    drafts.push({
      startLap: start,
      endLap: end,
      compound: compounds[i],
      setId: null,
      startLifePct: 100,
      fresh: true,
      pace: paces?.[i] ?? 'BALANCED',
    });
    start = end + 1;
  }
  return drafts;
}

function isSequenceFeasible(
  compounds: TyreCompound[],
  inventory?: DriverTyreInventory | null,
): boolean {
  if (!inventory) return true;
  const need = new Map<TyreCompound, number>();
  for (const c of compounds) need.set(c, (need.get(c) ?? 0) + 1);
  const available = getAvailableSetsForPlanner(inventory);
  for (const [c, cnt] of need.entries()) {
    const have = available.filter((s) => s.compound === c).length;
    if (have < cnt) return false;
  }
  return true;
}

function optimizeOneStopSplit(
  ctx: StrategyPlannerContext,
  compounds: [TyreCompound, TyreCompound],
  paces: [StrategyPacePlan, StrategyPacePlan] = ['BALANCED', 'BALANCED'],
): ActiveRaceStrategyPlan {
  const total = Math.max(4, ctx.totalLaps);
  const minPit = Math.max(3, Math.floor(total * 0.2));
  const maxPit = Math.min(total - 3, Math.ceil(total * 0.78));
  let bestLap = Math.floor(total * 0.45);
  let bestPlan = evaluateStrategyPlan(
    ctx,
    makeDraftsFromSequence(compounds, [bestLap], total, paces),
  );

  // Coarse sweep (step 3)
  for (let lap = minPit; lap <= maxPit; lap += 3) {
    const cand = evaluateStrategyPlan(
      ctx,
      makeDraftsFromSequence(compounds, [lap], total, paces),
    );
    if (cand.totalRaceTimeSec < bestPlan.totalRaceTimeSec) {
      bestPlan = cand;
      bestLap = lap;
    }
  }
  // Fine sweep (±2)
  for (let lap = Math.max(minPit, bestLap - 2); lap <= Math.min(maxPit, bestLap + 2); lap++) {
    const cand = evaluateStrategyPlan(
      ctx,
      makeDraftsFromSequence(compounds, [lap], total, paces),
    );
    if (cand.totalRaceTimeSec < bestPlan.totalRaceTimeSec) {
      bestPlan = cand;
      bestLap = lap;
    }
  }
  return bestPlan;
}

function optimizeTwoStopSplit(
  ctx: StrategyPlannerContext,
  compounds: [TyreCompound, TyreCompound, TyreCompound],
  paces: [StrategyPacePlan, StrategyPacePlan, StrategyPacePlan] = [
    'BALANCED',
    'BALANCED',
    'BALANCED',
  ],
): ActiveRaceStrategyPlan {
  const total = Math.max(6, ctx.totalLaps);
  const minGap = Math.max(4, Math.floor(total * 0.16));
  const c1Min = Math.max(3, Math.floor(total * 0.16));
  const c1Max = Math.floor(total * 0.48);
  let bestLaps: [number, number] = [Math.floor(total * 0.3), Math.floor(total * 0.64)];
  let bestPlan = evaluateStrategyPlan(
    ctx,
    makeDraftsFromSequence(compounds, bestLaps, total, paces),
  );

  for (let p1 = c1Min; p1 <= c1Max; p1 += 4) {
    for (let p2 = p1 + minGap; p2 <= total - 4; p2 += 4) {
      const cand = evaluateStrategyPlan(
        ctx,
        makeDraftsFromSequence(compounds, [p1, p2], total, paces),
      );
      if (cand.totalRaceTimeSec < bestPlan.totalRaceTimeSec) {
        bestPlan = cand;
        bestLaps = [p1, p2];
      }
    }
  }
  // Fine local refinement (±2)
  for (let d1 = -2; d1 <= 2; d1 += 2) {
    for (let d2 = -2; d2 <= 2; d2 += 2) {
      const p1 = clamp(bestLaps[0] + d1, 3, total - 7);
      const p2 = clamp(bestLaps[1] + d2, p1 + 3, total - 3);
      const cand = evaluateStrategyPlan(
        ctx,
        makeDraftsFromSequence(compounds, [p1, p2], total, paces),
      );
      if (cand.totalRaceTimeSec < bestPlan.totalRaceTimeSec) {
        bestPlan = cand;
      }
    }
  }
  return bestPlan;
}

function buildWetCrossoverPreset(
  ctx: StrategyPlannerContext,
  crossovers: WeatherCrossoverMarker[],
  maxRainPct: number,
  total: number,
): ActiveRaceStrategyPlan | null {
  if (crossovers.length === 0 && maxRainPct <= 35) return null;

  const startBand = bandForWater(ctx.weatherByLap[0]?.waterDepthMm ?? 0);
  const bandToCompound = (b: 'DRY' | 'INTER' | 'WET', fallbackDry: TyreCompound): TyreCompound =>
    b === 'WET' ? 'WET' : b === 'INTER' ? 'INTER' : fallbackDry;

  const compounds: TyreCompound[] = [bandToCompound(startBand, 'MEDIUM')];
  const pitLaps: number[] = [];
  const paces: StrategyPacePlan[] = ['BALANCED'];

  if (crossovers.length > 0) {
    const trimmed = crossovers.slice(0, MAX_STRATEGY_STINTS - 1);
    for (let i = 0; i < trimmed.length; i++) {
      const m = trimmed[i];
      const pitLap = clamp(m.lap - 1, (pitLaps[pitLaps.length - 1] ?? 1) + 2, total - 2);
      if (pitLap <= (pitLaps[pitLaps.length - 1] ?? 1)) continue;
      pitLaps.push(pitLap);
      compounds.push(bandToCompound(m.to, i % 2 === 0 ? 'SOFT' : 'MEDIUM'));
      paces.push(m.to === 'DRY' ? 'PUSH' : 'BALANCED');
    }
  } else {
    // High rain risk (>35%) without strict crossover yet: build a Wet Hedge onto INTER at peak rain lap.
    let peakLap = Math.floor(total * 0.45);
    let peakRain = -1;
    for (const pt of ctx.weatherByLap) {
      if (pt.lap >= 3 && pt.lap <= total - 3 && pt.rainPct > peakRain) {
        peakRain = pt.rainPct;
        peakLap = pt.lap;
      }
    }
    const safeLap = clamp(peakLap, 3, total - 3);
    pitLaps.push(safeLap);
    compounds.push(peakRain >= 78 ? 'WET' : 'INTER');
    paces.push('BALANCED');
  }

  if (compounds.length === 1) return null;
  if (!isSequenceFeasible(compounds, ctx.inventory)) return null;

  return evaluateStrategyPlan(
    ctx,
    makeDraftsFromSequence(compounds, pitLaps, total, paces),
    'WET_CROSSOVER',
    'Wet Crossover',
  );
}

/** Deterministic 0..1 value from a string (FNV-1a), so plans never depend on `Math.random()`. */
export function hashUnit(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

const MAX_ENGINEER_LAP_ERROR = 6;
/** Radar chance from which a strategy is built around the rain. */
const LIKELY_RAIN_PCT = 60;
/** Beyond this, another number of stops is no longer worth offering. */
const MAX_ALT_STOP_DEFICIT_SEC = 40;

/** 0 = perfect read of the race, 1 = `strategyCalls` of 50 or lower. */
function engineerError(ctx: StrategyPlannerContext): number {
  return clamp((100 - (ctx.engineerRating ?? 100)) / 50, 0, 1);
}

const sequenceTag = (plan: ActiveRaceStrategyPlan) => plan.stints.map((s) => s.compound[0]).join('→');
const planKey = (plan: ActiveRaceStrategyPlan) =>
  plan.stints.map((s) => `${s.compound}@${s.endLap}:${s.pace}`).join('|');

function toDrafts(plan: ActiveRaceStrategyPlan): StrategyStintDraft[] {
  return plan.stints.map(({ startLap, endLap, compound, setId, startLifePct, fresh, pace }) => ({
    startLap,
    endLap,
    compound,
    setId,
    startLifePct,
    fresh,
    pace,
  }));
}

/** Moves every stop by `delta(stopIdx)` laps while keeping stints at least 3 laps long. */
function shiftPitLaps(
  drafts: StrategyStintDraft[],
  total: number,
  delta: (stopIdx: number) => number,
): StrategyStintDraft[] {
  const out = drafts.map((d) => ({ ...d }));
  for (let i = 0; i < out.length - 1; i++) {
    const min = out[i].startLap + 2;
    const max = total - 3 * (out.length - 1 - i);
    out[i].endLap = clamp(out[i].endLap + Math.round(delta(i)), min, Math.max(min, max));
    out[i + 1].startLap = out[i].endLap + 1;
  }
  return out;
}

/**
 * Builds the template list of one car (at least 5 whenever the tyre stock allows it):
 * - GP: Engineer Pick, Undercut, Long Overcut, Soft Attack, Hard Reverse, Extra Stop / One-Stop, + Wet Hedge.
 * - Wet start: the same crossover plan with early/late switches and attack/save pace.
 * - SPRINT: no-stop variations, no mandatory two-compound rule, + Wet Hedge.
 *
 * The driver shapes the templates (`aggression`, `smoothness`, `driverSeed`); the race engineer decides how
 * sharp they are: a weak one misjudges pit laps and may recommend a slower sequence. The times shown are real.
 */
export function generateStrategyPresets(ctx: StrategyPlannerContext): StrategyPresetOption[] {
  const total = Math.max(1, Math.floor(ctx.totalLaps));
  const crossovers = detectWeatherCrossovers(ctx.weatherByLap);
  const maxRainPct = ctx.weatherByLap.reduce((m, p) => Math.max(m, p.rainPct), 0);
  const startBand = bandForWater(ctx.weatherByLap[0]?.waterDepthMm ?? 0);
  const seed = ctx.driverSeed ?? `car${ctx.carIdx}`;
  const error = engineerError(ctx);
  const aggression = clamp(ctx.aggression ?? 0.6, 0, 1);
  const smooth = clamp(((ctx.smoothness ?? 80) - 60) / 40, 0, 1);

  const presets: StrategyPresetOption[] = [];
  const seen = new Set<string>();
  let baseTime: number | undefined;

  const add = (
    id: StrategyPresetId,
    label: string,
    drafts: StrategyStintDraft[],
    tag: (plan: ActiveRaceStrategyPlan) => string,
  ): boolean => {
    let plan = evaluateStrategyPlan(ctx, drafts, id, label, baseTime);
    if (plan.pitLaps.length > 0 && ctx.driverSeed) {
      const shifted = (delta: (stop: number) => number) =>
        evaluateStrategyPlan(ctx, shiftPitLaps(toDrafts(plan), total, delta), id, label, baseTime);
      const roll = (key: string, stop: number) => hashUnit(`${seed}:${key}:${stop}`) * 2 - 1;
      // The engineer misreads tyre life the same way in every template, so early stays early and late stays late.
      const misread = shifted((stop) => roll('misread', stop) * error * MAX_ENGINEER_LAP_ERROR);
      if (misread.validation.valid || !plan.validation.valid) plan = misread;
      // Same template, different driver: a lap of personal preference where it costs next to nothing.
      const personal = shifted((stop) => roll(id, stop) * 1.4);
      if (personal.validation.valid && personal.totalRaceTimeSec < plan.totalRaceTimeSec + 1) plan = personal;
    }
    if (presets.length > 0 && !plan.validation.valid && presets[0].plan.validation.valid) return false;
    const key = planKey(plan);
    if (seen.has(key)) return false;
    seen.add(key);
    baseTime ??= plan.totalRaceTimeSec;
    presets.push({ id, label, tagline: tag(plan), plan: { ...plan, baselineDeltaSec: plan.totalRaceTimeSec - baseTime } });
    return true;
  };
  /** Fastest legal variant of a template, so an "early stop" is the best early stop and not just any. */
  const bestOf = (variants: StrategyStintDraft[][]): StrategyStintDraft[] => {
    let best = variants[0];
    let bestTime = Infinity;
    for (const v of variants) {
      const plan = evaluateStrategyPlan(ctx, v);
      const time = plan.totalRaceTimeSec + (plan.validation.valid ? 0 : 1000);
      if (time < bestTime) {
        bestTime = time;
        best = v;
      }
    }
    return best;
  };
  const withPaces = (drafts: StrategyStintDraft[], paces: StrategyPacePlan[]) =>
    drafts.map((d, i) => ({ ...d, pace: paces[i] ?? 'BALANCED' }));
  const addWetHedge = () => {
    const wet = buildWetCrossoverPreset(ctx, crossovers, maxRainPct, total);
    if (wet) add('WET_CROSSOVER', 'Wet Hedge', toDrafts(wet), (p) => `${sequenceTag(p)} · Rain ${Math.round(maxRainPct)}%`);
  };

  if (ctx.isSprint) {
    const dry = startBand === 'DRY';
    const single = (c: TyreCompound, pace: StrategyPacePlan) => makeDraftsFromSequence([c], [], total, [pace]);
    const wetTyre: TyreCompound = startBand === 'WET' ? 'WET' : 'INTER';
    const main: TyreCompound = !dry ? wetTyre : isSequenceFeasible(['MEDIUM'], ctx.inventory) ? 'MEDIUM' : 'HARD';
    const fast: TyreCompound = !dry ? wetTyre : isSequenceFeasible(['SOFT'], ctx.inventory) ? 'SOFT' : main;
    const mainPlan = evaluateStrategyPlan(ctx, single(main, 'BALANCED'));
    const fastPlan = evaluateStrategyPlan(ctx, single(fast, 'BALANCED'));
    const fastHolds = fastPlan.validation.valid && fastPlan.stints[0].endLifePct >= TYRE_CLIFF_PCT;
    let pick = fastHolds && fastPlan.totalRaceTimeSec < mainPlan.totalRaceTimeSec ? fast : main;
    if (dry && hashUnit(`${seed}:pick`) < error * 0.6) pick = pick === fast ? main : fast;
    const other = pick === fast ? main : fast;

    add('SPRINT_NO_STOP', '0-Stop Sprint', single(pick, 'BALANCED'), () => `1× ${pick} · No pit`);
    add('AGGRESSIVE_UNDERCUT', 'Sprint Push', single(fast, 'PUSH'), () => `1× ${fast} · Attack pace`);
    add('LONG_OVERCUT', 'Tyre Saver', single(main, 'CONSERVE'), () => `1× ${main} · Conserve`);
    if (dry) {
      add('SOFT_ATTACK', 'Steady Attack', single(main, 'PUSH'), () => `1× ${main} · Attack pace`);
      add('ALT_STOPS', 'Other Tyre', single(other, 'BALANCED'), () => `1× ${other} · Balanced`);
      if (presets.length < 5 && isSequenceFeasible(['HARD'], ctx.inventory)) {
        add('HARD_REVERSE', 'Hard Runner', single('HARD', 'PUSH'), () => '1× HARD · Attack pace');
      }
    }
    if (!dry) {
      const otherWet: TyreCompound = main === 'WET' ? 'INTER' : 'WET';
      if (isSequenceFeasible([otherWet], ctx.inventory)) {
        add('ALT_STOPS', 'Other Tyre', single(otherWet, 'BALANCED'), () => `1× ${otherWet} · Balanced`);
      }
    }
    addWetHedge();
    return presets;
  }

  const wetPlan = startBand !== 'DRY' ? buildWetCrossoverPreset(ctx, crossovers, maxRainPct, total) : null;
  if (wetPlan) {
    const drafts = toDrafts(wetPlan);
    const withPace = (pace: StrategyPacePlan) => drafts.map((d) => ({ ...d, pace }));
    const boxTag = (p: ActiveRaceStrategyPlan) => `${sequenceTag(p)} · Box L${p.pitLaps[0] ?? '-'}`;
    add('OPTIMAL', 'Engineer Pick', drafts, boxTag);
    add('AGGRESSIVE_UNDERCUT', 'Early Switch', shiftPitLaps(drafts, total, () => -3), boxTag);
    add('LONG_OVERCUT', 'Late Switch', shiftPitLaps(drafts, total, () => 3), boxTag);
    add('SOFT_ATTACK', 'Wet Attack', withPace('PUSH'), (p) => `${sequenceTag(p)} · Attack pace`);
    add('ALT_STOPS', 'Tyre Saver', withPace('CONSERVE'), (p) => `${sequenceTag(p)} · Conserve`);
    return presets;
  }

  // Grand Prix: search valid 1-stop and 2-stop dry sequences feasible with real inventory.
  const oneStopSeqs: Array<[TyreCompound, TyreCompound]> = [
    ['SOFT', 'MEDIUM'],
    ['MEDIUM', 'HARD'],
    ['SOFT', 'HARD'],
    ['HARD', 'MEDIUM'],
    ['MEDIUM', 'SOFT'],
    ['HARD', 'SOFT'],
  ];
  const twoStopSeqs: Array<[TyreCompound, TyreCompound, TyreCompound]> = [
    ['SOFT', 'MEDIUM', 'SOFT'],
    ['SOFT', 'MEDIUM', 'MEDIUM'],
    ['MEDIUM', 'MEDIUM', 'HARD'],
    ['MEDIUM', 'SOFT', 'MEDIUM'],
    ['SOFT', 'HARD', 'SOFT'],
    ['MEDIUM', 'HARD', 'SOFT'],
    ['HARD', 'MEDIUM', 'SOFT'],
  ];
  const candidates: ActiveRaceStrategyPlan[] = [];
  for (const seq of oneStopSeqs) {
    if (isSequenceFeasible(seq, ctx.inventory)) candidates.push(optimizeOneStopSplit(ctx, seq));
  }
  for (const seq of twoStopSeqs) {
    if (isSequenceFeasible(seq, ctx.inventory)) candidates.push(optimizeTwoStopSplit(ctx, seq));
  }
  // Fallback if inventory is unusually depleted.
  if (candidates.length === 0) candidates.push(optimizeOneStopSplit(ctx, ['MEDIUM', 'HARD']));

  const validDry = candidates.filter((c) => c.validation.valid);
  const pool = validDry.length > 0 ? validDry : candidates;
  pool.sort((a, b) => a.totalRaceTimeSec - b.totalRaceTimeSec);

  // The recommendation: nearly equal sequences are settled by driver taste, a weak engineer also misreads the gap.
  const tasteSec = (p: ActiveRaceStrategyPlan) => {
    const start = p.stints[0].compound;
    const style = start === 'SOFT' ? (0.5 - aggression) * 3 : start === 'HARD' ? (aggression - 0.3) * 3 : 0;
    return style + hashUnit(`${seed}:taste:${sequenceTag(p)}`) * (1 + error * 14);
  };
  const pick = pool.reduce((best, p) =>
    p.totalRaceTimeSec + tasteSec(p) < best.totalRaceTimeSec + tasteSec(best) ? p : best,
  );
  const fastest = (match: (p: ActiveRaceStrategyPlan) => boolean) => pool.find((p) => p !== pick && match(p));

  // Rain that is likely and worth a wet tyre leads the list; the best dry plan stays as the bet against it.
  const stopsTag = (p: ActiveRaceStrategyPlan) => `${sequenceTag(p)} · ${p.pitLaps.length}-Stop`;
  const rainPlan = maxRainPct >= LIKELY_RAIN_PCT ? buildWetCrossoverPreset(ctx, crossovers, maxRainPct, total) : null;
  if (rainPlan && rainPlan.validation.valid && rainPlan.totalRaceTimeSec < pick.totalRaceTimeSec - 10) {
    add('OPTIMAL', 'Engineer Pick', toDrafts(rainPlan), (p) => `${sequenceTag(p)} · Rain ${Math.round(maxRainPct)}%`);
    add('WET_CROSSOVER', 'Dry Gamble', toDrafts(pick), stopsTag);
  } else {
    add('OPTIMAL', 'Engineer Pick', toDrafts(pick), stopsTag);
  }

  // Undercut: box early and attack around the stop. Aggressive drivers go earlier still.
  const base = toDrafts(pick);
  const early = -2 - Math.round(aggression * 2);
  add('AGGRESSIVE_UNDERCUT', 'Undercut', bestOf(
    [0, -1, -2].flatMap((later) => {
      const cut = shiftPitLaps(base, total, (i) => (i === 0 ? early : later));
      return [withPaces(cut, ['PUSH']), withPaces(cut, ['BALANCED', 'PUSH'])];
    }),
  ), (p) => `${sequenceTag(p)} · Early L${p.pitLaps[0] ?? '-'}`);

  // Overcut: nurse the first stint and stay out in clean air, further for smooth drivers.
  const late = 2 + Math.round(smooth * 2);
  add('LONG_OVERCUT', 'Long Overcut', bestOf(
    [0, 1, 2].flatMap((later) => {
      const long = shiftPitLaps(base, total, (i) => (i === 0 ? late : later));
      return [withPaces(long, ['CONSERVE']), withPaces(long, ['CONSERVE', 'PUSH'])];
    }),
  ), (p) => `${sequenceTag(p)} · Late L${p.pitLaps[0] ?? '-'}`);

  const soft = fastest((p) => p.stints[0].compound === 'SOFT');
  if (soft) {
    const drafts = toDrafts(soft);
    add('SOFT_ATTACK', 'Soft Attack', bestOf(
      [0, -2, -4].map((d) => withPaces(shiftPitLaps(drafts, total, (i) => (i === 0 ? d : 0)), ['PUSH'])),
    ), (p) => `${sequenceTag(p)} · Fast start`);
  }
  const reverse = fastest((p) => p.stints[0].compound === 'HARD');
  if (reverse) add('HARD_REVERSE', 'Hard Reverse', toDrafts(reverse), (p) => `${sequenceTag(p)} · Late charge`);

  // A different number of stops when that is still a real option, otherwise the next best sequence.
  const unused = (p: ActiveRaceStrategyPlan) => p !== soft && p !== reverse;
  const altStops = fastest((p) => unused(p) && p.stints.length !== pick.stints.length
    && p.totalRaceTimeSec < pick.totalRaceTimeSec + MAX_ALT_STOP_DEFICIT_SEC);
  const planB = altStops ?? fastest(unused);
  if (planB) {
    const label = !altStops ? 'Plan B' : altStops.stints.length > pick.stints.length ? 'Extra Stop' : 'One Stop Less';
    add('ALT_STOPS', label, toDrafts(planB), stopsTag);
  }
  if (!presets.some((p) => p.id === 'WET_CROSSOVER')) addWetHedge();
  return presets;
}

/** Detects double-stack pit conflicts between Car #1 and Car #2 (`|lap1 - lap2| <= 1`). */
export function detectDoubleStack(
  plan1: ActiveRaceStrategyPlan | null | undefined,
  plan2: ActiveRaceStrategyPlan | null | undefined,
): DoubleStackWarning {
  if (!plan1 || !plan2 || plan1.pitLaps.length === 0 || plan2.pitLaps.length === 0) {
    return { hasConflict: false, conflicts: [] };
  }
  const conflicts: DoubleStackConflict[] = [];
  for (const l1 of plan1.pitLaps) {
    for (const l2 of plan2.pitLaps) {
      const gap = Math.abs(l1 - l2);
      if (gap <= 1) {
        conflicts.push({
          car1Lap: l1,
          car2Lap: l2,
          gapLaps: gap,
          label: gap === 0 ? `DOUBLE STACK L${l1}` : `STACK RISK L${l1}/L${l2}`,
        });
      }
    }
  }
  return { hasConflict: conflicts.length > 0, conflicts };
}

/** Moves pit boundary `pitIndex` (between stint `pitIndex` and `pitIndex + 1`) to `targetLap`. */
export function movePitLap(
  drafts: StrategyStintDraft[],
  pitIndex: number,
  targetLap: number,
  totalLaps: number,
): StrategyStintDraft[] {
  if (pitIndex < 0 || pitIndex >= drafts.length - 1) return drafts;
  const out = drafts.map((d) => ({ ...d }));
  const minLap = out[pitIndex].startLap + 1;
  const maxLap = out[pitIndex + 1].endLap - 2;
  const clamped = clamp(Math.round(targetLap), minLap, Math.max(minLap, maxLap));
  out[pitIndex].endLap = clamped;
  out[pitIndex + 1].startLap = clamped + 1;
  return normalizeDraftRanges(out, totalLaps);
}

/** Cycles compound on a stint and re-binds an unused real set of that compound. */
export function cycleStintCompound(
  drafts: StrategyStintDraft[],
  stintIndex: number,
  inventory?: DriverTyreInventory | null,
): StrategyStintDraft[] {
  if (stintIndex < 0 || stintIndex >= drafts.length) return drafts;
  const out = drafts.map((d) => ({ ...d }));
  const curIdx = COMPOUND_CYCLE_ORDER.indexOf(out[stintIndex].compound);
  for (let off = 1; off <= COMPOUND_CYCLE_ORDER.length; off++) {
    const nextCmpd = COMPOUND_CYCLE_ORDER[(curIdx + off) % COMPOUND_CYCLE_ORDER.length];
    if (!inventory) {
      out[stintIndex].compound = nextCmpd;
      out[stintIndex].setId = null;
      return out;
    }
    const usedIds = new Set<string>();
    for (let i = 0; i < out.length; i++) {
      if (i !== stintIndex && out[i].setId) usedIds.add(out[i].setId!);
    }
    const match = findBestUnusedSet(inventory, nextCmpd, usedIds);
    if (match) {
      out[stintIndex].compound = nextCmpd;
      out[stintIndex].setId = match.id;
      out[stintIndex].startLifePct = match.lifePct;
      out[stintIndex].fresh = match.fresh;
      return out;
    }
  }
  return out;
}

/** Explicitly assigns a specific real TyreSet (`Fresh 100%` or `Scrubbed`) to a stint. */
export function selectStintSet(
  drafts: StrategyStintDraft[],
  stintIndex: number,
  setId: string,
  inventory: DriverTyreInventory | null | undefined,
): StrategyStintDraft[] {
  if (!inventory || stintIndex < 0 || stintIndex >= drafts.length) return drafts;
  const target = getAvailableSetsForPlanner(inventory).find((s) => s.id === setId);
  if (!target) return drafts;
  const usedElsewhere = drafts.some((d, i) => i !== stintIndex && d.setId === setId);
  if (usedElsewhere) return drafts;
  const out = drafts.map((d) => ({ ...d }));
  out[stintIndex] = {
    ...out[stintIndex],
    compound: target.compound,
    setId: target.id,
    startLifePct: target.lifePct,
    fresh: target.fresh,
  };
  return out;
}

/** Cycles Pace Plan (`PUSH` -> `BALANCED` -> `CONSERVE`) for a stint. */
export function cycleStintPace(
  drafts: StrategyStintDraft[],
  stintIndex: number,
): StrategyStintDraft[] {
  if (stintIndex < 0 || stintIndex >= drafts.length) return drafts;
  const out = drafts.map((d) => ({ ...d }));
  const curIdx = PACE_CYCLE_ORDER.indexOf(out[stintIndex].pace);
  out[stintIndex].pace = PACE_CYCLE_ORDER[(curIdx + 1) % PACE_CYCLE_ORDER.length];
  return out;
}

/** Splits the longest stint to add a new pit stop (max 3 stops / 4 stints). */
export function addPitStop(
  drafts: StrategyStintDraft[],
  totalLaps: number,
  inventory?: DriverTyreInventory | null,
): StrategyStintDraft[] {
  if (drafts.length >= MAX_STRATEGY_STINTS) return drafts;
  let longestIdx = 0;
  let longestLen = 0;
  for (let i = 0; i < drafts.length; i++) {
    const len = drafts[i].endLap - drafts[i].startLap + 1;
    if (len > longestLen) {
      longestLen = len;
      longestIdx = i;
    }
  }
  if (longestLen < 6) return drafts;
  const target = drafts[longestIdx];
  const splitLap = target.startLap + Math.floor(longestLen / 2) - 1;
  const usedIds = new Set<string>(drafts.map((d) => d.setId).filter((x): x is string => Boolean(x)));
  const preferredOrder: TyreCompound[] =
    target.compound === 'SOFT'
      ? ['MEDIUM', 'HARD', 'SOFT']
      : target.compound === 'MEDIUM'
        ? ['HARD', 'SOFT', 'MEDIUM']
        : ['MEDIUM', 'SOFT', 'HARD'];
  let pickedCompound: TyreCompound = preferredOrder[0];
  let pickedSet: TyreSet | null = null;
  if (inventory) {
    for (const c of preferredOrder) {
      const m = findBestUnusedSet(inventory, c, usedIds);
      if (m) {
        pickedCompound = c;
        pickedSet = m;
        break;
      }
    }
  }
  const out = drafts.map((d) => ({ ...d }));
  const newStint: StrategyStintDraft = {
    startLap: splitLap + 1,
    endLap: target.endLap,
    compound: pickedCompound,
    setId: pickedSet?.id ?? null,
    startLifePct: pickedSet?.lifePct ?? 100,
    fresh: pickedSet?.fresh ?? true,
    pace: 'BALANCED',
  };
  out[longestIdx].endLap = splitLap;
  out.splice(longestIdx + 1, 0, newStint);
  return normalizeDraftRanges(out, totalLaps);
}

/** Removes the last pit stop (merges final two stints), down to 0 stops. */
export function removePitStop(
  drafts: StrategyStintDraft[],
  totalLaps: number,
): StrategyStintDraft[] {
  if (drafts.length <= 1) return drafts;
  const out = drafts.map((d) => ({ ...d }));
  const last = out.pop()!;
  out[out.length - 1].endLap = last.endLap;
  return normalizeDraftRanges(out, totalLaps);
}

/** Fixes invalid drafts (e.g. single-compound dry GP or missing sets) by switching to the first valid preset. */
export function autoFixStrategyDrafts(ctx: StrategyPlannerContext): StrategyStintDraft[] {
  const presets = generateStrategyPresets(ctx);
  const best = presets.find((p) => p.plan.validation.valid) ?? presets[0];
  return best.plan.stints.map((s) => ({
    startLap: s.startLap,
    endLap: s.endLap,
    compound: s.compound,
    setId: s.setId,
    startLifePct: s.startLifePct,
    fresh: s.fresh,
    pace: s.pace,
  }));
}
