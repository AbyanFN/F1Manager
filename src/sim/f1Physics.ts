import type { CarDamageState, CarPerformanceProfile, FuelMode, PaceMode, RaceFlag, TyreCompound } from '../types';
import { getActivePowertrainPhysicsMods, NEUTRAL_POWERTRAIN_PHYSICS_MODS } from './powertrainProgram';
import { getPracticeCar } from './carSetupAndPractice';
import { confidenceSpeed } from './driverConfidence';
import {
  CAR_WEIGHT_MIN_KG,
  NEUTRAL_CAR_WEIGHT_MODS,
  NEUTRAL_GREY_AREA_MODS,
  getActiveCarWeightPhysicsMods,
  getActiveGreyAreaPhysicsMods,
} from './careerState';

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
  flag: RaceFlag;
  waterDepthMm: number;
  trackTempC: number;
  wetSpeedMult: number;
  wetWearMult: number;
  wetTempBias: number;
  damage: CarDamageState;
  dnf: boolean;
  /** Optional Car Development aero/chassis profile (default neutral = 1.0x, v0.3.6 parity). */
  carPerf?: CarPerformanceProfile;
  /** Optional remaining PU condition % (100 = fresh, < 45 derates performance & heats up). */
  puWearPct?: number;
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

export function createF1Physics(carCount: number, trackLengthM = 5412) {
  let trackLenM = trackLengthM > 0 ? trackLengthM : 5412;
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
    gripFactor: 0.978,
    airTempC: 24.4,
    trackTempC: 39.7,
  };

  function reset() {
    env.rubberPct = 18;
    env.gripFactor = 0.978;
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

  function onPitComplete(carIdx: number, compound: TyreCompound) {
    const s = states[carIdx];
    if (!s) return;
    s.graining = 0;
    s.blistering = 0;
    s.marblesPenaltySec = 0;
    s.outLapWarmup = 1.0;
    const cold = compound === 'HARD' ? 70 : compound === 'MEDIUM' ? 74 : 78;
    s.carcassTemp = cold;
    s.cornerTemps = [cold, cold + 1, cold - 1, cold];
  }

  function step(simDt: number, inputs: CarPhysicsInput[]) {
    if (simDt <= 0) return;
    for (let i = 0; i < Math.min(2, states.length, inputs.length); i++) {
      getPracticeCar(i)?.prepare(inputs[i], states[i], simDt);
    }
    stepBase(simDt, inputs);
    for (let i = 0; i < Math.min(2, states.length, inputs.length); i++) {
      getPracticeCar(i)?.apply(states[i], simDt);
    }
  }

  function stepBase(simDt: number, inputs: CarPhysicsInput[]) {
    if (simDt <= 0) return;

    const anyGreen = inputs.some((x) => !x.inPit && !x.dnf && x.speedKmh > 60 && x.flag === 'GREEN');
    const avgWater = inputs.length > 0 ? inputs[0].waterDepthMm : 0;
    const avgTrackT = inputs.length > 0 ? inputs[0].trackTempC : 39.5;
    env.trackTempC = avgTrackT;
    if (anyGreen) {
      if (avgWater > 0.3) {
        // Rain gradually washes away laid track rubber
        env.rubberPct = clamp(env.rubberPct - avgWater * 0.045 * simDt, 12, 100);
      } else {
        // Track evolution: green 18% -> rubbered-in 100% over race distance
        env.rubberPct = clamp(env.rubberPct + 0.016 * simDt, 18, 100);
      }
      env.gripFactor = 0.988 + (env.rubberPct / 100) * 0.030;
    }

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
      const wKg = !isPlayerCar ? CAR_WEIGHT_MIN_KG : i === 0 ? wMods.car1Kg : i === 1 ? wMods.car2Kg : CAR_WEIGHT_MIN_KG;
      const weightMult = 1 - (Math.max(0, wKg - CAR_WEIGHT_MIN_KG) / 3) * (0.1 / 90);
      const greyMods = isPlayerCar ? getActiveGreyAreaPhysicsMods() : NEUTRAL_GREY_AREA_MODS;
      const greyGainSec = !isPlayerCar ? 0 : i === 0 ? greyMods.car1LapGainSec : i === 1 ? greyMods.car2LapGainSec : 0;
      const greyAreaMult = 1 + Math.max(0, greyGainSec) / 90;

      if (inp.dnf || inp.flag === 'PRE_START' || inp.flag === 'RED') {
        s.slipstreamKmh = 0;
        s.dirtyAirLossPct = 0;
        s.speedMultiplier = inp.dnf ? 0 : 1;
        s.wearMultiplier = 0;
        continue;
      }

      // 1. Slipstream (tow on straights) & Dirty Air (downforce loss in corners)
      let closestWakeM = Infinity;
      if (!inp.inPit) {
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
      s.liftAndCoast =
        !inp.inPit &&
        (inp.fuelMode === 'CONSERVE' ||
          inp.paceMode === 'CONSERVE' ||
          s.puTemp > 116 ||
          s.brakeTemp > 840);

      const fuelMapBurn =
        inp.fuelMode === 'CONSERVE' ? 1.32 : inp.fuelMode === 'PUSH' ? 2.08 : 1.78;
      const paceFuelDelta = inp.paceMode === 'PUSH' ? 0.12 : inp.paceMode === 'CONSERVE' ? -0.1 : 0;
      const burnKgPerLap = clamp(
        s.liftAndCoast ? Math.min(1.42, fuelMapBurn + paceFuelDelta) : fuelMapBurn + paceFuelDelta,
        1.15,
        2.3,
      );
      s.fuelBurnPerLap = burnKgPerLap;
      if (!inp.inPit && inp.speedKmh > 25) {
        // Real F1 fuel burn scales with throttle load (slower SC/wet laps burn proportionally less fuel)
        const wetFuelSave = 1 - clamp(inp.waterDepthMm / 3.5, 0, 1) * 0.14;
        const speedLoad = clamp(inp.speedKmh / 205, 0.45, 1.12);
        // TASK-05 Fuel Efficiency: konsumsi & massa bensin efektif diskalakan (lebih irit = lebih ringan).
        s.fuelKg = Math.max(
          0.5,
          s.fuelKg - (burnKgPerLap / 97.5) * wetFuelSave * speedLoad * ptMods.fuelBurnMult * simDt,
        );
      }

      // 4. Brake, PU & 4-Corner Tyre Thermal Dynamics
      const brkLoad = inp.accelMs2 < -1 ? clamp(-inp.accelMs2 / 35, 0, 1) : 0;
      const targetBrake =
        310 + brkLoad * 520 + (inp.paceMode === 'PUSH' ? 55 : 0) - (s.liftAndCoast ? 85 : 0);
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
        // TASK-05 Thermal Durability: target suhu PU lebih rendah saat mesin in-house dingin.
        ptMods.puTempBiasC;
      const coolRate = clamp(1 / perf.coolingEfficiency, 0.85, 1.18);
      s.puTemp = lerp(s.puTemp, targetPu, clamp(simDt * 0.25 * coolRate, 0, 1));

      // Out-lap tyre warm-up decay (~35s racing)
      if (!inp.inPit && s.outLapWarmup > 0 && inp.speedKmh > 70) {
        s.outLapWarmup = Math.max(0, s.outLapWarmup - (simDt / 35) * (inp.paceMode === 'PUSH' ? 1.35 : 1));
      }

      const baseTarget =
        (inp.tyre === 'SOFT' ? 94 : inp.tyre === 'MEDIUM' ? 91 : inp.tyre === 'HARD' ? 88 : inp.tyre === 'INTER' ? 79 : 70) +
        (inp.paceMode === 'PUSH' ? 8.0 : inp.paceMode === 'STANDARD' ? 0 : -6.5) +
        inp.wetTempBias -
        s.outLapWarmup * 15;

      // Bahrain: front-left/right work hard under braking & dirty air; rears heat on traction exits
      const dirtyHeat = (s.dirtyAirLossPct / 18) * 4.5;
      const cornerHeat = inp.cornerW * 3.2;
      const tTargets: [number, number, number, number] = [
        baseTarget + 2.0 + dirtyHeat + cornerHeat + brkLoad * 3.5,
        baseTarget + 3.2 + dirtyHeat + cornerHeat + brkLoad * 4.2,
        baseTarget - 0.5 + (inp.paceMode === 'PUSH' ? 2.5 : 0),
        baseTarget + 1.5 + (inp.paceMode === 'PUSH' ? 2.5 : 0),
      ];
      const thRate = clamp(simDt * 0.18 * coolRate, 0, 1);
      for (let c = 0; c < 4; c++) {
        s.cornerTemps[c] = lerp(s.cornerTemps[c], tTargets[c], thRate);
      }
      const avgSurf = (s.cornerTemps[0] + s.cornerTemps[1] + s.cornerTemps[2] + s.cornerTemps[3]) * 0.25;
      s.carcassTemp = lerp(s.carcassTemp, avgSurf, clamp(simDt * 0.14 * coolRate, 0, 1));

      // 5. Tyre Graining (pushing hard on cold tyres / heavy dirty air)
      if (!inp.inPit && inp.speedKmh > 60) {
        if ((s.carcassTemp < 78 && inp.paceMode !== 'CONSERVE') || s.dirtyAirLossPct > 12) {
          const build = (s.carcassTemp < 78 ? 0.22 : 0.14) * (inp.paceMode === 'PUSH' ? 1.35 : 1);
          s.graining = clamp(s.graining + build * simDt * 3.5, 0, 100);
        } else if (s.carcassTemp >= 85 && s.carcassTemp <= 105 && s.graining > 0) {
          // Optimal temperature window clears graining cleanly
          s.graining = Math.max(0, s.graining - 0.42 * simDt * 3.5);
        }

        // 6. Tyre Blistering (carcass overheat > 110°C; cools/stabilizes slightly below 96°C)
        if (s.carcassTemp > 110) {
          s.blistering = clamp(s.blistering + 0.22 * (s.carcassTemp - 110) * simDt, 0, 100);
        } else if (s.carcassTemp < 96 && s.blistering > 0) {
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

      let lifePenalty = 0;
      if (inp.tyreLife >= 70) {
        lifePenalty = (100 - inp.tyreLife) * 0.00018;
      } else if (inp.tyreLife >= 34) {
        lifePenalty = 30 * 0.00018 + (70 - inp.tyreLife) * 0.00042;
      } else {
        lifePenalty = 30 * 0.00018 + 36 * 0.00042 + (34 - inp.tyreLife) * 0.00195;
      }

      // TASK-05 Fuel Efficiency: massa bensin efektif = fuelKg * fuelBurnMult (mesin irit = start lebih ringan).
      const fuelBonus = (54 - s.fuelKg * ptMods.fuelBurnMult) * 0.00028; // full tank slightly slower -> lighter end of race
      const dirtyPenalty = (s.dirtyAirLossPct / 18) * 0.018 * inp.cornerW;
      const grainPenalty = (s.graining / 100) * 0.018;
      const blisterPenalty = (s.blistering / 100) * 0.026;
      const marblePenalty = s.marblesPenaltySec > 0 ? 0.012 : 0;
      const warmupPenalty = s.outLapWarmup * 0.018;
      const licoTrim = s.liftAndCoast && inp.cornerW < 0.25 ? 0.008 : 0;

      // Car Component Damage Penalties (Green -> negligible, Red -> urgent pit/loss)
      const aeroDmg =
        ((100 - inp.damage.frontWing) * 0.0009 + (100 - inp.damage.floor) * 0.0008) * inp.cornerW +
        (100 - inp.damage.rearWing) * 0.00055 * (1 - inp.cornerW);
      const mechDmg =
        ((100 - inp.damage.suspension) * 0.0008 + (100 - inp.damage.powerUnit) * 0.00075) * wMods.mechDmgMult;

      const fuelModeMult = inp.fuelMode === 'PUSH' ? 1.008 : inp.fuelMode === 'CONSERVE' ? 0.992 : 1.0;

      const rawMult =
        env.gripFactor *
        cmpdBonus *
        fuelModeMult *
        inp.wetSpeedMult *
        (1 + fuelBonus + wetLineBonus) *
        (1 -
          lifePenalty -
          dirtyPenalty -
          grainPenalty -
          blisterPenalty -
          marblePenalty -
          warmupPenalty -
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
      const tempOverheatWear = s.carcassTemp > 106 ? (s.carcassTemp - 106) * 0.025 : 0;
      s.wearMultiplier = clamp(
        (((1 +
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
    /** Updates the reference lap length (m) for slipstream/dirty-air distances when the circuit changes. */
    setTrackLength: (m: number) => {
      trackLenM = m > 0 ? m : 5412;
    },
  };
}
