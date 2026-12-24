import { portrait } from '../ui/landscape';
import * as THREE from 'three';
import type { BahrainTrack } from './bahrainTrack';
import { CIRCUITS, createCircuitTrack, loadCircuitTrack, type CircuitId } from './circuitTracks';
import type { RaceTimeOfDay } from '../config/calendar2026';
import { createF1Car2026, type F1Car2026Rig } from './f1Car2026';
import { createPitCrewSystem, type ActivePitStopInfo } from './pitCrew';
import { disposeObjectTree } from './disposeUtils';
import type {
  CeremonyPhase,
  PodiumCeremonySystem,
  PodiumEntry,
} from './podiumCeremony';
import { ACTIVE_REGULATIONS } from '../config/regulations';
import {
  createRaceAI,
  type AICarFrame,
  type AIDecision,
  type AIStatus,
  type RaceAICallbacks,
} from '../sim/driverAI';
import type {
  CameraPreset,
  CarDamageState,
  CrashKind,
  DriverPersonality,
  DriverTactics,
  LiveryConfig,
  PitPhase,
  QualityPreset,
  RaceFlag,
  ScStage,
  SessionKind,
  SpeedMultiplier,
  SponsorConfig,
  TestIncidentKind,
  TyreCompound,
} from '../types';

export interface CarSimInput {
  teamShort: string;
  speedKmh: number;
  /** Rate-independent multiplier applied to live track.getTargetSpeedKmh(carT[i]) every sub-step (eliminates 15x/30x braking lag!) */
  speedScale?: number;
  /** Straight-line Active Aero + ERS boost (km/h), applied live only when track.isStraightAt(carT[i]) */
  straightBoostKmh?: number;
  /** Live slipstream tow bonus (km/h) */
  slipstreamKmh?: number;
  aeroOpenTarget: number;
  aeroRearTarget?: number;
  tyre: TyreCompound;
  tyreLife: number;
  harvesting: boolean;
  dnf?: boolean;
  damage?: CarDamageState;
  livery: LiveryConfig;
  personality?: DriverPersonality;
  tactics?: DriverTactics;
  ego?: number;
  emotionStability?: number;
  /** 07-minimap: true for the player's two cars, used to highlight both on the minimap. */
  isPlayer?: boolean;
}

export interface CarPitInfo {
  phase: PitPhase;
  requested: boolean;
  timerSec: number;
  pitLaneElapsed: number;
  compound: TyreCompound;
}

export interface RaceSceneController {
  setCameraPreset: (preset: CameraPreset) => void;
  setActiveCar: (index: number) => void;
  /** 07-minimap: re-syncs the minimap backing store with its CSS content box (crisp compact/expanded map). */
  setMinimapViewSize: (cssWidth: number, cssHeight: number) => void;
  setQuality: (quality: QualityPreset) => void;
  getQuality: () => QualityPreset;
  setSpeedMultiplier: (mult: SpeedMultiplier) => void;
  setRenderPaused: (paused: boolean) => void;
  setRaceFlag: (flag: RaceFlag) => void;
  setLeaderCar: (index: number) => void;
  setStandingsOrder: (orderedCarIds: number[]) => void;
  hasUnrecoveredWreck: () => boolean;
  getWreckClearanceStatus: () => { hasWreck: boolean; maxRemainingSec: number; activeCount: number };
  getScStatus: () => { stage: ScStage; trackT: number; lightsOn: boolean; lightsGreen: boolean };
  getRedReturnProgress: () => { inPit: number; total: number };
  snapAllToRedPitQueue: (orderedCarIds: number[]) => void;
  lineUpForRestart: (orderedCarIds: number[], dnfIds: Set<number>) => void;
  setStartLights: (n: number) => void;
  setWeatherVisual: (rainIntensity: number, cloudCover: number, waterDepthMm?: number) => void;
  triggerTestPitStop: (index: number, compound: TyreCompound, repairWing?: boolean) => void;
  triggerDoubleStackTest: (
    carA: number,
    carB: number,
    cmpdA: TyreCompound,
    cmpdB: TyreCompound,
  ) => void;
  triggerTestIncident: (index: number, kind: TestIncidentKind) => void;
  resetToGrid: (gridPositions?: number[]) => void;
  setSessionKind: (kind: SessionKind) => void;
  sendCarOut: (index: number, compound: TyreCompound) => void;
  isCarInGarage: (index: number) => boolean;
  setCarGarageVisible: (index: number, visible: boolean) => void;
  requestPitStop: (index: number, compound: TyreCompound, penaltySec: number, repairWing?: boolean) => void;
  cancelPitStop: (index: number) => void;
  getPitInfo: (index: number) => CarPitInfo;
  isCarDnf: (index: number) => boolean;
  setPlayerLivery: (livery: LiveryConfig) => void;
  setSponsors: (sponsors: SponsorConfig) => void;
  /** Overrides the player team's base stationary pit stop time (Pit Crew facility). */
  setPlayerPitCrewBaseSec: (sec: number, teamShort?: string) => void;
  /** TASK-21: kelelahan kru pit pemain 0..100 — > 70% menaikkan peluang slow stop / wheel-gun jam. */
  setPlayerPitCrewFatigue: (fatiguePct: number) => void;
  zoomBy: (delta: number) => void;
  setCarStates: (states: CarSimInput[]) => void;
  getCarTrackT: (index: number) => number;
  getCarLane: (index: number) => number;
  getTrackIdealLane: (index: number) => number;
  getTrackCurvature: (index: number) => number;
  getMinimapPoints: () => { x: number; z: number }[];
  getCarWorldPos: (index: number) => { x: number; z: number };
  getCarSpeedKmh: (index: number) => number;
  getCarAccelMs2: (index: number) => number;
  getTrackBaseSpeedKmh: (index: number) => number;
  isCarInStraight: (index: number) => boolean;
  getAIStatus: (index: number) => AIStatus;
  setDriverWarnings: (index: number, warnings: number) => void;
  triggerIncidentReplay: (focusCarIdx: number, title: string, caption: string) => void;
  stopIncidentReplay: () => void;
  startVictoryCeremony: (
    top3: PodiumEntry[],
    onPhaseChange?: (phase: CeremonyPhase) => void,
    onComplete?: () => void,
  ) => void;
  stopVictoryCeremony: () => void;
  isVictoryCeremonyActive: () => boolean;
  getReplayStatus: () => {
    active: boolean;
    progress: number;
    title: string;
    caption: string;
    timecode: string;
  };
  dispose: () => void;
  /** Swaps the active 1:1 3D circuit (Bahrain <-> Austria <-> Melbourne <-> Shanghai) and rebuilds track-bound systems. */
  setCircuit: (circuitId: CircuitId, pitGarageOrder?: readonly string[], onReady?: () => void) => void;
}

const QUALITY_DPR: Record<QualityPreset, number> = {
  ECO: 0.85,
  MED: 1.25,
  HIGH: 1.75,
};

const DEFAULT_PERSONALITY: DriverPersonality = {
  skill: 0.5,
  consistency: 0.85,
  aggression: 0.5,
  defending: 0.5,
  lineCuriosity: 0.5,
  trackUse: 0.6,
  apexStyle: 0,
};

const SIM_STEP = 0.05; // finer 20Hz sub-step for silky-smooth damping
interface LightingPreset {
  top: number;
  mid: number;
  horizon: number;
  hemiSky: number;
  hemiGround: number;
  hemiInt: number;
  sunColor: number;
  sunInt: number;
  rimColor: number;
  rimInt: number;
  exposure: number;
  fogWet: number;
}
const SKY_PRESETS: Record<RaceTimeOfDay, LightingPreset> = {
  TWILIGHT: {
    top: 0x111b36,
    mid: 0x4c5d8a,
    horizon: 0xeead78,
    hemiSky: 0xc2d4fa,
    hemiGround: 0x8f6b47,
    hemiInt: 1.12,
    sunColor: 0xffcb92,
    sunInt: 2.25,
    rimColor: 0x8ec5ff,
    rimInt: 0.75,
    exposure: 1.1,
    fogWet: 0x525c6e,
  },
  DAY: {
    top: 0x2f6ec4,
    mid: 0x6ea8e5,
    horizon: 0xcbe3f7,
    hemiSky: 0xe6f2ff,
    hemiGround: 0x6f7a5a,
    hemiInt: 1.25,
    sunColor: 0xfff5e0,
    sunInt: 2.15,
    rimColor: 0xaad4ff,
    rimInt: 0.65,
    exposure: 1.04,
    fogWet: 0x64748b,
  },
  NIGHT: {
    top: 0x050914,
    mid: 0x0f1a33,
    horizon: 0x1e2b47,
    hemiSky: 0x7b96cc,
    hemiGround: 0x242a38,
    hemiInt: 0.92,
    sunColor: 0xfff0cc,
    sunInt: 1.55,
    rimColor: 0x6ea0f5,
    rimInt: 0.95,
    exposure: 1.22,
    fogWet: 0x111827,
  },
};
const SKY_TOP = new THREE.Color(SKY_PRESETS.TWILIGHT.top);
const SKY_MID = new THREE.Color(SKY_PRESETS.TWILIGHT.mid);
const SKY_HORIZON = new THREE.Color(SKY_PRESETS.TWILIGHT.horizon);

const CURVE_LUT_SAMPLES = 4096;
const CURVE_LUT_MASK = CURVE_LUT_SAMPLES - 1;
interface CurveLUT {
  px: Float32Array;
  py: Float32Array;
  pz: Float32Array;
  tx: Float32Array;
  ty: Float32Array;
  tz: Float32Array;
}

function buildCurveLUT(curve: THREE.CatmullRomCurve3): CurveLUT {
  const px = new Float32Array(CURVE_LUT_SAMPLES);
  const py = new Float32Array(CURVE_LUT_SAMPLES);
  const pz = new Float32Array(CURVE_LUT_SAMPLES);
  const tx = new Float32Array(CURVE_LUT_SAMPLES);
  const ty = new Float32Array(CURVE_LUT_SAMPLES);
  const tz = new Float32Array(CURVE_LUT_SAMPLES);
  const p = new THREE.Vector3();
  const t = new THREE.Vector3();
  for (let i = 0; i < CURVE_LUT_SAMPLES; i++) {
    const u = i / CURVE_LUT_SAMPLES;
    curve.getPointAt(u, p);
    curve.getTangentAt(u, t).normalize();
    px[i] = p.x;
    py[i] = p.y;
    pz[i] = p.z;
    tx[i] = t.x;
    ty[i] = t.y;
    tz[i] = t.z;
  }
  return { px, py, pz, tx, ty, tz };
}

function sampleCurvePointTangent(lut: CurveLUT, u: number, outPt: THREE.Vector3, outTan: THREE.Vector3): void {
  const wrapped = u - Math.floor(u);
  const f = wrapped * CURVE_LUT_SAMPLES;
  const i0 = Math.floor(f);
  const frac = f - i0;
  const a0 = i0 & CURVE_LUT_MASK;
  const a1 = (a0 + 1) & CURVE_LUT_MASK;
  outPt.set(
    lut.px[a0] + (lut.px[a1] - lut.px[a0]) * frac,
    lut.py[a0] + (lut.py[a1] - lut.py[a0]) * frac,
    lut.pz[a0] + (lut.pz[a1] - lut.pz[a0]) * frac,
  );
  outTan.set(
    lut.tx[a0] + (lut.tx[a1] - lut.tx[a0]) * frac,
    lut.ty[a0] + (lut.ty[a1] - lut.ty[a0]) * frac,
    lut.tz[a0] + (lut.tz[a1] - lut.tz[a0]) * frac,
  ).normalize();
}

function sampleCurveTangent(lut: CurveLUT, u: number, outTan: THREE.Vector3): void {
  const wrapped = u - Math.floor(u);
  const f = wrapped * CURVE_LUT_SAMPLES;
  const i0 = Math.floor(f);
  const frac = f - i0;
  const a0 = i0 & CURVE_LUT_MASK;
  const a1 = (a0 + 1) & CURVE_LUT_MASK;
  outTan.set(
    lut.tx[a0] + (lut.tx[a1] - lut.tx[a0]) * frac,
    lut.ty[a0] + (lut.ty[a1] - lut.ty[a0]) * frac,
    lut.tz[a0] + (lut.tz[a1] - lut.tz[a0]) * frac,
  ).normalize();
}

function updateSkyDomeColors(sky: THREE.Mesh, top: THREE.Color, mid: THREE.Color, horizon: THREE.Color): void {
  const geo = sky.geometry;
  const pos = geo.attributes.position as THREE.BufferAttribute;
  let colorAttr = geo.attributes.color as THREE.BufferAttribute | undefined;
  const colors = colorAttr ? (colorAttr.array as Float32Array) : new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const h = pos.getY(i) / 2400;
    if (h < 0.05) c.copy(horizon);
    else if (h < 0.35) c.copy(horizon).lerp(mid, (h - 0.05) / 0.3);
    else c.copy(mid).lerp(top, Math.min(1, (h - 0.35) / 0.5));
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  if (!colorAttr) {
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  } else {
    colorAttr.needsUpdate = true;
  }
}

function createSkyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(2400, 24, 12);
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
  const mesh = new THREE.Mesh(geo, mat);
  updateSkyDomeColors(mesh, SKY_TOP, SKY_MID, SKY_HORIZON);
  mesh.renderOrder = -1;
  return mesh;
}

function assignPitBoxes(track: BahrainTrack, order: readonly string[]): void {
  const lane = track.pitLaneInfo;
  // Forward distance to pit exit handles tracks crossing the lap boundary.
  const toExit = (t: number) => (lane.exitT - t + 1) % 1;
  const slots = [...new Set(Object.values(lane.teamBoxes))].sort((a, b) => toExit(a) - toExit(b));
  if (!order.length || slots.length < 2) return;
  const boxes: Record<string, number> = {};
  order.forEach((team, i) => {
    // Fit a 12th entrant inside the existing garage span on 11-box tracks.
    if (order.length <= slots.length || i === 0) boxes[team] = slots[i];
    else if (i === order.length - 1) boxes[team] = slots[slots.length - 1];
    else {
      const span = toExit(slots[slots.length - 1]) - toExit(slots[0]);
      boxes[team] = (slots[0] - span * i / (order.length - 1) + 1) % 1;
    }
  });
  lane.teamBoxes = boxes;
}

export function createRaceScene(
  canvas: HTMLCanvasElement,
  minimapCanvas: HTMLCanvasElement | null,
  initialCars: CarSimInput[],
  onFpsUpdate: (fps: number) => void,
  onLapCrossed?: (carIndex: number) => void,
  onIncident?: (
    carA: number,
    carB: number,
    severity: 'MINOR' | 'MODERATE' | 'SEVERE',
    kind: 'DRIVER' | 'WALL',
    relSpeedKmh?: number,
  ) => void,
  aiCallbacks?: RaceAICallbacks,
  onPitComplete?: (
    carIndex: number,
    compound: TyreCompound,
    repairedWing: boolean,
    stationarySec: number,
    tyreChangeSec: number,
    servedPenaltySec: number,
  ) => void,
  raceCtrlCallbacks?: {
    onScLeaderPickedUp?: () => void;
    onScRestartGreen?: () => void;
    onRedAllInPit?: () => void;
    onCarRecovered?: (carIndex: number) => void;
    onPitExit?: (carIndex: number, pitLaneSec: number) => void;
    onDoubleStack?: (leadCarIndex: number, stackedCarIndex: number, teamShort: string) => void;
    onGarageEntered?: (carIndex: number) => void;
  },
  initialCircuitId: CircuitId = 'bahrain',
  initialGarageOrder: readonly string[] = [],
): RaceSceneController {
  const isMobileCoarse =
    typeof window !== 'undefined' &&
    (window.matchMedia('(pointer: coarse)').matches || /Android/i.test(navigator.userAgent));
  let currentQuality: QualityPreset = isMobileCoarse ? 'ECO' : 'MED';
  let maxTargetDpr = Math.min(window.devicePixelRatio || 1, QUALITY_DPR[currentQuality]);
  let activeDpr = maxTargetDpr;
  let lowFpsStreak = 0;
  let highFpsStreak = 0;
  const MIN_ADAPTIVE_DPR = 0.65;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !isMobileCoarse,
    powerPreference: 'low-power',
    alpha: false,
  });
  renderer.setPixelRatio(activeDpr);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.setClearColor(SKY_HORIZON, 1);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(SKY_HORIZON.clone().multiplyScalar(0.92), 380, 2200);

  const camera = new THREE.PerspectiveCamera(48, 1, 0.3, 3000);

  const sky = createSkyDome();
  scene.add(sky);

  const hemiLight = new THREE.HemisphereLight(0xc2d4fa, 0x8f6b47, 1.12);
  scene.add(hemiLight);
  const sun = new THREE.DirectionalLight(0xffcb92, 2.25);
  sun.position.set(-420, 260, 180);
  scene.add(sun);
  const rimLight = new THREE.DirectionalLight(0x8ec5ff, 0.75);
  rimLight.position.set(360, 180, -280);
  scene.add(rimLight);
  let activeLightingPreset: LightingPreset = SKY_PRESETS.TWILIGHT;
  const skyTopTmp = new THREE.Color();
  const skyMidTmp = new THREE.Color();
  const skyHorTmp = new THREE.Color();

  let disposed = false;
  let currentCircuitId: CircuitId = 'bahrain';
  let requestedCircuitId: CircuitId = initialCircuitId;
  let circuitLoadSeq = 0;
  let track: BahrainTrack = createCircuitTrack('bahrain');
  let curveLut: CurveLUT = buildCurveLUT(track.curve);
  let garageOrder = initialGarageOrder;
  assignPitBoxes(track, garageOrder);
  scene.add(track.group);
  let pitCrew = createPitCrewSystem(scene, track);
  let victoryCeremony: PodiumCeremonySystem | null = null;
  let ceremonyReqSeq = 0;
  let ceremonyPending = false;
  let lastGridPositions: number[] | undefined;
  let ceremonyOnPhase: ((phase: CeremonyPhase) => void) | undefined;
  let ceremonyOnComplete: (() => void) | undefined;

  // ---- Low-Poly 3D F1 Safety Car (Silver + Lime + Flashing Amber Lightbar)
  const scGroup = new THREE.Group();
  const scBodyMat = new THREE.MeshLambertMaterial({ color: 0xcbd5e1 });
  const scAccentMat = new THREE.MeshBasicMaterial({ color: 0x84cc16 });
  const scDarkMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
  const scLightMat = new THREE.MeshBasicMaterial({ color: 0xffb300 });
  const scChassis = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.44, 4.4), scBodyMat);
  scChassis.position.y = 0.4;
  const scCabin = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.36, 1.85), scDarkMat);
  scCabin.position.set(0, 0.78, -0.15);
  const scStripe = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.1, 4.1), scAccentMat);
  scStripe.position.y = 0.56;
  const scLightbar = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 0.28), scLightMat);
  scLightbar.position.set(0, 1.03, -0.1);
  scGroup.add(scChassis, scCabin, scStripe, scLightbar);
  const scWheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 12);
  scWheelGeo.rotateZ(Math.PI / 2);
  const scWheels: THREE.Mesh[] = [];
  for (const [wx, wz] of [
    [-0.9, 1.35],
    [0.9, 1.35],
    [-0.9, -1.35],
    [0.9, -1.35],
  ]) {
    const wMesh = new THREE.Mesh(scWheelGeo, scDarkMat);
    wMesh.position.set(wx, 0.32, wz);
    scGroup.add(wMesh);
    scWheels.push(wMesh);
  }
  scGroup.visible = true;
  scene.add(scGroup);
  const scVisualPos = new THREE.Vector3();
  const scVisualQuat = new THREE.Quaternion();
  let scVisualInit = false;
  let scStage: ScStage = 'PARKED';
  let scTrackT = track.pitLaneInfo.samplePitFrame ? 0.056 : 0.086;
  let scLane = track.pitLaneInfo.fastLaneOffset;
  let scSpeed = 0;
  let scLightsOn = false;
  let scLightsGreen = false;
  let scEnteredPitOnIn = false;
  let scBlinkTimer = 0;
  let leaderCarIdx = 0;
  let prevLeaderT = 0.06;
  let prevLeadToScM = track.length;
  let standingsOrder: number[] = Array.from({ length: initialCars.length }, (_, idx) => idx);

  // ---- Upgraded Rain Streaks Pool (260 wind-slanted streaks, zero per-frame alloc)
  const RAIN_COUNT = 260;
  const rainPositions = new Float32Array(RAIN_COUNT * 6);
  const rainSeeds = new Float32Array(RAIN_COUNT * 3);
  for (let r = 0; r < RAIN_COUNT; r++) {
    rainSeeds[r * 3] = (Math.random() - 0.5) * 65;
    rainSeeds[r * 3 + 1] = Math.random() * 26;
    rainSeeds[r * 3 + 2] = (Math.random() - 0.5) * 65;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  const rainMat = new THREE.LineBasicMaterial({ color: 0xdbeafe, transparent: true, opacity: 0.48 });
  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.frustumCulled = false;
  rainLines.visible = false;
  scene.add(rainLines);
  let curRainIntensity = 0;
  let curWaterDepthMm = 0;
  const rainColDry = SKY_HORIZON.clone();
  const rainColWet = new THREE.Color(0x525c6e);
  const fogColTmp = new THREE.Color();
  const applyLightingPreset = (tod: RaceTimeOfDay) => {
    const preset = SKY_PRESETS[tod] ?? SKY_PRESETS.TWILIGHT;
    activeLightingPreset = preset;
    skyTopTmp.setHex(preset.top);
    skyMidTmp.setHex(preset.mid);
    skyHorTmp.setHex(preset.horizon);
    updateSkyDomeColors(sky, skyTopTmp, skyMidTmp, skyHorTmp);
    renderer.setClearColor(skyHorTmp, 1);
    renderer.toneMappingExposure = preset.exposure;
    rainColDry.copy(skyHorTmp);
    rainColWet.setHex(preset.fogWet);
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.color.copy(skyHorTmp).multiplyScalar(tod === 'TWILIGHT' ? 0.92 : 1.0);
    }
    hemiLight.color.setHex(preset.hemiSky);
    hemiLight.groundColor.setHex(preset.hemiGround);
    hemiLight.intensity = preset.hemiInt;
    sun.color.setHex(preset.sunColor);
    sun.intensity = preset.sunInt;
    rimLight.color.setHex(preset.rimColor);
    rimLight.intensity = preset.rimInt;
  };
  applyLightingPreset(CIRCUITS[currentCircuitId]?.timeOfDay ?? 'TWILIGHT');

  // ---- Lightweight Debris, Sparks & Spray/Smoke Pools (zero per-frame alloc)
  const DEBRIS_COUNT = 16;
  const debrisGeo = new THREE.BoxGeometry(0.22, 0.08, 0.26);
  const debrisMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
  const debrisMeshes: THREE.Mesh[] = [];
  const debrisVel: THREE.Vector3[] = [];
  const debrisLife = new Float32Array(DEBRIS_COUNT);
  for (let d = 0; d < DEBRIS_COUNT; d++) {
    const dm = new THREE.Mesh(debrisGeo, debrisMat);
    dm.visible = false;
    scene.add(dm);
    debrisMeshes.push(dm);
    debrisVel.push(new THREE.Vector3());
  }
  const spawnDebris = (origin: THREE.Vector3, count: number) => {
    let left = count;
    for (let d = 0; d < DEBRIS_COUNT && left > 0; d++) {
      if (debrisLife[d] <= 0) {
        debrisLife[d] = 1.1;
        debrisMeshes[d].visible = true;
        debrisMeshes[d].position.set(origin.x, origin.y + 0.35, origin.z);
        debrisVel[d].set((Math.random() - 0.5) * 15, 3.2 + Math.random() * 4.8, (Math.random() - 0.5) * 15);
        left--;
      }
    }
  };

  const SPARK_COUNT = 22;
  const sparkGeo = new THREE.BoxGeometry(0.11, 0.06, 0.14);
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffb300 });
  const sparkMeshes: THREE.Mesh[] = [];
  const sparkVel: THREE.Vector3[] = [];
  const sparkLife = new Float32Array(SPARK_COUNT);
  for (let s = 0; s < SPARK_COUNT; s++) {
    const sm = new THREE.Mesh(sparkGeo, sparkMat);
    sm.visible = false;
    scene.add(sm);
    sparkMeshes.push(sm);
    sparkVel.push(new THREE.Vector3());
  }
  const spawnSparks = (origin: THREE.Vector3, count: number) => {
    let left = count;
    for (let s = 0; s < SPARK_COUNT && left > 0; s++) {
      if (sparkLife[s] <= 0) {
        sparkLife[s] = 0.45 + Math.random() * 0.25;
        sparkMeshes[s].visible = true;
        sparkMeshes[s].position.set(origin.x, origin.y + 0.28, origin.z);
        sparkVel[s].set((Math.random() - 0.5) * 18, 2.2 + Math.random() * 5.2, (Math.random() - 0.5) * 18);
        left--;
      }
    }
  };

  const SMOKE_COUNT = 52;
  const smokeGeo = new THREE.IcosahedronGeometry(0.28, 0);
  const smokeMeshes: THREE.Mesh[] = [];
  const smokeMats: THREE.MeshBasicMaterial[] = [];
  const smokeVel: THREE.Vector3[] = [];
  const smokeLife = new Float32Array(SMOKE_COUNT);
  const smokeMaxLife = new Float32Array(SMOKE_COUNT);
  const smokeBaseScale = new Float32Array(SMOKE_COUNT);
  for (let k = 0; k < SMOKE_COUNT; k++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
    });
    const m = new THREE.Mesh(smokeGeo, mat);
    m.visible = false;
    scene.add(m);
    smokeMeshes.push(m);
    smokeMats.push(mat);
    smokeVel.push(new THREE.Vector3());
  }
  const spawnSmoke = (
    origin: THREE.Vector3,
    count: number,
    colorHex: number,
    scale: number,
    riseVel: number,
    spread = 2.6,
  ) => {
    let left = count;
    for (let k = 0; k < SMOKE_COUNT && left > 0; k++) {
      if (smokeLife[k] <= 0) {
        const life = 0.65 + Math.random() * 0.45;
        smokeLife[k] = life;
        smokeMaxLife[k] = life;
        smokeBaseScale[k] = scale;
        smokeMats[k].color.setHex(colorHex);
        smokeMats[k].opacity = 0.45;
        smokeMeshes[k].visible = true;
        smokeMeshes[k].scale.setScalar(scale);
        smokeMeshes[k].position.set(
          origin.x + (Math.random() - 0.5) * 0.45,
          origin.y + 0.25,
          origin.z + (Math.random() - 0.5) * 0.45,
        );
        smokeVel[k].set(
          (Math.random() - 0.5) * spread,
          riseVel + Math.random() * 1.4,
          (Math.random() - 0.5) * spread,
        );
        left--;
      }
    }
  };

  // ---- Cars & Smooth Critically-Damped Physics State
  const carCount = initialCars.length;
  const cars: F1Car2026Rig[] = [];
  const carT: number[] = [];
  const carLane: number[] = [];
  const carLaneVel: number[] = [];
  const carLaneAcc: number[] = [];
  const carFilteredTarget: number[] = [];
  const carSpeed: number[] = [];
  const carAccel: number[] = [];
  const carSteer: number[] = [];
  const carRoll: number[] = [];
  const carPitch: number[] = [];
  const carYawOffset: number[] = [];
  const carYawVel: number[] = [];
  const carBankRad: number[] = [];
  const carKerbVib: number[] = [];
  const bankUpTmp = new THREE.Vector3();
  const aeroOpen: number[] = [];
  const aeroRearOpen: number[] = [];
  const carQuats: THREE.Quaternion[] = [];
  const carVisualPos: THREE.Vector3[] = [];
  const carVisualInit: boolean[] = [];
  // Arc-following visual interpolation state: the rendered car rides the real curve between sim ticks,
  // so cornering stays silky even at 15x/30x fast-forward (no polygonal chords or heading snaps).
  const carVisT: number[] = [];
  const carVisLane: number[] = [];
  const carVisLaneMid: number[] = [];
  const carVisLanePrev: number[] = [];
  const carVisLaneVel: number[] = [];
  const carInputs: CarSimInput[] = [...initialCars];
  const contactCooldown = new Map<number, number>();

  // Standing Start launch reactions & per-car SF line crossing tracker
  const launchDelay: number[] = [];
  const carCrossedLaunchSf: boolean[] = [];
  let launchTimer = 0;
  let startCamTimer = 0;

  // Real Team Pit Stop state
  const pitRequested: boolean[] = [];
  const pitPhase: PitPhase[] = [];
  const pitBoxTimer: number[] = [];
  const pitBoxTotal: number[] = [];
  const pitPenaltySec: number[] = [];
  const pitCompound: TyreCompound[] = [];
  const pitRepairWing: boolean[] = [];
  const pitDoneRepair: boolean[] = [];
  const pitLaneElapsed: number[] = [];
  const pitLastStationary: number[] = [];
  const pitLastTyreChange: number[] = [];
  const pitLastServedPen: number[] = [];
  const pitHoldTimer: number[] = [];
  const doubleStackNotified: boolean[] = [];
  const inGarage: boolean[] = [];
  let sessionKind: SessionKind = 'RACE';

  // Smooth Crash / Spin / DNF Physics State
  const crashKind: CrashKind[] = [];
  const crashTimer: number[] = [];
  const crashYawSpin: number[] = [];
  const crashYawVel: number[] = [];
  const crashSlideLane: number[] = [];
  const crashBounceY: number[] = [];
  const crashBounceVel: number[] = [];
  let kerbClock = 0;
  const carDnf: boolean[] = [];
  const dnfRecoveryTimer: number[] = [];
  const dnfRecovered: boolean[] = [];
  const redInPit: boolean[] = [];
  const redPitSlot: number[] = [];
  let redSlotCount = 0;

  let currentFlag: RaceFlag = 'GREEN';

  for (let i = 0; i < carCount; i++) {
    const rig = createF1Car2026();
    rig.setLivery(initialCars[i].livery);
    rig.setTyreCompound(initialCars[i].tyre);
    scene.add(rig.root);
    cars.push(rig);

    const startLane = i % 2 === 0 ? -2.4 : 2.4;
    // Car center sits 2.65m behind the front white grid box line so nose & front tyres stay cleanly BEHIND the white line
    carT.push((1 + 0.06 - (14 + i * 8 + 2.65) / track.length) % 1);
    carLane.push(startLane);
    carLaneVel.push(0);
    carLaneAcc.push(0);
    carFilteredTarget.push(startLane);
    carSpeed.push(initialCars[i].speedKmh);
    carAccel.push(0);
    carSteer.push(0);
    carRoll.push(0);
    carPitch.push(0);
    carYawOffset.push(0);
    carYawVel.push(0);
    carBankRad.push(0);
    carKerbVib.push(0);
    aeroOpen.push(1);
    aeroRearOpen.push(1);
    carQuats.push(new THREE.Quaternion());
    carVisualPos.push(new THREE.Vector3());
    carVisualInit.push(false);
    carVisT.push(0);
    carVisLane.push(startLane);
    carVisLaneMid.push(startLane);
    carVisLanePrev.push(startLane);
    carVisLaneVel.push(0);

    const sk = initialCars[i].personality?.skill ?? 0.7;
    launchDelay.push(0.18 + (1 - sk) * 0.14 + ((i * 37) % 7) * 0.015);
    carCrossedLaunchSf.push(false);

    pitRequested.push(false);
    pitPhase.push('NONE');
    pitBoxTimer.push(0);
    pitBoxTotal.push(0);
    pitPenaltySec.push(0);
    pitCompound.push(initialCars[i].tyre);
    pitRepairWing.push(false);
    pitDoneRepair.push(false);
    pitLaneElapsed.push(0);
    pitLastStationary.push(0);
    pitLastTyreChange.push(0);
    pitLastServedPen.push(0);
    pitHoldTimer.push(0);
    doubleStackNotified.push(false);
    inGarage.push(false);

    crashKind.push('NONE');
    crashTimer.push(0);
    crashYawSpin.push(0);
    crashYawVel.push(0);
    crashSlideLane.push(startLane);
    crashBounceY.push(0);
    crashBounceVel.push(0);
    carDnf.push(false);
    dnfRecoveryTimer.push(0);
    dnfRecovered.push(false);
    redInPit.push(false);
    redPitSlot.push(-1);
  }

  const markDnf = (idx: number, reason: 'WALL' | 'COLLISION' | 'PU' = 'COLLISION') => {
    if (!carDnf[idx]) {
      carDnf[idx] = true;
      pitRequested[idx] = false;
      pitPhase[idx] = 'NONE';
      dnfRecovered[idx] = false;
      // Realistic marshal/crane clearance estimate in simulation seconds (~2-3 SC laps for crashes, ~1.5-2 laps for edge PU stop)
      const onRacingSurface = Math.abs(carLane[idx]) < 7.5;
      const baseSec = reason === 'PU' && !onRacingSurface ? 115 : onRacingSurface ? 210 : 170;
      const jitterSec = reason === 'PU' ? 50 : 95;
      dnfRecoveryTimer[idx] = baseSec + Math.random() * jitterSec;
    }
  };

  // ---- Per-driver AI (recreated when the active 1:1 circuit is swapped)
  const aiPersonalities = initialCars.map((c) => c.personality ?? DEFAULT_PERSONALITY);
  let ai = createRaceAI(track, aiPersonalities, aiCallbacks, ACTIVE_REGULATIONS);
  const frames: AICarFrame[] = initialCars.map(() => ({ t: 0, lane: 0, speedKmh: 0, baseKmh: 0, tyreLife: 100 }));
  const decisions: AIDecision[] = initialCars.map((_, i) => ({
    targetLane: carLane[i],
    speedFactor: 1,
    lateralRate: 3.5,
  }));

  let activeCarIndex = 0;
  let speedMultiplier: SpeedMultiplier = 1;
  let renderPaused = false;

  // ---- Camera / Input (F1 Manager PC Presets)
  let preset: CameraPreset = 'tv';
  let activeBroadcastIdx = 0;
  let orbitYaw = 0.65;
  let orbitPitch = 0.38;
  let orbitDist = 6.5;
  let topYawOffset = 0;
  let topPitchOffset = 0;
  let zoomScale = 1.0;
  const pointers = new Map<number, { x: number; y: number }>();
  let lastPinchDist = 0;
  const currentCamPos = new THREE.Vector3();
  const currentLookAt = new THREE.Vector3();
  let camInitialised = false;

  // ---- 3D Ring-Buffer Instant Crash Replay (zero GC per-frame)
  const REPLAY_RING_CAP = 75;
  const REPLAY_CLIP_CAP = 78;
  const FRAME_FLOATS = carCount * 8; // px, py, pz, qx, qy, qz, qw, vis
  const replayRing = new Float32Array(REPLAY_RING_CAP * FRAME_FLOATS);
  let replayRingHead = 0;
  let replayRingCount = 0;
  let replaySampleAcc = 0;

  const replayClip = new Float32Array(REPLAY_CLIP_CAP * FRAME_FLOATS);
  const savedLive = new Float32Array(FRAME_FLOATS);
  let replayClipCount = 0;
  let replayTailNeeded = 0;
  let replayCursor = 0;
  let replayDelayTimer = 0;
  let replayImpactFrameIdx = 0;
  let replayActive = false;
  const replayPip = document.getElementById('replay-pip');
  const replayViewport = document.getElementById('rp-viewport');
  const REPLAY_DELAY = 2.2;
  let replayReadyUntil = 0;
  function stopIncidentReplay() {
    replayActive = false;
    replayDelayTimer = replayReadyUntil = replayCursor = 0;
    replayTailNeeded = replayClipCount = 0;
    replayPip?.classList.add('hidden');
  }
  let replayFocusCar = 0;
  let replayTitle = 'REPLAY · INCIDENT';
  let replayCaption = '';
  const replayCamera = new THREE.PerspectiveCamera(42, 16 / 9, 1, 2600);
  const repPosA = new THREE.Vector3();
  const repPosB = new THREE.Vector3();
  const repQuatA = new THREE.Quaternion();
  const repQuatB = new THREE.Quaternion();
  const repFwd = new THREE.Vector3();
  const repSide = new THREE.Vector3();
  const repLook = new THREE.Vector3();

  const captureCarFrame = (dest: Float32Array, frameOffset: number) => {
    const base = frameOffset * FRAME_FLOATS;
    for (let i = 0; i < carCount; i++) {
      const o = base + i * 8;
      const root = cars[i].root;
      dest[o] = root.position.x;
      dest[o + 1] = root.position.y;
      dest[o + 2] = root.position.z;
      dest[o + 3] = root.quaternion.x;
      dest[o + 4] = root.quaternion.y;
      dest[o + 5] = root.quaternion.z;
      dest[o + 6] = root.quaternion.w;
      dest[o + 7] = root.visible ? 1 : 0;
    }
  };

  const restoreSavedFrame = (src: Float32Array) => {
    for (let i = 0; i < carCount; i++) {
      const o = i * 8;
      const root = cars[i].root;
      root.position.set(src[o], src[o + 1], src[o + 2]);
      root.quaternion.set(src[o + 3], src[o + 4], src[o + 5], src[o + 6]);
      root.visible = src[o + 7] > 0.5;
    }
  };

  const getPinchDist = () => {
    const pts = Array.from(pointers.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  };
  const applyZoom = (delta: number) => {
    if (preset === 'inspect') orbitDist = THREE.MathUtils.clamp(orbitDist + delta, 1.8, 45.0);
    else zoomScale = THREE.MathUtils.clamp(zoomScale + delta * 0.18, 0.45, 3.0);
  };
  const onPointerDown = (e: PointerEvent) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) lastPinchDist = getPinchDist();
  };
  const onPointerMove = (e: PointerEvent) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      if (preset === 'inspect') {
        orbitYaw -= dx * 0.008;
        orbitPitch = THREE.MathUtils.clamp(orbitPitch + dy * 0.006, 0.1, 1.32);
      } else if (preset === 'top') {
        topYawOffset -= dx * 0.007;
        topPitchOffset = THREE.MathUtils.clamp(topPitchOffset + dy * 0.005, -0.32, 0.78);
      }
    } else if (pointers.size === 2) {
      const dist = getPinchDist();
      if (lastPinchDist > 0) applyZoom((lastPinchDist - dist) * 0.012);
      lastPinchDist = dist;
    }
  };
  const onPointerUp = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return;
    // Rebase when a third contact lifts or is cancelled during a pinch.
    lastPinchDist = pointers.size === 2 ? getPinchDist() : 0;
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    applyZoom(e.deltaY * 0.003);
  };
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  const resize = () => {
    const w = canvas.clientWidth || 360;
    const h = canvas.clientHeight || 240;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  // ---- Minimap (bounds recomputed whenever the 1:1 circuit changes or the HUD size changes)
  // 07-minimap: the 2D backing store follows the CSS content box × DPR so the map stays crisp
  // in both compact and expanded states; drawing happens in CSS pixels via setTransform.
  const mmCtx = minimapCanvas?.getContext('2d') ?? null;
  const mmClampDpr = () => Math.max(1, Math.min(3, window.devicePixelRatio || 1));
  let mmCssW = Math.max(1, minimapCanvas?.clientWidth || minimapCanvas?.width || 90);
  let mmCssH = Math.max(1, minimapCanvas?.clientHeight || minimapCanvas?.height || 68);
  let mmDpr = mmClampDpr();
  const syncMinimapBacking = () => {
    if (!minimapCanvas) return;
    const w = Math.max(1, Math.round(mmCssW * mmDpr));
    const h = Math.max(1, Math.round(mmCssH * mmDpr));
    if (minimapCanvas.width !== w) minimapCanvas.width = w;
    if (minimapCanvas.height !== h) minimapCanvas.height = h;
  };
  syncMinimapBacking();
  let minX = 0;
  let maxX = 1;
  let minZ = 0;
  let maxZ = 1;
  const mmPad = 6;
  let mmScale = 1;
  let mmOffX = mmPad;
  let mmOffY = mmPad;
  const toMmX = (x: number) => mmOffX + (x - minX) * mmScale;
  const toMmY = (z: number) => mmOffY + (z - minZ) * mmScale;
  const mmBgCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const mmBgCtx = mmBgCanvas?.getContext('2d') ?? null;
  let mmBgDirty = true;
  const recomputeMinimapBounds = () => {
    minX = Infinity;
    maxX = -Infinity;
    minZ = Infinity;
    maxZ = -Infinity;
    for (const p of track.minimapPoints) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.z);
      maxZ = Math.max(maxZ, p.z);
    }
    if (!Number.isFinite(minX) || !Number.isFinite(minZ)) {
      minX = 0;
      maxX = 1;
      minZ = 0;
      maxZ = 1;
    }
    const usableW = Math.max(1, mmCssW - mmPad * 2);
    const usableH = Math.max(1, mmCssH - mmPad * 2);
    mmScale = Math.min(usableW / Math.max(1, maxX - minX), usableH / Math.max(1, maxZ - minZ));
    // Center the real circuit geometry inside the map box (uniform scale, never stretched).
    mmOffX = mmPad + (usableW - (maxX - minX) * mmScale) * 0.5;
    mmOffY = mmPad + (usableH - (maxZ - minZ) * mmScale) * 0.5;
    mmBgDirty = true;
  };
  const rebuildMinimapBg = (s: number) => {
    if (!mmBgCanvas || !mmBgCtx) return;
    const bw = Math.max(1, Math.round(mmCssW * mmDpr));
    const bh = Math.max(1, Math.round(mmCssH * mmDpr));
    if (mmBgCanvas.width !== bw) mmBgCanvas.width = bw;
    if (mmBgCanvas.height !== bh) mmBgCanvas.height = bh;
    mmBgCtx.setTransform(mmDpr, 0, 0, mmDpr, 0, 0);
    mmBgCtx.clearRect(0, 0, mmCssW, mmCssH);
    const pts = track.minimapPoints;
    if (pts.length > 1) {
      mmBgCtx.beginPath();
      for (let idx = 0; idx < pts.length; idx++) {
        const p = pts[idx];
        if (idx === 0) mmBgCtx.moveTo(toMmX(p.x), toMmY(p.z));
        else mmBgCtx.lineTo(toMmX(p.x), toMmY(p.z));
      }
      mmBgCtx.closePath();
      mmBgCtx.lineJoin = 'round';
      mmBgCtx.lineCap = 'round';
      // Dark casing + light track line keeps the real circuit readable over any 3D background.
      mmBgCtx.strokeStyle = 'rgba(6, 12, 22, 0.72)';
      mmBgCtx.lineWidth = 3.4 * s;
      mmBgCtx.stroke();
      mmBgCtx.strokeStyle = 'rgba(226, 236, 250, 0.85)';
      mmBgCtx.lineWidth = 1.7 * s;
      mmBgCtx.stroke();
      // Start/finish tick using the first real geometry point and its tangent.
      const p0 = pts[0];
      const p1 = pts[Math.min(pts.length - 1, 8)];
      const tdx = toMmX(p1.x) - toMmX(p0.x);
      const tdy = toMmY(p1.z) - toMmY(p0.z);
      const tlen = Math.hypot(tdx, tdy) || 1;
      const nx = -tdy / tlen;
      const ny = tdx / tlen;
      const tick = 3.6 * s;
      mmBgCtx.beginPath();
      mmBgCtx.moveTo(toMmX(p0.x) - nx * tick, toMmY(p0.z) - ny * tick);
      mmBgCtx.lineTo(toMmX(p0.x) + nx * tick, toMmY(p0.z) + ny * tick);
      mmBgCtx.strokeStyle = '#f8fafc';
      mmBgCtx.lineWidth = 1.3 * s;
      mmBgCtx.stroke();
    }
    mmBgDirty = false;
  };
  recomputeMinimapBounds();
  let minimapTimer = 0;
  const drawMinimap = () => {
    if (!mmCtx || !minimapCanvas) return;
    if (mmCssW < 8 || mmCssH < 8 || minimapCanvas.offsetParent === null) return;
    mmCtx.setTransform(mmDpr, 0, 0, mmDpr, 0, 0);
    mmCtx.clearRect(0, 0, mmCssW, mmCssH);
    // Marker size multiplier: 1 in the compact map, grows with the expanded map.
    const s = Math.max(1, Math.min(mmCssW / 90, mmCssH / 68));
    if (mmBgCanvas && mmBgCtx) {
      if (mmBgDirty) rebuildMinimapBg(s);
      mmCtx.drawImage(mmBgCanvas, 0, 0, mmCssW, mmCssH);
    }
    // Full live grid from real car positions: regular cars, then both player cars, then the
    // camera focus car so the focus halo always sits on top.
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < carCount; i++) {
        if (carDnf[i] && dnfRecovered[i]) continue;
        const isFocus = i === activeCarIndex;
        const isPlayer = carInputs[i]?.isPlayer === true;
        const carPass = isFocus ? 2 : isPlayer ? 1 : 0;
        if (carPass !== pass) continue;
        const pos = cars[i].root.position;
        const x = toMmX(pos.x);
        const y = toMmY(pos.z);
        if (isFocus) {
          if (isPlayer) {
            mmCtx.beginPath();
            mmCtx.arc(x, y, 5.4 * s, 0, Math.PI * 2);
            mmCtx.strokeStyle = '#00d2ff';
            mmCtx.lineWidth = 1.2 * s;
            mmCtx.stroke();
          }
          mmCtx.beginPath();
          mmCtx.arc(x, y, 4.5 * s, 0, Math.PI * 2);
          mmCtx.strokeStyle = '#ffffff';
          mmCtx.lineWidth = 1.35 * s;
          mmCtx.stroke();
          mmCtx.beginPath();
          mmCtx.arc(x, y, 3.3 * s, 0, Math.PI * 2);
          mmCtx.fillStyle = '#ffffff';
          mmCtx.fill();
        } else if (isPlayer) {
          mmCtx.beginPath();
          mmCtx.arc(x, y, 4.2 * s, 0, Math.PI * 2);
          mmCtx.strokeStyle = '#00d2ff';
          mmCtx.lineWidth = 1.3 * s;
          mmCtx.stroke();
          mmCtx.beginPath();
          mmCtx.arc(x, y, 2.8 * s, 0, Math.PI * 2);
          mmCtx.fillStyle = carInputs[i].livery.primary;
          mmCtx.fill();
          mmCtx.strokeStyle = 'rgba(5, 10, 18, 0.75)';
          mmCtx.lineWidth = 0.8 * s;
          mmCtx.stroke();
        } else {
          mmCtx.beginPath();
          mmCtx.arc(x, y, 2.05 * s, 0, Math.PI * 2);
          mmCtx.fillStyle = carInputs[i].livery.primary;
          mmCtx.fill();
          mmCtx.strokeStyle = 'rgba(5, 10, 18, 0.75)';
          mmCtx.lineWidth = 0.8 * s;
          mmCtx.stroke();
        }
      }
    }
    if (scStage !== 'PARKED') {
      const sx = toMmX(scGroup.position.x);
      const sy = toMmY(scGroup.position.z);
      const scR = 3.2 * s;
      mmCtx.fillStyle = scLightsGreen ? '#00e676' : '#ffb300';
      mmCtx.fillRect(sx - scR, sy - scR, scR * 2, scR * 2);
      mmCtx.strokeStyle = 'rgba(5, 10, 18, 0.8)';
      mmCtx.lineWidth = 1;
      mmCtx.strokeRect(sx - scR, sy - scR, scR * 2, scR * 2);
      if (mmCssW >= 120) {
        mmCtx.font = `bold ${Math.round(7.5 * s)}px Consolas, monospace`;
        mmCtx.textAlign = 'left';
        mmCtx.textBaseline = 'middle';
        mmCtx.fillStyle = '#fef08a';
        mmCtx.fillText('SC', sx + scR + 2 * s, sy);
      }
    }
  };

  // ---- Simulation step (AI + critically-damped dynamics + real team pit boxes + collisions)
  let { entryT, wallStartT, wallEndT, exitT, fastLaneOffset, boxLaneOffset, teamBoxes } =
    track.pitLaneInfo;
  let pitLimit = track.pitLaneInfo.speedLimitKmh ?? ACTIVE_REGULATIONS.pitLane.speedLimitKmh;
  const defaultCrewSec = ACTIVE_REGULATIONS.pitLane.stationaryChangeSec;
  const TEAM_CREW_BASE_SEC: Record<string, number> = {
    RBR: Math.max(1.98, defaultCrewSec - 0.25),
    MCL: Math.max(2.02, defaultCrewSec - 0.2),
    APX: Math.max(2.05, defaultCrewSec - 0.16),
    FER: defaultCrewSec - 0.06,
    MER: defaultCrewSec,
    AST: defaultCrewSec + 0.12,
    WIL: defaultCrewSec + 0.18,
    ALP: defaultCrewSec + 0.22,
    HAA: defaultCrewSec + 0.26,
    AUD: defaultCrewSec + 0.2,
    CAD: defaultCrewSec + 0.3,
  };
  // TASK-21: kru pit pemain (short tim aktif) + kelelahan 0..100 → peluang slow stop.
  let playerPitCrewTeamShort = 'APX';
  let playerPitCrewFatiguePct = 0;

  // Reusable scratch containers for simulate() & animate() (zero GC per substep / frame)
  const liveBaseSpeed = new Float32Array(carCount);
  const queueAhead = new Int16Array(carCount);
  const activeQueue: number[] = [];
  const boxOccupantByTeam = new Map<string, number>();
  const exitNearBoxByTeam = new Map<string, number>();
  const activePriority = new Map<string, number>();
  const hasSecondQueued = new Map<string, boolean>();
  const activeStopPool = new Map<string, ActivePitStopInfo>();
  const particleOriginTmp = new THREE.Vector3();

  const simulate = (h: number) => {
    if (currentFlag === 'PRE_START' || currentFlag === 'RED') {
      for (let i = 0; i < carCount; i++) {
        carSpeed[i] = 0;
        carAccel[i] = 0;
        carLaneVel[i] = 0;
      }
      return;
    }

    if (launchTimer < 30) launchTimer += h;

    for (let i = 0; i < carCount; i++) {
      const inp = carInputs[i];
      const baseAtT = track.getTargetSpeedKmh(carT[i]);
      const straightAtT = track.isStraightAt(carT[i]);
      const baseKmh =
        inp.speedScale !== undefined
          ? inp.speedScale <= 0
            ? 0
            : Math.min(
                342,
                baseAtT * inp.speedScale +
                  (straightAtT ? (inp.straightBoostKmh ?? 0) : 0) +
                  (inp.slipstreamKmh ?? 0),
              )
          : inp.speedKmh;
      liveBaseSpeed[i] = baseKmh;

      const f = frames[i];
      f.t = carT[i];
      f.lane = carLane[i];
      f.speedKmh = carSpeed[i];
      f.baseKmh = baseKmh;
      f.tyreLife = inp.tyreLife;
      f.teamShort = inp.teamShort;
      f.tactics = inp.tactics;
      f.ego = inp.ego;
      f.emotionStability = inp.emotionStability;
      f.dnf = carDnf[i] || Boolean(inp.dnf);
      f.inPit = pitPhase[i] !== 'NONE' || inGarage[i];
      f.recovered = dnfRecovered[i];
    }
    ai.step(h, frames, decisions, currentFlag, launchTimer, curWaterDepthMm, sessionKind !== 'RACE');

    // Precompute single-file active race queue order + team garage box occupancy for double-stacking
    queueAhead.fill(-1);
    activeQueue.length = 0;
    for (let sIdx = 0; sIdx < standingsOrder.length; sIdx++) {
      const id = standingsOrder[sIdx];
      if (!carDnf[id] && pitPhase[id] === 'NONE') activeQueue.push(id);
    }
    for (let qIdx = 1; qIdx < activeQueue.length; qIdx++) {
      queueAhead[activeQueue[qIdx]] = activeQueue[qIdx - 1];
    }

    boxOccupantByTeam.clear();
    exitNearBoxByTeam.clear();
    if (currentFlag !== 'RED_RETURN') {
      for (let k = 0; k < carCount; k++) {
        if (carDnf[k] || pitPhase[k] === 'NONE') continue;
        const tm = carInputs[k].teamShort;
        const bT = teamBoxes[tm] ?? teamBoxes.APX;
        if (pitPhase[k] === 'BOX') {
          boxOccupantByTeam.set(tm, k);
        } else if (pitPhase[k] === 'EXIT') {
          const pastBoxM = ((carT[k] - bT + 1) % 1) * track.length;
          if (pastBoxM < 8.5) exitNearBoxByTeam.set(tm, k);
        }
      }
    }

    for (let i = 0; i < carCount; i++) {
      const d = decisions[i];
      const prevT = carT[i];

      if (inGarage[i] || (carDnf[i] && dnfRecovered[i])) {
        carSpeed[i] = 0;
        carAccel[i] = 0;
        carLaneVel[i] = 0;
        continue;
      }

      // Red Flag Pit Lane Return queue handling
      if (currentFlag === 'RED_RETURN' && !carDnf[i]) {
        if (redInPit[i]) {
          carSpeed[i] = 0;
          carAccel[i] = 0;
          carLaneVel[i] = 0;
          continue;
        }
        if (pitPhase[i] === 'NONE') {
          const canEnterPitFunnel = track.pitLaneInfo.samplePitFrame
            ? prevT >= entryT - 0.008 && prevT <= entryT + 0.004
            : prevT >= entryT - 0.008 || prevT < wallStartT - 0.004;
          if (canEnterPitFunnel) {
            pitPhase[i] = 'ENTRY';
            pitRequested[i] = false;
          }
        }
      }

      // Normal Pit Entry Detection (enter open funnel around entryT = 0.992 well before pit wall)
      if (currentFlag !== 'RED_RETURN' && pitRequested[i] && pitPhase[i] === 'NONE') {
        const inEntryWindow = prevT >= entryT - 0.006 && prevT <= (track.pitLaneInfo.samplePitFrame ? entryT + 0.004 : 0.999);
        if (inEntryWindow) {
          pitPhase[i] = 'ENTRY';
          pitRequested[i] = false;
          pitLaneElapsed[i] = 0;
        }
      }

      let targetSpeed = liveBaseSpeed[i] * d.speedFactor;
      let desiredLane = d.targetLane;
      let maxLatRate = d.lateralRate;

      // Authentic Single-File Safety Car Train & Zero-Overtake Discipline
      if (pitPhase[i] === 'NONE' && !carDnf[i]) {
        if (currentFlag === 'SC' || currentFlag === 'SC_IN') {
          if (i === leaderCarIdx) {
            if (scStage === 'LEADING') {
              const gapToScM = ((scTrackT - prevT + 1) % 1) * track.length;
              desiredLane = scLane;
              if (gapToScM < 45) {
                targetSpeed = Math.min(
                  targetSpeed,
                  scSpeed * THREE.MathUtils.clamp((gapToScM - 8) / 14, 0.2, 1.02),
                );
              } else if (gapToScM > track.length - 25) {
                targetSpeed = Math.min(targetSpeed, scSpeed * 0.65);
              } else if (gapToScM < track.length * 0.78) {
                targetSpeed = Math.min(
                  liveBaseSpeed[i] * 0.76,
                  Math.max(targetSpeed, scSpeed * 1.2 + 30),
                );
              }
            } else {
              // SC exiting pit / awaiting leader: obey FIA SC delta immediately
              targetSpeed = Math.min(targetSpeed, liveBaseSpeed[i] * 0.64);
            }
          } else {
            const aheadId = queueAhead[i];
            if (aheadId >= 0) {
              const gapM = ((carT[aheadId] - prevT + 1) % 1) * track.length;
              if (gapM < 75) {
                desiredLane = carLane[aheadId];
                maxLatRate = Math.max(maxLatRate, 5.0);
              }
              if (gapM > track.length - 25) {
                targetSpeed = Math.min(targetSpeed, carSpeed[aheadId] * 0.7);
              } else if (gapM < 34) {
                targetSpeed = Math.min(
                  targetSpeed,
                  carSpeed[aheadId] * THREE.MathUtils.clamp((gapM - 7.5) / 14, 0.2, 1.02),
                );
              } else if (gapM < track.length * 0.78) {
                targetSpeed = Math.min(
                  liveBaseSpeed[i] * 0.78,
                  Math.max(targetSpeed, scSpeed * 1.25 + 35),
                );
              }
            }
          }
        } else if (currentFlag === 'VSC' || currentFlag === 'VSC_ENDING' || currentFlag === 'YELLOW') {
          const aheadId = queueAhead[i];
          if (aheadId >= 0) {
            const gapM = ((carT[aheadId] - prevT + 1) % 1) * track.length;
            if (gapM < 18) {
              targetSpeed = Math.min(
                targetSpeed,
                carSpeed[aheadId] * THREE.MathUtils.clamp((gapM - 7.5) / 10, 0.4, 1.0),
              );
            }
          }
        }
      }

      // Real F1 Team Garage Pit Pathing or Red Flag Fast-Lane Parking
      if (pitPhase[i] !== 'NONE') {
        if (currentFlag === 'RED_RETURN') {
          const beforeWall = track.pitLaneInfo.samplePitFrame
              ? (prevT >= entryT - 0.008 && prevT < entryT) || (prevT - entryT + 1) % 1 < (wallStartT - entryT + 1) % 1
              : prevT > 0.9 || prevT < wallStartT;
          if (beforeWall) {
            desiredLane = fastLaneOffset;
            maxLatRate = 10.5;
            if (track.pitLaneInfo.samplePitFrame || prevT > 0.993 || prevT < 0.5) targetSpeed = Math.min(targetSpeed, pitLimit);
          } else {
            if (redPitSlot[i] < 0) redPitSlot[i] = redSlotCount++;
            const stopT = (track.pitLaneInfo.samplePitFrame ? 0.05 : 0.084) - redPitSlot[i] * (6.8 / track.length);
            const distToStop = ((stopT - prevT + 1) % 1) * track.length;
            if (distToStop <= 2.2 || (prevT >= stopT && prevT < 0.12)) {
              carT[i] = stopT;
              carSpeed[i] = 0;
              carAccel[i] = 0;
              carLane[i] = fastLaneOffset;
              carFilteredTarget[i] = fastLaneOffset;
              carLaneVel[i] = 0;
              redInPit[i] = true;
              pitPhase[i] = 'NONE';
              let activeCount = 0;
              let parkedCount = 0;
              for (let k = 0; k < carCount; k++) {
                if (!carDnf[k]) {
                  activeCount++;
                  if (redInPit[k]) parkedCount++;
                }
              }
              if (activeCount > 0 && parkedCount >= activeCount) {
                raceCtrlCallbacks?.onRedAllInPit?.();
              }
              continue;
            }
            desiredLane = fastLaneOffset;
            maxLatRate = 8.5;
            targetSpeed = Math.min(pitLimit, Math.max(14, distToStop * 2.5));
          }
        } else {
          pitLaneElapsed[i] += h;
          const team = carInputs[i].teamShort;
          const boxT = teamBoxes[team] ?? teamBoxes.APX;
          const distToBox = ((boxT - prevT + 1) % 1) * track.length;

          if (pitPhase[i] === 'ENTRY') {
            const beforeWall = track.pitLaneInfo.samplePitFrame
              ? (prevT >= entryT - 0.008 && prevT < entryT) || (prevT - entryT + 1) % 1 < (wallStartT - entryT + 1) % 1
              : prevT > 0.9 || prevT < wallStartT;
            const boxOcc = boxOccupantByTeam.get(team) ?? -1;
            const exitOcc = exitNearBoxByTeam.get(team) ?? -1;
            const blockingMate = boxOcc >= 0 && boxOcc !== i ? boxOcc : exitOcc >= 0 && exitOcc !== i ? exitOcc : -1;

            if (beforeWall) {
              // Merge cleanly across into Fast Lane BEFORE pitWall begins at wallStartT
              desiredLane = fastLaneOffset;
              maxLatRate = 10.5;
              if (track.pitLaneInfo.samplePitFrame || prevT > 0.993 || prevT < 0.5) {
                targetSpeed = Math.min(targetSpeed, pitLimit);
              }
            } else if (distToBox > 24 && distToBox < track.length - 12) {
              desiredLane = fastLaneOffset;
              targetSpeed = Math.min(targetSpeed, pitLimit);
              maxLatRate = 7.5;
            } else if (blockingMate >= 0 && (distToBox <= 24 || distToBox >= track.length - 12)) {
              // Same-team Double-Stack queue: pause cleanly 7.2m behind pit box until teammate clears
              if (!doubleStackNotified[i]) {
                doubleStackNotified[i] = true;
                raceCtrlCallbacks?.onDoubleStack?.(blockingMate, i, team);
              }
              const pitSide = boxLaneOffset >= fastLaneOffset ? 1 : -1;
              const queueDist = distToBox >= track.length - 12 ? distToBox - track.length - 7.2 : distToBox - 7.2;
              const qBlend = THREE.MathUtils.clamp((24 - Math.min(24, distToBox)) / 20, 0, 1);
              desiredLane = THREE.MathUtils.lerp(fastLaneOffset, boxLaneOffset + pitSide * 1.5, qBlend);
              maxLatRate = 6.8;
              targetSpeed = queueDist > 0.5 ? Math.min(pitLimit, Math.max(0, queueDist * 2.4)) : 0;
            } else if (distToBox > 0.55 && distToBox < track.length - 12) {
              const boxBlend = THREE.MathUtils.clamp((24 - distToBox) / 20, 0, 1);
              desiredLane = THREE.MathUtils.lerp(fastLaneOffset, boxLaneOffset, boxBlend);
              targetSpeed = Math.min(pitLimit, Math.max(3.5, distToBox * 2.2));
              maxLatRate = 6.8;
            } else {
              carT[i] = boxT;
              carSpeed[i] = 0;
              carLaneVel[i] = 0;
              if (sessionKind !== 'RACE') {
                const pitSide = boxLaneOffset >= fastLaneOffset ? 1 : -1;
                carLane[i] = boxLaneOffset - pitSide * 1.5;
                carFilteredTarget[i] = boxLaneOffset - pitSide * 1.5;
                pitPhase[i] = 'NONE';
                pitRequested[i] = false;
                inGarage[i] = true;
                doubleStackNotified[i] = false;
                raceCtrlCallbacks?.onGarageEntered?.(i);
                continue;
              }
              carLane[i] = boxLaneOffset;
              carFilteredTarget[i] = boxLaneOffset;
              pitPhase[i] = 'BOX';
              pitHoldTimer[i] = 0;
              doubleStackNotified[i] = false;
              boxOccupantByTeam.set(team, i);
              const wingRepairExtra = pitRepairWing[i] ? 5.5 : 0;
              pitDoneRepair[i] = pitRepairWing[i];
              pitRepairWing[i] = false;
              const crewBase = TEAM_CREW_BASE_SEC[team] ?? defaultCrewSec;
              const gunVariance = (Math.random() - 0.45) * 0.36;
              // TASK-21: kru lelah (fatigue > 70%) → peluang wheel-gun jam / slow stop 4.8–6.5 dtk naik nyata.
              const crewFatigue = team === playerPitCrewTeamShort ? playerPitCrewFatiguePct : 0;
              const fatigueSlowChance =
                crewFatigue > 70 ? 0.05 + ((crewFatigue - 70) / 30) * 0.35 : 0.05;
              let slowGunPenalty = 0;
              if (Math.random() < fatigueSlowChance) {
                slowGunPenalty =
                  crewFatigue > 70 ? 2.6 + Math.random() * 1.8 : 0.75 + Math.random() * 0.55;
              }
              const tyreChangeSec = Math.max(1.92, crewBase + gunVariance + slowGunPenalty);
              const servedPen = pitPenaltySec[i];
              const stopDur = servedPen + tyreChangeSec + wingRepairExtra;
              pitLastTyreChange[i] = tyreChangeSec;
              pitLastStationary[i] = stopDur;
              pitLastServedPen[i] = servedPen;
              pitBoxTimer[i] = stopDur;
              pitBoxTotal[i] = stopDur;
              pitPenaltySec[i] = 0;
              continue;
            }

            // Multi-team Fast-Lane queueing so simultaneous pitters keep 6.8m spacing
            for (let j = 0; j < carCount; j++) {
              if (j === i || carDnf[j] || pitPhase[j] === 'NONE') continue;
              const dm = ((carT[j] - prevT + 1) % 1) * track.length;
              if (dm > 0 && dm < 14 && Math.abs(carLane[j] - carLane[i]) < 2.35) {
                targetSpeed = Math.min(
                  targetSpeed,
                  carSpeed[j] * THREE.MathUtils.clamp((dm - 6.8) / 7.2, 0, 1.0),
                );
              }
            }
          } else if (pitPhase[i] === 'BOX') {
            carSpeed[i] = 0;
            carAccel[i] = 0;
            carLaneVel[i] = 0;
            pitBoxTimer[i] -= h;
            if (pitBoxTimer[i] <= 0) {
              // Safe-Release check: wait briefly (max 1.8s) if another car is rushing past on Fast Lane
              let fastLaneUnsafe = false;
              if (pitHoldTimer[i] < 1.8) {
                for (let j = 0; j < carCount; j++) {
                  if (j === i || carDnf[j] || (pitPhase[j] !== 'ENTRY' && pitPhase[j] !== 'EXIT')) continue;
                  if (Math.abs(carLane[j] - fastLaneOffset) < 2.8) {
                    let dm = ((carT[j] - prevT + 1) % 1) * track.length;
                    if (dm > track.length * 0.5) dm -= track.length;
                    if (dm > -6.5 && dm < 5.0) {
                      fastLaneUnsafe = true;
                      break;
                    }
                  }
                }
              }
              if (fastLaneUnsafe) {
                pitHoldTimer[i] += h;
                pitBoxTimer[i] = 0.08;
                continue;
              }
              pitHoldTimer[i] = 0;
              pitBoxTimer[i] = 0;
              pitBoxTotal[i] = 0;
              pitPhase[i] = 'EXIT';
              if (boxOccupantByTeam.get(team) === i) boxOccupantByTeam.delete(team);
              exitNearBoxByTeam.set(team, i);
              onPitComplete?.(
                i,
                pitCompound[i],
                pitDoneRepair[i],
                pitLastStationary[i],
                pitLastTyreChange[i],
                pitLastServedPen[i],
              );
              pitDoneRepair[i] = false;
            }
            continue;
          } else if (pitPhase[i] === 'EXIT') {
            const pastWall = prevT >= wallEndT + 0.002 && prevT < 0.5;
            if (!pastWall) {
              // Ease smoothly out of garage box back onto Fast Lane, staying inside Pit Wall
              const distFromBox = ((prevT - boxT + 1) % 1) * track.length;
              const exitBlend = THREE.MathUtils.clamp(distFromBox / 16, 0, 1);
              desiredLane = THREE.MathUtils.lerp(boxLaneOffset, fastLaneOffset, exitBlend);
              targetSpeed = pitLimit;
              maxLatRate = 6.5;
            } else {
              desiredLane = track.pitLaneInfo.samplePitFrame ? fastLaneOffset : -5.4;
              maxLatRate = 6.2;
              if (prevT >= exitT && (track.pitLaneInfo.samplePitFrame || carLane[i] > -8.5)) {
                if (track.pitLaneInfo.samplePitFrame) { carLane[i] = 0; carLaneVel[i] = 0; carVisLane[i] = 0; carVisLaneMid[i] = 0; carVisLanePrev[i] = 0; }
                pitPhase[i] = 'NONE';
                doubleStackNotified[i] = false;
                carFilteredTarget[i] = track.pitLaneInfo.samplePitFrame ? 0 : -5.4;
                raceCtrlCallbacks?.onPitExit?.(i, pitLaneElapsed[i]);
              }
            }
            for (let j = 0; j < carCount; j++) {
              if (j === i || carDnf[j] || pitPhase[j] === 'NONE') continue;
              const dm = ((carT[j] - prevT + 1) % 1) * track.length;
              if (dm > 0 && dm < 14 && Math.abs(carLane[j] - carLane[i]) < 2.35) {
                targetSpeed = Math.min(
                  targetSpeed,
                  carSpeed[j] * THREE.MathUtils.clamp((dm - 6.8) / 7.2, 0, 1.0),
                );
              }
            }
          }
        }
      } else if (carInputs[i].dnf || carDnf[i]) {
        // Wrecked / DNF car stops dead on track (never drives back to pit!); vanishes once marshals finish clearing
        if (!carDnf[i]) markDnf(i, 'COLLISION');
        pitRequested[i] = false;
        pitPhase[i] = 'NONE';
        targetSpeed = 0;
        if (carSpeed[i] > 2.5) {
          desiredLane = crashSlideLane[i];
          maxLatRate = 3.2;
          crashYawVel[i] *= Math.exp(-h * 3.6);
          crashYawSpin[i] += crashYawVel[i] * h;
        } else {
          carSpeed[i] = 0;
          carAccel[i] = 0;
          carLaneVel[i] = 0;
          carLaneAcc[i] = 0;
          desiredLane = carLane[i];
          carFilteredTarget[i] = carLane[i];
          maxLatRate = 0;
          crashYawVel[i] = 0;
        }
        if (!dnfRecovered[i]) {
          // Marshal crane/recovery timer ticks in real simulation seconds -> directly drives Safety Car duration
          dnfRecoveryTimer[i] -= h;
          if (Math.random() < h * 1.1) {
            spawnSmoke(cars[i].root.position, 1, 0xcbd5e1, 0.9, 1.3);
          }
          if (dnfRecoveryTimer[i] <= 0) {
            dnfRecovered[i] = true;
            dnfRecoveryTimer[i] = 0;
            cars[i].root.visible = false;
            raceCtrlCallbacks?.onCarRecovered?.(i);
          }
        }
      } else if (crashTimer[i] > 0) {
        // Smooth damped spin/lockup/slide recovery
        crashTimer[i] -= h;
        targetSpeed = Math.min(targetSpeed, crashKind[i] === 'LOCKUP' ? 128 : 115);
        desiredLane = crashSlideLane[i];
        maxLatRate = crashKind[i] === 'LOCKUP' ? 4.8 : 4.2;
        crashYawVel[i] *= Math.exp(-h * 3.4);
        crashYawSpin[i] = crashYawSpin[i] * Math.exp(-h * 2.1) + crashYawVel[i] * h;
        if (crashTimer[i] <= 0) {
          crashKind[i] = 'NONE';
          crashYawSpin[i] = 0;
          crashYawVel[i] = 0;
        }
      } else if (launchTimer < launchDelay[i]) {
        // Standing start reaction delay
        targetSpeed = 0;
        desiredLane = carLane[i];
      }

      // Longitudinal: smooth F1 acceleration / braking limits
      const v = carSpeed[i];
      const accelLimit = Math.max(26, 118 - v * 0.26);
      const brakeLimit = pitPhase[i] === 'ENTRY' ? 145 : carDnf[i] ? 175 : 195;
      const dv = THREE.MathUtils.clamp(targetSpeed - v, -brakeLimit * h, accelLimit * h);
      carSpeed[i] = v + dv;
      carAccel[i] = THREE.MathUtils.lerp(carAccel[i], dv / Math.max(h, 0.001) / 3.6, 0.18);

      // Jerk-limited critically-damped lateral dynamics (fluid corner carving + silky S-curve lane changes)
      const trackRate = pitPhase[i] !== 'NONE' ? 9.0 : 6.6;
      carFilteredTarget[i] = THREE.MathUtils.lerp(carFilteredTarget[i], desiredLane, 1 - Math.exp(-h * trackRate));
      const rawLatAcc = THREE.MathUtils.clamp(
        (carFilteredTarget[i] - carLane[i]) * 15.5 - carLaneVel[i] * 8.3,
        -14.5,
        14.5,
      );
      const maxLatJerk = pitPhase[i] !== 'NONE' ? 80 : 30;
      carLaneAcc[i] += THREE.MathUtils.clamp(rawLatAcc - carLaneAcc[i], -maxLatJerk * h, maxLatJerk * h);
      carLaneVel[i] = THREE.MathUtils.clamp(carLaneVel[i] + carLaneAcc[i] * h, -maxLatRate, maxLatRate);
      carLane[i] += carLaneVel[i] * h;

      // Barrier / Wall impact check (only beyond outer edge of 9m runoff apron)
      if (pitPhase[i] === 'NONE' && !carDnf[i] && Math.abs(carLane[i]) > 12.6 && (prevT > 0.118 || prevT < 0.975)) {
        const wallSign = Math.sign(carLane[i]);
        carLane[i] = wallSign * 12.1;
        carLaneVel[i] *= -0.22;
        const impactSpd = carSpeed[i];
        spawnDebris(cars[i].root.position, impactSpd > 190 ? 10 : 4);
        spawnSparks(cars[i].root.position, impactSpd > 190 ? 14 : 6);
        spawnSmoke(cars[i].root.position, 3, 0xcbd5e1, 1.2, 1.4);
        if (impactSpd > 215) {
          markDnf(i, 'WALL');
          crashKind[i] = 'WALL_IMPACT';
          crashYawVel[i] = -wallSign * 2.1;
          crashBounceVel[i] = 2.6;
          crashSlideLane[i] = wallSign * 10.6;
          onIncident?.(i, -1, 'SEVERE', 'WALL', impactSpd);
        } else if (impactSpd > 105 && (contactCooldown.get(900 + i) ?? 0) <= 0) {
          contactCooldown.set(900 + i, 16);
          crashKind[i] = 'WALL_IMPACT';
          crashTimer[i] = 1.65;
          crashYawVel[i] = -wallSign * 1.1;
          crashBounceVel[i] = 1.6;
          crashSlideLane[i] = wallSign * 7.8;
          onIncident?.(i, -1, 'MODERATE', 'WALL', impactSpd);
        }
      }

      const nextT = (prevT + ((carSpeed[i] / 3.6) * h) / track.length) % 1;
      // Trigger lap completion cleanly at painted Start/Finish line (sfT = 0.06):
      // First standing-start crossing arms carCrossedLaunchSf[i]; every subsequent crossing completes a full lap!
      const crossedSf = prevT < 0.06 && nextT >= 0.06;
      if (crossedSf) {
        if (sessionKind === 'RACE' && !carCrossedLaunchSf[i]) {
          carCrossedLaunchSf[i] = true;
        } else {
          onLapCrossed?.(i);
        }
      }
      carT[i] = nextT;
    }

    // Advance 3D Safety Car realistic lifecycle:
    // PARKED -> EXITING_PIT -> WAITING_LEADER -> LEADING -> RETURNING_PIT -> PARKED
    if (scStage !== 'PARKED') {
      const prevScT = scTrackT;
      if (scStage === 'EXITING_PIT') {
        scSpeed = THREE.MathUtils.lerp(scSpeed, 130, 1 - Math.exp(-h * 2.5));
        scTrackT = (scTrackT + ((scSpeed / 3.6) * h) / track.length) % 1;
        if (scTrackT >= wallEndT + 0.002 && scTrackT < 0.5) {
          scLane = THREE.MathUtils.lerp(scLane, 4.4, 1 - Math.exp(-h * 3.5));
        } else {
          scLane = fastLaneOffset;
        }
        if (scTrackT >= exitT + 0.01 && scTrackT < 0.5) {
          scStage = 'WAITING_LEADER';
          scLightsGreen = true;
        }
      } else if (scStage === 'WAITING_LEADER') {
        scSpeed = THREE.MathUtils.lerp(scSpeed, 95, 1 - Math.exp(-h * 2.5));
        scLane = THREE.MathUtils.lerp(scLane, 4.8, 1 - Math.exp(-h * 2.5));
        scTrackT = (scTrackT + ((scSpeed / 3.6) * h) / track.length) % 1;
        const leadToScM = ((scTrackT - carT[leaderCarIdx] + 1) % 1) * track.length;
        const passedScAtSpeed = prevLeadToScM < 180 && leadToScM > track.length - 140;
        prevLeadToScM = leadToScM;
        if (
          pitPhase[leaderCarIdx] === 'NONE' &&
          !carDnf[leaderCarIdx] &&
          ((leadToScM > 3 && leadToScM < 130) || passedScAtSpeed)
        ) {
          scStage = 'LEADING';
          scLightsGreen = false;
          scLightsOn = true;
          raceCtrlCallbacks?.onScLeaderPickedUp?.();
        }
      } else if (scStage === 'LEADING') {
        scLane = THREE.MathUtils.lerp(scLane, 0, 1 - Math.exp(-h * 2.5));
        const targetScSpeed = track.getTargetSpeedKmh(scTrackT) * ACTIVE_REGULATIONS.flags.scSpeedCap;
        scSpeed = THREE.MathUtils.lerp(scSpeed, targetScSpeed, 1 - Math.exp(-h * 3.2));
        scTrackT = (scTrackT + ((scSpeed / 3.6) * h) / track.length) % 1;
        if (currentFlag === 'SC_IN') {
          if (scTrackT > 0.78 && scTrackT < 0.99) {
            scLightsOn = false;
          }
          if ((prevScT < entryT - 0.006 && scTrackT >= entryT - 0.006) || (scTrackT >= entryT - 0.006 && scTrackT < 0.999)) {
            scStage = 'RETURNING_PIT';
            scEnteredPitOnIn = true;
            scLightsOn = false;
          }
        }
      } else if (scStage === 'RETURNING_PIT') {
        scLane = THREE.MathUtils.lerp(scLane, fastLaneOffset, 1 - Math.exp(-h * 5.0));
        scSpeed = THREE.MathUtils.lerp(scSpeed, pitLimit, 1 - Math.exp(-h * 4.0));
        scTrackT = (scTrackT + ((scSpeed / 3.6) * h) / track.length) % 1;
        if (scTrackT >= (track.pitLaneInfo.samplePitFrame ? 0.056 : 0.084) && scTrackT < 0.15) {
          scTrackT = track.pitLaneInfo.samplePitFrame ? 0.056 : 0.086;
          scLane = fastLaneOffset;
          scSpeed = 0;
          scStage = 'PARKED';
        }
      }
    }

    if (currentFlag === 'SC_IN' && scEnteredPitOnIn) {
      const curLeadT = carT[leaderCarIdx];
      const crossedLine = prevLeaderT < 0.06 && curLeadT >= 0.06;
      const alreadyPastParked = scStage === 'PARKED' && curLeadT > 0.06 && curLeadT < 0.25;
      if (crossedLine || alreadyPastParked) {
        scEnteredPitOnIn = false;
        raceCtrlCallbacks?.onScRestartGreen?.();
      }
    }
    prevLeaderT = carT[leaderCarIdx];

    // Soft collision resolution (skip cars in garage, pit lane, or already DNF)
    for (let i = 0; i < carCount; i++) {
      if (inGarage[i] || pitPhase[i] !== 'NONE' || carDnf[i]) continue;
      for (let j = i + 1; j < carCount; j++) {
        if (inGarage[j] || pitPhase[j] !== 'NONE' || carDnf[j]) continue;
        let dT = carT[j] - carT[i];
        if (dT > 0.5) dT -= 1;
        if (dT < -0.5) dT += 1;
        const dm = dT * track.length;
        const dLat = carLane[j] - carLane[i];
        if (Math.abs(dm) < 5.1 && Math.abs(dLat) < 1.9) {
          const push = (1.95 - Math.abs(dLat)) * 0.36;
          const dir = dLat >= 0 ? 1 : -1;
          carLane[i] -= dir * push;
          carLane[j] += dir * push;
          carLaneVel[i] = -dir * 0.9;
          carLaneVel[j] = dir * 0.9;

          const rear = dm > 0 ? i : j;
          const front = rear === i ? j : i;
          // Signed closing speed: only count genuine rear closing impact (never blame rear when front is pulling away!)
          const closingKmh = carSpeed[rear] - carSpeed[front];
          const absLat = Math.abs(dLat);

          if (absLat > 1.45 || closingKmh <= 6) {
            if (closingKmh > 0) {
              carSpeed[rear] = Math.min(carSpeed[rear], carSpeed[front] * 0.97);
            }
          } else if (Math.abs(dm) < 4.2 && (closingKmh > 15 || (absLat < 1.25 && closingKmh > 10))) {
            carSpeed[rear] = Math.min(carSpeed[rear] * 0.9, carSpeed[front] * 0.95);
            carSpeed[front] *= 0.985;
            const neutralFlag =
              currentFlag === 'SC' ||
              currentFlag === 'SC_IN' ||
              currentFlag === 'VSC' ||
              currentFlag === 'VSC_ENDING' ||
              currentFlag === 'RED_RETURN';
            if (sessionKind === 'RACE' && !neutralFlag && (launchTimer >= 8.0 || closingKmh > 30)) {
              const key = i * 100 + j;
              if (
                (contactCooldown.get(key) ?? 0) <= 0 &&
                ((absLat < 1.2 && closingKmh > 20) || (absLat < 1.38 && closingKmh > 30))
              ) {
                contactCooldown.set(key, 80);
                const severe = closingKmh > 76 && absLat < 1.08 && Math.random() < 0.28;
                const moderate = !severe && closingKmh > 38 && absLat < 1.26;
                if (severe || moderate) {
                  spawnDebris(cars[rear].root.position, severe ? 10 : 5);
                  spawnSparks(cars[rear].root.position, severe ? 12 : 7);
                  spawnSmoke(cars[rear].root.position, severe ? 5 : 3, 0xe2e8f0, 1.2, 1.4);
                  crashKind[rear] = 'DRIVER_SPIN';
                  crashYawVel[rear] = dir * (severe ? 2.8 : 1.75);
                  crashBounceVel[rear] = severe ? 2.4 : 1.4;
                  crashSlideLane[rear] = THREE.MathUtils.clamp(
                    carLane[rear] - dir * (severe ? 5.2 : 3.2),
                    -10.5,
                    10.5,
                  );
                  if (severe) markDnf(rear, 'COLLISION');
                  else crashTimer[rear] = 2.0;
                }
                onIncident?.(
                  rear,
                  front,
                  severe ? 'SEVERE' : moderate ? 'MODERATE' : 'MINOR',
                  'DRIVER',
                  closingKmh,
                );
              }
            }
          }
        }
      }
    }
    contactCooldown.forEach((v, k) => contactCooldown.set(k, v - h));
  };

  // ---- Render loop
  let rafId = 0;
  let prevTime = performance.now();
  let fpsFrames = 0;
  let fpsTime = prevTime;

  const up = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3();
  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const heading = new THREE.Vector3();
  const lookPos = new THREE.Vector3();
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const spinQuat = new THREE.Quaternion();
  const desiredPos = new THREE.Vector3();
  const desiredLook = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const carTopDir = new THREE.Vector3(0, 0, 1);
  let topDirInit = false;
  const pitSide = new THREE.Vector3();
  const activeStops = new Map<string, ActivePitStopInfo>();
  let particleEmitTimer = 0;

  const animate = (now: number) => {
    rafId = requestAnimationFrame(animate);
    const dt = Math.min((now - prevTime) / 1000, 0.05);
    prevTime = now;
    if (portrait.matches || document.hidden) {
      if (replayActive) stopIncidentReplay();
      return;
    }

    if (currentFlag !== 'PRE_START' && currentFlag !== 'RED' && currentFlag !== 'RED_RETURN' && startCamTimer > 0) {
      startCamTimer = Math.max(0, startCamTimer - dt);
    }

    // ---- Post-Race 2-Phase Cinematic Victory Ceremony (Parc Fermé V-Formation -> Cut -> Chibi Podium Trophy Lift!)
    if (victoryCeremony?.isActive()) {
      const res = victoryCeremony.update(
        dt,
        (carIndex, pos, quat, bounceY) => {
          const rig = cars[carIndex];
          if (!rig) return;
          rig.root.visible = true;
          rig.root.position.set(pos.x, pos.y + bounceY, pos.z);
          rig.root.quaternion.copy(quat);
          rig.setAeroOpen(0, 0);
          rig.updateMotion(0, dt, false, Math.sin(performance.now() * 0.002 + carIndex) * 0.14, 0, -0.006);
        },
        (carIndex) => {
          if (cars[carIndex]) cars[carIndex].root.visible = false;
        },
        carCount,
      );
      if (res.justCutToPodium) {
        ceremonyOnPhase?.('PODIUM');
      }
      if (!renderPaused) {
        track.updateVisuals?.(dt);
      }
      if (res.camera) {
        if (res.camera.snap || !camInitialised) {
          currentCamPos.copy(res.camera.pos);
          currentLookAt.copy(res.camera.look);
          camInitialised = true;
        } else {
          const cRate = 1 - Math.exp(-dt * 6.5);
          currentCamPos.lerp(res.camera.pos, cRate);
          currentLookAt.lerp(res.camera.look, 1 - Math.exp(-dt * 9.5));
        }
        camera.position.copy(currentCamPos);
        camera.lookAt(currentLookAt);
        if (Math.abs(camera.fov - res.camera.fov) > 0.2) {
          camera.fov = THREE.MathUtils.lerp(camera.fov, res.camera.fov, res.camera.snap ? 1 : 1 - Math.exp(-dt * 7));
          camera.updateProjectionMatrix();
        }
        sky.position.copy(camera.position);
        if (!renderPaused) renderer.render(scene, camera);
      }
      if (res.finished) {
        for (let i = 0; i < carCount; i++) {
          if (!inGarage[i] && !(carDnf[i] && dnfRecovered[i])) cars[i].root.visible = true;
        }
        ceremonyOnPhase?.('IDLE');
        ceremonyOnComplete?.();
      }
      return;
    }

    const simDt = dt * speedMultiplier;
    if (simDt > 0) {
      const n = Math.min(24, Math.ceil(simDt / SIM_STEP));
      const h = simDt / n;
      for (let s = 0; s < n; s++) simulate(h);
    }

    // Update Pit Stop Crew animations (BOX > closest ENTRY > EXIT) & keep crew ready for Double-Stacks
    activeStops.clear();
    activePriority.clear();
    hasSecondQueued.clear();
    for (let i = 0; i < carCount; i++) {
      if (pitPhase[i] === 'NONE') continue;
      const team = carInputs[i].teamShort;
      const boxT = teamBoxes[team] ?? teamBoxes.APX;
      const distToBox = ((boxT - carT[i] + 1) % 1) * track.length;
      if (pitPhase[i] === 'ENTRY' && distToBox < 65) {
        for (let k = 0; k < carCount; k++) {
          if (k !== i && carInputs[k].teamShort === team && (pitPhase[k] === 'BOX' || pitPhase[k] === 'EXIT')) {
            hasSecondQueued.set(team, true);
            break;
          }
        }
      }
      const prio = pitPhase[i] === 'BOX' ? 3 : pitPhase[i] === 'ENTRY' ? 2 : 1;
      const curPrio = activePriority.get(team) ?? 0;
      if (prio > curPrio || (prio === curPrio && distToBox < (activeStops.get(team)?.distToBox ?? 999))) {
        activePriority.set(team, prio);
        let slot = activeStopPool.get(team);
        if (!slot) {
          slot = {
            phase: pitPhase[i],
            distToBox,
            boxTimer: pitBoxTimer[i],
            boxTotal: pitBoxTotal[i],
            compound: pitCompound[i],
            repairWing: pitRepairWing[i] || pitDoneRepair[i],
            queuedSecondCar: false,
          };
          activeStopPool.set(team, slot);
        } else {
          slot.phase = pitPhase[i];
          slot.distToBox = distToBox;
          slot.boxTimer = pitBoxTimer[i];
          slot.boxTotal = pitBoxTotal[i];
          slot.compound = pitCompound[i];
          slot.repairWing = pitRepairWing[i] || pitDoneRepair[i];
          slot.queuedSecondCar = false;
        }
        activeStops.set(team, slot);
      }
    }
    for (const [team, queued] of hasSecondQueued) {
      const info = activeStops.get(team);
      if (info && queued) info.queuedSecondCar = true;
    }
    const jackLiftByTeam = pitCrew.update(
      dt * Math.max(1, Math.min(speedMultiplier, 4)),
      activeStops,
    );

    // ---- Visual update: arc-following interpolation along the real curve + critically-damped yaw
    // spring + kerb suspension micro-rumble + damped impact bounce. Adaptive rates keep 15x/30x
    // fast-forward smooth (previously rotRate/posRate snapped to 1 and cut straight across hairpins).
    const multBoost = Math.max(0, speedMultiplier - 4);
    const rotRate = 1 - Math.exp(-dt * (12.5 + multBoost * 4.5));
    const posRate = 1 - Math.exp(-dt * (26 + multBoost * 4.5));
    const bodyRate = 1 - Math.exp(-dt * 7.8);
    const steerRate = 1 - Math.exp(-dt * 7.2);
    const bankRate = 1 - Math.exp(-dt * 8.5);
    const kerbRate = 1 - Math.exp(-dt * 16.0);
    const yawK = 34 + multBoost * 2.0; // silky critically-damped slip-yaw spring (wn ≈ 5.8 rad/s)
    const yawC = 11.7 + multBoost * 0.5;
    const snapDistSq = Math.max(400, Math.pow(6 + Math.max(0, simDt) * 105, 2));
    kerbClock += dt * Math.min(4, Math.max(1, speedMultiplier));
    particleEmitTimer += dt;
    const emitNow = particleEmitTimer >= 0.055 && !renderPaused;
    if (emitNow) particleEmitTimer = 0;

    for (let i = 0; i < carCount; i++) {
      // --- Smoothly interpolate lap progress (wrap-safe) & lane for rendering
      if (!carVisualInit[i]) {
        carVisT[i] = carT[i];
        carVisLane[i] = carLane[i];
        carVisLaneMid[i] = carLane[i];
        carVisLanePrev[i] = carLane[i];
        carVisLaneVel[i] = 0;
        carYawOffset[i] = 0;
        carYawVel[i] = 0;
        carBankRad[i] = 0;
        carKerbVib[i] = 0;
        carVisualInit[i] = true;
      } else {
        let dT = carT[i] - carVisT[i];
        if (dT > 0.5) dT -= 1;
        if (dT < -0.5) dT += 1;
        const jumpDistM = Math.abs(dT) * track.length;
        // Snap only on genuine teleports (pit box jump, grid reset, red-flag parking)
        const maxFollowM = 10 + Math.max(0, simDt) * Math.max(120, (carSpeed[i] / 3.6) * 2.6);
        if (jumpDistM > maxFollowM) {
          carVisT[i] = carT[i];
          carVisLane[i] = carLane[i];
          carVisLaneMid[i] = carLane[i];
          carVisLanePrev[i] = carLane[i];
          carVisLaneVel[i] = 0;
          carYawOffset[i] = 0;
          carYawVel[i] = 0;
          carBankRad[i] = 0;
          carKerbVib[i] = 0;
        } else {
          carVisT[i] = (carVisT[i] + dT * posRate + 1) % 1;
          // Two cascaded low-pass stages round off the velocity corners of the lane-following
          // trapezoid (saturated lateral clamp) so cars carve silky S-curves instead of
          // accelerating at a flat max rate then snapping into the opposite corner.
          carVisLaneMid[i] += (carLane[i] - carVisLaneMid[i]) * posRate;
          carVisLane[i] += (carVisLaneMid[i] - carVisLane[i]) * posRate;
        }
      }
      // Smoothed visual lateral velocity (m/s) → gentle organic slip angle instead of twitchy yaw kicks
      const visLaneRate = (carVisLane[i] - carVisLanePrev[i]) / Math.max(dt, 1e-4);
      carVisLanePrev[i] = carVisLane[i];
      carVisLaneVel[i] += (visLaneRate - carVisLaneVel[i]) * (1 - Math.exp(-dt * 12));
      const visT = carVisT[i];
      const customPit = track.pitLaneInfo.samplePitFrame && (pitPhase[i] !== 'NONE' || inGarage[i] || redInPit[i]);
      const visLane = customPit ? ((wallStartT > wallEndT ? visT >= wallStartT || visT <= wallEndT : visT >= wallStartT && visT <= wallEndT) ? THREE.MathUtils.clamp(carVisLane[i] - fastLaneOffset, boxLaneOffset - fastLaneOffset - 2, 2) : 0) : carVisLane[i];

      if (customPit) track.pitLaneInfo.samplePitFrame!(visT, pt, tan);
      else sampleCurvePointTangent(curveLut, visT, pt, tan);
      side.crossVectors(tan, up).normalize();

      // Damped vertical crash/impact bounce
      if (crashBounceY[i] > 0 || Math.abs(crashBounceVel[i]) > 0.01) {
        crashBounceVel[i] -= 18 * dt;
        crashBounceY[i] += crashBounceVel[i] * dt;
        if (crashBounceY[i] <= 0) {
          crashBounceY[i] = 0;
          crashBounceVel[i] = Math.abs(crashBounceVel[i]) > 0.65 ? -crashBounceVel[i] * 0.28 : 0;
        }
      }
      // Subtle high-frequency suspension ripple when riding over serrated apex kerbs
      const kerbHalfW = track.getHalfWidthAt ? track.getHalfWidthAt(visT) : track.halfWidth;
      const onKerb =
        pitPhase[i] === 'NONE' &&
        !carDnf[i] &&
        carSpeed[i] > 55 &&
        Math.abs(visLane) > kerbHalfW - 0.55 &&
        Math.abs(visLane) < kerbHalfW + track.kerbWidth + 0.3;
      const kerbBumpTarget = onKerb ? 1 : 0;
      carKerbVib[i] += (kerbBumpTarget - carKerbVib[i]) * kerbRate;
      const kerbBumpY = carKerbVib[i] * Math.abs(Math.sin(kerbClock * 38 + i * 1.7)) * 0.014;

      const rawBankRad = pitPhase[i] === 'NONE' && track.getBankAngleAt ? track.getBankAngleAt(visT) : 0;
      carBankRad[i] += (rawBankRad - carBankRad[i]) * bankRate;
      const bankRad = carBankRad[i];
      const bankLat = visLane * Math.cos(bankRad);
      const bankY = visLane * Math.sin(bankRad);
      const lift = pitPhase[i] === 'BOX' ? (jackLiftByTeam.get(carInputs[i].teamShort) ?? 0) : 0;
      tmp.set(
        pt.x + side.x * bankLat,
        pt.y + bankY + 0.15 + lift + crashBounceY[i] + kerbBumpY,
        pt.z + side.z * bankLat,
      );
      carVisualPos[i].copy(tmp);
      cars[i].root.position.copy(tmp);

      const speedMs = Math.max(8, carSpeed[i] / 3.6);
      // Curvature sampled slightly ahead for natural turn-in (blend with current curvature)
      const curvPerM = (track.getCurvatureAt(visT) * 0.62 + track.getCurvatureAt(visT + 9 / track.length) * 0.38) / 60;
      const wetSlipMult = 1 + THREE.MathUtils.clamp(curWaterDepthMm / 2.5, 0, 0.75);
      const wearSlipMult = 1 + THREE.MathUtils.clamp((55 - (carInputs[i].tyreLife ?? 100)) / 90, 0, 0.55);
      // Dynamic cornering slip-angle yaw: nose bites subtly into apex under high lateral G (more vivid in rain/worn tyres)
      const slipYaw =
        pitPhase[i] === 'NONE' && !carDnf[i]
          ? THREE.MathUtils.clamp(-curvPerM * speedMs * 0.085 * wetSlipMult * wearSlipMult, -0.095, 0.095)
          : 0;
      const trailBrkBite =
        pitPhase[i] === 'NONE' && carAccel[i] < -8
          ? THREE.MathUtils.clamp(-curvPerM * (-carAccel[i]) * 0.025, -0.035, 0.035)
          : 0;
      // Yaw slip uses smoothed visual lateral velocity + gentle cap -> progressive turn-in, no fish-tailing
      const laneSlip = THREE.MathUtils.clamp(carVisLaneVel[i] / speedMs, -0.2, 0.2);
      const targetYawOff = THREE.MathUtils.clamp(laneSlip * 0.85 + slipYaw + trailBrkBite, -0.26, 0.26);
      // Critically-damped second-order yaw spring (zero twitch when the lane target flips sign)
      const yawAcc = (targetYawOff - carYawOffset[i]) * yawK - carYawVel[i] * yawC;
      carYawVel[i] += yawAcc * dt;
      carYawOffset[i] += carYawVel[i] * dt;

      heading.copy(tan).addScaledVector(side, carYawOffset[i]).normalize();
      lookPos.copy(cars[i].root.position).add(heading);
      if (Math.abs(bankRad) > 1e-4) {
        bankUpTmp.copy(up).multiplyScalar(Math.cos(bankRad)).addScaledVector(side, -Math.sin(bankRad)).normalize();
        m4.lookAt(lookPos, cars[i].root.position, bankUpTmp);
      } else {
        m4.lookAt(lookPos, cars[i].root.position, up);
      }
      q.setFromRotationMatrix(m4);
      carQuats[i].slerp(q, rotRate);
      if (Math.abs(crashYawSpin[i]) > 0.002) {
        spinQuat.setFromAxisAngle(up, crashYawSpin[i]);
        cars[i].root.quaternion.copy(carQuats[i]).multiply(spinQuat);
      } else {
        cars[i].root.quaternion.copy(carQuats[i]);
      }

      const laneSteerTerm = THREE.MathUtils.clamp(carVisLaneVel[i] / speedMs, -0.2, 0.2);
      const rawSteer = curvPerM * 9.2 - laneSteerTerm * 1.7 + slipYaw * 0.3;
      const targetSteer = 0.4 * Math.tanh(rawSteer / 0.4); // soft saturation: no lock kink at hairpins
      const totalLatAcc = speedMs * speedMs * curvPerM + carVisLaneVel[i] * 1.4;
      const targetRoll = 0.05 * Math.tanh((totalLatAcc * 0.00175) / 0.05);
      const targetPitch = THREE.MathUtils.clamp(-carAccel[i] * 0.00135, -0.015, 0.022);

      carSteer[i] = THREE.MathUtils.lerp(carSteer[i], targetSteer, steerRate);
      carRoll[i] = THREE.MathUtils.lerp(carRoll[i], targetRoll, bodyRate);
      carPitch[i] = THREE.MathUtils.lerp(carPitch[i], targetPitch, bodyRate);

      aeroOpen[i] = THREE.MathUtils.lerp(aeroOpen[i], carInputs[i].aeroOpenTarget, Math.min(1, dt * 6));
      const rearTarget = carInputs[i].aeroRearTarget ?? carInputs[i].aeroOpenTarget;
      aeroRearOpen[i] = THREE.MathUtils.lerp(aeroRearOpen[i], rearTarget, Math.min(1, dt * 6));
      cars[i].setAeroOpen(aeroOpen[i], aeroRearOpen[i]);
      cars[i].setVisualDamage(carInputs[i].damage);

      const wheelSpeed =
        speedMultiplier === 0 || currentFlag === 'PRE_START' || currentFlag === 'RED' || pitPhase[i] === 'BOX'
          ? 0
          : Math.min(carSpeed[i] * speedMultiplier, 340);
      cars[i].updateMotion(wheelSpeed, dt, carInputs[i].harvesting, carSteer[i], carRoll[i], carPitch[i]);

      if (emitNow && speedMultiplier > 0 && speedMultiplier <= 4) {
        if (pitPhase[i] === 'BOX') {
          // Crisp wheel-gun spark burst during tyre change!
          spawnSparks(cars[i].root.position, 2);
        }
        // Wet weather rooster-tail tyre spray
        if (curWaterDepthMm > 0.35 && carSpeed[i] > 75 && pitPhase[i] === 'NONE') {
          particleOriginTmp.copy(cars[i].root.position).addScaledVector(tan, -2.2);
          spawnSmoke(particleOriginTmp, 1, 0xdbeafe, 0.85 + (curWaterDepthMm / 4) * 0.65, 1.3, 1.4);
        }
        // Continuous lockup / PU failure smoke plume
        if (crashKind[i] === 'LOCKUP' && crashTimer[i] > 0.4) {
          particleOriginTmp.copy(cars[i].root.position).addScaledVector(tan, 1.5);
          spawnSmoke(particleOriginTmp, 1, 0xf1f5f9, 1.0, 1.1, 1.8);
        } else if (
          crashKind[i] === 'PU_SMOKE' ||
          ((carInputs[i].damage?.powerUnit ?? 100) < 48 && Math.random() < 0.55)
        ) {
          particleOriginTmp.copy(cars[i].root.position).addScaledVector(tan, -1.0);
          spawnSmoke(particleOriginTmp, 1, 0xcbd5e1, 1.45, 2.4, 2.0);
        }
      }
    }

    // Animate subtle Sakhir Tower twilight glow & lively grandstand crowd wave
    if (!renderPaused) {
      track.updateVisuals?.(dt);
    }

    // Update 3D Safety Car transform smoothly (lerp/slerp + spinning wheels + flashing lightbar)
    const scCustomPit = track.pitLaneInfo.samplePitFrame && (scStage === 'EXITING_PIT' || scStage === 'RETURNING_PIT' || scStage === 'PARKED');
    if (scCustomPit) track.pitLaneInfo.samplePitFrame!(scTrackT, pt, tan);
    else sampleCurvePointTangent(curveLut, scTrackT, pt, tan);
    side.crossVectors(tan, up).normalize();
    const scVisualLane = scCustomPit ? 0 : scLane;
    tmp.set(pt.x + side.x * scVisualLane, pt.y + 0.12, pt.z + side.z * scVisualLane);
    lookPos.copy(tmp).add(tan);
    m4.lookAt(lookPos, tmp, up);
    q.setFromRotationMatrix(m4);
    if (!scVisualInit || scVisualPos.distanceToSquared(tmp) > snapDistSq) {
      scVisualPos.copy(tmp);
      scVisualQuat.copy(q);
      scVisualInit = true;
    } else {
      scVisualPos.lerp(tmp, posRate);
      scVisualQuat.slerp(q, rotRate);
    }
    scGroup.position.copy(scVisualPos);
    scGroup.quaternion.copy(scVisualQuat);
    const scWheelSpin = (scSpeed / 3.6 / 0.32) * dt * Math.min(speedMultiplier, 4);
    for (let sw = 0; sw < scWheels.length; sw++) scWheels[sw].rotation.x += scWheelSpin;
    scBlinkTimer += dt;
    const blinkOn = Math.floor(scBlinkTimer * 4) % 2 === 0;
    if (!scLightsOn) {
      scLightMat.color.setHex(0x1e293b);
    } else if (scLightsGreen) {
      scLightMat.color.setHex(blinkOn ? 0x00e676 : 0x064e3b);
    } else {
      scLightMat.color.setHex(blinkOn ? 0xffb300 : 0x331c00);
    }

    // Update Debris Bursts, Sparks, Smoke/Spray & Upgraded Rain Streaks
    for (let d = 0; d < DEBRIS_COUNT; d++) {
      if (debrisLife[d] > 0) {
        debrisLife[d] -= dt;
        debrisMeshes[d].position.addScaledVector(debrisVel[d], dt);
        debrisVel[d].y -= 14 * dt;
        debrisMeshes[d].rotation.x += dt * 7;
        debrisMeshes[d].rotation.z += dt * 5;
        if (debrisLife[d] <= 0) debrisMeshes[d].visible = false;
      }
    }

    for (let s = 0; s < SPARK_COUNT; s++) {
      if (sparkLife[s] > 0) {
        sparkLife[s] -= dt;
        sparkMeshes[s].position.addScaledVector(sparkVel[s], dt);
        sparkVel[s].y -= 18 * dt;
        if (sparkLife[s] <= 0) sparkMeshes[s].visible = false;
      }
    }

    for (let k = 0; k < SMOKE_COUNT; k++) {
      if (smokeLife[k] > 0) {
        smokeLife[k] -= dt;
        const frac = Math.max(0, smokeLife[k] / Math.max(0.01, smokeMaxLife[k]));
        smokeMeshes[k].position.addScaledVector(smokeVel[k], dt);
        smokeVel[k].multiplyScalar(Math.exp(-dt * 2.5));
        smokeMeshes[k].scale.setScalar(smokeBaseScale[k] * (1 + (1 - frac) * 1.8));
        smokeMats[k].opacity = frac * 0.42;
        if (smokeLife[k] <= 0) smokeMeshes[k].visible = false;
      }
    }

    if (curRainIntensity > 0.04 && !renderPaused) {
      rainLines.visible = true;
      rainMat.opacity = 0.16 + curRainIntensity * 0.46;
      const dropSpeed = 24 + curRainIntensity * 16;
      const streakLen = 1.1 + curRainIntensity * 0.9;
      const baseY = Math.max(-1, camera.position.y - 12);
      for (let r = 0; r < RAIN_COUNT; r++) {
        rainSeeds[r * 3 + 1] -= dropSpeed * dt;
        if (rainSeeds[r * 3 + 1] < 0) rainSeeds[r * 3 + 1] += 26;
        const rx = camera.position.x + rainSeeds[r * 3];
        const ry = baseY + rainSeeds[r * 3 + 1];
        const rz = camera.position.z + rainSeeds[r * 3 + 2];
        const idx = r * 6;
        rainPositions[idx] = rx;
        rainPositions[idx + 1] = ry;
        rainPositions[idx + 2] = rz;
        rainPositions[idx + 3] = rx - 0.18;
        rainPositions[idx + 4] = ry - streakLen;
        rainPositions[idx + 5] = rz - 0.32;
      }
      (rainGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    } else {
      rainLines.visible = false;
    }

    // Capture 15Hz sim frames into pre-allocated Ring Buffer & append aftermath to active Crash Replay
    if (simDt > 0 && currentFlag !== 'PRE_START' && currentFlag !== 'RED' && currentFlag !== 'RED_RETURN') {
      replaySampleAcc += simDt;
      if (replaySampleAcc >= 1 / 15) {
        replaySampleAcc = replaySampleAcc % (1 / 15);
        captureCarFrame(replayRing, replayRingHead);
        replayRingHead = (replayRingHead + 1) % REPLAY_RING_CAP;
        if (replayRingCount < REPLAY_RING_CAP) replayRingCount++;

        if (replayActive && replayTailNeeded > 0 && replayClipCount < REPLAY_CLIP_CAP) {
          const prevRingIdx = (replayRingHead - 1 + REPLAY_RING_CAP) % REPLAY_RING_CAP;
          const srcOff = prevRingIdx * FRAME_FLOATS;
          const dstOff = replayClipCount * FRAME_FLOATS;
          replayClip.set(replayRing.subarray(srcOff, srcOff + FRAME_FLOATS), dstOff);
          replayClipCount++;
          replayTailNeeded--;
        }
      }
    }

    // ---- F1 Manager PC Camera System
    const camCarIdx = carDnf[activeCarIndex] && dnfRecovered[activeCarIndex] ? leaderCarIdx : activeCarIndex;
    const targetCar = cars[camCarIdx].root;
    const pull = speedMultiplier >= 15 ? 1.7 : speedMultiplier >= 4 ? 1.2 : 1.0;
    const local = (x: number, y: number, z: number, outV: THREE.Vector3) =>
      outV.set(x, y, z).applyQuaternion(targetCar.quaternion).add(targetCar.position);

    // Fixed camera mounts zoom through the lens within the TV limits.
    const lensZoom = THREE.MathUtils.clamp(1 / zoomScale, 0.6, 1.4);
    let desiredFov = 48;
    let snapCam = false;

    if (currentFlag === 'PRE_START' || startCamTimer > 0) {
      // Dramatic low front-3/4 broadcast camera showing grid & 3D Start Gantry lights
      sampleCurvePointTangent(curveLut, 0.06, pt, tan);
      const sfSide = tmp.crossVectors(tan, up).normalize();
      desiredPos.copy(pt).addScaledVector(tan, 24).addScaledVector(sfSide, 9);
      desiredPos.y = pt.y + 4.8;
      desiredLook.copy(pt).addScaledVector(tan, -22);
      desiredLook.y = pt.y + 3.2;
      desiredFov = 42;
    } else if (preset === 'tv') {
      // F1 Manager Trackside Broadcast Camera (picks nearest tower, pans + zooms)
      const cams = track.broadcastCams;
      const carPos = targetCar.position;
      let bestIdx = activeBroadcastIdx;
      let bestDist = cams[activeBroadcastIdx].pos.distanceTo(carPos);
      for (let c = 0; c < cams.length; c++) {
        const d = cams[c].pos.distanceTo(carPos);
        if (d < bestDist * 0.78) {
          bestDist = d;
          bestIdx = c;
        }
      }
      if (bestIdx !== activeBroadcastIdx) {
        activeBroadcastIdx = bestIdx;
        snapCam = true;
      }
      desiredPos.copy(cams[activeBroadcastIdx].pos);
      desiredLook.set(carPos.x, carPos.y + 0.8, carPos.z);
      const baseFov = cams[activeBroadcastIdx].fov;
      desiredFov = THREE.MathUtils.clamp(baseFov - bestDist * 0.08, 22, 46) / lensZoom;
    } else if (preset === 'top') {
      // Elevated 3/4 Side-Above Follow Camera (drag horizontally/vertically to orbit around driver)
      sampleCurveTangent(curveLut, carT[activeCarIndex], tan);
      if (!topDirInit) {
        carTopDir.copy(tan);
        topDirInit = true;
      } else {
        carTopDir.lerp(tan, 1 - Math.exp(-dt * 3.2)).normalize();
      }
      const s = zoomScale * pull;
      const az = Math.atan2(-carTopDir.x, -carTopDir.z) + 0.98 + topYawOffset;
      const elev = THREE.MathUtils.clamp(0.54 + topPitchOffset, 0.22, 1.32);
      const r = 22.5 * s;
      const horiz = Math.cos(elev) * r;
      const vert = Math.sin(elev) * r;
      desiredPos.set(
        targetCar.position.x + Math.sin(az) * horiz,
        targetCar.position.y + vert,
        targetCar.position.z + Math.cos(az) * horiz,
      );
      desiredLook.copy(targetCar.position).addScaledVector(carTopDir, 2.5 * s);
      desiredLook.y = targetCar.position.y + 0.5;
      desiredFov = 42;
    } else if (preset === 'heli') {
      // Wide Aerial Helicopter View (world-space smooth follow)
      const s = zoomScale * pull;
      desiredPos.set(
        targetCar.position.x + 24 * s,
        targetCar.position.y + 36 * s,
        targetCar.position.z + 24 * s,
      );
      desiredLook.set(targetCar.position.x, targetCar.position.y + 0.5, targetCar.position.z);
      desiredFov = 44;
    } else if (preset === 'tcam') {
      local(0, 1.32, -0.3, desiredPos);
      local(0, 0.52, 6.5, desiredLook);
      desiredFov = 54 / lensZoom;
    } else if (preset === 'chase') {
      const s = zoomScale * pull;
      local(0.35 * s, 2.1 * s, -5.4 * s, desiredPos);
      local(0, 0.5, 2.4, desiredLook);
      desiredFov = 48;
    } else if (preset === 'paddock') {
      // Pit Wall / Paddock Monitor Live Feed (overlooking pit lane + main straight)
      // Both 1:1 circuits place the pit lane / pit wall on the INSIDE (+lateral) of the main straight.
      sampleCurvePointTangent(curveLut, 0.06, pt, tan);
      pitSide.crossVectors(tan, up).normalize();
      desiredPos
        .copy(pt)
        .addScaledVector(pitSide, 13.6)
        .addScaledVector(tan, -24);
      desiredPos.y = pt.y + 5.2;
      if (pitPhase[activeCarIndex] !== 'NONE' || carT[activeCarIndex] < 0.12 || carT[activeCarIndex] > 0.96) {
        desiredLook.set(targetCar.position.x, targetCar.position.y + 0.8, targetCar.position.z);
      } else {
        desiredLook.copy(pt).addScaledVector(pitSide, 4).addScaledVector(tan, 38);
        desiredLook.y = pt.y + 1.5;
      }
      desiredFov = 48;
    } else {
      // Internal 'inspect' camera for Car Livery / Sponsor drawer
      const d = orbitDist * (speedMultiplier >= 15 ? 1.4 : 1.0);
      desiredPos.set(
        targetCar.position.x + Math.sin(orbitYaw) * Math.cos(orbitPitch) * d,
        targetCar.position.y + Math.sin(orbitPitch) * d + 0.4,
        targetCar.position.z + Math.cos(orbitYaw) * Math.cos(orbitPitch) * d,
      );
      tmp.set(0, 0.42, 0);
      desiredLook.copy(targetCar.position).add(tmp);
      desiredFov = 48;
    }

    if (!camInitialised || snapCam) {
      currentCamPos.copy(desiredPos);
      currentLookAt.copy(desiredLook);
      camInitialised = true;
    }
    const camLerp = snapCam || speedMultiplier >= 15 ? 1 : 1 - Math.exp(-dt * 9.5);
    currentCamPos.lerp(desiredPos, camLerp);
    currentLookAt.lerp(desiredLook, snapCam ? 1 : 1 - Math.exp(-dt * 14));
    camera.position.copy(currentCamPos);
    camera.lookAt(currentLookAt);

    if (Math.abs(camera.fov - desiredFov) > 0.2) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, desiredFov, snapCam ? 1 : 1 - Math.exp(-dt * 6));
      camera.updateProjectionMatrix();
    }

    sky.position.copy(camera.position);
    if (!renderPaused) {
      renderer.render(scene, camera);

      // Picture-in-Picture 3D Instant Crash Replay rendered directly behind #rp-viewport (after 2.2s broadcast delay)
      if (replayActive && replayDelayTimer > 0) {
        replayDelayTimer = Math.max(0, replayDelayTimer - dt);
      }
      if (replayActive && replayDelayTimer <= 0 && replayClipCount >= 2) {
        // Allow one more broadcast delay for a busy HUD. Never resume an interrupted clip.
        if (!replayReadyUntil) replayReadyUntil = now + REPLAY_DELAY * 1000;
        const vpEl = replayViewport;
        if (!replayCursor && now >= replayReadyUntil) {
          stopIncidentReplay();
        } else if (vpEl && !replayPip?.classList.contains('hidden')) {
          const cRect = canvas.getBoundingClientRect();
          const vRect = vpEl.getBoundingClientRect();
          const vw = vRect.width;
          const vh = vRect.height;
          if (vw > 24 && vh > 24 && cRect.width > 0 && cRect.height > 0) {
            replayCursor = Math.min(replayClipCount - 1, replayCursor + dt * 9.5);
            const vx = vRect.left - cRect.left;
            const vy = cRect.height - (vRect.bottom - cRect.top);
            captureCarFrame(savedLive, 0);

            const f0 = Math.floor(replayCursor);
            const f1 = Math.min(replayClipCount - 1, f0 + 1);
            const alpha = replayCursor - f0;
            const b0 = f0 * FRAME_FLOATS;
            const b1 = f1 * FRAME_FLOATS;

            for (let i = 0; i < carCount; i++) {
              const o0 = b0 + i * 8;
              const o1 = b1 + i * 8;
              repPosA.set(replayClip[o0], replayClip[o0 + 1], replayClip[o0 + 2]);
              repPosB.set(replayClip[o1], replayClip[o1 + 1], replayClip[o1 + 2]);
              repQuatA.set(replayClip[o0 + 3], replayClip[o0 + 4], replayClip[o0 + 5], replayClip[o0 + 6]);
              repQuatB.set(replayClip[o1 + 3], replayClip[o1 + 4], replayClip[o1 + 5], replayClip[o1 + 6]);
              cars[i].root.position.lerpVectors(repPosA, repPosB, alpha);
              cars[i].root.quaternion.slerpQuaternions(repQuatA, repQuatB, alpha);
              cars[i].root.visible = replayClip[o0 + 7] > 0.5 || replayClip[o1 + 7] > 0.5;
            }

            const focusRoot = cars[replayFocusCar]?.root ?? targetCar;
            repFwd.set(0, 0, 1).applyQuaternion(focusRoot.quaternion).normalize();
            repSide.crossVectors(repFwd, up).normalize();
            replayCamera.position
              .copy(focusRoot.position)
              .addScaledVector(repFwd, -10.5)
              .addScaledVector(repSide, 8.5);
            replayCamera.position.y = focusRoot.position.y + 6.4;
            repLook.copy(focusRoot.position).addScaledVector(repFwd, 2.0);
            repLook.y = focusRoot.position.y + 0.6;
            replayCamera.aspect = vw / vh;
            replayCamera.updateProjectionMatrix();
            replayCamera.lookAt(repLook);

            sky.position.copy(replayCamera.position);
            renderer.setScissorTest(true);
            renderer.setViewport(vx, vy, vw, vh);
            renderer.setScissor(vx, vy, vw, vh);
            renderer.clearDepth();
            renderer.render(scene, replayCamera);
            renderer.setScissorTest(false);
            renderer.setViewport(0, 0, cRect.width, cRect.height);
            sky.position.copy(camera.position);

            restoreSavedFrame(savedLive);
          } else if (replayCursor > 0) {
            stopIncidentReplay();
          }
        } else if (replayCursor > 0) {
          stopIncidentReplay();
        }
        if (replayActive && replayCursor >= replayClipCount - 1.01 && (replayTailNeeded <= 0 || simDt <= 0)) {
          stopIncidentReplay();
        }
      }

      minimapTimer += dt;
      if (minimapTimer >= 0.05) {
        drawMinimap();
        minimapTimer = 0;
      }
    }
    fpsFrames++;
    if (now - fpsTime >= 500) {
      const fps = Math.round((fpsFrames * 1000) / (now - fpsTime));
      onFpsUpdate(fps);
      fpsFrames = 0;
      fpsTime = now;
      // Adaptive DPR scaler for sustained mobile GPU pressure (keeps controls/sim crisp)
      if (!renderPaused && !document.hidden && isMobileCoarse) {
        if (fps < 28) {
          lowFpsStreak++;
          highFpsStreak = 0;
          if (lowFpsStreak >= 4 && activeDpr > MIN_ADAPTIVE_DPR + 0.01) {
            activeDpr = Math.max(MIN_ADAPTIVE_DPR, Number((activeDpr - 0.1).toFixed(2)));
            renderer.setPixelRatio(activeDpr);
            resize();
            lowFpsStreak = 0;
          }
        } else if (fps >= 52) {
          highFpsStreak++;
          lowFpsStreak = 0;
          if (highFpsStreak >= 8 && activeDpr < maxTargetDpr - 0.01) {
            activeDpr = Math.min(maxTargetDpr, Number((activeDpr + 0.05).toFixed(2)));
            renderer.setPixelRatio(activeDpr);
            resize();
            highFpsStreak = 0;
          }
        } else {
          lowFpsStreak = 0;
          highFpsStreak = 0;
        }
      }
    }
  };

  rafId = requestAnimationFrame(animate);

  const applyLoadedTrack = (
    circuitId: CircuitId,
    nextTrack: BahrainTrack,
    order: readonly string[],
    onReady?: () => void,
  ) => {
    const prevLength = track.length;
    garageOrder = order;
    currentCircuitId = circuitId;
    victoryCeremony?.stop();
    victoryCeremony?.dispose();
    victoryCeremony = null;
    ceremonyPending = false;
    pitCrew.dispose();
    scene.remove(track.group);
    disposeObjectTree(track.group);
    track = nextTrack;
    curveLut = buildCurveLUT(track.curve);
    assignPitBoxes(track, garageOrder);
    scene.add(track.group);
    pitCrew = createPitCrewSystem(scene, track);
    ({ entryT, wallStartT, wallEndT, exitT, fastLaneOffset, boxLaneOffset, teamBoxes } = track.pitLaneInfo);
    pitLimit = track.pitLaneInfo.speedLimitKmh ?? ACTIVE_REGULATIONS.pitLane.speedLimitKmh;
    ai = createRaceAI(track, aiPersonalities, aiCallbacks, ACTIVE_REGULATIONS);

    // Resync car positions when swapping circuits during pre-start / garage / live load
    if (sessionKind === 'RACE' && currentFlag === 'PRE_START') {
      const sfT = 0.06;
      for (let i = 0; i < carCount; i++) {
        const slot = (lastGridPositions?.[i] ?? i + 1) - 1;
        const offsetM = 14 + slot * 8 + 2.65;
        carT[i] = (1 + sfT - offsetM / track.length) % 1;
        carVisualInit[i] = false;
      }
    } else if (sessionKind !== 'RACE') {
      for (let i = 0; i < carCount; i++) {
        if (inGarage[i]) {
          const pitSide = boxLaneOffset >= fastLaneOffset ? 1 : -1;
          carT[i] = teamBoxes[carInputs[i]?.teamShort] ?? teamBoxes.APX;
          carLane[i] = boxLaneOffset - pitSide * 1.5;
          carFilteredTarget[i] = boxLaneOffset - pitSide * 1.5;
        } else if (prevLength > 0 && track.length > 0) {
          carT[i] = (carT[i] * (prevLength / track.length)) % 1;
        }
        carVisualInit[i] = false;
      }
    } else {
      for (let i = 0; i < carCount; i++) carVisualInit[i] = false;
    }

    recomputeMinimapBounds();
    drawMinimap();
    applyLightingPreset(CIRCUITS[circuitId]?.timeOfDay ?? 'TWILIGHT');
    scStage = 'PARKED';
    scTrackT = track.pitLaneInfo.samplePitFrame ? 0.056 : 0.086;
    scLane = fastLaneOffset;
    scSpeed = 0;
    scLightsOn = false;
    scLightsGreen = false;
    prevLeaderT = 0.06;
    prevLeadToScM = track.length;
    topDirInit = false;
    camInitialised = false;
    onReady?.();
  };

  const requestCircuit = (circuitId: CircuitId, order = garageOrder, onReady?: () => void) => {
    const orderChanged = order.join('|') !== garageOrder.join('|');
    if (circuitId === requestedCircuitId && !orderChanged) {
      if (circuitId === currentCircuitId) onReady?.();
      return;
    }
    requestedCircuitId = circuitId;
    garageOrder = order;
    const seq = ++circuitLoadSeq;
    if (circuitId === 'bahrain') {
      if (currentCircuitId !== 'bahrain' || orderChanged) {
        applyLoadedTrack('bahrain', createCircuitTrack('bahrain'), order, onReady);
      } else {
        onReady?.();
      }
      return;
    }
    void loadCircuitTrack(circuitId).then((nextTrack) => {
      if (disposed || seq !== circuitLoadSeq) {
        disposeObjectTree(nextTrack.group);
        return;
      }
      applyLoadedTrack(circuitId, nextTrack, order, onReady);
    });
  };
  if (initialCircuitId !== 'bahrain') {
    const seq = ++circuitLoadSeq;
    void loadCircuitTrack(initialCircuitId).then((nextTrack) => {
      if (disposed || seq !== circuitLoadSeq) {
        disposeObjectTree(nextTrack.group);
        return;
      }
      applyLoadedTrack(initialCircuitId, nextTrack, garageOrder);
    });
  }

  return {
    setCameraPreset(p: CameraPreset) {
      preset = p;
      zoomScale = 1.0;
      if (p === 'top') {
        topDirInit = false;
        topYawOffset = 0;
        topPitchOffset = 0;
      }
      if (p === 'inspect') {
        orbitDist = 5.4;
        orbitYaw = 0.65;
        orbitPitch = 0.26;
      }
    },
    setActiveCar(index: number) {
      activeCarIndex = Math.max(0, Math.min(carCount - 1, index));
      topDirInit = false;
    },
    setMinimapViewSize(cssWidth: number, cssHeight: number) {
      const w = Math.max(40, Math.min(520, Number.isFinite(cssWidth) ? cssWidth : mmCssW));
      const h = Math.max(32, Math.min(420, Number.isFinite(cssHeight) ? cssHeight : mmCssH));
      const dpr = mmClampDpr();
      const changed = w !== mmCssW || h !== mmCssH || dpr !== mmDpr;
      mmCssW = w;
      mmCssH = h;
      mmDpr = dpr;
      syncMinimapBacking();
      if (changed) {
        recomputeMinimapBounds();
        drawMinimap();
      }
    },
    setQuality(qp: QualityPreset) {
      currentQuality = qp;
      maxTargetDpr = Math.min(window.devicePixelRatio || 1, QUALITY_DPR[qp]);
      activeDpr = maxTargetDpr;
      lowFpsStreak = 0;
      highFpsStreak = 0;
      renderer.setPixelRatio(activeDpr);
      resize();
    },
    getQuality: () => currentQuality,
    setSpeedMultiplier(mult: SpeedMultiplier) {
      speedMultiplier = mult;
    },
    setRenderPaused(paused: boolean) {
      renderPaused = paused;
      if (paused) stopIncidentReplay();
    },
    setRaceFlag(flag: RaceFlag) {
      if (currentFlag === 'PRE_START' && flag === 'GREEN') {
        launchTimer = 0;
        startCamTimer = 2.4;
      }
      if (flag === 'SC' && currentFlag !== 'SC' && currentFlag !== 'SC_IN') {
        scStage = 'EXITING_PIT';
        scTrackT = track.pitLaneInfo.samplePitFrame ? 0.056 : 0.086;
        scLane = fastLaneOffset;
        scSpeed = 55;
        scLightsOn = true;
        scLightsGreen = false;
        scEnteredPitOnIn = false;
        prevLeadToScM = track.length;
      }
      if (flag === 'SC_IN' && (scStage === 'WAITING_LEADER' || scStage === 'EXITING_PIT')) {
        scStage = 'LEADING';
        scLightsGreen = false;
      }
      if (flag === 'RED_RETURN' && currentFlag !== 'RED_RETURN') {
        redSlotCount = 0;
        for (let i = 0; i < carCount; i++) {
          pitRequested[i] = false;
          redInPit[i] = false;
          redPitSlot[i] = -1;
          if (pitPhase[i] === 'BOX' || pitPhase[i] === 'EXIT') {
            pitPhase[i] = 'NONE';
            redPitSlot[i] = redSlotCount++;
            carT[i] = 0.082 - redPitSlot[i] * (7.5 / track.length);
            carLane[i] = fastLaneOffset;
            carFilteredTarget[i] = fastLaneOffset;
            carSpeed[i] = 0;
            redInPit[i] = true;
          }
        }
        if (scStage !== 'PARKED') {
          scStage = 'PARKED';
          scTrackT = track.pitLaneInfo.samplePitFrame ? 0.056 : 0.086;
          scLane = fastLaneOffset;
          scSpeed = 0;
          scLightsOn = false;
          scLightsGreen = false;
          scEnteredPitOnIn = false;
        }
      }
      currentFlag = flag;
      prevLeaderT = carT[leaderCarIdx] ?? 0.06;
    },
    setLeaderCar(index: number) {
      leaderCarIdx = Math.max(0, Math.min(carCount - 1, index));
    },
    setStandingsOrder(orderedCarIds: number[]) {
      standingsOrder = orderedCarIds;
      const activeLeader = orderedCarIds.find((id) => !carDnf[id]);
      if (activeLeader !== undefined) leaderCarIdx = activeLeader;
    },
    hasUnrecoveredWreck: () => carDnf.some((dnf, idx) => dnf && !dnfRecovered[idx]),
    getWreckClearanceStatus() {
      let maxRemainingSec = 0;
      let activeCount = 0;
      for (let i = 0; i < carCount; i++) {
        if (carDnf[i] && !dnfRecovered[i]) {
          activeCount++;
          if (dnfRecoveryTimer[i] > maxRemainingSec) maxRemainingSec = dnfRecoveryTimer[i];
        }
      }
      return { hasWreck: activeCount > 0, maxRemainingSec, activeCount };
    },
    getScStatus: () => ({
      stage: scStage,
      trackT: scTrackT,
      lightsOn: scLightsOn,
      lightsGreen: scLightsGreen,
    }),
    getRedReturnProgress() {
      let inPit = 0;
      let total = 0;
      for (let i = 0; i < carCount; i++) {
        if (!carDnf[i]) {
          total++;
          if (redInPit[i]) inPit++;
        }
      }
      return { inPit, total };
    },
    snapAllToRedPitQueue(orderedCarIds: number[]) {
      let slot = 0;
      for (const id of orderedCarIds) {
        if (carDnf[id]) continue;
        const stopT = 0.084 - slot * (6.8 / track.length);
        redPitSlot[id] = slot++;
        redInPit[id] = true;
        pitPhase[id] = 'NONE';
        pitRequested[id] = false;
        carT[id] = stopT;
        carLane[id] = fastLaneOffset;
        carFilteredTarget[id] = fastLaneOffset;
        carLaneVel[id] = 0;
        carLaneAcc[id] = 0;
        carSpeed[id] = 0;
        carAccel[id] = 0;
        carYawOffset[id] = 0;
        carVisualInit[id] = false;
        crashTimer[id] = 0;
        crashYawSpin[id] = 0;
        crashYawVel[id] = 0;
      }
      redSlotCount = slot;
    },
    lineUpForRestart(orderedCarIds: number[], dnfIds: Set<number>) {
      const sfT = 0.06;
      let slot = 0;
      for (const id of orderedCarIds) {
        if (dnfIds.has(id) || carDnf[id]) {
          carDnf[id] = true;
          dnfRecovered[id] = true;
          dnfRecoveryTimer[id] = 0;
          cars[id].root.visible = false;
          pitPhase[id] = 'NONE';
          pitRequested[id] = false;
          const pitSide = boxLaneOffset >= fastLaneOffset ? 1 : -1;
          carT[id] = teamBoxes[carInputs[id]?.teamShort] ?? teamBoxes.APX;
          carLane[id] = boxLaneOffset - pitSide * 3;
          carFilteredTarget[id] = boxLaneOffset - pitSide * 3;
          carSpeed[id] = 0;
          carAccel[id] = 0;
          continue;
        }
        const offsetM = 14 + slot * 8 + 2.65;
        const startLane = slot % 2 === 0 ? -2.4 : 2.4;
        carT[id] = (1 + sfT - offsetM / track.length) % 1;
        carLane[id] = startLane;
        carFilteredTarget[id] = startLane;
        carLaneVel[id] = 0;
        carLaneAcc[id] = 0;
        carSpeed[id] = 0;
        carAccel[id] = 0;
        carSteer[id] = 0;
        carRoll[id] = 0;
        carPitch[id] = 0;
        carYawOffset[id] = 0;
        carVisualInit[id] = false;
        pitRequested[id] = false;
        pitPhase[id] = 'NONE';
        pitBoxTimer[id] = 0;
        pitBoxTotal[id] = 0;
        pitPenaltySec[id] = 0;
        pitRepairWing[id] = false;
        pitDoneRepair[id] = false;
        redInPit[id] = false;
        redPitSlot[id] = -1;
        crashKind[id] = 'NONE';
        crashTimer[id] = 0;
        crashYawSpin[id] = 0;
        crashYawVel[id] = 0;
        crashSlideLane[id] = startLane;
        const sk = carInputs[id]?.personality?.skill ?? 0.7;
        launchDelay[id] = 0.16 + (1 - sk) * 0.1 + Math.random() * 0.08;
        carCrossedLaunchSf[id] = false;
        slot++;
      }
      redSlotCount = 0;
      scStage = 'PARKED';
      scTrackT = track.pitLaneInfo.samplePitFrame ? 0.056 : 0.086;
      scLane = fastLaneOffset;
      scSpeed = 0;
      scLightsOn = false;
      scLightsGreen = false;
      scEnteredPitOnIn = false;
      launchTimer = 0;
      startCamTimer = 2.4;
      topDirInit = false;
      camInitialised = false;
      if (carDnf[activeCarIndex]) {
        const firstActive = orderedCarIds.find((id) => !carDnf[id]);
        if (firstActive !== undefined) activeCarIndex = firstActive;
      }
    },
    setStartLights(n: number) {
      track.setStartLights(n);
    },
    setWeatherVisual(rainIntensity: number, cloudCover: number, waterDepthMm = 0) {
      curRainIntensity = rainIntensity;
      curWaterDepthMm = waterDepthMm;
      track.setTrackWetness(Math.min(1, waterDepthMm / 2.6));
      const gloom = Math.max(cloudCover * 0.55, rainIntensity);
      fogColTmp.copy(rainColDry).lerp(rainColWet, gloom);
      if (scene.fog instanceof THREE.Fog) scene.fog.color.copy(fogColTmp);
      renderer.setClearColor(fogColTmp, 1);
      sun.intensity = activeLightingPreset.sunInt - gloom * (activeLightingPreset.sunInt * 0.52);
    },
    triggerTestPitStop(index: number, compound: TyreCompound, repairWing = false) {
      if (index < 0 || index >= carCount) return;
      carDnf[index] = false;
      dnfRecovered[index] = false;
      dnfRecoveryTimer[index] = 0;
      cars[index].root.visible = true;
      crashKind[index] = 'NONE';
      crashTimer[index] = 0;
      crashYawSpin[index] = 0;
      crashYawVel[index] = 0;
      carT[index] = 0.98;
      carLane[index] = -4.6;
      carFilteredTarget[index] = -4.6;
      carLaneVel[index] = 0;
      carSpeed[index] = 155;
      carVisualInit[index] = false;
      pitPhase[index] = 'NONE';
      pitRequested[index] = true;
      pitCompound[index] = compound;
      pitPenaltySec[index] = 0;
      pitRepairWing[index] = repairWing;
      pitLaneElapsed[index] = 0;
      pitHoldTimer[index] = 0;
      doubleStackNotified[index] = false;
      activeCarIndex = index;
      camInitialised = false;
    },
    triggerDoubleStackTest(
      carA: number,
      carB: number,
      cmpdA: TyreCompound,
      cmpdB: TyreCompound,
    ) {
      for (const [idx, tVal, laneVal, cmpd] of [
        [carA, 0.986, -4.6, cmpdA],
        [carB, 0.979, -4.6, cmpdB],
      ] as const) {
        if (idx < 0 || idx >= carCount) continue;
        carDnf[idx] = false;
        dnfRecovered[idx] = false;
        dnfRecoveryTimer[idx] = 0;
        cars[idx].root.visible = true;
        crashKind[idx] = 'NONE';
        crashTimer[idx] = 0;
        crashYawSpin[idx] = 0;
        crashYawVel[idx] = 0;
        carT[idx] = tVal;
        carLane[idx] = laneVal;
        carFilteredTarget[idx] = laneVal;
        carLaneVel[idx] = 0;
        carSpeed[idx] = 140;
        carVisualInit[idx] = false;
        pitPhase[idx] = 'NONE';
        pitRequested[idx] = true;
        pitCompound[idx] = cmpd;
        pitPenaltySec[idx] = 0;
        pitRepairWing[idx] = false;
        pitLaneElapsed[idx] = 0;
        pitHoldTimer[idx] = 0;
        doubleStackNotified[idx] = false;
      }
      activeCarIndex = Math.max(0, Math.min(carCount - 1, carA));
      camInitialised = false;
    },
    triggerTestIncident(index: number, kind: TestIncidentKind) {
      if (index < 0 || index >= carCount) return;
      if (kind !== 'WALL_CRASH' && kind !== 'PU_FAILURE') {
        carDnf[index] = false;
        dnfRecovered[index] = false;
        dnfRecoveryTimer[index] = 0;
        cars[index].root.visible = true;
        if (carSpeed[index] < 60) carSpeed[index] = 160;
      } else {
        carDnf[index] = false;
        cars[index].root.visible = true;
        markDnf(index, kind === 'PU_FAILURE' ? 'PU' : 'WALL');
      }
      const origin = cars[index].root.position;
      activeCarIndex = index;
      if (kind === 'WING_BREAK') {
        spawnDebris(origin, 8);
        spawnSparks(origin, 10);
        carPitch[index] = 0.032;
      } else if (kind === 'WHEEL_CONTACT') {
        spawnDebris(origin, 6);
        spawnSparks(origin, 10);
        spawnSmoke(origin, 4, 0xe2e8f0, 1.1, 1.4);
        crashKind[index] = 'DRIVER_SPIN';
        crashTimer[index] = 2.2;
        crashYawVel[index] = 3.2;
        crashSlideLane[index] = THREE.MathUtils.clamp(carLane[index] + 3.4, -9.8, 9.8);
      } else if (kind === 'WALL_CRASH') {
        spawnDebris(origin, 12);
        spawnSparks(origin, 14);
        spawnSmoke(origin, 6, 0xcbd5e1, 1.4, 1.8);
        crashKind[index] = 'WALL_IMPACT';
        crashYawVel[index] = -2.4;
        crashBounceVel[index] = 2.6;
        crashSlideLane[index] = carLane[index] >= 0 ? 10.6 : -10.6;
        carDnf[index] = true;
      } else if (kind === 'LOCKUP_WIDE') {
        spawnSmoke(origin, 6, 0xf1f5f9, 1.15, 1.2);
        crashKind[index] = 'LOCKUP';
        crashTimer[index] = 1.9;
        crashSlideLane[index] = carLane[index] >= 0 ? 8.8 : -8.8;
        carPitch[index] = 0.032;
      } else if (kind === 'SPIN_360') {
        spawnSmoke(origin, 6, 0xe2e8f0, 1.25, 1.3);
        crashKind[index] = 'DRIVER_SPIN';
        crashTimer[index] = 2.4;
        crashYawVel[index] = 5.4;
        crashSlideLane[index] = THREE.MathUtils.clamp(carLane[index] - 2.6, -9.5, 9.5);
      } else if (kind === 'PU_FAILURE') {
        spawnSmoke(origin, 8, 0xcbd5e1, 1.5, 2.4);
        crashKind[index] = 'PU_SMOKE';
        crashSlideLane[index] = carLane[index] >= 0 ? 10.2 : -10.2;
        carDnf[index] = true;
      }
    },
    setCircuit(circuitId: CircuitId, order = garageOrder, onReady?: () => void) {
      requestCircuit(circuitId, order, onReady);
    },
    resetToGrid(gridPositions?: number[]) {
      lastGridPositions = gridPositions ? [...gridPositions] : undefined;
      victoryCeremony?.stop();
      const sfT = 0.06;
      sessionKind = 'RACE';
      for (let i = 0; i < carCount; i++) {
        inGarage[i] = false;
        const slot = (gridPositions?.[i] ?? i + 1) - 1;
        // Matches painted Bahrain grid boxes 1:1 — +2.65m keeps front tyres & front wing cleanly BEHIND white line
        const offsetM = 14 + slot * 8 + 2.65;
        const startLane = slot % 2 === 0 ? -2.4 : 2.4;
        carT[i] = (1 + sfT - offsetM / track.length) % 1;
        carLane[i] = startLane;
        carFilteredTarget[i] = startLane;
        carLaneVel[i] = 0;
        carLaneAcc[i] = 0;
        carSpeed[i] = 0;
        carAccel[i] = 0;
        carSteer[i] = 0;
        carRoll[i] = 0;
        carPitch[i] = 0;
        carYawOffset[i] = 0;
        carVisualInit[i] = false;
        pitRequested[i] = false;
        pitPhase[i] = 'NONE';
        pitBoxTimer[i] = 0;
        pitBoxTotal[i] = 0;
        pitPenaltySec[i] = 0;
        pitRepairWing[i] = false;
        pitDoneRepair[i] = false;
        pitLaneElapsed[i] = 0;
        pitLastStationary[i] = 0;
        pitLastTyreChange[i] = 0;
        pitLastServedPen[i] = 0;
        pitHoldTimer[i] = 0;
        doubleStackNotified[i] = false;
        crashKind[i] = 'NONE';
        crashTimer[i] = 0;
        crashYawSpin[i] = 0;
        crashYawVel[i] = 0;
        crashSlideLane[i] = startLane;
        carDnf[i] = false;
        dnfRecovered[i] = false;
        dnfRecoveryTimer[i] = 0;
        cars[i].root.visible = true;
        redInPit[i] = false;
        redPitSlot[i] = -1;
        const sk = carInputs[i]?.personality?.skill ?? 0.7;
        launchDelay[i] = 0.16 + (1 - sk) * 0.10 + Math.random() * 0.08;
        carCrossedLaunchSf[i] = false;
      }
      redSlotCount = 0;
      scStage = 'PARKED';
      scTrackT = track.pitLaneInfo.samplePitFrame ? 0.056 : 0.086;
      scLane = fastLaneOffset;
      scSpeed = 0;
      scLightsOn = false;
      scLightsGreen = false;
      scEnteredPitOnIn = false;
      launchTimer = 0;
      startCamTimer = 2.4;
      topDirInit = false;
      camInitialised = false;
      stopIncidentReplay();
      replayRingHead = 0;
      replayRingCount = 0;
      replayClipCount = 0;
      replayTailNeeded = 0;
    },
    setSessionKind(kind: SessionKind) {
      sessionKind = kind;
      if (kind !== 'RACE') {
        currentFlag = 'GREEN';
        startCamTimer = 0;
        launchTimer = 25;
        for (let i = 0; i < carCount; i++) {
          carCrossedLaunchSf[i] = true;
          const boxT = teamBoxes[carInputs[i]?.teamShort] ?? teamBoxes.APX;
          inGarage[i] = true;
          pitPhase[i] = 'NONE';
          pitRequested[i] = false;
          pitBoxTimer[i] = 0;
          pitBoxTotal[i] = 0;
          carDnf[i] = false;
          dnfRecovered[i] = false;
          crashKind[i] = 'NONE';
          crashTimer[i] = 0;
          crashYawSpin[i] = 0;
          const pitSide = boxLaneOffset >= fastLaneOffset ? 1 : -1;
          carT[i] = boxT;
          carLane[i] = boxLaneOffset - pitSide * 1.5;
          carFilteredTarget[i] = boxLaneOffset - pitSide * 1.5;
          carLaneVel[i] = 0;
          carLaneAcc[i] = 0;
          carSpeed[i] = 0;
          carAccel[i] = 0;
          carVisualInit[i] = false;
          cars[i].root.visible = true;
        }
        camInitialised = false;
      }
    },
    sendCarOut(index: number, compound: TyreCompound) {
      if (index < 0 || index >= carCount || !inGarage[index]) return;
      const boxT = teamBoxes[carInputs[index]?.teamShort] ?? teamBoxes.APX;
      inGarage[index] = false;
      cars[index].root.visible = true;
      cars[index].setTyreCompound(compound);
      pitCompound[index] = compound;
      pitRequested[index] = false;
      pitPhase[index] = 'EXIT';
      pitLaneElapsed[index] = 0;
      carT[index] = boxT;
      carLane[index] = boxLaneOffset;
      carFilteredTarget[index] = fastLaneOffset;
      carSpeed[index] = 48;
      carVisualInit[index] = false;
    },
    isCarInGarage: (index: number) => Boolean(inGarage[index]),
    setCarGarageVisible(index: number, visible: boolean) {
      if (cars[index]) cars[index].root.visible = visible;
    },
    requestPitStop(index: number, compound: TyreCompound, penaltySec: number, repairWing = false) {
      if (index < 0 || index >= carCount || pitPhase[index] !== 'NONE' || carDnf[index] || inGarage[index]) return;
      pitRequested[index] = true;
      pitCompound[index] = compound;
      pitPenaltySec[index] = penaltySec;
      pitRepairWing[index] = repairWing;
    },
    cancelPitStop(index: number) {
      if (index < 0 || index >= carCount) return;
      pitRequested[index] = false;
      pitRepairWing[index] = false;
    },
    getPitInfo(index: number): CarPitInfo {
      return {
        phase: pitPhase[index] ?? 'NONE',
        requested: pitRequested[index] ?? false,
        timerSec: pitBoxTimer[index] ?? 0,
        pitLaneElapsed: pitLaneElapsed[index] ?? 0,
        compound: pitCompound[index] ?? 'MEDIUM',
      };
    },
    isCarDnf: (index: number) => Boolean(carDnf[index]),
    setPlayerLivery(livery: LiveryConfig) {
      for (let i = 0; i < Math.min(2, carCount); i++) cars[i].setLivery(livery);
    },
    setSponsors(sponsors: SponsorConfig) {
      for (let i = 0; i < Math.min(2, carCount); i++) cars[i].setSponsors(sponsors);
    },
    setPlayerPitCrewBaseSec(sec: number, teamShort?: string) {
      // TASK-21: override mengikuti short tim pemain aktif (Mode A/B), fallback APX untuk save lama.
      const key = teamShort && teamShort.length > 0 ? teamShort : 'APX';
      playerPitCrewTeamShort = key;
      TEAM_CREW_BASE_SEC[key] = Math.max(1.85, Math.min(2.75, sec));
    },
    setPlayerPitCrewFatigue(fatiguePct: number) {
      playerPitCrewFatiguePct = Math.max(0, Math.min(100, Number.isFinite(fatiguePct) ? fatiguePct : 0));
    },
    zoomBy(delta: number) {
      applyZoom(delta);
    },
    setCarStates(states: CarSimInput[]) {
      for (let i = 0; i < Math.min(carCount, states.length); i++) {
        carInputs[i] = states[i];
        cars[i].setTyreCompound(states[i].tyre);
      }
    },
    getCarTrackT: (index: number) => carT[index] ?? 0,
    getCarLane: (index: number) => carLane[index] ?? 0,
    getTrackIdealLane: (index: number) => track.getIdealLaneAt(carT[index] ?? 0),
    getTrackCurvature: (index: number) => track.getCurvatureAt(carT[index] ?? 0),
    getMinimapPoints: () => track.minimapPoints,
    getCarWorldPos: (index: number) => ({
      x: cars[index]?.root.position.x ?? 0,
      z: cars[index]?.root.position.z ?? 0,
    }),
    getCarSpeedKmh: (index: number) => carSpeed[index] ?? 0,
    getCarAccelMs2: (index: number) => carAccel[index] ?? 0,
    getTrackBaseSpeedKmh: (index: number) => track.getTargetSpeedKmh(carT[index] ?? 0),
    isCarInStraight: (index: number) => track.isStraightAt(carT[index] ?? 0),
    getAIStatus: (index: number) => ai.getStatus(index),
    setDriverWarnings(index: number, warnings: number) {
      ai.setWarnings(index, warnings);
    },
    triggerIncidentReplay(focusCarIdx: number, title: string, caption: string) {
      stopIncidentReplay();
      if (renderPaused || document.hidden || portrait.matches) return;
      if (replayRingCount < 2) {
        captureCarFrame(replayRing, replayRingHead);
        replayRingHead = (replayRingHead + 1) % REPLAY_RING_CAP;
        replayRingCount = Math.max(replayRingCount, 1);
      }
      const preFrames = Math.min(replayRingCount, 46);
      const startRing = (replayRingHead - preFrames + REPLAY_RING_CAP) % REPLAY_RING_CAP;
      for (let f = 0; f < preFrames; f++) {
        const ringIdx = (startRing + f) % REPLAY_RING_CAP;
        const srcOff = ringIdx * FRAME_FLOATS;
        const dstOff = f * FRAME_FLOATS;
        replayClip.set(replayRing.subarray(srcOff, srcOff + FRAME_FLOATS), dstOff);
      }
      if (preFrames === 1) {
        replayClip.set(replayClip.subarray(0, FRAME_FLOATS), FRAME_FLOATS);
        replayClipCount = 2;
      } else {
        replayClipCount = preFrames;
      }
      replayTailNeeded = Math.min(26, REPLAY_CLIP_CAP - replayClipCount);
      replayImpactFrameIdx = Math.max(0, replayClipCount - 1);
      replayCursor = 0;
      replayDelayTimer = REPLAY_DELAY;
      replayFocusCar = Math.max(0, Math.min(carCount - 1, focusCarIdx));
      replayTitle = title;
      replayCaption = caption;
      replayActive = true;
    },
    stopIncidentReplay,
    startVictoryCeremony(
      top3: PodiumEntry[],
      onPhaseChange?: (phase: CeremonyPhase) => void,
      onComplete?: () => void,
    ) {
      stopIncidentReplay();
      ceremonyOnPhase = onPhaseChange;
      ceremonyOnComplete = onComplete;
      const reqSeq = ++ceremonyReqSeq;
      if (victoryCeremony) {
        victoryCeremony.start(top3);
        onPhaseChange?.('PARC_FERME');
        return;
      }
      const targetTrack = track;
      ceremonyPending = true;
      onPhaseChange?.('PARC_FERME');
      void import('./podiumCeremony')
        .then(({ createPodiumCeremony }) => {
          if (disposed || reqSeq !== ceremonyReqSeq || targetTrack !== track) return;
          ceremonyPending = false;
          victoryCeremony = createPodiumCeremony(scene, track);
          victoryCeremony.start(top3);
        })
        .catch(() => {
          if (reqSeq === ceremonyReqSeq) {
            ceremonyPending = false;
            ceremonyOnPhase?.('IDLE');
          }
        });
    },
    stopVictoryCeremony() {
      ceremonyReqSeq++;
      const wasPending = ceremonyPending;
      ceremonyPending = false;
      if (!victoryCeremony?.isActive()) {
        if (wasPending) ceremonyOnPhase?.('IDLE');
        return;
      }
      victoryCeremony.stop();
      for (let i = 0; i < carCount; i++) {
        if (!inGarage[i] && !(carDnf[i] && dnfRecovered[i])) cars[i].root.visible = true;
      }
      ceremonyOnPhase?.('IDLE');
    },
    isVictoryCeremonyActive: () => ceremonyPending || (victoryCeremony?.isActive() ?? false),
    getReplayStatus() {
      const total = Math.max(1, replayClipCount + replayTailNeeded - 1);
      const relSec = (replayCursor - replayImpactFrameIdx) / 15;
      const timecode =
        Math.abs(relSec) < 0.2
          ? 'IMPACT'
          : relSec < 0
            ? `T${relSec.toFixed(1)}s`
            : `T+${relSec.toFixed(1)}s`;
      return {
        active: replayActive && replayDelayTimer <= 0,
        progress: Math.min(1, Math.max(0, replayCursor / total)),
        title: replayTitle,
        caption: replayCaption,
        timecode,
      };
    },
    dispose() {
      disposed = true;
      ceremonyReqSeq++;
      circuitLoadSeq++;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      victoryCeremony?.dispose();
      pitCrew.dispose();
      scene.remove(track.group);
      disposeObjectTree(track.group);
      disposeObjectTree(sky);
      disposeObjectTree(scGroup);
      disposeObjectTree(rainLines);
      debrisGeo.dispose();
      debrisMat.dispose();
      sparkGeo.dispose();
      sparkMat.dispose();
      smokeGeo.dispose();
      for (const sm of smokeMats) sm.dispose();
      renderer.dispose();
    },
  };
}
