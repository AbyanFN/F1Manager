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
 * Optimized by scripts/train-strategy.ts across circuits, weather, late SC/VSC and Sprint races.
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
  // Below ~9.3 an average team no longer undercuts a worn rival from 35% tyre life (check:career covers it)
  undercutEarlyWindow: { min: 9.5, max: 14.0 },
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
  undercutEarlyWindow: 9.5,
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
 * Active trained policy for AUTO mode and the 11 AI pitwalls, from scripts/train-strategy.ts: high and low
 * degradation, rain crossover, late SC and VSC, and a dry Sprint.
 */
export const TRAINED_STRATEGY_POLICY: StrategyPolicyGenome = {
  undercutTriggerGapSec: 2.179,
  undercutEarlyWindow: 10.015,
  dirtyAirConserveTempC: 103.946,
  cleanAirPushMinLife: 57.901,
  ersDeployThresholdPct: 33.18,
  ersHarvestFloorPct: 28.696,
  endSprintLaps: 4.185,
  fuelSaveMarginLaps: 0.444,
  scCheapStopBonusLife: 20.286,
  stintHardMinRemLaps: 32,
  stintSoftMaxRemLaps: 16.832,
  lateHoldRemLaps: 4.918,
};
