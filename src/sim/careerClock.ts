import { getDriverDbById } from '../data/driversDatabase';
import { trainWeekly } from './driverDevelopment';
// TASK-22: AI Team Principal — tick harian (cicilan Concorde internal) + keputusan mingguan.
import { advanceAiTeamPrincipals } from './aiTeamPrincipal';
import { tickGreyAreaDaily } from './greyAreaInnovation';
// TASK-24: Pre-Season Testing 3 hari Bahrain — jendela H-3 s.d. H-1 sebelum GP pembuka musim.
import { PRE_SEASON_TESTING_DAYS, preSeasonTestDay } from './fastSessionSim';
// V3-13: Paddock Dilemmas & Next-Year Car Launch Concept gate sebelum pre-season testing.
import { applyLaunchConcept, ensurePaddockEvents, isLaunchConceptPending } from './paddockEvents';
import { getRound } from '../config/calendar2026';
import { getCarEngineerById, getRaceEngineerById, POWERTRAIN_HEADS_DATABASE } from '../data/engineersDatabase';
import { getSponsorById } from '../data/sponsorsDatabase';
import {
  addDaysIso,
  syncCashflow, wearFacility, chargeRaceFreight, recordExpenditure,
  addInboxEmail,
  adjustTeamReputation,
  affinityKey,
  applyPitCrewWeeklyTraining,
  buildAtrPeriodState,
  clampNum,
  getConstructorRank,
  settleConcorde,
  settleBankLoan,
  getDaysUntilRace,
  getDriverProgress,
  openMidSeasonRegulationProposals,
  PART_TYPE_META,
  resolveOpenRegulationProposals,
  type CareerStateV2,
  type GardeningLeaveEntry,
  type PartBlueprint,
  type PendingObligation,
  type RdProject,
} from './careerState';

export const SUMMER_SHUTDOWN_START_MONTH_DAY = '08-03';
export const SUMMER_SHUTDOWN_END_MONTH_DAY = '08-16';

const ATR_PERIOD_STARTS: string[] = ['01-01', '03-02', '05-01', '07-01', '08-30', '10-29'];

export function scoutKey(kind: 'DRIVER' | 'CAR_ENGINEER' | 'RACE_ENGINEER', targetId: string): string {
  return `${kind}:${targetId}`;
}

export function getAtrPeriodInfo(dateIso: string): { periodIndex: number; periodStartIso: string } {
  const year = dateIso.slice(0, 4);
  let periodIndex = 1;
  let periodStartIso = `${year}-${ATR_PERIOD_STARTS[0]}`;
  for (let i = 0; i < ATR_PERIOD_STARTS.length; i++) {
    const startIso = `${year}-${ATR_PERIOD_STARTS[i]}`;
    if (dateIso >= startIso) {
      periodIndex = i + 1;
      periodStartIso = startIso;
    }
  }
  return { periodIndex, periodStartIso };
}

export function isSummerShutdown(dateIso: string): boolean {
  const year = dateIso.slice(0, 4);
  const start = `${year}-${SUMMER_SHUTDOWN_START_MONTH_DAY}`;
  const end = `${year}-${SUMMER_SHUTDOWN_END_MONTH_DAY}`;
  return dateIso >= start && dateIso <= end;
}

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}


export interface DayAdvanceResult {
  dateIso: string;
  events: string[];
  stopReasons: string[];
  shutdown: boolean;
  rdCompleted: number;
  mfgCompleted: number;
  scoutsCompleted: number;
  obligationsDue: number;
}

function completeRdProject(state: CareerStateV2, project: RdProject): string {
  const meta = PART_TYPE_META[project.partType];
  if (project.mode === 'RESEARCH') {
    const pts = Math.max(1, Math.round(project.perfGain));
    state.nextSeasonResearchByPart[project.partType] += pts;
    state.nextSeasonResearchPts += pts;
    addInboxEmail(state, {
      from: `Technical Office · ${project.season} Research`,
      role: 'R&D Department',
      subject: `${project.season} Research Complete · ${meta.label} (+${pts} Research Pts)`,
      body: `${meta.label} · ${state.nextSeasonResearchByPart[project.partType].toFixed(1)} pts · Total tim ${state.nextSeasonResearchPts} pts.`,
      tag: 'R&D',
    });
    return `RESEARCH COMPLETE · ${meta.label} (+${pts} pts ${project.season})`;
  }

  const existing = state.partBlueprints.filter((b) => b.partType === project.partType && b.season === project.season);
  const prevVersion = existing.reduce((m, b) => Math.max(m, b.specVersion), 0);
  const specVersion = Math.max(project.targetSpecVersion, prevVersion + 1);
  const prevBp = existing.find((b) => b.specVersion === prevVersion);
  const prevRating = prevBp?.perfRating ?? 50;
  const newRating = clampNum(prevRating + project.perfGain, 0, 100);
  const id = `bp_${project.partType}_${project.season}_v${specVersion}`;
  const blueprint: PartBlueprint = {
    id,
    partType: project.partType,
    specVersion,
    season: project.season,
    perfRating: newRating,
    createdAtIso: state.currentDateIso,
  };
  state.partBlueprints.push(blueprint);
  state.warehouseStock[id] = 0;
  addInboxEmail(state, {
    from: 'Design Office',
    role: 'R&D Department',
    subject: `Design Complete · ${meta.label} Spec v${specVersion}`,
    body: `Spec v${specVersion} untuk ${meta.label} (rating ${newRating.toFixed(1)} / 100) selesai didesain. Stok gudang 0 unit — pesan produksi di tab Cars → Warehouse & Fitting sebelum memasangnya ke mobil.`,
    tag: 'R&D',
  });
  return `DESIGN COMPLETE · ${meta.label} Spec v${specVersion} (Rating ${newRating.toFixed(1)})`;
}
function completeGardeningLeave(state: CareerStateV2, entry: GardeningLeaveEntry): string {
  if (entry.kind === 'CAR') {
    const key = entry.role as 'TECHNICAL_DIRECTOR' | 'HEAD_OF_AERO' | 'CHIEF_DESIGNER';
    state.carEngineers[key] = entry.engineerId;
    const eng = getCarEngineerById(entry.engineerId);
    addInboxEmail(state, {
      from: 'HR · Technical Department',
      role: 'Team Management',
      subject: `Gardening Leave Complete · ${eng?.fullName ?? entry.engineerId}`,
      body: `${eng?.fullName ?? entry.engineerId} resmi bergabung sebagai ${key.replace(/_/g, ' ')} setelah masa gardening leave berakhir.`,
      tag: 'CONTRACT',
    });
    return `GARDENING LEAVE DONE · ${eng?.fullName ?? entry.engineerId} joins as ${key}`;
  }

  const seat = entry.targetSlot === 'car2' ? 'car2EngineerId' : 'car1EngineerId';
  state.raceEngineers[seat] = entry.engineerId;
  const driverId = entry.targetSlot === 'car2' ? state.activeSeats.car2DriverId : state.activeSeats.car1DriverId;
  const driverDb = getDriverDbById(driverId);
  const eng = getRaceEngineerById(entry.engineerId);
  const baseAffinity = eng && driverDb ? eng.baseAffinityDrivers[driverDb.code] ?? 42 : 42;
  state.driverEngineerAffinity[affinityKey(driverId, entry.engineerId)] = baseAffinity;
  addInboxEmail(state, {
    from: 'HR · Race Team',
    role: 'Team Management',
    subject: `Gardening Leave Complete · ${eng?.fullName ?? entry.engineerId}`,
    body: `${eng?.fullName ?? entry.engineerId} resmi menjadi Race Engineer untuk ${entry.targetSlot === 'car2' ? 'Car #2' : 'Car #1'}. Affinity awal ${baseAffinity}%.`,
    tag: 'CONTRACT',
  });
  return `GARDENING LEAVE DONE · ${eng?.fullName ?? entry.engineerId} joins ${entry.targetSlot}`;
}


function scheduleSponsorObligations(state: CareerStateV2): void {
  const targetRound = state.raceCompletedThisRound ? Math.min(24, state.currentRound + 1) : state.currentRound;
  let raceStart = '';
  try {
    raceStart = state.seasonYear + getRound(targetRound).startDate.slice(4);
  } catch {
    return;
  }
  for (const active of state.activeSponsors) {
    if (state.pendingObligations.some((o) => o.sponsorId === active.sponsorId && o.raceRound === targetRound)) {
      continue;
    }
    const sponsor = getSponsorById(active.sponsorId);
    if (!sponsor) continue;
    const offset = 3 + (hashStr(`${sponsor.id}:${targetRound}`) % 5); // 3..7 days before race
    const dueIso = addDaysIso(raceStart, -offset);
    if (dueIso === state.currentDateIso) {
      const obligation: PendingObligation = {
        id: `ob_${state.nextMailId++}`,
        sponsorId: sponsor.id,
        title: sponsor.obligationTitle,
        payUsd: sponsor.obligationPayUsd,
        dueIso,
        raceRound: targetRound,
        resolved: 'PENDING',
      };
      state.pendingObligations.push(obligation);
      addInboxEmail(state, {
        from: sponsor.name,
        role: 'Sponsorship Obligation',
        subject: `PR Obligation Due Today · ${sponsor.obligationTitle}`,
        body: `${sponsor.name} menjadwalkan "${sponsor.obligationTitle}" hari ini sebelum GP berikutnya. Hadir untuk bonus $${(sponsor.obligationPayUsd / 1000).toFixed(0)}k & +2 Reputasi, atau Lewati untuk istirahat pembalap.`,
        tag: 'SPONSOR',
      });
    }
  }
}
function monthlyPayroll(state: CareerStateV2) {
  const month = syncCashflow(state);
  if (month.payrollUsd) return 0;
  let exempt = 0;
  let capped = 0;
  for (const id of new Set(Object.values(state.activeSeats))) {
    if (id) exempt += getDriverDbById(id)?.salaryM ?? 0;
  }
  for (const id of new Set(Object.values(state.carEngineers))) {
    if (id) exempt += state.staffRecords[id]?.salaryM ?? getCarEngineerById(id)?.salaryM ?? 0;
  }
  for (const id of new Set(Object.values(state.raceEngineers))) {
    if (id) capped += state.staffRecords[id]?.salaryM ?? getRaceEngineerById(id)?.salaryM ?? 0;
  }
  const head = state.powertrainProgram.headOfPowertrainId;
  if (head) capped += state.staffRecords[head]?.salaryM ?? POWERTRAIN_HEADS_DATABASE.find(h => h.id === head)?.salaryM ?? 0;
  const capPay = Math.round(capped * 1e6 / 12);
  const exemptPay = Math.round(exempt * 1e6 / 12);
  month.payrollUsd = capPay + exemptPay;
  recordExpenditure(state, capPay, 'OPERATIONS', true);
  recordExpenditure(state, exemptPay, 'OPERATIONS', false);
  for (const facility of Object.values(state.facilities)) {
    if (facility.lvl > 0) recordExpenditure(state, facility.lvl * 10_000, 'FACILITY', facility.id !== 'hospitality');
  }
  return month.payrollUsd;
}

export function advanceOneDay(state: CareerStateV2): DayAdvanceResult {
  syncCashflow(state);
  // V3-13: jaga dilema paddock & launch concept tetap sinkron setiap tick harian.
  ensurePaddockEvents(state);
  const prevDate = state.currentDateIso;
  const dateIso = addDaysIso(prevDate, 1);
  state.currentDateIso = dateIso;
  const expires = Date.parse(dateIso) - 365 * 86_400_000;
  for (const [id, points] of Object.entries(state.penaltyPoints)) {
    state.penaltyPoints[id] = points.filter(p => Date.parse(p.dateIso) > expires);
  }

  const events: string[] = [];
  const stopReasons: string[] = [];
  const payment = settleConcorde(state);
  if (dateIso.endsWith('-01')) {
    const payroll = monthlyPayroll(state);
    if (payroll) events.push(`PAYROLL · −$${payroll.toLocaleString('en-US')}`);
  }
  const debit = settleBankLoan(state);
  if (debit) events.push(`Cicilan bank · −$${debit.toLocaleString('en-US')}${state.bankLoan ? '' : ' · Lunas'}`);
  if (payment > 0) {
    events.push(`Concorde · ${state.concorde.paidMonths}/10 · +$${payment.toLocaleString('en-US')}`);
  }
  let rdCompleted = 0;
  let mfgCompleted = 0;
  let scoutsCompleted = 0;
  let obligationsDue = 0;

  // 1. ATR Period Check (6 periods/year ~60 days, allocation resets on 1 Jan & 1 Jul via period boundaries)
  const atrInfo = getAtrPeriodInfo(dateIso);
  if (
    atrInfo.periodIndex !== state.atrState.periodIndex ||
    atrInfo.periodStartIso !== state.atrState.periodStartIso
  ) {
    const { periodIndex, periodStartIso } = atrInfo;
    if (periodIndex === 1 || periodIndex === 4) {
      // January uses the previous WCC order saved before team points were cleared.
      const previousRank = periodIndex === 1 && state.seasonHistory.length
        ? state.pitGarageOrder.indexOf(state.playerTeamId) + 1 : 0;
      state.atrState = buildAtrPeriodState(periodIndex, periodStartIso, previousRank || getConstructorRank(state), state.capSanction);
    } else {
      const atr = state.atrState;
      state.atrState = { ...atr, periodIndex, periodStartIso, lastResetIso: periodStartIso,
        remainingWtRuns: atr.totalWtRuns, remainingCfdRuns: atr.totalCfdRuns };
    }
    events.push(
      `ATR PERIOD ${atrInfo.periodIndex} START · Allocation ${state.atrState.allocationPct}% (${state.atrState.totalWtRuns} WT / ${state.atrState.totalCfdRuns} CFD)`,
    );
    stopReasons.push('atrPeriod');
  }

  // 2. FIA Summer Shutdown (3–16 Aug): R&D projects & manufacturing freeze
  const prevShutdown = isSummerShutdown(prevDate);
  const shutdown = isSummerShutdown(dateIso);
  if (shutdown && !prevShutdown) {
    events.push('FIA SUMMER SHUTDOWN START · R&D & Manufacturing Frozen until 16 Aug');
    stopReasons.push('summerShutdownStart');
  } else if (!shutdown && prevShutdown) {
    events.push('FIA SUMMER SHUTDOWN END · R&D & Manufacturing Resume');
    stopReasons.push('summerShutdownEnd');
  }

  // 3. R&D & Manufacturing progress (frozen during summer shutdown)
  if (!shutdown) {
    for (const project of state.activeRdProjects) {
      project.daysRemaining = Math.max(0, project.daysRemaining - 1);
    }
    const doneProjects = state.activeRdProjects.filter((p) => p.daysRemaining <= 0);
    if (doneProjects.length > 0) {
      state.activeRdProjects = state.activeRdProjects.filter((p) => p.daysRemaining > 0);
      for (const project of doneProjects) {
        events.push(completeRdProject(state, project));
        rdCompleted++;
      }
      stopReasons.push('rdComplete');
    }

    for (const order of state.manufacturingQueue) {
      order.daysRemaining = Math.max(0, order.daysRemaining - 1);
    }
    const doneOrders = state.manufacturingQueue.filter((o) => o.daysRemaining <= 0);
    if (doneOrders.length > 0) {
      state.manufacturingQueue = state.manufacturingQueue.filter((o) => o.daysRemaining > 0);
      for (const order of doneOrders) {
        state.warehouseStock[order.blueprintId] = (state.warehouseStock[order.blueprintId] ?? 0) + order.units;
        const bp = state.partBlueprints.find((b) => b.id === order.blueprintId);
        const meta = bp ? PART_TYPE_META[bp.partType] : null;
        addInboxEmail(state, {
          from: 'Manufacturing · Factory',
          role: 'Production',
          subject: `Manufacturing Complete · ${meta?.label ?? 'Part'} x${order.units}`,
          body: `${order.units} unit ${meta?.label ?? order.partType}${bp ? ` (Spec v${bp.specVersion})` : ''} telah masuk gudang dan siap dipasang ke Car #1 / Car #2.`,
          tag: 'R&D',
        });
        events.push(`MANUFACTURING COMPLETE · ${meta?.label ?? order.partType} x${order.units} in warehouse`);
        mfgCompleted++;
      }
      stopReasons.push('mfgComplete');
    }
  }

  // 4. Gardening Leave & Scouting keep running even during shutdown
  for (const entry of state.gardeningLeaveQueue) {
    entry.daysRemaining = Math.max(0, entry.daysRemaining - 1);
  }
  const finishedLeave = state.gardeningLeaveQueue.filter((e) => e.daysRemaining <= 0);
  if (finishedLeave.length > 0) {
    state.gardeningLeaveQueue = state.gardeningLeaveQueue.filter((e) => e.daysRemaining > 0);
    for (const entry of finishedLeave) {
      events.push(completeGardeningLeave(state, entry));
    }
    stopReasons.push('gardeningLeaveComplete');
  }

  for (const scout of state.activeScouts) {
    scout.daysRemaining = Math.max(0, scout.daysRemaining - 1);
  }
  const doneScouts = state.activeScouts.filter((s) => s.daysRemaining <= 0);
  if (doneScouts.length > 0) {
    state.activeScouts = state.activeScouts.filter((s) => s.daysRemaining > 0);
    for (const scout of doneScouts) {
      let revealedOvr = 65;
      if (scout.targetKind === 'DRIVER') {
        const db = getDriverDbById(scout.targetId);
        const prog = getDriverProgress(state, scout.targetId);
        revealedOvr = prog?.ovr ?? db?.ovr ?? 65;
      } else if (scout.targetKind === 'CAR_ENGINEER') {
        revealedOvr = getCarEngineerById(scout.targetId)?.ovr ?? 65;
      } else {
        revealedOvr = getRaceEngineerById(scout.targetId)?.ovr ?? 65;
      }
      state.scoutingReports[scoutKey(scout.targetKind, scout.targetId)] = {
        targetId: scout.targetId,
        targetKind: scout.targetKind,
        complete: true,
        scoutedIso: dateIso,
        revealedOvr,
      };
      addInboxEmail(state, {
        from: 'Scouting Department',
        role: 'Talent Identification',
        subject: `Scout Report Ready · ${scout.targetId}`,
        body: `Laporan scouting lengkap untuk ${scout.targetId}. Rating asli: OVR ${revealedOvr}. Buka tab Drivers / Staff untuk menegosiasikan kontrak.`,
        tag: 'SCOUT',
      });
      events.push(`SCOUT COMPLETE · ${scout.targetId} (OVR ${revealedOvr})`);
      scoutsCompleted++;
    }
    stopReasons.push('scoutComplete');
  }
  // 5. Sponsor PR obligations (due today = Smart Stop; overdue auto-expire)
  scheduleSponsorObligations(state);
  for (const ob of state.pendingObligations) {
    if (ob.resolved !== 'PENDING') continue;
    if (ob.dueIso === dateIso) {
      obligationsDue++;
      stopReasons.push('obligationDue');
      events.push(`PR OBLIGATION DUE · ${ob.title}`);
    } else if (ob.dueIso < dateIso) {
      ob.resolved = 'EXPIRED';
      adjustTeamReputation(state, -3);
      events.push(`PR OBLIGATION MISSED · ${ob.title} (-3 Reputation)`);
    }
  }


  if (new Date(dateIso).getUTCDay() === 1) {
    const lastTraining = state.lastTrainingDate;
    trainWeekly(state);
    if (state.lastTrainingDate !== lastTraining) wearFacility(state, 'raceSimulator', 2);
    events.push('TRAINING · Driver & engineer workshops');
    // TASK-21: jadwal latihan mingguan kru pit (Speed/Consistency/Rest) + fatigue triple-header.
    for (const line of applyPitCrewWeeklyTraining(state, dateIso, shutdown)) events.push(line);
  }
  // 7. TASK-22: AI Team Principal — cicilan Concorde internal tiap tgl 1 (Mar–Des) + keputusan
  // mingguan per tim AI (Design/RUSH, fasilitas, poaching, Board Panic, grey-area, bidding war).
  // (Legacy passive `progressRivalAiDevelopment` dihapus agar rival tidak mendapat double-growth.)
  for (const line of advanceAiTeamPrincipals(state, dateIso, shutdown)) events.push(line);

  // 7c. TASK-23: FIA Regulation Vote — 1–2 proposal paruh musim (ronde ≥ 12) + penutupan voting.
  const regOpened = openMidSeasonRegulationProposals(state, dateIso);
  for (const line of regOpened) events.push(line);
  if (regOpened.length > 0) stopReasons.push('regulationVoteOpen');
  const regResolved = resolveOpenRegulationProposals(state, dateIso);
  for (const line of regResolved) events.push(line);
  if (regResolved.length > 0) stopReasons.push('regulationVoteResult');

  // 8. Arrival at Race Weekend
  if (!state.raceCompletedThisRound && getDaysUntilRace(state) === 0) {
    if (isLaunchConceptPending(state) && applyLaunchConcept(state, 'BALANCED')) {
      events.push('CAR LAUNCH CONCEPT · Balanced (auto)');
    }
    const freight = chargeRaceFreight(state);
    if (freight) events.push(`FREIGHT · −$${freight.toLocaleString('en-US')}`);
    events.push('RACE WEEKEND · Paddock gates open');
    stopReasons.push('raceWeekend');
  }

  // 8a. V3-13: Next-Year Car Launch Concept — wajib pilih sebelum Pre-Season Testing (H-3 s.d. H-1).
  const launchDays = getDaysUntilRace(state);
  if (isLaunchConceptPending(state) && launchDays > 0 && launchDays <= PRE_SEASON_TESTING_DAYS) {
    events.push(`CAR LAUNCH CONCEPT · pilih arah desain sebelum Pre-Season Testing (H-${launchDays})`);
    stopReasons.push('carLaunchConcept');
  }

  // 8b. TASK-24: Pre-Season Testing 3 hari Bahrain (toggle ON) — stop di H-3, H-2, H-1 GP pembuka
  //     supaya pemain bisa memilih program hari itu (Aero Correlation / Long-Run Tyre / PU Check / Glory Run).
  const preSeason = preSeasonTestDay(state);
  if (preSeason && !preSeason.done) {
    events.push(`PRE-SEASON TESTING · Day ${preSeason.day}/${PRE_SEASON_TESTING_DAYS} · Bahrain (H-${preSeason.daysUntilRace})`);
    stopReasons.push('preSeasonTesting');
  }

  // 9. V4-14: Eureka, prototipe rahasia, Hunt Loophole & tenggat Spy Photographer. Paling akhir
  //    supaya alasan stop lain (race weekend, launch, testing) tetap didahulukan.
  const grey = tickGreyAreaDaily(state, { rdCompleted: rdCompleted > 0, shutdown });
  for (const line of grey.events) events.push(line);
  for (const reason of grey.stopReasons) stopReasons.push(reason);

  return { dateIso, events, stopReasons, shutdown, rdCompleted, mfgCompleted, scoutsCompleted, obligationsDue };
}

export interface ContinueDaysResult {
  daysAdvanced: number;
  dateIso: string;
  daysUntilRace: number;
  stoppedReason: string;
  events: string[];
}

/**
 * Advances day by day (Smart Stop): stops immediately on Race Weekend arrival,
 * completed R&D/manufacturing, completed scouting, contract waiting response,
 * PR obligation due, or ATR / Summer Shutdown boundary events.
 */
export function continueDays(state: CareerStateV2, maxDays = 7): ContinueDaysResult {
  const events: string[] = [];
  let daysAdvanced = 0;
  let stoppedReason = 'maxDays';

  if (!state.raceCompletedThisRound && getDaysUntilRace(state) === 0) {
    return {
      daysAdvanced: 0,
      dateIso: state.currentDateIso,
      daysUntilRace: 0,
      stoppedReason: 'raceWeekend',
      events: ['RACE WEEKEND · Paddock gates open'],
    };
  }

  for (let i = 0; i < Math.max(1, maxDays); i++) {
    const res = advanceOneDay(state);
    daysAdvanced++;
    for (const ev of res.events) events.push(ev);
    const hasPendingOffer = state.negotiations.some(
      (n) => (n.status === 'PENDING' || n.status === 'COUNTERED') && n.createdIso === res.dateIso,
    );
    if (hasPendingOffer) res.stopReasons.push('negotiationPending');
    if (res.stopReasons.length > 0) {
      stoppedReason = res.stopReasons[0];
      break;
    }
    if (!state.raceCompletedThisRound && getDaysUntilRace(state) === 0) {
      stoppedReason = 'raceWeekend';
      break;
    }
  }

  return {
    daysAdvanced,
    dateIso: state.currentDateIso,
    daysUntilRace: getDaysUntilRace(state),
    stoppedReason,
    events,
  };
}

