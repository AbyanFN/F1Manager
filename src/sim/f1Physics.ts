import type { CarDamageState, CarPerformanceProfile, FuelMode, PaceMode, RaceFlag, TyreCompound } from '../types';
import type { CornerThermalBias } from './weather';
import { getActivePowertrainPhysicsMods, NEUTRAL_POWERTRAIN_PHYSICS_MODS } from './powertrainProgram';
import { getPracticeCar } from './carSetupAndPractice';
import { confidenceSpeed } from './driverConfidence';
import {
  CAR_WEIGHT_BUILD_META,
  CAR_WEIGHT_MIN_KG,
  NEUTRAL_CAR_WEIGHT_MODS,
  NEUTRAL_GREY_AREA_MODS,
  getActiveCarWeightPhysicsMods,
  getActiveGreyAreaPhysicsMods,
} from './careerState';

export interface TyreThermalWindow {
  optMin: number;
  optMax: number;
  coldGrainC: number;
  hotBlisterC: number;
  baseTargetC: number;
}

/** Realistic Pirelli operating windows & graining/blistering thresholds per compound. */
export const TYRE_THERMAL_MATRIX: Record<TyreCompound, TyreThermalWindow> = {
  SOFT: { optMin: 90, optMax: 102, coldGrainC: 76, hotBlisterC: 106, baseTargetC: 93.5 },
  MEDIUM: { optMin: 95, optMax: 108, coldGrainC: 80, hotBlisterC: 111, baseTargetC: 99.0 },
  HARD: { optMin: 100, optMax: 114, coldGrainC: 84, hotBlisterC: 116, baseTargetC: 104.5 },
  INTER: { optMin: 65, optMax: 85, coldGrainC: 52, hotBlisterC: 94, baseTargetC: 78.0 },
  WET: { optMin: 45, optMax: 65, coldGrainC: 34, hotBlisterC: 78, baseTargetC: 59.0 },
};

export type TyreThermalZone = 'cold' | 'optimal' | 'hot' | 'over';

// GP wear is calibrated per lap. A 100 km Sprint needs the same distance basis
// on short tracks too, otherwise 24 Zandvoort laps cost 24 Bahrain laps of wear.
export function wearReferenceScale(refLapSec: number, trackLengthM: number, sprint: boolean): number {
  return (97.5 / refLapSec) * (sprint ? trackLengthM / 5412 : 1);
}

/** Maps a tyre temperature (°C) to a compound-aware thermal zone for physics & HUD warnings. */
export function getTyreThermalZone(compound: TyreCompound, tempC: number): TyreThermalZone {
  const w = TYRE_THERMAL_MATRIX[compound];
  if (tempC >= w.hotBlisterC) return 'over';
  if (tempC > w.optMax) return 'hot';
  if (tempC < w.optMin) return 'cold';
  return 'optimal';
}

export interface CircuitPhysicsParams {
  trackLengthM: number;
  refLapSec: number;
  gripMult: number;
  cornerBias: CornerThermalBias;
  altitudeHeatBiasC: number;
}

const CORNER_BIAS_OFFSETS: Record<CornerThermalBias, readonly [number, number, number, number]> = {
  FL: [3.6, 0.8, -0.1, -0.3],
  FR: [0.8, 3.6, -0.3, -0.1],
  REAR: [-0.6, -0.4, 2.4, 2.6],
  BALANCED: [1.0, 1.0, 1.0, 1.0],
};

export interface CarPhysicsInput {
  confidenceScore?: number;
  t: number;
  lane: number;
  idealLane: number;
  speedKmh: number;
  accelMs2: number;
  cornerW: number;
  tyre: TyreCompound;
  tyreLife: number;
  paceMode: PaceMode;
  fuelMode: FuelMode;
  inPit: boolean;
  inGarage?: boolean;
  /** Simulated timed laps are independent runs, not 22 cars starting side by side. */
  cleanAir?: boolean;
  /** The scene reports completed flying laps at the painted timing line. */
  sceneTiming?: boolean;
  flag: RaceFlag;
  waterDepthMm: number;
  trackTempC: number;
  airTempC?: number;
  wetSpeedMult: number;
  wetWearMult: number;
  wetTempBias: number;
  damage: CarDamageState;
  dnf: boolean;
  /** Optional Car Development aero/chassis profile (default neutral = 1.0x, v0.3.6 parity). */
  carPerf?: CarPerformanceProfile;
  /** Optional remaining PU condition % (100 = fresh, < 45 derates performance & heats up). */
  puWearPct?: number;
  /** Optional driver adaptability rating (0..100, default 80): speeds out-lap tyre warm-up & cushions weather transitions. */
  adaptability?: number;
  /** True only for the player's cars (isolates player-only Powertrain, Weight & Grey-Area modifiers from AI). */
  isPlayer?: boolean;
}

export interface CarPhysicsSnapshot {
  slipstreamKmh: number;
  dirtyAirLossPct: number;
  graining: number;
  blistering: number;
  marblesPenaltySec: number;
  fuelKg: number;
  fuelBurnPerLap: number;
  liftAndCoast: boolean;
  outLapWarmup: number;
  cornerTemps: [number, number, number, number]; // FL, FR, RL, RR
  carcassTemp: number;
  brakeTemp: number;
  puTemp: number;
  speedMultiplier: number;
  wearMultiplier: number;
}

export interface TrackEnvSnapshot {
  rubberPct: number;
  gripFactor: number;
  airTempC: number;
  trackTempC: number;
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * clamp(t, 0, 1);

const NEUTRAL_CAR_PERF: CarPerformanceProfile = {
  lowSpeedCorner: 1,
  highSpeedDownforce: 1,
  straightTopSpeed: 1,
  dirtyAirTolerance: 1,
  coolingEfficiency: 1,
  tyrePreservation: 1,
};

/** Share of speed lost to tyre wear. Below 34% life the tyre falls off a cliff. */
export function tyreLifePenalty(life: number): number {
  if (life >= 70) return (100 - life) * 0.00018;
  if (life >= 34) return 30 * 0.00018 + (70 - life) * 0.00042;
  return 30 * 0.00018 + 36 * 0.00042 + (34 - life) * 0.00195;
}

export function createF1Physics(carCount: number, trackLengthM = 5412) {
  let trackLenM = trackLengthM > 0 ? trackLengthM : 5412;
  let circuitRefLapSec = clamp(97.5 * (trackLenM / 5412), 55, 140);
  let circuitGripMult = 1.0;
  let circuitCornerBias: CornerThermalBias = 'BALANCED';
  let circuitAltitudeHeatBiasC = 0;
  let prevWaterDepthMm = -1;
  let waterChangeRateMmPerSec = 0;
  const carThermalInit = new Uint8Array(carCount);

  const computeGripFactor = (rubberPct: number) =>
    (0.988 + (rubberPct / 100) * 0.030) * circuitGripMult;

  const states: CarPhysicsSnapshot[] = Array.from({ length: carCount }, () => ({
    slipstreamKmh: 0,
    dirtyAirLossPct: 0,
    graining: 0,
    blistering: 0,
    marblesPenaltySec: 0,
    fuelKg: 108,
    fuelBurnPerLap: 1.82,
    liftAndCoast: false,
    outLapWarmup: 0,
    cornerTemps: [88, 90, 87, 89],
    carcassTemp: 89,
    brakeTemp: 360,
    puTemp: 99,
    speedMultiplier: 1,
    wearMultiplier: 1,
  }));

  const env: TrackEnvSnapshot = {
    rubberPct: 18,
    gripFactor: computeGripFactor(18),
    airTempC: 24.4,
    trackTempC: 39.7,
  };

  function reset() {
    prevWaterDepthMm = -1;
    waterChangeRateMmPerSec = 0;
    carThermalInit.fill(0);
    env.rubberPct = 18;
    env.gripFactor = computeGripFactor(18);
    env.airTempC = 24.4;
    env.trackTempC = 39.7;
    for (const s of states) {
      s.slipstreamKmh = 0;
      s.dirtyAirLossPct = 0;
      s.graining = 0;
      s.blistering = 0;
      s.marblesPenaltySec = 0;
      s.fuelKg = 108;
      s.fuelBurnPerLap = 1.82;
      s.liftAndCoast = false;
      s.outLapWarmup = 0;
      s.cornerTemps = [86, 88, 85, 87];
      s.carcassTemp = 87;
      s.brakeTemp = 340;
      s.puTemp = 98;
      s.speedMultiplier = 1;
      s.wearMultiplier = 1;
    }
  }

  function setCircuitParams(params: Partial<CircuitPhysicsParams>) {
    if (params.trackLengthM !== undefined && params.trackLengthM > 0) {
      trackLenM = params.trackLengthM;
    }
    if (params.refLapSec !== undefined && params.refLapSec > 0) {
      circuitRefLapSec = params.refLapSec;
    }
    if (params.gripMult !== undefined && params.gripMult > 0) {
      circuitGripMult = params.gripMult;
    }
    if (params.cornerBias !== undefined) {
      circuitCornerBias = params.cornerBias;
    }
    if (params.altitudeHeatBiasC !== undefined) {
      circuitAltitudeHeatBiasC = params.altitudeHeatBiasC;
    }
    env.gripFactor = computeGripFactor(env.rubberPct);
  }

  function onPitComplete(carIdx: number, compound: TyreCompound) {
    const s = states[carIdx];
    if (!s) return;
    carThermalInit[carIdx] = 1;
    s.graining = 0;
    s.blistering = 0;
    s.marblesPenaltySec = 0;
    s.outLapWarmup = 1.0;
    const cold =
      compound === 'WET' ? 44 : compound === 'INTER' ? 54 : compound === 'SOFT' ? 74 : 76;
    s.carcassTemp = cold;
    s.cornerTemps[0] = cold;
    s.cornerTemps[1] = cold + 1;
    s.cornerTemps[2] = cold - 1;
    s.cornerTemps[3] = cold;
  }

  function step(simDt: number, inputs: CarPhysicsInput[]) {
    if (simDt <= 0) return;
    for (let i = 0; i < Math.min(states.length, inputs.length); i++) {
      getPracticeCar(i)?.prepare(inputs[i], states[i], simDt);
    }
    stepBase(simDt, inputs);
    for (let i = 0; i < Math.min(states.length, inputs.length); i++) {
      getPracticeCar(i)?.apply(states[i], simDt);
    }
  }

  function stepBase(simDt: number, inputs: CarPhysicsInput[]) {
    if (simDt <= 0) return;

    const anyGreen = inputs.some((x) => !x.inPit && !x.dnf && x.speedKmh > 60 && x.flag === 'GREEN');
    const avgWater = inputs.length > 0 ? inputs[0].waterDepthMm : 0;
    if (prevWaterDepthMm < 0) {
      prevWaterDepthMm = avgWater;
      waterChangeRateMmPerSec = 0;
    } else {
      const instRate = Math.abs(avgWater - prevWaterDepthMm) / Math.max(0.05, simDt);
      if (instRate > waterChangeRateMmPerSec) {
        waterChangeRateMmPerSec = lerp(waterChangeRateMmPerSec, instRate, clamp(simDt * 0.85, 0.15, 1));
      } else {
        waterChangeRateMmPerSec = lerp(waterChangeRateMmPerSec, instRate, clamp(simDt * 0.18, 0, 1));
      }
      prevWaterDepthMm = avgWater;
    }
    const avgTrackT = inputs.length > 0 ? inputs[0].trackTempC : 39.5;
    env.trackTempC = avgTrackT;
    if (inputs.length > 0 && inputs[0].airTempC !== undefined) {
      env.airTempC = inputs[0].airTempC;
    }
    if (anyGreen) {
      if (avgWater > 0.3) {
        // Rain gradually washes away laid track rubber
        env.rubberPct = clamp(env.rubberPct - avgWater * 0.045 * simDt, 12, 100);
      } else {
        // Track evolution: green 18% -> rubbered-in 100% over race distance
        env.rubberPct = clamp(env.rubberPct + 0.016 * simDt, 18, 100);
      }
    }
    env.gripFactor = computeGripFactor(env.rubberPct);

    const n = Math.min(states.length, inputs.length);
    for (let i = 0; i < n; i++) {
      const inp = inputs[i];
      const s = states[i];
      const perf = inp.carPerf ?? NEUTRAL_CAR_PERF;
      const puWear = inp.puWearPct ?? 100;
      // Player-only modifiers (Powertrain, Car Weight, Grey-Area) must NEVER leak onto AI cars even when AI sends `carPerf`.
      const isPlayerCar = inp.isPlayer !== undefined ? inp.isPlayer : (inp.carPerf !== undefined && i < 2);
      const ptMods = isPlayerCar ? getActivePowertrainPhysicsMods() : NEUTRAL_POWERTRAIN_PHYSICS_MODS;
      const wMods = isPlayerCar ? getActiveCarWeightPhysicsMods() : NEUTRAL_CAR_WEIGHT_MODS;
      // Rivals run the standard build. Only an explicitly lighter chassis gets the mass advantage.
      const wKg = !isPlayerCar ? (inp.carPerf ? CAR_WEIGHT_BUILD_META.STANDARD.baseKg : CAR_WEIGHT_MIN_KG)
        : i === 0 ? wMods.car1Kg : i === 1 ? wMods.car2Kg : CAR_WEIGHT_MIN_KG;
      const weightMult = 1 - (Math.max(0, wKg - CAR_WEIGHT_MIN_KG) / 3) * (0.1 / 90);
      const greyMods = isPlayerCar ? getActiveGreyAreaPhysicsMods() : NEUTRAL_GREY_AREA_MODS;
      const greyGainSec = !isPlayerCar ? 0 : i === 0 ? greyMods.car1LapGainSec : i === 1 ? greyMods.car2LapGainSec : 0;
      const greyAreaMult = 1 + Math.max(0, greyGainSec) / 90;

      if (inp.inGarage || inp.dnf || inp.flag === 'PRE_START' || inp.flag === 'RED') {
        s.slipstreamKmh = 0;
        s.dirtyAirLossPct = 0;
        s.speedMultiplier = inp.dnf ? 0 : 1;
        s.wearMultiplier = 0;
        continue;
      }

      // 1. Slipstream (tow on straights) & Dirty Air (downforce loss in corners)
      let closestWakeM = Infinity;
      if (!inp.inPit && !inp.cleanAir) {
        for (let j = 0; j < n; j++) {
          if (j === i || inputs[j].inPit || inputs[j].dnf) continue;
          let dT = inputs[j].t - inp.t;
          if (dT > 0.5) dT -= 1;
          if (dT < -0.5) dT += 1;
          const dm = dT * trackLenM;
          if (dm >= 5 && dm <= 42 && Math.abs(inputs[j].lane - inp.lane) < 2.9) {
            if (dm < closestWakeM) closestWakeM = dm;
          }
        }
      }

      if (closestWakeM < Infinity && inp.speedKmh > 175) {
        // Peak tow ~11.5 km/h between 10m and 24m behind lead car
        const towFactor =
          closestWakeM < 24
            ? clamp((closestWakeM - 4) / 14, 0.35, 1)
            : clamp((42 - closestWakeM) / 18, 0, 1);
        s.slipstreamKmh = 11.5 * towFactor * (1 - inp.cornerW * 0.65);
      } else {
        s.slipstreamKmh = lerp(s.slipstreamKmh, 0, simDt * 2.5);
      }

      if (closestWakeM <= 34 && inp.cornerW > 0.18) {
        const wakeIntensity = clamp((34 - closestWakeM) / 28, 0, 1);
        s.dirtyAirLossPct =
          (18 * wakeIntensity * clamp(inp.cornerW * 1.15, 0, 1)) / Math.max(0.85, perf.dirtyAirTolerance);
      } else {
        s.dirtyAirLossPct = lerp(s.dirtyAirLossPct, 0, simDt * 3.0);
      }

      // 2. Offline Marbles (dry/damp > 4.3m off-line) & Wet-Weather Off-Rubber Grip Physics
      const offLineDist = Math.abs(inp.lane - inp.idealLane);
      if (
        !inp.inPit &&
        inp.waterDepthMm < 0.7 &&
        env.rubberPct > 28 &&
        offLineDist > 4.3 &&
        inp.speedKmh > 60
      ) {
        s.marblesPenaltySec = 2.8;
      } else if (s.marblesPenaltySec > 0) {
        s.marblesPenaltySec = Math.max(0, s.marblesPenaltySec - simDt);
      }

      // In rain, polished rubbered dry line becomes slick while rough off-line tarmac (1.4m..3.7m) grants real grip!
      let wetLineBonus = 0;
      if (inp.waterDepthMm >= 0.55 && inp.cornerW > 0.2) {
        const wetStrength = clamp((inp.waterDepthMm - 0.55) / 1.8, 0.25, 1);
        const rubberGrease = clamp((env.rubberPct - 15) / 70, 0.25, 1);
        if (offLineDist >= 1.35 && offLineDist <= 3.75) {
          wetLineBonus = 0.019 * wetStrength * inp.cornerW;
        } else if (offLineDist < 1.15) {
          wetLineBonus = -0.018 * wetStrength * rubberGrease * inp.cornerW;
        }
      }

      // 3. Lift-and-Coast (LiCo), Fuel Mode, Brake & PU Thermal Management
      const thermalWin = TYRE_THERMAL_MATRIX[inp.tyre];
      if (carThermalInit[i] === 0) {
        carThermalInit[i] = 1;
        if (s.carcassTemp === 87) {
          const startT = thermalWin.optMin + (thermalWin.optMax - thermalWin.optMin) * 0.45;
          s.carcassTemp = startT;
          s.cornerTemps[0] = startT - 0.5;
          s.cornerTemps[1] = startT + 0.5;
          s.cornerTemps[2] = startT - 0.3;
          s.cornerTemps[3] = startT + 0.3;
        }
      }

      s.liftAndCoast =
        !inp.inPit &&
        (inp.fuelMode === 'CONSERVE' ||
          inp.paceMode === 'CONSERVE' ||
          s.puTemp > 116 ||
          s.brakeTemp > 840);

      const fuelMapBurn =
        inp.fuelMode === 'CONSERVE' ? 1.32 : inp.fuelMode === 'PUSH' ? 2.08 : 1.78;
      const paceFuelDelta = inp.paceMode === 'PUSH' ? 0.12 : inp.paceMode === 'CONSERVE' ? -0.1 : 0;
      const distScale = clamp(trackLenM / 5412, 0.58, 1.4);
      const burnKgPerLap =
        clamp(
          s.liftAndCoast ? Math.min(1.42, fuelMapBurn + paceFuelDelta) : fuelMapBurn + paceFuelDelta,
          1.15,
          2.3,
        ) * distScale;
      s.fuelBurnPerLap = burnKgPerLap;
      if (!inp.inPit && inp.speedKmh > 25) {
        // Real F1 fuel burn scales with active circuit refLapSec & throttle load (SC/wet burn proportionally less)
        const wetFuelSave = 1 - clamp(inp.waterDepthMm / 3.5, 0, 1) * 0.14;
        const refKmh = clamp((trackLenM / circuitRefLapSec) * 3.6 * 1.025, 130, 270);
        const speedLoad = clamp(inp.speedKmh / refKmh, 0.45, 1.12);
        // TASK-05 Fuel Efficiency: konsumsi & massa bensin efektif diskalakan (lebih irit = lebih ringan).
        s.fuelKg = Math.max(
          0.5,
          s.fuelKg -
            (burnKgPerLap / circuitRefLapSec) * wetFuelSave * speedLoad * ptMods.fuelBurnMult * simDt,
        );
      }

      // 4. Brake, PU & 4-Corner Tyre Thermal Dynamics
      const airTempC = inp.airTempC ?? env.airTempC;
      const airTempBias = (airTempC - 22) * 0.35 + circuitAltitudeHeatBiasC;
      const coolingDelta = (1 - perf.coolingEfficiency) * 18;

      const brkLoad = inp.accelMs2 < -1 ? clamp(-inp.accelMs2 / 35, 0, 1) : 0;
      const targetBrake =
        310 +
        brkLoad * 520 +
        (inp.paceMode === 'PUSH' ? 55 : 0) -
        (s.liftAndCoast ? 85 : 0) +
        airTempBias * 2.5 +
        coolingDelta * 3.0;
      s.brakeTemp = lerp(s.brakeTemp, targetBrake, clamp(simDt * 0.6, 0, 1));

      const sidepodHeat = (100 - inp.damage.sidepods) * 0.16;
      const fuelHeat = inp.fuelMode === 'PUSH' ? 5 : inp.fuelMode === 'CONSERVE' ? -5 : 0;
      const targetPu =
        96 +
        (inp.paceMode === 'PUSH' ? 14 : inp.paceMode === 'STANDARD' ? 7 : 1) +
        (closestWakeM < 25 ? 4 : 0) +
        sidepodHeat +
        fuelHeat -
        (s.liftAndCoast ? 6 : 0) +
        (puWear < 45 ? (45 - puWear) * 0.25 : 0) +
        airTempBias +
        coolingDelta +
        // TASK-05 Thermal Durability: target suhu PU lebih rendah saat mesin in-house dingin.
        ptMods.puTempBiasC;
      s.puTemp = lerp(s.puTemp, targetPu, clamp(simDt * 0.25, 0, 1));

      // Out-lap tyre warm-up decay (~35s racing, scaled by driver adaptability)
      const adapt = clamp(inp.adaptability ?? 80, 0, 100);
      if (!inp.inPit && s.outLapWarmup > 0 && inp.speedKmh > 70) {
        const warmupAdaptMult = clamp(1 + (adapt - 80) * 0.0048, 0.72, 1.15);
        s.outLapWarmup = Math.max(
          0,
          s.outLapWarmup - (simDt / 35) * (inp.paceMode === 'PUSH' ? 1.35 : 1) * warmupAdaptMult,
        );
      }

      const trackTempBias = (inp.trackTempC - 32) * 0.38;
      const warmupDrop = inp.tyre === 'WET' ? 7 : inp.tyre === 'INTER' ? 10 : 15;
      const baseTarget =
        thermalWin.baseTargetC +
        trackTempBias +
        (inp.paceMode === 'PUSH' ? 8.0 : inp.paceMode === 'STANDARD' ? 0 : -6.5) +
        inp.wetTempBias -
        s.outLapWarmup * warmupDrop;

      // Circuit-specific 4-corner thermal bias (FL/FR/REAR/BALANCED) updated in-place (0 GC allocs)
      const bias = CORNER_BIAS_OFFSETS[circuitCornerBias];
      const dirtyHeat = (s.dirtyAirLossPct / 18) * 4.5;
      const cornerHeat = inp.cornerW * 3.0;
      const frontLoadHeat = dirtyHeat + cornerHeat + brkLoad * 3.4;
      const tracLoad = inp.accelMs2 > 1 ? clamp(inp.accelMs2 / 14, 0, 1) : 0;
      const rearDriveHeat = tracLoad * 2.4 + (inp.paceMode === 'PUSH' ? 2.2 : 0) + cornerHeat * 0.5;
      const thRate = clamp(simDt * 0.18, 0, 1);
      s.cornerTemps[0] = lerp(s.cornerTemps[0], baseTarget + bias[0] + frontLoadHeat, thRate);
      s.cornerTemps[1] = lerp(s.cornerTemps[1], baseTarget + bias[1] + frontLoadHeat, thRate);
      s.cornerTemps[2] = lerp(s.cornerTemps[2], baseTarget + bias[2] + rearDriveHeat, thRate);
      s.cornerTemps[3] = lerp(s.cornerTemps[3], baseTarget + bias[3] + rearDriveHeat, thRate);
      const avgSurf = (s.cornerTemps[0] + s.cornerTemps[1] + s.cornerTemps[2] + s.cornerTemps[3]) * 0.25;
      s.carcassTemp = lerp(s.carcassTemp, avgSurf, clamp(simDt * 0.14, 0, 1));

      // 5. Tyre Graining (pushing hard below compound coldGrainC / heavy dirty air on dry-inter)
      if (!inp.inPit && inp.speedKmh > 60) {
        const isCold = s.carcassTemp < thermalWin.coldGrainC;
        const dirtyGrain = inp.tyre !== 'WET' && s.dirtyAirLossPct > 12;
        if ((isCold && inp.paceMode !== 'CONSERVE') || dirtyGrain) {
          const build = (isCold ? 0.22 : 0.14) * (inp.paceMode === 'PUSH' ? 1.35 : 1);
          s.graining = clamp(s.graining + build * simDt * 3.5, 0, 100);
        } else if (
          s.carcassTemp >= thermalWin.optMin &&
          s.carcassTemp <= thermalWin.optMax &&
          s.graining > 0
        ) {
          // Optimal temperature window clears graining cleanly
          s.graining = Math.max(0, s.graining - 0.42 * simDt * 3.5);
        }

        // 6. Tyre Blistering (compound-specific hotBlisterC threshold)
        if (s.carcassTemp > thermalWin.hotBlisterC) {
          s.blistering = clamp(
            s.blistering + 0.22 * (s.carcassTemp - thermalWin.hotBlisterC) * simDt,
            0,
            100,
          );
        } else if (s.carcassTemp <= thermalWin.optMax && s.blistering > 0) {
          s.blistering = Math.max(0, s.blistering - 0.06 * simDt);
        }
      }

      // 7. 3-Phase Pirelli Degradation Curve, compound pace, wet weather & component damage
      const cmpdBonus =
        inp.tyre === 'SOFT'
          ? 1.0135
          : inp.tyre === 'MEDIUM'
            ? 1.0
            : inp.tyre === 'HARD'
              ? 0.9895
              : inp.tyre === 'INTER'
                ? 0.992
                : 0.978;

      const lifePenalty = tyreLifePenalty(inp.tyreLife);

      // TASK-05 Fuel Efficiency: massa bensin efektif = fuelKg * fuelBurnMult (mesin irit = start lebih ringan).
      const fuelBonus = (54 - s.fuelKg * ptMods.fuelBurnMult) * 0.00028; // full tank slightly slower -> lighter end of race
      const dirtyPenalty = (s.dirtyAirLossPct / 18) * 0.018 * inp.cornerW;
      const grainPenalty = (s.graining / 100) * 0.018;
      const blisterPenalty = (s.blistering / 100) * 0.026;
      const marblePenalty = s.marblesPenaltySec > 0 ? 0.012 : 0;
      const warmupPenalty = s.outLapWarmup * 0.018;
      const crossover =
        inp.waterDepthMm >= 0.25 && inp.waterDepthMm <= 1.5
          ? 0.35 + 0.65 * Math.sin(((inp.waterDepthMm - 0.25) / 1.25) * Math.PI)
          : 0;
      const rapidChange = clamp(waterChangeRateMmPerSec / 0.025, 0, 1);
      const wxTransIntensity = inp.inPit ? 0 : Math.max(crossover, rapidChange);
      const weatherTransPenalty =
        wxTransIntensity > 0 ? wxTransIntensity * clamp((100 - adapt) * 0.00016, 0, 0.011) : 0;
      const licoTrim = s.liftAndCoast && inp.cornerW < 0.25 ? 0.008 : 0;

      // Car Component Damage Penalties (Green -> negligible, Red -> urgent pit/loss)
      const aeroDmg =
        ((100 - inp.damage.frontWing) * 0.0009 + (100 - inp.damage.floor) * 0.0008) * inp.cornerW +
        (100 - inp.damage.rearWing) * 0.00055 * (1 - inp.cornerW);
      const mechDmg =
        ((100 - inp.damage.suspension) * 0.0008 + (100 - inp.damage.powerUnit) * 0.00075) * wMods.mechDmgMult;

      const fuelModeMult = inp.fuelMode === 'PUSH' ? 1.008 : inp.fuelMode === 'CONSERVE' ? 0.992 : 1.0;

      // Compound-specific operating window grip bonus / out-of-window penalty
      const thermalGripDelta =
        s.carcassTemp < thermalWin.optMin
          ? -clamp((thermalWin.optMin - s.carcassTemp) / 22, 0, 1) * 0.012
          : s.carcassTemp > thermalWin.optMax
            ? -clamp((s.carcassTemp - thermalWin.optMax) / 18, 0, 1) * 0.014
            : 0.0025;

      const rawMult =
        env.gripFactor *
        cmpdBonus *
        fuelModeMult *
        inp.wetSpeedMult *
        (1 + fuelBonus + wetLineBonus + thermalGripDelta) *
        (1 -
          lifePenalty -
          dirtyPenalty -
          grainPenalty -
          blisterPenalty -
          marblePenalty -
          warmupPenalty -
          weatherTransPenalty -
          licoTrim -
          aeroDmg -
          mechDmg);

      // Car Development aero profile & worn PU derate (neutral when optional fields are omitted)
      const cornerPerf =
        inp.cornerW > 0.45
          ? perf.lowSpeedCorner
          : inp.cornerW >= 0.15
            ? perf.highSpeedDownforce
            : perf.straightTopSpeed;
      // TASK-05 packaging compromise: Customer PU Lease -1.5% efektivitas aero (hilang di In-House Lvl 3+).
      const aeroDelta =
        clamp((cornerPerf - 1) * 0.0833, -0.025, 0.025) * (1 - ptMods.packagingPenaltyPct / 100);
      const puDerate = puWear < 45 ? 1 - (45 - puWear) * 0.0012 : 1;
      // TASK-05 ICE Power & MGU-K Hybrid: offset performa PU 2026 (% poin).
      const puPowerMult = 1 + ptMods.powerDeltaPct / 100;

      const confidenceMult = inp.confidenceScore !== undefined && inp.flag === 'GREEN' && !inp.inPit
        ? confidenceSpeed(inp.confidenceScore, getPracticeCar(i)?.reference ?? 95, inp.accelMs2 < -1 && inp.cornerW > .1)
        : 1;
      s.speedMultiplier = clamp(
        rawMult * (1 + aeroDelta) * puDerate * puPowerMult * weightMult * greyAreaMult * confidenceMult,
        0.72,
        1.07,
      );
      const isWetCompound = inp.tyre === 'INTER' || inp.tyre === 'WET';
      const winSpan = Math.max(10, thermalWin.optMax - thermalWin.optMin);
      const baseThermalLoad =
        inp.tyre === 'HARD' ? 0.14 : inp.tyre === 'MEDIUM' ? 0.1 : inp.tyre === 'SOFT' ? 0.04 : 0;
      const thermalLoadWear = isWetCompound
        ? 0
        : baseThermalLoad + clamp((s.carcassTemp - thermalWin.optMin) / winSpan, 0, 1) * 0.08;
      const tempOverheatWear =
        s.carcassTemp > thermalWin.optMax ? (s.carcassTemp - thermalWin.optMax) * 0.03 : 0;
      s.wearMultiplier = clamp(
        (((1 +
          thermalLoadWear +
          (s.dirtyAirLossPct / 18) * 0.18 +
          (s.blistering / 100) * 0.25 +
          (s.graining / 100) * 0.12 +
          tempOverheatWear) *
          inp.wetWearMult) /
          (0.85 + perf.tyrePreservation * 0.15)) *
          wMods.wearMult,
        0.55,
        2.2,
      );
    }
  }

  return {
    reset,
    onPitComplete,
    step,
    getCar: (index: number): CarPhysicsSnapshot => states[index] ?? states[0],
    getTrackEnv: (): TrackEnvSnapshot => env,
    setCircuitParams,
    /** Updates the reference lap length (m) for slipstream/dirty-air distances and infers proportional refLapSec for legacy callers. */
    setTrackLength: (m: number) => {
      const len = m > 0 ? m : 5412;
      setCircuitParams({
        trackLengthM: len,
        refLapSec: clamp(97.5 * (len / 5412), 55, 140),
      });
    },
  };
}
