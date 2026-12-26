import type { BahrainTrack } from './bahrainTrack';
import { repaintPitBoxes } from './pitMarkings';
import { applyGarageOrder, DEFAULT_GARAGE_TEAMS, type TeamGarageSpec } from './trackShared';

/**
 * Gives every entrant of the career garage order its pit box, and makes the garages (name, colour, bay) follow
 * the same order, so cars, crew and garage always agree. `order[0]` gets the box closest to the pit exit.
 * Call once on a freshly built track, before the pit crew is created. An empty order keeps the default boxes.
 */
export function assignPitBoxes(track: BahrainTrack, order: readonly string[], extraTeam?: TeamGarageSpec): void {
  const lane = track.pitLaneInfo;
  // Forward distance to pit exit handles tracks crossing the lap boundary.
  const toExit = (t: number) => (lane.exitT - t + 1) % 1;
  const defaults = Object.values(lane.teamBoxes);
  if (lane.spareBoxT !== undefined && order.length > defaults.length) defaults.push(lane.spareBoxT);
  const slots = [...new Set(defaults)].sort((a, b) => toExit(a) - toExit(b));
  if (!order.length || slots.length < 2) return;
  const boxes: Record<string, number> = {};
  order.forEach((team, i) => {
    // Fit a 12th entrant inside the existing garage span on 11-box tracks.
    if (order.length <= slots.length || i === 0) boxes[team] = slots[i];
    else if (i === order.length - 1) boxes[team] = slots[slots.length - 1];
    else {
      const span = toExit(slots[slots.length - 1]) - toExit(slots[0]);
      boxes[team] = (slots[0] - (span * i) / (order.length - 1) + 1) % 1;
    }
  });
  const before = lane.teamBoxes;
  lane.teamBoxes = boxes;

  if (extraTeam && lane.teamColors[extraTeam.code] === undefined) {
    lane.teamColors[extraTeam.code] = extraTeam.color;
  }
  const specs = DEFAULT_GARAGE_TEAMS.map((t) => ({ ...t, color: lane.teamColors[t.code] ?? t.color }));
  if (extraTeam && !specs.some((t) => t.code === extraTeam.code)) specs.push(extraTeam);
  const spanM = applyGarageOrder(track.group, before, boxes, specs);
  if (order.length > Object.keys(before).length) {
    // Narrower bays: park the two cars inside the stalls that are really painted
    if (spanM !== null) lane.garageBaySpanM = spanM;
    repaintPitBoxes(track);
  }
}
