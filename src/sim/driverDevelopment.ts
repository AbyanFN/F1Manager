import { DRIVERS_DATABASE, getDriverDbById } from '../data/driversDatabase';
import { getCarEngineerById, getRaceEngineerById, type CarEngineerDbEntry, type RaceEngineerDbEntry } from '../data/engineersDatabase';
import { getDriverProgress, getPlayerTeam, type CareerStateV2, type DriverProgressEntry } from './careerState';

const stats = ['pace', 'racecraft', 'smoothness', 'wetSkill', 'consistency', 'adaptability'] as const;
type Stat = typeof stats[number];
const focuses = {
  BALANCED: stats, QUALI_PACE: ['pace'], TYRE_MGMT: ['smoothness'], RACECRAFT: ['racecraft'],
  WET_WEATHER: ['wetSkill'], MENTAL_COMPOSURE: ['consistency', 'adaptability'],
} as const;
const workshops = {
  AERO_CFD: ['aero', 'cooling'], LIGHTWEIGHT_CHASSIS: ['chassis', 'suspension', 'manufacturing'],
  NEXT_GEN_RESEARCH: ['research'], RADIO_TELEMETRY: ['communication', 'setupFeedback'],
  PITWALL_STRATEGY: ['strategyCalls', 'pitSync'],
} as const;
const driverPresets = ['FIX_WEAKEST_STAT', 'MAXIMIZE_STRENGTH', 'ROOKIE_FAST_TRACK'];
const staffPresets = ['IN_SEASON_PACE', 'NEXT_SEASON_PREP', 'PITWALL_MASTERY'];
type Plan = { choice: string; xp: number };
type Workshop = Plan & { gains: Record<string, number> };
type Developed = DriverProgressEntry & Record<Stat, number> & {
  seasonMorale: number; training: Plan; potential: number; raceXp: number;
};

declare module './careerState' {
  interface DriverProgressEntry {
    wetSkill?: number;
    consistency?: number;
    adaptability?: number;
    seasonMorale?: number;
    training?: Plan;
  }
  interface CareerStateV2 {
    workshops?: Record<string, Workshop>;
    lastTrainingDate?: string;
  }
}

const clamp = (v: number, min = 1, max = 99) => Math.max(min, Math.min(max, Math.round(v)));
const newPlan = (): Plan => ({ choice: 'AUTO', xp: 0 });

export function computeWeightedOvr(p: Record<Stat, number>): number {
  return Math.round((30*p.pace + 22*p.racecraft + 18*p.smoothness +
    14*p.consistency + 10*p.wetSkill + 6*p.adaptability) / 100);
}

export function driverAgeFactor(age: number): number {
  return age <= 20 ? 1.6 : age <= 25 ? 1.2 : age <= 32 ? .6 : age <= 36 ? .15 : .05;
}

export function normalizeDriverGrowth(progress: CareerStateV2['driverProgression']) {
  for (const [id, p] of Object.entries(progress)) {
    p.potential = clamp(p.potential ?? getDriverDbById(id)?.potential ?? p.ovr);
    if (typeof p.raceXp !== 'number' || !(p.raceXp >= 0 && p.raceXp < 100)) p.raceXp = 0;
  }
  return progress;
}

export function developDriver(state: CareerStateV2, id: string): Developed {
  const p = getDriverProgress(state, id);
  const db = getDriverDbById(id);
  const seed = p.wetSkill == null && p.consistency == null && p.adaptability == null;
  p.potential ??= db?.potential ?? p.ovr;
  p.raceXp ??= 0;
  p.wetSkill ??= clamp((p.pace + p.smoothness) / 2);
  p.consistency ??= clamp((p.racecraft + 2 * p.smoothness) / 3);
  p.adaptability ??= clamp(p.ovr + ((db?.personality.lineCuriosity ?? .5) - .5) * 20);
  p.seasonMorale = clamp(p.seasonMorale ?? 70, 0, 100);
  p.training ??= newPlan();
  const driver = p as Developed;
  if (seed) {
    // Fit only the three inferred ratings to the starting OVR. Keep all DB race attributes.
    const offset = (100*p.ovr - 30*p.pace - 22*p.racecraft - 18*p.smoothness
      - 14*p.consistency - 10*p.wetSkill - 6*p.adaptability) / 30;
    for (const key of ['consistency', 'wetSkill', 'adaptability'] as const) {
      driver[key] = clamp(driver[key] + offset);
    }
  }
  driver.ovr = computeWeightedOvr(driver);
  return driver;
}

function gainRating(p: Developed, pool: readonly Stat[]) {
  const key = [...pool].sort((a,b) => p[a] - p[b])[0];
  p[key] = Math.min(99, p[key] + 1);
  p.ovr = computeWeightedOvr(p);
}

export function awardRaceXp(state: CareerStateV2, id: string, performance: number) {
  const p = developDriver(state, id);
  p.raceXp += (12 + 28 * Math.max(0, Math.min(1, performance))) * driverAgeFactor(p.age);
  if (p.ovr >= p.potential) {
    p.raceXp = Math.min(99, p.raceXp);
    return;
  }
  if (p.raceXp >= 100) {
    p.raceXp -= 100;
    gainRating(p, stats);
  }
}

export function ageDriver(state: CareerStateV2, id: string) {
  const p = developDriver(state, id);
  p.age++;
  if (p.age >= 35) p.pace = Math.max(1, p.pace - (p.age < 37 ? 1 : p.age === 37 ? 1.5 : 2));
  if (p.age >= 37) p.adaptability = Math.max(1, p.adaptability - 1);
  p.ovr = computeWeightedOvr(p);
  return p;
}

function driverFocus(p: Developed, target: number): keyof typeof focuses {
  const choice = p.training.choice;
  if (Object.keys(focuses).includes(choice)) return choice as keyof typeof focuses;
  if (choice === 'ROOKIE_FAST_TRACK') return p.pace <= p.racecraft ? 'QUALI_PACE' : 'RACECRAFT';
  if (choice === 'AUTO') {
    if (p.seasonMorale < 50) return 'MENTAL_COMPOSURE';
    if (target <= 3 && p.pace < 95) return 'QUALI_PACE';
    if (target >= 8 && p.smoothness < p.ovr + 3) return 'TYRE_MGMT';
  }
  const ranked = [...stats].sort((a,b) => p[a] - p[b]);
  const key = choice === 'MAXIMIZE_STRENGTH' ? ranked.reverse().find(k => p[k] < 99) : ranked[0];
  return ({ pace: 'QUALI_PACE', racecraft: 'RACECRAFT', smoothness: 'TYRE_MGMT', wetSkill: 'WET_WEATHER',
    consistency: 'MENTAL_COMPOSURE', adaptability: 'MENTAL_COMPOSURE' } as const)[key ?? 'pace'];
}

function staffFocus(choice: string, car: boolean, aero: boolean, target: number, round: number): keyof typeof workshops {
  if (Object.keys(workshops).includes(choice)) return choice as keyof typeof workshops;
  const prep = choice === 'NEXT_SEASON_PREP' || (choice === 'AUTO' && round > (target <= 3 ? 18 : 13));
  if (!car) return choice === 'PITWALL_MASTERY' || (choice === 'AUTO' && target <= 5)
    ? 'PITWALL_STRATEGY' : 'RADIO_TELEMETRY';
  if (prep) return 'NEXT_GEN_RESEARCH';
  return aero ? 'AERO_CFD' : 'LIGHTWEIGHT_CHASSIS';
}

export function trainingRoster(state: CareerStateV2, staff: boolean) {
  const target = Number(getPlayerTeam(state).objectiveText.match(/\d+/)?.[0] ?? 6);
  const ids = staff ? [...Object.values(state.carEngineers), ...Object.values(state.raceEngineers)]
    : [...Object.values(state.activeSeats), ...state.academyDriverIds];
  return [...new Set(ids)].filter((id): id is string => !!id).map(id => {
    if (!staff) {
      const p = developDriver(state, id);
      return { id, plan: p.training, focus: driverFocus(p, target), presets: driverPresets,
        manual: Object.keys(focuses), ratings: stats.map(k => [k, p[k]] as const), ovr: p.ovr, morale: p.seasonMorale };
    }
    const car = getCarEngineerById(id);
    const eng = car ?? getRaceEngineerById(id);
    const plan = (state.workshops ??= {})[id] ??= { ...newPlan(), gains: {} };
    const manual = Object.keys(workshops).filter(k => eng && workshops[k as keyof typeof workshops][0] in eng.ratings);
    const presets = staffPresets.filter(k => car ? k !== 'PITWALL_MASTERY' : k !== 'NEXT_SEASON_PREP');
    const focus = staffFocus([...manual, ...presets].includes(plan.choice) ? plan.choice : 'AUTO',
      !!car, car?.role === 'HEAD_OF_AERO', target, state.currentRound);
    return { id, plan, focus, presets, manual, ratings: Object.entries(eng?.ratings ?? {}),
      ovr: eng?.ovr ?? 0, morale: undefined };
  });
}

// Existing R&D, radio and grey-area consumers share these lookups. Restore originals
// before projecting the active save, including when switching teams or careers.
type Engineer = CarEngineerDbEntry | RaceEngineerDbEntry;
const originals = new Map<Engineer, Pick<Engineer, 'ovr' | 'ratings'>>();
export function syncDevelopment(state: CareerStateV2) {
  for (const d of DRIVERS_DATABASE) developDriver(state, d.id);
  for (const [eng, base] of originals) Object.assign(eng, base);
  originals.clear();
  const active = new Set([...Object.values(state.carEngineers), ...Object.values(state.raceEngineers)]);
  for (const [id, plan] of Object.entries(state.workshops ?? {})) {
    if (!active.has(id)) continue;
    const eng = getCarEngineerById(id) ?? getRaceEngineerById(id);
    if (!eng) continue;
    originals.set(eng, { ovr: eng.ovr, ratings: eng.ratings });
    const ratings: Record<string, number> = { ...eng.ratings };
    let gained = 0;
    for (const k of Object.keys(ratings)) {
      const next = clamp(ratings[k] + (plan.gains[k] ?? 0));
      gained += next - ratings[k];
      ratings[k] = next;
    }
    Object.assign(eng, { ratings, ovr: clamp(eng.ovr + gained / Object.keys(ratings).length) });
  }
}

export function trainWeekly(state: CareerStateV2) {
  if (state.lastTrainingDate && Date.parse(state.currentDateIso) - Date.parse(state.lastTrainingDate) < 7 * 86400000) return;
  state.lastTrainingDate = state.currentDateIso;
  syncDevelopment(state);
  for (const { id, plan, focus } of trainingRoster(state, false)) {
    const p = developDriver(state, id);
    const cap = p.potential;
    if (p.ovr >= cap) continue;
    const age = driverAgeFactor(p.age);
    plan.xp += 16 * age * (.6 + state.facilities.raceSimulator.lvl * .15)
      * (.5 + p.seasonMorale / 140) * Math.min(1, (cap - p.ovr + 2) / 10);
    if (plan.xp < 100) continue;
    plan.xp -= 100;
    const pool = focuses[focus as keyof typeof focuses];
    gainRating(p, pool);
  }
  for (const { id, focus } of trainingRoster(state, true)) {
    const plan = state.workshops![id];
    const eng = getCarEngineerById(id) ?? getRaceEngineerById(id);
    if (!eng) continue;
    plan.xp += 12;
    if (plan.xp < 100) continue;
    plan.xp -= 100;
    const ratings: Record<string, number> = { ...eng.ratings };
    const key = [...workshops[focus as keyof typeof workshops]].sort((a,b) => ratings[a] - ratings[b])[0];
    if (ratings[key] < 99) plan.gains[key] = (plan.gains[key] ?? 0) + 1;
  }
  syncDevelopment(state);
}
