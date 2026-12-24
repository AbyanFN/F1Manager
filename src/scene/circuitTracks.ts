import { createBahrainTrack, type BahrainTrack } from './bahrainTrack';
import type { RaceTimeOfDay } from '../config/calendar2026';

/** 3D-modelled circuits available in the 2026 season. */
export type CircuitId =
  | 'bahrain'
  | 'austria'
  | 'melbourne'
  | 'shanghai'
  | 'suzuka'
  | 'barcelona'
  | 'jeddah'
  | 'miami'
  | 'montreal'
  | 'monaco'
  | 'silverstone'
  | 'spa'
  | 'hungaroring'
  | 'zandvoort';

export interface CircuitDefinition {
  id: CircuitId;
  /** Calendar round where this circuit is the active 3D venue. */
  round: number;
  name: string;
  shortLabel: string;
  /** FIA track length (m) used for race laps & physics. */
  lengthM: number;
  /**
   * Clean-lap time base (seconds) used to scale per-second physics (tyre wear, gap estimation,
   * clean-lap thresholds) to the active circuit: Bahrain 97.5 s, Austria 66.8 s, Melbourne 79.8 s.
   */
  refLapSec: number;
  /** Key in `CIRCUIT_CLIMATES` (src/sim/weather.ts). */
  climateKey: string;
  /** Lighting / sky dome preset used by `raceScene.ts`. */
  timeOfDay: RaceTimeOfDay;
}

export const CIRCUITS: Record<CircuitId, CircuitDefinition> = {
  melbourne: {
    id: 'melbourne',
    round: 1,
    name: 'ALBERT PARK CIRCUIT · MELBOURNE',
    shortLabel: 'AUSTRALIAN GP',
    lengthM: 5278,
    refLapSec: 79.8,
    climateKey: 'melbourne',
    timeOfDay: 'DAY',
  },
  shanghai: {
    id: 'shanghai',
    round: 2,
    name: 'SHANGHAI INTERNATIONAL CIRCUIT',
    shortLabel: 'CHINESE GP',
    lengthM: 5451,
    refLapSec: 99.5,
    climateKey: 'shanghai',
    timeOfDay: 'DAY',
  },
  suzuka: {
    id: 'suzuka',
    round: 3,
    name: 'SUZUKA INTERNATIONAL RACING COURSE',
    shortLabel: 'JAPANESE GP',
    lengthM: 5807,
    refLapSec: 96.5,
    climateKey: 'suzuka',
    timeOfDay: 'DAY',
  },
  bahrain: {
    id: 'bahrain',
    round: 4,
    name: 'BAHRAIN INTERNATIONAL CIRCUIT',
    shortLabel: 'BAHRAIN GP',
    lengthM: 5412,
    refLapSec: 97.5,
    climateKey: 'bahrain',
    timeOfDay: 'TWILIGHT',
  },
  jeddah: {
    id: 'jeddah',
    round: 5,
    name: 'JEDDAH CORNICHE CIRCUIT',
    shortLabel: 'SAUDI ARABIAN GP',
    lengthM: 6174,
    refLapSec: 95.8,
    climateKey: 'jeddah',
    timeOfDay: 'NIGHT',
  },
  miami: {
    id: 'miami',
    round: 6,
    name: 'MIAMI INTERNATIONAL AUTODROME',
    shortLabel: 'MIAMI GP',
    lengthM: 5412,
    refLapSec: 94.8,
    climateKey: 'miami',
    timeOfDay: 'DAY',
  },
  montreal: {
    id: 'montreal',
    round: 7,
    name: 'CIRCUIT GILLES VILLENEUVE · MONTREAL',
    shortLabel: 'CANADIAN GP',
    lengthM: 4361,
    refLapSec: 78.0,
    climateKey: 'montreal',
    timeOfDay: 'DAY',
  },
  monaco: {
    id: 'monaco',
    round: 8,
    name: 'CIRCUIT DE MONACO · MONTE CARLO',
    shortLabel: 'MONACO GP',
    lengthM: 3337,
    refLapSec: 77.0,
    climateKey: 'monaco',
    timeOfDay: 'DAY',
  },
  barcelona: {
    id: 'barcelona',
    round: 9,
    name: 'CIRCUIT DE BARCELONA-CATALUNYA',
    shortLabel: 'BARCELONA GP',
    lengthM: 4657,
    refLapSec: 79.5,
    climateKey: 'barcelona',
    timeOfDay: 'DAY',
  },
  austria: {
    id: 'austria',
    round: 10,
    name: 'RED BULL RING · SPIELBERG',
    shortLabel: 'AUSTRIAN GP',
    lengthM: 4326,
    refLapSec: 66.8,
    climateKey: 'austria',
    timeOfDay: 'DAY',
  },
  silverstone: {
    id: 'silverstone',
    round: 11,
    name: 'SILVERSTONE CIRCUIT',
    shortLabel: 'BRITISH GP',
    lengthM: 5891,
    refLapSec: 93.5,
    climateKey: 'silverstone',
    timeOfDay: 'DAY',
  },
  spa: {
    id: 'spa',
    round: 12,
    name: 'CIRCUIT DE SPA-FRANCORCHAMPS',
    shortLabel: 'BELGIAN GP',
    lengthM: 7004,
    refLapSec: 110.5,
    climateKey: 'spa',
    timeOfDay: 'DAY',
  },
  hungaroring: {
    id: 'hungaroring',
    round: 13,
    name: 'HUNGARORING · BUDAPEST',
    shortLabel: 'HUNGARIAN GP',
    lengthM: 4381,
    refLapSec: 83.2,
    climateKey: 'hungaroring',
    timeOfDay: 'DAY',
  },
  zandvoort: {
    id: 'zandvoort',
    round: 14,
    name: 'CIRCUIT ZANDVOORT',
    shortLabel: 'DUTCH GP',
    lengthM: 4259,
    refLapSec: 76.0,
    climateKey: 'zandvoort',
    timeOfDay: 'DAY',
  },
};

/** Ordered list of all 3D-ready circuits (sorted by 2026 calendar round) for dynamic UI rendering. */
export const CIRCUIT_LIST: readonly CircuitDefinition[] = Object.values(CIRCUITS).sort(
  (a, b) => a.round - b.round,
);

/** Type guard for validating dynamic circuit IDs against the live registry. */
export function isCircuitId(val: string): val is CircuitId {
  return Object.prototype.hasOwnProperty.call(CIRCUITS, val);
}

/** Calendar round -> 1:1 3D circuit. */
export const CIRCUIT_BY_ROUND: Record<number, CircuitId> = {
  1: 'melbourne',
  2: 'shanghai',
  3: 'suzuka',
  4: 'bahrain',
  5: 'jeddah',
  6: 'miami',
  7: 'montreal',
  8: 'monaco',
  9: 'barcelona',
  10: 'austria',
  11: 'silverstone',
  12: 'spa',
  13: 'hungaroring',
  14: 'zandvoort',
};

/** Unknown rounds fall back to Bahrain (the original fully modelled venue). */
export function getCircuitIdForRound(round: number): CircuitId {
  return CIRCUIT_BY_ROUND[round] ?? 'bahrain';
}

export function getCircuitForRound(round: number): CircuitDefinition {
  return CIRCUITS[getCircuitIdForRound(round)];
}

export function createCircuitTrack(id: CircuitId): BahrainTrack {
  // Initial synchronous fallback keeps createRaceScene() synchronous; non-default venues
  // are loaded on demand via loadCircuitTrack() to cut initial JS parse/compile time on Android.
  void id;
  return createBahrainTrack();
}

export async function loadCircuitTrack(id: CircuitId): Promise<BahrainTrack> {
  if (id === 'melbourne') {
    const { createMelbourneTrack } = await import('./melbourneTrack');
    return createMelbourneTrack();
  }
  if (id === 'shanghai') {
    const { createShanghaiTrack } = await import('./shanghaiTrack');
    return createShanghaiTrack();
  }
  if (id === 'suzuka') {
    const { createSuzukaTrack } = await import('./suzukaTrack');
    return createSuzukaTrack();
  }
  if (id === 'austria') {
    const { createAustriaTrack } = await import('./austriaTrack');
    return createAustriaTrack();
  }
  if (id === 'barcelona') {
    const { createBarcelonaTrack } = await import('./barcelonaTrack');
    return createBarcelonaTrack();
  }
  if (id === 'jeddah') {
    const { createJeddahTrack } = await import('./jeddahTrack');
    return createJeddahTrack();
  }
  if (id === 'miami') {
    const { createMiamiTrack } = await import('./miamiTrack');
    return createMiamiTrack();
  }
  if (id === 'monaco') {
    const { createMonacoTrack } = await import('./monacoTrack');
    return createMonacoTrack();
  }
  if (id === 'montreal') {
    const { createMontrealTrack } = await import('./montrealTrack');
    return createMontrealTrack();
  }
  if (id === 'silverstone') {
    const { createSilverstoneTrack } = await import('./silverstoneTrack');
    return createSilverstoneTrack();
  }
  if (id === 'spa') {
    const { createSpaTrack } = await import('./spaTrack');
    return createSpaTrack();
  }
  if (id === 'hungaroring') {
    const { createHungaroringTrack } = await import('./hungaroringTrack');
    return createHungaroringTrack();
  }
  if (id === 'zandvoort') {
    const { createZandvoortTrack } = await import('./zandvoortTrack');
    return createZandvoortTrack();
  }
  return createBahrainTrack();
}
