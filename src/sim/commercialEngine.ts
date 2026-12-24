import { getDriverDbById } from '../data/driversDatabase';
import { getSponsorsByTier, type SponsorDbEntry } from '../data/sponsorsDatabase';
import type { CareerStateV2 } from './careerState';

interface Fame {
  marketability: number;
  quiet: number;
  dnfs: number;
}

export interface CommercialState {
  drivers: Record<string, Fame>;
  lastGP?: {
    season: number;
    round: number;
    grid: Record<number, string>;
    merchandiseUsd: number;
    backingUsd: number;
  };
}

export interface CommercialResult {
  id?: number;
  dbId?: string;
  isPlayer: boolean;
  gridPosition: number;
  position: number;
  dnf?: boolean;
  dsq?: boolean;
  teamShort: string;
}

const clampFame = (value: number) => Math.max(20, Math.min(99, value));

export function getMarketability(state: CareerStateV2, id: string): number {
  return clampFame(state.commercial?.drivers[id]?.marketability ?? getDriverDbById(id)?.marketability ?? 20);
}

function fameRecord(state: CareerStateV2, id: string): Fame {
  const book = state.commercial ??= { drivers: {} };
  return book.drivers[id] ??= { marketability: getMarketability(state, id), quiet: 0, dnfs: 0 };
}

function mainDrivers(state: CareerStateV2) {
  const { car1DriverId, car2DriverId } = state.activeSeats;
  return [...new Set([car1DriverId, car2DriverId])].filter(id =>
    getDriverDbById(id) && !state.regen?.retired[id] &&
    !state.driverLoans.some(l => l.season === state.seasonYear && l.driverId === id));
}

// Personal deals use existing brands independently of the team's livery slots.
export function personalBacking(state: CareerStateV2, id: string) {
  const fame = getMarketability(state, id);
  if (fame < 80 || !mainDrivers(state).includes(id)) return undefined;
  const brands = getSponsorsByTier('ASSOCIATE');
  const hash = Array.from(id).reduce((n, c) => (31 * n + c.charCodeAt(0)) >>> 0, 0);
  return {
    sponsor: brands[hash % brands.length],
    annualUsd: Math.round(1_500_000 + (fame - 80) * 5_500_000 / 19),
  };
}

export function titleBoost(state: CareerStateV2) {
  const peak = Math.max(20, ...mainDrivers(state).map(id => getMarketability(state, id)));
  return peak < 80 ? 0 : 10 + Math.round((peak - 80) * 20 / 19);
}

export function sponsorTerms(sponsor: SponsorDbEntry, boostPct = 0): SponsorDbEntry {
  if (sponsor.tier !== 'TITLE' || !boostPct) return sponsor;
  const increase = (usd: number) => Math.round(usd * (100 + boostPct) / 100);
  return {
    ...sponsor,
    minReputation: Math.max(20, sponsor.minReputation - Math.round(boostPct / 2)),
    upfrontUsd: increase(sponsor.upfrontUsd),
    perRaceUsd: increase(sponsor.perRaceUsd),
    targetBonusUsd: increase(sponsor.targetBonusUsd),
  };
}

export function settleCommercialGP(state: CareerStateV2, results: CommercialResult[]) {
  const { seasonYear: season, currentRound: round, activeSeats } = state;
  const last = state.commercial?.lastGP;
  if (!results.length || (last?.season === season && last.round === round)) return;
  const grid: Record<number, string> = {};
  const seen = new Set<string>();
  for (const d of results) {
    const id = d.dbId || (d.isPlayer && d.id === 0 ? activeSeats.car1DriverId :
      d.isPlayer && d.id === 1 ? activeSeats.car2DriverId : undefined);
    if (!id || seen.has(id) || state.regen?.retired[id]) continue;
    seen.add(id);
    if (d.id != null) grid[d.id] = id;
    const f = fameRecord(state, id);
    const finish = !d.dnf && !d.dsq && d.position >= 1 && d.position <= 3;
    const gain = (!d.dsq && d.gridPosition === 1 ? 1 : 0) + (finish ? d.position === 1 ? 3 : 2 : 0);
    f.quiet = gain ? 0 : f.quiet + 1;
    f.dnfs = d.dnf ? f.dnfs + 1 : 0;
    const decay = f.dnfs >= 2 || (f.quiet > 0 && f.quiet % 5 === 0);
    f.marketability = clampFame(f.marketability + gain - Number(decay));
  }
  const seats = mainDrivers(state);
  const appeal = seats.reduce((sum, id) => sum + getMarketability(state, id) - 20, 0);
  const merchandiseUsd = 200_000 + Math.round(2_000_000 * appeal / (2 * 79));
  // Difference of rounded cumulative amounts keeps a full season exact.
  const backingUsd = seats.reduce((sum, id) => {
    const annual = personalBacking(state, id)?.annualUsd ?? 0;
    return sum + Math.round(annual * round / 24) - Math.round(annual * (round - 1) / 24);
  }, 0);
  state.balanceUsd += merchandiseUsd + backingUsd;
  (state.commercial ??= { drivers: {} }).lastGP = { season, round, grid, merchandiseUsd, backingUsd };
}

export function awardChampionFame(state: CareerStateV2, id: string) {
  const f = fameRecord(state, id);
  f.marketability = clampFame(f.marketability + 5);
  f.quiet = 0;
}
