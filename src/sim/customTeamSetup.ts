/**
 * Setup awal Tim ke-12 (Mode B): kandidat pembalap & staf, biaya, anggaran, dan pilihan otomatis.
 *
 * Aturan biaya awal karier:
 * - Free agent / reserve: biaya tanda tangan 5% gaji semusim (min. $0.05M).
 * - Kontrak aktif di 11 tim F1: buyout dari database + biaya tanda tangan.
 * - Gaji berjalan lewat payroll bulanan seperti biasa. Kategori Cost Cap mengikuti `staffMarket.ts`
 *   & `recruitment.ts`: hanya gaji Race Engineer yang masuk cap, buyout selalu di luar cap.
 *
 * Impor sirkular dengan `careerState` mengikuti pola `powertrainProgram`: hanya dipanggil saat runtime.
 */
import { DRIVERS_DATABASE, getDriverDbById, isSuperLicenceEligible, type DriverDbEntry } from '../data/driversDatabase';
import {
  CAR_ENGINEERS_DATABASE,
  RACE_ENGINEERS_DATABASE,
  getCarEngineerById,
  getRaceEngineerById,
  type CarEngineerDbEntry,
  type CarEngineerRole,
  type RaceEngineerDbEntry,
} from '../data/engineersDatabase';
import {
  addInboxEmail,
  buildCustomTeamEntry,
  getCustomTeamRoster,
  normalizeCustomTeamInput,
  recordExpenditure,
  type CareerStateV2,
  type CustomTeamPresetId,
  type CustomTeamRoster,
} from './careerState';
import {
  FIA_BASE_ENTRY_FEE_USD,
  quotePowertrainSetup,
  setupSigningFeeUsd,
  type PowertrainChoice,
  type PowertrainSetupQuote,
} from './powertrainProgram';
import type { TeamDbEntry } from '../data/teamsDatabase';

export const SETUP_CAR_ROLES: readonly CarEngineerRole[] = ['TECHNICAL_DIRECTOR', 'HEAD_OF_AERO', 'CHIEF_DESIGNER'];
export const SETUP_YOUTH_MAX_AGE = 23;
const SETUP_CONTRACT_SEASONS = 2;
const DEFAULT_AFFINITY_PCT = 45;

/** Roster awal pilihan pemain. Id kosong / tidak valid / ganda diganti roster bawaan. */
export interface CustomTeamRosterOverride {
  car1DriverId: string;
  car2DriverId: string;
  reserveDriverId?: string | null;
  carEngineerIds?: Partial<Record<CarEngineerRole, string>>;
  raceEngineerIds?: Partial<CustomTeamRoster['raceEngineerIds']>;
}

export interface SetupCost {
  signingUsd: number;
  buyoutUsd: number;
  totalUsd: number;
}

type Hireable = { currentTeamShort: string | null; salaryM: number; buyoutM: number };

export function setupHireCost(entry: Hireable): SetupCost {
  const signingUsd = setupSigningFeeUsd(entry.salaryM);
  const buyoutUsd = entry.currentTeamShort ? Math.round(entry.buyoutM * 1e6) : 0;
  return { signingUsd, buyoutUsd, totalUsd: signingUsd + buyoutUsd };
}

export function setupAffinityPct(driverId: string, raceEngineerId: string): number {
  const code = getDriverDbById(driverId)?.code ?? '';
  return getRaceEngineerById(raceEngineerId)?.baseAffinityDrivers[code] ?? DEFAULT_AFFINITY_PCT;
}

// ===== Kandidat =====
/** Boleh mengisi kursi F1: pembalap/reserve F1, atau feeder ber-Super Licence dan minimal 18 tahun. */
export function isSetupDriverEligible(d: DriverDbEntry): boolean {
  return d.tier === 'F1' || d.tier === 'F1_RESERVE' || isSuperLicenceEligible(d);
}

export function getSetupDriverPool(): DriverDbEntry[] {
  return DRIVERS_DATABASE.filter(isSetupDriverEligible).sort((a, b) => b.ovr - a.ovr || b.potential - a.potential);
}

export function getSetupCarEngineerPool(role: CarEngineerRole): CarEngineerDbEntry[] {
  return CAR_ENGINEERS_DATABASE.filter((e) => e.role === role).sort((a, b) => b.ovr - a.ovr);
}

export function getSetupRaceEngineerPool(): RaceEngineerDbEntry[] {
  return [...RACE_ENGINEERS_DATABASE].sort((a, b) => b.ovr - a.ovr);
}

// ===== Roster =====
export function defaultRosterOverride(): CustomTeamRosterOverride {
  const r = getCustomTeamRoster();
  return {
    car1DriverId: r.driverIds[0],
    car2DriverId: r.driverIds[1],
    reserveDriverId: r.reserveDriverId,
    carEngineerIds: { ...r.carEngineerIds },
    raceEngineerIds: { ...r.raceEngineerIds },
  };
}

export function resolveCustomTeamRoster(o: CustomTeamRosterOverride): CustomTeamRoster {
  const def = getCustomTeamRoster();
  const validDriver = (id: string | null | undefined): id is string => {
    const d = id ? getDriverDbById(id) : undefined;
    return !!d && isSetupDriverEligible(d);
  };
  const usedDrivers = new Set<string>();
  const seat = (id: string, fallbacks: readonly string[]): string => {
    const pick = [id, ...fallbacks].find((x) => validDriver(x) && !usedDrivers.has(x)) ?? fallbacks[0];
    usedDrivers.add(pick);
    return pick;
  };
  // Kursi yang valid dipesan lebih dulu supaya cadangan bawaan tidak merebut pilihan pemain.
  const wantsCar2 = validDriver(o.car2DriverId) && o.car2DriverId !== o.car1DriverId ? o.car2DriverId : '';
  const spare = def.driverIds.filter((id) => id !== wantsCar2);
  const car1 = seat(o.car1DriverId, spare);
  const car2 = seat(wantsCar2, def.driverIds);
  const reserve = validDriver(o.reserveDriverId) && !usedDrivers.has(o.reserveDriverId) ? o.reserveDriverId : null;
  if (reserve) usedDrivers.add(reserve);

  const carEngineerIds = { ...def.carEngineerIds };
  for (const role of SETUP_CAR_ROLES) {
    const id = o.carEngineerIds?.[role];
    if (id && getCarEngineerById(id)?.role === role) carEngineerIds[role] = id;
  }
  const re1 = o.raceEngineerIds?.car1EngineerId;
  const re2 = o.raceEngineerIds?.car2EngineerId;
  const defRe = [def.raceEngineerIds.car1EngineerId, def.raceEngineerIds.car2EngineerId];
  const car2Wanted = re2 && getRaceEngineerById(re2) && re2 !== re1 ? re2 : null;
  const car1EngineerId = re1 && getRaceEngineerById(re1) ? re1 : defRe.find((id) => id !== car2Wanted) ?? defRe[0];
  const car2EngineerId = car2Wanted ?? defRe.find((id) => id !== car1EngineerId) ?? defRe[1];
  return {
    driverIds: [car1, car2],
    reserveDriverId: reserve,
    academyDriverIds: def.academyDriverIds.filter((id) => !usedDrivers.has(id)),
    carEngineerIds,
    raceEngineerIds: { car1EngineerId, car2EngineerId },
  };
}

function rosterDriverIds(r: CustomTeamRoster): string[] {
  return r.reserveDriverId ? [...r.driverIds, r.reserveDriverId] : [...r.driverIds];
}

// ===== Anggaran =====
export interface CustomTeamBudget {
  capitalUsd: number;
  powertrain: PowertrainSetupQuote;
  puEntryUsd: number;
  driversUsd: number;
  staffUsd: number;
  remainingUsd: number;
}

export function customPresetTeamEntry(presetId: CustomTeamPresetId): TeamDbEntry {
  return buildCustomTeamEntry(
    normalizeCustomTeamInput({ name: 'Tim', short: 'TIM', primary: '', secondary: '', accent: '' }, presetId),
  );
}

/** Rincian kas hari pertama. Cocok dengan `balanceUsd` hasil `createCareerStateForCustomTeam`. */
export function quoteCustomTeamBudget(
  presetId: CustomTeamPresetId,
  puChoice: PowertrainChoice | null,
  override: CustomTeamRosterOverride,
): CustomTeamBudget {
  const entry = customPresetTeamEntry(presetId);
  const roster = resolveCustomTeamRoster(override);
  const powertrain = quotePowertrainSetup(entry, puChoice);
  const puEntryUsd = powertrain.costUsd + FIA_BASE_ENTRY_FEE_USD;
  let driversUsd = 0;
  for (const id of rosterDriverIds(roster)) {
    const d = getDriverDbById(id);
    if (d) driversUsd += setupHireCost(d).totalUsd;
  }
  let staffUsd = 0;
  for (const role of SETUP_CAR_ROLES) {
    const e = getCarEngineerById(roster.carEngineerIds[role]);
    if (e) staffUsd += setupHireCost(e).totalUsd;
  }
  for (const id of Object.values(roster.raceEngineerIds)) {
    const e = getRaceEngineerById(id);
    if (e) staffUsd += setupHireCost(e).totalUsd;
  }
  const capitalUsd = entry.startingBalanceUsd;
  return {
    capitalUsd,
    powertrain,
    puEntryUsd,
    driversUsd,
    staffUsd,
    remainingUsd: capitalUsd - puEntryUsd - driversUsd - staffUsd,
  };
}

/** Bayar tanda tangan & buyout roster wizard, lalu catat kontrak 2 musim + riwayat staf. */
export function applyCustomTeamSignings(state: CareerStateV2): void {
  const endYear = state.seasonYear + SETUP_CONTRACT_SEASONS - 1;
  const lines: string[] = [];
  let paidUsd = 0;
  const note = (name: string, from: string | null, cost: SetupCost) => {
    paidUsd += cost.totalUsd;
    lines.push(`${name}${from ? ` (dari ${from})` : ''} $${(cost.totalUsd / 1e6).toFixed(2)}M`);
  };

  const seats = [
    [state.activeSeats.car1DriverId, 'MAIN'],
    [state.activeSeats.car2DriverId, 'MAIN'],
    [state.activeSeats.reserveDriverId, 'RESERVE'],
  ] as const;
  for (const [id, role] of seats) {
    const d = id ? getDriverDbById(id) : undefined;
    if (!d) continue;
    const cost = setupHireCost(d);
    recordExpenditure(state, cost.signingUsd, 'DRIVER_SALARY', false);
    if (cost.buyoutUsd > 0) recordExpenditure(state, cost.buyoutUsd, 'DRIVER_BUYOUT', false);
    state.contracts[d.id] = { role, salaryM: d.salaryM, endYear };
    note(d.fullName, d.currentTeamShort, cost);
  }

  const staff: Array<[CarEngineerDbEntry | RaceEngineerDbEntry | undefined, 'CAR' | 'RACE']> = [
    ...SETUP_CAR_ROLES.map((r): [CarEngineerDbEntry | undefined, 'CAR'] => [getCarEngineerById(state.carEngineers[r]), 'CAR']),
    [getRaceEngineerById(state.raceEngineers.car1EngineerId), 'RACE'],
    [getRaceEngineerById(state.raceEngineers.car2EngineerId), 'RACE'],
  ];
  for (const [e, kind] of staff) {
    if (!e) continue;
    const cost = setupHireCost(e);
    recordExpenditure(state, cost.signingUsd, `${kind}_ENGINEER_SALARY`, kind === 'RACE');
    if (cost.buyoutUsd > 0) recordExpenditure(state, cost.buyoutUsd, `${kind}_ENGINEER_BUYOUT`, false);
    const teams = [e.currentTeamShort, state.playerTeamId].filter((t): t is string => !!t);
    state.staffRecords[e.id] = {
      ...(state.staffRecords[e.id] ?? { titles: [] }),
      teams,
      salaryM: e.salaryM,
      contractEndYear: endYear,
      employer: state.playerTeamId,
    };
    state.staffMorale[e.id] ??= 75;
    note(e.fullName, e.currentTeamShort, cost);
  }

  addInboxEmail(state, {
    from: 'Contract Desk',
    role: 'Team Management',
    subject: `Skuad Awal · $${(paidUsd / 1e6).toFixed(2)}M`,
    body: `${lines.join(' · ')}. Kontrak sampai akhir ${endYear}; gaji dibayar bulanan.`,
    tag: 'CONTRACT',
  });
}

// ===== Isi otomatis: pembalap =====
/** Kas yang disisakan auto-pick pembalap untuk staf & operasional. */
const DRIVER_AUTO_BUDGET_SHARE = 0.7;

function driverAutoScore(d: DriverDbEntry, presetId: CustomTeamPresetId): number {
  if (presetId === 'YOUTH_ACADEMY') {
    return d.potential * 0.75 + d.ovr * 0.25 + (d.age <= SETUP_YOUTH_MAX_AGE ? 30 : 0);
  }
  return d.ovr * 0.85 + d.potential * 0.15;
}

/**
 * Pilih 2 pembalap utama + reserve terbaik untuk `cashUsd` (kas setelah PU & entry).
 * Beban = biaya awal + setengah gaji semusim, supaya payroll tidak langsung menguras kas.
 */
export function autoPickDrivers(
  presetId: CustomTeamPresetId,
  cashUsd: number,
): Pick<CustomTeamRosterOverride, 'car1DriverId' | 'car2DriverId' | 'reserveDriverId'> {
  const budget = Math.max(0, cashUsd) * DRIVER_AUTO_BUDGET_SHARE;
  const load = (d: DriverDbEntry, salaryShare = 0.5) => setupHireCost(d).totalUsd + d.salaryM * salaryShare * 1e6;
  const pool = getSetupDriverPool().map((d) => ({ d, load: load(d), score: driverAutoScore(d, presetId) }));
  let best: [DriverDbEntry, DriverDbEntry] | null = null;
  let bestScore = -Infinity;
  let bestLoad = 0;
  for (let i = 0; i < pool.length; i++) {
    for (let j = i + 1; j < pool.length; j++) {
      const total = pool[i].load + pool[j].load;
      if (total > budget) continue;
      const score = pool[i].score + pool[j].score;
      if (score > bestScore || (score === bestScore && total < bestLoad)) {
        best = [pool[i].d, pool[j].d];
        bestScore = score;
        bestLoad = total;
      }
    }
  }
  if (!best) {
    const cheap = [...pool].sort((a, b) => a.load - b.load);
    best = [cheap[0].d, cheap[1].d];
    bestLoad = cheap[0].load + cheap[1].load;
  }
  const pair = best;
  const reserve = pool
    .filter((c) => !c.d.currentTeamShort && c.d !== pair[0] && c.d !== pair[1] && c.load <= budget - bestLoad)
    .sort((a, b) => b.score - a.score)[0];
  return { car1DriverId: pair[0].id, car2DriverId: pair[1].id, reserveDriverId: reserve?.d.id ?? null };
}

// ===== Isi otomatis: staf =====
export const STAFF_FOCUS_IDS = ['HEMAT', 'SEIMBANG', 'AERO', 'RND', 'STRATEGI'] as const;
export type StaffFocusId = (typeof STAFF_FOCUS_IDS)[number];
export const STAFF_FOCUS_LABELS: Record<StaffFocusId, string> = {
  HEMAT: 'Hemat Budget',
  SEIMBANG: 'Seimbang',
  AERO: 'Aero / Kecepatan',
  RND: 'R&D & Riset',
  STRATEGI: 'Strategi & Pit',
};

export const STAFF_BUDGET_IDS = ['HEMAT', 'STANDAR', 'ALL_IN'] as const;
export type StaffBudgetId = (typeof STAFF_BUDGET_IDS)[number];
export const STAFF_BUDGET_META: Record<StaffBudgetId, { label: string; share: number }> = {
  HEMAT: { label: 'Hemat ≤20%', share: 0.2 },
  STANDAR: { label: 'Standar ≤35%', share: 0.35 },
  ALL_IN: { label: 'All-In ≤55%', share: 0.55 },
};

export interface StaffAutoCriteria {
  focus: StaffFocusId;
  allowPoach: boolean;
  budget: StaffBudgetId;
}

export interface StaffAutoResult {
  carEngineerIds: Record<CarEngineerRole, string>;
  raceEngineerIds: CustomTeamRoster['raceEngineerIds'];
  totalUsd: number;
  limitUsd: number;
  /** `false` = staf termurah pun melewati batas alokasi (tetap diisi yang termurah). */
  withinLimit: boolean;
}

function carEngineerScore(e: CarEngineerDbEntry, focus: StaffFocusId): number {
  const r = e.ratings;
  if (focus === 'AERO') return (r.aero * 0.55 + r.chassis * 0.15 + r.suspension * 0.15 + e.ovr * 0.15) * (e.role === 'HEAD_OF_AERO' ? 1.6 : 1);
  if (focus === 'RND') return (r.research * 0.55 + r.manufacturing * 0.25 + e.ovr * 0.2) * (e.role === 'TECHNICAL_DIRECTOR' ? 1.3 : 1);
  if (focus === 'STRATEGI') return e.ovr * 0.6;
  return e.ovr;
}

function raceEngineerScore(e: RaceEngineerDbEntry, focus: StaffFocusId, affinityPct: number): number {
  const r = e.ratings;
  const chemistry = (affinityPct - DEFAULT_AFFINITY_PCT) * 0.08;
  if (focus === 'STRATEGI') return (r.strategyCalls * 0.45 + r.pitSync * 0.35 + r.communication * 0.2) * 1.8 + chemistry;
  if (focus === 'AERO') return (r.setupFeedback * 0.6 + e.ovr * 0.4) * 0.8 + chemistry;
  if (focus === 'RND') return (r.setupFeedback * 0.5 + e.ovr * 0.5) * 0.6 + chemistry;
  return e.ovr * 0.8 + chemistry;
}

/** Isi 5 kursi staf terbaik menurut fokus tanpa melewati batas alokasi (knapsack per kursi). */
export function autoPickStaff(
  criteria: StaffAutoCriteria,
  cashUsd: number,
  driverIds: readonly [string, string],
): StaffAutoResult {
  const limitUsd = Math.max(0, cashUsd) * STAFF_BUDGET_META[criteria.budget].share;
  const allowed = (e: Hireable) => criteria.allowPoach || !e.currentTeamShort;
  // Tiap $1M biaya harus sepadan dengan kenaikan skor; fokus hemat jauh lebih ketat dan ikut menghitung gaji.
  const thrift = (e: Hireable, costUsd: number) =>
    criteria.focus === 'HEMAT' ? (costUsd / 1e6 + e.salaryM) * 6 : (costUsd / 1e6) * 0.8;

  type Option = { ids: string[]; costUsd: number; score: number };
  const groups: Option[][] = SETUP_CAR_ROLES.map((role) =>
    getSetupCarEngineerPool(role).filter(allowed).map((e) => {
      const costUsd = setupHireCost(e).totalUsd;
      return { ids: [e.id], costUsd, score: carEngineerScore(e, criteria.focus) - thrift(e, costUsd) };
    }),
  );
  const race = getSetupRaceEngineerPool().filter(allowed).map((e) => {
    const costUsd = setupHireCost(e).totalUsd;
    const base = -thrift(e, costUsd);
    return {
      id: e.id,
      costUsd,
      s1: base + raceEngineerScore(e, criteria.focus, setupAffinityPct(driverIds[0], e.id)),
      s2: base + raceEngineerScore(e, criteria.focus, setupAffinityPct(driverIds[1], e.id)),
    };
  });
  const pairs: Option[] = [];
  for (const a of race) {
    for (const b of race) {
      if (a !== b) pairs.push({ ids: [a.id, b.id], costUsd: a.costUsd + b.costUsd, score: a.s1 + b.s2 });
    }
  }
  groups.push(pairs);

  // Kombinasi dengan biaya dibulatkan ke atas per $50k; `front[c]` = skor terbaik berbiaya <= c langkah.
  const STEP = 50_000;
  const steps = Math.floor(limitUsd / STEP);
  let front: Array<{ score: number; costUsd: number; ids: string[] } | null> =
    Array.from({ length: steps + 1 }, () => ({ score: 0, costUsd: 0, ids: [] }));
  for (const group of groups) {
    const next: typeof front = new Array(steps + 1).fill(null);
    for (const opt of group) {
      const w = Math.ceil(opt.costUsd / STEP);
      for (let c = w; c <= steps; c++) {
        const prev = front[c - w];
        const cur = next[c];
        if (!prev || (cur && cur.score >= prev.score + opt.score)) continue;
        next[c] = { score: prev.score + opt.score, costUsd: prev.costUsd + opt.costUsd, ids: [...prev.ids, ...opt.ids] };
      }
    }
    front = next;
  }
  let picked = front[steps];
  const withinLimit = !!picked;
  if (!picked) {
    const cheapest = groups.map((g) => [...g].sort((a, b) => a.costUsd - b.costUsd || b.score - a.score)[0]);
    picked = {
      score: 0,
      costUsd: cheapest.reduce((sum, o) => sum + o.costUsd, 0),
      ids: cheapest.flatMap((o) => o.ids),
    };
  }
  const [td, hoa, cd, re1, re2] = picked.ids;
  return {
    carEngineerIds: { TECHNICAL_DIRECTOR: td, HEAD_OF_AERO: hoa, CHIEF_DESIGNER: cd },
    raceEngineerIds: { car1EngineerId: re1, car2EngineerId: re2 },
    totalUsd: picked.costUsd,
    limitUsd,
    withinLimit,
  };
}
