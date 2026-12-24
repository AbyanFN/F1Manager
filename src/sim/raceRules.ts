import {
  ACTIVE_REGULATIONS,
  computeRaceLaps,
  type RegulationRuleset,
} from '../config/regulations';
import type { AeroActivation, GripCondition, RaceFlag, TyreCompound } from '../types';

/**
 * Race Rules Engine driven by the developer-only `RegulationRuleset` config.
 */

export const RACE_LAPS = computeRaceLaps(5412, ACTIVE_REGULATIONS);
export const MAX_ACTIVE_RACE_SEC = ACTIVE_REGULATIONS.race.maxActiveSec;
export const MAX_TOTAL_RACE_SEC = ACTIVE_REGULATIONS.race.maxTotalSec;
export const PIT_SPEED_LIMIT_KMH = ACTIVE_REGULATIONS.pitLane.speedLimitKmh;
export const DETECTION_T = ACTIVE_REGULATIONS.overtake.detectionT;
export const ACTIVATION_T = ACTIVE_REGULATIONS.overtake.activationT;
export const DETECTION_GAP_SEC = ACTIVE_REGULATIONS.overtake.detectionGapSec;

export interface RaceRulesCallbacks {
  onFlagChange?: (flag: RaceFlag, detail: string) => void;
  onGripChange?: (grip: GripCondition) => void;
  onRedResumeReady?: () => void;
}

export interface RaceRulesEngine {
  getRuleset: () => RegulationRuleset;
  getFlag: () => RaceFlag;
  getGrip: () => GripCondition;
  /** -1 = 2026 5s blue Pre-Start (Art. B5.7.2b), 0..5 = red lights lit */
  getStartLights: () => number;
  getRaceClockSec: () => number;
  getTotalClockSec: () => number;
  getRedCountdownSec: () => number;
  isRedTimerHeld: () => boolean;
  setRedTimerHeld: (held: boolean) => void;
  isScPickedUp: () => boolean;
  getFlagTimerSec: () => number;
  notifyScPickedUp: () => void;
  isOvertakeEnabled: (lap: number) => boolean;
  getAllowedAero: () => AeroActivation;
  triggerStandingStart: () => void;
  triggerStandingRestart: () => void;
  enterRedSuspension: () => void;
  triggerFlag: (flag: RaceFlag) => void;
  setGrip: (grip: GripCondition) => void;
  tick: (
    simDt: number,
    realDt: number,
    leaderLap: number,
    trackHasWreck?: boolean,
    wreckClearanceSec?: number,
  ) => void;
  checkMandatoryTyres: (usedCompounds: TyreCompound[]) => boolean;
  /** Re-computes the race lap count when the career switches to another circuit length. */
  setTrackLength: (trackLengthM: number) => void;
}

const DRY_COMPOUNDS = new Set<TyreCompound>(['SOFT', 'MEDIUM', 'HARD']);

export function createRaceRules(
  cb: RaceRulesCallbacks = {},
  ruleset: RegulationRuleset = ACTIVE_REGULATIONS,
  trackLengthM = 5412,
): RaceRulesEngine {
  let raceLaps = computeRaceLaps(trackLengthM, ruleset);
  let flag: RaceFlag = 'GREEN';
  let grip: GripCondition = 'NORMAL';
  let startLights = 0;
  let startTimer = 0;
  let flagTimer = 0;
  let redCountdown = 0;
  let redReturnRealTimer = 0;
  let redTimerHeld = false;
  let scPickedUp = false;
  let scHadWreck = false;
  let activeClockSec = 18 * 92;
  let totalClockSec = 18 * 92;
  let overtakeArmedAfterStart = true;
  let overtakeReenableLap = 2;
  let lastLeaderLap = 1;

  const setFlag = (next: RaceFlag, detail: string) => {
    if (flag === next) return;
    flag = next;
    cb.onFlagChange?.(next, detail);
  };

  const triggerStandingStart = () => {
    startLights = -1;
    startTimer = ruleset.race.preStartBlueSec;
    flagTimer = 0;
    redCountdown = 0;
    redReturnRealTimer = 0;
    redTimerHeld = false;
    scPickedUp = false;
    activeClockSec = 0;
    totalClockSec = 0;
    lastLeaderLap = 1;
    overtakeArmedAfterStart = false;
    overtakeReenableLap = 2;
    setFlag('PRE_START', 'PRE-START · BLUE GRID LIGHTS (ART. B5.7.2b)');
  };

  const triggerStandingRestart = () => {
    startLights = -1;
    startTimer = 1.6;
    flagTimer = 0;
    redCountdown = 0;
    redReturnRealTimer = 0;
    redTimerHeld = false;
    scPickedUp = false;
    overtakeArmedAfterStart = false;
    overtakeReenableLap = Math.max(2, lastLeaderLap + 1);
    setFlag('PRE_START', 'STANDING RESTART · LIGHTS PROCEDURE (ART. B5.15)');
  };

  const enterRedSuspension = () => {
    if (flag === 'RED' || flag === 'CHEQUERED') return;
    flagTimer = 0;
    redReturnRealTimer = 0;
    scPickedUp = false;
    redCountdown = ruleset.flags.redAutoResumeSec;
    redTimerHeld = false;
    setFlag('RED', 'RED FLAG · PIT LANE SERVICE, FREE TYRE & REPAIR (ART. B5.14)');
  };

  const notifyScPickedUp = () => {
    if (flag === 'SC' && !scPickedUp) {
      scPickedUp = true;
      if (!scHadWreck) {
        flagTimer = ruleset.flags.scDurationSec;
      }
    }
  };

  const triggerFlag = (next: RaceFlag) => {
    if (next === 'PRE_START') {
      triggerStandingStart();
      return;
    }
    if (next === 'YELLOW') {
      flagTimer = ruleset.flags.yellowDurationSec;
      setFlag('YELLOW', 'YELLOW FLAG · REDUCE SPEED, NO OVERTAKING (ART. B1.8.4)');
    } else if (next === 'VSC') {
      flagTimer = ruleset.flags.vscDurationSec;
      setFlag('VSC', 'VSC DEPLOYED · MAINTAIN DELTA, NO OVERTAKING (ART. B5.12)');
    } else if (next === 'VSC_ENDING') {
      const span = Math.max(0, ruleset.flags.vscEndingMaxSec - ruleset.flags.vscEndingMinSec);
      flagTimer = ruleset.flags.vscEndingMinSec + Math.random() * span;
      setFlag('VSC_ENDING', 'VSC ENDING · GREEN AT RANDOM (10–15s) (ART. B5.12.4)');
    } else if (next === 'SC') {
      scPickedUp = false;
      scHadWreck = false;
      flagTimer = ruleset.flags.scDurationSec;
      overtakeArmedAfterStart = false;
      setFlag('SC', 'SAFETY CAR DEPLOYED · EXITING PIT LANE (ART. B5.13)');
    } else if (next === 'SC_IN') {
      flagTimer = ruleset.flags.scInSec;
      setFlag('SC_IN', 'SAFETY CAR IN THIS LAP · NO ERRATIC DRIVING (ART. B5.13.6)');
    } else if (next === 'RED' || next === 'RED_RETURN') {
      if (flag === 'RED_RETURN') {
        enterRedSuspension();
        return;
      }
      if (flag === 'RED') {
        if (cb.onRedResumeReady) cb.onRedResumeReady();
        else triggerStandingRestart();
        return;
      }
      flagTimer = 0;
      scPickedUp = false;
      overtakeArmedAfterStart = false;
      redReturnRealTimer = 12;
      setFlag('RED_RETURN', 'RED FLAG · CARS RETURNING TO PIT LANE (ART. B5.14)');
    } else if (next === 'CHEQUERED') {
      flagTimer = 0;
      setFlag('CHEQUERED', 'CHEQUERED FLAG · END OF RACE (ART. B5.16)');
    } else {
      const fromSc = flag === 'SC' || flag === 'SC_IN';
      flagTimer = 0;
      redCountdown = 0;
      redReturnRealTimer = 0;
      redTimerHeld = false;
      scPickedUp = false;
      startLights = 0;
      if (fromSc) {
        overtakeArmedAfterStart = false;
        overtakeReenableLap = Math.max(2, lastLeaderLap + 1);
      } else {
        overtakeArmedAfterStart = true;
      }
      setFlag('GREEN', 'GREEN FLAG · TRACK CLEAR');
    }
  };

  const setGrip = (next: GripCondition) => {
    if (grip === next) return;
    grip = next;
    cb.onGripChange?.(next);
  };

  const tick = (
    simDt: number,
    realDt: number,
    leaderLap: number,
    trackHasWreck = false,
    wreckClearanceSec = 0,
  ) => {
    lastLeaderLap = leaderLap;
    if (flag === 'PRE_START') {
      startTimer -= realDt;
      if (startTimer <= 0) {
        if (startLights < 5) {
          startLights = startLights < 0 ? 1 : startLights + 1;
          startTimer =
            startLights === 5 ? 0.6 + Math.random() * 0.9 : ruleset.race.startLightIntervalSec;
        } else {
          startLights = 0;
          setFlag('GREEN', 'LIGHTS OUT AND AWAY WE GO!');
        }
      }
      return;
    }

    if (flag === 'CHEQUERED') return;

    totalClockSec += simDt;

    if (flag === 'RED_RETURN') {
      if (redReturnRealTimer > 0) {
        redReturnRealTimer -= realDt;
        if (redReturnRealTimer <= 0) {
          enterRedSuspension();
        }
      }
      return;
    }

    if (flag === 'RED') {
      if (!redTimerHeld && redCountdown > 0) {
        redCountdown -= realDt;
        if (redCountdown <= 0) {
          redCountdown = 0;
          if (cb.onRedResumeReady) cb.onRedResumeReady();
          else triggerStandingRestart();
        }
      }
      return;
    }

    activeClockSec += simDt;

    if (!overtakeArmedAfterStart && flag === 'GREEN' && leaderLap >= overtakeReenableLap) {
      overtakeArmedAfterStart = true;
    }

    if (
      leaderLap > raceLaps ||
      activeClockSec >= ruleset.race.maxActiveSec ||
      totalClockSec >= ruleset.race.maxTotalSec
    ) {
      triggerFlag('CHEQUERED');
      return;
    }

    if (flagTimer > 0) {
      flagTimer -= simDt;
      if (flag === 'SC') {
        if (trackHasWreck && wreckClearanceSec > 0) {
          // Safety Car duration is governed directly by marshal crane/wreck clearance estimate!
          scHadWreck = true;
          flagTimer = Math.max(8, wreckClearanceSec);
        } else if (scHadWreck && !trackHasWreck && scPickedUp && flagTimer > 4) {
          // Wreck cleared and vanished off track -> call Safety Car in promptly!
          flagTimer = 4;
        } else if (trackHasWreck && flagTimer < 10) {
          flagTimer = 10;
        }
      } else if (flag === 'VSC' && trackHasWreck && wreckClearanceSec > 0) {
        flagTimer = Math.max(8, Math.min(flagTimer, wreckClearanceSec));
      }
      if (flagTimer <= 0) {
        if (flag === 'YELLOW') {
          setFlag('GREEN', 'GREEN FLAG · TRACK CLEAR');
        } else if (flag === 'VSC') {
          triggerFlag('VSC_ENDING');
        } else if (flag === 'VSC_ENDING') {
          setFlag('GREEN', 'GREEN FLAG · VSC ENDED');
        } else if (flag === 'SC') {
          triggerFlag('SC_IN');
        } else if (flag === 'SC_IN') {
          overtakeArmedAfterStart = false;
          overtakeReenableLap = Math.max(2, leaderLap + 1);
          setFlag('GREEN', 'GREEN FLAG · SAFETY CAR IN');
        }
      }
    }
  };

  return {
    getRuleset: () => ruleset,
    getFlag: () => flag,
    getGrip: () => grip,
    getStartLights: () => startLights,
    getRaceClockSec: () => activeClockSec,
    getTotalClockSec: () => totalClockSec,
    getRedCountdownSec: () => Math.max(0, redCountdown),
    isRedTimerHeld: () => redTimerHeld,
    setRedTimerHeld(held: boolean) {
      redTimerHeld = held;
    },
    isScPickedUp: () => scPickedUp,
    getFlagTimerSec: () => Math.max(0, flagTimer),
    notifyScPickedUp,
    isOvertakeEnabled(lap: number) {
      if (
        ruleset.overtake.disabledUnderScVsc &&
        (flag === 'SC' || flag === 'SC_IN' || flag === 'VSC' || flag === 'VSC_ENDING')
      ) {
        return false;
      }
      if (flag === 'RED' || flag === 'RED_RETURN' || flag === 'PRE_START' || flag === 'CHEQUERED') {
        return false;
      }
      if (ruleset.overtake.disabledInLowGrip && grip === 'LOW_GRIP') return false;
      if (lap < 1 || !overtakeArmedAfterStart) return false;
      return true;
    },
    setTrackLength(m: number) {
      raceLaps = computeRaceLaps(m > 0 ? m : 5412, ruleset);
    },
    getAllowedAero(): AeroActivation {
      if (
        flag === 'PRE_START' ||
        flag === 'RED' ||
        flag === 'RED_RETURN' ||
        flag === 'SC' ||
        flag === 'SC_IN'
      ) {
        return 'OFF';
      }
      if (grip === 'LOW_GRIP') {
        return ruleset.activeAero.allowPartialInLowGrip ? 'PARTIAL' : 'OFF';
      }
      return ruleset.activeAero.allowFullInNormal ? 'FULL' : 'OFF';
    },
    triggerStandingStart,
    triggerStandingRestart,
    enterRedSuspension,
    triggerFlag,
    setGrip,
    tick,
    checkMandatoryTyres(usedCompounds: TyreCompound[]) {
      if (usedCompounds.some((c) => c === 'INTER' || c === 'WET')) return true;
      const dryUsed = new Set(usedCompounds.filter((c) => DRY_COMPOUNDS.has(c)));
      return dryUsed.size >= ruleset.tyres.minDryCompounds;
    },
  };
}
