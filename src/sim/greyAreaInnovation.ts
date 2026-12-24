import { getDriverDbById } from '../data/driversDatabase';
import { getCarEngineerById } from '../data/engineersDatabase';
import { getCircuitTechnicalProfile } from './carDevelopment';
import {
  CAR_WEIGHT_BUILD_META,
  GREY_AREA_SUBTLE_PACE_FACTOR,
  GREY_AREA_TIER_IDS,
  PART_TYPES,
  PART_TYPE_META,
  addInboxEmail,
  clampNum,
  normalizeGreyAreaProgram,
  normalizeWeightProgram,
  recordExpenditure,
  type CareerStateV2,
  type GreyAreaInnovation,
  type GreyAreaInnovationStatus,
  type GreyAreaMode,
  type GreyAreaProgramState,
  type GreyAreaSourceRole,
  type GreyAreaTier,
  type PartType,
} from './careerState';

// ===== TASK-09: Inovasi Grey Area / Celah Regulasi, Kecurangan 3 Tier & 6 Faktor Deteksi FIA + Protes Rival =====

export const GREY_AREA_WITHDRAW_HEAT_THRESHOLD = 65;
export const GREY_AREA_CRASH_HEAT_PCT = 35;
export const GREY_AREA_WHISTLEBLOWER_HEAT_PCT = 25;
export const GREY_AREA_PODIUM_INSPECTION_MIN_PCT = 8;
export const GREY_AREA_PODIUM_INSPECTION_MAX_PCT = 14;
export const GREY_AREA_ILLICIT_FINE_MIN_USD = 15_000_000;
export const GREY_AREA_ILLICIT_FINE_MAX_USD = 30_000_000;
export const GREY_AREA_ILLICIT_ATR_CUT_PCT = 20;
/** Tambahan potongan poin Konstruktor di luar poin balapan yang di-DSQ. */
export const GREY_AREA_ILLICIT_CONSTRUCTOR_POINTS_PENALTY = 10;
export const GREY_AREA_PROTEST_FEE_USD = 500_000;
/** Ambang lonjakan pace index tim AI (% dari baseline) agar bisa diprotes. */
export const GREY_AREA_PACE_JUMP_THRESHOLD_PCT = 2.5;
/** Peluang protes tim AI diterima FIA (deterministik per musim/ronde/tim). */
export const GREY_AREA_PROTEST_UPHELD_CHANCE = 0.55;

export const GREY_AREA_RUMOR_MAIL_PREFIX = 'GREY AREA RUMOR';

export interface GreyAreaTierMeta {
  label: string;
  shortLabel: string;
  minGainSec: number;
  maxGainSec: number;
  riskSummary: string;
  conceptPrefix: string;
}

export const GREY_AREA_TIER_META: Record<GreyAreaTier, GreyAreaTierMeta> = {
  LEGAL_LOOPHOLE: {
    label: 'Legal Loophole · Celah Regulasi Legal',
    shortLabel: 'LEGAL LOOPHOLE',
    minGainSec: 0.15,
    maxGainSec: 0.22,
    riskSummary: '100% legal musim ini · ditiru rival 4–6 seri · berisiko dilarang musim depan',
    conceptPrefix: 'Celah regulasi legal',
  },
  GREY_AREA_EXPLOIT: {
    label: 'Grey-Area Exploit · Eksploitasi Area Abu-abu',
    shortLabel: 'GREY-AREA EXPLOIT',
    minGainSec: 0.22,
    maxGainSec: 0.32,
    riskSummary: 'Risiko Technical Directive (TD) tengah musim → part langsung diharamkan',
    conceptPrefix: 'Eksploitasi area abu-abu',
  },
  ILLICIT_TRICK: {
    label: 'Illicit Trick · Kecurangan Terlarang',
    shortLabel: 'ILLICIT TRICK',
    minGainSec: 0.35,
    maxGainSec: 0.55,
    riskSummary: 'Risiko DSQ balapan + denda $15M–$30M + potong poin Konstruktor + −20% ATR',
    conceptPrefix: 'Trik terlarang',
  },
};

export const GREY_AREA_MODE_LABELS: Record<GreyAreaMode, string> = {
  SUBTLE: 'SUBTLE MODE',
  FULL_BLAST: 'FULL BLAST',
};

const TIER_SOURCE_ROLE: Record<GreyAreaTier, GreyAreaSourceRole> = {
  LEGAL_LOOPHOLE: 'CHIEF_DESIGNER',
  GREY_AREA_EXPLOIT: 'HEAD_OF_AERO',
  ILLICIT_TRICK: 'TECHNICAL_DIRECTOR',
};

const PART_PROFILE_ATTR: Record<
  PartType,
  'lowSpeedCorner' | 'highSpeedDownforce' | 'straightTopSpeed' | 'dirtyAirTolerance' | 'coolingEfficiency' | 'tyrePreservation'
> = {
  FRONT_WING: 'lowSpeedCorner',
  REAR_WING: 'straightTopSpeed',
  UNDERFLOOR: 'highSpeedDownforce',
  SIDEPODS: 'coolingEfficiency',
  CHASSIS: 'dirtyAirTolerance',
  SUSPENSION: 'tyrePreservation',
};

const CONCEPT_POOLS: Record<GreyAreaTier, readonly string[]> = {
  LEGAL_LOOPHOLE: [
    'Slot Fleksibel Lantai Venturi',
    'Beam Wing Slot Ganda',
    'Bypass Louver Pendingin',
    'Vortex Fence Duct Rem',
    'Slot Fairing Suspensi',
  ],
  GREY_AREA_EXPLOIT: [
    'Akumulator Aliran Bahan Bakar',
    'Reservoir Oli Sekunder Tersembunyi',
    'Celah Flap Sayap Depan Fleksibel',
    'Pemetaan Deployment ERS Agresif',
    'Bleed Tekanan Ban Tak Terdokumentasi',
  ],
  ILLICIT_TRICK: [
    'Reservoir Ballast Tersembunyi',
    'Dual-Mapping ERS Ilegal',
    'Bypass Saluran Udara Tersegel',
    'Stay Lantai Belum Homologasi',
    'Trik Sensor Terputus',
  ],
};

export interface GreyAreaProposal {
  tier: GreyAreaTier;
  tierLabel: string;
  title: string;
  concept: string;
  partType: PartType;
  partLabel: string;
  sourceRole: GreyAreaSourceRole;
  sourceEngineerId: string;
  sourceEngineerName: string;
  lapGainSec: number;
  subtleHeatPerRace: number;
  fullBlastHeatPerRace: number;
  packagingHeatReductionPct: number;
  riskSummary: string;
  circuitProfileTag: string;
}

export interface GreyAreaActionResult {
  ok: boolean;
  message: string;
}

export interface GreyAreaWhistleblowerInput {
  kind: 'ENGINEER' | 'DRIVER';
  name: string;
  reason: 'POACHED' | 'FIRED_ANGRY' | 'OTHER';
}

export interface GreyAreaRaceDriverResult {
  carId: number;
  teamShort: string;
  isPlayerTeam: boolean;
  position: number;
  gridPosition: number;
  dnf: boolean;
  dsq: boolean;
  crashed: boolean;
  pointsEarned: number;
}

export interface GreyAreaRaceInput {
  seasonYear: number;
  round: number;
  playerTeamId: string;
  results: GreyAreaRaceDriverResult[];
}

export type GreyAreaRaceOutcome = 'NONE' | 'ACTIVE' | 'RUMOR' | 'COPIED' | 'TD' | 'DSQ' | 'WITHDRAWN';

export interface GreyAreaRaceReport {
  processed: boolean;
  outcome: GreyAreaRaceOutcome;
  message: string;
  heatBefore: number;
  heatDelta: number;
  heatAfter: number;
  modeHeat: number;
  inspectionHeat: number;
  crashHeat: number;
  fineUsd?: number;
  constructorPointsCut?: number;
  driverPointsCut?: number;
  atrWtLost?: number;
  atrCfdLost?: number;
}

// ===== Deterministic helpers =====
function hashStr(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededUnit(seed: string): number {
  return (hashStr(seed) % 100000) / 100000;
}

function roundTo(v: number, digits = 2): number {
  return Number(v.toFixed(digits));
}

function absoluteRound(seasonYear: number, round: number): number {
  return seasonYear * 24 + (round - 1);
}

function roleEngineerId(state: CareerStateV2, role: GreyAreaSourceRole): string {
  return state.carEngineers?.[role] ?? '';
}

// ===== 6 Faktor Penentu Ketahuan (Heat Meter) =====
/**
 * Faktor #1 — Clever Packaging: OVR Technical Director & Chief Designer yang tinggi
 * menekan laju Heat per race sebesar 25..40%.
 */
export function cleverPackagingReductionPct(state: CareerStateV2): number {
  const td = getCarEngineerById(roleEngineerId(state, 'TECHNICAL_DIRECTOR'));
  const cd = getCarEngineerById(roleEngineerId(state, 'CHIEF_DESIGNER'));
  const ovrs = [td?.ovr, cd?.ovr].filter((v): v is number => typeof v === 'number');
  const avg = ovrs.length ? ovrs.reduce((a, b) => a + b, 0) / ovrs.length : 75;
  const skill = clampNum((avg - 60) / 35, 0, 1);
  return roundTo(25 + 15 * skill, 1);
}

/** Faktor #2 — laju Heat/race mentah mode pemain sebelum Clever Packaging: SUBTLE 4–7%, FULL BLAST 18–25%. */
export function getGreyAreaModeHeatRate(active: Pick<GreyAreaInnovation, 'mode' | 'subtleHeatPerRace' | 'fullBlastHeatPerRace'>): number {
  return active.mode === 'FULL_BLAST' ? active.fullBlastHeatPerRace : active.subtleHeatPerRace;
}

// ===== Proposal 3 tier dari TD / HoA / Chief Designer =====
function buildProposals(state: CareerStateV2): GreyAreaProposal[] {
  const key = `${state.seasonYear}:R${state.currentRound}:${state.playerTeamId}`;
  const packaging = cleverPackagingReductionPct(state);
  const trioIds = [
    roleEngineerId(state, 'TECHNICAL_DIRECTOR'),
    roleEngineerId(state, 'HEAD_OF_AERO'),
    roleEngineerId(state, 'CHIEF_DESIGNER'),
  ];
  const ovrs = trioIds.map((id) => getCarEngineerById(id)?.ovr ?? 75);
  const avgOvr = ovrs.reduce((a, b) => a + b, 0) / ovrs.length;
  const skillNorm = clampNum((avgOvr - 65) / 30, 0, 1);
  const profile = getCircuitTechnicalProfile(state.currentRound);

  return GREY_AREA_TIER_IDS.map((tier) => {
    const meta = GREY_AREA_TIER_META[tier];
    const role = TIER_SOURCE_ROLE[tier];
    const sourceEngineerId = roleEngineerId(state, role);
    const eng = getCarEngineerById(sourceEngineerId);
    const seed = `grey-proposal:${key}:${tier}:${sourceEngineerId}`;
    const partPool = PART_TYPES;
    const partType = partPool[Math.floor(seededUnit(`${seed}:part`) * partPool.length) % partPool.length];
    const demand = profile.demand[PART_PROFILE_ATTR[partType]] ?? 0.65;
    // Adaptive [TASK-08]: gain tier diskalakan terhadap profil teknis sirkuit ronde aktif.
    const circuitScale = clampNum(0.92 + 0.13 * demand, 0.92, 1.05);
    const baseGain =
      meta.minGainSec +
      (meta.maxGainSec - meta.minGainSec) * (0.2 + 0.5 * skillNorm + 0.3 * seededUnit(`${seed}:gain`));
    const lapGainSec = roundTo(clampNum(baseGain * circuitScale, meta.minGainSec, meta.maxGainSec), 3);
    const subtleHeatPerRace = roundTo(4 + 3 * seededUnit(`${seed}:subtle`), 2);
    const fullBlastHeatPerRace = roundTo(18 + 7 * seededUnit(`${seed}:full`), 2);
    const pool = CONCEPT_POOLS[tier];
    const title = pool[Math.floor(seededUnit(`${seed}:title`) * pool.length) % pool.length];
    return {
      tier,
      tierLabel: meta.label,
      title,
      concept: `${meta.conceptPrefix} · ${PART_TYPE_META[partType].label} · target sirkuit ${profile.tag}`,
      partType,
      partLabel: PART_TYPE_META[partType].label,
      sourceRole: role,
      sourceEngineerId,
      sourceEngineerName: eng?.fullName ?? sourceEngineerId ?? '-',
      lapGainSec,
      subtleHeatPerRace,
      fullBlastHeatPerRace,
      packagingHeatReductionPct: packaging,
      riskSummary: meta.riskSummary,
      circuitProfileTag: profile.tag,
    };
  });
}

/** Tiga proposal inovasi rahasia untuk ronde aktif (deterministik sampai diambil). */
export function getGreyAreaProposals(state: CareerStateV2): GreyAreaProposal[] {
  return buildProposals(state);
}

export function getGreyAreaProposal(state: CareerStateV2, tier: GreyAreaTier): GreyAreaProposal | null {
  return buildProposals(state).find((p) => p.tier === tier) ?? null;
}

// ===== Aksi pemain: ambil inovasi, ganti mode, tarik mundur =====
export function startGreyAreaInnovation(state: CareerStateV2, tier: GreyAreaTier): GreyAreaActionResult {
  const prog = normalizeGreyAreaProgram(state.greyAreaProgram);
  state.greyAreaProgram = prog;
  if (!GREY_AREA_TIER_IDS.includes(tier)) return { ok: false, message: 'Tier inovasi grey-area tidak dikenal.' };
  if (prog.active && prog.active.status === 'ACTIVE') {
    return {
      ok: false,
      message: `Inovasi "${prog.active.title}" masih aktif (Heat ${prog.active.heatPct.toFixed(0)}%). Tarik mundur dulu sebelum mengambil konsep baru.`,
    };
  }
  const proposal = buildProposals(state).find((p) => p.tier === tier);
  if (!proposal) return { ok: false, message: 'Proposal inovasi tidak tersedia.' };

  // Pastikan snapshot staf sudah terinisialisasi sebelum inovasi aktif (whistleblower watch).
  syncGreyAreaStaffWatch(state);
  const freshProg = normalizeGreyAreaProgram(state.greyAreaProgram);
  state.greyAreaProgram = freshProg;

  const startedAbsRound = absoluteRound(state.seasonYear, state.currentRound);
  const copyOffset =
    4 + (Math.floor(seededUnit(`grey-copy:${state.seasonYear}:${state.currentRound}:${tier}:${proposal.sourceEngineerId}`) * 3) % 3);
  const active: GreyAreaInnovation = {
    id: `grey_${tier.toLowerCase()}_${startedAbsRound}_${freshProg.history.length}`,
    tier,
    title: proposal.title,
    concept: proposal.concept,
    partType: proposal.partType,
    sourceRole: proposal.sourceRole,
    sourceEngineerId: proposal.sourceEngineerId,
    sourceEngineerName: proposal.sourceEngineerName,
    lapGainSec: proposal.lapGainSec,
    effectiveLapGainSec: roundTo(proposal.lapGainSec * GREY_AREA_SUBTLE_PACE_FACTOR, 3),
    mode: 'SUBTLE',
    status: 'ACTIVE',
    heatPct: 0,
    startedSeason: state.seasonYear,
    startedRound: state.currentRound,
    startedAbsRound,
    copyAtAbsRound: tier === 'LEGAL_LOOPHOLE' ? startedAbsRound + copyOffset : null,
    subtleHeatPerRace: proposal.subtleHeatPerRace,
    fullBlastHeatPerRace: proposal.fullBlastHeatPerRace,
    packagingHeatReductionPct: proposal.packagingHeatReductionPct,
    rumorMailSent: false,
    roundsActive: 0,
  };
  freshProg.active = active;
  const modeNote = `SUBTLE +${proposal.subtleHeatPerRace.toFixed(1)}%/race · FULL BLAST +${proposal.fullBlastHeatPerRace.toFixed(1)}%/race`;
  return {
    ok: true,
    message: `${GREY_AREA_TIER_META[tier].shortLabel} aktif: "${proposal.title}" (${proposal.partLabel}) +${proposal.lapGainSec.toFixed(2)} dtk/lap · ${modeNote} · Clever Packaging −${proposal.packagingHeatReductionPct.toFixed(0)}% Heat.`,
  };
}

export function setGreyAreaMode(state: CareerStateV2, mode: GreyAreaMode): GreyAreaActionResult {
  const prog = normalizeGreyAreaProgram(state.greyAreaProgram);
  state.greyAreaProgram = prog;
  const active = prog.active;
  if (!active || active.status !== 'ACTIVE') return { ok: false, message: 'Tidak ada inovasi grey-area aktif.' };
  if (mode !== 'SUBTLE' && mode !== 'FULL_BLAST') return { ok: false, message: 'Mode grey-area tidak dikenal.' };
  active.mode = mode;
  active.effectiveLapGainSec = roundTo(active.lapGainSec * (mode === 'FULL_BLAST' ? 1 : GREY_AREA_SUBTLE_PACE_FACTOR), 3);
  const rawRate = getGreyAreaModeHeatRate(active);
  const effRate = roundTo(rawRate * (1 - active.packagingHeatReductionPct / 100), 2);
  return {
    ok: true,
    message:
      mode === 'SUBTLE'
        ? `SUBTLE MODE: aktif saat Q3/overtake saja (+${effRate.toFixed(1)}% Heat/race setelah Clever Packaging).`
        : `FULL BLAST: aktif tiap lap (+${active.effectiveLapGainSec.toFixed(2)} dtk/lap, tetapi +${effRate.toFixed(1)}% Heat/race setelah Clever Packaging).`,
  };
}

/** Faktor #6a — tarik mundur sukarela saat rumor Heat >= 65%: selamat dari DSQ/TD. */
export function withdrawGreyAreaInnovation(state: CareerStateV2): GreyAreaActionResult {
  const prog = normalizeGreyAreaProgram(state.greyAreaProgram);
  state.greyAreaProgram = prog;
  const active = prog.active;
  if (!active || active.status !== 'ACTIVE') return { ok: false, message: 'Tidak ada inovasi grey-area aktif.' };
  if (active.heatPct < GREY_AREA_WITHDRAW_HEAT_THRESHOLD) {
    return {
      ok: false,
      message: `Belum ada rumor FIA (Heat ${active.heatPct.toFixed(0)}% < ${GREY_AREA_WITHDRAW_HEAT_THRESHOLD}%). Tarik mundur sukarela hanya tersedia saat investigasi memanas.`,
    };
  }
  const note = `Tarik mundur sukarela pada Heat ${active.heatPct.toFixed(0)}% — aman dari DSQ/TD FIA.`;
  archiveActive(prog, active, 'WITHDRAWN', note, state.seasonYear, state.currentRound);
  addInboxEmail(state, {
    from: 'FIA Technical Delegate',
    role: 'Grey Area Investigation',
    subject: `GREY AREA WITHDRAWN · ${active.title} · AMAN DARI DSQ/TD`,
    body: `Tim menarik "${active.title}" (${PART_TYPE_META[active.partType].label}) secara sukarela pada Heat ${active.heatPct.toFixed(0)}%. FIA menutup investigasi: tim selamat dari DSQ balapan, Technical Directive paksa, denda, dan potongan ATR. Bonus performa inovasi langsung dicabut mulai sesi berikutnya.`,
    tag: 'FIA',
  });
  return {
    ok: true,
    message: `Inovasi "${active.title}" ditarik mundur sukarela pada Heat ${active.heatPct.toFixed(0)}% — selamat dari DSQ/TD!`,
  };
}

// ===== Faktor #5 — Whistleblower staf (engineer/driver dibajak atau dipecat dalam kondisi marah) =====
export function triggerGreyAreaWhistleblower(state: CareerStateV2, input: GreyAreaWhistleblowerInput): GreyAreaActionResult {
  const prog = normalizeGreyAreaProgram(state.greyAreaProgram);
  state.greyAreaProgram = prog;
  const active = prog.active;
  if (!active || active.status !== 'ACTIVE') {
    return { ok: false, message: 'Tidak ada inovasi grey-area aktif; laporan whistleblower tidak berdampak.' };
  }
  active.heatPct = roundTo(clampNum(active.heatPct + GREY_AREA_WHISTLEBLOWER_HEAT_PCT, 0, 100), 1);
  const reasonLabel =
    input.reason === 'POACHED'
      ? 'dibajak tim rival'
      : input.reason === 'FIRED_ANGRY'
        ? 'dipecat dalam kondisi marah'
        : 'membocorkan rahasia tim';
  addInboxEmail(state, {
    from: 'Whistleblower Hotline FIA',
    role: 'Staff Leak',
    subject: `WHISTLEBLOWER LEAK · ${input.kind === 'ENGINEER' ? 'Engineer' : 'Driver'} ${input.name}`,
    body: `${input.kind === 'ENGINEER' ? 'Engineer' : 'Driver'} ${input.name} ${reasonLabel} dan membocorkan detail "${active.title}" (${PART_TYPE_META[active.partType].label}) ke FIA/rival. Heat Meter naik +${GREY_AREA_WHISTLEBLOWER_HEAT_PCT}% menjadi ${active.heatPct.toFixed(0)}%.`,
    tag: 'FIA',
  });
  const rumor = maybeSendRumorMail(state, active);
  return {
    ok: true,
    message: `Whistleblower: ${input.name} ${reasonLabel} · Heat +${GREY_AREA_WHISTLEBLOWER_HEAT_PCT}% → ${active.heatPct.toFixed(0)}%${rumor ? ' · rumor FIA masuk Inbox' : ''}.`,
  };
}

/**
 * Pantau perubahan roster (engineer inti atau driver) sejak snapshot terakhir.
 * Pergantian staf saat inovasi aktif otomatis dianggap kebocoran whistleblower.
 */
export function syncGreyAreaStaffWatch(state: CareerStateV2): boolean {
  const prog = normalizeGreyAreaProgram(state.greyAreaProgram);
  state.greyAreaProgram = prog;
  const currentEngineers: Record<string, string> = {
    TECHNICAL_DIRECTOR: state.carEngineers?.TECHNICAL_DIRECTOR ?? '',
    HEAD_OF_AERO: state.carEngineers?.HEAD_OF_AERO ?? '',
    CHIEF_DESIGNER: state.carEngineers?.CHIEF_DESIGNER ?? '',
  };
  const currentDrivers: Record<string, string> = {
    car1: state.activeSeats?.car1DriverId ?? '',
    car2: state.activeSeats?.car2DriverId ?? '',
  };
  if (!prog.staffWatch.initialized) {
    prog.staffWatch = { engineers: { ...currentEngineers }, drivers: { ...currentDrivers }, initialized: true };
    return true;
  }
  const leaks: Array<{ kind: 'ENGINEER' | 'DRIVER'; name: string }> = [];
  let snapshotChanged = false;
  for (const [role, oldId] of Object.entries(prog.staffWatch.engineers)) {
    const newId = currentEngineers[role] ?? '';
    if (oldId && oldId !== newId) {
      leaks.push({ kind: 'ENGINEER', name: getCarEngineerById(oldId)?.fullName ?? oldId });
    }
  }
  for (const [seat, oldId] of Object.entries(prog.staffWatch.drivers)) {
    const newId = currentDrivers[seat] ?? '';
    if (oldId && oldId !== newId) {
      leaks.push({ kind: 'DRIVER', name: getDriverDbById(oldId)?.fullName ?? oldId });
    }
  }
  for (const key of Object.keys(currentEngineers)) {
    if (prog.staffWatch.engineers[key] !== currentEngineers[key]) snapshotChanged = true;
  }
  for (const key of Object.keys(currentDrivers)) {
    if (prog.staffWatch.drivers[key] !== currentDrivers[key]) snapshotChanged = true;
  }
  if (snapshotChanged) {
    prog.staffWatch.engineers = { ...currentEngineers };
    prog.staffWatch.drivers = { ...currentDrivers };
  }
  let mutated = snapshotChanged;
  if (leaks.length > 0 && prog.active && prog.active.status === 'ACTIVE') {
    for (const leak of leaks) {
      const res = triggerGreyAreaWhistleblower(state, { kind: leak.kind, name: leak.name, reason: 'POACHED' });
      if (res.ok) mutated = true;
    }
  }
  return mutated;
}

// ===== Faktor #6b — protes tim AI dengan lonjakan kecepatan mencurigakan ($500k) =====
function teamPaceIndex(profile: unknown): number {
  if (!profile || typeof profile !== 'object') return 0;
  const p = profile as Record<string, unknown>;
  const keys = [
    'lowSpeedCorner',
    'highSpeedDownforce',
    'straightTopSpeed',
    'dirtyAirTolerance',
    'coolingEfficiency',
    'tyrePreservation',
  ];
  const vals = keys.map((k) => Number(p[k])).filter((v) => Number.isFinite(v));
  if (vals.length === 0) return 0;
  return roundTo(vals.reduce((a, b) => a + b, 0) / vals.length, 4);
}

export function refreshGreyAreaRivalWatch(state: CareerStateV2): boolean {
  const prog = normalizeGreyAreaProgram(state.greyAreaProgram);
  state.greyAreaProgram = prog;
  let mutated = false;
  const ratings = state.rivalTeamRatings ?? {};
  for (const [teamShort, profile] of Object.entries(ratings)) {
    if (teamShort === state.playerTeamId) continue;
    const idx = teamPaceIndex(profile);
    if (idx <= 0) continue;
    const baseRaw = prog.rivalPaceBaseline[teamShort];
    if (baseRaw === undefined || !Number.isFinite(baseRaw)) {
      prog.rivalPaceBaseline[teamShort] = idx;
      mutated = true;
      continue;
    }
    if (baseRaw > 0) {
      const jumpPct = ((idx - baseRaw) / baseRaw) * 100;
      if (jumpPct >= GREY_AREA_PACE_JUMP_THRESHOLD_PCT) {
        const existing = prog.suspiciousRivals.find((r) => r.teamShort === teamShort);
        if (existing) {
          existing.jumpPct = roundTo(Math.max(existing.jumpPct, jumpPct), 1);
          existing.detectedSeason = state.seasonYear;
          existing.detectedRound = state.currentRound;
        } else {
          prog.suspiciousRivals.push({
            teamShort,
            jumpPct: roundTo(jumpPct, 1),
            detectedSeason: state.seasonYear,
            detectedRound: state.currentRound,
          });
        }
        prog.suspiciousRivals = prog.suspiciousRivals.slice(0, 12);
        mutated = true;
      }
    }
    if (Math.abs(baseRaw - idx) > 0.00005) {
      prog.rivalPaceBaseline[teamShort] = idx;
      mutated = true;
    }
  }
  return mutated;
}

export function getSuspiciousRivals(state: CareerStateV2): GreyAreaProgramState['suspiciousRivals'] {
  return normalizeGreyAreaProgram(state.greyAreaProgram).suspiciousRivals;
}

export function protestSuspiciousRival(state: CareerStateV2, teamShort: string): GreyAreaActionResult {
  const prog = normalizeGreyAreaProgram(state.greyAreaProgram);
  state.greyAreaProgram = prog;
  const suspicious = prog.suspiciousRivals.find((r) => r.teamShort === teamShort);
  if (!suspicious) {
    return { ok: false, message: `Tidak ada lonjakan pace mencurigakan dari ${teamShort} untuk diprotes.` };
  }
  if (state.balanceUsd < GREY_AREA_PROTEST_FEE_USD) {
    return {
      ok: false,
      message: `Kas tidak cukup untuk biaya protes $${(GREY_AREA_PROTEST_FEE_USD / 1000).toFixed(0)}k (saldo $${state.balanceUsd.toFixed(0)}).`,
    };
  }
  recordExpenditure(state, GREY_AREA_PROTEST_FEE_USD, 'OPERATIONS', false);
  const roll = seededUnit(`grey-protest:${state.seasonYear}:${state.currentRound}:${teamShort}:${suspicious.jumpPct}`);
  const upheld = roll < GREY_AREA_PROTEST_UPHELD_CHANCE;
  if (upheld) {
    const profile = state.rivalTeamRatings[teamShort] as unknown as Record<string, number> | undefined;
    if (profile) {
      for (const key of [
        'lowSpeedCorner',
        'highSpeedDownforce',
        'straightTopSpeed',
        'dirtyAirTolerance',
        'coolingEfficiency',
        'tyrePreservation',
      ]) {
        if (typeof profile[key] === 'number') {
          profile[key] = roundTo(clampNum(profile[key] * 0.97, 0.85, 1.18), 4);
        }
      }
      prog.rivalPaceBaseline[teamShort] = teamPaceIndex(profile);
    }
  }
  prog.suspiciousRivals = prog.suspiciousRivals.filter((r) => r.teamShort !== teamShort);
  prog.protests.unshift({
    season: state.seasonYear,
    round: state.currentRound,
    teamShort,
    feeUsd: GREY_AREA_PROTEST_FEE_USD,
    outcome: upheld ? 'UPHELD' : 'REJECTED',
    dateIso: state.currentDateIso,
  });
  prog.protests = prog.protests.slice(0, 20);
  addInboxEmail(state, {
    from: 'FIA Protest Tribunal',
    role: 'Technical Protest',
    subject: `PROTES TIM AI · ${teamShort} · ${upheld ? 'DITERIMA' : 'DITOLAK'}`,
    body: `Protes resmi tim terhadap lonjakan pace ${teamShort} (+${suspicious.jumpPct.toFixed(1)}%) diajukan dengan biaya $${(GREY_AREA_PROTEST_FEE_USD / 1000).toFixed(0)}k. Putusan FIA: ${
      upheld
        ? `DITERIMA — ditemukan pelanggaran pada paket upgrade ${teamShort}; performa mereka dipangkas 3% untuk seri berikutnya.`
        : 'DITOLAK — upgrade dinyatakan sesuai regulasi; biaya protes hangus.'
    }`,
    tag: 'FIA',
  });
  return {
    ok: true,
    message: `Protes ${teamShort} ($500k) ${upheld ? 'DITERIMA — pace rival dipangkas 3%' : 'DITOLAK — biaya hangus'}.`,
  };
}

// ===== Retensi & rumor Inbox =====
function archiveActive(
  prog: GreyAreaProgramState,
  active: GreyAreaInnovation,
  status: GreyAreaInnovationStatus,
  note: string,
  endedSeason: number,
  endedRound: number,
): void {
  const archived: GreyAreaInnovation = { ...active, status, note, endedSeason, endedRound };
  prog.history.unshift(archived);
  prog.history = prog.history.slice(0, 16);
  prog.active = null;
}

function maybeSendRumorMail(state: CareerStateV2, active: GreyAreaInnovation): boolean {
  if (active.rumorMailSent) return false;
  if (active.heatPct < GREY_AREA_WITHDRAW_HEAT_THRESHOLD) return false;
  active.rumorMailSent = true;
  addInboxEmail(state, {
    from: 'FIA Technical Delegate',
    role: 'Grey Area Investigation',
    subject: `${GREY_AREA_RUMOR_MAIL_PREFIX} · HEAT ${active.heatPct.toFixed(0)}% · ${active.title}`,
    body: `Rumor investigasi FIA: Heat Meter inovasi "${active.title}" (${GREY_AREA_TIER_META[active.tier].label}) sudah ${active.heatPct.toFixed(0)}% (ambang rumor ${GREY_AREA_WITHDRAW_HEAT_THRESHOLD}%). ${GREY_AREA_TIER_META[active.tier].riskSummary}. Selama rumor aktif, pengawas FIA dapat memeriksa Parc Fermé, telemetri, dan foto kolong mobil kapan saja. TARIK MUNDUR SUKARELA sekarang dari tombol di Inbox ini untuk mencabut inovasi dan selamat dari DSQ/TD — jika diabaikan, sanksi dieksekusi pada akhir balapan berikutnya.`,
    tag: 'FIA',
  });
  return true;
}

// ===== Rollover musim & maintenance hook idempoten (dipanggil gameMenu.render) =====
export function ensureGreyAreaState(state: CareerStateV2): boolean {
  const prog = normalizeGreyAreaProgram(state.greyAreaProgram);
  state.greyAreaProgram = prog;
  let mutated = false;
  if (prog.lastSeenSeason === 0) {
    prog.lastSeenSeason = state.seasonYear;
    mutated = true;
  } else if (prog.lastSeenSeason !== state.seasonYear) {
    const newlyBanned: PartType[] = [];
    if (prog.active && prog.active.status === 'ACTIVE' && prog.active.tier === 'LEGAL_LOOPHOLE') {
      const act = prog.active;
      archiveActive(
        prog,
        act,
        'BANNED_NEXT_SEASON',
        `Legal Loophole dilarang FIA mulai musim ${state.seasonYear}.`,
        state.seasonYear,
        state.currentRound,
      );
      newlyBanned.push(act.partType);
      addInboxEmail(state, {
        from: 'FIA Technical Department',
        role: 'Regulations',
        subject: `BANNED NEXT SEASON · ${PART_TYPE_META[act.partType].label} · ${act.title}`,
        body: `Legal Loophole "${act.title}" pada ${PART_TYPE_META[act.partType].label} resmi ditutup regulasi musim ${state.seasonYear}. Konsep dilarang mulai musim ini dan bonus performa inovasi dicabut.`,
        tag: 'FIA',
      });
    }
    prog.bannedNextSeasonParts = newlyBanned;
    prog.lastSeenSeason = state.seasonYear;
    mutated = true;
  }
  if (
    prog.active &&
    prog.active.status === 'ACTIVE' &&
    prog.active.heatPct >= GREY_AREA_WITHDRAW_HEAT_THRESHOLD &&
    !prog.active.rumorMailSent
  ) {
    if (maybeSendRumorMail(state, prog.active)) mutated = true;
  }
  if (syncGreyAreaStaffWatch(state)) mutated = true;
  if (refreshGreyAreaRivalWatch(state)) mutated = true;
  return mutated;
}

// ===== Pemrosesan akhir balapan (dipanggil recordRaceResult sebelum save) =====
function applyTechnicalDirective(
  state: CareerStateV2,
  prog: GreyAreaProgramState,
  active: GreyAreaInnovation,
  seasonYear: number,
  round: number,
): void {
  const partLabel = PART_TYPE_META[active.partType].label;
  archiveActive(
    prog,
    active,
    'BANNED_TD',
    `Technical Directive FIA: ${partLabel} diharamkan mulai R${round}.`,
    seasonYear,
    round,
  );
  prog.tdBannedParts.unshift({ partType: active.partType, season: seasonYear, round, title: active.title });
  prog.tdBannedParts = prog.tdBannedParts.slice(0, 12);
  addInboxEmail(state, {
    from: 'FIA Technical Department',
    role: 'Technical Directive',
    subject: `TECHNICAL DIRECTIVE · ${partLabel.toUpperCase()} DIHARAMKAN · ${active.title}`,
    body: `FIA menerbitkan Technical Directive tengah musim setelah investigasi Heat ${active.heatPct.toFixed(0)}%: konsep "${active.title}" pada ${partLabel} dinyatakan ilegal dan part langsung diharamkan mulai R${round}. Bonus performa inovasi dicabut; desain wajib dikembalikan ke konfigurasi legal.`,
    tag: 'FIA',
  });
}

interface IllicitPenaltyResult {
  fineUsd: number;
  constructorPointsCut: number;
  driverPointsCut: number;
  atrWtLost: number;
  atrCfdLost: number;
}

function applyIllicitDsq(
  state: CareerStateV2,
  prog: GreyAreaProgramState,
  active: GreyAreaInnovation,
  input: GreyAreaRaceInput,
  seasonYear: number,
  round: number,
): IllicitPenaltyResult {
  const seed = `${seasonYear}:R${round}:${active.id}:dsq`;
  const rawFine =
    GREY_AREA_ILLICIT_FINE_MIN_USD +
    (GREY_AREA_ILLICIT_FINE_MAX_USD - GREY_AREA_ILLICIT_FINE_MIN_USD) * seededUnit(`${seed}:fine`);
  const fineUsd = Math.round(rawFine / 250_000) * 250_000;
  recordExpenditure(state, fineUsd, 'OPERATIONS', false);

  const mine = input.results.filter((r) => r.isPlayerTeam);
  let driverPointsCut = 0;
  for (const r of mine) {
    const cut = Math.max(0, Math.round(r.pointsEarned));
    if (cut <= 0) continue;
    const prev = state.driverPoints[r.carId] ?? 0;
    const after = Math.max(0, prev - cut);
    state.driverPoints[r.carId] = after;
    driverPointsCut += prev - after;
  }
  const prevTeam = state.teamPoints[input.playerTeamId] ?? 0;
  const targetCut = driverPointsCut + GREY_AREA_ILLICIT_CONSTRUCTOR_POINTS_PENALTY;
  const afterTeam = Math.max(0, prevTeam - targetCut);
  state.teamPoints[input.playerTeamId] = afterTeam;
  const constructorPointsCut = prevTeam - afterTeam;

  const atr = state.atrState;
  const atrWtLost = Math.round(atr.remainingWtRuns * (GREY_AREA_ILLICIT_ATR_CUT_PCT / 100));
  const atrCfdLost = Math.round(atr.remainingCfdRuns * (GREY_AREA_ILLICIT_ATR_CUT_PCT / 100));
  atr.remainingWtRuns = Math.max(0, atr.remainingWtRuns - atrWtLost);
  atr.remainingCfdRuns = Math.max(0, atr.remainingCfdRuns - atrCfdLost);

  archiveActive(
    prog,
    active,
    'DSQ_ILLICIT',
    `DSQ balapan R${round} + denda $${(fineUsd / 1_000_000).toFixed(2)}M + potong ${constructorPointsCut} poin Konstruktor + −${GREY_AREA_ILLICIT_ATR_CUT_PCT}% ATR.`,
    seasonYear,
    round,
  );
  addInboxEmail(state, {
    from: 'FIA Stewards & Cost Cap Administration',
    role: 'Disqualification',
    subject: `DSQ + DENDA $${(fineUsd / 1_000_000).toFixed(2)}M · ${active.title} · ${PART_TYPE_META[active.partType].label}`,
    body: `Setelah rumor Heat ${active.heatPct.toFixed(0)}% diabaikan, FIA mengeksekusi sanksi kecurangan Illicit Trick "${active.title}" pada ${PART_TYPE_META[active.partType].label}: (1) DSQ dari balapan R${round}; (2) denda $${(fineUsd / 1_000_000).toFixed(2)}M; (3) potongan poin Konstruktor ${constructorPointsCut} poin (${driverPointsCut} poin balapan + ${GREY_AREA_ILLICIT_CONSTRUCTOR_POINTS_PENALTY} penalti); (4) alokasi ATR periode berjalan dipotong ${GREY_AREA_ILLICIT_ATR_CUT_PCT}% (−${atrWtLost} WT run, −${atrCfdLost} CFD item). Bonus performa inovasi dicabut permanen.`,
    tag: 'FIA',
  });
  return { fineUsd, constructorPointsCut, driverPointsCut, atrWtLost, atrCfdLost };
}

export function processGreyAreaRaceEnd(state: CareerStateV2, input: GreyAreaRaceInput): GreyAreaRaceReport {
  const prog = normalizeGreyAreaProgram(state.greyAreaProgram);
  state.greyAreaProgram = prog;
  const key = `${input.seasonYear}-R${input.round}`;
  const emptyReport: GreyAreaRaceReport = {
    processed: false,
    outcome: 'NONE',
    message: '',
    heatBefore: 0,
    heatDelta: 0,
    heatAfter: 0,
    modeHeat: 0,
    inspectionHeat: 0,
    crashHeat: 0,
  };
  if (prog.lastRaceProcessedKey === key) return emptyReport;
  prog.lastRaceProcessedKey = key;

  const active = prog.active;
  if (!active || active.status !== 'ACTIVE') return { ...emptyReport, processed: true };

  const heatBefore = active.heatPct;
  const currentSerial = absoluteRound(input.seasonYear, input.round);

  // Legal Loophole: ditiru rival 4–6 seri setelah diambil.
  if (active.tier === 'LEGAL_LOOPHOLE' && active.copyAtAbsRound !== null && currentSerial >= active.copyAtAbsRound) {
    archiveActive(
      prog,
      active,
      'COPIED',
      `Ditiru rival setelah 4–6 seri (R${input.round}).`,
      input.seasonYear,
      input.round,
    );
    addInboxEmail(state, {
      from: 'Technical Intelligence Desk',
      role: 'Rival Copycat',
      subject: `RIVAL COPIED · ${active.title}`,
      body: `Tim rival berhasil menjiplak Legal Loophole "${active.title}" pada ${PART_TYPE_META[active.partType].label} setelah 4–6 seri beredar. Keunggulan eksklusif +${active.lapGainSec.toFixed(2)} dtk/lap hilang mulai balapan berikutnya.`,
      tag: 'R&D',
    });
    return {
      ...emptyReport,
      processed: true,
      outcome: 'COPIED',
      message: `Rival meniru inovasi legal "${active.title}" — bonus +${active.lapGainSec.toFixed(2)} dtk/lap hilang.`,
      heatBefore,
      heatAfter: heatBefore,
    };
  }

  // Faktor #2 — mode pemain & Faktor #1 — Clever Packaging.
  const rawModeRate = getGreyAreaModeHeatRate(active);
  const modeHeat = roundTo(rawModeRate * (1 - active.packagingHeatReductionPct / 100), 2);

  // Faktor #3 — inspeksi Podium Parc Fermé (P1–P3 / Pole).
  const mine = input.results.filter((r) => r.isPlayerTeam);
  const podiumOrPole =
    mine.some((r) => !r.dnf && !r.dsq && r.position >= 1 && r.position <= 3) ||
    mine.some((r) => r.gridPosition === 1);
  const inspectionHeat = podiumOrPole
    ? roundTo(
        GREY_AREA_PODIUM_INSPECTION_MIN_PCT +
          (GREY_AREA_PODIUM_INSPECTION_MAX_PCT - GREY_AREA_PODIUM_INSPECTION_MIN_PCT) *
            seededUnit(`${input.seasonYear}:R${input.round}:${active.id}:parcFerme`),
        2,
      )
    : 0;

  // Faktor #4 — crash di trek & diangkat Crane (+35% × durabilitas build berat; Lightweight lebih rapuh).
  const crashed = mine.some((r) => r.crashed || (r.dnf && !r.dsq));
  const buildMeta = CAR_WEIGHT_BUILD_META[normalizeWeightProgram(state.weightProgram).buildChoice];
  const crashHeat = crashed ? roundTo(GREY_AREA_CRASH_HEAT_PCT * buildMeta.mechDmgMult, 2) : 0;

  const heatDelta = roundTo(modeHeat + inspectionHeat + crashHeat, 2);
  const heatAfter = roundTo(clampNum(heatBefore + heatDelta, 0, 100), 2);
  active.heatPct = heatAfter;
  active.roundsActive += 1;

  // Faktor #6 — rumor di Heat >= 65%, lalu sanksi jika diabaikan sampai balapan berikutnya.
  if (heatAfter >= GREY_AREA_WITHDRAW_HEAT_THRESHOLD) {
    if (!active.rumorMailSent) {
      maybeSendRumorMail(state, active);
      return {
        processed: true,
        outcome: 'RUMOR',
        message: `Heat Meter ${heatAfter.toFixed(0)}% (≥ ${GREY_AREA_WITHDRAW_HEAT_THRESHOLD}%) — rumor FIA masuk Inbox. Tarik mundur sukarela sebelum balapan berikutnya atau hadapi ${GREY_AREA_TIER_META[active.tier].shortLabel === 'ILLICIT TRICK' ? 'DSQ' : active.tier === 'GREY_AREA_EXPLOIT' ? 'TD' : 'larangan musim depan'}!`,
        heatBefore,
        heatDelta,
        heatAfter,
        modeHeat,
        inspectionHeat,
        crashHeat,
      };
    }
    if (active.tier === 'GREY_AREA_EXPLOIT') {
      applyTechnicalDirective(state, prog, active, input.seasonYear, input.round);
      return {
        processed: true,
        outcome: 'TD',
        message: `Technical Directive FIA: ${PART_TYPE_META[active.partType].label} dari "${active.title}" diharamkan! Bonus inovasi dicabut.`,
        heatBefore,
        heatDelta,
        heatAfter,
        modeHeat,
        inspectionHeat,
        crashHeat,
      };
    }
    if (active.tier === 'ILLICIT_TRICK') {
      const pen = applyIllicitDsq(state, prog, active, input, input.seasonYear, input.round);
      return {
        processed: true,
        outcome: 'DSQ',
        message: `DSQ balapan + denda $${(pen.fineUsd / 1_000_000).toFixed(2)}M + potong ${pen.constructorPointsCut} poin Konstruktor + −${GREY_AREA_ILLICIT_ATR_CUT_PCT}% ATR!`,
        heatBefore,
        heatDelta,
        heatAfter,
        modeHeat,
        inspectionHeat,
        crashHeat,
        fineUsd: pen.fineUsd,
        constructorPointsCut: pen.constructorPointsCut,
        driverPointsCut: pen.driverPointsCut,
        atrWtLost: pen.atrWtLost,
        atrCfdLost: pen.atrCfdLost,
      };
    }
    // LEGAL_LOOPHOLE: 100% legal musim ini (tidak ada DSQ/TD) — tetap tercatat rumor.
    return {
      processed: true,
      outcome: 'RUMOR',
      message: `Heat Meter ${heatAfter.toFixed(0)}% (Legal Loophole) — rumor FIA masuk Inbox; inovasi tetap legal musim ini.`,
      heatBefore,
      heatDelta,
      heatAfter,
      modeHeat,
      inspectionHeat,
      crashHeat,
    };
  }

  return {
    processed: true,
    outcome: 'ACTIVE',
    message: `Heat Meter naik +${heatDelta.toFixed(1)}% → ${heatAfter.toFixed(0)}% (mode ${roundTo(modeHeat, 1)}%${podiumOrPole ? ` · inspeksi podium/pole +${roundTo(inspectionHeat, 1)}%` : ''}${crashed ? ` · crash/crane +${roundTo(crashHeat, 1)}%` : ''}).`,
    heatBefore,
    heatDelta,
    heatAfter,
    modeHeat,
    inspectionHeat,
    crashHeat,
  };
}
