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
import type { WeatherSnapshot } from './weather';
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
  APX: {
    code: 'APX',
    styleName: 'ADAPTIVE SPLIT 2-STOP',
    planSummary: 'SPLIT S/M -> H · COVER UNDERCUT',
    pitThreshold: 29,
    undercutBias: 0.65,
    pushThresholdScore: 0.5,
    scGambleThreshold: 56,
    weatherRisk: 0.6,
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
}

export interface StrategyContext {
  lap: number;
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
}

export function getTeamProfile(teamShort: string): TeamStrategyProfile {
  return TEAM_PROFILES[teamShort] ?? TEAM_PROFILES.APX;
}

export function getTeamPlanSummary(
  teamShort: string,
  remainingLaps: number,
  weather: WeatherSnapshot,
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
  if (remainingLaps <= 16) return `${prof.styleName} · FINAL SPRINT (${remainingLaps}L LEFT)`;
  return `${prof.styleName} · ${prof.planSummary}`;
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

  // Check teammate & immediate rival ahead for tactical undercut / dirty-air decisions
  const teammate = drivers.find((other) => other.id !== d.id && other.teamShort === d.teamShort);
  const teammateBusy = Boolean(teammate && (teammate.inPit || teammate.pitRequested));
  const rivalAhead = drivers.find((other) => !other.dnf && other.position === d.position - 1);
  const gapAheadSec = rivalAhead ? Math.max(0, d.gapSeconds - rivalAhead.gapSeconds) : 99;
  const inDirtyAirTrain = Boolean(rivalAhead && gapAheadSec < 1.35 && !ctx.inStraight);
  const inEndSprint = remLaps <= stratPolicy.endSprintLaps && ctx.flag === 'GREEN';
  const fuelNeeded = remLaps * 1.78;
  const fuelMarginLaps = ctx.fuelKg / 1.78 - remLaps;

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
  }

  // Pace mode decision tailored by team DNA, undercut push, dirty-air thermal saving & end-sprint
  let paceMode: PaceMode = 'STANDARD';
  const pushFloor =
    prof.pitThreshold <= 24 ? stratPolicy.cleanAirPushMinLife + 8 : stratPolicy.cleanAirPushMinLife;
  if (
    ctx.carcassTemp > 105.5 ||
    ctx.blistering > 15 ||
    ctx.fuelKg < fuelNeeded ||
    d.damage.powerUnit < 65 ||
    (inDirtyAirTrain && ctx.carcassTemp > stratPolicy.dirtyAirConserveTempC && !inEndSprint)
  ) {
    paceMode = 'CONSERVE';
  } else if (
    (inEndSprint && d.tyreLife > 22 && ctx.carcassTemp < 104) ||
    (d.tyreLife > pushFloor &&
      ctx.carcassTemp < 100.5 &&
      d.position > 1 &&
      (ctx.slipstreamKmh > 1 ||
        gapAheadSec < stratPolicy.undercutTriggerGapSec ||
        prof.undercutBias > 0.72 ||
        d.personality.aggression > 0.82) &&
      prof.pushThresholdScore <= 0.75)
  ) {
    paceMode = 'PUSH';
  }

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
  const rec = ctx.weather.recommendedTyre;
  const depth = ctx.weather.waterDepthMm;
  const f2 = ctx.weather.forecast[1];
  const f5 = ctx.weather.forecast[2];
  const isWetTyre = d.tyre === 'INTER' || d.tyre === 'WET';

  const rainSoon =
    (f2 && f2.rainPct >= 55) ||
    (ctx.weather.lapsToRain !== null && ctx.weather.lapsToRain <= 3);
  const rainBriefOnly =
    Boolean(f2 && f2.rainPct >= 45 && f5 && f5.waterMm < 0.5 && ctx.weather.trend !== 'WETTING');
  const earlyInterGamble =
    !isWetTyre &&
    depth >= 0.38 &&
    Boolean(f2 && f2.rainPct >= 66) &&
    prof.weatherRisk >= 0.65;
  const earlyDryGamble =
    isWetTyre &&
    ctx.weather.trend === 'DRYING' &&
    Boolean(f2 && f2.rainPct <= 25) &&
    ctx.weather.lapsToDry !== null &&
    ctx.weather.lapsToDry <= 2 &&
    depth < 0.72 &&
    prof.weatherRisk >= 0.7;
  const wetToInterEarly =
    d.tyre === 'WET' &&
    ctx.weather.trend === 'DRYING' &&
    depth < 2.25 &&
    (!f2 || f2.condition !== 'HEAVY_RAIN') &&
    (ctx.weather.lapsToDry === null || ctx.weather.lapsToDry > 3);

  const wrongWetState =
    earlyInterGamble ||
    earlyDryGamble ||
    wetToInterEarly ||
    (rec === 'WET' && d.tyre !== 'WET' && (!f2 || f2.waterMm >= 2.1)) ||
    (rec === 'INTER' && d.tyre !== 'INTER' && !rainBriefOnly && !(d.tyre === 'WET' && f2 && f2.condition === 'HEAVY_RAIN')) ||
    (rec === 'DRY' && isWetTyre && depth < 0.45 && (!f2 || f2.rainPct < 55));

  // Under SC / VSC, opportunistically grab a ~10s cheaper pit stop (never wasting track pos on fresh tyres)
  const vscScStop =
    (ctx.flag === 'VSC' || ctx.flag === 'SC') &&
    !rainSoon &&
    (d.tyreLife < prof.scGambleThreshold + stratPolicy.scCheapStopBonusLife ||
      (ctx.mustUseSecondDry && d.tyreLife < 72 && ctx.lap >= 7)) &&
    ctx.lap >= 6 &&
    remLaps > 4;

  // Smart Undercut Trigger: jump rival directly ahead on worn tyres when within undercut window!
  const undercutStop =
    ctx.flag === 'GREEN' &&
    !rainSoon &&
    !isWetTyre &&
    ctx.lap >= 10 &&
    remLaps > stratPolicy.lateHoldRemLaps + 4 &&
    Boolean(rivalAhead && rivalAhead.teamShort !== d.teamShort) &&
    gapAheadSec <= stratPolicy.undercutTriggerGapSec &&
    d.tyreLife < prof.pitThreshold + stratPolicy.undercutEarlyWindow * prof.undercutBias &&
    (rivalAhead?.tyreLife ?? 100) < 52;

  // Hold worn slicks if rain arrives within ~3 laps or close to the flag unless tyres hit critical cliff (< 13%)
  const effPitThresh =
    remLaps <= stratPolicy.lateHoldRemLaps + 6 && !ctx.mustUseSecondDry
      ? Math.max(15, prof.pitThreshold - 7)
      : prof.pitThreshold;
  const wearStop =
    ctx.flag === 'GREEN' &&
    ctx.lap >= 3 &&
    remLaps > 3 &&
    (d.tyreLife < 13 ||
      (remLaps > stratPolicy.lateHoldRemLaps && d.tyreLife < effPitThresh && !rainSoon) ||
      (ctx.mustUseSecondDry && remLaps <= 9 && d.tyreLife < 62 && !isWetTyre));

  const canBox =
    !ctx.isBusyInPit &&
    !d.dnf &&
    ctx.flag !== 'RED' &&
    ctx.flag !== 'RED_RETURN' &&
    ctx.flag !== 'PRE_START';
  const gapToMate = teammate ? Math.abs(d.gapSeconds - teammate.gapSeconds) : 99;
  const criticalAqua = !isWetTyre && depth >= 2.15;
  const criticalTyre = d.tyreLife < 14;
  // Leading teammate gets pit-lane priority on weather crossovers; trailing car waits 1 lap if < 6.8s behind
  const mateAheadNeedsSameStop = Boolean(
    wrongWetState &&
      teammate &&
      !teammate.dnf &&
      !teammate.inPit &&
      !teammate.pitRequested &&
      teammate.position < d.position &&
      teammate.tyre === d.tyre &&
      gapToMate < 6.8 &&
      !criticalAqua,
  );
  const staggerOk =
    !mateAheadNeedsSameStop &&
    (!teammateBusy ||
      gapToMate >= 6.8 ||
      repairWing ||
      (criticalAqua && gapToMate >= 4.2) ||
      (criticalTyre && gapToMate >= 3.6) ||
      ((ctx.flag === 'SC' || ctx.flag === 'VSC') && gapToMate >= 5.0));
  const shouldPit = canBox && staggerOk && (repairWing || wrongWetState || vscScStop || undercutStop || wearStop);

  // Compound choice aligned with weather crossover forecast + trained stint windows + mandatory 2-dry rule
  let pitCompound = chooseRedFlagTyre(d, remLaps, ctx.weather, ctx.mustUseSecondDry, stratPolicy);
  if (earlyInterGamble) pitCompound = 'INTER';
  else if (earlyDryGamble) pitCompound = remLaps <= 16 ? 'SOFT' : remLaps <= 28 ? 'MEDIUM' : 'HARD';
  else if (wetToInterEarly) pitCompound = 'INTER';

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
  };
}

export function chooseRedFlagTyre(
  d: DriverState,
  remLaps: number,
  weather: WeatherSnapshot,
  mustUseSecondDry: boolean,
  stratPolicy: StrategyPolicyGenome = TRAINED_STRATEGY_POLICY,
): TyreCompound {
  const rec = weather.recommendedTyre;
  if (rec === 'WET') return 'WET';
  if (rec === 'INTER') return 'INTER';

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
