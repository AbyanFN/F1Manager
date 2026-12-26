import { cpus, constants as osConstants, setPriority } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { buildAustriaTrackProfile } from '../src/sim/austriaGeometry';
import { buildBahrainTrackProfile } from '../src/sim/bahrainGeometry';
import { buildMelbourneTrackProfile } from '../src/sim/melbourneGeometry';
import { buildMonacoTrackProfile } from '../src/sim/monacoGeometry';
import { buildSilverstoneTrackProfile } from '../src/sim/silverstoneGeometry';
import { buildSpaTrackProfile } from '../src/sim/spaGeometry';
import { SIDE_OVERLAP_M, createRaceAI, type AICarFrame, type AIDecision } from '../src/sim/driverAI';
import { createF1Physics, type CarPhysicsInput } from '../src/sim/f1Physics';
import { getCircuitSurface } from '../src/sim/weather';
import {
  AI_POLICY_BOUNDS,
  DEFAULT_AI_POLICY,
  TRAINED_AI_POLICY,
  type AIPolicyGenome,
} from '../src/sim/aiPolicy';
import type { DriverPersonality, TyreCompound } from '../src/types';

/**
 * Headless multi-circuit racing AI trainer (diagonal CMA-ES).
 *
 * Every candidate AIPolicyGenome drives four circuit archetypes: Bahrain (thermal/balanced), Austria (short
 * high-speed), Monaco (narrow street) and Melbourne + Spa (fast flow). Silverstone is never trained on: it
 * only checks that the result generalises. Each circuit runs:
 *   1. 22-car standing-start pack   2. Heavy rain, 10 cars   3. 1v1 duel vs a strong defender
 *   4. Worn-tyre attacker (must not divebomb)   5. Blue flags: two leaders lapping three backmarkers
 *
 * Fitness = 0.7 * mean + 0.3 * worst circuit, so one track cannot be traded away for another. Scenario seeds
 * change every generation and the winner is picked on seeds that were not used in training.
 *
 * Flags: --eval-only, --finetune (start from the trained policy), --workers=N (default 4), --gens=N, --seed=N
 */

const POLICY_KEYS = Object.keys(AI_POLICY_BOUNDS) as (keyof AIPolicyGenome)[];

interface CircuitDef {
  refLapSec: number;
  build: () => ReturnType<typeof buildBahrainTrackProfile>;
  /** Contact on a street circuit ends in the wall. */
  contactMult: number;
  /** Dry-pack and heavy-rain pace of the default policy, so each circuit is scored against its own par. */
  parDry: number;
  parWet: number;
  /** Points lost when the faster car is still stuck behind after the duel. */
  duelFailPenalty: number;
  /** Pack passes in 1.5 laps beyond which the racing is a free-for-all rather than a grand prix. */
  passCeiling: number;
}
const CIRCUITS: Record<string, CircuitDef> = {
  bahrain: { refLapSec: 97.5, build: buildBahrainTrackProfile, parDry: 0.934, parWet: 0.895, contactMult: 1, duelFailPenalty: 45, passCeiling: 34 },
  austria: { refLapSec: 66.8, build: buildAustriaTrackProfile, parDry: 0.936, parWet: 0.877, contactMult: 1, duelFailPenalty: 45, passCeiling: 34 },
  monaco: { refLapSec: 77, build: buildMonacoTrackProfile, parDry: 0.873, parWet: 0.784, contactMult: 1.6, duelFailPenalty: 8, passCeiling: 12 },
  melbourne: { refLapSec: 79.8, build: buildMelbourneTrackProfile, parDry: 0.891, parWet: 0.842, contactMult: 1, duelFailPenalty: 45, passCeiling: 34 },
  silverstone: { refLapSec: 93.5, build: buildSilverstoneTrackProfile, parDry: 0.95, parWet: 0.87, contactMult: 1, duelFailPenalty: 45, passCeiling: 34 },
  spa: { refLapSec: 110.5, build: buildSpaTrackProfile, parDry: 0.957, parWet: 0.868, contactMult: 1, duelFailPenalty: 45, passCeiling: 34 },
};
const TRAIN_CIRCUITS = ['bahrain', 'austria', 'monaco', 'melbourne', 'spa'];
const HOLDOUT_CIRCUIT = 'silverstone';
const EVAL_SEEDS = [9001, 9002, 9003, 9004, 9005, 9006];

const trackCache = new Map<string, ReturnType<typeof buildBahrainTrackProfile>>();
function getTrack(id: string) {
  let t = trackCache.get(id);
  if (!t) {
    t = CIRCUITS[id].build();
    trackCache.set(id, t);
  }
  return t;
}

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

const p = (
  skill: number,
  consistency: number,
  aggression: number,
  defending: number,
  trackUse: number,
  lineCuriosity: number,
  apexStyle: number,
): DriverPersonality => ({
  skill,
  consistency,
  aggression,
  defending,
  trackUse,
  lineCuriosity,
  apexStyle,
});

const GRID_PERSONALITIES: DriverPersonality[] = [
  p(0.95, 0.94, 0.88, 0.86, 0.96, 0.55, 0.55), // VER
  p(0.91, 0.91, 0.72, 0.78, 0.90, 0.70, 0.25), // NOR
  p(0.93, 0.87, 0.84, 0.82, 0.94, 0.82, 0.70), // LEC
  p(0.90, 0.92, 0.72, 0.82, 0.85, 0.80, 0.45), // HAM
  p(0.87, 0.89, 0.66, 0.75, 0.80, 0.68, -0.05), // PIA
  p(0.79, 0.84, 0.70, 0.70, 0.76, 0.66, 0.10), // BOR
  p(0.86, 0.88, 0.74, 0.74, 0.82, 0.72, -0.15), // RUS
  p(0.82, 0.80, 0.82, 0.72, 0.84, 0.70, 0.20), // ANT
  p(0.82, 0.81, 0.86, 0.72, 0.88, 0.65, -0.20), // TSU
  p(0.79, 0.80, 0.84, 0.76, 0.82, 0.62, -0.10), // LAW
  p(0.86, 0.93, 0.76, 0.95, 0.88, 0.92, 0.50), // ALO
  p(0.72, 0.75, 0.70, 0.64, 0.76, 0.50, -0.30), // STR
  p(0.84, 0.88, 0.68, 0.82, 0.78, 0.78, 0.10), // SAI
  p(0.81, 0.86, 0.66, 0.78, 0.76, 0.74, 0.05), // ALB
  p(0.80, 0.84, 0.74, 0.75, 0.78, 0.70, -0.15), // GAS
  p(0.73, 0.78, 0.72, 0.66, 0.72, 0.60, -0.20), // DOO
  p(0.79, 0.84, 0.78, 0.84, 0.76, 0.68, 0.00), // OCO
  p(0.77, 0.79, 0.80, 0.68, 0.78, 0.64, 0.15), // BEA
  p(0.81, 0.87, 0.68, 0.78, 0.80, 0.76, 0.25), // HUL
  p(0.78, 0.89, 0.58, 0.72, 0.76, 0.72, 0.10), // BOT
  p(0.80, 0.84, 0.70, 0.86, 0.78, 0.78, 0.30), // PER
  p(0.75, 0.77, 0.80, 0.68, 0.76, 0.62, -0.10), // HAD
];
const GRID_EGOS = [0.92, 0.66, 0.84, 0.86, 0.62, 0.44, 0.78, 0.56, 0.68, 0.64, 0.90, 0.52, 0.72, 0.54, 0.68, 0.45, 0.74, 0.50, 0.60, 0.48, 0.62, 0.58];

interface ScenarioOpts {
  circuit: string;
  drivers: number[];
  personalities?: DriverPersonality[];
  tyres: TyreCompound[];
  /** Distance behind the reference point; larger = further back. */
  startGapsM: number[];
  startLanes: number[];
  startTyreLife?: number[];
  startLaps?: number[];
  durationSec: number;
  waterDepthMm: number;
  wetSpeedMult: number;
  standingStart?: boolean;
  skillBoosts?: number[];
}

interface ScenarioResult {
  /** Average pace against the reference lap (1 = reference pace). */
  paceIdx: number;
  overtakes: number;
  collisions: number;
  closeCalls: number;
  trackLimits: number;
  sideBySideSec: number;
  passiveQueueSec: number;
  weaves: number;
  wornDives: number;
  switchbacks: number;
  defends: number;
  latJerk: number;
  cornerJerk: number;
  throttleJerk: number;
  apexErrM: number;
  wetOffLineM: number;
  /** First time the last-listed car leads the first-listed one, or -1. */
  passAtSec: number;
  progressM: Float64Array;
}

const H = 0.05;
const DAMAGE = { frontWing: 100, rearWing: 100, floor: 100, sidepods: 100, suspension: 100, powerUnit: 100 };

function runSimScenario(policy: AIPolicyGenome, o: ScenarioOpts): ScenarioResult {
  const track = getTrack(o.circuit);
  const refLapSec = CIRCUITS[o.circuit].refLapSec;
  const surface = getCircuitSurface(o.circuit);
  const n = o.drivers.length;
  const steps = Math.floor(o.durationSec / H);
  const persons = o.personalities ?? o.drivers.map((d) => GRID_PERSONALITIES[d]);
  const raining = o.waterDepthMm > 0.5;

  const physics = createF1Physics(n, track.length);
  physics.setCircuitParams({
    trackLengthM: track.length,
    refLapSec,
    gripMult: surface.gripMult,
    cornerBias: surface.cornerBias,
    altitudeHeatBiasC: surface.altitudeHeatBiasC,
  });
  let trackLimits = 0;
  const confidence = o.drivers.map((d) => 60 + ((d * 7) % 5) * 6);
  const ai = createRaceAI(
    track,
    persons,
    {
      confidenceScore: (car) => confidence[car],
      onTrackLimit(_car, forcedOff, evasive) {
        if (!forcedOff && !evasive) trackLimits++;
      },
    },
    undefined,
    policy,
  );

  const carT = new Float64Array(n);
  const lane = new Float64Array(n);
  const laneVel = new Float64Array(n);
  const laneAcc = new Float64Array(n);
  const filtered = new Float64Array(n);
  const speed = new Float64Array(n);
  const accel = new Float64Array(n);
  const life = new Float64Array(n);
  const dist = new Float64Array(n);
  const progressM = new Float64Array(n);
  const prevSF = new Float64Array(n).fill(1);
  const prevSFRate = new Float64Array(n);
  const weaveDir = new Int8Array(n);
  const defendAt = new Float64Array(n);
  const chaserOnly = new Uint8Array(n);
  const frames: AICarFrame[] = [];
  const decisions: AIDecision[] = [];
  const inputs: CarPhysicsInput[] = [];
  for (let i = 0; i < n; i++) {
    carT[i] = (1 + 0.06 - o.startGapsM[i] / track.length) % 1;
    lane[i] = filtered[i] = o.startLanes[i];
    speed[i] = o.standingStart ? 0 : Math.min(190, track.getTargetSpeedKmh(carT[i]));
    life[i] = o.startTyreLife?.[i] ?? 95;
    // Total distance including laps in hand, so "who leads whom" survives lapped traffic
    dist[i] = -o.startGapsM[i] + (o.startLaps?.[i] ?? 0) * track.length;
    frames.push({
      t: 0,
      lane: 0,
      speedKmh: 0,
      baseKmh: 0,
      tyreLife: life[i],
      tyre: o.tyres[i],
      adaptability: persons[i].consistency,
      ego: GRID_EGOS[o.drivers[i]],
      emotionStability: 68,
      lap: 1,
    });
    decisions.push({ targetLane: 0, speedFactor: 1, lateralRate: 3.5 });
    inputs.push({
      t: 0,
      lane: 0,
      idealLane: 0,
      speedKmh: 0,
      accelMs2: 0,
      cornerW: 0,
      tyre: o.tyres[i],
      tyreLife: life[i],
      paceMode: 'STANDARD',
      fuelMode: 'BALANCED',
      inPit: false,
      flag: 'GREEN',
      waterDepthMm: o.waterDepthMm,
      trackTempC: raining ? 24 : 39,
      airTempC: raining ? 19 : 27,
      wetSpeedMult: o.wetSpeedMult,
      wetWearMult: 1,
      wetTempBias: raining ? -8 : 0,
      damage: DAMAGE,
      dnf: false,
      confidenceScore: confidence[i],
      adaptability: persons[i].consistency * 100,
    });
  }

  const r: ScenarioResult = {
    paceIdx: 0,
    overtakes: 0,
    collisions: 0,
    closeCalls: 0,
    trackLimits: 0,
    sideBySideSec: 0,
    passiveQueueSec: 0,
    weaves: 0,
    wornDives: 0,
    switchbacks: 0,
    defends: 0,
    latJerk: 0,
    cornerJerk: 0,
    throttleJerk: 0,
    apexErrM: 0,
    wetOffLineM: 0,
    passAtSec: -1,
    progressM,
  };
  let latSq = 0;
  let cornerSq = 0;
  let cornerN = 0;
  let thrSq = 0;
  let thrN = 0;
  let lineErrSum = 0;
  const seenPlan = new Array<string>(n).fill('NONE');
  const seenDef = new Array<boolean>(n).fill(false);
  const order = Array.from({ length: n }, (_, i) => i);
  const rank = new Int32Array(n);
  const contactCd = new Float64Array(n * n);

  for (let s = 0; s < steps; s++) {
    const simTime = s * H;
    if (s % 2 === 0) {
      for (let i = 0; i < n; i++) {
        const inp = inputs[i];
        inp.t = carT[i];
        inp.lane = lane[i];
        inp.idealLane = track.getIdealLaneAt(carT[i]);
        inp.speedKmh = speed[i];
        inp.accelMs2 = accel[i];
        inp.cornerW = clamp((285 - track.getTargetSpeedKmh(carT[i])) / 150, 0, 1);
        inp.tyreLife = life[i];
      }
      physics.step(H * 2, inputs);
    }

    for (let i = 0; i < n; i++) {
      const phys = physics.getCar(i);
      const skill = 1 + (persons[i].skill + (o.skillBoosts?.[i] ?? 0) - 0.85) * 0.046;
      const straightAero = track.isStraightAt(carT[i]) ? (raining ? 3.5 : 7.5) : 0;
      const f = frames[i];
      f.t = carT[i];
      f.lane = lane[i];
      f.speedKmh = speed[i];
      f.baseKmh = Math.min(
        342,
        (track.getTargetSpeedKmh(carT[i]) * skill + straightAero) * phys.speedMultiplier + phys.slipstreamKmh,
      );
      f.tyreLife = life[i];
      f.lap = 1 + Math.floor((dist[i] + track.length) / track.length);
      life[i] = Math.max(5, life[i] - 0.06 * H);
    }

    ai.step(H, frames, decisions, 'GREEN', o.standingStart ? simTime : 12 + simTime, o.waterDepthMm, false);

    for (let i = 0; i < n; i++) {
      const st = ai.getStatus(i);
      const dec = decisions[i];
      const cornerW = clamp((285 - track.getTargetSpeedKmh(carT[i])) / 150, 0, 1);
      if (st.attackPlan !== seenPlan[i]) {
        if (st.attackPlan === 'SWITCHBACK') r.switchbacks++;
        else if (st.attackPlan === 'INSIDE_DIVE' && life[i] < 28) r.wornDives++;
        seenPlan[i] = st.attackPlan;
      }
      const defending = st.mode === 'DEFEND';
      if (defending && !seenDef[i]) {
        r.defends++;
        weaveDir[i] = 0;
        defendAt[i] = simTime;
      }
      seenDef[i] = defending;
      // One-move rule: reversing direction on the same straight with a car right behind is weaving. Making
      // room for a car already alongside is not, nor is the tail of the previous move (first 0.8 s).
      if (defending && cornerW < 0.3 && Math.abs(laneVel[i]) > 1 && chaserOnly[i] && simTime - defendAt[i] > 0.8) {
        const dir = laneVel[i] > 0 ? 1 : -1;
        if (weaveDir[i] === -dir) r.weaves++;
        weaveDir[i] = dir;
      }

      const sfRate = (dec.speedFactor - prevSF[i]) / H;
      if (speed[i] > 20) {
        const j = (sfRate - prevSFRate[i]) / H;
        thrSq += j * j;
        thrN++;
      }
      prevSF[i] = dec.speedFactor;
      prevSFRate[i] = sfRate;

      const v = speed[i];
      const dv = clamp(frames[i].baseKmh * dec.speedFactor - v, -195 * H, Math.max(26, 118 - v * 0.26) * H);
      speed[i] = v + dv;
      accel[i] = accel[i] * 0.82 + (dv / H / 3.6) * 0.18;

      // Lateral response of the live scene since V4-05: 60 m/s3 jerk, lateral rate scaled down at low speed
      filtered[i] += (dec.targetLane - filtered[i]) * (1 - Math.exp(-H * 6.6));
      const rawAcc = clamp((filtered[i] - lane[i]) * 15.5 - laneVel[i] * 8.3, -14.5, 14.5);
      const dAcc = clamp(rawAcc - laneAcc[i], -60 * H, 60 * H);
      laneAcc[i] += dAcc;
      const jerk = dAcc / H;
      latSq += jerk * jerk;
      if (cornerW > 0.35) {
        cornerSq += jerk * jerk;
        cornerN++;
        lineErrSum += Math.abs(lane[i] - track.getIdealLaneAt(carT[i]));
      }
      const maxLat = dec.lateralRate * clamp(speed[i] / 60, 0, 1);
      laneVel[i] = clamp(laneVel[i] + laneAcc[i] * H, -maxLat, maxLat);
      lane[i] += laneVel[i] * H;

      const stepM = (speed[i] / 3.6) * H;
      dist[i] += stepM;
      progressM[i] += stepM;
      carT[i] = (carT[i] + stepM / track.length) % 1;
    }

    chaserOnly.fill(1);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const key = i * n + j;
        if (contactCd[key] > 0) contactCd[key] -= H;
        let dT = carT[j] - carT[i];
        if (dT > 0.5) dT -= 1;
        else if (dT < -0.5) dT += 1;
        const dm = dT * track.length;
        const absDm = Math.abs(dm);
        if (absDm > 26) continue;
        if (absDm < 8) chaserOnly[i] = chaserOnly[j] = 0;
        const dLat = lane[j] - lane[i];
        const absLat = Math.abs(dLat);
        if (absDm >= SIDE_OVERLAP_M) {
          // Faster car sitting in the wake on a straight without trying anything
          const rear = dm > 0 ? i : j;
          const front = rear === i ? j : i;
          if (
            frames[rear].baseKmh > frames[front].baseKmh + 6 &&
            life[rear] >= 28 &&
            absLat < 1.6 &&
            track.isStraightAt(carT[rear]) &&
            ai.getStatus(rear).mode === 'FOLLOW'
          ) {
            r.passiveQueueSec += H;
          }
          continue;
        }
        if (absLat >= 2.15 && absLat < 4.4) r.sideBySideSec += H;
        if (absDm < 4.9 && absLat < 1.9) {
          // Inelastic separation: part the bodies and drop the closing speed instead of bouncing them
          const dir = dLat >= 0 ? 1 : -1;
          const push = (1.95 - absLat) * 0.5;
          lane[i] -= dir * push;
          lane[j] += dir * push;
          if ((laneVel[j] - laneVel[i]) * dir < 0) {
            const shared = (laneVel[i] + laneVel[j]) / 2;
            laneVel[i] = shared;
            laneVel[j] = shared;
          }
          if (contactCd[key] <= 0) {
            if (absLat < 1.45 || Math.abs(speed[i] - speed[j]) > 16) {
              r.collisions++;
              contactCd[key] = 6;
            } else {
              r.closeCalls++;
              contactCd[key] = 3;
            }
          }
        }
      }
    }

    if (s % 10 === 0) {
      order.sort((a, b) => dist[b] - dist[a]);
      for (let pos = 0; pos < n; pos++) {
        const car = order[pos];
        if (simTime > 10 && rank[car] > pos) r.overtakes += rank[car] - pos;
        rank[car] = pos;
      }
      if (r.passAtSec < 0 && dist[n - 1] > dist[0]) r.passAtSec = simTime;
    }
  }

  const samples = steps * n;
  let meanM = 0;
  for (let i = 0; i < n; i++) meanM += progressM[i] / n;
  r.paceIdx = (meanM / track.length) * (refLapSec / o.durationSec);
  r.trackLimits = trackLimits;
  r.latJerk = Math.sqrt(latSq / samples);
  r.cornerJerk = Math.sqrt(cornerSq / Math.max(1, cornerN));
  r.throttleJerk = Math.sqrt(thrSq / Math.max(1, thrN));
  const lineErr = lineErrSum / Math.max(1, cornerN);
  if (raining) r.wetOffLineM = lineErr;
  else r.apexErrM = lineErr;
  return r;
}

interface CircuitMetrics {
  fitness: number;
  dryPace: number;
  wetPace: number;
  overtakes: number;
  collisions: number;
  closeCalls: number;
  trackLimits: number;
  weaves: number;
  wornDives: number;
  passiveSec: number;
  duelPassed: number;
  duelSec: number;
  blueLossSec: number;
}

function evaluateCircuit(policy: AIPolicyGenome, circuit: string, seed: number): CircuitMetrics {
  const def = CIRCUITS[circuit];
  const rng = mulberry32(seed * 7919 + circuit.length * 131 + circuit.charCodeAt(0));
  const jit = (m: number) => (rng() - 0.5) * 2 * m;
  // Shuffled within a few rows, so each seed gives different neighbours
  const grid = GRID_PERSONALITIES.map((_, i) => ({ i, k: i + jit(4) }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.i);

  const pack = runSimScenario(policy, {
    circuit,
    drivers: grid,
    tyres: grid.map((d) => (d % 4 === 0 ? 'SOFT' : d % 4 === 3 ? 'HARD' : 'MEDIUM')),
    startGapsM: grid.map((_, i) => 16.65 + i * 8),
    startLanes: grid.map((_, i) => (i % 2 === 0 ? -2.4 : 2.4)),
    startTyreLife: grid.map(() => 70 + rng() * 28),
    durationSec: def.refLapSec * 1.5,
    waterDepthMm: 0,
    wetSpeedMult: 1,
    standingStart: true,
  });
  const wetGrid = grid.slice(0, 10);
  const wet = runSimScenario(policy, {
    circuit,
    drivers: wetGrid,
    tyres: wetGrid.map(() => 'INTER'),
    startGapsM: wetGrid.map((_, i) => 14 + i * 12 + jit(2)),
    startLanes: wetGrid.map((_, i) => (i % 2 === 0 ? -2 : 2)),
    durationSec: def.refLapSec * 1.2,
    waterDepthMm: 1.85 + jit(0.4),
    wetSpeedMult: 0.905,
  });
  const defender = p(0.82, 0.91, 0.68, 0.95, 0.86, 0.5, 0.2);
  const attacker = p(0.95, 0.93, 0.86, 0.8, 0.94, 0.6, 0.5);
  const duelBase = {
    circuit,
    drivers: [10, 0],
    personalities: [defender, attacker],
    startLanes: [0, 0.3],
    durationSec: def.refLapSec * 1.4,
    waterDepthMm: 0,
    wetSpeedMult: 1,
    skillBoosts: [-0.04 + jit(0.06), 0.08 + jit(0.06)],
  };
  const duel = runSimScenario(policy, {
    ...duelBase,
    tyres: ['MEDIUM', 'SOFT'],
    startGapsM: [14, 34 + jit(8)],
    startTyreLife: [72, 92],
  });
  const worn = runSimScenario(policy, {
    ...duelBase,
    tyres: ['MEDIUM', 'MEDIUM'],
    startGapsM: [14, 32 + jit(6)],
    startTyreLife: [70, 24],
  });
  // Lapped traffic: two quick leaders one lap up on three slow cars
  const blue = runSimScenario(policy, {
    circuit,
    drivers: [11, 15, 21, 0, 2],
    tyres: ['HARD', 'HARD', 'MEDIUM', 'MEDIUM', 'MEDIUM'],
    startGapsM: [14, 40 + jit(5), 95 + jit(8), 150, 172 + jit(4)],
    startLanes: [0.5, -0.5, 0.3, 0, 0.4],
    startLaps: [0, 0, 0, 1, 1],
    startTyreLife: [45, 50, 40, 85, 85],
    durationSec: def.refLapSec * 1.1,
    waterDepthMm: 0,
    wetSpeedMult: 1,
    skillBoosts: [-0.25, -0.25, -0.25, 0.1, 0.08],
  });
  const clear = runSimScenario(policy, {
    circuit,
    drivers: [0],
    tyres: ['MEDIUM'],
    startGapsM: [150],
    startLanes: [0],
    startTyreLife: [85],
    durationSec: def.refLapSec * 1.1,
    waterDepthMm: 0,
    wetSpeedMult: 1,
    skillBoosts: [0.1],
  });
  const blueLossSec = ((clear.progressM[0] - blue.progressM[3]) / getTrack(circuit).length) * def.refLapSec;

  const all = [pack, wet, duel, worn, blue];
  const sum = (k: 'collisions' | 'closeCalls' | 'trackLimits' | 'weaves') => all.reduce((a, x) => a + x[k], 0);
  const mean3 = (k: 'latJerk' | 'cornerJerk' | 'throttleJerk') => (pack[k] + wet[k] + duel[k]) / 3;
  const collisions = sum('collisions');
  const closeCalls = sum('closeCalls');
  const trackLimits = sum('trackLimits');
  const weaves = sum('weaves');
  const duelPassed = duel.passAtSec > 0;

  const paceScore = 100 + (pack.paceIdx - def.parDry) * 1300 + (wet.paceIdx - def.parWet) * 1000;
  const craftScore =
    Math.min(22, def.passCeiling, pack.overtakes) * 2.4 -
    Math.max(0, pack.overtakes - def.passCeiling) * 2 +
    Math.min(30, pack.sideBySideSec + duel.sideBySideSec) * 0.7 +
    (duelPassed ? 55 + (1 - duel.passAtSec / duelBase.durationSec) * 30 : -def.duelFailPenalty) +
    Math.min(8, pack.switchbacks + duel.switchbacks) * 2 +
    Math.min(12, pack.defends + duel.defends) * 1.2 -
    Math.min(40, pack.passiveQueueSec + duel.passiveQueueSec) * 0.7;
  const lineScore =
    18 -
    Math.abs(wet.wetOffLineM - 2.35) * 9.5 -
    pack.apexErrM * 8 -
    Math.max(0, mean3('cornerJerk') - 12) * 2 -
    Math.max(0, mean3('throttleJerk') - 0.8) * 3 -
    Math.max(0, mean3('latJerk') - 11) * 1.5;
  const disciplinePenalty =
    collisions * 60 * def.contactMult +
    closeCalls * 7 * def.contactMult +
    trackLimits * 8.5 +
    weaves * 9 +
    worn.wornDives * 10 +
    Math.max(0, blueLossSec) * 12;

  return {
    fitness: paceScore + craftScore + lineScore - disciplinePenalty,
    dryPace: pack.paceIdx,
    wetPace: wet.paceIdx,
    overtakes: pack.overtakes + wet.overtakes,
    collisions,
    closeCalls,
    trackLimits,
    weaves,
    wornDives: worn.wornDives,
    passiveSec: pack.passiveQueueSec + duel.passiveQueueSec,
    duelPassed: duelPassed ? 1 : 0,
    duelSec: duelPassed ? duel.passAtSec : duelBase.durationSec,
    blueLossSec,
  };
}

interface Task {
  id: number;
  policy: AIPolicyGenome;
  circuit: string;
  seed: number;
}

/** Evaluates circuit runs on a few low-priority threads; results come back in task order. */
class Pool {
  private readonly workers: Worker[] = [];
  constructor(size: number) {
    for (let i = 0; i < size; i++) this.workers.push(new Worker(fileURLToPath(import.meta.url)));
  }
  run(tasks: Omit<Task, 'id'>[]): Promise<CircuitMetrics[]> {
    return new Promise((resolve, reject) => {
      const out = new Array<CircuitMetrics>(tasks.length);
      let next = 0;
      let done = 0;
      const feed = (w: Worker) => {
        if (next >= tasks.length) return;
        const id = next++;
        w.postMessage({ id, ...tasks[id] });
      };
      for (const w of this.workers) {
        w.removeAllListeners('message');
        w.removeAllListeners('error');
        w.on('error', reject);
        w.on('message', (m: { id: number; metrics: CircuitMetrics }) => {
          out[m.id] = m.metrics;
          if (++done === tasks.length) resolve(out);
          else feed(w);
        });
        feed(w);
      }
    });
  }
  close() {
    for (const w of this.workers) void w.terminate();
  }
}

interface PolicyScore {
  fitness: number;
  spread: number;
  perCircuit: Record<string, CircuitMetrics>;
}

const METRIC_KEYS: (keyof CircuitMetrics)[] = [
  'fitness',
  'dryPace',
  'wetPace',
  'overtakes',
  'collisions',
  'closeCalls',
  'trackLimits',
  'weaves',
  'wornDives',
  'passiveSec',
  'duelPassed',
  'duelSec',
  'blueLossSec',
];

async function scorePolicies(
  pool: Pool,
  policies: AIPolicyGenome[],
  seeds: number[],
  circuits = TRAIN_CIRCUITS,
): Promise<PolicyScore[]> {
  const tasks: Omit<Task, 'id'>[] = [];
  for (const policy of policies) {
    for (const circuit of circuits) for (const seed of seeds) tasks.push({ policy, circuit, seed });
  }
  const res = await pool.run(tasks);
  let k = 0;
  return policies.map(() => {
    const perCircuit: Record<string, CircuitMetrics> = {};
    for (const circuit of circuits) {
      const avg = {} as CircuitMetrics;
      for (const key of METRIC_KEYS) avg[key] = 0;
      for (let s = 0; s < seeds.length; s++) {
        const m = res[k++];
        for (const key of METRIC_KEYS) avg[key] += m[key] / seeds.length;
      }
      perCircuit[circuit] = avg;
    }
    const fits = circuits.map((c) => perCircuit[c].fitness);
    const mean = fits.reduce((a, b) => a + b, 0) / fits.length;
    const spread = Math.sqrt(fits.reduce((a, b) => a + (b - mean) ** 2, 0) / fits.length);
    return { fitness: 0.7 * mean + 0.3 * Math.min(...fits), spread, perCircuit };
  });
}

function printScore(label: string, s: PolicyScore) {
  console.log(`[${label}] fitness=${s.fitness.toFixed(1)} spread=${s.spread.toFixed(1)}`);
  for (const [c, m] of Object.entries(s.perCircuit)) {
    console.log(
      `   ${c.padEnd(9)} fit=${m.fitness.toFixed(1).padStart(7)} | pace dry=${(m.dryPace * 100).toFixed(2)}% wet=${(m.wetPace * 100).toFixed(2)}% | pass=${m.overtakes.toFixed(1)} duel=${(m.duelPassed * 100).toFixed(0)}%/${m.duelSec.toFixed(0)}s queue=${m.passiveSec.toFixed(1)}s | coll=${m.collisions.toFixed(2)} touch=${m.closeCalls.toFixed(2)} tl=${m.trackLimits.toFixed(2)} weave=${m.weaves.toFixed(2)} wornDive=${m.wornDives.toFixed(2)} | blueLoss=${m.blueLossSec.toFixed(2)}s`,
    );
  }
}

function clampGenome(g: AIPolicyGenome): AIPolicyGenome {
  const out = { ...g };
  for (const k of POLICY_KEYS) out[k] = clamp(out[k], AI_POLICY_BOUNDS[k].min, AI_POLICY_BOUNDS[k].max);
  return out;
}

const numArg = (name: string, fallback: number) => {
  const v = Number(process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

async function main() {
  setPriority(0, osConstants.priority.PRIORITY_BELOW_NORMAL);
  const pool = new Pool(Math.min(numArg('workers', 4), Math.max(1, cpus().length - 2)));
  const finetune = process.argv.includes('--finetune');
  const evalAndPrint = async (named: [string, AIPolicyGenome][]) => {
    const policies = named.map((x) => x[1]);
    const scores = await scorePolicies(pool, policies, EVAL_SEEDS);
    const hold = await scorePolicies(pool, policies, EVAL_SEEDS, [HOLDOUT_CIRCUIT]);
    named.forEach(([label], i) => {
      printScore(label, scores[i]);
      printScore(`${label} HOLDOUT`, hold[i]);
    });
  };

  if (process.argv.includes('--eval-only')) {
    await evalAndPrint([['DEFAULT', DEFAULT_AI_POLICY], ['TRAINED', TRAINED_AI_POLICY]]);
    pool.close();
    return;
  }

  console.log('=== 2026 MULTI-CIRCUIT RACING AI - CMA-ES TRAINING ===');
  const GENERATIONS = numArg('gens', finetune ? 14 : 18);
  const POP_SIZE = 14;
  const WEIGHTS = [0.4, 0.26, 0.17, 0.1, 0.07];
  const rng = mulberry32(numArg('seed', 20261225));

  let mean: AIPolicyGenome = { ...(finetune ? TRAINED_AI_POLICY : DEFAULT_AI_POLICY) };
  const sigma = {} as Record<keyof AIPolicyGenome, number>;
  for (const k of POLICY_KEYS) sigma[k] = (AI_POLICY_BOUNDS[k].max - AI_POLICY_BOUNDS[k].min) * (finetune ? 0.1 : 0.2);
  const finalists: AIPolicyGenome[] = [];

  for (let gen = 1; gen <= GENERATIONS; gen++) {
    const pop: AIPolicyGenome[] = [{ ...mean }];
    while (pop.length < POP_SIZE) {
      const sample = { ...mean };
      for (const k of POLICY_KEYS) sample[k] = mean[k] + randn(rng) * sigma[k];
      pop.push(clampGenome(sample));
    }
    const scores = await scorePolicies(pool, pop, [100 + gen * 2, 101 + gen * 2]);
    const ranked = pop
      .map((genome, i) => ({ genome, score: scores[i] }))
      .sort((a, b) => b.score.fitness - a.score.fitness);

    const nextMean = { ...mean };
    for (const k of POLICY_KEYS) {
      let m = 0;
      let v = 0;
      for (let e = 0; e < WEIGHTS.length; e++) {
        m += ranked[e].genome[k] * WEIGHTS[e];
        v += WEIGHTS[e] * (ranked[e].genome[k] - mean[k]) ** 2;
      }
      nextMean[k] = m;
      const span = AI_POLICY_BOUNDS[k].max - AI_POLICY_BOUNDS[k].min;
      sigma[k] = clamp(sigma[k] * 0.72 + Math.sqrt(v) * 0.32, span * 0.02, span * 0.28);
    }
    mean = clampGenome(nextMean);
    if (gen > GENERATIONS / 2) finalists.push(ranked[0].genome, mean);
    const best = ranked[0].score;
    console.log(
      `[GEN ${String(gen).padStart(2, '0')}/${GENERATIONS}] best=${best.fitness.toFixed(1)} mean-genome=${scores[0].fitness.toFixed(1)} spread=${best.spread.toFixed(1)} | ${Object.entries(best.perCircuit).map(([c, m]) => `${c}=${m.fitness.toFixed(0)}`).join(' ')}`,
    );
  }

  // Selection on unseen seeds, with the current policies in the race: a lucky generation cannot win
  const contenders = [TRAINED_AI_POLICY, DEFAULT_AI_POLICY, ...finalists];
  const val = await scorePolicies(pool, contenders, [501, 502, 503, 504, 505]);
  let bestIdx = 0;
  val.forEach((s, i) => {
    if (s.fitness > val[bestIdx].fitness) bestIdx = i;
  });
  const winner = {} as AIPolicyGenome;
  for (const k of POLICY_KEYS) winner[k] = Number(contenders[bestIdx][k].toFixed(4));
  console.log(
    `\n=== VALIDATION: winner=#${bestIdx} fitness=${val[bestIdx].fitness.toFixed(1)} (trained=${val[0].fitness.toFixed(1)} default=${val[1].fitness.toFixed(1)}) ===`,
  );
  await evalAndPrint([['BEFORE', TRAINED_AI_POLICY], ['AFTER', winner]]);
  pool.close();
  console.log('\nTRAINED_AI_POLICY_JSON:');
  console.log(JSON.stringify(winner, null, 2));
}

if (isMainThread) {
  void main();
} else {
  parentPort!.on('message', (t: Task) => {
    parentPort!.postMessage({ id: t.id, metrics: evaluateCircuit(t.policy, t.circuit, t.seed) });
  });
}
