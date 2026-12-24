import { buildBahrainTrackProfile } from '../src/sim/bahrainGeometry';
import { createRaceAI, type AICarFrame, type AIDecision } from '../src/sim/driverAI';
import { createF1Physics } from '../src/sim/f1Physics';
import {
  AI_POLICY_BOUNDS,
  DEFAULT_AI_POLICY,
  TRAINED_AI_POLICY,
  type AIPolicyGenome,
} from '../src/sim/aiPolicy';
import type { DriverPersonality, TyreCompound } from '../src/types';

/**
 * Headless Multi-Agent Racing AI Trainer (Diagonal CMA-ES / Evolutionary Strategy).
 *
 * Evaluates candidate AIPolicyGenomes across 3 Bahrain GP scenarios using the EXACT
 * same minimum-curvature Bahrain geometry, jerk-limited lateral kinematics, and F1
 * physics model as the live 3D game:
 *   1. Dry 10-Car Pack Race (lap pace, clean overtakes, defending, switchbacks, smoothness)
 *   2. Heavy Rain GP (wet off-line grip hunting, zero spin chaos)
 *   3. 1v1 Wheel-to-Wheel Duel (faster attacker vs high-defense rival)
 */

const track = buildBahrainTrackProfile();
const POLICY_KEYS = Object.keys(AI_POLICY_BOUNDS) as (keyof AIPolicyGenome)[];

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

interface ScenarioMetrics {
  avgLapSec: number;
  wetAvgLapSec: number;
  overtakes: number;
  duelPassed: boolean;
  duelPassTimeSec: number;
  collisions: number;
  closeCalls: number;
  trackLimits: number;
  sideBySideSec: number;
  rmsLateralJerk: number;
  rmsThrottleJerk: number;
  cornerRmsJerk: number;
  cornerApexErrM: number;
  switchbacks: number;
  insideDives: number;
  outsideSweeps: number;
  defends: number;
  wetOffLineAvgM: number;
  fitness: number;
}

function runSimScenario(
  policy: AIPolicyGenome,
  opts: {
    personalities: DriverPersonality[];
    tyres: TyreCompound[];
    startGapsM: number[];
    startLanes: number[];
    durationSec: number;
    waterDepthMm: number;
    wetSpeedMult: number;
    skillBoosts?: number[];
  },
) {
  const n = opts.personalities.length;
  const h = 0.05; // 20Hz deterministic physics step
  const steps = Math.floor(opts.durationSec / h);

  const physics = createF1Physics(n);
  let trackLimits = 0;
  const ai = createRaceAI(
    track,
    opts.personalities,
    {
      onTrackLimit(_car, forcedOff, evasive) {
        if (!forcedOff && !evasive) trackLimits++;
      },
    },
    undefined,
    policy,
  );

  const carT = new Float64Array(n);
  const carLane = new Float64Array(n);
  const carLaneVel = new Float64Array(n);
  const carLaneAcc = new Float64Array(n);
  const carFilteredTarget = new Float64Array(n);
  const carSpeed = new Float64Array(n);
  const carAccel = new Float64Array(n);
  const carLaps = new Int32Array(n);
  const lapStartSec = new Float64Array(n);
  const lapTimes: number[] = [];

  for (let i = 0; i < n; i++) {
    carT[i] = (1 + 0.06 - opts.startGapsM[i] / track.length) % 1;
    carLane[i] = opts.startLanes[i];
    carFilteredTarget[i] = opts.startLanes[i];
    carSpeed[i] = n >= 20 ? 0 : 190;
  }

  const frames: AICarFrame[] = Array.from({ length: n }, () => ({
    t: 0,
    lane: 0,
    speedKmh: 190,
    baseKmh: 190,
    tyreLife: 92,
  }));
  const decisions: AIDecision[] = Array.from({ length: n }, () => ({
    targetLane: 0,
    speedFactor: 1,
    lateralRate: 3.5,
  }));

  let collisions = 0;
  let earlyCollisions = 0;
  let closeCalls = 0;
  let overtakes = 0;
  let sideBySideSec = 0;
  let jerkSqSum = 0;
  let jerkSamples = 0;
  let throttleJerkSqSum = 0;
  let throttleJerkSamples = 0;
  const prevSF = new Float64Array(n).fill(1);
  const prevSFRate = new Float64Array(n);
  let cornerJerkSqSum = 0;
  let cornerJerkSamples = 0;
  let cornerApexErrSum = 0;
  let cornerApexSamples = 0;
  let switchbacks = 0;
  let insideDives = 0;
  let outsideSweeps = 0;
  let defends = 0;
  let wetOffLineSum = 0;
  let wetOffLineSamples = 0;
  const seenPlan = new Array<string>(n).fill('NONE');
  const seenDef = new Array<boolean>(n).fill(false);

  const prevRankOrder = Array.from({ length: n }, (_, i) => i);
  const contactCooldown = new Map<number, number>();
  let duelPassedAt = -1;

  for (let s = 0; s < steps; s++) {
    const simTime = s * h;
    // Step F1 Physics every 2 ticks (10Hz, matching live main.ts)
    if (s % 2 === 0) {
      physics.step(
        h * 2,
        Array.from({ length: n }, (_, i) => {
          const baseKmh = track.getTargetSpeedKmh(carT[i]);
          const cornerW = clamp((285 - baseKmh) / 150, 0, 1);
          return {
            t: carT[i],
            lane: carLane[i],
            idealLane: track.getIdealLaneAt(carT[i]),
            speedKmh: carSpeed[i],
            accelMs2: carAccel[i],
            cornerW,
            tyre: opts.tyres[i],
            tyreLife: Math.max(25, 95 - simTime * 0.08),
            paceMode: 'STANDARD',
            fuelMode: 'BALANCED',
            inPit: false,
            flag: 'GREEN',
            waterDepthMm: opts.waterDepthMm,
            trackTempC: opts.waterDepthMm > 0.5 ? 24 : 39,
            wetSpeedMult: opts.wetSpeedMult,
            wetWearMult: 1,
            wetTempBias: opts.waterDepthMm > 0.5 ? -8 : 0,
            damage: { frontWing: 100, rearWing: 100, floor: 100, sidepods: 100, suspension: 100, powerUnit: 100 },
            dnf: false,
          };
        }),
      );
    }

    for (let i = 0; i < n; i++) {
      const phys = physics.getCar(i);
      const baseTrack = track.getTargetSpeedKmh(carT[i]);
      const skBoost = opts.skillBoosts?.[i] ?? 0;
      const skillFactor = 1 + (opts.personalities[i].skill + skBoost - 0.85) * 0.046;
      const straightAero = track.isStraightAt(carT[i]) ? (opts.waterDepthMm >= 0.55 ? 3.5 : 7.5) : 0;
      const requestedSpeed = Math.min(
        342,
        (baseTrack * skillFactor + straightAero) * phys.speedMultiplier + phys.slipstreamKmh,
      );
      frames[i].t = carT[i];
      frames[i].lane = carLane[i];
      frames[i].speedKmh = carSpeed[i];
      frames[i].baseKmh = requestedSpeed;
      frames[i].tyreLife = Math.max(25, 95 - simTime * 0.08);
      frames[i].ego = GRID_EGOS[i % GRID_EGOS.length];
      frames[i].emotionStability = 68;
    }

    ai.step(h, frames, decisions, 'GREEN', n >= 20 ? simTime : 12 + simTime, opts.waterDepthMm, false);

    for (let i = 0; i < n; i++) {
      const st = ai.getStatus(i);
      if (st.attackPlan !== seenPlan[i]) {
        if (st.attackPlan === 'SWITCHBACK') switchbacks++;
        else if (st.attackPlan === 'INSIDE_DIVE') insideDives++;
        else if (st.attackPlan === 'OUTSIDE_SWEEP') outsideSweeps++;
        seenPlan[i] = st.attackPlan;
      }
      if (st.mode === 'DEFEND' && !seenDef[i]) defends++;
      seenDef[i] = st.mode === 'DEFEND';

      // Throttle/brake pedal smoothness: second derivative (jerk) of the driver's speed factor.
      const sfNow = decisions[i].speedFactor;
      const sfRate = (sfNow - prevSF[i]) / h;
      const sfJerk = (sfRate - prevSFRate[i]) / h;
      prevSF[i] = sfNow;
      prevSFRate[i] = sfRate;
      if (carSpeed[i] > 20) {
        throttleJerkSqSum += sfJerk * sfJerk;
        throttleJerkSamples++;
      }

      const targetSpeed = frames[i].baseKmh * decisions[i].speedFactor;
      const v = carSpeed[i];
      const accelLimit = Math.max(26, 118 - v * 0.26);
      const brakeLimit = 195;
      const dv = clamp(targetSpeed - v, -brakeLimit * h, accelLimit * h);
      carSpeed[i] = v + dv;
      carAccel[i] = carAccel[i] * 0.82 + (dv / h / 3.6) * 0.18;

      // Exact same jerk-limited lateral kinematics as raceScene.ts!
      carFilteredTarget[i] += (decisions[i].targetLane - carFilteredTarget[i]) * (1 - Math.exp(-h * 6.6));
      const rawLatAcc = clamp((carFilteredTarget[i] - carLane[i]) * 15.5 - carLaneVel[i] * 8.3, -14.5, 14.5);
      const prevAcc = carLaneAcc[i];
      carLaneAcc[i] += clamp(rawLatAcc - carLaneAcc[i], -30 * h, 30 * h);
      const jerk = (carLaneAcc[i] - prevAcc) / h;
      jerkSqSum += jerk * jerk;
      jerkSamples++;

      const curCornerW = clamp((285 - track.getTargetSpeedKmh(carT[i])) / 150, 0, 1);
      if (curCornerW > 0.35) {
        cornerJerkSqSum += jerk * jerk;
        cornerJerkSamples++;
        if (opts.waterDepthMm < 0.55) {
          cornerApexErrSum += Math.abs(carLane[i] - track.getIdealLaneAt(carT[i]));
          cornerApexSamples++;
        }
      }

      carLaneVel[i] = clamp(carLaneVel[i] + carLaneAcc[i] * h, -decisions[i].lateralRate, decisions[i].lateralRate);
      carLane[i] += carLaneVel[i] * h;

      if (opts.waterDepthMm >= 0.55) {
        const cornerW = clamp((285 - track.getTargetSpeedKmh(carT[i])) / 150, 0, 1);
        if (cornerW > 0.35) {
          wetOffLineSum += Math.abs(carLane[i] - track.getIdealLaneAt(carT[i]));
          wetOffLineSamples++;
        }
      }

      const prevT = carT[i];
      const nextT = (prevT + ((carSpeed[i] / 3.6) * h) / track.length) % 1;
      if (nextT < prevT) {
        carLaps[i]++;
        if (carLaps[i] >= 2) {
          const lt = simTime - lapStartSec[i];
          if (lt > 75 && lt < 155) lapTimes.push(lt);
        }
        lapStartSec[i] = simTime;
      }
      carT[i] = nextT;
    }

    // Check side-by-side racing & collisions
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let dT = carT[j] - carT[i];
        if (dT > 0.5) dT -= 1;
        if (dT < -0.5) dT += 1;
        const dm = dT * track.length;
        const dLat = Math.abs(carLane[j] - carLane[i]);
        if (Math.abs(dm) < 5.6 && dLat < 4.4 && dLat >= 2.15) {
          sideBySideSec += h;
        }
        if (Math.abs(dm) < 4.9 && dLat < 1.9) {
          const push = (1.95 - dLat) * 0.36;
          const dir = carLane[j] >= carLane[i] ? 1 : -1;
          carLane[i] -= dir * push;
          carLane[j] += dir * push;
          const key = i * 100 + j;
          if ((contactCooldown.get(key) ?? 0) <= 0) {
            const rel = Math.abs(carSpeed[i] - carSpeed[j]);
            if (dLat < 1.45 || rel > 16) {
              collisions++;
              if (simTime < 25) earlyCollisions++;
              contactCooldown.set(key, 6.0);
            } else {
              closeCalls++;
              contactCooldown.set(key, 3.0);
            }
          }
        }
      }
    }
    contactCooldown.forEach((v, k) => contactCooldown.set(k, v - h));

    // Track overtakes via rank swaps after 10s
    if (s % 10 === 0 && simTime > 10) {
      const order = Array.from({ length: n }, (_, i) => i).sort(
        (a, b) => carLaps[b] + carT[b] - (carLaps[a] + carT[a]),
      );
      for (let r = 0; r < n; r++) {
        const carId = order[r];
        const prevR = prevRankOrder.indexOf(carId);
        if (prevR > r) overtakes += prevR - r;
      }
      if (n === 2 && duelPassedAt < 0 && order[0] === 1) {
        duelPassedAt = simTime;
      }
      prevRankOrder.splice(0, n, ...order);
    }
  }

  const avgLapSec = lapTimes.length > 0 ? lapTimes.reduce((a, b) => a + b, 0) / lapTimes.length : 105;
  if (process.env.AI_BREAKDOWN) {
    console.log(`    scenario breakdown: coll=${collisions} (first25s=${earlyCollisions}) closeCalls=${closeCalls} tl=${trackLimits}`);
  }
  return {
    avgLapSec,
    overtakes,
    duelPassedAt,
    collisions,
    closeCalls,
    trackLimits,
    sideBySideSec,
    rmsLateralJerk: Math.sqrt(jerkSqSum / Math.max(1, jerkSamples)),
    rmsThrottleJerk: Math.sqrt(throttleJerkSqSum / Math.max(1, throttleJerkSamples)),
    cornerRmsJerk: Math.sqrt(cornerJerkSqSum / Math.max(1, cornerJerkSamples)),
    cornerApexErrM: cornerApexSamples > 0 ? cornerApexErrSum / cornerApexSamples : 0,
    switchbacks,
    insideDives,
    outsideSweeps,
    defends,
    wetOffLineAvgM: wetOffLineSamples > 0 ? wetOffLineSum / wetOffLineSamples : 0,
  };
}

function evaluateGenome(policy: AIPolicyGenome): ScenarioMetrics {
  // Scenario 1: Full 22-Car Standing-Start Bahrain Pack Race (215s ~ 2.2 laps)
  const dry = runSimScenario(policy, {
    personalities: GRID_PERSONALITIES,
    tyres: Array.from({ length: 22 }, (_, i) => (i % 4 === 0 ? 'SOFT' : i % 4 === 3 ? 'HARD' : 'MEDIUM')),
    startGapsM: Array.from({ length: 22 }, (_, i) => 14 + i * 8 + 2.65),
    startLanes: Array.from({ length: 22 }, (_, i) => (i % 2 === 0 ? -2.4 : 2.4)),
    durationSec: 215,
    waterDepthMm: 0,
    wetSpeedMult: 1.0,
  });

  // Scenario 2: Wet Rain GP (255s ~ 2.3 laps, 8 cars, waterDepthMm = 1.85)
  const wet = runSimScenario(policy, {
    personalities: GRID_PERSONALITIES.slice(0, 8),
    tyres: Array.from({ length: 8 }, () => 'INTER'),
    startGapsM: Array.from({ length: 8 }, (_, i) => 14 + i * 12),
    startLanes: Array.from({ length: 8 }, (_, i) => (i % 2 === 0 ? -2.4 : 2.4)),
    durationSec: 255,
    waterDepthMm: 1.85,
    wetSpeedMult: 0.905,
  });

  // Scenario 3: 1v1 High-Defense Duel (Car 1 faster on Soft behind defensive Car 0 on Medium)
  const duel = runSimScenario(policy, {
    personalities: [
      p(0.82, 0.91, 0.68, 0.95, 0.86, 0.5, 0.2), // High-defense leader
      p(0.95, 0.93, 0.86, 0.80, 0.94, 0.6, 0.5), // Fast attacker
    ],
    tyres: ['MEDIUM', 'SOFT'],
    startGapsM: [14, 34],
    startLanes: [0, 0.3],
    durationSec: 120,
    waterDepthMm: 0,
    wetSpeedMult: 1.0,
    skillBoosts: [-0.04, 0.08],
  });

  if (process.env.AI_BREAKDOWN) {
    console.log(
      `  [BREAKDOWN] dry coll=${dry.collisions} close=${dry.closeCalls} tl=${dry.trackLimits} lap=${dry.avgLapSec.toFixed(2)} | wet coll=${wet.collisions} close=${wet.closeCalls} tl=${wet.trackLimits} | duel coll=${duel.collisions} close=${duel.closeCalls} pass=${duel.duelPassedAt > 0 ? duel.duelPassedAt.toFixed(1) : 'NO'}`,
    );
  }
  const totalCollisions = dry.collisions + wet.collisions + duel.collisions;
  const totalTrackLimits = dry.trackLimits + wet.trackLimits + duel.trackLimits;
  const avgJerk = (dry.rmsLateralJerk + wet.rmsLateralJerk + duel.rmsLateralJerk) / 3;
  const avgThrottleJerk = (dry.rmsThrottleJerk + wet.rmsThrottleJerk + duel.rmsThrottleJerk) / 3;
  const avgCornerJerk = (dry.cornerRmsJerk + wet.cornerRmsJerk + duel.cornerRmsJerk) / 3;
  const avgApexErr = (dry.cornerApexErrM + duel.cornerApexErrM) / 2;
  const duelPassed = duel.duelPassedAt > 0;

  // Multi-Objective GT-Sophy-Inspired Cornering & Racecraft Fitness Function
  const paceScore = (100 - dry.avgLapSec) * 14 + (112 - wet.avgLapSec) * 12;
  const racecraftScore =
    Math.min(22, dry.overtakes) * 3.8 +
    Math.min(45, dry.sideBySideSec + duel.sideBySideSec) * 0.9 +
    (duelPassed ? 95 + Math.max(0, (110 - duel.duelPassedAt) * 0.32) : -45) +
    Math.min(10, dry.switchbacks + duel.switchbacks) * 3.8 +
    Math.min(14, dry.defends + duel.defends) * 1.6;
  const wetLineScore = 18 - Math.abs(wet.wetOffLineAvgM - 2.35) * 9.5;
  // Reward clean cornering apex precision & ultra-low corner lateral jerk!
  const cornerPrecisionScore = Math.max(-20, 26 - avgApexErr * 10.5) - Math.max(0, avgCornerJerk - 7.5) * 4.5;
  // Real-driver throttle/pedal smoothness: reward progressive throttle & braking (low pedal jerk)
  const throttleSmoothScore = 14 - Math.max(0, avgThrottleJerk - 0.8) * 4.5;
  const safetyPenalty =
    totalCollisions * 72 +
    (dry.closeCalls + wet.closeCalls + duel.closeCalls) * 11.5 +
    totalTrackLimits * 8.5 +
    Math.max(0, avgJerk - 8.0) * 3.5;

  const fitness =
    paceScore + racecraftScore + wetLineScore + cornerPrecisionScore + throttleSmoothScore - safetyPenalty;

  return {
    avgLapSec: dry.avgLapSec,
    wetAvgLapSec: wet.avgLapSec,
    overtakes: dry.overtakes + wet.overtakes,
    duelPassed,
    duelPassTimeSec: duel.duelPassedAt,
    collisions: totalCollisions,
    closeCalls: dry.closeCalls + wet.closeCalls + duel.closeCalls,
    trackLimits: totalTrackLimits,
    sideBySideSec: dry.sideBySideSec + duel.sideBySideSec,
    rmsLateralJerk: avgJerk,
    rmsThrottleJerk: avgThrottleJerk,
    cornerRmsJerk: avgCornerJerk,
    cornerApexErrM: avgApexErr,
    switchbacks: dry.switchbacks + duel.switchbacks,
    insideDives: dry.insideDives + duel.insideDives,
    outsideSweeps: dry.outsideSweeps + duel.outsideSweeps,
    defends: dry.defends + duel.defends,
    wetOffLineAvgM: wet.wetOffLineAvgM,
    fitness,
  };
}

function clampGenome(g: AIPolicyGenome): AIPolicyGenome {
  const out = { ...g };
  for (const k of POLICY_KEYS) {
    out[k] = clamp(out[k], AI_POLICY_BOUNDS[k].min, AI_POLICY_BOUNDS[k].max);
  }
  return out;
}

function main() {
  if (process.argv.includes('--eval-only')) {
    const base = evaluateGenome(DEFAULT_AI_POLICY);
    const trained = evaluateGenome(TRAINED_AI_POLICY);
    console.log(
      `[EVAL BASELINE] dryLap=${base.avgLapSec.toFixed(2)}s | wetLap=${base.wetAvgLapSec.toFixed(2)}s | wetOff=${base.wetOffLineAvgM.toFixed(2)}m | passes=${base.overtakes} | duel=${base.duelPassed ? `${base.duelPassTimeSec.toFixed(1)}s` : 'FAIL'} | swbk=${base.switchbacks} dive=${base.insideDives} out=${base.outsideSweeps} def=${base.defends} | sbs=${base.sideBySideSec.toFixed(1)}s | coll=${base.collisions} tl=${base.trackLimits} | jerk=${base.rmsLateralJerk.toFixed(2)} tJerk=${base.rmsThrottleJerk.toFixed(2)} fit=${base.fitness.toFixed(1)}`,
    );
    console.log(
      `[EVAL TRAINED ] dryLap=${trained.avgLapSec.toFixed(2)}s | wetLap=${trained.wetAvgLapSec.toFixed(2)}s | wetOff=${trained.wetOffLineAvgM.toFixed(2)}m | passes=${trained.overtakes} | duel=${trained.duelPassed ? `${trained.duelPassTimeSec.toFixed(1)}s` : 'FAIL'} | swbk=${trained.switchbacks} dive=${trained.insideDives} out=${trained.outsideSweeps} def=${trained.defends} | sbs=${trained.sideBySideSec.toFixed(1)}s | coll=${trained.collisions} tl=${trained.trackLimits} | jerk=${trained.rmsLateralJerk.toFixed(2)} tJerk=${trained.rmsThrottleJerk.toFixed(2)} fit=${trained.fitness.toFixed(1)}`,
    );
    return;
  }
  const rng = mulberry32(20260412);
  console.log('=== BAHRAIN 2026 ADAPTIVE F1 AI — EVOLUTIONARY TRAINING (CMA-ES STYLE) ===\n');

  const startPolicy = process.argv.includes('--finetune') ? TRAINED_AI_POLICY : DEFAULT_AI_POLICY;
  const baseline = evaluateGenome(startPolicy);
  console.log(
    `[BASELINE] fitness=${baseline.fitness.toFixed(1)} | dryLap=${baseline.avgLapSec.toFixed(2)}s | wetLap=${baseline.wetAvgLapSec.toFixed(2)}s | wetOff=${baseline.wetOffLineAvgM.toFixed(2)}m | passes=${baseline.overtakes} | duel=${baseline.duelPassed ? `${baseline.duelPassTimeSec.toFixed(1)}s` : 'FAIL'} | swbk=${baseline.switchbacks} dive=${baseline.insideDives} out=${baseline.outsideSweeps} def=${baseline.defends} | sbs=${baseline.sideBySideSec.toFixed(1)}s | coll=${baseline.collisions} tl=${baseline.trackLimits} | jerk=${baseline.rmsLateralJerk.toFixed(2)}`,
  );

  // Diagonal CMA-ES / Elite Evolutionary Strategy (Final Deep Cornering Pass)
  const GENERATIONS = process.argv.includes('--finetune') ? 14 : 18;
  const POP_SIZE = 12;
  const ELITES = 4;

  let mean: AIPolicyGenome = { ...startPolicy };
  const sigma: Record<keyof AIPolicyGenome, number> = {} as Record<keyof AIPolicyGenome, number>;
  for (const k of POLICY_KEYS) {
    sigma[k] = (AI_POLICY_BOUNDS[k].max - AI_POLICY_BOUNDS[k].min) * (process.argv.includes('--finetune') ? 0.14 : 0.22);
  }

  let bestGenome: AIPolicyGenome = { ...startPolicy };
  let bestMetrics: ScenarioMetrics = baseline;

  for (let gen = 1; gen <= GENERATIONS; gen++) {
    const candidates: { genome: AIPolicyGenome; metrics: ScenarioMetrics }[] = [];
    // Include current mean as anchor candidate
    candidates.push({ genome: { ...mean }, metrics: evaluateGenome(mean) });

    for (let c = 1; c < POP_SIZE; c++) {
      const sample = { ...mean };
      for (const k of POLICY_KEYS) {
        sample[k] = mean[k] + randn(rng) * sigma[k];
      }
      const clamped = clampGenome(sample);
      candidates.push({ genome: clamped, metrics: evaluateGenome(clamped) });
    }

    candidates.sort((a, b) => b.metrics.fitness - a.metrics.fitness);
    if (candidates[0].metrics.fitness > bestMetrics.fitness) {
      bestMetrics = candidates[0].metrics;
      bestGenome = { ...candidates[0].genome };
    }

    // Recombine top-ELITES with rank weights
    const weights = [0.46, 0.28, 0.16, 0.1];
    const nextMean = { ...mean };
    for (const k of POLICY_KEYS) {
      let weightedSum = 0;
      for (let e = 0; e < ELITES; e++) {
        weightedSum += candidates[e].genome[k] * weights[e];
      }
      nextMean[k] = weightedSum;

      // Adapt diagonal covariance sigma from elite spread + gentle cooling
      let varSum = 0;
      for (let e = 0; e < ELITES; e++) {
        const diff = candidates[e].genome[k] - mean[k];
        varSum += weights[e] * diff * diff;
      }
      const span = AI_POLICY_BOUNDS[k].max - AI_POLICY_BOUNDS[k].min;
      const empStd = Math.sqrt(varSum);
      sigma[k] = clamp(sigma[k] * 0.78 + empStd * 0.34, span * 0.025, span * 0.28);
    }
    mean = clampGenome(nextMean);

    const gBest = candidates[0].metrics;
    console.log(
      `[GEN ${String(gen).padStart(2, '0')}/${GENERATIONS}] best=${gBest.fitness.toFixed(1)} (allTime=${bestMetrics.fitness.toFixed(1)}) | dry=${gBest.avgLapSec.toFixed(2)}s wet=${gBest.wetAvgLapSec.toFixed(2)}s | pass=${gBest.overtakes} duel=${gBest.duelPassed ? `${gBest.duelPassTimeSec.toFixed(0)}s` : 'NO'} | swbk=${gBest.switchbacks} def=${gBest.defends} | coll=${gBest.collisions} tl=${gBest.trackLimits} cJerk=${gBest.cornerRmsJerk.toFixed(1)} tJerk=${gBest.rmsThrottleJerk.toFixed(2)} apex=${gBest.cornerApexErrM.toFixed(2)}m`,
    );
  }

  console.log('\n=== TRAINING COMPLETE — BEST TRAINED POLICY ===');
  console.log(
    `[FINAL]    fitness=${bestMetrics.fitness.toFixed(1)} (+${(bestMetrics.fitness - baseline.fitness).toFixed(1)}) | dryLap=${bestMetrics.avgLapSec.toFixed(2)}s | wetLap=${bestMetrics.wetAvgLapSec.toFixed(2)}s | wetOff=${bestMetrics.wetOffLineAvgM.toFixed(2)}m | passes=${bestMetrics.overtakes} | duel=${bestMetrics.duelPassed ? `${bestMetrics.duelPassTimeSec.toFixed(1)}s` : 'FAIL'} | swbk=${bestMetrics.switchbacks} dive=${bestMetrics.insideDives} out=${bestMetrics.outsideSweeps} def=${bestMetrics.defends} | sbs=${bestMetrics.sideBySideSec.toFixed(1)}s | coll=${bestMetrics.collisions} tl=${bestMetrics.trackLimits} | jerk=${bestMetrics.rmsLateralJerk.toFixed(2)}`,
  );

  const rounded: Record<string, number> = {};
  for (const k of POLICY_KEYS) {
    rounded[k] = Number(bestGenome[k].toFixed(4));
  }
  console.log('\nTRAINED_AI_POLICY_JSON:');
  console.log(JSON.stringify(rounded, null, 2));
}

main();
