import { portrait } from './ui/landscape';
import { APP_TITLE, APP_VERSION_BADGE } from './config/buildInfo';
import {
  buildBugReportText,
  copyTextToClipboard,
  initErrorLogger,
  openBugReportModal,
} from './ui/bugReport';
import { wearReferenceScale } from './sim/f1Physics';
import { initStartGate } from './ui/startGate';
import './style.css';
import { installPressFeedback, resizeMap, reveal } from './ui/motion';
import { createRaceScene, type CarSimInput } from './scene/raceScene';
import { crashedLoading3d, readPref, readRaceView, saveRaceView, writePref } from './ui/raceViewPref';
import { createRaceMap2d } from './scene/raceMap2d';
import {
  CIRCUITS,
  CIRCUIT_LIST,
  getCircuitIdForRound,
  getCircuitForRound,
  isCircuitId,
  type CircuitDefinition,
  getPitLossSec,
  type CircuitId,
} from './scene/circuitTracks';
import { ACTIVE_REGULATIONS, computeRaceLaps, computeSprintFuelKg, computeSprintLaps } from './config/regulations';
import { createRaceRules } from './sim/raceRules';
import { createRaceDirector } from './sim/raceDirector';
import { createF1Physics, getTyreThermalZone } from './sim/f1Physics';
import { createWeatherSystem, getCircuitSurface, INTER_CROSSOVER_MM, type WeatherSnapshot } from './sim/weather';
import { predictWaterDepthMm } from './sim/weatherStrategy';
import {
  applyPlayerPlan,
  chooseRedFlagTyre,
  estimatePitLossSec,
  estimateRejoin,
  evaluateTeamStrategy,
  getNextPlannedStop,
  getPlanStatus,
  getTeamPlanSummary,
  pickStrategyCallout,
  stopFulfilsPlan,
  type PlannedStop,
  type RejoinEstimate,
  type StrategyCallout,
  type StrategyContext,
} from './sim/teamStrategy';
import { createAiRacePlan, findAiRaceEngineer, type AiRacePlan } from './sim/aiRacePlan';
import { nameOverrideKey, resolveDisplayName } from './config/namingMode';
import { bindAiRaceLaps } from './sim/driverAI';
import { aiPowerUnit, applyAiPuGridDrops } from './sim/aiTeamPrincipal';
import { createF1Audio, DEFAULT_AUDIO_MIXER, type AudioMixerSettings } from './audio/f1Audio';
import { createRadioVoice } from './audio/hudRadioVoice';
import { createGameMenu } from './ui/gameMenu';
import { createHubRaceAlerts, type HubAlert } from './ui/hubRaceAlerts';
import { createHudPanels, type HudPanelHooks } from './ui/hudPanels';
import { createWeekendController } from './sim/weekend';
import { weekendForm } from './sim/weekendForm';
import {
  SCRUBBED_LIFE_MAX,
  SCRUBBED_LIFE_MIN,
  applyMandatoryReturns,
  autoReturnMostWorn,
  commitSessionUsage,
  countSetsByCompound,
  countSlickRemaining,
  availablePitCompound,
  bestPitSetLife,
  createWeekendTyreAllocation,
  getDriverInventory,
  getMountedSet,
  getPostPracticeSlickTarget,
  getRequiredCompoundForSession,
  getReturnDraft,
  getReturnRule,
  getReturnableSets,
  getReturnRecords,
  getSelectedSet,
  getSessionCompoundLockReason,
  getSetById,
  getSetDisplayTag,
  getSlickTotal,
  isReturnEligible,
  isReturnApplied,
  isWetTrackFromRecommended,
  loadWeekendTyreAllocation,
  mountBestForSession,
  mountPitSet,
  mountSet,
  saveWeekendTyreAllocation,
  selectSetForSession,
  toggleReturnDraft,
  unmountMountedSet,
  type TyreSet,
  type WeekendTyreAllocation,
} from './sim/tyreAllocation';
import {
  TYRE_CLIFF_PCT,
  addPitStop,
  autoFixStrategyDrafts,
  buildWeatherProfileFromSystem,
  detectDoubleStack,
  detectWeatherCrossovers,
  evaluateStrategyPlan,
  formatDeltaSec,
  formatPaceShort,
  formatRaceTimeSec,
  generateStrategyPresets,
  getSelectableSetsForStint,
  movePitLap,
  removePitStop,
  selectStintSet,
  toPhysicsPaceMode,
  type ActiveRaceStrategyPlan,
  type LapWeatherPoint,
  type StrategyPacePlan,
  type StrategyPlannerContext,
  type StrategyPresetOption,
  type StrategyStintDraft,
} from './sim/raceStrategyPlanner';
import {
  PIT_LANE_START_GRID_PENALTY_PLACES,
  consumeSparePart,
  getCarPuWearPct,
  getPitCrewBaseSec,
} from './sim/carDevelopment';
import { buildSponsorConfig } from './sim/sponsorship';
import {
  getCareerState,
  getPitCrewFatiguePct,
  getPitCrewTrainingSpeedBonusSec,
  getPlayerTeam,
  reloadCareerStateFromActiveSlot,
  claimCareerSlot,
  holdEmptySlotSaves,
  saveCareerState,
  addLicencePenalty,
  raceDriverForSeat,
} from './sim/careerState';
import {
  getActiveSaveSlotId,
  getActiveSaveSlotMeta,
  getActiveTyreAllocationStorageKey,
  listSaveSlots,
  setActiveSaveSlotId,
  type SaveSlotId,
} from './sim/saveSlots';
import { getPracticeCar } from './sim/carSetupAndPractice';
import { developDriver, syncDevelopment } from './sim/driverDevelopment';
import { LiveConfidence, preparationConfidence } from './sim/driverConfidence';
// TASK-24: Fast & Realistic Session Simulation (⚡ Simulate) + Pre-Season Testing 3 hari Bahrain.
import {
  PRE_SEASON_PROGRAMS,
  applyPreSeasonTestDay,
  preSeasonTestDay,
  simulateRaceSession,
  simulateTimedSession,
  type FastSimCar,
  type FastSimEntry,
  type FastSimMode,
  type FastSimRequest,
  type PreSeasonProgram,
} from './sim/fastSessionSim';
// TASK-20: target kualifikasi resmi + lonjakan Driver Confidence setelah target finis GP tercapai.
import { getDriverConfidenceBonus, getQualifyingTargetPosition } from './sim/pressureAndTargets';
import { getDriverDbByCode, getDriverDbById, getDynamicSurnameMap } from './data/driversDatabase';
import { getRaceEngineerById } from './data/engineersDatabase';
import { DEFAULT_PLAYER_TEAM_SHORT, getTeamById, type TeamDbEntry } from './data/teamsDatabase';
import { getDriverEngineerAffinity, getRaceEngineerInfoForDriver, raceEngineerEffects } from './sim/staffMarket';
import { processFp1RookieSession } from './sim/recruitment';
import { CALENDAR_ROUND_COUNT, formatSessionDay, getRound } from './config/calendar2026';
import {
  adjustDriverEmotion,
  createTeamRadioSystem,
  getRadioDriverSurname,
  getRadioEngineerCallsign,
  getRadioTeamName,
  pruneRadioQueue,
  resolveRadioMaxSimAgeSec,
  setActiveEngineers,
  setDriverSurnames,
  setTeamNames,
  shouldRearmRainWarning,
  type RadioContext,
  type RadioExchange,
  type RadioQueueEntry,
  type RadioSpontaneousKind,
} from './sim/teamRadio';
import {
  computeEmotionMood,
  computeGearAndRpm,
  type AeroMode,
  type CameraPreset,
  type CarDamageState,
  type CarSetupConfig,
  type DriverCharacter,
  type DriverPersonality,
  type DriverState,
  type DriverTactics,
  type ErsMode,
  type FuelMode,
  type LiveryConfig,
  type OvertakeAggression,
  type PaceMode,
  type PitStopRecord,
  type QualityPreset,
  type RaceFlag,
  type SpeedMultiplier,
  type SponsorConfig,
  type StewardDecision,
  type TestIncidentKind,
  type TyreCompound,
  type WeatherCondition,
  type WeekendSessionId,
} from './types';

// Tampilkan layar awal sebelum boot karier agar petunjuk karier tersimpan
// membaca kondisi penyimpanan asli (serta auto-migrasi save legacy ke slot-1).
const startGateCtrl = initStartGate();
// Slot kosong tidak diisi diam-diam: Start Gate tetap 0/5 sampai pemain masuk ke hub.
holdEmptySlotSaves();

const PLAYER_LIVERY: LiveryConfig = {
  primary: '#8e99a8',
  secondary: '#0d1117',
  accent: '#00e6a8',
};

const fullDamage = (): CarDamageState => ({
  frontWing: 100,
  floor: 100,
  sidepods: 100,
  rearWing: 100,
  suspension: 100,
  powerUnit: 100,
});

const ruleDefaults = (tyre: TyreCompound) => ({
  fuelMode: 'BALANCED' as FuelMode,
  tactics: {
    overtake: 'MED',
    defend: true,
    avoidKerbs: false,
    holdPosition: false,
  } as DriverTactics,
  usedCompounds: [tyre] as TyreCompound[],
  unservedPenaltySec: 0,
  totalPenaltySec: 0,
  overtakeEligible: false,
  inPit: false,
  pitTimerSec: 0,
  dsq: false,
  dnf: false,
  repairRequested: false,
  damage: fullDamage(),
});

const p = (
  skill: number,
  consistency: number,
  aggression: number,
  defending: number,
  lineCuriosity: number,
  trackUse: number,
  apexStyle: number,
): DriverPersonality => ({
  skill,
  consistency,
  aggression,
  defending,
  lineCuriosity,
  trackUse,
  apexStyle,
});

const makeAiDriver = (
  id: number,
  code: string,
  teamShort: string,
  teamColor: string,
  number: number,
  gridPosition: number,
  tyre: TyreCompound,
  livery: LiveryConfig,
  personality: DriverPersonality,
  character: DriverCharacter,
): DriverState => ({
  id,
  code,
  teamShort,
  teamColor,
  number,
  isPlayer: false,
  gridPosition,
  position: gridPosition,
  gapSeconds: Number(((gridPosition - 1) * 0.32).toFixed(2)),
  tyre,
  tyreLife: tyre === 'HARD' ? 92 : tyre === 'MEDIUM' ? 85 : 78,
  tyreTemp: tyre === 'HARD' ? 90 : tyre === 'MEDIUM' ? 94 : 97,
  ersSoc: 74,
  aeroMode: 'AUTO',
  ersMode: 'BALANCED',
  paceMode: 'STANDARD',
  pendingPitCompound: tyre === 'SOFT' ? 'MEDIUM' : 'HARD',
  pitRequested: false,
  ...ruleDefaults(tyre),
  livery,
  personality,
  character,
  emotion: { stability: 72, mood: 'FOCUSED' },
});

// Complete Real 2026 Formula 1 Grid: 11 Teams & 22 Drivers
const LIV_FER: LiveryConfig = { primary: '#b80012', secondary: '#141414', accent: '#ffd500' };
const LIV_MCL: LiveryConfig = { primary: '#ff7a00', secondary: '#141820', accent: '#00b4ff' };
const LIV_RBR: LiveryConfig = { primary: '#141e46', secondary: '#e10600', accent: '#ffd500' };
const LIV_RBS: LiveryConfig = { primary: '#1d4ed8', secondary: '#f8fafc', accent: '#e10600' };
const LIV_AST: LiveryConfig = { primary: '#00594f', secondary: '#0d1a18', accent: '#cedc00' };
const LIV_WIL: LiveryConfig = { primary: '#0038a8', secondary: '#091224', accent: '#00a3e0' };
const LIV_ALP: LiveryConfig = { primary: '#1d4ed8', secondary: '#111827', accent: '#ff4da6' };
const LIV_HAA: LiveryConfig = { primary: '#f1f5f9', secondary: '#111318', accent: '#e10600' };
const LIV_AUD: LiveryConfig = { primary: '#cbd5e1', secondary: '#18181b', accent: '#ef4444' };
const LIV_CAD: LiveryConfig = { primary: '#18181b', secondary: '#0f172a', accent: '#facc15' };

const ch = (
  isStar: boolean,
  ego: number,
  commSkill: number,
  temperament: DriverCharacter['temperament'],
  starTitle?: string,
): DriverCharacter => ({ isStar, starTitle, ego, commSkill, temperament });

const drivers: DriverState[] = [
  // 1. MER — Mercedes-AMG Petronas F1 Team (Default Player Team)
  {
    id: 0,
    code: 'RUS',
    teamShort: 'MER',
    teamColor: '#00d2be',
    number: 63,
    isPlayer: true,
    gridPosition: 2,
    position: 2,
    gapSeconds: 0.32,
    tyre: 'MEDIUM',
    tyreLife: 86,
    tyreTemp: 95,
    ersSoc: 80,
    aeroMode: 'AUTO',
    ersMode: 'BALANCED',
    paceMode: 'STANDARD',
    pendingPitCompound: 'HARD',
    pitRequested: false,
    ...ruleDefaults('MEDIUM'),
    livery: { ...PLAYER_LIVERY },
    personality: p(0.91, 0.91, 0.76, 0.78, 0.76, 0.84, -0.1),
    character: ch(true, 0.8, 0.88, 'CALCULATED', 'TEAM LEADER'),
    emotion: { stability: 78, mood: 'FOCUSED' },
  },
  {
    id: 1,
    code: 'ANT',
    teamShort: 'MER',
    teamColor: '#00d2be',
    number: 12,
    isPlayer: true,
    gridPosition: 1,
    position: 1,
    gapSeconds: 0,
    tyre: 'SOFT',
    tyreLife: 78,
    tyreTemp: 97,
    ersSoc: 74,
    aeroMode: 'AUTO',
    ersMode: 'BALANCED',
    paceMode: 'STANDARD',
    pendingPitCompound: 'MEDIUM',
    pitRequested: false,
    ...ruleDefaults('SOFT'),
    livery: { ...PLAYER_LIVERY },
    personality: p(0.93, 0.88, 0.84, 0.8, 0.78, 0.88, 0.25),
    character: ch(true, 0.72, 0.82, 'FIERY', 'RISING STAR'),
    emotion: { stability: 76, mood: 'FOCUSED' },
  },
  // 2. FER — Scuderia Ferrari HP
  makeAiDriver(2, 'LEC', 'FER', '#dc0000', 16, 4, 'SOFT', LIV_FER, p(0.91, 0.86, 0.84, 0.78, 0.76, 0.92, 0.25), ch(true, 0.84, 0.8, 'FIERY', 'FERRARI STAR')),
  makeAiDriver(3, 'HAM', 'FER', '#dc0000', 44, 5, 'SOFT', LIV_FER, p(0.9, 0.92, 0.72, 0.82, 0.8, 0.86, 0.45), ch(true, 0.86, 0.9, 'CALCULATED', '7x WDC LEGEND')),
  // 3. RBR — Oracle Red Bull Racing
  makeAiDriver(4, 'VER', 'RBR', '#2b45d4', 3, 3, 'SOFT', LIV_RBR, p(0.95, 0.92, 0.88, 0.86, 0.72, 0.9, 0.35), ch(true, 0.92, 0.72, 'FIERY', '4x WDC STAR')),
  makeAiDriver(5, 'HAD', 'RBR', '#2b45d4', 6, 8, 'MEDIUM', LIV_RBR, p(0.82, 0.81, 0.82, 0.72, 0.66, 0.8, -0.05), ch(false, 0.62, 0.7, 'FIERY')),
  // 4. MCL — McLaren Mastercard F1 Team
  makeAiDriver(6, 'NOR', 'MCL', '#ff8700', 1, 6, 'MEDIUM', LIV_MCL, p(0.92, 0.91, 0.74, 0.76, 0.84, 0.84, 0.15), ch(true, 0.74, 0.88, 'CALCULATED', 'DEFENDING WDC')),
  makeAiDriver(7, 'PIA', 'MCL', '#ff8700', 81, 7, 'MEDIUM', LIV_MCL, p(0.88, 0.9, 0.68, 0.76, 0.7, 0.8, -0.05), ch(false, 0.64, 0.92, 'ICEMAN')),
  // 5. RBS — Visa Cash App Racing Bulls
  makeAiDriver(8, 'LAW', 'RBS', '#3b82f6', 30, 9, 'MEDIUM', LIV_RBS, p(0.81, 0.82, 0.82, 0.76, 0.66, 0.8, -0.1), ch(false, 0.62, 0.72, 'FIERY')),
  makeAiDriver(9, 'LIN', 'RBS', '#3b82f6', 41, 10, 'SOFT', LIV_RBS, p(0.79, 0.79, 0.8, 0.7, 0.68, 0.82, 0.15), ch(false, 0.52, 0.76, 'FIERY')),
  // 6. ALP — BWT Alpine F1 Team
  makeAiDriver(10, 'GAS', 'ALP', '#ff4da6', 10, 11, 'SOFT', LIV_ALP, p(0.81, 0.84, 0.74, 0.76, 0.7, 0.78, -0.15), ch(false, 0.68, 0.78, 'CALCULATED')),
  makeAiDriver(11, 'COL', 'ALP', '#ff4da6', 43, 12, 'MEDIUM', LIV_ALP, p(0.78, 0.79, 0.76, 0.7, 0.64, 0.76, -0.1), ch(false, 0.5, 0.78, 'TEAM_PLAYER')),
  // 7. HAA — Haas F1 Team
  makeAiDriver(12, 'OCO', 'HAA', '#e2e8f0', 31, 13, 'HARD', LIV_HAA, p(0.79, 0.84, 0.78, 0.84, 0.68, 0.76, 0.0), ch(false, 0.74, 0.72, 'FIERY')),
  makeAiDriver(13, 'BEA', 'HAA', '#e2e8f0', 87, 14, 'MEDIUM', LIV_HAA, p(0.78, 0.8, 0.8, 0.68, 0.66, 0.78, 0.15), ch(false, 0.5, 0.8, 'TEAM_PLAYER')),
  // 8. AUD — Revolut Audi F1 Team
  makeAiDriver(14, 'HUL', 'AUD', '#ef4444', 27, 15, 'MEDIUM', LIV_AUD, p(0.81, 0.87, 0.68, 0.78, 0.76, 0.8, 0.25), ch(false, 0.6, 0.86, 'ICEMAN')),
  makeAiDriver(15, 'BOR', 'AUD', '#ef4444', 5, 16, 'MEDIUM', LIV_AUD, p(0.78, 0.84, 0.7, 0.7, 0.66, 0.76, 0.1), ch(false, 0.44, 0.78, 'TEAM_PLAYER')),
  // 9. WIL — Williams F1 Team
  makeAiDriver(16, 'SAI', 'WIL', '#005aff', 55, 17, 'MEDIUM', LIV_WIL, p(0.84, 0.88, 0.68, 0.82, 0.78, 0.78, 0.1), ch(false, 0.72, 0.94, 'CALCULATED')),
  makeAiDriver(17, 'ALB', 'WIL', '#005aff', 23, 18, 'MEDIUM', LIV_WIL, p(0.81, 0.86, 0.66, 0.78, 0.74, 0.76, 0.05), ch(false, 0.54, 0.88, 'TEAM_PLAYER')),
  // 10. AST — Aston Martin Aramco F1 Team
  makeAiDriver(18, 'ALO', 'AST', '#006f62', 14, 19, 'HARD', LIV_AST, p(0.85, 0.92, 0.76, 0.94, 0.92, 0.86, 0.5), ch(true, 0.9, 0.84, 'FIERY', '2x WDC STAR')),
  makeAiDriver(19, 'STR', 'AST', '#006f62', 18, 20, 'HARD', LIV_AST, p(0.72, 0.75, 0.7, 0.64, 0.5, 0.76, -0.3), ch(false, 0.52, 0.62, 'ICEMAN')),
  // 11. CAD — Cadillac F1 Team
  makeAiDriver(20, 'PER', 'CAD', '#facc15', 11, 21, 'HARD', LIV_CAD, p(0.8, 0.84, 0.7, 0.86, 0.78, 0.78, 0.3), ch(false, 0.62, 0.82, 'TEAM_PLAYER')),
  makeAiDriver(21, 'BOT', 'CAD', '#facc15', 77, 22, 'HARD', LIV_CAD, p(0.78, 0.88, 0.58, 0.72, 0.72, 0.76, 0.1), ch(false, 0.48, 0.88, 'TEAM_PLAYER')),
];

/** Optional hook set once the livery drawer inputs exist (keeps sponsor decal editor in sync with deals). */
let sponsorInputSyncHook: ((cfg: SponsorConfig) => void) | null = null;

/** Livery 3 warna tim dari `TEAMS_DATABASE` (TASK-02). */
function teamLiveryFor(team: TeamDbEntry): LiveryConfig {
  return { primary: team.livery.primary, secondary: team.livery.secondary, accent: team.livery.accent };
}

/**
 * Mode B (TASK-03): grid 12 tim / 24 mobil. Saat karir aktif memakai `customTeam`, 2 mobil
 * tim default (MER) dipulihkan sebagai tim AI (slot 22–23, mengambil posisi grid lama pemain) dan 2 mobil
 * pemain (slot 0–1) menjadi Tim ke-12 di baris belakang grid (23–24) — tanpa duplikasi identitas.
 */
const bootCustomTeamShort = getCareerState().customTeam?.short ?? null;
const customGridActive = (() => {
  const st = getCareerState();
  if (!st.customTeam) return false;
  const defaultTeam = getTeamById(DEFAULT_PLAYER_TEAM_SHORT);
  const livery = teamLiveryFor(defaultTeam);
  const oldPlayerGrid = [drivers[0].gridPosition, drivers[1].gridPosition];
  const makeDefaultCar = (id: number, dbId: string, gridPos: number, tyre: TyreCompound): DriverState => {
    const entry = getDriverDbById(dbId);
    return makeAiDriver(
      id,
      entry?.code ?? `C${id}`,
      defaultTeam.short,
      defaultTeam.color,
      entry?.number ?? 90 + id,
      gridPos,
      tyre,
      livery,
      entry ? { ...entry.personality } : p(0.74, 0.76, 0.62, 0.68, 0.58, 0.72, 0.0),
      entry ? { ...entry.character } : ch(false, 0.5, 0.72, 'CALCULATED'),
    );
  };
  drivers.push(
    makeDefaultCar(22, defaultTeam.driverIds[0], oldPlayerGrid[0], 'SOFT'),
    makeDefaultCar(23, defaultTeam.driverIds[1], oldPlayerGrid[1], 'MEDIUM'),
  );
  drivers[0].gridPosition = 23;
  drivers[0].position = 23;
  drivers[1].gridPosition = 24;
  drivers[1].position = 24;
  return true;
})();

/** Garage sign and crew colour for the player's own 12th team (Mode B); regular teams are known to the scene. */
function customGarageTeam() {
  const st = getCareerState();
  if (!st.customTeam) return undefined;
  const team = getPlayerTeam(st);
  return { code: team.short, fullName: team.name.toUpperCase(), color: parseInt(team.color.slice(1), 16) };
}

/**
 * Mode A team inheritance (TASK-02): menukar identitas 2 mobil pemain (slot 0/1) dengan
 * 2 mobil AI milik tim yang dipilih di New Career Wizard, sehingga grid 22 mobil tetap unik
 * (mis. pilih Ferrari → LEC/HAM jadi mobil pemain, VER/NOR pindah ke slot AI Apex GP).
 * Mode B (TASK-03): identitas Tim ke-12 diterapkan oleh `syncPlayerRosterFromCareer`.
 */
function syncPlayerTeamGridFromCareer() {
  const st = getCareerState();
  const team = getPlayerTeam(st);
  if (st.customTeam) {
    sceneCtrl.setPlayerLivery(teamLiveryFor(team));
    return;
  }
  const currentTeam = getTeamById(drivers[0].teamShort);
  if (currentTeam.short === team.short) return;
  const aiSlotIdxs: number[] = [];
  drivers.forEach((d, i) => {
    if (i >= 2 && d.teamShort === team.short) aiSlotIdxs.push(i);
  });
  const targetRefs = aiSlotIdxs.slice(0, 2).map((i) => drivers[i]);
  if (targetRefs.length < 2) return;
  const oldPlayerGrid = [drivers[0].gridPosition, drivers[1].gridPosition];
  const targetGrid = targetRefs.map((d) => d.gridPosition);
  const nextLivery = teamLiveryFor(team);
  const prevLivery = teamLiveryFor(currentTeam);
  const applyIdentity = (d: DriverState, dbId: string, t: TeamDbEntry, livery: LiveryConfig) => {
    const entry = getDriverDbById(dbId);
    if (entry) {
      d.code = entry.code;
      d.number = entry.number;
      d.dbId = entry.id;
      d.personality = { ...entry.personality };
      d.character = { ...entry.character };
    }
    d.teamShort = t.short;
    d.teamColor = t.color;
    d.livery = { ...livery };
    d.emotion.stability = developDriver(st, dbId).seasonMorale;
    d.emotion.mood = computeEmotionMood(d.emotion.stability);
  };
  for (let seat = 0; seat < 2; seat++) {
    const playerCar = drivers[seat];
    const target = targetRefs[seat];
    if (!playerCar || !target) continue;
    applyIdentity(playerCar, team.driverIds[seat], team, nextLivery);
    applyIdentity(target, currentTeam.driverIds[seat], currentTeam, prevLivery);
    playerCar.gridPosition = targetGrid[seat] ?? playerCar.gridPosition;
    playerCar.position = playerCar.gridPosition;
    target.gridPosition = oldPlayerGrid[seat] ?? target.gridPosition;
    target.position = target.gridPosition;
  }
  sceneCtrl.setPlayerLivery(nextLivery);
}

/**
 * In-place roster sync: keeps the live DriverState objects (same references used by the 10 Hz tick,
 * physics and race scene) aligned with the career save's active seats & player team (TASK-02).
 * Never replaces the `drivers` array.
 */
const temporaryAiSeats = new Map<number, string>();
function syncPlayerRosterFromCareer() {
  const st = getCareerState();
  const team = getPlayerTeam(st);
  const livery = teamLiveryFor(team);
  syncPlayerTeamGridFromCareer();
  const seatIds = [raceDriverForSeat(st, 0), raceDriverForSeat(st, 1)];
  // V3-12: petakan tiap slot mobil AI ke roster timnya (`aiTeamRosters[teamShort][slotIndex]`).
  const rosters = st.aiTeamRosters ?? {};
  const aiSlotOrder: Record<string, number> = {};
  const aiRegularBySeat = new Map<number, string>();
  for (let seat = 2; seat < drivers.length; seat++) {
    const teamShort = drivers[seat].teamShort;
    const slot = aiSlotOrder[teamShort] ?? 0;
    aiSlotOrder[teamShort] = slot + 1;
    const rosterId = rosters[teamShort]?.[slot];
    if (rosterId) aiRegularBySeat.set(seat, rosterId);
  }
  drivers.forEach((d, seat) => {
    let dbId: string | undefined;
    if (seat < 2) {
      dbId = seatIds[seat];
    } else {
      const regular = aiRegularBySeat.get(seat) ?? temporaryAiSeats.get(seat) ?? d.dbId;
      if (!regular) return;
      const substitute = st.raceReplacements[regular]?.driverId;
      if (substitute) temporaryAiSeats.set(seat, regular);
      else temporaryAiSeats.delete(seat);
      dbId = substitute ?? regular;
    }
    if (!dbId) return;
    if (seat < 2) {
      d.teamShort = team.short;
      d.teamColor = team.color;
      d.livery = { ...livery };
    }
    const entry = getDriverDbById(dbId);
    if (!entry) return;
    const changed = d.dbId !== dbId;
    if (!changed) return;
    d.code = entry.code;
    d.number = entry.number;
    d.dbId = dbId;
    d.personality = { ...entry.personality };
    d.character = { ...entry.character };
    d.emotion.stability = developDriver(st, dbId).seasonMorale;
    d.emotion.mood = computeEmotionMood(d.emotion.stability);
  });
  for (const d of drivers) {
    if (!d.dbId) continue;
    const p = developDriver(st, d.dbId);
    // Keep each car's ratings independent of the original database personality.
    d.personality = { ...d.personality };
    Object.assign(d.personality, { skill: p.pace / 100, defending: p.racecraft / 100,
      aggression: .05 + .0085 * p.racecraft, consistency: .55 + p.consistency / 250,
      trackUse: .55 + p.smoothness / 220 });
  }
}

/** Syncs career sponsorship, roster, radio engineers, weekend boosts, grid penalties & Pit Crew facility level. */
let pitEngineerSeat = -1;
function syncPitEngineer(seat: number) {
  if (seat === pitEngineerSeat) return;
  pitEngineerSeat = seat;
  const st = getCareerState();
  const effect = seat < 0 ? null : raceEngineerEffects(st, seat);
  sceneCtrl.setPlayerPitCrewBaseSec(getPitCrewBaseSec(st) - getPitCrewTrainingSpeedBonusSec(st)
    + (effect?.pitSeconds ?? 0), drivers[0]?.teamShort);
  // Crew fatigue drives the slow-gun probability. Do not alter saved fatigue.
  sceneCtrl.setPlayerPitCrewFatigue(Math.min(100, getPitCrewFatiguePct(st) * (effect?.fatigueFactor ?? 1)));
}

function syncSponsorsAndCrewFromCareer() {
  const st = getCareerState();
  syncDevelopment(st);
  const cfg = buildSponsorConfig(st);
  sceneCtrl.setSponsors(cfg);
  sponsorInputSyncHook?.(cfg);

  // Roster (in-place) + dynamic Team Radio surnames & engineer callsigns
  syncPlayerRosterFromCareer();
  // TASK-21: pit stop pemain = Pit Crew facility − bonus Speed Drill XP, kru mengikuti short tim aktif + fatigue.
  pitEngineerSeat = -2;
  syncPitEngineer(-1);
  const surnameMap: Record<string, string> = { ...getDynamicSurnameMap() };
  const teamNameMap: Record<string, string> = {};
  const playerTeam = getPlayerTeam(st);
  teamNameMap[playerTeam.short] = playerTeam.name.toUpperCase();
  for (const d of drivers) {
    const db = getDriverDbById(d.dbId ?? '') ?? getDriverDbByCode(d.code);
    if (db) surnameMap[d.code] = db.surname;
    if (!teamNameMap[d.teamShort]) {
      teamNameMap[d.teamShort] = getTeamById(d.teamShort).name.toUpperCase();
    }
  }
  setDriverSurnames(surnameMap);
  setTeamNames(teamNameMap);
  const engByCode: Record<string, { callsign: string; commSkill: number; affinity: number }> = {};
  for (const d of drivers) {
    const dbId = d.isPlayer
      ? d.id === 0
        ? st.activeSeats.car1DriverId
        : st.activeSeats.car2DriverId
      : d.dbId ?? getDriverDbByCode(d.code)?.id ?? '';
    const info = getRaceEngineerInfoForDriver(st, dbId, d.code, d.teamShort);
    engByCode[d.code] = { callsign: info.callsign, commSkill: info.commSkill, affinity: info.affinity };
  }
  setActiveEngineers(engByCode);

  // Weekend controller: Race Engineer setup-feedback boost, rookie FP1 duty, PU grid penalties
  const seats: Array<0 | 1> = [0, 1];
  for (const seat of seats) {
    const engId = seat === 0 ? st.raceEngineers.car1EngineerId : st.raceEngineers.car2EngineerId;
    const eng = getRaceEngineerById(engId);
    const driverDbId = raceDriverForSeat(st, seat);
    const affinity = eng ? getDriverEngineerAffinity(st, driverDbId, engId) : 50;
    weekend.setRaceEngineerBoost(seat, eng?.ratings.setupFeedback ?? 70, affinity);
  }
  // Rivals learn their setup by the same rules, helped by their own engineers.
  for (const d of drivers) {
    if (d.isPlayer) continue;
    const eng = findAiRaceEngineer(d.code, d.teamShort, [st.raceEngineers.car1EngineerId, st.raceEngineers.car2EngineerId]);
    weekend.setRaceEngineerBoost(d.id, eng?.ratings.setupFeedback ?? 70, eng ? getDriverEngineerAffinity(st, d.dbId ?? '', eng.id) : 50);
  }
  const reserveDb = st.activeSeats.reserveDriverId ? getDriverDbById(st.activeSeats.reserveDriverId) : undefined;
  weekend.setFp1RookieDriver(st.fp1RookieDriverIdx, reserveDb?.code);
  // TASK-07: Parc Fermé Pit-Lane Start (ganti Spec part setelah Qualifying) → start dari belakang grid.
  const pitLaneStart = st.pendingPitLaneStart ?? { car1: false, car2: false };
  weekend.setGridPenalties({
    0: st.pendingGridPenalty.car1 + (pitLaneStart.car1 ? PIT_LANE_START_GRID_PENALTY_PLACES : 0),
    1: st.pendingGridPenalty.car2 + (pitLaneStart.car2 ? PIT_LANE_START_GRID_PENALTY_PLACES : 0),
  });
}

const SF_T = 0.06;
/** Last track position where a pit call still reaches the car in time on every circuit. */
const PIT_CALL_T = 0.82;
const lapsToPitCall = (t: number) => (((PIT_CALL_T - t) % 1) + 1) % 1;
const lapFracFromSf = (t: number) => (((t - SF_T) % 1) + 1) % 1;
const hasCrossedLaunchSf = drivers.map(() => false);
const dirtyAirStreakSec = drivers.map(() => 0);
const wrongDryTyreStreakSec = drivers.map(() => 0);
const playerDnfRadioSent = [false, false];
const teamRadio = createTeamRadioSystem();
let radioRainWarned = false;
let radioSimClockSec = 0;
let radioQueue: RadioQueueEntry[] = [];
let onAir: RadioQueueEntry | undefined;
let radioElapsed = 0;
let radioLast = 0;
const radioIssues = new Set<string>();
const radioWarnings = new Map<string, { level: string; peak: string; cleared: number }>();
const radioWarningLastSimSec = new Map<string, number>();
const radioEl = document.getElementById('radio-toast')!;
const radioVoice = createRadioVoice(() => f1Audio.radioContext(), {
  getVoiceGain: () => f1Audio.voiceGainNode(),
  getVoiceVolume: () => f1Audio.getVoiceVolume(),
});
let voiceEnabled = true;
let awaitingReply = false;

const isNeutralizedRadioFlag = (f: RaceFlag) =>
  f === 'SC' || f === 'SC_IN' || f === 'VSC' || f === 'VSC_ENDING' || f === 'RED' || f === 'RED_RETURN';

function getActiveCircuitShortName(): string {
  const raw = activeCircuit?.shortLabel?.trim();
  if (!raw) return 'the circuit';
  if (raw === raw.toUpperCase() && raw.length > 4) {
    return raw.toLowerCase().replace(/\b\w/g, (ch) => ch.toUpperCase());
  }
  return raw;
}

function findCarAheadCode(d: DriverState): string | null {
  if (d.position <= 1) return null;
  const targetPos = d.position - 1;
  for (let i = 0; i < drivers.length; i++) {
    const o = drivers[i];
    if (!o.dnf && o.position === targetPos) return o.code;
  }
  return null;
}

function buildRadioContext(
  d: DriverState,
  flag: RaceFlag,
  wx: WeatherSnapshot,
  isRace: boolean,
  extra?: Partial<RadioContext>,
): RadioContext {
  const inGarage = !isRace && sceneCtrl.isCarInGarage(d.id);
  const preStart = isRace && flag === 'PRE_START';
  return {
    circuitShortName: getActiveCircuitShortName(),
    flag,
    inGarage,
    preStart,
    carAheadCode: findCarAheadCode(d),
    lap: carLaps[d.id],
    totalLaps: ACTIVE_SESSION_LAPS,
    waterDepthMm: wx.waterDepthMm,
    speedMult: speedMultiplier,
    simTimeSec: radioSimClockSec,
    isSprint: weekend.getMeta().id === 'SPRINT',
    ...extra,
  };
}

function getScFreePitInfo(carIdx: 0 | 1, isSprint: boolean): { hasFreePitWindow: boolean; pitRecommendedCompound?: TyreCompound } {
  const d = drivers[carIdx];
  if (activeCallout && activeCallout.carIdx === carIdx) {
    return {
      hasFreePitWindow: activeCallout.call.kind === 'FREE_STOP' || activeCallout.call.kind === 'RAIN_CROSSOVER',
      pitRecommendedCompound: activeCallout.call.compound,
    };
  }
  const next = getLiveNextStop(carIdx);
  if (next) {
    const key = `${carIdx}:FREE_STOP:${next.compound}`;
    const muted = (calloutMutedUntil.get(key) ?? -1) >= carLaps[carIdx];
    const inWindow = !muted && carLaps[carIdx] >= Math.max(2, next.windowStart - 4) && d.tyreLife < 72;
    return {
      hasFreePitWindow: inWindow,
      pitRecommendedCompound: inWindow ? next.compound : undefined,
    };
  }
  if (!isSprint && carLaps[carIdx] >= 6 && carLaps[carIdx] < ACTIVE_SESSION_LAPS - 3 && d.tyreLife < 58 && !d.pitRequested && !d.inPit) {
    return { hasFreePitWindow: true };
  }
  return { hasFreePitWindow: false };
}

function emitPlayerDnfRadio(d: DriverState) {
  if (!d.isPlayer || weekend.getMeta().kind !== 'RACE' || playerDnfRadioSent[d.id]) return;
  playerDnfRadioSent[d.id] = true;
  for (const key of [...radioIssues]) {
    if (key.startsWith(`${d.id}:`)) radioIssues.delete(key);
  }
  const wxNow = weather.getSnapshot(Math.max(1, ...carLaps));
  displayRadioExchange(
    teamRadio.maybeEmitSpontaneous(
      d,
      'FINISH_RESULT',
      { isDnf: true, pos: d.position, circuit: getActiveCircuitShortName(), isSprint: weekend.getMeta().id === 'SPRINT' },
      buildRadioContext(d, rules.getFlag(), wxNow, true),
    ),
    `${d.id}:finish`,
    () => d.dnf && !postRaceOpen,
    Infinity,
  );
}

function signalRadio(event: 'start' | 'reply' | 'finish' | 'cancel', item: RadioQueueEntry) {
  if (event === 'finish' || event === 'cancel') radioVoice.stop();
  else if (voiceEnabled && f1Audio.isEnabled()) {
    const engineer = event === 'start' && item.ex.engineerLine;
    radioVoice.speak(engineer || item.ex.driverLine, !!engineer);
  }
  document.dispatchEvent(new CustomEvent('hud-radio-' + event, { detail: item.ex }));
}

function endRadio(event: 'finish' | 'cancel') {
  const item = onAir;
  onAir = undefined;
  radioEl.classList.add('hidden');
  if (item) signalRadio(event, item);
}

function hideRadioToast() {
  radioQueue = [];
  endRadio('cancel');
}
function silenceRaceAudio() {
  hideRadioToast();
  f1Audio.silenceEngine();
}
window.addEventListener('pagehide', () => {
  silenceRaceAudio();
  f1Audio.setPageHidden(true);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) silenceRaceAudio();
  f1Audio.setPageHidden(document.hidden);
});

function displayRadioExchange(
  ex: RadioExchange | null,
  key = '',
  valid = () => true,
  maxSimAgeSec?: number,
) {
  if (!ex || document.hidden || !valid()) return;
  const resolvedMaxSimAge = resolveRadioMaxSimAgeSec(ex.tag, speedMultiplier, maxSimAgeSec);
  if (key) radioQueue = radioQueue.filter(item => item.key !== key);
  radioQueue.push({
    ex,
    key,
    queued: performance.now(),
    queuedSimSec: radioSimClockSec,
    maxSimAgeSec: resolvedMaxSimAge,
    valid,
  });
  radioQueue.sort((a, b) => Number(b.ex.urgent) - Number(a.ex.urgent));
  radioQueue.length = Math.min(6, radioQueue.length);
}

document.addEventListener('hud-warning', event => {
  const { driver, resource, level, previous } = (event as CustomEvent).detail;
  const d = drivers[driver];
  const key = d.id + ':' + resource;
  const state = radioWarnings.get(key);
  if (state?.level === level) return;
  const now = performance.now();
  // Require one continuous second of recovery before rearming a warning.
  const peak = state && (state.level || now - state.cleared < 1000) ? state.peak : '';
  radioWarnings.set(key, { level, peak: peak === 'red' ? peak : level || peak, cleared: level ? 0 : now });
  if (!level || previous === 'red' || peak === level || peak === 'red' || !d.isPlayer || d.inPit || d.dnf) return;
  const f = rules.getFlag();
  const isRace = weekend.getMeta().kind === 'RACE';
  const inGar = !isRace && sceneCtrl.isCarInGarage(d.id);
  if (inGar || f === 'PRE_START' || f === 'CHEQUERED' || isNeutralizedRadioFlag(f)) return;
  // The fuel margin targets race distance, even during short practice runs.
  if (resource === 'fuel' && !isRace) return;
  if (speedMultiplier >= 15) {
    const minWarnSim = speedMultiplier >= 30 ? 180 : 90;
    if (radioSimClockSec - (radioWarningLastSimSec.get(key) ?? -Infinity) < minWarnSim) return;
  }
  radioWarningLastSimSec.set(key, radioSimClockSec);
  const urgent = level === 'red';
  const driverLine = resource === 'fuel' ? 'Fuel is short. I need to save.'
    : resource === 'ers' ? 'Battery is low. I need to recharge.'
    : urgent ? 'Tyres are overheating!' : 'Tyres are running hot.';
  displayRadioExchange({
    driverId: d.id,
    driverCode: d.code,
    driverSurname: getRadioDriverSurname(d.code),
    driverNumber: d.number,
    teamName: getRadioTeamName(d.teamShort),
    driverColor: d.teamColor,
    driverMood: d.emotion.mood,
    engineerName: getRadioEngineerCallsign(d.code),
    engineerLine: null,
    driverLine,
    urgent,
    tag: resource.toUpperCase(),
  }, key, () => {
    const curFlag = rules.getFlag();
    return radioWarnings.get(key)?.level === level
      && !d.inPit
      && !d.dnf
      && !sceneCtrl.isCarInGarage(d.id)
      && curFlag !== 'PRE_START'
      && curFlag !== 'CHEQUERED'
      && !isNeutralizedRadioFlag(curFlag);
  });
});

function tickRadio() {
  if (!onAir && !radioQueue.length) return;
  const now = performance.now();
  const dt = now - radioLast;
  radioLast = now;
  if (gameMenu?.isVisible() || postRaceOpen || sessionEndModalOpen || activeRaceCam === 'paddock'
    || portrait.matches || document.hidden || document.querySelector('#drawer-car:not(.hidden), #drawer-team:not(.hidden)')) {
    hideRadioToast();
    return;
  }
  const pit = cornerCards.matches
    ? quickTabs.some((tab, i) => tab === 'pit' && !document.getElementById(`drv-quick-${i}`)?.classList.contains('hidden'))
    : activeDrvTabs.includes('pit');
  const blocked = pit || flagBannerEl.dataset.deferMessages === 'true'
    || !document.getElementById('replay-pip')!.classList.contains('hidden');
  pruneRadioQueue(radioQueue, now, radioSimClockSec, 12000);
  // Validate queued warnings before broadcast. A brief dip must not cut off a spoken line,
  // unless the car entered the pit lane, retired, or the race was red-flagged.
  if (onAir) {
    const onAirDrv = drivers[onAir.ex.driverId];
    const onAirFlag = rules.getFlag();
    const isFinishOnAir =
      onAir.ex.tag === 'DNF' ||
      onAir.ex.tag.includes('WIN') ||
      onAir.ex.tag.includes('PODIUM') ||
      onAir.ex.tag.includes('POINTS') ||
      onAir.ex.tag.includes('FINISH');
    const onAirStale = radioWarnings.has(onAir.key)
      ? Boolean(onAirDrv?.inPit || onAirDrv?.dnf || onAirFlag === 'RED' || onAirFlag === 'PRE_START')
      : !onAir.valid();
    if (blocked || onAirStale || (!isFinishOnAir && !onAir.ex.urgent && radioQueue[0]?.ex.urgent)) {
      endRadio('cancel');
    }
  }
  const speaking = radioVoice.tick(speedMultiplier === 0, dt);
  if (blocked || speedMultiplier === 0) return;
  if (!onAir) {
    onAir = radioQueue.shift();
    if (!onAir) return;
    radioElapsed = 0;
    awaitingReply = !!onAir.ex.engineerLine;
    showRadio(onAir.ex);
    signalRadio('start', onAir);
    return;
  }
  radioElapsed += dt;
  if (speaking) return;
  const ex = onAir.ex;
  if (awaitingReply && radioElapsed >= 1050) {
    awaitingReply = false;
    // Keep the reply readable even when the engineer took the entire fallback window.
    radioElapsed = Math.min(radioElapsed, 3400);
    const line = document.getElementById('rt-drv-line')!;
    line.textContent = `“${ex.driverLine}”`;
    line.classList.remove('pending');
    document.getElementById('rt-wave')!.classList.remove('eng-speaking');
    f1Audio.playRadioBeep(false);
    signalRadio('reply', onAir);
  } else if (radioElapsed >= (ex.engineerLine ? 5000 : 3800)) {
    endRadio('finish');
  }
}

/**
 * Team colour for text on the near-black radio card. Grey, white and black liveries (Mercedes, Haas, Audi)
 * use their accent so the driver never looks like the white engineer; dark colours are brightened.
 */
function radioTeamColor(teamColor: string, accent?: string): string {
  const parse = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const isHex = (hex?: string): hex is string => !!hex && /^#[0-9a-f]{6}$/i.test(hex);
  const isNeutral = (c: number[]) => Math.max(...c) - Math.min(...c) < 45;
  let rgb = isHex(teamColor) ? parse(teamColor) : [0, 210, 255];
  if (isNeutral(rgb) && isHex(accent) && !isNeutral(parse(accent))) rgb = parse(accent);
  const lum = () => rgb.reduce((sum, v, i) => {
    const c = v / 255;
    return sum + (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) * [0.2126, 0.7152, 0.0722][i];
  }, 0);
  // Brighten within the same hue first, then mix in white if the colour is already at full strength.
  for (let i = 0; i < 24 && lum() < 0.2 && Math.max(...rgb) < 255; i++) {
    const gain = Math.min(1.1, 255 / Math.max(1, ...rgb));
    rgb = rgb.map(v => Math.min(255, Math.ceil(v * gain)));
  }
  for (let i = 0; i < 8 && lum() < 0.2; i++) rgb = rgb.map(v => Math.round(v + (255 - v) * 0.12));
  return `rgb(${rgb.join(', ')})`;
}
function showRadio(ex: RadioExchange) {
  const el = radioEl;
  const broadcast = document.getElementById('race-stage')!.classList.contains('hud-v2');
  const speaker = drivers[ex.driverId];
  el.style.setProperty('--radio-team', radioTeamColor(ex.driverColor, speaker?.livery.accent));
  document.getElementById('rt-emblem')!.textContent = speaker?.teamShort ?? '';
  const accent = ex.urgent ? '#f59e0b' : ex.driverColor;
  el.style.setProperty('--radio-accent', accent);
  document.getElementById('rt-team-bar')!.style.background = ex.driverColor;
  document.getElementById('rt-drv-code')!.textContent = ex.driverSurname;
  document.getElementById('rt-drv-num')!.textContent = broadcast ? String(ex.driverNumber) : `#${ex.driverNumber}`;
  document.getElementById('rt-team-name')!.textContent = ex.teamName;
  document.getElementById('rt-drv-mood')!.textContent = ex.driverMood;
  document.getElementById('rt-tag')!.textContent = ex.tag;

  const engRow = document.getElementById('rt-eng-row')!;
  const drvLineEl = document.getElementById('rt-drv-line')!;
  const waveEl = document.getElementById('rt-wave')!;

  // Trigger authentic F1 pit-to-car radio squelch beep (if SFX enabled)
  f1Audio.playRadioBeep(ex.urgent);

  // Re-trigger smooth slide-in animation
  el.className = `f1-radio-box${ex.urgent ? ' urgent' : ''}`;
  if (ex.engineerLine) {
    engRow.classList.remove('hidden');
    document.getElementById('rt-eng-name')!.textContent = `${ex.engineerName}:`;
    document.getElementById('rt-eng-line')!.textContent = `“${ex.engineerLine}”`;
    // Reveal the driver only when the engineer has finished.
    // The broadcast card keeps the line hidden but laid out, so it does not resize mid-call.
    drvLineEl.textContent = broadcast ? `“${ex.driverLine}”` : `… ${ex.driverCode} responding`;
    drvLineEl.classList.add('pending');
    waveEl.classList.add('eng-speaking');
  } else {
    engRow.classList.add('hidden');
    drvLineEl.textContent = `“${ex.driverLine}”`;
    drvLineEl.classList.remove('pending');
    waveEl.classList.remove('eng-speaking');
  }

  addEngineerLog(`RADIO ${ex.driverCode} [${ex.driverMood}]: ${ex.driverLine}`, ex.urgent ? 'warn' : 'info');
}

type SectorStatus = 'none' | 'yellow' | 'green' | 'purple';

const liveConfidence: LiveConfidence[] = [];
const weekendIncidents = new Set<number>();

function preparedScore(i: number) {
  const d = drivers[i];
  const practice = getPracticeCar(i);
  const setup = weekend.getSetupState(i);
  const career = getCareerState();
  const progress = d.dbId ? career.driverProgression[d.dbId] : undefined;
  const morale = progress?.seasonMorale;
  const overall = (driver: DriverState) => (driver.dbId && career.driverProgression[driver.dbId]?.ovr) || driver.personality.skill * 100;
  // TASK-20 (notes TASK-12/13): target kualifikasi resmi dari pressureAndTargets, terpisah dari target finis pre-race.
  const officialTarget = d.dbId ? getQualifyingTargetPosition(career, d.dbId) : 0;
  const target = officialTarget || 1 + drivers.filter(other => overall(other) > overall(d)).length;
  const baseScore = preparationConfidence({
    familiarity: practice?.familiarity ?? setup.acclimatizationPct,
    setupMatch: setup.confidencePct,
    seasonMorale: morale ?? d.emotion.stability,
    incident: weekendIncidents.has(i) || d.dnf || d.damage.frontWing < 95 || d.damage.floor < 95,
    correlationIssue: d.isPlayer && Boolean(career.correlationIssues?.some(x =>
      x.status === 'MISMATCH' || x.status === 'FIXING')),
    qualifyingPosition: weekend.getLockedPos(i) || (weekend.getMeta().kind === 'RACE' ? d.gridPosition : 0),
    targetPosition: target,
  });
  // TASK-20: capaian target finis GP sebelumnya memberi lonjakan Driver Confidence di ronde berikutnya.
  const boost = d.dbId ? getDriverConfidenceBonus(career, d.dbId) : 0;
  return Math.max(0, Math.min(100, baseScore + boost));
}

/** Weekend and session form per car, shared by the 3D loop and the quick simulation. */
const carForm = new Float64Array(drivers.length).fill(1);
function syncCarForm() {
  const st = getCareerState();
  const key = `${st.playerTeamId}:${st.seasonYear}:${activeRoundNumber}`;
  for (const d of drivers) carForm[d.id] = weekendForm(key, weekend.getMeta().id, d.teamShort, d.code);
}

/** Pace and ERS last set by the run plan in practice and qualifying; any other value is the player's own choice. */
const runPlanModes: ({ pace: PaceMode; ers: ErsMode; own: boolean } | null)[] = [null, null];
const TIMED_QUALI_FUEL_KG = 12;

/** New driver feedback after 6, 10 and 15 clean laps. */
function announceSetupFeedback(carIdx: number) {
  const car = carIdx < 2 ? getPracticeCar(carIdx) : undefined;
  if (!car?.takeReport()) return;
  showToast(`${drivers[carIdx].code} · ${car.laps} LAP · ${car.feedback}`, 'info', 6500);
  if (setupModalOpen) renderSetupModal();
}

/** Setup work by the AUTO manager while the car stands in the garage. */
function autoTuneSetup(carIdx: number) {
  const car = getPracticeCar(carIdx);
  if (!car || carIdx > 1 || !autoManagePlayer) return;
  const before = car.lastChange;
  car.tuneFromFeedback();
  if (car.lastChange && car.lastChange !== before) {
    showToast(`AUTO SETUP ${drivers[carIdx].code} · ${car.lastChange}`, 'info', 4200);
  }
}

const confidenceOf = (i: number) => liveConfidence[i]?.score ?? preparedScore(i);

function confidenceBadge(i: number) {
  return `CONFIDENCE ${confidenceOf(i)}%`;
}

const carLaps = drivers.map(() => 1);
bindAiRaceLaps(carLaps);

function raceStartingGrid() {
  const order = weekend.getStartingGridOrder();
  return weekend.getMeta().id === 'RACE' ? applyAiPuGridDrops(getCareerState(), order, drivers) : order;
}

function lastStopLap(carId: number) {
  for (let i = pitStopHistory.length - 1; i >= 0; i--) {
    if (pitStopHistory[i].carId === carId) return pitStopHistory[i].lap;
  }
  return undefined;
}
const carLapStartMs = drivers.map((_, i) => 97.1 + i * 0.22);
const carLapElapsed = drivers.map(() => 0);
const carSectorElapsed = drivers.map(() => 0);
const carCurSector = drivers.map(() => 0);
const carSectors: [number, number, number][] = drivers.map(() => [0, 0, 0]);
const carSectorStatus: [SectorStatus, SectorStatus, SectorStatus][] = drivers.map(() => [
  'none',
  'none',
  'none',
]);
const bestPersonalSectors: [number, number, number][] = drivers.map(() => [
  Infinity,
  Infinity,
  Infinity,
]);
const bestSessionSectors: [number, number, number] = [Infinity, Infinity, Infinity];
const carBestLap = drivers.map(() => Infinity);
const carLapCleanFull = drivers.map(() => false);
let fastestLapSec = Infinity;
let fastestLapDriverId = -1;
const rfChoiceCompound: [TyreCompound, TyreCompound] = ['MEDIUM', 'MEDIUM'];
const rfChoiceRepair: [boolean, boolean] = [false, false];
let redFlagServiceActive = false;
let scRestartBoostTimer = 0;
let lastLbRenderMs = 0;
const prevTrackT = drivers.map(() => 0);
const prevPositions = drivers.map((d) => d.gridPosition);
let lbModeIdx = 0; // 0: INTERVAL, 1: LEADER, 2: LAP TIME
const LB_MODES = ['INTERVAL', 'LEADER', 'LAP TIME'] as const;
const LB_SHORT_MQ = window.matchMedia('(max-height: 360px)');
const LB_COMPACT_ROWS = 5;
const LB_COMPACT_ROWS_SHORT = 3;

let viewedCarIdx = 0;
let autoManagePlayer = false;
let autoRedResumeTimer = 0;
const activeDrvTabs: ('tel' | 'set' | 'tac' | 'pit')[] = ['tel', 'tel'];
const quickTabs: (typeof activeDrvTabs[number] | null)[] = [null, null];
let speedMultiplier: SpeedMultiplier = 1;
let GP_TOTAL_LAPS = computeRaceLaps(5412, ACTIVE_REGULATIONS);
let ACTIVE_SESSION_LAPS = GP_TOTAL_LAPS;

function syncActiveSessionLaps() {
  const isSprintSession = weekend.getMeta().id === 'SPRINT';
  ACTIVE_SESSION_LAPS = isSprintSession
    ? computeSprintLaps(activeCircuit.lengthM, ACTIVE_REGULATIONS)
    : GP_TOTAL_LAPS;
}

function applySessionFuelLoad(isSprintSession: boolean) {
  if (!isSprintSession) return;
  const sprintFuelKg = computeSprintFuelKg(activeCircuit.lengthM, ACTIVE_SESSION_LAPS);
  for (let i = 0; i < drivers.length; i++) {
    physics.getCar(i).fuelKg = sprintFuelKg;
  }
}

const canvas = document.getElementById('gl-canvas') as HTMLCanvasElement;
const minimapCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement;
const sessionInfoEl = document.getElementById('session-info') as HTMLElement;
const fpsEl = document.getElementById('fps-counter') as HTMLElement;
const qualityLabelEl = document.getElementById('quality-label') as HTMLElement;
// HUD restore point: every restyled rule is scoped to `.hud-v2`, so dropping the class brings the old HUD back at once.
if (__IS_DEV_BUILD__) {
  const HUD_STYLE_KEY = 'f1manager2026.hudStyle';
  const hudStyleBtn = document.getElementById('hud-style-btn') as HTMLButtonElement | null;
  const applyHudStyle = (classic: boolean) => {
    document.getElementById('race-stage')!.classList.toggle('hud-v2', !classic);
    if (hudStyleBtn) {
      hudStyleBtn.textContent = classic ? 'HUD: Lama' : 'HUD: Baru';
      hudStyleBtn.setAttribute('aria-pressed', String(!classic));
    }
  };
  const readHudStyle = (): string | null => {
    try {
      return localStorage.getItem(HUD_STYLE_KEY);
    } catch {
      return null;
    }
  };
  applyHudStyle(readHudStyle() === 'classic');
  hudStyleBtn?.addEventListener('click', () => {
    const classic = document.getElementById('race-stage')!.classList.contains('hud-v2');
    applyHudStyle(classic);
    try {
      localStorage.setItem(HUD_STYLE_KEY, classic ? 'classic' : 'new');
    } catch {
      // Storage blocked: the choice still holds until reload.
    }
  });
} else {
  document.getElementById('race-stage')?.classList.add('hud-v2');
}

const qualityBtn = document.getElementById('quality-btn') as HTMLButtonElement;
const lbListEl = document.getElementById('lb-list') as HTMLElement;
const lbPanelEl = document.getElementById('leaderboard-panel') as HTMLElement;
const lbToggleBtn = document.getElementById('lb-toggle-btn') as HTMLButtonElement;
const flagBannerEl = document.getElementById('flag-banner') as HTMLElement;
const flagLabelEl = document.getElementById('flag-label') as HTMLElement;
const startLightsEl = document.getElementById('start-lights') as HTMLElement;
const rvGripEl = document.getElementById('rv-grip') as HTMLElement;
// 06-grip: compact mobile GRIP chip value + weather detail strip (share the HUD weather source).
const rvGripCompactEl = document.getElementById('rv-grip-compact') as HTMLElement;
const gripDetailWxEl = document.getElementById('grip-detail-wx') as HTMLElement;
const gripDetailAirEl = document.getElementById('grip-detail-air') as HTMLElement;
const gripDetailTrkEl = document.getElementById('grip-detail-trk') as HTMLElement;
const gripDetailWindEl = document.getElementById('grip-detail-wind') as HTMLElement;

const initialSimInputs: CarSimInput[] = drivers.map((d) => ({
  teamShort: d.teamShort,
  speedKmh: 300,
  aeroOpenTarget: 1,
  aeroRearTarget: 1,
  tyre: d.tyre,
  tyreLife: d.tyreLife,
  harvesting: false,
  livery: d.livery,
  personality: d.personality,
  isPlayer: d.isPlayer,
}));

const incidentToastEl = document.getElementById('incident-toast') as HTMLElement;
let incidentTimeout: number | undefined;

const physics = createF1Physics(drivers.length);
const weather = createWeatherSystem('bahrain');
const f1Audio = createF1Audio();
if (__IS_DEV_BUILD__) {
  (window as unknown as { __f1AudioDebug?: () => ReturnType<typeof f1Audio.getDebugState> }).__f1AudioDebug =
    () => f1Audio.getDebugState();
}
let prevStartLightsCount = 0;
const prevPlayerPitPhase: [string, string] = ['NONE', 'NONE'];
let latestWaterDepthMm = 0;
let viewedLockupIntensity = 0;
let lastViewedAudioCar = -1;
let lockupLastMs = performance.now();
let audioMixerPopEl: HTMLDivElement | null = null;
let audioMixerBtnEl: HTMLButtonElement | null = null;
let audioMixToggleBtnEl: HTMLButtonElement | null = null;
let prevWetTrack = false;
let rainScCooldownSec = 0;

const pitStopHistory: PitStopRecord[] = [];
let nextPitId = 1;
let fastestPitRecordId: number | null = null;
let activePitPopup: { recordId: number; hideAtMs: number; exited: boolean } | null = null;
let mon6Tab: 'log' | 'fia' | 'pits' = 'log';
let fiaScopeMine = true;
let postRaceTab: 'race' | 'pits' = 'race';
let postRaceOpen = false;
let postRacePoints: number[] = [];
let raceSessionStarted = false;
let gameMenu: ReturnType<typeof createGameMenu> | null = null;

// 2026 FIA calendar: Round 4 Bahrain and Round 10 Austria (Red Bull Ring) are the fully modelled
// 1:1 3D circuits (multi-circuit support), while the active round still drives the weekend format
// (Standard vs Sprint), HUD day labels, sprint points and the Team Principal Hub calendar.
let activeRoundNumber = 4;
let activeCircuit = CIRCUITS.bahrain;
let circuitReady = Promise.resolve();
let loadingSequence = 0;

// Keep the cover until the scene has had a frame to draw the new track.
// A later request owns the cover if the player changes sessions again.
function showLoading(label: string) {
  const sequence = ++loadingSequence;
  const layer = document.getElementById('game-loading')!;
  document.getElementById('loading-label')!.textContent = label;
  layer.classList.remove('ready');
  void circuitReady.then(() => {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (sequence === loadingSequence) layer.classList.add('ready');
    }));
  });
}
/** Developer QA circuit override: 'auto' follows the career round, otherwise forces 'melbourne' / 'shanghai' / 'bahrain' / 'austria'. */
let debugCircuitOverride: CircuitId | 'auto' = 'auto';
let weekend = createWeekendController(
  drivers.length,
  getRound(activeRoundNumber).isSprint,
  CIRCUITS[getCircuitIdForRound(activeRoundNumber)].refLapSec,
  computeSprintLaps(getCircuitForRound(activeRoundNumber).lengthM, ACTIVE_REGULATIONS),
);

// V4-19: Isolasi penyimpanan alokasi ban FIA per save slot aktif.
function loadSlotTyreAllocation(round: number, isSprint: boolean, carCount: number): WeekendTyreAllocation {
  return loadWeekendTyreAllocation(round, isSprint, carCount, getActiveTyreAllocationStorageKey());
}
function saveSlotTyreAllocation(alloc: WeekendTyreAllocation): boolean {
  return saveWeekendTyreAllocation(alloc, getActiveTyreAllocationStorageKey());
}

// TASK-10: alokasi ban FIA per race weekend (13/12 set slick + 4 Inter + 3 Wet per mobil).
// Dipersist di localStorage per slot/ronde/format sehingga reload tidak mereset inventaris ban.
let tyreAllocation: WeekendTyreAllocation = loadSlotTyreAllocation(
  activeRoundNumber,
  getRound(activeRoundNumber).isSprint,
  drivers.length,
);

function resetTyreAllocationForWeekend() {
  const round = getRound(activeRoundNumber);
  tyreAllocation = createWeekendTyreAllocation(round.round, round.isSprint, drivers.length);
  saveSlotTyreAllocation(tyreAllocation);
}

/**
 * Rebuilds the weekend controller when the career advances to another round, and syncs the
 * active 1:1 3D circuit (Bahrain <-> Red Bull Ring Austria), race laps, physics time-base and climate.
 */
function configureWeekendForRound(roundNumber: number) {
  const round = getRound(roundNumber);
  activeRoundNumber = round.round;
  weekend = createWeekendController(
    drivers.length,
    round.isSprint,
    CIRCUITS[getCircuitIdForRound(round.round)].refLapSec,
    computeSprintLaps(getCircuitForRound(round.round).lengthM, ACTIVE_REGULATIONS),
  );
  tyreAllocation = loadSlotTyreAllocation(round.round, round.isSprint, drivers.length);
  raceSessionStarted = false;
  sessionEndModalOpen = false;
  sessionEndModalShown = false;
  setupModalOpen = false;
  postRaceOpen = false;
  strategyPlannerOpen = false;
  strategySetPickerStint = null;
  strategyLockedSessionKey = null;
  activeRacePlans[0] = null;
  activeRacePlans[1] = null;
  carLaps.fill(1);
  carLapElapsed.fill(0);
  document.getElementById('session-end-modal')?.classList.add('hidden');
  document.getElementById('setup-modal')?.classList.add('hidden');
  document.getElementById('postrace-modal')?.classList.add('hidden');
  document.getElementById('strategy-planner-modal')?.classList.add('hidden');
  syncCircuitRuntime();
  syncSponsorsAndCrewFromCareer();
  showToast(`R${round.round} · ${round.gp} · ${round.isSprint ? 'SPRINT' : 'STANDARD'} WEEKEND`, 'info', 2600);
}

/**
 * Applies a 1:1 3D circuit to the live runtime: 3D scene, race distance (laps), race rules,
 * physics track length, climate profile, pitwall title & HUD (uses the circuit geometry length).
 */
function applyCircuitRuntime(circuit: CircuitDefinition) {
  const changingTrack = activeCircuit.id !== circuit.id;
  activeCircuit = circuit;
  GP_TOTAL_LAPS = computeRaceLaps(circuit.lengthM, ACTIVE_REGULATIONS);
  weekend.setSprintLaps(computeSprintLaps(circuit.lengthM, ACTIVE_REGULATIONS));
  syncActiveSessionLaps();
  rules.setTrackLength(circuit.lengthM);
  weather.setClimate(circuit.climateKey, circuit.refLapSec);
  const surface = getCircuitSurface(circuit.climateKey);
  physics.setCircuitParams({
    trackLengthM: circuit.lengthM,
    refLapSec: circuit.refLapSec,
    gripMult: surface.gripMult,
    cornerBias: surface.cornerBias,
    altitudeHeatBiasC: surface.altitudeHeatBiasC,
  });
  circuitReady = sceneCtrl.setCircuit(circuit.id, getCareerState().pitGarageOrder, () => {
    syncMinimapChrome();
    syncMinimapSize();
    if (__IS_DEV_BUILD__) refreshCircuitDebugUi();
  });
  if (changingTrack && loadingSequence) showLoading(`Memuat ${circuit.shortLabel}…`);
  const distEl = document.getElementById('hq-distance');
  if (distEl) distEl.textContent = `${GP_TOTAL_LAPS} Laps (> ${ACTIVE_REGULATIONS.race.targetDistanceKm} km)`;
  const padTitle = document.querySelector('.pad-title');
  if (padTitle) padTitle.textContent = `PITWALL BAY // ${circuit.shortLabel}`;
  const wxCircuitEl = document.getElementById('rv-circuit');
  if (wxCircuitEl) wxCircuitEl.textContent = circuit.climateKey.toUpperCase();
  document.title = `${APP_TITLE} — ${circuit.shortLabel}`;
  document.querySelectorAll('[data-circuit-label]').forEach((el) => {
    el.textContent = circuit.shortLabel;
  });
  // 07-minimap: follow the new circuit (title + real geometry bounds/backing store) even while paused.
  syncMinimapChrome();
  syncMinimapSize();
  if (__IS_DEV_BUILD__) refreshCircuitDebugUi();
}

/** Follows the career round's 1:1 3D circuit unless a developer QA circuit override is active. */
function syncCircuitRuntime() {
  const circuit =
    __IS_DEV_BUILD__ && debugCircuitOverride !== 'auto'
      ? CIRCUITS[debugCircuitOverride]
      : getCircuitForRound(activeRoundNumber);
  applyCircuitRuntime(circuit);
}

/** Refreshes the Team HQ + QA Test Panel circuit switcher status and active buttons. */
function refreshCircuitDebugUi() {
  if (!__IS_DEV_BUILD__) return;
  const c = activeCircuit;
  const overrideOn = debugCircuitOverride !== 'auto';
  const status =
    `${overrideOn ? 'DEBUG OVERRIDE' : 'FOLLOW ROUND'}: ${c.name} · ${(c.lengthM / 1000).toFixed(3)} km · ` +
    `${GP_TOTAL_LAPS} lap (Sprint ${computeSprintLaps(c.lengthM, ACTIVE_REGULATIONS)}L) · ref ${c.refLapSec.toFixed(1)} s · iklim ${c.climateKey}` +
    (overrideOn ? ` · (ronde karir R${activeRoundNumber} tidak berubah)` : ` · Ronde ${activeRoundNumber}`);
  const hqStatus = document.getElementById('hq-circuit-status');
  if (hqStatus) hqStatus.textContent = status;
  const panelStatus = document.getElementById('dev-qa-status');
  if (panelStatus) panelStatus.textContent = status;
  const activeTrackEl = document.getElementById('dev-qa-active-track');
  if (activeTrackEl) activeTrackEl.textContent = `${c.shortLabel} · ${overrideOn ? 'OVERRIDE' : 'AUTO'}`;
  document.querySelectorAll<HTMLButtonElement>('[data-circuit], [data-qa-circuit]').forEach((btn) => {
    const val = btn.dataset.circuit ?? btn.dataset.qaCircuit ?? 'auto';
    btn.classList.toggle('active', val === 'auto' ? debugCircuitOverride === 'auto' : val === c.id);
  });
}

/** Developer QA: switches the live 3D circuit to any registered CircuitId or returns to 'auto' (follow round). */
function setDebugCircuit(val: string) {
  if (!__IS_DEV_BUILD__) return;
  if (val !== 'auto' && !isCircuitId(val)) return;
  debugCircuitOverride = val;
  syncCircuitRuntime();
  const c = activeCircuit;
  showToast(
    debugCircuitOverride === 'auto'
      ? `DEV CIRCUIT · FOLLOW ROUND (${c.shortLabel} · ${GP_TOTAL_LAPS} lap)`
      : `DEV CIRCUIT · OVERRIDE ${c.shortLabel} (${c.lengthM} m · ${GP_TOTAL_LAPS} lap · ref ${c.refLapSec.toFixed(1)} s)`,
    'info',
    2800,
  );
  syncUI();
}
let setupDriverId: 0 | 1 = 0;
let setupModalOpen = false;
let sessionEndModalOpen = false;
let sessionEndModalShown = false;

// ===== V4-11: Pre-Race Tyre Strategy Planner State & Controller =====
type StrategyPlannerMode = 'PRE_RACE' | 'HUB_PREVIEW';
const STRAT_CMPD_COLOR: Record<TyreCompound, string> = {
  SOFT: '#ef4444',
  MEDIUM: '#f59e0b',
  HARD: '#e2e8f0',
  INTER: '#22c55e',
  WET: '#38bdf8',
};
const activeRacePlans: [ActiveRaceStrategyPlan | null, ActiveRaceStrategyPlan | null] = [null, null];
/** Planned stops already served per player car, i.e. the index of the stint being driven. */
const planStintIdx: [number, number] = [0, 0];
/** Pit target accepted from a strategy callout; takes precedence over the locked plan until served. */
const pitCallTargets: [PlannedStop | null, PlannedStop | null] = [null, null];
const newPlannedStop = (): PlannedStop => ({ lap: 0, windowStart: 0, windowEnd: 0, compound: 'MEDIUM' });
const plannedStopBuf: [PlannedStop, PlannedStop] = [newPlannedStop(), newPlannedStop()];
const rejoinBuf: RejoinEstimate = { position: 1, aheadId: -1, gapAheadSec: 0 };
let activeCallout: { carIdx: 0 | 1; call: StrategyCallout; expiresLap: number } | null = null;
/** Callout key -> last lap on which that same call stays silent. */
const calloutMutedUntil = new Map<string, number>();
let nextCalloutCheckMs = 0;

function resetLiveStrategy() {
  planStintIdx.fill(0);
  pitCallTargets.fill(null);
  activeCallout = null;
  calloutMutedUntil.clear();
  nextCalloutCheckMs = 0;
}

/** Race approach per car, decided on the grid by its race engineer. */
const aiRacePlans: AiRacePlan[] = [];

function planRaceForAllCars(sessionId: string) {
  const st = getCareerState();
  const playerEngineers = [st.raceEngineers.car1EngineerId, st.raceEngineers.car2EngineerId];
  const seed = `${st.seasonYear}:${activeRoundNumber}:${activeCircuit.id}:${sessionId}`;
  aiRacePlans.length = 0;
  for (const d of drivers) {
    const engineer = d.id < 2
      ? getRaceEngineerById(playerEngineers[d.id])
      : findAiRaceEngineer(d.code, d.teamShort, playerEngineers);
    const mate = drivers.find((o) => o.id < d.id && o.teamShort === d.teamShort);
    aiRacePlans[d.id] = createAiRacePlan(
      d, d.gridPosition, engineer?.ratings.strategyCalls, seed, sessionId === 'SPRINT', mate && aiRacePlans[mate.id]?.template,
    );
  }
}

function getLivePlan(carIdx: 0 | 1): ActiveRaceStrategyPlan | null {
  const plan = activeRacePlans[carIdx];
  return plan && plan.sessionId === weekend.getMeta().id && plan.totalLaps === ACTIVE_SESSION_LAPS ? plan : null;
}

/** A wet call on a track that stays dry (or slicks on one that stays wet) no longer means anything. */
function isStaleForWeather(target: PlannedStop): boolean {
  const wx = weather.getSnapshot(Math.max(...carLaps));
  const wetTarget = target.compound === 'INTER' || target.compound === 'WET';
  const soonMm = predictWaterDepthMm(wx, 3);
  return wetTarget ? wx.waterDepthMm < 0.3 && soonMm < 0.3
    : wx.waterDepthMm >= INTER_CROSSOVER_MM && soonMm >= INTER_CROSSOVER_MM;
}

function getLiveNextStop(carIdx: 0 | 1): PlannedStop | null {
  const target = pitCallTargets[carIdx];
  if (target && carLaps[carIdx] <= target.windowEnd && !isStaleForWeather(target)) return target;
  const plan = getLivePlan(carIdx);
  const next = plan
    ? getNextPlannedStop(plan, planStintIdx[carIdx], lastStopLap(carIdx), plannedStopBuf[carIdx])
    : null;
  if (target) {
    // Drop the expired call and the compound it loaded, unless the player already picked another one.
    pitCallTargets[carIdx] = null;
    const d = drivers[carIdx];
    if (!d.pitRequested && d.pendingPitCompound === target.compound && next) d.pendingPitCompound = next.compound;
  }
  return next;
}

/** Advances the plan after a tyre change (pit stop or free red-flag change). */
function notePlanStop(carIdx: 0 | 1, compound: TyreCompound) {
  const plan = getLivePlan(carIdx);
  const fulfilsCall = pitCallTargets[carIdx] !== null;
  pitCallTargets[carIdx] = null;
  if (!plan) return;
  if (fulfilsCall ? plan.stints.length > planStintIdx[carIdx] + 1
    : stopFulfilsPlan(plan, planStintIdx[carIdx], carLaps[carIdx], compound)) planStintIdx[carIdx]++;
  const next = plan.stints[planStintIdx[carIdx] + 1];
  if (next) drivers[carIdx].pendingPitCompound = next.compound;
}

function getLivePitLossSec(d: DriverState): number {
  return estimatePitLossSec(
    getPitLossSec(activeRoundNumber, activeCircuit),
    d.unservedPenaltySec,
    d.damage.frontWing < 65,
    rules.getFlag(),
  );
}

function rejoinText(d: DriverState): string {
  const r = estimateRejoin(drivers, d.id, getLivePitLossSec(d), rejoinBuf);
  return r.aheadId < 0
    ? 'REJOIN ~P1 (LEAD)'
    : `REJOIN ~P${r.position} (+${r.gapAheadSec.toFixed(1)}s behind ${drivers[r.aheadId].code})`;
}

function planText(carIdx: 0 | 1, next: PlannedStop | null): { text: string; win: string; status: string } {
  if (!next) {
    return getLivePlan(carIdx)
      ? { text: `PLAN: TO FLAG (${drivers[carIdx].tyre[0]})`, win: '', status: '' }
      : { text: 'PLAN: —', win: '', status: '' };
  }
  const status = getPlanStatus(next, carLaps[carIdx]);
  const label = pitCallTargets[carIdx] ? 'CALL' : 'PLAN';
  return {
    text: `${label}: BOX L${next.lap} → ${next.compound[0]}`,
    win: `(Win L${next.windowStart}–L${next.windowEnd})`,
    status,
  };
}

const PLAN_STATUS_LABEL: Record<string, string> = {
  ON_SCHEDULE: 'ON SCHEDULE',
  IN_WINDOW: 'IN WINDOW',
  OVERDUE: 'OVERDUE',
};

/** Creates the plan bar lazily and refreshes only what changed. */
function syncPlanBar(id: string, anchor: Element | null, carIdx: 0 | 1, isRace: boolean) {
  let bar = document.getElementById(id);
  if (!bar) {
    if (!anchor) return;
    bar = document.createElement('div');
    bar.id = id;
    bar.className = 'plan-bar';
    for (const tag of ['b', 'em', 'i', 'span']) bar.append(document.createElement(tag));
    anchor.after(bar);
  }
  bar.classList.toggle('hidden', !isRace);
  if (!isRace) return;
  const d = drivers[carIdx];
  const { text, win, status } = planText(carIdx, getLiveNextStop(carIdx));
  const phase = sceneCtrl.getPitInfo(carIdx).phase;
  const rejoin = d.dnf ? 'DNF' : phase !== 'NONE' ? 'IN PIT LANE' : rejoinText(d);
  const [planEl, winEl, statusEl, rejoinEl] = bar.children;
  if (planEl.textContent !== text) planEl.textContent = text;
  if (winEl.textContent !== win) winEl.textContent = win;
  const statusLabel = PLAN_STATUS_LABEL[status] ?? '';
  if (statusEl.textContent !== statusLabel) {
    statusEl.textContent = statusLabel;
    bar.dataset.status = status;
  }
  if (rejoinEl.textContent !== rejoin) rejoinEl.textContent = rejoin;
}

/** 1–2 tap Active Race Plan / Callout strip inside the SET tab. */
function syncSetPlanStrip(carIdx: 0 | 1, isRace: boolean) {
  const id = `d${carIdx}-set-plan`;
  let strip = document.getElementById(id) as HTMLButtonElement | null;
  if (!strip) {
    const pane = document.getElementById(`d${carIdx}-pane-set`);
    if (!pane) return;
    strip = document.createElement('button');
    strip.id = id;
    strip.type = 'button';
    strip.className = 'set-plan-bar hidden';
    strip.append(document.createElement('span'), document.createElement('b'));
    strip.addEventListener('click', (e) => {
      e.stopPropagation();
      if (activeCallout && activeCallout.carIdx === carIdx) {
        acceptCallout();
        return;
      }
      const next = getLiveNextStop(carIdx);
      if (!next) return;
      openPit(carIdx);
      if (cornerCards.matches) pitDraft[carIdx] = next.compound;
      else drivers[carIdx].pendingPitCompound = next.compound;
      syncUI();
    });
    pane.prepend(strip);
  }
  const d = drivers[carIdx];
  if (!isRace || d.dnf) {
    strip.classList.add('hidden');
    return;
  }
  const [labelEl, ctaEl] = strip.children;
  if (activeCallout && activeCallout.carIdx === carIdx) {
    const call = activeCallout.call;
    const text = `⚡ ${calloutTitle(call)} → ${call.compound[0]}`;
    const cta = 'PIT →';
    strip.classList.remove('hidden');
    if (strip.dataset.status !== 'CALLOUT') strip.dataset.status = 'CALLOUT';
    if (strip.dataset.kind !== call.kind) strip.dataset.kind = call.kind;
    if (labelEl.textContent !== text) labelEl.textContent = text;
    if (ctaEl.textContent !== cta) ctaEl.textContent = cta;
    return;
  }
  const next = getLiveNextStop(carIdx);
  if (!next) {
    strip.classList.add('hidden');
    return;
  }
  const status = getPlanStatus(next, carLaps[carIdx]);
  const text = `PLAN L${next.lap} → ${next.compound[0]}`;
  const cta = `${PLAN_STATUS_LABEL[status] || 'PIT'} →`;
  strip.classList.remove('hidden');
  if (strip.dataset.status !== status) strip.dataset.status = status;
  if (strip.dataset.kind) delete strip.dataset.kind;
  if (labelEl.textContent !== text) labelEl.textContent = text;
  if (ctaEl.textContent !== cta) ctaEl.textContent = cta;
}

const calloutKey = (carIdx: number, call: StrategyCallout) => `${carIdx}:${call.kind}:${call.compound}`;

function dismissCallout(muteLaps: number) {
  if (!activeCallout) return;
  const { carIdx, call } = activeCallout;
  calloutMutedUntil.set(calloutKey(carIdx, call), carLaps[carIdx] + muteLaps);
  activeCallout = null;
}

function pickCalloutFor(carIdx: 0 | 1, wx: WeatherSnapshot): StrategyCallout | null {
  const d = drivers[carIdx];
  const isSprint = weekend.getMeta().id === 'SPRINT';
  const toEntry = lapsToPitCall(sceneCtrl.getCarTrackT(carIdx));
  return pickStrategyCallout(d, drivers, {
    lap: carLaps[carIdx],
    totalLaps: ACTIVE_SESSION_LAPS,
    flag: rules.getFlag(),
    isSprint,
    weather: wx,
    mustUseSecondDry: !isSprint && !rules.checkMandatoryTyres(d.usedCompounds),
    nextStop: getLiveNextStop(carIdx),
    strategyError: raceEngineerEffects(getCareerState(), carIdx).strategyError,
    lastPitLap: lastStopLap,
    lapSec: activeCircuit.refLapSec,
    pitLossSec: getPitLossSec(activeRoundNumber, activeCircuit),
    lapsToPitEntry: toEntry,
    entryIsNextLap: toEntry > lapsToPitCall(SF_T),
  });
}

function updateActiveCallout(wx: WeatherSnapshot) {
  if (activeCallout) {
    const { carIdx, call, expiresLap } = activeCallout;
    const d = drivers[carIdx];
    if (d.dnf || d.inPit || d.pitRequested || carLaps[carIdx] > expiresLap) dismissCallout(4);
    else {
      const now = pickCalloutFor(carIdx, wx);
      if (now?.kind === call.kind && now.compound === call.compound) activeCallout.call = now;
      // The pit lane widens the gap to a covered rival at once, so that call stands for its lap.
      else if (call.kind !== 'COVER_RIVAL' || rules.getFlag() !== 'GREEN' || now?.kind === 'RAIN_CROSSOVER') dismissCallout(2);
    }
  }
  if (activeCallout) return;
  const first: 0 | 1 = viewedCarIdx === 1 ? 1 : 0;
  for (const carIdx of [first, (1 - first) as 0 | 1]) {
    if (pitCallTargets[carIdx]) continue;
    const call = pickCalloutFor(carIdx, wx);
    if (!call || (calloutMutedUntil.get(calloutKey(carIdx, call)) ?? 0) >= carLaps[carIdx]) continue;
    activeCallout = { carIdx, call, expiresLap: carLaps[carIdx] + (call.kind === 'COVER_RIVAL' ? 0 : 2) };
    if (!gameMenu?.isVisible()) f1Audio.playFlagAlert('CALLOUT');
    return;
  }
}

function calloutTitle(call: StrategyCallout): string {
  if (call.kind === 'UNDERCUT') return `Undercut ${call.rivalCode}`;
  if (call.kind === 'COVER_RIVAL') return `${call.rivalCode} baru pit`;
  if (call.kind === 'FREE_STOP') return `Pit murah saat ${rules.getFlag()}`;
  return call.compound === 'INTER' || call.compound === 'WET' ? 'Hujan' : 'Trek mengering';
}

const TYRE_NAME_ID: Record<TyreCompound, string> = { SOFT: 'soft', MEDIUM: 'medium', HARD: 'hard', INTER: 'inter', WET: 'basah' };

/** 1 tap: load the called compound and lap into the PIT panel. Boxing stays the player's decision. */
function acceptCallout() {
  if (!activeCallout) return;
  const { carIdx, call } = activeCallout;
  const lap = Math.max(call.targetLap, carLaps[carIdx]);
  pitCallTargets[carIdx] = { lap, windowStart: lap, windowEnd: lap + 2, compound: call.compound };
  drivers[carIdx].pendingPitCompound = call.compound;
  dismissCallout(6);
  openPit(carIdx);
  if (cornerCards.matches) pitDraft[carIdx] = call.compound;
  showToast(`${drivers[carIdx].code}: target pit lap ${lap}, ban ${TYRE_NAME_ID[call.compound]}`, 'info', 2000);
  syncUI();
}

function syncStrategyCallout(wx: WeatherSnapshot, isRace: boolean) {
  let pill = document.getElementById('strat-callout') as HTMLButtonElement | null;
  if (!pill) {
    pill = document.createElement('button');
    pill.id = 'strat-callout';
    pill.type = 'button';
    pill.className = 'hidden';
    pill.append(document.createElement('b'), document.createElement('span'));
    pill.addEventListener('click', (e) => {
      e.stopPropagation();
      acceptCallout();
    });
    document.querySelector('.race-stage')?.append(pill);
  }
  if (!isRace || autoManagePlayer) activeCallout = null;
  else if (performance.now() >= nextCalloutCheckMs) {
    nextCalloutCheckMs = performance.now() + 500;
    updateActiveCallout(wx);
  }
  pill.classList.toggle('hidden', !activeCallout);
  if (!activeCallout) return;
  const { carIdx, call } = activeCallout;
  const title = `${drivers[carIdx].code} · ${calloutTitle(call)}`;
  const action = `Ganti ban ${TYRE_NAME_ID[call.compound]} ${call.lapsAway > 0 ? `di lap ${call.targetLap}` : 'lap ini'}`;
  pill.dataset.kind = call.kind;
  if (pill.children[0].textContent !== title) pill.children[0].textContent = title;
  if (pill.children[1].textContent !== action) pill.children[1].textContent = action;
  const label = `${title}. ${action}. Ketuk untuk mengisi menu PIT`;
  if (pill.ariaLabel !== label) pill.ariaLabel = label;
}

let strategyPlannerOpen = false;
let strategyPlannerMode: StrategyPlannerMode = 'PRE_RACE';
let strategyPlannerCarIdx: 0 | 1 = 0;
let strategyPlannerSessionId: 'RACE' | 'SPRINT' = 'RACE';
let strategyPlannerTotalLaps = 57;
let strategyPlannerWeather: LapWeatherPoint[] = [];
let strategyPlannerPresets: [StrategyPresetOption[], StrategyPresetOption[]] = [[], []];
/** Last hand-made plan per car, so trying a template never throws it away. */
const strategyManualDrafts: [StrategyStintDraft[] | null, StrategyStintDraft[] | null] = [null, null];
let strategyPlannerDrafts: [StrategyStintDraft[], StrategyStintDraft[]] = [[], []];
let strategyPlannerPresetMeta: [
  { id: ActiveRaceStrategyPlan['presetId']; label: string },
  { id: ActiveRaceStrategyPlan['presetId']; label: string },
] = [
  { id: 'CUSTOM', label: 'Manual' },
  { id: 'CUSTOM', label: 'Manual' },
];
let strategyPlannerEvalPlans: [ActiveRaceStrategyPlan | null, ActiveRaceStrategyPlan | null] = [null, null];
let strategySetPickerStint: number | null = null;
let strategyLockedSessionKey: string | null = null;
let strategyDragPitIdx: number | null = null;
let strategyListenersBound = false;

const STRAT_SVG_W = 640;
const STRAT_PAD_L = 42;
const STRAT_PAD_R = 20;
const STRAT_RIBBON_Y = 12;
const STRAT_RIBBON_H = 16;
const STRAT_PLOT_T = 46;
const STRAT_PLOT_B = 206;
const STRAT_PLOT_W = STRAT_SVG_W - STRAT_PAD_L - STRAT_PAD_R;
const STRAT_PLOT_H = STRAT_PLOT_B - STRAT_PLOT_T;

function currentStrategySessionKey(): string {
  const m = weekend.getMeta();
  return `${getCareerState().seasonYear}:R${activeRoundNumber}:${m.id}:${activeCircuit.id}`;
}

function playerRaceEngineer(carIdx: 0 | 1) {
  const { car1EngineerId, car2EngineerId } = getCareerState().raceEngineers;
  return getRaceEngineerById(carIdx === 0 ? car1EngineerId : car2EngineerId);
}

/** Who drew up the templates and how far to trust them. */
function strategyEngineerHtml(carIdx: 0 | 1): string {
  const eng = playerRaceEngineer(carIdx);
  if (!eng) return '<div class="strat-eng weak"><b>No race engineer</b><span>Templates are rough guesses</span></div>';
  const name = resolveDisplayName(eng.fullName, eng.parodyFullName, getCareerState().customNameOverrides, nameOverrideKey('race_engineer', eng.id))
    .replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const rating = Math.round(eng.ratings.strategyCalls);
  const [cls, note] = rating >= 90 ? ['sharp', 'Sharp pit calls'] : rating >= 78 ? ['', 'Solid pit calls'] : ['weak', 'Pit laps may be off'];
  return `<div class="strat-eng ${cls}"><b>${name}</b><span>STRATEGY ${rating} · ${note}</span></div>`;
}

function buildStrategyContext(carIdx: 0 | 1): StrategyPlannerContext {
  const isSprint = strategyPlannerSessionId === 'SPRINT';
  const d = drivers[carIdx];
  const prog = d?.dbId ? getCareerState().driverProgression[d.dbId] : undefined;
  const inv = getDriverInventory(tyreAllocation, carIdx) ?? null;
  return {
    carIdx,
    sessionId: strategyPlannerSessionId,
    isSprint,
    totalLaps: strategyPlannerTotalLaps,
    trackLengthM: activeCircuit.lengthM,
    refLapSec: activeCircuit.refLapSec,
    pitLossSec: getPitLossSec(activeRoundNumber, activeCircuit),
    engineerRating: playerRaceEngineer(carIdx)?.ratings.strategyCalls ?? 50,
    driverSeed: `${d?.code ?? carIdx}:${activeCircuit.id}:${getCareerState().seasonYear}`,
    aggression: d?.personality.aggression,
    climateKey: activeCircuit.climateKey,
    smoothness: prog?.smoothness ?? 80,
    tyrePreservation: gameMenu?.getCarPerformanceProfile(carIdx)?.tyrePreservation ?? 1.0,
    inventory: inv,
    weatherByLap: strategyPlannerWeather,
  };
}

function draftsFromPlan(plan: ActiveRaceStrategyPlan): StrategyStintDraft[] {
  return plan.stints.map((s) => ({
    startLap: s.startLap,
    endLap: s.endLap,
    compound: s.compound,
    setId: s.setId,
    startLifePct: s.startLifePct,
    fresh: s.fresh,
    pace: s.pace,
  }));
}

function reevaluateStrategyCar(carIdx: 0 | 1) {
  const ctx = buildStrategyContext(carIdx);
  const baseTime = strategyPlannerPresets[carIdx][0]?.plan.totalRaceTimeSec;
  const meta = strategyPlannerPresetMeta[carIdx];
  strategyPlannerEvalPlans[carIdx] = evaluateStrategyPlan(
    ctx,
    strategyPlannerDrafts[carIdx],
    meta.id,
    meta.label,
    baseTime,
  );
  // Sync bound setIds back into draft so UI reflects auto-assigned real sets.
  if (strategyPlannerEvalPlans[carIdx]) {
    strategyPlannerDrafts[carIdx] = draftsFromPlan(strategyPlannerEvalPlans[carIdx]!);
    if (meta.id === 'CUSTOM') strategyManualDrafts[carIdx] = strategyPlannerDrafts[carIdx];
  }
}

function strategyLapToX(lap: number, totalLaps: number): number {
  const denom = Math.max(1, totalLaps - 1);
  return STRAT_PAD_L + ((lap - 1) / denom) * STRAT_PLOT_W;
}

function strategyLifeToY(lifePct: number): number {
  const clamped = Math.max(0, Math.min(100, lifePct));
  return STRAT_PLOT_T + ((100 - clamped) / 100) * STRAT_PLOT_H;
}

function strategyClientXToLap(clientX: number, svgEl: SVGSVGElement): number {
  const rect = svgEl.getBoundingClientRect();
  if (rect.width <= 0) return 1;
  const svgX = ((clientX - rect.left) / rect.width) * STRAT_SVG_W;
  const frac = Math.max(0, Math.min(1, (svgX - STRAT_PAD_L) / STRAT_PLOT_W));
  return Math.round(1 + frac * Math.max(1, strategyPlannerTotalLaps - 1));
}

function wxColorAtPoint(pt: LapWeatherPoint): string {
  if (pt.waterDepthMm >= 2.3) return '#0284c7';
  if (pt.waterDepthMm >= 0.55) return '#0ea5e9';
  if (pt.condition === 'HEAVY_RAIN') return '#1d4ed8';
  if (pt.condition === 'LIGHT_RAIN') return '#0ea5e9';
  if (pt.condition === 'CLOUDY') return '#64748b';
  return '#f59e0b';
}

function renderStrategySvg(plan: ActiveRaceStrategyPlan) {
  const svg = document.getElementById('strat-svg') as SVGSVGElement | null;
  if (!svg) return;
  const total = plan.totalLaps;
  const wx = strategyPlannerWeather;
  const crossovers = detectWeatherCrossovers(wx);

  // Weather ribbon gradient stops
  const gradStops: string[] = [];
  const step = Math.max(1, Math.floor(wx.length / 18));
  for (let i = 0; i < wx.length; i += step) {
    const pct = wx.length <= 1 ? 0 : (i / (wx.length - 1)) * 100;
    gradStops.push(`<stop offset="${pct.toFixed(1)}%" stop-color="${wxColorAtPoint(wx[i])}"/>`);
  }
  if (wx.length > 0) {
    gradStops.push(`<stop offset="100%" stop-color="${wxColorAtPoint(wx[wx.length - 1])}"/>`);
  }

  // Horizontal grid lines & Y axis labels
  const gridLevels = [100, 75, 50, TYRE_CLIFF_PCT, 0];
  let gridSvg = '';
  for (const lv of gridLevels) {
    const y = strategyLifeToY(lv);
    const isCliff = lv === TYRE_CLIFF_PCT;
    gridSvg += `<line x1="${STRAT_PAD_L}" y1="${y.toFixed(1)}" x2="${STRAT_SVG_W - STRAT_PAD_R}" y2="${y.toFixed(1)}" stroke="${isCliff ? 'rgba(239,68,68,0.82)' : 'rgba(148,163,184,0.14)'}" stroke-width="${isCliff ? 1.5 : 1}"${isCliff ? ' stroke-dasharray="6 4"' : ''}/>`;
    gridSvg += `<text x="${STRAT_PAD_L - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="9.5" font-weight="800" fill="${isCliff ? '#f87171' : '#64748b'}">${lv}%</text>`;
  }
  const cliffY = strategyLifeToY(TYRE_CLIFF_PCT);
  gridSvg += `<rect x="${STRAT_PAD_L}" y="${cliffY.toFixed(1)}" width="${STRAT_PLOT_W}" height="${(STRAT_PLOT_B - cliffY).toFixed(1)}" fill="rgba(239,68,68,0.06)"/>`;
  gridSvg += `<text x="${STRAT_PAD_L + 5}" y="${(cliffY + 11).toFixed(1)}" text-anchor="start" font-size="8.5" font-weight="900" fill="#f87171" letter-spacing="0.06em" opacity="0.9">TYRE CLIFF 30%</text>`;

  // X-axis lap ticks
  const tickEvery = total <= 22 ? 4 : total <= 45 ? 8 : 10;
  let xTicks = '';
  const tickSet = new Set<number>([1, total]);
  for (let l = tickEvery; l < total; l += tickEvery) tickSet.add(l);
  for (const l of Array.from(tickSet).sort((a, b) => a - b)) {
    const x = strategyLapToX(l, total);
    xTicks += `<line x1="${x.toFixed(1)}" y1="${STRAT_PLOT_B}" x2="${x.toFixed(1)}" y2="${STRAT_PLOT_B + 4}" stroke="rgba(148,163,184,0.35)" stroke-width="1"/>`;
    xTicks += `<text x="${x.toFixed(1)}" y="${STRAT_PLOT_B + 15}" text-anchor="middle" font-size="9" font-weight="700" fill="#94a3b8">L${l}</text>`;
  }

  // Crossover vertical markers
  let crossSvg = '';
  for (const m of crossovers.slice(0, 4)) {
    const x = strategyLapToX(m.lap, total);
    const col = m.to === 'WET' ? '#38bdf8' : m.to === 'INTER' ? '#22c55e' : '#f59e0b';
    crossSvg += `<line x1="${x.toFixed(1)}" y1="${STRAT_RIBBON_Y + STRAT_RIBBON_H}" x2="${x.toFixed(1)}" y2="${STRAT_PLOT_B}" stroke="${col}" stroke-width="1.2" stroke-dasharray="3 3" opacity="0.75"/>`;
    crossSvg += `<rect x="${(x - 19).toFixed(1)}" y="${(STRAT_RIBBON_Y + 2).toFixed(1)}" width="38" height="12" rx="4" fill="#0f172a" stroke="${col}" stroke-width="1"/>`;
    crossSvg += `<text x="${x.toFixed(1)}" y="${(STRAT_RIBBON_Y + 11).toFixed(1)}" text-anchor="middle" font-size="7.5" font-weight="900" fill="${col}">${m.label}</text>`;
  }

  // Pit window pill brackets
  let winSvg = '';
  for (let sIdx = 0; sIdx < plan.stints.length - 1; sIdx++) {
    const st = plan.stints[sIdx];
    const wx1 = strategyLapToX(st.pitWindow[0], total);
    const wx2 = strategyLapToX(st.pitWindow[1], total);
    winSvg += `<rect x="${wx1.toFixed(1)}" y="${STRAT_PLOT_T}" width="${Math.max(4, wx2 - wx1).toFixed(1)}" height="${STRAT_PLOT_H}" fill="rgba(56,189,248,0.08)" stroke="rgba(56,189,248,0.28)" stroke-width="1" stroke-dasharray="2 2"/>`;
  }

  // Degradation curve paths per stint
  let curvesSvg = '';
  for (let sIdx = 0; sIdx < plan.stints.length; sIdx++) {
    const st = plan.stints[sIdx];
    const pts = plan.curve.filter((c) => c.stintIndex === sIdx);
    if (pts.length === 0) continue;
    const color = STRAT_CMPD_COLOR[st.compound];
    const startX = strategyLapToX(st.startLap, total);
    const startY = strategyLifeToY(st.startLifePct);
    let d = `M ${startX.toFixed(1)} ${startY.toFixed(1)}`;
    for (const p of pts) {
      d += ` L ${strategyLapToX(p.lap, total).toFixed(1)} ${strategyLifeToY(p.lifePct).toFixed(1)}`;
    }
    const endPt = pts[pts.length - 1];
    const endX = strategyLapToX(endPt.lap, total);
    const endY = strategyLifeToY(endPt.lifePct);
    // Subtle area fill under stint curve
    const areaD = `${d} L ${endX.toFixed(1)} ${STRAT_PLOT_B} L ${startX.toFixed(1)} ${STRAT_PLOT_B} Z`;
    curvesSvg += `<path d="${areaD}" fill="${color}" opacity="0.09"/>`;
    curvesSvg += `<path d="${d}" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
    // Start point marker
    curvesSvg += `<circle cx="${startX.toFixed(1)}" cy="${startY.toFixed(1)}" r="3.2" fill="#0f172a" stroke="${color}" stroke-width="1.8"/>`;
    // End of stint % badge
    const badgeCol = endPt.lifePct < TYRE_CLIFF_PCT ? '#fca5a5' : color;
    const labelX = Math.max(STRAT_PAD_L + 18, Math.min(STRAT_SVG_W - STRAT_PAD_R - 18, endX - (sIdx < plan.stints.length - 1 ? 16 : 12)));
    const labelY = Math.max(STRAT_PLOT_T + 14, endY - 12);
    curvesSvg += `<rect x="${(labelX - 18).toFixed(1)}" y="${(labelY - 9).toFixed(1)}" width="36" height="14" rx="4" fill="#0b1220" stroke="${badgeCol}" stroke-width="1"/>`;
    curvesSvg += `<text x="${labelX.toFixed(1)}" y="${(labelY + 1).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="900" fill="${badgeCol}">${Math.round(endPt.lifePct)}%</text>`;
    // Stint compound label along top of plot
    const midX = (startX + endX) * 0.5;
    curvesSvg += `<text x="${midX.toFixed(1)}" y="${(STRAT_PLOT_T - 5).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="900" fill="${color}">S${sIdx + 1} · ${st.compound[0]} (${formatPaceShort(st.pace)})</text>`;
  }

  // Draggable pit handles
  const otherIdx: 0 | 1 = strategyPlannerCarIdx === 0 ? 1 : 0;
  const dsCheck = detectDoubleStack(
    strategyPlannerEvalPlans[0],
    strategyPlannerEvalPlans[1],
  );
  const conflictLaps = new Set<number>();
  if (dsCheck.hasConflict) {
    for (const c of dsCheck.conflicts) {
      conflictLaps.add(strategyPlannerCarIdx === 0 ? c.car1Lap : c.car2Lap);
    }
  }

  let handlesSvg = '';
  for (let pIdx = 0; pIdx < plan.pitLaps.length; pIdx++) {
    const pitLap = plan.pitLaps[pIdx];
    const x = strategyLapToX(pitLap, total);
    const isConflict = conflictLaps.has(pitLap);
    const isDragging = strategyDragPitIdx === pIdx;
    const hCol = isConflict ? '#f59e0b' : '#38bdf8';
    const nextCmpd = plan.stints[pIdx + 1]?.compound ?? 'MEDIUM';
    handlesSvg += `<g class="strat-pit-handle${isDragging ? ' dragging' : ''}" data-pit-idx="${pIdx}" role="slider" aria-label="Pit stop ${pIdx + 1} lap" aria-valuenow="${pitLap}" aria-valuemin="2" aria-valuemax="${total - 1}">`;
    // Wide invisible touch target for mobile fingers
    handlesSvg += `<rect x="${(x - 18).toFixed(1)}" y="${STRAT_PLOT_T}" width="36" height="${STRAT_PLOT_B + 32 - STRAT_PLOT_T}" fill="transparent"/>`;
    handlesSvg += `<line x1="${x.toFixed(1)}" y1="${STRAT_PLOT_T}" x2="${x.toFixed(1)}" y2="${STRAT_PLOT_B}" stroke="${hCol}" stroke-width="2" stroke-dasharray="4 3"/>`;
    handlesSvg += `<rect class="strat-handle-pill" x="${(x - 22).toFixed(1)}" y="${(STRAT_PLOT_B + 19).toFixed(1)}" width="44" height="20" rx="10" fill="${isConflict ? '#78350f' : '#0c4a6e'}" stroke="${hCol}" stroke-width="1.5"/>`;
    handlesSvg += `<text x="${x.toFixed(1)}" y="${(STRAT_PLOT_B + 32).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="900" fill="#f8fafc">⇄ L${pitLap}</text>`;
    // Small compound dot at pit exit
    handlesSvg += `<circle cx="${x.toFixed(1)}" cy="${(STRAT_PLOT_T + 10).toFixed(1)}" r="7" fill="#0f172a" stroke="${STRAT_CMPD_COLOR[nextCmpd]}" stroke-width="1.8"/>`;
    handlesSvg += `<text x="${x.toFixed(1)}" y="${(STRAT_PLOT_T + 13).toFixed(1)}" text-anchor="middle" font-size="8" font-weight="900" fill="${STRAT_CMPD_COLOR[nextCmpd]}">${nextCmpd[0]}</text>`;
    handlesSvg += `</g>`;
  }

  // Reference tick for teammate pit laps (subtle dashed dot)
  const matePlan = strategyPlannerEvalPlans[otherIdx];
  let mateSvg = '';
  if (matePlan) {
    for (const ml of matePlan.pitLaps) {
      const mx = strategyLapToX(ml, total);
      mateSvg += `<polygon points="${mx.toFixed(1)},${STRAT_RIBBON_Y + STRAT_RIBBON_H + 1} ${(mx - 4).toFixed(1)},${STRAT_RIBBON_Y + STRAT_RIBBON_H + 7} ${(mx + 4).toFixed(1)},${STRAT_RIBBON_Y + STRAT_RIBBON_H + 7}" fill="#94a3b8" opacity="0.75"/>`;
    }
  }

  const maxRain = wx.reduce((m, p) => Math.max(m, p.rainPct), 0);
  const wxLegend = `<text x="${STRAT_PAD_L - 6}" y="${(STRAT_RIBBON_Y + 11.5).toFixed(1)}" text-anchor="end" font-size="8.5" font-weight="900" fill="#94a3b8">WX</text>
    <rect x="${STRAT_PAD_L}" y="${STRAT_RIBBON_Y}" width="${STRAT_PLOT_W}" height="${STRAT_RIBBON_H}" rx="4" fill="url(#strat-wx-grad)" opacity="0.88"/>
    <text x="${STRAT_PAD_L + 6}" y="${(STRAT_RIBBON_Y + 11.5).toFixed(1)}" font-size="8" font-weight="900" fill="#0f172a">RAIN PEAK ${Math.round(maxRain)}%</text>`;

  svg.innerHTML = `<defs><linearGradient id="strat-wx-grad" x1="0%" y1="0%" x2="100%" y2="0%">${gradStops.join('')}</linearGradient></defs>
    ${wxLegend}
    ${mateSvg}
    ${crossSvg}
    ${gridSvg}
    ${winSvg}
    ${curvesSvg}
    ${xTicks}
    ${handlesSvg}`;
}

const PICKER_COMPOUNDS: readonly TyreCompound[] = ['SOFT', 'MEDIUM', 'HARD', 'INTER', 'WET'];

/** Always-visible stock: sets per compound that no stint of this plan uses yet. */
function renderStrategyStock(carIdx: 0 | 1) {
  const dock = document.getElementById('strat-stint-dock');
  if (!dock) return;
  let bar = document.getElementById('strat-stock');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'strat-stock';
    dock.before(bar);
  }
  const drafts = strategyPlannerDrafts[carIdx];
  const opts = getSelectableSetsForStint(getDriverInventory(tyreAllocation, carIdx), drafts, -1);
  bar.innerHTML = `<b>SISA BAN</b>${PICKER_COMPOUNDS.map((c) => {
    const sets = opts.filter((o) => o.set.compound === c);
    const left = sets.filter((o) => o.available).length;
    return `<span class="${left ? '' : 'none'}" title="${left} dari ${sets.length} set ${TYRE_NAME_ID[c]} belum dipakai di rencana ini"><i class="strat-dot c-${c[0]}">${c[0]}</i>${left}<small>/${sets.length}</small></span>`;
  }).join('')}`;
}

function renderStrategySetPopover(carIdx: 0 | 1) {
  const pop = document.getElementById('strat-set-popover');
  if (!pop) return;
  if (strategySetPickerStint === null) {
    pop.classList.add('hidden');
    return;
  }
  const sIdx = strategySetPickerStint;
  const inv = getDriverInventory(tyreAllocation, carIdx);
  const drafts = strategyPlannerDrafts[carIdx];
  const curDraft = drafts[sIdx];
  if (!curDraft) {
    pop.classList.add('hidden');
    return;
  }
  const opts = getSelectableSetsForStint(inv, drafts, sIdx);
  const columns = PICKER_COMPOUNDS.map((c) => {
    const sets = opts.filter((o) => o.set.compound === c);
    const free = sets.filter((o) => o.available);
    const mine = curDraft.compound === c;
    const best = free[0]?.set.id;
    const chips = sets.map((o) => {
      const state = o.inUseByStint !== null ? `Tukar stint ${o.inUseByStint + 1}` : o.set.id === curDraft.setId ? 'Dipilih' : o.set.fresh ? 'Baru' : 'Bekas';
      return `<button class="strat-set-opt${o.set.id === curDraft.setId ? ' selected' : ''}${o.available ? '' : ' in-use'}" type="button" data-pick-set="${o.set.id}" data-pick-stint="${sIdx}"><b>${Math.round(o.set.lifePct)}%</b><small>${state}</small></button>`;
    }).join('');
    return `<div class="strat-pop-col">
      <button class="strat-pop-cmpd c-${c[0]}${mine ? ' selected' : ''}" type="button" ${best && !mine ? `data-pick-set="${best}" data-pick-stint="${sIdx}"` : 'disabled'}>
        <i class="strat-dot c-${c[0]}">${c[0]}</i><span>${TYRE_NAME_ID[c]}</span><small>sisa ${free.filter((o) => o.set.id !== curDraft.setId).length}</small>
      </button>${chips || '<em>habis</em>'}
    </div>`;
  }).join('');

  pop.innerHTML = `<div class="strat-pop-head"><span>PILIH BAN · STINT ${sIdx + 1} (LAP ${curDraft.startLap}–${curDraft.endLap})</span><button class="strat-pop-close" type="button" id="strat-pop-close" aria-label="Tutup pilihan ban">✕</button></div>
    <div class="strat-pop-grid">${columns}</div>`;
  pop.classList.remove('hidden');

  pop.querySelector('#strat-pop-close')?.addEventListener('click', () => {
    strategySetPickerStint = null;
    renderStrategyPlanner();
  });
  pop.querySelectorAll<HTMLButtonElement>('[data-pick-set]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const setId = btn.dataset.pickSet;
      const stIdx = Number(btn.dataset.pickStint ?? '0');
      if (!setId) return;
      const invNow = getDriverInventory(tyreAllocation, carIdx);
      const now = strategyPlannerDrafts[carIdx];
      const other = now.findIndex((s, i) => i !== stIdx && s.setId === setId);
      if (other >= 0) {
        // The set belongs to another stint: the two stints trade tyres.
        const next = now.map((s) => ({ ...s }));
        for (const [to, from] of [[stIdx, other], [other, stIdx]]) {
          const { compound, startLifePct, fresh, setId: id } = now[from];
          Object.assign(next[to], { compound, startLifePct, fresh, setId: id });
        }
        strategyPlannerDrafts[carIdx] = next;
      } else strategyPlannerDrafts[carIdx] = selectStintSet(now, stIdx, setId, invNow);
      strategyPlannerPresetMeta[carIdx] = { id: 'CUSTOM', label: 'Manual' };
      strategySetPickerStint = null;
      reevaluateStrategyCar(carIdx);
      renderStrategyPlanner();
    });
  });
}

function renderStrategyPlanner() {
  const modal = document.getElementById('strategy-planner-modal');
  if (!modal || !strategyPlannerOpen) return;

  const carIdx = strategyPlannerCarIdx;
  const plan0 = strategyPlannerEvalPlans[0];
  const plan1 = strategyPlannerEvalPlans[1];
  const plan = strategyPlannerEvalPlans[carIdx];
  if (!plan) return;

  const isSprint = strategyPlannerSessionId === 'SPRINT';
  const titleEl = document.getElementById('strat-title');
  if (titleEl) {
    titleEl.textContent = isSprint ? 'SPRINT STRATEGY' : 'RACE STRATEGY';
  }
  const metaEl = document.getElementById('strat-meta');
  if (metaEl) {
    const pitLoss = getPitLossSec(activeRoundNumber, activeCircuit).toFixed(1);
    metaEl.textContent = `${activeCircuit.shortLabel} · ${strategyPlannerTotalLaps}L · PIT ${pitLoss}s`;
  }
  const wxPill = document.getElementById('strat-wx-pill');
  if (wxPill) {
    const firstWx = strategyPlannerWeather[0];
    const maxRain = strategyPlannerWeather.reduce((m, p) => Math.max(m, p.rainPct), 0);
    const isWet = (firstWx?.waterDepthMm ?? 0) >= 0.55 || maxRain > 35;
    wxPill.classList.toggle('wet', isWet);
    wxPill.textContent = isWet
      ? `RAIN ${Math.round(maxRain)}% · ${Math.round(firstWx?.trackTempC ?? 25)}°C`
      : `DRY · ${Math.round(firstWx?.trackTempC ?? 30)}°C`;
  }

  // Car switcher buttons
  for (const idx of [0, 1] as const) {
    const btn = document.getElementById(`strat-car-${idx}`);
    const drv = drivers[idx];
    const p = idx === 0 ? plan0 : plan1;
    if (btn) {
      btn.textContent = `Car #${idx + 1} · ${drv?.code ?? `D${idx + 1}`}`;
      btn.classList.toggle('active', carIdx === idx);
      btn.classList.toggle('invalid', Boolean(p && !p.validation.valid));
    }
  }

  // Status badges: FIA 2-compound rule, Double-Stack warning, stock errors
  const statusBar = document.getElementById('strat-status-bar');
  const ds = detectDoubleStack(plan0, plan1);
  if (statusBar) {
    const badges: string[] = [];
    if (isSprint) {
      badges.push('<span class="strat-badge ok">✓ SPRINT (NO 2-CMPD)</span>');
    } else if (!plan.validation.requiresTwoDryCompounds) {
      badges.push('<span class="strat-badge ok">✓ WET RULE EXEMPT</span>');
    } else if (plan.validation.dryCompoundRuleSatisfied) {
      badges.push(`<span class="strat-badge ok">✓ 2 Compounds (${plan.validation.distinctDryCompounds.map((c) => c[0]).join('/')})</span>`);
    } else {
      badges.push('<span class="strat-badge err">✕ NEED 2 DRY CMPD</span>');
    }
    if (ds.hasConflict) {
      badges.push(`<button class="strat-badge warn" id="strat-ds-fix" type="button" title="Tap to stagger pit lap">⚠ ${ds.conflicts[0].label}</button>`);
    }
    if (plan.validation.duplicateSetIds.length > 0) {
      badges.push(`<span class="strat-badge err">✕ DUP SET ${plan.validation.duplicateSetIds[0]}</span>`);
    } else if (plan.validation.missingSetStints.length > 0) {
      badges.push('<span class="strat-badge err">✕ OUT OF STOCK</span>');
    }
    if (plan.validation.belowCliffStints.length > 0) {
      badges.push(`<span class="strat-badge warn" style="cursor:default">⚠ CLIFF S${plan.validation.belowCliffStints.map((i) => i + 1).join(',')}</span>`);
    }
    statusBar.innerHTML = badges.join('');
    document.getElementById('strat-ds-fix')?.addEventListener('click', () => {
      if (!ds.hasConflict || plan.pitLaps.length === 0) return;
      const c = ds.conflicts[0];
      const myLap = carIdx === 0 ? c.car1Lap : c.car2Lap;
      const pitIdx = plan.pitLaps.indexOf(myLap);
      if (pitIdx < 0) return;
      const shift = myLap + 2 < strategyPlannerTotalLaps - 2 ? 2 : -2;
      strategyPlannerDrafts[carIdx] = movePitLap(
        strategyPlannerDrafts[carIdx],
        pitIdx,
        myLap + shift,
        strategyPlannerTotalLaps,
      );
      strategyPlannerPresetMeta[carIdx] = { id: 'CUSTOM', label: 'Manual' };
      reevaluateStrategyCar(carIdx);
      showToast(`PIT STAGGERED TO L${strategyPlannerEvalPlans[carIdx]?.pitLaps[pitIdx] ?? myLap + shift}`, 'info', 1800);
      renderStrategyPlanner();
    });
  }

  // SVG chart
  renderStrategySvg(plan);

  // Stint Dock (with compound badge, Fresh/Scrubbed tag, Pace pills, and -1L/+1L pit steppers)
  const dock = document.getElementById('strat-stint-dock');
  if (dock) {
    const parts: string[] = [];
    for (let i = 0; i < plan.stints.length; i++) {
      const st = plan.stints[i];
      const isCliff = st.endLifePct < TYRE_CLIFF_PCT;
      parts.push(`<div class="strat-stint-card${isCliff ? ' cliff' : ''}">
        <button class="strat-stint-top${strategySetPickerStint === i ? ' open' : ''}" type="button" data-open-set="${i}" aria-label="Ganti ban stint ${i + 1}, sekarang ${TYRE_NAME_ID[st.compound]}">
          <span class="strat-cmpd-btn c-${st.compound[0]}">${st.compound[0]}</span>
          <span class="strat-stint-info">
            <strong>L${st.startLap}–${st.endLap}</strong>
            <small class="${isCliff ? 'cliff' : ''}">→${Math.round(st.endLifePct)}%</small>
          </span>
          <em>Ganti ▾</em>
        </button>
        <div class="strat-pace-row">
          ${(['PUSH', 'BALANCED', 'CONSERVE'] as StrategyPacePlan[])
            .map(
              (p) =>
                `<button class="strat-pace-pill p-${p}${st.pace === p ? ' active' : ''}" type="button" data-set-pace="${i}:${p}">${formatPaceShort(p)}</button>`,
            )
            .join('')}
        </div>
      </div>`);
      if (i < plan.stints.length - 1) {
        const pitLap = st.endLap;
        parts.push(`<div class="strat-pit-step">
          <span class="strat-pit-step-lbl">BOX L${pitLap}</span>
          <div class="strat-pit-step-btns">
            <button class="strat-step-btn" type="button" data-pit-delta="${i}:-1">−1L</button>
            <button class="strat-step-btn" type="button" data-pit-delta="${i}:1">+1L</button>
          </div>
        </div>`);
      }
    }
    dock.innerHTML = parts.join('');
    dock.querySelectorAll<HTMLButtonElement>('[data-open-set]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.openSet ?? '0');
        strategySetPickerStint = strategySetPickerStint === idx ? null : idx;
        renderStrategyPlanner();
      });
    });
    dock.querySelectorAll<HTMLButtonElement>('[data-set-pace]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [idxRaw, paceRaw] = (btn.dataset.setPace ?? '0:BALANCED').split(':');
        const idx = Number(idxRaw);
        const pace = paceRaw as StrategyPacePlan;
        const next = strategyPlannerDrafts[carIdx].map((d) => ({ ...d }));
        if (next[idx]) next[idx].pace = pace;
        strategyPlannerDrafts[carIdx] = next;
        strategyPlannerPresetMeta[carIdx] = { id: 'CUSTOM', label: 'Manual' };
        reevaluateStrategyCar(carIdx);
        renderStrategyPlanner();
      });
    });
    dock.querySelectorAll<HTMLButtonElement>('[data-pit-delta]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [idxRaw, deltaRaw] = (btn.dataset.pitDelta ?? '0:0').split(':');
        const idx = Number(idxRaw);
        const delta = Number(deltaRaw);
        const curPit = plan.pitLaps[idx] ?? 10;
        strategyPlannerDrafts[carIdx] = movePitLap(
          strategyPlannerDrafts[carIdx],
          idx,
          curPit + delta,
          strategyPlannerTotalLaps,
        );
        strategyPlannerPresetMeta[carIdx] = { id: 'CUSTOM', label: 'Manual' };
        reevaluateStrategyCar(carIdx);
        renderStrategyPlanner();
      });
    });
  }

  // Preset cards
  const presetsEl = document.getElementById('strat-presets');
  const presets = strategyPlannerPresets[carIdx];
  const baseTime = presets[0]?.plan.totalRaceTimeSec ?? plan.totalRaceTimeSec;
  if (presetsEl) {
    const manualActive = strategyPlannerPresetMeta[carIdx].id === 'CUSTOM';
    const manualDrafts = strategyManualDrafts[carIdx];
    const manualTag = manualDrafts
      ? `${manualDrafts.map((s) => s.compound[0]).join('→')} · ${manualDrafts.length > 1 ? `Box L${manualDrafts.slice(0, -1).map((s) => s.endLap).join(', L')}` : 'No stop'}`
      : 'Atur pit, ban, dan pace sendiri';
    const manualDelta = manualActive ? plan.totalRaceTimeSec - baseTime : null;
    const manualCard = `<button class="strat-preset-card manual${manualActive ? ' active' : ''}" type="button" id="strat-manual">
          <span class="strat-preset-left"><strong>✎ Manual</strong><small>${manualTag}</small></span>
          <span class="strat-preset-right">${manualDelta === null
            ? '<span class="strat-preset-time">EDIT</span>'
            : `<span class="strat-preset-time">${formatRaceTimeSec(plan.totalRaceTimeSec)}</span><span class="strat-preset-delta${manualDelta > 0.05 ? ' slower' : manualDelta < -0.05 ? ' faster' : ''}">${formatDeltaSec(manualDelta)}</span>`}</span>
        </button>`;
    presetsEl.innerHTML = strategyEngineerHtml(carIdx) + manualCard + presets
      .map((p) => {
        const active = strategyPlannerPresetMeta[carIdx].id === p.id;
        const delta = p.plan.totalRaceTimeSec - baseTime;
        const deltaCls = Math.abs(delta) < 0.05 ? '' : delta > 0 ? ' slower' : ' faster';
        return `<button class="strat-preset-card${active ? ' active' : ''}" type="button" data-preset-id="${p.id}">
          <span class="strat-preset-left">
            <strong>${p.label}</strong>
            <small>${p.tagline}</small>
          </span>
          <span class="strat-preset-right">
            <span class="strat-preset-time">${formatRaceTimeSec(p.plan.totalRaceTimeSec)}</span>
            <span class="strat-preset-delta${deltaCls}">${formatDeltaSec(delta)}</span>
          </span>
        </button>`;
      })
      .join('');
    document.getElementById('strat-manual')?.addEventListener('click', () => {
      if (strategyPlannerPresetMeta[carIdx].id === 'CUSTOM') return;
      if (strategyManualDrafts[carIdx]) strategyPlannerDrafts[carIdx] = strategyManualDrafts[carIdx]!;
      strategyPlannerPresetMeta[carIdx] = { id: 'CUSTOM', label: 'Manual' };
      strategySetPickerStint = null;
      reevaluateStrategyCar(carIdx);
      renderStrategyPlanner();
      showToast('MANUAL · Ketuk "Ganti" untuk pilih ban, geser garis pit untuk ubah lap', 'info', 2600);
    });
    presetsEl.querySelectorAll<HTMLButtonElement>('[data-preset-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.presetId;
        const chosen = presets.find((p) => p.id === id);
        if (!chosen) return;
        strategyPlannerDrafts[carIdx] = draftsFromPlan(chosen.plan);
        strategyPlannerPresetMeta[carIdx] = { id: chosen.id, label: chosen.label };
        strategySetPickerStint = null;
        reevaluateStrategyCar(carIdx);
        renderStrategyPlanner();
      });
    });
  }

  // Stop & Lock buttons
  const addBtn = document.getElementById('strat-add-stop') as HTMLButtonElement | null;
  const remBtn = document.getElementById('strat-rem-stop') as HTMLButtonElement | null;
  const fixBtn = document.getElementById('strat-autofix-btn');
  const lockBtn = document.getElementById('strat-lock-btn') as HTMLButtonElement | null;
  if (addBtn) addBtn.disabled = plan.stints.length >= 4;
  if (remBtn) remBtn.disabled = plan.stints.length <= 1;
  const bothValid = Boolean(plan0?.validation.valid && plan1?.validation.valid);
  if (fixBtn) fixBtn.classList.toggle('hidden', bothValid);
  if (lockBtn) {
    lockBtn.classList.toggle('invalid', !bothValid);
    lockBtn.textContent = !bothValid
      ? `FIX INVALID STRATEGY →`
      : strategyPlannerMode === 'PRE_RACE'
        ? 'LOCK STRATEGY & START →'
        : 'SAVE STRATEGY PLAN ✓';
  }

  renderStrategyStock(carIdx);
  renderStrategySetPopover(carIdx);
}

function bindStrategyPlannerListeners() {
  if (strategyListenersBound) return;
  strategyListenersBound = true;

  document.getElementById('strat-close-btn')?.addEventListener('click', () => {
    strategyPlannerOpen = false;
    strategySetPickerStint = null;
    document.getElementById('strategy-planner-modal')?.classList.add('hidden');
    if (strategyPlannerMode === 'PRE_RACE' && rules.getFlag() === 'PRE_START') {
      gameMenu?.show('home', raceSessionStarted);
      sceneCtrl.setRenderPaused(true);
    }
  });

  for (const idx of [0, 1] as const) {
    document.getElementById(`strat-car-${idx}`)?.addEventListener('click', () => {
      strategyPlannerCarIdx = idx;
      strategySetPickerStint = null;
      renderStrategyPlanner();
    });
  }

  document.getElementById('strat-add-stop')?.addEventListener('click', () => {
    const carIdx = strategyPlannerCarIdx;
    const inv = getDriverInventory(tyreAllocation, carIdx);
    strategyPlannerDrafts[carIdx] = addPitStop(
      strategyPlannerDrafts[carIdx],
      strategyPlannerTotalLaps,
      inv,
    );
    strategyPlannerPresetMeta[carIdx] = { id: 'CUSTOM', label: 'Manual' };
    strategySetPickerStint = null;
    reevaluateStrategyCar(carIdx);
    renderStrategyPlanner();
  });

  document.getElementById('strat-rem-stop')?.addEventListener('click', () => {
    const carIdx = strategyPlannerCarIdx;
    strategyPlannerDrafts[carIdx] = removePitStop(
      strategyPlannerDrafts[carIdx],
      strategyPlannerTotalLaps,
    );
    strategyPlannerPresetMeta[carIdx] = { id: 'CUSTOM', label: 'Manual' };
    strategySetPickerStint = null;
    reevaluateStrategyCar(carIdx);
    renderStrategyPlanner();
  });

  document.getElementById('strat-autofix-btn')?.addEventListener('click', () => {
    for (const idx of [0, 1] as const) {
      if (!strategyPlannerEvalPlans[idx]?.validation.valid) {
        strategyPlannerDrafts[idx] = autoFixStrategyDrafts(buildStrategyContext(idx));
        const first = strategyPlannerPresets[idx][0];
        strategyPlannerPresetMeta[idx] = first
          ? { id: first.id, label: first.label }
          : { id: 'CUSTOM', label: 'Optimal' };
        reevaluateStrategyCar(idx);
      }
    }
    showToast('STRATEGY AUTO-FIXED TO LEGAL PRESET', 'info', 1800);
    renderStrategyPlanner();
  });

  document.getElementById('strat-lock-btn')?.addEventListener('click', () => {
    confirmAndLockStrategy();
  });

  // Pointer drag on SVG pit handles (touch & mouse friendly)
  const svgEl = document.getElementById('strat-svg') as SVGSVGElement | null;
  if (svgEl) {
    svgEl.addEventListener('pointerdown', (e) => {
      const target = e.target as Element | null;
      const handle = target?.closest('.strat-pit-handle') as SVGElement | null;
      if (!handle) return;
      const pIdx = Number(handle.dataset.pitIdx ?? '-1');
      if (pIdx < 0) return;
      e.preventDefault();
      strategyDragPitIdx = pIdx;
      try {
        svgEl.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failures from synthetic events.
      }
      renderStrategySvg(strategyPlannerEvalPlans[strategyPlannerCarIdx]!);
    });
    svgEl.addEventListener('pointermove', (e) => {
      if (strategyDragPitIdx === null) return;
      e.preventDefault();
      const targetLap = strategyClientXToLap(e.clientX, svgEl);
      const carIdx = strategyPlannerCarIdx;
      const curPit = strategyPlannerEvalPlans[carIdx]?.pitLaps[strategyDragPitIdx];
      if (curPit === targetLap) return;
      strategyPlannerDrafts[carIdx] = movePitLap(
        strategyPlannerDrafts[carIdx],
        strategyDragPitIdx,
        targetLap,
        strategyPlannerTotalLaps,
      );
      strategyPlannerPresetMeta[carIdx] = { id: 'CUSTOM', label: 'Manual' };
      reevaluateStrategyCar(carIdx);
      renderStrategyPlanner();
    });
    const endDrag = (e: PointerEvent) => {
      if (strategyDragPitIdx === null) return;
      strategyDragPitIdx = null;
      try {
        svgEl.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore release failures.
      }
      const p = strategyPlannerEvalPlans[strategyPlannerCarIdx];
      if (p) renderStrategySvg(p);
    };
    svgEl.addEventListener('pointerup', endDrag);
    svgEl.addEventListener('pointercancel', endDrag);
  }
}

function openStrategyPlanner(mode: StrategyPlannerMode) {
  bindStrategyPlannerListeners();
  strategyPlannerMode = mode;
  strategySetPickerStint = null;
  strategyDragPitIdx = null;

  const meta = weekend.getMeta();
  const isSprint = meta.id === 'SPRINT' || (mode === 'HUB_PREVIEW' && weekend.hasSprint() && !weekend.isParcFermeReopened() && meta.id !== 'Q1' && meta.id !== 'Q2' && meta.id !== 'Q3' && meta.id !== 'RACE');
  strategyPlannerSessionId = isSprint ? 'SPRINT' : 'RACE';
  strategyPlannerTotalLaps = isSprint
    ? computeSprintLaps(activeCircuit.lengthM, ACTIVE_REGULATIONS)
    : GP_TOTAL_LAPS;
  strategyPlannerWeather = buildWeatherProfileFromSystem(
    strategyPlannerTotalLaps,
    activeCircuit.refLapSec,
    (lap) => weather.getSnapshot(lap),
  );

  for (const idx of [0, 1] as const) {
    const ctx = buildStrategyContext(idx);
    const presets = generateStrategyPresets(ctx);
    strategyPlannerPresets[idx] = presets;
    strategyManualDrafts[idx] = null;
    const saved = activeRacePlans[idx];
    if (
      saved &&
      saved.sessionId === strategyPlannerSessionId &&
      saved.totalLaps === strategyPlannerTotalLaps
    ) {
      strategyPlannerDrafts[idx] = draftsFromPlan(saved);
      strategyPlannerPresetMeta[idx] = { id: saved.presetId, label: saved.presetLabel };
    } else {
      const def = presets[0];
      strategyPlannerDrafts[idx] = draftsFromPlan(def.plan);
      strategyPlannerPresetMeta[idx] = { id: def.id, label: def.label };
    }
    reevaluateStrategyCar(idx);
  }

  // If initializing fresh GP plans and both cars collide on pit lap(s), auto-stagger Car #2 by ±2L.
  const hasSavedBoth =
    activeRacePlans[0]?.sessionId === strategyPlannerSessionId &&
    activeRacePlans[1]?.sessionId === strategyPlannerSessionId;
  if (!hasSavedBoth && !isSprint) {
    for (let pass = 0; pass < 3; pass++) {
      const ds = detectDoubleStack(strategyPlannerEvalPlans[0], strategyPlannerEvalPlans[1]);
      if (!ds.hasConflict || !strategyPlannerEvalPlans[1]?.pitLaps.length) break;
      const l2 = ds.conflicts[0].car2Lap;
      const pitIdx = strategyPlannerEvalPlans[1].pitLaps.indexOf(l2);
      if (pitIdx < 0) break;
      const shift = l2 + 2 < strategyPlannerTotalLaps - 2 ? 2 : -2;
      strategyPlannerDrafts[1] = movePitLap(
        strategyPlannerDrafts[1],
        pitIdx,
        l2 + shift,
        strategyPlannerTotalLaps,
      );
      reevaluateStrategyCar(1);
    }
  }

  strategyPlannerOpen = true;
  document.getElementById('strategy-planner-modal')?.classList.remove('hidden');
  renderStrategyPlanner();
}

function applyLockedPlanToCar(carIdx: 0 | 1, plan: ActiveRaceStrategyPlan) {
  const stint0 = plan.stints[0];
  if (!stint0 || !drivers[carIdx]) return;
  const inv = getDriverInventory(tyreAllocation, carIdx);
  if (stint0.setId && inv) {
    const currentMounted = inv.mountedSetId;
    if (currentMounted !== stint0.setId) {
      unmountMountedSet(tyreAllocation, carIdx);
      selectSetForSession(tyreAllocation, carIdx, stint0.setId);
      mountSet(tyreAllocation, carIdx, stint0.setId);
    }
    const mounted = getSetById(tyreAllocation, carIdx, stint0.setId);
    drivers[carIdx].tyre = mounted?.compound ?? stint0.compound;
    drivers[carIdx].tyreLife = mounted?.lifePct ?? stint0.startLifePct;
  } else {
    drivers[carIdx].tyre = stint0.compound;
    drivers[carIdx].tyreLife = stint0.startLifePct;
  }
  drivers[carIdx].usedCompounds = [drivers[carIdx].tyre];
  drivers[carIdx].paceMode = toPhysicsPaceMode(stint0.pace);
  drivers[carIdx].pendingPitCompound = plan.stints[1]?.compound ?? stint0.compound;
}

function confirmAndLockStrategy() {
  const p0 = strategyPlannerEvalPlans[0];
  const p1 = strategyPlannerEvalPlans[1];
  if (!p0 || !p1) return;

  if (!p0.validation.valid || !p1.validation.valid) {
    const badIdx: 0 | 1 = !p0.validation.valid ? 0 : 1;
    const badPlan = badIdx === 0 ? p0 : p1;
    strategyPlannerCarIdx = badIdx;
    renderStrategyPlanner();
    showToast(badPlan.validation.errors[0] ?? 'INVALID STRATEGY', 'warn', 2800);
    return;
  }

  const nowMs = Date.now();
  activeRacePlans[0] = { ...p0, lockedAtMs: nowMs };
  activeRacePlans[1] = { ...p1, lockedAtMs: nowMs };
  strategyLockedSessionKey = currentStrategySessionKey();
  resetLiveStrategy();

  if (strategyPlannerMode === 'PRE_RACE') {
    applyLockedPlanToCar(0, activeRacePlans[0]);
    applyLockedPlanToCar(1, activeRacePlans[1]);
    saveSlotTyreAllocation(tyreAllocation);
    addEngineerLog(
      `STRATEGY LOCKED · C1 ${p0.stints.map((s) => s.compound[0]).join('→')} · C2 ${p1.stints.map((s) => s.compound[0]).join('→')}`,
      'info',
    );
    strategyPlannerOpen = false;
    strategySetPickerStint = null;
    document.getElementById('strategy-planner-modal')?.classList.add('hidden');
    gameMenu?.hide();
    sceneCtrl.setRenderPaused(false);
    rules.triggerStandingStart();
    sceneCtrl.setStartLights(rules.getStartLights());
    syncUI();
  } else {
    strategyPlannerOpen = false;
    strategySetPickerStint = null;
    document.getElementById('strategy-planner-modal')?.classList.add('hidden');
    showToast('STRATEGY PLAN SAVED FOR RACE START', 'info', 2200);
  }
}

const engineerLogs: { msg: string; level: 'info' | 'warn' | 'penalty' }[] = [];
function addEngineerLog(msg: string, level: 'info' | 'warn' | 'penalty' = 'info') {
  const leaderLap = Math.max(...carLaps);
  engineerLogs.unshift({ msg: `[L${leaderLap}] ${msg}`, level });
  if (engineerLogs.length > 26) engineerLogs.length = 26;
}

function showToast(
  msg: string,
  variant: 'warn' | 'penalty' | 'info' | 'purple' = 'warn',
  durationMs = 2400,
) {
  addEngineerLog(msg, variant === 'purple' ? 'info' : variant);
  incidentToastEl.textContent = msg;
  incidentToastEl.className = `incident-toast${variant === 'warn' ? '' : ` ${variant}`}`;
  clearTimeout(incidentTimeout);
  incidentTimeout = window.setTimeout(() => incidentToastEl.classList.add('hidden'), durationMs);
}

const FLAG_TEXT: Record<RaceFlag, string> = {
  PRE_START: 'STARTING PROCEDURE',
  GREEN: 'GREEN · TRACK CLEAR',
  YELLOW: 'YELLOW FLAG · NO OVERTAKE',
  VSC: 'VSC DEPLOYED · DELTA',
  VSC_ENDING: 'VSC ENDING · GET READY',
  SC: 'SAFETY CAR · QUEUE BEHIND',
  SC_IN: 'SAFETY CAR IN THIS LAP',
  RED_RETURN: 'RED FLAG · RETURN TO PIT LANE',
  RED: 'RED FLAG · PIT LANE SERVICE',
  CHEQUERED: 'CHEQUERED FLAG · FINISH',
};

const shortFlagLayout = window.matchMedia('(orientation: landscape) and (max-height: 480px)');
const PANEL_FLAG_TEXT: Partial<Record<RaceFlag, string>> = {
  PRE_START: 'START',
  GREEN: 'GREEN',
  YELLOW: 'YELLOW\nNO OVERTAKE',
  VSC: 'VSC · DELTA',
  VSC_ENDING: 'VSC ENDING\nGET READY',
  SC_IN: 'SC IN THIS LAP',
  RED: 'RED FLAG\nPIT SERVICE',
  CHEQUERED: 'FINISH',
};
const redReturnBar = document.getElementById('red-return-bar')!;
const redReturnText = document.getElementById('red-return-txt')!;

function renderFlagBanner() {
  const f = rules.getFlag();
  const compact = shortFlagLayout.matches;
  const panelOpen = compact && !!document.querySelector('.drv-quick:not(.hidden)');
  if (flagBannerEl.dataset.flag !== f) {
    flagBannerEl.className = `flag-banner ${f.toLowerCase().replace('_ending', '').replace('_in', '')}`;
    // Radio and replay may use the upper slot again on track clear.
    flagBannerEl.dataset.deferMessages = String(f !== 'GREEN');
    flagBannerEl.dataset.flag = f;
    redReturnBar.classList.toggle('hidden', f !== 'RED_RETURN');
    redReturnText.textContent = '';
  }
  const redSec = rules.getRedCountdownSec();
  if (f === 'RED_RETURN') {
    const { inPit, total } = sceneCtrl.getRedReturnProgress();
    const progress = `${inPit}/${total}`;
    redReturnText.textContent = compact
      ? (panelOpen ? `RED · PIT\n${progress}` : `RED · TO PIT ${progress}`)
      : `RED FLAG · RETURNING TO PIT LANE (${progress})`;
    flagLabelEl.textContent = FLAG_TEXT[f];
  } else if (f === 'SC') {
    const scSt = sceneCtrl.getScStatus().stage;
    const wreckSt = sceneCtrl.getWreckClearanceStatus();
    if (wreckSt.hasWreck && wreckSt.maxRemainingSec > 1) {
      const remaining = Math.ceil(wreckSt.maxRemainingSec);
      const remMin = Math.floor(remaining / 60);
      const remSec = remaining % 60;
      const estLaps = Math.max(1, Math.round(wreckSt.maxRemainingSec / 115));
      const eta = remMin > 0 ? `${remMin}m ${remSec < 10 ? '0' : ''}${remSec}s` : `${remSec}s`;
      if (compact) {
        const prefix = scSt === 'EXITING_PIT' ? 'SC OUT' : 'SC';
        flagLabelEl.textContent = panelOpen
          ? `${prefix} · ~${estLaps}L\nCLEAR ~${eta}`
          : `${prefix} · CLEAR ~${eta} · ~${estLaps}L`;
      } else {
        flagLabelEl.textContent = scSt === 'EXITING_PIT'
          ? `SC EXITING · CLEAR EST ~${eta} (~${estLaps}L)`
          : `SC · CLEARING CAR (~${eta} · ~${estLaps}L)`;
      }
    } else if (scSt === 'EXITING_PIT') {
      flagLabelEl.textContent = panelOpen ? 'SC · PIT EXIT' : 'SC · EXITING PIT LANE';
    } else if (scSt === 'WAITING_LEADER') {
      flagLabelEl.textContent = panelOpen ? 'SC · WAITING\nFOR LEADER' : 'SC · AWAITING LEADER PICKUP';
    } else {
      flagLabelEl.textContent = panelOpen ? 'SC · CLEAR\nIN SOON' : 'SAFETY CAR · TRACK CLEAR · IN SOON';
    }
  } else if (f === 'RED' && redSec > 0) {
    const timer = rules.isRedTimerHeld() ? 'TIMER HELD' : `RESTART IN ${Math.ceil(redSec)}s`;
    flagLabelEl.textContent = panelOpen ? `RED FLAG\n${timer}` : `RED FLAG · ${timer}`;
  } else {
    flagLabelEl.textContent = panelOpen ? PANEL_FLAG_TEXT[f] ?? FLAG_TEXT[f] : FLAG_TEXT[f];
  }

  const lights = rules.getStartLights();
  if (f === 'PRE_START') {
    startLightsEl.classList.remove('hidden');
    const spans = startLightsEl.querySelectorAll('span');
    spans.forEach((s, idx) => {
      s.className = lights < 0 ? 'blue' : idx < lights ? 'lit' : '';
    });
  } else {
    startLightsEl.classList.add('hidden');
  }
}

function autoPitCompound(d: DriverState, target: TyreCompound, needSecondDry: boolean) {
  const avoid = needSecondDry && !d.usedCompounds.includes(target) ? d.usedCompounds : [];
  // A half-used set only counts when it can still reach the flag.
  const remLaps = Math.max(1, ACTIVE_SESSION_LAPS - carLaps[d.id]);
  return availablePitCompound(tyreAllocation, d.id, target, avoid, Math.min(75, 14 + remLaps * 5));
}

function changeRaceTyres(d: DriverState, compound: TyreCompound) {
  const carIdx = d.id;
  const plan = d.isPlayer && autoManagePlayer && carIdx < 2 ? getLivePlan(carIdx as 0 | 1) : null;
  const next = plan?.stints[planStintIdx[carIdx] + 1];
  const plannedSet = plan && next && stopFulfilsPlan(plan, planStintIdx[carIdx], carLaps[carIdx], compound)
    ? next.setId : null;
  const mounted = mountPitSet(tyreAllocation, carIdx, compound, plannedSet, {
    session: weekend.getMeta().id,
    lifePct: d.tyreLife,
  });
  if (!mounted) {
    if (d.isPlayer) addEngineerLog(`${d.code} · NO ${compound} SET AVAILABLE · KEEPING ${d.tyre}`, 'warn');
    return false;
  }
  d.tyre = mounted.compound;
  d.tyreLife = mounted.lifePct;
  if (!d.usedCompounds.includes(d.tyre)) d.usedCompounds.push(d.tyre);
  physics.onPitComplete(carIdx, d.tyre);
  if (carIdx < 2) notePlanStop(carIdx as 0 | 1, d.tyre);
  return true;
}

function redFlagCompound(d: DriverState, wx: WeatherSnapshot) {
  const rem = Math.max(1, ACTIVE_SESSION_LAPS - carLaps[d.id]);
  const needSecond = weekend.getMeta().id !== 'SPRINT' && !rules.checkMandatoryTyres(d.usedCompounds);
  const chosen = chooseRedFlagTyre(d, rem, wx, needSecond);
  return autoPitCompound(d, chosen, needSecond) ?? d.tyre;
}

function enterRedFlagPitLaneService() {
  const orderedIds = [...drivers].sort((a, b) => a.position - b.position).map((d) => d.id);
  sceneCtrl.snapAllToRedPitQueue(orderedIds);
  const wx = weather.getSnapshot(Math.max(...carLaps));
  for (const d of drivers) {
    if (d.dnf) continue;
    d.inPit = false;
    d.pitRequested = false;
    d.pitTimerSec = 0;
    if (!d.isPlayer) {
      d.damage = fullDamage();
      const chosen = redFlagCompound(d, wx);
      if ((chosen !== d.tyre || d.tyreLife < 92) && changeRaceTyres(d, chosen)) d.tyreTemp = 82;
    }
  }

  redFlagServiceActive = true;
  preparePlayerRedService(wx);
}

function preparePlayerRedService(wx = weather.getSnapshot(Math.max(...carLaps))) {
  for (let i = 0; i < 2; i++) {
    const d = drivers[i];
    rfChoiceCompound[i] = autoManagePlayer
      ? redFlagCompound(d, wx)
      : wx.recommendedTyre === 'WET'
        ? 'WET'
        : wx.recommendedTyre === 'INTER'
          ? 'INTER'
          : d.tyre;
    const minDmg = Math.min(
      d.damage.frontWing,
      d.damage.floor,
      d.damage.sidepods,
      d.damage.rearWing,
      d.damage.suspension,
      d.damage.powerUnit,
    );
    rfChoiceRepair[i] = minDmg < 96;
  }
  autoRedResumeTimer = autoManagePlayer ? 2.5 : 0;
}

function completeRedFlagAndRestart() {
  if (!redFlagServiceActive) return;
  redFlagServiceActive = false;

  for (let i = 0; i < 2; i++) {
    const d = drivers[i];
    if (d.dnf) continue;
    const chosen = rfChoiceCompound[i];
    if (changeRaceTyres(d, chosen)) d.tyreTemp = 82;
    d.pitRequested = false;
    d.inPit = false;
    if (rfChoiceRepair[i]) {
      d.damage = fullDamage();
    }
  }

  saveSlotTyreAllocation(tyreAllocation);
  document.getElementById('redflag-modal')?.classList.add('hidden');
  if (drivers[viewedCarIdx]?.dnf) {
    const fallbackIdx = !drivers[0].dnf
      ? 0
      : !drivers[1].dnf
        ? 1
        : Math.max(0, drivers.findIndex((x) => !x.dnf));
    viewedCarIdx = fallbackIdx;
    sceneCtrl.setActiveCar(fallbackIdx);
  }
  const orderedIds = [...drivers].sort((a, b) => a.position - b.position).map((d) => d.id);
  const dnfIds = new Set(drivers.filter((d) => d.dnf).map((d) => d.id));
  sceneCtrl.lineUpForRestart(orderedIds, dnfIds);

  for (let idx = 0; idx < drivers.length; idx++) {
    hasCrossedLaunchSf[idx] = false;
    carLapElapsed[idx] = 0;
    carSectorElapsed[idx] = 0;
    carCurSector[idx] = 0;
    carLapCleanFull[idx] = false;
    prevTrackT[idx] = sceneCtrl.getCarTrackT(idx);
  }

  rules.triggerStandingRestart();
  prevStartLightsCount = 0;
  sceneCtrl.setStartLights(rules.getStartLights());
  syncUI();
}

let prevRuleFlag: RaceFlag = 'GREEN';
const rules = createRaceRules(
  {
    onFlagChange(flag, detail) {
      const prevF = prevRuleFlag;
      prevRuleFlag = flag;
      if (prevF === 'PRE_START' && flag === 'GREEN') {
        prevStartLightsCount = 0;
        if (!gameMenu?.isVisible()) f1Audio.playLightsOutTone();
      } else if (
        flag === 'GREEN' &&
        (prevF === 'SC' || prevF === 'SC_IN' || prevF === 'VSC' || prevF === 'VSC_ENDING')
      ) {
        scRestartBoostTimer = 12;
        if (!gameMenu?.isVisible()) f1Audio.playFlagAlert('GREEN');
      } else if (!gameMenu?.isVisible()) {
        if (flag === 'SC' && prevF !== 'SC' && prevF !== 'SC_IN') f1Audio.playFlagAlert('SC');
        else if (flag === 'VSC' && prevF !== 'VSC' && prevF !== 'VSC_ENDING') f1Audio.playFlagAlert('VSC');
        else if ((flag === 'RED' || flag === 'RED_RETURN') && prevF !== 'RED' && prevF !== 'RED_RETURN') {
          f1Audio.playFlagAlert('RED');
        }
      }
      if (flag !== 'PRE_START') prevStartLightsCount = 0;
      sceneCtrl.setRaceFlag(flag);
      if (flag === 'RED') {
        enterRedFlagPitLaneService();
      }
      renderFlagBanner();
      renderIncidentReplayPip();
      const variant =
        flag === 'RED' || flag === 'RED_RETURN'
          ? 'penalty'
          : flag === 'GREEN' || flag === 'CHEQUERED'
            ? 'info'
            : 'warn';
      showToast(detail, variant, 2800);

      if (
        weekend.getMeta().kind === 'RACE' &&
        ((flag === 'SC' && prevF !== 'SC' && prevF !== 'SC_IN') ||
          (flag === 'VSC' && prevF !== 'VSC' && prevF !== 'VSC_ENDING'))
      ) {
        const viewed = drivers[viewedCarIdx === 1 ? 1 : 0];
        const targetDrv = viewed && viewed.isPlayer && !viewed.dnf ? viewed : drivers.find((x) => x.isPlayer && !x.dnf);
        if (targetDrv) {
          const isSc = flag === 'SC';
          const scInfo = getScFreePitInfo(targetDrv.id as 0 | 1, weekend.getMeta().id === 'SPRINT');
          const wxNow = weather.getSnapshot(Math.max(1, ...carLaps));
          displayRadioExchange(
            teamRadio.maybeEmitSpontaneous(
              targetDrv,
              isSc ? 'SC_DEPLOYED' : 'VSC_DEPLOYED',
              undefined,
              buildRadioContext(targetDrv, flag, wxNow, true, scInfo),
            ),
            isSc ? 'race:sc_deployed' : 'race:vsc_deployed',
            () =>
              !targetDrv.dnf &&
              (isSc
                ? rules.getFlag() === 'SC' || rules.getFlag() === 'SC_IN'
                : rules.getFlag() === 'VSC' || rules.getFlag() === 'VSC_ENDING'),
          );
        }
      }

      if (flag === 'CHEQUERED' && weekend.getMeta().kind === 'RACE') {
        const raceMeta = weekend.getMeta();
        const isSprintSession = raceMeta.id === 'SPRINT';
        for (const d of drivers) {
          d.gapSeconds += d.unservedPenaltySec;
          // The mandatory 2-dry-compound rule only applies to the Grand Prix.
          if (isSprintSession || d.dnf) continue;
          d.dsq =
            ACTIVE_REGULATIONS.tyres.dsqOnDryViolation &&
            !rules.checkMandatoryTyres(d.usedCompounds);
          if (d.dsq) {
            raceDirector.recordMandatoryTyreViolation(d.id, d.code, d.teamShort, carLaps[d.id]);
          }
        }
        const sortedEnd = [...drivers].sort((a, b) => a.position - b.position);
        const damages = drivers.map((d) => ({ ...d.damage, dnf: d.dnf }));
        const career = getCareerState();
        const before = drivers.map(d => career.driverPoints[d.id] ?? 0);
        if (isSprintSession) {
          // Official Sprint points (Top 8) + Parc Fermé re-opens for GP Qualifying setup.
          weekend.markSprintComplete();
          const recorded = gameMenu?.recordSprintResult(sortedEnd, damages) ?? false;
          addEngineerLog(
            recorded
              ? 'SPRINT POINTS · TOP 8 (8-7-6-5-4-3-2-1) · PARC FERMÉ RE-OPENED'
              : 'SPRINT COMPLETE · SETUP UNLOCKED FOR GP QUALIFYING',
            'info',
          );
          showToast('🔓 PARC FERMÉ RE-OPENED · UBAH SETUP SEBELUM GP QUALIFYING', 'info', 4200);
        } else {
          let fastestPitTeam: string | null = null;
          let fastestPitSec = Infinity;
          for (const rec of pitStopHistory) {
            if (!rec.exited) continue;
            if (rec.stationarySec < fastestPitSec) {
              fastestPitSec = rec.stationarySec;
              fastestPitTeam = rec.teamShort;
            }
          }
          const lapsByCarId: Record<number, number> = {};
          // The HUD counts the current lap starting at one, not completed laps.
          for (const d of drivers) lapsByCarId[d.id] = Math.max(0, carLaps[d.id] - 1);
          recordStewardPoints();
          gameMenu?.recordRaceResult(sortedEnd, fastestLapDriverId, damages, fastestPitTeam, {
            lapsByCarId,
            scheduledLaps: GP_TOTAL_LAPS,
          });
        }
        // Show the net points posted to the career, including any deductions.
        postRacePoints = drivers.map(d => (career.driverPoints[d.id] ?? 0) - before[d.id]);
        commitTyreSessionEnd(raceMeta.id);
        if (gameMenu?.isVisible()) {
          // A live race may finish while managing the team. Refresh the open
          // standings and leave the result ready behind the return button.
          showPostRaceResults();
          gameMenu.render();
          return;
        }
        launchPostRaceCeremony(sortedEnd);
        const finishTarget =
          sortedEnd.find((d) => d.isPlayer && !d.dnf && !d.dsq) ?? sortedEnd.find((d) => d.isPlayer);
        if (finishTarget) {
          const wxEnd = weather.getSnapshot(Math.max(1, ...carLaps));
          displayRadioExchange(
            teamRadio.maybeEmitSpontaneous(
              finishTarget,
              'FINISH_RESULT',
              {
                pos: finishTarget.position,
                isDnf: finishTarget.dnf || finishTarget.dsq,
                isSprint: isSprintSession,
                circuit: getActiveCircuitShortName(),
              },
              buildRadioContext(finishTarget, flag, wxEnd, true),
            ),
            `${finishTarget.id}:finish`,
            () => !postRaceOpen,
            Infinity,
          );
        }
        syncUI();
      }
    },
    onRedResumeReady() {
      completeRedFlagAndRestart();
    },
    onGripChange(grip) {
      rvGripEl.textContent = grip === 'LOW_GRIP' ? 'LOW GRIP' : 'NORMAL';
      rvGripEl.className = grip === 'LOW_GRIP' ? 'rv-val' : 'rv-green';
      rvGripCompactEl.textContent = rvGripEl.textContent;
      rvGripCompactEl.className = rvGripEl.className;
      showToast(
        grip === 'LOW_GRIP'
          ? 'LOW GRIP · OVERTAKE OFF, PARTIAL AERO (ART. B7.1.2)'
          : 'NORMAL GRIP · FULL AERO & OVERTAKE ENABLED',
        grip === 'LOW_GRIP' ? 'warn' : 'info',
        2600,
      );
    },
  },
  ACTIVE_REGULATIONS,
  5412,
);

// Populate read-only active regulation info in Team HQ drawer
document.getElementById('hq-reg-title')!.textContent = `TEAM HQ · ${ACTIVE_REGULATIONS.label.toUpperCase()}`;
document.getElementById('hq-costcap')!.textContent = `$168.4M / $${ACTIVE_REGULATIONS.specs.costCapUsdM}M`;
document.getElementById('hq-distance')!.textContent = `${GP_TOTAL_LAPS} Laps (> ${ACTIVE_REGULATIONS.race.targetDistanceKm} km)`;
document.getElementById('hq-pit-tyre')!.textContent = `${ACTIVE_REGULATIONS.pitLane.speedLimitKmh} km/h · ${ACTIVE_REGULATIONS.tyres.minDryCompounds} Cmpd`;
document.getElementById('hq-pu')!.textContent = `${ACTIVE_REGULATIONS.specs.mgukMaxKw} kW · ${ACTIVE_REGULATIONS.specs.minWeightKg} kg`;
sessionInfoEl.textContent = `LAP 18 / ${ACTIVE_SESSION_LAPS}`;

function recordStewardPoints() {
  const state = getCareerState();
  if (!gameMenu || state.raceCompletedThisRound) return;
  for (const decision of raceDirector.getDecisions()) {
    const id = drivers[decision.carId]?.dbId;
    if (!id || decision.stage !== 'PENALTY') continue;
    const offence = decision.offence + ' ' + decision.reason;
    if (/unsafe[ _-]*release/i.test(offence)) addLicencePenalty(state, id, 1, 'Unsafe release');
    else if (/collision|contact|tabrakan/i.test(offence)) addLicencePenalty(state, id, 2, 'Collision');
  }
}

const raceDirector = createRaceDirector(drivers.length, {
  onNotice(dec: StewardDecision) {
    const drv = drivers[dec.carId];
    const isViewedOrPlayer = dec.carId === viewedCarIdx || drv?.isPlayer;
    if (dec.stage === 'NOTED') {
      addEngineerLog(`FIA NOTED · ${dec.code} (${dec.offence})`, 'info');
      if (isViewedOrPlayer) showToast(`FIA NOTED · ${dec.code} · ${dec.offence}`, 'info', 2000);
    } else if (dec.stage === 'INVESTIGATING') {
      addEngineerLog(`FIA UNDER INVESTIGATION · ${dec.code} (${dec.article})`, 'warn');
      if (isViewedOrPlayer) showToast(`UNDER INVESTIGATION · ${dec.code} (${dec.offence})`, 'warn', 2400);
    } else if (dec.stage === 'PENALTY') {
      addEngineerLog(`STEWARDS PENALTY · ${dec.code} +${dec.penaltySec}s (${dec.reason})`, 'penalty');
      showToast(`PENALTY +${dec.penaltySec}s · ${dec.code} (${dec.offence})`, 'penalty', 2900);
    } else if (dec.stage === 'WARNING') {
      addEngineerLog(`FIA ${dec.offence} · ${dec.code} · ${dec.reason}`, 'warn');
      if (isViewedOrPlayer) showToast(`${dec.offence} · ${dec.code} · ${dec.reason}`, 'warn', 2400);
    } else if (dec.stage === 'NFA') {
      addEngineerLog(`FIA NO FURTHER ACTION · ${dec.code} · ${dec.reason}`, 'info');
      if (isViewedOrPlayer) showToast(`NFA · ${dec.code} · RACING INCIDENT`, 'info', 2100);
    } else if (dec.stage === 'DSQ') {
      addEngineerLog(`FIA DSQ · ${dec.code} (${dec.article})`, 'penalty');
      showToast(`DSQ · ${dec.code} (MANDATORY 2-CMPD RULE)`, 'penalty', 3200);
    }
  },
  onPenaltyApplied(carId, penaltySec) {
    const drv = drivers[carId];
    if (!drv) return;
    drv.unservedPenaltySec += penaltySec;
    drv.totalPenaltySec += penaltySec;
    adjustDriverEmotion(drv, -10);
    syncUI();
  },
  onWarningsUpdated(carId, warnings) {
    sceneCtrl.setDriverWarnings(carId, warnings);
  },
});

let lastFpsShown = -1;
let raceViewPref = readRaceView();
const sceneCtrl = createRaceScene(
  canvas,
  minimapCanvas,
  initialSimInputs,
  (fps) => {
    if (fps !== lastFpsShown) {
      lastFpsShown = fps;
      fpsEl.textContent = String(fps);
    }
    checkSlow3d(fps);
  },
  (carIdx, pendingSec) => {
    // Beberapa garasi ada sebelum garis: lewat garis sesaat setelah keluar bukan akhir out lap.
    if (
      weekend.getMeta().kind !== 'RACE' &&
      weekend.getRunPhase(carIdx) === 'OUTLAP' &&
      carLapElapsed[carIdx] + pendingSec < activeCircuit.refLapSec * 0.5
    ) {
      carSectorElapsed[carIdx] = -pendingSec;
      carCurSector[carIdx] = 0;
      return;
    }
    // Waktu di garis dihitung tepat, tidak dibulatkan ke tick 10 Hz (3 detik pada 30x).
    carLapElapsed[carIdx] += pendingSec;
    carSectorElapsed[carIdx] += pendingSec;
    if (carCurSector[carIdx] === 2 && carSectorElapsed[carIdx] >= 14) {
      recordSector(carIdx, 2, carSectorElapsed[carIdx]);
    }
    const wkMeta = weekend.getMeta();
    if (wkMeta.kind !== 'RACE') {
      carLaps[carIdx] += 1;
      const runPhase = weekend.getRunPhase(carIdx);
      const isCleanFlying =
        runPhase === 'FLYING' && carLapCleanFull[carIdx] && carLapElapsed[carIdx] > activeCircuit.refLapSec * 0.78;
      if (isCleanFlying) {
        carLapStartMs[carIdx] = carLapElapsed[carIdx];
        if (carLapElapsed[carIdx] < carBestLap[carIdx]) {
          carBestLap[carIdx] = carLapElapsed[carIdx];
        }
        if (carLapElapsed[carIdx] < fastestLapSec) {
          fastestLapSec = carLapElapsed[carIdx];
          fastestLapDriverId = carIdx;
          showToast(
            `${wkMeta.id} BEST · ${drivers[carIdx].code} (${formatLapTime(fastestLapSec)})`,
            'purple',
            2200,
          );
        }
      }
      weekend.notifyLapCrossed(
        carIdx,
        carLapElapsed[carIdx],
        isCleanFlying,
        () => {
          sceneCtrl.requestPitStop(carIdx, drivers[carIdx].tyre, 0, false);
        },
        activeCircuit.refLapSec * 0.8,
        drivers[carIdx].tyreLife,
      );
      announceSetupFeedback(carIdx);
    } else {
      if (rules.getFlag() !== 'CHEQUERED') {
        carLaps[carIdx] += 1;
      }
      if (carLapCleanFull[carIdx] && carLapElapsed[carIdx] > activeCircuit.refLapSec * 0.8) {
        carLapStartMs[carIdx] = carLapElapsed[carIdx];
        if (carLapElapsed[carIdx] < carBestLap[carIdx]) {
          carBestLap[carIdx] = carLapElapsed[carIdx];
        }
        if (carLapElapsed[carIdx] < fastestLapSec) {
          fastestLapSec = carLapElapsed[carIdx];
          fastestLapDriverId = carIdx;
          showToast(
            `FASTEST LAP · ${drivers[carIdx].code} (${formatLapTime(fastestLapSec)})`,
            'purple',
            3000,
          );
        }
      }
    }
    carLapCleanFull[carIdx] = true;
    // Tick berikutnya menambahkan pendingSec lagi, jadi lap baru mulai dari minus sisa itu.
    carLapElapsed[carIdx] = -pendingSec;
    carSectorElapsed[carIdx] = -pendingSec;
    carCurSector[carIdx] = 0;
    if (carIdx === viewedCarIdx) {
      const dayTag = formatSessionDay(getRound(activeRoundNumber), wkMeta.id);
      sessionInfoEl.textContent =
        wkMeta.kind === 'RACE'
          ? `${dayTag} · LAP ${Math.min(carLaps[carIdx], ACTIVE_SESSION_LAPS)}/${ACTIVE_SESSION_LAPS} · ${drivers[carIdx].code}`
          : `${dayTag} · ${formatClockSec(weekend.getClockSec())} · ${drivers[carIdx].code}`;
    }
  },
  (carA, carB, severity, kind, relSpeedKmh = 22) => {
    const offender = drivers[carA];
    const victim = carB >= 0 ? drivers[carB] : null;
    if (carA === viewedCarIdx || carB === viewedCarIdx) {
      viewedLockupIntensity = Math.max(viewedLockupIntensity, severity === 'SEVERE' ? 1.0 : 0.75);
    }
    const mult = severity === 'SEVERE' ? 58 : severity === 'MODERATE' ? 28 : 10;

    // Apply realistic component damage by collision type
    offender.damage.frontWing = Math.max(10, offender.damage.frontWing - mult);
    offender.damage.suspension = Math.max(15, offender.damage.suspension - mult * (kind === 'WALL' ? 0.95 : 0.45));
    offender.damage.floor = Math.max(20, offender.damage.floor - mult * 0.4);
    if (victim) {
      victim.damage.rearWing = Math.max(25, victim.damage.rearWing - mult * 0.55);
      victim.damage.sidepods = Math.max(30, victim.damage.sidepods - mult * 0.35);
    }

    if (severity === 'SEVERE') {
      offender.dnf = true;
      emitPlayerDnfRadio(offender);
      const wSt = sceneCtrl.getWreckClearanceStatus();
      const estMin = (Math.max(110, wSt.maxRemainingSec) / 60).toFixed(1);
      const estLaps = Math.max(1, Math.round(Math.max(110, wSt.maxRemainingSec) / 115));
      showToast(
        kind === 'WALL'
          ? `HEAVY BARRIER CRASH · ${offender.code} DNF · SC (~${estMin}m / ~${estLaps}L CLEAR)`
          : `MAJOR COLLISION (${offender.code} & ${victim?.code ?? ''}) · ${offender.code} DNF · SC (~${estMin}m / ~${estLaps}L)`,
        'penalty',
        3800,
      );
      if (rules.getFlag() !== 'RED' && rules.getFlag() !== 'CHEQUERED') {
        rules.triggerFlag('SC');
      }
    } else if (severity === 'MODERATE') {
      const msg =
        kind === 'WALL'
          ? `WALL CONTACT · ${offender.code} WING DAMAGE (FW ${Math.round(offender.damage.frontWing)}%)`
          : `INCIDENT (${offender.code} & ${victim?.code ?? ''}) · WING DAMAGE`;
      showToast(msg, 'warn', 2800);
      if (rules.getFlag() === 'GREEN') {
        rules.triggerFlag(offender.damage.frontWing < 60 ? 'VSC' : 'YELLOW');
      }
    } else if (rules.getFlag() === 'GREEN') {
      rules.triggerFlag('YELLOW');
    }

    if (severity === 'SEVERE' || severity === 'MODERATE') {
      const repCap =
        kind === 'WALL'
          ? `L${carLaps[carA]} · ${offender.code} BARRIER CONTACT (${Math.round(relSpeedKmh)} km/h)`
          : `L${carLaps[carA]} · ${offender.code} & ${victim?.code ?? ''} (${Math.round(relSpeedKmh)} km/h)`;
      sceneCtrl.triggerIncidentReplay(
        carA,
        severity === 'SEVERE' ? 'REPLAY · CRASH' : 'REPLAY · INCIDENT',
        repCap,
      );
    }

    // Send every collision through FIA Race Director 2-stage steward review instead of instant blind penalty
    const wxNow = weather.getSnapshot(carLaps[carA]);
    const contactEmoDelta = severity === 'SEVERE' ? -8 : severity === 'MODERATE' ? -7 : -5;
    for (const involved of victim ? [offender, victim] : [offender]) {
      weekendIncidents.add(involved.id);
      liveConfidence[involved.id]?.event('CONTACT');
      if (!involved.dnf) {
        const wingDmgExtra = involved.damage.frontWing < 65 ? -1 : 0;
        adjustDriverEmotion(involved, Math.max(-8, contactEmoDelta + wingDmgExtra));
      }
    }
    raceDirector.reportCollision({
      offenderId: carA,
      offenderCode: offender.code,
      offenderTeam: offender.teamShort,
      victimCode: victim ? victim.code : null,
      lap: carLaps[carA],
      severity,
      kind,
      relSpeedKmh,
      waterDepthMm: wxNow.waterDepthMm,
      offenderDnf: offender.dnf,
    });
    syncUI();
  },
  {
    confidenceScore: (car: number) => liveConfidence[car]?.score,
    onTrackLimit(car, forcedOff, evasive) {
      if (weekend.getMeta().kind !== 'RACE') return;
      if (forcedOff || evasive) liveConfidence[car]?.event('NEAR_MISS');
      const d = drivers[car];
      raceDirector.reportTrackLimit({
        carId: car,
        code: d.code,
        teamShort: d.teamShort,
        lap: carLaps[car],
        forcedOff,
        evasive,
        flag: rules.getFlag(),
      });
    },
    onMistake(car, kind) {
      liveConfidence[car]?.event(kind);
      if (car === viewedCarIdx) {
        viewedLockupIntensity = Math.max(viewedLockupIntensity, kind === 'LOCKUP' ? 1.0 : 0.55);
      }
      if (car === viewedCarIdx || drivers[car].isPlayer) {
        const code = drivers[car].code;
        showToast(kind === 'LOCKUP' ? `LOCK-UP · ${code}` : `OFF LINE · ${code}`, 'warn', 2000);
      }
    },
    onLineFound(car, sector, gainSeconds) {
      if (car === viewedCarIdx || drivers[car].isPlayer) {
        const code = drivers[car].code;
        showToast(
          `NEW LINE · ${code} S${sector + 1} (-${gainSeconds.toFixed(2)}s)`,
          'info',
          2200,
        );
      }
    },
  },
  (carIdx, compound, repairedWing, stationarySec, tyreChangeSec, servedPenaltySec) => {
    const d = drivers[carIdx];
    if (tyreChangeSec > 3.5) {
      liveConfidence[carIdx]?.event('SLOW_STOP');
      if (weekend.getMeta().kind === 'RACE') {
        adjustDriverEmotion(d, tyreChangeSec > 5.0 ? -7 : -5);
        if (d.isPlayer && !d.dnf) {
          const wxPit = weather.getSnapshot(Math.max(1, ...carLaps));
          displayRadioExchange(
            teamRadio.maybeEmitSpontaneous(
              d,
              'PIT_SLOW_STOP',
              { pitSec: stationarySec, tyreChangeSec },
              buildRadioContext(d, rules.getFlag(), wxPit, true),
            ),
            `${d.id}:slow_stop`,
            () => !d.dnf && rules.getFlag() !== 'CHEQUERED' && rules.getFlag() !== 'RED',
          );
        }
      }
    }
    // TASK-10: pit stop RACE memakai set dari sisa alokasi weekend (Fresh 100% / Scrubbed 92–96%).
    if (weekend.getMeta().kind === 'RACE') {
      if (changeRaceTyres(d, compound)) {
        d.tyreTemp = 76;
        saveSlotTyreAllocation(tyreAllocation);
      }
      compound = d.tyre;
    }
    d.inPit = false;
    d.pitRequested = false;
    d.pitTimerSec = 0;
    d.unservedPenaltySec = 0;
    d.repairRequested = false;
    if (servedPenaltySec > 0) {
      raceDirector.markPenaltiesServed(carIdx, carLaps[carIdx]);
    }
    if (repairedWing) {
      d.damage.frontWing = 100;
      d.damage.rearWing = Math.max(92, d.damage.rearWing);
      // TASK-07: front wing baru saat pit stop → 1 unit SPARE garasi otomatis terpakai
      // (fallback ke Spec lama + Parc Fermé Pit-Lane Start bila spare Spec terpasang habis).
      if (d.isPlayer) {
        const seatIdx: 0 | 1 = d.id === 0 ? 0 : 1;
        const career = getCareerState();
        // Parc Fermé hanya berlaku setelah Qualifying (sesi RACE), bukan di Practice.
        const afterQuali = weekend.getMeta().kind === 'RACE';
        const spareRes = consumeSparePart(career, seatIdx, 'FRONT_WING', { afterQualifying: afterQuali });
        saveCareerState(career);
        addEngineerLog(`GARAGE SPARE · ${spareRes.message}`, spareRes.ok && !spareRes.parcFermeBreach ? 'info' : 'warn');
        showToast(
          spareRes.ok
            ? `FRONT WING SPARE USED · ${spareRes.parcFermeBreach ? 'PARC FERMÉ → PIT LANE' : spareRes.fallback ? 'SPEC FALLBACK' : 'GARAGE STOCK −1'}`
            : 'NO FRONT WING SPARE · EMERGENCY MFG',
          'warn',
          2600,
        );
      }
    }
    // Record Pit Stop & evaluate Fastest Pit Stop Award (based on stationary service time)
    const prevBest = pitStopHistory.reduce(
      (min, rec) => (rec.stationarySec < min ? rec.stationarySec : min),
      Infinity,
    );
    const isNewFastest = stationarySec < prevBest;
    if (isNewFastest) {
      for (const old of pitStopHistory) old.isFastest = false;
    }
    const rec: PitStopRecord = {
      id: nextPitId++,
      carId: carIdx,
      code: d.code,
      teamShort: d.teamShort,
      teamColor: d.teamColor,
      lap: carLaps[carIdx],
      compound,
      stationarySec,
      tyreChangeSec,
      pitLaneSec: 0,
      repairedWing,
      servedPenaltySec,
      isFastest: isNewFastest,
      exited: false,
    };
    pitStopHistory.push(rec);
    if (isNewFastest) fastestPitRecordId = rec.id;

    // Show slide-in Broadcast Pit Stop Popup beside Leaderboard for 8s (auto-closes 4.5s after pit exit)
    activePitPopup = {
      recordId: rec.id,
      hideAtMs: performance.now() + 9000,
      exited: false,
    };

    showToast(
      isNewFastest
        ? `FASTEST PIT STOP · ${d.code} (${stationarySec.toFixed(2)}s)`
        : `${d.code} PIT STOP · ${stationarySec.toFixed(2)}s (${compound})`,
      isNewFastest ? 'purple' : 'info',
      2400,
    );
    syncUI();
  },
  {
    onScLeaderPickedUp() {
      rules.notifyScPickedUp();
      const sorted = [...drivers].filter((x) => !x.dnf).sort((a, b) => a.position - b.position);
      const leaderCode = sorted[0]?.code ?? 'P1';
      showToast(`SAFETY CAR PICKED UP ${leaderCode} · PACK BUNCHING`, 'warn', 2800);
      syncUI();
    },
    onScRestartGreen() {
      if (rules.getFlag() === 'SC_IN') {
        scRestartBoostTimer = 12;
        rules.triggerFlag('GREEN');
        showToast('GREEN FLAG · SAFETY CAR IN · RACING RESUMES!', 'info', 2800);
        syncUI();
      }
    },
    onRedAllInPit() {
      if (rules.getFlag() === 'RED_RETURN') {
        rules.enterRedSuspension();
        syncUI();
      }
    },
    onCarRecovered(carIdx) {
      showToast(`MARSHALS CLEARED ${drivers[carIdx].code} CAR · TRACK CLEAR`, 'info', 2200);
      if (viewedCarIdx === carIdx) {
        const fallback = !drivers[0].dnf ? 0 : !drivers[1].dnf ? 1 : 0;
        viewedCarIdx = fallback;
        sceneCtrl.setActiveCar(fallback);
      }
      lastLbRenderMs = 0;
      syncUI();
    },
    onPitExit(carIdx, pitLaneSec) {
      for (let k = pitStopHistory.length - 1; k >= 0; k--) {
        const r = pitStopHistory[k];
        if (r.carId === carIdx && !r.exited) {
          r.pitLaneSec = pitLaneSec;
          r.exited = true;
          if (activePitPopup && activePitPopup.recordId === r.id) {
            activePitPopup.exited = true;
            activePitPopup.hideAtMs = performance.now() + 4500;
          }
          break;
        }
      }
      syncUI();
    },
    onDoubleStack(leadIdx, stackedIdx, teamShort) {
      showToast(
        `DOUBLE STACK · ${teamShort} (${drivers[leadIdx].code} -> ${drivers[stackedIdx].code})`,
        'warn',
        2600,
      );
      syncUI();
    },
    onGarageEntered(carIdx) {
      weekend.notifyEnteredGarage(carIdx);
      autoTuneSetup(carIdx);
      drivers[carIdx].inPit = false;
      drivers[carIdx].pitRequested = false;
      drivers[carIdx].pitTimerSec = 0;
      if (carIdx < 2) {
        addEngineerLog(`${drivers[carIdx].code} IN GARAGE (${weekend.getMeta().id})`, 'info');
      }
      syncUI();
    },
  },
  getCircuitIdForRound(activeRoundNumber),
  getCareerState().pitGarageOrder,
  customGarageTeam(),
  raceViewPref === '2d',
);

function getTyreClass(t: TyreCompound): string {
  switch (t) {
    case 'SOFT':
      return 'tyre-soft';
    case 'MEDIUM':
      return 'tyre-med';
    case 'HARD':
      return 'tyre-hard';
    case 'INTER':
      return 'tyre-inter';
    case 'WET':
      return 'tyre-wet';
  }
}

const PACE_ORDER: PaceMode[] = ['CONSERVE', 'STANDARD', 'PUSH'];
const FUEL_ORDER: FuelMode[] = ['CONSERVE', 'BALANCED', 'PUSH'];
const AERO_ORDER: AeroMode[] = ['Z', 'AUTO', 'X'];
const ERS_ORDER: ErsMode[] = ['HARVEST', 'BALANCED', 'ATTACK', 'MOM'];

const PACE_SHORT: Record<PaceMode, string> = { CONSERVE: 'ECO', STANDARD: 'STD', PUSH: 'PSH' };
const ERS_SHORT: Record<ErsMode, string> = {
  HARVEST: 'HAR',
  BALANCED: 'BAL',
  ATTACK: 'ATK',
  MOM: 'MOM',
};

function formatLapTime(sec: number): string {
  if (sec <= 0 || !Number.isFinite(sec)) return '—';
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  return `${mins}:${rem < 10 ? '0' : ''}${rem.toFixed(2)}`;
}

function formatClockSec(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? '0' : ''}${rem}`;
}

function formatSectorTime(sec: number): string {
  return sec <= 0 ? '—' : sec.toFixed(2);
}

function recordSector(carIdx: number, sectorIdx: 0 | 1 | 2, secTime: number) {
  if (secTime < 14 || secTime > 95) return;
  carSectors[carIdx][sectorIdx] = secTime;
  if (secTime < bestSessionSectors[sectorIdx]) {
    for (let k = 0; k < drivers.length; k++) {
      if (k !== carIdx && carSectorStatus[k][sectorIdx] === 'purple') {
        carSectorStatus[k][sectorIdx] =
          carSectors[k][sectorIdx] <= bestPersonalSectors[k][sectorIdx] + 0.001 ? 'green' : 'yellow';
      }
    }
    bestSessionSectors[sectorIdx] = secTime;
    bestPersonalSectors[carIdx][sectorIdx] = Math.min(bestPersonalSectors[carIdx][sectorIdx], secTime);
    carSectorStatus[carIdx][sectorIdx] = 'purple';
    liveConfidence[carIdx]?.event('PURPLE');
  } else if (secTime < bestPersonalSectors[carIdx][sectorIdx]) {
    bestPersonalSectors[carIdx][sectorIdx] = secTime;
    carSectorStatus[carIdx][sectorIdx] = 'green';
  } else {
    carSectorStatus[carIdx][sectorIdx] = 'yellow';
  }
}

function renderPosDelta(d: DriverState): string {
  const delta = d.gridPosition - d.position;
  if (delta > 0) return `<span class="pos-delta gain">▲${delta}</span>`;
  if (delta < 0) return `<span class="pos-delta loss">▼${-delta}</span>`;
  return `<span class="pos-delta flat">—</span>`;
}

function selectViewedDriver(nextIdx: number) {
  if (Number.isNaN(nextIdx) || nextIdx < 0 || nextIdx >= drivers.length) return;
  if (viewedCarIdx !== nextIdx) clearTraceBuffers();
  viewedCarIdx = nextIdx;
  sceneCtrl.setActiveCar(viewedCarIdx);
  showToast(`CAMERA · ${drivers[nextIdx].code} (#${drivers[nextIdx].number})`, 'info', 1500);
  lastLbRenderMs = 0;
  syncUI();
}

// 04-standings: select a row/camera on tap (pointerup without drag) so touch scrolling
// the expanded 22-car list never fires an accidental camera switch mid-swipe.
let lbPress: { pointerId: number; car: number; x: number; y: number } | null = null;
lbListEl.addEventListener('pointerdown', (e) => {
  const row = (e.target as HTMLElement).closest<HTMLElement>('.lb-row');
  lbPress =
    row && row.dataset.car !== undefined
      ? { pointerId: e.pointerId, car: Number(row.dataset.car), x: e.clientX, y: e.clientY }
      : null;
});
lbListEl.addEventListener('pointerup', (e) => {
  if (!lbPress || e.pointerId !== lbPress.pointerId) return;
  const dist = Math.hypot(e.clientX - lbPress.x, e.clientY - lbPress.y);
  const car = lbPress.car;
  lbPress = null;
  if (dist <= 8) selectViewedDriver(car);
});
lbListEl.addEventListener('pointercancel', () => {
  lbPress = null;
});

document.getElementById('pad-timing-rows')?.addEventListener('pointerdown', (e) => {
  const row = (e.target as HTMLElement).closest<HTMLElement>('.pw-t-row');
  if (row && row.dataset.car !== undefined) {
    e.preventDefault();
    selectViewedDriver(Number(row.dataset.car));
  }
});

const lbModeLabelEl = document.getElementById('lb-mode-label');
const lbSessionTitleEl = document.getElementById('lb-session-title');
const lbFlBarEl = document.getElementById('lb-fl-bar');
let lastLbModeText = '';
let lastLbSessionText = '';
let lastLbFlText = '';
let lastLbFlHidden = true;
let lastLbHtml = '';

let lbScrolled = false;
lbListEl.addEventListener('scroll', () => { lbScrolled = lbListEl.scrollTop > 0; }, { passive: true });

function renderLeaderboard(force = false) {
  const now = performance.now();
  if (!force && now - lastLbRenderMs < 240) return;
  lastLbRenderMs = now;

  const mode = LB_MODES[lbModeIdx];
  if (lbModeLabelEl && mode !== lastLbModeText) {
    lbModeLabelEl.textContent = mode;
    lastLbModeText = mode;
  }
  const wkMeta = weekend.getMeta();
  const isTimed = wkMeta.kind !== 'RACE';
  if (lbSessionTitleEl && wkMeta.id !== lastLbSessionText) {
    lbSessionTitleEl.textContent = wkMeta.id;
    lastLbSessionText = wkMeta.id;
  }

  if (lbFlBarEl) {
    if (fastestLapDriverId >= 0 && fastestLapSec < Infinity) {
      const flTxt = `⏱ FL · ${drivers[fastestLapDriverId].code} · ${formatLapTime(fastestLapSec)}`;
      if (flTxt !== lastLbFlText) {
        lbFlBarEl.textContent = flTxt;
        lastLbFlText = flTxt;
      }
      if (lastLbFlHidden) {
        lbFlBarEl.classList.remove('hidden');
        lastLbFlHidden = false;
      }
    } else if (!lastLbFlHidden) {
      lbFlBarEl.classList.add('hidden');
      lastLbFlHidden = true;
    }
  }

  const sorted = [...drivers].sort((a, b) => a.position - b.position);
  // 04-standings: compact mode follows the focused (camera) car; expanded mode lists all cars.
  const compact = lbPanelEl.classList.contains('collapsed');
  const compactRows = LB_SHORT_MQ.matches ? LB_COMPACT_ROWS_SHORT : LB_COMPACT_ROWS;
  const focusRank = Math.max(0, sorted.findIndex((d) => d.id === viewedCarIdx));
  const startRank = compact
    ? Math.max(0, Math.min(Math.max(0, sorted.length - compactRows), focusRank - Math.floor(compactRows / 2)))
    : 0;
  const visible = compact ? sorted.slice(startRank, startRank + compactRows) : sorted;
  const lbRowHtml = visible
    .map((d, visibleIdx) => {
      const rankIdx = compact ? startRank + visibleIdx : visibleIdx;
      const bestLap = isTimed ? weekend.getBestLap(d.id) : carLapStartMs[d.id];
      const eliminated = isTimed && weekend.isEliminated(d.id);
      const inGar = isTimed && sceneCtrl.isCarInGarage(d.id);
      let timingText = '—';
      if (isTimed) {
        if (eliminated) {
          timingText = 'OUT';
        } else if (!Number.isFinite(bestLap) || bestLap <= 0) {
          timingText = inGar ? 'GAR' : 'OUT';
        } else if (mode === 'LAP TIME' || rankIdx === 0) {
          timingText = formatLapTime(bestLap);
        } else {
          timingText = `+${d.gapSeconds.toFixed(2)}`;
        }
      } else if (mode === 'LAP TIME') {
        timingText = formatLapTime(carLapStartMs[d.id]);
      } else if (d.position > 1) {
        if (mode === 'LEADER') {
          timingText = `+${d.gapSeconds.toFixed(2)}`;
        } else {
          const ahead = sorted[rankIdx - 1];
          const interval = ahead ? Math.max(0.02, d.gapSeconds - ahead.gapSeconds) : d.gapSeconds;
          timingText = `+${interval.toFixed(2)}`;
        }
      }
      const tShort = d.tyre[0];
      const st = sceneCtrl.getAIStatus(d.id);
      const flBadge = d.id === fastestLapDriverId ? `<span class="lb-fl">FL</span>` : '';
      const badge = eliminated
        ? `<span class="lb-pen">OUT</span>`
        : d.dnf
          ? `<span class="lb-pen">OUT</span>`
          : d.dsq
            ? `<span class="lb-pen">DSQ</span>`
            : d.totalPenaltySec > 0
              ? `<span class="lb-pen">+${d.totalPenaltySec}s</span>`
              : st.warnings > 0
                ? `<span class="lb-warn">${st.warnings === 3 ? 'BW' : `W${st.warnings}`}</span>`
                : inGar
                  ? `<span class="lb-warn">GAR</span>`
                  : '';
      const isFlGap = (mode === 'LAP TIME' || (isTimed && rankIdx === 0)) && d.id === fastestLapDriverId;
      const duelIco =
        !d.dnf && !eliminated && !inGar
          ? st.mode === 'ATTACK'
            ? `<span class="lb-duel-ico" title="Attacking">⚔</span>`
            : st.mode === 'DEFEND'
              ? `<span class="lb-duel-ico" title="Defending">🛡</span>`
              : ''
          : '';
      const cutLineHtml =
        isTimed && wkMeta.eliminateBottom > 0 && rankIdx === wkMeta.maxCars - wkMeta.eliminateBottom
          ? `<div class="lb-cut-row elim">▼ ${wkMeta.id} KNOCKOUT ZONE · P${rankIdx + 1}–P${wkMeta.maxCars}</div>`
          : !isTimed && rankIdx === 10
            ? `<div class="lb-cut-row points">▲ TOP 10 POINTS ZONE</div>`
            : '';
      return `${cutLineHtml}
      <div class="lb-row ${d.id === viewedCarIdx ? 'active' : ''} ${d.isPlayer ? 'player' : ''}" data-car="${d.id}">
        <span class="lb-pos">${d.dnf ? 'NC' : d.dsq ? 'DQ' : d.position}</span>
        ${isTimed ? '<span class="pos-delta flat"></span>' : renderPosDelta(d)}
        <span class="lb-bar" style="background:${d.teamColor}"></span>
        <span class="lb-code">${d.code}${duelIco}${flBadge}${badge}</span>
        <span class="lb-tyre"><span class="lb-tyre-tag ${tShort}">${tShort}</span>${Math.round(d.tyreLife)}%</span>
        <span class="lb-gap${isFlGap ? ' fl-purple' : ''}">${d.dnf ? 'DNF' : d.dsq ? 'TYRE' : timingText}</span>
      </div>`;
    });
  const nextHtml = lbRowHtml.join('');
  if (nextHtml !== lastLbHtml) {
    lbListEl.innerHTML = nextHtml;
    lastLbHtml = nextHtml;
    // Same-height rows keep their scroll position; touching scrollTop here would force a layout.
    if (compact && lbScrolled) lbListEl.scrollTop = 0;
  }
}

function scrollLeaderboardToFocus() {
  if (lbPanelEl.classList.contains('collapsed')) return;
  const rowEl = lbListEl.querySelector<HTMLElement>(`.lb-row[data-car="${viewedCarIdx}"]`);
  if (!rowEl) return;
  const listRect = lbListEl.getBoundingClientRect();
  const rowRect = rowEl.getBoundingClientRect();
  lbListEl.scrollTop += rowRect.top - listRect.top - (lbListEl.clientHeight - rowRect.height) / 2;
}

const PLAN_LABEL: Record<string, string> = {
  SLIPSTREAM: 'TOW',
  INSIDE_DIVE: 'DIVE',
  OUTSIDE_SWEEP: 'OUTS',
  SWITCHBACK: 'SWBK',
};

const AI_LABEL: Record<string, string> = {
  LINE: 'LINE',
  ALT_LINE: 'ALT',
  FOLLOW: 'FLW',
  ATTACK: 'ATK',
  DEFEND: 'DEF',
  MISTAKE: 'WIDE',
};

const WX_SHORT: Record<WeatherCondition, string> = {
  CLEAR: 'CLEAR',
  CLOUDY: 'CLOUDY',
  LIGHT_RAIN: 'L.RAIN',
  HEAVY_RAIN: 'STORM',
};

const dmgClass = (val: number) => (val >= 75 ? 'dmg-ok' : val >= 45 ? 'dmg-warn' : 'dmg-crit');

const SWAP_RANGE_SEC = 4.5;

function tacticsRestriction(flag: string) {
  if (flag === 'SC_IN') return 'SC';
  if (flag === 'VSC_ENDING') return 'VSC';
  if (flag === 'RED_RETURN') return 'RED';
  return flag === 'GREEN' || flag === 'PRE_START' ? '' : flag;
}

const warningTemplate = document.querySelector<HTMLTemplateElement>('#drv-warnings')!;
const cardWarnings = [0, 1].map(i => {
  const card = document.getElementById(`drv-box-${i}`)!;
  card.append(warningTemplate.content.cloneNode(true));
  return {
    tyre: card.querySelector<SVGElement>('[data-warning="tyre"]')!,
    fuel: card.querySelector<SVGElement>('[data-warning="fuel"]')!,
    ers: card.querySelector<SVGElement>('[data-warning="ers"]')!,
  };
});

/** Mobile HUD: live race info that fills the space next to the speed dial. */
const cardInfo = [0, 1].map((i) => {
  const root = document.createElement('div');
  root.className = 'drv-info';
  root.innerHTML = `<div class="di-gaps"><span></span><span></span></div>
    ${['TYRE', 'FUEL', 'ERS', 'CONF'].map((k) => `<div class="di-bar" data-res="${k}"><i>${k}</i><u><b></b></u><em></em></div>`).join('')}
    <div class="di-foot"><span class="di-plan"></span><span class="di-mood"></span></div>`;
  document.getElementById(`drv-box-${i}`)!.append(root);
  const [ahead, behind] = root.querySelectorAll<HTMLElement>('.di-gaps span');
  const [tyre, fuel, ers, conf] = Array.from(root.querySelectorAll<HTMLElement>('.di-bar'), (row) => ({
    row, fill: row.querySelector('b')!, value: row.querySelector('em')!,
  }));
  return {
    ahead, behind, tyre, fuel, ers, conf,
    plan: root.querySelector<HTMLElement>('.di-plan')!,
    mood: root.querySelector<HTMLElement>('.di-mood')!,
  };
});

const SHORT_MOOD: Record<string, string> = {
  PUMPED: 'PMP',
  FOCUSED: 'FOC',
  CALM: 'CLM',
  FRUSTRATED: 'FRS',
  FURIOUS: 'FUR',
};
const WIDE_CARDS_MQ = window.matchMedia('(min-width: 1100px)');

const scrolledPanels = new WeakSet<EventTarget>();
document.addEventListener('scroll', (e) => { if (e.target) scrolledPanels.add(e.target); }, { capture: true, passive: true });
/** Scrolls to the top with the next frame, so a tap handler never forces its own layout. */
function resetScroll(el: Element) {
  if (scrolledPanels.delete(el)) requestAnimationFrame(() => { el.scrollTop = 0; });
}

function setText(el: HTMLElement, text: string) {
  if (el.textContent !== text) el.textContent = text;
}

function setInfoBar(bar: (typeof cardInfo)[number]['tyre'], pct: number, text: string, level: '' | 'amber' | 'red') {
  const width = `${Math.round(Math.max(0, Math.min(100, pct)))}%`;
  if (bar.fill.style.width !== width) bar.fill.style.width = width;
  if (bar.row.dataset.level !== level) bar.row.dataset.level = level;
  setText(bar.value, text);
}

function syncCardInfo(i: 0 | 1, sorted: DriverState[], fuelKg: number) {
  const d = drivers[i];
  const info = cardInfo[i];
  const meta = weekend.getMeta();
  const isRace = meta.kind === 'RACE';
  if (isRace) {
    const rank = sorted.indexOf(d);
    const ahead = sorted[rank - 1];
    const behind = sorted[rank + 1];
    setText(info.ahead, d.dnf ? 'OUT' : ahead ? `▲ ${ahead.code} +${Math.max(0, d.gapSeconds - ahead.gapSeconds).toFixed(1)}` : '▲ LEADER');
    setText(info.behind, d.dnf || !behind || behind.dnf ? '▼ —' : `▼ ${behind.code} +${Math.max(0, behind.gapSeconds - d.gapSeconds).toFixed(1)}`);
  } else {
    const best = weekend.getBestLap(i);
    const hasBest = Number.isFinite(best) && best > 0;
    setText(info.ahead, `BEST ${hasBest ? formatLapTime(best) : '—'}`);
    setText(info.behind, !hasBest ? 'P1 —' : d.position === 1 ? 'P1 ★' : `P1 +${d.gapSeconds.toFixed(2)}`);
  }

  setInfoBar(info.tyre, d.tyreLife, `${Math.round(d.tyreLife)}%`, d.tyreLife < 25 ? 'red' : d.tyreLife < 45 ? 'amber' : '');
  if (isRace) {
    const margin = fuelMarginLaps(i, fuelKg);
    setInfoBar(info.fuel, (fuelKg / Math.max(1, standardBurnPerLap() * ACTIVE_SESSION_LAPS)) * 100,
      `${margin >= 0 ? '+' : ''}${margin.toFixed(1)}L`, margin < -0.5 ? 'red' : margin < 0 ? 'amber' : '');
  } else setInfoBar(info.fuel, fuelKg, `${Math.round(fuelKg)}kg`, '');
  setInfoBar(info.ers, d.ersSoc, `${Math.round(d.ersSoc)}%`, d.ersSoc < 12 ? 'red' : d.ersSoc < 25 ? 'amber' : '');
  const confidence = confidenceOf(i);
  setInfoBar(info.conf, confidence, `${confidence}%`, confidence < 30 ? 'red' : confidence < 50 ? 'amber' : '');
  setText(info.mood, `${SHORT_MOOD[d.emotion.mood] ?? 'FOC'} ${Math.round(d.emotion.stability)}`);
  if (info.mood.dataset.mood !== d.emotion.mood) info.mood.dataset.mood = d.emotion.mood;

  if (!isRace) {
    const pit = sceneCtrl.getPitInfo(i);
    const inGar = sceneCtrl.isCarInGarage(i);
    const rp = weekend.getRunPhase(i);
    const timedPhaseShort = weekend.isEliminated(i)
      ? 'OUT'
      : pit.phase === 'GARAGE_EXIT' || pit.phase === 'EXIT'
        ? 'OUTLAP'
        : pit.phase === 'GARAGE_ENTRY' || pit.phase === 'ENTRY' || pit.phase === 'BOX' || pit.requested
          ? 'INLAP'
          : inGar
            ? 'IN GARAGE'
            : rp === 'FLYING'
              ? 'FLYING'
              : rp === 'INLAP'
                ? 'INLAP'
                : 'OUTLAP';
    setText(info.plan, `${meta.id} · ${d.tyre[0]} · ${timedPhaseShort}`);
    if (info.plan.dataset.status) delete info.plan.dataset.status;
  } else {
    const next = getLiveNextStop(i);
    const left = next ? next.lap - carLaps[i] : 0;
    setText(info.plan, d.dnf ? 'RETIRED'
      : d.inPit ? 'IN PIT LANE'
        : d.pitRequested ? `BOX NOW → ${d.pendingPitCompound[0]}`
          : next ? `BOX L${next.lap} → ${next.compound[0]}${left > 0 ? ` · ${left}L` : ' · NOW'}`
            : getLivePlan(i) ? 'NO MORE STOPS' : `PIT → ${d.pendingPitCompound[0]}`);
    const state = !d.dnf && next && !d.inPit ? getPlanStatus(next, carLaps[i]) : '';
    if (info.plan.dataset.status !== state) info.plan.dataset.status = state;
  }
}

const standardBurnPerLap = () => 1.78 * activeCircuit.lengthM / 5412;

/** Sisa bensin (lap) dengan mode standar: dipakai kartu HUD dan peringatan radio supaya selalu sama. */
function fuelMarginLaps(i: number, fuelKg: number): number {
  const lapsLeft = ACTIVE_SESSION_LAPS - carLaps[i]
    + (hasCrossedLaunchSf[i] ? 1 - lapFracFromSf(sceneCtrl.getCarTrackT(i)) : 1);
  return fuelKg / standardBurnPerLap() - Math.max(0, lapsLeft);
}

function updateWarning(driver: number, icon: SVGElement, level: '' | 'amber' | 'red', label: string) {
  const previous = icon.dataset.level ?? '';
  if (level && icon.getAttribute('aria-label') !== label) icon.setAttribute('aria-label', label);
  if (previous === level) return;
  if (level) icon.dataset.level = level;
  else {
    delete icon.dataset.level;
    icon.removeAttribute('aria-label');
  }
  icon.dispatchEvent(new CustomEvent('hud-warning', {
    bubbles: true, detail: { driver, resource: icon.dataset.warning, previous, level },
  }));
}

function syncUI() {
  const flag = rules.getFlag();
  const wx = weather.getSnapshot(Math.max(...carLaps));
  setText(document.getElementById('rv-weather')!, WX_SHORT[wx.condition]);
  setText(document.getElementById('rv-temps')!, `${Math.round(wx.airTempC)}° / ${Math.round(wx.trackTempC)}°`);
  setText(document.getElementById('rv-wind')!, `${Math.round(wx.windKmh)} km/h`);
  // 06-grip: the mobile detail strip reads the same HUD weather snapshot (live while open).
  setText(gripDetailWxEl, WX_SHORT[wx.condition]);
  setText(gripDetailAirEl, `${Math.round(wx.airTempC)}°`);
  setText(gripDetailTrkEl, `${Math.round(wx.trackTempC)}°`);
  setText(gripDetailWindEl, `${Math.round(wx.windKmh)} km/h`);

  tickRaceView();

  const sortedAll = [...drivers].sort((a, b) => a.position - b.position);
  document.getElementById('pit-center')!.classList.toggle('open', isPitPanelOpen());

  for (let i = 0; i < 2; i++) {
    const d = drivers[i];
    const phys = physics.getCar(i);
    const box = document.getElementById(`drv-box-${i}`)!;
    box.classList.toggle('active', viewedCarIdx === i);
    if (box.dataset.teamColor !== d.teamColor) {
      box.dataset.teamColor = d.teamColor;
      box.style.setProperty('--drv-team-color', d.teamColor);
    }
    const wantCode = d.code;
    const codeEl = box.querySelector('.drv-code');
    if (codeEl && codeEl.textContent !== wantCode) codeEl.textContent = wantCode;
    const wantName = `${d.code} #${d.number}`;
    const nameEl = box.querySelector('.drv-name');
    if (nameEl && nameEl.textContent !== wantName) nameEl.textContent = wantName;
    const wantLife = `${Math.round(d.tyreLife)}%`;
    const lifeEl = box.querySelector('.drv-life');
    if (lifeEl && lifeEl.textContent !== wantLife) lifeEl.textContent = wantLife;

    if (cornerCards.matches) syncCardInfo(i as 0 | 1, sortedAll, phys.fuelKg);

    const spd = d.dnf ? 0 : sceneCtrl.getCarSpeedKmh(i);
    const accel = d.dnf ? 0 : sceneCtrl.getCarAccelMs2(i);
    const { gear, rpm } = computeGearAndRpm(spd, flag === 'PRE_START');
    const inStraight = sceneCtrl.isCarInStraight(i);
    const allowedAero = rules.getAllowedAero();
    const frontAeroOpen = allowedAero !== 'OFF' && (d.aeroMode === 'X' || (d.aeroMode === 'AUTO' && inStraight));
    const momActive = d.ersMode === 'MOM' && rules.isOvertakeEnabled(carLaps[i]) && d.overtakeEligible && d.ersSoc > 2;

    setText(document.getElementById(`d${i}-pos`)!, d.dnf ? 'NC' : String(d.position));
    document.getElementById(`d${i}-auto-badge`)!.classList.toggle('hidden', !autoManagePlayer);

    const aeroPill = document.getElementById(`d${i}-aero-btn`)!;
    setText(aeroPill, d.aeroMode === 'X' ? 'X-AERO' : d.aeroMode === 'Z' ? 'Z-AERO' : 'AERO');
    aeroPill.className = `drv-aero-pill${momActive ? ' mom' : frontAeroOpen ? ' active' : ''}`;

    const st = sceneCtrl.getAIStatus(i);
    const aiPill = document.getElementById(`d${i}-ai-pill`)!;
    setText(aiPill, d.dnf
      ? 'DNF'
      : cornerCards.matches
        ? tacticsRestriction(flag) || (st.mode === 'ALT_LINE' ? 'ALT' : st.mode)
      : st.attackPlan && st.attackPlan !== 'NONE'
        ? (PLAN_LABEL[st.attackPlan] ?? AI_LABEL[st.mode] ?? st.mode)
        : (AI_LABEL[st.mode] ?? st.mode));
    aiPill.className = `ai-pill${
      d.dnf || st.mode === 'MISTAKE'
        ? ' mistake'
        : st.mode === 'ATTACK'
          ? ' attack'
          : st.mode === 'DEFEND'
            ? ' defend'
            : ''
    }`;

    const emoPill = document.getElementById(`d${i}-emo-pill`);
    if (emoPill) {
      setText(emoPill, `${SHORT_MOOD[d.emotion.mood] ?? 'FOC'} ${Math.round(d.emotion.stability)}`);
      emoPill.className = `emo-pill ${d.emotion.mood.toLowerCase()}`;
      let badge = document.getElementById(`d${i}-confidence`);
      if (!badge) {
        badge = document.createElement('span');
        badge.id = `d${i}-confidence`;
        badge.style.cssText = 'font-size:10px;white-space:nowrap;background:#142638;color:#88ead9;padding:2px 5px;border-radius:4px';
        emoPill.after(badge);
      }
      setText(badge, WIDE_CARDS_MQ.matches ? confidenceBadge(i) : `CONF ${confidenceOf(i)}%`);
    }

    const pitInfo = sceneCtrl.getPitInfo(i);
    const pitBadge = document.getElementById(`d${i}-pit-badge`)!;
    if (d.dnf) {
      setText(pitBadge, 'OUT');
      pitBadge.classList.remove('hidden');
    } else if (pitInfo.phase !== 'NONE' || pitInfo.requested) {
      setText(pitBadge, pitInfo.phase !== 'NONE' ? 'PIT' : `IN ${pitInfo.compound[0]}`);
      pitBadge.classList.remove('hidden');
    } else {
      pitBadge.classList.add('hidden');
    }

    const dot = document.getElementById(`d${i}-tyre-dot`)!;
    setText(dot, d.tyre[0]);
    dot.className = `tyre-dot ${getTyreClass(d.tyre)}`;

    // Sync active tab panes
    const tab = cornerCards.matches ? quickTabs[i] : activeDrvTabs[i];
    document.querySelectorAll<HTMLButtonElement>(`#drv-box-${i} .drv-tab-btn`).forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tab);
    });
    for (const k of ['tel', 'set', 'tac', 'pit']) {
      document.getElementById(`d${i}-pane-${k}`)?.classList.toggle('hidden', k !== tab);
    }

    // Tab 1 (TEL): Circular SVG Broadcast Dial + Lap & S1/S2/S3 Timing
    const thrPct = d.dnf ? 0 : accel > 0.2 ? Math.min(100, (accel / 12) * 100) : spd > 180 ? 88 : spd > 5 ? 25 : 0;
    const brkPct = d.dnf ? 0 : accel < -0.5 ? Math.min(100, (-accel / 34) * 100) : 0;
    document.getElementById(`d${i}-arc-spd`)!.setAttribute(
      'stroke-dashoffset',
      (d.dnf ? 100 : 100 - Math.min(100, (spd / 360) * 100)).toFixed(1),
    );
    document.getElementById(`d${i}-arc-thr`)!.setAttribute('stroke-dashoffset', (100 - thrPct).toFixed(1));
    document.getElementById(`d${i}-arc-brk`)!.setAttribute('stroke-dashoffset', (100 - brkPct).toFixed(1));

    setText(document.getElementById(`d${i}-spd`)!, d.dnf ? 'OUT' : String(Math.round(spd)));
    setText(document.getElementById(`d${i}-rpm`)!, d.dnf ? '—' : String(Math.round(rpm)));
    setText(document.getElementById(`d${i}-gear`)!, d.dnf ? '—' : gear === 0 ? 'N' : String(gear));

    const drsPill = document.getElementById(`d${i}-drs-pill`)!;
    const showMom = !d.dnf && momActive;
    drsPill.setAttribute('class', showMom ? 'dial-drs mom' : !d.dnf && frontAeroOpen ? 'dial-drs active' : 'dial-drs');
    setText(document.getElementById(`d${i}-drs-txt`)!, showMom ? 'MOM' : 'AERO');

    setText(document.getElementById(`d${i}-lap-cur`)!, d.dnf
      ? 'DNF'
      : carLapElapsed[i] > 0.1
        ? formatLapTime(carLapElapsed[i])
        : '0:00.0');
    const lastLapEl = document.getElementById(`d${i}-lap-last`)!;
    setText(lastLapEl, formatLapTime(carLapStartMs[i]));
    lastLapEl.className =
      d.id === fastestLapDriverId
        ? 'fl-purple'
        : carLapStartMs[i] > 0 && carLapStartMs[i] <= carBestLap[i] + 0.01
          ? 'pb-green'
          : '';

    for (let s = 0; s < 3; s++) {
      const isCur = !d.dnf && carCurSector[i] === s;
      const stCls = carSectorStatus[i][s] !== 'none' ? ` sec-${carSectorStatus[i][s]}` : '';
      document.getElementById(`d${i}-s${s + 1}-row`)!.className = `sec-row${stCls}${isCur ? ' sec-live' : ''}`;
      document.getElementById(`d${i}-s${s + 1}`)!.textContent =
        isCur && carSectorElapsed[i] > 0.2 && carSectors[i][s] === 0
          ? carSectorElapsed[i].toFixed(1)
          : formatSectorTime(carSectors[i][s]);
    }

    const compound = document.getElementById(`d${i}-tel-compound`)!;
    setText(compound, d.tyre[0]);
    compound.title = d.tyre;
    setText(document.getElementById(`d${i}-tel-ers`)!, `${Math.round(d.ersSoc)}%`);
    const telTyreEl = document.getElementById(`d${i}-tel-tyre`)!;
    const tZone = getTyreThermalZone(d.tyre, d.tyreTemp);
    setText(telTyreEl, `${Math.round(d.tyreLife)}%·${Math.round(d.tyreTemp)}°`);
    telTyreEl.className = d.tyreLife < 30 || tZone === 'over' ? 'crit' : d.tyreLife < 55 || tZone === 'hot' ? 'warn' : '';
    setText(document.getElementById(`d${i}-tel-fuel`)!, `${phys.fuelKg.toFixed(0)}kg`);

    // Tab 2 (SET): F1 Manager 3-Column (PACE | FUEL | ERS)
    const setCmpdEl = document.getElementById(`d${i}-set-cmpd`)!;
    setCmpdEl.title = d.tyre;
    setText(setCmpdEl, d.tyre[0]);
    setCmpdEl.className = `set-tyre-mini ${getTyreClass(d.tyre)}`;

    const setTyrePctEl = document.getElementById(`d${i}-set-tyre-pct`)!;
    setText(setTyrePctEl, `${Math.round(d.tyreLife)}%`);
    setTyrePctEl.className = `set-val ${d.tyreLife < 30 ? 'red' : d.tyreLife < 55 ? 'amber' : 'cyan'}`;

    const setTyreTmpEl = document.getElementById(`d${i}-set-tyre-tmp`)!;
    setText(setTyreTmpEl, `${Math.round(d.tyreTemp)}°C`);
    const heat = tZone === 'over' ? 'red' : tZone === 'hot' ? 'amber' : '';
    setTyreTmpEl.className = `set-val ${heat || (tZone === 'cold' ? 'cyan' : '')}`;
    const warnings = cardWarnings[i];
    updateWarning(i, warnings.tyre, heat, `Suhu ban ${heat === 'red' ? 'kritis' : 'tinggi'} ${setTyreTmpEl.textContent}`);

    const paceIdx = PACE_ORDER.indexOf(d.paceMode);
    const paceColor = paceIdx === 0 ? 'c-green' : paceIdx === 1 ? 'c-amber' : 'c-red';
    document.querySelectorAll<HTMLButtonElement>(`#d${i}-pace-seg .dot-pip`).forEach((b, idxDot) => {
      b.className = idxDot === paceIdx ? `dot-pip lit ${paceColor}` : 'dot-pip';
      b.setAttribute('aria-pressed', String(idxDot === paceIdx));
    });
    document.getElementById(`d${i}-pace-lbl`)!.textContent =
      d.paceMode === 'CONSERVE' ? 'CONS' : d.paceMode === 'STANDARD' ? 'STD' : 'PUSH';

    // carLaps is one-based. Count progress only after crossing the start line.
    const progress = hasCrossedLaunchSf[i] ? lapFracFromSf(sceneCtrl.getCarTrackT(i)) : 0;
    const remLaps = Math.max(0, ACTIVE_SESSION_LAPS - Math.max(0, carLaps[i] - 1) - progress);
    const margin = phys.fuelBurnPerLap > 0 ? phys.fuelKg / phys.fuelBurnPerLap - remLaps : null;
    setText(document.getElementById(`d${i}-set-fuel-kg`)!, `${phys.fuelKg.toFixed(1)}kg`);
    const fuelDlEl = document.getElementById(`d${i}-set-fuel-dl`)!;
    const delta = margin === null ? '' : Math.abs(margin).toFixed(1);
    setText(fuelDlEl, margin === null ? '—' : margin === 0 ? '0.0 lap'
      : delta === '0.0' ? (margin > 0 ? '<+0.1 lap' : '>-0.1 lap')
      : `${margin > 0 ? '+' : '-'}${delta} lap`);
    fuelDlEl.className = `set-val ${!margin ? '' : margin > 0 ? 'green' : 'red'}`;
    const fuelLeft = fuelMarginLaps(i, phys.fuelKg);
    updateWarning(i, warnings.fuel, fuelLeft < 0 ? 'red' : '', `Bahan bakar kurang, ${fuelLeft.toFixed(1)} lap`);

    const fuelIdx = FUEL_ORDER.indexOf(d.fuelMode);
    const fuelColor = fuelIdx === 0 ? 'c-green' : fuelIdx === 1 ? 'c-amber' : 'c-red';
    document.querySelectorAll<HTMLButtonElement>(`#d${i}-fuel-seg .dot-pip`).forEach((b, idxDot) => {
      b.className = idxDot === fuelIdx ? `dot-pip lit ${fuelColor}` : 'dot-pip';
      b.setAttribute('aria-pressed', String(idxDot === fuelIdx));
    });
    document.getElementById(`d${i}-fuel-lbl`)!.textContent =
      d.fuelMode === 'CONSERVE' ? 'SAVE' : d.fuelMode === 'BALANCED' ? 'BAL' : 'PUSH';

    (document.getElementById(`d${i}-ers-bar`) as HTMLElement).style.width = `${Math.round(d.ersSoc)}%`;
    const charge = document.getElementById(`d${i}-ers-pct`)!;
    setText(charge, `${Math.round(d.ersSoc)}%`);
    const lowErs = d.ersSoc < 30;
    charge.parentElement!.classList.toggle('low', lowErs);
    updateWarning(i, warnings.ers, lowErs ? 'amber' : '', `ERS rendah ${charge.textContent}`);
    const harvesting = d.ersMode === 'HARVEST' || (d.ersMode === 'BALANCED' && !inStraight);
    const flow = document.getElementById(`d${i}-ers-flow`)!;
    setText(flow, harvesting ? '↑ CHG' : '↓ USE');
    flow.classList.toggle('charging', harvesting);
    const uiErsBucket =
      d.ersMode === 'HARVEST' ? 'HARVEST' : d.ersMode === 'BALANCED' ? 'BALANCED' : 'DEPLOY';
    document.querySelectorAll<HTMLButtonElement>(`#d${i}-ers-seg .ers-m-btn`).forEach((b) => {
      b.classList.toggle('active', b.dataset.val === uiErsBucket);
      b.setAttribute('aria-pressed', String(b.dataset.val === uiErsBucket));
    });
    document.getElementById(`d${i}-ers-lbl`)!.textContent =
      d.ersMode === 'HARVEST'
        ? 'HARV'
        : d.ersMode === 'BALANCED'
          ? 'NEUT'
          : d.ersMode === 'MOM'
            ? 'MOM'
            : 'DEPL';

    // TAC uses classification gaps, independent of Defend permission and ERS eligibility.
    const mobileTac = cornerCards.matches;
    const restriction = mobileTac ? tacticsRestriction(flag) : '';
    const locked = mobileTac && (d.dnf || !!restriction);
    if (mobileTac) {
      const gap = (offset: number) => {
        const rival = sortedAll.find(r => r.position === d.position + offset);
        if (!rival || rival.dnf || d.dnf) return '—';
        return rival.code + ' ' + Math.max(0, offset * (rival.gapSeconds - d.gapSeconds)).toFixed(2) + 's';
      };
      setText(document.getElementById(`d${i}-gaps`)!, `↑ ${gap(-1)}   ↓ ${gap(1)}`);
    }
    document.querySelectorAll<HTMLButtonElement>(`#d${i}-atk-seg .risk-btn`).forEach((b) => {
      b.classList.toggle('active', b.dataset.val === d.tactics.overtake);
      b.setAttribute('aria-pressed', String(b.dataset.val === d.tactics.overtake));
      b.setAttribute('aria-disabled', String(locked));
    });
    document.getElementById(`d${i}-atk-desc`)!.textContent =
      locked ? (d.dnf ? 'DNF' : restriction) : d.tactics.overtake === 'LOW' ? 'SAFE' : d.tactics.overtake === 'MED' ? 'BALANCED' : 'AGGRESSIVE';

    const defBtn = document.getElementById(`d${i}-def-btn`)!;
    defBtn.classList.toggle('active', d.tactics.defend);
    setText(document.getElementById(`d${i}-def-val`)!, mobileTac ? (d.tactics.defend ? 'ON' : 'OFF') : d.tactics.defend ? 'ON · BLOCK' : 'OFF · YIELD');

    const kerbBtn = document.getElementById(`d${i}-kerb-btn`)!;
    kerbBtn.classList.toggle('active', d.tactics.avoidKerbs);
    setText(document.getElementById(`d${i}-kerb-val`)!, d.tactics.avoidKerbs ? (mobileTac ? 'AVOID' : 'AVOID · -W') : 'ATTACK');

    const holdBtn = document.getElementById(`d${i}-hold-btn`)!;
    holdBtn.classList.toggle('active', d.tactics.holdPosition);
    setText(document.getElementById(`d${i}-hold-val`)!, d.tactics.holdPosition ? (mobileTac ? 'HOLD' : 'HOLD POS') : 'FREE');
    for (const button of [defBtn, kerbBtn, holdBtn]) {
      button.setAttribute('aria-pressed', String(button.classList.contains('active')));
    }

    const mateIdx = i === 0 ? 1 : 0;
    const mate = drivers[mateIdx];
    const swapBtn = document.getElementById(`d${i}-swap-btn`) as HTMLButtonElement | null;
    const swapVal = document.getElementById(`d${i}-swap-val`);
    if (swapBtn && swapVal) {
      const isSwapping = d.tactics.swapYieldTo === mateIdx || mate.tactics.swapYieldTo === i;
      const closeEnough = !d.dnf && !mate.dnf && Math.abs(d.gapSeconds - mate.gapSeconds) <= SWAP_RANGE_SEC;
      const isLeadMate = d.position < mate.position;
      swapBtn.classList.toggle('active', isSwapping);
      const unavailable = d.dnf || mate.dnf || (!isSwapping && (!closeEnough || locked));
      swapBtn.disabled = !mobileTac && unavailable;
      swapBtn.setAttribute('aria-disabled', String(unavailable));
      setText(swapVal, mobileTac && (d.dnf || mate.dnf) ? 'DNF'
        : !isSwapping && restriction ? restriction : isSwapping
        ? d.tactics.swapYieldTo === mateIdx
          ? 'YIELDING…'
          : 'PASSING…'
        : !closeEnough
          ? 'TOO FAR'
          : isLeadMate
            ? `LET ${mate.code}`
            : `ASK ${mate.code}`);
    }

    // Tab 4 (PIT): Pirelli Circular Rings, Component Health Bars & Box CTA
    const pitRecEl = document.getElementById(`d${i}-pit-rec`)!;
    const recommendation = wx.recommendedTyre;
    pitRecEl.title = `REC: ${recommendation}`;
    if (!pitRecEl.dataset.held) setText(pitRecEl, pitRecEl.title);
    pitRecEl.className = `pit-rec-tag${recommendation === 'WET' ? ' wet' : recommendation === 'INTER' ? ' inter' : ''}`;

    const isSprintSession = weekend.getMeta().id === 'SPRINT';
    const cmpdOk = isSprintSession || rules.checkMandatoryTyres(d.usedCompounds);
    const cmpdTag = document.getElementById(`d${i}-cmpd-tag`)!;
    setText(cmpdTag, isSprintSession ? 'SPRINT · NO-STOP' : cmpdOk ? '2-CMPD ✓' : '1-CMPD !');
    cmpdTag.className = `cmpd-tag${cmpdOk ? '' : ' warn'}`;

    const mobilePit = cornerCards.matches;
    const pitLocked = d.dnf || pitInfo.phase !== 'NONE';
    if (pitLocked || !mobilePit || tab !== 'pit' || document.getElementById(`drv-quick-${i}`)!.classList.contains('hidden')) {
      pitDraft[i] = null;
    }
    const selected = pitDraft[i] ?? (mobilePit && (pitInfo.requested || pitLocked) && !d.dnf
      ? pitInfo.compound : d.pendingPitCompound);
    const swapPit = document.getElementById('pit-swap-' + i)!;
    setText(swapPit, '⇄ ' + drivers[1 - i].code);
    document.querySelectorAll<HTMLButtonElement>(`#d${i}-pit-cmpds .pp-ring`).forEach((b) => {
      const active = b.dataset.cmpd === selected;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
      b.disabled = mobilePit && pitLocked;
    });
    const setDmgBar = (part: string, val: number, extraWarn = '') => {
      const cls = dmgClass(val);
      const valEl = document.getElementById(`d${i}-dmg-${part}`)!;
      setText(valEl, `${Math.round(val)}%${extraWarn}`);
      valEl.className = cls;
      const barEl = document.getElementById(`d${i}-bar-${part}`) as HTMLElement;
      barEl.style.width = `${Math.round(val)}%`;
      barEl.className = cls;
    };
    setDmgBar('fw', d.damage.frontWing, d.damage.frontWing < 65 ? ' +5.5s' : '');
    setDmgBar('flr', d.damage.floor);
    setDmgBar('pu', d.damage.powerUnit);

    const loss = getLivePitLossSec(d);
    const rejoinP = estimateRejoin(drivers, i, loss, rejoinBuf).position;
    const isRaceNow = weekend.getMeta().kind === 'RACE';
    syncPlanBar(`d${i}-plan`, document.querySelector(`#d${i}-pane-pit .pit-meta-bar`), i as 0 | 1, isRaceNow);
    syncSetPlanStrip(i as 0 | 1, isRaceNow);
    setText(document.getElementById(`d${i}-rejoin`)!, `P${rejoinP}`);

    const pitBtn = document.querySelector<HTMLButtonElement>(`#d${i}-pit-btn`)!;
    pitBtn.classList.toggle('armed', pitInfo.requested && pitInfo.phase === 'NONE');
    pitBtn.disabled = mobilePit && pitLocked;
    if (mobilePit) {
      setText(document.getElementById(`d${i}-rejoin`)!, d.dnf ? '—' : `~${loss.toFixed(1)}s · P${rejoinP}`);
      const action = d.dnf ? 'DNF' : pitInfo.phase === 'BOX' ? `IN BOX ${Math.ceil(pitInfo.timerSec)}s`
        : pitLocked ? pitInfo.phase : flag === 'RED' && ACTIVE_REGULATIONS.pitLane.freeRedFlagTyreChange
          ? 'GANTI' : !pitInfo.requested ? 'BOX' : selected === pitInfo.compound ? 'BATAL BOX' : 'UBAH BOX';
      const label = `${action} ${d.code} · ${pitNames[selected]}`;
      if (pitBtn.ariaLabel !== label) {
        pitBtn.ariaLabel = label;
        pitBtn.innerHTML = pitWheel(selected);
        pitBtn.append(document.createTextNode(label));
      }
      continue;
    }
    pitBtn.removeAttribute('aria-label');
    setText(pitBtn, d.dnf
      ? 'OUT'
      : pitInfo.phase === 'BOX'
        ? `IN BOX · ${Math.ceil(pitInfo.timerSec)}s`
        : pitInfo.phase === 'ENTRY' || pitInfo.phase === 'EXIT'
          ? 'PIT LANE'
          : pitInfo.requested
            ? `CANCEL BOX · ${pitInfo.compound[0]}`
            : `BOX THIS LAP · ${d.pendingPitCompound[0]}`);
  }

  syncStrategyCallout(wx, weekend.getMeta().kind === 'RACE');

  // Red Flag Pit Lane Service Modal (Interactive Free Tyre Change & Damage Repair)
  const rfModal = document.getElementById('redflag-modal')!;
  if (flag === 'RED' && redFlagServiceActive) {
    rfModal.classList.remove('hidden');
    const secLeft = Math.ceil(rules.getRedCountdownSec());
    setText(document.getElementById('rf-countdown')!, rules.isRedTimerHeld()
      ? 'TIMER HELD'
      : `RESTART IN ${secLeft}s`);
    document.getElementById('rf-weather-bar')!.textContent =
      `${wx.country} · ${WX_SHORT[wx.condition]} · ${wx.waterDepthMm.toFixed(1)}mm · REC ${wx.recommendedTyre}`;
    const holdBtn = document.getElementById('rf-hold-btn')!;
    holdBtn.classList.toggle('active', rules.isRedTimerHeld());
    setText(holdBtn, rules.isRedTimerHeld() ? 'TIMER HELD ✓' : 'HOLD TIMER');

    for (let i = 0; i < 2; i++) {
      const dr = drivers[i];
    setText(document.getElementById(`rf-d${i}-name`)!, `${dr.code} #${dr.number}`);
    setText(document.getElementById(`rf-d${i}-pos`)!, dr.dnf ? 'OUT' : `P${dr.position}`);
      setText(document.getElementById(`rf-d${i}-cur`)!, dr.dnf
        ? 'DNF'
        : `${dr.tyre[0]} ${Math.round(dr.tyreLife)}%`);
      document.getElementById(`rf-d${i}-dmg`)!.textContent =
        `FW ${Math.round(dr.damage.frontWing)}% · FLR ${Math.round(dr.damage.floor)}% · PU ${Math.round(dr.damage.powerUnit)}%`;
      document.querySelectorAll<HTMLButtonElement>(`#rf-d${i}-cmpds .pp-ring`).forEach((b) => {
        b.classList.toggle('active', b.dataset.cmpd === rfChoiceCompound[i]);
        b.disabled = dr.dnf;
      });
      const repBtn = document.getElementById(`rf-d${i}-repair`) as HTMLButtonElement;
      repBtn.disabled = dr.dnf;
      repBtn.classList.toggle('active', rfChoiceRepair[i]);
      setText(repBtn, rfChoiceRepair[i] ? 'REPAIR ALL DAMAGE ✓ (FREE)' : 'REPAIR DAMAGE (FREE)');
    }
  } else {
    rfModal.classList.add('hidden');
  }

  const wkMeta = weekend.getMeta();
  const roundInfo = getRound(activeRoundNumber);
  const dayTag = formatSessionDay(roundInfo, wkMeta.id);
  if (__IS_DEV_BUILD__) {
    const devSel = document.getElementById('dev-session-select') as HTMLSelectElement | null;
    if (devSel && devSel.value !== wkMeta.id) devSel.value = wkMeta.id;
    document.querySelectorAll<HTMLButtonElement>('#hq-dev-sessions [data-devsess]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.devsess === wkMeta.id);
    });
  }
  sessionInfoEl.textContent =
    wkMeta.kind === 'RACE'
      ? `${dayTag} · LAP ${Math.min(carLaps[viewedCarIdx], ACTIVE_SESSION_LAPS)}/${ACTIVE_SESSION_LAPS} · ${drivers[viewedCarIdx].code}`
      : `${dayTag} · ${formatClockSec(weekend.getClockSec())} · ${drivers[viewedCarIdx].code}`;
  renderTimedSessionBar();
  renderSetupModal();
  renderSessionEndModal();
  renderPitBroadcastPopup();
  renderFlagBanner();
  renderIncidentReplayPip();
  renderLeaderboard(lastLbRenderMs === 0);
  renderPaddockTelemetry();
}

function renderTimedSessionBar() {
  const bar = document.getElementById('timed-session-bar');
  if (!bar) return;
  const meta = weekend.getMeta();
  if (meta.kind === 'RACE') {
    bar.classList.add('hidden');
    return;
  }
  bar.classList.remove('hidden');
  const tagEl = document.getElementById('tsb-tag')!;
  const tagText = cornerCards.matches && window.innerWidth <= 640
    ? meta.id
    : formatSessionDay(getRound(activeRoundNumber), meta.id);
  setText(tagEl, tagText);
  setText(document.getElementById('tsb-clock')!, formatClockSec(weekend.getClockSec()));

  const updateCarBtn = (id: string, carIdx: 0 | 1) => {
    const btn = document.getElementById(id) as HTMLButtonElement | null;
    if (!btn) return;
    const code = drivers[carIdx].code;
    let phaseKey: string;
    let statusText: string;
    let actionText: string;
    let disabled: boolean;
    let cls: string;
    if (weekend.isEliminated(carIdx)) {
      phaseKey = 'ELIM';
      statusText = 'ELIM';
      actionText = 'OUT';
      disabled = true;
      cls = 'tsb-btn tsb-car-btn';
    } else {
      const inGar = sceneCtrl.isCarInGarage(carIdx);
      const pit = sceneCtrl.getPitInfo(carIdx);
      const runPhase = weekend.getRunPhase(carIdx);
      if (pit.phase === 'GARAGE_EXIT' || pit.phase === 'EXIT') {
        phaseKey = 'EXITING';
        statusText = 'OUTLAP';
        actionText = 'EXIT';
        disabled = true;
        cls = 'tsb-btn tsb-car-btn cyan busy';
      } else if (pit.phase === 'GARAGE_ENTRY' || pit.phase === 'ENTRY' || pit.phase === 'BOX') {
        phaseKey = 'ENTERING';
        statusText = 'INLAP';
        actionText = 'BOX';
        disabled = true;
        cls = 'tsb-btn tsb-car-btn amber busy';
      } else if (inGar) {
        phaseKey = 'GARAGE';
        statusText = 'IN GARAGE';
        actionText = 'OUT';
        disabled = false;
        cls = 'tsb-btn tsb-car-btn cyan';
      } else if (pit.requested) {
        phaseKey = 'INLAP';
        statusText = 'INLAP';
        actionText = 'IN';
        disabled = true;
        cls = 'tsb-btn tsb-car-btn amber busy';
      } else if (runPhase === 'FLYING') {
        phaseKey = 'FLYING';
        statusText = 'FLYING';
        actionText = 'BOX';
        disabled = false;
        cls = 'tsb-btn tsb-car-btn green';
      } else if (runPhase === 'INLAP') {
        phaseKey = 'INLAP';
        statusText = 'INLAP';
        actionText = 'BOX';
        disabled = false;
        cls = 'tsb-btn tsb-car-btn amber';
      } else {
        phaseKey = 'OUTLAP';
        statusText = 'OUTLAP';
        actionText = 'BOX';
        disabled = false;
        cls = 'tsb-btn tsb-car-btn out';
      }
    }
    if (btn.disabled !== disabled) btn.disabled = disabled;
    if (btn.className !== cls) btn.className = cls;
    if (btn.dataset.phase !== phaseKey) btn.dataset.phase = phaseKey;
    const codeEl = btn.querySelector<HTMLElement>('.tsb-code');
    const stEl = btn.querySelector<HTMLElement>('.tsb-st');
    const actEl = btn.querySelector<HTMLElement>('.tsb-act');
    if (codeEl && stEl && actEl) {
      setText(codeEl, code);
      setText(stEl, statusText);
      setText(actEl, actionText);
    } else {
      setText(btn, `${code} ${statusText} ${actionText}`);
    }
    const label = `${code} · ${statusText} · ${actionText}`;
    if (btn.title !== label) btn.title = label;
    if (btn.ariaLabel !== label) btn.ariaLabel = label;
  };
  updateCarBtn('tsb-ver-btn', 0);
  updateCarBtn('tsb-nor-btn', 1);

  const setupBtn = document.getElementById('tsb-setup-btn') as HTMLButtonElement | null;
  if (setupBtn) {
    const activeDrv: 0 | 1 = viewedCarIdx === 1 ? 1 : 0;
    const pct = Math.round(weekend.getSetupState(activeDrv).confidencePct);
    const unlocked = weekend.isSetupUnlocked();
    setupBtn.disabled = !unlocked;
    const icoEl = setupBtn.querySelector<HTMLElement>('.tsb-ico');
    const lblEl = setupBtn.querySelector<HTMLElement>('.tsb-lbl');
    const pctEl = setupBtn.querySelector<HTMLElement>('.tsb-pct');
    if (icoEl && lblEl && pctEl) {
      setText(icoEl, unlocked ? '⚙' : '🔒');
      setText(lblEl, unlocked ? 'Setup' : 'Parc Fermé');
      setText(pctEl, unlocked ? `${pct}%` : '');
    } else {
      setText(setupBtn, unlocked ? `⚙ Setup ${pct}%` : '🔒 Parc Fermé');
    }
    const sLabel = unlocked ? `Setup Confidence ${pct}%` : 'Parc Fermé (setup terkunci)';
    if (setupBtn.title !== sLabel) setupBtn.title = sLabel;
    if (setupBtn.ariaLabel !== sLabel) setupBtn.ariaLabel = sLabel;
  }
}

// ===== TASK-10: FIA Tyre Allocation & Mandatory Tyre Return helpers =====
function getPlayerTyreCarIdxs(): number[] {
  const idxs = drivers.map((d, i) => (d.isPlayer ? i : -1)).filter((i) => i >= 0);
  if (idxs.length > 0) return idxs;
  return drivers.length >= 2 ? [0, 1] : [0];
}

function tyreMadeQ3Check(): (carIdx: number) => boolean {
  return (carIdx: number) => {
    const pos = weekend.getLockedPos(carIdx);
    return pos >= 1 && pos <= 10;
  };
}

/**
 * Pasang set ban untuk satu mobil pada sesi berjalan. Bila tidak ada set tersisa (mis. dev jump
 * ekstrem), fallback ke set sintetis 100% agar simulasi tidak macet.
 */
function mountTyreForCar(
  carIdx: number,
  sessionId: WeekendSessionId,
  recommendedTyre: string | null | undefined,
  preferredDry: TyreCompound,
  honorSelection = true,
  persist = true,
): TyreSet {
  const isWet = isWetTrackFromRecommended(recommendedTyre);
  const requiredDry = getRequiredCompoundForSession(sessionId, isWet);
  const effectivePreferred = requiredDry ?? preferredDry;
  const set = mountBestForSession(tyreAllocation, carIdx, sessionId, {
    recommendedTyre,
    isWet,
    preferCompounds: [effectivePreferred],
    honorSelection,
  });
  if (persist) saveSlotTyreAllocation(tyreAllocation);
  if (set) return set;
  return {
    id: `fallback-C${carIdx + 1}`,
    compound: isWet ? (recommendedTyre === 'WET' ? 'WET' : 'INTER') : effectivePreferred,
    lifePct: 100,
    fresh: true,
    status: 'MOUNTED',
    usedInSessions: [],
  };
}

/** Catat pemakaian set (scrubbed 92–96%), lalu AI langsung menjalani mandatory return. */
function commitTyreSessionEnd(sessionId: WeekendSessionId) {
  const livesByCar: Record<number, number> = {};
  for (let i = 0; i < drivers.length; i++) {
    if (drivers[i].isPlayer) livesByCar[i] = drivers[i].tyreLife;
  }
  const usedByCar = (carIdx: number) =>
    carLaps[carIdx] > 0 ||
    Number.isFinite(weekend.getBestLap(carIdx)) ||
    weekend.getRunPhase(carIdx) !== 'GARAGE';
  commitSessionUsage(tyreAllocation, sessionId, { livesByCar, usedByCar });
  if (getReturnRule(sessionId, tyreAllocation.isSprint)) {
    const aiCarIdxs = drivers
      .map((d, i) => ({ d, i }))
      .filter((x) => !x.d.isPlayer)
      .map((x) => x.i);
    if (aiCarIdxs.length > 0) {
      applyMandatoryReturns(tyreAllocation, sessionId, {
        carIdxs: aiCarIdxs,
        madeQ3: tyreMadeQ3Check(),
        auto: true,
      });
    }
  }
  saveSlotTyreAllocation(tyreAllocation);
}

/**
 * Dipanggil tepat sebelum sesi ditinggalkan: selesaikan mandatory return pemain yang belum
 * ditekan (default Auto-Return Most Worn) supaya inventaris selalu konsisten.
 */
function finalizeTyreReturnsForSession(sessionId: WeekendSessionId) {
  commitTyreSessionEnd(sessionId);
  const playerIdxs = getPlayerTyreCarIdxs();
  const outcomes = autoReturnMostWorn(tyreAllocation, sessionId, {
    carIdxs: playerIdxs,
    madeQ3: tyreMadeQ3Check(),
  });
  if (outcomes.some((o) => o.applied)) saveSlotTyreAllocation(tyreAllocation);
}

// ===== TASK-24: Fast Session Simulation helpers (headless, fisika `f1Physics`) =====
/** Mobil peserta `⚡ Simulate` — semua field sama dengan input fisika loop 3D. */
function fastSimCars(active: (carIdx: number) => boolean, paceScaleForAi = 1): FastSimCar[] {
  const st = getCareerState();
  syncCarForm();
  const meta = weekend.getMeta();
  return drivers.map((d, i) => {
    const wet = weather.getWetTyreFactor(d.tyre);
    const progress = d.dbId ? st.driverProgression[d.dbId] : undefined;
    const paceMode: PaceMode = meta.kind === 'RACE' ? 'STANDARD' : 'PUSH';
    return {
      carIdx: i,
      active: active(i),
      isPlayer: d.isPlayer,
      teamShort: d.teamShort,
      code: d.code,
      skill: progress ? progress.pace / 100 : d.personality.skill,
      wetSkill: progress?.wetSkill,
      gridSlot: Math.max(0, d.gridPosition - 1),
      paceMode,
      fuelMode: 'BALANCED',
      setupPaceBonusFactor: weekend.getSetupPaceBonusFactor(i),
      rdPaceBonusFactor: gameMenu?.getRdPaceBonusFactor(i) ?? 1,
      paceScale: carForm[i] * (d.isPlayer ? 1 : paceScaleForAi),
      carPerf: d.isPlayer ? gameMenu?.getCarPerformanceProfile(i) : st.rivalTeamRatings[d.teamShort],
      puWearPct: d.isPlayer ? getCarPuWearPct(st, i === 1 ? 1 : 0) : aiPowerUnit(st, d.teamShort).remainingPct,
      consistency: d.personality.consistency,
      racePlan: aiRacePlans[i],
      tyre: d.tyre,
      tyreLife: d.tyreLife,
      confidenceScore: preparedScore(i),
      adaptability: progress?.adaptability,
      smoothness: progress?.smoothness,
      damage: d.damage,
      dnf: meta.kind === 'RACE' && d.dnf,
      wetSpeedMult: wet.speedMult,
      wetWearMult: wet.wearMult,
      wetTempBias: wet.tempBias,
    };
  });
}

function fastSimRequest(
  kind: FastSimRequest['kind'],
  sessionId: WeekendSessionId,
  cars: FastSimCar[],
  durationSec: number,
  raceLaps: number,
  lapsDone?: number[],
): FastSimRequest {
  const st = getCareerState();
  const wx = weather.getSnapshot(1);
  return {
    sessionId,
    kind,
    seed: `${st.seasonYear}:${activeRoundNumber}:${sessionId}:${kind}`,
    refLapSec: activeCircuit.refLapSec,
    trackLengthM: activeCircuit.lengthM,
    pitLossSec: getPitLossSec(activeRoundNumber, activeCircuit),
    durationSec,
    raceLaps,
    requireTwoCompounds: kind === 'RACE' && sessionId === 'RACE',
    isSprint: sessionId === 'SPRINT',
    waterDepthMm: wx.waterDepthMm,
    trackTempC: wx.trackTempC,
    airTempC: wx.airTempC,
    climateKey: activeCircuit.climateKey,
    cars,
    lapsDone,
    onPracticeStop(i) {
      getPracticeCar(i)?.tuneFromFeedback();
      return weekend.getSetupPaceBonusFactor(i);
    },
  };
}

/** A car that ran out of time gets the lap the simulation gives it, not a random one. */
function estimateTimedLap(carIdx: number): number {
  const cars = fastSimCars((i) => i === carIdx);
  const id = weekend.getMeta().id;
  return simulateTimedSession(fastSimRequest('QUALIFYING', id, cars, 30, 0)).entries[carIdx].bestLapSec;
}

/** Tyre sets a car can still fit during the race, per compound. */
function tyreStock(carIdx: number): Partial<Record<TyreCompound, number>> {
  const stock: Partial<Record<TyreCompound, number>> = { SOFT: 0, MEDIUM: 0, HARD: 0, INTER: 0, WET: 0 };
  for (const s of getDriverInventory(tyreAllocation, carIdx)?.sets ?? []) {
    if (s.status === 'AVAILABLE' && s.lifePct >= 14) stock[s.compound] = (stock[s.compound] ?? 0) + 1;
  }
  return stock;
}

/** Terapkan best lap `⚡ Simulate` ke ranking timed session (identik dengan tombol Sim sisa sesi 3D). */
function applyTimedSessionRankingFromBestLaps() {
  for (let i = 0; i < drivers.length; i++) {
    const best = weekend.getBestLap(i);
    if (Number.isFinite(best) && best > 0) {
      carBestLap[i] = best;
      carLapStartMs[i] = best;
      if (best < fastestLapSec) {
        fastestLapSec = best;
        fastestLapDriverId = i;
      }
    }
  }
  const ranked = [...drivers]
    .map((d) => ({
      d,
      score: weekend.isEliminated(d.id)
        ? -100000 - (weekend.getLockedPos(d.id) || 99)
        : Number.isFinite(weekend.getBestLap(d.id))
          ? -weekend.getBestLap(d.id)
          : -5000 - d.id,
    }))
    .sort((a, b) => b.score - a.score);
  const p1Best = weekend.getBestLap(ranked[0].d.id);
  ranked.forEach((r, idx) => {
    r.d.position = idx + 1;
    const b = weekend.getBestLap(r.d.id);
    r.d.gapSeconds = idx === 0 || !Number.isFinite(b) || !Number.isFinite(p1Best) ? 0 : Math.max(0.001, b - p1Best);
  });
}

/**
 * TASK-24: `⚡ Simulate FP1/FP2/FP3` & `⚡ Sim Remainder of Session` (headless, fisika `f1Physics`).
 * Best lap direkam lewat `weekend.recordTimedLapDirect`, penutupan sesi + eliminasi Q1/Q2/Q3 lewat
 * `weekend.stepTimedSession` (dt besar → `finalizeTimedSession`), lalu pemakaian ban & mandatory return
 * diselesaikan dengan jalur yang sama seperti 3D (`commitTyreSessionEnd` + `finalizeTyreReturnsForSession`).
 */
function runFastTimedSession(mode: 'SESSION' | 'REMAINDER'): string {
  const meta = weekend.getMeta();
  if (meta.kind === 'RACE') return '⚡ Sesi balapan memakai tombol SIMULATE SPRINT / RACE.';
  if (!raceSessionStarted) {
    raceSessionStarted = true;
    const st = getCareerState();
    const fp1Res = processFp1RookieSession(st);
    if (fp1Res.ok) saveCareerState(st);
    startWeekendSession();
  }
  const metaNow = weekend.getMeta();
  for (let i = 0; i < drivers.length; i++) {
    if (!weekend.isEliminated(i)) weekend.startCarRun(i, metaNow.kind === 'QUALIFYING' ? 1 : 2);
  }
  const duration = Math.max(30, mode === 'REMAINDER' ? weekend.getClockSec() : metaNow.durationSec);
  const cars = fastSimCars((i) => !weekend.isEliminated(i));
  const res = simulateTimedSession(fastSimRequest(metaNow.kind, metaNow.id, cars, duration, 0));
  for (const e of res.entries) {
    if (!e.active || !Number.isFinite(e.bestLapSec) || e.bestLapSec <= 0) continue;
    weekend.recordTimedLapDirect(e.carIdx, e.bestLapSec, activeCircuit.refLapSec * 0.8);
    if (drivers[e.carIdx]) drivers[e.carIdx].tyreLife = Math.max(5, e.tyreLife);
  }
  for (let i = 0; i < 2; i++) getPracticeCar(i)?.tuneFromFeedback();
  // dt besar → clock 0 → finalizeTimedSession (eliminasi + grid lock) tanpa lap acak tambahan.
  weekend.stepTimedSession(
    weekend.getClockSec() + 1,
    drivers,
    weather.getSnapshot(1),
    drivers.map(() => true),
    () => {},
    () => {},
  );
  commitTyreSessionEnd(metaNow.id);
  finalizeTyreReturnsForSession(metaNow.id);
  applyTimedSessionRankingFromBestLaps();
  sessionEndModalShown = true;
  sessionEndModalOpen = true;
  syncUI();
  const p1 = drivers.find((d) => d.position === 1);
  const report =
    `${metaNow.id} ⚡ SIM (${mode === 'REMAINDER' ? 'sisa sesi' : 'penuh'}) · ${res.entries.filter((e) => e.active).length} mobil · ` +
    `P1 ${p1?.code ?? '-'} ${Number.isFinite(res.fastestLapSec) ? res.fastestLapSec.toFixed(3) : '-'}s · ` +
    `${Math.round(res.elapsedMs)} ms · ban & mandatory return tersimpan`;
  addEngineerLog(report, 'info');
  showToast(`${metaNow.id} SIMULATED · P1 ${p1?.code ?? '-'}`, 'info', 2400);
  return report;
}

/** `⚡ Simulate Qualifying` penuh: Q1 → Q2 → Q3 (atau SQ1 → SQ2 → SQ3) dalam satu klik. */
function runFastQualifyingFull(): string {
  const parts: string[] = [];
  if (weekend.getMeta().kind !== 'QUALIFYING') return '⚡ Simulate Qualifying hanya tersedia pada sesi kualifikasi.';
  if (!raceSessionStarted) {
    raceSessionStarted = true;
    startWeekendSession();
  }
  for (let guard = 0; guard < 4; guard++) {
    const meta = weekend.getMeta();
    if (meta.kind !== 'QUALIFYING') break;
    parts.push(runFastTimedSession('SESSION'));
    const schedule = weekend.getSchedule();
    const remains = schedule.slice(weekend.getStageIndex() + 1).some((s) => s.kind === 'QUALIFYING');
    if (!remains) break;
    finalizeTyreReturnsForSession(meta.id);
    const nextMeta = weekend.advanceToNextSession();
    if (nextMeta.kind !== 'QUALIFYING') break;
    sessionEndModalOpen = false;
    sessionEndModalShown = false;
    startWeekendSession(nextMeta.id);
  }
  const grid = raceStartingGrid().slice(0, 3).map((i) => drivers[i]?.code ?? '-');
  const report = `${parts.map((p) => p.split(' · ')[0]).join(' → ')} · pole ${grid[0] ?? '-'} · top3 ${grid.join(' / ')}`;
  addEngineerLog(`QUALIFYING ⚡ SIM · ${report}`, 'info');
  return report;
}

/** Kerusakan deterministik untuk mobil yang crash di `⚡ Simulate` (dipakai `applyPostRaceCarDamage`). */
function crashDamageFor(carIdx: number): CarDamageState {
  const base = 40 + ((carIdx * 7) % 15);
  return {
    frontWing: base,
    floor: base + 18,
    sidepods: base + 26,
    rearWing: base + 12,
    suspension: base + 8,
    powerUnit: 92,
  };
}

/**
 * TASK-24: `⚡ Simulate Sprint / Race` + `⚡ Sim Remainder` (dari tengah balapan 3D).
 * Hasil balapan masuk lewat jalur resmi 3D: `gameMenu.recordRaceResult` / `recordSprintResult`
 * (poin, heat grey-area, target pre-race, Board, sponsor, keausan PU, kerusakan + spare part).
 */
function runFastRace(remainder: boolean): string {
  const meta = weekend.getMeta();
  if (rules.getFlag() === 'CHEQUERED') return 'Hasil sesi sudah dicatat.';
  // Never restart a race that is already running in 3D.
  remainder ||= meta.kind === 'RACE' && raceSessionStarted && carLaps.some((l) => l > 1);
  if (remainder && meta.kind !== 'RACE') return '⚡ Sim Remainder balapan hanya tersedia saat balapan 3D sedang berjalan.';
  const raceIdx = weekend.getSchedule().findIndex((s) => s.id === 'RACE');
  const raceMeta = meta.kind === 'RACE' ? meta : raceIdx >= 0 ? weekend.getSchedule()[raceIdx] : null;
  if (!raceMeta) return 'Kalender weekend tidak memiliki sesi balapan.';
  const wx = weather.getSnapshot(1);
  const isSprintRace = raceMeta.id === 'SPRINT';
  const totalLaps = isSprintRace
    ? computeSprintLaps(activeCircuit.lengthM, ACTIVE_REGULATIONS)
    : GP_TOTAL_LAPS;

  if (meta.kind !== 'RACE') {
    weekend.jumpToRace();
    syncActiveSessionLaps();
    // Grid + ban start identik `startWeekendSession('RACE')`, tetapi runtime 3D tidak dinyalakan.
    const gridOrder = raceStartingGrid();
    gridOrder.forEach((carIdx, rankIdx) => {
      drivers[carIdx].gridPosition = rankIdx + 1;
    });
    planRaceForAllCars(raceMeta.id);
    for (let i = 0; i < drivers.length; i++) {
      const d = drivers[i];
      const preferred: TyreCompound = isSprintRace ? 'MEDIUM' : aiRacePlans[i].startCompound;
      const mounted = mountTyreForCar(i, raceMeta.id, wx.recommendedTyre, preferred, true, false);
      d.tyre = mounted.compound;
      d.pendingPitCompound = mounted.compound;
      d.tyreLife = mounted.lifePct;
      d.usedCompounds = [mounted.compound];
      d.damage = fullDamage();
      d.dnf = false;
      d.dsq = false;
      d.inPit = false;
      d.pitRequested = false;
      d.position = d.gridPosition;
      d.gapSeconds = 0;
    }
    saveSlotTyreAllocation(tyreAllocation);
  }

  const cars = fastSimCars(() => true);
  const lapsDone = remainder
    ? drivers.map((_, i) => (hasCrossedLaunchSf[i] ? Math.max(0, carLaps[i] - 1) : 0))
    : undefined;
  cars.forEach((c, i) => {
    c.stock = tyreStock(i);
    const plan = i < 2 ? getLivePlan(i as 0 | 1) : null;
    if (plan) c.plan = plan.stints.slice(planStintIdx[i]);
    if (!remainder) return;
    // Each car goes on from exactly where it is, so the gaps carry over by themselves.
    const frac = lapFracFromSf(sceneCtrl.getCarTrackT(i));
    c.startDistM = (hasCrossedLaunchSf[i] ? frac : frac - 1) * activeCircuit.lengthM;
    c.fuelKg = physics.getCar(i).fuelKg;
    c.usedCompounds = drivers[i].usedCompounds;
  });
  const req = fastSimRequest('RACE', raceMeta.id, cars, 0, totalLaps, lapsDone);
  const nowLap = remainder ? Math.min(totalLaps, Math.max(...carLaps)) : 1;
  const ahead = buildWeatherProfileFromSystem(totalLaps - nowLap + 1, activeCircuit.refLapSec, (lap) =>
    weather.getSnapshot(lap + nowLap - 1));
  req.weatherByLap = [...Array.from({ length: nowLap - 1 }, () => ahead[0]), ...ahead];
  const res = simulateRaceSession(req);
  if (isSprintRace) {
    // Sets used in the Sprint are gone for the Grand Prix.
    for (const e of res.entries) for (const c of e.usedCompounds) {
      if (!cars[e.carIdx].usedCompounds?.includes(c) && c !== cars[e.carIdx].tyre) mountPitSet(tyreAllocation, e.carIdx, c);
    }
    saveSlotTyreAllocation(tyreAllocation);
  }
  const timeOf = (e: FastSimEntry) => e.totalTimeSec;
  const sorted = [...res.entries].sort((a, b) => {
    if (a.dnf !== b.dnf) return a.dnf ? 1 : -1;
    return timeOf(a) - timeOf(b);
  });
  const leader = sorted.find((e) => !e.dnf) ?? sorted[0];
  const leaderTime = leader ? timeOf(leader) : 0;
  for (const e of res.entries) {
    if (Number.isFinite(e.bestLapSec)) {
      carBestLap[e.carIdx] = e.bestLapSec;
      carLapStartMs[e.carIdx] = e.bestLapSec;
    }
  }
  sorted.forEach((e, idx) => {
    const d = drivers[e.carIdx];
    if (!d) return;
    d.position = idx + 1;
    d.dnf = e.dnf;
    d.dsq = false;
    d.gapSeconds = e.dnf ? 999 : Math.max(0, timeOf(e) - leaderTime);
    d.tyreLife = Math.max(5, e.tyreLife);
    d.tyre = e.finalCompound;
    d.usedCompounds = remainder ? [...new Set([...d.usedCompounds, ...e.usedCompounds])] : e.usedCompounds;
    carLaps[e.carIdx] = 1 + (lapsDone?.[e.carIdx] ?? 0) + e.lapsRun;
    if (e.crashed) d.damage = crashDamageFor(e.carIdx);
  });
  fastestLapSec = res.fastestLapSec;
  fastestLapDriverId = res.fastestCarIdx;
  // One finish path for 3D, full simulation and simulation of the remaining laps.
  raceSessionStarted = true;
  rules.triggerFlag('CHEQUERED');
  const podium = sorted
    .filter((e) => !e.dnf && !drivers[e.carIdx]?.dsq)
    .slice(0, 3)
    .map((e) => drivers[e.carIdx]?.code ?? '-')
    .join(' / ');
  const report =
    `${raceMeta.id} ⚡ SIM (${remainder ? 'sisa balapan 3D' : `${totalLaps} lap`}) · podium ${podium} · ` +
    `FL ${Number.isFinite(res.fastestLapSec) ? res.fastestLapSec.toFixed(3) : '-'}s · ` +
    `${sorted.filter((e) => e.dnf).length} DNF · ${Math.round(res.elapsedMs)} ms · poin, PU wear & spare part diproses`;
  addEngineerLog(report, 'info');
  showToast(`${raceMeta.id} SIMULATED · P1 ${drivers[sorted[0]?.carIdx ?? 0]?.code ?? '-'}`, 'purple', 3000);
  return report;
}

/**
 * TASK-24: satu hari Pre-Season Testing Bahrain (`Aero Correlation` / `Long-Run Tyre` / `PU Check` / `Glory Run`).
 * Lap bersih nyata dikreditkan `PracticeCar.finishLap` (familiaritas), AI memakai sandbagging 0.982,
 * lalu `applyPreSeasonTestDay` mencatat hari + membongkar Correlation Bug lebih awal.
 */
function runFastPreSeasonTestDay(program: PreSeasonProgram): string {
  const st = getCareerState();
  const day = preSeasonTestDay(st);
  if (!day) {
    return 'PRE-SEASON TESTING tidak aktif — nyalakan toggle di Hub Settings (Home) atau tunggu jendela H-3 s.d. H-1 GP pembuka.';
  }
  if (day.done) return `Pre-Season Testing Day ${day.day}/3 sudah dijalankan musim ini.`;
  if (raceSessionStarted) {
    return 'Pre-Season Testing hanya bisa dijalankan sebelum race weekend dibuka (selesai weekend → lanjut ke ronde berikutnya).';
  }
  const meta = PRE_SEASON_PROGRAMS.find((p) => p.id === program) ?? PRE_SEASON_PROGRAMS[0];
  for (let i = 0; i < drivers.length; i++) {
    const d = drivers[i];
    // Tes pramusim tidak menyentuh alokasi ban FIA race weekend.
    d.tyre = program === 'GLORY_RUN' ? 'SOFT' : i % 2 === 0 ? 'MEDIUM' : 'HARD';
    d.tyreLife = 100;
    d.dnf = false;
    d.dsq = false;
    d.damage = fullDamage();
    weekend.startCarRun(i, 2);
  }
  const cars = fastSimCars(() => true, 0.982);
  const req = fastSimRequest('PRACTICE', 'FP1', cars, meta.durationSec, 0);
  req.seed = `preseason:${st.seasonYear}:${day.day}:${meta.id}`;
  const res = simulateTimedSession(req);
  for (let i = 0; i < drivers.length; i++) weekend.notifyEnteredGarage(i);
  const outcome = applyPreSeasonTestDay(st, program, res);
  if (outcome.ok) saveCareerState(st);
  syncUI();
  addEngineerLog(outcome.message, 'info');
  if (!outcome.ok) return outcome.message;
  const cleanCars = res.entries.filter((e) => e.carIdx <= 1 && Number.isFinite(e.bestLapSec)).length;
  return `${outcome.message} · ${cleanCars}/2 mobil pemain mencatat lap bersih (familiaritas nyata) · ${Math.round(res.elapsedMs)} ms`;
}

function tyreEsc(v: string): string {
  return v
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const TYRE_COMPOUND_VISUAL_ORDER: Record<TyreCompound, number> = {
  SOFT: 0,
  MEDIUM: 1,
  HARD: 2,
  INTER: 3,
  WET: 4,
};

const TYRE_COMPOUND_COLORS: Record<TyreCompound, string> = {
  SOFT: '#fb7185',
  MEDIUM: '#facc15',
  HARD: '#e5e7eb',
  INTER: '#34d399',
  WET: '#38bdf8',
};

function tyreChipStyle(set: TyreSet, active: boolean, kind: 'return' | 'mount'): string {
  const accent = kind === 'return' ? '#f59e0b' : TYRE_COMPOUND_COLORS[set.compound];
  const bg = active
    ? kind === 'return'
      ? 'rgba(245,158,11,.28)'
      : 'rgba(34,211,238,.24)'
    : 'rgba(15,23,42,.82)';
  const border = active ? accent : kind === 'return' ? 'rgba(148,163,184,.45)' : `${accent}88`;
  const color = active ? '#f8fafc' : kind === 'return' ? '#cbd5e1' : '#e2e8f0';
  return `padding:4px 8px;border-radius:8px;border:1px solid ${border};background:${bg};color:${color};font-size:11px;line-height:1.25;cursor:pointer;margin:2px;white-space:nowrap;`;
}

function tyreSetShortLabel(set: TyreSet): string {
  return `${set.compound[0]} ${Math.round(set.lifePct)}% · ${set.fresh ? 'FRESH' : 'SCRUBBED'}`;
}

function renderTyreAllocationPanelHtml(
  mode: 'session-end' | 'hub',
  finishedSessionId?: WeekendSessionId,
): string {
  const playerIdxs = getPlayerTyreCarIdxs();
  if (playerIdxs.length === 0) return '';
  const isSprint = tyreAllocation.isSprint;
  const totalStart = getSlickTotal(isSprint);
  const targetAfterPractice = getPostPracticeSlickTarget(isSprint);
  const schedule = weekend.getSchedule();
  const stageIdx = weekend.getStageIndex();
  const currentMeta = weekend.getMeta();
  const madeQ3 = tyreMadeQ3Check();
  const finishedId = mode === 'session-end' ? finishedSessionId : undefined;
  const returnRule = finishedId ? getReturnRule(finishedId, isSprint) : null;
  const nextMeta = mode === 'session-end' ? schedule[stageIdx + 1] ?? null : currentMeta;
  const mountSession =
    nextMeta &&
    (nextMeta.kind === 'QUALIFYING' || nextMeta.kind === 'RACE') &&
    (mode === 'session-end' || !weekend.isSessionFinished())
      ? nextMeta
      : null;

  const pendingPlayerIdxs =
    finishedId && returnRule
      ? playerIdxs.filter(
          (idx) =>
            isReturnEligible(finishedId, idx, madeQ3) &&
            !isReturnApplied(tyreAllocation, finishedId, idx),
        )
      : [];

  const autoBtn =
    pendingPlayerIdxs.length > 0
      ? `<button type="button" data-tyre-action="auto-return" data-tyre-car="${pendingPlayerIdxs[0]}" data-tyre-target="${finishedId ?? ''}" style="padding:5px 10px;border-radius:8px;border:1px solid #f59e0b;background:rgba(245,158,11,.24);color:#fef3c7;font-size:11px;font-weight:700;cursor:pointer;letter-spacing:.02em;">⚡ AUTO-RETURN MOST WORN</button>`
      : '';

  const carBlocks = playerIdxs
    .map((carIdx) => {
      const inv = getDriverInventory(tyreAllocation, carIdx);
      if (!inv) return '';
      const drv = drivers[carIdx];
      const counts = countSetsByCompound(inv, false);
      const slick = countSlickRemaining(inv);
      const parts: string[] = [];
      parts.push(
        `<div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:6px;">
          <strong style="color:#f8fafc;font-size:12px;">${tyreEsc(inv.label)} · ${tyreEsc(drv?.code ?? '—')}</strong>
          <span style="color:#93c5fd;font-size:11px;">Slick ${slick}/${totalStart} (S ${counts.SOFT} · M ${counts.MEDIUM} · H ${counts.HARD}) · Inter ${counts.INTER} · Wet ${counts.WET} · target pasca-FP ${targetAfterPractice}</span>
        </div>`,
      );

      let pendingThisCar = false;
      if (finishedId && returnRule) {
        const eligible = isReturnEligible(finishedId, carIdx, madeQ3);
        if (!eligible) {
          parts.push(
            `<div style="margin-top:4px;color:#94a3b8;font-size:11px;">${finishedId}: tidak lolos ${finishedId} → set Soft boleh disimpan untuk Race.</div>`,
          );
        } else if (isReturnApplied(tyreAllocation, finishedId, carIdx)) {
          const records = getReturnRecords(tyreAllocation, finishedId, carIdx);
          const returnedSets = records
            .flatMap((r) => r.setIds)
            .map((id) => getSetById(tyreAllocation, carIdx, id))
            .filter((s): s is TyreSet => Boolean(s));
          const returnedTxt =
            returnedSets.length > 0
              ? returnedSets.map((s) => tyreSetShortLabel(s)).join(', ')
              : 'tidak ada set tersisa';
          parts.push(
            `<div style="margin-top:4px;color:#86efac;font-size:11px;">✅ Wajib kembali ${finishedId} selesai: ${tyreEsc(returnedTxt)}</div>`,
          );
        } else {
          pendingThisCar = true;
          const returnable = getReturnableSets(tyreAllocation, carIdx, finishedId, madeQ3);
          const targetCount = Math.min(returnRule.count, returnable.length);
          const draft = getReturnDraft(tyreAllocation, finishedId, carIdx);
          const suggested = returnable.slice(0, targetCount);
          const suggestedTxt =
            suggested.length > 0
              ? suggested.map((s) => tyreSetShortLabel(s)).join(', ')
              : '—';
          const chips = returnable
            .map((set) => {
              const active = draft.includes(set.id);
              return `<button type="button" data-tyre-action="toggle-return" data-tyre-car="${carIdx}" data-tyre-set="${tyreEsc(set.id)}" data-tyre-target="${finishedId}" title="Klik untuk pilih/kembalikan set ${tyreEsc(set.id)}" style="${tyreChipStyle(set, active, 'return')}">${tyreEsc(tyreSetShortLabel(set))}</button>`;
            })
            .join('');
          const confirmBtn =
            targetCount > 0
              ? `<button type="button" data-tyre-action="confirm-return" data-tyre-car="${carIdx}" data-tyre-target="${finishedId}" ${draft.length < targetCount ? 'disabled' : ''} style="padding:4px 9px;border-radius:8px;border:1px solid #22c55e;background:rgba(34,197,94,.2);color:#dcfce7;font-size:11px;font-weight:700;cursor:${draft.length < targetCount ? 'not-allowed' : 'pointer'};opacity:${draft.length < targetCount ? '.45' : '1'};margin:2px;">KONFIRMASI KEMBALIKAN (${draft.length}/${targetCount})</button>`
              : '';
          parts.push(
            `<div style="margin-top:4px;color:#fcd34d;font-size:11px;">⏳ Wajib kembalikan <b>${targetCount}</b> set setelah ${finishedId} · ${tyreEsc(returnRule.label)}. Saran most worn: ${tyreEsc(suggestedTxt)}</div>
            <div style="margin-top:3px;display:flex;flex-wrap:wrap;align-items:center;">${chips}${confirmBtn}</div>`,
          );
          if (targetCount === 0) {
            parts.push(
              `<div style="margin-top:2px;color:#94a3b8;font-size:11px;">Tidak ada set memenuhi syarat (mis. Soft habis) — tekan Auto-Return untuk menandai selesai.</div>`,
            );
          }
        }
      }

      if (!pendingThisCar && mountSession) {
        const wx = weather.getSnapshot(1);
        const isWet = isWetTrackFromRecommended(wx.recommendedTyre);
        const reqCompound = getRequiredCompoundForSession(mountSession.id, isWet);
        const lockReason = getSessionCompoundLockReason(mountSession.id, isWet);
        const available = inv.sets
          .filter((s) => s.status === 'AVAILABLE')
          .sort((a, b) => {
            const co = TYRE_COMPOUND_VISUAL_ORDER[a.compound] - TYRE_COMPOUND_VISUAL_ORDER[b.compound];
            if (co !== 0) return co;
            if (b.lifePct !== a.lifePct) return b.lifePct - a.lifePct;
            if (a.fresh !== b.fresh) return a.fresh ? -1 : 1;
            return a.id.localeCompare(b.id);
          });
        const chips = available
          .map((set) => {
            const active = inv.selectedSetId === set.id || inv.mountedSetId === set.id;
            const lockedByRule = reqCompound !== null && set.compound !== reqCompound;
            const baseStyle = tyreChipStyle(set, active && !lockedByRule, 'mount');
            const style = lockedByRule ? `${baseStyle}opacity:.38;cursor:not-allowed;` : baseStyle;
            const title = lockedByRule
              ? (lockReason ?? `Terkunci untuk ${mountSession.id}`)
              : `Pasang ${tyreEsc(set.id)} (${tyreEsc(getSetDisplayTag(set))})`;
            const label = `${lockedByRule ? '🔒 ' : ''}${tyreEsc(tyreSetShortLabel(set))}${inv.mountedSetId === set.id ? ' ●' : ''}`;
            return `<button type="button" data-tyre-action="select" data-tyre-car="${carIdx}" data-tyre-set="${tyreEsc(set.id)}" data-tyre-target="${mountSession.id}" ${lockedByRule ? 'disabled' : ''} title="${tyreEsc(title)}" style="${style}">${label}</button>`;
          })
          .join('');
        const ruleNotice = lockReason
          ? `<div style="margin-top:4px;padding:4px 8px;border-radius:6px;border:1px solid rgba(250,204,21,.45);background:rgba(113,63,18,.28);color:#fef08a;font-size:11px;">🔒 ${tyreEsc(lockReason)} (aturan dicabut otomatis saat hujan INTER/WET)</div>`
          : isWet && (mountSession.id === 'SQ1' || mountSession.id === 'SQ2' || mountSession.id === 'SQ3')
            ? `<div style="margin-top:4px;padding:4px 8px;border-radius:6px;border:1px solid rgba(56,189,248,.45);background:rgba(12,74,110,.32);color:#bae6fd;font-size:11px;">🌧️ Trek basah (${tyreEsc(wx.recommendedTyre)}): aturan slick ${mountSession.id} dicabut otomatis — INTER / WET bebas dipilih.</div>`
            : '';
        const selectedObj = inv.selectedSetId
          ? getSetById(tyreAllocation, carIdx, inv.selectedSetId)
          : undefined;
        const mountedObj = inv.mountedSetId
          ? getSetById(tyreAllocation, carIdx, inv.mountedSetId)
          : undefined;
        const activeTxt = selectedObj
          ? `Dipilih: ${tyreEsc(getSetDisplayTag(selectedObj))}`
          : mountedObj
            ? `Terpasang: ${tyreEsc(getSetDisplayTag(mountedObj))}`
            : 'Auto: set terbaik dipilih saat sesi dimulai';
        parts.push(
          `<div style="margin-top:6px;color:#7dd3fc;font-size:11px;">🛞 PILIH BAN UNTUK ${mountSession.id} (Fresh 100% atau Scrubbed ${SCRUBBED_LIFE_MIN}–${SCRUBBED_LIFE_MAX}%) · ${activeTxt}</div>
          ${ruleNotice}
          <div style="margin-top:3px;display:flex;flex-wrap:wrap;align-items:center;">${chips || '<span style="color:#94a3b8;font-size:11px;">Tidak ada set tersisa.</span>'}</div>`,
        );
      } else if (!pendingThisCar && mode === 'session-end' && nextMeta && !mountSession) {
        parts.push(
          `<div style="margin-top:4px;color:#94a3b8;font-size:11px;">Ban untuk ${nextMeta.id} dipasang otomatis (Fresh/Scrubbed) saat sesi dimulai.</div>`,
        );
      }

      return `<div style="padding:6px 8px;border:1px solid rgba(56,189,248,.22);border-radius:8px;background:rgba(2,6,23,.45);margin-top:6px;">${parts.join('')}</div>`;
    })
    .join('');

  return `<div style="margin:10px 0;padding:10px 12px;border:1px solid rgba(0,210,255,.35);border-radius:10px;background:rgba(8,20,30,.78);font-size:12px;color:#dbeafe;text-align:left;">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
      <strong style="letter-spacing:.04em;color:#7dd3fc;font-size:12px;">🏁 FIA TYRE ALLOCATION · ${isSprint ? 'SPRINT' : 'STANDARD'} · ${totalStart} SET SLICK</strong>
      ${autoBtn}
    </div>
    ${carBlocks}
  </div>`;
}

function handleTyrePanelAction(
  action: string,
  carIdx: number,
  setId: string,
  targetSessionId?: WeekendSessionId,
) {
  const currentMeta = weekend.getMeta();
  const playerIdxs = getPlayerTyreCarIdxs();
  const madeQ3 = tyreMadeQ3Check();
  let changed = false;
  if (action === 'select') {
    const effectiveSessionId = targetSessionId ?? currentMeta.id;
    const wx = weather.getSnapshot(1);
    const isWet = isWetTrackFromRecommended(wx.recommendedTyre);
    if (selectSetForSession(tyreAllocation, carIdx, setId, { sessionId: effectiveSessionId, isWet })) {
      changed = true;
      // Bila sesi target adalah sesi aktif Q/Race yang sudah di-mount (mis. dari Hub), remount sekarang.
      const targetIsCurrent = !targetSessionId || targetSessionId === currentMeta.id;
      if (
        targetIsCurrent &&
        (currentMeta.kind === 'QUALIFYING' || currentMeta.kind === 'RACE') &&
        !weekend.isSessionFinished()
      ) {
        const selSet = getSelectedSet(tyreAllocation, carIdx);
        const mounted = mountTyreForCar(
          carIdx,
          currentMeta.id,
          wx.recommendedTyre,
          selSet?.compound ?? drivers[carIdx].tyre,
          true,
        );
        drivers[carIdx].tyre = mounted.compound;
        drivers[carIdx].tyreLife = mounted.lifePct;
        drivers[carIdx].pendingPitCompound = mounted.compound;
      }
    } else {
      const reason = getSessionCompoundLockReason(effectiveSessionId, isWet);
      if (reason) showToast(`🔒 ${reason}`, 'warn', 2800);
    }
  } else if (action === 'toggle-return') {
    const res = toggleReturnDraft(tyreAllocation, carIdx, currentMeta.id, setId, madeQ3);
    changed = res.ok;
  } else if (action === 'confirm-return') {
    if (getReturnRule(currentMeta.id, tyreAllocation.isSprint)) {
      const draft = getReturnDraft(tyreAllocation, currentMeta.id, carIdx);
      const outcomes = applyMandatoryReturns(tyreAllocation, currentMeta.id, {
        carIdxs: [carIdx],
        madeQ3,
        manualPicks: { [carIdx]: draft },
        auto: false,
      });
      changed = outcomes.some((o) => o.applied);
    }
  } else if (action === 'auto-return') {
    const pending = playerIdxs.filter((i) => !isReturnApplied(tyreAllocation, currentMeta.id, i));
    const outcomes = autoReturnMostWorn(tyreAllocation, currentMeta.id, {
      carIdxs: pending.length > 0 ? pending : playerIdxs,
      madeQ3,
    });
    changed = outcomes.some((o) => o.applied);
  }
  if (changed) {
    saveSlotTyreAllocation(tyreAllocation);
    renderSessionEndModal();
    if (gameMenu?.isVisible()) gameMenu.show();
    syncUI();
  }
}

const SETUP_KEYS: (keyof CarSetupConfig)[] = ['frontWing', 'rearWing', 'antiRoll', 'camber', 'toe'];

/**
 * The session waits while the player works on the setup. A car that was called in still has to
 * reach the garage, so time runs until it is there. The chosen speed itself never changes, so a
 * pause set by the player is still a pause after the tuner closes.
 */
let setupHoldsClock = false;
const setupCarCalledIn = [false, false];

function syncSetupClockHold() {
  let hold = setupModalOpen && weekend.isSetupUnlocked();
  if (!hold) {
    setupCarCalledIn[0] = setupCarCalledIn[1] = false;
  } else if (weekend.getMeta().kind !== 'RACE' && !weekend.isParcFermeReopened()) {
    if (sceneCtrl.isCarInGarage(setupDriverId)) setupCarCalledIn[setupDriverId] = false;
    else if (setupCarCalledIn[setupDriverId]) hold = false;
  }
  if (hold === setupHoldsClock) return;
  setupHoldsClock = hold;
  sceneCtrl.setSpeedMultiplier(hold ? 0 : speedMultiplier);
}

function renderSetupModal() {
  syncSetupClockHold();
  const modal = document.getElementById('setup-modal');
  if (!modal) return;
  if (!setupModalOpen || !weekend.isSetupUnlocked()) {
    modal.classList.add('hidden');
    return;
  }
  modal.classList.remove('hidden');
  const practice = getPracticeCar(setupDriverId);
  for (let i = 0; i < 2; i++) {
    const button = document.getElementById(`sm-drv-${i}`)!;
    button.classList.toggle('active', setupDriverId === i);
    setText(button, `${drivers[i].code} #${drivers[i].number}`);
  }

  const st = weekend.getSetupState(setupDriverId);
  // Sprint weekends re-open Parc Fermé between the Sprint and GP Qualifying: allow
  // tuning even though the cars are not in the garage during that window.
  const parcFermeWindow = weekend.isParcFermeReopened();
  const inGar = sceneCtrl.isCarInGarage(setupDriverId) || parcFermeWindow;
  document.getElementById('sm-conf-val')!.textContent = `${Math.round(st.confidencePct)}%`;
  document.getElementById('sm-acc-val')!.textContent = `${Math.round(st.acclimatizationPct)}%`;

  const advice = practice?.windows;
  setText(document.getElementById('sm-feedback')!, practice
    ? `${practice.progress}${practice.feedbackLevel ? ` · "${practice.feedback}"` : ''}${practice.lastChange ? ` · Diubah AUTO: ${practice.lastChange}` : ''}`
    : '');
  const applyBtn = document.getElementById('sm-apply-btn') as HTMLButtonElement;
  applyBtn.disabled = !inGar;
  applyBtn.classList.toggle('hidden', !practice?.notes.length);
  setText(
    document.getElementById('sm-clock')!,
    parcFermeWindow ? 'Setup boleh diubah sampai Q1'
      : setupHoldsClock ? `Waktu sesi berhenti · ${formatClockSec(weekend.getClockSec())}`
        : `${drivers[setupDriverId].code} menuju garasi · ${formatClockSec(weekend.getClockSec())}`,
  );

  SETUP_KEYS.forEach((key, idx) => {
    const slider = document.getElementById(`sm-r-${key}`) as HTMLInputElement | null;
    if (slider) {
      slider.value = String(st.setup[key]);
      slider.disabled = !inGar;
    }
    const valEl = document.getElementById(`sm-v-${key}`);
    if (valEl) valEl.textContent = String(st.setup[key]);
    const fbEl = document.getElementById(`sm-fb-${idx}`);
    if (fbEl) {
      const a = advice?.[idx];
      fbEl.textContent = `${practice?.isManual(key) ? 'Diubah sendiri · ' : ''}${a?.hint ?? ''}`;
      fbEl.className = a?.ok ? 'opt' : a?.known ? 'warn' : '';
    }
  });

  const garBtn = document.getElementById('sm-garage-note') as HTMLButtonElement | null;
  const sendBtn = document.getElementById('sm-send-btn') as HTMLButtonElement | null;
  if (garBtn) {
    garBtn.textContent = parcFermeWindow
      ? 'Parc fermé dibuka setelah Sprint'
      : inGar
        ? `${drivers[setupDriverId].code} di garasi · geser untuk mengubah`
        : setupCarCalledIn[setupDriverId]
          ? `${drivers[setupDriverId].code} sedang menuju garasi`
          : `Panggil ${drivers[setupDriverId].code} ke garasi`;
    garBtn.disabled = inGar || setupCarCalledIn[setupDriverId];
  }
  if (sendBtn) {
    sendBtn.disabled = !inGar;
    sendBtn.textContent = parcFermeWindow
      ? 'Simpan dan lanjut ke Q1 →'
      : `Kirim ${drivers[setupDriverId].code} keluar (${practice?.runLaps ?? 2} lap) →`;
  }
}

function renderSessionEndModal() {
  const modal = document.getElementById('session-end-modal');
  if (!modal) return;
  if (!sessionEndModalOpen) {
    modal.classList.add('hidden');
    return;
  }
  modal.classList.remove('hidden');
  const meta = weekend.getMeta();
  document.getElementById('se-title')!.textContent = `${meta.id} · SESSION COMPLETE`;
  document.getElementById('se-subtitle')!.textContent =
    meta.eliminateBottom > 0
      ? `${meta.title} · Bottom ${meta.eliminateBottom} eliminated before next Qualifying stage`
      : `${meta.title} · Setup ${drivers[0].code} ${Math.round(weekend.getSetupState(0).confidencePct)}% · ${drivers[1].code} ${Math.round(weekend.getSetupState(1).confidencePct)}%`;

  const feedbackEl = document.getElementById('se-feedback')!;
  feedbackEl.classList.toggle('hidden', meta.kind !== 'PRACTICE');
  if (meta.kind === 'PRACTICE') {
    feedbackEl.innerHTML = ([0, 1] as const).map((i) => {
      const car = getPracticeCar(i);
      if (!car) return '';
      const notes = car.notes.slice(0, 3);
      return `<div><b style="color:${drivers[i].teamColor}">${drivers[i].code}</b> · ${car.laps} lap bersih · setup ${Math.round(weekend.getSetupState(i).confidencePct)}%
        <span>${car.feedbackLevel ? notes.length ? notes.join(' ') : car.feedback : car.progress}</span>
        ${car.lastChange ? `<em>Diubah dari feedback: ${car.lastChange}</em>` : ''}</div>`;
    }).join('');
  }

  const ranked = [...drivers].sort((a, b) => a.position - b.position);
  const p1Best = ranked
    .map((d) => weekend.getBestLap(d.id))
    .find((t) => Number.isFinite(t) && t > 0) ?? Infinity;

  document.getElementById('se-body')!.innerHTML = ranked
    .map((d, idx) => {
      const elim = weekend.isEliminated(d.id);
      const best = weekend.getBestLap(d.id);
      const bestTxt = Number.isFinite(best) && best > 0 ? formatLapTime(best) : 'NO TIME';
      const gapTxt =
        elim
          ? 'ELIMINATED'
          : idx === 0 || !Number.isFinite(best) || !Number.isFinite(p1Best)
            ? '—'
            : `+${(best - p1Best).toFixed(3)}s`;
      const statusTxt = elim
        ? `${meta.id} OUT`
        : meta.id === 'Q3' && idx === 0
          ? 'POLE POSITION'
          : meta.id === 'SQ3' && idx === 0
            ? 'SPRINT POLE'
            : meta.kind === 'QUALIFYING'
              ? 'QUALIFIED'
              : 'COMPLETE';
      return `<tr class="${elim ? 'pr-elim-row' : d.isPlayer ? 'pr-player-row' : ''}">
        <td>${idx + 1}</td>
        <td><strong style="color:${d.teamColor}">${d.code}</strong></td>
        <td>${d.teamShort}</td>
        <td>${d.tyre[0]}</td>
        <td class="${idx === 0 && Number.isFinite(best) ? 'pr-purple-time' : ''}">${bestTxt}</td>
        <td>${gapTxt}</td>
        <td>${statusTxt}</td>
      </tr>`;
    })
    .join('');

  const nextBtn = document.getElementById('se-next-btn');
  if (nextBtn) {
    nextBtn.textContent =
      meta.id === 'Q3'
        ? `PROCEED TO ${activeCircuit.shortLabel} RACE GRID →`
        : meta.id === 'SQ3'
          ? `PROCEED TO ${activeCircuit.shortLabel} SPRINT GRID →`
          : 'PROCEED TO NEXT SESSION →';
  }

  // TASK-10: panel alokasi ban FIA (mandatory return + pilih Fresh/Scrubbed) di modal akhir sesi.
  let tyrePanel = document.getElementById('se-tyre-panel');
  if (!tyrePanel) {
    tyrePanel = document.createElement('div');
    tyrePanel.id = 'se-tyre-panel';
    const seTable = document.getElementById('se-body')?.closest('table');
    const tableHost = seTable?.parentElement;
    if (seTable && tableHost) tableHost.insertBefore(tyrePanel, seTable.nextSibling);
    else (document.getElementById('se-body')?.closest('.postrace-card') ?? modal).appendChild(tyrePanel);
    tyrePanel.addEventListener('click', (ev) => {
      const target = ev.target as HTMLElement | null;
      const btn = target?.closest<HTMLButtonElement>('[data-tyre-action]');
      if (!btn) return;
      handleTyrePanelAction(
        btn.dataset.tyreAction ?? '',
        Number(btn.dataset.tyreCar ?? '0'),
        btn.dataset.tyreSet ?? '',
        (btn.dataset.tyreTarget || undefined) as WeekendSessionId | undefined,
      );
    });
  }
  tyrePanel.innerHTML = renderTyreAllocationPanelHtml('session-end', meta.id);
}

function renderIncidentReplayPip() {
  const pipEl = document.getElementById('replay-pip');
  if (!pipEl) return;
  const st = sceneCtrl.getReplayStatus();
  if (
    activeRaceCam === 'paddock' ||
    !document.getElementById('drawer-car')?.classList.contains('hidden') ||
    !document.getElementById('drawer-team')?.classList.contains('hidden') ||
    postRaceOpen || sessionEndModalOpen
  ) {
    sceneCtrl.stopIncidentReplay();
    return;
  }
  const pitOpen = cornerCards.matches
    ? quickTabs.some((tab, i) => tab === 'pit' && !document.getElementById(`drv-quick-${i}`)?.classList.contains('hidden'))
    : activeDrvTabs.includes('pit');
  // On small screens the incident message and replay share the centre of the HUD.
  const toastInReplayArea = st.active && (shortFlagLayout.matches || window.innerWidth <= 760)
    && !incidentToastEl.classList.contains('hidden');
  const showInfoInCaption = toastInReplayArea && incidentToastEl.classList.contains('info');
  if (!st.active || flagBannerEl.dataset.deferMessages === 'true' || pitOpen || (toastInReplayArea && !showInfoInCaption)) {
    if (st.active && st.progress > 0) sceneCtrl.stopIncidentReplay();
    pipEl.classList.add('hidden');
    return;
  }
  pipEl.classList.remove('hidden');
  document.getElementById('rp-title')!.textContent = `${st.title} · ${st.timecode}`;
  document.getElementById('rp-caption')!.textContent = showInfoInCaption ? incidentToastEl.textContent : st.caption;
  (document.getElementById('rp-prog-bar') as HTMLElement).style.width = `${Math.round(st.progress * 100)}%`;
}

function renderPitBroadcastPopup() {
  const popEl = document.getElementById('pit-broadcast-popup') as HTMLElement | null;
  if (!popEl) return;
  if (!activePitPopup) {
    popEl.classList.add('hidden');
    return;
  }
  const now = performance.now();
  if (now > activePitPopup.hideAtMs) {
    activePitPopup = null;
    popEl.classList.add('hidden');
    return;
  }
  const rec = pitStopHistory.find((r) => r.id === activePitPopup!.recordId);
  const rowEl = rec ? lbListEl.querySelector<HTMLElement>(`.lb-row[data-car="${rec.carId}"]`) : null;
  const stageEl = document.getElementById('race-stage');
  if (!rec || !rowEl || !stageEl) {
    popEl.classList.add('hidden');
    return;
  }
  const stageRect = stageEl.getBoundingClientRect();
  const lbRect = lbPanelEl.getBoundingClientRect();
  const lbListRect = lbListEl.getBoundingClientRect();
  const rowRect = rowEl.getBoundingClientRect();
  if (rowRect.top < lbListRect.top - 4 || rowRect.bottom > lbListRect.bottom + 4) {
    popEl.classList.add('hidden');
    return;
  }
  const isFastest = rec.id === fastestPitRecordId;
  popEl.className = `pit-row-pill${isFastest ? ' fastest' : ''}`;
  const rawLeft = lbRect.right - stageRect.left + 6;
  const maxLeft = Math.max(8, stageRect.width - (popEl.offsetWidth || 150) - 8);
  popEl.style.top = `${Math.max(6, Math.round(rowRect.top - stageRect.top))}px`;
  popEl.style.left = `${Math.round(Math.min(rawLeft, maxLeft))}px`;
  popEl.style.borderLeftColor = isFastest ? '#c084fc' : rec.teamColor;

  document.getElementById('pit-pop-badge')!.textContent = isFastest ? '⚡ FAST PIT' : 'PIT';
  const cmpdEl = document.getElementById('pit-pop-cmpd')!;
  cmpdEl.textContent = rec.compound[0];
  cmpdEl.className = `prp-cmpd ${rec.compound[0]}`;
  document.getElementById('pit-pop-stop')!.textContent = `${rec.stationarySec.toFixed(2)}s`;
  const liveLaneSec = rec.exited ? rec.pitLaneSec : sceneCtrl.getPitInfo(rec.carId).pitLaneElapsed;
  document.getElementById('pit-pop-lane')!.textContent =
    liveLaneSec > 0 ? `${liveLaneSec.toFixed(1)}s${rec.exited ? '' : '…'}` : 'IN BOX';
}

function renderPostRaceModal() {
  const modal = document.getElementById('postrace-modal');
  if (!modal) return;
  if (!postRaceOpen) {
    modal.classList.add('hidden');
    return;
  }
  modal.classList.remove('hidden');

  const finished = rules.getFlag() === 'CHEQUERED';
  const next = document.getElementById('pr-restart-btn') as HTMLButtonElement;
  next.hidden = finished && weekend.isParcFermeReopened();
  next.textContent = finished ? 'Ronde berikutnya →' : '↻ New Race';

  let pfBanner = document.getElementById('pr-parc-ferme-banner');
  if (weekend.isParcFermeReopened()) {
    if (!pfBanner) {
      pfBanner = document.createElement('div');
      pfBanner.id = 'pr-parc-ferme-banner';
      pfBanner.style.cssText =
        'margin:8px 0 10px;padding:10px 12px;border-radius:10px;border:1px solid rgba(56,189,248,.6);background:rgba(12,74,110,.45);display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;text-align:left;';
      pfBanner.innerHTML = `
        <div>
          <div style="font-size:12px;font-weight:800;letter-spacing:.04em;color:#7dd3fc;">🔓 PARC FERMÉ RE-OPENED · UBAH SETUP SEBELUM GP QUALIFYING</div>
          <div style="font-size:11px;color:#cbd5e1;margin-top:2px;">Setup Tuner terbuka pasca Sprint dan akan terkunci kembali saat Q1 dimulai.</div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="pr-open-setup-btn" style="padding:6px 11px;border-radius:8px;border:1px solid #38bdf8;background:rgba(14,165,233,.28);color:#f0f9ff;font-size:11px;font-weight:700;cursor:pointer;">⚙ BUKA SETUP TUNER</button>
          <button type="button" id="pr-next-q1-btn" style="padding:6px 11px;border-radius:8px;border:1px solid #22c55e;background:rgba(34,197,94,.26);color:#dcfce7;font-size:11px;font-weight:700;cursor:pointer;">LANJUT KE Q1 (GP QUALIFYING) →</button>
        </div>
      `;
      const tabsEl = document.getElementById('pr-tabs');
      if (tabsEl?.parentElement) tabsEl.parentElement.insertBefore(pfBanner, tabsEl);
      else (modal.querySelector('.postrace-card') ?? modal).prepend(pfBanner);
      pfBanner.querySelector('#pr-open-setup-btn')?.addEventListener('click', () => {
        postRaceOpen = false;
        renderPostRaceModal();
        setupDriverId = viewedCarIdx === 1 ? 1 : 0;
        setupModalOpen = true;
        syncUI();
      });
      pfBanner.querySelector('#pr-next-q1-btn')?.addEventListener('click', () => {
        postRaceOpen = false;
        renderPostRaceModal();
        finalizeTyreReturnsForSession('SPRINT');
        const nextMeta = weekend.advanceToNextSession();
        startWeekendSession(nextMeta.id);
      });
    }
    pfBanner.classList.remove('hidden');
  } else if (pfBanner) {
    pfBanner.classList.add('hidden');
  }

  const flEl = document.getElementById('pr-fl-award')!;
  flEl.textContent =
    fastestLapDriverId >= 0 && fastestLapSec < Infinity
      ? `${drivers[fastestLapDriverId].code} (${drivers[fastestLapDriverId].teamShort}) · ${formatLapTime(fastestLapSec)}`
      : 'No timed flying lap yet';

  const bestPit = pitStopHistory.find((r) => r.id === fastestPitRecordId);
  const fpitEl = document.getElementById('pr-fpit-award')!;
  fpitEl.textContent = bestPit
    ? `${bestPit.code} (${bestPit.teamShort}) · ${bestPit.stationarySec.toFixed(2)}s (L${bestPit.lap})`
    : 'No pit stops recorded yet';

  document.querySelectorAll<HTMLButtonElement>('#pr-tabs .pr-tab').forEach((t) => {
    t.classList.toggle('active', t.dataset.pr === postRaceTab);
  });
  document.getElementById('pr-race-wrap')?.classList.toggle('hidden', postRaceTab !== 'race');
  document.getElementById('pr-pits-wrap')?.classList.toggle('hidden', postRaceTab !== 'pits');

  const sorted = [...drivers].sort((a, b) => a.position - b.position);
  document.getElementById('pr-race-body')!.innerHTML = sorted
    .map((d) => {
      const isFl = d.id === fastestLapDriverId;
      const gapTxt = d.dsq
        ? 'DSQ'
        : d.dnf
          ? 'DNF'
          : d.position === 1
            ? 'WINNER'
            : `+${d.gapSeconds.toFixed(2)}s`;
      return `<tr class="${isFl ? 'pr-fastest-row' : ''}">
        <td>${d.dsq ? 'DSQ' : d.dnf ? 'NC' : d.position}</td>
        <td><strong style="color:${d.teamColor}">${d.code}</strong>${isFl ? ' ⚡' : ''}</td>
        <td>${d.teamShort}</td>
        <td>${d.tyre[0]} ${Math.round(d.tyreLife)}%</td>
        <td class="${isFl ? 'pr-purple-time' : ''}">${formatLapTime(carBestLap[d.id] < Infinity ? carBestLap[d.id] : carLapStartMs[d.id])}</td>
        <td>${d.totalPenaltySec > 0 ? `+${d.totalPenaltySec}s` : '—'}</td>
        <td>${gapTxt}</td>
        <td><strong>${finished ? postRacePoints[d.id] ?? '—' : '—'}</strong></td>
      </tr>`;
    })
    .join('');

  const sortedPits = [...pitStopHistory].sort((a, b) => a.stationarySec - b.stationarySec);
  document.getElementById('pr-pits-body')!.innerHTML = sortedPits.length
    ? sortedPits
        .map((r, idx) => {
          const notes: string[] = [];
          if (r.repairedWing) notes.push('Wing Repaired');
          if (r.servedPenaltySec > 0) notes.push(`+${r.servedPenaltySec}s Served`);
          if (!notes.length) notes.push('Clean Service');
          return `<tr class="${idx === 0 ? 'pr-fastest-row' : ''}">
            <td>${idx + 1}</td>
            <td><strong style="color:${r.teamColor}">${r.code}</strong>${idx === 0 ? ' ⚡' : ''}</td>
            <td>${r.teamShort}</td>
            <td>L${r.lap}</td>
            <td>${r.compound[0]}</td>
            <td class="${idx === 0 ? 'pr-purple-time' : ''}">${r.stationarySec.toFixed(2)}s</td>
            <td>${r.exited ? `${r.pitLaneSec.toFixed(1)}s` : 'IN LANE'}</td>
            <td>${notes.join(' · ')}</td>
          </tr>`;
        })
        .join('')
    : `<tr><td colspan="8" style="text-align:center;color:#94a3b8;padding:14px">Belum ada pit stop tercatat di sesi ini.</td></tr>`;
}

const paddockOverlayEl = document.getElementById('paddock-overlay')!;
const padTraceCanvas = document.getElementById('pad-trace-canvas') as HTMLCanvasElement | null;
const padTraceCtx = padTraceCanvas?.getContext('2d') ?? null;
const padRadarCanvas = document.getElementById('pad-radar-canvas') as HTMLCanvasElement | null;
const padRadarCtx = padRadarCanvas?.getContext('2d') ?? null;

type PaddockViewMode = 'all' | 'timing' | 'tel' | 'strat';
let paddockViewMode: PaddockViewMode = 'all';
let paddockViewUserPicked = false;
let paddockWasOpen = false;

function setPaddockViewMode(mode: PaddockViewMode, userPicked = false) {
  paddockViewMode = mode;
  if (userPicked) paddockViewUserPicked = true;
  paddockOverlayEl.dataset.pwView = mode;
  document.querySelectorAll<HTMLButtonElement>('#pad-view-tabs .pw-view-tab').forEach((btn) => {
    const active = btn.dataset.pwView === mode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
}

function syncCanvasResolution(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
): { w: number; h: number } | null {
  const cw = canvas.clientWidth;
  const ch = canvas.clientHeight;
  if (cw <= 0 || ch <= 0) return null;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const bw = Math.round(cw * dpr);
  const bh = Math.round(ch * dpr);
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw;
    canvas.height = bh;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { w: cw, h: ch };
}

document.querySelectorAll<HTMLButtonElement>('#pad-view-tabs .pw-view-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    const m = btn.dataset.pwView as PaddockViewMode | undefined;
    if (!m) return;
    setPaddockViewMode(m, true);
    renderPaddockTelemetry();
  });
});

const TRACE_LEN = 60;
const traceSpd: number[] = [];
const traceThr: number[] = [];
const traceBrk: number[] = [];
const traceTow: number[] = [];

function clearTraceBuffers() {
  traceSpd.length = 0;
  traceThr.length = 0;
  traceBrk.length = 0;
  traceTow.length = 0;
}

function pushTraceSample(carIdx: number) {
  const speed = sceneCtrl.getCarSpeedKmh(carIdx);
  const accel = sceneCtrl.getCarAccelMs2(carIdx);
  const phys = physics.getCar(carIdx);
  const thr = accel > 0.2 ? Math.min(100, (accel / 12) * 100) : speed > 180 ? 85 : speed > 5 ? 28 : 0;
  const brk = accel < -0.5 ? Math.min(100, (-accel / 38) * 100) : 0;
  traceSpd.push(speed);
  traceThr.push(thr);
  traceBrk.push(brk);
  traceTow.push((phys.slipstreamKmh / 12) * 100);
  if (traceSpd.length > TRACE_LEN) {
    traceSpd.shift();
    traceThr.shift();
    traceBrk.shift();
    traceTow.shift();
  }
}

function drawTraceOscilloscope() {
  if (!padTraceCtx || !padTraceCanvas) return;
  const sz = syncCanvasResolution(padTraceCanvas, padTraceCtx);
  if (!sz) return;
  const { w, h } = sz;
  const padL = 24;
  const padT = 8;
  const padB = 8;
  const plotW = Math.max(10, w - padL - 4);
  const plotH = Math.max(10, h - padT - padB);
  padTraceCtx.clearRect(0, 0, w, h);

  // Grid lines + Y-axis speed scale labels
  padTraceCtx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
  padTraceCtx.lineWidth = 1;
  padTraceCtx.font = '700 8px Consolas, monospace';
  padTraceCtx.fillStyle = 'rgba(148, 163, 184, 0.52)';
  padTraceCtx.textAlign = 'right';
  padTraceCtx.textBaseline = 'middle';
  const yTicks = [
    { frac: 0, label: '340' },
    { frac: 0.5, label: '170' },
    { frac: 1, label: '0' },
  ];
  for (const t of yTicks) {
    const gy = Math.round(padT + t.frac * plotH) + 0.5;
    padTraceCtx.beginPath();
    padTraceCtx.moveTo(padL, gy);
    padTraceCtx.lineTo(w - 4, gy);
    padTraceCtx.stroke();
    padTraceCtx.fillText(t.label, padL - 3, gy);
  }
  for (let x = 1; x <= 5; x++) {
    const gx = Math.round(padL + (x / 6) * plotW) + 0.5;
    padTraceCtx.beginPath();
    padTraceCtx.moveTo(gx, padT);
    padTraceCtx.lineTo(gx, padT + plotH);
    padTraceCtx.stroke();
  }

  // Soft translucent area fill under speed curve
  if (traceSpd.length >= 2) {
    const grad = padTraceCtx.createLinearGradient(0, padT, 0, padT + plotH);
    grad.addColorStop(0, 'rgba(0, 210, 255, 0.2)');
    grad.addColorStop(1, 'rgba(0, 210, 255, 0)');
    padTraceCtx.beginPath();
    for (let i = 0; i < traceSpd.length; i++) {
      const px = padL + (i / (TRACE_LEN - 1)) * plotW;
      const py = padT + plotH - (Math.min(340, Math.max(0, traceSpd[i])) / 340) * plotH;
      if (i === 0) padTraceCtx.moveTo(px, py);
      else padTraceCtx.lineTo(px, py);
    }
    const lastX = padL + ((traceSpd.length - 1) / (TRACE_LEN - 1)) * plotW;
    padTraceCtx.lineTo(lastX, padT + plotH);
    padTraceCtx.lineTo(padL, padT + plotH);
    padTraceCtx.closePath();
    padTraceCtx.fillStyle = grad;
    padTraceCtx.fill();
  }

  const plot = (vals: number[], maxVal: number, color: string, lineWidth = 1.5) => {
    if (vals.length < 2) return;
    padTraceCtx.beginPath();
    for (let i = 0; i < vals.length; i++) {
      const px = padL + (i / (TRACE_LEN - 1)) * plotW;
      const py = padT + plotH - (Math.min(maxVal, Math.max(0, vals[i])) / maxVal) * plotH;
      if (i === 0) padTraceCtx.moveTo(px, py);
      else padTraceCtx.lineTo(px, py);
    }
    padTraceCtx.strokeStyle = color;
    padTraceCtx.lineWidth = lineWidth;
    padTraceCtx.lineJoin = 'round';
    padTraceCtx.stroke();
  };

  plot(traceTow, 100, '#ffb300', 1.3);
  plot(traceThr, 100, '#00e676', 1.4);
  plot(traceBrk, 100, '#ff4d4d', 1.4);
  plot(traceSpd, 340, '#00d2ff', 2.0);
  padTraceCtx.textAlign = 'left';
  padTraceCtx.textBaseline = 'alphabetic';
}

function drawTrackRadar(rejoinT: number, rejoinRank: number) {
  if (!padRadarCtx || !padRadarCanvas) return;
  const pts = sceneCtrl.getMinimapPoints();
  if (pts.length === 0) return;

  const sz = syncCanvasResolution(padRadarCanvas, padRadarCtx);
  if (!sz) return;
  const { w, h } = sz;
  padRadarCtx.clearRect(0, 0, w, h);

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const pt of pts) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.z < minZ) minZ = pt.z;
    if (pt.z > maxZ) maxZ = pt.z;
  }
  const pad = 20;
  const spanX = Math.max(1, maxX - minX);
  const spanZ = Math.max(1, maxZ - minZ);
  const sc = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
  const ox = (w - spanX * sc) * 0.5;
  const oy = (h - spanZ * sc) * 0.5;
  const rx = (x: number) => ox + (x - minX) * sc;
  const ry = (z: number) => oy + (z - minZ) * sc;

  // Dark track casing halo for high broadcast contrast
  padRadarCtx.beginPath();
  for (let i = 0; i <= pts.length; i++) {
    const p0 = pts[i % pts.length];
    if (i === 0) padRadarCtx.moveTo(rx(p0.x), ry(p0.z));
    else padRadarCtx.lineTo(rx(p0.x), ry(p0.z));
  }
  padRadarCtx.strokeStyle = 'rgba(2, 6, 14, 0.9)';
  padRadarCtx.lineWidth = 10;
  padRadarCtx.lineJoin = 'round';
  padRadarCtx.lineCap = 'round';
  padRadarCtx.stroke();

  padRadarCtx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  padRadarCtx.lineWidth = 7.5;
  padRadarCtx.stroke();

  // Sector splines: S1 (red), S2 (cyan), S3 (amber)
  const sectorColors = ['#ef4444', '#00d2ff', '#f59e0b'];
  for (let s = 0; s < 3; s++) {
    const startIdx = Math.floor((s / 3) * pts.length);
    const endIdx = Math.floor(((s + 1) / 3) * pts.length);
    padRadarCtx.beginPath();
    for (let i = startIdx; i <= endIdx; i++) {
      const p0 = pts[i % pts.length];
      if (i === startIdx) padRadarCtx.moveTo(rx(p0.x), ry(p0.z));
      else padRadarCtx.lineTo(rx(p0.x), ry(p0.z));
    }
    padRadarCtx.strokeStyle = sectorColors[s];
    padRadarCtx.lineWidth = 4;
    padRadarCtx.lineCap = 'round';
    padRadarCtx.stroke();
  }

  // Start/Finish tick line
  const sfIdx = Math.floor((((SF_T % 1) + 1) % 1) * pts.length) % pts.length;
  const sfA = pts[sfIdx];
  const sfB = pts[(sfIdx + 1) % pts.length];
  const sdx = rx(sfB.x) - rx(sfA.x);
  const sdy = ry(sfB.z) - ry(sfA.z);
  const slen = Math.hypot(sdx, sdy) || 1;
  const nx = -sdy / slen;
  const ny = sdx / slen;
  padRadarCtx.beginPath();
  padRadarCtx.moveTo(rx(sfA.x) - nx * 7, ry(sfA.z) - ny * 7);
  padRadarCtx.lineTo(rx(sfA.x) + nx * 7, ry(sfA.z) + ny * 7);
  padRadarCtx.strokeStyle = '#ffffff';
  padRadarCtx.lineWidth = 2.2;
  padRadarCtx.stroke();

  // Pit Rejoin Ghost Marker + pill label
  const rPt = pts[Math.floor((((rejoinT % 1) + 1) % 1) * pts.length) % pts.length];
  const rjx = rx(rPt.x);
  const rjy = ry(rPt.z);
  padRadarCtx.beginPath();
  padRadarCtx.arc(rjx, rjy, 7.5, 0, Math.PI * 2);
  padRadarCtx.strokeStyle = '#00d2ff';
  padRadarCtx.setLineDash([2.5, 2]);
  padRadarCtx.lineWidth = 1.6;
  padRadarCtx.stroke();
  padRadarCtx.setLineDash([]);
  padRadarCtx.font = 'bold 8px Consolas, monospace';
  const rjLabel = `PIT P${rejoinRank}`;
  const rjW = padRadarCtx.measureText(rjLabel).width + 6;
  const rjLx = Math.min(w - rjW - 2, Math.max(2, rjx + 9));
  const rjLy = Math.min(h - 14, Math.max(2, rjy - 6));
  padRadarCtx.fillStyle = 'rgba(4, 16, 26, 0.88)';
  padRadarCtx.fillRect(rjLx, rjLy, rjW, 12);
  padRadarCtx.strokeStyle = 'rgba(0, 210, 255, 0.5)';
  padRadarCtx.lineWidth = 0.8;
  padRadarCtx.strokeRect(rjLx, rjLy, rjW, 12);
  padRadarCtx.fillStyle = '#7dd3fc';
  padRadarCtx.fillText(rjLabel, rjLx + 3, rjLy + 9);

  // Draw Safety Car marker when active on track
  const scSt = sceneCtrl.getScStatus();
  if (scSt.stage !== 'PARKED') {
    const sPt = pts[Math.floor((((scSt.trackT % 1) + 1) % 1) * pts.length) % pts.length];
    const sx = rx(sPt.x);
    const sy = ry(sPt.z);
    padRadarCtx.fillStyle = scSt.lightsGreen ? '#00e676' : '#ffb300';
    padRadarCtx.fillRect(sx - 4, sy - 4, 8, 8);
    padRadarCtx.fillStyle = '#fef08a';
    padRadarCtx.fillText('SC', sx + 6, sy + 3);
  }

  // Draw non-active cars first so active car stays on top
  const drawCarDot = (i: number, active: boolean) => {
    const wp = sceneCtrl.getCarWorldPos(i);
    const x = rx(wp.x);
    const y = ry(wp.z);
    if (active) {
      padRadarCtx.beginPath();
      padRadarCtx.arc(x, y, 8.5, 0, Math.PI * 2);
      padRadarCtx.fillStyle = 'rgba(0, 210, 255, 0.24)';
      padRadarCtx.fill();
      padRadarCtx.strokeStyle = '#00d2ff';
      padRadarCtx.lineWidth = 1.2;
      padRadarCtx.stroke();
    }
    padRadarCtx.beginPath();
    padRadarCtx.arc(x, y, active ? 4.8 : 3.3, 0, Math.PI * 2);
    padRadarCtx.fillStyle = active ? '#ffffff' : drivers[i].teamColor;
    padRadarCtx.fill();
    if (active || drivers[i].isPlayer || drivers[i].position <= 3) {
      const code = drivers[i].code;
      padRadarCtx.font = active ? 'bold 9px Consolas, monospace' : 'bold 8px Consolas, monospace';
      if (active) {
        const tw = padRadarCtx.measureText(code).width + 6;
        const lx = Math.min(w - tw - 2, Math.max(2, x + 9));
        const ly = Math.min(h - 14, Math.max(2, y - 6));
        padRadarCtx.fillStyle = 'rgba(8, 16, 28, 0.92)';
        padRadarCtx.fillRect(lx, ly, tw, 12);
        padRadarCtx.fillStyle = '#38bdf8';
        padRadarCtx.fillText(code, lx + 3, ly + 9);
      } else {
        padRadarCtx.fillStyle = '#cbd5e1';
        padRadarCtx.fillText(code, x + 6, y + 3);
      }
    }
  };
  for (let i = 0; i < drivers.length; i++) {
    if (i !== viewedCarIdx) drawCarDot(i, false);
  }
  drawCarDot(viewedCarIdx, true);
}

function renderPaddockTelemetry() {
  const isPaddock =
    activeRaceCam === 'paddock' &&
    document.getElementById('drawer-car')!.classList.contains('hidden') &&
    document.getElementById('drawer-team')!.classList.contains('hidden');
  paddockOverlayEl.classList.toggle('hidden', !isPaddock);
  sceneCtrl.setRenderPaused(isPaddock || Boolean(gameMenu?.isVisible()));
  if (isPaddock && !paddockWasOpen) {
    if (!paddockViewUserPicked) {
      const isCompact = window.innerHeight <= 520 || window.innerWidth <= 920;
      setPaddockViewMode(isCompact ? 'timing' : 'all', false);
    } else {
      setPaddockViewMode(paddockViewMode, false);
    }
  }
  paddockWasOpen = isPaddock;
  if (!isPaddock) return;

  const d = drivers[viewedCarIdx];
  const phys = physics.getCar(viewedCarIdx);
  const env = physics.getTrackEnv();
  const st = sceneCtrl.getAIStatus(viewedCarIdx);
  const speed = sceneCtrl.getCarSpeedKmh(viewedCarIdx);
  const accel = sceneCtrl.getCarAccelMs2(viewedCarIdx);
  const flag = rules.getFlag();
  const isRaceMeta = weekend.getMeta().kind === 'RACE';

  if (paddockOverlayEl.dataset.teamColor !== d.teamColor) {
    paddockOverlayEl.dataset.teamColor = d.teamColor;
    paddockOverlayEl.style.setProperty('--pad-team-color', d.teamColor);
  }
  document.getElementById('pad-drv-badge')!.textContent = `${d.code} · ${d.teamShort} · ${confidenceBadge(viewedCarIdx)}`;
  const padDrv0 = document.getElementById('pad-drv-0')!;
  const padDrv1 = document.getElementById('pad-drv-1')!;
  setText(padDrv0, `${drivers[0].code} #${drivers[0].number}`);
  setText(padDrv1, `${drivers[1].code} #${drivers[1].number}`);
  padDrv0.classList.toggle('active', viewedCarIdx === 0);
  padDrv1.classList.toggle('active', viewedCarIdx === 1);
  const osdEl = document.getElementById('pad-cam-osd')!;
  osdEl.textContent = isRaceMeta
    ? `LAP ${Math.min(carLaps[viewedCarIdx], ACTIVE_SESSION_LAPS)}/${ACTIVE_SESSION_LAPS} · ${flag}`
    : `${weekend.getMeta().id} · ${formatClockSec(weekend.getClockSec())} · ${flag}`;
  if (osdEl.dataset.flag !== flag) osdEl.dataset.flag = flag;

  const radarSub = document.getElementById('pad-radar-sub');
  if (radarSub) {
    const subTxt = `${activeCircuit.shortLabel} · ${(activeCircuit.lengthM / 1000).toFixed(2)} km`;
    setText(radarSub, subTxt);
  }

  // MON-01: FIA Timing Tower (preserve scroll position across live ticks)
  const timingEl = document.getElementById('pad-timing-rows')!;
  const prevScrollTop = timingEl.scrollTop;
  const sorted = [...drivers].sort((a, b) => a.position - b.position);
  timingEl.innerHTML = sorted
    .map((drv, rIdx) => {
      const ahead = rIdx > 0 ? sorted[rIdx - 1] : null;
      const gap = drv.dnf ? 'DNF' : drv.position === 1 ? 'LDR' : `+${drv.gapSeconds.toFixed(1)}s`;
      const intv = drv.dnf
        ? '—'
        : ahead
          ? `+${Math.max(0.02, drv.gapSeconds - ahead.gapSeconds).toFixed(1)}`
          : '—';
      const pInf = sceneCtrl.getPitInfo(drv.id);
      const { gear: dGear } = computeGearAndRpm(sceneCtrl.getCarSpeedKmh(drv.id), flag === 'PRE_START');
      const stTxt = drv.dnf
        ? 'DNF'
        : pInf.phase !== 'NONE'
          ? 'PIT'
          : pInf.requested
            ? 'BOX'
            : dGear > 0
              ? `G${dGear}`
              : 'N';
      return `<div class="pw-t-row ${drv.id === viewedCarIdx ? 'active' : ''}" data-car="${drv.id}">
        <span>${drv.dnf ? 'NC' : drv.position}</span>
        ${renderPosDelta(drv)}
        <span class="pw-t-drv"><i class="pw-t-dot" style="background:${drv.teamColor}"></i>${drv.code}${drv.id === fastestLapDriverId ? '<span class="lb-fl">FL</span>' : ''}</span>
        <span>${gap}</span>
        <span>${intv}</span>
        <span class="${drv.id === fastestLapDriverId ? 'fl-purple' : ''}">${formatLapTime(carLapStartMs[drv.id])}</span>
        <span class="lb-tyre-tag ${drv.tyre[0]}">${drv.tyre[0]} ${Math.round(drv.tyreLife)}%</span>
        <span>${stTxt}</span>
      </div>`;
    })
    .join('');
  if (prevScrollTop > 0) timingEl.scrollTop = prevScrollTop;

  // MON-02: Track Radar + Pit Rejoin Position Estimate
  const myT = sceneCtrl.getCarTrackT(viewedCarIdx);
  const viewedPitLoss = getLivePitLossSec(d);
  const rejoinRank = estimateRejoin(drivers, d.id, viewedPitLoss, rejoinBuf).position;
  document.getElementById('pad-pit-rejoin')!.textContent = `PIT REJOIN EST: P${rejoinRank}`;
  drawTrackRadar(myT - viewedPitLoss / activeCircuit.refLapSec, rejoinRank);

  // MON-03: Atlas Oscilloscope & Digital Readouts (with true Gear & RPM)
  const { gear, rpm } = computeGearAndRpm(speed, flag === 'PRE_START');
  const thr = accel > 0.2 ? Math.min(100, Math.round((accel / 12) * 100)) : speed > 180 ? 85 : speed > 5 ? 28 : 0;
  const brk = accel < -0.5 ? Math.min(100, Math.round((-accel / 38) * 100)) : 0;
  document.getElementById('pad-spd-gear')!.textContent = d.dnf ? 'DNF · 0 km/h' : `${Math.round(speed)} km/h · G${gear}`;
  document.getElementById('pad-thr-pct')!.textContent = `THR ${thr}%`;
  document.getElementById('pad-brk-pct')!.textContent = `BRK ${brk}%`;
  document.getElementById('pad-fuel-live')!.textContent = `${(rpm / 1000).toFixed(1)}k · ${phys.fuelKg.toFixed(1)}kg`;
  document.getElementById('pad-ers')!.textContent = `${Math.round(d.ersSoc)}% · ${ERS_SHORT[d.ersMode]}`;
  for (let s = 0; s < 3; s++) {
    const padSecEl = document.getElementById(`pad-s${s + 1}`)!;
    const st = carSectorStatus[viewedCarIdx][s];
    padSecEl.className = st !== 'none' ? `sec-${st}` : '';
    padSecEl.textContent =
      !d.dnf && carCurSector[viewedCarIdx] === s && carSectorElapsed[viewedCarIdx] > 0.2 && carSectors[viewedCarIdx][s] === 0
        ? carSectorElapsed[viewedCarIdx].toFixed(1)
        : formatSectorTime(carSectors[viewedCarIdx][s]);
  }
  const padLastEl = document.getElementById('pad-lap-last')!;
  padLastEl.textContent = formatLapTime(carLapStartMs[viewedCarIdx]);
  padLastEl.className = viewedCarIdx === fastestLapDriverId ? 'fl-purple' : '';
  drawTraceOscilloscope();

  // MON-04: Tyre Thermodynamics & 2D Car Condition SVG
  const padCmpdEl = document.getElementById('pad-cmpd')!;
  padCmpdEl.textContent = d.tyre;
  if (padCmpdEl.dataset.cmpd !== d.tyre[0]) padCmpdEl.dataset.cmpd = d.tyre[0];
  const cIds = ['fl', 'fr', 'rl', 'rr'];
  const lDeltas = [-1.5, -2.5, 0.4, -0.6];
  for (let c = 0; c < 4; c++) {
    const t = Math.round(phys.cornerTemps[c]);
    const l = Math.max(5, Math.min(100, Math.round(d.tyreLife + lDeltas[c])));
    document.getElementById(`pad-t-${cIds[c]}`)!.textContent = `${t}°C`;
    document.getElementById(`pad-l-${cIds[c]}`)!.textContent = `${l}%`;
    const el = document.getElementById(`pad-w-${cIds[c]}`)!;
    const z = getTyreThermalZone(d.tyre, t);
    el.className = `pad-wheel${z === 'over' ? ' over' : z === 'hot' ? ' hot' : z === 'cold' ? ' cold' : ''}`;
  }
  (document.getElementById('pad-grain-bar') as HTMLElement).style.width = `${Math.round(phys.graining)}%`;
  document.getElementById('pad-grain-pct')!.textContent = `${Math.round(phys.graining)}%`;
  (document.getElementById('pad-blist-bar') as HTMLElement).style.width = `${Math.round(phys.blistering)}%`;
  document.getElementById('pad-blist-pct')!.textContent = `${Math.round(phys.blistering)}%`;
  document.getElementById('pad-carcass')!.textContent = `${Math.round(phys.carcassTemp)}°C · ${
    phys.outLapWarmup > 0.1 ? `WARM ${Math.round((1 - phys.outLapWarmup) * 100)}%` : 'OK'
  }`;
  const isSprintSession = weekend.getMeta().id === 'SPRINT';
  const cmpdOk = isSprintSession || rules.checkMandatoryTyres(d.usedCompounds);
  document.getElementById('pad-marbles')!.textContent = `${
    phys.marblesPenaltySec > 0 ? 'MARBLES!' : 'CLEAN'
  } · ${isSprintSession ? 'SPRINT (FREE)' : cmpdOk ? '2-CMPD OK' : `${d.usedCompounds.length}/2`}`;

  // Update 2D SVG Car Health Schematic
  document.getElementById('svg-fw')?.setAttribute('class', dmgClass(d.damage.frontWing));
  document.getElementById('svg-flr')?.setAttribute('class', dmgClass(d.damage.floor));
  document.getElementById('svg-sp-l')?.setAttribute('class', dmgClass(d.damage.sidepods));
  document.getElementById('svg-sp-r')?.setAttribute('class', dmgClass(d.damage.sidepods));
  document.getElementById('svg-pu')?.setAttribute('class', dmgClass(d.damage.powerUnit));
  document.getElementById('svg-rw')?.setAttribute('class', dmgClass(d.damage.rearWing));
  document.getElementById('svg-susp')?.setAttribute('class', dmgClass(d.damage.suspension));

  const minDmg = Math.min(
    d.damage.frontWing,
    d.damage.floor,
    d.damage.sidepods,
    d.damage.powerUnit,
    d.damage.rearWing,
    d.damage.suspension,
  );
  const dmgFwEl = document.getElementById('pad-dmg-fw');
  const dmgFlrEl = document.getElementById('pad-dmg-flr');
  const dmgPuEl = document.getElementById('pad-dmg-pu');
  if (dmgFwEl) {
    dmgFwEl.textContent = `FW ${Math.round(d.damage.frontWing)}%`;
    dmgFwEl.className = dmgClass(d.damage.frontWing);
  }
  if (dmgFlrEl) {
    dmgFlrEl.textContent = `FLR ${Math.round(d.damage.floor)}%`;
    dmgFlrEl.className = dmgClass(d.damage.floor);
  }
  if (dmgPuEl) {
    dmgPuEl.textContent = `PU ${Math.round(d.damage.powerUnit)}%`;
    dmgPuEl.className = dmgClass(d.damage.powerUnit);
  }

  const dmgStatusEl = document.getElementById('pad-dmg-status')!;
  dmgStatusEl.className = `pw-dmg-stat ${dmgClass(minDmg)}`;
  dmgStatusEl.textContent = d.dnf
    ? 'RETIRED · DNF'
    : d.damage.frontWing < 55
      ? `PIT REPLACE WING (${Math.round(d.damage.frontWing)}%)`
      : minDmg < 75
        ? `MINOR DMG (${Math.round(minDmg)}%)`
        : `ALL OK ${Math.round(minDmg)}%`;

  // MON-05: Weather Forecast, Aero, Slipstream & F1 Phenomena
  const wx = weather.getSnapshot(carLaps[viewedCarIdx]);
  document.getElementById('pad-pos')!.textContent = d.dnf ? 'DNF' : `P${d.position} · ${st.mode}`;
  document.getElementById('pad-wx-now')!.textContent = `${wx.country} · ${WX_SHORT[wx.condition]} (${wx.trend}) · ${wx.waterDepthMm.toFixed(1)}mm · ${Math.round(wx.windKmh)}km/h · REC ${wx.recommendedTyre}`;
  for (let k = 0; k < 4; k++) {
    const slot = wx.forecast[k];
    const el = document.getElementById(`pad-fc-${k}`)!;
    const isRain = slot.condition === 'LIGHT_RAIN' || slot.condition === 'HEAVY_RAIN';
    el.className = `pw-fc-slot${isRain ? ' rain' : ''}`;
    el.innerHTML = `<span>${slot.label}</span><b>${WX_SHORT[slot.condition]}</b><small>${slot.rainPct}%</small>`;
  }

  (document.getElementById('pad-tow-bar') as HTMLElement).style.width = `${Math.min(100, Math.round((phys.slipstreamKmh / 11.5) * 100))}%`;
  document.getElementById('pad-tow-val')!.textContent = `+${phys.slipstreamKmh.toFixed(1)} km/h`;
  (document.getElementById('pad-dirty-bar') as HTMLElement).style.width = `${Math.min(100, Math.round((phys.dirtyAirLossPct / 18) * 100))}%`;
  document.getElementById('pad-dirty-val')!.textContent = `-${Math.round(phys.dirtyAirLossPct)}% DF`;
  (document.getElementById('pad-rubber-bar') as HTMLElement).style.width = `${Math.round(env.rubberPct)}%`;
  document.getElementById('pad-rubber-val')!.textContent = `${Math.round(env.rubberPct)}% (${env.gripFactor.toFixed(2)}x)`;
  document.getElementById('pad-lico')!.textContent = `${phys.liftAndCoast ? 'ON' : 'OFF'} · ${phys.fuelBurnPerLap.toFixed(2)}kg/L · ${Math.round(phys.brakeTemp)}°/${Math.round(phys.puTemp)}°`;

  const inStraight = sceneCtrl.isCarInStraight(viewedCarIdx);
  const allowedAero = rules.getAllowedAero();
  const aeroActive = allowedAero !== 'OFF' && (d.aeroMode === 'X' || (d.aeroMode === 'AUTO' && inStraight));
  const aeroStr = !aeroActive ? 'Z-MODE' : allowedAero === 'FULL' ? 'X-FULL' : 'X-PART';
  document.getElementById('pad-aero')!.textContent = `${aeroStr} · ${d.overtakeEligible ? 'MOM' : 'OFF'} · W${st.warnings}/3`;

  // MON-06: Team Strategy, Explicit Pit Compound Picker & Live Engineer Log
  const ctrlIdx = d.isPlayer ? viewedCarIdx : 0;
  const cd = drivers[ctrlIdx];
  const cpInf = sceneCtrl.getPitInfo(ctrlIdx);
  const { strategyError } = raceEngineerEffects(getCareerState(), ctrlIdx);
  const gapAhead = drivers.reduce((gap, other) => !other.dnf && !other.inPit && other.gapSeconds < cd.gapSeconds
    ? Math.min(gap, cd.gapSeconds - other.gapSeconds) : gap, Infinity);
  // Lower-rated engineers need a larger safety margin before calling an undercut.
  const undercut = gapAhead <= 2.5 - strategyError && cd.tyreLife < 32 - 5 * strategyError;
  const remLaps = Math.max(1, ACTIVE_SESSION_LAPS - carLaps[viewedCarIdx]);
  document.getElementById('pad-team-strat')!.textContent = getTeamPlanSummary(d.teamShort, remLaps, wx, isSprintSession);
  syncPlanBar('pad-plan', document.getElementById('pad-team-strat'), ctrlIdx === 1 ? 1 : 0, weekend.getMeta().kind === 'RACE');
  document.querySelectorAll<HTMLButtonElement>('#pad-cmpd-strip .pw-cmpd-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.cmpd === cd.pendingPitCompound);
  });
  document.getElementById('pad-pit-strat')!.textContent = cd.dnf
    ? 'DNF'
    : cpInf.phase !== 'NONE'
      ? `IN PIT (${cpInf.phase})`
      : cpInf.requested
        ? `BOX -> ${cpInf.compound}${cd.damage.frontWing < 65 ? ' + WING' : ''}`
        : cd.damage.frontWing < 60
          ? 'BOX FOR WING!'
        : undercut
            ? 'UNDERCUT WINDOW'
            : 'STAY OUT';
  document.getElementById('pad-cmd-pace')!.textContent = `PACE: ${PACE_SHORT[cd.paceMode]}`;
  const padFuelBtn = document.getElementById('pad-cmd-fuel');
  if (padFuelBtn) {
    setText(padFuelBtn, `FUEL: ${cd.fuelMode === 'CONSERVE' ? 'SAVE' : cd.fuelMode === 'BALANCED' ? 'BAL' : 'PUSH'}`);
  }
  document.getElementById('pad-cmd-aero')!.textContent = `AERO: ${cd.aeroMode}`;
  document.getElementById('pad-cmd-ers')!.textContent = `ERS: ${ERS_SHORT[cd.ersMode]}`;
  const padAutoBtn = document.getElementById('pad-cmd-auto');
  if (padAutoBtn) {
    padAutoBtn.classList.toggle('active', autoManagePlayer);
    setText(padAutoBtn, autoManagePlayer ? 'AUTO ON' : 'AUTO');
    padAutoBtn.setAttribute('aria-pressed', String(autoManagePlayer));
  }
  const padPlanBtn = document.getElementById('pad-cmd-plan') as HTMLButtonElement | null;
  if (padPlanBtn) {
    if (isRaceMeta) {
      padPlanBtn.disabled = false;
      setText(padPlanBtn, '📊 PLAN');
    } else {
      const unlocked = weekend.isSetupUnlocked();
      padPlanBtn.disabled = !unlocked;
      setText(padPlanBtn, unlocked ? `⚙ ${Math.round(weekend.getSetupState(ctrlIdx === 1 ? 1 : 0).confidencePct)}%` : '🔒 PF');
    }
  }
  const padBoxBtn = document.getElementById('pad-cmd-box') as HTMLButtonElement | null;
  if (padBoxBtn) {
    if (!isRaceMeta) {
      const inGar = sceneCtrl.isCarInGarage(ctrlIdx);
      const elim = weekend.isEliminated(ctrlIdx);
      padBoxBtn.classList.toggle('armed', !inGar && (cpInf.requested || cpInf.phase !== 'NONE'));
      padBoxBtn.disabled = elim || cpInf.phase !== 'NONE' || (!inGar && cpInf.requested);
      setText(
        padBoxBtn,
        elim
          ? 'OUT'
          : cpInf.phase === 'GARAGE_EXIT' || cpInf.phase === 'EXIT'
            ? 'EXIT'
            : cpInf.phase === 'GARAGE_ENTRY' || cpInf.phase === 'ENTRY' || cpInf.phase === 'BOX'
              ? 'INLAP'
              : inGar
                ? `OUT ${cd.code}`
                : cpInf.requested
                  ? 'IN...'
                  : `BOX ${cd.code}`,
      );
    } else {
      padBoxBtn.disabled = cd.dnf || cpInf.phase !== 'NONE';
      padBoxBtn.classList.toggle('armed', cpInf.requested && cpInf.phase === 'NONE');
      setText(
        padBoxBtn,
        cd.dnf
          ? 'OUT'
          : cpInf.phase === 'BOX'
            ? `BOX ${Math.ceil(cpInf.timerSec)}s`
            : cpInf.phase !== 'NONE'
              ? 'PIT 80'
              : cpInf.requested
                ? `CANCEL (${cpInf.compound[0]})`
                : `BOX (${cd.pendingPitCompound[0]})`,
      );
    }
  }

  const rank = sorted.findIndex((x) => x.id === d.id);
  const ahead = rank > 0 ? sorted[rank - 1] : null;
  const behind = rank >= 0 && rank < sorted.length - 1 ? sorted[rank + 1] : null;
  const intAhead = ahead ? `+${Math.max(0.02, d.gapSeconds - ahead.gapSeconds).toFixed(2)}s` : '—';
  const intBehind = behind ? `-${Math.max(0.02, behind.gapSeconds - d.gapSeconds).toFixed(2)}s` : '—';
  document.getElementById('pad-gaps')!.textContent =
    d.position === 1 ? `LDR / — / ${behind ? `${behind.code} (${intBehind})` : '—'}` : `+${d.gapSeconds.toFixed(1)}s / ${intAhead} / ${behind ? intBehind : '—'}`;

  document.getElementById('pad-event-log')!.innerHTML = engineerLogs
    .slice(0, 8)
    .map((e) => `<div class="pw-log-item ${e.level}">${e.msg}</div>`)
    .join('');

  // MON-06 Sub-tabs: Engineer Log vs FIA Stewards vs Pit Stop Times
  document.querySelectorAll<HTMLButtonElement>('#pad-m6-tabs .pw-m6-tab').forEach((t) => {
    t.classList.toggle('active', t.dataset.m6 === mon6Tab);
  });
  document.getElementById('pad-event-log')?.classList.toggle('hidden', mon6Tab !== 'log');
  document.getElementById('pad-fia-panel')?.classList.toggle('hidden', mon6Tab !== 'fia');
  document.getElementById('pad-pits-list')?.classList.toggle('hidden', mon6Tab !== 'pits');

  const drvPits = pitStopHistory.filter((r) => r.carId === viewedCarIdx);
  const lastDrvPit = drvPits[drvPits.length - 1];
  const bestPitAll = pitStopHistory.find((r) => r.id === fastestPitRecordId);
  const pitSumEl = document.getElementById('pad-pit-summary')!;
  const lastTxt = lastDrvPit
    ? `${lastDrvPit.stationarySec.toFixed(2)}s (${lastDrvPit.exited ? `${lastDrvPit.pitLaneSec.toFixed(1)}s` : 'LANE'})`
    : '—';
  const bestTxt = bestPitAll ? `${bestPitAll.code} ${bestPitAll.stationarySec.toFixed(2)}s` : '—';
  pitSumEl.innerHTML = `${lastTxt} / <strong class="${bestPitAll ? 'fl-purple' : ''}">${bestTxt}</strong>`;

  const sortedPits = [...pitStopHistory].sort((a, b) => a.stationarySec - b.stationarySec);
  document.getElementById('pad-pits-list')!.innerHTML = sortedPits.length
    ? sortedPits
        .slice(0, 12)
        .map(
          (r, idx) => `<div class="fia-row ${idx === 0 ? 'served' : ''}">
            <div class="fia-row-top">
              <span>#${idx + 1} · L${r.lap} · ${r.code} (${r.compound[0]})</span>
              <span class="fia-row-tag ${idx === 0 ? 'fl-purple' : ''}">${r.stationarySec.toFixed(2)}s · ${r.exited ? `${r.pitLaneSec.toFixed(1)}s` : 'LANE'}</span>
            </div>
            <div class="fia-row-reason">${r.teamShort} Crew${r.repairedWing ? ' · Wing Repaired' : ''}${r.servedPenaltySec > 0 ? ` · +${r.servedPenaltySec}s Pen` : ''}</div>
          </div>`,
        )
        .join('')
    : `<div class="fia-row"><div class="fia-row-reason">Belum ada pit stop tercatat.</div></div>`;

  const unservedCount = raceDirector.getUnservedCount(viewedCarIdx);
  const fiaBadge = document.getElementById('pad-fia-badge')!;
  fiaBadge.textContent = String(unservedCount);
  fiaBadge.classList.toggle('hidden', unservedCount === 0);

  const scopeBtn = document.getElementById('pad-fia-scope')!;
  scopeBtn.textContent = fiaScopeMine ? `${d.code} ONLY` : 'ALL FIA';
  const fiaRecords = fiaScopeMine
    ? raceDirector.getDecisions(viewedCarIdx)
    : raceDirector.getDecisions();
  document.getElementById('pad-fia-summary')!.textContent =
    d.totalPenaltySec > 0
      ? `${d.code} PENALTY: +${d.totalPenaltySec}s (${d.unservedPenaltySec > 0 ? 'UNSERVED' : 'SERVED'})`
      : `${d.code} STEWARD RECORD · W${raceDirector.getWarnings(viewedCarIdx)}/3`;
  document.getElementById('pad-fia-list')!.innerHTML = fiaRecords.length
    ? fiaRecords
        .slice(0, 14)
        .map((dec) => {
          const rowCls =
            dec.status === 'SERVED'
              ? 'served'
              : dec.stage === 'PENALTY' || dec.stage === 'DSQ'
                ? 'penalty'
                : dec.stage.toLowerCase();
          const tag =
            dec.stage === 'PENALTY'
              ? `+${dec.penaltySec}s (${dec.status})`
              : dec.stage === 'INVESTIGATING'
                ? 'INVESTIGATING'
                : dec.stage;
          return `<div class="fia-row ${rowCls}">
            <div class="fia-row-top">
              <span>L${dec.lap} · ${dec.code} · ${dec.offence} (${dec.article})</span>
              <span class="fia-row-tag">${tag}</span>
            </div>
            <div class="fia-row-reason">${dec.reason}</div>
          </div>`;
        })
        .join('')
    : `<div class="fia-row"><div class="fia-row-reason">Tidak ada catatan pelanggaran atau investigasi FIA untuk ${fiaScopeMine ? d.code : 'sesi ini'}.</div></div>`;
}

function bindTacticsHelp(pane: HTMLElement) {
  const help = pane.querySelector<HTMLElement>('.tac-help')!;
  let timer = 0;
  let held: HTMLButtonElement | null = null;
  for (const button of pane.querySelectorAll<HTMLButtonElement>('button')) {
    const meaning = button.dataset.val
      ? `Agresivitas menyalip · ${button.dataset.val}`
      : button.id.endsWith('-def-btn') ? 'Izinkan pembalap memblokir lawan'
      : button.id.endsWith('-kerb-btn') ? 'Serang atau hindari kerb'
      : button.id.endsWith('-hold-btn') ? 'HOLD mencegah menyalip rekan setim'
      : `Tukar posisi dalam ${SWAP_RANGE_SEC} dtk · ketuk lagi untuk membatalkan`;
    button.setAttribute('aria-description', meaning);
    button.addEventListener('contextmenu', e => {
      if (cornerCards.matches) e.preventDefault();
    });
    button.addEventListener('pointerdown', e => {
      if (!cornerCards.matches || !e.isPrimary) return;
      held = null;
      window.clearTimeout(timer);
      help.classList.add('hidden');
      timer = window.setTimeout(() => {
        held = button;
        help.textContent = meaning;
        help.classList.remove('hidden');
      }, 450);
    });
    const release = () => {
      window.clearTimeout(timer);
      help.classList.add('hidden');
    };
    for (const event of ['pointerup', 'pointercancel', 'pointerleave']) button.addEventListener(event, release);
    button.addEventListener('click', e => {
      if (button.getAttribute('aria-disabled') === 'true' || (e.detail && held === button)) {
        e.stopImmediatePropagation();
        e.preventDefault();
      }
      held = null;
    });
  }
}

// Click driver cards, tabs, 3-mode setup, tactics & pit selector
const cornerCards = window.matchMedia('(orientation: landscape) and (max-height: 480px)');
const pitDraft: (TyreCompound | null)[] = [null, null];
const pitNames = { SOFT: 'Soft', MEDIUM: 'Medium', HARD: 'Hard', INTER: 'Intermediate', WET: 'Wet' };
const pitWheel = (compound: TyreCompound) => `<svg aria-hidden="true" viewBox="0 0 40 40" class="pit-wheel ${compound[0]}">
  <circle cx="20" cy="20" r="19" fill="#090c11" stroke="#525967"/>
  <circle cx="20" cy="20" r="15" fill="none" stroke="currentColor" stroke-width="3"/>
  <circle cx="20" cy="20" r="9" fill="#151a20" stroke="#808997" stroke-width="2"/>
  <path d="M20 11v18M11 20h18M14 14l12 12M14 26l12-12" stroke="#566170" stroke-width="2"/>
  <circle cx="20" cy="20" r="3" fill="#bcc7d1"/>
</svg>`;
function isPitPanelOpen(): boolean {
  return [0, 1].some((i) => quickTabs[i] === 'pit' && hudPanels.isOpen(`driver-${i}`));
}
function openPit(i: number) {
  hudPanels.open(`driver-${i}`);
  quickTabs[i] = null;
  document.querySelector<HTMLButtonElement>(`#drv-box-${i} [data-tab="pit"]`)!.click();
}
document.getElementById('pit-center')!.onclick = e => {
  e.stopPropagation();
  if (isPitPanelOpen()) {
    hudPanels.close();
    syncUI();
  } else openPit(viewedCarIdx === 1 ? 1 : 0);
};
for (let i = 0; i < 2; i++) {
  // Keep the live SVG outside the switchable panes only on mobile.
  const card = document.getElementById(`drv-box-${i}`)!;
  const dial = card.querySelector('.tel-dial-wrap')!;
  const telGrid = dial.parentElement!;
  const body = card.querySelector<HTMLElement>('.drv-body')!;
  const quickPanel = card.querySelector<HTMLElement>('.drv-quick')!;
  const trigger = card.querySelector<HTMLButtonElement>('.drv-trigger')!;
  const placeDial = () => {
    if (!quickPanel.classList.contains('hidden')) hudPanels.close();
    (cornerCards.matches ? card : telGrid).prepend(dial);
    (cornerCards.matches ? quickPanel : card).append(body);
    body.querySelector('[data-tab="tel"]')!.textContent = cornerCards.matches ? 'Data' : 'TEL';
    body.querySelector('[data-tab="tac"]')!.textContent = cornerCards.matches ? 'Taktik' : 'TAC';
    body.querySelector('[data-tab="set"]')!.textContent = cornerCards.matches ? 'Set' : 'SET';
    body.querySelector('[data-tab="pit"]')!.textContent = cornerCards.matches ? 'Pit' : 'PIT';
  };
  cornerCards.addEventListener('change', placeDial);
  placeDial();

  const selectDriver = () => {
    if (viewedCarIdx !== i) clearTraceBuffers();
    viewedCarIdx = i;
    sceneCtrl.setActiveCar(i);
    syncUI();
  };
  trigger.addEventListener('click', () => {
    quickTabs[i] = null;
    selectDriver();
  });
  card.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('button, .drv-quick')) return;
    selectDriver();
  });

  document.querySelectorAll<HTMLButtonElement>(`#drv-box-${i} .drv-tab-btn`).forEach((tBtn) => {
    tBtn.addEventListener('click', () => {
      const tab = tBtn.dataset.tab as typeof activeDrvTabs[number];
      if (cornerCards.matches) {
        pitDraft[i] = null;
        quickTabs[i] = quickTabs[i] === tab ? null : tab;
        resetScroll(body.querySelector('.drv-panes')!);
      } else activeDrvTabs[i] = tab;
      viewedCarIdx = i;
      sceneCtrl.setActiveCar(i);
      syncUI();
    });
  });

  // Tab 2 (SET): Pace, Fuel, ERS (3 modes each) & Header Aero
  document.querySelectorAll<HTMLButtonElement>(`#d${i}-pace-seg .dot-pip`).forEach((b) => {
    b.addEventListener('click', () => {
      const next = b.dataset.val as PaceMode;
      const prev = drivers[i].paceMode;
      drivers[i].paceMode = next;
      if (next !== prev && (next === 'PUSH' || next === 'CONSERVE')) {
        const isRaceCmd = weekend.getMeta().kind === 'RACE';
        const wxCmd = weather.getSnapshot(Math.max(1, ...carLaps));
        const flagCmd: RaceFlag = isRaceCmd ? rules.getFlag() : 'GREEN';
        displayRadioExchange(
          teamRadio.handleCommand(
            drivers[i],
            next === 'PUSH' ? 'PACE_PUSH' : 'PACE_CONSERVE',
            buildRadioContext(drivers[i], flagCmd, wxCmd, isRaceCmd),
          ),
          i + ':pace',
          () => drivers[i].paceMode === next && !drivers[i].dnf && !sceneCtrl.isCarInGarage(i),
        );
      }
      syncUI();
    });
  });

  document.querySelectorAll<HTMLButtonElement>(`#d${i}-fuel-seg .dot-pip`).forEach((b) => {
    b.addEventListener('click', () => {
      drivers[i].fuelMode = b.dataset.val as FuelMode;
      syncUI();
    });
  });

  document.querySelectorAll<HTMLButtonElement>(`#d${i}-ers-seg .ers-m-btn`).forEach((b) => {
    b.addEventListener('click', () => {
      const val = b.dataset.val!;
      const d = drivers[i];
      if (val === 'HARVEST') d.ersMode = 'HARVEST';
      else if (val === 'BALANCED') d.ersMode = 'BALANCED';
      else {
        d.ersMode = rules.isOvertakeEnabled(carLaps[i]) && d.overtakeEligible ? 'MOM' : 'ATTACK';
      }
      syncUI();
    });
  });

  document.getElementById(`d${i}-aero-btn`)?.addEventListener('click', () => {
    const d = drivers[i];
    d.aeroMode = AERO_ORDER[(AERO_ORDER.indexOf(d.aeroMode) + 1) % AERO_ORDER.length];
    syncUI();
  });

  // Tab 3 (TAC): Driver Racecraft Orders (with Natural Two-Way Radio & Driver Swap)
  bindTacticsHelp(document.getElementById(`d${i}-pane-tac`)!);
  document.querySelectorAll<HTMLButtonElement>(`#d${i}-atk-seg .risk-btn`).forEach((b) => {
    b.addEventListener('click', () => {
      const next = b.dataset.val as OvertakeAggression;
      const prev = drivers[i].tactics.overtake;
      drivers[i].tactics.overtake = next;
      if (next !== prev && (next === 'HIGH' || next === 'LOW')) {
        const isRaceCmd = weekend.getMeta().kind === 'RACE';
        const wxCmd = weather.getSnapshot(Math.max(1, ...carLaps));
        const flagCmd: RaceFlag = isRaceCmd ? rules.getFlag() : 'GREEN';
        displayRadioExchange(
          teamRadio.handleCommand(
            drivers[i],
            next === 'HIGH' ? 'OVERTAKE_HIGH' : 'OVERTAKE_LOW',
            buildRadioContext(drivers[i], flagCmd, wxCmd, isRaceCmd),
          ),
          i + ':attack',
          () => drivers[i].tactics.overtake === next && !drivers[i].dnf && !sceneCtrl.isCarInGarage(i),
        );
      }
      syncUI();
    });
  });

  document.getElementById(`d${i}-def-btn`)?.addEventListener('click', () => {
    drivers[i].tactics.defend = !drivers[i].tactics.defend;
    const defend = drivers[i].tactics.defend;
    const isRaceCmd = weekend.getMeta().kind === 'RACE';
    const wxCmd = weather.getSnapshot(Math.max(1, ...carLaps));
    const flagCmd: RaceFlag = isRaceCmd ? rules.getFlag() : 'GREEN';
    displayRadioExchange(
      teamRadio.handleCommand(
        drivers[i],
        defend ? 'DEFEND_ON' : 'DEFEND_OFF',
        buildRadioContext(drivers[i], flagCmd, wxCmd, isRaceCmd),
      ),
      i + ':defend',
      () => drivers[i].tactics.defend === defend && !drivers[i].dnf && !sceneCtrl.isCarInGarage(i),
    );
    syncUI();
  });

  document.getElementById(`d${i}-kerb-btn`)?.addEventListener('click', () => {
    drivers[i].tactics.avoidKerbs = !drivers[i].tactics.avoidKerbs;
    syncUI();
  });

  document.getElementById(`d${i}-hold-btn`)?.addEventListener('click', () => {
    drivers[i].tactics.holdPosition = !drivers[i].tactics.holdPosition;
    if (drivers[i].tactics.holdPosition) {
      const isRaceCmd = weekend.getMeta().kind === 'RACE';
      const wxCmd = weather.getSnapshot(Math.max(1, ...carLaps));
      const flagCmd: RaceFlag = isRaceCmd ? rules.getFlag() : 'GREEN';
      displayRadioExchange(
        teamRadio.handleCommand(
          drivers[i],
          'HOLD_ON',
          buildRadioContext(drivers[i], flagCmd, wxCmd, isRaceCmd),
        ),
        i + ':hold',
        () => drivers[i].tactics.holdPosition && !drivers[i].dnf && !sceneCtrl.isCarInGarage(i),
      );
    }
    syncUI();
  });

  document.getElementById(`d${i}-swap-btn`)?.addEventListener('click', () => {
    requestTeamSwap(i, i === 0 ? 1 : 0);
  });

  // Tab 4 (PIT): Direct Compound Picker & Box Button
  const pitPane = document.getElementById(`d${i}-pane-pit`)!;
  const box = pitPane.querySelector<HTMLButtonElement>('.pit-cta-btn')!;
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'pit-mobile';
  cancel.textContent = 'Batal';
  cancel.onclick = () => hudPanels.close();
  box.before(cancel);
  const swap = cancel.cloneNode() as HTMLButtonElement;
  swap.id = 'pit-swap-' + i;
  swap.onclick = e => { e.stopPropagation(); openPit(1 - i); };
  pitPane.querySelector('.pit-meta-bar')!.append(swap);
  const hint = document.getElementById(`d${i}-pit-rec`)!;
  document.querySelectorAll<HTMLButtonElement>(`#d${i}-pit-cmpds .pp-ring`).forEach((pBtn) => {
    const chosen = pBtn.dataset.cmpd as TyreCompound;
    pBtn.setAttribute('aria-label', pitNames[chosen]);
    pBtn.innerHTML = chosen[0] + pitWheel(chosen);
    let held = false, timer = 0;
    pBtn.oncontextmenu = e => { if (cornerCards.matches) e.preventDefault(); };
    pBtn.onpointerdown = e => {
      held = false;
      if (!cornerCards.matches || !e.isPrimary || pBtn.disabled) return;
      pBtn.setPointerCapture(e.pointerId);
      timer = window.setTimeout(() => {
        held = true;
        hint.dataset.held = chosen;
        hint.textContent = pitNames[chosen];
      }, 420);
    };
    pBtn.onlostpointercapture = () => {
      clearTimeout(timer);
      delete hint.dataset.held;
      hint.textContent = hint.title;
    };
    pBtn.addEventListener('click', e => {
      if (held && e.detail) return;
      const d = drivers[i];
      const pitInfo = sceneCtrl.getPitInfo(i);
      if (d.dnf || pitInfo.phase !== 'NONE') return;
      if (cornerCards.matches) pitDraft[i] = chosen;
      else d.pendingPitCompound = chosen;
      if (!cornerCards.matches && pitInfo.requested) {
        sceneCtrl.requestPitStop(i, chosen, d.unservedPenaltySec, d.damage.frontWing < 65);
      }
      syncUI();
    });
  });

  let lastBox = -Infinity;
  box.addEventListener('click', () => {
    const d = drivers[i];
    const pitInfo = sceneCtrl.getPitInfo(i);
    if (d.dnf || pitInfo.phase !== 'NONE') return;

    if (cornerCards.matches && performance.now() - lastBox < 450) return;
    lastBox = performance.now();
    const draft = cornerCards.matches ? pitDraft[i] : null;
    if (draft) d.pendingPitCompound = draft;
    pitDraft[i] = null;
    if (rules.getFlag() === 'RED' && ACTIVE_REGULATIONS.pitLane.freeRedFlagTyreChange) {
      const chosen = d.pendingPitCompound;
      rfChoiceCompound[i] = chosen;
      d.pitRequested = false;
      sceneCtrl.cancelPitStop(i);
      showToast(`RED FLAG TYRE SELECTED · ${d.code} -> ${chosen}`, 'info', 2200);
      syncUI();
      return;
    }

    if (pitInfo.requested && draft && draft !== pitInfo.compound) {
      sceneCtrl.requestPitStop(i, draft, d.unservedPenaltySec, d.damage.frontWing < 65);
      showToast(`BOX ${d.code} → ${draft}`, 'info', 2200);
    } else if (pitInfo.requested) {
      sceneCtrl.cancelPitStop(i);
      d.pitRequested = false;
    } else {
      const chosen = d.pendingPitCompound;
      const repair = d.damage.frontWing < 65;
      d.pitRequested = true;
      d.repairRequested = repair;
      sceneCtrl.requestPitStop(i, chosen, d.unservedPenaltySec, repair);
      if (cornerCards.matches && !sceneCtrl.getPitInfo(i).requested) {
        d.pitRequested = false;
        d.repairRequested = false;
        showToast(`BOX ${d.code} · Tidak tersedia`, 'info', 2200);
        syncUI();
        return;
      }
      const isRaceBox = weekend.getMeta().kind === 'RACE';
      const wxBox = weather.getSnapshot(Math.max(1, ...carLaps));
      displayRadioExchange(
        teamRadio.handleCommand(
          d,
          'BOX_CALL',
          buildRadioContext(d, isRaceBox ? rules.getFlag() : 'GREEN', wxBox, isRaceBox),
        ),
        i + ':box',
        () => d.pitRequested && !d.inPit && !d.dnf,
      );
      showToast(
        `${d.code} BOX THIS LAP -> ${d.teamShort} (${chosen}${repair ? ' + WING' : ''}${
          d.unservedPenaltySec > 0 ? ` + ${d.unservedPenaltySec}s` : ''
        })`,
        'info',
        2300,
      );
    }
    syncUI();
  });
}

// Leaderboard compact/expanded toggle & mode switcher
function syncLbToggleUi() {
  const compact = lbPanelEl.classList.contains('collapsed');
  lbToggleBtn.textContent = compact ? '+' : '−';
  lbToggleBtn.title = compact ? 'Expand standings' : 'Collapse standings';
  lbToggleBtn.setAttribute('aria-label', compact ? 'Expand standings' : 'Collapse standings');
  lbToggleBtn.setAttribute('aria-expanded', String(!compact));
}
syncLbToggleUi();

lbToggleBtn.addEventListener('click', () => {
  lbPanelEl.classList.toggle('collapsed');
  syncLbToggleUi();
  lastLbRenderMs = 0;
  renderLeaderboard(true);
  scrollLeaderboardToFocus();
  reveal(lbListEl);
});

document.getElementById('lb-mode-prev')?.addEventListener('click', () => {
  lbModeIdx = (lbModeIdx - 1 + LB_MODES.length) % LB_MODES.length;
  renderLeaderboard(true);
});

document.getElementById('lb-mode-next')?.addEventListener('click', () => {
  lbModeIdx = (lbModeIdx + 1) % LB_MODES.length;
  renderLeaderboard(true);
});

// Speed-Up controls (synced between Track HUD and Pitwall Monitor Bar)
const SPD_SHORT_MQ = window.matchMedia('(orientation: landscape) and (max-height: 480px), (min-width: 700px) and (max-width: 1099px)');
let spdCompactLast: SpeedMultiplier = 1;
let lastViewSpeed: SpeedMultiplier = 1;
const spdCompactEl = document.getElementById('spd-compact');
const spdCurBtn = document.getElementById('spd-cur-btn') as HTMLButtonElement | null;
const spdMenuEl = document.getElementById('spd-menu');
const spdPauseBtn = document.getElementById('spd-pause-toggle') as HTMLButtonElement | null;

// 05-speed: compact mobile control (pause + active rate + vertical list) mirrors the shared
// speed state so Track HUD buttons, compact control and Pitwall strip never disagree.
function syncSpdCompactUi() {
  const paused = speedMultiplier === 0;
  if (spdCurBtn) spdCurBtn.textContent = `${paused ? spdCompactLast : speedMultiplier}× ▴`;
  if (spdPauseBtn) {
    spdPauseBtn.textContent = paused ? '▶' : 'Ⅱ';
    spdPauseBtn.classList.toggle('active', paused);
    spdPauseBtn.setAttribute('aria-pressed', String(paused));
  }
  spdMenuEl?.querySelectorAll<HTMLButtonElement>('.spd-opt').forEach((opt) => {
    const on = Number(opt.dataset.spd) === speedMultiplier;
    opt.classList.toggle('active', on);
    opt.setAttribute('aria-checked', String(on));
  });
}

function applySpeedMultiplier(mult: SpeedMultiplier) {
  speedMultiplier = mult;
  if (mult > 0) spdCompactLast = mult;
  sceneCtrl.setSpeedMultiplier(setupHoldsClock ? 0 : mult);
  document.querySelectorAll<HTMLButtonElement>('.spd-btn, .pw-spd-btn').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.spd) === mult);
  });
  syncSpdCompactUi();
  onSpeedForRaceView(mult);
}

document.querySelectorAll<HTMLButtonElement>('.spd-btn, .pw-spd-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    applySpeedMultiplier(Number(btn.dataset.spd) as SpeedMultiplier);
  });
});

// 05-speed: opening/closing the list never touches the speed; picking a rate reuses
// applySpeedMultiplier so the Pitwall strip stays in sync. Outside taps, Escape and leaving
// the short-landscape HUD close the list without selecting.
function setSpdMenuOpen(open: boolean) {
  if (open) {
    audioMixerPopEl?.classList.add('hidden');
    audioMixerBtnEl?.setAttribute('aria-expanded', 'false');
  }
  spdMenuEl?.classList.toggle('hidden', !open);
  spdCurBtn?.setAttribute('aria-expanded', String(open));
  if (open && spdMenuEl) resetScroll(spdMenuEl);
}
setSpdMenuOpen(false);
syncSpdCompactUi();

spdCurBtn?.addEventListener('click', () => {
  setSpdMenuOpen(spdMenuEl?.classList.contains('hidden') ?? false);
});

spdPauseBtn?.addEventListener('click', () => {
  applySpeedMultiplier((speedMultiplier === 0 ? spdCompactLast : 0) as SpeedMultiplier);
});

spdMenuEl?.querySelectorAll<HTMLButtonElement>('.spd-opt').forEach((opt) => {
  opt.addEventListener('click', () => {
    applySpeedMultiplier(Number(opt.dataset.spd) as SpeedMultiplier);
    setSpdMenuOpen(false);
  });
});

document.addEventListener('pointerdown', (e) => {
  if (spdMenuEl?.classList.contains('hidden') ?? true) return;
  if (e.target instanceof Node && spdCompactEl?.contains(e.target)) return;
  setSpdMenuOpen(false);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') setSpdMenuOpen(false);
});

SPD_SHORT_MQ.addEventListener('change', (e) => {
  if (!e.matches) setSpdMenuOpen(false);
});

// 06-grip: compact mobile GRIP chip expands the weather/grip detail strip to the left.
// Opening/closing never touches simulation state; a second tap on the chip, outside taps,
// Escape and leaving the short-landscape HUD close the strip.
const GRIP_SHORT_MQ = window.matchMedia('(orientation: landscape) and (max-height: 480px)');
const gripCompactEl = document.getElementById('grip-compact');
const gripChipBtn = document.getElementById('rv-grip-btn') as HTMLButtonElement | null;
const gripDetailEl = document.getElementById('grip-detail');

function setGripDetailOpen(open: boolean) {
  if (open) {
    audioMixerPopEl?.classList.add('hidden');
    audioMixerBtnEl?.setAttribute('aria-expanded', 'false');
  }
  gripDetailEl?.classList.toggle('hidden', !open);
  gripChipBtn?.setAttribute('aria-expanded', String(open));
}

gripChipBtn?.addEventListener('click', () => {
  setGripDetailOpen(gripDetailEl?.classList.contains('hidden') ?? false);
});

document.addEventListener('pointerdown', (e) => {
  if (gripDetailEl?.classList.contains('hidden') ?? true) return;
  if (e.target instanceof Node && gripCompactEl?.contains(e.target)) return;
  setGripDetailOpen(false);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') setGripDetailOpen(false);
});

GRIP_SHORT_MQ.addEventListener('change', (e) => {
  if (!e.matches) setGripDetailOpen(false);
});

// 07-minimap: tap/click (or Enter/Space) toggles the top-right map compact ↔ expanded.
// The CSS box changes size; the scene re-syncs its 2D backing store to the CSS content box ×
// devicePixelRatio (crisp at any size/dpr) and keeps drawing real circuit geometry, the whole
// grid, camera focus, both player cars and the SC. No extra canvas or render loop is created.
let minimapExpanded = false;
let minimapSizeRaf = 0;

function syncMinimapChrome() {
  const trackName = activeCircuit?.shortLabel ?? 'Track';
  minimapCanvas.setAttribute('aria-expanded', String(minimapExpanded));
  minimapCanvas.setAttribute('aria-label', minimapExpanded ? 'Perkecil peta lintasan' : 'Perbesar peta lintasan');
  minimapCanvas.title = `${trackName} Map · ${minimapExpanded ? 'tap to compact' : 'tap to expand'}`;
}

function syncMinimapSize() {
  minimapSizeRaf = 0;
  const w = minimapCanvas.clientWidth;
  const h = minimapCanvas.clientHeight;
  if (w <= 0 || h <= 0) return;
  sceneCtrl.setMinimapViewSize(w, h);
}

function scheduleMinimapSizeSync() {
  if (minimapSizeRaf) return;
  minimapSizeRaf = requestAnimationFrame(syncMinimapSize);
}

function setMinimapExpanded(open: boolean) {
  if (open) {
    audioMixerPopEl?.classList.add('hidden');
    audioMixerBtnEl?.setAttribute('aria-expanded', 'false');
  }
  if (minimapExpanded === open) return;
  minimapExpanded = open;
  resizeMap(minimapCanvas, () => {
    minimapCanvas.classList.toggle('expanded', open);
    syncMinimapChrome();
    syncMinimapSize();
  });
}

minimapCanvas.addEventListener('click', () => {
  setMinimapExpanded(!minimapExpanded);
});

minimapCanvas.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    setMinimapExpanded(!minimapExpanded);
  }
});

document.addEventListener('pointerdown', (e) => {
  if (!minimapExpanded) return;
  if (e.target instanceof Node && minimapCanvas.contains(e.target)) return;
  setMinimapExpanded(false);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && minimapExpanded) setMinimapExpanded(false);
});

window.addEventListener('resize', scheduleMinimapSizeSync);
window.addEventListener('orientationchange', scheduleMinimapSizeSync);
syncMinimapChrome();
syncMinimapSize();

// ---- Tampilan balapan 3D / 2D. Pilihan pemain disimpan; 30x memakai 2D sementara, lalu kembali
// ke 3D saat kecepatan turun. Jeda di 30x tetap 2D. Tombol 3D/2D selalu menang atas mode otomatis.
const MAP_NAMES_KEY = 'f1manager2026.mapNames';
const raceStageEl = document.getElementById('race-stage')!;
const view2dCanvas = document.getElementById('view2d-canvas') as HTMLCanvasElement;
const view2dTools = document.getElementById('view2d-tools')!;
const view2dFollowBtn = document.getElementById('view2d-follow') as HTMLButtonElement;
const view2dNamesBtn = document.getElementById('view2d-names') as HTMLButtonElement;
let autoMapView = false;
let mapViewOn = false;
let cameraUiReady = false;
const lightViewEl = document.getElementById('light-view-offer')!;
let autoMapHintShown = false;
const raceMap = createRaceMap2d(view2dCanvas, drivers, {
  onPick: (car) => {
    if (car !== viewedCarIdx) selectViewedDriver(car);
  },
  onViewChange: () => {
    const zoomed = raceMap?.isZoomed() ?? false;
    view2dFollowBtn.textContent = zoomed ? 'Semua' : 'Ikuti';
    view2dFollowBtn.setAttribute('aria-pressed', String(zoomed));
    view2dFollowBtn.title = zoomed ? 'Lihat seluruh trek' : 'Ikuti mobil pilihan dari dekat';
    if (cameraUiReady) syncCameraUi();
  },
});

const mapFloorEls = ['drv-box-0', 'pit-center'].map((id) => document.getElementById(id)!)
  .concat(document.querySelector<HTMLElement>('.transport-pill')!);

/** Ruang peta = bagian layar di antara klasemen, bar atas, tombol peta, dan kartu pembalap. */
function syncMapArea() {
  if (!mapViewOn) return;
  const stage = raceStageEl.getBoundingClientRect();
  const bottomOf = (id: string) => {
    const r = document.getElementById(id)!.getBoundingClientRect();
    return r.height ? r.bottom - stage.top : 0;
  };
  const lb = lbPanelEl.getBoundingClientRect();
  const tools = view2dTools.getBoundingClientRect();
  // Di HUD Lama tombol PIT dan kecepatan berada di atas kartu, jadi ambil yang paling tinggi.
  let bottom = stage.height;
  for (const el of mapFloorEls) {
    const r = el.getBoundingClientRect();
    if (r.height) bottom = Math.min(bottom, r.top - stage.top);
  }
  const garage = document.getElementById('live-fp-garage')?.getBoundingClientRect();
  const right = Math.min(tools.left, garage?.width ? garage.left : Infinity) - stage.left;
  raceMap.setSafeArea(
    lb.width ? lb.right - stage.left : 0,
    Math.max(bottomOf('flag-banner'), bottomOf('timed-session-bar')),
    right > 0 ? right : stage.width,
    bottom,
  );
}
const mapAreaObserver = new ResizeObserver(syncMapArea);
for (const el of [raceStageEl, lbPanelEl, view2dTools, document.getElementById('drv-box-0')!,
  document.getElementById('flag-banner')!, document.getElementById('timed-session-bar')!]) mapAreaObserver.observe(el);

function syncRaceView() {
  // Pilihan 2D = 2D penuh, termasuk podium. Mode otomatis 30x kembali ke 3D untuk podium dan panel mobil.
  // Peta juga tampil selama model 3D belum siap.
  const on = !sceneCtrl.has3d() || sceneCtrl.isFlatCeremonyActive() ||
    (!sceneCtrl.isVictoryCeremonyActive() && (raceViewPref === '2d' ||
      (autoMapView && document.getElementById('drawer-car')!.classList.contains('hidden'))));
  if (on === mapViewOn) return;
  mapViewOn = on;
  if (on) lightViewEl.classList.add('hidden');
  raceStageEl.classList.toggle('view-2d', on);
  document.querySelectorAll<HTMLButtonElement>('#view-switch button').forEach((b) => {
    b.setAttribute('aria-pressed', String((b.dataset.view === '2d') === on));
  });
  if (on) {
    setMinimapExpanded(false);
    syncMapArea();
  }
  sceneCtrl.setMapView(on ? raceMap : null);
  if (cameraUiReady) {
    setCameraMenuOpen(false);
    syncCameraUi();
  }
}

function onSpeedForRaceView(mult: SpeedMultiplier) {
  if (mult === 0) return;
  const auto = mult === 30 && raceViewPref === '3d';
  // Memilih 30x lagi setelah pemain menekan 3D tidak memaksa peta kembali.
  if (auto && lastViewSpeed !== 30) {
    autoMapView = true;
    if (!autoMapHintShown && !gameMenu?.isVisible()) {
      autoMapHintShown = true;
      showToast('30× memakai peta 2D · ketuk 3D untuk kembali', 'info', 2600);
    }
  } else if (!auto) {
    autoMapView = false;
  }
  lastViewSpeed = mult;
  syncRaceView();
}

function chooseRaceView(view: '3d' | '2d', release = false) {
  raceViewPref = view;
  autoMapView = false;
  saveRaceView(view);
  // Model 3D tetap disimpan sampai sesi berikutnya supaya pemain bisa bolak-balik tanpa menunggu.
  sceneCtrl.setLightMode(view === '2d', release);
  if (view === '3d' && !sceneCtrl.has3d()) showToast('Menyiapkan 3D…', 'info', 1800);
  syncRaceView();
}

document.querySelectorAll<HTMLButtonElement>('#view-switch button').forEach((b) => {
  b.addEventListener('click', () => chooseRaceView(b.dataset.view === '2d' ? '2d' : '3d'));
});
view2dFollowBtn.addEventListener('click', () => raceMap.setFollow(!raceMap.isZoomed()));
function setMapNames(all: boolean) {
  raceMap.setAllNames(all);
  view2dNamesBtn.setAttribute('aria-pressed', String(all));
  view2dNamesBtn.title = all ? 'Tampilkan nama penting saja' : 'Tampilkan semua nama';
}
setMapNames(readPref(MAP_NAMES_KEY) !== 'key');
view2dNamesBtn.addEventListener('click', () => {
  const all = view2dNamesBtn.getAttribute('aria-pressed') !== 'true';
  setMapNames(all);
  writePref(MAP_NAMES_KEY, all ? 'all' : 'key');
});
syncRaceView();
if (crashedLoading3d) {
  // Percobaan 3D terakhir mati mendadak, jadi balapan dibuka dalam 2D. Diberitahukan sekali saat balapan tampil.
  const tell = window.setInterval(() => {
    if (gameMenu?.isVisible() || document.hidden) return;
    clearInterval(tell);
    showToast('3D gagal dimuat di HP ini, jadi balapan memakai 2D. Ketuk 3D untuk mencoba lagi.', 'info', 5000);
  }, 1000);
}

// HP yang tidak kuat 3D: setelah sekitar 10 detik tersendat (resolusi sudah diturunkan otomatis),
// tawarkan 2D. Hanya muncul satu kali di HP ini: dicatat saat tampil, jadi menutup, mendiamkan,
// ganti sesi, atau memuat ulang halaman tidak memunculkannya lagi.
const LIGHT_VIEW_KEY = 'f1manager2026.lightViewAsked';
let slow3dSamples = 0;
let lightViewAsked = readPref(LIGHT_VIEW_KEY) === '1';
let lightViewTimer = 0;
function closeLightViewOffer(use2d = false) {
  clearTimeout(lightViewTimer);
  lightViewEl.classList.add('hidden');
  if (use2d) chooseRaceView('2d', true);
}
function checkSlow3d(fps: number) {
  if (lightViewAsked) return;
  if (mapViewOn || gameMenu?.isVisible() || sceneCtrl.isVictoryCeremonyActive()) {
    slow3dSamples = 0;
    return;
  }
  slow3dSamples = fps < 25 ? slow3dSamples + 1 : Math.max(0, slow3dSamples - 2);
  if (slow3dSamples < 20) return;
  lightViewAsked = true;
  writePref(LIGHT_VIEW_KEY, '1');
  lightViewEl.classList.remove('hidden');
  lightViewTimer = window.setTimeout(() => closeLightViewOffer(), 15000);
}
document.getElementById('light-view-yes')!.addEventListener('click', () => closeLightViewOffer(true));
document.getElementById('light-view-no')!.addEventListener('click', () => closeLightViewOffer());

/** Dipanggil tiap syncUI: podium/panel mobil, serta perkiraan posisi kembali setelah pit. */
function tickRaceView() {
  syncRaceView();
  if (!mapViewOn) return;
  syncMapArea();
  const d = drivers[viewedCarIdx];
  if (weekend.getMeta().kind !== 'RACE' || !d?.isPlayer || d.dnf || rules.getFlag() !== 'GREEN' || Math.max(...carLaps) < 2) {
    raceMap.setRejoin(-1, 0, 0);
    return;
  }
  const loss = getLivePitLossSec(d);
  raceMap.setRejoin(d.id, loss / activeCircuit.refLapSec, estimateRejoin(drivers, d.id, loss, rejoinBuf).position);
}

// Pitwall Strategy Quick Commands & Explicit Compound Picker (MON-06)
document.getElementById('pad-cmd-pace')?.addEventListener('click', () => {
  const targetIdx = drivers[viewedCarIdx]?.isPlayer ? viewedCarIdx : 0;
  const d = drivers[targetIdx];
  d.paceMode = PACE_ORDER[(PACE_ORDER.indexOf(d.paceMode) + 1) % PACE_ORDER.length];
  syncUI();
});
document.getElementById('pad-cmd-fuel')?.addEventListener('click', () => {
  const targetIdx = drivers[viewedCarIdx]?.isPlayer ? viewedCarIdx : 0;
  const d = drivers[targetIdx];
  d.fuelMode = FUEL_ORDER[(FUEL_ORDER.indexOf(d.fuelMode) + 1) % FUEL_ORDER.length];
  syncUI();
});
document.getElementById('pad-cmd-auto')?.addEventListener('click', () => {
  toggleAutoManage();
  syncUI();
});
document.getElementById('pad-cmd-plan')?.addEventListener('click', () => {
  if (weekend.getMeta().kind === 'RACE') {
    openStrategyPlanner('HUB_PREVIEW');
  } else if (weekend.isSetupUnlocked()) {
    setupDriverId = viewedCarIdx === 1 ? 1 : 0;
    setupModalOpen = true;
    syncUI();
  }
});
document.getElementById('pad-cmd-aero')?.addEventListener('click', () => {
  const targetIdx = drivers[viewedCarIdx]?.isPlayer ? viewedCarIdx : 0;
  const d = drivers[targetIdx];
  d.aeroMode = AERO_ORDER[(AERO_ORDER.indexOf(d.aeroMode) + 1) % AERO_ORDER.length];
  syncUI();
});
document.getElementById('pad-cmd-ers')?.addEventListener('click', () => {
  const targetIdx = drivers[viewedCarIdx]?.isPlayer ? viewedCarIdx : 0;
  const d = drivers[targetIdx];
  d.ersMode = ERS_ORDER[(ERS_ORDER.indexOf(d.ersMode) + 1) % ERS_ORDER.length];
  syncUI();
});
document.getElementById('pad-cmd-box')?.addEventListener('click', () => {
  const targetIdx = (drivers[viewedCarIdx]?.isPlayer ? viewedCarIdx : 0) as 0 | 1;
  if (weekend.getMeta().kind !== 'RACE') {
    sendOrRecallTimedCar(targetIdx);
    return;
  }
  const d = drivers[targetIdx];
  const pitInfo = sceneCtrl.getPitInfo(targetIdx);
  if (d.dnf || pitInfo.phase !== 'NONE') return;
  if (pitInfo.requested) {
    sceneCtrl.cancelPitStop(targetIdx);
    d.pitRequested = false;
  } else {
    const repair = d.damage.frontWing < 65;
    d.pitRequested = true;
    d.repairRequested = repair;
    sceneCtrl.requestPitStop(targetIdx, d.pendingPitCompound, d.unservedPenaltySec, repair);
    showToast(`${d.code} BOX THIS LAP (${d.pendingPitCompound}${repair ? ' + WING' : ''})`, 'info', 2200);
  }
  syncUI();
});

document.querySelectorAll<HTMLButtonElement>('#pad-cmpd-strip .pw-cmpd-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const targetIdx = drivers[viewedCarIdx]?.isPlayer ? viewedCarIdx : 0;
    const d = drivers[targetIdx];
    const chosen = btn.dataset.cmpd as TyreCompound;
    d.pendingPitCompound = chosen;
    const pitInfo = sceneCtrl.getPitInfo(targetIdx);
    if (pitInfo.requested && pitInfo.phase === 'NONE') {
      sceneCtrl.requestPitStop(targetIdx, chosen, d.unservedPenaltySec, d.damage.frontWing < 65);
    }
    syncUI();
  });
});

// V6 Engine Audio Mute/Unmute Toggle, 3-Channel Mixer Popover & 60Hz Smooth Audio Loop
const audioBtn = document.getElementById('audio-btn') as HTMLButtonElement | null;
const voiceBtn = document.getElementById('radio-voice-btn')!;

function setAudioMixerOpen(open: boolean) {
  if (!audioMixerPopEl || !audioMixerBtnEl) return;
  if (open) {
    setCameraMenuOpen(false);
    setSpdMenuOpen(false);
    setGripDetailOpen(false);
    setMinimapExpanded(false);
  }
  audioMixerPopEl.classList.toggle('hidden', !open);
  audioMixerBtnEl.setAttribute('aria-expanded', String(open));
}

function syncAudioUi() {
  const on = f1Audio.isEnabled();
  const mix = f1Audio.getMixer();
  if (audioBtn) {
    audioBtn.textContent = on ? '🔊 SFX' : '🔇 SFX';
    audioBtn.classList.toggle('active', on);
  }
  if (audioMixToggleBtnEl) {
    audioMixToggleBtnEl.textContent = on ? 'ON' : 'OFF';
    audioMixToggleBtnEl.classList.toggle('active', on);
    audioMixToggleBtnEl.setAttribute('aria-pressed', String(on));
  }
  const channels: (keyof AudioMixerSettings)[] = ['engineVol', 'sfxVol', 'voiceVol'];
  for (let i = 0; i < channels.length; i++) {
    const ch = channels[i];
    const val = String(mix[ch]);
    const label = `${mix[ch]}%`;
    audioMixerPopEl?.querySelectorAll<HTMLInputElement>(`input[data-hud-mix="${ch}"]`).forEach((inp) => {
      if (inp.value !== val) inp.value = val;
    });
    audioMixerPopEl?.querySelectorAll<HTMLElement>(`[data-hud-mix-val="${ch}"]`).forEach((el) => {
      if (el.textContent !== label) el.textContent = label;
    });
    document.querySelectorAll<HTMLInputElement>(`#hub-content input[data-audio-mix="${ch}"]`).forEach((inp) => {
      if (inp.value !== val) inp.value = val;
    });
    document.querySelectorAll<HTMLElement>(`#hub-content [data-audio-val="${ch}"]`).forEach((el) => {
      if (el.textContent !== label) el.textContent = label;
    });
  }
  document.querySelectorAll<HTMLButtonElement>('#hub-content [data-audio-toggle]').forEach((btn) => {
    btn.textContent = on ? 'AUDIO: ON' : 'AUDIO: OFF';
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', String(on));
  });
}

function toggleMasterAudio(): boolean {
  const on = f1Audio.toggle();
  if (!on) radioVoice.stop();
  else {
    radioVoice.refresh();
    if (voiceEnabled) radioVoice.preload();
  }
  syncAudioUi();
  return on;
}

function applyAudioMixerChange(partial: Partial<AudioMixerSettings>): AudioMixerSettings {
  const next = f1Audio.setMixer(partial);
  if (partial.voiceVol !== undefined) {
    if (next.voiceVol <= 0) radioVoice.stop();
    else radioVoice.syncVolume();
  }
  syncAudioUi();
  return next;
}

function testAudioSfx() {
  if (!f1Audio.isEnabled()) toggleMasterAudio();
  f1Audio.playFlagAlert('CALLOUT');
  syncAudioUi();
}

// Wrap #audio-btn dynamically inside .audio-pick-wrap with a compact MIX popover (no index.html edit).
if (audioBtn && audioBtn.parentElement && !document.getElementById('audio-pick')) {
  const wrap = document.createElement('div');
  wrap.className = 'audio-pick-wrap';
  wrap.id = 'audio-pick';
  audioBtn.parentElement.insertBefore(wrap, audioBtn);
  wrap.appendChild(audioBtn);

  const mixBtn = document.createElement('button');
  mixBtn.id = 'audio-mixer-btn';
  mixBtn.className = 'top-icon-btn audio-mix-btn';
  mixBtn.type = 'button';
  mixBtn.title = 'Audio Mixer (Engine / SFX / Voice)';
  mixBtn.setAttribute('aria-label', 'Audio Mixer');
  mixBtn.setAttribute('aria-expanded', 'false');
  mixBtn.textContent = 'MIX';
  wrap.appendChild(mixBtn);
  audioMixerBtnEl = mixBtn;

  const pop = document.createElement('div');
  pop.id = 'audio-mixer-popover';
  pop.className = 'audio-mixer-pop audio-mixer-inline hidden';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', 'Audio Mixer');
  const mix = f1Audio.getMixer();
  pop.innerHTML = `<div class="audio-mix-head">
      <span>AUDIO MIXER</span>
      <button type="button" class="audio-mix-chip" data-hud-mix-toggle="1" aria-pressed="false">OFF</button>
    </div>
    <label class="audio-mix-row"><span>Engine</span><input type="range" min="0" max="100" step="5" value="${mix.engineVol}" data-hud-mix="engineVol" aria-label="Engine Volume"><b data-hud-mix-val="engineVol">${mix.engineVol}%</b></label>
    <label class="audio-mix-row"><span>SFX</span><input type="range" min="0" max="100" step="5" value="${mix.sfxVol}" data-hud-mix="sfxVol" aria-label="SFX Volume"><b data-hud-mix-val="sfxVol">${mix.sfxVol}%</b></label>
    <label class="audio-mix-row"><span>Voice</span><input type="range" min="0" max="100" step="5" value="${mix.voiceVol}" data-hud-mix="voiceVol" aria-label="Voice Volume"><b data-hud-mix-val="voiceVol">${mix.voiceVol}%</b></label>
    <div class="audio-mix-foot">
      <button type="button" class="audio-mix-chip" data-hud-mix-test="1">Test</button>
      <button type="button" class="audio-mix-chip" data-hud-mix-reset="1">Reset</button>
    </div>`;
  const audioRow = wrap.closest('.hud-menu-row');
  if (audioRow) audioRow.after(pop);
  else wrap.appendChild(pop);
  audioMixerPopEl = pop;
  audioMixToggleBtnEl = pop.querySelector<HTMLButtonElement>('[data-hud-mix-toggle]');

  mixBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isHidden = pop.classList.contains('hidden');
    setAudioMixerOpen(isHidden);
  });
  audioMixToggleBtnEl?.addEventListener('click', () => {
    toggleMasterAudio();
  });
  pop.querySelector<HTMLButtonElement>('[data-hud-mix-test]')?.addEventListener('click', () => {
    testAudioSfx();
  });
  pop.querySelector<HTMLButtonElement>('[data-hud-mix-reset]')?.addEventListener('click', () => {
    applyAudioMixerChange({ ...DEFAULT_AUDIO_MIXER });
  });
  pop.querySelectorAll<HTMLInputElement>('input[data-hud-mix]').forEach((inp) => {
    inp.addEventListener('input', () => {
      const ch = inp.dataset.hudMix as keyof AudioMixerSettings | undefined;
      if (!ch) return;
      applyAudioMixerChange({ [ch]: Number(inp.value) });
    });
  });
  document.addEventListener('pointerdown', (e) => {
    if (pop.classList.contains('hidden')) return;
    if (e.target instanceof Node && (wrap.contains(e.target) || pop.contains(e.target))) return;
    setAudioMixerOpen(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !pop.classList.contains('hidden')) setAudioMixerOpen(false);
  });
}
syncAudioUi();

voiceBtn.addEventListener('click', () => {
  voiceEnabled = !voiceEnabled;
  voiceBtn.setAttribute('aria-pressed', String(voiceEnabled));
  voiceBtn.classList.toggle('active', voiceEnabled);
  voiceBtn.textContent = voiceEnabled ? 'Voice ON' : 'Voice OFF';
  if (!voiceEnabled) radioVoice.stop();
  else {
    radioVoice.refresh();
    if (f1Audio.isEnabled()) radioVoice.preload();
  }
});
audioBtn?.addEventListener('click', () => {
  toggleMasterAudio();
});

const STREET_HALF_WIDTH_CIRCUITS = new Set(['monaco', 'baku', 'singapore', 'jeddah']);
let audioRafId = 0;
const audioLoop = () => {
  if (document.hidden) {
    audioRafId = 0;
    f1Audio.silenceEngine();
    return;
  }
  audioRafId = requestAnimationFrame(audioLoop);
  const nowMs = performance.now();
  const lockDt = Math.min(0.15, Math.max(0, (nowMs - lockupLastMs) / 1000));
  lockupLastMs = nowMs;
  tickRadio();
  if (!f1Audio.isEnabled()) return;
  if (gameMenu?.isVisible()) {
    f1Audio.silenceEngine();
    return;
  }
  if (sceneCtrl.isVictoryCeremonyActive() || postRaceOpen || rules.getFlag() === 'CHEQUERED') {
    f1Audio.silenceEngine();
    return;
  }

  // Trigger wheel-gun bursts when either player car transitions into BOX phase
  for (let pIdx = 0; pIdx < 2; pIdx++) {
    const pDrv = drivers[pIdx];
    const pInfo = sceneCtrl.getPitInfo(pIdx);
    if (pInfo.phase === 'BOX' && prevPlayerPitPhase[pIdx] !== 'BOX' && pDrv && !pDrv.dnf) {
      const estTyreSec = pInfo.timerSec - pDrv.unservedPenaltySec - (pDrv.repairRequested ? 5.5 : 0);
      f1Audio.playPitWheelGun(estTyreSec > 3.45);
    }
    prevPlayerPitPhase[pIdx] = pInfo.phase;
  }

  const d = drivers[viewedCarIdx];
  const spd = d.dnf ? 0 : sceneCtrl.getCarSpeedKmh(viewedCarIdx);
  const acc = d.dnf ? 0 : sceneCtrl.getCarAccelMs2(viewedCarIdx);
  const inGar = sceneCtrl.isCarInGarage(viewedCarIdx);
  const vPit = sceneCtrl.getPitInfo(viewedCarIdx);

  f1Audio.update(
    spd,
    acc,
    d.ersMode,
    rules.getFlag() === 'PRE_START',
    speedMultiplier,
    activeRaceCam === 'paddock',
  );

  // Zero-GC surface & weather audio update
  if (viewedCarIdx !== lastViewedAudioCar) {
    lastViewedAudioCar = viewedCarIdx;
    viewedLockupIntensity = 0;
  }
  const onTrackMoving = !d.dnf && !inGar && vPit.phase === 'NONE' && spd > 20;
  if (!onTrackMoving) {
    viewedLockupIntensity = 0;
  } else {
    viewedLockupIntensity = Math.max(0, viewedLockupIntensity - lockDt * 1.15);
    if (acc < -26 && spd > 95 && latestWaterDepthMm < 0.8) {
      viewedLockupIntensity = Math.max(viewedLockupIntensity, 0.28);
    }
  }
  let onKerb = false;
  if (onTrackMoving && spd > 55 && !d.tactics.avoidKerbs) {
    const lane = sceneCtrl.getCarLane(viewedCarIdx);
    const halfW = STREET_HALF_WIDTH_CIRCUITS.has(activeCircuit.id) ? 4.4 : 5.35;
    if (Math.abs(lane) > halfW - 0.85 && Math.abs(sceneCtrl.getTrackCurvature(viewedCarIdx)) > 0.008) {
      onKerb = true;
    }
  }
  f1Audio.updateSurfaceSfx(onKerb, onTrackMoving ? viewedLockupIntensity : 0, latestWaterDepthMm);
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (audioRafId) {
      cancelAnimationFrame(audioRafId);
      audioRafId = 0;
    }
    f1Audio.setPageHidden(true);
  } else {
    f1Audio.setPageHidden(false);
    if (!audioRafId) audioRafId = requestAnimationFrame(audioLoop);
  }
});
audioRafId = requestAnimationFrame(audioLoop);

// Camera presets (08-camera: one top-bar dropdown opens downward from the active preset).
const CAMERA_LABELS: Partial<Record<CameraPreset, string>> = {
  tv: 'TV',
  top: 'Top',
  heli: 'Heli',
  tcam: 'T-Cam',
  chase: 'Chase',
  paddock: 'Paddock',
};
const CAMERA_SHORT_MQ = window.matchMedia('(orientation: landscape) and (max-height: 480px)');
const camPickWrap = document.getElementById('cam-pick');
const camCurBtn = document.getElementById('cam-cur-btn') as HTMLButtonElement | null;
const camCurLabel = document.getElementById('cam-cur-label');
const camMenuEl = document.getElementById('cam-menu');
let activeRaceCam: CameraPreset = 'tv';

// Keeps trigger text, menu highlight/check and ARIA in sync with the real active camera preset.
function syncCameraUi() {
  // Di 2D menu berisi pilihan peta dan Paddock; kamera 3D terakhir tetap diingat untuk nanti.
  const onMap = mapViewOn && activeRaceCam !== 'paddock';
  const mapMode = raceMap.isFollowing() ? 'follow' : raceMap.isZoomed() ? 'zoom' : 'whole';
  const label = onMap
    ? mapMode === 'follow' ? 'Ikuti' : mapMode === 'zoom' ? 'Zoom' : 'Trek'
    : CAMERA_LABELS[activeRaceCam] ?? String(activeRaceCam).toUpperCase();
  if (camCurLabel) camCurLabel.textContent = label;
  camCurBtn?.setAttribute('title', `Kamera · ${label}`);
  camCurBtn?.setAttribute('aria-label', `Pilih kamera · ${label}`);
  camMenuEl?.querySelectorAll<HTMLButtonElement>('.cam-opt').forEach((opt) => {
    const on = onMap ? opt.dataset.map === mapMode : opt.dataset.cam === activeRaceCam;
    opt.classList.toggle('active', on);
    opt.setAttribute('aria-checked', String(on));
  });
}

function setCameraMenuOpen(open: boolean) {
  camMenuEl?.classList.toggle('hidden', !open);
  camCurBtn?.setAttribute('aria-expanded', String(open));
  if (open && camMenuEl) {
    // On short landscape screens the list scrolls; start with the active preset in view.
    const activeOpt = camMenuEl.querySelector<HTMLButtonElement>('.cam-opt.active');
    if (activeOpt) {
      const targetBottom = activeOpt.offsetTop + activeOpt.offsetHeight - camMenuEl.clientHeight + 3;
      camMenuEl.scrollTop = Math.max(0, targetBottom);
    } else {
      camMenuEl.scrollTop = 0;
    }
  }
}

function applyRaceCamera(cam: CameraPreset) {
  activeRaceCam = cam;
  sceneCtrl.setCameraPreset(cam);
  syncCameraUi();
}

function chooseRaceCamera(cam: CameraPreset) {
  applyRaceCamera(cam);
  setCameraMenuOpen(false);
  camCurBtn?.focus({ preventScroll: true });
  syncUI();
}

cameraUiReady = true;
setCameraMenuOpen(false);
syncCameraUi();

camCurBtn?.addEventListener('click', () => {
  const open = camMenuEl?.classList.contains('hidden') ?? false;
  if (open) {
    // Only one HUD popover stays open; the dropdown never covers an expanded map/grip/speed list.
    setSpdMenuOpen(false);
    setGripDetailOpen(false);
    setMinimapExpanded(false);
    setAudioMixerOpen(false);
  }
  setCameraMenuOpen(open);
});

camMenuEl?.querySelectorAll<HTMLButtonElement>('.cam-opt').forEach((opt) => {
  opt.addEventListener('click', () => {
    if (opt.dataset.map) {
      raceMap.setFollow(opt.dataset.map === 'follow');
      setCameraMenuOpen(false);
      camCurBtn?.focus({ preventScroll: true });
      return;
    }
    chooseRaceCamera(opt.dataset.cam as CameraPreset);
  });
});

document.addEventListener('pointerdown', (e) => {
  if (camMenuEl?.classList.contains('hidden') ?? true) return;
  if (e.target instanceof Node && camPickWrap?.contains(e.target)) return;
  setCameraMenuOpen(false);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') setCameraMenuOpen(false);
});

CAMERA_SHORT_MQ.addEventListener('change', (e) => {
  if (!e.matches) setCameraMenuOpen(false);
});

document.getElementById('pad-drv-0')?.addEventListener('click', () => {
  if (viewedCarIdx !== 0) clearTraceBuffers();
  viewedCarIdx = 0;
  sceneCtrl.setActiveCar(0);
  syncUI();
});
document.getElementById('pad-drv-1')?.addEventListener('click', () => {
  if (viewedCarIdx !== 1) clearTraceBuffers();
  viewedCarIdx = 1;
  sceneCtrl.setActiveCar(1);
  syncUI();
});
document.getElementById('pad-close-btn')?.addEventListener('click', () => {
  applyRaceCamera('top');
  setCameraMenuOpen(false);
  syncUI();
});

// Quality toggle
const qualityOrder: QualityPreset[] = ['ECO', 'MED', 'HIGH'];
let quality = sceneCtrl.getQuality();
if (qualityLabelEl) qualityLabelEl.textContent = quality;
qualityBtn.addEventListener('click', () => {
  quality = qualityOrder[(qualityOrder.indexOf(quality) + 1) % qualityOrder.length];
  qualityLabelEl.textContent = quality;
  sceneCtrl.setQuality(quality);
});

function launchPostRaceCeremony(sortedDrivers: DriverState[]) {
  const finishers = sortedDrivers.filter((d) => !d.dnf && !d.dsq);
  const top3Drv = (finishers.length >= 3 ? finishers : sortedDrivers).slice(0, 3);
  ensureTrackCamera();
  closeHqDrawer();
  hideRadioToast();
  postRaceOpen = false;
  document.getElementById('postrace-modal')?.classList.add('hidden');

  const overlay = document.getElementById('ceremony-overlay');
  const tagEl = document.getElementById('ceremony-phase-tag');
  const stripEl = document.getElementById('ceremony-podium-strip');
  const flashEl = document.getElementById('ceremony-flash');

  if (stripEl) {
    stripEl.innerHTML = top3Drv
      .map(
        (d, idx) => `<div class="cer-chip p${idx + 1}" style="--cer-col:${d.teamColor}">
          <span class="cer-pos">P${idx + 1}</span>
          <div class="cer-info"><strong>${d.code} #${d.number}</strong><span>${d.teamShort}</span></div>
        </div>`,
      )
      .join('');
  }
  if (tagEl) tagEl.textContent = `🏁 PARC FERMÉ · ${activeCircuit.shortLabel} TOP 3 (${top3Drv[0]?.code ?? 'P1'} WINS!)`;
  overlay?.classList.remove('hidden');
  f1Audio.playCrowdCheer();

  const triggerCutFlash = () => {
    if (!flashEl) return;
    flashEl.classList.remove('pulse');
    void flashEl.offsetWidth;
    flashEl.classList.add('pulse');
  };

  sceneCtrl.startVictoryCeremony(
    top3Drv.map((d) => ({
      carIndex: d.id,
      code: d.code,
      name: d.code,
      teamShort: d.teamShort,
      teamColor: d.teamColor,
      livery: d.livery,
    })),
    (phase) => {
      if (phase === 'PODIUM') {
        triggerCutFlash();
        f1Audio.playCrowdCheer();
        if (tagEl) tagEl.textContent = `🏆 ${activeCircuit.shortLabel} PODIUM · ${top3Drv[0]?.code ?? 'P1'} LIFTS THE TROPHY!`;
      } else if (phase === 'IDLE') {
        overlay?.classList.add('hidden');
      }
    },
    showPostRaceResults,
  );
  syncRaceView();
}

function showPostRaceResults() {
  document.getElementById('ceremony-overlay')?.classList.add('hidden');
  postRaceTab = 'race';
  postRaceOpen = true;
  renderPostRaceModal();
  syncUI();
}

document.getElementById('ceremony-skip-btn')?.addEventListener('click', () => {
  sceneCtrl.stopVictoryCeremony();
  showPostRaceResults();
});

/** Finish the remaining laps properly. The standalone QA podium is still a preview. */
function triggerDevFinishPodium() {
  if (!__IS_DEV_BUILD__) return;
  if (weekend.getMeta().kind !== 'RACE') {
    showToast('Pilih Sprint atau Race untuk menyelesaikan balapan.', 'info', 2500);
    return;
  }
  runFastRace(true);
}

if (__IS_DEV_BUILD__) {
  document.getElementById('dev-finish-anim-btn')?.addEventListener('click', triggerDevFinishPodium);
}

function triggerDevRaceStart() {
  syncActiveSessionLaps();
  syncCarForm();
  const isSprintSession = weekend.getMeta().id === 'SPRINT';
  liveConfidence.length = 0;
  for (let i = 0; i < drivers.length; i++) {
    const d = drivers[i];
    liveConfidence[d.id] = new LiveConfidence(preparedScore(d.id));
  }
  sceneCtrl.stopVictoryCeremony();
  document.getElementById('ceremony-overlay')?.classList.add('hidden');
  clearTraceBuffers();
  physics.reset();
  applySessionFuelLoad(isSprintSession);
  weather.reset();
  prevWetTrack = false;
  prevStartLightsCount = 0;
  prevPlayerPitPhase[0] = 'NONE';
  prevPlayerPitPhase[1] = 'NONE';
  viewedLockupIntensity = 0;
  rainScCooldownSec = 0;
  redFlagServiceActive = false;
  scRestartBoostTimer = 0;
  lastLbRenderMs = 0;
  fastestLapSec = Infinity;
  fastestLapDriverId = -1;
  pitStopHistory.length = 0;
  resetLiveStrategy();
  nextPitId = 1;
  fastestPitRecordId = null;
  activePitPopup = null;
  postRaceOpen = false;
  raceDirector.reset();
  document.getElementById('pit-broadcast-popup')?.classList.add('hidden');
  document.getElementById('postrace-modal')?.classList.add('hidden');
  document.getElementById('redflag-modal')?.classList.add('hidden');
  engineerLogs.length = 0;
  bestSessionSectors[0] = Infinity;
  bestSessionSectors[1] = Infinity;
  bestSessionSectors[2] = Infinity;
  const initWx = weather.getSnapshot(1);
  teamRadio.reset();
  radioIssues.clear();
  radioWarnings.clear();
  radioWarningLastSimSec.clear();
  hideRadioToast();
  dirtyAirStreakSec.fill(0);
  wrongDryTyreStreakSec.fill(0);
  playerDnfRadioSent.fill(false);
  radioSimClockSec = 0;
  radioRainWarned = false;
  planRaceForAllCars(isSprintSession ? 'SPRINT' : 'RACE');
  addEngineerLog(`START ARMED · ${initWx.country} · ${initWx.condition}`, 'info');
  for (let idx = 0; idx < drivers.length; idx++) {
    const gPos = drivers[idx].gridPosition;
    hasCrossedLaunchSf[idx] = false;
    const baseStab = drivers[idx].emotion.stability;
    drivers[idx].emotion = { stability: baseStab, mood: computeEmotionMood(baseStab) };
    carLaps[idx] = 1;
    carLapStartMs[idx] = 0;
    carBestLap[idx] = Infinity;
    carLapCleanFull[idx] = false;
    carLapElapsed[idx] = 0;
    carSectorElapsed[idx] = 0;
    carCurSector[idx] = 0;
    carSectors[idx] = [0, 0, 0];
    carSectorStatus[idx] = ['none', 'none', 'none'];
    bestPersonalSectors[idx] = [Infinity, Infinity, Infinity];
    const preferredDry: TyreCompound = isSprintSession
      ? 'MEDIUM'
      : aiRacePlans[idx].startCompound;
    const mountedSet = mountTyreForCar(
      idx,
      isSprintSession ? 'SPRINT' : 'RACE',
      initWx.recommendedTyre,
      preferredDry,
      true,
      false,
    );
    drivers[idx].tyre = mountedSet.compound;
    drivers[idx].pendingPitCompound = 'MEDIUM';
    drivers[idx].paceMode = 'STANDARD';
    drivers[idx].fuelMode = 'BALANCED';
    drivers[idx].ersMode = 'BALANCED';
    drivers[idx].tactics = { overtake: 'MED', defend: true, avoidKerbs: false, holdPosition: false };
    drivers[idx].tyreLife = mountedSet.lifePct;
    drivers[idx].tyreTemp = 87;
    drivers[idx].ersSoc = 100;
    drivers[idx].overtakeEligible = false;
    drivers[idx].inPit = false;
    drivers[idx].pitRequested = false;
    drivers[idx].pitTimerSec = 0;
    drivers[idx].unservedPenaltySec = 0;
    drivers[idx].totalPenaltySec = 0;
    drivers[idx].usedCompounds = [drivers[idx].tyre];
    drivers[idx].dsq = false;
    drivers[idx].dnf = false;
    drivers[idx].repairRequested = false;
    drivers[idx].damage = fullDamage();
    drivers[idx].position = gPos;
    prevPositions[idx] = gPos;
    drivers[idx].gapSeconds = (gPos - 1) * 0.15;
  }
  saveSlotTyreAllocation(tyreAllocation);
  sceneCtrl.resetToGrid(drivers.map((d) => d.gridPosition));
  sceneCtrl.setStandingsOrder([...drivers].sort((a, b) => a.position - b.position).map((d) => d.id));
  for (let idx = 0; idx < drivers.length; idx++) {
    prevTrackT[idx] = sceneCtrl.getCarTrackT(idx);
  }
  sceneCtrl.setWeatherVisual(initWx.rainIntensity, initWx.cloudCover, initWx.waterDepthMm);
  rules.setGrip(initWx.waterDepthMm >= 0.55 ? 'LOW_GRIP' : 'NORMAL');
  rules.triggerStandingStart();
  sceneCtrl.setStartLights(rules.getStartLights());
  sessionInfoEl.textContent = `${formatSessionDay(getRound(activeRoundNumber), weekend.getMeta().id)} · LAP 1/${ACTIVE_SESSION_LAPS} · ${drivers[viewedCarIdx].code}`;
  syncUI();
}

const PRACTICE_GUIDE_KEY = 'f1m.practiceGuideSeen';

/** Petunjuk singkat, sekali saja, di latihan pertama. Sesi dijeda selama petunjuk terbuka. */
function openPracticeGuide() {
  try {
    if (localStorage.getItem(PRACTICE_GUIDE_KEY)) return;
    localStorage.setItem(PRACTICE_GUIDE_KEY, '1');
  } catch {
    return;
  }
  const resumeSpeed = speedMultiplier || 1;
  applySpeedMultiplier(0);
  const dialog = document.createElement('dialog');
  dialog.className = 'practice-guide';
  dialog.innerHTML = `<h2>Latihan pertama</h2>
    <p>Tujuannya mencari setup yang cocok sebelum kualifikasi.</p>
    <ol>
      <li>Ketuk <b>${drivers[0].code}</b> atau <b>${drivers[1].code}</b> di bar atas untuk mengirim mobil keluar garasi.</li>
      <li>Setelah 6 lap bersih, pembalap memberi masukan. Saat mobil di garasi, buka <b>Setup</b> lalu ketuk <b>Terapkan saran</b>.</li>
      <li>Waktu sesi berhenti selama Setup terbuka. Ketuk <b>Ⅱ</b> untuk jeda kapan saja, atau <b>Sim</b> untuk menyelesaikan sesi langsung.</li>
    </ol>
    <button class="rf-resume-btn" type="button">Mulai latihan</button>`;
  dialog.querySelector('button')!.onclick = () => dialog.close();
  dialog.onclose = () => {
    dialog.remove();
    applySpeedMultiplier(resumeSpeed);
  };
  document.body.append(dialog);
  dialog.showModal();
}

function startWeekendSession(
  targetId?: WeekendSessionId,
  opts?: { openStrategyPlanner?: boolean },
) {
  const beforeId = weekend.getMeta().id;
  if (targetId && targetId !== beforeId) {
    finalizeTyreReturnsForSession(beforeId);
  }
  if (targetId) {
    const idx = weekend.getSchedule().findIndex((s) => s.id === targetId);
    if (idx >= 0) weekend.initSessionStage(idx);
  }
  sceneCtrl.setLightMode(raceViewPref === '2d', true);
  syncActiveSessionLaps();
  const meta = weekend.getMeta();
  if (raceSessionStarted && !gameMenu?.isVisible() && opts?.openStrategyPlanner !== false) {
    showLoading(`Menyiapkan ${meta.id} · ${activeCircuit.shortLabel}…`);
  }
  sessionEndModalOpen = false;
  sessionEndModalShown = false;
  setupModalOpen = false;
  postRaceOpen = false;
  strategyPlannerOpen = false;
  strategySetPickerStint = null;
  document.getElementById('session-end-modal')?.classList.add('hidden');
  document.getElementById('setup-modal')?.classList.add('hidden');
  document.getElementById('postrace-modal')?.classList.add('hidden');
  document.getElementById('redflag-modal')?.classList.add('hidden');
  document.getElementById('strategy-planner-modal')?.classList.add('hidden');
  hideRadioToast();
  const lbSessEl = document.getElementById('lb-session-title');
  if (lbSessEl) lbSessEl.textContent = meta.id;

  if (meta.kind === 'RACE') {
    const gridOrder = raceStartingGrid();
    gridOrder.forEach((carIdx, rankIdx) => {
      drivers[carIdx].gridPosition = rankIdx + 1;
    });
    for (let idx = 0; idx < drivers.length; idx++) {
      sceneCtrl.setCarGarageVisible(idx, true);
    }
    sceneCtrl.setSessionKind('RACE');
    triggerDevRaceStart();
    addEngineerLog(`QUALIFYING GRID LOCKED · ${activeCircuit.shortLabel} RACE START`, 'info');
    if (opts?.openStrategyPlanner ?? !gameMenu?.isVisible()) {
      openStrategyPlanner('PRE_RACE');
    }
    return;
  }

  if (meta.kind === 'PRACTICE' && raceSessionStarted && !gameMenu?.isVisible()) openPracticeGuide();
  syncCarForm();
  runPlanModes.fill(null);
  liveConfidence.length = 0;
  if (meta.id === 'FP1') {
    weekendIncidents.clear();
    for (const d of drivers) {
      if (!d.dbId) continue;
      const stability = developDriver(getCareerState(), d.dbId).seasonMorale;
      d.emotion = { stability, mood: computeEmotionMood(stability) };
    }
  }
  clearTraceBuffers();
  physics.reset();
  weather.reset();
  prevWetTrack = false;
  prevStartLightsCount = 0;
  prevPlayerPitPhase[0] = 'NONE';
  prevPlayerPitPhase[1] = 'NONE';
  viewedLockupIntensity = 0;
  rainScCooldownSec = 0;
  redFlagServiceActive = false;
  scRestartBoostTimer = 0;
  lastLbRenderMs = 0;
  fastestLapSec = Infinity;
  fastestLapDriverId = -1;
  pitStopHistory.length = 0;
  resetLiveStrategy();
  nextPitId = 1;
  fastestPitRecordId = null;
  activePitPopup = null;
  raceDirector.reset();
  document.getElementById('pit-broadcast-popup')?.classList.add('hidden');
  engineerLogs.length = 0;
  bestSessionSectors[0] = Infinity;
  bestSessionSectors[1] = Infinity;
  bestSessionSectors[2] = Infinity;

  const initWx = weather.getSnapshot(1);
  addEngineerLog(`${meta.id} STARTED · ${meta.title.toUpperCase()}`, 'info');
  for (let idx = 0; idx < drivers.length; idx++) {
    carLaps[idx] = 0;
    carLapStartMs[idx] = 0;
    carBestLap[idx] = Infinity;
    carLapCleanFull[idx] = false;
    carLapElapsed[idx] = 0;
    carSectorElapsed[idx] = 0;
    carCurSector[idx] = 0;
    carSectors[idx] = [0, 0, 0];
    carSectorStatus[idx] = ['none', 'none', 'none'];
    bestPersonalSectors[idx] = [Infinity, Infinity, Infinity];
    const reqDry = getRequiredCompoundForSession(meta.id, isWetTrackFromRecommended(initWx.recommendedTyre));
    const preferredDry: TyreCompound =
      reqDry ??
      (meta.kind === 'QUALIFYING'
        ? 'SOFT'
        : idx % 2 === 0
          ? 'MEDIUM'
          : 'SOFT');
    const mountedSet = mountTyreForCar(
      idx,
      meta.id,
      initWx.recommendedTyre,
      preferredDry,
      true,
      false,
    );
    drivers[idx].tyre = mountedSet.compound;
    drivers[idx].pendingPitCompound = drivers[idx].tyre;
    drivers[idx].paceMode = meta.kind === 'QUALIFYING' ? 'PUSH' : 'STANDARD';
    drivers[idx].fuelMode = 'BALANCED';
    drivers[idx].ersMode = 'BALANCED';
    drivers[idx].tactics = { overtake: 'LOW', defend: false, avoidKerbs: false, holdPosition: false };
    drivers[idx].tyreLife = mountedSet.lifePct;
    drivers[idx].tyreTemp = 82;
    drivers[idx].ersSoc = 100;
    drivers[idx].overtakeEligible = false;
    drivers[idx].inPit = false;
    drivers[idx].pitRequested = false;
    drivers[idx].pitTimerSec = 0;
    drivers[idx].unservedPenaltySec = 0;
    drivers[idx].totalPenaltySec = 0;
    drivers[idx].usedCompounds = [drivers[idx].tyre];
    drivers[idx].dsq = false;
    drivers[idx].dnf = false;
    drivers[idx].repairRequested = false;
    drivers[idx].damage = fullDamage();
    drivers[idx].position = idx + 1;
    prevPositions[idx] = idx + 1;
    drivers[idx].gapSeconds = 0;
  }

  saveSlotTyreAllocation(tyreAllocation);
  sceneCtrl.resetToGrid(drivers.map((_, i) => i + 1));
  sceneCtrl.setSessionKind(meta.kind);
  for (let idx = 0; idx < drivers.length; idx++) {
    const active = !weekend.isEliminated(idx);
    sceneCtrl.setCarGarageVisible(idx, active);
    prevTrackT[idx] = sceneCtrl.getCarTrackT(idx);
  }
  sceneCtrl.setStandingsOrder([...drivers].sort((a, b) => a.position - b.position).map((d) => d.id));
  sceneCtrl.setWeatherVisual(initWx.rainIntensity, initWx.cloudCover, initWx.waterDepthMm);
  rules.setGrip(initWx.waterDepthMm >= 0.55 ? 'LOW_GRIP' : 'NORMAL');
  rules.triggerFlag('GREEN');
  sceneCtrl.setRaceFlag('GREEN');
  sceneCtrl.setStartLights(0);
  syncUI();
}

function sendTimedCar(carIdx: number, preferred: TyreCompound, flyingLaps: number, recommendedTyre: string) {
  const d = drivers[carIdx];
  if (d.dnf || weekend.isEliminated(carIdx) || !sceneCtrl.isCarInGarage(carIdx)) return;
  const current = getMountedSet(tyreAllocation, carIdx);
  if (d.isPlayer && current && carLaps[carIdx] === 0 && current.compound !== 'WET' && current.compound !== 'INTER') {
    preferred = current.compound;
  }
  const set = mountTyreForCar(carIdx, weekend.getMeta().id, recommendedTyre, preferred, d.isPlayer);
  d.tyre = set.compound;
  d.tyreLife = current === set ? Math.min(d.tyreLife, set.lifePct) : set.lifePct;
  d.tyreTemp = 82;
  d.ersSoc = 100;
  d.inPit = false;
  d.pitRequested = false;
  weekend.startCarRun(carIdx, flyingLaps);
  // Practice fuel follows the run programme; a qualifying run is short and light for everyone.
  if (weekend.getMeta().kind === 'QUALIFYING') physics.getCar(carIdx).fuelKg = TIMED_QUALI_FUEL_KG;
  sceneCtrl.sendCarOut(carIdx, set.compound);
  carLapCleanFull[carIdx] = false;
  carLapElapsed[carIdx] = 0;
  if (d.isPlayer) addEngineerLog(`${d.code} SENT OUT (${set.compound})`, 'info');
}

function sendOrRecallTimedCar(carIdx: 0 | 1) {
  const meta = weekend.getMeta();
  if (meta.kind === 'RACE' || weekend.isEliminated(carIdx)) return;
  const pit = sceneCtrl.getPitInfo(carIdx);
  if (pit.phase !== 'NONE') return;
  if (sceneCtrl.isCarInGarage(carIdx)) {
    const selSet = getSelectedSet(tyreAllocation, carIdx);
    const wx = weather.getSnapshot(1);
    const isWet = isWetTrackFromRecommended(wx.recommendedTyre);
    const reqDry = getRequiredCompoundForSession(meta.id, isWet);
    const cmpd =
      reqDry ||
      selSet?.compound ||
      drivers[carIdx].pendingPitCompound ||
      (meta.kind === 'QUALIFYING' ? 'SOFT' : 'MEDIUM');
    sendTimedCar(carIdx, cmpd, meta.kind === 'QUALIFYING' ? 1 : getPracticeCar(carIdx)?.runLaps ?? 2, wx.recommendedTyre);
  } else {
    const pit = sceneCtrl.getPitInfo(carIdx);
    if (!pit.requested && pit.phase === 'NONE') {
      sceneCtrl.requestPitStop(carIdx, drivers[carIdx].tyre, 0, false);
      addEngineerLog(`BOX ${drivers[carIdx].code} · RETURN TO GARAGE`, 'info');
    }
  }
  syncUI();
}

function devJumpToSession(sessionId: WeekendSessionId) {
  raceSessionStarted = true;
  if (__IS_DEV_BUILD__) closeQaPanel();
  gameMenu?.hide();
  sceneCtrl.setRenderPaused(false);
  document.getElementById('drawer-team')?.classList.add('hidden');
  document.getElementById('drawer-car')?.classList.add('hidden');
  document.querySelectorAll('.top-icon-btn[data-drawer]').forEach((b) => {
    b.classList.toggle('active', (b as HTMLElement).dataset.drawer === 'none');
  });
  hudPanels.close();
  startWeekendSession(sessionId);
  showToast(__IS_DEV_BUILD__ ? `DEV JUMP · ${sessionId}` : `SESI · ${sessionId}`, 'info', 1800);
}

if (__IS_DEV_BUILD__) {
  document.getElementById('dev-session-select')?.addEventListener('change', (e) => {
    const sid = (e.target as HTMLSelectElement).value as WeekendSessionId;
    if (sid) devJumpToSession(sid);
  });

  document.querySelectorAll<HTMLButtonElement>('#hq-dev-sessions [data-devsess]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sid = btn.dataset.devsess as WeekendSessionId | undefined;
      if (sid) devJumpToSession(sid);
    });
  });

  document.getElementById('dev-reset-start-btn')?.addEventListener('click', () => startWeekendSession());
}

// MON-06 Sub-tab (Engineer Log / FIA Stewards / Pit Times) & Post-Race & Replay PiP Listeners
window.addEventListener('pagehide', sceneCtrl.stopIncidentReplay);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) sceneCtrl.stopIncidentReplay();
});
document.getElementById('rp-close-btn')?.addEventListener('click', () => {
  sceneCtrl.stopIncidentReplay();
  syncUI();
});

document.querySelectorAll<HTMLButtonElement>('#pad-m6-tabs .pw-m6-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    mon6Tab = (btn.dataset.m6 as 'log' | 'fia' | 'pits') ?? 'log';
    syncUI();
  });
});

document.getElementById('pad-fia-scope')?.addEventListener('click', () => {
  fiaScopeMine = !fiaScopeMine;
  syncUI();
});

document.querySelectorAll<HTMLButtonElement>('#pr-tabs .pr-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    postRaceTab = (btn.dataset.pr as 'race' | 'pits') ?? 'race';
    renderPostRaceModal();
  });
});

function leaveRaceResults(advance = false) {
  postRaceOpen = false;
  renderPostRaceModal();
  gameMenu?.show(advance || weekend.isParcFermeReopened() ? 'home' : 'standings');
  sceneCtrl.setRenderPaused(true);
  if (advance) gameMenu?.advanceCompletedRound();
}

document.getElementById('pr-close-btn')?.addEventListener('click', () => {
  if (rules.getFlag() === 'CHEQUERED') return leaveRaceResults();
  postRaceOpen = false;
  renderPostRaceModal();
});

document.getElementById('pr-restart-btn')?.addEventListener('click', () => {
  if (!postRaceOpen) return;
  if (rules.getFlag() === 'CHEQUERED') return leaveRaceResults(true);
  postRaceOpen = false;
  renderPostRaceModal();
  resetTyreAllocationForWeekend();
  weekend.resetWeekend();
  startWeekendSession('FP1');
});

document.getElementById('tsb-ver-btn')?.addEventListener('click', () => sendOrRecallTimedCar(0));
document.getElementById('tsb-nor-btn')?.addEventListener('click', () => sendOrRecallTimedCar(1));
document.getElementById('tsb-setup-btn')?.addEventListener('click', () => {
  if (!weekend.isSetupUnlocked()) return;
  setupDriverId = viewedCarIdx === 1 ? 1 : 0;
  setupModalOpen = true;
  syncUI();
});
document.getElementById('tsb-sim-btn')?.addEventListener('click', () => {
  if (weekend.getMeta().kind === 'RACE' || sessionEndModalShown) return;
  // TASK-24: sisa sesi timed memakai simulasi fisika headless deterministik (bukan lap acak).
  runFastTimedSession('REMAINDER');
});

document.getElementById('sm-drv-0')?.addEventListener('click', () => {
  setupDriverId = 0;
  renderSetupModal();
});
document.getElementById('sm-drv-1')?.addEventListener('click', () => {
  setupDriverId = 1;
  renderSetupModal();
});
document.getElementById('sm-close-btn')?.addEventListener('click', () => {
  setupModalOpen = false;
  renderSetupModal();
});
document.querySelectorAll<HTMLInputElement>('#sm-sliders input[type="range"]').forEach((input) => {
  input.addEventListener('input', () => {
    const key = input.dataset.skey as keyof CarSetupConfig | undefined;
    if (!key) return;
    weekend.setDriverSetupParam(setupDriverId, key, Number(input.value));
    renderSetupModal();
    renderTimedSessionBar();
  });
});
document.getElementById('sm-apply-btn')?.addEventListener('click', () => {
  getPracticeCar(setupDriverId)?.applyFeedback();
  renderSetupModal();
  renderTimedSessionBar();
});
document.getElementById('sm-garage-note')?.addEventListener('click', () => {
  if (!sceneCtrl.isCarInGarage(setupDriverId)) {
    setupCarCalledIn[setupDriverId] = true;
    sendOrRecallTimedCar(setupDriverId);
    renderSetupModal();
  }
});
document.getElementById('sm-send-btn')?.addEventListener('click', () => {
  if (weekend.isParcFermeReopened()) {
    setupModalOpen = false;
    finalizeTyreReturnsForSession('SPRINT');
    const nextMeta = weekend.advanceToNextSession();
    startWeekendSession(nextMeta.id);
    return;
  }
  if (sceneCtrl.isCarInGarage(setupDriverId)) {
    setupModalOpen = false;
    sendOrRecallTimedCar(setupDriverId);
  }
});

document.getElementById('se-next-btn')?.addEventListener('click', () => {
  finalizeTyreReturnsForSession(weekend.getMeta().id);
  const nextMeta = weekend.advanceToNextSession();
  startWeekendSession(nextMeta.id);
});
document.getElementById('se-hub-btn')?.addEventListener('click', () => {
  sessionEndModalOpen = false;
  finalizeTyreReturnsForSession(weekend.getMeta().id);
  const nextMeta = weekend.advanceToNextSession();
  startWeekendSession(nextMeta.id, { openStrategyPlanner: false });
  gameMenu?.show('home');
  sceneCtrl.setRenderPaused(true);
});

document.getElementById('pr-hub-btn')?.addEventListener('click', () => leaveRaceResults());

document.getElementById('open-hub-btn')?.addEventListener('click', () => {
  hudPanels.close();
  gameMenu?.show('home', raceSessionStarted);
  sceneCtrl.setRenderPaused(true);
});

// Red Flag Return Skip & Pit Lane Service Modal listeners
document.getElementById('red-skip-btn')?.addEventListener('click', () => {
  if (rules.getFlag() === 'RED_RETURN') {
    rules.enterRedSuspension();
    syncUI();
  }
});

for (let i = 0; i < 2; i++) {
  document.querySelectorAll<HTMLButtonElement>(`#rf-d${i}-cmpds .pp-ring`).forEach((btn) => {
    btn.addEventListener('click', () => {
      rfChoiceCompound[i] = btn.dataset.cmpd as TyreCompound;
      syncUI();
    });
  });
  document.getElementById(`rf-d${i}-repair`)?.addEventListener('click', () => {
    rfChoiceRepair[i] = !rfChoiceRepair[i];
    syncUI();
  });
}

document.getElementById('rf-hold-btn')?.addEventListener('click', () => {
  rules.setRedTimerHeld(!rules.isRedTimerHeld());
  syncUI();
});

document.getElementById('rf-resume-btn')?.addEventListener('click', () => {
  completeRedFlagAndRestart();
});

function closeHqDrawer() {
  hudPanels.close();
}

function ensureTrackCamera() {
  if (activeRaceCam === 'paddock') {
    applyRaceCamera('top');
  }
}

function toggleAutoManage() {
  autoManagePlayer = !autoManagePlayer;
  if (autoManagePlayer && redFlagServiceActive) preparePlayerRedService();
  const topAutoBtn = document.getElementById('auto-mgr-btn');
  topAutoBtn?.classList.toggle('auto-on', autoManagePlayer);
  if (topAutoBtn) {
    topAutoBtn.textContent = autoManagePlayer ? '🤖 AUTO ON' : '🤖 AUTO';
    topAutoBtn.setAttribute('aria-pressed', String(autoManagePlayer));
  }
  if (__IS_DEV_BUILD__) {
    const hqAutoBtn = document.getElementById('hq-auto-btn');
    hqAutoBtn?.classList.toggle('active', autoManagePlayer);
    if (hqAutoBtn) {
      hqAutoBtn.textContent = autoManagePlayer
        ? 'AUTO MGR (PLAYER TEAM AI): ON'
        : 'AUTO MGR (PLAYER TEAM AI): OFF';
    }
  }
  showToast(
    autoManagePlayer
      ? weekend.getMeta().kind === 'RACE'
        ? 'AUTO MANAGER ON · FOLLOWING YOUR RACE PLAN'
        : `AUTO ON · ${weekend.getMeta().id} RUNS MANAGED`
      : 'MANUAL PITWALL CONTROL RESTORED',
    'info',
    2200,
  );
  syncUI();
}

document.getElementById('auto-mgr-btn')?.addEventListener('click', toggleAutoManage);
if (__IS_DEV_BUILD__) {
  document.getElementById('hq-auto-btn')?.addEventListener('click', toggleAutoManage);
}

/**
 * Requests a team order swap between two cars (shared by driver-card button & QA panel;
 * driver psychology may accept or refuse depending on ego / emotion / gap).
 */
function requestTeamSwap(i: number, mateIdx: number) {
  const a = drivers[i];
  const bDrv = drivers[mateIdx];
  if (!a || !bDrv || a.dnf || bDrv.dnf) return;
  // Cancel active swap if clicked again
  if (a.tactics.swapYieldTo === mateIdx || bDrv.tactics.swapYieldTo === i) {
    a.tactics.swapYieldTo = undefined;
    bDrv.tactics.swapYieldTo = undefined;
    syncUI();
    return;
  }
  const lead = a.position < bDrv.position ? a : bDrv;
  const trailer = lead.id === a.id ? bDrv : a;
  if (Math.abs(lead.gapSeconds - trailer.gapSeconds) > SWAP_RANGE_SEC) return;
  const isRaceSwap = weekend.getMeta().kind === 'RACE';
  const swapFlag: RaceFlag = isRaceSwap ? rules.getFlag() : 'GREEN';
  if (
    swapFlag === 'PRE_START' ||
    swapFlag === 'CHEQUERED' ||
    isNeutralizedRadioFlag(swapFlag) ||
    (!isRaceSwap && (sceneCtrl.isCarInGarage(lead.id) || sceneCtrl.isCarInGarage(trailer.id)))
  ) {
    return;
  }
  if (cornerCards.matches) {
    if (tacticsRestriction(swapFlag)) return;
    if (!window.confirm(`SWAP · ${lead.code} memberi jalan kepada ${trailer.code}?`)) return;
  }

  const wxSwap = weather.getSnapshot(Math.max(1, ...carLaps));
  const outcome = teamRadio.evaluateDriverSwapOrder(
    lead,
    trailer,
    carLaps[lead.id],
    ACTIVE_SESSION_LAPS,
    buildRadioContext(lead, swapFlag, wxSwap, isRaceSwap),
  );
  displayRadioExchange(outcome.exchange, `${lead.id}:swap`, () => !lead.dnf && !trailer.dnf && rules.getFlag() !== 'CHEQUERED');
  if (outcome.accepted) {
    lead.tactics.swapYieldTo = trailer.id;
    lead.tactics.defend = false;
    trailer.tactics.holdPosition = false;
  }
  syncUI();
}

/** DEV QA: FIA race control / flags / grip test actions (shared by HQ drawer + QA Test Panel). */
function closeQaPanel() {
  if (!__IS_DEV_BUILD__) return;
  document.getElementById('dev-qa-panel')?.classList.add('hidden');
}

if (__IS_DEV_BUILD__) {
  const qaRaceControl = (action: string, btn?: HTMLButtonElement | null) => {
    if (action === 'start') {
      triggerDevRaceStart();
    } else if (action === 'green') {
      rules.triggerFlag('GREEN');
    } else if (action === 'vsc') {
      rules.triggerFlag(rules.getFlag() === 'VSC' || rules.getFlag() === 'VSC_ENDING' ? 'GREEN' : 'VSC');
    } else if (action === 'sc') {
      rules.triggerFlag(rules.getFlag() === 'SC' || rules.getFlag() === 'SC_IN' ? 'GREEN' : 'SC');
    } else if (action === 'red') {
      rules.triggerFlag('RED');
    } else if (action === 'chequered') {
      rules.triggerFlag('CHEQUERED');
    } else if (action === 'rain-sc') {
      rainScCooldownSec = 0;
      rules.triggerFlag('SC');
      showToast('QA RACE CONTROL · RAIN SAFETY CAR TRIGGERED', 'warn', 2200);
    } else if (action === 'grip') {
      rules.setGrip(rules.getGrip() === 'NORMAL' ? 'LOW_GRIP' : 'NORMAL');
      if (btn) btn.classList.toggle('active', rules.getGrip() === 'LOW_GRIP');
    }
    if (action !== 'grip') closeHqDrawer();
    syncUI();
  };

  // Race Director 2026 Rules Test Controls (in HQ Drawer)
  document.querySelectorAll<HTMLButtonElement>('#rd-controls .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => qaRaceControl(btn.dataset.rd ?? '', btn));
  });

  /** DEV QA: automated pit stop test for the currently viewed car (optional front-wing repair). */
  const qaRunPitTest = (repairWing: boolean) => {
    const leaderLap = Math.max(...carLaps);
    const targetIdx = viewedCarIdx;
    const d = drivers[targetIdx];
    d.dnf = false;
    if (repairWing) d.damage.frontWing = 38;
    const wx = weather.getSnapshot(leaderLap);
    const nextCmpd: TyreCompound =
      wx.recommendedTyre === 'WET'
        ? 'WET'
        : wx.recommendedTyre === 'INTER'
          ? 'INTER'
          : d.tyre === 'SOFT'
            ? 'MEDIUM'
            : 'SOFT';
    d.pendingPitCompound = nextCmpd;
    d.pitRequested = true;
    d.repairRequested = repairWing;
    carLapCleanFull[targetIdx] = false;
    sceneCtrl.triggerTestPitStop(targetIdx, nextCmpd, repairWing);
    ensureTrackCamera();
    closeHqDrawer();
    showToast(`QA TEST PIT · ${d.code} -> ${nextCmpd}${repairWing ? ' + WING REPAIR' : ''}`, 'info', 2600);
  };

  /** DEV QA: same-team double-stack pit stop test for player cars 0 & 1. */
  const qaRunDoubleStack = () => {
    const leaderLap = Math.max(...carLaps);
    const wx = weather.getSnapshot(leaderLap);
    const cmpdA: TyreCompound =
      wx.recommendedTyre === 'WET'
        ? 'WET'
        : wx.recommendedTyre === 'INTER'
          ? 'INTER'
          : drivers[0].tyre === 'SOFT'
            ? 'MEDIUM'
            : 'SOFT';
    const cmpdB: TyreCompound =
      wx.recommendedTyre === 'WET'
        ? 'WET'
        : wx.recommendedTyre === 'INTER'
          ? 'INTER'
          : drivers[1].tyre === 'HARD'
            ? 'MEDIUM'
            : 'HARD';
    drivers[0].dnf = false;
    drivers[1].dnf = false;
    drivers[0].pendingPitCompound = cmpdA;
    drivers[1].pendingPitCompound = cmpdB;
    drivers[0].pitRequested = true;
    drivers[1].pitRequested = true;
    carLapCleanFull[0] = false;
    carLapCleanFull[1] = false;
    sceneCtrl.triggerDoubleStackTest(0, 1, cmpdA, cmpdB);
    viewedCarIdx = 0;
    ensureTrackCamera();
    closeHqDrawer();
    showToast(`QA DOUBLE STACK · ${getCareerState().playerTeamId} (${drivers[0].code} & ${drivers[1].code})`, 'info', 2600);
  };

  /** DEV QA: opens the post-race classification modal for layout testing. */
  const qaShowResults = () => {
    postRaceOpen = true;
    closeHqDrawer();
    renderPostRaceModal();
  };

  /** DEV QA: previews the 2-phase Parc Fermé + podium ceremony with the current standings. */
  const qaShowPodium = () => {
    const sortedNow = [...drivers].sort((a, b) => a.position - b.position);
    launchPostRaceCeremony(sortedNow);
  };

  /** DEV QA: forces a weather condition for the next 18 laps from the current leader lap. */
  const qaForceWeather = (wxKind: WeatherCondition) => {
    const leaderLap = Math.max(...carLaps);
    weather.setForcedCondition(wxKind, leaderLap);
    const nextWx = weather.getSnapshot(leaderLap);
    sceneCtrl.setWeatherVisual(nextWx.rainIntensity, nextWx.cloudCover, nextWx.waterDepthMm);
    ensureTrackCamera();
    closeHqDrawer();
    showToast(`WEATHER LAB · ${WX_SHORT[wxKind]} (${nextWx.waterDepthMm.toFixed(1)}mm)`, 'info', 2600);
  };

  // HQ QA Lab: Automated Pit Stop + Weather Conditions
  document.querySelectorAll<HTMLButtonElement>('#hq-pit-weather .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const testKind = btn.dataset.test;
      const wxKind = btn.dataset.wx as WeatherCondition | undefined;
      if (testKind === 'pit') qaRunPitTest(false);
      else if (testKind === 'pit-wing') qaRunPitTest(true);
      else if (testKind === 'double-stack') qaRunDoubleStack();
      else if (testKind === 'results') qaShowResults();
      else if (testKind === 'podium') qaShowPodium();
      else if (wxKind) qaForceWeather(wxKind);
      syncUI();
    });
  });

  /** DEV QA: triggers a crash / incident animation + replay PiP on the currently viewed car. */
  const qaCrashTest = (kind: TestIncidentKind) => {
    const targetIdx = viewedCarIdx;
    const d = drivers[targetIdx];
    if (kind === 'WING_BREAK') {
      d.dnf = false;
      d.damage.frontWing = 34;
      showToast(`QA ANIM · ${d.code} FRONT WING BREAK`, 'warn', 2600);
    } else if (kind === 'WHEEL_CONTACT') {
      d.dnf = false;
      d.damage.frontWing = 68;
      d.damage.suspension = 78;
      showToast(`QA ANIM · ${d.code} WHEEL CONTACT SPIN`, 'warn', 2600);
    } else if (kind === 'WALL_CRASH') {
      d.damage.frontWing = 15;
      d.damage.suspension = 18;
      d.dnf = true;
      rules.triggerFlag('SC');
      showToast(`QA ANIM · ${d.code} WALL CRASH (DNF) · SC`, 'penalty', 2800);
    } else if (kind === 'LOCKUP_WIDE') {
      d.dnf = false;
      d.tyreLife = Math.max(5, d.tyreLife - 4);
      if (d.id === viewedCarIdx) viewedLockupIntensity = 1.0;
      showToast(`QA ANIM · ${d.code} LOCKUP & RUN WIDE`, 'warn', 2400);
    } else if (kind === 'SPIN_360') {
      d.dnf = false;
      if (d.id === viewedCarIdx) viewedLockupIntensity = 1.0;
      showToast(`QA ANIM · ${d.code} 360° SPIN RECOVERY`, 'warn', 2400);
    } else if (kind === 'PU_FAILURE') {
      d.damage.powerUnit = 10;
      d.dnf = true;
      rules.triggerFlag('VSC');
      showToast(`QA ANIM · ${d.code} PU SMOKE FAILURE (DNF) · VSC`, 'penalty', 2800);
    }
    sceneCtrl.triggerTestIncident(targetIdx, kind);
    sceneCtrl.triggerIncidentReplay(
      targetIdx,
      `REPLAY · ${kind.replace('_', ' ')}`,
      `L${carLaps[targetIdx]} · ${d.code} QA INCIDENT CHECK`,
    );
    ensureTrackCamera();
    closeHqDrawer();
    syncUI();
  };

  // HQ QA Lab: All 6 Crash & Incident Animations
  document.querySelectorAll<HTMLButtonElement>('#hq-crash-lab .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => qaCrashTest(btn.dataset.crash as TestIncidentKind));
  });

  // ============================================================================
  // DEVELOPER QA TEST PANEL (DEBUG · track switcher + all gameplay feature tests)
  // ============================================================================
  const openQaPanel = () => {
    closeHqDrawer();
    refreshCircuitDebugUi();
    document.getElementById('dev-qa-panel')?.classList.remove('hidden');
  };

  document.getElementById('hq-open-qa-panel-btn')?.addEventListener('click', openQaPanel);
  document.getElementById('dev-qa-close-btn')?.addEventListener('click', closeQaPanel);
  document.getElementById('dev-qa-panel')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeQaPanel();
  });

  // 0) Shared circuit switcher (Team HQ inline buttons + QA panel buttons)
  const renderCircuitSwitcherButtons = () => {
    const hqWrap = document.getElementById('hq-circuit-switch');
    if (hqWrap) {
      hqWrap.innerHTML =
        CIRCUIT_LIST.map(
          (c) =>
            `<button class="seg-btn qa-cyan" data-circuit="${c.id}" type="button">R${c.round} ${c.id.toUpperCase()} 1:1</button>`,
        ).join('') +
        '<button class="seg-btn qa-warn" data-circuit="auto" type="button">FOLLOW ROUND</button>';
    }
    const qaWrap = document.getElementById('dev-qa-circuits');
    if (qaWrap) {
      qaWrap.innerHTML =
        CIRCUIT_LIST.map((c) => {
          const laps = computeRaceLaps(c.lengthM, ACTIVE_REGULATIONS);
          return `<button class="seg-btn qa-cyan" data-qa-circuit="${c.id}" type="button">R${c.round} · ${c.shortLabel} · ${(c.lengthM / 1000).toFixed(3)} km · ${laps}L</button>`;
        }).join('') +
        '<button class="seg-btn qa-warn" data-qa-circuit="auto" type="button">FOLLOW CAREER ROUND</button>';
    }
  };
  renderCircuitSwitcherButtons();
  document.getElementById('hq-circuit-switch')?.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-circuit]');
    if (btn?.dataset.circuit) setDebugCircuit(btn.dataset.circuit);
  });
  document.getElementById('dev-qa-circuits')?.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-qa-circuit]');
    if (btn?.dataset.qaCircuit) setDebugCircuit(btn.dataset.qaCircuit);
  });

  // 1) Panel: weekend session jump
  document
    .querySelectorAll<HTMLButtonElement>('#dev-qa-sessions [data-qa-sess], #dev-qa-sessions2 [data-qa-sess]')
    .forEach((btn) => {
      btn.addEventListener('click', () => {
        const sid = btn.dataset.qaSess as WeekendSessionId | undefined;
        if (!sid) return;
        devJumpToSession(sid);
      });
    });

  // 2) Panel: race flow
  document.querySelectorAll<HTMLButtonElement>('#dev-qa-raceflow [data-qa-flow]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const flow = btn.dataset.qaFlow;
      closeQaPanel();
      if (flow === 'start') {
        triggerDevRaceStart();
        showToast('DEV QA · STANDING START ARMED', 'info', 1800);
      } else if (flow === 'restart') {
        startWeekendSession();
        showToast('DEV QA · SESSION RESTARTED', 'info', 1800);
      } else if (flow === 'finish') {
        triggerDevFinishPodium();
      }
      syncUI();
    });
  });

  // 3) Panel: race control + weather overrides
  document.querySelectorAll<HTMLButtonElement>('#dev-qa-rc [data-qa-rc]').forEach((btn) => {
    btn.addEventListener('click', () => qaRaceControl(btn.dataset.qaRc ?? '', btn));
  });
  document.querySelectorAll<HTMLButtonElement>('#dev-qa-weather [data-qa-wx]').forEach((btn) => {
    btn.addEventListener('click', () => qaForceWeather(btn.dataset.qaWx as WeatherCondition));
  });

  // 4) Panel: pit stop / classification / podium
  document.querySelectorAll<HTMLButtonElement>('#dev-qa-pits [data-qa-pit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.qaPit;
      closeQaPanel();
      if (k === 'pit') qaRunPitTest(false);
      else if (k === 'pit-wing') qaRunPitTest(true);
      else if (k === 'double-stack') qaRunDoubleStack();
      else if (k === 'results') qaShowResults();
      else if (k === 'podium') qaShowPodium();
      syncUI();
    });
  });

  // 5) Panel: crash & incident animation lab
  document.querySelectorAll<HTMLButtonElement>('#dev-qa-crash [data-qa-crash]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const kind = btn.dataset.qaCrash as TestIncidentKind;
      closeQaPanel();
      qaCrashTest(kind);
    });
  });

  // 6) Panel: driver / team / career utilities
  document.querySelectorAll<HTMLButtonElement>('#dev-qa-utils [data-qa-util]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const util = btn.dataset.qaUtil;
      if (util === 'auto') {
        toggleAutoManage();
      } else if (util === 'swap') {
        requestTeamSwap(0, 1);
      } else if (util === 'next-cam') {
        const order: CameraPreset[] = ['tv', 'top', 'heli', 'tcam', 'chase'];
        const next = order[(order.indexOf(activeRaceCam) + 1) % order.length];
        applyRaceCamera(next);
        showToast(`QA CAMERA · ${next.toUpperCase()}`, 'info', 1600);
      } else if (util === 'close-hub') {
        closeQaPanel();
        document.getElementById('drawer-team')?.classList.remove('hidden');
      } else if (util === 'reset-career') {
        debugCircuitOverride = 'auto';
        closeQaPanel();
        gameMenu?.resetCareer();
        syncCircuitRuntime();
        showToast('DEV QA · CAREER RESET → R4 BAHRAIN', 'info', 2600);
      }
      syncUI();
    });
  });
}

// Top-right drawers (Car Livery / Team HQ) share the HUD panel controller (02-panels):
// same trigger closes, another trigger switches, track tap or Escape closes, aria-expanded stays synced.
const drawerButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.top-icon-btn[data-drawer]'));
const drawerCarEl = document.getElementById('drawer-car') as HTMLElement;
const drawerTeamEl = document.getElementById('drawer-team') as HTMLElement;
const drawerHooks: HudPanelHooks = {
  isOpen: (panel) => !panel.classList.contains('hidden'),
  setOpen: (open, panel) => {
    const drawerId = panel.id === 'drawer-car' ? 'car' : 'team';
    panel.classList.toggle('hidden', !open);
    drawerButtons.forEach((b) => {
      b.classList.toggle('active', open ? b.dataset.drawer === drawerId : b.dataset.drawer === 'none');
    });
    if (open && drawerId === 'car') {
      sceneCtrl.setCameraPreset('inspect');
    } else {
      applyRaceCamera(activeRaceCam);
    }
    syncUI();
  },
};
const hudPanels = createHudPanels([
  ...[0, 1].map(i => ({
    id: `driver-${i}`,
    panel: document.querySelector<HTMLElement>(`#drv-box-${i} .drv-quick`)!,
    triggers: [document.querySelector<HTMLButtonElement>(`#drv-box-${i} .drv-trigger`)!],
  })),
  {
    id: 'car',
    panel: drawerCarEl,
    content: drawerCarEl.querySelector<HTMLElement>('.drawer-card'),
    triggers: drawerButtons.filter((b) => b.dataset.drawer === 'car'),
    hooks: drawerHooks,
  },
  {
    id: 'team',
    panel: drawerTeamEl,
    content: drawerTeamEl.querySelector<HTMLElement>('.drawer-card'),
    triggers: drawerButtons.filter((b) => b.dataset.drawer === 'team'),
    hooks: drawerHooks,
  },
  {
    // Quick race menu (03-menu): ☰ sheet; Race/Car/HQ inside it are the drawer triggers above,
    // so tapping them switches straight to that drawer (one tap, menu closes itself).
    id: 'menu',
    panel: document.getElementById('hud-menu-panel') as HTMLElement,
    content: document.querySelector<HTMLElement>('#hud-menu-panel .hud-menu-card'),
    triggers: [document.getElementById('hud-menu-btn') as HTMLButtonElement],
  },
], {
  onChange: (active) => {
    if (active !== 'menu') setAudioMixerOpen(false);
  },
});

// "Race" view button closes any open drawer panel and restores the race camera.
drawerButtons
  .filter((b) => b.dataset.drawer === 'none')
  .forEach((btn) => {
    btn.addEventListener('click', () => {
      hudPanels.close();
      applyRaceCamera(activeRaceCam);
      syncUI();
    });
  });

document.querySelectorAll('.close-drawer').forEach((btn) => {
  btn.addEventListener('click', () => {
    hudPanels.close();
  });
});

// Quick race menu DEV group (03-menu): completely stripped in Beta builds (?dev disabled).
if (__IS_DEV_BUILD__) {
  const menuDevEnabled =
    ((import.meta as { env?: { DEV?: boolean } }).env?.DEV ?? false) ||
    new URLSearchParams(window.location.search).has('dev') ||
    __IS_DEV_BUILD__;
  document.getElementById('hud-menu-dev')?.classList.toggle('hidden', !menuDevEnabled);

  // DEV shortcuts that restart/preview the session close the menu so the track view is visible again.
  document.getElementById('dev-reset-start-btn')?.addEventListener('click', () => hudPanels.close());
  document.getElementById('dev-finish-anim-btn')?.addEventListener('click', () => hudPanels.close());
}

// Version badges & offline Bug Report (available in both Dev and Beta)
initErrorLogger();
const hubVerEl = document.getElementById('hub-ver-badge');
if (hubVerEl) hubVerEl.textContent = APP_VERSION_BADGE;
const hudVerEl = document.getElementById('hud-menu-ver');
if (hudVerEl) hudVerEl.textContent = APP_VERSION_BADGE;

async function handleOpenBugReport() {
  hudPanels.close();
  const st = getCareerState();
  const round = getRound(activeRoundNumber);
  const teamShort = st.customTeam?.short ?? st.playerTeamId;
  const teamName = st.customTeam?.name ?? getTeamById(teamShort).name;
  const text = buildBugReportText({
    teamName,
    teamShort,
    seasonYear: st.seasonYear,
    roundNumber: activeRoundNumber,
    totalRounds: CALENDAR_ROUND_COUNT,
    gpName: round.gp,
    sessionId: weekend.getMeta().id,
    raceView: raceViewPref,
  });
  const copied = await copyTextToClipboard(text);
  openBugReportModal(text, copied);
}
document.getElementById('hub-bug-btn')?.addEventListener('click', () => {
  void handleOpenBugReport();
});
document.getElementById('hud-bug-btn')?.addEventListener('click', () => {
  void handleOpenBugReport();
});

// Livery & Sponsor Live Editor
const LIVERY_PRESETS: Record<string, LiveryConfig> = {
  apex: { primary: '#161c28', secondary: '#e10600', accent: '#00d2ff' },
  scuderia: { primary: '#b80012', secondary: '#141414', accent: '#ffd500' },
  papaya: { primary: '#ff7a00', secondary: '#141820', accent: '#00b4ff' },
  silver: { primary: '#8e99a8', secondary: '#0d1117', accent: '#00e6a8' },
};

const primaryInput = document.getElementById('livery-primary') as HTMLInputElement;
const secondaryInput = document.getElementById('livery-secondary') as HTMLInputElement;
const accentInput = document.getElementById('livery-accent') as HTMLInputElement;
const sponsorColorInput = document.getElementById('sponsor-color') as HTMLInputElement;
const sidepodInput = document.getElementById('sponsor-sidepod') as HTMLInputElement;
const wingInput = document.getElementById('sponsor-wing') as HTMLInputElement;
const noseInput = document.getElementById('sponsor-nose') as HTMLInputElement;

function applyLiveryFromInputs() {
  const livery = {
    primary: primaryInput.value,
    secondary: secondaryInput.value,
    accent: accentInput.value,
  };
  drivers[0].livery = livery;
  drivers[1].livery = livery;
  sceneCtrl.setPlayerLivery(livery);
}

function applySponsorsFromInputs() {
  const sponsors: SponsorConfig = {
    sidepodText: sidepodInput.value,
    rearWingText: wingInput.value,
    noseText: noseInput.value,
    textColor: sponsorColorInput.value,
  };
  sceneCtrl.setSponsors(sponsors);
}

sponsorInputSyncHook = (cfg) => {
  if (sidepodInput.value !== cfg.sidepodText) sidepodInput.value = cfg.sidepodText;
  if (wingInput.value !== cfg.rearWingText) wingInput.value = cfg.rearWingText;
  if (noseInput.value !== cfg.noseText) noseInput.value = cfg.noseText;
  if (sponsorColorInput.value !== cfg.textColor) sponsorColorInput.value = cfg.textColor;
};

[primaryInput, secondaryInput, accentInput].forEach((el) => el.addEventListener('input', applyLiveryFromInputs));
[sponsorColorInput, sidepodInput, wingInput, noseInput].forEach((el) =>
  el.addEventListener('input', applySponsorsFromInputs),
);

document.querySelectorAll<HTMLButtonElement>('#livery-presets .seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const preset = LIVERY_PRESETS[btn.dataset.preset!];
    if (!preset) return;
    document.querySelectorAll('#livery-presets .seg-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    primaryInput.value = preset.primary;
    secondaryInput.value = preset.secondary;
    accentInput.value = preset.accent;
    applyLiveryFromInputs();
  });
});

// Initialize F1 Manager PC-Style Team Principal Game Hub
function returnToLiveSession() {
  if (!gameMenu?.hasLiveSession() || !raceSessionStarted) return;
  syncHubAlerts([]);
  gameMenu.hide();
  sceneCtrl.setRenderPaused(activeRaceCam === 'paddock');
  syncUI();
}

const syncHubAlerts = createHubRaceAlerts(returnToLiveSession);
function updateHubIncidents() {
  const meta = weekend.getMeta();
  const race = meta.kind === 'RACE';
  const flag = rules.getFlag();
  if (sessionEndModalOpen || postRaceOpen || (race && flag === 'CHEQUERED')) {
    syncHubAlerts([{ key: 'finish', kind: 'finish', text: meta.id + ' selesai' }]);
    return;
  }
  const alerts: HubAlert[] = [];
  if (race) {
    if (flag === 'RED' || flag === 'RED_RETURN') {
      alerts.push({ key: 'red', kind: 'red', text: 'Bendera merah' });
    } else if (flag === 'SC' || flag === 'VSC' || flag === 'SC_IN' || flag === 'VSC_ENDING') {
      const text = { SC: 'Safety Car', VSC: 'Virtual Safety Car', SC_IN: 'Safety Car masuk pit', VSC_ENDING: 'VSC segera berakhir' }[flag];
      alerts.push({ key: flag, kind: 'flag', text });
    }
    for (const d of drivers) {
      if (!d.isPlayer || d.inPit || d.pitRequested || d.dnf || d.dsq) continue;
      for (const [issue, reason] of Object.entries({
        WRONG_TYRE_WET: 'lintasan basah',
        WRONG_TYRE_HEAVY_WET: 'hujan deras (butuh Wet)',
        WRONG_TYRE_DRY: 'trek kering (butuh slick)',
        WING_DAMAGE: 'sayap rusak',
        TYRE_CLIFF: 'ban aus',
      })) {
        const key = d.id + ':' + issue;
        if (!radioIssues.has(key)) continue;
        alerts.push({ key, kind: 'pit', text: d.code + ' minta pit · ' + reason });
        break;
      }
    }
  }
  const { condition } = weather.getSnapshot(Math.max(1, ...carLaps));
  if (condition === 'LIGHT_RAIN' || condition === 'HEAVY_RAIN') {
    alerts.push({ key: condition, kind: 'weather', text: condition === 'HEAVY_RAIN' ? 'Hujan deras' : 'Hujan ringan' });
  }
  syncHubAlerts(alerts);
}

gameMenu = createGameMenu({
  getDrivers: () => drivers,
  getMinimapPoints: () => sceneCtrl.getMinimapPoints(),
  getWeekendSummary() {
    const m = weekend.getMeta();
    return {
      sessionId: m.id,
      sessionTitle: m.title,
      hasSprint: weekend.hasSprint(),
      verSetupPct: weekend.getSetupState(0).confidencePct,
      norSetupPct: weekend.getSetupState(1).confidencePct,
      parcFermeReopened: weekend.isParcFermeReopened(),
      setupUnlocked: weekend.isSetupUnlocked(),
    };
  },
  // TASK-10: panel alokasi ban FIA di kartu Home (Fresh vs Scrubbed + Auto-Return Most Worn).
  getTyreAllocationHtml: () => renderTyreAllocationPanelHtml('hub'),
  onTyreAllocationAction: (action, carIdx, setId, targetSessionId) =>
    handleTyrePanelAction(action, carIdx, setId, targetSessionId),
  // TASK-24: ⚡ Simulate (headless, fisika f1Physics) — FP/Q, kualifikasi penuh, Sprint/Race, sisa sesi 3D.
  onFastSimulate(mode: FastSimMode) {
    const race = mode === 'RACE' || (mode === 'REMAINDER' && weekend.getMeta().kind === 'RACE');
    const report = race ? runFastRace(mode === 'REMAINDER')
      : mode === 'QUALI_FULL' ? runFastQualifyingFull()
      : runFastTimedSession(mode === 'REMAINDER' ? 'REMAINDER' : 'SESSION');
    // Both result dialogs live inside race-stage, which the Hub makes non-interactive.
    if (race ? postRaceOpen : sessionEndModalOpen) {
      gameMenu?.hide();
      sceneCtrl.setRenderPaused(false);
    }
    return report;
  },
  /** TASK-24: satu hari Pre-Season Testing Bahrain sesuai program pilihan pemain. */
  onPreSeasonTestDay: (program: PreSeasonProgram) => runFastPreSeasonTestDay(program),
  onReturnToSession: returnToLiveSession,
  getSessionStatus() {
    const meta = weekend.getMeta();
    const flag = rules.getFlag();
    const race = meta.kind === 'RACE';
    const status = sessionEndModalOpen || postRaceOpen || (race && flag === 'CHEQUERED')
      ? 'Hasil'
      : speedMultiplier === 0 ? 'Jeda'
      : !race ? formatClockSec(weekend.getClockSec())
      : flag === 'RED' || flag === 'RED_RETURN' ? 'Red flag'
      : 'L' + Math.max(...carLaps);
    return meta.id + ' · ' + status;
  },
  onStartOrResumeRace() {
    if (weekend.isParcFermeReopened()) {
      gameMenu?.hide();
      sceneCtrl.setRenderPaused(false);
      finalizeTyreReturnsForSession('SPRINT');
      const nextMeta = weekend.advanceToNextSession();
      startWeekendSession(nextMeta.id);
      return;
    }
    if (gameMenu?.hasLiveSession()) {
      if (
        weekend.getMeta().kind === 'RACE' &&
        rules.getFlag() === 'PRE_START' &&
        strategyLockedSessionKey !== currentStrategySessionKey()
      ) {
        gameMenu?.hide();
        sceneCtrl.setRenderPaused(false);
        openStrategyPlanner('PRE_RACE');
        return;
      }
      return returnToLiveSession();
    }
    if (getCareerState().raceCompletedThisRound) return gameMenu?.advanceCompletedRound();
    gameMenu?.hide();
    sceneCtrl.setRenderPaused(false);
    if (!raceSessionStarted) {
      raceSessionStarted = true;
      const st = getCareerState();
      const fp1Res = processFp1RookieSession(st);
      if (fp1Res.ok) saveCareerState(st);
      startWeekendSession();
    } else {
      syncUI();
    }
  },
  onOpenStrategyPlanner() {
    const isPendingRaceStart =
      raceSessionStarted &&
      weekend.getMeta().kind === 'RACE' &&
      rules.getFlag() === 'PRE_START';
    openStrategyPlanner(isPendingRaceStart ? 'PRE_RACE' : 'HUB_PREVIEW');
  },
  onJumpToSession(sessionId: WeekendSessionId) {
    devJumpToSession(sessionId);
  },
  onRoundChanged(roundNumber: number) {
    configureWeekendForRound(roundNumber);
  },
  onOpenSetupTuner() {
    if (!weekend.isSetupUnlocked()) {
      showToast('PARC FERMÉ LOCKED · SETUP TUNER AVAILABLE IN PRACTICE', 'warn', 2600);
      return;
    }
    gameMenu?.hide();
    sceneCtrl.setRenderPaused(false);
    if (!raceSessionStarted) {
      raceSessionStarted = true;
      startWeekendSession();
    }
    setupDriverId = viewedCarIdx === 1 ? 1 : 0;
    setupModalOpen = true;
    syncUI();
  },
  onOpenCarLivery() {
    gameMenu?.hide();
    sceneCtrl.setRenderPaused(false);
    if (!raceSessionStarted) {
      raceSessionStarted = true;
      startWeekendSession();
    }
    hudPanels.open('car');
  },
  onSyncCareer() {
    const cur = getCareerState();
    const curCustom = cur.customTeam?.short ?? null;
    // Mode B (TASK-03): grid 24 mobil vs 22 mobil (atau ganti Tim ke-12 berbeda) butuh scene/physics/weekend dibuat ulang → reload.
    if (Boolean(cur.customTeam) !== customGridActive || (customGridActive && curCustom !== bootCustomTeamShort)) {
      try { sessionStorage.setItem('f1m.skipStartGateOnce', '1'); } catch { /* ignore */ }
      window.location.reload();
      return;
    }
    syncSponsorsAndCrewFromCareer();
    startGateCtrl.refresh();
  },
  onActivateSaveSlot: (slotId, options) => {
    activateSaveSlot(slotId, { wasEmpty: options.wasEmpty, closeGate: false });
  },
  onSaveSlotMutated: (slotId, action, meta) => {
    handleSaveSlotMutated(slotId, action, meta);
  },
  getAudioMixer: () => f1Audio.getMixer(),
  onAudioMixerChange: (partial) => applyAudioMixerChange(partial),
  isAudioEnabled: () => f1Audio.isEnabled(),
  onToggleAudio: () => toggleMasterAudio(),
  onTestAudioSfx: () => testAudioSfx(),
});
syncSponsorsAndCrewFromCareer();

// 10Hz Throttled Simulation Tick for all cars
let hubAlertsCleared = false;
setInterval(() => {
  // Drain even behind a modal so a paused or hidden session never catches up in one tick.
  const elapsedSimSeconds = sceneCtrl.consumeSimSeconds();
  syncSetupClockHold();
  if (portrait.matches || document.hidden) return;
  if (gameMenu?.hasLiveSession()) {
    hubAlertsCleared = false;
    gameMenu.updateSessionButton();
    updateHubIncidents();
  } else {
    if (!hubAlertsCleared) {
      syncHubAlerts([]);
      hubAlertsCleared = true;
    }
    if (gameMenu?.isVisible()) return;
  }
  if (sessionEndModalOpen || strategyPlannerOpen || postRaceOpen || sceneCtrl.isVictoryCeremonyActive()) return;
  const wkMeta = weekend.getMeta();
  const isRace = wkMeta.kind === 'RACE';
  if (isRace && rules.getFlag() === 'CHEQUERED') return;
  // The scene caps frame time on slow devices. Fuel, wear and the session clock
  // must advance by the distance simulation's actual time, not a second clock.
  const simDt = speedMultiplier > 0 ? elapsedSimSeconds : 0;
  const mult = simDt / 0.1;
  if (mult > 0) radioSimClockSec += simDt;
  const leaderLap = Math.max(...carLaps);
  if (scRestartBoostTimer > 0 && mult > 0) scRestartBoostTimer = Math.max(0, scRestartBoostTimer - simDt);

  const wreckSt = sceneCtrl.getWreckClearanceStatus();
  if (isRace) {
    if (wkMeta.id === 'SPRINT' && leaderLap > ACTIVE_SESSION_LAPS) rules.triggerFlag('CHEQUERED');
    else rules.tick(simDt, speedMultiplier > 0 ? 0.1 : 0, leaderLap, wreckSt.hasWreck, wreckSt.maxRemainingSec);
    if (rules.getFlag() === 'CHEQUERED') return;
  }
  const curLights = isRace ? rules.getStartLights() : 0;
  sceneCtrl.setStartLights(curLights);

  const flag = isRace ? rules.getFlag() : 'GREEN';
  if (isRace && flag === 'PRE_START' && !gameMenu?.isVisible()) {
    if (curLights > prevStartLightsCount && curLights >= 1 && curLights <= 5) {
      f1Audio.playStartLightBeep(curLights);
    }
    prevStartLightsCount = curLights > 0 ? curLights : 0;
  } else {
    prevStartLightsCount = 0;
  }
  if (
    isRace &&
    mult > 0 &&
    flag !== 'PRE_START' &&
    flag !== 'RED' &&
    flag !== 'RED_RETURN' &&
    flag !== 'CHEQUERED'
  ) {
    raceDirector.tick(simDt);
  }
  const allowedAero = rules.getAllowedAero();
  const overtakeEnabled = isRace ? rules.isOvertakeEnabled(leaderLap) : true;
  const simInputs: CarSimInput[] = [];

  // Advance dynamic Weather & 3D sky/rain visuals
  weather.step(
    !isRace
      ? simDt * 0.25
      : flag === 'PRE_START' || flag === 'RED' || flag === 'RED_RETURN'
        ? 0
        : simDt,
    Math.max(1, leaderLap),
  );
  const wx = weather.getSnapshot(Math.max(1, leaderLap));
  latestWaterDepthMm = wx.waterDepthMm;
  sceneCtrl.setWeatherVisual(wx.rainIntensity, wx.cloudCover, wx.waterDepthMm);
  if (isRace && flag === 'RED' && autoManagePlayer && redFlagServiceActive && speedMultiplier > 0 && !rules.isRedTimerHeld()) {
    autoRedResumeTimer -= 0.1;
    if (autoRedResumeTimer <= 0) {
      completeRedFlagAndRestart();
    }
  }
  const isWetNow = wx.waterDepthMm >= 0.55;
  if (isWetNow !== prevWetTrack) {
    prevWetTrack = isWetNow;
    rules.setGrip(isWetNow ? 'LOW_GRIP' : 'NORMAL');
  }
  if (rainScCooldownSec > 0 && mult > 0) rainScCooldownSec = Math.max(0, rainScCooldownSec - simDt);
  if (isRace && wx.waterDepthMm >= 3.92 && wx.rainIntensity >= 0.88 && flag === 'GREEN' && rainScCooldownSec <= 0) {
    rainScCooldownSec = 420;
    rules.triggerFlag('SC');
    showToast('EXTREME MONSOON STANDING WATER · SAFETY CAR DEPLOYED', 'warn', 2800);
  }

  if (!isRace && mult > 0) {
    const inGarageFlags = drivers.map((_, i) => sceneCtrl.isCarInGarage(i));
    weekend.stepTimedSession(
      simDt,
      drivers,
      wx,
      inGarageFlags,
      (carIdx, cmpd, flyingLaps) => sendTimedCar(carIdx, cmpd, flyingLaps, wx.recommendedTyre),
      (carIdx) => {
        sceneCtrl.requestPitStop(carIdx, drivers[carIdx].tyre, 0, false);
      },
      autoManagePlayer && !setupModalOpen && !document.querySelector('.hm-practice-dialog'),
    );
    if (weekend.isSessionFinished() && !sessionEndModalShown) {
      commitTyreSessionEnd(weekend.getMeta().id);
      for (let i = 0; i < drivers.length; i++) {
        const best = weekend.getBestLap(i);
        if (Number.isFinite(best) && best > 0) {
          carBestLap[i] = best;
          carLapStartMs[i] = best;
          if (best < fastestLapSec) {
            fastestLapSec = best;
            fastestLapDriverId = i;
          }
        }
      }
      sessionEndModalShown = true;
      sessionEndModalOpen = true;
    }
  }

  weekend.setLapEstimator(estimateTimedLap);
  // Step real F1 Physics Phenomena Engine (Weather, Damage, Slipstream, Dirty Air, Graining, Blistering, Marbles, LiCo)
  const careerNow = getCareerState();
  physics.step(
    simDt,
    drivers.map((d, idx) => {
      const pit = sceneCtrl.getPitInfo(idx);
      const baseKmh = sceneCtrl.getTrackBaseSpeedKmh(idx);
      const cornerW = Math.max(0, Math.min(1, (285 - baseKmh) / 150));
      const wetFactor = weather.getWetTyreFactor(d.tyre);
      if (sceneCtrl.isCarDnf(idx)) {
        const wasDnf = d.dnf;
        d.dnf = true;
        if (!wasDnf) emitPlayerDnfRadio(d);
      }
      return {
        t: sceneCtrl.getCarTrackT(idx),
        lane: sceneCtrl.getCarLane(idx),
        idealLane: sceneCtrl.getTrackIdealLane(idx),
        confidenceScore: isRace ? liveConfidence[idx]?.score : undefined,
        speedKmh: sceneCtrl.getCarSpeedKmh(idx),
        accelMs2: sceneCtrl.getCarAccelMs2(idx),
        cornerW,
        tyre: d.tyre,
        tyreLife: d.tyreLife,
        paceMode: d.paceMode,
        fuelMode: d.fuelMode,
        inPit: pit.phase !== 'NONE' || sceneCtrl.isCarInGarage(idx),
        inGarage: sceneCtrl.isCarInGarage(idx),
        sceneTiming: true,
        flag,
        waterDepthMm: wx.waterDepthMm,
        trackTempC: wx.trackTempC,
        airTempC: wx.airTempC,
        wetSpeedMult: wetFactor.speedMult,
        wetWearMult: wetFactor.wearMult,
        wetTempBias: wetFactor.tempBias,
        damage: d.damage,
        dnf: d.dnf,
        carPerf: d.isPlayer
          ? (gameMenu?.getCarPerformanceProfile(idx) ?? undefined)
          : careerNow.rivalTeamRatings[d.teamShort],
        puWearPct: d.isPlayer ? getCarPuWearPct(careerNow, idx === 1 ? 1 : 0)
          : aiPowerUnit(careerNow, d.teamShort).remainingPct,
        adaptability: d.dbId ? careerNow.driverProgression[d.dbId]?.adaptability : undefined,
        isPlayer: d.isPlayer,
      };
    }),
  );

  const trackEnv = physics.getTrackEnv();
  rvGripEl.textContent =
    rules.getGrip() === 'LOW_GRIP' ? 'LOW GRIP' : `${Math.round(trackEnv.rubberPct)}% RUB`;
  rvGripCompactEl.textContent = rvGripEl.textContent;

  for (let idx = 0; idx < drivers.length; idx++) {
    const d = drivers[idx];
    const phys = physics.getCar(idx);
    const inStraight = sceneCtrl.isCarInStraight(idx);
    const curT = sceneCtrl.getCarTrackT(idx);
    const pT = prevTrackT[idx];
    prevTrackT[idx] = curT;

    // Detection Line (< detectionGapSec behind car ahead) & Activation Line
    const { detectionT, activationT, detectionGapSec, boostBonusKmh } = ACTIVE_REGULATIONS.overtake;
    const crossedDetection = pT < detectionT && curT >= detectionT;
    if (crossedDetection) {
      const sorted = [...drivers].sort((a, b) => a.position - b.position);
      const rank = sorted.findIndex((x) => x.id === d.id);
      const ahead = rank > 0 ? sorted[rank - 1] : null;
      const intervalSec = ahead ? Math.max(0, d.gapSeconds - ahead.gapSeconds) : 99;
      d.overtakeEligible = overtakeEnabled && intervalSec < detectionGapSec;
    }
    if (!overtakeEnabled || (pT < activationT && curT >= activationT && !d.overtakeEligible)) {
      if (!overtakeEnabled) d.overtakeEligible = false;
    }

    // Pit state tracked spatially in raceScene (Fast Lane -> Team Garage Box -> Exit)
    const pitInfo = sceneCtrl.getPitInfo(idx);
    if (idx === 0) {
      const second = sceneCtrl.getPitInfo(1);
      // The shared crew services the car on pit entry before the next queued stop.
      syncPitEngineer(pitInfo.phase === 'ENTRY' ? 0 : second.phase === 'ENTRY' ? 1 :
        pitInfo.requested ? 0 : second.requested ? 1 : -1);
    }
    d.inPit = pitInfo.phase !== 'NONE';
    d.pitRequested = pitInfo.requested;
    d.pitTimerSec = pitInfo.timerSec;

    // Full 6-Axis Unique Team & Driver Strategy in Race, clean run-plan modes in Practice/Quali
    const managed = mult > 0 && !d.dnf && (!d.isPlayer || autoManagePlayer);
    if (!isRace && managed) {
      const rp = weekend.getRunPhase(idx);
      d.paceMode = rp === 'FLYING' ? 'PUSH' : 'CONSERVE';
      d.ersMode = rp === 'FLYING' && wkMeta.kind === 'QUALIFYING' ? 'ATTACK' : rp === 'FLYING' ? 'BALANCED' : 'HARVEST';
      d.fuelMode = 'BALANCED';
      d.aeroMode = 'AUTO';
      d.tactics = { overtake: 'LOW', defend: false, avoidKerbs: false, holdPosition: false };
      if (idx < 2) runPlanModes[idx] = null;
    } else if (!isRace && idx < 2 && mult > 0 && !d.dnf) {
      // Manual pitwall: the driver runs the normal programme until the player picks a mode.
      const last = runPlanModes[idx] ??= { pace: d.paceMode, ers: d.ersMode, own: false };
      last.own ||= last.pace !== d.paceMode || last.ers !== d.ersMode;
      if (!last.own) {
        const flying = weekend.getRunPhase(idx) === 'FLYING';
        last.pace = d.paceMode = flying ? 'PUSH' : 'CONSERVE';
        last.ers = d.ersMode = flying ? wkMeta.kind === 'QUALIFYING' ? 'ATTACK' : 'BALANCED' : 'HARVEST';
      }
    } else if (isRace && managed && flag !== 'PRE_START' && flag !== 'RED' && flag !== 'RED_RETURN' && flag !== 'CHEQUERED') {
      const isSprintSession = wkMeta.id === 'SPRINT';
      const stratCtx: StrategyContext = {
        lap: carLaps[idx],
        leaderLap,
        totalLaps: ACTIVE_SESSION_LAPS,
        flag,
        overtakeEnabled,
        inStraight,
        slipstreamKmh: phys.slipstreamKmh,
        carcassTemp: phys.carcassTemp,
        blistering: phys.blistering,
        fuelKg: phys.fuelKg,
        fuelBurnPerLapRef: 1.78 * activeCircuit.lengthM / 5412,
        lastPitLap: lastStopLap,
        weather: wx,
        mustUseSecondDry: !isSprintSession && !rules.checkMandatoryTyres(d.usedCompounds),
        isBusyInPit: pitInfo.phase !== 'NONE' || pitInfo.requested,
        scRestartBoost: scRestartBoostTimer > 0,
        isSprint: isSprintSession,
        racePlan: aiRacePlans[idx],
        lapsToPitEntry: lapsToPitCall(curT),
        lapSec: activeCircuit.refLapSec,
        pitLossSec: getPitLossSec(activeRoundNumber, activeCircuit),
      };
      const strat = evaluateTeamStrategy(idx, drivers, stratCtx);
      if (d.isPlayer && idx < 2) {
        const carIdx = idx as 0 | 1;
        const plan = getLivePlan(carIdx);
        if (plan) applyPlayerPlan(strat, d, stratCtx, plan, planStintIdx[carIdx], getLiveNextStop(carIdx));
      }
      d.ersMode = strat.ersMode;
      d.paceMode = strat.paceMode;
      d.fuelMode = strat.fuelMode;
      d.aeroMode = strat.aeroMode;
      d.tactics = strat.tactics;
      if (strat.shouldPit) {
        const available = autoPitCompound(d, strat.pitCompound, stratCtx.mustUseSecondDry);
        const required = strat.repairWing || strat.weatherStop || stratCtx.mustUseSecondDry;
        // An optional stop needs a set that is clearly better than the tyres already on the car.
        if (available && (required || bestPitSetLife(tyreAllocation, idx, available) > d.tyreLife + 15)) strat.pitCompound = available;
        else strat.shouldPit = strat.repairWing;
      }
      if (strat.shouldPit) {
        d.pitRequested = true;
        d.pendingPitCompound = strat.pitCompound;
        sceneCtrl.requestPitStop(idx, strat.pitCompound, d.unservedPenaltySec, strat.repairWing);
        addEngineerLog(
          `${d.code} (${d.teamShort}) BOX -> ${strat.pitCompound}${strat.repairWing ? ' + WING' : ''}`,
          'info',
        );
      }
    }

    if (
      !d.dnf &&
      !sceneCtrl.isCarInGarage(idx) &&
      mult > 0 &&
      flag !== 'PRE_START' &&
      flag !== 'RED' &&
      flag !== 'RED_RETURN' &&
      flag !== 'CHEQUERED'
    ) {
      if (!hasCrossedLaunchSf[idx] && pT < SF_T && curT >= SF_T) {
        hasCrossedLaunchSf[idx] = true;
      }
      const pFrac = lapFracFromSf(pT);
      const cFrac = lapFracFromSf(curT);
      carLapElapsed[idx] += simDt;
      carSectorElapsed[idx] += simDt;
      if (pFrac < 1 / 3 && cFrac >= 1 / 3 && carCurSector[idx] === 0) {
        const over = ((cFrac - 1 / 3) / (cFrac - pFrac)) * simDt;
        recordSector(idx, 0, carSectorElapsed[idx] - over);
        carSectorElapsed[idx] = over;
        carCurSector[idx] = 1;
      } else if (pFrac < 2 / 3 && cFrac >= 2 / 3 && carCurSector[idx] === 1) {
        const over = ((cFrac - 2 / 3) / (cFrac - pFrac)) * simDt;
        recordSector(idx, 1, carSectorElapsed[idx] - over);
        carSectorElapsed[idx] = over;
        carCurSector[idx] = 2;
      }
      if (d.ersMode === 'HARVEST') d.ersSoc = Math.min(100, d.ersSoc + 0.55 * mult * 0.15);
      else if (d.ersMode === 'BALANCED')
        d.ersSoc = Math.max(0, Math.min(100, d.ersSoc + (inStraight ? -0.15 : 0.2) * mult * 0.15));
      else if (d.ersMode === 'ATTACK') d.ersSoc = Math.max(0, d.ersSoc - 0.45 * mult * 0.15);
      else if (d.ersMode === 'MOM') d.ersSoc = Math.max(0, d.ersSoc - 0.85 * mult * 0.15);

      const baseWearPerSec =
        d.tyre === 'SOFT' ? 0.049 : d.tyre === 'MEDIUM' ? 0.034 : d.tyre === 'HARD' ? 0.024 : d.tyre === 'INTER' ? 0.028 : 0.022;
      const paceWearMult = d.paceMode === 'PUSH' ? 1.38 : d.paceMode === 'STANDARD' ? 1.0 : 0.7;
      const kerbWearMult = d.tactics.avoidKerbs ? 0.88 : 1.0;
      // Per-second wear is calibrated to the Bahrain 97.5 s lap; rescale to the active circuit's
      // reference lap time (Austria 66.2 s -> x1.473) so tyre life stays consistent per lap.
      const smoothness = d.dbId ? getCareerState().driverProgression[d.dbId]?.smoothness : undefined;
      const surface = getCircuitSurface(activeCircuit.climateKey);
      const circuitWearScale = wearReferenceScale(activeCircuit.refLapSec, activeCircuit.lengthM, wkMeta.id === 'SPRINT')
        * surface.abrasionMult * (1 + (80 - (smoothness ?? 80)) * .002);
      d.tyreLife = Math.max(
        5,
        d.tyreLife - baseWearPerSec * circuitWearScale * paceWearMult * kerbWearMult * phys.wearMultiplier * simDt,
      );
      d.tyreTemp = phys.carcassTemp;

      // Auto-clear Driver Swap order once trailing teammate has cleanly overtaken
      if (d.tactics.swapYieldTo !== undefined) {
        const targetMate = drivers[d.tactics.swapYieldTo];
        if (!targetMate || targetMate.dnf || targetMate.position < d.position) {
          d.tactics.swapYieldTo = undefined;
        }
      }

      // Live Driver Emotion Drift & Spontaneous Event-Driven Team Radio (strictly throttled, never spammy)
      if (isRace) {
        if (flag === 'GREEN' && d.position > 1 && phys.dirtyAirLossPct > 8) dirtyAirStreakSec[idx] += simDt;
        else dirtyAirStreakSec[idx] = Math.max(0, dirtyAirStreakSec[idx] - simDt * 1.5);

        const onWetTyre = d.tyre === 'INTER' || d.tyre === 'WET';
        if (onWetTyre && wx.waterDepthMm <= 0.15 && !d.inPit) {
          wrongDryTyreStreakSec[idx] += simDt;
        } else {
          wrongDryTyreStreakSec[idx] = 0;
        }

        if (d.isPlayer && !d.pitRequested && !d.inPit) {
          const onSlicks = d.tyre === 'SOFT' || d.tyre === 'MEDIUM' || d.tyre === 'HARD';
          const wet = onSlicks && wx.waterDepthMm >= 0.75;
          const heavyWet = d.tyre === 'INTER' && wx.waterDepthMm >= 2.2;
          const rainImminent = wx.lapsToRain !== null && wx.lapsToRain <= 1;
          const dryOnWet = onWetTyre && wx.waterDepthMm <= 0.15 && wrongDryTyreStreakSec[idx] >= 8 && !rainImminent;
          const wing = d.damage.frontWing < 64;
          const worn = d.tyreLife < 26 || phys.blistering > 38;
          if (!wet) radioIssues.delete(d.id + ':WRONG_TYRE_WET');
          if (!heavyWet) radioIssues.delete(d.id + ':WRONG_TYRE_HEAVY_WET');
          if (!dryOnWet) radioIssues.delete(d.id + ':WRONG_TYRE_DRY');
          if (!wing) radioIssues.delete(d.id + ':WING_DAMAGE');
          if (!worn) radioIssues.delete(d.id + ':TYRE_CLIFF');
          let nextIssue: RadioSpontaneousKind | null = null;
          if (wet && !radioIssues.has(d.id + ':WRONG_TYRE_WET')) nextIssue = 'WRONG_TYRE_WET';
          else if (heavyWet && !radioIssues.has(d.id + ':WRONG_TYRE_HEAVY_WET')) nextIssue = 'WRONG_TYRE_HEAVY_WET';
          else if (dryOnWet && !radioIssues.has(d.id + ':WRONG_TYRE_DRY')) nextIssue = 'WRONG_TYRE_DRY';
          else if (wing && !radioIssues.has(d.id + ':WING_DAMAGE')) nextIssue = 'WING_DAMAGE';
          else if (worn && !radioIssues.has(d.id + ':TYRE_CLIFF')) nextIssue = 'TYRE_CLIFF';
          if (nextIssue) {
            const key = d.id + ':' + nextIssue;
            const calloutCmpd = activeCallout && activeCallout.carIdx === d.id ? activeCallout.call.compound : undefined;
            const nextStop = d.id < 2 ? getLiveNextStop(d.id as 0 | 1) : null;
            const candidateCmpd = calloutCmpd ?? nextStop?.compound;
            const matchingCmpd =
              nextIssue === 'WRONG_TYRE_DRY'
                ? candidateCmpd === 'SOFT' || candidateCmpd === 'MEDIUM' || candidateCmpd === 'HARD'
                  ? candidateCmpd
                  : undefined
                : candidateCmpd;
            const ex = teamRadio.maybeEmitSpontaneous(
              d,
              nextIssue,
              undefined,
              buildRadioContext(d, flag, wx, true, { pitRecommendedCompound: matchingCmpd }),
            );
            if (ex) {
              radioIssues.add(key);
              displayRadioExchange(
                ex,
                key,
                () =>
                  radioIssues.has(key) &&
                  !d.inPit &&
                  !d.pitRequested &&
                  !d.dnf &&
                  rules.getFlag() !== 'RED' &&
                  rules.getFlag() !== 'RED_RETURN' &&
                  rules.getFlag() !== 'CHEQUERED',
              );
            }
          } else if (flag === 'GREEN' && d.position > 1 && dirtyAirStreakSec[idx] > 24 && !wet && !heavyWet && !dryOnWet && !wing && !worn) {
            const dirtyEx = teamRadio.maybeEmitSpontaneous(
              d,
              'STUCK_DIRTY_AIR',
              undefined,
              buildRadioContext(d, flag, wx, true),
            );
            if (dirtyEx) {
              dirtyAirStreakSec[idx] = 0;
              displayRadioExchange(
                dirtyEx,
                d.id + ':dirty',
                () => !d.inPit && !d.pitRequested && !d.dnf && rules.getFlag() === 'GREEN',
              );
            }
          }
        } else if (!d.isPlayer && !d.inPit && flag === 'GREEN' && dirtyAirStreakSec[idx] > 24) {
          dirtyAirStreakSec[idx] = 0;
          adjustDriverEmotion(d, -2);
        }
        // Gradual emotional recovery in clean air, mild frustration if tyres are ignored below 22%
        if (d.tyreLife < 22 && !d.pitRequested) adjustDriverEmotion(d, -0.08 * simDt);
        else if (phys.dirtyAirLossPct < 3 && d.emotion.stability < 74) adjustDriverEmotion(d, 0.04 * simDt);
      }
    }

    radioRainWarned = shouldRearmRainWarning(radioRainWarned, wx.waterDepthMm, wx.lapsToRain);
    if (
      isRace &&
      !radioRainWarned &&
      wx.lapsToRain !== null &&
      wx.lapsToRain <= 2 &&
      wx.waterDepthMm < 0.4 &&
      flag !== 'PRE_START' &&
      flag !== 'RED' &&
      flag !== 'RED_RETURN' &&
      flag !== 'CHEQUERED'
    ) {
      const viewed = drivers[viewedCarIdx === 1 ? 1 : 0];
      const targetDrv = viewed && !viewed.dnf ? viewed : drivers.find((x) => x.isPlayer && !x.dnf);
      if (targetDrv) {
        const rainEx = teamRadio.maybeEmitSpontaneous(
          targetDrv,
          'RAIN_INCOMING',
          {
            lapsToRain: wx.lapsToRain,
            circuit: getActiveCircuitShortName(),
          },
          buildRadioContext(targetDrv, flag, wx, true),
        );
        if (rainEx) {
          radioRainWarned = true;
          displayRadioExchange(
            rainEx,
            'race:rain_incoming',
            () =>
              !targetDrv.dnf &&
              rules.getFlag() !== 'CHEQUERED' &&
              weather.getSnapshot(Math.max(1, ...carLaps)).waterDepthMm < 1.2,
          );
        }
      }
    }

    // Art. B7.1.1-B7.1.2: Active Aero (OFF / PARTIAL front-only in Low Grip / FULL)
    const wantStraightAero = d.aeroMode === 'X' || (d.aeroMode === 'AUTO' && inStraight);
    const frontAero = allowedAero !== 'OFF' && wantStraightAero ? 1 : 0;
    const rearAero = allowedAero === 'FULL' && wantStraightAero ? 1 : 0;

    // Balanced rate-independent performance model evaluated live at every sub-step in raceScene
    const carParkedOrOut = d.dnf || (!isRace && (weekend.isEliminated(idx) || sceneCtrl.isCarInGarage(idx)));
    let speedScale = 0;
    let straightBoostKmh = 0;
    let slipstreamKmh = 0;
    let speed = 0;
    if (!carParkedOrOut) {
    const progress = d.dbId ? getCareerState().driverProgression[d.dbId] : undefined;
    const skill = progress ? progress.pace / 100 : d.personality.skill;
    const wetBonus = isWetNow ? ((progress?.wetSkill ?? 80) - 80) * .0004 : 0;
    const skillFactor = 1 + (skill - 0.85) * 0.046 + wetBonus;
      const paceFactor = d.paceMode === 'PUSH' ? 1.014 : d.paceMode === 'CONSERVE' ? 0.986 : 1.0;
      const kerbPace = d.tactics.avoidKerbs ? 0.994 : 1.0;
      const rdBonus = d.isPlayer ? (gameMenu?.getRdPaceBonusFactor(idx) ?? 1) : 1;
      speedScale =
        skillFactor * paceFactor * kerbPace * rdBonus * carForm[idx] * weekend.getSetupPaceBonusFactor(idx) * phys.speedMultiplier;

      if (frontAero && rearAero) straightBoostKmh += 7.5 * phys.speedMultiplier;
      else if (frontAero) straightBoostKmh += 3.5 * phys.speedMultiplier;

      const momActive = d.ersMode === 'MOM' && overtakeEnabled && d.overtakeEligible && d.ersSoc > 2;
      if (momActive) straightBoostKmh += Math.min(11, boostBonusKmh) * phys.speedMultiplier;
      else if ((d.ersMode === 'ATTACK' || d.ersMode === 'MOM') && d.ersSoc > 2) {
        straightBoostKmh += 4.0 * phys.speedMultiplier;
      }

      slipstreamKmh = phys.slipstreamKmh;
      speed = Math.min(
        342,
        sceneCtrl.getTrackBaseSpeedKmh(idx) * speedScale +
          (inStraight ? straightBoostKmh : 0) +
          slipstreamKmh,
      );
    }

    simInputs.push({
      teamShort: d.teamShort,
      speedKmh: speed,
      speedScale,
      straightBoostKmh,
      slipstreamKmh,
      aeroOpenTarget: frontAero,
      aeroRearTarget: rearAero,
      tyre: d.tyre,
      tyreLife: d.tyreLife,
      harvesting: d.ersMode === 'HARVEST',
      dnf: d.dnf,
      damage: d.damage,
      livery: d.livery,
      personality: d.personality,
      tactics: d.tactics,
      ego: d.character.ego,
      emotionStability: d.emotion.stability,
      isPlayer: d.isPlayer,
    });
  }

  // Update live standings order (Timed Session uses Best Lap; Race uses lap + track progress)
  if (!isRace) {
    const ranked = drivers
      .map((d, idx) => {
        const best = weekend.getBestLap(idx);
        const elim = weekend.isEliminated(idx);
        const lockedPos = weekend.getLockedPos(idx);
        const score = elim
          ? -100000 - (lockedPos || 99)
          : Number.isFinite(best) && best > 0
            ? -best
            : -5000 - idx;
        return { d, best, elim, score };
      })
      .sort((a, b) => b.score - a.score);
    const activeLeader = ranked.find((r) => !r.elim) ?? ranked[0];
    sceneCtrl.setLeaderCar(activeLeader.d.id);
    sceneCtrl.setStandingsOrder(ranked.map((r) => r.d.id));
    const p1Best = activeLeader.best;
    ranked.forEach((item, rankIdx) => {
      item.d.position = rankIdx + 1;
      item.d.gapSeconds =
        rankIdx === 0 || !Number.isFinite(item.best) || !Number.isFinite(p1Best)
          ? 0
          : Math.max(0.001, item.best - p1Best);
    });
  } else if (flag !== 'CHEQUERED') {
    const ranked = drivers
      .map((d, idx) => {
        const sfFrac = lapFracFromSf(sceneCtrl.getCarTrackT(idx));
        const baseLap = !hasCrossedLaunchSf[idx] ? carLaps[idx] - 1 : carLaps[idx];
        const prog = baseLap + sfFrac;
        return {
          d,
          progress: d.dnf ? -1000 + prog : prog,
        };
      })
      .sort((a, b) => b.progress - a.progress);

    const raceLeader = ranked.find((r) => !r.d.dnf) ?? ranked[0];
    sceneCtrl.setLeaderCar(raceLeader.d.id);
    sceneCtrl.setStandingsOrder(ranked.map((r) => r.d.id));
    const leaderProg = raceLeader.progress;
    ranked.forEach((item, rankIdx) => {
      const nextPos = rankIdx + 1;
      const idx = item.d.id;
      if (flag === 'GREEN' && !item.d.dnf && carLapElapsed[idx] > 8 && nextPos !== prevPositions[idx]) {
        const gained = nextPos < prevPositions[idx];
        if (item.d.isPlayer) {
          addEngineerLog(
            `${item.d.code} ${gained ? 'GAINED' : 'LOST'} P${nextPos} (${
              gained ? `▲${prevPositions[idx] - nextPos}` : `▼${nextPos - prevPositions[idx]}`
            })`,
            gained ? 'info' : 'warn',
          );
          if (gained) {
            adjustDriverEmotion(item.d, 5);
            if (carLaps[idx] >= 2 && carLapElapsed[idx] > 14) {
              displayRadioExchange(
                teamRadio.maybeEmitSpontaneous(
                  item.d,
                  'OVERTAKE_DONE',
                  { pos: nextPos },
                  buildRadioContext(item.d, flag, wx, true),
                ),
                item.d.id + ':overtake',
                () => !item.d.dnf && !item.d.inPit && rules.getFlag() === 'GREEN',
              );
            }
          } else {
            adjustDriverEmotion(item.d, -4);
          }
        } else if (!item.d.inPit) {
          adjustDriverEmotion(item.d, gained ? 3 : -2);
        }
        prevPositions[idx] = nextPos;
      }
      item.d.position = nextPos;
      item.d.gapSeconds = item.d.dnf ? 999 : Math.max(0, (leaderProg - item.progress) * activeCircuit.refLapSec);
    });
    for (let i = 0; i < liveConfidence.length; i++) {
      liveConfidence[i]?.tick(simDt, drivers[i], drivers, carLaps[i], flag === 'GREEN',
        physics.getCar(i).dirtyAirLossPct, sceneCtrl.getAIStatus(i).offTrack);
    }
  }

  sceneCtrl.setCarStates(simInputs);
  if (mult > 0) pushTraceSample(viewedCarIdx);
  syncUI();
}, 100);

// Restore the persisted career round (localStorage) before booting the first session,
// so the weekend format (Standard vs Sprint) and HUD day labels match the Hub calendar.
const savedRound = gameMenu.getCurrentRound();
if (savedRound !== activeRoundNumber) {
  activeRoundNumber = savedRound;
  weekend = createWeekendController(
    drivers.length,
    getRound(activeRoundNumber).isSprint,
    CIRCUITS[getCircuitIdForRound(activeRoundNumber)].refLapSec,
    computeSprintLaps(getCircuitForRound(activeRoundNumber).lengthM, ACTIVE_REGULATIONS),
  );
}
tyreAllocation = loadSlotTyreAllocation(
  activeRoundNumber,
  getRound(activeRoundNumber).isSprint,
  drivers.length,
);
// Sync the restored round's 1:1 3D circuit (Bahrain R4 / Red Bull Ring Austria R10), race laps & climate.
syncCircuitRuntime();
syncSponsorsAndCrewFromCareer();

function activateSaveSlot(slotId: SaveSlotId, options: { wasEmpty: boolean; closeGate?: boolean }) {
  const targetMeta = listSaveSlots().find((s) => s.slotId === slotId);
  const targetIsCustom = Boolean(targetMeta?.occupied && targetMeta.isCustomTeam);
  const targetTeamId = targetMeta?.occupied ? targetMeta.teamId : null;
  setActiveSaveSlotId(slotId);

  const needsGridReload =
    targetIsCustom !== customGridActive ||
    (customGridActive && targetIsCustom && targetTeamId !== bootCustomTeamShort);

  if (needsGridReload) {
    try {
      // Hapus slot dari Start Gate: setelah reload tetap di Start Gate.
      if (options.closeGate || !startGateCtrl.isOpen()) sessionStorage.setItem('f1m.skipStartGateOnce', '1');
      if (options.wasEmpty) sessionStorage.setItem('f1m.openNewCareerOnce', '1');
    } catch {
      /* ignore */
    }
    window.location.reload();
    return;
  }

  reloadCareerStateFromActiveSlot({ persistIfEmpty: !options.wasEmpty });
  gameMenu?.reloadFromActiveSlot({ openNewCareer: options.wasEmpty });
  if (options.closeGate) startGateCtrl.close();
  startGateCtrl.refresh();
}

function handleSaveSlotMutated(
  slotId: SaveSlotId,
  action: 'duplicate' | 'delete' | 'import',
  meta?: { deletedActive?: boolean; nextActiveSlotId?: SaveSlotId },
) {
  const activeId = getActiveSaveSlotId();
  if (action === 'delete' && meta?.deletedActive) {
    const nextSlot = meta.nextActiveSlotId ?? activeId;
    const nextMeta = listSaveSlots().find((s) => s.slotId === nextSlot);
    activateSaveSlot(nextSlot, { wasEmpty: !nextMeta?.occupied, closeGate: false });
    return;
  }
  if (action === 'import' && slotId === activeId) {
    activateSaveSlot(slotId, { wasEmpty: false, closeGate: false });
    return;
  }
  startGateCtrl.refresh();
}

startGateCtrl.setSlotHandlers({
  onEnter: () => {
    // Slot kosong: pilih tim dulu di wizard, jangan diam-diam jadi MER.
    if (!getActiveSaveSlotMeta().occupied) gameMenu?.openNewCareerWizard();
    if (gameMenu?.isVisible()) gameMenu.render();
    startGateCtrl.refresh();
  },
  onPlaySlot: (slotId, options) => {
    activateSaveSlot(slotId, { wasEmpty: options.wasEmpty, closeGate: true });
  },
  onSlotMutated: (slotId, action, meta) => {
    handleSaveSlotMutated(slotId, action, meta);
  },
});

startWeekendSession('FP1');
gameMenu.show('home');
sceneCtrl.setRenderPaused(true);
try {
  if (sessionStorage.getItem('f1m.openNewCareerOnce') === '1') {
    sessionStorage.removeItem('f1m.openNewCareerOnce');
    gameMenu.openNewCareerWizard();
  }
} catch {
  /* ignore */
}
if (!startGateCtrl.isOpen() && !gameMenu.isNewCareerWizardOpen()) claimCareerSlot();
installPressFeedback();
showLoading('Menyiapkan paddock…');
