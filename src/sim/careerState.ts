import {
  careerStorageKeyForSlot,
  ensureSaveSlotsInitialized,
  getActiveSaveSlotId,
  getActiveSaveSlotMeta,
  removeSlotIsolatedData,
  setActiveSaveSlotId,
  syncSlotMetaFromCareer,
  type SaveSlotId,
} from './saveSlots';
import { ACTIVE_REGULATIONS } from '../config/regulations';
import type { CustomNameOverrideMap } from '../config/namingMode';
import { getRound } from '../config/calendar2026';
import type { CarPerformanceProfile } from '../types';
import { DRIVERS_DATABASE } from '../data/driversDatabase';
import { awardChampionFame, settleCommercialGP, type CommercialResult, type CommercialState } from './commercialEngine';
import { awardRaceXp, normalizeDriverGrowth } from './driverDevelopment';
import { applyRegenRollover, syncRegenDatabase, type RegenState } from './regenGenerator';
import {
  CAR_ENGINEERS_DATABASE,
  POWERTRAIN_HEADS_DATABASE,
  RACE_ENGINEERS_DATABASE,
  type CarEngineerRole,
  getCarEngineerById,
} from '../data/engineersDatabase';
import { getSponsorById, type SponsorTier } from '../data/sponsorsDatabase';
import { expireSponsorDeals } from './sponsorship';
import {
  DEFAULT_PLAYER_TEAM_SHORT,
  TEAM_FACILITY_KEYS,
  TEAM_SHORT_CODES,
  TEAMS_DATABASE,
  findTeamById,
  getTeamById,
  type TeamDbEntry,
  type TeamFacilityKey,
  type TeamFacilityLevels,
  type TeamLiveryColors,
  type TeamShort,
} from '../data/teamsDatabase';
import {
  applyPowertrainSeasonRollover,
  applyPowertrainSetup,
  defaultPowertrainFacilityLevel,
  defaultPowertrainProgramForTeam,
  evaluatePowertrainAduo,
  normalizeStoredPowertrainProgram,
  PU_SUPPLIERS,
  quotePowertrainSetup,
  syncPowertrainPhysicsFromState,
  type PowertrainChoice,
  type PowertrainProgramState,
} from './powertrainProgram';
import {
  applyCustomTeamSignings,
  resolveCustomTeamRoster,
  setupAffinityPct,
  type CustomTeamRosterOverride,
} from './customTeamSetup';
// TASK-22: perilaku AI Team Principal (hook race-end & rollover musim). Impor sirkular ini
// mengikuti pola `powertrainProgram` — kedua modul hanya memanggil fungsi saat runtime.
import {
  applyAiTeamPrincipalRaceEnd,
  applyPaddockCoalitionVotes,
  computeAiRegulationVotes,
  restoreAiMidSeasonSwaps,
  rolloverAiTeamPrincipals,
  runAiMidSeasonSwaps,
} from './aiTeamPrincipal';
import { expireExitUltimatums, raiseExitUltimatums } from './recruitment';
import {
  archiveSeasonInChampionshipBook,
  compareFiaCountback,
  createDefaultChampionshipBook,
  normalizeChampionshipBook,
  type ChampionshipBookState,
} from './driverHistory';
import {
  beginPaddockSeason,
  capturePaddockGala,
  createDefaultPaddockEventsState,
  ensurePaddockEvents,
  normalizePaddockEventsState,
  type PaddockEventsState,
} from './paddockEvents';

export const CAREER_SAVE_KEY_V2 = 'f1manager2026.career.v2';
export const CAREER_SAVE_KEY_V1 = 'f1manager2026.career.v1';

export const TEAM_SHORTS = TEAM_SHORT_CODES;

// ===== Car Development =====
export const PART_TYPES = ['FRONT_WING', 'REAR_WING', 'UNDERFLOOR', 'SIDEPODS', 'CHASSIS', 'SUSPENSION'] as const;
export type PartType = (typeof PART_TYPES)[number];

function normalizePartResearch(raw?: Partial<Record<PartType, number>> | null, total = 0): Record<PartType, number> {
  const points = {} as Record<PartType, number>;
  for (const part of PART_TYPES) {
    const value = raw?.[part];
    points[part] = typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;
  }
  const assigned = PART_TYPES.reduce((sum, part) => sum + points[part], 0);
  // Legacy saves tracked only a single research balance.
  if (Number.isFinite(total) && total > assigned + 1e-8) {
    for (const part of PART_TYPES) points[part] += (total - assigned) / PART_TYPES.length;
  }
  return points;
}

export interface PartTypeMeta {
  id: PartType;
  label: string;
  short: string;
  mapsTo: string;
  baseCostM: number;
  baseDays: number;
  unitCostM: number;
}

export const PART_TYPE_META: Record<PartType, PartTypeMeta> = {
  // TASK-06: baseDays disesuaikan durasi nyata per part (FW/RW 18–24d, SP/SU 24–32d, UF 30–40d, CH 38–48d).
  FRONT_WING: { id: 'FRONT_WING', label: 'Front Wing', short: 'FW', mapsTo: 'Low-Speed Corner', baseCostM: 1.2, baseDays: 22, unitCostM: 0.42 },
  REAR_WING: { id: 'REAR_WING', label: 'Rear Wing', short: 'RW', mapsTo: 'Straight Top Speed', baseCostM: 1.1, baseDays: 20, unitCostM: 0.38 },
  UNDERFLOOR: { id: 'UNDERFLOOR', label: 'Underfloor & Venturi', short: 'UF', mapsTo: 'High-Speed DF / Dirty Air', baseCostM: 1.8, baseDays: 36, unitCostM: 0.62 },
  SIDEPODS: { id: 'SIDEPODS', label: 'Sidepods & Cooling', short: 'SP', mapsTo: 'Cooling Efficiency', baseCostM: 1.3, baseDays: 28, unitCostM: 0.45 },
  CHASSIS: { id: 'CHASSIS', label: 'Chassis & Weight', short: 'CH', mapsTo: 'All-Round Balance (768 kg)', baseCostM: 2.1, baseDays: 44, unitCostM: 0.72 },
  SUSPENSION: { id: 'SUSPENSION', label: 'Suspension & Brakes', short: 'SU', mapsTo: 'Tyre Preservation', baseCostM: 1.4, baseDays: 28, unitCostM: 0.48 },
};

// ===== TASK-06: Fokus sub-atribut per part (Manual Sliders vs Auto-Delegate Engineer) =====
export type RdFocusMode = 'MANUAL' | 'AUTO_ENGINEER';

export interface RdFocusSubAttribute {
  key: string;
  label: string;
  hint: string;
  /** Atribut CarPerformanceProfile yang diboost saat porsi fokus sub-atribut ini besar. */
  profileAttr: keyof CarPerformanceProfile;
}

export const RD_FOCUS_SUB_ATTRIBUTES: Record<PartType, readonly RdFocusSubAttribute[]> = {
  FRONT_WING: [
    { key: 'FW_LOW_SPEED_DF', label: 'Low-Speed Downforce', hint: 'Bite di tikungan lambat & keluar hairpin', profileAttr: 'lowSpeedCorner' },
    { key: 'FW_DRAG_EFFICIENCY', label: 'Drag Efficiency', hint: 'Kurangi drag untuk top speed lintasan lurus', profileAttr: 'straightTopSpeed' },
    { key: 'FW_BALANCE_SENSITIVITY', label: 'Balance Sensitivity', hint: 'Stabilitas saat mengikuti mobil lain (dirty air)', profileAttr: 'dirtyAirTolerance' },
  ],
  REAR_WING: [
    { key: 'RW_TOP_SPEED', label: 'Straight Top Speed', hint: 'Efisiensi DRS & kecepatan puncak', profileAttr: 'straightTopSpeed' },
    { key: 'RW_HIGH_SPEED_STABILITY', label: 'High-Speed Stability', hint: 'Stabilitas tikungan cepat', profileAttr: 'highSpeedDownforce' },
    { key: 'RW_LOW_SPEED_GRIP', label: 'Low-Speed Grip', hint: 'Traksi keluar tikungan lambat', profileAttr: 'lowSpeedCorner' },
  ],
  UNDERFLOOR: [
    { key: 'UF_HIGH_SPEED_DF', label: 'High-Speed Downforce', hint: 'Downforce venturi di tikungan cepat', profileAttr: 'highSpeedDownforce' },
    { key: 'UF_DIRTY_AIR', label: 'Dirty Air Tolerance', hint: 'Konsistensi saat berada di belakang mobil lain', profileAttr: 'dirtyAirTolerance' },
    { key: 'UF_LOW_SPEED_TRACTION', label: 'Low-Speed Traction', hint: 'Traksi mekanis keluar tikungan lambat', profileAttr: 'lowSpeedCorner' },
  ],
  SIDEPODS: [
    { key: 'SP_COOLING', label: 'Cooling Efficiency', hint: 'Pendinginan PU & brake di cuaca panas', profileAttr: 'coolingEfficiency' },
    { key: 'SP_THERMAL_STABILITY', label: 'Thermal Stability', hint: 'Menjaga suhu ban & PU di stint panjang', profileAttr: 'tyrePreservation' },
    { key: 'SP_PACKAGING_DRAG', label: 'Packaging Drag', hint: 'Ram-efek sidepod untuk top speed', profileAttr: 'straightTopSpeed' },
  ],
  CHASSIS: [
    { key: 'CH_BALANCE', label: 'All-Round Balance', hint: 'Keseimbangan menyeluruh lintasan', profileAttr: 'lowSpeedCorner' },
    { key: 'CH_LIGHTWEIGHT', label: 'Lightweight Efficiency', hint: 'Distribusi massa untuk top speed', profileAttr: 'straightTopSpeed' },
    { key: 'CH_HIGH_SPEED_GRIP', label: 'High-Speed Grip', hint: 'Kekakuan chassis di tikungan cepat', profileAttr: 'highSpeedDownforce' },
  ],
  SUSPENSION: [
    { key: 'SU_TRACTION', label: 'Traction', hint: 'Traksi keluar tikungan lambat', profileAttr: 'lowSpeedCorner' },
    { key: 'SU_TYRE_PRESERVATION', label: 'Tyre Preservation', hint: 'Minim degradasi ban di stint race', profileAttr: 'tyrePreservation' },
    { key: 'SU_BUMP_ABSORPTION', label: 'Bump Absorption', hint: 'Menyerap kerb & bump di tikungan cepat', profileAttr: 'highSpeedDownforce' },
  ],
};

/** TASK-06: fokus sub-atribut yang tersimpan per blueprint hasil proyek R&D (blueprintId → profil). */
export interface RdPartFocusProfile {
  blueprintId: string;
  partType: PartType;
  /** key sub-atribut → share 0..1 (total 1). */
  shares: Record<string, number>;
}

/** TASK-06: laporan kelemahan mobil pasca-balapan dari seorang pembalap. */
export interface RdDriverFeedbackEntry {
  id: string;
  round: number;
  season: number;
  dateIso: string;
  driverId: string;
  driverLabel: string;
  partType: PartType;
  areaLabel: string;
  focusKey: string;
  quote: string;
  accuracyPct: number;
  accurate: boolean;
}

export type RdMode = 'DESIGN' | 'RESEARCH';
export type RdIntensity = 'NORMAL' | 'INTENSE' | 'RUSHED';
export type MfgSpeed = 'NORMAL' | 'RUSH' | 'EMERGENCY';

export interface PartBlueprint {
  id: string;
  partType: PartType;
  specVersion: number;
  season: number;
  perfRating: number; // 0..100 (50 = 1.000x baseline, 100 = 1.150x)
  createdAtIso: string;
}

export interface RdProject {
  id: string;
  partType: PartType;
  mode: RdMode;
  season: number;
  engineersAllocated: number;
  intensity: RdIntensity;
  costUsd: number;
  wtRuns: number;
  cfdRuns: number;
  totalDays: number;
  daysRemaining: number;
  targetSpecVersion: number;
  perfGain: number;
  startedIso: string;
  /** TASK-06: mode fokus sub-atribut (Manual Sliders vs Auto-Delegate Engineer). */
  focusMode?: RdFocusMode;
  /** TASK-06: porsi fokus sub-atribut final (key → share 0..1, total 1). */
  focusShares?: Record<string, number>;
  /** TASK-06: estimasi tanggal selesai proyek (ISO yyyy-mm-dd). */
  etaIso?: string;
  /** TASK-08: risiko Correlation Mismatch (%) saat proyek dimulai (WT/CFD Lvl 1–2 & RUSHED menaikkan risiko). */
  correlationRiskPct?: number;
}

export interface ManufacturingOrder {
  id: string;
  blueprintId: string;
  partType: PartType;
  units: number;
  speed: MfgSpeed;
  daysRemaining: number;
  totalDays: number;
  costUsd: number;
}

/**
 * TASK-07: Parc Fermé breach — mobil yang terpaksa berganti ke Spec part berbeda setelah
 * Qualifying wajib start dari pit lane pada balapan berikutnya (per mobil).
 */
export interface PendingPitLaneStart {
  car1: boolean;
  car2: boolean;
}

// ===== TASK-08: Berat mobil 768 kg, Bare Carbon, Correlation Issue & Pre-Weekend Briefing =====
/** Pilihan filosofi konstruksi bobot mobil pemain (tab Cars → Development). */
export type CarWeightBuildChoice = 'STANDARD' | 'HIGH_STRENGTH' | 'LIGHTWEIGHT';

export interface CarWeightProgramState {
  buildChoice: CarWeightBuildChoice;
  /** Bare Carbon (kupas cat, −1.2 kg) per mobil — hanya 1× per ronde, direset `advanceCareerRound`. */
  bareCarbonThisRound: { car1: boolean; car2: boolean };
}

/** Cek correlation yang menunggu pembuktian di FP1 berikutnya (`revealCorrelationAtFp1` di carDevelopment). */
export interface PendingCorrelationCheck {
  projectId: string;
  partType: PartType;
  blueprintId: string;
  season: number;
  targetSpecVersion: number;
  /** Estimasi gain pabrik (rating) proyek saat dimulai. */
  factoryGain: number;
  correlationRiskPct: number;
  intensity: RdIntensity;
  startedIso: string;
}

export type CorrelationIssueStatus = 'MISMATCH' | 'FIXING' | 'CORRECTED' | 'ROLLED_BACK';

/** Correlation Mismatch yang sudah terbongkar di FP1 (angka pabrik vs aspal tidak cocok). */
export interface CorrelationIssue {
  id: string;
  projectId: string;
  partType: PartType;
  blueprintId: string;
  season: number;
  specVersion: number;
  /** Gain estimasi pabrik (rating) vs gain aktual setelah mismatch (rating). */
  factoryGain: number;
  actualGain: number;
  ratingLost: number;
  ratingBeforeCut: number;
  correlationRiskPct: number;
  intensity: RdIntensity;
  status: CorrelationIssueStatus;
  detectedRound: number;
  detectedIso: string;
  /** Mobil yang saat reveal sedang memakai blueprint bermasalah ('car1' | 'car2'). */
  carsAffected: Array<'car1' | 'car2'>;
  rolledBackCars: Array<'car1' | 'car2'>;
  fixEndsIso?: string;
  fixCostUsd?: number;
}

export interface AtrPeriodState {
  periodIndex: number; // 1..6
  periodStartIso: string;
  allocationPct: number; // 70..125 before sanctions
  totalWtRuns: number;
  remainingWtRuns: number;
  totalCfdRuns: number;
  remainingCfdRuns: number;
  lastResetIso: string;
}

// ===== Power Unit Pool =====
export const PU_COMPONENT_TYPES = ['ICE', 'TC', 'MGUK', 'ES', 'CE', 'GBX'] as const;
export type PuComponentType = (typeof PU_COMPONENT_TYPES)[number];

export const PU_FREE_QUOTA: Record<PuComponentType, number> = {
  ICE: 4,
  TC: 4,
  MGUK: 3,
  ES: 3,
  CE: 3,
  GBX: 4,
};

export const PU_COMPONENT_LABELS: Record<PuComponentType, string> = {
  ICE: 'ICE',
  TC: 'Turbo',
  MGUK: 'MGU-K',
  ES: 'Energy Store',
  CE: 'Control Electronics',
  GBX: 'Gearbox (RNC)',
};

export const PU_EXTRA_COST_M: Record<PuComponentType, number> = {
  ICE: 2.5,
  TC: 2.0,
  MGUK: 2.2,
  ES: 1.6,
  CE: 1.5,
  GBX: 1.2,
};

export interface PuComponent {
  id: string;
  type: PuComponentType;
  wearPct: number; // 0 = new, 100 = dead (condition = 100 - wearPct)
  isExtra: boolean;
}

export interface CarPuPool {
  components: PuComponent[];
  installed: Record<PuComponentType, string>;
  extraPurchased: Record<PuComponentType, number>;
}

// ===== Roster, Staff & Contracts =====
export interface GardeningLeaveEntry {
  engineerId: string;
  kind: 'CAR' | 'RACE';
  role: CarEngineerRole | 'RACE_ENGINEER';
  targetSlot: string; // 'TECHNICAL_DIRECTOR' | 'HEAD_OF_AERO' | 'CHIEF_DESIGNER' | 'car1' | 'car2'
  daysRemaining: number;
  totalDays: number;
  startedIso: string;
}

export interface ActiveScout {
  id: string;
  targetId: string;
  targetKind: 'DRIVER' | 'CAR_ENGINEER' | 'RACE_ENGINEER';
  daysRemaining: number;
  totalDays: number;
  startedIso: string;
}

export interface ScoutReport {
  targetId: string;
  targetKind: 'DRIVER' | 'CAR_ENGINEER' | 'RACE_ENGINEER';
  complete: boolean;
  scoutedIso: string;
  revealedOvr: number;
}

export type NegotiationStatus = 'PENDING' | 'COUNTERED' | 'ACCEPTED' | 'REJECTED' | 'CLOSED';
export type OfferRole = 'STAR' | 'EQUAL' | 'SUPPORT';

export interface DriverNegotiation {
  id: string;
  driverId: string;
  role: 'MAIN' | 'RESERVE' | 'ACADEMY';
  seat?: 1 | 2;
  offerSalaryM: number;
  offerYears: number;
  signingBonusM: number;
  offerRole: OfferRole;
  countersRemaining: number;
  status: NegotiationStatus;
  counterSalaryM?: number;
  counterBonusM?: number;
  feedback: string;
  createdIso: string;
}

// ===== Sponsorship & PR =====
export interface ActiveSponsorState {
  endSeason?: number;
  lowTrustRound?: number;
  fameBonusPct?: number;
  tier: SponsorTier;
  sponsorId: string;
  signedIso: string;
  trustPct: number; // 0..100
  weekendsEvaluated: number;
  streakPoints: number;
}

export interface PendingObligation {
  id: string;
  sponsorId: string;
  title: string;
  payUsd: number;
  dueIso: string;
  raceRound: number;
  resolved: 'PENDING' | 'ATTENDED' | 'SKIPPED' | 'EXPIRED';
}

export type InboxTag = 'SPONSOR' | 'R&D' | 'FIA' | 'RACE' | 'BOARD' | 'SCOUT' | 'CONTRACT';

export interface InboxEmail {
  id: string;
  dateIso: string;
  from: string;
  role: string;
  subject: string;
  body: string;
  tag: InboxTag;
  unread: boolean;
}

// ===== Facilities & Progression =====
export type FacilityId =
  | 'designCentre'
  | 'windTunnel'
  | 'cfdSimulator'
  | 'raceSimulator'
  | 'pitCrew'
  | 'scouting'
  | 'hospitality'
  | 'powertrainDyno';

export const FACILITY_IDS: FacilityId[] = [
  'designCentre',
  'windTunnel',
  'cfdSimulator',
  'raceSimulator',
  'pitCrew',
  'scouting',
  'hospitality',
  'powertrainDyno',
];

export const FACILITY_META: Record<FacilityId, { name: string; effect: string }> = {
  designCentre: { name: 'Design Centre', effect: 'Parallel R&D project slots (1 per level) & faster project speed' },
  windTunnel: { name: 'Wind Tunnel', effect: 'ATR wind-tunnel aero gain & correlation accuracy' },
  cfdSimulator: { name: 'CFD Simulator', effect: 'CFD aero gain & dirty-air efficiency' },
  raceSimulator: { name: 'Race Simulator', effect: 'Driver setup confidence & feeder progression' },
  pitCrew: { name: 'Pit Crew Training Hub', effect: 'Faster 3D pit stops (base stationary time)' },
  scouting: { name: 'Operations & Scouting', effect: 'Parallel scouts & Junior Academy capacity' },
  hospitality: { name: 'Hospitality & Media', effect: 'PR obligation income & reputation gain' },
  powertrainDyno: {
    name: 'Powertrain & Dyno Centre',
    effect: 'TASK-05: In-House PU division — dyno hours (4 axis R&D), Works Packaging Synergy Lvl 3+, customer PU supply Lvl 3–5 (Lvl 0 = belum dibuka, buka $35M luar-cap)',
  },
};

export interface FacilityState {
  id: FacilityId;
  lvl: number;
  max: number;
  cond: number; // 0..100
}

export interface DriverProgressEntry {
  potential?: number;
  raceXp?: number;
  f2BottomStreak?: number;
  slHistory?: LicenceEntry[];
  ovr: number;
  pace: number;
  racecraft: number;
  smoothness: number;
  superLicencePts: number;
  age: number;
  feederPts: number;
  loanStarts?: number;
}

export type ExpenditureCategory =
  | 'RND'
  | 'MANUFACTURING'
  | 'CRASH_REPAIR'
  | 'PU_EXTRA'
  | 'FACILITY'
  | 'FACILITY_UPGRADE'
  | 'PR'
  | 'DRIVER_SALARY'
  | 'DRIVER_BUYOUT'
  | 'CAR_ENGINEER_SALARY'
  | 'CAR_ENGINEER_BUYOUT'
  | 'RACE_ENGINEER_SALARY'
  | 'RACE_ENGINEER_BUYOUT'
  | 'POWERTRAIN'
  | 'OPERATIONS';

// ===== TASK-03: Mode B — Create 12th Team (grid 12 tim / 24 mobil) =====
export const CUSTOM_TEAM_PRESET_IDS = [
  'UNDERDOG', 'MIDFIELD', 'BILLIONAIRE', 'FACTORY_WORKS', 'YOUTH_ACADEMY', 'FALLEN_GIANT',
] as const;
export type CustomTeamPresetId = (typeof CUSTOM_TEAM_PRESET_IDS)[number];

export interface CustomTeamPreset {
  id: CustomTeamPresetId;
  label: string;
  /** Kas awal modal pemilik (tetap tunduk Cost Cap FIA $215M untuk belanja operasional). */
  startingBalanceUsd: number;
  reputation: number;
  boardConfidence: number;
  objectiveText: string;
  carRating: number;
  blurb: string;
  /** `WORKS` = pabrikan baru: In-House + dyno Lvl 2 tanpa sewa PU (kosong = CUSTOMER). */
  puStatus?: TeamDbEntry['puStatus'];
  /** Fasilitas yang mulai di atas Lvl 1 (kosong = semua klasik Lvl 1). */
  facilityLevels?: Partial<TeamFacilityLevels>;
  /** Kondisi (%) fasilitas di `facilityLevels` (kosong = 100). */
  facilityCondPct?: number;
}

export const CUSTOM_TEAM_PRESETS: Record<CustomTeamPresetId, CustomTeamPreset> = {
  UNDERDOG: {
    id: 'UNDERDOG',
    label: 'Underdog Privateer',
    startingBalanceUsd: 22_000_000,
    reputation: 30,
    boardConfidence: 55,
    objectiveText: 'Posisi 10 atau lebih tinggi',
    carRating: 72,
    blurb: 'Kas $22M · Rep 30 · sisa tipis setelah sewa mesin, bangun dari Lvl 1.',
  },
  MIDFIELD: {
    id: 'MIDFIELD',
    label: 'Midfield Challenger',
    startingBalanceUsd: 35_000_000,
    reputation: 48,
    boardConfidence: 55,
    objectiveText: 'Posisi 8 atau lebih tinggi',
    carRating: 78,
    blurb: 'Kas $35M · Rep 48 · target papan tengah konstruktor.',
  },
  BILLIONAIRE: {
    id: 'BILLIONAIRE',
    label: 'Billionaire Takeover',
    startingBalanceUsd: 75_000_000,
    reputation: 62,
    boardConfidence: 65,
    objectiveText: 'Posisi 6 atau lebih tinggi',
    carRating: 83,
    blurb: 'Kas modal luar-cap $75M · Rep 62 · percepat bangun fasilitas & rekrut bintang.',
  },
  FACTORY_WORKS: {
    id: 'FACTORY_WORKS',
    label: 'Factory Works Entry',
    startingBalanceUsd: 65_000_000,
    reputation: 58,
    boardConfidence: 60,
    objectiveText: 'Posisi 7 atau lebih tinggi',
    carRating: 77,
    blurb: 'Mesin sendiri · Dyno Lvl 2 · tanpa biaya sewa PU.',
    puStatus: 'WORKS',
  },
  YOUTH_ACADEMY: {
    id: 'YOUTH_ACADEMY',
    label: 'Youth Academy Project',
    startingBalanceUsd: 28_000_000,
    reputation: 42,
    boardConfidence: 58,
    objectiveText: 'Posisi 9 atau lebih tinggi',
    carRating: 75,
    blurb: 'Skuad talenta muda · Scouting & Simulator Lvl 2.',
    facilityLevels: { scouting: 2, raceSimulator: 2 },
  },
  FALLEN_GIANT: {
    id: 'FALLEN_GIANT',
    label: 'Fallen Giant Revival',
    startingBalanceUsd: 26_000_000,
    reputation: 72,
    boardConfidence: 52,
    objectiveText: 'Posisi 6 atau lebih tinggi',
    carRating: 75,
    blurb: 'Nama besar · Design Centre & Wind Tunnel Lvl 2, tapi kondisi tua 55%.',
    facilityLevels: { designCentre: 2, windTunnel: 2 },
    facilityCondPct: 55,
  },
};

/** Identitas Tim ke-12 (Mode B) yang disimpan di `CareerStateV2.customTeam`. */
export interface CustomTeamIdentity {
  name: string;
  shortName: string;
  parodyName: string;
  parodyShortName: string;
  /** Singkatan 3 huruf unik (tidak boleh sama dengan 11 tim F1 2026). */
  short: string;
  base: string;
  /** 3 warna livery: primary = warna identitas HUD, secondary, accent. */
  livery: TeamLiveryColors;
  preset: CustomTeamPresetId;
}

/** Input draft wizard Mode B (Create 12th Team). */
export interface CustomTeamInput {
  name: string;
  short: string;
  parodyName?: string;
  parodyShortName?: string;
  shortName?: string;
  base?: string;
  primary: string;
  secondary: string;
  accent: string;
}

// ===== TASK-04: Customer TRC (Gearbox + Suspension Pabrikan) vs Full Works =====
/** Paket Technical Regulations Customer: beli gearbox + suspension jadi, atau desain mandiri. */
export type TrcSupplyMode = 'FULL_WORKS' | 'CUSTOMER_TRC';
export const TRC_SUPPLY_MODES: readonly TrcSupplyMode[] = ['FULL_WORKS', 'CUSTOMER_TRC'];

/** Penghematan Cost Cap per musim untuk paket Customer TRC ($15M–$20M). */
export const TRC_CUSTOMER_COST_CAP_SAVING_M = 16;
/** Slot Design Centre tambahan saat Customer TRC (slot gearbox/suspensi dibebaskan untuk Aero/Floor). */
export const TRC_CUSTOMER_EXTRA_RD_SLOTS = 1;

export const TRC_MODE_LABELS: Record<TrcSupplyMode, string> = {
  FULL_WORKS: 'Full Works · Desain Mandiri',
  CUSTOMER_TRC: 'Customer TRC · Gearbox + Suspension Pabrikan',
};

/** Status program TRC tim pemain (disimpan di `CareerStateV2.trcProgram`). */
export interface TrcProgramState {
  mode: TrcSupplyMode;
  /** Short code tim pemasok ber-status WORKS (hanya saat `CUSTOMER_TRC`). */
  supplierTeamId: TeamShort | null;
  /** Musim saat mode aktif mulai berlaku. */
  activeSinceSeason: number;
  /** Perubahan yang diantrikan untuk awal musim berikutnya (mis. transisi ke Full Works). */
  pendingMode: TrcSupplyMode | null;
  pendingSupplierTeamId: TeamShort | null;
}

/** Pilihan TRC dari New Career Wizard (opsional; `null` = pakai bawaan tim). */
export interface TrcChoice {
  mode: TrcSupplyMode;
  supplierTeamId?: string | null;
}

export interface TrcSwitchResult {
  ok: boolean;
  message: string;
}

// ===== TASK-09: Inovasi Grey Area / Celah Regulasi, Kecurangan 3 Tier & Heat Meter FIA =====
export const GREY_AREA_TIER_IDS: readonly GreyAreaTier[] = ['LEGAL_LOOPHOLE', 'GREY_AREA_EXPLOIT', 'ILLICIT_TRICK'];
export type GreyAreaTier = 'LEGAL_LOOPHOLE' | 'GREY_AREA_EXPLOIT' | 'ILLICIT_TRICK';
export type GreyAreaMode = 'SUBTLE' | 'FULL_BLAST';
export type GreyAreaInnovationStatus =
  | 'ACTIVE'
  | 'WITHDRAWN'
  | 'COPIED'
  | 'BANNED_NEXT_SEASON'
  | 'BANNED_TD'
  | 'DSQ_ILLICIT';
export type GreyAreaSourceRole = 'TECHNICAL_DIRECTOR' | 'HEAD_OF_AERO' | 'CHIEF_DESIGNER';

export interface GreyAreaInnovation {
  id: string;
  tier: GreyAreaTier;
  /** Nama inovasi rahasia dari TD / HoA / Chief Designer. */
  title: string;
  /** Konsep teknis singkat yang ditawarkan engineer sumber. */
  concept: string;
  partType: PartType;
  sourceRole: GreyAreaSourceRole;
  sourceEngineerId: string;
  sourceEngineerName: string;
  /** Gain penuh tier dalam detik/lap (sudah diskalakan profil sirkuit saat diambil). */
  lapGainSec: number;
  /** Gain efektif yang dipakai fisika: FULL BLAST = penuh, SUBTLE = hanya Q3/overtake (~50%). */
  effectiveLapGainSec: number;
  mode: GreyAreaMode;
  status: GreyAreaInnovationStatus;
  /** Heat Meter FIA 0..100. */
  heatPct: number;
  startedSeason: number;
  startedRound: number;
  /** Nomor seri ronde absolut lintas musim (`seasonYear * 24 + round - 1`). */
  startedAbsRound: number;
  /** Legal Loophole ditiru rival 4–6 seri kemudian (nomor seri absolut). */
  copyAtAbsRound: number | null;
  /** Laju Heat/race mentah mode SUBTLE (4–7%) & FULL BLAST (18–25%) sebelum reduksi Clever Packaging. */
  subtleHeatPerRace: number;
  fullBlastHeatPerRace: number;
  /** Reduksi laju Heat dari skill Clever Packaging TD & CD (25–40%). */
  packagingHeatReductionPct: number;
  /** Email rumor FIA >= 65% sudah dikirim (hanya sekali per inovasi). */
  rumorMailSent: boolean;
  /** V4-14: dinyatakan 100% legal oleh FIA (Heat terkunci 0, kebal TD/DSQ). */
  fiaCleared?: boolean;
  roundsActive: number;
  endedSeason?: number;
  endedRound?: number;
  note?: string;
}

export interface GreyAreaTdBanEntry {
  partType: PartType;
  season: number;
  round: number;
  title: string;
}

export interface GreyAreaSuspiciousRival {
  teamShort: string;
  jumpPct: number;
  detectedSeason: number;
  detectedRound: number;
  /** V4-14: kekuatan bukti 0..100 & part yang dicurigai. */
  evidencePct: number;
  suspectedPart: PartType;
}

/** V4-14: konsep rahasia yang menunggu keputusan pemain (maks 7 hari). */
export interface GreyAreaDiscovery {
  id: string;
  tier: GreyAreaTier;
  title: string;
  concept: string;
  partType: PartType;
  sourceRole: GreyAreaSourceRole;
  sourceEngineerId: string;
  sourceEngineerName: string;
  lapGainSec: number;
  subtleHeatPerRace: number;
  fullBlastHeatPerRace: number;
  packagingHeatReductionPct: number;
  prototypeDays: number;
  prototypeCostM: number;
  createdIso: string;
  expiresIso: string;
  fromNewRegulation: boolean;
  /** FIA sudah menjawab klarifikasi: legal, tinggal dibuat prototipenya. */
  fiaCleared: boolean;
}

/** V4-14: prototipe rahasia yang sedang dibuat. */
export interface GreyAreaPrototype extends GreyAreaDiscovery {
  startedIso: string;
  completesIso: string;
  mode: GreyAreaMode;
}

export type GreyAreaSpyReason = 'HEAT' | 'CRANE' | 'PADDOCK';
export interface GreyAreaSpyEvent {
  reason: GreyAreaSpyReason;
  season: number;
  round: number;
  expiresIso: string;
}

export type PaddockTensionStatus = 'SUSPICION' | 'QUERY' | 'TD_ISSUED' | 'CLEARED';
/** V4-14: `accuser` mencurigai `target` (short code tim, boleh tim pemain). */
export interface PaddockTension {
  accuser: string;
  target: string;
  levelPct: number;
  status: PaddockTensionStatus;
  partType: PartType;
  season: number;
  round: number;
  note: string;
}

export interface GreyAreaProtestRecord {
  season: number;
  round: number;
  teamShort: string;
  feeUsd: number;
  outcome: 'UPHELD' | 'REJECTED';
  dateIso: string;
}

export interface GreyAreaProgramState {
  active: GreyAreaInnovation | null;
  history: GreyAreaInnovation[];
  /** Part yang diharamkan Technical Directive FIA tengah musim. */
  tdBannedParts: GreyAreaTdBanEntry[];
  /** Part Legal Loophole yang dilarang FIA mulai musim berjalan. */
  bannedNextSeasonParts: PartType[];
  lastRaceProcessedKey: string;
  /** Snapshot staf untuk deteksi whistleblower (engineer/driver diganti/dipecat). */
  staffWatch: {
    engineers: Record<string, string>;
    drivers: Record<string, string>;
    initialized: boolean;
  };
  rivalPaceBaseline: Record<string, number>;
  suspiciousRivals: GreyAreaSuspiciousRival[];
  protests: GreyAreaProtestRecord[];
  lastSeenSeason: number;
  // V4-14 (semua merge-safe lewat `normalizeGreyAreaProgram`)
  pendingDiscovery: GreyAreaDiscovery | null;
  prototypeInProgress: GreyAreaPrototype | null;
  spyEvent: GreyAreaSpyEvent | null;
  /** Id inovasi yang event foto Heat 40%-nya sudah muncul (sekali per inovasi). */
  spyHeatInnovationId: string;
  /** Tanggal Eureka terakhir (atau awal pemantauan) untuk jarak antar temuan. */
  discoveryClockIso: string;
  discoverySeason: number;
  discoveriesThisSeason: number;
  lastHuntIso: string;
  /** Tanggal hasil "Hunt Loophole"; kosong = tidak ada pencarian. */
  huntResolvesIso: string;
  lastTechnicalQueryIso: string;
  paddockTensions: PaddockTension[];
  winStreak: { teamShort: string; count: number };
  /** Tanggal tick harian terakhir (anti dobel). */
  lastTickIso: string;
}

export interface DriverLoan {
  driverId: string;
  team: string;
  season: number;
  subsidyUsd: number;
}

interface SeasonHistory {
  season: number;
  wdc: string;
  wcc: string;
  teamPoints: Record<string, number>;
  feeder: { series: string; name: string; points: number }[];
}

// ===== TASK-20: Tekanan Board (Pemecatan & Pindah Tim) + Target Finis Pre-Race =====
export type DriverTargetTier = 'CONSERVATIVE' | 'REALISTIC' | 'AMBITIOUS';
export type BoardOfferKind = 'DISMISSAL_RESCUE' | 'PROMOTION';
export type PreRaceTargetOutcomeKind = 'ACHIEVED' | 'MISSED' | 'UNDERESTIMATED' | 'DNF';

export interface BoardTeamOffer {
  id: string;
  teamId: string;
  kind: BoardOfferKind;
  season: number;
  round: number;
  contractYears: number;
  headline: string;
  detail: string;
}

export interface PreRaceTargetPick {
  tier: DriverTargetTier;
  driverId: string;
}

export interface PreRaceTargetOutcome {
  season: number;
  round: number;
  seat: 0 | 1;
  driverId: string;
  tier: DriverTargetTier;
  targetPosition: number;
  finishPosition: number | null;
  outcome: PreRaceTargetOutcomeKind;
  bonusUsd: number;
  moraleDelta: number;
}

export interface PressureAndTargetsState {
  pendingOffers: BoardTeamOffer[];
  dismissals: number;
  firedSeason: number | null;
  promotionOfferedSeason: number | null;
  preRace: {
    season: number;
    round: number;
    picks: { car1: PreRaceTargetPick | null; car2: PreRaceTargetPick | null };
  } | null;
  lastOutcomes: PreRaceTargetOutcome[];
  confidenceBoosts: Record<string, { season: number; round: number; boost: number }>;
}

export function defaultPressureAndTargetsState(): PressureAndTargetsState {
  return {
    pendingOffers: [],
    dismissals: 0,
    firedSeason: null,
    promotionOfferedSeason: null,
    preRace: null,
    lastOutcomes: [],
    confidenceBoosts: {},
  };
}

const DRIVER_TARGET_TIER_IDS: readonly DriverTargetTier[] = ['CONSERVATIVE', 'REALISTIC', 'AMBITIOUS'];
const PRE_RACE_OUTCOME_IDS: readonly PreRaceTargetOutcomeKind[] = ['ACHIEVED', 'MISSED', 'UNDERESTIMATED', 'DNF'];

/** Normalisasi merge-safe `pressureAndTargets` (save lama tanpa field → default aman). */
export function normalizePressureAndTargets(raw: unknown): PressureAndTargetsState {
  const base = defaultPressureAndTargetsState();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<PressureAndTargetsState>;
  const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const text = (v: unknown): string => (typeof v === 'string' ? v : '');
  const pickOf = (value: unknown): PreRaceTargetPick | null => {
    const p = value as Partial<PreRaceTargetPick> | null | undefined;
    return p && typeof p.driverId === 'string' && DRIVER_TARGET_TIER_IDS.includes(p.tier as DriverTargetTier)
      ? { tier: p.tier as DriverTargetTier, driverId: p.driverId }
      : null;
  };
  base.pendingOffers = Array.isArray(r.pendingOffers)
    ? r.pendingOffers
        .filter((o) => Boolean(o) && typeof o.id === 'string' && typeof o.teamId === 'string' &&
          (o.kind === 'DISMISSAL_RESCUE' || o.kind === 'PROMOTION'))
        .map((o) => ({
          id: o.id,
          teamId: o.teamId,
          kind: o.kind,
          season: num(o.season) ?? 0,
          round: num(o.round) ?? 1,
          contractYears: Math.max(1, Math.round(num(o.contractYears) ?? 2)),
          headline: text(o.headline),
          detail: text(o.detail),
        }))
    : [];
  base.dismissals = Math.max(0, Math.round(num(r.dismissals) ?? 0));
  base.firedSeason = num(r.firedSeason);
  base.promotionOfferedSeason = num(r.promotionOfferedSeason);
  const preRaw = r.preRace;
  if (preRaw && typeof preRaw === 'object' && num(preRaw.season) != null && num(preRaw.round) != null) {
    base.preRace = {
      season: num(preRaw.season) as number,
      round: num(preRaw.round) as number,
      picks: {
        car1: pickOf(preRaw.picks?.car1),
        car2: pickOf(preRaw.picks?.car2),
      },
    };
  }
  base.lastOutcomes = Array.isArray(r.lastOutcomes)
    ? r.lastOutcomes
        .filter((o) => Boolean(o) && (o.seat === 0 || o.seat === 1) && typeof o.driverId === 'string' &&
          PRE_RACE_OUTCOME_IDS.includes(o.outcome))
        .map((o) => ({
          season: num(o.season) ?? 0,
          round: num(o.round) ?? 1,
          seat: o.seat,
          driverId: o.driverId,
          tier: DRIVER_TARGET_TIER_IDS.includes(o.tier) ? o.tier : 'REALISTIC',
          targetPosition: num(o.targetPosition) ?? 20,
          finishPosition: num(o.finishPosition),
          outcome: o.outcome,
          bonusUsd: Math.max(0, num(o.bonusUsd) ?? 0),
          moraleDelta: num(o.moraleDelta) ?? 0,
        }))
    : [];
  if (r.confidenceBoosts && typeof r.confidenceBoosts === 'object') {
    for (const [id, v] of Object.entries(r.confidenceBoosts)) {
      const season = num(v?.season);
      const round = num(v?.round);
      const boost = num(v?.boost);
      if (season != null && round != null && boost != null) {
        base.confidenceBoosts[id] = { season, round, boost };
      }
    }
  }
  return base;
}

// ===== TASK-21: Pit Crew Fatigue (Triple-Header) & Weekly Crew Training =====
/** Drill harian kru pit; 7 entri per minggu (index 0 = Senin). */
export type PitCrewDrillId = 'SPEED_DRILL' | 'CONSISTENCY_DRILL' | 'REST_RECOVERY';
export const PIT_CREW_DRILL_IDS: readonly PitCrewDrillId[] = ['SPEED_DRILL', 'CONSISTENCY_DRILL', 'REST_RECOVERY'];
export const PIT_CREW_DRILL_META: Record<PitCrewDrillId, { name: string; effect: string }> = {
  SPEED_DRILL: { name: 'Speed Drill', effect: 'Speed XP +3 · fatigue +2' },
  CONSISTENCY_DRILL: { name: 'Consistency Drill', effect: 'Consistency XP +3 · fatigue +1.2' },
  REST_RECOVERY: { name: 'Rest & Recovery', effect: 'Fatigue −6 (tanpa XP)' },
};

/** 3 mode pengaturan latihan kru: Manual, Preset Template, atau 🤖 Full Auto-Managed. */
export type PitCrewTrainingMode = 'MANUAL' | 'TEMPLATE' | 'AUTO';
export const PIT_CREW_TRAINING_MODES: readonly PitCrewTrainingMode[] = ['MANUAL', 'TEMPLATE', 'AUTO'];

export type PitCrewTemplateId = 'MAX_PIT_SPEED' | 'BALANCED_SAFE' | 'TRIPLE_HEADER_SURVIVAL';
export const PIT_CREW_TEMPLATE_IDS: readonly PitCrewTemplateId[] = [
  'MAX_PIT_SPEED',
  'BALANCED_SAFE',
  'TRIPLE_HEADER_SURVIVAL',
];

/** Preset template = jadwal 7 hari (index 0 = Senin). */
export const PIT_CREW_TEMPLATE_META: Record<
  PitCrewTemplateId,
  { name: string; detail: string; schedule: PitCrewDrillId[] }
> = {
  MAX_PIT_SPEED: {
    name: 'Max Pit Speed (<2.1s)',
    detail: '4× Speed Drill + 1× Consistency, istirahat minimum (fatigue naik cepat)',
    schedule: ['SPEED_DRILL', 'SPEED_DRILL', 'SPEED_DRILL', 'CONSISTENCY_DRILL', 'SPEED_DRILL', 'REST_RECOVERY', 'REST_RECOVERY'],
  },
  BALANCED_SAFE: {
    name: 'Balanced Safe',
    detail: '2× Speed + 2× Consistency + 3× Rest & Recovery',
    schedule: ['SPEED_DRILL', 'SPEED_DRILL', 'CONSISTENCY_DRILL', 'REST_RECOVERY', 'CONSISTENCY_DRILL', 'REST_RECOVERY', 'REST_RECOVERY'],
  },
  TRIPLE_HEADER_SURVIVAL: {
    name: 'Triple-Header Survival',
    detail: '2× Consistency + 5× Rest & Recovery sebelum jadwal balap beruntun',
    schedule: ['CONSISTENCY_DRILL', 'REST_RECOVERY', 'REST_RECOVERY', 'CONSISTENCY_DRILL', 'REST_RECOVERY', 'REST_RECOVERY', 'REST_RECOVERY'],
  },
};

/** Ambang fatigue (%) saat peluang slow stop / wheel-gun jam meningkat nyata (`raceScene.ts`). */
export const PIT_CREW_FATIGUE_SLOW_THRESHOLD = 70;
/** Bonus maksimal pit stop dari Speed Drill XP (detik). */
export const PIT_CREW_SPEED_BONUS_MAX_SEC = 0.1;

export interface PitCrewTrainingState {
  /** 0..100 — kelelahan kru pit; > 70% = peluang slow stop 4.8–6.5 dtk naik nyata. */
  fatigue: number;
  mode: PitCrewTrainingMode;
  template: PitCrewTemplateId;
  /** Jadwal manual pemain (7 hari, index 0 = Senin). */
  manualSchedule: PitCrewDrillId[];
  /** Jadwal efektif minggu berjalan hasil resolve MANUAL/TEMPLATE/AUTO (dibaca UI & simulator). */
  effectiveSchedule: PitCrewDrillId[];
  /** 0..100 Speed Drill XP → bonus waktu pit stop (maks −0.10s). */
  speedXp: number;
  /** 0..100 Consistency Drill XP → fitness: menekan kenaikan fatigue & risiko jam wheel-gun. */
  consistencyXp: number;
  /** Jumlah balapan beruntun (1 = single, 2 = double header, 3+ = triple header). */
  racesInRow: number;
  /** `<season>-R<round>` terakhir yang sudah menaikkan fatigue (anti dobel). */
  lastRaceKey: string;
  /** Tanggal Senin terakhir jadwal kru diproses. */
  lastWeeklyIso: string;
  /** Ringkasan efek terakhir untuk UI & Inbox. */
  lastNote: string;
}

export function defaultPitCrewTrainingState(): PitCrewTrainingState {
  return {
    fatigue: 12,
    mode: 'AUTO',
    template: 'BALANCED_SAFE',
    manualSchedule: [...PIT_CREW_TEMPLATE_META.BALANCED_SAFE.schedule],
    effectiveSchedule: [...PIT_CREW_TEMPLATE_META.BALANCED_SAFE.schedule],
    speedXp: 0,
    consistencyXp: 0,
    racesInRow: 0,
    lastRaceKey: '',
    lastWeeklyIso: '',
    lastNote: '',
  };
}

function normalizePitCrewSchedule(raw: unknown, fallback: PitCrewDrillId[]): PitCrewDrillId[] {
  const src = Array.isArray(raw) ? raw : [];
  return Array.from({ length: 7 }, (_, i) => {
    const v = src[i];
    return PIT_CREW_DRILL_IDS.includes(v as PitCrewDrillId) ? (v as PitCrewDrillId) : fallback[i];
  });
}

/** Normalisasi merge-safe `pitCrewTraining` (save lama tanpa field → default aman). */
export function normalizePitCrewTrainingState(raw: unknown): PitCrewTrainingState {
  const base = defaultPitCrewTrainingState();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<PitCrewTrainingState>;
  const num = (v: unknown, lo: number, hi: number, fb: number): number =>
    clampNum(typeof v === 'number' && Number.isFinite(v) ? v : fb, lo, hi);
  base.fatigue = num(r.fatigue, 0, 100, base.fatigue);
  base.mode = PIT_CREW_TRAINING_MODES.includes(r.mode as PitCrewTrainingMode)
    ? (r.mode as PitCrewTrainingMode)
    : base.mode;
  base.template = PIT_CREW_TEMPLATE_IDS.includes(r.template as PitCrewTemplateId)
    ? (r.template as PitCrewTemplateId)
    : base.template;
  base.manualSchedule = normalizePitCrewSchedule(r.manualSchedule, base.manualSchedule);
  base.effectiveSchedule = normalizePitCrewSchedule(r.effectiveSchedule, PIT_CREW_TEMPLATE_META[base.template].schedule);
  base.speedXp = num(r.speedXp, 0, 100, base.speedXp);
  base.consistencyXp = num(r.consistencyXp, 0, 100, base.consistencyXp);
  base.racesInRow = Math.round(num(r.racesInRow, 0, 9, base.racesInRow));
  base.lastRaceKey = typeof r.lastRaceKey === 'string' ? r.lastRaceKey : base.lastRaceKey;
  base.lastWeeklyIso = typeof r.lastWeeklyIso === 'string' ? r.lastWeeklyIso : base.lastWeeklyIso;
  base.lastNote = typeof r.lastNote === 'string' ? r.lastNote : base.lastNote;
  return base;
}

/** Pastikan `state.pitCrewTraining` valid (dipakai UI, `careerClock` & helper pit stop). */
export function ensurePitCrewTrainingState(state: CareerStateV2): PitCrewTrainingState {
  if (!state.pitCrewTraining || typeof state.pitCrewTraining !== 'object') {
    state.pitCrewTraining = defaultPitCrewTrainingState();
  }
  return state.pitCrewTraining;
}

/** Fatigue kru pit pemain 0..100 (aman bila field belum ada di save lama). */
export function getPitCrewFatiguePct(state: CareerStateV2): number {
  return clampNum(state.pitCrewTraining?.fatigue ?? 0, 0, 100);
}

/** Bonus waktu pit stop (detik, positif = lebih cepat) dari Speed Drill XP kru pit. */
export function getPitCrewTrainingSpeedBonusSec(state: CareerStateV2): number {
  const xp = clampNum(state.pitCrewTraining?.speedXp ?? 0, 0, 100);
  return (xp / 100) * PIT_CREW_SPEED_BONUS_MAX_SEC;
}

export interface PitCrewRaceLookahead {
  /** Hari menuju race weekend berikutnya (99 bila tak ada lagi di musim ini). */
  daysAway: number;
  /** Race weekend beruntun mulai race berikutnya (1 = single, 2 = double, 3+ = triple header). */
  block: number;
}

/** Lookahead kalender untuk mode 🤖 Otomatis (deteksi jeda panjang & double/triple header). */
function pitCrewRaceLookahead(state: CareerStateV2, fromIso: string): PitCrewRaceLookahead {
  const rounds: string[] = [];
  for (let r = 1; r <= 24; r++) {
    try {
      rounds.push(state.seasonYear + getRound(r).startDate.slice(4));
    } catch {
      break;
    }
  }
  const idx = rounds.findIndex((iso) => daysBetweenIso(fromIso, iso) >= 0);
  if (idx < 0) return { daysAway: 99, block: 0 };
  let block = 1;
  for (let i = idx + 1; i < rounds.length && block < 5; i++) {
    if (daysBetweenIso(rounds[i - 1], rounds[i]) <= 9) block++;
    else break;
  }
  return { daysAway: daysBetweenIso(fromIso, rounds[idx]), block };
}

/** Balapan beruntun (gap ≤ 9 hari antar race weekend) sampai ronde ini. */
function countConsecutiveRaceWeekends(seasonYear: number, round: number): number {
  let count = 1;
  let cursor = round;
  while (cursor > 1 && count < 5) {
    let gap = 99;
    try {
      const cur = seasonYear + getRound(cursor).startDate.slice(4);
      const prev = seasonYear + getRound(cursor - 1).startDate.slice(4);
      gap = daysBetweenIso(prev, cur);
    } catch {
      break;
    }
    if (gap > 9) break;
    count++;
    cursor--;
  }
  return count;
}

export interface PitCrewScheduleResolution {
  schedule: PitCrewDrillId[];
  note: string;
}

/**
 * Jadwal efektif mingguan kru pit: MANUAL → jadwal pemain, TEMPLATE → preset, AUTO → ikut kalender
 * (jeda panjang = Speed Drill, double/triple header = Rest & Recovery disisipkan, fatigue tinggi = rest).
 */
export function resolvePitCrewSchedule(state: CareerStateV2, dateIso: string): PitCrewScheduleResolution {
  const crew = ensurePitCrewTrainingState(state);
  if (crew.mode === 'MANUAL') {
    return {
      schedule: normalizePitCrewSchedule(crew.manualSchedule, PIT_CREW_TEMPLATE_META.BALANCED_SAFE.schedule),
      note: 'Manual · jadwal pemain',
    };
  }
  if (crew.mode === 'TEMPLATE') {
    const tpl = PIT_CREW_TEMPLATE_META[crew.template];
    return { schedule: [...tpl.schedule], note: `Template · ${tpl.name}` };
  }
  if (crew.fatigue >= 62) {
    return {
      schedule: [
        'CONSISTENCY_DRILL',
        'REST_RECOVERY',
        'REST_RECOVERY',
        'CONSISTENCY_DRILL',
        'REST_RECOVERY',
        'REST_RECOVERY',
        'REST_RECOVERY',
      ],
      note: `🤖 Otomatis · fatigue ${Math.round(crew.fatigue)}% → prioritas Rest & Recovery`,
    };
  }
  const look = pitCrewRaceLookahead(state, dateIso);
  if (look.block >= 3) {
    const tpl = PIT_CREW_TEMPLATE_META.TRIPLE_HEADER_SURVIVAL;
    return { schedule: [...tpl.schedule], note: `🤖 Otomatis · triple-header terdeteksi → ${tpl.name}` };
  }
  if (look.block === 2) {
    return {
      schedule: [
        'SPEED_DRILL',
        'REST_RECOVERY',
        'REST_RECOVERY',
        'CONSISTENCY_DRILL',
        'REST_RECOVERY',
        'REST_RECOVERY',
        'REST_RECOVERY',
      ],
      note: '🤖 Otomatis · double-header terdeteksi → Rest & Recovery disisipkan',
    };
  }
  if (look.daysAway > 13) {
    const tpl = PIT_CREW_TEMPLATE_META.MAX_PIT_SPEED;
    return { schedule: [...tpl.schedule], note: `🤖 Otomatis · jeda panjang (${look.daysAway} hari) → ${tpl.name}` };
  }
  const tpl = PIT_CREW_TEMPLATE_META.BALANCED_SAFE;
  return { schedule: [...tpl.schedule], note: `🤖 Otomatis · 1 balapan → ${tpl.name}` };
}

/**
 * Terapkan jadwal latihan kru mingguan (dipanggil setiap Senin di `careerClock.advanceOneDay`).
 * Saat FIA Summer Shutdown semua drill diganti Rest & Recovery (pabrik & latihan beku).
 */
export function applyPitCrewWeeklyTraining(state: CareerStateV2, dateIso: string, shutdown = false): string[] {
  const crew = ensurePitCrewTrainingState(state);
  const resolved = resolvePitCrewSchedule(state, dateIso);
  const drills: PitCrewDrillId[] = shutdown
    ? resolved.schedule.map(() => 'REST_RECOVERY' as PitCrewDrillId)
    : resolved.schedule;
  const facLvl = clampNum(state.facilities?.pitCrew?.lvl ?? 3, 1, 5);
  const facCond = clampNum(state.facilities?.pitCrew?.cond ?? 100, 0, 100);
  const xpFactor = 0.8 + 0.06 * facLvl; // Lvl 3 → 0.98 · Lvl 5 → 1.10
  const restFactor = facCond < 50 ? 0.7 : 1; // hub rusak → pemulihan lebih lambat
  let fatigueDelta = 0;
  let speedGain = 0;
  let consistencyGain = 0;
  for (const drill of drills) {
    if (drill === 'SPEED_DRILL') {
      fatigueDelta += 2;
      speedGain += 3 * xpFactor;
    } else if (drill === 'CONSISTENCY_DRILL') {
      fatigueDelta += 1.2;
      consistencyGain += 3 * xpFactor;
    } else {
      fatigueDelta -= 6 * restFactor;
    }
  }
  crew.fatigue = clampNum(crew.fatigue + fatigueDelta, 0, 100);
  crew.speedXp = clampNum(crew.speedXp + speedGain, 0, 100);
  crew.consistencyXp = clampNum(crew.consistencyXp + consistencyGain, 0, 100);
  crew.effectiveSchedule = drills;
  crew.lastWeeklyIso = dateIso;
  const restDays = drills.filter((d) => d === 'REST_RECOVERY').length;
  crew.lastNote = `${resolved.note} · ${restDays} hari rest · fatigue ${Math.round(crew.fatigue)}%${
    shutdown ? ' · FIA Summer Shutdown (latihan beku)' : ''
  }`;
  return [`PIT CREW · ${crew.lastNote}`];
}

/**
 * Fatigue kru setelah GP (double/triple header lebih berat, dikurangi fitness Consistency XP).
 * Idempoten per `<season>-R<round>`; email peringatan dikirim sekali saat melewati ambang 70%.
 */
export function applyPitCrewRaceFatigue(state: CareerStateV2): void {
  const crew = ensurePitCrewTrainingState(state);
  const key = `${state.seasonYear}-R${state.currentRound}`;
  if (crew.lastRaceKey === key) return;
  const inRow = countConsecutiveRaceWeekends(state.seasonYear, state.currentRound);
  const fitness = Math.min(6, crew.consistencyXp * 0.06);
  const gain = 15 + (inRow >= 2 ? 5 : 0) + (inRow >= 3 ? 6 : 0) - fitness;
  const before = crew.fatigue;
  crew.fatigue = clampNum(crew.fatigue + gain, 0, 100);
  crew.racesInRow = inRow;
  crew.lastRaceKey = key;
  crew.lastNote = `${
    inRow >= 3 ? 'Triple-header' : inRow === 2 ? 'Double-header' : 'Race weekend'
  } R${state.currentRound} · fatigue ${Math.round(crew.fatigue)}%`;
  if (before <= PIT_CREW_FATIGUE_SLOW_THRESHOLD && crew.fatigue > PIT_CREW_FATIGUE_SLOW_THRESHOLD) {
    addInboxEmail(state, {
      from: 'Pit Crew Chief',
      role: 'Race Operations',
      tag: 'RACE',
      subject: `Pit Crew Fatigue ${Math.round(crew.fatigue)}% · Risiko Slow Stop`,
      body: `Kelelahan kru pit naik ke ${Math.round(
        crew.fatigue,
      )}% (ambang aman ${PIT_CREW_FATIGUE_SLOW_THRESHOLD}%). Di atas ambang ini peluang wheel-gun jam / pit stop lambat 4.8–6.5 detik meningkat nyata. Atur jadwal Speed/Consistency Drill & Rest Recovery di Staff → Training, atau pilih mode 🤖 Otomatis.`,
    });
  }
}

// ===== TASK-22: AI Team Principal (manajemen off-track 10–11 tim AI) =====
export type AiTeamTier = 'TITLE_CONTENDER' | 'WORKS_RISER' | 'MIDFIELD' | 'BACKMARKER';
export const AI_TEAM_TIER_IDS: readonly AiTeamTier[] = ['TITLE_CONTENDER', 'WORKS_RISER', 'MIDFIELD', 'BACKMARKER'];
export const AI_TEAM_TIER_LABELS: Record<AiTeamTier, string> = {
  TITLE_CONTENDER: 'Title Contender',
  WORKS_RISER: 'Works / Riser',
  MIDFIELD: 'Midfield',
  BACKMARKER: 'Backmarker',
};

export type AiTeamPrincipalPersona = 'DESIGN_AGGRESSOR' | 'FACILITY_BUILDER' | 'VALUE_OPERATOR' | 'MONEYBALL';
export const AI_TEAM_PERSONA_IDS: readonly AiTeamPrincipalPersona[] = [
  'DESIGN_AGGRESSOR',
  'FACILITY_BUILDER',
  'VALUE_OPERATOR',
  'MONEYBALL',
];
export const AI_TEAM_PERSONA_LABELS: Record<AiTeamPrincipalPersona, string> = {
  DESIGN_AGGRESSOR: 'Agresif Design & Rush',
  FACILITY_BUILDER: 'Belanja Fasilitas & Poaching',
  VALUE_OPERATOR: 'Paket Upgrade ATR Hemat',
  MONEYBALL: 'Moneyball & Early Research Gamble',
};

/** Cost Cap internal tiap tim AI ($M / musim) — buku terpisah dari Cost Cap pemain. */
export const AI_TEAM_COST_CAP_M = 215;
/** Belanja Cost Cap awal musim per tier (menyisakan ruang proyek Design ±8–10 paket/musim). */
export const AI_TEAM_BASE_COST_CAP_SPENT_M: Record<AiTeamTier, number> = {
  TITLE_CONTENDER: 120,
  WORKS_RISER: 114,
  MIDFIELD: 106,
  BACKMARKER: 98,
};

export interface AiTeamPrincipalIdentity {
  tier: AiTeamTier;
  persona: AiTeamPrincipalPersona;
  /** Ciri khas gaya manajemen tim (dipakai log & catatan). */
  style: string;
}

/** Ciri khas tiap Team Principal AI untuk 11 tim F1 2026. */
export const AI_TEAM_PRINCIPAL_IDENTITY: Record<string, AiTeamPrincipalIdentity> = {
  MER: { tier: 'TITLE_CONTENDER', persona: 'DESIGN_AGGRESSOR', style: 'Efisiensi teknis & jaga Cost Cap' },
  FER: { tier: 'TITLE_CONTENDER', persona: 'DESIGN_AGGRESSOR', style: 'Tekanan politik & RUSH upgrade' },
  RBR: { tier: 'TITLE_CONTENDER', persona: 'DESIGN_AGGRESSOR', style: 'Rotasi staf cepat & RUSH konstan' },
  MCL: { tier: 'TITLE_CONTENDER', persona: 'DESIGN_AGGRESSOR', style: 'Disiplin kas, RUSH di paruh kedua' },
  RBS: { tier: 'MIDFIELD', persona: 'VALUE_OPERATOR', style: 'Pengembangan talenta muda & paket ATR tajam' },
  ALP: { tier: 'MIDFIELD', persona: 'VALUE_OPERATOR', style: 'Sangat sensitif biaya crash pembalap' },
  HAA: { tier: 'BACKMARKER', persona: 'MONEYBALL', style: 'Moneyball + Early Research Gamble' },
  AUD: { tier: 'WORKS_RISER', persona: 'FACILITY_BUILDER', style: 'Bangun pabrik & poaching insinyur' },
  WIL: { tier: 'MIDFIELD', persona: 'VALUE_OPERATOR', style: 'Paket upgrade ATR hemat' },
  AST: { tier: 'WORKS_RISER', persona: 'FACILITY_BUILDER', style: 'Belanja fasilitas di luar Cost Cap' },
  CAD: { tier: 'WORKS_RISER', persona: 'FACILITY_BUILDER', style: 'Riset regulasi & belanja agresif' },
};

/** V4-15: identitas Team Principal rival di awal 2026 (nama asli + parodi, usia & masa jabat per 2026). */
export const AI_PRINCIPAL_ROSTER_2026: Record<string, { name: string; parody: string; age: number; tenure: number }> = {
  MER: { name: 'Toto Wolff', parody: 'Tito Wolfe', age: 54, tenure: 13 },
  FER: { name: 'Frederic Vasseur', parody: 'Fredo Vasseau', age: 58, tenure: 3 },
  RBR: { name: 'Laurent Mekies', parody: 'Lorent Mekiez', age: 49, tenure: 1 },
  MCL: { name: 'Andrea Stella', parody: 'Andro Stellar', age: 55, tenure: 3 },
  RBS: { name: 'Alan Permane', parody: 'Allan Perman', age: 59, tenure: 1 },
  ALP: { name: 'Steve Nielsen', parody: 'Stefan Nilsen', age: 61, tenure: 1 },
  HAA: { name: 'Ayao Komatsu', parody: 'Ayato Komatsuo', age: 50, tenure: 2 },
  AUD: { name: 'Jonathan Wheatley', parody: 'Jonathon Wheatly', age: 58, tenure: 1 },
  WIL: { name: 'James Vowles', parody: 'Jamie Vowells', age: 47, tenure: 3 },
  AST: { name: 'Adrian Newey', parody: 'Adrien Newby', age: 67, tenure: 0 },
  CAD: { name: 'Graeme Lowdon', parody: 'Graham Lowden', age: 61, tenure: 0 },
};

/** Keterampilan Team Principal AI (0–100): menentukan mutu keputusan R&D-nya sendiri. */
export interface AiPrincipalSkills {
  /** Menimbang musim ini vs musim depan. */
  strategy: number;
  /** Ketepatan menaksir hasil upgrade & riset. */
  technical: number;
  /** Disiplin kas & Cost Cap. */
  finance: number;
}

const PRINCIPAL_SKILLS_2026: Record<string, [number, number, number]> = {
  'Toto Wolff': [93, 84, 92],
  'Frederic Vasseur': [88, 87, 84],
  'Laurent Mekies': [84, 88, 84],
  'Andrea Stella': [92, 95, 86],
  'Alan Permane': [80, 84, 78],
  'Steve Nielsen': [76, 76, 80],
  'Ayao Komatsu': [85, 87, 83],
  'Jonathan Wheatley': [84, 82, 82],
  'James Vowles': [90, 86, 80],
  'Adrian Newey': [80, 98, 70],
  'Graeme Lowdon': [76, 74, 80],
};

/** Keterampilan awal per nama; TP generasi baru deterministik 60–89 (juga dipakai mengisi save lama). */
export function principalSkillsFor(name: string): AiPrincipalSkills {
  const known = PRINCIPAL_SKILLS_2026[name];
  const roll = (key: string): number => 60 + (regHashStr(`${name}:${key}`) % 30);
  return known
    ? { strategy: known[0], technical: known[1], finance: known[2] }
    : { strategy: roll('strategy'), technical: roll('technical'), finance: roll('finance') };
}

export function principalOvr(skills: AiPrincipalSkills): number {
  return Math.round(skills.strategy * 0.4 + skills.technical * 0.35 + skills.finance * 0.25);
}

const PRINCIPAL_FIRST = ['Marco', 'Henrik', 'Tomas', 'Elena', 'Julien', 'Rafael', 'Ingrid', 'Callum', 'Noemi', 'Kenji', 'Oskar', 'Lucia'];
const PRINCIPAL_LAST = ['Baldetti', 'Sorvik', 'Quintero', 'Hartwell', 'Delacour', 'Ostermann', 'Pellworth', 'Marchesin', 'Takamori', 'Vandermeer', 'Aldridge', 'Kowalczuk'];

/** V4-15: nama TP generasi baru (fiktif, dipakai di mode REAL & PARODY), deterministik & belum terpakai. */
export function generatePrincipalName(seed: string, used: ReadonlySet<string>): string {
  const total = PRINCIPAL_FIRST.length * PRINCIPAL_LAST.length;
  const start = regHashStr(seed) % total;
  let name = '';
  for (let i = 0; i < total; i++) {
    const n = (start + i * 13) % total;
    name = `${PRINCIPAL_FIRST[n % PRINCIPAL_FIRST.length]} ${PRINCIPAL_LAST[Math.floor(n / PRINCIPAL_FIRST.length)]}`;
    if (!used.has(name)) return name;
  }
  return name;
}

/** V4-15: pergantian kursi AI di tengah musim (disimpan agar database pembalap bisa dipulihkan saat load). */
export interface AiMidSeasonSwap {
  season: number;
  round: number;
  outId: string;
  inId: string;
}

export interface AiTeamDesignProject {
  partType: PartType;
  mode: 'DESIGN' | 'RESEARCH';
  daysRemaining: number;
  totalDays: number;
  /** Biaya proyek ($M) — memotong Cost Cap internal & kas tim AI. */
  costM: number;
  /** Rencana kenaikan rata-rata profil mobil (%) saat proyek selesai (mode DESIGN). */
  paceGainPct: number;
  startedSeason: number;
  startedRound: number;
}

export interface AiTeamGreyAreaProgram {
  tier: GreyAreaTier;
  partType: PartType;
  /** Kenaikan profil mobil sekali terapkan (%) — di atas ambang deteksi protes pemain. */
  gainPct: number;
  racesLeft: number;
  startedSeason: number;
  startedRound: number;
}
export interface AiTeamPrincipalEntry {
  teamShort: string;
  /** Tier dasar dari identitas tim (`teamsDatabase`). */
  baseTier: AiTeamTier;
  /** Tier dinamis mengikuti klasemen konstruktor aktual (Dynamic Mode Switching). */
  tier: AiTeamTier;
  persona: AiTeamPrincipalPersona;
  style: string;
  /** V4-15: nama asli Team Principal (tampilkan lewat `aiPrincipalDisplayName` agar mode PARODY ikut). */
  principalName: string;
  principalAge: number;
  /** Mutu keputusan TP; OVR lewat `principalOvr`. */
  principalSkills: AiPrincipalSkills;
  /** Kecocokan konsep mobil dengan satu era regulasi (-1..1); diundi sekali per era. */
  conceptFit: { era: number; fit: number } | null;
  /** Musim penuh yang sudah dijalani bersama tim ini. */
  tenureSeasons: number;
  /** Musim beruntun gagal target tim (>= 2 → TP diganti saat rollover). */
  underperformStreak: number;
  midSeasonSwap: AiMidSeasonSwap | null;
  cashUsd: number;
  costCapLimitM: number;
  costCapSpentM: number;
  /** Level fasilitas tim AI (tidak pernah menyentuh `state.facilities` milik pemain). */
  facilityLevels: Record<TeamFacilityKey, number>;
  design: AiTeamDesignProject | null;
  /** Akumulasi biaya repair crash musim ini ($M) — memotong anggaran R&D AI. */
  crashCostM: number;
  /** 0–40% penalti gain desain (biaya crash + sanksi Cost Cap internal). */
  designGainPenaltyPct: number;
  /** Poin riset carry-over untuk musim depan (Early Research Gamble / riset regulasi). */
  researchPts: number;
  /** TP memilih mulai riset musim depan sebelum paruh musim (catatan, bukan aturan). */
  earlyResearchGamble: boolean;
  greyArea: AiTeamGreyAreaProgram | null;
  greyAreaCooldownRaces: number;
  /** Sisa minggu mode Board Panic (terlempar dari Top 4). */
  boardPanicWeeks: number;
  /** Musim terakhir email Board Panic dikirim (anti dobel). */
  lastPanicSeason: number;
  /** Kandidat pembalap yang dibidik di bursa pembalap (Bidding War vs pemain). */
  bidTargetIds: string[];
  /** Staf pemain yang sedang didekati (poaching — tekanan kontrak, bukan pindah paksa). */
  poachTargetIds: string[];
  /** Tanggal tick mingguan terakhir (anti dobel). */
  lastWeeklyIso: string;
  /** `<season>-R<round>` terakhir race-end diproses (anti dobel). */
  lastRaceKey: string;
  lastNote: string;
}

export interface AiTeamPrincipalState {
  seasonYear: number;
  /** Key = short code tim AI (tidak pernah memuat tim pemain). */
  teams: Record<string, AiTeamPrincipalEntry>;
  lastNote: string;
}

export function aiTeamBaseTier(team: TeamDbEntry): AiTeamTier {
  const known = AI_TEAM_PRINCIPAL_IDENTITY[team.short];
  if (known) return known.tier;
  if (team.rating >= 85) return 'TITLE_CONTENDER';
  if (team.puStatus === 'WORKS') return 'WORKS_RISER';
  if (team.rating >= 78) return 'MIDFIELD';
  return 'BACKMARKER';
}

export function aiTeamBasePersona(tier: AiTeamTier): AiTeamPrincipalPersona {
  if (tier === 'TITLE_CONTENDER') return 'DESIGN_AGGRESSOR';
  if (tier === 'WORKS_RISER') return 'FACILITY_BUILDER';
  if (tier === 'MIDFIELD') return 'VALUE_OPERATOR';
  return 'MONEYBALL';
}

/** Entri AI Team Principal bawaan satu tim (kas, Cost Cap, fasilitas & persona ikut tim asli). */
export function defaultAiTeamPrincipalEntry(team: TeamDbEntry, seasonYear = 2026): AiTeamPrincipalEntry {
  const known = AI_TEAM_PRINCIPAL_IDENTITY[team.short];
  const boss = AI_PRINCIPAL_ROSTER_2026[team.short];
  const elapsed = Math.max(0, seasonYear - 2026);
  const tier = aiTeamBaseTier(team);
  const facilityLevels = {} as Record<TeamFacilityKey, number>;
  for (const key of TEAM_FACILITY_KEYS) {
    facilityLevels[key] = clampNum(team.facilityLevels?.[key] ?? 3, 1, 5);
  }
  const principalName = boss?.name ?? generatePrincipalName(`${team.short}:2026`, new Set());
  return {
    teamShort: team.short,
    baseTier: tier,
    tier,
    persona: known?.persona ?? aiTeamBasePersona(tier),
    style: known?.style ?? AI_TEAM_TIER_LABELS[tier],
    principalName,
    principalSkills: principalSkillsFor(principalName),
    conceptFit: null,
    principalAge: (boss?.age ?? 48) + elapsed,
    tenureSeasons: (boss?.tenure ?? 0) + elapsed,
    underperformStreak: 0,
    midSeasonSwap: null,
    cashUsd: Math.max(5_000_000, Math.round(team.startingBalanceUsd ?? 30_000_000)),
    costCapLimitM: AI_TEAM_COST_CAP_M,
    costCapSpentM: AI_TEAM_BASE_COST_CAP_SPENT_M[tier],
    facilityLevels,
    design: null,
    crashCostM: 0,
    designGainPenaltyPct: 0,
    researchPts: 0,
    earlyResearchGamble: false,
    greyArea: null,
    greyAreaCooldownRaces: 0,
    boardPanicWeeks: 0,
    lastPanicSeason: 0,
    bidTargetIds: [],
    poachTargetIds: [],
    lastWeeklyIso: '',
    lastRaceKey: '',
    lastNote: '',
  };
}

/** Bangun state AI Team Principal untuk seluruh tim AI (semua `TEAMS_DATABASE` kecuali tim pemain). */
export function buildAiTeamPrincipalsForGrid(playerTeamShort: string, seasonYear = 2026): AiTeamPrincipalState {
  const teams: Record<string, AiTeamPrincipalEntry> = {};
  for (const team of TEAMS_DATABASE) {
    if (team.short === playerTeamShort) continue;
    teams[team.short] = defaultAiTeamPrincipalEntry(team, seasonYear);
  }
  return { seasonYear, teams, lastNote: 'AI Team Principal aktif untuk seluruh tim rival' };
}

/** V3-12: roster bawaan seluruh tim dari `TEAMS_DATABASE` (short -> [car #1, car #2]). */
export function defaultAiTeamRosters(): Record<string, [string, string]> {
  const rosters: Record<string, [string, string]> = {};
  for (const team of TEAMS_DATABASE) rosters[team.short] = [team.driverIds[0], team.driverIds[1]];
  return rosters;
}

/**
 * V3-12: normalisasi merge-safe `aiTeamRosters` (save lama / data korup -> fallback
 * `TEAMS_DATABASE`). Tim pemain diselaraskan dengan `activeSeats`; id retired/duplikat
 * diganti pembalap bebas agar 20 mobil AI tetap unik.
 */
export function normalizeAiTeamRosters(
  raw: unknown,
  playerTeamShort: string = DEFAULT_PLAYER_TEAM_SHORT,
  playerDriverIds: string[] = [],
): Record<string, [string, string]> {
  const defaults = defaultAiTeamRosters();
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const known = new Set(DRIVERS_DATABASE.map((d) => d.id));
  const protectedIds = new Set(playerDriverIds.filter((id) => id && known.has(id)));
  const used = new Set<string>();
  const out: Record<string, [string, string]> = {};
  // Kursi yang ditinggal pembalap bajakan diisi reserve tim itu dulu; pembalap yang sudah punya
  // kursi di tim lain tidak pernah dipakai sebagai pengganti.
  const seated = new Set<string>();
  const reserveOf = new Map<string, string>();
  for (const team of TEAMS_DATABASE) {
    if (team.reserveDriverId) reserveOf.set(team.reserveDriverId, team.short);
    const pair = Array.isArray(src[team.short]) ? (src[team.short] as unknown[]) : [];
    for (const slot of [0, 1] as const) {
      const id = pair[slot];
      seated.add(typeof id === 'string' && known.has(id) ? id : defaults[team.short][slot]);
    }
  }
  for (const team of TEAMS_DATABASE) {
    const fallback = defaults[team.short];
    const rawPair = src[team.short];
    const isPlayer = team.short === playerTeamShort && playerDriverIds.length >= 2;
    const want: [string, string] = [fallback[0], fallback[1]];
    if (Array.isArray(rawPair) && typeof rawPair[0] === 'string' && known.has(rawPair[0])
      && (isPlayer || !protectedIds.has(rawPair[0]))) want[0] = rawPair[0];
    else if (isPlayer && known.has(playerDriverIds[0])) want[0] = playerDriverIds[0];
    if (Array.isArray(rawPair) && typeof rawPair[1] === 'string' && known.has(rawPair[1])
      && (isPlayer || !protectedIds.has(rawPair[1]))) want[1] = rawPair[1];
    else if (isPlayer && known.has(playerDriverIds[1])) want[1] = playerDriverIds[1];
    const freePool = DRIVERS_DATABASE
      .filter((d) => (d.tier === 'F1' || d.tier === 'F1_RESERVE' || (d.superLicencePts >= 40 && d.age >= 18))
        && !used.has(d.id) && !seated.has(d.id) && (isPlayer || !protectedIds.has(d.id)))
      .sort((a, b) => Number(b.id === team.reserveDriverId) - Number(a.id === team.reserveDriverId)
        || Number(reserveOf.has(a.id)) - Number(reserveOf.has(b.id))
        || Number(Boolean(a.currentTeamShort)) - Number(Boolean(b.currentTeamShort))
        || Number(b.tier.startsWith('F1')) - Number(a.tier.startsWith('F1'))
        || Number(a.tier === 'F1_RESERVE') - Number(b.tier === 'F1_RESERVE') || b.ovr - a.ovr)
      .map((d) => d.id);
    const pick = (preferred: string, slot: 0 | 1): string => {
      for (const id of [preferred, fallback[slot], ...freePool]) {
        if (id && known.has(id) && !used.has(id) && (isPlayer || !protectedIds.has(id))) {
          used.add(id);
          return id;
        }
      }
      used.add(preferred);
      return preferred;
    };
    out[team.short] = [pick(want[0], 0), pick(want[1], 1)];
  }
  return out;
}
function normalizeAiTeamDesign(raw: unknown): AiTeamDesignProject | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<AiTeamDesignProject>;
  if (!PART_TYPES.includes(r.partType as PartType)) return null;
  const mode = r.mode === 'RESEARCH' ? 'RESEARCH' : 'DESIGN';
  const num = (v: unknown, lo: number, hi: number, fb: number): number =>
    clampNum(typeof v === 'number' && Number.isFinite(v) ? v : fb, lo, hi);
  const totalDays = Math.round(num(r.totalDays, 3, 120, 21));
  return {
    partType: r.partType as PartType,
    mode,
    daysRemaining: Math.round(num(r.daysRemaining, 0, 120, totalDays)),
    totalDays,
    costM: Number(num(r.costM, 0, 60, 6).toFixed(2)),
    paceGainPct: Number(num(r.paceGainPct, 0, 8, 1).toFixed(3)),
    startedSeason: Math.round(num(r.startedSeason, 2020, 2200, 2026)),
    startedRound: Math.round(num(r.startedRound, 0, 24, 1)),
  };
}

function normalizeAiTeamGreyArea(raw: unknown): AiTeamGreyAreaProgram | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<AiTeamGreyAreaProgram>;
  if (!GREY_AREA_TIER_IDS.includes(r.tier as GreyAreaTier)) return null;
  if (!PART_TYPES.includes(r.partType as PartType)) return null;
  const num = (v: unknown, lo: number, hi: number, fb: number): number =>
    clampNum(typeof v === 'number' && Number.isFinite(v) ? v : fb, lo, hi);
  return {
    tier: r.tier as GreyAreaTier,
    partType: r.partType as PartType,
    gainPct: Number(num(r.gainPct, 0, 12, 2.8).toFixed(3)),
    racesLeft: Math.round(num(r.racesLeft, 0, 24, 4)),
    startedSeason: Math.round(num(r.startedSeason, 2020, 2200, 2026)),
    startedRound: Math.round(num(r.startedRound, 0, 24, 1)),
  };
}

/** Normalisasi merge-safe `aiTeamPrincipals` (save lama tanpa field → default seluruh tim AI). */
export function normalizeAiTeamPrincipals(
  raw: unknown,
  playerTeamShort: string,
  seasonYear = 2026,
): AiTeamPrincipalState {
  const base = buildAiTeamPrincipalsForGrid(playerTeamShort, seasonYear);
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<AiTeamPrincipalState>;
  const stored = (r.teams && typeof r.teams === 'object' ? r.teams : {}) as Record<string, unknown>;
  const num = (v: unknown, lo: number, hi: number, fb: number): number =>
    clampNum(typeof v === 'number' && Number.isFinite(v) ? v : fb, lo, hi);
  const storedNames = new Set<string>();
  const named = new Set<string>();
  for (const team of TEAMS_DATABASE) {
    const entry = base.teams[team.short];
    if (!entry) continue;
    const src = stored[team.short];
    if (!src || typeof src !== 'object') continue;
    const s = src as Partial<AiTeamPrincipalEntry>;
    entry.tier = AI_TEAM_TIER_IDS.includes(s.tier as AiTeamTier) ? (s.tier as AiTeamTier) : entry.tier;
    entry.persona = AI_TEAM_PERSONA_IDS.includes(s.persona as AiTeamPrincipalPersona)
      ? (s.persona as AiTeamPrincipalPersona)
      : entry.persona;
    entry.style = typeof s.style === 'string' && s.style ? s.style : entry.style;
    if (typeof s.principalName === 'string' && s.principalName.trim()) {
      entry.principalName = s.principalName.trim().slice(0, 40);
      storedNames.add(entry.principalName);
      named.add(team.short);
    }
    entry.principalAge = Math.round(num(s.principalAge, 30, 90, entry.principalAge));
    const fallback = principalSkillsFor(entry.principalName);
    const skills = (s.principalSkills && typeof s.principalSkills === 'object' ? s.principalSkills : {}) as Partial<AiPrincipalSkills>;
    entry.principalSkills = {
      strategy: Math.round(num(skills.strategy, 30, 99, fallback.strategy)),
      technical: Math.round(num(skills.technical, 30, 99, fallback.technical)),
      finance: Math.round(num(skills.finance, 30, 99, fallback.finance)),
    };
    const fit = s.conceptFit;
    entry.conceptFit =
      fit && Number.isFinite(fit.era) && Number.isFinite(fit.fit) ? { era: fit.era, fit: clampNum(fit.fit, -1, 1) } : null;
    entry.tenureSeasons = Math.round(num(s.tenureSeasons, 0, 60, entry.tenureSeasons));
    entry.underperformStreak = Math.round(num(s.underperformStreak, 0, 20, 0));
    const swap = s.midSeasonSwap as Partial<AiMidSeasonSwap> | null | undefined;
    entry.midSeasonSwap = swap && typeof swap === 'object' && Number.isInteger(swap.season)
      && typeof swap.outId === 'string' && typeof swap.inId === 'string'
      ? { season: swap.season as number, round: Math.round(num(swap.round, 1, 24, 12)), outId: swap.outId, inId: swap.inId }
      : null;
    entry.cashUsd = Math.round(num(s.cashUsd, 0, 900_000_000, entry.cashUsd));
    entry.costCapLimitM = Number(num(s.costCapLimitM, 100, 400, entry.costCapLimitM).toFixed(2));
    entry.costCapSpentM = Number(num(s.costCapSpentM, 0, 600, entry.costCapSpentM).toFixed(2));
    if (s.facilityLevels && typeof s.facilityLevels === 'object') {
      const fl = s.facilityLevels as Partial<Record<TeamFacilityKey, number>>;
      for (const key of TEAM_FACILITY_KEYS) {
        entry.facilityLevels[key] = Math.round(num(fl[key], 1, 5, entry.facilityLevels[key]));
      }
    }
    entry.design = normalizeAiTeamDesign(s.design);
    entry.crashCostM = Number(num(s.crashCostM, 0, 200, 0).toFixed(2));
    entry.designGainPenaltyPct = Number(num(s.designGainPenaltyPct, 0, 40, 0).toFixed(2));
    entry.researchPts = Number(num(s.researchPts, 0, 200, 0).toFixed(2));
    entry.earlyResearchGamble = s.earlyResearchGamble === true;
    entry.greyArea = normalizeAiTeamGreyArea(s.greyArea);
    entry.greyAreaCooldownRaces = Math.round(num(s.greyAreaCooldownRaces, 0, 24, 0));
    entry.boardPanicWeeks = Math.round(num(s.boardPanicWeeks, 0, 12, 0));
    entry.lastPanicSeason = Math.round(num(s.lastPanicSeason, 0, 3000, 0));
    entry.bidTargetIds = Array.isArray(s.bidTargetIds)
      ? s.bidTargetIds.filter((id): id is string => typeof id === 'string').slice(0, 4)
      : [];
    entry.poachTargetIds = Array.isArray(s.poachTargetIds)
      ? s.poachTargetIds.filter((id): id is string => typeof id === 'string').slice(0, 4)
      : [];
    entry.lastWeeklyIso = typeof s.lastWeeklyIso === 'string' ? s.lastWeeklyIso : '';
    entry.lastRaceKey = typeof s.lastRaceKey === 'string' ? s.lastRaceKey : '';
    entry.lastNote = typeof s.lastNote === 'string' ? s.lastNote : '';
  }
  // V4-15: tim yang baru masuk grid AI (pemain pindah tim) tidak boleh memakai TP yang sudah pindah ke tim lain.
  for (const entry of Object.values(base.teams)) {
    if (named.has(entry.teamShort) || !storedNames.has(entry.principalName)) continue;
    entry.principalName = generatePrincipalName(`${entry.teamShort}:${seasonYear}`, storedNames);
    entry.principalSkills = principalSkillsFor(entry.principalName);
    entry.principalAge = 46;
    entry.tenureSeasons = 0;
    storedNames.add(entry.principalName);
  }
  base.seasonYear = Math.round(num(r.seasonYear, 2020, 2200, seasonYear));
  base.lastNote = typeof r.lastNote === 'string' && r.lastNote ? r.lastNote : base.lastNote;
  return base;
}

/**
 * Pastikan `state.aiTeamPrincipals` ada & grid-nya sinkron dengan tim AI aktif
 * (dipanggil modul AI, `careerClock`, `negotiationEngine` & rollover).
 */
export function ensureAiTeamPrincipals(state: CareerStateV2): AiTeamPrincipalState {
  const playerShort = state.playerTeamId;
  const aiShorts = TEAMS_DATABASE.filter((t) => t.short !== playerShort).map((t) => t.short);
  const existing = state.aiTeamPrincipals;
  const keys = existing && existing.teams && typeof existing.teams === 'object' ? Object.keys(existing.teams) : [];
  const sameGrid = keys.length === aiShorts.length && aiShorts.every((s) => keys.includes(s));
  if (!existing || typeof existing !== 'object' || !sameGrid) {
    state.aiTeamPrincipals = normalizeAiTeamPrincipals(existing, playerShort, state.seasonYear ?? 2026);
  }
  return state.aiTeamPrincipals;
}

// ===== V4-15: ultimatum Performance Exit Clause & dampak morale staf =====
export interface ExitUltimatum {
  mailId: string;
  driverId: string;
  season: number;
  bonusUsd: number;
}

function normalizeExitUltimatums(raw: unknown): ExitUltimatum[] {
  return Array.isArray(raw) ? raw.filter((u): u is ExitUltimatum => Boolean(u) && typeof u.mailId === 'string'
    && typeof u.driverId === 'string' && Number.isInteger(u.season) && Number.isFinite(u.bonusUsd) && u.bonusUsd > 0) : [];
}

/** Klausul keluar di save lama hanya tercatat pada negosiasi yang disepakati. */
function normalizeExitClauses(contracts: CareerStateV2['contracts'], negotiations: unknown): CareerStateV2['contracts'] {
  const signed = new Set((Array.isArray(negotiations) ? negotiations : [])
    .filter((n) => n && n.status === 'ACCEPTED' && n.performanceExitClause === true).map((n) => n.driverId));
  for (const [id, item] of Object.entries(contracts)) {
    if (typeof item.exitClause === 'boolean') continue;
    if (signed.has(id)) item.exitClause = true;
    else delete item.exitClause;
  }
  return contracts;
}

/**
 * Pengali kinerja dari rata-rata morale staf: < 45% → 0.95..0.90, >= 85% → 1.03..1.05, sisanya netral.
 * Slot kosong diabaikan; staf tanpa catatan morale dihitung 70%.
 */
export function staffMoraleMultiplier(state: CareerStateV2, ids: readonly (string | null | undefined)[]): number {
  let sum = 0;
  let count = 0;
  for (const id of ids) {
    if (!id) continue;
    sum += state.staffMorale?.[id] ?? 70;
    count++;
  }
  if (!count) return 1;
  const morale = sum / count;
  if (morale < 45) return 0.95 - 0.05 * (45 - Math.max(0, morale)) / 45;
  if (morale >= 85) return 1.03 + 0.02 * (Math.min(100, morale) - 85) / 15;
  return 1;
}

// ===== TASK-23: Voting Perubahan Regulasi Tahunan FIA (Team Principals Vote) =====
/**
 * `CareerStateV2.regulationVoting` menyimpan 1–2 proposal aturan musim berikutnya yang dibuka
 * paruh musim (ronde ≥ `REGULATION_VOTE_OPEN_ROUND`). Pemain + seluruh AI Team Principal
 * (`aiTeamPrincipal.computeAiRegulationVotes`) memilih SETUJU / TOLAK; hasil resmi berlaku saat
 * Season Rollover (`applyPassedRegulationsAtRollover` di `advanceCareerRound`) dan menuntut
 * adaptasi Research — poin riset carry-over menahan potongan performa/rating part.
 */
export type RegulationProposalKind = 'AERO_FLOOR_CUT' | 'COST_CAP_CHANGE' | 'THERMAL_STRESS' | 'MAJOR_REG_RESET';
export const REGULATION_PROPOSAL_KINDS: readonly RegulationProposalKind[] = [
  'AERO_FLOOR_CUT',
  'COST_CAP_CHANGE',
  'THERMAL_STRESS',
  'MAJOR_REG_RESET',
];
export const REGULATION_PROPOSAL_LABELS: Record<RegulationProposalKind, string> = {
  AERO_FLOOR_CUT: 'Aero Floor Cut',
  COST_CAP_CHANGE: 'Cost Cap Reform',
  THERMAL_STRESS: 'Thermal Stress Limit',
  MAJOR_REG_RESET: 'Major Regulation Reset',
};
export const REGULATION_PROPOSAL_SUMMARIES: Record<RegulationProposalKind, string> = {
  AERO_FLOOR_CUT:
    'FIA memangkas efisiensi lantai & sayap untuk menekan downforce; tim dengan aero terbaik kehilangan keunggulan terbesarnya.',
  COST_CAP_CHANGE: 'FIA meninjau ulang plafon Cost Cap musim depan (berlaku untuk tim pemain dan seluruh tim AI).',
  THERMAL_STRESS:
    'Batas suhu PU, rem & ban diperketat; tim dengan efisiensi pendinginan lemah paling terdampak.',
  MAJOR_REG_RESET:
    'Reset regulasi besar: konsep mobil dirombak sehingga keunggulan paket lama dikompresi ke baseline.',
};

export type RegulationVote = 'YES' | 'NO';
export type RegulationVoteChoice = 'PENDING' | RegulationVote;
/** Prefix subject email Inbox proposal voting (dipakai tombol vote di `gameMenu.renderInbox`). */
export const REGULATION_VOTE_MAIL_PREFIX = 'FIA VOTE';
/** Lama jendela voting (hari kalender) sejak proposal dibuka. */
export const REGULATION_VOTE_WINDOW_DAYS = 14;
/** Ronde paruh musim pertama yang membuka siklus proposal aturan musim berikutnya. */
export const REGULATION_VOTE_OPEN_ROUND = 12;
/** Major Regulation Reset ditawarkan tiap 3 musim (3–4 musim). */
export const MAJOR_REGULATION_RESET_INTERVAL = 3;

export interface RegulationProposal {
  id: string;
  kind: RegulationProposalKind;
  /** Musim saat proposal dibuka & di-vote (paruh musim). */
  season: number;
  /** Musim berlakunya aturan hasil voting (`season + 1`). */
  targetSeason: number;
  title: string;
  summary: string;
  effectText: string;
  /** Nilai numerik efek utama (persen atau $M) — sumber `getActiveRegulationModifiers`. */
  value: number;
  /** Suara pemain (PENDING sampai pemain memilih SETUJU/TOLAK). */
  playerVote: RegulationVoteChoice;
  /** Suara tiap tim AI (short code → YES/NO), dihitung `aiTeamPrincipal.computeAiRegulationVotes`. */
  aiVotes: Record<string, RegulationVote>;
  status: 'OPEN' | 'PASSED' | 'REJECTED';
  openedIso: string;
  closesIso: string;
  resolvedIso: string;
  /** Musim saat efeknya diterapkan di Season Rollover (anti dobel). */
  appliedSeason: number;
  note: string;
}

export interface RegulationVotingState {
  /** Musim terakhir yang siklus proposal paruh musimnya sudah dibuka (anti dobel). */
  lastCycleSeason: number;
  /** Musim terakhir Major Regulation Reset ditawarkan (interval 3 musim). */
  lastMajorResetSeason: number;
  proposals: RegulationProposal[];
  lastNote: string;
  /** V4-14: musim terakhir pemain memakai jatah 1x Political Lobbying. */
  lastLobbySeason: number;
}

/** Aturan hasil voting yang berlaku pada musim berjalan (dibaca `getCostCapStatus`, AI, UI). */
export interface ActiveRegulationModifiers {
  /** Perubahan plafon Cost Cap ($M) — negatif = pemangkasan. */
  costCapDeltaM: number;
  /** Potongan downforce aero floor (%) yang sudah diterapkan pada profil rival. */
  aeroFloorCutPct: number;
  /** Penalti thermal stress (%) yang sudah diterapkan pada cooling/tyre rival. */
  thermalStressPct: number;
  /** Kompresi Major Regulation Reset (%) yang sudah diterapkan ke baseline. */
  majorResetPct: number;
  /** Daftar aturan aktif (label + musim) untuk UI/Board. */
  labels: string[];
}

export function defaultRegulationVotingState(): RegulationVotingState {
  return { lastCycleSeason: 0, lastMajorResetSeason: 2026, proposals: [], lastNote: '', lastLobbySeason: 0 };
}

function normalizeRegulationProposal(raw: unknown): RegulationProposal | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Partial<RegulationProposal>;
  if (typeof p.id !== 'string' || !p.id) return null;
  if (!REGULATION_PROPOSAL_KINDS.includes(p.kind as RegulationProposalKind)) return null;
  const kind = p.kind as RegulationProposalKind;
  const num = (v: unknown, lo: number, hi: number, fb: number): number =>
    clampNum(typeof v === 'number' && Number.isFinite(v) ? v : fb, lo, hi);
  const aiVotes: Record<string, RegulationVote> = {};
  if (p.aiVotes && typeof p.aiVotes === 'object') {
    for (const [key, value] of Object.entries(p.aiVotes)) {
      if (value === 'YES' || value === 'NO') aiVotes[key] = value;
    }
  }
  const season = Math.round(num(p.season, 2020, 2200, 2026));
  return {
    id: p.id,
    kind,
    season,
    targetSeason: Math.round(num(p.targetSeason, 2021, 2201, season + 1)),
    title: typeof p.title === 'string' && p.title ? p.title : REGULATION_PROPOSAL_LABELS[kind],
    summary: typeof p.summary === 'string' ? p.summary : REGULATION_PROPOSAL_SUMMARIES[kind],
    effectText: typeof p.effectText === 'string' ? p.effectText : '',
    value: Number((kind === 'COST_CAP_CHANGE' ? num(p.value, -15, 15, 0) : num(p.value, 0, 80, 0)).toFixed(2)),
    playerVote: p.playerVote === 'YES' || p.playerVote === 'NO' ? p.playerVote : 'PENDING',
    aiVotes,
    status: p.status === 'PASSED' || p.status === 'REJECTED' ? p.status : 'OPEN',
    openedIso: typeof p.openedIso === 'string' ? p.openedIso : '',
    closesIso: typeof p.closesIso === 'string' ? p.closesIso : '',
    resolvedIso: typeof p.resolvedIso === 'string' ? p.resolvedIso : '',
    appliedSeason: Math.round(num(p.appliedSeason, 0, 2200, 0)),
    note: typeof p.note === 'string' ? p.note : '',
  };
}

/** Normalisasi merge-safe `regulationVoting` (save lama tanpa field → belum ada proposal). */
export function normalizeRegulationVotingState(raw: unknown): RegulationVotingState {
  const base = defaultRegulationVotingState();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<RegulationVotingState>;
  const num = (v: unknown, lo: number, hi: number, fb: number): number =>
    clampNum(typeof v === 'number' && Number.isFinite(v) ? v : fb, lo, hi);
  base.lastCycleSeason = Math.round(num(r.lastCycleSeason, 0, 2200, base.lastCycleSeason));
  base.lastMajorResetSeason = Math.round(num(r.lastMajorResetSeason, 2020, 2200, base.lastMajorResetSeason));
  const rawProposals = Array.isArray(r.proposals) ? r.proposals : [];
  for (const entry of rawProposals.slice(-24)) {
    const proposal = normalizeRegulationProposal(entry);
    if (proposal) base.proposals.push(proposal);
  }
  base.lastNote = typeof r.lastNote === 'string' ? r.lastNote : base.lastNote;
  base.lastLobbySeason = Math.round(num(r.lastLobbySeason, 0, 2200, 0));
  return base;
}

/** Pastikan `state.regulationVoting` ada & berbentuk valid (idempoten; dipakai UI, clock & rollover). */
export function ensureRegulationVoting(state: CareerStateV2): RegulationVotingState {
  const existing = state.regulationVoting;
  if (!existing || typeof existing !== 'object' || !Array.isArray(existing.proposals)) {
    state.regulationVoting = normalizeRegulationVotingState(existing);
  }
  return state.regulationVoting;
}

const REG_PROFILE_KEYS: (keyof CarPerformanceProfile)[] = [
  'lowSpeedCorner',
  'highSpeedDownforce',
  'straightTopSpeed',
  'dirtyAirTolerance',
  'coolingEfficiency',
  'tyrePreservation',
];

function regHashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function regSeededUnit(seed: string): number {
  return (regHashStr(seed) % 10000) / 10000;
}

function regulationProposalValue(kind: RegulationProposalKind, a: number, b: number): number {
  if (kind === 'AERO_FLOOR_CUT') return 6 + Math.round(a * 4); // 6–10 %
  if (kind === 'COST_CAP_CHANGE') return (b < 0.6 ? -1 : 1) * (5 + Math.round(a * 10)); // ±5–15 $M
  if (kind === 'THERMAL_STRESS') return 8 + Math.round(a * 6); // 8–14 %
  return 30 + Math.round(a * 15); // MAJOR_REG_RESET 30–45 %
}

function describeRegulationProposal(
  kind: RegulationProposalKind,
  value: number,
  targetSeason: number,
): { title: string; summary: string; effectText: string } {
  const capNow = ACTIVE_REGULATIONS.specs.costCapUsdM;
  if (kind === 'AERO_FLOOR_CUT') {
    return {
      title: `Aero Floor Cut ${targetSeason}`,
      summary: REGULATION_PROPOSAL_SUMMARIES.AERO_FLOOR_CUT,
      effectText: `Downforce semua tim −${value}% (High-Speed DF & Dirty Air) · part FW/RW/UF pemain −${(
        value * 2.5
      ).toFixed(1)} rating saat rollover.`,
    };
  }
  if (kind === 'COST_CAP_CHANGE') {
    return {
      title: `${value < 0 ? 'Cost Cap Cut' : 'Cost Cap Bounce'} ${targetSeason}`,
      summary: REGULATION_PROPOSAL_SUMMARIES.COST_CAP_CHANGE,
      effectText: `Plafon Cost Cap $${capNow}M → $${capNow + value}M untuk tim pemain & seluruh tim AI.`,
    };
  }
  if (kind === 'THERMAL_STRESS') {
    return {
      title: `Thermal Stress Limit ${targetSeason}`,
      summary: REGULATION_PROPOSAL_SUMMARIES.THERMAL_STRESS,
      effectText: `Cooling Efficiency semua tim −${value}% & Tyre Preservation −${(value / 2).toFixed(
        1,
      )}% · part Sidepods −${(value * 1.5).toFixed(1)} dan Suspension −${value.toFixed(
        1,
      )} rating saat rollover.`,
    };
  }
  return {
    title: `Major Regulation Reset ${targetSeason}`,
    summary: REGULATION_PROPOSAL_SUMMARIES.MAJOR_REG_RESET,
    effectText: `Profil mobil semua tim dikompresi ${value}% ke baseline & rating part pemain dikompresi ${value}% ke 50 — poin riset carry-over menahan sebagian besar potongan.`,
  };
}

/** Aturan hasil voting yang resmi berlaku pada musim berjalan (dibaca Cost Cap, AI & UI). */
export function getActiveRegulationModifiers(state: CareerStateV2): ActiveRegulationModifiers {
  const out: ActiveRegulationModifiers = {
    costCapDeltaM: 0,
    aeroFloorCutPct: 0,
    thermalStressPct: 0,
    majorResetPct: 0,
    labels: [],
  };
  const voting = state.regulationVoting;
  if (!voting || !Array.isArray(voting.proposals)) return out;
  for (const p of voting.proposals) {
    if (p.status !== 'PASSED' || p.targetSeason !== state.seasonYear) continue;
    if (p.kind === 'COST_CAP_CHANGE') out.costCapDeltaM = Number((out.costCapDeltaM + p.value).toFixed(1));
    else if (p.kind === 'AERO_FLOOR_CUT') out.aeroFloorCutPct = Number((out.aeroFloorCutPct + p.value).toFixed(2));
    else if (p.kind === 'THERMAL_STRESS') out.thermalStressPct = Number((out.thermalStressPct + p.value).toFixed(2));
    else out.majorResetPct = Math.max(out.majorResetPct, p.value);
    out.labels.push(`${REGULATION_PROPOSAL_LABELS[p.kind]} ${p.targetSeason} (${p.title})`);
  }
  return out;
}

/** Plafon Cost Cap pemain untuk musim berjalan (aturan dasar FIA + perubahan hasil voting). */
export function getActiveCostCapLimitM(state: CareerStateV2): number {
  const mods = getActiveRegulationModifiers(state);
  return Math.max(120, Number((ACTIVE_REGULATIONS.specs.costCapUsdM + mods.costCapDeltaM).toFixed(1)));
}

/** Plafon Cost Cap internal tim AI untuk musim berjalan (mengikuti perubahan hasil voting). */
export function getAiTeamCostCapLimitM(state: CareerStateV2): number {
  const mods = getActiveRegulationModifiers(state);
  return Math.max(120, Number((AI_TEAM_COST_CAP_M + mods.costCapDeltaM).toFixed(1)));
}

export interface RegulationVoteTally {
  yes: number;
  no: number;
  abstain: number;
  totalTeams: number;
  threshold: number;
  passed: boolean;
}

/** Rekap suara: 10–11 tim AI + tim pemain; lolos bila SETUJU ≥ mayoritas semua tim. */
export function tallyRegulationVotes(state: CareerStateV2, proposal: RegulationProposal): RegulationVoteTally {
  const aiVotes = proposal.aiVotes ?? {};
  let yes = 0;
  let no = 0;
  for (const key of Object.keys(aiVotes)) {
    if (aiVotes[key] === 'YES') yes += 1;
    else if (aiVotes[key] === 'NO') no += 1;
  }
  let abstain = 0;
  if (proposal.playerVote === 'YES') yes += 1;
  else if (proposal.playerVote === 'NO') no += 1;
  else abstain += 1;
  const aiTeams = state.aiTeamPrincipals?.teams ? Object.keys(state.aiTeamPrincipals.teams).length : 0;
  const totalTeams = aiTeams + 1;
  const threshold = Math.floor(totalTeams / 2) + 1;
  return { yes, no, abstain, totalTeams, threshold, passed: yes >= threshold && yes > no };
}

/** Pemain memberikan suara SETUJU/TOLAK pada satu proposal yang masih OPEN. */
export function castRegulationVote(
  state: CareerStateV2,
  proposalId: string,
  vote: RegulationVote,
): { ok: boolean; message: string } {
  const voting = ensureRegulationVoting(state);
  const proposal = voting.proposals.find((p) => p.id === proposalId);
  if (!proposal) return { ok: false, message: 'Proposal regulasi tidak ditemukan.' };
  if (proposal.status !== 'OPEN') {
    return { ok: false, message: `Voting "${proposal.title}" sudah ditutup (${proposal.status}).` };
  }
  if (proposal.playerVote !== 'PENDING') {
    return {
      ok: false,
      message: `Suara Anda untuk "${proposal.title}" sudah tercatat: ${
        proposal.playerVote === 'YES' ? 'SETUJU' : 'TOLAK'
      }.`,
    };
  }
  proposal.playerVote = vote;
  // V4-14: tim yang sedang mencurigai pemain cenderung memilih berlawanan.
  const coalition = applyPaddockCoalitionVotes(state, proposal);
  const tally = tallyRegulationVotes(state, proposal);
  voting.lastNote = `Suara pemain ${vote} · ${proposal.title}`;
  return {
    ok: true,
    message: `Suara ${vote === 'YES' ? 'SETUJU' : 'TOLAK'} tercatat untuk "${proposal.title}" (hitung sementara ${
      tally.yes
    }–${tally.no}, ambang ${tally.threshold} dari ${tally.totalTeams} tim). Hasil resmi diumumkan FIA pada ${
      proposal.closesIso
    }.${coalition.length ? ` ${coalition.join(', ')} berkoalisi melawan suara Anda.` : ''}`,
  };
}

/**
 * FIA membuka 1–2 proposal aturan musim berikutnya pada paruh musim (ronde ≥ 12) — satu siklus per
 * musim. Major Regulation Reset ditawarkan tiap `MAJOR_REGULATION_RESET_INTERVAL` musim. Suara tim AI
 * dihitung `aiTeamPrincipal.computeAiRegulationVotes`; pemain memilih lewat `castRegulationVote`.
 */
export function openMidSeasonRegulationProposals(state: CareerStateV2, dateIso: string): string[] {
  const events: string[] = [];
  const voting = ensureRegulationVoting(state);
  if (state.currentRound < REGULATION_VOTE_OPEN_ROUND) return events;
  if (voting.lastCycleSeason === state.seasonYear) return events;
  voting.lastCycleSeason = state.seasonYear;
  const season = state.seasonYear;
  const target = season + 1;
  const seed = `fia-reg:${season}`;
  const kinds: RegulationProposalKind[] = [];
  const majorDue = season - voting.lastMajorResetSeason >= MAJOR_REGULATION_RESET_INTERVAL;
  if (majorDue) {
    kinds.push('MAJOR_REG_RESET');
    voting.lastMajorResetSeason = season;
  }
  const pool: RegulationProposalKind[] = ['AERO_FLOOR_CUT', 'COST_CAP_CHANGE', 'THERMAL_STRESS'];
  const wanted = majorDue ? 2 : regSeededUnit(`${seed}:count`) > 0.35 ? 2 : 1;
  const ordered = [...pool].sort((a, b) => regSeededUnit(`${seed}:${a}`) - regSeededUnit(`${seed}:${b}`));
  for (const kind of ordered) {
    if (kinds.length >= wanted) break;
    kinds.push(kind);
  }
  for (const kind of kinds) {
    const value = regulationProposalValue(
      kind,
      regSeededUnit(`${seed}:${kind}:a`),
      regSeededUnit(`${seed}:${kind}:b`),
    );
    const text = describeRegulationProposal(kind, value, target);
    const proposal: RegulationProposal = {
      id: `reg_${season}_${kind.toLowerCase()}`,
      kind,
      season,
      targetSeason: target,
      title: text.title,
      summary: text.summary,
      effectText: text.effectText,
      value,
      playerVote: 'PENDING',
      aiVotes: {},
      status: 'OPEN',
      openedIso: dateIso,
      closesIso: addDaysIso(dateIso, REGULATION_VOTE_WINDOW_DAYS),
      resolvedIso: '',
      appliedSeason: 0,
      note: '',
    };
    proposal.aiVotes = computeAiRegulationVotes(state, proposal);
    voting.proposals.push(proposal);
    addInboxEmail(state, {
      from: 'FIA · Regulation Commission',
      role: 'Team Principals Vote',
      tag: 'FIA',
      subject: `${REGULATION_VOTE_MAIL_PREFIX} ${target} · ${proposal.title}`,
      body: `${proposal.summary} ${proposal.effectText} Semua Team Principal (termasuk Anda) memberi suara SETUJU / TOLAK sampai ${proposal.closesIso}. Balas dari Inbox ini atau buka Board → FIA Regulation Vote. Hasil resmi berlaku pada Season Rollover ${season} → ${target} dan menuntut adaptasi Research: poin riset carry-over Anda menahan sebagian besar potongan performa.`,
      dateIso,
    });
    events.push(`FIA VOTE OPEN · ${proposal.title} · ${proposal.effectText} · tutup ${proposal.closesIso}`);
  }
  voting.lastNote = `Siklus voting ${season} · ${kinds.length} proposal untuk musim ${target}`;
  return events;
}

/** Tutup voting yang jendelanya sudah lewat: hitung suara, kirim email hasil resmi FIA. */
export function resolveOpenRegulationProposals(state: CareerStateV2, dateIso: string): string[] {
  const voting = ensureRegulationVoting(state);
  const events: string[] = [];
  for (const p of voting.proposals) {
    if (p.status !== 'OPEN') continue;
    if (p.closesIso && dateIso <= p.closesIso) continue;
    const tally = tallyRegulationVotes(state, p);
    p.status = tally.passed ? 'PASSED' : 'REJECTED';
    p.resolvedIso = dateIso;
    p.note = `SETUJU ${tally.yes} · TOLAK ${tally.no} · abstain ${tally.abstain} (ambang ${tally.threshold}/${tally.totalTeams})`;
    addInboxEmail(state, {
      from: 'FIA · Regulation Commission',
      role: 'Team Principals Vote',
      tag: 'FIA',
      subject: `FIA VOTE ${p.status} · ${p.title}`,
      body: `Voting ditutup · ${p.note}. ${
        tally.passed
          ? `Aturan "${p.title}" RESMI BERLAKU mulai musim ${p.targetSeason}. ${p.effectText} Siapkan adaptasi Research (R&D mode RESEARCH) sebelum rollover agar potongan performa lebih ringan.`
          : `Proposal "${p.title}" DITOLAK — regulasi musim ${p.targetSeason} tetap memakai aturan FIA yang berlaku sekarang.`
      }`,
      dateIso,
    });
    events.push(`FIA VOTE ${p.status} · ${p.title} · ${p.note}`);
  }
  if (events.length > 0) voting.lastNote = events[events.length - 1];
  return events;
}

/** Faktor kehilangan efek regulasi untuk tim AI: poin riset carry-over menahan sebagian potongan. */
function aiRegulationAdaptFactor(state: CareerStateV2, teamShort: string): number {
  const pts = state.aiTeamPrincipals?.teams?.[teamShort]?.researchPts ?? 0;
  return 1 - 0.55 * clampNum(pts / 40, 0, 1);
}

/** Faktor kehilangan efek regulasi untuk pemain (poin riset carry-over ≥ 25 = adaptasi maksimum −50%). */
function playerRegulationAdaptFactor(state: CareerStateV2): number {
  return 1 - 0.5 * clampNum(state.nextSeasonResearchPts / 25, 0, 1);
}

function scaleRivalProfileKeys(
  state: CareerStateV2,
  keys: (keyof CarPerformanceProfile)[],
  lossPct: number,
): number {
  let changed = 0;
  const ratings = state.rivalTeamRatings ?? {};
  for (const short of Object.keys(ratings)) {
    const profile = ratings[short];
    if (!profile) continue;
    const scale = 1 - (lossPct / 100) * aiRegulationAdaptFactor(state, short);
    for (const key of keys) {
      const before = profile[key];
      profile[key] = Number(clampNum(before * scale, 0.85, 1.18).toFixed(4));
      if (profile[key] !== before) changed += 1;
    }
  }
  return changed;
}

function scalePlayerPartRatings(state: CareerStateV2, partTypes: PartType[], lossRating: number): number {
  const loss = lossRating * playerRegulationAdaptFactor(state);
  if (!(loss > 0)) return 0;
  let changed = 0;
  for (const bp of state.partBlueprints) {
    if (!partTypes.includes(bp.partType)) continue;
    const before = bp.perfRating;
    bp.perfRating = Number(clampNum(before - loss, 20, 100).toFixed(2));
    if (bp.perfRating !== before) changed += 1;
  }
  return changed;
}

/** Major Regulation Reset: kompresi profil rival & rating part pemain kembali ke baseline. */
function compressTowardBaseline(state: CareerStateV2, pct: number): number {
  let changed = 0;
  const ratings = state.rivalTeamRatings ?? {};
  for (const short of Object.keys(ratings)) {
    const profile = ratings[short];
    if (!profile) continue;
    const compression = (pct / 100) * aiRegulationAdaptFactor(state, short);
    for (const key of REG_PROFILE_KEYS) {
      const before = profile[key];
      profile[key] = Number(clampNum(1 + (before - 1) * (1 - compression), 0.85, 1.18).toFixed(4));
      if (profile[key] !== before) changed += 1;
    }
  }
  const playerCompression = (pct / 100) * playerRegulationAdaptFactor(state);
  for (const bp of state.partBlueprints) {
    const before = bp.perfRating;
    bp.perfRating = Number(clampNum(50 + (before - 50) * (1 - playerCompression), 20, 100).toFixed(2));
    if (bp.perfRating !== before) changed += 1;
  }
  return changed;
}

/**
 * Terapkan aturan hasil voting pada Season Rollover. Dipanggil `advanceCareerRound` tepat setelah
 * `seasonYear` naik dan SEBELUM `nextSeasonResearchPts` dipotong 50% — poin riset carry-over pemain &
 * `researchPts` tim AI menjadi faktor adaptasi Research. Idempoten per musim target (`appliedSeason`).
 */
export function applyPassedRegulationsAtRollover(state: CareerStateV2, closedSeason: number): string[] {
  const voting = ensureRegulationVoting(state);
  const events: string[] = [];
  const newSeason = state.seasonYear;
  const applied: string[] = [];
  for (const p of voting.proposals) {
    if (p.status !== 'PASSED' || p.targetSeason !== newSeason || p.appliedSeason === newSeason) continue;
    p.appliedSeason = newSeason;
    if (p.kind === 'AERO_FLOOR_CUT') {
      const rivals = scaleRivalProfileKeys(state, ['highSpeedDownforce', 'dirtyAirTolerance'], p.value);
      const parts = scalePlayerPartRatings(state, ['FRONT_WING', 'REAR_WING', 'UNDERFLOOR'], p.value * 2.5);
      applied.push(`Aero Floor Cut −${p.value}% (${rivals} atribut rival & ${parts} blueprint aero dipangkas)`);
    } else if (p.kind === 'THERMAL_STRESS') {
      const cool = scaleRivalProfileKeys(state, ['coolingEfficiency'], p.value);
      const tyres = scaleRivalProfileKeys(state, ['tyrePreservation'], p.value / 2);
      const sidepods = scalePlayerPartRatings(state, ['SIDEPODS'], p.value * 1.5);
      const suspension = scalePlayerPartRatings(state, ['SUSPENSION'], p.value);
      applied.push(
        `Thermal Stress −${p.value}% cooling / −${(p.value / 2).toFixed(1)}% tyre (${
          cool + tyres
        } atribut rival & ${sidepods + suspension} blueprint dipangkas)`,
      );
    } else if (p.kind === 'MAJOR_REG_RESET') {
      const changed = compressTowardBaseline(state, p.value);
      applied.push(
        `Major Regulation Reset ${p.value}% (${changed} nilai profil/blueprint dikompresi ke baseline)`,
      );
    } else {
      applied.push(
        `Cost Cap $${ACTIVE_REGULATIONS.specs.costCapUsdM}M → $${getActiveCostCapLimitM(state)}M (AI internal $${getAiTeamCostCapLimitM(state)}M)`,
      );
    }
  }
  if (applied.length > 0) {
    addInboxEmail(state, {
      from: 'FIA · Regulation Commission',
      role: 'Technical & Sporting Regulations',
      tag: 'FIA',
      subject: `Regulasi ${newSeason} Resmi Berlaku · ${applied.length} perubahan`,
      body: `Hasil Team Principals Vote musim ${closedSeason} resmi berlaku mulai musim ${newSeason}: ${applied.join(
        ' · ',
      )}. Poin riset carry-over Anda (${
        state.nextSeasonResearchPts
      }) menahan ${Math.round((1 - playerRegulationAdaptFactor(state)) * 100)}% potongan performa — lanjutkan R&D mode RESEARCH untuk musim berikutnya.`,
    });
    for (const line of applied) events.push(`REGULASI ${newSeason} · ${line}`);
    voting.lastNote = `Rollover ${closedSeason} → ${newSeason} · ${applied.length} aturan hasil voting berlaku`;
  }
  return events;
}

interface LicencePenalty { dateIso: string; pts: number; reason: string }
interface RaceReplacement { driverId: string; reason: string; seat?: 0 | 1 }

export interface CashflowMonth {
  month: string;
  balanceUsd: number;
  incomeUsd: number;
  expenseUsd: number;
  payrollUsd: number;
  freightUsd: number;
}

export interface CareerStateV2 {
  contracts: Record<string, { endYear: number; salaryM: number; role: string; exitClause?: boolean }>;
  /** V4-15: pembalap yang mengaktifkan klausul keluar & menunggu jawaban pemain (batas: akhir pekan GP berikutnya). */
  exitUltimatums: ExitUltimatum[];
  sponsorRenewals: string[];
  cashflowHistory: CashflowMonth[];
  lastFreightKey: string;
  penaltyPoints: Record<string, LicencePenalty[]>;
  activeRaceBan: Record<string, number>;
  servingRaceBans: string[];
  unavailableDriver: { seat: 0 | 1; round: number; reason: string } | null;
  raceReplacements: Record<string, RaceReplacement>;
  staffMorale: Record<string, number>;
  staffRecords: Record<string, { salaryM?: number; contractEndYear?: number; teams: string[]; titles: number[]; employer?: string; promotedSeason?: number }>;
  pendingPoachOffers: { mailId: string; staffId: string; team: string; salaryM: number; buyoutUsd: number }[];
  principal?: { name: string; country: string; avatar: number };
  commercial?: CommercialState;
  driverLoans: DriverLoan[];
  seasonHistory: SeasonHistory[];
  allTimeRecords: { wins: number; poles: number; podiums: number };
  hallOfFameRetirees: { id: string; name: string; season: number; ovr: number }[];
  regen?: RegenState;
  version: 2;
  seasonYear: number;
  /**
   * Tim yang dikelola pemain: short code 11 tim F1 2026 (Mode A / TASK-02) atau
   * singkatan 3 huruf Tim ke-12 saat `customTeam` terisi (Mode B / TASK-03).
   */
  playerTeamId: string;
  /** Tim ke-12 buatan pemain (Mode B, TASK-03). `null` = pakai 11 tim F1 2026 di `teamsDatabase`. */
  customTeam: CustomTeamIdentity | null;
  currentDateIso: string;
  currentRound: number;
  raceCompletedThisRound: boolean;
  sprintCompletedThisRound: boolean;
  teamReputation: number; // 0..100
  reputationHistory: { dateIso: string; reputation: number }[];
  boardConfidence: number; // 0..100
  /** VIP rename hook (TASK-01): key 'driver:<id>' | 'sponsor:<id>' | ... -> custom display name. */
  customNameOverrides: CustomNameOverrideMap;

  balanceUsd: number;
  bankLoan: { startMonth: number; paid: number; totalUsd: number } | null;
  minorityInvestor: boolean;
  capSanction: { season: number; reductionPct: number; summary: string } | null;
  pitGarageOrder: string[];
  concorde: {
    season: number;
    prizeUsd: number;
    grant: boolean;
    entryFeeUsd: number;
    paidMonths: number;
  };
  costCapSpentM: number;
  nonCapSpentM: number;
  costCapWarned: boolean;
  costCapLowWarned: boolean;

  teamPoints: Record<string, number>;
  driverPoints: Record<number, number>;

  activeSeats: { car1DriverId: string; car2DriverId: string; reserveDriverId: string | null };
  academyDriverIds: string[];
  fp1RookieDriverIdx: 0 | 1 | null;
  rookieFp1Counts: [number, number];
  fp1RookieProcessedRound: number;

  carEngineers: { TECHNICAL_DIRECTOR: string; HEAD_OF_AERO: string; CHIEF_DESIGNER: string };
  raceEngineers: { car1EngineerId: string; car2EngineerId: string };
  driverEngineerAffinity: Record<string, number>;
  gardeningLeaveQueue: GardeningLeaveEntry[];

  atrState: AtrPeriodState;
  partBlueprints: PartBlueprint[];
  activeRdProjects: RdProject[];
  manufacturingQueue: ManufacturingOrder[];
  /**
   * TASK-07: unit SPARE (cadangan garasi) per blueprintId — unit yang sedang terpasang di
   * Car #1 / Car #2 TIDAK dihitung di sini (lihat `getFittedUnits` di carDevelopment.ts).
   */
  warehouseStock: Record<string, number>;
  fittedSpecs: { car1: Record<PartType, string>; car2: Record<PartType, string> };
  nextSeasonResearchPts: number;
  nextSeasonResearchByPart: Record<PartType, number>;
  puPool: { car1: CarPuPool; car2: CarPuPool };
  pendingGridPenalty: { car1: number; car2: number };
  /** TASK-07: Parc Fermé Pit-Lane Start (ganti Spec part setelah Qualifying) untuk balapan berikutnya. */
  pendingPitLaneStart: PendingPitLaneStart;
  /** TASK-06: fokus sub-atribut per blueprint hasil proyek R&D (blueprintId → profil). */
  rdPartFocus: Record<string, RdPartFocusProfile>;
  /** TASK-06: feedback kelemahan mobil pasca-balapan dari pembalap (maks 12 entri terbaru). */
  rdDriverFeedback: RdDriverFeedbackEntry[];

  rivalTeamRatings: Record<string, CarPerformanceProfile>;
  driverProgression: Record<string, DriverProgressEntry>;
  scoutingReports: Record<string, ScoutReport>;
  activeScouts: ActiveScout[];
  negotiations: DriverNegotiation[];
  activeSponsors: ActiveSponsorState[];
  pendingObligations: PendingObligation[];
  inbox: InboxEmail[];
  nextMailId: number;
  facilities: Record<FacilityId, FacilityState>;
  /** TASK-04: paket Customer TRC (gearbox + suspension pabrikan) vs Full Works mandiri. */
  trcProgram: TrcProgramState;
  /** TASK-05: program Power Unit — Customer PU Lease vs In-House Powertrain Division. */
  powertrainProgram: PowertrainProgramState;
  /** TASK-08: program berat mobil (768 kg min, pilihan build + Bare Carbon). */
  weightProgram: CarWeightProgramState;
  /** TASK-08: proyek R&D selesai yang menunggu verifikasi correlation di FP1 berikutnya. */
  pendingCorrelationChecks: PendingCorrelationCheck[];
  /** TASK-08: correlation mismatch yang terbongkar di FP1 + status rollback/fix-nya. */
  correlationIssues: CorrelationIssue[];
  /** TASK-08: kunci briefing pre-weekend terakhir yang terkirim (`<seasonYear>-R<round>`), anti dobel H-2/H-1. */
  lastBriefingKey: string;
  /** TASK-09: inovasi grey-area/curang aktif, Heat Meter FIA, riwayat & protes tim AI. */
  greyAreaProgram: GreyAreaProgramState;
  /** TASK-20: tekanan Board (pemecatan & tawaran pindah tim) + target finis pre-race Car #1/#2. */
  pressureAndTargets: PressureAndTargetsState;
  /** TASK-21: kelelahan kru pit (triple-header) + program latihan mingguan kru (Manual/Template/Otomatis). */
  pitCrewTraining: PitCrewTrainingState;
  /** TASK-22: AI Team Principal - Cost Cap/kas/fasilitas + perilaku tiap tim AI (bukan tim pemain). */
  aiTeamPrincipals: AiTeamPrincipalState;
  /** V3-12: roster 2 pembalap per tim AI (short -> [car #1, car #2] driverDbId), merge-safe. */
  aiTeamRosters: Record<string, [string, string]>;
  /** TASK-23: voting perubahan regulasi tahunan FIA (proposal paruh musim + hasil Team Principals Vote). */
  regulationVoting: RegulationVotingState;
  /** V3 Fase 1: buku klasemen resmi FIA 2026 (poin per driverDbId, Countback Art. 7.2, H2H, DHL Pit Stop, Career History). */
  championshipBook: ChampionshipBookState;
  feederBook: FeederBook;
  /** V3-13: paddock dilemmas, FIA Prize Giving Gala snapshot & next-year car launch concept (merge-safe). */
  paddockEvents: PaddockEventsState;
}

import { createFeederBook, normalizeFeederBook, simulateFeederRound, finishFeederSeason, initializeFeederLicences,
  type FeederBook, type LicenceEntry } from './feederSeries';

// ===== TASK-04: helper program Customer TRC vs Full Works =====
/**
 * Pemasok TRC untuk sebuah tim: tim ber-status WORKS dengan string `powerUnit` yang sama.
 * `null` bila tidak ada pemasok yang cocok (mis. program mesin eksklusif).
 */
export function resolveTrcSupplierForTeam(team: TeamDbEntry): TeamShort | null {
  const works = TEAMS_DATABASE.find((t) => t.puStatus === 'WORKS' && t.powerUnit === team.powerUnit);
  return works ? works.short : null;
}

/** Normalisasi short code pemasok TRC → selalu ber-status WORKS (tim CUSTOMER ditelusuri ke induknya). */
export function normalizeTrcSupplier(
  supplierShort: string | null | undefined,
  fallbackTeam?: TeamDbEntry,
): TeamShort | null {
  const picked = findTeamById(supplierShort);
  if (picked) {
    if (picked.puStatus === 'WORKS') return picked.short;
    const chained = resolveTrcSupplierForTeam(picked);
    if (chained) return chained;
  }
  return fallbackTeam ? resolveTrcSupplierForTeam(fallbackTeam) : null;
}

/** Program TRC bawaan tim: tim CUSTOMER memakai paket Customer TRC dari pemasok PU-nya, WORKS = Full Works. */
export function defaultTrcProgramForTeam(team: TeamDbEntry, seasonYear = 2026): TrcProgramState {
  if (team.puStatus === 'CUSTOMER') {
    return {
      mode: 'CUSTOMER_TRC',
      supplierTeamId: resolveTrcSupplierForTeam(team),
      activeSinceSeason: seasonYear,
      pendingMode: null,
      pendingSupplierTeamId: null,
    };
  }
  return {
    mode: 'FULL_WORKS',
    supplierTeamId: null,
    activeSinceSeason: seasonYear,
    pendingMode: null,
    pendingSupplierTeamId: null,
  };
}

/** Bangun program TRC dari pilihan wizard. Tim WORKS dipaksa Full Works (manufaktur sendiri). */
export function buildTrcProgram(
  team: TeamDbEntry,
  choice?: TrcChoice | null,
  seasonYear = 2026,
): TrcProgramState {
  const base = defaultTrcProgramForTeam(team, seasonYear);
  if (!choice) return base;
  if (choice.mode === 'FULL_WORKS') {
    return { ...base, mode: 'FULL_WORKS', supplierTeamId: null };
  }
  if (team.puStatus === 'WORKS') return base;
  const supplier = normalizeTrcSupplier(choice.supplierTeamId, team) ?? base.supplierTeamId;
  return { ...base, mode: 'CUSTOMER_TRC', supplierTeamId: supplier };
}

/** Pastikan `state.trcProgram` ada & valid (merge-safe untuk save lama tanpa field TRC). */
export function ensureTrcProgram(state: CareerStateV2): TrcProgramState {
  const team = getPlayerTeam(state);
  const raw = state.trcProgram as Partial<TrcProgramState> | undefined;
  const fallback = defaultTrcProgramForTeam(team, state.seasonYear ?? 2026);
  if (!raw || typeof raw !== 'object' || (raw.mode !== 'FULL_WORKS' && raw.mode !== 'CUSTOMER_TRC')) {
    state.trcProgram = fallback;
    return fallback;
  }
  const mode: TrcSupplyMode = raw.mode;
  const pendingMode: TrcSupplyMode | null =
    raw.pendingMode === 'FULL_WORKS' || raw.pendingMode === 'CUSTOMER_TRC' ? raw.pendingMode : null;
  const supplierTeamId: TeamShort | null =
    mode === 'CUSTOMER_TRC' ? normalizeTrcSupplier(raw.supplierTeamId, team) : null;
  const pendingSupplierTeamId: TeamShort | null =
    pendingMode === 'CUSTOMER_TRC' ? normalizeTrcSupplier(raw.pendingSupplierTeamId, team) : null;
  const activeSinceSeason =
    typeof raw.activeSinceSeason === 'number' ? raw.activeSinceSeason : state.seasonYear ?? 2026;
  if (
    raw.mode === mode &&
    raw.supplierTeamId === supplierTeamId &&
    raw.pendingMode === pendingMode &&
    raw.pendingSupplierTeamId === pendingSupplierTeamId &&
    raw.activeSinceSeason === activeSinceSeason
  ) {
    return raw as TrcProgramState;
  }
  const normalized: TrcProgramState = {
    mode,
    supplierTeamId,
    activeSinceSeason,
    pendingMode,
    pendingSupplierTeamId,
  };
  state.trcProgram = normalized;
  return normalized;
}

/** Nilai penghematan Cost Cap ($M) untuk mode TRC aktif (0 = Full Works). */
export function getTrcCostCapSavingM(state: CareerStateV2): number {
  return ensureTrcProgram(state).mode === 'CUSTOMER_TRC' ? TRC_CUSTOMER_COST_CAP_SAVING_M : 0;
}

/** Slot Design Centre tambahan saat Customer TRC (dibebaskan dari desain gearbox/suspensi). */
export function getTrcExtraRdSlots(state: CareerStateV2): number {
  return ensureTrcProgram(state).mode === 'CUSTOMER_TRC' ? TRC_CUSTOMER_EXTRA_RD_SLOTS : 0;
}

/** Tim pemasok TRC aktif (`null` saat Full Works). */
export function getTrcSupplierTeam(state: CareerStateV2): TeamDbEntry | null {
  const trc = ensureTrcProgram(state);
  if (trc.mode !== 'CUSTOMER_TRC' || !trc.supplierTeamId) return null;
  return findTeamById(trc.supplierTeamId) ?? null;
}

/**
 * Plafon rating part SUSPENSION untuk paket Customer TRC: performa suspensi/gearbox terkunci
 * maksimal setara mobil tim pemasok induk (`50 + (rating - 90)` = skala blueprint tim).
 * Spesifikasi dasar tim pemain sendiri tidak pernah diturunkan: bila baseline tim lebih tinggi
 * dari skala pemasok, baseline itulah plafon efektifnya (tanpa pengembangan lanjutan).
 * `null` = Full Works (bebas mengembangkan sampai batas normal).
 */
export function getTrcSuspensionCapRating(state: CareerStateV2): number | null {
  const supplier = getTrcSupplierTeam(state);
  if (!supplier) return null;
  const supplierCap = clampNum(50 + (supplier.rating - 90), 20, 95);
  const ownBaseline = clampNum(50 + (getPlayerTeam(state).rating - 90), 20, 95);
  return Math.max(supplierCap, ownBaseline);
}

// ===== TASK-08: helper berat mobil (768 kg min) & sinkronisasi fisika =====
/** Batas berat minimum resmi (sumber: `ACTIVE_REGULATIONS.specs.minWeightKg` = 768 kg). */
export const CAR_WEIGHT_MIN_KG = ACTIVE_REGULATIONS.specs.minWeightKg;
/** Penalti berat: tiap +3 kg di atas minimum ≈ 0.10 detik/lap. */
export const CAR_WEIGHT_PENALTY_SEC_PER_3KG = 0.1;
/** Bare Carbon (kupas cat) memangkas 1.2 kg per mobil, 1× per ronde. */
export const BARE_CARBON_CUT_KG = 1.2;
/** Biaya kepercayaan sponsor utama untuk sekali Bare Carbon (poin trustPct). */
export const BARE_CARBON_SPONSOR_TRUST_COST = 2;

export interface CarWeightBuildMeta {
  label: string;
  baseKg: number;
  /** Pengali kerusakan mekanis di f1Physics (High-Strength lebih awet, Lightweight lebih rapuh). */
  mechDmgMult: number;
  /** Pengali wear komponen di f1Physics. */
  wearMult: number;
  note: string;
}

export const CAR_WEIGHT_BUILD_META: Record<CarWeightBuildChoice, CarWeightBuildMeta> = {
  STANDARD: {
    label: 'Standard',
    baseKg: CAR_WEIGHT_MIN_KG + 8,
    mechDmgMult: 1,
    wearMult: 1,
    note: 'Konstruksi standar: +8 kg di atas minimum, tidak ada bonus/penalti durabilitas.',
  },
  HIGH_STRENGTH: {
    label: 'High-Strength',
    baseKg: CAR_WEIGHT_MIN_KG + 15,
    mechDmgMult: 0.85,
    wearMult: 0.92,
    note: 'Struktur diperkuat: +15 kg, kerusakan mekanis −15% & wear −8%.',
  },
  LIGHTWEIGHT: {
    label: 'Lightweight',
    baseKg: CAR_WEIGHT_MIN_KG + 2,
    mechDmgMult: 1.15,
    wearMult: 1.05,
    note: 'Monokok ringan: hanya +2 kg, tetapi kerusakan mekanis +15% & wear +5%.',
  },
};

export function defaultWeightProgram(): CarWeightProgramState {
  return { buildChoice: 'STANDARD', bareCarbonThisRound: { car1: false, car2: false } };
}

/** Merge-safe untuk save lama tanpa `weightProgram`. */
export function normalizeWeightProgram(raw: unknown): CarWeightProgramState {
  const def = defaultWeightProgram();
  if (!raw || typeof raw !== 'object') return def;
  const p = raw as Partial<CarWeightProgramState>;
  const choice = p.buildChoice === 'HIGH_STRENGTH' || p.buildChoice === 'LIGHTWEIGHT' ? p.buildChoice : def.buildChoice;
  return {
    buildChoice: choice,
    bareCarbonThisRound: {
      car1: p.bareCarbonThisRound?.car1 === true,
      car2: p.bareCarbonThisRound?.car2 === true,
    },
  };
}

/** Berat mobil saat ini (kg): base build − 1.2 kg bila Bare Carbon aktif ronde ini. */
export function getCarWeightKg(state: CareerStateV2, carIndex: 0 | 1): number {
  const prog = normalizeWeightProgram(state.weightProgram);
  const base = CAR_WEIGHT_BUILD_META[prog.buildChoice].baseKg;
  const stripped = carIndex === 1 ? prog.bareCarbonThisRound.car2 : prog.bareCarbonThisRound.car1;
  const chassis = state.fittedSpecs[carIndex === 0 ? 'car1' : 'car2'].CHASSIS;
  const rating = state.partBlueprints.find(bp => bp.id === chassis)?.perfRating ?? 50;
  const designer = getCarEngineerById(state.carEngineers.CHIEF_DESIGNER);
  // Lighter construction is unlocked by chassis development, up to 18% of excess mass.
  const saving = (base - CAR_WEIGHT_MIN_KG) * clampNum((rating - 50) / 20, 0, 1)
    * .18 * (designer?.ratings.chassis ?? 0) / 100;
  return Math.max(CAR_WEIGHT_MIN_KG, base - saving - (stripped ? BARE_CARBON_CUT_KG : 0));
}

/** Penalti lap-time (dtk/lap) dari kelebihan berat: +3 kg ≈ +0.10 dtk. */
export function getCarWeightPenaltySecPerLap(state: CareerStateV2, carIndex: 0 | 1): number {
  const excessKg = Math.max(0, getCarWeightKg(state, carIndex) - CAR_WEIGHT_MIN_KG);
  return Number(((excessKg / 3) * CAR_WEIGHT_PENALTY_SEC_PER_3KG).toFixed(3));
}

export interface CarWeightPhysicsMods {
  car1Kg: number;
  car2Kg: number;
  buildChoice: CarWeightBuildChoice;
  mechDmgMult: number;
  wearMult: number;
}

/** Netral (belum disinkronkan = tanpa penalti); pola sama seperti `NEUTRAL_POWERTRAIN_PHYSICS_MODS` TASK-05. */
export const NEUTRAL_CAR_WEIGHT_MODS: CarWeightPhysicsMods = {
  car1Kg: CAR_WEIGHT_MIN_KG,
  car2Kg: CAR_WEIGHT_MIN_KG,
  buildChoice: 'STANDARD',
  mechDmgMult: 1,
  wearMult: 1,
};

let activeCarWeightMods: CarWeightPhysicsMods = { ...NEUTRAL_CAR_WEIGHT_MODS };

/** Dibaca `f1Physics.step` untuk mobil pemain (mobil AI tidak pernah menerima `carPerf` → selalu netral). */
export function getActiveCarWeightPhysicsMods(): CarWeightPhysicsMods {
  return activeCarWeightMods;
}

/** Sinkronkan modifier berat ke store fisika (dipanggil `saveCareerState`, pola TASK-05). */
export function syncCarWeightPhysicsFromState(state: CareerStateV2): void {
  const prog = normalizeWeightProgram(state.weightProgram);
  const meta = CAR_WEIGHT_BUILD_META[prog.buildChoice];
  activeCarWeightMods = {
    car1Kg: getCarWeightKg(state, 0),
    car2Kg: getCarWeightKg(state, 1),
    buildChoice: prog.buildChoice,
    mechDmgMult: meta.mechDmgMult,
    wearMult: meta.wearMult,
  };
}

// ===== TASK-09: Grey-area program defaults, merge-safe normalize & store fisika =====
/** SUBTLE MODE hanya aktif saat Q3/overtake → gain rata-rata lap ~50% dari FULL BLAST. */
export const GREY_AREA_SUBTLE_PACE_FACTOR = 0.5;

export function defaultGreyAreaProgram(): GreyAreaProgramState {
  return {
    active: null,
    history: [],
    tdBannedParts: [],
    bannedNextSeasonParts: [],
    lastRaceProcessedKey: '',
    staffWatch: { engineers: {}, drivers: {}, initialized: false },
    rivalPaceBaseline: {},
    suspiciousRivals: [],
    protests: [],
    lastSeenSeason: 0,
    pendingDiscovery: null,
    prototypeInProgress: null,
    spyEvent: null,
    spyHeatInnovationId: '',
    discoveryClockIso: '',
    discoverySeason: 0,
    discoveriesThisSeason: 0,
    lastHuntIso: '',
    huntResolvesIso: '',
    lastTechnicalQueryIso: '',
    paddockTensions: [],
    winStreak: { teamShort: '', count: 0 },
    lastTickIso: '',
  };
}

/** Maksimum entri `paddockTensions` yang disimpan. */
export const PADDOCK_TENSION_MAX = 8;
/** Ambang kecurigaan: di atas ini tim menolak lobi & berkoalisi melawan pemain. */
export const PADDOCK_HOSTILE_PCT = 40;

const isoOr = (v: unknown, fb = ''): string => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : fb);

function normalizeGreyDiscovery(raw: unknown): GreyAreaDiscovery | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<GreyAreaDiscovery>;
  const createdIso = isoOr(r.createdIso);
  const expiresIso = isoOr(r.expiresIso);
  if (!GREY_AREA_TIER_IDS.includes(r.tier as GreyAreaTier) || !createdIso || !expiresIso) return null;
  const num = (v: unknown, lo: number, hi: number, fb: number): number =>
    clampNum(typeof v === 'number' && Number.isFinite(v) ? v : fb, lo, hi);
  const str = (v: unknown, fb: string): string => (typeof v === 'string' && v ? v : fb);
  return {
    id: str(r.id, `eureka_${createdIso}`),
    tier: r.tier as GreyAreaTier,
    title: str(r.title, 'Grey Area Concept'),
    concept: str(r.concept, ''),
    partType: PART_TYPES.includes(r.partType as PartType) ? (r.partType as PartType) : 'UNDERFLOOR',
    sourceRole:
      r.sourceRole === 'TECHNICAL_DIRECTOR' || r.sourceRole === 'HEAD_OF_AERO' ? r.sourceRole : 'CHIEF_DESIGNER',
    sourceEngineerId: str(r.sourceEngineerId, ''),
    sourceEngineerName: str(r.sourceEngineerName, '-'),
    lapGainSec: num(r.lapGainSec, 0, 0.6, 0.15),
    subtleHeatPerRace: num(r.subtleHeatPerRace, 0, 100, 5),
    fullBlastHeatPerRace: num(r.fullBlastHeatPerRace, 0, 100, 20),
    packagingHeatReductionPct: num(r.packagingHeatReductionPct, 0, 90, 30),
    prototypeDays: Math.round(num(r.prototypeDays, 7, 14, 10)),
    prototypeCostM: num(r.prototypeCostM, 0.8, 2.5, 1.5),
    createdIso,
    expiresIso,
    fromNewRegulation: r.fromNewRegulation === true,
    fiaCleared: r.fiaCleared === true,
  };
}

function normalizeGreyPrototype(raw: unknown): GreyAreaPrototype | null {
  const base = normalizeGreyDiscovery(raw);
  if (!base) return null;
  const r = raw as Partial<GreyAreaPrototype>;
  const startedIso = isoOr(r.startedIso, base.createdIso);
  return {
    ...base,
    startedIso,
    completesIso: isoOr(r.completesIso, addDaysIso(startedIso, base.prototypeDays)),
    mode: r.mode === 'FULL_BLAST' ? 'FULL_BLAST' : 'SUBTLE',
  };
}

function normalizePaddockTensions(raw: unknown): PaddockTension[] {
  if (!Array.isArray(raw)) return [];
  const statuses: PaddockTensionStatus[] = ['SUSPICION', 'QUERY', 'TD_ISSUED', 'CLEARED'];
  const num = (v: unknown, fb: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fb);
  return raw
    .filter(
      (x): x is PaddockTension =>
        Boolean(x) && typeof x === 'object' && typeof x.accuser === 'string' && typeof x.target === 'string',
    )
    .map((x) => ({
      accuser: x.accuser,
      target: x.target,
      levelPct: clampNum(num(x.levelPct, 0), 0, 100),
      status: statuses.includes(x.status) ? x.status : 'SUSPICION',
      partType: PART_TYPES.includes(x.partType) ? x.partType : 'UNDERFLOOR',
      season: num(x.season, 2026),
      round: num(x.round, 1),
      note: typeof x.note === 'string' ? x.note : '',
    }))
    .slice(0, PADDOCK_TENSION_MAX);
}

/** V4-14: tingkat permusuhan sebuah tim AI terhadap pemain (0..100, dua arah). */
export function paddockHostilityPct(state: CareerStateV2, teamShort: string): number {
  let level = 0;
  for (const t of state.greyAreaProgram?.paddockTensions ?? []) {
    const involved =
      (t.accuser === teamShort && t.target === state.playerTeamId) ||
      (t.target === teamShort && t.accuser === state.playerTeamId);
    if (involved) level = Math.max(level, t.levelPct);
  }
  return level;
}

function normalizeGreyInnovation(raw: unknown): GreyAreaInnovation | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<GreyAreaInnovation>;
  const tier = GREY_AREA_TIER_IDS.includes(r.tier as GreyAreaTier) ? (r.tier as GreyAreaTier) : 'LEGAL_LOOPHOLE';
  const statuses: GreyAreaInnovationStatus[] = [
    'ACTIVE',
    'WITHDRAWN',
    'COPIED',
    'BANNED_NEXT_SEASON',
    'BANNED_TD',
    'DSQ_ILLICIT',
  ];
  const status = statuses.includes(r.status as GreyAreaInnovationStatus)
    ? (r.status as GreyAreaInnovationStatus)
    : 'ACTIVE';
  const roles: GreyAreaSourceRole[] = ['TECHNICAL_DIRECTOR', 'HEAD_OF_AERO', 'CHIEF_DESIGNER'];
  const sourceRole = roles.includes(r.sourceRole as GreyAreaSourceRole)
    ? (r.sourceRole as GreyAreaSourceRole)
    : 'CHIEF_DESIGNER';
  const partType = PART_TYPES.includes(r.partType as PartType) ? (r.partType as PartType) : 'UNDERFLOOR';
  const mode: GreyAreaMode = r.mode === 'FULL_BLAST' ? 'FULL_BLAST' : 'SUBTLE';
  const lapGainSec = Number.isFinite(Number(r.lapGainSec)) ? Math.max(0, Number(r.lapGainSec)) : 0;
  const effRaw = Number(r.effectiveLapGainSec);
  const effectiveLapGainSec = Number.isFinite(effRaw)
    ? Math.max(0, effRaw)
    : Number((lapGainSec * (mode === 'FULL_BLAST' ? 1 : GREY_AREA_SUBTLE_PACE_FACTOR)).toFixed(3));
  const heatRaw = Number(r.heatPct);
  const num = (v: unknown, fallback: number): number => (Number.isFinite(Number(v)) ? Number(v) : fallback);
  return {
    id: typeof r.id === 'string' && r.id ? r.id : `grey_${tier}`,
    tier,
    title: typeof r.title === 'string' ? r.title : 'Grey Area Concept',
    concept: typeof r.concept === 'string' ? r.concept : '',
    partType,
    sourceRole,
    sourceEngineerId: typeof r.sourceEngineerId === 'string' ? r.sourceEngineerId : '',
    sourceEngineerName: typeof r.sourceEngineerName === 'string' ? r.sourceEngineerName : '-',
    lapGainSec,
    effectiveLapGainSec,
    mode,
    status,
    heatPct: Math.max(0, Math.min(100, Number.isFinite(heatRaw) ? heatRaw : 0)),
    startedSeason: num(r.startedSeason, 2026),
    startedRound: num(r.startedRound, 1),
    startedAbsRound: num(r.startedAbsRound, 0),
    copyAtAbsRound: typeof r.copyAtAbsRound === 'number' && Number.isFinite(r.copyAtAbsRound) ? r.copyAtAbsRound : null,
    subtleHeatPerRace: Math.max(0, num(r.subtleHeatPerRace, 5)),
    fullBlastHeatPerRace: Math.max(0, num(r.fullBlastHeatPerRace, 20)),
    packagingHeatReductionPct: Math.max(0, Math.min(90, num(r.packagingHeatReductionPct, 30))),
    rumorMailSent: r.rumorMailSent === true,
    fiaCleared: r.fiaCleared === true,
    roundsActive: Math.max(0, Math.floor(num(r.roundsActive, 0))),
    endedSeason: typeof r.endedSeason === 'number' && Number.isFinite(r.endedSeason) ? r.endedSeason : undefined,
    endedRound: typeof r.endedRound === 'number' && Number.isFinite(r.endedRound) ? r.endedRound : undefined,
    note: typeof r.note === 'string' ? r.note : undefined,
  };
}

/** Merge-safe untuk save lama tanpa `greyAreaProgram`. */
export function normalizeGreyAreaProgram(raw: unknown): GreyAreaProgramState {
  const def = defaultGreyAreaProgram();
  if (!raw || typeof raw !== 'object') return def;
  const p = raw as Partial<GreyAreaProgramState>;
  const staffRaw = p.staffWatch as Partial<GreyAreaProgramState['staffWatch']> | undefined;
  const engineersRaw = staffRaw?.engineers && typeof staffRaw.engineers === 'object' ? staffRaw.engineers : {};
  const driversRaw = staffRaw?.drivers && typeof staffRaw.drivers === 'object' ? staffRaw.drivers : {};
  const engineers: Record<string, string> = {};
  for (const [k, v] of Object.entries(engineersRaw)) if (typeof v === 'string') engineers[k] = v;
  const drivers: Record<string, string> = {};
  for (const [k, v] of Object.entries(driversRaw)) if (typeof v === 'string') drivers[k] = v;
  const baseline: Record<string, number> = {};
  if (p.rivalPaceBaseline && typeof p.rivalPaceBaseline === 'object') {
    for (const [k, v] of Object.entries(p.rivalPaceBaseline)) {
      if (Number.isFinite(Number(v))) baseline[k] = Number(v);
    }
  }
  const history = Array.isArray(p.history)
    ? p.history.map((x) => normalizeGreyInnovation(x)).filter((x): x is GreyAreaInnovation => x !== null)
    : [];
  const tdBannedParts: GreyAreaTdBanEntry[] = Array.isArray(p.tdBannedParts)
    ? p.tdBannedParts
        .filter((x): x is GreyAreaTdBanEntry => Boolean(x) && typeof x === 'object')
        .map((x) => ({
          partType: PART_TYPES.includes(x.partType as PartType) ? (x.partType as PartType) : 'UNDERFLOOR',
          season: Number.isFinite(Number(x.season)) ? Number(x.season) : 2026,
          round: Number.isFinite(Number(x.round)) ? Number(x.round) : 1,
          title: typeof x.title === 'string' ? x.title : 'Grey Area Concept',
        }))
    : [];
  const bannedNextSeasonParts = Array.isArray(p.bannedNextSeasonParts)
    ? p.bannedNextSeasonParts.filter((x): x is PartType => PART_TYPES.includes(x as PartType))
    : [];
  const suspiciousRivals: GreyAreaSuspiciousRival[] = Array.isArray(p.suspiciousRivals)
    ? p.suspiciousRivals
        .filter((x): x is GreyAreaSuspiciousRival => Boolean(x) && typeof x === 'object' && typeof x.teamShort === 'string')
        .map((x) => ({
          teamShort: x.teamShort,
          jumpPct: Number.isFinite(Number(x.jumpPct)) ? Number(x.jumpPct) : 0,
          detectedSeason: Number.isFinite(Number(x.detectedSeason)) ? Number(x.detectedSeason) : 2026,
          detectedRound: Number.isFinite(Number(x.detectedRound)) ? Number(x.detectedRound) : 1,
          evidencePct: clampNum(Number.isFinite(Number(x.evidencePct)) ? Number(x.evidencePct) : 40, 0, 100),
          suspectedPart: PART_TYPES.includes(x.suspectedPart) ? x.suspectedPart : 'UNDERFLOOR',
        }))
    : [];
  const protests: GreyAreaProtestRecord[] = Array.isArray(p.protests)
    ? p.protests
        .filter((x): x is GreyAreaProtestRecord => Boolean(x) && typeof x === 'object' && typeof x.teamShort === 'string')
        .map((x) => ({
          season: Number.isFinite(Number(x.season)) ? Number(x.season) : 2026,
          round: Number.isFinite(Number(x.round)) ? Number(x.round) : 1,
          teamShort: x.teamShort,
          feeUsd: Number.isFinite(Number(x.feeUsd)) ? Number(x.feeUsd) : 500_000,
          outcome: x.outcome === 'UPHELD' ? 'UPHELD' : 'REJECTED',
          dateIso: typeof x.dateIso === 'string' ? x.dateIso : '',
        }))
    : [];
  const count = (v: unknown): number => (Number.isFinite(Number(v)) ? Math.max(0, Math.round(Number(v))) : 0);
  const spyRaw = p.spyEvent as Partial<GreyAreaSpyEvent> | null | undefined;
  const spyExpires = isoOr(spyRaw?.expiresIso);
  const streakRaw = p.winStreak as Partial<GreyAreaProgramState['winStreak']> | undefined;
  return {
    active: normalizeGreyInnovation(p.active),
    history: history.slice(0, 16),
    tdBannedParts: tdBannedParts.slice(0, 12),
    bannedNextSeasonParts,
    lastRaceProcessedKey: typeof p.lastRaceProcessedKey === 'string' ? p.lastRaceProcessedKey : '',
    staffWatch: { engineers, drivers, initialized: staffRaw?.initialized === true },
    rivalPaceBaseline: baseline,
    suspiciousRivals: suspiciousRivals.slice(0, 12),
    protests: protests.slice(0, 20),
    lastSeenSeason: Number.isFinite(Number(p.lastSeenSeason)) ? Number(p.lastSeenSeason) : 0,
    pendingDiscovery: normalizeGreyDiscovery(p.pendingDiscovery),
    prototypeInProgress: normalizeGreyPrototype(p.prototypeInProgress),
    spyEvent: spyExpires
      ? {
          reason: spyRaw?.reason === 'CRANE' || spyRaw?.reason === 'PADDOCK' ? spyRaw.reason : 'HEAT',
          season: count(spyRaw?.season),
          round: count(spyRaw?.round),
          expiresIso: spyExpires,
        }
      : null,
    spyHeatInnovationId: typeof p.spyHeatInnovationId === 'string' ? p.spyHeatInnovationId : '',
    discoveryClockIso: isoOr(p.discoveryClockIso),
    discoverySeason: count(p.discoverySeason),
    discoveriesThisSeason: count(p.discoveriesThisSeason),
    lastHuntIso: isoOr(p.lastHuntIso),
    huntResolvesIso: isoOr(p.huntResolvesIso),
    lastTechnicalQueryIso: isoOr(p.lastTechnicalQueryIso),
    paddockTensions: normalizePaddockTensions(p.paddockTensions),
    winStreak: {
      teamShort: typeof streakRaw?.teamShort === 'string' ? streakRaw.teamShort : '',
      count: count(streakRaw?.count),
    },
    lastTickIso: isoOr(p.lastTickIso),
  };
}

export interface GreyAreaPhysicsMods {
  car1LapGainSec: number;
  car2LapGainSec: number;
}

/** Netral (belum disinkronkan = tanpa bonus); pola sama seperti store berat/PU. */
export const NEUTRAL_GREY_AREA_MODS: GreyAreaPhysicsMods = {
  car1LapGainSec: 0,
  car2LapGainSec: 0,
};

let activeGreyAreaMods: GreyAreaPhysicsMods = { ...NEUTRAL_GREY_AREA_MODS };

/** Dibaca `f1Physics.step` untuk mobil pemain (mobil AI tidak menerima `carPerf` → selalu netral). */
export function getActiveGreyAreaPhysicsMods(): GreyAreaPhysicsMods {
  return activeGreyAreaMods;
}

/** Sinkronkan bonus lap-time inovasi grey-area yang sedang ACTIVE ke store fisika. */
export function syncGreyAreaPhysicsFromState(state: CareerStateV2): void {
  const prog = normalizeGreyAreaProgram(state.greyAreaProgram);
  const active = prog.active;
  const gain = active && active.status === 'ACTIVE' ? Math.max(0, active.effectiveLapGainSec) : 0;
  activeGreyAreaMods = { car1LapGainSec: gain, car2LapGainSec: gain };
}

// ===== Date helpers (UTC-safe ISO yyyy-mm-dd) =====
export function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
}

export function formatIsoDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysIso(iso: string, days: number): string {
  const d = parseIsoDate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return formatIsoDate(d);
}

export function daysBetweenIso(fromIso: string, toIso: string): number {
  const a = parseIsoDate(fromIso).getTime();
  const b = parseIsoDate(toIso).getTime();
  return Math.round((b - a) / 86_400_000);
}

export interface UpcomingRoundBrief {
  round: number;
  gp: string;
  circuit: string;
  startDate: string;
  trackLengthM: number;
  laps: number;
  isSprint: boolean;
}

/**
 * TASK-06: daftar ronde kalender berikutnya (mulai ronde aktif bila belum selesai) untuk analisis
 * Lead Engineer (3–4 seri mendatang). Maksimal 24 ronde (tidak wrap ke musim berikutnya).
 */
export function getUpcomingRaceRounds(state: CareerStateV2, count: number): UpcomingRoundBrief[] {
  const out: UpcomingRoundBrief[] = [];
  const startRound = state.raceCompletedThisRound ? state.currentRound + 1 : state.currentRound;
  const n = Math.max(0, Math.floor(count));
  for (let i = 0; i < n; i++) {
    const roundNum = startRound + i;
    if (roundNum < 1 || roundNum > 24) break;
    try {
      const r = getRound(roundNum);
      out.push({
        round: r.round,
        gp: r.gp,
        circuit: r.circuit,
        startDate: r.startDate,
        trackLengthM: r.trackLengthM,
        laps: r.laps,
        isSprint: Boolean(r.isSprint),
      });
    } catch {
      break;
    }
  }
  return out;
}

export function getDaysUntilRace(state: CareerStateV2): number {
  if (state.raceCompletedThisRound && state.currentRound >= 24) return 0;
  const targetRound = state.raceCompletedThisRound ? Math.min(24, state.currentRound + 1) : state.currentRound;
  try {
    const round = getRound(targetRound);
    return Math.max(0, daysBetweenIso(state.currentDateIso, state.seasonYear + round.startDate.slice(4)));
  } catch {
    return 0;
  }
}

// ===== Performance profile helpers =====
export function neutralCarProfile(): CarPerformanceProfile {
  return {
    lowSpeedCorner: 1.0,
    highSpeedDownforce: 1.0,
    straightTopSpeed: 1.0,
    dirtyAirTolerance: 1.0,
    coolingEfficiency: 1.0,
    tyrePreservation: 1.0,
  };
}

export function clampNum(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}

export function partRatingToMultiplier(rating: number): number {
  const r = Math.max(0, Math.min(100, rating));
  return 0.85 + (r / 100) * 0.3;
}

export function multiplierToPartRating(mult: number): number {
  return Math.round(Math.max(0, Math.min(1, (mult - 0.85) / 0.3)) * 100);
}

// ===== ATR period helpers =====
export const ATR_BASE_WT_RUNS = 320;
export const ATR_BASE_CFD_ITEMS = 2000;

export function atrAllocationPctForRank(rank: number): number {
  return 70 + 5 * (clampNum(Math.round(rank), 1, 12) - 1);
}

export function buildAtrPeriodState(periodIndex: number, periodStartIso: string, constructorRank: number,
  sanction?: CareerStateV2['capSanction']): AtrPeriodState {
  const cut = sanction?.season === Number(periodStartIso.slice(0, 4)) ? sanction.reductionPct : 0;
  const pct = atrAllocationPctForRank(constructorRank) * (100 - cut) / 100;
  const totalWt = Math.round((ATR_BASE_WT_RUNS * pct) / 100);
  const totalCfd = Math.round((ATR_BASE_CFD_ITEMS * pct) / 100);
  return {
    periodIndex,
    periodStartIso,
    allocationPct: pct,
    totalWtRuns: totalWt,
    remainingWtRuns: totalWt,
    totalCfdRuns: totalCfd,
    remainingCfdRuns: totalCfd,
    lastResetIso: periodStartIso,
  };
}
// ===== Default builders =====
/** Daftar short code tim aktif: 11 tim F1 2026 + Tim ke-12 saat Mode B (TASK-03). */
function activeTeamShortList(state: CareerStateV2): readonly string[] {
  return state.customTeam ? [...TEAM_SHORTS, state.customTeam.short] : TEAM_SHORTS;
}

function constructorOrder(
  state: CareerStateV2,
  points: Record<string, number>,
  finishCountsByTeam?: Record<string, Record<number, number>>,
): string[] {
  const counts =
    finishCountsByTeam ??
    (points === state.teamPoints && state.championshipBook?.teams
      ? Object.fromEntries(
          Object.entries(state.championshipBook.teams).map(([k, v]) => [k, v.finishCounts]),
        )
      : undefined);
  // Official FIA Art. 7.2 Countback tie-breaker (most P1s, then P2s, ...); stable sort preserves grid order on exact tie.
  return [...activeTeamShortList(state)].sort((a, b) =>
    compareFiaCountback(points[a] ?? 0, counts?.[a], points[b] ?? 0, counts?.[b]),
  );
}

export function getConstructorRank(state: CareerStateV2): number {
  return constructorOrder(state, state.teamPoints).indexOf(state.playerTeamId) + 1;
}

export function concordePrizeUsd(rank: number): number {
  return (140 - 8 * (rank - 1)) * 1_000_000;
}

// Pay on March 1 through December 1. Catch up on late starts and legacy saves.
export function settleConcorde(state: CareerStateV2): number {
  syncCashflow(state);
  if (state.concorde.season !== state.seasonYear) {
    const previous = state.seasonHistory[state.seasonHistory.length - 1];
    const points = previous?.teamPoints ?? {};
    state.pitGarageOrder = constructorOrder(state, points);
    const rank = state.pitGarageOrder.indexOf(state.playerTeamId) + 1;
    const grant = state.customTeam?.short === state.playerTeamId && state.seasonYear === 2026;
    const entryFeeUsd = 680_000 + (points[state.playerTeamId] ?? 0) * (rank === 1 ? 8100 : 6800);
    state.concorde = {
      season: state.seasonYear, grant, entryFeeUsd, paidMonths: 0,
      prizeUsd: grant ? 10_000_000 : concordePrizeUsd(rank),
    };
    recordExpenditure(state, entryFeeUsd, 'OPERATIONS', false);
  }
  const year = Number(state.currentDateIso.slice(0, 4));
  const month = Number(state.currentDateIso.slice(5, 7));
  const due = clampNum((year - state.seasonYear) * 12 + month - 2, 0, 10);
  const count = Math.max(0, due - state.concorde.paidMonths);
  const payment = count * state.concorde.prizeUsd / 10;
  state.balanceUsd += payment;
  syncCashflow(state);
  state.concorde.paidMonths += count;
  return payment;
}

export function createDefaultPuPool(carKey: string): CarPuPool {
  const components: PuComponent[] = [];
  const installed = {} as Record<PuComponentType, string>;
  const extraPurchased = {} as Record<PuComponentType, number>;
  for (const type of PU_COMPONENT_TYPES) {
    let firstId = '';
    for (let i = 0; i < PU_FREE_QUOTA[type]; i++) {
      const id = `${carKey}_${type}_${i + 1}`;
      components.push({ id, type, wearPct: 0, isExtra: false });
      if (!firstId) firstId = id;
    }
    installed[type] = firstId;
    extraPurchased[type] = 0;
  }
  return { components, installed, extraPurchased };
}

function mergePuPool(saved: CarPuPool | undefined, key: 'car1' | 'car2'): CarPuPool {
  const fresh = createDefaultPuPool(key);
  if (!Array.isArray(saved?.components)) return fresh;
  const components = saved.components.filter(c => c && PU_COMPONENT_TYPES.includes(c.type));
  const pool = { components, installed: { ...saved.installed }, extraPurchased: { ...saved.extraPurchased } };
  for (const type of PU_COMPONENT_TYPES) {
    const units = components.filter(c => c.type === type);
    if (!units.length) components.push(...fresh.components.filter(c => c.type === type));
    if (!units.some(c => c.id === pool.installed[type])) pool.installed[type] = units[0]?.id ?? fresh.installed[type];
    pool.extraPurchased[type] ??= units.filter(c => c.isExtra).length;
  }
  return pool;
}

export function createDefaultFacilities(): Record<FacilityId, FacilityState> {
  return {
    designCentre: { id: 'designCentre', lvl: 3, max: 5, cond: 92 },
    windTunnel: { id: 'windTunnel', lvl: 3, max: 5, cond: 86 },
    cfdSimulator: { id: 'cfdSimulator', lvl: 3, max: 5, cond: 90 },
    raceSimulator: { id: 'raceSimulator', lvl: 2, max: 5, cond: 88 },
    pitCrew: { id: 'pitCrew', lvl: 3, max: 5, cond: 95 },
    scouting: { id: 'scouting', lvl: 2, max: 5, cond: 94 },
    hospitality: { id: 'hospitality', lvl: 2, max: 5, cond: 88 },
    // TASK-05: default MER adalah tim Works mapan → Powertrain & Dyno Centre Lvl 5.
    powertrainDyno: { id: 'powertrainDyno', lvl: 5, max: 5, cond: 100 },
  };
}

/**
 * Level fasilitas milik tim dari `teamsDatabase.ts` (7 departemen lama) + default untuk
 * fasilitas baru: `powertrainDyno` = Lvl 1 untuk tim Works, Lvl 0 (belum dibuka) untuk Customer.
 */
export function getTeamFacilityLevel(team: TeamDbEntry, fid: FacilityId): number {
  const raw = (team.facilityLevels as Partial<Record<FacilityId, number>>)[fid];
  if (typeof raw === 'number') return raw;
  if (fid === 'powertrainDyno') return defaultPowertrainFacilityLevel(team);
  return 1;
}

export function createDefaultDriverProgression(): Record<string, DriverProgressEntry> {
  const out: Record<string, DriverProgressEntry> = {};
  for (const d of DRIVERS_DATABASE) {
    out[d.id] = {
      ovr: d.ovr,
      pace: d.pace,
      racecraft: d.racecraft,
      smoothness: d.smoothness,
      superLicencePts: d.superLicencePts,
      age: d.age,
      feederPts: 0,
    };
  }
  return out;
}

/**
 * Profil mobil rival untuk semua tim AI (TASK-02): 11 tim di `TEAMS_DATABASE`
 * dikurangi tim pemain. Rating dasar berasal dari `TeamDbEntry.rating`
 * (urutan = urutan `TEAMS_DATABASE`), formula identik dengan default APX.
 */
export function createRivalRatingsForPlayerTeam(playerTeamShort: string): Record<string, CarPerformanceProfile> {
  const rivals = TEAMS_DATABASE.filter((t) => t.short !== playerTeamShort);
  const out: Record<string, CarPerformanceProfile> = {};
  rivals.forEach((team, i) => {
    const mult = 1 + (team.rating - 90) * 0.0032;
    out[team.short] = {
      lowSpeedCorner: Number((mult + ((i % 3) - 1) * 0.005).toFixed(4)),
      highSpeedDownforce: Number((mult + (((i + 1) % 3) - 1) * 0.005).toFixed(4)),
      straightTopSpeed: Number((mult + (((i + 2) % 3) - 1) * 0.005).toFixed(4)),
      dirtyAirTolerance: Number((mult + 0.004).toFixed(4)),
      coolingEfficiency: Number((mult + 0.006).toFixed(4)),
      tyrePreservation: Number((mult + 0.002).toFixed(4)),
    };
  });
  return out;
}

export function createDefaultRivalRatings(): Record<string, CarPerformanceProfile> {
  return createRivalRatingsForPlayerTeam(DEFAULT_PLAYER_TEAM_SHORT);
}

// Garage stock excludes the two units already fitted to the new cars.
const SEASON_START_SPARES = 3;

export function createBaselineBlueprints(): {
  blueprints: PartBlueprint[];
  stock: Record<string, number>;
  fitted: { car1: Record<PartType, string>; car2: Record<PartType, string> };
} {
  const blueprints: PartBlueprint[] = [];
  const stock: Record<string, number> = {};
  const fittedCar1 = {} as Record<PartType, string>;
  const fittedCar2 = {} as Record<PartType, string>;
  for (const part of PART_TYPES) {
    const id = `bp_${part}_2026_v1`;
    blueprints.push({
      id,
      partType: part,
      specVersion: 1,
      season: 2026,
      perfRating: 50,
      createdAtIso: '2026-01-15',
    });
    stock[id] = SEASON_START_SPARES;
    fittedCar1[part] = id;
    fittedCar2[part] = id;
  }
  return { blueprints, stock, fitted: { car1: fittedCar1, car2: fittedCar2 } };
}
export function createDefaultCareerState(baseDateIso?: string): CareerStateV2 {
  return createCareerStateForTeam(DEFAULT_PLAYER_TEAM_SHORT, baseDateIso);
}

function buildCareerBase(baseDateIso?: string): CareerStateV2 {
  syncRegenDatabase();
  const defaultTeam = getTeamById(DEFAULT_PLAYER_TEAM_SHORT);
  let dateIso = baseDateIso ?? '2026-02-23';
  if (!baseDateIso) {
    try {
      dateIso = addDaysIso(getRound(1).startDate, -11);
    } catch {
      dateIso = '2026-02-23';
    }
  }
  const blueprints = createBaselineBlueprints();
  const teamPoints: Record<string, number> = {};
  for (const t of TEAM_SHORTS) teamPoints[t] = 0;

  const state: CareerStateV2 = {
    version: 2,
    seasonYear: 2026,
    playerTeamId: defaultTeam.short,
    customTeam: null,
    currentDateIso: dateIso,
    currentRound: 1,
    driverLoans: [],
    seasonHistory: [],
    allTimeRecords: { wins: 0, poles: 0, podiums: 0 },
    hallOfFameRetirees: [],
    raceCompletedThisRound: false,
    sprintCompletedThisRound: false,
    teamReputation: defaultTeam.reputation,
    reputationHistory: [{ dateIso: '2026-01-01', reputation: defaultTeam.reputation }],
    boardConfidence: defaultTeam.boardConfidence,
    customNameOverrides: {},

    balanceUsd: defaultTeam.startingBalanceUsd,
    cashflowHistory: [],
    lastFreightKey: '',
    bankLoan: null,
    minorityInvestor: false,
    capSanction: null,
    pitGarageOrder: [],
    concorde: { season: 0, grant: false, entryFeeUsd: 0, paidMonths: 0, prizeUsd: 0 },
    costCapSpentM: 168.4,
    nonCapSpentM: 0,
    costCapWarned: false,
    costCapLowWarned: false,

    teamPoints,
    driverPoints: {},

    activeSeats: {
      car1DriverId: defaultTeam.driverIds[0],
      car2DriverId: defaultTeam.driverIds[1],
      reserveDriverId: defaultTeam.reserveDriverId,
    },
    academyDriverIds: [...defaultTeam.academyDriverIds],
    fp1RookieDriverIdx: null,
    rookieFp1Counts: [0, 0],
    fp1RookieProcessedRound: 0,

    carEngineers: { ...defaultTeam.carEngineerIds },
    raceEngineers: { ...defaultTeam.raceEngineerIds },
    driverEngineerAffinity: {
      [affinityKey(defaultTeam.driverIds[0], defaultTeam.raceEngineerIds.car1EngineerId)]: defaultTeam.driverEngineerAffinityPct[0],
      [affinityKey(defaultTeam.driverIds[1], defaultTeam.raceEngineerIds.car2EngineerId)]: defaultTeam.driverEngineerAffinityPct[1],
    },
    gardeningLeaveQueue: [],

    atrState: buildAtrPeriodState(1, '2026-01-01', defaultTeam.atrRank),
    partBlueprints: blueprints.blueprints,
    activeRdProjects: [],
    manufacturingQueue: [],
    warehouseStock: blueprints.stock,
    fittedSpecs: blueprints.fitted,
    nextSeasonResearchPts: 0,
    nextSeasonResearchByPart: normalizePartResearch(),
    staffMorale: {},
    staffRecords: {},
    contracts: {},
    exitUltimatums: [],
    sponsorRenewals: [],
    pendingPoachOffers: [],
    penaltyPoints: {},
    activeRaceBan: {},
    servingRaceBans: [],
    unavailableDriver: null,
    raceReplacements: {},
    puPool: { car1: createDefaultPuPool('car1'), car2: createDefaultPuPool('car2') },
    pendingGridPenalty: { car1: 0, car2: 0 },
    pendingPitLaneStart: { car1: false, car2: false },
    rdPartFocus: {},
    rdDriverFeedback: [],

    rivalTeamRatings: createDefaultRivalRatings(),
    driverProgression: normalizeDriverGrowth(initializeFeederLicences(createDefaultDriverProgression(), 2026)),
    scoutingReports: {},
    activeScouts: [],
    negotiations: [],
    activeSponsors: [
      {
        tier: 'TITLE',
        sponsorId: 'apex_tech',
        signedIso: '2026-01-10',
        endSeason: 2026,
        trustPct: 78,
        weekendsEvaluated: 0,
        streakPoints: 0,
      },
    ],
    pendingObligations: [
      {
        id: 'ob_seed_1',
        sponsorId: 'apex_tech',
        title: 'Apex Tech Innovation Summit',
        payUsd: 450_000,
        dueIso: '2026-03-02',
        raceRound: 1,
        resolved: 'PENDING',
      },
    ],
    inbox: [
      {
        id: 'm1',
        dateIso: dateIso,
        from: 'Board of Directors',
        role: 'Team Ownership',
        subject: '2026 Season Objectives & ATR Period 1 Allocation',
        body: `Regulasi FIA 2026 Issue 09 resmi berlaku (${ACTIVE_REGULATIONS.specs.minWeightKg} kg min weight, Active Aero X/Z, ${ACTIVE_REGULATIONS.specs.mgukMaxKw} kW MGU-K). Target konstruktor musim ini adalah Posisi 3 atau lebih tinggi. Kuota ATR periode berjalan sudah dialokasikan sesuai posisi klasemen Konstruktor.`,
        tag: 'BOARD',
        unread: true,
      },
      {
        id: 'm2',
        dateIso: dateIso,
        from: 'APEX Sponsorship Desk',
        role: 'Commercial Partner',
        subject: 'Sponsorship Obligation — Apex Tech Innovation Summit',
        body: 'Mitra utama Apex Tech menjadwalkan sesi media pre-Australian GP. Kehadiran penuh berpotensi menambah bonus $450,000 ke kas tim sebelum berangkat ke Melbourne.',
        tag: 'SPONSOR',
        unread: true,
      },
      {
        id: 'm3',
        dateIso: dateIso,
        from: 'Head of Aerodynamics',
        role: 'R&D Department',
        subject: 'Melbourne Pre-Season Correlation Report',
        body: 'Paket Active Aero depan/belakang sudah terkalibrasi untuk karakter Albert Park Melbourne. Gunakan ATR Wind Tunnel & CFD untuk proyek Design 2026, dan jaga stok spare part sebelum Race Weekend pembuka.',
        tag: 'R&D',
        unread: false,
      },
    ],
    nextMailId: 4,
    facilities: createDefaultFacilities(),
    trcProgram: defaultTrcProgramForTeam(defaultTeam, 2026),
    powertrainProgram: defaultPowertrainProgramForTeam(defaultTeam, 2026),
    // TASK-08: berat mobil mulai Standard (776 kg), belum ada correlation check / briefing terkirim.
    weightProgram: defaultWeightProgram(),
    pendingCorrelationChecks: [],
    correlationIssues: [],
    lastBriefingKey: '',
    // TASK-09: belum ada inovasi grey-area aktif / Heat / protes tim AI.
    greyAreaProgram: defaultGreyAreaProgram(),
    // TASK-20: belum ada tawaran Board / target finis pre-race.
    pressureAndTargets: defaultPressureAndTargetsState(),
    // TASK-21: kru pit segar (fatigue 12%) + program latihan mode 🤖 Otomatis (Balanced Safe).
    pitCrewTraining: defaultPitCrewTrainingState(),
    // TASK-22: AI Team Principal untuk 10 tim rival (Cost Cap $215M, kas & fasilitas tim asli).
    aiTeamPrincipals: buildAiTeamPrincipalsForGrid(defaultTeam.short, 2026),
    // V3-12: roster AI awal dari TEAMS_DATABASE (pembalap pindah tim tiap rollover).
    aiTeamRosters: defaultAiTeamRosters(),
    // TASK-23: belum ada siklus voting regulasi (proposal dibuka paruh musim mulai ronde 12).
    regulationVoting: defaultRegulationVotingState(),
    // V3 Fase 1: buku klasemen & sejarah karier pembalap resmi FIA 2026.
    championshipBook: createDefaultChampionshipBook(2026),
    feederBook: createFeederBook(2026),
    // V3-13: paddock dilemmas, FIA Prize Giving Gala & next-year launch concept.
    paddockEvents: createDefaultPaddockEventsState(2026, 4),
  };

  return state;
}

/**
 * Tim pemain aktif: Tim ke-12 buatan pemain saat Mode B (TASK-03), atau salah satu
 * 11 tim F1 2026 (fallback Apex GP Racing untuk save lama tanpa `playerTeamId`).
 */
export function getPlayerTeam(state: CareerStateV2): TeamDbEntry {
  if (state.customTeam) return buildCustomTeamEntry(state.customTeam);
  return getTeamById(state.playerTeamId);
}

/** Entry `TeamDbEntry` sintetis untuk Tim ke-12 (Mode B, TASK-03) dari identitas + preset. */
export function buildCustomTeamEntry(identity: CustomTeamIdentity): TeamDbEntry {
  const preset = CUSTOM_TEAM_PRESETS[identity.preset] ?? CUSTOM_TEAM_PRESETS.UNDERDOG;
  const roster = getCustomTeamRoster();
  const levels = {} as TeamFacilityLevels;
  for (const key of TEAM_FACILITY_KEYS) levels[key] = preset.facilityLevels?.[key] ?? 1;
  const isWorks = preset.puStatus === 'WORKS';
  return {
    short: identity.short as TeamShort,
    name: identity.name,
    shortName: identity.shortName,
    parodyName: identity.parodyName,
    parodyShortName: identity.parodyShortName,
    base: identity.base,
    powerUnit: isWorks ? `${identity.shortName} PU` : 'Mercedes M17',
    puStatus: isWorks ? 'WORKS' : 'CUSTOMER',
    color: identity.livery.primary,
    livery: { ...identity.livery },
    rating: preset.carRating,
    atrRank: 12,
    startingBalanceUsd: preset.startingBalanceUsd,
    reputation: preset.reputation,
    boardConfidence: preset.boardConfidence,
    objectiveText: preset.objectiveText,
    driverIds: [roster.driverIds[0], roster.driverIds[1]],
    reserveDriverId: roster.reserveDriverId,
    academyDriverIds: [...roster.academyDriverIds],
    carEngineerIds: { ...roster.carEngineerIds },
    raceEngineerIds: { ...roster.raceEngineerIds },
    facilityLevels: levels,
    driverEngineerAffinityPct: [45, 45],
    facilityCondPct: 100,
  };
}

/** Inbox seed menyesuaikan identitas tim terpilih (Mode A / B). */
function personalizeCareerInboxForTeam(state: CareerStateV2, team: TeamDbEntry): void {
  for (const mail of state.inbox) {
    if (mail.id === 'm1') {
      mail.body = mail.body.replace(
        'Target konstruktor musim ini adalah Posisi 3 atau lebih tinggi.',
        `Target konstruktor musim ini untuk ${team.name} adalah ${team.objectiveText}.`,
      );
    } else if (mail.id === 'm2') {
      mail.from = `${team.shortName} Sponsorship Desk`;
    }
  }
}

/**
 * New Career Wizard Mode A (TASK-02): mulai karir sebagai salah satu 11 tim F1 2026.
 * Pemain langsung mewarisi fasilitas asli, roster driver + engineer, kas, reputasi,
 * target Board, dan performa mobil tim tersebut — TIDAK di-reset ke Level 1.
 * Pemanggilan dengan `'APX'` menghasilkan state identik dengan `createDefaultCareerState()`.
 */
export function createCareerStateForTeam(
  teamShort: TeamShort,
  baseDateIso?: string,
  trcChoice?: TrcChoice | null,
  puChoice?: PowertrainChoice | null,
): CareerStateV2 {
  const team = getTeamById(teamShort);
  const state = buildCareerBase(baseDateIso);

  state.playerTeamId = team.short;
  state.balanceUsd = team.startingBalanceUsd;
  state.teamReputation = team.reputation;
  state.reputationHistory = [{ dateIso: '2026-01-01', reputation: team.reputation }];
  state.boardConfidence = team.boardConfidence;

  // Fasilitas asli tim diwarisi apa adanya (level + kondisi).
  for (const fid of FACILITY_IDS) {
    const fac = state.facilities[fid];
    const inherited = getTeamFacilityLevel(team, fid);
    fac.lvl = clampNum(inherited, fid === 'powertrainDyno' ? 0 : 1, fac.max);
    if (typeof team.facilityCondPct === 'number') fac.cond = clampNum(team.facilityCondPct, 1, 100);
  }

  // Roster driver, reserve, dan junior academy.
  state.activeSeats = {
    car1DriverId: team.driverIds[0],
    car2DriverId: team.driverIds[1],
    reserveDriverId: team.reserveDriverId,
  };
  state.aiTeamRosters = normalizeAiTeamRosters(
    state.aiTeamRosters,
    team.short,
    [team.driverIds[0], team.driverIds[1], team.reserveDriverId ?? ''],
  );
  state.academyDriverIds = [...team.academyDriverIds];
  state.fp1RookieDriverIdx = null;
  state.rookieFp1Counts = [0, 0];
  state.fp1RookieProcessedRound = 0;

  // Staf engineer awal + afinitas driver ↔ race engineer.
  state.carEngineers = { ...team.carEngineerIds };
  state.raceEngineers = { ...team.raceEngineerIds };
  state.driverEngineerAffinity = {
    [affinityKey(team.driverIds[0], team.raceEngineerIds.car1EngineerId)]: team.driverEngineerAffinityPct[0],
    [affinityKey(team.driverIds[1], team.raceEngineerIds.car2EngineerId)]: team.driverEngineerAffinityPct[1],
  };

  // ATR period berjalan mengikuti seed posisi konstruktor tim (periode 1 untuk awal musim Melbourne R1).
  state.atrState = buildAtrPeriodState(1, '2026-01-01', team.atrRank);

  // Mobil nyata: performa blueprint awal diskalakan dari rating tim (90 → perfRating 50).
  const perfRating = clampNum(50 + (team.rating - 90), 20, 95);
  state.partBlueprints = state.partBlueprints.map((bp) => ({ ...bp, perfRating }));

  state.rivalTeamRatings = createRivalRatingsForPlayerTeam(team.short);
  // TASK-22: AI Team Principal untuk seluruh tim rival (tim pilihan pemain tidak masuk daftar AI).
  state.aiTeamPrincipals = buildAiTeamPrincipalsForGrid(team.short, state.seasonYear);
  personalizeCareerInboxForTeam(state, team);

  // TASK-04: paket Customer TRC vs Full Works (APX + pilihan null = Full Works, tanpa akuntansi tambahan).
  state.trcProgram = buildTrcProgram(team, alignTrcWithPu(team, trcChoice, puChoice), state.seasonYear);
  applyTrcInitialAccounting(state);

  // TASK-05: program Power Unit (bawaan tim, atau pilihan wizard untuk tim Customer).
  applyPowertrainSetup(state, team, puChoice);
  syncRosterContracts(state);
  settleConcorde(state);

  return state;
}

/**
 * Paket TRC mengikuti pilihan PU wizard: mesin sendiri = Full Works, sewa = gearbox + suspensi dari
 * pabrikan yang sama kecuali pemasok TRC dipilih eksplisit. Tanpa `puChoice` pilihan tidak diubah.
 */
function alignTrcWithPu(
  team: TeamDbEntry,
  trc?: TrcChoice | null,
  pu?: PowertrainChoice | null,
): TrcChoice | null | undefined {
  if (!pu || team.puStatus === 'WORKS') return trc;
  const quote = quotePowertrainSetup(team, pu);
  if (quote.ok && quote.choice.mode === 'IN_HOUSE') return { mode: 'FULL_WORKS' };
  if (trc && (trc.mode === 'FULL_WORKS' || trc.supplierTeamId)) return trc;
  const supplier = quote.choice.supplierId;
  return { mode: 'CUSTOMER_TRC', supplierTeamId: supplier ? PU_SUPPLIERS[supplier].worksTeamShort : null };
}

// ===== TASK-03: Mode B — Create 12th Team =====
export const CUSTOM_TEAM_DEFAULT_BASE = 'Silverstone, UK';

/** Normalisasi singkatan tim ke-12: uppercase, hanya A–Z, maksimal 3 huruf. */
export function normalizeCustomTeamShort(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 3);
}

/** Singkatan 3 huruf valid & belum dipakai 11 tim F1 2026. */
export function isCustomTeamShortAvailable(short: string): boolean {
  const code = normalizeCustomTeamShort(short);
  if (code.length !== 3) return false;
  return !(TEAM_SHORT_CODES as readonly string[]).includes(code);
}

/** Validasi draft wizard Mode B. `null` = valid, selain itu pesan error untuk UI. */
export function validateCustomTeamInput(input: { name: string; short: string }): string | null {
  if (!input.name.trim()) return 'Nama tim wajib diisi.';
  const code = normalizeCustomTeamShort(input.short);
  if (code.length !== 3) return 'Singkatan harus 3 huruf A–Z.';
  if (!isCustomTeamShortAvailable(code)) return `Singkatan ${code} sudah dipakai tim F1 2026.`;
  return null;
}

function deriveBrandShortName(name: string): string {
  const clean = name.trim().replace(/\s+/g, ' ');
  const first = clean.split(' ')[0] ?? clean;
  return (first.length >= 4 ? first : clean).slice(0, 18);
}

export function normalizeCustomTeamInput(input: CustomTeamInput, presetId: CustomTeamPresetId): CustomTeamIdentity {
  const name = input.name.trim().replace(/\s+/g, ' ') || 'Twelfth Racing';
  const short = normalizeCustomTeamShort(input.short).padEnd(3, 'X');
  const shortName = (input.shortName ?? '').trim() || deriveBrandShortName(name);
  const parodyName = (input.parodyName ?? '').trim() || name;
  const parodyShortName =
    (input.parodyShortName ?? '').trim() || (parodyName === name ? shortName : deriveBrandShortName(parodyName));
  const preset: CustomTeamPresetId = (CUSTOM_TEAM_PRESET_IDS as readonly string[]).includes(presetId)
    ? presetId
    : 'UNDERDOG';
  return {
    name,
    shortName,
    parodyName,
    parodyShortName,
    short,
    base: (input.base ?? '').trim() || CUSTOM_TEAM_DEFAULT_BASE,
    livery: {
      primary: input.primary || '#00d2ff',
      secondary: input.secondary || '#161c28',
      accent: input.accent || '#e10600',
    },
    preset,
  };
}

export interface CustomTeamRoster {
  driverIds: [string, string];
  reserveDriverId: string | null;
  academyDriverIds: string[];
  carEngineerIds: Record<CarEngineerRole, string>;
  raceEngineerIds: { car1EngineerId: string; car2EngineerId: string };
}

let customTeamRosterCache: CustomTeamRoster | null = null;

/**
 * Roster awal Tim ke-12 (TASK-03): free agent yang TIDAK dipakai 11 tim F1 2026
 * (driver F1-ready, reserve, 2 akademi muda, 3 kepala teknik + 2 race engineer).
 */
export function getCustomTeamRoster(): CustomTeamRoster {
  if (customTeamRosterCache) return customTeamRosterCache;
  const usedDrivers = new Set<string>();
  const usedCarEngineers = new Set<string>();
  const usedRaceEngineers = new Set<string>();
  for (const t of TEAMS_DATABASE) {
    usedDrivers.add(t.driverIds[0]);
    usedDrivers.add(t.driverIds[1]);
    if (t.reserveDriverId) usedDrivers.add(t.reserveDriverId);
    for (const id of t.academyDriverIds) usedDrivers.add(id);
    usedCarEngineers.add(t.carEngineerIds.TECHNICAL_DIRECTOR);
    usedCarEngineers.add(t.carEngineerIds.HEAD_OF_AERO);
    usedCarEngineers.add(t.carEngineerIds.CHIEF_DESIGNER);
    usedRaceEngineers.add(t.raceEngineerIds.car1EngineerId);
    usedRaceEngineers.add(t.raceEngineerIds.car2EngineerId);
  }

  const freeF1Ready = DRIVERS_DATABASE.filter(
    (d) =>
      d.currentTeamShort === null && !usedDrivers.has(d.id) && (d.tier === 'F1' || d.tier === 'F1_RESERVE'),
  ).sort((a, b) => (b.tier === 'F1' ? 1 : 0) - (a.tier === 'F1' ? 1 : 0) || b.ovr - a.ovr);

  const driverIds: [string, string] = [freeF1Ready[0]?.id ?? 'luke_browning', freeF1Ready[1]?.id ?? 'paul_aron'];
  // Reserve hanya diisi jika masih ada free agent F1-ready (tidak mencuri roster 11 tim asli).
  const reserveDriverId = freeF1Ready[2]?.id ?? null;

  const pickedDriverIds = new Set<string>([driverIds[0], driverIds[1]]);
  if (reserveDriverId) pickedDriverIds.add(reserveDriverId);
  const academyPool = DRIVERS_DATABASE.filter(
    (d) =>
      d.currentTeamShort === null &&
      !usedDrivers.has(d.id) &&
      !pickedDriverIds.has(d.id) &&
      (d.tier === 'F4' || d.tier === 'F3'),
  );
  const academyDriverIds = academyPool.slice(0, 2).map((d) => d.id);
  for (const extra of freeF1Ready.slice(3)) {
    if (academyDriverIds.length >= 2) break;
    if (!academyDriverIds.includes(extra.id)) academyDriverIds.push(extra.id);
  }

  const freeCarEngineers = CAR_ENGINEERS_DATABASE.filter(
    (e) => e.currentTeamShort === null && !usedCarEngineers.has(e.id),
  );
  const assignedCarEngineers = new Set<string>();
  const pickCarEngineer = (role: CarEngineerRole, fallback: string): string => {
    const byRole = freeCarEngineers.find((e) => e.role === role && !assignedCarEngineers.has(e.id));
    const pick = byRole ?? freeCarEngineers.find((e) => !assignedCarEngineers.has(e.id));
    const id = pick?.id ?? fallback;
    assignedCarEngineers.add(id);
    return id;
  };
  const carEngineerIds: Record<CarEngineerRole, string> = {
    TECHNICAL_DIRECTOR: pickCarEngineer('TECHNICAL_DIRECTOR', 'mike_elliott'),
    HEAD_OF_AERO: pickCarEngineer('HEAD_OF_AERO', 'andres_castillo'),
    CHIEF_DESIGNER: pickCarEngineer('CHIEF_DESIGNER', 'sebastien_philippe'),
  };

  const freeRaceEngineers = RACE_ENGINEERS_DATABASE.filter(
    (e) => e.currentTeamShort === null && !usedRaceEngineers.has(e.id),
  );
  const raceEngineerIds = {
    car1EngineerId: freeRaceEngineers[0]?.id ?? 'hugh_bird',
    car2EngineerId: freeRaceEngineers[1]?.id ?? 'ben_michell',
  };

  customTeamRosterCache = { driverIds, reserveDriverId, academyDriverIds, carEngineerIds, raceEngineerIds };
  return customTeamRosterCache;
}

/**
 * New Career Wizard Mode B (TASK-03): pemain membuat Tim ke-12 (grid 12 tim / 24 mobil).
 * Kas, reputasi, dan level fasilitas mengikuti preset (belanja tetap tunduk Cost Cap FIA $215M).
 * `initialRoster` = pilihan wizard: biaya tanda tangan + buyout dibayar dari kas, dan kursi AI yang
 * ditinggal pembalap bajakan diisi ulang. `null` = roster free agent bawaan tanpa biaya.
 */
export function createCareerStateForCustomTeam(
  input: CustomTeamInput,
  presetId: CustomTeamPresetId = 'UNDERDOG',
  baseDateIso?: string,
  trcChoice?: TrcChoice | null,
  puChoice?: PowertrainChoice | null,
  initialRoster?: CustomTeamRosterOverride | null,
): CareerStateV2 {
  const identity = normalizeCustomTeamInput(input, presetId);
  const preset = CUSTOM_TEAM_PRESETS[identity.preset];
  const state = buildCareerBase(baseDateIso);
  const entry = buildCustomTeamEntry(identity);
  if (initialRoster) {
    const roster = resolveCustomTeamRoster(initialRoster);
    entry.driverIds = roster.driverIds;
    entry.reserveDriverId = roster.reserveDriverId;
    entry.academyDriverIds = roster.academyDriverIds;
    entry.carEngineerIds = roster.carEngineerIds;
    entry.raceEngineerIds = roster.raceEngineerIds;
    entry.driverEngineerAffinityPct = [
      setupAffinityPct(roster.driverIds[0], roster.raceEngineerIds.car1EngineerId),
      setupAffinityPct(roster.driverIds[1], roster.raceEngineerIds.car2EngineerId),
    ];
  }

  state.playerTeamId = identity.short;
  state.customTeam = identity;
  state.balanceUsd = preset.startingBalanceUsd;
  state.teamReputation = preset.reputation;
  state.reputationHistory = [{ dateIso: '2026-01-01', reputation: preset.reputation }];
  state.boardConfidence = preset.boardConfidence;

  // Fasilitas Level 1 kecuali keunikan preset; Powertrain & Dyno Centre Lvl 0 (Lvl 2 untuk pabrikan baru).
  for (const fid of FACILITY_IDS) {
    const fac = state.facilities[fid];
    fac.lvl = getTeamFacilityLevel(entry, fid);
    fac.cond = preset.facilityLevels && fid in preset.facilityLevels ? preset.facilityCondPct ?? 100 : 100;
  }

  state.activeSeats = {
    car1DriverId: entry.driverIds[0],
    car2DriverId: entry.driverIds[1],
    reserveDriverId: entry.reserveDriverId,
  };
  state.aiTeamRosters = normalizeAiTeamRosters(
    state.aiTeamRosters,
    identity.short,
    [entry.driverIds[0], entry.driverIds[1], entry.reserveDriverId ?? ''],
  );
  state.academyDriverIds = [...entry.academyDriverIds];
  state.fp1RookieDriverIdx = null;
  state.rookieFp1Counts = [0, 0];
  state.fp1RookieProcessedRound = 0;

  state.carEngineers = { ...entry.carEngineerIds };
  state.raceEngineers = { ...entry.raceEngineerIds };
  state.driverEngineerAffinity = {
    [affinityKey(entry.driverIds[0], entry.raceEngineerIds.car1EngineerId)]: entry.driverEngineerAffinityPct[0],
    [affinityKey(entry.driverIds[1], entry.raceEngineerIds.car2EngineerId)]: entry.driverEngineerAffinityPct[1],
  };

  state.teamPoints[identity.short] = 0;

  // ATR period berjalan memakai seed posisi konstruktor ke-12 (alokasi maksimum backmarker).
  state.atrState = buildAtrPeriodState(1, '2026-01-01', entry.atrRank);

  // Mobil baru: performa awal dari rating preset Tim ke-12.
  const perfRating = clampNum(50 + (entry.rating - 90), 20, 95);
  state.partBlueprints = state.partBlueprints.map((bp) => ({ ...bp, perfRating }));

  state.rivalTeamRatings = createRivalRatingsForPlayerTeam(identity.short);
  // TASK-22: Tim ke-12 adalah milik pemain → AI Team Principal hanya untuk 11 tim F1 2026.
  state.aiTeamPrincipals = buildAiTeamPrincipalsForGrid(identity.short, state.seasonYear);
  personalizeCareerInboxForTeam(state, entry);

  // TASK-04: Tim ke-12 default Customer TRC (pemasok placeholder Mercedes M17 → MER), bisa pilih Full Works.
  state.trcProgram = buildTrcProgram(entry, alignTrcWithPu(entry, trcChoice, puChoice), state.seasonYear);
  applyTrcInitialAccounting(state);

  // TASK-05: Tim ke-12 default Customer PU Lease (placeholder Mercedes M17 → MERCEDES, $17.5M/musim luar cap).
  applyPowertrainSetup(state, entry, puChoice);
  if (initialRoster) applyCustomTeamSignings(state);
  syncRosterContracts(state);
  settleConcorde(state);

  return state;
}
// ===== Storage & Migration =====
export interface LegacyCareerSaveV1 {
  version: 1;
  currentRound?: number;
  raceCompletedThisRound?: boolean;
  sprintCompletedThisRound?: boolean;
  daysUntilRace?: number;
  balanceUsd?: number;
  costCapSpentM?: number;
  boardConfidence?: string;
  teamPoints?: Record<string, number>;
  driverPoints?: Record<number, number>;
  carPartPerf?: number[];
  facilityLevels?: { lvl: number; cond: number }[];
  driverDemandsMet?: Record<string, boolean>;
  unreadMail?: string[];
}

export function migrateV1ToV2(v1: Partial<LegacyCareerSaveV1> | null | undefined): CareerStateV2 {
  if (!v1 || typeof v1 !== 'object') return createDefaultCareerState();
  const state = buildCareerBase();

  if (typeof v1.currentRound === 'number') {
    state.currentRound = Math.min(24, Math.max(1, Math.round(v1.currentRound)));
  }
  state.raceCompletedThisRound = Boolean(v1.raceCompletedThisRound);
  state.sprintCompletedThisRound = Boolean(v1.sprintCompletedThisRound);
  if (typeof v1.daysUntilRace === 'number') {
    try {
      state.currentDateIso = addDaysIso(
        getRound(state.currentRound).startDate,
        -Math.min(30, Math.max(0, Math.round(v1.daysUntilRace))),
      );
    } catch {
      // keep default date
    }
  }
  if (typeof v1.balanceUsd === 'number') state.balanceUsd = v1.balanceUsd;
  if (typeof v1.costCapSpentM === 'number') state.costCapSpentM = v1.costCapSpentM;
  if (typeof v1.boardConfidence === 'string') {
    state.boardConfidence = v1.boardConfidence === 'High' ? 78 : v1.boardConfidence === 'Low' ? 30 : 55;
  }
  if (v1.teamPoints) {
    for (const t of TEAM_SHORTS) {
      const v = v1.teamPoints[t];
      if (typeof v === 'number') state.teamPoints[t] = v;
    }
    if (typeof v1.teamPoints.APX === 'number') {
      state.teamPoints[DEFAULT_PLAYER_TEAM_SHORT] =
        (state.teamPoints[DEFAULT_PLAYER_TEAM_SHORT] ?? 0) + v1.teamPoints.APX;
    }
  }
  if (v1.driverPoints) {
    for (const [k, v] of Object.entries(v1.driverPoints)) {
      const id = Number(k);
      if (Number.isFinite(id) && typeof v === 'number') state.driverPoints[id] = v;
    }
  }
  if (Array.isArray(v1.facilityLevels)) {
    v1.facilityLevels.forEach((entry, i) => {
      const fid = FACILITY_IDS[i];
      if (!fid || !entry) return;
      const fac = state.facilities[fid];
      if (typeof entry.lvl === 'number') fac.lvl = Math.min(fac.max, Math.max(1, entry.lvl));
      if (typeof entry.cond === 'number') fac.cond = Math.min(100, Math.max(0, entry.cond));
    });
  }
  if (Array.isArray(v1.carPartPerf)) {
    const legacyMap: PartType[] = ['FRONT_WING', 'REAR_WING', 'UNDERFLOOR', 'SIDEPODS', 'SUSPENSION'];
    legacyMap.forEach((part, i) => {
      const perf = v1.carPartPerf?.[i];
      if (typeof perf !== 'number') return;
      const bp = state.partBlueprints.find((b) => b.partType === part && b.specVersion === 1 && b.season === 2026);
      if (bp) bp.perfRating = Math.max(20, Math.min(100, Math.round(50 + (perf - 88) * 3)));
    });
  }
  // Preserve the player's exact v1 balance on migration (do not retroactively debit/credit Concorde).
  const migYear = Number(state.currentDateIso.slice(0, 4));
  const migMonth = Number(state.currentDateIso.slice(5, 7));
  const migDue = clampNum((migYear - state.seasonYear) * 12 + migMonth - 2, 0, 10);
  state.pitGarageOrder = constructorOrder(state, state.teamPoints);
  const migRank = Math.max(1, state.pitGarageOrder.indexOf(state.playerTeamId) + 1);
  state.concorde = {
    season: state.seasonYear,
    grant: false,
    entryFeeUsd: 0,
    paidMonths: migDue,
    prizeUsd: concordePrizeUsd(migRank),
  };
  return state;
}

/** Validasi `customTeam` dari save lama/baru (TASK-03). `null` = bukan karir Tim ke-12. */
function normalizeStoredCustomTeam(raw: unknown): CustomTeamIdentity | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<CustomTeamIdentity>;
  const name = typeof r.name === 'string' ? r.name.trim() : '';
  const short = normalizeCustomTeamShort(typeof r.short === 'string' ? r.short : '');
  const livery = r.livery as Partial<TeamLiveryColors> | undefined;
  if (!name || !isCustomTeamShortAvailable(short)) return null;
  if (!livery || typeof livery.primary !== 'string' || typeof livery.secondary !== 'string' || typeof livery.accent !== 'string') {
    return null;
  }
  const preset: CustomTeamPresetId =
    r.preset && (CUSTOM_TEAM_PRESET_IDS as readonly string[]).includes(r.preset) ? r.preset : 'UNDERDOG';
  const shortName = (typeof r.shortName === 'string' && r.shortName.trim()) || deriveBrandShortName(name);
  const parodyName = (typeof r.parodyName === 'string' && r.parodyName.trim()) || name;
  const parodyShortName =
    (typeof r.parodyShortName === 'string' && r.parodyShortName.trim()) || deriveBrandShortName(parodyName);
  return {
    name,
    shortName,
    parodyName,
    parodyShortName,
    short,
    base: (typeof r.base === 'string' && r.base.trim()) || CUSTOM_TEAM_DEFAULT_BASE,
    livery: { primary: livery.primary, secondary: livery.secondary, accent: livery.accent },
    preset,
  };
}

/** TASK-04: normalisasi `trcProgram` dari save lama (fallback = paket bawaan tim pemain). */
function normalizeStoredTrcProgram(raw: unknown, fallback: TrcProgramState): TrcProgramState {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const r = raw as Partial<TrcProgramState>;
  const mode: TrcSupplyMode = r.mode === 'CUSTOMER_TRC' || r.mode === 'FULL_WORKS' ? r.mode : fallback.mode;
  const supplierTeamId: TeamShort | null =
    mode === 'CUSTOMER_TRC' ? normalizeTrcSupplier(r.supplierTeamId ?? fallback.supplierTeamId) : null;
  const pendingMode: TrcSupplyMode | null =
    r.pendingMode === 'FULL_WORKS' || r.pendingMode === 'CUSTOMER_TRC' ? r.pendingMode : null;
  const pendingSupplierTeamId: TeamShort | null =
    pendingMode === 'CUSTOMER_TRC' ? normalizeTrcSupplier(r.pendingSupplierTeamId ?? fallback.supplierTeamId) : null;
  return {
    mode,
    supplierTeamId,
    activeSinceSeason:
      typeof r.activeSinceSeason === 'number' ? r.activeSinceSeason : fallback.activeSinceSeason,
    pendingMode,
    pendingSupplierTeamId,
  };
}

function parseV2CareerRecord(parsed: Partial<CareerStateV2>): CareerStateV2 {
  const def = buildCareerBase();
  const customTeam = normalizeStoredCustomTeam(parsed.customTeam);
  const legacyApxSave = !customTeam && typeof parsed.playerTeamId === 'string' && parsed.playerTeamId.trim().toUpperCase() === 'APX';
  const playerTeamEntry = customTeam ? buildCustomTeamEntry(customTeam) : getTeamById(legacyApxSave ? DEFAULT_PLAYER_TEAM_SHORT : parsed.playerTeamId);
  const storedSeason = parsed.seasonYear ?? 2026;
  const trcFallback = defaultTrcProgramForTeam(playerTeamEntry, storedSeason);
  // TASK-05: merge-safe `powertrainProgram` + fasilitas Powertrain & Dyno Centre untuk save lama.
  const ptFallback = defaultPowertrainProgramForTeam(playerTeamEntry, storedSeason);
  const powertrainProgram = normalizeStoredPowertrainProgram(parsed.powertrainProgram, ptFallback, storedSeason);
  const mergedFacilities: Record<FacilityId, FacilityState> = {
    ...def.facilities,
    ...(parsed.facilities ?? {}),
  };
  const storedPtFac = (parsed.facilities as Partial<Record<FacilityId, FacilityState>> | undefined)
    ?.powertrainDyno;
  if (!storedPtFac) {
    mergedFacilities.powertrainDyno = {
      id: 'powertrainDyno',
      lvl: powertrainProgram.mode === 'IN_HOUSE' ? defaultPowertrainFacilityLevel(playerTeamEntry) : 0,
      max: 5,
      cond: 100,
    };
  }
  const mergedTeamPoints: Record<string, number> = { ...def.teamPoints, ...(parsed.teamPoints ?? {}) };
  if (typeof mergedTeamPoints.APX === 'number') {
    const apxPts = mergedTeamPoints.APX;
    delete mergedTeamPoints.APX;
    if (legacyApxSave || apxPts > 0) {
      mergedTeamPoints[DEFAULT_PLAYER_TEAM_SHORT] =
        typeof parsed.teamPoints?.[DEFAULT_PLAYER_TEAM_SHORT] === 'number'
          ? parsed.teamPoints[DEFAULT_PLAYER_TEAM_SHORT] + apxPts
          : apxPts;
    }
  }
  const cleanedGarageOrder = Array.isArray(parsed.pitGarageOrder)
    ? parsed.pitGarageOrder
        .map((t) => (t === 'APX' ? DEFAULT_PLAYER_TEAM_SHORT : t))
        .filter((t, i, arr) => t !== 'APX' && arr.indexOf(t) === i)
    : def.pitGarageOrder;
  const cleanedRivalRatings: Record<string, CarPerformanceProfile> = {
    ...createRivalRatingsForPlayerTeam(customTeam ? customTeam.short : playerTeamEntry.short),
  };
  if (parsed.rivalTeamRatings && typeof parsed.rivalTeamRatings === 'object') {
    for (const [k, v] of Object.entries(parsed.rivalTeamRatings)) {
      if (k === 'APX' || k === playerTeamEntry.short) continue;
      if (v && typeof v === 'object') cleanedRivalRatings[k] = v;
    }
  }
  const merged: CareerStateV2 = {
    ...def,
    ...parsed,
    customNameOverrides:
      parsed.customNameOverrides && typeof parsed.customNameOverrides === 'object'
        ? parsed.customNameOverrides
        : def.customNameOverrides,
    customTeam,
    playerTeamId: customTeam ? customTeam.short : playerTeamEntry.short,
    pitGarageOrder: cleanedGarageOrder,
    rivalTeamRatings: cleanedRivalRatings,
    // TASK-22: merge-safe AI Team Principal (save lama → seluruh tim AI dibuat ulang dari `teamsDatabase`).
    aiTeamPrincipals: normalizeAiTeamPrincipals(
      parsed.aiTeamPrincipals,
      customTeam ? customTeam.short : playerTeamEntry.short,
      storedSeason,
    ),
    trcProgram: normalizeStoredTrcProgram(parsed.trcProgram, trcFallback),
    powertrainProgram,
    rdPartFocus:
      parsed.rdPartFocus && typeof parsed.rdPartFocus === 'object' ? parsed.rdPartFocus : def.rdPartFocus,
    rdDriverFeedback: Array.isArray(parsed.rdDriverFeedback) ? parsed.rdDriverFeedback : def.rdDriverFeedback,
    // TASK-07: merge-safe `pendingPitLaneStart` (save lama tanpa field ini → start normal).
    pendingPitLaneStart: {
      car1: parsed.pendingPitLaneStart?.car1 === true,
      car2: parsed.pendingPitLaneStart?.car2 === true,
    },
    // TASK-08: merge-safe field baru (save lama → default aman, tanpa correlation check palsu).
    weightProgram: normalizeWeightProgram(parsed.weightProgram),
    pendingCorrelationChecks: Array.isArray(parsed.pendingCorrelationChecks)
      ? parsed.pendingCorrelationChecks
      : def.pendingCorrelationChecks,
    correlationIssues: Array.isArray(parsed.correlationIssues) ? parsed.correlationIssues : def.correlationIssues,
    lastBriefingKey: typeof parsed.lastBriefingKey === 'string' ? parsed.lastBriefingKey : def.lastBriefingKey,
    // TASK-09: merge-safe program grey-area (save lama → belum ada inovasi aktif).
    greyAreaProgram: normalizeGreyAreaProgram(parsed.greyAreaProgram),
    // TASK-20: merge-safe tekanan Board & target finis pre-race (save lama → default aman).
    pressureAndTargets: normalizePressureAndTargets(parsed.pressureAndTargets),
    // TASK-21: merge-safe kelelahan & jadwal latihan kru pit (save lama → fatigue 12%, mode 🤖 Otomatis).
    pitCrewTraining: normalizePitCrewTrainingState(parsed.pitCrewTraining),
    // TASK-23: merge-safe voting regulasi FIA (save lama → belum ada proposal / aturan hasil voting).
    regulationVoting: normalizeRegulationVotingState(parsed.regulationVoting),
    // V3 Fase 1: merge-safe buku klasemen & sejarah karier pembalap.
    championshipBook: normalizeChampionshipBook(parsed.championshipBook, storedSeason),
    feederBook: normalizeFeederBook(parsed.feederBook, storedSeason),
    // V3-13: merge-safe paddock dilemmas, gala & launch concept.
    paddockEvents: normalizePaddockEventsState(
      parsed.paddockEvents,
      storedSeason,
      typeof parsed.currentRound === 'number' ? parsed.currentRound : 1,
    ),
    driverProgression: normalizeDriverGrowth(initializeFeederLicences(
      parsed.driverProgression && typeof parsed.driverProgression === 'object'
        && !Array.isArray(parsed.driverProgression)
        ? parsed.driverProgression
        : def.driverProgression,
      storedSeason,
    )),
    warehouseStock: parsed.warehouseStock ?? def.warehouseStock,
    nextSeasonResearchByPart: normalizePartResearch(parsed.nextSeasonResearchByPart, parsed.nextSeasonResearchPts),
    manufacturingQueue: Array.isArray(parsed.manufacturingQueue)
      ? parsed.manufacturingQueue
      : def.manufacturingQueue,
    facilities: mergedFacilities,
    puPool: {
      car1: mergePuPool(parsed.puPool?.car1, 'car1'),
      car2: mergePuPool(parsed.puPool?.car2, 'car2'),
    },
    fittedSpecs: parsed.fittedSpecs ?? def.fittedSpecs,
    activeSeats: parsed.activeSeats ?? def.activeSeats,
    ...normalizeRaceDiscipline(parsed),
    carEngineers: parsed.carEngineers ?? def.carEngineers,
    raceEngineers: parsed.raceEngineers ?? def.raceEngineers,
    staffMorale: Object.fromEntries(Object.entries(parsed.staffMorale ?? {}).filter(([, v]) =>
      typeof v === 'number' && v >= 0 && v <= 100)),
    contracts: normalizeExitClauses(Object.fromEntries(Object.entries(parsed.contracts ?? {}).filter(([, v]) =>
      v && Number.isInteger(v.endYear) && Number.isFinite(v.salaryM) && v.salaryM >= 0 && typeof v.role === 'string')),
      parsed.negotiations),
    exitUltimatums: normalizeExitUltimatums(parsed.exitUltimatums),
    sponsorRenewals: Array.isArray(parsed.sponsorRenewals) ? parsed.sponsorRenewals.filter(id => typeof id === 'string') : [],
    activeSponsors: (Array.isArray(parsed.activeSponsors) ? parsed.activeSponsors : def.activeSponsors)
      .filter(a => a && typeof a.sponsorId === 'string')
      .map(a => {
        const finite = (v: unknown, fallback: number) =>
          typeof v === 'number' && Number.isFinite(v) ? v : fallback;
        const tier: SponsorTier = a.tier === 'TITLE' || a.tier === 'PRINCIPAL' || a.tier === 'TECHNICAL'
          || a.tier === 'ASSOCIATE' ? a.tier : (getSponsorById(a.sponsorId)?.tier ?? 'ASSOCIATE');
        const deal: ActiveSponsorState = {
          tier,
          sponsorId: a.sponsorId,
          signedIso: typeof a.signedIso === 'string' ? a.signedIso : `${storedSeason}-01-01`,
          endSeason: Number.isInteger(a.endSeason) ? a.endSeason as number : storedSeason,
          trustPct: clampNum(finite(a.trustPct, 60), 0, 100),
          weekendsEvaluated: Math.max(0, Math.round(finite(a.weekendsEvaluated, 0))),
          streakPoints: Math.max(0, Math.round(finite(a.streakPoints, 0))),
        };
        if (typeof a.fameBonusPct === 'number' && Number.isFinite(a.fameBonusPct)) {
          deal.fameBonusPct = clampNum(a.fameBonusPct, 0, 100);
        }
        if (Number.isInteger(a.lowTrustRound)) deal.lowTrustRound = a.lowTrustRound;
        return deal;
      }),
    staffRecords: Object.fromEntries(Object.entries(parsed.staffRecords ?? {}).filter(([, r]) =>
      r && Array.isArray(r.teams) && r.teams.every(t => typeof t === 'string')
      && Array.isArray(r.titles) && r.titles.every(Number.isInteger)
      && (r.salaryM == null || Number.isFinite(r.salaryM))
      && (r.contractEndYear == null || Number.isInteger(r.contractEndYear))
      && (r.employer == null || typeof r.employer === 'string'))),
    pendingPoachOffers: Array.isArray(parsed.pendingPoachOffers) ? parsed.pendingPoachOffers.filter(o =>
      o && typeof o.mailId === 'string' && typeof o.staffId === 'string' && typeof o.team === 'string'
      && Number.isFinite(o.salaryM) && o.salaryM > 0 && Number.isFinite(o.buyoutUsd) && o.buyoutUsd > 0) : [],
    atrState: parsed.atrState ?? def.atrState,
    cashflowHistory: Array.isArray(parsed.cashflowHistory) ? parsed.cashflowHistory.filter(row =>
      row && /^\d{4}-(0[1-9]|1[0-2])$/.test(row.month) && Number.isFinite(row.balanceUsd) &&
      [row.incomeUsd, row.expenseUsd, row.payrollUsd, row.freightUsd].every(n => Number.isFinite(n) && n >= 0)
    ).slice(-12) : [],
    lastFreightKey: typeof parsed.lastFreightKey === 'string' ? parsed.lastFreightKey : '',
    teamPoints: mergedTeamPoints,
  };
  if (customTeam && typeof merged.teamPoints[customTeam.short] !== 'number') {
    merged.teamPoints[customTeam.short] = 0;
  }
  syncRegenDatabase(merged.regen);
  merged.aiTeamRosters = normalizeAiTeamRosters(
    (parsed as Partial<CareerStateV2>).aiTeamRosters,
    merged.customTeam ? merged.customTeam.short : merged.playerTeamId,
    [merged.activeSeats.car1DriverId, merged.activeSeats.car2DriverId, merged.activeSeats.reserveDriverId ?? ''],
  );
  restoreAiMidSeasonSwaps(merged);
  settleConcorde(merged);
  syncRosterContracts(merged);
  // Older saves only simulated support races on "Next Round". Use actual GP
  // results as evidence, not a calendar offset or a Sprint-only entry.
  if (merged.raceCompletedThisRound && Object.values(merged.championshipBook.drivers).some(
    d => d.rounds.some(r => r.round === merged.currentRound && r.finishPos > 0),
  )) simulateFeederRound(merged);
  return merged;
}

export function loadCareerState(slotId?: SaveSlotId): CareerStateV2 {
  try {
    if (typeof localStorage === 'undefined') return createDefaultCareerState();
    const reg = ensureSaveSlotsInitialized();
    const targetSlot = slotId ?? reg.activeSlotId;

    // Compatibility guard for legacy test harnesses (e.g. check:career) that inject
    // CAREER_SAVE_KEY_V2 or CAREER_SAVE_KEY_V1 directly after the registry already exists.
    if (!slotId) {
      const injectedV2 = localStorage.getItem(CAREER_SAVE_KEY_V2);
      if (injectedV2 !== null) {
        const parsed = JSON.parse(injectedV2) as Partial<CareerStateV2>;
        if (parsed && parsed.version === 2) {
          const merged = parseV2CareerRecord(parsed);
          localStorage.setItem(careerStorageKeyForSlot(targetSlot), JSON.stringify(merged));
          localStorage.removeItem(CAREER_SAVE_KEY_V2);
          syncSlotMetaFromCareer(targetSlot, merged);
          return merged;
        }
        return createDefaultCareerState();
      }
      const injectedV1 = localStorage.getItem(CAREER_SAVE_KEY_V1);
      if (injectedV1 !== null) {
        const parsed1 = JSON.parse(injectedV1) as Partial<LegacyCareerSaveV1>;
        if (parsed1 && parsed1.version === 1) {
          const migrated = migrateV1ToV2(parsed1);
          syncRosterContracts(migrated);
          localStorage.setItem(careerStorageKeyForSlot(targetSlot), JSON.stringify(migrated));
          localStorage.removeItem(CAREER_SAVE_KEY_V1);
          syncSlotMetaFromCareer(targetSlot, migrated);
          return migrated;
        }
        return createDefaultCareerState();
      }
    }

    const slotKey = careerStorageKeyForSlot(targetSlot);
    const rawSlot = localStorage.getItem(slotKey);
    if (rawSlot) {
      const parsed = JSON.parse(rawSlot) as { version?: number };
      if (parsed && parsed.version === 2) {
        return parseV2CareerRecord(parsed as Partial<CareerStateV2>);
      }
      if (parsed && parsed.version === 1) {
        const migrated = migrateV1ToV2(parsed as Partial<LegacyCareerSaveV1>);
        syncRosterContracts(migrated);
        localStorage.setItem(slotKey, JSON.stringify(migrated));
        syncSlotMetaFromCareer(targetSlot, migrated);
        return migrated;
      }
    }
  } catch {
    // Corrupt save — fall back to a fresh career.
  }
  return createDefaultCareerState();
}

// ===== Slot kosong: karier bawaan ditahan di memori sampai pemain benar-benar memulainya =====
let holdEmptySlots = false;
let unclaimedCareer: CareerStateV2 | null = null;

/** Dipanggil `main.ts` saat boot: slot kosong tetap 0/5 sampai `claimCareerSlot()`. */
export function holdEmptySlotSaves(on = true): void {
  holdEmptySlots = on;
  if (!on) unclaimedCareer = null;
}

/** Pemain masuk ke paddock dengan karier bawaan: simpan ke slot aktif. */
export function claimCareerSlot(): void {
  if (!unclaimedCareer) return;
  const state = unclaimedCareer;
  unclaimedCareer = null;
  saveCareerState(state);
}

export function saveCareerState(state: CareerStateV2, slotId?: SaveSlotId): void {
  syncRosterContracts(state);
  syncCashflow(state);
  // TASK-05: sinkronkan modifier fisika Power Unit (dibaca f1Physics untuk mobil pemain).
  syncPowertrainPhysicsFromState(state);
  // TASK-08: sinkronkan modifier berat mobil (dibaca f1Physics untuk mobil pemain).
  syncCarWeightPhysicsFromState(state);
  // TASK-09: sinkronkan bonus lap-time inovasi grey-area aktif (dibaca f1Physics untuk mobil pemain).
  syncGreyAreaPhysicsFromState(state);
  if (state === unclaimedCareer) return;
  try {
    if (typeof localStorage === 'undefined') return;
    const targetSlot = slotId ?? getActiveSaveSlotId();
    localStorage.setItem(careerStorageKeyForSlot(targetSlot), JSON.stringify(state));
    syncSlotMetaFromCareer(targetSlot, state);
  } catch {
    // Storage unavailable — career simply won't persist.
  }
}

let cachedCareerState: CareerStateV2 | null = null;

export function invalidateCareerStateCache(): void {
  cachedCareerState = null;
}

export function reloadCareerStateFromActiveSlot(opts?: { persistIfEmpty?: boolean }): CareerStateV2 {
  cachedCareerState = null;
  const reg = ensureSaveSlotsInitialized();
  const activeSlot = reg.activeSlotId;
  const occupied = Boolean(reg.slots[activeSlot]?.occupied);
  const loaded = loadCareerState(activeSlot);
  cachedCareerState = loaded;
  unclaimedCareer = holdEmptySlots && !occupied && opts?.persistIfEmpty !== true ? loaded : null;
  syncRegenDatabase(loaded.regen);
  syncPowertrainPhysicsFromState(loaded);
  syncCarWeightPhysicsFromState(loaded);
  syncGreyAreaPhysicsFromState(loaded);
  if (occupied || opts?.persistIfEmpty === true) {
    saveCareerState(loaded, activeSlot);
  }
  return loaded;
}

export function getCareerState(): CareerStateV2 {
  if (!cachedCareerState) {
    cachedCareerState = loadCareerState();
    unclaimedCareer = holdEmptySlots && !getActiveSaveSlotMeta().occupied ? cachedCareerState : null;
    saveCareerState(cachedCareerState);
  }
  return cachedCareerState;
}

export function setCareerState(state: CareerStateV2): void {
  if (cachedCareerState !== state) syncRegenDatabase(state.regen);
  cachedCareerState = state;
  saveCareerState(state);
}

export function resetCareerState(
  teamShort: TeamShort = DEFAULT_PLAYER_TEAM_SHORT,
  trcChoice?: TrcChoice | null,
  slotId?: SaveSlotId,
  puChoice?: PowertrainChoice | null,
): CareerStateV2 {
  const targetSlot = slotId ?? getActiveSaveSlotId();
  if (slotId) setActiveSaveSlotId(slotId);
  removeSlotIsolatedData(targetSlot);
  cachedCareerState = createCareerStateForTeam(teamShort, undefined, trcChoice, puChoice);
  saveCareerState(cachedCareerState, targetSlot);
  return cachedCareerState;
}

/** Mode B (TASK-03): hapus save lama di slot aktif lalu mulai karir baru sebagai Tim ke-12. */
export function resetCareerStateForCustomTeam(
  input: CustomTeamInput,
  presetId: CustomTeamPresetId = 'UNDERDOG',
  trcChoice?: TrcChoice | null,
  slotId?: SaveSlotId,
  puChoice?: PowertrainChoice | null,
  initialRoster?: CustomTeamRosterOverride | null,
): CareerStateV2 {
  const targetSlot = slotId ?? getActiveSaveSlotId();
  if (slotId) setActiveSaveSlotId(slotId);
  removeSlotIsolatedData(targetSlot);
  cachedCareerState = createCareerStateForCustomTeam(input, presetId, undefined, trcChoice, puChoice, initialRoster);
  saveCareerState(cachedCareerState, targetSlot);
  return cachedCareerState;
}
// ===== Inbox, Expenditure & Cost Cap =====
export function addInboxEmail(
  state: CareerStateV2,
  mail: {
    from: string;
    role: string;
    subject: string;
    body: string;
    tag: InboxTag;
    dateIso?: string;
    unread?: boolean;
  },
): InboxEmail {
  const email: InboxEmail = {
    id: `mail_${state.nextMailId++}`,
    dateIso: mail.dateIso ?? state.currentDateIso,
    from: mail.from,
    role: mail.role,
    subject: mail.subject,
    body: mail.body,
    tag: mail.tag,
    unread: mail.unread ?? true,
  };
  state.inbox.unshift(email);
  if (state.inbox.length > 80) state.inbox.length = 80;
  return email;
}

function financeMonth(state: CareerStateV2): number {
  return Number(state.currentDateIso.slice(0, 4)) * 12 + Number(state.currentDateIso.slice(5, 7));
}

export function takeEmergencyFunding(state: CareerStateV2, choice: number | 'INVESTOR'): boolean {
  if (state.balanceUsd >= 2_000_000) return false;
  if (choice === 'INVESTOR') {
    if (state.minorityInvestor) return false;
    state.minorityInvestor = true;
    state.balanceUsd += 25_000_000;
  } else {
    if (state.bankLoan || !Number.isInteger(choice) || choice < 10 || choice > 20) return false;
    state.bankLoan = { startMonth: financeMonth(state), paid: 0, totalUsd: choice * 1_120_000 };
    state.balanceUsd += choice * 1_000_000;
  }
  return true;
}

export function settleBankLoan(state: CareerStateV2): number {
  const loan = state.bankLoan;
  if (!loan) return 0;
  const due = Math.min(12, financeMonth(state) - loan.startMonth);
  if (due <= loan.paid) return 0;
  // Round cumulative totals so the final debit clears every dollar.
  const debit = Math.round(loan.totalUsd * due / 12) - Math.round(loan.totalUsd * loan.paid / 12);
  recordExpenditure(state, debit, 'OPERATIONS', false);
  loan.paid = due;
  if (due === 12) state.bankLoan = null;
  return debit;
}

export function boardObjective(state: CareerStateV2): string {
  return state.minorityInvestor ? 'P1 · Juara Konstruktor' : getPlayerTeam(state).objectiveText;
}

export function getCostCapStatus(state: CareerStateV2): {
  capLimitM: number;
  spentM: number;
  remainingM: number;
  lowHeadroom: boolean;
  overCap: boolean;
  overageM: number;
  projectedPenaltyM: number;
  projectedWtReductionPct: number;
  projectedPoints: number;
  sanctionText: string;
} {
  // TASK-23: plafon mengikuti aturan dasar FIA + perubahan Cost Cap hasil Team Principals Vote.
  const capLimitM = getActiveCostCapLimitM(state);
  const spentM = state.costCapSpentM;
  const remainingM = capLimitM - spentM;
  const overCap = spentM > capLimitM;
  const overageM = Math.max(0, spentM - capLimitM);
  const material = overageM >= capLimitM / 20;
  const fine = overCap && !material ? Number((overageM * 1.5 + 2).toFixed(1)) : 0;
  const cut = material ? 25 : overCap ? 10 : 0;
  const points = material ? Math.min(25, Math.max(0, state.teamPoints[state.playerTeamId] ?? 0)) : 0;
  return {
    capLimitM,
    spentM,
    remainingM,
    lowHeadroom: remainingM < 15 && !overCap,
    overCap,
    overageM,
    projectedPenaltyM: fine,
    projectedWtReductionPct: cut,
    projectedPoints: points,
    sanctionText: !overCap ? '' : material
      ? `Material Breach · −${points} poin konstruktor (maks. 25) · ATR −${cut}% musim ${state.seasonYear + 1}`
      : `Minor Breach · denda $${fine.toFixed(1)}M · ATR −${cut}% musim ${state.seasonYear + 1}`,
  };
}

// Reconcile direct credits (sponsors, prizes, merchandise) before debiting any expense.
export function syncCashflow(state: CareerStateV2): CashflowMonth {
  const history = state.cashflowHistory;
  const month = state.currentDateIso.slice(0, 7);
  let row = history[history.length - 1];
  if (!row || row.month !== month) {
    row = { month, balanceUsd: row?.balanceUsd ?? state.balanceUsd, incomeUsd: 0, expenseUsd: 0, payrollUsd: 0, freightUsd: 0 };
    history.push(row);
    if (history.length > 12) history.shift();
  }
  const delta = state.balanceUsd - row.balanceUsd;
  if (delta > 0) row.incomeUsd += delta;
  if (delta < 0) row.expenseUsd -= delta;
  row.balanceUsd = state.balanceUsd;
  return row;
}

export function wearFacility(state: CareerStateV2, id: FacilityId, amount: 2 | 3 | 4 | 5) {
  const facility = state.facilities[id];
  if (facility?.lvl > 0) facility.cond = Math.max(0, facility.cond - amount);
}

export function chargeRaceFreight(state: CareerStateV2): number {
  const key = `${state.seasonYear}-R${state.currentRound}`;
  if (state.lastFreightKey === key) return 0;
  // The European road leg of the calendar runs from Monaco through Madrid.
  const amount = state.currentRound >= 8 && state.currentRound <= 16 ? 350_000 : 750_000;
  recordExpenditure(state, amount, 'OPERATIONS', true);
  state.lastFreightKey = key;
  syncCashflow(state).freightUsd += amount;
  // V4-15: batas jawaban ultimatum pembalap = kedatangan di akhir pekan GP pertama setelah surat dikirim.
  expireExitUltimatums(state);
  return amount;
}

export function recordExpenditure(
  state: CareerStateV2,
  amountUsd: number,
  category: ExpenditureCategory,
  countsTowardCostCap: boolean,
): void {
  void category;
  const amt = Math.max(0, amountUsd);
  syncCashflow(state);
  state.balanceUsd -= amt;
  syncCashflow(state);
  if (countsTowardCostCap) {
    state.costCapSpentM = Number((state.costCapSpentM + amt / 1_000_000).toFixed(3));
  } else {
    state.nonCapSpentM = Number((state.nonCapSpentM + amt / 1_000_000).toFixed(3));
  }
  const status = getCostCapStatus(state);
  if (status.overCap && !state.costCapWarned) {
    state.costCapWarned = true;
    addInboxEmail(state, {
      from: 'FIA Cost Cap Administration',
      role: 'Financial Regulations',
      subject: `COST CAP BREACH · $${status.spentM.toFixed(1)}M / $${status.capLimitM}.0M`,
      body: `Pengeluaran melebihi Cost Cap sebesar $${status.overageM.toFixed(3)}M. Proyeksi akhir musim · ${status.sanctionText}`,
      tag: 'FIA',
    });
  } else if (status.lowHeadroom && !state.costCapLowWarned) {
    state.costCapLowWarned = true;
    addInboxEmail(state, {
      from: 'FIA Cost Cap Administration',
      role: 'Financial Regulations',
      subject: `COST CAP WARNING · $${status.remainingM.toFixed(1)}M Headroom Remaining`,
      body: `Sisa ruang Cost Cap FIA 2026 tinggal $${status.remainingM.toFixed(1)}M. Prioritaskan proyek R&D & manufaktur yang berdampak langsung pada performa balap.`,
      tag: 'FIA',
    });
  }
}

export function getBoardConfidenceLabel(conf: number): 'High' | 'Medium' | 'Low' {
  if (conf >= 70) return 'High';
  if (conf >= 45) return 'Medium';
  return 'Low';
}

export function adjustBoardConfidence(state: CareerStateV2, delta: number): void {
  if (state.minorityInvestor && delta < 0) delta *= 2;
  state.boardConfidence = Math.max(0, Math.min(100, state.boardConfidence + delta));
}

/**
 * TASK-20: pindahkan pemain ke tim F1 2026 lain (pemecatan Board / kontrak tim besar).
 * Aturan lintas-task yang dijaga: `pitGarageOrder` & `concorde` tidak diubah (TASK-16 — hindari
 * debit/uang masuk ganda bulan berjalan), `driverLoans` & `allTimeRecords` tetap milik pemain
 * (TASK-15), `greyAreaProgram` tidak di-reset (TASK-09), `bankLoan`/`minorityInvestor`/sponsor
 * tetap berjalan (TASK-17). Target pre-race & boost confidence direset untuk pembalap baru.
 */
export function transferPlayerTeam(state: CareerStateV2, teamShort: string): boolean {
  const team = TEAMS_DATABASE.find((t) => t.short === teamShort);
  if (!team || team.short === state.playerTeamId) return false;
  state.customTeam = null;
  state.playerTeamId = team.short;
  state.activeSeats = {
    car1DriverId: team.driverIds[0],
    car2DriverId: team.driverIds[1],
    reserveDriverId: team.reserveDriverId,
  };
  state.carEngineers = { ...team.carEngineerIds };
  state.raceEngineers = { ...team.raceEngineerIds };
  state.driverEngineerAffinity = {
    [affinityKey(team.driverIds[0], team.raceEngineerIds.car1EngineerId)]: team.driverEngineerAffinityPct[0],
    [affinityKey(team.driverIds[1], team.raceEngineerIds.car2EngineerId)]: team.driverEngineerAffinityPct[1],
  };
  state.boardConfidence = Math.max(35, team.boardConfidence);
  state.contracts = {};
  syncRosterContracts(state);
  state.teamReputation = team.reputation;
  if (!Array.isArray(state.reputationHistory)) state.reputationHistory = [];
  state.reputationHistory.push({ dateIso: state.currentDateIso, reputation: team.reputation });
  if (state.reputationHistory.length > 12) state.reputationHistory.shift();
  for (const fid of FACILITY_IDS) {
    const fac = state.facilities[fid];
    const inherited = getTeamFacilityLevel(team, fid);
    fac.lvl = clampNum(inherited, fid === 'powertrainDyno' ? 0 : 1, fac.max);
    if (typeof team.facilityCondPct === 'number') fac.cond = clampNum(team.facilityCondPct, 1, 100);
  }
  state.atrState = buildAtrPeriodState(state.atrState.periodIndex, state.atrState.periodStartIso, team.atrRank, state.capSanction);
  // Performa mobil mengikuti rating tim baru (formula sama dengan createCareerStateForTeam).
  const perfRating = clampNum(50 + (team.rating - 90), 20, 95);
  state.partBlueprints = state.partBlueprints.map((bp) => ({ ...bp, perfRating }));
  state.rivalTeamRatings = createRivalRatingsForPlayerTeam(team.short);
  // TASK-22: tim lama pemain kembali ke kendali AI Team Principal, tim baru keluar dari daftar AI.
  state.aiTeamPrincipals = buildAiTeamPrincipalsForGrid(team.short, state.seasonYear);
  state.trcProgram = buildTrcProgram(team, null, state.seasonYear);
  state.powertrainProgram = defaultPowertrainProgramForTeam(team, state.seasonYear);
  state.fp1RookieDriverIdx = null;
  state.rookieFp1Counts = [0, 0];
  state.fp1RookieProcessedRound = 0;
  if (!state.pressureAndTargets) state.pressureAndTargets = defaultPressureAndTargetsState();
  state.pressureAndTargets.preRace = null;
  state.pressureAndTargets.confidenceBoosts = {};
  return true;
}

export function adjustTeamReputation(state: CareerStateV2, delta: number): void {
  state.teamReputation = Math.max(0, Math.min(100, state.teamReputation + delta));
  if (!Array.isArray(state.reputationHistory)) state.reputationHistory = [];
  state.reputationHistory.push({ dateIso: state.currentDateIso, reputation: Math.round(state.teamReputation) });
  if (state.reputationHistory.length > 12) state.reputationHistory.shift();
}

// ===== TASK-04: transisi paket TRC (Customer TRC ↔ Full Works) =====
function adjustTrcCostCap(state: CareerStateV2, deltaM: number): void {
  state.costCapSpentM = Math.max(0, Number((state.costCapSpentM + deltaM).toFixed(3)));
}

function announceTrcProgram(state: CareerStateV2, subject: string, body: string): void {
  addInboxEmail(state, {
    from: 'Technical Office · TRC Program',
    role: 'Technical Regulations',
    subject,
    body,
    tag: 'R&D',
  });
}

/**
 * Akuntansi awal paket Customer TRC saat karir dibuat: hemat $16M Cost Cap musim berjalan
 * + email konfirmasi. Mode Full Works tidak mengubah apa pun (APX tetap identik default).
 */
export function applyTrcInitialAccounting(state: CareerStateV2): void {
  const trc = ensureTrcProgram(state);
  if (trc.mode !== 'CUSTOMER_TRC') return;
  adjustTrcCostCap(state, -TRC_CUSTOMER_COST_CAP_SAVING_M);
  const supplier = trc.supplierTeamId ?? '-';
  announceTrcProgram(
    state,
    `TRC Program ${state.seasonYear} · Customer TRC Aktif (Pemasok ${supplier})`,
    `Gearbox + suspension dibeli jadi dari ${supplier}. Efek musim ini: penghematan $${TRC_CUSTOMER_COST_CAP_SAVING_M}M Cost Cap FIA + ${TRC_CUSTOMER_EXTRA_RD_SLOTS} slot Design Centre tambahan untuk Aero/Floor. Performa suspensi terkunci maksimal setara mobil tim pemasok — transisi ke Full Works hanya bisa di awal musim berikutnya (tab Cars → Development).`,
  );
}

/**
 * Antrikan perubahan paket TRC — selalu berlaku mulai awal musim berikutnya
 * (diterapkan oleh `applyTrcSeasonRollover` saat `advanceCareerRound` membungkus musim).
 */
export function requestTrcModeChange(
  state: CareerStateV2,
  mode: TrcSupplyMode,
  supplierShort?: string | null,
): TrcSwitchResult {
  const trc = ensureTrcProgram(state);
  const team = getPlayerTeam(state);
  const nextSeason = state.seasonYear + 1;
  if (mode === trc.mode) {
    if (mode === 'FULL_WORKS') {
      return { ok: false, message: 'Paket Full Works sudah aktif — gearbox & suspensi didesain mandiri.' };
    }
    const sup = normalizeTrcSupplier(supplierShort, team) ?? trc.supplierTeamId;
    if (!sup) return { ok: false, message: 'Pemasok TRC tidak ditemukan.' };
    if (sup === trc.supplierTeamId) {
      return { ok: false, message: `Paket Customer TRC sudah aktif dengan pemasok ${sup}.` };
    }
    trc.pendingMode = 'CUSTOMER_TRC';
    trc.pendingSupplierTeamId = sup;
    return { ok: true, message: `Ganti pemasok TRC ke ${sup} dijadwalkan mulai musim ${nextSeason}.` };
  }
  if (mode === 'FULL_WORKS') {
    trc.pendingMode = 'FULL_WORKS';
    trc.pendingSupplierTeamId = null;
    return {
      ok: true,
      message: `Transisi ke Full Works dijadwalkan mulai musim ${nextSeason} (desain gearbox & suspensi mandiri, +$${TRC_CUSTOMER_COST_CAP_SAVING_M}M Cost Cap, slot R&D ekstra dicabut).`,
    };
  }
  if (team.puStatus === 'WORKS') {
    return { ok: false, message: `${team.short} adalah tim pabrikan (Works) — wajib Full Works.` };
  }
  const sup = normalizeTrcSupplier(supplierShort, team);
  if (!sup) return { ok: false, message: 'Pilih pemasok Works yang valid untuk paket Customer TRC.' };
  trc.pendingMode = 'CUSTOMER_TRC';
  trc.pendingSupplierTeamId = sup;
  return {
    ok: true,
    message: `Paket Customer TRC (pemasok ${sup}) dijadwalkan mulai musim ${nextSeason} (hemat $${TRC_CUSTOMER_COST_CAP_SAVING_M}M Cost Cap + ${TRC_CUSTOMER_EXTRA_RD_SLOTS} slot R&D).`,
  };
}

/** Terapkan perubahan TRC yang diantrikan pada awal musim baru (dipanggil dari `advanceCareerRound`). */
export function applyTrcSeasonRollover(state: CareerStateV2): void {
  const trc = ensureTrcProgram(state);
  if (!trc.pendingMode) return;
  const team = getPlayerTeam(state);
  const nextMode: TrcSupplyMode = trc.pendingMode;
  const nextSupplier = nextMode === 'CUSTOMER_TRC' ? trc.pendingSupplierTeamId ?? resolveTrcSupplierForTeam(team) : null;
  if (nextMode === trc.mode && nextSupplier === trc.supplierTeamId) {
    trc.pendingMode = null;
    trc.pendingSupplierTeamId = null;
    return;
  }
  const prevMode = trc.mode;
  if (nextMode === 'FULL_WORKS' && prevMode === 'CUSTOMER_TRC') {
    adjustTrcCostCap(state, TRC_CUSTOMER_COST_CAP_SAVING_M);
  } else if (nextMode === 'CUSTOMER_TRC' && prevMode === 'FULL_WORKS') {
    adjustTrcCostCap(state, -TRC_CUSTOMER_COST_CAP_SAVING_M);
  }
  trc.mode = nextMode;
  trc.supplierTeamId = nextSupplier;
  trc.activeSinceSeason = state.seasonYear;
  trc.pendingMode = null;
  trc.pendingSupplierTeamId = null;
  if (nextMode === 'CUSTOMER_TRC') {
    announceTrcProgram(
      state,
      `TRC Program ${state.seasonYear} · Customer TRC Aktif (Pemasok ${nextSupplier ?? '-'})`,
      `Paket Customer TRC (pemasok ${nextSupplier ?? '-'}) resmi aktif musim ${state.seasonYear}. Gearbox & suspension dibeli jadi: hemat $${TRC_CUSTOMER_COST_CAP_SAVING_M}M Cost Cap + ${TRC_CUSTOMER_EXTRA_RD_SLOTS} slot R&D tambahan, namun performa suspensi terkunci di plafon pemasok.`,
    );
  } else {
    announceTrcProgram(
      state,
      `TRC Program ${state.seasonYear} · Full Works Aktif`,
      `Transisi ke Full Works resmi aktif musim ${state.seasonYear}. Gearbox & suspension kini didesain mandiri tanpa plafon pemasok; beban Cost Cap naik $${TRC_CUSTOMER_COST_CAP_SAVING_M}M dan slot R&D ekstra dicabut.`,
    );
  }
}

// ===== Roster & Progression helpers =====
export function affinityKey(driverDbId: string, engineerId: string): string {
  return `${driverDbId}::${engineerId}`;
}

export function getDriverProgress(state: CareerStateV2, driverDbId: string): DriverProgressEntry {
  if (!state.driverProgression || typeof state.driverProgression !== 'object' || Array.isArray(state.driverProgression)) {
    state.driverProgression = {};
  }
  const db = DRIVERS_DATABASE.find((d) => d.id === driverDbId);
  const num = (value: unknown, fallback: number): number =>
    typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  const raw = state.driverProgression[driverDbId];
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const prog = raw as DriverProgressEntry;
    prog.ovr = num(prog.ovr, db?.ovr ?? 60);
    prog.pace = num(prog.pace, db?.pace ?? 60);
    prog.racecraft = num(prog.racecraft, db?.racecraft ?? 60);
    prog.smoothness = num(prog.smoothness, db?.smoothness ?? 60);
    prog.superLicencePts = num(prog.superLicencePts, db?.superLicencePts ?? 0);
    prog.age = num(prog.age, db?.age ?? 18);
    prog.feederPts = num(prog.feederPts, 0);
    const mutable = prog as unknown as Record<string, unknown>;
    for (const key of ['wetSkill', 'consistency', 'adaptability', 'seasonMorale', 'f2BottomStreak', 'loanStarts', 'potential', 'raceXp']) {
      if (key in mutable && !(typeof mutable[key] === 'number' && Number.isFinite(mutable[key] as number))) {
        delete mutable[key];
      }
    }
    return prog;
  }
  const fallback: DriverProgressEntry = {
    ovr: db?.ovr ?? 60,
    pace: db?.pace ?? 60,
    racecraft: db?.racecraft ?? 60,
    smoothness: db?.smoothness ?? 60,
    superLicencePts: db?.superLicencePts ?? 0,
    age: db?.age ?? 18,
    feederPts: 0,
  };
  state.driverProgression[driverDbId] = fallback;
  return fallback;
}

function normalizeRaceDiscipline(raw: Partial<CareerStateV2>) {
  const penaltyPoints: CareerStateV2['penaltyPoints'] = {};
  for (const [id, rows] of Object.entries(raw.penaltyPoints ?? {})) {
    if (!Array.isArray(rows)) continue;
    penaltyPoints[id] = rows.filter(p => p && Number.isFinite(Date.parse(p.dateIso)) &&
      [1,2,3].includes(p.pts) && typeof p.reason === 'string');
  }
  const absent = raw.unavailableDriver;
  return {
    penaltyPoints,
    activeRaceBan: Object.fromEntries(Object.entries(raw.activeRaceBan ?? {}).filter(([, n]) => n === 1)),
    servingRaceBans: Array.isArray(raw.servingRaceBans)
      ? raw.servingRaceBans.filter(id => typeof id === 'string' && raw.activeRaceBan?.[id] === 1) : [],
    unavailableDriver: absent && absent.round === raw.currentRound && (absent.seat === 0 || absent.seat === 1)
      && typeof absent.reason === 'string' ? absent : null,
    raceReplacements: Object.fromEntries(Object.entries(raw.raceReplacements ?? {}).filter(([, sub]) =>
      sub && typeof sub.driverId === 'string' && typeof sub.reason === 'string'
      && (sub.seat === undefined || sub.seat === 0 || sub.seat === 1))),
  };
}

export function penaltyPointTotal(state: CareerStateV2, id: string) {
  return (state.penaltyPoints[id] ?? []).reduce((sum, p) => sum + p.pts, 0);
}

export function addLicencePenalty(state: CareerStateV2, id: string, pts: 1 | 2 | 3, reason: string) {
  if (!id || state.activeRaceBan[id]) return;
  (state.penaltyPoints[id] ??= []).push({ dateIso: state.currentDateIso, pts, reason });
  const total = penaltyPointTotal(state, id);
  if (total >= 12) state.activeRaceBan[id] = 1;
  const name = DRIVERS_DATABASE.find(d => d.id === id)?.fullName ?? id;
  if (total >= 12 || Object.values(state.activeSeats).includes(id)) {
    addInboxEmail(state, { from: 'FIA', role: 'Stewards', tag: 'FIA',
      subject: `${name} · ${total}/12${total >= 12 ? ' · BAN 1 GP' : ''}`,
      body: `${reason} · +${pts} poin penalti · ${state.currentDateIso}` });
  }
}

export function raceDriverForSeat(state: CareerStateV2, seat: 0 | 1) {
  const id = seat === 0 ? state.activeSeats.car1DriverId : state.activeSeats.car2DriverId;
  return state.raceReplacements[id]?.driverId ?? id;
}

function prepareRaceReplacements(state: CareerStateV2) {
  // A reserve can also earn a ban while deputising. Snapshot only bans due this GP.
  state.servingRaceBans = Object.keys(state.activeRaceBan);
  const { car1DriverId, car2DriverId, reserveDriverId } = state.activeSeats;
  const seats = [car1DriverId, car2DriverId];
  const seed = `absence:${state.playerTeamId}:${state.seasonYear}:${state.currentRound}`;
  const illness = regSeededUnit(seed) < .015 ? Math.floor(regSeededUnit(seed + ':seat') * 2) : -1;
  const eligible = (id: string) => {
    const p = state.driverProgression[id];
    return p && p.age >= 18 && p.superLicencePts >= 40 && !state.activeRaceBan[id] &&
      !state.regen?.retired[id] && !seats.includes(id) && !state.driverLoans.some(l => l.driverId === id) &&
      !Object.values(state.raceReplacements).some(r => r.driverId === id);
  };
  function replace(id: string, seat?: 0 | 1) {
    const ban = !!state.activeRaceBan[id];
    if (!ban && seat !== illness) return;
    const reserve = seat !== undefined && reserveDriverId && eligible(reserveDriverId) ? reserveDriverId : null;
    const replacement = reserve ?? DRIVERS_DATABASE.filter(d => d.tier !== 'F1' && d.id !== reserveDriverId && eligible(d.id))
      .sort((a,b) => Number(b.tier === 'F1_RESERVE') - Number(a.tier === 'F1_RESERVE') ||
        state.driverProgression[b.id].ovr - state.driverProgression[a.id].ovr)[0]?.id;
    if (!replacement) return;
    const reason = ban ? 'Ban FIA' : regSeededUnit(seed + ':medical') < .5 ? 'Sakit' : 'Cedera ringan';
    state.raceReplacements[id] = { driverId: replacement, reason, seat };
    if (seat === undefined) return;
    state.unavailableDriver ??= { seat, round: state.currentRound, reason };
    if (!reserve) recordExpenditure(state, 400_000, 'DRIVER_SALARY', false);
    else state.fp1RookieDriverIdx = null;
    addInboxEmail(state, { from: 'Race Operations', role: 'Sporting Director', tag: 'RACE',
      subject: `R${state.currentRound} · Car #${seat + 1} · ${reason}`,
      body: `${DRIVERS_DATABASE.find(d => d.id === replacement)?.fullName ?? replacement} · ${reserve ? 'Reserve' : 'Darurat · $400k'} · 1 GP` });
  }
  replace(car1DriverId, 0);
  replace(car2DriverId, 1);
  for (const id of Object.keys(state.activeRaceBan)) {
    if (!seats.includes(id) && DRIVERS_DATABASE.some(d => d.id === id && d.tier === 'F1')) replace(id);
  }
}

export function recordCareerGP(state: CareerStateV2, results: CommercialResult[]) {
  // Publish junior results and XP alongside the GP. Round advancement also
  // calls this for legacy callers, with one entry per calendar event.
  simulateFeederRound(state);
  // A direct simulation may skip the calendar's race-weekend arrival.
  chargeRaceFreight(state);
  wearFacility(state, 'pitCrew', 4);
  wearFacility(state, 'hospitality', 2);
  settleCommercialGP(state, results);
  syncCashflow(state);
  const grid = state.commercial?.lastGP?.grid;
  const raced = new Set<string>();
  function reward(id: string | undefined, result: CommercialResult) {
    if (!id || raced.has(id)) return;
    raced.add(id);
    awardRaceXp(state, id, result.dnf || result.dsq ? 0 :
      (results.length - result.position) / Math.max(1, results.length - 1));
  }
  const records = state.allTimeRecords;
  for (const d of results) {
    const id = d.dbId ?? (d.id != null ? grid?.[d.id] : undefined);
    if (id && d.dsq && !raced.has(id)) addLicencePenalty(state, id, 3, 'DSQ');
    reward(id, d);
    if (!d.isPlayer || d.dsq) continue;
    if (d.gridPosition === 1) records.poles++;
    if (d.dnf) continue;
    if (d.position === 1) records.wins++;
    if (d.position >= 1 && d.position <= 3) records.podiums++;
  }
  for (const loan of state.driverLoans) {
    const result = results.find(d => d.teamShort === loan.team);
    if (loan.season !== state.seasonYear || !result) continue;
    const p = getDriverProgress(state, loan.driverId);
    p.loanStarts = (p.loanStarts ?? 0) + 1;
    reward(loan.driverId, result);
  }
  // TASK-21: race weekend menaikkan kelelahan kru pit (double/triple header lebih berat).
  applyPitCrewRaceFatigue(state);
  // TASK-22: reaksi AI Team Principal setelah GP (biaya crash → anggaran R&D, Board Panic, grey-area).
  applyAiTeamPrincipalRaceEnd(state, results);
}

/** Capture display names before regen removes retirees from the database. */
function closeFinancialSeason(state: CareerStateV2): void {
  const cap = getCostCapStatus(state);
  state.capSanction = cap.overCap ? {
    season: state.seasonYear + 1, reductionPct: cap.projectedWtReductionPct, summary: cap.sanctionText,
  } : null;
  if (cap.overCap) {
    if (cap.projectedPenaltyM) recordExpenditure(state, Math.round(cap.projectedPenaltyM * 1_000_000), 'OPERATIONS', false);
    if (cap.projectedPoints) state.teamPoints[state.playerTeamId] -= cap.projectedPoints;
    addInboxEmail(state, { from: 'FIA', role: 'Financial Regulations', tag: 'FIA',
      subject: `Cost Cap · Putusan ${state.seasonYear}`, body: cap.sanctionText });
  }
  // Restore annual baseline before the queued TRC transition applies its delta.
  state.costCapSpentM = 168.4 - getTrcCostCapSavingM(state);
  state.nonCapSpentM = 0;
  state.costCapWarned = state.costCapLowWarned = false;
}

function launchNextSeasonCar(state: CareerStateV2) {
  const season = state.seasonYear;
  const research = normalizePartResearch(state.nextSeasonResearchByPart, state.nextSeasonResearchPts);
  const total = PART_TYPES.reduce((sum, part) => sum + research[part], 0);
  // Consume the final point instead of rounding it back into every future season.
  const carry = total < 1.5 ? 0 : Math.round(Math.round(total) * .5);
  for (const partType of PART_TYPES) {
    // The outgoing designs already include the regulation vote's impact.
    const previous = state.partBlueprints.filter(bp => bp.partType === partType && bp.season < season)
      .sort((a,b) => b.season - a.season || b.specVersion - a.specVersion)[0];
    const retained = total > 0 ? research[partType] * carry / total : 0;
    const gain = research[partType] - retained;
    const perfRating = clampNum(Number(((previous?.perfRating ?? 50) + gain).toFixed(2)), 0, 100);
    const id = `bp_${partType}_${season}_v1`;
    state.partBlueprints.push({ id, partType, season, specVersion: 1, perfRating, createdAtIso: `${season}-01-01` });
    state.fittedSpecs.car1[partType] = id;
    state.fittedSpecs.car2[partType] = id;
    state.warehouseStock[id] = SEASON_START_SPARES;
    research[partType] = retained;
  }
  state.nextSeasonResearchByPart = research;
  state.nextSeasonResearchPts = carry;
}

function checkRookieDuty(state: CareerStateV2, closing: boolean) {
  const [car1, car2] = state.rookieFp1Counts.map(n => Math.max(0, 2 - n));
  const missing = car1 + car2;
  if (!missing) return;
  const fine = missing * 350_000;
  if (closing) {
    recordExpenditure(state, fine, 'OPERATIONS', false);
    adjustBoardConfidence(state, -4 * missing);
  }
  addInboxEmail(state, {
    from: 'FIA', role: 'Race Operations', tag: 'FIA',
    subject: `Rookie FP1 · ${closing ? 'Denda' : 'Pengingat R' + state.currentRound} · ${missing} sesi`,
    body: `Car #1 kurang ${car1} · Car #2 kurang ${car2} · ${closing ? 'Denda' : 'Risiko'} $${fine / 1000}k · Board −${4 * missing}`,
  });
}

export function syncRosterContracts(state: CareerStateV2) {
  const year = state.seasonYear;
  const roster = new Set<string>();
  for (const [slot, id] of Object.entries(state.activeSeats)) {
    if (!id) continue;
    const db = DRIVERS_DATABASE.find(d => d.id === id);
    if (!db) continue;
    roster.add(id);
    const role = slot === 'reserveDriverId' ? 'RESERVE' : 'MAIN';
    state.contracts[id] ??= { role, salaryM: db.salaryM, endYear: Math.max(year, db.contractEndYear) };
    state.contracts[id].role = role;
  }
  const staff = { ...state.carEngineers, ...state.raceEngineers, POWERTRAIN: state.powertrainProgram.headOfPowertrainId };
  for (const [role, id] of Object.entries(staff)) {
    if (!id) continue;
    const db = getCarEngineerById(id) ?? RACE_ENGINEERS_DATABASE.find(e => e.id === id)
      ?? POWERTRAIN_HEADS_DATABASE.find(e => e.id === id);
    if (!db) continue;
    roster.add(id);
    const record = state.staffRecords[id] ??= { teams: [], titles: [] };
    const contract = state.contracts[id] ??= { role, salaryM: record.salaryM ?? db.salaryM,
      endYear: record.contractEndYear ?? year + regHashStr(id) % 3 };
    contract.role = role;
    record.contractEndYear = contract.endYear;
    record.salaryM = contract.salaryM;
  }
  for (const id of Object.keys(state.contracts)) if (!roster.has(id)) delete state.contracts[id];
}

function expireRosterContracts(state: CareerStateV2) {
  const outgoing = new Set(Object.keys(state.contracts).filter(id => state.contracts[id].endYear < state.seasonYear));
  if (!outgoing.size) return;
  const seats = state.activeSeats;
  const free = (id: string) => !outgoing.has(id) && !state.regen?.retired[id] && !state.contracts[id]
    && !state.driverLoans.some(l => l.driverId === id) && !state.gardeningLeaveQueue.some(q => q.engineerId === id);
  const ready = (id: string) => !state.activeRaceBan[id] && state.driverProgression[id]?.age >= 18
    && state.driverProgression[id]?.superLicencePts >= 40;
  if (seats.reserveDriverId && outgoing.has(seats.reserveDriverId)) seats.reserveDriverId = null;
  const candidates = DRIVERS_DATABASE.filter(d => free(d.id) && d.tier !== 'F1' && ready(d.id))
    .sort((a,b) => Number(!!a.currentTeamShort) - Number(!!b.currentTeamShort) || b.ovr - a.ovr);
  for (const slot of ['car1DriverId','car2DriverId'] as const) {
    if (!outgoing.has(seats[slot])) continue;
    const reserve = seats.reserveDriverId;
    const replacement = reserve && ready(reserve) ? reserve : candidates.shift()?.id;
    if (!replacement) {
      state.contracts[seats[slot]].endYear = state.seasonYear;
      outgoing.delete(seats[slot]);
      continue;
    }
    if (replacement === reserve) seats.reserveDriverId = null;
    seats[slot] = replacement;
    state.academyDriverIds = state.academyDriverIds.filter(id => id !== replacement);
  }
  if (!seats.reserveDriverId) seats.reserveDriverId = candidates.shift()?.id ?? null;
  const available = (e: {id:string; currentTeamShort:string|null}) => free(e.id) && !e.currentTeamShort;
  for (const role of Object.keys(state.carEngineers) as CarEngineerRole[]) {
    if (outgoing.has(state.carEngineers[role])) {
      state.carEngineers[role] = CAR_ENGINEERS_DATABASE.find(e => e.role === role && available(e))?.id ?? '';
    }
  }
  for (const slot of ['car1EngineerId','car2EngineerId'] as const) {
    if (outgoing.has(state.raceEngineers[slot])) {
      state.raceEngineers[slot] = RACE_ENGINEERS_DATABASE.find(e => available(e) &&
        !Object.values(state.raceEngineers).includes(e.id))?.id ?? '';
    }
  }
  const pt = state.powertrainProgram;
  if (pt.headOfPowertrainId && outgoing.has(pt.headOfPowertrainId))
    pt.headOfPowertrainId = POWERTRAIN_HEADS_DATABASE.find(available)?.id ?? null;
  for (const id of outgoing) {
    const record = state.staffRecords[id];
    if (record) { delete record.employer; delete record.contractEndYear; }
    delete state.contracts[id];
  }
  syncRosterContracts(state);
  addInboxEmail(state, { from: 'HR', role: 'Contract Desk', tag: 'CONTRACT',
    subject: 'Kontrak berakhir · ' + outgoing.size, body: [...outgoing].map(id => id.replace(/_/g, ' ')).join(' · ') });
}

export function advanceCareerRound(
  state: CareerStateV2,
  champions?: { wdc: string; wcc: string | (() => string) },
  displayName: (d: typeof DRIVERS_DATABASE[number]) => string = d => d.fullName,
  regenRandom: () => number = Math.random,
): void {
  simulateFeederRound(state);
  syncRosterContracts(state);
  for (const id of state.servingRaceBans) {
    delete state.activeRaceBan[id];
    state.penaltyPoints[id] = [];
  }
  state.raceReplacements = {};
  state.unavailableDriver = null;
  if (state.currentRound >= 24) {
    const season = state.seasonYear;
    checkRookieDuty(state, true);
    closeFinancialSeason(state);
    const finalRank = getConstructorRank(state);
    const wcc = typeof champions?.wcc === 'function' ? champions.wcc() :
      state.capSanction?.reductionPct === 25 ? undefined : champions?.wcc;
    const drivers = DRIVERS_DATABASE.map(d => ({
      id: d.id, name: displayName(d), series: d.tier,
      points: state.driverProgression[d.id]?.feederPts ?? 0,
      ovr: state.driverProgression[d.id]?.ovr ?? d.ovr,
    }));
    const book = (state.championshipBook = normalizeChampionshipBook(state.championshipBook, season));
    const feeder = finishFeederSeason(state, displayName);
    const bookWinner = Object.values(book.drivers).sort((a, b) =>
      compareFiaCountback(a.points, a.finishCounts, b.points, b.finishCounts),
    )[0];
    const winner = Object.entries(state.driverPoints).sort((a,b) => b[1] - a[1])[0];
    const seat = winner && Number(winner[0]);
    const lastGP = state.commercial?.lastGP;
    const driverId = bookWinner?.driverId
      ?? (lastGP?.season === season && seat != null ? lastGP.grid[seat] : undefined)
      ?? (seat === 0 ? state.activeSeats.car1DriverId : seat === 1 ? state.activeSeats.car2DriverId : undefined);
    const championId = drivers.find(d => d.name === champions?.wdc)?.id ?? driverId;
    if (championId && (bookWinner || winner)) awardChampionFame(state, championId);
    state.seasonHistory.push({
      season, feeder, teamPoints: { ...state.teamPoints },
      wdc: champions?.wdc ?? drivers.find(d => d.id === driverId)?.name ?? (winner ? `Car #${seat}` : '—'),
      wcc: wcc ?? constructorOrder(state, state.teamPoints)[0] ?? '—',
    });
    const won = state.seasonHistory[state.seasonHistory.length - 1].wcc === state.playerTeamId;
    for (const id of new Set([...Object.values(state.carEngineers), ...Object.values(state.raceEngineers),
      state.powertrainProgram.headOfPowertrainId])) {
      if (!id) continue;
      const record = state.staffRecords[id] ??= { teams: [], titles: [] };
      if (!record.teams.includes(state.playerTeamId)) record.teams.push(state.playerTeamId);
      if (won && !record.titles.includes(season)) record.titles.push(season);
      state.staffMorale[id] = clampNum((state.staffMorale[id] ?? 70) + (won ? 10 : -2), 0, 100);
    }
    // V3-13: snapshot FIA Prize Giving Gala while championship book still holds the closing season.
    capturePaddockGala(state, season);
    state.currentRound = 1;
    state.seasonYear += 1;
    state.puPool = { car1: createDefaultPuPool('car1'), car2: createDefaultPuPool('car2') };
    state.rookieFp1Counts = [0, 0];
    state.fp1RookieProcessedRound = 0;
    state.fp1RookieDriverIdx = null;
    state.pendingGridPenalty = { car1: 0, car2: 0 };
    state.pendingPitLaneStart = { car1: false, car2: false };
    // V3 Fase 1: arsipkan statistik musim ke Career Timeline tiap pembalap & reset klasemen musim baru.
    archiveSeasonInChampionshipBook(book, season, state.seasonYear);
    // TASK-23: aturan hasil Team Principals Vote resmi berlaku musim baru (sebelum poin riset dipotong 50%).
    applyPassedRegulationsAtRollover(state, season);
    settleConcorde(state);
    launchNextSeasonCar(state);
    // V3-13: new-season paddock slate + pending Next-Year Car Launch Concept (after research carry).
    beginPaddockSeason(state, state.seasonYear);
    // TASK-04: transisi paket TRC (Customer TRC ↔ Full Works) hanya berlaku di awal musim.
    applyTrcSeasonRollover(state);
    // TASK-05: transisi program PU, kontrak sewa, pendapatan tim Customer, reset jam dyno.
    applyPowertrainSeasonRollover(state);
    applyRegenRollover(state, regenRandom);
    expireRosterContracts(state);
    syncRosterContracts(state);
    expireSponsorDeals(state);
    state.feederBook = createFeederBook(state.seasonYear);
    // TASK-22: rollover AI Team Principal — Concorde internal, sanksi Cost Cap, riset carry-over, silly season.
    // Dipanggil sebelum `teamPoints` direset agar klasemen akhir musim masih bisa dibaca.
    rolloverAiTeamPrincipals(state, season);
    raiseExitUltimatums(state, season, finalRank);
    for (const { id, name, ovr, series } of drivers) {
      if (state.regen?.retired[id] === state.seasonYear && (series === 'F1' || ovr >= 85)) {
        state.hallOfFameRetirees.push({ id, name, season, ovr });
      }
    }
    state.driverLoans = state.driverLoans.filter(({ driverId, season: loanYear }) => {
      if (state.regen?.retired[driverId] || Object.values(state.activeSeats).includes(driverId)) return false;
      if (loanYear === state.seasonYear) {
        state.academyDriverIds = state.academyDriverIds.filter(id => id !== driverId);
        return true;
      }
      if (!state.academyDriverIds.includes(driverId)) state.academyDriverIds.push(driverId);
      return false;
    });
    state.driverPoints = {};
    for (const team of Object.keys(state.teamPoints)) state.teamPoints[team] = 0;
  } else {
    state.currentRound += 1;
    if (state.currentRound === 12) {
      const due = Object.keys(state.contracts).filter(id => state.contracts[id].endYear <= state.seasonYear);
      if (due.length) addInboxEmail(state, { from: 'HR', role: 'Contract Desk', tag: 'CONTRACT',
        subject: `EXPIRING · ${due.length} kontrak · ${state.seasonYear}`,
        body: due.map(id => id.replace(/_/g, ' ')).join(' · ') + ' — Renew Contract di Drivers / Staff.' });
    }
    runAiMidSeasonSwaps(state);
    if (state.currentRound >= 18) checkRookieDuty(state, false);
    // TASK-05: FIA ADUO dievaluasi paruh musim (ronde 12) — bonus dyno hours untuk PU tertinggal >3%.
    if (state.currentRound === 12) evaluatePowertrainAduo(state);
  }
  state.raceCompletedThisRound = false;
  state.sprintCompletedThisRound = false;
  prepareRaceReplacements(state);
  // TASK-08: cat baru tiap ronde — Bare Carbon bisa dipakai lagi (trust sponsor tetap −2 per pemakaian).
  if (state.weightProgram) {
    state.weightProgram = normalizeWeightProgram(state.weightProgram);
    state.weightProgram.bareCarbonThisRound = { car1: false, car2: false };
  }
  // TASK-09: program grey-area tetap lintas ronde (Heat & inovasi aktif tidak di-reset di sini;
  // rollover musim & deteksi staf dijalankan `ensureGreyAreaState` di greyAreaInnovation.ts).
  state.greyAreaProgram = normalizeGreyAreaProgram(state.greyAreaProgram);
  // V3-13: 1–2 dilema paddock kontekstual tiap ~3 GP (plus safety net launch untuk save lama).
  ensurePaddockEvents(state);
}




