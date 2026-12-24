import type { WeekendSessionId } from '../types';

/**
 * Official FIA Formula 1 World Championship 2026 calendar (24 rounds) and the
 * real 3-day race-weekend timetable used by the Team Principal Hub.
 *
 * Single source of truth for:
 *  - `src/ui/gameMenu.ts` (Home dashboard + Calendar tab)
 *  - `src/main.ts` (HUD day/session labels, sprint points, weekend format)
 *  - `src/sim/weekend.ts` (sprint vs standard session sequence)
 */

export type SessionDay = 'THU' | 'FRI' | 'SAT' | 'SUN';
export type RaceTimeOfDay = 'DAY' | 'TWILIGHT' | 'NIGHT';

/** Parc Fermé state for a single session slot (setup tuner availability). */
export type SessionSetupState = 'OPEN' | 'LOCKED' | 'REOPENED';

export interface WeekendSessionSlot {
  id: WeekendSessionId;
  label: string;
  day: SessionDay;
  /** 1-based day of the race weekend (Day 1 / Day 2 / Day 3) */
  dayIndex: 1 | 2 | 3;
  /** Local circuit time, e.g. `14:30` */
  time: string;
  /** Real FIA session length label */
  duration: string;
  /** Setup tuner availability while this session is running */
  setup: SessionSetupState;
}

export interface CalendarRound2026 {
  round: number;
  gp: string;
  circuit: string;
  location: string;
  country: string;
  /** Human readable weekend dates, e.g. `10–12 Apr` */
  dates: string;
  /** ISO start date (Day 1) used for schedule math & career saves */
  startDate: string;
  isSprint: boolean;
  /** Baku (R17) & Las Vegas (R22) run Thursday–Friday–Saturday */
  isSaturdayRace: boolean;
  laps: number;
  trackLengthM: number;
  timeOfDay: RaceTimeOfDay;
  /** Key resolved by `createWeatherSystem(climateKey)` in `src/sim/weather.ts` */
  climateKey: string;
  /** True only for the fully modelled 3D circuit (Bahrain 1:1) */
  is3dReady: boolean;
}

/** Official Sprint points: Top 8 only, no Fastest Lap point. */
export const SPRINT_POINTS: readonly number[] = [8, 7, 6, 5, 4, 3, 2, 1];

/** Official Grand Prix points: Top 10 (FIA 2025/2026: no Fastest Lap bonus point). */
export const GP_POINTS: readonly number[] = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];

/** Official FIA Formula 1 World Championship 2026 — 24 rounds, 6 Sprint weekends. */
export const CALENDAR_2026: readonly CalendarRound2026[] = [
  {
    round: 1,
    gp: 'AUSTRALIAN GRAND PRIX',
    circuit: 'Albert Park Circuit',
    location: 'Melbourne',
    country: 'Australia',
    dates: '6–8 Mar',
    startDate: '2026-03-06',
    isSprint: false,
    isSaturdayRace: false,
    laps: 58,
    trackLengthM: 5278,
    timeOfDay: 'DAY',
    climateKey: 'melbourne',
    is3dReady: true,
  },
  {
    round: 2,
    gp: 'CHINESE GRAND PRIX',
    circuit: 'Shanghai International Circuit',
    location: 'Shanghai',
    country: 'China',
    dates: '13–15 Mar',
    startDate: '2026-03-13',
    isSprint: true,
    isSaturdayRace: false,
    laps: 56,
    trackLengthM: 5451,
    timeOfDay: 'DAY',
    climateKey: 'shanghai',
    is3dReady: true,
  },
  {
    round: 3,
    gp: 'JAPANESE GRAND PRIX',
    circuit: 'Suzuka International Racing Course',
    location: 'Suzuka',
    country: 'Japan',
    dates: '27–29 Mar',
    startDate: '2026-03-27',
    isSprint: false,
    isSaturdayRace: false,
    laps: 53,
    trackLengthM: 5807,
    timeOfDay: 'DAY',
    climateKey: 'suzuka',
    is3dReady: true,
  },
  {
    round: 4,
    gp: 'BAHRAIN GRAND PRIX',
    circuit: 'Bahrain International Circuit',
    location: 'Sakhir',
    country: 'Bahrain',
    dates: '10–12 Apr',
    startDate: '2026-04-10',
    isSprint: false,
    isSaturdayRace: false,
    laps: 57,
    trackLengthM: 5412,
    timeOfDay: 'TWILIGHT',
    climateKey: 'bahrain',
    is3dReady: true,
  },
  {
    round: 5,
    gp: 'SAUDI ARABIAN GRAND PRIX',
    circuit: 'Jeddah Corniche Circuit',
    location: 'Jeddah',
    country: 'Saudi Arabia',
    dates: '17–19 Apr',
    startDate: '2026-04-17',
    isSprint: false,
    isSaturdayRace: false,
    laps: 50,
    trackLengthM: 6174,
    timeOfDay: 'NIGHT',
    climateKey: 'jeddah',
    is3dReady: true,
  },
  {
    round: 6,
    gp: 'MIAMI GRAND PRIX',
    circuit: 'Miami International Autodrome',
    location: 'Miami',
    country: 'USA',
    dates: '1–3 May',
    startDate: '2026-05-01',
    isSprint: true,
    isSaturdayRace: false,
    laps: 57,
    trackLengthM: 5412,
    timeOfDay: 'DAY',
    climateKey: 'miami',
    is3dReady: true,
  },
  {
    round: 7,
    gp: 'CANADIAN GRAND PRIX',
    circuit: 'Circuit Gilles Villeneuve',
    location: 'Montreal',
    country: 'Canada',
    dates: '22–24 May',
    startDate: '2026-05-22',
    isSprint: true,
    isSaturdayRace: false,
    laps: 70,
    trackLengthM: 4361,
    timeOfDay: 'DAY',
    climateKey: 'montreal',
    is3dReady: true,
  },
  {
    round: 8,
    gp: 'MONACO GRAND PRIX',
    circuit: 'Circuit de Monaco',
    location: 'Monte Carlo',
    country: 'Monaco',
    dates: '5–7 Jun',
    startDate: '2026-06-05',
    isSprint: false,
    isSaturdayRace: false,
    laps: 78,
    trackLengthM: 3337,
    timeOfDay: 'DAY',
    climateKey: 'monaco',
    is3dReady: true,
  },
  {
    round: 9,
    gp: 'BARCELONA-CATALUNYA GRAND PRIX',
    circuit: 'Circuit de Barcelona-Catalunya',
    location: 'Barcelona',
    country: 'Spain',
    dates: '12–14 Jun',
    startDate: '2026-06-12',
    isSprint: false,
    isSaturdayRace: false,
    laps: 66,
    trackLengthM: 4657,
    timeOfDay: 'DAY',
    climateKey: 'barcelona',
    is3dReady: true,
  },
  {
    round: 10,
    gp: 'AUSTRIAN GRAND PRIX',
    circuit: 'Red Bull Ring',
    location: 'Spielberg',
    country: 'Austria',
    dates: '26–28 Jun',
    startDate: '2026-06-26',
    isSprint: false,
    isSaturdayRace: false,
    laps: 71,
    trackLengthM: 4326,
    timeOfDay: 'DAY',
    climateKey: 'austria',
    is3dReady: true,
  },
  {
    round: 11,
    gp: 'BRITISH GRAND PRIX',
    circuit: 'Silverstone Circuit',
    location: 'Silverstone',
    country: 'UK',
    dates: '3–5 Jul',
    startDate: '2026-07-03',
    isSprint: true,
    isSaturdayRace: false,
    laps: 52,
    trackLengthM: 5891,
    timeOfDay: 'DAY',
    climateKey: 'silverstone',
    is3dReady: true,
  },
  {
    round: 12,
    gp: 'BELGIAN GRAND PRIX',
    circuit: 'Circuit de Spa-Francorchamps',
    location: 'Stavelot',
    country: 'Belgium',
    dates: '17–19 Jul',
    startDate: '2026-07-17',
    isSprint: false,
    isSaturdayRace: false,
    laps: 44,
    trackLengthM: 7004,
    timeOfDay: 'DAY',
    climateKey: 'spa',
    is3dReady: true,
  },
  {
    round: 13,
    gp: 'HUNGARIAN GRAND PRIX',
    circuit: 'Hungaroring',
    location: 'Budapest',
    country: 'Hungary',
    dates: '24–26 Jul',
    startDate: '2026-07-24',
    isSprint: false,
    isSaturdayRace: false,
    laps: 70,
    trackLengthM: 4381,
    timeOfDay: 'DAY',
    climateKey: 'hungaroring',
    is3dReady: true,
  },
  {
    round: 14,
    gp: 'DUTCH GRAND PRIX',
    circuit: 'Circuit Zandvoort',
    location: 'Zandvoort',
    country: 'Netherlands',
    dates: '21–23 Aug',
    startDate: '2026-08-21',
    isSprint: true,
    isSaturdayRace: false,
    laps: 72,
    trackLengthM: 4259,
    timeOfDay: 'DAY',
    climateKey: 'zandvoort',
    is3dReady: true,
  },
  {
    round: 15,
    gp: 'ITALIAN GRAND PRIX',
    circuit: 'Autodromo Nazionale Monza',
    location: 'Monza',
    country: 'Italy',
    dates: '4–6 Sep',
    startDate: '2026-09-04',
    isSprint: false,
    isSaturdayRace: false,
    laps: 53,
    trackLengthM: 5793,
    timeOfDay: 'DAY',
    climateKey: 'monza',
    is3dReady: false,
  },
  {
    round: 16,
    gp: 'SPANISH GRAND PRIX (MADRID)',
    circuit: 'Madrid Street Circuit',
    location: 'Madrid',
    country: 'Spain',
    dates: '11–13 Sep',
    startDate: '2026-09-11',
    isSprint: false,
    isSaturdayRace: false,
    laps: 57,
    trackLengthM: 5474,
    timeOfDay: 'DAY',
    climateKey: 'madrid',
    is3dReady: false,
  },
  {
    round: 17,
    gp: 'AZERBAIJAN GRAND PRIX',
    circuit: 'Baku City Circuit',
    location: 'Baku',
    country: 'Azerbaijan',
    dates: '24–26 Sep',
    startDate: '2026-09-24',
    isSprint: false,
    isSaturdayRace: true,
    laps: 51,
    trackLengthM: 6003,
    timeOfDay: 'DAY',
    climateKey: 'baku',
    is3dReady: false,
  },
  {
    round: 18,
    gp: 'SINGAPORE GRAND PRIX',
    circuit: 'Marina Bay Street Circuit',
    location: 'Singapore',
    country: 'Singapore',
    dates: '9–11 Oct',
    startDate: '2026-10-09',
    isSprint: true,
    isSaturdayRace: false,
    laps: 62,
    trackLengthM: 4940,
    timeOfDay: 'NIGHT',
    climateKey: 'singapore',
    is3dReady: false,
  },
  {
    round: 19,
    gp: 'UNITED STATES GRAND PRIX',
    circuit: 'Circuit of the Americas',
    location: 'Austin',
    country: 'USA',
    dates: '23–25 Oct',
    startDate: '2026-10-23',
    isSprint: false,
    isSaturdayRace: false,
    laps: 56,
    trackLengthM: 5513,
    timeOfDay: 'DAY',
    climateKey: 'austin',
    is3dReady: false,
  },
  {
    round: 20,
    gp: 'MEXICO CITY GRAND PRIX',
    circuit: 'Autódromo Hermanos Rodríguez',
    location: 'Mexico City',
    country: 'Mexico',
    dates: '30 Oct–1 Nov',
    startDate: '2026-10-30',
    isSprint: false,
    isSaturdayRace: false,
    laps: 71,
    trackLengthM: 4304,
    timeOfDay: 'DAY',
    climateKey: 'mexico',
    is3dReady: false,
  },
  {
    round: 21,
    gp: 'SÃO PAULO GRAND PRIX',
    circuit: 'Interlagos Circuit',
    location: 'São Paulo',
    country: 'Brazil',
    dates: '6–8 Nov',
    startDate: '2026-11-06',
    isSprint: false,
    isSaturdayRace: false,
    laps: 71,
    trackLengthM: 4309,
    timeOfDay: 'DAY',
    climateKey: 'interlagos',
    is3dReady: false,
  },
  {
    round: 22,
    gp: 'LAS VEGAS GRAND PRIX',
    circuit: 'Las Vegas Strip Circuit',
    location: 'Las Vegas',
    country: 'USA',
    dates: '19–21 Nov',
    startDate: '2026-11-19',
    isSprint: false,
    isSaturdayRace: true,
    laps: 50,
    trackLengthM: 6201,
    timeOfDay: 'NIGHT',
    climateKey: 'lasvegas',
    is3dReady: false,
  },
  {
    round: 23,
    gp: 'QATAR GRAND PRIX',
    circuit: 'Lusail International Circuit',
    location: 'Lusail',
    country: 'Qatar',
    dates: '27–29 Nov',
    startDate: '2026-11-27',
    isSprint: false,
    isSaturdayRace: false,
    laps: 57,
    trackLengthM: 5419,
    timeOfDay: 'NIGHT',
    climateKey: 'lusail',
    is3dReady: false,
  },
  {
    round: 24,
    gp: 'ABU DHABI GRAND PRIX',
    circuit: 'Yas Marina Circuit',
    location: 'Yas Marina',
    country: 'Abu Dhabi',
    dates: '4–6 Dec',
    startDate: '2026-12-04',
    isSprint: false,
    isSaturdayRace: false,
    laps: 58,
    trackLengthM: 5281,
    timeOfDay: 'TWILIGHT',
    climateKey: 'yasmarina',
    is3dReady: false,
  },
];

const DAY_SETS: Record<'THU' | 'FRI', [SessionDay, SessionDay, SessionDay]> = {
  FRI: ['FRI', 'SAT', 'SUN'],
  THU: ['THU', 'FRI', 'SAT'],
};

const LOCAL_TIMES: Record<RaceTimeOfDay, Record<string, string>> = {
  DAY: {
    FP1: '13:30',
    FP2: '17:00',
    FP3: '12:30',
    Q1: '16:00',
    Q2: '16:22',
    Q3: '16:41',
    RACE: '15:00',
  },
  TWILIGHT: {
    FP1: '14:30',
    FP2: '18:00',
    FP3: '15:30',
    Q1: '19:00',
    Q2: '19:22',
    Q3: '19:41',
    RACE: '18:00',
  },
  NIGHT: {
    FP1: '16:30',
    FP2: '20:00',
    FP3: '17:30',
    Q1: '21:00',
    Q2: '21:22',
    Q3: '21:41',
    RACE: '20:00',
  },
};

/** Sprint weekend local times (Sprint Qualifying on Day 1, Sprint + GP Quali on Day 2). */
const SPRINT_TIMES = {
  FP1: '12:30',
  SQ1: '16:30',
  SQ2: '16:46',
  SQ3: '17:00',
  SPRINT: '12:00',
  Q1: '16:00',
  Q2: '16:22',
  Q3: '16:41',
  RACE: '15:00',
} as const;

export const CALENDAR_ROUND_COUNT = CALENDAR_2026.length;

export function getRound(round: number): CalendarRound2026 {
  return findRound(round) ?? CALENDAR_2026[CALENDAR_2026.length - 1];
}

function findRound(round: number): CalendarRound2026 | undefined {
  return CALENDAR_2026.find((r) => r.round === round);
}

export function getNextRound(round: number): CalendarRound2026 {
  return getRound(Math.min(CALENDAR_ROUND_COUNT, round + 1));
}

export function getWeekendDays(round: CalendarRound2026): [SessionDay, SessionDay, SessionDay] {
  return DAY_SETS[round.isSaturdayRace ? 'THU' : 'FRI'];
}

/** Builds the real 3-day timetable (Standard: 18 rounds / Sprint: 6 rounds). */
export function buildWeekendSchedule(round: CalendarRound2026): WeekendSessionSlot[] {
  const [d1, d2, d3] = getWeekendDays(round);
  const times = LOCAL_TIMES[round.timeOfDay];
  const raceTime = round.isSprint ? SPRINT_TIMES.RACE : times.RACE;

  if (round.isSprint) {
    return [
      { id: 'FP1', label: 'FP1', day: d1, dayIndex: 1, time: SPRINT_TIMES.FP1, duration: '60 min', setup: 'OPEN' },
      { id: 'SQ1', label: 'SQ1', day: d1, dayIndex: 1, time: SPRINT_TIMES.SQ1, duration: '12 min', setup: 'LOCKED' },
      { id: 'SQ2', label: 'SQ2', day: d1, dayIndex: 1, time: SPRINT_TIMES.SQ2, duration: '10 min', setup: 'LOCKED' },
      { id: 'SQ3', label: 'SQ3', day: d1, dayIndex: 1, time: SPRINT_TIMES.SQ3, duration: '8 min', setup: 'LOCKED' },
      { id: 'SPRINT', label: 'SPRINT', day: d2, dayIndex: 2, time: SPRINT_TIMES.SPRINT, duration: '~100 km', setup: 'REOPENED' },
      { id: 'Q1', label: 'Q1', day: d2, dayIndex: 2, time: SPRINT_TIMES.Q1, duration: '18 min', setup: 'LOCKED' },
      { id: 'Q2', label: 'Q2', day: d2, dayIndex: 2, time: SPRINT_TIMES.Q2, duration: '15 min', setup: 'LOCKED' },
      { id: 'Q3', label: 'Q3', day: d2, dayIndex: 2, time: SPRINT_TIMES.Q3, duration: '12 min', setup: 'LOCKED' },
      { id: 'RACE', label: 'RACE', day: d3, dayIndex: 3, time: raceTime, duration: '> 305 km', setup: 'LOCKED' },
    ];
  }

  return [
    { id: 'FP1', label: 'FP1', day: d1, dayIndex: 1, time: times.FP1, duration: '60 min', setup: 'OPEN' },
    { id: 'FP2', label: 'FP2', day: d1, dayIndex: 1, time: times.FP2, duration: '60 min', setup: 'OPEN' },
    { id: 'FP3', label: 'FP3', day: d2, dayIndex: 2, time: times.FP3, duration: '60 min', setup: 'OPEN' },
    { id: 'Q1', label: 'Q1', day: d2, dayIndex: 2, time: times.Q1, duration: '18 min', setup: 'LOCKED' },
    { id: 'Q2', label: 'Q2', day: d2, dayIndex: 2, time: times.Q2, duration: '15 min', setup: 'LOCKED' },
    { id: 'Q3', label: 'Q3', day: d2, dayIndex: 2, time: times.Q3, duration: '12 min', setup: 'LOCKED' },
    { id: 'RACE', label: 'RACE', day: d3, dayIndex: 3, time: raceTime, duration: '> 305 km', setup: 'LOCKED' },
  ];
}

export function getSessionSlot(
  round: CalendarRound2026,
  sessionId: WeekendSessionId,
): WeekendSessionSlot | undefined {
  return buildWeekendSchedule(round).find((s) => s.id === sessionId);
}

/** e.g. `FRI · FP1` — used by the in-race HUD session label. */
export function formatSessionDay(
  round: CalendarRound2026,
  sessionId: WeekendSessionId,
): string {
  const slot = getSessionSlot(round, sessionId);
  return slot ? `${slot.day} · ${slot.id}` : sessionId;
}

export function getSessionSetupState(
  round: CalendarRound2026,
  sessionId: WeekendSessionId,
): SessionSetupState {
  return getSessionSlot(round, sessionId)?.setup ?? 'LOCKED';
}

export function getParcFermeBadge(state: SessionSetupState): string {
  if (state === 'OPEN') return 'SETUP OPEN';
  if (state === 'REOPENED') return 'PARC FERMÉ OPENS';
  return 'PARC FERMÉ';
}

export function getRaceStartTime(round: CalendarRound2026): string {
  return buildWeekendSchedule(round).find((s) => s.id === 'RACE')?.time ?? '15:00';
}

/** `2026-04-10` -> `10 Apr 2026` */
export function formatStartDate(round: CalendarRound2026): string {
  const [y, m, d] = round.startDate.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d} ${months[(m ?? 1) - 1]} ${y}`;
}

/** Total dry-race distance in km (used for calendar tooltips). */
export function getRaceDistanceKm(round: CalendarRound2026): number {
  return Math.round((round.laps * round.trackLengthM) / 1000);
}

