import { ACTIVE_REGULATIONS, computeRaceLaps } from '../src/config/regulations';
import { buildBahrainTrackProfile } from '../src/sim/bahrainGeometry';
import { createF1Physics } from '../src/sim/f1Physics';
import { createRaceRules } from '../src/sim/raceRules';
import { createWeatherSystem } from '../src/sim/weather';
import { chooseRedFlagTyre, evaluateTeamStrategy } from '../src/sim/teamStrategy';
import {
  DEFAULT_STRATEGY_POLICY,
  STRATEGY_POLICY_BOUNDS,
  type StrategyPolicyGenome,
} from '../src/sim/strategyPolicy';
import type { DriverCharacter, DriverPersonality, DriverState, RaceFlag, TyreCompound } from '../src/types';

/**
 * Headless Multi-Condition Auto-Manager & 11-Team Strategy Evolutionary Trainer (CMA-ES).
 *
 * Trains StrategyPolicyGenome across 3 full 57-lap 22-car Bahrain GPs:
 *  1. Full 57-Lap Dry GP (optimizes undercut timing, dirty-air tyre saving, end-sprint, pit count)
 *  2. Full 57-Lap Dry -> Rain -> Storm -> Dry Crossover GP (optimizes wet crossovers & anti-double-stack)
 *  3. Full 57-Lap Dry + Mid-Race Safety Car GP (optimizes SC cheap-stop opportunism vs track position)
 */

const track = buildBahrainTrackProfile();
const TOTAL_LAPS = computeRaceLaps(5412, ACTIVE_REGULATIONS);
const KEYS = Object.keys(STRATEGY_POLICY_BOUNDS) as (keyof StrategyPolicyGenome)[];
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

const p = (sk: number, con: number, agg: number, def: number, tu: number, lc: number, ax: number): DriverPersonality => ({
  skill: sk, consistency: con, aggression: agg, defending: def, trackUse: tu, lineCuriosity: lc, apexStyle: ax,
});
const ch = (isStar: boolean, ego: number, commSkill: number, temperament: DriverCharacter['temperament']): DriverCharacter => ({
  isStar, ego, commSkill, temperament, titles: isStar ? 2 : 0, demand: '', demandSatisfaction: 70,
});
const fullDamage = () => ({ frontWing: 100, rearWing: 100, floor: 100, sidepods: 100, suspension: 100, powerUnit: 100 });
const dummyLivery = { primary: '#111', secondary: '#e10600', accent: '#00d2ff' };

function makeGrid(): DriverState[] {
  const defs: [string, string, number, TyreCompound, DriverPersonality, DriverCharacter][] = [
    ['VER', 'APX', 1, 'SOFT', p(0.95, 0.94, 0.88, 0.86, 0.96, 0.55, 0.55), ch(true, 0.92, 0.72, 'FIERY')],
    ['NOR', 'APX', 4, 'MEDIUM', p(0.91, 0.91, 0.72, 0.78, 0.9, 0.7, 0.25), ch(false, 0.66, 0.88, 'ANALYTICAL')],
    ['LEC', 'FER', 16, 'SOFT', p(0.93, 0.87, 0.84, 0.82, 0.94, 0.82, 0.7), ch(true, 0.84, 0.8, 'FIERY')],
    ['HAM', 'FER', 44, 'MEDIUM', p(0.9, 0.92, 0.72, 0.82, 0.85, 0.8, 0.45), ch(true, 0.86, 0.86, 'ANALYTICAL')],
    ['PIA', 'MCL', 81, 'SOFT', p(0.87, 0.89, 0.66, 0.75, 0.8, 0.68, -0.05), ch(false, 0.62, 0.9, 'ICE_COLD')],
    ['BOR', 'MCL', 5, 'MEDIUM', p(0.79, 0.84, 0.7, 0.7, 0.76, 0.66, 0.1), ch(false, 0.44, 0.82, 'TEAM_PLAYER')],
    ['RUS', 'MER', 63, 'HARD', p(0.86, 0.88, 0.74, 0.74, 0.82, 0.72, -0.15), ch(false, 0.78, 0.84, 'ANALYTICAL')],
    ['ANT', 'MER', 12, 'MEDIUM', p(0.82, 0.8, 0.82, 0.72, 0.84, 0.7, 0.2), ch(false, 0.56, 0.76, 'FIERY')],
    ['TSU', 'RBR', 22, 'MEDIUM', p(0.82, 0.81, 0.86, 0.72, 0.88, 0.65, -0.2), ch(false, 0.68, 0.52, 'FIERY')],
    ['LAW', 'RBR', 30, 'SOFT', p(0.79, 0.8, 0.84, 0.76, 0.82, 0.62, -0.1), ch(false, 0.64, 0.72, 'FIERY')],
    ['ALO', 'AST', 14, 'HARD', p(0.86, 0.93, 0.76, 0.95, 0.88, 0.92, 0.5), ch(true, 0.9, 0.92, 'ANALYTICAL')],
    ['STR', 'AST', 18, 'MEDIUM', p(0.72, 0.75, 0.7, 0.64, 0.76, 0.5, -0.3), ch(false, 0.52, 0.6, 'ICE_COLD')],
    ['SAI', 'WIL', 55, 'MEDIUM', p(0.84, 0.88, 0.68, 0.82, 0.78, 0.78, 0.1), ch(false, 0.72, 0.92, 'ANALYTICAL')],
    ['ALB', 'WIL', 23, 'SOFT', p(0.81, 0.86, 0.66, 0.78, 0.76, 0.74, 0.05), ch(false, 0.54, 0.88, 'TEAM_PLAYER')],
    ['GAS', 'ALP', 10, 'MEDIUM', p(0.8, 0.84, 0.74, 0.75, 0.78, 0.7, -0.15), ch(false, 0.68, 0.76, 'FIERY')],
    ['DOO', 'ALP', 7, 'MEDIUM', p(0.73, 0.78, 0.72, 0.66, 0.72, 0.6, -0.2), ch(false, 0.45, 0.78, 'TEAM_PLAYER')],
    ['OCO', 'HAA', 31, 'HARD', p(0.79, 0.84, 0.78, 0.84, 0.76, 0.68, 0), ch(false, 0.74, 0.7, 'FIERY')],
    ['BEA', 'HAA', 87, 'MEDIUM', p(0.77, 0.79, 0.8, 0.68, 0.78, 0.64, 0.15), ch(false, 0.5, 0.8, 'TEAM_PLAYER')],
    ['HUL', 'AUD', 27, 'HARD', p(0.81, 0.87, 0.68, 0.78, 0.8, 0.76, 0.25), ch(false, 0.6, 0.86, 'ICE_COLD')],
    ['BOT', 'AUD', 77, 'MEDIUM', p(0.78, 0.89, 0.58, 0.72, 0.76, 0.72, 0.1), ch(false, 0.48, 0.84, 'ICE_COLD')],
    ['PER', 'CAD', 11, 'HARD', p(0.8, 0.84, 0.7, 0.86, 0.78, 0.78, 0.3), ch(false, 0.62, 0.82, 'TEAM_PLAYER')],
    ['HAD', 'CAD', 6, 'SOFT', p(0.75, 0.77, 0.8, 0.68, 0.76, 0.62, -0.1), ch(false, 0.58, 0.66, 'FIERY')],
  ];
  return defs.map(([code, teamShort, number, tyre, personality, character], i) => ({
    id: i, code, name: code, teamShort, teamColor: '#fff', number, isPlayer: i < 2,
    position: i + 1, gridPosition: i + 1, gapSeconds: i * 0.2,
    tyre, pendingPitCompound: 'MEDIUM', tyreLife: 100, tyreTemp: 88, ersSoc: 100,
    ersMode: 'BALANCED', paceMode: 'STANDARD', fuelMode: 'BALANCED', aeroMode: 'AUTO',
    tactics: { overtake: 'MED', defend: true, avoidKerbs: false, holdPosition: false },
    overtakeEligible: false, inPit: false, pitRequested: false, pitTimerSec: 0,
    unservedPenaltySec: 0, totalPenaltySec: 0, usedCompounds: [tyre], dsq: false, dnf: false,
    repairRequested: false, damage: fullDamage(), livery: dummyLivery, personality, character,
    emotion: { stability: 76, mood: 'FOCUSED' },
  }));
}

interface StratEval {
  raceSec: number;
  apxPosAvg: number;
  top4Accuracy: number;
  avgPits: number;
  minFuelKg: number;
  dryDsq: number;
  doubleStacks: number;
  wrongTyreLaps: number;
  avgTyreEnd: number;
}

/**
 * Fast high-fidelity 57-lap strategic race evaluator (0.5s strategic step — evaluates full 57 laps in ~18ms!).
 * Uses the EXACT live evaluateTeamStrategy, createF1Physics, createWeatherSystem & createRaceRules!
 */
function simStrategicRace(
  policy: StrategyPolicyGenome,
  mode: 'DRY' | 'MIXED' | 'SC_DRY',
  apxUsesCandidateOnly = false,
): StratEval {
  const drivers = makeGrid();
  const n = drivers.length;
  const weather = createWeatherSystem('bahrain');
  weather.setForcedCondition('CLEAR', 1);
  const physics = createF1Physics(n);

  let flag: RaceFlag = 'GREEN';
  let scBoost = 0;
  const rules = createRaceRules(
    {
      onFlagChange(f) {
        const prev = flag;
        flag = f;
        if (f === 'GREEN' && (prev === 'SC' || prev === 'SC_IN' || prev === 'VSC')) scBoost = 12;
        if (f === 'RED') rules.triggerFlag('GREEN');
      },
    },
    ACTIVE_REGULATIONS,
    5412,
  );
  rules.triggerFlag('GREEN');

  const carT = new Float64Array(n);
  const carLaps = new Int32Array(n).fill(1);
  const carSpeed = new Float64Array(n).fill(180);
  const pitCd = new Float64Array(n);
  const pitCount = new Int32Array(n);
  for (let i = 0; i < n; i++) carT[i] = (1 + 0.06 - (14 + i * 8) / track.length) % 1;

  const dt = 0.5;
  let tSec = 0;
  let phase = 0;
  let scFired = false;
  let doubleStacks = 0;
  let wrongTyreSec = 0;

  while (Math.max(...carLaps) <= TOTAL_LAPS && tSec < 6800) {
    tSec += dt;
    const ldrLap = Math.max(...carLaps);

    if (mode === 'MIXED') {
      if (ldrLap >= 17 && phase === 0) { weather.setForcedCondition('LIGHT_RAIN', ldrLap); phase = 1; }
      else if (ldrLap >= 26 && phase === 1) { weather.setForcedCondition('HEAVY_RAIN', ldrLap); phase = 2; }
      else if (ldrLap >= 37 && phase === 2) { weather.setForcedCondition('CLOUDY', ldrLap); phase = 3; }
      else if (ldrLap >= 43 && phase === 3) { weather.setForcedCondition('CLEAR', ldrLap); phase = 4; }
    } else if (mode === 'SC_DRY' && !scFired && ldrLap >= 24) {
      scFired = true;
      rules.triggerFlag('SC');
      rules.notifyScPickedUp();
    }

    if (scBoost > 0) scBoost = Math.max(0, scBoost - dt);
    rules.tick(dt, dt, ldrLap, false, 0);
    weather.step(dt, ldrLap);
    const wx = weather.getSnapshot(ldrLap);
    rules.setGrip(wx.waterDepthMm >= 0.55 ? 'LOW_GRIP' : 'NORMAL');

    physics.step(
      dt,
      drivers.map((d, i) => {
        const baseKmh = track.getTargetSpeedKmh(carT[i]);
        const cornerW = clamp((285 - baseKmh) / 150, 0, 1);
        const wf = weather.getWetTyreFactor(d.tyre);
        return {
          t: carT[i],
          lane: 0,
          idealLane: 0,
          speedKmh: carSpeed[i],
          accelMs2: 0,
          cornerW,
          tyre: d.tyre,
          tyreLife: d.tyreLife,
          paceMode: d.paceMode,
          fuelMode: d.fuelMode,
          inPit: d.inPit,
          flag,
          waterDepthMm: wx.waterDepthMm,
          trackTempC: wx.trackTempC,
          wetSpeedMult: wf.speedMult,
          wetWearMult: wf.wearMult,
          wetTempBias: wf.tempBias,
          damage: d.damage,
          dnf: d.dnf,
        };
      }),
    );

    const allowedAero = rules.getAllowedAero();
    const overtakeEnabled = rules.isOvertakeEnabled(ldrLap);

    for (let i = 0; i < n; i++) {
      const d = drivers[i];
      const phys = physics.getCar(i);
      const inStraight = track.isStraightAt(carT[i]);
      const isWetT = d.tyre === 'INTER' || d.tyre === 'WET';
      if ((!isWetT && wx.waterDepthMm >= 1.2) || (isWetT && wx.waterDepthMm < 0.2)) wrongTyreSec += dt;

      if (d.inPit) {
        pitCd[i] -= dt;
        carSpeed[i] = 80;
        if (pitCd[i] <= 0) {
          d.inPit = false;
          d.pitRequested = false;
          d.tyre = d.pendingPitCompound;
          d.tyreLife = 100;
          d.tyreTemp = 76;
          if (!d.usedCompounds.includes(d.tyre)) d.usedCompounds.push(d.tyre);
          physics.onPitComplete(i, d.tyre);
          pitCount[i]++;
        }
        continue;
      }

      const activePolicy = apxUsesCandidateOnly ? (i < 2 ? policy : DEFAULT_STRATEGY_POLICY) : policy;
      const strat = evaluateTeamStrategy(
        i,
        drivers,
        {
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
          scRestartBoost: scBoost > 0,
        },
        activePolicy,
      );
      d.ersMode = strat.ersMode;
      d.paceMode = strat.paceMode;
      d.fuelMode = strat.fuelMode;
      d.aeroMode = strat.aeroMode;
      d.tactics = strat.tactics;
      if (strat.shouldPit) {
        d.pitRequested = true;
        d.pendingPitCompound = strat.pitCompound;
      }

      if (d.pitRequested && carT[i] >= 0.955) {
        const mateStacked = drivers.some(
          (m) => m.id !== i && m.teamShort === d.teamShort && m.inPit && pitCd[m.id] > 17.0,
        );
        if (mateStacked) doubleStacks++;
        d.inPit = true;
        const scDiscount = flag === 'SC' || flag === 'VSC' ? 9.5 : 0;
        pitCd[i] = 22.5 - scDiscount + (mateStacked ? 4.0 : 0);
        carT[i] = 0.088;
        carLaps[i]++;
        continue;
      }

      // ERS & Tyre wear (matching live main.ts 1:1)
      if (d.ersMode === 'HARVEST') d.ersSoc = Math.min(100, d.ersSoc + 0.55 * 0.15 * (dt / 0.1));
      else if (d.ersMode === 'BALANCED')
        d.ersSoc = Math.max(0, Math.min(100, d.ersSoc + (inStraight ? -0.15 : 0.2) * 0.15 * (dt / 0.1)));
      else if (d.ersMode === 'ATTACK') d.ersSoc = Math.max(0, d.ersSoc - 0.45 * 0.15 * (dt / 0.1));
      else if (d.ersMode === 'MOM') d.ersSoc = Math.max(0, d.ersSoc - 0.85 * 0.15 * (dt / 0.1));

      const baseWear =
        d.tyre === 'SOFT' ? 0.049 : d.tyre === 'MEDIUM' ? 0.034 : d.tyre === 'HARD' ? 0.024 : d.tyre === 'INTER' ? 0.028 : 0.022;
      const paceWear = d.paceMode === 'PUSH' ? 1.38 : d.paceMode === 'STANDARD' ? 1.0 : 0.7;
      const kerbWear = d.tactics.avoidKerbs ? 0.88 : 1.0;
      d.tyreLife = Math.max(5, d.tyreLife - baseWear * paceWear * kerbWear * phys.wearMultiplier * dt);

      const skillFactor = 1 + (d.personality.skill - 0.85) * 0.046;
      const paceFactor = d.paceMode === 'PUSH' ? 1.014 : d.paceMode === 'CONSERVE' ? 0.986 : 1.0;
      const kerbPace = d.tactics.avoidKerbs ? 0.994 : 1.0;
      const speedScale = skillFactor * paceFactor * kerbPace * phys.speedMultiplier;
      let straightBoost = 0;
      if (allowedAero === 'FULL') straightBoost += 7.5 * phys.speedMultiplier;
      else if (allowedAero === 'PARTIAL') straightBoost += 3.5 * phys.speedMultiplier;
      if (d.ersMode === 'MOM' && overtakeEnabled && d.overtakeEligible && d.ersSoc > 2) {
        straightBoost += 11.0 * phys.speedMultiplier;
      } else if ((d.ersMode === 'ATTACK' || d.ersMode === 'MOM') && d.ersSoc > 2) {
        straightBoost += 4.0 * phys.speedMultiplier;
      }

      const flagCap = flag === 'SC' || flag === 'SC_IN' ? 0.66 : flag === 'VSC' ? 0.62 : 1.0;
      // Average Bahrain track speed with real aerodynamic/tyre/fuel multipliers
      const targetSpd = Math.min(
        342,
        (track.getTargetSpeedKmh(carT[i]) * speedScale + (inStraight ? straightBoost : 0) + phys.slipstreamKmh) * flagCap,
      );
      carSpeed[i] = carSpeed[i] * 0.35 + targetSpd * 0.65;

      const prevT = carT[i];
      const nextT = (prevT + ((carSpeed[i] / 3.6) * dt) / track.length) % 1;
      if (prevT < 0.06 && nextT >= 0.06) carLaps[i]++;
      carT[i] = nextT;
    }

    // Update live standings & MOM eligibility
    const ranked = drivers
      .map((d, i) => ({ d, prog: carLaps[i] + (((carT[i] - 0.06) % 1) + 1) % 1 }))
      .sort((a, b) => b.prog - a.prog);
    const ldrProg = ranked[0].prog;
    ranked.forEach((r, idx) => {
      r.d.position = idx + 1;
      r.d.gapSeconds = Math.max(0, (ldrProg - r.prog) * 96.8);
      const ahead = idx > 0 ? ranked[idx - 1].d : null;
      r.d.overtakeEligible = Boolean(overtakeEnabled && ahead && r.d.gapSeconds - ahead.gapSeconds < 1.0);
    });
  }

  let dryDsq = 0;
  let minFuelKg = Infinity;
  let endTyreSum = 0;
  for (let i = 0; i < n; i++) {
    const f = physics.getCar(i).fuelKg;
    if (f < minFuelKg) minFuelKg = f;
    if (!rules.checkMandatoryTyres(drivers[i].usedCompounds)) dryDsq++;
    endTyreSum += drivers[i].tyreLife;
  }
  const top4Ids = new Set([0, 1, 2, 3]); // VER, NOR, LEC, HAM
  const top4InTop6 = drivers.filter((d) => top4Ids.has(d.id) && d.position <= 6).length;
  return {
    raceSec: tSec,
    apxPosAvg: (drivers[0].position + drivers[1].position) / 2,
    top4Accuracy: top4InTop6 / 4,
    avgPits: Array.from(pitCount).reduce((a, b) => a + b, 0) / n,
    minFuelKg,
    dryDsq,
    doubleStacks,
    wrongTyreLaps: wrongTyreSec / n / 98,
    avgTyreEnd: endTyreSum / n,
  };
}

function evaluateStrategyGenome(g: StrategyPolicyGenome) {
  // Competitive head-to-head (APEX Auto-Manager uses candidate vs baseline grid) + full-grid balance!
  const dryH2H = simStrategicRace(g, 'DRY', true);
  const dryAll = simStrategicRace(g, 'DRY', false);
  const mixAll = simStrategicRace(g, 'MIXED', false);
  const scH2H = simStrategicRace(g, 'SC_DRY', true);

  const dsqPen = (dryH2H.dryDsq + dryAll.dryDsq + mixAll.dryDsq + scH2H.dryDsq) * 300;
  const minFuel = Math.min(dryH2H.minFuelKg, dryAll.minFuelKg, mixAll.minFuelKg, scH2H.minFuelKg);
  const fuelPen = minFuel < 1.8 ? (1.8 - minFuel) * 140 : 0;
  const stackPen = (dryAll.doubleStacks + mixAll.doubleStacks + scH2H.doubleStacks) * 10;
  const wrongPen = mixAll.wrongTyreLaps * 28;
  // Sweet spot dry pit avg ~1.5..2.1 stops/car
  const pitReg = Math.abs(dryAll.avgPits - 1.75) * 18;
  // Reward faster race completion, APEX Auto-Manager beating baseline rivals, and realistic top-4 contention!
  const speedScore = (5700 - dryAll.raceSec) * 0.45 + (5700 - scH2H.raceSec) * 0.25;
  const rankScore = (12 - dryH2H.apxPosAvg) * 18 + (12 - scH2H.apxPosAvg) * 14 + (12 - mixAll.apxPosAvg) * 10;
  const realismScore = (dryAll.top4Accuracy + mixAll.top4Accuracy) * 25 + Math.min(35, dryAll.avgTyreEnd) * 0.4;

  const fitness = speedScore + rankScore + realismScore - dsqPen - fuelPen - stackPen - wrongPen - pitReg;
  return { fitness, dryH2H, dryAll, mixAll, scH2H, minFuel };
}

function clampGenome(g: StrategyPolicyGenome): StrategyPolicyGenome {
  const out = { ...g };
  for (const k of KEYS) out[k] = clamp(out[k], STRATEGY_POLICY_BOUNDS[k].min, STRATEGY_POLICY_BOUNDS[k].max);
  return out;
}

function main() {
  const rng = mulberry32(20261215);
  console.log('=== BAHRAIN 2026 AUTO-MANAGER & 11-TEAM STRATEGY — CMA-ES TRAINING ===\n');
  const base = evaluateStrategyGenome(DEFAULT_STRATEGY_POLICY);
  console.log(
    `[BASELINE] fit=${base.fitness.toFixed(1)} | dryTime=${(base.dryAll.raceSec / 60).toFixed(2)}m pits=${base.dryAll.avgPits.toFixed(2)} | apxDry=P${base.dryH2H.apxPosAvg.toFixed(1)} apxSC=P${base.scH2H.apxPosAvg.toFixed(1)} apxMix=P${base.mixAll.apxPosAvg.toFixed(1)} | minFuel=${base.minFuel.toFixed(1)}kg dsq=${base.dryAll.dryDsq} stack=${base.mixAll.doubleStacks}`,
  );

  const GENS = 14;
  const POP = 12;
  const ELITES = 4;
  let mean = { ...DEFAULT_STRATEGY_POLICY };
  const sigma: Record<keyof StrategyPolicyGenome, number> = {} as Record<keyof StrategyPolicyGenome, number>;
  for (const k of KEYS) sigma[k] = (STRATEGY_POLICY_BOUNDS[k].max - STRATEGY_POLICY_BOUNDS[k].min) * 0.22;

  let bestG = { ...mean };
  let bestE = base;

  for (let gen = 1; gen <= GENS; gen++) {
    const cands: { g: StrategyPolicyGenome; e: ReturnType<typeof evaluateStrategyGenome> }[] = [
      { g: { ...mean }, e: evaluateStrategyGenome(mean) },
    ];
    for (let c = 1; c < POP; c++) {
      const sample = { ...mean };
      for (const k of KEYS) sample[k] = mean[k] + randn(rng) * sigma[k];
      const cl = clampGenome(sample);
      cands.push({ g: cl, e: evaluateStrategyGenome(cl) });
    }
    cands.sort((a, b) => b.e.fitness - a.e.fitness);
    if (cands[0].e.fitness > bestE.fitness) {
      bestE = cands[0].e;
      bestG = { ...cands[0].g };
    }

    const w = [0.46, 0.28, 0.16, 0.1];
    const nextMean = { ...mean };
    for (const k of KEYS) {
      let s = 0;
      for (let e = 0; e < ELITES; e++) s += cands[e].g[k] * w[e];
      nextMean[k] = s;
      let v = 0;
      for (let e = 0; e < ELITES; e++) v += w[e] * (cands[e].g[k] - mean[k]) ** 2;
      const span = STRATEGY_POLICY_BOUNDS[k].max - STRATEGY_POLICY_BOUNDS[k].min;
      sigma[k] = clamp(sigma[k] * 0.78 + Math.sqrt(v) * 0.34, span * 0.025, span * 0.28);
    }
    mean = clampGenome(nextMean);
    const b = cands[0].e;
    console.log(
      `[GEN ${String(gen).padStart(2, '0')}/${GENS}] fit=${b.fitness.toFixed(1)} (best=${bestE.fitness.toFixed(1)}) | dry=${(b.dryAll.raceSec / 60).toFixed(2)}m pits=${b.dryAll.avgPits.toFixed(2)} | apxDry=P${b.dryH2H.apxPosAvg.toFixed(1)} apxSC=P${b.scH2H.apxPosAvg.toFixed(1)} apxMix=P${b.mixAll.apxPosAvg.toFixed(1)} | fuel=${b.minFuel.toFixed(1)}kg dsq=${b.dryAll.dryDsq} stack=${b.mixAll.doubleStacks}`,
    );
  }

  console.log('\n=== STRATEGY TRAINING COMPLETE ===');
  console.log(
    `[FINAL]    fit=${bestE.fitness.toFixed(1)} (+${(bestE.fitness - base.fitness).toFixed(1)}) | dry=${(bestE.dryAll.raceSec / 60).toFixed(2)}m pits=${bestE.dryAll.avgPits.toFixed(2)} | apxDry=P${bestE.dryH2H.apxPosAvg.toFixed(1)} apxSC=P${bestE.scH2H.apxPosAvg.toFixed(1)} apxMix=P${bestE.mixAll.apxPosAvg.toFixed(1)} | fuel=${bestE.minFuel.toFixed(1)}kg dsq=${bestE.dryAll.dryDsq} stack=${bestE.mixAll.doubleStacks}`,
  );
  const rounded: Record<string, number> = {};
  for (const k of KEYS) rounded[k] = Number(bestG[k].toFixed(3));
  console.log('\nTRAINED_STRATEGY_POLICY_JSON:');
  console.log(JSON.stringify(rounded, null, 2));
}

main();
