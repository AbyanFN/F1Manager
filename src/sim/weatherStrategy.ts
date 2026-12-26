import type { TyreCompound } from '../types';
import { tyreWaterSpeed, type WeatherSnapshot } from './weather';

/** Dry, intermediate or full wet: the only choice that matters while the track is changing. */
export type TyreClass = 'DRY' | 'INTER' | 'WET';

const CLASSES: readonly TyreClass[] = ['DRY', 'INTER', 'WET'];
/** Compound pace on top of the water factor, as in `f1Physics.ts`. */
const CLASS_PACE: Record<TyreClass, number> = { DRY: 1, INTER: 0.992, WET: 0.978 };
/** The radar reaches ten laps; anything further is a guess. */
const HORIZON_LAPS = 10;
const DEFAULT_LAP_SEC = 90;
const DEFAULT_STOP_COST_SEC = 22;

export function tyreClassOf(tyre: TyreCompound): TyreClass {
  return tyre === 'INTER' || tyre === 'WET' ? tyre : 'DRY';
}

/** Standing water expected `laps` from now, read off the radar instead of the current puddles. */
export function predictWaterDepthMm(weather: WeatherSnapshot, laps: number): number {
  const now = weather.waterDepthMm;
  const f2 = weather.forecast[1];
  if (!f2) return now;
  const f5 = weather.forecast[2];
  if (laps <= 1) return now + (weather.nextLapMm - now) * Math.max(0, laps);
  if (laps <= 2 || !f5) return weather.nextLapMm + (f2.waterMm - weather.nextLapMm) * Math.min(1, laps - 1);
  const f10 = weather.forecast[3];
  if (laps <= 5 || !f10) return Math.max(0, f2.waterMm + ((f5.waterMm - f2.waterMm) * Math.min(laps - 2, 3)) / 3);
  return Math.max(0, f5.waterMm + ((f10.waterMm - f5.waterMm) * Math.min(laps - 5, 5)) / 5);
}

/** Radar as this pitwall reads it: `misread` over- or underestimates the change that is still to come. */
function perceivedDepthMm(weather: WeatherSnapshot, laps: number, misread: number): number {
  const now = weather.waterDepthMm;
  return Math.max(0, now + (predictWaterDepthMm(weather, laps) - now) * (1 + misread));
}

/** Lap time of a tyre class relative to slicks on a dry track (1 = equal). */
function relativeLapTime(cls: TyreClass, depthMm: number): number {
  return 1 / (tyreWaterSpeed(cls === 'DRY' ? 'MEDIUM' : cls, depthMm) * CLASS_PACE[cls]);
}

/**
 * The tyre class worth stopping for right now, or null when staying out is quicker.
 *
 * Plays the coming laps backwards over every order of stops the radar still allows, so a call has to beat
 * waiting another lap, has to win back the stop, and never fits a tyre that is wrong again two laps later.
 */
export function pickWeatherStop(
  weather: WeatherSnapshot,
  current: TyreClass,
  remLaps: number,
  /** Laps until the car is back at speed after a stop called now. */
  rejoinLaps: number,
  /** Share of the change still to come that the engineer over- (+) or underestimates (-). */
  misread = 0,
  /** Seconds a stop costs; lower when the tyres are due anyway or behind a Safety Car. */
  stopCostSec = DEFAULT_STOP_COST_SEC,
  lapSec = DEFAULT_LAP_SEC,
): TyreClass | null {
  // Nothing wet now or soon: skip the whole comparison on a normal dry lap.
  if (current === 'DRY' && weather.waterDepthMm < 0.2 && predictWaterDepthMm(weather, 2) < 0.4) return null;
  const laps = Math.min(HORIZON_LAPS, Math.floor(remLaps - rejoinLaps));
  if (laps < 1) return null;

  const stop = stopCostSec / lapSec;
  const laterStop = DEFAULT_STOP_COST_SEC / lapSec;
  // Time still to run when starting a lap on each tyre, in laps. Beyond the radar a wrong tyre costs up to a stop.
  const beyond = Math.max(0, Math.min(6, remLaps - rejoinLaps - laps));
  const lastDepth = perceivedDepthMm(weather, rejoinLaps + laps, misread);
  let dry = beyond * relativeLapTime('DRY', lastDepth);
  let inter = beyond * relativeLapTime('INTER', lastDepth);
  let wet = beyond * relativeLapTime('WET', lastDepth);
  for (let k = laps - 1; k >= 0; k--) {
    const depth = perceivedDepthMm(weather, rejoinLaps + k + 0.5, misread);
    const quickest = Math.min(dry, inter, wet) + laterStop;
    // The tyres fitted now keep their cheaper stop: they come off once, whenever that is.
    const fromCurrent = quickest - laterStop + stop;
    dry = relativeLapTime('DRY', depth) + Math.min(dry, current === 'DRY' ? fromCurrent : quickest);
    inter = relativeLapTime('INTER', depth) + Math.min(inter, current === 'INTER' ? fromCurrent : quickest);
    wet = relativeLapTime('WET', depth) + Math.min(wet, current === 'WET' ? fromCurrent : quickest);
  }
  const stay = current === 'DRY' ? dry : current === 'INTER' ? inter : wet;
  let best: TyreClass | null = null;
  let bestTime = stay - stop;
  if (current !== 'DRY' && dry < bestTime) {
    bestTime = dry;
    best = 'DRY';
  }
  if (current !== 'INTER' && inter < bestTime) {
    bestTime = inter;
    best = 'INTER';
  }
  if (current !== 'WET' && wet < bestTime) best = 'WET';
  return best;
}

/** Best tyre class for a stop that happens anyway (worn tyres, damage, red flag). */
export function bestTyreClass(
  weather: WeatherSnapshot,
  remLaps: number,
  rejoinLaps: number,
  misread = 0,
): TyreClass {
  const laps = Math.max(1, Math.min(4, Math.ceil(remLaps - rejoinLaps)));
  let best: TyreClass = 'DRY';
  let bestTime = Infinity;
  for (const cls of CLASSES) {
    let time = 0;
    for (let k = 0; k < laps; k++) {
      time += relativeLapTime(cls, perceivedDepthMm(weather, rejoinLaps + k + 0.5, misread));
    }
    if (time < bestTime) {
      bestTime = time;
      best = cls;
    }
  }
  return best;
}
