import { buildInterlagosTrackProfile, INTERLAGOS_REF_LAP_SEC, INTERLAGOS_TRACK_LENGTH_M } from '../src/sim/interlagosGeometry';
import { buildBahrainTrackProfile } from '../src/sim/bahrainGeometry';
import { buildAustriaTrackProfile } from '../src/sim/austriaGeometry';
import { buildMelbourneTrackProfile } from '../src/sim/melbourneGeometry';
import { buildShanghaiTrackProfile } from '../src/sim/shanghaiGeometry';
import { buildSuzukaTrackProfile } from '../src/sim/suzukaGeometry';
import { buildBarcelonaTrackProfile } from '../src/sim/barcelonaGeometry';
import { buildJeddahTrackProfile } from '../src/sim/jeddahGeometry';
import { buildMiamiTrackProfile } from '../src/sim/miamiGeometry';
import { buildMonacoTrackProfile } from '../src/sim/monacoGeometry';
import { buildMontrealTrackProfile } from '../src/sim/montrealGeometry';
import { buildSilverstoneTrackProfile } from '../src/sim/silverstoneGeometry';
import { buildSpaTrackProfile } from '../src/sim/spaGeometry';
import { buildHungaroringTrackProfile } from '../src/sim/hungaroringGeometry';
import { buildZandvoortTrackProfile } from '../src/sim/zandvoortGeometry';
import { buildMonzaTrackProfile } from '../src/sim/monzaGeometry';
import { buildMadridTrackProfile } from '../src/sim/madridGeometry';
import { buildBakuTrackProfile, BAKU_REF_LAP_SEC, BAKU_TRACK_LENGTH_M } from '../src/sim/bakuGeometry';
import { buildSingaporeTrackProfile, SINGAPORE_REF_LAP_SEC, SINGAPORE_TRACK_LENGTH_M } from '../src/sim/singaporeGeometry';
import { buildAustinTrackProfile, AUSTIN_REF_LAP_SEC, AUSTIN_TRACK_LENGTH_M } from '../src/sim/austinGeometry';
import { buildMexicoTrackProfile, MEXICO_REF_LAP_SEC, MEXICO_TRACK_LENGTH_M } from '../src/sim/mexicoGeometry';
import { createRaceAI, type AICarFrame, type AIDecision } from '../src/sim/driverAI';
import { createF1Physics } from '../src/sim/f1Physics';
import { createWeatherSystem, getCircuitSurface } from '../src/sim/weather';
import { evaluateTeamStrategy, chooseRedFlagTyre } from '../src/sim/teamStrategy';
import { createAiRacePlan, findAiRaceEngineer, type AiRacePlan } from '../src/sim/aiRacePlan';
import { createRaceRules } from '../src/sim/raceRules';
import { createRaceDirector } from '../src/sim/raceDirector';
import { createWeekendController } from '../src/sim/weekend';
import { ACTIVE_REGULATIONS, computeRaceLaps } from '../src/config/regulations';
import type {
  DriverCharacter,
  DriverPersonality,
  DriverState,
  RaceFlag,
  TyreCompound,
  WeatherCondition,
} from '../src/types';

/**
 * Full-Stack 57-Lap Multi-Condition Bahrain GP Simulation & Balance Auditor.
 *
 * Exercises EVERY real gameplay module together (all 22 cars, 11 teams, Auto-Manager,
 * Team Strategy, Weather Radar, F1 Physics, Race AI, Pit Stops + Double-Stack,
 * Race Rules SC/VSC/Red Flag, FIA Race Director, Weekend Q1/Q2/Q3) across:
 *   1. DRY 57-Lap GP
 *   2. MIXED CROSSOVER 57-Lap GP (Dry -> Rain -> Storm -> Drying -> Dry)
 *   3. HEAVY WET / STORM 57-Lap GP
 *   4. FULL WEEKEND (FP1..FP3 -> Q1..Q3 -> 57-Lap GP)
 */

// Multi-circuit audit: run with `node scratch/full-race-audit.mjs --circuit=<id>` (or legacy flags
// `--austria`, `--melbourne`, `--shanghai`).
interface AuditCircuitConfig {
  lengthM: number;
  refLapSec: number;
  climateKey: string;
  title: string;
  /** Average dry stops per car: real 2023-2026 dry races (OpenF1 stints), lowest race - 0.2 .. highest race + 0.3, never below 0.95. */
  dryStops: [number, number];
  dryFl: [number, number];
  wetFl: [number, number];
  build: () => ReturnType<typeof buildBahrainTrackProfile>;
}
const AUDIT_CIRCUITS: Record<string, AuditCircuitConfig> = {
  bahrain: {
    lengthM: 5412,
    refLapSec: 97.5,
    climateKey: 'bahrain',
    title: 'BAHRAIN',
    dryStops: [1.85, 2.95],
    dryFl: [89, 98],
    wetFl: [103, 116],
    build: buildBahrainTrackProfile,
  },
  austria: {
    lengthM: 4326,
    refLapSec: 66.8,
    climateKey: 'austria',
    title: 'AUSTRIA / RED BULL RING',
    dryStops: [1.75, 3.5],
    dryFl: [61.5, 70.5],
    wetFl: [73, 88],
    build: buildAustriaTrackProfile,
  },
  melbourne: {
    lengthM: 5278,
    refLapSec: 79.8,
    climateKey: 'melbourne',
    title: 'AUSTRALIA / ALBERT PARK',
    dryStops: [1.35, 2.35],
    dryFl: [73.5, 85.5],
    wetFl: [86, 106],
    build: buildMelbourneTrackProfile,
  },
  shanghai: {
    lengthM: 5451,
    refLapSec: 99.5,
    climateKey: 'shanghai',
    title: 'CHINA / SHANGHAI INTERNATIONAL CIRCUIT',
    dryStops: [1.1, 2.4],
    dryFl: [88, 104],
    wetFl: [115, 145],
    build: buildShanghaiTrackProfile,
  },
  suzuka: {
    lengthM: 5807,
    refLapSec: 96.5,
    climateKey: 'suzuka',
    title: 'JAPAN / SUZUKA INTERNATIONAL RACING COURSE',
    dryStops: [0.95, 2.35],
    dryFl: [85, 101],
    wetFl: [106, 138],
    build: buildSuzukaTrackProfile,
  },
  barcelona: {
    lengthM: 4657,
    refLapSec: 79.5,
    climateKey: 'barcelona',
    title: 'SPAIN / CIRCUIT DE BARCELONA-CATALUNYA',
    dryStops: [1.9, 3.25],
    dryFl: [72, 83],
    wetFl: [85, 106],
    build: buildBarcelonaTrackProfile,
  },
  jeddah: {
    lengthM: 6174,
    refLapSec: 95.8,
    climateKey: 'jeddah',
    title: 'SAUDI ARABIA / JEDDAH CORNICHE CIRCUIT',
    dryStops: [0.95, 1.5],
    dryFl: [86, 98],
    wetFl: [103, 134],
    build: buildJeddahTrackProfile,
  },
  miami: {
    lengthM: 5412,
    refLapSec: 94.8,
    climateKey: 'miami',
    title: 'USA / MIAMI INTERNATIONAL AUTODROME',
    dryStops: [0.95, 1.7],
    dryFl: [85, 97],
    wetFl: [102, 132],
    build: buildMiamiTrackProfile,
  },
  monaco: { lengthM: 3337, refLapSec: 77.0, climateKey: 'monaco', title: 'MONACO / CIRCUIT DE MONACO', dryStops: [0.95, 2.35], dryFl: [70, 79], wetFl: [85, 108], build: buildMonacoTrackProfile },
  montreal: {
    lengthM: 4361,
    refLapSec: 78.0,
    climateKey: 'montreal',
    title: 'CANADA / CIRCUIT GILLES VILLENEUVE',
    dryStops: [1.35, 2.1],
    dryFl: [70, 81],
    wetFl: [84, 108],
    build: buildMontrealTrackProfile,
  },
  silverstone: {
    lengthM: 5891,
    refLapSec: 93.5,
    climateKey: 'silverstone',
    title: 'UK / SILVERSTONE CIRCUIT',
    dryStops: [1.15, 2.5],
    dryFl: [84, 96],
    wetFl: [102, 134],
    build: buildSilverstoneTrackProfile,
  },
  spa: {
    lengthM: 7004,
    refLapSec: 110.5,
    climateKey: 'spa',
    title: 'BELGIUM / CIRCUIT DE SPA-FRANCORCHAMPS',
    dryStops: [1.15, 2.3],
    dryFl: [99, 114],
    wetFl: [120, 158],
    build: buildSpaTrackProfile,
  },
  hungaroring: {
    lengthM: 4381,
    refLapSec: 83.2,
    climateKey: 'hungaroring',
    title: 'HUNGARY / HUNGARORING',
    dryStops: [1.25, 2.45],
    dryFl: [75, 86],
    wetFl: [91, 118],
    build: buildHungaroringTrackProfile,
  },
  zandvoort: {
    lengthM: 4259,
    refLapSec: 76.0,
    climateKey: 'zandvoort',
    title: 'NETHERLANDS / CIRCUIT ZANDVOORT',
    dryStops: [1.1, 3.55],
    dryFl: [67, 78],
    wetFl: [83, 103],
    build: buildZandvoortTrackProfile,
  },
  monza: {
    lengthM: 5793,
    refLapSec: 84.7,
    climateKey: 'monza',
    title: 'ITALY / AUTODROMO NAZIONALE MONZA',
    dryStops: [0.95, 1.9],
    dryFl: [79, 88],
    wetFl: [95, 128],
    build: buildMonzaTrackProfile,
  },
  madrid: {
    lengthM: 5414,
    refLapSec: 100.1,
    climateKey: 'madrid',
    title: 'SPAIN / MADRID STREET CIRCUIT',
    dryStops: [1.0, 1.5],
    dryFl: [90, 104],
    wetFl: [112, 142],
    build: buildMadridTrackProfile,
  },
  baku: {
    lengthM: BAKU_TRACK_LENGTH_M,
    refLapSec: BAKU_REF_LAP_SEC,
    climateKey: 'baku',
    title: 'AZERBAIJAN / BAKU CITY CIRCUIT',
    dryStops: [0.95, 1.6],
    dryFl: [102, 109],
    wetFl: [123, 148],
    build: buildBakuTrackProfile,
  },
  singapore: {
    lengthM: SINGAPORE_TRACK_LENGTH_M,
    refLapSec: SINGAPORE_REF_LAP_SEC,
    climateKey: 'singapore',
    title: 'SINGAPORE / MARINA BAY STREET CIRCUIT',
    dryStops: [0.95, 1.65],
    dryFl: [93, 100],
    wetFl: [112, 137],
    build: buildSingaporeTrackProfile,
  },
  interlagos: {
    lengthM: INTERLAGOS_TRACK_LENGTH_M,
    refLapSec: INTERLAGOS_REF_LAP_SEC,
    climateKey: 'interlagos',
    title: 'SAO PAULO / INTERLAGOS',
    // Dry 2025 race: 36 stops by 18 cars = 2.0 (F1.com), +-25%. The 2026 stop counts do not apply: rain forced most of them.
    dryStops: [1.5, 2.5],
    dryFl: [70.5, 75.5],
    wetFl: [80, 102],
    build: buildInterlagosTrackProfile,
  },
  austin: {
    lengthM: AUSTIN_TRACK_LENGTH_M,
    refLapSec: AUSTIN_REF_LAP_SEC,
    climateKey: 'austin',
    title: 'UNITED STATES / CIRCUIT OF THE AMERICAS',
    dryStops: [0.95, 2.1],
    dryFl: [95.5, 100.5],
    wetFl: [110, 135],
    build: buildAustinTrackProfile,
  },
  mexico: {
    lengthM: MEXICO_TRACK_LENGTH_M,
    refLapSec: MEXICO_REF_LAP_SEC,
    climateKey: 'mexico',
    title: 'MEXICO CITY / HERMANOS RODRIGUEZ',
    dryStops: [1.0, 2.2],
    dryFl: [77.0, 82.0],
    wetFl: [86, 106],
    build: buildMexicoTrackProfile,
  },
};
const circuitFlag = process.argv.find((a) => a.startsWith('--circuit='))?.slice('--circuit='.length);
const AUDIT_ID =
  circuitFlag && AUDIT_CIRCUITS[circuitFlag]
    ? circuitFlag
    : process.argv.includes('--melbourne')
      ? 'melbourne'
      : process.argv.includes('--shanghai')
        ? 'shanghai'
        : process.argv.includes('--austria')
          ? 'austria'
          : 'bahrain';
const ACTIVE_AUDIT = AUDIT_CIRCUITS[AUDIT_ID];
const TRACK_LEN = ACTIVE_AUDIT.lengthM;
const REF_LAP_SEC = ACTIVE_AUDIT.refLapSec;
const CLIMATE_KEY = ACTIVE_AUDIT.climateKey;
const WEAR_SCALE = (97.5 / REF_LAP_SEC) * getCircuitSurface(CLIMATE_KEY).abrasionMult; // per-second tyre wear calibrated to circuit lap & real asphalt abrasiveness
const TRACK_TITLE = ACTIVE_AUDIT.title;
const track = ACTIVE_AUDIT.build();
const TOTAL_LAPS = computeRaceLaps(TRACK_LEN, ACTIVE_REGULATIONS);
const SF_T = 0.06;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const lapFracFromSf = (t: number) => (((t - SF_T) % 1) + 1) % 1;

const p = (s: number, c: number, a: number, d: number, lc: number, tu: number, ap: number): DriverPersonality => ({
  skill: s, consistency: c, aggression: a, defending: d, lineCuriosity: lc, trackUse: tu, apexStyle: ap,
});
const ch = (isStar: boolean, ego: number, commSkill: number, temperament: DriverCharacter['temperament']): DriverCharacter => ({
  isStar, ego, commSkill, temperament,
});

function create22Drivers(): DriverState[] {
  const specs: [string, string, number, number, TyreCompound, DriverPersonality, DriverCharacter][] = [
    ['RUS', 'MER', 63, 2, 'MEDIUM', p(0.91, 0.91, 0.76, 0.78, 0.76, 0.84, -0.1), ch(true, 0.8, 0.88, 'CALCULATED')],
    ['ANT', 'MER', 12, 1, 'SOFT', p(0.93, 0.88, 0.84, 0.8, 0.78, 0.88, 0.25), ch(true, 0.72, 0.82, 'FIERY')],
    ['LEC', 'FER', 16, 4, 'SOFT', p(0.91, 0.86, 0.84, 0.78, 0.76, 0.92, 0.25), ch(true, 0.84, 0.8, 'FIERY')],
    ['HAM', 'FER', 44, 5, 'SOFT', p(0.9, 0.92, 0.72, 0.82, 0.8, 0.86, 0.45), ch(true, 0.86, 0.9, 'CALCULATED')],
    ['VER', 'RBR', 3, 3, 'SOFT', p(0.95, 0.92, 0.88, 0.86, 0.72, 0.9, 0.35), ch(true, 0.92, 0.72, 'FIERY')],
    ['HAD', 'RBR', 6, 8, 'MEDIUM', p(0.82, 0.81, 0.82, 0.72, 0.66, 0.8, -0.05), ch(false, 0.62, 0.7, 'FIERY')],
    ['NOR', 'MCL', 1, 6, 'MEDIUM', p(0.92, 0.91, 0.74, 0.76, 0.84, 0.84, 0.15), ch(true, 0.74, 0.88, 'CALCULATED')],
    ['PIA', 'MCL', 81, 7, 'MEDIUM', p(0.88, 0.9, 0.68, 0.76, 0.7, 0.8, -0.05), ch(false, 0.64, 0.92, 'ICEMAN')],
    ['LAW', 'RBS', 30, 9, 'MEDIUM', p(0.81, 0.82, 0.82, 0.76, 0.66, 0.8, -0.1), ch(false, 0.62, 0.72, 'FIERY')],
    ['LIN', 'RBS', 41, 10, 'SOFT', p(0.79, 0.79, 0.8, 0.7, 0.68, 0.82, 0.15), ch(false, 0.52, 0.76, 'FIERY')],
    ['GAS', 'ALP', 10, 11, 'SOFT', p(0.81, 0.84, 0.74, 0.76, 0.7, 0.78, -0.15), ch(false, 0.68, 0.78, 'CALCULATED')],
    ['COL', 'ALP', 43, 12, 'MEDIUM', p(0.78, 0.79, 0.76, 0.7, 0.64, 0.76, -0.1), ch(false, 0.5, 0.78, 'TEAM_PLAYER')],
    ['OCO', 'HAA', 31, 13, 'HARD', p(0.79, 0.84, 0.78, 0.84, 0.68, 0.76, 0.0), ch(false, 0.74, 0.72, 'FIERY')],
    ['BEA', 'HAA', 87, 14, 'MEDIUM', p(0.78, 0.8, 0.8, 0.68, 0.66, 0.78, 0.15), ch(false, 0.5, 0.8, 'TEAM_PLAYER')],
    ['HUL', 'AUD', 27, 15, 'MEDIUM', p(0.81, 0.87, 0.68, 0.78, 0.76, 0.8, 0.25), ch(false, 0.6, 0.86, 'ICEMAN')],
    ['BOR', 'AUD', 5, 16, 'MEDIUM', p(0.78, 0.84, 0.7, 0.7, 0.66, 0.76, 0.1), ch(false, 0.44, 0.78, 'TEAM_PLAYER')],
    ['SAI', 'WIL', 55, 17, 'MEDIUM', p(0.84, 0.88, 0.68, 0.82, 0.78, 0.78, 0.1), ch(false, 0.72, 0.94, 'CALCULATED')],
    ['ALB', 'WIL', 23, 18, 'MEDIUM', p(0.81, 0.86, 0.66, 0.78, 0.74, 0.76, 0.05), ch(false, 0.54, 0.88, 'TEAM_PLAYER')],
    ['ALO', 'AST', 14, 19, 'HARD', p(0.85, 0.92, 0.76, 0.94, 0.92, 0.86, 0.5), ch(true, 0.9, 0.84, 'FIERY')],
    ['STR', 'AST', 18, 20, 'HARD', p(0.72, 0.75, 0.7, 0.64, 0.5, 0.76, -0.3), ch(false, 0.52, 0.62, 'ICEMAN')],
    ['PER', 'CAD', 11, 21, 'HARD', p(0.8, 0.84, 0.7, 0.86, 0.78, 0.78, 0.3), ch(false, 0.62, 0.82, 'TEAM_PLAYER')],
    ['BOT', 'CAD', 77, 22, 'HARD', p(0.78, 0.88, 0.58, 0.72, 0.72, 0.76, 0.1), ch(false, 0.48, 0.88, 'TEAM_PLAYER')],
  ];
  return specs.map(([code, teamShort, num, gPos, tyre, pers, chara], id) => ({
    id,
    code,
    teamShort,
    teamColor: '#00d2ff',
    number: num,
    isPlayer: id < 2,
    gridPosition: gPos,
    position: gPos,
    gapSeconds: (gPos - 1) * 0.2,
    tyre,
    tyreLife: 100,
    tyreTemp: 87,
    ersSoc: 100,
    aeroMode: 'AUTO',
    ersMode: 'BALANCED',
    paceMode: 'STANDARD',
    fuelMode: 'BALANCED',
    tactics: { overtake: 'MED', defend: true, avoidKerbs: false, holdPosition: false },
    pendingPitCompound: 'MEDIUM',
    pitRequested: false,
    usedCompounds: [tyre],
    unservedPenaltySec: 0,
    totalPenaltySec: 0,
    overtakeEligible: false,
    inPit: false,
    pitTimerSec: 0,
    dsq: false,
    dnf: false,
    repairRequested: false,
    damage: { frontWing: 100, rearWing: 100, floor: 100, sidepods: 100, suspension: 100, powerUnit: 100 },
    livery: { primary: '#111', secondary: '#222', accent: '#333' },
    personality: pers,
    character: chara,
    emotion: { stability: 75, mood: 'FOCUSED' },
  }));
}

interface AuditReport {
  name: string;
  lapsDone: number;
  winner: string;
  p1TimeMin: number;
  p22GapSec: number;
  fastestLapSec: number;
  avgLapSec: number;
  minFuelEndKg: number;
  dryDsqCount: number;
  dnfCount: number;
  avgPitsPerCar: number;
  maxPitsOneCar: number;
  minPitsOneCar: number;
  doubleStacks: number;
  wrongTyreLaps: number;
  scTriggers: number;
  vscTriggers: number;
  tlPenalties: number;
  colPenalties: number;
  nfaCount: number;
  overtakes: number;
  verPos: number;
  norPos: number;
  anomalies: string[];
}

function runFull57LapAudit(
  name: string,
  mode: 'DRY' | 'MIXED_CROSSOVER' | 'FULL_WET',
  gridOrderOverride?: number[],
  setupFactors?: number[],
): AuditReport {
  const drivers = create22Drivers();
  const n = drivers.length;
  if (gridOrderOverride) {
    gridOrderOverride.forEach((carId, r) => {
      drivers[carId].gridPosition = r + 1;
      drivers[carId].position = r + 1;
    });
  }

  const weather = createWeatherSystem(CLIMATE_KEY, REF_LAP_SEC);
  if (mode === 'DRY') {
    for (let lp = 0; lp < 65; lp += 15) weather.setForcedCondition('CLEAR', lp);
    weather.setForcedCondition('CLEAR', 1);
  } else if (mode === 'FULL_WET') {
    for (let lp = 0; lp < 65; lp += 15) weather.setForcedCondition('HEAVY_RAIN', lp);
    weather.setForcedCondition('HEAVY_RAIN', 1);
  } else {
    for (let lp = 0; lp < 65; lp += 15) weather.setForcedCondition('CLEAR', lp);
    weather.setForcedCondition('CLEAR', 1);
    // Dry -> rain -> storm -> dry at laps 16/24/35/42 (scaled for shorter races). Only the timeline is
    // scripted: the track wets and dries at its natural pace and the radar sees each front coming.
    weather.setForcedCondition('LIGHT_RAIN', Math.min(16, Math.round(TOTAL_LAPS * 0.28)), true);
    weather.setForcedCondition('HEAVY_RAIN', Math.min(24, Math.round(TOTAL_LAPS * 0.42)), true);
    weather.setForcedCondition('CLOUDY', Math.min(35, Math.round(TOTAL_LAPS * 0.61)), true);
    weather.setForcedCondition('CLEAR', Math.min(42, Math.round(TOTAL_LAPS * 0.74)), true);
  }

  const initWx = weather.getSnapshot(1);
  const racePlans: AiRacePlan[] = [];
  for (let i = 0; i < n; i++) {
    const gPos = drivers[i].gridPosition;
    const mate = drivers.find((o) => o.id < i && o.teamShort === drivers[i].teamShort);
    racePlans[i] = createAiRacePlan(
      drivers[i], gPos, findAiRaceEngineer(drivers[i].code, drivers[i].teamShort)?.ratings.strategyCalls,
      `${CLIMATE_KEY}:${mode}`, false, mate && racePlans[mate.id].template,
    );
    drivers[i].tyre =
      initWx.recommendedTyre === 'WET'
        ? 'WET'
        : initWx.recommendedTyre === 'INTER'
          ? 'INTER'
          : racePlans[i].startCompound;
    drivers[i].usedCompounds = [drivers[i].tyre];
  }

  const physics = createF1Physics(n, TRACK_LEN);
  let scTriggers = 0;
  let vscTriggers = 0;
  let tlPenalties = 0;
  let colPenalties = 0;
  let nfaCount = 0;
  let flag: RaceFlag = 'GREEN';
  let scRestartBoostTimer = 0;

  const rules = createRaceRules(
    {
      onFlagChange(f) {
        const prev = flag;
        flag = f;
        if (f === 'SC') scTriggers++;
        if (f === 'VSC') vscTriggers++;
        if (f === 'GREEN' && (prev === 'SC' || prev === 'SC_IN' || prev === 'VSC' || prev === 'VSC_ENDING')) {
          scRestartBoostTimer = 12;
        }
        if (f === 'RED') {
          const wxNow = weather.getSnapshot(Math.max(...carLaps));
          for (const d of drivers) {
            if (d.dnf) continue;
            const rem = Math.max(1, TOTAL_LAPS - carLaps[d.id]);
            const chosen = chooseRedFlagTyre(d, rem, wxNow, !rules.checkMandatoryTyres(d.usedCompounds));
            d.tyre = chosen;
            d.tyreLife = 100;
            if (!d.usedCompounds.includes(chosen)) d.usedCompounds.push(chosen);
            physics.onPitComplete(d.id, chosen);
          }
          rules.resumeFromRedFlag();
        }
      },
      onGripChange() {},
      onRedResumeReady() {
        rules.resumeFromRedFlag();
      },
    },
    ACTIVE_REGULATIONS,
    TRACK_LEN,
  );
  rules.triggerFlag('GREEN');

  const rd = createRaceDirector(n, {
    onNotice(dec) {
      if (dec.stage === 'NFA') nfaCount++;
    },
    onPenaltyApplied(carId, sec, dec) {
      drivers[carId].unservedPenaltySec += sec;
      drivers[carId].totalPenaltySec += sec;
      if (dec.offence === 'TRACK LIMITS') tlPenalties++;
      else colPenalties++;
    },
    onWarningsUpdated(carId, w) {
      ai.setWarnings(carId, w);
    },
  });

  const carLaps = new Int32Array(n).fill(1);
  const ai = createRaceAI(
    track,
    drivers.map((d) => d.personality),
    {
      onTrackLimit(car, forcedOff, evasive) {
        if (process.env.AUDIT_DEBUG_TL) {
          const st = ai.getStatus(car);
          console.log(
            `  [TL] lap=${carLaps[car]} t=${carT[car].toFixed(4)} lane=${carLane[car].toFixed(2)} v=${carSpeed[car].toFixed(0)} forced=${forcedOff} evasive=${evasive} mode=${st.mode} warn=${st.warnings}`,
          );
        }
        rd.reportTrackLimit({
          carId: car,
          code: drivers[car].code,
          teamShort: drivers[car].teamShort,
          lap: carLaps[car],
          forcedOff,
          evasive,
          flag,
        });
      },
    },
  );

  const carT = new Float64Array(n);
  const carLane = new Float64Array(n);
  const carLaneVel = new Float64Array(n);
  const carLaneAcc = new Float64Array(n);
  const carFiltered = new Float64Array(n);
  const carSpeed = new Float64Array(n);
  const carAccel = new Float64Array(n);
  const crossedLaunch = new Uint8Array(n);
  const pitCountdown = new Float64Array(n);
  const pitEnteredAt = new Float64Array(n).fill(-999);
  const pitCounts = new Int32Array(n);
  const lapElapsed = new Float64Array(n);
  const lapClean = new Uint8Array(n);
  const prevRank = Array.from({ length: n }, (_, i) => i);
  const contactCd = new Map<number, number>();
  const validLapTimes: number[] = [];
  let fastestLapSec = Infinity;
  let overtakes = 0;
  let doubleStacks = 0;
  let wrongTyreTicks = 0;
  let rainScCd = 0;

  for (let i = 0; i < n; i++) {
    const slot = drivers[i].gridPosition - 1;
    carT[i] = (1 + SF_T - (14 + slot * 8 + 2.65) / track.length) % 1;
    carLane[i] = slot % 2 === 0 ? -2.4 : 2.4;
    carFiltered[i] = carLane[i];
  }

  const frames: AICarFrame[] = Array.from({ length: n }, () => ({ t: 0, lane: 0, speedKmh: 0, baseKmh: 0, tyreLife: 100 }));
  const decs: AIDecision[] = Array.from({ length: n }, () => ({ targetLane: 0, speedFactor: 1, lateralRate: 3.5 }));

  const h = 0.1; // 10Hz synchronized simulation step (fast enough to run 4 full 57-lap races in ~4s!)
  let tSec = 0;

  while (Math.max(...carLaps) <= TOTAL_LAPS && tSec < 9000) {
    tSec += h;
    const leaderLap = Math.max(...carLaps);

    if (scRestartBoostTimer > 0) scRestartBoostTimer = Math.max(0, scRestartBoostTimer - h);
    rules.tick(h, h, leaderLap, false);
    if (flag !== 'CHEQUERED') rd.tick(h);
    weather.step(h, leaderLap);
    const wx = weather.getSnapshot(leaderLap);
    rules.setGrip(wx.waterDepthMm >= 0.55 ? 'LOW_GRIP' : 'NORMAL');

    if (rainScCd > 0) rainScCd = Math.max(0, rainScCd - h);
    if (wx.waterDepthMm >= 3.92 && wx.rainIntensity >= 0.88 && flag === 'GREEN' && rainScCd <= 0) {
      rainScCd = 420;
      rules.triggerFlag('SC');
    }

    physics.step(
      h,
      drivers.map((d, idx) => {
        const baseKmh = track.getTargetSpeedKmh(carT[idx]);
        const cornerW = clamp((285 - baseKmh) / 150, 0, 1);
        const wetFactor = weather.getWetTyreFactor(d.tyre);
        return {
          t: carT[idx],
          lane: carLane[idx],
          idealLane: track.getIdealLaneAt(carT[idx]),
          speedKmh: carSpeed[idx],
          accelMs2: carAccel[idx],
          cornerW,
          tyre: d.tyre,
          tyreLife: d.tyreLife,
          paceMode: d.paceMode,
          fuelMode: d.fuelMode,
          inPit: d.inPit,
          flag,
          waterDepthMm: wx.waterDepthMm,
          trackTempC: wx.trackTempC,
          wetSpeedMult: wetFactor.speedMult,
          wetWearMult: wetFactor.wearMult,
          wetTempBias: wetFactor.tempBias,
          damage: d.damage,
          dnf: d.dnf,
        };
      }),
    );

    const allowedAero = rules.getAllowedAero();
    const overtakeEnabled = rules.isOvertakeEnabled(leaderLap);

    // Strategy + Tyre Wear + ERS + Speed calculation (ALL 22 cars including Player Auto-Manager!)
    for (let i = 0; i < n; i++) {
      const d = drivers[i];
      if (d.dnf) continue;
      const phys = physics.getCar(i);
      const inStraight = track.isStraightAt(carT[i]);

      // Wrong-tyre duration: slicks well past the crossover, or wets on a dry line
      const isWetT = d.tyre === 'INTER' || d.tyre === 'WET';
      if ((!isWetT && wx.waterDepthMm >= 1.0) || (isWetT && wx.waterDepthMm < 0.2)) {
        wrongTyreTicks += h;
      }

      // Pit stop service simulation (realistic ~22.5s pit loss + penalty + wing repair)
      if (d.inPit) {
        pitCountdown[i] -= h;
        carSpeed[i] = 80;
        if (pitCountdown[i] <= 0) {
          d.inPit = false;
          d.pitRequested = false;
          d.tyre = d.pendingPitCompound;
          d.tyreLife = 100;
          d.tyreTemp = 76;
          if (!d.usedCompounds.includes(d.tyre)) d.usedCompounds.push(d.tyre);
          if (d.repairRequested) {
            d.damage.frontWing = 100;
            d.damage.rearWing = Math.max(92, d.damage.rearWing);
            d.repairRequested = false;
          }
          if (d.unservedPenaltySec > 0) {
            rd.markPenaltiesServed(i, carLaps[i]);
            d.unservedPenaltySec = 0;
          }
          physics.onPitComplete(i, d.tyre);
          pitCounts[i]++;
        }
        continue;
      }

      // Evaluate full Team Strategy (AI teams + Player Auto-Manager)
      const strat = evaluateTeamStrategy(i, drivers, {
        lap: carLaps[i],
        totalLaps: TOTAL_LAPS,
        flag,
        overtakeEnabled,
        inStraight,
        slipstreamKmh: phys.slipstreamKmh,
        carcassTemp: phys.carcassTemp,
        blistering: phys.blistering,
        fuelKg: phys.fuelKg,
        weather: wx,
        mustUseSecondDry: !rules.checkMandatoryTyres(d.usedCompounds),
        isBusyInPit: d.inPit || d.pitRequested,
        scRestartBoost: scRestartBoostTimer > 0,
        racePlan: racePlans[i],
        lapsToPitEntry: (((0.98 - carT[i]) % 1) + 1) % 1,
        lapSec: REF_LAP_SEC,
        pitLossSec: 22.5,
      });
      d.ersMode = strat.ersMode;
      d.paceMode = strat.paceMode;
      d.fuelMode = strat.fuelMode;
      d.aeroMode = strat.aeroMode;
      d.tactics = strat.tactics;
      if (strat.shouldPit) {
        d.pitRequested = true;
        d.pendingPitCompound = strat.pitCompound;
        d.repairRequested = strat.repairWing;
      }

      // Check pit entry window around 0.992 (pit lane crosses SF_T = 0.06 -> increment lap!)
      if (d.pitRequested && carT[i] >= 0.985) {
        // Real double-stack = trailing teammate reaches the pit entry within ~3.5 s of the leading teammate
        // (i.e. arrives in the box before the ~2.5-3 s tyre change finishes -> must queue).
        const mateInBoxWindow = drivers.some(
          (m) => m.id !== i && m.teamShort === d.teamShort && m.inPit && tSec - pitEnteredAt[m.id] < 3.5,
        );
        if (mateInBoxWindow) doubleStacks++;
        d.inPit = true;
        pitEnteredAt[i] = tSec;
        pitCountdown[i] = 22.5 + d.unservedPenaltySec + (d.repairRequested ? 5.5 : 0) + (mateInBoxWindow ? 3.5 : 0);
        carT[i] = 0.088;
        carLaps[i]++;
        lapElapsed[i] = 0;
        lapClean[i] = 0;
        continue;
      }

      // ERS & Tyre Wear (exact same equations as main.ts!)
      lapElapsed[i] += h;
      if (d.ersMode === 'HARVEST') d.ersSoc = Math.min(100, d.ersSoc + 0.55 * 0.15);
      else if (d.ersMode === 'BALANCED')
        d.ersSoc = Math.max(0, Math.min(100, d.ersSoc + (inStraight ? -0.15 : 0.2) * 0.15));
      else if (d.ersMode === 'ATTACK') d.ersSoc = Math.max(0, d.ersSoc - 0.45 * 0.15);
      else if (d.ersMode === 'MOM') d.ersSoc = Math.max(0, d.ersSoc - 0.85 * 0.15);

      const baseWearPerSec =
        d.tyre === 'SOFT' ? 0.049 : d.tyre === 'MEDIUM' ? 0.034 : d.tyre === 'HARD' ? 0.024 : d.tyre === 'INTER' ? 0.028 : 0.022;
      const paceWearMult = d.paceMode === 'PUSH' ? 1.38 : d.paceMode === 'STANDARD' ? 1.0 : 0.7;
      const kerbWearMult = d.tactics.avoidKerbs ? 0.88 : 1.0;
      d.tyreLife = Math.max(5, d.tyreLife - baseWearPerSec * WEAR_SCALE * paceWearMult * kerbWearMult * phys.wearMultiplier * h);
      d.tyreTemp = phys.carcassTemp;

      const wantStraightAero = d.aeroMode === 'X' || (d.aeroMode === 'AUTO' && inStraight);
      const frontAero = allowedAero !== 'OFF' && wantStraightAero ? 1 : 0;
      const rearAero = allowedAero === 'FULL' && wantStraightAero ? 1 : 0;
      const skillFactor = 1 + (d.personality.skill - 0.85) * 0.046;
      const paceFactor = d.paceMode === 'PUSH' ? 1.014 : d.paceMode === 'CONSERVE' ? 0.986 : 1.0;
      const kerbPace = d.tactics.avoidKerbs ? 0.994 : 1.0;
      const setupF = setupFactors?.[i] ?? 1.0;
      const speedScale = skillFactor * paceFactor * kerbPace * setupF * phys.speedMultiplier;
      let straightBoost = 0;
      if (frontAero && rearAero) straightBoost += 7.5 * phys.speedMultiplier;
      else if (frontAero) straightBoost += 3.5 * phys.speedMultiplier;
      if ((d.ersMode === 'ATTACK' || d.ersMode === 'MOM') && d.ersSoc > 2) straightBoost += 4.0 * phys.speedMultiplier;

      const liveBase = Math.min(
        342,
        track.getTargetSpeedKmh(carT[i]) * speedScale + (inStraight ? straightBoost : 0) + phys.slipstreamKmh,
      );
      frames[i].t = carT[i];
      frames[i].lane = carLane[i];
      frames[i].speedKmh = carSpeed[i];
      frames[i].baseKmh = liveBase;
      frames[i].tyreLife = d.tyreLife;
      frames[i].teamShort = d.teamShort;
      frames[i].tactics = d.tactics;
      frames[i].ego = d.character.ego;
      frames[i].emotionStability = d.emotion.stability;
      frames[i].dnf = d.dnf;
      frames[i].inPit = d.inPit;
    }

    ai.step(h, frames, decs, flag, tSec, wx.waterDepthMm, false);

    for (let i = 0; i < n; i++) {
      const d = drivers[i];
      if (d.dnf || d.inPit) continue;
      const targetSpeed = frames[i].baseKmh * decs[i].speedFactor;
      const v = carSpeed[i];
      const dv = clamp(targetSpeed - v, -195 * h, Math.max(26, 118 - v * 0.26) * h);
      carSpeed[i] = v + dv;
      carAccel[i] = carAccel[i] * 0.82 + (dv / h / 3.6) * 0.18;

      carFiltered[i] += (decs[i].targetLane - carFiltered[i]) * (1 - Math.exp(-h * 6.6));
      const rawAcc = clamp((carFiltered[i] - carLane[i]) * 15.5 - carLaneVel[i] * 8.3, -14.5, 14.5);
      carLaneAcc[i] += clamp(rawAcc - carLaneAcc[i], -30 * h, 30 * h);
      carLaneVel[i] = clamp(carLaneVel[i] + carLaneAcc[i] * h, -decs[i].lateralRate, decs[i].lateralRate);
      carLane[i] += carLaneVel[i] * h;

      const prevT = carT[i];
      const nextT = (prevT + ((carSpeed[i] / 3.6) * h) / track.length) % 1;
      if (prevT < SF_T && nextT >= SF_T) {
        if (!crossedLaunch[i]) {
          crossedLaunch[i] = 1;
          lapElapsed[i] = 0;
          lapClean[i] = 1;
        } else {
          if (lapClean[i] && lapElapsed[i] > REF_LAP_SEC * 0.8 && lapElapsed[i] < REF_LAP_SEC * 1.5 && flag === 'GREEN') {
            validLapTimes.push(lapElapsed[i]);
            if (lapElapsed[i] < fastestLapSec) fastestLapSec = lapElapsed[i];
          }
          carLaps[i]++;
          lapElapsed[i] = 0;
          lapClean[i] = 1;
        }
      }
      carT[i] = nextT;
    }

    // Collision check matching raceScene.ts
    for (let i = 0; i < n; i++) {
      if (drivers[i].dnf || drivers[i].inPit) continue;
      for (let j = i + 1; j < n; j++) {
        if (drivers[j].dnf || drivers[j].inPit) continue;
        let dT = carT[j] - carT[i];
        if (dT > 0.5) dT -= 1;
        if (dT < -0.5) dT += 1;
        const dm = dT * track.length;
        const dLat = carLane[j] - carLane[i];
        if (Math.abs(dm) < 5.1 && Math.abs(dLat) < 1.9) {
          const push = (1.95 - Math.abs(dLat)) * 0.36;
          const dir = dLat >= 0 ? 1 : -1;
          carLane[i] -= dir * push;
          carLane[j] += dir * push;
          const rear = dm > 0 ? i : j;
          const front = rear === i ? j : i;
          const closing = carSpeed[rear] - carSpeed[front];
          const absLat = Math.abs(dLat);
          if (Math.abs(dm) < 4.2 && absLat <= 1.45 && closing > 15 && tSec >= 8 && flag === 'GREEN') {
            const key = i * 100 + j;
            if ((contactCd.get(key) ?? 0) <= 0 && ((absLat < 1.2 && closing > 20) || (absLat < 1.38 && closing > 30))) {
              contactCd.set(key, 80);
              if (process.env.AUDIT_DEBUG_COLL) {
                console.log(
                  `  [COL] t=${tSec.toFixed(0)}s lap=${carLaps[rear]} dm=${dm.toFixed(1)} lat=${dLat.toFixed(2)} closing=${closing.toFixed(1)} laneR=${carLane[rear].toFixed(2)} laneF=${carLane[front].toFixed(2)} tR=${carT[rear].toFixed(4)} flag=${flag}`,
                );
              }
              const sev = closing > 76 && absLat < 1.08 && Math.random() < 0.28 ? 'SEVERE' : closing > 38 && absLat < 1.26 ? 'MODERATE' : 'MINOR';
              const dmg = sev === 'SEVERE' ? 58 : sev === 'MODERATE' ? 28 : 10;
              drivers[rear].damage.frontWing = Math.max(10, drivers[rear].damage.frontWing - dmg);
              if (sev === 'SEVERE') drivers[rear].dnf = true;
              rd.reportCollision({
                offenderId: rear,
                offenderCode: drivers[rear].code,
                offenderTeam: drivers[rear].teamShort,
                victimCode: drivers[front].code,
                lap: carLaps[rear],
                severity: sev,
                kind: 'DRIVER',
                relSpeedKmh: closing,
                waterDepthMm: wx.waterDepthMm,
                offenderDnf: drivers[rear].dnf,
              });
            }
          }
        }
      }
    }
    contactCd.forEach((v, k) => contactCd.set(k, v - h));

    // Standings & Overtakes
    if (Math.round(tSec * 10) % 10 === 0) {
      const ranked = drivers
        .map((d, idx) => {
          const baseL = !crossedLaunch[idx] ? carLaps[idx] - 1 : carLaps[idx];
          const prog = baseL + lapFracFromSf(carT[idx]);
          return { d, prog: d.dnf ? -1000 + prog : prog };
        })
        .sort((a, b) => b.prog - a.prog);
      const ldrProg = ranked[0].prog;
      ranked.forEach((item, r) => {
        item.d.position = r + 1;
        item.d.gapSeconds = item.d.dnf ? 999 : Math.max(0, (ldrProg - item.prog) * REF_LAP_SEC);
      });
      if (tSec > 20) {
        const order = ranked.map((r) => r.d.id);
        for (let r = 0; r < n; r++) {
          const prevR = prevRank.indexOf(order[r]);
          if (prevR > r && !drivers[order[r]].inPit) overtakes += prevR - r;
        }
        prevRank.splice(0, n, ...order);
      }
    }
  }

  // Final DSQ & Fuel Audit
  let dryDsqCount = 0;
  let minFuelEndKg = Infinity;
  for (let i = 0; i < n; i++) {
    const d = drivers[i];
    if (!d.dnf) {
      const fKg = physics.getCar(i).fuelKg;
      if (fKg < minFuelEndKg) minFuelEndKg = fKg;
      if (!rules.checkMandatoryTyres(d.usedCompounds)) dryDsqCount++;
    }
  }

  const rankedFinal = [...drivers].sort((a, b) => a.position - b.position);
  const activeFinal = rankedFinal.filter((d) => !d.dnf);
  const p22GapSec = activeFinal.length > 1 ? activeFinal[activeFinal.length - 1].gapSeconds : 0;
  const totalPits = Array.from(pitCounts).reduce((a, b) => a + b, 0);
  const anomalies: string[] = [];

  if (dryDsqCount > 0) anomalies.push(`CRITICAL: ${dryDsqCount} car(s) violated 2-compound dry rule (DSQ)!`);
  if (minFuelEndKg <= 0.6) anomalies.push(`CRITICAL: Fuel ran empty (${minFuelEndKg.toFixed(2)}kg)!`);
  const [dryFlMin, dryFlMax] = ACTIVE_AUDIT.dryFl;
  const [wetFlMin, wetFlMax] = ACTIVE_AUDIT.wetFl;
  if (mode === 'DRY' && (fastestLapSec < dryFlMin || fastestLapSec > dryFlMax))
    anomalies.push(`PACE: Dry FL ${fastestLapSec.toFixed(2)}s outside realistic window ${dryFlMin}-${dryFlMax}s`);
  if (mode === 'FULL_WET' && (fastestLapSec < wetFlMin || fastestLapSec > wetFlMax))
    anomalies.push(`PACE: Wet FL ${fastestLapSec.toFixed(2)}s outside realistic window ${wetFlMin}-${wetFlMax}s`);
  if (totalPits / n > 4.2) anomalies.push(`STRATEGY: Excessive pit stops avg=${(totalPits / n).toFixed(1)}/car (max=${Math.max(...pitCounts)})`);
  const [dryStopsMin, dryStopsMax] = ACTIVE_AUDIT.dryStops;
  if (mode === 'DRY' && (totalPits / n < dryStopsMin || totalPits / n > dryStopsMax))
    anomalies.push(`STRATEGY: Dry stops avg=${(totalPits / n).toFixed(2)}/car outside real-race window ${dryStopsMin}-${dryStopsMax}`);
  // Wrong-compound time is judged in SECONDS (equivalent ~2 laps on Bahrain), not laps: a short
  // 66 s Red Bull Ring lap means the same 2.5 min dry-line crossover window naturally spans more laps.
  if (wrongTyreTicks / n > Math.max(REF_LAP_SEC * 1.95, 180))
    anomalies.push(`WEATHER: Cars spent avg ${(wrongTyreTicks / n / REF_LAP_SEC).toFixed(1)} laps on wrong dry/wet tyre!`);
  // Double-stack count is only anomalous when extreme: in a mixed dry->storm->dry torture race all
  // 22 cars dive for wet/dry tyres within ~2 laps, so several teams legitimately stack once.
  if (doubleStacks > 11) anomalies.push(`STRATEGY: High double-stack count (${doubleStacks})`);
  // FULL_WET deliberately forces a continuous 57-lap storm (waterDepth >= 3.92 mm every lap), so the
  // FIA "rain storm" Safety Car re-triggers each time its 420 s cooldown expires -> expected for this
  // torture scenario; only real races (Dry/Mixed/Weekend) are checked for SC spam.
  if (mode !== 'FULL_WET' && scTriggers > 4) anomalies.push(`SC SPAM: ${scTriggers} Safety Cars triggered in one race`);

  return {
    name,
    lapsDone: Math.max(...carLaps) - 1,
    winner: rankedFinal[0].code,
    p1TimeMin: tSec / 60,
    p22GapSec,
    fastestLapSec,
    avgLapSec: validLapTimes.length ? validLapTimes.reduce((a, b) => a + b, 0) / validLapTimes.length : 0,
    minFuelEndKg,
    dryDsqCount,
    dnfCount: drivers.filter((d) => d.dnf).length,
    avgPitsPerCar: totalPits / n,
    maxPitsOneCar: Math.max(...pitCounts),
    minPitsOneCar: Math.min(...pitCounts),
    doubleStacks,
    wrongTyreLaps: wrongTyreTicks / n / REF_LAP_SEC,
    scTriggers,
    vscTriggers,
    tlPenalties,
    colPenalties,
    nfaCount,
    overtakes,
    verPos: drivers[0].position,
    norPos: drivers[1].position,
    anomalies,
  };
}

function printReport(r: AuditReport) {
  console.log(`\n--- ${r.name} (${r.lapsDone} Laps, ${r.p1TimeMin.toFixed(1)} min) ---`);
  console.log(
    `  Winner=${r.winner} | VER=P${r.verPos} NOR=P${r.norPos} | P1->Last=${r.p22GapSec.toFixed(1)}s | FL=${r.fastestLapSec.toFixed(2)}s Avg=${r.avgLapSec.toFixed(2)}s`,
  );
  console.log(
    `  Pits/car=${r.avgPitsPerCar.toFixed(2)} (min ${r.minPitsOneCar} max ${r.maxPitsOneCar}, 2xStack=${r.doubleStacks}) | MinFuel=${r.minFuelEndKg.toFixed(1)}kg | DryDSQ=${r.dryDsqCount} | WrongTyre=${r.wrongTyreLaps.toFixed(1)}L/car`,
  );
  console.log(
    `  Overtakes=${r.overtakes} | DNF=${r.dnfCount} | SC=${r.scTriggers} VSC=${r.vscTriggers} | Pens: TL=${r.tlPenalties} COL=${r.colPenalties} NFA=${r.nfaCount}`,
  );
  if (r.anomalies.length === 0) {
    console.log('  STATUS: ALL METRICS BALANCED & REALISTIC ✓');
  } else {
    for (const a of r.anomalies) console.log(`  [!] ${a}`);
  }
}

console.log(
  `=== ${TRACK_TITLE} 2026 FULL-STACK ${TOTAL_LAPS}-LAP MULTI-CONDITION AUDIT (22 CARS / 11 TEAMS / AUTO-MGR) ===`,
);

// Scenario 1: Full Dry GP
printReport(runFull57LapAudit(`SCENARIO 1 · FULL ${TOTAL_LAPS}-LAP DRY GP`, 'DRY'));

// Scenario 2: Full Mixed Weather Crossover GP
printReport(runFull57LapAudit(`SCENARIO 2 · ${TOTAL_LAPS}-LAP DRY -> RAIN -> STORM -> DRY CROSSOVER`, 'MIXED_CROSSOVER'));

// Scenario 3: Full Heavy Wet / Storm GP
printReport(runFull57LapAudit(`SCENARIO 3 · ${TOTAL_LAPS}-LAP HEAVY WET / STORM GP`, 'FULL_WET'));

// Scenario 4: Full Weekend FP1..FP3 -> Q1..Q3 -> GP
const wk = createWeekendController(22, false, REF_LAP_SEC);
const wkDrivers = create22Drivers();
const wkWx = createWeatherSystem(CLIMATE_KEY).getSnapshot(1);
for (let st = 0; st < 6; st++) {
  wk.simulateRemainingSession(wkDrivers, wkWx);
  wk.advanceToNextSession();
}
const setupFactors = wkDrivers.map((_, i) => wk.getSetupPaceBonusFactor(i));
const gridOrder = wk.getStartingGridOrder();
console.log(
  `\n--- SCENARIO 4 WEEKEND QUALI: Pole=${wkDrivers[gridOrder[0]].code} P2=${wkDrivers[gridOrder[1]].code} | VER Grid=P${gridOrder.indexOf(0) + 1} (Setup ${wk.getSetupState(0).confidencePct}%) NOR Grid=P${gridOrder.indexOf(1) + 1} (Setup ${wk.getSetupState(1).confidencePct}%) ---`,
);
printReport(runFull57LapAudit(`SCENARIO 4 · FULL WEEKEND -> ${TOTAL_LAPS}-LAP GP`, 'DRY', gridOrder, setupFactors));
