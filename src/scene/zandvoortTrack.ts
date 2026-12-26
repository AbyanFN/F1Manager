import * as THREE from 'three';
import {
  ZANDVOORT_HALF_WIDTH,
  ZANDVOORT_KERB_WIDTH,
  ZANDVOORT_SPEED_BINS,
  type ZandvoortTrackProfile,
  buildZandvoortTrackProfile,
} from '../sim/zandvoortGeometry';
import type { BahrainTrack, BroadcastCam } from './bahrainTrack';
import {
  DEFAULT_GARAGE_TEAMS,
  DEFAULT_TEAM_COLORS,
  GARAGE_BAY_SPAN_M,
  type TrackFrame,
  buildRibbonGeometry,
  buildTeamGarageBays,
  buildWobbleDiscGeometry,
  createGrandstand,
  createTrackClearanceHelper,
  makeAsphaltTexture,
  makeBannerTexture,
  makeBrakingBoardTexture,
  makeCheckeredLineTexture,
  makeCrowdTexture,
  makeFloodlightGlowTexture,
  makeKerbTexture,
  makeRunoffTexture,
  sampleTrackFrame,
  validateIndexedGeometries,
  makePitFloorProfile,
  drapeAlongPitRoad,
} from './trackShared';

/**
 * Circuit Zandvoort (Dutch GP, Round 14, DAY, 72 laps) — 13th 1:1 3D circuit.
 * 1:1 OSM centreline (relation 13545573, 4,259.01 m, 14 turns: 10R / 4L, clockwise, 0.34..7.50 m
 * dune elevation) with banked Hugenholtzbocht T3 (+18.9°) & Arie Luyendykbocht T14 (-18.0°).
 *
 * Layout:
 *  - Banked main asphalt + white edge lines + red/white kerbs + dune-grass runoff aprons + full-lap
 *    embankment skirts (plus a dedicated pit-side skirt merged into the right skirt mesh).
 *  - RIGHT-hand (+1) F1 pit lane with surveyed edge profile (`zandvoortPitLaneEdges`, fast lane 10.6 m,
 *    box lane 15.6 m), solid pit wall + orange cap, 11 team garage bays + illuminated signs, and the
 *    228.5 m main pit building (white mullions, glass upper floor, skylights, orange fascia, rooftop
 *    banners "ZANDVOORT / DUTCH GP / CIRCUIT ZANDVOORT").
 *  - Real OSM paddock polygon slab (y=1.12) with 14 team trucks in two rows.
 *  - 9 grandstands (Hoofdtribune, Tarzanbocht, Hugenholtz, Hunserug, Scheivlak, Masters, CM.com,
 *    Hans Ernst, Arie Luyendyk) all pushed clear with `boxClearance >= 9.5 m`.
 *  - Coastal dune terrain (117x97 grid, vertex-coloured), 14 lake basins, North Sea + shore foam +
 *    boulevard, Zandvoort town (275 OSM houses + 19 caravans + 36 cottages, 13 apartment blocks,
 *    3 hotels), 23 car parks, 8 sports pitches, 10 sand patches, ~550 shrubs, ~220 trees.
 *  - Start gantry, checkered line, 22 grid boxes, orange/white barriers, 7 braking zones (150/100/50),
 *    30 floodlight poles, braking boards, minimap and 10 broadcast cameras.
 */

// =====================================================================================
// Exported pit-lane contract
// =====================================================================================
export const ZANDVOORT_PIT_ENTRY_AFTERSF = 4006;
export const ZANDVOORT_PIT_EXIT_AFTERSF = 548;
export const ZANDVOORT_PIT_FAST_LAT = 10.6;
export const ZANDVOORT_PIT_BOX_LAT = 15.6;

/** Pit-lane left/right lateral edges (m, + = right of travel) keyed on unwrapped afterSF (u = afterSF + lap for the exit half). */
const PIT_EDGE_KNOTS: readonly (readonly [number, number, number])[] = [
  [4006, 0, 0],
  [4016.5, 0.7, 5.1],
  [4055, 3.5, 9.9],
  [4077, 5.1, 11.7],
  [4112, 8.0, 14.8],
  [4131, 10.6, 17.4],
  [4147, 13.8, 20.6],
  [4168, 16.3, 23.1],
  [4184, 14.4, 21.2],
  [4211, 11.7, 18.7],
  [4240, 9.5, 20.5],
  [4273, 7.25, 21.45],
  [4441, 7.25, 21.45],
  [4500, 8.8, 21.45], // full width 36 m past the last box: parked Safety Car
  [4520, 9.0, 14.4],
  [4574, 9.2, 14.6],
  [4609, 9.7, 15.3],
  [4628, 10.0, 15.6],
  [4644, 9.2, 14.8],
  [4658, 7.9, 13.5],
  [4674, 6.6, 12.6],
  [4699, 5.4, 11.4],
  [4745, 4.2, 9.6],
  [4764, 3.6, 8.4],
  [4789, 1.6, 4.8],
  [4807, 0, 0],
];

let LAP_LENGTH_CACHE = 0;
/** Exact lap length from the shared geometry profile (needed so wrapped & unwrapped afterSF agree to < 1e-6 m). */
function lapLength(): number {
  if (LAP_LENGTH_CACHE === 0) LAP_LENGTH_CACHE = buildZandvoortTrackProfile().length;
  return LAP_LENGTH_CACHE;
}

/**
 * Authoritative pit-lane corridor edges at `afterSF` metres (wrapped 0..lap or unwrapped u = afterSF + lap for
 * the exit half). Returns `{ left: 0, right: 0 }` outside the pit zone [4006 .. 4807].
 */
export function zandvoortPitLaneEdges(afterSF: number): { left: number; right: number } {
  const u = afterSF < 2000 ? afterSF + lapLength() : afterSF;
  const first = PIT_EDGE_KNOTS[0];
  const last = PIT_EDGE_KNOTS[PIT_EDGE_KNOTS.length - 1];
  if (!(u >= first[0]) || u > last[0]) return { left: 0, right: 0 };
  for (let i = 0; i < PIT_EDGE_KNOTS.length - 1; i++) {
    const a = PIT_EDGE_KNOTS[i];
    const b = PIT_EDGE_KNOTS[i + 1];
    if (u <= b[0]) {
      const f = b[0] === a[0] ? 0 : (u - a[0]) / (b[0] - a[0]);
      return { left: a[1] + (b[1] - a[1]) * f, right: a[2] + (b[2] - a[2]) * f };
    }
  }
  return { left: 0, right: 0 };
}

// =====================================================================================
// Local constants & small deterministic helpers
// =====================================================================================
const LINE_WIDTH = 0.26;
const KERB_WIDTH = ZANDVOORT_KERB_WIDTH;
const APRON_WIDTH = 3.2;
const SKIRT_WIDTH = 28;
const SKIRT_BOTTOM = -3.2; // absolute world Y of every embankment skirt outer edge
const PIT_Y = 0.08; // pit lane surface height above track centerline (0.03 above asphalt, 0.06 above apron)
const PIT_WALL_LAT = 6.85;
const PIT_WALL_HALF = 0.42;
const PIT_WALL_TOP = 1.1;
const PIT_WALL_CAP_Y = 1.14;
const SAMPLES = 1500;
const SF_T = 0.06;
const LAKE_WATER_Y = -0.95;
const PADDOCK_Y = 1.12;
const PIT_BUILDING_Y = 5.05;
const PIT_BUILDING_DEPTH = 19.5;
/** Pit boxes, metres after S/F: as far apart as the straight between the entry kink and the pit exit allows. */
const PIT_BOX_FIRST = 0;
const PIT_BOX_STEP = 20.5;
const PIT_BOX_LAST = PIT_BOX_FIRST + 10 * PIT_BOX_STEP;
const PIT_BUILDING_MID = (PIT_BOX_FIRST + PIT_BOX_LAST) / 2;
const PIT_BUILDING_LEN = 11 * PIT_BOX_STEP + 3;
const PIT_WALL_FROM = -12;
const PIT_WALL_TO = PIT_BOX_LAST + 30;
const PIT_FRONT_X = PIT_BUILDING_DEPTH / 2; // local +X = LEFT = toward track

function clampNum(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Closed 3D wall along a curve range (pit wall). */
function buildSolidWallGeometry(
  frames: readonly TrackFrame[],
  lat: number,
  halfThick: number,
  heightTop: number,
  dropBelowTrack: number,
  keep: (t: number) => boolean,
): THREE.BufferGeometry {
  const samples = frames.length;
  const pos: number[] = [];
  const idx: number[] = [];
  let vBase = 0;
  for (let i = 0; i < samples; i++) {
    const tMid = (i + 0.5) / samples;
    if (!keep(tMid)) continue;
    const f0 = frames[i];
    const f1 = frames[(i + 1) % samples];
    const y0Bot = f0.pos.y - dropBelowTrack;
    const y1Bot = f1.pos.y - dropBelowTrack;
    const y0Top = f0.pos.y + heightTop;
    const y1Top = f1.pos.y + heightTop;
    const lIn = lat - halfThick;
    const lOut = lat + halfThick;
    pos.push(
      f0.pos.x + f0.right.x * lIn, y0Bot, f0.pos.z + f0.right.z * lIn,
      f0.pos.x + f0.right.x * lOut, y0Bot, f0.pos.z + f0.right.z * lOut,
      f0.pos.x + f0.right.x * lIn, y0Top, f0.pos.z + f0.right.z * lIn,
      f0.pos.x + f0.right.x * lOut, y0Top, f0.pos.z + f0.right.z * lOut,
      f1.pos.x + f1.right.x * lIn, y1Bot, f1.pos.z + f1.right.z * lIn,
      f1.pos.x + f1.right.x * lOut, y1Bot, f1.pos.z + f1.right.z * lOut,
      f1.pos.x + f1.right.x * lIn, y1Top, f1.pos.z + f1.right.z * lIn,
      f1.pos.x + f1.right.x * lOut, y1Top, f1.pos.z + f1.right.z * lOut,
    );
    const b = vBase;
    idx.push(b + 2, b + 3, b + 7, b + 2, b + 7, b + 6);
    idx.push(b + 0, b + 2, b + 6, b + 0, b + 6, b + 4);
    idx.push(b + 1, b + 5, b + 7, b + 1, b + 7, b + 3);
    vBase += 8;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Merges position-only indexed ribbon geometries into one (used for the full-lap right skirt + pit skirt). */
function mergeRibbonGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalPos = 0;
  let totalIdx = 0;
  for (const g of geos) {
    totalPos += g.attributes.position.count;
    totalIdx += g.index ? g.index.count : 0;
  }
  const pos = new Float32Array(totalPos * 3);
  const idx = new Uint32Array(totalIdx);
  let vo = 0;
  let io = 0;
  for (const g of geos) {
    const p = g.attributes.position.array as ArrayLike<number>;
    for (let k = 0; k < p.length; k++) pos[vo * 3 + k] = p[k];
    if (g.index) {
      const gi = g.index.array as ArrayLike<number>;
      for (let k = 0; k < gi.length; k++) idx[io + k] = gi[k] + vo;
      io += gi.length;
    }
    vo += g.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeVertexNormals();
  return out;
}

/** Unit gabled roof prism: footprint [-0.5..0.5]^2 in XZ, ridge along Z at y=1 (scale to sx, h, sz). */
function buildGabledRoofGeometry(): THREE.BufferGeometry {
  const pos = [
    -0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5, 0, 1, -0.5, 0, 1, 0.5,
  ];
  const idx = [1, 5, 2, 1, 4, 5, 3, 4, 0, 3, 5, 4, 0, 4, 1, 2, 5, 3];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Point-in-polygon (XZ) for the paddock footprint. */
function pointInPoly(x: number, z: number, poly: readonly (readonly [number, number])[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const zi = poly[i][1];
    const xj = poly[j][0];
    const zj = poly[j][1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Signed-free distance to the paddock polygon boundary (m). */
function distToPoly(x: number, z: number, poly: readonly (readonly [number, number])[]): number {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const ax = poly[j][0];
    const az = poly[j][1];
    const bx = poly[i][0];
    const bz = poly[i][1];
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? clampNum(((x - ax) * dx + (z - az) * dz) / l2, 0, 1) : 0;
    const px = ax + dx * t;
    const pz = az + dz * t;
    const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d2 < best) best = d2;
  }
  return Math.sqrt(best);
}

// =====================================================================================
// Baked OSM / DEM data (game XZ metres) — generated from OpenStreetMap extracts
// =====================================================================================
// [x, z, rx, rz]
const LAKES: readonly (readonly number[])[] = [
  [325.5,191.7,38.2,39.1], [353.3,-808.2,25,25], [169.3,-235.1,31.1,43.8], [-55.3,395.4,90,60.4], [334.1,-168,25,25], [89.6,-210.2,25,52.2],
  [421.8,-492.1,25,25], [877,155.4,25,25], [407.8,-367.5,25,30.4], [702.2,-122.1,25,25], [119.3,298.9,64.3,87.6], [432.1,-856.7,25,29.9],
  [249.5,-162.6,31.8,39.7], [516,-385.2,25,25],
];

// [x, z, halfW, halfD, yaw, minD]
const PARKS: readonly (readonly number[])[] = [
  [-321.7,142.3,70,45,1.03,14], [-385.4,-158.1,70,45,1.17,11], [-354.5,-954.9,59.5,45,1.21,455], [-738,11.5,33.2,45,1.18,316],
  [-116.8,817.6,28,16,0.29,434], [-834.7,474.8,28.3,32.1,-1.16,367], [-968.9,574.5,70,45,1.19,402], [40.5,516,38.9,38,0.71,275],
  [667.3,511.4,28.1,22.9,0.58,397], [-584,-361.1,40.8,45,1.18,316], [-896.5,480.3,28,16,-1.14,443], [-886.3,502.3,28,16,-1.14,442],
  [-75.4,121.5,70,45,0.38,21], [-205.6,237.2,28,31.4,1.33,22], [238.4,74.5,52.5,34.7,0.27,25], [-547.2,194.9,54,45,1.33,45],
  [-743.8,163.9,39.4,45,1.01,245], [174.4,578.1,28,18.1,-0.79,320], [-821.1,213.4,39.7,45,1.15,318], [-725.2,524.9,28,18.7,-0.49,290],
  [-492.9,505.5,70,45,0.01,67], [-649.9,-205.3,35,45,1.17,316], [-441.2,-724.6,41.4,45,1.21,345],
];

const PITCHES: readonly (readonly number[])[] = [
  [-160.1,613.9,50,34,0.06,180], [-104.8,525.7,50,34,0.06,130], [-49,713.3,50,34,-0.79,323], [3.8,641.7,50,34,0.76,321], [49.7,689.4,50,34,0.76,390],
  [97.8,606.5,50,34,-0.79,319], [248.9,475,36,34,0.77,182], [-182.4,562.6,24,16,0.1,155],
];

// [x, z, sx, sz, yaw]
const HOUSES: readonly (readonly number[])[] = [
  [-810,814,6.9,5.9,-0.61], [-561,662,6.3,5,-0.27], [-732,631,6.9,6,-0.62], [-772,892,6.6,5.9,-0.02], [-539,668,6,5,-0.16], [-815,753,6.8,5.9,-0.6],
  [-706,723,6.8,5.9,-0.64], [-961,777,10.5,10.9,-0.65], [-705,822,6.8,6,-0.63], [-769,856,5.3,5,0.02], [-810,791,6.9,6.1,-0.13],
  [-736,579,8.9,7.6,0.63], [-837,772,6.9,6,-0.03], [-644,705,5,5.3,-1.09], [-617,707,5.1,5.6,-1.02], [-467,790,5.4,5,-0.09], [-682,622,6.1,5,0.54],
  [-793,736,5.3,5,-0.1], [-829,850,5.4,5,0.17], [-494,771,6,6,-0.56], [-433,567,5.3,5,-0.36], [-525,738,5,5.1,1.05], [-749,777,5,5.4,-1.12],
  [-799,783,6.9,6.1,-0.69], [-549,730,5.3,5,0.14], [-716,732,6.9,5.9,-0.03], [-617,740,6.9,6.1,-0.99], [-787,649,6.9,6,-0.03],
  [-678,716,5.4,5,-0.14], [-571,643,6.1,5,0.47], [-478,784,6.3,6.1,0.59], [-722,885,6.8,5.9,-0.81], [-761,622,7.1,5.9,-0.8], [-430,597,5.4,5,-0.08],
  [-603,711,5.5,5,0.24], [-461,649,6,5,0.51], [-821,823,6.9,6,-0.03], [-641,757,6.6,6.1,-0.05], [-573,809,6.3,6,0.49], [-521,762,6.3,6.3,-1.01],
  [-662,812,5.4,5,0.04], [-458,752,5.4,5,-0.02], [-771,734,5.3,5,-0.01], [-578,600,6.3,5,0.32], [-656,711,5.3,5,0.23], [-509,703,5.3,5,-0.25],
  [-551,793,6.1,6.1,1.55], [-807,855,5.3,5,0], [-791,858,5.4,5,0.05], [-630,709,5.4,5,0], [-445,759,5.5,5,0.08], [-766,888,6.8,5.9,0.35],
  [-471,548,5.4,5,-0.22], [-659,645,5.4,5,0.18], [-711,867,5.4,5,0.03], [-697,612,5.3,5,0.01], [-708,704,5.4,5,0], [-639,846,5.3,5,-0.06],
  [-759,852,5.5,5,0.05], [-569,582,6.4,5,0.52], [-672,641,6.1,5,-0.06], [-771,636,6.9,5.9,-0.85], [-488,585,5.4,5,-0.22], [-432,674,5,6.1,1.53],
  [-715,830,6.8,6,-0.02], [-455,637,5.9,5,-0.39], [-431,760,5,5.5,1.23], [-564,656,6.1,5,-0.76], [-614,652,5.3,5,0.02], [-683,770,5.3,5,0.05],
  [-682,688,6.1,5,0.41], [-673,668,6.3,5,0.79], [-750,874,7.3,5.9,-0.01], [-434,788,5.4,5,-0.22], [-677,810,5,5.3,1.11], [-570,725,5.4,5,-0.23],
  [-696,775,5.4,5,0.19], [-770,680,5.3,5,-0.15], [-710,826,6.8,6.1,1], [-556,622,5,5.3,-1.18], [-761,609,7.1,6.5,-0.4], [-816,819,6.9,6,1.03],
  [-782,774,5.3,5,0.02], [-733,895,6.8,5.9,1.04], [-654,763,5.4,5.4,-0.17], [-538,737,5.3,5.6,-0.59], [-537,784,7.3,6.3,0.56], [-742,639,6.9,6,0.07],
  [-558,522,5,5,-0.19], [-762,775,5,5.3,1.09], [-447,617,6.6,6,0.02], [-449,705,6,6.1,-0.74], [-645,644,5,5.4,1.29], [-539,556,5.3,5.1,0.48],
  [-844,794,6.8,6,-0.52], [-760,883,6.9,6,0.18], [-629,812,5.3,5.6,-0.41], [-854,802,6.9,6,0.03], [-804,787,6.9,6.1,0.34], [-449,553,5.4,5.1,0.48],
  [-729,783,5.3,5,-0.17], [-756,681,5.3,5,0.07], [-728,890,6.8,5.9,0.98], [-568,649,6.3,5,-1.44], [-806,877,6.1,6.3,-0.45], [-467,590,5.4,5.1,0.47],
  [-1032,815,10.4,7.4,0.25], [-492,673,5.3,5.4,0.48], [-731,852,5.3,5.5,0.44], [-456,607,6.3,6,1.38], [-484,670,5,6,-0.84], [-690,863,5.4,5.4,0.62],
  [-529,580,5.3,5.6,0.41], [-676,767,5,6,-0.52], [-539,691,5.3,5.4,0.19], [-745,740,5,5.3,0.79], [-453,610,6.3,6.9,1.17], [-472,748,5,5.4,1.29],
  [-743,682,5,5.6,1.49], [-529,650,7.8,5,-0.09], [-479,748,5.3,5.6,-0.71], [-463,670,5.3,5.4,0.48], [-676,675,6.3,5,1.38], [-501,577,5.3,5.3,0.24],
  [-671,662,6.1,5,0.25], [-797,679,5.4,5.6,0.4], [-627,650,5,5.6,-1.5], [-494,539,5.3,5.3,0.24], [-820,757,6.9,5.9,0.86], [-567,685,5.3,5.3,0.34],
  [-716,779,5,5.6,-1.44], [-471,671,5,6.1,-1.22], [-641,808,5.4,5.3,0.61], [-622,744,6.9,6.1,0.11], [-679,628,6.3,5,-0.58], [-790,892,6.5,6.3,-0.37],
  [-651,642,5,6.1,-0.7], [-698,671,5.3,5.3,0.12], [-560,549,5,5.3,-0.82], [-615,815,5.3,5.4,0.13], [-731,745,5.3,5.3,0.08], [-568,551,5.3,5.6,0.48],
  [-543,624,5.3,5.3,-0.04], [-674,842,5.4,5.6,0.37], [-501,624,5.1,5.4,0.31], [-537,526,5.3,5.4,0.18], [-737,636,6.9,6,0.81], [-648,808,5,5.3,-1.08],
  [-452,788,5,5.5,-1.14], [-529,622,5.3,5,-0.07], [-474,707,5.3,5.4,0.21], [-440,677,5.4,5.1,-0.55], [-522,534,5.4,5.5,-0.47], [-474,587,5,6,-1.25],
  [-458,643,6,5,1.02], [-690,814,5.4,5.6,0.32], [-775,771,5,5.4,0.69], [-437,714,6,6,0.47], [-754,878,6.8,6,0.29], [-560,685,5,6,-1.55],
  [-570,587,8.4,5,0.35], [-530,738,5,6.3,-1.44], [-528,773,6.1,6.3,-0.98], [-456,550,5,6,-1.25], [-821,851,5,5.3,-0.75], [-778,854,5,5.4,0.89],
  [-551,522,5,5.5,-0.79], [-459,787,5,5.4,0.68], [-508,534,5,5.3,1.29], [-447,788,5,6.5,1.21], [-712,728,7.3,5.9,0.39], [-800,881,6.3,6,0.07],
  [-676,636,6.3,6.1,-1.5], [-784,733,5,5.6,1.02], [-790,678,5,5.3,0.97], [-652,841,5,5.4,-1.55], [-610,709,5,5.6,-0.9], [-711,611,5,5.4,1],
  [-704,776,5,5.4,1.12], [-495,704,5,5.3,0.94], [-662,764,5,5.4,1.14], [-553,687,5,5.3,-1.33], [-630,749,7.4,6,0.28], [-488,706,5,5.3,1.04],
  [-463,548,5,5.3,0.34], [-532,656,7.8,5,0.25], [-556,795,6.1,6.3,-1.26], [-718,614,5.5,5.6,0.21], [-698,863,5,5.4,-1.35], [-660,840,5,5.4,1.35],
  [-536,663,7.8,5,0.26], [-522,622,5,5.4,0.62], [-670,713,5,6,1.11], [-636,754,7.4,6.1,0.32], [-515,576,5,5.4,1.42], [-736,780,5,6,-0.97],
  [-738,741,5,6.1,-0.81], [-743,779,5,5.6,-0.96], [-567,803,6.3,6.9,1.45], [-481,585,5,5.3,0.38], [-825,762,6.9,5.9,0.32], [-521,577,5,5.6,0.99],
  [-794,886,6.3,6.8,-1.53], [-534,778,7.1,6.4,-0.11], [-849,798,6.9,5.9,0.37], [-785,856,5,6,-0.16], [-515,624,5,5.4,1.07], [-768,773,5,5.8,-0.92],
  [-745,848,5,5.5,1.26], [-761,616,7.1,6.5,-1.13], [-478,672,5,5.6,-1.01], [-832,768,7.3,5.9,0.31], [-739,849,5,6.3,0.99], [-646,843,5,6.1,-1.06],
  [-637,707,5,6.4,-1.09], [-554,551,5,5.6,-1], [-712,666,5,6.4,-1.12], [-782,645,7.3,6,0.44], [-655,810,5,6,0.91], [-710,778,5,5.8,1.01],
  [-575,595,8.4,5,0.43], [-523,767,6.3,6.6,-1.2], [-679,682,6.3,5,0.66], [-488,776,6.1,7,1.48], [-501,704,5,6.6,-1.33], [-556,727,5,6,-0.98],
  [-431,717,6.6,7.9,1.18], [-777,677,5,6.1,-0.87], [-704,865,5,6.1,0.94], [-749,683,5,6.3,-1.09], [-514,534,5,6.6,-1.25], [-562,798,6.3,6.9,-1.5],
  [-683,812,5,5.8,0.98], [-752,850,5,6.4,1.13], [-775,640,6.9,5.9,0.39], [-563,726,5,5.3,-0.92], [-814,853,5,6,-0.88], [-437,760,5,6.4,-1.05],
  [-621,812,5,7.8,-1.24], [-621,650,5,7.1,-1.49], [-544,523,5,6,-0.94], [-667,841,5,6.5,0.97], [-547,553,5,7.1,-1.09], [-714,702,5,7.1,-1.12],
  [-669,765,5,5.4,-0.57], [-778,732,5,7.1,1.14], [-481,704,5,6.1,1.08], [-508,623,5,7.3,-1.38], [-501,536,5,7.3,-1.08], [-550,622,5,7.8,-1.23],
  [-483,781,6.3,7.9,-1.56], [-663,712,5,5.8,1.56], [-705,668,5,7.8,-1.18], [-784,677,5,6.3,-1.53], [-508,576,5,7.4,1.42], [-546,688,5,7.3,-1.09],
  [-705,611,5,7.3,1.34], [-465,749,5,7.1,-1], [-755,739,9.8,5.6,-0.11], [-724,701,9.9,6.9,-0.24], [-721,664,9.9,6.8,-0.24], [-968,785,8.6,7.9,0.43],
  [-877,478,9,7,0.42], [-904,648,5.9,7.9,-1.14], [-918,654,6,8,-1.14], [-869,496,8.9,6.8,0.42], [-872,490,9,7,0.42], [-909,650,5.9,7.9,-1.15],
  [-880,472,8.9,6.9,0.42], [-874,484,9,7,0.42], [-914,652,5.9,7.9,-1.15], [-862,507,8.3,9,-1.48], [-987,690,6.9,6.9,0.21], [-563,523,5,5,1.22],
  [-885,465,9.1,7.3,0.22],
];

const CARAVANS: readonly (readonly number[])[] = [
  [404,561,7,7,-1.19], [515,514,5.5,7,1.09], [525,525,7,7,0.65], [418,554,7,7,-0.63], [-1147,901,7,7,1.51], [-1115,810,7,7,1.26],
  [-1029,588,7,7,1.28], [-985,482,7,7,-0.33], [-940,382,7,7,1.02], [-913,311,7,7,1.17], [429,545,7,7,-0.96], [-592,-504,7,7,1.28],
  [441,535,7,7,-1.16], [450,529,7,7,-0.97], [463,522,7,7,-0.86], [474,515,7,7,-0.99], [484,509,4.3,7,-1.39], [497,508,4,7,-1.56],
  [-1143,858,4.7,4.2,-0.26],
];

// [x, z, w, d, yaw, minD]
const APARTMENTS: readonly (readonly number[])[] = [
  [234,869,36,22.1,0.33,585], [-913,602,23.9,26,-1.15,505], [312,882,18.8,26,-1.32,587], [-911,749,26.6,15.7,0.37,574], [-882,534,24,26,-1.14,448],
  [-831,543,36,26,0.98,374], [591,787,36,26,0.76,543], [621,871,36,26,0.88,634], [-855,627,25.7,17.3,0.42,455], [-948,696,17.2,11.8,0.43,584],
  [395,814,36,21.6,0.32,541], [-894,578,19,13.3,0.42,468], [488,787,25.2,14.5,-0.02,535],
];

const HOTELS: readonly (readonly number[])[] = [
  [-841,434,35.3,28,-0.76,350], [-1006,885,40,28,0.4,679], [-710,-96,16,17.3,1.19,332],
];

// [x, z, rx, rz, yaw]
const SANDS: readonly (readonly number[])[] = [
  [232,-571,18.3,16.7,0.71], [41,-651,30.7,23.9,0.16], [858,-519,13.5,27.3,1.35], [639,-975,53.5,55.7,-1.22], [108,-558,24.6,21.1,0.67],
  [1198,802,24.2,30.3,1.02], [901,-436,24.7,67.6,-1.28], [1066,276,77.2,73.9,-0.34], [908,-670,40.3,49,-0.67], [28,477,15.4,16.7,1.11],
];

const PADDOCK_POLY: readonly (readonly [number, number])[] = [
  [-249.6,-260.8], [-205.3,-242.8], [-208.6,-234.2], [-211.3,-223.9], [-214.2,-210.9], [-216.1,-199.5], [-217,-187.9], [-217.3,-169.9], [-217.5,-160.5], [-217.1,-135.2], [-217.8,-131.4], [-219.6,-126.4], [-222.4,-121.7], [-226.3,-117.1], [-229.2,-114.7], [-232.5,-112.7], [-235.4,-111.4], [-238.9,-109.9], [-286.2,-92.3], [-291.4,-90.3], [-295.5,-88.4], [-298.1,-88.5], [-305.8,-95], [-300.1,-109.1], [-297.3,-108], [-289.4,-104.8], [-232,-245.5], [-240.5,-249.1], [-243.1,-250.1], [-242.9,-250.5], [-242.7,-250.9], [-242.6,-251.5], [-242.5,-252.2], [-242.5,-252.8], [-242.5,-253.2], [-242.6,-253.8], [-242.7,-254.4], [-242.9,-255], [-243.2,-255.6], [-243.5,-256.1], [-243.8,-256.5], [-244.2,-257], [-244.5,-257.2], [-245,-257.6], [-245.5,-258], [-246.1,-258.3], [-246.7,-258.5], [-247.3,-258.6], [-248.4,-258.8], [-249.4,-258.7], [-250,-258.6], [-250.6,-258.4],
];

export function createZandvoortTrack(): BahrainTrack {
  const group = new THREE.Group();
  const profile: ZandvoortTrackProfile = buildZandvoortTrackProfile();
  const { curve, length, curvatureProfile } = profile;
  LAP_LENGTH_CACHE = length;
  const SPEED_BINS = ZANDVOORT_SPEED_BINS;

  const tAt = (afterSF: number) => (((SF_T + afterSF / length) % 1) + 1) % 1;
  const afterSFAt = (t: number): number => ((((t - SF_T) % 1) + 1) % 1) * length;
  const PIT_LANE_START_T = tAt(ZANDVOORT_PIT_ENTRY_AFTERSF);
  const PIT_LANE_END_T = tAt(ZANDVOORT_PIT_EXIT_AFTERSF);
  const PIT_WALL_START_T = tAt(PIT_WALL_FROM);
  const PIT_WALL_END_T = tAt(PIT_WALL_TO);
  const inPitZoneT = (t: number) => t >= PIT_LANE_START_T && t <= PIT_LANE_END_T;
  const inPitWallZoneT = (t: number) => t >= PIT_WALL_START_T && t <= PIT_WALL_END_T;

  // Precompute the dense frame ring ONCE and reuse it across every ribbon / wall / barrier.
  // Central-difference tangents avoid 1,500 extra Catmull-Rom tangent lookups (keeps build < 120 ms).
  const frames1500: TrackFrame[] = (() => {
    const pts: THREE.Vector3[] = new Array(SAMPLES);
    for (let i = 0; i < SAMPLES; i++) pts[i] = curve.getPointAt(i / SAMPLES);
    const up = new THREE.Vector3(0, 1, 0);
    const out: TrackFrame[] = new Array(SAMPLES);
    for (let i = 0; i < SAMPLES; i++) {
      const prev = pts[(i + SAMPLES - 1) % SAMPLES];
      const next = pts[(i + 1) % SAMPLES];
      const tan = new THREE.Vector3().subVectors(next, prev).normalize();
      const right = new THREE.Vector3().crossVectors(tan, up);
      if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
      else right.normalize();
      out[i] = { pos: pts[i], tan, right };
    }
    return out;
  })();
  const frames750: TrackFrame[] = Array.from({ length: SAMPLES / 2 }, (_, i) => frames1500[i * 2]);

  // Per-frame lookup tables (width, banking, pit-lane edges): O(1) access instead of re-interpolating
  // the 300-bin profiles / re-scanning the 26 pit knots for every ribbon vertex.
  const hw1500 = new Float32Array(SAMPLES);
  const bank1500 = new Float32Array(SAMPLES);
  const pitL1500 = new Float32Array(SAMPLES);
  const pitR1500 = new Float32Array(SAMPLES);
  for (let i = 0; i < SAMPLES; i++) {
    const tt = i / SAMPLES;
    hw1500[i] = profile.getHalfWidthAt(tt);
    bank1500[i] = profile.getBankAngleAt(tt);
    const e = zandvoortPitLaneEdges(afterSFAt(tt));
    pitL1500[i] = e.left;
    pitR1500[i] = e.right;
  }
  const frameIdx = (t: number): number => ((Math.round(t * SAMPLES) % SAMPLES) + SAMPLES) % SAMPLES;
  const hwAt = (t: number): number => hw1500[frameIdx(t)];
  const bankAt = (t: number): number => bank1500[frameIdx(t)];
  const pitLeftAt = (t: number): number => pitL1500[frameIdx(t)];
  const pitRightAt = (t: number): number => pitR1500[frameIdx(t)];
  // The car path needs a continuous edge: the nearest-frame lookup steps up to 0.57 m between frames.
  const lerpFrames = (table: Float32Array, t: number): number => {
    const x = (((t % 1) + 1) % 1) * SAMPLES;
    const k = Math.floor(x) % SAMPLES;
    return table[k] + (table[(k + 1) % SAMPLES] - table[k]) * (x - Math.floor(x));
  };
  const pitPathLeftAt = (t: number): number => lerpFrames(pitL1500, t);
  const pitPathRightAt = (t: number): number => lerpFrames(pitR1500, t);
  const pitWidthAt = (t: number): number => {
    const k = frameIdx(t);
    return pitR1500[k] - pitL1500[k];
  };

  // Pit-aware clearance helper (rejects both the racing corridor and the pit lane box).
  const clearance = createTrackClearanceHelper(
    curve,
    hwAt,
    KERB_WIDTH,
    { entryT: PIT_LANE_START_T, exitT: PIT_LANE_END_T, fastLat: ZANDVOORT_PIT_FAST_LAT, boxLat: ZANDVOORT_PIT_BOX_LAT },
    1200,
  );

  // =====================================================================================
  // LAKE BASINS (validated against the corridor, shrunk if needed)
  // =====================================================================================
  type Lake = { idx: number; x: number; z: number; rx: number; rz: number };
  const lakes: Lake[] = [];
  for (let i = 0; i < LAKES.length; i++) {
    const [lx, lz, lrx, lrz] = LAKES[i];
    const cl = clearance.clearanceAt(lx, lz);
    let placedLake: Lake | null = null;
    for (const s of [1, 0.82, 0.66, 0.5]) {
      const rx = lrx * s;
      const rz = lrz * s;
      if (cl - Math.max(rx, rz) * 1.05 >= 4) {
        placedLake = { idx: i, x: lx, z: lz, rx, rz };
        break;
      }
    }
    if (placedLake) lakes.push(placedLake);
    else console.warn(`[zandvoort] lake ${i} skipped (clearance ${cl.toFixed(1)} m)`);
  }

  // =====================================================================================
  // COASTAL DUNE TERRAIN (117 x 97 vertices, vertex-coloured, hard-clamped below the track)
  // =====================================================================================
  const T_X_MIN = -1900;
  const T_X_MAX = 1500;
  const T_Z_MIN = -1400;
  const T_Z_MAX = 1400;
  const T_NX = 116;
  const T_NZ = 96;
  const T_W = T_X_MAX - T_X_MIN;
  const T_D = T_Z_MAX - T_Z_MIN;
  const T_COLS = T_NX + 1;

  // 720 track samples (every other frame1500) + 180 coarse samples for a fast nearest-track lookup.
  const trk720x = new Float32Array(720);
  const trk720y = new Float32Array(720);
  const trk720z = new Float32Array(720);
  for (let i = 0; i < 720; i++) {
    const p = frames1500[Math.floor((i * SAMPLES) / 720)].pos;
    trk720x[i] = p.x;
    trk720y[i] = p.y;
    trk720z[i] = p.z;
  }
  const trk180x = new Float32Array(180);
  const trk180z = new Float32Array(180);
  for (let i = 0; i < 180; i++) {
    trk180x[i] = trk720x[i * 4];
    trk180z[i] = trk720z[i * 4];
  }

  const PAD_X0 = -318;
  const PAD_X1 = -196;
  const PAD_Z0 = -270;
  const PAD_Z1 = -78;
  const paddockCapAt = (x: number, z: number): number => {
    if (pointInPoly(x, z, PADDOCK_POLY)) return 1.08;
    const d = distToPoly(x, z, PADDOCK_POLY);
    if (d >= 14) return Infinity;
    return 1.08 + Math.pow(d / 14, 1.5) * 3.0;
  };

  // Precomputed lake-ellipse coefficients for the basin carve pass (avoids per-vertex divisions/sqrts).
  const nLakes = lakes.length;
  const lkX = new Float64Array(nLakes);
  const lkZ = new Float64Array(nLakes);
  const lkIrx = new Float64Array(nLakes);
  const lkIrz = new Float64Array(nLakes);
  const lkScale = new Float64Array(nLakes); // min(rx, rz) / 40
  const lkBx = new Float64Array(nLakes);
  const lkBz = new Float64Array(nLakes);
  const lkOut2 = new Float64Array(nLakes);
  for (let i = 0; i < nLakes; i++) {
    const lk = lakes[i];
    lkX[i] = lk.x;
    lkZ[i] = lk.z;
    lkIrx[i] = 1 / lk.rx;
    lkIrz[i] = 1 / lk.rz;
    lkScale[i] = Math.min(lk.rx, lk.rz) / 40;
    const outer = 1.16 + 40 / Math.min(lk.rx, lk.rz);
    lkBx[i] = lk.rx * outer;
    lkBz[i] = lk.rz * outer;
    lkOut2[i] = outer * outer;
  }

  // Direct typed-array heightfield: skips THREE.PlaneGeometry's per-vertex number[] pushes and
  // computeVertexNormals' generic attribute pass; normals come from finite differences on the grid.
  const T_ROWS = T_NZ + 1;
  const T_SEG_W = T_W / T_NX;
  const T_SEG_D = T_D / T_NZ;
  const tCount = T_COLS * T_ROWS;
  const tArr = new Float32Array(tCount * 3);
  const tNrm = new Float32Array(tCount * 3);
  const tUv = new Float32Array(tCount * 2);
  const tCols = new Float32Array(tCount * 3);
  const terrainGrid = new Float32Array(tCount);
  const tColX = new Float64Array(T_COLS);
  for (let ix = 0; ix < T_COLS; ix++) {
    tColX[ix] = T_X_MIN + ix * T_SEG_W;
    tUv[ix * 2] = ix / T_NX;
  }
  for (let iz = 0; iz < T_ROWS; iz++) {
    const v = 1 - iz / T_NZ;
    for (let ix = 0; ix < T_COLS; ix++) tUv[(iz * T_COLS + ix) * 2 + 1] = v;
  }
  // Patchy palette: sand, marram/dune grass A/B, town paving-grass, beach sand, sea bed.
  const SAND_R = 0.804, SAND_G = 0.733, SAND_B = 0.561;
  const GRA_R = 0.561, GRA_G = 0.604, GRA_B = 0.384;
  const GRB_R = 0.486, GRB_G = 0.545, GRB_B = 0.333;
  const TWN_R = 0.604, TWN_G = 0.627, TWN_B = 0.557;
  const BCH_R = 0.902, BCH_G = 0.851, BCH_B = 0.729;
  const UND_R = 0.659, UND_G = 0.604, UND_B = 0.471;
  const INV_FLAT = 1 / 1.3456;
  for (let iz = 0, i = 0; iz < T_ROWS; iz++) {
    const vz = T_Z_MIN + iz * T_SEG_D;
    for (let ix = 0; ix < T_COLS; ix++, i++) {
    const vx = tColX[ix];
    const i3 = i * 3;
    tArr[i3] = vx;
    tArr[i3 + 2] = vz;

    // Rolling dunes (sum of sines, amp ~0.5-1.5 m) + higher dune-ridge belt away from the circuit.
    const dune =
      2.55 +
      1.05 * Math.sin(vx * 0.0125 + vz * 0.0068 + 0.4) +
      0.72 * Math.sin(vz * 0.019 - vx * 0.0073 + 1.7) +
      0.42 * Math.sin((vx + vz) * 0.026 + 0.9) +
      0.3 * Math.sin(vx * 0.041 - vz * 0.033);
    const rcx = vx - 60;
    const rcz = vz - 30;
    let ridgeT = (Math.sqrt(rcx * rcx + rcz * rcz) - 520) / 620;
    if (ridgeT < 0) ridgeT = 0;
    else if (ridgeT > 1) ridgeT = 1;
    let y = dune + ridgeT * (2.6 + 1.7 * Math.sin(vx * 0.0041 + vz * 0.0037 + 0.6));

    // Zandvoort town: flat village ground (0.3-1.2 m) west of the circuit.
    let townMix = (-500 - vx) / 70;
    if (townMix > 0) {
      if (townMix > 1) townMix = 1;
      const townY = 0.78 + 0.14 * Math.sin(vx * 0.021 + 0.3) * Math.cos(vz * 0.017) + 0.08 * Math.sin(vz * 0.031 + vx * 0.008);
      y = y * (1 - townMix) + townY * townMix;
    }

    // Beach slope + sea bed for x < -1060 (0 at -1140, -1.25 at -1200, -2.0 at -1250, -3.8 at -1700+).
    if (vx < -1060) {
      if (vx >= -1140) {
        const s = (-1060 - vx) / 80;
        y *= (1 - s) * (1 - s);
      } else if (vx >= -1200) {
        y = (-1.25 * (-1140 - vx)) / 60;
      } else if (vx >= -1250) {
        y = -1.25 - (0.75 * (-1200 - vx)) / 50;
      } else {
        let sb = (-1250 - vx) / 450;
        if (sb > 1) sb = 1;
        y = -2.0 - 1.8 * sb;
      }
    }

    // Lake basins: inside normalised radius 1.16 -> <= -1.65 m, blending back to the dunes out to `outer`.
    for (let k = 0; k < nLakes; k++) {
      const dx = vx - lkX[k];
      if (dx > lkBx[k] || dx < -lkBx[k]) continue;
      const dz = vz - lkZ[k];
      if (dz > lkBz[k] || dz < -lkBz[k]) continue;
      const nx = dx * lkIrx[k];
      const nz = dz * lkIrz[k];
      const d2 = nx * nx + nz * nz;
      let c: number;
      if (d2 <= 1.3456) {
        c = -1.65 - 0.35 * (1 - d2 * INV_FLAT);
      } else {
        if (d2 >= lkOut2[k]) continue;
        const s = (Math.sqrt(d2) - 1.16) * lkScale[k];
        c = -1.65 + s * Math.sqrt(s) * 4.8;
      }
      if (c < y) y = c;
    }

    // Paddock terrace cap (real OSM polygon).
    if (vx >= PAD_X0 && vx <= PAD_X1 && vz >= PAD_Z0 && vz <= PAD_Z1) {
      const pc = paddockCapAt(vx, vz);
      if (pc < y) y = pc;
    }

    // Hard clamp under the circuit: outside bbox+halo no vertex can be within 125 m of the track.
    if (vx > -635 && vx < 635 && vz > -560 && vz < 560) {
      let best = Infinity;
      let bi = 0;
      for (let k = 0; k < 180; k++) {
        const dx = vx - trk180x[k];
        const dz = vz - trk180z[k];
        const d2 = dx * dx + dz * dz;
        if (d2 < best) {
          best = d2;
          bi = k;
        }
      }
      // Coarse samples are 23.7 m apart, so anything beyond ~138 m cannot refine below 125 m.
      if (best < 19000) {
        let bd2 = Infinity;
        let by = 0;
        const c0 = bi * 4;
        for (let k = -8; k <= 8; k++) {
          const j = (((c0 + k) % 720) + 720) % 720;
          const dx = vx - trk720x[j];
          const dz = vz - trk720z[j];
          const d2 = dx * dx + dz * dz;
          if (d2 < bd2) {
            bd2 = d2;
            by = trk720y[j];
          }
        }
        const d = Math.sqrt(bd2);
        if (d < 125) {
          const cap = d < 60 ? by - 3.2 : by - 3.2 + Math.pow((d - 60) / 65, 1.4) * 8.0;
          if (y > cap) y = cap;
        }
      }
    }
    terrainGrid[i] = y;
    tArr[i3 + 1] = y;

    // Patchy dune-grass / sand / town / beach vertex colours.
    const n1 = 0.5 + 0.5 * Math.sin(vx * 0.031 + vz * 0.027 + 1.3) * Math.sin(vx * 0.017 - vz * 0.023 + 0.4);
    const n2 = 0.5 + 0.5 * Math.sin(vx * 0.0073 - vz * 0.0091 + 2.1);
    let r: number;
    let g: number;
    let b: number;
    if (vx < -1060) {
      let t = (y + 0.2) / 1.0;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      r = UND_R + (BCH_R - UND_R) * t;
      g = UND_G + (BCH_G - UND_G) * t;
      b = UND_B + (BCH_B - UND_B) * t;
    } else if (vx < -505) {
      const t = n1 * 0.55;
      r = TWN_R + (GRB_R - TWN_R) * t;
      g = TWN_G + (GRB_G - TWN_G) * t;
      b = TWN_B + (GRB_B - TWN_B) * t;
    } else {
      let grassT = (n1 * 0.75 + n2 * 0.25 - 0.32) * 2.2 + (y - 2.0) * 0.06;
      if (grassT < 0) grassT = 0;
      else if (grassT > 1) grassT = 1;
      const gr = GRB_R + (GRA_R - GRB_R) * n1;
      const gg = GRB_G + (GRA_G - GRB_G) * n1;
      const gb = GRB_B + (GRA_B - GRB_B) * n1;
      r = SAND_R + (gr - SAND_R) * grassT;
      g = SAND_G + (gg - SAND_G) * grassT;
      b = SAND_B + (gb - SAND_B) * grassT;
      if (y < -0.92) {
        r = UND_R;
        g = UND_G;
        b = UND_B;
      } else if (y < -0.45) {
        let t = (y + 0.45) / 0.47;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        r = SAND_R * 0.92 + (r - SAND_R * 0.92) * t;
        g = SAND_G * 0.92 + (g - SAND_G * 0.92) * t;
        b = SAND_B * 0.92 + (b - SAND_B * 0.92) * t;
      }
    }
    tCols[i3] = r;
    tCols[i3 + 1] = g;
    tCols[i3 + 2] = b;
    }
  }
  const tIdx = new Uint16Array(T_NX * T_NZ * 6);
  for (let iz = 0, ii = 0; iz < T_NZ; iz++) {
    const row = iz * T_COLS;
    const rowN = row + T_COLS;
    for (let ix = 0; ix < T_NX; ix++, ii += 6) {
      const a = row + ix;
      const b = rowN + ix;
      const c = b + 1;
      const d = a + 1;
      tIdx[ii] = a;
      tIdx[ii + 1] = b;
      tIdx[ii + 2] = d;
      tIdx[ii + 3] = b;
      tIdx[ii + 4] = c;
      tIdx[ii + 5] = d;
    }
  }
  for (let iz = 0; iz < T_ROWS; iz++) {
    const z0 = iz > 0 ? iz - 1 : 0;
    const z1 = iz < T_NZ ? iz + 1 : T_NZ;
    const invSpanZ = 1 / ((z1 - z0) * T_SEG_D);
    const row = iz * T_COLS;
    const row0 = z0 * T_COLS;
    const row1 = z1 * T_COLS;
    for (let ix = 0; ix < T_COLS; ix++) {
      const xL = ix > 0 ? ix - 1 : 0;
      const xR = ix < T_NX ? ix + 1 : T_NX;
      const dhdx = (terrainGrid[row + xR] - terrainGrid[row + xL]) / ((xR - xL) * T_SEG_W);
      const dhdz = (terrainGrid[row1 + ix] - terrainGrid[row0 + ix]) * invSpanZ;
      const inv = 1 / Math.sqrt(dhdx * dhdx + 1 + dhdz * dhdz);
      const i3 = (row + ix) * 3;
      tNrm[i3] = -dhdx * inv;
      tNrm[i3 + 1] = inv;
      tNrm[i3 + 2] = -dhdz * inv;
    }
  }
  const terrainGeo = new THREE.BufferGeometry();
  terrainGeo.setIndex(new THREE.BufferAttribute(tIdx, 1));
  terrainGeo.setAttribute('position', new THREE.BufferAttribute(tArr, 3));
  terrainGeo.setAttribute('normal', new THREE.BufferAttribute(tNrm, 3));
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(tCols, 3));
  terrainGeo.setAttribute('uv', new THREE.BufferAttribute(tUv, 2));
  const terrainMesh = new THREE.Mesh(terrainGeo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  terrainMesh.name = 'zandvoort_dunes_terrain';
  group.add(terrainMesh);

  /** O(1) bilinear lookup into the baked terrain grid (grounding for props, stands, poles, sea-side strips). */
  const fastTerrainY = (x: number, z: number): number => {
    const gx = clampNum(((x - T_X_MIN) / T_W) * T_NX, 0, T_NX - 0.001);
    const gz = clampNum(((z - T_Z_MIN) / T_D) * T_NZ, 0, T_NZ - 0.001);
    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    const fx = gx - ix;
    const fz = gz - iz;
    const i00 = iz * T_COLS + ix;
    const y00 = terrainGrid[i00];
    const y10 = terrainGrid[i00 + 1];
    const y01 = terrainGrid[i00 + T_COLS];
    const y11 = terrainGrid[i00 + T_COLS + 1];
    return (y00 * (1 - fx) + y10 * fx) * (1 - fz) + (y01 * (1 - fx) + y11 * fx) * fz;
  };

  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();

  // =====================================================================================
  // SHARED MATERIALS & TEXTURES (Dutch GP palette: orange / white / blue / dune grass)
  // =====================================================================================
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: makeAsphaltTexture('#2b3038', 0.095),
    roughness: 0.72,
    metalness: 0.1,
  });
  const pitAsphaltMat = new THREE.MeshStandardMaterial({
    map: makeAsphaltTexture('#262b33', 0.07),
    roughness: 0.78,
    metalness: 0.06,
  });
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const kerbMat = new THREE.MeshLambertMaterial({ map: makeKerbTexture('#d81e28', '#f5f6f8') });
  const runoffMat = new THREE.MeshLambertMaterial({
    map: makeRunoffTexture('#f15a24', '#1d4ed8', '#f5f6f8', '#7f8f5a', '#c9b58a'),
  });
  const skirtMat = new THREE.MeshLambertMaterial({ color: 0x74835a });
  const concreteMat = new THREE.MeshLambertMaterial({ color: 0xd8dee6 });
  const darkConcreteMat = new THREE.MeshLambertMaterial({ color: 0x526071 });
  const whiteMat = new THREE.MeshLambertMaterial({ color: 0xf4f6f9 });
  const roofWhiteMat = whiteMat;
  const roofDarkMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
  const roofOrangeMat = new THREE.MeshLambertMaterial({ color: 0xea580c });
  const roofRedMat = new THREE.MeshLambertMaterial({ color: 0xb91c1c });
  const steelMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
  const orangeMat = new THREE.MeshLambertMaterial({ color: 0xf15a24 });
  const blueMat = new THREE.MeshLambertMaterial({ color: 0x1d4ed8 });
  const glassMat = new THREE.MeshLambertMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.56 });
  const glassDeepMat = new THREE.MeshLambertMaterial({ color: 0x1f4e79, transparent: true, opacity: 0.82 });
  const garageDarkMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
  const crowdMat = new THREE.MeshLambertMaterial({
    map: makeCrowdTexture(['#f15a24', '#f8fafc', '#1d4ed8', '#facc15', '#e11d48', '#0ea5e9', '#1e293b']),
    side: THREE.DoubleSide,
  });
  const paddockMat = new THREE.MeshLambertMaterial({ color: 0x757d88 });
  const parkingMat = new THREE.MeshLambertMaterial({ color: 0x7f858c });
  const pitchMat = new THREE.MeshLambertMaterial({ color: 0x4f7f3f });
  const pitchStripeMat = new THREE.MeshLambertMaterial({ color: 0x5c8f47 });
  const sandMat = new THREE.MeshLambertMaterial({ color: 0xd8c79b });
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x1b4f6b, roughness: 0.16, metalness: 0.35 });
  const seaMat = new THREE.MeshStandardMaterial({ color: 0x1e4e68, roughness: 0.22, metalness: 0.3 });
  const foamMat = new THREE.MeshBasicMaterial({ color: 0xf0f6f8, transparent: true, opacity: 0.55 });
  const barrierMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const boulevardMat = new THREE.MeshLambertMaterial({ color: 0x8b9099 });

  // =====================================================================================
  // MAIN TRACK: banked asphalt, white edge lines, kerbs, runoff aprons, embankment skirts
  // =====================================================================================
  const roadGeo = buildRibbonGeometry(curve, {
    samples: SAMPLES,
    lengthM: length,
    uvLenM: 20,
    latLeft: (t) => -hwAt(t),
    latRight: (t) => hwAt(t),
    yLeft: () => 0.05,
    yRight: () => 0.05,
    bankAngle: bankAt,
    frames: frames1500,
  });
  const roadMesh = new THREE.Mesh(roadGeo, asphaltMat);
  roadMesh.name = 'zandvoort_asphalt';
  group.add(roadMesh);

  // Half-resolution lookup tables for the edge / kerb / apron / skirt ribbons (t = i/750 -> frame 2i).
  const N750 = SAMPLES / 2;
  const idx750 = (t: number): number => ((Math.round(t * N750) % N750) + N750) % N750;
  const hw750 = new Float32Array(N750);
  const sinBank750 = new Float32Array(N750);
  const pitL750 = new Float32Array(N750);
  const pitR750 = new Float32Array(N750);
  for (let i = 0; i < N750; i++) {
    hw750[i] = hw1500[i * 2];
    sinBank750[i] = Math.sin(bank1500[i * 2]);
    pitL750[i] = pitL1500[i * 2];
    pitR750[i] = pitR1500[i * 2];
  }
  const bank750At = (t: number): number => bank1500[idx750(t) * 2];
  const edgeHalf = LINE_WIDTH * 0.5;

  for (const side of [-1, 1] as const) {
    const edgeGeo = buildRibbonGeometry(curve, {
      samples: N750,
      lengthM: length,
      uvLenM: 12,
      latLeft: (t) => side * hw750[idx750(t)] - edgeHalf,
      latRight: (t) => side * hw750[idx750(t)] + edgeHalf,
      yLeft: () => 0.085,
      yRight: () => 0.085,
      bankAngle: bank750At,
      frames: frames750,
    });
    const edgeMesh = new THREE.Mesh(edgeGeo, lineMat);
    edgeMesh.name = side === -1 ? 'zandvoort_edge_left' : 'zandvoort_edge_right';
    group.add(edgeMesh);

    const kerbGeo = buildRibbonGeometry(curve, {
      samples: N750,
      lengthM: length,
      uvLenM: 4.2,
      latLeft: (t) => (side === 1 ? hw750[idx750(t)] + 0.06 : -hw750[idx750(t)] - KERB_WIDTH),
      latRight: (t) => (side === 1 ? hw750[idx750(t)] + KERB_WIDTH : -hw750[idx750(t)] - 0.06),
      yLeft: () => 0.1,
      yRight: () => 0.1,
      bankAngle: bank750At,
      skip: (t) => {
        if (side === 1 && inPitZoneT(t)) return true;
        const bin = clampNum(Math.floor(t * SPEED_BINS), 0, SPEED_BINS - 1);
        return Math.abs(curvatureProfile[bin]) < 0.04;
      },
      frames: frames750,
    });
    const kerbMesh = new THREE.Mesh(kerbGeo, kerbMat);
    kerbMesh.name = side === -1 ? 'zandvoort_kerb_left' : 'zandvoort_kerb_right';
    group.add(kerbMesh);
  }

  // Left apron: full lap. Right apron: full lap, widened through the pit zone so it overlaps the pit lane left edge.
  const apronLeftGeo = buildRibbonGeometry(curve, {
    samples: N750,
    lengthM: length,
    uvLenM: 18,
    latLeft: (t) => -hw750[idx750(t)] - APRON_WIDTH,
    latRight: (t) => -hw750[idx750(t)] - 0.04,
    yLeft: () => 0.02,
    yRight: () => 0.02,
    bankAngle: bank750At,
    frames: frames750,
  });
  const apronLeftMesh = new THREE.Mesh(apronLeftGeo, runoffMat);
  apronLeftMesh.name = 'zandvoort_apron_left';
  group.add(apronLeftMesh);

  const apronRightGeo = buildRibbonGeometry(curve, {
    samples: N750,
    lengthM: length,
    uvLenM: 18,
    latLeft: (t) => hw750[idx750(t)] + 0.04,
    latRight: (t) => {
      const k = idx750(t);
      const base = hw750[k] + APRON_WIDTH;
      return pitR750[k] - pitL750[k] > 0.03 ? Math.max(base, pitL750[k] + 0.8) : base;
    },
    yLeft: () => 0.02,
    yRight: () => 0.02,
    bankAngle: bank750At,
    frames: frames750,
  });
  const apronRightMesh = new THREE.Mesh(apronRightGeo, runoffMat);
  apronRightMesh.name = 'zandvoort_apron_right';
  group.add(apronRightMesh);

  // Embankment skirts dropping to absolute world y = -3.2 (outer edge cancels banking lift).
  const frameAt750 = (t: number): TrackFrame => frames750[idx750(t)];
  const skirtOuterY = (t: number, lOuter: number): number =>
    SKIRT_BOTTOM - frameAt750(t).pos.y - lOuter * sinBank750[idx750(t)];
  const buildSkirtRibbon = (side: 1 | -1, pitOnly: boolean): THREE.BufferGeometry =>
    buildRibbonGeometry(curve, {
      samples: N750,
      lengthM: length,
      uvLenM: 36,
      latLeft: (t) => {
        const k = idx750(t);
        if (pitOnly) return pitR750[k] - 0.05;
        return side === 1 ? hw750[k] + APRON_WIDTH - 0.2 : -hw750[k] - APRON_WIDTH - SKIRT_WIDTH;
      },
      latRight: (t) => {
        const k = idx750(t);
        if (pitOnly) return pitR750[k] + SKIRT_WIDTH;
        return side === 1 ? hw750[k] + APRON_WIDTH + SKIRT_WIDTH : -hw750[k] - APRON_WIDTH + 0.2;
      },
      yLeft: (t) => {
        const k = idx750(t);
        if (pitOnly) return PIT_Y - 0.05 - (pitR750[k] - 0.05) * sinBank750[k];
        if (side === 1) return 0.0;
        return skirtOuterY(t, -hw750[k] - APRON_WIDTH - SKIRT_WIDTH);
      },
      yRight: (t) => {
        const k = idx750(t);
        if (pitOnly) return skirtOuterY(t, pitR750[k] + SKIRT_WIDTH);
        if (side === 1) return skirtOuterY(t, hw750[k] + APRON_WIDTH + SKIRT_WIDTH);
        return 0.0;
      },
      bankAngle: bank750At,
      skip: pitOnly
        ? (t) => {
            const k = idx750(t);
            return !(pitR750[k] - pitL750[k] > 0.04);
          }
        : undefined,
      frames: frames750,
    });

  const skirtLeftMesh = new THREE.Mesh(buildSkirtRibbon(-1, false), skirtMat);
  skirtLeftMesh.name = 'zandvoort_skirt_left';
  const skirtRightMesh = new THREE.Mesh(mergeRibbonGeometries([buildSkirtRibbon(1, false), buildSkirtRibbon(1, true)]), skirtMat);
  skirtRightMesh.name = 'zandvoort_skirt_right';
  group.add(skirtLeftMesh, skirtRightMesh);

  // =====================================================================================
  // RIGHT-HAND (+1) PIT LANE, EDGE LINES, SOLID PIT WALL & ORANGE CAP
  // =====================================================================================
  const pitGeo = buildRibbonGeometry(curve, {
    samples: SAMPLES,
    lengthM: length,
    uvLenM: 18,
    latLeft: pitLeftAt,
    latRight: pitRightAt,
    yLeft: () => PIT_Y,
    yRight: () => PIT_Y,
    skip: (t) => pitWidthAt(t) <= 0.03,
    frames: frames1500,
  });
  const pitMesh = new THREE.Mesh(pitGeo, pitAsphaltMat);
  pitMesh.name = 'zandvoort_pit_lane';
  group.add(pitMesh);

  for (const edge of ['left', 'right'] as const) {
    const lineGeo = buildRibbonGeometry(curve, {
      samples: N750,
      lengthM: length,
      uvLenM: 12,
      latLeft: (t) => {
        const k = idx750(t);
        return edge === 'left' ? pitL750[k] - 0.02 : pitR750[k] - 0.14;
      },
      latRight: (t) => {
        const k = idx750(t);
        return edge === 'left' ? pitL750[k] + 0.14 : pitR750[k] + 0.02;
      },
      yLeft: () => PIT_Y + 0.015,
      yRight: () => PIT_Y + 0.015,
      skip: (t) => {
        const k = idx750(t);
        return !(pitR750[k] - pitL750[k] > 0.5);
      },
      frames: frames750,
    });
    const lineMesh = new THREE.Mesh(lineGeo, lineMat);
    lineMesh.name = `zandvoort_pit_edge_line_${edge}`;
    group.add(lineMesh);
  }

  const pitWallGeo = buildSolidWallGeometry(frames1500, PIT_WALL_LAT, PIT_WALL_HALF, PIT_WALL_TOP, 5.0, inPitWallZoneT);
  const pitWallMesh = new THREE.Mesh(pitWallGeo, concreteMat);
  pitWallMesh.name = 'zandvoort_pit_wall';
  const pitWallCapGeo = buildRibbonGeometry(curve, {
    samples: SAMPLES,
    lengthM: length,
    uvLenM: 10,
    latLeft: () => PIT_WALL_LAT - PIT_WALL_HALF,
    latRight: () => PIT_WALL_LAT + PIT_WALL_HALF,
    yLeft: () => PIT_WALL_CAP_Y,
    yRight: () => PIT_WALL_CAP_Y,
    skip: (t) => !inPitWallZoneT(t),
    frames: frames1500,
  });
  const pitWallCapMesh = new THREE.Mesh(pitWallCapGeo, orangeMat);
  pitWallCapMesh.name = 'zandvoort_pit_wall_cap';
  group.add(pitWallMesh, pitWallCapMesh);

  // =====================================================================================
  // START/FINISH LINE, 22 GRID BOXES & START GANTRY
  // =====================================================================================
  const sfFrame = sampleTrackFrame(curve, SF_T);
  const sfHW = hwAt(SF_T);
  const sfLine = new THREE.Mesh(
    new THREE.PlaneGeometry(sfHW * 2, 2.2),
    new THREE.MeshBasicMaterial({ map: makeCheckeredLineTexture() }),
  );
  sfLine.rotation.x = -Math.PI / 2;
  sfLine.rotation.z = Math.atan2(sfFrame.tan.x, sfFrame.tan.z);
  sfLine.position.set(sfFrame.pos.x, sfFrame.pos.y + 0.075, sfFrame.pos.z);
  sfLine.name = 'zandvoort_start_line';
  group.add(sfLine);

  const gridOutlineGeo = (() => {
    const shape = new THREE.Shape();
    shape.moveTo(-2.1, -0.95);
    shape.lineTo(2.1, -0.95);
    shape.lineTo(2.1, 0.95);
    shape.lineTo(-2.1, 0.95);
    shape.closePath();
    const hole = new THREE.Path();
    hole.moveTo(-1.86, -0.71);
    hole.lineTo(-1.86, 0.71);
    hole.lineTo(1.86, 0.71);
    hole.lineTo(1.86, -0.71);
    hole.closePath();
    shape.holes.push(hole);
    const g = new THREE.ShapeGeometry(shape, 1);
    g.rotateX(-Math.PI / 2);
    return g;
  })();
  const gridMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide });
  for (let i = 0; i < 22; i++) {
    const gf = frames1500[Math.floor(tAt(-54.9 - i * 8) * SAMPLES) % SAMPLES];
    const lat = i % 2 === 0 ? -2.5 : 2.5;
    const gm = new THREE.Mesh(gridOutlineGeo, gridMat);
    gm.position.set(gf.pos.x + gf.right.x * lat, gf.pos.y + 0.075, gf.pos.z + gf.right.z * lat);
    gm.rotation.y = Math.atan2(gf.tan.x, gf.tan.z);
    gm.name = `zandvoort_grid_${i}`;
    group.add(gm);
  }

  // Start gantry at SF: local +X = LEFT (-right, lat = -x), local -X = RIGHT (+begin pit side).
  const gantry = new THREE.Group();
  gantry.name = 'zandvoort_start_gantry';
  gantry.position.set(sfFrame.pos.x, sfFrame.pos.y, sfFrame.pos.z);
  gantry.rotation.y = Math.atan2(sfFrame.tan.x, sfFrame.tan.z);
  const gLeftX = 11.45;
  const gRightX = -6.85;
  const gSpan = gLeftX - gRightX;
  const gMidX = (gLeftX + gRightX) * 0.5;
  const gPostH = 14.6;
  const gCross = new THREE.Mesh(new THREE.BoxGeometry(gSpan, 1.5, 1.6), roofDarkMat);
  gCross.position.set(gMidX, 7.8, 0);
  const gAccentTop = new THREE.Mesh(new THREE.BoxGeometry(gSpan + 0.3, 0.34, 1.8), orangeMat);
  gAccentTop.position.set(gMidX, 8.72, 0);
  const gAccentBot = new THREE.Mesh(new THREE.BoxGeometry(gSpan + 0.3, 0.24, 1.75), whiteMat);
  gAccentBot.position.set(gMidX, 6.93, 0);
  const sfBannerTex = makeBannerTexture('DUTCH GP · ZANDVOORT', '#0b1220', '#ffffff', '#f15a24');
  const gSignFront = new THREE.Mesh(new THREE.PlaneGeometry(16.5, 1.85), new THREE.MeshBasicMaterial({ map: sfBannerTex }));
  gSignFront.position.set(gMidX, 7.8, 0.86);
  const gSignBack = new THREE.Mesh(new THREE.PlaneGeometry(16.5, 1.85), new THREE.MeshBasicMaterial({ map: sfBannerTex }));
  gSignBack.position.set(gMidX, 7.8, -0.86);
  gSignBack.rotation.y = Math.PI;
  const gPostL = new THREE.Mesh(new THREE.BoxGeometry(0.9, gPostH, 1.0), steelMat);
  gPostL.position.set(gLeftX, 9.2 - gPostH * 0.5, 0);
  const gPostR = new THREE.Mesh(new THREE.BoxGeometry(0.6, gPostH, 0.8), orangeMat);
  gPostR.position.set(gRightX, 9.2 - gPostH * 0.5, 0);
  gantry.add(gCross, gAccentTop, gAccentBot, gSignFront, gSignBack, gPostL, gPostR);
  const lightMats: THREE.MeshBasicMaterial[] = [];
  for (let i = 0; i < 5; i++) {
    const lm = new THREE.MeshBasicMaterial({ color: 0x1e293b });
    lightMats.push(lm);
    const lx = (i - 2) * 1.4;
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.08, 0.45), steelMat);
    housing.position.set(lx, 6.45, -0.9);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.8, 0.2), lm);
    bulb.position.set(lx, 6.45, -1.14);
    gantry.add(housing, bulb);
  }
  group.add(gantry);

  // =====================================================================================
  // MAIN PIT BUILDING (228.5 m x 19.5 m; front facade lat is scanned against every local frame)
  // =====================================================================================
  const tMid = tAt(PIT_BUILDING_MID);
  const fm = sampleTrackFrame(curve, tMid);
  // Heading of the whole row, not of its midpoint: the straight bends slightly, the facade stays close to every box
  const rowA = curve.getPointAt(tAt(PIT_BOX_FIRST));
  const rowB = curve.getPointAt(tAt(PIT_BOX_LAST));
  const bYaw = Math.atan2(rowB.x - rowA.x, rowB.z - rowA.z);
  // rotation.y = bYaw maps local +X -> (tan.z, 0, -tan.x) = LEFT (toward track); local +Z -> tangent.
  const lux = Math.cos(bYaw);
  const luz = -Math.sin(bYaw);
  const lzx = Math.sin(bYaw);
  const lzz = Math.cos(bYaw);
  let minFacadeLat = Infinity;
  for (let a = PIT_BOX_FIRST - 12; a <= PIT_BOX_LAST + 12; a += 4) {
    const wx = fm.pos.x + lux * PIT_FRONT_X + lzx * (a - PIT_BUILDING_MID);
    const wz = fm.pos.z + luz * PIT_FRONT_X + lzz * (a - PIT_BUILDING_MID);
    const ff = sampleTrackFrame(curve, tAt(a));
    const lat = (wx - ff.pos.x) * ff.right.x + (wz - ff.pos.z) * ff.right.z;
    if (lat < minFacadeLat) minFacadeLat = lat;
  }
  const centerLat = 21.97 - minFacadeLat;
  const bCx = fm.pos.x + fm.right.x * centerLat;
  const bCz = fm.pos.z + fm.right.z * centerLat;
  const bY = PIT_BUILDING_Y;
  const bLocalToWorld = (lx: number, lz: number): [number, number] => [
    bCx + lux * lx + lzx * lz,
    bCz + luz * lx + lzz * lz,
  ];

  const pitBuilding = new THREE.Group();
  pitBuilding.name = 'zandvoort_pit_building';
  pitBuilding.position.set(bCx, bY, bCz);
  pitBuilding.rotation.y = bYaw;

  const bFound = new THREE.Mesh(new THREE.BoxGeometry(20.5, 5.0, PIT_BUILDING_LEN + 1.5), darkConcreteMat);
  bFound.position.set(0, -2.5, 0);
  // Ground floor set back behind real V4-02 recessed garage bays (elevated building base at PIT_BUILDING_Y).
  const BAY_FACADE_X = PIT_FRONT_X; // 9.75 local => facade lat +21.97 m
  const BAY_DEPTH = 7.2;
  const BAY_HEIGHT = 3.0;
  const WALL_HEIGHT = 4.7; // covers the first white band, so the boom over the pit boxes stays below the wall top
  const GARAGE_FACADE_LAT = 21.97; // scanned min facade lateral used for centerLat
  const lowerBackFrontX = BAY_FACADE_X - BAY_DEPTH - 0.15;
  const bGround = new THREE.Mesh(
    new THREE.BoxGeometry(lowerBackFrontX + PIT_BUILDING_DEPTH * 0.5, WALL_HEIGHT, PIT_BUILDING_LEN),
    concreteMat,
  );
  bGround.position.set((lowerBackFrontX - PIT_BUILDING_DEPTH * 0.5) * 0.5, WALL_HEIGHT * 0.5, 0);
  const bBand1 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.5, PIT_BUILDING_LEN + 1), whiteMat);
  bBand1.position.set(9.8, 4.25, 0);
  const bBand2 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.35, PIT_BUILDING_LEN + 0.6), whiteMat);
  bBand2.position.set(9.79, 7.25, 0);
  const bGlass = new THREE.Mesh(new THREE.BoxGeometry(19.2, 5.7, PIT_BUILDING_LEN - 2.4), glassDeepMat);
  bGlass.position.set(0, 7.35, 0);
  const bRoof = new THREE.Mesh(new THREE.BoxGeometry(21.2, 0.7, PIT_BUILDING_LEN + 2.4), whiteMat);
  bRoof.position.set(0.35, 10.55, 0);
  const bFascia = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.7, PIT_BUILDING_LEN + 2.6), orangeMat);
  bFascia.position.set(10.95, 10.55, 0);
  const bCoping = new THREE.Mesh(new THREE.BoxGeometry(21.5, 0.18, PIT_BUILDING_LEN + 2.8), whiteMat);
  bCoping.position.set(0.35, 11.0, 0);
  pitBuilding.add(bFound, bGround, bBand1, bBand2, bGlass, bRoof, bFascia, bCoping);
  for (const sz of [-PIT_BUILDING_LEN * 0.5 - 0.3, PIT_BUILDING_LEN * 0.5 + 0.3]) {
    const ew = new THREE.Mesh(new THREE.BoxGeometry(19.6, 6.2, 0.8), concreteMat);
    ew.position.set(-0.1, 7.4, sz);
    pitBuilding.add(ew);
  }
  for (const sx of [-5, 0, 5]) {
    const sk = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.45, PIT_BUILDING_LEN - 48), glassMat);
    sk.position.set(sx, 11.12, 0);
    pitBuilding.add(sk);
  }
  // White mullion fins on the upper glass facade (front face local x = 9.75 -> lat >= 21.97)
  const finCount = Math.round(PIT_BUILDING_LEN / 5.86);
  const fins = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 5.7, 0.22), whiteMat, finCount);
  for (let i = 0; i < finCount; i++) {
    dummy.position.set(9.6, 7.35, (i - (finCount - 1) / 2) * 5.862);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    fins.setMatrixAt(i, dummy.matrix);
  }
  fins.instanceMatrix.needsUpdate = true;
  fins.count = finCount;
  fins.name = 'zandvoort_pit_mullions';
  pitBuilding.add(fins);

  // Rooftop banner signs facing the pit straight (+X local)
  const roofSignDefs: readonly (readonly [string, string, string, string, number])[] = [
    ['ZANDVOORT', '#f15a24', '#ffffff', '#ffffff', -54],
    ['DUTCH GP', '#0b1220', '#ffffff', '#f15a24', 0],
    ['CIRCUIT ZANDVOORT', '#1d4ed8', '#ffffff', '#f15a24', 54],
  ];
  for (const [text, bg, fg, accent, sz] of roofSignDefs) {
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3.6, 33), roofDarkMat);
    back.position.set(9.3, 11.65, sz);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(32, 2.8),
      new THREE.MeshBasicMaterial({ map: makeBannerTexture(text, bg, fg, accent) }),
    );
    sign.rotation.y = Math.PI / 2;
    sign.position.set(9.48, 12.0, sz);
    pitBuilding.add(back, sign);
  }
  // 3 rooftop flag masts (back edge of the roof, far from the track)
  const flagMat = new THREE.MeshLambertMaterial({ color: 0xf15a24, side: THREE.DoubleSide });
  for (const sz of [-70, 18, 72]) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 4.4, 6), steelMat);
    mast.position.set(-8.5, 13.1, sz);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.5), flagMat);
    flag.position.set(-7.0, 14.4, sz);
    pitBuilding.add(mast, flag);
  }
  group.add(pitBuilding);
  // The pit road is not level: floors, walls and roof lines follow it so every garage door meets its pit box
  const pitFloorY = makePitFloorProfile(
    curve,
    pitBuilding.position,
    pitBuilding.rotation.y,
    21.97,
    tMid - (PIT_BUILDING_LEN * 0.5 + 15) / length,
    tMid + (PIT_BUILDING_LEN * 0.5 + 15) / length,
  );
  drapeAlongPitRoad(pitBuilding.children, pitBuilding, pitFloorY);

  // =====================================================================================
  // 11 TEAM PIT BOXES + SHARED V4-02 GARAGE BAY ROW (aligned to the pit boxes)
  // =====================================================================================
  const teamBoxes: Record<string, number> = {};
  const bayZ: number[] = [];
  DEFAULT_GARAGE_TEAMS.forEach((tm, idx) => {
    const sBay = PIT_BOX_FIRST + PIT_BOX_STEP * idx;
    teamBoxes[tm.code] = tAt(sBay);
    // The straight building meets the slightly curved pit road: every bay goes where its box really is
    const f = sampleTrackFrame(curve, teamBoxes[tm.code]);
    const dx = f.pos.x + f.right.x * GARAGE_FACADE_LAT - pitBuilding.position.x;
    const dz = f.pos.z + f.right.z * GARAGE_FACADE_LAT - pitBuilding.position.z;
    bayZ.push(dx * Math.sin(pitBuilding.rotation.y) + dz * Math.cos(pitBuilding.rotation.y));
  });
  const garageRow = buildTeamGarageBays({
    teams: DEFAULT_GARAGE_TEAMS,
    bayZ,
    bayWidth: PIT_BOX_STEP - 1.9,
    bayDepth: BAY_DEPTH,
    bayHeight: BAY_HEIGHT,
    wallHeight: WALL_HEIGHT,
    rowMinZ: -PIT_BUILDING_LEN * 0.5,
    rowMaxZ: PIT_BUILDING_LEN * 0.5,
    boxLaneDistance: GARAGE_FACADE_LAT - ZANDVOORT_PIT_BOX_LAT,
    floorY: pitFloorY,
    stallSpanM: GARAGE_BAY_SPAN_M,
    nameplateWidth: 13.8,
    nameplateHeight: 0.9,
    nameplateY: 3.5,
    facadeColor: 0xd8dee6,
    namePrefix: 'zandvoort_pit',
  });
  garageRow.position.x = BAY_FACADE_X - 0.18;
  pitBuilding.add(garageRow);

  // =====================================================================================
  // PADDOCK TERRACE SLAB (real OSM polygon, top y = 1.12) & 14 TEAM TRUCKS
  // =====================================================================================
  const padShape = new THREE.Shape();
  padShape.moveTo(PADDOCK_POLY[0][0], PADDOCK_POLY[0][1]);
  for (let i = 1; i < PADDOCK_POLY.length; i++) padShape.lineTo(PADDOCK_POLY[i][0], PADDOCK_POLY[i][1]);
  padShape.closePath();
  const padGeo = new THREE.ExtrudeGeometry(padShape, { depth: 1.0, bevelEnabled: false, curveSegments: 1 });
  padGeo.rotateX(Math.PI / 2);
  padGeo.translate(0, PADDOCK_Y, 0);
  const padMesh = new THREE.Mesh(padGeo, paddockMat);
  padMesh.name = 'zandvoort_paddock_apron';
  group.add(padMesh);

  const truckSpots: { lx: number; lz: number }[] = [];
  const tryTruck = (lx: number, lz: number): void => {
    if (truckSpots.length >= 14) return;
    const [wx, wz] = bLocalToWorld(lx, lz);
    if (!pointInPoly(wx, wz, PADDOCK_POLY)) return;
    if (distToPoly(wx, wz, PADDOCK_POLY) < 6.5) return;
    if (clearance.boxClearance(wx, wz, bYaw, 4.4, 12.8) < 6.0) return;
    truckSpots.push({ lx, lz });
  };
  const truckZ0 = 20 - PIT_BUILDING_MID; // the paddock does not move with the row of garages
  for (let k = 0; k < 11; k++) tryTruck(-25.7, truckZ0 + k * 14);
  for (let k = 0; k < 11; k++) tryTruck(-37.7, truckZ0 + k * 14);
  if (truckSpots.length < 14) {
    for (let k = 0; k < 14; k++) tryTruck(-49.7, truckZ0 + k * 14);
  }
  if (truckSpots.length < 14) console.warn(`[zandvoort] only ${truckSpots.length}/14 truck spots passed clearance`);
  const nTrucks = truckSpots.length;
  const truckGroup = new THREE.Group();
  truckGroup.name = 'zandvoort_team_trucks';
  truckGroup.position.set(bCx, PADDOCK_Y, bCz);
  truckGroup.rotation.y = bYaw;
  const truckChassis = new THREE.InstancedMesh(new THREE.BoxGeometry(3.0, 0.5, 11), garageDarkMat, Math.max(1, nTrucks));
  const truckBodies = new THREE.InstancedMesh(new THREE.BoxGeometry(3.8, 3.2, 12), whiteMat, Math.max(1, nTrucks));
  const truckRoofs = new THREE.InstancedMesh(new THREE.BoxGeometry(4.4, 0.35, 12.8), roofDarkMat, Math.max(1, nTrucks));
  const truckStripeMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const truckStripes = new THREE.InstancedMesh(new THREE.BoxGeometry(3.84, 1.0, 12.04), truckStripeMat, Math.max(1, nTrucks));
  for (let i = 0; i < nTrucks; i++) {
    const sp = truckSpots[i];
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.position.set(sp.lx, 0.25, sp.lz);
    dummy.updateMatrix();
    truckChassis.setMatrixAt(i, dummy.matrix);
    dummy.position.set(sp.lx, 2.05, sp.lz);
    dummy.updateMatrix();
    truckBodies.setMatrixAt(i, dummy.matrix);
    dummy.position.set(sp.lx, 3.825, sp.lz);
    dummy.updateMatrix();
    truckRoofs.setMatrixAt(i, dummy.matrix);
    dummy.position.set(sp.lx, 2.1, sp.lz);
    dummy.updateMatrix();
    truckStripes.setMatrixAt(i, dummy.matrix);
    tmpColor.setHex(DEFAULT_GARAGE_TEAMS[i % DEFAULT_GARAGE_TEAMS.length].color);
    truckStripes.setColorAt(i, tmpColor);
  }
  truckChassis.count = nTrucks;
  truckBodies.count = nTrucks;
  truckRoofs.count = nTrucks;
  truckStripes.count = nTrucks;
  truckChassis.instanceMatrix.needsUpdate = true;
  truckBodies.instanceMatrix.needsUpdate = true;
  truckRoofs.instanceMatrix.needsUpdate = true;
  truckStripes.instanceMatrix.needsUpdate = true;
  if (truckStripes.instanceColor) truckStripes.instanceColor.needsUpdate = true;
  truckChassis.name = 'zandvoort_truck_chassis';
  truckBodies.name = 'zandvoort_truck_bodies';
  truckRoofs.name = 'zandvoort_truck_roofs';
  truckStripes.name = 'zandvoort_truck_stripes';
  truckGroup.add(truckChassis, truckBodies, truckRoofs, truckStripes);
  group.add(truckGroup);

  // =====================================================================================
  // 9 GRANDSTANDS (every footprint pushed away from the track with boxClearance >= 9.5 m)
  // =====================================================================================
  type StandDef = {
    id: string;
    afterSF: number;
    side: 1 | -1;
    w: number;
    d: number;
    h: number;
    latCenter?: number;
    roof: THREE.Material;
    accentPrimary: THREE.Material;
    accentSecondary: THREE.Material;
    banner?: { text: string; w: number; h: number; bg: string; accent: string };
  };
  const standDefs: readonly StandDef[] = [
    {
      id: 'hoofdtribune', afterSF: -6, side: -1, w: 78, d: 26, h: 20, latCenter: -30.0,
      roof: roofOrangeMat, accentPrimary: orangeMat, accentSecondary: whiteMat,
      banner: { text: 'HOOFDTRIBUNE · DUTCH GP', w: 50, h: 2.6, bg: '#f15a24', accent: '#ffffff' },
    },
    { id: 'tarzanbocht', afterSF: 380, side: -1, w: 90, d: 18, h: 14, roof: roofWhiteMat, accentPrimary: orangeMat, accentSecondary: blueMat },
    { id: 'hugenholtz', afterSF: 880, side: 1, w: 80, d: 18, h: 15, roof: roofWhiteMat, accentPrimary: blueMat, accentSecondary: orangeMat },
    { id: 'hunserug', afterSF: 1100, side: -1, w: 70, d: 16, h: 13, roof: roofDarkMat, accentPrimary: orangeMat, accentSecondary: whiteMat },
    { id: 'scheivlak', afterSF: 1770, side: -1, w: 76, d: 16, h: 14, roof: roofWhiteMat, accentPrimary: orangeMat, accentSecondary: blueMat },
    { id: 'masters', afterSF: 2080, side: -1, w: 70, d: 16, h: 14, roof: roofOrangeMat, accentPrimary: whiteMat, accentSecondary: blueMat },
    { id: 'cmcom', afterSF: 2500, side: 1, w: 76, d: 16, h: 14, roof: roofWhiteMat, accentPrimary: blueMat, accentSecondary: orangeMat },
    {
      id: 'hansernst', afterSF: 3095, side: -1, w: 70, d: 15, h: 13,
      roof: roofRedMat, accentPrimary: whiteMat, accentSecondary: orangeMat,
      banner: { text: 'CM.COM · DUTCH GP', w: 40, h: 2.2, bg: '#0b1220', accent: '#f15a24' },
    },
    { id: 'arieluyendyk', afterSF: 3580, side: -1, w: 88, d: 18, h: 16, roof: roofDarkMat, accentPrimary: orangeMat, accentSecondary: whiteMat },
  ];
  type PlacedStand = { x: number; z: number; w: number; d: number; yaw: number; margin: number };
  const placedStands: PlacedStand[] = [];
  for (const s of standDefs) {
    const t = tAt(s.afterSF);
    const f = sampleTrackFrame(curve, t);
    const yaw = s.side === -1 ? Math.atan2(f.right.x, f.right.z) : Math.atan2(-f.right.x, -f.right.z);
    const baseLat = s.latCenter ?? s.side * (hwAt(t) + APRON_WIDTH + 8.0 + s.d * 0.5);
    const cx = f.pos.x + f.right.x * baseLat;
    const cz = f.pos.z + f.right.z * baseLat;
    const pushed = clearance.pushBoxClear(cx, cz, yaw, s.w, s.d, s.side * f.right.x, s.side * f.right.z, 9.5, 110);
    if (!pushed.ok) {
      console.warn(`[zandvoort] stand ${s.id} could not be pushed clear; skipped`);
      continue;
    }
    const margin = clearance.boxClearance(pushed.x, pushed.z, yaw, s.w, s.d);
    if (margin < 9.0) console.warn(`[zandvoort] stand ${s.id} clearance margin ${margin.toFixed(2)} m < 9.0`);
    const ty = fastTerrainY(pushed.x, pushed.z);
    const plinthDrop = Math.max(0, f.pos.y - ty) + 1.0;
    const gs = createGrandstand(
      s.w,
      s.d,
      s.h,
      crowdMat,
      {
        concrete: concreteMat,
        roof: s.roof,
        steel: steelMat,
        accentPrimary: s.accentPrimary,
        accentSecondary: s.accentSecondary,
      },
      plinthDrop,
    );
    if (s.banner) {
      const b = new THREE.Mesh(
        new THREE.PlaneGeometry(s.banner.w, s.banner.h),
        new THREE.MeshBasicMaterial({ map: makeBannerTexture(s.banner.text, s.banner.bg, '#ffffff', s.banner.accent) }),
      );
      b.position.set(0, s.h * 0.9, s.d * 0.67 + 0.46);
      gs.add(b);
    }
    gs.name = `zandvoort_stand_${s.id}`;
    gs.position.set(pushed.x, ty, pushed.z);
    gs.rotation.y = yaw;
    group.add(gs);
    placedStands.push({ x: pushed.x, z: pushed.z, w: s.w, d: s.d, yaw, margin });
  }

  // Registry of occupied ground rectangles so vegetation & poles never spawn inside buildings.
  type RectZone = { x: number; z: number; hw: number; hd: number; yaw: number; c: number; s: number };
  const makeRect = (x: number, z: number, hw: number, hd: number, yaw: number): RectZone => ({
    x,
    z,
    hw,
    hd,
    yaw,
    c: Math.cos(yaw),
    s: Math.sin(yaw),
  });
  const placedRects: RectZone[] = [];
  for (const ps of placedStands) {
    placedRects.push(makeRect(ps.x, ps.z, ps.w * 0.5 + 3, ps.d * 0.5 + 3, ps.yaw));
  }
  const inAnyRect = (x: number, z: number, pad = 0): boolean => {
    for (let i = 0; i < placedRects.length; i++) {
      const r = placedRects[i];
      const dx = x - r.x;
      const dz = z - r.z;
      const lx = dx * r.c - dz * r.s;
      if (lx <= -r.hw - pad || lx >= r.hw + pad) continue;
      const lz = dx * r.s + dz * r.c;
      if (lz > -r.hd - pad && lz < r.hd + pad) return true;
    }
    return false;
  };

  // =====================================================================================
  // ORANGE / WHITE SAFETY BARRIERS (InstancedMesh, ~3.4 m spacing, right side off in pit zone)
  // =====================================================================================
  const barrierSteps = 1250;
  const barGeo = new THREE.BoxGeometry(0.32, 0.95, 2.8);
  const barLeft = new THREE.InstancedMesh(barGeo, barrierMat, barrierSteps);
  const barRight = new THREE.InstancedMesh(barGeo, barrierMat, barrierSteps);
  const cOrange = new THREE.Color(0xf15a24);
  const cWhite = new THREE.Color(0xf5f6f8);
  let nBarLeft = 0;
  let nBarRight = 0;
  for (let i = 0; i < barrierSteps; i++) {
    const t = i / barrierSteps;
    const fi = Math.floor(t * SAMPLES) % SAMPLES;
    const ki = Math.round(t * SAMPLES) % SAMPLES;
    const f = frames1500[fi];
    const sinB = Math.sin(bank1500[ki]);
    const cosB = Math.cos(bank1500[ki]);
    const yaw = Math.atan2(f.tan.x, f.tan.z);
    const latBase = hw1500[ki] + APRON_WIDTH + 0.95;
    // LEFT barrier (-1): odd/even alternation
    {
      const lat = -latBase;
      const bx = f.pos.x + f.right.x * lat * cosB;
      const bz = f.pos.z + f.right.z * lat * cosB;
      if (clearance.clearanceAt(bx, bz) >= 2.2) {
        dummy.position.set(bx, f.pos.y + lat * sinB + 0.44, bz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        barLeft.setMatrixAt(nBarLeft, dummy.matrix);
        barLeft.setColorAt(nBarLeft, i % 2 === 0 ? cOrange : cWhite);
        nBarLeft++;
      }
    }
    // RIGHT barrier (+1): skipped through the pit-lane zone
    if (!inPitZoneT(t)) {
      const lat = latBase;
      const bx = f.pos.x + f.right.x * lat * cosB;
      const bz = f.pos.z + f.right.z * lat * cosB;
      if (clearance.clearanceAt(bx, bz) >= 2.2) {
        dummy.position.set(bx, f.pos.y + lat * sinB + 0.44, bz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        barRight.setMatrixAt(nBarRight, dummy.matrix);
        barRight.setColorAt(nBarRight, (i + 1) % 2 === 0 ? cOrange : cWhite);
        nBarRight++;
      }
    }
  }
  barLeft.count = nBarLeft;
  barRight.count = nBarRight;
  barLeft.instanceMatrix.needsUpdate = true;
  barRight.instanceMatrix.needsUpdate = true;
  if (barLeft.instanceColor) barLeft.instanceColor.needsUpdate = true;
  if (barRight.instanceColor) barRight.instanceColor.needsUpdate = true;
  barLeft.name = 'zandvoort_barriers_left';
  barRight.name = 'zandvoort_barriers_right';
  group.add(barLeft, barRight);

  // =====================================================================================
  // FLOODLIGHT POLES + GLOW SPRITES (30 sites ~142 m apart, clear of corridor & stands)
  // =====================================================================================
  const poleCount = 30;
  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.3, 1, 6), steelMat, poleCount);
  const glowMat = new THREE.MeshBasicMaterial({ map: makeFloodlightGlowTexture(), transparent: true, opacity: 0.3 });
  const glows = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.8, 2.8), glowMat, poleCount);
  let polesPlaced = 0;
  for (let i = 0; i < poleCount; i++) {
    const t = (i + 0.37) / poleCount;
    const f = frames1500[Math.floor(t * SAMPLES) % SAMPLES];
    const side: 1 | -1 = i % 2 === 0 ? -1 : 1;
    if (side === 1 && inPitZoneT(t)) continue;
    const lat = side * (hwAt(t) + APRON_WIDTH + 6.5);
    const cosB = Math.cos(bankAt(t));
    const sinB = Math.sin(bankAt(t));
    const px = f.pos.x + f.right.x * lat * cosB;
    const pz = f.pos.z + f.right.z * lat * cosB;
    if (!clearance.isPointClear(px, pz, 5.5)) continue;
    let blocked = false;
    for (const ps of placedStands) {
      if (Math.hypot(px - ps.x, pz - ps.z) < Math.max(ps.w, ps.d) * 0.5 + 8) {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;
    const ty = fastTerrainY(px, pz);
    const topY = f.pos.y + lat * sinB + 15.0;
    const h = Math.max(8, topY - ty + 2);
    dummy.position.set(px, topY - h * 0.5, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, h, 1);
    dummy.updateMatrix();
    poles.setMatrixAt(polesPlaced, dummy.matrix);
    dummy.position.set(px, topY, pz);
    dummy.rotation.set(0, Math.atan2(-f.right.x * side, -f.right.z * side), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    glows.setMatrixAt(polesPlaced, dummy.matrix);
    polesPlaced++;
  }
  poles.count = polesPlaced;
  glows.count = polesPlaced;
  poles.instanceMatrix.needsUpdate = true;
  glows.instanceMatrix.needsUpdate = true;
  poles.name = 'zandvoort_light_poles';
  glows.name = 'zandvoort_light_glows';
  group.add(poles, glows);

  // =====================================================================================
  // BRAKING DISTANCE BOARDS (150 / 100 / 50 m before 7 heavy braking zones)
  // =====================================================================================
  const brakingZones: readonly (readonly [number, 1 | -1, string])[] = [
    [369, -1, 't1'],
    [838, 1, 't3'],
    [2257, -1, 't8'],
    [2513, -1, 't9'],
    [3095, -1, 't11'],
    [3521, -1, 't12'],
    [3762, -1, 't14'],
  ];
  const boardMats: Record<number, THREE.MeshBasicMaterial> = {
    150: new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(150, '#f15a24'), side: THREE.DoubleSide }),
    100: new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(100, '#1d4ed8'), side: THREE.DoubleSide }),
    50: new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(50, '#c8102e'), side: THREE.DoubleSide }),
  };
  const boardGeo = new THREE.PlaneGeometry(1.5, 1.5);
  const boardPostGeo = new THREE.BoxGeometry(0.16, 2.6, 0.16);
  for (const [apexSF, side, tag] of brakingZones) {
    for (const distM of [150, 100, 50]) {
      const bt = tAt(apexSF - distM);
      const f = frames1500[Math.floor(bt * SAMPLES) % SAMPLES];
      const lat = side * (hwAt(bt) + APRON_WIDTH + 3.0);
      const bx = f.pos.x + f.right.x * lat;
      const bz = f.pos.z + f.right.z * lat;
      if (clearance.clearanceAt(bx, bz) < 4.5) continue;
      const by = f.pos.y + lat * Math.sin(bankAt(bt)) + 2.0;
      const board = new THREE.Mesh(boardGeo, boardMats[distM]);
      board.position.set(bx, by, bz);
      board.rotation.y = Math.atan2(-f.tan.x, -f.tan.z);
      board.name = `zandvoort_braking_board_${tag}_${distM}`;
      const post = new THREE.Mesh(boardPostGeo, steelMat);
      post.position.set(bx, by - 1.9, bz);
      post.rotation.y = board.rotation.y;
      post.name = `zandvoort_braking_post_${tag}_${distM}`;
      group.add(board, post);
    }
  }

  // =====================================================================================
  // LAKES (water discs at y = -0.95 over the baked basins), NORTH SEA, FOAM & BOULEVARD
  // =====================================================================================
  for (const lk of lakes) {
    const disc = new THREE.Mesh(buildWobbleDiscGeometry(lk.rx, lk.rz, 28, 0.08, 5), waterMat);
    disc.position.set(lk.x, LAKE_WATER_Y, lk.z);
    disc.rotation.y = lk.idx * 0.83;
    disc.name = `zandvoort_lake_${lk.idx}`;
    group.add(disc);
  }

  const sea = new THREE.Mesh(new THREE.PlaneGeometry(760, 2900), seaMat);
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(-1580, -1.35, 0);
  sea.name = 'zandvoort_north_sea';
  const foam = new THREE.Mesh(new THREE.PlaneGeometry(12, 2900), foamMat);
  foam.rotation.x = -Math.PI / 2;
  foam.position.set(-1206, -1.31, 0);
  foam.name = 'zandvoort_shore_foam';
  group.add(sea, foam);

  {
    const segs = 52;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const z = -1300 + (2600 * i) / segs;
      pos.push(-1040, fastTerrainY(-1040, z) + 0.14, z, -1028, fastTerrainY(-1028, z) + 0.14, z);
      if (i < segs) {
        const a = i * 2;
        idx.push(a, a + 3, a + 1, a, a + 2, a + 3);
      }
    }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    bg.setIndex(idx);
    bg.computeVertexNormals();
    const blvd = new THREE.Mesh(bg, boulevardMat);
    blvd.name = 'zandvoort_boulevard';
    group.add(blvd);
  }

  // =====================================================================================
  // GROUND PROP HELPERS
  // =====================================================================================
  const inPaddockZone = (x: number, z: number, pad = 0): boolean => {
    if (x < PAD_X0 - pad || x > PAD_X1 + pad || z < PAD_Z0 - pad || z > PAD_Z1 + pad) return false;
    if (pointInPoly(x, z, PADDOCK_POLY)) return true;
    return distToPoly(x, z, PADDOCK_POLY) < pad;
  };
  const nearLake = (x: number, z: number, factor = 1.3): boolean => {
    for (const lk of lakes) {
      const nx = (x - lk.x) / lk.rx;
      const nz = (z - lk.z) / lk.rz;
      if (nx * nx + nz * nz < factor * factor) return true;
    }
    return false;
  };
  /** Dense grid clearance check over an oriented ground rectangle (centre + full 5 m lattice). */
  const rectClear = (x: number, z: number, hw: number, hd: number, yaw: number, margin: number): boolean => {
    // Every corner of the rectangle is at most `hyp` from the centre; the corridor distance is unaffected by
    // the pit-box penalty once the centre is > 31 m beyond the pit reach, so one query settles far-away sites.
    const hyp = Math.hypot(hw, hd);
    if (clearance.clearanceAt(x, z) - hyp >= Math.max(margin, 32)) return true;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const nx = Math.max(2, Math.ceil((2 * hw) / 5));
    const nz = Math.max(2, Math.ceil((2 * hd) / 5));
    for (let ix = 0; ix <= nx; ix++) {
      for (let iz = 0; iz <= nz; iz++) {
        const lx = -hw + (2 * hw * ix) / nx;
        const lz = -hd + (2 * hd * iz) / nz;
        const wx = x + lx * c + lz * s;
        const wz = z - lx * s + lz * c;
        if (clearance.clearanceAt(wx, wz) < margin) return false;
      }
    }
    return true;
  };
  const rectMaxTerrain = (x: number, z: number, hw: number, hd: number, yaw: number): number => {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    let top = fastTerrainY(x, z);
    for (const [ix, iz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const wx = x + ix * hw * c + iz * hd * s;
      const wz = z - ix * hw * s + iz * hd * c;
      top = Math.max(top, fastTerrainY(wx, wz));
    }
    return top;
  };

  // =====================================================================================
  // CAR PARKS (23 OSM sites; 28..70 x 16..45 m; shrink [1, 0.7, 0.5] until 12 m clear)
  // =====================================================================================
  let parkCount = 0;
  for (let i = 0; i < PARKS.length; i++) {
    const [px, pz, phw, phd, pyaw] = PARKS[i];
    const bw = clampNum(phw, 14, 35);
    const bd = clampNum(phd, 8, 22.5);
    let done = false;
    for (const s of [1, 0.7, 0.5]) {
      const hw = bw * s;
      const hd = bd * s;
      if (!rectClear(px, pz, hw, hd, pyaw, 12)) continue;
      if (nearLake(px, pz, 1.12) || inPaddockZone(px, pz, 10) || inAnyRect(px, pz, 2)) continue;
      const padTop = rectMaxTerrain(px, pz, hw, hd, pyaw) + 0.3;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(hw * 2, 6.0, hd * 2), parkingMat);
      slab.position.set(px, padTop - 3.0, pz);
      slab.rotation.y = pyaw;
      slab.name = `zandvoort_parking_${i}`;
      group.add(slab);
      placedRects.push(makeRect(px, pz, hw, hd, pyaw));
      parkCount++;
      done = true;
      break;
    }
    if (!done) console.warn(`[zandvoort] parking ${i} skipped (clearance/lake/paddock)`);
  }

  // =====================================================================================
  // SPORTS PITCHES (8 OSM sites, flat green slabs, corners >= 12 m clear)
  // =====================================================================================
  let pitchCount = 0;
  for (let i = 0; i < PITCHES.length; i++) {
    const [qx, qz, qhw, qhd, qyaw] = PITCHES[i];
    const bw = clampNum(qhw, 12, 26);
    const bd = clampNum(qhd, 8, 18);
    let done = false;
    for (const s of [1, 0.7, 0.5]) {
      const hw = bw * s;
      const hd = bd * s;
      if (!rectClear(qx, qz, hw, hd, qyaw, 12)) continue;
      if (nearLake(qx, qz, 1.12) || inPaddockZone(qx, qz, 10) || inAnyRect(qx, qz, 2)) continue;
      const padTop = rectMaxTerrain(qx, qz, hw, hd, qyaw) + 0.2;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(hw * 2, 3.2, hd * 2), pitchMat);
      slab.position.set(qx, padTop - 1.6, qz);
      slab.rotation.y = qyaw;
      slab.name = `zandvoort_pitch_${i}`;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(hw * 1.5, 0.08, hd * 1.5), pitchStripeMat);
      stripe.position.set(qx, padTop + 0.035, qz);
      stripe.rotation.y = qyaw;
      stripe.name = `zandvoort_pitch_stripe_${i}`;
      group.add(slab, stripe);
      placedRects.push(makeRect(qx, qz, hw, hd, qyaw));
      pitchCount++;
      done = true;
      break;
    }
    if (!done) console.warn(`[zandvoort] pitch ${i} skipped (clearance/lake/paddock)`);
  }

  // =====================================================================================
  // SAND PATCHES (10 open dune clearings)
  // =====================================================================================
  let sandCount = 0;
  for (let i = 0; i < SANDS.length; i++) {
    const [sx0, sz0, srx, srz, syaw] = SANDS[i];
    let done = false;
    for (const s of [1, 0.75, 0.55]) {
      const rx = srx * s;
      const rz = srz * s;
      if (clearance.clearanceAt(sx0, sz0) - Math.max(rx, rz) * 1.05 < 6) continue;
      if (nearLake(sx0, sz0, 1.15) || inPaddockZone(sx0, sz0, 12) || inAnyRect(sx0, sz0, 2)) continue;
      const disc = new THREE.Mesh(buildWobbleDiscGeometry(rx, rz, 22, 0.1, 4), sandMat);
      disc.position.set(sx0, fastTerrainY(sx0, sz0) + 0.16, sz0);
      disc.rotation.y = syaw;
      disc.name = `zandvoort_sand_${i}`;
      group.add(disc);
      sandCount++;
      done = true;
      break;
    }
    if (!done) console.warn(`[zandvoort] sand patch ${i} skipped`);
  }

  // =====================================================================================
  // APARTMENT BLOCKS (13 OSM sites, 12..22 m) & HOTELS (3 OSM sites, 14..22 m)
  // =====================================================================================
  let aptCount = 0;
  for (let i = 0; i < APARTMENTS.length; i++) {
    const [ax, az, aw, ad, ayaw] = APARTMENTS[i];
    if (
      clearance.clearanceAt(ax, az) < 22 ||
      nearLake(ax, az, 1.25) ||
      inPaddockZone(ax, az, 15) ||
      inAnyRect(ax, az, 2) ||
      !rectClear(ax, az, aw * 0.5, ad * 0.5, ayaw, 14)
    ) {
      console.warn(`[zandvoort] apartment ${i} skipped`);
      continue;
    }
    const h = 12 + ((i * 7) % 11);
    const gy = fastTerrainY(ax, az);
    const grp = new THREE.Group();
    grp.name = `zandvoort_apartments_${i}`;
    grp.position.set(ax, gy, az);
    grp.rotation.y = ayaw;
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(aw, h, ad),
      i % 3 === 0 ? whiteMat : i % 3 === 1 ? concreteMat : roofDarkMat,
    );
    body.position.y = h * 0.5 - 1.2;
    const winBand = new THREE.Mesh(new THREE.BoxGeometry(aw + 0.25, h * 0.28, ad + 0.25), glassMat);
    winBand.position.y = h * 0.66;
    const balcony = new THREE.Mesh(new THREE.BoxGeometry(aw + 0.4, 1.0, ad + 0.4), i % 2 === 0 ? blueMat : orangeMat);
    balcony.position.y = h * 0.36;
    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(aw + 0.8, 0.5, ad + 0.8), roofDarkMat);
    roofCap.position.y = h - 0.95;
    grp.add(body, winBand, balcony, roofCap);
    group.add(grp);
    placedRects.push(makeRect(ax, az, aw * 0.5 + 2, ad * 0.5 + 2, ayaw));
    aptCount++;
  }

  const creamMat = new THREE.MeshLambertMaterial({ color: 0xf1e2c6 });
  let hotelCount = 0;
  for (let i = 0; i < HOTELS.length; i++) {
    const [hx, hz, hw0, hd0, hyaw] = HOTELS[i];
    if (
      clearance.clearanceAt(hx, hz) < 22 ||
      nearLake(hx, hz, 1.25) ||
      inPaddockZone(hx, hz, 15) ||
      inAnyRect(hx, hz, 2) ||
      !rectClear(hx, hz, hw0 * 0.5, hd0 * 0.5, hyaw, 14)
    ) {
      console.warn(`[zandvoort] hotel ${i} skipped`);
      continue;
    }
    const h = 14 + i * 4;
    const gy = fastTerrainY(hx, hz);
    const grp = new THREE.Group();
    grp.name = `zandvoort_hotel_${i}`;
    grp.position.set(hx, gy, hz);
    grp.rotation.y = hyaw;
    const body = new THREE.Mesh(new THREE.BoxGeometry(hw0, h, hd0), i === 1 ? whiteMat : creamMat);
    body.position.y = h * 0.5 - 1.4;
    grp.add(body);
    for (const fy of [0.42, 0.68, 0.9]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(hw0 + 0.3, h * 0.1, hd0 + 0.3), glassMat);
      band.position.y = h * fy - 1.4;
      grp.add(band);
    }
    const crown = new THREE.Mesh(new THREE.BoxGeometry(hw0 + 1.0, 1.1, hd0 + 1.0), i === 0 ? roofOrangeMat : roofDarkMat);
    crown.position.y = h - 1.4 + 0.55;
    const podiumBox = new THREE.Mesh(new THREE.BoxGeometry(hw0 + 2.0, 3.4, hd0 + 2.0), i === 2 ? concreteMat : darkConcreteMat);
    podiumBox.position.y = 0.3;
    grp.add(crown, podiumBox);
    group.add(grp);
    placedRects.push(makeRect(hx, hz, hw0 * 0.5 + 2.5, hd0 * 0.5 + 2.5, hyaw));
    hotelCount++;
  }

  // =====================================================================================
  // ZANDVOORT TOWN: 275 OSM houses + 19 caravans + 36 synthesized cottages (instanced)
  // =====================================================================================
  type HouseSpec = { x: number; z: number; sx: number; sz: number; yaw: number; h: number; body: number; roof: number };
  const bodyPalette = [0x9a5b43, 0xa86b4f, 0xb98a6b, 0xd9cdb8, 0x8c6a55, 0xc2b49a, 0xa2553f, 0xe2d8c3];
  const roofPalette = [0x8a3b2a, 0x5b4a42, 0x3f4a56, 0x6e3b2e, 0x7a4a36, 0x4a5560];
  const caravanBodyPalette = [0xe8e2d4, 0xd9d4c7, 0xf1ede3, 0xb9c2c9, 0xd7c7a8];
  const houseRng = mulberry32(0x5a17c0de);
  const houseList: HouseSpec[] = [];
  const houseRects: RectZone[] = [];
  const houseCircles: { x: number; z: number; r: number }[] = [];
  const houseBaseOk = (x: number, z: number): boolean =>
    clearance.clearanceAt(x, z) >= 20 && !nearLake(x, z, 1.3) && !inPaddockZone(x, z, 12) && !inAnyRect(x, z, 2);
  const overlapsHouse = (x: number, z: number, r: number): boolean => {
    for (let i = 0; i < houseCircles.length; i++) {
      const hc = houseCircles[i];
      const dx = x - hc.x;
      const dz = z - hc.z;
      if (dx * dx + dz * dz < (r + hc.r) * (r + hc.r)) return true;
    }
    return false;
  };

  let osmHouseCount = 0;
  for (let i = 0; i < HOUSES.length; i++) {
    const [x, z, sx, sz, yaw] = HOUSES[i];
    if (!houseBaseOk(x, z)) continue;
    const h = 4.2 + houseRng() * 2.6;
    const body = bodyPalette[Math.floor(houseRng() * bodyPalette.length)];
    const roof = roofPalette[Math.floor(houseRng() * roofPalette.length)];
    houseList.push({ x, z, sx, sz, yaw, h, body, roof });
    houseCircles.push({ x, z, r: 0.5 * Math.hypot(sx, sz) + 0.4 });
    houseRects.push(makeRect(x, z, sx * 0.5 + 1.5, sz * 0.5 + 1.5, yaw));
    osmHouseCount++;
  }
  let caravanCount = 0;
  for (let i = 0; i < CARAVANS.length; i++) {
    const [x, z, sx, sz, yaw] = CARAVANS[i];
    if (!houseBaseOk(x, z)) continue;
    const h = 2.6 + houseRng() * 0.5;
    houseList.push({ x, z, sx, sz, yaw, h, body: caravanBodyPalette[i % caravanBodyPalette.length], roof: 0x6b7280 });
    houseCircles.push({ x, z, r: 0.5 * Math.hypot(sx, sz) + 0.4 });
    houseRects.push(makeRect(x, z, sx * 0.5 + 1.5, sz * 0.5 + 1.5, yaw));
    caravanCount++;
  }
  let cottageCount = 0;
  for (let attempt = 0; attempt < 600 && cottageCount < 36; attempt++) {
    const x = -680 + houseRng() * 120;
    const z = -240 + houseRng() * 300;
    const sx = 5.5 + houseRng() * 2.5;
    const sz = 5.0 + houseRng() * 2.0;
    const yaw = houseRng() * Math.PI;
    const h = 4.2 + houseRng() * 2.4;
    const body = bodyPalette[Math.floor(houseRng() * bodyPalette.length)];
    const roof = roofPalette[Math.floor(houseRng() * roofPalette.length)];
    if (!houseBaseOk(x, z)) continue;
    if (overlapsHouse(x, z, 0.5 * Math.hypot(sx, sz) + 0.6)) continue;
    houseList.push({ x, z, sx, sz, yaw, h, body, roof });
    houseCircles.push({ x, z, r: 0.5 * Math.hypot(sx, sz) + 0.4 });
    houseRects.push(makeRect(x, z, sx * 0.5 + 1.5, sz * 0.5 + 1.5, yaw));
    cottageCount++;
  }
  for (const r of houseRects) placedRects.push(r);

  const bodyGeo = new THREE.BoxGeometry(1, 1, 1);
  const roofGeo = buildGabledRoofGeometry();
  const villageBodyMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const villageRoofMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const houseBodies = new THREE.InstancedMesh(bodyGeo, villageBodyMat, Math.max(1, houseList.length));
  const houseRoofs = new THREE.InstancedMesh(roofGeo, villageRoofMat, Math.max(1, houseList.length));
  for (let i = 0; i < houseList.length; i++) {
    const hs = houseList[i];
    const gy = fastTerrainY(hs.x, hs.z);
    dummy.rotation.set(0, hs.yaw, 0);
    dummy.scale.set(hs.sx, hs.h, hs.sz);
    dummy.position.set(hs.x, gy + hs.h * 0.5 - 0.4, hs.z);
    dummy.updateMatrix();
    houseBodies.setMatrixAt(i, dummy.matrix);
    houseBodies.setColorAt(i, tmpColor.setHex(hs.body));
    dummy.scale.set(hs.sx * 1.12, hs.h * 0.62, hs.sz * 1.1);
    dummy.position.set(hs.x, gy + hs.h - 0.4, hs.z);
    dummy.updateMatrix();
    houseRoofs.setMatrixAt(i, dummy.matrix);
    houseRoofs.setColorAt(i, tmpColor.setHex(hs.roof));
  }
  houseBodies.count = houseList.length;
  houseRoofs.count = houseList.length;
  houseBodies.instanceMatrix.needsUpdate = true;
  houseRoofs.instanceMatrix.needsUpdate = true;
  if (houseBodies.instanceColor) houseBodies.instanceColor.needsUpdate = true;
  if (houseRoofs.instanceColor) houseRoofs.instanceColor.needsUpdate = true;
  houseBodies.name = 'zandvoort_village_houses';
  houseRoofs.name = 'zandvoort_village_roofs';
  group.add(houseBodies, houseRoofs);

  // Coarse 12 m occupancy grid over every placed ground rectangle -> O(1) rejection for vegetation.
  const OCC_CELL = 12;
  const occupied = new Set<number>();
  const occKey = (cx: number, cz: number) => (cx + 1024) * 4096 + (cz + 1024);
  for (const r of placedRects) {
    const rad = Math.hypot(r.hw, r.hd) + 2;
    const x0 = Math.floor((r.x - rad) / OCC_CELL);
    const x1 = Math.floor((r.x + rad) / OCC_CELL);
    const z0 = Math.floor((r.z - rad) / OCC_CELL);
    const z1 = Math.floor((r.z + rad) / OCC_CELL);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) occupied.add(occKey(cx, cz));
  }
  const occupiedAt = (x: number, z: number): boolean =>
    occupied.has(occKey(Math.floor(x / OCC_CELL), Math.floor(z / OCC_CELL)));

  // =====================================================================================
  // VILLAGE TREES (trunks + icosahedron canopies, ~220) AND DUNE SHRUBS (~550)
  // =====================================================================================
  const treeRng = mulberry32(0x7ee5a1);
  const maxTrees = 220;
  const treeTrunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.2, 0.34, 1, 5),
    new THREE.MeshLambertMaterial({ color: 0x5a4632 }),
    maxTrees,
  );
  const treeCanopyMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const treeCanopies = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), treeCanopyMat, maxTrees);
  const cLeafA = new THREE.Color(0x3f6634);
  const cLeafB = new THREE.Color(0x567a3c);
  const cLeafC = new THREE.Color(0x6b8a45);
  let treeCount = 0;
  for (let attempt = 0; attempt < 9000 && treeCount < maxTrees; attempt++) {
    const x = -1040 + treeRng() * 630;
    const z = -650 + treeRng() * 1650;
    const sc = 0.85 + treeRng() * 0.7;
    if (x < -1035) continue;
    if (occupiedAt(x, z)) continue;
    if (nearLake(x, z, 1.3) || inPaddockZone(x, z, 6)) continue;
    if (clearance.clearanceAt(x, z) < 16) continue;
    const gy = fastTerrainY(x, z);
    const trunkH = 3.4 * sc;
    dummy.rotation.set(0, treeRng() * 6.283, 0);
    dummy.scale.set(sc, trunkH, sc);
    dummy.position.set(x, gy + trunkH * 0.5 - 0.2, z);
    dummy.updateMatrix();
    treeTrunks.setMatrixAt(treeCount, dummy.matrix);
    const cr = 2.5 * sc;
    dummy.scale.set(cr, cr * (0.95 + treeRng() * 0.35), cr);
    dummy.position.set(x, gy + trunkH + cr * 0.55, z);
    dummy.updateMatrix();
    treeCanopies.setMatrixAt(treeCount, dummy.matrix);
    const lr = treeRng();
    treeCanopies.setColorAt(treeCount, lr < 0.34 ? cLeafA : lr < 0.67 ? cLeafB : cLeafC);
    treeCount++;
  }
  treeTrunks.count = treeCount;
  treeCanopies.count = treeCount;
  treeTrunks.instanceMatrix.needsUpdate = true;
  treeCanopies.instanceMatrix.needsUpdate = true;
  if (treeCanopies.instanceColor) treeCanopies.instanceColor.needsUpdate = true;
  treeTrunks.name = 'zandvoort_village_trunks';
  treeCanopies.name = 'zandvoort_village_trees';
  group.add(treeTrunks, treeCanopies);

  const shrubRng = mulberry32(0x5b2b5);
  const maxShrubs = 550;
  const shrubMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const shrubs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), shrubMat, maxShrubs);
  const cShrubA = new THREE.Color(0x6e7d4c);
  const cShrubB = new THREE.Color(0x8a8a58);
  const cShrubC = new THREE.Color(0x9c9066);
  const cShrubD = new THREE.Color(0x55683f);
  let shrubCount = 0;
  // Sample the dune belt flanking the circuit directly (from the apron edge out to ~65 m) instead of
  // rejection-sampling the whole 2 km dune field: identical look, an order of magnitude fewer clearance queries.
  for (let attempt = 0; attempt < 2500 && shrubCount < maxShrubs; attempt++) {
    const k = Math.floor(shrubRng() * SAMPLES) % SAMPLES;
    const f = frames1500[k];
    const side = shrubRng() < 0.5 ? -1 : 1;
    const lat = side * (hw1500[k] + APRON_WIDTH + 4 + shrubRng() * 52);
    const along = (shrubRng() - 0.5) * 7.0;
    const x = f.pos.x + f.right.x * lat + f.tan.x * along;
    const z = f.pos.z + f.right.z * lat + f.tan.z * along;
    const sx = 1.5 + shrubRng() * 1.3;
    const sy = 0.8 + shrubRng() * 0.7;
    if (x < -1035 || x > 1370 || z < -1300 || z > 1300) continue;
    if (occupiedAt(x, z)) continue;
    if (nearLake(x, z, 1.25) || inPaddockZone(x, z, 6)) continue;
    if (clearance.clearanceAt(x, z) < 14) continue;
    const gy = fastTerrainY(x, z);
    dummy.rotation.set(0, shrubRng() * 6.283, 0);
    dummy.scale.set(sx, sy, sx);
    dummy.position.set(x, gy + sy * 0.45, z);
    dummy.updateMatrix();
    shrubs.setMatrixAt(shrubCount, dummy.matrix);
    const r = shrubRng();
    shrubs.setColorAt(shrubCount, r < 0.3 ? cShrubA : r < 0.55 ? cShrubB : r < 0.8 ? cShrubC : cShrubD);
    shrubCount++;
  }
  shrubs.count = shrubCount;
  shrubs.instanceMatrix.needsUpdate = true;
  if (shrubs.instanceColor) shrubs.instanceColor.needsUpdate = true;
  shrubs.name = 'zandvoort_dune_shrubs';
  group.add(shrubs);

  // =====================================================================================
  // MINIMAP (180 points) & 10 BROADCAST CAMERAS
  // =====================================================================================
  const minimapPoints: { x: number; z: number }[] = [];
  for (let i = 0; i < 180; i++) {
    const p = curve.getPointAt(i / 180);
    minimapPoints.push({ x: p.x, z: p.z });
  }
  const camDefs: readonly (readonly [number, 1 | -1, number, number])[] = [
    [-15, -1, 22, 46], // Hoofdtribune / main straight
    [369, -1, 24, 45], // T1 Tarzanbocht
    [870, 1, 22, 44], // T3 Hugenholtzbocht (banked)
    [1100, -1, 20, 45], // T4/T5 Hunserug
    [1770, -1, 20, 45], // T7 Scheivlak
    [2250, -1, 21, 45], // T8/T9 Masters
    [2513, 1, 20, 45], // T10 CM.com
    [3095, -1, 21, 45], // T11/T12 Hans Ernst
    [3580, -1, 22, 46], // T13/T14 Arie Luyendyk
    [4100, -1, 22, 45], // pit entry / T1 approach
  ];
  const broadcastCams: BroadcastCam[] = camDefs.map(([afterSF, side, h, fov]) => {
    const t = tAt(afterSF);
    const f = sampleTrackFrame(curve, t);
    const lat = side * (hwAt(t) + APRON_WIDTH + 36);
    return {
      t,
      pos: new THREE.Vector3(f.pos.x + f.right.x * lat, f.pos.y + h, f.pos.z + f.right.z * lat),
      fov,
    };
  });

  console.log(
    `[zandvoort] build summary: stands=${placedStands.length}/9 parks=${parkCount}/23 pitches=${pitchCount}/8 sand=${sandCount}/10 houses=${osmHouseCount} caravans=${caravanCount} cottages=${cottageCount} apartments=${aptCount} hotels=${hotelCount} trees=${treeCount} shrubs=${shrubCount} lakes=${lakes.length}/14 poles=${polesPlaced} trucks=${nTrucks} barriers=${nBarLeft}+${nBarRight}`,
  );

  // Safety validation: catch any invalid indexed BufferGeometry at build time.
  validateIndexedGeometries(group);

  return {
    group,
    curve,
    length,
    halfWidth: ZANDVOORT_HALF_WIDTH,
    kerbWidth: KERB_WIDTH,
    getHalfWidthAt: (t: number) => profile.getHalfWidthAt(t),
    getBankAngleAt: (t: number) => profile.getBankAngleAt(t),
    minimapPoints,
    pitLaneInfo: {
      entryT: PIT_LANE_START_T,
      wallStartT: PIT_WALL_START_T,
      wallEndT: PIT_WALL_END_T,
      exitT: PIT_LANE_END_T,
      fastLaneOffset: ZANDVOORT_PIT_FAST_LAT,
      boxLaneOffset: ZANDVOORT_PIT_BOX_LAT,
      scParkT: tAt(PIT_BOX_LAST + 23),
      speedLimitStartT: 0.01938,
      speedLimitEndT: 0.12503,
      garageBayOffset: GARAGE_FACADE_LAT + 0.8,
      garageBaySpanM: GARAGE_BAY_SPAN_M,
      laneStartT: PIT_LANE_START_T,
      laneEndT: PIT_LANE_END_T,
      pitInnerLat: 7.25,
      pitOuterLat: 21.45,
      pitEdgeLeftAt: pitPathLeftAt,
      pitEdgeRightAt: pitPathRightAt,
      teamBoxes,
      teamColors: { ...DEFAULT_TEAM_COLORS },
    },
    broadcastCams,
    circuitLabel: 'DUTCH GP',
    setStartLights(n: number) {
      for (let i = 0; i < 5; i++) lightMats[i].color.setHex(i < n ? 0xff1e1e : 0x1e293b);
    },
    setTrackWetness(wetness: number) {
      const w = Math.max(0, Math.min(1, wetness));
      asphaltMat.roughness = 0.72 - w * 0.52;
      asphaltMat.metalness = 0.1 + w * 0.34;
      asphaltMat.color.setHex(0xffffff).multiplyScalar(1 - w * 0.28);
    },
    getTargetSpeedKmh: (t) => profile.getTargetSpeedKmh(t),
    getCurvatureAt: (t) => profile.getCurvatureAt(t),
    getIdealLaneAt: (t) => profile.getIdealLaneAt(t),
    isStraightAt: (t) => profile.isStraightAt(t),
  };
}
