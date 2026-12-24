import { DRIVERS_DATABASE, syncDriverDatabase, isSuperLicenceEligible, type DriverDbEntry as Driver } from '../data/driversDatabase';
import {
  CAR_ENGINEERS_DATABASE, RACE_ENGINEERS_DATABASE, POWERTRAIN_HEADS_DATABASE,
  computeCarEngineerRatings, computeRaceEngineerRatings, computePowertrainHeadRatings, syncEngineerDatabase,
  type CarEngineerDbEntry, type RaceEngineerDbEntry, type PowertrainHeadDbEntry,
} from '../data/engineersDatabase';
import type { CareerStateV2 } from './careerState';

export interface RegenState {
  year: number;
  drivers: Driver[];
  cars: CarEngineerDbEntry[];
  race: RaceEngineerDbEntry[];
  heads: PowertrainHeadDbEntry[];
  retired: Record<string, number>;
  retiredNames: string[];
  promotions: string[];
}

export function syncRegenDatabase(pool?: RegenState) {
  syncDriverDatabase(pool?.drivers);
  syncEngineerDatabase(pool);
}

const countries = [
  ['IDN', 'Ardi Rio Bagas Raka', 'Ayu Intan Putri Sari', 'Wijaya Santoso Pratama Kusuma'],
  ['BRA', 'Caio Luis Paulo Raul', 'Ana Clara Lara Julia', 'Silva Lima Ramos Costa'],
  ['ITA', 'Luca Marco Enzo Dario', 'Eva Giulia Sara Nina', 'Rossi Conti Riva Bassi'],
  ['GBR', 'Jack Liam Owen Hugo', 'Alice Emily Isla Mia', 'Hill Reed Blake Ward'],
  ['FRA', 'Louis Jules Theo Luc', 'Lea Jade Chloe Elise', 'Martin Blanc Morel Dubois'],
  ['ESP', 'Pablo Juan Diego Luis', 'Rosa Elena Sofia Luna', 'Soto Ruiz Cruz Gil'],
  ['GER', 'Felix Paul Max Erik', 'Lea Anna Lina Lara', 'Klein Wolf Bauer Koch'],
  ['USA', 'Cole Ryan Finn Cody', 'Kate Ava Grace Lily', 'Brooks Clark Bell Ross'],
  ['AUS', 'Noah James Luke Jack', 'Maya Zoe Ella Ruby', 'King West Lee Shaw'],
  ['CAN', 'Leo Liam Ezra Evan', 'Emma Rose Mila Leah', 'Wood Grant Roy Hart'],
] as const;

function recruit(state: CareerStateV2, pool: RegenState, random: () => number) {
  const int = (n: number) => Math.floor(random() * n);
  const year = state.seasonYear;
  const codes = new Set(pool.drivers.flatMap(d => [d.code, d.parodyCode]));
  function code(surname: string) {
    let n = 0;
    for (const letter of surname.toUpperCase().slice(0, 3)) n = n * 26 + letter.charCodeAt(0) - 65;
    for (let i = 0; i < 26 ** 3; i++, n++) {
      const value = [676, 26, 1].map(k => String.fromCharCode(65 + Math.floor(n / k) % 26)).join('');
      if (!codes.has(value)) {
        codes.add(value);
        return value;
      }
    }
    throw new Error('No free timing codes');
  }
  const names = new Set([...pool.drivers, ...pool.cars, ...pool.race, ...pool.heads]
    .flatMap(p => [p.fullName, p.parodyFullName]));
  for (const name of pool.retiredNames) names.add(name);
  function identity(i: number, female = false) {
    const [nationality, male, women, family] = countries[(year + i) % countries.length];
    const given = (female ? women : male).split(' ');
    const surnames = family.split(' ');
    // Cycle combinations even with a constant RNG. Extend exhausted name pools.
    let n = int(16);
    for (let attempt = 0; ; attempt++, n++) {
      const first = given[n % 4];
      const last = surnames[Math.floor(n / 4) % 4];
      const extra = Math.floor(attempt / 16);
      const middle = extra ? ' ' + String.fromCharCode(65 + (extra - 1) % 26).repeat(Math.ceil(extra / 26)) + '.' : '';
      const fullName = first + middle + ' ' + last;
      const parodyFullName = first + middle + ' ' + last + 'etti';
      if (names.has(fullName) || names.has(parodyFullName)) continue;
      names.add(fullName);
      names.add(parodyFullName);
      return { id: 'regen_' + year + '_' + i, nationality, fullName, parodyFullName };
    }
  }

  for (let i = 0; i < 10; i++) {
    const academy = i >= 8;
    const person = identity(i, academy);
    const surname = person.fullName.split(' ').pop()!.toUpperCase();
    const ovr = (academy ? 57 : 46) + int(10);
    const age = 15 + int(3);
    const pace = ovr + int(9) - 4;
    const racecraft = ovr + int(9) - 4;
    const smoothness = ovr + int(9) - 4;
    pool.drivers.push({
      ...person, age, surname, parodySurname: surname + 'ETTI', code: code(surname), parodyCode: code('E' + surname),
      tier: academy ? 'F1_ACADEMY' : 'F4', currentSeries: academy ? 'F1 Academy' : 'F4',
      currentTeamShort: null, academy: null, number: 1 + int(99), ovr, potential: 74 + int(22),
      pace, racecraft, smoothness, marketability: 25 + int(51), superLicencePts: 0,
      salaryM: .1, contractEndYear: year, buyoutM: 0,
      drivingStyle: (['POINTY_OVERSTEER', 'STABLE_UNDERSTEER', 'TRAIL_BRAKER', 'NEUTRAL'] as const)[int(4)],
      personality: { skill: pace / 100, consistency: .55 + smoothness / 250, aggression: racecraft / 100,
        defending: racecraft / 100, lineCuriosity: random(), trackUse: .55 + smoothness / 220, apexStyle: random() * 2 - 1 },
      character: { isStar: false, ego: random(), commSkill: .45 + random() * .5,
        temperament: (['CALCULATED', 'FIERY', 'ICEMAN', 'TEAM_PLAYER'] as const)[int(4)] },
    });
    state.driverProgression[person.id] = { age, ovr, pace, racecraft, smoothness, superLicencePts: 0, feederPts: 0 };
  }

  const count = 3 + int(2);
  for (let i = 0; i < count; i++) {
    const ovr = 62 + int(15);
    const base = { ...identity(i + 10, random() < .3), age: 26 + int(7), ovr,
      currentTeamShort: null, currentAffiliation: 'Free Agent', salaryM: .5, buyoutM: 0, gardeningLeaveDays: 0 };
    if (!i) {
      const specialty = 'Setup';
      pool.race.push({ ...base, specialty, ratings: computeRaceEngineerRatings(ovr, specialty),
        radioCallsign: base.fullName, parodyCallsign: base.parodyFullName, pairedDriverCode: null,
        baseAffinityDrivers: {}, costCapExempt: false });
    } else if (i === 2 && (year % 4 === 0 || !pool.heads.length)) {
      const specialty = 'Hybrid';
      pool.heads.push({ ...base, specialty, role: 'HEAD_OF_POWERTRAIN', costCapExempt: true,
        ratings: computePowertrainHeadRatings(ovr, specialty) });
    } else {
      const role = (['TECHNICAL_DIRECTOR', 'HEAD_OF_AERO', 'CHIEF_DESIGNER'] as const)[(year + i) % 3];
      const specialty = role === 'HEAD_OF_AERO' ? 'Aero' : 'Chassis';
      pool.cars.push({ ...base, role, specialty, costCapExempt: true, ratings: computeCarEngineerRatings(ovr, specialty) });
    }
  }
}

import { ageDriver } from './driverDevelopment';

// Called after seasonYear increments. Snapshot each ladder before recruiting the next class.
export function applyRegenRollover(state: CareerStateV2, random = Math.random) {
  const year = state.seasonYear;
  if (state.regen && state.regen.year >= year) return;
  if (!state.regen) syncRegenDatabase();
  const pool: RegenState = state.regen ?? {
    year, drivers: structuredClone([...DRIVERS_DATABASE]), cars: structuredClone([...CAR_ENGINEERS_DATABASE]),
    race: structuredClone([...RACE_ENGINEERS_DATABASE]), heads: structuredClone([...POWERTRAIN_HEADS_DATABASE]),
    retired: {}, retiredNames: [], promotions: [],
  };
  pool.year = year;
  pool.promotions = [];
  const progress = state.driverProgression;
  const retired = (id: string) => typeof pool.retired[id] === 'number';
  for (const d of pool.drivers) {
    const p = ageDriver(state, d.id);
    d.age = p.age;
    d.ovr = p.ovr;
    d.potential = p.potential;
    d.racecraft = p.racecraft;
    d.smoothness = p.smoothness;
    d.pace = p.pace;
    d.superLicencePts = p.superLicencePts;
    if (d.age >= 38 && random() < ([.2, .4, .65][d.age - 38] ?? .98)) pool.retired[d.id] = year;
  }
  for (const e of [...pool.cars, ...pool.race, ...pool.heads]) {
    if (++e.age >= 62 && random() < Math.min(1, .2 + (e.age - 62) * .12)) pool.retired[e.id] = year;
  }
  for (const person of [...pool.drivers, ...pool.cars, ...pool.race, ...pool.heads]) {
    if (retired(person.id)) pool.retiredNames.push(person.fullName, person.parodyFullName);
  }
  pool.drivers = pool.drivers.filter(d => !retired(d.id));
  pool.cars = pool.cars.filter(e => !retired(e.id));
  pool.race = pool.race.filter(e => !retired(e.id));
  pool.heads = pool.heads.filter(e => !retired(e.id));

  for (const [from, to, seats] of [
    ['F2', 'F1_RESERVE', 3], ['F3', 'F2', 5], ['F4', 'F3', 6], ['F1_ACADEMY', 'F3', 1],
  ] as const) {
    const position = (id: string) => state.championshipBook.career[id]?.seasons
      .find(s => s.season === year - 1 && s.series === from)?.position ?? Infinity;
    const minAge = to === 'F3' ? 16 : 17;
    const ranked = pool.drivers.filter(d => d.tier === from && d.age >= minAge && Number.isFinite(position(d.id)))
      .sort((a, b) => position(a.id) - position(b.id) ||
        progress[b.id].feederPts - progress[a.id].feederPts || progress[b.id].ovr - progress[a.id].ovr || a.age - b.age);
    for (const d of ranked.slice(0, seats)) {
      d.tier = to;
      d.currentSeries = to === 'F1_RESERVE' ? 'F1 Reserve' : to;
      pool.promotions.push(d.id);
    }
  }
  for (const d of pool.drivers) progress[d.id].feederPts = 0;
  recruit(state, pool, random);
  for (const d of pool.drivers) {
    progress[d.id].potential ??= d.potential;
    progress[d.id].raceXp ??= 0;
  }
  const head = state.powertrainProgram.headOfPowertrainId;
  if (head && retired(head)) {
    state.powertrainProgram.headOfPowertrainId = (pool.heads.find(e => !e.currentTeamShort) ?? pool.heads[0]).id;
  }

  const seats = state.activeSeats;
  const occupied = new Set(Object.values(seats));
  const candidates = pool.drivers.filter(d => d.tier === 'F1_RESERVE' && d.age >= 18 && d.superLicencePts >= 40 && isSuperLicenceEligible(d))
    .sort((a, b) => progress[b.id].ovr - progress[a.id].ovr || a.age - b.age);
  if (seats.reserveDriverId && retired(seats.reserveDriverId)) seats.reserveDriverId = null;
  for (const slot of ['car1DriverId', 'car2DriverId'] as const) {
    if (!retired(seats[slot])) continue;
    const pick = pool.drivers.find(d => d.id === seats.reserveDriverId && d.age >= 18 && d.superLicencePts >= 40 && isSuperLicenceEligible(d))
      ?? candidates.find(d => !occupied.has(d.id) && !d.currentTeamShort)
      ?? candidates.find(d => !occupied.has(d.id));
    if (!pick) continue;
    if (pick.id === seats.reserveDriverId) seats.reserveDriverId = null;
    seats[slot] = pick.id;
    occupied.add(pick.id);
    pick.tier = 'F1';
    pick.currentSeries = 'F1 · ' + state.playerTeamId;
    pick.currentTeamShort = state.playerTeamId;
  }
  state.academyDriverIds = state.academyDriverIds.filter(id => !retired(id) && !occupied.has(id));
  state.gardeningLeaveQueue = state.gardeningLeaveQueue.filter(q => !retired(q.engineerId));
  state.activeScouts = state.activeScouts.filter(s => !retired(s.targetId));
  for (const offer of state.negotiations) {
    if (retired(offer.driverId) && (offer.status === 'PENDING' || offer.status === 'COUNTERED')) offer.status = 'CLOSED';
  }
  const assigned = new Set([...Object.values(state.carEngineers), ...Object.values(state.raceEngineers),
    ...state.gardeningLeaveQueue.map(q => q.engineerId)]);
  for (const role of Object.keys(state.carEngineers) as CarEngineerDbEntry['role'][]) {
    if (!retired(state.carEngineers[role])) continue;
    const available = pool.cars.filter(e => !assigned.has(e.id) && e.role === role);
    const pick = available.find(e => !e.currentTeamShort) ?? available[0];
    if (pick) {
      state.carEngineers[role] = pick.id;
      assigned.add(pick.id);
    }
  }
  for (const slot of ['car1EngineerId', 'car2EngineerId'] as const) {
    if (!retired(state.raceEngineers[slot])) continue;
    const available = pool.race.filter(e => !assigned.has(e.id));
    const pick = available.find(e => !e.currentTeamShort) ?? available[0];
    if (pick) {
      state.raceEngineers[slot] = pick.id;
      assigned.add(pick.id);
    }
  }
  state.regen = pool;
  syncRegenDatabase(pool);
}
