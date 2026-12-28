import type { DriverCharacter, DriverPersonality, DriverTemperament } from '../types';
import { resolveParodyAware } from '../config/namingMode';

export type DriverTier = 'F1' | 'F1_RESERVE' | 'F2' | 'F3' | 'F4' | 'F1_ACADEMY';

export interface DriverDbEntry {
  drivingStyle: 'POINTY_OVERSTEER' | 'STABLE_UNDERSTEER' | 'TRAIL_BRAKER' | 'NEUTRAL';
  id: string; // slug unik lowercase, mis. 'max_verstappen'
  code: string; // 3 huruf kode timing, mis. 'VER'
  fullName: string; // 'Max Verstappen'
  surname: string; // 'VERSTAPPEN' (untuk HUD & Team Radio)
  parodyFullName: string; // 'Max Verstoppen' (PARODY mode / future release)
  parodySurname: string; // 'VERSTOPPEN'
  parodyCode: string; // 'VSP'
  nationality: string; // ISO 3, mis. 'NED', 'GBR', 'IDN', dll.
  age: number; // usia pada musim 2026
  tier: DriverTier;
  currentSeries: string; // mis. 'F1 · Mercedes-AMG', 'FIA F2 · Invicta', 'Italian F4 · Prema'
  currentTeamShort: string | null; // mis. 'MER', 'FER', null jika free agent / feeder non-F1
  academy: string | null; // mis. 'Red Bull Junior', 'Ferrari Driver Academy', 'Mercedes Junior', dll.
  number: number;
  ovr: number; // 45..95
  potential: number; // batas maksimal perkembangan (55..96)
  pace: number; // 40..98
  racecraft: number; // 40..98
  smoothness: number; // 40..98
  marketability: number; // 20..98 (pengaruh ke sponsor & merchandise)
  superLicencePts: number; // 0..60 (syarat F1 main seat >= 40 && age >= 18)
  salaryM: number; // juta USD/tahun
  contractEndYear: number; // mis. 2026..2029
  buyoutM: number; // biaya kompensasi jika dibajak sebelum kontrak habis
  personality: DriverPersonality;
  character: DriverCharacter;
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const clamp01 = (v: number) => clamp(v, 0, 1);

/**
 * Raw tuple:
 * [id, code, fullName, nationality, age, tier, currentSeries, teamShort,
 *  academy, number, ovr, potential, pace, racecraft, smoothness, marketability,
 *  superLicencePts, salaryM, contractEndYear, buyoutM, surnameOverride?]
 */
type DriverRaw = [
  string,
  string,
  string,
  string,
  number,
  DriverTier,
  string,
  string | null,
  string | null,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  string?,
];

function deriveSurname(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length >= 2 && /^jr\.?$/i.test(parts[parts.length - 1])) {
    return `${parts[parts.length - 2]} JR`.toUpperCase();
  }
  return (parts[parts.length - 1] ?? fullName).toUpperCase();
}

const TEMPERAMENTS: DriverTemperament[] = ['CALCULATED', 'FIERY', 'ICEMAN', 'TEAM_PLAYER'];

function buildPersonality(pace: number, racecraft: number, smoothness: number, number: number): DriverPersonality {
  return {
    skill: clamp01(pace / 100),
    consistency: clamp01(0.55 + smoothness / 250),
    aggression: clamp01((racecraft / 100) * 0.85 + 0.05),
    defending: clamp01(racecraft / 100),
    lineCuriosity: clamp01((((number * 7) % 40) + 30) / 100),
    trackUse: clamp01(0.55 + smoothness / 220),
    apexStyle: (((number * 13) % 200) - 100) / 100,
  };
}

function buildCharacter(
  idx: number,
  ovr: number,
  racecraft: number,
  smoothness: number,
  marketability: number,
): DriverCharacter {
  const isStar = ovr >= 85;
  return {
    isStar,
    starTitle: ovr >= 90 ? 'WORLD CHAMPION CALIBRE' : ovr >= 85 ? 'STAR DRIVER' : undefined,
    ego: clamp01(0.25 + (ovr - 60) / 120 + (marketability - 50) / 300),
    commSkill: clamp01(0.45 + racecraft / 220 + smoothness / 400),
    temperament: TEMPERAMENTS[idx % TEMPERAMENTS.length],
  };
}
function buildDriver(row: DriverRaw, idx: number): DriverDbEntry {
  const [
    id,
    code,
    fullName,
    nationality,
    age,
    tier,
    currentSeries,
    currentTeamShort,
    academy,
    number,
    ovr,
    potential,
    pace,
    racecraft,
    smoothness,
    marketability,
    superLicencePts,
    salaryM,
    contractEndYear,
    buyoutM,
    surnameOverride,
  ] = row;
  const surname = surnameOverride ?? deriveSurname(fullName);
  const [parodyFullName, parodySurname, parodyCode] = buildDriverParody(id, fullName, surname, code, idx);
  return {
    id,
    code,
    fullName,
    surname,
    parodyFullName,
    parodySurname,
    parodyCode,
    nationality,
    age,
    tier,
    currentSeries,
    currentTeamShort,
    academy,
    number,
    ovr,
    potential,
    pace,
    racecraft,
    smoothness,
    marketability,
    superLicencePts,
    salaryM,
    contractEndYear,
    buyoutM,
    personality: buildPersonality(pace, racecraft, smoothness, number),
    character: buildCharacter(idx, ovr, racecraft, smoothness, marketability),
    drivingStyle: (['POINTY_OVERSTEER', 'STABLE_UNDERSTEER', 'TRAIL_BRAKER', 'NEUTRAL'] as const)[idx % 4],
  };
}

const DRIVERS_RAW: DriverRaw[] = [
  // ===== 1. F1 ACTIVE GRID (22 drivers — 1:1 with real 2026 F1 grid & src/main.ts) =====
  // MER — Mercedes-AMG Petronas F1 Team
  ['george_russell', 'RUS', 'George Russell', 'GBR', 28, 'F1', 'F1 · Mercedes-AMG', 'MER', null, 63, 91, 93, 92, 90, 90, 86, 48, 22, 2028, 68],
  ['kimi_antonelli', 'ANT', 'Kimi Antonelli', 'ITA', 19, 'F1', 'F1 · Mercedes-AMG', 'MER', null, 12, 84, 96, 90, 82, 82, 88, 44, 14, 2029, 75],
  // FER — Scuderia Ferrari HP
  ['charles_leclerc', 'LEC', 'Charles Leclerc', 'MON', 28, 'F1', 'F1 · Scuderia Ferrari', 'FER', null, 16, 90, 94, 93, 88, 87, 92, 50, 32, 2029, 110],
  ['lewis_hamilton', 'HAM', 'Lewis Hamilton', 'GBR', 41, 'F1', 'F1 · Scuderia Ferrari', 'FER', null, 44, 90, 90, 89, 92, 92, 96, 58, 38, 2027, 60],
  // RBR — Oracle Red Bull Racing
  ['max_verstappen', 'VER', 'Max Verstappen', 'NED', 28, 'F1', 'F1 · Red Bull Racing', 'RBR', null, 3, 93, 95, 95, 94, 91, 95, 52, 48, 2028, 120],
  ['isack_hadjar', 'HAD', 'Isack Hadjar', 'FRA', 21, 'F1', 'F1 · Red Bull Racing', 'RBR', null, 6, 83, 90, 85, 82, 81, 76, 42, 6, 2028, 22],
  // MCL — McLaren Mastercard F1 Team
  ['lando_norris', 'NOR', 'Lando Norris', 'GBR', 26, 'F1', 'F1 · McLaren F1 Team', 'MCL', null, 1, 91, 93, 92, 90, 90, 93, 50, 28, 2027, 78],
  ['oscar_piastri', 'PIA', 'Oscar Piastri', 'AUS', 25, 'F1', 'F1 · McLaren F1 Team', 'MCL', null, 81, 90, 94, 91, 90, 90, 85, 46, 16, 2028, 62],
  // RBS — Visa Cash App Racing Bulls
  ['liam_lawson', 'LAW', 'Liam Lawson', 'NZL', 24, 'F1', 'F1 · Racing Bulls', 'RBS', null, 30, 79, 86, 80, 80, 78, 74, 42, 6, 2027, 22],
  ['arvid_lindblad', 'LIN', 'Arvid Lindblad', 'GBR', 18, 'F1', 'F1 · Racing Bulls', 'RBS', 'Red Bull Junior', 41, 74, 90, 78, 73, 72, 76, 40, 2.5, 2027, 10],
  // ALP — BWT Alpine F1 Team
  ['pierre_gasly', 'GAS', 'Pierre Gasly', 'FRA', 30, 'F1', 'F1 · Alpine F1 Team', 'ALP', null, 10, 83, 86, 83, 84, 83, 79, 45, 11, 2027, 35],
  ['franco_colapinto', 'COL', 'Franco Colapinto', 'ARG', 23, 'F1', 'F1 · Alpine F1 Team', 'ALP', 'Alpine Academy', 43, 76, 86, 78, 76, 75, 84, 42, 3.5, 2027, 12],
  // HAA — Haas F1 Team
  ['esteban_ocon', 'OCO', 'Esteban Ocon', 'FRA', 29, 'F1', 'F1 · Haas F1 Team', 'HAA', null, 31, 81, 85, 81, 82, 81, 73, 44, 8, 2026, 20],
  ['oliver_bearman', 'BEA', 'Oliver Bearman', 'GBR', 21, 'F1', 'F1 · Haas F1 Team', 'HAA', null, 87, 80, 90, 82, 79, 80, 76, 42, 4, 2028, 16],
  // AUD — Audi Revolut F1 Team
  ['nico_hulkenberg', 'HUL', 'Nico Hülkenberg', 'GER', 38, 'F1', 'F1 · Audi F1 Team', 'AUD', null, 27, 84, 85, 85, 84, 85, 75, 48, 8, 2026, 16],
  ['gabriel_bortoleto', 'BOR', 'Gabriel Bortoleto', 'BRA', 21, 'F1', 'F1 · Audi F1 Team', 'AUD', null, 5, 80, 90, 82, 80, 81, 78, 42, 4, 2028, 20],
  // WIL — Williams F1 Team
  ['carlos_sainz', 'SAI', 'Carlos Sainz', 'ESP', 31, 'F1', 'F1 · Williams Racing', 'WIL', null, 55, 85, 88, 85, 86, 87, 82, 49, 15, 2027, 45],
  ['alexander_albon', 'ALB', 'Alexander Albon', 'THA', 30, 'F1', 'F1 · Williams Racing', 'WIL', null, 23, 83, 87, 83, 84, 85, 79, 46, 10, 2027, 32],
  // AST — Aston Martin Aramco F1 Team
  ['fernando_alonso', 'ALO', 'Fernando Alonso', 'ESP', 44, 'F1', 'F1 · Aston Martin', 'AST', null, 14, 87, 88, 85, 94, 90, 88, 56, 20, 2026, 45],
  ['lance_stroll', 'STR', 'Lance Stroll', 'CAN', 27, 'F1', 'F1 · Aston Martin', 'AST', null, 18, 78, 81, 78, 77, 76, 68, 45, 9, 2027, 25],
  // CAD — Cadillac F1 Team
  ['sergio_perez', 'PER', 'Sergio Pérez', 'MEX', 36, 'F1', 'F1 · Cadillac F1 Team', 'CAD', null, 11, 81, 83, 80, 83, 86, 85, 46, 10, 2027, 24],
  ['valtteri_bottas', 'BOT', 'Valtteri Bottas', 'FIN', 36, 'F1', 'F1 · Cadillac F1 Team', 'CAD', null, 77, 80, 82, 80, 79, 85, 78, 47, 7, 2027, 14],
  // ===== 2. F1_RESERVE / FREE AGENTS (10 drivers, 4 lagi di bagian 7) =====
  ['yuki_tsunoda', 'TSU', 'Yuki Tsunoda', 'JPN', 26, 'F1_RESERVE', 'F1 Reserve · Red Bull & Racing Bulls', null, 'Red Bull Junior', 22, 81, 85, 82, 80, 79, 74, 43, 6, 2026, 15],
  ['jack_doohan', 'DOO', 'Jack Doohan', 'AUS', 23, 'F1_RESERVE', 'F1 Reserve · Haas', null, null, 7, 77, 85, 78, 76, 77, 70, 41, 2.5, 2026, 6],
  ['zhou_guanyu', 'ZHO', 'Zhou Guanyu', 'CHN', 27, 'F1_RESERVE', 'F1 Reserve · Cadillac F1 Team', null, null, 24, 76, 82, 77, 77, 79, 85, 46, 1.8, 2026, 4, 'ZHOU'],
  ['leonardo_fornaroli', 'FOR', 'Leonardo Fornaroli', 'ITA', 21, 'F1_RESERVE', 'F1 Reserve · McLaren', null, 'McLaren Academy', 35, 75, 87, 78, 75, 76, 70, 40, 1.0, 2026, 3],
  ['luke_browning', 'BRO', 'Luke Browning', 'GBR', 24, 'F1_RESERVE', 'F1 Reserve · Williams', null, 'Williams Academy', 34, 74, 84, 76, 75, 76, 68, 40, 0.9, 2026, 3],
  ['jak_crawford', 'CRA', 'Jak Crawford', 'USA', 21, 'F1_RESERVE', 'F1 Reserve · Aston Martin', null, 'Aston Martin Academy', 36, 74, 86, 77, 74, 74, 72, 40, 0.9, 2026, 3],
  ['felipe_drugovich', 'DRU', 'Felipe Drugovich', 'BRA', 26, 'F1_RESERVE', 'Free Agent · ex-Aston Martin', null, null, 37, 76, 83, 77, 78, 78, 70, 48, 1.5, 2026, 4],
  ['pato_oward', 'OWA', "Pato O'Ward", 'MEX', 27, 'F1_RESERVE', 'F1 Reserve · McLaren', null, 'McLaren Academy', 38, 77, 86, 79, 78, 78, 84, 40, 2.2, 2026, 6, "O'WARD"],
  ['ryo_hirakawa', 'HIR', 'Ryo Hirakawa', 'JPN', 32, 'F1_RESERVE', 'F1 Reserve · Haas', null, null, 39, 73, 80, 74, 75, 76, 74, 42, 1.2, 2026, 3],
  ['paul_aron', 'ARO', 'Paul Aron', 'EST', 22, 'F1_RESERVE', 'F1 Reserve · Alpine', null, 'Alpine Academy', 50, 76, 86, 78, 77, 77, 70, 40, 1.0, 2026, 3],
  // ===== 3. F2 — FIA FORMULA 2 (24 drivers) =====
  ['alex_dunne', 'DUN', 'Alex Dunne', 'IRL', 21, 'F2', 'FIA F2 · MP Motorsport', null, null, 51, 70, 85, 74, 70, 70, 62, 28, 0.45, 2026, 1.2],
  ['rafael_camara', 'CAM', 'Rafael Câmara', 'BRA', 22, 'F2', 'FIA F2 · Invicta', null, 'Ferrari Driver Academy', 52, 75, 88, 78, 75, 74, 68, 36, 0.6, 2026, 1.8],
  ['dino_beganovic', 'BEG', 'Dino Beganovic', 'SWE', 22, 'F2', 'FIA F2 · Prema', null, 'Ferrari Driver Academy', 53, 74, 87, 77, 74, 75, 66, 34, 0.55, 2026, 1.6],
  ['nikola_tsolov', 'TSO', 'Nikola Tsolov', 'BUL', 20, 'F2', 'FIA F2 · Campos', null, 'Red Bull Junior', 54, 68, 84, 71, 68, 69, 60, 26, 0.35, 2026, 1.0],
  ['gabriele_mini', 'MIN', 'Gabriele Minì', 'ITA', 21, 'F2', 'FIA F2 · Prema', null, 'Alpine Academy', 55, 73, 86, 76, 73, 74, 64, 32, 0.5, 2026, 1.4],
  ['oliver_goethe', 'GOE', 'Oliver Goethe', 'GER', 23, 'F2', 'FIA F2 · MP Motorsport', null, null, 56, 71, 83, 74, 72, 72, 62, 30, 0.45, 2026, 1.2],
  ['mari_boya', 'BOY', 'Mari Boya', 'ESP', 22, 'F2', 'FIA F2 · Campos', null, null, 57, 70, 84, 73, 71, 70, 60, 29, 0.4, 2026, 1.1],
  ['sebastian_montoya', 'MON', 'Sebastián Montoya', 'COL', 22, 'F2', 'FIA F2 · Prema', null, 'Red Bull Junior', 58, 69, 83, 72, 70, 70, 68, 28, 0.4, 2026, 1.1],
  ['martinius_stenshorne', 'STE', 'Martinius Stenshorne', 'NOR', 20, 'F2', 'FIA F2 · Hitech', null, 'McLaren Academy', 59, 67, 84, 70, 67, 68, 58, 25, 0.3, 2026, 0.9],
  ['kush_maini', 'MAI', 'Kush Maini', 'IND', 25, 'F2', 'FIA F2 · Invicta', null, null, 60, 68, 78, 70, 69, 71, 66, 30, 0.4, 2026, 1.1],
  ['colton_herta', 'HER', 'Colton Herta', 'USA', 25, 'F2', 'FIA F2 · Hitech', null, null, 61, 76, 84, 78, 77, 75, 80, 42, 0.9, 2026, 2.2],
  ['joshua_duerksen', 'DUE', 'Joshua Duerksen', 'PAR', 23, 'F2', 'FIA F2 · AIX Racing', null, null, 62, 72, 84, 74, 72, 73, 64, 31, 0.45, 2026, 1.3],
  ['ritomo_miyata', 'MIY', 'Ritomo Miyata', 'JPN', 25, 'F2', 'FIA F2 · ART Grand Prix', null, 'Toyota Racing', 63, 72, 80, 74, 73, 75, 68, 33, 0.5, 2026, 1.4],
  ['noel_leon', 'LEO', 'Noel León', 'MEX', 20, 'F2', 'FIA F2 · Van Amersfoort', null, 'Red Bull Junior', 64, 68, 85, 72, 69, 68, 60, 26, 0.35, 2026, 1.0],
  ['roman_bilinski', 'BIL', 'Roman Bilinski', 'POL', 21, 'F2', 'FIA F2 · DAMS', null, null, 65, 66, 80, 69, 67, 67, 56, 24, 0.3, 2026, 0.9],
  ['richard_verschoor', 'VSC', 'Richard Verschoor', 'NED', 25, 'F2', 'FIA F2 · MP Motorsport', null, null, 66, 74, 80, 76, 75, 76, 62, 38, 0.55, 2026, 1.6],
  ['pepe_marti', 'MAR', 'Pepe Martí', 'ESP', 21, 'F2', 'FIA F2 · Campos', null, 'Red Bull Junior', 67, 71, 86, 74, 71, 72, 64, 30, 0.45, 2026, 1.3],
  ['roman_stanek', 'STA', 'Roman Staněk', 'CZE', 23, 'F2', 'FIA F2 · Invicta', null, null, 68, 68, 80, 70, 69, 70, 58, 28, 0.35, 2026, 1.0],
  ['laurens_van_hoepen', 'VHO', 'Laurens van Hoepen', 'NED', 21, 'F2', 'FIA F2 · ART Grand Prix', null, null, 69, 67, 83, 71, 68, 69, 56, 25, 0.3, 2026, 0.9],
  ['tasanapol_inthraphuvasak', 'INT', 'Tasanapol Inthraphuvasak', 'THA', 21, 'F2', 'FIA F2 · AIX Racing', null, null, 70, 65, 80, 69, 66, 66, 58, 23, 0.28, 2026, 0.8],
  ['rafael_villagomez', 'VIL', 'Rafael Villagómez', 'MEX', 22, 'F2', 'FIA F2 · Van Amersfoort', null, null, 71, 66, 81, 69, 67, 67, 62, 24, 0.3, 2026, 0.85],
  ['nicolas_varrone', 'VAR', 'Nicolás Varrone', 'ARG', 24, 'F2', 'FIA F2 · DAMS', null, null, 72, 70, 81, 72, 71, 72, 60, 29, 0.4, 2026, 1.1],
  ['john_bennett', 'BEN', 'John Bennett', 'GBR', 22, 'F2', 'FIA F2 · Van Amersfoort', null, null, 73, 65, 82, 69, 66, 66, 56, 23, 0.28, 2026, 0.8],
  ['emerson_fittipaldi_jr', 'FIT', 'Emerson Fittipaldi Jr.', 'BRA', 19, 'F2', 'FIA F2 · DAMS', null, null, 74, 64, 84, 68, 65, 66, 66, 22, 0.25, 2026, 0.75],
  // ===== 4. F3 — FIA FORMULA 3 (22 drivers) =====
  ['ugo_ugochukwu', 'UGO', 'Ugo Ugochukwu', 'USA', 18, 'F3', 'FIA F3 · Prema', null, 'McLaren Academy', 75, 66, 87, 70, 65, 66, 64, 22, 0.22, 2026, 0.5],
  ['freddie_slater', 'SLA', 'Freddie Slater', 'GBR', 17, 'F3', 'FIA F3 · Prema', null, 'Audi Academy', 76, 68, 89, 72, 67, 67, 66, 24, 0.25, 2026, 0.6],
  ['tuukka_taponen', 'TAP', 'Tuukka Taponen', 'FIN', 19, 'F3', 'FIA F3 · ART Grand Prix', null, 'Ferrari Driver Academy', 77, 66, 86, 70, 66, 66, 60, 22, 0.22, 2026, 0.5],
  ['theophile_nael', 'NAE', 'Théophile Naël', 'FRA', 19, 'F3', 'FIA F3 · Campos', null, 'Alpine Academy', 78, 65, 85, 69, 65, 65, 58, 21, 0.2, 2026, 0.45],
  ['brando_badoer', 'BAD', 'Brando Badoer', 'ITA', 18, 'F3', 'FIA F3 · Prema', null, 'Ferrari Driver Academy', 79, 63, 84, 68, 63, 64, 60, 18, 0.18, 2026, 0.4],
  ['charlie_wurz', 'WUR', 'Charlie Wurz', 'AUT', 21, 'F3', 'FIA F3 · Trident', null, null, 80, 65, 79, 69, 65, 66, 58, 20, 0.2, 2026, 0.45],
  ['santiago_ramos', 'RAM', 'Santiago Ramos', 'MEX', 21, 'F3', 'FIA F3 · Trident', null, null, 81, 64, 82, 68, 64, 65, 56, 19, 0.18, 2026, 0.4],
  ['nikita_bedrin', 'BED', 'Nikita Bedrin', 'ITA', 21, 'F3', 'FIA F3 · AIX Racing', null, null, 82, 62, 78, 66, 63, 64, 56, 16, 0.16, 2026, 0.35],
  ['christian_ho', 'HO', 'Christian Ho', 'SGP', 19, 'F3', 'FIA F3 · Hitech', null, null, 83, 60, 80, 65, 60, 62, 54, 14, 0.15, 2026, 0.3],
  ['ernesto_rivera', 'RIV', 'Ernesto Rivera', 'MEX', 18, 'F3', 'FIA F3 · Campos', null, null, 84, 59, 81, 64, 59, 61, 52, 13, 0.14, 2026, 0.28],
  ['mattia_colnaghi', 'CLG', 'Mattia Colnaghi', 'ITA', 19, 'F3', 'FIA F3 · MP Motorsport', null, null, 85, 60, 79, 65, 60, 61, 52, 14, 0.14, 2026, 0.28],
  ['james_wharton', 'WHA', 'James Wharton', 'AUS', 18, 'F3', 'FIA F3 · ART Grand Prix', null, 'Ferrari Driver Academy', 86, 61, 83, 66, 61, 62, 56, 15, 0.16, 2026, 0.32],
  ['callum_voisin', 'VOI', 'Callum Voisin', 'GBR', 20, 'F3', 'FIA F3 · Rodin', null, null, 87, 63, 81, 67, 63, 64, 54, 18, 0.18, 2026, 0.38],
  ['tim_tramnitz', 'TRA', 'Tim Tramnitz', 'GER', 21, 'F3', 'FIA F3 · Red Bull Junior', null, 'Red Bull Junior', 88, 64, 78, 68, 64, 65, 54, 19, 0.18, 2026, 0.4],
  ['louis_sharp', 'SHA', 'Louis Sharp', 'NZL', 19, 'F3', 'FIA F3 · Rodin', null, null, 89, 61, 82, 66, 61, 62, 54, 15, 0.15, 2026, 0.3],
  ['alessandro_giusti', 'GIU', 'Alessandro Giusti', 'FRA', 20, 'F3', 'FIA F3 · MP Motorsport', null, null, 90, 62, 80, 67, 62, 63, 54, 16, 0.16, 2026, 0.34],
  ['brad_benavides', 'BVD', 'Brad Benavides', 'USA', 22, 'F3', 'FIA F3 · AIX Racing', null, null, 91, 58, 74, 63, 58, 60, 50, 12, 0.12, 2026, 0.24],
  ['noah_stromsted', 'NSD', 'Noah Strømsted', 'DEN', 19, 'F3', 'FIA F3 · Trident', null, 'Red Bull Junior', 92, 62, 83, 67, 62, 63, 54, 16, 0.16, 2026, 0.34],
  ['kacper_sztuka', 'SZT', 'Kacper Sztuka', 'POL', 20, 'F3', 'FIA F3 · ART Grand Prix', null, null, 93, 60, 79, 65, 60, 61, 52, 14, 0.14, 2026, 0.28],
  ['ivan_domingues', 'DOM', 'Ivan Domingues', 'POR', 19, 'F3', 'FIA F3 · Hitech', null, null, 94, 58, 79, 64, 58, 60, 50, 12, 0.12, 2026, 0.24],
  ['gerrard_xie', 'XIE', 'Gerrard Xie', 'CHN', 19, 'F3', 'FIA F3 · Hitech', null, null, 95, 57, 78, 63, 57, 59, 50, 11, 0.12, 2026, 0.22],
  ['matias_zagazeta', 'ZAG', 'Matías Zagazeta', 'PER', 20, 'F3', 'FIA F3 · DAMS', null, null, 96, 59, 76, 64, 59, 60, 52, 13, 0.13, 2026, 0.26],
  // ===== 5. F4 — FORMULA 4 (25 drivers) =====
  // Italian F4
  ['kean_nakamura_berta', 'NAK', 'Kean Nakamura-Berta', 'JPN', 17, 'F4', 'Italian F4 · Prema', null, 'Mercedes Junior', 97, 59, 89, 63, 58, 58, 62, 12, 0.12, 2026, 0.25],
  ['gabriel_gomez', 'GOM', 'Gabriel Gomez', 'BRA', 17, 'F4', 'Italian F4 · Prema', null, 'Ferrari Driver Academy', 98, 57, 86, 61, 56, 56, 60, 10, 0.1, 2026, 0.2],
  ['luka_sammalisto', 'SAM', 'Luka Sammalisto', 'FIN', 17, 'F4', 'Italian F4 · Prema', null, null, 99, 54, 82, 58, 53, 54, 50, 7, 0.08, 2026, 0.16],
  ['sebastian_wheldon', 'WHE', 'Sebastian Wheldon', 'USA', 16, 'F4', 'Italian F4 · Prema', null, 'Red Bull Junior', 100, 55, 84, 59, 54, 55, 58, 8, 0.08, 2026, 0.16],
  ['oleksandr_bondarev', 'BON', 'Oleksandr Bondarev', 'UKR', 16, 'F4', 'Italian F4 · Prema', null, 'Mercedes Junior', 101, 56, 86, 60, 55, 55, 56, 9, 0.09, 2026, 0.18],
  ['salim_hanna', 'HAN', 'Salim Hanna', 'COL', 16, 'F4', 'Italian F4 · Prema', null, null, 102, 52, 80, 56, 51, 52, 52, 5, 0.07, 2026, 0.14],
  ['zhenrui_chi', 'CHI', 'Zhenrui Chi', 'CHN', 17, 'F4', 'Italian F4 · Prema', null, null, 103, 51, 79, 55, 50, 51, 54, 4, 0.07, 2026, 0.14],
  // British F4
  ['fionn_mclaughlin', 'FML', 'Fionn McLaughlin', 'IRL', 17, 'F4', 'British F4 · Hitech', null, null, 104, 55, 85, 59, 54, 54, 54, 8, 0.08, 2026, 0.16],
  ['james_piszcyk', 'PIS', 'James Piszcyk', 'AUS', 17, 'F4', 'British F4 · Hitech', null, null, 105, 52, 81, 56, 51, 52, 52, 5, 0.07, 2026, 0.14],
  ['martin_molnar', 'MOL', 'Martin Molnár', 'HUN', 17, 'F4', 'British F4 · Virtuosi', null, null, 106, 53, 82, 57, 52, 53, 52, 6, 0.07, 2026, 0.14],
  ['theo_palmer', 'PAL', 'Theo Palmer', 'GBR', 16, 'F4', 'British F4 · Rodin', null, null, 107, 50, 79, 54, 49, 50, 50, 3, 0.06, 2026, 0.12],
  ['ethan_jeff_hall', 'JEF', 'Ethan Jeff-Hall', 'GBR', 17, 'F4', 'British F4 · Rodin', null, null, 108, 54, 83, 58, 53, 54, 52, 7, 0.08, 2026, 0.16],
  ['dries_van_langendonck', 'VLA', 'Dries Van Langendonck', 'BEL', 17, 'F4', 'British F4 · Virtuosi', null, null, 109, 51, 80, 55, 50, 51, 50, 4, 0.07, 2026, 0.13],
  // Spanish F4
  ['thomas_strauven', 'STV', 'Thomas Strauven', 'BEL', 17, 'F4', 'Spanish F4 · Campos', null, null, 110, 53, 82, 57, 52, 52, 52, 6, 0.07, 2026, 0.14],
  ['rene_lammers', 'LAM', 'René Lammers', 'NED', 16, 'F4', 'Spanish F4 · Campos', null, null, 111, 54, 84, 58, 53, 53, 52, 7, 0.08, 2026, 0.15],
  ['ean_eyckmans', 'EYC', 'Ean Eyckmans', 'BEL', 17, 'F4', 'Spanish F4 · MP Motorsport', null, null, 112, 50, 78, 54, 49, 50, 50, 3, 0.06, 2026, 0.12],
  ['jan_przyrowski', 'PRZ', 'Jan Przyrowski', 'POL', 16, 'F4', 'Spanish F4 · Campos', null, null, 113, 51, 79, 55, 50, 51, 50, 4, 0.07, 2026, 0.13],
  ['noah_monteiro', 'MNT', 'Noah Monteiro', 'POR', 16, 'F4', 'Spanish F4 · MP Motorsport', null, null, 114, 49, 77, 53, 48, 49, 48, 2, 0.06, 2026, 0.11],
  // UAE / Middle East F4
  ['emanuele_olivieri', 'OLI', 'Emanuele Olivieri', 'ITA', 17, 'F4', 'UAE F4 · Prema', null, null, 115, 54, 83, 58, 53, 53, 56, 7, 0.08, 2026, 0.15],
  ['kenzo_craigie', 'CRG', 'Kenzo Craigie', 'GBR', 15, 'F4', 'UAE F4 · Prema', null, 'Mercedes Junior', 116, 50, 85, 55, 49, 49, 54, 5, 0.07, 2026, 0.14],
  ['andy_consani', 'CON', 'Andy Consani', 'FRA', 16, 'F4', 'UAE F4 · R-ace GP', null, null, 117, 49, 78, 53, 48, 49, 50, 2, 0.06, 2026, 0.11],
  ['christian_costoya', 'COS', 'Christian Costoya', 'ESP', 16, 'F4', 'UAE F4 · MP Motorsport', null, 'Alpine Academy', 118, 53, 84, 57, 52, 52, 56, 6, 0.07, 2026, 0.14],
  ['alp_aksoy', 'AKS', 'Alp Aksoy', 'TUR', 16, 'F4', 'UAE F4 · R-ace GP', null, null, 119, 48, 76, 52, 47, 48, 48, 1, 0.05, 2026, 0.1],
  ['niccolo_maccagnani', 'MAC', 'Niccolò Maccagnani', 'ITA', 17, 'F4', 'UAE F4 · R-ace GP', null, null, 120, 50, 78, 54, 49, 50, 50, 3, 0.06, 2026, 0.12],
  ['rashid_al_dhaheri', 'ALD', 'Rashid Al Dhaheri', 'UAE', 17, 'F4', 'UAE F4 · Prema', null, null, 121, 52, 81, 56, 51, 52, 58, 5, 0.07, 2026, 0.14],
  // ===== 6. F1 ACADEMY (6 drivers) =====
  ['doriane_pin', 'PIN', 'Doriane Pin', 'FRA', 22, 'F1_ACADEMY', 'F1 Academy · Mercedes', null, 'Mercedes Junior', 122, 62, 82, 66, 61, 62, 78, 14, 0.25, 2026, 0.6],
  ['alisha_palmowski', 'PLM', 'Alisha Palmowski', 'GBR', 20, 'F1_ACADEMY', 'F1 Academy · Red Bull', null, 'Red Bull Junior', 123, 60, 80, 64, 59, 60, 72, 12, 0.22, 2026, 0.5],
  ['alba_larsen', 'LAR', 'Alba Larsen', 'DEN', 19, 'F1_ACADEMY', 'F1 Academy · Ferrari', null, 'Ferrari Driver Academy', 124, 58, 80, 62, 57, 58, 70, 10, 0.2, 2026, 0.45],
  ['nina_gademan', 'GAD', 'Nina Gademan', 'NED', 20, 'F1_ACADEMY', 'F1 Academy · Alpine', null, 'Alpine Academy', 125, 57, 78, 61, 56, 57, 68, 9, 0.18, 2026, 0.4],
  ['emma_felbermayr', 'FEL', 'Emma Felbermayr', 'AUT', 18, 'F1_ACADEMY', 'F1 Academy · Audi', null, 'Audi Academy', 126, 55, 76, 59, 54, 55, 66, 7, 0.16, 2026, 0.35],
  ['luna_fluxa', 'FLU', 'Luna Fluxà', 'ESP', 16, 'F1_ACADEMY', 'F1 Academy · Mercedes', null, 'Mercedes Junior', 127, 52, 74, 56, 51, 52, 64, 4, 0.14, 2026, 0.3],
  // ===== 7. F1 RESERVE tambahan awal 2026 — di akhir agar urutan (temperamen, gaya) driver lain tidak bergeser =====
  ['antonio_giovinazzi', 'GIO', 'Antonio Giovinazzi', 'ITA', 32, 'F1_RESERVE', 'F1 Reserve · Ferrari', null, null, 99, 76, 78, 77, 76, 77, 68, 44, 1.5, 2026, 4],
  ['frederik_vesti', 'VES', 'Frederik Vesti', 'DEN', 24, 'F1_RESERVE', 'F1 Reserve · Mercedes', null, 'Mercedes Junior', 42, 74, 82, 76, 74, 75, 62, 40, 0.9, 2026, 3],
  ['ayumu_iwasa', 'IWA', 'Ayumu Iwasa', 'JPN', 24, 'F1_RESERVE', 'F1 Reserve · Racing Bulls', null, 'Red Bull Junior', 40, 75, 83, 77, 74, 75, 66, 40, 0.9, 2026, 3],
  ['stoffel_vandoorne', 'VAN', 'Stoffel Vandoorne', 'BEL', 33, 'F1_RESERVE', 'F1 Reserve · Aston Martin', null, null, 47, 75, 77, 76, 75, 78, 64, 42, 1.2, 2026, 3],
];

/**
 * Handcrafted parody identities for the real F1 / F1 Reserve names.
 * Format: id -> [parodyFullName, parodySurname, parodyCode].
 * Feeder-series entries without an explicit entry receive a deterministic
 * fictional parody identity in buildDriverParody().
 */
const DRIVER_PARODY_NAMES: Record<string, [string, string, string]> = {
  // ===== F1 GRID =====
  max_verstappen: ['Max Verstoppen', 'VERSTOPPEN', 'VSP'],
  lando_norris: ['Lando Norriss', 'NORRISS', 'NRS'],
  charles_leclerc: ['Charles Leclair', 'LECLAIR', 'LCL'],
  lewis_hamilton: ['Lewis Hambleton', 'HAMBLETON', 'HMB'],
  oscar_piastri: ['Oscar Pastry', 'PASTRY', 'PST'],
  gabriel_bortoleto: ['Gabriel Bortoletti', 'BORTOLETTI', 'BTT'],
  george_russell: ['George Rustle', 'RUSTLE', 'RST'],
  kimi_antonelli: ['Kimi Antellini', 'ANTELLINI', 'ATN'],
  yuki_tsunoda: ['Yuki Tsunada', 'TSUNADA', 'TND'],
  liam_lawson: ['Liam Lawton', 'LAWTON', 'LWT'],
  fernando_alonso: ['Fernando Alonzo', 'ALONZO', 'ALZ'],
  lance_stroll: ['Lance Strom', 'STROM', 'STM'],
  carlos_sainz: ['Carlos Saintz', 'SAINTZ', 'SNZ'],
  alexander_albon: ['Alexander Albion', 'ALBION', 'ABN'],
  pierre_gasly: ['Pierre Gastly', 'GASTLY', 'GTL'],
  jack_doohan: ['Jack Doolan', 'DOOLAN', 'DLN'],
  esteban_ocon: ['Esteban Okon', 'OKON', 'OKN'],
  oliver_bearman: ['Oliver Bearmont', 'BEARMONT', 'BRM'],
  nico_hulkenberg: ['Nico Hulkenburg', 'HULKENBURG', 'HLB'],
  valtteri_bottas: ['Valtteri Bottles', 'BOTTLES', 'BTS'],
  sergio_perez: ['Sergio Paredes', 'PAREDES', 'PRD'],
  isack_hadjar: ['Isack Hadji', 'HADJI', 'HDJ'],
  // ===== F1 RESERVE / FREE AGENTS =====
  arvid_lindblad: ['Arvid Lindberg', 'LINDBERG', 'LDB'],
  franco_colapinto: ['Franco Colapinta', 'COLAPINTA', 'CPA'],
  zhou_guanyu: ['Zhou Guanyo', 'GUANYO', 'GNY'],
  leonardo_fornaroli: ['Leonardo Fornarolli', 'FORNAROLLI', 'FNL'],
  luke_browning: ['Luke Brownley', 'BROWNLEY', 'BWL'],
  jak_crawford: ['Jak Crawley', 'CRAWLEY', 'CWL'],
  felipe_drugovich: ['Felipe Drugovitch', 'DRUGOVITCH', 'DGV'],
  pato_oward: ["Pato O'Watch", "O'WATCH", 'OWT'],
  ryo_hirakawa: ['Ryo Hirokawa', 'HIROKAWA', 'HRK'],
  paul_aron: ['Paul Aaronson', 'AARONSON', 'ARN'],
  antonio_giovinazzi: ['Antonio Giovinetti', 'GIOVINETTI', 'GVT'],
  frederik_vesti: ['Frederik Vestergo', 'VESTERGO', 'VTG'],
  ayumu_iwasa: ['Ayumu Iwasaka', 'IWASAKA', 'IWK'],
  stoffel_vandoorne: ['Stoffel Vandorp', 'VANDORP', 'VDP'],
};

const REAL_DRIVER_CODES = new Set(DRIVERS_RAW.map((r) => r[1].toUpperCase()));
const USED_PARODY_CODES = new Set<string>();
const FALLBACK_PARODY_ENDINGS = ['son', 'etti', 'ini', 'ov', 'ez', 'ley', 'ard', 'ano', 'berg', 'field'];

function titleCaseName(value: string): string {
  if (!value) return value;
  return value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();
}

function uniqueParodyCode(rawParodyCode: string, realCode: string): string {
  let base = rawParodyCode.toUpperCase().replace(/[^A-Z]/g, '');
  if (base.length < 3) base = `${base}PRD`.slice(0, 3);
  let code = base.slice(0, 3);
  let guard = 0;
  while (code === realCode.toUpperCase() || REAL_DRIVER_CODES.has(code) || USED_PARODY_CODES.has(code)) {
    const letter = String.fromCharCode(65 + (guard % 26));
    const second = String.fromCharCode(65 + (Math.floor(guard / 26) % 26));
    code = `${base.slice(0, 1)}${letter}${second}`;
    guard += 1;
    if (guard > 676) break;
  }
  USED_PARODY_CODES.add(code);
  return code;
}

function buildDriverParody(
  id: string,
  fullName: string,
  surname: string,
  code: string,
  idx: number,
): [string, string, string] {
  const curated = DRIVER_PARODY_NAMES[id];
  if (curated) {
    const parodyCode = uniqueParodyCode(curated[2], code);
    return [curated[0], curated[1], parodyCode];
  }
  const cleanBase = surname.replace(/[^A-Za-z]/g, '') || 'Racer';
  const ending = FALLBACK_PARODY_ENDINGS[idx % FALLBACK_PARODY_ENDINGS.length];
  const stemLength = cleanBase.length > 4 ? Math.max(3, cleanBase.length - 2) : cleanBase.length;
  const stem = cleanBase.slice(0, stemLength);
  let parodySurname = `${stem}${ending}`.toUpperCase();
  if (parodySurname === surname.toUpperCase()) parodySurname = `${parodySurname}X`;
  const tokens = fullName.trim().split(/\s+/);
  const hasJr = tokens.length >= 2 && /^jr\.?$/i.test(tokens[tokens.length - 1]);
  const nameTokens = tokens.slice(0, tokens.length - (hasJr ? 2 : 1));
  const parodyFullName = `${[...nameTokens, titleCaseName(parodySurname)].join(' ')}${hasJr ? ' Jr.' : ''}`;
  const rawCode = parodySurname.replace(/[^A-Z]/g, '').slice(0, 3) || 'PRD';
  const parodyCode = uniqueParodyCode(rawCode, code);
  return [parodyFullName, parodySurname, parodyCode];
}

const initialDrivers = DRIVERS_RAW.map(buildDriver);
/** Salinan bersih agar reset `syncDriverDatabase()` tidak memakai objek yang sudah dimutasi karier lain. */
const cloneBaseDriver = (d: DriverDbEntry): DriverDbEntry => ({ ...d });
const activeDrivers: DriverDbEntry[] = initialDrivers.map(cloneBaseDriver);
export const DRIVERS_DATABASE: readonly DriverDbEntry[] = activeDrivers;

const BY_ID = new Map<string, DriverDbEntry>(DRIVERS_DATABASE.map((d) => [d.id, d]));
const BY_CODE = new Map<string, DriverDbEntry>();
for (const d of DRIVERS_DATABASE) {
  if (!BY_CODE.has(d.code)) BY_CODE.set(d.code, d);
}

export function syncDriverDatabase(rows?: readonly DriverDbEntry[]): void {
  const next = rows ? [...rows] : initialDrivers.map(cloneBaseDriver);
  activeDrivers.splice(0, activeDrivers.length, ...next);
  BY_ID.clear();
  BY_CODE.clear();
  for (const d of activeDrivers) {
    BY_ID.set(d.id, d);
    if (!BY_CODE.has(d.code)) BY_CODE.set(d.code, d);
  }
}

export function getDriverDbById(id: string): DriverDbEntry | undefined {
  return BY_ID.get(id);
}

export function getDriverDbByCode(code: string): DriverDbEntry | undefined {
  return BY_CODE.get(code);
}

export function getDriversByTier(tier: DriverTier): DriverDbEntry[] {
  return DRIVERS_DATABASE.filter((d) => d.tier === tier);
}

/** FIA Super Licence gate for a Formula 1 main seat: 40 points and at least 18 years old. */
export function isSuperLicenceEligible(entry: DriverDbEntry): boolean {
  return entry.superLicencePts >= 40 && entry.age >= 18;
}

/** Driver code -> uppercase surname map used by HUD & two-way Team Radio. */
export function getDynamicSurnameMap(): Record<string, string> {
  const map: Record<string, string> = {};
  for (const d of DRIVERS_DATABASE) {
    if (!map[d.code]) map[d.code] = resolveParodyAware(d.surname, d.parodySurname);
  }
  return map;
}


