import { cpus, constants as osConstants, setPriority } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import {
  ACTIVE_REGULATIONS,
  computeRaceLaps,
  computeSprintFuelKg,
  computeSprintLaps,
} from '../src/config/regulations';
import { createAiRacePlan, findAiRaceEngineer, type AiRacePlan } from '../src/sim/aiRacePlan';
import { buildAustriaTrackProfile } from '../src/sim/austriaGeometry';
import { buildBahrainTrackProfile } from '../src/sim/bahrainGeometry';
import { buildMelbourneTrackProfile } from '../src/sim/melbourneGeometry';
import { buildShanghaiTrackProfile } from '../src/sim/shanghaiGeometry';
import { buildSilverstoneTrackProfile } from '../src/sim/silverstoneGeometry';
import { createF1Physics, type CarPhysicsInput } from '../src/sim/f1Physics';
import { createRaceRules } from '../src/sim/raceRules';
import {
  buildWeatherProfileFromSystem,
  generateStrategyPresets,
  type ActiveRaceStrategyPlan,
} from '../src/sim/raceStrategyPlanner';
import {
  DEFAULT_STRATEGY_POLICY,
  STRATEGY_POLICY_BOUNDS,
  TRAINED_STRATEGY_POLICY,
  type StrategyPolicyGenome,
} from '../src/sim/strategyPolicy';
import {
  applyPlayerPlan,
  evaluateTeamStrategy,
  getNextPlannedStop,
  stopFulfilsPlan,
  type PlannedStop,
  type StrategyContext,
} from '../src/sim/teamStrategy';
import { createWeatherSystem, getCircuitSurface } from '../src/sim/weather';
import type { DriverCharacter, DriverPersonality, DriverState, RaceFlag } from '../src/types';

/**
 * Headless strategy trainer (diagonal CMA-ES) for the 11 AI pitwalls and the player's AUTO mode.
 *
 * Six races per seed: Bahrain dry (high deg), Austria dry (low deg, short lap), Melbourne/Silverstone with
 * gradual rain and drying, Bahrain with a late Safety Car, Austria with a late VSC, and a dry ~100 km Sprint.
 * Half of the teams run the candidate against the default policy, which makes undercuts, covers and split
 * stops count. The two APX cars always run the candidate in AUTO: VER with an active race plan, NOR without.
 *
 * Fitness is in seconds of race time (scaled to a 90 s lap) minus penalties for illegal races, empty tanks,
 * Sprint stops, double stacks, PUSH/CONSERVE flip-flopping and drifting away from the race plan.
 *
 * Flags: --eval-only, --finetune (start from the trained policy), --workers=N (default 4), --gens=N, --seed=N
 */

const KEYS = Object.keys(STRATEGY_POLICY_BOUNDS) as (keyof StrategyPolicyGenome)[];
const EVAL_SEEDS = [8001, 8002, 8003, 8004, 8005, 8006];
const SF_T = 0.06;
const PIT_ENTRY_T = 0.985;
const PIT_EXIT_T = 0.088;
const PIT_LOSS_SEC = 22.5;
/** Changing the pace mode again within this time of the last change is flip-flopping, not a decision. */
const FLIP_WINDOW_SEC = 10;
const PLAYER_TEAM = 'MER';

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

function mulberry32(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randn(rng: () => number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

interface CircuitDef {
  refLapSec: number;
  /** Seconds behind a car within which a pace edge of up to `passEdgeKmh` is not enough to get by. */
  passEdgeKmh: number;
  build: () => ReturnType<typeof buildBahrainTrackProfile>;
}
const CIRCUITS: Record<string, CircuitDef> = {
  bahrain: { refLapSec: 97.5, passEdgeKmh: 2, build: buildBahrainTrackProfile },
  austria: { refLapSec: 66.8, passEdgeKmh: 2, build: buildAustriaTrackProfile },
  melbourne: { refLapSec: 79.8, passEdgeKmh: 3.5, build: buildMelbourneTrackProfile },
  silverstone: { refLapSec: 93.5, passEdgeKmh: 3, build: buildSilverstoneTrackProfile },
  shanghai: { refLapSec: 99.5, passEdgeKmh: 2.5, build: buildShanghaiTrackProfile },
};
const trackCache = new Map<string, ReturnType<typeof buildBahrainTrackProfile>>();
function getTrack(id: string) {
  let t = trackCache.get(id);
  if (!t) {
    t = CIRCUITS[id].build();
    trackCache.set(id, t);
  }
  return t;
}

type ScenarioId = 'HIGH_DEG' | 'LOW_DEG' | 'RAIN' | 'LATE_SC' | 'LATE_VSC' | 'SPRINT';
const SCENARIOS: ScenarioId[] = ['HIGH_DEG', 'LOW_DEG', 'RAIN', 'LATE_SC', 'LATE_VSC', 'SPRINT'];
const circuitFor = (sc: ScenarioId, seed: number) =>
  sc === 'RAIN'
    ? seed % 2 ? 'melbourne' : 'silverstone'
    : sc === 'SPRINT'
      ? seed % 2 ? 'shanghai' : 'austria'
      : sc === 'LOW_DEG' || sc === 'LATE_VSC'
        ? 'austria'
        : 'bahrain';

const p = (sk: number, con: number, agg: number, def: number, tu: number, lc: number, ax: number): DriverPersonality => ({
  skill: sk, consistency: con, aggression: agg, defending: def, trackUse: tu, lineCuriosity: lc, apexStyle: ax,
});
const ch = (isStar: boolean, ego: number, commSkill: number, temperament: DriverCharacter['temperament']): DriverCharacter => ({
  isStar, ego, commSkill, temperament,
});

const GRID: [string, string, number, DriverPersonality, DriverCharacter][] = [
  ['VER', 'RBR', 3, p(0.95, 0.94, 0.88, 0.86, 0.96, 0.55, 0.55), ch(true, 0.92, 0.72, 'FIERY')],
  ['NOR', 'MCL', 1, p(0.91, 0.91, 0.72, 0.78, 0.9, 0.7, 0.25), ch(false, 0.66, 0.88, 'CALCULATED')],
  ['LEC', 'FER', 16, p(0.93, 0.87, 0.84, 0.82, 0.94, 0.82, 0.7), ch(true, 0.84, 0.8, 'FIERY')],
  ['HAM', 'FER', 44, p(0.9, 0.92, 0.72, 0.82, 0.85, 0.8, 0.45), ch(true, 0.86, 0.86, 'CALCULATED')],
  ['PIA', 'MCL', 81, p(0.87, 0.89, 0.66, 0.75, 0.8, 0.68, -0.05), ch(false, 0.62, 0.9, 'ICEMAN')],
  ['BOR', 'AUD', 5, p(0.79, 0.84, 0.7, 0.7, 0.76, 0.66, 0.1), ch(false, 0.44, 0.82, 'TEAM_PLAYER')],
  ['RUS', 'MER', 63, p(0.91, 0.91, 0.76, 0.78, 0.84, 0.76, -0.15), ch(true, 0.78, 0.84, 'CALCULATED')],
  ['ANT', 'MER', 12, p(0.93, 0.88, 0.82, 0.78, 0.88, 0.76, 0.2), ch(true, 0.72, 0.8, 'FIERY')],
  ['HAD', 'RBR', 6, p(0.82, 0.81, 0.82, 0.72, 0.8, 0.66, -0.05), ch(false, 0.62, 0.7, 'FIERY')],
  ['LAW', 'RBS', 30, p(0.81, 0.82, 0.84, 0.76, 0.82, 0.62, -0.1), ch(false, 0.64, 0.72, 'FIERY')],
  ['ALO', 'AST', 14, p(0.86, 0.93, 0.76, 0.95, 0.88, 0.92, 0.5), ch(true, 0.9, 0.92, 'CALCULATED')],
  ['STR', 'AST', 18, p(0.72, 0.75, 0.7, 0.64, 0.76, 0.5, -0.3), ch(false, 0.52, 0.6, 'ICEMAN')],
  ['SAI', 'WIL', 55, p(0.84, 0.88, 0.68, 0.82, 0.78, 0.78, 0.1), ch(false, 0.72, 0.92, 'CALCULATED')],
  ['ALB', 'WIL', 23, p(0.81, 0.86, 0.66, 0.78, 0.76, 0.74, 0.05), ch(false, 0.54, 0.88, 'TEAM_PLAYER')],
  ['GAS', 'ALP', 10, p(0.8, 0.84, 0.74, 0.75, 0.78, 0.7, -0.15), ch(false, 0.68, 0.76, 'FIERY')],
  ['COL', 'ALP', 43, p(0.78, 0.79, 0.76, 0.7, 0.76, 0.64, -0.1), ch(false, 0.5, 0.78, 'TEAM_PLAYER')],
  ['OCO', 'HAA', 31, p(0.79, 0.84, 0.78, 0.84, 0.76, 0.68, 0), ch(false, 0.74, 0.7, 'FIERY')],
  ['BEA', 'HAA', 87, p(0.77, 0.79, 0.8, 0.68, 0.78, 0.64, 0.15), ch(false, 0.5, 0.8, 'TEAM_PLAYER')],
  ['HUL', 'AUD', 27, p(0.81, 0.87, 0.68, 0.78, 0.8, 0.76, 0.25), ch(false, 0.6, 0.86, 'ICEMAN')],
  ['BOT', 'CAD', 77, p(0.78, 0.89, 0.58, 0.72, 0.76, 0.72, 0.1), ch(false, 0.48, 0.84, 'ICEMAN')],
  ['PER', 'CAD', 11, p(0.8, 0.84, 0.7, 0.86, 0.78, 0.78, 0.3), ch(false, 0.62, 0.82, 'TEAM_PLAYER')],
  ['LIN', 'RBS', 41, p(0.79, 0.79, 0.8, 0.7, 0.82, 0.68, 0.15), ch(false, 0.52, 0.76, 'FIERY')],
];

/** New driver objects for every race: the team-split and cover state in teamStrategy is keyed on them. */
function makeGrid(rng: () => number): DriverState[] {
  const slots = GRID.map((_, i) => ({ i, k: i + (rng() - 0.5) * 8 })).sort((a, b) => a.k - b.k);
  const slotOf = new Array<number>(GRID.length);
  slots.forEach((s, pos) => (slotOf[s.i] = pos + 1));
  return GRID.map(([code, teamShort, number, personality, character], i) => ({
    id: i,
    code,
    teamShort,
    teamColor: '#fff',
    number,
    isPlayer: teamShort === PLAYER_TEAM,
    position: slotOf[i],
    gridPosition: slotOf[i],
    gapSeconds: slotOf[i] * 0.2,
    tyre: 'MEDIUM',
    pendingPitCompound: 'MEDIUM',
    tyreLife: 100,
    tyreTemp: 88,
    ersSoc: 100,
    ersMode: 'BALANCED',
    paceMode: 'STANDARD',
    fuelMode: 'BALANCED',
    aeroMode: 'AUTO',
    tactics: { overtake: 'MED', defend: true, avoidKerbs: false, holdPosition: false },
    overtakeEligible: false,
    inPit: false,
    pitRequested: false,
    pitTimerSec: 0,
    unservedPenaltySec: 0,
    totalPenaltySec: 0,
    usedCompounds: [],
    dsq: false,
    dnf: false,
    repairRequested: false,
    damage: { frontWing: 100, rearWing: 100, floor: 100, sidepods: 100, suspension: 100, powerUnit: 100 },
    livery: { primary: '#111', secondary: '#e10600', accent: '#00d2ff' },
    personality: { ...personality, skill: clamp(personality.skill + (rng() - 0.5) * 0.05, 0.65, 0.98) },
    character,
    emotion: { stability: 76, mood: 'FOCUSED' },
  }));
}

interface RaceMetrics {
  fitness: number;
  /** Mean time of the candidate cars over `laps * refLap`, scaled to a 90 s lap. */
  lossSec: number;
  /** Same for the two AUTO cars. */
  autoLossSec: number;
  pits: number;
  dsq: number;
  minFuelKg: number;
  /** Highest fuel left in an AUTO car; a lot of it means pace was left on the table. */
  autoFuelKg: number;
  stacks: number;
  wrongTyreLaps: number;
  autoWrongTyreLaps: number;
  /** Pace and fuel mode changes per lap in the AUTO cars. */
  autoSwitches: number;
  /** Pace-mode changes within 10 s of the previous one, per lap, in the AUTO cars. */
  autoFlips: number;
  planDevLaps: number;
  /** Planned green-flag stops actually made by the car on a race plan. */
  planStops: number;
  /** Stops by candidate cars while the SC/VSC was out, per car. */
  neutralStops: number;
}

const DT = 0.5;

function runRace(policy: StrategyPolicyGenome, scenario: ScenarioId, seed: number): RaceMetrics {
  const circuit = circuitFor(scenario, seed);
  const def = CIRCUITS[circuit];
  const track = getTrack(circuit);
  const surface = getCircuitSurface(circuit);
  const refLap = def.refLapSec;
  const isSprint = scenario === 'SPRINT';
  const totalLaps = isSprint
    ? computeSprintLaps(track.length, ACTIVE_REGULATIONS)
    : computeRaceLaps(track.length, ACTIVE_REGULATIONS);
  const rng = mulberry32(seed * 104729 + scenario.length * 31 + scenario.charCodeAt(0));
  const drivers = makeGrid(rng);
  const n = drivers.length;
  // Every other team runs the candidate; the player's team always does.
  const teams = [...new Set(GRID.map((g) => g[1]))];
  const isCandidate = drivers.map(
    (d) => d.teamShort === PLAYER_TEAM || teams.indexOf(d.teamShort) % 2 === seed % 2,
  );

  const weather = createWeatherSystem(circuit, refLap);
  for (let lp = 0; lp <= totalLaps; lp += 15) weather.setForcedCondition('CLEAR', lp);
  weather.setForcedCondition('CLEAR', 1);
  if (scenario === 'RAIN') {
    const at = (f: number) => Math.round(totalLaps * (f + (rng() - 0.5) * 0.08));
    weather.setForcedCondition('LIGHT_RAIN', at(0.28), true);
    weather.setForcedCondition('HEAVY_RAIN', at(0.42), true);
    weather.setForcedCondition('CLOUDY', at(0.6), true);
    weather.setForcedCondition('CLEAR', at(0.74), true);
  }
  const neutralLap = Math.round(totalLaps * (0.62 + rng() * 0.18));

  const physics = createF1Physics(n, track.length);
  physics.setCircuitParams({
    trackLengthM: track.length,
    refLapSec: refLap,
    gripMult: surface.gripMult,
    cornerBias: surface.cornerBias,
    altitudeHeatBiasC: surface.altitudeHeatBiasC,
  });
  if (isSprint) {
    const kg = computeSprintFuelKg(track.length, totalLaps);
    for (let i = 0; i < n; i++) physics.getCar(i).fuelKg = kg;
  }

  let flag = 'GREEN' as RaceFlag;
  let scBoost = 0;
  const rules = createRaceRules(
    {
      onFlagChange(f) {
        if (f === 'GREEN' && flag !== 'GREEN' && flag !== 'PRE_START') scBoost = 12;
        flag = f;
      },
    },
    ACTIVE_REGULATIONS,
    track.length,
  );
  rules.triggerFlag('GREEN');

  // AI pitwalls follow their engineer's template; VER runs a locked race plan, NOR plain AUTO.
  const racePlans: (AiRacePlan | null)[] = [];
  for (const d of drivers) {
    const mate = drivers.find((o) => o.id < d.id && o.teamShort === d.teamShort);
    const plan = createAiRacePlan(
      d,
      d.gridPosition,
      findAiRaceEngineer(d.code, d.teamShort)?.ratings.strategyCalls,
      `${circuit}:${seed}`,
      isSprint,
      mate ? racePlans[mate.id]?.template : undefined,
    );
    racePlans.push(d.teamShort === PLAYER_TEAM ? null : plan);
    d.tyre = plan.startCompound;
  }
  const presets = generateStrategyPresets({
    carIdx: 0,
    sessionId: isSprint ? 'SPRINT' : 'RACE',
    isSprint,
    totalLaps,
    trackLengthM: track.length,
    refLapSec: refLap,
    pitLossSec: PIT_LOSS_SEC,
    climateKey: circuit,
    weatherByLap: buildWeatherProfileFromSystem(totalLaps, refLap, (lap) => weather.getSnapshot(lap)),
  });
  const playerPlan: ActiveRaceStrategyPlan | undefined = presets[0]?.plan;
  if (playerPlan) drivers[0].tyre = playerPlan.stints[0].compound;
  for (const d of drivers) d.usedCompounds = [d.tyre];
  let stintIdx = 0;
  const plannedStop: PlannedStop = { lap: 0, windowStart: 0, windowEnd: 0, compound: 'MEDIUM' };
  let planDev = 0;
  let planStops = 0;

  const carT = new Float64Array(n);
  const laps = new Int32Array(n).fill(1);
  const launched = new Uint8Array(n);
  const speed = new Float64Array(n).fill(120);
  const pitCd = new Float64Array(n);
  const pitAt = new Float64Array(n).fill(-999);
  const pits = new Int32Array(n);
  const lastPit = new Array<number | undefined>(n).fill(undefined);
  const wrongSec = new Float64Array(n);
  const cap = new Float64Array(n).fill(Infinity);
  const lastChange = new Float64Array(2).fill(-999);
  let switches = 0;
  let flips = 0;
  let stacks = 0;
  let neutralStops = 0;
  let neutralFired = false;
  const wearScale = (97.5 / refLap) * surface.abrasionMult;
  for (let i = 0; i < n; i++) carT[i] = (1 + SF_T - (14 + drivers[i].gridPosition * 8) / track.length) % 1;

  const inputs: CarPhysicsInput[] = drivers.map((d) => ({
    t: 0,
    lane: 0,
    idealLane: 0,
    speedKmh: 0,
    accelMs2: 0,
    cornerW: 0,
    tyre: d.tyre,
    tyreLife: 100,
    paceMode: 'STANDARD',
    fuelMode: 'BALANCED',
    inPit: false,
    flag: 'GREEN',
    waterDepthMm: 0,
    trackTempC: 38,
    wetSpeedMult: 1,
    wetWearMult: 1,
    wetTempBias: 0,
    damage: d.damage,
    dnf: false,
    confidenceScore: 70,
    adaptability: d.personality.consistency * 100,
    isPlayer: d.isPlayer,
  }));
  const ranked = drivers.map((d) => ({ d, prog: 0 }));
  const lastPitLap = (id: number) => lastPit[id];
  const maxSec = totalLaps * refLap * 2;
  let tSec = 0;
  let leaderLap = 1;

  while (leaderLap <= totalLaps && tSec < maxSec) {
    tSec += DT;
    if ((scenario === 'LATE_SC' || scenario === 'LATE_VSC') && !neutralFired && leaderLap >= neutralLap) {
      neutralFired = true;
      rules.triggerFlag(scenario === 'LATE_SC' ? 'SC' : 'VSC');
      if (scenario === 'LATE_SC') rules.notifyScPickedUp();
    }
    if (scBoost > 0) scBoost = Math.max(0, scBoost - DT);
    rules.tick(DT, DT, leaderLap, false, 0);
    weather.step(DT, leaderLap);
    const wx = weather.getSnapshot(leaderLap);
    rules.setGrip(wx.waterDepthMm >= 0.55 ? 'LOW_GRIP' : 'NORMAL');

    for (let i = 0; i < n; i++) {
      const d = drivers[i];
      const inp = inputs[i];
      const wf = weather.getWetTyreFactor(d.tyre);
      inp.t = carT[i];
      inp.speedKmh = speed[i];
      inp.cornerW = clamp((285 - track.getTargetSpeedKmh(carT[i])) / 150, 0, 1);
      inp.tyre = d.tyre;
      inp.tyreLife = d.tyreLife;
      inp.paceMode = d.paceMode;
      inp.fuelMode = d.fuelMode;
      inp.inPit = d.inPit;
      inp.flag = flag;
      inp.waterDepthMm = wx.waterDepthMm;
      inp.trackTempC = wx.trackTempC;
      inp.wetSpeedMult = wf.speedMult;
      inp.wetWearMult = wf.wearMult;
      inp.wetTempBias = wf.tempBias;
    }
    physics.step(DT, inputs);

    const allowedAero = rules.getAllowedAero();
    const overtakeEnabled = rules.isOvertakeEnabled(leaderLap);
    const isSc = flag === 'SC' || flag === 'SC_IN';
    const flagCap = isSc ? 0.62 : flag === 'VSC' || flag === 'VSC_ENDING' ? 0.64 : 1;

    for (let i = 0; i < n; i++) {
      const d = drivers[i];
      const phys = physics.getCar(i);
      if (d.inPit) {
        pitCd[i] -= DT;
        speed[i] = 80;
        if (pitCd[i] <= 0) {
          d.inPit = false;
          d.pitRequested = false;
          d.tyre = d.pendingPitCompound;
          d.tyreLife = 100;
          d.tyreTemp = 76;
          if (!d.usedCompounds.includes(d.tyre)) d.usedCompounds.push(d.tyre);
          physics.onPitComplete(i, d.tyre);
          pits[i]++;
        }
        continue;
      }
      const inStraight = track.isStraightAt(carT[i]);
      const onWets = d.tyre === 'INTER' || d.tyre === 'WET';
      if ((!onWets && wx.waterDepthMm >= 1) || (onWets && wx.waterDepthMm < 0.2)) wrongSec[i] += DT;

      const ctx: StrategyContext = {
        fuelBurnPerLapRef: phys.fuelBurnPerLap,
        lastPitLap,
        lap: laps[i],
        totalLaps,
        flag,
        overtakeEnabled,
        inStraight,
        slipstreamKmh: phys.slipstreamKmh,
        carcassTemp: phys.carcassTemp,
        blistering: phys.blistering,
        fuelKg: phys.fuelKg,
        weather: wx,
        mustUseSecondDry: !isSprint && !rules.checkMandatoryTyres(d.usedCompounds),
        isBusyInPit: d.pitRequested,
        scRestartBoost: scBoost > 0,
        isSprint,
        racePlan: racePlans[i],
        lapsToPitEntry: (((0.98 - carT[i]) % 1) + 1) % 1,
        lapSec: refLap,
        pitLossSec: PIT_LOSS_SEC,
      };
      let strat = evaluateTeamStrategy(i, drivers, ctx, isCandidate[i] ? policy : DEFAULT_STRATEGY_POLICY);
      let nextStop: PlannedStop | null = null;
      if (i === 0 && playerPlan) {
        nextStop = getNextPlannedStop(playerPlan, stintIdx, lastPit[0], plannedStop);
        strat = applyPlayerPlan(strat, d, ctx, playerPlan, stintIdx, nextStop);
      }
      if (i < 2 && strat.fuelMode !== d.fuelMode) switches++;
      if (i < 2 && strat.paceMode !== d.paceMode) {
        switches++;
        if (tSec - lastChange[i] < FLIP_WINDOW_SEC) flips++;
        lastChange[i] = tSec;
      }
      d.ersMode = strat.ersMode;
      d.paceMode = strat.paceMode;
      d.fuelMode = strat.fuelMode;
      d.aeroMode = strat.aeroMode;
      d.tactics = strat.tactics;
      if (strat.shouldPit) {
        d.pitRequested = true;
        d.pendingPitCompound = strat.pitCompound;
      }

      if (d.pitRequested && carT[i] >= PIT_ENTRY_T) {
        const queued = drivers.some(
          (m) => m.id !== i && m.teamShort === d.teamShort && m.inPit && tSec - pitAt[m.id] < 3.5,
        );
        if (queued && isCandidate[i]) stacks++;
        if (isCandidate[i] && flagCap < 1) neutralStops++;
        if (i === 0 && playerPlan) {
          if (nextStop && flag === 'GREEN' && scenario !== 'RAIN') {
            planDev += Math.abs(laps[0] - nextStop.lap);
            planStops++;
          }
          if (stopFulfilsPlan(playerPlan, stintIdx, laps[0], d.pendingPitCompound)) stintIdx++;
        }
        d.inPit = true;
        pitAt[i] = tSec;
        lastPit[i] = laps[i];
        // The stop skips the track between entry and exit, so add what that stretch takes to drive; behind
        // a neutralised field the rest of the stop costs about half.
        const skippedSec = ((1 - PIT_ENTRY_T + PIT_EXIT_T) * refLap) / flagCap;
        pitCd[i] = skippedSec + PIT_LOSS_SEC * (isSc ? 0.48 : flagCap < 1 ? 0.38 : 1) + (queued ? 3.5 : 0);
        carT[i] = PIT_EXIT_T;
        laps[i]++;
        launched[i] = 1;
        continue;
      }

      // ERS, wear and speed: same equations as scripts/full-race-audit.ts
      const ersStep = 0.15 * (DT / 0.1);
      if (d.ersMode === 'HARVEST') d.ersSoc = Math.min(100, d.ersSoc + 0.55 * ersStep);
      else if (d.ersMode === 'BALANCED') d.ersSoc = clamp(d.ersSoc + (inStraight ? -0.15 : 0.2) * ersStep, 0, 100);
      else d.ersSoc = Math.max(0, d.ersSoc - (d.ersMode === 'MOM' ? 0.85 : 0.45) * ersStep);

      const baseWear =
        d.tyre === 'SOFT' ? 0.049 : d.tyre === 'MEDIUM' ? 0.034 : d.tyre === 'HARD' ? 0.024 : d.tyre === 'INTER' ? 0.028 : 0.022;
      const paceWear = d.paceMode === 'PUSH' ? 1.38 : d.paceMode === 'STANDARD' ? 1 : 0.7;
      const kerbWear = d.tactics.avoidKerbs ? 0.88 : 1;
      d.tyreLife = Math.max(5, d.tyreLife - baseWear * wearScale * paceWear * kerbWear * phys.wearMultiplier * DT);
      d.tyreTemp = phys.carcassTemp;

      const speedScale =
        (1 + (d.personality.skill - 0.85) * 0.046) *
        (d.paceMode === 'PUSH' ? 1.014 : d.paceMode === 'CONSERVE' ? 0.986 : 1) *
        (d.tactics.avoidKerbs ? 0.994 : 1) *
        phys.speedMultiplier;
      let boost = allowedAero === 'FULL' ? 7.5 : allowedAero === 'PARTIAL' ? 3.5 : 0;
      if (d.ersSoc > 2) {
        if (d.ersMode === 'MOM' && overtakeEnabled && d.overtakeEligible) boost += 11;
        else if (d.ersMode === 'ATTACK' || d.ersMode === 'MOM') boost += 4;
      }
      let target = Math.min(
        342,
        track.getTargetSpeedKmh(carT[i]) * speedScale + (inStraight ? boost * phys.speedMultiplier : 0) + phys.slipstreamKmh,
      );
      if (phys.fuelKg <= 0.05) target *= 0.6; // dry tank: crawling home
      // Behind the Safety Car the field closes up on the leader's queue
      if (isSc && d.position > 1) target *= d.gapSeconds > d.position * 0.9 ? 0.85 : flagCap;
      else target *= flagCap;
      if (flagCap === 1 && target < cap[i] + def.passEdgeKmh) target = Math.min(target, cap[i]);
      speed[i] = speed[i] * 0.35 + target * 0.65;

      const prevT = carT[i];
      const nextT = (prevT + ((speed[i] / 3.6) * DT) / track.length) % 1;
      if (prevT < SF_T && nextT >= SF_T) {
        if (launched[i]) laps[i]++;
        launched[i] = 1;
      }
      carT[i] = nextT;
    }

    for (const r of ranked) {
      const i = r.d.id;
      r.prog = laps[i] - (launched[i] ? 0 : 1) + ((((carT[i] - SF_T) % 1) + 1) % 1);
    }
    ranked.sort((a, b) => b.prog - a.prog);
    const lead = ranked[0].prog;
    leaderLap = laps[ranked[0].d.id];
    for (let k = 0; k < n; k++) {
      const d = ranked[k].d;
      d.position = k + 1;
      d.gapSeconds = (lead - ranked[k].prog) * refLap;
      cap[d.id] = Infinity;
      if (k === 0) {
        d.overtakeEligible = false;
        continue;
      }
      const ahead = ranked[k - 1].d;
      const gap = d.gapSeconds - ahead.gapSeconds;
      d.overtakeEligible = overtakeEnabled && gap < 1;
      if (gap < 0.45 && !ahead.inPit && !d.inPit) cap[d.id] = speed[ahead.id];
    }
  }

  const scale = 90 / refLap;
  let loss = 0;
  let candidates = 0;
  let pitSum = 0;
  let dsq = 0;
  let minFuelKg = Infinity;
  let wrong = 0;
  for (let i = 0; i < n; i++) {
    if (!isCandidate[i]) continue;
    candidates++;
    loss += (tSec + drivers[i].gapSeconds - totalLaps * refLap) * scale;
    pitSum += pits[i];
    wrong += wrongSec[i] / refLap;
    minFuelKg = Math.min(minFuelKg, physics.getCar(i).fuelKg);
    if (!isSprint && !rules.checkMandatoryTyres(drivers[i].usedCompounds)) dsq++;
  }
  loss /= candidates;
  const autoLoss = (tSec + (drivers[0].gapSeconds + drivers[1].gapSeconds) / 2 - totalLaps * refLap) * scale;
  const perAutoLap = 1 / (2 * totalLaps);
  const m: RaceMetrics = {
    fitness: 0,
    lossSec: loss,
    autoLossSec: autoLoss,
    pits: pitSum / candidates,
    dsq,
    minFuelKg,
    autoFuelKg: Math.max(physics.getCar(0).fuelKg, physics.getCar(1).fuelKg),
    stacks,
    wrongTyreLaps: wrong / candidates,
    autoWrongTyreLaps: (wrongSec[0] + wrongSec[1]) / 2 / refLap,
    autoSwitches: switches * perAutoLap,
    autoFlips: flips * perAutoLap,
    planDevLaps: planStops ? planDev / planStops : 0,
    planStops,
    neutralStops: neutralStops / candidates,
  };
  m.fitness =
    -loss -
    autoLoss * 0.5 -
    dsq * 60 -
    Math.max(0, 1 - minFuelKg) * 80 -
    stacks * 3 -
    m.autoWrongTyreLaps * 6 -
    m.autoFlips * 30 -
    Math.max(0, m.autoSwitches - 2) * 4 -
    m.planDevLaps * 3 -
    (isSprint ? m.pits * 60 : Math.max(0, m.pits - (scenario === 'RAIN' ? 4 : 2.6)) * 25);
  return m;
}

interface Task {
  id: number;
  policy: StrategyPolicyGenome;
  scenario: ScenarioId;
  seed: number;
}

/** Runs races on a few low-priority threads; results come back in task order. */
class Pool {
  private readonly workers: Worker[] = [];
  constructor(size: number) {
    for (let i = 0; i < size; i++) this.workers.push(new Worker(fileURLToPath(import.meta.url)));
  }
  run(tasks: Omit<Task, 'id'>[]): Promise<RaceMetrics[]> {
    return new Promise((resolve, reject) => {
      const out = new Array<RaceMetrics>(tasks.length);
      let next = 0;
      let done = 0;
      const feed = (w: Worker) => {
        if (next >= tasks.length) return;
        const id = next++;
        w.postMessage({ id, ...tasks[id] });
      };
      for (const w of this.workers) {
        w.removeAllListeners('message');
        w.removeAllListeners('error');
        w.on('error', reject);
        w.on('message', (msg: { id: number; metrics: RaceMetrics }) => {
          out[msg.id] = msg.metrics;
          if (++done === tasks.length) resolve(out);
          else feed(w);
        });
        feed(w);
      }
    });
  }
  close() {
    for (const w of this.workers) void w.terminate();
  }
}

interface PolicyScore {
  fitness: number;
  perScenario: Record<ScenarioId, RaceMetrics>;
}

async function scorePolicies(pool: Pool, policies: StrategyPolicyGenome[], seeds: number[]): Promise<PolicyScore[]> {
  const tasks: Omit<Task, 'id'>[] = [];
  for (const policy of policies) {
    for (const scenario of SCENARIOS) for (const seed of seeds) tasks.push({ policy, scenario, seed });
  }
  const res = await pool.run(tasks);
  let k = 0;
  return policies.map(() => {
    const perScenario = {} as Record<ScenarioId, RaceMetrics>;
    let fitness = 0;
    for (const scenario of SCENARIOS) {
      const runs = seeds.map(() => res[k++]);
      const avg = {} as RaceMetrics;
      for (const key of Object.keys(runs[0]) as (keyof RaceMetrics)[]) {
        avg[key] = runs.reduce((a, r) => a + r[key], 0) / runs.length;
      }
      // The emptiest tank and any illegal race matter, not their average
      avg.minFuelKg = Math.min(...runs.map((r) => r.minFuelKg));
      avg.dsq = runs.reduce((a, r) => a + r.dsq, 0);
      perScenario[scenario] = avg;
      fitness += avg.fitness / SCENARIOS.length;
    }
    return { fitness, perScenario };
  });
}

function printScore(label: string, s: PolicyScore) {
  console.log(`[${label}] fitness=${s.fitness.toFixed(1)} (seconds, higher is better)`);
  for (const sc of SCENARIOS) {
    const m = s.perScenario[sc];
    console.log(
      `   ${sc.padEnd(8)} fit=${m.fitness.toFixed(1).padStart(7)} | loss=${m.lossSec.toFixed(1)}s auto=${m.autoLossSec.toFixed(1)}s | pits=${m.pits.toFixed(2)} neutral=${m.neutralStops.toFixed(2)} dsq=${m.dsq} stack=${m.stacks.toFixed(1)} wrongTyre=${m.wrongTyreLaps.toFixed(2)}L | minFuel=${m.minFuelKg.toFixed(1)}kg | AUTO switch=${m.autoSwitches.toFixed(2)}/lap flip=${m.autoFlips.toFixed(3)}/lap plan=${m.planStops.toFixed(1)} stops off by ${m.planDevLaps.toFixed(1)}L wrong=${m.autoWrongTyreLaps.toFixed(2)}L fuel<=${m.autoFuelKg.toFixed(1)}kg`,
    );
  }
}

function clampGenome(g: StrategyPolicyGenome): StrategyPolicyGenome {
  const out = { ...g };
  for (const k of KEYS) out[k] = clamp(out[k], STRATEGY_POLICY_BOUNDS[k].min, STRATEGY_POLICY_BOUNDS[k].max);
  return out;
}

const numArg = (name: string, fallback: number) => {
  const v = Number(process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

async function main() {
  setPriority(0, osConstants.priority.PRIORITY_BELOW_NORMAL);
  const pool = new Pool(Math.min(numArg('workers', 4), Math.max(1, cpus().length - 2)));
  if (process.argv.includes('--eval-only')) {
    const [d, t] = await scorePolicies(pool, [DEFAULT_STRATEGY_POLICY, TRAINED_STRATEGY_POLICY], EVAL_SEEDS);
    printScore('DEFAULT', d);
    printScore('TRAINED', t);
    pool.close();
    return;
  }

  console.log('=== 2026 AUTO MODE & 11-TEAM STRATEGY - CMA-ES TRAINING ===');
  const finetune = process.argv.includes('--finetune');
  const GENERATIONS = numArg('gens', 12);
  const POP_SIZE = 12;
  const WEIGHTS = [0.46, 0.28, 0.16, 0.1];
  const rng = mulberry32(numArg('seed', 20261225));
  let mean: StrategyPolicyGenome = { ...(finetune ? TRAINED_STRATEGY_POLICY : DEFAULT_STRATEGY_POLICY) };
  const sigma = {} as Record<keyof StrategyPolicyGenome, number>;
  for (const k of KEYS) sigma[k] = (STRATEGY_POLICY_BOUNDS[k].max - STRATEGY_POLICY_BOUNDS[k].min) * (finetune ? 0.14 : 0.22);
  const finalists: StrategyPolicyGenome[] = [];

  for (let gen = 1; gen <= GENERATIONS; gen++) {
    const pop: StrategyPolicyGenome[] = [{ ...mean }];
    while (pop.length < POP_SIZE) {
      const sample = { ...mean };
      for (const k of KEYS) sample[k] = mean[k] + randn(rng) * sigma[k];
      pop.push(clampGenome(sample));
    }
    const scores = await scorePolicies(pool, pop, [100 + gen * 2, 101 + gen * 2]);
    const ranked = pop
      .map((genome, i) => ({ genome, score: scores[i] }))
      .sort((a, b) => b.score.fitness - a.score.fitness);
    const nextMean = { ...mean };
    for (const k of KEYS) {
      let m = 0;
      let v = 0;
      for (let e = 0; e < WEIGHTS.length; e++) {
        m += ranked[e].genome[k] * WEIGHTS[e];
        v += WEIGHTS[e] * (ranked[e].genome[k] - mean[k]) ** 2;
      }
      nextMean[k] = m;
      const span = STRATEGY_POLICY_BOUNDS[k].max - STRATEGY_POLICY_BOUNDS[k].min;
      sigma[k] = clamp(sigma[k] * 0.72 + Math.sqrt(v) * 0.32, span * 0.02, span * 0.28);
    }
    mean = clampGenome(nextMean);
    if (gen > GENERATIONS / 2) finalists.push(ranked[0].genome, mean);
    console.log(
      `[GEN ${String(gen).padStart(2, '0')}/${GENERATIONS}] best=${ranked[0].score.fitness.toFixed(1)} mean-genome=${scores[0].fitness.toFixed(1)} | ${SCENARIOS.map((sc) => `${sc}=${ranked[0].score.perScenario[sc].fitness.toFixed(0)}`).join(' ')}`,
    );
  }

  // Selection on unseen seeds, with the current policies in the race: a lucky generation cannot win
  const contenders = [TRAINED_STRATEGY_POLICY, DEFAULT_STRATEGY_POLICY, ...finalists];
  const val = await scorePolicies(pool, contenders, [501, 502, 503, 504]);
  let bestIdx = 0;
  val.forEach((s, i) => {
    if (s.fitness > val[bestIdx].fitness) bestIdx = i;
  });
  const winner = {} as StrategyPolicyGenome;
  for (const k of KEYS) winner[k] = Number(contenders[bestIdx][k].toFixed(3));
  console.log(
    `\n=== VALIDATION: winner=#${bestIdx} fitness=${val[bestIdx].fitness.toFixed(1)} (trained=${val[0].fitness.toFixed(1)} default=${val[1].fitness.toFixed(1)}) ===`,
  );
  const [before, after] = await scorePolicies(pool, [TRAINED_STRATEGY_POLICY, winner], EVAL_SEEDS);
  printScore('BEFORE', before);
  printScore('AFTER', after);
  pool.close();
  console.log('\nTRAINED_STRATEGY_POLICY_JSON:');
  console.log(JSON.stringify(winner, null, 2));
}

if (isMainThread) {
  void main();
} else {
  parentPort!.on('message', (t: Task) => {
    parentPort!.postMessage({ id: t.id, metrics: runRace(t.policy, t.scenario, t.seed) });
  });
}
