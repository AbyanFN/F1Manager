// @ts-ignore Shared JavaScript UI adapter uses the existing bound project controls.
import { development, diagram } from '../../career-preview/development.js';
import '../../career-preview/development.css';
import { getLocalProfileName } from './startGate';
import { contractTerms } from '../sim/negotiationEngine';
import { ACTIVE_REGULATIONS } from '../config/regulations';
import { fuelLaps, getPracticeCar, programs } from '../sim/carSetupAndPractice';
import { nameOverrideKey, resolveDisplayName } from '../config/namingMode';
import {
  CALENDAR_2026,
  CALENDAR_ROUND_COUNT,
  buildWeekendSchedule,
  getParcFermeBadge,
  getRaceStartTime,
  getRound,
  getSessionSetupState,
} from '../config/calendar2026';
import {
  compareFiaCountback,
  deductDriverPointsInBook,
  getDriverAllTimeStats,
  getDriverTeammateH2H,
  getWdcDriverIds,
  normalizeChampionshipBook,
  recordGpToChampionshipBook,
  recordSprintToChampionshipBook,
  type DriverSeasonRecord,
} from '../sim/driverHistory';
import type { DriverState, WeekendSessionId } from '../types';
import {
  DRIVERS_DATABASE,
  getDriverDbByCode,
  getDriverDbById,
  type DriverDbEntry,
  type DriverTier,
} from '../data/driversDatabase';
import {
  CAR_ENGINEERS_DATABASE,
  getCarEngineerById,
  getRaceEngineerById,
  POWERTRAIN_HEADS_DATABASE,
  RACE_ENGINEERS_DATABASE,
  type CarEngineerDbEntry,
  type CarEngineerRole,
  type PowertrainHeadDbEntry,
  type RaceEngineerDbEntry,
} from '../data/engineersDatabase';
import { getSponsorById, getSponsorsByTier, type SponsorDbEntry } from '../data/sponsorsDatabase';
import { getMarketability, personalBacking, sponsorTerms, titleBoost } from '../sim/commercialEngine';
import {
  TEAMS_DATABASE,
  getTeamById,
  teamDisplayName,
  teamShortDisplayName,
  type TeamDbEntry,
  type TeamLiveryColors,
  type TeamShort,
} from '../data/teamsDatabase';
import {
  adjustBoardConfidence,
  boardObjective,
  takeEmergencyFunding,
  adjustTeamReputation,
  advanceCareerRound,
  concordePrizeUsd,
  recordCareerGP,
  getBoardConfidenceLabel,
  getCareerState,
  getCostCapStatus,
  getActiveCostCapLimitM,
  getActiveRegulationModifiers,
  castRegulationVote,
  ensureRegulationVoting,
  REGULATION_PROPOSAL_LABELS,
  REGULATION_VOTE_MAIL_PREFIX,
  getDaysUntilRace,
  getDriverProgress,
  getCarWeightKg,
  getCarWeightPenaltySecPerLap,
  normalizeWeightProgram,
  normalizeGreyAreaProgram,
  ensurePitCrewTrainingState,
  getPitCrewFatiguePct,
  getPitCrewTrainingSpeedBonusSec,
  PIT_CREW_DRILL_IDS,
  PIT_CREW_DRILL_META,
  PIT_CREW_FATIGUE_SLOW_THRESHOLD,
  PIT_CREW_TEMPLATE_IDS,
  PIT_CREW_TEMPLATE_META,
  CAR_WEIGHT_BUILD_META,
  CAR_WEIGHT_MIN_KG,
  BARE_CARBON_CUT_KG,
  getPlayerTeam,
  getTeamFacilityLevel,
  getTrcCostCapSavingM,
  getTrcExtraRdSlots,
  getTrcSuspensionCapRating,
  getTrcSupplierTeam,
  parseIsoDate,
  recordExpenditure,
  requestTrcModeChange,
  resetCareerState,
  resetCareerStateForCustomTeam,
  saveCareerState,
  validateCustomTeamInput,
  CUSTOM_TEAM_PRESETS,
  CUSTOM_TEAM_PRESET_IDS,
  FACILITY_IDS,
  FACILITY_META,
  PART_TYPES,
  PART_TYPE_META,
  PU_COMPONENT_LABELS,
  PU_COMPONENT_TYPES,
  PU_EXTRA_COST_M,
  RD_FOCUS_SUB_ATTRIBUTES,
  TRC_CUSTOMER_COST_CAP_SAVING_M,
  TRC_CUSTOMER_EXTRA_RD_SLOTS,
  TRC_MODE_LABELS,
  type CareerStateV2,
  type CustomTeamInput,
  type CustomTeamPresetId,
  type FacilityId,
  type MfgSpeed,
  type OfferRole,
  type PartType,
  type PuComponentType,
  type RdFocusMode,
  type RdIntensity,
  type RdMode,
  type TrcChoice,
  type TrcSupplyMode,
  type CarWeightBuildChoice,
  type GreyAreaMode,
  type GreyAreaTier,
  type DriverTargetTier,
  type PitCrewDrillId,
  type PitCrewTemplateId,
  type PitCrewTrainingMode,
} from '../sim/careerState';
import {
  applyPowertrainThermalWearCredit,
  getBestRivalPuPowerPct,
  getPowertrainCustomerCapacity,
  getPowertrainCustomerOffers,
  getPowertrainDynoHoursBudget,
  getPowertrainDynoHoursRemaining,
  getPowertrainFacilityLevel,
  getPowertrainFuelBurnMult,
  getPowertrainHead,
  getPowertrainHeadEfficiency,
  getPowertrainPackagingPenaltyPct,
  getPowertrainPowerPct,
  getPowertrainSupplyFeeM,
  getPowertrainThermalWearMult,
  hirePowertrainHead,
  openOrUpgradePowertrainCentre,
  POWERTRAIN_FACILITY_MAX_LVL,
  POWERTRAIN_MODE_LABELS,
  POWERTRAIN_OPEN_COST_USD,
  POWERTRAIN_UPGRADE_COST_USD,
  PU_PACKAGING_PENALTY_PCT,
  PU_RD_AXES,
  PU_RD_AXIS_LABELS,
  PU_SUPPLIER_IDS,
  PU_SUPPLIERS,
  releasePowertrainHead,
  releasePuCustomerTeam,
  requestPowertrainModeChange,
  requestPuLeaseContract,
  runPowertrainDynoSession,
  signPuCustomerTeam,
  snapshotPuPoolWear,
  powertrainHeadHireCostUsd,
  type PuRdAxis,
  type PowertrainMode,
} from '../sim/powertrainProgram';
import { developDriver, syncDevelopment, trainingRoster } from '../sim/driverDevelopment';
import {
  DRIVER_TARGET_TIERS,
  DRIVER_TARGET_TIER_META,
  acceptBoardOffer,
  declineBoardOffer,
  ensurePressureState,
  evaluateBoardPressureAfterGP,
  evaluatePreRaceTargetsOnResult,
  getPreRaceTargetPick,
  getPreRaceTargetPosition,
  getQualifyingTargetPosition,
  processSeasonRolloverBoardOffers,
  setPreRaceTarget,
} from '../sim/pressureAndTargets';
import { continueDays, isSummerShutdown } from '../sim/careerClock';
import {
  RD_PART_DURATION_RANGE,
  CORRELATION_FIX_COST_USD,
  CORRELATION_FIX_DAYS,
  applyBareCarbonStrip,
  applyDueCorrelationFixes,
  applyPostRaceCarDamage,
  applySessionPuWear,
  buyExtraPuComponent,
  computeAutoRdFocus,
  computeCarProfile,
  ensurePreWeekendBriefing,
  fitPartToCar,
  getCarPuWearPct,
  getCircuitTechnicalProfile,
  getFittedUnits,
  getGarageSpares,
  getLeadEngineerRecommendation,
  getLowSpareAlerts,
  getMaxEngineersPerProject,
  getMaxRdSlots,
  getMaxSpareStockPerPart,
  getMfgDiscountPct,
  getPitCrewBaseSec,
  getProductionQueueUsage,
  getQueuedUnits,
  getRdFocusShares,
  getRdPoolUsage,
  getRdSpeedBonusPct,
  getSpareStockHeadroom,
  getTrcSuspensionDiscountPct,
  getTrcSuspensionHeadroom,
  getWeeklyBriefing,
  orderManufacture,
  previewRdProject,
  recordPostRaceDriverFeedback,
  resetPendingGridPenalty,
  revealCorrelationAtFp1,
  rollbackMismatchedSpec,
  setCarWeightBuildChoice,
  startCorrelationFix,
  startRdProject,
  swapPuComponent,
  type DriverRdFeedbackInput,
  type PostRaceDamageInput,
  computeGridCarComparison,
} from '../sim/carDevelopment';
import {
  GREY_AREA_MODE_LABELS,
  GREY_AREA_PROTEST_FEE_USD,
  GREY_AREA_RUMOR_MAIL_PREFIX,
  GREY_AREA_TIER_META,
  GREY_AREA_WITHDRAW_HEAT_THRESHOLD,
  ensureGreyAreaState,
  getGreyAreaProposals,
  getSuspiciousRivals,
  processGreyAreaRaceEnd,
  protestSuspiciousRival,
  setGreyAreaMode,
  startGreyAreaInnovation,
  withdrawGreyAreaInnovation,
} from '../sim/greyAreaInnovation';
import {
  PRE_SEASON_PROGRAMS,
  loadPreSeasonTestingState,
  preSeasonTestDay,
  preSeasonTestingSummary,
  setPreSeasonTestingEnabled,
  type FastSimMode,
  type PreSeasonProgram,
} from '../sim/fastSessionSim';
import {
  evaluateWeekendSponsors,
  getAvailableSponsorOffers,
  resolveObligation,
  signSponsorDeal,
} from '../sim/sponsorship';
import {
  canJoinAcademy,
  academyLoanOffer,
  academySlotsUsed,
  loanAcademyDriver,
  canSignMainSeat,
  canSignReserve,
  createDriverNegotiation,
  getDisplayedCarEngineer,
  getDisplayedDriverInfo,
  getDisplayedRaceEngineer,
  getMaxAcademySlots,
  getScoutDurationDays,
  isCarEngineerScouted,
  isDriverScouted,
  isRaceEngineerScouted,
  promoteFromAcademy,
  resolveDriverNegotiation,
  setFp1RookieDuty,
  startScoutDriver,
  startScoutEngineer,
} from '../sim/recruitment';
import {
  getDriverEngineerAffinity,
  hireCarEngineer,
  hireRaceEngineer,
  increaseRaceEngineerAffinity,
  resolveStaffBid,
} from '../sim/staffMarket';

export type HubTab =
  | 'home'
  | 'inbox'
  | 'calendar'
  | 'circuits'
  | 'cars'
  | 'drivers'
  | 'staff'
  | 'facilities'
  | 'board'
  | 'finances'
  | 'standings';

type CarsSub = 'DEV' | 'WAREHOUSE' | 'PU' | 'POWERTRAIN';
type DriversSub = 'MY_TEAM' | 'ACADEMY' | 'SCOUTING' | 'TRAINING';
type StaffSub = 'LEADS' | 'RACE_ENG' | 'MARKET' | 'TRAINING';
type FinSub = 'LEDGER' | 'SPONSORS';

interface TeamMeta {
  short: string;
  name: string;
  color: string;
  powerUnit: string;
  rating: number;
}

/** 11 tim F1 2026 diambil dari `TEAMS_DATABASE` (TASK-02) — nama mode-aware di-resolve saat render. */
const TEAMS_META: TeamMeta[] = TEAMS_DATABASE.map((t) => ({
  short: t.short,
  name: t.name,
  color: t.color,
  powerUnit: t.powerUnit,
  rating: t.rating,
}));

const CALENDAR_ROUNDS = CALENDAR_2026;

export interface GameMenuOptions {
  getDrivers: () => DriverState[];
  getMinimapPoints: () => { x: number; z: number }[];
  getWeekendSummary: () => {
    sessionId: string;
    sessionTitle: string;
    hasSprint: boolean;
    verSetupPct: number;
    norSetupPct: number;
  };
  onStartOrResumeRace: () => void;
  onReturnToSession: () => void;
  getSessionStatus: () => string;
  onJumpToSession: (sessionId: WeekendSessionId) => void;
  onOpenCarLivery: () => void;
  onRoundChanged?: (round: number) => void;
  onOpenSetupTuner?: () => void;
  /** Called whenever off-track state changes in a way that must sync to main.ts (roster, sponsors, crew, pit crew, radio). */
  onSyncCareer?: () => void;
  /** TASK-10: HTML panel alokasi ban FIA & pilihan Fresh/Scrubbed untuk kartu Home. */
  getTyreAllocationHtml?: () => string;
  /** TASK-10: aksi klik panel ban (select / toggle-return / confirm-return / auto-return). */
  onTyreAllocationAction?: (action: string, carIdx: number, setId: string) => void;
  /** TASK-24: `⚡ Simulate` headless fisika — SESSION (FP/Q aktif), QUALI_FULL, RACE, REMAINDER. */
  onFastSimulate?: (mode: FastSimMode) => string;
  /** TASK-24: jalankan satu hari Pre-Season Testing Bahrain dengan program pilihan. */
  onPreSeasonTestDay?: (program: PreSeasonProgram) => string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function fmtDate(iso: string): string {
  const d = parseIsoDate(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}, ${d.getUTCFullYear()}`;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ===== TASK-05: draft identitas tim existing (warna asli disimpan agar edit bisa dibatalkan) =====
const TEAM_LIVERY_BASE = Object.fromEntries(
  TEAMS_DATABASE.map((t) => [
    t.short,
    { primary: t.livery.primary, secondary: t.livery.secondary, accent: t.livery.accent },
  ]),
) as Record<TeamShort, TeamLiveryColors>;
const NC_PALETTE = ['#ff642c', '#ee203d', '#ffd128', '#00bb89', '#2288ff', '#a453ff', '#ecf2ff'];
const TEAM_LIVERY_OVERRIDE_PREFIX = 'team_livery:';

function baseLiveryFor(team: TeamDbEntry): TeamLiveryColors {
  const base = TEAM_LIVERY_BASE[team.short];
  return base
    ? { primary: base.primary, secondary: base.secondary, accent: base.accent }
    : { primary: team.livery.primary, secondary: team.livery.secondary, accent: team.livery.accent };
}

/** Warna hasil edit mengikuti preview: cat utama solid + aksen terang. */
function editPaintLivery(color: string): TeamLiveryColors {
  return { primary: color, secondary: color, accent: '#fbfbff' };
}

type NewCareerWizardStep = 'mode' | 'MODE_A' | 'EDIT_TEAM' | 'PROFILE' | 'MODE_B';

interface NewCareerTeamEditDraft {
  name: string;
  color: string;
  edited: boolean;
}

interface NewCareerProfileDraft {
  source: 'MODE_A' | 'MODE_B';
  teamShort: TeamShort;
  sourceTeamName: string;
  teamName: string;
  shortName: string;
  base: string;
  rating: number;
  powerUnit: string;
  color: string;
  livery: TeamLiveryColors;
  edited: boolean;
  principalName: string;
  country?: string;
  avatar?: number;
  reviewed?: boolean;
}

export function createGameMenu(opts: GameMenuOptions) {
  const mobileHub = window.matchMedia('(max-width: 920px), (pointer: coarse) and (max-width: 1100px)');
  const previewMobile = document.documentElement.classList.contains('mobile-preview');
  let homePanel = 0;
  let weekendPage = 0;
  let visible = true;
  let activeTab: HubTab = 'home';
  let standingsSub: 'TEAMS' | 'DRIVERS' = 'TEAMS';
  let helpModalOpen = false;
  let newCareerModalOpen = false;
  let selectedDriverProfileId: string | null = null;
  let driverProfileStatsTab: 'ALL_TIME' | 'SEASON' = 'ALL_TIME';
  let wizardTesting = false;
  // ===== TASK-03: New Career Wizard Mode B (Create 12th Team) =====
  let newCareerWizardMode: 'MODE_A' | 'MODE_B' = 'MODE_A';
  // TASK-04: langkah awal wizard (pilihan jalur visual) + draft tim terpisah dari save aktif.
  let newCareerWizardStep: NewCareerWizardStep = 'mode';
  let newCareerTeamDraft: TeamShort | null = null;
  // TASK-05: draft edit identitas/warna tim existing + draft profil yang diteruskan ke langkah profil.
  let newCareerTeamEditDraft: NewCareerTeamEditDraft = { name: '', color: '', edited: false };
  let newCareerProfileDraft: NewCareerProfileDraft | null = null;
  let newCareerPreset: CustomTeamPresetId = 'UNDERDOG';
  let newCareerError = '';
  // ===== TASK-04: pilihan paket Customer TRC vs Full Works di wizard =====
  let newCareerTrcChoice: 'DEFAULT' | TrcSupplyMode = 'DEFAULT';
  let newCareerTrcSupplier: string | null = null;
  // ===== TASK-05: draft alokasi jam dyno & durasi kontrak sewa PU di tab Cars → Powertrain =====
  let ptDraft: { icePower: number; mgukHybrid: number; thermalDurability: number; fuelEfficiency: number; leaseSeasons: number } = {
    icePower: 10,
    mgukHybrid: 10,
    thermalDurability: 10,
    fuelEfficiency: 10,
    leaseSeasons: 2,
  };
  const newCareerCustomDraft: CustomTeamInput = {
    name: '',
    short: '',
    parodyName: '',
    primary: '#00d2ff',
    secondary: '#161c28',
    accent: '#e10600',
  };
  let showGuideTips = true;
  let carsSub: CarsSub = 'DEV';
  let driversSub: DriversSub = 'MY_TEAM';
  let staffSub: StaffSub = 'LEADS';
  let finSub: FinSub = 'LEDGER';
  let selectedMailId: string | null = null;
  let lastContinueLog: string[] = [];
  let lastContinueReason = '';
  let otNotice = '';
  // ===== TASK-24: laporan ⚡ Simulate terakhir + program Pre-Season Testing terpilih =====
  let fastSimReport = '';
  let preSeasonProgram: PreSeasonProgram = 'LONG_RUN_TYRE';
  let rdDraft: {
    part: PartType;
    mode: RdMode;
    wt: number;
    cfd: number;
    eng: number;
    intensity: RdIntensity;
    focusMode: RdFocusMode;
    focus: Record<string, number>;
  } = {
    part: 'FRONT_WING',
    mode: 'DESIGN',
    wt: 20,
    cfd: 200,
    eng: 2,
    intensity: 'NORMAL',
    focusMode: 'MANUAL',
    focus: {},
  };
  // ===== Phase 4 closure state (scouting filter, contract negotiation draft, staff market toggle) =====
  let scoutTierFilter: DriverTier | 'ALL' = 'ALL';
  let negTargetId: string | null = null;
  let staffMarketKind: 'CAR_ENGINEER' | 'RACE_ENGINEER' = 'CAR_ENGINEER';
  let exitClause = false;
  let negDraft: {
    role: 'MAIN' | 'RESERVE' | 'ACADEMY';
    seat: 1 | 2;
    salaryM: number;
    years: number;
    signingBonusM: number;
    offerRole: OfferRole;
  } = { role: 'MAIN', seat: 1, salaryM: 5, years: 2, signingBonusM: 1, offerRole: 'EQUAL' };

  function resetNegDraftForDriver(driverId: string | null) {
    if (!driverId) return;
    const entry = getDriverDbById(driverId);
    if (!entry) return;
    exitClause = false;
    const expected = contractTerms(state, entry, 'MAIN', 'EQUAL', 1).salaryM;
    negDraft = {
      role: 'MAIN',
      seat: 1,
      salaryM: Number.isFinite(expected) && expected > 0 ? expected : Math.max(0.2, entry.salaryM),
      years: 2,
      signingBonusM: Number((Math.max(0.2, entry.salaryM * 0.4)).toFixed(1)),
      offerRole: 'EQUAL',
    };
  }

  function submitDriverOffer(driverId: string, overrideRole?: 'MAIN' | 'RESERVE' | 'ACADEMY') {
    const role = overrideRole ?? negDraft.role;
    const entry = getDriverDbById(driverId);
    if (!entry) return;
    let salaryM = negDraft.salaryM;
    let signingBonusM = negDraft.signingBonusM;
    let years = negDraft.years;
    if (overrideRole === 'MAIN') {
      const expected = contractTerms(state, entry, 'MAIN', negDraft.offerRole, negDraft.seat).salaryM;
      salaryM = expected;
      signingBonusM = Number((Math.max(0.2, salaryM * 0.35)).toFixed(1));
      years = Math.max(2, negDraft.years);
    }
    const created = createDriverNegotiation(state, driverId, {
      role,
      seat: role === 'MAIN' ? negDraft.seat : undefined,
      salaryM,
      years,
      signingBonusM,
      offerRole: negDraft.offerRole,
      performanceExitClause: driverId === negTargetId && exitClause,
    });
    if (!created.ok || !created.negotiation) {
      otNotice = created.message;
      render();
      return;
    }
    const resolved = resolveDriverNegotiation(state, created.negotiation.id, opts.getDrivers());
    otNotice = resolved.message;
    save();
    render();
  }

  let state: CareerStateV2 = getCareerState();

  /**
   * TASK-05: warna edit tim existing disimpan di `customNameOverrides` (key `team_livery:<short>`)
   * dan dipasang ke entry DB pemain sebelum main.ts menyinkronkan livery/roster. Semua tim
   * dikembalikan ke snapshot asli lebih dulu agar edit tidak bocor ke karir lain di sesi yang sama.
   */
  function applyStoredTeamLiveryOverrides() {
    for (const t of TEAMS_DATABASE) {
      const base = baseLiveryFor(t);
      t.color = base.primary;
      t.livery = { ...base };
    }
    if (state.customTeam) return;
    const raw = state.customNameOverrides[`${TEAM_LIVERY_OVERRIDE_PREFIX}${state.playerTeamId}`];
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as Partial<TeamLiveryColors>;
      if (
        typeof parsed?.primary === 'string' &&
        /^#[0-9a-fA-F]{6}$/.test(parsed.primary) &&
        typeof parsed.secondary === 'string' &&
        /^#[0-9a-fA-F]{6}$/.test(parsed.secondary) &&
        typeof parsed.accent === 'string' &&
        /^#[0-9a-fA-F]{6}$/.test(parsed.accent)
      ) {
        const entry = getTeamById(state.playerTeamId);
        entry.livery = { primary: parsed.primary, secondary: parsed.secondary, accent: parsed.accent };
        entry.color = parsed.primary;
      }
    } catch {
      /* Data override rusak diabaikan; warna asli tetap dipakai. */
    }
  }
  applyStoredTeamLiveryOverrides();

  // ===== TASK-02/TASK-03: identitas tim pemain (Mode A tim asli / Mode B Tim ke-12) =====
  function playerTeam(): TeamDbEntry {
    return getPlayerTeam(state);
  }
  function playerTeamName(): string {
    return teamDisplayName(playerTeam(), state.customNameOverrides);
  }
  function playerTeamShortName(): string {
    return teamShortDisplayName(playerTeam(), state.customNameOverrides);
  }
  function teamNameByShort(short: string): string {
    if (state.customTeam && state.customTeam.short === short) {
      return teamDisplayName(getPlayerTeam(state), state.customNameOverrides);
    }
    return teamDisplayName(getTeamById(short), state.customNameOverrides);
  }
  /** 11 tim F1 2026 + Tim ke-12 (Mode B TASK-03) untuk klasemen konstruktor. */
  function teamMetaList(): TeamMeta[] {
    if (!state.customTeam) return TEAMS_META;
    const t = getPlayerTeam(state);
    return [...TEAMS_META, { short: t.short, name: t.name, color: t.color, powerUnit: t.powerUnit, rating: t.rating }];
  }

  const driverDemands: Record<string, { title: string; detail: string; costM: number; met: boolean }> = {
    VER: {
      title: '4x WDC Star Demand · #1 Aero Package',
      detail: 'Verstappen menuntut prioritas update front-end sharp & bonus performa ($1.8M) agar moral tetap PUMPED.',
      costM: 1.8,
      met: false,
    },
    NOR: {
      title: 'Contender Demand · Equal Race Strategy',
      detail: 'Norris menuntut dukungan simulator balap & jaminan strategi setara ($1.2M) untuk menjaga stabilitas emosi.',
      costM: 1.2,
      met: false,
    },
  };

  function save(syncMain = true) {
    saveCareerState(state);
    if (syncMain) opts.onSyncCareer?.();
    syncLoanSeats();
  }

  // Use the second AI seat for the entire season, including its championship points.
  const originalSeats = new Map<DriverState, Pick<DriverState, 'code' | 'dbId'>>();
  function syncLoanSeats() {
    for (const [car, original] of originalSeats) Object.assign(car, original);
    originalSeats.clear();
    for (const loan of state.driverLoans) {
      if (loan.season !== state.seasonYear) continue;
      const db = getDriverDbById(loan.driverId);
      const car = opts.getDrivers().filter(d => !d.isPlayer && d.teamShort === loan.team)
        .sort((a,b) => a.id - b.id)[1];
      if (!car || !db) continue;
      originalSeats.set(car, { code: car.code, dbId: car.dbId });
      car.code = db.code;
      car.dbId = db.id;
    }
  }

  function currentDriverIdForSeat(seat: 0 | 1): string {
    return seat === 0 ? state.activeSeats.car1DriverId : state.activeSeats.car2DriverId;
  }

  // ===== TASK-01 Dual Naming Layer resolvers (customNameOverrides → PARODY → REAL) =====
  function driverDisplayName(db: DriverDbEntry): string {
    return resolveDisplayName(db.fullName, db.parodyFullName, state.customNameOverrides, nameOverrideKey('driver', db.id));
  }

  function driverDisplayCode(db: DriverDbEntry): string {
    return resolveDisplayName(db.code, db.parodyCode, state.customNameOverrides, nameOverrideKey('driver_code', db.id));
  }

  function carEngineerDisplayName(eng: CarEngineerDbEntry | undefined, fallbackId: string): string {
    if (!eng) return fallbackId;
    return resolveDisplayName(
      eng.fullName,
      eng.parodyFullName,
      state.customNameOverrides,
      nameOverrideKey('car_engineer', eng.id),
    );
  }

  function raceEngineerDisplayName(eng: RaceEngineerDbEntry | undefined, fallbackId: string): string {
    if (!eng) return fallbackId;
    return resolveDisplayName(
      eng.fullName,
      eng.parodyFullName,
      state.customNameOverrides,
      nameOverrideKey('race_engineer', eng.id),
    );
  }

  function raceEngineerDisplayCallsign(eng: RaceEngineerDbEntry): string {
    return resolveDisplayName(
      eng.radioCallsign,
      eng.parodyCallsign,
      state.customNameOverrides,
      nameOverrideKey('race_engineer_callsign', eng.id),
    );
  }

  function sponsorDisplayName(sp: SponsorDbEntry | undefined, fallbackId: string): string {
    if (!sp) return fallbackId;
    return resolveDisplayName(sp.name, sp.parodyName, state.customNameOverrides, nameOverrideKey('sponsor', sp.id));
  }

  function sponsorDisplayLivery(sp: SponsorDbEntry): string {
    return resolveDisplayName(
      sp.liveryText,
      sp.parodyLiveryText,
      state.customNameOverrides,
      nameOverrideKey('sponsor_livery', sp.id),
    );
  }

  function engineerNameForSeat(seat: 0 | 1): string {
    const engId = seat === 0 ? state.raceEngineers.car1EngineerId : state.raceEngineers.car2EngineerId;
    const eng = getRaceEngineerById(engId);
    return `${raceEngineerDisplayName(eng, engId)}${eng ? ` · ${raceEngineerDisplayCallsign(eng)}` : ''}`;
  }

  function affinityForSeat(seat: 0 | 1): number {
    const engId = seat === 0 ? state.raceEngineers.car1EngineerId : state.raceEngineers.car2EngineerId;
    return getDriverEngineerAffinity(state, currentDriverIdForSeat(seat), engId);
  }

  function driverLabelForSeat(seat: 0 | 1): string {
    const dbId = currentDriverIdForSeat(seat);
    const db = getDriverDbById(dbId);
    if (db) return driverDisplayName(db);
    const d = opts.getDrivers()[seat];
    const byCode = d ? getDriverDbByCode(d.code) : undefined;
    return byCode ? driverDisplayName(byCode) : (d?.code ?? dbId);
  }

  let negotiationOpen = false;
  function renderDriverNegotiationPanel(): string {
    if (!negTargetId) return '';
    const db = getDriverDbById(negTargetId);
    if (!db) return '';
    const info = getDisplayedDriverInfo(state, negTargetId);
    const mainElig = canSignMainSeat(state, negTargetId);
    const resElig = canSignReserve(state, negTargetId);
    const acadElig = canJoinAcademy(state, negTargetId);
    if (state.regen?.retired[negTargetId]) return '<div class="hm-ot-note">Pembalap sudah pensiun.</div>';
    const terms = contractTerms(state, db, negDraft.role, negDraft.offerRole, negDraft.seat);
    const isFromRival = db.currentTeamShort !== null && db.currentTeamShort !== state.playerTeamId;
    const negs = state.negotiations.filter((n) => n.driverId === negTargetId);
    const latest = negs[negs.length - 1];
    const opt = (v: string, label: string, cur: string) =>
      `<option value="${v}" ${cur === v ? 'selected' : ''}>${label}</option>`;
    return `<div class="hm-card hm-sub-card">
      <div class="hm-events-head">Contract Negotiation · ${esc(driverDisplayName(db))} (${esc(driverDisplayCode(db))})</div>${mobileHub.matches&&!previewMobile?`<div class="neg-mobile-tools"><button type="button" data-neg-back>‹ Cari kandidat</button><b>Target $${terms.salaryM.toFixed(2)}M/yr</b><button type="button" data-neg-target-salary="${terms.salaryM}">Gunakan target gaji</button></div>`:""}
      <div class="hm-kv-list">
        <div><span>Known Rating</span><b class="${info.scouted ? '' : 'hm-ot-fog'}">OVR ${info.ovrText} · Potential ${info.potentialText}</b></div>
        <div><span>Main Seat Eligibility</span><b class="${mainElig.ok ? 'cyan' : 'hm-txt-red'}">${mainElig.ok ? 'ELIGIBLE' : esc(mainElig.reason)}</b></div>
        <div><span>Reserve / Academy</span><b>${resElig.ok ? 'RESERVE OK' : 'RESERVE LOCKED'} · ${acadElig.ok ? 'ACADEMY OK' : 'ACADEMY LOCKED'}</b></div>
        <div><span>Expected Salary (${negDraft.role} · ${negDraft.offerRole})</span><b class="cyan">$${terms.salaryM.toFixed(2)}M/yr</b></div>
        <div><span>Buyout</span><b>${isFromRival ? `$${db.buyoutM}M (dari ${esc(db.currentTeamShort ?? '')})` : 'FREE AGENT / FEEDER (NO BUYOUT)'}</b></div>
      </div>
      <div class="hm-ot-form">
        <div class="hm-ot-note">${esc(terms.reason)}</div>
        <label><input type="checkbox" data-neg-field="exit" ${exitClause ? 'checked' : ''}> ${esc(terms.clause)}</label>
        <label class="hm-ot-field"><span>Role</span><select class="hm-ot-input" data-neg-field="role">${opt('MAIN', 'MAIN SEAT', negDraft.role)}${opt('RESERVE', 'RESERVE', negDraft.role)}${opt('ACADEMY', 'JUNIOR ACADEMY', negDraft.role)}</select></label>
        <label class="hm-ot-field"><span>Car Seat</span><select class="hm-ot-input" data-neg-field="seat">${opt('1', 'Car #1', String(negDraft.seat))}${opt('2', 'Car #2', String(negDraft.seat))}</select></label>
        <label class="hm-ot-field"><span>Salary $M/yr</span><input class="hm-ot-input" type="number" step="0.01" min="0.05" data-neg-field="salary" value="${negDraft.salaryM}"></label>
        <label class="hm-ot-field"><span>Years (1–4)</span><input class="hm-ot-input" type="number" min="1" max="4" data-neg-field="years" value="${negDraft.years}"></label>
        <label class="hm-ot-field"><span>Signing Bonus $M</span><input class="hm-ot-input" type="number" step="0.1" min="0" data-neg-field="bonus" value="${negDraft.signingBonusM}"></label>
        <label class="hm-ot-field"><span>Contract Status</span><select class="hm-ot-input" data-neg-field="offerRole">${opt('STAR', 'STAR (+15%)', negDraft.offerRole)}${opt('EQUAL', 'EQUAL', negDraft.offerRole)}${opt('SUPPORT', 'SUPPORT (-15%)', negDraft.offerRole)}</select></label>
      </div>
      <div class="hm-ot-btn-row">
        <button class="hm-upg-btn" data-neg-offer="${negTargetId}" type="button">SEND OFFER</button>
        <button class="hm-mini-go" data-quick-main="${negTargetId}" type="button" ${mainElig.ok ? '' : 'disabled'} title="${esc(mainElig.reason)}">${mainElig.ok ? 'SIGN AS MAIN DRIVER' : `LOCKED · ${esc(mainElig.reason)}`}</button>
      </div>
      ${
        latest
          ? `<div class="hm-ot-note">STATUS ${latest.status} · Counter sisa ${latest.countersRemaining}${latest.counterSalaryM ? ` · Minta $${latest.counterSalaryM}M + bonus $${latest.counterBonusM ?? 0}M` : ''}<br>${esc(latest.feedback)}</div>`
          : '<div class="hm-ot-note">Belum ada negosiasi dengan pembalap ini.</div>'
      }
    </div>`;
  }
  function engineerTerms(eng: CarEngineerDbEntry | RaceEngineerDbEntry) {
    const terms = contractTerms(state, eng);
    return `<small>${esc(terms.reason)}</small>
      <label>Offer $M/yr <input class="hm-ot-input" type="number" min="0.05" step="0.01" data-staff-salary value="${terms.salaryM}"></label>
      ${terms.requiresExit ? `<label><input type="checkbox" data-staff-exit> ${esc(terms.clause)}</label>` : ''}`;
  }

  function staffOffer(btn: HTMLButtonElement) {
    const row = btn.closest('.hm-ot-market-row');
    return {
      salaryM: Number(row?.querySelector<HTMLInputElement>('[data-staff-salary]')?.value),
      performanceExitClause: row?.querySelector<HTMLInputElement>('[data-staff-exit]')?.checked === true,
    };
  }

  function renderCarMarketRow(eng: CarEngineerDbEntry): string {
    const scouted = isCarEngineerScouted(state, eng.id);
    const info = getDisplayedCarEngineer(state, eng.id);
    const activeScout = state.activeScouts.find((s) => s.targetKind === 'CAR_ENGINEER' && s.targetId === eng.id);
    const scoutCap = Math.max(1, state.facilities.scouting.lvl);
    const canScout = !scouted && !activeScout && state.activeScouts.length < scoutCap;
    if (state.regen?.retired[eng.id]) return '';
    const employer = state.staffRecords[eng.id]?.employer ?? eng.currentTeamShort;
    const isRival = employer !== null && employer !== state.playerTeamId;
    const leaveLabel = isRival ? `F1 Rival (Gardening Leave ${eng.gardeningLeaveDays}d)` : 'Free Agent (Instant)';
    const scoutTitle = scouted
      ? 'Sudah diketahui penuh'
      : activeScout
        ? `Scout berjalan (${activeScout.daysRemaining} hari)`
        : state.activeScouts.length >= scoutCap
          ? 'Kapasitas scouting penuh'
          : 'Kirim scout engineer (6 hari)';
    return `<div class="hm-row-card hm-ot-market-row">
      <div>
          <strong>${staffLink(eng.id)} · ${eng.role.replace(/_/g, ' ')} · ${esc(eng.nationality)}</strong>
        <small>${esc(eng.currentAffiliation)} · ${esc(eng.specialty)}</small>
        <small class="${scouted ? 'cyan' : 'hm-ot-fog'}">OVR ${info.ovrText} · Base $${eng.salaryM}M/yr · Buyout $${isRival ? eng.buyoutM : 0}M · ${leaveLabel}</small>
        ${engineerTerms(eng)}
        ${activeScout ? `<small class="cyan">SCOUT ONGOING · ${activeScout.daysRemaining}d</small>` : ''}
      </div>
      <div class="hm-row-right hm-ot-btn-row">
        <button class="hm-mini-go" data-market-scout="CAR_ENGINEER:${eng.id}" type="button" ${canScout ? '' : 'disabled'} title="${esc(scoutTitle)}">${activeScout ? `${activeScout.daysRemaining}D` : scouted ? 'SCOUTED ✓' : 'SCOUT'}</button>
        ${(['TECHNICAL_DIRECTOR', 'HEAD_OF_AERO', 'CHIEF_DESIGNER'] as CarEngineerRole[])
          .map((role) => {
            const short = role === 'TECHNICAL_DIRECTOR' ? 'TD' : role === 'HEAD_OF_AERO' ? 'AERO' : 'CHIEF';
            return `<button class="hm-mini-go" data-hire-car="${eng.id}:${role}" type="button" title="Hire as ${role.replace(/_/g, ' ')} · Cost Cap Exempt">HIRE ${short}</button>`;
          })
          .join('')}
      </div>
    </div>`;
  }

  function renderRaceMarketRow(eng: RaceEngineerDbEntry): string {
    const scouted = isRaceEngineerScouted(state, eng.id);
    const info = getDisplayedRaceEngineer(state, eng.id);
    const activeScout = state.activeScouts.find((s) => s.targetKind === 'RACE_ENGINEER' && s.targetId === eng.id);
    const scoutCap = Math.max(1, state.facilities.scouting.lvl);
    const canScout = !scouted && !activeScout && state.activeScouts.length < scoutCap;
    if (state.regen?.retired[eng.id]) return '';
    const employer = state.staffRecords[eng.id]?.employer ?? eng.currentTeamShort;
    const isRival = employer !== null && employer !== state.playerTeamId;
    const leaveLabel = isRival ? `F1 Rival (Gardening Leave ${eng.gardeningLeaveDays}d)` : 'Free Agent (Instant)';
    const scoutTitle = scouted
      ? 'Sudah diketahui penuh'
      : activeScout
        ? `Scout berjalan (${activeScout.daysRemaining} hari)`
        : state.activeScouts.length >= scoutCap
          ? 'Kapasitas scouting penuh'
          : 'Kirim scout engineer (6 hari)';
    return `<div class="hm-row-card hm-ot-market-row">
      <div>
          <strong>${staffLink(eng.id)} · ${esc(raceEngineerDisplayCallsign(eng))} · ${esc(eng.nationality)}</strong>
        <small>${esc(eng.currentAffiliation)} · ${esc(eng.specialty)}</small>
        <small class="${scouted ? 'cyan' : 'hm-ot-fog'}">OVR ${info.ovrText} · Base $${eng.salaryM}M/yr · Buyout $${isRival ? eng.buyoutM : 0}M · ${leaveLabel}</small>
        ${engineerTerms(eng)}
        ${activeScout ? `<small class="cyan">SCOUT ONGOING · ${activeScout.daysRemaining}d</small>` : ''}
      </div>
      <div class="hm-row-right hm-ot-btn-row">
        <button class="hm-mini-go" data-market-scout="RACE_ENGINEER:${eng.id}" type="button" ${canScout ? '' : 'disabled'} title="${esc(scoutTitle)}">${activeScout ? `${activeScout.daysRemaining}D` : scouted ? 'SCOUTED ✓' : 'SCOUT'}</button>
        <button class="hm-mini-go" data-hire-race="${eng.id}:0" type="button" title="Hire as Race Engineer Car #1 · salary counts toward Cost Cap">HIRE CAR #1</button>
        <button class="hm-mini-go" data-hire-race="${eng.id}:1" type="button" title="Hire as Race Engineer Car #2 · salary counts toward Cost Cap">HIRE CAR #2</button>
      </div>
    </div>`;
  }

  function renderStaffMarket(): string {
    const isCarMarket = staffMarketKind === 'CAR_ENGINEER';
    const scoutCap = Math.max(1, state.facilities.scouting.lvl);
    const queuedIds = new Set(state.gardeningLeaveQueue.map((e) => e.engineerId));
    const activeCarIds = new Set(Object.values(state.carEngineers));
    const activeRaceIds = new Set([state.raceEngineers.car1EngineerId, state.raceEngineers.car2EngineerId]);
    const rows = isCarMarket
      ? CAR_ENGINEERS_DATABASE.filter(
          (e) => e.currentTeamShort !== state.playerTeamId && !activeCarIds.has(e.id) && !queuedIds.has(e.id),
        )
          .map(renderCarMarketRow)
          .join('')
      : RACE_ENGINEERS_DATABASE.filter(
          (e) => e.currentTeamShort !== state.playerTeamId && !activeRaceIds.has(e.id) && !queuedIds.has(e.id),
        )
          .map(renderRaceMarketRow)
          .join('');
    return `<div class="hm-card hm-sub-card">
      <div class="hm-events-head">Engineer Recruitment Market · ${state.activeScouts.length}/${scoutCap} Scouts Active</div>${mobileHub.matches&&!previewMobile?`<div class="engineer-market-tools"><input type="search" placeholder="Cari nama / posisi" aria-label="Cari engineer"><button type="button" data-engineer-compare>Bandingkan (0/3)</button></div><div class="engineer-comparison" hidden></div>`:""}
      <div class="hm-ot-btn-row">
        <button class="hm-mini-go ${isCarMarket ? 'hm-ot-toggle-on' : ''}" data-market-kind="CAR_ENGINEER" type="button">CAR ENGINEERS (Cost Cap Exempt)</button>
        <button class="hm-mini-go ${!isCarMarket ? 'hm-ot-toggle-on' : ''}" data-market-kind="RACE_ENGINEER" type="button">RACE ENGINEERS (Cost Cap)</button>
      </div>
      <div class="hm-table-list">
        ${rows || '<div class="hm-ot-note">Tidak ada kandidat tersedia di pasar saat ini.</div>'}
      </div>
      <div class="hm-ot-note">Car Design Engineers: gaji &amp; buyout Cost Cap Exempt. Race Engineers: gaji masuk Cost Cap, buyout non-Cap. Kandidat dari tim F1 rival menjalani Gardening Leave sebelum aktif; Free Agent langsung aktif.</div>
    </div>`;
  }

  function buildTrackSvgPath(): string {
    const pts = opts.getMinimapPoints();
    if (!pts.length) return 'M 15 55 L 70 15 L 95 45 L 60 75 Z';
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    const w = 120;
    const h = 76;
    const pad = 8;
    const sc = Math.min((w - pad * 2) / Math.max(1, maxX - minX), (h - pad * 2) / Math.max(1, maxZ - minZ));
    return (
      pts
        .filter((_, idx) => idx % 4 === 0)
        .map((p, idx) => {
          const x = (pad + (p.x - minX) * sc).toFixed(1);
          const y = (pad + (p.z - minZ) * sc).toFixed(1);
          return `${idx === 0 ? 'M' : 'L'} ${x} ${y}`;
        })
        .join(' ') + ' Z'
    );
  }

  function makeDriverPortraitSvg(accent: string, helmetColor: string, num: number): string {
    return `<svg class="hm-drv-portrait" viewBox="0 0 110 118" aria-hidden="true">
      <defs>
        <linearGradient id="suit-${num}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#1e293b"/>
          <stop offset="100%" stop-color="#0b111c"/>
        </linearGradient>
      </defs>
      <path d="M18 118 C20 88, 32 82, 55 82 C78 82, 90 88, 92 118 Z" fill="url(#suit-${num})" stroke="${accent}" stroke-width="1.5"/>
      <path d="M40 83 L55 96 L70 83" fill="none" stroke="${accent}" stroke-width="2.5"/>
      <rect x="47" y="72" width="16" height="14" rx="5" fill="#1e293b"/>
      <circle cx="55" cy="46" r="24" fill="${helmetColor}" stroke="#e2e8f0" stroke-width="1.4"/>
      <path d="M34 42 Q55 34 76 42 L73 53 Q55 57 37 53 Z" fill="#090d16" stroke="${accent}" stroke-width="1.5"/>
      <path d="M40 44 L66 43" stroke="rgba(56,189,248,0.65)" stroke-width="2" stroke-linecap="round"/>
      <text x="55" y="29" text-anchor="middle" fill="#fff" font-size="8" font-weight="900" font-family="system-ui">#${num}</text>
    </svg>`;
  }

  interface HubEventItem {
    id: string;
    group: 'TODAY' | 'IN 2 DAYS' | 'IN 5 DAYS' | 'IN 1 WEEK';
    kind: 'sponsor' | 'atr' | 'test' | 'race' | 'trophy';
    title: string;
    subtitle: string;
    targetTab: HubTab | 'race';
  }

  function groupForOffset(days: number): HubEventItem['group'] {
    if (days <= 0) return 'TODAY';
    if (days <= 2) return 'IN 2 DAYS';
    if (days <= 5) return 'IN 5 DAYS';
    return 'IN 1 WEEK';
  }

  function getEvents(): HubEventItem[] {
    const round = getRound(state.currentRound);
    const daysUntilRace = getDaysUntilRace(state);
    const items: HubEventItem[] = [];

    for (const ob of state.pendingObligations) {
      if (ob.resolved !== 'PENDING') continue;
      const days = Math.max(
        0,
        Math.round((parseIsoDate(ob.dueIso).getTime() - parseIsoDate(state.currentDateIso).getTime()) / 86_400_000),
      );
      const sponsor = getSponsorById(ob.sponsorId);
      items.push({
        id: ob.id,
        group: groupForOffset(days),
        kind: 'sponsor',
        title: `PR Obligation · ${ob.title}`,
        subtitle: `${sponsorDisplayName(sponsor, ob.sponsorId)} · Due ${fmtDate(ob.dueIso)}`,
        targetTab: 'finances',
      });
    }

    const atr = state.atrState;
    items.push({
      id: 'atr-period',
      group: 'TODAY',
      kind: 'atr',
      title: `ATR Period ${atr.periodIndex} · ${atr.allocationPct}% Allocation`,
      subtitle: `${atr.remainingWtRuns}/${atr.totalWtRuns} WT · ${atr.remainingCfdRuns}/${atr.totalCfdRuns} CFD left`,
      targetTab: 'cars',
    });

    if (isSummerShutdown(state.currentDateIso) || state.currentDateIso >= `${state.seasonYear}-07-15`) {
      const startShutdown = `${state.seasonYear}-08-03`;
      const days = Math.max(
        0,
        Math.round((parseIsoDate(startShutdown).getTime() - parseIsoDate(state.currentDateIso).getTime()) / 86_400_000),
      );
      items.push({
        id: 'summer-shutdown',
        group: groupForOffset(days),
        kind: 'test',
        title: 'FIA Summer Shutdown',
        subtitle: '3–16 Aug · R&D & Manufacturing Frozen',
        targetTab: 'calendar',
      });
    }

    items.push({
      id: 'race-weekend',
      group: 'IN 1 WEEK',
      kind: 'race',
      title: 'Race Weekend',
      subtitle: `${round.gp} 2026 (R${round.round} · ${round.isSprint ? 'SPRINT' : 'STANDARD'})${daysUntilRace > 0 ? ` · in ${daysUntilRace} days` : ''}`,
      targetTab: 'race',
    });
    items.push({
      id: 'season',
      group: 'IN 1 WEEK',
      kind: 'trophy',
      title: 'Season Championship',
      subtitle: `${ACTIVE_REGULATIONS.label} · R${round.round}/${CALENDAR_ROUND_COUNT}`,
      targetTab: 'standings',
    });
    return items;
  }
  const TAB_META: Record<HubTab, { title: string; sub: string; tip: string }> = {
    home: {
      title: 'Home',
      sub: 'Dashboard utama Team Principal — pantau tanggal karir, ATR, & jadwal GP.',
      tip: 'Tekan Continue untuk memajukan kalender harian (Smart Stop saat R&D/scout/obligasi selesai). Saat hari H Race Weekend, Continue membuka sesi balapan 3D.',
    },
    inbox: {
      title: 'Inbox',
      sub: 'Pesan penting dari Board, sponsor, R&D, scouting, & arahan FIA.',
      tip: 'Klik pesan di kiri untuk membaca detail target musim, laporan desain, hasil scouting, dan peringatan Cost Cap.',
    },
    calendar: {
      title: 'Calendar',
      sub: 'Jadwal musim Formula 1 2026 & hitung mundur Race Weekend.',
      tip: 'Perhatikan penanda ATR Period Reset (1 Jan & 1 Jul) dan FIA Summer Shutdown (3–16 Agustus).',
    },
    circuits: {
      title: 'Circuits',
      sub: 'Karakteristik sirkuit, profil iklim cuaca, & telemetri Bahrain 1:1.',
      tip: 'Bahrain memiliki aspal abrasif dengan pengereman berat — pengaturan cooling & ban sangat penting.',
    },
    cars: {
      title: 'Cars',
      sub: '6 part Design/Research, ATR WT/CFD, manufaktur gudang, & Power Unit Pool.',
      tip: 'Desain spec baru membutuhkan produksi unit di gudang sebelum dapat dipasang ke Car #1 / Car #2.',
    },
    drivers: {
      title: 'Drivers',
      sub: 'Kursi utama, Reserve, Junior Academy, scouting F4–F1, & negosiasi kontrak.',
      tip: 'Kursi utama F1 wajib Super Licence >= 40 poin & usia >= 18 tahun. Gunakan Reserve/Junior Academy untuk talenta muda.',
    },
    staff: {
      title: 'Staff',
      sub: 'Car Design Engineers (Cost Cap Exempt) & Race Engineers (Cost Cap).',
      tip: 'Engineer dari tim F1 rival membawa masa Gardening Leave sebelum aktif. Free Agent langsung bergabung.',
    },
    facilities: {
      title: 'Facilities',
      sub: 'Upgrade 7 fasilitas pabrik HQ, ATR, & pelatihan kru pit stop.',
      tip: 'Pit Crew Training Hub mempercepat pit stop 3D. Design Centre menambah slot proyek R&D paralel.',
    },
    board: {
      title: 'Board',
      sub: 'Target musim dari pemilik tim, kepercayaan Board, & kepatuhan regulasi.',
      tip: 'Jaga Board Confidence tetap tinggi dan patuhi Cost Cap FIA 2026 serta aturan Rookie FP1.',
    },
    finances: {
      title: 'Finances',
      sub: 'Kepatuhan Cost Cap, pemisahan Cap-Exempt, & kemitraan sponsor.',
      tip: 'Sponsor TITLE/PRINCIPAL/TECHNICAL langsung mengubah decal livery 3D dan memberi bonus target weekend.',
    },
    standings: {
      title: 'Standings',
      sub: 'Klasemen resmi FIA 2026 · Countback Art. 7.2 · Klik nama pembalap untuk profil & sejarah karier.',
      tip: 'FIA 2026: Top 10 GP (25-18-15-12-10-8-6-4-2-1, tanpa bonus +1 FL) · Sprint Top 8 (8-1) · Klasifikasi ≥ 90% lap.',
    },
  };

  function resolveDriverDbId(d: DriverState): string {
    if (d.dbId) return d.dbId;
    if (d.isPlayer && d.id === 0) return state.activeSeats.car1DriverId;
    if (d.isPlayer && d.id === 1) return state.activeSeats.car2DriverId;
    return getDriverDbByCode(d.code)?.id ?? '';
  }

  function ensureBook() {
    state.championshipBook = normalizeChampionshipBook(state.championshipBook, state.seasonYear);
    return state.championshipBook;
  }

  function sortedTeamStandings() {
    const book = ensureBook();
    return [...teamMetaList()]
      .map((t) => {
        const rec = book.teams[t.short];
        return {
          ...t,
          name: teamNameByShort(t.short),
          pts: state.teamPoints[t.short] ?? 0,
          wins: rec?.wins ?? 0,
          podiums: rec?.podiums ?? 0,
          poles: rec?.poles ?? 0,
          fastestLaps: rec?.fastestLaps ?? 0,
          fastestPitStops: rec?.fastestPitStops ?? 0,
          pitStopPoints: rec?.pitStopPoints ?? 0,
          finishCounts: rec?.finishCounts,
        };
      })
      .sort((a, b) => compareFiaCountback(a.pts, a.finishCounts, b.pts, b.finishCounts) || b.rating - a.rating);
  }

  function sortedDriverStandings() {
    const book = ensureBook();
    const drv = opts.getDrivers();
    const byDbId = new Map<string, DriverState>();
    for (const d of drv) {
      const id = resolveDriverDbId(d);
      if (id) byDbId.set(id, d);
    }
    const allIds = getWdcDriverIds(book, [...byDbId.keys()]);
    const teamColorMap = new Map(teamMetaList().map((t) => [t.short, t.color]));
    return allIds
      .map((dbId) => {
        const active = byDbId.get(dbId);
        const db = getDriverDbById(dbId);
        const rec: DriverSeasonRecord | undefined = book.drivers[dbId];
        const teamShort = active?.teamShort ?? rec?.teamShort ?? db?.currentTeamShort ?? 'FA';
        const teamColor = active?.teamColor ?? teamColorMap.get(teamShort) ?? '#64748b';
        const pts = rec ? rec.points : (active ? (state.driverPoints[active.id] ?? 0) : 0);
        const isPlayer =
          Boolean(active?.isPlayer) ||
          dbId === state.activeSeats.car1DriverId ||
          dbId === state.activeSeats.car2DriverId;
        return {
          id: active?.id ?? -1,
          dbId,
          code: active?.code ?? db?.code ?? dbId.slice(0, 3).toUpperCase(),
          number: active?.number ?? db?.number ?? 0,
          teamShort,
          teamColor,
          isPlayer,
          gridPosition: active?.gridPosition ?? 99,
          pts,
          wins: rec?.wins ?? 0,
          podiums: rec?.podiums ?? 0,
          poles: rec?.poles ?? 0,
          fastestLaps: rec?.fastestLaps ?? 0,
          dnfs: rec?.dnfs ?? 0,
          starts: rec?.starts ?? 0,
          finishCounts: rec?.finishCounts,
          rounds: rec?.rounds ?? [],
        };
      })
      .sort(
        (a, b) =>
          compareFiaCountback(a.pts, a.finishCounts, b.pts, b.finishCounts) ||
          a.gridPosition - b.gridPosition ||
          a.code.localeCompare(b.code),
      );
  }

  function driverOvrForSeat(seat: 0 | 1): number {
    const dbId = currentDriverIdForSeat(seat);
    const prog = getDriverProgress(state, dbId);
    const db = getDriverDbById(dbId);
    return prog?.ovr ?? db?.ovr ?? 87;
  }

  function drvFullName(d: Pick<DriverState, 'id' | 'code' | 'teamShort' | 'dbId'>): string {
    const loan = state.driverLoans.find(l => l.season === state.seasonYear && l.team === d.teamShort && l.driverId === d.dbId);
    const junior = loan && getDriverDbById(loan.driverId);
    if (junior) return driverDisplayName(junior);
    if (d.dbId) {
      const byId = getDriverDbById(d.dbId);
      if (byId) return driverDisplayName(byId);
    }
    const byCode = getDriverDbByCode(d.code);
    if (byCode) return driverDisplayName(byCode);
    const seatDb = d.id >= 0 && d.id <= 1 ? getDriverDbById(currentDriverIdForSeat(d.id as 0 | 1)) : undefined;
    if (seatDb) return driverDisplayName(seatDb);
    return d.code;
  }

  function subTabBar<T extends string>(
    current: T,
    tabs: { id: T; label: string }[],
    attr: string,
  ): string {
    return `<div class="hm-ot-subtabs">${tabs
      .map(
        (t) =>
          `<button class="hm-ot-subtab ${t.id === current ? 'active' : ''}" data-${attr}="${t.id}" type="button">${t.label}</button>`,
      )
      .join('')}</div>`;
  }

  function costCapBar(status: ReturnType<typeof getCostCapStatus>): string {
    const pct = Math.min(100, Math.round((status.spentM / status.capLimitM) * 100));
    const cls = status.overCap ? 'over' : status.lowHeadroom ? 'warn' : 'ok';
    return `<div class="hm-ot-bar"><i class="${cls}" style="width:${pct}%"></i></div>
      <div class="hm-ot-bar-label">$${status.spentM.toFixed(1)}M / $${status.capLimitM}.0M · ${status.overCap ? `OVER by $${status.overageM.toFixed(2)}M` : `$${status.remainingM.toFixed(1)}M remaining`}</div>`;
  }
  const ord = (n: number) => (n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`);

  // ===== TASK-02/TASK-03: New Career Wizard (Mode A 11 tim F1 2026 / Mode B Create 12th Team) =====
  function renderNewCareerBar(): string {
    const team = playerTeam();
    // TASK-05: `powertrainDyno` tidak ada di `TeamFacilityLevels` — pakai helper aman + rata-rata 7 departemen klasik.
    const lvls = FACILITY_IDS.filter((fid) => fid !== 'powertrainDyno').map((fid) => getTeamFacilityLevel(team, fid));
    const avgLvl = (lvls.reduce((a, b) => a + b, 0) / lvls.length).toFixed(1);
    const lvlLabel = state.customTeam ? `Lv.${avgLvl}` : `asli avg Lv.${avgLvl}`;
    const principal=state.principal;
    return `${principal?`<div class="nc-saved">${principalAvatar(principal.avatar,team.color)}<b>${esc(principal.name)}</b> · ${esc(principal.country)}</div>`:''}<div class="hm-ot-btn-row">
      <button class="hm-mini-go" id="hm-open-newcareer" type="button">NEW CAREER · PILIH TIM / TIM KE-12</button>
      <button class="hm-mini-go sg-reopen-btn" id="hm-open-start" type="button" data-open-start>LAYAR AWAL · PROFIL <b data-sg-profile>${esc(getLocalProfileName())}</b></button>
      <span class="hm-ot-note">Tim aktif: <b>${esc(playerTeamName())}</b> (${team.short}) · ${esc(team.powerUnit)} · Fasilitas ${lvlLabel}</span>
    </div>`;
  }

  // ===== TASK-04: pemilih paket teknis (Customer TRC vs Full Works) di wizard =====
  function trcChoiceFromDraft(): TrcChoice | null {
    if (newCareerTrcChoice === 'DEFAULT') return null;
    if (newCareerTrcChoice === 'FULL_WORKS') return { mode: 'FULL_WORKS' };
    return { mode: 'CUSTOMER_TRC', supplierTeamId: newCareerTrcSupplier };
  }

  function renderNewCareerTrcPicker(): string {
    const worksTeams = TEAMS_DATABASE.filter((t) => t.puStatus === 'WORKS');
    const option = (id: 'DEFAULT' | TrcSupplyMode, label: string, sub: string): string => {
      const active = newCareerTrcChoice === id;
      return `<button class="hm-nc-tab ${active ? 'active' : ''}" data-trc-choice="${id}" type="button" style="text-align:left">
        <strong>${label}${active ? ' · DIPILIH' : ''}</strong><br /><span class="hm-ot-note">${sub}</span>
      </button>`;
    };
    const supplierRow =
      newCareerTrcChoice === 'CUSTOMER_TRC'
        ? `<div class="hm-ot-btn-row">
            <span class="hm-ot-note">Pemasok Works:</span>
            ${worksTeams
              .map((t) => {
                const active = newCareerTrcSupplier === t.short;
                return `<button class="hm-mini-go ${active ? 'active' : ''}" data-trc-supplier="${t.short}" type="button" style="${active ? 'outline:2px solid #22d3ee' : ''}">${t.short}${active ? ' ✓' : ''}</button>`;
              })
              .join('')}
            <span class="hm-ot-note">kosong = pemasok bawaan tim</span>
          </div>`
        : '';
    return `<div class="hm-card hm-sub-card">
      <div class="hm-events-head">PAKET TEKNIS · CUSTOMER TRC vs FULL WORKS</div>
      <div class="hm-nc-tabs">
        ${option('DEFAULT', 'Bawaan Tim', 'tim CUSTOMER = Customer TRC, tim WORKS = Full Works')}
        ${option('CUSTOMER_TRC', 'Customer TRC · Gearbox + Suspension Pabrikan', `hemat $${TRC_CUSTOMER_COST_CAP_SAVING_M}M Cost Cap · +${TRC_CUSTOMER_EXTRA_RD_SLOTS} slot R&D · performa suspensi terkunci di plafon pemasok`)}
        ${option('FULL_WORKS', 'Full Works · Desain Mandiri', 'tanpa plafon pemasok, tanpa penghematan Cost Cap (tim pabrikan selalu Full Works)')}
      </div>
      ${supplierRow}
      <div class="hm-ct-note">Tim pabrikan (Works) wajib Full Works. Transisi paket setelah karir berjalan hanya berlaku di awal musim berikutnya (tab Cars → Development).</div>
    </div>`;
  }

  /** TASK-24: toggle Pre-Season Testing di New Career Wizard (default ON). */
  function renderNewCareerPreSeasonToggle(): string {
    return `<div class="hm-card hm-sub-card">
      <div class="hm-events-head">PRE-SEASON TESTING 3 HARI BAHRAIN</div>
      <div class="hm-nc-tabs">
        <button class="hm-nc-tab ${wizardTesting ? 'active' : ''}" data-pst-wizard="ON" type="button">ON · 3 hari tes (H-3 s.d. H-1 GP pembuka)</button>
        <button class="hm-nc-tab ${!wizardTesting ? 'active' : ''}" data-pst-wizard="OFF" type="button">OFF · tanpa tes pramusim</button>
      </div>
      <div class="hm-ot-note">Saat ON: pilih program harian (Aero Correlation, Long-Run Tyre/Cooling, PU Check, Glory Run), familiaritas naik dari lap bersih nyata, Correlation Bug terbongkar lebih awal, dan AI melakukan sandbagging. Bisa diubah kapan saja di Home → Hub Settings.</div>
    </div>`;
  }

  function teamCar(team: Pick<TeamDbEntry,'short'|'livery'>, liveryOverride?: TeamLiveryColors): string {
    const {primary,secondary,accent} = liveryOverride ?? team.livery;
    return `<svg class="team-side" aria-hidden="true" viewBox="0 0 260 66">
      <ellipse cx="130" cy="58" rx="124" ry="4" fill="#0007"/>
      <path fill="#101622" d="M10 8h23v35h179l38 4v8H10z"/>
      <path fill="${primary}" stroke="#ffffff40" d="M15 26L72 9h22l17 19h43l75 15 21 7H19z"/>
      <path fill="${secondary}" d="M49 41l46-14h49l24 19H52zM8 7h26v16H8z"/>
      <path fill="none" stroke="${accent}" stroke-width="4" d="M50 48h106l16-10 68 10M8 10h25"/>
      <path fill="none" stroke="#dce4ec" stroke-width="3" d="M111 26q8-18 22 1"/>
      <text x="105" y="42" font-size="12" font-weight="900" fill="white" text-anchor="middle">${esc(team.short)}</text>
      ${[43,205].map(x=>`<circle cx="${x}" cy="40" r="21" fill="#080a10"/><circle cx="${x}" cy="40" r="16" fill="#191f2c" stroke="#f55452" stroke-width="2"/><circle cx="${x}" cy="40" r="7" fill="#667082"/>`).join('')}
    </svg>`;
  }

  // ===== TASK-05: draft tim existing — pilih tim, pakai langsung / edit identitas & warna =====
  function syncTeamEditDraftFromBase(team: TeamDbEntry) {
    const base = baseLiveryFor(team);
    newCareerTeamEditDraft = { name: team.name, color: base.primary, edited: false };
  }

  function discardTeamEditDraft() {
    newCareerProfileDraft = null;
    const team = newCareerTeamDraft ? TEAMS_DATABASE.find((t) => t.short === newCareerTeamDraft) : null;
    if (team) syncTeamEditDraftFromBase(team);
    else newCareerTeamEditDraft = { name: '', color: '', edited: false };
  }

  function buildTeamProfileDraft(team: TeamDbEntry, edited: boolean): NewCareerProfileDraft {
    const base = baseLiveryFor(team);
    const name = edited ? newCareerTeamEditDraft.name.trim() || team.name : team.name;
    const rawColor = edited ? newCareerTeamEditDraft.color : base.primary;
    const color = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor.toLowerCase() : base.primary;
    const livery = edited ? editPaintLivery(color) : base;
    return {
      source: 'MODE_A',
      teamShort: team.short,
      sourceTeamName: team.name,
      teamName: name,
      shortName: team.shortName,
      base: team.base,
      rating: team.rating,
      powerUnit: team.powerUnit,
      color,
      livery,
      edited,
      principalName: getLocalProfileName(),
    };
  }

  function updateTeamEditPreviewDom() {
    const team = newCareerTeamDraft ? TEAMS_DATABASE.find((t) => t.short === newCareerTeamDraft) : null;
    if (!team) return;
    const base = baseLiveryFor(team);
    const raw = newCareerTeamEditDraft.color;
    const color = /^#[0-9a-fA-F]{6}$/.test(raw) ? raw.toLowerCase() : base.primary;
    const car = document.getElementById('hm-nc-edit-car');
    if (car) car.innerHTML = teamCar(team, editPaintLivery(color));
    const previewName = newCareerTeamEditDraft.name.trim() || team.name;
    const label = document.getElementById('hm-nc-edit-preview-name');
    if (label) label.textContent = previewName;
    for (const id of ['hm-nc-edit-swatch', 'hm-nc-edit-preview-swatch']) {
      const el = document.getElementById(id);
      if (el) el.style.background = color;
    }
    for (const id of ['hm-nc-edit-hex', 'hm-nc-edit-preview-hex']) {
      const el = document.getElementById(id);
      if (el) el.textContent = color.toUpperCase();
    }
    const colorInput = document.getElementById('hm-nc-edit-color') as HTMLInputElement | null;
    if (colorInput && colorInput.value.toLowerCase() !== color) colorInput.value = color;
    document.querySelectorAll<HTMLButtonElement>('[data-nc-paint]').forEach((btn) => {
      const on = (btn.dataset.ncPaint ?? '').toLowerCase() === color;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    });
  }

  function renderModeATeamPicker(): string {
    const selected = newCareerTeamDraft ? TEAMS_DATABASE.find((t) => t.short === newCareerTeamDraft) ?? null : null;
    const liveryRow = TEAMS_DATABASE.map((t) => {
      const lv = baseLiveryFor(t);
      const active = t.short === newCareerTeamDraft;
      return `<button class="hm-nc-livery-btn ${active ? 'active' : ''}" data-team-pick="${t.short}" aria-pressed="${active}" aria-label="${esc(t.name)}" title="${esc(t.name)}" type="button">
        <i style="background:linear-gradient(115deg,${lv.primary} 54%,${lv.secondary} 54% 79%,${lv.accent} 79%)"></i>
        <span>${t.short}</span>
      </button>`;
    }).join('');
    let detail = `<div class="hm-nc-team-empty">Pilih salah satu dari 11 tim di atas untuk melihat identitas dan warna aslinya.</div>`;
    if (selected) {
      const base = baseLiveryFor(selected);
      const lvls = FACILITY_IDS.filter((fid) => fid !== 'powertrainDyno').map((fid) => getTeamFacilityLevel(selected, fid));
      const avgLvl = (lvls.reduce((a, b) => a + b, 0) / lvls.length).toFixed(1);
      const d0 = getDriverDbById(selected.driverIds[0]);
      const d1 = getDriverDbById(selected.driverIds[1]);
      const isCurrent = selected.short === state.playerTeamId;
      detail = `<div class="hm-nc-team-hero" id="hm-nc-team-selected" data-selected-team="${selected.short}">
        <div class="hm-nc-team-car">${teamCar(selected, base)}</div>
        <div class="hm-nc-team-info">
          <strong id="hm-nc-team-name">${esc(selected.name)} · ${selected.short}${isCurrent ? ' · CURRENT' : ''}</strong>
          <small>${esc(selected.base)} · ${esc(selected.powerUnit)} · ${selected.puStatus === 'WORKS' ? 'Works PU' : 'Customer PU'} · Car Rating ${selected.rating}</small>
          <small>Lineup: ${d0 ? esc(driverDisplayName(d0)) : esc(selected.driverIds[0])} &amp; ${d1 ? esc(driverDisplayName(d1)) : esc(selected.driverIds[1])}</small>
          <small>Fasilitas asli avg Lv.${avgLvl} · Kas $${(selected.startingBalanceUsd / 1_000_000).toFixed(1)}M · Rep ${selected.reputation} · Target: ${esc(selected.objectiveText)}</small>
          <div class="hm-nc-identity-line">Identitas awal: <b id="hm-nc-original-name">${esc(selected.name)}</b><span class="hm-nc-swatch" id="hm-nc-original-swatch" style="background:${base.primary}"></span><code id="hm-nc-original-hex">${base.primary.toUpperCase()}</code></div>
        </div>
      </div>`;
    }
    const draftNote = selected
      ? `Draft tim: <b>${esc(selected.name)}</b> (${selected.short}) · save aktif <b>${esc(playerTeamName())}</b> belum berubah.`
      : `Pilih satu tim sebagai draft. Save aktif <b>${esc(playerTeamName())}</b> belum berubah.`;
    return `<div class="hm-nc-livery-row" role="group" aria-label="Pilih tim F1 2026">${liveryRow}</div>
      ${detail}
      <div class="hm-nc-team-actions">
        <button class="hm-mini-go hm-nc-go-primary" id="hm-nc-use-team" type="button" ${selected ? '' : 'disabled'}>PAKAI LANGSUNG →</button>
        <button class="hm-mini-go hm-nc-edit-btn" id="hm-nc-edit-team" type="button" ${selected ? '' : 'disabled'}>EDIT IDENTITAS</button>
      </div>
      <div class="hm-nc-draft-bar">
        <span class="hm-ot-note">${draftNote}</span>
        <button class="hm-mini-go" id="hm-start-team-draft" type="button" ${selected ? '' : 'disabled'}>MULAI KARIER DENGAN TIM INI →</button>
      </div>
      ${renderNewCareerTrcPicker()}
      ${renderNewCareerPreSeasonToggle()}`;
  }

  function renderModeATeamEditor(): string {
    const team = newCareerTeamDraft ? TEAMS_DATABASE.find((t) => t.short === newCareerTeamDraft) ?? null : null;
    if (!team) return renderModeATeamPicker();
    const base = baseLiveryFor(team);
    const d = newCareerTeamEditDraft;
    const color = /^#[0-9a-fA-F]{6}$/.test(d.color) ? d.color.toLowerCase() : base.primary;
    const palette = NC_PALETTE.map((hex) => {
      const active = color === hex;
      return `<button class="hm-nc-swatch-btn ${active ? 'active' : ''}" data-nc-paint="${hex}" aria-label="Warna ${hex}" aria-pressed="${active}" style="--swatch:${hex}" type="button"></button>`;
    }).join('');
    return `<div class="hm-nc-edit-layout">
        <div class="hm-nc-edit-preview">
          <div id="hm-nc-edit-car">${teamCar(team, editPaintLivery(color))}</div>
          <div class="hm-nc-identity-line">Pratinjau: <b id="hm-nc-edit-preview-name">${esc(d.name.trim() || team.name)}</b><span class="hm-nc-swatch" id="hm-nc-edit-preview-swatch" style="background:${color}"></span><code id="hm-nc-edit-preview-hex">${color.toUpperCase()}</code></div>
          <small class="hm-nc-edit-base-note">Asli: ${esc(team.name)} · ${base.primary.toUpperCase()} · pembalap &amp; performa tidak berubah.</small>
        </div>
        <div class="hm-nc-edit-fields">
          <label for="hm-nc-edit-name">Nama tim<input id="hm-nc-edit-name" class="hm-ct-input" data-nc-edit-field="name" type="text" maxlength="28" placeholder="Nama tim" value="${esc(d.name)}" autocomplete="off" /></label>
          <div class="hm-nc-edit-color-row">
            <label class="hm-nc-color-label" for="hm-nc-edit-color">Warna utama</label>
            <div class="hm-nc-color-controls">
              <input id="hm-nc-edit-color" class="hm-nc-color-input" data-nc-edit-field="color" type="color" value="${color}" />
              <span class="hm-nc-swatch hm-nc-swatch-lg" id="hm-nc-edit-swatch" style="background:${color}"></span>
              <code id="hm-nc-edit-hex">${color.toUpperCase()}</code>
            </div>
          </div>
          <div class="hm-nc-palette" role="group" aria-label="Palet warna utama">${palette}</div>
        </div>
      </div>
      ${newCareerError ? `<div class="hm-ct-error" role="alert">${esc(newCareerError)}</div>` : ''}
      <div class="hm-nc-edit-actions">
        <button class="hm-mini-go hm-nc-back" id="hm-nc-cancel-edit" type="button">← Batalkan edit</button>
        <button class="hm-mini-go hm-nc-go-primary" id="hm-nc-save-edit" type="button">LANJUT KE PROFIL →</button>
      </div>`;
  }

  function renderProfileDraftStep(): string {
    const draft = newCareerProfileDraft;
    const team = draft ? {short:draft.teamShort,livery:draft.livery} : null;
    if (!draft || !team) return renderModeATeamPicker();
    if (!draft.reviewed) return `<form class="nc-person" id="nc-person">
      <div><div id="nc-avatar">${principalAvatar(draft.avatar??0,draft.color)}</div>
      <button type="button" id="nc-face" class="hm-mini-go">Ganti wajah ↻</button></div>
      <div><strong id="hm-nc-profile-name">${esc(draft.teamName)}</strong>
      <label>Team Principal<input maxlength="28" required id="nc-name" value="${esc(draft.principalName)}"></label>
      <label>Negara<input maxlength="40" required id="nc-country" value="${esc(draft.country??'Indonesia')}"></label>
      <div class="hm-nc-edit-actions"><button type="button" class="hm-mini-go" id="hm-nc-profile-back">← Tim</button>
      <button type="submit" id="nc-review" class="hm-mini-go hm-nc-go-primary">Tinjau →</button></div></div>
    </form>`;
    return `<div class="hm-nc-profile-card" id="hm-nc-profile-draft" data-profile-team="${draft.teamShort}" data-profile-edited="${draft.edited}">
        <div class="hm-nc-profile-car"><div id="nc-avatar">${principalAvatar(draft.avatar??0,draft.color)}</div>${teamCar(team, draft.livery)}</div>
        <div class="hm-nc-profile-info">
          <div class="hm-nc-profile-head">
            <strong id="hm-nc-profile-name">${esc(draft.teamName)}</strong>
            <span class="hm-nc-badge ${draft.edited ? 'edited' : ''}" id="hm-nc-profile-mode">${draft.source==='MODE_B'?'TIM KE-12':draft.edited ? 'HASIL EDIT IDENTITAS' : 'PAKAI LANGSUNG'}</span>
          </div>
          <div class="hm-nc-profile-lines">
            <div class="hm-nc-line"><small>Tim</small><b id="hm-nc-profile-team">${esc(draft.teamName)} · ${draft.teamShort}</b></div>
            <div class="hm-nc-line"><small>Asal tim</small><b>${esc(draft.sourceTeamName)}</b></div>
            <div class="hm-nc-line"><small>Markas</small><b>${esc(draft.base)}</b></div>
            <div class="hm-nc-line"><small>Mobil</small><b>${esc(draft.powerUnit)} · Rating ${draft.rating}</b></div>
            <div class="hm-nc-line"><small>Warna utama</small><b class="hm-nc-color-value"><span class="hm-nc-swatch" id="hm-nc-profile-swatch" style="background:${draft.color}"></span><code id="hm-nc-profile-hex">${draft.color.toUpperCase()}</code></b></div>
            <div class="hm-nc-line"><small>Team Principal</small><b id="hm-nc-profile-principal">${esc(draft.principalName)} · ${esc(draft.country??'')}</b></div>
          </div>
        </div>
      </div>
      <div class="hm-nc-draft-note">Mulai karier akan mengganti save <b>${esc(playerTeamName())}</b>.</div>
      <div class="hm-nc-edit-actions">
        <button class="hm-mini-go hm-nc-back" id="hm-nc-profile-back" type="button">← Ubah profil</button>
        <button class="hm-mini-go hm-nc-go-primary" id="hm-start-team-draft" type="button">MULAI KARIER DENGAN TIM INI →</button>
      </div>`;
  }

  function renderNewCareerWizard(): string {
    const step = newCareerWizardStep;
    const isModeStep = step === 'mode';
    const isModeB = step === 'MODE_B';
    const isProfile = step === 'PROFILE';
    const profileName = getLocalProfileName();
    const pathChooser = `<div class="hm-nc-mode-grid" role="group" aria-label="Pilih jalur karier">
      <button class="hm-nc-mode-card" id="hm-nc-path-a" data-nc-path="MODE_A" type="button">
        <span class="hm-nc-mode-icon hm-nc-mode-icon-a" aria-hidden="true"></span>
        <span class="hm-nc-mode-copy">
          <strong>Pimpin tim yang ada</strong>
          <small>Pilih satu dari 11 tim. Identitas tim bisa diubah.</small>
        </span>
        <b aria-hidden="true">→</b>
      </button>
      <button class="hm-nc-mode-card" id="hm-nc-path-b" data-nc-path="MODE_B" type="button">
        <span class="hm-nc-mode-icon hm-nc-mode-icon-b" aria-hidden="true"></span>
        <span class="hm-nc-mode-copy">
          <strong>Buat tim sendiri</strong>
          <small>Tentukan nama dan warna mobil dari awal.</small>
        </span>
        <b aria-hidden="true">→</b>
      </button>
    </div>`;
    const stepNav = `<div class="hm-nc-step-nav">
      <button class="hm-mini-go hm-nc-back" id="hm-nc-back-mode" data-nc-back="mode" type="button">← Kembali ke pilihan mode</button>
      <span class="hm-ot-note">Jalur: <b>${isModeB ? 'Buat tim sendiri' : 'Pimpin tim yang ada'}</b> · draft belum mengubah save aktif</span>
    </div>`;
    const title = isModeStep
      ? 'NEW CAREER WIZARD · JALUR KARIER'
      : isProfile
        ? 'NEW CAREER WIZARD · PROFIL TEAM PRINCIPAL'
        : isModeB
          ? 'NEW CAREER WIZARD · MODE B · BUAT TIM SENDIRI (TIM KE-12)'
          : step === 'EDIT_TEAM'
            ? 'NEW CAREER WIZARD · EDIT IDENTITAS TIM'
            : 'NEW CAREER WIZARD · MODE A · 11 TIM F1 2026';
    const sub = isModeStep
      ? `Selamat datang, ${esc(profileName)}. Bagaimana kamu ingin memulai musim ini?`
      : isProfile
        ? 'Draft tim dan warna sudah diteruskan ke profil. Periksa ringkasan sebelum memulai musim.'
        : isModeB
          ? 'Buat tim sendiri — 11 tim F1 2026 tetap utuh; semua 7 fasilitas wajib mulai Lvl 1.'
          : step === 'EDIT_TEAM'
            ? 'Edit nama dan warna utama tanpa mengubah pembalap, performa, atau save aktif.'
            : 'Pilih 1 tim — Pakai langsung atau Edit identitas; save aktif tidak berubah.';
    let body = '';
    if (isModeStep) {
      body = `${pathChooser}
        <div class="hm-nc-draft-note">Semua pilihan di wizard ini masih berupa <b>draft</b>. Tim aktif <b>${esc(playerTeamName())}</b> (${state.playerTeamId}) dan save karier tidak berubah sampai kamu menekan tombol mulai.</div>`;
    } else if (isModeB) {
      body = `${stepNav}${renderCustomTeamForm()}`;
    } else if (step === 'MODE_A') {
      body = `${stepNav}${renderModeATeamPicker()}`;
    } else if (step === 'EDIT_TEAM') {
      body = `${stepNav}${renderModeATeamEditor()}`;
    } else if (isProfile) {
      body = renderProfileDraftStep();
    }
    return `<div class="hm-help-backdrop" id="hm-newcareer-backdrop">
      <div class="hm-help-modal">
        <div class="hm-help-head">
          <div>
            <strong>${title}</strong>
            <span>${sub}</span>
          </div>
          <button class="hm-guide-close" id="hm-close-newcareer" type="button" aria-label="Tutup wizard">✕</button>
        </div>
        ${body}
        <div class="hm-help-foot hm-nc-foot">
          <span class="hm-ot-note">${isModeStep ? 'Belum ada perubahan pada karier aktif.' : isProfile ? 'Draft profil siap; mulai karier akan mengganti save aktif.' : 'Memulai karir baru menghapus save karir berjalan (termasuk nama kustom VIP).'}</span>
          <button class="hm-mini-go" id="hm-newcareer-cancel" type="button">BATAL</button>
        </div>
      </div>
    </div>`;
  }

  // ===== TASK-03: Mode B form (nama, singkatan 3 huruf, 3 warna livery, 3 preset kas) =====
  let customPage = 0;
  function customPreview() {
    const d = newCareerCustomDraft;
    const livery = {primary:d.primary,secondary:d.secondary,accent:d.accent};
    return teamCar({short:(d.short?.toUpperCase() || 'NEW') as TeamShort,livery}) + '<strong>'+esc(d.name || 'Tim ke-12')+'</strong>';
  }
  function renderCustomTeamForm(): string {
    const presetCards = CUSTOM_TEAM_PRESET_IDS.map((id) => {
      const p = CUSTOM_TEAM_PRESETS[id];
      const active = newCareerPreset === id;
      return `<button class="hm-ct-preset ${active ? 'active' : ''}" data-ct-preset="${id}" type="button">
        <strong>${esc(p.label)}${active ? ' · DIPILIH' : ''}</strong>
        <small>Kas $${(p.startingBalanceUsd / 1_000_000).toFixed(0)}M · Rep ${p.reputation} · Target: ${esc(p.objectiveText)}</small>
        <small>${esc(p.blurb)}</small>
      </button>`;
    }).join('');
    const d = newCareerCustomDraft;
    return `<div class="ct-studio">
      <nav>${['Identitas','Anggaran','Teknis'].map((label,i)=>`<button type="button" data-ct-page="${i}" aria-pressed="${customPage===i}">${label}</button>`).join('')}</nav>
      <div class="ct-body" ${customPage===0?'':'hidden'}>
      <aside id="ct-preview">${customPreview()}</aside><div class="hm-ct-form">
      <div class="hm-ct-row">
        <label>Nama tim<input class="hm-ct-input" data-ct-field="name" type="text" maxlength="28" placeholder="mis. Nusantara Racing" value="${esc(d.name)}" /></label>
        <label>Singkatan 3 huruf<input class="hm-ct-input" data-ct-field="short" type="text" maxlength="3" placeholder="NUS" value="${esc(d.short)}" /></label>
      </div>
      <div class="hm-ct-row">
        <label>Nama parodi (opsional)<input class="hm-ct-input" data-ct-field="parodyName" type="text" maxlength="28" placeholder="default = nama tim" value="${esc(d.parodyName ?? '')}" /></label>
        <label>Markas (opsional)<input class="hm-ct-input" data-ct-field="base" type="text" maxlength="24" placeholder="default = Silverstone, UK" value="${esc(d.base ?? '')}" /></label>
      </div>
      <div class="hm-ct-colors">
        <label>Livery 1<input class="hm-ct-color" data-ct-field="primary" type="color" value="${esc(d.primary)}" /></label>
        <label>Livery 2<input class="hm-ct-color" data-ct-field="secondary" type="color" value="${esc(d.secondary)}" /></label>
        <label>Livery 3<input class="hm-ct-color" data-ct-field="accent" type="color" value="${esc(d.accent)}" /></label>
      </div>
      </div></div>
      <div ${customPage===1?'':'hidden'}><div class="hm-ct-presets">${presetCards}</div>
      <div class="hm-ct-note">Semua 7 fasilitas wajib mulai <b>Level 1</b> · preset kas tetap tunduk Cost Cap FIA $${ACTIVE_REGULATIONS.specs.costCapUsdM}M · grid 12 tim / 24 mobil dengan cut 8 mobil di Q1 (24 → 16 → 10).</div>
      </div>
      <div ${customPage===2?'':'hidden'}>${renderNewCareerTrcPicker()}${renderNewCareerPreSeasonToggle()}</div>
      <div class="ct-next">
        <span class="hm-ct-error" role="alert">${esc(newCareerError)}</span>
        <button class="hm-mini-go hm-nc-go-primary" id="hm-create-custom-team" type="button">Lanjut ke profil →</button>
      </div>
    </div>`;
  }

  function resetUiStateForCareer() {
    homePanel = 0;
    weekendPage = 0;
    fastSimReport = '';
    preSeasonProgram = 'LONG_RUN_TYRE';
    exitClause = false;
    standingsSub = 'TEAMS';
    helpModalOpen = false;
    newCareerModalOpen = false;
    selectedDriverProfileId = null;
    driverProfileStatsTab = 'ALL_TIME';
    // TASK-03: reset draft wizard Mode B / TASK-05: draft edit identitas & profil tim.
    newCareerWizardMode = 'MODE_A';
    newCareerWizardStep = 'mode';
    newCareerTeamDraft = null;
    newCareerTeamEditDraft = { name: '', color: '', edited: false };
    newCareerProfileDraft = null;
    newCareerPreset = 'UNDERDOG';
    newCareerError = '';
    // TASK-04: reset pilihan paket TRC wizard.
    newCareerTrcChoice = 'DEFAULT';
    newCareerTrcSupplier = null;
    newCareerCustomDraft.name = '';
    newCareerCustomDraft.short = '';
    newCareerCustomDraft.parodyName = '';
    newCareerCustomDraft.base = undefined;
    newCareerCustomDraft.primary = '#00d2ff';
    newCareerCustomDraft.secondary = '#161c28';
    newCareerCustomDraft.accent = '#e10600';
    // TASK-05: reset draft jam dyno & durasi kontrak sewa PU.
    ptDraft = { icePower: 10, mgukHybrid: 10, thermalDurability: 10, fuelEfficiency: 10, leaseSeasons: 2 };
    // TASK-06: reset draft R&D (fokus Manual/Auto-Engineer).
    rdDraft = {
      part: 'FRONT_WING',
      mode: 'DESIGN',
      wt: 20,
      cfd: 200,
      eng: 2,
      intensity: 'NORMAL',
      focusMode: 'MANUAL',
      focus: {},
    };
    carsSub = 'DEV';
    driversSub = 'MY_TEAM';
    staffSub = 'LEADS';
    finSub = 'LEDGER';
    scoutTierFilter = 'ALL';
    negTargetId = null;
    staffMarketKind = 'CAR_ENGINEER';
    negDraft = { role: 'MAIN', seat: 1, salaryM: 5, years: 2, signingBonusM: 1, offerRole: 'EQUAL' };
    lastContinueLog = [];
    lastContinueReason = '';
    for (const dem of Object.values(driverDemands)) dem.met = false;
  }

  function savePrincipal() {
    const d=newCareerProfileDraft;
    if(!d?.reviewed||!d.country)return;
    state.principal={name:d.principalName,country:d.country,avatar:d.avatar??0};
    saveCareerState(state);
  }
  function startNewCareerWithTeam(teamShort: TeamShort) {
    const team = getTeamById(teamShort);
    const profileDraft =
      newCareerProfileDraft && newCareerProfileDraft.source === 'MODE_A' && newCareerProfileDraft.teamShort === teamShort
        ? newCareerProfileDraft
        : null;
    state = resetCareerState(teamShort, trcChoiceFromDraft());
    savePrincipal();
    // TASK-05: terapkan identitas & warna hasil edit dari draft profil (bila ada).
    if (profileDraft?.edited) {
      const editedName = profileDraft.teamName.trim();
      if (editedName && editedName !== team.name) {
        state.customNameOverrides[`team:${teamShort}`] = editedName;
      }
      state.customNameOverrides[`${TEAM_LIVERY_OVERRIDE_PREFIX}${teamShort}`] = JSON.stringify(profileDraft.livery);
      saveCareerState(state);
    }
    applyStoredTeamLiveryOverrides();
    setPreSeasonTestingEnabled(state.seasonYear, wizardTesting);
    resetUiStateForCareer();
    selectedMailId = state.inbox[0]?.id ?? null;
    activeTab = 'home';
    otNotice = `NEW CAREER · ${playerTeamName()} (${state.playerTeamId}) · fasilitas asli diwarisi · kas $${Math.round(state.balanceUsd).toLocaleString('en-US')}`;
    sessionInHub = false;
    opts.onRoundChanged?.(state.currentRound);
    opts.onSyncCareer?.();
    render();
  }

  // ===== TASK-03: Mode B — Create 12th Team (24 mobil, fasilitas wajib Lvl 1) =====
  function startNewCareerWithCustomTeam() {
    const err = validateCustomTeamInput({
      name: newCareerCustomDraft.name ?? '',
      short: newCareerCustomDraft.short ?? '',
    });
    if (err) {
      newCareerError = err;
      render();
      return;
    }
    state = resetCareerStateForCustomTeam(newCareerCustomDraft, newCareerPreset, trcChoiceFromDraft());
    savePrincipal();
    setPreSeasonTestingEnabled(state.seasonYear, wizardTesting);
    resetUiStateForCareer();
    selectedMailId = state.inbox[0]?.id ?? null;
    activeTab = 'home';
    otNotice = `NEW CAREER · ${playerTeamName()} (${state.playerTeamId}) · TIM KE-12 · fasilitas Lv.1 · kas $${Math.round(state.balanceUsd).toLocaleString('en-US')}`;
    sessionInHub = false;
    opts.onRoundChanged?.(state.currentRound);
    opts.onSyncCareer?.();
    render();
  }

  function renderHomeClock(): string {
    const round = getRound(state.currentRound);
    const daysUntilRace = getDaysUntilRace(state);
    const atr = state.atrState;
    const nextOb = state.pendingObligations.find((o) => o.resolved === 'PENDING');
    const wkSum = opts.getWeekendSummary();
    const nextEventTitle = nextOb ? nextOb.title : daysUntilRace <= 0 ? 'RACE WEEKEND' : round.gp;
    const nextEventSub = nextOb
      ? `PR Obligation · Due ${fmtDate(nextOb.dueIso)}`
      : daysUntilRace <= 0
        ? `${round.circuit} · ${wkSum.sessionId}`
        : `${round.circuit} · ${round.dates} 2026`;
    return `<div class="hm-ot-clock-card">
      <div class="hm-ot-clock-cell">
        <small>CAREER DATE</small>
        <strong>${fmtDate(state.currentDateIso)}</strong>
        <span>R${round.round} · ${esc(round.gp)}</span>
      </div>
      <div class="hm-ot-clock-cell">
        <small>ATR PERIOD ${atr.periodIndex}</small>
        <strong>${atr.allocationPct}% ALLOC</strong>
        <span>WT ${atr.remainingWtRuns}/${atr.totalWtRuns} · CFD ${atr.remainingCfdRuns}/${atr.totalCfdRuns}</span>
      </div>
      <div class="hm-ot-clock-cell">
        <small>NEXT EVENT</small>
        <strong>${esc(nextEventTitle)}</strong>
        <span>${esc(nextEventSub)}</span>
      </div>
      <div class="hm-ot-clock-cell">
        <small>RACE WEEKEND</small>
        <strong>${daysUntilRace <= 0 ? (state.raceCompletedThisRound ? 'COMPLETED' : 'RACE DAY') : `H-${daysUntilRace}`}</strong>
        <span>${esc(round.gp)}</span>
      </div>
      <button class="hm-upg-btn hm-ot-continue-btn" data-ot-continue="1" type="button">➔ CONTINUE</button>
    </div>
    ${
      lastContinueLog.length
        ? `<div class="hm-ot-log"><b>LAST CONTINUE · ${esc(lastContinueReason)}</b>${lastContinueLog
            .map((e) => `<span>${esc(e)}</span>`)
            .join('')}</div>`
        : ''
    }`;
  }

  function renderHomeDriverCards(
    d0: DriverState,
    d1: DriverState,
    d0Rank: number,
    d1Rank: number,
  ): string {
    const card = (d: DriverState, rank: number, seat: 0 | 1, helmet: string) => {
      const full = drvFullName(d);
      const db = getDriverDbById(currentDriverIdForSeat(seat)) ?? getDriverDbByCode(d.code);
      const code = esc(db ? driverDisplayCode(db) : d.code);
      const parts = full.split(' ');
      return `<div class="hm-card hm-drv-card" data-jump="drivers">
        <div class="hm-rank-badge">${ord(rank)}</div>
        <span class="hm-drv-mood-tag emo-pill ${d.emotion.mood.toLowerCase()}">${d.emotion.mood}</span>
        ${makeDriverPortraitSvg(d.teamColor, helmet, d.number)}
        <div class="hm-drv-info">
          <span class="hm-drv-first">${esc(parts[0] ?? '')}</span>
          <strong class="hm-drv-last">${esc(parts.slice(1).join(' ')) || code}</strong>
          <span class="hm-ovr-pill">★ ${driverOvrForSeat(seat)}</span>
        </div>
        <div class="hm-card-foot">Car ${seat + 1} · ${code}</div>
      </div>`;
    };
    return card(d0, d0Rank, 0, '#161c28') + card(d1, d1Rank, 1, '#0f172a');
  }

  function renderHomeTeamCard(myRank: number): string {
    const boardLabel = getBoardConfidenceLabel(state.boardConfidence);
    const team = playerTeam();
    const crest = (playerTeamShortName().trim().charAt(0) || 'A').toUpperCase();
    return `<div class="hm-card hm-team-card" data-jump="board">
      <div class="hm-rank-badge up">${ord(myRank)} <i>▲</i></div>
      <div class="hm-team-brand">
        <div class="hm-crest" style="border-color:${team.color}"><span>${esc(crest)}</span></div>
        <div class="hm-brand-text">
          <strong>${esc(playerTeamShortName())}</strong>
          <small>${esc(team.base.toUpperCase())} · ${esc(team.powerUnit.toUpperCase())}</small>
        </div>
      </div>
      <div class="hm-kv-list">
        <div><span>Board Confidence</span><b class="cyan">${boardLabel} (${Math.round(state.boardConfidence)}%)</b></div>
        <div><span>Season Objective</span><b>${esc(boardObjective(state))}</b></div>
        <div><span>Team Reputation</span><b>${Math.round(state.teamReputation)} / 100</b></div>
      </div>
      <div class="hm-card-foot">Board</div>
    </div>`;
  }
  function renderHomeStandingsCard(
    teamStandings: ReturnType<typeof sortedTeamStandings>,
    drvStandings: ReturnType<typeof sortedDriverStandings>,
  ): string {
    return `<div class="hm-card hm-standings-card">
      <div class="hm-st-tabs">
        <button class="hm-st-tab ${standingsSub === 'TEAMS' ? 'active' : ''}" data-st="TEAMS" type="button">TEAMS</button>
        <button class="hm-st-tab ${standingsSub === 'DRIVERS' ? 'active' : ''}" data-st="DRIVERS" type="button">DRIVERS</button>
      </div>
      <div class="hm-st-list">
        ${
          standingsSub === 'TEAMS'
            ? teamStandings
                .map(
                  (t, i) => `<div class="hm-st-row ${t.short === state.playerTeamId ? 'mine' : ''}">
                    <span class="pos">${i + 1}</span>
                    <i class="bar" style="background:${t.color}"></i>
                    <span class="name">${esc(t.name)}</span>
                    <strong class="pts">${t.pts}</strong>
                  </div>`,
                )
                .join('')
            : drvStandings
                .map(
                  (d, i) => `<div class="hm-st-row ${d.isPlayer ? 'mine' : ''}">
                    <span class="pos">${i + 1}</span>
                    <i class="bar" style="background:${d.teamColor}"></i>
                    <span class="name">${renderDriverLink(d.dbId, esc(drvFullName(d)))}</span>
                    <strong class="pts">${d.pts}</strong>
                  </div>`,
                )
                .join('')
        }
      </div>
      <div class="hm-card-foot">Standings</div>
    </div>`;
  }

  function syncPracticeProfiles() {
    const circuit = getCircuitTechnicalProfile(state.currentRound);
    for (const i of [0, 1] as const) {
      const db = getDriverDbById(currentDriverIdForSeat(i));
      const driver = db ?? opts.getDrivers()[i];
      const eng = getRaceEngineerById(i ? state.raceEngineers.car2EngineerId : state.raceEngineers.car1EngineerId);
      getPracticeCar(i)?.configure({
        style: db?.drivingStyle ?? 'NEUTRAL', aero: circuit.aeroNeedPct, cooling: circuit.coolingNeedPct,
        weight: getCarWeightKg(state, i), comm: driver?.character.commSkill ?? .6,
        feedback: eng?.ratings.setupFeedback ?? 60, simulator: state.facilities.raceSimulator.lvl,
        adaptability: developDriver(state, currentDriverIdForSeat(i)).adaptability / 100,
      });
    }
  }

  function openPracticeGarage() {
    syncPracticeProfiles();
    const dialog = document.createElement('dialog');
    dialog.className = 'hm-practice-dialog';
    dialog.style.cssText = 'width:min(930px,92vw);max-height:85vh;background:#101722;color:#eef4ff;border:1px solid #415269;border-radius:12px;padding:20px;font:14px/1.5 system-ui;color-scheme:dark';
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    const issues = state.correlationIssues?.filter(x => x.status === 'MISMATCH' || x.status === 'FIXING');
    function draw() {
      dialog.innerHTML = `<button style="float:right" type="button">Tutup ×</button>
        <strong>FP GARAGE · ${esc(getCircuitTechnicalProfile(state.currentRound).tag)}</strong>
        <p>Garis putih = setup saat ini. Area hijau menyempit setelah lap bersih. Ubah saat di garasi FP.</p>
        ${issues?.length ? `<p style="color:#ffbd66">Korelasi aktif · ${issues.map(x => esc(x.partType + ' ' + x.status)).join(', ')}</p>` : ''}
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(340px,100%),1fr));gap:22px">
        ${([0, 1] as const).map(i => {
          const car = getPracticeCar(i);
          if (!car) return '';
          const locked = car.editable ? '' : 'disabled';
          const pit = car.heavyWear > 0 ? Math.ceil(70 / (car.heavyWear * (1 - car.saving))) : 0;
          const spread = Math.max(1, 5 - Math.floor(car.raceData / 3));
          return `<section><b>C${i+1} · ${esc(driverLabelForSeat(i))} · ${car.profile.style.replace(/_/g,' ')}</b>
            <div>${car.session()} / ${car.phase()} · ${car.profile.weight.toFixed(1)} kg · ${car.laps} lap bersih</div>
            <div>Familiarity ${Math.round(car.familiarity)}% · Confidence ${car.state.confidencePct}%</div>
            <p><label>Fuel <select data-fuel="${i}" ${locked}>${Object.entries(fuelLaps).map(([key,n]) =>
              `<option value="${key}" ${key === car.fuel ? 'selected' : ''}>${key} · ${n} lap</option>`).join('')}</select></label>
            <label>Fokus <select data-focus="${i}" ${locked}>${programs.map(key =>
              `<option ${key === car.focus ? 'selected' : ''}>${key}</option>`).join('')}</select></label></p>
            ${car.windows.map(w => `<div style="margin:12px 0">
              <label>${w.label} · ${w.name} ${w.value}
              <div style="height:9px;border-radius:4px;background:linear-gradient(to right,#344257 ${w.low}%,#16a97e ${w.low}% ${w.high}%,#344257 ${w.high}%);position:relative">
              <i style="position:absolute;left:${w.value}%;width:3px;height:11px;background:white"></i></div>
              <input style="width:100%" data-car="${i}" data-key="${w.key}" type="range" min="0" max="100" value="${w.value}" ${locked}></label>
              <small style="color:#96e8de">${w.hint}</small></div>`).join('')}
            <div>Low · ${car.peakSpeed ? car.peakSpeed.toFixed(0)+' km/h · '+car.bestLow.toFixed(3)+' s' : 'Belum ada data'}</div>
            <div>Heavy · ${car.heavyBrake ? car.heavyBrake.toFixed(0)+' °C rem · '+car.heavyWear.toFixed(2)+'% ban/lap' : 'Belum ada data'}</div>
            ${pit ? `Pit window (ban sama, sisa 30%) · L${Math.max(1,pit-spread)}–${pit+spread}` : ''}
          </section>`;
        }).join('')}</div>
        <small>Low + Qualifying Trim · 0.15–0.28 s di Q1–Q3. Heavy + Race Stint Trim · hemat ban 6–12% dan stabilisasi suhu. Balanced · pengumpulan data umum.</small>`;
      dialog.querySelector('button')!.onclick = () => dialog.close();
    }
    dialog.onchange = e => {
      const el = e.target as HTMLInputElement;
      const car = getPracticeCar(Number(el.dataset.car ?? el.dataset.fuel ?? el.dataset.focus));
      if (car?.editable) {
        const axis = car.windows.find(w => w.key === el.dataset.key);
        if (axis) car.state.setup[axis.key] = Number(el.value);
        else if (el.dataset.fuel) car.fuel = el.value as typeof car.fuel;
        else if (el.dataset.focus) car.focus = el.value as typeof car.focus;
        car.evaluate();
      }
      draw();
    };
    draw();
    dialog.showModal();
  }

  function renderHomePrepCard(
    round: ReturnType<typeof getRound>,
    wkSum: ReturnType<GameMenuOptions['getWeekendSummary']>,
  ): string {
    const trackPath = buildTrackSvgPath();
    const wkSchedule = buildWeekendSchedule(round);
    const wkCurIdx = Math.max(0, wkSchedule.findIndex((s) => s.id === wkSum.sessionId));
    return `<div class="hm-card hm-prep-card">
      <div class="hm-prep-hero">
        <svg class="hm-track-outline" viewBox="0 0 120 76">
          <path d="${trackPath}" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linejoin="round"/>
        </svg>
        <div class="hm-prep-title">
          <span class="hm-flag-bh"><i></i></span>
          <strong>${esc(round.circuit.toUpperCase())}</strong>
          <span class="hm-format-tag">${round.isSprint ? 'SPRINT' : 'STANDARD'} · ${round.timeOfDay}</span>
        </div>
      </div>
      <div class="hm-wknd-stepper" title="Klik sesi mana saja untuk langsung pindah ke 3D">
        ${[1, 2, 3]
          .map((dayIdx) => {
            const slots = wkSchedule.filter((s) => s.dayIndex === dayIdx);
            const dayName = slots[0]?.day ?? 'FRI';
            return `<div class="hm-wknd-day">
              <div class="hm-wknd-day-head">DAY ${dayIdx} · ${dayName}</div>
              <div class="hm-wknd-day-slots">
                ${slots
                  .map((slot) => {
                    const sIdx = wkSchedule.findIndex((s) => s.id === slot.id);
                    const cls = sIdx < wkCurIdx ? 'done' : sIdx === wkCurIdx ? 'active' : '';
                    return `<button class="hm-wk-step ${cls}" data-dev-sess="${slot.id}" type="button" title="${slot.day} ${slot.time} · ${slot.duration} · ${getParcFermeBadge(slot.setup)}">
                      <span class="hm-wk-step-id">${slot.id}${sIdx < wkCurIdx ? ' ✓' : ''}</span>
                      <span class="hm-wk-step-time">${slot.time}</span>
                    </button>`;
                  })
                  .join('')}
              </div>
            </div>`;
          })
          .join('')}
      </div>
      <div class="hm-wk-note">${
        round.isSprint
          ? `SPRINT WEEKEND · ${getParcFermeBadge(getSessionSetupState(round, wkSum.sessionId as WeekendSessionId))}`
          : `STANDARD WEEKEND · ${getParcFermeBadge(getSessionSetupState(round, wkSum.sessionId as WeekendSessionId))}`
      }</div>
      <div class="hm-kv-list">
        <div><span>Setup Confidence</span><b>C1 ${wkSum.verSetupPct}% · C2 ${wkSum.norSetupPct}%</b></div>
        <div><span>Next Session</span><b>${wkSum.sessionId} · ${round.dates} · R${round.round}/${CALENDAR_ROUND_COUNT}</b></div>
        <div><span>3D Circuit</span><b>${round.is3dReady ? `${esc(round.circuit.toUpperCase())} 1:1 READY` : 'BAHRAIN 1:1 (NEXT: MULTI-CIRCUIT)'}</b></div>
      </div>
      ${opts.getTyreAllocationHtml ? `<div class="hm-tyre-alloc">${opts.getTyreAllocationHtml()}</div>` : ''}
      <div class="hm-prep-actions">
        <button class="hm-launch-btn" id="hm-go-race-btn" type="button">${sessionInHub ? 'KEMBALI KE ' + wkSum.sessionId : 'ENTER ' + wkSum.sessionId + ' IN 3D'} →</button>
        <button class="hm-mini-go" id="hm-open-setup-btn" type="button">⚙ SETUP TUNER</button>
        <button class="hm-mini-go" id="hm-practice" type="button">FP GARAGE</button>
      </div>
      <div class="hm-card-foot">Race Weekend Preparation</div>
    </div>`;
  }
  function renderHomeEventsCard(): string {
    const events = getEvents();
    const groups: HubEventItem['group'][] = ['TODAY', 'IN 2 DAYS', 'IN 5 DAYS', 'IN 1 WEEK'];
    return `<div class="hm-card hm-events-card">
      <div class="hm-events-head">Upcoming Events</div>
      <div class="hm-events-scroll">
        ${groups
          .map((g) => {
            const list = events.filter((e) => e.group === g);
            if (!list.length) return '';
            return `<div class="hm-ev-group">
              <div class="hm-ev-gtitle">${g}</div>
              ${list
                .map(
                  (e) => `<button class="hm-ev-row ${e.kind}" data-ev-target="${e.targetTab}" type="button">
                    <span class="hm-ev-ico">${
                      e.kind === 'sponsor'
                        ? '🤝'
                        : e.kind === 'atr'
                          ? '⇄'
                          : e.kind === 'test'
                            ? '🔧'
                            : e.kind === 'race'
                              ? '🏁'
                              : '🏆'
                    }</span>
                    <span class="hm-ev-txt">
                      <strong>${esc(e.title)}</strong>
                      <small>${esc(e.subtitle)}</small>
                    </span>
                    <span class="hm-ev-arrow">↗</span>
                  </button>`,
                )
                .join('')}
            </div>`;
          })
          .join('')}
      </div>
    </div>`;
  }

  /** TASK-07: Low Spare Warning — Spec terbaru yang cadangan garasinya tinggal 0–1 unit. */
  function renderLowSpareWarning(): string {
    const alerts = getLowSpareAlerts(state);
    if (alerts.length === 0) return '';
    const detail = alerts
      .map((a) => {
        const meta = PART_TYPE_META[a.partType];
        return `${meta.label} Spec v${a.specVersion}: ${a.spares} spare${a.queued > 0 ? ` (+${a.queued} in production)` : ''} / cap ${a.cap}`;
      })
      .join(' · ');
    return `<div class="hm-ot-notice"><strong>LOW SPARE WARNING</strong> · ${esc(detail)} — produksi spare di tab <b>Cars → Warehouse &amp; Fitting</b> sebelum Race Weekend.</div>`;
  }

  /** TASK-08: banner briefing trek/cuaca H-2/H-1 di Home (email lengkapnya ada di Inbox tag RACE). */
  function renderWeeklyBriefingBanner(): string {
    const b = getWeeklyBriefing(state);
    if (!b) return '';
    const fc = b.forecasts.map((f) => `${esc(f.label)} ${f.airTempC}°C/${f.trackTempC}°C · hujan ${f.rainChancePct}%`).join(' · ');
    const spare = b.lowSpareAlerts > 0 ? `${b.lowSpareAlerts} spare kritis` : 'spare aman';
    return `<div class="hm-ot-notice"><strong>PRE-WEEKEND BRIEFING R${b.round} · ${esc(b.gp)}</strong> · ${esc(b.circuit)} — profil <b>${esc(b.profileTag)}</b> (aero ${b.aeroNeedPct} · cooling ${b.coolingNeedPct} · aspal ×${b.tyreWearFactor.toFixed(2)}) · H-${Math.max(0, b.daysUntilRace)} · proyeksi P${b.projectedPosition ?? '-'} · PU terendah ${Math.min(b.puConditionCar1, b.puConditionCar2).toFixed(0)}% · ${esc(spare)} · berat ${b.car1WeightKg.toFixed(1)}/${b.car2WeightKg.toFixed(1)} kg<br /><small>${fc} · akurasi ~${b.accuracyPct}% — detail di Inbox.</small></div>`;
  }

  /** TASK-20: banner tawaran Board (pemecatan / promosi) di Home. */
  function renderBoardPressureBanner(): string {
    ensurePressureState(state);
    const offers = state.pressureAndTargets.pendingOffers;
    if (offers.length === 0) return '';
    const dismissal = offers.find((o) => o.kind === 'DISMISSAL_RESCUE');
    const head = dismissal
      ? `BOARD DISMISSAL · ${esc(playerTeamName())} memecatmu (${state.pressureAndTargets.dismissals}×) — pilih tim baru di tab Board`
      : `PROMOTION OFFER · ${offers.map((o) => esc(teamNameByShort(o.teamId))).join(' / ')} mengincar jasamu`;
    return `<div class="hm-ot-notice"><strong>${head}</strong> · buka tab Board untuk menerima kontrak.</div>`;
  }

  /** TASK-20: kartu target finis pre-race Car #1 / Car #2 (pilih sebelum GP dimulai). */
  function renderPreRaceTargetCard(): string {
    ensurePressureState(state);
    const round = getRound(state.currentRound);
    const lastBySeat = new Map(
      state.pressureAndTargets.lastOutcomes
        .filter((o) => o.season === state.seasonYear && o.round === state.currentRound)
        .map((o) => [o.seat, o] as const),
    );
    const row = (seat: 0 | 1): string => {
      const driverId = currentDriverIdForSeat(seat);
      const pick = getPreRaceTargetPick(state, seat);
      const baseline = getQualifyingTargetPosition(state, driverId);
      const last = lastBySeat.get(seat);
      const buttons = DRIVER_TARGET_TIERS.map((tier) => {
        const meta = DRIVER_TARGET_TIER_META[tier];
        const pos = getPreRaceTargetPosition(state, driverId, tier);
        const active = pick?.tier === tier;
        return `<button type="button" class="hm-mini-go" data-target-seat="${seat}" data-target-tier="${tier}"${state.raceCompletedThisRound ? ' disabled' : ''} style="${active ? 'border-color:#57cbbb;color:#57cbbb' : ''}">${esc(meta.label)} · P${pos}${active ? ' ✓' : ''}</button>`;
      }).join('');
      const status = last
        ? `Hasil GP: ${last.outcome === 'ACHIEVED' ? `TERCAPAI (+$${Math.round(last.bonusUsd / 1000)}k, morale +${last.moraleDelta})` : last.outcome === 'UNDERESTIMATED' ? `TERLALU RENDAH untuk bintang (morale ${last.moraleDelta})` : last.outcome === 'DNF' ? 'DNF' : `MISS · target P${last.targetPosition}, finis P${last.finishPosition ?? '-'}`}`
        : pick
          ? `Target aktif: minimal P${getPreRaceTargetPosition(state, driverId, pick.tier)}`
          : `Belum ada target — baseline P${baseline || '-'}`;
      return `<div class="hm-row-card">
        <div><strong>Car #${seat + 1} · ${esc(driverLabelForSeat(seat))}</strong><small>${esc(status)}</small></div>
        <div class="hm-row-right" style="display:flex;gap:6px;flex-wrap:wrap">${buttons}</div>
      </div>`;
    };
    return `<div class="hm-card hm-sub-card">
      <div class="hm-events-head">Pre-Race Finish Target · R${round.round} ${esc(round.gp)}</div>
      <div class="hm-table-list">${row(0)}${row(1)}</div>
      <div class="hm-ot-note">Conservative / Realistic / Ambitious dipilih sebelum GP: tercapai → bonus kas + morale + lonjakan Driver Confidence GP berikutnya; Ambitious = beban mental −6 morale sebelum start; Conservative untuk bintang (baseline P1–P3) = merasa diremehkan. Target terkunci setelah balapan ronde ini selesai.</div>
    </div>`;
  }

  function renderHome(): string {
    const drvs = opts.getDrivers();
    const d0 = drvs[0];
    const d1 = drvs[1];
    const teamStandings = sortedTeamStandings();
    const drvStandings = sortedDriverStandings();
    const myRank = teamStandings.findIndex((t) => t.short === state.playerTeamId) + 1;
    const d0Rank = drvStandings.findIndex((d) => d.id === d0.id) + 1;
    const d1Rank = drvStandings.findIndex((d) => d.id === d1.id) + 1;
    const round = getRound(state.currentRound);
    const wkSum = opts.getWeekendSummary();
    if (previewMobile || mobileHub.matches) {
      const team = playerTeam();
      const days = getDaysUntilRace(state);
      return `<div class="mp-home${previewMobile?'':' live-home'}">
        <div class="hm-ot-subtabs">
          ${['Overview','Team','Weekend','Events','Career'].map((title,i) =>
            `<button type="button" class="hm-ot-subtab" data-panel="${i}">${title}</button>`).join('')}
        </div>
        ${otNotice ? `<div class="hm-ot-notice">${esc(otNotice)}</div>` : ''}
        ${renderBoardPressureBanner()}
        ${renderLowSpareWarning()}
        <div class="mp-panel">
          <div class="mp-overview">
            <button class="mp-car" data-jump="cars" type="button">
              <small>CONSTRUCTOR · P${myRank} &nbsp; / &nbsp; ${esc(team.short)}</small>
              <strong>${esc(playerTeamName())}</strong>
              ${previewMobile?'':teamCar(team)}
              <span>${esc(team.short)}</span>
              <b>${esc(d0.code)} &nbsp; / &nbsp; ${esc(d1.code)} &nbsp; →</b>
            </button>
            <button class="mp-track" type="button" data-jump="calendar">
              <small>R${String(round.round).padStart(2,'0')} / ${CALENDAR_ROUND_COUNT} · ${esc(round.dates)} · ${days>0?'H−'+days:wkSum.sessionId}<span>Calendar ↗</span></small>
              <strong>${esc(round.location)}</strong>
              <svg viewBox="0 0 120 76" aria-hidden="true"><path d="${buildTrackSvgPath()}" fill="none" stroke="white" stroke-width="3" stroke-linejoin="round"/></svg>
              <b>${esc(round.circuit)} · ${round.laps} laps</b>
            </button>
          </div>
          ${previewMobile?renderHomeClock():`<div class="home-strip">
            <button type="button" data-jump="finances">$${(state.balanceUsd/1e6).toFixed(2)}M</button>
            <button type="button" data-jump="drivers">${esc(d0.code)} · ${esc(d1.code)} ↗</button>
            <button type="button" data-home-clock>${fmtDate(state.currentDateIso)} ▾</button>
          </div><div class="home-clock" hidden>${renderHomeClock()}</div>`}
          ${renderWeeklyBriefingBanner()}
        </div>
        <div class="mp-panel">
          <div class="hm-top-row">${renderHomeTeamCard(myRank)}${renderHomeDriverCards(d0,d1,d0Rank,d1Rank)}</div>
          ${renderHomeStandingsCard(teamStandings,drvStandings)}
        </div>
        <div class="mp-panel weekend-panel">${renderHomePrepCard(round,wkSum)}${renderPreRaceTargetCard()}${renderFastSimCard()}</div>
        <div class="mp-panel">${renderHomeEventsCard()}</div>
        <div class="mp-panel">${renderNewCareerBar()}${renderPreSeasonTestingCard()}</div>
      </div>`;
    }
    return `<div class="hm-bento">
      <div class="hm-left-col">
        <button type="button" class="mobile-gp" data-jump="calendar">
          <span><small>ROUND ${String(round.round).padStart(2,'0')} / ${CALENDAR_ROUND_COUNT}</small>
          <strong>${esc(round.gp)}</strong>${esc(round.circuit)}<b>${esc(round.dates)} · Calendar →</b></span>
          <svg viewBox="0 0 120 76" aria-hidden="true"><path d="${buildTrackSvgPath()}" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/></svg>
        </button>
        <div class="mobile-roster">${teamCar(playerTeam())}<div><strong>${esc(playerTeamShortName())}</strong><span>${esc(d0.code)} · ${esc(d1.code)}</span></div>
        <button type="button" data-jump="drivers">Drivers ›</button></div>
        ${renderHomeClock()}
        ${renderNewCareerBar()}
        ${otNotice ? `<div class="hm-ot-notice">${esc(otNotice)}</div>` : ''}
        ${renderBoardPressureBanner()}
        ${renderWeeklyBriefingBanner()}
        ${renderPreSeasonTestingCard()}
        ${renderLowSpareWarning()}
        <div class="hm-top-row">
          ${renderHomeTeamCard(myRank)}
          ${renderHomeDriverCards(d0, d1, d0Rank, d1Rank)}
        </div>
        ${renderPreRaceTargetCard()}
        <div class="hm-bottom-row">
          ${renderHomeStandingsCard(teamStandings, drvStandings)}
          ${renderHomePrepCard(round, wkSum)}
        </div>
        ${renderFastSimCard()}
      </div>
      ${renderHomeEventsCard()}
    </div>`;
  }
  /** TASK-24: kartu ⚡ Fast & Realistic Session Simulation (headless fisika f1Physics, deterministik). */
  function renderFastSimCard(): string {
    const ses = opts.getWeekendSummary();
    const isQuali = /^Q[123]$/.test(ses.sessionId) || /^SQ[123]$/.test(ses.sessionId);
    const isRace = ses.sessionId === 'RACE' || ses.sessionId === 'SPRINT';
    const btns: { mode: FastSimMode; label: string; hint: string }[] = [];
    if (isRace) {
      btns.push({
        mode: 'RACE',
        label: '⚡ SIMULATE SPRINT / RACE',
        hint: 'Lap penuh: pit stop, keausan PU, crash & spare part, evaluasi target + poin',
      });
      btns.push({ mode: 'REMAINDER', label: '⚡ SIM REMAINDER', hint: 'Selesaikan sisa balapan 3D yang sedang berjalan' });
    } else if (isQuali) {
      btns.push({ mode: 'SESSION', label: `⚡ SIMULATE ${ses.sessionId}`, hint: 'Simulasi segmen kualifikasi yang sedang berjalan' });
      btns.push({ mode: 'QUALI_FULL', label: '⚡ SIMULATE QUALIFYING PENUH', hint: 'Q1 → Q2 → Q3 (atau SQ1 → SQ2 → SQ3) sekaligus' });
      btns.push({ mode: 'REMAINDER', label: '⚡ SIM REMAINDER', hint: 'Sisa waktu sesi kualifikasi berjalan' });
    } else {
      btns.push({ mode: 'SESSION', label: `⚡ SIMULATE ${ses.sessionId}`, hint: 'FP penuh: FP Focus + alokasi ban wajib kembali' });
      btns.push({ mode: 'REMAINDER', label: '⚡ SIM REMAINDER', hint: 'Sisa waktu sesi FP berjalan' });
    }
    return `<div class="hm-card hm-sub-card">
      <div class="hm-events-head">⚡ FAST &amp; REALISTIC SESSION SIMULATION</div>
      <div class="hm-kv-list">
        <div><span>Metode</span><b>headless f1Physics · deterministik (tanpa angka acak)</b></div>
        <div><span>Sesi aktif</span><b>${esc(ses.sessionId)} · ${esc(ses.sessionTitle)}</b></div>
      </div>
      <div class="hm-ot-btn-row">
        ${btns
          .map(
            (b) =>
            `<button class="hm-mini-go" data-fastsim="${b.mode}" type="button" ${state.raceCompletedThisRound ? 'disabled' : ''} title="${esc(b.hint)}">${esc(b.label)}</button>`,
          )
          .join(' ')}
      </div>
      <div class="hm-ot-note">Simulasi memakai engine fisika yang sama dengan balapan 3D (slipstream, dirty air, degradasi ban, bahan bakar, PU wear, bobot mobil, grey-area, Driver Confidence). Hasil masuk ke weekend controller, alokasi ban FIA, serta recordRaceResult/recordSprintResult yang sama dengan 3D.</div>
      ${fastSimReport ? `<div class="hm-ot-notice"><b>SESSION REPORT</b> · ${esc(fastSimReport)}</div>` : ''}
      <div class="hm-card-foot">⚡ Simulate · Session Report</div>
    </div>`;
  }

  /** TASK-24: Hub Settings — toggle & program Pre-Season Testing 3 hari Bahrain (H-3 s.d. H-1 GP pembuka). */
  function renderPreSeasonTestingCard(): string {
    const year = state.seasonYear;
    const pst = loadPreSeasonTestingState(year);
    const day = preSeasonTestDay(state);
    const programBtns = PRE_SEASON_PROGRAMS.map(
      (p) =>
        `<button class="hm-nc-tab ${preSeasonProgram === p.id ? 'active' : ''}" data-pst-program="${p.id}" type="button" title="${esc(p.blurb)}">${esc(p.label)}</button>`,
    ).join('');
    const dayRows = pst.days
      .map((d) => {
        const label = d.program ? PRE_SEASON_PROGRAMS.find((p) => p.id === d.program)?.label ?? d.program : '—';
        return `<div><span>Hari ${d.day}</span><b>${d.done ? `✓ ${esc(label)}` : 'belum dijalankan'}</b></div>`;
      })
      .join('');
    const activeMeta = PRE_SEASON_PROGRAMS.find((p) => p.id === preSeasonProgram) ?? PRE_SEASON_PROGRAMS[0];
    const windowText = day
      ? `Hari ${day.day}/3 aktif · H-${day.daysUntilRace} menuju GP pembuka${day.done ? ' · hari ini selesai' : ''}`
      : pst.enabled
        ? 'menunggu jendela H-3 s.d. H-1 GP pembuka musim'
        : 'nonaktif';
    return `<div class="hm-card hm-sub-card">
      <div class="hm-events-head">PRE-SEASON TESTING 3 HARI BAHRAIN · ${year} · ${esc(preSeasonTestingSummary(year))}</div>
      <div class="hm-ot-btn-row">
        <button class="hm-mini-go" data-pst-toggle="1" type="button">${pst.enabled ? 'TOGGLE: ON — MATIKAN' : 'TOGGLE: OFF — NYALAKAN'}</button>
      </div>
      <div class="hm-ot-btn-row">${programBtns}</div>
      <div class="hm-ot-note">${esc(activeMeta.blurb)} · durasi ${Math.round(activeMeta.durationSec / 60)} menit · AI sandbagging ON · familiaritas naik dari lap bersih nyata.</div>
      <div class="hm-kv-list">
        ${dayRows}
        <div><span>Jendela</span><b>${esc(windowText)}</b></div>
      </div>
      <div class="hm-ot-btn-row">
        <button class="hm-mini-go" data-pst-run="${preSeasonProgram}" type="button" ${day && !day.done ? '' : 'disabled'}>RUN TEST DAY${day ? ` ${day.day}` : ''} →</button>
      </div>
      ${pst.lastNote ? `<div class="hm-ot-notice">${esc(pst.lastNote)}</div>` : ''}
      <div class="hm-card-foot">Hub Settings · Pre-Season Testing</div>
    </div>`;
  }

  function renderInbox(): string {
    const sel = state.inbox.find((m) => m.id === selectedMailId) ?? state.inbox[0];
    if (!sel) {
      return `<div class="hm-card hm-sub-card"><div class="hm-events-head">Inbox</div><p>Tidak ada pesan.</p></div>`;
    }
    // TASK-23: tombol SETUJU/TOLAK untuk email proposal FIA Regulation Vote yang masih OPEN.
    const voteProposal = sel.subject.includes(REGULATION_VOTE_MAIL_PREFIX)
      ? ensureRegulationVoting(state).proposals.find((p) => p.status === 'OPEN' && sel.subject.includes(p.title))
      : undefined;
    return `<div class="hm-split-view">
      <div class="hm-card hm-list-pane"><strong class="mail-count">Inbox · ${state.inbox.filter(m=>m.unread).length} belum dibaca</strong>
        ${state.inbox
          .map(
            (m) => `<button class="hm-mail-item ${m.id === sel.id ? 'active' : ''} ${m.unread ? 'unread' : ''}" data-mail="${esc(m.id)}" type="button">
              <div class="hm-mail-top"><span>${esc(m.tag)}</span><small>${esc(fmtDate(m.dateIso))}</small></div>
              <strong>${esc(m.subject)}</strong>
              <small>${esc(m.from)}</small>
            </button>`,
          )
          .join('')}
      </div>
      <div class="hm-card hm-detail-pane">
        <div class="hm-detail-meta"><span>${esc(sel.from)} · ${esc(sel.role)}</span><small>${esc(fmtDate(sel.dateIso))}</small></div>
        <h3>${esc(sel.subject)}</h3>
          <p>${esc(sel.body)}</p>${renderStaffOffers(sel.id)}
        ${otNotice ? `<div class="hm-ot-notice" role="status">${esc(otNotice)}</div>` : ''}
        <div class="hm-detail-actions">
          ${
            sel.subject.startsWith(GREY_AREA_RUMOR_MAIL_PREFIX) &&
              (normalizeGreyAreaProgram(state.greyAreaProgram).active?.heatPct ?? 0) >= GREY_AREA_WITHDRAW_HEAT_THRESHOLD
              ? `<button class="hm-upg-btn" data-grey-withdraw="1" type="button">TARIK MUNDUR SUKARELA — SELAMAT DARI DSQ/TD</button>`
              : ''
          }
          ${
            voteProposal && voteProposal.playerVote === 'PENDING'
              ? `<button class="hm-upg-btn" data-reg-vote="${esc(voteProposal.id)}:YES" type="button">SETUJU · ${esc(
                  voteProposal.title,
                )}</button>
                 <button class="hm-upg-btn" data-reg-vote="${esc(voteProposal.id)}:NO" type="button">TOLAK · ${esc(
                   voteProposal.title,
                 )}</button>`
              : ''
          }
          <button class="hm-launch-btn" data-ev-target="race" type="button">PROCEED TO RACE WEEKEND →</button>
        </div>
      </div>
    </div>`;
  }

  function renderCalendarOrCircuits(isCalendar: boolean): string {
    const currentRound = state.currentRound;
    const keyDatesCard = isCalendar
      ? `<div class="hm-card hm-sub-card hm-ot-keydates">
          <div class="hm-events-head">2026 ATR Period Reset &amp; FIA Summer Shutdown</div>
          <div class="hm-ot-chip-row">
            <span class="hm-status-tag">ATR RESET · 1 JAN</span>
            <span class="hm-status-tag">ATR RESET · 1 JUL</span>
            <span class="hm-status-tag sprint">SUMMER SHUTDOWN · 3–16 AUG</span>
            <span class="hm-status-tag ready">6 ATR PERIODS · ~60 DAYS</span>
          </div>
        </div>`
      : '';
    const compact = mobileHub.matches && !previewMobile;
    const outlines = [
  "16 54 39 63 51 57 65 59 108 29 98 18 79 9 62 20 55 35 36 34 33 44",
  "12 62 102 62 110 45 91 39 94 53 75 50 64 24 44 9 38 23 51 39 12 15 8 24 25 43",
  "12 54 48 41 62 24 72 28 79 20 92 27 108 43 84 49 37 20 10 12 10 20 37 32 49 48 29 58 22 53",
  "8 64 109 64 96 50 98 39 69 35 82 18 53 23 43 43 25 51 37 14 12 9",
  "8 58 90 16 109 10 109 20 84 31 77 41 60 43 54 50 35 52 19 65",
  "9 50 50 50 60 36 50 22 29 32 15 17 86 14 93 22 110 21 105 39 88 35 80 47 25 65",
  "8 57 28 62 45 49 53 51 109 18 99 10 75 27 65 24 44 37 34 36",
  "13 56 66 56 72 44 103 40 110 17 97 11 91 31 66 33 78 19 51 23 28 43 12 40 7 49",
  "10 62 107 61 96 49 105 29 90 12 64 22 75 35 49 46 58 19 28 15 14 29 33 42",
  "10 59 52 64 108 18 94 9 44 19 32 31 63 32 50 44 19 40",
  "12 51 38 63 60 43 83 61 109 35 95 12 79 20 69 13 45 32 28 16 9 24 22 34 44 43",
  "8 41 26 58 35 53 81 65 111 31 93 11 78 27 63 21 70 39 49 44 17 19",
  "9 60 97 60 106 43 82 36 98 16 65 12 55 27 27 36 49 46 17 45 9 32",
  "9 58 82 65 104 42 91 51 71 47 91 18 57 10 28 26 49 39 20 36",
  "8 61 45 61 50 56 89 56 110 48 101 22 85 10 72 17 63 34 32 37 26 45 9 46",
  "8 54 62 54 82 65 109 37 86 12 60 16 45 32 28 12 8 25 24 40",
  "7 63 111 63 111 35 68 35 68 49 48 49 48 27 34 25 29 10 8 16 19 42",
  "10 59 60 59 66 46 104 46 110 23 81 12 73 28 48 28 48 14 18 14 18 32 37 32 37 44 10 44",
  "10 60 52 60 45 46 53 35 65 41 76 29 87 34 111 12 20 21 13 34 32 31 38 40 19 43",
  "8 62 110 62 103 47 109 13 68 13 57 23 44 18 35 29 13 29 13 42 25 42 25 50 8 50",
  "9 56 44 64 78 53 108 23 96 10 39 12 20 29 48 43 64 26 78 32 55 52 18 43",
  "12 63 109 63 109 37 93 37 93 15 49 15 42 27 20 27 12 40 27 46",
  "8 59 82 64 109 44 88 34 99 17 69 10 53 31 42 15 11 26 30 40",
  "9 62 107 62 76 48 108 13 26 28 14 13 8 22 23 38 47 40 40 51 13 47"
];
    return `${keyDatesCard}${compact ? `<div class="round-picker"><button data-round-pick="${currentRound}">Aktif · R${currentRound}</button>${CALENDAR_ROUNDS.map(r=>`<button data-round-pick="${r.round}" aria-pressed="${r.round===currentRound}">R${r.round} · ${esc(r.location)} · ${r.dates}</button>`).join("")}</div>` : ""}
      <div class="hm-card hm-sub-card">
        <div class="hm-events-head">${
          isCalendar
            ? `2026 FIA Formula 1 Calendar · ${CALENDAR_ROUND_COUNT} Rounds · 6 Sprint Weekends`
            : 'Circuit & Weather Profiles (24 Circuits)'
        }</div>
        <div class="hm-table-list hm-calendar-list">
          ${CALENDAR_ROUNDS.map((r) => {
            const done = r.round < currentRound || (r.round === currentRound && state.raceCompletedThisRound);
            const active = r.round === currentRound && !state.raceCompletedThisRound;
            const schedule = buildWeekendSchedule(r);
            const shutdownHit = isCalendar && isSummerShutdown(r.startDate);
            return `<div class="hm-row-card hm-cal-row ${compact && r.round!==currentRound?"round-away":""} ${active ? 'active-row' : ''} ${done ? 'done-row' : ''}">
              ${compact ? `<figure><svg viewBox="0 0 120 76"><polygon points="${outlines[r.round-1]}" stroke="#64dcff" stroke-width="3" stroke-linejoin="round" fill="none"/></svg>Skema · R${r.round}</figure>` : ""}<div class="hm-cal-main">
                <strong>R${r.round} · ${esc(r.gp)}</strong>
                <small>${esc(r.circuit)} · ${esc(r.location)}, ${esc(r.country)} · ${r.dates} 2026</small>
                ${
                  isCalendar
                    ? `<div class="hm-cal-sched">${schedule
                        .map(
                          (s) =>
                            `<span class="hm-cal-chip ${
                              s.setup === 'OPEN' ? 'open' : s.setup === 'REOPENED' ? 'reopen' : 'locked'
                            }" title="${s.duration} · ${getParcFermeBadge(s.setup)}">${s.day} ${s.id} ${s.time}</span>`,
                        )
                        .join('')}</div>`
                    : `<div class="hm-cal-sched">
                        <span class="hm-cal-chip">${r.trackLengthM} m</span>
                        <span class="hm-cal-chip">${r.laps} LAPS</span>
                        <span class="hm-cal-chip">${r.timeOfDay}</span>
                        <span class="hm-cal-chip">CLIMATE: ${r.climateKey.toUpperCase()}</span>
                        <span class="hm-cal-chip">RACE ${getRaceStartTime(r)}</span>
                      </div>`
                }
              </div>
              <div class="hm-row-right">
                ${r.isSprint ? '<span class="hm-status-tag sprint">SPRINT</span>' : ''}
                ${r.isSaturdayRace ? '<span class="hm-status-tag">SAT RACE</span>' : ''}
                ${shutdownHit ? '<span class="hm-status-tag">SHUTDOWN</span>' : ''}
                ${r.is3dReady ? '<span class="hm-status-tag ready">3D READY</span>' : ''}
                ${done ? '<span class="hm-status-tag done">✓ DONE</span>' : ''}
                ${active ? `<button class="hm-mini-go" data-ev-target="race" type="button">RACE 3D →</button>` : ''}
              </div>
            </div>`;
          }).join('')}
        </div>
      </div>`;
  }
  function fittedRating(carKey: 'car1' | 'car2', part: PartType): number {
    const bpId = state.fittedSpecs[carKey][part];
    const bp = state.partBlueprints.find((b) => b.id === bpId);
    return bp?.perfRating ?? 50;
  }

  function renderRdDesignerCard(): string {
    const atr = state.atrState;
    const maxSlots = getMaxRdSlots(state);
    const remaining = atr.remainingWtRuns;
    const remainingCfd = atr.remainingCfdRuns;
    const pool = getRdPoolUsage(state);
    const maxPerProject = getMaxEngineersPerProject(state);
    const preview = previewRdProject(state, {
      partType: rdDraft.part,
      mode: rdDraft.mode,
      wtRuns: rdDraft.wt,
      cfdRuns: rdDraft.cfd,
      engineersAllocated: rdDraft.eng,
      intensity: rdDraft.intensity,
      focusMode: rdDraft.focusMode,
      focus: rdDraft.focus,
    });
    const slotFree = state.activeRdProjects.length < maxSlots;
    // TASK-04: paket Customer TRC mengunci pengembangan SUSPENSION di plafon pemasok.
    const suHeadroom = getTrcSuspensionHeadroom(state);
    const trcBlocked = rdDraft.part === 'SUSPENSION' && suHeadroom !== null && suHeadroom <= 0;
    // TASK-06: pool engineer pabrik dibagi bersama proyek Design (musim ini) & Research (musim depan).
    const poolBlocked = rdDraft.eng > pool.idleEngineers;
    const canStart =
      slotFree && !trcBlocked && !poolBlocked && rdDraft.eng <= maxPerProject &&
      remaining >= rdDraft.wt && remainingCfd >= rdDraft.cfd && state.balanceUsd >= preview.costUsd;
    const partOptions = PART_TYPES.map((p) => {
      const trcTag = p === 'SUSPENSION' && suHeadroom !== null ? ` · TRC plafon +${suHeadroom.toFixed(1)}` : '';
      const range = RD_PART_DURATION_RANGE[p];
      return `<option value="${p}" ${rdDraft.part === p ? 'selected' : ''}>${PART_TYPE_META[p].label} → ${PART_TYPE_META[p].mapsTo} · ${range.minDays}–${range.maxDays}d${trcTag}</option>`;
    }).join('');
    const modeOptions = (
      [
        ['DESIGN', '2026 Design (current season)'],
        ['RESEARCH', '2027 Research (carry-over pts)'],
      ] as const
    )
      .map(([v, l]) => `<option value="${v}" ${rdDraft.mode === v ? 'selected' : ''}>${l}</option>`)
      .join('');
    const intensityOptions = (
      [
        ['NORMAL', 'NORMAL · 1.0x cost / 1.0x time'],
        ['INTENSE', 'INTENSE · 1.4x cost / 0.75x time'],
        ['RUSHED', 'RUSHED · 1.8x cost / 0.55x time'],
      ] as const
    )
      .map(([v, l]) => `<option value="${v}" ${rdDraft.intensity === v ? 'selected' : ''}>${l}</option>`)
      .join('');
    const partRange = RD_PART_DURATION_RANGE[rdDraft.part];
    const subs = RD_FOCUS_SUB_ATTRIBUTES[rdDraft.part];
    const focusModeOptions = (
      [
        ['MANUAL', 'MANUAL SLIDERS · atur rasio sub-atribut sendiri'],
        ['AUTO_ENGINEER', 'AUTO-DELEGATE KE ENGINEER · TD/HoA pilih rasio optimal'],
      ] as const
    )
      .map(([v, l]) => `<option value="${v}" ${rdDraft.focusMode === v ? 'selected' : ''}>${l}</option>`)
      .join('');
    const manualFocusRows = subs
      .map((sub) => {
        const share = preview.focusShares[sub.key] ?? 0;
        const fallback = Math.round(100 / subs.length);
        const rawVal = Math.min(100, Math.max(0, Math.round(rdDraft.focus[sub.key] ?? fallback)));
        return `<label class="hm-ot-field hm-rd-focus-row">
          <span>${esc(sub.label)} · ${(share * 100).toFixed(0)}%</span>
          <input class="hm-rd-slider" type="range" min="0" max="100" step="5" value="${rawVal}" data-rd-focus="${sub.key}" />
          <small class="hm-ot-note">${esc(sub.hint)}</small>
        </label>`;
      })
      .join('');
    const autoShares = getRdFocusShares(rdDraft.part, computeAutoRdFocus(state, rdDraft.part));
    const autoFocusRows = subs
      .map((sub) => {
        const share = autoShares[sub.key] ?? 0;
        return `<div class="hm-rd-focus-row"><span class="hm-status-tag">${esc(sub.label)} · ${(share * 100).toFixed(0)}%</span><small class="hm-ot-note">${esc(sub.hint)}</small></div>`;
      })
      .join('');
    // Split kuota ATR terpakai: proyek Design (musim ini) vs Research (musim depan).
    const designProjects = state.activeRdProjects.filter((p) => p.mode === 'DESIGN');
    const researchProjects = state.activeRdProjects.filter((p) => p.mode === 'RESEARCH');
    const designWt = designProjects.reduce((s, p) => s + p.wtRuns, 0);
    const researchWt = researchProjects.reduce((s, p) => s + p.wtRuns, 0);
    const designCfd = designProjects.reduce((s, p) => s + p.cfdRuns, 0);
    const researchCfd = researchProjects.reduce((s, p) => s + p.cfdRuns, 0);
    const fitSign = preview.focusFitPct >= 0 ? '+' : '';
    return `<div class="hm-card hm-sub-card">
      <div class="hm-events-head">ATR Period ${atr.periodIndex} · Allocation ${atr.allocationPct}%</div>
      <div class="hm-kv-list">
        <div><span>Wind Tunnel Runs</span><b>${atr.remainingWtRuns} / ${atr.totalWtRuns} remaining</b></div>
        <div><span>CFD Items</span><b>${atr.remainingCfdRuns} / ${atr.totalCfdRuns} remaining</b></div>
        <div><span>ATR Terpakai · Design / Research</span><b>WT ${designWt} / ${researchWt} · CFD ${designCfd} / ${researchCfd}</b></div>
        <div><span>Design Centre Slots</span><b>${state.activeRdProjects.length} / ${maxSlots} active</b></div>
        <div><span>Engineer Pool · Design / Research / Idle</span><b>${pool.designEngineers} / ${pool.researchEngineers} / ${pool.idleEngineers} dari ${pool.poolSize}</b></div>
        <div><span>2027 Research Pts</span><b>${state.nextSeasonResearchPts}</b></div>
        <div><span>Mfg Discount / R&amp;D Speed</span><b>${getMfgDiscountPct(state).toFixed(1)}% / +${getRdSpeedBonusPct(state).toFixed(0)}%</b></div>
        <div><span>Summer Shutdown</span><b>${isSummerShutdown(state.currentDateIso) ? 'ACTIVE (FROZEN)' : 'INACTIVE'}</b></div>
      </div>
      <button class="hm-launch-btn" id="hm-open-livery-btn" type="button">🎨 OPEN 3D LIVERY &amp; SPONSOR STUDIO</button>
    </div>
    <div class="hm-card hm-sub-card">
      <div class="hm-events-head">R&amp;D Project Designer</div>
      <div class="hm-ot-form">
        <label class="hm-ot-field"><span>Part (6)</span><select class="hm-ot-input" data-rd-field="part">${partOptions}</select></label>
        <label class="hm-ot-field"><span>Mode</span><select class="hm-ot-input" data-rd-field="mode">${modeOptions}</select></label>
        <label class="hm-ot-field"><span>Fokus Area</span><select class="hm-ot-input" data-rd-field="focusMode">${focusModeOptions}</select></label>
        ${
          rdDraft.focusMode === 'MANUAL'
            ? `<div class="hm-rd-focus-box">${manualFocusRows}</div>`
            : `<div class="hm-rd-focus-box"><div class="hm-ot-note">Engineer memilih rasio optimal untuk ${esc(PART_TYPE_META[rdDraft.part].label)} sesuai seri mendatang &amp; OVR engineer:</div>${autoFocusRows}</div>`
        }
        <div class="hm-ot-grid3">
          <label class="hm-ot-field"><span>WT Runs (maks ${remaining})</span><input class="hm-ot-input" type="number" min="1" max="${Math.max(1, remaining)}" value="${rdDraft.wt}" data-rd-field="wt" /></label>
          <label class="hm-ot-field"><span>CFD Items (maks ${remainingCfd})</span><input class="hm-ot-input" type="number" min="1" max="${Math.max(1, remainingCfd)}" value="${rdDraft.cfd}" data-rd-field="cfd" /></label>
          <label class="hm-ot-field"><span>Engineers (1..${maxPerProject}, tersisa ${pool.idleEngineers})</span><input class="hm-ot-input" type="number" min="1" max="${maxPerProject}" value="${rdDraft.eng}" data-rd-field="eng" /></label>
        </div>
        <label class="hm-ot-field"><span>Intensity</span><select class="hm-ot-input" data-rd-field="intensity">${intensityOptions}</select></label>
        <div class="hm-ot-note">Durasi ${esc(PART_TYPE_META[rdDraft.part].label)}: ${partRange.minDays}–${partRange.maxDays} hari (proyek ini ${preview.totalDays} hari) · gain engineer diminishing returns · pool engineer &amp; kuota ATR dipakai bersama Design/Research.</div>
        <div class="hm-ot-preview">Estimasi: <b>$${(preview.costUsd / 1_000_000).toFixed(2)}M</b> · <b>${preview.totalDays} hari</b> · <b>ETA ${preview.etaIso}</b> · <b>+${preview.perfGain} rating</b> · <b>fokus ${fitSign}${preview.focusFitPct}%</b> · <b>risiko korelasi ~${preview.correlationRiskPct}%</b></div>
        <button class="hm-launch-btn" data-rd-start="1" type="button" ${canStart ? '' : 'disabled'}>${
          trcBlocked
            ? 'CUSTOMER TRC · SUSPENSION DI PLAFON PEMASOK'
            : !slotFree
              ? 'ALL SLOTS FULL'
              : poolBlocked
                ? 'POOL ENGINEER TIDAK CUKUP'
                : canStart
                  ? 'START R&D PROJECT'
                  : 'KAS / KUOTA TIDAK CUKUP'
        }</button>
      </div>
    </div>`;
  }

  // ===== TASK-04: kartu paket Customer TRC vs Full Works (tab Cars → Development) =====
  function renderTrcProgramCard(): string {
    const trc = state.trcProgram;
    const team = playerTeam();
    const isCustomer = trc.mode === 'CUSTOMER_TRC';
    const supplier = getTrcSupplierTeam(state);
    const cap = getTrcSuspensionCapRating(state);
    const headroom = getTrcSuspensionHeadroom(state);
    const kitDisc = getTrcSuspensionDiscountPct(state);
    const worksSuppliers = TEAMS_DATABASE.filter((t) => t.puStatus === 'WORKS');
    const pendingLabel = trc.pendingMode
      ? `${TRC_MODE_LABELS[trc.pendingMode]}${trc.pendingMode === 'CUSTOMER_TRC' && trc.pendingSupplierTeamId ? ` (pemasok ${trc.pendingSupplierTeamId})` : ''}`
      : '-';
    const canSwitchToCustomer = team.puStatus !== 'WORKS';
    const supplierButtons = canSwitchToCustomer
      ? worksSuppliers
          .map(
            (t) =>
              `<button class="hm-mini-go" data-trc-switch="CUSTOMER_TRC:${t.short}" type="button">${t.short} · ${esc(t.powerUnit)}</button>`,
          )
          .join('')
      : '';
    const switchRow = canSwitchToCustomer
      ? `<div class="hm-ot-btn-row">
          <button class="hm-mini-go" data-trc-switch="FULL_WORKS:" type="button">TRANSISI KE FULL WORKS (MUSIM DEPAN)</button>
        </div>
        <div class="hm-ot-btn-row">
          <span class="hm-ot-note">Customer TRC · pemasok Works:</span>${supplierButtons}
        </div>`
      : `<div class="hm-ot-note">${esc(team.name)} adalah tim pabrikan (Works) — gearbox &amp; suspension diproduksi mandiri (Full Works wajib).</div>`;
    return `<div class="hm-card hm-sub-card">
      <div class="hm-events-head">TRC PROGRAM · ${esc(TRC_MODE_LABELS[trc.mode])}</div>
      <div class="hm-kv-list">
        <div><span>Status Paket</span><b>${trc.mode === 'CUSTOMER_TRC' ? 'CUSTOMER TRC' : 'FULL WORKS'} · sejak musim ${trc.activeSinceSeason}</b></div>
        <div><span>Pemasok Gearbox + Suspension</span><b>${supplier ? `${esc(teamDisplayName(supplier, state.customNameOverrides))} (${supplier.short}) · ${esc(supplier.powerUnit)}` : 'Mandiri (in-house)'}</b></div>
        <div><span>Penghematan Cost Cap</span><b>$${getTrcCostCapSavingM(state).toFixed(1)}M / musim</b></div>
        <div><span>Slot Design Centre Ekstra</span><b>+${getTrcExtraRdSlots(state)} slot</b></div>
        <div><span>Plafon Rating SUSPENSION</span><b>${cap === null ? 'Tanpa plafon (mandiri)' : `${cap.toFixed(1)} · sisa ruang +${(headroom ?? 0).toFixed(1)}`}</b></div>
        <div><span>Diskon Kit Suspension/Gearbox</span><b>${kitDisc.toFixed(0)}% unit manufaktur</b></div>
        <div><span>Perubahan Dijadwalkan</span><b>${esc(pendingLabel)}${trc.pendingMode ? ` · mulai musim ${state.seasonYear + 1}` : ''}</b></div>
      </div>
      ${isCustomer ? `<div class="hm-ot-note">Performa suspensi/gearbox terkunci maksimal setara tim pemasok. Slot R&D yang dibebaskan dapat dipakai untuk Aero/Floor.</div>` : ''}
      ${switchRow}
      <div class="hm-ot-note">Transisi ke Full Works / ganti pemasok baru berlaku di awal musim berikutnya (Cost Cap: +$${TRC_CUSTOMER_COST_CAP_SAVING_M}M saat lepas Customer TRC, -$${TRC_CUSTOMER_COST_CAP_SAVING_M}M saat ambil Customer TRC · slot ekstra ${TRC_CUSTOMER_EXTRA_RD_SLOTS}).</div>
    </div>`;
  }

  // ===== TASK-06: kartu rekomendasi Lead Engineer (3–4 seri mendatang + Apply 1-klik) =====
  function renderLeadEngineerRecommendationCard(): string {
    const sug = getLeadEngineerRecommendation(state);
    if (!sug) {
      return `<div class="hm-card hm-sub-card">
        <div class="hm-events-head">Lead Engineer Upcoming-Races Recommendation</div>
        <div class="hm-ot-note">Tidak ada seri kalender tersisa untuk dianalisis musim ini.</div>
      </div>`;
    }
    const meta = PART_TYPE_META[sug.partType];
    const roundsChips = sug.upcomingRounds
      .map(
        (r) =>
          `<span class="hm-status-tag">R${r.round} · ${esc(r.gp)} · ${r.trackLengthM}m / ${r.laps}L${r.isSprint ? ' · SPRINT' : ''}</span>`,
      )
      .join('');
    const etaTag =
      sug.etaVsGpDays >= 0
        ? `SIAP ${sug.etaVsGpDays} HARI SEBELUM ${esc(sug.targetGp)}`
        : `TERLAMBAT ${Math.abs(sug.etaVsGpDays)} HARI DARI ${esc(sug.targetGp)}`;
    return `<div class="hm-card hm-sub-card hm-rd-advice">
      <div class="hm-events-head">Lead Engineer Upcoming-Races Recommendation</div>
      <div class="hm-kv-list">
        <div><span>Lead Engineer</span><b>${esc(sug.leadEngineerName)} · ${esc(sug.leadEngineerRole)}</b></div>
        <div><span>Rekomendasi Part</span><b>${meta.label} · fokus ${esc(sug.focusLabel)}</b></div>
        <div><span>Mode &amp; Headcount</span><b>${sug.mode === 'DESIGN' ? `Design ${state.seasonYear}` : `Research ${state.seasonYear + 1}`} · ${sug.intensity} · ${sug.engineersAllocated} engineers</b></div>
        <div><span>Alokasi ATR</span><b>WT ${sug.wtRuns} / CFD ${sug.cfdRuns}</b></div>
        <div><span>ETA vs GP Target</span><b>${sug.etaIso} → R${sug.targetRound} ${esc(sug.targetGp)} (${sug.targetDateIso})</b></div>
        <div><span>Estimasi</span><b>$${(sug.costUsd / 1_000_000).toFixed(2)}M · ${sug.totalDays} hari · +${sug.perfGain} rating</b></div>
        <div><span>Confidence</span><b>${sug.confidencePct}% · ${sug.focusMode === 'AUTO_ENGINEER' ? 'Auto-Delegate Focus' : 'Manual Focus'}</b></div>
        <div><span>Profil Sirkuit Target</span><b>${esc(sug.targetProfileTag)} (${esc(getCircuitTechnicalProfile(sug.targetRound).tag)}) · risiko korelasi ~${sug.correlationRiskPct}%</b></div>
      </div>
      <div class="hm-ot-chip-row">${roundsChips}</div>
      <div class="hm-ot-note">${esc(sug.rationale)}</div>
      <div class="hm-ot-note"><span class="hm-status-tag ${sug.etaVsGpDays >= 0 ? 'ready' : 'sprint'}">${etaTag}</span></div>
      ${sug.canStartNow ? '' : `<div class="hm-ot-note">Belum bisa dimulai: ${esc(sug.blockReason)}</div>`}
      <div class="hm-ot-btn-row">
        <button class="hm-launch-btn" data-rd-apply-suggestion="1" type="button" ${sug.canStartNow ? '' : 'disabled'}>APPLY ENGINEER SUGGESTION</button>
      </div>
    </div>`;
  }

  // ===== TASK-06: kartu Driver R&D Car Feedback pasca-balapan =====
  function renderDriverFeedbackCard(): string {
    const list = (state.rdDriverFeedback ?? []).slice(0, 6);
    return `<div class="hm-card hm-sub-card">
      <div class="hm-events-head">Driver R&amp;D Car Feedback (${state.rdDriverFeedback?.length ?? 0})</div>
      <div class="hm-ot-note">Laporan kelemahan mobil pasca-balapan dari kedua pembalap — akurasi mengikuti commSkill &amp; pengalaman.</div>
      <div class="hm-table-list">
        ${
          list.length
            ? list
                .map((f) => {
                  const meta = PART_TYPE_META[f.partType];
                  const sub = RD_FOCUS_SUB_ATTRIBUTES[f.partType].find((s) => s.key === f.focusKey);
                  return `<div class="hm-row-card hm-rd-feedback">
                    <div>
                      <strong>${esc(f.driverLabel)} · R${f.round} · ${meta.label}${sub ? ` → ${esc(sub.label)}` : ''}</strong>
                      <small>"${esc(f.quote)}"</small>
                      <small>Area: ${esc(f.areaLabel)} · akurasi laporan ~${f.accuracyPct}% · ${
                        f.accurate ? 'selaras telemetri' : 'bisa jadi bias persepsi'
                      }</small>
                    </div>
                    <div class="hm-row-right">
                      <button class="hm-mini-go" data-rd-feedback-apply="${f.partType}:${f.focusKey}" type="button">ARAHKAN KE PART INI</button>
                    </div>
                  </div>`;
                })
                .join('')
            : '<div class="hm-ot-note">Belum ada laporan pembalap — selesaikan satu Grand Prix untuk menerima feedback.</div>'
        }
      </div>
    </div>`;
  }

  // ===== TASK-08: kartu berat mobil 768 kg + Bare Carbon =====
  function renderCarWeightCard(): string {
    const prog = normalizeWeightProgram(state.weightProgram);
    const meta = CAR_WEIGHT_BUILD_META[prog.buildChoice];
    const titleSponsor = state.activeSponsors.find((s) => s.tier === 'TITLE') ?? state.activeSponsors[0];
    const sponsorName = titleSponsor ? sponsorDisplayName(getSponsorById(titleSponsor.sponsorId), titleSponsor.sponsorId) : '-';
    const buildButtons = (Object.keys(CAR_WEIGHT_BUILD_META) as CarWeightBuildChoice[])
      .map(
        (choice) =>
          `<button class="hm-mini-go" data-weight-build="${choice}" type="button" ${choice === prog.buildChoice ? 'disabled' : ''}>${esc(CAR_WEIGHT_BUILD_META[choice].label)} · ${CAR_WEIGHT_BUILD_META[choice].baseKg.toFixed(1)} kg</button>`,
      )
      .join('');
    const bareButton = (carIndex: 0 | 1) => {
      const applied = carIndex === 1 ? prog.bareCarbonThisRound.car2 : prog.bareCarbonThisRound.car1;
      return `<button class="hm-mini-go" data-bare-carbon="${carIndex}" type="button" ${applied ? 'disabled' : ''}>${applied ? `BARE CARBON CAR #${carIndex + 1} TERPAKAI RONDE INI` : `BARE CARBON CAR #${carIndex + 1} · −${BARE_CARBON_CUT_KG.toFixed(1)} kg`}</button>`;
    };
    return `<div class="hm-card hm-sub-card">
      <div class="hm-events-head">Car Weight Program · ${esc(meta.label)} (min ${CAR_WEIGHT_MIN_KG} kg)</div>
      <div class="hm-kv-list">
        <div><span>Build Aktif</span><b>${esc(meta.label)} · base ${meta.baseKg.toFixed(1)} kg</b></div>
        <div><span>Car #1 / Car #2</span><b>${getCarWeightKg(state, 0).toFixed(1)} kg (${getCarWeightPenaltySecPerLap(state, 0).toFixed(2)} dtk/lap) / ${getCarWeightKg(state, 1).toFixed(1)} kg (${getCarWeightPenaltySecPerLap(state, 1).toFixed(2)} dtk/lap)</b></div>
        <div><span>Sponsor Utama</span><b>${esc(sponsorName)} · trust ${titleSponsor ? titleSponsor.trustPct.toFixed(0) : '-'}%</b></div>
      </div>
      <div class="hm-ot-btn-row"><span class="hm-ot-note">Pilihan build:</span>${buildButtons}</div>
      <div class="hm-ot-btn-row">${bareButton(0)}${bareButton(1)}</div>
      <div class="hm-ot-note">Tiap +3 kg di atas ${CAR_WEIGHT_MIN_KG} kg ≈ +0.10 dtk/lap. ${esc(meta.note)} Bare Carbon memangkas ${BARE_CARBON_CUT_KG.toFixed(1)} kg gratis (1× per mobil per ronde) dengan harga −2 trust sponsor utama. Ganti build me-reset Bare Carbon ronde ini (cat baru).</div>
    </div>`;
  }

  // ===== TASK-08: kartu correlation mismatch (terbongkar di FP1) =====
  function renderCorrelationCard(): string {
    const pending = state.pendingCorrelationChecks ?? [];
    const issues = [...(state.correlationIssues ?? [])].reverse();
    if (pending.length === 0 && issues.length === 0) {
      return `<div class="hm-card hm-sub-card">
        <div class="hm-events-head">Correlation Check · Wind Tunnel/CFD vs Aspal</div>
        <div class="hm-ot-note">Belum ada proyek R&amp;D yang menunggu verifikasi FP1. Proyek Design/Research baru akan tercatat di sini dan correlation-nya terbongkar saat mobil turun di FP1 — terutama bila Wind Tunnel/CFD masih Lvl 1–2 atau mode RUSHED.</div>
      </div>`;
    }
    const pendingRows = pending
      .map((p) => {
        const meta = PART_TYPE_META[p.partType];
        return `<div class="hm-row-card"><div><strong>${meta.label} · Spec v${p.targetSpecVersion} (${p.season})</strong><small>${p.intensity} · est. pabrik +${p.factoryGain.toFixed(1)} rating · risiko correlation ~${p.correlationRiskPct}% — menunggu FP1</small></div><div class="hm-row-right"><span class="hm-ovr-pill">PENDING FP1</span></div></div>`;
      })
      .join('');
    const prevLabel = (issue: NonNullable<CareerStateV2['correlationIssues']>[number]): string => {
      const prev = state.partBlueprints
        .filter((b) => b.partType === issue.partType && b.season === issue.season && b.specVersion < issue.specVersion)
        .sort((a, b) => b.specVersion - a.specVersion)[0];
      return prev ? `Spec v${prev.specVersion}` : 'Spec lama';
    };
    const issueRows = issues
      .map((issue) => {
        const meta = PART_TYPE_META[issue.partType];
        const statusTag =
          issue.status === 'MISMATCH'
            ? '<span class="hm-status-tag sprint">MISMATCH</span>'
            : issue.status === 'FIXING'
              ? '<span class="hm-status-tag">FIXING · s/d ' + esc(issue.fixEndsIso ?? '-') + '</span>'
              : issue.status === 'CORRECTED'
                ? '<span class="hm-status-tag done">✓ CORRECTED</span>'
                : '<span class="hm-status-tag done">✓ ROLLED BACK</span>';
        const actions: string[] = [];
        if (issue.status === 'MISMATCH') {
          for (const carKey of issue.carsAffected) {
            if (issue.rolledBackCars.includes(carKey)) continue;
            const carIdx = carKey === 'car2' ? 1 : 0;
            actions.push(
              `<button class="hm-mini-go" data-corr-rollback="${issue.id}:${carIdx}" type="button">ROLLBACK CAR #${carIdx + 1} → ${esc(prevLabel(issue))}</button>`,
            );
          }
          actions.push(
            `<button class="hm-mini-go" data-corr-fix="${issue.id}" type="button">CORRELATION FIX · $${(CORRELATION_FIX_COST_USD / 1_000_000).toFixed(2)}M / ${CORRELATION_FIX_DAYS} hari</button>`,
          );
        }
        return `<div class="hm-row-card">
          <div>
            <strong>${meta.label} · Spec v${issue.specVersion} (${issue.season})</strong>
            <small>Terbongkar FP1 R${issue.detectedRound} · ${issue.detectedIso} · pabrik +${issue.factoryGain.toFixed(1)} vs aktual +${issue.actualGain.toFixed(1)} rating (−${issue.ratingLost.toFixed(1)}) · risiko semula ~${issue.correlationRiskPct}% (${issue.intensity}) · terpasang: ${issue.carsAffected.length ? issue.carsAffected.join(', ') : '-'}</small>
          </div>
          <div class="hm-row-right">${statusTag}${actions.join('')}</div>
        </div>`;
      })
      .join('');
    return `<div class="hm-card hm-sub-card">
      <div class="hm-events-head">Correlation Check · Wind Tunnel/CFD vs Aspal (${pending.length} pending · ${issues.length} issue)</div>
      <div class="hm-table-list">${pendingRows}${issueRows}</div>
      <div class="hm-ot-note">Mismatch baru ketahuan saat FP1: rating blueprint sudah dipotong sebesar selisihnya. Rollback butuh spare Spec lama di garasi (Cars → Warehouse), atau jalankan Correlation Fix singkat untuk memulihkan rating blueprint.</div>
    </div>`;
  }

  // ===== TASK-09: kartu inovasi grey-area / curang, Heat Meter 6 faktor & protes tim AI =====
  function renderGreyAreaCard(): string {
    const sourceName = (name: string) =>
      esc(carEngineerDisplayName(CAR_ENGINEERS_DATABASE.find(eng => eng.fullName === name), name));
    const prog = normalizeGreyAreaProgram(state.greyAreaProgram);
    const active = prog.active && prog.active.status === 'ACTIVE' ? prog.active : null;
    const suspicious = getSuspiciousRivals(state);
    const bannedNote = [
      prog.tdBannedParts.length
        ? `TD banned: ${prog.tdBannedParts
            .slice(0, 3)
            .map((b) => `${PART_TYPE_META[b.partType].label} (R${b.round})`)
            .join(', ')}`
        : '',
      prog.bannedNextSeasonParts.length
        ? `Dilarang musim ini: ${prog.bannedNextSeasonParts.map((p) => PART_TYPE_META[p].label).join(', ')}`
        : '',
    ]
      .filter(Boolean)
      .join(' · ');

    let activeBlock = '';
    if (active) {
      const meta = GREY_AREA_TIER_META[active.tier];
      const rawRate = active.mode === 'FULL_BLAST' ? active.fullBlastHeatPerRace : active.subtleHeatPerRace;
      const effRate = rawRate * (1 - active.packagingHeatReductionPct / 100);
      const heatPct = active.heatPct;
      const heatTag =
        heatPct >= GREY_AREA_WITHDRAW_HEAT_THRESHOLD
          ? '<span class="hm-status-tag sprint">RUMOR FIA AKTIF</span>'
          : '<span class="hm-status-tag ready">BELUM ADA RUMOR</span>';
      const copyInfo =
        active.tier === 'LEGAL_LOOPHOLE' && active.copyAtAbsRound !== null
          ? ` · ditiru rival ${Math.max(1, active.copyAtAbsRound - active.startedAbsRound)} seri lagi`
          : '';
      const modeButtons = (Object.keys(GREY_AREA_MODE_LABELS) as GreyAreaMode[])
        .map(
          (mode) =>
            `<button class="hm-mini-go" data-grey-mode="${mode}" type="button" ${active.mode === mode ? 'disabled' : ''}>${esc(
              GREY_AREA_MODE_LABELS[mode],
            )}${mode === 'SUBTLE' ? ' · Q3/overtake' : ' · tiap lap'}</button>`,
        )
        .join('');
      const withdrawDisabled = heatPct < GREY_AREA_WITHDRAW_HEAT_THRESHOLD ? 'disabled' : '';
      activeBlock = `<div class="hm-kv-list">
        <div><span>Inovasi Aktif</span><b>${esc(meta.shortLabel)} · ${esc(active.title)} (${esc(PART_TYPE_META[active.partType].label)})</b></div>
        <div><span>Sumber Engineer</span><b>${sourceName(active.sourceEngineerName)} · ${esc(active.sourceRole)}</b></div>
        <div><span>Gain Kecepatan</span><b>+${active.lapGainSec.toFixed(2)} dtk/lap penuh · efektif +${active.effectiveLapGainSec.toFixed(2)} dtk/lap (${esc(GREY_AREA_MODE_LABELS[active.mode])})</b></div>
        <div><span>Heat Meter FIA</span><b>${heatPct.toFixed(0)}% / 100% ${heatTag}</b></div>
        <div><span>Laju Heat / Race</span><b>+${effRate.toFixed(1)}% (${rawRate.toFixed(1)}% × Clever Packaging −${active.packagingHeatReductionPct.toFixed(0)}%) · balapan ke-${active.roundsActive}${copyInfo}</b></div>
      </div>
      <div class="hm-ot-btn-row"><span class="hm-ot-note">Mode pemain:</span>${modeButtons}</div>
      <div class="hm-ot-btn-row">
        <button class="hm-upg-btn" data-grey-withdraw="1" type="button" ${withdrawDisabled}>TARIK MUNDUR SUKARELA (aman dari DSQ/TD) · butuh rumor Heat ≥ ${GREY_AREA_WITHDRAW_HEAT_THRESHOLD}%</button>
      </div>
      <div class="hm-ot-note">Whistleblower: mengganti/memecat engineer atau driver saat inovasi aktif menambah +25% Heat. Crash + Crane +35% (× durabilitas bobot mobil). Finis P1–P3 / Pole memicu inspeksi Parc Fermé +8–14% Heat.</div>`;
    } else {
      const proposals = getGreyAreaProposals(state);
      const rows = proposals
        .map((p) => {
          const meta = GREY_AREA_TIER_META[p.tier];
          return `<div class="hm-row-card">
            <div>
              <strong>${esc(meta.shortLabel)} · ${esc(p.title)}</strong>
              <small>${esc(p.concept)} · sumber ${sourceName(p.sourceEngineerName)} (${esc(p.sourceRole)}) · peluang ronde ini +${p.lapGainSec.toFixed(2)} dtk/lap (range +${meta.minGainSec.toFixed(2)}–${meta.maxGainSec.toFixed(2)})</small>
              <small>SUBTLE +${p.subtleHeatPerRace.toFixed(1)}% Heat/race (Q3/overtake) · FULL BLAST +${p.fullBlastHeatPerRace.toFixed(1)}% Heat/race (tiap lap) · Clever Packaging −${p.packagingHeatReductionPct.toFixed(0)}%</small>
              <small>${esc(p.riskSummary)}</small>
            </div>
            <div class="hm-row-right">
              <button class="hm-upg-btn" data-grey-start="${p.tier}" type="button">AMBIL INOVASI</button>
            </div>
          </div>`;
        })
        .join('');
      activeBlock = `<div class="hm-kv-list">
          <div><span>Status Program</span><b>Tidak ada inovasi aktif · pilih 1 konsep rahasia dari TD / HoA / Chief Designer</b></div>
        </div>
        <div class="hm-table-list">${rows}</div>
        <div class="hm-ot-note">6 faktor deteksi FIA: (1) Clever Packaging TD &amp; CD OVR tinggi menekan laju Heat −25..40%; (2) SUBTLE MODE +4–7%/race vs FULL BLAST +18–25%/race; (3) inspeksi Podium Parc Fermé P1–P3/Pole; (4) crash + crane +35% Heat; (5) whistleblower staf yang dibajak/dipecat; (6) rumor Heat ≥ ${GREY_AREA_WITHDRAW_HEAT_THRESHOLD}% di Inbox → tarik mundur sukarela selamat dari DSQ/TD.</div>`;
    }

    const historyRows = prog.history
      .slice(0, 3)
      .map(
        (h) => `<div class="hm-row-card">
          <div><strong>${esc(GREY_AREA_TIER_META[h.tier].shortLabel)} · ${esc(h.title)}</strong>
          <small>Status ${esc(h.status)} · Heat akhir ${h.heatPct.toFixed(0)}% · mulai ${h.startedSeason} R${h.startedRound}${h.note ? ` · ${esc(h.note)}` : ''}</small></div>
        </div>`,
      )
      .join('');

    const suspectRows =
      suspicious
        .map(
          (s) => `<div class="hm-row-card">
            <div><strong>${esc(teamNameByShort(s.teamShort))} · ${esc(s.teamShort)}</strong>
            <small>Lonjakan pace +${s.jumpPct.toFixed(1)}% terdeteksi R${s.detectedRound} ${s.detectedSeason} — paket upgrade mencurigakan.</small></div>
            <div class="hm-row-right">
              <button class="hm-mini-go" data-grey-protest="${esc(s.teamShort)}" type="button" ${
                state.balanceUsd < GREY_AREA_PROTEST_FEE_USD ? 'disabled' : ''
              }>PROTES · $${(GREY_AREA_PROTEST_FEE_USD / 1000).toFixed(0)}k</button>
            </div>
          </div>`,
        )
        .join('') || '<div class="hm-ot-note">Belum ada lonjakan kecepatan tim AI yang mencurigakan untuk diprotes.</div>';

    return `<div class="hm-card hm-sub-card">
      <div class="hm-events-head">Grey Area Innovation &amp; FIA Heat Meter · ${active ? `${esc(GREY_AREA_TIER_META[active.tier].shortLabel)} · Heat ${active.heatPct.toFixed(0)}%` : 'Pilih Inovasi Rahasia'}</div>
      ${activeBlock}
      ${bannedNote ? `<div class="hm-ot-note">${esc(bannedNote)}</div>` : ''}
      <div class="hm-events-head" style="margin-top:8px">Protes Tim AI · Lonjakan Pace Mencurigakan ($${(GREY_AREA_PROTEST_FEE_USD / 1000).toFixed(0)}k/protes)</div>
      <div class="hm-table-list">${suspectRows}</div>
      ${
        historyRows
          ? `<div class="hm-events-head" style="margin-top:8px">Riwayat Inovasi Grey Area</div><div class="hm-table-list">${historyRows}</div>`
          : ''
      }
    </div>`;
  }

  let comparisonCar: 0 | 1 = 0;
  let comparisonRival = '';

  function renderGridComparison(): string {
    const { axes, rivals, player, count } = computeGridCarComparison(state, comparisonCar);
    const rival = rivals.includes(comparisonRival) ? comparisonRival : '';
    const benchmark = axes.map(a => rival ? a.values[rival] : a.best);
    // Shared zoom across all teams so changing the rival never changes the scale.
    const values = axes.flatMap(a => Object.values(a.values));
    const min = Math.floor(Math.min(...values) - 1);
    const max = Math.ceil(Math.max(...values) + 1);
    const scale = (v: number) => (v - min) / (max - min);
    const point = (i: number, radius: number) => {
      const angle = i * Math.PI / 3;
      return [160 + Math.sin(angle) * radius, 120 - Math.cos(angle) * radius];
    };
    const polygon = (radii: number[], cls: string) => {
      const points = radii.map((radius, i) => point(i, radius).join(',')).join(' ');
      return `<polygon class="${cls}" points="${points}"/>`;
    };
    const trace = (data: number[], cls: string) => polygon(data.map(v => 90 * scale(v)), cls);
    const labels = ['Low speed', 'High DF', 'Speed', 'Dirty air', 'Cooling', 'Tyres'];
    const radar = `<svg viewBox="0 0 320 240" role="img" aria-label="Radar performa ${min}% sampai ${max}%">
      ${[.25,.5,.75,1].map(r => polygon(axes.map(() => 90*r), 'ring')).join('')}
      ${axes.map((a,i) => {
        const [x,y] = point(i,90);
        const [tx,ty] = point(i,108);
        return `<line x1="160" y1="120" x2="${x}" y2="${y}"/>
          <text x="${tx}" y="${ty+4}" text-anchor="middle"><title>${esc(a.label)} · ${benchmark[i].toFixed(2)}%</title>${labels[i]}</text>`;
      }).join('')}
      ${trace(benchmark, 'benchmark')}
      ${trace(axes.map(a => a.average), 'average')}
      ${trace(axes.map(a => a.value), 'own')}
    </svg>`;
    return `<section class="hm-comparison" style="--car-color:${esc(getPlayerTeam(state).color)}">
      <div class="hm-events-head">Car Performance &amp; Grid Ranking</div>
      <div class="hm-compare-controls">
        ${[0,1].map(i => `<button type="button" data-compare-car="${i}" aria-pressed="${comparisonCar === i}">Car #${i+1}</button>`).join('')}
        <select aria-label="Pembanding radar" data-compare-rival>
          <option value="">#1 Leader</option>
          ${rivals.map(id => `<option value="${esc(id)}" ${id === rival ? 'selected' : ''}>${esc(id)}</option>`).join('')}
        </select>
      </div>
      <div class="hm-compare-layout">
        <div class="hm-compare-chart">
          ${radar}
          <div class="hm-compare-legend"><span>${esc(player)}</span><span>Grid avg</span><span>${esc(rival || '#1 per aspek')}</span></div>
          <small>Skala ${min}–${max}% · 100% = netral</small>
        </div>
        <div class="hm-compare-gauges">
          ${axes.map(a => {
            const tier = a.rank <= 3 ? 'top' : a.rank > count - 3 ? 'bottom' : 'mid';
            return `<div class="hm-compare-row ${tier}">
              <b>#${a.rank} / ${count}</b>
              <strong>${esc(a.label)}</strong><span>${a.value.toFixed(2)}%</span>
              <div class="hm-compare-track" title="Grid avg ${a.average.toFixed(2)}% · #1 ${esc(a.leader)} ${a.best.toFixed(2)}%">
                <i style="width:${100*scale(a.value)}%"></i><em style="left:${100*scale(a.average)}%"></em>
              </div>
              <small>${a.rank === 1 ? 'Leader' : a.deltaPct.toFixed(2) + '% · ' + esc(a.leader)}</small>
              <button type="button" data-compare-part="${a.partType}" aria-label="Upgrade ${esc(PART_TYPE_META[a.partType].label)}">↑ UPGRADE</button>
            </div>`;
          }).join('')}
        </div>
      </div>
    </section>`;
  }

  function renderCarsDevTab(): string {
    return `${renderGridComparison()}<div class="hm-grid-2">
      ${renderRdDesignerCard()}
      ${renderLeadEngineerRecommendationCard()}
    </div>
    ${renderDriverFeedbackCard()}
    ${renderCarWeightCard()}
    ${renderCorrelationCard()}
    ${renderGreyAreaCard()}
    ${renderTrcProgramCard()}
    <div class="hm-card hm-sub-card">
      <div class="hm-events-head">Active R&amp;D Projects (${state.activeRdProjects.length})</div>
      <div class="hm-table-list">
        ${
          state.activeRdProjects.length
            ? state.activeRdProjects
                .map((p) => {
                  const meta = PART_TYPE_META[p.partType];
                  return `<div class="hm-row-card">
                    <div>
                      <strong>${meta.label} · ${p.mode === 'RESEARCH' ? `Research ${p.season}` : `Spec v${p.targetSpecVersion}`}</strong>
                      <small>${p.intensity} · ${p.engineersAllocated} engineers · WT ${p.wtRuns} / CFD ${p.cfdRuns} · est. +${p.perfGain} rating · ${
                        p.focusMode === 'AUTO_ENGINEER' ? 'Auto-Engineer focus' : 'Manual focus'
                      }${p.etaIso ? ` · ETA ${p.etaIso}` : ''}${p.correlationRiskPct !== undefined ? ` · korelasi ~${p.correlationRiskPct}%` : ''}</small>
                    </div>
                    <div class="hm-row-right">
                      <span class="hm-ovr-pill">${p.daysRemaining} / ${p.totalDays} d</span>
                    </div>
                  </div>`;
                })
                .join('')
            : '<div class="hm-ot-note">Belum ada proyek R&amp;D aktif. Pilih part, alokasikan WT/CFD, lalu Start.</div>'
        }
      </div>
    </div>
    <div class="hm-card hm-sub-card">
      <div class="hm-events-head">Current Fitted Specs</div>
      <div class="hm-table-list">
        ${PART_TYPES.map((part) => {
          const meta = PART_TYPE_META[part];
          return `<div class="hm-row-card">
            <div><strong>${meta.label}</strong><small>${meta.mapsTo} · Base $${meta.baseCostM.toFixed(1)}M / ${meta.baseDays}d</small></div>
            <div class="hm-row-right">
              <span class="hm-ovr-pill">C1 ${fittedRating('car1', part).toFixed(0)}</span>
              <span class="hm-ovr-pill">C2 ${fittedRating('car2', part).toFixed(0)}</span>
            </div>
          </div>`;
        }).join('')}
      </div>
    </div>`;
  }

  let stockChoice = '';
  function renderCarsWarehouseTab(): string {
    const discount = getMfgDiscountPct(state);
    // TASK-04: kit gearbox/suspension pabrikan dapat diskon tambahan saat Customer TRC.
    const trcKitDiscount = getTrcSuspensionDiscountPct(state);
    // TASK-07: batas kapasitas gudang spare per part + slot pabrik untuk antrean simultan.
    const spareCap = getMaxSpareStockPerPart(state);
    const queueUsage = getProductionQueueUsage(state);
    const slotsFull = queueUsage.busy >= queueUsage.slots;
    const stockMobile = mobileHub.matches && !previewMobile;
    const blueprints = state.partBlueprints
      .slice()
      .sort((a, b) => a.partType.localeCompare(b.partType) || a.specVersion - b.specVersion);
    return `<div class="hm-card hm-sub-card">
      <div class="hm-events-head">Warehouse Stock &amp; Fitting · Mfg Discount ${discount.toFixed(1)}%${
        trcKitDiscount > 0 ? ` · TRC Kit Discount ${trcKitDiscount.toFixed(0)}% (Suspension/Gearbox)` : ''
      } · Spare Cap ${spareCap}/part · Factory Slots ${queueUsage.busy}/${queueUsage.slots}</div>
      <div class="hm-table-list">
        ${stockMobile ? `<select class="stock-choice" aria-label="Spesifikasi gudang">${blueprints.map(bp=>`<option value="${esc(bp.id)}" ${bp.id===stockChoice?'selected':''}>${PART_TYPE_META[bp.partType].label} · v${bp.specVersion} · ${bp.perfRating.toFixed(1)} · ${getGarageSpares(state,bp.id)} stok</option>`).join('')}</select>` : ''}
        ${blueprints
          .map((bp) => {
            const meta = PART_TYPE_META[bp.partType];
            const stock = getGarageSpares(state, bp.id);
            const queued = getQueuedUnits(state, bp.id);
            const fitted = getFittedUnits(state, bp.id);
            const headroom = getSpareStockHeadroom(state, bp.id);
            const mfgBlocked = headroom < 1 || slotsFull;
            const onCar1 = state.fittedSpecs.car1[bp.partType] === bp.id;
            const onCar2 = state.fittedSpecs.car2[bp.partType] === bp.id;
            return `<div class="hm-row-card">
              <div>
                <strong>${meta.label} · Spec v${bp.specVersion} (${bp.season})</strong>
                <small>Rating ${bp.perfRating.toFixed(1)} / 100 · Spares ${stock}/${spareCap}${queued > 0 ? ` (+${queued} queued)` : ''} · Fitted ${fitted} unit · Sisa gudang ${headroom} · Unit $${
                  (meta.unitCostM * (1 - discount / 100) * (1 - (bp.partType === 'SUSPENSION' ? trcKitDiscount / 100 : 0))).toFixed(2)
                }M</small>
              </div>
              <div class="hm-row-right hm-ot-btn-row">
                ${onCar1 ? '<span class="hm-status-tag ready">C1</span>' : ''}
                ${onCar2 ? '<span class="hm-status-tag ready">C2</span>' : ''}
                <button class="hm-mini-go" data-mfg="${bp.id}" data-mfg-speed="NORMAL" type="button" ${
                  mfgBlocked ? 'disabled' : ''
                } title="${headroom < 1 ? 'Gudang spare penuh (spare cap)' : slotsFull ? 'Slot pabrik penuh' : 'Produksi 14 hari'}">MFG NORMAL</button>
                <button class="hm-mini-go" data-mfg="${bp.id}" data-mfg-speed="RUSH" type="button" ${
                  mfgBlocked ? 'disabled' : ''
                } title="${headroom < 1 ? 'Gudang spare penuh (spare cap)' : slotsFull ? 'Slot pabrik penuh' : 'Produksi 7 hari'}">MFG RUSH</button>
                <button class="hm-mini-go" data-mfg="${bp.id}" data-mfg-speed="EMERGENCY" type="button" ${
                  headroom < 1 ? 'disabled' : ''
                } title="${headroom < 1 ? 'Gudang spare penuh (spare cap)' : 'Instan 3.0x biaya'}">EMERGENCY</button>
                <button class="hm-upg-btn" data-fit="${bp.id}" data-fit-car="0" type="button" ${
                  stock < 1 || onCar1 ? 'disabled' : ''
                }>FIT C1</button>
                <button class="hm-upg-btn" data-fit="${bp.id}" data-fit-car="1" type="button" ${
                  stock < 1 || onCar2 ? 'disabled' : ''
                }>FIT C2</button>
              </div>
            </div>`;
          })
          .join('')}
      </div>
    </div>
    <div class="hm-card hm-sub-card">
      <div class="hm-events-head">Manufacturing Queue (${queueUsage.busy}/${queueUsage.slots} slot · ${queueUsage.queuedUnits} unit)</div>
      <div class="hm-table-list">
        ${
          state.manufacturingQueue.length
            ? state.manufacturingQueue
                .map((o) => {
                  const bp = state.partBlueprints.find((b) => b.id === o.blueprintId);
                  const meta = PART_TYPE_META[o.partType];
                  return `<div class="hm-row-card">
                    <div>
                      ${stockMobile ? `<progress class="job-progress" aria-label="Progres produksi" value="${o.totalDays-o.daysRemaining}" max="${o.totalDays}"></progress>` : ""}<strong>${meta.label}${bp ? ` Spec v${bp.specVersion}` : ''} x${o.units} · ${o.speed}</strong>
                      <small>$${(o.costUsd / 1_000_000).toFixed(2)}M · masuk gudang saat selesai</small>
                    </div>
                    <div class="hm-row-right">
                      <span class="hm-ovr-pill">${o.daysRemaining} / ${o.totalDays} d</span>
                    </div>
                  </div>`;
                })
                .join('')
            : '<div class="hm-ot-note">Antrean manufaktur kosong. NORMAL 14 hari · RUSH 7 hari · EMERGENCY instan (3.0x biaya).</div>'
        }
      </div>
    </div>`;
  }

  function renderCarsPuTab(): string {
    const rack = mobileHub.matches && !previewMobile;
    const carKeys = ['car1', 'car2'] as const;
    return `<div class="hm-grid-2">
      ${carKeys
        .map((carKey, idx) => {
          const pool = state.puPool[carKey];
          const carIdx = idx as 0 | 1;
          const wearPct = getCarPuWearPct(state, carIdx);
          const pending = carKey === 'car1' ? state.pendingGridPenalty.car1 : state.pendingGridPenalty.car2;
          return `<div class="hm-card hm-sub-card">
            <div class="hm-events-head">Power Unit Pool · Car #${idx + 1} (${esc(driverLabelForSeat(carIdx))})</div>
            <div class="hm-kv-list">
              <div><span>Lowest Component Condition</span><b class="${wearPct < 45 ? 'hm-txt-red' : 'cyan'}">${wearPct.toFixed(0)}%</b></div>
              <div><span>Pending Grid Penalty</span><b class="${pending > 0 ? 'hm-txt-red' : ''}">${pending > 0 ? `+${pending} places` : 'NONE'}</b></div>
            </div>
            <div class="hm-table-list">
              ${PU_COMPONENT_TYPES.map((type) => {
                const installedId = pool.installed[type];
                const installed = pool.components.find((c) => c.id === installedId);
                const cond = installed ? Math.max(0, 100 - installed.wearPct) : 100;
                const options = pool.components
                  .filter((c) => c.type === type)
                  .map(
                    (c) =>
                      `<option value="${c.id}" ${c.id === installedId ? 'selected' : ''}>${c.id} · ${(100 - c.wearPct).toFixed(0)}%${c.isExtra ? ' · EXTRA' : ''}</option>`,
                  )
                  .join('');
                const extras = pool.extraPurchased[type] ?? 0;
                const nextPenalty = extras === 0 ? 10 : 5;
                return `<div class="hm-row-card">
                  <div>
                    <strong>${PU_COMPONENT_LABELS[type]}</strong>
                    ${rack ? `<div class="unit-rack">${pool.components.filter(c=>c.type===type).map(c=>{
                      const health=Math.max(0,100-c.wearPct);
                      return `<button type="button" data-unit-id="${esc(c.id)}" aria-pressed="${c.id===installedId}" style="--level:${health}%;--health:${health<45?'#ff735b':'#51dabb'}">
                        ${esc(c.id)}${c.isExtra?' · EXTRA':''}<br>${health.toFixed(0)}%${c.id===installedId?' ✓':''}
                      </button>`;
                    }).join('')}</div><small>Terpasang · ${esc(installedId ?? '—')}</small>` : ''}
                    <small>${pool.components.filter((c) => c.type === type).length} units in pool · Extra purchases: ${extras}</small>
                  </div>
                  <div class="hm-row-right hm-ot-btn-row">
                    <span class="hm-ovr-pill ${cond < 45 ? 'hm-txt-red' : ''}">${cond.toFixed(0)}%</span>
                    <select class="hm-ot-input hm-ot-mini-select" data-pu-swap="${carKey}:${type}" title="Swap installed component">${options}</select>
                    <button class="hm-mini-go" data-pu-buy="${carKey}:${type}" type="button" title="Buy extra component · +${nextPenalty} grid places">BUY EXTRA $${PU_EXTRA_COST_M[type].toFixed(1)}M (+${nextPenalty})</button>
                  </div>
                </div>`;
              }).join('')}
            </div>
          </div>`;
        })
        .join('')}
    </div>
    <div class="hm-ot-note">Extra component pertama per tipe = +10 grid places, berikutnya +5 (akumulatif ke mobil). Biaya komponen extra masuk Cost Cap FIA.</div>`;
  }

  // ===== TASK-05: tab Cars → Powertrain (Customer PU Lease vs In-House Powertrain Division) =====
  function powertrainHeadDisplayName(head: PowertrainHeadDbEntry | null | undefined, fallbackId = '-'): string {
    if (!head) return fallbackId;
    return resolveDisplayName(head.fullName, head.parodyFullName, state.customNameOverrides, `powertrain_head:${head.id}`);
  }

  function renderPowertrainProgramCard(): string {
    const pt = state.powertrainProgram;
    const team = playerTeam();
    const isCustomer = pt.mode === 'CUSTOMER_PU';
    const contract = pt.contract;
    const supplierMeta = isCustomer ? PU_SUPPLIERS[contract?.supplierId ?? 'MERCEDES'] : null;
    const bestRival = getBestRivalPuPowerPct();
    const powerPct = getPowertrainPowerPct(state);
    const canChangeContract = isCustomer && (!contract || contract.endSeason <= state.seasonYear);
    const pendingLabel = pt.pendingMode
      ? `${POWERTRAIN_MODE_LABELS[pt.pendingMode]}${pt.pendingMode === 'CUSTOMER_PU' && pt.pendingSupplierId ? ` (${PU_SUPPLIERS[pt.pendingSupplierId].label})` : ''} · mulai musim ${state.seasonYear + 1}`
      : '-';
    const seasonsOptions = [1, 2, 3]
      .map((n) => `<option value="${n}" ${ptDraft.leaseSeasons === n ? 'selected' : ''}>${n} musim</option>`)
      .join('');
    const supplierButtons = PU_SUPPLIER_IDS.map((id) => {
      const m = PU_SUPPLIERS[id];
      return `<button class="hm-mini-go" data-pt-lease="${id}" type="button" ${canChangeContract ? '' : 'disabled'}>${esc(m.label)} · $${m.leaseFeeM.toFixed(1)}M/thn · PU ${m.basePowerPct >= 0 ? '+' : ''}${m.basePowerPct.toFixed(1)}%</button>`;
    }).join('');
    const leaseSection = isCustomer
      ? `<div class="hm-ot-btn-row">
          <span class="hm-ot-note">Kontrak sewa 1–3 musim (mulai musim ${state.seasonYear + 1} · hanya saat kontrak berjalan habis):</span>
          <select class="hm-ot-input hm-ot-mini-select" data-pt-field="leaseSeasons">${seasonsOptions}</select>
        </div>
        <div class="hm-ot-btn-row">${supplierButtons}</div>
        ${canChangeContract ? '' : `<div class="hm-ot-note">Kontrak ${supplierMeta ? esc(supplierMeta.label) : '-'} aktif sampai akhir musim ${contract?.endSeason ?? state.seasonYear}. Tombol pemasok terbuka saat kontrak habis di akhir musim tersebut.</div>`}`
      : `<div class="hm-ot-note">Mode In-House: tanpa biaya sewa. Di Lvl 1–2 mesin debut masih mentah (kompromi packaging ${PU_PACKAGING_PENALTY_PCT}%); Lvl 3–5 bebas kompromi (Works Packaging Synergy) & boleh menyewakan mesin ke tim AI Customer.</div>`;
    return `<div class="hm-card hm-sub-card">
      <div class="hm-events-head">POWERTRAIN PROGRAM · ${esc(POWERTRAIN_MODE_LABELS[pt.mode])}</div>
      <div class="hm-kv-list">
        <div><span>Mode Program</span><b>${pt.mode === 'CUSTOMER_PU' ? 'CUSTOMER PU LEASE' : 'IN-HOUSE POWERTRAIN DIVISION'} · sejak musim ${pt.activeSinceSeason}</b></div>
        <div><span>Pemasok PU Aktif</span><b>${supplierMeta ? `${esc(supplierMeta.label)} (${esc(supplierMeta.powerUnitTag)})` : `Mesin sendiri · Powertrain Lv.${getPowertrainFacilityLevel(state)}`}</b></div>
        <div><span>Kontrak &amp; Biaya Sewa</span><b>${contract && isCustomer ? `musim ${contract.startSeason}–${contract.endSeason} · $${contract.annualFeeM.toFixed(1)}M/musim (luar Cost Cap)` : 'Tanpa biaya sewa'}</b></div>
        <div><span>Performa PU 2026</span><b class="${powerPct >= 0 ? 'cyan' : 'hm-txt-red'}">${powerPct >= 0 ? '+' : ''}${powerPct.toFixed(2)}% · rival terbaik +${bestRival.toFixed(2)}%</b></div>
        <div><span>Kompromi Packaging</span><b>${getPowertrainPackagingPenaltyPct(state).toFixed(1)}% efektivitas aero</b></div>
        <div><span>Konsumsi Bensin</span><b>${getPowertrainFuelBurnMult(state).toFixed(3)}x konsumsi/massa</b></div>
        <div><span>Wear Pool PU (4 ICE / 3 MGU-K)</span><b>${getPowertrainThermalWearMult(state).toFixed(2)}x wear</b></div>
        <div><span>Perubahan Dijadwalkan</span><b>${esc(pendingLabel)}</b></div>
      </div>
      <div class="hm-ot-btn-row">
        <button class="hm-mini-go" data-pt-mode="CUSTOMER_PU" type="button" ${pt.mode === 'CUSTOMER_PU' ? 'disabled' : ''}>PINDAH KE CUSTOMER PU LEASE (MUSIM DEPAN)</button>
        <button class="hm-mini-go" data-pt-mode="IN_HOUSE" type="button" ${pt.mode === 'IN_HOUSE' ? 'disabled' : ''}>TRANSISI KE IN-HOUSE DIVISION (MUSIM DEPAN)</button>
      </div>
      ${leaseSection}
      <div class="hm-ot-note">Tim pabrikan (Works: ${esc(team.short)}) wajib In-House Powertrain Division. Perubahan mode &amp; kontrak sewa berlaku awal musim berikutnya (rollover). Biaya sewa PU di luar Cost Cap FIA.</div>
    </div>`;
  }

  function renderPowertrainDynoCard(): string {
    const pt = state.powertrainProgram;
    const lvl = getPowertrainFacilityLevel(state);
    const head = getPowertrainHead(state);
    const budget = getPowertrainDynoHoursBudget(state);
    const remaining = getPowertrainDynoHoursRemaining(state);
    const eff = getPowertrainHeadEfficiency(state);
    const inHouse = pt.mode === 'IN_HOUSE';
    const facCost = lvl === 0 ? POWERTRAIN_OPEN_COST_USD : POWERTRAIN_UPGRADE_COST_USD;
    const facLabel =
      lvl >= POWERTRAIN_FACILITY_MAX_LVL
        ? 'MAX LEVEL'
        : lvl === 0
          ? `BUKA ($${(facCost / 1_000_000).toFixed(0)}M luar-cap)`
          : `UPGRADE LV+1 ($${(facCost / 1_000_000).toFixed(0)}M luar-cap)`;
    const compactDyno = mobileHub.matches && !previewMobile;
    const axisRows = PU_RD_AXES.map((axis) => {
      const val = pt.rd[axis];
      const pendingAlloc = ptDraft[axis];
      return `<div class="hm-row-card">
        <div>
          <strong>${PU_RD_AXIS_LABELS[axis]}</strong>
          <small>${axis === 'icePower' ? '+1.2% performa PU @100' : axis === 'mgukHybrid' ? '+0.8% performa PU @100' : axis === 'thermalDurability' ? '−50% wear pool PU & −4°C suhu @100' : '−6% konsumsi bensin @100'}</small>
          <small class="cyan">Poin saat ini: ${val.toFixed(1)} / 100</small>${compactDyno ? `<progress class="dyno-progress" max="100" value="${val}" aria-label="${PU_RD_AXIS_LABELS[axis]}"></progress>` : ""}
        </div>
        <div class="hm-row-right hm-ot-btn-row">
          <span class="hm-ovr-pill">${val.toFixed(0)}%</span>
          ${compactDyno ? `<input type="range" min="0" max="${remaining}" step="1" value="${pendingAlloc}" data-dyno-range="${axis}" aria-label="${PU_RD_AXIS_LABELS[axis]} jam" ${inHouse ? "" : "disabled"}>` : ""}<input class="hm-ot-input" type="number" min="0" max="${remaining}" step="1" style="width:76px" data-pt-field="${axis}" value="${pendingAlloc}" ${inHouse ? '' : 'disabled'} />
          <span class="hm-ot-note">jam</span>
        </div>
      </div>`;
    }).join('');
    const headRow = head
      ? `<div class="hm-kv-list">
          <div><span>Head of Powertrain</span><b>${staffLink(head.id)} · OVR ${head.ovr}</b></div>
          <div><span>Spesialisasi</span><b>${esc(head.specialty)}</b></div>
          <div><span>Efisiensi Dyno</span><b class="cyan">${(eff * 100).toFixed(0)}% (${(0.6 * eff).toFixed(2)} poin/jam)</b></div>
        </div>
        <div class="hm-ot-btn-row">
          <button class="hm-mini-go" data-pt-head-release="1" type="button">LEPAS HEAD OF POWERTRAIN</button>
        </div>`
      : `<div class="hm-ot-note">Belum ada Head of Powertrain. Rekrut dari pasar di bawah (syarat wajib mode In-House & sesi dyno).</div>`;
    const marketRows = POWERTRAIN_HEADS_DATABASE.map((h) => {
      const costM = powertrainHeadHireCostUsd(h) / 1_000_000;
      const owned = pt.headOfPowertrainId === h.id;
      const disabled = !!pt.headOfPowertrainId || owned || state.balanceUsd < costM * 1_000_000;
      return `<div class="hm-row-card">
        <div>
              <strong>${staffLink(h.id)} · ${esc(h.currentAffiliation)}</strong>
          <small>${esc(h.nationality)} · ${h.age} thn · OVR ${h.ovr} · ${esc(h.specialty)}</small>
          <small class="cyan">ICE ${h.ratings.ice} · Hybrid ${h.ratings.hybrid} · Durability ${h.ratings.durability} · Fuel ${h.ratings.fuel} · Dyno ${h.ratings.dynoOps}</small>
        </div>
        <div class="hm-row-right hm-ot-btn-row">
          <span class="hm-ovr-pill ${h.currentTeamShort ? 'hm-txt-red' : ''}">${h.currentTeamShort ? `KONTRAK ${h.currentTeamShort}` : 'FREE AGENT'}</span>
          <button class="hm-mini-go" data-pt-head="${h.id}" type="button" ${disabled ? 'disabled' : ''}>${owned ? 'AKTIF' : `REKRUT $${costM.toFixed(1)}M`}</button>
        </div>
      </div>`;
    }).join('');
    return `<div class="hm-card hm-sub-card">
      <div class="hm-events-head">IN-HOUSE POWERTRAIN DIVISION · POWERTRAIN &amp; DYNO CENTRE (Lv.${lvl}/${POWERTRAIN_FACILITY_MAX_LVL})</div>
      <div class="hm-kv-list">
        <div><span>Fasilitas</span><b>${lvl === 0 ? 'BELUM DIBUKA' : `Lv.${lvl} · kondisi ${state.facilities.powertrainDyno?.cond ?? 100}%`}</b></div>
        <div><span>Investasi Fasilitas</span><b>Buka $${(POWERTRAIN_OPEN_COST_USD / 1_000_000).toFixed(0)}M · Upgrade $${(POWERTRAIN_UPGRADE_COST_USD / 1_000_000).toFixed(0)}M/level (luar Cost Cap)</b></div>
        <div><span>Jam Dyno Musim ${state.seasonYear}</span><b class="${remaining <= 0 ? 'hm-txt-red' : 'cyan'}">${pt.rd.dynoHoursUsed} terpakai · ${remaining} sisa / ${budget} jam</b></div>
        <div><span>Bonus ADUO Musim Ini</span><b>${pt.aduoGrantedSeason === state.seasonYear ? `AKTIF (+40 jam dyno · gap ${(getBestRivalPuPowerPct() - getPowertrainPowerPct(state)).toFixed(2)}%)` : 'Belum / tidak memenuhi syarat (tertinggal >3%)'}</b></div>
        <div><span>Works Packaging Synergy</span><b>${lvl >= 3 ? 'AKTIF (Lvl 3+ · packaging 0% · +0.2% performa)' : `Butuh Lvl 3 (sekarang ${PU_PACKAGING_PENALTY_PCT}% kompromi)`}</b></div>
      </div>
      <div class="hm-ot-btn-row">
        <button class="hm-mini-go" data-fac-up="powertrainDyno" type="button" ${
          lvl >= POWERTRAIN_FACILITY_MAX_LVL || state.balanceUsd < facCost ? 'disabled' : ''
        }>${facLabel}</button>
      </div>
      ${headRow}
      ${compactDyno ? `<div class="dyno-section"><h3>Sesi dyno · ${remaining} jam tersisa</h3></div>` : ""}
      <div class="hm-events-head" style="margin-top:8px">4 Sumbu R&amp;D Mesin 2026 (Dyno Hours)</div>
      <div class="hm-table-list">${axisRows}</div>
      <div class="hm-ot-btn-row">
        <button class="hm-mini-go" data-pt-dyno-start="1" type="button" ${inHouse && pt.headOfPowertrainId && remaining > 0 ? '' : 'disabled'}>JALANKAN SESI DYNO</button>
        <span class="hm-ot-note">Jadwal total: ${ptDraft.icePower + ptDraft.mgukHybrid + ptDraft.thermalDurability + ptDraft.fuelEfficiency} jam · sisa ${remaining} jam</span>
      </div>
      ${compactDyno ? `<div class="dyno-section"><h3>Rekrut Head of Powertrain</h3></div>` : ""}
      <div class="hm-events-head" style="margin-top:8px">Pasar Head of Powertrain (luar Cost Cap)</div>
      <div class="hm-table-list">${marketRows}</div>
    </div>`;
  }

  function renderPowertrainSupplyCard(): string {
    const pt = state.powertrainProgram;
    const capacity = getPowertrainCustomerCapacity(state);
    const feeM = getPowertrainSupplyFeeM(state);
    const lvl = getPowertrainFacilityLevel(state);
    const activeRows = pt.customerTeamShorts.length
      ? pt.customerTeamShorts
          .map(
            (short) => `<div class="hm-row-card">
              <div>
                <strong>${esc(teamNameByShort(short))} · ${esc(short)}</strong>
                <small>Menyewa Power Unit buatan kita · $${feeM.toFixed(1)}M/musim (dibayar awal musim)</small>
              </div>
              <div class="hm-row-right">
                <span class="hm-ovr-pill">CUSTOMER PU</span>
                <button class="hm-mini-go" data-pt-release-customer="${esc(short)}" type="button">AKHIRI KONTRAK</button>
              </div>
            </div>`,
          )
          .join('')
      : '<div class="hm-ot-note">Belum ada tim AI Customer yang menyewa mesin buatan tim.</div>';
    const offerRows =
      capacity > 0
        ? getPowertrainCustomerOffers(state)
            .map(
              (t) => `<div class="hm-row-card">
                <div>
                  <strong>${esc(teamDisplayName(t, state.customNameOverrides))} · ${esc(t.short)}</strong>
                  <small>${esc(t.powerUnit)} · Car Rating ${t.rating} · siap jadi pelanggan mesin kita (+$${feeM.toFixed(1)}M/musim)</small>
                </div>
                <div class="hm-row-right">
                  <button class="hm-mini-go" data-pt-customer="${esc(t.short)}" type="button" ${pt.customerTeamShorts.length >= capacity ? 'disabled' : ''}>SEWAKAN MESIN ($${feeM.toFixed(1)}M)</button>
                </div>
              </div>`,
            )
            .join('') || '<div class="hm-ot-note">Semua tim AI Customer sudah memakai mesin kita.</div>'
        : '';
    return `<div class="hm-card hm-sub-card">
      <div class="hm-events-head">PASOKAN MESIN KE TIM AI CUSTOMER (In-House Lvl 3–5)</div>
      <div class="hm-kv-list">
        <div><span>Kapasitas Pasokan</span><b>${capacity === 0 ? `Terkunci · butuh Dyno Centre Lvl 3 (sekarang Lv.${lvl})` : `${pt.customerTeamShorts.length} / ${capacity} tim`}</b></div>
        <div><span>Tarif Sewa Mesin</span><b>${capacity === 0 ? '-' : `$${feeM.toFixed(1)}M / tim / musim`} (Lvl 3 $15M · Lvl 4 $16M · Lvl 5 $17M)</b></div>
        <div><span>Pendapatan Musim Berjalan</span><b class="cyan">$${(pt.customerTeamShorts.length * feeM).toFixed(1)}M</b></div>
      </div>
      <div class="hm-table-list">${activeRows}</div>
      ${capacity > 0 ? `<div class="hm-events-head" style="margin-top:8px">Tim AI Customer Tersedia</div><div class="hm-table-list">${offerRows}</div>` : ''}
      <div class="hm-ot-note">Pendapatan sewa mesin masuk kas di luar Cost Cap FIA (dibayar di muka saat kontrak &amp; setiap awal musim). Hanya tersedia saat mode In-House aktif.</div>
    </div>`;
  }

  let powertrainPage = 0;
  function renderCarsPowertrainTab(): string {
    if (mobileHub.matches && !previewMobile) {
      const cards = [renderPowertrainProgramCard(), renderPowertrainSupplyCard(), renderPowertrainDynoCard()];
      return `<div class="powertrain-tabs">${['Program','Pasokan','Fasilitas'].map((name,index)=>`<button type="button" data-powertrain-page="${index}" aria-pressed="${index===powertrainPage}">${name}</button>`).join('')}</div>
        <div class="powertrain-pages">${cards.map((card,index)=>`<section ${index===powertrainPage?'':'hidden'}>${card}</section>`).join('')}</div>`;
    }
    return `<div class="hm-grid-2">
      ${renderPowertrainProgramCard()}
      ${renderPowertrainSupplyCard()}
    </div>
    ${renderPowertrainDynoCard()}`;
  }

  function renderCarsTab(): string {
    const subBar = subTabBar<CarsSub>(
      carsSub,
      [
        { id: 'DEV', label: 'Development' },
        { id: 'WAREHOUSE', label: 'Warehouse & Fitting' },
        { id: 'PU', label: 'Power Unit Pool' },
        { id: 'POWERTRAIN', label: 'Powertrain' },
      ],
      'cars-sub',
    );
    const notice = otNotice ? `<div class="hm-ot-notice">${esc(otNotice)}</div>` : '';
    // TASK-07: Low Spare Warning juga tampil di seluruh sub-tab Cars.
    const head = `${subBar}${notice}${renderLowSpareWarning()}`;
    if (carsSub === 'DEV') {
      return `${head}${renderCarsDevTab()}`;
    }
    if (carsSub === 'WAREHOUSE') {
      return `${head}${renderCarsWarehouseTab()}`;
    }
    if (carsSub === 'POWERTRAIN') {
      return `${head}${renderCarsPowertrainTab()}`;
    }
    return `${head}${renderCarsPuTab()}`;
  }

  /** TASK-21: kelelahan kru pit (triple-header) & program latihan mingguan kru (Manual/Template/🤖 Otomatis). */
  function renderPitCrewTrainingCard(): string {
    const crew = ensurePitCrewTrainingState(state);
    const fatigue = getPitCrewFatiguePct(state);
    const dayLabels = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
    const modes: { id: PitCrewTrainingMode; label: string }[] = [
      { id: 'MANUAL', label: 'Manual' },
      { id: 'TEMPLATE', label: 'Preset Template' },
      { id: 'AUTO', label: '🤖 Otomatis' },
    ];
    const schedule = crew.mode === 'MANUAL' ? crew.manualSchedule : crew.effectiveSchedule;
    const drillOptions = (current: PitCrewDrillId) =>
      PIT_CREW_DRILL_IDS.map(
        (id) => `<option value="${id}" ${current === id ? 'selected' : ''}>${esc(PIT_CREW_DRILL_META[id].name)}</option>`,
      ).join('');
    const header =
      crew.racesInRow >= 3
        ? 'TRIPLE HEADER'
        : crew.racesInRow === 2
          ? 'DOUBLE HEADER'
          : crew.racesInRow === 1
            ? 'Single header'
            : 'Belum ada GP';
    const templateSelect =
      crew.mode === 'TEMPLATE'
        ? `<label class="hm-ot-field"><span>Preset template</span>
            <select class="hm-ot-input" data-crew-template>
              ${PIT_CREW_TEMPLATE_IDS.map(
                (id) =>
                  `<option value="${id}" ${crew.template === id ? 'selected' : ''}>${esc(
                    PIT_CREW_TEMPLATE_META[id].name,
                  )}</option>`,
              ).join('')}
            </select>
          </label>
          <div class="hm-ot-note">${esc(PIT_CREW_TEMPLATE_META[crew.template].detail)}</div>`
        : '';
    const compactCrew = mobileHub.matches && !previewMobile;
    const manualEditor =
      crew.mode === 'MANUAL'
        ? `<div class="${compactCrew?"crew-week":"hm-kv-list"}">${dayLabels
            .map(
              (d, i) =>
                `<div><span>${d}</span><select class="hm-ot-input" data-crew-day="${i}">${drillOptions(
                  crew.manualSchedule[i] ?? 'REST_RECOVERY',
                )}</select></div>`,
            )
            .join('')}</div>`
        : compactCrew ? `<div class="crew-week">${dayLabels.map((day,i)=>`<div><b>${day}</b><span>${esc(PIT_CREW_DRILL_META[schedule[i]??"REST_RECOVERY"].name)}</span></div>`).join("")}</div>` : `<div class="hm-ot-note">Jadwal efektif minggu ini: ${schedule
            .map((drill, i) => `${dayLabels[i]} ${PIT_CREW_DRILL_META[drill].name}`)
            .join(' · ')}</div>`;
    return `<div class="hm-card hm-sub-card">
      <div class="hm-events-head">Pit Crew Fatigue &amp; Training · ${Math.round(fatigue)}% · ${header}</div>${compactCrew?`<div class="crew-meters">${[["Fatigue",fatigue],["Speed XP",crew.speedXp],["Consistency XP",crew.consistencyXp]].map(([label,value])=>`<label>${label} <b>${Math.round(Number(value))}%</b><progress max="100" value="${value}"></progress></label>`).join("")}</div>`:""}
      <div class="hm-kv-list">
        <div><span>Fatigue kru</span><b class="${fatigue > PIT_CREW_FATIGUE_SLOW_THRESHOLD ? 'cyan' : ''}">${Math.round(fatigue)}% / 100${
          fatigue > PIT_CREW_FATIGUE_SLOW_THRESHOLD ? ' · slow stop risk' : ''
        }</b></div>
        <div><span>Speed Drill XP</span><b>${Math.round(crew.speedXp)} / 100 · −${getPitCrewTrainingSpeedBonusSec(state).toFixed(2)}s pit stop</b></div>
        <div><span>Consistency Drill XP</span><b>${Math.round(crew.consistencyXp)} / 100 · fitness fatigue</b></div>
        <div><span>Balapan beruntun</span><b>${crew.racesInRow}×</b></div>
      </div>
      <label class="hm-ot-field"><span>Mode latihan kru</span>
        <select class="hm-ot-input" data-crew-mode>
          ${modes.map((m) => `<option value="${m.id}" ${crew.mode === m.id ? 'selected' : ''}>${m.label}</option>`).join('')}
        </select>
      </label>
      ${templateSelect}
      ${manualEditor}
      <div class="hm-ot-note">Latihan kru diproses setiap Senin (FIA Summer Shutdown = rest penuh). Fatigue di atas ${PIT_CREW_FATIGUE_SLOW_THRESHOLD}% menaikkan peluang wheel-gun jam / slow pit stop 4.8–6.5 detik di pit stop 3D. ${esc(
        crew.lastNote || 'Belum ada latihan tercatat.',
      )}</div>
    </div>`;
  }

  let selectedTrainingDriver = '';
  function renderTraining(staff: boolean) {
    const compact = mobileHub.matches && !previewMobile;
    const radar = (ratings: readonly (readonly [string, number])[]) => {
      if(ratings.length<3)return '';
      const points=(scale:number,actual=false)=>ratings.map(([,value],i)=>{
        const angle=2*Math.PI*i/ratings.length;
        const radius=52*scale*(actual?Math.max(0,Math.min(100,value))/100:1);
        return `${60+radius*Math.sin(angle)},${60-radius*Math.cos(angle)}`;
      }).join(' ');
      return `<svg class="training-radar" viewBox="0 0 120 120" role="img" aria-label="Radar kemampuan">${[1,.75,.5,.25].map(scale=>`<polygon fill="none" stroke="#3a536c" points="${points(scale)}"/>`).join('')}<polygon fill="#4edcc544" stroke="#64e5d0" stroke-width="2" points="${points(1,true)}"/></svg>`;
    };
    const label = (key: string) => key.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toUpperCase();
    const cards = trainingRoster(state, staff).map(row => {
      const { id, plan } = row;
      const db = getDriverDbById(id);
      const car = getCarEngineerById(id);
      const name = !staff && db ? driverDisplayName(db) : car ? carEngineerDisplayName(car, id)
        : raceEngineerDisplayName(getRaceEngineerById(id), id);
      const option = (key: string) => `<option value="${key}" ${plan.choice === key ? 'selected' : ''}>${label(key)}</option>`;
      return `<div class="hm-card hm-sub-card">
        <div class="hm-events-head">${staff ? staffLink(id) : db ? renderDriverLink(id, esc(name)) : esc(name)} · OVR ${row.ovr}</div>${compact?`<div class="training-visual">${radar(row.ratings)}<div class="training-xp"><b>${Math.floor(plan.xp)} / 100 XP</b><progress max="100" value="${plan.xp}" aria-label="Progres XP"></progress></div></div>`:""}
        <div class="hm-kv-list">
          ${row.morale === undefined ? '' : `<div><span>Morale / Potential</span><b>${row.morale}% / ${db?.potential ?? '–'}</b></div>`}
          ${row.ratings.map(([key,value]) => `<div><span>${label(key)}</span><b>${value}</b></div>`).join('')}
        </div>
        <label class="hm-ot-field"><span>Program · ${Math.floor(plan.xp)} / 100 XP</span>
          <select class="hm-ot-input" data-training="${esc(id)}" data-group="${staff ? 'staff' : 'drivers'}">
            <option value="AUTO">🤖 Otomatis</option>
            <optgroup label="Template">${row.presets.map(option).join('')}</optgroup>
            <optgroup label="Manual">${row.manual.map(option).join('')}</optgroup>
          </select>
        </label>
        <div class="hm-ot-note">Fokus Senin · ${label(row.focus)}</div>
      </div>`;
    });
    return `<div class="hm-ot-note">Latihan setiap Senin · 100 XP untuk +1 atribut · Otomatis mengikuti target tim (${esc(getPlayerTeam(state).objectiveText)}). ${staff ? 'Workshop sesuai peran staf aktif.' : 'XP dipengaruhi usia, potensi, morale, dan Race Simulator. Batas OVR 95 atau potensi.'}</div>
      ${staff ? renderPitCrewTrainingCard() : ''}
      ${compact?`<div class="training-picker"><input type="search" aria-label="Cari ${staff?"staf":"pembalap"}" placeholder="Cari ${staff?"staf":"pembalap"}…"><select aria-label="Pilih ${staff?"staf":"pembalap"}"></select></div>`:""}
      <div class="hm-grid-2 ${compact?"training-roster":""}">${cards.join('')}</div>`;
  }

  let driverPage = 0;
  const scoutFavorites = new Set<string>();
  function renderDriversTab(): string {
    const subBar = subTabBar<DriversSub>(
      driversSub,
      [
        { id: 'MY_TEAM', label: 'My Team' },
        { id: 'ACADEMY', label: 'Junior Academy' },
        { id: 'SCOUTING', label: 'Scouting & Market' },
        { id: 'TRAINING', label: 'Training' },
      ],
      'drivers-sub',
    );
    if (driversSub === 'TRAINING') return subBar + renderTraining(false);
    const drvs = opts.getDrivers();
    if (driversSub === 'MY_TEAM') {
      const reserveDb = state.activeSeats.reserveDriverId
        ? getDriverDbById(state.activeSeats.reserveDriverId)
        : undefined;
      return `${subBar}${otNotice ? `<div class="hm-ot-notice">${esc(otNotice)}</div>` : ''}
        <div class="hm-grid-2">
          ${[0, 1].map((seat) => {
            const d = drvs[seat];
            if (!d) return '';
            const dbId = currentDriverIdForSeat(seat as 0 | 1);
            const prog = getDriverProgress(state, dbId);
            const backing = personalBacking(state, dbId);
            const dem = driverDemands[d.code];
            return `<div class="hm-card hm-sub-card">
              <div class="hm-drv-header-row">
                ${makeDriverPortraitSvg(d.teamColor, '#111827', d.number)}
                <div>
                  <div class="hm-tag-cyan">CAR ${seat + 1} · #${d.number}${d.character.isStar ? `<span class="hm-star-badge">★ ${esc(d.character.starTitle ?? 'STAR')}</span>` : ''}</div>
                  <h3>${renderDriverLink(dbId, esc(driverLabelForSeat(seat as 0 | 1)))}</h3>
                  <div class="hm-ovr-pill">OVR ${prog.ovr} · Potential ${getDriverDbById(dbId)?.potential ?? prog.ovr} · ${d.emotion.mood} (${Math.round(d.emotion.stability)}%)</div>
                </div>
              </div>
              <div class="hm-kv-list">
                ${(mobileHub.matches || previewMobile) ? `<div class="mp-skills">${[["Pace",prog.pace],["Racecraft",prog.racecraft],["Smoothness",prog.smoothness]].map(([label,value])=>`<label>${label} <b>${value}</b><progress max="100" value="${value}"></progress></label>`).join('')}</div>` : `<div><span>Pace / Racecraft / Smoothness</span><b>${prog.pace} / ${prog.racecraft} / ${prog.smoothness}</b></div>`}
                <div><span>Super Licence</span><b>${prog.superLicencePts} / 40 pts</b></div>
                <div><span>Ego / Comm Skill</span><b>${Math.round(d.character.ego * 100)}% / ${Math.round(d.character.commSkill * 100)}%</b></div>
                <div><span>Temperament</span><b>${d.character.temperament}</b></div>
                <div><span>Annual Contract</span><b>$${getDriverDbById(dbId)?.salaryM ?? 0}M / yr</b></div>
                <div><span>Marketability</span><b class="cyan">${getMarketability(state, dbId)} / 99</b></div>
                <div><span>Personal Sponsor</span><b>${backing
                  ? `${esc(sponsorDisplayName(backing.sponsor, backing.sponsor.id))} · $${(backing.annualUsd / 1e6).toFixed(2)}M / yr`
                  : 'Fame ≥ 80 · Main seat'}</b></div>
                <div><span>Race Engineer</span><b>${esc(engineerNameForSeat(seat as 0 | 1))}</b></div>
                <div><span>Engineer Affinity</span><b class="cyan">${affinityForSeat(seat as 0 | 1)}%</b></div>
              </div>
              ${
                dem
                  ? `<div class="hm-demand-box">
                      <div class="hm-demand-head">
                        <span>${esc(dem.title)}</span>
                        <button class="hm-upg-btn" data-meet-demand="${d.code}" type="button" ${
                          dem.met || state.balanceUsd < dem.costM * 1_000_000 ? 'disabled' : ''
                        }>${dem.met ? 'SATISFIED ✓' : `MEET ($${dem.costM}M)`}</button>
                      </div>
                      <div class="hm-demand-txt">${esc(dem.detail)}</div>
                    </div>`
                  : ''
              }
            </div>`;
          }).join('')}
        </div>
        <div class="hm-card hm-sub-card">
          <div class="hm-events-head">Reserve Driver &amp; Rookie FP1 Duty</div>
          <div class="hm-kv-list">
            <div><span>Reserve Driver</span><b>${reserveDb ? renderDriverLink(reserveDb.id, `${esc(driverDisplayName(reserveDb))} (${esc(driverDisplayCode(reserveDb))})`) : 'VACANT'}</b></div>
            <div><span>Super Licence</span><b>${reserveDb ? `${state.driverProgression[reserveDb.id]?.superLicencePts ?? reserveDb.superLicencePts} pts` : '-'}</b></div>
            <div><span>FP1 Rookie Duty</span><b>${state.fp1RookieDriverIdx === null ? 'OFF' : `Car #${state.fp1RookieDriverIdx + 1}`}</b></div>
            <div><span>Rookie FP1 Count</span><b>Car 1 ${state.rookieFp1Counts[0]}/2 · Car 2 ${state.rookieFp1Counts[1]}/2</b></div>
            <div><span>Processed Round</span><b>${state.fp1RookieProcessedRound || '-'}</b></div>
          </div>
          <div class="hm-ot-btn-row">
            <button class="hm-mini-go ${state.fp1RookieDriverIdx === null ? 'hm-ot-toggle-on' : ''}" data-fp1-rookie="off" type="button" ${reserveDb ? '' : 'disabled'}>ROOKIE OFF</button>
            <button class="hm-mini-go ${state.fp1RookieDriverIdx === 0 ? 'hm-ot-toggle-on' : ''}" data-fp1-rookie="0" type="button" ${reserveDb ? '' : 'disabled'}>FP1 CAR #1</button>
            <button class="hm-mini-go ${state.fp1RookieDriverIdx === 1 ? 'hm-ot-toggle-on' : ''}" data-fp1-rookie="1" type="button" ${reserveDb ? '' : 'disabled'}>FP1 CAR #2</button>
          </div>
          <div class="hm-ot-note">Reserve driver mengambil alih kursi terpilih di sesi FP1 (maks 2 sesi per mobil) dan mendapat +2 Super Licence poin saat race weekend dimulai.${reserveDb ? '' : ' Pilih Reserve Driver dulu untuk mengaktifkan.'}</div>
        </div>`;
    }
    if (driversSub === 'ACADEMY') {
      const maxSlots = getMaxAcademySlots(state);
      return `${subBar}${otNotice ? `<div class="hm-ot-notice">${esc(otNotice)}</div>` : ''}
        <div class="hm-card hm-sub-card">
          <div class="hm-events-head">Junior Academy (${academySlotsUsed(state)} / ${maxSlots} Slots)</div>${mobileHub.matches&&!previewMobile?`<div class="academy-capacity"><progress aria-label="Slot akademi terpakai" max="${maxSlots}" value="${academySlotsUsed(state)}"></progress><b>${academySlotsUsed(state)>=maxSlots?"PENUH":`${maxSlots-academySlotsUsed(state)} slot tersedia`}</b></div>`:""}
          <div class="hm-ot-note">Loan F1 · 1 musim penuh, subsidi 50% gaji dibayar di muka. Slot akademi tetap milik pembalap. Setiap 4 GP, OVR naik hingga batas potensi.</div>
          ${state.driverLoans.map(l => {
            const db = getDriverDbById(l.driverId);
            const p = getDriverProgress(state, l.driverId);
            return `<div class="hm-row-card"><strong>${renderDriverLink(l.driverId, esc(db ? driverDisplayName(db) : l.driverId))} → ${esc(l.team)} · ${l.season}</strong>
              <small>${l.season === state.seasonYear ? 'AKTIF' : 'TERJADWAL'} · OVR ${p.ovr} · ${p.loanStarts ?? 0} GP pinjaman · Kembali ${l.season + 1}</small></div>`;
          }).join('')}
          <div class="hm-table-list">
            ${
              state.academyDriverIds.length
                ? state.academyDriverIds
                    .map((id) => {
                      const db = getDriverDbById(id);
                      if (!db) return '';
                      const prog = getDriverProgress(state, id);
                      const slPct = Math.min(100, Math.round((prog.superLicencePts / 40) * 100));
                      const offer = academyLoanOffer(state, id);
                      const mainElig = canSignMainSeat(state, id);
                      const resElig = canSignReserve(state, id);
                      return `<div class="hm-row-card hm-ot-market-row">
                        <div>
                          <strong>${renderDriverLink(id, `${esc(driverDisplayName(db))} (${esc(driverDisplayCode(db))})`)} · ${db.tier}</strong>
                          <small>${esc(db.currentSeries)} · ${db.nationality} · Age ${prog.age} · OVR ${prog.ovr} / Pot ${db.potential}</small>
                          ${mobileHub.matches&&!previewMobile?`<div class="academy-metrics">${[["OVR",prog.ovr,100],["Potensi",db.potential,100],["Super Licence",prog.superLicencePts,40]].map(([label,value,max])=>`<label>${label} <b>${value}/${max}</b><progress max="${max}" value="${value}"></progress></label>`).join("")}</div>`:`<div class="hm-ot-progress"><span style="width:${slPct}%"></span></div>`}
                          <small class="${mainElig.ok ? 'cyan' : 'hm-ot-fog'}">Super Licence ${prog.superLicencePts}/40${mainElig.ok ? ' · MAIN SEAT ELIGIBLE' : ` · ${esc(mainElig.reason)}`}</small>
                        </div>
                        <div class="hm-row-right hm-ot-btn-row">
                          <button class="hm-mini-go" data-loan="${esc(id)}" type="button" ${offer.reason ? 'disabled' : ''} title="${esc(offer.reason)}">LOAN ${offer.team ?? '—'} · ${offer.season} · $${(offer.subsidyUsd / 1000).toFixed(0)}k</button>${mobileHub.matches&&!previewMobile&&offer.reason?`<small class="academy-reason">${esc(offer.reason)}</small>`:""}
                          <button class="hm-mini-go" data-academy-promote="${id}:RESERVE" type="button" ${resElig.ok ? '' : 'disabled'} title="${esc(resElig.reason)}">PROMOTE RESERVE</button>${mobileHub.matches&&!previewMobile&&!resElig.ok?`<small class="academy-reason">${esc(resElig.reason)}</small>`:""}
                          <button class="hm-mini-go" data-academy-promote="${id}:MAIN:1" type="button" ${mainElig.ok ? '' : 'disabled'} title="${esc(mainElig.reason)}">PROMOTE CAR #1</button>
                          <button class="hm-mini-go" data-academy-promote="${id}:MAIN:2" type="button" ${mainElig.ok ? '' : 'disabled'} title="${esc(mainElig.reason)}">PROMOTE CAR #2</button>
                        </div>
                      </div>`;
                    })
                    .join('')
                : '<div class="hm-ot-note">Tidak ada pembalap di markas akademi.</div>'
            }
          </div>
          <div class="hm-ot-note">Promosi ke kursi utama butuh FIA Super Licence ≥ 40 poin &amp; usia ≥ 18 tahun. Promosi RESERVE memindahkan pembalap ke kursi cadangan.</div>
        </div>`;
    }
    const compactScout = mobileHub.matches && !previewMobile;
    const tiers: (DriverTier | 'ALL')[] = ['ALL', 'F1', 'F1_RESERVE', 'F2', 'F3', 'F4', 'F1_ACADEMY'];
    const scoutCap = Math.max(1, state.facilities.scouting.lvl);
    const list = scoutTierFilter === 'ALL' ? DRIVERS_DATABASE : DRIVERS_DATABASE.filter((d) => d.tier === scoutTierFilter);
    return `${subBar}${otNotice ? `<div class="hm-ot-notice">${esc(otNotice)}</div>` : ''}
      <div class="hm-card hm-sub-card">
        <div class="hm-events-head">Driver Scouting &amp; Market · ${state.activeScouts.length}/${scoutCap} Scouts Active · ${Object.keys(state.scoutingReports).length} Reports</div>
        ${compactScout ? `<div class="scout-tools"><input type="search" placeholder="Cari pembalap" aria-label="Cari pembalap"><select aria-label="Urutan"><option value="default">Urutan awal</option><option value="name">Nama A–Z</option><option value="ovr">OVR diketahui</option><option value="fav">Favorit</option></select><button type="button" data-scout-compare>Bandingkan (${scoutFavorites.size}/3)</button></div><div class="scout-comparison" hidden></div>` : ''}
        <div class="hm-ot-btn-row hm-ot-filter-row">
          ${tiers
            .map(
              (t) =>
                `<button class="hm-mini-go ${scoutTierFilter === t ? 'hm-ot-toggle-on' : ''}" data-scout-tier="${t}" type="button">${t === 'ALL' ? 'ALL' : t.replace('_', ' ')}</button>`,
            )
            .join('')}
        </div>
        <div class="hm-table-list">
          ${list
            .map((db) => {
              const info = getDisplayedDriverInfo(state, db.id);
              const prog = getDriverProgress(state, db.id);
              const activeScout = state.activeScouts.find((s) => s.targetKind === 'DRIVER' && s.targetId === db.id);
              const scouted = info.scouted || isDriverScouted(state, db.id);
              const canScout = !scouted && !activeScout && state.activeScouts.length < scoutCap;
              const scoutTitle = scouted
                ? 'Sudah diketahui penuh'
                : activeScout
                  ? `Scout berjalan (${activeScout.daysRemaining} hari)`
                  : state.activeScouts.length >= scoutCap
                    ? `Kapasitas scouting penuh (${scoutCap})`
                    : `Kirim scout (${getScoutDurationDays('DRIVER', db.tier)} hari)`;
              const badge =
                db.id === state.activeSeats.car1DriverId
                  ? `${state.playerTeamId} CAR #1`
                  : db.id === state.activeSeats.car2DriverId
                    ? `${state.playerTeamId} CAR #2`
                    : db.id === state.activeSeats.reserveDriverId
                      ? `${state.playerTeamId} RESERVE`
                      : negTargetId === db.id
                        ? 'SELECTED'
                        : '';
              return `<div class="hm-row-card hm-ot-market-row">
                <div>
                  <strong>${renderDriverLink(db.id, `${esc(driverDisplayName(db))} (${esc(driverDisplayCode(db))})`)} · ${db.tier}${badge ? ` · <span class="hm-tag-cyan">${badge}</span>` : ''}</strong>
                  <small>${esc(db.currentSeries)} · ${db.nationality} · Age ${prog.age}</small>
                  <small class="${info.scouted ? 'cyan' : 'hm-ot-fog'}">OVR ${info.ovrText} · Potential ${info.potentialText}</small>
                  ${activeScout ? `<small class="cyan">SCOUT ONGOING · ${activeScout.daysRemaining}d tersisa</small>` : ''}
                </div>
                <div class="hm-row-right hm-ot-btn-row">
                  <button class="hm-mini-go" data-scout-driver="${db.id}" type="button" ${canScout ? '' : 'disabled'} title="${esc(scoutTitle)}">${activeScout ? `${activeScout.daysRemaining}D` : scouted ? 'SCOUTED ✓' : 'SEND SCOUT'}</button>
                  ${compactScout ? `<button type="button" data-scout-favorite="${esc(db.id)}" aria-pressed="${scoutFavorites.has(db.id)}">★</button>` : ""}<button class="hm-upg-btn ${negTargetId === db.id ? 'hm-ot-toggle-on' : ''}" data-neg-select="${db.id}" type="button">${negTargetId === db.id ? 'SELECTED' : 'NEGOTIATE'}</button>
                </div>
              </div>`;
            })
            .join('')}
        </div>
      </div>
      ${renderDriverNegotiationPanel()}`;
  }
  function staffName(id: string) {
    const car = getCarEngineerById(id);
    const race = getRaceEngineerById(id);
    return car ? carEngineerDisplayName(car, id) : race ? raceEngineerDisplayName(race, id)
      : powertrainHeadDisplayName(POWERTRAIN_HEADS_DATABASE.find(h => h.id === id), id);
  }

  function staffLink(id: string) {
    return id ? `<button class="hm-staff-link" type="button" data-staff-profile="${esc(id)}">${esc(staffName(id))}</button>` : 'Lowong';
  }

  function renderStaffOffers(mailId?: string) {
    return state.pendingPoachOffers.filter(o => !mailId || o.mailId === mailId).map(o =>
      `<div class="hm-staff-bid"><strong>${esc(o.team)} → ${staffLink(o.staffId)}</strong>
        <button type="button" data-staff-bid="${esc(o.mailId)}" data-counter="1">Counter-Offer · $${o.salaryM.toFixed(2)}M/yr</button>
        <button type="button" data-staff-bid="${esc(o.mailId)}">Lepaskan · +$${(o.buyoutUsd / 1e6).toFixed(2)}M</button></div>`
    ).join('');
  }

  function renderStaffProfileModal(id: string) {
    const car = getCarEngineerById(id);
    const race = getRaceEngineerById(id);
    const eng = car ?? race ?? POWERTRAIN_HEADS_DATABASE.find(h => h.id === id);
    if (!eng) return;
    const record = state.staffRecords[id];
    const leave = state.gardeningLeaveQueue.find(e => e.engineerId === id);
    const known = leave || (car ? isCarEngineerScouted(state, id) : race ? isRaceEngineerScouted(state, id) : true);
    const role = car ? car.role.replace(/_/g, ' ') : race ? 'RACE ENGINEER' : 'HEAD OF POWERTRAIN';
    const active = [...Object.values(state.carEngineers), ...Object.values(state.raceEngineers),
      state.powertrainProgram.headOfPowertrainId].includes(id);
    const teams = [...new Set([eng.currentTeamShort, ...(record?.teams ?? []), active ? state.playerTeamId : null].filter(Boolean))];
    const salary = record?.salaryM ?? eng.salaryM;
    const morale = state.staffMorale[id] ?? 70;
    const bar = (label: string, value: number) => `<div class="hm-staff-bar"><span>${esc(label)}</span>
      <progress max="100" value="${value}"></progress><b>${value}</b></div>`;
    const dialog = document.createElement('dialog');
    dialog.className = 'hm-staff-dialog';
    dialog.setAttribute('aria-label', staffName(id));
    dialog.innerHTML = `<form method="dialog"><button aria-label="Tutup">×</button></form>
      <header>${renderOvrRingSvg(known ? eng.ovr : null, '#55e4d5')}<div><small>${role}</small>
      <h3>${esc(staffName(id))}</h3>${esc(eng.nationality)} · ${eng.age} th</div></header>
      <div class="hm-staff-tags"><span>$${salary.toFixed(2)}M/yr</span><span>Kontrak · ${record?.contractEndYear ?? 'Belum tercatat'}</span>
      <span>${leave ? 'Gardening Leave · ' + leave.daysRemaining + ' hari' : active ? 'Aktif' : esc(record?.employer ?? eng.currentAffiliation)}</span></div>
      <div class="hm-staff-morale">${bar('Morale', morale)}</div>
      ${known ? Object.entries(eng.ratings).map(([key,value]) => bar(key.replace(/([A-Z])/g,' $1'),value)).join('') : '<small>Scout untuk melihat atribut</small>'}
      <div class="hm-staff-tags"><span>Tim · ${esc(teams.join(' → ') || '—')}</span>
        <span>🏆 WCC · ${record?.titles.join(', ') || '—'}</span></div>`;
    dialog.onclose = () => dialog.remove();
    dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
    document.body.append(dialog);
    dialog.showModal();
  }

  function renderStaffTab(): string {
    const subBar = subTabBar<StaffSub>(
      staffSub,
      [
        { id: 'LEADS', label: 'Department Leads' },
        { id: 'RACE_ENG', label: 'Race Engineers' },
        { id: 'MARKET', label: 'Recruitment Market' },
        { id: 'TRAINING', label: 'Training' },
      ],
      'staff-sub',
    ) + renderStaffOffers();
    if (staffSub === 'TRAINING') return subBar + renderTraining(true);
    if (staffSub === 'LEADS') {
      const roles: ('TECHNICAL_DIRECTOR' | 'HEAD_OF_AERO' | 'CHIEF_DESIGNER')[] = [
        'TECHNICAL_DIRECTOR',
        'HEAD_OF_AERO',
        'CHIEF_DESIGNER',
      ];
      return `${subBar}${otNotice ? `<div class="hm-ot-notice">${esc(otNotice)}</div>` : ''}
        <div class="hm-card hm-sub-card">
          <div class="hm-events-head">Car Design Engineers · Cost Cap Exempt</div>
          <div class="hm-table-list">
            ${roles
              .map((role) => {
                const id = state.carEngineers[role];
                const eng = getCarEngineerById(id);
                return `<div class="hm-row-card">
                  <div><strong>${staffLink(id)} · ${role.replace(/_/g, ' ')}</strong><small>${esc(eng?.specialty ?? '')}</small></div>
                  <div class="hm-row-right"><span class="hm-ovr-pill">★ ${eng?.ovr ?? 0}</span>${mobileHub.matches&&!previewMobile?`<progress class="staff-affinity" max="100" value="${eng?.ovr??0}"></progress>`:""}<small>$${state.staffRecords[id]?.salaryM ?? eng?.salaryM ?? 0}M/yr</small></div>
                </div>`;
              })
              .join('')}
          </div>
          ${
            getPowertrainHead(state) ? `<div class="hm-row-card">Head of Powertrain · ${staffLink(getPowertrainHead(state)!.id)}</div>` : ''
          }
          ${
            state.gardeningLeaveQueue.length
              ? `<div class="hm-ot-note">GARDENING LEAVE QUEUE: ${state.gardeningLeaveQueue
                  .map(
                    (e) =>
                      `${staffLink(e.engineerId)} (${e.daysRemaining}d)`,
                  )
                  .join(' · ')}</div>`
              : ''
          }
        </div>`;
    }
    if (staffSub === 'RACE_ENG') {
      return `${subBar}${otNotice ? `<div class="hm-ot-notice">${esc(otNotice)}</div>` : ''}
        <div class="hm-grid-2">
          ${[0, 1].map((seat) => {
            const engId = seat === 0 ? state.raceEngineers.car1EngineerId : state.raceEngineers.car2EngineerId;
            const eng = getRaceEngineerById(engId);
            const driverId = currentDriverIdForSeat(seat as 0 | 1);
            const driverDb = getDriverDbById(driverId);
            const affinity =
              state.driverEngineerAffinity[`${driverId}::${engId}`] ??
              (eng && driverDb ? eng.baseAffinityDrivers[driverDb.code] ?? 42 : 42);
            return `<div class="hm-card hm-sub-card">
              <div class="hm-events-head">Car #${seat + 1} · ${esc(eng ? raceEngineerDisplayCallsign(eng) : 'RACE ENG')}</div>
              <div class="hm-kv-list">
                <div><span>Race Engineer</span><b>${staffLink(engId)}</b></div>
                <div><span>Driver</span><b>${esc(driverLabelForSeat(seat as 0 | 1))}</b></div>
                <div><span>Affinity</span><b class="cyan">${affinity}%</b>${mobileHub.matches&&!previewMobile?`<progress class="staff-affinity" max="100" value="${affinity}"></progress>`:""}</div>
                <div><span>Communication / Setup</span><b>${eng?.ratings.communication ?? 0} / ${eng?.ratings.setupFeedback ?? 0}</b></div>
                <div><span>Strategy / Pit Sync</span><b>${eng?.ratings.strategyCalls ?? 0} / ${eng?.ratings.pitSync ?? 0}</b></div>
              </div>
            </div>`;
          }).join('')}
        </div>`;
    }
    return `${subBar}${otNotice ? `<div class="hm-ot-notice">${esc(otNotice)}</div>` : ''}${renderStaffMarket()}
      <details class="hm-card hm-sub-card"><summary>Head of Powertrain</summary>
      <div class="hm-staff-tags">${POWERTRAIN_HEADS_DATABASE.map(h => staffLink(h.id)).join('')}</div></details>`;
  }
  function facilityEffectNow(fid: FacilityId): string {
    const fac = state.facilities[fid];
    switch (fid) {
      case 'designCentre':
        return `${fac.lvl} parallel R&D slots · project speed +${Math.max(0, (fac.lvl - 1) * 6)}%`;
      case 'windTunnel':
        return `Aero perf gain ${fac.lvl >= 3 ? '+' : ''}${(fac.lvl - 3) * 3}%`;
      case 'cfdSimulator':
        return `CFD perf gain ${fac.lvl >= 3 ? '+' : ''}${(fac.lvl - 3) * 2}%`;
      case 'raceSimulator':
        return `Setup feedback & feeder progression support (Lv.${fac.lvl})`;
      case 'pitCrew': {
        // TASK-21: bonus Speed Drill XP + kelelahan kru (fatigue > 70% = risiko slow stop).
        const crew = ensurePitCrewTrainingState(state);
        const fatigue = getPitCrewFatiguePct(state);
        return `Pit stop base ${(getPitCrewBaseSec(state) - getPitCrewTrainingSpeedBonusSec(state)).toFixed(2)}s stationary${
          fac.cond < 50 ? ' (low condition +0.08s)' : ''
        } · fatigue ${Math.round(fatigue)}%${fatigue > PIT_CREW_FATIGUE_SLOW_THRESHOLD ? ' (slow stop risk)' : ''} · Speed XP ${Math.round(
          crew.speedXp,
        )}`;
      }
      case 'scouting':
        return `${fac.lvl} parallel scouts · Junior Academy ${Math.min(6, fac.lvl + 2)} slots`;
      case 'hospitality':
        return `PR obligation income +${fac.lvl * 5}% · reputation events`;
      case 'powertrainDyno':
        return fac.lvl < 1
          ? `BELUM DIBUKA · investasi $${(POWERTRAIN_OPEN_COST_USD / 1_000_000).toFixed(0)}M luar-cap membuka In-House Powertrain Division`
          : `${getPowertrainDynoHoursBudget(state)} dyno hours/musim · packaging ${getPowertrainPackagingPenaltyPct(state).toFixed(1)}%${fac.lvl >= 3 ? ' (Synergy aktif)' : ''} · pasokan mesin ${getPowertrainCustomerCapacity(state)} tim AI Customer`;
    }
  }

  let facilitySelection = "";
  function renderFacilitiesTab(): string {
    return `<div class="hm-card hm-sub-card">
      <div class="hm-events-head">HQ Factory &amp; R&amp;D Facilities (${FACILITY_IDS.length} Departments) · ${esc(playerTeamShortName())}</div>${mobileHub.matches&&!previewMobile?`<div class="facility-picker"><button type="button" data-facility-list>‹ Semua fasilitas</button><select aria-label="Fasilitas"><option value="">Semua fasilitas</option>${FACILITY_IDS.map(id=>`<option value="${id}" ${facilitySelection===id?"selected":""}>${esc(FACILITY_META[id].name)}</option>`).join("")}</select></div>`:""}
      <div class="hm-table-list">
        ${FACILITY_IDS.map((fid: FacilityId) => {
          const fac = state.facilities[fid];
          const meta = FACILITY_META[fid];
          // TASK-05: Powertrain & Dyno Centre — Lvl 0 = belum dibuka ($35M luar-cap), upgrade $8M/level (luar-cap).
          const isPt = fid === 'powertrainDyno';
          const upCostUsd = isPt
            ? fac.lvl === 0
              ? POWERTRAIN_OPEN_COST_USD
              : POWERTRAIN_UPGRADE_COST_USD
            : 4_000_000;
          const upLabel = isPt
            ? fac.lvl === 0
              ? `BUKA ($${(upCostUsd / 1_000_000).toFixed(0)}M)`
              : `LV+1 ($${(upCostUsd / 1_000_000).toFixed(0)}M)`
            : 'LV+1 ($4M)';
          const maintCost = 500_000;
          const lvlText = isPt && fac.lvl === 0 ? 'BELUM DIBUKA' : `Lv.${fac.lvl}/${fac.max}`;
          const nextText = isPt && fac.lvl === 0 ? 'Buka fasilitas' : `Upgrade Lv.${fac.lvl + 1}`;
          return `<div class="hm-row-card">
            <div>
              <strong>${meta.name} (${lvlText})</strong>${mobileHub.matches&&!previewMobile?`<div class="facility-level">${Array.from({length:fac.max},(_,i)=>`<i class="${i<fac.lvl?"on":""}"></i>`).join("")}</div><progress class="facility-condition" max="100" value="${fac.cond}" aria-label="Kondisi fasilitas"></progress>`:""}
              <small>${meta.effect}</small>
              <small class="cyan">NOW: ${facilityEffectNow(fid)}</small>
              <small>Condition ${fac.cond}% · ${fac.lvl >= fac.max ? 'MAX LEVEL' : nextText}</small>
            </div>
            <div class="hm-row-right">
              <span class="hm-ovr-pill">${fac.cond}%</span>
              <button class="hm-upg-btn" data-fac-up="${fid}" type="button" ${
                fac.lvl >= fac.max || state.balanceUsd < upCostUsd ? 'disabled' : ''
              }>${fac.lvl >= fac.max ? 'MAX' : upLabel}</button>
              <button class="hm-mini-go" data-fac-maint="${fid}" type="button" ${
                (isPt && fac.lvl === 0) || fac.cond >= 100 || state.balanceUsd < maintCost ? 'disabled' : ''
              }>MAINTAIN ($0.5M)</button>
            </div>
          </div>`;
        }).join('')}
      </div>
      <div class="hm-ot-note">Fasilitas terhubung ke simulasi: Design Centre (slot &amp; kecepatan R&amp;D), Wind Tunnel/CFD (gain aero), Race Simulator (setup), Pit Crew Hub (pit stop 3D), Scouting (scout &amp; akademi), Hospitality (bonus PR), Powertrain &amp; Dyno Centre (jam dyno 4 sumbu R&amp;D mesin, Works Packaging Synergy, pasokan mesin ke tim AI Customer).</div>
    </div>`;
  }

  /** TASK-20: tekanan Board — pemecatan, tawaran pindah tim & promosi akhir musim. */
  function renderBoardContractCard(): string {
    ensurePressureState(state);
    const pressure = state.pressureAndTargets;
    const fired = state.boardConfidence <= 0;
    const offerRows = pressure.pendingOffers.map((o) => {
      const t = getTeamById(o.teamId as TeamShort);
      return `<div class="hm-row-card">
        <div><strong>${esc(teamNameByShort(o.teamId))} · ${o.kind === 'DISMISSAL_RESCUE' ? 'PEMULIHAN PEMECATAN' : 'PROMOSI'}</strong><small>${esc(o.headline)} · rating ${t.rating} · ${o.contractYears} musim · target ${esc(t.objectiveText)}</small></div>
        <div class="hm-row-right" style="display:flex;gap:6px">
          <button type="button" class="hm-mini-go" data-board-offer="${esc(o.id)}">TERIMA KONTRAK</button>
          ${o.kind === 'PROMOTION' ? `<button type="button" class="hm-mini-go" data-board-decline="${esc(o.id)}">TOLAK</button>` : ''}
        </div>
      </div>`;
    }).join('');
    return `<div class="hm-card hm-sub-card">
      <div class="hm-events-head">Board Pressure · Pemecatan &amp; Pindah Tim</div>${mobileHub.matches&&!previewMobile?`<progress class="board-confidence" max="100" value="${state.boardConfidence}" aria-label="Board confidence"></progress>`:""}
      <div class="hm-kv-list">
        <div><span>Board Confidence</span><b class="${fired ? 'hm-txt-red' : 'cyan'}">${Math.round(state.boardConfidence)}%</b></div>
        <div><span>Ambang Pemecatan</span><b>0% → tawaran melatih tim lain (bukan game over)</b></div>
        <div><span>Pemecatan Karier</span><b>${pressure.dismissals}×</b></div>
        <div><span>Promosi Tim Besar</span><b>Overachieve tim kecil (rating ≤ 82) finis 3 besar → kontrak baru akhir musim</b></div>
      </div>
      ${fired ? '<div class="hm-ot-warn">Board Confidence 0% — Board memecatmu. Terima salah satu tawaran tim di bawah untuk bangkit.</div>' : ''}
      ${offerRows ? `<div class="hm-table-list">${offerRows}</div>` : '<div class="hm-ot-note">Belum ada tawaran tim. Jaga Board Confidence di atas 0% atau overachieve bersama tim kecil untuk mendapat kontrak tim besar di akhir musim.</div>'}
    </div>`;
  }

  function renderBoardTab(): string {
    const cap = getCostCapStatus(state);
    const boardLabel = getBoardConfidenceLabel(state.boardConfidence);
    const history = Array.isArray(state.reputationHistory) ? state.reputationHistory.slice(-6).reverse() : [];
    const sponsorBits = state.activeSponsors.map((a) => {
      const sp = getSponsorById(a.sponsorId);
      return `${a.tier} ${sp ? sponsorDisplayLivery(sp) : a.sponsorId} ${Math.round(a.trustPct)}%`;
    });
    return `${otNotice ? `<div class="hm-ot-notice">${esc(otNotice)}</div>` : ''}<div class="hm-grid-2">
      <div class="hm-card hm-sub-card">
        <div class="hm-events-head">Board Expectations &amp; FIA 2026 Governance</div>${mobileHub.matches&&!previewMobile?`<div class="board-gauges">${[["Kepercayaan",state.boardConfidence],["Reputasi",state.teamReputation]].map(([label,value])=>`<label>${label}<b>${Math.round(Number(value))}%</b><progress max="100" value="${value}"></progress></label>`).join("")}<div><small>Posisi konstruktor</small><b>P${sortedTeamStandings().findIndex(t=>t.short===state.playerTeamId)+1}</b><small>${esc(boardObjective(state))}</small></div></div>`:""}
        <div class="hm-kv-list">
          <div><span>Board Confidence</span><b class="cyan">${boardLabel} (${Math.round(state.boardConfidence)}%)</b></div>
          <div><span>Season Constructor Target</span><b>${esc(boardObjective(state))}</b></div>
          ${state.minorityInvestor ? '<div><span>Investor minoritas</span><b>Penurunan Confidence ×2</b></div>' : ''}
          ${state.capSanction ? `<div><span>Putusan FIA</span><b>${esc(state.capSanction.summary)}</b></div>` : ''}
          <div><span>Long-Term Objective</span><b>Constructors' Champion</b></div>
          <div><span>Team Reputation</span><b>${Math.round(state.teamReputation)} / 100</b></div>
          <div><span>Sponsor Trust</span><b>${sponsorBits.length ? esc(sponsorBits.join(' · ')) : 'NO ACTIVE SPONSOR'}</b></div>
          <div><span>Cost Cap Compliance</span><b class="${cap.overCap ? 'hm-txt-red' : 'cyan'}">${cap.overCap ? `BREACH · $${cap.overageM.toFixed(2)}M OVER` : `COMPLIANT · $${cap.remainingM.toFixed(1)}M headroom`}</b></div>
          <div><span>Rookie FP1 Mandatory</span><b>C1 ${state.rookieFp1Counts[0]}/2 · C2 ${state.rookieFp1Counts[1]}/2</b></div>
          <div><span>Active FIA Ruleset</span><b>${ACTIVE_REGULATIONS.label} (Developer-Locked)</b></div>
          <div><span>Race Distance / Pit Limit</span><b>${ACTIVE_REGULATIONS.race.targetDistanceKm} km · ${ACTIVE_REGULATIONS.pitLane.speedLimitKmh} km/h</b></div>
          <div><span>Dry Compound Rule</span><b>Min ${ACTIVE_REGULATIONS.tyres.minDryCompounds} Dry Compounds</b></div>
        </div>
        ${
          cap.overCap
            ? `<div class="hm-ot-warn">Proyeksi akhir musim · ${cap.sanctionText}</div>`
            : cap.lowHeadroom
              ? `<div class="hm-ot-warn">Cost Cap headroom di bawah $15M — batasi pengeluaran non-esensial.</div>`
              : ''
        }
      </div>
      <div class="hm-card hm-sub-card">
        <div class="hm-events-head">Reputation History</div>
        <div class="hm-table-list">
          ${history
            .map(
              (h) => `<div class="hm-row-card">
                <div><strong>${fmtDate(h.dateIso)}</strong><small>Team Reputation snapshot</small></div>
                <div class="hm-row-right"><span class="hm-ovr-pill">${h.reputation} / 100</span></div>
              </div>`,
            )
            .join('')}
        </div>
      </div>
    </div>${renderBoardContractCard()}${renderRegulationVoteCard()}`;
  }
  /** TASK-23: kartu FIA Regulation Vote di Board (proposal paruh musim + hasil Team Principals Vote). */
  function renderRegulationVoteCard(): string {
    const voting = ensureRegulationVoting(state);
    const mods = getActiveRegulationModifiers(state);
    const capLimit = getActiveCostCapLimitM(state);
    const open = voting.proposals.filter((p) => p.status === 'OPEN');
    const decided = voting.proposals
      .filter((p) => p.status !== 'OPEN')
      .slice(-4)
      .reverse();
    const voteRow = (id: string): string =>
      `<div class="hm-ot-btn-row">
        <button class="hm-mini-go" data-reg-vote="${esc(id)}:YES" type="button">SETUJU</button>
        <button class="hm-mini-go" data-reg-vote="${esc(id)}:NO" type="button">TOLAK</button>
      </div>`;
    return `<div class="hm-card hm-sub-card">
      <div class="hm-events-head">FIA Regulation Vote ${state.seasonYear + 1} · Team Principals Vote</div>${mobileHub.matches&&!previewMobile?`<div class="vote-count">${open.length} terbuka · ${decided.length} diputuskan</div>`:""}
      <div class="hm-kv-list">
        <div><span>Plafon Cost Cap aktif</span><b>$${capLimit.toFixed(1)}M</b></div>
        <div><span>Aturan hasil voting musim ini</span><b>${
          mods.labels.length ? esc(mods.labels.join(' · ')) : 'Belum ada — aturan dasar FIA berlaku'
        }</b></div>
      </div>
      ${
        open.length === 0
          ? `<div class="hm-ot-note">Voting regulasi dibuka pertengahan musim (mulai ronde 12). Semua AI Team Principal memilih SETUJU/TOLAK secara strategis; hasil resmi berlaku saat Season Rollover dan menuntut adaptasi Research.</div>`
          : ''
      }
      <div class="hm-table-list">
        ${open
          .map(
            (p) => `<div class="hm-row-card">
              <div>
                <strong>${esc(p.title)} · ${esc(REGULATION_PROPOSAL_LABELS[p.kind])}</strong>
                <small>${esc(p.summary)}</small>
                <small>${esc(p.effectText)}</small>
                <small>Suara Anda: ${
                  p.playerVote === 'PENDING' ? 'BELUM MEMILIH' : p.playerVote === 'YES' ? 'SETUJU' : 'TOLAK'
                } · tutup ${esc(p.closesIso)}</small>
              </div>
              <div class="hm-row-right">${
                p.playerVote === 'PENDING' ? voteRow(p.id) : '<span class="hm-status-tag done">VOTE TERCATAT</span>'
              }</div>
            </div>`,
          )
          .join('')}
        ${decided
          .map(
            (p) => `<div class="hm-row-card">
              <div><strong>${esc(p.title)}</strong><small>${esc(p.note || p.effectText)}</small></div>
              <div class="hm-row-right"><span class="hm-status-tag ${
                p.status === 'PASSED' ? 'ready' : 'done'
              }">${p.status}</span></div>
            </div>`,
          )
          .join('')}
      </div>
    </div>`;
  }
  function renderEmergencyFunding(): string {
    const critical = state.balanceUsd < 2_000_000;
    const loan = state.bankLoan;
    if (!critical && !loan && !state.minorityInvestor) return '';
    return `<div class="hm-card hm-sub-card">
      <div class="hm-events-head">${critical ? 'Kas kritis · Pendanaan darurat' : 'Pendanaan'} · Non-cap</div>${mobileHub.matches&&!previewMobile&&loan?`<progress class="finance-loan" max="12" value="${loan.paid}" aria-label="Cicilan terbayar"></progress>`:""}
      ${loan ? `<div class="hm-ot-note">Bank · ${loan.paid}/12 cicilan dibayar · sisa $${(loan.totalUsd - Math.round(loan.totalUsd * loan.paid / 12)).toLocaleString('en-US')} termasuk bunga 12%</div>`
        : critical ? `<div class="hm-ot-btn-row">
          <select aria-label="Pinjaman bank" id="hm-loan-size">${Array.from({ length: 11 }, (_, i) =>
            `<option value="${10+i}">$${10+i}M · total $${((10+i)*1.12).toFixed(2)}M</option>`).join('')}</select>
          <button type="button" class="hm-mini-go" data-funding="bank">PINJAM BANK</button>
          <span class="hm-ot-note">Bunga total 12% · 12 cicilan mulai bulan depan · target Board tetap</span>
        </div>` : ''}
      ${state.minorityInvestor ? '<div class="hm-ot-note">Investor aktif · Target P1 · Penurunan Board Confidence ×2</div>'
        : critical ? `<div class="hm-ot-btn-row">
          <button type="button" class="hm-mini-go" data-funding="investor">JUAL SAHAM MINORITAS · +$25M</button>
          <span class="hm-ot-note">Tanpa utang · Permanen · Target P1 · Penurunan Board Confidence ×2</span>
        </div>` : ''}
    </div>`;
  }

  function renderFinancesTab(): string {
    const boost = titleBoost(state);
    const last = state.commercial?.lastGP;
    const subBar = subTabBar<FinSub>(
      finSub,
      [
        { id: 'LEDGER', label: 'Cost Cap & Ledger' },
        { id: 'SPONSORS', label: 'Sponsorships & PR' },
      ],
      'fin-sub',
    );
    const cap = getCostCapStatus(state);
    if (finSub === 'LEDGER') {
      const rank = sortedTeamStandings().findIndex((t) => t.short === state.playerTeamId) + 1;
      const projectedPrizeM = concordePrizeUsd(rank) / 1_000_000;
      const { grant, entryFeeUsd, prizeUsd, paidMonths } = state.concorde;
      const box = state.pitGarageOrder.indexOf(state.playerTeamId) + 1;
      return `${subBar}
        ${mobileHub.matches&&!previewMobile?`<div class="finance-summary"><div><small>Kas tersedia</small><b>$${(state.balanceUsd/1e6).toFixed(2)}M</b></div><div><small>Cost Cap terpakai</small><b>$${state.costCapSpentM.toFixed(2)}M</b></div><div><small>Sisa batas</small><b>$${cap.remainingM.toFixed(2)}M</b></div></div>`:""}
        ${renderEmergencyFunding()}
        ${otNotice ? `<div class="hm-ot-notice" role="status">${esc(otNotice)}</div>` : ''}
        <div class="hm-card hm-sub-card">
          <h3>Merchandise &amp; Fanbase · Non-Cap</h3>
          <div class="hm-ot-note">${last
            ? `${last.season} R${last.round} · Merchandise +$${last.merchandiseUsd.toLocaleString('en-US')} · Personal sponsors +$${last.backingUsd.toLocaleString('en-US')}`
            : 'Belum ada pembayaran GP.'}</div>
          <small>$200k–$2.2M per GP sesuai fame kedua pembalap. Sponsor personal dibayar 1/24 nilai tahunan per GP selama di kursi utama.</small>
        </div>
        <div class="hm-grid-2">
          <div class="hm-card hm-sub-card">
            <div class="hm-events-head">${state.seasonYear} FIA Cost Cap &amp; Ledger</div>
            ${costCapBar(cap)}
            <div class="hm-kv-list">
              <div><span>Available Cash Balance</span><b class="cyan">$${state.balanceUsd.toLocaleString('en-US')}</b></div>
              <div><span>Cap-Included Spend</span><b>$${state.costCapSpentM.toFixed(2)}M</b></div>
              <div><span>Cap-Exempt Spend</span><b>$${state.nonCapSpentM.toFixed(2)}M</b></div>
              <div><span>Remaining Cap Headroom</span><b class="cyan">$${cap.remainingM.toFixed(2)}M</b></div>
              <div><span>FIA Entry Fee · Non-Cap</span><b>−$${entryFeeUsd.toLocaleString('en-US')}</b></div>
              <div><span>${grant ? 'New Entrant Grant' : 'Concorde Prize'} · Box #${box}</span><b>$${prizeUsd / 1_000_000}M</b></div>
              <div><span>Mar–Dec · $${(prizeUsd / 10_000_000).toFixed(1)}M / month</span><b>${paidMonths}/10 · $${(paidMonths * prizeUsd / 10_000_000).toFixed(1)}M received</b></div>
              <div><span>Next Season Projection</span><b>$${projectedPrizeM.toFixed(1)}M (P${rank})</b></div>
            </div>
            ${
              cap.overCap
                ? `<div class="hm-ot-warn">Proyeksi akhir musim · ${cap.sanctionText}</div>`
                : cap.lowHeadroom
                  ? `<div class="hm-ot-warn">Headroom Cost Cap tersisa &lt; $15M.</div>`
                  : ''
            }
          </div>
          <div class="hm-card hm-sub-card">
            <div class="hm-events-head">Cost Cap Categories</div>${mobileHub.matches&&!previewMobile?`<details class="finance-detail"><summary>Rincian kategori dan batas FIA</summary>`:""}
            <div class="hm-kv-list">
              <div><span>Cap-Included</span><b>R&amp;D · Manufacturing · Crash Repair · PU Extra · Race Engineer salary · Facility upgrades</b></div>
              <div><span>Cap-Exempt</span><b>Car Design Engineers (TD / HoA / CD) · Buyout · Driver salaries · PR/Hospitality</b></div>
              <div><span>FIA Limit</span><b>$${cap.capLimitM.toFixed(1)}M / season</b></div>
            </div>
            ${mobileHub.matches&&!previewMobile?"</details>":""}
          </div>
        </div>`;
    }
    const tierList = ['TITLE', 'PRINCIPAL', 'TECHNICAL', 'ASSOCIATE'] as const;
    const sponsorMobile=mobileHub.matches&&!previewMobile;
    const hospLvl = state.facilities.hospitality?.lvl ?? 0;
    const pendingObs = state.pendingObligations.filter((o) => o.resolved === 'PENDING');
    return `${subBar}
      ${otNotice ? `<div class="hm-ot-notice">${esc(otNotice)}</div>` : ''}
      <div class="hm-grid-2">
        <div class="hm-card hm-sub-card">
          <div class="hm-events-head">Active Sponsorship Slots (4 Slots)</div>
          <div class="hm-table-list">
            ${(['TITLE', 'PRINCIPAL', 'TECHNICAL', 'ASSOCIATE'] as const)
              .map((tier) => {
                const active = state.activeSponsors.find((s) => s.tier === tier);
                const base = active ? getSponsorById(active.sponsorId) : undefined;
                const sp = base && sponsorTerms(base, active?.fameBonusPct);
                if (!active || !sp) {
                  return `<div class="hm-row-card">
                    <div><strong>${tier} SLOT · VACANT</strong><small>Belum ada sponsor aktif untuk slot ini.</small></div>
                    <div class="hm-row-right"><span class="hm-status-tag">OPEN</span></div>
                  </div>`;
                }
                return `<div class="hm-row-card">
                  <div>
                    <strong>${tier} · ${esc(sponsorDisplayName(sp, sp.id))} [${esc(sponsorDisplayLivery(sp))}]</strong>
                    <small>${esc(sp.industry)} · Target: ${esc(sp.targetLabel)} · Per race $${(sp.perRaceUsd / 1000).toFixed(0)}k + bonus $${(sp.targetBonusUsd / 1_000_000).toFixed(2)}M</small>
                    <small>Trust ${Math.round(active.trustPct)}% · Evaluated ${active.weekendsEvaluated} weekend(s) · Signed ${fmtDate(active.signedIso)}${sp.techPerk ? ` · ${esc(sp.techPerk.label)}` : ''}</small>
                  </div>
                  <div class="hm-row-right"><span class="hm-ovr-pill">${Math.round(active.trustPct)}%</span>${sponsorMobile?`<progress max="100" value="${active.trustPct}" aria-label="Trust sponsor"></progress>`:""}</div>
                </div>`;
              })
              .join('')}
          </div>
        </div>
        <div class="hm-card hm-sub-card">
          <div class="hm-events-head">PR / Hospitality Obligations</div>
          <div class="hm-table-list">
            ${
              pendingObs.length
                ? pendingObs
                    .map((ob) => {
                      const sp = getSponsorById(ob.sponsorId);
                      return `<div class="hm-row-card">
                        <div><strong>${esc(ob.title)}</strong><small>${esc(sponsorDisplayName(sp, ob.sponsorId))} · Due ${fmtDate(ob.dueIso)} · Round ${ob.raceRound} · Bonus $${(ob.payUsd / 1000).toFixed(0)}k (+${hospLvl * 5}% Hospitality)</small></div>
                        <div class="hm-ot-btn-row">
                          <button class="hm-upg-btn" data-ob-resolve="${ob.id}:1" type="button">ATTEND</button>
                          <button class="hm-mini-go" data-ob-resolve="${ob.id}:0" type="button">SKIP</button>
                        </div>
                      </div>`;
                    })
                    .join('')
                : '<div class="hm-ot-note">Tidak ada PR obligation yang menunggu.</div>'
            }
          </div>
          <div class="hm-ot-note">Attend: bonus PR × (1 + ${hospLvl * 5}% Hospitality) &amp; Reputasi +2 (pembalap -3 stabilitas). Skip: Reputasi -3, pembalap +2 stabilitas. Overdue auto-expire (Reputasi -3).</div>
        </div>
      </div>
      <div class="hm-card hm-sub-card">
        <div class="hm-events-head">Sponsor Market · Team Reputation ${Math.round(state.teamReputation)}/100</div>${sponsorMobile?`<select class="sponsor-tier-select" aria-label="Tier sponsor">${tierList.map(t=>`<option value="${t}">${t}</option>`).join("")}</select>`:""}
        <div class="hm-ot-sponsor-grid">
          ${tierList
            .map((tier) => {
              const offers = getAvailableSponsorOffers(state, tier);
              const locked = getSponsorsByTier(tier).map(s => sponsorTerms(s, boost))
                .filter(s => state.teamReputation < s.minReputation && !state.activeSponsors.some(a => a.sponsorId === s.id));
              return `<div class="hm-ot-sponsor-tier" data-sponsor-tier="${tier}">
                ${tier === 'TITLE' ? `<div class="hm-ot-note">Tier S · ${boost
                  ? `Fame −${Math.round(boost / 2)} Min Rep (min 20) · +${boost}% upfront, per GP &amp; bonus target untuk kontrak baru`
                  : 'Fame ≥ 80 membuka diskon reputasi &amp; bonus kontrak +10–30%'}</div>` : ''}
                <div class="hm-ot-sponsor-tier-head">${tier} SLOT <span>${offers.length} offer(s)${locked.length ? ` · ${locked.length} locked` : ''}</span></div>
                ${offers
                  .map(
                    (s) => `<div class="hm-ot-sponsor-card" style="border-left-color:${s.brandColor}">
                      <div class="hm-ot-sponsor-head"><strong>${esc(sponsorDisplayName(s, s.id))}</strong><span class="hm-ot-sponsor-decal">${esc(sponsorDisplayLivery(s))}</span></div>
                      <small>${esc(s.industry)} · Min Rep ${s.minReputation} · Upfront $${(s.upfrontUsd / 1_000_000).toFixed(1)}M · Per GP $${(s.perRaceUsd / 1000).toFixed(0)}k</small>
                      <small>Target: ${esc(s.targetLabel)} · Bonus $${(s.targetBonusUsd / 1_000_000).toFixed(2)}M · Miss -$${(s.missPenaltyUsd / 1000).toFixed(0)}k</small>
                      <small>PR: ${esc(s.obligationTitle)} · $${(s.obligationPayUsd / 1000).toFixed(0)}k</small>
                      ${s.techPerk ? `<small class="cyan">TECH PERK: ${esc(s.techPerk.label)}</small>` : ''}
                      <div class="hm-ot-btn-row"><button class="hm-upg-btn" data-sponsor-sign="${s.id}" type="button">SIGN · +$${(s.upfrontUsd / 1_000_000).toFixed(0)}M</button></div>
                    </div>`,
                  )
                  .join('')}
                ${locked
                  .map(
                    (s) => `<div class="hm-ot-sponsor-card locked" style="border-left-color:${s.brandColor}">
                      <div class="hm-ot-sponsor-head"><strong>${esc(sponsorDisplayName(s, s.id))}</strong><span class="hm-ot-sponsor-decal">${esc(sponsorDisplayLivery(s))}</span></div>
                      <small>LOCKED · Butuh Reputasi ${s.minReputation} (saat ini ${Math.round(state.teamReputation)}) · Upfront $${(s.upfrontUsd / 1_000_000).toFixed(1)}M</small>
                    </div>`,
                  )
                  .join('')}
                ${offers.length === 0 && locked.length === 0 ? '<div class="hm-ot-note">Semua sponsor tier ini sudah aktif.</div>' : ''}
              </div>`;
            })
            .join('')}
        </div>
        <div class="hm-ot-note">Upfront fee masuk kas sebagai pemasukan non-Cap. Sign otomatis mengganti slot tier yang sama &amp; menjadwalkan PR obligation sebelum GP berikutnya; decal livery 3D langsung sinkron.</div>
      </div>`;
  }
  function renderDriverLink(dbId: string, labelHtml: string, cls = ''): string {
    if (!dbId) return labelHtml;
    return `<button type="button" class="hm-drv-link${cls ? ` ${cls}` : ''}" data-driver-profile="${esc(dbId)}" title="Lihat profil & sejarah pembalap">${labelHtml}</button>`;
  }

  function renderOvrRingSvg(ovr: number | null, accent: string): string {
    const val = ovr === null ? 0 : Math.max(0, Math.min(100, ovr));
    const r = 24;
    const c = 2 * Math.PI * r;
    const dash = (val / 100) * c;
    return `<svg class="hm-dp-ring" viewBox="0 0 60 60" role="img" aria-label="OVR ${ovr ?? '?'}">
      <circle cx="30" cy="30" r="${r}" fill="none" stroke="rgba(148,163,184,0.22)" stroke-width="5"/>
      <circle cx="30" cy="30" r="${r}" fill="none" stroke="${accent}" stroke-width="5" stroke-linecap="round"
        stroke-dasharray="${dash.toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 30 30)"/>
      <text x="30" y="31" text-anchor="middle" dominant-baseline="central" class="hm-dp-ring-val">${ovr ?? '?'}</text>
      <text x="30" y="45" text-anchor="middle" class="hm-dp-ring-lbl">OVR</text>
    </svg>`;
  }

  function renderProfileRadarSvg(
    axes: ReadonlyArray<{ label: string; value: number }>,
    accent: string,
  ): string {
    const cx = 105;
    const cy = 92;
    const maxR = 62;
    const n = axes.length;
    const pt = (i: number, frac: number) => {
      const a = (2 * Math.PI * i) / n - Math.PI / 2;
      return `${(cx + maxR * frac * Math.cos(a)).toFixed(1)},${(cy + maxR * frac * Math.sin(a)).toFixed(1)}`;
    };
    const grids = [1, 0.75, 0.5, 0.25]
      .map((f) => `<polygon fill="none" stroke="rgba(148,163,184,0.22)" stroke-width="1" points="${axes.map((_, i) => pt(i, f)).join(' ')}"/>`)
      .join('');
    const spokes = axes
      .map((_, i) => {
        const [x, y] = pt(i, 1).split(',');
        return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="rgba(148,163,184,0.18)" stroke-width="1"/>`;
      })
      .join('');
    const poly = axes.map((ax, i) => pt(i, Math.max(0.08, Math.min(1, ax.value / 100)))).join(' ');
    const labels = axes
      .map((ax, i) => {
        const a = (2 * Math.PI * i) / n - Math.PI / 2;
        const lx = cx + (maxR + 18) * Math.cos(a);
        const ly = cy + (maxR + 15) * Math.sin(a);
        return `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" dominant-baseline="central" class="hm-dp-radar-lbl">${ax.label} ${Math.round(ax.value)}</text>`;
      })
      .join('');
    return `<svg class="hm-dp-radar" viewBox="0 0 210 186" role="img" aria-label="Radar 6 atribut">
      ${grids}${spokes}
      <polygon fill="${accent}33" stroke="${accent}" stroke-width="2" points="${poly}"/>
      ${labels}
    </svg>`;
  }

  function renderDriverProfileModal(): string {
    if (!selectedDriverProfileId) return '';
    const db = getDriverDbById(selectedDriverProfileId);
    if (!db) return '';
    const book = ensureBook();
    const prog = developDriver(state, db.id);
    const scouted = isDriverScouted(state, db.id);
    const info = getDisplayedDriverInfo(state, db.id);
    const allTime = getDriverAllTimeStats(book, db.id);
    const seasonRec = book.drivers[db.id];
    const h2h = getDriverTeammateH2H(book, db.id);
    const teamColorMap = new Map(teamMetaList().map((t) => [t.short, t.color]));
    const activeTeam =
      db.id === state.activeSeats.car1DriverId || db.id === state.activeSeats.car2DriverId
        ? state.playerTeamId
        : seasonRec?.teamShort ?? db.currentTeamShort ?? '';
    const accent = teamColorMap.get(activeTeam) ?? '#00d2ff';
    const fame = getMarketability(state, db.id);
    const slPct = Math.min(100, Math.round((prog.superLicencePts / 40) * 100));
    const morale = Math.round(prog.seasonMorale ?? 70);
    const activeScout = state.activeScouts.find((s) => s.targetKind === 'DRIVER' && s.targetId === db.id);
    const scoutCap = Math.max(1, state.facilities.scouting.lvl);
    const canScout = !scouted && !activeScout && state.activeScouts.length < scoutCap;

    const axes = [
      { label: 'PAC', full: 'Pace', value: prog.pace },
      { label: 'RAC', full: 'Racecraft', value: prog.racecraft },
      { label: 'TYR', full: 'Smoothness', value: prog.smoothness },
      { label: 'CON', full: 'Consistency', value: prog.consistency },
      { label: 'WET', full: 'Wet Skill', value: prog.wetSkill },
      { label: 'ADP', full: 'Adaptability', value: prog.adaptability },
    ];
    const attrColor = (v: number) => (v >= 85 ? '#22c55e' : v >= 72 ? '#38bdf8' : v >= 60 ? '#f59e0b' : '#ef4444');

    const showingSeason = driverProfileStatsTab === 'SEASON';
    const kpi = showingSeason
      ? {
          starts: seasonRec?.starts ?? 0,
          wins: seasonRec?.wins ?? 0,
          podiums: seasonRec?.podiums ?? 0,
          poles: seasonRec?.poles ?? 0,
          fl: seasonRec?.fastestLaps ?? 0,
          pts: seasonRec?.points ?? 0,
          dnfs: seasonRec?.dnfs ?? 0,
          best: seasonRec && seasonRec.bestFinish < 99 ? `P${seasonRec.bestFinish}` : '—',
        }
      : {
          starts: allTime.starts,
          wins: allTime.wins,
          podiums: allTime.podiums,
          poles: allTime.poles,
          fl: allTime.fastestLaps,
          pts: allTime.points,
          dnfs: allTime.dnfs,
          best: allTime.bestFinish < 99 ? `P${allTime.bestFinish}` : '—',
        };

    const formChips = (seasonRec?.rounds ?? [])
      .slice(-10)
      .map((r) => {
        const cls = r.dsq || !r.classified
          ? 'dnf'
          : r.finishPos === 1
            ? 'p1'
            : r.finishPos === 2
              ? 'p2'
              : r.finishPos === 3
                ? 'p3'
                : r.finishPos <= 10
                  ? 'pts'
                  : 'out';
        const txt = r.dsq ? 'DSQ' : !r.classified ? 'DNF' : `P${r.finishPos}`;
        return `<span class="hm-dp-form-chip ${cls}" title="R${r.round} · Grid P${r.gridPos} · ${r.points} pts"><b>R${r.round}</b>${txt}${r.fastestLap ? '<i>⚡</i>' : ''}</span>`;
      })
      .join('');

    const h2hBlock = h2h
      ? (() => {
          const opp = getDriverDbById(h2h.opponentId);
          const oppCode = opp ? driverDisplayCode(opp) : h2h.opponentId.slice(0, 3).toUpperCase();
          const qTot = Math.max(1, h2h.qualiFor + h2h.qualiAgainst);
          const rTot = Math.max(1, h2h.raceFor + h2h.raceAgainst);
          const qPct = Math.round((h2h.qualiFor / qTot) * 100);
          const rPct = Math.round((h2h.raceFor / rTot) * 100);
          return `<div class="hm-dp-h2h">
            <div class="hm-dp-sec-title">TEAMMATE H2H vs ${esc(oppCode)}</div>
            <div class="hm-dp-h2h-row">
              <span>QUALI</span>
              <b>${h2h.qualiFor}</b>
              <div class="hm-dp-split"><i style="width:${qPct}%;background:${accent}"></i></div>
              <b>${h2h.qualiAgainst}</b>
            </div>
            <div class="hm-dp-h2h-row">
              <span>RACE</span>
              <b>${h2h.raceFor}</b>
              <div class="hm-dp-split"><i style="width:${rPct}%;background:${accent}"></i></div>
              <b>${h2h.raceAgainst}</b>
            </div>
          </div>`;
        })()
      : '';

    const trophyChips = allTime.trophies.length
      ? allTime.trophies
          .map((t) => `<span class="hm-dp-trophy">🏆 ${esc(t)}</span>`)
          .join('')
      : '<span class="hm-dp-muted-chip">Belum ada trofi kejuaraan</span>';

    const timelineRows = [...allTime.seasons]
      .sort((a, b) => b.season - a.season)
      .map((s) => {
        const posCls = s.position === 1 ? 'p1' : s.position === 2 ? 'p2' : s.position === 3 ? 'p3' : '';
        return `<tr>
          <td><b>${s.season}</b></td>
          <td><span class="hm-dp-series-pill ${s.series.toLowerCase()}">${s.series.replace('_', ' ')}</span></td>
          <td>${esc(s.team)}</td>
          <td><span class="hm-dp-pos-pill ${posCls}">P${s.position}${s.champion ? ' 🏆' : ''}</span></td>
          <td>${s.wins}</td>
          <td>${s.podiums}</td>
          <td>${s.poles}</td>
          <td><b>${s.points}</b></td>
        </tr>`;
      })
      .join('');

    return `<div class="hm-help-backdrop" id="hm-drvprofile-backdrop">
      <div class="hm-help-modal hm-dp-modal">
        <div class="hm-dp-hero" style="border-left:4px solid ${accent}">
          <div class="hm-dp-hero-left">
            ${makeDriverPortraitSvg(accent, '#0f172a', db.number)}
            <div>
              <div class="hm-dp-badges">
                <span class="hm-dp-num" style="color:${accent}">#${db.number}</span>
                <span class="hm-dp-pill">${esc(db.nationality)}</span>
                <span class="hm-dp-pill">${esc(activeTeam || db.tier.replace('_', ' '))}</span>
                <span class="hm-dp-pill">${prog.age} thn</span>
                ${allTime.wdcTitles > 0 ? `<span class="hm-dp-wdc-pill">🏆 ${allTime.wdcTitles}× WDC</span>` : ''}
              </div>
              <strong class="hm-dp-name">${esc(driverDisplayName(db))}</strong>
              <div class="hm-dp-sub">${esc(db.currentSeries)}${db.academy ? ` · ${esc(db.academy)}` : ''}</div>
              <div class="hm-dp-chips">
                <span class="hm-dp-chip" title="Driving Style">🏎 ${db.drivingStyle.replace(/_/g, ' ')}</span>
                <span class="hm-dp-chip" title="Temperament">🎭 ${db.character.temperament}</span>
                <span class="hm-dp-chip" title="Gaji & Kontrak">💰 $${db.salaryM}M · '${String(db.contractEndYear).slice(2)}</span>
                <span class="hm-dp-chip" title="Driver Fame / Marketability">🌟 ${fame}</span>
              </div>
            </div>
          </div>
          <div class="hm-dp-hero-right">
            ${renderOvrRingSvg(scouted ? prog.ovr : null, accent)}
            <div class="hm-dp-gauges">
              <div class="hm-dp-mini-g"><span>POT</span><b>${scouted ? db.potential : '?'}</b></div>
              <div class="hm-dp-mini-g"><span>SL</span><b class="${prog.superLicencePts >= 40 ? 'ok' : ''}">${prog.superLicencePts}/40</b></div>
              <div class="hm-dp-mini-bar" title="Super Licence ${prog.superLicencePts}/40"><i style="width:${slPct}%;background:${prog.superLicencePts >= 40 ? '#22c55e' : '#f59e0b'}"></i></div>
              <div class="hm-dp-mini-g"><span>MORALE</span><b>${morale}%</b></div>
              <div class="hm-dp-mini-bar" title="Morale ${morale}%"><i style="width:${morale}%;background:${morale >= 65 ? '#38bdf8' : morale >= 45 ? '#f59e0b' : '#ef4444'}"></i></div>
            </div>
            <button class="hm-guide-close" id="hm-close-drvprofile" type="button" aria-label="Tutup profil">✕</button>
          </div>
        </div>

        <div class="hm-dp-grid">
          <div class="hm-dp-panel">
            <div class="hm-dp-sec-title">ATRIBUT &amp; SKILL</div>
            ${
              scouted
                ? `<div class="hm-dp-attr-wrap">
                    ${renderProfileRadarSvg(axes, accent)}
                    <div class="hm-dp-bars">
                      ${axes
                        .map(
                          (ax) => `<div class="hm-dp-bar-row">
                            <span>${ax.full}</span>
                            <div class="hm-dp-bar-track"><i style="width:${ax.value}%;background:${attrColor(ax.value)}"></i></div>
                            <b>${ax.value}</b>
                          </div>`,
                        )
                        .join('')}
                    </div>
                  </div>`
                : `<div class="hm-dp-fog-box">
                    <div class="hm-dp-fog-ovr">OVR ${esc(info.ovrText)} · POT ${esc(info.potentialText)}</div>
                    <button class="hm-upg-btn" data-scout-driver="${esc(db.id)}" type="button" ${canScout ? '' : 'disabled'}>${activeScout ? `🔍 SCOUTING (${activeScout.daysRemaining}d)` : '🔍 SEND SCOUT'}</button>
                  </div>`
            }
          </div>

          <div class="hm-dp-panel">
            <div class="hm-dp-stat-head">
              <span class="hm-dp-sec-title">STATISTIK</span>
              <div class="hm-dp-seg">
                <button type="button" class="${!showingSeason ? 'active' : ''}" data-dp-stat="ALL_TIME">ALL-TIME</button>
                <button type="button" class="${showingSeason ? 'active' : ''}" data-dp-stat="SEASON">${state.seasonYear}</button>
              </div>
            </div>
            <div class="hm-dp-kpis">
              <div class="hm-dp-kpi"><span>🏁</span><b>${kpi.starts}</b><small>STARTS</small></div>
              <div class="hm-dp-kpi gold"><span>🏆</span><b>${kpi.wins}</b><small>WINS</small></div>
              <div class="hm-dp-kpi"><span>🥈</span><b>${kpi.podiums}</b><small>PODIUMS</small></div>
              <div class="hm-dp-kpi"><span>⚡</span><b>${kpi.poles}</b><small>POLES</small></div>
              <div class="hm-dp-kpi purple"><span>⏱</span><b>${kpi.fl}</b><small>FAST LAP</small></div>
              <div class="hm-dp-kpi cyan"><span>📊</span><b>${kpi.pts}</b><small>POINTS</small></div>
            </div>
            <div class="hm-dp-extra-row">
              <span>BEST <b>${kpi.best}</b></span>
              <span>DNF <b>${kpi.dnfs}</b></span>
            </div>
            ${h2hBlock}
            ${formChips ? `<div class="hm-dp-sec-title" style="margin-top:8px">FORM ${state.seasonYear}</div><div class="hm-dp-form">${formChips}</div>` : ''}
          </div>
        </div>

        <div class="hm-dp-panel hm-dp-history">
          <div class="hm-dp-sec-title">TROFI &amp; SEJARAH PRESTASI</div>
          <div class="hm-dp-trophies">${trophyChips}</div>
          ${
            timelineRows
              ? `<div class="hm-dp-tbl-wrap">
                  <table class="hm-dp-tbl">
                    <thead><tr><th>Tahun</th><th>Seri</th><th>Tim</th><th>Pos</th><th>W</th><th>Pod</th><th>Pole</th><th>Pts</th></tr></thead>
                    <tbody>${timelineRows}</tbody>
                  </table>
                </div>`
              : ''
          }
        </div>
      </div>
    </div>`;
  }

  const seriesLabels = { F1: 'F1', F2: 'FIA F2', F3: 'FIA F3', F4: 'F4', F1_ACADEMY: 'F1 Academy' };
  const regions = ['ALL', 'Italian F4', 'British F4', 'Spanish F4', 'UAE F4'] as const;
  let standingsSeries: keyof typeof seriesLabels = 'F1';
  let standingsRegion: typeof regions[number] = 'ALL';

  // Projection only. The season awards remain in feederSeries.ts.
  const projectedSL = {
    F2: [40,40,40,30,20,10,8,6,4,3], F3: [30,25,20,15,12,9,7,5,3,2],
    F4: [12,10,7,5,3,2,1], F1_ACADEMY: [10,7,5,3,1],
  };

  function renderFeederTable(series: FeederSeries): string {
    const rows = getFeederStandings(state.feederBook, series);
    const calendar = FEEDER_CALENDAR[series];
    const completed = state.feederBook.rounds[series]?.length ?? 0;
    const tier = series === 'F2' || series === 'F3' || series === 'F1_ACADEMY' ? series : 'F4';
    const title = tier === 'F4' ? series : seriesLabels[tier];
    const leader = Math.max(1, rows[0]?.points ?? 0);
    const trophy = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v6a6 6 0 0 1-12 0ZM6 5H2q0 7 5 7m11-7h4q0 7-5 7m-5 3v5m-5 1h10"/></svg>';
    const pole = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2 4 14h7l-1 8 10-13h-7Z"/></svg>';
    return `<section class="hm-card hm-feeder">
      <header><strong>${title} · ${state.seasonYear}</strong><span>Ronde ${completed}/${calendar.length}</span></header>
      ${rows.length ? rows.map((row, i) => {
        const db = getDriverDbById(row.driverId);
        const mine = state.academyDriverIds.includes(row.driverId);
        const academy = mine ? '★ Akademi saya' : db?.academy;
        const sl = projectedSL[tier][i] ?? 0;
        return `<div class="hm-feeder-row${mine ? ' mine' : ''}">
          <b class="hm-feeder-rank">${i + 1}</b>
          <div class="hm-feeder-driver">
            ${renderDriverLink(row.driverId, esc(db ? driverDisplayName(db) : row.driverId))}
            <div class="hm-feeder-tags"><span>${esc(row.team)}</span>${academy ? `<span class="academy">${esc(academy)}</span>` : ''}</div>
          </div>
          <div class="hm-feeder-stats">
            <span title="Kemenangan" aria-label="${row.wins} kemenangan">${trophy}${row.wins}</span>
            <span title="Pole position" aria-label="${row.poles} pole">${pole}${row.poles}</span>
          </div>
          <div class="hm-feeder-score"><strong>${row.points} <small>PTS</small></strong>
            <span class="${sl ? 'earned' : ''}" title="Proyeksi Super Licence">+${sl} SL</span></div>
          <div class="hm-feeder-bar"><i style="width:${100 * row.points / leader}%"></i></div>
        </div>`;
      }).join('') : `<div class="hm-feeder-empty">Debut musim · GP R${calendar[0]}</div>`}
    </section>`;
  }

  function renderStandingsTab(): string {
    const nav = `<div class="hm-series-nav" role="group" aria-label="Seri balap">${Object.entries(seriesLabels)
      .map(([key, label]) => `<button type="button" data-st-series="${key}" aria-pressed="${standingsSeries === key}">${label}</button>`).join('')}</div>`;
    if (standingsSeries === 'F4') {
      const filters = regions.map(region => `<button type="button" data-st-region="${region}" aria-pressed="${standingsRegion === region}">${region.replace(' F4', '')}</button>`).join('');
      return nav + `<div class="hm-series-nav regions" role="group" aria-label="Wilayah F4">${filters}</div>`
        + regions.map(r => r !== 'ALL' && (standingsRegion === 'ALL' || standingsRegion === r) ? renderFeederTable(r) : '').join('');
    }
    if (standingsSeries !== 'F1') return nav + renderFeederTable(standingsSeries);
    const compactStandings = mobileHub.matches && !previewMobile;
    const teamStandings = sortedTeamStandings();
    const drvStandings = sortedDriverStandings();
    const book = ensureBook();
    const { wins, poles, podiums } = state.allTimeRecords;

    const topTeamPts = Math.max(1, teamStandings[0]?.pts ?? 0);
    const topDrvPts = Math.max(1, drvStandings[0]?.pts ?? 0);

    // Season Awards leaders (Pirelli Pole, DHL Fastest Lap, DHL Fastest Pit Stop)
    const poleLeader = [...drvStandings].sort((a, b) => b.poles - a.poles || b.pts - a.pts)[0];
    const flLeader = [...drvStandings].sort((a, b) => b.fastestLaps - a.fastestLaps || b.pts - a.pts)[0];
    const pitLeader = [...teamStandings].sort((a, b) => b.pitStopPoints - a.pitStopPoints || b.fastestPitStops - a.fastestPitStops)[0];

    // Completed rounds this season for the F1.com-style Results Matrix
    const completedRounds = Array.from(
      new Set(
        Object.values(book.drivers).flatMap((d) => d.rounds.filter((r) => r.finishPos > 0 || r.sprintPos).map((r) => r.round)),
      ),
    ).sort((a, b) => a - b);

    const matrixHtml = completedRounds.length
      ? `<div class="hm-card hm-sub-card hm-st-matrix-card">
          <div class="hm-events-head">Matriks Hasil ${state.seasonYear} · ${completedRounds.length} Ronde</div>
          <div class="hm-st-matrix-wrap">
            <table class="hm-st-matrix">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Driver</th>
                  ${completedRounds.map((rn) => `<th title="${esc(getRound(rn).gp)}">R${rn}</th>`).join('')}
                  <th>PTS</th>
                </tr>
              </thead>
              <tbody>
                ${drvStandings
                  .map((d, idx) => {
                    const roundMap = new Map(d.rounds.map((r) => [r.round, r]));
                    const cells = completedRounds
                      .map((rn) => {
                        const r = roundMap.get(rn);
                        if (!r || (r.finishPos === 0 && !r.sprintPos)) return `<td class="mx-empty">·</td>`;
                        if (r.finishPos === 0 && r.sprintPos) {
                          return `<td class="mx-pts" title="Sprint P${r.sprintPos} (+${r.sprintPoints ?? 0})">S${r.sprintPos}</td>`;
                        }
                        const cls = r.dsq || !r.classified
                          ? 'mx-dnf'
                          : r.finishPos === 1
                            ? 'mx-p1'
                            : r.finishPos === 2
                              ? 'mx-p2'
                              : r.finishPos === 3
                                ? 'mx-p3'
                                : r.finishPos <= 10
                                  ? 'mx-pts'
                                  : 'mx-out';
                        const label = r.dsq ? 'DSQ' : !r.classified ? 'DNF' : String(r.finishPos);
                        return `<td class="${cls}" title="R${rn} · Grid P${r.gridPos} → ${label} · +${r.points} pts${r.sprintPoints ? ` (+${r.sprintPoints} Sprint)` : ''}">${label}${r.fastestLap ? '<i class="mx-fl"></i>' : ''}</td>`;
                      })
                      .join('');
                    return `<tr class="${d.isPlayer ? 'mine' : ''}">
                      <td class="mx-pos">${idx + 1}</td>
                      <td class="mx-drv"><i class="bar" style="background:${d.teamColor}"></i>${renderDriverLink(d.dbId, esc(d.code))}</td>
                      ${cells}
                      <td class="mx-tot"><b>${d.pts}</b></td>
                    </tr>`;
                  })
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>`
      : '';

    return nav + `<div class="hm-st-awards">
      <div class="hm-card hm-st-award-card">
        <span class="hm-st-award-ico">⚡</span>
        <div>
          <small>PIRELLI POLE</small>
          <strong>${poleLeader && poleLeader.poles > 0 ? renderDriverLink(poleLeader.dbId, `${esc(poleLeader.code)} · ${poleLeader.poles}`) : '—'}</strong>
        </div>
      </div>
      <div class="hm-card hm-st-award-card">
        <span class="hm-st-award-ico">⏱</span>
        <div>
          <small>DHL FASTEST LAP</small>
          <strong>${flLeader && flLeader.fastestLaps > 0 ? renderDriverLink(flLeader.dbId, `${esc(flLeader.code)} · ${flLeader.fastestLaps}`) : '—'}</strong>
        </div>
      </div>
      <div class="hm-card hm-st-award-card">
        <span class="hm-st-award-ico">🔧</span>
        <div>
          <small>DHL PIT STOP</small>
          <strong>${pitLeader && pitLeader.fastestPitStops > 0 ? `${esc(pitLeader.short)} · ${pitLeader.pitStopPoints} PTS` : '—'}</strong>
        </div>
      </div>
      <div class="hm-card hm-st-award-card">
        <span class="hm-st-award-ico">🏆</span>
        <div>
          <small>CAREER TROPHIES</small>
          <strong>${wins}W · ${podiums}P · ${poles}⚡</strong>
        </div>
      </div>
    </div>
    <div class="hm-card hm-sub-card">
      <div class="hm-events-head">Trophy Room · ${wins} Wins · ${poles} Poles · ${podiums} Podiums</div>
      ${[...state.seasonHistory].reverse().map(h => `<div class="hm-row-card"><div>
        <strong>${h.season} · WDC ${esc(h.wdc)} · WCC ${esc(h.wcc)}</strong>
        <small>${h.feeder.map(f => esc(`${f.series} · ${f.name} (${f.points} pts)`)).join(' / ')}</small>
      </div></div>`).join('') || '<div class="hm-ot-note">Juara musim dicatat setelah ronde 24.</div>'}
      <details><summary>Hall of Fame · ${state.hallOfFameRetirees.length}</summary>
        ${[...state.hallOfFameRetirees].reverse().map(d => `<div class="hm-ot-note">${d.season} · ${esc(d.name)} · OVR ${d.ovr}</div>`).join('')}
      </details>
    </div><div class="hm-grid-2">
      <div class="hm-card hm-sub-card">
        <div class="hm-events-head">Constructors Championship (${state.seasonYear})</div>${compactStandings?`<div class="standings-header"><span>Pos.</span><span>Tim</span><span>Poin</span></div>`:""}
        <div class="hm-st-list">
          ${teamStandings
            .map((t, i) => {
              const gap = i === 0 ? 'LDR' : t.pts === teamStandings[0].pts ? '=' : `-${teamStandings[0].pts - t.pts}`;
              const barPct = teamStandings[0].pts > 0 ? Math.round((t.pts / topTeamPts) * 100) : 0;
              return `<div class="hm-st-row hm-st-rich ${t.short === state.playerTeamId ? 'mine' : ''}">
                <span class="pos">${i + 1}</span>
                <i class="bar" style="background:${t.color}"></i>
                <div class="hm-st-main">
                  <div class="hm-st-top">
                    <span class="name">${esc(t.name)}</span>
                    <span class="hm-st-pills">${t.wins ? `<b>🏆${t.wins}</b>` : ''}${t.podiums ? `<span>🥈${t.podiums}</span>` : ''}${t.poles ? `<span>⚡${t.poles}</span>` : ''}</span>
                  </div>
                  <div class="hm-st-prog"><i style="width:${barPct}%;background:${t.color}"></i></div>
                </div>
                <span class="hm-st-gap">${gap}</span>
                <strong class="pts">${t.pts}</strong>
              </div>`;
            })
            .join('')}
        </div>
      </div>
      <div class="hm-card hm-sub-card">
        <div class="hm-events-head">Drivers Championship (${state.seasonYear})</div>${compactStandings?`<div class="standings-header"><span>Pos.</span><span>Pembalap</span><span>Poin</span></div>`:""}
        <div class="hm-st-list">
          ${drvStandings
            .map((d, i) => {
              const gap = i === 0 ? 'LDR' : d.pts === drvStandings[0].pts ? '=' : `-${drvStandings[0].pts - d.pts}`;
              const barPct = drvStandings[0].pts > 0 ? Math.round((d.pts / topDrvPts) * 100) : 0;
              return `<div class="hm-st-row hm-st-rich ${d.isPlayer ? 'mine' : ''}">
                <span class="pos">${i + 1}</span>
                <i class="bar" style="background:${d.teamColor}"></i>
                <div class="hm-st-main">
                  <div class="hm-st-top">
                    <span class="name">${renderDriverLink(d.dbId, `${esc(drvFullName(d))} <small>(${esc(d.teamShort)})</small>`)}</span>
                    <span class="hm-st-pills">${d.wins ? `<b>🏆${d.wins}</b>` : ''}${d.podiums ? `<span>🥈${d.podiums}</span>` : ''}${d.poles ? `<span>⚡${d.poles}</span>` : ''}${d.fastestLaps ? `<span class="fl">⏱${d.fastestLaps}</span>` : ''}</span>
                  </div>
                  <div class="hm-st-prog"><i style="width:${barPct}%;background:${d.teamColor}"></i></div>
                </div>
                <span class="hm-st-gap">${gap}</span>
                <strong class="pts">${d.pts}</strong>
              </div>`;
            })
            .join('')}
        </div>
      </div>
    </div>${matrixHtml}`;
  }
  // Only leaving the live HUD creates a return destination. A prepared FP1
  // or the next session queued by the results screen is not a live session.
  let sessionInHub = false;
  const raceButton = document.querySelector<HTMLButtonElement>('#hub-dock [data-hubtab="race"]')!;
  function updateSessionButton() {
    const label = raceButton.querySelector('small')!;
    const status = sessionInHub ? opts.getSessionStatus() : '';
    if (raceButton.dataset.status === status) return;
    raceButton.dataset.status = status;
    raceButton.disabled = !sessionInHub;
    raceButton.title = sessionInHub ? 'Kembali ke sesi ' + status : 'Belum ada sesi aktif';
    label.textContent = 'Race';
    if (status) {
      const live = document.createElement('b');
      live.textContent = status;
      label.append(live);
    }
  }

  function handleContinue() {
    if (sessionInHub) return opts.onReturnToSession();
    const days = getDaysUntilRace(state);
    if (days <= 0 || state.raceCompletedThisRound) {
      if (state.raceCompletedThisRound) {
        const leader = sortedDriverStandings()[0];
        const seasonEnding = state.currentRound >= CALENDAR_ROUND_COUNT ? state.seasonYear : null;
        advanceCareerRound(state, {
          wdc: leader ? drvFullName(leader) : '—',
          wcc: () => sortedTeamStandings()[0]?.name ?? '—',
        }, driverDisplayName);
        fastSimReport = '';
        const r = getRound(state.currentRound);
        lastContinueReason = `ROUND ${state.currentRound}`;
        lastContinueLog = [`Next round: R${r.round} · ${r.gp} (${r.circuit})`];
        // TASK-20: tawaran promosi tim besar di akhir musim bila overachieve bersama tim kecil.
        if (seasonEnding != null) {
          const rollover = processSeasonRolloverBoardOffers(state, seasonEnding);
          if (rollover.notice) {
            otNotice = rollover.notice;
            lastContinueLog.push(rollover.notice);
          }
        }
        opts.onRoundChanged?.(state.currentRound);
        save();
        render();
      } else {
        opts.onStartOrResumeRace();
      }
      return;
    }
    const res = continueDays(state, 14);
    lastContinueReason = res.stoppedReason;
    lastContinueLog = res.stoppedReason === 'preSeasonTesting' ? res.events.slice(-6) : res.events.slice(0, 6);
    save();
    render();
    if (res.stoppedReason === 'raceWeekend' && !state.raceCompletedThisRound) {
      opts.onStartOrResumeRace();
    }
  }

  function render() {
    syncLoanSeats();
    syncDevelopment(state);
    const hubEl = document.getElementById('game-hub');
    const stageEl = document.getElementById('race-stage');
    if (!hubEl || !stageEl) return;

    hubEl.classList.toggle('hidden', !visible);
    stageEl.classList.toggle('hub-hidden', visible);
    updateSessionButton();
    document.getElementById('live-fp-garage')?.remove();
    if (!visible && getPracticeCar(0)?.practice) {
      syncPracticeProfiles();
      const garage = document.createElement('button');
      garage.id = 'live-fp-garage';
      garage.type = 'button';
      garage.textContent = 'FP GARAGE';
      garage.style.cssText = 'position:absolute;top:46%;right:8px;z-index:30;border:1px solid #57cbbb;border-radius:6px;padding:7px;background:#101722;color:white;cursor:pointer';
      garage.onclick = openPracticeGarage;
      stageEl.append(garage);
    }
    if (!visible) return;

    // TASK-08: hook perawatan karir yang idempoten — briefing H-2/H-1 sekali per ronde,
    // Correlation Fix yang jatuh tempo, dan reveal Correlation Mismatch begitu race weekend
    // dimulai (hari FP1, `getDaysUntilRace() <= 0` & balapan ronde ini belum selesai).
    // Ketiganya hanya memutasi state sekali per kejadian; disimpan langsung tanpa sync main.
    let careerMutated = false;
    if (applyDueCorrelationFixes(state).length > 0) careerMutated = true;
    if (ensurePreWeekendBriefing(state)) careerMutated = true;
    if (!state.raceCompletedThisRound && getDaysUntilRace(state) <= 0) {
      if (revealCorrelationAtFp1(state).length > 0) careerMutated = true;
    }
    // TASK-09: rollover musim Legal Loophole (dilarang musim depan), rumor FIA Heat >= 65%,
    // watch staf (whistleblower) & watch lonjakan pace tim AI (protes) — idempoten, simpan hanya bila berubah.
    if (ensureGreyAreaState(state)) careerMutated = true;
    // TASK-20: merge-safe state tekanan Board & target finis pre-race (save lama → default aman).
    if (ensurePressureState(state)) careerMutated = true;
    if (careerMutated) saveCareerState(state);
    syncPracticeProfiles();

    const meta = TAB_META[activeTab];
    document.getElementById('hub-page-title')!.textContent = meta.title;
    document.getElementById('hub-page-sub')!.textContent = meta.sub;

    const unreadCount = state.inbox.filter((m) => m.unread).length;
    const badgeEl = document.getElementById('hub-inbox-badge');
    if (badgeEl) {
      badgeEl.textContent = String(unreadCount);
      badgeEl.classList.toggle('hidden', unreadCount === 0);
    }

    document.querySelectorAll<HTMLButtonElement>('#hub-dock .hub-nav-btn[data-hubtab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.hubtab === activeTab);
    });

    const round = getRound(state.currentRound);
    const daysUntilRace = getDaysUntilRace(state);
    const contSub = document.getElementById('hub-continue-sub')!;
    const contLabel = document.getElementById('hub-continue-label')!;
    const wkSum = opts.getWeekendSummary();
    if (sessionInHub) {
      contLabel.textContent = 'Kembali';
      contSub.textContent = wkSum.sessionTitle;
    } else if (daysUntilRace <= 0 || state.raceCompletedThisRound) {
      contLabel.textContent = state.raceCompletedThisRound ? 'Next Round' : `Go To ${wkSum.sessionId}`;
      const nextRoundNum = Math.min(CALENDAR_ROUND_COUNT, state.currentRound + 1);
      contSub.textContent = state.raceCompletedThisRound
        ? `R${nextRoundNum} · ${getRound(nextRoundNum).gp}`
        : `${wkSum.sessionTitle} · ${round.circuit}`;
    } else {
      contLabel.textContent = 'Continue';
      contSub.textContent = `To ${wkSum.sessionId} Weekend, ${daysUntilRace} day${daysUntilRace === 1 ? '' : 's'}`;
    }

    document.getElementById('hub-stat-race')!.textContent =
      daysUntilRace > 0
        ? `🏁 ${round.gp} · R${round.round}/${CALENDAR_ROUND_COUNT} in ${daysUntilRace} days`
        : `🏁 ${round.gp} · ${state.raceCompletedThisRound ? 'COMPLETED' : 'RACE DAY'}`;
    document.getElementById('hub-stat-money')!.textContent = `$${Math.round(state.balanceUsd).toLocaleString('en-US')}`;
    document.getElementById('hub-stat-date')!.textContent = `📅 ${fmtDate(state.currentDateIso)} · RACE ${getRaceStartTime(round)}`;

    const contentEl = document.getElementById('hub-content')!;
    const wizardScroll = contentEl.querySelector('#hm-newcareer-backdrop .hm-help-modal')?.scrollTop ?? 0;
    if (activeTab === 'home') contentEl.innerHTML = renderHome();
    else if (activeTab === 'inbox') contentEl.innerHTML = renderInbox();
    else if (activeTab === 'calendar') contentEl.innerHTML = renderCalendarOrCircuits(true);
    else if (activeTab === 'circuits') contentEl.innerHTML = renderCalendarOrCircuits(false);
    else if (activeTab === 'cars') contentEl.innerHTML = renderCarsTab();
    else if (activeTab === 'drivers') contentEl.innerHTML = renderDriversTab();
    else if (activeTab === 'staff') contentEl.innerHTML = renderStaffTab();
    else if (activeTab === 'facilities') contentEl.innerHTML = renderFacilitiesTab();
    else if (activeTab === 'board') contentEl.innerHTML = renderBoardTab();
    else if (activeTab === 'finances') contentEl.innerHTML = renderFinancesTab();
    else if (activeTab === 'standings') contentEl.innerHTML = renderStandingsTab();

    if (showGuideTips) {
      contentEl.insertAdjacentHTML(
        contentEl.querySelector('.live-home') ? 'beforeend' : 'afterbegin',
        `<div class="hm-guide-strip">
          <span class="hm-guide-ico">💡</span>
          <p class="hm-guide-txt">${meta.tip}</p>
          <button class="hm-guide-help" id="hm-open-help-inline" type="button">Panduan</button>
          <button class="hm-guide-close" id="hm-hide-tips" type="button" title="Sembunyikan tips">✕</button>
        </div>`,
      );
    }
    if (helpModalOpen) {
      contentEl.insertAdjacentHTML(
        'beforeend',
        `<div class="hm-help-backdrop" id="hm-help-backdrop">
          <div class="hm-help-modal">
            <div class="hm-help-head">
              <div>
                <strong>PANDUAN CEPAT · F1 MANAGER 2026</strong>
                <span>Ringkas & mudah dipelajari untuk sesi main panjang</span>
              </div>
              <button class="hm-guide-close" id="hm-close-help" type="button">✕</button>
            </div>
            <div class="hm-help-grid">
              <div class="hm-help-step">
                <b>1. Jalankan Kalender Harian</b>
                <p>Tekan <b>Continue</b> untuk memajukan tanggal karir. Smart Stop berhenti otomatis saat R&amp;D/manufaktur selesai, scout selesai, PR obligation jatuh tempo, ATR period baru, atau FIA Summer Shutdown.</p>
              </div>
              <div class="hm-help-step">
                <b>2. Siapkan Mobil &amp; Kru di HQ</b>
                <p>Buka tab <b>Cars</b> untuk mengelola ATR WT/CFD, desain part, gudang spare part, dan Power Unit Pool. Upgrade <b>Facilities</b> untuk mempercepat semuanya.</p>
              </div>
              <div class="hm-help-step">
                <b>3. Kelola Pembalap &amp; Staf</b>
                <p>Tab <b>Drivers</b> untuk kursi utama, Reserve, Junior Academy, dan scouting F4–F1. Tab <b>Staff</b> untuk Car Design Engineers &amp; Race Engineers.</p>
              </div>
              <div class="hm-help-step">
                <b>4. Balapan 3D &amp; Cost Cap</b>
                <p>Saat Race Weekend tiba, masuk ke sesi FP1–RACE. Jaga pengeluaran di bawah Cost Cap FIA $${ACTIVE_REGULATIONS.specs.costCapUsdM}M dan perhatikan target sponsor.</p>
              </div>
            </div>
            <div class="hm-help-foot">
              <button class="hm-mini-go" id="hm-help-ok" type="button">Mengerti, Lanjut Kelola Tim →</button>
            </div>
          </div>
        </div>`,
      );
    }
    if (newCareerModalOpen) {
      contentEl.insertAdjacentHTML('beforeend', renderNewCareerWizard());
      contentEl.querySelector('#hm-newcareer-backdrop .hm-help-modal')!.scrollTop = wizardScroll;
    }
    if (selectedDriverProfileId) {
      contentEl.insertAdjacentHTML('beforeend', renderDriverProfileModal());
    }
    attachDynamicListeners(contentEl);
    if (!previewMobile && mobileHub.matches && activeTab === 'cars' && carsSub === 'DEV') {
      development(contentEl);
    }
  }
  let standingsPage=0;
  function attachDynamicListeners(contentEl: HTMLElement) {
    contentEl.querySelectorAll<HTMLButtonElement>('[data-staff-profile]').forEach(btn => {
      btn.onclick = e => { e.stopPropagation(); renderStaffProfileModal(btn.dataset.staffProfile!); };
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-staff-bid]').forEach(btn => {
      btn.onclick = () => {
        otNotice = resolveStaffBid(state, btn.dataset.staffBid!, btn.dataset.counter === '1');
        if (state.pendingPoachOffers.some(o => o.mailId === btn.dataset.staffBid)) {
          btn.textContent = otNotice;
          return;
        }
        save();
        render();
      };
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-st-series], [data-st-region]').forEach(btn => {
      btn.onclick = () => {
        const series = btn.dataset.stSeries;
        const region = regions.find(r => r === btn.dataset.stRegion);
        if (series && series in seriesLabels) standingsSeries = series as keyof typeof seriesLabels;
        if (region) standingsRegion = region;
        render();
        const key = region ? 'data-st-region' : 'data-st-series';
        contentEl.querySelector<HTMLButtonElement>(`[${key}][aria-pressed="true"]`)?.focus({ preventScroll: true });
      };
    });
    const standings=contentEl.querySelector('.standings-header');
    if(standings){
      const group=standings.closest('.hm-grid-2')!;
      const trophy=group.previousElementSibling as HTMLElement;
      const pages=[...Array.from(group.children) as HTMLElement[],trophy];
      group.classList.add('standings-pages');
      trophy.classList.add('standings-trophy');
      const tabs=document.createElement('div');tabs.className='standings-tabs';
      const show=()=>{pages.forEach((page,i)=>page.hidden=i!==standingsPage);Array.from(tabs.children).forEach((button,i)=>button.setAttribute('aria-pressed',String(i===standingsPage)));};
      ['Konstruktor','Pembalap','Trofi'].forEach((label,index)=>{
        const button=document.createElement('button');button.type='button';button.textContent=label;button.onclick=()=>{standingsPage=index;show();};tabs.append(button);
      });
      trophy.before(tabs);show();
    }
    const facilityPicker=contentEl.querySelector('.facility-picker');
    if(facilityPicker){
      const select=facilityPicker.querySelector('select')!;
      const refresh=()=>{
        facilitySelection=select.value;
        contentEl.querySelectorAll<HTMLElement>('.hm-row-card:has([data-fac-up])').forEach(row=>row.hidden=!!facilitySelection&&row.querySelector<HTMLElement>('[data-fac-up]')?.dataset.facUp!==facilitySelection);
      };
      select.onchange=refresh;
      facilityPicker.querySelector('button')!.onclick=()=>{select.value='';refresh();};
      refresh();
    }
    contentEl.querySelectorAll<HTMLButtonElement>('[data-powertrain-page]').forEach(btn => {
      btn.onclick = () => {
        powertrainPage = Number(btn.dataset.powertrainPage);
        contentEl.querySelectorAll<HTMLElement>('.powertrain-pages > section').forEach((section,index)=>section.hidden=index!==powertrainPage);
        contentEl.querySelectorAll('[data-powertrain-page]').forEach(button=>button.setAttribute('aria-pressed',String(button===btn)));
      };
    });
    const stock=contentEl.querySelector<HTMLSelectElement>('.stock-choice');
    if(stock){
      const showStock=()=>{
        stockChoice=stock.value;
        stock.parentElement!.querySelectorAll<HTMLElement>('.hm-row-card').forEach(row=>{
          row.hidden=row.querySelector<HTMLElement>('[data-mfg]')?.dataset.mfg!==stockChoice;
          if(row.hidden)return;
          const bp=state.partBlueprints.find(b=>b.id===stockChoice);
          if(bp&&!row.querySelector('svg'))row.prepend(diagram(bp.partType));
          const labels=['Normal · 14 hari','Rush · 7 hari','Instan · 3×'];
          row.querySelectorAll('[data-mfg]').forEach((b,i)=>b.textContent=labels[i]);
        });
      };
      stock.onchange=showStock;
      showStock();
    }
    const picker=contentEl.querySelector('.round-picker');
    if(picker){
      const dates=contentEl.querySelector('.hm-ot-keydates');
      if(dates) contentEl.append(dates);
      picker.querySelectorAll<HTMLButtonElement>('button').forEach(btn=>{
        btn.onclick=()=>{
          const round=Number(btn.dataset.roundPick);
          contentEl.querySelectorAll('.hm-cal-row').forEach((row,i)=>row.classList.toggle('round-away',i+1!==round));
          picker.querySelectorAll('[aria-pressed]').forEach(b=>b.setAttribute('aria-pressed',String(b.getAttribute('data-round-pick')===String(round))));
          if(!btn.hasAttribute('aria-pressed')) picker.querySelector('[aria-pressed=true]')?.scrollIntoView({inline:'center',block:'nearest'});
        };
      });
    }
    // ===== TASK-24: ⚡ Simulate (headless fisika) — 1 listener delegasi per tombol + Session Report =====
    contentEl.querySelectorAll<HTMLButtonElement>('[data-fastsim]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.fastsim as FastSimMode | undefined;
        if (!mode || !opts.onFastSimulate || state.raceCompletedThisRound) return;
        fastSimReport = opts.onFastSimulate(mode);
        otNotice = '';
        save();
        render();
      });
    });
    // ===== TASK-24: Pre-Season Testing (toggle ON/OFF, program harian, RUN TEST DAY, toggle wizard) =====
    contentEl.querySelectorAll<HTMLButtonElement>('[data-pst-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cur = loadPreSeasonTestingState(state.seasonYear).enabled;
        const next = setPreSeasonTestingEnabled(state.seasonYear, !cur);
        otNotice = next.lastNote;
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-pst-program]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.pstProgram as PreSeasonProgram | undefined;
        if (!id) return;
        preSeasonProgram = id;
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-pst-run]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn.dataset.pstRun as PreSeasonProgram | undefined) ?? preSeasonProgram;
        if (!opts.onPreSeasonTestDay) return;
        otNotice = opts.onPreSeasonTestDay(id);
        save();
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-pst-wizard]').forEach((btn) => {
      btn.addEventListener('click', () => {
        wizardTesting = btn.dataset.pstWizard === 'ON';
        render();
      });
    });
    document.getElementById('hm-hide-tips')?.addEventListener('click', () => {
      showGuideTips = false;
      render();
    });
    document.getElementById('hm-open-help-inline')?.addEventListener('click', () => {
      helpModalOpen = true;
      render();
    });
    document.getElementById('hm-close-help')?.addEventListener('click', () => {
      helpModalOpen = false;
      render();
    });
    document.getElementById('hm-help-ok')?.addEventListener('click', () => {
      helpModalOpen = false;
      render();
    });
    document.getElementById('hm-help-backdrop')?.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).id === 'hm-help-backdrop') {
        helpModalOpen = false;
        render();
      }
    });
    contentEl.querySelectorAll<HTMLElement>('[data-driver-profile]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.dataset.driverProfile;
        if (!id) return;
        selectedDriverProfileId = id;
        render();
      });
    });
    document.getElementById('hm-close-drvprofile')?.addEventListener('click', () => {
      selectedDriverProfileId = null;
      render();
    });
    document.getElementById('hm-drvprofile-backdrop')?.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).id === 'hm-drvprofile-backdrop') {
        selectedDriverProfileId = null;
        render();
      }
    });
    contentEl.querySelectorAll<HTMLElement>('[data-dp-stat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        driverProfileStatsTab = btn.dataset.dpStat === 'SEASON' ? 'SEASON' : 'ALL_TIME';
        render();
      });
    });

    // ===== TASK-02/TASK-04/TASK-05: New Career Wizard listeners (jalur, draft tim, edit identitas) =====
    document.getElementById('hm-open-newcareer')?.addEventListener('click', () => {
      wizardTesting = loadPreSeasonTestingState(state.seasonYear).enabled;
      newCareerWizardStep = 'mode';
      newCareerError = '';
      discardTeamEditDraft();
      newCareerModalOpen = true;
      render();
    });
    for (const closeId of ['hm-close-newcareer', 'hm-newcareer-cancel']) {
      document.getElementById(closeId)?.addEventListener('click', () => {
        discardTeamEditDraft();
        newCareerModalOpen = false;
        render();
      });
    }
    document.getElementById('hm-newcareer-backdrop')?.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).id === 'hm-newcareer-backdrop') {
        discardTeamEditDraft();
        newCareerModalOpen = false;
        render();
      }
    });
    // TASK-04: dua jalur visual → sub-langkah wizard; draft tidak menyentuh save aktif.
    contentEl.querySelectorAll<HTMLButtonElement>('[data-nc-path]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.ncPath as 'MODE_A' | 'MODE_B' | undefined;
        if (!mode) return;
        newCareerWizardMode = mode;
        newCareerWizardStep = mode;
        discardTeamEditDraft();
        newCareerError = '';
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-nc-back]').forEach((btn) => {
      btn.addEventListener('click', () => {
        newCareerWizardStep = 'mode';
        discardTeamEditDraft();
        newCareerError = '';
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-team-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const short = btn.dataset.teamPick as TeamShort | undefined;
        if (!short) return;
        newCareerTeamDraft = short;
        newCareerProfileDraft = null;
        syncTeamEditDraftFromBase(getTeamById(short));
        newCareerError = '';
        render();
      });
    });
    // TASK-05: opsi pakai langsung atau edit identitas/warna tim existing.
    document.getElementById('hm-nc-use-team')?.addEventListener('click', () => {
      const team = newCareerTeamDraft ? TEAMS_DATABASE.find((t) => t.short === newCareerTeamDraft) : null;
      if (!team) return;
      syncTeamEditDraftFromBase(team);
      newCareerProfileDraft = buildTeamProfileDraft(team, false);
      newCareerWizardStep = 'PROFILE';
      newCareerError = '';
      render();
    });
    document.getElementById('hm-nc-edit-team')?.addEventListener('click', () => {
      const team = newCareerTeamDraft ? TEAMS_DATABASE.find((t) => t.short === newCareerTeamDraft) : null;
      if (!team) return;
      syncTeamEditDraftFromBase(team);
      newCareerWizardStep = 'EDIT_TEAM';
      newCareerError = '';
      render();
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-nc-paint]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hex = btn.dataset.ncPaint;
        if (!hex) return;
        newCareerTeamEditDraft.color = hex.toLowerCase();
        newCareerError = '';
        updateTeamEditPreviewDom();
      });
    });
    contentEl.querySelectorAll<HTMLInputElement>('[data-nc-edit-field]').forEach((input) => {
      input.addEventListener('input', () => {
        const field = input.dataset.ncEditField;
        if (field === 'name') newCareerTeamEditDraft.name = input.value;
        else if (field === 'color') newCareerTeamEditDraft.color = input.value.toLowerCase();
        newCareerError = '';
        updateTeamEditPreviewDom();
      });
    });
    document.getElementById('hm-nc-cancel-edit')?.addEventListener('click', () => {
      discardTeamEditDraft();
      newCareerWizardStep = 'MODE_A';
      newCareerError = '';
      render();
    });
    document.getElementById('hm-nc-save-edit')?.addEventListener('click', () => {
      const team = newCareerTeamDraft ? TEAMS_DATABASE.find((t) => t.short === newCareerTeamDraft) : null;
      if (!team) return;
      const name = newCareerTeamEditDraft.name.trim();
      if (!name) {
        newCareerError = 'Nama tim wajib diisi.';
        render();
        return;
      }
      const base = baseLiveryFor(team);
      const rawColor = newCareerTeamEditDraft.color;
      const color = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor.toLowerCase() : base.primary;
      newCareerTeamEditDraft.name = name;
      newCareerTeamEditDraft.color = color;
      newCareerTeamEditDraft.edited = name !== team.name || color !== base.primary.toLowerCase();
      newCareerProfileDraft = buildTeamProfileDraft(team, newCareerTeamEditDraft.edited);
      newCareerWizardStep = 'PROFILE';
      newCareerError = '';
      render();
    });
    document.getElementById('nc-face')?.addEventListener('click',()=>{
      const d=newCareerProfileDraft!;
      d.avatar=((d.avatar??0)+1)%4;
      document.getElementById('nc-avatar')!.innerHTML=principalAvatar(d.avatar,d.color);
    });
    document.getElementById('nc-person')?.addEventListener('submit',e=>{
      e.preventDefault();
      const d=newCareerProfileDraft!;
      const name=contentEl.querySelector<HTMLInputElement>('#nc-name')!;
      const country=contentEl.querySelector<HTMLInputElement>('#nc-country')!;
      for(const field of [name,country]){
        field.value=field.value.trim();
        if(!field.reportValidity())return;
      }
      d.principalName=name.value;d.country=country.value;d.reviewed=true;
      render();
    });
    document.getElementById('hm-nc-profile-back')?.addEventListener('click', () => {
      if(newCareerProfileDraft?.reviewed){newCareerProfileDraft.reviewed=false;render();return;}
      newCareerWizardStep = newCareerProfileDraft?.source==='MODE_B'?'MODE_B':'MODE_A';
      discardTeamEditDraft();
      newCareerError = '';
      render();
    });
    document.getElementById('hm-start-team-draft')?.addEventListener('click', () => {
      if(!newCareerProfileDraft?.reviewed)return;
      if(newCareerProfileDraft?.source==='MODE_B')return startNewCareerWithCustomTeam();
      if (!newCareerTeamDraft) return;
      startNewCareerWithTeam(newCareerTeamDraft);
    });

    // ===== TASK-03: Mode A/B tabs + form draft + preset + tombol buat Tim ke-12 =====
    contentEl.querySelectorAll<HTMLButtonElement>('[data-nc-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.ncMode as 'MODE_A' | 'MODE_B' | undefined;
        if (!mode || mode === newCareerWizardMode) return;
        newCareerWizardMode = mode;
        newCareerError = '';
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-ct-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.ctPreset as CustomTeamPresetId | undefined;
        if (!id) return;
        newCareerPreset = id;
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-ct-page]').forEach(btn=>btn.onclick=()=>{
      customPage=Number(btn.dataset.ctPage);
      render();
    });
    type CustomDraftField = 'name' | 'short' | 'parodyName' | 'base' | 'primary' | 'secondary' | 'accent';
    contentEl.querySelectorAll<HTMLInputElement>('[data-ct-field]').forEach((input) => {
      input.addEventListener('input', () => {
        const field = input.dataset.ctField as CustomDraftField | undefined;
        if (!field) return;
        newCareerCustomDraft[field] = input.value;
        document.getElementById('ct-preview')!.innerHTML=customPreview();
        newCareerError='';
        document.querySelector('.ct-next .hm-ct-error')!.textContent='';
      });
    });
    document.getElementById('hm-create-custom-team')?.addEventListener('click', () => {
      const d=newCareerCustomDraft;
      const name=d.name.trim(),short=d.short.trim().toUpperCase();
      const error=validateCustomTeamInput({name,short});
      if(error){newCareerError=error;customPage=0;render();return;}
      const preset=CUSTOM_TEAM_PRESETS[newCareerPreset];
      newCareerProfileDraft={
        source:'MODE_B',teamName:name,shortName:name,teamShort:short as TeamShort,
        sourceTeamName:preset.label,base:d.base?.trim()||'Silverstone, UK',rating:preset.carRating,
        powerUnit:'Mercedes M17',color:d.primary,livery:{primary:d.primary,secondary:d.secondary,accent:d.accent},
        edited:false,principalName:getLocalProfileName()
      };
      newCareerWizardStep='PROFILE';
      render();
    });

    // ===== TASK-04: paket teknis wizard (Customer TRC vs Full Works) + transisi di tab Cars =====
    contentEl.querySelectorAll<HTMLButtonElement>('[data-trc-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.trcChoice as 'DEFAULT' | TrcSupplyMode | undefined;
        if (!id) return;
        newCareerTrcChoice = id;
        if (id !== 'CUSTOMER_TRC') newCareerTrcSupplier = null;
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-trc-supplier]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const short = btn.dataset.trcSupplier ?? null;
        newCareerTrcSupplier = newCareerTrcSupplier === short ? null : short;
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-trc-switch]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [modeRaw, supplierShort] = (btn.dataset.trcSwitch ?? '').split(':');
        const mode: TrcSupplyMode = modeRaw === 'CUSTOMER_TRC' ? 'CUSTOMER_TRC' : 'FULL_WORKS';
        const res = requestTrcModeChange(state, mode, supplierShort || null);
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });

    // ===== TASK-05: Program Power Unit (tab Cars → Powertrain & tab Facilities) =====
    contentEl.querySelectorAll<HTMLButtonElement>('[data-pt-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = (btn.dataset.ptMode === 'IN_HOUSE' ? 'IN_HOUSE' : 'CUSTOMER_PU') as PowertrainMode;
        const res = requestPowertrainModeChange(state, mode);
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-pt-lease]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const supplierId = btn.dataset.ptLease;
        if (!supplierId) return;
        const res = requestPuLeaseContract(state, supplierId, ptDraft.leaseSeasons);
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    contentEl.querySelectorAll<HTMLInputElement>('[data-dyno-range]').forEach(range => {
      const input = range.parentElement?.querySelector<HTMLInputElement>('[data-pt-field]');
      if (!input) return;
      range.oninput = () => { input.value = range.value; };
      range.onchange = () => input.dispatchEvent(new Event('change',{bubbles:true}));
    });
    contentEl.querySelectorAll<HTMLInputElement>('[data-pt-field]').forEach((input) => {
      input.addEventListener('change', () => {
        const field = input.dataset.ptField;
        if (!field) return;
        if (field === 'leaseSeasons') {
          ptDraft.leaseSeasons = Math.min(3, Math.max(1, Math.floor(Number(input.value) || 1)));
        } else if ((PU_RD_AXES as readonly string[]).includes(field)) {
          const axis = field as PuRdAxis;
          ptDraft[axis] = Math.min(getPowertrainDynoHoursRemaining(state), Math.max(0, Math.floor(Number(input.value) || 0)));
        }
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-pt-dyno-start]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = runPowertrainDynoSession(state, {
          icePower: ptDraft.icePower,
          mgukHybrid: ptDraft.mgukHybrid,
          thermalDurability: ptDraft.thermalDurability,
          fuelEfficiency: ptDraft.fuelEfficiency,
        });
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-pt-head]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const headId = btn.dataset.ptHead;
        if (!headId) return;
        const res = hirePowertrainHead(state, headId);
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-pt-head-release]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = releasePowertrainHead(state);
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-pt-customer]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const short = btn.dataset.ptCustomer;
        if (!short) return;
        const res = signPuCustomerTeam(state, short);
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-pt-release-customer]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const short = btn.dataset.ptReleaseCustomer;
        if (!short) return;
        const res = releasePuCustomerTeam(state, short);
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });

    contentEl.querySelectorAll<HTMLElement>('[data-st]').forEach((b) => {
      b.addEventListener('click', () => {
        standingsSub = b.dataset.st as 'TEAMS' | 'DRIVERS';
        render();
      });
    });
    const dashboard=contentEl.querySelector<HTMLElement>('.live-home');
    if(dashboard){
      const wkSum=opts.getWeekendSummary();
      const weekend=dashboard.querySelector<HTMLElement>('.weekend-panel')!;
      const [prep,targets,simulation]=Array.from(weekend.children) as HTMLElement[];
      const tyres=prep.querySelector<HTMLElement>('.hm-tyre-alloc');
      const actions=prep.querySelector<HTMLElement>('.hm-prep-actions')!;
      const details=document.createElement('details');
      details.innerHTML='<summary>Setup & sirkuit</summary>';
      details.append(prep.querySelector('.hm-wk-note')!,prep.querySelector('.hm-kv-list')!);
      prep.append(details);
      const pages=[prep,targets,tyres,simulation];
      const nav=document.createElement('nav');
      nav.className='weekend-tabs';
      if(tyres)weekend.append(tyres);
      weekend.prepend(nav);
      const launch=actions.querySelector<HTMLButtonElement>('#hm-go-race-btn')!;
      if(state.raceCompletedThisRound&&!sessionInHub)launch.textContent='Ronde berikutnya →';
      else launch.textContent=(sessionInHub?'Kembali ke ':'Masuk ')+wkSum.sessionId+' →';
      const title=prep.querySelector('.hm-prep-title')!;
      const info=document.createElement('span');
      info.textContent='C1 '+wkSum.verSetupPct+'% · C2 '+wkSum.norSetupPct+'%';
      title.append(info);
      prep.querySelector('.hm-wknd-stepper')!.after(actions);
      const selectPage=(index:number)=>{
        weekendPage=index;
        pages.forEach((page,i)=>{
          if(page)page.hidden=index!==i;
          nav.children[i].setAttribute('aria-pressed',String(index===i));
        });
        contentEl.scrollTop=0;
      };
      ['Jadwal','Target','Ban','Simulasi'].forEach((name,i)=>{
        const button=document.createElement('button');
        button.type='button';button.textContent=name;
        button.disabled=!pages[i];
        button.onclick=()=>selectPage(i);
        nav.append(button);
      });
      selectPage(weekendPage);
      const simActions=simulation.querySelector('.hm-ot-btn-row');
      if(simActions)simulation.prepend(simActions);
      const tabs=dashboard.querySelectorAll<HTMLButtonElement>('[data-panel]');
      const panels=dashboard.querySelectorAll<HTMLElement>('.mp-panel');
      const select=(index:number)=>{
        homePanel=index;
        tabs.forEach((tab,i)=>{
          tab.classList.toggle('active',index===i);
          tab.setAttribute('aria-pressed',String(index===i));
        });
        panels.forEach((panel,i)=>panel.hidden=index!==i);
        contentEl.scrollTop=0;
      };
      tabs.forEach((tab,i)=>tab.onclick=()=>select(i));
      select(homePanel);
      dashboard.querySelector<HTMLButtonElement>('[data-home-clock]')!.onclick=()=>{
        const panel=dashboard.querySelector<HTMLElement>('.home-clock')!;
        panel.hidden=!panel.hidden;
        if(!panel.hidden)panel.scrollIntoView({block:'nearest'});
      };
    }
    contentEl.querySelectorAll<HTMLElement>('[data-jump]').forEach((card) => {
      card.addEventListener('click', () => {
        contentEl.scrollTop = 0;
        activeTab = card.dataset.jump as HubTab;
        render();
      });
    });
    contentEl.querySelectorAll<HTMLElement>('[data-ev-target]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tgt = btn.dataset.evTarget!;
        if (tgt === 'race') opts.onStartOrResumeRace();
        else {
          activeTab = tgt as HubTab;
          render();
        }
      });
    });
    contentEl.querySelectorAll<HTMLElement>('[data-mail]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = state.inbox.find((x) => x.id === btn.dataset.mail);
        if (m) {
          m.unread = false;
          selectedMailId = m.id;
          save(false);
          render();
        }
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-dev-sess]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sid = btn.dataset.devSess as WeekendSessionId | undefined;
        if(dashboard && sid===opts.getWeekendSummary().sessionId){
          if(state.raceCompletedThisRound&&!sessionInHub)handleContinue();
          else opts.onStartOrResumeRace();
          return;
        }
        if(dashboard && sessionInHub && !window.confirm('Tinggalkan sesi sekarang dan pindah ke '+sid+'?'))return;
        if (sid) opts.onJumpToSession(sid);
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-ot-continue]').forEach((btn) => {
      btn.addEventListener('click', () => handleContinue());
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-meet-demand]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const code = btn.dataset.meetDemand!;
        const dem = driverDemands[code];
        const cost = (dem?.costM ?? 0) * 1_000_000;
        if (!dem || dem.met || state.balanceUsd < cost) return;
        recordExpenditure(state, cost, 'DRIVER_SALARY', false);
        dem.met = true;
        const drv = opts.getDrivers().find((x) => x.code === code);
        if (drv) {
          drv.emotion.stability = Math.min(100, drv.emotion.stability + 16);
          drv.emotion.mood = drv.emotion.stability >= 82 ? 'PUMPED' : 'FOCUSED';
        }
        save();
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-cars-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        carsSub = btn.dataset.carsSub as CarsSub;
        render();
      });
    });
    const trainingPicker=contentEl.querySelector('.training-picker');
    if(trainingPicker){
      const search=trainingPicker.querySelector('input')!;
      const select=trainingPicker.querySelector('select')!;
      const cards=Array.from(contentEl.querySelectorAll<HTMLElement>('.training-roster > .hm-card'));
      const entries=cards.map(card=>({card,id:card.querySelector<HTMLSelectElement>('[data-training]')!.dataset.training!,name:card.querySelector('.hm-events-head')!.textContent!}));
      if(!entries.some(entry=>entry.id===selectedTrainingDriver))selectedTrainingDriver=entries[0]?.id??'';
      const show=()=>{
        const matching=entries.filter(entry=>entry.name.toLowerCase().includes(search.value.toLowerCase()));
        if(!matching.some(entry=>entry.id===selectedTrainingDriver)) selectedTrainingDriver=matching[0]?.id??'';
        select.replaceChildren(...matching.map(entry=>new Option(entry.name,entry.id,false,entry.id===selectedTrainingDriver)));
        entries.forEach(entry=>entry.card.hidden=entry.id!==selectedTrainingDriver);
      };
      search.oninput=show;
      select.onchange=()=>{selectedTrainingDriver=select.value;show();};
      show();
    }
    contentEl.querySelectorAll<HTMLSelectElement>('[data-training]').forEach(sel => {
      sel.onchange = () => {
        const row = trainingRoster(state, sel.dataset.group === 'staff').find(r => r.id === sel.dataset.training);
        if (!row || !['AUTO', ...row.manual, ...row.presets].includes(sel.value)) return;
        row.plan.choice = sel.value;
        save(false);
        render();
      };
    });
    // TASK-21: mode latihan kru pit (Manual / Preset Template / 🤖 Otomatis) + jadwal 7 hari.
    contentEl.querySelectorAll<HTMLSelectElement>('[data-crew-mode]').forEach((sel) => {
      sel.onchange = () => {
        const mode = sel.value as PitCrewTrainingMode;
        if (mode !== 'MANUAL' && mode !== 'TEMPLATE' && mode !== 'AUTO') return;
        ensurePitCrewTrainingState(state).mode = mode;
        save();
        render();
      };
    });
    contentEl.querySelectorAll<HTMLSelectElement>('[data-crew-template]').forEach((sel) => {
      sel.onchange = () => {
        const template = sel.value as PitCrewTemplateId;
        if (!PIT_CREW_TEMPLATE_IDS.includes(template)) return;
        const crew = ensurePitCrewTrainingState(state);
        crew.template = template;
        crew.effectiveSchedule = [...PIT_CREW_TEMPLATE_META[template].schedule];
        save();
        render();
      };
    });
    contentEl.querySelectorAll<HTMLSelectElement>('[data-crew-day]').forEach((sel) => {
      sel.onchange = () => {
        const day = Number(sel.dataset.crewDay);
        const drill = sel.value as PitCrewDrillId;
        if (!Number.isInteger(day) || day < 0 || day > 6 || !PIT_CREW_DRILL_IDS.includes(drill)) return;
        ensurePitCrewTrainingState(state).manualSchedule[day] = drill;
        save();
        render();
      };
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-drivers-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        driversSub = btn.dataset.driversSub as DriversSub;
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-staff-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        staffSub = btn.dataset.staffSub as StaffSub;
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-funding]').forEach(btn => {
      btn.addEventListener('click', () => {
        const choice = btn.dataset.funding === 'investor' ? 'INVESTOR'
          : Number(contentEl.querySelector<HTMLSelectElement>('#hm-loan-size')?.value);
        if (takeEmergencyFunding(state, choice)) {
          save();
          render();
        }
      });
    });
    // TASK-20: pilih target finis pre-race Car #1 / Car #2 di Home.
    contentEl.querySelectorAll<HTMLButtonElement>('[data-target-seat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const seat = btn.dataset.targetSeat === '1' ? 1 : 0;
        const tier = btn.dataset.targetTier as DriverTargetTier;
        const res = setPreRaceTarget(state, seat, tier);
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    // TASK-20: terima / tolak tawaran pindah tim dari Board (pemecatan atau promosi).
    contentEl.querySelectorAll<HTMLButtonElement>('[data-board-offer]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = acceptBoardOffer(state, btn.dataset.boardOffer ?? '');
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-board-decline]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = declineBoardOffer(state, btn.dataset.boardDecline ?? '');
        otNotice = res.message;
        if (res.ok) save(false);
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-fin-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        finSub = btn.dataset.finSub as FinSub;
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-fac-up]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fid = btn.dataset.facUp as FacilityId | undefined;
        if (!fid) return;
        if (fid === 'powertrainDyno') {
          // TASK-05: buka ($35M luar-cap) / upgrade ($8M luar-cap) Powertrain & Dyno Centre.
          const res = openOrUpgradePowertrainCentre(state);
          otNotice = res.message;
          if (res.ok) save();
          render();
          return;
        }
        const fac = state.facilities[fid];
        if (!fac || fac.lvl >= fac.max || state.balanceUsd < 4_000_000) return;
        recordExpenditure(state, 4_000_000, 'FACILITY_UPGRADE', true);
        fac.lvl += 1;
        fac.cond = 100;
        save();
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-fac-maint]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fid = btn.dataset.facMaint as FacilityId | undefined;
        if (!fid) return;
        const fac = state.facilities[fid];
        // TASK-05: Powertrain & Dyno Centre Lvl 0 = belum dibuka (tidak bisa dirawat sebelum dibuka).
        if (!fac || fac.lvl < 1 || fac.cond >= 100 || state.balanceUsd < 500_000) return;
        recordExpenditure(state, 500_000, 'FACILITY', true);
        fac.cond = 100;
        save();
        render();
      });
    });
    // ===== Phase 2: Car Development / Warehouse / PU Pool controls =====
    const comparison = contentEl.querySelector<HTMLElement>('.hm-comparison');
    if (comparison) {
      comparison.querySelectorAll<HTMLButtonElement>('[data-compare-car]').forEach(btn => {
        btn.onclick = () => {
          comparisonCar = btn.dataset.compareCar === '1' ? 1 : 0;
          render();
          contentEl.querySelector<HTMLButtonElement>('[data-compare-car][aria-pressed="true"]')?.focus({ preventScroll: true });
        };
      });
      const rival = comparison.querySelector<HTMLSelectElement>('[data-compare-rival]')!;
      rival.onchange = () => {
        comparisonRival = rival.value;
        render();
        contentEl.querySelector<HTMLSelectElement>('[data-compare-rival]')?.focus({ preventScroll: true });
      };
      comparison.querySelectorAll<HTMLButtonElement>('[data-compare-part]').forEach(btn => {
        btn.onclick = () => {
          rdDraft.part = btn.dataset.comparePart as PartType;
          render();
          const part = contentEl.querySelector<HTMLSelectElement>('[data-rd-field="part"]');
          part?.focus({ preventScroll: true });
          part?.scrollIntoView({ block: 'center' });
        };
      });
    }
    contentEl.querySelectorAll<HTMLElement>('[data-rd-field]').forEach((fieldEl) => {
      fieldEl.addEventListener('change', () => {
        const ctl = fieldEl as HTMLInputElement | HTMLSelectElement;
        const field = fieldEl.dataset.rdField;
        const raw = ctl.value;
        if (field === 'part') rdDraft.part = raw as PartType;
        else if (field === 'mode') rdDraft.mode = raw as RdMode;
        else if (field === 'intensity') rdDraft.intensity = raw as RdIntensity;
        else if (field === 'focusMode') rdDraft.focusMode = raw === 'AUTO_ENGINEER' ? 'AUTO_ENGINEER' : 'MANUAL';
        else if (field === 'wt') rdDraft.wt = Math.max(1, Math.floor(Number(raw) || 1));
        else if (field === 'cfd') rdDraft.cfd = Math.max(1, Math.floor(Number(raw) || 1));
        else if (field === 'eng')
          rdDraft.eng = Math.min(getMaxEngineersPerProject(state), Math.max(1, Math.floor(Number(raw) || 1)));
        render();
      });
    });
    // TASK-06: slider fokus Manual per sub-atribut part.
    contentEl.querySelectorAll<HTMLInputElement>('[data-rd-focus]').forEach((slider) => {
      slider.addEventListener('change', () => {
        const key = slider.dataset.rdFocus;
        if (!key) return;
        rdDraft.focus[key] = Math.max(0, Math.min(100, Math.round(Number(slider.value) || 0)));
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-rd-start]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = startRdProject(state, {
          partType: rdDraft.part,
          mode: rdDraft.mode,
          wtRuns: rdDraft.wt,
          cfdRuns: rdDraft.cfd,
          engineersAllocated: rdDraft.eng,
          intensity: rdDraft.intensity,
          focusMode: rdDraft.focusMode,
          focus: rdDraft.focus,
        });
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    // TASK-06: 1-klik Apply Engineer Suggestion (langsung mulai proyek sesuai rekomendasi TD/HoA).
    contentEl.querySelectorAll<HTMLButtonElement>('[data-rd-apply-suggestion]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sug = getLeadEngineerRecommendation(state);
        if (!sug) return;
        const res = startRdProject(state, {
          partType: sug.partType,
          mode: sug.mode,
          wtRuns: sug.wtRuns,
          cfdRuns: sug.cfdRuns,
          engineersAllocated: sug.engineersAllocated,
          intensity: sug.intensity,
          focusMode: sug.focusMode,
          focus: sug.focus,
        });
        otNotice = res.message;
        if (res.ok) {
          rdDraft.part = sug.partType;
          rdDraft.eng = sug.engineersAllocated;
          rdDraft.wt = sug.wtRuns;
          rdDraft.cfd = sug.cfdRuns;
          rdDraft.intensity = sug.intensity;
          save();
        }
        render();
      });
    });
    // TASK-06: arahkan desainer ke part/fokus yang disarankan feedback pembalap.
    contentEl.querySelectorAll<HTMLButtonElement>('[data-rd-feedback-apply]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [partRaw, focusKey] = (btn.dataset.rdFeedbackApply ?? '').split(':');
        const part = PART_TYPES.find((p) => p === partRaw);
        if (!part) return;
        rdDraft.part = part;
        rdDraft.focusMode = 'MANUAL';
        for (const sub of RD_FOCUS_SUB_ATTRIBUTES[part]) {
          rdDraft.focus[sub.key] = sub.key === focusKey ? 60 : 20;
        }
        otNotice = `Desainer diarahkan ke ${PART_TYPE_META[part].label} dengan fokus disesuaikan dari feedback pembalap.`;
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-mfg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bpId = btn.dataset.mfg;
        if (!bpId) return;
        const speed = (btn.dataset.mfgSpeed ?? 'NORMAL') as MfgSpeed;
        const res = orderManufacture(state, bpId, 1, speed);
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-fit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bpId = btn.dataset.fit;
        if (!bpId) return;
        const carIdx: 0 | 1 = btn.dataset.fitCar === '1' ? 1 : 0;
        const res = fitPartToCar(state, bpId, carIdx);
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    // TASK-08: ganti build berat / Bare Carbon / aksi correlation.
    contentEl.querySelectorAll<HTMLButtonElement>('[data-weight-build]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = setCarWeightBuildChoice(state, (btn.dataset.weightBuild ?? 'STANDARD') as CarWeightBuildChoice);
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-bare-carbon]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const carIdx: 0 | 1 = btn.dataset.bareCarbon === '1' ? 1 : 0;
        const res = applyBareCarbonStrip(state, carIdx);
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-corr-rollback]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [issueId, carRaw] = (btn.dataset.corrRollback ?? '').split(':');
        if (!issueId) return;
        const res = rollbackMismatchedSpec(state, issueId, carRaw === '1' ? 1 : 0);
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-corr-fix]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const issueId = btn.dataset.corrFix;
        if (!issueId) return;
        const res = startCorrelationFix(state, issueId);
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    // TASK-09: inovasi grey-area / curang, mode Heat, tarik mundur sukarela & protes tim AI.
    contentEl.querySelectorAll<HTMLButtonElement>('[data-grey-start]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tier = btn.dataset.greyStart as GreyAreaTier | undefined;
        if (!tier) return;
        const res = startGreyAreaInnovation(state, tier);
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-grey-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.greyMode as GreyAreaMode | undefined;
        if (!mode) return;
        const res = setGreyAreaMode(state, mode);
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-grey-withdraw]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = withdrawGreyAreaInnovation(state);
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-grey-protest]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const teamShort = btn.dataset.greyProtest;
        if (!teamShort) return;
        const res = protestSuspiciousRival(state, teamShort);
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    // ===== TASK-23: tombol SETUJU/TOLAK FIA Regulation Vote (Board & Inbox) =====
    contentEl.querySelectorAll<HTMLButtonElement>('[data-reg-vote]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const raw = btn.dataset.regVote;
        if (!raw) return;
        const separator = raw.lastIndexOf(':');
        const choice = raw.slice(separator + 1);
        if (separator < 1 || (choice !== 'YES' && choice !== 'NO')) return;
        const res = castRegulationVote(state, raw.slice(0, separator), choice);
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-unit-id]').forEach(btn=>{
      btn.onclick=()=>{
        const select=btn.closest('.hm-row-card')?.querySelector<HTMLSelectElement>('[data-pu-swap]');
        if(!select || select.value===btn.dataset.unitId)return;
        select.value=btn.dataset.unitId!;
        select.dispatchEvent(new Event('change',{bubbles:true}));
      };
    });
    contentEl.querySelectorAll<HTMLSelectElement>('[data-pu-swap]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const key = sel.dataset.puSwap;
        if (!key) return;
        const [carKey, type] = key.split(':');
        const carIdx: 0 | 1 = carKey === 'car2' ? 1 : 0;
        const res = swapPuComponent(state, carIdx, type as PuComponentType, sel.value);
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-pu-buy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.puBuy;
        if (!key) return;
        const [carKey, type] = key.split(':');
        const carIdx: 0 | 1 = carKey === 'car2' ? 1 : 0;
        const res = buyExtraPuComponent(state, carIdx, type as PuComponentType);
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    // ===== Phase 3: Sponsorship market, PR obligations (Attend / Skip) =====
    const sponsorTier=contentEl.querySelector<HTMLSelectElement>('.sponsor-tier-select');
    if(sponsorTier){
      const market=sponsorTier.closest<HTMLElement>('.hm-card')!;
      const group=market.previousElementSibling as HTMLElement;
      group.classList.add('sponsor-overview');
      const pages=[...Array.from(group.children) as HTMLElement[],market];
      const tabs=document.createElement('div');tabs.className='sponsor-pages';
      ['Kontrak','Agenda PR','Cari sponsor'].forEach((label,index)=>{
        const button=document.createElement('button');button.type='button';button.textContent=label;
        button.onclick=()=>{pages.forEach((page,i)=>page.hidden=i!==index);tabs.querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));};
        tabs.append(button);
      });
      group.before(tabs);(tabs.firstElementChild as HTMLButtonElement).click();
      sponsorTier.onchange=()=>market.querySelectorAll<HTMLElement>('[data-sponsor-tier]').forEach(tier=>tier.hidden=tier.dataset.sponsorTier!==sponsorTier.value);
      sponsorTier.onchange(new Event('change'));
    }
    contentEl.querySelectorAll<HTMLButtonElement>('[data-sponsor-sign]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.sponsorSign;
        if (!id) return;
        const res = signSponsorDeal(state, id);
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-ob-resolve]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const raw = btn.dataset.obResolve;
        if (!raw) return;
        const [obId, flag] = raw.split(':');
        if (!obId) return;
        const res = resolveObligation(state, obId, flag === '1', opts.getDrivers());
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    // ===== Phase 4: Rookie FP1, Academy, Scouting, Contract Negotiations, Staff Market =====
    if (!previewMobile && mobileHub.matches && activeTab==='drivers' && driversSub==='MY_TEAM') {
      const reserve=contentEl.querySelector<HTMLElement>('[data-fp1-rookie]')?.closest<HTMLElement>('.hm-card');
      const lineup=reserve?.previousElementSibling as HTMLElement | null;
      if (reserve && lineup) {
        lineup.classList.add('driver-lineup');
        reserve.classList.add('driver-reserve');
        const tabs=document.createElement('div');
        tabs.className='driver-page-tabs';
        ['Line-up','Cadangan & FP1'].forEach((label,index)=>{
          const button=document.createElement('button');
          button.type='button';
          button.textContent=label;
          button.onclick=()=>{driverPage=index;showDriverPage();};
          tabs.append(button);
        });
        const showDriverPage=()=>{
          lineup.hidden=driverPage!==0;
          reserve.hidden=driverPage!==1;
          Array.from(tabs.children).forEach((button,index)=>button.setAttribute('aria-pressed',String(index===driverPage)));
        };
        lineup.before(tabs);
        showDriverPage();
        lineup.querySelectorAll('.hm-sub-card').forEach(card=>{
          const skills=card.querySelector('.mp-skills');
          if(skills?.parentElement){
            const detail=document.createElement('details');
            detail.className='driver-contract';
            const summary=document.createElement('summary');
            summary.textContent='Profil & kontrak';
            detail.append(summary,...Array.from(skills.parentElement.children).filter(node=>node!==skills));
            skills.after(detail);
          }
          const demand=card.querySelector('.hm-demand-box');
          if(demand){
            const detail=document.createElement('details');
            const summary=document.createElement('summary');
            summary.textContent='★ Permintaan pembalap';
            demand.before(detail);
            detail.append(summary,demand);
          }
        });
      }
    }
    contentEl.querySelectorAll<HTMLButtonElement>('[data-fp1-rookie]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const raw = btn.dataset.fp1Rookie;
        const idx: 0 | 1 | null = raw === 'off' ? null : raw === '1' ? 1 : 0;
        const res = setFp1RookieDuty(state, idx);
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-scout-tier]').forEach((btn) => {
      btn.addEventListener('click', () => {
        scoutTierFilter = btn.dataset.scoutTier as DriverTier | 'ALL';
        render();
      });
    });
    const scoutTools=contentEl.querySelector('.scout-tools');
    if(scoutTools){
      const search=scoutTools.querySelector('input')!;
      const order=scoutTools.querySelector('select')!;
      const compare=scoutTools.querySelector<HTMLButtonElement>('[data-scout-compare]')!;
      const comparison=contentEl.querySelector<HTMLElement>('.scout-comparison')!;
      const rows=Array.from(contentEl.querySelectorAll<HTMLElement>('.hm-ot-market-row:has([data-scout-driver])'));
      const refresh=()=>{
        const ordered=[...rows];
        if(order.value==='name')ordered.sort((a,b)=>a.innerText.localeCompare(b.innerText));
        if(order.value==='ovr')ordered.sort((a,b)=>(Number(b.querySelector('small:nth-of-type(2)')?.textContent?.match(/OVR (\d+) ·/)?.[1])||0)-(Number(a.querySelector('small:nth-of-type(2)')?.textContent?.match(/OVR (\d+) ·/)?.[1])||0));
        ordered.forEach(row=>{
          const id=row.querySelector<HTMLElement>('[data-scout-driver]')!.dataset.scoutDriver!;
          row.hidden=!row.innerText.toLowerCase().includes(search.value.toLowerCase())||(order.value==='fav'&&!scoutFavorites.has(id));
          row.parentElement!.append(row);
        });
        compare.textContent=`Bandingkan (${scoutFavorites.size}/3)`;
        comparison.replaceChildren();
        for(const id of scoutFavorites){
          const db=getDriverDbById(id);
          if(!db)continue;
          const info=getDisplayedDriverInfo(state,id);
          const item=document.createElement('div');
          const name=document.createElement('strong');
          name.textContent=driverDisplayName(db);
          const score=document.createElement('span');
          score.textContent=`OVR ${info.ovrText} · Potensi ${info.potentialText}`;
          const remove=document.createElement('button');
          remove.type='button';remove.textContent='Lepas';remove.onclick=()=>{scoutFavorites.delete(id);refresh();};
          item.append(name,score,remove);comparison.append(item);
        }
        rows.forEach(row=>{
          const button=row.querySelector<HTMLButtonElement>('[data-scout-favorite]')!;
          button.setAttribute('aria-pressed',String(scoutFavorites.has(button.dataset.scoutFavorite!)));
        });
      };
      search.oninput=refresh;order.onchange=refresh;
      compare.onclick=()=>{comparison.hidden=!comparison.hidden;refresh();};
      rows.forEach(row=>{
        const button=row.querySelector<HTMLButtonElement>('[data-scout-favorite]')!;
        button.onclick=()=>{
          const id=button.dataset.scoutFavorite!;
          if(scoutFavorites.has(id))scoutFavorites.delete(id);
          else if(scoutFavorites.size<3)scoutFavorites.add(id);
          refresh();
        };
      });
      refresh();
    }
    contentEl.querySelectorAll<HTMLButtonElement>('[data-scout-driver]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.scoutDriver;
        if (!id) return;
        const res = startScoutDriver(state, id);
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-neg-select]').forEach((btn) => {
      btn.addEventListener('click', () => {
        negTargetId = btn.dataset.negSelect ?? null;
        negotiationOpen = true;
        resetNegDraftForDriver(negTargetId);
        render();
      });
    });
    const negBack=contentEl.querySelector<HTMLButtonElement>('[data-neg-back]');
    if(negBack){
      const deal=negBack.closest<HTMLElement>('.hm-card')!;
      const market=deal.previousElementSibling as HTMLElement;
      const show=()=>{
        deal.hidden=!negotiationOpen;
        market.hidden=negotiationOpen;
      };
      deal.classList.add('neg-mobile');
      market.classList.add('neg-market');
      const reopen=document.createElement('button');
      reopen.type='button';reopen.textContent='Buka tawaran ›';reopen.className='neg-reopen';
      reopen.onclick=()=>{negotiationOpen=true;show();};
      market.prepend(reopen);
      negBack.onclick=()=>{negotiationOpen=false;show();};
      const quick=deal.querySelector<HTMLButtonElement>('[data-neg-target-salary]')!;
      quick.onclick=()=>{
        const salary=deal.querySelector<HTMLInputElement>('[data-neg-field=salary]')!;
        salary.value=quick.dataset.negTargetSalary!;
        salary.dispatchEvent(new Event('change',{bubbles:true}));
      };
      show();
    }
    contentEl.querySelectorAll<HTMLElement>('[data-neg-field]').forEach((fieldEl) => {
      fieldEl.addEventListener('change', () => {
        const ctl = fieldEl as HTMLInputElement | HTMLSelectElement;
        const field = fieldEl.dataset.negField;
        if (field === 'exit') exitClause = (ctl as HTMLInputElement).checked;
        else if (field === 'role') negDraft.role = ctl.value as 'MAIN' | 'RESERVE' | 'ACADEMY';
        else if (field === 'seat') negDraft.seat = ctl.value === '2' ? 2 : 1;
        else if (field === 'salary') negDraft.salaryM = Math.max(0.05, Number(ctl.value) || 0.05);
        else if (field === 'years') negDraft.years = Math.min(4, Math.max(1, Math.round(Number(ctl.value) || 1)));
        else if (field === 'bonus') negDraft.signingBonusM = Math.max(0, Number(ctl.value) || 0);
        else if (field === 'offerRole') negDraft.offerRole = ctl.value as OfferRole;
        // Keep the submit button mounted when a numeric field loses focus to it.
        if (ctl.type === 'number') return;
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-neg-offer]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.negOffer;
        if (id) submitDriverOffer(id);
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-quick-main]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.quickMain;
        if (id) submitDriverOffer(id, 'MAIN');
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-loan]').forEach(btn => {
      btn.onclick = () => {
        const result = loanAcademyDriver(state, btn.dataset.loan!);
        otNotice = result.message;
        if (result.ok) save();
        render();
      };
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-academy-promote]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const raw = btn.dataset.academyPromote;
        if (!raw) return;
        const [id, target, seatRaw] = raw.split(':');
        if (!id) return;
        const res = promoteFromAcademy(state, id, target === 'RESERVE' ? 'RESERVE' : 'MAIN', seatRaw === '2' ? 2 : 1);
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    const engineerTools=contentEl.querySelector('.engineer-market-tools');
    if(engineerTools){
      const search=engineerTools.querySelector('input')!;
      const compare=engineerTools.querySelector<HTMLButtonElement>('button')!;
      const panel=contentEl.querySelector<HTMLElement>('.engineer-comparison')!;
      const rows=Array.from(contentEl.querySelectorAll<HTMLElement>('.hm-ot-market-row:has([data-market-scout])'));
      const chosen=new Set<HTMLElement>();
      const refresh=()=>{
        panel.replaceChildren();
        compare.textContent=`Bandingkan (${chosen.size}/3)`;
        chosen.forEach(row=>{
          const item=document.createElement('div');
          const source=row.firstElementChild!;
          for(const node of Array.from(source.querySelectorAll(':scope>strong,:scope>small')).slice(0,4))item.append(node.cloneNode(true));
          const remove=document.createElement('button');
          remove.type='button';remove.textContent='Lepas';remove.onclick=()=>{chosen.delete(row);refresh();};item.append(remove);panel.append(item);
        });
        rows.forEach(row=>{
          row.hidden=!row.innerText.toLowerCase().includes(search.value.toLowerCase());
          row.querySelector('[data-engineer-fav]')?.setAttribute('aria-pressed',String(chosen.has(row)));
        });
      };
      rows.forEach(row=>{
        const button=document.createElement('button');
        button.type='button';button.textContent='★';button.dataset.engineerFav='1';
        button.onclick=()=>{if(chosen.has(row))chosen.delete(row);else if(chosen.size<3)chosen.add(row);refresh();};
        row.lastElementChild?.append(button);
      });
      search.oninput=refresh;compare.onclick=()=>{panel.hidden=!panel.hidden;refresh();};refresh();
    }
    contentEl.querySelectorAll<HTMLButtonElement>('[data-market-kind]').forEach((btn) => {
      btn.addEventListener('click', () => {
        staffMarketKind = btn.dataset.marketKind === 'RACE_ENGINEER' ? 'RACE_ENGINEER' : 'CAR_ENGINEER';
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-market-scout]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const raw = btn.dataset.marketScout;
        if (!raw) return;
        const [kind, id] = raw.split(':');
        if (!id) return;
        const res = startScoutEngineer(state, id, kind === 'RACE_ENGINEER' ? 'RACE_ENGINEER' : 'CAR_ENGINEER');
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-hire-car]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const raw = btn.dataset.hireCar;
        if (!raw) return;
        const [id, role] = raw.split(':');
        if (!id) return;
        const res = hireCarEngineer(state, id, role as CarEngineerRole, staffOffer(btn));
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    contentEl.querySelectorAll<HTMLButtonElement>('[data-hire-race]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const raw = btn.dataset.hireRace;
        if (!raw) return;
        const [id, seatRaw] = raw.split(':');
        if (!id) return;
        const res = hireRaceEngineer(state, id, seatRaw === '1' ? 1 : 0, staffOffer(btn));
        otNotice = res.message;
        if (res.ok) save();
        render();
      });
    });
    document.getElementById('hm-go-race-btn')?.addEventListener('click', () => {
      if(dashboard&&state.raceCompletedThisRound&&!sessionInHub)handleContinue();
      else opts.onStartOrResumeRace();
    });
    document.getElementById('hm-open-setup-btn')?.addEventListener('click', () => opts.onOpenSetupTuner?.());
    document.getElementById('hm-practice')?.addEventListener('click', openPracticeGarage);
    document.getElementById('hm-open-livery-btn')?.addEventListener('click', () => opts.onOpenCarLivery());
    // TASK-10: panel alokasi ban FIA di Home (pilih Fresh/Scrubbed + Auto-Return Most Worn).
    contentEl.querySelectorAll<HTMLButtonElement>('[data-tyre-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        opts.onTyreAllocationAction?.(
          btn.dataset.tyreAction ?? '',
          Number(btn.dataset.tyreCar ?? '0'),
          btn.dataset.tyreSet ?? '',
        );
        render();
      });
    });
  }
  function bindStaticListeners() {
    const dock = document.getElementById('hub-dock')!;
    const more = dock.querySelector<HTMLButtonElement>('.hub-more')!;
    const icons: Record<string,string> = {
      home:'M3 10L12 3L21 10V21H15V14H9V21H3Z',
      inbox:'M2 5H22V19H2ZM2 6L12 14L22 6',
      race:'M4 22V3Q8 1 13 4T21 4V15Q17 17 12 14T4 14M10 4V13M16 6V15M4 8L21 10',
      cars:'M3 12L6 5H18L21 12V20H17V18H7V20H3ZM3 12H21M6 15H8M16 15H18',
      menu:'M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H21V21H14Z',
      calendar:'M3 5H21V21H3ZM3 10H21M7 3V7M17 3V7M7 15H10M14 15H17',
      circuits:'M4 6Q2 2 10 4L20 7Q23 10 18 12L14 13L10 20Q6 23 5 17Z',
      drivers:'M3 18V12A9 9 0 0 1 21 12V18L5 21ZM21 11H10L13 15H21',
      staff:'M3 21Q3 12 10 12T17 21M10 4A4 4 0 1 0 10.1 4M17 5Q23 8 17 12M18 14Q22 15 22 20',
      facilities:'M3 21V4H7V13L14 8V13L21 8V21ZM7 17H9M14 17H16',
      board:'M2 9L12 3L22 9ZM5 12V18M12 12V18M19 12V18M2 21H22',
      finances:'M3 6H21V20H3ZM3 6L17 2V6M21 11H15V15H21',
      standings:'M7 3H17V10Q17 16 12 16T7 10ZM7 5H2Q2 12 7 12M17 5H22Q22 12 17 12M12 16V21M7 21H17'
    };
    dock.querySelectorAll<HTMLButtonElement>('button').forEach(btn=>{
      const key = btn.dataset.hubtab ?? 'menu';
      btn.classList.toggle('secondary-nav', !['home','inbox','race','cars','menu'].includes(key));
      btn.querySelector('span')!.innerHTML = `<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${icons[key]}"/></svg>`;
    });
    const topBar = document.querySelector<HTMLElement>('.hub-top-bar')!;
    const bottomWrap = document.querySelector<HTMLElement>('.hub-bottom-wrap')!;
    const statusStrip = document.querySelector<HTMLElement>('.hub-status-strip')!;
    const continueBtn = document.getElementById('hub-continue-btn')!;
    function syncHubHeader() {
      if (previewMobile || mobileHub.matches) {
        if (statusStrip.nextElementSibling !== continueBtn) topBar.insertBefore(statusStrip, continueBtn);
      } else if (statusStrip.parentElement !== bottomWrap || statusStrip.nextElementSibling !== dock) {
        bottomWrap.insertBefore(statusStrip, dock);
      }
    }
    syncHubHeader();
    mobileHub.addEventListener('change', syncHubHeader);
    mobileHub.addEventListener('change',()=>{if(!previewMobile&&visible&&['home','calendar','circuits','cars'].includes(activeTab))render()});
    function expand(open:boolean) {
      dock.classList.toggle('expanded',open);
      more.setAttribute('aria-expanded',String(open));
      more.querySelector('small')!.textContent = open ? 'Close' : 'Menu';
    }
    more.onclick = () => expand(!dock.classList.contains('expanded'));
    new MutationObserver(() => {
      if (document.getElementById('game-hub')?.classList.contains('hidden')) expand(false);
    }).observe(document.getElementById('game-hub')!, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener('pointerdown',e=>{if(!dock.contains(e.target as Node))expand(false)});
    document.addEventListener('keydown',e=>{if(e.key==='Escape')expand(false)});
    document.querySelectorAll<HTMLButtonElement>('#hub-dock .hub-nav-btn[data-hubtab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        expand(false);
        document.getElementById('hub-content')!.scrollTop = 0;
        const tab = btn.dataset.hubtab!;
        if(tab==='home'&&activeTab==='home')homePanel=0;
        if (tab === 'race') {
          if (sessionInHub) opts.onReturnToSession();
          return;
        }
        if (activeTab !== tab) otNotice = '';
        activeTab = tab as HubTab;
        render();
      });
    });

    document.getElementById('hub-continue-btn')?.addEventListener('click', () => handleContinue());

    document.getElementById('hub-help-btn')?.addEventListener('click', () => {
      helpModalOpen = !helpModalOpen;
      render();
    });

    window.addEventListener('keydown', (e) => {
      if (!visible) return;
      if ((e.key === 'h' || e.key === 'H') && !(e.target instanceof HTMLInputElement)) {
        helpModalOpen = !helpModalOpen;
        render();
      } else if (e.key === 'Escape' && helpModalOpen) {
        helpModalOpen = false;
        render();
      } else if (e.key === 'Escape' && newCareerModalOpen) {
        newCareerModalOpen = false;
        render();
      }
    });
  }

  selectedMailId = state.inbox[0]?.id ?? null;
  bindStaticListeners();
  opts.onSyncCareer?.();

  return {
    isVisible: () => visible,
    hasLiveSession: () => sessionInHub,
    updateSessionButton,
    show(tab?: HubTab, fromTrack = false) {
      if (fromTrack || !visible) sessionInHub = fromTrack;
      if (tab) activeTab = tab;
      visible = true;
      render();
    },
    hide() {
      sessionInHub = false;
      visible = false;
      render();
    },
    /** Active championship round (1..24). */
    getCurrentRound: () => state.currentRound,
    /** Full 2026 calendar record for the active round (GP, circuit, format, schedule). */
    getCurrentRoundInfo: () => getRound(state.currentRound),
    recordRaceResult(
      sortedDrivers: DriverState[],
      fastestLapDriverId: number,
      damages?: PostRaceDamageInput[],
      fastestPitTeam: string | null = null,
      raceMeta?: { lapsByCarId?: Record<number, number>; scheduledLaps?: number },
    ) {
      if (state.raceCompletedThisRound) return;
      state.raceCompletedThisRound = true;
      const book = ensureBook();
      const roundInfo = getRound(state.currentRound);
      const scheduledLaps = raceMeta?.scheduledLaps ?? roundInfo.laps;
      const entries = sortedDrivers.map((d, idx) => {
        const driverId = resolveDriverDbId(d);
        const lapsCompleted =
          raceMeta?.lapsByCarId?.[d.id] !== undefined
            ? raceMeta.lapsByCarId[d.id]
            : d.dnf || d.dsq
              ? 0
              : scheduledLaps;
        return {
          carId: d.id,
          driverId,
          teamShort: d.teamShort,
          gridPosition: d.gridPosition,
          finishPosition: idx + 1,
          lapsCompleted,
          dnf: Boolean(d.dnf),
          dsq: Boolean(d.dsq),
          fastestLap: d.id === fastestLapDriverId,
        };
      });
      // Official FIA 2026 scoring: no +1 FL bonus, Art. 6.4 (≥90% classified), Art. 6.5 (partial points), Art. 7.2 (countback).
      const awarded = recordGpToChampionshipBook(
        book,
        state.currentRound,
        entries,
        scheduledLaps,
        fastestPitTeam,
      );
      const racePointsByDriverId: Record<number, number> = awarded.byCarId;
      for (const e of entries) {
        const pts = awarded.byCarId[e.carId] ?? 0;
        if (pts > 0) {
          state.driverPoints[e.carId] = (state.driverPoints[e.carId] ?? 0) + pts;
          state.teamPoints[e.teamShort] = (state.teamPoints[e.teamShort] ?? 0) + pts;
        }
      }
      // TASK-09: Grey Area Heat Meter 6 faktor + sanksi TD/DSQ (bisa memotong poin balapan ini).
      const greyReport = processGreyAreaRaceEnd(state, {
        seasonYear: state.seasonYear,
        round: state.currentRound,
        playerTeamId: state.playerTeamId,
        results: sortedDrivers.map((d) => ({
          carId: d.id,
          teamShort: d.teamShort,
          isPlayerTeam: d.teamShort === state.playerTeamId || Boolean(d.isPlayer),
          position: d.position,
          gridPosition: d.gridPosition,
          dnf: Boolean(d.dnf),
          dsq: Boolean(d.dsq),
          crashed: Boolean(d.dnf) && !d.dsq,
          pointsEarned: racePointsByDriverId[d.id] ?? 0,
        })),
      });
      const isGreyDsq = greyReport.outcome === 'DSQ';
      if (isGreyDsq) {
        for (const e of entries) {
          if (e.teamShort === state.playerTeamId && (awarded.byCarId[e.carId] ?? 0) > 0) {
            deductDriverPointsInBook(book, e.driverId, awarded.byCarId[e.carId]);
          }
        }
      }
      if (greyReport.message) otNotice = greyReport.message;
      recordCareerGP(state, sortedDrivers);
      for (const d of sortedDrivers) {
        if (!d.isPlayer || !d.dbId) continue;
        const p = developDriver(state, d.dbId);
        const result = d.dnf || d.dsq ? -6 : d.position <= 3 ? 5 : d.position <= d.gridPosition ? 2 : -2;
        p.seasonMorale = Math.max(0, Math.min(100, Math.round(.85 * p.seasonMorale + .15 * d.emotion.stability + result)));
      }
      // TASK-20: evaluasi Pre-Race Finish Target (bonus kas aktual di luar commercial.lastGP, morale, boost confidence).
      const targetReport = evaluatePreRaceTargetsOnResult(
        state,
        sortedDrivers
          .filter((d) => Boolean(d.dbId))
          .map((d) => ({ driverId: d.dbId as string, position: d.position, dnf: Boolean(d.dnf), dsq: Boolean(d.dsq) })),
      );
      if (targetReport.notice) otNotice = targetReport.notice;
      // V3 Fase 1 Fix: gunakan poin GP RONDE INI (bukan akumulasi poin satu musim!) untuk Board, Reputation & payout.
      const racePtsThisRound = isGreyDsq ? 0 : (awarded.byTeam[state.playerTeamId] ?? 0);
      const missedInvestorTarget = state.minorityInvestor && sortedTeamStandings()[0]?.short !== state.playerTeamId;
      adjustBoardConfidence(
        state,
        missedInvestorTarget ? -4 : racePtsThisRound >= 18 ? 6 : racePtsThisRound >= 10 ? 2 : racePtsThisRound > 0 ? -1 : -4,
      );
      // TASK-20: Board Confidence 0% → pemecatan + tawaran tim lain (dievaluasi setelah penalti investor, tanpa penalti ganda).
      const pressureReport = evaluateBoardPressureAfterGP(state);
      if (pressureReport.notice) otNotice = pressureReport.notice;
      adjustTeamReputation(state, racePtsThisRound >= 18 ? 2 : racePtsThisRound > 0 ? 1 : 0);
      state.balanceUsd += 1_250_000 + racePtsThisRound * 85_000;
      if (damages) applyPostRaceCarDamage(state, damages);
      // TASK-05 Thermal Durability: kurangi tambahan wear pool PU (4 ICE / 3 MGU-K) sesuai R&D mesin.
      const puWearBeforeRace = snapshotPuPoolWear(state);
      applySessionPuWear(state, 'RACE', 104);
      applyPowertrainThermalWearCredit(state, puWearBeforeRace);
      resetPendingGridPenalty(state);
      // TASK-06: laporan kelemahan mobil pasca-balapan dari kedua pembalap (akurasi commSkill & pengalaman).
      const feedbackInputs: DriverRdFeedbackInput[] = ([0, 1] as const)
        .map((seat) => {
          const driverId = currentDriverIdForSeat(seat);
          const d = opts.getDrivers()[seat];
          const prog = state.driverProgression[driverId];
          const age = prog?.age ?? 24;
          return {
            seatIndex: seat,
            driverId,
            driverLabel: driverLabelForSeat(seat),
            commSkill: d?.character?.commSkill ?? 0.6,
            experienceYears: Math.max(0, age - 18),
          };
        })
        .filter((x) => Boolean(x.driverId));
      if (feedbackInputs.length > 0) recordPostRaceDriverFeedback(state, feedbackInputs);
      // Phase 3: weekend sponsor targets (per-race fee, bonus/penalty, trust & reputation).
      const qualResults = opts.getDrivers().map((d) => ({
        carId: d.id,
        code: d.code,
        position: d.gridPosition,
        gridPosition: d.gridPosition,
      }));
      const raceResults = sortedDrivers.map((d) => ({
        carId: d.id,
        code: d.code,
        position: d.position,
        dnf: d.dnf || d.dsq,
        gridPosition: d.gridPosition,
      }));
      evaluateWeekendSponsors(state, qualResults, raceResults, fastestPitTeam ?? null);
      // Phase 4: Race Engineer ↔ driver affinity grows after every Grand Prix (+4%).
      increaseRaceEngineerAffinity(state);
      save();
    },
    /**
     * Official FIA Sprint points (Top 8: 8-7-6-5-4-3-2-1, no Fastest Lap point).
     * Returns true when a Sprint result was actually recorded for this round.
     */
    recordSprintResult(sortedDrivers: DriverState[], damages?: PostRaceDamageInput[]): boolean {
      if (!getRound(state.currentRound).isSprint || state.sprintCompletedThisRound) return false;
      state.sprintCompletedThisRound = true;
      const book = ensureBook();
      const entries = sortedDrivers.map((d, idx) => ({
        carId: d.id,
        driverId: resolveDriverDbId(d),
        teamShort: d.teamShort,
        finishPosition: idx + 1,
        dnf: Boolean(d.dnf),
        dsq: Boolean(d.dsq),
      }));
      const awarded = recordSprintToChampionshipBook(book, state.currentRound, entries);
      for (const e of entries) {
        const pts = awarded.byCarId[e.carId] ?? 0;
        if (pts > 0) {
          state.driverPoints[e.carId] = (state.driverPoints[e.carId] ?? 0) + pts;
          state.teamPoints[e.teamShort] = (state.teamPoints[e.teamShort] ?? 0) + pts;
        }
      }
      state.balanceUsd += 350_000;
      if (damages) applyPostRaceCarDamage(state, damages);
      // TASK-05 Thermal Durability: kurangi tambahan wear pool PU saat Sprint.
      const puWearBeforeSprint = snapshotPuPoolWear(state);
      applySessionPuWear(state, 'SPRINT', 100);
      applyPowertrainThermalWearCredit(state, puWearBeforeSprint);
      save();
      return true;
    },
    /** Wipes the saved career and restarts at Round 4 Bahrain (used by QA / DEV reset). Opsional: pilih tim F1 2026 (TASK-02). */
    resetCareer(teamShort: TeamShort = 'APX') {
      state = resetCareerState(teamShort);
      resetUiStateForCareer();
      selectedMailId = state.inbox[0]?.id ?? null;
      sessionInHub = false;
      opts.onRoundChanged?.(state.currentRound);
      opts.onSyncCareer?.();
      render();
    },
    /** Mode A New Career Wizard (TASK-02): mulai karir baru dengan 1 dari 11 tim asli F1 2026. */
    startNewCareer(teamShort: TeamShort) {
      startNewCareerWithTeam(teamShort);
    },
    /** Mode B New Career Wizard (TASK-03): mulai karir sebagai Tim ke-12 (grid 24 mobil, fasilitas Lvl 1). */
    startNewCareerCustom(input: CustomTeamInput, preset: CustomTeamPresetId = 'UNDERDOG') {
      newCareerCustomDraft.name = input.name;
      newCareerCustomDraft.short = input.short;
      newCareerCustomDraft.parodyName = input.parodyName;
      newCareerCustomDraft.base = input.base;
      newCareerCustomDraft.primary = input.primary;
      newCareerCustomDraft.secondary = input.secondary;
      newCareerCustomDraft.accent = input.accent;
      newCareerPreset = preset;
      startNewCareerWithCustomTeam();
    },
    /**
     * Pace from car development is handled by the CarPerformanceProfile fed into f1Physics
     * (carPerf), so this legacy multiplier stays neutral to avoid double counting.
     */
    getRdPaceBonusFactor(_carIdx = 0) {
      return 1;
    },
    getCarPerformanceProfile(carIdx = 0) {
      return computeCarProfile(state, carIdx === 1 ? 1 : 0);
    },
    render,
  };
}


function principalAvatar(face:number,color:string){
 const skin=['#cb8055','#f0b689','#884b33','#d9976b'][face]
 const hair=['#181a22','#713f28','#19171a','#23212b'][face]
 return `<svg viewBox="0 0 300 300" width="100%" height="100%">
 ${face%2?'<rect x="73" y="18" width="154" height="210" rx="72" fill="'+hair+'"/>':''}
 <path fill="#222b3b" d="M12 300L23 240Q27 214 121 193H179Q273 214 277 240L288 300Z"/>
 <path fill="${skin}" d="M119 152H181V209L150 236L119 209Z"/>
 <rect x="88" y="36" width="124" height="151" rx="60" fill="${skin}"/>
 <path fill="${hair}" d="${['M84 99L79 39L108 43L173 10L218 35L211 103L189 61L109 78Z','M81 109Q123 78 139 49L215 100Q226 8 139 16Q72 24 81 109','M86 90Q59 48 91 40Q92 13 122 22Q150 -2 177 19Q232 17 215 91L193 64H108Z','M85 110L82 59Q116 -22 201 32L218 100L171 52Z'][face]}"/>
 <path stroke="#35242a" stroke-width="6" stroke-linecap="round" d="M110 93h21m38 0h21M119 108v6m62 -6v6"/>
 <path stroke="#522e2a" fill="none" stroke-width="4" d="M134 148q16 10 32 0"/>
 <path stroke="${color}" stroke-width="11" fill="none" d="M28 235L103 209L150 246L197 209L272 235M190 264h40"/>
 </svg>`
}
import { FEEDER_CALENDAR, getFeederStandings, type FeederSeries } from '../sim/feederSeries';
