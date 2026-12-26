import {
  PART_TYPES,
  PART_TYPE_META,
  PU_COMPONENT_LABELS,
  PU_COMPONENT_TYPES,
  wearFacility,
  PU_EXTRA_COST_M,
  RD_FOCUS_SUB_ATTRIBUTES,
  addDaysIso,
  addInboxEmail,
  clampNum,
  daysBetweenIso,
  getCarWeightKg,
  getCarWeightPenaltySecPerLap,
  getDaysUntilRace,
  getTrcExtraRdSlots,
  getTrcSuspensionCapRating,
  getUpcomingRaceRounds,
  normalizeWeightProgram,
  partRatingToMultiplier,
  recordExpenditure,
  staffMoraleMultiplier,
  syncCarWeightPhysicsFromState,
  BARE_CARBON_SPONSOR_TRUST_COST,
  CAR_WEIGHT_BUILD_META,
  type CarWeightBuildChoice,
  type CareerStateV2,
  type CorrelationIssue,
  type ManufacturingOrder,
  type MfgSpeed,
  type PartType,
  type PuComponentType,
  type RdDriverFeedbackEntry,
  type RdFocusMode,
  type RdIntensity,
  type RdMode,
  type RdProject,
  type UpcomingRoundBrief,
} from './careerState';
import { getRound } from '../config/calendar2026';
import { getCarEngineerById, type CarEngineerDbEntry } from '../data/engineersDatabase';
import { getSponsorById } from '../data/sponsorsDatabase';
import type { CarPerformanceProfile } from '../types';

// ===== Public request / result types =====
export interface RdProjectRequest {
  partType: PartType;
  mode: RdMode;
  wtRuns: number;
  cfdRuns: number;
  engineersAllocated: number;
  intensity: RdIntensity;
  /** TASK-06: MANUAL = slider pemain; AUTO_ENGINEER = TD/HoA pilih rasio optimal. Default MANUAL netral. */
  focusMode?: RdFocusMode;
  /** TASK-06: bobot fokus manual per sub-atribut (0..100), dinormalisasi menjadi share. */
  focus?: Record<string, number>;
}

export interface RdProjectPreview {
  costUsd: number;
  totalDays: number;
  perfGain: number;
  /** TASK-06: ETA tanggal selesai proyek (currentDateIso + totalDays, ISO yyyy-mm-dd). */
  etaIso: string;
  /** TASK-06: porsi fokus sub-atribut final (setelah auto-delegate bila AUTO_ENGINEER). */
  focusShares: Record<string, number>;
  /** TASK-06: faktor kesesuaian fokus terhadap kebutuhan sirkuit mendatang (persen, mis. +3.2). */
  focusFitPct: number;
  /** TASK-08: risiko Correlation Mismatch (%) — terbongkar di FP1 bila roll seeded < angka ini. */
  correlationRiskPct: number;
  /** Gain yang tersisa (%) karena mobil sudah dekat/di atas rival terbaik; 100 = penuh. */
  frontRunnerGainPct: number;
}

export interface StartRdResult {
  ok: boolean;
  message: string;
  project?: RdProject;
}

export interface OrderMfgResult {
  ok: boolean;
  message: string;
  order?: ManufacturingOrder;
}

export interface SimpleResult {
  ok: boolean;
  message: string;
}

export interface PostRaceDamageInput {
  frontWing: number;
  floor: number;
  sidepods: number;
  rearWing: number;
  suspension: number;
  powerUnit: number;
  dnf: boolean;
}

export interface PostRaceDamageResult {
  destroyed: string[];
  fallbacks: string[];
  emergencyNeeded: string[];
}

export type PuSessionKind = 'PRACTICE' | 'QUALIFYING' | 'SPRINT' | 'RACE';

export interface PuWearResult {
  events: string[];
  lowCondition: boolean;
}

export interface BuyExtraPuResult {
  ok: boolean;
  message: string;
  gridPenaltyPlaces: number;
}

// ===== Internal tuning constants =====
const RD_INTENSITY: Record<RdIntensity, { costMult: number; daysMult: number }> = {
  NORMAL: { costMult: 1, daysMult: 1 },
  INTENSE: { costMult: 1.4, daysMult: 0.75 },
  RUSHED: { costMult: 1.8, daysMult: 0.55 },
};

// ===== TASK-06: durasi per jenis part, pool engineer pabrik, fokus sub-atribut =====
export const RD_MAX_ENGINEERS_PER_PROJECT = 4;
export const RD_ENGINEER_POOL_BASE = 4;

/** Rentang durasi final per jenis part (hari) — TASK-06. */
export const RD_PART_DURATION_RANGE: Record<PartType, { minDays: number; maxDays: number }> = {
  FRONT_WING: { minDays: 18, maxDays: 24 },
  REAR_WING: { minDays: 18, maxDays: 24 },
  SIDEPODS: { minDays: 24, maxDays: 32 },
  SUSPENSION: { minDays: 24, maxDays: 32 },
  UNDERFLOOR: { minDays: 30, maxDays: 40 },
  CHASSIS: { minDays: 38, maxDays: 48 },
};

/** Label atribut profil mobil untuk teks analisis/feedback. */
export const RD_PROFILE_ATTR_LABELS: Record<keyof CarPerformanceProfile, string> = {
  lowSpeedCorner: 'Low-Speed Corner',
  highSpeedDownforce: 'High-Speed Downforce',
  straightTopSpeed: 'Straight Top Speed',
  dirtyAirTolerance: 'Dirty Air Tolerance',
  coolingEfficiency: 'Cooling Efficiency',
  tyrePreservation: 'Tyre Preservation',
};

/** Kutipan feedback pembalap untuk tiap kelemahan mobil (atribut profil). */
const RD_WEAKNESS_QUOTES: Record<keyof CarPerformanceProfile, string> = {
  lowSpeedCorner: 'Mobil kehilangan traksi keluar tikungan lambat — rear terasa ringan saat mengaplikasikan gas.',
  highSpeedDownforce: 'Kurang bite di tikungan cepat; mobil terasa mengambang saat kecepatan tinggi.',
  straightTopSpeed: 'Kecepatan puncak kurang di lintasan lurus panjang — drag terasa terlalu besar.',
  dirtyAirTolerance: 'Begitu mengikuti mobil lain (dirty air), keseimbangan mobil langsung hilang.',
  coolingEfficiency: 'Suhu Power Unit & brake memanas di stint panjang — butuh efisiensi pendinginan lebih baik.',
  tyrePreservation: 'Ban belakang degradasi terlalu cepat; sulit menjaga pace di stint race.',
};

/** Kandidat part yang bisa diperbaiki untuk tiap atribut profil. */
const RD_ATTR_CANDIDATE_PARTS: Record<keyof CarPerformanceProfile, PartType[]> = {
  lowSpeedCorner: ['FRONT_WING', 'SUSPENSION', 'CHASSIS'],
  highSpeedDownforce: ['UNDERFLOOR', 'REAR_WING', 'CHASSIS'],
  straightTopSpeed: ['REAR_WING', 'SIDEPODS', 'CHASSIS'],
  dirtyAirTolerance: ['UNDERFLOOR', 'FRONT_WING'],
  coolingEfficiency: ['SIDEPODS'],
  tyrePreservation: ['SUSPENSION', 'SIDEPODS'],
};

const PROFILE_ATTRS: (keyof CarPerformanceProfile)[] = [
  'lowSpeedCorner',
  'highSpeedDownforce',
  'straightTopSpeed',
  'dirtyAirTolerance',
  'coolingEfficiency',
  'tyrePreservation',
];

const MFG_SPEED: Record<MfgSpeed, { costMult: number; days: number }> = {
  NORMAL: { costMult: 1, days: 14 },
  RUSH: { costMult: 1.6, days: 7 },
  EMERGENCY: { costMult: 3.0, days: 0 },
};

const PU_SESSION_WEAR: Record<PuSessionKind, [number, number]> = {
  PRACTICE: [1, 3],
  QUALIFYING: [1, 3],
  SPRINT: [3, 4],
  RACE: [5, 7],
};

const DAMAGE_THRESHOLD = 35;

/** TASK-04: diskon unit manufaktur untuk kit gearbox/suspension pabrikan saat Customer TRC (%). */
export const TRC_SUSPENSION_KIT_DISCOUNT_PCT = 25;

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededUnit(seed: string): number {
  return (hashStr(seed) % 10000) / 10000;
}

function round4(v: number): number {
  return Number(v.toFixed(4));
}

function getActiveCarEngineers(state: CareerStateV2): CarEngineerDbEntry[] {
  const ids = [
    state.carEngineers?.TECHNICAL_DIRECTOR,
    state.carEngineers?.HEAD_OF_AERO,
    state.carEngineers?.CHIEF_DESIGNER,
  ];
  const out: CarEngineerDbEntry[] = [];
  for (const id of ids) {
    const eng = getCarEngineerById(id);
    if (eng) out.push(eng);
  }
  return out;
}

function getAverageEngineerRating(
  state: CareerStateV2,
  key: keyof CarEngineerDbEntry['ratings'],
): number {
  const engs = getActiveCarEngineers(state);
  if (engs.length === 0) return 75;
  return engs.reduce((sum, e) => sum + e.ratings[key], 0) / engs.length;
}

function getRdSpecialistKey(part: PartType): keyof CarEngineerDbEntry['ratings'] {
  switch (part) {
    case 'SIDEPODS':
      return 'cooling';
    case 'SUSPENSION':
      return 'suspension';
    case 'CHASSIS':
      return 'chassis';
    default:
      return 'aero';
  }
}

function specialistRating(state: CareerStateV2, role: 'HEAD_OF_AERO' | 'CHIEF_DESIGNER' | 'TECHNICAL_DIRECTOR',
  skill: keyof CarEngineerDbEntry['ratings']): number {
  return getCarEngineerById(state.carEngineers[role])?.ratings[skill] ?? 0;
}

function designMultiplier(state: CareerStateV2, part: PartType) {
  const key = getRdSpecialistKey(part);
  const rating = specialistRating(state, key === 'aero' ? 'HEAD_OF_AERO' : 'CHIEF_DESIGNER', key);
  return 1 + clampNum((rating - 75) * .009, -.18, .18);
}

function nextDesignVersion(state: CareerStateV2, part: PartType): number {
  let version = 1;
  for (const bp of state.partBlueprints) {
    if (bp.partType === part && bp.season === state.seasonYear) version = Math.max(version, bp.specVersion);
  }
  for (const project of state.activeRdProjects) {
    if (project.mode !== 'RESEARCH' && project.partType === part && project.season === state.seasonYear)
      version = Math.max(version, project.targetSpecVersion);
  }
  return version + 1;
}

function getTechnicalSponsorPerk(
  state: CareerStateV2,
): { mfgDiscountPct?: number; rdSpeedPct?: number } | undefined {
  const active = state.activeSponsors?.find((s) => s.tier === 'TECHNICAL');
  if (!active) return undefined;
  return getSponsorById(active.sponsorId)?.techPerk;
}

// ===== Technical sponsor & engineer derived helpers =====
/**
 * Manufacturing discount in percent (0..40), combining sponsor and Chief Designer.
 */
export function getMfgDiscountPct(state: CareerStateV2): number {
  const perkPct = getTechnicalSponsorPerk(state)?.mfgDiscountPct ?? 0;
  return clampNum(perkPct + specialistRating(state, 'CHIEF_DESIGNER', 'manufacturing') * .18, 0, 40);
}

/** R&D duration speed-up in percent from the TECHNICAL sponsor techPerk. */
export function getRdSpeedBonusPct(state: CareerStateV2): number {
  return clampNum(getTechnicalSponsorPerk(state)?.rdSpeedPct ?? 0, 0, 50);
}

/** Base stationary pit-stop time (seconds) driven by the Pit Crew facility level & condition. */
export function getPitCrewBaseSec(state: CareerStateV2): number {
  const fac = state.facilities?.pitCrew;
  const lvl = fac?.lvl ?? 3;
  const cond = fac?.cond ?? 100;
  return clampNum(2.41 - 0.07 * lvl + (cond < 50 ? 0.08 : 0), 1.85, 2.75);
}

// ===== TASK-04: Customer TRC helpers (plafon suspensi + slot R&D) =====
/** Rating SUSPENSION tertinggi yang sudah dimiliki tim (seluruh blueprint musim berjalan). */
function maxSuspensionBlueprintRating(state: CareerStateV2): number {
  let max = 0;
  for (const bp of state.partBlueprints) {
    if (bp.partType === 'SUSPENSION') max = Math.max(max, bp.perfRating);
  }
  return max > 0 ? max : 50;
}

/**
 * Sisa ruang pengembangan part SUSPENSION sebelum menyentuh plafon paket Customer TRC
 * (performa suspensi/gearbox terkunci maksimal setara tim pemasok induk).
 * `null` = Full Works (tanpa plafon).
 */
export function getTrcSuspensionHeadroom(state: CareerStateV2): number | null {
  const cap = getTrcSuspensionCapRating(state);
  if (cap === null) return null;
  return round4(Math.max(0, cap - maxSuspensionBlueprintRating(state)));
}

/** Diskon kit gearbox/suspension pabrikan (%) saat Customer TRC — unit dibeli jadi, bukan produksi mandiri. */
export function getTrcSuspensionDiscountPct(state: CareerStateV2): number {
  return getTrcSuspensionCapRating(state) === null ? 0 : TRC_SUSPENSION_KIT_DISCOUNT_PCT;
}

/** Slot proyek R&D aktif maksimum: level Design Centre + slot ekstra Customer TRC (TASK-04). */
export function getMaxRdSlots(state: CareerStateV2): number {
  return Math.max(1, state.facilities?.designCentre?.lvl ?? 1) + getTrcExtraRdSlots(state);
}

// ===== TASK-06: Pool engineer pabrik (Design + Research berbagi pool yang sama) =====
/** Ukuran pool engineer pabrik: basis 4 + level Design Centre (default Lvl 3 → 7 engineer). */
export function getEngineerPoolSize(state: CareerStateV2): number {
  const dcLvl = Math.max(1, state.facilities?.designCentre?.lvl ?? 1);
  return RD_ENGINEER_POOL_BASE + dcLvl;
}

/** Total engineer yang sedang dikerahkan ke seluruh proyek R&D aktif (Design + Research). */
export function getEngineersBusy(state: CareerStateV2): number {
  return state.activeRdProjects.reduce((sum, p) => sum + Math.max(0, Math.round(p.engineersAllocated || 0)), 0);
}

/** Sisa engineer pool yang bisa dialokasikan ke proyek baru. */
export function getEngineersRemaining(state: CareerStateV2): number {
  return Math.max(0, getEngineerPoolSize(state) - getEngineersBusy(state));
}

/** Batas engineer per proyek (1..4 dan tidak melebihi ukuran pool). */
export function getMaxEngineersPerProject(state: CareerStateV2): number {
  return Math.max(1, Math.min(RD_MAX_ENGINEERS_PER_PROJECT, getEngineerPoolSize(state)));
}

export interface RdPoolUsage {
  poolSize: number;
  designEngineers: number;
  researchEngineers: number;
  busyEngineers: number;
  idleEngineers: number;
}

/** Pembagian pemakaian pool engineer: proyek Design (musim ini) vs Research (musim depan). */
export function getRdPoolUsage(state: CareerStateV2): RdPoolUsage {
  let designEngineers = 0;
  let researchEngineers = 0;
  for (const p of state.activeRdProjects) {
    const n = Math.max(0, Math.round(p.engineersAllocated || 0));
    if (p.mode === 'RESEARCH') researchEngineers += n;
    else designEngineers += n;
  }
  const poolSize = getEngineerPoolSize(state);
  const busyEngineers = designEngineers + researchEngineers;
  return {
    poolSize,
    designEngineers,
    researchEngineers,
    busyEngineers,
    idleEngineers: Math.max(0, poolSize - busyEngineers),
  };
}

// ===== TASK-06: Fokus sub-atribut (Manual Sliders vs Auto-Delegate) =====
/** Normalisasi bobot fokus mentah → share 0..1 per sub-atribut (total = 1). */
export function getRdFocusShares(
  partType: PartType,
  rawFocus: Record<string, number> | null | undefined,
): Record<string, number> {
  const subs = RD_FOCUS_SUB_ATTRIBUTES[partType];
  const n = subs.length;
  const weights = subs.map((s) => {
    const v = Number(rawFocus?.[s.key]);
    return Number.isFinite(v) && v > 0 ? v : 0;
  });
  const sum = weights.reduce((a, b) => a + b, 0);
  const shares: Record<string, number> = {};
  if (sum <= 0) {
    for (const s of subs) shares[s.key] = round4(1 / n);
    return shares;
  }
  let acc = 0;
  subs.forEach((s, i) => {
    if (i === n - 1) {
      shares[s.key] = round4(Math.max(0, 1 - acc));
    } else {
      const v = round4(weights[i] / sum);
      shares[s.key] = v;
      acc += v;
    }
  });
  return shares;
}

/** Estimasi demand sirkuit per atribut profil dari trait lintasan (panjang, lap, sprint, street). */
function circuitDemand(
  trackLengthM: number,
  laps: number,
  isSprint: boolean,
  circuitName: string,
): Record<keyof CarPerformanceProfile, number> {
  const street = circuitName.toLowerCase().includes('street');
  const top = trackLengthM >= 5600 ? 1 : trackLengthM >= 5000 ? 0.75 : 0.5;
  const low = street ? 1 : trackLengthM <= 4600 ? 0.95 : trackLengthM <= 5200 ? 0.7 : 0.5;
  const highDf = trackLengthM >= 4600 && trackLengthM <= 5800 ? 0.9 : 0.65;
  const dirty = isSprint ? 0.85 : trackLengthM >= 5200 ? 0.75 : 0.6;
  const cooling = laps >= 62 ? 0.95 : laps >= 57 ? 0.75 : 0.6;
  const tyre = clampNum((laps >= 62 ? 1 : laps >= 57 ? 0.8 : 0.6) + (isSprint ? 0.15 : 0), 0, 1);
  return {
    lowSpeedCorner: low,
    highSpeedDownforce: highDf,
    straightTopSpeed: top,
    dirtyAirTolerance: dirty,
    coolingEfficiency: cooling,
    tyrePreservation: tyre,
  };
}

function emptyDemand(): Record<keyof CarPerformanceProfile, number> {
  return {
    lowSpeedCorner: 0,
    highSpeedDownforce: 0,
    straightTopSpeed: 0,
    dirtyAirTolerance: 0,
    coolingEfficiency: 0,
    tyrePreservation: 0,
  };
}

/**
 * TASK-06: agregasi demand 3–4 ronde kalender mendatang (bobot ronde terdekat 4/3/2/1) +
 * 20% bobot kelemahan mobil pemain saat ini (atribut profil terendah).
 */
function upcomingDemandWeights(state: CareerStateV2): {
  rounds: UpcomingRoundBrief[];
  demand: Record<keyof CarPerformanceProfile, number>;
} {
  const rounds = getUpcomingRaceRounds(state, 4);
  const demand = emptyDemand();
  if (rounds.length === 0) {
    for (const attr of PROFILE_ATTRS) demand[attr] = 0.6;
    return { rounds, demand };
  }
  const weights = [4, 3, 2, 1];
  let totalW = 0;
  rounds.forEach((r, i) => {
    const w = weights[Math.min(i, weights.length - 1)];
    // TASK-08: demand heuristik digabung profil teknis sirkuit tsb (LOW_DRAG/HIGH_DF/THERMAL/dst).
    const d = demandForRound(r);
    for (const attr of PROFILE_ATTRS) demand[attr] += d[attr] * w;
    totalW += w;
  });
  const norm = emptyDemand();
  let maxNorm = 0;
  for (const attr of PROFILE_ATTRS) {
    norm[attr] = totalW > 0 ? demand[attr] / totalW : 0.6;
    maxNorm = Math.max(maxNorm, norm[attr]);
  }
  if (maxNorm > 0) for (const attr of PROFILE_ATTRS) norm[attr] /= maxNorm;

  // Kelemahan mobil saat ini (20%): atribut profil terendah di Car #1.
  const profile = computeCarProfile(state, 0);
  let worstAttr: keyof CarPerformanceProfile = 'lowSpeedCorner';
  let worstVal = Infinity;
  for (const attr of PROFILE_ATTRS) {
    const v = Number(profile[attr]);
    if (Number.isFinite(v) && v < worstVal) {
      worstVal = v;
      worstAttr = attr;
    }
  }
  const blended = emptyDemand();
  let maxBlended = 0;
  for (const attr of PROFILE_ATTRS) {
    blended[attr] = clampNum(0.8 * norm[attr] + 0.2 * (attr === worstAttr ? 1 : 0), 0, 1);
    maxBlended = Math.max(maxBlended, blended[attr]);
  }
  if (maxBlended > 0) for (const attr of PROFILE_ATTRS) blended[attr] /= maxBlended;
  return { rounds, demand: blended };
}

/**
 * TASK-06: Auto-Delegate ke Engineer — TD/HoA memilih rasio sub-atribut paling optimal sesuai
 * sirkuit mendatang & OVR/rating engineer spesialis (makin tinggi makin tajam pilihannya).
 */
export function computeAutoRdFocus(state: CareerStateV2, partType: PartType): Record<string, number> {
  const subs = RD_FOCUS_SUB_ATTRIBUTES[partType];
  const { demand } = upcomingDemandWeights(state);
  const specRating = getAverageEngineerRating(state, getRdSpecialistKey(partType));
  const engFactor = clampNum(0.75 + (specRating - 60) * 0.012, 0.6, 1.25);
  const exponent = clampNum(1 + (engFactor - 0.75) * 4, 1, 3);
  const weights: Record<string, number> = {};
  for (const sub of subs) {
    const base = Math.max(0.05, demand[sub.profileAttr]);
    weights[sub.key] = round4(Math.pow(base, exponent));
  }
  return weights;
}

export interface RdFocusResolution {
  mode: RdFocusMode;
  shares: Record<string, number>;
  /** 1.0 = netral (porsi merata); >1 = fokus tepat sasaran; <1 = kurang sesuai demand. */
  alignment: number;
  /** Persen bonus/penalti gain relatif terhadap fokus netral (mis. +3.2). */
  fitPct: number;
}

export function resolveRdFocus(
  state: CareerStateV2,
  partType: PartType,
  req: Pick<RdProjectRequest, 'focusMode' | 'focus'>,
): RdFocusResolution {
  const mode: RdFocusMode = req.focusMode === 'AUTO_ENGINEER' ? 'AUTO_ENGINEER' : 'MANUAL';
  const raw = mode === 'AUTO_ENGINEER' ? computeAutoRdFocus(state, partType) : req.focus;
  const shares = getRdFocusShares(partType, raw);
  const { demand } = upcomingDemandWeights(state);
  const subs = RD_FOCUS_SUB_ATTRIBUTES[partType];
  let score = 0;
  let neutral = 0;
  for (const sub of subs) {
    const d = clampNum(demand[sub.profileAttr], 0, 1);
    score += (shares[sub.key] ?? 0) * d;
    neutral += d;
  }
  neutral /= Math.max(1, subs.length);
  const alignment = neutral <= 0.001 ? 1 : clampNum(score / neutral, 0.5, 1.35);
  const fitMult = clampNum(1 + (alignment - 1) * 0.12, 0.94, 1.06);
  return { mode, shares, alignment, fitPct: (fitMult - 1) * 100 };
}

// ===== Car performance profile =====
/**
 * Builds the 6-attribute CarPerformanceProfile from the parts currently fitted to a car.
 * Baseline blueprint rating 50 == 1.000x neutral. Attribute multipliers are clamped 0.85..1.18.
 * FRONT_WING -> lowSpeedCorner; REAR_WING -> straightTopSpeed; UNDERFLOOR -> highSpeedDownforce &
 * dirtyAirTolerance; SIDEPODS -> coolingEfficiency; SUSPENSION -> tyrePreservation;
 * CHASSIS -> blends 0.75*partMult + 0.25*chassisMult into all six attributes.
 * TASK-04: saat Customer TRC, rating SUSPENSION di-clamp ke plafon tim pemasok.
 */
export function computeCarProfile(state: CareerStateV2, carIndex: 0 | 1): CarPerformanceProfile {
  const carKey = carIndex === 0 ? 'car1' : 'car2';
  const fitted = state.fittedSpecs?.[carKey];
  const suCap = getTrcSuspensionCapRating(state);
  const bpFor = (part: PartType) => {
    const bpId = fitted?.[part];
    return bpId ? state.partBlueprints.find((b) => b.id === bpId) : undefined;
  };
  const multFor = (part: PartType): number => {
    const bp = bpFor(part);
    let rating = bp?.perfRating ?? 50;
    if (part === 'SUSPENSION' && suCap !== null) rating = Math.min(rating, suCap);
    return partRatingToMultiplier(rating);
  };
  // TASK-06: bias sub-atribut dari fokus proyek R&D (Manual/Auto-Engineer) yang tersimpan per blueprint.
  const focusBias: Record<keyof CarPerformanceProfile, number> = {
    lowSpeedCorner: 0,
    highSpeedDownforce: 0,
    straightTopSpeed: 0,
    dirtyAirTolerance: 0,
    coolingEfficiency: 0,
    tyrePreservation: 0,
  };
  for (const part of PART_TYPES) {
    const bp = bpFor(part);
    if (!bp) continue;
    const fp = state.rdPartFocus?.[bp.id];
    if (!fp) continue;
    const subs = RD_FOCUS_SUB_ATTRIBUTES[part];
    const n = subs.length;
    const scale = clampNum((bp.perfRating - 50) / 40, 0.25, 1);
    for (const sub of subs) {
      const rawShare = Number(fp.shares?.[sub.key]);
      const share = Number.isFinite(rawShare) ? rawShare : 1 / n;
      focusBias[sub.profileAttr] += (share - 1 / n) * scale;
    }
  }
  const applyBias = (attr: keyof CarPerformanceProfile, v: number): number => {
    const bias = clampNum(focusBias[attr], -0.35, 0.35);
    return clampNum(v * (1 + bias * 0.10), 0.85, 1.18);
  };
  const fw = multFor('FRONT_WING');
  const rw = multFor('REAR_WING');
  const uf = multFor('UNDERFLOOR');
  const sp = multFor('SIDEPODS');
  const su = multFor('SUSPENSION');
  const ch = multFor('CHASSIS');
  const blend = (m: number, attr: keyof CarPerformanceProfile): number =>
    round4(applyBias(attr, clampNum(0.75 * m + 0.25 * ch, 0.85, 1.18)));
  return {
    lowSpeedCorner: blend(fw, 'lowSpeedCorner'),
    highSpeedDownforce: blend(uf, 'highSpeedDownforce'),
    straightTopSpeed: blend(rw, 'straightTopSpeed'),
    dirtyAirTolerance: blend(uf, 'dirtyAirTolerance'),
    coolingEfficiency: blend(sp, 'coolingEfficiency'),
    tyrePreservation: blend(su, 'tyrePreservation'),
  };
}

const gridParts = {
  lowSpeedCorner: 'FRONT_WING',
  highSpeedDownforce: 'UNDERFLOOR',
  straightTopSpeed: 'REAR_WING',
  dirtyAirTolerance: 'UNDERFLOOR',
  coolingEfficiency: 'SIDEPODS',
  tyrePreservation: 'SUSPENSION',
} as const satisfies Record<keyof CarPerformanceProfile, PartType>;

/** Percent index: 100 is neutral. Use unrounded multipliers for ranks and ties. */
export function computeGridCarComparison(state: CareerStateV2, carIndex: 0 | 1) {
  const player = state.playerTeamId;
  const fitted = computeCarProfile(state, carIndex);
  const rivals = Object.keys(state.rivalTeamRatings).filter(id => id !== player);
  const teams = [player, ...rivals];
  const axes = (Object.keys(gridParts) as (keyof CarPerformanceProfile)[]).map(key => {
    const values: Record<string, number> = { [player]: fitted[key] * 100 };
    for (const id of rivals) values[id] = state.rivalTeamRatings[id][key] * 100;
    const value = values[player];
    const leader = teams.reduce((best, id) => values[id] > values[best] ? id : best);
    const rank = 1 + rivals.filter(id => values[id] > value).length;
    const average = teams.reduce((sum, id) => sum + values[id], 0) / teams.length;
    return {
      key, label: RD_PROFILE_ATTR_LABELS[key], partType: gridParts[key], values,
      value, rank, average, leader, best: values[leader],
      deltaPct: 100 * (value / values[leader] - 1),
    };
  });
  return { player, rivals, count: teams.length, axes };
}

// ===== R&D project =====
/** Jarak ke mobil rival terbaik (%) yang masih memberi gain R&D penuh. */
const RD_FULL_GAIN_GAP_PCT = -4.5;
/** Gain minimum saat mobil pemain sudah setara atau di atas rival terbaik. */
const RD_FRONT_RUNNER_FLOOR = 0.3;

/**
 * Diminishing returns untuk tim papan depan: gain penuh selama mobil tertinggal >= 4,5% dari rival
 * terbaik, lalu turun linear sampai batas minimum saat setara. Tim kecil tidak terkena.
 */
export function getFrontRunnerGainFactor(state: CareerStateV2): number {
  let best = 0;
  for (const [id, profile] of Object.entries(state.rivalTeamRatings ?? {})) {
    if (id !== state.playerTeamId) best = Math.max(best, profileAverage(profile));
  }
  if (best <= 0) return 1;
  const mine = (profileAverage(computeCarProfile(state, 0)) + profileAverage(computeCarProfile(state, 1))) / 2;
  const closeness = clampNum(1 - ((mine / best - 1) * 100) / RD_FULL_GAIN_GAP_PCT, 0, 1);
  return 1 - (1 - RD_FRONT_RUNNER_FLOOR) * closeness;
}

/** Cost / duration / projected gain preview for a proposed R&D project (no state mutation). */
function rdConditionPenalty(state: CareerStateV2) {
  const weakest = Math.min(...(['designCentre','windTunnel','cfdSimulator'] as const)
    .map(id => state.facilities[id].cond));
  return weakest >= 70 ? 0 : .05 + (70 - weakest) / 350;
}

export function previewRdProject(state: CareerStateV2, req: RdProjectRequest): RdProjectPreview {
  const meta = PART_TYPE_META[req.partType];
  if (!meta) {
    return {
      costUsd: 0,
      totalDays: 2,
      perfGain: 3,
      etaIso: state.currentDateIso,
      focusShares: {},
      focusFitPct: 0,
      correlationRiskPct: computeCorrelationRiskPct(state, req),
      frontRunnerGainPct: 100,
    };
  }
  const intensity = RD_INTENSITY[req.intensity] ?? RD_INTENSITY.NORMAL;
  const wtRuns = Math.max(1, Math.floor(req.wtRuns));
  const cfdRuns = Math.max(1, Math.floor(req.cfdRuns));
  const engineers = clampNum(Math.floor(req.engineersAllocated) || 1, 1, getMaxEngineersPerProject(state));
  const costUsd = Math.round((meta.baseCostM * 1_000_000 + wtRuns * 12_000 + cfdRuns * 250) * intensity.costMult);

  const dcLvl = state.facilities?.designCentre?.lvl ?? 3;
  const wtLvl = state.facilities?.windTunnel?.lvl ?? 3;
  const cfdLvl = state.facilities?.cfdSimulator?.lvl ?? 3;
  const rdSpeedMult = 1 - getRdSpeedBonusPct(state) / 100;
  // TASK-06: durasi per jenis part (FW/RW 18–24d, SP/SU 24–32d, UF 30–40d, CH 38–48d).
  const range = RD_PART_DURATION_RANGE[req.partType] ?? { minDays: 18, maxDays: 24 };
  const rawDays =
    meta.baseDays * (1 - 0.07 * (dcLvl - 1)) * (1 / (0.75 + 0.1 * engineers)) * intensity.daysMult * rdSpeedMult;
  const director = specialistRating(state, 'TECHNICAL_DIRECTOR', 'research') / 100;
  const baseDays = clampNum(Math.round(Math.min(rawDays, range.maxDays) * (1 - .16 * director)),
    range.minDays, range.maxDays);
  // V4-15: rata-rata morale TD / Head of Aero / Chief Designer mengubah durasi & gain proyek baru.
  const morale = staffMoraleMultiplier(state, Object.values(state.carEngineers));
  const totalDays = Math.max(1, Math.round(Math.ceil(baseDays * (1 + rdConditionPenalty(state))) / morale));
  const etaIso = addDaysIso(state.currentDateIso, totalDays);

  // TASK-06: engineer gain memakai kurva diminishing returns (2.6 × (1 − e^(−0.55·n))).
  const engineerGain = 2.6 * (1 - Math.exp(-0.55 * engineers));
  const rawGain = (wtRuns / 20) * 1.2 + (cfdRuns / 200) * 1.0 + engineerGain;
  const baseGain = clampNum(rawGain, 4, 12);
  const skillFactor = (1 + (wtLvl - 3) * .03 + (cfdLvl - 3) * .02) * designMultiplier(state, req.partType);
  // TASK-06: fokus sub-atribut (Manual Sliders vs Auto-Delegate) menyesuaikan gain terhadap demand sirkuit.
  const focus = resolveRdFocus(state, req.partType, req);
  const fitMult = clampNum(1 + focus.fitPct / 100, 0.94, 1.06);
  const version = nextDesignVersion(state, req.partType);
  const specFactor = version === 2 ? 1 : version === 3 ? .85 : version === 4 ? .70 : .55;
  const factor = (req.mode === 'RESEARCH' ? 1 + .18 * director : specFactor) * morale;
  const frontRunner = getFrontRunnerGainFactor(state);
  const rawPerfGain = Number((clampNum(baseGain * skillFactor * fitMult, 3, 12) * factor * frontRunner).toFixed(1));
  // TASK-04: saat Customer TRC, gain part SUSPENSION dibatasi sisa ruang menuju plafon pemasok.
  const trcHeadroom = req.partType === 'SUSPENSION' ? getTrcSuspensionHeadroom(state) : null;
  const perfGain = trcHeadroom === null ? rawPerfGain : Number(Math.min(rawPerfGain, trcHeadroom).toFixed(1));
  return {
    costUsd,
    totalDays,
    perfGain,
    etaIso,
    focusShares: focus.shares,
    focusFitPct: Number(focus.fitPct.toFixed(1)),
    // TASK-08: risiko correlation dari intensitas + level Wind Tunnel/CFD saat proyek dimulai.
    correlationRiskPct: computeCorrelationRiskPct(state, req),
    frontRunnerGainPct: Math.round(frontRunner * 100),
  };
}

export function startRdProject(state: CareerStateV2, req: RdProjectRequest): StartRdResult {
  const meta = PART_TYPE_META[req.partType];
  if (!meta || !PART_TYPES.includes(req.partType)) {
    return { ok: false, message: 'Part tidak dikenal.' };
  }
  const wtRuns = Math.floor(req.wtRuns);
  const cfdRuns = Math.floor(req.cfdRuns);
  const engineers = Math.floor(req.engineersAllocated);
  if (!Number.isFinite(wtRuns) || wtRuns < 1 || !Number.isFinite(cfdRuns) || cfdRuns < 1) {
    return { ok: false, message: 'WT runs & CFD runs minimal 1.' };
  }
  if (!Number.isFinite(engineers) || engineers < 1 || engineers > getMaxEngineersPerProject(state)) {
    return { ok: false, message: `Engineers dialokasikan harus 1..${getMaxEngineersPerProject(state)}.` };
  }
  // TASK-06: pool engineer pabrik dibagi bersama antara proyek Design (musim ini) & Research (musim depan).
  const engineersRemaining = getEngineersRemaining(state);
  if (engineers > engineersRemaining) {
    return {
      ok: false,
      message: `Pool engineer pabrik tidak cukup: butuh ${engineers}, tersisa ${engineersRemaining} dari ${getEngineerPoolSize(state)} engineer (terpakai proyek Design/Research aktif).`,
    };
  }
  // TASK-04: Customer TRC mengunci pengembangan SUSPENSION di plafon tim pemasok.
  if (req.partType === 'SUSPENSION') {
    const trcHeadroom = getTrcSuspensionHeadroom(state);
    if (trcHeadroom !== null && trcHeadroom <= 0) {
      return {
        ok: false,
        message:
          'Paket Customer TRC: gearbox & suspension dibeli jadi — performa terkunci di plafon pemasok. Ajukan transisi ke Full Works (mulai musim depan) di tab Cars → Development.',
      };
    }
  }
  const maxSlots = getMaxRdSlots(state);
  if (state.activeRdProjects.length >= maxSlots) {
    return { ok: false, message: `Slot Design Centre penuh (${state.activeRdProjects.length}/${maxSlots}).` };
  }
  if (state.atrState.remainingWtRuns < wtRuns) {
    return { ok: false, message: `Kuota WT tidak cukup (${state.atrState.remainingWtRuns} tersisa).` };
  }
  if (state.atrState.remainingCfdRuns < cfdRuns) {
    return { ok: false, message: `Kuota CFD tidak cukup (${state.atrState.remainingCfdRuns} tersisa).` };
  }
  const intensity: RdIntensity = RD_INTENSITY[req.intensity] ? req.intensity : 'NORMAL';
  const preview = previewRdProject(state, { ...req, wtRuns, cfdRuns, engineersAllocated: engineers, intensity });
  if (state.balanceUsd < preview.costUsd) {
    return { ok: false, message: `Kas tidak cukup (butuh $${(preview.costUsd / 1_000_000).toFixed(2)}M).` };
  }

  const mode: RdMode = req.mode === 'RESEARCH' ? 'RESEARCH' : 'DESIGN';
  const season = mode === 'RESEARCH' ? state.seasonYear + 1 : state.seasonYear;
  const sameSeason = state.partBlueprints.filter((b) => b.partType === req.partType && b.season === season);
  const maxSpec = sameSeason.reduce((m, b) => Math.max(m, b.specVersion), 0);
  const targetSpecVersion = mode === 'RESEARCH' ? maxSpec + 1 : nextDesignVersion(state, req.partType);
  const focus = resolveRdFocus(state, req.partType, req);
  const project: RdProject = {
    id: `rd_${req.partType}_${state.currentDateIso}_${state.activeRdProjects.length + 1}`,
    partType: req.partType,
    mode,
    season,
    engineersAllocated: engineers,
    intensity,
    costUsd: preview.costUsd,
    wtRuns,
    cfdRuns,
    totalDays: preview.totalDays,
    daysRemaining: preview.totalDays,
    targetSpecVersion,
    perfGain: preview.perfGain,
    startedIso: state.currentDateIso,
    focusMode: focus.mode,
    focusShares: focus.shares,
    etaIso: preview.etaIso,
    correlationRiskPct: preview.correlationRiskPct,
  };
  // TASK-06: simpan profil fokus per blueprint (id deterministik seperti careerClock.completeRdProject).
  if (!state.rdPartFocus) state.rdPartFocus = {};
  const predictedBpId = `bp_${req.partType}_${season}_v${targetSpecVersion}`;
  state.rdPartFocus[predictedBpId] = {
    blueprintId: predictedBpId,
    partType: req.partType,
    shares: focus.shares,
  };
  // TASK-08: blueprint hasil proyek ini wajib diverifikasi correlation-nya di FP1 berikutnya.
  if (!Array.isArray(state.pendingCorrelationChecks)) state.pendingCorrelationChecks = [];
  state.pendingCorrelationChecks.push({
    projectId: project.id,
    partType: req.partType,
    blueprintId: predictedBpId,
    season,
    targetSpecVersion,
    factoryGain: preview.perfGain,
    correlationRiskPct: preview.correlationRiskPct,
    intensity,
    startedIso: state.currentDateIso,
  });
  state.atrState.remainingWtRuns -= wtRuns;
  state.atrState.remainingCfdRuns -= cfdRuns;
  recordExpenditure(state, preview.costUsd, 'RND', true);
  wearFacility(state, 'designCentre', 3);
  wearFacility(state, 'windTunnel', 4);
  wearFacility(state, 'cfdSimulator', 3);
  state.activeRdProjects.push(project);
  return {
    ok: true,
    message: `${mode === 'RESEARCH' ? `${season} Research` : `Design ${season}`} ${meta.label} dimulai · ${preview.totalDays} hari (ETA ${preview.etaIso}) · est. +${preview.perfGain} rating · ${engineers} engineers · ${focus.mode === 'AUTO_ENGINEER' ? 'Auto-Engineer focus' : 'Manual focus'} · $${(preview.costUsd / 1_000_000).toFixed(2)}M`,
    project,
  };
}

// ===== TASK-06: Driver R&D Car Feedback (pasca-balapan) =====
export interface DriverRdFeedbackInput {
  seatIndex: 0 | 1;
  driverId: string;
  driverLabel: string;
  /** 0..1 dari karakter pembalap (semakin tinggi semakin akurat laporan). */
  commSkill: number;
  /** Pengalaman (tahun sejak debut) — menambah akurasi laporan. */
  experienceYears: number;
}

export interface DriverRdFeedbackResult {
  entries: RdDriverFeedbackEntry[];
}

/**
 * TASK-06: seusai balapan kedua pembalap melaporkan kelemahan mobil yang paling terasa.
 * Akurasi laporan mengikuti `commSkill` & pengalaman; laporan yang meleset bisa menunjuk part lain.
 */
export function recordPostRaceDriverFeedback(
  state: CareerStateV2,
  inputs: DriverRdFeedbackInput[],
): DriverRdFeedbackResult {
  const entries: RdDriverFeedbackEntry[] = [];
  if (!Array.isArray(inputs) || inputs.length === 0) return { entries };
  if (!Array.isArray(state.rdDriverFeedback)) state.rdDriverFeedback = [];
  const round = state.currentRound;
  for (const input of inputs) {
    if (!input || !input.driverId) continue;
    const seatIdx: 0 | 1 = input.seatIndex === 1 ? 1 : 0;
    const profile = computeCarProfile(state, seatIdx);
    let worstAttr: keyof CarPerformanceProfile = 'lowSpeedCorner';
    let worstVal = Infinity;
    for (const attr of PROFILE_ATTRS) {
      const v = Number(profile[attr]);
      if (Number.isFinite(v) && v < worstVal) {
        worstVal = v;
        worstAttr = attr;
      }
    }
    // Pilih part kandidat dengan rating fitted terendah untuk atribut terlemah ini.
    const fitted = state.fittedSpecs?.[seatIdx === 1 ? 'car2' : 'car1'];
    const candidates = RD_ATTR_CANDIDATE_PARTS[worstAttr];
    let chosenPart: PartType = candidates[0];
    let chosenRating = Infinity;
    for (const part of candidates) {
      const bpId = fitted?.[part];
      const bp = bpId ? state.partBlueprints.find((b) => b.id === bpId) : undefined;
      const rating = bp?.perfRating ?? 50;
      if (rating < chosenRating) {
        chosenRating = rating;
        chosenPart = part;
      }
    }
    const comm = clampNum(Number(input.commSkill) || 0, 0, 1);
    const exp = clampNum(Number(input.experienceYears) || 0, 0, 20);
    const acc = clampNum(0.45 + comm * 0.35 + Math.min(10, exp) * 0.012, 0.4, 0.95);
    const roll = seededUnit(`${state.seasonYear}:${round}:${input.driverId}:rdFeedback`);
    let reportedAttr = worstAttr;
    if (roll > acc) {
      const others = PROFILE_ATTRS.filter((a) => a !== worstAttr);
      const idx =
        Math.floor(seededUnit(`${state.seasonYear}:${round}:${input.driverId}:bias`) * others.length) %
        Math.max(1, others.length);
      reportedAttr = others[idx] ?? worstAttr;
    }
    let partType: PartType = chosenPart;
    if (reportedAttr !== worstAttr) {
      partType = RD_ATTR_CANDIDATE_PARTS[reportedAttr][0];
    }
    const subs = RD_FOCUS_SUB_ATTRIBUTES[partType];
    const focusKey =
      subs.find((s) => s.profileAttr === reportedAttr)?.key ?? subs[0]?.key ?? '';
    const subDef = subs.find((s) => s.key === focusKey);
    entries.push({
      id: `rdf_${state.seasonYear}_${round}_${seatIdx}_${input.driverId}`,
      round,
      season: state.seasonYear,
      dateIso: state.currentDateIso,
      driverId: input.driverId,
      driverLabel: input.driverLabel || input.driverId,
      partType,
      areaLabel: subDef?.label ?? RD_PROFILE_ATTR_LABELS[reportedAttr],
      focusKey,
      quote: RD_WEAKNESS_QUOTES[reportedAttr],
      accuracyPct: Math.round(acc * 100),
      accurate: reportedAttr === worstAttr,
    });
  }
  if (entries.length === 0) return { entries };
  const ids = new Set(entries.map((e) => e.id));
  state.rdDriverFeedback = [...entries, ...state.rdDriverFeedback.filter((e) => !ids.has(e.id))].slice(0, 12);
  addInboxEmail(state, {
    from: 'Driver R&D Feedback · Post-Race',
    role: 'Driver Performance',
    subject: `R&D Car Feedback · R${round} (${entries.length} drivers)`,
    body: entries
      .map(
        (e) =>
          `${e.driverLabel}: "${e.quote}" → ${PART_TYPE_META[e.partType].label} · ${e.areaLabel} (akurasi ~${e.accuracyPct}%)`,
      )
      .join(' | '),
    tag: 'R&D',
  });
  return { entries };
}

// ===== TASK-06: Lead Engineer Upcoming-Races Recommendation =====
export interface RdEngineerSuggestion {
  leadEngineerId: string;
  leadEngineerName: string;
  leadEngineerRole: string;
  partType: PartType;
  focusKey: string;
  focusLabel: string;
  mode: RdMode;
  engineersAllocated: number;
  wtRuns: number;
  cfdRuns: number;
  intensity: RdIntensity;
  focusMode: RdFocusMode;
  focus: Record<string, number>;
  focusShares: Record<string, number>;
  rationale: string;
  confidencePct: number;
  etaIso: string;
  targetRound: number;
  targetGp: string;
  targetDateIso: string;
  /** Positif = ETA siap sebelum GP target; negatif = terlambat dari GP target. */
  etaVsGpDays: number;
  upcomingRounds: UpcomingRoundBrief[];
  costUsd: number;
  totalDays: number;
  perfGain: number;
  canStartNow: boolean;
  blockReason: string;
  /** TASK-08: risiko Correlation Mismatch proyek rekomendasi (%) + tag profil sirkuit target. */
  correlationRiskPct: number;
  targetProfileTag: CircuitProfileTag;
}

/**
 * TASK-06: Technical Director / Head of Aero menganalisis 3–4 seri mendatang + kelemahan mobil,
 * lalu merekomendasikan prioritas upgrade part lengkap dengan ETA vs tanggal GP target.
 */
export function getLeadEngineerRecommendation(state: CareerStateV2): RdEngineerSuggestion | null {
  const { rounds, demand } = upcomingDemandWeights(state);
  if (rounds.length === 0) return null;
  const trcHeadroom = getTrcSuspensionHeadroom(state);
  let best: { part: PartType; subKey: string; attr: keyof CarPerformanceProfile; score: number } | null = null;
  for (const part of PART_TYPES) {
    if (part === 'SUSPENSION' && trcHeadroom !== null && trcHeadroom <= 0) continue;
    const specRating = getAverageEngineerRating(state, getRdSpecialistKey(part));
    const ratingFactor = clampNum(0.7 + specRating / 300, 0.7, 1.1);
    for (const sub of RD_FOCUS_SUB_ATTRIBUTES[part]) {
      const score = demand[sub.profileAttr] * ratingFactor;
      if (!best || score > best.score) {
        best = { part, subKey: sub.key, attr: sub.profileAttr, score };
      }
    }
  }
  if (!best) return null;
  const chosen = best;
  const partType = chosen.part;

  // Ronde target = ronde mendatang dengan demand tertinggi untuk atribut prioritas ini.
  let targetRound = rounds[0];
  let targetScore = -1;
  rounds.forEach((r, i) => {
    const d = demandForRound(r)[chosen.attr];
    const w = d * (rounds.length - i);
    if (w > targetScore) {
      targetScore = w;
      targetRound = r;
    }
  });

  const isAero =
    partType === 'FRONT_WING' ||
    partType === 'REAR_WING' ||
    partType === 'UNDERFLOOR' ||
    partType === 'SIDEPODS';
  const roleKey = isAero ? 'HEAD_OF_AERO' : 'TECHNICAL_DIRECTOR';
  const leadId = state.carEngineers[roleKey];
  const leadEng = getCarEngineerById(leadId);

  const engineersRemaining = getEngineersRemaining(state);
  const maxPerProject = getMaxEngineersPerProject(state);
  const preferredEng = Math.min(3, maxPerProject);
  const engineersAllocated =
    engineersRemaining > 0 ? Math.max(1, Math.min(preferredEng, engineersRemaining)) : 1;
  const atr = state.atrState;
  // Sisihkan ~22% kuota ATR periode untuk proyek Design ini agar sisa kuota tetap ada untuk Research.
  const wtTarget = Math.max(1, Math.round(atr.totalWtRuns * 0.22));
  const cfdTarget = Math.max(1, Math.round(atr.totalCfdRuns * 0.22));
  const wtRuns = Math.min(Math.max(1, atr.remainingWtRuns), wtTarget);
  const cfdRuns = Math.min(Math.max(1, atr.remainingCfdRuns), cfdTarget);
  const targetDateIso = targetRound.startDate;
  const baseReq: RdProjectRequest = {
    partType,
    mode: 'DESIGN',
    wtRuns,
    cfdRuns,
    engineersAllocated,
    intensity: 'NORMAL',
    focusMode: 'AUTO_ENGINEER',
  };
  let intensity: RdIntensity = 'NORMAL';
  let preview = previewRdProject(state, baseReq);
  if (preview.etaIso > targetDateIso) {
    for (const cand of ['INTENSE', 'RUSHED'] as RdIntensity[]) {
      const p2 = previewRdProject(state, { ...baseReq, intensity: cand });
      intensity = cand;
      preview = p2;
      if (p2.etaIso <= targetDateIso) break;
    }
  }
  const etaVsGpDays = daysBetweenIso(preview.etaIso, targetDateIso);

  const maxSlots = getMaxRdSlots(state);
  let blockReason = '';
  if (state.activeRdProjects.length >= maxSlots) {
    blockReason = `Slot Design Centre penuh (${state.activeRdProjects.length}/${maxSlots}).`;
  } else if (engineersRemaining < engineersAllocated) {
    blockReason = `Pool engineer pabrik tersisa ${engineersRemaining} (butuh ${engineersAllocated}).`;
  } else if (atr.remainingWtRuns < wtRuns) {
    blockReason = `Kuota WT tidak cukup (${atr.remainingWtRuns} tersisa).`;
  } else if (atr.remainingCfdRuns < cfdRuns) {
    blockReason = `Kuota CFD tidak cukup (${atr.remainingCfdRuns} tersisa).`;
  } else if (state.balanceUsd < preview.costUsd) {
    blockReason = `Kas tidak cukup (butuh $${(preview.costUsd / 1_000_000).toFixed(2)}M).`;
  }
  const canStartNow = blockReason === '';

  const subDef = RD_FOCUS_SUB_ATTRIBUTES[partType].find((s) => s.key === chosen.subKey);
  const specRating = getAverageEngineerRating(state, getRdSpecialistKey(partType));
  const confidencePct = Math.round(
    clampNum(58 + ((leadEng?.ovr ?? 78) - 60) * 1.1 + (specRating - 70) * 0.4, 45, 96),
  );
  const upcomingLabel = rounds.map((r) => `R${r.round} ${r.gp}`).join(', ');
  const targetProfileTag = getCircuitTechnicalProfile(targetRound.round).tag;
  const rationale = `Analisis ${rounds.length} seri mendatang (${upcomingLabel}) + kelemahan mobil saat ini menempatkan prioritas pada ${RD_PROFILE_ATTR_LABELS[chosen.attr]} → ${PART_TYPE_META[partType].label} (fokus ${subDef?.label ?? '-'}). ${leadEng?.fullName ?? leadId} (${roleKey}) menargetkan siap ${preview.etaIso} untuk R${targetRound.round} ${targetRound.gp} (${targetDateIso}, profil ${targetProfileTag}). Risiko correlation proyek ini ~${preview.correlationRiskPct}%.`;

  return {
    leadEngineerId: leadId,
    leadEngineerName: leadEng?.fullName ?? leadId,
    leadEngineerRole: roleKey,
    partType,
    focusKey: chosen.subKey,
    focusLabel: subDef?.label ?? '-',
    mode: 'DESIGN',
    engineersAllocated,
    wtRuns,
    cfdRuns,
    intensity,
    focusMode: 'AUTO_ENGINEER',
    focus: computeAutoRdFocus(state, partType),
    focusShares: preview.focusShares,
    rationale,
    confidencePct,
    etaIso: preview.etaIso,
    targetRound: targetRound.round,
    targetGp: targetRound.gp,
    targetDateIso,
    etaVsGpDays,
    upcomingRounds: rounds,
    costUsd: preview.costUsd,
    totalDays: preview.totalDays,
    perfGain: preview.perfGain,
    canStartNow,
    blockReason,
    correlationRiskPct: preview.correlationRiskPct,
    targetProfileTag,
  };
}

// ===== TASK-07: Kapasitas produksi, stok spare garasi & konsumsi cadangan =====
/** Batas gudang spare per part (min/maks) sesuai level Design Centre / Factory (proxy pabrik). */
export const SPARE_STOCK_CAP_MIN = 4;
export const SPARE_STOCK_CAP_MAX = 6;
/** Slot pabrik untuk antrean produksi simultan (basis + level Design Centre). */
export const PRODUCTION_SLOTS_BASE = 1;
export const PRODUCTION_SLOTS_MAX = 6;
/** Spare <= nilai ini memicu Low Spare Warning di Home & Cars. */
export const LOW_SPARE_STOCK_THRESHOLD = 1;
/** Konversi Parc Fermé Pit-Lane Start (start dari pit lane) → posisi grid di belakang. */
export const PIT_LANE_START_GRID_PENALTY_PLACES = 20;

/** Level pabrik efektif (Design Centre dipakai sebagai proxy pabrik, Lvl 1..5). */
export function getFactoryLevel(state: CareerStateV2): number {
  return Math.max(1, state.facilities?.designCentre?.lvl ?? 1);
}

/** Batas maksimal stok gudang (spare) per blueprint part: 4 (Lvl 1–2), 5 (Lvl 3–4), 6 (Lvl 5). */
export function getMaxSpareStockPerPart(state: CareerStateV2): number {
  const lvl = getFactoryLevel(state);
  return clampNum(SPARE_STOCK_CAP_MIN + Math.floor((lvl - 1) / 2), SPARE_STOCK_CAP_MIN, SPARE_STOCK_CAP_MAX);
}

/** Slot pabrik untuk produksi simultan: 1 + level Design Centre, clamp 2..6. */
export function getProductionSlots(state: CareerStateV2): number {
  return clampNum(PRODUCTION_SLOTS_BASE + getFactoryLevel(state), 2, PRODUCTION_SLOTS_MAX);
}

/** Unit SPARE (cadangan garasi) yang tersedia untuk sebuah blueprint. */
export function getGarageSpares(state: CareerStateV2, blueprintId: string): number {
  const v = Number(state.warehouseStock?.[blueprintId]);
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

/** Unit yang sedang TERPASANG di Car #1 / Car #2 untuk blueprint ini (fitted, bukan spare). */
export function getFittedUnits(state: CareerStateV2, blueprintId: string): number {
  let n = 0;
  for (const carKey of ['car1', 'car2'] as const) {
    const fitted = state.fittedSpecs?.[carKey];
    if (!fitted) continue;
    for (const part of PART_TYPES) {
      if (fitted[part] === blueprintId) n++;
    }
  }
  return n;
}

/** Total unit yang dimiliki tim = spare di garasi + unit terpasang di kedua mobil. */
export function getTotalUnitsOwned(state: CareerStateV2, blueprintId: string): number {
  return getGarageSpares(state, blueprintId) + getFittedUnits(state, blueprintId);
}

/** Unit yang sudah dipesan di antrean produksi (belum masuk gudang). */
export function getQueuedUnits(state: CareerStateV2, blueprintId: string): number {
  let n = 0;
  for (const o of state.manufacturingQueue ?? []) {
    if (o.blueprintId === blueprintId) n += Math.max(0, Math.round(o.units || 0));
  }
  return n;
}

/** Sisa ruang gudang untuk blueprint ini (kapasitas − spare − unit dalam antrean). */
export function getSpareStockHeadroom(state: CareerStateV2, blueprintId: string): number {
  return Math.max(
    0,
    getMaxSpareStockPerPart(state) - getGarageSpares(state, blueprintId) - getQueuedUnits(state, blueprintId),
  );
}

export interface ProductionQueueUsage {
  slots: number;
  busy: number;
  free: number;
  queuedUnits: number;
}

/** Pemakaian slot pabrik untuk antrean produksi simultan. */
export function getProductionQueueUsage(state: CareerStateV2): ProductionQueueUsage {
  const slots = getProductionSlots(state);
  const queue = state.manufacturingQueue ?? [];
  const busy = queue.length;
  const queuedUnits = queue.reduce((sum, o) => sum + Math.max(0, Math.round(o.units || 0)), 0);
  return { slots, busy, free: Math.max(0, slots - busy), queuedUnits };
}

/** Blueprint paling baru (musim & spec tertinggi) untuk sebuah tipe part. */
export function getLatestBlueprintForPart(state: CareerStateV2, partType: PartType): string | null {
  let bestId: string | null = null;
  let bestSeason = -Infinity;
  let bestSpec = -Infinity;
  for (const bp of state.partBlueprints ?? []) {
    if (bp.partType !== partType) continue;
    if (bp.season > bestSeason || (bp.season === bestSeason && bp.specVersion > bestSpec)) {
      bestSeason = bp.season;
      bestSpec = bp.specVersion;
      bestId = bp.id;
    }
  }
  return bestId;
}

export interface LowSpareStockAlert {
  blueprintId: string;
  partType: PartType;
  specVersion: number;
  spares: number;
  queued: number;
  fitted: number;
  cap: number;
}

/**
 * TASK-07: Low Spare Warning — Spec terbaru setiap part yang cadangan garasinya tinggal 0–1 unit
 * (dan tidak tertutup antrean produksi).
 */
export function getLowSpareAlerts(state: CareerStateV2): LowSpareStockAlert[] {
  const alerts: LowSpareStockAlert[] = [];
  const cap = getMaxSpareStockPerPart(state);
  for (const partType of PART_TYPES) {
    const bpId = getLatestBlueprintForPart(state, partType);
    if (!bpId) continue;
    const bp = state.partBlueprints.find((b) => b.id === bpId);
    if (!bp) continue;
    const spares = getGarageSpares(state, bpId);
    const queued = getQueuedUnits(state, bpId);
    if (spares + queued > LOW_SPARE_STOCK_THRESHOLD) continue;
    alerts.push({
      blueprintId: bpId,
      partType,
      specVersion: bp.specVersion,
      spares,
      queued,
      fitted: getFittedUnits(state, bpId),
      cap,
    });
  }
  return alerts;
}

export interface SpareConsumptionResult {
  ok: boolean;
  /** true bila terpaksa memakai Spec lain (lebih lama) dari gudang. */
  fallback: boolean;
  /** true bila pergantian Spec terjadi setelah Qualifying → Parc Fermé Pit-Lane Start. */
  parcFermeBreach: boolean;
  partType: PartType;
  carLabel: string;
  consumedBlueprintId: string | null;
  message: string;
}

/**
 * TASK-07: konsumsi 1 unit spare garasi untuk part yang diganti di tengah weekend
 * (mis. front wing repaired saat pit stop balapan). Bila spare Spec terpasang habis →
 * otomatis memakai Spec lama dari gudang, dan pergantian Spec setelah Qualifying
 * memicu Parc Fermé Pit-Lane Start pada balapan berikutnya.
 */
export function consumeSparePart(
  state: CareerStateV2,
  carIndex: 0 | 1,
  partType: PartType,
  opts?: { afterQualifying?: boolean },
): SpareConsumptionResult {
  const carKey = carIndex === 1 ? 'car2' : 'car1';
  const carLabel = carIndex === 1 ? 'Car #2' : 'Car #1';
  const meta = PART_TYPE_META[partType];
  const installedId = state.fittedSpecs?.[carKey]?.[partType];
  if (!installedId) {
    return {
      ok: false,
      fallback: false,
      parcFermeBreach: false,
      partType,
      carLabel,
      consumedBlueprintId: null,
      message: `${carLabel}: ${meta.label} belum terpasang — tidak ada spare yang dikonsumsi.`,
    };
  }
  if (!state.warehouseStock) state.warehouseStock = {};
  const installedBp = state.partBlueprints.find((b) => b.id === installedId);
  const installedLabel = `${meta.label}${installedBp ? ` Spec v${installedBp.specVersion}` : ''}`;

  // 1) Spare Spec terpasang masih ada → pakai unit itu (tanpa penalti apa pun).
  const installedSpares = getGarageSpares(state, installedId);
  if (installedSpares >= 1) {
    state.warehouseStock[installedId] = installedSpares - 1;
    const left = installedSpares - 1;
    if (left <= LOW_SPARE_STOCK_THRESHOLD) {
      addInboxEmail(state, {
        from: 'Manufacturing · Factory',
        role: 'Production',
        subject: `LOW SPARE · ${installedLabel} tersisa ${left} unit`,
        body: `${carLabel} memakai 1 unit spare ${installedLabel} di race weekend. Sisa cadangan garasi ${left} unit (batas gudang ${getMaxSpareStockPerPart(state)}/part). Segera produksi spare baru di tab Cars → Warehouse & Fitting.`,
        tag: 'R&D',
      });
    }
    return {
      ok: true,
      fallback: false,
      parcFermeBreach: false,
      partType,
      carLabel,
      consumedBlueprintId: installedId,
      message: `${carLabel}: 1 unit spare ${installedLabel} terpakai (sisa ${left}).`,
    };
  }

  // 2) Spare Spec terpasang habis → fallback ke Spec lain yang masih ada stok di gudang.
  const fallbackCandidates = state.partBlueprints
    .filter((b) => b.partType === partType && b.id !== installedId && getGarageSpares(state, b.id) >= 1)
    .sort((a, b) => {
      const aSame = a.season === state.seasonYear ? 1 : 0;
      const bSame = b.season === state.seasonYear ? 1 : 0;
      if (aSame !== bSame) return bSame - aSame;
      return b.specVersion - a.specVersion;
    });
  const fallback = fallbackCandidates[0];
  if (fallback) {
    state.warehouseStock[fallback.id] = getGarageSpares(state, fallback.id) - 1;
    state.fittedSpecs[carKey][partType] = fallback.id;
    const breach = opts?.afterQualifying === true;
    if (breach) {
      if (!state.pendingPitLaneStart) state.pendingPitLaneStart = { car1: false, car2: false };
      state.pendingPitLaneStart[carKey] = true;
    }
    addInboxEmail(state, {
      from: breach ? 'FIA Technical Delegate' : 'Manufacturing · Factory',
      role: breach ? 'Sporting Regulations' : 'Production',
      subject: breach
        ? `PARC FERMÉ BREACH · ${carLabel} → Pit-Lane Start`
        : `Spec Fallback · ${carLabel} ${meta.label}`,
      body: `Stok spare ${installedLabel} habis — ${carLabel} memakai ${meta.label} Spec v${fallback.specVersion} (Spec lama) dari gudang.${
        breach
          ? ` Pergantian Spec setelah Qualifying melanggar Parc Fermé: ${carLabel} wajib start dari pit lane pada balapan berikutnya (+${PIT_LANE_START_GRID_PENALTY_PLACES} posisi grid).`
          : ''
      }`,
      tag: breach ? 'FIA' : 'R&D',
    });
    return {
      ok: true,
      fallback: true,
      parcFermeBreach: breach,
      partType,
      carLabel,
      consumedBlueprintId: fallback.id,
      message: `${carLabel}: spare ${installedLabel} habis → pakai Spec v${fallback.specVersion}${breach ? ' · PARC FERMÉ BREACH → Pit-Lane Start' : ''}.`,
    };
  }

  // 3) Tidak ada spare sama sekali → tim wajib produksi EMERGENCY; part terpasang dibiarkan.
  addInboxEmail(state, {
    from: 'Manufacturing · Factory',
    role: 'Production',
    subject: `NO SPARE AVAILABLE · ${carLabel} ${installedLabel}`,
    body: `Tidak ada spare ${meta.label} (Spec terbaru maupun Spec lama) di gudang saat ${carLabel} membutuhkannya. Produksi instan EMERGENCY (3.0x biaya) diperlukan segera di tab Cars → Warehouse & Fitting.`,
    tag: 'R&D',
  });
  return {
    ok: false,
    fallback: false,
    parcFermeBreach: false,
    partType,
    carLabel,
    consumedBlueprintId: null,
    message: `${carLabel}: tidak ada spare ${meta.label} di gudang — butuh EMERGENCY manufacture.`,
  };
}

// ===== Manufacturing & fitting =====
/** Biaya dan lama produksi satu order, tanpa mengubah state. */
export function quoteManufacture(state: CareerStateV2, bp: CareerStateV2['partBlueprints'][number], speed: MfgSpeed, units = 1) {
  const base = MFG_SPEED[speed] ?? MFG_SPEED.NORMAL;
  const speedBonus = specialistRating(state, 'CHIEF_DESIGNER', 'manufacturing') * .0018;
  // TASK-04: unit SUSPENSION/gearbox dibeli jadi dari pemasok → diskon kit saat Customer TRC.
  const trcKitFrac = bp.partType === 'SUSPENSION' ? getTrcSuspensionDiscountPct(state) / 100 : 0;
  return {
    days: base.days ? Math.max(1, Math.round(base.days * (1 - speedBonus))) : 0,
    costUsd: Math.round(
      PART_TYPE_META[bp.partType].unitCostM * 1_000_000 * units * base.costMult * (1 - getMfgDiscountPct(state) / 100) * (1 - trcKitFrac),
    ),
  };
}

export function orderManufacture(
  state: CareerStateV2,
  blueprintId: string,
  units: number,
  speed: MfgSpeed,
): OrderMfgResult {
  const bp = state.partBlueprints.find((b) => b.id === blueprintId);
  if (!bp) return { ok: false, message: 'Blueprint tidak ditemukan.' };
  const count = Math.floor(units);
  if (!Number.isFinite(count) || count < 1) return { ok: false, message: 'Jumlah unit minimal 1.' };
  const meta = PART_TYPE_META[bp.partType];
  const { days, costUsd } = quoteManufacture(state, bp, speed, count);
  // TASK-07: batas kapasitas gudang spare per part (4–6 unit sesuai level Design Centre/Factory)
  // + slot pabrik untuk antrean produksi simultan. EMERGENCY tetap instan (di luar antrean) tapi
  // tetap tunduk pada batas kapasitas gudang.
  const stockBefore = getGarageSpares(state, blueprintId);
  const queuedBefore = getQueuedUnits(state, blueprintId);
  const stockCap = getMaxSpareStockPerPart(state);
  const headroom = Math.max(0, stockCap - stockBefore - queuedBefore);
  if (count > headroom) {
    return {
      ok: false,
      message: `Gudang penuh: ${meta.label} Spec v${bp.specVersion} maksimal ${stockCap} unit spare (stok garasi ${stockBefore} + antrean ${queuedBefore}) — sisa ruang ${headroom} unit.`,
    };
  }
  const slotUsage = getProductionQueueUsage(state);
  if (speed !== 'EMERGENCY' && slotUsage.busy >= slotUsage.slots) {
    return {
      ok: false,
      message: `Slot pabrik penuh (${slotUsage.busy}/${slotUsage.slots}) — tunggu antrean produksi selesai atau pakai EMERGENCY (instan, 3.0x biaya).`,
    };
  }
  if (state.balanceUsd < costUsd) {
    return { ok: false, message: `Kas tidak cukup (butuh $${(costUsd / 1_000_000).toFixed(2)}M).` };
  }
  recordExpenditure(state, costUsd, 'MANUFACTURING', true);
  wearFacility(state, 'designCentre', speed === 'EMERGENCY' ? 5 : 2);
  const order: ManufacturingOrder = {
    id: `mfg_${blueprintId}_${state.currentDateIso}_${state.manufacturingQueue.length + 1}`,
    blueprintId,
    partType: bp.partType,
    units: count,
    speed,
    daysRemaining: days,
    totalDays: days,
    costUsd,
  };
  if (speed === 'EMERGENCY') {
    state.warehouseStock[blueprintId] = (state.warehouseStock[blueprintId] ?? 0) + count;
    order.daysRemaining = 0;
    order.totalDays = 0;
    addInboxEmail(state, {
      from: 'Manufacturing · Factory',
      role: 'Production',
      subject: `Emergency Manufacture · ${meta.label} x${count}`,
      body: `${count} unit ${meta.label} (Spec v${bp.specVersion}) diproduksi instan lewat jalur EMERGENCY (3.0x biaya) dan langsung masuk gudang.`,
      tag: 'R&D',
    });
    return {
      ok: true,
      message: `EMERGENCY: ${count} unit ${meta.label} Spec v${bp.specVersion} langsung masuk gudang ($${(costUsd / 1_000_000).toFixed(2)}M).`,
      order,
    };
  }
  state.manufacturingQueue.push(order);
  return {
    ok: true,
    message: `Order ${speed}: ${count} unit ${meta.label} Spec v${bp.specVersion} · ${days} hari · $${(costUsd / 1_000_000).toFixed(2)}M · slot pabrik ${slotUsage.busy + 1}/${slotUsage.slots} · spare gudang ${stockBefore + queuedBefore + count}/${stockCap}`,
    order,
  };
}

export function fitPartToCar(state: CareerStateV2, blueprintId: string, carIndex: 0 | 1): SimpleResult {
  const bp = state.partBlueprints.find((b) => b.id === blueprintId);
  if (!bp) return { ok: false, message: 'Blueprint tidak ditemukan.' };
  const carKey = carIndex === 1 ? 'car2' : 'car1';
  const carLabel = carIndex === 1 ? 'Car #2' : 'Car #1';
  const meta = PART_TYPE_META[bp.partType];
  if (state.fittedSpecs[carKey][bp.partType] === blueprintId) {
    return { ok: false, message: `${meta.label} Spec v${bp.specVersion} sudah terpasang di ${carLabel}.` };
  }
  const stock = getGarageSpares(state, blueprintId);
  if (stock < 1) {
    return { ok: false, message: `Stok spare ${meta.label} Spec v${bp.specVersion} habis — produksi dulu di Warehouse.` };
  }
  state.warehouseStock[blueprintId] = stock - 1;
  state.fittedSpecs[carKey][bp.partType] = blueprintId;
  return {
    ok: true,
    message: `${meta.label} Spec v${bp.specVersion} (rating ${bp.perfRating.toFixed(1)}) dipasang ke ${carLabel} · spare garasi sisa ${stock - 1}.`,
  };
}

// ===== Post-race damage =====
const DAMAGE_MAP: Array<{
  key: 'frontWing' | 'floor' | 'sidepods' | 'rearWing' | 'suspension';
  part: PartType;
}> = [
  { key: 'frontWing', part: 'FRONT_WING' },
  { key: 'rearWing', part: 'REAR_WING' },
  { key: 'floor', part: 'UNDERFLOOR' },
  { key: 'sidepods', part: 'SIDEPODS' },
  { key: 'suspension', part: 'SUSPENSION' },
];

export function applyPostRaceCarDamage(
  state: CareerStateV2,
  damages: PostRaceDamageInput[],
): PostRaceDamageResult {
  const result: PostRaceDamageResult = { destroyed: [], fallbacks: [], emergencyNeeded: [] };
  if (!Array.isArray(damages)) return result;
  const carKeys = ['car1', 'car2'] as const;
  for (let idx = 0; idx < 2; idx++) {
    const dmg = damages[idx];
    if (!dmg) continue;
    const carKey = carKeys[idx];
    const carLabel = `Car #${idx + 1}`;
    const partsToBreak: PartType[] = [];
    if (dmg.dnf) {
      for (const p of PART_TYPES) partsToBreak.push(p);
    } else {
      for (const m of DAMAGE_MAP) {
        if (Number(dmg[m.key]) < DAMAGE_THRESHOLD) partsToBreak.push(m.part);
      }
    }
    for (const partType of partsToBreak) {
      const meta = PART_TYPE_META[partType];
      const installedId = state.fittedSpecs[carKey][partType];
      if (!installedId) continue;
      const installedBp = state.partBlueprints.find((b) => b.id === installedId);
      const installedLabel = `${meta.label}${installedBp ? ` Spec v${installedBp.specVersion}` : ''}`;
      // TASK-07: 1 unit SPARE garasi untuk Spec terpasang otomatis terpakai saat part rusak/hancur.
      const stockBefore = getGarageSpares(state, installedId);
      state.warehouseStock[installedId] = Math.max(0, stockBefore - 1);
      result.destroyed.push(`${carLabel} · ${installedLabel}`);
      if (state.warehouseStock[installedId] > 0) continue;
      // Spare stock exhausted: try another blueprint of the same part with stock >= 1 as fallback.
      const candidates = state.partBlueprints
        .filter((b) => b.partType === partType && b.id !== installedId && getGarageSpares(state, b.id) >= 1)
        .sort((a, b) => {
          const aOld = a.season === 2026 ? 1 : 0;
          const bOld = b.season === 2026 ? 1 : 0;
          if (aOld !== bOld) return bOld - aOld;
          return b.specVersion - a.specVersion;
        });
      const fallback = candidates[0];
      if (fallback) {
        state.warehouseStock[fallback.id] = (state.warehouseStock[fallback.id] ?? 0) - 1;
        state.fittedSpecs[carKey][partType] = fallback.id;
        result.fallbacks.push(`${carLabel} · ${meta.label} → Spec v${fallback.specVersion} (fallback)`);
      } else {
        result.emergencyNeeded.push(`${carLabel} · ${installedLabel}`);
      }
    }
  }
  if (result.emergencyNeeded.length > 0) {
    addInboxEmail(state, {
      from: 'Manufacturing · Factory',
      role: 'Production',
      subject: 'EMERGENCY MANUFACTURE REQUIRED',
      body: `Stok spare habis setelah kerusakan balap. Produksi instan (EMERGENCY, 3.0x biaya) diperlukan untuk: ${result.emergencyNeeded.join(', ')}. Buka tab Cars → Warehouse & Fitting.`,
      tag: 'R&D',
    });
  }
  if (result.destroyed.length > 0) {
    addInboxEmail(state, {
      from: 'Race Team · Damage Report',
      role: 'Post-Race Report',
      subject: `Post-Race Damage Report · ${result.destroyed.length} Part Affected`,
      body: `Part rusak/hancur: ${result.destroyed.join(', ')}. Fallback terpasang: ${result.fallbacks.length ? result.fallbacks.join(', ') : '-'}. Butuh emergency manufacture: ${result.emergencyNeeded.length ? result.emergencyNeeded.join(', ') : '-'}.`,
      tag: 'R&D',
    });
  }
  return result;
}

// ===== Power Unit Pool =====
/** Lowest remaining condition (100 - wearPct) among the installed PU components of a car. */
export function getCarPuWearPct(state: CareerStateV2, carIndex: 0 | 1): number {
  const carKey = carIndex === 1 ? 'car2' : 'car1';
  const pool = state.puPool?.[carKey];
  if (!pool) return 100;
  let minCond = 100;
  let found = false;
  for (const type of PU_COMPONENT_TYPES) {
    const id = pool.installed?.[type];
    const comp = pool.components?.find((c) => c.id === id);
    if (!comp) continue;
    found = true;
    minCond = Math.min(minCond, 100 - comp.wearPct);
  }
  return found ? clampNum(minCond, 0, 100) : 100;
}

/**
 * Adds session wear to the installed PU components of both player cars.
 * Base wear: PRACTICE/QUALIFYING 1–3, SPRINT 3–4, RACE 5–7; scaled by coolingEfficiency & PU temp peak.
 */
export function applySessionPuWear(
  state: CareerStateV2,
  sessionKind: PuSessionKind,
  puTempPeak = 100,
): PuWearResult {
  const events: string[] = [];
  let lowCondition = false;
  const [minWear, maxWear] = PU_SESSION_WEAR[sessionKind] ?? PU_SESSION_WEAR.PRACTICE;
  const tempMult = 1 + (puTempPeak - 100) * 0.004;
  const carKeys = ['car1', 'car2'] as const;
  for (let idx = 0; idx < 2; idx++) {
    const carKey = carKeys[idx];
    const pool = state.puPool?.[carKey];
    if (!pool) continue;
    const profile = computeCarProfile(state, idx as 0 | 1);
    const coolDiv = Math.max(0.85, profile.coolingEfficiency);
    const lowList: string[] = [];
    for (const type of PU_COMPONENT_TYPES) {
      const comp = pool.components.find((c) => c.id === pool.installed[type]);
      if (!comp) continue;
      const unit = seededUnit(`${state.currentDateIso}:${carKey}:${type}:${sessionKind}`);
      const baseWear = minWear + unit * (maxWear - minWear);
      const wear = (baseWear / coolDiv) * tempMult;
      comp.wearPct = clampNum(comp.wearPct + wear, 0, 100);
      const cond = 100 - comp.wearPct;
      if (cond < 45) {
        lowCondition = true;
        lowList.push(`${PU_COMPONENT_LABELS[type]} ${cond.toFixed(0)}%`);
        events.push(`PU_FAILURE RISK · Car #${idx + 1} ${PU_COMPONENT_LABELS[type]} ${cond.toFixed(0)}% condition`);
      }
    }
    if (lowList.length > 0) {
      addInboxEmail(state, {
        from: 'Power Unit Department',
        role: 'Reliability',
        subject: `PU_FAILURE RISK · Car #${idx + 1}`,
        body: `Komponen Power Unit di bawah ambang aman 45%: ${lowList.join(', ')}. Risiko kegagalan meningkat & performa terderate — pertimbangkan swap komponen atau beli extra component (+10/+5 grid penalty).`,
        tag: 'RACE',
      });
    }
  }
  return { events, lowCondition };
}

export function swapPuComponent(
  state: CareerStateV2,
  carIndex: 0 | 1,
  type: PuComponentType,
  componentId: string,
): SimpleResult {
  const carKey = carIndex === 1 ? 'car2' : 'car1';
  const carLabel = carIndex === 1 ? 'Car #2' : 'Car #1';
  const pool = state.puPool?.[carKey];
  if (!pool) return { ok: false, message: 'PU pool tidak ditemukan.' };
  const comp = pool.components.find((c) => c.id === componentId);
  if (!comp) return { ok: false, message: 'Komponen tidak ada di pool.' };
  if (comp.type !== type) return { ok: false, message: 'Tipe komponen tidak cocok.' };
  if (pool.installed[type] === componentId) {
    return { ok: false, message: `${PU_COMPONENT_LABELS[type]} ini sudah terpasang.` };
  }
  pool.installed[type] = componentId;
  return {
    ok: true,
    message: `${carLabel}: ${PU_COMPONENT_LABELS[type]} ditukar ke ${componentId} (kondisi ${(100 - comp.wearPct).toFixed(0)}%).`,
  };
}

export function buyExtraPuComponent(
  state: CareerStateV2,
  carIndex: 0 | 1,
  type: PuComponentType,
): BuyExtraPuResult {
  const carKey = carIndex === 1 ? 'car2' : 'car1';
  const carLabel = carIndex === 1 ? 'Car #2' : 'Car #1';
  const pool = state.puPool?.[carKey];
  if (!pool) return { ok: false, message: 'PU pool tidak ditemukan.', gridPenaltyPlaces: 0 };
  if (!PU_COMPONENT_TYPES.includes(type)) {
    return { ok: false, message: 'Tipe komponen tidak valid.', gridPenaltyPlaces: 0 };
  }
  const cost = (PU_EXTRA_COST_M[type] ?? 0) * 1_000_000;
  if (state.balanceUsd < cost) {
    return {
      ok: false,
      message: `Kas tidak cukup (butuh $${(cost / 1_000_000).toFixed(2)}M).`,
      gridPenaltyPlaces: 0,
    };
  }
  const prev = pool.extraPurchased[type] ?? 0;
  recordExpenditure(state, cost, 'PU_EXTRA', true);
  const n = prev + 1;
  const id = `${carKey}_${type}_extra${n}`;
  pool.components.push({ id, type, wearPct: 0, isExtra: true });
  pool.extraPurchased[type] = n;
  // First extra component of a given type costs +10 grid places, every further one +5.
  const gridPenaltyPlaces = type === 'GBX' || prev > 0 ? 5 : 10;
  if (!state.pendingGridPenalty) state.pendingGridPenalty = { car1: 0, car2: 0 };
  state.pendingGridPenalty[carKey] += gridPenaltyPlaces;
  addInboxEmail(state, {
    from: 'FIA Technical Delegate',
    role: 'Sporting Regulations',
    subject: `PU Extra Component · ${carLabel} ${PU_COMPONENT_LABELS[type]} (+${gridPenaltyPlaces} Grid Places)`,
    body: `Komponen Power Unit ekstra #${n} (${PU_COMPONENT_LABELS[type]}) dibeli untuk ${carLabel} seharga $${(cost / 1_000_000).toFixed(2)}M (Cost Cap). Konsekuensi: +${gridPenaltyPlaces} posisi grid pada balapan berikutnya (total pending ${state.pendingGridPenalty[carKey]} places).`,
    tag: 'FIA',
  });
  return {
    ok: true,
    message: `Extra ${PU_COMPONENT_LABELS[type]} untuk ${carLabel} dibeli ($${(cost / 1_000_000).toFixed(2)}M) · +${gridPenaltyPlaces} grid places.`,
    gridPenaltyPlaces,
  };
}

/**
 * Clears pending PU grid penalties (called after the race weekend consumed them).
 * TASK-07: juga membersihkan flag Parc Fermé Pit-Lane Start yang sudah diterapkan di weekend ini.
 */
export function resetPendingGridPenalty(state: CareerStateV2): void {
  if (!state.pendingGridPenalty) state.pendingGridPenalty = { car1: 0, car2: 0 };
  state.pendingGridPenalty.car1 = 0;
  state.pendingGridPenalty.car2 = 0;
  if (!state.pendingPitLaneStart) state.pendingPitLaneStart = { car1: false, car2: false };
  state.pendingPitLaneStart.car1 = false;
  state.pendingPitLaneStart.car2 = false;
}

// ===== TASK-08: Profil teknis 24 sirkuit, briefing pre-weekend, correlation & berat mobil =====
export type CircuitProfileTag = 'LOW_DRAG_POWER' | 'BALANCED' | 'HIGH_DOWNFORCE' | 'THERMAL_WEAR';

export interface CircuitTechnicalProfile {
  round: number;
  tag: CircuitProfileTag;
  /** Kebutuhan downforce sirkuit (0..100) — untuk teks briefing & rekomendasi Auto-Engineer. */
  aeroNeedPct: number;
  /** Kebutuhan pendinginan (0..100) — gurun/kota panas & malam lembap paling tinggi. */
  coolingNeedPct: number;
  /** Faktor abrasivitas aspal (0.8 halus … 1.5 sangat abrasif) — estimasi keausan ban di briefing. */
  tyreWearFactor: number;
  /** Demand per atribut profil mobil (0..1) yang memengaruhi Auto-Engineer (TASK-06) & rekomendasi TD/HoA. */
  demand: Record<keyof CarPerformanceProfile, number>;
}

function prof(
  round: number,
  tag: CircuitProfileTag,
  aeroNeedPct: number,
  coolingNeedPct: number,
  tyreWearFactor: number,
  demand: Record<keyof CarPerformanceProfile, number>,
): CircuitTechnicalProfile {
  return { round, tag, aeroNeedPct, coolingNeedPct, tyreWearFactor, demand };
}

/** Profil teknis resmi 24 ronde kalender 2026 (map di file ini — `calendar2026.ts` tetap read-only). */
export const CIRCUIT_TECHNICAL_PROFILES: Record<number, CircuitTechnicalProfile> = {
  1: prof(1, 'BALANCED', 55, 45, 1.05, { lowSpeedCorner: 0.7, highSpeedDownforce: 0.65, straightTopSpeed: 0.75, dirtyAirTolerance: 0.7, coolingEfficiency: 0.45, tyrePreservation: 0.7 }),
  2: prof(2, 'LOW_DRAG_POWER', 60, 55, 1.0, { lowSpeedCorner: 0.55, highSpeedDownforce: 0.6, straightTopSpeed: 1, dirtyAirTolerance: 0.6, coolingEfficiency: 0.55, tyrePreservation: 0.65 }),
  3: prof(3, 'HIGH_DOWNFORCE', 90, 60, 1.25, { lowSpeedCorner: 0.7, highSpeedDownforce: 1, straightTopSpeed: 0.6, dirtyAirTolerance: 0.85, coolingEfficiency: 0.6, tyrePreservation: 1 }),
  4: prof(4, 'THERMAL_WEAR', 65, 95, 1.3, { lowSpeedCorner: 0.65, highSpeedDownforce: 0.7, straightTopSpeed: 0.8, dirtyAirTolerance: 0.6, coolingEfficiency: 1, tyrePreservation: 1 }),
  5: prof(5, 'LOW_DRAG_POWER', 55, 60, 0.9, { lowSpeedCorner: 0.5, highSpeedDownforce: 0.55, straightTopSpeed: 1, dirtyAirTolerance: 0.5, coolingEfficiency: 0.6, tyrePreservation: 0.5 }),
  6: prof(6, 'BALANCED', 60, 85, 1.15, { lowSpeedCorner: 0.7, highSpeedDownforce: 0.7, straightTopSpeed: 0.75, dirtyAirTolerance: 0.8, coolingEfficiency: 0.9, tyrePreservation: 0.85 }),
  7: prof(7, 'LOW_DRAG_POWER', 50, 55, 0.95, { lowSpeedCorner: 0.45, highSpeedDownforce: 0.4, straightTopSpeed: 1, dirtyAirTolerance: 0.45, coolingEfficiency: 0.55, tyrePreservation: 0.5 }),
  8: prof(8, 'HIGH_DOWNFORCE', 95, 40, 0.8, { lowSpeedCorner: 1, highSpeedDownforce: 0.8, straightTopSpeed: 0.25, dirtyAirTolerance: 0.7, coolingEfficiency: 0.4, tyrePreservation: 0.45 }),
  9: prof(9, 'HIGH_DOWNFORCE', 85, 70, 1.2, { lowSpeedCorner: 0.6, highSpeedDownforce: 0.95, straightTopSpeed: 0.65, dirtyAirTolerance: 0.9, coolingEfficiency: 0.7, tyrePreservation: 0.95 }),
  10: prof(10, 'BALANCED', 60, 65, 1.05, { lowSpeedCorner: 0.6, highSpeedDownforce: 0.65, straightTopSpeed: 0.8, dirtyAirTolerance: 0.55, coolingEfficiency: 0.65, tyrePreservation: 0.7 }),
  11: prof(11, 'HIGH_DOWNFORCE', 85, 50, 1.1, { lowSpeedCorner: 0.55, highSpeedDownforce: 1, straightTopSpeed: 0.75, dirtyAirTolerance: 0.8, coolingEfficiency: 0.5, tyrePreservation: 0.75 }),
  12: prof(12, 'LOW_DRAG_POWER', 70, 50, 1.0, { lowSpeedCorner: 0.45, highSpeedDownforce: 0.75, straightTopSpeed: 1, dirtyAirTolerance: 0.5, coolingEfficiency: 0.5, tyrePreservation: 0.6 }),
  13: prof(13, 'HIGH_DOWNFORCE', 90, 70, 1.25, { lowSpeedCorner: 0.95, highSpeedDownforce: 0.9, straightTopSpeed: 0.4, dirtyAirTolerance: 1, coolingEfficiency: 0.7, tyrePreservation: 1 }),
  14: prof(14, 'HIGH_DOWNFORCE', 88, 65, 1.2, { lowSpeedCorner: 0.9, highSpeedDownforce: 0.95, straightTopSpeed: 0.45, dirtyAirTolerance: 0.95, coolingEfficiency: 0.65, tyrePreservation: 0.95 }),
  15: prof(15, 'LOW_DRAG_POWER', 45, 60, 0.95, { lowSpeedCorner: 0.35, highSpeedDownforce: 0.35, straightTopSpeed: 1, dirtyAirTolerance: 0.5, coolingEfficiency: 0.6, tyrePreservation: 0.6 }),
  16: prof(16, 'HIGH_DOWNFORCE', 90, 60, 1.15, { lowSpeedCorner: 1, highSpeedDownforce: 0.85, straightTopSpeed: 0.35, dirtyAirTolerance: 0.95, coolingEfficiency: 0.6, tyrePreservation: 0.9 }),
  17: prof(17, 'LOW_DRAG_POWER', 55, 55, 0.9, { lowSpeedCorner: 0.6, highSpeedDownforce: 0.45, straightTopSpeed: 1, dirtyAirTolerance: 0.55, coolingEfficiency: 0.55, tyrePreservation: 0.55 }),
  18: prof(18, 'THERMAL_WEAR', 85, 100, 1.3, { lowSpeedCorner: 0.95, highSpeedDownforce: 0.85, straightTopSpeed: 0.4, dirtyAirTolerance: 0.95, coolingEfficiency: 1, tyrePreservation: 1 }),
  19: prof(19, 'BALANCED', 70, 65, 1.1, { lowSpeedCorner: 0.6, highSpeedDownforce: 0.8, straightTopSpeed: 0.8, dirtyAirTolerance: 0.65, coolingEfficiency: 0.65, tyrePreservation: 0.8 }),
  20: prof(20, 'THERMAL_WEAR', 60, 95, 1.05, { lowSpeedCorner: 0.55, highSpeedDownforce: 0.6, straightTopSpeed: 0.85, dirtyAirTolerance: 0.6, coolingEfficiency: 1, tyrePreservation: 0.7 }),
  21: prof(21, 'BALANCED', 65, 55, 1.05, { lowSpeedCorner: 0.65, highSpeedDownforce: 0.7, straightTopSpeed: 0.65, dirtyAirTolerance: 0.7, coolingEfficiency: 0.55, tyrePreservation: 0.75 }),
  22: prof(22, 'LOW_DRAG_POWER', 55, 45, 0.9, { lowSpeedCorner: 0.45, highSpeedDownforce: 0.4, straightTopSpeed: 1, dirtyAirTolerance: 0.45, coolingEfficiency: 0.45, tyrePreservation: 0.5 }),
  23: prof(23, 'THERMAL_WEAR', 75, 90, 1.45, { lowSpeedCorner: 0.6, highSpeedDownforce: 0.85, straightTopSpeed: 0.7, dirtyAirTolerance: 0.6, coolingEfficiency: 0.9, tyrePreservation: 1 }),
  24: prof(24, 'BALANCED', 65, 75, 1.05, { lowSpeedCorner: 0.6, highSpeedDownforce: 0.7, straightTopSpeed: 0.75, dirtyAirTolerance: 0.65, coolingEfficiency: 0.75, tyrePreservation: 0.8 }),
};

/** Profil teknis sebuah ronde (fallback BALANCED netral untuk ronde tak dikenal). */
export function getCircuitTechnicalProfile(round: number): CircuitTechnicalProfile {
  const found = CIRCUIT_TECHNICAL_PROFILES[round];
  if (found) return found;
  return prof(round, 'BALANCED', 60, 60, 1, {
    lowSpeedCorner: 0.65,
    highSpeedDownforce: 0.65,
    straightTopSpeed: 0.65,
    dirtyAirTolerance: 0.65,
    coolingEfficiency: 0.6,
    tyrePreservation: 0.65,
  });
}

/**
 * TASK-08: demand sirkuit untuk Auto-Engineer & TD/HoA = 50% heuristik TASK-06 (panjang/lap/sprint)
 * + 50% profil teknis ronde tsb. Dipakai `upcomingDemandWeights` & skor target `getLeadEngineerRecommendation`.
 */
export function demandForRound(r: UpcomingRoundBrief): Record<keyof CarPerformanceProfile, number> {
  const base = circuitDemand(r.trackLengthM, r.laps, r.isSprint, r.circuit);
  const profDemand = getCircuitTechnicalProfile(r.round).demand;
  const out = emptyDemand();
  for (const attr of PROFILE_ATTRS) out[attr] = clampNum(0.5 * base[attr] + 0.5 * profDemand[attr], 0, 1);
  return out;
}

// ===== TASK-08: Correlation risk (dihitung saat proyek dimulai, terbongkar di FP1) =====
/**
 * Risiko Correlation Mismatch (%) sebuah proyek R&D: base per intensitas, naik tajam saat
 * Wind Tunnel/CFD masih Lvl 1–2, turun saat Lvl 4–5. Mode RESEARCH setengah risiko (belum dibalap).
 */
export function computeCorrelationRiskPct(
  state: CareerStateV2,
  req: Pick<RdProjectRequest, 'mode' | 'intensity'>,
): number {
  let risk = req.intensity === 'RUSHED' ? 35 : req.intensity === 'INTENSE' ? 20 : 12;
  const wtLvl = state.facilities?.windTunnel?.lvl ?? 3;
  const cfdLvl = state.facilities?.cfdSimulator?.lvl ?? 3;
  risk += wtLvl <= 1 ? 16 : wtLvl === 2 ? 10 : wtLvl === 3 ? 4 : wtLvl === 4 ? 0 : -4;
  risk += cfdLvl <= 1 ? 12 : cfdLvl === 2 ? 7 : cfdLvl === 3 ? 3 : cfdLvl === 4 ? 0 : -3;
  if (req.mode === 'RESEARCH') risk *= 0.5;
  const reduction = specialistRating(state, 'HEAD_OF_AERO', 'aero') * .0018;
  return Math.round(clampNum(risk * (1 - reduction) + 60 * rdConditionPenalty(state), 2, 60));
}

/**
 * TASK-08: bongkar correlation mismatch saat mobil pertama turun di FP1.
 * Hanya check yang blueprintnya sudah selesai diproduksi (`careerClock.completeRdProject`)
 * yang dievaluasi — check yang belum selesai tetap menunggu FP1 berikutnya. Roll seeded per proyek:
 * bila gagal, rating blueprint dipotong 40–75% dari gain pabriknya dan issue dicatat + email Inbox.
 * Idempoten: check yang sudah dievaluasi dikeluarkan dari `pendingCorrelationChecks`.
 */
export function revealCorrelationAtFp1(state: CareerStateV2): CorrelationIssue[] {
  if (!Array.isArray(state.pendingCorrelationChecks)) state.pendingCorrelationChecks = [];
  if (!Array.isArray(state.correlationIssues)) state.correlationIssues = [];
  const revealed: CorrelationIssue[] = [];
  const remaining: typeof state.pendingCorrelationChecks = [];
  for (const check of state.pendingCorrelationChecks) {
    const bp = state.partBlueprints.find((b) => b.id === check.blueprintId);
    if (!bp) {
      remaining.push(check);
      continue;
    }
    const rollPct = seededUnit(`${check.projectId}:correlation:${check.blueprintId}`) * 100;
    if (rollPct >= check.correlationRiskPct) continue; // correlation OK — check selesai tanpa issue.
    const lossFrac = 0.4 + seededUnit(`${check.projectId}:correlation-loss:${check.blueprintId}`) * 0.35;
    const ratingBeforeCut = bp.perfRating;
    const ratingLost = Number(clampNum(check.factoryGain * lossFrac, 0.5, Math.max(0.5, ratingBeforeCut - 40)).toFixed(1));
    bp.perfRating = clampNum(ratingBeforeCut - ratingLost, 40, 100);
    const actualLost = Number((ratingBeforeCut - bp.perfRating).toFixed(1));
    const carsAffected: Array<'car1' | 'car2'> = [];
    if (state.fittedSpecs?.car1?.[check.partType] === bp.id) carsAffected.push('car1');
    if (state.fittedSpecs?.car2?.[check.partType] === bp.id) carsAffected.push('car2');
    const issue: CorrelationIssue = {
      id: `corr_${check.projectId}`,
      projectId: check.projectId,
      partType: check.partType,
      blueprintId: bp.id,
      season: bp.season,
      specVersion: bp.specVersion,
      factoryGain: check.factoryGain,
      actualGain: Number((check.factoryGain - actualLost).toFixed(1)),
      ratingLost: actualLost,
      ratingBeforeCut,
      correlationRiskPct: check.correlationRiskPct,
      intensity: check.intensity,
      status: 'MISMATCH',
      detectedRound: state.currentRound,
      detectedIso: state.currentDateIso,
      carsAffected,
      rolledBackCars: [],
    };
    state.correlationIssues.push(issue);
    revealed.push(issue);
    const meta = PART_TYPE_META[check.partType];
    addInboxEmail(state, {
      from: 'Aerodynamics · Correlation Desk',
      role: 'R&D Department',
      subject: `CORRELATION MISMATCH · ${meta.label} Spec v${bp.specVersion} (FP1)`,
      body: `Data FP1 membongkar ketidaksesuaian pabrik vs aspal pada ${meta.label} Spec v${bp.specVersion} (proyek ${check.intensity}, risiko semula ~${check.correlationRiskPct}%). Gain pabrik +${check.factoryGain.toFixed(1)} rating, aktual hanya +${issue.actualGain.toFixed(1)} (−${actualLost.toFixed(1)} rating, blueprint kini ${bp.perfRating.toFixed(1)}). Mobil terpasang: ${carsAffected.length ? carsAffected.join(', ') : '-'}. Pilihan di tab Cars → Development: rollback ke Spec lama (butuh spare garasi) atau jalankan Correlation Fix singkat (±5 hari, $0.90M).`,
      tag: 'R&D',
    });
  }
  state.pendingCorrelationChecks = remaining;
  return revealed;
}

/**
 * TASK-08: rollback satu mobil dari blueprint mismatched ke Spec sebelumnya (specVersion lebih rendah,
 * musim sama) via `fitPartToCar` — tetap menghormati stok spare garasi TASK-07 (tanpa stok = produksi dulu).
 */
export function rollbackMismatchedSpec(
  state: CareerStateV2,
  issueId: string,
  carIndex: 0 | 1,
): SimpleResult {
  const issue = (state.correlationIssues ?? []).find((i) => i.id === issueId);
  if (!issue) return { ok: false, message: 'Issue correlation tidak ditemukan.' };
  if (issue.status !== 'MISMATCH') {
    return { ok: false, message: `Issue correlation ini sudah berstatus ${issue.status} — rollback tidak tersedia.` };
  }
  const carKey = carIndex === 1 ? 'car2' : 'car1';
  const carLabel = carIndex === 1 ? 'Car #2' : 'Car #1';
  if (state.fittedSpecs?.[carKey]?.[issue.partType] !== issue.blueprintId) {
    return { ok: false, message: `${carLabel} tidak sedang memakai blueprint bermasalah ini (mungkin sudah di-rollback).` };
  }
  const prev = state.partBlueprints
    .filter((b) => b.partType === issue.partType && b.season === issue.season && b.specVersion < issue.specVersion)
    .sort((a, b) => b.specVersion - a.specVersion)[0];
  if (!prev) return { ok: false, message: 'Tidak ada Spec lama untuk rollback.' };
  const res = fitPartToCar(state, prev.id, carIndex);
  if (!res.ok) return res;
  if (!issue.rolledBackCars.includes(carKey)) issue.rolledBackCars.push(carKey);
  const allRolled = issue.carsAffected.length > 0 && issue.carsAffected.every((c) => issue.rolledBackCars.includes(c));
  if (allRolled) issue.status = 'ROLLED_BACK';
  return {
    ok: true,
    message: `${res.message} · Correlation ${issue.partType} Spec v${issue.specVersion} di-rollback di ${carLabel}${allRolled ? ' — issue ditutup (ROLLED_BACK)' : ''}.`,
  };
}

/** TASK-08: biaya & durasi proyek singkat Correlation Fix (jauh lebih pendek dari upgrade 18–48 hari TASK-06). */
export const CORRELATION_FIX_COST_USD = 900_000;
export const CORRELATION_FIX_DAYS = 5;

/**
 * TASK-08: mulai Correlation Fix — rating blueprint yang dipotong di FP1 dipulihkan setelah
 * `CORRELATION_FIX_DAYS` hari kalender (diterapkan `applyDueCorrelationFixes`, dipanggil UI hub).
 * Biaya langsung masuk Cost Cap via `recordExpenditure` seperti proyek R&D lain.
 */
export function startCorrelationFix(state: CareerStateV2, issueId: string): SimpleResult {
  const issue = (state.correlationIssues ?? []).find((i) => i.id === issueId);
  if (!issue) return { ok: false, message: 'Issue correlation tidak ditemukan.' };
  if (issue.status !== 'MISMATCH') {
    return { ok: false, message: `Issue correlation ini sudah berstatus ${issue.status} — fix tidak diperlukan.` };
  }
  if (state.balanceUsd < CORRELATION_FIX_COST_USD) {
    return { ok: false, message: `Kas tidak cukup untuk Correlation Fix (butuh $${(CORRELATION_FIX_COST_USD / 1_000_000).toFixed(2)}M).` };
  }
  recordExpenditure(state, CORRELATION_FIX_COST_USD, 'RND', true);
  issue.status = 'FIXING';
  issue.fixEndsIso = addDaysIso(state.currentDateIso, CORRELATION_FIX_DAYS);
  issue.fixCostUsd = CORRELATION_FIX_COST_USD;
  return {
    ok: true,
    message: `Correlation Fix dimulai untuk ${PART_TYPE_META[issue.partType].label} Spec v${issue.specVersion} · estimasi selesai ${issue.fixEndsIso} (±${CORRELATION_FIX_DAYS} hari) · $${(CORRELATION_FIX_COST_USD / 1_000_000).toFixed(2)}M. Rating blueprint dipulihkan begitu fix selesai.`,
  };
}

/** TASK-08: terapkan Correlation Fix yang sudah jatuh tempo (rating blueprint kembali, status CORRECTED). */
export function applyDueCorrelationFixes(state: CareerStateV2): CorrelationIssue[] {
  const done: CorrelationIssue[] = [];
  for (const issue of state.correlationIssues ?? []) {
    if (issue.status !== 'FIXING' || !issue.fixEndsIso || issue.fixEndsIso > state.currentDateIso) continue;
    const bp = state.partBlueprints.find((b) => b.id === issue.blueprintId);
    if (bp) bp.perfRating = clampNum(Math.min(bp.perfRating + issue.ratingLost, issue.ratingBeforeCut), 0, 100);
    issue.status = 'CORRECTED';
    done.push(issue);
    addInboxEmail(state, {
      from: 'Aerodynamics · Correlation Desk',
      role: 'R&D Department',
      subject: `CORRELATION FIXED · ${PART_TYPE_META[issue.partType].label} Spec v${issue.specVersion}`,
      body: `Correlation Fix selesai: ${PART_TYPE_META[issue.partType].label} Spec v${issue.specVersion}${bp ? ` dipulihkan ke rating ${bp.perfRating.toFixed(1)}` : ''} (+${issue.ratingLost.toFixed(1)} rating). Angka pabrik kini selaras dengan data aspal.`,
      tag: 'R&D',
    });
  }
  return done;
}

// ===== TASK-08: Berat mobil — ganti build & Bare Carbon =====
/** Ganti filosofi build berat (Standard/High-Strength/Lightweight). Bare Carbon ronde ini reset (cat baru). */
export function setCarWeightBuildChoice(state: CareerStateV2, choice: CarWeightBuildChoice): SimpleResult {
  const meta = CAR_WEIGHT_BUILD_META[choice];
  if (!meta) return { ok: false, message: 'Pilihan build berat tidak dikenal.' };
  state.weightProgram = normalizeWeightProgram(state.weightProgram);
  state.weightProgram.buildChoice = choice;
  state.weightProgram.bareCarbonThisRound = { car1: false, car2: false };
  syncCarWeightPhysicsFromState(state);
  return {
    ok: true,
    message: `Build berat → ${meta.label} (base ${meta.baseKg.toFixed(1)} kg, penalti mobil #1 ${getCarWeightPenaltySecPerLap(state, 0).toFixed(2)} dtk/lap). ${meta.note}`,
  };
}

/**
 * TASK-08: tombol darurat Bare Carbon / Kupas Cat — pangkas 1.2 kg gratis untuk satu mobil,
 * maksimal 1× per mobil per ronde (`advanceCareerRound` mereset), dengan harga −2 trust sponsor utama.
 */
export function applyBareCarbonStrip(state: CareerStateV2, carIndex: 0 | 1): SimpleResult {
  state.weightProgram = normalizeWeightProgram(state.weightProgram);
  const carKey = carIndex === 1 ? 'car2' : 'car1';
  const carLabel = carIndex === 1 ? 'Car #2' : 'Car #1';
  if (state.weightProgram.bareCarbonThisRound[carKey]) {
    return { ok: false, message: `Bare Carbon ${carLabel} sudah dipakai ronde ini (maksimal 1× per ronde) — cat baru tersedia mulai ronde berikutnya.` };
  }
  state.weightProgram.bareCarbonThisRound[carKey] = true;
  const sponsor = state.activeSponsors.find((s) => s.tier === 'TITLE') ?? state.activeSponsors[0];
  let trustNote = '';
  if (sponsor) {
    sponsor.trustPct = clampNum(sponsor.trustPct - BARE_CARBON_SPONSOR_TRUST_COST, 0, 100);
    trustNote = ` Trust sponsor utama (${sponsor.sponsorId}) −${BARE_CARBON_SPONSOR_TRUST_COST} → ${sponsor.trustPct.toFixed(0)}%.`;
  }
  syncCarWeightPhysicsFromState(state);
  return {
    ok: true,
    message: `Bare Carbon ${carLabel}: −1.2 kg gratis → kini ${getCarWeightKg(state, carIndex).toFixed(1)} kg (penalti ${getCarWeightPenaltySecPerLap(state, carIndex).toFixed(2)} dtk/lap).${trustNote}`,
  };
}

// ===== TASK-08: Pre-weekend briefing (H-2/H-1, Inbox + banner Home) =====
export interface WeekForecastDay {
  label: string;
  airTempC: number;
  trackTempC: number;
  rainChancePct: number;
}

export interface WeekBriefing {
  round: number;
  gp: string;
  circuit: string;
  startDate: string;
  isSprint: boolean;
  daysUntilRace: number;
  profileTag: CircuitProfileTag;
  aeroNeedPct: number;
  coolingNeedPct: number;
  tyreWearFactor: number;
  /** Akurasi prakiraan (%) mengikuti level fasilitas Operations & Scouting (`scouting`). */
  accuracyPct: number;
  forecasts: WeekForecastDay[];
  projectedPosition: number | null;
  lowSpareAlerts: number;
  puConditionCar1: number;
  puConditionCar2: number;
  car1WeightKg: number;
  car2WeightKg: number;
  penaltyCar1Sec: number;
  penaltyCar2Sec: number;
  pendingCorrelationChecks: number;
}

const DESERT_CLIMATES = new Set(['bahrain', 'saudi', 'jeddah', 'qatar', 'lusail', 'abudhabi', 'yasmarina', 'vegas', 'lasvegas', 'miami']);

function forecastBaseForRound(roundNum: number): { airBase: number; trackBoost: number; wetBasePct: number } {
  let info: ReturnType<typeof getRound> | null = null;
  try {
    info = getRound(roundNum);
  } catch {
    info = null;
  }
  const month = info ? Number(info.startDate.slice(5, 7)) || 6 : 6;
  const tod = info?.timeOfDay ?? 'DAY';
  let airBase = tod === 'NIGHT' ? 21 : tod === 'TWILIGHT' ? 24 : 27;
  if (month >= 6 && month <= 8) airBase += 4;
  if (month === 3 || month === 11) airBase -= 3;
  const desert = info ? DESERT_CLIMATES.has(info.climateKey.toLowerCase()) : false;
  if (desert) airBase += 6;
  const wetBasePct = desert ? 6 : month === 3 || month === 4 || month === 9 || month === 10 || month === 11 ? 55 : 30;
  return { airBase, trackBoost: tod === 'DAY' ? 13 : tod === 'TWILIGHT' ? 8 : 5, wetBasePct };
}

function profileAverage(profile: CarPerformanceProfile): number {
  const vals = PROFILE_ATTRS.map((a) => Number(profile[a]));
  return vals.reduce((s, v) => s + (Number.isFinite(v) ? v : 1), 0) / vals.length;
}

/** Estimasi posisi kualifikasi pemain dari profil mobil vs rating rival (checklist briefing). */
function projectedPositionFor(state: CareerStateV2): number | null {
  const rivals = Object.values(state.rivalTeamRatings ?? {});
  if (rivals.length === 0) return null;
  const mine = (profileAverage(computeCarProfile(state, 0)) + profileAverage(computeCarProfile(state, 1))) / 2;
  let ahead = 0;
  for (const r of rivals) if (profileAverage(r) > mine) ahead++;
  return ahead + 1;
}

/**
 * TASK-08: bangun briefing weekend berikutnya (murni, tanpa mutasi) — null bila ronde target
 * masih >2 hari lagi atau musim sudah selesai. Prakiraan 3 hari diturunkan seeded per ronde/musim,
 * lalu disusutkan ke klimatologi sesuai akurasi fasilitas Operations (`scouting`).
 */
export function getWeeklyBriefing(state: CareerStateV2): WeekBriefing | null {
  if (state.raceCompletedThisRound && state.currentRound >= 24) return null;
  const daysUntilRace = getDaysUntilRace(state);
  if (daysUntilRace > 2) return null;
  const targetRound = state.raceCompletedThisRound ? Math.min(24, state.currentRound + 1) : state.currentRound;
  let roundInfo: ReturnType<typeof getRound>;
  try {
    roundInfo = getRound(targetRound);
  } catch {
    return null;
  }
  const profile = getCircuitTechnicalProfile(targetRound);
  const opsLvl = state.facilities?.scouting?.lvl ?? 1;
  const accuracyPct = Math.round(clampNum(55 + opsLvl * 8, 55, 95));
  const base = forecastBaseForRound(targetRound);
  const sprint = Boolean(roundInfo.isSprint);
  const labels = ['Day 1 · FP', sprint ? 'Day 2 · Sprint/Quali' : 'Day 2 · Quali', 'Day 3 · Race'];
  const forecasts: WeekForecastDay[] = labels.map((label, d) => {
    const seed = `${state.seasonYear}:R${targetRound}:d${d + 1}`;
    const actualAir = base.airBase + (seededUnit(`${seed}:air`) - 0.5) * 6;
    const actualTrack = actualAir + base.trackBoost + seededUnit(`${seed}:track`) * 4;
    const actualRain = Math.pow(seededUnit(`${seed}:rain`), 2) * base.wetBasePct;
    const shrink = accuracyPct / 100;
    const climRain = base.wetBasePct * 0.4;
    return {
      label,
      airTempC: Math.round(actualAir * shrink + base.airBase * (1 - shrink)),
      trackTempC: Math.round(actualTrack * shrink + (base.airBase + base.trackBoost) * (1 - shrink)),
      rainChancePct: Math.round(actualRain * shrink + climRain * (1 - shrink)),
    };
  });
  const lowSpares = getLowSpareAlerts(state);
  return {
    round: targetRound,
    gp: roundInfo.gp,
    circuit: roundInfo.circuit,
    startDate: roundInfo.startDate,
    isSprint: sprint,
    daysUntilRace,
    profileTag: profile.tag,
    aeroNeedPct: profile.aeroNeedPct,
    coolingNeedPct: profile.coolingNeedPct,
    tyreWearFactor: profile.tyreWearFactor,
    accuracyPct,
    forecasts,
    projectedPosition: projectedPositionFor(state),
    lowSpareAlerts: lowSpares.length,
    // `getCarPuWearPct` mengembalikan kondisi terendah tersisa (%) komponen terpasang.
    puConditionCar1: getCarPuWearPct(state, 0),
    puConditionCar2: getCarPuWearPct(state, 1),
    car1WeightKg: getCarWeightKg(state, 0),
    car2WeightKg: getCarWeightKg(state, 1),
    penaltyCar1Sec: getCarWeightPenaltySecPerLap(state, 0),
    penaltyCar2Sec: getCarWeightPenaltySecPerLap(state, 1),
    pendingCorrelationChecks: Array.isArray(state.pendingCorrelationChecks) ? state.pendingCorrelationChecks.length : 0,
  };
}

/**
 * TASK-08: pastikan briefing H-2/H-1 terkirim sekali per ronde (kunci `<season>-R<round>` di
 * `lastBriefingKey`) sebagai email Inbox tag RACE. Dipanggil hub tiap render/continue — idempoten.
 * Banner Home membaca ulang `getWeeklyBriefing` sehingga selalu sinkron dengan email terakhir.
 */
export function ensurePreWeekendBriefing(state: CareerStateV2): boolean {
  const briefing = getWeeklyBriefing(state);
  if (!briefing) return false;
  const key = `${state.seasonYear}-R${briefing.round}`;
  if (state.lastBriefingKey === key) return false;
  state.lastBriefingKey = key;
  const fc = briefing.forecasts
    .map((f) => `${f.label}: udara ${f.airTempC}°C / aspal ${f.trackTempC}°C / hujan ${f.rainChancePct}%`)
    .join(' · ');
  const spareNote =
    briefing.lowSpareAlerts > 0
      ? `${briefing.lowSpareAlerts} part Spec terbaru berstok spare kritis (0–1) — cek Cars → Warehouse sebelum berangkat.`
      : 'Stok spare garasi semua part aman.';
  addInboxEmail(state, {
    from: 'Race Engineering · Strategy Desk',
    role: 'Track & Weather Briefing',
    subject: `PRE-WEEKEND BRIEFING · R${briefing.round} ${briefing.gp} (${briefing.daysUntilRace <= 0 ? 'race weekend dimulai' : `H-${briefing.daysUntilRace}`})`,
    body:
      `(a) Karakter trek ${briefing.circuit} — profil ${briefing.profileTag}: kebutuhan aero ${briefing.aeroNeedPct}/100, cooling ${briefing.coolingNeedPct}/100, abrasivitas aspal ×${briefing.tyreWearFactor.toFixed(2)} (estimasi keausan ban ${briefing.tyreWearFactor >= 1.25 ? 'TINGGI — siapkan opsi ban lebih keras/manajemen graining' : briefing.tyreWearFactor >= 1.1 ? 'sedang-tinggi' : 'rendah-sedang'}). ` +
      `(b) Prakiraan 3 hari (akurasi ~${briefing.accuracyPct}% dari fasilitas Operations): ${fc}. ` +
      `(c) Checklist tim: proyeksi start P${briefing.projectedPosition ?? '-'} · berat mobil ${briefing.car1WeightKg.toFixed(1)}/${briefing.car2WeightKg.toFixed(1)} kg (penalti ${briefing.penaltyCar1Sec.toFixed(2)}/${briefing.penaltyCar2Sec.toFixed(2)} dtk/lap) · kondisi PU terendah ${Math.min(briefing.puConditionCar1, briefing.puConditionCar2).toFixed(0)}% · ${spareNote} · ${briefing.pendingCorrelationChecks} correlation check menunggu FP1.`,
    tag: 'RACE',
  });
  return true;
}
