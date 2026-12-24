/**
 * Trainable Auto-Manager & 11-Team Strategy Decision Policy Genome.
 *
 * Governs real-time Race Engineer tactical & pit-wall decisions:
 *  - Undercut / overcut pit window evaluation against rival directly ahead
 *  - Dirty-air tyre thermal protection & ERS battery staging
 *  - End-of-race fuel & ERS sprint deployment
 *  - Safety Car / VSC cheap-stop valuation (never throwing away track position on fresh tyres)
 *  - Dry compound stint-length selection (SOFT / MEDIUM / HARD) & late-race hold discipline
 *
 * Optimized via multi-condition 57-lap Evolutionary Strategy (scripts/train-strategy.ts)
 * across Dry GP, Mixed Rain Crossover GP, Heavy Wet GP, and Safety Car Chaos GP.
 */
export interface StrategyPolicyGenome {
  /** Max gap (s) to rival ahead to evaluate an early undercut stop */
  undercutTriggerGapSec: number;
  /** Extra tyre-life % window above team pitThreshold for an undercut stop */
  undercutEarlyWindow: number;
  /** Carcass temp (°C) at which dirty-air cars conserve tyres & harvest ERS */
  dirtyAirConserveTempC: number;
  /** Min tyre life (%) to push in clean air / undercut laps */
  cleanAirPushMinLife: number;
  /** Min ERS SoC (%) to deploy ATTACK on straights */
  ersDeployThresholdPct: number;
  /** ERS SoC floor (%) below which car switches to HARVEST */
  ersHarvestFloorPct: number;
  /** Final laps window to burn surplus fuel & deploy remaining ERS */
  endSprintLaps: number;
  /** Fuel margin (laps) below which car switches to CONSERVE (LiCo) */
  fuelSaveMarginLaps: number;
  /** Extra tyre-life threshold bonus (%) for opportunistic cheap SC/VSC pit stops */
  scCheapStopBonusLife: number;
  /** Remaining laps above which strategy selects HARD to avoid extra stops */
  stintHardMinRemLaps: number;
  /** Remaining laps at/below which strategy selects SOFT for final sprint */
  stintSoftMaxRemLaps: number;
  /** Remaining laps window where cars hold track position unless tyres hit cliff */
  lateHoldRemLaps: number;
}

export interface StrategyPolicyBounds {
  min: number;
  max: number;
}

export const STRATEGY_POLICY_BOUNDS: Record<keyof StrategyPolicyGenome, StrategyPolicyBounds> = {
  undercutTriggerGapSec: { min: 1.0, max: 3.6 },
  undercutEarlyWindow: { min: 3.0, max: 14.0 },
  dirtyAirConserveTempC: { min: 98.0, max: 106.5 },
  cleanAirPushMinLife: { min: 34.0, max: 58.0 },
  ersDeployThresholdPct: { min: 26.0, max: 54.0 },
  ersHarvestFloorPct: { min: 12.0, max: 30.0 },
  endSprintLaps: { min: 3.0, max: 9.0 },
  fuelSaveMarginLaps: { min: 0.15, max: 0.9 },
  scCheapStopBonusLife: { min: 6.0, max: 22.0 },
  stintHardMinRemLaps: { min: 21.0, max: 32.0 },
  stintSoftMaxRemLaps: { min: 10.0, max: 18.0 },
  lateHoldRemLaps: { min: 4.0, max: 11.0 },
};

export const DEFAULT_STRATEGY_POLICY: StrategyPolicyGenome = {
  undercutTriggerGapSec: 2.3,
  undercutEarlyWindow: 7.5,
  dirtyAirConserveTempC: 102.5,
  cleanAirPushMinLife: 44.0,
  ersDeployThresholdPct: 38.0,
  ersHarvestFloorPct: 22.0,
  endSprintLaps: 5.0,
  fuelSaveMarginLaps: 0.35,
  scCheapStopBonusLife: 12.0,
  stintHardMinRemLaps: 25.0,
  stintSoftMaxRemLaps: 14.0,
  lateHoldRemLaps: 6.0,
};

/**
 * Active Trained Auto-Manager & Team Strategy Policy — optimized by scripts/train-strategy.ts.
 */
export const TRAINED_STRATEGY_POLICY: StrategyPolicyGenome = {
  undercutTriggerGapSec: 1.0,
  undercutEarlyWindow: 11.259,
  dirtyAirConserveTempC: 100.529,
  cleanAirPushMinLife: 37.628,
  ersDeployThresholdPct: 43.461,
  ersHarvestFloorPct: 23.207,
  endSprintLaps: 9.0,
  fuelSaveMarginLaps: 0.328,
  scCheapStopBonusLife: 7.506,
  stintHardMinRemLaps: 24.609,
  stintSoftMaxRemLaps: 10.0,
  lateHoldRemLaps: 5.254,
};
