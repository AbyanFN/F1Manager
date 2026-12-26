import type {
  AeroMode,
  DriverState,
  DriverTactics,
  ErsMode,
  FuelMode,
  PaceMode,
  RaceFlag,
  TyreCompound,
} from '../types';
import { INTER_CROSSOVER_MM, type WeatherSnapshot } from './weather';
import { bestTyreClass, pickWeatherStop, predictWaterDepthMm, tyreClassOf } from './weatherStrategy';
import { toPhysicsPaceMode, type ActiveRaceStrategyPlan } from './raceStrategyPlanner';
import type { AiRacePlan } from './aiRacePlan';
import { TRAINED_STRATEGY_POLICY, type StrategyPolicyGenome } from './strategyPolicy';

export interface TeamStrategyProfile {
  code: string;
  styleName: string;
  planSummary: string;
  pitThreshold: number;
  undercutBias: number;
  pushThresholdScore: number;
  scGambleThreshold: number;
  weatherRisk: number; // 0..1 willingness to gamble early on crossovers
}

const TEAM_PROFILES: Record<string, TeamStrategyProfile> = {
  RBS: {
    code: 'RBS',
    styleName: 'ADAPTIVE SPLIT 2-STOP',
    planSummary: 'SPLIT S/M -> H · COVER UNDERCUT',
    pitThreshold: 29,
    undercutBias: 0.65,
    pushThresholdScore: 0.5,
    scGambleThreshold: 58,
    weatherRisk: 0.64,
  },
  FER: {
    code: 'FER',
    styleName: 'AGGRESSIVE UNDERCUT',
    planSummary: 'S -> M -> S · EARLY BOX & PUSH',
    pitThreshold: 33,
    undercutBias: 0.85,
    pushThresholdScore: 0.4,
    scGambleThreshold: 60,
    weatherRisk: 0.78,
  },
  MCL: {
    code: 'MCL',
    styleName: 'REACTIVE PACE COVER',
    planSummary: 'M -> H -> M · MATCH RIVAL WINDOWS',
    pitThreshold: 28,
    undercutBias: 0.6,
    pushThresholdScore: 0.55,
    scGambleThreshold: 55,
    weatherRisk: 0.58,
  },
  MER: {
    code: 'MER',
    styleName: 'LONG-STINT OVERCUT',
    planSummary: 'M -> H · EXTEND CLEAN AIR & OVERCUT',
    pitThreshold: 23,
    undercutBias: 0.25,
    pushThresholdScore: 0.7,
    scGambleThreshold: 50,
    weatherRisk: 0.35,
  },
  AST: {
    code: 'AST',
    styleName: 'ALTERNATE 1-STOP',
    planSummary: 'H -> M · CONSERVER LONG STINT',
    pitThreshold: 22,
    undercutBias: 0.3,
    pushThresholdScore: 0.75,
    scGambleThreshold: 48,
    weatherRisk: 0.3,
  },
  WIL: {
    code: 'WIL',
    styleName: 'SC / VSC OPPORTUNIST',
    planSummary: 'GAMBLE CHEAP STOP & STRAIGHT SPEED',
    pitThreshold: 26,
    undercutBias: 0.45,
    pushThresholdScore: 0.6,
    scGambleThreshold: 66,
    weatherRisk: 0.85,
  },
  RBR: {
    code: 'RBR',
    styleName: 'HIGH-ATTACK TRACK POS',
    planSummary: 'S -> H -> M · TRACK POSITION FIRST',
    pitThreshold: 31,
    undercutBias: 0.78,
    pushThresholdScore: 0.35,
    scGambleThreshold: 58,
    weatherRisk: 0.82,
  },
  ALP: {
    code: 'ALP',
    styleName: 'MIDFIELD UNDERCUT',
    planSummary: 'S -> M -> H · JUMP TRAFFIC EARLY',
    pitThreshold: 30,
    undercutBias: 0.72,
    pushThresholdScore: 0.45,
    scGambleThreshold: 62,
    weatherRisk: 0.7,
  },
  HAA: {
    code: 'HAA',
    styleName: 'CONTRARIAN HARD-RUNNER',
    planSummary: 'H -> M -> S · EXTEND STINT 1',
    pitThreshold: 23,
    undercutBias: 0.32,
    pushThresholdScore: 0.65,
    scGambleThreshold: 68,
    weatherRisk: 0.64,
  },
  AUD: {
    code: 'AUD',
    styleName: 'METHODICAL FACTORY 2-STOP',
    planSummary: 'M -> H -> M · CLEAN THERMAL PACE',
    pitThreshold: 27,
    undercutBias: 0.54,
    pushThresholdScore: 0.56,
    scGambleThreshold: 54,
    weatherRisk: 0.48,
  },
  CAD: {
    code: 'CAD',
    styleName: 'BOLD SC & WEATHER GAMBLER',
    planSummary: 'OFFSET TYRES · CHASE SC WINDOW',
    pitThreshold: 25,
    undercutBias: 0.5,
    pushThresholdScore: 0.52,
    scGambleThreshold: 72,
    weatherRisk: 0.88,
  },
};

export interface StrategyDecision {
  ersMode: ErsMode;
  paceMode: PaceMode;
  fuelMode: FuelMode;
  aeroMode: AeroMode;
  tactics: DriverTactics;
  shouldPit: boolean;
  pitCompound: TyreCompound;
  repairWing: boolean;
  styleName: string;
  /** The stop is a wet/dry tyre change rather than wear or tactics. */
  weatherStop?: boolean;
  /** Preserve the pit box for a close teammate already called in. */
  deferPlannedStop?: boolean;
}

export interface StrategyContext {
  fuelBurnPerLapRef?: number;
  lastPitLap?: (carId: number) => number | undefined;
  lap: number;
  leaderLap?: number;
  totalLaps: number;
  flag: RaceFlag;
  overtakeEnabled: boolean;
  inStraight: boolean;
  slipstreamKmh: number;
  carcassTemp: number;
  blistering: number;
  fuelKg: number;
  weather: WeatherSnapshot;
  mustUseSecondDry: boolean;
  isBusyInPit: boolean;
  scRestartBoost?: boolean;
  isSprint?: boolean;
  /** Per-car template shaped by the race engineer; without it the car follows plain team DNA. */
  racePlan?: AiRacePlan | null;
  /** Laps (0..1) to the last point where the car can still turn in; weather calls wait for it. */
  lapsToPitEntry?: number;
  lapSec?: number;
  pitLossSec?: number;
}

export function getTeamProfile(teamShort: string): TeamStrategyProfile {
  return TEAM_PROFILES[teamShort] ?? TEAM_PROFILES.MER;
}

export function getTeamPlanSummary(
  teamShort: string,
  remainingLaps: number,
  weather: WeatherSnapshot,
  isSprint = false,
): string {
  const prof = getTeamProfile(teamShort);
  const f2 = weather.forecast[1];
  if (weather.recommendedTyre !== 'DRY') {
    if (weather.trend === 'DRYING' && weather.lapsToDry !== null && weather.lapsToDry <= 3) {
      return `${prof.styleName} · DRY CROSSOVER IN ${weather.lapsToDry}L`;
    }
    return `${prof.styleName} · BOX ${weather.recommendedTyre} (${weather.waterDepthMm.toFixed(1)}mm)`;
  }
  if (weather.lapsToRain !== null && weather.lapsToRain <= 5) {
    return `${prof.styleName} · HOLD FOR RAIN IN ${weather.lapsToRain}L (${f2?.rainPct ?? 65}%)`;
  }
  if (f2 && f2.rainPct >= 55) {
    return `${prof.styleName} · RADAR +2L RAIN (${f2.rainPct}%)`;
  }
  if (isSprint) return `${prof.styleName} · SPRINT 0-STOP (${remainingLaps}L LEFT)`;
  if (remainingLaps <= 16) return `${prof.styleName} · FINAL SPRINT (${remainingLaps}L LEFT)`;
  return `${prof.styleName} · ${prof.planSummary}`;
}

/** A green-flag stop costs ~22 s; with fewer laps left than this, fresh tyres do not earn it back. */
const STOP_PAYBACK_LAPS = 8;
/** Even tyres past the cliff are nursed home when only this many laps remain. */
const NURSE_HOME_LAPS = 5;
/** Limits for a template-shifted pit threshold: never waits for the cliff, never bins healthy tyres. */
const PIT_THRESHOLD_MIN = 17;
const PIT_THRESHOLD_MAX = 42;

// Retain the pre-stop interval even after pit-lane time changes the running order.
const coverWindows = new WeakMap<DriverState, { rival: DriverState; lap: number }>();

/** With more life left than this there is nothing to cover: a fresh-tyre stop only gives the place away. */
const COVER_MAX_TYRE_LIFE = 62;
/** In the opening stint a stop is still owed anyway, so covering a little earlier is worth it. */
const COVER_MAX_TYRE_LIFE_FIRST_STINT = 75;

/** A pace or fuel call stands for at least this much of a lap (~17-25 s) before the pitwall changes it. */
const MODE_HOLD_LAPS = 0.25;
/** Heat a car must shed before it stops conserving, or may gain before it stops pushing (deg C). */
const PACE_TEMP_BAND_C = 1.5;
interface ModeHold<T> {
  mode: T;
  changedAt: number;
  held: boolean;
}
const paceHolds = new WeakMap<DriverState, ModeHold<PaceMode>>();
const fuelHolds = new WeakMap<DriverState, ModeHold<FuelMode>>();

/**
 * Tyre temperature, tow and gaps swing between straights and corners, so a raw decision flips
 * PUSH <-> CONSERVE every few seconds. Keeps the current mode until the hold is over; `urgent` calls
 * (heat, fuel, damage, flags) go through at once.
 */
function holdMode<T>(
  holds: WeakMap<DriverState, ModeHold<T>>,
  d: DriverState,
  wanted: T,
  lapPos: number | undefined,
  urgent: boolean,
): T {
  if (lapPos === undefined) return wanted;
  const h = holds.get(d);
  if (!h) {
    holds.set(d, { mode: wanted, changedAt: lapPos, held: false });
    return wanted;
  }
  if (h.held) {
    const since = lapPos - h.changedAt;
    if (since - Math.floor(since) >= MODE_HOLD_LAPS) h.held = false;
  }
  if (wanted !== h.mode && (!h.held || urgent)) {
    h.mode = wanted;
    h.changedAt = lapPos;
    h.held = true;
  }
  return h.mode;
}

/** Two cars of one team closer than this cannot be serviced back to back without queueing. */
const TEAM_SPLIT_GAP_SEC = 4;
/** Last lap on which the second car of a split team still waits, and the compound its teammate took. */
const splitHolds = new WeakMap<DriverState, { untilLap: number; mateCompound: TyreCompound | null }>();

/** A pitwall of average nerve; braver ones act on the radar earlier, cautious ones wait to see the water. */
const AVERAGE_WEATHER_RISK = 0.55;
/** From the pit entry until the car is back up to speed, in laps. */
const PIT_TO_SPEED_LAPS = 0.25;
/** Nobody fits rain tyres on a dry line, whatever the radar says: this much water has to be down first. */
const DAMP_LINE_MM = 0.15;
/** Weather calls are only made this close to the pit entry, on the latest radar. */
const WEATHER_CALL_LAPS = 0.45;
/** Stop time a Safety Car or VSC leaves, measured in 3D races at Bahrain. */
const NEUTRAL_STOP_TIME = 0.62;

/** Seconds a stop costs on its own account: little when these tyres have to come off soon anyway. */
function weatherStopCostSec(pitLossSec: number, tyreLife: number, flag: RaceFlag): number {
  const due = tyreLife >= 45 ? 1 : tyreLife <= 20 ? 0.35 : 0.35 + ((tyreLife - 20) / 25) * 0.65;
  return pitLossSec * due * (flag === 'SC' || flag === 'VSC' ? NEUTRAL_STOP_TIME : 1);
}

function mandatoryStopDue(ctx: StrategyContext): boolean {
  const remaining = ctx.totalLaps - Math.max(ctx.lap, ctx.leaderLap ?? ctx.lap);
  return !ctx.isSprint && ctx.mustUseSecondDry && remaining >= 1 && remaining <= 3;
}

export function evaluateTeamStrategy(
  idx: number,
  drivers: DriverState[],
  ctx: StrategyContext,
  stratPolicy: StrategyPolicyGenome = TRAINED_STRATEGY_POLICY,
): StrategyDecision {
  const d = drivers[idx];
  const prof = getTeamProfile(d.teamShort);
  const remLaps = Math.max(1, ctx.totalLaps - ctx.lap);
  const isSprint = Boolean(ctx.isSprint);
  const effectiveMustUseSecondDry = !isSprint && ctx.mustUseSecondDry;
  const rp = ctx.racePlan;
  const pitThreshold = rp
    ? Math.min(PIT_THRESHOLD_MAX, Math.max(PIT_THRESHOLD_MIN, prof.pitThreshold + rp.pitThresholdShift))
    : prof.pitThreshold;
  const undercutBias = prof.undercutBias * (rp?.undercutMult ?? 1);
  const weatherRisk = prof.weatherRisk * (rp?.weatherRiskMult ?? 1);

  // Check teammate & immediate rival ahead for tactical undercut / dirty-air decisions
  const teammate = drivers.find((other) => other.id !== d.id && other.teamShort === d.teamShort);
  const teammateBusy = Boolean(teammate && (teammate.inPit || teammate.pitRequested));
  const rivalAhead = drivers.find((other) => !other.dnf && other.position === d.position - 1);
  const gapAheadSec = rivalAhead ? Math.max(0, d.gapSeconds - rivalAhead.gapSeconds) : 99;
  const inDirtyAirTrain = Boolean(rivalAhead && gapAheadSec < 1.35 && !ctx.inStraight);
  const lapPos = ctx.lapsToPitEntry === undefined ? undefined : 1 - ctx.lapsToPitEntry;
  const inEndSprint = remLaps <= stratPolicy.endSprintLaps && ctx.flag === 'GREEN';
  const burn = ctx.fuelBurnPerLapRef && Number.isFinite(ctx.fuelBurnPerLapRef) && ctx.fuelBurnPerLapRef > 0
    ? ctx.fuelBurnPerLapRef : 1.78;
  const fuelNeeded = remLaps * burn;
  const fuelMarginLaps = ctx.fuelKg / burn - remLaps;

  // ERS decision tailored by track position, dirty-air staging, end-sprint & driver aggression
  const harvestFloor =
    d.personality.aggression > 0.78
      ? Math.max(10, stratPolicy.ersHarvestFloorPct - 5)
      : stratPolicy.ersHarvestFloorPct;
  let ersMode: ErsMode = 'BALANCED';
  if (ctx.overtakeEnabled && d.overtakeEligible && ctx.inStraight && d.ersSoc > 18) {
    ersMode = 'MOM';
  } else if (inEndSprint && d.ersSoc > 12 && ctx.inStraight) {
    ersMode = 'ATTACK';
  } else if (
    d.ersSoc < harvestFloor ||
    (inDirtyAirTrain && ctx.carcassTemp > stratPolicy.dirtyAirConserveTempC && d.ersSoc < 78)
  ) {
    ersMode = 'HARVEST';
  } else if (
    d.position > 1 &&
    d.ersSoc > stratPolicy.ersDeployThresholdPct &&
    (ctx.slipstreamKmh > 1.2 ||
      (gapAheadSec < 1.8 && ctx.inStraight) ||
      (prof.undercutBias > 0.72 && d.personality.aggression > 0.75))
  ) {
    ersMode = 'ATTACK';
  } else if (d.ersSoc > 90 && ctx.inStraight && ctx.flag === 'GREEN' && ctx.weather.waterDepthMm < 0.55) {
    // A full battery harvests nothing, so spend the surplus on the straights, also in clean air.
    ersMode = 'ATTACK';
  }

  // Pace mode decision tailored by team DNA, undercut push, dirty-air thermal saving & end-sprint
  let paceMode: PaceMode = 'STANDARD';
  const heldPace = lapPos === undefined ? undefined : paceHolds.get(d)?.mode;
  const coolBand = heldPace === 'CONSERVE' ? PACE_TEMP_BAND_C : 0;
  const pushBand = heldPace === 'PUSH' ? PACE_TEMP_BAND_C : 0;
  const pushFloor =
    prof.pitThreshold <= 24 ? stratPolicy.cleanAirPushMinLife + 8 : stratPolicy.cleanAirPushMinLife;
  if (
    ctx.carcassTemp > 105.5 - coolBand ||
    ctx.blistering > 15 ||
    ctx.fuelKg < fuelNeeded ||
    d.damage.powerUnit < 65 ||
    (rivalAhead && gapAheadSec < 1.35 && ctx.carcassTemp > stratPolicy.dirtyAirConserveTempC - coolBand && !inEndSprint)
  ) {
    paceMode = 'CONSERVE';
  } else if (
    (inEndSprint && d.tyreLife > 22 && ctx.carcassTemp < 104 + pushBand) ||
    (d.tyreLife > pushFloor &&
      ctx.carcassTemp < 100.5 + pushBand &&
      d.position > 1 &&
      (ctx.slipstreamKmh > 1 ||
        gapAheadSec < stratPolicy.undercutTriggerGapSec ||
        prof.undercutBias > 0.72 ||
        d.personality.aggression > 0.82) &&
      prof.pushThresholdScore <= 0.75)
  ) {
    paceMode = 'PUSH';
  }
  paceMode = holdMode(
    paceHolds,
    d,
    paceMode,
    lapPos,
    ctx.flag !== 'GREEN' ||
      (paceMode === 'CONSERVE' && (ctx.carcassTemp > 107 || ctx.blistering > 15 || d.damage.powerUnit < 65)),
  );

  // Fuel mode tailored by trained fuel margin, end-sprint surplus burn, PU health & attack urgency
  let fuelMode: FuelMode = 'BALANCED';
  if (fuelMarginLaps < stratPolicy.fuelSaveMarginLaps || ctx.carcassTemp > 107 || d.damage.powerUnit < 65) {
    fuelMode = 'CONSERVE';
  } else if (
    ctx.flag === 'GREEN' &&
    ((inEndSprint && fuelMarginLaps > 0.45) ||
      (fuelMarginLaps > 1.2 &&
        d.position > 1 &&
        (ctx.slipstreamKmh > 1.5 || prof.undercutBias > 0.7 || d.personality.aggression > 0.82)))
  ) {
    fuelMode = 'PUSH';
  }
  fuelMode = holdMode(
    fuelHolds,
    d,
    fuelMode,
    lapPos,
    ctx.flag !== 'GREEN' || (fuelMode === 'CONSERVE' && (fuelMarginLaps < 0 || d.damage.powerUnit < 65)),
  );

  // Active Aero mode tailored by standing water & front wing integrity
  const aeroMode: AeroMode = ctx.weather.waterDepthMm >= 1.2 || d.damage.frontWing < 65 ? 'Z' : 'AUTO';

  // Driver Racecraft Tactics unique to Team DNA + Driver Personality
  let overtake: DriverTactics['overtake'] =
    d.tyreLife > 45 &&
    d.damage.frontWing > 75 &&
    (prof.undercutBias > 0.72 || d.personality.aggression > 0.78 || (remLaps <= 12 && d.position > 1))
      ? 'HIGH'
      : d.tyreLife < 34 || d.damage.frontWing < 75 || prof.pitThreshold <= 24
        ? 'LOW'
        : 'MED';
  const defend = d.damage.frontWing >= 68 && d.tyreLife >= 24 && (d.personality.defending > 0.45 || d.position <= 5);
  let avoidKerbs =
    d.tyreLife < 44 ||
    ctx.blistering > 10 ||
    d.damage.suspension < 75 ||
    d.damage.floor < 75 ||
    ctx.weather.waterDepthMm >= 0.55 ||
    (prof.pitThreshold <= 24 && remLaps > 14);
  const holdPosition = Boolean(
    teammate &&
      !teammate.dnf &&
      teammate.position === d.position - 1 &&
      d.gapSeconds - teammate.gapSeconds < 1.8 &&
      ((remLaps <= 8 && d.position <= 3) || (d.tyreLife < teammate.tyreLife - 12 && prof.undercutBias < 0.75)),
  );

  // Flag-Adaptive Energy, Fuel, Tyre & Restart Overrides (SC / VSC / Red / Restart)
  if (ctx.flag === 'SC' || ctx.flag === 'VSC' || ctx.flag === 'RED_RETURN') {
    paceMode = 'CONSERVE';
    fuelMode = 'CONSERVE';
    ersMode = 'HARVEST';
    overtake = 'LOW';
    avoidKerbs = true;
  } else if (ctx.flag === 'SC_IN' || ctx.flag === 'VSC_ENDING') {
    paceMode = 'STANDARD';
    fuelMode = 'BALANCED';
    ersMode = 'BALANCED';
    overtake = 'LOW';
  } else if (ctx.scRestartBoost && ctx.flag === 'GREEN') {
    paceMode = d.tyreLife > 28 && ctx.carcassTemp < 106 ? 'PUSH' : 'STANDARD';
    ersMode = ctx.overtakeEnabled && d.overtakeEligible && ctx.inStraight ? 'MOM' : 'ATTACK';
    if (d.tyreLife > 35 && d.damage.frontWing > 75) overtake = 'HIGH';
  }
  const tactics: DriverTactics = { overtake, defend, avoidKerbs, holdPosition };

  // Damage repair priority
  const repairWing = d.damage.frontWing < 58 || d.damage.rearWing < 55;

  // Predictive Weather Crossover & Forecast-Reading Engine (+2L / +5L radar + drying trend)
  const depth = ctx.weather.waterDepthMm;
  const f2 = ctx.weather.forecast[1];
  const tyreClass = tyreClassOf(d.tyre);
  const isWetTyre = tyreClass !== 'DRY';
  const misread = rp?.weatherMisreads?.[(ctx.lap >> 3) & 3] ?? 0;
  const toEntry = ctx.lapsToPitEntry ?? 0.25;
  const rejoinLaps = toEntry + PIT_TO_SPEED_LAPS;

  // Fresh slicks fitted just before the rain are wasted: hold a routine stop while the crossover is near.
  const rainSoon = isWetTyre
    ? Boolean((f2 && f2.rainPct >= 55) || (ctx.weather.lapsToRain !== null && ctx.weather.lapsToRain <= 3))
    : depth < INTER_CROSSOVER_MM &&
      (predictWaterDepthMm(ctx.weather, 2) >= INTER_CROSSOVER_MM || predictWaterDepthMm(ctx.weather, 4) >= INTER_CROSSOVER_MM);
  // Brave pitwalls go on the first drops, cautious ones wait until the line is visibly wet.
  const seesRain = isWetTyre || depth >= DAMP_LINE_MM + (AVERAGE_WEATHER_RISK - weatherRisk) * 0.3;
  const weatherTarget =
    toEntry <= WEATHER_CALL_LAPS && seesRain && !ctx.isBusyInPit
      ? pickWeatherStop(
          ctx.weather,
          tyreClass,
          remLaps,
          rejoinLaps + (weatherRisk - AVERAGE_WEATHER_RISK) * 0.9,
          misread,
          weatherStopCostSec(ctx.pitLossSec ?? 22, d.tyreLife, ctx.flag) * (1.35 - 0.5 * weatherRisk),
          ctx.lapSec,
        )
      : null;
  const wrongWetState = weatherTarget !== null;

  // Under SC / VSC, opportunistically grab a ~10s cheaper pit stop (never wasting track pos on fresh tyres)
  // A cheap stop never swaps healthy rain tyres for new ones, or fits them just before slicks are due; the class change itself is weatherTarget.
  const keepRainTyres = isWetTyre && (d.tyreLife >= 50 || predictWaterDepthMm(ctx.weather, 4) < INTER_CROSSOVER_MM);
  const vscScStop =
    !isSprint &&
    (ctx.flag === 'VSC' || ctx.flag === 'SC') &&
    !rainSoon &&
    !keepRainTyres &&
    (d.tyreLife < prof.scGambleThreshold + (rp?.scShift ?? 0) + stratPolicy.scCheapStopBonusLife ||
      (effectiveMustUseSecondDry && d.tyreLife < 72 && ctx.lap >= 7)) &&
    ctx.lap >= 6 &&
    remLaps > 4;

  // Smart Undercut Trigger: jump rival directly ahead on worn tyres when within undercut window!
  const undercutStop =
    !isSprint &&
    ctx.flag === 'GREEN' &&
    !rainSoon &&
    !isWetTyre &&
    ctx.lap >= 10 &&
    remLaps > stratPolicy.lateHoldRemLaps + 4 &&
    Boolean(rivalAhead && rivalAhead.teamShort !== d.teamShort) &&
    gapAheadSec <= stratPolicy.undercutTriggerGapSec &&
    d.tyreLife < pitThreshold + stratPolicy.undercutEarlyWindow * undercutBias &&
    (rivalAhead?.tyreLife ?? 100) < 52;

  const behind = drivers.find(other => !other.dnf && other.position === d.position + 1);
  const close = behind && behind.teamShort !== d.teamShort && behind.gapSeconds >= d.gapSeconds
    && behind.gapSeconds - d.gapSeconds < 3.5;
  const window = coverWindows.get(d);
  if (ctx.isBusyInPit || (window && (window.lap > ctx.lap || ctx.lap - window.lap > 2))) coverWindows.delete(d);
  else if (close && (behind.pitRequested || behind.inPit)) coverWindows.set(d, { rival: behind, lap: ctx.lap });
  const stoppedLastLap = (rival?: DriverState) => !!rival && !rival.dnf && ctx.lastPitLap?.(rival.id) === ctx.lap - 1;
  const coverStop = !isSprint && ctx.flag === 'GREEN' && !rainSoon && !isWetTyre && remLaps > STOP_PAYBACK_LAPS && ctx.lap > 1 &&
    d.tyreLife <= (ctx.lastPitLap?.(d.id) === undefined ? COVER_MAX_TYRE_LIFE_FIRST_STINT : COVER_MAX_TYRE_LIFE) &&
    (ctx.lastPitLap?.(d.id) ?? -1) < ctx.lap - 1 &&
    ((close && stoppedLastLap(behind)) || stoppedLastLap(coverWindows.get(d)?.rival));

  // Hold worn slicks if rain arrives within ~3 laps or close to the flag unless tyres hit critical cliff (< 13%)
  const effPitThresh =
    remLaps <= stratPolicy.lateHoldRemLaps + 6 && !effectiveMustUseSecondDry
      ? Math.max(15, pitThreshold - 7)
      : pitThreshold;
  const wearStop = isSprint
    ? (ctx.flag === 'GREEN' || ctx.flag === 'VSC' || ctx.flag === 'SC') &&
      ctx.lap >= 3 &&
      remLaps > 3 &&
      d.tyreLife < 10
    : ctx.flag === 'GREEN' &&
      ctx.lap >= 3 &&
      remLaps > 3 &&
      ((d.tyreLife < 13 && remLaps > NURSE_HOME_LAPS) ||
        (remLaps > Math.max(stratPolicy.lateHoldRemLaps, STOP_PAYBACK_LAPS) && d.tyreLife < effPitThresh && !rainSoon) ||
        (effectiveMustUseSecondDry && remLaps <= 9 && d.tyreLife < 62 && !isWetTyre));

  const canBox =
    !ctx.isBusyInPit &&
    !d.dnf &&
    ctx.lap < ctx.totalLaps &&
    ctx.flag !== 'CHEQUERED' &&
    ctx.flag !== 'RED' &&
    ctx.flag !== 'RED_RETURN' &&
    ctx.flag !== 'PRE_START';
  const gapToMate = teammate ? Math.abs(d.gapSeconds - teammate.gapSeconds) : 99;
  // Slicks in standing water lose far more per lap than the ~3 s a queued stop costs.
  const criticalAqua = isWetTyre ? depth < 0.4 : depth >= 1.0;
  const criticalTyre = d.tyreLife < 14;
  // Leading teammate gets pit-lane priority on weather crossovers; trailing car waits 1 lap if it would queue
  const mateAheadNeedsSameStop = Boolean(
    wrongWetState &&
      teammate &&
      !teammate.dnf &&
      !teammate.inPit &&
      !teammate.pitRequested &&
      teammate.position < d.position &&
      teammate.tyre === d.tyre &&
      gapToMate < TEAM_SPLIT_GAP_SEC &&
      !criticalAqua,
  );

  // Team Split Strategy: the second car of a pair running nose to tail offsets its dry stop by 1-3 laps.
  const splitActive = ctx.flag === 'GREEN' && !isSprint && !isWetTyre && depth < INTER_CROSSOVER_MM;
  let hold = splitHolds.get(d);
  if (hold && (!splitActive || ctx.isBusyInPit || ctx.lap > hold.untilLap + 1 || hold.untilLap - ctx.lap > 3)) {
    splitHolds.delete(d);
    hold = undefined;
  }
  if (!hold && splitActive && teammate && !teammate.dnf && teammateBusy && !ctx.isBusyInPit && gapToMate < TEAM_SPLIT_GAP_SEC) {
    const delayLaps = d.tyreLife >= pitThreshold + 4 ? 3 : d.tyreLife >= 22 ? 2 : 1;
    hold = {
      untilLap: ctx.lap + delayLaps,
      // Tyres too worn for a real offset: split on compound instead.
      mateCompound: delayLaps === 1 ? teammate.pendingPitCompound : null,
    };
    splitHolds.set(d, hold);
  }
  // Both cars due together: the leading one is called first, the trailing one waits its turn.
  const leadMateDueFirst = Boolean(
    splitActive &&
      teammate &&
      !teammate.dnf &&
      !teammateBusy &&
      teammate.position < d.position &&
      gapToMate < TEAM_SPLIT_GAP_SEC &&
      teammate.tyreLife < effPitThresh &&
      remLaps > Math.max(stratPolicy.lateHoldRemLaps, STOP_PAYBACK_LAPS),
  );
  const splitHolding = !criticalTyre && ((hold !== undefined && ctx.lap < hold.untilLap) || leadMateDueFirst);
  const plannedDryStop = !splitHolding && (undercutStop || wearStop);

  const staggerOk =
    !mateAheadNeedsSameStop &&
    (!teammateBusy ||
      gapToMate >= 6.8 ||
      // A queue behind the Safety Car costs less than another lap on old tyres.
      (ctx.flag === 'SC' && vscScStop) ||
      repairWing ||
      criticalAqua ||
      (wrongWetState && gapToMate >= TEAM_SPLIT_GAP_SEC) ||
      (criticalTyre && gapToMate >= 3.6) ||
      ((ctx.flag === 'SC' || ctx.flag === 'VSC') && gapToMate >= 5.0));
  // A healthy tyre or a spent plan must never send a dry GP to the flag on just one compound.
  const mandatoryStop = mandatoryStopDue(ctx) && !isWetTyre;
  const finalChance = (ctx.leaderLap ?? ctx.lap) >= ctx.totalLaps - 1;
  const shouldPit = canBox && (staggerOk || (mandatoryStop && finalChance)) &&
    (mandatoryStop || repairWing || wrongWetState || vscScStop || coverStop || plannedDryStop);

  // Compound choice aligned with weather crossover forecast + trained stint windows + mandatory 2-dry rule
  const stopClass = weatherTarget ?? bestTyreClass(ctx.weather, remLaps, rejoinLaps, misread);
  let pitCompound: TyreCompound =
    stopClass === 'DRY' ? chooseDryTyre(d, remLaps, effectiveMustUseSecondDry, stratPolicy) : stopClass;
  if (rp && rp.compoundBias !== 0 && !isSprint && stopClass === 'DRY') {
    const biased = biasCompound(pitCompound, rp.compoundBias, remLaps);
    if (!effectiveMustUseSecondDry || !d.usedCompounds.includes(biased)) pitCompound = biased;
  }
  if (hold?.mateCompound && stopClass === 'DRY' && hold.mateCompound === pitCompound && plannedDryStop && !vscScStop) {
    const alternate: TyreCompound = pitCompound === 'MEDIUM' ? 'HARD' : 'MEDIUM';
    if (!effectiveMustUseSecondDry || !d.usedCompounds.includes(alternate)) pitCompound = alternate;
  }
  return {
    ersMode,
    paceMode,
    fuelMode,
    aeroMode,
    tactics,
    shouldPit,
    pitCompound,
    repairWing,
    styleName: prof.styleName,
    weatherStop: shouldPit && wrongWetState,
    deferPlannedStop: teammateBusy && gapToMate < TEAM_SPLIT_GAP_SEC && !criticalTyre,
  };
}

/** Shifts a dry choice one step, but never onto a tyre that cannot reach the flag or a sane next stop. */
function biasCompound(compound: TyreCompound, bias: -1 | 0 | 1, remLaps: number): TyreCompound {
  if (bias > 0) return compound === 'SOFT' ? 'MEDIUM' : compound === 'MEDIUM' && remLaps > 12 ? 'HARD' : compound;
  if (compound === 'HARD') return 'MEDIUM';
  return compound === 'MEDIUM' && remLaps <= 20 ? 'SOFT' : compound;
}

export function chooseRedFlagTyre(
  d: DriverState,
  remLaps: number,
  weather: WeatherSnapshot,
  mustUseSecondDry: boolean,
  stratPolicy: StrategyPolicyGenome = TRAINED_STRATEGY_POLICY,
): TyreCompound {
  const best = bestTyreClass(weather, remLaps, 0.25);
  return best === 'DRY' ? chooseDryTyre(d, remLaps, mustUseSecondDry, stratPolicy) : best;
}

function chooseDryTyre(
  d: DriverState,
  remLaps: number,
  mustUseSecondDry: boolean,
  stratPolicy: StrategyPolicyGenome,
): TyreCompound {
  const prof = getTeamProfile(d.teamShort);
  let pitCompound: TyreCompound;
  if (remLaps <= stratPolicy.stintSoftMaxRemLaps) pitCompound = 'SOFT';
  else if (remLaps <= stratPolicy.stintHardMinRemLaps) pitCompound = prof.undercutBias > 0.45 ? 'MEDIUM' : 'HARD';
  else pitCompound = 'HARD';

  if (mustUseSecondDry && d.usedCompounds.includes(pitCompound)) {
    if (pitCompound === 'HARD') pitCompound = remLaps <= stratPolicy.stintSoftMaxRemLaps + 2 ? 'SOFT' : 'MEDIUM';
    else if (pitCompound === 'MEDIUM') pitCompound = remLaps <= stratPolicy.stintSoftMaxRemLaps + 2 ? 'SOFT' : 'HARD';
    else pitCompound = 'MEDIUM';
  }
  return pitCompound;
}

// ---------------------------------------------------------------------------
// Live pitwall assistant (V4-12): player plan sync, rejoin estimate & callouts.
// ---------------------------------------------------------------------------

export interface PlannedStop {
  lap: number;
  windowStart: number;
  windowEnd: number;
  compound: TyreCompound;
}

export type PlanStatus = 'ON_SCHEDULE' | 'IN_WINDOW' | 'OVERDUE';

const MIN_LAPS_BETWEEN_STOPS = 6;

/** Next stop of the plan once `stintIdx` planned stops are done, or null when the plan runs to the flag. */
export function getNextPlannedStop(
  plan: ActiveRaceStrategyPlan,
  stintIdx: number,
  lastStopLap: number | undefined,
  out: PlannedStop,
): PlannedStop | null {
  const cur = plan.stints[stintIdx];
  const next = plan.stints[stintIdx + 1];
  if (!cur || !next) return null;
  const earliest = lastStopLap === undefined ? 0 : lastStopLap + MIN_LAPS_BETWEEN_STOPS;
  out.lap = Math.max(cur.endLap, earliest);
  if (out.lap >= plan.totalLaps - 1) return null;
  out.windowStart = Math.max(cur.pitWindow[0], earliest);
  out.windowEnd = Math.max(cur.pitWindow[1], out.lap);
  out.compound = next.compound;
  return out;
}

export function getPlanStatus(stop: PlannedStop, lap: number): PlanStatus {
  if (lap > stop.windowEnd) return 'OVERDUE';
  return lap >= stop.windowStart ? 'IN_WINDOW' : 'ON_SCHEDULE';
}

/** An early unplanned stop (wing change on lap 3) must not eat a stop planned for much later. */
export function stopFulfilsPlan(
  plan: ActiveRaceStrategyPlan,
  stintIdx: number,
  lap: number,
  compound: TyreCompound,
): boolean {
  const cur = plan.stints[stintIdx];
  const next = plan.stints[stintIdx + 1];
  if (!cur || !next) return false;
  if (lap >= cur.pitWindow[0] - 8) return true;
  return compound === next.compound && lap - cur.startLap >= (cur.endLap - cur.startLap) / 2;
}

/**
 * AUTO mode: overlays the player's locked plan on the AI decision. In a normal dry race the plan owns the
 * stop lap, compound and stint pace; SC/VSC, rain, a tyre at the cliff or a broken wing hand control back.
 */
export function applyPlayerPlan(
  decision: StrategyDecision,
  d: DriverState,
  ctx: StrategyContext,
  plan: ActiveRaceStrategyPlan,
  stintIdx: number,
  next: PlannedStop | null,
): StrategyDecision {
  const wx = ctx.weather;
  const onWets = d.tyre === 'INTER' || d.tyre === 'WET';
  if (decision.repairWing || decision.weatherStop || onWets || wx.waterDepthMm >= 0.45 || mandatoryStopDue(ctx)) return decision;
  if (decision.deferPlannedStop) {
    decision.shouldPit = false;
    return decision;
  }
  const nextIsDry = next !== null && next.compound !== 'INTER' && next.compound !== 'WET';
  // A repeat compound (M -> M -> H) is fine while a later planned stint still satisfies the two-compound rule.
  const planCompoundLegal =
    nextIsDry &&
    (!ctx.mustUseSecondDry ||
      Boolean(ctx.isSprint) ||
      !d.usedCompounds.includes(next.compound) ||
      plan.stints.some(
        (s, i) => i > stintIdx + 1 && s.compound !== 'INTER' && s.compound !== 'WET' && !d.usedCompounds.includes(s.compound),
      ));
  const canBox = !ctx.isBusyInPit && !d.dnf && ctx.lap < ctx.totalLaps;

  if (ctx.flag === 'SC' || ctx.flag === 'VSC') {
    const cheapPlannedStop =
      canBox && nextIsDry && ctx.lap >= 4 && next.lap - ctx.lap <= 10 && d.tyreLife < 85 &&
      !(wx.lapsToRain !== null && wx.lapsToRain <= 3);
    if (cheapPlannedStop) decision.shouldPit = true;
    if (decision.shouldPit && planCompoundLegal) decision.pitCompound = next.compound;
    return decision;
  }
  if (ctx.flag !== 'GREEN') return decision;

  const stint = plan.stints[stintIdx];
  if (stint) {
    // Saving fuel, cooling the tyres or nursing the engine always comes before the plan. A BALANCED
    // stint may push like any rival does, as long as the tyre still reaches the planned stop.
    const lapsRun = ctx.lap - stint.startLap;
    const lifePerLap = lapsRun > 1 ? (stint.startLifePct - d.tyreLife) / lapsRun : 3;
    const spare = d.tyreLife - Math.max(0, stint.endLap - ctx.lap) * lifePerLap * 1.25;
    const free = decision.paceMode === 'CONSERVE' || (decision.paceMode === 'PUSH' && stint.pace === 'BALANCED' && spare > 24);
    if (!free) decision.paceMode = toPhysicsPaceMode(stint.pace);
  }
  if (d.tyreLife < 14) {
    if (planCompoundLegal) decision.pitCompound = next.compound;
    return decision;
  }
  // Plan finished but the two-compound rule is still open: let the AI find the missing stop.
  if (!next && ctx.mustUseSecondDry && !ctx.isSprint) return decision;

  // Rain due within the out-lap: hold the slick stop briefly rather than stop twice.
  const holdForRain = next !== null && wx.lapsToRain !== null && wx.lapsToRain <= 3 && ctx.lap <= next.lap + 3;
  // A planned wet stop only happens when it is actually wet; the branch above owns that call.
  decision.shouldPit = false;
  if (canBox && nextIsDry && ctx.lap >= next.lap && !holdForRain) {
    decision.shouldPit = true;
    if (planCompoundLegal) decision.pitCompound = next.compound;
  }
  return decision;
}

/**
 * SC/VSC slow the field, so a stop costs less track position. Measured in 3D races at Bahrain by
 * matching the cars actually lost against the gaps before the stop. `stationary` converts extra
 * standstill seconds, which a slower field turns into less gap too.
 */
const NEUTRALISED_PIT_LOSS = {
  SC: { lane: 0.48, stationary: 0.77 },
  VSC: { lane: 0.38, stationary: 0.6 },
};
const FRONT_WING_CHANGE_SEC = 5.5;

export function estimatePitLossSec(
  circuitPitLossSec: number,
  unservedPenaltySec: number,
  changeWing: boolean,
  flag: RaceFlag,
): number {
  const neutral = flag === 'SC' || flag === 'VSC' ? NEUTRALISED_PIT_LOSS[flag] : null;
  const stationaryExtra = unservedPenaltySec + (changeWing ? FRONT_WING_CHANGE_SEC : 0);
  return neutral
    ? circuitPitLossSec * neutral.lane + stationaryExtra * neutral.stationary
    : circuitPitLossSec + stationaryExtra;
}

export interface RejoinEstimate {
  position: number;
  /** Car directly ahead on rejoin, or -1 when rejoining in the lead. */
  aheadId: number;
  gapAheadSec: number;
}

/** Position and gap after losing `lossSec`, on the same gapSeconds scale as the live standings. */
export function estimateRejoin(
  drivers: readonly DriverState[],
  carId: number,
  lossSec: number,
  out: RejoinEstimate,
): RejoinEstimate {
  const myGap = drivers[carId].gapSeconds + lossSec;
  out.position = 1;
  out.aheadId = -1;
  out.gapAheadSec = 0;
  let aheadGap = -Infinity;
  for (const other of drivers) {
    if (other.id === carId || other.dnf || other.gapSeconds > myGap) continue;
    out.position++;
    if (other.gapSeconds > aheadGap) {
      aheadGap = other.gapSeconds;
      out.aheadId = other.id;
    }
  }
  if (out.aheadId >= 0) out.gapAheadSec = myGap - aheadGap;
  return out;
}

export type StrategyCalloutKind = 'RAIN_CROSSOVER' | 'FREE_STOP' | 'COVER_RIVAL' | 'UNDERCUT';

export interface StrategyCallout {
  kind: StrategyCalloutKind;
  targetLap: number;
  compound: TyreCompound;
  lapsAway: number;
  rivalCode: string;
}

export interface CalloutContext {
  lap: number;
  totalLaps: number;
  flag: RaceFlag;
  isSprint: boolean;
  weather: WeatherSnapshot;
  mustUseSecondDry: boolean;
  nextStop: PlannedStop | null;
  /** Seconds the race engineer's rating shaves off a reliable undercut call. */
  strategyError: number;
  lastPitLap: (carId: number) => number | undefined;
  lapSec?: number;
  pitLossSec?: number;
  /** Laps (0..1) to the next pit entry, and whether that entry already belongs to the next lap. */
  lapsToPitEntry?: number;
  entryIsNextLap?: boolean;
}

/** The single most valuable call for this car right now, or null. Weather > SC/VSC > cover > undercut. */
export function pickStrategyCallout(
  d: DriverState,
  drivers: readonly DriverState[],
  ctx: CalloutContext,
): StrategyCallout | null {
  const remLaps = ctx.totalLaps - ctx.lap;
  if (d.dnf || d.inPit || d.pitRequested || remLaps <= 3) return null;
  if (ctx.flag !== 'GREEN' && ctx.flag !== 'SC' && ctx.flag !== 'VSC') return null;
  const wx = ctx.weather;
  const onWets = d.tyre === 'INTER' || d.tyre === 'WET';

  const call = (
    kind: StrategyCalloutKind,
    lapsAway: number,
    compound: TyreCompound,
    rivalCode = '',
  ): StrategyCallout => ({ kind, targetLap: ctx.lap + lapsAway, compound, lapsAway, rivalCode });
  const dryCompound = (): TyreCompound => {
    const planned = ctx.nextStop?.compound;
    if (planned && planned !== 'INTER' && planned !== 'WET') return planned;
    const pick = chooseRedFlagTyre(d, remLaps, wx, ctx.mustUseSecondDry && !ctx.isSprint);
    return pick === 'INTER' || pick === 'WET' ? 'MEDIUM' : pick;
  };

  // Same sums as the AI pitwalls, up to three laps ahead so the player can prepare the stop.
  const firstEntry = ctx.entryIsNextLap ? 1 : 0;
  for (let n = !onWets && wx.waterDepthMm < DAMP_LINE_MM ? 1 : 0; n <= 3; n++) {
    const target = pickWeatherStop(
      wx,
      tyreClassOf(d.tyre),
      remLaps,
      n + (ctx.lapsToPitEntry ?? 0.5) + PIT_TO_SPEED_LAPS,
      0,
      weatherStopCostSec(ctx.pitLossSec ?? 22, d.tyreLife, ctx.flag),
      ctx.lapSec,
    );
    if (target) return call('RAIN_CROSSOVER', n + firstEntry, target === 'DRY' ? dryCompound() : target);
  }
  if (onWets || ctx.isSprint || ctx.lap < 4) return null;

  if (ctx.flag !== 'GREEN') return d.tyreLife < 72 ? call('FREE_STOP', 0, dryCompound()) : null;

  // A stop already made on this tyre set leaves nothing to undercut or cover.
  if (d.tyreLife > 62 || remLaps <= 8) return null;
  for (const rival of drivers) {
    if (rival.dnf || rival.teamShort === d.teamShort) continue;
    const behindSec = rival.gapSeconds - d.gapSeconds;
    const justBoxed = rival.inPit || ctx.lastPitLap(rival.id) === ctx.lap;
    // The pit lane itself opens the gap, so a rival caught mid-stop may already sit further back.
    if (justBoxed && behindSec > 0 && behindSec < 3.5) return call('COVER_RIVAL', 0, dryCompound(), rival.code);
  }
  const windowNear = ctx.nextStop ? ctx.lap >= ctx.nextStop.windowStart - 2 : d.tyreLife < 32;
  if (windowNear && d.tyreLife < 45 - 5 * ctx.strategyError) {
    for (const rival of drivers) {
      if (rival.dnf || rival.inPit || rival.teamShort === d.teamShort) continue;
      const aheadSec = d.gapSeconds - rival.gapSeconds;
      if (aheadSec > 0 && aheadSec <= 2.5 - ctx.strategyError && rival.tyreLife < 55) {
        return call('UNDERCUT', 0, dryCompound(), rival.code);
      }
    }
  }
  return null;
}
