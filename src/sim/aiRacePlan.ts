import type { DriverState, TyreCompound } from '../types';
import { RACE_ENGINEERS_DATABASE, type RaceEngineerDbEntry } from '../data/engineersDatabase';
import { hashUnit } from './raceStrategyPlanner';
import { getTeamProfile } from './teamStrategy';

/** Strategy templates an AI pitwall can pick; same ideas as the player's planner presets. */
export type AiStrategyTemplate = 'BASELINE' | 'UNDERCUT' | 'OVERCUT' | 'SOFT_ATTACK' | 'HARD_REVERSE' | 'EXTRA_STOP';

/** One car's race approach: a template shaped by driver, team and the quality of its race engineer. */
export interface AiRacePlan {
  template: AiStrategyTemplate;
  /** Engineer `strategyCalls`, 0..100. */
  engineerRating: number;
  /** Preferred dry tyre for the start (weather and stock still win). */
  startCompound: TyreCompound;
  /** Added to the team's tyre-life pit threshold: positive boxes earlier. */
  pitThresholdShift: number;
  /** Multiplies the team's undercut bias. */
  undercutMult: number;
  /** Added to the tyre-life limit for a cheap SC/VSC stop: negative misses chances. */
  scShift: number;
  /** Multiplies how early the pitwall dares a wet/dry crossover. */
  weatherRiskMult: number;
  /** How far the engineer over- (+) or underestimates (-) the rain to come, redrawn every eight laps. */
  weatherMisreads: readonly number[];
  /** One-step compound preference for the next stints: -1 softer, +1 harder. */
  compoundBias: -1 | 0 | 1;
}

const TEMPLATES: AiStrategyTemplate[] = ['BASELINE', 'UNDERCUT', 'OVERCUT', 'SOFT_ATTACK', 'HARD_REVERSE', 'EXTRA_STOP'];

const TEMPLATE_SHAPE: Record<
  AiStrategyTemplate,
  { shift: number; undercut: number; bias: -1 | 0 | 1; start: TyreCompound }
> = {
  BASELINE: { shift: 0, undercut: 1, bias: 0, start: 'MEDIUM' },
  UNDERCUT: { shift: 5, undercut: 1.25, bias: 0, start: 'MEDIUM' },
  OVERCUT: { shift: -5, undercut: 0.6, bias: 1, start: 'MEDIUM' },
  SOFT_ATTACK: { shift: 2, undercut: 1.1, bias: 0, start: 'SOFT' },
  HARD_REVERSE: { shift: -3, undercut: 0.7, bias: -1, start: 'HARD' },
  EXTRA_STOP: { shift: 8, undercut: 1.15, bias: -1, start: 'SOFT' },
};

const DEFAULT_ENGINEER_RATING = 72;

/** The engineer on an AI car's radio: paired driver first, then known affinity, then anyone of that team. */
export function findAiRaceEngineer(
  code: string,
  teamShort: string,
  unavailableIds: readonly string[] = [],
): RaceEngineerDbEntry | undefined {
  const free = (e: RaceEngineerDbEntry) => !unavailableIds.includes(e.id);
  return (
    RACE_ENGINEERS_DATABASE.find((e) => e.pairedDriverCode === code && free(e)) ??
    RACE_ENGINEERS_DATABASE.find((e) => (e.baseAffinityDrivers[code] ?? 0) >= 60 && free(e)) ??
    RACE_ENGINEERS_DATABASE.find((e) => e.currentTeamShort === teamShort && free(e))
  );
}

function templateScore(t: AiStrategyTemplate, d: DriverState, gridPos: number, undercutBias: number): number {
  const aggr = d.personality.aggression;
  const smooth = d.personality.trackUse;
  switch (t) {
    case 'BASELINE': return 0.5;
    case 'UNDERCUT': return 0.12 + 0.35 * undercutBias + 0.2 * aggr;
    case 'OVERCUT': return 0.14 + 0.35 * (1 - undercutBias) + 0.2 * smooth;
    case 'SOFT_ATTACK': return 0.18 + 0.4 * aggr + (gridPos <= 8 ? 0.06 : -0.02);
    // Starting on hards only pays off when there is little track position to lose.
    case 'HARD_REVERSE': return gridPos >= 11 ? 0.5 + 0.012 * (gridPos - 11) : 0.05;
    case 'EXTRA_STOP': return 0.12 + 0.3 * aggr + 0.2 * undercutBias;
  }
}

/** Deterministic: the same car, race and engineer always give the same plan. */
export function createAiRacePlan(
  d: DriverState,
  gridPos: number,
  engineerRating: number | undefined,
  raceSeed: string,
  isSprint: boolean,
  mateTemplate?: AiStrategyTemplate,
): AiRacePlan {
  const rating = Math.max(0, Math.min(100, engineerRating ?? DEFAULT_ENGINEER_RATING));
  const error = Math.max(0, Math.min(1, (100 - rating) / 50));
  const seed = `${raceSeed}:${d.code}`;
  const undercutBias = getTeamProfile(d.teamShort).undercutBias;

  // A weak engineer reads the race less clearly, so luck weighs more than fit in the choice.
  let template: AiStrategyTemplate = 'BASELINE';
  let best = -Infinity;
  for (const t of TEMPLATES) {
    const score =
      templateScore(t, d, gridPos, undercutBias) +
      hashUnit(`${seed}:${t}`) * (0.45 + 0.3 * error) -
      (t === mateTemplate ? 0.3 : 0);
    if (score > best) {
      best = score;
      template = t;
    }
  }

  const shape = TEMPLATE_SHAPE[template];
  const timingError = (hashUnit(`${seed}:timing`) * 2 - 1) * 9 * error;
  const misreadsCompound = hashUnit(`${seed}:compound`) < 0.45 * Math.max(0, error - 0.25);
  return {
    template,
    engineerRating: rating,
    // Near the front the extra launch grip of softs is worth a shorter first stint.
    startCompound: isSprint ? 'MEDIUM'
      : template === 'BASELINE' && gridPos <= 6 && hashUnit(`${seed}:start`) < 0.6 ? 'SOFT' : shape.start,
    pitThresholdShift: shape.shift + timingError,
    undercutMult: shape.undercut * (1 - 0.35 * error),
    scShift: -12 * error,
    weatherRiskMult: 1 - 0.4 * error,
    weatherMisreads: [0, 1, 2, 3].map((k) => (hashUnit(`${seed}:radar:${k}`) * 2 - 1) * (0.05 + 0.75 * error)),
    compoundBias: misreadsCompound ? (shape.bias === 1 ? -1 : 1) : shape.bias,
  };
}
