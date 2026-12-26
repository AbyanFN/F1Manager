import { DRIVERS_DATABASE, type DriverDbEntry } from '../data/driversDatabase';
import { getCarEngineerById, type CarEngineerRole } from '../data/engineersDatabase';
import { TEAM_FACILITY_KEYS, TEAMS_DATABASE } from '../data/teamsDatabase';
import { resolveDisplayName } from '../config/namingMode';
import type { CarPerformanceProfile } from '../types';
import { getCircuitTechnicalProfile, type CircuitTechnicalProfile } from './carDevelopment';
import { CALENDAR_2026 } from '../config/calendar2026';
import { getActiveAiPrincipalPolicy } from './aiPrincipalPolicy';
import { GREY_AREA_PACE_JUMP_THRESHOLD_PCT, GREY_AREA_TIER_META } from './greyAreaInnovation';
import {
  AI_PRINCIPAL_ROSTER_2026,
  AI_TEAM_BASE_COST_CAP_SPENT_M,
  AI_TEAM_PERSONA_IDS,
  AI_TEAM_PERSONA_LABELS,
  AI_TEAM_TIER_LABELS,
  TEAM_SHORTS,
  addInboxEmail,
  clampNum,
  concordePrizeUsd,
  ensureAiTeamPrincipals,
  generatePrincipalName,
  principalOvr,
  principalSkillsFor,
  recordExpenditure,
  tallyRegulationVotes,
  getAiTeamCostCapLimitM,
  normalizeAiTeamRosters,
  MAJOR_REGULATION_RESET_INTERVAL,
  PADDOCK_HOSTILE_PCT,
  paddockHostilityPct,
  type AiTeamGreyAreaProgram,
  type AiTeamPrincipalEntry,
  type AiTeamPrincipalPersona,
  type AiTeamPrincipalState,
  type AiTeamTier,
  type CareerStateV2,
  type GreyAreaTier,
  type PartType,
  type RegulationProposal,
  type RegulationVote,
} from './careerState';

/**
 * TASK-22 — AI Team Principal.
 *
 * Otak manajemen off-track seluruh tim AI (10–11 tim). Tiap tim punya Cost Cap internal
 * `$215M`, kas, fasilitas, persona & tier sendiri. Keputusan mingguan (Design/RUSH vs riset ditimbang TP bersama saran engineer,
 * riset carry-over, belanja fasilitas, poaching, Board Panic, grey-area) hanya menulis ke
 * `state.rivalTeamRatings`, `state.aiTeamPrincipals` & Inbox pemain — modul ini TIDAK
 * pernah mengubah roster, kas, fasilitas, `partBlueprints`, atau `greyAreaProgram` pemain.
 */

const PROFILE_KEYS: (keyof CarPerformanceProfile)[] = [
  'lowSpeedCorner',
  'highSpeedDownforce',
  'straightTopSpeed',
  'dirtyAirTolerance',
  'coolingEfficiency',
  'tyrePreservation',
];

/** Part → atribut profil mobil (acuan sama dengan `greyAreaInnovation.ts` TASK-09). */
const PART_ATTR: Record<PartType, keyof CarPerformanceProfile> = {
  FRONT_WING: 'lowSpeedCorner',
  REAR_WING: 'straightTopSpeed',
  UNDERFLOOR: 'highSpeedDownforce',
  SIDEPODS: 'coolingEfficiency',
  CHASSIS: 'dirtyAirTolerance',
  SUSPENSION: 'tyrePreservation',
};

const PART_TYPES_LIST: PartType[] = ['FRONT_WING', 'REAR_WING', 'UNDERFLOOR', 'SIDEPODS', 'CHASSIS', 'SUSPENSION'];

interface AiTierPlan {
  /** Durasi proyek Design (hari, dibulatkan ke kelipatan 7). */
  days: [number, number];
  /** Biaya proyek ($M) — memotong Cost Cap internal & kas. */
  costM: [number, number];
  /** Gain rata-rata profil mobil (%) per proyek Design. */
  gainPct: [number, number];
  /** Biaya repair per mobil DNF/DSQ ($M). */
  crashCostM: number;
  /** Penalti gain R&D per $1M biaya crash (%). */
  crashPenaltyPctPerM: number;
  /** Biaya operasional musiman ($M) yang dibayar dari kas saat rollover. */
  runningCostM: number;
  /** Belanja poaching staf per pendekatan ($M, di luar Cost Cap). */
  poachSpendM: number;
  /** Premi gaji yang diminta kandidat karena bid rival (0–0.10). */
  bidPremium: number;
}

/** Perilaku unik tiap kondisi tim (Contenders / Works / Midfield / Backmarkers). */
const AI_DESIGN_PROFILE: Record<AiTeamTier, AiTierPlan> = {
  TITLE_CONTENDER: {
    days: [14, 21], costM: [9, 13], gainPct: [1.1, 1.8],
    crashCostM: 2.4, crashPenaltyPctPerM: 3.5, runningCostM: 8, poachSpendM: 1.6, bidPremium: 0.10,
  },
  WORKS_RISER: {
    days: [18, 24], costM: [7, 10], gainPct: [0.9, 1.4],
    crashCostM: 2.0, crashPenaltyPctPerM: 4.5, runningCostM: 6, poachSpendM: 1.9, bidPremium: 0.08,
  },
  MIDFIELD: {
    days: [21, 28], costM: [5, 7.5], gainPct: [0.7, 1.1],
    crashCostM: 1.6, crashPenaltyPctPerM: 7, runningCostM: 5, poachSpendM: 0.8, bidPremium: 0.05,
  },
  BACKMARKER: {
    days: [24, 32], costM: [3.5, 5.5], gainPct: [0.5, 0.9],
    crashCostM: 1.2, crashPenaltyPctPerM: 5, runningCostM: 4, poachSpendM: 0.5, bidPremium: 0.03,
  },
};

/** Rata-rata 6 atribut performa mobil tim rival (fallback 1.0). */
function meanCarRating(state: CareerStateV2, teamShort: string): number {
  const profile = state.rivalTeamRatings?.[teamShort];
  if (!profile) return 1;
  let sum = 0;
  for (const key of PROFILE_KEYS) sum += profile[key];
  return sum / PROFILE_KEYS.length;
}

/**
 * Gain grey-area AI (%) sekali terapkan per tier — selalu di atas
 * `GREY_AREA_PACE_JUMP_THRESHOLD_PCT` (2.5%) agar terdeteksi `refreshGreyAreaRivalWatch`
 * dan bisa diprotes pemain lewat `protestSuspiciousRival`.
 */
const AI_GREY_AREA_GAIN_PCT: Record<GreyAreaTier, [number, number]> = {
  LEGAL_LOOPHOLE: [2.6, 3.1],
  GREY_AREA_EXPLOIT: [3.2, 4.0],
  ILLICIT_TRICK: [4.2, 5.2],
};

/** Biaya dasar upgrade fasilitas tim AI ($M, di luar Cost Cap — dibayar dari kas). */
export const AI_FACILITY_UPGRADE_COST_M = 12;
/** Poin riset carry-over → gain pace musim depan (% per poin). */
export const AI_RESEARCH_PACE_PER_PT = 0.025;
/** Riset makin banyak makin kecil tambahannya; gain satu musim mendekati batas ini (%). */
export const AI_RESEARCH_GAIN_MAX_PCT = 4;
/** Batas penalti gain R&D AI (%) dari biaya crash + sanksi Cost Cap internal. */
export const AI_DESIGN_PENALTY_CAP_PCT = 40;

const round2 = (v: number): number => Number(v.toFixed(2));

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

function dayOfYear(dateIso: string): number {
  const [y, m, d] = dateIso.split('-').map(Number);
  const start = Date.UTC(y, 0, 1);
  const cur = Date.UTC(y, (m || 1) - 1, d || 1);
  return Math.round((cur - start) / 86_400_000) + 1;
}

/** Peringkat Konstruktor aktual sebuah tim (1..12) dari `state.teamPoints` (stable sort grid). */
export function teamConstructorRank(state: CareerStateV2, teamShort: string): number {
  const shorts: string[] = state.customTeam ? [...TEAM_SHORTS, state.customTeam.short] : [...TEAM_SHORTS];
  const points = state.teamPoints ?? {};
  const order = [...shorts].sort((a, b) => (points[b] ?? 0) - (points[a] ?? 0));
  const idx = order.indexOf(teamShort);
  return idx < 0 ? shorts.length : idx + 1;
}

/** Terapkan gain pace (%) ke profil mobil rival (clamp 0.85..1.18) — dipantau watch grey-area pemain. */
export function applyAiTeamPaceGain(state: CareerStateV2, teamShort: string, gainPct: number, partType?: PartType): number {
  const profile = state.rivalTeamRatings?.[teamShort];
  if (!profile || !(gainPct > 0)) return 0;
  const primary = partType && PART_ATTR[partType];
  for (const key of PROFILE_KEYS) {
    const share = !primary ? 1 : key === primary ? .7 : .3 / (PROFILE_KEYS.length - 1);
    const mult = 1 + gainPct * share / 100;
    profile[key] = Number(clampNum(profile[key] * mult, 0.85, 1.18).toFixed(4));
  }
  return Number((PROFILE_KEYS.reduce((sum, key) => sum + profile[key], 0) / PROFILE_KEYS.length).toFixed(4));
}
/** V4-14: putusan FIA memangkas seluruh profil mobil satu tim AI (%). */
export function cutAiTeamPace(state: CareerStateV2, teamShort: string, cutPct: number): void {
  const profile = state.rivalTeamRatings?.[teamShort];
  if (!profile || !(cutPct > 0)) return;
  for (const key of PROFILE_KEYS) {
    profile[key] = Number(clampNum(profile[key] * (1 - cutPct / 100), 0.85, 1.18).toFixed(4));
  }
}

/** Denda kas internal tim AI saat grey-area dicabut paksa FIA ($M per tier). */
const AI_GREY_AREA_FINE_M: Record<GreyAreaTier, number> = {
  LEGAL_LOOPHOLE: 1.5,
  GREY_AREA_EXPLOIT: 4,
  ILLICIT_TRICK: 10,
};

/**
 * V4-14: FIA mencabut paksa grey-area aktif sebuah tim AI — gain hilang (minimal 3%), denda kas
 * internal & cooldown 6 seri. `null` bila tim itu memang tidak memakai grey-area.
 */
export function revokeAiGreyArea(
  state: CareerStateV2,
  teamShort: string,
): { program: AiTeamGreyAreaProgram; fineUsd: number; cutPct: number } | null {
  const entry = ensureAiTeamPrincipals(state).teams[teamShort];
  if (!entry?.greyArea) return null;
  const program = entry.greyArea;
  const cutPct = Math.max(3, round2(100 - 100 / (1 + program.gainPct / 100)));
  const fineUsd = Math.min(entry.cashUsd, Math.round(AI_GREY_AREA_FINE_M[program.tier] * 1_000_000));
  cutAiTeamPace(state, teamShort, cutPct);
  entry.cashUsd = Math.max(0, entry.cashUsd - fineUsd);
  entry.greyArea = null;
  entry.greyAreaCooldownRaces = 6;
  entry.lastNote = `FIA mencabut ${program.tier} ${program.partType} · denda $${(fineUsd / 1_000_000).toFixed(1)}M`;
  return { program, fineUsd, cutPct };
}

/** Dynamic Mode Switching: mode mengikuti klasemen aktual, bukan hanya identitas awal tim. */
function dynamicTierFor(entry: AiTeamPrincipalEntry, rank: number): AiTeamTier {
  if (rank <= 4) return 'TITLE_CONTENDER'; // masuk Top 4 → mode Contenders (Design & Rush)
  if (entry.baseTier === 'TITLE_CONTENDER') return 'TITLE_CONTENDER';
  if (entry.baseTier === 'BACKMARKER') return 'BACKMARKER';
  if (rank >= 8) return 'MIDFIELD';
  return entry.baseTier;
}

/** Board Panic: Title Contender yang terlempar dari Top 4 (email Inbox 1× per musim per tim). */
function updateBoardPanic(state: CareerStateV2, entry: AiTeamPrincipalEntry, rank: number): string | null {
  const policy = getActiveAiPrincipalPolicy();
  if (entry.baseTier !== 'TITLE_CONTENDER' || rank <= 4) return null;
  if (state.currentRound < Math.round(policy.boardPanicMinRound)) return null;
  // Klasemen belum berisi poin (pra-musim / awal musim) → belum ada dasar Board Panic.
  const totalPoints = Object.values(state.teamPoints ?? {}).reduce((sum, n) => sum + (n ?? 0), 0);
  if (totalPoints <= 0) return null;
  if (entry.boardPanicWeeks <= 0) entry.boardPanicWeeks = 3;
  if (entry.lastPanicSeason === state.seasonYear) return null;
  entry.lastPanicSeason = state.seasonYear;
  addInboxEmail(state, {
    from: 'Paddock Intel',
    role: 'Team Principal Watch',
    tag: 'RACE',
    subject: `BOARD PANIC · ${entry.teamShort} Terlempar ke P${rank}`,
    body: `${entry.teamShort} (${entry.style}) panik setelah terlempar ke P${rank} klasemen Konstruktor. Mode Board Panic aktif: proyek RUSH, belanja fasilitas & poaching staf di luar Cost Cap, dan ATR dialihkan ke riset musim depan. Waspadai lonjakan pace mereka di beberapa seri berikutnya.`,
  });
  return `AI TP · ${entry.teamShort} BOARD PANIC (P${rank}) · ${entry.style} → RUSH design, poaching staf & ATR riset musim depan`;
}

/** Gain pace mobil musim depan (%) dari poin riset — menurun bertahap (diminishing returns). */
export function aiResearchGainPct(points: number, yieldMult = 1): number {
  const slope = AI_RESEARCH_PACE_PER_PT * getActiveAiPrincipalPolicy().researchPacePerPtScale;
  return yieldMult * AI_RESEARCH_GAIN_MAX_PCT * (1 - Math.exp((-slope * Math.max(0, points)) / AI_RESEARCH_GAIN_MAX_PCT));
}

/** Regulasi baru membuka lahan baru: riset untuk mobil berikutnya lebih berharga. */
function resetResearchBoost(resetRisk: number): number {
  return 1 + 3 * resetRisk;
}

/**
 * Seberapa berhasil konsep mobil baru saat rollover: rata-rata keterampilan teknis bos + engineer,
 * ditambah untung-rugi konsep (deterministik per karier lewat poin musim yang baru selesai).
 */
export function researchConceptYield(state: CareerStateV2, entry: AiTeamPrincipalEntry, closedSeason: number): number {
  const advice = getEngineerAdvice(state, entry.teamShort, 0);
  const skill = advice.reduce((sum, a) => sum + a.skill, entry.principalSkills.technical) / (advice.length + 1);
  const points = Object.values(state.teamPoints ?? {}).join('-');
  // Sebagian nasib konsep melekat selama satu era regulasi: tim yang paham aturan baru bisa naik bertahap.
  const era = state.regulationVoting?.lastMajorResetSeason ?? 0;
  if (entry.conceptFit?.era !== era) {
    entry.conceptFit = { era, fit: round2(seededUnit(`concept-era:${era}:${entry.teamShort}:${points}`) * 2 - 1) };
  }
  const eraFit = entry.conceptFit.fit;
  const luck = seededUnit(`concept:${closedSeason}:${entry.teamShort}:${points}`) * 2 - 1;
  return clampNum(1 + (skill - 84) * 0.02 + eraFit * CONCEPT_ERA_SWING + luck * CONCEPT_SWING, 0.2, 2.4);
}

/** Lebar untung-rugi konsep mobil baru (±). */
const CONCEPT_SWING = 0.7;
/** Lebar kecocokan konsep dengan satu era regulasi (±). */
const CONCEPT_ERA_SWING = 0.9;

/** Porsi rata-rata satu upgrade Design ke 6 atribut mobil (lihat `applyAiTeamPaceGain`). */
const DESIGN_MEAN_SHARE = 1 / PROFILE_KEYS.length;
const DAY_MS = 86_400_000;
const FINAL_ROUND_DATE = CALENDAR_2026[CALENDAR_2026.length - 1].startDate;

interface DevelopmentOption {
  gainPct: number;
  days: number;
  costM: number;
}

export interface DevelopmentPlan {
  action: 'DESIGN' | 'RUSH' | 'RESEARCH' | 'WAIT';
  designs: number;
  researches: number;
  /** Ukuran proyek (kali biaya normal) yang dipilih. */
  size: number;
}

/** Bos bebas memakai sisa anggaran untuk proyek lebih besar; hasilnya naik lebih lambat dari biayanya. */
const PROJECT_SIZES = [1, 1.5, 2] as const;
function sizedOption(o: DevelopmentOption, size: number): DevelopmentOption {
  return size === 1 ? o : { days: o.days, costM: round2(o.costM * size), gainPct: round2(o.gainPct * Math.pow(size, 0.6)) };
}

/** Seberapa berharga mobil musim ini vs musim depan menurut satu orang. */
interface SeasonOutlook {
  now: number;
  next: number;
}

interface PlanContext {
  daysLeft: number;
  budgetM: number;
  resetRisk: number;
}

type DevelopmentOptions = Record<'DESIGN' | 'RUSH' | 'RESEARCH', DevelopmentOption>;

/** Nilai dasar musim ini: selisih poin rapat dan posisi di papan atas membuatnya lebih berharga. */
function seasonStake(closeness: number, front: number): number {
  return 0.25 + 0.55 * closeness + 0.6 * front;
}

/** Salah taksir (log): makin rendah keterampilan makin lebar. Melekat satu musim per orang. */
function misreadLog(seed: string, skill: number): number {
  return (seededUnit(seed) * 2 - 1) * ((100 - skill) / 100) * 3;
}

export interface EngineerAdvice {
  role: CarEngineerRole;
  skill: number;
  outlook: SeasonOutlook;
}

const ADVISOR_LABELS: Record<CarEngineerRole, string> = {
  TECHNICAL_DIRECTOR: 'TD',
  HEAD_OF_AERO: 'Aero',
  CHIEF_DESIGNER: 'Desain',
};

/**
 * Saran 3 Car Engineer tim AI. Mutu taksiran = rating engineer itu sendiri; Head of Aero condong ke
 * upgrade musim ini, Chief Designer ke mobil musim depan. Engineer yang sudah direkrut pemain tidak
 * ikut memberi saran.
 */
export function getEngineerAdvice(state: CareerStateV2, teamShort: string, stake: number): EngineerAdvice[] {
  const ids = TEAMS_DATABASE.find((t) => t.short === teamShort)?.carEngineerIds;
  if (!ids) return [];
  const playerStaff = Object.values(state.carEngineers ?? {});
  const advice: EngineerAdvice[] = [];
  for (const role of ['TECHNICAL_DIRECTOR', 'HEAD_OF_AERO', 'CHIEF_DESIGNER'] as const) {
    const eng = getCarEngineerById(ids[role]);
    if (!eng || playerStaff.includes(eng.id)) continue;
    const r = eng.ratings;
    const skill = clampNum(
      role === 'TECHNICAL_DIRECTOR' ? r.research : role === 'HEAD_OF_AERO' ? r.aero : (r.chassis + r.manufacturing) / 2,
      0,
      99,
    );
    const seed = `eng-plan:${eng.id}:${state.seasonYear}`;
    advice.push({
      role,
      skill,
      outlook: {
        now: stake * (role === 'HEAD_OF_AERO' ? 1.15 : 1) * Math.exp(misreadLog(`${seed}:now`, skill)),
        next: (0.4 + 0.006 * skill) * (role === 'CHIEF_DESIGNER' ? 1.15 : 1) * Math.exp(misreadLog(`${seed}:next`, skill)),
      },
    });
  }
  return advice;
}

/**
 * Pandangan akhir Team Principal: penilaiannya sendiri + saran engineer. `strategy` = seberapa jauh ia
 * menghargai musim depan dan seberapa pandai memilih suara yang layak didengar, `technical` = ketepatan
 * taksirannya, karakter = selera, bukan aturan. `stake` = nilai dasar musim ini.
 */
export function weighPrincipalOutlook(
  entry: AiTeamPrincipalEntry,
  seasonYear: number,
  stake: number,
  advice: readonly EngineerAdvice[],
): SeasonOutlook {
  const { strategy, technical } = entry.principalSkills;
  const seed = `tp-plan:${entry.principalName}:${seasonYear}`;
  const taste = entry.persona === 'DESIGN_AGGRESSOR' ? 1.2 : entry.persona === 'MONEYBALL' ? 0.8 : 1;
  const discernment = strategy / 15;
  let total = 2 * Math.pow(technical / 80, discernment);
  let now = total * (Math.log(stake * taste) + misreadLog(`${seed}:now`, technical));
  let next = total * (Math.log(0.4 + 0.006 * strategy) + misreadLog(`${seed}:next`, technical));
  for (const a of advice) {
    const trust = Math.pow(a.skill / 80, discernment);
    total += trust;
    now += trust * Math.log(a.outlook.now);
    next += trust * Math.log(a.outlook.next);
  }
  return { now: Math.exp(now / total), next: Math.exp(next / total) };
}

/**
 * Susun sisa musim menurut satu pandangan: berapa upgrade untuk musim ini dan berapa riset untuk musim
 * depan, dalam waktu, kas & Cost Cap yang ada. Tidak ada ronde mulai riset yang dipatok.
 */
export function planDevelopment(
  entry: AiTeamPrincipalEntry,
  ctx: PlanContext,
  outlook: SeasonOutlook,
  options: DevelopmentOptions,
): DevelopmentPlan {
  const { now: nowWeight, next: nextWeight } = outlook;
  // Regulasi baru memangkas nilai upgrade mobil lama, sedangkan riset justru untuk mobil baru.
  const designKeep = nextWeight * (1 - ctx.resetRisk);
  const boost = resetResearchBoost(ctx.resetRisk);
  const researchNow = aiResearchGainPct(entry.researchPts, boost);
  const best: DevelopmentPlan & { value: number } = { action: 'WAIT', designs: 0, researches: 0, size: 1, value: 0 };
  for (const size of PROJECT_SIZES) {
    const research = sizedOption(options.RESEARCH, size);
    const pointsEach = Math.max(2, Math.round(research.gainPct * 20));
    for (const action of ['DESIGN', 'RUSH'] as const) {
      const option = sizedOption(options[action], size);
      // Satu minggu jeda antar proyek: selesai dan mulai diproses di tick mingguan yang berbeda.
      const slot = option.days + 7;
      let designValue = 0;
      for (let d = 0; d * option.costM <= ctx.budgetM; d++) {
        if (d > 0) {
          const left = ctx.daysLeft - (d * slot - 7);
          if (left < 0) break;
          designValue += option.gainPct * DESIGN_MEAN_SHARE * ((nowWeight * left) / 270 + designKeep);
        }
        for (let r = 0; d * option.costM + r * research.costM <= ctx.budgetM; r++) {
          if (r > 0 && d * slot + r * (research.days + 7) - 7 > ctx.daysLeft) break;
          const gain = aiResearchGainPct(entry.researchPts + r * pointsEach, boost) - researchNow;
          const value = designValue + gain * nextWeight;
          if (value > best.value + 1e-9) {
            best.value = value;
            best.action = d > 0 ? action : 'RESEARCH';
            best.designs = d;
            best.researches = r;
            best.size = size;
          }
        }
      }
    }
  }
  return { action: best.action, designs: best.designs, researches: best.researches, size: best.size };
}

/** Pilih part dengan demand sirkuit tertinggi; TP dengan skill teknis rendah lebih sering salah pilih. */
function pickAiPartType(profile: CircuitTechnicalProfile, seed: string, technical: number): PartType {
  let best: PartType = PART_TYPES_LIST[0];
  let bestWeight = -1;
  for (const partType of PART_TYPES_LIST) {
    const demand = profile.demand[PART_ATTR[partType]] ?? 0.65;
    const weight = demand + seededUnit(`${seed}:part:${partType}`) * (0.1 + (100 - technical) * 0.0125);
    if (weight > bestWeight) {
      bestWeight = weight;
      best = partType;
    }
  }
  return best;
}

function progressAiDesign(state: CareerStateV2, entry: AiTeamPrincipalEntry, events: string[]): void {
  const policy = getActiveAiPrincipalPolicy();
  const round = state.currentRound;
  if (entry.design) {
    entry.design.daysRemaining = Math.max(0, entry.design.daysRemaining - 7);
    if (entry.design.daysRemaining > 0) return;
    const done = entry.design;
    entry.design = null;
    if (done.mode === 'RESEARCH') {
      const pts = Math.max(2, Math.round(done.paceGainPct * 20));
      entry.researchPts = round2(clampNum(entry.researchPts + pts, 0, 200));
      entry.lastNote = `Riset ${done.partType} selesai (+${pts} poin carry-over musim depan)`;
      events.push(`AI TP · ${entry.teamShort} RESEARCH ${done.partType} selesai (+${pts} pts musim depan)`);
      return;
    }
    const mean = applyAiTeamPaceGain(state, entry.teamShort, done.paceGainPct, done.partType);
    entry.lastNote = `Upgrade ${done.partType} selesai (+${done.paceGainPct.toFixed(2)}% pace · profil ${mean.toFixed(3)})`;
    events.push(`AI TP · ${entry.teamShort} DESIGN ${done.partType} selesai (+${done.paceGainPct.toFixed(2)}% pace)`);
    return;
  }

  const profile = getCircuitTechnicalProfile(round);
  const cfg = AI_DESIGN_PROFILE[entry.tier];
  const seed = `${state.seasonYear}:R${round}:${entry.teamShort}`;
  const shorts: string[] = state.customTeam ? [...TEAM_SHORTS, state.customTeam.short] : [...TEAM_SHORTS];
  const pointsMap = state.teamPoints ?? {};
  const orderedShorts = [...shorts].sort((a, b) => (pointsMap[b] ?? 0) - (pointsMap[a] ?? 0));
  const rankIdx = orderedShorts.indexOf(entry.teamShort);
  const rank = rankIdx < 0 ? shorts.length : rankIdx + 1;
  const totalPoints = orderedShorts.reduce((sum, s) => sum + (pointsMap[s] ?? 0), 0);
  const ownPts = pointsMap[entry.teamShort] ?? 0;
  const gapAhead = rankIdx > 0 ? Math.max(0, (pointsMap[orderedShorts[rankIdx - 1]] ?? 0) - ownPts) : 999;
  const gapBehind = rankIdx >= 0 && rankIdx < orderedShorts.length - 1
    ? Math.max(0, ownPts - (pointsMap[orderedShorts[rankIdx + 1]] ?? 0))
    : 999;
  const nearestGap = Math.min(gapAhead, gapBehind);

  const proposals = state.regulationVoting?.proposals ?? [];
  // Peluang × besar pemangkasan mobil lama oleh regulasi musim depan (0..1).
  let resetRisk = 0;
  for (const p of proposals) {
    if (p.targetSeason !== state.seasonYear + 1 || p.status === 'REJECTED') continue;
    const chance = p.status === 'PASSED' ? 1 : 0.5;
    if (p.kind === 'MAJOR_REG_RESET') resetRisk += chance * (p.value / 100);
    else if (p.kind === 'AERO_FLOOR_CUT' || p.kind === 'THERMAL_STRESS') resetRisk += chance * (p.value / 100) * 0.5;
  }
  // Tahun jadwal reset besar: sebelum voting dibuka, bos berwawasan jauh sudah menduganya.
  const voting = state.regulationVoting;
  if (
    voting &&
    voting.lastCycleSeason !== state.seasonYear &&
    state.seasonYear - voting.lastMajorResetSeason >= MAJOR_REGULATION_RESET_INTERVAL
  ) {
    resetRisk += 0.4 * (entry.principalSkills.strategy / 100);
  }
  const daysLeft = Math.floor(
    (Date.parse(state.seasonYear + FINAL_ROUND_DATE.slice(4)) - Date.parse(state.currentDateIso)) / DAY_MS,
  );
  const { technical, finance } = entry.principalSkills;
  const midCost = (cfg.costM[0] + cfg.costM[1]) / 2;
  const designCostM = cfg.costM[0] + (cfg.costM[1] - cfg.costM[0]) * seededUnit(`${seed}:cost`);
  const inPanic = entry.boardPanicWeeks > 0;
  // Cadangan Cost Cap & kas mengikuti kemampuan finansial TP; saat panik TP lemah berani melewati cap.
  const capReserveM = inPanic ? -policy.capPanicSlackM * (1 - finance / 100) * 4 : policy.capBufferNormalM * (finance / 85);
  const cashReserveM = policy.designCashReserveM * (finance / 85) * (inPanic ? 0.4 : 1);
  const budgetM = Math.min(
    entry.costCapLimitM - entry.costCapSpentM - capReserveM,
    entry.cashUsd / 1_000_000 - cashReserveM,
  );
  const avgTechFac = (entry.facilityLevels.designCentre + entry.facilityLevels.windTunnel) / 2;
  const skillFactor = clampNum(0.82 + 0.08 * (avgTechFac - 1), 0.82, 1.18);
  const draw = cfg.gainPct[0] + (cfg.gainPct[1] - cfg.gainPct[0]) * seededUnit(`${seed}:gain`);
  const penaltyFactor = 1 - clampNum(entry.designGainPenaltyPct, 0, AI_DESIGN_PENALTY_CAP_PCT) / 100;
  const rankNorm = clampNum((rank - 1) / Math.max(1, shorts.length - 1), 0, 1);
  const atrMult = 1 + (rankNorm - 0.5) * policy.atrCatchupSwing;
  const meanRating = meanCarRating(state, entry.teamShort);
  const headroomRatio = clampNum((1.18 - meanRating) / 0.14, 0.15, 1.0);
  const ceilingMult = 1 - policy.diminishingCeilingStrength * (1 - headroomRatio);
  const gainFor = (part: PartType, research: boolean, rushed: boolean): number => {
    const circuitScale = clampNum(0.92 + 0.13 * (profile.demand[PART_ATTR[part]] ?? 0.65), 0.92, 1.05);
    const atrEffect = research ? atrMult : 1 + (atrMult - 1) * 0.35;
    return round2(clampNum(
      draw * policy.designGainScale * skillFactor * circuitScale * penaltyFactor * atrEffect
        * (research ? 1 : ceilingMult) * (rushed ? policy.rushGainEfficiency : 1),
      0.15,
      3.8,
    ));
  };
  const baseDays = cfg.days[0] + (cfg.days[1] - cfg.days[0]) * seededUnit(`${seed}:days`);
  const daysFor = (rushed: boolean): number => Math.max(7, Math.round((rushed ? baseDays * 0.7 : baseDays) / 7) * 7);
  // Belum ada poin (awal musim) = semua masih terbuka.
  const closeness = totalPoints > 0 ? Math.exp(-nearestGap / 60) : 0.6;
  const carRank = shorts.filter((s) => (state.rivalTeamRatings[s] ? meanCarRating(state, s) : 0) > meanRating).length;
  const front = totalPoints > 0 ? 1 - rankNorm : 1 - clampNum(carRank / Math.max(1, shorts.length - 1), 0, 1);
  const stake = seasonStake(closeness, front);
  const advice = getEngineerAdvice(state, entry.teamShort, stake);
  const partSkill = advice.reduce((sum, a) => sum + a.skill, technical) / (advice.length + 1);
  const designPart = pickAiPartType(profile, seed, partSkill);
  const researchPart = PART_TYPES_LIST[Math.floor(seededUnit(`${seed}:part`) * PART_TYPES_LIST.length) % PART_TYPES_LIST.length];
  const options = {
    DESIGN: { gainPct: gainFor(designPart, false, false), days: daysFor(false), costM: round2(designCostM) },
    RUSH: { gainPct: gainFor(designPart, false, true), days: daysFor(true), costM: round2(designCostM * 1.15) },
    RESEARCH: { gainPct: gainFor(researchPart, true, false), days: daysFor(false), costM: round2(midCost * 0.6) },
  };
  const planCtx: PlanContext = { daysLeft, budgetM, resetRisk: clampNum(resetRisk, 0, 0.9) };
  const plan = planDevelopment(entry, planCtx, weighPrincipalOutlook(entry, state.seasonYear, stake, advice), options);
  if (plan.action === 'WAIT') {
    entry.lastNote = budgetM < options.RESEARCH.costM
      ? `Menunggu anggaran · Cost Cap sisa $${(entry.costCapLimitM - entry.costCapSpentM).toFixed(1)}M · kas $${(entry.cashUsd / 1_000_000).toFixed(1)}M`
      : 'Menahan dana · tidak ada proyek yang selesai sebelum musim berakhir';
    return;
  }
  const researchMode = plan.action === 'RESEARCH';
  const rush = plan.action === 'RUSH';
  const partType = researchMode ? researchPart : designPart;
  const { gainPct: paceGainPct, days: totalDays, costM } = sizedOption(options[plan.action], plan.size);
  if (researchMode && round <= 12) entry.earlyResearchGamble = true;
  entry.costCapSpentM = round2(clampNum(entry.costCapSpentM + costM, 0, 400));
  entry.cashUsd = Math.max(0, entry.cashUsd - Math.round(costM * 1_000_000));
  entry.design = {
    partType,
    mode: researchMode ? 'RESEARCH' : 'DESIGN',
    daysRemaining: totalDays,
    totalDays,
    costM,
    paceGainPct,
    startedSeason: state.seasonYear,
    startedRound: round,
  };
  const adviceText = advice
    .map((a) => {
      const own = planDevelopment(entry, planCtx, a.outlook, options).action;
      return `${ADVISOR_LABELS[a.role]}: ${own === 'RESEARCH' ? 'riset' : own === 'WAIT' ? 'tunggu' : 'upgrade'}`;
    })
    .join(', ');
  entry.lastNote = `${researchMode ? 'Riset' : 'Design'} ${partType} dimulai · ${totalDays} hari · $${costM.toFixed(1)}M${
    rush ? ' · RUSH' : ''
  }${plan.size > 1 ? ` · proyek besar x${plan.size}` : ''}${researchMode ? ' · ATR musim depan' : ''} · rencana ${plan.designs} upgrade / ${plan.researches} riset${
    adviceText ? ` · saran ${adviceText}` : ''
  }`;
  events.push(`AI TP · ${entry.teamShort} ${entry.lastNote}`);
}

/** Works / Risers (dan tim kaya / Board Panic) belanja fasilitas mahal di luar Cost Cap. */
function maybeInvestFacility(state: CareerStateV2, entry: AiTeamPrincipalEntry, events: string[]): void {
  const policy = getActiveAiPrincipalPolicy();
  const isBuilder = entry.persona === 'FACILITY_BUILDER';
  const richOrPanic = entry.boardPanicWeeks > 0 || entry.cashUsd >= (policy.facilityCashReserveM + 25) * 1_000_000;
  if (!isBuilder && !richOrPanic) return;
  const seed = `ai-fac:${state.seasonYear}:${entry.teamShort}:${state.currentRound}`;
  const prob = isBuilder ? policy.facilityInvestProbBuilder : policy.facilityInvestProbOther;
  if (seededUnit(seed) > prob) return;
  const order = [...TEAM_FACILITY_KEYS];
  const key = order[Math.floor(seededUnit(`${seed}:key`) * order.length) % order.length];
  const lvl = entry.facilityLevels[key];
  if (lvl >= 5) return;
  const costM = AI_FACILITY_UPGRADE_COST_M + (lvl - 1) * 4;
  if (entry.cashUsd < (costM + policy.facilityCashReserveM) * 1_000_000) return;
  entry.cashUsd = Math.max(0, entry.cashUsd - Math.round(costM * 1_000_000));
  entry.facilityLevels[key] = lvl + 1;
  entry.lastNote = `Fasilitas ${key} naik ke Lvl ${lvl + 1} ($${costM}M di luar Cost Cap)`;
  events.push(`AI TP · ${entry.teamShort} ${entry.lastNote}`);
}

import { submitStaffBid } from './staffMarket';

/** Reserve the buyout once, pending the player's decision. */
function maybePoachStaff(
  state: CareerStateV2,
  entry: AiTeamPrincipalEntry,
  dateIso: string,
  events: string[],
): void {
  const policy = getActiveAiPrincipalPolicy();
  if (entry.persona !== 'FACILITY_BUILDER' && entry.boardPanicWeeks <= 0) return;
  const seed = `ai-poach:${state.seasonYear}:${dateIso}:${entry.teamShort}`;
  if (seededUnit(seed) > policy.poachStaffProb) return;
  const spendM = AI_DESIGN_PROFILE[entry.tier].poachSpendM;
  if (entry.cashUsd < (spendM + policy.poachCashReserveM) * 1_000_000) return;
  const staffPool = [
    state.carEngineers.TECHNICAL_DIRECTOR,
    state.carEngineers.HEAD_OF_AERO,
    state.carEngineers.CHIEF_DESIGNER,
    state.raceEngineers.car1EngineerId,
    state.raceEngineers.car2EngineerId,
  ].filter((id, i, arr) => Boolean(id) && arr.indexOf(id) === i);
  if (staffPool.length === 0) return;
  const targetId = staffPool[Math.floor(seededUnit(`${seed}:who`) * staffPool.length) % staffPool.length];
  entry.lastNote = `Poaching staf ${targetId} ($${spendM.toFixed(1)}M di luar Cost Cap)`;
  if (entry.poachTargetIds.length < 2 && !entry.poachTargetIds.includes(targetId)) {
    if (!submitStaffBid(state, entry.teamShort, targetId, Math.round(spendM * 1_000_000))) return;
    entry.poachTargetIds = [...entry.poachTargetIds, targetId];
    events.push(`AI TP · ${entry.teamShort} POACH ALERT · ${targetId} ($${spendM.toFixed(1)}M)`);
  }
}

/** Silly Season: bursa pembalap paruh kedua musim (2 target per tim, di-refresh tiap 3 ronde). */
function refreshBidTargets(state: CareerStateV2, entry: AiTeamPrincipalEntry): void {
  if (state.currentRound < 9 || entry.cashUsd < 12_000_000) {
    entry.bidTargetIds = [];
    return;
  }
  const period = Math.floor((state.currentRound - 1) / 3);
  const seed = `ai-bids:${state.seasonYear}:${entry.teamShort}:${period}`;
  const retired = state.regen?.retired ?? {};
  const protectedIds = new Set<string>([
    state.activeSeats.car1DriverId,
    state.activeSeats.car2DriverId,
    ...(state.activeSeats.reserveDriverId ? [state.activeSeats.reserveDriverId] : []),
    ...state.academyDriverIds,
  ]);
  const cheap = entry.persona === 'MONEYBALL';
  const prestige = entry.tier === 'TITLE_CONTENDER' || entry.tier === 'WORKS_RISER';
  const scored = DRIVERS_DATABASE
    .filter((d) => d.tier === 'F1' && !retired[d.id] && !protectedIds.has(d.id))
    .map((d) => {
      const salaryM = d.salaryM || 0.5;
      const ovr = d.ovr ?? 70;
      const potential = d.potential ?? ovr;
      const base = cheap
        ? ovr * 0.5 - salaryM * 16 + (d.age <= 27 ? 4 : 0)
        : prestige
          ? ovr + potential * 0.15 - (d.age > 33 ? 6 : 0)
          : ovr + salaryM * 2.5;
      return { id: d.id, weight: base + seededUnit(`${seed}:${d.id}`) * 7 };
    })
    .sort((a, b) => b.weight - a.weight);
  entry.bidTargetIds = scored.slice(0, 2).map((s) => s.id);
}
/**
 * Grey-area part AI saat terdesak. Gain langsung menaikkan `state.rivalTeamRatings[short]`
 * (bukan pace internal) supaya kontrak deteksi protes pemain TASK-09 bekerja:
 * `refreshGreyAreaRivalWatch` melihat lonjakan ≥ `GREY_AREA_PACE_JUMP_THRESHOLD_PCT`.
 */
function maybeStartAiGreyArea(
  state: CareerStateV2,
  entry: AiTeamPrincipalEntry,
  rank: number,
  events: string[],
): void {
  if (entry.greyArea || entry.greyAreaCooldownRaces > 0) return;
  const round = state.currentRound;
  if (round < 5) return;
  const policy = getActiveAiPrincipalPolicy();
  const desperate =
    (entry.tier === 'BACKMARKER' && rank >= 9) ||
    (entry.tier === 'MIDFIELD' && rank >= 8) ||
    (entry.tier === 'WORKS_RISER' && rank >= 8 && round >= 8) ||
    entry.boardPanicWeeks > 0;
  if (!desperate) return;
  const minCashUsd = (4 + policy.greyAreaMinCashM) * 1_000_000;
  if (entry.cashUsd < minCashUsd && !(entry.boardPanicWeeks > 0 && entry.cashUsd >= 5_000_000)) return;
  const greyCapSlack = entry.boardPanicWeeks > 0 && entry.persona === 'DESIGN_AGGRESSOR' ? policy.capPanicSlackM : 0;
  if (entry.costCapLimitM - entry.costCapSpentM + greyCapSlack < 4) return;
  const seed = `ai-grey:${state.seasonYear}:R${round}:${entry.teamShort}`;
  const chance = clampNum(
    policy.greyAreaBaseChance + (entry.boardPanicWeeks > 0 ? policy.greyAreaPanicBonus : 0),
    0.02,
    0.65,
  );
  if (seededUnit(seed) > chance) return;
  const roll = seededUnit(`${seed}:tier`);
  let tier: GreyAreaTier = 'LEGAL_LOOPHOLE';
  if (entry.tier === 'BACKMARKER') tier = roll < 0.7 ? 'LEGAL_LOOPHOLE' : 'GREY_AREA_EXPLOIT';
  else if (entry.tier === 'MIDFIELD') tier = roll < 0.55 ? 'GREY_AREA_EXPLOIT' : 'LEGAL_LOOPHOLE';
  else tier = roll < 0.6 ? 'GREY_AREA_EXPLOIT' : roll < 0.94 ? 'LEGAL_LOOPHOLE' : 'ILLICIT_TRICK';
  const profile = getCircuitTechnicalProfile(round);
  const partType = PART_TYPES_LIST[Math.floor(seededUnit(`${seed}:part`) * PART_TYPES_LIST.length) % PART_TYPES_LIST.length];
  const demand = profile.demand[PART_ATTR[partType]] ?? 0.65;
  const circuitScale = clampNum(0.92 + 0.13 * demand, 0.92, 1.05);
  const range = AI_GREY_AREA_GAIN_PCT[tier];
  const floor = GREY_AREA_PACE_JUMP_THRESHOLD_PCT + 0.15;
  const gainPct = round2(
    clampNum((range[0] + (range[1] - range[0]) * seededUnit(`${seed}:gain`)) * circuitScale, floor, range[1] * 1.06),
  );
  const applied = applyAiTeamPaceGain(state, entry.teamShort, gainPct);
  const meta = GREY_AREA_TIER_META[tier];
  entry.greyArea = {
    tier,
    partType,
    gainPct,
    racesLeft: 4 + Math.round(seededUnit(`${seed}:life`) * 2),
    startedSeason: state.seasonYear,
    startedRound: round,
  };
  entry.costCapSpentM = round2(clampNum(entry.costCapSpentM + 4, 0, 400));
  entry.cashUsd = Math.max(0, entry.cashUsd - 4_000_000);
  entry.lastNote = `Grey-area ${meta.shortLabel} · ${partType} · +${gainPct.toFixed(2)}% pace (profil ${applied.toFixed(3)})`;
  events.push(`AI TP · ${entry.teamShort} terdesak → ${meta.shortLabel} ${partType} (+${gainPct.toFixed(2)}% pace)`);
  addInboxEmail(state, {
    from: 'Paddock Intel',
    role: 'Technical Rumor',
    tag: 'RACE',
    subject: `Paddock Rumor · ${entry.teamShort} bawa paket baru mendadak`,
    body: `Data GPS menunjukkan lonjakan pace ${entry.teamShort} (+${gainPct.toFixed(2)}% profil mobil) setelah ${meta.shortLabel} pada ${partType}. Pantau rival mencurigakan di Cars → Grey Area lalu ajukan Protes Rival ($500k) bila lonjakan terkonfirmasi ≥ ${GREY_AREA_PACE_JUMP_THRESHOLD_PCT}%.`,
  });
}

/**
 * Tick harian AI Team Principal (dipanggil `careerClock.advanceOneDay`):
 * - tanggal 1 Mar–Des: cicilan Concorde internal (10×, acuan TASK-16);
 * - tiap 7 hari kalender: keputusan mingguan per tim AI (idempoten via `lastWeeklyIso`).
 */
export function advanceAiTeamPrincipals(state: CareerStateV2, dateIso: string, shutdown = false): string[] {
  const ai = ensureAiTeamPrincipals(state);
  const events: string[] = [];
  const entries = Object.values(ai.teams);
  if (entries.length === 0) return events;

  const dayOfMonth = dateIso.slice(8, 10);
  const month = dateIso.slice(5, 7);
  if (dayOfMonth === '01' && month >= '03' && month <= '12') {
    for (const entry of entries) {
      const rank = teamConstructorRank(state, entry.teamShort);
      const installment = Math.round(concordePrizeUsd(rank) / 10);
      entry.cashUsd = Math.round(clampNum(entry.cashUsd + installment, 0, 900_000_000));
    }
  }
  if (dayOfYear(dateIso) % 7 !== 0) return events;

  for (const entry of entries) {
    if (entry.lastWeeklyIso === dateIso) continue;
    entry.lastWeeklyIso = dateIso;
    const rank = teamConstructorRank(state, entry.teamShort);
    const tierBefore = entry.tier;
    entry.tier = dynamicTierFor(entry, rank);
    if (tierBefore !== entry.tier) {
      events.push(`AI TP · ${entry.teamShort} mode ${AI_TEAM_TIER_LABELS[tierBefore]} → ${AI_TEAM_TIER_LABELS[entry.tier]}`);
    }
    if (entry.boardPanicWeeks > 0) entry.boardPanicWeeks -= 1;
    const panic = updateBoardPanic(state, entry, rank);
    if (panic) events.push(panic);
    if (!shutdown) {
      progressAiDesign(state, entry, events);
      maybeInvestFacility(state, entry, events);
      maybePoachStaff(state, entry, dateIso, events);
    }
    refreshBidTargets(state, entry);
  }
  ai.seasonYear = state.seasonYear;
  ai.lastNote = `Tick ${dateIso} · ${entries.length} tim AI`;
  return events;
}
/** Bentuk minimal hasil GP yang dibutuhkan modul AI (struktur `CommercialResult`). */
interface AiPowerUnit {
  season: number;
  round: number;
  remainingPct: number;
  unit: number;
  penalty: number;
}

// Rebuildable cache on each principal. A save only needs the season, team and round.
// The physics engine uses 100 for a fresh unit.
export function aiPowerUnit(state: CareerStateV2, team: string, round = state.currentRound): AiPowerUnit {
  const entry = state.aiTeamPrincipals.teams[team] as (AiTeamPrincipalEntry & { pu?: AiPowerUnit }) | undefined;
  const season = state.seasonYear;
  if (entry?.pu?.season === season && entry.pu.round === round) return entry.pu;
  const pu = { season, round, remainingPct: 100, unit: 1, penalty: 0 };
  if (!entry) return pu;
  const seed = `${season}:${team}:pu`;
  const wear = 9 + seededUnit(seed) * 10;
  for (let r = 2; r <= round; r++) {
    pu.penalty = 0;
    pu.remainingPct -= wear * (.9 + .2 * seededUnit(`${seed}:${r}`));
    if (pu.remainingPct < 30) {
      pu.remainingPct = 100;
      pu.unit++;
      if (r > 12 && pu.unit > 4) pu.penalty = pu.unit === 5 ? 10 : 5;
    }
  }
  pu.remainingPct = round2(pu.remainingPct);
  Object.defineProperty(entry, 'pu', { value: pu, configurable: true });
  return pu;
}

export function applyAiPuGridDrops(state: CareerStateV2, order: readonly number[], cars: readonly { teamShort: string; isPlayer: boolean }[]) {
  const grid = [...order];
  // Only one car takes an extra unit per team event, alternating between seats.
  for (const team of Object.keys(state.aiTeamPrincipals.teams)) {
    const pu = aiPowerUnit(state, team);
    if (!pu.penalty) continue;
    const pair = cars.map((car,i) => car.teamShort === team && !car.isPlayer ? i : -1).filter(i => i >= 0);
    if (!pair.length) continue;
    const id = pair[(pu.unit - 5) % pair.length];
    const start = grid.indexOf(id);
    if (start < 0) continue;
    grid.splice(start, 1);
    grid.splice(start + pu.penalty, 0, id);
  }
  return grid;
}

export interface AiRaceResultLite {
  teamShort: string;
  dnf?: boolean;
  dsq?: boolean;
}

/**
 * Reaksi AI Team Principal setelah GP (dipanggil `careerState.recordCareerGP`):
 * biaya crash/DSQ memotong anggaran R&D, Board Panic dicek dari klasemen, program
 * grey-area berjalan & bisa dimulai saat terdesak. Idempoten per `<season>-R<round>`.
 */
export function applyAiTeamPrincipalRaceEnd(state: CareerStateV2, results: AiRaceResultLite[]): string[] {
  const ai = ensureAiTeamPrincipals(state);
  const events: string[] = [];
  const key = `${state.seasonYear}-R${state.currentRound}`;
  for (const entry of Object.values(ai.teams)) {
    if (entry.lastRaceKey === key) continue;
    entry.lastRaceKey = key;
    const next = aiPowerUnit(state, entry.teamShort, state.currentRound + 1);
    if (next.penalty && next.round <= 24) {
      const note = `${entry.teamShort} · PU #${next.unit} · +${next.penalty} grid R${next.round}`;
      events.push(note);
      addInboxEmail(state, { from: 'FIA', role: 'Race Control', tag: 'FIA', subject: note, body: note });
    }
    const dnfCount = results.filter((r) => r.teamShort === entry.teamShort && (r.dnf === true || r.dsq === true)).length;
    if (dnfCount > 0) {
      const cfg = AI_DESIGN_PROFILE[entry.tier];
      const costM = round2(dnfCount * cfg.crashCostM);
      entry.crashCostM = round2(clampNum(entry.crashCostM + costM, 0, 200));
      entry.cashUsd = Math.max(0, entry.cashUsd - Math.round(costM * 1_000_000));
      entry.designGainPenaltyPct = round2(
        clampNum(entry.designGainPenaltyPct + costM * cfg.crashPenaltyPctPerM, 0, AI_DESIGN_PENALTY_CAP_PCT),
      );
      entry.lastNote = `Crash ${dnfCount} mobil · biaya $${costM.toFixed(1)}M → anggaran R&D −${entry.designGainPenaltyPct.toFixed(0)}%`;
      events.push(`AI TP · ${entry.teamShort} ${entry.lastNote}`);
    }
    if (entry.greyArea) {
      entry.greyArea.racesLeft = Math.max(0, entry.greyArea.racesLeft - 1);
      if (entry.greyArea.racesLeft === 0) {
        entry.greyArea = null;
        entry.greyAreaCooldownRaces = 6;
      }
    } else if (entry.greyAreaCooldownRaces > 0) {
      entry.greyAreaCooldownRaces -= 1;
    }
    const rank = teamConstructorRank(state, entry.teamShort);
    const panic = updateBoardPanic(state, entry, rank);
    if (panic) events.push(panic);
    maybeStartAiGreyArea(state, entry, rank, events);
  }
  return events;
}

/** V3-12: alasan sebuah kursi AI berganti pembalap di akhir musim. */
type AiSeatExit = 'RETIRE' | 'CONTRACT' | 'FORM' | 'SOLD' | 'DEMOTED';
type AiTransferKind = 'STAR' | 'PROMO' | 'ACADEMY' | 'FREE_AGENT';

interface AiSillyMove {
  teamShort: string;
  inId: string;
  origin: string;
  outId: string;
  exit: AiSeatExit;
  kind: AiTransferKind;
}

interface AiSeatVacancy {
  teamShort: string;
  seat: 0 | 1;
  outId: string;
  exit: AiSeatExit;
  depth: number;
}

function aiDriverDb(id: string): DriverDbEntry | undefined {
  return DRIVERS_DATABASE.find((d) => d.id === id);
}

/** Kode timing 3 huruf; driver yang sudah pensiun (keluar DB) diambil dari slug id. */
function aiDriverCode(id: string): string {
  const db = aiDriverDb(id);
  if (db) return db.code;
  const tail = id.split('_').filter(Boolean).pop() ?? id;
  return tail.replace(/[^a-z0-9]/gi, '').slice(0, 3).toUpperCase().padEnd(3, 'X');
}

function aiSeasonRow(state: CareerStateV2, id: string, season: number) {
  return state.championshipBook?.career?.[id]?.seasons?.find((s) => s.season === season && s.series === 'F1');
}

/** Ekspektasi finis rata-rata pembalap berdasarkan tier tim (posisi 1..24). */
function aiExpectedFinish(tier: AiTeamTier | undefined): number {
  if (tier === 'TITLE_CONTENDER') return 4;
  if (tier === 'WORKS_RISER') return 7;
  if (tier === 'MIDFIELD') return 10;
  if (tier === 'BACKMARKER') return 14;
  return 11;
}

/** Akademi pembalap -> short tim induk (promosi juara F2 ke akademi induknya). */
function aiAcademyParent(db: DriverDbEntry | undefined): string | null {
  const a = db?.academy?.toLowerCase() ?? '';
  if (!a) return null;
  if (a.includes('red bull')) return 'RBR';
  if (a.includes('ferrari')) return 'FER';
  if (a.includes('mercedes')) return 'MER';
  if (a.includes('mclaren')) return 'MCL';
  if (a.includes('aston')) return 'AST';
  if (a.includes('williams')) return 'WIL';
  if (a.includes('alpine')) return 'ALP';
  if (a.includes('haas')) return 'HAA';
  if (a.includes('audi') || a.includes('sauber')) return 'AUD';
  if (a.includes('cadillac')) return 'CAD';
  return null;
}

/** Juara FIA F2 musim yang baru ditutup dari arsip `championshipBook.career`. */
function aiF2Champion(state: CareerStateV2, closedSeason: number): string | null {
  const career = state.championshipBook?.career ?? {};
  for (const id of Object.keys(career).sort()) {
    const row = career[id]?.seasons?.find((s) => s.season === closedSeason && s.series === 'F2');
    if (row && (row.champion === true || row.position === 1)) return id;
  }
  return null;
}

/** Update kontrak & tim pembalap AI di `DRIVERS_DATABASE` + mirror `state.regen.drivers`. */
function aiSetDriverSeat(
  state: CareerStateV2,
  id: string,
  teamShort: string | null,
  endYear: number,
  salaryM?: number,
) {
  const apply = (d: DriverDbEntry) => {
    if (teamShort) {
      d.tier = 'F1';
      d.currentTeamShort = teamShort;
      d.currentSeries = `F1 · ${teamShort}`;
    } else {
      d.currentTeamShort = null;
      d.currentSeries = 'Free Agent';
      d.tier = 'F1';
    }
    d.contractEndYear = endYear;
    if (salaryM != null) d.salaryM = Number(salaryM.toFixed(2));
    d.buyoutM = Number(Math.max(0, (salaryM ?? d.salaryM) * (teamShort ? 1.5 : 0)).toFixed(2));
  };
  const seen = new Set<DriverDbEntry>();
  const db = aiDriverDb(id);
  if (db) {
    apply(db);
    seen.add(db);
  }
  for (const d of state.regen?.drivers ?? []) {
    if (d.id === id && !seen.has(d)) {
      apply(d);
      seen.add(d);
    }
  }
}

/**
 * V3-12: True AI-to-AI Silly Season. Kursi AI yang pembalapnya pensiun, kontraknya habis,
 * atau performanya jauh di bawah ekspektasi tim diisi pembalap baru secara nyata:
 * Contender membajak bintang non-contender (STAR), juara F2 promosi ke tim papan bawah /
 * akademi induknya (PROMO/ACADEMY), sisanya Free Agent / F1 Reserve. Pembalap lama
 * dilepas ke Free Agent. Minimal 1 kursi berganti tiap rollover.
 */
function runAiSillySeason(
  state: CareerStateV2,
  ai: AiTeamPrincipalState,
  closedSeason: number,
  events: string[],
): AiSillyMove[] {
  if (!state.aiTeamRosters) state.aiTeamRosters = {};
  const rosters = state.aiTeamRosters;
  for (const team of TEAMS_DATABASE) {
    if (!Array.isArray(rosters[team.short])) rosters[team.short] = [team.driverIds[0], team.driverIds[1]];
  }
  const isPlayerDbTeam = TEAMS_DATABASE.some((t) => t.short === state.playerTeamId);
  if (isPlayerDbTeam) {
    rosters[state.playerTeamId] = [state.activeSeats.car1DriverId, state.activeSeats.car2DriverId];
  }
  const protectedIds = new Set<string>([
    state.activeSeats.car1DriverId,
    state.activeSeats.car2DriverId,
    state.activeSeats.reserveDriverId ?? '',
    ...(state.academyDriverIds ?? []),
    ...Object.values(state.raceReplacements ?? {}).map((r) => r.driverId),
    ...(isPlayerDbTeam ? rosters[state.playerTeamId] : []),
  ].filter(Boolean));
  const aiTeams = TEAMS_DATABASE.filter((t) => t.short !== state.playerTeamId && Boolean(ai.teams?.[t.short]));
  const seated = new Set<string>();
  for (const team of aiTeams) {
    for (const id of rosters[team.short] ?? []) if (id) seated.add(id);
  }

  const queue: AiSeatVacancy[] = [];
  for (const team of aiTeams) {
    const pair = rosters[team.short];
    if (!Array.isArray(pair)) continue;
    for (const seat of [0, 1] as const) {
      const id = pair[seat];
      if (!id) {
        queue.push({ teamShort: team.short, seat, outId: '', exit: 'CONTRACT', depth: 0 });
        continue;
      }
      const db = aiDriverDb(id);
      const retired = Boolean(state.regen?.retired?.[id]) || !db;
      if (retired) {
        pair[seat] = '';
        seated.delete(id);
        queue.push({ teamShort: team.short, seat, outId: id, exit: 'RETIRE', depth: 0 });
        continue;
      }
      if (db.contractEndYear < state.seasonYear) {
        pair[seat] = '';
        seated.delete(id);
        queue.push({ teamShort: team.short, seat, outId: id, exit: 'CONTRACT', depth: 0 });
        continue;
      }
      const mateId = pair[seat === 0 ? 1 : 0];
      const entry = ai.teams[team.short];
      const row = aiSeasonRow(state, id, closedSeason);
      const mateRow = mateId ? aiSeasonRow(state, mateId, closedSeason) : undefined;
      const expected = aiExpectedFinish(entry?.baseTier ?? entry?.tier);
      const farBelow = row !== undefined && row.position > expected + 6;
      const collapsed = row !== undefined && mateRow !== undefined && (mateRow.points > 0
        ? row.points <= mateRow.points * 0.4
        : row.points === 0 && row.position > mateRow.position + 4);
      if (farBelow && collapsed) {
        pair[seat] = '';
        seated.delete(id);
        queue.push({ teamShort: team.short, seat, outId: id, exit: 'FORM', depth: 0 });
      }
    }
  }

  // Fallback: minimal 1 kursi AI tersentuh tiap rollover (pembalap paling jauh di bawah ekspektasi).
  if (!queue.length && aiTeams.length) {
    let worst: { teamShort: string; seat: 0 | 1; outId: string; score: number } | null = null;
    for (const team of aiTeams) {
      const pair = rosters[team.short];
      if (!Array.isArray(pair)) continue;
      const entry = ai.teams[team.short];
      const expected = aiExpectedFinish(entry?.baseTier ?? entry?.tier);
      for (const seat of [0, 1] as const) {
        const id = pair[seat];
        if (!id || !aiDriverDb(id)) continue;
        const row = aiSeasonRow(state, id, closedSeason);
        const score = ((row?.position ?? 24) - expected) * 10 - (row?.points ?? 0)
          + (hashStr(`${closedSeason}:${team.short}:${seat}`) % 7) * 0.01;
        if (!worst || score > worst.score) worst = { teamShort: team.short, seat, outId: id, score };
      }
    }
    if (worst) {
      rosters[worst.teamShort][worst.seat] = '';
      seated.delete(worst.outId);
      queue.push({ teamShort: worst.teamShort, seat: worst.seat, outId: worst.outId, exit: 'FORM', depth: 0 });
    }
  }

  const moves: AiSillyMove[] = [];
  const releasedIds = new Set<string>();
  const maxMoves = 12;
  const releaseUnseated = (id: string) => {
    if (!id || protectedIds.has(id) || seated.has(id)) return;
    const db = aiDriverDb(id);
    if (!db || state.regen?.retired?.[id]) return;
    aiSetDriverSeat(state, id, null, state.seasonYear);
    releasedIds.add(id);
  };

  for (let qi = 0; qi < queue.length && moves.length < maxMoves; qi++) {
    const vac = queue[qi];
    const pair = rosters[vac.teamShort];
    if (!pair) continue;
    if (pair[vac.seat] && pair[vac.seat] !== vac.outId) continue;
    const tier = ai.teams[vac.teamShort]?.baseTier ?? ai.teams[vac.teamShort]?.tier;
    const outDbBefore = vac.outId ? aiDriverDb(vac.outId) : undefined;
    const outEndYear = Math.max(state.seasonYear + 1, outDbBefore?.contractEndYear ?? 0);
    const outSalary = outDbBefore?.salaryM;
    releaseUnseated(vac.outId);

    let pick: { id: string; origin: string; kind: AiTransferKind } | null = null;

    // Contender membajak bintang (ovr >= ambang policy, usia <= 34) dari tim non-contender.
    const starOvrMin = Math.round(getActiveAiPrincipalPolicy().sillyStarOvrMin);
    if (tier === 'TITLE_CONTENDER' && vac.depth === 0) {
      const stars: Array<{ db: DriverDbEntry; teamShort: string; seat: 0 | 1 }> = [];
      for (const other of aiTeams) {
        if (other.short === vac.teamShort) continue;
        if (ai.teams[other.short]?.baseTier === 'TITLE_CONTENDER') continue;
        const op = rosters[other.short];
        if (!Array.isArray(op)) continue;
        for (const s of [0, 1] as const) {
          const id = op[s];
          if (!id || protectedIds.has(id) || id === vac.outId) continue;
          const db = aiDriverDb(id);
          if (!db || db.ovr < starOvrMin || db.age > 34) continue;
          stars.push({ db, teamShort: other.short, seat: s });
        }
      }
      stars.sort((a, b) => b.db.ovr - a.db.ovr || a.db.age - b.db.age || a.db.id.localeCompare(b.db.id));
      const star = stars[0];
      if (star) {
        pick = { id: star.db.id, origin: star.teamShort, kind: 'STAR' };
        rosters[star.teamShort][star.seat] = '';
        seated.delete(star.db.id);
        queue.push({ teamShort: star.teamShort, seat: star.seat, outId: star.db.id, exit: 'SOLD', depth: vac.depth + 1 });
      }
    }

    // Juara F2 promosi ke tim papan bawah / akademi induknya.
    if (!pick) {
      const f2 = aiF2Champion(state, closedSeason);
      const f2Db = f2 && !protectedIds.has(f2) && !seated.has(f2) && f2 !== vac.outId ? aiDriverDb(f2) : undefined;
      const lowerTier = tier === 'BACKMARKER' || tier === 'MIDFIELD' || tier === 'WORKS_RISER';
      if (f2Db && (lowerTier || aiAcademyParent(f2Db) === vac.teamShort)) {
        pick = { id: f2Db.id, origin: 'F2 CHAMP', kind: 'PROMO' };
      }
    }

    // Free Agent / F1 Reserve (akademi induk diprioritaskan).
    if (!pick) {
      const freeAgents = DRIVERS_DATABASE.filter((d) => {
        if (seated.has(d.id) || protectedIds.has(d.id) || releasedIds.has(d.id) || d.id === vac.outId) return false;
        if (state.regen?.retired?.[d.id]) return false;
        if (d.currentTeamShort !== null) return false;
        if (d.tier !== 'F1' && d.tier !== 'F1_RESERVE') return false;
        return d.age >= 18 && d.superLicencePts >= 40;
      });
      freeAgents.sort((a, b) => {
        const aHome = aiAcademyParent(a) === vac.teamShort ? 1 : 0;
        const bHome = aiAcademyParent(b) === vac.teamShort ? 1 : 0;
        return bHome - aHome
          || Number(b.tier === 'F1') - Number(a.tier === 'F1')
          || b.ovr - a.ovr || a.age - b.age || a.id.localeCompare(b.id);
      });
      const fa = freeAgents[0];
      if (fa) {
        const academy = aiAcademyParent(fa) === vac.teamShort;
        pick = {
          id: fa.id,
          origin: academy ? 'ACADEMY' : fa.tier === 'F1_RESERVE' ? 'F1 RESERVE' : 'FREE AGENT',
          kind: academy ? 'ACADEMY' : 'FREE_AGENT',
        };
      }
    }

    if (!pick) {
      // Darurat: pembalap aktif mana pun yang belum duduk & bukan aset tim pemain.
      const any = DRIVERS_DATABASE.find((d) =>
        !seated.has(d.id) && !protectedIds.has(d.id) && !releasedIds.has(d.id)
        && d.id !== vac.outId && !state.regen?.retired?.[d.id]);
      if (any) pick = { id: any.id, origin: 'FREE AGENT', kind: 'FREE_AGENT' };
    }

    if (!pick) {
      // Tidak ada pengganti: pulihkan pembalap lama ke kursi asal (DB + kontrak ikut pulih,
      // jangan biarkan roster menunjuk pembalap yang sudah dilepas ke Free Agent).
      if (vac.outId && !seated.has(vac.outId) && !protectedIds.has(vac.outId) && aiDriverDb(vac.outId)) {
        pair[vac.seat] = vac.outId;
        seated.add(vac.outId);
        releasedIds.delete(vac.outId);
        aiSetDriverSeat(state, vac.outId, vac.teamShort, outEndYear, outSalary);
      }
      continue;
    }

    const inDb = aiDriverDb(pick.id);
    if (!inDb) continue;
    const endYear = state.seasonYear + (pick.kind === 'STAR' ? 3 : 2) + (hashStr(`${pick.id}:${state.seasonYear}`) % 2);
    const salary = Number((Math.max(0.35, inDb.salaryM * (pick.kind === 'STAR' ? 1.25 : pick.kind === 'PROMO' ? 0.85 : 0.9))).toFixed(2));
    pair[vac.seat] = pick.id;
    seated.add(pick.id);
    aiSetDriverSeat(state, pick.id, vac.teamShort, endYear, salary);
    moves.push({
      teamShort: vac.teamShort,
      inId: pick.id,
      origin: pick.origin,
      outId: vac.outId,
      exit: vac.exit,
      kind: pick.kind,
    });
  }

  // Jamin semua kursi AI terisi (sisa kosong diisi free agent terbaik).
  for (const team of aiTeams) {
    const pair = rosters[team.short];
    if (!Array.isArray(pair)) continue;
    for (const seat of [0, 1] as const) {
      if (pair[seat]) continue;
      const fallback = DRIVERS_DATABASE.find((d) =>
        !seated.has(d.id) && !protectedIds.has(d.id) && !releasedIds.has(d.id) && !state.regen?.retired?.[d.id]
        && (d.tier === 'F1' || d.tier === 'F1_RESERVE'));
      if (!fallback) continue;
      pair[seat] = fallback.id;
      seated.add(fallback.id);
      aiSetDriverSeat(state, fallback.id, team.short, state.seasonYear + 2, Math.max(0.35, fallback.salaryM * 0.9));
      moves.push({
        teamShort: team.short, inId: fallback.id, origin: 'FREE AGENT', outId: '',
        exit: 'CONTRACT', kind: 'FREE_AGENT',
      });
    }
  }

  state.aiTeamRosters = normalizeAiTeamRosters(
    rosters,
    state.playerTeamId,
    [state.activeSeats.car1DriverId, state.activeSeats.car2DriverId],
  );

  for (const m of moves) {
    events.push(`AI TRANSFER · ${m.teamShort} ${aiDriverCode(m.outId)} → ${aiDriverCode(m.inId)} (${m.kind} · ${m.exit} · ${m.origin})`);
  }
  if (moves.length) {
    addInboxEmail(state, {
      from: 'FIA Silly Season',
      role: 'Silly Season Transfer Ticker',
      tag: 'CONTRACT',
      subject: `SILLY SEASON TICKER · ${closedSeason} → ${state.seasonYear} · ${moves.length} transfer`,
      body: moves.map((m) =>
        [m.teamShort, aiDriverCode(m.inId), m.origin, aiDriverCode(m.outId), m.exit, m.kind].join('|'),
      ).join('\n'),
    });
  }
  return moves;
}

/** V4-15: nama TP sesuai mode REAL / PARODY (generasi baru sudah fiktif, jadi sama di dua mode). */
export function aiPrincipalDisplayName(state: CareerStateV2, name: string): string {
  const parody = Object.values(AI_PRINCIPAL_ROSTER_2026).find((p) => p.name === name)?.parody ?? name;
  return resolveDisplayName(name, parody, state.customNameOverrides);
}

/** Usia pensiun Team Principal AI. */
export const AI_PRINCIPAL_RETIRE_AGE = 64;
/** Musim gagal target beruntun sebelum TP dipecat. */
export const AI_PRINCIPAL_MAX_FAILED_SEASONS = 2;
/** Batas peringkat yang masih dianggap memenuhi target, per tier dasar. */
const AI_PRINCIPAL_TARGET_RANK: Record<AiTeamTier, number> = {
  TITLE_CONTENDER: 4,
  WORKS_RISER: 7,
  MIDFIELD: 9,
  BACKMARKER: 10,
};

/**
 * V4-15: evaluasi & pergantian Team Principal AI di akhir musim. TP pensiun (usia >= 64) atau dipecat
 * (2 musim gagal beruntun); tim papan atas bisa membajak TP rival yang tampil baik, sisanya diisi promosi
 * internal / generasi baru. Setiap TP baru membawa persona yang berbeda dari pendahulunya.
 */
function evolveAiPrincipals(state: CareerStateV2, ai: AiTeamPrincipalState, closedSeason: number, events: string[]): void {
  const policy = getActiveAiPrincipalPolicy();
  const entries = Object.values(ai.teams);
  const scored = Object.values(state.teamPoints ?? {}).some((n) => (n ?? 0) > 0);
  const margin = new Map<string, number>();
  type Vacancy = { entry: AiTeamPrincipalEntry; reason: 'PENSIUN' | 'DIPECAT' | 'DIBAJAK' };
  const queue: Vacancy[] = [];
  const slack = Math.round(policy.principalTargetRankSlack);
  for (const entry of entries) {
    entry.principalAge += 1;
    entry.tenureSeasons += 1;
    const targetRank = clampNum(AI_PRINCIPAL_TARGET_RANK[entry.baseTier] + slack, 3, 11);
    const gap = targetRank - teamConstructorRank(state, entry.teamShort);
    margin.set(entry.teamShort, gap);
    if (scored) {
      entry.underperformStreak = gap < 0 ? entry.underperformStreak + 1 : 0;
      // Pengalaman: target tercapai mengasah skill terlemah; mendekati usia pensiun mulai menurun.
      const skills = entry.principalSkills;
      const weakest = (['strategy', 'technical', 'finance'] as const).reduce((a, b) => (skills[b] < skills[a] ? b : a));
      if (gap >= 0) skills[weakest] = Math.min(97, skills[weakest] + 1);
      if (entry.principalAge >= 62) skills.strategy = Math.max(50, skills.strategy - 1);
    }
    if (entry.principalAge >= AI_PRINCIPAL_RETIRE_AGE) queue.push({ entry, reason: 'PENSIUN' });
    else if (entry.underperformStreak >= AI_PRINCIPAL_MAX_FAILED_SEASONS) queue.push({ entry, reason: 'DIPECAT' });
  }
  if (!queue.length) return;

  const leaving = new Set(queue.map((v) => v.entry.teamShort));
  const used = new Set(entries.map((e) => e.principalName));
  const lines: string[] = [];
  for (let i = 0; i < queue.length; i++) {
    const { entry, reason } = queue[i];
    const seed = `${closedSeason}:${entry.teamShort}:tp`;
    const outName = entry.principalName;
    const outPersona = entry.persona;
    const target = entry.baseTier === 'TITLE_CONTENDER' && reason !== 'DIBAJAK' && seededUnit(`${seed}:poach`) < policy.principalPoachProb
      ? entries
        .filter((e) => e.baseTier !== 'TITLE_CONTENDER' && !leaving.has(e.teamShort)
          && e.principalAge <= 60 && e.tenureSeasons >= 1 && (margin.get(e.teamShort) ?? -1) >= 0)
        .sort((a, b) => (margin.get(b.teamShort) ?? 0) - (margin.get(a.teamShort) ?? 0)
          || a.principalAge - b.principalAge || a.teamShort.localeCompare(b.teamShort))[0]
      : undefined;
    let origin: string;
    let persona: AiTeamPrincipalPersona | undefined;
    if (target) {
      origin = `dibajak dari ${target.teamShort}`;
      persona = target.persona;
      entry.principalName = target.principalName;
      entry.principalAge = target.principalAge;
      entry.principalSkills = { ...target.principalSkills };
      leaving.add(target.teamShort);
      queue.push({ entry: target, reason: 'DIBAJAK' });
    } else {
      const internal = seededUnit(`${seed}:origin`) < 0.5;
      origin = internal ? 'promosi internal' : 'generasi baru';
      entry.principalName = generatePrincipalName(seed, used);
      entry.principalSkills = principalSkillsFor(entry.principalName);
      entry.principalAge = (internal ? 46 : 39) + Math.floor(seededUnit(`${seed}:age`) * 8);
      used.add(entry.principalName);
    }
    if (!persona || persona === outPersona) {
      const options = AI_TEAM_PERSONA_IDS.filter((p) => p !== outPersona);
      persona = options[Math.floor(seededUnit(`${seed}:persona`) * options.length)];
    }
    entry.persona = persona;
    entry.style = AI_TEAM_PERSONA_LABELS[persona];
    entry.tenureSeasons = 0;
    entry.underperformStreak = 0;
    const line = `${entry.teamShort}: ${aiPrincipalDisplayName(state, outName)} ${
      reason === 'DIBAJAK' ? 'pindah ke tim papan atas' : reason.toLowerCase()
    } → ${aiPrincipalDisplayName(state, entry.principalName)} (${entry.principalAge} th, OVR ${principalOvr(entry.principalSkills)}, ${origin}). Arah tim: ${
      AI_TEAM_PERSONA_LABELS[outPersona]} → ${AI_TEAM_PERSONA_LABELS[persona]}.`;
    lines.push(line);
    events.push(`AI TP SHAKE-UP · ${line}`);
  }
  addInboxEmail(state, {
    from: 'Paddock Intel',
    role: 'Team Principal Watch',
    tag: 'RACE',
    subject: `PADDOCK SHAKE-UP · ${lines.length} Team Principal baru untuk ${closedSeason + 1}`,
    body: lines.join('\n'),
  });
}

/** Pembalap yang terikat dengan pemain tidak boleh disentuh pergantian kursi AI. */
function playerDriverIds(state: CareerStateV2): Set<string> {
  return new Set([
    ...Object.values(state.activeSeats),
    ...(state.academyDriverIds ?? []),
    ...(state.driverLoans ?? []).map((l) => l.driverId),
    ...Object.values(state.raceReplacements ?? {}).map((r) => r.driverId),
  ].filter((id): id is string => Boolean(id)));
}

/** Reserve terbaik yang boleh balapan untuk sebuah tim: reserve sendiri, akademi sendiri, lalu yang bebas. */
function bestAiReserve(state: CareerStateV2, teamShort: string, excludeId: string): DriverDbEntry | undefined {
  const blocked = playerDriverIds(state);
  for (const pair of Object.values(state.aiTeamRosters)) for (const id of pair) blocked.add(id);
  const ownReserve = TEAMS_DATABASE.find((t) => t.short === teamShort)?.reserveDriverId;
  const priority = (d: DriverDbEntry) => (d.id === ownReserve ? 2 : 0) + (aiAcademyParent(d) === teamShort ? 1 : 0);
  return DRIVERS_DATABASE
    .filter((d) => d.id !== excludeId && !blocked.has(d.id) && !state.regen?.retired?.[d.id] && !state.activeRaceBan?.[d.id]
      && (d.tier === 'F1_RESERVE' || (d.tier === 'F1' && !d.currentTeamShort)) && d.age >= 18
      && (state.driverProgression[d.id]?.superLicencePts ?? d.superLicencePts) >= 40)
    .sort((a, b) => priority(b) - priority(a) || b.ovr - a.ovr || a.id.localeCompare(b.id))[0];
}

/**
 * V4-15: Mid-Season Driver Swap (dipanggil `advanceCareerRound` saat memasuki R12–R16). Pembalap tim
 * Contender/Works yang flop parah dibanding rekan setim digantikan reserve. Maks 1 tim per ronde & 1x per musim.
 */
export function runAiMidSeasonSwaps(state: CareerStateV2): string[] {
  const round = state.currentRound;
  if (round < 12 || round > 16) return [];
  const policy = getActiveAiPrincipalPolicy();
  const flopScale = policy.midSeasonFlopScale;
  const zeroFlopMate = Math.max(10, Math.round(20 * flopScale));
  const highFlopMate = Math.max(25, Math.round(50 * flopScale));
  const ai = ensureAiTeamPrincipals(state);
  const points = (id: string) => state.championshipBook?.drivers?.[id]?.points ?? 0;
  const protectedIds = playerDriverIds(state);
  const flops = Object.values(ai.teams).flatMap((entry) => {
    const pair = state.aiTeamRosters?.[entry.teamShort];
    if (!pair || (entry.baseTier !== 'TITLE_CONTENDER' && entry.baseTier !== 'WORKS_RISER')) return [];
    if (entry.midSeasonSwap?.season === state.seasonYear) return [];
    const seat: 0 | 1 = points(pair[0]) <= points(pair[1]) ? 0 : 1;
    const own = points(pair[seat]);
    const mate = points(pair[seat === 0 ? 1 : 0]);
    const flop = (own === 0 && mate >= zeroFlopMate) || (mate >= highFlopMate && own <= mate * 0.1);
    if (!flop || protectedIds.has(pair[seat])) return [];
    if (entry.boardPanicWeeks <= 0 && seededUnit(`${state.seasonYear}:${round}:${entry.teamShort}:swap`) >= policy.midSeasonSwapProb) return [];
    return [{ entry, pair, seat, own, mate }];
  }).sort((a, b) => (b.mate - b.own) - (a.mate - a.own));
  for (const { entry, pair, seat, own, mate } of flops) {
    const outId = pair[seat];
    const reserve = bestAiReserve(state, entry.teamShort, outId);
    if (!reserve) continue;
    pair[seat] = reserve.id;
    entry.midSeasonSwap = { season: state.seasonYear, round, outId, inId: reserve.id };
    aiSetDriverSeat(state, reserve.id, entry.teamShort, state.seasonYear + 1);
    aiSetDriverSeat(state, outId, null, state.seasonYear);
    const note = `${entry.teamShort} ${aiDriverCode(outId)} → ${aiDriverCode(reserve.id)}`;
    addInboxEmail(state, {
      from: 'Paddock Intel',
      role: 'Driver Market Watch',
      tag: 'RACE',
      subject: `MID-SEASON SWAP · ${note}`,
      body: `${entry.teamShort} mencopot ${aiDriverCode(outId)} (${own} poin, rekan setim ${mate} poin) mulai R${round}. Kursinya diisi reserve ${aiDriverCode(reserve.id)}. ${aiDriverCode(outId)} kini Free Agent.`,
    });
    return [`AI MID-SEASON SWAP · ${note}`];
  }
  return [];
}

/** V4-15: terapkan ulang swap musim berjalan ke database pembalap setelah load (musim pertama belum punya arsip regen). */
export function restoreAiMidSeasonSwaps(state: CareerStateV2): void {
  const mine = playerDriverIds(state);
  const seated = new Set(Object.values(state.aiTeamRosters).flat());
  for (const [team, entry] of Object.entries(state.aiTeamPrincipals.teams)) {
    const swap = entry.midSeasonSwap;
    if (swap?.season !== state.seasonYear || !state.aiTeamRosters[team]?.includes(swap.inId)) continue;
    aiSetDriverSeat(state, swap.inId, team, state.seasonYear + 1);
    if (!mine.has(swap.outId) && !seated.has(swap.outId)) aiSetDriverSeat(state, swap.outId, null, state.seasonYear);
  }
}

/**
 * V4-15: pembalap yang meninggalkan tim pemain ditawari kursi tim papan atas yang pembalapnya jauh lebih lemah,
 * atau menjadi Free Agent (`null`). Hanya mengubah roster tim AI.
 */
export function placeDepartingDriver(state: CareerStateV2, driverId: string): string | null {
  const ovr = (id: string) => state.driverProgression[id]?.ovr ?? aiDriverDb(id)?.ovr ?? 0;
  const mine = playerDriverIds(state);
  const seats = Object.values(ensureAiTeamPrincipals(state).teams).flatMap((entry) =>
    entry.baseTier === 'TITLE_CONTENDER' || entry.baseTier === 'WORKS_RISER'
      ? ([0, 1] as const).flatMap((seat) => {
        const id = state.aiTeamRosters[entry.teamShort]?.[seat];
        return id && !mine.has(id) && ovr(driverId) >= ovr(id) + 4 ? [{ entry, seat, id }] : [];
      }) : []);
  const best = seats.sort((a, b) => Number(b.entry.baseTier === 'TITLE_CONTENDER') - Number(a.entry.baseTier === 'TITLE_CONTENDER')
    || ovr(a.id) - ovr(b.id) || a.entry.teamShort.localeCompare(b.entry.teamShort))[0];
  if (!best) {
    aiSetDriverSeat(state, driverId, null, state.seasonYear);
    return null;
  }
  state.aiTeamRosters[best.entry.teamShort][best.seat] = driverId;
  aiSetDriverSeat(state, driverId, best.entry.teamShort, state.seasonYear + 1);
  aiSetDriverSeat(state, best.id, null, state.seasonYear);
  return best.entry.teamShort;
}

/**
 * Rollover musim AI Team Principal (dipanggil `careerState.advanceCareerRound` ronde 24):
 * hadiah Concorde internal, biaya operasional, sanksi Cost Cap internal, konversi poin riset
 * carry-over → pace, reset buku musim & silly season baru. Tim AI tidak pernah menyentuh
 * `seasonHistory`, `concorde`, `pitGarageOrder`, atau `teamPoints` pemain.
 */
export function rolloverAiTeamPrincipals(state: CareerStateV2, closedSeason: number): string[] {
  const policy = getActiveAiPrincipalPolicy();
  const ai = ensureAiTeamPrincipals(state);
  const events: string[] = [];
  const resetSize = (state.regulationVoting?.proposals ?? []).reduce(
    (max, p) =>
      p.kind === 'MAJOR_REG_RESET' && p.targetSeason === closedSeason + 1 && p.status === 'PASSED'
        ? Math.max(max, p.value / 100)
        : max,
    0,
  );
  for (const entry of Object.values(ai.teams)) {
    const rank = teamConstructorRank(state, entry.teamShort);
    const prizeUsd = concordePrizeUsd(rank);
    const runningCostUsd = Math.round(AI_DESIGN_PROFILE[entry.baseTier].runningCostM * 1_000_000);
    // Relative concept obsolescence decay before applying carry-over research gain.
    const meanRating = meanCarRating(state, entry.teamShort);
    const effectiveDecayPct = policy.seasonConceptDecayPct * clampNum((meanRating - 0.88) / 0.22, 0.65, 1.25);
    if (effectiveDecayPct > 0) cutAiTeamPace(state, entry.teamShort, effectiveDecayPct);
    const researchGainPct = round2(
      aiResearchGainPct(entry.researchPts, researchConceptYield(state, entry, closedSeason) * resetResearchBoost(resetSize)),
    );
    if (researchGainPct > 0) applyAiTeamPaceGain(state, entry.teamShort, researchGainPct);
    const overCap = entry.costCapSpentM > entry.costCapLimitM;
    const overageM = Math.max(0, entry.costCapSpentM - entry.costCapLimitM);
    const fineUsd = overCap ? Math.round((3 + overageM * 1.5) * 1_000_000) : 0;
    entry.cashUsd = Math.round(clampNum(entry.cashUsd + prizeUsd - runningCostUsd - fineUsd, 0, 900_000_000));
    entry.designGainPenaltyPct = overCap ? 20 : 0;
    entry.costCapSpentM = AI_TEAM_BASE_COST_CAP_SPENT_M[entry.baseTier];
    // TASK-23: plafon Cost Cap internal musim baru mengikuti hasil Team Principals Vote.
    entry.costCapLimitM = getAiTeamCostCapLimitM(state);
    entry.crashCostM = 0;
    entry.researchPts = 0;
    entry.earlyResearchGamble = false;
    entry.design = null;
    entry.greyArea = null;
    entry.greyAreaCooldownRaces = 0;
    entry.boardPanicWeeks = 0;
    entry.bidTargetIds = [];
    entry.poachTargetIds = [];
    entry.lastRaceKey = '';
    entry.lastWeeklyIso = '';
    entry.tier = entry.baseTier;
    entry.lastNote = `Pra-musim ${closedSeason + 1} · P${rank} · hadiah $${(prizeUsd / 1_000_000).toFixed(0)}M${
      researchGainPct > 0 ? ` · riset +${researchGainPct.toFixed(2)}% pace` : ''
    }${overCap ? ` · sanksi Cost Cap internal (denda $${(fineUsd / 1_000_000).toFixed(0)}M, gain −20%)` : ''}`;
    events.push(`AI TP ROLLOVER · ${entry.teamShort} ${entry.lastNote}`);
  }
  evolveAiPrincipals(state, ai, closedSeason, events);
  const transfers = runAiSillySeason(state, ai, closedSeason, events);
  ai.seasonYear = state.seasonYear;
  ai.lastNote = `Rollover musim ${closedSeason} → ${state.seasonYear} · ${Object.keys(ai.teams).length} tim AI${transfers.length ? ` · ${transfers.length} transfer` : ''}`;
  return events;
}
export interface AiBiddingWarPressure {
  /** Premi gaji tambahan (0–0.12 faktor) karena bid rival. */
  premiumPct: number;
  rivalShort: string | null;
  rivalTier: AiTeamTier | null;
  note: string;
}

/**
 * Silly Season & Bidding War: tekanan tawaran rival untuk kandidat yang sedang
 * dinegosiasikan pemain (dibaca `negotiationEngine.contractTerms`). Murni baca state.
 */
export function rivalBidPressure(state: CareerStateV2, candidateId: string): AiBiddingWarPressure {
  const none: AiBiddingWarPressure = { premiumPct: 0, rivalShort: null, rivalTier: null, note: '' };
  const ai: AiTeamPrincipalState | undefined = state.aiTeamPrincipals;
  if (!ai || !ai.teams || !candidateId) return none;
  let best: AiTeamPrincipalEntry | null = null;
  let bidders = 0;
  for (const entry of Object.values(ai.teams)) {
    const bidding =
      Boolean(entry.bidTargetIds?.includes(candidateId)) || Boolean(entry.poachTargetIds?.includes(candidateId));
    if (!bidding) continue;
    bidders += 1;
    if (!best || entry.cashUsd > best.cashUsd) best = entry;
  }
  if (!best) return none;
  const tierWeight = AI_DESIGN_PROFILE[best.tier].bidPremium;
  const premiumPct = Number(clampNum(tierWeight + Math.max(0, bidders - 1) * 0.015, 0.02, 0.12).toFixed(3));
  return {
    premiumPct,
    rivalShort: best.teamShort,
    rivalTier: best.tier,
    note: `Bidding War ${best.teamShort} (+${(premiumPct * 100).toFixed(0)}% gaji)`,
  };
}

/**
 * TASK-23 — Suara strategis tiap AI Team Principal atas proposal regulasi musim depan.
 * Keputusan mengikuti kondisi tim (klasemen, ruang Cost Cap internal, profil mobil, persona &
 * Board Panic) plus seed deterministik agar hasil voting konsisten untuk save yang sama.
 */
export function computeAiRegulationVotes(
  state: CareerStateV2,
  proposal: RegulationProposal,
): Record<string, RegulationVote> {
  const policy = getActiveAiPrincipalPolicy();
  const votes: Record<string, RegulationVote> = {};
  const ai = ensureAiTeamPrincipals(state);
  const seed = `reg-vote:${proposal.season}:${proposal.id}`;
  const ratings = state.rivalTeamRatings ?? {};
  const meanOf = (key: keyof CarPerformanceProfile): number => {
    const list = Object.values(ratings)
      .map((profile) => profile?.[key])
      .filter((n): n is number => typeof n === 'number');
    return list.length > 0 ? list.reduce((sum, n) => sum + n, 0) / list.length : 1;
  };
  const aeroMean = meanOf('highSpeedDownforce');
  const coolingMean = meanOf('coolingEfficiency');
  for (const entry of Object.values(ai.teams)) {
    const rank = teamConstructorRank(state, entry.teamShort);
    const profile = ratings[entry.teamShort];
    const noise = (seededUnit(`${seed}:${entry.teamShort}`) - 0.5) * 2 * policy.voteNoiseAmp;
    let score = 0; // > 0 = SETUJU, < 0 = TOLAK
    if (proposal.kind === 'AERO_FLOOR_CUT') {
      const own = profile?.highSpeedDownforce ?? 1;
      score = clampNum((aeroMean - own) / 0.035, -1.5, 1.5) * policy.voteAeroStrengthWeight;
      if (entry.persona === 'FACILITY_BUILDER') score += 0.08;
    } else if (proposal.kind === 'COST_CAP_CHANGE') {
      const headroom = entry.costCapLimitM - entry.costCapSpentM;
      const headroomNorm = clampNum((headroom - 20) / 25, -1.2, 1.2);
      if (proposal.value < 0) {
        score = headroomNorm * policy.voteCapHeadroomWeight
          + (entry.persona === 'MONEYBALL' ? 0.2 : 0)
          - (entry.cashUsd > 120_000_000 ? 0.15 : 0);
      } else {
        score = -headroomNorm * policy.voteCapHeadroomWeight
          + (entry.persona === 'DESIGN_AGGRESSOR' ? 0.22 : 0);
      }
    } else if (proposal.kind === 'THERMAL_STRESS') {
      const own = profile?.coolingEfficiency ?? 1;
      score = clampNum((own - coolingMean) / 0.035, -1.5, 1.5) * policy.voteCoolingStrengthWeight;
    } else {
      // MAJOR_REG_RESET: tim tertinggal & tim dengan riset carry-over memilih setuju.
      const rankBias = clampNum((rank - 5.5) / 4.5, -1.2, 1.2);
      const resBias = clampNum((entry.researchPts - 18) / 35, -0.35, 0.65);
      score = (rankBias + resBias * 0.5) * policy.voteResetRankWeight;
      if (entry.persona === 'MONEYBALL') score += 0.15;
      if (entry.boardPanicWeeks > 0) score += 0.22;
    }
    votes[entry.teamShort] = score + noise >= 0 ? 'YES' : 'NO';
  }
  return votes;
}

/**
 * V4-14: begitu suara pemain diketahui, tim yang bermusuhan cenderung (70%) memilih berlawanan.
 * Mengembalikan daftar tim yang mengubah suara.
 */
export function applyPaddockCoalitionVotes(state: CareerStateV2, proposal: RegulationProposal): string[] {
  if (proposal.playerVote === 'PENDING') return [];
  const against: RegulationVote = proposal.playerVote === 'YES' ? 'NO' : 'YES';
  const flipped: string[] = [];
  for (const team of Object.keys(proposal.aiVotes)) {
    if (proposal.aiVotes[team] === against) continue;
    if (paddockHostilityPct(state, team) < PADDOCK_HOSTILE_PCT) continue;
    if (seededUnit(`coalition:${proposal.id}:${team}`) >= 0.7) continue;
    proposal.aiVotes[team] = against;
    flipped.push(team);
  }
  return flipped;
}

export const REGULATION_LOBBY_COST_USD = 1_500_000;
export const REGULATION_LOBBY_FREE_REPUTATION = 85;
export const REGULATION_LOBBY_MAX_TEAMS = 2;

export interface RegulationLobbyTarget {
  teamShort: string;
  isCustomer: boolean;
  hostile: boolean;
}

/** Tim AI yang suaranya masih berlawanan dengan pemain (kosong sebelum pemain memilih). */
export function getRegulationLobbyTargets(state: CareerStateV2, proposal: RegulationProposal): RegulationLobbyTarget[] {
  if (proposal.status !== 'OPEN' || proposal.playerVote === 'PENDING') return [];
  const customers = state.powertrainProgram?.customerTeamShorts ?? [];
  return Object.keys(proposal.aiVotes)
    .filter((team) => proposal.aiVotes[team] !== proposal.playerVote)
    .map((teamShort) => ({
      teamShort,
      isCustomer: customers.includes(teamShort),
      hostile: paddockHostilityPct(state, teamShort) >= PADDOCK_HOSTILE_PCT,
    }))
    .sort((a, b) => Number(a.hostile) - Number(b.hostile) || Number(b.isCustomer) - Number(a.isCustomer));
}

/** Biaya lobi: gratis bila Reputasi >= 85 atau semua sasaran memakai Power Unit buatan pemain. */
export function regulationLobbyCostUsd(state: CareerStateV2, teams: readonly string[]): number {
  const customers = state.powertrainProgram?.customerTeamShorts ?? [];
  const free =
    state.teamReputation >= REGULATION_LOBBY_FREE_REPUTATION ||
    (teams.length > 0 && teams.every((t) => customers.includes(t)));
  return free ? 0 : REGULATION_LOBBY_COST_USD;
}

/** V4-14: 1x per musim — geser suara 1–2 tim AI agar sama dengan pilihan pemain. */
export function lobbyRegulationVote(
  state: CareerStateV2,
  proposalId: string,
  teams: readonly string[],
): { ok: boolean; message: string } {
  const voting = state.regulationVoting;
  const proposal = voting?.proposals?.find((p) => p.id === proposalId);
  if (!proposal || proposal.status !== 'OPEN') return { ok: false, message: 'Voting regulasi ini sudah tidak terbuka.' };
  if (proposal.playerVote === 'PENDING') return { ok: false, message: 'Tentukan suara Anda dulu (SETUJU/TOLAK) sebelum melobi.' };
  if (voting.lastLobbySeason === state.seasonYear) return { ok: false, message: 'Jatah 1x Political Lobbying musim ini sudah terpakai.' };
  const picks = [...new Set(teams)];
  if (picks.length < 1 || picks.length > REGULATION_LOBBY_MAX_TEAMS) return { ok: false, message: 'Pilih 1–2 tim untuk dilobi.' };
  const targets = getRegulationLobbyTargets(state, proposal);
  for (const team of picks) {
    const target = targets.find((t) => t.teamShort === team);
    if (!target) return { ok: false, message: `${team} sudah sejalan dengan suara Anda atau tidak ikut voting.` };
    if (target.hostile) return { ok: false, message: `${team} menolak lobi: mereka sedang berkonflik dengan tim Anda.` };
  }
  const cost = regulationLobbyCostUsd(state, picks);
  if (state.balanceUsd < cost) return { ok: false, message: `Kas tidak cukup untuk lobi ($${(cost / 1e6).toFixed(1)}M).` };
  if (cost > 0) recordExpenditure(state, cost, 'OPERATIONS', false);
  for (const team of picks) proposal.aiVotes[team] = proposal.playerVote;
  voting.lastLobbySeason = state.seasonYear;
  voting.lastNote = `Lobi ${picks.join(' & ')} · ${proposal.title}`;
  const tally = tallyRegulationVotes(state, proposal);
  return {
    ok: true,
    message: `Lobi berhasil (${cost > 0 ? `$${(cost / 1e6).toFixed(1)}M` : 'gratis'}): ${picks.join(' & ')} kini memilih ${
      proposal.playerVote === 'YES' ? 'SETUJU' : 'TOLAK'
    }. Hitung sementara ${tally.yes}–${tally.no}.`,
  };
}

/** Ringkasan satu baris per tim AI (untuk log/QA & UI lanjutan TASK-25). */
export function getAiTeamPrincipalSummary(state: CareerStateV2): string[] {
  const ai = ensureAiTeamPrincipals(state);
  return Object.values(ai.teams).map((entry) => {
    const cashM = (entry.cashUsd / 1_000_000).toFixed(1);
    const capM = entry.costCapSpentM.toFixed(1);
    return `${entry.teamShort} · ${aiPrincipalDisplayName(state, entry.principalName)} (${entry.principalAge}, OVR ${principalOvr(entry.principalSkills)}) · ${AI_TEAM_TIER_LABELS[entry.tier]} · ${entry.persona} · kas $${cashM}M · Cost Cap ${capM}/${entry.costCapLimitM}M${
      entry.design ? ` · ${entry.design.mode} ${entry.design.partType} (${entry.design.daysRemaining} hari)` : ''
    }${entry.greyArea ? ` · ${entry.greyArea.tier} ${entry.greyArea.racesLeft} seri` : ''}${
      entry.boardPanicWeeks > 0 ? ` · BOARD PANIC ${entry.boardPanicWeeks} minggu` : ''
    }`;
  });
}
