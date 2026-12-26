import type { TyreCompound, WeatherCondition } from '../types';

export type CornerThermalBias = 'FL' | 'FR' | 'REAR' | 'BALANCED';

export interface CircuitSurfaceProfile {
  abrasionMult: number;
  gripMult: number;
  cornerBias: CornerThermalBias;
  altitudeHeatBiasC: number;
}

export interface CircuitClimate {
  id: string;
  circuitName: string;
  country: string;
  baseAirTempC: number;
  baseTrackTempC: number;
  baseWindKmh: number;
  /** Asphalt tyre abrasiveness multiplier (1.0 = average; Bahrain 1.28, Jeddah 0.80, Monaco 0.72). */
  abrasionMult: number;
  /** Base dry surface grip multiplier (1.0 = average; smooth street circuits start greener). */
  gripMult: number;
  /** Dominant 4-corner tyre thermal load bias based on circuit direction & layout. */
  cornerBias: CornerThermalBias;
  /** Optional cooling penalty (°C added to PU/brake targets) at high-altitude circuits (e.g. Mexico +7°C). */
  altitudeHeatBiasC?: number;
  weights: Record<WeatherCondition, number>; // probability weights
}

const CIRCUIT_CLIMATES: Record<string, CircuitClimate> = {
  bahrain: {
    id: 'bahrain',
    circuitName: 'BAHRAIN INTL CIRCUIT',
    country: 'BAHRAIN (DESERT · TWILIGHT)',
    baseAirTempC: 24.0,
    baseTrackTempC: 30.5, // twilight drop in Sakhir
    baseWindKmh: 20, // gusty desert sand wind
    abrasionMult: 1.28, // notoriously abrasive granite aggregate
    gripMult: 1.02,
    cornerBias: 'REAR',
    weights: { CLEAR: 0.84, CLOUDY: 0.13, LIGHT_RAIN: 0.025, HEAVY_RAIN: 0.005 },
  },
  silverstone: {
    id: 'silverstone',
    circuitName: 'SILVERSTONE',
    country: 'UK (MARITIME)',
    baseAirTempC: 18.0,
    baseTrackTempC: 26.5,
    baseWindKmh: 25,
    abrasionMult: 1.22, // high-speed lateral load (Maggotts-Becketts-Chapel)
    gripMult: 1.03,
    cornerBias: 'FL',
    weights: { CLEAR: 0.28, CLOUDY: 0.36, LIGHT_RAIN: 0.26, HEAVY_RAIN: 0.10 },
  },
  spa: {
    id: 'spa',
    circuitName: 'SPA-FRANCORCHAMPS',
    country: 'BELGIUM (ARDENNES)',
    baseAirTempC: 16.5,
    baseTrackTempC: 24.0,
    baseWindKmh: 21,
    abrasionMult: 1.14,
    gripMult: 1.01,
    cornerBias: 'BALANCED',
    weights: { CLEAR: 0.22, CLOUDY: 0.36, LIGHT_RAIN: 0.26, HEAVY_RAIN: 0.16 },
  },
  monza: {
    id: 'monza',
    circuitName: 'AUTODROMO NAZIONALE MONZA',
    country: 'ITALY (LOMBARDY)',
    baseAirTempC: 27.0,
    baseTrackTempC: 42.5,
    baseWindKmh: 10,
    abrasionMult: 0.90, // newly resurfaced low-deg high-speed park
    gripMult: 1.01,
    cornerBias: 'REAR',
    weights: { CLEAR: 0.68, CLOUDY: 0.22, LIGHT_RAIN: 0.08, HEAVY_RAIN: 0.02 },
  },
  singapore: {
    id: 'singapore',
    circuitName: 'MARINA BAY',
    country: 'SINGAPORE (TROPICAL · NIGHT)',
    baseAirTempC: 29.5,
    baseTrackTempC: 34.0, // humid night heat
    baseWindKmh: 11,
    abrasionMult: 0.88,
    gripMult: 0.96,
    cornerBias: 'REAR',
    weights: { CLEAR: 0.36, CLOUDY: 0.30, LIGHT_RAIN: 0.21, HEAVY_RAIN: 0.13 },
  },
  melbourne: {
    id: 'melbourne',
    circuitName: 'ALBERT PARK',
    country: 'AUSTRALIA (TEMPERATE)',
    baseAirTempC: 20.5,
    baseTrackTempC: 29.5,
    baseWindKmh: 21, // lakeside breeze
    abrasionMult: 1.08, // real dry races run 1.6-2.1 stops/car
    gripMult: 0.98,
    cornerBias: 'FL',
    weights: { CLEAR: 0.44, CLOUDY: 0.34, LIGHT_RAIN: 0.17, HEAVY_RAIN: 0.05 },
  },
  shanghai: {
    id: 'shanghai',
    circuitName: 'SHANGHAI INTL CIRCUIT',
    country: 'CHINA (HUMID SPRING)',
    baseAirTempC: 18.0,
    baseTrackTempC: 26.5, // cool spring front-graining window
    baseWindKmh: 16,
    abrasionMult: 1.10, // resurfaced high-grip, front-limited
    gripMult: 1.02,
    cornerBias: 'FL',
    weights: { CLEAR: 0.42, CLOUDY: 0.36, LIGHT_RAIN: 0.17, HEAVY_RAIN: 0.05 },
  },
  suzuka: {
    id: 'suzuka',
    circuitName: 'SUZUKA CIRCUIT',
    country: 'JAPAN (COASTAL SPRING)',
    baseAirTempC: 17.0,
    baseTrackTempC: 25.0,
    baseWindKmh: 15,
    abrasionMult: 1.16, // high-energy Esses & Degner
    gripMult: 1.02,
    cornerBias: 'FL',
    weights: { CLEAR: 0.38, CLOUDY: 0.34, LIGHT_RAIN: 0.20, HEAVY_RAIN: 0.08 },
  },
  jeddah: {
    id: 'jeddah',
    circuitName: 'JEDDAH CORNICHE',
    country: 'SAUDI ARABIA (RED SEA · NIGHT)',
    baseAirTempC: 26.0,
    baseTrackTempC: 32.5, // real night race surface ~30-34°C (no solar load)
    baseWindKmh: 16, // steady Red Sea breeze
    abrasionMult: 0.80, // very smooth street asphalt (easy 1-stop, low deg)
    gripMult: 0.97, // green street surface evolves strongly with rubber
    cornerBias: 'FR',
    weights: { CLEAR: 0.86, CLOUDY: 0.12, LIGHT_RAIN: 0.015, HEAVY_RAIN: 0.005 },
  },
  miami: {
    id: 'miami',
    circuitName: 'MIAMI AUTODROME',
    country: 'USA (SUBTROPICAL)',
    baseAirTempC: 28.5,
    baseTrackTempC: 44.0,
    baseWindKmh: 16,
    abrasionMult: 0.92,
    gripMult: 0.97,
    cornerBias: 'REAR',
    weights: { CLEAR: 0.45, CLOUDY: 0.29, LIGHT_RAIN: 0.18, HEAVY_RAIN: 0.08 },
  },
  montreal: {
    id: 'montreal',
    circuitName: 'GILLES VILLENEUVE',
    country: 'CANADA (CONTINENTAL)',
    baseAirTempC: 21.0,
    baseTrackTempC: 31.5,
    baseWindKmh: 14,
    abrasionMult: 0.88, // smooth island track, traction/braking limited
    gripMult: 0.96,
    cornerBias: 'REAR',
    weights: { CLEAR: 0.42, CLOUDY: 0.33, LIGHT_RAIN: 0.18, HEAVY_RAIN: 0.07 },
  },
  monaco: {
    id: 'monaco',
    circuitName: 'CIRCUIT DE MONACO',
    country: 'MONACO (MEDITERRANEAN)',
    baseAirTempC: 23.0,
    baseTrackTempC: 35.0,
    baseWindKmh: 10,
    abrasionMult: 0.72, // lowest tyre wear on calendar
    gripMult: 0.94, // slick city streets
    cornerBias: 'REAR',
    weights: { CLEAR: 0.56, CLOUDY: 0.28, LIGHT_RAIN: 0.13, HEAVY_RAIN: 0.03 },
  },
  barcelona: {
    id: 'barcelona',
    circuitName: 'BARCELONA-CATALUNYA',
    country: 'SPAIN (MEDITERRANEAN HEAT)',
    baseAirTempC: 26.0,
    baseTrackTempC: 44.0, // scorching solar heat, tough on front-left
    baseWindKmh: 14,
    abrasionMult: 1.18,
    gripMult: 1.03,
    cornerBias: 'FL',
    weights: { CLEAR: 0.62, CLOUDY: 0.26, LIGHT_RAIN: 0.09, HEAVY_RAIN: 0.03 },
  },
  austria: {
    id: 'austria',
    circuitName: 'RED BULL RING',
    country: 'AUSTRIA (ALPINE)',
    baseAirTempC: 22.0,
    baseTrackTempC: 38.0, // alpine sun + sudden mountain showers
    baseWindKmh: 13,
    abrasionMult: 1.06,
    gripMult: 1.01,
    cornerBias: 'REAR',
    altitudeHeatBiasC: 2,
    weights: { CLEAR: 0.46, CLOUDY: 0.30, LIGHT_RAIN: 0.17, HEAVY_RAIN: 0.07 },
  },
  hungaroring: {
    id: 'hungaroring',
    circuitName: 'HUNGARORING',
    country: 'HUNGARY (HOT INLAND)',
    baseAirTempC: 27.5,
    baseTrackTempC: 44.5,
    baseWindKmh: 10,
    abrasionMult: 1.04,
    gripMult: 0.99,
    cornerBias: 'BALANCED',
    weights: { CLEAR: 0.54, CLOUDY: 0.28, LIGHT_RAIN: 0.14, HEAVY_RAIN: 0.04 },
  },
  zandvoort: {
    id: 'zandvoort',
    circuitName: 'CIRCUIT ZANDVOORT',
    country: 'NETHERLANDS (NORTH SEA)',
    baseAirTempC: 18.5,
    baseTrackTempC: 27.0,
    baseWindKmh: 26, // strong coastal dune gusts
    abrasionMult: 1.12,
    gripMult: 1.00,
    cornerBias: 'FL',
    weights: { CLEAR: 0.28, CLOUDY: 0.34, LIGHT_RAIN: 0.27, HEAVY_RAIN: 0.11 },
  },
  madrid: {
    id: 'madrid',
    circuitName: 'MADRID STREET CIRCUIT',
    country: 'SPAIN (INLAND HEAT)',
    baseAirTempC: 29.0,
    baseTrackTempC: 43.0,
    baseWindKmh: 12,
    abrasionMult: 0.94,
    gripMult: 0.97,
    cornerBias: 'BALANCED',
    weights: { CLEAR: 0.68, CLOUDY: 0.22, LIGHT_RAIN: 0.08, HEAVY_RAIN: 0.02 },
  },
  baku: {
    id: 'baku',
    circuitName: 'BAKU CITY CIRCUIT',
    country: 'AZERBAIJAN (CASPIAN)',
    baseAirTempC: 24.5,
    baseTrackTempC: 36.5,
    baseWindKmh: 23, // "City of Winds"
    abrasionMult: 0.78,
    gripMult: 0.95,
    cornerBias: 'REAR',
    weights: { CLEAR: 0.60, CLOUDY: 0.26, LIGHT_RAIN: 0.11, HEAVY_RAIN: 0.03 },
  },
  austin: {
    id: 'austin',
    circuitName: 'CIRCUIT OF THE AMERICAS',
    country: 'USA (TEXAS)',
    baseAirTempC: 27.5,
    baseTrackTempC: 41.5,
    baseWindKmh: 16,
    abrasionMult: 1.12, // bumpy thermal deg
    gripMult: 0.99,
    cornerBias: 'FR',
    weights: { CLEAR: 0.54, CLOUDY: 0.28, LIGHT_RAIN: 0.14, HEAVY_RAIN: 0.04 },
  },
  mexico: {
    id: 'mexico',
    circuitName: 'HERMANOS RODRIGUEZ',
    country: 'MEXICO (2,285 M ALTITUDE)',
    baseAirTempC: 22.0,
    baseTrackTempC: 36.5,
    baseWindKmh: 11,
    abrasionMult: 0.84, // low downforce / low grip at altitude
    gripMult: 0.94,
    cornerBias: 'REAR',
    altitudeHeatBiasC: 7,
    weights: { CLEAR: 0.46, CLOUDY: 0.34, LIGHT_RAIN: 0.15, HEAVY_RAIN: 0.05 },
  },
  interlagos: {
    id: 'interlagos',
    circuitName: 'INTERLAGOS',
    country: 'BRAZIL (TROPICAL)',
    baseAirTempC: 23.0,
    baseTrackTempC: 35.0,
    baseWindKmh: 16,
    abrasionMult: 1.06,
    gripMult: 0.99,
    cornerBias: 'FR',
    altitudeHeatBiasC: 2,
    weights: { CLEAR: 0.34, CLOUDY: 0.32, LIGHT_RAIN: 0.23, HEAVY_RAIN: 0.11 },
  },
  lasvegas: {
    id: 'lasvegas',
    circuitName: 'LAS VEGAS STRIP',
    country: 'USA (DESERT · COLD NIGHT)',
    baseAirTempC: 14.0,
    baseTrackTempC: 17.5, // notoriously cold November night asphalt
    baseWindKmh: 12,
    abrasionMult: 0.76, // very smooth & cold (graining/warm-up challenge)
    gripMult: 0.93,
    cornerBias: 'FR',
    weights: { CLEAR: 0.84, CLOUDY: 0.13, LIGHT_RAIN: 0.025, HEAVY_RAIN: 0.005 },
  },
  lusail: {
    id: 'lusail',
    circuitName: 'LUSAIL INTL CIRCUIT',
    country: 'QATAR (DESERT · NIGHT)',
    baseAirTempC: 25.5,
    baseTrackTempC: 31.0,
    baseWindKmh: 16,
    abrasionMult: 1.24, // high-energy sweeping night corners
    gripMult: 1.01,
    cornerBias: 'FL',
    weights: { CLEAR: 0.86, CLOUDY: 0.12, LIGHT_RAIN: 0.015, HEAVY_RAIN: 0.005 },
  },
  yasmarina: {
    id: 'yasmarina',
    circuitName: 'YAS MARINA',
    country: 'ABU DHABI (GULF · TWILIGHT)',
    baseAirTempC: 25.0,
    baseTrackTempC: 30.5,
    baseWindKmh: 12,
    abrasionMult: 0.88,
    gripMult: 0.99,
    cornerBias: 'REAR',
    weights: { CLEAR: 0.85, CLOUDY: 0.12, LIGHT_RAIN: 0.025, HEAVY_RAIN: 0.005 },
  },
};

/** Returns the climate metadata for a given circuit key (falls back to Bahrain). */
export function getCircuitClimate(circuitId: string): CircuitClimate {
  return CIRCUIT_CLIMATES[circuitId] ?? CIRCUIT_CLIMATES.bahrain;
}

/** Returns real-world asphalt abrasiveness, base dry grip, corner thermal bias & altitude heat bias for a given circuit climate key. */
export function getCircuitSurface(circuitId: string): CircuitSurfaceProfile {
  const c = getCircuitClimate(circuitId);
  return {
    abrasionMult: c.abrasionMult,
    gripMult: c.gripMult,
    cornerBias: c.cornerBias,
    altitudeHeatBiasC: c.altitudeHeatBiasC ?? 0,
  };
}

export interface WeatherForecastSlot {
  label: string;
  condition: WeatherCondition;
  rainPct: number;
  waterMm: number;
}

export type WeatherTrend = 'DRYING' | 'STABLE' | 'WETTING';

export interface WeatherSnapshot {
  circuitName: string;
  country: string;
  condition: WeatherCondition;
  rainIntensity: number; // 0..1
  cloudCover: number; // 0..1
  waterDepthMm: number; // 0..4.05 mm
  airTempC: number;
  trackTempC: number;
  windKmh: number;
  recommendedTyre: 'DRY' | 'INTER' | 'WET';
  trend: WeatherTrend;
  lapsToRain: number | null;
  lapsToDry: number | null;
  forecastConfidence: number; // 0..1
  /** Standing water one lap from now; the forecast slots start at two laps. */
  nextLapMm: number;
  forecast: WeatherForecastSlot[];
}

export interface WetTyreFactor {
  speedMult: number;
  wearMult: number;
  tempBias: number;
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * clamp(t, 0, 1);

/** Standing water where inters become faster than slicks, and full wets faster than inters. */
export const INTER_CROSSOVER_MM = 0.85;
export const WET_CROSSOVER_MM = 2.3;

/** Water a dry track sheds by itself; warm asphalt and wind help, falling rain works against it. */
function evaporationRate(rain: number, trackTempC: number, windKmh: number): number {
  return (0.006 + (trackTempC / 42) * 0.01 + (windKmh / 32) * 0.006) * (1 - rain * 0.72);
}

/** Water depth after `sec` seconds of steady rain: the closed form of the live water balance. */
export function waterAfter(depthMm: number, rain: number, trackTempC: number, windKmh: number, sec: number): number {
  const settled = (rain * 0.044 - evaporationRate(rain, trackTempC, windKmh)) / 0.0082;
  return clamp(settled + (depthMm - settled) * Math.exp(-0.0082 * sec), 0, 4.05);
}

/** Speed left on a tyre in this much standing water (1 = slicks on a dry track). */
export function tyreWaterSpeed(tyre: TyreCompound, d: number): number {
  if (tyre === 'INTER') {
    if (d < 0.25) return 0.942;
    if (d <= 2.25) return clamp(0.946 - Math.max(0, d - 0.45) * 0.018, 0.908, 0.946);
    return clamp(0.892 - (d - 2.25) * 0.048, 0.78, 0.892);
  }
  if (tyre === 'WET') {
    if (d < 0.8) return 0.882;
    if (d < 2.0) return 0.904;
    return clamp(0.894 - Math.max(0, d - 2.6) * 0.014, 0.864, 0.894);
  }
  // Slicks cope with a damp line, then start to float once water stands on it.
  if (d < 0.45) return 1;
  return clamp(1 - (d - 0.45) * 0.115 - Math.max(0, d - 0.75) * 0.18, 0.72, 1);
}

const TARGET_RAIN: Record<WeatherCondition, number> = {
  CLEAR: 0,
  CLOUDY: 0.02,
  LIGHT_RAIN: 0.45,
  HEAVY_RAIN: 0.95,
};

const TARGET_CLOUD: Record<WeatherCondition, number> = {
  CLEAR: 0.08,
  CLOUDY: 0.55,
  LIGHT_RAIN: 0.85,
  HEAVY_RAIN: 1.0,
};

const ORDERED_STATES: WeatherCondition[] = ['CLEAR', 'CLOUDY', 'LIGHT_RAIN', 'HEAVY_RAIN'];

export function createWeatherSystem(circuitId = 'bahrain', refLapSec = 92) {
  let climate = CIRCUIT_CLIMATES[circuitId] ?? CIRCUIT_CLIMATES.bahrain;
  let lapSec = Math.max(55, refLapSec * 1.04);
  const totalSlots = 64;

  /** Switches the circuit climate profile (e.g. 'bahrain' -> 'austria') when the career round changes. */
  function setClimate(nextCircuitId: string, nextRefLapSec = 92) {
    lapSec = Math.max(55, nextRefLapSec * 1.04);
    climate = CIRCUIT_CLIMATES[nextCircuitId] ?? CIRCUIT_CLIMATES.bahrain;
  }
  let timeline: WeatherCondition[] = [];
  let forecastNoise: number[] = [];

  let currentCondition: WeatherCondition = 'CLEAR';
  let rainIntensity = 0;
  let cloudCover = 0.08;
  let waterDepthMm = 0;
  let airTempC = climate.baseAirTempC;
  let trackTempC = climate.baseTrackTempC;
  let windKmh = climate.baseWindKmh;
  let tempShift = 0;
  let simClockSec = 0;
  let clockLap = -1;
  let lapClockSec = 0;

  function pickTargetState(): number {
    const r = Math.random();
    const w = climate.weights;
    if (r < w.CLEAR) return 0;
    if (r < w.CLEAR + w.CLOUDY) return 1;
    if (r < w.CLEAR + w.CLOUDY + w.LIGHT_RAIN) return 2;
    return 3;
  }

  function reset() {
    timeline = [];
    forecastNoise = [];
    simClockSec = 0;
    // Continuous Markov weather front progression (CLEAR <-> CLOUDY <-> LIGHT_RAIN <-> HEAVY_RAIN)
    let stateIdx = Math.random() < climate.weights.CLEAR + 0.12 ? 0 : pickTargetState();
    if (stateIdx > 1 && Math.random() < 0.7) stateIdx = 1; // fronts build naturally via clouds first
    let targetIdx = stateIdx;
    let holdLaps = 6 + Math.floor(Math.random() * 7);
    tempShift = (Math.random() - 0.5) * 3.5;

    for (let lap = 0; lap <= totalSlots; lap++) {
      holdLaps--;
      if (holdLaps <= 0 && lap > 2) {
        if (stateIdx === targetIdx) {
          targetIdx = pickTargetState();
          holdLaps = targetIdx >= 2 ? 5 + Math.floor(Math.random() * 8) : 7 + Math.floor(Math.random() * 9);
        }
        if (stateIdx < targetIdx) stateIdx++;
        else if (stateIdx > targetIdx) stateIdx--;
        // Hold intermediate transition state for 2-3 laps for smooth weather build-up/clearing
        if (stateIdx !== targetIdx) holdLaps = 2 + Math.floor(Math.random() * 2);
      }
      timeline.push(ORDERED_STATES[stateIdx]);
      forecastNoise.push((Math.random() - 0.5) * 2); // -1..+1 deterministic radar jitter per lap
    }

    currentCondition = timeline[0] ?? 'CLEAR';
    rainIntensity = TARGET_RAIN[currentCondition];
    cloudCover = TARGET_CLOUD[currentCondition];
    waterDepthMm = currentCondition === 'HEAVY_RAIN' ? 2.4 : currentCondition === 'LIGHT_RAIN' ? 1.0 : 0;
    airTempC = climate.baseAirTempC + tempShift - rainIntensity * 3.2;
    trackTempC = climate.baseTrackTempC + tempShift - cloudCover * 5.5 - rainIntensity * 8.5;
    windKmh = climate.baseWindKmh + (Math.random() - 0.5) * 6;
  }

  reset();

  function step(simDt: number, currentLap: number) {
    const lapIdx = clamp(Math.floor(currentLap), 0, timeline.length - 1);
    currentCondition = timeline[lapIdx];

    if (simDt <= 0) return;
    simClockSec += simDt;
    if (lapIdx !== clockLap) {
      clockLap = lapIdx;
      lapClockSec = 0;
    }
    lapClockSec += simDt;

    const tgtRain = TARGET_RAIN[currentCondition];
    const tgtCloud = TARGET_CLOUD[currentCondition];
    rainIntensity = lerp(rainIntensity, tgtRain, clamp(simDt * 0.045, 0, 1));
    cloudCover = lerp(cloudCover, tgtCloud, clamp(simDt * 0.055, 0, 1));

    // Equilibrium water depth: Light Rain ~1.1-1.6mm (INTER), Heavy Rain ~3.2-3.65mm (WET raceable), rare gust peak ~3.95mm
    const gustPulse = currentCondition === 'HEAVY_RAIN' ? Math.max(0, Math.sin(simClockSec * 0.018)) * 0.014 : 0;
    const accum = rainIntensity * 0.044 + gustPulse;
    const drainage = waterDepthMm * 0.0082;
    const evap = evaporationRate(rainIntensity, trackTempC, windKmh);
    waterDepthMm = clamp(waterDepthMm + (accum - drainage - evap) * simDt, 0, 4.05);

    const tgtAir = climate.baseAirTempC + tempShift - rainIntensity * 3.6;
    const tgtTrack = climate.baseTrackTempC + tempShift - cloudCover * 6.0 - rainIntensity * 9.5;
    const tgtWind = climate.baseWindKmh + rainIntensity * 9 + Math.sin(currentLap * 0.5) * 3.5;

    airTempC = lerp(airTempC, tgtAir, clamp(simDt * 0.02, 0, 1));
    trackTempC = lerp(trackTempC, tgtTrack, clamp(simDt * 0.025, 0, 1));
    windKmh = lerp(windKmh, tgtWind, clamp(simDt * 0.04, 0, 1));
  }

  function getRecommendedTyre(depthMm = waterDepthMm): 'DRY' | 'INTER' | 'WET' {
    if (depthMm >= WET_CROSSOVER_MM) return 'WET';
    if (depthMm >= INTER_CROSSOVER_MM) return 'INTER';
    return 'DRY';
  }

  // Forecast cursor, reused by every snapshot.
  let fcMm = 0;
  let fcRain = 0;

  /** Moves the forecast `sec` ahead under one condition; rain takes about 40 s to build up or fade. */
  function forecastSpan(cond: WeatherCondition, sec: number) {
    if (sec <= 0) return;
    const rain = TARGET_RAIN[cond];
    const track = climate.baseTrackTempC + tempShift - TARGET_CLOUD[cond] * 6.0 - rain * 9.5;
    const wind = climate.baseWindKmh + rain * 9;
    const ramp = Math.min(40, sec);
    const fade = Math.exp(-0.045 * ramp);
    const rampRain = rain + ((fcRain - rain) * (1 - fade)) / (0.045 * ramp);
    fcMm = waterAfter(waterAfter(fcMm, rampRain, track, wind, ramp), rain, track, wind, sec - ramp);
    fcRain = rain + (fcRain - rain) * Math.exp(-0.045 * sec);
  }

  /** The forecast lap from `off - 1` to `off` laps ahead: the rest of one race lap, then part of the next. */
  function forecastLap(lapIdx: number, off: number) {
    const done = clamp(lapClockSec / lapSec, 0, 1);
    forecastSpan(timeline[clamp(lapIdx + off - 1, 0, timeline.length - 1)], (1 - done) * lapSec);
    forecastSpan(timeline[clamp(lapIdx + off, 0, timeline.length - 1)], done * lapSec);
  }

  function getSnapshot(currentLap: number): WeatherSnapshot {
    const lapIdx = clamp(Math.floor(currentLap), 0, timeline.length - 1);
    const offsets = [
      { label: 'NOW', off: 0, unc: 0 },
      { label: '+2L', off: 2, unc: 7 },
      { label: '+5L', off: 5, unc: 15 },
      { label: '+10L', off: 10, unc: 22 },
    ];
    fcMm = waterDepthMm;
    fcRain = rainIntensity;
    let nextLapMm = waterDepthMm;
    let prevOff = 0;
    const forecast: WeatherForecastSlot[] = offsets.map((o, k) => {
      const targetLap = clamp(lapIdx + o.off, 0, timeline.length - 1);
      const trueCond = timeline[targetLap];
      // Step the water estimate lap by lap with the same balance as the live track
      for (let stepLap = prevOff + 1; stepLap <= o.off; stepLap++) {
        forecastLap(lapIdx, stepLap);
        if (stepLap === 1) nextLapMm = fcMm;
      }
      prevOff = o.off;

      // Meteorological uncertainty increases over +2L -> +5L -> +10L horizon
      const jitter = forecastNoise[targetLap] ?? 0;
      const basePct =
        trueCond === 'HEAVY_RAIN'
          ? 91
          : trueCond === 'LIGHT_RAIN'
            ? 68
            : trueCond === 'CLOUDY'
              ? 22
              : 4;
      const rainPct = clamp(Math.round(basePct + (k === 0 ? 0 : jitter * o.unc)), 2, 98);
      // Far radar (+5L/+10L) can occasionally predict uncertain cloud vs light rain
      let shownCond: WeatherCondition = trueCond;
      if (k >= 2 && Math.abs(jitter) > 0.72) {
        if (trueCond === 'CLOUDY' && rainPct > 32) shownCond = 'LIGHT_RAIN';
        else if (trueCond === 'LIGHT_RAIN' && rainPct < 54) shownCond = 'CLOUDY';
      }

      return {
        label: o.label,
        condition: k === 0 ? currentCondition : shownCond,
        rainPct,
        waterMm: k === 0 ? waterDepthMm : fcMm,
      };
    });

    const fNow = forecast[0];
    const fNext = forecast[1];
    const fMid = forecast[2];
    const trend: WeatherTrend =
      fMid.waterMm > fNow.waterMm + 0.35 || (fNow.rainPct < 35 && fNext.rainPct >= 55)
        ? 'WETTING'
        : waterDepthMm > 0.35 && fMid.waterMm < waterDepthMm - 0.3
          ? 'DRYING'
          : 'STABLE';

    let lapsToRain: number | null = null;
    if (waterDepthMm < 0.45 && currentCondition !== 'LIGHT_RAIN' && currentCondition !== 'HEAVY_RAIN') {
      for (let off = 1; off <= 12; off++) {
        const c = timeline[clamp(lapIdx + off, 0, timeline.length - 1)];
        if (c === 'LIGHT_RAIN' || c === 'HEAVY_RAIN') {
          lapsToRain = off;
          break;
        }
      }
    }

    let lapsToDry: number | null = null;
    if (waterDepthMm >= 0.45) {
      fcMm = waterDepthMm;
      fcRain = rainIntensity;
      for (let off = 1; off <= 14; off++) {
        forecastLap(lapIdx, off);
        if (fcMm < 0.5) {
          lapsToDry = off;
          break;
        }
      }
    }

    const forecastConfidence = clamp(0.92 - Math.abs(forecastNoise[lapIdx] ?? 0) * 0.18, 0.68, 0.94);

    return {
      circuitName: climate.circuitName,
      country: climate.country,
      condition: currentCondition,
      rainIntensity,
      cloudCover,
      waterDepthMm,
      airTempC,
      trackTempC,
      windKmh,
      recommendedTyre: getRecommendedTyre(waterDepthMm),
      trend,
      lapsToRain,
      lapsToDry,
      forecastConfidence,
      nextLapMm,
      forecast,
    };
  }

  function getWetTyreFactor(tyre: TyreCompound): WetTyreFactor {
    const d = waterDepthMm;
    if (tyre === 'INTER') {
      if (d < 0.25) return { speedMult: 0.942, wearMult: 2.35, tempBias: 11 };
      if (d <= 2.25) {
        return { speedMult: tyreWaterSpeed(tyre, d), wearMult: 1.05, tempBias: -2 };
      }
      return { speedMult: tyreWaterSpeed(tyre, d), wearMult: 1.35, tempBias: -5 };
    }
    if (tyre === 'WET') {
      // Full-wet peak calibrated for the real 1:1 layouts (post V4-07 zero false graining):
      // heavy storm laps land at ~1:52-1:54 Bahrain / ~1:56-1:58 Shanghai (2026 wet reference pace).
      if (d < 0.8) return { speedMult: 0.882, wearMult: 2.9, tempBias: 14 };
      if (d < 2.0) return { speedMult: 0.904, wearMult: 1.65, tempBias: 4 };
      return {
        speedMult: tyreWaterSpeed(tyre, d),
        wearMult: 0.95,
        tempBias: -3,
      };
    }
    // Dry slicks (SOFT / MEDIUM / HARD)
    if (d < 0.45) return { speedMult: 1.0, wearMult: 1.0, tempBias: -d * 3 };
    return {
      speedMult: tyreWaterSpeed(tyre, d),
      wearMult: 0.9,
      tempBias: -Math.min(18, d * 6),
    };
  }

  /** `gradual` only rewrites the timeline, so the track wets or dries at its natural pace. */
  function setForcedCondition(cond: WeatherCondition, currentLap = 1, gradual = false) {
    const start = clamp(Math.floor(currentLap), 0, timeline.length - 1);
    for (let k = start; k < Math.min(timeline.length, start + 18); k++) {
      timeline[k] = cond;
    }
    if (gradual) return;
    currentCondition = cond;
    rainIntensity = TARGET_RAIN[cond];
    cloudCover = TARGET_CLOUD[cond];
    waterDepthMm =
      cond === 'HEAVY_RAIN' ? 3.15 : cond === 'LIGHT_RAIN' ? 1.25 : cond === 'CLOUDY' ? 0.12 : 0;
    airTempC = climate.baseAirTempC + tempShift - rainIntensity * 3.6;
    trackTempC = climate.baseTrackTempC + tempShift - cloudCover * 6.0 - rainIntensity * 9.5;
    windKmh = climate.baseWindKmh + rainIntensity * 9;
  }

  return {
    reset,
    step,
    setForcedCondition,
    setClimate,
    getSnapshot,
    getWetTyreFactor,
    getRecommendedTyre,
  };
}
