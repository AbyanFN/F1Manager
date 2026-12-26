import { DRIVERS_DATABASE, type DriverDbEntry } from '../data/driversDatabase';
import type { CareerStateV2, DriverProgressEntry } from './careerState';
import { compareFiaCountback, getDriverAllTimeStats, normalizeChampionshipBook } from './driverHistory';
import { awardRaceXp, developDriver } from './driverDevelopment';

// F1 round numbers. Regional championships have independent grids and titles.
export const FEEDER_CALENDAR = {
  F2: [1, 4, 5, 7, 9, 10, 11, 12, 13, 15, 16, 17, 23, 24],
  F3: [1, 4, 7, 9, 10, 11, 12, 13, 15, 16],
  'Italian F4': [6, 8, 10, 12, 15, 16, 18],
  'British F4': [5, 7, 9, 11, 12, 14, 16, 18],
  'Spanish F4': [4, 7, 10, 13, 15, 17, 20],
  'UAE F4': [1, 2, 3, 4, 5, 6, 7],
  F1_ACADEMY: [2, 5, 7, 10, 15, 18, 22],
};
export type FeederSeries = keyof typeof FEEDER_CALENDAR;
const seriesList = Object.keys(FEEDER_CALENDAR) as FeederSeries[];
const licencePoints = {
  F2: [40,40,40,30,20,10,8,6,4,3], F3: [30,25,20,15,12,9,7,5,3,2],
  F4: [12,10,7,5,3,2,1], F1_ACADEMY: [10,7,5,3,1],
};
const feature = [25,18,15,12,10,8,6,4,2,1];
const sprint = [10,8,6,5,4,3,2,1];
export interface LicenceEntry { season: number; pts: number; source: string }
interface RaceResult {
  driverId: string;
  team: string;
  grid: number;
  finish: number;
  dnf: boolean;
  fastest: boolean;
  points: number;
}
interface Weekend {
  round: number;
  wet: boolean;
  sprint: RaceResult[];
  feature: RaceResult[];
}
export interface FeederBook {
  season: number;
  rounds: Partial<Record<FeederSeries, Weekend[]>>;
}

export function createFeederBook(season: number): FeederBook {
  return { season, rounds: {} };
}

export function normalizeFeederBook(raw: FeederBook | undefined, season: number): FeederBook {
  const book = createFeederBook(season);
  if (raw?.season !== season) return book;
  for (const series of seriesList) {
    const rounds = raw.rounds?.[series];
    if (!Array.isArray(rounds)) continue;
    const seen = new Set<number>();
    book.rounds[series] = rounds.filter(w => {
      if (!FEEDER_CALENDAR[series].includes(w?.round) || seen.has(w.round)) return false;
      for (const race of [w.feature, w.sprint]) {
        if (!Array.isArray(race) || race.some(r => typeof r?.driverId !== 'string'
          || !Number.isFinite(r.points) || !Number.isInteger(r.finish) || !Number.isInteger(r.grid))) return false;
      }
      seen.add(w.round);
      return true;
    });
  }
  return book;
}

function unit(key: string): number {
  let h = 2166136261;
  for (const ch of key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function category(series: FeederSeries) {
  return series === 'F2' || series === 'F3' || series === 'F1_ACADEMY' ? series : 'F4';
}

function region(d: DriverDbEntry) {
  const regions = seriesList.filter(s => category(s) === 'F4');
  return regions.find(s => d.currentSeries.startsWith(s)) ?? regions[Math.floor(unit(d.id) * regions.length)];
}

function simulateWeekend(state: CareerStateV2, series: FeederSeries, round: number): Weekend {
  const key = [state.seasonYear, series, round].join('/');
  const wet = unit(key + '/weather') < .22;
  const tier = category(series);
  const entrants = DRIVERS_DATABASE.filter(d => {
    const age = state.driverProgression[d.id]?.age ?? d.age;
    return d.tier === tier && (tier !== 'F4' || region(d) === series)
      && (tier !== 'F2' || age >= 17) && (tier !== 'F3' || age >= 16)
      && d.id !== state.activeSeats.car1DriverId && d.id !== state.activeSeats.car2DriverId;
  }).map(d => {
    const p = developDriver(state, d.id);
    const team = d.currentSeries.split('·')[1]?.trim()
      || ['Prema','ART','Campos','Rodin','DAMS','Hitech'][Math.floor(unit(series + d.id) * 6)];
    const strength = /Prema|Invicta|ART|Campos/i.test(team) ? 4 : /Hitech|Trident|MP Motorsport/i.test(team) ? 2 : 0;
    const base = strength + p.pace * (wet ? .25 : .40) + p.smoothness * .15
      + p.racecraft * .20 + p.consistency * .12 + p.wetSkill * (wet ? .20 : .05) + p.adaptability * .08;
    const seed = key + '/' + d.id;
    return { driverId: d.id, team, seed, base, quali: base + unit(seed + '/q') * 16 };
  }).sort((a,b) => b.quali - a.quali || a.driverId.localeCompare(b.driverId));

  function race(reverse: number, scale: number[]): RaceResult[] {
    const grid = [...entrants.slice(0, reverse).reverse(), ...entrants.slice(reverse)];
    const cars = grid.map((e,i) => {
      const seed = e.seed + (reverse ? '/s' : '/f');
      return { ...e, grid: i + 1, dnf: unit(seed + '/incident') < (wet ? .12 : .09),
        score: e.base - i * .45 + unit(seed + '/race') * (wet ? 24 : 18),
        lap: e.base + unit(seed + '/lap') * 25 };
    }).sort((a,b) => Number(a.dnf) - Number(b.dnf) || b.score - a.score);
    const best = cars.filter(c => !c.dnf).sort((a,b) => b.lap - a.lap)[0];
    return cars.map((c,i) => {
      const fastest = c === best;
      const pole = !reverse && c.grid === 1 ? 2 : 0;
      const points = pole + (c.dnf ? 0 : (scale[i] ?? 0) + Number(fastest && i < 10));
      return { driverId: c.driverId, team: c.team, grid: c.grid, finish: i + 1, dnf: c.dnf, fastest, points };
    });
  }
  return { round, wet, feature: race(0, feature),
    sprint: tier === 'F4' ? [] : tier === 'F3' ? race(12, [10,9,8,7,6,5,4,3,2,1])
      : race(tier === 'F2' ? 10 : 8, sprint) };
}

export interface FeederStanding {
  driverId: string;
  team: string;
  points: number;
  wins: number;
  podiums: number;
  poles: number;
  dnfs: number;
  finishCounts: Record<number, number>;
}

export function getFeederStandings(book: FeederBook, series: FeederSeries): FeederStanding[] {
  const rows = new Map<string, FeederStanding>();
  const list = Array.isArray(book?.rounds?.[series]) ? book.rounds[series]! : [];
  for (const w of list) {
    if (!w || typeof w !== 'object') continue;
    const feature = Array.isArray(w.feature) ? w.feature : [];
    const sprint = Array.isArray(w.sprint) ? w.sprint : [];
    for (const r of [...feature, ...sprint]) {
      if (!r || typeof r !== 'object' || typeof r.driverId !== 'string') continue;
      const row: FeederStanding = rows.get(r.driverId) ?? { driverId: r.driverId, team: typeof r.team === 'string' ? r.team : '',
        points: 0, wins: 0, podiums: 0, poles: 0, dnfs: 0, finishCounts: {} };
      rows.set(r.driverId, row);
      row.points += Number.isFinite(r.points) ? r.points : 0;
      if (r.grid === 1 && feature.includes(r)) row.poles++;
      if (r.dnf) { row.dnfs++; continue; }
      if (r.finish === 1) row.wins++;
      if (r.finish <= 3) row.podiums++;
      if (Number.isFinite(r.finish)) row.finishCounts[r.finish] = (row.finishCounts[r.finish] ?? 0) + 1;
    }
  }
  return [...rows.values()].sort((a,b) => compareFiaCountback(a.points,a.finishCounts,b.points,b.finishCounts)
    || a.driverId.localeCompare(b.driverId));
}

// Saves from before the feeder book can resume halfway through a season.
export function simulateFeederRound(state: CareerStateV2): void {
  const book = state.feederBook = normalizeFeederBook(state.feederBook, state.seasonYear);
  for (const series of seriesList) {
    const rounds = book.rounds[series] ??= [];
    for (const round of FEEDER_CALENDAR[series]) {
      if (round > state.currentRound || rounds.some(w => w.round === round)) continue;
      const weekend = simulateWeekend(state, series, round);
      rounds.push(weekend);
      const score = (r: RaceResult) => r.dnf ? 0 :
        (weekend.feature.length - r.finish) / Math.max(1, weekend.feature.length - 1);
      for (const r of weekend.feature) {
        const sprintResult = weekend.sprint.find(s => s.driverId === r.driverId);
        awardRaceXp(state, r.driverId, sprintResult ? .7 * score(r) + .3 * score(sprintResult) : score(r));
      }
    }
    for (const row of getFeederStandings(book, series)) {
      const p = state.driverProgression?.[row.driverId];
      if (p && typeof p === 'object' && !Array.isArray(p)) p.feederPts = row.points;
    }
  }
}

export function initializeFeederLicences(progress: CareerStateV2['driverProgression'], season: number) {
  if (!progress || typeof progress !== 'object' || Array.isArray(progress)) {
    return {} as CareerStateV2['driverProgression'];
  }
  for (const d of DRIVERS_DATABASE) {
    const p = progress[d.id];
    if (!p || typeof p !== 'object' || Array.isArray(p)) continue;
    if (d.tier === 'F1' || d.tier === 'F1_RESERVE' || Array.isArray(p.slHistory)) continue;
    const pts = typeof p.superLicencePts === 'number' && Number.isFinite(p.superLicencePts) ? p.superLicencePts : 0;
    p.slHistory = pts > 0
      ? [{ season: season - 1, pts, source: 'Legacy' }] : [];
  }
  return progress;
}

function settleLicence(p: DriverProgressEntry, season: number, award?: LicenceEntry) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return;
  const hadHistory = Array.isArray(p.slHistory);
  const history: LicenceEntry[] = hadHistory
    ? p.slHistory!.filter(e => e && typeof e === 'object' && Number.isInteger(e.season)
      && typeof e.pts === 'number' && Number.isFinite(e.pts) && e.pts >= 0 && typeof e.source === 'string')
      .map(e => ({ season: e.season, pts: e.pts, source: e.source }))
    : [];
  const current = typeof p.superLicencePts === 'number' && Number.isFinite(p.superLicencePts) ? p.superLicencePts : 0;
  // Existing rookie FP1 awards increase the live counter during the season.
  const delta = current - history.reduce((sum,e) => sum + e.pts, 0);
  if (delta > 0) history.push({ season: hadHistory ? season : season - 1,
    pts: delta, source: hadHistory ? 'FP1' : 'Legacy' });
  if (award) history.push(award);
  p.slHistory = history.filter(e => e.season >= season - 2 && e.season <= season);
  p.superLicencePts = p.slHistory.reduce((sum,e) => sum + e.pts, 0);
}

export function finishFeederSeason(state: CareerStateV2, displayName: (d: DriverDbEntry) => string) {
  const season = state.seasonYear;
  state.feederBook = normalizeFeederBook(state.feederBook, season);
  // Normalisasi in-place agar referensi `state.championshipBook` yang dipegang pemanggil
  // (mis. `advanceCareerRound` → `archiveSeasonInChampionshipBook`) tidak basi.
  const normalizedBook = normalizeChampionshipBook(state.championshipBook, season);
  if (state.championshipBook && typeof state.championshipBook === 'object' && !Array.isArray(state.championshipBook)) {
    Object.assign(state.championshipBook, normalizedBook);
  } else {
    state.championshipBook = normalizedBook;
  }
  if (!state.driverProgression || typeof state.driverProgression !== 'object' || Array.isArray(state.driverProgression)) {
    state.driverProgression = {};
  }
  const awards = new Map<string, LicenceEntry>();
  const champions = [];
  for (const series of seriesList) {
    const tier = category(series);
    const rows = getFeederStandings(state.feederBook, series);
    for (const [i, row] of rows.entries()) {
      const { driverId, team, points, wins, podiums, poles } = row;
      const stats = getDriverAllTimeStats(state.championshipBook, driverId);
      if (tier === 'F2' || tier === 'F3') {
        const p = developDriver(state, driverId);
        const change = 2 + Math.floor(unit(driverId + '/' + season + '/potential') * 3);
        if (i === 0 && !stats.seasons.some(s => s.series === tier)) {
          p.potential = Math.min(99, p.potential + change);
        }
        p.f2BottomStreak = tier === 'F2' && i >= Math.floor(rows.length * .75)
          ? (p.f2BottomStreak ?? 0) + 1 : 0;
        if (p.f2BottomStreak >= 3) {
          p.potential = Math.max(p.ovr, p.potential - change);
          p.f2BottomStreak = 0;
        }
      }
      stats.seasons.push({ season, series: tier, team, position: i + 1, points, wins, podiums, poles, champion: i === 0 });
      if (i === 0) {
        stats.trophies.push(series + ' ' + season);
        const driver = DRIVERS_DATABASE.find(d => d.id === driverId);
        champions.push({ series, name: driver ? displayName(driver) : driverId, points });
      }
      awards.set(driverId, { season, pts: licencePoints[tier][i] ?? 0, source: series });
    }
  }
  for (const [id,p] of Object.entries(state.driverProgression)) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) continue;
    if (awards.has(id) || p.slHistory) settleLicence(p, season, awards.get(id));
  }
  return champions;
}
