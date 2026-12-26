import { getDriverDbById } from '../data/driversDatabase';
import { getCarEngineerById } from '../data/engineersDatabase';
import { cutAiTeamPace, revokeAiGreyArea, teamConstructorRank } from './aiTeamPrincipal';
import { getCircuitTechnicalProfile } from './carDevelopment';
import {
  CAR_WEIGHT_BUILD_META,
  GREY_AREA_SUBTLE_PACE_FACTOR,
  GREY_AREA_TIER_IDS,
  PADDOCK_TENSION_MAX,
  PART_TYPES,
  PART_TYPE_META,
  addDaysIso,
  addInboxEmail,
  adjustBoardConfidence,
  adjustTeamReputation,
  clampNum,
  daysBetweenIso,
  getActiveRegulationModifiers,
  normalizeGreyAreaProgram,
  normalizeWeightProgram,
  recordExpenditure,
  type CareerStateV2,
  type GreyAreaDiscovery,
  type GreyAreaInnovation,
  type GreyAreaInnovationStatus,
  type GreyAreaMode,
  type GreyAreaProgramState,
  type GreyAreaSourceRole,
  type GreyAreaSpyReason,
  type GreyAreaSuspiciousRival,
  type GreyAreaTier,
  type PaddockTension,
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
/** V4-14: peluang protes diterima — rival benar memakai grey-area vs upgrade legal biasa. */
export const GREY_AREA_PROTEST_CHANCE_REAL: readonly [number, number] = [0.7, 0.85];
export const GREY_AREA_PROTEST_CHANCE_LEGAL: readonly [number, number] = [0.15, 0.25];
/** Denda ILLICIT dibatasi sebagian kas agar tim kecil tidak langsung bangkrut. */
export const GREY_AREA_ILLICIT_FINE_CASH_SHARE = 0.35;
export const GREY_AREA_ILLICIT_FINE_FLOOR_USD = 1_500_000;

// ===== V4-14: Eureka, klarifikasi FIA, Hunt Loophole, Spy Photographer & Technical Query =====
export const GREY_AREA_DISCOVERY_DAYS = 7;
export const GREY_AREA_DISCOVERY_SEASON_MAX = 4;
export const GREY_AREA_HUNT_COST_USD = 500_000;
export const GREY_AREA_HUNT_COOLDOWN_DAYS = 45;
export const GREY_AREA_SPY_TRIGGER_HEAT = 40;
export const GREY_AREA_SPY_DAYS = 5;
export const GREY_AREA_DECOY_COST_USD = 400_000;
export const GREY_AREA_INSPECTION_MIN_HEAT = 45;
export const GREY_AREA_QUERY_COST_USD = 150_000;
export const GREY_AREA_QUERY_COOLDOWN_DAYS = 21;
export const EUREKA_MAIL_PREFIX = 'EUREKA!';
export const FIA_DIRECTIVE_MAIL_PREFIX = 'FIA TECHNICAL DIRECTIVE';
/** Tanpa temuan selama ini, engineer pasti membawa satu konsep (menjamin minimal 2x/musim). */
const DISCOVERY_PITY_DAYS = 130;
const DISCOVERY_GAP_DAYS = 42;
const DISCOVERY_GAP_GOLDEN_DAYS = 28;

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
    riskSummary: 'Risiko DSQ balapan + denda $15M–$30M (maks 35% kas) + potong poin Konstruktor + −20% ATR',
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

const NEW_ERA_CONCEPTS: readonly { title: string; partType: PartType }[] = [
  { title: 'Double Diffuser Generasi Baru', partType: 'UNDERFLOOR' },
  { title: 'Kemudi Dua Sumbu', partType: 'SUSPENSION' },
  { title: 'Blown Beam Wing Era Baru', partType: 'REAR_WING' },
  { title: 'Sidepod Tekanan Rendah', partType: 'SIDEPODS' },
];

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
function buildProposals(state: CareerStateV2, dateIso = ''): GreyAreaProposal[] {
  const key = `${state.seasonYear}:R${state.currentRound}:${state.playerTeamId}${dateIso && `:${dateIso}`}`;
  const grey = state.greyAreaProgram;
  const banned = new Set<PartType>([
    ...(grey?.bannedNextSeasonParts ?? []),
    ...(grey?.tdBannedParts ?? []).filter((b) => b.season === state.seasonYear).map((b) => b.partType),
  ]);
  const legalParts = PART_TYPES.filter((p) => !banned.has(p));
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
    const partPool = dateIso && legalParts.length ? legalParts : PART_TYPES;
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

// ===== V4-14: Eureka Discovery =====
function getProgram(state: CareerStateV2): GreyAreaProgramState {
  const prog = normalizeGreyAreaProgram(state.greyAreaProgram);
  state.greyAreaProgram = prog;
  return prog;
}

function trioOvrs(state: CareerStateV2): number[] {
  return (['TECHNICAL_DIRECTOR', 'HEAD_OF_AERO', 'CHIEF_DESIGNER'] as const).map(
    (role) => getCarEngineerById(roleEngineerId(state, role))?.ovr ?? 75,
  );
}

/** Kemampuan menemukan celah 0..1: 70% OVR TD/HoA/CD, 30% level Design Centre & Wind Tunnel. */
export function discoverySkill(state: CareerStateV2): number {
  const ovrs = trioOvrs(state);
  const avg = ovrs.reduce((a, b) => a + b, 0) / ovrs.length;
  const lvl = ((state.facilities?.designCentre?.lvl ?? 3) + (state.facilities?.windTunnel?.lvl ?? 3)) / 2;
  return clampNum(0.7 * clampNum((avg - 65) / 30, 0, 1) + 0.3 * clampNum((lvl - 1) / 4, 0, 1), 0, 1);
}

/** Golden Window: paruh awal musim (R1–R12) saat aturan baru mulai berlaku (termasuk era 2026). */
export function isGoldenWindow(state: CareerStateV2): boolean {
  if (state.currentRound > 12) return false;
  return state.seasonYear === 2026 || getActiveRegulationModifiers(state).labels.length > 0;
}

function createDiscovery(state: CareerStateV2, dateIso: string): GreyAreaDiscovery {
  const seed = `eureka:${state.playerTeamId}:${dateIso}`;
  const golden = isGoldenWindow(state);
  const newEra = golden && Math.max(...trioOvrs(state)) >= 85 && seededUnit(`${seed}:era`) < 0.6;
  const roll = seededUnit(`${seed}:tier`);
  const tier: GreyAreaTier = newEra || roll < 0.45 ? 'LEGAL_LOOPHOLE' : roll < 0.85 ? 'GREY_AREA_EXPLOIT' : 'ILLICIT_TRICK';
  const p = buildProposals(state, dateIso)[GREY_AREA_TIER_IDS.indexOf(tier)];
  const lapGainSec = newEra
    ? roundTo(0.25 + 0.1 * (0.5 * discoverySkill(state) + 0.5 * seededUnit(`${seed}:gain`)), 3)
    : p.lapGainSec;
  const era = newEra ? NEW_ERA_CONCEPTS[Math.floor(seededUnit(`${seed}:title`) * NEW_ERA_CONCEPTS.length)] : null;
  const size = clampNum((lapGainSec - 0.15) / 0.4, 0, 1);
  return {
    id: `eureka_${dateIso}`,
    tier,
    title: era?.title ?? p.title,
    concept: era ? `celah baru pada ${PART_TYPE_META[era.partType].label}` : p.concept,
    partType: era?.partType ?? p.partType,
    sourceRole: p.sourceRole,
    sourceEngineerId: p.sourceEngineerId,
    sourceEngineerName: p.sourceEngineerName,
    lapGainSec,
    subtleHeatPerRace: p.subtleHeatPerRace,
    fullBlastHeatPerRace: p.fullBlastHeatPerRace,
    packagingHeatReductionPct: p.packagingHeatReductionPct,
    prototypeDays: 7 + Math.round(7 * (0.5 * size + 0.5 * seededUnit(`${seed}:days`))),
    prototypeCostM: roundTo(0.8 + 1.7 * (0.65 * size + 0.35 * seededUnit(`${seed}:cost`)), 2),
    createdIso: dateIso,
    expiresIso: addDaysIso(dateIso, GREY_AREA_DISCOVERY_DAYS),
    fromNewRegulation: golden,
    fiaCleared: false,
  };
}

function announceDiscovery(state: CareerStateV2, d: GreyAreaDiscovery): void {
  addInboxEmail(state, {
    from: d.sourceEngineerName,
    role: 'Confidential Briefing',
    subject: `${EUREKA_MAIL_PREFIX} ${d.title} · +${d.lapGainSec.toFixed(2)} dtk/lap`,
    body: `Rahasia, jangan diteruskan. Kami menemukan ${d.concept}${
      d.fromNewRegulation ? ', celah yang terbuka karena aturan baru' : ''
    }. Potensi +${d.lapGainSec.toFixed(2)} dtk/lap. Prototipe butuh $${d.prototypeCostM.toFixed(2)}M dan ${d.prototypeDays} hari. Putuskan paling lambat ${d.expiresIso}; setelah itu idenya dianggap basi.`,
    tag: 'R&D',
  });
}

export function approveSecretPrototype(state: CareerStateV2, mode: GreyAreaMode): GreyAreaActionResult {
  const prog = getProgram(state);
  const d = prog.pendingDiscovery;
  if (!d) return { ok: false, message: 'Tidak ada konsep Eureka yang menunggu keputusan.' };
  if (prog.prototypeInProgress) return { ok: false, message: 'Masih ada prototipe rahasia yang sedang dibuat.' };
  const cost = Math.round(d.prototypeCostM * 1_000_000);
  if (state.balanceUsd < cost) return { ok: false, message: `Kas tidak cukup untuk prototipe ($${d.prototypeCostM.toFixed(2)}M).` };
  recordExpenditure(state, cost, 'RND', true);
  prog.prototypeInProgress = {
    ...d,
    startedIso: state.currentDateIso,
    completesIso: addDaysIso(state.currentDateIso, d.prototypeDays),
    mode: mode === 'FULL_BLAST' ? 'FULL_BLAST' : 'SUBTLE',
  };
  prog.pendingDiscovery = null;
  return {
    ok: true,
    message: `Prototipe "${d.title}" dibuat diam-diam: $${d.prototypeCostM.toFixed(2)}M, terpasang ${prog.prototypeInProgress.completesIso} (${GREY_AREA_MODE_LABELS[prog.prototypeInProgress.mode]}).`,
  };
}

/** Peluang FIA menyatakan konsep legal: 60% / 50% / 40% menurut tier. */
export function clarificationLegalChance(tier: GreyAreaTier): number {
  return tier === 'LEGAL_LOOPHOLE' ? 0.6 : tier === 'GREY_AREA_EXPLOIT' ? 0.5 : 0.4;
}

export function askFiaClarification(state: CareerStateV2): GreyAreaActionResult & { ruling?: 'LEGAL' | 'BANNED' } {
  const prog = getProgram(state);
  const d = prog.pendingDiscovery;
  if (!d) return { ok: false, message: 'Tidak ada konsep Eureka yang menunggu keputusan.' };
  if (d.fiaCleared) return { ok: false, message: 'FIA sudah menyatakan konsep ini legal.' };
  const partLabel = PART_TYPE_META[d.partType].label;
  const legal = seededUnit(`fia-clarify:${state.playerTeamId}:${d.id}:${d.title}`) < clarificationLegalChance(d.tier);
  if (legal) {
    d.fiaCleared = true;
    d.expiresIso = addDaysIso(state.currentDateIso, GREY_AREA_DISCOVERY_DAYS);
    addInboxEmail(state, {
      from: 'FIA Technical Department',
      role: 'Technical Clarification',
      subject: `${EUREKA_MAIL_PREFIX} FIA: 100% LEGAL · ${d.title}`,
      body: `FIA menyatakan "${d.title}" pada ${partLabel} 100% legal musim ini. Heat terkunci 0% dan kebal TD maupun DSQ. Jawaban ini terbuka untuk semua tim, jadi rival bisa menirunya dalam 3 seri setelah terpasang. Setujui prototipenya paling lambat ${d.expiresIso}.`,
      tag: 'FIA',
    });
    return { ok: true, ruling: 'LEGAL', message: `FIA: "${d.title}" 100% LEGAL. Heat terkunci 0%, tinggal buat prototipenya.` };
  }
  prog.pendingDiscovery = null;
  prog.tdBannedParts.unshift({ partType: d.partType, season: state.seasonYear, round: state.currentRound, title: d.title });
  prog.tdBannedParts = prog.tdBannedParts.slice(0, 12);
  adjustTeamReputation(state, 3);
  // Celah yang sama (part atau jenis) milik rival AI ikut tertutup.
  const hit: string[] = [];
  for (const entry of Object.values(state.aiTeamPrincipals?.teams ?? {})) {
    const g = entry.greyArea;
    if (!g || (g.partType !== d.partType && g.tier !== d.tier)) continue;
    if (revokeAiGreyArea(state, entry.teamShort)) {
      hit.push(entry.teamShort);
      settleRivalVerdict(state, prog, entry.teamShort);
    }
  }
  sendDirectiveMail(state, {
    title: d.title,
    partType: d.partType,
    reason: 'Preventive TD setelah permintaan klarifikasi tim Anda',
    impact: hit.length ? `Grey-area ${hit.join(', ')} ikut dicabut` : 'Belum ada rival yang memakai celah serupa',
    note: 'Reputasi tim +3',
  });
  return {
    ok: true,
    ruling: 'BANNED',
    message: `FIA menutup celah "${d.title}". Reputasi +3${hit.length ? `; grey-area ${hit.join(', ')} ikut dicabut!` : '.'}`,
  };
}

export function rejectDiscovery(state: CareerStateV2): GreyAreaActionResult {
  const prog = getProgram(state);
  const d = prog.pendingDiscovery;
  if (!d) return { ok: false, message: 'Tidak ada konsep Eureka yang menunggu keputusan.' };
  prog.pendingDiscovery = null;
  adjustBoardConfidence(state, 2);
  return { ok: true, message: `Konsep "${d.title}" ditolak. Board Confidence +2.` };
}

/** Alasan Hunt Loophole belum bisa dipakai; kosong = siap. */
export function huntLoopholeBlock(state: CareerStateV2): string {
  const prog = normalizeGreyAreaProgram(state.greyAreaProgram);
  if (prog.huntResolvesIso) return `Engineer sedang mencari, hasil ${prog.huntResolvesIso}`;
  if (prog.pendingDiscovery) return 'Putuskan konsep Eureka yang ada dulu';
  if (prog.prototypeInProgress) return 'Prototipe rahasia sedang dibuat';
  if (prog.lastHuntIso) {
    const left = GREY_AREA_HUNT_COOLDOWN_DAYS - daysBetweenIso(prog.lastHuntIso, state.currentDateIso);
    if (left > 0) return `Cooldown ${left} hari`;
  }
  return state.balanceUsd < GREY_AREA_HUNT_COST_USD ? 'Kas tidak cukup' : '';
}

export function huntSuccessChance(state: CareerStateV2): number {
  return clampNum(0.55 + 0.3 * discoverySkill(state) + (isGoldenWindow(state) ? 0.1 : 0), 0, 0.95);
}

export function huntLoophole(state: CareerStateV2): GreyAreaActionResult {
  const block = huntLoopholeBlock(state);
  if (block) return { ok: false, message: `Hunt Loophole belum bisa: ${block}.` };
  const prog = getProgram(state);
  recordExpenditure(state, GREY_AREA_HUNT_COST_USD, 'RND', true);
  prog.lastHuntIso = state.currentDateIso;
  prog.huntResolvesIso = addDaysIso(
    state.currentDateIso,
    3 + Math.floor(seededUnit(`hunt-days:${state.playerTeamId}:${state.currentDateIso}`) * 5),
  );
  return { ok: true, message: `Engineer mulai mencari celah regulasi ($0.5M). Hasil keluar ${prog.huntResolvesIso}.` };
}

function installPrototype(state: CareerStateV2, prog: GreyAreaProgramState): string {
  const proto = prog.prototypeInProgress!;
  prog.prototypeInProgress = null;
  const startedAbsRound = absoluteRound(state.seasonYear, state.currentRound);
  // Mengganti konsep lama tidak menghapus kecurigaan FIA: separuh Heat ikut pindah.
  let heatPct = 0;
  if (prog.active?.status === 'ACTIVE') {
    if (!proto.fiaCleared) heatPct = roundTo(prog.active.heatPct / 2, 1);
    archiveActive(prog, prog.active, 'WITHDRAWN', `Diganti prototipe "${proto.title}".`, state.seasonYear, state.currentRound);
  }
  const copyRounds = proto.fiaCleared ? 3 : 4 + (Math.floor(seededUnit(`grey-copy:${proto.id}`) * 3) % 3);
  const tier: GreyAreaTier = proto.fiaCleared ? 'LEGAL_LOOPHOLE' : proto.tier;
  prog.active = {
    id: `grey_${tier.toLowerCase()}_${startedAbsRound}_${prog.history.length}`,
    tier,
    title: proto.title,
    concept: proto.concept,
    partType: proto.partType,
    sourceRole: proto.sourceRole,
    sourceEngineerId: proto.sourceEngineerId,
    sourceEngineerName: proto.sourceEngineerName,
    lapGainSec: proto.lapGainSec,
    effectiveLapGainSec: roundTo(proto.lapGainSec * (proto.mode === 'FULL_BLAST' ? 1 : GREY_AREA_SUBTLE_PACE_FACTOR), 3),
    mode: proto.mode,
    status: 'ACTIVE',
    heatPct,
    startedSeason: state.seasonYear,
    startedRound: state.currentRound,
    startedAbsRound,
    copyAtAbsRound: tier === 'LEGAL_LOOPHOLE' ? startedAbsRound + copyRounds : null,
    subtleHeatPerRace: proto.subtleHeatPerRace,
    fullBlastHeatPerRace: proto.fullBlastHeatPerRace,
    packagingHeatReductionPct: proto.packagingHeatReductionPct,
    rumorMailSent: false,
    fiaCleared: proto.fiaCleared,
    roundsActive: 0,
  };
  addInboxEmail(state, {
    from: proto.sourceEngineerName,
    role: 'Confidential Briefing',
    subject: `PROTOTYPE READY · ${proto.title}`,
    body: `Prototipe ${PART_TYPE_META[proto.partType].label} sudah terpasang di kedua mobil dalam ${GREY_AREA_MODE_LABELS[proto.mode]}: +${prog.active.effectiveLapGainSec.toFixed(2)} dtk/lap. ${
      proto.fiaCleared ? 'FIA sudah menyatakannya legal, Heat tetap 0%.' : 'Mode bisa diganti di Cars → Grey Area.'
    }`,
    tag: 'R&D',
  });
  return `PROTOTYPE READY · ${proto.title} (+${prog.active.effectiveLapGainSec.toFixed(2)} dtk/lap)`;
}

export interface GreyAreaTickResult {
  events: string[];
  stopReasons: string[];
}

/** Tick harian V4-14 (dipanggil `careerClock.advanceOneDay`), idempoten per tanggal. */
export function tickGreyAreaDaily(
  state: CareerStateV2,
  ctx: { rdCompleted: boolean; shutdown: boolean },
): GreyAreaTickResult {
  const events: string[] = [];
  const stopReasons: string[] = [];
  const dateIso = state.currentDateIso;
  if (state.greyAreaProgram?.lastTickIso === dateIso) return { events, stopReasons };
  ensureGreyAreaState(state);
  let prog = getProgram(state);
  prog.lastTickIso = dateIso;
  if (!prog.discoveryClockIso) prog.discoveryClockIso = dateIso;
  if (prog.discoverySeason !== state.seasonYear) {
    prog.discoverySeason = state.seasonYear;
    prog.discoveriesThisSeason = 0;
  }

  if (prog.spyEvent && dateIso > prog.spyEvent.expiresIso) {
    const res = resolveSpyEvent(state, 'IGNORE');
    events.push(`SPY PHOTOGRAPHER · ${res.message}`);
    prog = state.greyAreaProgram;
  }
  const proto = prog.prototypeInProgress;
  if (proto) {
    // Pabrik tutup saat Summer Shutdown, prototipe ikut mundur.
    if (ctx.shutdown) proto.completesIso = addDaysIso(proto.completesIso, 1);
    else if (dateIso >= proto.completesIso) {
      events.push(installPrototype(state, prog));
      stopReasons.push('prototypeReady');
    }
  }

  const pending = prog.pendingDiscovery;
  if (pending) {
    if (dateIso > pending.expiresIso) {
      prog.pendingDiscovery = null;
      events.push(`EUREKA EXPIRED · ${pending.title}`);
    } else if (dateIso === pending.expiresIso) {
      events.push(`EUREKA · hari terakhir memutuskan "${pending.title}"`);
      stopReasons.push('eurekaDeadline');
    }
    return { events, stopReasons };
  }
  if (ctx.shutdown || prog.prototypeInProgress) return { events, stopReasons };

  const reveal = (): void => {
    const d = createDiscovery(state, dateIso);
    prog.pendingDiscovery = d;
    prog.discoveryClockIso = dateIso;
    announceDiscovery(state, d);
    events.push(`EUREKA! · ${d.sourceEngineerName}: ${d.title} (+${d.lapGainSec.toFixed(2)} dtk/lap)`);
    stopReasons.push('eurekaDiscovery');
  };

  if (prog.huntResolvesIso) {
    if (dateIso < prog.huntResolvesIso) return { events, stopReasons };
    prog.huntResolvesIso = '';
    if (seededUnit(`hunt:${state.playerTeamId}:${dateIso}`) < huntSuccessChance(state)) reveal();
    else {
      addInboxEmail(state, {
        from: 'Technical Office',
        role: 'Hunt Loophole',
        subject: 'HUNT LOOPHOLE · Belum ada celah',
        body: 'Tim teknik sudah menyisir regulasi tetapi belum menemukan celah yang layak dibuat. Pencarian berikutnya bisa dimulai setelah cooldown 45 hari.',
        tag: 'R&D',
      });
      events.push('HUNT LOOPHOLE · belum ada celah yang layak');
      stopReasons.push('huntResult');
    }
    return { events, stopReasons };
  }

  if (prog.discoveriesThisSeason >= GREY_AREA_DISCOVERY_SEASON_MAX) return { events, stopReasons };
  const golden = isGoldenWindow(state);
  const since = daysBetweenIso(prog.discoveryClockIso, dateIso);
  if (since < (golden ? DISCOVERY_GAP_GOLDEN_DAYS : DISCOVERY_GAP_DAYS)) return { events, stopReasons };
  const weekly = new Date(`${dateIso}T00:00:00Z`).getUTCDay() === 1;
  if (!weekly && !ctx.rdCompleted) return { events, stopReasons };
  let chance = 0.035 + 0.06 * discoverySkill(state);
  if (state.activeRdProjects.length > 0) chance *= 1.25; // Wind Tunnel / CFD sedang bekerja
  if (ctx.rdCompleted) chance *= 1.5;
  if (golden) chance *= 2;
  if (since >= DISCOVERY_PITY_DAYS || seededUnit(`eureka-roll:${state.playerTeamId}:${dateIso}`) < chance) {
    prog.discoveriesThisSeason += 1;
    reveal();
  }
  return { events, stopReasons };
}

// ===== V4-14: Paddock Photographer =====
export type GreyAreaSpyChoice = 'DECOY' | 'SUBTLE' | 'IGNORE';

function openSpyEvent(state: CareerStateV2, prog: GreyAreaProgramState, reason: GreyAreaSpyReason): void {
  if (prog.spyEvent || !prog.active) return;
  prog.spyEvent = {
    reason,
    season: state.seasonYear,
    round: state.currentRound,
    expiresIso: addDaysIso(state.currentDateIso, GREY_AREA_SPY_DAYS),
  };
  addInboxEmail(state, {
    from: 'Paddock Intel',
    role: 'Spy Photographer',
    subject: 'Paddock Photographer Spied Your Car!',
    body: `Fotografer paddock memotret ${PART_TYPE_META[prog.active.partType].label} mobil Anda${
      reason === 'CRANE' ? ' saat mobil diangkat crane' : ''
    }. Pilih respons paling lambat ${prog.spyEvent.expiresIso}; tanpa respons, Heat naik 8%.`,
    tag: 'FIA',
  });
}

export function resolveSpyEvent(state: CareerStateV2, choice: GreyAreaSpyChoice): GreyAreaActionResult {
  const prog = getProgram(state);
  const active = prog.active;
  if (!prog.spyEvent) return { ok: false, message: 'Tidak ada foto mata-mata yang perlu ditanggapi.' };
  if (!active || active.status !== 'ACTIVE') {
    prog.spyEvent = null;
    return { ok: true, message: 'Part rahasia sudah tidak terpasang, foto tidak berdampak.' };
  }
  if (choice === 'DECOY') {
    if (state.balanceUsd < GREY_AREA_DECOY_COST_USD) return { ok: false, message: 'Kas tidak cukup untuk Aero Decoy ($400k).' };
    recordExpenditure(state, GREY_AREA_DECOY_COST_USD, 'OPERATIONS', false);
    active.heatPct = roundTo(clampNum(active.heatPct - 12, 0, 100), 1);
    if (active.heatPct < GREY_AREA_WITHDRAW_HEAT_THRESHOLD) active.rumorMailSent = false;
    prog.spyEvent = null;
    return { ok: true, message: `Aero Decoy dipasang ($400k). Heat turun 12% menjadi ${active.heatPct.toFixed(0)}%.` };
  }
  if (choice === 'SUBTLE') {
    if (active.mode === 'SUBTLE') return { ok: false, message: 'Mobil sudah memakai SUBTLE MODE. Pilih Decoy atau Ignore.' };
    active.mode = 'SUBTLE';
    active.effectiveLapGainSec = roundTo(active.lapGainSec * GREY_AREA_SUBTLE_PACE_FACTOR, 3);
    prog.spyEvent = null;
    return { ok: true, message: `Turun ke SUBTLE MODE (+${active.effectiveLapGainSec.toFixed(2)} dtk/lap). Heat tetap ${active.heatPct.toFixed(0)}%.` };
  }
  active.heatPct = roundTo(clampNum(active.heatPct + 8, 0, 100), 1);
  prog.spyEvent = null;
  maybeSendRumorMail(state, active);
  return { ok: true, message: `Foto diabaikan. Heat naik 8% menjadi ${active.heatPct.toFixed(0)}%.` };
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
  if (active.fiaCleared) return { ok: false, message: 'FIA sudah menyatakan inovasi ini legal; laporan whistleblower tidak berdampak.' };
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

/** Kekuatan bukti 0..100: rival yang benar memakai grey-area cenderung meninggalkan bukti lebih kuat. */
function rivalEvidence(state: CareerStateV2, teamShort: string, jumpPct: number): { evidencePct: number; suspectedPart: PartType } {
  const grey = state.aiTeamPrincipals?.teams?.[teamShort]?.greyArea;
  const seed = `grey-evidence:${state.seasonYear}:${state.currentRound}:${teamShort}`;
  const size = clampNum((jumpPct - GREY_AREA_PACE_JUMP_THRESHOLD_PCT) * 6, 0, 18) + 30 * seededUnit(seed);
  return {
    evidencePct: Math.round(grey ? clampNum(48 + size, 48, 95) : clampNum(20 + size, 20, 65)),
    suspectedPart: grey?.partType ?? PART_TYPES[Math.floor(seededUnit(`${seed}:part`) * PART_TYPES.length) % PART_TYPES.length],
  };
}

/** Peluang FIA menerima protes: 70–85% bila rival benar memakai grey-area, 15–25% bila legal. */
export function protestUpheldChance(state: CareerStateV2, teamShort: string, evidencePct: number): number {
  const real = Boolean(state.aiTeamPrincipals?.teams?.[teamShort]?.greyArea);
  const [lo, hi] = real ? GREY_AREA_PROTEST_CHANCE_REAL : GREY_AREA_PROTEST_CHANCE_LEGAL;
  return lo + (hi - lo) * clampNum((evidencePct - (real ? 48 : 20)) / 45, 0, 1);
}

/** Setelah putusan: baseline pace ikut turun & tim keluar dari daftar terduga. */
function settleRivalVerdict(state: CareerStateV2, prog: GreyAreaProgramState, teamShort: string): void {
  const idx = teamPaceIndex(state.rivalTeamRatings?.[teamShort]);
  if (idx > 0) prog.rivalPaceBaseline[teamShort] = idx;
  prog.suspiciousRivals = prog.suspiciousRivals.filter((r) => r.teamShort !== teamShort);
}

/** Jalankan putusan FIA atas satu tim AI (dipakai protes pemain & protes antar tim AI). */
function judgeRival(
  state: CareerStateV2,
  prog: GreyAreaProgramState,
  teamShort: string,
  evidencePct: number,
  seed: string,
): { upheld: boolean; revoked: ReturnType<typeof revokeAiGreyArea>; cutPct: number } {
  const upheld = seededUnit(seed) < protestUpheldChance(state, teamShort, evidencePct);
  const revoked = upheld ? revokeAiGreyArea(state, teamShort) : null;
  if (upheld && !revoked) cutAiTeamPace(state, teamShort, 3);
  settleRivalVerdict(state, prog, teamShort);
  return { upheld, revoked, cutPct: upheld ? revoked?.cutPct ?? 3 : 0 };
}

function noteTension(state: CareerStateV2, prog: GreyAreaProgramState, t: Omit<PaddockTension, 'season' | 'round'>): void {
  const old = prog.paddockTensions.find((x) => x.accuser === t.accuser && x.target === t.target);
  const next: PaddockTension = {
    ...t,
    levelPct: clampNum(Math.max(t.levelPct, old?.levelPct ?? 0), 0, 100),
    season: state.seasonYear,
    round: state.currentRound,
  };
  prog.paddockTensions = [next, ...prog.paddockTensions.filter((x) => x !== old)].slice(0, PADDOCK_TENSION_MAX);
}

export function refreshGreyAreaRivalWatch(state: CareerStateV2): boolean {
  const prog = normalizeGreyAreaProgram(state.greyAreaProgram);
  state.greyAreaProgram = prog;
  let mutated = false;
  const fresh: GreyAreaSuspiciousRival[] = [];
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
          Object.assign(existing, rivalEvidence(state, teamShort, existing.jumpPct));
        } else {
          const entry: GreyAreaSuspiciousRival = {
            teamShort,
            jumpPct: roundTo(jumpPct, 1),
            detectedSeason: state.seasonYear,
            detectedRound: state.currentRound,
            ...rivalEvidence(state, teamShort, jumpPct),
          };
          prog.suspiciousRivals.push(entry);
          fresh.push(entry);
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
  if (fresh.length > 0) {
    addInboxEmail(state, {
      from: 'Paddock Intel',
      role: 'Paddock Intel Alert',
      subject: `PADDOCK INTEL ALERT · ${fresh.map((r) => r.teamShort).join(', ')}`,
      body: `${fresh
        .map(
          (r) =>
            `${r.teamShort}: pace +${r.jumpPct.toFixed(1)}%, dugaan ${PART_TYPE_META[r.suspectedPart].label}, bukti ${r.evidencePct}%`,
        )
        .join('\n')}\nMakin kuat buktinya, makin besar peluang protes diterima. Ajukan protes atau Technical Query di Cars → Grey Area.`,
      tag: 'FIA',
    });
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
  const { upheld, revoked, cutPct } = judgeRival(
    state,
    prog,
    teamShort,
    suspicious.evidencePct,
    `grey-protest:${state.seasonYear}:${state.currentRound}:${teamShort}:${suspicious.jumpPct}`,
  );
  noteTension(state, prog, {
    accuser: state.playerTeamId,
    target: teamShort,
    levelPct: upheld ? 30 : 55,
    status: upheld ? 'TD_ISSUED' : 'CLEARED',
    partType: suspicious.suspectedPart,
    note: upheld ? 'Protes Anda diterima FIA' : 'Protes Anda ditolak, hubungan memanas',
  });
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
    body: `Protes atas lonjakan pace ${teamShort} (+${suspicious.jumpPct.toFixed(1)}%, bukti ${suspicious.evidencePct}%) dengan biaya $${(GREY_AREA_PROTEST_FEE_USD / 1000).toFixed(0)}k. Putusan FIA: ${
      revoked
        ? `DITERIMA. ${GREY_AREA_TIER_META[revoked.program.tier].shortLabel} pada ${PART_TYPE_META[revoked.program.partType].label} dicabut paksa, pace dipangkas ${cutPct.toFixed(1)}%, dan ${teamShort} didenda $${(revoked.fineUsd / 1e6).toFixed(1)}M.`
        : upheld
          ? `DITERIMA. Paket upgrade ${teamShort} harus diubah dan pace mereka dipangkas 3%.`
          : `DITOLAK. Upgrade dinyatakan sesuai regulasi, biaya protes hangus, dan hubungan dengan ${teamShort} memanas.`
    }`,
    tag: 'FIA',
  });
  return {
    ok: true,
    message: `Protes ${teamShort} ($500k) ${
      revoked ? `DITERIMA: grey-area dicabut, pace −${cutPct.toFixed(1)}%` : upheld ? 'DITERIMA: pace rival dipangkas 3%' : 'DITOLAK: biaya hangus'
    }.`,
  };
}

/** Sisa cooldown Technical Query (hari); 0 = siap. */
export function technicalQueryCooldown(state: CareerStateV2): number {
  const last = state.greyAreaProgram?.lastTechnicalQueryIso;
  if (!last) return 0;
  return Math.max(0, GREY_AREA_QUERY_COOLDOWN_DAYS - daysBetweenIso(last, state.currentDateIso));
}

/** V4-14: tanya resmi ke FIA soal satu rival — menajamkan bukti tanpa mempertaruhkan biaya protes. */
export function sendTechnicalQuery(state: CareerStateV2, teamShort: string): GreyAreaActionResult {
  const prog = getProgram(state);
  const entry = state.aiTeamPrincipals?.teams?.[teamShort];
  if (!entry) return { ok: false, message: 'Pilih tim rival untuk Technical Query.' };
  const wait = technicalQueryCooldown(state);
  if (wait > 0) return { ok: false, message: `Technical Query berikutnya bisa dikirim ${wait} hari lagi.` };
  if (state.balanceUsd < GREY_AREA_QUERY_COST_USD) return { ok: false, message: 'Kas tidak cukup untuk Technical Query ($150k).' };
  recordExpenditure(state, GREY_AREA_QUERY_COST_USD, 'OPERATIONS', false);
  prog.lastTechnicalQueryIso = state.currentDateIso;
  const grey = entry.greyArea;
  let suspect = prog.suspiciousRivals.find((r) => r.teamShort === teamShort);
  if (!suspect && grey) {
    suspect = {
      teamShort,
      jumpPct: roundTo(grey.gainPct, 1),
      detectedSeason: state.seasonYear,
      detectedRound: state.currentRound,
      ...rivalEvidence(state, teamShort, grey.gainPct),
    };
    prog.suspiciousRivals.push(suspect);
  }
  if (suspect) suspect.evidencePct = Math.round(clampNum(suspect.evidencePct + (grey ? 20 : -15), 5, 98));
  noteTension(state, prog, {
    accuser: state.playerTeamId,
    target: teamShort,
    levelPct: 20,
    status: 'QUERY',
    partType: suspect?.suspectedPart ?? 'UNDERFLOOR',
    note: 'Technical Query dari tim Anda',
  });
  return {
    ok: true,
    message: suspect
      ? `Technical Query ${teamShort}: bukti ${grey ? 'menguat' : 'melemah'} menjadi ${suspect.evidencePct}% (${PART_TYPE_META[suspect.suspectedPart].label}).`
      : `Technical Query ${teamShort}: FIA tidak melihat kejanggalan.`,
  };
}

/**
 * V4-14: kecurigaan antar tim setelah GP. Tim AI memprotes rival AI yang melonjak / menang beruntun
 * (maks 1 putusan per GP) & rival terdekat mengirim Technical Query ke pemain yang dominan.
 * Mengembalikan tambahan Heat pemain (0 bila tidak ada).
 */
function processPaddockSuspicion(state: CareerStateV2, prog: GreyAreaProgramState, input: GreyAreaRaceInput): number {
  const now = absoluteRound(input.seasonYear, input.round);
  prog.paddockTensions = prog.paddockTensions
    .map((t) => ({ ...t, levelPct: t.levelPct - 6 }))
    .filter((t) => t.levelPct > 0);
  prog.suspiciousRivals = prog.suspiciousRivals.filter((r) => now - absoluteRound(r.detectedSeason, r.detectedRound) <= 8);

  const winner = input.results.find((r) => r.position === 1 && !r.dnf && !r.dsq);
  if (winner) {
    const short = winner.isPlayerTeam ? input.playerTeamId : winner.teamShort;
    prog.winStreak = { teamShort: short, count: prog.winStreak.teamShort === short ? prog.winStreak.count + 1 : 1 };
  }

  const aiTeams = Object.keys(state.aiTeamPrincipals?.teams ?? {});
  const pts = (team: string): number => state.teamPoints?.[team] ?? 0;
  const closest = (target: string, pool: string[]): string | undefined =>
    pool.filter((t) => t !== target).sort((a, b) => Math.abs(pts(a) - pts(target)) - Math.abs(pts(b) - pts(target)) || pts(b) - pts(a))[0];
  const seed = `paddock:${input.seasonYear}:R${input.round}`;

  // AI vs AI
  const targets = prog.suspiciousRivals
    .filter((r) => aiTeams.includes(r.teamShort))
    .map((r) => ({ team: r.teamShort, evidence: r.evidencePct, part: r.suspectedPart, why: `pace +${r.jumpPct.toFixed(1)}%` }));
  const streak = prog.winStreak;
  if (streak.count >= 3 && aiTeams.includes(streak.teamShort) && !targets.some((t) => t.team === streak.teamShort)) {
    const ev = rivalEvidence(state, streak.teamShort, 0);
    targets.push({ team: streak.teamShort, evidence: ev.evidencePct, part: ev.suspectedPart, why: `menang ${streak.count}x beruntun` });
  }
  targets.sort((a, b) => b.evidence - a.evidence);
  let filed = false;
  for (const t of targets) {
    const rank = teamConstructorRank(state, t.team);
    const accuser = closest(t.team, aiTeams.filter((x) => Math.abs(teamConstructorRank(state, x) - rank) <= 2));
    if (!accuser) continue;
    const recent = prog.paddockTensions.some(
      (x) =>
        x.target === t.team &&
        x.accuser !== input.playerTeamId &&
        (x.status === 'TD_ISSUED' || x.status === 'CLEARED') &&
        now - absoluteRound(x.season, x.round) < 3,
    );
    if (recent) continue;
    const partLabel = PART_TYPE_META[t.part].label;
    if (filed || seededUnit(`${seed}:${accuser}:${t.team}`) >= 0.5) {
      noteTension(state, prog, {
        accuser, target: t.team, levelPct: Math.max(25, t.evidence * 0.6), status: 'SUSPICION', partType: t.part, note: t.why,
      });
      continue;
    }
    filed = true;
    const verdict = judgeRival(state, prog, t.team, t.evidence, `${seed}:verdict:${accuser}:${t.team}`);
    noteTension(state, prog, {
      accuser, target: t.team, levelPct: Math.max(45, t.evidence), status: verdict.upheld ? 'TD_ISSUED' : 'CLEARED', partType: t.part, note: t.why,
    });
    addInboxEmail(state, {
      from: 'Paddock Intel',
      role: 'Paddock Tension Feed',
      subject: `${accuser} memprotes ${partLabel} ${t.team} ke FIA!`,
      body: `${accuser} mencurigai ${t.team} (${t.why}). ${
        verdict.upheld
          ? `FIA menerbitkan Technical Directive: ${verdict.revoked ? 'part rahasia dicabut paksa' : 'paket upgrade harus diubah'} dan pace ${t.team} turun ${verdict.cutPct.toFixed(1)}%.`
          : `FIA menyatakan mobil ${t.team} legal.`
      }`,
      tag: 'FIA',
    });
  }

  // AI vs pemain
  const me = input.playerTeamId;
  const active = prog.active?.status === 'ACTIVE' ? prog.active : null;
  const hot = Boolean(active && !active.fiaCleared && active.heatPct >= 35);
  const dominant =
    (input.round >= 4 && pts(me) > 0 && teamConstructorRank(state, me) === 1) || (streak.teamShort === me && streak.count >= 3);
  if (!hot && !dominant) return 0;
  const lastQuery = prog.paddockTensions.find((t) => t.target === me && t.status === 'QUERY');
  if (lastQuery && now - absoluteRound(lastQuery.season, lastQuery.round) < 3) return 0;
  const rival = closest(me, aiTeams);
  if (!rival || seededUnit(`${seed}:query:${rival}`) >= (hot ? 0.55 : 0.4)) return 0;
  const heat = active && !active.fiaCleared ? roundTo(5 + 5 * seededUnit(`${seed}:query-heat`), 1) : 0;
  const part = active?.partType ?? 'UNDERFLOOR';
  noteTension(state, prog, {
    accuser: rival, target: me, levelPct: 60, status: 'QUERY', partType: part, note: dominant ? 'Anda terlalu dominan' : 'Rumor part rahasia',
  });
  addInboxEmail(state, {
    from: 'FIA Technical Delegate',
    role: 'Technical Query',
    subject: `TECHNICAL QUERY · ${rival} mempertanyakan mobil Anda`,
    body: `${rival} meminta FIA memeriksa ${PART_TYPE_META[part].label} mobil Anda. ${
      heat > 0 ? `Heat naik ${heat.toFixed(1)}%.` : 'Mobil Anda bersih, tidak ada dampak teknis.'
    } Selama hubungan masih panas, ${rival} menolak lobi dan cenderung memilih berlawanan dengan Anda di voting FIA.`,
    tag: 'FIA',
  });
  return heat;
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
  prog.spyEvent = null;
}

/** Email Technical Directive; tiap baris `label: isi` ditampilkan sebagai kartu di Inbox. */
function sendDirectiveMail(
  state: CareerStateV2,
  d: { title: string; partType: PartType; reason: string; impact: string; note: string },
): void {
  const partLabel = PART_TYPE_META[d.partType].label;
  addInboxEmail(state, {
    from: 'FIA Technical Department',
    role: 'Technical Directive',
    subject: `${FIA_DIRECTIVE_MAIL_PREFIX} · ${partLabel.toUpperCase()} DILARANG`,
    body: [
      `Part dilarang: ${partLabel}`,
      `Konsep: ${d.title}`,
      `Berlaku: ${state.seasonYear} R${state.currentRound}`,
      `Alasan: ${d.reason}`,
      `Dampak: ${d.impact}`,
      `Catatan: ${d.note}`,
    ].join('\n'),
    tag: 'FIA',
  });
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
    // Mobil baru semua tim: lonjakan pace antar musim bukan tanda kecurangan.
    prog.rivalPaceBaseline = {};
    prog.suspiciousRivals = [];
    prog.winStreak = { teamShort: '', count: 0 };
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
  sendDirectiveMail(state, {
    title: active.title,
    partType: active.partType,
    reason: `Investigasi FIA pada Heat ${active.heatPct.toFixed(0)}%`,
    impact: `Bonus +${active.effectiveLapGainSec.toFixed(2)} dtk/lap dicabut`,
    note: 'Mobil kembali ke konfigurasi legal',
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
  const cashCap = Math.max(GREY_AREA_ILLICIT_FINE_FLOOR_USD, state.balanceUsd * GREY_AREA_ILLICIT_FINE_CASH_SHARE);
  const fineUsd = Math.floor(Math.min(rawFine, cashCap) / 250_000) * 250_000;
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

/** Peluang inspeksi mendadak / foto mata-mata per GP: 8–15% hanya di Heat 45–64%. */
export function snapInspectionChance(heatPct: number): number {
  if (heatPct < GREY_AREA_INSPECTION_MIN_HEAT || heatPct >= GREY_AREA_WITHDRAW_HEAT_THRESHOLD) return 0;
  return 0.08 + 0.07 * clampNum((heatPct - GREY_AREA_INSPECTION_MIN_HEAT) / 19, 0, 1);
}

export function processGreyAreaRaceEnd(state: CareerStateV2, input: GreyAreaRaceInput): GreyAreaRaceReport {
  refreshGreyAreaRivalWatch(state);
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
  const queryHeat = processPaddockSuspicion(state, prog, input);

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
      `Ditiru rival di R${input.round}.`,
      input.seasonYear,
      input.round,
    );
    addInboxEmail(state, {
      from: 'Technical Intelligence Desk',
      role: 'Rival Copycat',
      subject: `RIVAL COPIED · ${active.title}`,
      body: `Tim rival berhasil menjiplak Legal Loophole "${active.title}" pada ${PART_TYPE_META[active.partType].label}. Keunggulan eksklusif +${active.lapGainSec.toFixed(2)} dtk/lap hilang mulai balapan berikutnya.`,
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

  if (active.fiaCleared) {
    active.heatPct = 0;
    active.roundsActive += 1;
    return {
      ...emptyReport,
      processed: true,
      outcome: 'ACTIVE',
      message: `"${active.title}" sudah dinyatakan legal oleh FIA, Heat tetap 0%.`,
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

  // V4-14: di Heat 45–64% ada risiko 8–15% per GP terkena inspeksi mendadak atau foto mata-mata.
  const baseHeat = clampNum(heatBefore + modeHeat + inspectionHeat + crashHeat + queryHeat, 0, 100);
  const snapSeed = `${input.seasonYear}:R${input.round}:${active.id}:snap`;
  const snap = seededUnit(snapSeed) < snapInspectionChance(baseHeat);
  const snapIsPhoto = snap && seededUnit(`${snapSeed}:kind`) < 0.5;
  const snapHeat = snap && !snapIsPhoto ? roundTo(8 + 6 * seededUnit(`${snapSeed}:heat`), 1) : 0;
  if (snapHeat > 0) {
    addInboxEmail(state, {
      from: 'FIA Technical Delegate',
      role: 'Grey Area Investigation',
      subject: `FIA SNAP INSPECTION · ${PART_TYPE_META[active.partType].label}`,
      body: `FIA memeriksa mobil Anda tanpa pemberitahuan setelah R${input.round}. Tidak ada pelanggaran yang terbukti, tetapi Heat naik ${snapHeat.toFixed(1)}%.`,
      tag: 'FIA',
    });
  }

  const heatDelta = roundTo(modeHeat + inspectionHeat + crashHeat + queryHeat + snapHeat, 2);
  const heatAfter = roundTo(clampNum(heatBefore + heatDelta, 0, 100), 2);
  active.heatPct = heatAfter;
  active.roundsActive += 1;

  // Paddock Photographer: crash + crane, foto mendadak, atau pertama kali Heat >= 40%.
  if (crashed) openSpyEvent(state, prog, 'CRANE');
  else if (snapIsPhoto) openSpyEvent(state, prog, 'PADDOCK');
  else if (heatAfter >= GREY_AREA_SPY_TRIGGER_HEAT && prog.spyHeatInnovationId !== active.id) openSpyEvent(state, prog, 'HEAT');
  if (heatAfter >= GREY_AREA_SPY_TRIGGER_HEAT) prog.spyHeatInnovationId = active.id;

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
    message: `Heat Meter naik +${heatDelta.toFixed(1)}% → ${heatAfter.toFixed(0)}% (mode ${roundTo(modeHeat, 1)}%${podiumOrPole ? ` · inspeksi podium/pole +${roundTo(inspectionHeat, 1)}%` : ''}${crashed ? ` · crash/crane +${roundTo(crashHeat, 1)}%` : ''}${queryHeat ? ` · Technical Query rival +${roundTo(queryHeat, 1)}%` : ''}${snapHeat ? ` · inspeksi mendadak +${snapHeat}%` : ''}).`,
    heatBefore,
    heatDelta,
    heatAfter,
    modeHeat,
    inspectionHeat,
    crashHeat,
  };
}
