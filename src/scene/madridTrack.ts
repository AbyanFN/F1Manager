import * as THREE from 'three';
import {
  MADRID_HALF_WIDTH,
  MADRID_KERB_WIDTH,
  buildMadridTrackProfile,
} from '../sim/madridGeometry';
import type { BahrainTrack, BroadcastCam } from './bahrainTrack';
import {
  MADRID_BRIDGES,
  MADRID_BUILDINGS,
  MADRID_FORESTS,
  MADRID_GARDENS,
  MADRID_GRASS,
  MADRID_HALLS,
  MADRID_PARKS,
  MADRID_PIT_WAY,
  MADRID_TREE_ROWS,
  MADRID_WATERS,
  type MadridPt,
} from './madridTrackData';
import {
  DEFAULT_GARAGE_TEAMS,
  DEFAULT_TEAM_COLORS,
  type TrackFrame,
  buildRibbonGeometry,
  createGrandstand,
  createTrackClearanceHelper,
  makeAsphaltTexture,
  makeBannerTexture,
  makeBrakingBoardTexture,
  makeCheckeredLineTexture,
  makeCrowdTexture,
  makeFloodlightGlowTexture,
  makeGroundTexture,
  makeKerbTexture,
  makeRunoffTexture,
  buildTeamGarageBays,
  GARAGE_BAY_SPAN_M,
  drapeAlongPitRoad,
  sampleTrackFrame,
  validateIndexedGeometries,
} from './trackShared';

/**
 * MadRing — Circuito de Madrid / IFEMA (Spanish GP, Round 16, DAY, 57 laps) — 1:1 3D circuit.
 * 1:1 centreline from OpenStreetMap relation 18813472 ("MadRing", 22 GP ways, 215 nodes,
 * raw 5,429.01 m scaled to exactly 5,414.0 m 3D arc length, 22 official turns + Curve 23,
 * clockwise, real EU-DEM 25 m elevation +2.00..+33.41 m, official variable width 12-25 m).
 *
 * Verified against madring.com circuit page + official map SVG + OSM pit way 1552567031:
 *  - RIGHT-hand (+1) pit lane leaves the main straight afterSF 4,885 m and rejoins afterSF 188 m:
 *    custom OSM pit curve (entry north, long west-bound pit straight, southwest rejoin), fast
 *    lane = pit-curve centre, box lane +6.6 m, garages facade +11.4 m, two 129 m pit buildings (6 + 5 teams),
 *    continuous pit wall (s 245..594 m) with red cap + 8 m embankment skirts on both sides.
 *  - Real IFEMA Madrid exhibition halls (11 OSM footprints: P1/P2/P3/P4/P6/P8/P9/P10/P12/P14/CCN),
 *    paddock slab + 11 team trucks, 27 OSM city buildings, 8-tower distant Madrid skyline,
 *    14 pushed-clear grandstands, 18 braking boards, 28 floodlight masts, OSM woodland/parks.
 *  - Landmarks: cantilever start gantry over S/F (single pylon on the left because the right
 *    side is occupied by the live pit lane + pit building), M-11 trunk_link overpass (OSM
 *    34049818, 12-segment polyline deck, piers only at verified clear stations), pedestrian
 *    footbridge OSM 516431587 at T18, T5-T6 tunnel portal (visual tube on the left), 22 grid boxes.
 *  - Strict zero-intrusion clearance checks (`createTrackClearanceHelper` + custom pit corridor)
 *    on every structure, tree, pole, hall, and terrain vertex so the entire 5,414 m track &
 *    pit corridor is 100% clear.
 */

// =====================================================================================
// Exported pit-lane contract (OSM pit curve up to the pit straight, 698 m arc length)
// =====================================================================================
export const MADRID_PIT_ENTRY_AFTERSF = 4885;
// The OSM exit is at 458 m, after T1-T2; the game rejoins just before T1 so a stop stays within the 34 s pit-road limit.
export const MADRID_PIT_EXIT_AFTERSF = 188;
/** From here (m after S/F) the pit road leaves the OSM straight and closes in on the track. */
const MADRID_PIT_MERGE_AFTERSF = 95;
const MADRID_PIT_MERGE_LAT = 11.45;
/** OSM nodes kept: entry road up to the start of the long pit straight. */
const MADRID_PIT_OSM_NODES = 4;
export const MADRID_PIT_FAST_LAT = 11.4;
export const MADRID_PIT_BOX_LAT = 18.0;
export const MADRID_PIT_LANE_HALF = 3.6;
export const MADRID_PIT_BOX_REL = 6.6;
export const MADRID_PIT_GARAGE_REL = 11.4;
export const MADRID_SF_T = 0.06;

const wrap01 = (x: number): number => ((x % 1) + 1) % 1;

/**
 * Pit-lane left/right lateral edges (m, + = right of travel) relative to the pit curve at `s` metres.
 * The right edge is capped at +7.0 m along the first 234 m because IFEMA Hall P12's real
 * OSM facade runs only 8.2-10.5 m from the pit-entry lane; it then widens to the full +11.4 m
 * garage apron from s 236..248 (before the first pit box at s 258 m), holds
 * +11.4 m until s 600 (past the parked Safety Car), and tapers back to +3.6 m by s 632.
 */
export function madridPitEdges(s: number): { left: number; right: number } {
  const x = Math.max(0, s);
  let right = MADRID_PIT_LANE_HALF;
  if (x <= 45) right = THREE.MathUtils.lerp(MADRID_PIT_LANE_HALF, 7.0, x / 45);
  else if (x <= 236) right = 7.0;
  else if (x <= 248) right = THREE.MathUtils.lerp(7.0, MADRID_PIT_GARAGE_REL, (x - 236) / 12);
  else if (x <= 600) right = MADRID_PIT_GARAGE_REL;
  else if (x <= 632) right = THREE.MathUtils.lerp(MADRID_PIT_GARAGE_REL, MADRID_PIT_LANE_HALF, (x - 600) / 32);
  return { left: -MADRID_PIT_LANE_HALF, right };
}

export interface MadridPitCurve {
  pitCurve: THREE.CatmullRomCurve3;
  pitLen: number;
  entryT: number;
  exitT: number;
  total: number;
}

/**
 * Builds the authoritative pit-lane curve from OSM way 1552567031 (`MADRID_PIT_WAY`) snapped
 * to the main centreline at entry/exit. Shared by the scene and the headless corridor audit.
 */
export function buildMadridPitCurve(trackCurve: THREE.CatmullRomCurve3): MadridPitCurve {
  const length = trackCurve.getLength();
  const entryT = wrap01(MADRID_SF_T + MADRID_PIT_ENTRY_AFTERSF / length);
  const exitT = wrap01(MADRID_SF_T + MADRID_PIT_EXIT_AFTERSF / length);
  const total = wrap01(exitT - entryT);
  const rawPit: [number, number][] = MADRID_PIT_WAY.slice(0, MADRID_PIT_OSM_NODES).map(
    (p) => [p.x, p.z] as [number, number],
  );
  const p0 = trackCurve.getPointAt(entryT);
  rawPit[0][0] = p0.x;
  rawPit[0][1] = p0.z;
  // Merge: the lateral offset to the centreline eases from the pit straight down to zero at the exit
  const mergeM = MADRID_PIT_EXIT_AFTERSF - MADRID_PIT_MERGE_AFTERSF;
  const steps = Math.ceil(mergeM / 8);
  for (let i = 0; i <= steps; i++) {
    const k = i / steps;
    const t = wrap01(MADRID_SF_T + (MADRID_PIT_MERGE_AFTERSF + mergeM * k) / length);
    const p = trackCurve.getPointAt(t);
    const tan = trackCurve.getTangentAt(t);
    const inv = 1 / Math.hypot(tan.x, tan.z);
    const lat = MADRID_PIT_MERGE_LAT * (1 - k * k * (3 - 2 * k));
    rawPit.push([p.x - tan.z * inv * lat, p.z + tan.x * inv * lat]);
  }
  const dense: [number, number][] = [];
  for (let i = 0; i < rawPit.length - 1; i++) {
    const a = rawPit[i];
    const b = rawPit[i + 1];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(d / 12));
    for (let k = 0; k < n; k++) {
      dense.push([a[0] + (b[0] - a[0]) * (k / n), a[1] + (b[1] - a[1]) * (k / n)]);
    }
  }
  dense.push([rawPit[rawPit.length - 1][0], rawPit[rawPit.length - 1][1]]);
  const pitCurve = new THREE.CatmullRomCurve3(
    dense.map((p) => new THREE.Vector3(p[0], 0, p[1])),
    false,
    'centripetal',
  );
  pitCurve.arcLengthDivisions = 1400;
  pitCurve.updateArcLengths();
  return { pitCurve, pitLen: pitCurve.getLength(), entryT, exitT, total };
}

// =====================================================================================
// Local constants & helpers
// =====================================================================================
const LINE_WIDTH = 0.26;
const KERB_WIDTH = MADRID_KERB_WIDTH;
const APRON_WIDTH = 5.4;
const SKIRT_WIDTH = 28;
const GROUND_Y = -1.5; // Strictly below lowest track elevation (+2.00 m near main straight)
const SAMPLES = 1500;
const SF_T = MADRID_SF_T;

const PIT_Y = 0.08;
const PIT_WALL_LAT = -4.02;
const PIT_WALL_HALF = 0.4;
const PIT_WALL_TOP = 1.1;
const PIT_WALL_CAP_Y = 1.16;
const PIT_WALL_S0 = 245;
const PIT_WALL_S1 = 594;
/** Box lane for cars and Safety Car: opens before the first box, closes past the last one with room to steer out. */
const PIT_BOX_LANE_START_S = 225;
const PIT_BOX_LANE_END_S = 612;

const PIT_APRON_LAT = 8.6;
const PIT_DIVIDER_LAT = 3.44;

/**
 * The real pit lane has two garage groups with ~150 m without garages between them, ~36 m per team. Hall P12 and the
 * short exit road leave 304 m for the boxes here, so both are scaled down together. Groups go by position, not by
 * team: 6 + 5 boxes, far enough apart for a car to pull out past a double-stacked car. Metres along the pit curve.
 */
const PIT_BOX_STEP_M = 21.5;
const PIT_BOX_FIRST_S = 258;
const PIT_BOX_LAST_S = 562;
const PIT_BOX_S: readonly number[] = Array.from({ length: 11 }, (_, i) =>
  i < 6 ? PIT_BOX_FIRST_S + i * PIT_BOX_STEP_M : PIT_BOX_LAST_S - (10 - i) * PIT_BOX_STEP_M,
);
/** Closed bay at the start of the second group: opens for a 12th entrant. */
const PIT_SPARE_BOX_S = PIT_BOX_LAST_S - 5 * PIT_BOX_STEP_M;
const PIT_BLD_CENTER_S = (PIT_BOX_FIRST_S + PIT_BOX_LAST_S) / 2;
const PIT_BLD_LEN = 6 * PIT_BOX_STEP_M;
const PIT_BLD_HALF_SPAN = (PIT_BOX_LAST_S - PIT_BOX_FIRST_S) / 2;
/** Local z of the two building centres (6 bays each: the second one starts with the spare bay). */
const PIT_BLD_Z: readonly number[] = [-PIT_BLD_HALF_SPAN + 2.5 * PIT_BOX_STEP_M, PIT_BLD_HALF_SPAN - 2.5 * PIT_BOX_STEP_M];
const PIT_GAP_HALF = PIT_BLD_Z[1] - PIT_BLD_LEN * 0.5;
const PIT_BLD_R_FRONT = 11.85;
/** IFEMA halls P1 and P2 stand from ~24 m, so the building ends before them. */
const PIT_BLD_DEPTH = 11.5;
const PIT_BLD_R_CENTER = PIT_BLD_R_FRONT + PIT_BLD_DEPTH * 0.5;
const PIT_BLD_LOCAL_FRONT = PIT_BLD_DEPTH * 0.5;
const GARAGE_DEPTH = 7.5;
const GARAGE_WALL_H = 6.9;
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pointInPoly(x: number, z: number, pts: readonly MadridPt[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0];
    const zi = pts[i][1];
    const xj = pts[j][0];
    const zj = pts[j][1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

function distToPoly(x: number, z: number, pts: readonly MadridPt[]): number {
  let best = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const ax = pts[j][0];
    const az = pts[j][1];
    const bx = pts[i][0];
    const bz = pts[i][1];
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = dx * dx + dz * dz || 1;
    const u = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1);
    const d2 = (x - (ax + dx * u)) ** 2 + (z - (az + dz * u)) ** 2;
    if (d2 < best) best = d2;
  }
  return Math.sqrt(best);
}

function distToPolyline(x: number, z: number, pts: readonly MadridPt[]): number {
  return distToPoly(x, z, pts);
}

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

interface PitNode {
  u: number;
  s: number;
  x: number;
  z: number;
  y: number;
  t: number;
  tx: number;
  tz: number;
  rx: number;
  rz: number;
  left: number;
  right: number;
}

export function createMadridTrack(): BahrainTrack {
  const profile = buildMadridTrackProfile();
  const curve = profile.curve;
  const length = profile.length;
  const group = new THREE.Group();
  group.name = 'madrid_circuit';
  const hwAt = (t: number): number => profile.getHalfWidthAt(t);
  const wrap = wrap01;
  const tAtAfterSF = (af: number): number => wrap(SF_T + af / length);
  const afterSFAt = (t: number): number => wrap(t - SF_T) * length;

  const frames: TrackFrame[] = [];
  for (let i = 0; i < SAMPLES; i++) frames.push(sampleTrackFrame(curve, i / SAMPLES));
  const frameAt = (t: number): TrackFrame => frames[Math.floor(wrap(t) * SAMPLES) % SAMPLES];

  // ---- PIT CURVE, NODES & SPATIAL GRID (698 m) ----
  const pitBuilt = buildMadridPitCurve(curve);
  const { pitCurve, pitLen, entryT, exitT, total } = pitBuilt;
  const pitTAtS = (s: number): number => wrap(entryT + (s / pitLen) * total);
  const wallStartT = pitTAtS(PIT_BOX_LANE_START_S);
  const wallEndT = pitTAtS(PIT_BOX_LANE_END_S);

  const PN = 600;
  const pitNodes: PitNode[] = [];
  for (let i = 0; i <= PN; i++) {
    const u = i / PN;
    const p = pitCurve.getPointAt(u);
    const tn = pitCurve.getTangentAt(u);
    tn.y = 0;
    tn.normalize();
    const e = madridPitEdges(u * pitLen);
    const t = wrap(entryT + u * total);
    pitNodes.push({
      u,
      s: u * pitLen,
      x: p.x,
      z: p.z,
      y: curve.getPointAt(t).y,
      t,
      tx: tn.x,
      tz: tn.z,
      rx: -tn.z,
      rz: tn.x,
      left: e.left,
      right: e.right,
    });
  }

  const PIT_CELL = 16;
  const pitGridKey = (cx: number, cz: number): number => cx * 100000 + cz;
  const pitGrid = new Map<number, number[]>();
  for (let i = 0; i < pitNodes.length; i++) {
    const n = pitNodes[i];
    const k = pitGridKey(Math.floor(n.x / PIT_CELL), Math.floor(n.z / PIT_CELL));
    const bucket = pitGrid.get(k);
    if (bucket) bucket.push(i);
    else pitGrid.set(k, [i]);
  }
  // Pit ribbon-edge bbox and node-centre bbox (for exact fast-reject far from the pit lane)
  let PIT_BB_MINX = Infinity, PIT_BB_MAXX = -Infinity, PIT_BB_MINZ = Infinity, PIT_BB_MAXZ = -Infinity;
  let PIT_CTR_MINX = Infinity, PIT_CTR_MAXX = -Infinity, PIT_CTR_MINZ = Infinity, PIT_CTR_MAXZ = -Infinity;
  for (const n of pitNodes) {
    if (n.x < PIT_CTR_MINX) PIT_CTR_MINX = n.x;
    if (n.x > PIT_CTR_MAXX) PIT_CTR_MAXX = n.x;
    if (n.z < PIT_CTR_MINZ) PIT_CTR_MINZ = n.z;
    if (n.z > PIT_CTR_MAXZ) PIT_CTR_MAXZ = n.z;
    for (const l of [n.left, n.right]) {
      const ex = n.x + n.rx * l;
      const ez = n.z + n.rz * l;
      if (ex < PIT_BB_MINX) PIT_BB_MINX = ex;
      if (ex > PIT_BB_MAXX) PIT_BB_MAXX = ex;
      if (ez < PIT_BB_MINZ) PIT_BB_MINZ = ez;
      if (ez > PIT_BB_MAXZ) PIT_BB_MAXZ = ez;
    }
  }

  /** True when world point (x,z) falls inside the pit ribbon (relative edges + optional margin). */
  const pitHitAt = (x: number, z: number, margin = 0, alongMax = 4.5): boolean => {
    const pad = alongMax + margin + 0.5;
    if (
      x < PIT_BB_MINX - pad ||
      x > PIT_BB_MAXX + pad ||
      z < PIT_BB_MINZ - pad ||
      z > PIT_BB_MAXZ + pad
    )
      return false;
    const cx = Math.floor(x / PIT_CELL);
    const cz = Math.floor(z / PIT_CELL);
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const bucket = pitGrid.get(pitGridKey(cx + ox, cz + oz));
        if (!bucket) continue;
        for (const idx of bucket) {
          const n = pitNodes[idx];
          const dx = x - n.x;
          const dz = z - n.z;
          if (dx * dx + dz * dz > 3600) continue;
          const along = dx * -n.rz + dz * n.rx;
          if (Math.abs(along) >= alongMax) continue;
          const lat = dx * n.rx + dz * n.rz;
          if (lat > n.left - margin && lat < n.right + margin) return true;
        }
      }
    }
    return false;
  };

  /** Signed clearance (m) from world point to the pit ribbon edge (negative inside the lane). */
  const pitClearAt = (x: number, z: number): number => {
    // Outside the 60 m node window the grid lookup cannot contribute (all nodes d2 > 3600)
    if (
      x < PIT_CTR_MINX - 60 ||
      x > PIT_CTR_MAXX + 60 ||
      z < PIT_CTR_MINZ - 60 ||
      z > PIT_CTR_MAXZ + 60
    )
      return 1e9;
    let best = 1e9;
    const cx = Math.floor(x / PIT_CELL);
    const cz = Math.floor(z / PIT_CELL);
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const bucket = pitGrid.get(pitGridKey(cx + ox, cz + oz));
        if (!bucket) continue;
        for (const idx of bucket) {
          const n = pitNodes[idx];
          const dx = x - n.x;
          const dz = z - n.z;
          const d2 = dx * dx + dz * dz;
          if (d2 > 3600) continue;
          const along = dx * -n.rz + dz * n.rx;
          const lat = dx * n.rx + dz * n.rz;
          for (const l of [n.left, n.right]) {
            const ex = dx + n.rx * (l - lat);
            const ez = dz + n.rz * (l - lat);
            const d = Math.sqrt(ex * ex + ez * ez);
            if (d < best) best = d;
          }
          if (lat >= n.left && lat <= n.right && Math.abs(along) <= 2.0) {
            const pen = Math.min(lat - n.left, n.right - lat);
            if (-pen < best) best = -pen;
          }
        }
      }
    }
    return best;
  };

  // Probe whether main-track right-side strips overlap the live pit ribbon
  const pitProbe = (f: TrackFrame, lat: number, margin: number): boolean =>
    pitHitAt(f.pos.x + f.right.x * lat, f.pos.z + f.right.z * lat, margin, 5.5);
  const rightKerbOverPit = (t: number): boolean => {
    const f = frameAt(t);
    const hw = hwAt(t);
    return pitProbe(f, hw + KERB_WIDTH * 0.5, 0.9) || pitProbe(f, hw + KERB_WIDTH, 0.9);
  };
  const rightApronOverPit = (t: number): boolean => {
    const f = frameAt(t);
    const hw = hwAt(t);
    const a = hw + KERB_WIDTH;
    return (
      pitProbe(f, a + 0.3, 0.8) ||
      pitProbe(f, a + APRON_WIDTH * 0.5, 0.8) ||
      pitProbe(f, a + APRON_WIDTH - 0.3, 0.8)
    );
  };
  const rightSkirtOverPit = (t: number): boolean => {
    const f = frameAt(t);
    const inner = hwAt(t) + KERB_WIDTH + APRON_WIDTH;
    for (const off of [0.3, 3, 6, 10, 15, 21, 27.5]) {
      if (pitProbe(f, inner + off, 1.0)) return true;
    }
    return false;
  };

  // ---- DRY MADRID PLATEAU TERRAIN HEIGHT EVALUATOR (strictly below track within 90 m) ----
  const REF_N = 240;
  const refX = new Float64Array(REF_N);
  const refY = new Float64Array(REF_N);
  const refZ = new Float64Array(REF_N);
  for (let i = 0; i < REF_N; i++) {
    const p = frames[Math.floor((i * SAMPLES) / REF_N)].pos;
    refX[i] = p.x;
    refY[i] = p.y;
    refZ[i] = p.z;
  }
  // Spatial candidate lists: a 16x16 grid over the 3000 m terrain; each cell stores only the
  // reference stations within 650 m (+ half cell diagonal + 2 m). Bit-identical to scanning all
  // 240 stations, with a much smaller inner loop on the 69x69 heightfield.
  const TERR_G = 16;
  const TERR_CELL = 3000 / TERR_G;
  const terrCand: number[][] = [];
  {
    const lim = 650 + Math.SQRT2 * TERR_CELL * 0.5 + 2;
    const lim2 = lim * lim;
    for (let gz = 0; gz < TERR_G; gz++) {
      const cz = -1500 + (gz + 0.5) * TERR_CELL;
      for (let gx = 0; gx < TERR_G; gx++) {
        const cx = -1500 + (gx + 0.5) * TERR_CELL;
        const list: number[] = [];
        for (let i = 0; i < REF_N; i++) {
          const dx = cx - refX[i];
          const dz = cz - refZ[i];
          if (dx * dx + dz * dz <= lim2) list.push(i);
        }
        terrCand.push(list);
      }
    }
  }
  const terrainYAt = (x: number, z: number): number => {
    const gx = Math.min(TERR_G - 1, Math.max(0, Math.floor((x + 1500) / TERR_CELL)));
    const gz = Math.min(TERR_G - 1, Math.max(0, Math.floor((z + 1500) / TERR_CELL)));
    const list = terrCand[gz * TERR_G + gx];
    let minNearY = Infinity;
    let minD2 = Infinity;
    let wSum = 0;
    let ySum = 0;
    for (let k = 0; k < list.length; k++) {
      const i = list[k];
      const dx = x - refX[i];
      const dz = z - refZ[i];
      const d2 = dx * dx + dz * dz;
      if (d2 < minD2) minD2 = d2;
      if (d2 < 422500) {
        if (d2 < 8100) {
          const py = refY[i];
          if (py < minNearY) minNearY = py;
        }
        const w = 1 / (d2 + 900);
        wSum += w;
        ySum += refY[i] * w;
      }
    }
    const dist = Math.sqrt(minD2);
    // Dry Castilian plateau around IFEMA: gentle rises east (+X), north (+Z) and west (-X)
    const baseHill =
      26 +
      10 * Math.sin(x * 0.0023 + 0.4) * Math.cos(z * 0.0021 - 0.7) +
      7 * Math.sin((x + z) * 0.0017 + 1.1) +
      Math.max(0, (x - 260) * 0.018) +
      Math.max(0, (z - 520) * 0.016) +
      Math.max(0, (-x - 620) * 0.02);
    const trackBlend = wSum > 0 ? ySum / wSum : baseHill;
    const farMix = THREE.MathUtils.clamp((dist - 112) / 430, 0, 1);
    let y = trackBlend * (1 - farMix) + baseHill * farMix;
    if (dist > 112) {
      const lift = THREE.MathUtils.clamp((dist - 112) / 280, 0, 1);
      y += lift * (12 + 7 * Math.sin(x * 0.0037 + 0.2) * Math.cos(z * 0.0033 - 0.5));
    }
    if (minNearY < Infinity) {
      const cap = minNearY - 2.0;
      if (y > cap) y = cap;
    }
    return Math.max(GROUND_Y, y);
  };

  // ---- Shared Materials (Spanish dry summer palette: crimson/yellow + dry olive plateau) ----
  const asphaltTex = makeAsphaltTexture('#34363c', 0.095);
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    roughness: 0.72,
    metalness: 0.1,
  });
  const pitAsphaltMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    color: 0x8a909a,
    roughness: 0.78,
    metalness: 0.06,
  });
  const apronMat = new THREE.MeshLambertMaterial({ color: 0xc3c7cc });
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const kerbMat = new THREE.MeshLambertMaterial({ map: makeKerbTexture('#c60b1e', '#f5f6f8') });
  const runoffMat = new THREE.MeshLambertMaterial({
    map: makeRunoffTexture('#b4bac2', '#c60b1e', '#f5f6f8', '#8a8f55', '#c9b48a'),
  });
  const groundTex = makeGroundTexture('#7c8550', 'rgba(190,178,120,0.10)', 'rgba(70,84,42,0.10)');
  groundTex.repeat.set(44, 44);
  const terrainMat = new THREE.MeshLambertMaterial({ map: groundTex, vertexColors: true });
  const skirtMat = new THREE.MeshLambertMaterial({ color: 0x85865a });
  const concreteMat = new THREE.MeshLambertMaterial({ color: 0xd9dde2 });
  const paddockMat = new THREE.MeshLambertMaterial({ color: 0xa9afb6 });
  const darkConcreteMat = new THREE.MeshLambertMaterial({ color: 0x4b5563 });
  const roofWhiteMat = new THREE.MeshLambertMaterial({ color: 0xf3f5f8 });
  const steelMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
  const glassMat = new THREE.MeshLambertMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55 });
  const spainRedMat = new THREE.MeshLambertMaterial({ color: 0xc60b1e });
  const spainYellowMat = new THREE.MeshLambertMaterial({ color: 0xf1bf00 });
  const whiteMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
  const garageDarkMat = new THREE.MeshLambertMaterial({ color: 0x0b1220 });
  const hallWallMat = new THREE.MeshLambertMaterial({ color: 0xe2e5ea, side: THREE.DoubleSide });
  const hallRoofMat = new THREE.MeshLambertMaterial({ color: 0xeef0f3, side: THREE.DoubleSide });
  const hallRedRoofMat = new THREE.MeshLambertMaterial({ color: 0xc60b1e, side: THREE.DoubleSide });
  const cityRoofMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8, side: THREE.DoubleSide });
  const crowdMat = new THREE.MeshLambertMaterial({
    map: makeCrowdTexture(['#c60b1e', '#f1bf00', '#f8fafc', '#1d4ed8', '#111827', '#f97316', '#0f766e']),
    side: THREE.DoubleSide,
  });
  const dummy = new THREE.Object3D();

  // ---- 1. CONTINUOUS DRY PLATEAU TERRAIN MESH (3000 x 3000 m, 68 x 68 grid) ----
  const TERRAIN_W = 3000;
  const TERRAIN_D = 3000;
  const TERRAIN_NX = 68;
  const TERRAIN_NZ = 68;
  const T_COLS = TERRAIN_NX + 1;
  const T_ROWS = TERRAIN_NZ + 1;
  const T_COUNT = T_COLS * T_ROWS;
  const T_DX = TERRAIN_W / TERRAIN_NX;
  const T_DZ = TERRAIN_D / TERRAIN_NZ;
  const terrainPos = new Float32Array(T_COUNT * 3);
  const terrainNrm = new Float32Array(T_COUNT * 3);
  const terrainUv = new Float32Array(T_COUNT * 2);
  const terrainCol = new Float32Array(T_COUNT * 3);
  const terrainGrid = new Float32Array(T_COUNT);
  for (let iz = 0; iz < T_ROWS; iz++) {
    const z = iz * T_DZ - TERRAIN_D * 0.5;
    for (let ix = 0; ix < T_COLS; ix++) {
      const x = ix * T_DX - TERRAIN_W * 0.5;
      const i = iz * T_COLS + ix;
      const vy = terrainYAt(x, z);
      terrainPos[i * 3] = x;
      terrainPos[i * 3 + 1] = vy;
      terrainPos[i * 3 + 2] = z;
      terrainGrid[i] = vy;
      const altFrac = THREE.MathUtils.clamp((vy + 2) / 48, 0, 1);
      terrainCol[i * 3] = 0.94 - altFrac * 0.15;
      terrainCol[i * 3 + 1] = 0.92 - altFrac * 0.13;
      terrainCol[i * 3 + 2] = 0.79 - altFrac * 0.12;
      terrainUv[i * 2] = ix / TERRAIN_NX;
      terrainUv[i * 2 + 1] = 1 - iz / TERRAIN_NZ;
    }
  }
  // Analytic vertex normals from central differences on the regular height grid (up-facing)
  for (let iz = 0; iz < T_ROWS; iz++) {
    const zm = iz > 0 ? iz - 1 : iz;
    const zp = iz < TERRAIN_NZ ? iz + 1 : iz;
    const dzs = (zp - zm) * T_DZ;
    const row = iz * T_COLS;
    for (let ix = 0; ix < T_COLS; ix++) {
      const xm = ix > 0 ? ix - 1 : ix;
      const xp = ix < TERRAIN_NX ? ix + 1 : ix;
      const dxs = (xp - xm) * T_DX;
      const i = row + ix;
      const gx = (terrainGrid[row + xp] - terrainGrid[row + xm]) / dxs;
      const gz = (terrainGrid[zp * T_COLS + ix] - terrainGrid[zm * T_COLS + ix]) / dzs;
      const inv = 1 / Math.sqrt(gx * gx + 1 + gz * gz);
      terrainNrm[i * 3] = -gx * inv;
      terrainNrm[i * 3 + 1] = inv;
      terrainNrm[i * 3 + 2] = -gz * inv;
    }
  }
  const terrainIdx = new Uint16Array(TERRAIN_NX * TERRAIN_NZ * 6);
  let tIp = 0;
  for (let iz = 0; iz < TERRAIN_NZ; iz++) {
    for (let ix = 0; ix < TERRAIN_NX; ix++) {
      const a = ix + T_COLS * iz;
      const b = ix + T_COLS * (iz + 1);
      const c = ix + 1 + T_COLS * (iz + 1);
      const d = ix + 1 + T_COLS * iz;
      terrainIdx[tIp++] = a;
      terrainIdx[tIp++] = b;
      terrainIdx[tIp++] = d;
      terrainIdx[tIp++] = b;
      terrainIdx[tIp++] = c;
      terrainIdx[tIp++] = d;
    }
  }
  const terrainGeo = new THREE.BufferGeometry();
  terrainGeo.setAttribute('position', new THREE.BufferAttribute(terrainPos, 3));
  terrainGeo.setAttribute('normal', new THREE.BufferAttribute(terrainNrm, 3));
  terrainGeo.setAttribute('uv', new THREE.BufferAttribute(terrainUv, 2));
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(terrainCol, 3));
  terrainGeo.setIndex(new THREE.BufferAttribute(terrainIdx, 1));
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.name = 'madrid_valley_terrain';
  group.add(terrainMesh);

  const fastTerrainY = (x: number, z: number): number => {
    const gx = THREE.MathUtils.clamp(((x + TERRAIN_W * 0.5) / TERRAIN_W) * TERRAIN_NX, 0, TERRAIN_NX - 0.001);
    const gz = THREE.MathUtils.clamp(((z + TERRAIN_D * 0.5) / TERRAIN_D) * TERRAIN_NZ, 0, TERRAIN_NZ - 0.001);
    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    const fx = gx - ix;
    const fz = gz - iz;
    const cols = TERRAIN_NX + 1;
    const y00 = terrainGrid[iz * cols + ix];
    const y10 = terrainGrid[iz * cols + ix + 1];
    const y01 = terrainGrid[(iz + 1) * cols + ix];
    const y11 = terrainGrid[(iz + 1) * cols + ix + 1];
    return (y00 * (1 - fx) + y10 * fx) * (1 - fz) + (y01 * (1 - fx) + y11 * fx) * fz;
  };

  // ---- 2. TRACK RIBBONS (ASPHALT, LINES, KERBS, RUNOFF APRON, EMBANKMENT SKIRTS) ----
  const addRibbon = (
    name: string,
    mat: THREE.Material,
    latLeft: (t: number) => number,
    latRight: (t: number) => number,
    yLeft: number | ((t: number) => number),
    yRight: number | ((t: number) => number),
    uvLenM: number,
    skip?: (t: number) => boolean,
  ): THREE.Mesh => {
    const yL = typeof yLeft === 'function' ? yLeft : () => yLeft;
    const yR = typeof yRight === 'function' ? yRight : () => yRight;
    const mesh = new THREE.Mesh(
      buildRibbonGeometry(curve, {
        samples: SAMPLES,
        lengthM: length,
        uvLenM,
        latLeft,
        latRight,
        yLeft: yL,
        yRight: yR,
        skip,
        frames,
      }),
      mat,
    );
    mesh.name = name;
    group.add(mesh);
    return mesh;
  };

  addRibbon('madrid_asphalt', asphaltMat, (t) => -hwAt(t), (t) => hwAt(t), 0.05, 0.05, 22);
  addRibbon('madrid_edge_left', lineMat, (t) => -hwAt(t), (t) => -hwAt(t) + LINE_WIDTH, 0.068, 0.068, 10);
  addRibbon('madrid_edge_right', lineMat, (t) => hwAt(t) - LINE_WIDTH, (t) => hwAt(t), 0.068, 0.068, 10);
  addRibbon(
    'madrid_kerb_left',
    kerbMat,
    (t) => -hwAt(t) - KERB_WIDTH,
    (t) => -hwAt(t),
    0.04,
    0.055,
    4.5,
  );
  addRibbon(
    'madrid_kerb_right',
    kerbMat,
    (t) => hwAt(t),
    (t) => hwAt(t) + KERB_WIDTH,
    0.055,
    0.04,
    4.5,
    rightKerbOverPit,
  );
  addRibbon(
    'madrid_apron_left',
    runoffMat,
    (t) => -hwAt(t) - KERB_WIDTH - APRON_WIDTH,
    (t) => -hwAt(t) - KERB_WIDTH,
    -0.02,
    0.03,
    14,
  );
  addRibbon(
    'madrid_apron_right',
    runoffMat,
    (t) => hwAt(t) + KERB_WIDTH,
    (t) => hwAt(t) + KERB_WIDTH + APRON_WIDTH,
    0.03,
    -0.02,
    14,
    rightApronOverPit,
  );
  addRibbon(
    'madrid_skirt_left',
    skirtMat,
    (t) => -hwAt(t) - KERB_WIDTH - APRON_WIDTH - SKIRT_WIDTH,
    (t) => -hwAt(t) - KERB_WIDTH - APRON_WIDTH,
    (t) => {
      const f = frameAt(t);
      const lat = -hwAt(t) - KERB_WIDTH - APRON_WIDTH - SKIRT_WIDTH;
      return fastTerrainY(f.pos.x + f.right.x * lat, f.pos.z + f.right.z * lat) - f.pos.y - 2.0;
    },
    -0.04,
    32,
  );
  addRibbon(
    'madrid_skirt_right',
    skirtMat,
    (t) => hwAt(t) + KERB_WIDTH + APRON_WIDTH,
    (t) => hwAt(t) + KERB_WIDTH + APRON_WIDTH + SKIRT_WIDTH,
    -0.04,
    (t) => {
      const f = frameAt(t);
      const lat = hwAt(t) + KERB_WIDTH + APRON_WIDTH + SKIRT_WIDTH;
      return fastTerrainY(f.pos.x + f.right.x * lat, f.pos.z + f.right.z * lat) - f.pos.y - 2.0;
    },
    32,
    rightSkirtOverPit,
  );

  // Combined main-track + pit-lane clearance evaluator (kerb included on main, lane edge on pit)
  const mainClear = createTrackClearanceHelper(curve, hwAt, KERB_WIDTH, undefined, SAMPLES, frames);
  const combinedClearAt = (x: number, z: number): number =>
    Math.min(mainClear.clearanceAt(x, z), pitClearAt(x, z));
  const boxClearCombined = (
    cx: number,
    cz: number,
    yaw: number,
    width: number,
    depth: number,
    step = 5,
  ): number => {
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const nx = Math.max(2, Math.ceil(width / step));
    const nz = Math.max(2, Math.ceil(depth / step));
    let worst = Infinity;
    for (let ix = 0; ix <= nx; ix++) {
      const lx = -width * 0.5 + (width * ix) / nx;
      for (let iz = 0; iz <= nz; iz++) {
        const lz = -depth * 0.5 + (depth * iz) / nz;
        const wx = cx + lx * cosY + lz * sinY;
        const wz = cz - lx * sinY + lz * cosY;
        const c = combinedClearAt(wx, wz);
        if (c < worst) worst = c;
      }
    }
    return worst;
  };
  // BBox-filtered hall proximity (exact only for halls whose bbox is within `threshold`)
  const HALL_BBOX = MADRID_HALLS.map((h) => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of h.pts) {
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minZ) minZ = p[1];
      if (p[1] > maxZ) maxZ = p[1];
    }
    return { minX, maxX, minZ, maxZ };
  });
  const hallWithin = (x: number, z: number, threshold: number): boolean => {
    const t2 = threshold * threshold;
    for (let i = 0; i < MADRID_HALLS.length; i++) {
      const b = HALL_BBOX[i];
      const bx = x < b.minX ? b.minX - x : x > b.maxX ? x - b.maxX : 0;
      const bz = z < b.minZ ? b.minZ - z : z > b.maxZ ? z - b.maxZ : 0;
      if (bx * bx + bz * bz >= t2) continue;
      const h = MADRID_HALLS[i];
      if (pointInPoly(x, z, h.pts) || distToPoly(x, z, h.pts) < threshold) return true;
    }
    return false;
  };
  // ---- 3. CUSTOM PIT LANE RIBBON, WORKING APRON, DIVIDER, WALL & SKIRTS ----
  const buildPitRibbon = (
    name: string,
    mat: THREE.Material,
    sMin: number,
    sMax: number,
    latL: (n: PitNode) => number,
    latR: (n: PitNode) => number,
    yL: (n: PitNode, lat: number) => number,
    yR: (n: PitNode, lat: number) => number,
    uvLenM: number,
  ): THREE.Mesh => {
    const nodes = pitNodes.filter((n) => n.s >= sMin - 1e-6 && n.s <= sMax + 1e-6);
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const l = latL(n);
      const r = latR(n);
      pos.push(n.x + n.rx * l, yL(n, l), n.z + n.rz * l, n.x + n.rx * r, yR(n, r), n.z + n.rz * r);
      const v = n.s / uvLenM;
      uv.push(0, v, 1, v);
    }
    for (let i = 0; i < nodes.length - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    group.add(mesh);
    return mesh;
  };

  buildPitRibbon(
    'madrid_pit_lane',
    pitAsphaltMat,
    0,
    pitLen,
    (n) => n.left,
    (n) => n.right,
    (n) => n.y + PIT_Y,
    (n) => n.y + PIT_Y,
    12,
  );
  buildPitRibbon(
    'madrid_pit_apron',
    apronMat,
    PIT_WALL_S0 + 3,
    PIT_WALL_S1 + 4,
    () => PIT_APRON_LAT,
    (n) => n.right,
    (n) => n.y + PIT_Y + 0.012,
    (n) => n.y + PIT_Y + 0.012,
    12,
  );
  buildPitRibbon(
    'madrid_pit_divider',
    lineMat,
    PIT_WALL_S0,
    PIT_WALL_S1,
    () => PIT_DIVIDER_LAT - 0.14,
    () => PIT_DIVIDER_LAT + 0.14,
    (n) => n.y + PIT_Y + 0.018,
    (n) => n.y + PIT_Y + 0.018,
    10,
  );

  // Solid pit wall (s 245..594 m, 2 faces + top, grounded 2.5 m below lane surface)
  const wallNodes = pitNodes.filter((n) => n.s >= PIT_WALL_S0 - 1e-6 && n.s <= PIT_WALL_S1 + 1e-6);
  const wPos: number[] = [];
  const wIdx: number[] = [];
  for (let i = 0; i < wallNodes.length; i++) {
    const n = wallNodes[i];
    const l = PIT_WALL_LAT - PIT_WALL_HALF;
    const r = PIT_WALL_LAT + PIT_WALL_HALF;
    const yb = n.y + PIT_Y - 2.5;
    const yt = n.y + PIT_Y + PIT_WALL_TOP;
    wPos.push(
      n.x + n.rx * l, yb, n.z + n.rz * l,
      n.x + n.rx * r, yb, n.z + n.rz * r,
      n.x + n.rx * l, yt, n.z + n.rz * l,
      n.x + n.rx * r, yt, n.z + n.rz * r,
    );
  }
  for (let i = 0; i < wallNodes.length - 1; i++) {
    const a = i * 4;
    const b = (i + 1) * 4;
    wIdx.push(
      a + 2, a + 3, b + 3, a + 2, b + 3, b + 2, // top
      a, a + 2, b + 2, a, b + 2, b, // left face
      a + 1, b + 1, b + 3, a + 1, b + 3, a + 3, // right face
    );
  }
  const wGeo = new THREE.BufferGeometry();
  wGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
  wGeo.setIndex(wIdx);
  wGeo.computeVertexNormals();
  const pitWallMat = new THREE.MeshLambertMaterial({ color: 0xd9dde2, side: THREE.DoubleSide });
  const pitWallMesh = new THREE.Mesh(wGeo, pitWallMat);
  pitWallMesh.name = 'madrid_pit_wall';
  group.add(pitWallMesh);

  buildPitRibbon(
    'madrid_pit_wall_cap',
    spainRedMat,
    PIT_WALL_S0,
    PIT_WALL_S1,
    () => PIT_WALL_LAT - PIT_WALL_HALF - 0.04,
    () => PIT_WALL_LAT + PIT_WALL_HALF + 0.04,
    (n) => n.y + PIT_Y + PIT_WALL_CAP_Y,
    (n) => n.y + PIT_Y + PIT_WALL_CAP_Y,
    10,
  );

  // 8 m pit embankment skirts (inner edge flush with lane; dropped below main asphalt if adjacent)
  const buildPitSkirt = (
    name: string,
    innerLat: (n: PitNode) => number,
    outerLat: (n: PitNode) => number,
    innerIsLeft: boolean,
    sMin: number,
    sMax: number,
  ): void => {
    const nodes = pitNodes.filter((n) => n.s >= sMin - 1e-6 && n.s <= sMax + 1e-6);
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const li = innerLat(n);
      const lo = outerLat(n);
      const innerX = n.x + n.rx * li;
      const innerZ = n.z + n.rz * li;
      const outerX = n.x + n.rx * lo;
      const outerZ = n.z + n.rz * lo;
      const mainC = mainClear.clearanceAt(innerX, innerZ);
      const yInner = mainC < 1.0 ? n.y - 0.15 : n.y + PIT_Y - 0.02;
      const yOuter = fastTerrainY(outerX, outerZ) - 0.04;
      const ix = innerX;
      const iz = innerZ;
      const ox = outerX;
      const oz = outerZ;
      // left lateral vertex = smaller lateral coordinate (outer - 8m); right = inner
      if (innerIsLeft) {
        pos.push(ix, yInner, iz, ox, yOuter, oz);
        uv.push(0, n.s / 14, 1, n.s / 14);
      } else {
        pos.push(ox, yOuter, oz, ix, yInner, iz);
        uv.push(0, n.s / 14, 1, n.s / 14);
      }
    }
    for (let i = 0; i < nodes.length - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, skirtMat);
    mesh.name = name;
    group.add(mesh);
  };
  buildPitSkirt(
    'madrid_pit_skirt_left',
    (n) => n.left,
    (n) => n.left - 8,
    false,
    0,
    pitLen,
  );
  buildPitSkirt(
    'madrid_pit_skirt_right',
    (n) => n.right,
    // Hall P12 stands only 1.19 m outside the right pit edge (s 32..234): narrow that skirt to 1.0 m.
    (n) => n.right + (n.s >= 20 && n.s <= 250 ? 1.0 : 8),
    true,
    0,
    pitLen,
  );

  // ---- 4. START / FINISH LINE, 22 GRID BOXES & CANTILEVER START GANTRY (SF_T = 0.06) ----
  const sfFrame = sampleTrackFrame(curve, SF_T);
  const sfYaw = Math.atan2(sfFrame.tan.x, sfFrame.tan.z);
  const sfW = hwAt(SF_T) * 2;

  const sfLineGeo = new THREE.PlaneGeometry(sfW - 0.6, 2.4);
  sfLineGeo.rotateX(-Math.PI / 2);
  const sfLine = new THREE.Mesh(
    sfLineGeo,
    new THREE.MeshBasicMaterial({ map: makeCheckeredLineTexture() }),
  );
  sfLine.rotation.y = sfYaw;
  sfLine.position.set(sfFrame.pos.x, sfFrame.pos.y + 0.085, sfFrame.pos.z);
  sfLine.name = 'madrid_sf_line';
  group.add(sfLine);

  const gridBarGeo = new THREE.PlaneGeometry(2.5, 0.25);
  gridBarGeo.rotateX(-Math.PI / 2);
  const gridInst = new THREE.InstancedMesh(gridBarGeo, lineMat, 22);
  gridInst.name = 'madrid_grid_boxes';
  for (let i = 0; i < 22; i++) {
    const gt = wrap(SF_T - (16 + i * 8) / length);
    const gf = sampleTrackFrame(curve, gt);
    const lat = i % 2 === 0 ? -2.85 : 2.85;
    dummy.position.set(gf.pos.x + gf.right.x * lat, gf.pos.y + 0.08, gf.pos.z + gf.right.z * lat);
    dummy.rotation.set(0, Math.atan2(gf.tan.x, gf.tan.z), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    gridInst.setMatrixAt(i, dummy.matrix);
  }
  gridInst.instanceMatrix.needsUpdate = true;
  group.add(gridInst);

  // Single-pylon cantilever gantry: leg on the LEFT at lat -10.2 m (clear of main corridor & kerb),
  // beam spans lat -12.5..+9.0 at 7.6 m (6.85 m bottom clearance = above 5.2 m audit threshold).
  const gatLatL = -12.5;
  const gatLatR = 9.0;
  const gatMid = (gatLatL + gatLatR) * 0.5; // -1.75
  const gatSpan = gatLatR - gatLatL; // 21.5
  const gantry = new THREE.Group();
  gantry.name = 'madrid_start_gantry';
  gantry.position.set(
    sfFrame.pos.x + sfFrame.right.x * gatMid,
    sfFrame.pos.y,
    sfFrame.pos.z + sfFrame.right.z * gatMid,
  );
  gantry.rotation.y = sfYaw;

  const legLocalX = gatMid - -10.2; // 8.45 => world lat -10.2 (inner face -9.9)
  const gantryPylon = new THREE.Mesh(new THREE.BoxGeometry(0.6, 8.6, 0.6), darkConcreteMat);
  gantryPylon.name = 'madrid_gantry_pylon';
  gantryPylon.position.set(legLocalX, 4.3, 0);
  gantry.add(gantryPylon);

  const gantryBeam = new THREE.Mesh(new THREE.BoxGeometry(gatSpan, 1.5, 1.4), darkConcreteMat);
  gantryBeam.name = 'madrid_gantry_beam';
  gantryBeam.position.set(0, 7.6, 0);
  gantry.add(gantryBeam);

  const braceA = new THREE.Vector3(legLocalX - 0.45, 5.9, 0);
  const braceB = new THREE.Vector3(2.6, 7.15, 0);
  const braceDir = braceB.clone().sub(braceA);
  const braceLen = braceDir.length();
  const gantryBrace = new THREE.Mesh(new THREE.BoxGeometry(0.3, braceLen, 0.3), steelMat);
  gantryBrace.name = 'madrid_gantry_brace';
  gantryBrace.position.copy(braceA).add(braceB).multiplyScalar(0.5);
  gantryBrace.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), braceDir.normalize());
  gantry.add(gantryBrace);

  const gantryBannerMat = new THREE.MeshBasicMaterial({
    map: makeBannerTexture('MADRING · MADRID', '#111827', '#f8fafc', '#c60b1e'),
  });
  for (const dir of [-1, 1]) {
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(gatSpan - 1.6, 1.3), gantryBannerMat);
    banner.position.set(0, 7.6, dir * 0.76);
    banner.rotation.y = dir > 0 ? 0 : Math.PI;
    gantry.add(banner);
  }

  const startLightMats: THREE.MeshBasicMaterial[] = [];
  const lightPodGeo = new THREE.BoxGeometry(0.95, 1.15, 0.45);
  const bulbGeo = new THREE.SphereGeometry(0.2, 8, 8);
  for (const lat of [-4.4, -2.2, 0, 2.2, 4.4]) {
    const px = gatMid - lat;
    const pod = new THREE.Mesh(lightPodGeo, garageDarkMat);
    pod.position.set(px, 6.45, -0.6);
    gantry.add(pod);
    const mat = new THREE.MeshBasicMaterial({ color: 0x3b0a0a });
    startLightMats.push(mat);
    const bulb = new THREE.Mesh(bulbGeo, mat);
    bulb.position.set(px, 6.45, -0.88);
    gantry.add(bulb);
  }
  group.add(gantry);

  // ---- 5. PIT BUILDINGS (2 x 129 m, 6 + 5 TEAM GARAGES, HOSPITALITY UPPER BLOCK + ROOF) ----
  const pitFrameAtS = (s: number): { x: number; z: number; tx: number; tz: number; rx: number; rz: number } => {
    const u = THREE.MathUtils.clamp(s / pitLen, 0, 1);
    const p = pitCurve.getPointAt(u);
    const tn = pitCurve.getTangentAt(u);
    tn.y = 0;
    tn.normalize();
    return { x: p.x, z: p.z, tx: tn.x, tz: tn.z, rx: -tn.z, rz: tn.x };
  };
  const pbFrame = pitFrameAtS(PIT_BLD_CENTER_S);
  const pbMainY = curve.getPointAt(pitTAtS(PIT_BLD_CENTER_S)).y;
  const pbGroup = new THREE.Group();
  pbGroup.name = 'madrid_pit_building';
  pbGroup.position.set(
    pbFrame.x + pbFrame.rx * PIT_BLD_R_CENTER,
    pbMainY,
    pbFrame.z + pbFrame.rz * PIT_BLD_R_CENTER,
  );
  pbGroup.rotation.y = Math.atan2(pbFrame.tx, pbFrame.tz);
  const pbFrontX = PIT_BLD_LOCAL_FRONT;

  for (const blockZ of PIT_BLD_Z) {
    const pbGround = new THREE.Mesh(new THREE.BoxGeometry(PIT_BLD_DEPTH, 12, PIT_BLD_LEN), darkConcreteMat);
    pbGround.name = 'pb_ground';
    pbGround.position.set(0, -6, blockZ); // foundation, local y -12 .. 0
    pbGroup.add(pbGround);
    // Ground floor set back behind the recessed team garages
    const pbBackDepth = PIT_BLD_DEPTH - GARAGE_DEPTH - 0.15;
    const pbBack = new THREE.Mesh(new THREE.BoxGeometry(pbBackDepth, GARAGE_WALL_H, PIT_BLD_LEN), concreteMat);
    pbBack.name = 'pb_ground';
    pbBack.position.set(-pbFrontX + pbBackDepth * 0.5, GARAGE_WALL_H * 0.5, blockZ);
    pbGroup.add(pbBack);

    const upperDepth = PIT_BLD_DEPTH - 1.2;
    const upperFrontX = pbFrontX - 0.4;
    const pbUpper = new THREE.Mesh(
      new THREE.BoxGeometry(upperDepth, 3.6, PIT_BLD_LEN - 1.2),
      roofWhiteMat,
    );
    pbUpper.name = 'pb_upper';
    pbUpper.position.set(upperFrontX - upperDepth * 0.5, 8.7, blockZ);
    pbGroup.add(pbUpper);

    const pbGlass = new THREE.Mesh(new THREE.PlaneGeometry(PIT_BLD_LEN - 12, 3.0), glassMat);
    pbGlass.name = 'pb_glass';
    pbGlass.rotation.y = Math.PI / 2;
    pbGlass.position.set(upperFrontX + 0.06, 8.65, blockZ);
    pbGroup.add(pbGlass);

    const pbBanner = new THREE.Mesh(
      new THREE.PlaneGeometry(62, 1.2),
      new THREE.MeshBasicMaterial({
        map: makeBannerTexture('F1 PADDOCK CLUB · MADRID', '#111827', '#ffffff', '#c60b1e'),
        side: THREE.DoubleSide,
      }),
    );
    pbBanner.name = 'pb_banner';
    pbBanner.rotation.y = Math.PI / 2;
    pbBanner.position.set(upperFrontX + 0.07, 9.95, blockZ);
    pbGroup.add(pbBanner);

    const pbRoof = new THREE.Mesh(
      new THREE.BoxGeometry(PIT_BLD_DEPTH + 1.4, 0.85, PIT_BLD_LEN + 2.4),
      roofWhiteMat,
    );
    pbRoof.name = 'pb_roof';
    pbRoof.position.set(pbFrontX - PIT_BLD_DEPTH * 0.5 + 0.7, 10.925, blockZ);
    pbGroup.add(pbRoof);

    const pbFascia = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.55, PIT_BLD_LEN + 2.4), spainRedMat);
    pbFascia.name = 'pb_fascia';
    pbFascia.position.set(pbFrontX + 1.41, 10.72, blockZ);
    pbGroup.add(pbFascia);
    const pbFasciaGold = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, PIT_BLD_LEN + 2.4), spainYellowMat);
    pbFasciaGold.name = 'pb_fascia_gold';
    pbFasciaGold.position.set(pbFrontX + 1.42, 10.96, blockZ);
    pbGroup.add(pbFasciaGold);

    const pbPenthouse = new THREE.Mesh(new THREE.BoxGeometry(8, 3.2, 26), darkConcreteMat);
    pbPenthouse.name = 'pb_penthouse';
    pbPenthouse.position.set(-0.8, 12.95, blockZ + 18);
    pbGroup.add(pbPenthouse);
    const pbPenthouseGlass = new THREE.Mesh(new THREE.PlaneGeometry(22, 1.9), glassMat);
    pbPenthouseGlass.name = 'pb_penthouse_glass';
    pbPenthouseGlass.rotation.y = Math.PI / 2;
    pbPenthouseGlass.position.set(3.26, 13.1, blockZ + 18);
    pbGroup.add(pbPenthouseGlass);
  }

  // Between the two groups: a low wall instead of garages
  const gapWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 7.4, PIT_GAP_HALF * 2), concreteMat);
  gapWall.name = 'pb_gap_wall';
  gapWall.position.set(pbFrontX - 0.4, -2.3, 0); // foundation to 1.4 m above the pit road
  pbGroup.add(gapWall);
  const gapCap = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, PIT_GAP_HALF * 2), spainRedMat);
  gapCap.name = 'pb_gap_wall_cap';
  gapCap.position.set(pbFrontX - 0.4, 1.47, 0);
  pbGroup.add(gapCap);
  // 11 recessed team garages (same builder and style as Monza / Miami), level with the pit road at every box
  const pbFloorY = (z: number): number =>
    curve.getPointAt(pitTAtS(PIT_BLD_CENTER_S + THREE.MathUtils.clamp(z, -PIT_BLD_HALF_SPAN - 18, PIT_BLD_HALF_SPAN + 18))).y - pbMainY;
  drapeAlongPitRoad(pbGroup.children, pbGroup, pbFloorY);
  const teamBoxes: Record<string, number> = {};
  const bayZ = PIT_BOX_S.map((s) => s - PIT_BLD_CENTER_S);
  DEFAULT_GARAGE_TEAMS.forEach((team, idx) => {
    teamBoxes[team.code] = pitTAtS(PIT_BOX_S[idx]);
  });
  const garageRow = buildTeamGarageBays({
    teams: DEFAULT_GARAGE_TEAMS,
    bayZ,
    bayWidth: PIT_BOX_STEP_M - 2,
    bayDepth: GARAGE_DEPTH,
    bayHeight: 4.1,
    wallHeight: GARAGE_WALL_H,
    rowMinZ: PIT_BLD_Z[0] - PIT_BLD_LEN * 0.5,
    rowMaxZ: PIT_BLD_Z[1] + PIT_BLD_LEN * 0.5,
    rowGap: [-PIT_GAP_HALF, PIT_GAP_HALF],
    boxLaneDistance: PIT_BLD_R_FRONT - MADRID_PIT_BOX_REL,
    floorY: pbFloorY,
    stallSpanM: GARAGE_BAY_SPAN_M,
    nameplateWidth: 14,
    nameplateHeight: 0.95,
    nameplateY: 6.3,
    facadeColor: 0xe2e6eb,
    namePrefix: 'madrid_pit',
  });
  garageRow.position.x = pbFrontX - 0.18;
  pbGroup.add(garageRow);
  group.add(pbGroup);

  // Paddock concrete service slab + 11 team trucks (behind the pit building, fully clear)
  const padBase = Math.max(
    fastTerrainY(132, 707),
    fastTerrainY(194, 707),
    fastTerrainY(132, 743),
    fastTerrainY(194, 743),
    fastTerrainY(163, 725),
  );
  const padSlabTop = padBase + 0.35;
  const padSlab = new THREE.Mesh(new THREE.BoxGeometry(62, 2.8, 36), paddockMat);
  padSlab.name = 'madrid_paddock_slab';
  padSlab.position.set(163, padSlabTop - 1.4, 725);
  group.add(padSlab);

  const trailerGeo = new THREE.BoxGeometry(2.5, 3.0, 11.5);
  const cabGeo = new THREE.BoxGeometry(2.4, 2.3, 2.6);
  const underGeo = new THREE.BoxGeometry(2.1, 0.55, 10.4);
  DEFAULT_GARAGE_TEAMS.forEach((team, i) => {
    const truck = new THREE.Group();
    truck.name = `madrid_team_truck_${team.code}`;
    truck.position.set(139.5 + i * 4.7, padSlabTop, 716.5);
    const teamMat = new THREE.MeshLambertMaterial({ color: team.color });
    const trailer = new THREE.Mesh(trailerGeo, teamMat);
    trailer.position.set(0, 2.05, 0);
    truck.add(trailer);
    const under = new THREE.Mesh(underGeo, darkConcreteMat);
    under.position.set(0, 0.275, 0);
    truck.add(under);
    const cab = new THREE.Mesh(cabGeo, whiteMat);
    cab.position.set(0, 1.6, 7.05);
    truck.add(cab);
    const cabStripe = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.45, 2.56), teamMat);
    cabStripe.position.set(0, 1.35, 7.05);
    truck.add(cabStripe);
    group.add(truck);
  });

  // ---- 6. IFEMA MADRID EXHIBITION HALLS (11 REAL OSM FOOTPRINTS) ----
  const makeExtrudedFootprint = (pts: readonly MadridPt[], height: number): THREE.BufferGeometry => {
    // Manual prism (Earcut caps + flat-shaded walls). Produces the same footprint and material
    // groups as ExtrudeGeometry + rotateX(-PI/2) without its generic UV/bevel/normal overhead.
    const n = pts.length;
    const contour: THREE.Vector2[] = new Array(n);
    for (let i = 0; i < n; i++) contour[i] = new THREE.Vector2(pts[i][0], pts[i][1]);
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    let area2 = 0;
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      area2 += a[0] * b[1] - b[0] * a[1];
    }
    const sgn = area2 >= 0 ? 1 : -1;
    const vCount = 6 * n;
    const pos = new Float32Array(vCount * 3);
    const nrm = new Float32Array(vCount * 3);
    const uv = new Float32Array(vCount * 2);
    for (let i = 0; i < n; i++) {
      const x = pts[i][0];
      const z = pts[i][1];
      let o = i * 3;
      pos[o] = x;
      pos[o + 1] = height;
      pos[o + 2] = z;
      nrm[o + 1] = 1;
      uv[i * 2] = x * 0.1;
      uv[i * 2 + 1] = z * 0.1;
      const bi = n + i;
      o = bi * 3;
      pos[o] = x;
      pos[o + 1] = 0;
      pos[o + 2] = z;
      nrm[o + 1] = -1;
      uv[bi * 2] = x * 0.1;
      uv[bi * 2 + 1] = z * 0.1;
    }
    const triCount = tris.length;
    const idx = new Uint16Array((triCount * 2 + n * 2) * 3);
    let ip = 0;
    for (let t = 0; t < triCount; t++) {
      const f = tris[t];
      let a = f[0];
      let b = f[1];
      let c = f[2];
      const upY =
        (pts[b][1] - pts[a][1]) * (pts[c][0] - pts[a][0]) -
        (pts[b][0] - pts[a][0]) * (pts[c][1] - pts[a][1]);
      if (upY < 0) {
        const tmp = b;
        b = c;
        c = tmp;
      }
      idx[ip++] = a;
      idx[ip++] = b;
      idx[ip++] = c;
    }
    const capIdxCount = ip;
    for (let t = 0; t < triCount; t++) {
      const f = tris[t];
      let a = f[0];
      let b = f[1];
      let c = f[2];
      const upY =
        (pts[b][1] - pts[a][1]) * (pts[c][0] - pts[a][0]) -
        (pts[b][0] - pts[a][0]) * (pts[c][1] - pts[a][1]);
      if (upY < 0) {
        const tmp = b;
        b = c;
        c = tmp;
      }
      idx[ip++] = n + a;
      idx[ip++] = n + c;
      idx[ip++] = n + b;
    }
    let wv = 2 * n;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = pts[i][0];
      const az = pts[i][1];
      const bx = pts[j][0];
      const bz = pts[j][1];
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz) || 1;
      const nx = (dz * sgn) / len;
      const nz = (-dx * sgn) / len;
      const o = wv * 3;
      pos[o] = ax;
      pos[o + 1] = 0;
      pos[o + 2] = az;
      pos[o + 3] = bx;
      pos[o + 4] = 0;
      pos[o + 5] = bz;
      pos[o + 6] = ax;
      pos[o + 7] = height;
      pos[o + 8] = az;
      pos[o + 9] = bx;
      pos[o + 10] = height;
      pos[o + 11] = bz;
      for (let k = 0; k < 4; k++) {
        const q = (wv + k) * 3;
        nrm[q] = nx;
        nrm[q + 1] = 0;
        nrm[q + 2] = nz;
      }
      const u0 = wv * 2;
      uv[u0] = 0;
      uv[u0 + 1] = 0;
      uv[u0 + 2] = len * 0.1;
      uv[u0 + 3] = 0;
      uv[u0 + 4] = 0;
      uv[u0 + 5] = height * 0.1;
      uv[u0 + 6] = len * 0.1;
      uv[u0 + 7] = height * 0.1;
      if (sgn > 0) {
        idx[ip++] = wv;
        idx[ip++] = wv + 3;
        idx[ip++] = wv + 1;
        idx[ip++] = wv;
        idx[ip++] = wv + 2;
        idx[ip++] = wv + 3;
      } else {
        idx[ip++] = wv;
        idx[ip++] = wv + 1;
        idx[ip++] = wv + 3;
        idx[ip++] = wv;
        idx[ip++] = wv + 3;
        idx[ip++] = wv + 2;
      }
      wv += 4;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.addGroup(0, capIdxCount, 0);
    geo.addGroup(capIdxCount, ip - capIdxCount, 1);
    geo.computeBoundingBox();
    return geo;
  };
  const HALL_HEIGHT: Record<string, number> = {
    P1: 17,
    P2: 17,
    P3: 19,
    P4: 19,
    P6: 16,
    P8: 18,
    P9: 16,
    P10: 16,
    P12: 20,
    P14: 22,
    CCN: 22,
  };
  for (const hall of MADRID_HALLS) {
    let minT = Infinity;
    let maxT = -Infinity;
    for (const [x, z] of hall.pts) {
      const ty = fastTerrainY(x, z);
      if (ty < minT) minT = ty;
      if (ty > maxT) maxT = ty;
    }
    const baseY = minT - 2.0;
    const h = HALL_HEIGHT[hall.short] ?? 17;
    const topY = Math.max(maxT, hall.trackY) + h;
    const height = Math.max(6, topY - baseY);
    const hallMatTop = hall.short === 'CCN' ? hallRedRoofMat : hallRoofMat;
    const hallMesh = new THREE.Mesh(makeExtrudedFootprint(hall.pts, height), [hallMatTop, hallWallMat]);
    hallMesh.name = `madrid_hall_${hall.short}`;
    hallMesh.position.y = baseY;
    group.add(hallMesh);
  }

  // ---- 7. MADRID CITY BUILDINGS (27 OSM FOOTPRINTS, CLEARED OF HALLS & CORRIDORS) ----
  const cityWallMats = [
    new THREE.MeshLambertMaterial({ color: 0xd8d2c4, side: THREE.DoubleSide }),
    new THREE.MeshLambertMaterial({ color: 0xc9a68f, side: THREE.DoubleSide }),
    new THREE.MeshLambertMaterial({ color: 0x9fb4c8, side: THREE.DoubleSide }),
    new THREE.MeshLambertMaterial({ color: 0xe8eaee, side: THREE.DoubleSide }),
  ];
  for (let bi = 0; bi < MADRID_BUILDINGS.length; bi++) {
    const b = MADRID_BUILDINGS[bi];
    const cx = b.center[0];
    const cz = b.center[1];
    if (hallWithin(cx, cz, 2.0)) continue;
    let minC = combinedClearAt(cx, cz);
    let minT = fastTerrainY(cx, cz);
    let maxT = minT;
    for (let pi = 0; pi < b.pts.length; pi++) {
      const a = b.pts[pi];
      const n = b.pts[(pi + 1) % b.pts.length];
      for (const f of [0, 0.5]) {
        const px = a[0] + (n[0] - a[0]) * f;
        const pz = a[1] + (n[1] - a[1]) * f;
        const c = combinedClearAt(px, pz);
        if (c < minC) minC = c;
        const ty = fastTerrainY(px, pz);
        if (ty < minT) minT = ty;
        if (ty > maxT) maxT = ty;
      }
    }
    if (minC < 1.0) continue;
    const hh = hashStr(b.id);
    const kind = b.kind.toLowerCase();
    let h: number;
    if (kind === 'stadium') h = 22;
    else if (kind === 'hotel') h = 28;
    else if (kind === 'office') h = 34;
    else if (kind === 'commercial') h = 18 + (hh % 21);
    else if (kind === 'industrial') h = 14;
    else h = 12 + (hh % 9);
    const baseY = Math.min(fastTerrainY(cx, cz), minT) - 1.2;
    const height = Math.max(8, maxT + h - baseY);
    const bMesh = new THREE.Mesh(
      makeExtrudedFootprint(b.pts, height),
      [cityRoofMat, cityWallMats[(hh + bi) % cityWallMats.length]],
    );
    bMesh.name = `madrid_city_bld_${bi}_${b.id}`;
    bMesh.position.y = baseY;
    group.add(bMesh);
  }

  // ---- 8. DISTANT MADRID SKYLINE (8 TOWER LANDMARKS ON THE PLATEAU) ----
  const SKYLINE: readonly [number, number, number, number, number][] = [
    [-960, -640, 34, 34, 128],
    [-1010, -560, 30, 30, 102],
    [-900, -520, 28, 28, 90],
    [-1060, -430, 32, 32, 112],
    [-880, -380, 26, 26, 78],
    [-1100, 720, 38, 38, 135],
    [-1020, 820, 30, 30, 98],
    [-930, 660, 28, 28, 84],
  ];
  const skylineMats = [
    new THREE.MeshLambertMaterial({ color: 0x8fa0b5 }),
    new THREE.MeshLambertMaterial({ color: 0xb9c2cc }),
  ];
  SKYLINE.forEach(([x, z, w, d, h], i) => {
    const baseY = fastTerrainY(x, z) - 2;
    const tower = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), skylineMats[i % 2]);
    tower.name = `madrid_skyline_${i}`;
    tower.position.set(x, baseY + h * 0.5, z);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.16, h * 0.96, d + 0.35), whiteMat);
    tower.add(strip);
    group.add(tower);
  });

  // ---- 9. GRANDSTANDS (14 REAL LOCATIONS, AUTO-PUSHED CLEAR OF TRACK + PIT CORRIDORS) ----
  interface StandBox {
    cx: number;
    cz: number;
    yaw: number;
    w: number;
    d: number;
  }
  const standBoxes: StandBox[] = [];
  const standMats = {
    concrete: concreteMat,
    roof: roofWhiteMat,
    steel: steelMat,
    accentPrimary: spainRedMat,
    accentSecondary: spainYellowMat,
  };
  const openRoofMats = {
    concrete: concreteMat,
    roof: darkConcreteMat,
    steel: steelMat,
    accentPrimary: spainRedMat,
    accentSecondary: whiteMat,
  };
  const STANDS: readonly {
    name: string;
    af: number;
    w: number;
    d: number;
    h: number;
    minOff?: number;
    roofed?: boolean;
  }[] = [
    { name: 'Tribuna Principal', af: 42, w: 92, d: 17, h: 17, roofed: true },
    { name: 'T1', af: 200, w: 42, d: 13, h: 12.5, minOff: 30 },
    { name: 'T2', af: 255, w: 42, d: 13, h: 12.5 },
    { name: 'T3 Hortaleza', af: 375, w: 40, d: 13, h: 12 },
    { name: 'T4 Ribera del Sena', af: 1120, w: 46, d: 14, h: 13 },
    { name: 'T7', af: 1660, w: 40, d: 13, h: 12 },
    { name: 'T9 Valdebebas', af: 1830, w: 40, d: 13, h: 12 },
    { name: 'T12 La Monumental', af: 2292, w: 64, d: 18, h: 15.5, roofed: true },
    { name: 'T13 Las Enlazadas', af: 3052, w: 46, d: 14, h: 13 },
    { name: 'T16', af: 3700, w: 40, d: 13, h: 12 },
    { name: 'T18 Norte', af: 3930, w: 72, d: 17, h: 14.5, roofed: true },
    { name: 'T19', af: 4157, w: 40, d: 13, h: 12 },
    { name: 'T21', af: 4673, w: 40, d: 13, h: 12 },
    { name: 'T22 El Parque', af: 5000, w: 46, d: 14, h: 12.5 },
  ];
  for (let si = 0; si < STANDS.length; si++) {
    const s = STANDS[si];
    const t = tAtAfterSF(s.af);
    const f = sampleTrackFrame(curve, t);
    const hw = hwAt(t);
    const side = profile.getCurvatureAt(t) < 0 ? -1 : 1;
    const baseLat = hw + KERB_WIDTH + 6.5 + 2 + s.d * 0.5;
    const yaw = Math.atan2(-side * f.right.x, -side * f.right.z);
    let chosen: { cx: number; cz: number } | null = null;
    for (let off = s.minOff ?? 0; off <= 120; off += 2.5) {
      const lat = side * (baseLat + off);
      const cx = f.pos.x + f.right.x * lat;
      const cz = f.pos.z + f.right.z * lat;
      if (boxClearCombined(cx, cz, yaw, s.w, s.d) >= 6.0) {
        chosen = { cx, cz };
        break;
      }
    }
    if (!chosen) continue;
    const baseY = fastTerrainY(chosen.cx, chosen.cz);
    const standY = Math.max(baseY + 0.5, f.pos.y - 0.5);
    const plinthDrop = Math.max(3.5, standY - baseY + 3.0);
    const st = createGrandstand(
      s.w,
      s.d,
      s.h,
      crowdMat,
      s.roofed ? standMats : openRoofMats,
      plinthDrop,
    );
    const slug = s.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    st.name = `madrid_gs_${si}_${slug}`;
    st.position.set(chosen.cx, standY, chosen.cz);
    st.rotation.y = yaw;
    group.add(st);
    standBoxes.push({ cx: chosen.cx, cz: chosen.cz, yaw, w: s.w, d: s.d });
  }

  // ---- 10. M-11 TRUNK_LINK OVERPASS (12-SEGMENT OSM POLYLINE, PIERS ONLY AT CLEAR STATIONS) ----
  const m11 = MADRID_BRIDGES.find((b) => b.id === '34049818');
  let m11BX0 = Infinity,
    m11BX1 = -Infinity,
    m11BZ0 = Infinity,
    m11BZ1 = -Infinity;
  if (m11) {
    for (const p of m11.pts) {
      if (p[0] < m11BX0) m11BX0 = p[0];
      if (p[0] > m11BX1) m11BX1 = p[0];
      if (p[1] < m11BZ0) m11BZ0 = p[1];
      if (p[1] > m11BZ1) m11BZ1 = p[1];
    }
  }
  if (m11) {
    const m11Group = new THREE.Group();
    m11Group.name = 'madrid_m11_overpass';
    const deckMat = new THREE.MeshLambertMaterial({ color: 0xcfd3d8 });
    const m11Pts = m11.pts;
    for (let i = 0; i < m11Pts.length - 1; i++) {
      const a = m11Pts[i];
      const b = m11Pts[i + 1];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.1) continue;
      const seg = new THREE.Group();
      seg.name = `madrid_m11_seg_${i}`;
      seg.position.set((a[0] + b[0]) * 0.5, 0, (a[1] + b[1]) * 0.5);
      seg.rotation.y = Math.atan2(dx, dz);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.75, len + 1.2), deckMat);
      deck.position.y = 19.525; // bottom 19.15, top 19.90
      seg.add(deck);
      for (const side of [-1, 1]) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.1, len + 1.2), steelMat);
        wall.position.set(side * (15.6 * 0.5 - 0.22), 20.45, 0);
        seg.add(wall);
      }
      const median = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, len + 1.2), lineMat);
      median.position.set(0, 19.915, 0);
      seg.add(median);
      m11Group.add(seg);
    }
    for (let i = 0; i < m11Pts.length; i++) {
      const p = m11Pts[i];
      const px = p[0];
      const pz = p[1];
      if (combinedClearAt(px, pz) < 4.5) continue;
      if (hallWithin(px, pz, 1.5)) continue;
      if (pitHitAt(px, pz, 0.8, 5.0)) continue;
      const base = fastTerrainY(px, pz) - 0.4;
      const capBottom = 18.65;
      const ph = Math.max(2, capBottom - base);
      const pier = new THREE.Mesh(new THREE.BoxGeometry(1.5, ph, 1.5), concreteMat);
      pier.name = `madrid_m11_pier_${i}`;
      pier.position.set(px, base + ph * 0.5, pz);
      m11Group.add(pier);
      const prev = m11Pts[Math.max(0, i - 1)];
      const next = m11Pts[Math.min(m11Pts.length - 1, i + 1)];
      const cap = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.5, 1.7), concreteMat);
      cap.name = `madrid_m11_pier_cap_${i}`;
      cap.position.set(px, 18.9, pz);
      cap.rotation.y = Math.atan2(next[0] - prev[0], next[1] - prev[1]);
      m11Group.add(cap);
    }
    group.add(m11Group);
  }

  // ---- 11. T18 PEDESTRIAN FOOTBRIDGE (OSM 516431587, DECK BOTTOM 6.65 m ABOVE TRACK) ----
  const fbFrame = sampleTrackFrame(curve, tAtAfterSF(3947.7));
  const fbGroup = new THREE.Group();
  fbGroup.name = 'madrid_footbridge_t18';
  fbGroup.position.set(fbFrame.pos.x, fbFrame.pos.y, fbFrame.pos.z);
  fbGroup.rotation.y = Math.atan2(fbFrame.tan.x, fbFrame.tan.z);
  const fbDeck = new THREE.Mesh(new THREE.BoxGeometry(39, 0.55, 3.4), roofWhiteMat);
  fbDeck.position.set(0, 6.925, 0);
  fbGroup.add(fbDeck);
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(39, 1.05, 0.12), steelMat);
    rail.position.set(0, 7.725, side * 1.7);
    fbGroup.add(rail);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(4.2, 11.8, 3.4), concreteMat);
    tower.position.set(side * 16.8, 2.7, 0);
    fbGroup.add(tower);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.35, 3.8), roofWhiteMat);
    cap.position.set(side * 16.8, 8.8, 0);
    fbGroup.add(cap);
  }
  group.add(fbGroup);

  // ---- 12. T5-T6 TUNNEL PORTAL (VISUAL TUBE ON THE LEFT, CLEAR OF THE 5.89 m KERB EDGE) ----
  const tunFrame = sampleTrackFrame(curve, tAtAfterSF(1385.2));
  const tunGroup = new THREE.Group();
  tunGroup.name = 'madrid_tunnel_t5t6';
  tunGroup.position.set(tunFrame.pos.x, tunFrame.pos.y, tunFrame.pos.z);
  tunGroup.rotation.y = Math.atan2(tunFrame.tan.x, tunFrame.tan.z);
  const tunX = 14.2; // local +X = LEFT; lat -18.2..-10.2 m
  const tunShell = new THREE.Mesh(new THREE.BoxGeometry(8.0, 7.45, 70), concreteMat);
  tunShell.position.set(tunX, 1.125, 0); // local y -2.6..+4.85
  tunGroup.add(tunShell);
  const tunnelDarkMat = new THREE.MeshBasicMaterial({ color: 0x0b1020 });
  for (const zEnd of [-1, 1]) {
    for (const dx of [-4.35, 4.35]) {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.9, 5.4, 0.8), concreteMat);
      jamb.position.set(tunX + dx, 2.15, zEnd * 35.1);
      tunGroup.add(jamb);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(9.6, 1.0, 0.8), concreteMat);
    lintel.position.set(tunX, 5.35, zEnd * 35.1);
    tunGroup.add(lintel);
    const opening = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 4.3), tunnelDarkMat);
    opening.position.set(tunX, 1.95, zEnd * 35.42);
    if (zEnd < 0) opening.rotation.y = Math.PI;
    tunGroup.add(opening);
    const banner = new THREE.Mesh(
      new THREE.PlaneGeometry(7.6, 0.95),
      new THREE.MeshBasicMaterial({
        map: makeBannerTexture('TÚNEL T5–T6', '#0f172a', '#ffffff', '#c60b1e'),
        side: THREE.DoubleSide,
      }),
    );
    banner.position.set(tunX, 5.35, zEnd * 35.5);
    if (zEnd < 0) banner.rotation.y = Math.PI;
    tunGroup.add(banner);
  }
  group.add(tunGroup);

  // ---- 13. DRY PLATEAU HELPERS + SAFETY BARRIERS (INSTANCED, SKIPPING THE PIT LANE) ----
  const polyBbox = (pts: readonly MadridPt[]): { minX: number; maxX: number; minZ: number; maxZ: number } => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of pts) {
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minZ) minZ = p[1];
      if (p[1] > maxZ) maxZ = p[1];
    }
    return { minX, maxX, minZ, maxZ };
  };
  const BUILDING_BBOX = MADRID_BUILDINGS.map((b) => polyBbox(b.pts));
  const WATER_BBOX = MADRID_WATERS.map((w) => polyBbox(w.pts));
  const inBuildingOrWater = (x: number, z: number): boolean => {
    for (let i = 0; i < MADRID_BUILDINGS.length; i++) {
      const b = BUILDING_BBOX[i];
      if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
      if (pointInPoly(x, z, MADRID_BUILDINGS[i].pts)) return true;
    }
    for (let i = 0; i < MADRID_WATERS.length; i++) {
      const b = WATER_BBOX[i];
      if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
      if (pointInPoly(x, z, MADRID_WATERS[i].pts)) return true;
    }
    return false;
  };
  const standCos = new Float64Array(standBoxes.length);
  const standSin = new Float64Array(standBoxes.length);
  const standHalfW = new Float64Array(standBoxes.length);
  const standHalfD = new Float64Array(standBoxes.length);
  for (let i = 0; i < standBoxes.length; i++) {
    const sb = standBoxes[i];
    standCos[i] = Math.cos(sb.yaw);
    standSin[i] = Math.sin(sb.yaw);
    standHalfW[i] = sb.w * 0.5;
    standHalfD[i] = sb.d * 0.5;
  }
  const inStandBox = (x: number, z: number, margin: number): boolean => {
    for (let i = 0; i < standBoxes.length; i++) {
      const dx = x - standBoxes[i].cx;
      const dz = z - standBoxes[i].cz;
      const c = standCos[i];
      const s = standSin[i];
      const lx = dx * c - dz * s;
      const lz = dx * s + dz * c;
      if (Math.abs(lx) < standHalfW[i] + margin && Math.abs(lz) < standHalfD[i] + margin) return true;
    }
    return false;
  };

  const barrierSteps = 500;
  const barrierLen = (length / barrierSteps) * 0.96;
  const barrierPos: { x: number; y: number; z: number; yaw: number; red: boolean }[] = [];
  const barrierHalfDiag = Math.hypot(0.325, barrierLen * 0.5);
  // Reject barriers whose oriented box self-intersects a folded hairpin or any part of the pit corridor.
  // Clearance is 1-Lipschitz, so a centre clearance >= box half-diagonal + margin proves the whole
  // oriented box clear in a single sample; only marginal stations run the full box/probe evaluation.
  const barrierSafeAt = (cx: number, cz: number, yaw: number): boolean => {
    if (mainClear.clearanceAt(cx, cz) - barrierHalfDiag < 0.45) {
      if (mainClear.boxClearance(cx, cz, yaw, 0.65, barrierLen) < 0.45) return false;
    }
    if (pitClearAt(cx, cz) - barrierHalfDiag < 8.85) {
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      for (const lx of [-0.325, 0.325]) {
        for (const lz of [-barrierLen * 0.5, 0, barrierLen * 0.5]) {
          const wx = cx + lx * c + lz * s;
          const wz = cz - lx * s + lz * c;
          if (pitClearAt(wx, wz) < 0.85) return false;
        }
      }
      if (pitClearAt(cx, cz) < 0.85) return false;
    }
    return true;
  };
  for (let i = 0; i < barrierSteps; i++) {
    const t = i / barrierSteps;
    const f = frames[Math.floor(t * SAMPLES) % SAMPLES];
    const yaw = Math.atan2(f.tan.x, f.tan.z);
    const hw = hwAt(t);
    const lLat = -(hw + KERB_WIDTH + APRON_WIDTH + 1.05);
    const lx = f.pos.x + f.right.x * lLat;
    const lz = f.pos.z + f.right.z * lLat;
    if (barrierSafeAt(lx, lz, yaw)) {
      barrierPos.push({ x: lx, y: f.pos.y + 0.55, z: lz, yaw, red: i % 2 === 0 });
    }
    const rLat = hw + KERB_WIDTH + APRON_WIDTH + 1.05;
    const rx = f.pos.x + f.right.x * rLat;
    const rz = f.pos.z + f.right.z * rLat;
    if (barrierSafeAt(rx, rz, yaw)) {
      barrierPos.push({ x: rx, y: f.pos.y + 0.55, z: rz, yaw, red: i % 2 === 1 });
    }
  }
  const barrierGeo = new THREE.BoxGeometry(0.65, 1.15, barrierLen);
  const redBarriers = barrierPos.filter((b) => b.red);
  const whtBarriers = barrierPos.filter((b) => !b.red);
  const redBarrierInst = new THREE.InstancedMesh(barrierGeo, spainRedMat, redBarriers.length);
  redBarrierInst.name = 'madrid_barriers_red';
  redBarriers.forEach((b, idx) => {
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(0, b.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    redBarrierInst.setMatrixAt(idx, dummy.matrix);
  });
  redBarrierInst.instanceMatrix.needsUpdate = true;
  group.add(redBarrierInst);

  const whtBarrierInst = new THREE.InstancedMesh(barrierGeo, whiteMat, whtBarriers.length);
  whtBarrierInst.name = 'madrid_barriers_white';
  whtBarriers.forEach((b, idx) => {
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(0, b.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    whtBarrierInst.setMatrixAt(idx, dummy.matrix);
  });
  whtBarrierInst.instanceMatrix.needsUpdate = true;
  group.add(whtBarrierInst);

  // ---- 14. BRAKING BOARDS (150 / 100 / 50 m AT 6 MAJOR BRAKING ZONES) ----
  const boardGeo = new THREE.PlaneGeometry(1.4, 1.4);
  const boardMats: Record<number, THREE.MeshBasicMaterial> = {
    150: new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(150, '#c60b1e'), side: THREE.DoubleSide }),
    100: new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(100, '#c60b1e'), side: THREE.DoubleSide }),
    50: new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(50, '#c60b1e'), side: THREE.DoubleSide }),
  };
  const brakingZones: readonly [number, -1 | 1][] = [
    [215, -1], // T1
    [1120, -1], // T4 Ribera del Sena
    [1660, -1], // T7
    [2292, -1], // T12 La Monumental
    [3052, 1], // T13 Las Enlazadas
    [4985, -1], // T22 El Parque
  ];
  for (const [apexM, side] of brakingZones) {
    for (const distM of [150, 100, 50] as const) {
      const bt = tAtAfterSF(apexM - distM);
      const bf = sampleTrackFrame(curve, bt);
      const lat = side * (hwAt(bt) + KERB_WIDTH + 3.2);
      const bx = bf.pos.x + bf.right.x * lat;
      const bz = bf.pos.z + bf.right.z * lat;
      if (combinedClearAt(bx, bz) < 2.2) continue;
      if (hallWithin(bx, bz, 2.0)) continue;
      const board = new THREE.Mesh(boardGeo, boardMats[distM]);
      board.name = `madrid_brake_${apexM}_${distM}`;
      board.position.set(bx, bf.pos.y + 1.35, bz);
      board.rotation.y = Math.atan2(-bf.tan.x, -bf.tan.z);
      group.add(board);
    }
  }

  // ---- 15. FLOODLIGHT MASTS + GLOWS (30 STATIONS, ALTERNATING / FORCED LEFT AT PIT ZONE) ----
  const polePos: { x: number; y: number; z: number }[] = [];
  for (let i = 0; i < 30; i++) {
    const t = (i + 0.35) / 30;
    const f = sampleTrackFrame(curve, t);
    const af = afterSFAt(t);
    const side = af >= 4840 || af <= 470 ? -1 : i % 2 === 0 ? -1 : 1;
    const lat = side * (hwAt(t) + KERB_WIDTH + APRON_WIDTH + 7.5);
    const px = f.pos.x + f.right.x * lat;
    const pz = f.pos.z + f.right.z * lat;
    if (combinedClearAt(px, pz) < 9.0) continue;
    if (hallWithin(px, pz, 3.0)) continue;
    if (inStandBox(px, pz, 2.0)) continue;
    if (inBuildingOrWater(px, pz)) continue;
    if (px > 124 && px < 202 && pz > 699 && pz < 751) continue;
    polePos.push({ x: px, y: fastTerrainY(px, pz), z: pz });
  }
  const poleGeo = new THREE.CylinderGeometry(0.28, 0.48, 22, 6);
  const poleInst = new THREE.InstancedMesh(poleGeo, steelMat, polePos.length);
  poleInst.name = 'madrid_floodlight_poles';
  const glowGeo = new THREE.PlaneGeometry(5.5, 5.5);
  const glowMat = new THREE.MeshBasicMaterial({
    map: makeFloodlightGlowTexture(),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const glowInst = new THREE.InstancedMesh(glowGeo, glowMat, polePos.length);
  glowInst.name = 'madrid_floodlight_glows';
  polePos.forEach((p, idx) => {
    dummy.position.set(p.x, p.y + 11, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(p.x, p.y + 22.2, p.z);
    dummy.rotation.set(0, idx * 0.7, 0);
    dummy.updateMatrix();
    glowInst.setMatrixAt(idx, dummy.matrix);
  });
  poleInst.instanceMatrix.needsUpdate = true;
  glowInst.instanceMatrix.needsUpdate = true;
  group.add(poleInst, glowInst);

  // ---- 16. DRY MADRID PLATEAU WOODLAND / PARK TREES (INSTANCED, CLEAR OF ALL STRUCTURES) ----
  const rng = mulberry32(202616);
  const pbCenterX = pbGroup.position.x;
  const pbCenterZ = pbGroup.position.z;
  const treeAllowed = (x: number, z: number): boolean => {
    // 86 x 21 m pit building + roof / penthouse footprint
    const pdx = x - pbCenterX;
    const pdz = z - pbCenterZ;
    const pbLx = -(pdx * pbFrame.rx + pdz * pbFrame.rz);
    const pbLz = pdx * pbFrame.tx + pdz * pbFrame.tz;
    if (Math.abs(pbLx) < 16 && Math.abs(pbLz) < 48) return false;
    // Paddock slab + 11 team trucks
    if (x > 127 && x < 199 && z > 702 && z < 748) return false;
    // Grandstands (5 m exclusion around each plinth)
    if (inStandBox(x, z, 5.0)) return false;
    // Distant skyline towers (4 m exclusion)
    for (const t of SKYLINE) {
      if (Math.abs(x - t[0]) < t[2] * 0.5 + 4 && Math.abs(z - t[1]) < t[3] * 0.5 + 4) return false;
    }
    // Floodlight masts (6 m root exclusion)
    for (const p of polePos) {
      const dx = x - p.x;
      const dz = z - p.z;
      if (dx * dx + dz * dz < 36) return false;
    }
    // T5-T6 visual tunnel tube on the left
    const tdx = x - tunFrame.pos.x;
    const tdz = z - tunFrame.pos.z;
    const tLx = -(tdx * tunFrame.right.x + tdz * tunFrame.right.z);
    const tLz = tdx * tunFrame.tan.x + tdz * tunFrame.tan.z;
    if (tLx > 5 && tLx < 24 && Math.abs(tLz) < 42) return false;
    // T18 pedestrian footbridge deck + towers
    const fdx = x - fbFrame.pos.x;
    const fdz = z - fbFrame.pos.z;
    const fLx = -(fdx * fbFrame.right.x + fdz * fbFrame.right.z);
    const fLz = fdx * fbFrame.tan.x + fdz * fbFrame.tan.z;
    if (Math.abs(fLx) < 22.5 && Math.abs(fLz) < 6.0) return false;
    // IFEMA halls (5 m exclusion, bbox-filtered) + city building / water footprints (bbox-filtered)
    if (hallWithin(x, z, 5.0)) return false;
    if (inBuildingOrWater(x, z)) return false;
    // M-11 trunk_link viaduct deck corridor (16 m half-width, bbox-guarded)
    if (
      m11 &&
      x > m11BX0 - 16 &&
      x < m11BX1 + 16 &&
      z > m11BZ0 - 16 &&
      z < m11BZ1 + 16 &&
      distToPolyline(x, z, m11.pts) < 16
    )
      return false;
    // Track + pit corridor: combined clearance >= 8 m (canopy max radius ~3.9 m), short-circuited
    if (mainClear.clearanceAt(x, z) < 8.0) return false;
    if (pitClearAt(x, z) < 8.0) return false;
    return true;
  };
  const treeList: { x: number; y: number; z: number; s: number; rot: number; tint: number }[] = [];
  const addTree = (x: number, z: number): boolean => {
    if (treeList.length >= 1400) return false;
    if (!treeAllowed(x, z)) return false;
    treeList.push({
      x,
      y: fastTerrainY(x, z),
      z,
      s: 0.82 + rng() * 0.95,
      rot: rng() * Math.PI * 2,
      tint: rng(),
    });
    return true;
  };
  const scatterPoly = (
    polys: readonly { readonly areaM2: number; readonly pts: readonly MadridPt[] }[],
    areaDiv: number,
    perPolyCap: number,
    categoryCap: number,
  ): void => {
    let categoryAdded = 0;
    for (const poly of polys) {
      if (categoryAdded >= categoryCap || treeList.length >= 1400) break;
      const pts = poly.pts;
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const p of pts) {
        if (p[0] < minX) minX = p[0];
        if (p[0] > maxX) maxX = p[0];
        if (p[1] < minZ) minZ = p[1];
        if (p[1] > maxZ) maxZ = p[1];
      }
      const want = Math.min(perPolyCap, Math.max(2, Math.round(poly.areaM2 / areaDiv)));
      let added = 0;
      for (
        let a = 0;
        a < want * 18 && added < want && categoryAdded < categoryCap && treeList.length < 1400;
        a++
      ) {
        const x = minX + rng() * (maxX - minX);
        const z = minZ + rng() * (maxZ - minZ);
        if (!pointInPoly(x, z, pts)) continue;
        if (addTree(x, z)) {
          added++;
          categoryAdded++;
        }
      }
    }
  };
  scatterPoly(MADRID_FORESTS, 45, 60, 400);
  scatterPoly(MADRID_PARKS, 320, 90, 560);
  scatterPoly(MADRID_GARDENS, 130, 8, 260);
  scatterPoly(MADRID_GRASS, 220, 40, 160);
  // OSM tree rows: plant along each polyline every 8.5 m
  for (const row of MADRID_TREE_ROWS) {
    if (treeList.length >= 1400) break;
    const pts = row.pts;
    for (let pi = 0; pi < pts.length - 1 && treeList.length < 1400; pi++) {
      const a = pts[pi];
      const b = pts[pi + 1];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const segLen = Math.hypot(dx, dz);
      if (segLen < 0.5) continue;
      const steps = Math.max(1, Math.round(segLen / 8.5));
      for (let k = 0; k < steps && treeList.length < 1400; k++) {
        const fr = k / steps;
        addTree(a[0] + dx * fr, a[1] + dz * fr);
      }
      if (pi === pts.length - 2) addTree(b[0], b[1]);
    }
  }

  const TREE_PALETTE = [
    new THREE.Color(0x4f7a3a),
    new THREE.Color(0x5c8344),
    new THREE.Color(0x456b34),
    new THREE.Color(0x6b8a4a),
    new THREE.Color(0x587544),
  ];
  const trunkGeo = new THREE.CylinderGeometry(0.28, 0.45, 3.6, 5);
  const canopyGeo = new THREE.IcosahedronGeometry(2.2, 1);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6b4f35 });
  const canopyMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeList.length);
  trunkInst.name = 'madrid_tree_trunks';
  const canopyInst = new THREE.InstancedMesh(canopyGeo, canopyMat, treeList.length);
  canopyInst.name = 'madrid_tree_canopies';
  // Direct matrix composition (Y rotation only) avoids per-tree Euler/quaternion overhead.
  const treeMat = new THREE.Matrix4();
  treeList.forEach((tr, idx) => {
    const c1 = Math.cos(tr.rot);
    const s1 = Math.sin(tr.rot);
    treeMat.set(c1, 0, s1, tr.x, 0, 1, 0, tr.y + 1.8, -s1, 0, c1, tr.z, 0, 0, 0, 1);
    trunkInst.setMatrixAt(idx, treeMat);

    const rot2 = tr.rot * 1.7;
    const c2 = Math.cos(rot2) * tr.s;
    const s2 = Math.sin(rot2) * tr.s;
    const yScale = tr.s * (0.92 + tr.tint * 0.2);
    treeMat.set(
      c2, 0, s2, tr.x,
      0, yScale, 0, tr.y + 3.6 + 2.2 * tr.s * 0.45,
      -s2, 0, c2, tr.z,
      0, 0, 0, 1,
    );
    canopyInst.setMatrixAt(idx, treeMat);

    const paletteIdx = Math.min(TREE_PALETTE.length - 1, Math.floor(tr.tint * TREE_PALETTE.length));
    canopyInst.setColorAt(idx, TREE_PALETTE[paletteIdx]);
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  canopyInst.instanceMatrix.needsUpdate = true;
  if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
  group.add(trunkInst, canopyInst);

  // ---- 17. MINIMAP, 10 BROADCAST CAMERAS & SHARED PIT-LANE SAMPLER ----
  const minimapPoints: { x: number; z: number }[] = [];
  for (let i = 0; i < 240; i++) {
    const p = curve.getPointAt(i / 240);
    minimapPoints.push({ x: p.x, z: p.z });
  }

  const camAt = (afterSF: number, lat: number, along: number, height: number, fov = 45): BroadcastCam => {
    const t = tAtAfterSF(afterSF);
    const f = sampleTrackFrame(curve, t);
    return {
      t,
      pos: f.pos
        .clone()
        .addScaledVector(f.right, lat)
        .addScaledVector(f.tan, along)
        .add(new THREE.Vector3(0, height, 0)),
      fov,
    };
  };

  const broadcastCams: BroadcastCam[] = [
    camAt(10, -34, 40, 22, 42), // Cam 1: Main straight / start gantry / pit building
    camAt(150, 30, 20, 20, 44), // Cam 2: T1
    camAt(255, -42, -10, 22, 44), // Cam 3: T2-T3 Hortaleza
    camAt(1120, -40, -22, 22, 44), // Cam 4: T4 Ribera del Sena
    camAt(1300, -44, -25, 24, 44), // Cam 5: T5-T6 tunnel portal
    camAt(2292, -40, -24, 24, 44), // Cam 6: T12 La Monumental
    camAt(3052, 40, -22, 24, 44), // Cam 7: T13 Las Enlazadas
    camAt(3730, -44, -20, 24, 44), // Cam 8: T16-T17
    camAt(3900, 50, 35, 30, 46), // Cam 9: T18 Norte / footbridge
    camAt(5000, -36, -50, 26, 44), // Cam 10: T22 El Parque / pit entry
  ];

  const pitFrame = (t: number, point: THREE.Vector3, tangent: THREE.Vector3): void => {
    const raw = wrap(t - entryT);
    const u = raw > 0.5 ? 0 : THREE.MathUtils.clamp(raw / total, 0, 1);
    const p = pitCurve.getPointAt(u);
    point.set(p.x, curve.getPointAt(t).y + PIT_Y, p.z);
    const tg = pitCurve.getTangentAt(u);
    if (Math.hypot(tg.x, tg.z) > 1e-6) tangent.set(tg.x, 0, tg.z).normalize();
    else tangent.set(0, 0, 1);
  };

  // Validate every indexed BufferGeometry before returning
  validateIndexedGeometries(group);

  const setStartLights = (n: number): void => {
    for (let i = 0; i < startLightMats.length; i++) {
      startLightMats[i].color.setHex(i < n ? 0xff1e1e : 0x3b0a0a);
    }
  };

  const setTrackWetness = (wetness: number): void => {
    const w = THREE.MathUtils.clamp(wetness, 0, 1);
    asphaltMat.roughness = THREE.MathUtils.lerp(0.72, 0.16, w);
    asphaltMat.metalness = THREE.MathUtils.lerp(0.10, 0.45, w);
    asphaltMat.color.setScalar(THREE.MathUtils.lerp(1.0, 0.58, w));
    pitAsphaltMat.roughness = THREE.MathUtils.lerp(0.78, 0.20, w);
    pitAsphaltMat.color.setHex(0x8a909a).multiplyScalar(THREE.MathUtils.lerp(1.0, 0.62, w));
  };

  return {
    group,
    curve,
    length,
    halfWidth: MADRID_HALF_WIDTH,
    kerbWidth: KERB_WIDTH,
    getHalfWidthAt: hwAt,
    minimapPoints,
    pitLaneInfo: {
      entryT,
      wallStartT,
      wallEndT,
      exitT,
      fastLaneOffset: MADRID_PIT_FAST_LAT,
      boxLaneOffset: MADRID_PIT_BOX_LAT,
      // 550 m between the lines, as at the real MadRing (auto-motor-und-sport)
      speedLimitStartT: 0.98907,
      speedLimitEndT: 0.09066,
      // Stall centre 3.45 m behind the garage doors, like the recessed bays on standard pits
      garageBayOffset: MADRID_PIT_FAST_LAT + PIT_BLD_R_FRONT + 3.45,
      garageBaySpanM: GARAGE_BAY_SPAN_M,
      speedLimitKmh: 80,
      // Red-flag queue: 22 cars x 6.8 m back from the end of the pit wall
      redQueueAnchorT: wrap(pitTAtS(PIT_WALL_S1) - 0.004),
      scParkT: pitTAtS(PIT_BOX_S[PIT_BOX_S.length - 1] + 23),
      spareBoxT: pitTAtS(PIT_SPARE_BOX_S),
      samplePitFrame: pitFrame,
      teamBoxes,
      teamColors: { ...DEFAULT_TEAM_COLORS },
    },
    broadcastCams,
    circuitLabel: 'SPANISH GP',
    setStartLights,
    setTrackWetness,
    getTargetSpeedKmh: profile.getTargetSpeedKmh,
    getCurvatureAt: profile.getCurvatureAt,
    getIdealLaneAt: profile.getIdealLaneAt,
    isStraightAt: profile.isStraightAt,
  };
}
