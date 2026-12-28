import { ACTIVE_REGULATIONS, type RegulationRuleset } from '../config/regulations';
import type { DriverPersonality, DriverTactics, RaceFlag, TyreCompound } from '../types';
import { TRAINED_AI_POLICY, type AIPolicyGenome } from './aiPolicy';

/**
 * Adaptive Multi-Agent Race AI (GT Sophy / iRacing / FIA Driving Standards inspired).
 *
 * Every driver brain runs a 3-layer racing architecture every simulation tick:
 *  1. Dynamic Track-Condition Pathing:
 *     - Speed-scaled lookahead on the minimum-curvature out-in-out racing line.
 *     - Real wet-weather off-line grip hunting (shifts off greasy rubbered dry apex
 *       onto rough tarmac + V-shape corner exit to avoid painted kerbs/marbles).
 *     - Dirty-air clean-line hunting in fast/medium corners while following closely.
 *     - Tyre-wear line adaptation + personal per-sector line discovery (ALT_LINE).
 *  2. Multi-Phase Wheel-to-Wheel Racecraft:
 *     - Slipstream tow alignment on straights -> timed pull-out -> utility choice
 *       between INSIDE_DIVE (late braking), OUTSIDE_SWEEP (momentum arc), and
 *       SWITCHBACK (over-under cutback when defender covers the inside!).
 *     - FIA 2025/2026 Driving Standards Defending: single smooth defensive move
 *       before braking, braking-zone line lock (no moving under braking), and
 *       automatic 1-car's-width racing room whenever rival achieves overlap.
 *  3. Smooth Safety & Track-Limit Discipline:
 *     - Continuous lateral spacing & predictive corridor braking (zero accordion jams).
 *     - Warning-aware track-limit discipline & rare realistic human mistakes.
 */

import { confidenceEffects } from './driverConfidence';

export type AIMode = 'LINE' | 'ALT_LINE' | 'FOLLOW' | 'ATTACK' | 'DEFEND' | 'MISTAKE';
export type AttackPlan = 'NONE' | 'SLIPSTREAM' | 'INSIDE_DIVE' | 'OUTSIDE_SWEEP' | 'SWITCHBACK';
export type MistakeKind = 'WIDE' | 'LOCKUP';

export interface TrackQuery {
  length: number;
  halfWidth: number;
  kerbWidth: number;
  getCurvatureAt(t: number): number;
  getTargetSpeedKmh(t: number): number;
  getIdealLaneAt?: (t: number) => number;
  /** Optional variable track half-width at lap fraction `t` (m); falls back to `halfWidth`. */
  getHalfWidthAt?: (t: number) => number;
}

// Live scene frames share the race controller's stable car ordering.
let raceLaps: readonly number[] = [];
export function bindAiRaceLaps(laps: readonly number[]) {
  raceLaps = laps;
}

export interface AICarFrame {
  lap?: number;
  t: number; // 0..1 lap progress
  lane: number; // lateral offset in meters (+ = right)
  speedKmh: number; // effective speed last frame
  baseKmh: number; // speed requested by strategy (before AI modifiers)
  tyreLife: number; // 0..100
  teamShort?: string;
  tactics?: DriverTactics;
  ego?: number; // 0..1 driver ego / selfishness
  emotionStability?: number; // 0..100 (high = calm/focused, low = frustrated/furious)
  dnf?: boolean;
  inPit?: boolean;
  recovered?: boolean;
  tyre?: TyreCompound; // launch bite + wet-patch cooling (optional: neutral bite / no cooling when absent)
  adaptability?: number; // 0..1 clutch bite-point feel (optional: falls back to consistency)
}

export interface AIDecision {
  targetLane: number;
  speedFactor: number;
  lateralRate: number; // max lateral speed (m/s) this driver will use
  wheelspin?: number; // 1 while a bad getaway is spinning the rear wheels
}

export interface AIStatus {
  mode: AIMode;
  attackPlan: AttackPlan;
  warnings: number;
  penaltySeconds: number;
  linesFound: number;
  offTrack: boolean;
}

export interface RaceAICallbacks {
  confidenceScore?: (car: number) => number | undefined;
  onTrackLimit?: (car: number, forcedOff: boolean, evasive: boolean) => void;
  onMistake?: (car: number, kind: MistakeKind) => void;
  onLineFound?: (car: number, sector: number, gainSeconds: number) => void;
}

const NSECT = 30;

// ---- V4-05 standing start + FIA racecraft constants
/** Longest a car holds its own grid column before it starts looking for a gap (each driver picks a moment before this). */
export const LAUNCH_CORRIDOR_SEC = 1.9;
/** Latest end of the run to T1; normal racecraft takes over (earlier once the car is through the first corner). */
export const LAUNCH_FUNNEL_SEC = 16;
/** Seconds from the first braking point until the start lane is fully released into the racing line. */
const LAUNCH_CORNER_SEC = 3;
/** Clutch start of a real F1 car (km/h per s): grip-limited off the line, strongest around 150, then power-limited. */
const launchAccelKmhS = (v: number) =>
  v < 100 ? 34 + v * 0.18 : v < 160 ? 52 + (v - 100) * 0.035 : Math.max(26, 54.1 - (v - 160) * 0.2);
/** Two cars are physically side by side only below one car length. */
export const SIDE_OVERLAP_M = 5.6;
/** Front axle (z +1.56) alongside the rival's mirror (z +0.63): max centre-to-centre deficit at the apex. */
export const MIRROR_OVERLAP_M = 0.93;
/** Opening seconds during which columns always queue with a full stopping-distance margin. */
const START_QUEUE_SEC = 18;
/** Braking capability (m/s2) assumed when judging whether we can still stop behind the car ahead. */
const QUEUE_BRAKE = 30;
/** Wet-weather tyres hunt damp patches only while the track is in this drying window. */
const WET_PATCH_MIN_MM = 0.2;
const WET_PATCH_MAX_MM = 0.65;

const smooth01 = (v: number) => {
  const t = v < 0 ? 0 : v > 1 ? 1 : v;
  return t * t * (3 - 2 * t);
};
/** Launch bite of each compound off the line (Soft hooks up, Hard spins; wets are neutral on a wet grid). */
const launchBiteOf = (tyre: TyreCompound | undefined) =>
  tyre === 'SOFT' ? 0.035 : tyre === 'HARD' ? -0.04 : 0;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * clamp(t, 0, 1);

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

class DriverBrain {
  mode: AIMode = 'LINE';
  readonly sectorOffset = new Float32Array(NSECT);
  readonly hiddenOptimal = new Float32Array(NSECT);
  readonly sectorBase = new Float32Array(NSECT).fill(Infinity);
  sector = -1;
  sectorTime = 0;
  sectorClean = true;
  trialSector = -1;
  trialDelta = 0;

  wasInCorner = false;
  mistakeTimer = 0;
  mistakeLane = 0;
  mistakeSpeed = 1;

  // Multi-phase overtaking state
  attackTarget = -1;
  attackPlan: AttackPlan = 'NONE';
  attackSide = 0;
  attackTimer = 0;
  switchbackPhase: 0 | 1 | 2 | 3 = 0; // 0 = inactive, 1 = wide entry setup, 2 = cutback underneath, 3 = over-under after a failed outside move
  followTimer = 0;
  cleanAirSign = 1;

  // FIA one-move defending state
  defendSide = 0;
  defendLane = 0;
  defendTimer = 0;
  defendCooldown = 0;
  defendLockedBraking = false;

  misjudgeTarget = -1;
  misjudge = false;
  incidentGrace = 0;
  passSide = 0;
  passLockTimer = 0;

  // Standing start: own grid column, single-direction dodge and committed T1 funnel side
  launchArmed = false;
  launchAnchorLane = 0;
  launchDodgeSide = 0;
  launchCommitLane = 0;
  launchClock = 0;
  /** When this driver starts moving off the grid column, and when the lane choice is next reviewed. */
  launchMoveAt = 0;
  launchRethinkAt = 0;
  /** Inside of the first corner: +1 right, -1 left, 0 unknown. */
  launchInside = 0;
  /** Seconds since the first braking point. */
  launchCornerSec = 0;
  /** Grip found with the clutch this time (1 = normal), and how long a bad getaway spins its wheels. */
  launchQuality = 1;
  launchSpinSec = 0;

  // Decisive slipstream pull-out: one clean move, then the lane is held
  pullOutLane = 0;
  pullOutTimer = 0;
  pullOutCooldown = 0;
  // Lateral lock captured when a defender hits the brakes (no moving under braking)
  brakeLockLane = 0;
  // Contact-avoidance side hysteresis (which rival, which way)
  sideRival = -1;
  sideSign = 0;
  // Wet-patch cooling on a drying track (AI-side heat estimate, 0..1.2)
  wetHeat = 0;
  wetPatchSide = 0;
  wetPatchTimer = 0;

  clock = 0;
  wobblePhase: number;
  smoothTarget = 0;
  smoothInit = false;
  /** Progressively ramped throttle/brake pedal state (real drivers squeeze the throttle, not step it). */
  smoothSpeed = 1;

  warnings = 0;
  penaltySeconds = 0;
  linesFound = 0;
  offTrack = false;
  limitArmed = true;

  readonly rng: () => number;

  constructor(
    readonly p: DriverPersonality,
    seed: number,
  ) {
    this.rng = mulberry32(seed);
    this.wobblePhase = this.rng() * 100;
    this.cleanAirSign = this.rng() < 0.5 ? -1 : 1;

    for (let s = 0; s < NSECT; s++) {
      this.hiddenOptimal[s] = (this.rng() - 0.5) * 1.1;
    }
  }
}

export interface RaceAI {
  step: (
    simDt: number,
    frames: AICarFrame[],
    out: AIDecision[],
    raceFlag?: RaceFlag,
    launchElapsedSec?: number,
    waterDepthMm?: number,
    isTimedSession?: boolean,
  ) => void;
  getStatus: (car: number) => AIStatus;
  setWarnings: (car: number, warnings: number) => void;
}

export function createRaceAI(
  track: TrackQuery,
  personalities: DriverPersonality[],
  cb: RaceAICallbacks = {},
  ruleset: RegulationRuleset = ACTIVE_REGULATIONS,
  policy: AIPolicyGenome = TRAINED_AI_POLICY,
): RaceAI {
  const L = track.length;
  const d15 = 15 / L;
  const d20 = 20 / L;
  const d50 = 50 / L;
  const d60 = 60 / L;
  const d65 = 65 / L;
  const d80 = 80 / L;
  const d125 = 125 / L;
  const d130 = 130 / L;
  const d135 = 135 / L;
  const d145 = 145 / L;
  const brains = personalities.map((p, i) => new DriverBrain(p, 1337 + i * 7919));

  // Reusable per-step & per-car scratch buffers (zero GC in hot loop)
  const maxCars = Math.max(24, personalities.length);
  let frameT = new Float64Array(maxCars);
  let frameLane = new Float32Array(maxCars);
  let frameSpeed = new Float32Array(maxCars);
  let frameActive = new Uint8Array(maxCars);
  let frameDnf = new Uint8Array(maxCars);
  let nearbyIdx = new Int16Array(maxCars);
  let nearbyDm = new Float32Array(maxCars);
  const ensureBufCap = (n: number) => {
    if (n <= frameT.length) return;
    frameT = new Float64Array(n);
    frameLane = new Float32Array(n);
    frameSpeed = new Float32Array(n);
    frameActive = new Uint8Array(n);
    frameDnf = new Uint8Array(n);
    nearbyIdx = new Int16Array(n);
    nearbyDm = new Float32Array(n);
  };
  let lastSimDt = -1;
  let expIntent115 = 0;
  let expIntent62 = 0;
  let expIntent66 = 0;
  let expIntent72 = 0;
  let expThrottle = 0;
  const throttleSec = Math.max(0.08, policy.throttleSmoothSec);
  const adaptiveOut = { target: 0, dryOptimal: 0, cornerW: 0, inBraking: false, inExit: false, vNow: 0 };

  const signedDeltaM = (fromT: number, toT: number) => {
    let dT = toT - fromT;
    if (dT > 0.5) dT -= 1;
    if (dT < -0.5) dT += 1;
    return dT * L;
  };

  const isLaneClear = (
    selfIdx: number,
    candidateLane: number,
    frames: AICarFrame[],
    longitudinalRangeM: number,
    minLateralM: number,
  ) => {
    const selfT = frames[selfIdx].t;
    for (let j = 0; j < frames.length; j++) {
      if (j === selfIdx || frames[j].inPit || frames[j].recovered) continue;
      if (
        Math.abs(signedDeltaM(selfT, frames[j].t)) < longitudinalRangeM &&
        Math.abs(frames[j].lane - candidateLane) < minLateralM
      ) {
        return false;
      }
    }
    return true;
  };

  const pickOpenPassingLane = (
    selfIdx: number,
    aheadLane: number,
    preferredSign: number,
    maxSafe: number,
    frames: AICarFrame[],
  ): number | null => {
    const firstSign = preferredSign !== 0 ? preferredSign : aheadLane >= 0 ? -1 : 1;
    for (const sgn of [firstSign, -firstSign]) {
      const candidate = clamp(aheadLane + sgn * (policy.sideBySideSpaceM + 0.35), -maxSafe, maxSafe);
      if (
        Math.abs(candidate - aheadLane) >= policy.sideBySideSpaceM - 0.15 &&
        isLaneClear(selfIdx, candidate, frames, 13.5, policy.sideBySideSpaceM - 0.1)
      ) {
        return candidate;
      }
    }
    return null;
  };

  /** Rolled once per start: most getaways are close, a few are great and now and then one spins its wheels. */
  const rollLaunch = (b: DriverBrain, t: number, lane: number, isWet: boolean) => {
    // Math.random, not rng(): every race starts differently and the trained line-discovery sequence stays identical
    const loose = 1 - b.p.consistency;
    b.launchArmed = true;
    b.launchAnchorLane = lane;
    b.launchCommitLane = lane;
    b.launchDodgeSide = 0;
    b.launchCornerSec = 0;
    b.sideRival = -1;
    b.pullOutTimer = 0;
    b.launchMoveAt = 1.1 + Math.random() * (LAUNCH_CORRIDOR_SEC - 1.1);
    b.launchRethinkAt = b.launchMoveAt;
    if (Math.random() < 0.025 + 0.14 * loose + (isWet ? 0.03 : 0)) {
      b.launchQuality = 0.58 + Math.random() * 0.2;
      b.launchSpinSec = 0.9 + Math.random() * 1.1;
    } else {
      b.launchQuality = 1 + (Math.random() + Math.random() - 1) * (0.06 + 0.14 * loose);
      b.launchSpinSec = 0;
    }
    b.launchInside = 0;
    for (let m = 60; m < 1200; m += 30) {
      const c = track.getCurvatureAt(t + m / L);
      if (Math.abs(c) > 0.065 && track.getTargetSpeedKmh(t + m / L) < 230) {
        b.launchInside = c < 0 ? 1 : -1;
        break;
      }
    }
  };

  /** Run to T1: take the emptiest lane that can be reached without cutting across anyone, leaning to the inside. */
  const pickLaunchLane = (i: number, b: DriverBrain, nearbyCount: number, maxLane: number, eager: number) => {
    const self = frameLane[i];
    const v = frameSpeed[i];
    let bestLane = b.launchCommitLane;
    let bestCost = Infinity;
    for (let k = -1; k < 5; k++) {
      const staying = k < 0;
      const lane = staying ? clamp(b.launchCommitLane, -maxLane, maxLane) : (k / 2 - 1) * maxLane;
      const move = lane - self;
      let cost = Math.abs(move) * (0.42 - 0.16 * eager) - (b.launchInside * lane * (0.7 + 0.7 * eager)) / maxLane;
      if (staying) cost -= 0.45; // a new lane has to be clearly better
      for (let n = 0; n < nearbyCount; n++) {
        const dm = nearbyDm[n];
        if (dm < -22 || dm > 48) continue;
        const j = nearbyIdx[n];
        if (frameDnf[j] === 1) continue;
        const jb = brains[j];
        const lat = Math.min(Math.abs(frameLane[j] - lane), jb.launchArmed ? Math.abs(jb.launchCommitLane - lane) : 99);
        if (dm > -8.5 && dm < 8.5) {
          const toJ = frameLane[j] - self;
          const across = toJ * move > 0 && Math.abs(toJ) < Math.abs(move) + 2.3;
          if (!staying && (lat < 2.6 || across)) {
            cost = Infinity;
            break;
          }
        } else if (dm < 0) {
          if (!staying && lat < 2.4 && frameSpeed[j] > v + 6) cost += 2.5;
        } else if (lat < 2.3) {
          cost += (1 - dm / 48) * 2.6 + Math.max(0, v - frameSpeed[j]) * 0.09;
        }
      }
      if (cost < bestCost) {
        bestCost = cost;
        bestLane = lane;
      }
    }
    b.launchCommitLane = bestLane;
  };

  const smoothC = (t: number) =>
    (track.getCurvatureAt(t - d15) + track.getCurvatureAt(t) + track.getCurvatureAt(t + d15)) / 3;

  /**
   * Speed-scaled lookahead minimum-curvature racing line + adaptive wet/wear geometry.
   * Sign convention: curvature < 0 => RIGHT turn (inside = +lane, outside = -lane).
   */
  const computeAdaptiveBaseLine = (
    t: number,
    speedKmh: number,
    apexStyle: number,
    trackUse: number,
    waterDepthMm: number,
    tyreLife: number,
    avoidKerbs: boolean,
    isPushing: boolean,
  ) => {
    const vMs = Math.max(15, speedKmh / 3.6);
    const lookM = policy.lookaheadBaseM + vMs * policy.lookaheadSpeedSec;
    const tApexShift = (apexStyle * 6.5) / L;

    const sampleIdeal = (u: number) => {
      const us = (u - tApexShift + 1) % 1;
      if (track.getIdealLaneAt) return track.getIdealLaneAt(us);
      const c0 = smoothC(us);
      const cf = smoothC(us + d60);
      const cbk = smoothC(us - d50);
      return clamp(-5.2 * c0 + 2.7 * (cf + cbk), -5.6, 5.6);
    };

    const vNow = track.getTargetSpeedKmh(t);
    const v60 = track.getTargetSpeedKmh(t + d60);
    const v125 = track.getTargetSpeedKmh(t + d125);
    const cornerW = clamp((285 - Math.min(vNow, v60 * 0.4 + vNow * 0.6)) / 150, 0, 1);
    const inBraking = vNow - v60 > 18 || vNow - v125 > 44;
    const inExit = v60 > vNow + 14 && cornerW > 0.22;

    const dryNow = sampleIdeal(t);
    const dryLook = sampleIdeal(t + lookM / L);
    // Curvature-adaptive lookahead: long preview on straights, razor-sharp apex commitment in hairpins!
    const apexLookW = lerp(0.4, policy.cornerApexBlend, cornerW);
    const dryBlended = dryNow * (1 - apexLookW) + dryLook * apexLookW;

    // Authentic Bahrain F1 Racing Line scaling:
    // Elite dry drivers use 100% of the sculpted kerb-to-kerb Bahrain line (±6.95m, 2 tyres on kerb, 2 inside white line);
    // avoidKerbs or worn tyres gently pull inward off the serrated kerbs.
    const freshPushBoost =
      isPushing && !avoidKerbs && tyreLife > 65 && waterDepthMm < 0.55 ? 1 + policy.kerbAttackGain * 0.35 : 1.0;
    const wearFactor = clamp((44 - tyreLife) / 38, 0, 1);
    let widthScale = (0.94 + 0.06 * trackUse) * freshPushBoost;
    if (avoidKerbs || wearFactor > 0) {
      widthScale *= 1 - (avoidKerbs ? 0.16 : 0) - wearFactor * 0.08;
    }

    let lane = dryBlended * widthScale;

    // Tyre conservation: widen apex slightly on worn tyres to reduce front-left scrub
    if (wearFactor > 0.1) {
      const cLoc = smoothC(t + (lookM * 0.45) / L);
      if (Math.abs(cLoc) > 0.05) {
        const outsideDir = Math.sign(cLoc); // +1 = right (outside of left turn), -1 = left (outside of right turn)
        lane += outsideDir * policy.tyreWearWideShift * wearFactor * clamp(Math.abs(cLoc) / 0.14, 0, 1);
      }
    }

    // Authentic F1 Wet-Weather Line:
    // Off the greasy polished dry apex onto rough abrasive tarmac + V-shape corner exit
    if (waterDepthMm >= 0.55) {
      const wetStrength = clamp((waterDepthMm - 0.55) / 1.8, 0.3, 1.0);
      const cWet = smoothC(t + (lookM * 0.4) / L);
      const turnMag = clamp(Math.abs(cWet) / 0.12, 0, 1);
      if (turnMag > 0.08) {
        const outsideDir = Math.sign(cWet);
        // Deliberately miss slippery painted inside apex kerb by wetOffLineMeters onto grippier rough asphalt
        lane += outsideDir * policy.wetOffLineMeters * wetStrength * turnMag;
      }
      if (inExit) {
        // V-shape exit: pull slightly away from wet outer kerbs & marbles to straighten car early for traction
        lane *= 1 - policy.wetVExitBias * 0.34 * wetStrength;
      }
    }

    adaptiveOut.target = lane;
    adaptiveOut.dryOptimal = dryNow;
    adaptiveOut.cornerW = cornerW;
    adaptiveOut.inBraking = inBraking;
    adaptiveOut.inExit = inExit;
    adaptiveOut.vNow = vNow;
    return adaptiveOut;
  };

  const finishSector = (i: number, b: DriverBrain) => {
    const s = b.sector;
    if (s < 0) return;
    const time = b.sectorTime;
    if (b.trialSector === s) {
      if (b.sectorClean && time < b.sectorBase[s] - 0.0015) {
        const gain = b.sectorBase[s] - time;
        b.sectorBase[s] = time;
        b.linesFound++;
        cb.onLineFound?.(i, s, gain);
      } else {
        b.sectorOffset[s] -= b.trialDelta;
      }
      b.trialSector = -1;
      if (b.mode === 'ALT_LINE') b.mode = 'LINE';
    } else if (b.sectorClean) {
      b.sectorBase[s] = b.sectorBase[s] === Infinity ? time : b.sectorBase[s] * 0.6 + time * 0.4;
    }
  };

  const maybeStartTrial = (b: DriverBrain, s: number) => {
    if (b.trialSector >= 0 || b.mode !== 'LINE' || b.sectorBase[s] === Infinity) return;
    if (b.rng() < b.p.lineCuriosity * 0.28) {
      const before = b.sectorOffset[s];
      const after = clamp(before + (b.rng() - 0.5) * 1.1, -0.85, 0.85);
      b.sectorOffset[s] = after;
      b.trialDelta = after - before;
      b.trialSector = s;
      b.mode = 'ALT_LINE';
    }
  };

  const step = (
    simDt: number,
    frames: AICarFrame[],
    out: AIDecision[],
    raceFlag: RaceFlag = 'GREEN',
    launchElapsedSec = 99,
    waterDepthMm = 0,
    isTimedSession = false,
  ) => {
    if (simDt <= 0) return;
    const n = frames.length;
    const isWet = waterDepthMm >= 0.55;
    const isHeavyWet = waterDepthMm >= 2.0;

    if (raceFlag === 'PRE_START' || raceFlag === 'RED') {
      for (let i = 0; i < n; i++) {
        out[i].targetLane = frames[i].lane;
        out[i].speedFactor = 0;
        out[i].lateralRate = 0;
        brains[i].launchArmed = false;
      }
      return;
    }

    const noOvertake =
      raceFlag === 'YELLOW' ||
      raceFlag === 'VSC' ||
      raceFlag === 'VSC_ENDING' ||
      raceFlag === 'SC' ||
      raceFlag === 'SC_IN' ||
      raceFlag === 'RED_RETURN';

    ensureBufCap(n);
    if (simDt !== lastSimDt) {
      lastSimDt = simDt;
      expIntent115 = 1 - Math.exp(-simDt * 11.5);
      expIntent62 = 1 - Math.exp(-simDt * 6.2);
      expIntent66 = 1 - Math.exp(-simDt * 6.6);
      expIntent72 = 1 - Math.exp(-simDt * 7.2);
      expThrottle = 1 - Math.exp(-simDt / throttleSec);
    }
    const maxSideGap = policy.sideBySideSpaceM - 0.1;
    const maxSideGapTgt = policy.sideBySideSpaceM - 0.25;
    for (let j = 0; j < n; j++) {
      const fj = frames[j];
      frameT[j] = fj.t;
      frameLane[j] = fj.lane;
      frameSpeed[j] = fj.speedKmh;
      frameActive[j] = fj.inPit || fj.recovered ? 0 : 1;
      frameDnf[j] = fj.dnf ? 1 : 0;
    }

    for (let i = 0; i < n; i++) {
      const b = brains[i];
      const p = b.p;
      const f = frames[i];
      if (f.dnf || f.inPit) {
        out[i].targetLane = f.lane;
        out[i].speedFactor = f.dnf ? 0 : 1;
        out[i].lateralRate = 3.5;
        continue;
      }

      const tac = f.tactics;
      // Dynamic Calm-vs-Ego modulation: high ego or frustrated/furious emotion makes driver more selfish/elbows-out;
      // calm/focused emotion + dense 22-car pack traffic prioritizes clean contact-free survival!
      const driverEgo = f.ego ?? 0.58;
      const emoStab = f.emotionStability ?? 68;
      const redMistBoost = clamp((45 - emoStab) / 90, 0, 0.35);
      const calmDiscipline = clamp((emoStab - 50) / 80, 0, 0.25);

      let effAggression =
        tac?.overtake === 'LOW'
          ? p.aggression * 0.45
          : tac?.overtake === 'HIGH'
            ? Math.min(1, p.aggression * 1.28 + redMistBoost * 0.4)
            : p.aggression * (0.86 + driverEgo * 0.24 + redMistBoost * 0.35 - calmDiscipline * 0.14);
      if (isWet) effAggression *= isHeavyWet ? 0.65 : 0.82;

      const isSwappingYield = tac?.swapYieldTo !== undefined && tac.swapYieldTo >= 0;
      const effDefending = isSwappingYield
        ? 0
        : tac
          ? tac.defend
            ? Math.max(0.75, p.defending * (0.85 + driverEgo * 0.22 + redMistBoost * 0.25))
            : 0
          : p.defending * (0.82 + driverEgo * 0.25);
      const effTrackUse =
        tac?.avoidKerbs || isWet
          ? p.trackUse * 0.72
          : p.trackUse * (b.warnings >= 2 ? 0.76 : b.warnings >= 1 ? 0.88 : 0.98);

      // Real FIA 2-wheels-inside-white-line limit: offTrack is |lane| > 7.45m (6.50 + 0.95).
      // In dry conditions without warnings, drivers ride deep across the red/white apex kerb up to 6.92m
      // (inner 2 wheels fully on kerb, outer 2 wheels cleanly inside the white line -> 0 track-limit violations!).
      const warnMargin = b.warnings >= 2 ? 1.02 : b.warnings >= 1 ? 0.52 : 0;
      // Dry AI line margin: ±6.80 m (halfWidth + 0.30) keeps 2 inner tyres on the kerb while leaving
      // 0.65 m to the 7.45 m FIA 4-wheels-off threshold, covering suspension/steering transients on
      // the tight real 1:1 hairpins (T1/T8/T10) with zero track-limit penalties.
      // Variable-width circuits (Shanghai: 13.2 m at T7-T10 .. 20 m at T14/T15) query the local
      // half-width at this lap fraction so the legal lane margin tracks the real asphalt width.
      const halfW = track.getHalfWidthAt ? track.getHalfWidthAt(f.t) : track.halfWidth;
      // Adapt minimum safe lane floor for narrow street sections (e.g. Baku Castle 7.6 m / Monaco ~9 m)
      // while preserving the exact 4.6 m floor on standard >=13 m circuits.
      const minSafeFloor = Math.min(4.6, Math.max(2.2, halfW - 0.35));
      const maxTrackLane = Math.max(
        minSafeFloor,
        (isHeavyWet
          ? halfW - 1.25
          : isWet
            ? halfW - 0.95
            : tac?.avoidKerbs
              ? halfW - 0.72
              : halfW + 0.30) - warnMargin,
      );
      b.clock += simDt;

      const sectF = (((f.t % 1) + 1) % 1) * NSECT;
      const sect = Math.floor(sectF) % NSECT;
      const nextSect = (sect + 1) % NSECT;
      const sectBlend = sectF - Math.floor(sectF);

      if (sect !== b.sector) {
        finishSector(i, b);
        b.sector = sect;
        b.sectorTime = 0;
        b.sectorClean = true;
        maybeStartTrial(b, sect);
      }
      b.sectorTime += simDt;

      // ---- 1. Adaptive Track-Condition Racing Line
      const adaptive = computeAdaptiveBaseLine(
        f.t,
        f.speedKmh,
        p.apexStyle,
        effTrackUse,
        waterDepthMm,
        f.tyreLife,
        Boolean(tac?.avoidKerbs),
        tac?.overtake === 'HIGH',
      );
      const cornerW = adaptive.cornerW;
      const inBraking = adaptive.inBraking;
      const inExit = adaptive.inExit;
      // Speed alone treats the straight after a hairpin as another corner.
      // Use actual road shape for steering variations, preserving braking and safety margins.
      const bend = Math.max(Math.abs(track.getCurvatureAt(f.t)), Math.abs(track.getCurvatureAt(f.t + d20)));
      const lineWeight = cornerW * smooth01((bend - 0.015) / 0.065);

      const smoothOffset =
        (b.sectorOffset[sect] * (1 - sectBlend) + b.sectorOffset[nextSect] * sectBlend) * lineWeight;
      const smoothOpt =
        (b.hiddenOptimal[sect] * (1 - sectBlend) + b.hiddenOptimal[nextSect] * sectBlend) * cornerW;

      const baseLine = clamp(adaptive.target + smoothOffset, -maxTrackLane, maxTrackLane);
      let target = baseLine;
      const optimal = adaptive.dryOptimal + smoothOpt;
      let speedFactor = 0.993 + 0.009 * p.skill;

      // Realistic lift-and-coast & early throttle preparation into braking zones:
      // smooths corner entry (less abrupt braking) and saves fuel/tyres like real F1 drivers.
      if (cornerW > 0.16 && (inBraking || cornerW > 0.34)) {
        speedFactor *= 1 - policy.liftCoastFactor * 0.02 * cornerW * (inBraking ? 1 : 0.4);
        if (inBraking) speedFactor *= 1 - policy.cornerEntryLift * 0.014 * cornerW;
      }

      // Organic base lateral rate: gentle on straights, fluid & physically capable in corners so the
      // car actually follows the racing line apex-to-apex without saturating/sliding (v0.3.2).
      let lateralRate = 2.8 + cornerW * 2.6 + effAggression * 0.9;
      if (inBraking && cornerW > 0.32 && b.mode !== 'ATTACK') {
        // Braking stability damps the lane-change component but keeps enough lateral authority to
        // still carve the apex smoothly (no flat-rate slide through turn-in).
        lateralRate = 2.5 + cornerW * 2.4 + effAggression * 0.6 * policy.cornerBrakeStability;
      }
      lateralRate *= isWet ? 0.86 : 1.0;

      // Dry line efficiency vs Wet off-line efficiency
      const devDry = Math.abs(f.lane - optimal);
      if (isWet) {
        // In rain, moderate off-line (1.6m..3.4m) avoids greasy rubber and keeps momentum!
        const wetSweetSpot = Math.abs(devDry - policy.wetOffLineMeters);
        speedFactor *= 1 - 0.018 * cornerW * Math.min(1, wetSweetSpot / 3.2);
      } else {
        speedFactor *= 1 - 0.028 * cornerW * Math.min(1, devDry / 4.6);
      }

      // Subtle organic corner micro-variation (zero robotic straight-line weaving)
      target += Math.sin(b.clock * 0.65 + b.wobblePhase) * (1 - p.consistency) * 0.08 * lineWeight;

      // ---- 2. Multi-Car Spatial Awareness, Pack Density & Wrecked Hazard Detection
      let aheadIdx = -1;
      let aheadDist = Infinity;
      let blockIdx = -1;
      let blockDist = Infinity;
      let behindIdx = -1;
      let behindDist = Infinity;
      let hazardDist = Infinity;
      let hazardLane = 0;
      let nearbyPackCount = 0;
      let nearbyCount = 0;
      const selfT = frameT[i];
      const selfLane = frameLane[i];

      for (let j = 0; j < n; j++) {
        if (j === i || frameActive[j] === 0) continue;
        let dT = frameT[j] - selfT;
        if (dT > 0.5) dT -= 1;
        else if (dT < -0.5) dT += 1;
        const dm = dT * L;
        const absDm = dm < 0 ? -dm : dm;
        if (absDm < 95) {
          nearbyIdx[nearbyCount] = j;
          nearbyDm[nearbyCount] = dm;
          nearbyCount++;
        }
        const jDnf = frameDnf[j] === 1;
        if (absDm < 28 && !jDnf) nearbyPackCount++;
        if (jDnf && dm > -6 && dm < 90) {
          if (dm < hazardDist) {
            hazardDist = dm;
            hazardLane = frameLane[j];
          }
          continue;
        }
        if (dm > 0) {
          if (dm < aheadDist) {
            aheadDist = dm;
            aheadIdx = j;
          }
          if (
            dm < 95 &&
            dm < blockDist &&
            (Math.abs(frameLane[j] - selfLane) < maxSideGap ||
              Math.abs(frameLane[j] - target) < maxSideGapTgt)
          ) {
            blockDist = dm;
            blockIdx = j;
          }
        } else if (-dm < behindDist) {
          behindDist = -dm;
          behindIdx = j;
        }
      }

      // Dense 22-car pack calmness: prevent everyone diving 3-wide simultaneously in Lap 1 / heavy traffic!
      const inDensePack = nearbyPackCount >= 3 || launchElapsedSec < 14;
      if (inDensePack && !isTimedSession) {
        effAggression *= launchElapsedSec < 12 ? 0.35 : 0.62;
      }

      if (hazardDist < Infinity) {
        const hazardSafeLane = hazardLane >= 0 ? -4.3 : 4.3;
        const avoidWeight = clamp(1 - hazardDist / 90, 0.28, 1);
        target = lerp(target, hazardSafeLane, avoidWeight);
        lateralRate = Math.max(lateralRate, 5.2);
        if (hazardDist < 48 && Math.abs(f.lane - hazardLane) < 4.4) {
          speedFactor = Math.min(speedFactor, 0.6);
        }
      }

      // Multi-horizon upcoming corner geometry
      const cNear = track.getCurvatureAt(f.t + d65);
      const cFar = track.getCurvatureAt(f.t + d130);
      const cBest = Math.abs(cNear) > Math.abs(cFar) * 0.85 ? cNear : cFar;
      // Remember: c < 0 => RIGHT turn => inside = +1; c > 0 => LEFT turn => inside = -1
      const upcomingInside = cBest < -0.065 ? 1 : cBest > 0.065 ? -1 : 0;
      const upcomingMinSpeed = Math.min(
        track.getTargetSpeedKmh(f.t + d80),
        track.getTargetSpeedKmh(f.t + d145),
      );

      if (b.followTimer > 0) b.followTimer -= simDt;
      if (b.defendCooldown > 0) b.defendCooldown -= simDt;
      if (b.incidentGrace > 0) b.incidentGrace -= simDt;
      if (b.passLockTimer > 0) {
        b.passLockTimer -= simDt;
        if (b.passLockTimer <= 0) b.passSide = 0;
      }

      // Standing start: straight off the grid slot, then each driver goes for a gap on the run to T1
      if (launchElapsedSec < b.launchClock) {
        b.launchArmed = false;
        b.launchCornerSec = 0;
      }
      b.launchClock = launchElapsedSec;
      const inStartLaunch =
        !isTimedSession && launchElapsedSec < LAUNCH_FUNNEL_SEC && b.launchCornerSec < LAUNCH_CORNER_SEC;
      if (inStartLaunch && !b.launchArmed) rollLaunch(b, f.t, f.lane, isWet);
      const inLaunchCorridor = inStartLaunch && launchElapsedSec < b.launchMoveAt;
      // Flat out towards T1 with no corner coming up yet: cars may run close, nobody needs braking room
      const launchRun =
        inStartLaunch &&
        b.launchCornerSec === 0 &&
        !inBraking &&
        cornerW < 0.3 &&
        track.getTargetSpeedKmh(f.t + d135) >= adaptive.vNow * 0.88 &&
        track.getTargetSpeedKmh(f.t + d135 * 1.9) >= adaptive.vNow * 0.8;
      let funnelHold = 0;
      if (inStartLaunch) {
        if (b.launchCornerSec > 0 || (launchElapsedSec > 3 && inBraking)) b.launchCornerSec += simDt;
        if (inLaunchCorridor) {
          target = b.launchAnchorLane;
        } else {
          if (launchRun && launchElapsedSec >= b.launchRethinkAt) {
            b.launchRethinkAt = launchElapsedSec + 0.8 + Math.random() * 0.6;
            pickLaunchLane(i, b, nearbyCount, Math.max(1.7, maxTrackLane - 1.4), p.aggression);
          }
          // Hold the chosen lane to the brakes (no weaving in the braking zone), then release into the racing line
          funnelHold =
            1 -
            smooth01(
              Math.max((launchElapsedSec - LAUNCH_FUNNEL_SEC + 3) / 3, b.launchCornerSec / LAUNCH_CORNER_SEC),
            );
          target = lerp(target, b.launchCommitLane, funnelHold);
        }
        lateralRate = launchRun ? 1.9 + 0.8 * p.aggression : 1.9;
      } else if (launchElapsedSec >= LAUNCH_FUNNEL_SEC) {
        b.launchArmed = false;
        b.launchCornerSec = 0;
      }
      // ---- 2a. Wet-patch tyre cooling: INTER/WET overheating on a drying line drift onto the damp edge
      // of clear straights, then rejoin the racing line well before the next braking zone.
      const dryingOnWets =
        (f.tyre === 'INTER' || f.tyre === 'WET') &&
        waterDepthMm >= WET_PATCH_MIN_MM &&
        waterDepthMm <= WET_PATCH_MAX_MM;
      if (dryingOnWets && !inStartLaunch) {
        const onDampEdge = b.wetPatchTimer > 0 && Math.abs(f.lane) > maxTrackLane - 2.2;
        const heatRate = onDampEdge
          ? -0.22
          : (f.tyre === 'WET' ? 0.034 : 0.022) * (0.5 + f.speedKmh / 300);
        b.wetHeat = clamp(b.wetHeat + heatRate * simDt, 0, 1.2);
        const clearStraight =
          cornerW < 0.14 && !inBraking && upcomingMinSpeed > 215 && aheadDist > 26 && behindDist > 22;
        if (b.wetPatchTimer <= 0) {
          if (b.wetHeat > 0.8 && clearStraight && b.mode === 'LINE' && !noOvertake) {
            b.wetPatchSide = f.lane >= 0 ? 1 : -1; // nearest edge: one short, smooth move
            b.wetPatchTimer = 3.4;
          }
        } else {
          b.wetPatchTimer -= simDt;
          if (!clearStraight || b.mode !== 'LINE' || b.wetHeat < 0.3) b.wetPatchTimer = 0;
          else {
            target = b.wetPatchSide * (maxTrackLane - 1.0);
            lateralRate = 2.2;
            b.sectorClean = false;
          }
        }
      } else if (b.wetHeat > 0) {
        b.wetHeat = 0;
        b.wetPatchTimer = 0;
      }

      // ---- 2b. Team Order Driver Swap Yield (smoothly moves off-line & lifts on safe straight/exit)
      let yieldingForSwap = false;
      if (isSwappingYield && tac?.swapYieldTo !== undefined) {
        const mate = frames[tac.swapYieldTo];
        if (mate && !mate.dnf && !mate.inPit) {
          const dmMate = signedDeltaM(f.t, mate.t); // negative when teammate is behind
          if (dmMate < 2.5 && dmMate > -55 && cornerW < 0.52) {
            yieldingForSwap = true;
            const yieldSign = mate.lane >= 0 ? -1 : 1;
            const yieldLane = clamp(yieldSign * Math.min(4.2, maxTrackLane - 0.9), -maxTrackLane + 0.5, maxTrackLane - 0.5);
            target = lerp(baseLine, yieldLane, 0.85);
            speedFactor = Math.min(speedFactor, dmMate > -16 ? 0.87 : 0.92);
            lateralRate = Math.max(lateralRate, 3.8);
            b.mode = 'LINE';
            b.attackPlan = 'NONE';
          }
        }
      }

      const follower = behindIdx >= 0 && behindDist < 35 && !isTimedSession && !noOvertake
        ? frames[behindIdx] : undefined;
      const blueFlag = follower && !follower.inPit && !follower.dnf &&
        (follower.lap ?? raceLaps[behindIdx] ?? 0) > (f.lap ?? raceLaps[frames.indexOf(f)] ?? 0);
      if (blueFlag) {
        b.mode = 'LINE';
        b.attackPlan = 'NONE';
        b.attackSide = 0;
        b.defendLockedBraking = false;
        b.defendCooldown = 2;
        const side = follower.lane >= baseLine ? -1 : 1;
        const limit = Math.max(0, maxTrackLane - .8);
        target = inBraking ? f.lane : clamp(baseLine + side * 3.5, -limit, limit);
        speedFactor = Math.min(speedFactor, inBraking ? .98 : .93);
        lateralRate = Math.max(lateralRate, 3.8);
      }

      // ---- 3. Multi-Phase Wheel-to-Wheel Overtaking (SLIPSTREAM -> PULL_OUT -> DIVE / SWEEP / SWITCHBACK)
      if (!blueFlag && aheadIdx >= 0 && aheadDist < 85) {
        const a = frames[aheadIdx];
        if (aheadDist < 42) b.sectorClean = false;

        // Clear stale attack state if target changed
        if (b.mode === 'ATTACK' && b.attackTarget !== aheadIdx) {
          b.mode = 'LINE';
          b.attackPlan = 'NONE';
          b.attackSide = 0;
          b.switchbackPhase = 0;
        }

        const holdBehindTeammate =
          Boolean(tac?.holdPosition && f.teamShort && a.teamShort && a.teamShort === f.teamShort);
        const closingKmh = f.speedKmh - a.speedKmh;
        const closingMs = closingKmh / 3.6;
        const fastCloseBonus = closingKmh > 12 ? 5.0 : 0;
        const pullOutDist = clamp(
          policy.pullOutDistBaseM + Math.max(0, closingMs) * policy.pullOutClosingGain + fastCloseBonus,
          11,
          41,
        );

        if (noOvertake || holdBehindTeammate || yieldingForSwap) {
          if (b.mode === 'ATTACK') {
            b.mode = 'FOLLOW';
            b.attackPlan = 'NONE';
            b.attackSide = 0;
            b.switchbackPhase = 0;
          }
          if (aheadDist < 30 && (b.mode === 'LINE' || b.mode === 'ALT_LINE')) {
            b.mode = 'FOLLOW';
          }
        } else if (
          (b.mode === 'LINE' || b.mode === 'ALT_LINE' || b.mode === 'FOLLOW') &&
          !inStartLaunch &&
          aheadDist < 54
        ) {
          if (aheadDist > pullOutDist && cornerW < 0.22 && closingKmh > -3.5) {
            // Phase 1: Tuck smoothly into slipstream tow on straightaways
            b.mode = 'FOLLOW';
            b.attackPlan = 'SLIPSTREAM';
            lateralRate = Math.max(lateralRate, 3.3);
          } else if (
            b.followTimer <= 0 &&
            aheadDist <= pullOutDist + 4 &&
            (isTimedSession ? closingKmh > 3.2 && aheadDist < 26 : closingKmh > 1.2 || aheadDist < 17)
          ) {
            // Phase 2: Tactical Utility Evaluation — choose INSIDE_DIVE vs SWITCHBACK vs OUTSIDE_SWEEP
            // Only treat rival as "covering the inside" BEFORE the apex (cornerW < 0.38) when they sit inside of the normal entry line!
            const defInsideCover =
              upcomingInside !== 0 && cornerW < 0.38
                ? clamp(
                    Math.max(
                      (a.lane * upcomingInside) / Math.max(1.2, policy.switchbackTriggerWidth),
                      ((a.lane - baseLine) * upcomingInside) / 1.45,
                    ),
                    0,
                    1.4,
                  )
                : 0;

            const insideLaneCheck =
              upcomingInside !== 0
                ? clamp(upcomingInside * (maxTrackLane - 1.35), -maxTrackLane + 0.2, maxTrackLane - 0.2)
                : clamp((a.lane >= 0 ? -1 : 1) * 3.1, -maxTrackLane + 0.2, maxTrackLane - 0.2);
            const outsideSide = upcomingInside !== 0 ? -upcomingInside : a.lane >= 0 ? -1 : 1;
            const outsideLaneCheck = clamp(
              outsideSide * (maxTrackLane - 1.05),
              -maxTrackLane + 0.2,
              maxTrackLane - 0.2,
            );

            const insideClear = isLaneClear(i, insideLaneCheck, frames, 15.5, Math.max(2.9, policy.sideBySideSpaceM + 0.1));
            const outsideClear = isLaneClear(i, outsideLaneCheck, frames, 15.5, Math.max(2.9, policy.sideBySideSpaceM + 0.1));
            const allowCornerAttack = !(nearbyPackCount >= 2 && cornerW > 0.28);

            // Utility scores (0..1.4)
            const speedEdge = clamp(closingKmh / 14, -0.1, 0.65);
            const proxBonus = clamp((pullOutDist - aheadDist) / pullOutDist, 0, 0.45);
            const aggrMod = 0.72 + 0.45 * effAggression;

            // Tyres under ~28% have no late-braking grip left: stay in the tow instead of divebombing.
            const wornTyreDive = isTimedSession ? 0 : clamp((32 - f.tyreLife) / 12, 0, 1) * 0.6;

            const uInside =
              allowCornerAttack && insideClear && cornerW < 0.45
                ? (0.38 + speedEdge + proxBonus + (inBraking ? 0.14 : 0) - defInsideCover * 0.55 - wornTyreDive) * aggrMod
                : -1;

            const uSwitchback =
              allowCornerAttack &&
              !isTimedSession &&
              upcomingInside !== 0 &&
              cornerW < 0.32 &&
              defInsideCover >= 0.92 &&
              upcomingMinSpeed < 175 &&
              outsideClear &&
              aheadDist < 24
                ? (0.42 + speedEdge * 0.65 + proxBonus * 0.75 + p.skill * 0.25) * (0.78 + 0.24 * effAggression)
                : -1;

            const uOutside =
              allowCornerAttack && outsideClear && cornerW < (isTimedSession ? 0.52 : 0.4)
                ? (0.24 +
                    speedEdge * 0.95 +
                    proxBonus * 0.7 +
                    policy.outsideSweepBonus * (upcomingInside === 0 ? 1.15 : 0.85)) *
                  aggrMod
                : -1;

            const bestU = Math.max(uInside, uSwitchback, uOutside);
            // Calm drivers wait for clean high-probability passes; high-ego/frustrated drivers take bolder gaps!
            const packPenalty = inDensePack ? 0.16 : 0;
            const egoDiscount = driverEgo * 0.08 + redMistBoost * 0.12 - calmDiscipline * 0.06;
            const restraintPenalty = policy.overtakeRestraint * (inDensePack ? 0.26 : 0.1);
            const threshold = isTimedSession
              ? policy.insideDiveThreshold * 0.85
              : policy.insideDiveThreshold + packPenalty - effAggression * 0.08 - egoDiscount + restraintPenalty;

            if (bestU >= threshold) {
              b.mode = 'ATTACK';
              b.attackTarget = aheadIdx;
              b.attackTimer = 5.2 + 3.0 * effAggression;
              b.switchbackPhase = 0;
              if (bestU === uSwitchback) {
                b.attackPlan = 'SWITCHBACK';
                b.attackSide = upcomingInside; // will open outside first, then cut back to upcomingInside!
                b.switchbackPhase = 1;
              } else if (bestU === uInside) {
                b.attackPlan = 'INSIDE_DIVE';
                b.attackSide = upcomingInside !== 0 ? upcomingInside : a.lane >= 0 ? -1 : 1;
              } else {
                b.attackPlan = 'OUTSIDE_SWEEP';
                b.attackSide = outsideSide;
              }
              if (cornerW < 0.22 && !inBraking && b.attackPlan !== 'SWITCHBACK') {
                // Decisive pull-out: pick the lane once and hold it until the braking zone
                b.pullOutLane = clamp(
                  a.lane + b.attackSide * (policy.sideBySideSpaceM + 0.5),
                  -maxTrackLane + 0.18,
                  maxTrackLane - 0.18,
                );
                b.pullOutTimer = 2.4;
                b.passSide = 0;
              }
            } else if (b.mode !== 'ALT_LINE') {
              b.mode = 'FOLLOW';
              b.attackPlan = 'NONE';
            }
          } else if (b.mode !== 'ALT_LINE') {
            b.mode = 'FOLLOW';
            b.attackPlan = 'NONE';
          }
          // A single continuous tow target on both sides of the closing-speed
          // threshold. Ignore small movements by the leader within the wake.
          if (b.mode === 'FOLLOW' && cornerW < 0.22 && !inBraking && b.pullOutTimer <= 0 && hazardDist === Infinity) {
            const towBlend = smooth01((54 - aheadDist) / 26) * policy.towAlignGain;
            const wake = clamp(a.lane, -maxTrackLane + 0.5, maxTrackLane - 0.5);
            const aligned = clamp(f.lane, wake - 0.45, wake + 0.45);
            target = lerp(target, aligned, towBlend);
          }
        }

        // Clean-air hunting while following in medium/fast corners (reduces dirty air loss & tyre heat!)
        if (b.mode === 'FOLLOW' && !inBraking && lineWeight > 0.26 && cornerW < 0.74 && aheadDist < 30 && aheadDist > 8) {
          if (Math.abs(a.lane) > 2.2) b.cleanAirSign = a.lane > 0 ? -1 : 1; // sticky side: no flip-flop near the middle
          const offsetDir = b.cleanAirSign;
          const cleanShift = offsetDir * policy.dirtyAirCleanLineOffset * clamp(1 - aheadDist / 30, 0.2, 1);
          const candidateClean = clamp(baseLine + cleanShift, -maxTrackLane + 0.3, maxTrackLane - 0.3);
          if (isLaneClear(i, candidateClean, frames, 10, policy.sideBySideSpaceM - 0.1)) {
            target = lerp(target, candidateClean, 0.65);
          }
        }
      } else if (b.mode === 'ATTACK' || b.mode === 'FOLLOW') {
        b.mode = 'LINE';
        b.attackPlan = 'NONE';
        b.attackSide = 0;
        b.switchbackPhase = 0;
      }

      // ---- 4. Execute Active Overtake Plan (Corner-Aware Smooth Blending)
      if (b.mode === 'ATTACK' && aheadIdx >= 0) {
        b.attackTimer -= simDt;
        const a = frames[aheadIdx];
        const maxAtk = maxTrackLane - 0.18;

        if (b.attackPlan === 'SWITCHBACK') {
          // Over-Under Switchback:
          // Phase 1 (Entry): Go wide on outside to open the radius while defender compromises inside
          // Phase 2 (Late Apex / Exit): Cut sharply underneath onto inside traction line!
          const outSign = -b.attackSide;
          if (b.switchbackPhase === 1) {
            const wideEntry = clamp(outSign * (maxAtk - 0.6), -maxAtk, maxAtk);
            target = lerp(baseLine, wideEntry, 0.82);
            lateralRate = Math.max(lateralRate, 4.4);
            // Trigger cutback right as corner reaches apex or defender begins drifting wide on exit
            if (cornerW >= 0.48 || inExit || aheadDist < Math.min(14, policy.switchbackApexDelayM * 0.45)) {
              b.switchbackPhase = 2;
            }
          } else {
            const cutbackLane =
              b.switchbackPhase === 3
                ? clamp(a.lane + b.attackSide * (policy.sideBySideSpaceM + 0.35), -maxAtk + 0.9, maxAtk - 0.9)
                : clamp(b.attackSide * (maxAtk - 0.9), -maxAtk, maxAtk);
            target = lerp(baseLine, cutbackLane, 0.86);
            lateralRate = Math.max(lateralRate, 4.9);
            // Superior late-apex exit traction slingshot!
            speedFactor *= 1 + policy.overtakeSpeedCommit * (inExit ? 1.45 : .75) * confidenceEffects(cb.confidenceScore?.(i)).attack;
          }
        } else if (b.attackPlan === 'INSIDE_DIVE') {
          // FIA inside rule: the corner is only ours with the front axle alongside the rival's mirror
          // before the apex. Otherwise back out: no overlap -> slot in behind, partial overlap -> keep
          // our own lane, lift and leave the apex to the car ahead (never a late dive-bomb).
          const apexClaimed = cornerW <= 0.6 || inExit || aheadDist <= MIRROR_OVERLAP_M;
          if (!apexClaimed && aheadDist > SIDE_OVERLAP_M) {
            b.mode = 'FOLLOW';
            b.attackPlan = 'NONE';
            b.attackSide = 0;
            b.followTimer = 1.6 + b.rng() * 1.4;
          } else if (!apexClaimed) {
            target = clamp(a.lane + b.attackSide * (policy.sideBySideSpaceM + 0.35), -maxAtk, maxAtk);
            speedFactor *= 0.965;
          } else {
            // Hug inside relative to defender (not a rigid constant rail!), blending smoothly into apex
            const desiredCorridor = clamp(
              a.lane + b.attackSide * (policy.sideBySideSpaceM + 0.45),
              -maxAtk,
              maxAtk,
            );
            const insideApex = clamp(b.attackSide * (maxAtk - 0.45), -maxAtk, maxAtk);
            const diveLane = cornerW > 0.35 ? lerp(desiredCorridor, insideApex, 0.58) : desiredCorridor;
            target = lerp(baseLine, diveLane, inExit ? 1 - policy.cornerExitTrackOut : 0.88);
            speedFactor *= 1 + policy.overtakeSpeedCommit * (0.75 + 0.5 * effAggression) * confidenceEffects(cb.confidenceScore?.(i)).attack;
            lateralRate = Math.max(lateralRate, 4.4);
          }
        } else if (b.attackPlan === 'OUTSIDE_SWEEP') {
          const desiredOut = clamp(
            a.lane + b.attackSide * (policy.sideBySideSpaceM + 0.55),
            -maxAtk,
            maxAtk,
          );
          const sweepArc = clamp(b.attackSide * (maxAtk - 0.55), -maxAtk, maxAtk);
          target = lerp(baseLine, lerp(desiredOut, sweepArc, cornerW * 0.52), inExit ? 1 - policy.cornerExitTrackOut : 0.85);
          speedFactor *= 1 + policy.overtakeSpeedCommit * (0.65 + 0.45 * p.skill) * confidenceEffects(cb.confidenceScore?.(i)).attack;
          lateralRate = Math.max(lateralRate, 4.2);
          // Not ahead at the apex from the outside: cut back underneath on exit (over-under) as soon as
          // there is a full car length to cross behind the rival's gearbox.
          // Skipped in chicanes, where the next corner turns the under-cut side into the outside kerb.
          if (
            inExit &&
            aheadDist > SIDE_OVERLAP_M &&
            aheadDist < 16 &&
            (upcomingInside === 0 || upcomingInside === -b.attackSide)
          ) {
            const underLane = clamp(-b.attackSide * (maxAtk - 0.9), -maxAtk, maxAtk);
            if (isLaneClear(i, underLane, frames, 9, policy.sideBySideSpaceM - 0.1)) {
              b.attackPlan = 'SWITCHBACK';
              b.attackSide = -b.attackSide;
              b.switchbackPhase = 3;
              b.attackTimer = Math.min(b.attackTimer, 2.6);
            }
          }
        }

        if (b.attackTimer <= 0 || aheadDist > 68) {
          b.mode = 'FOLLOW';
          b.attackPlan = 'NONE';
          b.followTimer = 1.6 + b.rng() * 1.6;
          b.attackSide = 0;
          b.switchbackPhase = 0;
        }
      }

      // ---- 5. FIA-Compliant Intelligent Defending (One Move + Braking Lock + Exit Release; calm in dense pack)
      if (
        !isTimedSession &&
        !noOvertake &&
        !yieldingForSwap &&
        !blueFlag &&
        !inDensePack &&
        behindIdx >= 0 &&
        behindDist < policy.defendAnticipationM &&
        !inStartLaunch
      ) {
        b.sectorClean = false;
        const r = frames[behindIdx];
        if (
          b.mode !== 'ATTACK' &&
          b.mode !== 'MISTAKE' &&
          b.mode !== 'DEFEND' &&
          b.defendCooldown <= 0 &&
          !inBraking &&
          upcomingInside !== 0 &&
          r.speedKmh > f.speedKmh - 2.5 &&
          b.rng() < effDefending * simDt * 1.35
        ) {
          b.mode = 'DEFEND';
          b.defendSide = upcomingInside;
          b.defendLane = clamp(upcomingInside * policy.defendOffsetM, -(maxTrackLane - 0.6), maxTrackLane - 0.6);
          b.defendTimer = 3.2;
          b.defendLockedBraking = false;
        }
      }
      if (b.mode === 'DEFEND') {
        b.defendTimer -= simDt;
        // FIA Rule: NO moving under braking — lock lateral target once braking begins
        if (inBraking && !b.defendLockedBraking) {
          b.defendLockedBraking = true;
          b.brakeLockLane = f.lane;
        } else if (!inBraking && b.defendLockedBraking) {
          b.defendLockedBraking = false; // brakes released: free to turn in
        }
        if (b.defendLockedBraking) {
          target = b.brakeLockLane;
        } else {
          // Smoothly blend defensive inside line into corner exit release
          const defWeight = inExit ? 0.35 : 0.85;
          target = lerp(baseLine, b.defendLane, defWeight);
        }
        // Defending the tight inside costs realistic corner exit speed (creates genuine switchback windows!)
        speedFactor *= inExit ? 0.986 : cornerW > 0.42 ? 0.991 : 0.997;
        lateralRate = Math.max(lateralRate, 3.8);

        if (b.defendTimer <= 0 || inExit || behindDist > policy.defendAnticipationM + 10) {
          b.mode = 'LINE';
          b.defendCooldown = 7.5;
          b.defendLockedBraking = false;
        }
      }

      // ---- 6. Rare Realistic Human Mistakes on Corner Entry (Disciplined when warned)
      const inCorner = cornerW > 0.48;
      if (inCorner && !b.wasInCorner && b.mistakeTimer <= 0 && launchElapsedSec >= 9.0 && !noOvertake) {
        const wear = 1 + (1 - f.tyreLife / 100) * 1.2;
        const wetRisk = isHeavyWet ? 1.35 : isWet ? 1.15 : 1.0;
        const emoRisk = 1 + redMistBoost * 1.1 - calmDiscipline * 0.35;
        const pressure = b.mode === 'ATTACK' ? 1.45 : b.mode === 'DEFEND' ? 1.18 : 1;
        const warnCare = b.warnings >= 2 ? 0.2 : b.warnings >= 1 ? 0.45 : 1.0;
        const pM =
          0.0012 * (1 - p.consistency) * (0.45 + 0.55 * effAggression) * wear * wetRisk * emoRisk * pressure * warnCare;
        if (b.rng() < pM * confidenceEffects(cb.confidenceScore?.(i)).mistake) {
          const kind: MistakeKind = b.rng() < 0.62 ? 'WIDE' : 'LOCKUP';
          const outward = Math.sign(track.getCurvatureAt(f.t + d20)) || 1;
          b.mistakeTimer = kind === 'WIDE' ? 1.45 : 0.9;
          // Kerb-edge excursion normally; only exceeds white line (>7.45m) on rare heavy lockups / low consistency
          const bigRunWide = b.rng() < 0.22 * (1.1 - p.consistency) * warnCare;
          b.mistakeLane =
            outward *
            (kind === 'WIDE'
              ? bigRunWide
                ? 7.05 + b.rng() * 0.5
                : 5.45 + b.rng() * 1.15
              : 5.15 + b.rng() * 0.85);
          b.mistakeSpeed = kind === 'WIDE' ? 0.91 : 0.85;
          b.mode = 'MISTAKE';
          b.attackPlan = 'NONE';
          b.attackSide = 0;
          b.switchbackPhase = 0;
          cb.onMistake?.(i, kind);
        }
      }
      b.wasInCorner = inCorner;
      if (b.mistakeTimer > 0) {
        b.mistakeTimer -= simDt;
        target = b.mistakeLane;
        speedFactor *= b.mistakeSpeed;
        lateralRate = 4.9;
        b.sectorClean = false;
        if (b.mistakeTimer <= 0) b.mode = 'LINE';
      }

      // ---- 7. FIA Driving Standards Side-by-Side Corner Corridor & Calm Contact-Avoidance
      const clearance = inStartLaunch || inDensePack ? Math.max(2.95, policy.sideBySideSpaceM + 0.25) : policy.sideBySideSpaceM + 0.48;
      let sideBySideOverlap = false;
      // On straights (and all through the start) only a genuine overlap may push cars apart; the longer
      // corner range fades in with corner weight so nose-to-tail cars never shove each other sideways.
      const cornerRangeM = b.mistakeTimer > 0 ? 7.5 : inDensePack ? 11.4 : 10.4;
      const sideRangeM = inStartLaunch && b.launchCornerSec === 0
        ? SIDE_OVERLAP_M
        : lerp(SIDE_OVERLAP_M, cornerRangeM, (cornerW - 0.16) / 0.24);
      let rivalSeen = false;
      for (let k = 0; k < nearbyCount; k++) {
        const dm = nearbyDm[k];
        if (dm <= -sideRangeM || dm >= sideRangeM) continue;
        const j = nearbyIdx[k];
        const dLat = selfLane - frameLane[j];
        if (Math.abs(dLat) < clearance) {
          const absDm = dm < 0 ? -dm : dm;
          if (absDm < 6.5) sideBySideOverlap = true;
          const longFade = clamp(1 - absDm / sideRangeM, 0, 1);
          const latWeight = clamp((clearance - Math.abs(dLat)) / clearance, 0, 1);
          let pushSign = dLat === 0 ? (i < j ? -1 : 1) : Math.sign(dLat);
          if (j === b.sideRival) {
            // Hysteresis: keep the chosen side until the lanes have clearly crossed
            if (Math.abs(dLat) < 0.9) pushSign = b.sideSign;
            else b.sideSign = pushSign;
            rivalSeen = true;
          } else if (b.sideRival < 0) {
            b.sideRival = j;
            b.sideSign = pushSign;
            rivalSeen = true;
          }
          const respect = 0.85 + 0.2 * (1 - driverEgo * 0.5) + calmDiscipline * 0.2;
          // Damped lateral push in deep corners to prevent side-by-side hairpin jitter
          const cornerDamp = cornerW > 0.55 ? 0.78 : 1.0;
          target += pushSign * latWeight * longFade * (inStartLaunch ? 1.2 : 2.2) * respect * cornerDamp;
          lateralRate = Math.max(lateralRate, inStartLaunch ? 2.4 : 4.2);
          if (cornerW > 0.42 && absDm < 7.4) {
            // FIA "Ahead at the Apex" corner discipline: trailing outside car yields smoothly to hold clean exit!
            const onOutside = upcomingInside !== 0 && dLat * upcomingInside < 0;
            if (dm > 0.8 && onOutside) {
              speedFactor *= policy.outsideYieldApexTrim;
            } else {
              speedFactor *= inDensePack ? 0.968 : 0.982;
            }
          }
          b.sectorClean = false;
        }
      }
      if (!rivalSeen) b.sideRival = -1;
      // Smooth corner-exit traction unwind when clear of overlap
      if (inExit && !sideBySideOverlap && b.mode !== 'MISTAKE' && b.mode !== 'ATTACK') {
        target = lerp(target, baseLine, policy.cornerExitTrackOut * 0.55 * (1 - funnelHold));
      }

      // ---- 8. Predictive Corridor Braking & Smooth Pull-Out (Zero 22-Car Pack Pileups)
      if (blockIdx >= 0) {
        const blocker = frames[blockIdx];
        const vMs = f.speedKmh / 3.6;
        const packGapBoost = inDensePack ? 1.24 : 1.0;
        // Extra calm safety margin only into corners / braking zones; on straights drivers still close
        // up to slipstream distance (real F1 towing) before pulling out to attack.
        const followGapScale = inBraking || cornerW > 0.16 ? policy.followGapM : 1.0;
        const safeGap = launchRun
          ? Math.max(7, vMs * 0.12)
          : Math.max(inStartLaunch ? 9.2 : isWet ? 12.2 : 10.4, vMs * (isWet ? 0.32 : 0.25)) * packGapBoost * followGapScale;
        const relV = Math.max(0, (f.speedKmh - blocker.speedKmh) / 3.6);
        const stopDist = (relV * relV) / 44;
        const baseTrigger = Math.max(safeGap, stopDist + (inDensePack ? 9.5 : 7.8));
        const triggerDist =
          raceFlag === 'SC' || raceFlag === 'SC_IN' ? Math.max(18, baseTrigger) : baseTrigger;

        if (blockDist < Math.max(triggerDist, 26)) {
          if (!noOvertake && !yieldingForSwap && b.mistakeTimer <= 0 && !inStartLaunch && cornerW < (inDensePack ? 0.48 : 0.68)) {
            const onStraight = cornerW < 0.22 && !inBraking;
            // Stepping out needs a reason: a real run on the car ahead on a straight, a committed attack, or
            // a crippled car. Just following through corners stays in line (no slalom behind the gearbox).
            const crippled = blocker.speedKmh < track.getTargetSpeedKmh(blocker.t) * 0.72 && f.speedKmh > blocker.speedKmh + 8;
            const wantsOut =
              crippled ||
              (onStraight
                ? b.pullOutTimer <= 0 && b.pullOutCooldown <= 0 && f.speedKmh > blocker.speedKmh + 1.5 && blockDist < 22
                : b.mode === 'ATTACK');
            if (b.passSide === 0 && wantsOut) {
              const openLane = pickOpenPassingLane(
                i,
                blocker.lane,
                b.attackSide !== 0 ? b.attackSide : upcomingInside,
                maxTrackLane - 0.2,
                frames,
              );
              if (openLane !== null) {
                b.passSide = Math.sign(openLane - blocker.lane) || 1;
                b.passLockTimer = 1.45;
                if (onStraight) {
                  b.pullOutLane = openLane;
                  b.pullOutTimer = 2.4;
                }
              }
            }
            if (b.passSide !== 0 && b.pullOutTimer <= 0) {
              const maxSafe = maxTrackLane - 0.15;
              const passLane = clamp(
                blocker.lane + b.passSide * (policy.sideBySideSpaceM + 0.35),
                -maxSafe,
                maxSafe,
              );
              if (isLaneClear(i, passLane, frames, 12.5, policy.sideBySideSpaceM - 0.1)) {
                target = lerp(target, passLane, 0.8);
                lateralRate = Math.max(lateralRate, 4.7);
              }
            }
          }

          if (blockDist < triggerDist && Math.abs(blocker.lane - f.lane) < 2.45) {
            if (b.misjudgeTarget !== blockIdx) {
              b.misjudgeTarget = blockIdx;
              b.misjudge =
                !noOvertake &&
                !isTimedSession &&
                launchElapsedSec >= 13.0 &&
                b.mode === 'ATTACK' &&
                cornerW > 0.62 &&
                b.warnings < 2 &&
                (f.tyreLife <= 38 || redMistBoost > 0.15 || cornerW > 0.76) &&
                b.incidentGrace <= 0 &&
                b.rng() < 0.00022 * (0.6 + driverEgo * 0.6 + redMistBoost) * (1.15 - p.consistency);
              if (b.misjudge) b.incidentGrace = 140;
            }
            if (!b.misjudge) {
              // Anticipate blocker's upcoming braking-zone speed & brake firmly below 7.5m to prevent 22-car hairpin pileups
              const blockerRefKmh = Math.min(blocker.speedKmh, track.getTargetSpeedKmh(blocker.t) * 1.0);
              const ratio = clamp((blockDist - 5.6) / Math.max(4.5, triggerDist - 5.6), 0, 1);
              const closeScale = launchRun ? 0.94 + 0.06 * ratio : blockDist < 6.4 ? 0.42 + 0.45 * clamp((blockDist - 5.2) / 1.2, 0, 1) : 0.72 + 0.28 * ratio;
              const maxEff = Math.max(0, blockerRefKmh * closeScale);
              speedFactor = Math.min(speedFactor, maxEff / Math.max(1, f.baseKmh));
            }
          }
        } else if (blockDist > triggerDist + 8) {
          b.misjudgeTarget = -1;
        }
      }

      // Pull-out hold: one clean lateral move on the straight, then a dead-straight run to the brakes.
      // If the move does not stick, tuck back in once and wait before trying again (no in-out-in-out).
      if (b.pullOutCooldown > 0) b.pullOutCooldown -= simDt;
      if (b.pullOutTimer > 0) {
        b.pullOutTimer -= simDt;
        const holdable =
          !noOvertake && !yieldingForSwap && !blueFlag && b.mistakeTimer <= 0 && b.mode !== 'DEFEND' &&
          !inBraking && cornerW < 0.3 && b.attackPlan !== 'SWITCHBACK';
        if (!holdable) b.pullOutTimer = 0;
        else {
          // Re-clamped every tick: the road may narrow while the lane is being held
          target = clamp(b.pullOutLane, -maxTrackLane + 0.75, maxTrackLane - 0.75);
          lateralRate = 4.4;
        }
        if (b.pullOutTimer <= 0) b.pullOutCooldown = 4.5;
      }

      // ---- 8b. Braking-Zone Cone Safety: never carry excess closing speed into ANY car ahead in
      // your path (not just the single nearest blocker). Real drivers only commit to a gap they can
      // stop behind — this eliminates the classic heavy-braking T1/T8 contact chains in a 22-car pack.
      if (!noOvertake && !yieldingForSwap && b.mistakeTimer <= 0 && launchElapsedSec >= 1.2) {
        let capSpeed = Infinity;
        // On a straight a slipstream tow can close fast, but into a braking zone the allowed closing
        // rate must collapse so the car can always stop behind the car ahead (no T1/turn-in pileups).
        const approachBraking =
          inBraking ||
          cornerW > 0.34 ||
          track.getTargetSpeedKmh(f.t + d135) < adaptive.vNow * 0.88;
        const maxClose = approachBraking ? 55 : 165;
        const startQueue = launchElapsedSec < START_QUEUE_SEC;
        const queueing = (startQueue && !launchRun) || (approachBraking && !isTimedSession);
        const queueGapM = startQueue ? 6.4 : 5.4;
        const coneRange = queueing ? 45 : inDensePack ? 26 : 20;
        for (let k = 0; k < nearbyCount; k++) {
          const dm = nearbyDm[k];
          if (dm <= 2.2 || dm > coneRange) continue;
          const j = nearbyIdx[k];
          if (frameDnf[j] === 1) continue;
          const jLane = frameLane[j];
          const latNow = Math.abs(jLane - selfLane);
          const latTgt = Math.abs(jLane - target);
          if (latNow > 2.7 && latTgt > 2.7) continue;
          // Allowed closing speed shrinks linearly to zero as the gap approaches a safe 5 m buffer.
          const allowedClosingKmh = clamp((dm - 5.0) * 5.2, -34, maxClose);
          let cap = frameSpeed[j] + allowedClosingKmh;
          if (queueing || (launchRun && frameSpeed[j] < f.speedKmh - 5)) {
            // Braking concertina: always able to stop behind a braking car (Gipps safe speed), so a
            // column keeps its order instead of being squeezed out sideways or rammed from behind.
            const vl = frameSpeed[j] / 3.6;
            const brakeLag = QUEUE_BRAKE * 0.22;
            const vSafe =
              Math.sqrt(brakeLag * brakeLag + vl * vl + 2 * QUEUE_BRAKE * Math.max(0, dm - queueGapM)) - brakeLag;
            if (vSafe * 3.6 < cap) cap = vSafe * 3.6;
          }
          if (cap < capSpeed) capSpeed = cap;
        }
        if (capSpeed < f.baseKmh) {
          speedFactor = Math.min(speedFactor, Math.max(0.16, capSpeed / Math.max(1, f.baseKmh)));
        }
      }

      // ---- 9. Calm Nose-to-Tail Conflict Yield & FIA "Leave a Car's Width" Space Rule
      // Real F1 instinct: if a rival sits directly ahead of our nose into a corner with no clear gap,
      // lift smoothly and slot behind instead of forcing chaotic contact!
      const yieldDmMax = launchRun ? 7.0 : inDensePack ? 11.5 : 9.0;
      const minGapSide = policy.sideBySideSpaceM + 0.06;
      const sideHoldM = inStartLaunch && b.launchCornerSec === 0 ? SIDE_OVERLAP_M : lerp(SIDE_OVERLAP_M, 7.0, (cornerW - 0.16) / 0.24);
      for (let k = 0; k < nearbyCount; k++) {
        const dm = nearbyDm[k];
        if (dm <= -7.0 || dm >= yieldDmMax) continue;
        const j = nearbyIdx[k];
        if (frameDnf[j] === 1) continue;
        const jLane = frameLane[j];
        if (dm > 2.2 && dm < yieldDmMax) {
          const curLatGap = Math.abs(jLane - selfLane);
          const tgtLatGap = Math.abs(jLane - target);
          if (curLatGap < 2.1 || (tgtLatGap < 1.85 && !launchRun && (inDensePack || cornerW > 0.32))) {
            const yieldRatio = launchRun ? 0.94 : dm < 6.0 ? 0.62 : dm < 8.0 ? 0.86 : 0.95;
            const maxSafeSpd = Math.max(0, frameSpeed[j] * yieldRatio);
            speedFactor = Math.min(speedFactor, maxSafeSpd / Math.max(1, f.baseKmh));
          }
        }
        // First corners after the start: cars in neighbouring lanes keep them until one is clearly ahead (no merging across a nose)
        const holdM = launchElapsedSec < START_QUEUE_SEC && !launchRun && Math.abs(jLane - selfLane) > 1.9 ? 11 : sideHoldM;
        if (dm > -holdM && dm < holdM) {
          const rivalOnRight = j === b.sideRival && Math.abs(jLane - selfLane) < 0.9 ? b.sideSign < 0 : jLane > selfLane;
          if (rivalOnRight) target = Math.min(target, jLane - minGapSide);
          else target = Math.max(target, jLane + minGapSide);
        }
      }
      if (inLaunchCorridor) {
        // Nothing may bend the launch: straight down the own column, except one smooth single-direction
        // dodge around a stalled car less than 10 m ahead.
        if (b.launchDodgeSide === 0 && launchElapsedSec > 0.9) {
          for (let k = 0; k < nearbyCount; k++) {
            const j = nearbyIdx[k];
            const stalled = frameDnf[j] === 1 || (frameSpeed[j] < 25 && f.speedKmh > frameSpeed[j] + 20);
            if (stalled && nearbyDm[k] > 0 && nearbyDm[k] < 10 && Math.abs(frameLane[j] - selfLane) < 2.2) {
              b.launchDodgeSide = b.launchAnchorLane >= 0 ? -1 : 1; // towards the middle of the road
              break;
            }
          }
        }
        target =
          b.launchDodgeSide === 0
            ? b.launchAnchorLane
            : b.launchAnchorLane + b.launchDodgeSide * (policy.sideBySideSpaceM - 0.2);
        lateralRate = b.launchDodgeSide === 0 ? 1.3 : 3.2;
        if (b.launchDodgeSide !== 0) b.launchCommitLane = target;
      }
      if (b.mistakeTimer <= 0 && Math.abs(target) > maxTrackLane - 0.1) {
        target = clamp(target, -maxTrackLane, maxTrackLane);
        speedFactor *= 0.95;
      }

      // ---- 10. Regulation Flag Speed Limits
      if (raceFlag === 'RED_RETURN') {
        speedFactor = Math.min(speedFactor, 0.44);
      } else if (raceFlag === 'SC' || raceFlag === 'SC_IN') {
        speedFactor = Math.min(speedFactor, 0.66);
      } else if (raceFlag === 'VSC' || raceFlag === 'VSC_ENDING') {
        speedFactor = Math.min(speedFactor, ruleset.flags.vscSpeedCap);
      } else if (raceFlag === 'YELLOW') {
        speedFactor = Math.min(speedFactor, ruleset.flags.yellowSpeedCap);
      }

      // ---- 11. Track Limits & Run-Off Detection
      const absLane = Math.abs(selfLane);
      const limitHalfW = halfW;
      b.offTrack = !noOvertake && absLane > limitHalfW + ruleset.penalties.offTrackMarginM;
      if (!noOvertake && absLane > limitHalfW + track.kerbWidth) {
        speedFactor *= ruleset.penalties.runOffSpeedFactor;
      }
      if (b.offTrack && b.limitArmed) {
        b.limitArmed = false;
        let forcedOff = false;
        let evasive = false;
        for (let k = 0; k < nearbyCount; k++) {
          const dm = nearbyDm[k];
          const j = nearbyIdx[k];
          const jDnf = frameDnf[j] === 1;
          if (!jDnf && Math.abs(dm) < 14.0 && Math.abs(frameLane[j] - selfLane) < 5.2) {
            forcedOff = true;
          }
          if ((jDnf || frameSpeed[j] < 75) && dm > -2 && dm < 28) {
            evasive = true;
          }
        }
        cb.onTrackLimit?.(i, forcedOff, evasive);
      }
      if (absLane < limitHalfW - 0.5) b.limitArmed = true;

      const laneBound = b.mistakeTimer > 0 ? Math.min(7.5, halfW + 1.0) : maxTrackLane;
      const clampedTarget = clamp(target, -laneBound, laneBound);
      if (!b.smoothInit) {
        b.smoothTarget = selfLane;
        b.smoothInit = true;
      }
      // Smooth per-brain steering intent filter (silkier in corners so cars carve arcs instead of twitching!)
      const intentAlpha =
        hazardDist < 45 || b.mistakeTimer > 0
          ? expIntent115
          : inBraking && cornerW > 0.4
            ? expIntent62
            : cornerW > 0.45
              ? expIntent66
              : expIntent72;
      b.smoothTarget = lerp(b.smoothTarget, clampedTarget, intentAlpha);
      out[i].targetLane = clamp(b.smoothTarget, -laneBound, laneBound);
      // Progressively ramped pedal: decisive braking/lift-off when the target drops sharply, but
      // smooth throttle squeeze on corner exit & re-apply so the car never steps/jerks under power.
      let sfFloor = 0.15;
      out[i].wheelspin = 0;
      if (inStartLaunch && b.launchCornerSec === 0) {
        // Clutch start at real F1 pace, a little different per driver, tyre and attempt, evening out as the
        // car hooks up. Expressed as a one-tick speed ceiling, so it scales with any simDt.
        const feel = f.adaptability ?? p.consistency;
        const spinning = launchElapsedSec < b.launchSpinSec;
        const quality = b.launchSpinSec > 0 ? lerp(b.launchQuality, 0.97, (launchElapsedSec - b.launchSpinSec) / 0.6) : b.launchQuality;
        const bite = clamp(
          quality + 0.05 * (p.consistency - 0.85) + 0.05 * (feel - 0.75) + launchBiteOf(f.tyre) + (isWet ? -0.2 : 0),
          0.45,
          1.15,
        );
        if (spinning) out[i].wheelspin = 1;
        const hookUp = lerp(bite, 1, (f.speedKmh - 110) / 90);
        const biteCap = (f.speedKmh + launchAccelKmhS(f.speedKmh) * hookUp * simDt) / Math.max(1, f.baseKmh);        if (biteCap < speedFactor) {
          speedFactor = biteCap;
          b.smoothSpeed = biteCap;
        }
        sfFloor = 0;
      }
      const sfTarget = clamp(speedFactor, sfFloor, 1.045);
      const sfDelta = sfTarget - b.smoothSpeed;
      if (sfDelta < -0.04) {
        b.smoothSpeed += sfDelta * Math.min(1, simDt * 16);
      } else {
        b.smoothSpeed += sfDelta * expThrottle;
      }
      out[i].speedFactor = clamp(b.smoothSpeed, sfFloor, 1.045);
      out[i].lateralRate = lateralRate;
    }
  };

  return {
    step,
    getStatus(car: number): AIStatus {
      const b = brains[car];
      return {
        mode: b.mode,
        attackPlan: b.attackPlan,
        warnings: b.warnings,
        penaltySeconds: b.penaltySeconds,
        linesFound: b.linesFound,
        offTrack: b.offTrack,
      };
    },
    setWarnings(car: number, warnings: number) {
      if (brains[car]) brains[car].warnings = warnings;
    },
  };
}
