import { DRIVERS_DATABASE, getDriverDbById } from '../data/driversDatabase';
import { getFiaGpPointsScale, isFiaClassified } from '../config/regulations';
import { SPRINT_POINTS } from '../config/calendar2026';

export interface DriverRoundResult {
  round: number;
  teamShort: string;
  gridPos: number;
  finishPos: number;
  classified: boolean;
  dnf: boolean;
  dsq: boolean;
  fastestLap: boolean;
  points: number;
  sprintPos?: number;
  sprintPoints?: number;
}

export interface DriverSeasonRecord {
  driverId: string;
  teamShort: string;
  teams: string[];
  points: number;
  wins: number;
  podiums: number;
  poles: number;
  fastestLaps: number;
  dnfs: number;
  starts: number;
  bestFinish: number;
  /** Position (1..24) -> number of finishes, used for FIA Art. 7.2 Countback tie-breaker. */
  finishCounts: Record<number, number>;
  rounds: DriverRoundResult[];
}

export interface TeamSeasonRecord {
  teamShort: string;
  points: number;
  wins: number;
  podiums: number;
  poles: number;
  fastestLaps: number;
  fastestPitStops: number;
  /** DHL Fastest Pit Stop Championship points (25-18-15-...). */
  pitStopPoints: number;
  /** Position (1..24) -> number of finishes across team's cars (FIA Art. 7.2 Countback). */
  finishCounts: Record<number, number>;
}

export interface TeammateH2H {
  idA: string;
  idB: string;
  teamShort: string;
  qualiA: number;
  qualiB: number;
  raceA: number;
  raceB: number;
}

export interface DriverCareerSeasonEntry {
  season: number;
  series: 'F1' | 'F2' | 'F3' | 'F4' | 'F1_ACADEMY';
  team: string;
  position: number;
  points: number;
  wins: number;
  podiums: number;
  poles: number;
  champion?: boolean;
}

export interface DriverAllTimeStats {
  starts: number;
  wins: number;
  podiums: number;
  poles: number;
  fastestLaps: number;
  points: number;
  dnfs: number;
  bestFinish: number;
  wdcTitles: number;
  trophies: string[];
  seasons: DriverCareerSeasonEntry[];
}

export interface ChampionshipBookState {
  seasonYear: number;
  drivers: Record<string, DriverSeasonRecord>;
  teams: Record<string, TeamSeasonRecord>;
  h2h: Record<string, TeammateH2H>;
  career: Record<string, DriverAllTimeStats>;
}

export interface RaceEntryInput {
  carId: number;
  driverId: string;
  teamShort: string;
  gridPosition: number;
  finishPosition: number;
  lapsCompleted: number;
  dnf: boolean;
  dsq: boolean;
  fastestLap: boolean;
}

export interface RacePointsAwarded {
  byCarId: Record<number, number>;
  byDriverId: Record<string, number>;
  byTeam: Record<string, number>;
  classifiedByCarId: Record<number, boolean>;
  distanceRatio: number;
  isPartialPoints: boolean;
}

/**
 * Seeded real-world pre-2026 F1 & Feeder honours / career baseline so Driver Profiles
 * show authentic career history from Day 1, and every new GP & season appends automatically.
 */
const REAL_CAREER_SEEDS: Record<string, Partial<DriverAllTimeStats>> = {
  max_verstappen: {
    starts: 233, wins: 65, podiums: 117, poles: 42, fastestLaps: 35, points: 3150, dnfs: 33, bestFinish: 1, wdcTitles: 4,
    trophies: ['2021 F1 World Champion', '2022 F1 World Champion', '2023 F1 World Champion', '2024 F1 World Champion'],
    seasons: [
      { season: 2022, series: 'F1', team: 'RBR', position: 1, points: 454, wins: 15, podiums: 17, poles: 7, champion: true },
      { season: 2023, series: 'F1', team: 'RBR', position: 1, points: 575, wins: 19, podiums: 21, poles: 12, champion: true },
      { season: 2024, series: 'F1', team: 'RBR', position: 1, points: 437, wins: 9, podiums: 14, poles: 8, champion: true },
      { season: 2025, series: 'F1', team: 'RBR', position: 2, points: 365, wins: 4, podiums: 12, poles: 5 },
    ],
  },
  lewis_hamilton: {
    starts: 380, wins: 105, podiums: 204, poles: 104, fastestLaps: 67, points: 4980, dnfs: 33, bestFinish: 1, wdcTitles: 7,
    trophies: ['2008 F1 World Champion', '2014 F1 World Champion', '2015 F1 World Champion', '2017 F1 World Champion', '2018 F1 World Champion', '2019 F1 World Champion', '2020 F1 World Champion', '2006 GP2 Champion'],
    seasons: [
      { season: 2023, series: 'F1', team: 'MER', position: 3, points: 234, wins: 0, podiums: 6, poles: 1 },
      { season: 2024, series: 'F1', team: 'MER', position: 7, points: 223, wins: 2, podiums: 5, poles: 0 },
      { season: 2025, series: 'F1', team: 'FER', position: 5, points: 258, wins: 1, podiums: 5, poles: 1 },
    ],
  },
  fernando_alonso: {
    starts: 425, wins: 32, podiums: 106, poles: 22, fastestLaps: 26, points: 2375, dnfs: 81, bestFinish: 1, wdcTitles: 2,
    trophies: ['2005 F1 World Champion', '2006 F1 World Champion'],
    seasons: [
      { season: 2023, series: 'F1', team: 'AST', position: 4, points: 206, wins: 0, podiums: 8, poles: 0 },
      { season: 2024, series: 'F1', team: 'AST', position: 9, points: 70, wins: 0, podiums: 0, poles: 0 },
      { season: 2025, series: 'F1', team: 'AST', position: 10, points: 54, wins: 0, podiums: 0, poles: 0 },
    ],
  },
  lando_norris: {
    starts: 152, wins: 10, podiums: 39, poles: 14, fastestLaps: 16, points: 1345, dnfs: 13, bestFinish: 1, wdcTitles: 1,
    trophies: ['2025 F1 World Champion', '2017 FIA F3 European Champion'],
    seasons: [
      { season: 2023, series: 'F1', team: 'MCL', position: 6, points: 205, wins: 0, podiums: 7, poles: 0 },
      { season: 2024, series: 'F1', team: 'MCL', position: 2, points: 374, wins: 4, podiums: 13, poles: 8 },
      { season: 2025, series: 'F1', team: 'MCL', position: 1, points: 412, wins: 6, podiums: 16, poles: 6, champion: true },
    ],
  },
  charles_leclerc: {
    starts: 171, wins: 9, podiums: 48, poles: 27, fastestLaps: 11, points: 1630, dnfs: 22, bestFinish: 1, wdcTitles: 0,
    trophies: ['2017 FIA F2 Champion', '2016 GP3 Champion'],
    seasons: [
      { season: 2023, series: 'F1', team: 'FER', position: 5, points: 206, wins: 0, podiums: 6, poles: 5 },
      { season: 2024, series: 'F1', team: 'FER', position: 3, points: 356, wins: 3, podiums: 13, poles: 3 },
      { season: 2025, series: 'F1', team: 'FER', position: 4, points: 292, wins: 1, podiums: 8, poles: 2 },
    ],
  },
  oscar_piastri: {
    starts: 70, wins: 8, podiums: 23, poles: 5, fastestLaps: 6, points: 732, dnfs: 3, bestFinish: 1, wdcTitles: 0,
    trophies: ['2021 FIA F2 Champion', '2020 FIA F3 Champion'],
    seasons: [
      { season: 2023, series: 'F1', team: 'MCL', position: 9, points: 97, wins: 0, podiums: 2, poles: 0 },
      { season: 2024, series: 'F1', team: 'MCL', position: 4, points: 292, wins: 2, podiums: 8, poles: 0 },
      { season: 2025, series: 'F1', team: 'MCL', position: 3, points: 343, wins: 6, podiums: 13, poles: 5 },
    ],
  },
  george_russell: {
    starts: 152, wins: 5, podiums: 22, poles: 7, fastestLaps: 10, points: 960, dnfs: 18, bestFinish: 1, wdcTitles: 0,
    trophies: ['2018 FIA F2 Champion', '2017 GP3 Champion'],
    seasons: [
      { season: 2024, series: 'F1', team: 'MER', position: 6, points: 245, wins: 2, podiums: 4, poles: 4 },
      { season: 2025, series: 'F1', team: 'MER', position: 6, points: 246, wins: 2, podiums: 7, poles: 2 },
    ],
  },
  carlos_sainz: {
    starts: 230, wins: 4, podiums: 28, poles: 6, fastestLaps: 4, points: 1330, dnfs: 36, bestFinish: 1, wdcTitles: 0,
    trophies: ['2014 Formula Renault 3.5 Champion'],
    seasons: [
      { season: 2024, series: 'F1', team: 'FER', position: 5, points: 290, wins: 2, podiums: 9, poles: 1 },
      { season: 2025, series: 'F1', team: 'WIL', position: 9, points: 64, wins: 0, podiums: 1, poles: 0 },
    ],
  },
  kimi_antonelli: {
    starts: 24, wins: 0, podiums: 2, poles: 0, fastestLaps: 1, points: 118, dnfs: 3, bestFinish: 3, wdcTitles: 0,
    trophies: ['2023 FRECA Champion', '2022 Italian F4 Champion'],
    seasons: [
      { season: 2024, series: 'F2', team: 'Prema', position: 6, points: 113, wins: 2, podiums: 3, poles: 0 },
      { season: 2025, series: 'F1', team: 'MER', position: 7, points: 118, wins: 0, podiums: 2, poles: 0 },
    ],
  },
  gabriel_bortoleto: {
    starts: 24, wins: 0, podiums: 0, poles: 0, fastestLaps: 0, points: 22, dnfs: 3, bestFinish: 6, wdcTitles: 0,
    trophies: ['2024 FIA F2 Champion', '2023 FIA F3 Champion'],
    seasons: [
      { season: 2023, series: 'F3', team: 'Trident', position: 1, points: 164, wins: 2, podiums: 6, poles: 1, champion: true },
      { season: 2024, series: 'F2', team: 'Invicta', position: 1, points: 214, wins: 2, podiums: 8, poles: 2, champion: true },
      { season: 2025, series: 'F1', team: 'AUD', position: 14, points: 22, wins: 0, podiums: 0, poles: 0 },
    ],
  },
  oliver_bearman: {
    starts: 27, wins: 0, podiums: 0, poles: 0, fastestLaps: 0, points: 36, dnfs: 3, bestFinish: 6, wdcTitles: 0,
    trophies: ['2021 Italian F4 Champion', '2021 ADAC F4 Champion'],
    seasons: [
      { season: 2024, series: 'F2', team: 'Prema', position: 12, points: 75, wins: 3, podiums: 3, poles: 0 },
      { season: 2025, series: 'F1', team: 'HAA', position: 13, points: 29, wins: 0, podiums: 0, poles: 0 },
    ],
  },
  isack_hadjar: {
    starts: 24, wins: 0, podiums: 1, poles: 0, fastestLaps: 0, points: 45, dnfs: 4, bestFinish: 3, wdcTitles: 0,
    trophies: ['2024 FIA F2 Runner-Up'],
    seasons: [
      { season: 2024, series: 'F2', team: 'Campos', position: 2, points: 192, wins: 4, podiums: 8, poles: 1 },
      { season: 2025, series: 'F1', team: 'RBR', position: 11, points: 45, wins: 0, podiums: 1, poles: 0 },
    ],
  },
  alexander_albon: {
    starts: 128, wins: 0, podiums: 2, poles: 0, fastestLaps: 1, points: 312, dnfs: 22, bestFinish: 3, wdcTitles: 0,
    trophies: ['2018 FIA F2 3rd Place'],
    seasons: [{ season: 2025, series: 'F1', team: 'WIL', position: 8, points: 72, wins: 0, podiums: 0, poles: 0 }],
  },
  pierre_gasly: {
    starts: 177, wins: 1, podiums: 5, poles: 0, fastestLaps: 3, points: 468, dnfs: 25, bestFinish: 1, wdcTitles: 0,
    trophies: ['2016 GP2 Champion'],
    seasons: [{ season: 2025, series: 'F1', team: 'ALP', position: 12, points: 32, wins: 0, podiums: 0, poles: 0 }],
  },
  esteban_ocon: {
    starts: 180, wins: 1, podiums: 4, poles: 0, fastestLaps: 1, points: 478, dnfs: 27, bestFinish: 1, wdcTitles: 0,
    trophies: ['2015 GP3 Champion', '2014 FIA F3 European Champion'],
    seasons: [{ season: 2025, series: 'F1', team: 'HAA', position: 15, points: 24, wins: 0, podiums: 0, poles: 0 }],
  },
  sergio_perez: {
    starts: 281, wins: 6, podiums: 39, poles: 3, fastestLaps: 12, points: 1638, dnfs: 36, bestFinish: 1, wdcTitles: 0,
    trophies: ['2023 F1 Vice-Champion'],
    seasons: [{ season: 2024, series: 'F1', team: 'RBR', position: 8, points: 152, wins: 0, podiums: 4, poles: 0 }],
  },
  valtteri_bottas: {
    starts: 246, wins: 10, podiums: 67, poles: 20, fastestLaps: 19, points: 1797, dnfs: 26, bestFinish: 1, wdcTitles: 0,
    trophies: ['2019 F1 Vice-Champion', '2020 F1 Vice-Champion', '2011 GP3 Champion'],
    seasons: [{ season: 2024, series: 'F1', team: 'AUD', position: 22, points: 0, wins: 0, podiums: 0, poles: 0 }],
  },
  nico_hulkenberg: {
    starts: 251, wins: 0, podiums: 1, poles: 1, fastestLaps: 2, points: 618, dnfs: 42, bestFinish: 3, wdcTitles: 0,
    trophies: ['2009 GP2 Champion', '2015 Le Mans 24h Winner'],
    seasons: [{ season: 2025, series: 'F1', team: 'AUD', position: 10, points: 47, wins: 0, podiums: 1, poles: 0 }],
  },
  yuki_tsunoda: {
    starts: 111, wins: 0, podiums: 0, poles: 0, fastestLaps: 1, points: 128, dnfs: 19, bestFinish: 4, wdcTitles: 0,
    trophies: ['2020 FIA F2 3rd Place'],
    seasons: [{ season: 2025, series: 'F1', team: 'RBR', position: 12, points: 36, wins: 0, podiums: 0, poles: 0 }],
  },
  liam_lawson: {
    starts: 35, wins: 0, podiums: 0, poles: 0, fastestLaps: 0, points: 34, dnfs: 5, bestFinish: 6, wdcTitles: 0,
    trophies: ['2023 Super Formula Runner-Up'],
    seasons: [{ season: 2025, series: 'F1', team: 'RBR', position: 16, points: 28, wins: 0, podiums: 0, poles: 0 }],
  },
  lance_stroll: {
    starts: 190, wins: 0, podiums: 3, poles: 1, fastestLaps: 0, points: 316, dnfs: 34, bestFinish: 3, wdcTitles: 0,
    trophies: ['2016 FIA F3 European Champion'],
    seasons: [{ season: 2025, series: 'F1', team: 'AST', position: 17, points: 24, wins: 0, podiums: 0, poles: 0 }],
  },
  jack_doohan: {
    starts: 25, wins: 0, podiums: 0, poles: 0, fastestLaps: 0, points: 12, dnfs: 4, bestFinish: 8, wdcTitles: 0,
    trophies: ['2023 FIA F2 3rd Place'],
    seasons: [{ season: 2025, series: 'F1', team: 'ALP', position: 18, points: 12, wins: 0, podiums: 0, poles: 0 }],
  },
  leonardo_fornaroli: {
    starts: 0, wins: 0, podiums: 0, poles: 0, fastestLaps: 0, points: 0, dnfs: 0, bestFinish: 99, wdcTitles: 0,
    trophies: ['2025 FIA F2 Champion', '2024 FIA F3 Champion'],
    seasons: [
      { season: 2024, series: 'F3', team: 'Trident', position: 1, points: 153, wins: 0, podiums: 7, poles: 2, champion: true },
      { season: 2025, series: 'F2', team: 'Invicta', position: 1, points: 211, wins: 4, podiums: 9, poles: 3, champion: true },
    ],
  },
  rafael_camara: {
    starts: 0, wins: 0, podiums: 0, poles: 0, fastestLaps: 0, points: 0, dnfs: 0, bestFinish: 99, wdcTitles: 0,
    trophies: ['2025 FIA F3 Champion', '2024 FRECA Champion'],
    seasons: [
      { season: 2025, series: 'F3', team: 'Trident', position: 1, points: 166, wins: 4, podiums: 6, poles: 5, champion: true },
    ],
  },
  felipe_drugovich: {
    starts: 0, wins: 0, podiums: 0, poles: 0, fastestLaps: 0, points: 0, dnfs: 0, bestFinish: 99, wdcTitles: 0,
    trophies: ['2022 FIA F2 Champion'],
    seasons: [
      { season: 2022, series: 'F2', team: 'MP Motorsport', position: 1, points: 265, wins: 5, podiums: 11, poles: 4, champion: true },
    ],
  },
  doriane_pin: {
    starts: 0, wins: 0, podiums: 0, poles: 0, fastestLaps: 0, points: 0, dnfs: 0, bestFinish: 99, wdcTitles: 0,
    trophies: ['2025 F1 Academy Champion'],
    seasons: [
      { season: 2025, series: 'F1_ACADEMY', team: 'Prema', position: 1, points: 224, wins: 6, podiums: 11, poles: 5, champion: true },
    ],
  },
  freddie_slater: {
    starts: 0, wins: 0, podiums: 0, poles: 0, fastestLaps: 0, points: 0, dnfs: 0, bestFinish: 99, wdcTitles: 0,
    trophies: ['2024 Italian F4 Champion (Record 15 Wins)'],
    seasons: [
      { season: 2024, series: 'F4', team: 'Prema', position: 1, points: 383, wins: 15, podiums: 16, poles: 11, champion: true },
    ],
  },
  kean_nakamura_berta: {
    starts: 0, wins: 0, podiums: 0, poles: 0, fastestLaps: 0, points: 0, dnfs: 0, bestFinish: 99, wdcTitles: 0,
    trophies: ['2025 Italian F4 Champion'],
    seasons: [
      { season: 2025, series: 'F4', team: 'Prema', position: 1, points: 312, wins: 8, podiums: 13, poles: 6, champion: true },
    ],
  },
};

export function createDefaultAllTimeStats(driverId: string): DriverAllTimeStats {
  const seed = REAL_CAREER_SEEDS[driverId];
  return {
    starts: seed?.starts ?? 0,
    wins: seed?.wins ?? 0,
    podiums: seed?.podiums ?? 0,
    poles: seed?.poles ?? 0,
    fastestLaps: seed?.fastestLaps ?? 0,
    points: seed?.points ?? 0,
    dnfs: seed?.dnfs ?? 0,
    bestFinish: seed?.bestFinish ?? 99,
    wdcTitles: seed?.wdcTitles ?? 0,
    trophies: seed?.trophies ? [...seed.trophies] : [],
    seasons: seed?.seasons ? seed.seasons.map((s) => ({ ...s })) : [],
  };
}

export function createDefaultChampionshipBook(seasonYear = 2026): ChampionshipBookState {
  return {
    seasonYear,
    drivers: {},
    teams: {},
    h2h: {},
    career: {},
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function sanitizeFinishCounts(raw: unknown): Record<number, number> {
  const out: Record<number, number> = {};
  if (!isRecord(raw)) return out;
  for (const [key, value] of Object.entries(raw)) {
    const pos = Number(key);
    if (Number.isInteger(pos) && pos >= 1 && typeof value === 'number' && Number.isFinite(value) && value >= 0) {
      out[pos] = value;
    }
  }
  return out;
}

function sanitizeDriverRound(raw: unknown): DriverRoundResult | null {
  if (!isRecord(raw)) return null;
  const round = finiteOr(raw.round, NaN);
  const gridPos = finiteOr(raw.gridPos, NaN);
  const finishPos = finiteOr(raw.finishPos, NaN);
  if (!Number.isFinite(round) || !Number.isFinite(gridPos) || !Number.isFinite(finishPos)) return null;
  const clean: DriverRoundResult = {
    round,
    teamShort: typeof raw.teamShort === 'string' ? raw.teamShort : '',
    gridPos,
    finishPos,
    classified: raw.classified === true,
    dnf: raw.dnf === true,
    dsq: raw.dsq === true,
    fastestLap: raw.fastestLap === true,
    points: finiteOr(raw.points, 0),
  };
  const sprintPos = finiteOr(raw.sprintPos, NaN);
  const sprintPoints = finiteOr(raw.sprintPoints, NaN);
  if (Number.isFinite(sprintPos)) clean.sprintPos = sprintPos;
  if (Number.isFinite(sprintPoints)) clean.sprintPoints = sprintPoints;
  return clean;
}

function sanitizeDriverSeasonRecord(driverId: string, raw: unknown): DriverSeasonRecord | null {
  if (!isRecord(raw)) return null;
  const teamShort = typeof raw.teamShort === 'string' ? raw.teamShort : '';
  const teams = Array.isArray(raw.teams)
    ? raw.teams.filter((t): t is string => typeof t === 'string')
    : (teamShort ? [teamShort] : []);
  if (teamShort && !teams.includes(teamShort)) teams.push(teamShort);
  return {
    driverId: typeof raw.driverId === 'string' && raw.driverId ? raw.driverId : driverId,
    teamShort,
    teams,
    points: finiteOr(raw.points, 0),
    wins: finiteOr(raw.wins, 0),
    podiums: finiteOr(raw.podiums, 0),
    poles: finiteOr(raw.poles, 0),
    fastestLaps: finiteOr(raw.fastestLaps, 0),
    dnfs: finiteOr(raw.dnfs, 0),
    starts: finiteOr(raw.starts, 0),
    bestFinish: finiteOr(raw.bestFinish, 99),
    finishCounts: sanitizeFinishCounts(raw.finishCounts),
    rounds: Array.isArray(raw.rounds)
      ? raw.rounds.map(sanitizeDriverRound).filter((r): r is DriverRoundResult => r !== null)
      : [],
  };
}

function sanitizeTeamSeasonRecord(teamShort: string, raw: unknown): TeamSeasonRecord | null {
  if (!isRecord(raw)) return null;
  return {
    teamShort: typeof raw.teamShort === 'string' && raw.teamShort ? raw.teamShort : teamShort,
    points: finiteOr(raw.points, 0),
    wins: finiteOr(raw.wins, 0),
    podiums: finiteOr(raw.podiums, 0),
    poles: finiteOr(raw.poles, 0),
    fastestLaps: finiteOr(raw.fastestLaps, 0),
    fastestPitStops: finiteOr(raw.fastestPitStops, 0),
    pitStopPoints: finiteOr(raw.pitStopPoints, 0),
    finishCounts: sanitizeFinishCounts(raw.finishCounts),
  };
}

function sanitizeH2H(raw: unknown, key: string): TeammateH2H | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.idA !== 'string' || !raw.idA || typeof raw.idB !== 'string' || !raw.idB) return null;
  const keyTeam = key.split(':')[0] ?? '';
  return {
    idA: raw.idA,
    idB: raw.idB,
    teamShort: typeof raw.teamShort === 'string' ? raw.teamShort : keyTeam,
    qualiA: finiteOr(raw.qualiA, 0),
    qualiB: finiteOr(raw.qualiB, 0),
    raceA: finiteOr(raw.raceA, 0),
    raceB: finiteOr(raw.raceB, 0),
  };
}

function sanitizeCareerSeasonEntry(raw: unknown): DriverCareerSeasonEntry | null {
  if (!isRecord(raw)) return null;
  const seriesRaw = raw.series;
  const series: DriverCareerSeasonEntry['series'] =
    seriesRaw === 'F1' || seriesRaw === 'F2' || seriesRaw === 'F3' || seriesRaw === 'F4' || seriesRaw === 'F1_ACADEMY'
      ? seriesRaw
      : 'F1';
  const entry: DriverCareerSeasonEntry = {
    season: finiteOr(raw.season, 0),
    series,
    team: typeof raw.team === 'string' ? raw.team : '',
    position: finiteOr(raw.position, 0),
    points: finiteOr(raw.points, 0),
    wins: finiteOr(raw.wins, 0),
    podiums: finiteOr(raw.podiums, 0),
    poles: finiteOr(raw.poles, 0),
  };
  if (typeof raw.champion === 'boolean') entry.champion = raw.champion;
  else if ('champion' in raw) entry.champion = undefined;
  return entry;
}

function sanitizeAllTimeStats(driverId: string, raw: unknown): DriverAllTimeStats {
  const base = createDefaultAllTimeStats(driverId);
  if (!isRecord(raw)) return base;
  return {
    starts: finiteOr(raw.starts, base.starts),
    wins: finiteOr(raw.wins, base.wins),
    podiums: finiteOr(raw.podiums, base.podiums),
    poles: finiteOr(raw.poles, base.poles),
    fastestLaps: finiteOr(raw.fastestLaps, base.fastestLaps),
    points: finiteOr(raw.points, base.points),
    dnfs: finiteOr(raw.dnfs, base.dnfs),
    bestFinish: finiteOr(raw.bestFinish, base.bestFinish),
    wdcTitles: finiteOr(raw.wdcTitles, base.wdcTitles),
    trophies: Array.isArray(raw.trophies)
      ? raw.trophies.filter((t): t is string => typeof t === 'string')
      : base.trophies,
    seasons: Array.isArray(raw.seasons)
      ? raw.seasons.map(sanitizeCareerSeasonEntry).filter((s): s is DriverCareerSeasonEntry => s !== null)
      : base.seasons,
  };
}

export function normalizeChampionshipBook(
  raw: Partial<ChampionshipBookState> | undefined | null,
  seasonYear = 2026,
): ChampionshipBookState {
  if (!isRecord(raw)) return createDefaultChampionshipBook(seasonYear);
  const book = createDefaultChampionshipBook(
    typeof raw.seasonYear === 'number' && Number.isFinite(raw.seasonYear) ? raw.seasonYear : seasonYear,
  );
  if (isRecord(raw.drivers)) {
    for (const [id, rec] of Object.entries(raw.drivers)) {
      const clean = sanitizeDriverSeasonRecord(id, rec);
      if (clean) book.drivers[id] = clean;
    }
  }
  if (isRecord(raw.teams)) {
    for (const [id, rec] of Object.entries(raw.teams)) {
      const clean = sanitizeTeamSeasonRecord(id, rec);
      if (clean) book.teams[id] = clean;
    }
  }
  if (isRecord(raw.h2h)) {
    for (const [key, rec] of Object.entries(raw.h2h)) {
      const clean = sanitizeH2H(rec, key);
      if (clean) book.h2h[key] = clean;
    }
  }
  if (isRecord(raw.career)) {
    for (const [id, rec] of Object.entries(raw.career)) {
      if (!isRecord(rec)) continue;
      book.career[id] = sanitizeAllTimeStats(id, rec);
    }
  }
  return book;
}

export function getDriverAllTimeStats(book: ChampionshipBookState, driverId: string): DriverAllTimeStats {
  if (!isRecord(book.career)) book.career = {};
  const clean = sanitizeAllTimeStats(driverId, book.career[driverId]);
  book.career[driverId] = clean;
  return clean;
}

export function ensureDriverSeasonRecord(
  book: ChampionshipBookState,
  driverId: string,
  teamShort: string,
): DriverSeasonRecord {
  if (!isRecord(book.drivers)) book.drivers = {};
  let rec = sanitizeDriverSeasonRecord(driverId, book.drivers[driverId]);
  if (!rec) {
    rec = {
      driverId,
      teamShort,
      teams: teamShort ? [teamShort] : [],
      points: 0,
      wins: 0,
      podiums: 0,
      poles: 0,
      fastestLaps: 0,
      dnfs: 0,
      starts: 0,
      bestFinish: 99,
      finishCounts: {},
      rounds: [],
    };
  } else if (teamShort) {
    rec.teamShort = teamShort;
    if (!rec.teams.includes(teamShort)) rec.teams.push(teamShort);
  }
  book.drivers[driverId] = rec;
  return rec;
}

export function ensureTeamSeasonRecord(book: ChampionshipBookState, teamShort: string): TeamSeasonRecord {
  if (!isRecord(book.teams)) book.teams = {};
  const rec = sanitizeTeamSeasonRecord(teamShort, book.teams[teamShort]) ?? {
    teamShort,
    points: 0,
    wins: 0,
    podiums: 0,
    poles: 0,
    fastestLaps: 0,
    fastestPitStops: 0,
    pitStopPoints: 0,
    finishCounts: {},
  };
  book.teams[teamShort] = rec;
  return rec;
}

/**
 * FIA Sporting Regulations Art. 7.2 Countback Tie-Breaker:
 * Higher points wins; ties broken by most P1s, then P2s, P3s, ... down to P24.
 * Returns negative if A ranks ahead of B, positive if B ranks ahead of A, 0 if identical.
 */
export function compareFiaCountback(
  ptsA: number,
  countsA: Record<number, number> | undefined,
  ptsB: number,
  countsB: Record<number, number> | undefined,
): number {
  if (ptsB !== ptsA) return ptsB - ptsA;
  for (let pos = 1; pos <= 24; pos++) {
    const diff = (countsB?.[pos] ?? 0) - (countsA?.[pos] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * Records a Grand Prix result into the Championship Book following official FIA 2026 rules:
 * - No Fastest Lap +1 bonus point (tracked as DHL Fastest Lap Award stat only).
 * - Art. 6.4: DNF cars with ≥ 90% of winner's laps are classified & eligible for points.
 * - Art. 6.5: Partial points scale if race ended early (< 75% scheduled distance).
 * - Art. 7.2: Records finishCounts for WDC & WCC Countback.
 * - Updates Teammate Quali & Race Head-to-Head + All-Time Driver Career stats.
 */
export function recordGpToChampionshipBook(
  book: ChampionshipBookState,
  round: number,
  entries: RaceEntryInput[],
  scheduledLaps: number,
  fastestPitTeam: string | null = null,
): RacePointsAwarded {
  const winnerLaps = entries.reduce(
    (max, e) => (!e.dsq && e.lapsCompleted > max ? e.lapsCompleted : max),
    0,
  );
  const effectiveWinnerLaps = winnerLaps > 0 ? winnerLaps : scheduledLaps;
  const scale = getFiaGpPointsScale(effectiveWinnerLaps, scheduledLaps);
  const distanceRatio = scheduledLaps > 0 ? Math.min(1, effectiveWinnerLaps / scheduledLaps) : 1;

  const byCarId: Record<number, number> = {};
  const byDriverId: Record<string, number> = {};
  const byTeam: Record<string, number> = {};
  const classifiedByCarId: Record<number, boolean> = {};

  // Classify and award points strictly in finishing order (DSQ excluded; classified DNF ≥90% eligible)
  let classifiedRank = 0;
  for (const e of entries) {
    const classified = isFiaClassified(e.lapsCompleted, effectiveWinnerLaps, e.dnf, e.dsq);
    classifiedByCarId[e.carId] = classified;
    const rankPos = classified ? ++classifiedRank : e.finishPosition;
    const pts = classified ? (scale[rankPos - 1] ?? 0) : 0;

    byCarId[e.carId] = pts;
    if (e.driverId) byDriverId[e.driverId] = (byDriverId[e.driverId] ?? 0) + pts;
    byTeam[e.teamShort] = (byTeam[e.teamShort] ?? 0) + pts;

    const teamRec = ensureTeamSeasonRecord(book, e.teamShort);
    teamRec.points += pts;
    if (!e.dsq && e.gridPosition === 1) teamRec.poles += 1;
    if (!e.dsq && e.fastestLap) teamRec.fastestLaps += 1;
    if (classified) {
      teamRec.finishCounts[rankPos] = (teamRec.finishCounts[rankPos] ?? 0) + 1;
      if (rankPos === 1) teamRec.wins += 1;
      if (rankPos <= 3) teamRec.podiums += 1;
    }

    if (!e.driverId) continue;
    const drvRec = ensureDriverSeasonRecord(book, e.driverId, e.teamShort);
    const allTime = getDriverAllTimeStats(book, e.driverId);

    drvRec.starts += 1;
    allTime.starts += 1;
    drvRec.points += pts;
    allTime.points += pts;

    if (!e.dsq && e.gridPosition === 1) {
      drvRec.poles += 1;
      allTime.poles += 1;
    }
    if (!e.dsq && e.fastestLap) {
      drvRec.fastestLaps += 1;
      allTime.fastestLaps += 1;
    }
    if (e.dnf || e.dsq) {
      drvRec.dnfs += 1;
      allTime.dnfs += 1;
    }
    if (classified) {
      drvRec.finishCounts[rankPos] = (drvRec.finishCounts[rankPos] ?? 0) + 1;
      if (rankPos < drvRec.bestFinish) drvRec.bestFinish = rankPos;
      if (rankPos < allTime.bestFinish) allTime.bestFinish = rankPos;
      if (rankPos === 1) {
        drvRec.wins += 1;
        allTime.wins += 1;
      }
      if (rankPos <= 3) {
        drvRec.podiums += 1;
        allTime.podiums += 1;
      }
    }

    // Update or push round result (merge if Sprint already logged for this round)
    const existing = drvRec.rounds.find((r) => r.round === round);
    if (existing) {
      existing.teamShort = e.teamShort;
      existing.gridPos = e.gridPosition;
      existing.finishPos = rankPos;
      existing.classified = classified;
      existing.dnf = e.dnf;
      existing.dsq = e.dsq;
      existing.fastestLap = !e.dsq && e.fastestLap;
      existing.points = pts;
    } else {
      drvRec.rounds.push({
        round,
        teamShort: e.teamShort,
        gridPos: e.gridPosition,
        finishPos: rankPos,
        classified,
        dnf: e.dnf,
        dsq: e.dsq,
        fastestLap: !e.dsq && e.fastestLap,
        points: pts,
      });
    }
  }

  // DHL Fastest Pit Stop Award (winner gets +25 DHL pit stop championship points & count)
  if (fastestPitTeam) {
    const pitTeam = ensureTeamSeasonRecord(book, fastestPitTeam);
    pitTeam.fastestPitStops += 1;
    pitTeam.pitStopPoints += 25;
  }

  // Teammate Head-to-Head (Quali & Race)
  if (!isRecord(book.h2h)) book.h2h = {};
  const byTeamEntries = new Map<string, RaceEntryInput[]>();
  for (const e of entries) {
    if (!e.driverId) continue;
    const arr = byTeamEntries.get(e.teamShort) ?? [];
    arr.push(e);
    byTeamEntries.set(e.teamShort, arr);
  }
  for (const [teamShort, pair] of byTeamEntries) {
    if (pair.length < 2) continue;
    const [first, second] = pair[0].driverId < pair[1].driverId ? [pair[0], pair[1]] : [pair[1], pair[0]];
    const key = `${teamShort}:${first.driverId}::${second.driverId}`;
    const stored = book.h2h[key];
    const h: TeammateH2H = sanitizeH2H(stored, key) ?? {
      idA: first.driverId,
      idB: second.driverId,
      teamShort,
      qualiA: 0,
      qualiB: 0,
      raceA: 0,
      raceB: 0,
    };
    if (first.gridPosition > 0 && second.gridPosition > 0 && first.gridPosition !== second.gridPosition) {
      if (first.gridPosition < second.gridPosition) h.qualiA += 1;
      else h.qualiB += 1;
    }
    const cA = classifiedByCarId[first.carId];
    const cB = classifiedByCarId[second.carId];
    if (cA && !cB) h.raceA += 1;
    else if (!cA && cB) h.raceB += 1;
    else if (cA && cB && first.finishPosition !== second.finishPosition) {
      if (first.finishPosition < second.finishPosition) h.raceA += 1;
      else h.raceB += 1;
    }
    book.h2h[key] = h;
  }

  return {
    byCarId,
    byDriverId,
    byTeam,
    classifiedByCarId,
    distanceRatio,
    isPartialPoints: distanceRatio < 0.75,
  };
}

/** Records official FIA Sprint Race points (Top 8: 8-7-6-5-4-3-2-1, no FL point). */
export function recordSprintToChampionshipBook(
  book: ChampionshipBookState,
  round: number,
  entries: Array<{ carId: number; driverId: string; teamShort: string; finishPosition: number; dnf: boolean; dsq: boolean }>,
): { byCarId: Record<number, number>; byDriverId: Record<string, number>; byTeam: Record<string, number> } {
  const byCarId: Record<number, number> = {};
  const byDriverId: Record<string, number> = {};
  const byTeam: Record<string, number> = {};
  let rank = 0;
  for (const e of entries) {
    if (e.dnf || e.dsq) {
      byCarId[e.carId] = 0;
      continue;
    }
    rank += 1;
    const pts = SPRINT_POINTS[rank - 1] ?? 0;
    byCarId[e.carId] = pts;
    if (e.driverId) byDriverId[e.driverId] = (byDriverId[e.driverId] ?? 0) + pts;
    byTeam[e.teamShort] = (byTeam[e.teamShort] ?? 0) + pts;
    if (pts > 0) {
      const teamRec = ensureTeamSeasonRecord(book, e.teamShort);
      teamRec.points += pts;
    }
    if (!e.driverId) continue;
    const drvRec = ensureDriverSeasonRecord(book, e.driverId, e.teamShort);
    const allTime = getDriverAllTimeStats(book, e.driverId);
    drvRec.points += pts;
    allTime.points += pts;
    const existing = drvRec.rounds.find((r) => r.round === round);
    if (existing) {
      existing.sprintPos = rank;
      existing.sprintPoints = pts;
    } else {
      drvRec.rounds.push({
        round,
        teamShort: e.teamShort,
        gridPos: 0,
        finishPos: 0,
        classified: false,
        dnf: false,
        dsq: false,
        fastestLap: false,
        points: 0,
        sprintPos: rank,
        sprintPoints: pts,
      });
    }
  }
  return { byCarId, byDriverId, byTeam };
}

/** Applies a Championship Book points deduction (e.g. Grey Area DSQ or Cost Cap penalty) cleanly. */
export function deductDriverPointsInBook(book: ChampionshipBookState, driverId: string, pts: number): void {
  if (!driverId || !Number.isFinite(pts) || pts <= 0) return;
  const rec = isRecord(book.drivers?.[driverId]) ? book.drivers[driverId] : null;
  if (rec) rec.points = Math.max(0, finiteOr(rec.points, 0) - pts);
  const all = isRecord(book.career?.[driverId]) ? book.career[driverId] : null;
  if (all) all.points = Math.max(0, finiteOr(all.points, 0) - pts);
}

/** Archives all F1 season records into each driver's permanent Career Timeline at Season Rollover. */
export function archiveSeasonInChampionshipBook(
  book: ChampionshipBookState,
  closingSeason: number,
  nextSeason: number,
): { wdcDriverId: string | null } {
  Object.assign(
    book,
    normalizeChampionshipBook(book, Number.isFinite(book.seasonYear) ? book.seasonYear : closingSeason),
  );
  const rankedDrivers = Object.values(book.drivers).sort((a, b) =>
    compareFiaCountback(a.points, a.finishCounts, b.points, b.finishCounts) || a.driverId.localeCompare(b.driverId),
  );
  const wdcDriverId = rankedDrivers[0]?.driverId ?? null;

  rankedDrivers.forEach((rec, idx) => {
    const pos = idx + 1;
    const all = getDriverAllTimeStats(book, rec.driverId);
    const isChamp = pos === 1 && rec.points > 0;
    if (isChamp) {
      all.wdcTitles += 1;
      const titleStr = `${closingSeason} F1 World Champion`;
      if (!all.trophies.includes(titleStr)) all.trophies.unshift(titleStr);
    }
    const already = all.seasons.some((s) => s.season === closingSeason && s.series === 'F1');
    if (!already && (rec.starts > 0 || rec.points > 0)) {
      all.seasons.push({
        season: closingSeason,
        series: 'F1',
        team: rec.teamShort,
        position: pos,
        points: rec.points,
        wins: rec.wins,
        podiums: rec.podiums,
        poles: rec.poles,
        champion: isChamp || undefined,
      });
    }
  });

  // Reset per-season buckets for the new championship year while preserving `career` history!
  book.seasonYear = nextSeason;
  book.drivers = {};
  book.teams = {};
  book.h2h = {};

  return { wdcDriverId };
}

/** Helper to find a driver's teammate H2H record in the current season. */
export function getDriverTeammateH2H(
  book: ChampionshipBookState,
  driverId: string,
): { opponentId: string; qualiFor: number; qualiAgainst: number; raceFor: number; raceAgainst: number } | null {
  const entries = isRecord(book.h2h) ? Object.values(book.h2h) : [];
  for (const raw of entries) {
    if (!isRecord(raw)) continue;
    if (raw.idA === driverId && typeof raw.idB === 'string') {
      return {
        opponentId: raw.idB,
        qualiFor: finiteOr(raw.qualiA, 0),
        qualiAgainst: finiteOr(raw.qualiB, 0),
        raceFor: finiteOr(raw.raceA, 0),
        raceAgainst: finiteOr(raw.raceB, 0),
      };
    }
    if (raw.idB === driverId && typeof raw.idA === 'string') {
      return {
        opponentId: raw.idA,
        qualiFor: finiteOr(raw.qualiB, 0),
        qualiAgainst: finiteOr(raw.qualiA, 0),
        raceFor: finiteOr(raw.raceB, 0),
        raceAgainst: finiteOr(raw.raceA, 0),
      };
    }
  }
  return null;
}

/** Returns all drivers that should appear in the active WDC standings (active grid + any subbed/swapped drivers who scored or started). */
export function getWdcDriverIds(book: ChampionshipBookState, activeGridDriverIds: string[]): string[] {
  const set = new Set<string>();
  for (const id of Array.isArray(activeGridDriverIds) ? activeGridDriverIds : []) if (id) set.add(id);
  if (isRecord(book.drivers)) {
    for (const id of Object.keys(book.drivers)) if (id && getDriverDbById(id)) set.add(id);
  }
  // Fallback if grid IDs were empty
  if (set.size === 0) {
    for (const d of DRIVERS_DATABASE) if (d.tier === 'F1') set.add(d.id);
  }
  return [...set];
}
