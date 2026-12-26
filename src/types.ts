export type AeroMode = 'Z' | 'AUTO' | 'X';
export type ErsMode = 'HARVEST' | 'BALANCED' | 'ATTACK' | 'MOM';
export type PaceMode = 'CONSERVE' | 'STANDARD' | 'PUSH';
export type FuelMode = 'CONSERVE' | 'BALANCED' | 'PUSH';
export type OvertakeAggression = 'LOW' | 'MED' | 'HIGH';

export interface DriverTactics {
  overtake: OvertakeAggression;
  defend: boolean;
  avoidKerbs: boolean;
  holdPosition: boolean;
  /** When set to a teammate's car ID, driver cleanly yields position on the next safe straight/exit */
  swapYieldTo?: number;
}

export type DriverTemperament = 'ICEMAN' | 'FIERY' | 'CALCULATED' | 'TEAM_PLAYER';
export type DriverEmotionMood = 'PUMPED' | 'FOCUSED' | 'CALM' | 'FRUSTRATED' | 'FURIOUS';

export interface DriverCharacter {
  isStar: boolean;
  starTitle?: string;
  ego: number; // 0..1 (higher = harder to swap, more assertive when chasing/defending)
  commSkill: number; // 0..1 (higher = clearer technical feedback, calmer tone)
  temperament: DriverTemperament;
}

export interface DriverEmotionState {
  /** 0..100 race-weekend emotional stability (high = calm/focused/pumped, low = frustrated/furious) */
  stability: number;
  mood: DriverEmotionMood;
}

export function computeEmotionMood(stability: number): DriverEmotionMood {
  if (stability >= 82) return 'PUMPED';
  if (stability >= 64) return 'FOCUSED';
  if (stability >= 44) return 'CALM';
  if (stability >= 24) return 'FRUSTRATED';
  return 'FURIOUS';
}
export type TyreCompound = 'SOFT' | 'MEDIUM' | 'HARD' | 'INTER' | 'WET';
export type CameraPreset = 'tv' | 'top' | 'heli' | 'tcam' | 'chase' | 'paddock' | 'inspect';
export type PitPhase = 'NONE' | 'ENTRY' | 'BOX' | 'EXIT' | 'GARAGE_EXIT' | 'GARAGE_ENTRY';
export type QualityPreset = 'ECO' | 'MED' | 'HIGH';
export type SpeedMultiplier = 0 | 1 | 2 | 4 | 15 | 30;
export type RaceFlag =
  | 'PRE_START'
  | 'GREEN'
  | 'YELLOW'
  | 'VSC'
  | 'VSC_ENDING'
  | 'SC'
  | 'SC_IN'
  | 'RED_RETURN'
  | 'RED'
  | 'CHEQUERED';
export type ScStage = 'PARKED' | 'EXITING_PIT' | 'WAITING_LEADER' | 'LEADING' | 'RETURNING_PIT';
export type GripCondition = 'NORMAL' | 'LOW_GRIP';
export type AeroActivation = 'OFF' | 'PARTIAL' | 'FULL';
export type WeatherCondition = 'CLEAR' | 'CLOUDY' | 'LIGHT_RAIN' | 'HEAVY_RAIN';
export type CrashKind = 'NONE' | 'DRIVER_SPIN' | 'WALL_IMPACT' | 'LOCKUP' | 'PU_SMOKE';
export type TestIncidentKind =
  | 'WING_BREAK'
  | 'WHEEL_CONTACT'
  | 'WALL_CRASH'
  | 'LOCKUP_WIDE'
  | 'SPIN_360'
  | 'PU_FAILURE';

export interface CarDamageState {
  frontWing: number; // 0..100
  floor: number;
  sidepods: number;
  rearWing: number;
  suspension: number;
  powerUnit: number;
}

const GEAR_SPEED_THRESHOLDS = [0, 92, 132, 172, 212, 248, 280, 308, 355];

/**
 * Shared 8-speed F1 gearbox & RPM helper used by HUD telemetry and procedural audio.
 */
export function computeGearAndRpm(
  speedKmh: number,
  inPreStart = false,
): { gear: number; rpm: number } {
  if (inPreStart) {
    return { gear: 1, rpm: 8900 };
  }
  if (speedKmh < 6) {
    return { gear: 0, rpm: 4500 };
  }
  let gear = 1;
  for (let g = 1; g <= 8; g++) {
    gear = g;
    if (speedKmh <= GEAR_SPEED_THRESHOLDS[g]) break;
  }
  const low = GEAR_SPEED_THRESHOLDS[gear - 1];
  const high = GEAR_SPEED_THRESHOLDS[gear];
  const ratio = Math.max(0, Math.min(1, (speedKmh - low) / Math.max(15, high - low)));
  const minRpm = gear === 1 ? 5200 : 8800;
  const maxRpm = 12600;
  return {
    gear,
    rpm: Math.round(minRpm + ratio * (maxRpm - minRpm)),
  };
}

/**
 * Individual driver racecraft. Every AI driver gets different values,
 * so no two bots drive the same way.
 */
export interface DriverPersonality {
  skill: number; // 0..1 raw pace
  consistency: number; // 0..1 (higher = fewer mistakes, tighter line)
  aggression: number; // 0..1 attack eagerness / risk taking
  defending: number; // 0..1 willingness to cover the inside
  lineCuriosity: number; // 0..1 how often the driver experiments with a new line
  trackUse: number; // 0..1 how much of the track width & kerbs is used
  apexStyle: number; // -1 early apex .. +1 late apex
}

/**
 * Six-attribute aero/chassis performance profile produced by Car Development
 * (Design specs fitted per car). Default 1.0 == neutral baseline (v0.3.6 parity).
 */
export interface CarPerformanceProfile {
  lowSpeedCorner: number; // default 1.0 (0.85..1.18)
  highSpeedDownforce: number; // default 1.0
  straightTopSpeed: number; // default 1.0
  dirtyAirTolerance: number; // default 1.0
  coolingEfficiency: number; // default 1.0
  tyrePreservation: number; // default 1.0
}

export interface LiveryConfig {
  primary: string;
  secondary: string;
  accent: string;
}

export interface SponsorConfig {
  sidepodText: string;
  rearWingText: string;
  noseText: string;
  textColor: string;
}

export interface DriverState {
  id: number;
  code: string;
  teamShort: string;
  teamColor: string;
  number: number;
  isPlayer: boolean;
  gridPosition: number;
  position: number;
  gapSeconds: number;
  tyre: TyreCompound;
  tyreLife: number; // 0..100
  tyreTemp: number; // °C
  ersSoc: number; // 0..100
  aeroMode: AeroMode;
  ersMode: ErsMode;
  paceMode: PaceMode;
  fuelMode: FuelMode;
  tactics: DriverTactics;
  pendingPitCompound: TyreCompound;
  pitRequested: boolean;
  usedCompounds: TyreCompound[];
  unservedPenaltySec: number;
  totalPenaltySec: number;
  overtakeEligible: boolean;
  inPit: boolean;
  pitTimerSec: number;
  dsq: boolean;
  dnf: boolean;
  repairRequested: boolean;
  damage: CarDamageState;
  livery: LiveryConfig;
  personality: DriverPersonality;
  character: DriverCharacter;
  emotion: DriverEmotionState;
  /** Optional PU grid penalty carried into the next race weekend (places). */
  gridPenaltyPlaces?: number;
  /** Optional Drivers Database slug (e.g. 'max_verstappen') for off-track sync. */
  dbId?: string;
}

export interface PitStopRecord {
  id: number;
  carId: number;
  code: string;
  teamShort: string;
  teamColor: string;
  lap: number;
  compound: TyreCompound;
  stationarySec: number;
  tyreChangeSec: number;
  pitLaneSec: number;
  repairedWing: boolean;
  servedPenaltySec: number;
  isFastest: boolean;
  exited: boolean;
}

export type StewardStage = 'NOTED' | 'INVESTIGATING' | 'WARNING' | 'PENALTY' | 'NFA' | 'DSQ';

export interface StewardDecision {
  id: number;
  lap: number;
  carId: number;
  code: string;
  teamShort: string;
  article: string;
  offence: string;
  stage: StewardStage;
  penaltySec: number;
  reason: string;
  status: 'PENDING' | 'UNSERVED' | 'SERVED' | 'NFA' | 'INFO';
}

export type SessionKind = 'PRACTICE' | 'QUALIFYING' | 'RACE';

export type WeekendSessionId =
  | 'FP1'
  | 'FP2'
  | 'FP3'
  | 'Q1'
  | 'Q2'
  | 'Q3'
  | 'SQ1'
  | 'SQ2'
  | 'SQ3'
  | 'SPRINT'
  | 'RACE';

export interface CarSetupConfig {
  frontWing: number; // 0..100
  rearWing: number; // 0..100
  antiRoll: number; // 0..100
  camber: number; // 0..100
  toe: number; // 0..100
}
