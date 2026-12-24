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
import { createF1Physics, type CarPhysicsInput } from './f1Physics';
import { computeCorrelationRiskPct, getCarPuWearPct, revealCorrelationAtFp1 } from './carDevelopment';
import { getDaysUntilRace, type CareerStateV2 } from './careerState';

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
const PIT_LOSS_SEC = 21.5;
const MIN_TYRE_LIFE = 2;
/** Peluang crash per lap per mobil (deterministik per seed). */
const CRASH_CHANCE_PER_LAP = 0.0012;
const MAX_PIT_STOPS = 3;

// ===== Public types =====
export type FastSimMode = 'SESSION' | 'QUALI_FULL' | 'RACE' | 'REMAINDER';

export interface FastSimCar {
  /** Index mobil di `drivers[]` — HARUS sama dengan index array (dipakai store practice 0/1). */
  carIdx: number;
  active: boolean;
  isPlayer: boolean;
  teamShort: string;
  code: string;
  /** personality.skill (0..1). */
  skill: number;
  paceMode: PaceMode;
  fuelMode: FuelMode;
  /** weekend.getSetupPaceBonusFactor(carIdx). */
  setupPaceBonusFactor: number;
  /** gameMenu.getRdPaceBonusFactor(carIdx). */
  rdPaceBonusFactor: number;
  /** Multiplier tambahan (AI sandbagging pre-season, dsb). */
  paceScale?: number;
  carPerf?: CarPerformanceProfile;
  puWearPct: number;
  tyre: TyreCompound;
  tyreLife: number;
  confidenceScore?: number;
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
  /** Durasi sesi timed (FP/Q). 0 untuk race. */
  durationSec: number;
  /** Jumlah lap race (diabaikan untuk timed session). */
  raceLaps: number;
  /** Aturan wajib 2 compound kering (Grand Prix, bukan Sprint). */
  requireTwoCompounds: boolean;
  waterDepthMm: number;
  trackTempC: number;
  cars: FastSimCar[];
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
}

export interface FastSimResult {
  kind: 'PRACTICE' | 'QUALIFYING' | 'RACE';
  sessionId: WeekendSessionId;
  seed: string;
  entries: FastSimEntry[];
  fastestCarIdx: number;
  fastestLapSec: number;
  elapsedMs: number;
}

// ===== Core headless engine =====
const DRY_COMPOUNDS: TyreCompound[] = ['SOFT', 'MEDIUM', 'HARD'];
const isDryCompound = (c: TyreCompound) => DRY_COMPOUNDS.includes(c);

/** Compound kering berikutnya: utamakan compound yang belum dipakai (aturan 2 compound kering FIA). */
function nextDryCompound(current: TyreCompound, used: TyreCompound[]): TyreCompound {
  const order: TyreCompound[] = ['MEDIUM', 'HARD', 'SOFT'];
  const fresh = order.find((c) => !used.includes(c) && c !== current);
  if (fresh) return fresh;
  return order.find((c) => c !== current) ?? current;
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
  const physics = createF1Physics(n, trackLen);
  physics.reset();
  const isRace = req.kind === 'RACE';
  const isWet = req.waterDepthMm >= 0.55;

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
  const tyreLife = new Float64Array(n);
  const compound: TyreCompound[] = [];
  const usedCompounds: TyreCompound[][] = [];

  for (let i = 0; i < n; i++) {
    const c = cars[i];
    tyreLife[i] = clamp(c.tyreLife, 0, 100);
    compound.push(c.tyre);
    usedCompounds.push([c.tyre]);
    const target = Math.max(0, Math.floor(req.raceLaps) - (req.lapsDone?.[i] ?? 0));
    lapLimit[i] = isRace ? target : 0;
    if (isRace && target <= 0) finished[i] = 1;
  }

  const duration = isRace ? 0 : Math.max(30, req.durationSec);
  const maxSimTime = isRace ? Math.max(300, (Math.max(1, Math.floor(req.raceLaps)) + 4) * refLap * 1.85) : duration;

  const onLapComplete = (i: number, lapTime: number) => {
    const c = cars[i];
    lapsRun[i]++;
    lastLap[i] = lapTime;
    lapSum[i] += lapTime;
    lapCount[i]++;
    if (lapTime < bestLap[i]) bestLap[i] = lapTime;
    if (!isRace) return;
    // Insiden (deterministik per seed+mobil+lap) → DNF.
    if (seededUnit(`${req.seed}:crash:${c.carIdx}:${lapsRun[i]}`) < CRASH_CHANCE_PER_LAP) {
      crashed[i] = 1;
      speedNow[i] = 0;
      return;
    }
    const mustUseSecondCompound =
      req.requireTwoCompounds &&
      pitStops[i] === 0 &&
      !isWet &&
      isDryCompound(compound[i]) &&
      usedCompounds[i].length < 2 &&
      lapsRun[i] >= Math.max(1, Math.floor(lapLimit[i] * 0.55));
    const wornOut = tyreLife[i] <= pitThresholdFor(compound[i]);
    if (pitStops[i] < MAX_PIT_STOPS && (wornOut || mustUseSecondCompound) && lapsRun[i] < lapLimit[i]) {
      pitStops[i]++;
      pitTimer[i] = PIT_LOSS_SEC + 1.5 + seededUnit(`${req.seed}:pit:${c.carIdx}:${lapsRun[i]}`) * 1.6;
      const next = isWet ? compound[i] : nextDryCompound(compound[i], usedCompounds[i]);
      compound[i] = next;
      tyreLife[i] = 100;
      usedCompounds[i].push(next);
    }
    if (lapsRun[i] >= lapLimit[i]) finished[i] = 1;
  };

  let clock = 0;
  while (clock < maxSimTime) {
    const dt = Math.min(SIM_DT_SEC, maxSimTime - clock);
    const inputs: CarPhysicsInput[] = [];
    for (let i = 0; i < n; i++) {
      const c = cars[i];
      const running = c.active && !c.dnf && !crashed[i] && !finished[i];
      const tFrac = (((lapDist[i] / trackLen) % 1) + 1) % 1;
      const baseKmh = baseKmhAt(tFrac);
      inputs.push({
        confidenceScore: isRace ? c.confidenceScore : undefined,
        t: tFrac,
        lane: 0.5,
        idealLane: 0.5,
        speedKmh: running ? speedNow[i] : 0,
        accelMs2: running ? accelNow[i] : 0,
        cornerW: clamp((285 - baseKmh) / 150, 0, 1),
        tyre: compound[i],
        tyreLife: tyreLife[i],
        paceMode: c.paceMode,
        fuelMode: c.fuelMode,
        inPit: pitTimer[i] > 0,
        flag: 'GREEN',
        waterDepthMm: req.waterDepthMm,
        trackTempC: req.trackTempC,
        wetSpeedMult: c.wetSpeedMult,
        wetWearMult: c.wetWearMult,
        wetTempBias: c.wetTempBias,
        damage: c.damage,
        dnf: !running,
        carPerf: c.carPerf,
        puWearPct: c.puWearPct,
        isPlayer: c.isPlayer,
      });
    }
    physics.step(dt, inputs);


    for (let i = 0; i < n; i++) {
      const c = cars[i];
      if (!c.active || c.dnf || crashed[i] || finished[i]) {
        speedNow[i] = 0;
        accelNow[i] = 0;
        continue;
      }
      const snap = physics.getCar(i);
      // Model kecepatan identik dengan loop 3D `src/main.ts` (tanpa aero/ERS boost garis lurus).
      const skillFactor = 1 + (c.skill - 0.85) * 0.046;
      const paceFactor = c.paceMode === 'PUSH' ? 1.014 : c.paceMode === 'CONSERVE' ? 0.986 : 1.0;
      const speedScale =
        skillFactor * paceFactor * (c.paceScale ?? 1) * c.rdPaceBonusFactor * c.setupPaceBonusFactor * snap.speedMultiplier;
      const tFrac = (((lapDist[i] / trackLen) % 1) + 1) % 1;
      const kmh = pitTimer[i] > 0 ? 0 : Math.min(342, baseKmhAt(tFrac) * speedScale + snap.slipstreamKmh);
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
        } else {
          lapDist[i] += ds;
          // Keausan ban: rumus identik dengan loop 3D `src/main.ts` (baseWearPerSec × circuitWearScale × pace × fizik).
          const paceWear = c.paceMode === 'PUSH' ? 1.38 : c.paceMode === 'STANDARD' ? 1.0 : 0.7;
          const circuitWearScale = (97.5 / refLap) * (1 + (80 - (c.smoothness ?? 80)) * 0.002);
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
        if (cars[i].active && !cars[i].dnf && !crashed[i] && !finished[i]) {
          allDone = false;
          break;
        }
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
export function loadPreSeasonTestingState(seasonYear: number): PreSeasonTestingState {
  const fallback = createPreSeasonTestingState(seasonYear);
  if (!hasLocalStorage()) return fallback;
  try {
    const raw = localStorage.getItem(PRE_SEASON_TESTING_STORAGE_KEY);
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

export function savePreSeasonTestingState(next: PreSeasonTestingState): void {
  if (!hasLocalStorage()) return;
  try {
    localStorage.setItem(PRE_SEASON_TESTING_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* storage penuh / mode privat → state tetap hidup di memori pemanggil */
  }
}

/** Toggle ON/OFF Pre-Season Testing (New Career Wizard & Hub Settings). */
export function setPreSeasonTestingEnabled(seasonYear: number, enabled: boolean): PreSeasonTestingState {
  const st = loadPreSeasonTestingState(seasonYear);
  st.enabled = enabled;
  st.lastNote = enabled
    ? `Pre-Season Testing ${seasonYear} ON · 3 hari Bahrain (H-3 s/d H-1 sebelum GP pembuka).`
    : `Pre-Season Testing ${seasonYear} OFF · tidak ada sesi tes pramusim.`;
  savePreSeasonTestingState(st);
  return st;
}

/** Ronde pembuka musim: 2026 memulai karir di Bahrain (R4), musim hasil rollover mulai dari R1. */
export function seasonOpeningRound(seasonYear: number): number {
  return seasonYear === 2026 ? 4 : 1;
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
export function preSeasonTestDay(state: CareerStateV2): PreSeasonDayStatus | null {
  const st = loadPreSeasonTestingState(state.seasonYear);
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
): PreSeasonTestOutcome {
  const meta = PRE_SEASON_PROGRAMS.find((p) => p.id === program) ?? PRE_SEASON_PROGRAMS[0];
  const dayInfo = preSeasonTestDay(state);
  if (!dayInfo) {
    return { ok: false, day: 0, program, message: 'Pre-Season Testing window tidak aktif (toggle OFF atau di luar H-3 s.d. H-1 GP pembuka).', familiarityBonusPct: 0 };
  }
  const st = loadPreSeasonTestingState(state.seasonYear);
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
  savePreSeasonTestingState(st);
  return { ok: true, day: dayInfo.day, program, message, familiarityBonusPct: st.familiarityBonusPct };
}

/** Ringkasan singkat state tes pramusim untuk UI Hub. */
export function preSeasonTestingSummary(seasonYear: number): string {
  const st = loadPreSeasonTestingState(seasonYear);
  if (!st.enabled) return 'OFF';
  const done = st.days.filter((d) => d.done).length;
  return `ON · ${done}/${PRE_SEASON_TESTING_DAYS} hari · familiarity +${st.familiarityBonusPct}%`;
}

