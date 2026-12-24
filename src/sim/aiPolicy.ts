/**
 * Trainable Multi-Agent Racing AI Policy Genome (GT Sophy / EvoRL inspired).
 *
 * All continuous parameters govern how DriverBrains adapt to track geometry,
 * wet/dry grip, dirty air, tyre wear, wheel-to-wheel overtaking (inside dive,
 * outside sweep, switchback / over-under), and FIA-compliant defending.
 *
 * Optimized via headless multi-scenario Evolutionary Strategy (scripts/train-ai.ts)
 * across Dry GP, Heavy Wet GP, and 1v1 Overtake/Defend/Switchback Duel evaluations.
 */
export interface AIPolicyGenome {
  /** Base lookahead distance (m) for smooth corner anticipation */
  lookaheadBaseM: number;
  /** Velocity-scaled lookahead time horizon (s) — lookahead = base + v * time */
  lookaheadSpeedSec: number;
  /** Lateral shift (m) off the greasy rubbered dry apex onto rough tarmac in rain */
  wetOffLineMeters: number;
  /** Corner-exit squaring (V-line) factor in wet weather (0..1) */
  wetVExitBias: number;
  /** Apex widening (m) when tyres wear below 45% or avoidKerbs is active */
  tyreWearWideShift: number;
  /** Extra kerb attack multiplier when pushing on fresh dry tyres */
  kerbAttackGain: number;
  /** Lateral shift (m) out of dirty-air wake in medium/fast corners while following */
  dirtyAirCleanLineOffset: number;
  /** How closely an attacker aligns behind lead car's wake on straights (0..1) */
  towAlignGain: number;
  /** Base distance (m) at which attacker initiates smooth pull-out from slipstream */
  pullOutDistBaseM: number;
  /** Extra pull-out distance (m) per m/s of closing speed */
  pullOutClosingGain: number;
  /** Minimum utility score required to commit to an inside late-braking dive */
  insideDiveThreshold: number;
  /** Utility bonus for sweeping around the outside when inside is covered */
  outsideSweepBonus: number;
  /** Defender inside offset (m) threshold that triggers an over-under switchback */
  switchbackTriggerWidth: number;
  /** Longitudinal window (m) where switchback cuts underneath defender's exit */
  switchbackApexDelayM: number;
  /** Speed commitment bonus during active overtaking maneuver (0.002..0.018) */
  overtakeSpeedCommit: number;
  /** Distance behind (m) at which defender anticipates and claims inside line */
  defendAnticipationM: number;
  /** Defensive inside offset (m) toward upcoming corner apex (FIA one-move) */
  defendOffsetM: number;
  /** Minimum center-to-center lateral clearance (m) respected when overlapped */
  sideBySideSpaceM: number;
  /** Lookahead preview weight at peak corner apex (lower = tighter apex precision, 0.08..0.34) */
  cornerApexBlend: number;
  /** Braking-zone lateral rate damping (0.55..0.95) for straight, jitter-free trail braking */
  cornerBrakeStability: number;
  /** Progressive blend back to optimal traction line on corner exit (0.25..0.85) */
  cornerExitTrackOut: number;
  /** Gentle speed trim (0.955..0.995) when overlapped on outside behind rival's apex axle */
  outsideYieldApexTrim: number;
  /** Progressive throttle re-application time constant (s): larger = smoother pedal squeeze out of corners */
  throttleSmoothSec: number;
  /** Early graceful lift before corner entry / braking zone (0..1) */
  cornerEntryLift: number;
  /** Lift-and-coast fuel/tyre-saving trim into braking zones (0..1) */
  liftCoastFactor: number;
  /** Extra overtake restraint so drivers only commit to clean, high-probability passes (0..1) */
  overtakeRestraint: number;
  /** Following-distance multiplier for realistic, calm nose-to-tail spacing (0.85..1.45) */
  followGapM: number;
}

export interface AIPolicyBounds {
  min: number;
  max: number;
}

export const AI_POLICY_BOUNDS: Record<keyof AIPolicyGenome, AIPolicyBounds> = {
  lookaheadBaseM: { min: 4.0, max: 20.0 },
  lookaheadSpeedSec: { min: 0.08, max: 0.38 },
  wetOffLineMeters: { min: 1.4, max: 3.4 },
  wetVExitBias: { min: 0.15, max: 0.85 },
  tyreWearWideShift: { min: 0.3, max: 1.8 },
  kerbAttackGain: { min: 0.0, max: 0.16 },
  dirtyAirCleanLineOffset: { min: 0.6, max: 2.2 },
  towAlignGain: { min: 0.45, max: 1.0 },
  pullOutDistBaseM: { min: 12.0, max: 28.0 },
  pullOutClosingGain: { min: 0.6, max: 2.8 },
  insideDiveThreshold: { min: 0.25, max: 0.78 },
  outsideSweepBonus: { min: 0.05, max: 0.55 },
  switchbackTriggerWidth: { min: 1.1, max: 2.8 },
  switchbackApexDelayM: { min: 18.0, max: 65.0 },
  overtakeSpeedCommit: { min: 0.004, max: 0.018 },
  defendAnticipationM: { min: 22.0, max: 46.0 },
  defendOffsetM: { min: 1.8, max: 3.4 },
  sideBySideSpaceM: { min: 2.7, max: 3.3 },
  cornerApexBlend: { min: 0.08, max: 0.34 },
  cornerBrakeStability: { min: 0.55, max: 0.95 },
  cornerExitTrackOut: { min: 0.25, max: 0.85 },
  outsideYieldApexTrim: { min: 0.955, max: 0.995 },
  throttleSmoothSec: { min: 0.1, max: 0.55 },
  cornerEntryLift: { min: 0.0, max: 1.0 },
  liftCoastFactor: { min: 0.0, max: 0.6 },
  overtakeRestraint: { min: 0.0, max: 1.0 },
  followGapM: { min: 0.85, max: 1.3 },
};

export const DEFAULT_AI_POLICY: AIPolicyGenome = {
  lookaheadBaseM: 10.5,
  lookaheadSpeedSec: 0.22,
  wetOffLineMeters: 2.45,
  wetVExitBias: 0.48,
  tyreWearWideShift: 0.95,
  kerbAttackGain: 0.08,
  dirtyAirCleanLineOffset: 1.35,
  towAlignGain: 0.85,
  pullOutDistBaseM: 19.5,
  pullOutClosingGain: 1.55,
  insideDiveThreshold: 0.46,
  outsideSweepBonus: 0.28,
  switchbackTriggerWidth: 1.75,
  switchbackApexDelayM: 38.0,
  overtakeSpeedCommit: 0.011,
  defendAnticipationM: 34.0,
  defendOffsetM: 2.55,
  sideBySideSpaceM: 2.78,
  cornerApexBlend: 0.16,
  cornerBrakeStability: 0.72,
  cornerExitTrackOut: 0.55,
  outsideYieldApexTrim: 0.976,
  throttleSmoothSec: 0.28,
  cornerEntryLift: 0.35,
  liftCoastFactor: 0.25,
  overtakeRestraint: 0.35,
  followGapM: 1.05,
};

/**
 * Active Trained Policy — optimized via scripts/train-ai.ts (Diagonal CMA-ES
 * Evolutionary Strategy across Full 22-Car Standing-Start GP, Wet Rain GP,
 * and 1v1 High-Defense Duel with Calm-vs-Ego spatial discipline).
 */
export const TRAINED_AI_POLICY: AIPolicyGenome = {
  lookaheadBaseM: 16.8585,
  lookaheadSpeedSec: 0.2931,
  wetOffLineMeters: 3.2602,
  wetVExitBias: 0.5183,
  tyreWearWideShift: 0.5426,
  kerbAttackGain: 0.0399,
  dirtyAirCleanLineOffset: 2.2,
  towAlignGain: 0.8541,
  pullOutDistBaseM: 13.6846,
  pullOutClosingGain: 0.8869,
  insideDiveThreshold: 0.3701,
  outsideSweepBonus: 0.2026,
  switchbackTriggerWidth: 1.9015,
  switchbackApexDelayM: 39.3679,
  overtakeSpeedCommit: 0.0091,
  defendAnticipationM: 33.134,
  defendOffsetM: 2.9423,
  sideBySideSpaceM: 2.7,
  cornerApexBlend: 0.1757,
  cornerBrakeStability: 0.55,
  cornerExitTrackOut: 0.3945,
  outsideYieldApexTrim: 0.9766,
  throttleSmoothSec: 0.189,
  cornerEntryLift: 0,
  liftCoastFactor: 0.2959,
  overtakeRestraint: 0.6522,
  followGapM: 1.3,
};
