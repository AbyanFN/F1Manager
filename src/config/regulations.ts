/**
 * DEVELOPER-ONLY REGULATION PATCH SYSTEM
 * ---------------------------------------------------------------------------
 * Edit `ACTIVE_REGULATIONS` (or create a patch with `createRegulationPatch`)
 * whenever FIA Sporting/Technical Regulations change in a future game patch.
 * End users cannot modify these values from the UI.
 */

export interface RegulationRuleset {
  id: string;
  season: number;
  label: string;
  race: {
    targetDistanceKm: number;
    monacoDistanceKm: number;
    sprintDistanceKm: number;
    maxActiveSec: number;
    maxTotalSec: number;
    gridRowSpacingM: number;
    preStartBlueSec: number;
    startLightIntervalSec: number;
  };
  pitLane: {
    speedLimitKmh: number;
    transitSec: number;
    stationaryChangeSec: number;
    freeRedFlagTyreChange: boolean;
  };
  flags: {
    yellowDurationSec: number;
    yellowSpeedCap: number;
    vscDurationSec: number;
    vscEndingSec: number;
    vscEndingMinSec: number;
    vscEndingMaxSec: number;
    vscSpeedCap: number;
    scDurationSec: number;
    scInSec: number;
    scSpeedCap: number;
    redAutoResumeSec: number;
  };
  penalties: {
    trackLimitMaxWarnings: number;
    trackLimitPenaltySec: number;
    collisionPenaltySec: number;
    offTrackMarginM: number;
    runOffSpeedFactor: number;
  };
  tyres: {
    minDryCompounds: number;
    dsqOnDryViolation: boolean;
  };
  activeAero: {
    allowFullInNormal: boolean;
    allowPartialInLowGrip: boolean;
    fullStraightBonusKmh: number;
    partialStraightBonusKmh: number;
  };
  overtake: {
    detectionT: number;
    activationT: number;
    detectionGapSec: number;
    boostBonusKmh: number;
    disabledInLowGrip: boolean;
    disabledUnderScVsc: boolean;
  };
  specs: {
    minWeightKg: number;
    mgukMaxKw: number;
    costCapUsdM: number;
  };
}

export type RegulationPatch = {
  [K in keyof RegulationRuleset]?: RegulationRuleset[K] extends object
    ? Partial<RegulationRuleset[K]>
    : RegulationRuleset[K];
};

/**
 * Helper for developers to author a new season/mid-season regulation patch
 * cleanly by overriding only the fields that changed.
 */
export function createRegulationPatch(
  base: RegulationRuleset,
  patch: RegulationPatch,
): RegulationRuleset {
  return {
    ...base,
    ...patch,
    race: { ...base.race, ...patch.race },
    pitLane: { ...base.pitLane, ...patch.pitLane },
    flags: { ...base.flags, ...patch.flags },
    penalties: { ...base.penalties, ...patch.penalties },
    tyres: { ...base.tyres, ...patch.tyres },
    activeAero: { ...base.activeAero, ...patch.activeAero },
    overtake: { ...base.overtake, ...patch.overtake },
    specs: { ...base.specs, ...patch.specs },
  };
}

/** 2026 FIA Formula 1 Sporting Regulations — Section B (Issue 09) */
export const REGULATIONS_2026_ISSUE_09: RegulationRuleset = {
  id: 'fia-2026-iss09',
  season: 2026,
  label: '2026 FIA F1 (Iss 09)',
  race: {
    targetDistanceKm: 305, // Art. B2.5.2
    monacoDistanceKm: 260, // Art. B2.5.2b
    sprintDistanceKm: 100, // Art. B2.5.2 (FIA Sprint ~100 km)
    maxActiveSec: 7200, // Art. B2.5.3a (2 hours)
    maxTotalSec: 10800, // Art. B2.5.3b (3 hours incl. red flag suspension)
    gridRowSpacingM: 16, // Art. B5.1.2
    preStartBlueSec: 2.0, // Condensed 5s blue Pre-Start (Art. B5.7.2b)
    startLightIntervalSec: 0.7, // 5 red lights sequence
  },
  pitLane: {
    speedLimitKmh: 80, // Art. B1.6.3a
    transitSec: 8.0,
    stationaryChangeSec: 2.4,
    freeRedFlagTyreChange: true, // Art. B5.14.4a.vii
  },
  flags: {
    yellowDurationSec: 6,
    yellowSpeedCap: 0.8, // Art. B1.8.4a
    vscDurationSec: 28,
    vscEndingSec: 12,
    vscEndingMinSec: 10,
    vscEndingMaxSec: 15,
    vscSpeedCap: 0.65, // Art. B5.12.2 (+35% delta)
    scDurationSec: 125,
    scInSec: 155,
    scSpeedCap: 0.68, // Art. B5.13.2 (~2:15 SC lap at Bahrain)
    redAutoResumeSec: 20,
  },
  penalties: {
    trackLimitMaxWarnings: 3, // Art. B1.8.6 (3 warnings -> B&W flag, 4th+ -> +5s)
    trackLimitPenaltySec: 5,
    collisionPenaltySec: 5, // Art. B1.9.5a
    offTrackMarginM: 0.95,
    runOffSpeedFactor: 0.9,
  },
  tyres: {
    minDryCompounds: 2, // Art. B6.3.6
    dsqOnDryViolation: true,
  },
  activeAero: {
    allowFullInNormal: true, // Art. B7.1.1c
    allowPartialInLowGrip: true, // Art. B7.1.2b (Front Straight Mode, Rear Corner Mode)
    fullStraightBonusKmh: 12,
    partialStraightBonusKmh: 5,
  },
  overtake: {
    detectionT: 0.9, // Art. B7.2.1b.viii
    activationT: 0.96, // Art. B7.2.1b.ix
    detectionGapSec: 1.0, // Art. B7.2.1b.vii
    boostBonusKmh: 16,
    disabledInLowGrip: true, // Art. B7.2.2d
    disabledUnderScVsc: true, // Art. B7.2.2c
  },
  specs: {
    minWeightKg: 768,
    mgukMaxKw: 350,
    costCapUsdM: 215,
  },
};

/**
 * Example patch from Appendix B5 (Approved Changes for 2027):
 * Race distance drops from 305 km to 290 km (Art. B2.5.2).
 */
export const REGULATIONS_2027_PREVIEW = createRegulationPatch(REGULATIONS_2026_ISSUE_09, {
  id: 'fia-2027-preview',
  season: 2027,
  label: '2027 FIA F1 (Preview)',
  race: {
    targetDistanceKm: 290,
  },
});

/** Developer switch: swap this constant to patch the active regulations across the game. */
export const ACTIVE_REGULATIONS: RegulationRuleset = REGULATIONS_2026_ISSUE_09;

/** FIA 2025/2026 Sporting Regulations: Fastest Lap +1 bonus point abolished (DHL Fastest Lap Award only). */
export const FIA_FASTEST_LAP_BONUS_POINT = 0;

/** FIA Art. 6.4: Drivers completing ≥ 90% of the winner's laps (rounded down) are classified even if DNF. */
export const FIA_CLASSIFICATION_RATIO = 0.9;

/** FIA Art. 6.5: 4-tier Grand Prix points scale by race distance completed. */
export const FIA_GP_POINTS_FULL: readonly number[] = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
export const FIA_GP_POINTS_50_TO_75: readonly number[] = [19, 14, 12, 10, 8, 6, 4, 3, 2, 1];
export const FIA_GP_POINTS_25_TO_50: readonly number[] = [13, 10, 8, 6, 5, 4, 3, 2, 1];
export const FIA_GP_POINTS_UNDER_25: readonly number[] = [6, 4, 3, 2, 1];

/** Returns the official FIA Art. 6.5 points table based on laps completed vs scheduled GP laps. */
export function getFiaGpPointsScale(completedLaps: number, scheduledLaps: number): readonly number[] {
  if (scheduledLaps <= 0 || completedLaps <= 0) return FIA_GP_POINTS_FULL;
  const ratio = completedLaps / scheduledLaps;
  if (ratio >= 0.75) return FIA_GP_POINTS_FULL;
  if (ratio >= 0.5) return FIA_GP_POINTS_50_TO_75;
  if (ratio >= 0.25) return FIA_GP_POINTS_25_TO_50;
  if (completedLaps >= 2) return FIA_GP_POINTS_UNDER_25;
  return [];
}

/** FIA Art. 6.4 classification check: DSQ is never classified; DNF with ≥ 90% winner laps IS classified. */
export function isFiaClassified(
  driverLapsCompleted: number,
  winnerLapsCompleted: number,
  dnf: boolean,
  dsq: boolean,
): boolean {
  if (dsq) return false;
  if (!dnf) return true;
  if (winnerLapsCompleted <= 0) return false;
  return driverLapsCompleted >= Math.floor(winnerLapsCompleted * FIA_CLASSIFICATION_RATIO);
}

export function computeRaceLaps(
  trackLengthM: number,
  ruleset: RegulationRuleset = ACTIVE_REGULATIONS,
  isMonaco = Math.round(trackLengthM) === 3337,
): number {
  const targetKm = isMonaco ? ruleset.race.monacoDistanceKm : ruleset.race.targetDistanceKm;
  return Math.ceil((targetKm * 1000) / Math.max(1, trackLengthM));
}

export function computeSprintLaps(
  trackLengthM: number,
  ruleset: RegulationRuleset = ACTIVE_REGULATIONS,
): number {
  return Math.ceil((ruleset.race.sprintDistanceKm * 1000) / Math.max(1, trackLengthM));
}

/** Proportional starting fuel load for an FIA Sprint (~100 km, ~35–38 kg incl. safety margin). */
export function computeSprintFuelKg(
  trackLengthM: number,
  sprintLaps: number = computeSprintLaps(trackLengthM, ACTIVE_REGULATIONS),
): number {
  const burnPerLap = 1.78 * (Math.max(1000, trackLengthM) / 5412);
  const target = sprintLaps * burnPerLap + 2.2;
  return Math.round(Math.min(40, Math.max(34, target)) * 10) / 10;
}
