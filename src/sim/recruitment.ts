import { contractTerms, refusal } from './negotiationEngine';
import {
  getDriverDbById,
  type DriverDbEntry,
  type DriverTier,
} from '../data/driversDatabase';
import {
  getCarEngineerById,
  getRaceEngineerById,
} from '../data/engineersDatabase';
import type { DriverState } from '../types';
import {
  addInboxEmail,
  affinityKey,
  clampNum,
  getDriverProgress,
  recordExpenditure,
  type ActiveScout,
  type CareerStateV2,
  type DriverNegotiation,
  type DriverProgressEntry,
  type NegotiationStatus,
  type OfferRole,
} from './careerState';
import { scoutKey } from './careerClock';
import { TEAMS_DATABASE } from '../data/teamsDatabase';

export type ScoutTargetKind = 'DRIVER' | 'CAR_ENGINEER' | 'RACE_ENGINEER';

export interface ActionResult {
  ok: boolean;
  message: string;
}

export interface ScoutStartResult extends ActionResult {
  scout?: ActiveScout;
}

export interface DisplayedDriverInfo {
  scouted: boolean;
  ovrText: string;
  potentialText: string;
  ovr?: number;
  potential?: number;
}

export interface DisplayedEngineerInfo {
  scouted: boolean;
  ovrText: string;
  ovr?: number;
}

export interface EligibilityResult {
  ok: boolean;
  reason: string;
}

export interface CreateNegotiationResult extends ActionResult {
  negotiation?: DriverNegotiation;
}

export interface ResolveNegotiationResult {
  ok: boolean;
  status: NegotiationStatus;
  message: string;
}

type AdaptiveNegotiation = DriverNegotiation & { performanceExitClause?: boolean };

export interface DriverOfferInput {
  performanceExitClause?: boolean;
  role: 'MAIN' | 'RESERVE' | 'ACADEMY';
  seat?: 1 | 2;
  salaryM: number;
  years: number;
  signingBonusM: number;
  offerRole: OfferRole;
}

export interface ActiveDriverEntry {
  id: string;
  code: string;
  fullName: string;
  nationality: string;
  age: number;
  tier: DriverTier;
  currentSeries: string;
  currentTeamShort: string | null;
  academy: string | null;
  number: number;
  marketability: number;
  potential: number;
  salaryM: number;
  contractEndYear: number;
  buyoutM: number;
  ovr: number;
  pace: number;
  racecraft: number;
  smoothness: number;
  superLicencePts: number;
  feederPts: number;
  db: DriverDbEntry;
}

// ===== Scouting durations & capacity =====
export function getScoutDurationDays(targetKind: ScoutTargetKind, driverTier?: DriverTier): number {
  if (targetKind !== 'DRIVER') return 6;
  switch (driverTier) {
    case 'F1':
    case 'F1_RESERVE':
      return 5;
    case 'F2':
      return 8;
    case 'F3':
      return 11;
    case 'F4':
    case 'F1_ACADEMY':
      return 14;
    default:
      return 14;
  }
}

function scoutCapacity(state: CareerStateV2): number {
  return Math.max(1, state.facilities.scouting.lvl);
}

export function getMaxAcademySlots(state: CareerStateV2): number {
  return Math.min(6, state.facilities.scouting.lvl + 2);
}

function hasScoutReport(state: CareerStateV2, kind: ScoutTargetKind, targetId: string): boolean {
  return Boolean(state.scoutingReports[scoutKey(kind, targetId)]?.complete);
}

// ===== Fog-of-War helpers =====
export function isDriverScouted(state: CareerStateV2, driverId: string): boolean {
  const db = getDriverDbById(driverId);
  if (!db) return false;
  if (db.tier === 'F1') return true;
  return hasScoutReport(state, 'DRIVER', driverId);
}

export function isCarEngineerScouted(state: CareerStateV2, engineerId: string): boolean {
  const eng = getCarEngineerById(engineerId);
  if (!eng) return false;
  if ((state.staffRecords[engineerId]?.employer ?? eng.currentTeamShort) === state.playerTeamId ||
    Object.values(state.carEngineers).includes(engineerId)) return true;
  return hasScoutReport(state, 'CAR_ENGINEER', engineerId);
}

export function isRaceEngineerScouted(state: CareerStateV2, engineerId: string): boolean {
  const eng = getRaceEngineerById(engineerId);
  if (!eng) return false;
  if ((state.staffRecords[engineerId]?.employer ?? eng.currentTeamShort) === state.playerTeamId ||
    Object.values(state.raceEngineers).includes(engineerId)) return true;
  return hasScoutReport(state, 'RACE_ENGINEER', engineerId);
}

export function getDisplayedDriverInfo(state: CareerStateV2, driverId: string): DisplayedDriverInfo {
  const db = getDriverDbById(driverId);
  if (!db) return { scouted: false, ovrText: '—', potentialText: '?' };
  if (!isDriverScouted(state, driverId)) {
    return { scouted: false, ovrText: '64–72?', potentialText: '?' };
  }
  const prog = getDriverProgress(state, driverId);
  return {
    scouted: true,
    ovrText: String(prog.ovr),
    potentialText: String(db.potential),
    ovr: prog.ovr,
    potential: db.potential,
  };
}

export function getDisplayedCarEngineer(state: CareerStateV2, engineerId: string): DisplayedEngineerInfo {
  const eng = getCarEngineerById(engineerId);
  if (!eng) return { scouted: false, ovrText: '??' };
  if (!isCarEngineerScouted(state, engineerId)) return { scouted: false, ovrText: '??' };
  return { scouted: true, ovrText: String(eng.ovr), ovr: eng.ovr };
}

export function getDisplayedRaceEngineer(state: CareerStateV2, engineerId: string): DisplayedEngineerInfo {
  const eng = getRaceEngineerById(engineerId);
  if (!eng) return { scouted: false, ovrText: '??' };
  if (!isRaceEngineerScouted(state, engineerId)) return { scouted: false, ovrText: '??' };
  return { scouted: true, ovrText: String(eng.ovr), ovr: eng.ovr };
}

// ===== Scouting actions =====
export function startScoutDriver(state: CareerStateV2, driverId: string): ScoutStartResult {
  const db = getDriverDbById(driverId);
  if (!db) return { ok: false, message: `Pembalap tidak dikenal: ${driverId}` };
  if (isDriverScouted(state, driverId)) {
    return { ok: false, message: `${db.fullName} sudah diketahui penuh — tidak perlu scout.` };
  }
  if (state.activeScouts.some((s) => s.targetKind === 'DRIVER' && s.targetId === driverId)) {
    return { ok: false, message: `Scout untuk ${db.fullName} sedang berjalan.` };
  }
  const cap = scoutCapacity(state);
  if (state.activeScouts.length >= cap) {
    return {
      ok: false,
      message: `Kapasitas scouting penuh (${state.activeScouts.length}/${cap}). Upgrade Operations & Scouting.`,
    };
  }
  const totalDays = getScoutDurationDays('DRIVER', db.tier);
  const scout: ActiveScout = {
    id: `scout_${state.nextMailId++}`,
    targetId: driverId,
    targetKind: 'DRIVER',
    daysRemaining: totalDays,
    totalDays,
    startedIso: state.currentDateIso,
  };
  state.activeScouts.push(scout);
  addInboxEmail(state, {
    from: 'Scouting Department',
    role: 'Talent Identification',
    subject: `Scout Dispatched · ${db.fullName}`,
    body: `Tim scouting dikirim untuk mengevaluasi ${db.fullName} (${db.code}, ${db.tier}). Estimasi laporan selesai: ${totalDays} hari.`,
    tag: 'SCOUT',
  });
  return { ok: true, message: `Scout dikirim untuk ${db.fullName} (${totalDays} hari).`, scout };
}

export function startScoutEngineer(
  state: CareerStateV2,
  engineerId: string,
  kind: 'CAR_ENGINEER' | 'RACE_ENGINEER',
): ScoutStartResult {
  const carEng = kind === 'CAR_ENGINEER' ? getCarEngineerById(engineerId) : undefined;
  const raceEng = kind === 'RACE_ENGINEER' ? getRaceEngineerById(engineerId) : undefined;
  const name = carEng?.fullName ?? raceEng?.fullName;
  if (!name) return { ok: false, message: `Engineer tidak dikenal: ${engineerId}` };
  const already = kind === 'CAR_ENGINEER' ? isCarEngineerScouted(state, engineerId) : isRaceEngineerScouted(state, engineerId);
  if (already) return { ok: false, message: `${name} sudah diketahui penuh — tidak perlu scout.` };
  if (state.activeScouts.some((s) => s.targetKind === kind && s.targetId === engineerId)) {
    return { ok: false, message: `Scout untuk ${name} sedang berjalan.` };
  }
  const cap = scoutCapacity(state);
  if (state.activeScouts.length >= cap) {
    return {
      ok: false,
      message: `Kapasitas scouting penuh (${state.activeScouts.length}/${cap}). Upgrade Operations & Scouting.`,
    };
  }
  const totalDays = getScoutDurationDays(kind);
  const scout: ActiveScout = {
    id: `scout_${state.nextMailId++}`,
    targetId: engineerId,
    targetKind: kind,
    daysRemaining: totalDays,
    totalDays,
    startedIso: state.currentDateIso,
  };
  state.activeScouts.push(scout);
  addInboxEmail(state, {
    from: 'Scouting Department',
    role: 'Talent Identification',
    subject: `Engineer Scout Dispatched · ${name}`,
    body: `Scouting engineer ${name} dimulai. Estimasi laporan: ${totalDays} hari.`,
    tag: 'SCOUT',
  });
  return { ok: true, message: `Scout engineer dikirim untuk ${name} (${totalDays} hari).`, scout };
}

// ===== FIA seat eligibility =====
const loanLock = 'Kontrak pinjaman F1 masih berjalan atau sudah disepakati.';

export function academySlotsUsed(state: CareerStateV2) {
  return state.academyDriverIds.length + state.driverLoans.filter(l => l.season === state.seasonYear).length;
}

export function academyLoanOffer(state: CareerStateV2, driverId: string) {
  const season = state.seasonYear + Number(state.currentRound !== 1 || state.raceCompletedThisRound || state.sprintCompletedThisRound);
  const team = TEAMS_DATABASE.filter(t => t.short !== state.playerTeamId)
    .sort((a,b) => a.rating - b.rating).slice(0, 3)
    .find(t => !state.driverLoans.some(l => l.season === season && l.team === t.short))?.short;
  const subsidyUsd = Math.round(computeExpectedSalary(state, driverId, 'MAIN', 'EQUAL') * 500_000);
  const eligible = canSignMainSeat(state, driverId);
  const { car1DriverId, car2DriverId } = state.activeSeats;
  const reason = !eligible.ok ? eligible.reason
    : !state.academyDriverIds.includes(driverId) || Object.values(state.activeSeats).includes(driverId)
      ? 'Khusus pembalap Junior Academy.'
    : !car1DriverId || !car2DriverId || car1DriverId === car2DriverId ? 'Isi kedua kursi utama terlebih dahulu.'
    : !team ? 'Semua kursi pinjaman penuh.'
    : state.balanceUsd < subsidyUsd ? 'Kas tidak cukup untuk subsidi gaji.' : '';
  return { season, team, subsidyUsd, reason };
}

export function loanAcademyDriver(state: CareerStateV2, driverId: string): ActionResult {
  const { season, team, subsidyUsd, reason } = academyLoanOffer(state, driverId);
  if (reason || !team) return { ok: false, message: reason };
  recordExpenditure(state, subsidyUsd, 'DRIVER_SALARY', false);
  state.driverLoans.push({ driverId, team, season, subsidyUsd });
  if (season === state.seasonYear) state.academyDriverIds = state.academyDriverIds.filter(id => id !== driverId);
  return { ok: true, message: `Pinjaman ke ${team} · musim ${season}. Kembali ke akademi pada ${season + 1}.` };
}

function hasLoan(state: CareerStateV2, id: string) {
  return state.driverLoans.some(l => l.driverId === id);
}

export function canSignMainSeat(state: CareerStateV2, driverId: string): EligibilityResult {
  if (hasLoan(state, driverId)) return { ok: false, reason: loanLock };
  const db = getDriverDbById(driverId);
  if (!db) return { ok: false, reason: `Pembalap tidak dikenal: ${driverId}` };
  const prog = getDriverProgress(state, driverId);
  if (prog.superLicencePts < 40) {
    return {
      ok: false,
      reason: `FIA Super Licence ${prog.superLicencePts}/40 poin — butuh minimal 40 poin untuk kursi utama F1.`,
    };
  }
  if (prog.age < 18) {
    return { ok: false, reason: `Usia ${prog.age} tahun — syarat minimum kursi utama F1 adalah 18 tahun.` };
  }
  return { ok: true, reason: `Memenuhi syarat FIA Super Licence (${prog.superLicencePts} pts, usia ${prog.age}).` };
}

export function canSignReserve(state: CareerStateV2, driverId: string): EligibilityResult {
  if (hasLoan(state, driverId)) return { ok: false, reason: loanLock };
  const db = getDriverDbById(driverId);
  if (!db) return { ok: false, reason: `Pembalap tidak dikenal: ${driverId}` };
  const prog = getDriverProgress(state, driverId);
  const allowedTiers: DriverTier[] = ['F3', 'F2', 'F1_RESERVE', 'F1'];
  if (!allowedTiers.includes(db.tier)) {
    return { ok: false, reason: `Tier ${db.tier} belum memenuhi syarat Reserve Driver (minimal F3/F2/F1 Reserve/F1).` };
  }
  if (prog.age < 17) return { ok: false, reason: `Usia ${prog.age} tahun — minimum Reserve Driver 17 tahun.` };
  return { ok: true, reason: `Layak sebagai Reserve Driver (${db.tier}, usia ${prog.age}).` };
}

export function canJoinAcademy(state: CareerStateV2, driverId: string): EligibilityResult {
  if (hasLoan(state, driverId)) return { ok: false, reason: loanLock };
  const db = getDriverDbById(driverId);
  if (!db) return { ok: false, reason: `Pembalap tidak dikenal: ${driverId}` };
  if (state.academyDriverIds.includes(driverId)) {
    return { ok: false, reason: `${db.fullName} sudah berada di Junior Academy.` };
  }
  const allowedTiers: DriverTier[] = ['F4', 'F1_ACADEMY', 'F3', 'F2'];
  if (!allowedTiers.includes(db.tier)) {
    return { ok: false, reason: `Tier ${db.tier} di luar cakupan Junior Academy (F4/F1 Academy/F3/F2).` };
  }
  const prog = getDriverProgress(state, driverId);
  if (prog.age > 22) return { ok: false, reason: `Usia ${prog.age} tahun — batas Junior Academy 22 tahun.` };
  const maxSlots = getMaxAcademySlots(state);
  if (academySlotsUsed(state) >= maxSlots) {
    return { ok: false, reason: `Slot Junior Academy penuh (${state.academyDriverIds.length}/${maxSlots}).` };
  }
  return { ok: true, reason: `Layak masuk Junior Academy (${db.tier}, usia ${prog.age}).` };
}

// ===== Main seat swap =====
export function swapTeamDriver(state: CareerStateV2, seat: 1 | 2, driverId: string): ActionResult {
  const db = getDriverDbById(driverId);
  if (!db) return { ok: false, message: `Pembalap tidak dikenal: ${driverId}` };
  const elig = canSignMainSeat(state, driverId);
  if (!elig.ok) return { ok: false, message: elig.reason };
  const currentId = seat === 1 ? state.activeSeats.car1DriverId : state.activeSeats.car2DriverId;
  const otherId = seat === 1 ? state.activeSeats.car2DriverId : state.activeSeats.car1DriverId;
  if (currentId === driverId) return { ok: false, message: `${db.fullName} sudah menempati Car #${seat}.` };
  if (otherId === driverId) return { ok: false, message: `${db.fullName} masih menempati mobil satunya.` };

  if (seat === 1) state.activeSeats.car1DriverId = driverId;
  else state.activeSeats.car2DriverId = driverId;
  if (state.activeSeats.reserveDriverId === driverId) state.activeSeats.reserveDriverId = null;
  state.academyDriverIds = state.academyDriverIds.filter((id) => id !== driverId);

  const engId = seat === 1 ? state.raceEngineers.car1EngineerId : state.raceEngineers.car2EngineerId;
  const eng = getRaceEngineerById(engId);
  const baseAffinity = eng?.baseAffinityDrivers[db.code] ?? 42;
  state.driverEngineerAffinity[affinityKey(driverId, engId)] = baseAffinity;

  addInboxEmail(state, {
    from: 'Team Principal Office',
    role: 'Driver Line-up',
    subject: `Kursi Utama Car #${seat} · ${db.fullName}`,
    body: `${db.fullName} (${db.code}) resmi mengisi kursi utama Car #${seat}. Affinity awal dengan Race Engineer ${eng?.fullName ?? engId}: ${baseAffinity}%.`,
    tag: 'CONTRACT',
  });
  return { ok: true, message: `${db.fullName} resmi membalap di Car #${seat}.` };
}

// ===== Driver contract negotiations =====
function computeExpectedSalary(state: CareerStateV2, driverId: string, role: 'MAIN' | 'RESERVE' | 'ACADEMY', offerRole: OfferRole): number {
  const db = getDriverDbById(driverId);
  if (!db) return 0;
  if (state.regen?.retired[driverId]) return 0;
  return contractTerms(state, db, role, offerRole).salaryM;
}

/** Reference salary the driver's camp expects for a given role / contract status. */
export function getExpectedDriverSalary(
  state: CareerStateV2,
  driverId: string,
  role: 'MAIN' | 'RESERVE' | 'ACADEMY',
  offerRole: OfferRole,
): number {
  return computeExpectedSalary(state, driverId, role, offerRole);
}

export function createDriverNegotiation(
  state: CareerStateV2,
  driverId: string,
  offer: DriverOfferInput,
): CreateNegotiationResult {
  const db = getDriverDbById(driverId);
  if (!db) return { ok: false, message: `Pembalap tidak dikenal: ${driverId}` };
  if (state.regen?.retired[driverId]) return { ok: false, message: 'Pembalap sudah pensiun.' };
  if (offer.role === 'MAIN') {
    if (offer.seat !== 1 && offer.seat !== 2) {
      return { ok: false, message: 'Pilih kursi utama Car #1 atau Car #2.' };
    }
    const elig = canSignMainSeat(state, driverId);
    if (!elig.ok) return { ok: false, message: elig.reason };
  } else if (offer.role === 'RESERVE') {
    const elig = canSignReserve(state, driverId);
    if (!elig.ok) return { ok: false, message: elig.reason };
  } else {
    const elig = canJoinAcademy(state, driverId);
    if (!elig.ok) return { ok: false, message: elig.reason };
  }
  if (!Number.isFinite(offer.salaryM) || offer.salaryM <= 0) {
    return { ok: false, message: 'Gaji tahunan harus lebih dari 0.' };
  }
  const years = Math.round(offer.years);
  if (!Number.isFinite(years) || years < 1 || years > 4) {
    return { ok: false, message: 'Durasi kontrak harus 1–4 tahun.' };
  }
  if (!Number.isFinite(offer.signingBonusM) || offer.signingBonusM < 0) {
    return { ok: false, message: 'Signing bonus tidak valid.' };
  }

  const existing: AdaptiveNegotiation | undefined = state.negotiations.find((n) => n.driverId === driverId);
  if (existing) {
    if (existing.status === 'PENDING' || existing.status === 'COUNTERED') {
      existing.role = offer.role;
      existing.seat = offer.role === 'MAIN' ? offer.seat : undefined;
      existing.offerSalaryM = Number(offer.salaryM.toFixed(2));
      existing.offerYears = years;
      existing.signingBonusM = Number(offer.signingBonusM.toFixed(2));
      existing.offerRole = offer.offerRole;
      existing.performanceExitClause = offer.performanceExitClause === true;
      existing.status = 'PENDING';
      existing.feedback = 'Tawaran revisi dikirim ke manajemen pembalap.';
      return { ok: true, message: `Revisi tawaran untuk ${db.fullName} dikirim.`, negotiation: existing };
    }
    if (existing.status === 'ACCEPTED') {
      return { ok: false, message: `${db.fullName} sudah menyetujui kontrak.` };
    }
    return { ok: false, message: `Pembicaraan dengan ${db.fullName} sudah ditutup (${existing.status}).` };
  }

  const negotiation: AdaptiveNegotiation = {
    performanceExitClause: offer.performanceExitClause === true,
    id: `neg_${state.nextMailId++}`,
    driverId,
    role: offer.role,
    seat: offer.role === 'MAIN' ? offer.seat : undefined,
    offerSalaryM: Number(offer.salaryM.toFixed(2)),
    offerYears: years,
    signingBonusM: Number(offer.signingBonusM.toFixed(2)),
    offerRole: offer.offerRole,
    countersRemaining: 3,
    status: 'PENDING',
    feedback: `Tawaran awal dikirim ke ${db.fullName}.`,
    createdIso: state.currentDateIso,
  };
  state.negotiations.push(negotiation);
  return { ok: true, message: `Negosiasi dimulai dengan ${db.fullName}.`, negotiation };
}

export function resolveDriverNegotiation(
  state: CareerStateV2,
  negotiationId: string,
  _drivers?: DriverState[],
): ResolveNegotiationResult {
  const neg = state.negotiations.find((n) => n.id === negotiationId);
  if (!neg) return { ok: false, status: 'CLOSED', message: 'Negosiasi tidak ditemukan.' };
  if (neg.status === 'ACCEPTED' || neg.status === 'REJECTED' || neg.status === 'CLOSED') {
    return { ok: false, status: neg.status, message: `Negosiasi sudah ${neg.status}.` };
  }
  const db = getDriverDbById(neg.driverId);
  if (hasLoan(state, neg.driverId)) {
    neg.status = 'CLOSED';
    return { ok: false, status: neg.status, message: loanLock };
  }
  if (!db || state.regen?.retired[neg.driverId]) {
    neg.status = 'CLOSED';
    return { ok: false, status: neg.status, message: 'Pembalap tidak tersedia atau sudah pensiun.' };
  }

  const terms = contractTerms(state, db, neg.role, neg.offerRole, neg.seat);
  const performanceExitClause = (neg as AdaptiveNegotiation).performanceExitClause;
  const reason = refusal(terms, { salaryM: neg.offerSalaryM, performanceExitClause }, neg.signingBonusM, neg.offerYears);
  if (!reason) {
    const isFromRivalF1 = db.currentTeamShort !== null && db.currentTeamShort !== state.playerTeamId;
    const buyoutUsd = isFromRivalF1 ? Math.round(db.buyoutM * 1_000_000) : 0;
    const salaryBonusUsd = Math.round((neg.signingBonusM + neg.offerSalaryM) * 1_000_000);
    const totalUsd = salaryBonusUsd + buyoutUsd;
    if (state.balanceUsd < totalUsd) {
      const msg = `Dana tidak cukup: butuh $${(totalUsd / 1_000_000).toFixed(1)}M (gaji+bonus $${(
        salaryBonusUsd / 1_000_000
      ).toFixed(1)}M + buyout $${(buyoutUsd / 1_000_000).toFixed(1)}M).`;
      neg.feedback = msg;
      return { ok: false, status: neg.status, message: msg };
    }
    if (neg.role === 'MAIN') {
      const seat: 1 | 2 = neg.seat === 2 ? 2 : 1;
      const swapped = swapTeamDriver(state, seat, neg.driverId);
      if (!swapped.ok) {
        neg.feedback = swapped.message;
        return { ok: false, status: neg.status, message: swapped.message };
      }
    } else if (neg.role === 'RESERVE') {
      state.activeSeats.reserveDriverId = neg.driverId;
      state.academyDriverIds = state.academyDriverIds.filter((id) => id !== neg.driverId);
    } else {
      const maxSlots = getMaxAcademySlots(state);
      if (!state.academyDriverIds.includes(neg.driverId)) {
      if (academySlotsUsed(state) >= maxSlots) {
          const msg = `Slot Junior Academy penuh (${state.academyDriverIds.length}/${maxSlots}).`;
          neg.feedback = msg;
          return { ok: false, status: neg.status, message: msg };
        }
        state.academyDriverIds.push(neg.driverId);
      }
      if (state.activeSeats.reserveDriverId === neg.driverId) state.activeSeats.reserveDriverId = null;
    }
    if (salaryBonusUsd > 0) recordExpenditure(state, salaryBonusUsd, 'DRIVER_SALARY', false);
    if (buyoutUsd > 0) recordExpenditure(state, buyoutUsd, 'DRIVER_BUYOUT', false);

    neg.status = 'ACCEPTED';
    delete neg.counterSalaryM;
    delete neg.counterBonusM;
    neg.feedback = `Kontrak disepakati: $${neg.offerSalaryM.toFixed(1)}M/tahun × ${neg.offerYears} tahun + bonus $${neg.signingBonusM.toFixed(1)}M.${buyoutUsd > 0 ? ` Buyout $${(buyoutUsd / 1_000_000).toFixed(1)}M dibayarkan.` : ''}`;
    if (performanceExitClause) neg.feedback += ' ' + terms.clause;
    addInboxEmail(state, {
      from: 'Team Principal Office',
      role: 'Contract Desk',
      subject: `Contract Signed · ${db.fullName} (${neg.role})`,
      body: `${db.fullName} (${db.code}) menerima tawaran ${neg.role}. ${neg.feedback}`,
      tag: 'CONTRACT',
    });
    return { ok: true, status: 'ACCEPTED', message: `${db.fullName} MENYETUJUI kontrak. ${neg.feedback}` };
  }

  if (neg.countersRemaining > 0) {
    neg.countersRemaining -= 1;
    neg.status = 'COUNTERED';
    neg.counterSalaryM = terms.salaryM;
    neg.counterBonusM = 0;
    neg.feedback = reason;
    return { ok: false, status: 'COUNTERED', message: neg.feedback };
  }

  neg.status = 'REJECTED';
  neg.feedback = `${db.fullName} menolak tawaran dan menutup negosiasi. ${reason}`;
  addInboxEmail(state, {
    from: 'Team Principal Office',
    role: 'Contract Desk',
    subject: `Contract Talks Closed · ${db.fullName}`,
    body: neg.feedback,
    tag: 'CONTRACT',
  });
  return { ok: false, status: 'REJECTED', message: neg.feedback };
}

export function getActiveDriverEntry(state: CareerStateV2, driverId: string): ActiveDriverEntry | null {
  const db = getDriverDbById(driverId);
  if (!db) return null;
  const prog: DriverProgressEntry = getDriverProgress(state, driverId);
  return {
    id: db.id,
    code: db.code,
    fullName: db.fullName,
    nationality: db.nationality,
    age: prog.age,
    tier: db.tier,
    currentSeries: db.currentSeries,
    currentTeamShort: db.currentTeamShort,
    academy: db.academy,
    number: db.number,
    marketability: db.marketability,
    potential: db.potential,
    salaryM: db.salaryM,
    contractEndYear: db.contractEndYear,
    buyoutM: db.buyoutM,
    ovr: prog.ovr,
    pace: prog.pace,
    racecraft: prog.racecraft,
    smoothness: prog.smoothness,
    superLicencePts: prog.superLicencePts,
    feederPts: prog.feederPts,
    db,
  };
}

// ===== Junior Academy promotion =====
export function promoteFromAcademy(
  state: CareerStateV2,
  driverId: string,
  target: 'RESERVE' | 'MAIN',
  seat?: 1 | 2,
): ActionResult {
  if (!state.academyDriverIds.includes(driverId)) {
    return { ok: false, message: 'Pembalap tidak berada di Junior Academy.' };
  }
  const db = getDriverDbById(driverId);
  if (!db) return { ok: false, message: 'Pembalap tidak dikenal.' };
  if (target === 'MAIN') {
    if (seat !== 1 && seat !== 2) return { ok: false, message: 'Pilih kursi Car #1 atau Car #2.' };
    const swapped = swapTeamDriver(state, seat, driverId);
    if (!swapped.ok) return swapped;
    return { ok: true, message: `${db.fullName} dipromosikan dari akademi ke kursi utama Car #${seat}.` };
  }
  const elig = canSignReserve(state, driverId);
  if (!elig.ok) return { ok: false, message: elig.reason };
  state.academyDriverIds = state.academyDriverIds.filter((id) => id !== driverId);
  state.activeSeats.reserveDriverId = driverId;
  addInboxEmail(state, {
    from: 'Team Principal Office',
    role: 'Junior Programme',
    subject: `Academy Graduate → Reserve Driver · ${db.fullName}`,
    body: `${db.fullName} (${db.code}) dipromosikan dari Junior Academy menjadi Reserve Driver. Siap menjalankan sesi FP1 rookie.`,
    tag: 'CONTRACT',
  });
  return { ok: true, message: `${db.fullName} dipromosikan menjadi Reserve Driver.` };
}

// ===== Rookie FP1 duty =====
export function setFp1RookieDuty(state: CareerStateV2, idx: 0 | 1 | null): ActionResult {
  if (idx !== null && !state.activeSeats.reserveDriverId) {
    return { ok: false, message: 'Tidak ada Reserve Driver untuk sesi FP1 rookie.' };
  }
  state.fp1RookieDriverIdx = idx;
  if (idx === null) return { ok: true, message: 'Rookie FP1 duty dimatikan.' };
  const reserveDb = state.activeSeats.reserveDriverId
    ? getDriverDbById(state.activeSeats.reserveDriverId)
    : undefined;
  return {
    ok: true,
    message: `${reserveDb?.fullName ?? 'Reserve Driver'} akan mengambil alih Car #${idx + 1} di sesi FP1.`,
  };
}

/** Called once per race weekend when the player enters the weekend — grants the reserve driver FP1 mileage. */
export function processFp1RookieSession(state: CareerStateV2): ActionResult {
  const idx = state.fp1RookieDriverIdx;
  const reserveId = state.activeSeats.reserveDriverId;
  if (idx === null || !reserveId) return { ok: false, message: 'Tidak ada rookie FP1 duty aktif.' };
  if (state.fp1RookieProcessedRound === state.currentRound) {
    return { ok: false, message: 'Sesi FP1 rookie untuk round ini sudah diproses.' };
  }
  const prog = getDriverProgress(state, reserveId);
  prog.superLicencePts = clampNum(prog.superLicencePts + 2, 0, 60);
  state.rookieFp1Counts[idx] = (state.rookieFp1Counts[idx] ?? 0) + 1;
  state.fp1RookieProcessedRound = state.currentRound;
  const db = getDriverDbById(reserveId);
  addInboxEmail(state, {
    from: 'Sporting Director',
    role: 'Race Operations',
    subject: `FP1 Rookie Session Complete · ${db?.fullName ?? reserveId}`,
    body: `${db?.fullName ?? reserveId} menyelesaikan sesi FP1 di Car #${idx + 1} (Round ${state.currentRound}). Super Licence +2 → ${prog.superLicencePts}/60. Total rookie FP1: Car #1 ${state.rookieFp1Counts[0]}/2 · Car #2 ${state.rookieFp1Counts[1]}/2.`,
    tag: 'RACE',
  });
  return {
    ok: true,
    message: `FP1 rookie ${db?.fullName ?? reserveId} selesai · Super Licence ${prog.superLicencePts}/60 · Car #${idx + 1} rookie FP1 ${state.rookieFp1Counts[idx]}/2.`,
  };
}
