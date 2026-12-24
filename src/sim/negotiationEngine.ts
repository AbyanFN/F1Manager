import { getCarEngineerById, type CarEngineerDbEntry, type RaceEngineerDbEntry } from '../data/engineersDatabase';
import type { DriverDbEntry } from '../data/driversDatabase';
import {
  boardObjective, clampNum, daysBetweenIso, getConstructorRank, partRatingToMultiplier,
  type CareerStateV2, type DriverNegotiation, type OfferRole,
} from './careerState';
import { developDriver } from './driverDevelopment';
import { getMarketability } from './commercialEngine';
// TASK-22: Silly Season & Bidding War — tekanan tawaran AI Team Principal pada kandidat.
import { rivalBidPressure } from './aiTeamPrincipal';

const mean = (values: number[]) => values.reduce((sum, n) => sum + n, 0) / Math.max(1, values.length);

export interface TeamDesirabilityScore {
  score: number;
  carRank: number;
  standing: number;
  improving: boolean;
  bottom: boolean;
}

export function teamDesirability(state: CareerStateV2, seat?: 1 | 2): TeamDesirabilityScore {
  const parts = state.partBlueprints;
  const fitted = Object.values(state.fittedSpecs).flatMap(car => Object.values(car));
  const pace = mean(fitted.map(id => partRatingToMultiplier(parts.find(p => p.id === id)?.perfRating ?? 50)));
  const rivals = Object.entries(state.rivalTeamRatings).filter(([id]) => id !== state.playerTeamId);
  const carRank = 1 + rivals.filter(([, profile]) => mean(Object.values(profile)) > pace + 1e-6).length;
  const standing = getConstructorRank(state);
  const rankScore = (rank: number) => clampNum(100 - 100 * (rank - 1) / Math.max(1, rivals.length), 0, 100);
  const improving = parts.some(p => {
    if (p.season !== state.seasonYear || p.specVersion <= 1) return false;
    const age = daysBetweenIso(p.createdAtIso, state.currentDateIso);
    return age >= 0 && age <= 90 && parts.some(prev => prev.partType === p.partType &&
      prev.season === p.season && prev.specVersion === p.specVersion - 1 && prev.perfRating < p.perfRating);
  });
  const facilities = mean(Object.values(state.facilities).map(f => 100 * f.lvl / f.max));
  const drivers = [state.activeSeats.car1DriverId, state.activeSeats.car2DriverId]
    .filter((id, i) => i + 1 !== seat && !state.regen?.retired[id]);
  const people = mean([
    ...drivers.map(id => developDriver(state, id).ovr),
    ...Object.values(state.carEngineers).map(id => getCarEngineerById(id)?.ovr ?? 50),
  ]);
  const score = Math.round(.30 * rankScore(carRank) + (improving ? 15 : 0) + .15 * state.teamReputation
    + .15 * rankScore(standing) + .10 * facilities + .15 * people);
  const bottom = rankScore(carRank) <= 25 || (rankScore(standing) <= 25 && state.teamReputation < 50);
  return { score, carRank, standing, improving, bottom };
}

type Candidate = DriverDbEntry | CarEngineerDbEntry | RaceEngineerDbEntry;
export interface ContractOffer {
  salaryM: number;
  performanceExitClause?: boolean;
}

export function contractTerms(state: CareerStateV2, candidate: Candidate & { isStar?: boolean },
  role: DriverNegotiation['role'] = 'MAIN', status: OfferRole = 'EQUAL', seat?: 1 | 2) {
  const team = teamDesirability(state, role === 'MAIN' ? seat : undefined);
  const driver = 'tier' in candidate ? developDriver(state, candidate.id) : undefined;
  const ovr = driver?.ovr ?? candidate.ovr;
  const age = driver?.age ?? candidate.age;
  const star = ovr >= 87 || candidate.isStar === true;
  const feeder = 'tier' in candidate && ['F2', 'F3', 'F4'].includes(candidate.tier);
  const rising = !star && !feeder && age <= (driver ? 24 : 32) && ovr >= 77 &&
    (!('potential' in candidate) || candidate.potential >= 87);
  const flexible = feeder || age >= (driver ? 33 : 50);
  const requiresExit = star && team.bottom && !team.improving;
  const base = candidate.salaryM || .2;
  const leverage = driver ? (getMarketability(state, candidate.id) - 50) / 1000 + (driver.seasonMorale - 50) / 1500 : 0;
  const roleFactor = role === 'ACADEMY' ? .6 : role === 'RESERVE' ? .8 : 1;
  const statusFactor = status === 'STAR' ? 1.15 : status === 'SUPPORT' ? .85 : 1;
  // TASK-22: rival AI Team Principal yang membidik kandidat ini menaikkan tuntutan gaji.
  const bid = rivalBidPressure(state, candidate.id);
  const pressure = (65 - team.score) / 180 + leverage + bid.premiumPct;
  let factor = (1 + pressure + (star ? .15 : 0) - (flexible ? .12 : 0)) * roleFactor * statusFactor;
  if (rising) factor = clampNum(1.5 + (ovr - 77) * .045 + pressure + statusFactor - 1, 1.5, 2.2);
  if (requiresExit) factor = Math.max(1.35, factor + .25);
  const salaryM = Math.max(.05, Number((base * factor).toFixed(2)));
  const profile = star ? 'Bintang' : rising ? 'Rising Star' : flexible ? 'Fleksibel' : 'Standar';
  const reason = `${profile} · Tim ${team.score}/100 · Mobil P${team.carRank} · Konstruktor P${team.standing} · R&D ${team.improving ? 'menanjak' : 'stagnan'}`
    + (bid.note ? ` · ${bid.note}` : '')
    + (requiresExit ? ' · Papan bawah, wajib premi dan Performance Exit Clause' : '');
  const clause = `Performance Exit Clause · Boleh keluar jika target akhir musim gagal (${boardObjective(state)}).`;
  return { salaryM, requiresExit, reason, clause, flexible: flexible && !star, rising };
}

export function refusal(terms: ReturnType<typeof contractTerms>, offer: ContractOffer, bonusM = 0, years = 1) {
  const credit = terms.requiresExit || terms.rising ? 0 :
    Math.min(terms.salaryM * (terms.flexible ? .20 : .08), bonusM / years);
  if (!Number.isFinite(offer.salaryM) || offer.salaryM <= 0 || offer.salaryM + credit + 1e-8 < terms.salaryM ||
      (terms.requiresExit && offer.performanceExitClause !== true)) {
    return `${terms.reason}. Minta $${terms.salaryM.toFixed(2)}M/tahun.`;
  }
  return '';
}
