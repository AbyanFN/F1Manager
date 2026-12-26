import { getRound } from '../config/calendar2026';
import { nameOverrideKey, resolveDisplayName } from '../config/namingMode';
import { DRIVERS_DATABASE, getDriverDbById } from '../data/driversDatabase';
import { findTeamById, teamDisplayName, type TeamShort } from '../data/teamsDatabase';
import {
  compareFiaCountback,
  getDriverAllTimeStats,
  type DriverSeasonRecord,
  type TeamSeasonRecord,
} from './driverHistory';
import type { CareerStateV2, DriverProgressEntry, PartType } from './careerState';

export const PADDOCK_EVENTS_VERSION = 1 as const;
export const PADDOCK_PART_ORDER: readonly PartType[] = [
  'FRONT_WING',
  'REAR_WING',
  'UNDERFLOOR',
  'SIDEPODS',
  'CHASSIS',
  'SUSPENSION',
];

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

function safeNum(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function formatPts(value: number): string {
  const n = safeNum(value);
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

// ===== Paddock Dilemmas =====

export const PADDOCK_DILEMMA_KINDS = [
  'TEAMMATE_CLASH',
  'TRANSFER_RUMOR',
  'RIVAL_SURGE',
  'DOCUMENTARY',
  'CASH_CRISIS',
  'PADDOCK_MEDIA',
] as const;
export type PaddockDilemmaKind = (typeof PADDOCK_DILEMMA_KINDS)[number];

export const PADDOCK_KIND_ICON: Record<PaddockDilemmaKind, string> = {
  TEAMMATE_CLASH: '💥',
  TRANSFER_RUMOR: '🔄',
  RIVAL_SURGE: '📈',
  DOCUMENTARY: '🎥',
  CASH_CRISIS: '💸',
  PADDOCK_MEDIA: '🎤',
};

export interface PaddockImpact {
  reputation?: number;
  morale?: number;
  board?: number;
  cashUsd?: number;
  researchPts?: number;
}

export interface PaddockChip {
  text: string;
  tone: 'good' | 'bad' | 'neutral';
}

export interface PaddockChoice {
  id: string;
  label: string;
  impacts: PaddockImpact[];
}

export interface PaddockDilemmaContext {
  driverId?: string;
  secondDriverId?: string;
  teamShort?: string;
  round?: number;
  amountUsd?: number;
}

export interface PaddockDilemma {
  id: string;
  kind: PaddockDilemmaKind;
  season: number;
  round: number;
  createdAtIso: string;
  title: string;
  subject: string;
  choices: PaddockChoice[];
  context?: PaddockDilemmaContext;
}

export interface ResolvedPaddockDilemma {
  id: string;
  kind: PaddockDilemmaKind;
  season: number;
  round: number;
  choiceId: string;
  label: string;
  impacts: PaddockImpact[];
  resolvedIso: string;
}

export interface PaddockResolveResult {
  ok: boolean;
  dilemma?: PaddockDilemma;
  resolved?: ResolvedPaddockDilemma;
  chips: PaddockChip[];
  message: string;
}

export function formatPaddockCash(usd: number): string {
  const value = safeNum(usd);
  if (!value) return '$0';
  const sign = value > 0 ? '+' : '−';
  const abs = Math.abs(value);
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    return `${sign}$${Number.isInteger(m) ? m : m.toFixed(1)}M`;
  }
  if (abs >= 1_000) {
    const k = abs / 1_000;
    return `${sign}$${Number.isInteger(k) ? k : Math.round(k)}k`;
  }
  return `${sign}$${Math.round(abs)}`;
}

export function chipsForImpact(impacts: readonly PaddockImpact[]): PaddockChip[] {
  const chips: PaddockChip[] = [];
  if (!Array.isArray(impacts)) return chips;
  for (const impact of impacts) {
    if (!impact || typeof impact !== 'object') continue;
    const rep = safeNum(impact.reputation);
    if (rep) chips.push({ text: `${rep > 0 ? '+' : ''}${Math.round(rep)} Rep`, tone: rep > 0 ? 'good' : 'bad' });
    const morale = safeNum(impact.morale);
    if (morale) {
      chips.push({ text: `${morale > 0 ? '+' : ''}${Math.round(morale)} Morale`, tone: morale > 0 ? 'good' : 'bad' });
    }
    const board = safeNum(impact.board);
    if (board) chips.push({ text: `${board > 0 ? '+' : ''}${Math.round(board)} Board`, tone: board > 0 ? 'good' : 'bad' });
    const cash = safeNum(impact.cashUsd);
    if (cash) chips.push({ text: formatPaddockCash(cash), tone: cash > 0 ? 'good' : 'bad' });
    const res = safeNum(impact.researchPts);
    if (res) chips.push({ text: `${res > 0 ? '+' : ''}${Math.round(res)} Res`, tone: res > 0 ? 'good' : 'bad' });
  }
  return chips;
}

// ===== FIA Prize Giving Gala =====

export type GalaAwardId = 'WDC' | 'WCC' | 'FASTEST_LAP' | 'PIT_STOP' | 'POLE' | 'ROOKIE';
const GALA_AWARD_IDS: readonly GalaAwardId[] = ['WDC', 'WCC', 'FASTEST_LAP', 'PIT_STOP', 'POLE', 'ROOKIE'];

export interface GalaAward {
  id: GalaAwardId;
  label: string;
  winner: string;
  team?: string;
  value: string;
  accent: string;
  icon: string;
}

export interface GalaFinanceSummary {
  closingBalanceUsd: number;
  incomeUsd: number;
  expenseUsd: number;
  netUsd: number;
  payrollUsd: number;
  freightUsd: number;
  prizeUsd: number;
  costCapSpentM: number;
  nonCapSpentM: number;
  months: number;
}

export interface GalaSnapshot {
  season: number;
  createdAtIso: string;
  pending: boolean;
  dismissed: boolean;
  awards: GalaAward[];
  finance: GalaFinanceSummary;
}

// ===== Next-Year Car Launch Concept =====

export const LAUNCH_CONCEPT_GRANT_PTS = 12;
export const LAUNCH_CONCEPT_ORDER = ['BALANCED', 'HIGH_DOWNFORCE', 'LOW_DRAG_SPEED', 'TYRE_COOLING'] as const;
export type LaunchConceptId = (typeof LAUNCH_CONCEPT_ORDER)[number];

export interface LaunchConceptMeta {
  id: LaunchConceptId;
  label: string;
  short: string;
  tagline: string;
  accent: string;
  weights: Record<PartType, number>;
}

export const LAUNCH_CONCEPTS: Record<LaunchConceptId, LaunchConceptMeta> = {
  BALANCED: {
    id: 'BALANCED',
    label: 'Balanced',
    short: 'BAL',
    tagline: 'Even split across all six part groups',
    accent: '#38bdf8',
    weights: {
      FRONT_WING: 1 / 6,
      REAR_WING: 1 / 6,
      UNDERFLOOR: 1 / 6,
      SIDEPODS: 1 / 6,
      CHASSIS: 1 / 6,
      SUSPENSION: 1 / 6,
    },
  },
  HIGH_DOWNFORCE: {
    id: 'HIGH_DOWNFORCE',
    label: 'High Downforce',
    short: 'DF',
    tagline: 'Cornering grip: wings & underfloor',
    accent: '#a78bfa',
    weights: {
      FRONT_WING: 0.27,
      REAR_WING: 0.23,
      UNDERFLOOR: 0.30,
      SIDEPODS: 0.07,
      CHASSIS: 0.07,
      SUSPENSION: 0.06,
    },
  },
  LOW_DRAG_SPEED: {
    id: 'LOW_DRAG_SPEED',
    label: 'Low Drag Speed',
    short: 'DRS',
    tagline: 'Straight-line speed: rear wing & chassis',
    accent: '#fbbf24',
    weights: {
      FRONT_WING: 0.10,
      REAR_WING: 0.30,
      UNDERFLOOR: 0.12,
      SIDEPODS: 0.18,
      CHASSIS: 0.22,
      SUSPENSION: 0.08,
    },
  },
  TYRE_COOLING: {
    id: 'TYRE_COOLING',
    label: 'Tyre & Cooling',
    short: 'TYR',
    tagline: 'Tyre life & cooling: suspension, sidepods & floor',
    accent: '#34d399',
    weights: {
      FRONT_WING: 0.06,
      REAR_WING: 0.06,
      UNDERFLOOR: 0.10,
      SIDEPODS: 0.28,
      CHASSIS: 0.18,
      SUSPENSION: 0.32,
    },
  },
};

export interface LaunchConceptState {
  season: number;
  pending: boolean;
  chosen: LaunchConceptId | null;
  baseCarryPts: number;
  grantPts: number;
  poolPts: number;
  allocated: Record<PartType, number> | null;
  appliedAtIso?: string;
}

export interface PaddockEventsState {
  version: typeof PADDOCK_EVENTS_VERSION;
  seasonYear: number;
  nextDueRound: number;
  active: PaddockDilemma[];
  resolved: ResolvedPaddockDilemma[];
  gala: GalaSnapshot | null;
  launch: LaunchConceptState | null;
}

export interface LaunchConceptPreview {
  conceptId: LaunchConceptId;
  basePts: number;
  grantPts: number;
  poolPts: number;
  allocated: Record<PartType, number>;
  meta: LaunchConceptMeta;
}

// ===== Helpers =====

function isPaddockKind(value: unknown): value is PaddockDilemmaKind {
  return typeof value === 'string' && (PADDOCK_DILEMMA_KINDS as readonly string[]).includes(value);
}

function isLaunchConceptId(value: unknown): value is LaunchConceptId {
  return typeof value === 'string' && (LAUNCH_CONCEPT_ORDER as readonly string[]).includes(value);
}

function driverDb(id: string) {
  return getDriverDbById(id) ?? DRIVERS_DATABASE.find((d) => d.id === id);
}

function driverName(state: CareerStateV2, id: string): string {
  const db = driverDb(id);
  if (!db) return id || '—';
  return resolveDisplayName(
    db.fullName,
    db.parodyFullName,
    state.customNameOverrides,
    nameOverrideKey('driver', db.id),
  );
}

function driverCode(state: CareerStateV2, id: string): string {
  void state;
  return driverDb(id)?.code ?? (id ? id.slice(0, 3).toUpperCase() : '—');
}

function teamName(state: CareerStateV2, short: string | null | undefined): string {
  if (!short) return '—';
  if (state.customTeam && state.customTeam.short === short) return state.customTeam.name;
  const team = findTeamById(short);
  if (!team) return short;
  return teamDisplayName(team, state.customNameOverrides);
}

function teamColor(state: CareerStateV2, short: string | null | undefined): string {
  if (!short) return '#f59e0b';
  if (state.customTeam && state.customTeam.short === short) return state.customTeam.livery.primary;
  const team = findTeamById(short);
  return team?.color ?? '#f59e0b';
}

function teamShortOf(state: CareerStateV2, short: string | null | undefined): TeamShort | '' {
  if (!short) return '';
  const team = findTeamById(short);
  if (team) return team.short;
  return state.customTeam && state.customTeam.short === short ? (state.customTeam.short as TeamShort) : '';
}

function activeDriverIds(state: CareerStateV2): string[] {
  const seats = state.activeSeats;
  if (!seats) return [];
  return [...new Set([seats.car1DriverId, seats.car2DriverId].filter((id): id is string => Boolean(id)))];
}

function ensureProgressEntry(state: CareerStateV2, id: string): DriverProgressEntry {
  if (!state.driverProgression || typeof state.driverProgression !== 'object' || Array.isArray(state.driverProgression)) {
    state.driverProgression = {};
  }
  const raw = state.driverProgression[id];
  let entry: DriverProgressEntry | undefined =
    raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : undefined;
  if (!entry) {
    const db = driverDb(id);
    entry = {
      ovr: db?.ovr ?? 60,
      pace: db?.pace ?? 60,
      racecraft: db?.racecraft ?? 60,
      smoothness: db?.smoothness ?? 60,
      superLicencePts: db?.superLicencePts ?? 0,
      age: db?.age ?? 20,
      feederPts: 0,
    };
    state.driverProgression[id] = entry;
  }
  return entry;
}

function adjustReputation(state: CareerStateV2, delta: number): void {
  state.teamReputation = clamp(safeNum(state.teamReputation) + delta, 0, 100);
  if (!Array.isArray(state.reputationHistory)) state.reputationHistory = [];
  state.reputationHistory.push({ dateIso: state.currentDateIso, reputation: Math.round(state.teamReputation) });
  if (state.reputationHistory.length > 12) state.reputationHistory.shift();
}

function applyPaddockImpacts(state: CareerStateV2, impacts: readonly PaddockImpact[]): void {
  for (const impact of impacts) {
    if (!impact) continue;
    const reputation = safeNum(impact.reputation);
    if (reputation) adjustReputation(state, reputation);
    const board = safeNum(impact.board);
    if (board) state.boardConfidence = clamp(safeNum(state.boardConfidence) + board, 0, 100);
    const cash = safeNum(impact.cashUsd);
    if (cash) state.balanceUsd = safeNum(state.balanceUsd) + Math.round(cash);
    const morale = safeNum(impact.morale);
    if (morale) {
      for (const id of activeDriverIds(state)) {
        const entry = ensureProgressEntry(state, id);
        entry.seasonMorale = clamp((typeof entry.seasonMorale === 'number' && Number.isFinite(entry.seasonMorale) ? entry.seasonMorale : 70) + morale, 0, 100);
      }
    }
    const research = safeNum(impact.researchPts);
    if (research) {
      if (!state.nextSeasonResearchByPart) {
        state.nextSeasonResearchByPart = {} as Record<PartType, number>;
      }
      const share = research / PADDOCK_PART_ORDER.length;
      for (const part of PADDOCK_PART_ORDER) {
        state.nextSeasonResearchByPart[part] = safeNum(state.nextSeasonResearchByPart[part]) + share;
      }
      state.nextSeasonResearchPts = safeNum(state.nextSeasonResearchPts) + research;
    }
  }
}

function makeDilemma(
  state: CareerStateV2,
  kind: PaddockDilemmaKind,
  title: string,
  subject: string,
  choices: PaddockChoice[],
  context?: PaddockDilemmaContext,
): PaddockDilemma {
  return {
    id: `pd_${state.seasonYear}_${state.currentRound}_${kind.toLowerCase()}`,
    kind,
    season: state.seasonYear,
    round: state.currentRound,
    createdAtIso: state.currentDateIso,
    title,
    subject,
    choices,
    context,
  };
}

// ===== Contextual detectors (real career events) =====

function detectCashCrisis(state: CareerStateV2): PaddockDilemma | null {
  const balance = safeNum(state.balanceUsd);
  const months = Array.isArray(state.cashflowHistory) ? state.cashflowHistory : [];
  const last = months[months.length - 1];
  const negativeMonth =
    !!last &&
    (safeNum(last.balanceUsd) < 0 ||
      (safeNum(last.expenseUsd) > safeNum(last.incomeUsd) && safeNum(last.balanceUsd) < 8_000_000));
  if (balance >= 6_000_000 && !negativeMonth) return null;
  return makeDilemma(state, 'CASH_CRISIS', 'Cash Crunch', `Kas $${(balance / 1_000_000).toFixed(1)}M · tekanan likuiditas`, [
    {
      id: 'cut-costs',
      label: 'Cut costs',
      impacts: [{ cashUsd: 500_000 }, { morale: -4 }],
    },
    {
      id: 'sponsor-fire-sale',
      label: 'Sponsor fire-sale',
      impacts: [{ cashUsd: 1_500_000 }, { board: -2, reputation: -1 }],
    },
  ]);
}

function detectTeammateClash(state: CareerStateV2): PaddockDilemma | null {
  const [d1, d2] = activeDriverIds(state);
  if (!d1 || !d2) return null;
  const book = state.championshipBook;
  if (!book || !book.drivers) return null;
  const lastRound = state.raceCompletedThisRound ? state.currentRound : Math.max(0, state.currentRound - 1);
  if (lastRound < 1) return null;
  const roundsA = Array.isArray(book.drivers[d1]?.rounds) ? book.drivers[d1].rounds : [];
  const roundsB = Array.isArray(book.drivers[d2]?.rounds) ? book.drivers[d2].rounds : [];
  const resA = roundsA.find((r) => r && r.round === lastRound);
  const resB = roundsB.find((r) => r && r.round === lastRound);
  if (!resA || !resB) return null;
  if (!((resA.dnf || resA.dsq) && (resB.dnf || resB.dsq))) return null;
  return makeDilemma(
    state,
    'TEAMMATE_CLASH',
    `Teammates collide · R${lastRound}`,
    `${driverCode(state, d1)} × ${driverCode(state, d2)} — both retired`,
    [
      {
        id: 'zero-tolerance',
        label: 'Zero tolerance',
        impacts: [{ reputation: 3, board: 2 }, { morale: -4 }],
      },
      {
        id: 'protect-drivers',
        label: 'Protect drivers',
        impacts: [{ morale: 3 }, { reputation: -2 }],
      },
      {
        id: 'clear-the-air',
        label: 'Clear-the-air media',
        impacts: [{ morale: 2, reputation: 1, board: -1 }],
      },
    ],
    { driverId: d1, secondDriverId: d2, round: lastRound },
  );
}

function detectTransferRumor(state: CareerStateV2): PaddockDilemma | null {
  const contracts = state.contracts ?? {};
  const soon = activeDriverIds(state)
    .map((id) => ({
      id,
      endYear: Number.isFinite(contracts[id]?.endYear)
        ? Number(contracts[id].endYear)
        : (driverDb(id)?.contractEndYear ?? 9999),
    }))
    .filter((c) => c.endYear <= state.seasonYear + 1)
    .sort((a, b) => a.endYear - b.endYear || a.id.localeCompare(b.id));
  const ticker = Array.isArray(state.inbox)
    ? state.inbox.some((m) => m && m.role === 'Silly Season Transfer Ticker')
    : false;
  if (soon.length === 0 && !ticker) return null;
  const targetId =
    soon[0]?.id ??
    activeDriverIds(state).sort((a, b) => (driverDb(b)?.ovr ?? 0) - (driverDb(a)?.ovr ?? 0))[0];
  if (!targetId) return null;
  const targetName = driverName(state, targetId);
  const endYear = soon[0]?.endYear ?? driverDb(targetId)?.contractEndYear ?? state.seasonYear;
  const subject = soon.length
    ? `${targetName} · kontrak s/d ${endYear}`
    : `Rival paddock whispers around ${targetName}`;
  return makeDilemma(
    state,
    'TRANSFER_RUMOR',
    'Transfer Rumor',
    subject,
    [
      {
        id: 'back-driver',
        label: 'Back him publicly',
        impacts: [{ morale: 3 }, { board: -1 }],
      },
      {
        id: 'open-talks',
        label: 'Listen to rivals',
        impacts: [{ cashUsd: 500_000 }, { morale: -4 }],
      },
      {
        id: 'quiet-extension',
        label: 'Quiet extension',
        impacts: [{ board: 2, morale: 1 }, { cashUsd: -250_000 }],
      },
    ],
    { driverId: targetId, amountUsd: 500_000 },
  );
}

function detectDocumentary(state: CareerStateV2): PaddockDilemma | null {
  const star = activeDriverIds(state)
    .map((id) => {
      const fame = state.commercial?.drivers?.[id]?.marketability;
      const dbFame = driverDb(id)?.marketability ?? 0;
      return { id, fame: typeof fame === 'number' && Number.isFinite(fame) ? fame : dbFame };
    })
    .sort((a, b) => b.fame - a.fame || a.id.localeCompare(b.id))[0];
  if (!star || star.fame < 85) return null;
  return makeDilemma(
    state,
    'DOCUMENTARY',
    'Paddock Documentary',
    `${driverName(state, star.id)} · kamera 24/7`,
    [
      {
        id: 'full-access',
        label: 'Full access',
        impacts: [{ cashUsd: 500_000 }, { reputation: 2 }, { morale: -2 }],
      },
      {
        id: 'limited-access',
        label: 'Limited access',
        impacts: [{ reputation: 1, board: 1 }],
      },
      {
        id: 'decline',
        label: 'Decline',
        impacts: [{ morale: 2 }],
      },
    ],
    { driverId: star.id },
  );
}

function detectRivalSurge(state: CareerStateV2): PaddockDilemma | null {
  const points = state.teamPoints ?? {};
  const playerPts = safeNum(points[state.playerTeamId]);
  const rival = Object.entries(points)
    .filter(([short, pts]) => short !== state.playerTeamId && typeof pts === 'number' && Number.isFinite(pts))
    .map(([short, pts]) => ({ short, pts: safeNum(pts) }))
    .filter((entry) => entry.pts > playerPts)
    .sort((a, b) => b.pts - a.pts || a.short.localeCompare(b.short))[0];
  if (!rival) return null;
  return makeDilemma(
    state,
    'RIVAL_SURGE',
    'Rival Surge',
    `${teamName(state, rival.short)} · ${Math.round(rival.pts)} pts vs ${Math.round(playerPts)}`,
    [
      {
        id: 'push-rd',
        label: 'Push R&D now',
        impacts: [{ cashUsd: -750_000 }, { researchPts: 2 }],
      },
      {
        id: 'media-fightback',
        label: 'Media fightback',
        impacts: [{ reputation: 2 }, { board: -1 }],
      },
      {
        id: 'stay-calm',
        label: 'Stay calm',
        impacts: [{ morale: 2 }],
      },
    ],
    { teamShort: rival.short },
  );
}

function mediaDayDilemma(state: CareerStateV2): PaddockDilemma {
  let gp = `Round ${state.currentRound}`;
  try {
    gp = getRound(state.currentRound).gp;
  } catch {
    // keep fallback label
  }
  return makeDilemma(state, 'PADDOCK_MEDIA', 'Paddock Media Day', `${gp} · kamera paddock`, [
    {
      id: 'open-garage',
      label: 'Open the garage',
      impacts: [{ reputation: 3 }, { morale: -2 }],
    },
    {
      id: 'driver-pr',
      label: 'Driver PR blitz',
      impacts: [{ cashUsd: 250_000 }, { board: 1 }],
    },
    {
      id: 'keep-focus',
      label: 'Keep focus',
      impacts: [{ morale: 2 }],
    },
  ]);
}

const DETECTORS: ReadonlyArray<(state: CareerStateV2) => PaddockDilemma | null> = [
  detectCashCrisis,
  detectTeammateClash,
  detectTransferRumor,
  detectDocumentary,
  detectRivalSurge,
];

function buildDilemmas(state: CareerStateV2, resolved: readonly ResolvedPaddockDilemma[]): PaddockDilemma[] {
  const all: PaddockDilemma[] = [];
  for (const detect of DETECTORS) {
    const found = detect(state);
    if (found) all.push(found);
  }
  all.push(mediaDayDilemma(state));
  const recent = new Set(
    resolved
      .filter((r) => r && r.season === state.seasonYear && r.round > state.currentRound - 6)
      .map((r) => r.kind),
  );
  const n = all.length;
  const shift = (((state.seasonYear + state.currentRound) % n) + n) % n;
  const rotated = [...all.slice(shift), ...all.slice(0, shift)];
  let picked = rotated.filter((d) => !recent.has(d.kind)).slice(0, 2);
  if (picked.length === 0) picked = rotated.slice(0, Math.min(2, rotated.length));
  return picked;
}

// ===== Gala helpers =====

function buildGalaFinance(state: CareerStateV2, closingSeason: number): GalaFinanceSummary {
  const rows = Array.isArray(state.cashflowHistory)
    ? state.cashflowHistory.filter((row) => row && typeof row.month === 'string' && row.month.startsWith(`${closingSeason}-`))
    : [];
  let incomeUsd = 0;
  let expenseUsd = 0;
  let payrollUsd = 0;
  let freightUsd = 0;
  for (const row of rows) {
    incomeUsd += Math.max(0, safeNum(row.incomeUsd));
    expenseUsd += Math.max(0, safeNum(row.expenseUsd));
    payrollUsd += Math.max(0, safeNum(row.payrollUsd));
    freightUsd += Math.max(0, safeNum(row.freightUsd));
  }
  const closingBalanceUsd = Math.round(safeNum(state.balanceUsd));
  const prizeUsd = Math.round(Math.max(0, safeNum(state.concorde?.prizeUsd)));
  return {
    closingBalanceUsd,
    incomeUsd: Math.round(incomeUsd),
    expenseUsd: Math.round(expenseUsd),
    netUsd: Math.round(incomeUsd - expenseUsd),
    payrollUsd: Math.round(payrollUsd),
    freightUsd: Math.round(freightUsd),
    prizeUsd,
    costCapSpentM: Math.round(Math.max(0, safeNum(state.costCapSpentM)) * 10) / 10,
    nonCapSpentM: Math.round(Math.max(0, safeNum(state.nonCapSpentM)) * 10) / 10,
    months: rows.length,
  };
}

// ===== Launch concept helpers =====

function createPendingLaunch(state: CareerStateV2): LaunchConceptState {
  const baseCarryPts = Math.max(0, Math.round(safeNum(state.nextSeasonResearchPts)));
  return {
    season: state.seasonYear,
    pending: true,
    chosen: null,
    baseCarryPts,
    grantPts: LAUNCH_CONCEPT_GRANT_PTS,
    poolPts: baseCarryPts + LAUNCH_CONCEPT_GRANT_PTS,
    allocated: null,
  };
}

function hasLaunchDeadlinePassed(state: CareerStateV2): boolean {
  if (state.currentRound > 1 || state.raceCompletedThisRound) return true;
  if (state.currentRound < 1) return false;
  try {
    const opening = getRound(1);
    const startIso = `${state.seasonYear}${opening.startDate.slice(4)}`;
    return typeof state.currentDateIso === 'string' && state.currentDateIso >= startIso;
  } catch {
    return false;
  }
}

export function allocateLaunchPoints(poolPts: number, conceptId: LaunchConceptId): Record<PartType, number> {
  const weights = (LAUNCH_CONCEPTS[conceptId] ?? LAUNCH_CONCEPTS.BALANCED).weights;
  const pool = Math.max(0, Math.round(safeNum(poolPts)));
  const out = {} as Record<PartType, number>;
  let heaviest: PartType = PADDOCK_PART_ORDER[0];
  let heaviestWeight = -1;
  for (const part of PADDOCK_PART_ORDER) {
    const weight = safeNum(weights[part]);
    if (weight > heaviestWeight) {
      heaviestWeight = weight;
      heaviest = part;
    }
  }
  let remaining = pool;
  for (const part of PADDOCK_PART_ORDER) {
    if (part === heaviest) continue;
    const pts = Math.round(pool * safeNum(weights[part]) * 100) / 100;
    out[part] = pts;
    remaining -= pts;
  }
  out[heaviest] = Math.round(remaining * 100) / 100;
  return out;
}

function applyLaunchState(store: PaddockEventsState, state: CareerStateV2, conceptId: LaunchConceptId): boolean {
  const launch = store.launch;
  if (!launch || !launch.pending || launch.season !== state.seasonYear || !isLaunchConceptId(conceptId)) return false;
  const basePts = Math.max(0, Math.round(safeNum(state.nextSeasonResearchPts)));
  const grantPts =
    typeof launch.grantPts === 'number' && Number.isFinite(launch.grantPts) && launch.grantPts > 0
      ? Math.round(launch.grantPts)
      : LAUNCH_CONCEPT_GRANT_PTS;
  const poolPts = basePts + grantPts;
  const allocated = allocateLaunchPoints(poolPts, conceptId);
  const byPart = {} as Record<PartType, number>;
  for (const part of PADDOCK_PART_ORDER) byPart[part] = allocated[part];
  state.nextSeasonResearchPts = poolPts;
  state.nextSeasonResearchByPart = byPart;
  launch.baseCarryPts = basePts;
  launch.grantPts = grantPts;
  launch.poolPts = poolPts;
  launch.chosen = conceptId;
  launch.allocated = { ...allocated };
  launch.appliedAtIso = state.currentDateIso;
  launch.pending = false;
  return true;
}

export function previewLaunchConcept(state: CareerStateV2, conceptId: LaunchConceptId): LaunchConceptPreview | null {
  const launch = state.paddockEvents?.launch;
  if (!launch || !launch.pending || launch.season !== state.seasonYear || !isLaunchConceptId(conceptId)) return null;
  const basePts = Math.max(0, Math.round(safeNum(state.nextSeasonResearchPts)));
  const grantPts =
    typeof launch.grantPts === 'number' && Number.isFinite(launch.grantPts) && launch.grantPts > 0
      ? Math.round(launch.grantPts)
      : LAUNCH_CONCEPT_GRANT_PTS;
  const poolPts = basePts + grantPts;
  return {
    conceptId,
    basePts,
    grantPts,
    poolPts,
    allocated: allocateLaunchPoints(poolPts, conceptId),
    meta: LAUNCH_CONCEPTS[conceptId],
  };
}

export function getPendingLaunch(state: CareerStateV2): LaunchConceptState | null {
  const launch = state.paddockEvents?.launch;
  return launch && launch.pending && launch.season === state.seasonYear ? launch : null;
}

export function isLaunchConceptPending(state: CareerStateV2): boolean {
  return getPendingLaunch(state) !== null;
}

// ===== Normalization (merge-safe) =====

export function createDefaultPaddockEventsState(seasonYear = 2026, _currentRound = 4): PaddockEventsState {
  return {
    version: PADDOCK_EVENTS_VERSION,
    seasonYear,
    nextDueRound: 4,
    active: [],
    resolved: [],
    gala: null,
    launch: null,
  };
}

function normalizeImpact(raw: unknown): PaddockImpact | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<PaddockImpact>;
  const out: PaddockImpact = {};
  if (typeof r.reputation === 'number' && Number.isFinite(r.reputation)) out.reputation = r.reputation;
  if (typeof r.morale === 'number' && Number.isFinite(r.morale)) out.morale = r.morale;
  if (typeof r.board === 'number' && Number.isFinite(r.board)) out.board = r.board;
  if (typeof r.cashUsd === 'number' && Number.isFinite(r.cashUsd)) out.cashUsd = r.cashUsd;
  if (typeof r.researchPts === 'number' && Number.isFinite(r.researchPts)) out.researchPts = r.researchPts;
  return Object.keys(out).length > 0 ? out : null;
}

function normalizeChoice(raw: unknown): PaddockChoice | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<PaddockChoice>;
  if (typeof r.id !== 'string' || !r.id || typeof r.label !== 'string' || !r.label) return null;
  if (!Array.isArray(r.impacts)) return null;
  const impacts = r.impacts.map(normalizeImpact).filter((i): i is PaddockImpact => i !== null);
  if (impacts.length === 0) return null;
  return { id: r.id, label: r.label, impacts };
}

function normalizeContext(raw: unknown): PaddockDilemmaContext | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Partial<PaddockDilemmaContext>;
  const out: PaddockDilemmaContext = {};
  if (typeof r.driverId === 'string') out.driverId = r.driverId;
  if (typeof r.secondDriverId === 'string') out.secondDriverId = r.secondDriverId;
  if (typeof r.teamShort === 'string') out.teamShort = r.teamShort;
  if (typeof r.round === 'number' && Number.isFinite(r.round)) out.round = Math.round(r.round);
  if (typeof r.amountUsd === 'number' && Number.isFinite(r.amountUsd)) out.amountUsd = r.amountUsd;
  return Object.keys(out).length > 0 ? out : undefined;
}

function normalizeDilemma(raw: unknown): PaddockDilemma | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<PaddockDilemma>;
  if (typeof r.id !== 'string' || !r.id || !isPaddockKind(r.kind)) return null;
  if (typeof r.title !== 'string' || typeof r.subject !== 'string') return null;
  if (!Array.isArray(r.choices)) return null;
  const choices = r.choices.map(normalizeChoice).filter((c): c is PaddockChoice => c !== null);
  if (choices.length < 2 || choices.length > 3) return null;
  return {
    id: r.id,
    kind: r.kind,
    season: Number.isInteger(r.season) ? (r.season as number) : 2026,
    round: Number.isInteger(r.round) ? clamp(r.round as number, 1, 24) : 1,
    createdAtIso: typeof r.createdAtIso === 'string' ? r.createdAtIso : '',
    title: r.title,
    subject: r.subject,
    choices,
    context: normalizeContext(r.context),
  };
}

function normalizeResolved(raw: unknown): ResolvedPaddockDilemma | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<ResolvedPaddockDilemma>;
  if (typeof r.id !== 'string' || !isPaddockKind(r.kind)) return null;
  if (typeof r.choiceId !== 'string' || typeof r.label !== 'string') return null;
  const impacts = Array.isArray(r.impacts)
    ? r.impacts.map(normalizeImpact).filter((i): i is PaddockImpact => i !== null)
    : [];
  return {
    id: r.id,
    kind: r.kind,
    season: Number.isInteger(r.season) ? (r.season as number) : 2026,
    round: Number.isInteger(r.round) ? clamp(r.round as number, 1, 24) : 1,
    choiceId: r.choiceId,
    label: r.label,
    impacts,
    resolvedIso: typeof r.resolvedIso === 'string' ? r.resolvedIso : '',
  };
}

function normalizeAward(raw: unknown): GalaAward | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<GalaAward>;
  if (!GALA_AWARD_IDS.includes(r.id as GalaAwardId)) return null;
  if (typeof r.label !== 'string' || typeof r.winner !== 'string' || typeof r.value !== 'string') return null;
  return {
    id: r.id as GalaAwardId,
    label: r.label,
    winner: r.winner,
    team: typeof r.team === 'string' && r.team ? r.team : undefined,
    value: r.value,
    accent: typeof r.accent === 'string' && r.accent ? r.accent : '#f59e0b',
    icon: typeof r.icon === 'string' && r.icon ? r.icon : '🏆',
  };
}

function normalizeGala(raw: unknown): GalaSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<GalaSnapshot>;
  const season = Number.isInteger(r.season) ? (r.season as number) : 0;
  if (season < 2020 || !Array.isArray(r.awards)) return null;
  const awards = r.awards.map(normalizeAward).filter((a): a is GalaAward => a !== null);
  if (awards.length === 0) return null;
  const f = (r.finance && typeof r.finance === 'object' ? r.finance : {}) as Partial<GalaFinanceSummary>;
  const pending = r.pending === true;
  return {
    season,
    createdAtIso: typeof r.createdAtIso === 'string' ? r.createdAtIso : '',
    pending,
    dismissed: !pending,
    awards,
    finance: {
      closingBalanceUsd: Math.round(safeNum(f.closingBalanceUsd)),
      incomeUsd: Math.round(Math.max(0, safeNum(f.incomeUsd))),
      expenseUsd: Math.round(Math.max(0, safeNum(f.expenseUsd))),
      netUsd: Math.round(safeNum(f.netUsd)),
      payrollUsd: Math.round(Math.max(0, safeNum(f.payrollUsd))),
      freightUsd: Math.round(Math.max(0, safeNum(f.freightUsd))),
      prizeUsd: Math.round(Math.max(0, safeNum(f.prizeUsd))),
      costCapSpentM: Math.max(0, safeNum(f.costCapSpentM)),
      nonCapSpentM: Math.max(0, safeNum(f.nonCapSpentM)),
      months: Math.max(0, Math.round(safeNum(f.months))),
    },
  };
}

function normalizeLaunch(raw: unknown, safeSeason: number): LaunchConceptState | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<LaunchConceptState>;
  if (r.season !== safeSeason) return null;
  const chosen = isLaunchConceptId(r.chosen) ? r.chosen : null;
  const pending = r.pending === true && chosen === null;
  let allocated: Record<PartType, number> | null = null;
  if (r.allocated && typeof r.allocated === 'object') {
    const source = r.allocated as Partial<Record<PartType, number>>;
    const out = {} as Record<PartType, number>;
    let valid = true;
    for (const part of PADDOCK_PART_ORDER) {
      const value = source[part];
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
        valid = false;
        break;
      }
      out[part] = value;
    }
    if (valid) allocated = out;
  }
  const baseCarryPts = Math.max(0, Math.round(safeNum(r.baseCarryPts)));
  const grantPts =
    r.grantPts == null ? LAUNCH_CONCEPT_GRANT_PTS : Math.max(0, Math.round(safeNum(r.grantPts)));
  const poolPts =
    typeof r.poolPts === 'number' && Number.isFinite(r.poolPts)
      ? Math.max(0, Math.round(r.poolPts))
      : baseCarryPts + grantPts;
  return {
    season: safeSeason,
    pending,
    chosen,
    baseCarryPts,
    grantPts,
    poolPts,
    allocated,
    appliedAtIso: typeof r.appliedAtIso === 'string' ? r.appliedAtIso : undefined,
  };
}

export function normalizePaddockEventsState(
  raw: unknown,
  seasonYear = 2026,
  currentRound = 4,
): PaddockEventsState {
  const safeSeason = Number.isInteger(seasonYear) && seasonYear > 2000 ? seasonYear : 2026;
  const safeRound = clamp(Math.round(Number.isFinite(currentRound) ? currentRound : 4), 1, 24);
  const base = createDefaultPaddockEventsState(safeSeason, safeRound);
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<PaddockEventsState>;
  const rawSeason = Number.isInteger(r.seasonYear) ? (r.seasonYear as number) : safeSeason;
  const sameSeason = rawSeason === safeSeason;
  base.seasonYear = safeSeason;
  base.nextDueRound =
    sameSeason && Number.isInteger(r.nextDueRound) ? clamp(r.nextDueRound as number, 1, 25) : 4;
  if (sameSeason && Array.isArray(r.active)) {
    base.active = r.active
      .map(normalizeDilemma)
      .filter((d): d is PaddockDilemma => d !== null)
      .slice(0, 2);
  }
  if (Array.isArray(r.resolved)) {
    base.resolved = r.resolved
      .map(normalizeResolved)
      .filter((d): d is ResolvedPaddockDilemma => d !== null)
      .slice(-40);
  }
  base.gala = normalizeGala(r.gala);
  base.launch = normalizeLaunch(r.launch, safeSeason);
  return base;
}

// ===== Lifecycle APIs =====

/**
 * Merge-safe idempotent hook: normalizes the store, recreates a legacy launch record for
 * post-2026 pre-season saves, auto-applies Balanced once the opening race weekend arrives,
 * and generates 1–2 contextual dilemmas roughly every 3 GPs.
 */
export function ensurePaddockEvents(state: CareerStateV2): boolean {
  let mutated = false;
  let store = state.paddockEvents as PaddockEventsState | undefined;
  const needsNormalize =
    !store ||
    typeof store !== 'object' ||
    store.version !== PADDOCK_EVENTS_VERSION ||
    store.seasonYear !== state.seasonYear ||
    !Array.isArray(store.active) ||
    !Array.isArray(store.resolved);
  if (needsNormalize) {
    store = normalizePaddockEventsState(store, state.seasonYear, state.currentRound);
    state.paddockEvents = store;
    mutated = true;
  }
  const pe = store as PaddockEventsState;
  if (!pe.launch && state.seasonYear > 2026) {
    // Legacy / pre-V3-13 save: every post-2026 season is entitled to the launch concept grant.
    // It stays pending only while the opening race weekend deadline has not passed; otherwise
    // the deadline check below applies Balanced immediately (once, since launch is then recorded).
    pe.launch = createPendingLaunch(state);
    mutated = true;
  }
  if (pe.launch?.pending && pe.launch.season === state.seasonYear && hasLaunchDeadlinePassed(state)) {
    if (applyLaunchState(pe, state, 'BALANCED')) mutated = true;
  }
  if (
    pe.active.length === 0 &&
    state.currentRound >= pe.nextDueRound &&
    state.currentRound >= 1 &&
    state.currentRound <= 24
  ) {
    pe.active = buildDilemmas(state, pe.resolved).slice(0, 2);
    pe.nextDueRound = Math.min(25, state.currentRound + 3);
    mutated = true;
  }
  return mutated;
}

export function resolvePaddockDilemma(
  state: CareerStateV2,
  dilemmaId: string,
  choiceId: string,
): PaddockResolveResult {
  ensurePaddockEvents(state);
  const pe = state.paddockEvents;
  const index = pe.active.findIndex((d) => d && d.id === dilemmaId);
  if (index < 0) {
    return { ok: false, chips: [], message: 'Dilemma sudah selesai.' };
  }
  const dilemma = pe.active[index];
  const choice = dilemma.choices.find((c) => c.id === choiceId);
  if (!choice) {
    return { ok: false, dilemma, chips: [], message: 'Pilihan tidak dikenal.' };
  }
  applyPaddockImpacts(state, choice.impacts);
  pe.active.splice(index, 1);
  pe.resolved.push({
    id: dilemma.id,
    kind: dilemma.kind,
    season: dilemma.season,
    round: dilemma.round,
    choiceId: choice.id,
    label: choice.label,
    impacts: choice.impacts.map((i) => ({ ...i })),
    resolvedIso: state.currentDateIso,
  });
  if (pe.resolved.length > 40) pe.resolved = pe.resolved.slice(-40);
  const chips = chipsForImpact(choice.impacts);
  return {
    ok: true,
    dilemma,
    resolved: pe.resolved[pe.resolved.length - 1],
    chips,
    message: `PADDOCK · ${dilemma.title} → ${choice.label}${chips.length ? ` (${chips.map((c) => c.text).join(' · ')})` : ''}`,
  };
}

/**
 * Captures the FIA Prize Giving Gala snapshot from the closing season's championship book
 * before archiveSeasonInChampionshipBook resets it. Pending until dismissPaddockGala().
 */
export function capturePaddockGala(
  state: CareerStateV2,
  closingSeason: number,
  fallback?: { wdc?: string; wcc?: string },
): GalaSnapshot {
  let pe = state.paddockEvents;
  if (!pe || typeof pe !== 'object' || pe.version !== PADDOCK_EVENTS_VERSION) {
    pe = createDefaultPaddockEventsState(closingSeason, state.currentRound);
    state.paddockEvents = pe;
  }
  const book = state.championshipBook;
  const rawDrivers = book && book.drivers && typeof book.drivers === 'object' ? Object.values(book.drivers) : [];
  const driverRecords = rawDrivers.filter(
    (r): r is DriverSeasonRecord => Boolean(r) && typeof r === 'object' && typeof r.driverId === 'string',
  );
  const rawTeams = book && book.teams && typeof book.teams === 'object' ? Object.values(book.teams) : [];
  const teamRecords = rawTeams.filter(
    (r): r is TeamSeasonRecord => Boolean(r) && typeof r === 'object' && typeof r.teamShort === 'string',
  );
  const rankedDrivers = [...driverRecords].sort(
    (a, b) =>
      compareFiaCountback(safeNum(a.points), a.finishCounts, safeNum(b.points), b.finishCounts) ||
      a.driverId.localeCompare(b.driverId),
  );
  const rankedTeams = [...teamRecords].sort(
    (a, b) =>
      compareFiaCountback(safeNum(a.points), a.finishCounts, safeNum(b.points), b.finishCounts) ||
      a.teamShort.localeCompare(b.teamShort),
  );
  const history = Array.isArray(state.seasonHistory)
    ? [...state.seasonHistory].reverse().find((s) => s && s.season === closingSeason)
    : undefined;

  // WDC
  const wdcRec = rankedDrivers[0];
  const wdcName = wdcRec ? driverName(state, wdcRec.driverId) : fallback?.wdc || history?.wdc || '—';
  const wdcTeamShort = wdcRec?.teamShort || driverDb(wdcRec?.driverId ?? '')?.currentTeamShort || '';
  const wdcTeam = wdcTeamShort ? teamName(state, wdcTeamShort) : undefined;
  const wdcValue = wdcRec
    ? `${formatPts(wdcRec.points)} pts · ${Math.round(safeNum(wdcRec.wins))} wins`
    : '—';

  // WCC
  const wccRec = rankedTeams[0];
  let wccTeamName = wccRec ? teamName(state, wccRec.teamShort) : '';
  let wccShort = wccRec?.teamShort ?? '';
  if (!wccTeamName) {
    const raw = fallback?.wcc || history?.wcc || '—';
    const mappedShort = teamShortOf(state, raw);
    wccTeamName = mappedShort ? teamName(state, mappedShort) : raw;
    if (mappedShort) wccShort = mappedShort;
  }
  const wccValue = wccRec
    ? `${formatPts(wccRec.points)} pts · ${Math.round(safeNum(wccRec.wins))} wins`
    : '—';

  // DHL Fastest Lap
  const flRec = [...driverRecords].sort(
    (a, b) =>
      safeNum(b.fastestLaps) - safeNum(a.fastestLaps) ||
      compareFiaCountback(safeNum(a.points), a.finishCounts, safeNum(b.points), b.finishCounts),
  )[0];
  const hasFl = Boolean(flRec) && safeNum(flRec?.fastestLaps) > 0;
  const flWinner = hasFl && flRec ? driverName(state, flRec.driverId) : '—';
  const flTeamShort = hasFl && flRec ? flRec.teamShort || driverDb(flRec.driverId)?.currentTeamShort || '' : '';
  const flValue = flRec ? `${Math.round(safeNum(flRec.fastestLaps))} fastest lap${Math.round(safeNum(flRec.fastestLaps)) === 1 ? '' : 's'}` : '—';

  // DHL Fastest Pit Stop
  const pitRec = [...teamRecords].sort(
    (a, b) =>
      safeNum(b.pitStopPoints) - safeNum(a.pitStopPoints) ||
      safeNum(b.fastestPitStops) - safeNum(a.fastestPitStops) ||
      compareFiaCountback(safeNum(a.points), a.finishCounts, safeNum(b.points), b.finishCounts),
  )[0];
  const hasPit = Boolean(pitRec) && (safeNum(pitRec?.pitStopPoints) > 0 || safeNum(pitRec?.fastestPitStops) > 0);
  const pitWinner = hasPit && pitRec ? teamName(state, pitRec.teamShort) : '—';
  const pitValue = pitRec
    ? `${Math.round(safeNum(pitRec.fastestPitStops))} stops · ${Math.round(safeNum(pitRec.pitStopPoints))} pts`
    : '—';

  // Pirelli Pole Trophy
  const poleRec = [...driverRecords].sort(
    (a, b) =>
      safeNum(b.poles) - safeNum(a.poles) ||
      compareFiaCountback(safeNum(a.points), a.finishCounts, safeNum(b.points), b.finishCounts),
  )[0];
  const hasPole = Boolean(poleRec) && safeNum(poleRec?.poles) > 0;
  const poleWinner = hasPole && poleRec ? driverName(state, poleRec.driverId) : '—';
  const poleTeamShort = hasPole && poleRec ? poleRec.teamShort || driverDb(poleRec.driverId)?.currentTeamShort || '' : '';
  const poleValue = poleRec ? `${Math.round(safeNum(poleRec.poles))} poles` : '—';

  // Rookie of the Year (no prior F1 season before closingSeason; else least experienced starter)
  let rookieRec: DriverSeasonRecord | undefined;
  let rookiePriorF1 = 0;
  if (driverRecords.length > 0 && book) {
    const eligible = driverRecords
      .filter((rec) => safeNum(rec.starts) > 0 || safeNum(rec.points) > 0)
      .map((rec) => {
        const all = getDriverAllTimeStats(book, rec.driverId);
        const priorF1 = Array.isArray(all.seasons)
          ? all.seasons.filter((s) => s && s.series === 'F1' && safeNum(s.season) < closingSeason).length
          : 0;
        const age = state.driverProgression?.[rec.driverId]?.age ?? driverDb(rec.driverId)?.age ?? 99;
        return { rec, priorF1, age };
      })
      .sort(
        (a, b) =>
          a.priorF1 - b.priorF1 ||
          compareFiaCountback(safeNum(a.rec.points), a.rec.finishCounts, safeNum(b.rec.points), b.rec.finishCounts) ||
          a.age - b.age,
      );
    rookieRec = eligible[0]?.rec;
    rookiePriorF1 = eligible[0]?.priorF1 ?? 0;
  }
  const rookieWinner = rookieRec ? driverName(state, rookieRec.driverId) : '—';
  const rookieTeamShort = rookieRec
    ? rookieRec.teamShort || driverDb(rookieRec.driverId)?.currentTeamShort || ''
    : '';
  const rookieValue = rookieRec
    ? `${formatPts(rookieRec.points)} pts${rookiePriorF1 === 0 ? ' · rookie' : ''}`
    : '—';

  const awards: GalaAward[] = [
    {
      id: 'WDC',
      label: "World Drivers' Champion",
      winner: wdcName,
      team: wdcTeam,
      value: wdcValue,
      accent: teamColor(state, wdcTeamShort),
      icon: '🏆',
    },
    {
      id: 'WCC',
      label: "Constructors' Champion",
      winner: wccTeamName || '—',
      value: wccValue,
      accent: teamColor(state, wccShort),
      icon: '🏆',
    },
    {
      id: 'FASTEST_LAP',
      label: 'DHL Fastest Lap',
      winner: flWinner,
      team: flTeamShort ? teamName(state, flTeamShort) : undefined,
      value: flValue,
      accent: teamColor(state, flTeamShort),
      icon: '⚡',
    },
    {
      id: 'PIT_STOP',
      label: 'DHL Fastest Pit Stop',
      winner: pitWinner,
      value: pitValue,
      accent: teamColor(state, pitRec?.teamShort ?? ''),
      icon: '🔧',
    },
    {
      id: 'POLE',
      label: 'Pirelli Pole Trophy',
      winner: poleWinner,
      team: poleTeamShort ? teamName(state, poleTeamShort) : undefined,
      value: poleValue,
      accent: teamColor(state, poleTeamShort),
      icon: '🎯',
    },
    {
      id: 'ROOKIE',
      label: 'Rookie of the Year',
      winner: rookieWinner,
      team: rookieTeamShort ? teamName(state, rookieTeamShort) : undefined,
      value: rookieValue,
      accent: teamColor(state, rookieTeamShort),
      icon: '🌟',
    },
  ];
  const snapshot: GalaSnapshot = {
    season: closingSeason,
    createdAtIso: state.currentDateIso,
    pending: true,
    dismissed: false,
    awards,
    finance: buildGalaFinance(state, closingSeason),
  };
  pe.gala = snapshot;
  return snapshot;
}

export function dismissPaddockGala(state: CareerStateV2): boolean {
  ensurePaddockEvents(state);
  const gala = state.paddockEvents.gala;
  if (!gala || !gala.pending) return false;
  gala.pending = false;
  gala.dismissed = true;
  return true;
}

/**
 * Rollover hook: resets the new season's paddock slate, resets the dilemma cadence and
 * prepares the pending Next-Year Car Launch Concept (after launchNextSeasonCar sets carry).
 */
export function beginPaddockSeason(state: CareerStateV2, seasonYear = state.seasonYear): boolean {
  let mutated = false;
  let pe = state.paddockEvents;
  if (!pe || typeof pe !== 'object' || pe.version !== PADDOCK_EVENTS_VERSION || !Array.isArray(pe.active) || !Array.isArray(pe.resolved)) {
    pe = normalizePaddockEventsState(pe, seasonYear, state.currentRound || 1);
    state.paddockEvents = pe;
    mutated = true;
  }
  const store = pe as PaddockEventsState;
  if (store.seasonYear !== seasonYear) {
    store.seasonYear = seasonYear;
    store.nextDueRound = 4;
    store.active = [];
    mutated = true;
  }
  if (store.launch && store.launch.season !== seasonYear) {
    store.launch = null;
    mutated = true;
  }
  if (seasonYear > 2026 && !store.launch) {
    store.launch = createPendingLaunch(state);
    mutated = true;
  }
  if (store.resolved.length > 40) {
    store.resolved = store.resolved.slice(-40);
    mutated = true;
  }
  return mutated;
}

export function applyLaunchConcept(state: CareerStateV2, conceptId: LaunchConceptId): boolean {
  if (!isLaunchConceptId(conceptId)) return false;
  const store = state.paddockEvents;
  if (!store) return false;
  return applyLaunchState(store, state, conceptId);
}
