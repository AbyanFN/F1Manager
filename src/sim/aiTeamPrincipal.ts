import { DRIVERS_DATABASE } from '../data/driversDatabase';
import { TEAM_FACILITY_KEYS } from '../data/teamsDatabase';
import type { CarPerformanceProfile } from '../types';
import { getCircuitTechnicalProfile, type CircuitTechnicalProfile } from './carDevelopment';
import { GREY_AREA_PACE_JUMP_THRESHOLD_PCT, GREY_AREA_TIER_META } from './greyAreaInnovation';
import {
  AI_TEAM_BASE_COST_CAP_SPENT_M,
  AI_TEAM_TIER_LABELS,
  TEAM_SHORTS,
  addInboxEmail,
  clampNum,
  concordePrizeUsd,
  ensureAiTeamPrincipals,
  getAiTeamCostCapLimitM,
  type AiTeamPrincipalEntry,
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
 * `$215M`, kas, fasilitas, persona & tier sendiri. Keputusan mingguan (Design/RUSH,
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

/** Kelonggaran over-Cost-Cap internal untuk persona agresif / Board Panic ($M) → memicu sanksi rollover. */
const AI_CAP_SLACK_M = 8;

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
export const AI_RESEARCH_PACE_PER_PT = 0.05;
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
  if (entry.baseTier !== 'TITLE_CONTENDER' || rank <= 4) return null;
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

/** Pilih part dengan demand sirkuit tertinggi (acuan profil teknis TASK-08, sama dengan grey-area). */
function pickAiPartType(profile: CircuitTechnicalProfile, seed: string): PartType {
  let best: PartType = PART_TYPES_LIST[0];
  let bestWeight = -1;
  for (const partType of PART_TYPES_LIST) {
    const demand = profile.demand[PART_ATTR[partType]] ?? 0.65;
    const weight = demand + seededUnit(`${seed}:part:${partType}`) * 0.35;
    if (weight > bestWeight) {
      bestWeight = weight;
      best = partType;
    }
  }
  return best;
}

function progressAiDesign(state: CareerStateV2, entry: AiTeamPrincipalEntry, events: string[]): void {
  const round = state.currentRound;
  if (entry.design) {
    entry.design.daysRemaining = Math.max(0, entry.design.daysRemaining - 7);
    if (entry.design.daysRemaining > 0) return;
    const done = entry.design;
    entry.design = null;
    if (done.mode === 'RESEARCH') {
      const pts = Math.max(2, Math.round(done.paceGainPct * 18));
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
  // Early Research Gamble (Moneyball): stop Design di R10–R12 lalu all-in riset musim depan.
  if (entry.persona === 'MONEYBALL' && round >= 10 && round <= 12) entry.earlyResearchGamble = true;
  const researchMode = entry.earlyResearchGamble || round >= 22 || (entry.boardPanicWeeks > 0 && round >= 18);
  const rush = !researchMode && (entry.tier === 'TITLE_CONTENDER' || entry.boardPanicWeeks > 0);
  const partType = researchMode
    ? PART_TYPES_LIST[Math.floor(seededUnit(`${seed}:part`) * PART_TYPES_LIST.length) % PART_TYPES_LIST.length]
    : pickAiPartType(profile, seed);
  const midCost = (cfg.costM[0] + cfg.costM[1]) / 2;
  const costM = round2(
    researchMode
      ? midCost * 0.6
      : (cfg.costM[0] + (cfg.costM[1] - cfg.costM[0]) * seededUnit(`${seed}:cost`)) * (rush ? 1.15 : 1),
  );
  const headroom = entry.costCapLimitM - entry.costCapSpentM;
  // Persona agresif / Board Panic boleh menembus Cost Cap internal (≤ $8M) → sanksi saat rollover.
  const slackM = entry.persona === 'DESIGN_AGGRESSOR' || entry.boardPanicWeeks > 0 ? AI_CAP_SLACK_M : 0;
  if (headroom + slackM < costM || entry.cashUsd < costM * 1_000_000) {
    entry.lastNote = `Menunggu anggaran · Cost Cap sisa $${headroom.toFixed(1)}M · kas $${(entry.cashUsd / 1_000_000).toFixed(1)}M`;
    return;
  }
  const skillFactor = clampNum(0.85 + 0.06 * (entry.facilityLevels.designCentre - 1), 0.85, 1.15);
  const demand = profile.demand[PART_ATTR[partType]] ?? 0.65;
  const circuitScale = clampNum(0.92 + 0.13 * demand, 0.92, 1.05);
  const draw = cfg.gainPct[0] + (cfg.gainPct[1] - cfg.gainPct[0]) * seededUnit(`${seed}:gain`);
  const penaltyFactor = 1 - clampNum(entry.designGainPenaltyPct, 0, AI_DESIGN_PENALTY_CAP_PCT) / 100;
  const paceGainPct = round2(
    clampNum(draw * skillFactor * circuitScale * penaltyFactor * (rush ? 0.85 : 1), 0.2, 4),
  );
  const baseDays = cfg.days[0] + (cfg.days[1] - cfg.days[0]) * seededUnit(`${seed}:days`);
  const totalDays = Math.max(7, Math.round((rush ? baseDays * 0.7 : baseDays) / 7) * 7);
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
  entry.lastNote = `${researchMode ? 'Riset' : 'Design'} ${partType} dimulai · ${totalDays} hari · $${costM.toFixed(1)}M${
    rush ? ' · RUSH' : ''
  }${researchMode ? ' · ATR musim depan' : ''}`;
  events.push(`AI TP · ${entry.teamShort} ${entry.lastNote}`);
}
/** Works / Risers (dan tim Board Panic) belanja fasilitas mahal di luar Cost Cap. */
function maybeInvestFacility(state: CareerStateV2, entry: AiTeamPrincipalEntry, events: string[]): void {
  if (entry.persona !== 'FACILITY_BUILDER' && entry.boardPanicWeeks <= 0) return;
  const seed = `ai-fac:${state.seasonYear}:${entry.teamShort}:${state.currentRound}`;
  if (seededUnit(seed) > (entry.persona === 'FACILITY_BUILDER' ? 0.22 : 0.12)) return;
  const order = [...TEAM_FACILITY_KEYS];
  const key = order[Math.floor(seededUnit(`${seed}:key`) * order.length) % order.length];
  const lvl = entry.facilityLevels[key];
  if (lvl >= 5) return;
  const costM = AI_FACILITY_UPGRADE_COST_M + (lvl - 1) * 4;
  if (entry.cashUsd < costM * 1_000_000) return;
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
  if (entry.persona !== 'FACILITY_BUILDER' && entry.boardPanicWeeks <= 0) return;
  const seed = `ai-poach:${state.seasonYear}:${dateIso}:${entry.teamShort}`;
  if (seededUnit(seed) > 0.25) return;
  const spendM = AI_DESIGN_PROFILE[entry.tier].poachSpendM;
  if (entry.cashUsd < spendM * 1_000_000 * 2) return;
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
  const desperate =
    (entry.tier === 'BACKMARKER' && rank >= 9) ||
    (entry.tier === 'MIDFIELD' && rank >= 8) ||
    (entry.tier === 'WORKS_RISER' && rank >= 8 && round >= 8) ||
    entry.boardPanicWeeks > 0;
  if (!desperate) return;
  const seed = `ai-grey:${state.seasonYear}:R${round}:${entry.teamShort}`;
  const chance = entry.boardPanicWeeks > 0 ? 0.55 : entry.tier === 'BACKMARKER' ? 0.4 : 0.32;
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
    body: `Data GPS menunjukkan lonjakan pace ${entry.teamShort} (+${gainPct.toFixed(2)}% profil mobil) setelah ${meta.shortLabel} pada ${partType}. Pantau rival mencurigakan di Cars → Development lalu ajukan Protes Rival ($500k) bila lonjakan terkonfirmasi ≥ ${GREY_AREA_PACE_JUMP_THRESHOLD_PCT}%.`,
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
/**
 * Rollover musim AI Team Principal (dipanggil `careerState.advanceCareerRound` ronde 24):
 * hadiah Concorde internal, biaya operasional, sanksi Cost Cap internal, konversi poin riset
 * carry-over → pace, reset buku musim & silly season baru. Tim AI tidak pernah menyentuh
 * `seasonHistory`, `concorde`, `pitGarageOrder`, atau `teamPoints` pemain.
 */
export function rolloverAiTeamPrincipals(state: CareerStateV2, closedSeason: number): string[] {
  const ai = ensureAiTeamPrincipals(state);
  const events: string[] = [];
  for (const entry of Object.values(ai.teams)) {
    const rank = teamConstructorRank(state, entry.teamShort);
    const prizeUsd = concordePrizeUsd(rank);
    const runningCostUsd = Math.round(AI_DESIGN_PROFILE[entry.baseTier].runningCostM * 1_000_000);
    const researchGainPct = round2(clampNum(entry.researchPts * AI_RESEARCH_PACE_PER_PT, 0, 6));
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
  ai.seasonYear = state.seasonYear;
  ai.lastNote = `Rollover musim ${closedSeason} → ${state.seasonYear} · ${Object.keys(ai.teams).length} tim AI`;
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
    const noise = (seededUnit(`${seed}:${entry.teamShort}`) - 0.5) * 0.5;
    let score = 0; // > 0 = SETUJU, < 0 = TOLAK
    if (proposal.kind === 'AERO_FLOOR_CUT') {
      const own = profile?.highSpeedDownforce ?? 1;
      score = own < aeroMean ? 0.6 : -0.6; // aero di bawah rata-rata → pemangkasan menguntungkan
      if (entry.persona === 'FACILITY_BUILDER') score += 0.1;
    } else if (proposal.kind === 'COST_CAP_CHANGE') {
      const headroom = entry.costCapLimitM - entry.costCapSpentM;
      if (proposal.value < 0) {
        score = headroom > 30 ? 0.5 : headroom < 12 ? -0.6 : -0.15;
        if (entry.persona === 'MONEYBALL') score += 0.25;
      } else {
        score = headroom < 10 ? 0.5 : -0.2;
        if (entry.persona === 'DESIGN_AGGRESSOR') score += 0.3;
      }
    } else if (proposal.kind === 'THERMAL_STRESS') {
      const own = profile?.coolingEfficiency ?? 1;
      score = own >= coolingMean ? 0.55 : -0.55; // cooling kuat siap menghadapi batas suhu
    } else {
      // MAJOR_REG_RESET: tim tertinggal & tim dengan riset carry-over memilih setuju.
      if (rank >= 7) score = 0.7;
      else if (rank <= 3) score = -0.7;
      else score = entry.researchPts >= 20 ? 0.35 : -0.2;
      if (entry.persona === 'MONEYBALL') score += 0.2;
      if (entry.boardPanicWeeks > 0) score += 0.25;
    }
    votes[entry.teamShort] = score + noise >= 0 ? 'YES' : 'NO';
  }
  return votes;
}

/** Ringkasan satu baris per tim AI (untuk log/QA & UI lanjutan TASK-25). */
export function getAiTeamPrincipalSummary(state: CareerStateV2): string[] {
  const ai = ensureAiTeamPrincipals(state);
  return Object.values(ai.teams).map((entry) => {
    const cashM = (entry.cashUsd / 1_000_000).toFixed(1);
    const capM = entry.costCapSpentM.toFixed(1);
    return `${entry.teamShort} · ${AI_TEAM_TIER_LABELS[entry.tier]} · ${entry.persona} · kas $${cashM}M · Cost Cap ${capM}/${entry.costCapLimitM}M${
      entry.design ? ` · ${entry.design.mode} ${entry.design.partType} (${entry.design.daysRemaining} hari)` : ''
    }${entry.greyArea ? ` · ${entry.greyArea.tier} ${entry.greyArea.racesLeft} seri` : ''}${
      entry.boardPanicWeeks > 0 ? ` · BOARD PANIC ${entry.boardPanicWeeks} minggu` : ''
    }`;
  });
}
