import { resolveDisplayName, type CustomNameOverrideMap } from '../config/namingMode';
import type { CarEngineerRole } from './engineersDatabase';

/**
 * F1 2026 Teams Database.
 *
 * 11 konstruktor resmi musim 2026 (urutan pecking order awal 2026).
 * Semua referensi driver / engineer memakai id yang sudah ada di
 * `driversDatabase.ts` dan `engineersDatabase.ts`.
 */
export const DEFAULT_PLAYER_TEAM_SHORT = 'MER' as const;

export const TEAM_SHORT_CODES = [
  'MER',
  'FER',
  'RBR',
  'MCL',
  'RBS',
  'ALP',
  'HAA',
  'AUD',
  'WIL',
  'AST',
  'CAD',
] as const;

export type TeamShort = (typeof TEAM_SHORT_CODES)[number];

/** Kunci fasilitas — urutan & nama identik dengan `FACILITY_IDS` di `careerState.ts`. */
export const TEAM_FACILITY_KEYS = [
  'designCentre',
  'windTunnel',
  'cfdSimulator',
  'raceSimulator',
  'pitCrew',
  'scouting',
  'hospitality',
] as const;

export type TeamFacilityKey = (typeof TEAM_FACILITY_KEYS)[number];
export type TeamFacilityLevels = Record<TeamFacilityKey, number>;

/** Status program Power Unit awal (dipakai TASK-05 Powertrain Program). */
export type PuProgramStatus = 'WORKS' | 'CUSTOMER';

export interface TeamLiveryColors {
  primary: string;
  secondary: string;
  accent: string;
}

export interface TeamDbEntry {
  short: TeamShort;
  /** Nama lengkap REAL (mode internal/developer). */
  name: string;
  /** Brand pendek untuk crest / HUD (REAL). */
  shortName: string;
  /** Nama PARODY (mode rilis parodi). */
  parodyName: string;
  parodyShortName: string;
  /** Markas / basis operasi tim. */
  base: string;
  /** Pemasok Power Unit 2026. */
  powerUnit: string;
  puStatus: PuProgramStatus;
  /** Warna identitas tim untuk HUD, klasemen, dan portrait driver. */
  color: string;
  /** 3 warna livery mobil. */
  livery: TeamLiveryColors;
  /** Rating mobil pada balapan pertama 2026 (Melbourne), bukan akhir musim (basis rivalTeamRatings & perfRating blueprint awal). */
  rating: number;
  /** Seed posisi konstruktor untuk alokasi ATR periode berjalan (1..11). */
  atrRank: number;
  startingBalanceUsd: number;
  /** Reputasi awal tim (0..100). */
  reputation: number;
  boardConfidence: number;
  /** Target konstruktor musim 2026 dari Board of Directors. */
  objectiveText: string;
  /** [Car #1, Car #2] driver db id. */
  driverIds: [string, string];
  reserveDriverId: string | null;
  academyDriverIds: string[];
  carEngineerIds: Record<CarEngineerRole, string>;
  raceEngineerIds: { car1EngineerId: string; car2EngineerId: string };
  /** Level fasilitas asli tim (diwarisi apa adanya saat Mode A — tidak reset ke Lvl 1). */
  facilityLevels: TeamFacilityLevels;
  /** [Car #1, Car #2] afinitas awal driver ↔ race engineer. */
  driverEngineerAffinityPct: [number, number];
  /** Kondisi fasilitas awal (%). `undefined` = pakai kondisi default `createDefaultFacilities()`. */
  facilityCondPct?: number;
}

type TeamRaw = [
  short: TeamShort,
  name: string,
  shortName: string,
  parodyName: string,
  parodyShortName: string,
  base: string,
  powerUnit: string,
  puStatus: PuProgramStatus,
  color: string,
  livery: [string, string, string],
  rating: number,
  atrRank: number,
  startingBalanceUsd: number,
  reputation: number,
  boardConfidence: number,
  objectiveText: string,
  driverIds: [string, string],
  reserveDriverId: string | null,
  academyDriverIds: string[],
  carEngineers: [string, string, string], // TD, Head of Aero, Chief Designer
  raceEngineers: [string, string], // Car #1, Car #2
  facilityLevels: [number, number, number, number, number, number, number], // TEAM_FACILITY_KEYS order
  affinityPct: [number, number],
  facilityCondPct?: number,
];

const TEAMS_RAW: TeamRaw[] = [
  // ===== MER — Mercedes-AMG Petronas F1 Team =====
  [
    'MER', 'Mercedes-AMG Petronas F1 Team', 'MERCEDES', 'Merzedes-AMG', 'MERZEDES', 'Brackley, UK',
    'Mercedes M17', 'WORKS', '#00d2be', ['#8e99a8', '#0d1117', '#00e6a8'],
    97, 2, 58_000_000, 94, 66, 'Juara Konstruktor (Posisi 1)',
    ['george_russell', 'kimi_antonelli'], 'frederik_vesti', ['kean_nakamura_berta', 'doriane_pin'],
    ['james_allison', 'simone_resta', 'john_owen'], ['marcus_dudley', 'peter_bonnington'],
    [5, 5, 5, 5, 5, 4, 5], [90, 88], 95,
  ],
  // ===== FER — Scuderia Ferrari HP =====
  [
    'FER', 'Scuderia Ferrari HP', 'FERRARI', 'Scuderia Ferrini', 'FERRINI', 'Maranello, Italy',
    'Ferrari 067/26', 'WORKS', '#dc0000', ['#b80012', '#141414', '#ffd500'],
    89, 4, 56_000_000, 93, 62, 'Juara Konstruktor (Posisi 1)',
    ['charles_leclerc', 'lewis_hamilton'], 'antonio_giovinazzi', ['brando_badoer', 'gabriel_gomez'],
    ['loic_serra', 'diego_tondi', 'enrico_gualtieri'], ['bryan_bozzi', 'carlo_santi'],
    [5, 4, 5, 4, 4, 4, 5], [91, 88], 93,
  ],
  // ===== RBR — Oracle Red Bull Racing =====
  [
    'RBR', 'Oracle Red Bull Racing', 'RED BULL', 'Blue Bull Racing', 'BLUE BULL', 'Milton Keynes, UK',
    'RBPT-Ford 26', 'WORKS', '#2b45d4', ['#141e46', '#e10600', '#ffd500'],
    88, 3, 52_000_000, 90, 60, 'Posisi 2 atau lebih tinggi',
    ['max_verstappen', 'isack_hadjar'], 'yuki_tsunoda', ['noel_leon', 'pepe_marti'],
    ['pierre_wache', 'enrico_balbo', 'paul_monaghan'], ['gianpiero_lambiase', 'richard_wood'],
    [5, 4, 5, 4, 5, 4, 5], [96, 84], 92,
  ],
  // ===== MCL — McLaren Mastercard F1 Team =====
  [
    'MCL', 'McLaren Mastercard F1 Team', 'MCLAREN', 'Macklaren F1 Team', 'MACKLAREN', 'Woking, UK',
    'Mercedes M17', 'CUSTOMER', '#ff8700', ['#ff7a00', '#141820', '#00b4ff'],
    88, 1, 54_000_000, 92, 64, 'Juara Konstruktor (Posisi 1)',
    ['lando_norris', 'oscar_piastri'], 'pato_oward', ['ugo_ugochukwu', 'martinius_stenshorne'],
    ['neil_houldey', 'peter_prodromou', 'rob_marshall'], ['will_joseph', 'tom_stallard'],
    [5, 5, 4, 4, 5, 4, 4], [92, 92], 93,
  ],
  // ===== RBS — Visa Cash App Racing Bulls =====
  [
    'RBS', 'Visa Cash App Racing Bulls', 'RACING BULLS', 'Bulls Junior Racing', 'BULLS JR', 'Faenza, Italy',
    'RBPT-Ford 26', 'CUSTOMER', '#3b82f6', ['#1d4ed8', '#f8fafc', '#e10600'],
    82, 6, 34_000_000, 72, 56, 'Posisi 5 atau lebih tinggi',
    ['liam_lawson', 'arvid_lindblad'], 'ayumu_iwasa', ['tim_tramnitz', 'noah_stromsted'],
    ['dan_fallows', 'guillaume_dezoteux', 'tim_goss'], ['alexandre_iliopoulos', 'pierre_hamelin'],
    [3, 3, 4, 3, 3, 4, 3], [84, 80], 90,
  ],
  // ===== ALP — BWT Alpine F1 Team =====
  [
    'ALP', 'BWT Alpine F1 Team', 'ALPINE', 'Alpina F1 Team', 'ALPINA', 'Enstone, UK',
    'Mercedes M17', 'CUSTOMER', '#ff4da6', ['#1d4ed8', '#111827', '#ff4da6'],
    79, 10, 30_000_000, 70, 54, 'Posisi 6 atau lebih tinggi',
    ['pierre_gasly', 'franco_colapinto'], 'paul_aron', ['gabriele_mini', 'theophile_nael'],
    ['david_sanchez', 'jason_somerville', 'simon_virrill'], ['josh_peckett', 'stuart_barlow'],
    [3, 3, 3, 3, 3, 3, 2], [88, 82], 88,
  ],
  // ===== HAA — TGR Haas F1 Team =====
  [
    'HAA', 'TGR Haas F1 Team', 'HAAS', 'Haase F1 Team', 'HAASE', 'Kannapolis, USA',
    'Ferrari 067/26', 'CUSTOMER', '#e2e8f0', ['#f1f5f9', '#111318', '#e10600'],
    79, 8, 26_000_000, 64, 50, 'Posisi 7 atau lebih tinggi',
    ['esteban_ocon', 'oliver_bearman'], 'ryo_hirakawa', [],
    ['andrea_de_zordo', 'davide_paganelli', 'tom_coupland'], ['laura_muller', 'ronan_ohare'],
    [2, 3, 3, 3, 3, 2, 2], [86, 87], 86,
  ],
  // ===== AUD — Audi Revolut F1 Team =====
  [
    'AUD', 'Audi Revolut F1 Team', 'AUDI', 'Auda F1 Factory', 'AUDA', 'Hinwil, Switzerland',
    'Audi V6 Hybrid', 'WORKS', '#ef4444', ['#cbd5e1', '#18181b', '#ef4444'],
    78, 9, 46_000_000, 70, 52, 'Posisi 8 atau lebih tinggi',
    ['nico_hulkenberg', 'gabriel_bortoleto'], null, ['freddie_slater', 'emma_felbermayr'],
    ['james_key', 'alessandro_cinelli', 'eric_gandelin'], ['steven_petrik', 'jose_manuel_lopez'],
    [3, 3, 3, 3, 3, 3, 3], [85, 82], 88,
  ],
  // ===== WIL — Atlassian Williams F1 Team =====
  [
    'WIL', 'Atlassian Williams F1 Team', 'WILLIAMS', 'Willows Racing', 'WILLOWS', 'Grove, UK',
    'Mercedes M17', 'CUSTOMER', '#005aff', ['#0038a8', '#091224', '#00a3e0'],
    72, 5, 30_000_000, 71, 50, 'Posisi 7 atau lebih tinggi',
    ['carlos_sainz', 'alexander_albon'], 'luke_browning', [],
    ['pat_fry', 'dave_wheater', 'matt_harman'], ['gaetan_jago', 'james_urwin'],
    [3, 3, 3, 3, 3, 3, 2], [85, 91], 88,
  ],
  // ===== AST — Aston Martin Aramco F1 Team =====
  [
    'AST', 'Aston Martin Aramco F1 Team', 'ASTON MARTIN', 'Ashton Martin', 'ASHTON MARTIN', 'Silverstone, UK',
    'Honda RA626', 'WORKS', '#006f62', ['#00594f', '#0d1a18', '#cedc00'],
    63, 7, 58_000_000, 80, 52, 'Posisi 6 atau lebih tinggi',
    ['fernando_alonso', 'lance_stroll'], 'jak_crawford', [],
    ['enrico_cardile', 'jarrod_murphy', 'luca_furbatto'], ['andrew_vizard', 'gary_gannon'],
    [4, 4, 4, 4, 3, 3, 5], [88, 82], 88,
  ],
  // ===== CAD — Cadillac F1 Team =====
  [
    'CAD', 'Cadillac F1 Team', 'CADILLAC', 'Cadallac F1 Team', 'CADALLAC', 'Charlotte, USA',
    'Ferrari 067/26', 'CUSTOMER', '#facc15', ['#18181b', '#0f172a', '#facc15'],
    60, 11, 36_000_000, 58, 48, 'Posisi 10 atau lebih tinggi',
    ['sergio_perez', 'valtteri_bottas'], 'zhou_guanyu', [],
    ['nick_chester', 'jon_tomlinson', 'john_mcquilliam'], ['carlo_pasetti', 'john_howard'],
    [2, 2, 2, 2, 2, 2, 2], [83, 82], 84,
  ],
];

function buildTeam(row: TeamRaw): TeamDbEntry {
  const [
    short,
    name,
    shortName,
    parodyName,
    parodyShortName,
    base,
    powerUnit,
    puStatus,
    color,
    livery,
    rating,
    atrRank,
    startingBalanceUsd,
    reputation,
    boardConfidence,
    objectiveText,
    driverIds,
    reserveDriverId,
    academyDriverIds,
    carEngineers,
    raceEngineers,
    facilityLevels,
    affinityPct,
    facilityCondPct,
  ] = row;
  const levels = {} as TeamFacilityLevels;
  TEAM_FACILITY_KEYS.forEach((key, i) => {
    levels[key] = facilityLevels[i] ?? 1;
  });
  return {
    short,
    name,
    shortName,
    parodyName,
    parodyShortName,
    base,
    powerUnit,
    puStatus,
    color,
    livery: { primary: livery[0], secondary: livery[1], accent: livery[2] },
    rating,
    atrRank,
    startingBalanceUsd,
    reputation,
    boardConfidence,
    objectiveText,
    driverIds: [driverIds[0], driverIds[1]],
    reserveDriverId,
    academyDriverIds: [...academyDriverIds],
    carEngineerIds: {
      TECHNICAL_DIRECTOR: carEngineers[0],
      HEAD_OF_AERO: carEngineers[1],
      CHIEF_DESIGNER: carEngineers[2],
    },
    raceEngineerIds: { car1EngineerId: raceEngineers[0], car2EngineerId: raceEngineers[1] },
    facilityLevels: levels,
    driverEngineerAffinityPct: [affinityPct[0], affinityPct[1]],
    facilityCondPct,
  };
}

export const TEAMS_DATABASE: readonly TeamDbEntry[] = TEAMS_RAW.map(buildTeam);

/** Cari tim berdasarkan short code (case-insensitive). `undefined` jika tidak dikenal. */
export function findTeamById(short: string | null | undefined): TeamDbEntry | undefined {
  if (!short) return undefined;
  const key = short.trim().toUpperCase();
  return TEAMS_DATABASE.find((t) => t.short === key);
}

/** Lookup aman: fallback ke tim default (MER) bila short code korup/tidak dikenal (save lama termasuk APX). */
export function getTeamById(short: string | null | undefined): TeamDbEntry {
  return findTeamById(short) ?? TEAMS_DATABASE[0];
}

/** Nama tim mode-aware: customNameOverrides (`team:<short>`) → PARODY → REAL. */
export function teamDisplayName(team: TeamDbEntry, overrides?: CustomNameOverrideMap | null): string {
  return resolveDisplayName(team.name, team.parodyName, overrides, `team:${team.short}`);
}

/** Brand pendek tim mode-aware: customNameOverrides (`team_short:<short>`) → PARODY → REAL. */
export function teamShortDisplayName(team: TeamDbEntry, overrides?: CustomNameOverrideMap | null): string {
  return resolveDisplayName(team.shortName, team.parodyShortName, overrides, `team_short:${team.short}`);
}
