import { resolveDisplayName, type CustomNameOverrideMap } from '../config/namingMode';
import type { CarEngineerRole } from './engineersDatabase';

/**
 * F1 2026 Teams Database (TASK-02).
 *
 * 11 konstruktor musim 2026: 10 tim pabrikan asli + Apex GP Racing (tim ke-11
 * yang menjadi tim pemain di karir default / warisan TASK-01).
 * Semua referensi driver / engineer memakai id yang sudah ada di
 * `driversDatabase.ts` dan `engineersDatabase.ts`.
 */
export const TEAM_SHORT_CODES = [
  'APX',
  'FER',
  'MCL',
  'MER',
  'RBR',
  'AST',
  'WIL',
  'ALP',
  'HAA',
  'AUD',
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
  /** Rating mobil 2026 (basis rivalTeamRatings & perfRating blueprint awal). */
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
  // ===== APX — Apex GP Racing (tim ke-11, warisan default TASK-01) =====
  [
    'APX', 'Apex GP Racing', 'APEX GP', 'Apex Grand Prix', 'APEX GP', 'Silverstone, UK',
    'Apex-Honda 26', 'WORKS', '#00d2ff', ['#161c28', '#e10600', '#00d2ff'],
    90, 3, 42_598_313, 74, 55, 'Posisi 3 atau lebih tinggi',
    ['max_verstappen', 'lando_norris'], 'arvid_lindblad', ['freddie_slater', 'kean_nakamura_berta'],
    ['pat_symonds', 'guillaume_dezoteux', 'tim_goss'], ['gianpiero_lambiase', 'will_joseph'],
    [3, 3, 3, 2, 3, 2, 2], [96, 92],
  ],
  // ===== FER — Scuderia Ferrari =====
  [
    'FER', 'Scuderia Ferrari', 'FERRARI', 'Scuderia Ferrini', 'FERRINI', 'Maranello, Italy',
    'Ferrari 067/26', 'WORKS', '#dc0000', ['#b80012', '#141414', '#ffd500'],
    89, 2, 58_000_000, 92, 62, 'Juara Konstruktor (Posisi 1)',
    ['charles_leclerc', 'lewis_hamilton'], 'leonardo_fornaroli', ['brando_badoer', 'gabriel_gomez'],
    ['loic_serra', 'diego_tondi', 'enrico_gualtieri'], ['bryan_bozzi', 'carlo_santi'],
    [5, 4, 5, 4, 4, 4, 5], [90, 86], 92,
  ],
  // ===== MCL — McLaren F1 Team =====
  [
    'MCL', 'McLaren F1 Team', 'MCLAREN', 'Macklaren F1 Team', 'MACKLAREN', 'Woking, UK',
    'Mercedes M17', 'CUSTOMER', '#ff8700', ['#ff7a00', '#141820', '#00b4ff'],
    88, 1, 52_000_000, 90, 64, 'Juara Konstruktor (Posisi 1)',
    ['oscar_piastri', 'gabriel_bortoleto'], 'pato_oward', ['ugo_ugochukwu', 'martinius_stenshorne'],
    ['neil_houldey', 'peter_prodromou', 'rob_marshall'], ['tom_stallard', 'hugh_bird'],
    [5, 5, 4, 4, 5, 4, 4], [88, 84], 93,
  ],
  // ===== MER — Mercedes-AMG =====
  [
    'MER', 'Mercedes-AMG', 'MERCEDES', 'Merzedes-AMG', 'MERZEDES', 'Brackley, UK',
    'Mercedes M17', 'WORKS', '#00d2be', ['#8e99a8', '#0d1117', '#00e6a8'],
    86, 4, 55_000_000, 91, 60, 'Posisi 2 atau lebih tinggi',
    ['george_russell', 'kimi_antonelli'], 'zhou_guanyu', ['oleksandr_bondarev', 'doriane_pin'],
    ['james_allison', 'guillaume_dezoteux', 'john_owen'], ['marcus_dudley', 'peter_bonnington'],
    [5, 4, 5, 4, 4, 4, 4], [88, 84], 92,
  ],
  // ===== RBR — Red Bull Racing =====
  [
    'RBR', 'Red Bull Racing', 'RED BULL', 'Blue Bull Racing', 'BLUE BULL', 'Milton Keynes, UK',
    'RBPT-Ford 26', 'WORKS', '#2b45d4', ['#141e46', '#e10600', '#ffd500'],
    85, 5, 48_000_000, 88, 58, 'Posisi 2 atau lebih tinggi',
    ['yuki_tsunoda', 'liam_lawson'], 'arvid_lindblad', ['noel_leon', 'pepe_marti'],
    ['pierre_wache', 'enrico_balbo', 'paul_monaghan'], ['pierre_hamelin', 'alexandre_iliopoulos'],
    [5, 4, 4, 4, 4, 4, 5], [86, 82], 91,
  ],
  // ===== AST — Aston Martin =====
  [
    'AST', 'Aston Martin', 'ASTON MARTIN', 'Ashton Martin', 'ASHTON MARTIN', 'Silverstone, UK',
    'Honda RA626', 'WORKS', '#006f62', ['#00594f', '#0d1a18', '#cedc00'],
    82, 6, 62_000_000, 84, 55, 'Posisi 4 atau lebih tinggi',
    ['fernando_alonso', 'lance_stroll'], 'felipe_drugovich', ['jak_crawford'],
    ['adrian_newey', 'jarrod_murphy', 'luca_furbatto'], ['andrew_vizard', 'gary_gannon'],
    [4, 4, 4, 4, 4, 3, 5], [84, 80], 90,
  ],
  // ===== WIL — Williams Racing =====
  [
    'WIL', 'Williams Racing', 'WILLIAMS', 'Willows Racing', 'WILLOWS', 'Grove, UK',
    'Mercedes M17', 'CUSTOMER', '#005aff', ['#0038a8', '#091224', '#00a3e0'],
    80, 7, 30_000_000, 72, 52, 'Posisi 6 atau lebih tinggi',
    ['carlos_sainz', 'alexander_albon'], 'zhou_guanyu', [],
    ['pat_fry', 'dave_wheater', 'matt_harman'], ['james_urwin', 'gaetan_jago'],
    [3, 3, 4, 3, 3, 3, 2], [82, 78], 88,
  ],
  // ===== ALP — Alpine F1 Team =====
  [
    'ALP', 'Alpine F1 Team', 'ALPINE', 'Alpina F1 Team', 'ALPINA', 'Enstone, UK',
    'Mercedes M17', 'CUSTOMER', '#ff4da6', ['#1d4ed8', '#111827', '#ff4da6'],
    78, 8, 28_000_000, 70, 50, 'Posisi 6 atau lebih tinggi',
    ['pierre_gasly', 'jack_doohan'], 'franco_colapinto', ['gabriele_mini', 'theophile_nael'],
    ['david_sanchez', 'jason_somerville', 'simon_virrill'], ['josh_peckett', 'stuart_barlow'],
    [3, 3, 3, 3, 3, 2, 2], [80, 76], 87,
  ],
  // ===== HAA — Haas F1 Team =====
  [
    'HAA', 'Haas F1 Team', 'HAAS', 'Haase F1 Team', 'HAASE', 'Kannapolis, USA',
    'Ferrari 067/26', 'CUSTOMER', '#e2e8f0', ['#f1f5f9', '#111318', '#e10600'],
    77, 9, 24_000_000, 62, 48, 'Posisi 7 atau lebih tinggi',
    ['esteban_ocon', 'oliver_bearman'], 'ryo_hirakawa', [],
    ['andrea_de_zordo', 'davide_paganelli', 'tom_coupland'], ['laura_muller', 'ronan_ohare'],
    [2, 3, 2, 3, 3, 2, 2], [78, 74], 85,
  ],
  // ===== AUD — Audi F1 Factory =====
  [
    'AUD', 'Audi F1 Factory', 'AUDI', 'Auda F1 Factory', 'AUDA', 'Hinwil, Switzerland',
    'Audi V6 Hybrid', 'WORKS', '#ef4444', ['#cbd5e1', '#18181b', '#ef4444'],
    76, 10, 46_000_000, 68, 52, 'Posisi 8 atau lebih tinggi',
    ['nico_hulkenberg', 'valtteri_bottas'], 'zhou_guanyu', ['emma_felbermayr'],
    ['mattia_binotto', 'alessandro_cinelli', 'eric_gandelin'], ['steven_petrik', 'jose_manuel_lopez'],
    [3, 3, 3, 2, 3, 3, 2], [78, 74], 88,
  ],
  // ===== CAD — Cadillac F1 Team =====
  [
    'CAD', 'Cadillac F1 Team', 'CADILLAC', 'Cadallac F1 Team', 'CADALLAC', 'Charlotte, USA',
    'Ferrari 067/26', 'CUSTOMER', '#facc15', ['#18181b', '#0f172a', '#facc15'],
    74, 11, 34_000_000, 58, 46, 'Posisi 9 atau lebih tinggi (poin reguler)',
    ['sergio_perez', 'isack_hadjar'], 'zhou_guanyu', [],
    ['nick_chester', 'eric_blandin', 'craig_skinner'], ['john_howard', 'carlo_pasetti'],
    [2, 2, 2, 2, 2, 2, 2], [76, 72], 84,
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

/** Lookup aman: fallback ke Apex GP Racing bila short code korup/tidak dikenal (save lama). */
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
