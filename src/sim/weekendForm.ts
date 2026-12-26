/** Repeatable variation between weekends, sessions and drivers. The live 3D race and the quick simulation share it. */
function unit(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  // Final mix, so that seeds that differ only in the last character are not close to each other.
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Bell-shaped value in -1..1. */
export function bell(seed: string): number {
  return (unit(`${seed}:a`) + unit(`${seed}:b`) + unit(`${seed}:c`)) / 1.5 - 1;
}

/** How well the circuit suits this car this weekend (same for both cars) times the driver's form in this session. */
export function weekendForm(weekend: string, session: string, teamShort: string, code: string): number {
  // Q1, Q2 and Q3 are one outing.
  const outing = session.replace(/[123]$/, '');
  return (1 + bell(`${weekend}:car:${teamShort}`) * 0.006) * (1 + bell(`${weekend}:${outing}:driver:${code}`) * 0.005);
}
