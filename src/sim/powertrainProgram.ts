/**
 * TASK-05 — Program Power Unit: Sewa Mesin (Customer PU Lease) vs Produksi Mesin Sendiri
 * (In-House Powertrain Division & Dyno).
 *
 * - Mode 1 `CUSTOMER_PU`: sewa mesin dari salah satu 5 pabrikan 2026 (Ferrari, Mercedes,
 *   RBPT-Ford, Honda, Audi) — kontrak 1–3 musim ($15M–$18M/tahun), bisa ganti pemasok saat
 *   kontrak habis, kompromi packaging -1.5% (aerodinamika).
 * - Mode 2 `IN_HOUSE`: buka fasilitas `Powertrain & Dyno Centre (Lvl 1–5)` (~$35M luar-cap)
 *   + rekrut `Head of Powertrain`, lalu kelola 4 sumbu R&D mesin 2026 lewat jam Dyno:
 *   `ICE Power`, `MGU-K 350kW Hybrid`, `Thermal Durability` (lambatkan wear pool 4 ICE / 3 MGU-K),
 *   `Fuel Efficiency` (bobot bensin start lebih irit). Lvl 1 debut mentah; Lvl 3–5 bebas biaya
 *   sewa + Works Packaging Synergy + boleh menyewakan mesin ke 1–2 tim AI Customer
 *   (+$15M–$17M/tim/musim).
 * - Aturan FIA 2026 ADUO: pabrikan PU yang tertinggal >3% dari PU terbaik mendapat bonus
 *   Dyno Hours paruh musim (dipanggil dari `advanceCareerRound` saat ronde 12).
 *
 * Modul ini juga menyediakan jembatan fisika: `syncPowertrainPhysicsFromState(state)` dihitung
 * ulang setiap save / aksi PU, lalu `src/sim/f1Physics.ts` membaca `getActivePowertrainPhysicsMods()`
 * untuk mobil pemain (deteksi via `carPerf` yang hanya dikirim `main.ts` untuk mobil pemain).
 */
import { getPowertrainHeadById, POWERTRAIN_HEADS_DATABASE, type PowertrainHeadDbEntry } from '../data/engineersDatabase';
import { TEAMS_DATABASE, type TeamDbEntry } from '../data/teamsDatabase';
import { addInboxEmail, getPlayerTeam, recordExpenditure, staffMoraleMultiplier, type CareerStateV2 } from './careerState';

const clampNum = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

// ===== Pemasok PU 2026 (Mode 1 — Customer PU Lease) =====
export const PU_SUPPLIER_IDS = ['FERRARI', 'MERCEDES', 'RBPT_FORD', 'HONDA', 'AUDI'] as const;
export type PuSupplierId = (typeof PU_SUPPLIER_IDS)[number];

export interface PuSupplierMeta {
  id: PuSupplierId;
  /** Nama real pabrikan PU. */
  label: string;
  /** Nama parodi (TASK-01 Dual Naming Layer). */
  parodyLabel: string;
  /** Short code tim Works induk di `teamsDatabase.ts`. */
  worksTeamShort: string;
  /** String `powerUnit` di `teamsDatabase.ts` yang cocok dengan pabrikan ini. */
  powerUnitTag: string;
  /** Biaya sewa mesin per musim ($15M–$18M). */
  leaseFeeM: number;
  /** Offset performa PU 2026 (% poin terhadap referensi; + = lebih kencang). */
  basePowerPct: number;
}

export const PU_SUPPLIERS: Record<PuSupplierId, PuSupplierMeta> = {
  FERRARI: {
    id: 'FERRARI',
    label: 'Ferrari Power Unit',
    parodyLabel: 'Scuderia Fiamma PU',
    worksTeamShort: 'FER',
    powerUnitTag: 'Ferrari 067/26',
    leaseFeeM: 18,
    basePowerPct: 0.2,
  },
  MERCEDES: {
    id: 'MERCEDES',
    label: 'Mercedes-AMG High Performance Powertrains',
    parodyLabel: 'Meridian HPP',
    worksTeamShort: 'MER',
    powerUnitTag: 'Mercedes M17',
    leaseFeeM: 17.5,
    basePowerPct: 0.6,
  },
  RBPT_FORD: {
    id: 'RBPT_FORD',
    label: 'Red Bull Powertrains Ford',
    parodyLabel: 'Bull Powertrains Ford',
    worksTeamShort: 'RBR',
    powerUnitTag: 'RBPT-Ford 26',
    leaseFeeM: 16.5,
    basePowerPct: 0.3,
  },
  HONDA: {
    id: 'HONDA',
    label: 'Honda Racing Power Unit',
    parodyLabel: 'Hondo Racing PU',
    worksTeamShort: 'AST',
    powerUnitTag: 'Honda RA626',
    leaseFeeM: 16,
    basePowerPct: 0.1,
  },
  AUDI: {
    id: 'AUDI',
    label: 'Audi F1 Powertrain',
    parodyLabel: 'Aura F1 Powertrain',
    worksTeamShort: 'AUD',
    powerUnitTag: 'Audi V6 Hybrid',
    leaseFeeM: 15,
    basePowerPct: -0.4,
  },
};

/** Head of Powertrain bawaan tim Works (tim tanpa entri = belum punya / harus merekrut). */
const DEFAULT_WORKS_PU_HEADS: Record<string, string> = {
  FER: 'pt_enrico_gualtieri',
  MER: 'pt_hywel_thomas',
  RBR: 'pt_ben_hodgkinson',
  AST: 'pt_tetsushi_kakuda',
  AUD: 'pt_stefan_dreyer',
};

// ===== Konstanta program =====
export const POWERTRAIN_FACILITY_ID = 'powertrainDyno';
export const POWERTRAIN_FACILITY_MAX_LVL = 5;
/** Buka fasilitas Powertrain & Dyno Centre (Lvl 0 → 1) — investasi luar Cost Cap. */
export const POWERTRAIN_OPEN_COST_USD = 35_000_000;
/** Upgrade Lvl 1 → 5 — luar Cost Cap. */
export const POWERTRAIN_UPGRADE_COST_USD = 8_000_000;
export const POWERTRAIN_MAINT_COST_USD = 500_000;

export const PU_PACKAGING_PENALTY_PCT = 1.5;
export const PU_LEASE_MIN_SEASONS = 1;
export const PU_LEASE_MAX_SEASONS = 3;

export const PU_DYNO_HOURS_BASE = 40;
export const PU_DYNO_HOURS_PER_LEVEL = 20;
export const PU_ADUO_EXTRA_DYNO_HOURS = 40;
export const PU_ADUO_GAP_PCT = 3;
export const PU_RD_POINTS_PER_HOUR = 0.6;

/** Performa dasar mesin in-house per level fasilitas (index = level 0..5). */
export const PU_INHOUSE_BASE_POWER_PCT = [-6.0, -3.5, -1.8, -0.4, 0.2, 0.6];
/** Works Packaging Synergy (Lvl 3–5): +% poin performa & packaging penalty hilang. */
export const PU_SYNERGY_POWER_PCT = 0.2;

export const PU_RD_AXES = ['icePower', 'mgukHybrid', 'thermalDurability', 'fuelEfficiency'] as const;
export type PuRdAxis = (typeof PU_RD_AXES)[number];

export const PU_RD_AXIS_LABELS: Record<PuRdAxis, string> = {
  icePower: 'ICE Power',
  mgukHybrid: 'MGU-K 350kW Hybrid',
  thermalDurability: 'Thermal Durability',
  fuelEfficiency: 'Fuel Efficiency',
};

/** Dampak per poin R&D (0..100) masing-masing sumbu. */
export const PU_ICE_POWER_PER_POINT = 0.012; // 100 pts = +1.2% performa
export const PU_MGUK_POWER_PER_POINT = 0.008; // 100 pts = +0.8% performa
export const PU_FUEL_SAVING_PER_POINT = 0.0006; // 100 pts = -6% konsumsi bensin
export const PU_THERMAL_WEAR_PER_POINT = 0.005; // 100 pts = -50% wear pool PU (4 ICE / 3 MGU-K)
export const PU_THERMAL_TEMP_PER_POINT = 0.04; // 100 pts = -4°C target suhu PU

// ===== State =====
export type PowertrainMode = 'CUSTOMER_PU' | 'IN_HOUSE';

export const POWERTRAIN_MODE_LABELS: Record<PowertrainMode, string> = {
  CUSTOMER_PU: 'Customer PU Lease · Sewa Mesin Pabrikan',
  IN_HOUSE: 'In-House Powertrain Division · Mesin Sendiri',
};

export interface PuRdState {
  icePower: number; // 0..100
  mgukHybrid: number; // 0..100
  thermalDurability: number; // 0..100
  fuelEfficiency: number; // 0..100
  /** Jam dyno terpakai musim berjalan. */
  dynoHoursUsed: number;
}

export interface PuLeaseContract {
  supplierId: PuSupplierId;
  /** $M per musim (terkunci saat kontrak ditandatangani). */
  annualFeeM: number;
  startSeason: number;
  /** Inklusif — kontrak 1–3 musim. */
  endSeason: number;
}

/** Program Power Unit tim pemain (disimpan di `CareerStateV2.powertrainProgram`). */
export interface PowertrainProgramState {
  mode: PowertrainMode;
  activeSinceSeason: number;
  /** Kontrak sewa aktif/terjadwal (hanya `CUSTOMER_PU`). */
  contract: PuLeaseContract | null;
  /** Perubahan mode yang diantrikan untuk awal musim berikutnya. */
  pendingMode: PowertrainMode | null;
  pendingSupplierId: PuSupplierId | null;
  headOfPowertrainId: string | null;
  rd: PuRdState;
  /** Musim terakhir bonus ADUO (+dyno hours paruh musim) dicairkan. */
  aduoGrantedSeason: number | null;
  /** Short code tim AI Customer yang menyewa mesin buatan kita (maks. 1–2 tim). */
  customerTeamShorts: string[];
}

/** Pilihan program PU dari New Career Wizard (`null` = bawaan tim). */
export interface PowertrainChoice {
  mode: PowertrainMode;
  /** Pemasok sewa (hanya `CUSTOMER_PU`; kosong = pemasok asli tim). */
  supplierId?: PuSupplierId | null;
  /** Head of Powertrain free agent (hanya `IN_HOUSE`; kosong = dipilihkan otomatis). */
  headOfPowertrainId?: string | null;
}

export interface PowertrainActionResult {
  ok: boolean;
  message: string;
}

export interface PowertrainDynoResult extends PowertrainActionResult {
  pointsGained: number;
}

export interface PowertrainPhysicsMods {
  /** % poin performa PU 2026 (mis. +0.6 = +0.6% speed multiplier). */
  powerDeltaPct: number;
  /** Pengali konsumsi + massa bensin efektif (Fuel Efficiency; 1 = tanpa efek). */
  fuelBurnMult: number;
  /** Kompromi packaging (%) yang mengurangi efektivitas aero mobil. */
  packagingPenaltyPct: number;
  /** Pengali tambahan wear pool PU (Thermal Durability; 1 = tanpa efek). */
  thermalWearMult: number;
  /** Offset target suhu PU (°C, negatif = lebih dingin). */
  puTempBiasC: number;
  /** Ringkasan sumber performa PU untuk HUD. */
  sourceLabel: string;
}

export const NEUTRAL_POWERTRAIN_PHYSICS_MODS: PowertrainPhysicsMods = {
  powerDeltaPct: 0,
  fuelBurnMult: 1,
  packagingPenaltyPct: 0,
  thermalWearMult: 1,
  puTempBiasC: 0,
  sourceLabel: 'Neutral',
};

// ===== Helper internal =====
function emptyRd(): PuRdState {
  return { icePower: 0, mgukHybrid: 0, thermalDurability: 0, fuelEfficiency: 0, dynoHoursUsed: 0 };
}

export function isPuSupplierId(v: unknown): v is PuSupplierId {
  return typeof v === 'string' && (PU_SUPPLIER_IDS as readonly string[]).includes(v);
}

/** Pabrikan PU bawaan tim: cocokkan string `powerUnit`; fallback Mercedes (placeholder Tim ke-12). */
export function resolveDefaultPuSupplierId(team: TeamDbEntry): PuSupplierId {
  const match = PU_SUPPLIER_IDS.find((id) => PU_SUPPLIERS[id].powerUnitTag === team.powerUnit);
  return match ?? 'MERCEDES';
}

/** Pabrikan PU valid (fallback ke bawaan tim). */
export function normalizePuSupplier(raw: string | null | undefined, team: TeamDbEntry): PuSupplierId {
  return isPuSupplierId(raw) ? raw : resolveDefaultPuSupplierId(team);
}

/** Level fasilitas Powertrain & Dyno Centre bawaan tim (Works 2026 sesuai kematangan pabrikan, Customer belum dibuka Lvl 0). */
const DEFAULT_WORKS_DYNO_LEVEL: Record<string, number> = {
  MER: 5,
  FER: 4,
  RBR: 4,
  AST: 3,
  AUD: 3,
};

/** Pabrikan baru (Tim ke-12 `FACTORY_WORKS`): dyno Lvl 2 + Head of Powertrain free agent bawaan. */
export const NEW_WORKS_DYNO_LEVEL = 2;
export const NEW_WORKS_PU_HEAD_ID = 'pt_daniel_kremer';

export function defaultPowertrainFacilityLevel(team: TeamDbEntry): number {
  if (team.puStatus !== 'WORKS') return 0;
  return DEFAULT_WORKS_DYNO_LEVEL[team.short] ?? NEW_WORKS_DYNO_LEVEL;
}

/** Program PU bawaan tim (TASK-02/03): Works = In-House Lvl 1, Customer = sewa 1 musim. */
export function defaultPowertrainProgramForTeam(team: TeamDbEntry, seasonYear = 2026): PowertrainProgramState {
  if (team.puStatus === 'WORKS') {
    return {
      mode: 'IN_HOUSE',
      activeSinceSeason: seasonYear,
      contract: null,
      pendingMode: null,
      pendingSupplierId: null,
      headOfPowertrainId: DEFAULT_WORKS_PU_HEADS[team.short] ?? NEW_WORKS_PU_HEAD_ID,
      rd: emptyRd(),
      aduoGrantedSeason: null,
      customerTeamShorts: [],
    };
  }
  const supplierId = resolveDefaultPuSupplierId(team);
  return {
    mode: 'CUSTOMER_PU',
    activeSinceSeason: seasonYear,
    contract: {
      supplierId,
      annualFeeM: PU_SUPPLIERS[supplierId].leaseFeeM,
      startSeason: seasonYear,
      endSeason: seasonYear,
    },
    pendingMode: null,
    pendingSupplierId: null,
    headOfPowertrainId: null,
    rd: emptyRd(),
    aduoGrantedSeason: null,
    customerTeamShorts: [],
  };
}

function cloneProgram(p: PowertrainProgramState): PowertrainProgramState {
  return {
    ...p,
    contract: p.contract ? { ...p.contract } : null,
    rd: { ...p.rd },
    customerTeamShorts: [...p.customerTeamShorts],
  };
}

function normalizeContract(raw: unknown, fallback: PuLeaseContract | null, seasonYear: number): PuLeaseContract | null {
  if (!raw || typeof raw !== 'object') return fallback ? { ...fallback } : null;
  const r = raw as Partial<PuLeaseContract>;
  const supplierId: PuSupplierId = isPuSupplierId(r.supplierId)
    ? r.supplierId
    : fallback
      ? fallback.supplierId
      : 'MERCEDES';
  const fee =
    typeof r.annualFeeM === 'number' && r.annualFeeM > 0 ? r.annualFeeM : PU_SUPPLIERS[supplierId].leaseFeeM;
  const start = typeof r.startSeason === 'number' ? Math.round(r.startSeason) : seasonYear;
  const rawSpan = typeof r.endSeason === 'number' ? Math.round(r.endSeason) - start + 1 : 1;
  const span = clampNum(Number.isFinite(rawSpan) ? rawSpan : 1, PU_LEASE_MIN_SEASONS, PU_LEASE_MAX_SEASONS);
  return { supplierId, annualFeeM: fee, startSeason: start, endSeason: start + span - 1 };
}

function normalizeRd(raw: unknown): PuRdState {
  const r = (raw ?? {}) as Partial<PuRdState>;
  const axis = (v: unknown) => clampNum(typeof v === 'number' && Number.isFinite(v) ? v : 0, 0, 100);
  return {
    icePower: axis(r.icePower),
    mgukHybrid: axis(r.mgukHybrid),
    thermalDurability: axis(r.thermalDurability),
    fuelEfficiency: axis(r.fuelEfficiency),
    dynoHoursUsed: Math.max(0, typeof r.dynoHoursUsed === 'number' ? Math.round(r.dynoHoursUsed) : 0),
  };
}

/** Normalisasi `powertrainProgram` dari save lama (merge-safe). */
export function normalizeStoredPowertrainProgram(
  raw: unknown,
  fallback: PowertrainProgramState,
  seasonYear = 2026,
): PowertrainProgramState {
  if (!raw || typeof raw !== 'object') return cloneProgram(fallback);
  const r = raw as Partial<PowertrainProgramState>;
  const mode: PowertrainMode = r.mode === 'IN_HOUSE' || r.mode === 'CUSTOMER_PU' ? r.mode : fallback.mode;
  const pendingMode: PowertrainMode | null =
    r.pendingMode === 'IN_HOUSE' || r.pendingMode === 'CUSTOMER_PU' ? r.pendingMode : null;
  const pendingSupplierId: PuSupplierId | null = isPuSupplierId(r.pendingSupplierId) ? r.pendingSupplierId : null;
  const fallbackContract: PuLeaseContract | null =
    mode === 'CUSTOMER_PU'
      ? fallback.contract ?? {
          supplierId: 'MERCEDES',
          annualFeeM: PU_SUPPLIERS.MERCEDES.leaseFeeM,
          startSeason: seasonYear,
          endSeason: seasonYear,
        }
      : null;
  const head =
    typeof r.headOfPowertrainId === 'string' && getPowertrainHeadById(r.headOfPowertrainId)
      ? r.headOfPowertrainId
      : null;
  const customers = Array.isArray(r.customerTeamShorts)
    ? r.customerTeamShorts.filter((s): s is string => typeof s === 'string')
    : [];
  return {
    mode,
    activeSinceSeason:
      typeof r.activeSinceSeason === 'number' ? r.activeSinceSeason : fallback.activeSinceSeason,
    contract: mode === 'CUSTOMER_PU' ? normalizeContract(r.contract, fallbackContract, seasonYear) : null,
    pendingMode,
    pendingSupplierId: pendingMode === 'IN_HOUSE' ? null : pendingSupplierId,
    headOfPowertrainId: head ?? fallback.headOfPowertrainId,
    rd: normalizeRd(r.rd),
    aduoGrantedSeason: typeof r.aduoGrantedSeason === 'number' ? r.aduoGrantedSeason : null,
    customerTeamShorts: mode === 'IN_HOUSE' ? customers : [],
  };
}

/** Perbandingan struktur program PU (untuk menjaga identitas objek di `ensurePowertrainProgram`). */
function sameProgram(a: PowertrainProgramState, b: PowertrainProgramState): boolean {
  if (
    a.mode !== b.mode ||
    a.activeSinceSeason !== b.activeSinceSeason ||
    a.pendingMode !== b.pendingMode ||
    a.pendingSupplierId !== b.pendingSupplierId ||
    a.headOfPowertrainId !== b.headOfPowertrainId ||
    a.aduoGrantedSeason !== b.aduoGrantedSeason
  ) {
    return false;
  }
  const ac = a.contract;
  const bc = b.contract;
  if (ac === null || bc === null) {
    if (ac !== bc) return false;
  } else if (
    ac.supplierId !== bc.supplierId ||
    ac.annualFeeM !== bc.annualFeeM ||
    ac.startSeason !== bc.startSeason ||
    ac.endSeason !== bc.endSeason
  ) {
    return false;
  }
  const ar = a.rd;
  const br = b.rd;
  if (
    !ar ||
    ar.icePower !== br.icePower ||
    ar.mgukHybrid !== br.mgukHybrid ||
    ar.thermalDurability !== br.thermalDurability ||
    ar.fuelEfficiency !== br.fuelEfficiency ||
    ar.dynoHoursUsed !== br.dynoHoursUsed
  ) {
    return false;
  }
  if (!Array.isArray(a.customerTeamShorts)) return false;
  if (a.customerTeamShorts.length !== b.customerTeamShorts.length) return false;
  for (let i = 0; i < a.customerTeamShorts.length; i++) {
    if (a.customerTeamShorts[i] !== b.customerTeamShorts[i]) return false;
  }
  return true;
}

/**
 * Pastikan `state.powertrainProgram` ada & valid (merge-safe untuk save lama tanpa field PU).
 * Bila program sudah valid, objek asli dipertahankan agar referensi pemanggil tidak basi.
 */
export function ensurePowertrainProgram(state: CareerStateV2): PowertrainProgramState {
  const team = getPlayerTeam(state);
  const seasonYear = state.seasonYear ?? 2026;
  const fallback = defaultPowertrainProgramForTeam(team, seasonYear);
  const raw = state.powertrainProgram as Partial<PowertrainProgramState> | undefined;
  if (!raw || typeof raw !== 'object' || (raw.mode !== 'CUSTOMER_PU' && raw.mode !== 'IN_HOUSE')) {
    state.powertrainProgram = fallback;
    return fallback;
  }
  const normalized = normalizeStoredPowertrainProgram(raw, fallback, seasonYear);
  if (normalized.mode === 'CUSTOMER_PU' && normalized.contract === null) {
    const sup = resolveDefaultPuSupplierId(team);
    normalized.contract = {
      supplierId: sup,
      annualFeeM: PU_SUPPLIERS[sup].leaseFeeM,
      startSeason: seasonYear,
      endSeason: seasonYear,
    };
  }
  if (raw.contract !== undefined && raw.activeSinceSeason !== undefined && sameProgram(raw as PowertrainProgramState, normalized)) {
    return raw as PowertrainProgramState;
  }
  state.powertrainProgram = normalized;
  return normalized;
}

// ===== Query =====
export function getPowertrainFacilityLevel(state: CareerStateV2): number {
  const fac = state.facilities?.powertrainDyno;
  return fac ? clampNum(Math.round(fac.lvl), 0, POWERTRAIN_FACILITY_MAX_LVL) : 0;
}

export function getPowertrainHead(state: CareerStateV2): PowertrainHeadDbEntry | null {
  return getPowertrainHeadById(ensurePowertrainProgram(state).headOfPowertrainId) ?? null;
}

/** Efisiensi jam dyno (poin per jam) berdasarkan OVR Head of Powertrain. */
export function getPowertrainHeadEfficiency(state: CareerStateV2): number {
  const head = getPowertrainHead(state);
  if (!head) return 0.8;
  return clampNum(0.75 + (head.ovr - 60) * 0.006, 0.75, 1.15) * staffMoraleMultiplier(state, [head.id]);
}

export function getPowertrainDynoHoursBudget(state: CareerStateV2): number {
  const pt = ensurePowertrainProgram(state);
  const lvl = getPowertrainFacilityLevel(state);
  let budget = lvl >= 1 ? PU_DYNO_HOURS_BASE + lvl * PU_DYNO_HOURS_PER_LEVEL : 0;
  if (pt.aduoGrantedSeason === (state.seasonYear ?? 2026)) budget += PU_ADUO_EXTRA_DYNO_HOURS;
  return budget;
}

export function getPowertrainDynoHoursRemaining(state: CareerStateV2): number {
  const pt = ensurePowertrainProgram(state);
  return Math.max(0, getPowertrainDynoHoursBudget(state) - pt.rd.dynoHoursUsed);
}

/** % poin performa PU (powerDeltaPct) sesuai mode & R&D. */
export function getPowertrainPowerPct(state: CareerStateV2): number {
  const pt = ensurePowertrainProgram(state);
  const team = getPlayerTeam(state);
  if (pt.mode === 'CUSTOMER_PU') {
    const sup = normalizePuSupplier(pt.contract?.supplierId, team);
    return PU_SUPPLIERS[sup].basePowerPct;
  }
  const lvl = getPowertrainFacilityLevel(state);
  const idx = clampNum(lvl, 0, PU_INHOUSE_BASE_POWER_PCT.length - 1);
  const base = PU_INHOUSE_BASE_POWER_PCT[idx] ?? -6;
  const rdPts = pt.rd.icePower * PU_ICE_POWER_PER_POINT + pt.rd.mgukHybrid * PU_MGUK_POWER_PER_POINT;
  const synergy = lvl >= 3 ? PU_SYNERGY_POWER_PCT : 0;
  return Number((base + rdPts + synergy).toFixed(3));
}

/** Performa PU terbaik di grid (pembanding ADUO & target performa). */
export function getBestRivalPuPowerPct(): number {
  return Math.max(...PU_SUPPLIER_IDS.map((id) => PU_SUPPLIERS[id].basePowerPct));
}

export function getPowertrainFuelBurnMult(state: CareerStateV2): number {
  const pt = ensurePowertrainProgram(state);
  if (pt.mode !== 'IN_HOUSE') return 1;
  return Number(clampNum(1 - pt.rd.fuelEfficiency * PU_FUEL_SAVING_PER_POINT, 0.94, 1).toFixed(4));
}

export function getPowertrainThermalWearMult(state: CareerStateV2): number {
  const pt = ensurePowertrainProgram(state);
  if (pt.mode !== 'IN_HOUSE') return 1;
  return Number(clampNum(1 - pt.rd.thermalDurability * PU_THERMAL_WEAR_PER_POINT, 0.5, 1).toFixed(4));
}

export function getPowertrainPackagingPenaltyPct(state: CareerStateV2): number {
  const pt = ensurePowertrainProgram(state);
  if (pt.mode === 'CUSTOMER_PU') return PU_PACKAGING_PENALTY_PCT;
  // Works Packaging Synergy: Lvl 3–5 bebas kompromi packaging.
  return getPowertrainFacilityLevel(state) >= 3 ? 0 : PU_PACKAGING_PENALTY_PCT;
}

/** Baseline PU power % bawaan tim (sudah tercermin di `TeamDbEntry.rating`), agar fisika tidak double-count. */
export function getBaselinePowertrainPowerPct(team: TeamDbEntry): number {
  if (team.puStatus === 'CUSTOMER') {
    return PU_SUPPLIERS[resolveDefaultPuSupplierId(team)].basePowerPct;
  }
  const baseLvl = defaultPowertrainFacilityLevel(team);
  const idx = clampNum(baseLvl, 0, PU_INHOUSE_BASE_POWER_PCT.length - 1);
  return Number(((PU_INHOUSE_BASE_POWER_PCT[idx] ?? -6) + (baseLvl >= 3 ? PU_SYNERGY_POWER_PCT : 0)).toFixed(3));
}

export function getPowertrainPhysicsMods(state: CareerStateV2): PowertrainPhysicsMods {
  const pt = ensurePowertrainProgram(state);
  const team = getPlayerTeam(state);
  const lvl = getPowertrainFacilityLevel(state);
  const sourceLabel =
    pt.mode === 'CUSTOMER_PU'
      ? PU_SUPPLIERS[normalizePuSupplier(pt.contract?.supplierId, team)].label
      : `In-House Powertrain Lv.${lvl}`;
  return {
    powerDeltaPct: Number((getPowertrainPowerPct(state) - getBaselinePowertrainPowerPct(team)).toFixed(3)),
    fuelBurnMult: getPowertrainFuelBurnMult(state),
    packagingPenaltyPct: getPowertrainPackagingPenaltyPct(state),
    thermalWearMult: getPowertrainThermalWearMult(state),
    puTempBiasC:
      pt.mode === 'IN_HOUSE' ? Number((-pt.rd.thermalDurability * PU_THERMAL_TEMP_PER_POINT).toFixed(2)) : 0,
    sourceLabel,
  };
}

/** Jumlah tim AI Customer yang boleh disewai mesin kita (In-House Lvl 3–5: 1–2 tim). */
export function getPowertrainCustomerCapacity(state: CareerStateV2): number {
  const pt = ensurePowertrainProgram(state);
  if (pt.mode !== 'IN_HOUSE') return 0;
  const lvl = getPowertrainFacilityLevel(state);
  if (lvl >= 5) return 2;
  if (lvl >= 3) return 1;
  return 0;
}

/** Tarif sewa mesin kita per tim AI Customer ($15M–$17M per musim). */
export function getPowertrainSupplyFeeM(state: CareerStateV2): number {
  const lvl = getPowertrainFacilityLevel(state);
  if (lvl < 3) return 0;
  return 15 + Math.min(2, lvl - 3);
}

export function canRunInHouse(state: CareerStateV2): boolean {
  // Tanpa `ensurePowertrainProgram` agar tidak mengganti referensi program saat rollover berjalan.
  const headId = state.powertrainProgram?.headOfPowertrainId ?? null;
  return getPowertrainFacilityLevel(state) >= 1 && !!getPowertrainHeadById(headId);
}

/** Kandidat tim AI Customer (status CUSTOMER di DB, bukan tim pemain, belum jadi pelanggan). */
export function getPowertrainCustomerOffers(state: CareerStateV2): TeamDbEntry[] {
  const pt = ensurePowertrainProgram(state);
  const playerShort = getPlayerTeam(state).short;
  return TEAMS_DATABASE.filter(
    (t) => t.puStatus === 'CUSTOMER' && t.short !== playerShort && !pt.customerTeamShorts.includes(t.short),
  );
}

// ===== Jembatan fisika (dibaca `f1Physics.ts` untuk mobil pemain) =====
let activePhysicsMods: PowertrainPhysicsMods = NEUTRAL_POWERTRAIN_PHYSICS_MODS;

/** Sinkronkan modifier fisika PU dari state karir (dipanggil setiap save / aksi PU). */
export function syncPowertrainPhysicsFromState(state: CareerStateV2): void {
  try {
    activePhysicsMods = getPowertrainPhysicsMods(state);
  } catch {
    activePhysicsMods = NEUTRAL_POWERTRAIN_PHYSICS_MODS;
  }
}

export function getActivePowertrainPhysicsMods(): PowertrainPhysicsMods {
  return activePhysicsMods;
}

// ===== Aksi tim =====
function announcePowertrain(state: CareerStateV2, subject: string, body: string): void {
  addInboxEmail(state, {
    from: 'Technical Office · Powertrain Program',
    role: 'Power Unit Programme',
    subject,
    body,
    tag: 'R&D',
  });
}

/**
 * Akuntansi awal program PU saat karir dibuat. Mode `IN_HOUSE` tidak mengubah apa pun
 * (APX & tim Works tetap identik dengan `createDefaultCareerState()`); mode `CUSTOMER_PU`
 * membayar biaya sewa musim pertama (luar Cost Cap FIA) + email konfirmasi.
 */
export function applyPowertrainInitialAccounting(state: CareerStateV2): void {
  const pt = ensurePowertrainProgram(state);
  if (pt.mode === 'CUSTOMER_PU' && pt.contract) {
    const c = pt.contract;
    recordExpenditure(state, Math.round(c.annualFeeM * 1_000_000), 'POWERTRAIN', false);
    const meta = PU_SUPPLIERS[c.supplierId];
    announcePowertrain(
      state,
      `Powertrain ${state.seasonYear} · Customer PU Lease Aktif (${meta.label})`,
      `Tim menyewa Power Unit ${meta.label} (${meta.powerUnitTag}) musim ${c.startSeason}–${c.endSeason} · biaya $${c.annualFeeM.toFixed(1)}M/musim di luar Cost Cap FIA. Kompromi packaging ${PU_PACKAGING_PENALTY_PCT}% pada aerodinamika; kontrak bisa diperpanjang atau ganti pemasok saat habis di akhir musim ${c.endSeason} (tab Cars → Powertrain).`,
    );
  }
  syncPowertrainPhysicsFromState(state);
}

// ===== Pilihan PU di New Career Wizard =====
/** Biaya tanda tangan staf/pembalap awal karier: 5% gaji semusim (gaji penuh tetap lewat payroll bulanan). */
export const SETUP_SIGNING_FEE_SHARE = 0.05;
export function setupSigningFeeUsd(salaryM: number): number {
  return Math.round(Math.max(0.05, salaryM * SETUP_SIGNING_FEE_SHARE) * 1e6);
}

/** FIA entry fee dasar musim pertama (tanpa poin musim lalu). */
export const FIA_BASE_ENTRY_FEE_USD = 680_000;

/** Head of Powertrain yang boleh dipilih saat memulai karier (free agent, OVR tertinggi dulu). */
export function getSetupPowertrainHeads(): PowertrainHeadDbEntry[] {
  return POWERTRAIN_HEADS_DATABASE.filter((h) => h.currentTeamShort === null).sort((a, b) => b.ovr - a.ovr);
}

export interface PowertrainSetupQuote {
  choice: PowertrainChoice;
  /** Biaya luar cap yang dipotong dari kas saat karier dimulai. */
  costUsd: number;
  /** Selisih tenaga (% poin) terhadap paket bawaan tim. */
  deltaPct: number;
  ok: boolean;
  reason: string;
}

/**
 * Hitung biaya & kelayakan pilihan PU awal karier. Tim Works selalu In-House miliknya sendiri;
 * tim Customer boleh In-House hanya bila kas menutup dyno Lvl 1 + Head of Powertrain + FIA entry.
 */
export function quotePowertrainSetup(team: TeamDbEntry, choice?: PowertrainChoice | null): PowertrainSetupQuote {
  const heads = getSetupPowertrainHeads();
  const picked = heads.find((h) => h.id === choice?.headOfPowertrainId);
  if (team.puStatus === 'WORKS') {
    // Hanya pabrikan baru (Tim ke-12) yang boleh mengganti kepala PU bawaannya di wizard.
    const isNewWorks = !(team.short in DEFAULT_WORKS_PU_HEADS);
    const swapped = isNewWorks && picked && picked.id !== NEW_WORKS_PU_HEAD_ID ? picked : null;
    return {
      choice: {
        mode: 'IN_HOUSE',
        headOfPowertrainId: swapped?.id ?? DEFAULT_WORKS_PU_HEADS[team.short] ?? NEW_WORKS_PU_HEAD_ID,
      },
      costUsd: swapped ? setupSigningFeeUsd(swapped.salaryM) : 0,
      deltaPct: 0,
      ok: true,
      reason: '',
    };
  }
  const baseline = getBaselinePowertrainPowerPct(team);
  if (choice?.mode === 'IN_HOUSE') {
    const head = picked ?? heads[0];
    const costUsd = POWERTRAIN_OPEN_COST_USD + (head ? setupSigningFeeUsd(head.salaryM) : 0);
    const needUsd = costUsd + FIA_BASE_ENTRY_FEE_USD;
    const ok = !!head && team.startingBalanceUsd >= needUsd;
    return {
      choice: { mode: 'IN_HOUSE', headOfPowertrainId: head?.id ?? null },
      costUsd,
      deltaPct: Number((PU_INHOUSE_BASE_POWER_PCT[1] - baseline).toFixed(2)),
      ok,
      reason: ok ? '' : `Butuh $${(needUsd / 1e6).toFixed(1)}M · kas awal $${(team.startingBalanceUsd / 1e6).toFixed(1)}M`,
    };
  }
  const supplierId = normalizePuSupplier(choice?.supplierId, team);
  const meta = PU_SUPPLIERS[supplierId];
  return {
    choice: { mode: 'CUSTOMER_PU', supplierId },
    costUsd: Math.round(meta.leaseFeeM * 1e6),
    deltaPct: Number((meta.basePowerPct - baseline).toFixed(2)),
    ok: true,
    reason: '',
  };
}

/** Terapkan pilihan PU wizard ke karier baru (program, level dyno, biaya luar cap). `null` = bawaan tim. */
export function applyPowertrainSetup(state: CareerStateV2, team: TeamDbEntry, choice?: PowertrainChoice | null): void {
  const quoted = quotePowertrainSetup(team, choice);
  const quote = quoted.ok ? quoted : quotePowertrainSetup(team, null);
  const program = defaultPowertrainProgramForTeam(team, state.seasonYear);
  if (quote.choice.mode === 'IN_HOUSE') {
    program.mode = 'IN_HOUSE';
    program.contract = null;
    program.headOfPowertrainId = quote.choice.headOfPowertrainId ?? program.headOfPowertrainId;
  } else if (program.contract && quote.choice.supplierId) {
    program.contract.supplierId = quote.choice.supplierId;
    program.contract.annualFeeM = PU_SUPPLIERS[quote.choice.supplierId].leaseFeeM;
  }
  state.powertrainProgram = program;
  if (program.mode === 'IN_HOUSE' && quote.costUsd > 0) {
    const fac = state.facilities.powertrainDyno;
    const opening = team.puStatus !== 'WORKS';
    if (opening) {
      fac.lvl = 1;
      fac.cond = 100;
    }
    recordExpenditure(state, quote.costUsd, 'POWERTRAIN', false);
    const head = getPowertrainHeadById(program.headOfPowertrainId);
    announcePowertrain(
      state,
      `Powertrain ${state.seasonYear} · ${opening ? 'In-House Division Dibuka' : 'Head of Powertrain Baru'}`,
      `${opening ? 'Powertrain & Dyno Centre Lvl 1 dibuka. ' : ''}Head of Powertrain: ${head?.fullName ?? '-'} · biaya $${(quote.costUsd / 1e6).toFixed(2)}M di luar Cost Cap FIA.`,
    );
  }
  if (program.headOfPowertrainId && team.puStatus !== 'WORKS') state.staffMorale[program.headOfPowertrainId] ??= 75;
  applyPowertrainInitialAccounting(state);
}

/** Buka (Lvl 0 → 1, $35M luar-cap) atau upgrade (Lvl 1 → 5, $8M/level luar-cap) Powertrain & Dyno Centre. */
export function openOrUpgradePowertrainCentre(state: CareerStateV2): PowertrainActionResult {
  const fac = state.facilities.powertrainDyno;
  if (!fac) return { ok: false, message: 'Fasilitas Powertrain & Dyno Centre tidak tersedia.' };
  const lvl = getPowertrainFacilityLevel(state);
  if (lvl >= POWERTRAIN_FACILITY_MAX_LVL) {
    return { ok: false, message: `Powertrain & Dyno Centre sudah Level maksimum ${POWERTRAIN_FACILITY_MAX_LVL}.` };
  }
  const opening = lvl === 0;
  const costM = opening ? POWERTRAIN_OPEN_COST_USD / 1_000_000 : POWERTRAIN_UPGRADE_COST_USD / 1_000_000;
  if (state.balanceUsd < costM * 1_000_000) {
    return { ok: false, message: `Kas tidak cukup: butuh $${costM.toFixed(0)}M (luar Cost Cap).` };
  }
  recordExpenditure(state, Math.round(costM * 1_000_000), 'POWERTRAIN', false);
  fac.lvl = lvl + 1;
  fac.cond = 100;
  announcePowertrain(
    state,
    opening
      ? `Powertrain ${state.seasonYear} · Powertrain & Dyno Centre Dibuka (Lvl 1)`
      : `Powertrain ${state.seasonYear} · Dyno Centre Upgrade ke Lvl ${fac.lvl}`,
    opening
      ? `Fasilitas Powertrain & Dyno Centre resmi dibuka (investasi $${costM.toFixed(0)}M di luar Cost Cap). Rekrut seorang Head of Powertrain lalu ajukan transisi ke mode In-House Powertrain Division (berlaku awal musim berikutnya). Jam dyno musim ini: ${getPowertrainDynoHoursBudget(state)} jam.`
      : `Powertrain & Dyno Centre kini Level ${fac.lvl}. Jam dyno musim ini naik menjadi ${getPowertrainDynoHoursBudget(state)} jam${fac.lvl >= 3 ? `; Works Packaging Synergy aktif (tanpa kompromi packaging) & kapasitas pasokan mesin ke ${getPowertrainCustomerCapacity(state)} tim AI Customer` : ''}.`,
  );
  syncPowertrainPhysicsFromState(state);
  return {
    ok: true,
    message: opening
      ? `Powertrain & Dyno Centre dibuka (Lvl 1) · $${costM.toFixed(0)}M luar Cost Cap.`
      : `Powertrain & Dyno Centre naik ke Lvl ${fac.lvl} · $${costM.toFixed(0)}M luar Cost Cap.`,
  };
}

/** Biaya rekrutmen Head of Powertrain: free agent = kontrak 1 musim, tim rival = buyout. */
export function powertrainHeadHireCostUsd(head: PowertrainHeadDbEntry): number {
  const feeM = head.currentTeamShort ? head.buyoutM : head.salaryM;
  return Math.round(feeM * 1_000_000);
}

/** Rekrut Head of Powertrain (luar Cost Cap). */
export function hirePowertrainHead(state: CareerStateV2, headId: string): PowertrainActionResult {
  const pt = ensurePowertrainProgram(state);
  const head = getPowertrainHeadById(headId);
  if (!head) return { ok: false, message: 'Kandidat Head of Powertrain tidak ditemukan.' };
  if (pt.headOfPowertrainId === headId) {
    return { ok: false, message: `${head.fullName} sudah menjabat Head of Powertrain.` };
  }
  if (pt.headOfPowertrainId) {
    const cur = getPowertrainHeadById(pt.headOfPowertrainId);
    return {
      ok: false,
      message: `Sudah ada Head of Powertrain aktif (${cur?.fullName ?? pt.headOfPowertrainId}). Lepas dulu sebelum merekrut pengganti.`,
    };
  }
  const cost = powertrainHeadHireCostUsd(head);
  if (state.balanceUsd < cost) {
    return { ok: false, message: `Kas tidak cukup untuk merekrut ${head.fullName} ($${(cost / 1_000_000).toFixed(1)}M).` };
  }
  recordExpenditure(state, cost, 'POWERTRAIN', false);
  pt.headOfPowertrainId = head.id;
  state.staffMorale[head.id] ??= 75;
  announcePowertrain(
    state,
    `Powertrain ${state.seasonYear} · ${head.fullName} Direkrut sebagai Head of Powertrain`,
    `${head.fullName} (${head.nationality}, ${head.age}) resmi memimpin divisi Power Unit dengan OVR ${head.ovr} · ${head.specialty}. Efisiensi jam dyno kini ${(getPowertrainHeadEfficiency(state) * 100).toFixed(0)}%. Biaya rekrutmen $${(cost / 1_000_000).toFixed(1)}M (luar Cost Cap).`,
  );
  syncPowertrainPhysicsFromState(state);
  return { ok: true, message: `${head.fullName} direkrut sebagai Head of Powertrain · $${(cost / 1_000_000).toFixed(1)}M.` };
}

/** Lepas Head of Powertrain (hanya saat mode In-House tidak aktif / tidak sedang diantrikan). */
export function releasePowertrainHead(state: CareerStateV2): PowertrainActionResult {
  const pt = ensurePowertrainProgram(state);
  if (!pt.headOfPowertrainId) return { ok: false, message: 'Belum ada Head of Powertrain yang direkrut.' };
  if (pt.mode === 'IN_HOUSE' || pt.pendingMode === 'IN_HOUSE') {
    return {
      ok: false,
      message: 'Head of Powertrain tidak bisa dilepas selama mode In-House aktif atau dijadwalkan musim depan.',
    };
  }
  const cur = getPowertrainHeadById(pt.headOfPowertrainId);
  pt.headOfPowertrainId = null;
  syncPowertrainPhysicsFromState(state);
  return { ok: true, message: `${cur?.fullName ?? 'Head of Powertrain'} dilepas dari divisi Power Unit.` };
}

/**
 * Tanda tangani kontrak sewa PU baru (1–3 musim) — hanya saat mode Customer PU dan kontrak
 * berjalan sudah habis di akhir musim ini; kontrak baru mulai musim berikutnya.
 */
export function requestPuLeaseContract(
  state: CareerStateV2,
  supplierId: string,
  seasons: number,
): PowertrainActionResult {
  const pt = ensurePowertrainProgram(state);
  const team = getPlayerTeam(state);
  if (team.puStatus === 'WORKS') {
    return {
      ok: false,
      message: `${team.short} adalah tim pabrikan (Works) — memproduksi mesin sendiri (In-House wajib).`,
    };
  }
  if (pt.mode === 'IN_HOUSE' || pt.pendingMode === 'IN_HOUSE') {
    return { ok: false, message: 'Mode In-House Powertrain aktif/dijadwalkan — tidak bisa menyewa mesin pabrikan.' };
  }
  if (!isPuSupplierId(supplierId)) return { ok: false, message: 'Pabrikan PU tidak dikenal.' };
  const span = clampNum(Math.round(seasons) || 1, PU_LEASE_MIN_SEASONS, PU_LEASE_MAX_SEASONS);
  const cur = pt.contract;
  if (cur && cur.endSeason >= state.seasonYear + 1) {
    return {
      ok: false,
      message: `Kontrak ${PU_SUPPLIERS[cur.supplierId].label} masih berjalan sampai akhir musim ${cur.endSeason}. Pemasok hanya bisa diganti saat kontrak habis.`,
    };
  }
  const meta = PU_SUPPLIERS[supplierId];
  const start = state.seasonYear + 1;
  const end = start + span - 1;
  pt.contract = { supplierId, annualFeeM: meta.leaseFeeM, startSeason: start, endSeason: end };
  syncPowertrainPhysicsFromState(state);
  return {
    ok: true,
    message: `Kontrak sewa ${meta.label} ($${meta.leaseFeeM.toFixed(1)}M/musim) untuk musim ${start}–${end} ditandatangani.`,
  };
}

/** Antrikan perubahan mode program PU — berlaku mulai awal musim berikutnya (rollover). */
export function requestPowertrainModeChange(state: CareerStateV2, mode: PowertrainMode): PowertrainActionResult {
  const pt = ensurePowertrainProgram(state);
  const team = getPlayerTeam(state);
  const nextSeason = state.seasonYear + 1;
  if (mode === pt.mode) {
    return {
      ok: false,
      message:
        mode === 'IN_HOUSE'
          ? 'Mode In-House Powertrain Division sudah aktif.'
          : 'Mode Customer PU Lease sudah aktif.',
    };
  }
  if (mode === 'IN_HOUSE') {
    if (getPowertrainFacilityLevel(state) < 1) {
      return {
        ok: false,
        message: `Buka fasilitas Powertrain & Dyno Centre dulu ($${(POWERTRAIN_OPEN_COST_USD / 1_000_000).toFixed(0)}M luar Cost Cap di tab Facilities).`,
      };
    }
    if (!pt.headOfPowertrainId) {
      return { ok: false, message: 'Rekrut Head of Powertrain dulu sebelum pindah ke In-House Powertrain Division.' };
    }
    pt.pendingMode = 'IN_HOUSE';
    pt.pendingSupplierId = null;
    syncPowertrainPhysicsFromState(state);
    return {
      ok: true,
      message: `Transisi ke In-House Powertrain Division dijadwalkan mulai musim ${nextSeason} (mesin sendiri, tanpa biaya sewa, Works Packaging Synergy di Lvl 3+).`,
    };
  }
  if (team.puStatus === 'WORKS') {
    return { ok: false, message: `${team.short} adalah tim pabrikan (Works) — wajib In-House Powertrain Division.` };
  }
  const sup = normalizePuSupplier(pt.contract?.supplierId ?? null, team);
  pt.pendingMode = 'CUSTOMER_PU';
  pt.pendingSupplierId = sup;
  syncPowertrainPhysicsFromState(state);
  return {
    ok: true,
    message: `Pindah ke Customer PU Lease (${PU_SUPPLIERS[sup].label}) dijadwalkan mulai musim ${nextSeason} ($${PU_SUPPLIERS[sup].leaseFeeM.toFixed(1)}M/musim, kompromi packaging ${PU_PACKAGING_PENALTY_PCT}%).`,
  };
}

/** Jalankan sesi Dyno: alokasikan jam ke 4 sumbu R&D mesin 2026. */
export function runPowertrainDynoSession(
  state: CareerStateV2,
  alloc: Partial<Record<PuRdAxis, number>>,
): PowertrainDynoResult {
  const pt = ensurePowertrainProgram(state);
  if (pt.mode !== 'IN_HOUSE') {
    return { ok: false, pointsGained: 0, message: 'Dyno R&D hanya tersedia di mode In-House Powertrain Division.' };
  }
  if (getPowertrainFacilityLevel(state) < 1) {
    return { ok: false, pointsGained: 0, message: 'Powertrain & Dyno Centre belum dibuka.' };
  }
  if (!pt.headOfPowertrainId) {
    return { ok: false, pointsGained: 0, message: 'Rekrut Head of Powertrain dulu sebelum menjalankan sesi dyno.' };
  }
  const entries = PU_RD_AXES.map((axis) => ({
    axis,
    hours: Math.max(0, Math.floor(Number(alloc[axis] ?? 0) || 0)),
  })).filter((e) => e.hours > 0);
  if (!entries.length) {
    return { ok: false, pointsGained: 0, message: 'Alokasikan minimal 1 jam dyno ke salah satu sumbu R&D.' };
  }
  const maxed = entries.find((e) => pt.rd[e.axis] >= 100);
  if (maxed) {
    return { ok: false, pointsGained: 0, message: `Sumbu ${PU_RD_AXIS_LABELS[maxed.axis]} sudah maksimum 100.` };
  }
  const total = entries.reduce((acc, e) => acc + e.hours, 0);
  const remaining = getPowertrainDynoHoursRemaining(state);
  if (total > remaining) {
    return {
      ok: false,
      pointsGained: 0,
      message: `Jam dyno tidak cukup: butuh ${total} jam, sisa ${remaining} jam musim ini.`,
    };
  }
  const eff = getPowertrainHeadEfficiency(state);
  let points = 0;
  const parts: string[] = [];
  for (const e of entries) {
    const gain = Math.min(100 - pt.rd[e.axis], e.hours * PU_RD_POINTS_PER_HOUR * eff);
    pt.rd[e.axis] = Number((pt.rd[e.axis] + gain).toFixed(2));
    points += gain;
    parts.push(`${PU_RD_AXIS_LABELS[e.axis]} +${gain.toFixed(1)} → ${pt.rd[e.axis].toFixed(1)}`);
  }
  pt.rd.dynoHoursUsed += total;
  syncPowertrainPhysicsFromState(state);
  return {
    ok: true,
    pointsGained: Number(points.toFixed(2)),
    message: `${total} jam dyno terpakai (${(PU_RD_POINTS_PER_HOUR * eff).toFixed(2)} poin/jam): ${parts.join(' · ')}.`,
  };
}

/**
 * Aturan FIA 2026 ADUO (dipanggil paruh musim, ronde 12): pabrikan PU in-house yang tertinggal
 * >3% dari PU terbaik di grid mendapat bonus Dyno Hours (sekali per musim).
 */
export function evaluatePowertrainAduo(state: CareerStateV2): { granted: boolean; gapPct: number } {
  const pt = ensurePowertrainProgram(state);
  const best = getBestRivalPuPowerPct();
  const gap = Number((best - getPowertrainPowerPct(state)).toFixed(2));
  if (pt.mode !== 'IN_HOUSE') return { granted: false, gapPct: gap };
  if (pt.aduoGrantedSeason === state.seasonYear) return { granted: false, gapPct: gap };
  if (gap <= PU_ADUO_GAP_PCT) return { granted: false, gapPct: gap };
  pt.aduoGrantedSeason = state.seasonYear;
  announcePowertrain(
    state,
    `FIA ADUO ${state.seasonYear} · +${PU_ADUO_EXTRA_DYNO_HOURS} Dyno Hours untuk Divisi Power Unit`,
    `PU in-house tim tertinggal ${gap.toFixed(2)}% dari PU terbaik di grid (ambang ADUO ${PU_ADUO_GAP_PCT}%). FIA memberi kompensasi ${PU_ADUO_EXTRA_DYNO_HOURS} jam dyno tambahan paruh musim — total anggaran musim ini ${getPowertrainDynoHoursBudget(state)} jam. Gunakan di tab Cars → Powertrain.`,
  );
  return { granted: true, gapPct: gap };
}

/** Sewakan mesin buatan sendiri ke 1 tim AI Customer (In-House Lvl 3–5, kapasitas 1–2 tim). */
export function signPuCustomerTeam(state: CareerStateV2, teamShort: string): PowertrainActionResult {
  const pt = ensurePowertrainProgram(state);
  if (pt.mode !== 'IN_HOUSE') {
    return { ok: false, message: 'Pasokan mesin ke tim Customer hanya tersedia di mode In-House Powertrain Division.' };
  }
  const capacity = getPowertrainCustomerCapacity(state);
  if (capacity < 1) {
    return {
      ok: false,
      message: 'Butuh Powertrain & Dyno Centre Level 3+ untuk menyewakan mesin ke tim AI Customer.',
    };
  }
  if (pt.customerTeamShorts.length >= capacity) {
    return {
      ok: false,
      message: `Kapasitas pasokan penuh (${pt.customerTeamShorts.length}/${capacity} tim). Upgrade Dyno Centre ke Lvl 5 untuk 2 tim.`,
    };
  }
  const playerShort = getPlayerTeam(state).short;
  const target = TEAMS_DATABASE.find((t) => t.short === teamShort);
  if (!target || target.puStatus !== 'CUSTOMER' || target.short === playerShort) {
    return { ok: false, message: 'Hanya tim AI berstatus Customer PU yang bisa disewai mesin.' };
  }
  if (pt.customerTeamShorts.includes(teamShort)) {
    return { ok: false, message: `${teamShort} sudah memakai mesin buatan tim.` };
  }
  const feeM = getPowertrainSupplyFeeM(state);
  pt.customerTeamShorts.push(teamShort);
  state.balanceUsd += Math.round(feeM * 1_000_000);
  announcePowertrain(
    state,
    `Powertrain ${state.seasonYear} · ${teamShort} Jadi Tim Customer PU Kita`,
    `${teamShort} resmi menyewa Power Unit buatan tim mulai musim ${state.seasonYear} · pendapatan $${feeM.toFixed(1)}M/tim/musim (dibayar di muka). Kapasitas terpakai ${pt.customerTeamShorts.length}/${capacity} tim.`,
  );
  syncPowertrainPhysicsFromState(state);
  return { ok: true, message: `${teamShort} menyewa mesin kita · +$${feeM.toFixed(1)}M musim ini.` };
}

/** Akhiri kontrak pasokan mesin 1 tim AI Customer. */
export function releasePuCustomerTeam(state: CareerStateV2, teamShort: string): PowertrainActionResult {
  const pt = ensurePowertrainProgram(state);
  const idx = pt.customerTeamShorts.indexOf(teamShort);
  if (idx < 0) return { ok: false, message: `${teamShort} bukan pelanggan mesin aktif.` };
  pt.customerTeamShorts.splice(idx, 1);
  syncPowertrainPhysicsFromState(state);
  return { ok: true, message: `Kontrak pasokan mesin ${teamShort} diakhiri (berlaku musim depan).` };
}

/**
 * Rollover awal musim (dipanggil `advanceCareerRound`): terapkan transisi mode yang diantrikan,
 * jaga konsistensi In-House (fasilitas + Head of Powertrain), auto-renew kontrak sewa yang habis,
 * tagih biaya sewa musim baru, terima pendapatan tim Customer, reset jam dyno musim berjalan.
 */
export function applyPowertrainSeasonRollover(state: CareerStateV2): void {
  const pt = ensurePowertrainProgram(state);
  const team = getPlayerTeam(state);
  const season = state.seasonYear;

  // 1. Transisi mode terjadwal.
  if (pt.pendingMode && pt.pendingMode !== pt.mode) {
    const next = pt.pendingMode;
    if (next === 'IN_HOUSE' && !canRunInHouse(state)) {
      announcePowertrain(
        state,
        `Powertrain ${season} · Transisi In-House Dibatalkan`,
        'Transisi ke In-House Powertrain Division dibatalkan: fasilitas Powertrain & Dyno Centre belum dibuka atau Head of Powertrain belum direkrut. Tim tetap memakai Customer PU Lease musim ini.',
      );
    } else {
      pt.mode = next;
      pt.activeSinceSeason = season;
      if (next === 'CUSTOMER_PU') {
        const sup = normalizePuSupplier(pt.pendingSupplierId, team);
        pt.contract = {
          supplierId: sup,
          annualFeeM: PU_SUPPLIERS[sup].leaseFeeM,
          startSeason: season,
          endSeason: season,
        };
        announcePowertrain(
          state,
          `Powertrain ${season} · Customer PU Lease Aktif (${PU_SUPPLIERS[sup].label})`,
          `Tim resmi menyewa Power Unit ${PU_SUPPLIERS[sup].label} musim ${season} · $${PU_SUPPLIERS[sup].leaseFeeM.toFixed(1)}M (luar Cost Cap) · kompromi packaging ${PU_PACKAGING_PENALTY_PCT}%.`,
        );
      } else {
        pt.contract = null;
        pt.customerTeamShorts = pt.customerTeamShorts.slice(0, getPowertrainCustomerCapacity(state));
        announcePowertrain(
          state,
          `Powertrain ${season} · In-House Powertrain Division Aktif`,
          `Mesin sendiri resmi dipakai musim ${season}: tanpa biaya sewa, bebas kompromi packaging di Lvl 3+, dan boleh menyewakan mesin ke ${getPowertrainCustomerCapacity(state)} tim AI Customer.`,
        );
      }
    }
    pt.pendingMode = null;
    pt.pendingSupplierId = null;
  }

  // 2. Konsistensi: mode In-House wajib fasilitas terbuka + Head of Powertrain.
  if (pt.mode === 'IN_HOUSE' && !canRunInHouse(state)) {
    const sup = resolveDefaultPuSupplierId(team);
    pt.mode = 'CUSTOMER_PU';
    pt.activeSinceSeason = season;
    pt.contract = {
      supplierId: sup,
      annualFeeM: PU_SUPPLIERS[sup].leaseFeeM,
      startSeason: season,
      endSeason: season,
    };
    pt.customerTeamShorts = [];
    announcePowertrain(
      state,
      `Powertrain ${season} · Kembali ke Customer PU Lease`,
      `Divisi In-House tidak lengkap (fasilitas/Head of Powertrain), sehingga tim kembali menyewa Power Unit ${PU_SUPPLIERS[sup].label} untuk musim ${season}.`,
    );
  }

  // 3. Akuntansi musim baru.
  pt.rd.dynoHoursUsed = 0;
  if (pt.mode === 'CUSTOMER_PU') {
    let c = pt.contract;
    if (!c) {
      const sup = resolveDefaultPuSupplierId(team);
      c = { supplierId: sup, annualFeeM: PU_SUPPLIERS[sup].leaseFeeM, startSeason: season, endSeason: season };
      pt.contract = c;
    } else if (c.endSeason < season) {
      // Kontrak habis & tidak ada kontrak baru → auto-renew 1 musim dengan pemasok yang sama.
      c = {
        supplierId: c.supplierId,
        annualFeeM: PU_SUPPLIERS[c.supplierId].leaseFeeM,
        startSeason: season,
        endSeason: season,
      };
      pt.contract = c;
      announcePowertrain(
        state,
        `Powertrain ${season} · Kontrak Sewa Diperpanjang Otomatis (${PU_SUPPLIERS[c.supplierId].label})`,
        `Kontrak sewa berakhir tanpa kontrak baru, sehingga diperpanjang otomatis 1 musim (${season}) dengan ${PU_SUPPLIERS[c.supplierId].label} senilai $${c.annualFeeM.toFixed(1)}M. Ganti pemasok bisa dilakukan di tab Cars → Powertrain sebelum akhir musim.`,
      );
    }
    recordExpenditure(state, Math.round(c.annualFeeM * 1_000_000), 'POWERTRAIN', false);
  } else {
    const capacity = getPowertrainCustomerCapacity(state);
    pt.customerTeamShorts = pt.customerTeamShorts.slice(0, Math.max(0, capacity));
    if (pt.customerTeamShorts.length) {
      const feeM = getPowertrainSupplyFeeM(state);
      const totalUsd = Math.round(feeM * 1_000_000 * pt.customerTeamShorts.length);
      state.balanceUsd += totalUsd;
      addInboxEmail(state, {
        from: 'Commercial Office · Powertrain Supply',
        role: 'Power Unit Customer Programme',
        subject: `Powertrain ${season} · Pendapatan Pasokan Mesin $${(feeM * pt.customerTeamShorts.length).toFixed(1)}M`,
        body: `Pembayaran sewa mesin musim ${season} diterima dari ${pt.customerTeamShorts.join(', ')} · $${feeM.toFixed(1)}M per tim (kapasitas ${pt.customerTeamShorts.length}/${capacity}).`,
        tag: 'SPONSOR',
      });
    }
  }
  syncPowertrainPhysicsFromState(state);
}

// ===== Thermal Durability: kurangi tambahan wear pool PU (4 ICE / 3 MGU-K) =====
export interface PuWearSnapshot {
  before: Record<string, number>;
}

/** Ambil snapshot wear pool PU sebelum `applySessionPuWear` (dipakai UI balapan). */
export function snapshotPuPoolWear(state: CareerStateV2): PuWearSnapshot {
  const before: Record<string, number> = {};
  for (const carKey of ['car1', 'car2'] as const) {
    const pool = state.puPool[carKey];
    if (!pool) continue;
    for (const comp of pool.components) before[`${carKey}:${comp.id}`] = comp.wearPct;
  }
  return { before };
}

/**
 * Terapkan kredit Thermal Durability: dari tambahan wear hasil sesi, hanya sebagian
 * (`thermalWearMult`) yang benar-benar melekat ke komponen pool PU (4 ICE / 3 MGU-K).
 */
export function applyPowertrainThermalWearCredit(state: CareerStateV2, snapshot: PuWearSnapshot): number {
  const mult = getPowertrainThermalWearMult(state);
  if (mult >= 0.999) return 0;
  let saved = 0;
  for (const carKey of ['car1', 'car2'] as const) {
    const pool = state.puPool[carKey];
    if (!pool) continue;
    for (const comp of pool.components) {
      const base = snapshot.before[`${carKey}:${comp.id}`];
      if (typeof base !== 'number' || comp.wearPct <= base) continue;
      const credited = base + (comp.wearPct - base) * mult;
      saved += comp.wearPct - credited;
      comp.wearPct = Number(credited.toFixed(3));
    }
  }
  return Number(saved.toFixed(3));
}
