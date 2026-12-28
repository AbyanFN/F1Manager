import { isLightLoad } from './lightLoad';
import { createBahrainTrack, type BahrainTrack } from './bahrainTrack';
import { getRound, type RaceTimeOfDay } from '../config/calendar2026';
import { addPitRoadMarkings, type PitMarkingParts } from './pitMarkings';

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
  | 'zandvoort'
  | 'monza'
  | 'madrid'
  | 'baku'
  | 'singapore'
  | 'interlagos'
  | 'mexico'
  | 'austin';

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
  /** Net pit loss (s, 2.4 s stop included): estimate, midpoint of the real range in TRACK_PIT_STANDARDS.md section 1. */
  pitLossSec: number;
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
    pitLossSec: 20,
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
    pitLossSec: 23,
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
    pitLossSec: 22.5,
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
    pitLossSec: 23,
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
    pitLossSec: 20.75,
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
    pitLossSec: 20.25,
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
    pitLossSec: 19.5,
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
    pitLossSec: 21.5,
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
    pitLossSec: 23.5,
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
    pitLossSec: 20.75,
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
    pitLossSec: 21.5,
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
    pitLossSec: 19.5,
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
    pitLossSec: 21.25,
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
    pitLossSec: 19.75,
    climateKey: 'zandvoort',
    timeOfDay: 'DAY',
  },
  monza: {
    id: 'monza',
    round: 15,
    name: 'AUTODROMO NAZIONALE MONZA',
    shortLabel: 'ITALIAN GP',
    lengthM: 5793,
    refLapSec: 84.7,
    pitLossSec: 24,
    climateKey: 'monza',
    timeOfDay: 'DAY',
  },
  madrid: {
    id: 'madrid',
    round: 16,
    name: 'MADRID STREET CIRCUIT · MADRING',
    shortLabel: 'SPANISH GP',
    lengthM: 5414,
    refLapSec: 100.1,
    pitLossSec: 21.75,
    climateKey: 'madrid',
    timeOfDay: 'DAY',
  },
  baku: {
    id: 'baku',
    round: 17,
    name: 'BAKU CITY CIRCUIT',
    shortLabel: 'AZERBAIJAN GP',
    lengthM: 6003,
    refLapSec: 110.95,
    pitLossSec: 21,
    climateKey: 'baku',
    timeOfDay: 'DAY',
  },
  singapore: {
    id: 'singapore',
    round: 18,
    name: 'MARINA BAY STREET CIRCUIT',
    shortLabel: 'SINGAPORE GP',
    lengthM: 4927,
    refLapSec: 100.55,
    pitLossSec: 22.5,
    climateKey: 'singapore',
    timeOfDay: 'NIGHT',
  },
  interlagos: {
    id: 'interlagos',
    round: 21,
    name: 'AUTÓDROMO JOSÉ CARLOS PACE — INTERLAGOS',
    shortLabel: 'SÃO PAULO GP',
    lengthM: 4309,
    refLapSec: 76.1,
    pitLossSec: 21.83,
    climateKey: 'interlagos',
    timeOfDay: 'DAY',
  },
  austin: {
    id: 'austin',
    round: 19,
    name: 'CIRCUIT OF THE AMERICAS',
    shortLabel: 'UNITED STATES GP',
    lengthM: 5513,
    refLapSec: 102.6,
    pitLossSec: 20,
    climateKey: 'austin',
    timeOfDay: 'DAY',
  },
  mexico: {
    id: 'mexico',
    round: 20,
    name: 'AUTÓDROMO HERMANOS RODRÍGUEZ',
    shortLabel: 'MEXICO CITY GP',
    lengthM: 4304,
    refLapSec: 83.0,
    pitLossSec: 21.78,
    climateKey: 'mexico',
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
  15: 'monza',
  16: 'madrid',
  17: 'baku',
  18: 'singapore',
  19: 'austin',
  20: 'mexico',
  21: 'interlagos',
};

/** Targets for rounds without a 3D venue yet (TRACK_PIT_STANDARDS.md section 1). */
const PIT_LOSS_SEC_BY_ROUND: Record<number, number> = {
  20: 21.78, // Mexico City
  22: 22.0, // Las Vegas
  23: 26.0, // Qatar
  24: 22.0, // Abu Dhabi
};

/** Net pit loss for a round; rounds running on the fallback 3D venue still use their own real target. */
export function getPitLossSec(round: number, circuit: CircuitDefinition): number {
  // A manually chosen circuit (override) always uses its own value
  if (circuit.id !== getCircuitIdForRound(round)) return circuit.pitLossSec;
  return PIT_LOSS_SEC_BY_ROUND[round] ?? circuit.pitLossSec;
}

/** Unknown rounds fall back to Bahrain (the original fully modelled venue). */
export function getCircuitIdForRound(round: number): CircuitId {
  return CIRCUIT_BY_ROUND[round] ?? 'bahrain';
}

export function getCircuitForRound(round: number): CircuitDefinition {
  const model = CIRCUITS[getCircuitIdForRound(round)];
  const slot = getRound(round);
  if (slot.is3dReady || !slot.isSprint) return model;
  // Keep the available 3D geometry and its lap-time reference. The weekend
  // still belongs to the calendar venue.
  return { ...model, round, name: slot.circuit, shortLabel: slot.gp,
    lengthM: slot.trackLengthM, climateKey: slot.climateKey, pitLossSec: getPitLossSec(round, model) };
}

export function createCircuitTrack(id: CircuitId): BahrainTrack {
  // Initial synchronous fallback keeps createRaceScene() synchronous; non-default venues
  // are loaded on demand via loadCircuitTrack() to cut initial JS parse/compile time on Android.
  void id;
  const track = createBahrainTrack();
  track.group.userData.light = isLightLoad();
  addPitRoadMarkings(track, PIT_PAINT.bahrain);
  return track;
}

/** Painted pit lines each circuit still needs; the speed-limit lines are painted everywhere. */
const PIT_PAINT: Record<CircuitId, PitMarkingParts> = {
  bahrain: {},
  austria: {},
  melbourne: {},
  shanghai: {},
  suzuka: { divider: true, boxes: true, edges: true },
  barcelona: { divider: true, boxes: true, edges: true },
  jeddah: { divider: true, boxes: true, edges: true },
  miami: { divider: true, boxes: true, edges: true },
  monaco: { divider: true, boxes: true, edges: true, y: 0.07 },
  montreal: { divider: true, boxes: true, edges: true },
  silverstone: { divider: true, boxes: true, edges: true },
  spa: { divider: true, boxes: true, edges: true },
  hungaroring: { boxes: true },
  zandvoort: { divider: true, boxes: true },
  monza: { boxes: true },
  madrid: { boxes: true, y: 0.11 },
  baku: { divider: true, boxes: true, edges: true, y: 0.075 },
  singapore: { divider: true, boxes: true, edges: true, y: 0.075 },
  interlagos: { divider: true, boxes: true, edges: true, y: 0.035 },
  mexico: { divider: true, boxes: true, edges: true, y: 0.03 },
  austin: { divider: true, boxes: true, edges: true, y: 0.03 },
};

export async function loadCircuitTrack(id: CircuitId): Promise<BahrainTrack> {
  const track = await importCircuitTrack(id);
  track.group.userData.light = isLightLoad();
  addPitRoadMarkings(track, PIT_PAINT[id]);
  return track;
}

async function importCircuitTrack(id: CircuitId): Promise<BahrainTrack> {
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
  if (id === 'monza') {
    const { createMonzaTrack } = await import('./monzaTrack');
    return createMonzaTrack();
  }
  if (id === 'madrid') {
    const { createMadridTrack } = await import('./madridTrack');
    return createMadridTrack();
  }
  if (id === 'baku') {
    const { createBakuTrack } = await import('./bakuTrack');
    return createBakuTrack();
  }
  if (id === 'singapore') {
    const { createSingaporeTrack } = await import('./singaporeTrack');
    return createSingaporeTrack();
  }
  if (id === 'interlagos') {
    const { createInterlagosTrack } = await import('./interlagosTrack');
    return createInterlagosTrack();
  }
  if (id === 'mexico') {
    const { createMexicoTrack } = await import('./mexicoTrack');
    return createMexicoTrack();
  }
  if (id === 'austin') {
    const { createAustinTrack } = await import('./austinTrack');
    return createAustinTrack();
  }
  return createBahrainTrack();
}
