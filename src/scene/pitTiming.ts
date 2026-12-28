import type { PitLaneInfo } from './bahrainTrack';

// ---- Wrap-safe pit-lane timing helpers (pit zones may cross the t = 0/1 lap seam)
export type PitLaneTiming = Pick<PitLaneInfo, 'entryT' | 'wallStartT' | 'wallEndT' | 'exitT'> & {
  samplePitFrame?: PitLaneInfo['samplePitFrame'];
  redQueueAnchorT?: number;
  scParkT?: number;
};

export type PitSpeedZone = PitLaneTiming &
  Pick<PitLaneInfo, 'speedLimitStartT' | 'speedLimitEndT' | 'workLaneStartT' | 'workLaneEndT' | 'approachSpeedKmh' | 'exitBendT' | 'exitBendEndT' | 'exitBendSpeedKmh'>;

/** Normalises any lap-time fraction into [0, 1). */
export const wrapPitT = (t: number): number => ((t % 1) + 1) % 1;

/** Cyclic forward distance along the lap from `fromT` to `toT`, in [0, 1). */
export const pitFwdT = (fromT: number, toT: number): number => wrapPitT(toT - fromT);

/** True when `t` lies inside the cyclic arc [fromT, toT) walking forward along the lap. */
export const inPitArc = (fromT: number, toT: number, t: number): boolean =>
  pitFwdT(fromT, t) < pitFwdT(fromT, toT);

/** True while a pit-funnel car has not yet crossed the pit wall start (half-lap behind wallStartT). */
export const isBeforePitWall = (lane: PitLaneTiming, t: number): boolean =>
  pitFwdT(lane.wallStartT, t) > 0.5;

/** True once a pit-exit car has crossed the pit wall end (+2 m lap-fraction margin). */
export const isPastPitWall = (lane: PitLaneTiming, t: number): boolean =>
  pitFwdT(lane.wallEndT + 0.002, t) < 0.5;

// ---- Pit speed profile (shared by raceScene.ts and the headless pit checks; zero allocation)
const PIT_LINE_BRAKE_MS2 = 28; // ~77 m from 250 km/h; keeps margin under the 40 m/s2 pit-entry brake limit
const PIT_BOX_BRAKE_MS2 = 14.5;
const PIT_LINE_MARGIN_M = 2.5; // already at the limit just before the line, also at coarse time steps
export const PIT_BOX_BRAKE_KMH_S = 165;
/** A double-stacked car released this close (m) to the box steers straight in, not back via the fast lane. */
export const PIT_QUEUE_DIRECT_M = 9;
export const PIT_TURN_TRACK_RATE = 13.5;
export const PIT_TURN_LAT_RATE = 9.0;
// Critically damped lateral loop for the short box turn: the on-track gains settle too slowly for ~1.5 s
export const PIT_TURN_LAT_K = 60;
export const PIT_TURN_LAT_C = 15.5;
export const PIT_TURN_LAT_ACC = 30;
export const PIT_TURN_LAT_JERK = 300;

/** Max speed (km/h) at `t`: the limit between the FIA lines, a braking ramp before them, uncapped after (except optional exit bends). */
export const pitSpeedCapKmh = (lane: PitSpeedZone, t: number, lengthM: number, limitKmh: number): number => {
  const startT = lane.speedLimitStartT ?? lane.entryT;
  const endT = lane.speedLimitEndT ?? lane.exitT;
  if (inPitArc(startT, endT, t)) return limitKmh;
  const bendEndT = lane.exitBendEndT ?? lane.exitT;
  if (lane.exitBendT !== undefined && lane.exitBendSpeedKmh !== undefined && inPitArc(endT, bendEndT, t)) {
    const bendMs = lane.exitBendSpeedKmh / 3.6;
    const bendM = inPitArc(lane.exitBendT, bendEndT, t) ? 0 : pitFwdT(t, lane.exitBendT) * lengthM;
    return Math.sqrt(bendMs * bendMs + 2 * 22 * bendM) * 3.6;
  }
  let firstT = startT;
  if (lane.workLaneStartT !== undefined && lane.workLaneEndT !== undefined) {
    if (inPitArc(lane.workLaneStartT, lane.workLaneEndT, t)) return limitKmh;
    if (pitFwdT(lane.workLaneStartT, startT) < 0.5) firstT = lane.workLaneStartT;
  }
  const ahead = pitFwdT(t, firstT);
  if (ahead > 0.5) return Infinity;
  const limitMs = limitKmh / 3.6;
  const brakeM = Math.max(0, ahead * lengthM - PIT_LINE_MARGIN_M);
  const lineCap = Math.sqrt(limitMs * limitMs + 2 * PIT_LINE_BRAKE_MS2 * brakeM) * 3.6;
  // Baku's entry narrows and changes direction before the official 80 km/h line.
  // Brake to the wall, then follow the slower of the chicane and limiter envelopes.
  if (lane.approachSpeedKmh === undefined) return lineCap;
  const wallM = Math.max(0, (ahead - pitFwdT(lane.wallStartT, firstT)) * lengthM);
  const approachMs = lane.approachSpeedKmh / 3.6;
  return Math.min(lineCap, Math.sqrt(approachMs * approachMs + 2 * 22 * wallM) * 3.6);
};

/** Constant-deceleration approach speed (km/h) at `distM` metres before the pit box. */
export const pitBoxSpeedKmh = (distM: number): number =>
  Math.max(7, Math.sqrt(2 * PIT_BOX_BRAKE_MS2 * Math.max(0, distM)) * 3.6);

/** Length (m) of the fast-lane <-> box turn, scaled to the lateral gap. */
export const pitTurnWindowM = (fastLat: number, boxLat: number): number =>
  Math.min(25, Math.max(15, Math.abs(boxLat - fastLat) * 2.6));

// Entry windows stay anchored on the pit-lane entry line (not on the wall) and close early
// enough that an ENTRY car still has runway to brake to the pit limit and merge onto the
// fast lane before the pit wall begins.
const PIT_ENTRY_OPEN_LEAD = 0.006; // opens 0.006 lap before entryT
const PIT_ENTRY_MIN_TAIL = 0.008; // always stays open at least 0.008 lap past entryT
const PIT_ENTRY_MERGE_MARGIN = 0.02; // closes this far before wallStartT when the taper allows
const PIT_RED_OPEN_LEAD = 0.008; // red-flag funnel opens 0.008 lap before entryT
const PIT_RED_MIN_TAIL = 0.006; // ...and stays open at least 0.006 lap past entryT
const PIT_RED_WALL_MARGIN = 0.012; // ...closing this far before wallStartT when the taper allows

/** Cyclic forward tail (from entryT) covered by the normal pit-entry window. */
const pitEntryTailT = (lane: PitLaneTiming): number =>
  Math.max(PIT_ENTRY_MIN_TAIL, pitFwdT(lane.entryT, lane.wallStartT) - PIT_ENTRY_MERGE_MARGIN);

/** Exclusive end of the normal pit-entry window (lap fraction). */
export const pitEntryWindowEndT = (lane: PitLaneTiming): number =>
  wrapPitT(lane.entryT + pitEntryTailT(lane));

/** Normal pit-entry funnel: wraps around the entry line and always gives merge runway before the wall. */
export const inPitEntryFunnel = (lane: PitLaneTiming, t: number): boolean =>
  inPitArc(lane.entryT - PIT_ENTRY_OPEN_LEAD, pitEntryWindowEndT(lane), t);

/**
 * Standard-layout normal pit-entry trigger: lane-taper window anchored on `laneStartT` (V4-01,
 * lets the car follow the real asphalt taper) OR the entry-line funnel (so a request made on the
 * taper approach still catches the entry line on the SAME lap instead of missing a full lap).
 */
export const inStandardPitEntryWindow = (
  lane: PitLaneTiming & { laneStartT?: number },
  t: number,
): boolean => {
  const laneStartT = lane.laneStartT ?? lane.entryT;
  return (
    pitFwdT(t, laneStartT) <= 0.012 ||
    pitFwdT(laneStartT, t) <= 0.003 ||
    inPitEntryFunnel(lane, t)
  );
};

/** Red-flag pit-return funnel: opens slightly earlier and stays open through the taper (kept clear of the wall). */
export const inRedPitFunnel = (lane: PitLaneTiming, t: number): boolean => {
  const tail = Math.max(PIT_RED_MIN_TAIL, pitFwdT(lane.entryT, lane.wallStartT) - PIT_RED_WALL_MARGIN);
  return inPitArc(lane.entryT - PIT_RED_OPEN_LEAD, wrapPitT(lane.entryT + tail), t);
};

/** Standard-layout red-flag pit-return trigger: lane-taper window OR the red entry-line funnel. */
export const inStandardRedPitFunnel = (
  lane: PitLaneTiming & { laneStartT?: number },
  t: number,
): boolean => {
  const laneStartT = lane.laneStartT ?? lane.entryT;
  return (
    pitFwdT(t, laneStartT) <= 0.012 ||
    pitFwdT(laneStartT, t) <= 0.003 ||
    inRedPitFunnel(lane, t)
  );
};

/** Parked Safety Car slot: the circuit's own `scParkT`, else just inside the pit lane before the pit wall ends. */
export const pitScParkT = (lane: PitLaneTiming): number =>
  lane.scParkT ?? wrapPitT(lane.wallEndT - 0.002);

/** Red-flag queue anchor (slot 0) for cars snapped straight into the pit lane. */
export const pitRedSnapAnchorT = (lane: PitLaneTiming): number =>
  lane.redQueueAnchorT ?? (lane.samplePitFrame ? 0.084 : wrapPitT(lane.wallEndT - 0.004));

/** 22 cars x 6.8 m plus braking room: from here on a red-flag car drives to its queue slot. */
const RED_QUEUE_REACH_M = 22 * 6.8 + 60;

/** True when a red-flag car should head for its queue slot although it is still before the pit wall. */
export const inRedQueueApproach = (lane: PitLaneTiming, t: number, lengthM: number): boolean =>
  lane.redQueueAnchorT !== undefined && pitFwdT(t, lane.redQueueAnchorT) * lengthM <= RED_QUEUE_REACH_M;

/** Red-flag drive-in stop anchor (slot 0) for cars that enter the pit lane under RED_RETURN. */
export const pitRedStopAnchorT = (lane: PitLaneTiming): number =>
  lane.redQueueAnchorT ?? (lane.samplePitFrame ? 0.05 : wrapPitT(lane.wallEndT - 0.004));

/** Red-flag teleport anchor (slot 0) for cars caught in BOX/EXIT when the red flag waves. */
export const pitRedTeleportAnchorT = (lane: PitLaneTiming): number =>
  lane.redQueueAnchorT ?? (lane.samplePitFrame ? 0.082 : wrapPitT(lane.wallEndT - 0.006));

/** Side of the track the pit lane is on: +1 right, -1 left (Jeddah, Montreal). */
export function pitTrackSide(info: Pick<PitLaneInfo, 'fastLaneOffset'>): 1 | -1 {
  return info.fastLaneOffset < 0 ? -1 : 1;
}

/** A double-stacked car waits this far (m) behind its own box centre: one car length plus ~1.2 m. */
export const PIT_QUEUE_WAIT_M = 6.4;
const PIT_QUEUE_MIN_OUT_M = 3.3; // narrow pit roads (Monaco): wait a little further out, clear of the fast lane

/** Lateral distance (m) from the fast lane to the waiting line of a double-stacked car. */
export const pitQueueOutM = (gapM: number): number => Math.max(gapM, PIT_QUEUE_MIN_OUT_M);

/**
 * 0..1 share of `pitQueueOutM` at `distM` before the own box. The car leaves the fast lane late, so it clears a
 * car standing in the box behind (15.6 m or more away), and is off the fast lane by the waiting point.
 */
export const pitQueueBlend = (distM: number, gapM: number, turnM: number, boxStepM = 15.6): number => {
  // With more room to the box behind, the car can turn out earlier and ends up right on the box line
  const early = Math.min(6, Math.max(0, boxStepM - 15.6));
  const k = gapM >= 4 ? (turnM + 2 + early - distM) / turnM : (11.5 - distM) / 5;
  const c = k < 0 ? 0 : k > 1 ? 1 : k;
  return c * c * (3 - 2 * c);
};

/** Distance (m) from the box behind to the box at `boxT`: the smallest forward step to it from any other box. */
export const pitBoxStepBehindM = (boxes: Record<string, number>, boxT: number, lengthM: number): number => {
  let best = 1;
  for (const team in boxes) {
    const d = pitFwdT(boxes[team], boxT);
    if (d > 1e-6 && d < best) best = d;
  }
  return best * lengthM;
};

/** Highest speed (km/h) of a double-stacked car `distM` before its own box: brakes to the waiting point, no crawl. */
export const pitQueueSpeedKmh = (distM: number, limitKmh: number): number => {
  const left = distM - PIT_QUEUE_WAIT_M;
  return left > 0.1 ? Math.min(limitKmh, Math.max(4, Math.sqrt(2 * 4 * left) * 3.6)) : 0;
};

/** After this long (s) in the box a finished car accepts a smaller gap, later any gap that is long enough for it. */
const PIT_HOLD_MAX_SEC = 3;
const PIT_HOLD_LAST_SEC = 10;
/** Re-check interval (s) of that hold. */
export const PIT_HOLD_STEP_SEC = 0.08;

/** True when a pit-lane car `gapM` ahead (negative = behind) at `speedKmh` still forbids a release after `heldSec`. */
export const pitReleaseUnsafe = (gapM: number, speedKmh: number, heldSec: number): boolean =>
  gapM < 7 &&
  gapM >
    -(heldSec < PIT_HOLD_MAX_SEC
      ? 8 + Math.max(0, speedKmh) * 0.33
      : heldSec < PIT_HOLD_LAST_SEC
        ? 8 + Math.max(0, speedKmh) * 0.15
        : 9 + Math.max(0, speedKmh) * 0.12);

/**
 * Pit-lane follow rule: a car must slow for the car ahead although their lanes still differ, when that car is just
 * pulling out of its box onto the fast lane, or when the car itself pulls out behind one that is turning in.
 */
export const pitPathsCross = (
  phase: string,
  offFastM: number,
  pastBoxM: number,
  aheadPhase: string,
  aheadPastBoxM: number,
  turnM: number,
): boolean =>
  (aheadPhase === 'EXIT' && offFastM < 2 && aheadPastBoxM < turnM) ||
  (phase === 'EXIT' && aheadPhase !== 'BOX' && pastBoxM < turnM);

/** A teammate this close (m) to the box already counts as occupying it for the car behind. */
export const PIT_MATE_AHEAD_M = 60;

/** Pit-lane car following looks this far (m) ahead. */
export const PIT_FOLLOW_RANGE_M = 45;
const PIT_FOLLOW_BRAKE_MS2 = 6;
const PIT_FOLLOW_ENTRY_BRAKE_MS2 = 20;

/** Highest speed (km/h) behind a pit-lane car `gapM` ahead on the same line doing `aheadKmh` (Infinity = free). */
export const pitFollowSpeedKmh = (gapM: number, aheadKmh: number, pitLimitKmh: number): number => {
  if (gapM <= 0) return Infinity;
  if (gapM < 14) return aheadKmh * Math.min(1, Math.max(0, (gapM - 6.8) / 7.2));
  if (gapM > PIT_FOLLOW_RANGE_M) return Infinity;
  const v = aheadKmh / 3.6;
  const inLane = Math.sqrt(v * v + 2 * PIT_FOLLOW_BRAKE_MS2 * (gapM - 14)) * 3.6;
  // Still braking from track speed towards the limit line: harder braking is available there
  return inLane <= pitLimitKmh
    ? inLane
    : Math.max(pitLimitKmh, Math.sqrt(v * v + 2 * PIT_FOLLOW_ENTRY_BRAKE_MS2 * (gapM - 14)) * 3.6);
};

/**
 * Least speed (km/h) of a car pulling out behind one standing off the fast lane: it must keep rolling to finish its
 * turn, as long as its exit curve is clear of that car by the time the two overlap lengthways.
 * `gapM` = distance ahead (centre to centre), both offsets are distances from the fast lane, `pastBoxM` = distance
 * already driven from the own box, `laneGapM` = fast lane to box lane, `windowM` = length of the exit curve.
 */
export const pitPullOutKmh = (
  gapM: number,
  offFastM: number,
  aheadOffFastM: number,
  pastBoxM: number,
  laneGapM: number,
  windowM: number,
): number => {
  if (aheadOffFastM < 2.35 || gapM < 5.4) return aheadOffFastM >= offFastM + 2.45 ? PIT_TIGHT_EXIT_KMH : 0;
  const k = Math.min(1, (pastBoxM + gapM - 5.4) / windowM);
  const offThere = Math.min(offFastM, laneGapM * (1 - k * k * (3 - 2 * k)) + 0.7); // 0.7 m: the car lags behind its curve
  return aheadOffFastM - offThere >= 2.45 ? PIT_TIGHT_EXIT_KMH : 0;
};
/**
 * True while a double-stacked car of a team ahead leaves no room to swing out of the box: the finished car then stays
 * in its box, where it blocks nobody, instead of stopping half way out on the fast lane.
 * `gapM` = distance ahead now, `boxStepM` = distance between the two boxes, `laneGapM` = fast lane to box lane.
 */
export const pitExitBlocked = (gapM: number, boxStepM: number, laneGapM: number, turnM: number): boolean =>
  gapM > 0.5 &&
  gapM < 24 &&
  pitPullOutKmh(
    Math.max(gapM, boxStepM - PIT_QUEUE_WAIT_M - 0.15),
    laneGapM,
    pitQueueOutM(laneGapM) * pitQueueBlend(PIT_QUEUE_WAIT_M, laneGapM, turnM, boxStepM),
    0,
    laneGapM,
    pitTightWindowM(laneGapM, turnM),
  ) === 0;

/** Pit roads this narrow (m, fast lane to box; Monaco) need a sharp, slow exit past a car in the next box. */
export const PIT_TIGHT_GAP_M = 4;
const PIT_TIGHT_EXIT_WINDOW_M = 7.5;
/** Length (m) of the sharp exit curve past a car standing close ahead; on wider pit roads 3/4 of the normal one. */
export const pitTightWindowM = (laneGapM: number, turnM: number): number =>
  laneGapM < PIT_TIGHT_GAP_M ? PIT_TIGHT_EXIT_WINDOW_M : turnM * 0.75;
export const PIT_TIGHT_EXIT_KMH = 22;
/** A standing car up to this far (m) ahead of the box is in the way of a normal exit there. */
export const PIT_TIGHT_LOOK_M = 20;
/** The sharp exit is driven at that low speed up to here (m past the box). */
export const PIT_TIGHT_BLOCK_M = 14;
/** A queued car closer than this (m) leaves no room to pull out at all: stay in the box. */
export const PIT_TIGHT_HOLD_M = 11.8;
