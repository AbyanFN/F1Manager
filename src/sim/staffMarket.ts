import { contractTerms, refusal, type ContractOffer } from './negotiationEngine';
import {
  getCarEngineerById,
  getRaceEngineerById,
  CAR_ENGINEERS_DATABASE,
  RACE_ENGINEERS_DATABASE,
  type CarEngineerDbEntry,
  type CarEngineerRole,
  type RaceEngineerDbEntry,
} from '../data/engineersDatabase';
import { getDriverDbById } from '../data/driversDatabase';
import { syncDevelopment } from './driverDevelopment';
import {
  addInboxEmail,
  affinityKey,
  clampNum,
  recordExpenditure,
  staffMoraleMultiplier,
  syncRosterContracts,
  type CareerStateV2,
  type GardeningLeaveEntry,
} from './careerState';

export interface HireEngineerResult {
  ok: boolean;
  message: string;
  gardeningLeaveDays: number;
}

export interface RaceEngineerRadioInfo {
  callsign: string;
  commSkill: number; // 0..1
  affinity: number; // 0..100
}

export interface CarEngineerRatingsAggregate {
  aero: number;
  chassis: number;
  cooling: number;
  suspension: number;
  manufacturing: number;
  research: number;
  count: number;
}

const CAR_ROLES: CarEngineerRole[] = ['TECHNICAL_DIRECTOR', 'HEAD_OF_AERO', 'CHIEF_DESIGNER'];

export function raceEngineerEffects(state: CareerStateV2, seat: number) {
  const id = seat === 0 ? state.raceEngineers.car1EngineerId : state.raceEngineers.car2EngineerId;
  const ratings = getRaceEngineerById(id)?.ratings;
  // V4-15: morale Race Engineer menggeser pitSync efektif (−5..10% / +3..5%).
  const pitSync = (ratings?.pitSync ?? 55) * staffMoraleMultiplier(state, [id]);
  const sync = clampNum((pitSync - 75) / 20, -1, 1);
  return {
    pitSeconds: -.12 * sync,
    fatigueFactor: 1 - .25 * sync,
    strategyError: clampNum((100 - (ratings?.strategyCalls ?? 50)) / 50, 0, 1),
  };
}

function recordStaffHire(state: CareerStateV2, id: string, salaryM: number, previous: string | null) {
  const r = state.staffRecords[id] ??= { teams: [], titles: [] };
  for (const team of [previous, state.playerTeamId]) if (team && !r.teams.includes(team)) r.teams.push(team);
  r.salaryM = salaryM;
  r.contractEndYear = state.contracts[id]?.endYear ?? state.seasonYear + 1;
  if (state.contracts[id]) state.contracts[id].salaryM = salaryM;
  r.employer = state.playerTeamId;
  state.staffMorale[id] ??= 75;
}

export function submitStaffBid(state: CareerStateV2, team: string, staffId: string, buyoutUsd: number) {
  const eng = getCarEngineerById(staffId) ?? getRaceEngineerById(staffId);
  const bidder = state.aiTeamPrincipals.teams[team];
  if (!eng || !bidder || !Number.isFinite(buyoutUsd) || buyoutUsd <= 0 || bidder.cashUsd < buyoutUsd || team === state.playerTeamId ||
    state.pendingPoachOffers.some(o => o.staffId === staffId) ||
    ![...Object.values(state.carEngineers), ...Object.values(state.raceEngineers)].includes(staffId)) return false;
  const salary = state.staffRecords[staffId]?.salaryM ?? eng.salaryM;
  const morale = state.staffMorale[staffId] ?? 70;
  const salaryM = Math.ceil(salary * (1.1 + (100 - morale) / 500) * 100) / 100;
  const mailId = `mail_${state.nextMailId}`;
  bidder.cashUsd -= buyoutUsd;
  state.pendingPoachOffers.push({ mailId, team, staffId, salaryM, buyoutUsd });
  state.staffMorale[staffId] = Math.max(0, morale - 5);
  addInboxEmail(state, { from: team, role: 'Team Principal', tag: 'CONTRACT',
    subject: `POACH ALERT · ${team} → ${eng.fullName}`,
    body: `Gaji $${salaryM.toFixed(2)}M/tahun · Buyout $${(buyoutUsd / 1e6).toFixed(2)}M` });
  return true;
}

export function resolveStaffBid(state: CareerStateV2, mailId: string, counter: boolean) {
  const offer = state.pendingPoachOffers.find(o => o.mailId === mailId);
  if (!offer) return 'Tawaran sudah ditutup.';
  const { staffId: id, salaryM, team, buyoutUsd } = offer;
  const carRole = CAR_ROLES.find(role => state.carEngineers[role] === id);
  const seat = (['car1EngineerId','car2EngineerId'] as const).find(k => state.raceEngineers[k] === id);
  const bidder = state.aiTeamPrincipals.teams[team];
  const eng = getCarEngineerById(id) ?? getRaceEngineerById(id);
  const active = !!eng && !!(carRole || seat);
  if (active && counter) {
    const extra = Math.max(0, Math.round((salaryM - (state.staffRecords[id]?.salaryM ?? eng.salaryM)) * 1e6));
    if (state.balanceUsd < extra) return 'Dana tidak cukup untuk counter-offer.';
    recordExpenditure(state, extra, carRole ? 'CAR_ENGINEER_SALARY' : 'RACE_ENGINEER_SALARY', !!seat);
    recordStaffHire(state, id, salaryM, eng.currentTeamShort);
    state.staffMorale[id] = Math.min(100, (state.staffMorale[id] ?? 70) + 15);
  } else if (active) {
    if (carRole) state.carEngineers[carRole] = '';
    if (seat) state.raceEngineers[seat] = '';
    state.balanceUsd += buyoutUsd;
    delete state.contracts[id];
    const r = state.staffRecords[id] ??= { teams: [], titles: [] };
    r.employer = team;
    r.salaryM = salaryM;
    for (const t of [state.playerTeamId, team]) if (!r.teams.includes(t)) r.teams.push(t);
  }
  if (bidder) {
    if (counter || !active) bidder.cashUsd += buyoutUsd;
    bidder.poachTargetIds = bidder.poachTargetIds.filter(target => target !== id);
  }
  state.pendingPoachOffers = state.pendingPoachOffers.filter(o => o.staffId !== id);
  const message = !active ? 'Staf sudah pindah.' : counter ? 'Counter-offer diterima.' : `Buyout diterima · ${team}`;
  const mail = state.inbox.find(m => m.id === mailId);
  if (mail) mail.body += ' · ' + message;
  return message;
}

function isCarEngineerOnStaff(state: CareerStateV2, engineerId: string): boolean {
  return (
    CAR_ROLES.some((role) => state.carEngineers[role] === engineerId) ||
    state.gardeningLeaveQueue.some((e) => e.engineerId === engineerId)
  );
}

function isRaceEngineerOnStaff(state: CareerStateV2, engineerId: string): boolean {
  return (
    state.raceEngineers.car1EngineerId === engineerId ||
    state.raceEngineers.car2EngineerId === engineerId ||
    state.gardeningLeaveQueue.some((e) => e.engineerId === engineerId)
  );
}

function roleLabel(role: CarEngineerRole): string {
  return role.replace(/_/g, ' ');
}

/** Cost Cap Exempt hire for the 3 Car Design Engineer seats (TECHNICAL_DIRECTOR / HEAD_OF_AERO / CHIEF_DESIGNER). */
export function hireCarEngineer(
  state: CareerStateV2,
  engineerId: string,
  role: CarEngineerRole,
  offer?: ContractOffer,
): HireEngineerResult {
  const eng: CarEngineerDbEntry | undefined = getCarEngineerById(engineerId);
  if (!eng) return { ok: false, message: `Car Engineer tidak dikenal: ${engineerId}`, gardeningLeaveDays: 0 };
  if (!CAR_ROLES.includes(role)) return { ok: false, message: `Role tidak valid: ${role}`, gardeningLeaveDays: 0 };
  if (state.carEngineers[role] === engineerId) {
    return { ok: false, message: `${eng.fullName} sudah menjabat ${roleLabel(role)}.`, gardeningLeaveDays: 0 };
  }
  if (isCarEngineerOnStaff(state, engineerId)) {
    return { ok: false, message: `${eng.fullName} sudah aktif atau sedang menjalani gardening leave.`, gardeningLeaveDays: 0 };
  }

  if (state.regen?.retired[engineerId]) return { ok: false, message: 'Engineer sudah pensiun.', gardeningLeaveDays: 0 };
  const terms = contractTerms(state, eng);
  const proposal = offer ?? { salaryM: eng.salaryM };
  const reason = refusal(terms, proposal);
  if (reason) return { ok: false, message: reason, gardeningLeaveDays: 0 };
  const clause = proposal.performanceExitClause ? ' ' + terms.clause : '';
  const employer = state.staffRecords[engineerId]?.employer ?? eng.currentTeamShort;
  const isFromRival = employer !== null && employer !== state.playerTeamId;
  const buyoutUsd = isFromRival ? Math.round(eng.buyoutM * 1_000_000) : 0;
  const salaryUsd = Math.round(proposal.salaryM * 1_000_000);
  const totalUsd = buyoutUsd + salaryUsd;
  if (state.balanceUsd < totalUsd) {
    return {
      ok: false,
      message: `Dana tidak cukup: butuh $${(totalUsd / 1_000_000).toFixed(1)}M (gaji $${(salaryUsd / 1_000_000).toFixed(1)}M + buyout $${(buyoutUsd / 1_000_000).toFixed(1)}M).`,
      gardeningLeaveDays: 0,
    };
  }
  if (buyoutUsd > 0) recordExpenditure(state, buyoutUsd, 'CAR_ENGINEER_BUYOUT', false);
  recordExpenditure(state, salaryUsd, 'CAR_ENGINEER_SALARY', false);
  recordStaffHire(state, engineerId, proposal.salaryM, employer);

  const prevId = state.carEngineers[role];
  const prev = getCarEngineerById(prevId);
  const days = eng.gardeningLeaveDays;
  if (days > 0) {
    const entry: GardeningLeaveEntry = {
      engineerId,
      kind: 'CAR',
      role,
      targetSlot: role,
      daysRemaining: days,
      totalDays: days,
      startedIso: state.currentDateIso,
    };
    state.gardeningLeaveQueue.push(entry);
    addInboxEmail(state, {
      from: 'HR · Technical Department',
      role: 'Team Management',
      subject: `Gardening Leave · ${eng.fullName} → ${roleLabel(role)}`,
      body: `${eng.fullName} direkrut dari ${eng.currentAffiliation}. Buyout $${(buyoutUsd / 1_000_000).toFixed(1)}M + gaji $${proposal.salaryM}M/tahun (Cost Cap Exempt). Wajib menjalani gardening leave ${days} hari sebelum resmi menggantikan ${prev?.fullName ?? prevId}.${clause}`,
      tag: 'CONTRACT',
    });
    return {
      ok: true,
      message: `${eng.fullName} direkrut sebagai ${roleLabel(role)} · gardening leave ${days} hari sebelum aktif.`,
      gardeningLeaveDays: days,
    };
  }

  state.carEngineers[role] = engineerId;
  addInboxEmail(state, {
    from: 'HR · Technical Department',
    role: 'Team Management',
    subject: `Car Engineer Hired · ${eng.fullName} (${roleLabel(role)})`,
    body: `${eng.fullName} langsung aktif sebagai ${roleLabel(role)} menggantikan ${prev?.fullName ?? prevId}. Gaji $${proposal.salaryM}M/tahun (Cost Cap Exempt).${clause}`,
    tag: 'CONTRACT',
  });
  return {
    ok: true,
    message: `${eng.fullName} langsung aktif sebagai ${roleLabel(role)} (Cost Cap Exempt).`,
    gardeningLeaveDays: 0,
  };
}

export type InternalPromotionRole = 'HEAD_OF_AERO' | 'CHIEF_DESIGNER';

/** Biaya transisi & gaji baru untuk promosi internal (jauh di bawah buyout eksternal). */
export function internalPromotionQuote(state: CareerStateV2, fromRole: InternalPromotionRole) {
  const id = state.carEngineers[fromRole];
  const eng = getCarEngineerById(id);
  if (!eng) return null;
  const current = state.contracts[id]?.salaryM ?? state.staffRecords[id]?.salaryM ?? eng.salaryM;
  const costUsd = Math.round(Math.max(0.25, current * 0.25) * 1_000_000);
  const salaryM = Number((current * 1.15).toFixed(2));
  const reason = state.staffRecords[id]?.promotedSeason != null ? 'Sudah pernah dipromosikan.'
    : state.gardeningLeaveQueue.some((q) => q.targetSlot === 'TECHNICAL_DIRECTOR') ? 'Technical Director baru sedang gardening leave.'
    : state.balanceUsd < costUsd ? 'Dana tidak cukup untuk biaya transisi.' : '';
  return { id, eng, costUsd, salaryM, reason };
}

/**
 * V4-15: promosi Head of Aero / Chief Designer menjadi Technical Director tanpa gardening leave.
 * +15 morale dan +2 rating research & manufacturing (rating manajemen produksi di data engineer).
 * TD lama dilepas; kursi lama diisi pelaksana dari staf bebas, atau kosong bila tidak ada.
 */
export function promoteInternalEngineer(
  state: CareerStateV2,
  fromRole: InternalPromotionRole,
  toRole: 'TECHNICAL_DIRECTOR' = 'TECHNICAL_DIRECTOR',
): HireEngineerResult {
  const quote = internalPromotionQuote(state, fromRole);
  if (!quote) return { ok: false, message: `Kursi ${roleLabel(fromRole)} kosong.`, gardeningLeaveDays: 0 };
  const { id, eng, costUsd, salaryM, reason } = quote;
  if (reason) return { ok: false, message: reason, gardeningLeaveDays: 0 };

  recordExpenditure(state, costUsd, 'CAR_ENGINEER_SALARY', false);
  const previousId = state.carEngineers[toRole];
  state.carEngineers[toRole] = id;
  const busy = new Set([...Object.values(state.carEngineers), previousId, ...state.gardeningLeaveQueue.map((q) => q.engineerId)]);
  const interim = CAR_ENGINEERS_DATABASE
    .filter((e) => e.role === fromRole && !e.currentTeamShort && !state.staffRecords[e.id]?.employer
      && !busy.has(e.id) && !state.regen?.retired[e.id])
    .sort((a, b) => a.ovr - b.ovr)[0];
  state.carEngineers[fromRole] = interim?.id ?? '';

  recordStaffHire(state, id, salaryM, null);
  const record = state.staffRecords[id];
  record.promotedSeason = state.seasonYear;
  if (state.contracts[id]) {
    state.contracts[id].endYear = Math.max(state.contracts[id].endYear, state.seasonYear + 1);
    record.contractEndYear = state.contracts[id].endYear;
  }
  state.staffMorale[id] = Math.min(100, (state.staffMorale[id] ?? 70) + 15);
  const plan = (state.workshops ??= {})[id] ??= { choice: 'AUTO', xp: 0, gains: {} };
  for (const key of ['research', 'manufacturing']) plan.gains[key] = (plan.gains[key] ?? 0) + 2;
  if (previousId) {
    const old = state.staffRecords[previousId];
    if (old) { delete old.employer; delete old.contractEndYear; }
  }
  if (interim) state.staffMorale[interim.id] ??= 70;
  syncRosterContracts(state);
  syncDevelopment(state);

  const previous = getCarEngineerById(previousId);
  const message = `${eng.fullName} kini ${roleLabel(toRole)} · 0 hari gardening leave · biaya $${(costUsd / 1e6).toFixed(2)}M.`;
  addInboxEmail(state, {
    from: 'HR · Technical Department',
    role: 'Team Management',
    subject: `Promosi Internal · ${eng.fullName} → ${roleLabel(toRole)}`,
    body: `${message} Gaji $${salaryM.toFixed(2)}M/tahun, morale +15, research & manufacturing +2. ${
      previous ? `${previous.fullName} meninggalkan tim. ` : ''
    }${interim ? `${interim.fullName} menjadi pelaksana ${roleLabel(fromRole)}.` : `Kursi ${roleLabel(fromRole)} kosong, rekrut pengganti di bursa staf.`}`,
    tag: 'CONTRACT',
  });
  return { ok: true, message, gardeningLeaveDays: 0 };
}

/** Race Engineer hire — salary counts toward the Cost Cap, buyout is non-Cap. */
export function hireRaceEngineer(
  state: CareerStateV2,
  engineerId: string,
  carIndex: 0 | 1,
  offer?: ContractOffer,
): HireEngineerResult {
  const eng: RaceEngineerDbEntry | undefined = getRaceEngineerById(engineerId);
  if (!eng) return { ok: false, message: `Race Engineer tidak dikenal: ${engineerId}`, gardeningLeaveDays: 0 };
  const seatKey = carIndex === 0 ? 'car1EngineerId' : 'car2EngineerId';
  const targetSlot = carIndex === 0 ? 'car1' : 'car2';
  if (state.raceEngineers[seatKey] === engineerId) {
    return { ok: false, message: `${eng.fullName} sudah menjadi Race Engineer Car #${carIndex + 1}.`, gardeningLeaveDays: 0 };
  }
  if (isRaceEngineerOnStaff(state, engineerId)) {
    return { ok: false, message: `${eng.fullName} sudah aktif atau sedang menjalani gardening leave.`, gardeningLeaveDays: 0 };
  }

  if (state.regen?.retired[engineerId]) return { ok: false, message: 'Engineer sudah pensiun.', gardeningLeaveDays: 0 };
  const terms = contractTerms(state, eng);
  const proposal = offer ?? { salaryM: eng.salaryM };
  const reason = refusal(terms, proposal);
  if (reason) return { ok: false, message: reason, gardeningLeaveDays: 0 };
  const clause = proposal.performanceExitClause ? ' ' + terms.clause : '';
  const employer = state.staffRecords[engineerId]?.employer ?? eng.currentTeamShort;
  const isFromRival = employer !== null && employer !== state.playerTeamId;
  const buyoutUsd = isFromRival ? Math.round(eng.buyoutM * 1_000_000) : 0;
  const salaryUsd = Math.round(proposal.salaryM * 1_000_000);
  const totalUsd = buyoutUsd + salaryUsd;
  if (state.balanceUsd < totalUsd) {
    return {
      ok: false,
      message: `Dana tidak cukup: butuh $${(totalUsd / 1_000_000).toFixed(1)}M (gaji $${(salaryUsd / 1_000_000).toFixed(1)}M + buyout $${(buyoutUsd / 1_000_000).toFixed(1)}M).`,
      gardeningLeaveDays: 0,
    };
  }
  if (buyoutUsd > 0) recordExpenditure(state, buyoutUsd, 'RACE_ENGINEER_BUYOUT', false);
  recordExpenditure(state, salaryUsd, 'RACE_ENGINEER_SALARY', true);
  recordStaffHire(state, engineerId, proposal.salaryM, employer);

  const prevId = carIndex === 0 ? state.raceEngineers.car1EngineerId : state.raceEngineers.car2EngineerId;
  const prev = getRaceEngineerById(prevId);
  const days = eng.gardeningLeaveDays;
  if (days > 0) {
    const entry: GardeningLeaveEntry = {
      engineerId,
      kind: 'RACE',
      role: 'RACE_ENGINEER',
      targetSlot,
      daysRemaining: days,
      totalDays: days,
      startedIso: state.currentDateIso,
    };
    state.gardeningLeaveQueue.push(entry);
    addInboxEmail(state, {
      from: 'HR · Race Team',
      role: 'Team Management',
      subject: `Gardening Leave · ${eng.fullName} → Race Engineer Car #${carIndex + 1}`,
      body: `${eng.fullName} direkrut dari ${eng.currentAffiliation}. Buyout $${(buyoutUsd / 1_000_000).toFixed(1)}M (non-Cap) + gaji $${proposal.salaryM}M/tahun (Cost Cap). Gardening leave ${days} hari sebelum resmi menggantikan ${prev?.fullName ?? prevId}.${clause}`,
      tag: 'CONTRACT',
    });
    return {
      ok: true,
      message: `${eng.fullName} direkrut untuk Car #${carIndex + 1} · gardening leave ${days} hari sebelum aktif.`,
      gardeningLeaveDays: days,
    };
  }

  state.raceEngineers[seatKey] = engineerId;
  const driverId = carIndex === 0 ? state.activeSeats.car1DriverId : state.activeSeats.car2DriverId;
  const driverDb = getDriverDbById(driverId);
  const baseAffinity = driverDb ? eng.baseAffinityDrivers[driverDb.code] ?? 42 : 42;
  state.driverEngineerAffinity[affinityKey(driverId, engineerId)] = baseAffinity;
  addInboxEmail(state, {
    from: 'HR · Race Team',
    role: 'Team Management',
    subject: `Race Engineer Hired · ${eng.fullName} (Car #${carIndex + 1})`,
    body: `${eng.fullName} (${eng.radioCallsign}) langsung aktif sebagai Race Engineer Car #${carIndex + 1} menggantikan ${prev?.fullName ?? prevId}. Gaji $${proposal.salaryM}M/tahun (Cost Cap). Affinity awal ${baseAffinity}%.${clause}`,
    tag: 'CONTRACT',
  });
  return {
    ok: true,
    message: `${eng.fullName} langsung aktif sebagai Race Engineer Car #${carIndex + 1}.`,
    gardeningLeaveDays: 0,
  };
}

// ===== Driver ↔ Race Engineer affinity & radio helpers =====
export function getDriverEngineerAffinity(state: CareerStateV2, driverId: string, engineerId: string): number {
  const stored = state.driverEngineerAffinity[affinityKey(driverId, engineerId)];
  if (typeof stored === 'number') return stored;
  const eng = getRaceEngineerById(engineerId);
  const driverDb = getDriverDbById(driverId);
  if (eng && driverDb) return eng.baseAffinityDrivers[driverDb.code] ?? 42;
  return 42;
}

/** Called after each Grand Prix: both driver/engineer pairs grow +4% affinity (clamped 0..100). */
export function increaseRaceEngineerAffinity(state: CareerStateV2): void {
  const pairs: Array<{ driverId: string; engineerId: string }> = [
    { driverId: state.activeSeats.car1DriverId, engineerId: state.raceEngineers.car1EngineerId },
    { driverId: state.activeSeats.car2DriverId, engineerId: state.raceEngineers.car2EngineerId },
  ];
  for (const { driverId, engineerId } of pairs) {
    if (!driverId || !engineerId) continue;
    const current = getDriverEngineerAffinity(state, driverId, engineerId);
    state.driverEngineerAffinity[affinityKey(driverId, engineerId)] = clampNum(current + 4, 0, 100);
  }
}

/**
 * Radio voice info for a driver: player seats use the active team race engineer,
 * AI drivers are matched by paired code → base affinity → current team.
 */
export function getRaceEngineerInfoForDriver(
  state: CareerStateV2,
  driverId: string,
  fallbackCode?: string,
  teamShort?: string,
): RaceEngineerRadioInfo {
  let engId: string | null = null;
  if (driverId && driverId === state.activeSeats.car1DriverId) engId = state.raceEngineers.car1EngineerId;
  else if (driverId && driverId === state.activeSeats.car2DriverId) engId = state.raceEngineers.car2EngineerId;
  if (engId) {
    const eng = getRaceEngineerById(engId);
    if (eng) {
      return {
        callsign: eng.radioCallsign,
        commSkill: clampNum(eng.ratings.communication / 100, 0, 1),
        affinity: getDriverEngineerAffinity(state, driverId, engId),
      };
    }
  }
  const code = fallbackCode ?? getDriverDbById(driverId)?.code;
  if (code) {
    const eng =
      RACE_ENGINEERS_DATABASE.find((e) => e.pairedDriverCode === code) ??
      RACE_ENGINEERS_DATABASE.find((e) => (e.baseAffinityDrivers[code] ?? 0) >= 60) ??
      (teamShort ? RACE_ENGINEERS_DATABASE.find((e) => e.currentTeamShort === teamShort) : undefined);
    if (eng) {
      const affinity = driverId ? getDriverEngineerAffinity(state, driverId, eng.id) : eng.baseAffinityDrivers[code] ?? 50;
      return {
        callsign: eng.radioCallsign,
        commSkill: clampNum(eng.ratings.communication / 100, 0, 1),
        affinity,
      };
    }
  }
  return { callsign: 'RACE ENG', commSkill: 0.7, affinity: 50 };
}

/** Average specialty ratings across the 3 active Car Design Engineers (optional helper for carDevelopment). */
export function getCarEngineerRatingsAggregate(state: CareerStateV2): CarEngineerRatingsAggregate {
  const sums = { aero: 0, chassis: 0, cooling: 0, suspension: 0, manufacturing: 0, research: 0 };
  let count = 0;
  for (const role of CAR_ROLES) {
    const eng = getCarEngineerById(state.carEngineers[role]);
    if (!eng) continue;
    sums.aero += eng.ratings.aero;
    sums.chassis += eng.ratings.chassis;
    sums.cooling += eng.ratings.cooling;
    sums.suspension += eng.ratings.suspension;
    sums.manufacturing += eng.ratings.manufacturing;
    sums.research += eng.ratings.research;
    count += 1;
  }
  if (count === 0) return { ...sums, count: 0 };
  return {
    aero: Math.round(sums.aero / count),
    chassis: Math.round(sums.chassis / count),
    cooling: Math.round(sums.cooling / count),
    suspension: Math.round(sums.suspension / count),
    manufacturing: Math.round(sums.manufacturing / count),
    research: Math.round(sums.research / count),
    count,
  };
}
