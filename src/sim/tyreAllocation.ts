import type { TyreCompound, WeekendSessionId } from '../types';

/**
 * TASK-10 — FIA Race Weekend Tyre Allocation & Mandatory Tyre Return.
 *
 * Aturan utama (mengikuti regulasi FIA + kartu TASK-10):
 *  - Standard Weekend : 13 set slick (8 Soft, 3 Medium, 2 Hard) + 4 Inter + 3 Wet per pembalap.
 *  - Sprint Weekend   : 12 set slick (6 Soft, 4 Medium, 2 Hard) + 4 Inter + 3 Wet per pembalap.
 *  - Wajib kembalikan : setelah FP1 2 set, FP2 2 set, FP3 2 set -> sisa tepat 7 set slick.
 *                       Sprint: setelah FP1 2 set & setelah SPRINT 2 set -> sisa 8 set slick.
 *                       Setelah Q3: pembalap yang lolos Q3 kembalikan 1 set Soft ekstra.
 *  - Fresh vs Scrubbed: setiap set menyimpan % tyreLife. Ban baru = 100% (FRESH), ban bekas
 *                       sesi latihan/qualifying = 92–96% (SCRUBBED). Pemain memilih set yang
 *                       dipasang sebelum Qualifying/Race, plus Auto-Return Most Worn.
 */

export type TyreSetStatus = 'AVAILABLE' | 'MOUNTED' | 'RETURNED';
export type SlickCompound = 'SOFT' | 'MEDIUM' | 'HARD';
export type TyreReturnReason =
  | 'FP1_RETURN'
  | 'FP2_RETURN'
  | 'FP3_RETURN'
  | 'SPRINT_RETURN'
  | 'Q3_SOFT_RETURN';

export interface TyreSet {
  /** Stable id unik per weekend, contoh "C1-S1" (Car #1, Soft set #1). */
  id: string;
  compound: TyreCompound;
  /** Sisa umur ban 0..100. Fresh = 100, scrubbed bekas FP/Q = 92..96. */
  lifePct: number;
  /** true bila set belum pernah dipakai di sesi apa pun. */
  fresh: boolean;
  status: TyreSetStatus;
  usedInSessions: WeekendSessionId[];
  returnedAfter?: WeekendSessionId;
}

export interface DriverTyreInventory {
  carIdx: number;
  label: string;
  sets: TyreSet[];
  mountedSetId: string | null;
  /** Pilihan pemain untuk sesi berikutnya (Qualifying/Race). */
  selectedSetId: string | null;
}

export interface MandatoryReturnRecord {
  sessionId: WeekendSessionId;
  carIdx: number;
  reason: TyreReturnReason;
  setIds: string[];
  /** true = dipilih otomatis oleh Auto-Return Most Worn. */
  auto: boolean;
}

export interface WeekendTyreAllocation {
  version: number;
  round: number;
  isSprint: boolean;
  drivers: DriverTyreInventory[];
  returnRecords: MandatoryReturnRecord[];
  /** Key `${sessionId}:${carIdx}` yang sudah diproses wajib kembalinya (idempoten). */
  appliedReturns: string[];
  /** Key `${sessionId}:${carIdx}` yang pemakaian ban sesinya sudah dicatat sebagai scrubbed. */
  processedUsage: string[];
  /** Draft pilihan manual set yang akan dikembalikan, key `${sessionId}:${carIdx}`. */
  returnDrafts: Record<string, string[]>;
}

export interface TyreReturnRule {
  sessionId: WeekendSessionId;
  count: number;
  slickOnly: boolean;
  compound?: TyreCompound;
  reason: TyreReturnReason;
  label: string;
}

export const TYRE_ALLOCATION_VERSION = 1;
export const TYRE_ALLOCATION_STORAGE_KEY = 'f1m_tyre_allocation_v1';

export const STANDARD_SLICK_ALLOCATION: Readonly<Record<SlickCompound, number>> = {
  SOFT: 8,
  MEDIUM: 3,
  HARD: 2,
};
export const SPRINT_SLICK_ALLOCATION: Readonly<Record<SlickCompound, number>> = {
  SOFT: 6,
  MEDIUM: 4,
  HARD: 2,
};
export const WEATHER_TYRE_ALLOCATION: Readonly<Record<'INTER' | 'WET', number>> = {
  INTER: 4,
  WET: 3,
};

export const STANDARD_SLICK_TOTAL = 13;
export const SPRINT_SLICK_TOTAL = 12;
/** Sisa slick setelah seluruh mandatory return latihan selesai. */
export const STANDARD_SLICKS_BEFORE_QUALI = 7;
export const SPRINT_SLICKS_BEFORE_QUALI = 8;

export const SCRUBBED_LIFE_MIN = 92;
export const SCRUBBED_LIFE_MAX = 96;

const COMPOUND_ORDER: Record<TyreCompound, number> = {
  SOFT: 0,
  MEDIUM: 1,
  HARD: 2,
  INTER: 3,
  WET: 4,
};

const SCRUB_LIFE_BY_SESSION: Record<WeekendSessionId, number> = {
  FP1: 96,
  FP2: 95,
  FP3: 94,
  SQ1: 95,
  SQ2: 94,
  SQ3: 93,
  SPRINT: 93,
  Q1: 95,
  Q2: 94,
  Q3: 93,
  RACE: 92,
};

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export function isSlickCompound(compound: TyreCompound): compound is SlickCompound {
  return compound === 'SOFT' || compound === 'MEDIUM' || compound === 'HARD';
}

export function getSlickAllocation(isSprint: boolean): Readonly<Record<SlickCompound, number>> {
  return isSprint ? SPRINT_SLICK_ALLOCATION : STANDARD_SLICK_ALLOCATION;
}

export function getSlickTotal(isSprint: boolean): number {
  return isSprint ? SPRINT_SLICK_TOTAL : STANDARD_SLICK_TOTAL;
}

export function getPostPracticeSlickTarget(isSprint: boolean): number {
  return isSprint ? SPRINT_SLICKS_BEFORE_QUALI : STANDARD_SLICKS_BEFORE_QUALI;
}

export function isPracticeSession(sessionId: WeekendSessionId): boolean {
  return sessionId === 'FP1' || sessionId === 'FP2' || sessionId === 'FP3';
}

export function isWetTrackFromRecommended(recommendedTyre?: string | null): boolean {
  return recommendedTyre === 'INTER' || recommendedTyre === 'WET';
}

/**
 * Aturan resmi FIA Sprint Qualifying (kondisi kering):
 *  - SQ1: wajib MEDIUM (prioritas Fresh 100%, fallback scrubbed Medium terbaik).
 *  - SQ2: wajib MEDIUM (prioritas Fresh 100%, fallback scrubbed Medium terbaik).
 *  - SQ3: wajib SOFT (Fresh atau Scrubbed).
 * Saat trek basah (`isWet === true`), seluruh aturan kompon slick dicabut otomatis.
 */
export function getRequiredCompoundForSession(
  sessionId: WeekendSessionId,
  isWet: boolean,
): TyreCompound | null {
  if (isWet) return null;
  if (sessionId === 'SQ1' || sessionId === 'SQ2') return 'MEDIUM';
  if (sessionId === 'SQ3') return 'SOFT';
  return null;
}

export function isCompoundAllowedForSession(
  sessionId: WeekendSessionId,
  compound: TyreCompound,
  isWet: boolean,
): boolean {
  const required = getRequiredCompoundForSession(sessionId, isWet);
  return required === null || compound === required;
}

export function getSessionCompoundLockReason(
  sessionId: WeekendSessionId,
  isWet: boolean,
): string | null {
  const required = getRequiredCompoundForSession(sessionId, isWet);
  if (!required) return null;
  if (sessionId === 'SQ1') {
    return 'FIA SQ1 (kering): wajib MEDIUM (prioritas Fresh 100%) — kompon lain terkunci';
  }
  if (sessionId === 'SQ2') {
    return 'FIA SQ2 (kering): wajib MEDIUM (prioritas Fresh 100%) — kompon lain terkunci';
  }
  if (sessionId === 'SQ3') {
    return 'FIA SQ3 (kering): wajib SOFT (Fresh/Scrubbed) — kompon lain terkunci';
  }
  return null;
}

export function createWeekendTyreAllocation(
  round: number,
  isSprint: boolean,
  carCount = 2,
): WeekendTyreAllocation {
  const count = Math.max(1, Math.floor(carCount));
  const slickAlloc = getSlickAllocation(isSprint);
  const drivers: DriverTyreInventory[] = [];
  for (let carIdx = 0; carIdx < count; carIdx++) {
    const sets: TyreSet[] = [];
    const tag = `C${carIdx + 1}`;
    const addSets = (compound: TyreCompound, qty: number) => {
      for (let n = 1; n <= qty; n++) {
        sets.push({
          id: `${tag}-${compound[0]}${n}`,
          compound,
          lifePct: 100,
          fresh: true,
          status: 'AVAILABLE',
          usedInSessions: [],
        });
      }
    };
    addSets('SOFT', slickAlloc.SOFT);
    addSets('MEDIUM', slickAlloc.MEDIUM);
    addSets('HARD', slickAlloc.HARD);
    addSets('INTER', WEATHER_TYRE_ALLOCATION.INTER);
    addSets('WET', WEATHER_TYRE_ALLOCATION.WET);
    drivers.push({
      carIdx,
      label: `Car #${carIdx + 1}`,
      sets,
      mountedSetId: null,
      selectedSetId: null,
    });
  }
  return {
    version: TYRE_ALLOCATION_VERSION,
    round,
    isSprint,
    drivers,
    returnRecords: [],
    appliedReturns: [],
    processedUsage: [],
    returnDrafts: {},
  };
}

export function getDriverInventory(
  alloc: WeekendTyreAllocation,
  carIdx: number,
): DriverTyreInventory | undefined {
  return alloc.drivers.find((d) => d.carIdx === carIdx);
}

export function getSetById(
  alloc: WeekendTyreAllocation,
  carIdx: number,
  setId: string,
): TyreSet | undefined {
  return getDriverInventory(alloc, carIdx)?.sets.find((s) => s.id === setId);
}

export function getMountedSet(
  alloc: WeekendTyreAllocation,
  carIdx: number,
): TyreSet | undefined {
  const inv = getDriverInventory(alloc, carIdx);
  if (!inv || !inv.mountedSetId) return undefined;
  return inv.sets.find((s) => s.id === inv.mountedSetId);
}

export function getSelectedSet(
  alloc: WeekendTyreAllocation,
  carIdx: number,
): TyreSet | undefined {
  const inv = getDriverInventory(alloc, carIdx);
  if (!inv || !inv.selectedSetId) return undefined;
  const set = inv.sets.find((s) => s.id === inv.selectedSetId);
  return set && set.status === 'AVAILABLE' ? set : undefined;
}

export function countSetsByCompound(
  inv: DriverTyreInventory,
  includeReturned = false,
): Record<TyreCompound, number> {
  const counts: Record<TyreCompound, number> = {
    SOFT: 0,
    MEDIUM: 0,
    HARD: 0,
    INTER: 0,
    WET: 0,
  };
  for (const s of inv.sets) {
    if (!includeReturned && s.status === 'RETURNED') continue;
    counts[s.compound] += 1;
  }
  return counts;
}

export function countSlickRemaining(inv: DriverTyreInventory): number {
  const c = countSetsByCompound(inv, false);
  return c.SOFT + c.MEDIUM + c.HARD;
}

export function countUsedSets(inv: DriverTyreInventory): number {
  return inv.sets.filter((s) => s.status !== 'RETURNED' && s.usedInSessions.length > 0).length;
}

export interface SelectSetOptions {
  /** Sesi target untuk validasi aturan kompon wajib FIA (mis. SQ1/SQ2/SQ3). */
  sessionId?: WeekendSessionId;
  /** Kondisi trek basah (mencabut aturan slick SQ1/SQ2/SQ3 otomatis). */
  isWet?: boolean;
  /** Rekomendasi cuaca (INTER/WET) bila `isWet` tidak dikirim eksplisit. */
  recommendedTyre?: string | null;
}

/** Pilih set yang akan dipasang pada sesi berikutnya (hanya set AVAILABLE & sesuai aturan FIA). */
export function selectSetForSession(
  alloc: WeekendTyreAllocation,
  carIdx: number,
  setId: string,
  opts?: SelectSetOptions,
): boolean {
  const inv = getDriverInventory(alloc, carIdx);
  if (!inv) return false;
  const set = inv.sets.find((s) => s.id === setId);
  if (!set || set.status !== 'AVAILABLE') return false;
  if (opts?.sessionId) {
    const isWet = opts.isWet ?? isWetTrackFromRecommended(opts.recommendedTyre);
    if (!isCompoundAllowedForSession(opts.sessionId, set.compound, isWet)) {
      return false;
    }
  }
  inv.selectedSetId = setId;
  return true;
}

export function unmountMountedSet(
  alloc: WeekendTyreAllocation,
  carIdx: number,
): TyreSet | null {
  const inv = getDriverInventory(alloc, carIdx);
  if (!inv || !inv.mountedSetId) return null;
  const set = inv.sets.find((s) => s.id === inv.mountedSetId);
  inv.mountedSetId = null;
  if (set && set.status === 'MOUNTED') {
    set.status = 'AVAILABLE';
    return set;
  }
  return null;
}

/** Pasang set tertentu (harus AVAILABLE); set yang sebelumnya terpasang dilepas ke AVAILABLE. */
export function mountSet(
  alloc: WeekendTyreAllocation,
  carIdx: number,
  setId: string,
): TyreSet | null {
  const inv = getDriverInventory(alloc, carIdx);
  if (!inv) return null;
  const set = inv.sets.find((s) => s.id === setId);
  if (!set || set.status !== 'AVAILABLE') return null;
  if (inv.mountedSetId && inv.mountedSetId !== set.id) {
    const prev = inv.sets.find((s) => s.id === inv.mountedSetId);
    if (prev && prev.status === 'MOUNTED') prev.status = 'AVAILABLE';
  }
  set.status = 'MOUNTED';
  inv.mountedSetId = set.id;
  if (inv.selectedSetId === set.id) inv.selectedSetId = null;
  return set;
}

export interface MountTyreOptions {
  /** Rekomendasi cuaca dari weather snapshot: WET / INTER memaksa ban basah bila tersedia. */
  recommendedTyre?: string | null;
  /** Override status trek basah (true = cabut aturan kompon slick SQ). */
  isWet?: boolean;
  /** Prioritas kompon ban kering (mis. ['MEDIUM'] untuk SQ1/SQ2). */
  preferCompounds?: TyreCompound[];
  /** Hormati pilihan pemain (selectedSetId). Default true. */
  honorSelection?: boolean;
  /** Wajib ganti set baru meski kompon yang sama sedang terpasang. */
  forceNew?: boolean;
}

function rankBestAvailable(a: TyreSet, b: TyreSet): number {
  if (b.lifePct !== a.lifePct) return b.lifePct - a.lifePct;
  if (a.fresh !== b.fresh) return a.fresh ? -1 : 1;
  const co = COMPOUND_ORDER[a.compound] - COMPOUND_ORDER[b.compound];
  if (co !== 0) return co;
  return a.id.localeCompare(b.id);
}

function rankFreshFirst(a: TyreSet, b: TyreSet): number {
  const aFresh100 = a.fresh && a.lifePct >= 100 ? 0 : 1;
  const bFresh100 = b.fresh && b.lifePct >= 100 ? 0 : 1;
  if (aFresh100 !== bFresh100) return aFresh100 - bFresh100;
  return rankBestAvailable(a, b);
}

function rankPracticeWorn(a: TyreSet, b: TyreSet): number {
  const aUsed = a.usedInSessions.length > 0 ? 0 : 1;
  const bUsed = b.usedInSessions.length > 0 ? 0 : 1;
  if (aUsed !== bUsed) return aUsed - bUsed;
  if (a.lifePct !== b.lifePct) return a.lifePct - b.lifePct;
  const co = COMPOUND_ORDER[a.compound] - COMPOUND_ORDER[b.compound];
  if (co !== 0) return co;
  return a.id.localeCompare(b.id);
}

function defaultCompoundsForSession(sessionId: WeekendSessionId): TyreCompound[] {
  if (sessionId === 'SQ1' || sessionId === 'SQ2') return ['MEDIUM', 'SOFT', 'HARD'];
  if (sessionId.startsWith('Q') || sessionId.startsWith('SQ') || sessionId === 'RACE') {
    return ['SOFT', 'MEDIUM', 'HARD'];
  }
  return ['MEDIUM', 'SOFT', 'HARD'];
}

function pickBestForCompounds(
  inv: DriverTyreInventory,
  compounds: TyreCompound[],
  practice: boolean,
  freshFirst = false,
): TyreSet | null {
  const available = inv.sets.filter((s) => s.status === 'AVAILABLE');
  if (available.length === 0) return null;
  const sorter = practice ? rankPracticeWorn : freshFirst ? rankFreshFirst : rankBestAvailable;
  for (const compound of compounds) {
    const pool = available.filter((s) => s.compound === compound);
    if (pool.length === 0) continue;
    pool.sort(sorter);
    return pool[0];
  }
  const fallback = [...available];
  fallback.sort(sorter);
  return fallback[0] ?? null;
}

/**
 * Memasang set terbaik untuk sesi:
 *  - Menghormati pilihan pemain (Fresh 100% / Scrubbed 92–96%) bila tersedia, cocok cuaca & aturan FIA.
 *  - SQ1/SQ2 (kering): wajib MEDIUM (prioritas Fresh 100%); SQ3 (kering): wajib SOFT (Fresh/Scrubbed).
 *  - Cuaca WET/INTER mencabut aturan slick SQ dan memprioritaskan ban basah.
 *  - Practice memakai set scrubbed paling worn dulu; Qualifying/Race memakai set terbaik.
 */
export function mountBestForSession(
  alloc: WeekendTyreAllocation,
  carIdx: number,
  sessionId: WeekendSessionId,
  opts: MountTyreOptions = {},
): TyreSet | null {
  const inv = getDriverInventory(alloc, carIdx);
  if (!inv) return null;
  const weather = opts.recommendedTyre ?? null;
  const wetNeed: 'WET' | 'INTER' | null =
    weather === 'WET' ? 'WET' : weather === 'INTER' ? 'INTER' : opts.isWet ? 'INTER' : null;
  const isWet = opts.isWet ?? wetNeed !== null;
  const requiredDry = getRequiredCompoundForSession(sessionId, isWet);
  const freshFirst = !isWet && (sessionId === 'SQ1' || sessionId === 'SQ2');
  const practice = isPracticeSession(sessionId);
  const baseDryPrefs =
    opts.preferCompounds && opts.preferCompounds.length > 0
      ? opts.preferCompounds
      : defaultCompoundsForSession(sessionId);
  const dryPrefs = requiredDry
    ? [requiredDry, ...defaultCompoundsForSession(sessionId).filter((c) => c !== requiredDry)]
    : baseDryPrefs;

  // 1) Hormati pilihan pemain bila tersedia & sesuai kondisi cuaca / aturan kompon wajib FIA.
  if (opts.honorSelection !== false && inv.selectedSetId) {
    const sel = inv.sets.find((s) => s.id === inv.selectedSetId);
    if (sel && sel.status === 'AVAILABLE') {
      const compatible = isWet
        ? sel.compound === 'INTER' || sel.compound === 'WET'
        : requiredDry === null || sel.compound === requiredDry;
      if (compatible) return mountSet(alloc, carIdx, sel.id);
    }
  }

  // 2) Pertahankan set yang sudah terpasang bila komponnya masih sesuai & tak ada Fresh 100% yang wajib diprioritaskan.
  if (!opts.forceNew && inv.mountedSetId) {
    const cur = inv.sets.find((s) => s.id === inv.mountedSetId);
    if (cur && cur.status === 'MOUNTED') {
      let acceptable = isWet
        ? wetNeed === 'WET'
          ? cur.compound === 'WET' || cur.compound === 'INTER'
          : cur.compound === 'INTER' || cur.compound === 'WET'
        : requiredDry
          ? cur.compound === requiredDry
          : dryPrefs.includes(cur.compound);
      if (acceptable && freshFirst && requiredDry && !(cur.fresh && cur.lifePct >= 100)) {
        const hasFreshAvailable = inv.sets.some(
          (s) => s.status === 'AVAILABLE' && s.compound === requiredDry && s.fresh && s.lifePct >= 100,
        );
        if (hasFreshAvailable) acceptable = false;
      }
      if (acceptable) return cur;
    }
  }

  // 3) Pilih set AVAILABLE terbaik sesuai cuaca / kompon prioritas.
  let candidate: TyreSet | null = null;
  if (wetNeed === 'WET') {
    candidate = pickBestForCompounds(inv, ['WET', 'INTER'], practice);
    if (candidate && candidate.compound !== 'WET' && candidate.compound !== 'INTER') {
      // Tidak ada ban basah tersisa -> pakai ban kering.
      candidate = pickBestForCompounds(inv, dryPrefs, practice, freshFirst);
    }
  } else if (wetNeed === 'INTER') {
    const wetPick = pickBestForCompounds(inv, ['INTER', 'WET'], practice);
    candidate = wetPick;
  } else {
    candidate = pickBestForCompounds(inv, dryPrefs, practice, freshFirst);
  }
  if (!candidate) return null;
  return mountSet(alloc, carIdx, candidate.id);
}

/** AUTO can substitute a different available slick, but must respect a required compound change. */
export function availablePitCompound(
  alloc: WeekendTyreAllocation,
  carIdx: number,
  target: TyreCompound,
  avoid: readonly TyreCompound[] = [],
  /** Life the set needs for the laps that are left. */
  minLife = 14,
): TyreCompound | null {
  const inv = getDriverInventory(alloc, carIdx);
  if (!inv) return null;
  const eligible = inv.sets.filter(s => s.status === 'AVAILABLE' &&
    isSlickCompound(s.compound) === isSlickCompound(target) && !avoid.includes(s.compound));
  if (eligible.some(s => s.compound === target && s.lifePct >= minLife)) return target;
  return eligible.sort(rankBestAvailable)[0]?.compound ?? null;
}

/** Life of the best set of this compound that a pit stop could fit now, 0 when there is none. */
export function bestPitSetLife(alloc: WeekendTyreAllocation, carIdx: number, compound: TyreCompound): number {
  let best = 0;
  for (const s of getDriverInventory(alloc, carIdx)?.sets ?? []) {
    if (s.status === 'AVAILABLE' && s.compound === compound && s.lifePct > best) best = s.lifePct;
  }
  return best;
}

/** Dipakai saat pit stop RACE: paksa ganti ke set AVAILABLE lain dengan kompon yang diminta. */
export function mountPitSet(
  alloc: WeekendTyreAllocation,
  carIdx: number,
  compound: TyreCompound,
  preferredSetId?: string | null,
  outgoing?: { session: WeekendSessionId; lifePct: number },
): TyreSet | null {
  const inv = getDriverInventory(alloc, carIdx);
  if (!inv) return null;
  const oldId = inv.mountedSetId;
  const pool = inv.sets.filter(
    (s) => s.status === 'AVAILABLE' && s.compound === compound && s.id !== oldId,
  );
  if (pool.length === 0) return null;
  pool.sort(rankBestAvailable);
  const chosen = pool.find(s => s.id === preferredSetId) ?? pool[0];
  if (!chosen) return null;
  const prev = getMountedSet(alloc, carIdx);
  if (prev && outgoing) {
    if (!prev.usedInSessions.includes(outgoing.session)) prev.usedInSessions.push(outgoing.session);
    prev.fresh = false;
    prev.lifePct = Math.min(prev.lifePct, clamp(outgoing.lifePct, 0, 100));
  }
  return mountSet(alloc, carIdx, chosen.id);
}

export interface CommitUsageOptions {
  /** Sisa tyreLife aktual dari simulator (akan di-clamp ke 92..96 untuk scrubbed). */
  livesByCar?: Record<number, number | undefined>;
  /** false = mobil tidak keluar garasi sehingga set tidak dianggap terpakai. */
  usedByCar?: (carIdx: number) => boolean;
  carIdxs?: number[];
}

export interface SessionUsageResult {
  carIdx: number;
  set: TyreSet | null;
  used: boolean;
}

/**
 * Catat pemakaian ban saat sesi selesai: set yang terpasang menjadi SCRUBBED (92–96%)
 * dan ditambahkan ke usedInSessions. Idempoten per `${sessionId}:${carIdx}`.
 */
export function commitSessionUsage(
  alloc: WeekendTyreAllocation,
  sessionId: WeekendSessionId,
  opts: CommitUsageOptions = {},
): SessionUsageResult[] {
  const results: SessionUsageResult[] = [];
  const targets = opts.carIdxs ?? alloc.drivers.map((d) => d.carIdx);
  for (const carIdx of targets) {
    const inv = getDriverInventory(alloc, carIdx);
    if (!inv) continue;
    const key = `${sessionId}:${carIdx}`;
    if (alloc.processedUsage.includes(key)) continue;
    const mounted = inv.mountedSetId
      ? inv.sets.find((s) => s.id === inv.mountedSetId)
      : undefined;
    const used = opts.usedByCar ? opts.usedByCar(carIdx) : true;
    let recordedSet: TyreSet | null = null;
    if (mounted) {
      if (used) {
        if (!mounted.usedInSessions.includes(sessionId)) mounted.usedInSessions.push(sessionId);
        const measuredRaw = opts.livesByCar?.[carIdx];
        const measured =
          typeof measuredRaw === 'number' && Number.isFinite(measuredRaw)
            ? Math.round(measuredRaw)
            : SCRUB_LIFE_BY_SESSION[sessionId] ?? 96;
        const scrub = clamp(measured, SCRUBBED_LIFE_MIN, SCRUBBED_LIFE_MAX);
        const wasFresh = mounted.fresh;
        const nextLife = wasFresh ? scrub : Math.min(mounted.lifePct, scrub);
        mounted.lifePct = clamp(nextLife, SCRUBBED_LIFE_MIN, SCRUBBED_LIFE_MAX);
        mounted.fresh = false;
        recordedSet = mounted;
      }
      mounted.status = 'AVAILABLE';
      inv.mountedSetId = null;
    }
    alloc.processedUsage.push(key);
    results.push({ carIdx, set: recordedSet, used });
  }
  return results;
}

/** Aturan wajib kembalikan ban setelah sesi tertentu. */
export function getReturnRule(
  sessionId: WeekendSessionId,
  isSprint: boolean,
): TyreReturnRule | null {
  switch (sessionId) {
    case 'FP1':
      return {
        sessionId,
        count: 2,
        slickOnly: true,
        reason: 'FP1_RETURN',
        label: 'FP1 · wajib kembalikan 2 set slick',
      };
    case 'FP2':
      return isSprint
        ? null
        : {
            sessionId,
            count: 2,
            slickOnly: true,
            reason: 'FP2_RETURN',
            label: 'FP2 · wajib kembalikan 2 set slick',
          };
    case 'FP3':
      return isSprint
        ? null
        : {
            sessionId,
            count: 2,
            slickOnly: true,
            reason: 'FP3_RETURN',
            label: 'FP3 · wajib kembalikan 2 set slick (sisa 7 set slick)',
          };
    case 'SPRINT':
      return isSprint
        ? {
            sessionId,
            count: 2,
            slickOnly: true,
            reason: 'SPRINT_RETURN',
            label: 'Sprint · wajib kembalikan 2 set slick (sisa 8 set slick)',
          }
        : null;
    case 'Q3':
      return {
        sessionId,
        count: 1,
        slickOnly: false,
        compound: 'SOFT',
        reason: 'Q3_SOFT_RETURN',
        label: 'Q3 · 1 set Soft ekstra (hanya pembalap yang lolos Q3)',
      };
    default:
      return null;
  }
}

export function isReturnEligible(
  sessionId: WeekendSessionId,
  carIdx: number,
  madeQ3?: (carIdx: number) => boolean,
): boolean {
  if (sessionId === 'Q3') return madeQ3 ? Boolean(madeQ3(carIdx)) : false;
  return true;
}

/**
 * Semua set yang memenuhi syarat untuk dikembalikan, diurutkan paling layak kembalikan:
 * dipakai di sesi ini -> paling worn (life terendah) -> kompon awal (Soft dulu) -> id.
 */
export function getReturnableSets(
  alloc: WeekendTyreAllocation,
  carIdx: number,
  sessionId: WeekendSessionId,
  madeQ3?: (carIdx: number) => boolean,
): TyreSet[] {
  const rule = getReturnRule(sessionId, alloc.isSprint);
  if (!rule) return [];
  if (!isReturnEligible(sessionId, carIdx, madeQ3)) return [];
  const inv = getDriverInventory(alloc, carIdx);
  if (!inv) return [];
  const pool = inv.sets.filter((s) => {
    if (s.status === 'RETURNED') return false;
    if (rule.compound) return s.compound === rule.compound;
    if (rule.slickOnly) return isSlickCompound(s.compound);
    return true;
  });
  pool.sort((a, b) => {
    const aNow = a.usedInSessions.includes(sessionId) ? 0 : 1;
    const bNow = b.usedInSessions.includes(sessionId) ? 0 : 1;
    if (aNow !== bNow) return aNow - bNow;
    if (a.lifePct !== b.lifePct) return a.lifePct - b.lifePct;
    const aUsed = a.usedInSessions.length > 0 ? 0 : 1;
    const bUsed = b.usedInSessions.length > 0 ? 0 : 1;
    if (aUsed !== bUsed) return aUsed - bUsed;
    const co = COMPOUND_ORDER[a.compound] - COMPOUND_ORDER[b.compound];
    if (co !== 0) return co;
    return a.id.localeCompare(b.id);
  });
  return pool;
}

export function getSuggestedReturnSets(
  alloc: WeekendTyreAllocation,
  carIdx: number,
  sessionId: WeekendSessionId,
  madeQ3?: (carIdx: number) => boolean,
): TyreSet[] {
  const rule = getReturnRule(sessionId, alloc.isSprint);
  if (!rule) return [];
  return getReturnableSets(alloc, carIdx, sessionId, madeQ3).slice(0, rule.count);
}

export function getReturnDraftKey(sessionId: WeekendSessionId, carIdx: number): string {
  return `${sessionId}:${carIdx}`;
}

export function getReturnDraft(
  alloc: WeekendTyreAllocation,
  sessionId: WeekendSessionId,
  carIdx: number,
): string[] {
  return [...(alloc.returnDrafts[getReturnDraftKey(sessionId, carIdx)] ?? [])];
}

export function toggleReturnDraft(
  alloc: WeekendTyreAllocation,
  carIdx: number,
  sessionId: WeekendSessionId,
  setId: string,
  madeQ3?: (carIdx: number) => boolean,
): { draft: string[]; ok: boolean; reason?: 'NO_RULE' | 'NOT_RETURNABLE' | 'DRAFT_FULL' } {
  const key = getReturnDraftKey(sessionId, carIdx);
  const rule = getReturnRule(sessionId, alloc.isSprint);
  if (!rule) return { draft: [], ok: false, reason: 'NO_RULE' };
  const returnable = getReturnableSets(alloc, carIdx, sessionId, madeQ3);
  if (!returnable.some((s) => s.id === setId)) {
    return { draft: getReturnDraft(alloc, sessionId, carIdx), ok: false, reason: 'NOT_RETURNABLE' };
  }
  const existing = getReturnDraft(alloc, sessionId, carIdx);
  if (existing.includes(setId)) {
    const next = existing.filter((id) => id !== setId);
    alloc.returnDrafts[key] = next;
    return { draft: next, ok: true };
  }
  const max = Math.min(rule.count, returnable.length);
  if (existing.length >= max) {
    return { draft: existing, ok: false, reason: 'DRAFT_FULL' };
  }
  const next = [...existing, setId];
  alloc.returnDrafts[key] = next;
  return { draft: next, ok: true };
}

export function isReturnApplied(
  alloc: WeekendTyreAllocation,
  sessionId: WeekendSessionId,
  carIdx: number,
): boolean {
  return alloc.appliedReturns.includes(getReturnDraftKey(sessionId, carIdx));
}

export interface MandatoryReturnOptions {
  carIdxs?: number[];
  madeQ3?: (carIdx: number) => boolean;
  /** Pilihan manual per carIdx; kekurangan akan dilengkapi otomatis. */
  manualPicks?: Record<number, string[]>;
  /** true = Auto-Return Most Worn (abaikan draft/manual). */
  auto?: boolean;
}

export interface CarReturnOutcome {
  carIdx: number;
  sessionId: WeekendSessionId;
  reason: TyreReturnReason | null;
  required: number;
  eligible: boolean;
  applied: boolean;
  auto: boolean;
  returned: TyreSet[];
  skippedReason?:
    | 'NO_RULE'
    | 'NOT_ELIGIBLE'
    | 'ALREADY_APPLIED'
    | 'NO_ELIGIBLE_SETS';
}

/**
 * Terapkan Mandatory Tyre Return untuk sesi yang baru selesai.
 * Idempoten: setiap `${sessionId}:${carIdx}` hanya diproses sekali.
 */
export function applyMandatoryReturns(
  alloc: WeekendTyreAllocation,
  sessionId: WeekendSessionId,
  opts: MandatoryReturnOptions = {},
): CarReturnOutcome[] {
  const rule = getReturnRule(sessionId, alloc.isSprint);
  if (!rule) return [];
  const targets = opts.carIdxs ?? alloc.drivers.map((d) => d.carIdx);
  const outcomes: CarReturnOutcome[] = [];
  for (const carIdx of targets) {
    const inv = getDriverInventory(alloc, carIdx);
    if (!inv) continue;
    const eligible = isReturnEligible(sessionId, carIdx, opts.madeQ3);
    if (!eligible) {
      outcomes.push({
        carIdx,
        sessionId,
        reason: rule.reason,
        required: rule.count,
        eligible: false,
        applied: false,
        auto: Boolean(opts.auto),
        returned: [],
        skippedReason: 'NOT_ELIGIBLE',
      });
      continue;
    }
    const key = getReturnDraftKey(sessionId, carIdx);
    if (alloc.appliedReturns.includes(key)) {
      outcomes.push({
        carIdx,
        sessionId,
        reason: rule.reason,
        required: rule.count,
        eligible: true,
        applied: false,
        auto: Boolean(opts.auto),
        returned: [],
        skippedReason: 'ALREADY_APPLIED',
      });
      continue;
    }
    const returnable = getReturnableSets(alloc, carIdx, sessionId, opts.madeQ3);
    const targetCount = Math.min(rule.count, returnable.length);
    const manual = opts.auto ? undefined : opts.manualPicks?.[carIdx];
    const chosen: TyreSet[] = [];
    if (manual && manual.length > 0) {
      for (const id of manual) {
        if (chosen.length >= targetCount) break;
        const set = returnable.find((s) => s.id === id);
        if (set && !chosen.includes(set)) chosen.push(set);
      }
    }
    // Lengkapi kekurangan (atau auto penuh) dari urutan paling worn / tersedia.
    if (chosen.length < targetCount) {
      for (const set of returnable) {
        if (chosen.length >= targetCount) break;
        if (!chosen.includes(set)) chosen.push(set);
      }
    }
    for (const set of chosen) {
      set.status = 'RETURNED';
      set.returnedAfter = sessionId;
      if (inv.mountedSetId === set.id) inv.mountedSetId = null;
      if (inv.selectedSetId === set.id) inv.selectedSetId = null;
    }
    delete alloc.returnDrafts[key];
    alloc.appliedReturns.push(key);
    if (chosen.length > 0) {
      alloc.returnRecords.push({
        sessionId,
        carIdx,
        reason: rule.reason,
        setIds: chosen.map((s) => s.id),
        auto: Boolean(opts.auto) || !manual || manual.length === 0,
      });
    }
    outcomes.push({
      carIdx,
      sessionId,
      reason: rule.reason,
      required: rule.count,
      eligible: true,
      applied: true,
      auto: Boolean(opts.auto) || !manual || manual.length === 0,
      returned: chosen,
      skippedReason: chosen.length === 0 ? 'NO_ELIGIBLE_SETS' : undefined,
    });
  }
  return outcomes;
}

/** Tombol praktis HP: kembalikan set paling worn secara otomatis untuk sesi yang selesai. */
export function autoReturnMostWorn(
  alloc: WeekendTyreAllocation,
  sessionId: WeekendSessionId,
  opts: { carIdxs?: number[]; madeQ3?: (carIdx: number) => boolean } = {},
): CarReturnOutcome[] {
  return applyMandatoryReturns(alloc, sessionId, {
    carIdxs: opts.carIdxs,
    madeQ3: opts.madeQ3,
    auto: true,
  });
}

export function getReturnRecords(
  alloc: WeekendTyreAllocation,
  sessionId: WeekendSessionId,
  carIdx: number,
): MandatoryReturnRecord[] {
  return alloc.returnRecords.filter((r) => r.sessionId === sessionId && r.carIdx === carIdx);
}

export function getSetDisplayTag(set: TyreSet): string {
  const name =
    set.compound === 'SOFT'
      ? 'Soft'
      : set.compound === 'MEDIUM'
        ? 'Medium'
        : set.compound === 'HARD'
          ? 'Hard'
          : set.compound === 'INTER'
            ? 'Inter'
            : 'Wet';
  return `${name} ${Math.round(set.lifePct)}% · ${set.fresh ? 'FRESH' : 'SCRUBBED'}`;
}

export function saveWeekendTyreAllocation(
  alloc: WeekendTyreAllocation,
  storageKey = TYRE_ALLOCATION_STORAGE_KEY,
): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(storageKey, JSON.stringify(alloc));
    return true;
  } catch {
    return false;
  }
}

export function loadWeekendTyreAllocation(
  round: number,
  isSprint: boolean,
  carCount = 2,
  storageKey = TYRE_ALLOCATION_STORAGE_KEY,
): WeekendTyreAllocation {
  const fresh = createWeekendTyreAllocation(round, isSprint, carCount);
  try {
    if (typeof localStorage === 'undefined') return fresh;
    const raw = localStorage.getItem(storageKey);
    if (!raw) return fresh;
    const parsed = JSON.parse(raw) as Partial<WeekendTyreAllocation> | null;
    if (!parsed || typeof parsed !== 'object') return fresh;
    if (parsed.round !== round || parsed.isSprint !== isSprint) return fresh;
    if (!Array.isArray(parsed.drivers) || parsed.drivers.length !== fresh.drivers.length) return fresh;
    for (let i = 0; i < fresh.drivers.length; i++) {
      const src = parsed.drivers[i];
      if (!src || typeof src !== 'object' || !Array.isArray(src.sets)) return fresh;
      if (src.sets.length !== fresh.drivers[i].sets.length) return fresh;
    }
    const drivers: DriverTyreInventory[] = fresh.drivers.map((base, i) => {
      const src = parsed.drivers![i];
      const sets: TyreSet[] = base.sets.map((baseSet, j) => {
        const s = src.sets[j];
        const status: TyreSetStatus =
          s.status === 'MOUNTED' || s.status === 'RETURNED' ? s.status : 'AVAILABLE';
        return {
          id: baseSet.id,
          compound: baseSet.compound,
          lifePct: typeof s.lifePct === 'number' && Number.isFinite(s.lifePct)
            ? clamp(s.lifePct, 0, 100)
            : baseSet.lifePct,
          fresh: Boolean(s.fresh),
          status,
          usedInSessions: Array.isArray(s.usedInSessions) ? s.usedInSessions : [],
          ...(s.returnedAfter ? { returnedAfter: s.returnedAfter } : {}),
        };
      });
      const mountedSetId =
        typeof src.mountedSetId === 'string' && sets.some((s) => s.id === src.mountedSetId && s.status === 'MOUNTED')
          ? src.mountedSetId
          : null;
      const selectedSetId =
        typeof src.selectedSetId === 'string' &&
        sets.some((s) => s.id === src.selectedSetId && s.status === 'AVAILABLE')
          ? src.selectedSetId
          : null;
      return {
        carIdx: base.carIdx,
        label: base.label,
        sets,
        mountedSetId,
        selectedSetId,
      };
    });
    return {
      version: TYRE_ALLOCATION_VERSION,
      round,
      isSprint,
      drivers,
      returnRecords: Array.isArray(parsed.returnRecords) ? parsed.returnRecords : [],
      appliedReturns: Array.isArray(parsed.appliedReturns) ? parsed.appliedReturns : [],
      processedUsage: Array.isArray(parsed.processedUsage) ? parsed.processedUsage : [],
      returnDrafts:
        parsed.returnDrafts && typeof parsed.returnDrafts === 'object' ? parsed.returnDrafts : {},
    };
  } catch {
    return fresh;
  }
}
