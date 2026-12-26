import * as THREE from 'three';
import {
  HUNGARORING_HALF_WIDTH,
  HUNGARORING_KERB_WIDTH,
  buildHungaroringTrackProfile,
} from '../sim/hungaroringGeometry';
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
  makeGroundTexture,
  makeKerbTexture,
  makeRunoffTexture,
  sampleTrackFrame,
  validateIndexedGeometries,
  makePitFloorProfile,
  drapeAlongPitRoad,
} from './trackShared';

/**
 * Hungaroring (Hungarian GP, Round 13, DAY, 70 laps) — 1:1 3D circuit (2025/2026 renovated spec).
 * 1:1 centreline from OpenStreetMap relation 284557 ("Hungaroring", ways 1333262244 + 231328650,
 * 428 nodes, 4,381.00 m 3D arc length, 14 official turns: 8R / 6L, clockwise, real EU-DEM 25m
 * Mogyorod natural valley elevation +4.00..+42.85 m, variable asphalt width 10.6-15.0 m).
 *
 * Verified against Esri World Imagery z17/z19 satellite overlays:
 *  - RIGHT-hand (+1) F1 Pit Lane (`hungaroringPitLaneEdges`, entry afterSF 3840 m between T13-T14,
 *    exit afterSF 406 m before T1, fast lane +15.0 m, box lane +20.5 m, OSM way 231417580).
 *  - Brand-new 2025/2026 312 m Pit & Paddock Building (OSM way 123905481, front facade at +25.4 m,
 *    11 team garages + Race Control + Paddock Club glass terraces + Podium balcony).
 *  - Brand-new 2025/2026 270 m Super Gold Main Grandstand (OSM way 230979479) with white cantilevered
 *    solar-panel roof + rear F1-wing steel trusses, plus all 17 other real OSM grandstands
 *    (Pit Exit 1/2, T1, Chicane 1/2/3, T11/12, Silver 5, Apex 1/2, Grand Prix 1/2, Club, Podium, Grid 1/2/3).
 *  - Iconic landmarks: Main Straight Pedestrian Footbridge (OSM 493519980), T1-T2 Service Overpass
 *    Bridge (OSM 54843543), T14 Pit-Entry Sponsor Bridge, Groupama Tanpalya Driving Center inside
 *    T5-T7 (skidpan + training pad + building OSM 231414067), Hungaroring Kart Center, Infield
 *    Pond (OSM 231420609), Kerek-to Lake (OSM 493192236), Hungaroring HQ, and the lush Mogyorod
 *    valley amphitheatre terrain & oak/broadleaf forest.
 *  - Strict zero-intrusion clearance checks (`createTrackClearanceHelper`) on every structure, tree,
 *    pole, and terrain vertex so the entire 4,381 m track & pit corridor is 100% clear.
 */

// =====================================================================================
// Exported pit-lane contract (verified OSM way 231417580 + Esri z19 satellite)
// =====================================================================================
// OSM entry/exit are 3730 / 466 m; both ends are pulled in (110 m / 60 m) to keep a stop within the 34 s pit-road limit.
export const HUNGARORING_PIT_ENTRY_AFTERSF = 3840;
export const HUNGARORING_PIT_EXIT_AFTERSF = 406;
export const HUNGARORING_PIT_FAST_LAT = 15.0;
export const HUNGARORING_PIT_BOX_LAT = 20.5;

/**
 * Pit-lane left/right lateral edges (m, + = right of travel) keyed on unwrapped afterSF
 * (`u = afterSF + lap` for the exit half `[0..1500)`).
 */
const PIT_EDGE_KNOTS: readonly (readonly [number, number, number])[] = [
  [3840, 0, 0],
  [3862, 2.2, 6.2],
  [3902, 6.2, 11.4],
  [3935, 8.6, 14.4],
  [3970, 11.0, 17.2],
  [4020, 15.8, 22.0],
  [4080, 18.4, 24.8],
  [4142, 18.4, 25.0],
  [4215, 11.4, 22.4],
  [4238, 10.45, 25.0],
  [4551, 10.45, 25.0],
  [4575, 11.4, 18.4],
  [4608, 8.8, 14.4],
  [4650, 4.2, 9.4],
  [4725, 2.0, 6.2],
  [4787, 0, 0],
];

let LAP_LENGTH_CACHE = 0;
function lapLength(): number {
  if (LAP_LENGTH_CACHE === 0) LAP_LENGTH_CACHE = buildHungaroringTrackProfile().length;
  return LAP_LENGTH_CACHE;
}

/**
 * Authoritative pit-lane corridor edges at `afterSF` metres (wrapped 0..lap or unwrapped
 * `u = afterSF + lap` for the exit half). Returns `{ left: 0, right: 0 }` outside `[3840 .. 4787]`.
 */
export function hungaroringPitLaneEdges(afterSF: number): { left: number; right: number } {
  const u = afterSF < 1500 ? afterSF + lapLength() : afterSF;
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

/**
 * Zero-allocation scalar variant of {@link hungaroringPitLaneEdges}: left edge when
 * `wantRight = false`, right edge when `wantRight = true` (signed lateral m at afterSF m).
 */
export function hungaroringPitLaneEdgeAt(afterSF: number, wantRight: boolean): number {
  const u = afterSF < 1500 ? afterSF + lapLength() : afterSF;
  const knots = PIT_EDGE_KNOTS;
  const first = knots[0];
  const last = knots[knots.length - 1];
  if (!(u >= first[0]) || u > last[0]) return 0;
  for (let i = 0; i < knots.length - 1; i++) {
    const a = knots[i];
    const b = knots[i + 1];
    if (u <= b[0]) {
      const f = b[0] === a[0] ? 0 : (u - a[0]) / (b[0] - a[0]);
      const from = wantRight ? a[2] : a[1];
      const to = wantRight ? b[2] : b[1];
      return from + (to - from) * f;
    }
  }
  return 0;
}

// =====================================================================================
// Local constants & helpers
// =====================================================================================
const LINE_WIDTH = 0.26;
const KERB_WIDTH = HUNGARORING_KERB_WIDTH;
const APRON_WIDTH = 4.6;
const SKIRT_WIDTH = 28;
const GROUND_Y = -2.0; // Strictly below lowest track elevation (+4.00 m in T4-T5 valley)
const SAMPLES = 1200; // ~3.65 m per ribbon segment (denser than Spa's 3.89 m) for silky tight chicanes/hairpins
const SF_T = 0.06;

const PIT_Y = 0.08;
const PIT_WALL_LAT = 10.0;
const PIT_WALL_HALF = 0.42;
const PIT_WALL_TOP = 1.12;
const PIT_WALL_CAP_Y = 1.16;

// Pit building (OSM way 123905481): afterSF -142..+170 m, length 312 m, front at +26.2 m (Esri z19: 25.5-26.5 m)
const PIT_BLDG_LEN = 312;
const PIT_BLDG_DEPTH = 17.5;
const PIT_BLDG_FRONT_LAT = 26.2;
const PIT_BLDG_CENTER_AFTERSF = 14;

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

/** Extruded solid 3D wall along a curve range (grounded cleanly below track). */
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

// =====================================================================================
// Baked OSM Grandstands (17 secondary grandstands; Super Gold main stand built custom)
// [name, x, z, width, depth, height, yaw, nx, nz, roofed]
// =====================================================================================
const OSM_GRANDSTANDS: readonly (readonly [string, number, number, number, number, number, number, number, number, boolean])[] = [
  ['Pit Exit 2', -362.0, 282.8, 74, 12, 11, 2.4834, 0.612, -0.791, false],
  ['Pit Exit 1', -430.0, 230.4, 71, 11, 11, 2.4523, 0.636, -0.772, false],
  ['T1 Grandstand', -509.2, 158.5, 98, 19, 15, 2.4456, 0.641, -0.768, true],
  ['Chicane 2', 238.2, -550.8, 83, 16, 13, -0.8302, -0.738, 0.675, false],
  ['Chicane 3', 335.9, -488.8, 99, 12, 12, -0.8382, -0.743, 0.669, false],
  ['Chicane 1', 324.5, -458.2, 155, 14, 14, -0.8190, -0.730, 0.683, false],
  ['T11 Alesi Stand', 541.9, 97.3, 53, 18, 13, -0.9856, -0.834, 0.552, false],
  ['Silver 5', 427.8, 386.5, 52, 10, 11, -2.3010, -0.745, -0.667, false],
  ['Apex 2', 197.4, 630.3, 50, 20, 14, -2.5339, -0.571, -0.821, false],
  ['Apex 1', 141.4, 646.5, 44, 18, 14, 3.0270, 0.114, -0.993, false],
  ['Grand Prix 2', 101.3, 671.1, 44, 12, 12, 2.7608, 0.372, -0.928, false],
  ['Grand Prix 1', 92.2, 628.7, 48, 20, 14, 2.5814, 0.531, -0.847, true],
  ['Club', 65.8, 653.8, 31, 11, 11, 2.5651, 0.545, -0.838, false],
  ['Podium', 32.6, 631.5, 49, 11, 11, 2.5481, 0.559, -0.829, false],
  ['Grid 3', 49.6, 601.8, 45, 20, 14, 2.4976, 0.600, -0.800, true],
  ['Grid 2', 3.6, 566.6, 46, 20, 14, 2.4922, 0.605, -0.796, true],
  ['Grid 1', -30.7, 540.1, 32, 20, 14, 2.4772, 0.617, -0.787, true],
];

export function createHungaroringTrack(): BahrainTrack {
  const profile = buildHungaroringTrackProfile();
  const {
    curve,
    length,
    getTargetSpeedKmh,
    getCurvatureAt,
    getIdealLaneAt,
    getHalfWidthAt,
    isStraightAt,
  } = profile;
  if (LAP_LENGTH_CACHE === 0) LAP_LENGTH_CACHE = length;

  const group = new THREE.Group();
  const hwAt = (t: number) => getHalfWidthAt(t);
  const wrap01 = (x: number) => ((x % 1) + 1) % 1;
  const tAtAfterSF = (m: number) => wrap01(SF_T + m / length);
  const afterSFAt = (t: number) => wrap01(t - SF_T) * length;

  // Precompute 1,500 high-resolution track frames (~2.92 m spacing)
  const frames: TrackFrame[] = [];
  for (let i = 0; i < SAMPLES; i++) {
    frames.push(sampleTrackFrame(curve, i / SAMPLES));
  }

  // Pit zone helpers (wraps across afterSF = 0)
  const entryT = tAtAfterSF(HUNGARORING_PIT_ENTRY_AFTERSF);
  const exitT = tAtAfterSF(HUNGARORING_PIT_EXIT_AFTERSF);
  const wallStartT = tAtAfterSF(length - 142);
  const wallEndT = tAtAfterSF(170);
  const inPitLaneZone = (t: number): boolean => {
    const e = hungaroringPitLaneEdges(afterSFAt(t));
    return e.right - e.left > 0.05;
  };
  /** Outer edge of the paved surface on the right: at the pit exit it never drops inside the track edge. */
  const pavedRightAt = (t: number): number => {
    const e = hungaroringPitLaneEdges(afterSFAt(t));
    return e.right - e.left > 0.05 ? Math.max(e.right, hwAt(t) + 1.0) : hwAt(t) + KERB_WIDTH + APRON_WIDTH;
  };
  const inPitWallZone = (t: number): boolean => {
    const tt = wrap01(t);
    return wallStartT > wallEndT ? tt >= wallStartT || tt <= wallEndT : tt >= wallStartT && tt <= wallEndT;
  };

  // Dense clearance evaluator (main track + pit lane corridor) for zero-intrusion placement
  const clearance = createTrackClearanceHelper(
    curve,
    hwAt,
    KERB_WIDTH,
    { entryT, exitT, fastLat: HUNGARORING_PIT_FAST_LAT, boxLat: HUNGARORING_PIT_BOX_LAT },
    720,
  );

  // ---- Mogyorod Valley Bowl Heightfield Evaluator (guaranteed strictly below track within 90 m!)
  const refPts = Array.from({ length: 120 }, (_, i) => {
    const p = frames[Math.floor((i * SAMPLES) / 120)].pos;
    return { x: p.x, y: p.y, z: p.z };
  });
  const terrainYAt = (x: number, z: number): number => {
    let minNearY = Infinity;
    let minD2 = Infinity;
    let wSum = 0;
    let ySum = 0;
    for (let i = 0; i < refPts.length; i++) {
      const p = refPts[i];
      const dx = x - p.x;
      const dz = z - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD2) minD2 = d2;
      if (d2 < 90 * 90 && p.y < minNearY) minNearY = p.y;
      if (d2 < 650 * 650) {
        const w = 1 / (d2 + 900);
        wSum += w;
        ySum += p.y * w;
      }
    }
    const dist = Math.sqrt(minD2);
    // Natural amphitheatre hills rising outside the Mogyorod bowl
    const baseHill =
      26 +
      14 * Math.sin(x * 0.0028 + 0.5) * Math.cos(z * 0.0024 - 0.4) +
      9 * Math.cos((x + z) * 0.0022) +
      Math.max(0, (z + 200) * 0.018);
    const trackBlend = wSum > 0 ? ySum / wSum : baseHill;
    const farMix = THREE.MathUtils.clamp((dist - 105) / 420, 0, 1);
    let y = trackBlend * (1 - farMix) + baseHill * farMix;
    if (dist > 105) {
      const lift = THREE.MathUtils.clamp((dist - 105) / 260, 0, 1);
      y += lift * (16 + 10 * Math.sin(x * 0.0041) * Math.cos(z * 0.0038));
    }
    // Hard mathematical guarantee: every terrain vertex within 90 m of ANY track leg stays strictly below!
    if (minNearY < Infinity) {
      const cap = minNearY - 2.0;
      if (y > cap) y = cap;
    }
    return Math.max(GROUND_Y, y);
  };

  // ---- Shared Materials (Hungarian summer palette + tricolour red/white/green accents)
  const asphaltTex = makeAsphaltTexture('#2c313a', 0.09);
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
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const kerbMat = new THREE.MeshLambertMaterial({ map: makeKerbTexture('#ce2939', '#f8fafc') });
  // Signature Hungaroring Hungarian red-white-green runoff stripes + summer meadow grass + warm gravel
  const runoffMat = new THREE.MeshLambertMaterial({
    map: makeRunoffTexture('#ce2939', '#477050', '#f8fafc', '#5e833d', '#ccb382'),
  });
  const groundTex = makeGroundTexture('#4e7535', 'rgba(138,176,82,0.06)', 'rgba(26,56,22,0.06)');
  groundTex.repeat.set(44, 44);
  const terrainMat = new THREE.MeshLambertMaterial({ map: groundTex, vertexColors: true });
  const skirtMat = new THREE.MeshLambertMaterial({ color: 0x4f7436 });
  const concreteMat = new THREE.MeshLambertMaterial({ color: 0xdbe0e6 });
  const paddockMat = new THREE.MeshLambertMaterial({ color: 0x9aa2ab });
  const darkConcreteMat = new THREE.MeshLambertMaterial({ color: 0x566270 });
  const roofWhiteMat = new THREE.MeshLambertMaterial({ color: 0xf4f6f9 });
  const solarMat = new THREE.MeshLambertMaterial({ color: 0x1e304a });
  const steelMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
  const glassMat = new THREE.MeshLambertMaterial({ color: 0x42b6e6, transparent: true, opacity: 0.56 });
  const hunRedMat = new THREE.MeshLambertMaterial({ color: 0xce2939 });
  const hunGreenMat = new THREE.MeshLambertMaterial({ color: 0x477050 });
  const hunWhiteMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
  const garageDarkMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
  const crowdMat = new THREE.MeshLambertMaterial({
    map: makeCrowdTexture(['#ce2939', '#f8fafc', '#477050', '#ff8000', '#facc15', '#2563eb', '#1e293b']),
    side: THREE.DoubleSide,
  });

  const dummy = new THREE.Object3D();

  // ---- 1. CONTINUOUS MOGYOROD VALLEY TERRAIN MESH (3000 x 3000 m, 68 x 68 grid -> 4,761 verts)
  const TERRAIN_W = 3000;
  const TERRAIN_D = 3000;
  const TERRAIN_NX = 68;
  const TERRAIN_NZ = 68;
  const terrainGeo = new THREE.PlaneGeometry(TERRAIN_W, TERRAIN_D, TERRAIN_NX, TERRAIN_NZ);
  terrainGeo.rotateX(-Math.PI / 2);
  const tPos = terrainGeo.attributes.position;
  const tCols = new Float32Array(tPos.count * 3);
  const terrainGrid = new Float32Array(tPos.count);
  const tmpColor = new THREE.Color();
  for (let i = 0; i < tPos.count; i++) {
    const vx = tPos.getX(i);
    const vz = tPos.getZ(i);
    const vy = terrainYAt(vx, vz);
    tPos.setY(i, vy);
    terrainGrid[i] = vy;
    // Warm Hungarian summer grassland -> deeper green on forested hills
    const altFrac = THREE.MathUtils.clamp((vy - 4) / 48, 0, 1);
    tmpColor.setRGB(0.92 - altFrac * 0.14, 0.96 - altFrac * 0.10, 0.78 - altFrac * 0.10);
    tCols[i * 3] = tmpColor.r;
    tCols[i * 3 + 1] = tmpColor.g;
    tCols[i * 3 + 2] = tmpColor.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(tCols, 3));
  terrainGeo.computeVertexNormals();
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.name = 'hungaroring_valley_terrain';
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

  // ---- 2. TRACK RIBBONS (ASPHALT, LINES, KERBS, RUNOFF APRON, EMBANKMENT SKIRTS)
  const asphaltMesh = new THREE.Mesh(
    buildRibbonGeometry(curve, {
      samples: SAMPLES,
      lengthM: length,
      uvLenM: 22,
      latLeft: (t) => -hwAt(t),
      latRight: (t) => hwAt(t),
      yLeft: () => 0.05,
      yRight: () => 0.05,
      frames,
    }),
    asphaltMat,
  );
  asphaltMesh.name = 'hungaroring_asphalt';
  group.add(asphaltMesh);

  const edgeLeft = new THREE.Mesh(
    buildRibbonGeometry(curve, {
      samples: SAMPLES,
      lengthM: length,
      uvLenM: 10,
      latLeft: (t) => -hwAt(t),
      latRight: (t) => -hwAt(t) + LINE_WIDTH,
      yLeft: () => 0.068,
      yRight: () => 0.068,
      frames,
    }),
    lineMat,
  );
  edgeLeft.name = 'hungaroring_edge_left';
  group.add(edgeLeft);

  const edgeRight = new THREE.Mesh(
    buildRibbonGeometry(curve, {
      samples: SAMPLES,
      lengthM: length,
      uvLenM: 10,
      latLeft: (t) => hwAt(t) - LINE_WIDTH,
      latRight: (t) => hwAt(t),
      yLeft: () => 0.068,
      yRight: () => 0.068,
      frames,
    }),
    lineMat,
  );
  edgeRight.name = 'hungaroring_edge_right';
  group.add(edgeRight);

  const kerbLeft = new THREE.Mesh(
    buildRibbonGeometry(curve, {
      samples: SAMPLES,
      lengthM: length,
      uvLenM: 4.5,
      latLeft: (t) => -hwAt(t) - KERB_WIDTH,
      latRight: (t) => -hwAt(t),
      yLeft: () => 0.04,
      yRight: () => 0.055,
      frames,
    }),
    kerbMat,
  );
  kerbLeft.name = 'hungaroring_kerb_left';
  group.add(kerbLeft);

  const kerbRight = new THREE.Mesh(
    buildRibbonGeometry(curve, {
      samples: SAMPLES,
      lengthM: length,
      uvLenM: 4.5,
      latLeft: (t) => hwAt(t),
      latRight: (t) => hwAt(t) + KERB_WIDTH,
      yLeft: () => 0.055,
      yRight: () => 0.04,
      skip: inPitLaneZone,
      frames,
    }),
    kerbMat,
  );
  kerbRight.name = 'hungaroring_kerb_right';
  group.add(kerbRight);

  const apronLeft = new THREE.Mesh(
    buildRibbonGeometry(curve, {
      samples: SAMPLES,
      lengthM: length,
      uvLenM: 14,
      latLeft: (t) => -hwAt(t) - KERB_WIDTH - APRON_WIDTH,
      latRight: (t) => -hwAt(t) - KERB_WIDTH,
      yLeft: () => -0.02,
      yRight: () => 0.03,
      frames,
    }),
    runoffMat,
  );
  apronLeft.name = 'hungaroring_apron_left';
  group.add(apronLeft);

  const apronRight = new THREE.Mesh(
    buildRibbonGeometry(curve, {
      samples: SAMPLES,
      lengthM: length,
      uvLenM: 14,
      latLeft: (t) => hwAt(t) + KERB_WIDTH,
      latRight: (t) => hwAt(t) + KERB_WIDTH + APRON_WIDTH,
      yLeft: () => 0.03,
      yRight: () => -0.02,
      skip: inPitLaneZone,
      frames,
    }),
    runoffMat,
  );
  apronRight.name = 'hungaroring_apron_right';
  group.add(apronRight);

  // Continuous embankment skirts dropping smoothly to valley terrain
  const skirtLeft = new THREE.Mesh(
    buildRibbonGeometry(curve, {
      samples: SAMPLES,
      lengthM: length,
      uvLenM: 32,
      latLeft: (t) => -hwAt(t) - KERB_WIDTH - APRON_WIDTH - SKIRT_WIDTH,
      latRight: (t) => -hwAt(t) - KERB_WIDTH - APRON_WIDTH,
      yLeft: (t) => {
        const f = frames[Math.floor(wrap01(t) * SAMPLES) % SAMPLES];
        const lat = -hwAt(t) - KERB_WIDTH - APRON_WIDTH - SKIRT_WIDTH;
        return fastTerrainY(f.pos.x + f.right.x * lat, f.pos.z + f.right.z * lat) - f.pos.y - 2.0;
      },
      yRight: () => -0.04,
      frames,
    }),
    skirtMat,
  );
  skirtLeft.name = 'hungaroring_skirt_left';
  group.add(skirtLeft);

  const skirtRight = new THREE.Mesh(
    buildRibbonGeometry(curve, {
      samples: SAMPLES,
      lengthM: length,
      uvLenM: 32,
      latLeft: pavedRightAt,
      latRight: (t) => pavedRightAt(t) + SKIRT_WIDTH,
      yLeft: () => -0.04,
      yRight: (t) => {
        const f = frames[Math.floor(wrap01(t) * SAMPLES) % SAMPLES];
        const lat = pavedRightAt(t) + SKIRT_WIDTH;
        return fastTerrainY(f.pos.x + f.right.x * lat, f.pos.z + f.right.z * lat) - f.pos.y - 2.0;
      },
      frames,
    }),
    skirtMat,
  );
  skirtRight.name = 'hungaroring_skirt_right';
  group.add(skirtRight);

  // ---- 3. PIT LANE RIBBON, PIT WALL & SHOULDER (RIGHT / +1 SIDE, OSM WAY 231417580)
  const pitRibbonMesh = new THREE.Mesh(
    buildRibbonGeometry(curve, {
      samples: SAMPLES,
      lengthM: length,
      uvLenM: 18,
      latLeft: (t) => {
        const e = hungaroringPitLaneEdges(afterSFAt(t));
        return e.right - e.left > 0.05 ? Math.min(e.left, hwAt(t)) : hwAt(t);
      },
      latRight: (t) => {
        const e = hungaroringPitLaneEdges(afterSFAt(t));
        return e.right - e.left > 0.05 ? pavedRightAt(t) : hwAt(t);
      },
      yLeft: () => PIT_Y - 0.02,
      yRight: () => PIT_Y,
      skip: (t) => !inPitLaneZone(t),
      frames,
    }),
    pitAsphaltMat,
  );
  pitRibbonMesh.name = 'hungaroring_pit_lane';
  group.add(pitRibbonMesh);

  // Solid pit wall + Hungarian red/white/green cap along pit building span
  const pitWallMesh = new THREE.Mesh(
    buildSolidWallGeometry(frames, PIT_WALL_LAT, PIT_WALL_HALF, PIT_WALL_TOP, 2.0, inPitWallZone),
    concreteMat,
  );
  pitWallMesh.name = 'hungaroring_pit_wall';
  group.add(pitWallMesh);

  const pitWallCap = new THREE.Mesh(
    buildRibbonGeometry(curve, {
      samples: SAMPLES,
      lengthM: length,
      uvLenM: 10,
      latLeft: () => PIT_WALL_LAT - PIT_WALL_HALF - 0.04,
      latRight: () => PIT_WALL_LAT + PIT_WALL_HALF + 0.04,
      yLeft: () => PIT_WALL_CAP_Y,
      yRight: () => PIT_WALL_CAP_Y,
      skip: (t) => !inPitWallZone(t),
      frames,
    }),
    hunRedMat,
  );
  pitWallCap.name = 'hungaroring_pit_wall_cap';
  group.add(pitWallCap);

  // Pit white speed-limit / working-lane divider stripe (+17.8 m between fast lane +15 and box lane +20.5)
  const pitDivider = new THREE.Mesh(
    buildRibbonGeometry(curve, {
      samples: SAMPLES,
      lengthM: length,
      uvLenM: 10,
      latLeft: () => 17.65,
      latRight: () => 17.95,
      yLeft: () => PIT_Y + 0.02,
      yRight: () => PIT_Y + 0.02,
      skip: (t) => !inPitWallZone(t),
      frames,
    }),
    lineMat,
  );
  pitDivider.name = 'hungaroring_pit_divider';
  group.add(pitDivider);

  // ---- 4. START / FINISH LINE, 22 GRID BOXES & START GANTRY (SF_T = 0.06)
  const sfFrame = sampleTrackFrame(curve, SF_T);
  const sfYaw = Math.atan2(sfFrame.tan.x, sfFrame.tan.z);
  const sfW = hwAt(SF_T) * 2;

  const sfLineGeo = new THREE.PlaneGeometry(sfW - 0.4, 2.4);
  sfLineGeo.rotateX(-Math.PI / 2);
  const sfLine = new THREE.Mesh(
    sfLineGeo,
    new THREE.MeshBasicMaterial({ map: makeCheckeredLineTexture() }),
  );
  sfLine.rotation.y = sfYaw;
  sfLine.position.set(sfFrame.pos.x, sfFrame.pos.y + 0.085, sfFrame.pos.z);
  sfLine.name = 'hungaroring_sf_line';
  group.add(sfLine);

  // 22 Starting Grid Boxes behind S/F (pole on LEFT = -lat, outside of T1!)
  const gridBarGeo = new THREE.PlaneGeometry(2.6, 0.25);
  gridBarGeo.rotateX(-Math.PI / 2);
  const gridInst = new THREE.InstancedMesh(gridBarGeo, lineMat, 22);
  gridInst.name = 'hungaroring_grid_boxes';
  for (let i = 0; i < 22; i++) {
    const gt = wrap01(SF_T - (16 + i * 8) / length);
    const gf = sampleTrackFrame(curve, gt);
    const lat = i % 2 === 0 ? -3.1 : 3.1;
    dummy.position.set(gf.pos.x + gf.right.x * lat, gf.pos.y + 0.08, gf.pos.z + gf.right.z * lat);
    dummy.rotation.set(0, Math.atan2(gf.tan.x, gf.tan.z), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    gridInst.setMatrixAt(i, dummy.matrix);
  }
  gridInst.instanceMatrix.needsUpdate = true;
  group.add(gridInst);

  // Start Gantry strictly spanning outside asphalt (-9.6 m) and inside pit wall (+9.45 m), beam at +7.6 m
  const gantry = new THREE.Group();
  gantry.name = 'hungaroring_start_gantry';
  const gantryLatL = -9.6;
  const gantryLatR = 9.45;
  const gantrySpan = gantryLatR - gantryLatL;
  const gantryMid = (gantryLatL + gantryLatR) * 0.5;
  gantry.position.set(
    sfFrame.pos.x + sfFrame.right.x * gantryMid,
    sfFrame.pos.y,
    sfFrame.pos.z + sfFrame.right.z * gantryMid,
  );
  gantry.rotation.y = Math.atan2(sfFrame.tan.x, sfFrame.tan.z);

  const gantryPillarGeo = new THREE.BoxGeometry(0.9, 8.6, 0.9);
  for (const sx of [-gantrySpan * 0.5, gantrySpan * 0.5]) {
    const leg = new THREE.Mesh(gantryPillarGeo, steelMat);
    leg.position.set(sx, 4.3, 0);
    gantry.add(leg);
  }
  const gantryBeam = new THREE.Mesh(new THREE.BoxGeometry(gantrySpan + 1.2, 1.5, 1.4), darkConcreteMat);
  gantryBeam.position.set(0, 7.6, 0);
  gantry.add(gantryBeam);

  const gantryBannerTex = makeBannerTexture('HUNGARORING · HUNGARIAN GP', '#111827', '#f8fafc', '#ce2939');
  const gantryBanner = new THREE.Mesh(
    new THREE.PlaneGeometry(gantrySpan - 2.0, 1.3),
    new THREE.MeshBasicMaterial({ map: gantryBannerTex }),
  );
  // One readable banner per face (a double-sided plane shows mirrored text from behind)
  gantryBanner.position.set(0, 7.6, 0.75);
  const gantryBannerBack = gantryBanner.clone();
  gantryBannerBack.position.z = -0.75;
  gantryBannerBack.rotation.y = Math.PI;
  gantry.add(gantryBanner, gantryBannerBack);

  const startLightMats: THREE.MeshBasicMaterial[] = [];
  const lightPodGeo = new THREE.BoxGeometry(0.95, 1.15, 0.45);
  const bulbGeo = new THREE.SphereGeometry(0.2, 8, 8);
  for (let i = 0; i < 5; i++) {
    const px = -4.2 + i * 2.1;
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

  // ---- 5. BRAND-NEW 2025/2026 312m HUNGARORING PIT & PADDOCK BUILDING (OSM WAY 123905481)
  const pitFrame = sampleTrackFrame(curve, tAtAfterSF(PIT_BLDG_CENTER_AFTERSF));
  const pitCenterLat = PIT_BLDG_FRONT_LAT + PIT_BLDG_DEPTH * 0.5;
  const pitGroup = new THREE.Group();
  pitGroup.name = 'hungaroring_pit_building';
  pitGroup.position.set(
    pitFrame.pos.x + pitFrame.right.x * pitCenterLat,
    pitFrame.pos.y,
    pitFrame.pos.z + pitFrame.right.z * pitCenterLat,
  );
  // Local +Z along track tan, local -X faces track/pit lane (right vector points along local +X!)
  // Wait: Three.js rotation.y = atan2(tan.x, tan.z) maps local +Z -> (sin, cos) = tan,
  // local +X -> (cos, -sin) = (tan.z, -tan.x) = -right! So local +X faces LEFT (toward pit lane / track)!
  pitGroup.rotation.y = Math.atan2(pitFrame.tan.x, pitFrame.tan.z);

  const pitFrontX = PIT_BLDG_DEPTH * 0.5; // local +X faces track/pit lane!
  const pitPlinthDrop = 8.0;

  // Grounded plinth foundation (flush with front facade so it never protrudes into pit apron)
  const pitPlinth = new THREE.Mesh(
    new THREE.BoxGeometry(PIT_BLDG_DEPTH, pitPlinthDrop, PIT_BLDG_LEN),
    darkConcreteMat,
  );
  pitPlinth.position.set(0, -pitPlinthDrop * 0.5 + 0.1, 0);
  pitGroup.add(pitPlinth);

  // Ground-floor garage block (5.2 m tall), front set back behind real V4-02 recessed garage bays.
  const BAY_FACADE_X = pitFrontX; // 8.75 local => lat +26.2 m
  const BAY_DEPTH = 7.2;
  const BAY_HEIGHT = 4.0;
  const WALL_HEIGHT = 5.2;
  const GARAGE_FACADE_LAT = PIT_BLDG_FRONT_LAT; // 26.2 m
  const lowerBackFrontX = BAY_FACADE_X - BAY_DEPTH - 0.15;
  const groundBlockBack = new THREE.Mesh(
    new THREE.BoxGeometry(lowerBackFrontX + BAY_FACADE_X, WALL_HEIGHT, PIT_BLDG_LEN),
    concreteMat,
  );
  groundBlockBack.position.set((lowerBackFrontX - BAY_FACADE_X) * 0.5, WALL_HEIGHT * 0.5, 0);
  pitGroup.add(groundBlockBack);

  // Upper 3-level Paddock Club & VIP terrace block (modern 2025/2026 white/glass facade)
  const upperBlock = new THREE.Mesh(
    new THREE.BoxGeometry(PIT_BLDG_DEPTH - 1.2, 9.6, PIT_BLDG_LEN - 4),
    roofWhiteMat,
  );
  upperBlock.position.set(-0.6, 10.0, 0);
  pitGroup.add(upperBlock);

  // Continuous glass curtain wall facing pit lane
  const glassFront = new THREE.Mesh(
    new THREE.PlaneGeometry(PIT_BLDG_LEN - 10, 7.6),
    glassMat,
  );
  glassFront.rotation.y = Math.PI / 2;
  glassFront.position.set(pitFrontX - 0.55, 10.0, 0);
  pitGroup.add(glassFront);

  // Horizontal modern white canopy (bottom at +5.55 m, clear of pit corridor!) & Hungarian tricolour fascia stripes
  const pitCanopy = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 0.55, PIT_BLDG_LEN + 1.2),
    roofWhiteMat,
  );
  pitCanopy.position.set(pitFrontX + 1.2, 5.85, 0);
  pitGroup.add(pitCanopy);

  const roofOverhang = new THREE.Mesh(
    new THREE.BoxGeometry(PIT_BLDG_DEPTH + 3.2, 0.85, PIT_BLDG_LEN + 2.4),
    roofWhiteMat,
  );
  roofOverhang.position.set(0.4, 15.1, 0);
  pitGroup.add(roofOverhang);

  const redStripe = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, PIT_BLDG_LEN + 2.5), hunRedMat);
  redStripe.position.set(pitFrontX + 2.05, 15.35, 0);
  pitGroup.add(redStripe);
  const greenStripe = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.42, PIT_BLDG_LEN + 2.5), hunGreenMat);
  greenStripe.position.set(pitFrontX + 2.05, 14.88, 0);
  pitGroup.add(greenStripe);

  // Rooftop Race Control / Media penthouse near S/F
  const raceCtrl = new THREE.Mesh(new THREE.BoxGeometry(12, 4.6, 54), darkConcreteMat);
  raceCtrl.position.set(-1.2, 17.8, -14);
  pitGroup.add(raceCtrl);
  const raceCtrlGlass = new THREE.Mesh(new THREE.PlaneGeometry(50, 3.2), glassMat);
  raceCtrlGlass.rotation.y = Math.PI / 2;
  raceCtrlGlass.position.set(4.85, 17.9, -14);
  pitGroup.add(raceCtrlGlass);

  // Rooftop branding banners facing main grandstand
  const roofSignA = new THREE.Mesh(
    new THREE.PlaneGeometry(86, 4.4),
    new THREE.MeshBasicMaterial({
      map: makeBannerTexture('HUNGARORING · HUNGARIAN GP 2026', '#0f172a', '#ffffff', '#ce2939'),
      side: THREE.DoubleSide,
    }),
  );
  roofSignA.rotation.y = Math.PI / 2;
  roofSignA.position.set(pitFrontX + 1.5, 17.8, -88);
  pitGroup.add(roofSignA);

  const roofSignB = new THREE.Mesh(
    new THREE.PlaneGeometry(76, 4.4),
    new THREE.MeshBasicMaterial({
      map: makeBannerTexture('BUDAPEST · FORMULA 1', '#0f172a', '#ffffff', '#477050'),
      side: THREE.DoubleSide,
    }),
  );
  roofSignB.rotation.y = Math.PI / 2;
  roofSignB.position.set(pitFrontX + 1.5, 17.8, 86);
  pitGroup.add(roofSignB);

  // Podium balcony projecting toward track near S/F
  const podiumBalcony = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.5, 16), hunWhiteMat);
  podiumBalcony.position.set(pitFrontX + 1.6, 6.2, -16);
  pitGroup.add(podiumBalcony);
  const podiumBanner = new THREE.Mesh(
    new THREE.PlaneGeometry(15.6, 1.4),
    new THREE.MeshBasicMaterial({
      map: makeBannerTexture('HUNGARIAN GP · PODIUM', '#ce2939', '#ffffff', '#477050'),
      side: THREE.DoubleSide,
    }),
  );
  podiumBanner.rotation.y = Math.PI / 2;
  podiumBanner.position.set(pitFrontX + 3.25, 6.8, -16);
  pitGroup.add(podiumBanner);

  // The pit road is not level: floors, walls and roof lines follow it so every garage door meets its pit box
  const pitFloorY = makePitFloorProfile(
    curve,
    pitGroup.position,
    pitGroup.rotation.y,
    PIT_BLDG_FRONT_LAT,
    tAtAfterSF(PIT_BLDG_CENTER_AFTERSF) - (PIT_BLDG_LEN * 0.5 + 15) / length,
    tAtAfterSF(PIT_BLDG_CENTER_AFTERSF) + (PIT_BLDG_LEN * 0.5 + 15) / length,
  );
  drapeAlongPitRoad(pitGroup.children, pitGroup, pitFloorY);

  // 11 team pit boxes + shared V4-02 garage bay row (recessed interiors, gantry, tyre racks, telemetry)
  const teamBoxes: Record<string, number> = {};
  const bayStep = 22.0;
  const bayZ: number[] = [];
  DEFAULT_GARAGE_TEAMS.forEach((team, idx) => {
    const zLocal = -((DEFAULT_GARAGE_TEAMS.length - 1) * bayStep) * 0.5 + idx * bayStep;
    bayZ.push(zLocal);
    // Exact track parameter `t` for this team's pit box
    teamBoxes[team.code] = tAtAfterSF(PIT_BLDG_CENTER_AFTERSF + zLocal);
  });
  const garageRow = buildTeamGarageBays({
    teams: DEFAULT_GARAGE_TEAMS,
    bayZ,
    bayWidth: 15.5,
    bayDepth: BAY_DEPTH,
    bayHeight: BAY_HEIGHT,
    wallHeight: WALL_HEIGHT,
    rowMinZ: -PIT_BLDG_LEN * 0.5,
    rowMaxZ: PIT_BLDG_LEN * 0.5,
    boxLaneDistance: GARAGE_FACADE_LAT - HUNGARORING_PIT_BOX_LAT,
    floorY: pitFloorY,
    stallSpanM: GARAGE_BAY_SPAN_M,
    nameplateWidth: 18.0,
    nameplateHeight: 0.95,
    nameplateY: 4.64,
    facadeColor: 0xdbe0e6,
    namePrefix: 'hungaroring_pit',
  });
  garageRow.position.x = BAY_FACADE_X - 0.18;
  pitGroup.add(garageRow);
  group.add(pitGroup);

  // Paddock concrete apron behind Pit Building (verified clear of T2 Hamilton behind it!)
  const paddockSlab = new THREE.Mesh(new THREE.BoxGeometry(36, 1.4, 280), paddockMat);
  paddockSlab.position.set(-PIT_BLDG_DEPTH * 0.5 - 19, -0.5, 0);
  pitGroup.add(paddockSlab);

  // Team motorhomes & hospitality trucks inside the Paddock (each tested for clearance!)
  const truckGeo = new THREE.BoxGeometry(3.2, 4.0, 14.5);
  const truckMats = [hunWhiteMat, darkConcreteMat, hunRedMat, hunGreenMat];
  for (let i = 0; i < 12; i++) {
    const lz = -112 + i * 20.5;
    const lx = -PIT_BLDG_DEPTH * 0.5 - 12 - (i % 2) * 12;
    // Transform local (lx, lz) to world XZ to guarantee zero T2/T3 intrusion
    const cosY = Math.cos(pitGroup.rotation.y);
    const sinY = Math.sin(pitGroup.rotation.y);
    const wx = pitGroup.position.x + lx * cosY + lz * sinY;
    const wz = pitGroup.position.z - lx * sinY + lz * cosY;
    if (!clearance.isPointClear(wx, wz, 14)) continue;
    const truck = new THREE.Mesh(truckGeo, truckMats[i % truckMats.length]);
    truck.position.set(lx, 2.1, lz);
    pitGroup.add(truck);
  }

  // ---- 6. BRAND-NEW 2025/2026 SUPER GOLD MAIN GRANDSTAND (OSM WAY 230979479)
  // 270 m long opposite Pit Building on LEFT (-lat) side, white solar-panel roof + F1 wing trusses
  const mainGsFrame = sampleTrackFrame(curve, SF_T);
  const mainGsW = 268;
  const mainGsD = 24;
  const mainGsH = 21;
  const mainGsLat = -28.0; // front at -16.0 m (safely outside -7.5 asphalt - 1.3 kerb - 4.6 apron = -13.4 m!)
  const mainGsGroup = new THREE.Group();
  mainGsGroup.name = 'hungaroring_super_gold_grandstand';
  const mgx = mainGsFrame.pos.x + mainGsFrame.right.x * mainGsLat;
  const mgz = mainGsFrame.pos.z + mainGsFrame.right.z * mainGsLat;
  // Local +Z faces track (+right direction = (mainGsFrame.right.x, mainGsFrame.right.z))
  const mgYaw = Math.atan2(mainGsFrame.right.x, mainGsFrame.right.z);
  const mgClear = clearance.pushBoxClear(
    mgx,
    mgz,
    mgYaw,
    mainGsW,
    mainGsD,
    -mainGsFrame.right.x,
    -mainGsFrame.right.z,
    6.5,
    40,
  );
  mainGsGroup.position.set(mgClear.x, mainGsFrame.pos.y, mgClear.z);
  mainGsGroup.rotation.y = mgYaw;

  const mgPlinthDrop = Math.max(4, mainGsFrame.pos.y - fastTerrainY(mgClear.x, mgClear.z) + 3);
  const mgBase = createGrandstand(
    mainGsW,
    mainGsD,
    mainGsH,
    crowdMat,
    {
      concrete: concreteMat,
      roof: roofWhiteMat,
      steel: steelMat,
      accentPrimary: hunRedMat,
      accentSecondary: hunGreenMat,
    },
    mgPlinthDrop,
  );
  mainGsGroup.add(mgBase);

  // Iconic dark solar-panel arrays on top of the white Super Gold roof (verified on Esri z19!)
  const solarPanelGeo = new THREE.BoxGeometry(36, 0.35, 11.5);
  for (let i = 0; i < 6; i++) {
    const panel = new THREE.Mesh(solarPanelGeo, solarMat);
    panel.position.set(-106 + i * 42.4, mainGsH * 0.94 + 0.6, mainGsD * 0.08);
    panel.rotation.x = 0.06;
    mainGsGroup.add(panel);
  }
  // Rear F1-wing angled structural ribs
  const ribGeo = new THREE.BoxGeometry(1.1, mainGsH * 1.05, 1.8);
  for (let i = 0; i < 10; i++) {
    const rib = new THREE.Mesh(ribGeo, roofWhiteMat);
    rib.position.set(-120 + i * 26.6, mainGsH * 0.5, -mainGsD * 0.52);
    rib.rotation.x = -0.18;
    mainGsGroup.add(rib);
  }
  group.add(mainGsGroup);

  // ---- 7. ALL 17 SECONDARY REAL OSM GRANDSTANDS (AUTO-VERIFIED CLEAR!)
  const standMats = {
    concrete: concreteMat,
    roof: roofWhiteMat,
    steel: steelMat,
    accentPrimary: hunRedMat,
    accentSecondary: hunGreenMat,
  };
  const openRoofMats = {
    concrete: concreteMat,
    roof: darkConcreteMat,
    steel: steelMat,
    accentPrimary: hunGreenMat,
    accentSecondary: hunRedMat,
  };
  for (const [name, gx, gz, w, d, h, yaw, nx, nz, roofed] of OSM_GRANDSTANDS) {
    // Push away from track along (-nx, -nz) if closer than 6.5 m anywhere
    const pushed = clearance.pushBoxClear(gx, gz, yaw, w, d, -nx, -nz, 6.5, 45);
    if (!pushed.ok) continue;
    const baseY = fastTerrainY(pushed.x, pushed.z);
    // Find nearest track height for realistic hillside spectator seating elevation
    let nearTrackY = baseY + 2;
    let bestD2 = Infinity;
    for (let i = 0; i < refPts.length; i++) {
      const dx = pushed.x - refPts[i].x;
      const dz = pushed.z - refPts[i].z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        nearTrackY = refPts[i].y;
      }
    }
    const standY = Math.max(baseY + 0.5, nearTrackY - 0.5);
    const plinthDrop = Math.max(3.5, standY - baseY + 3.0);
    const st = createGrandstand(w, d, h, crowdMat, roofed ? standMats : openRoofMats, plinthDrop);
    st.name = `hungaroring_gs_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
    st.position.set(pushed.x, standY, pushed.z);
    st.rotation.y = yaw;
    group.add(st);
  }

  // ---- 8. OVERHEAD BRIDGES (OSM FOOTBRIDGE 493519980, T1-T2 SERVICE BRIDGE 54843543, T14 GANTRY)
  const addOverheadBridge = (
    bridgeName: string,
    afterSF: number,
    latL: number,
    latR: number,
    deckW: number,
    bannerText: string,
    accentHex: string,
  ) => {
    const f = sampleTrackFrame(curve, tAtAfterSF(afterSF));
    const span = latR - latL;
    const midLat = (latL + latR) * 0.5;
    const bg = new THREE.Group();
    bg.name = bridgeName;
    bg.position.set(f.pos.x + f.right.x * midLat, f.pos.y, f.pos.z + f.right.z * midLat);
    bg.rotation.y = Math.atan2(f.tan.x, f.tan.z);

    // Bridge deck bottom at +7.2 m (well clear of 5.2 m vertical corridor audit!)
    const deck = new THREE.Mesh(new THREE.BoxGeometry(span + 2.4, 2.2, deckW), roofWhiteMat);
    deck.position.set(0, 8.3, 0);
    bg.add(deck);

    const bTex = makeBannerTexture(bannerText, '#0f172a', '#ffffff', accentHex);
    const bMat = new THREE.MeshBasicMaterial({ map: bTex });
    for (const sz of [-deckW * 0.5 - 0.06, deckW * 0.5 + 0.06]) {
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(span - 2, 1.9), bMat);
      sign.position.set(0, 8.3, sz);
      if (sz < 0) sign.rotation.y = Math.PI; // readable from both driving directions
      bg.add(sign);
    }

    // End support piers grounded cleanly outside track & pit corridor
    const pierGeo = new THREE.BoxGeometry(1.6, 13.5, 1.8);
    for (const sx of [-span * 0.5 - 0.5, span * 0.5 + 0.5]) {
      const pier = new THREE.Mesh(pierGeo, darkConcreteMat);
      pier.position.set(sx, 2.8, 0);
      bg.add(pier);
    }
    group.add(bg);
  };

  // Main straight pedestrian footbridge (OSM 493519980 at afterSF = 137 m, spans outside -14.5..+26.8 m)
  addOverheadBridge(
    'hungaroring_main_footbridge',
    137,
    -14.5,
    26.8,
    4.2,
    'HUNGARORING · 40 YEARS OF F1',
    '#ce2939',
  );
  // T1-T2 service overpass bridge (OSM 54843543 at afterSF = 839 m)
  addOverheadBridge(
    'hungaroring_t1_t2_bridge',
    839,
    -13.5,
    13.5,
    5.4,
    'BUDAPEST · HUNGARIAN GRAND PRIX',
    '#477050',
  );
  // T14 Pit-Entry Sponsor Bridge (visible on Esri z19 near PIT_IN, afterSF = 3745 m)
  addOverheadBridge(
    'hungaroring_t14_bridge',
    3745,
    -13.5,
    14.5,
    3.4,
    'HUNGARORING · MOGYOROD',
    '#ce2939',
  );

  // ---- 9. ICONIC INFIELD LANDMARKS (GROUPAMA DRIVING CENTER, KART CENTER, PONDS, HQ)
  // 9a. Groupama Tanpalya Driving Center (OSM 231414067) inside T5-T7 bowl
  const dcX = 258;
  const dcZ = -343;
  const dcY = fastTerrainY(dcX, dcZ);
  if (clearance.boxClearance(dcX, dcZ, 0.2, 26, 18) >= 8) {
    const dcGroup = new THREE.Group();
    dcGroup.name = 'hungaroring_driving_center';
    dcGroup.position.set(dcX, dcY, dcZ);
    const dcBldg = new THREE.Mesh(new THREE.BoxGeometry(24, 7.5, 15), concreteMat);
    dcBldg.position.set(0, 3.75, 0);
    dcGroup.add(dcBldg);
    const dcRoof = new THREE.Mesh(new THREE.BoxGeometry(25, 0.8, 16), hunGreenMat);
    dcRoof.position.set(0, 7.8, 0);
    dcGroup.add(dcRoof);
    group.add(dcGroup);
  }
  // Circular wet skidpan pad (visible on Esri z17 right inside T5-T6!) — grounded plinth clears hillside slope
  const skidX = 148;
  const skidZ = -488;
  if (clearance.isPointClear(skidX, skidZ, 36)) {
    const skidTopY =
      Math.max(
        fastTerrainY(skidX, skidZ),
        fastTerrainY(skidX + 28, skidZ),
        fastTerrainY(skidX - 28, skidZ),
        fastTerrainY(skidX, skidZ + 28),
        fastTerrainY(skidX, skidZ - 28),
      ) + 0.35;
    const skidH = 6.0;
    const skidPad = new THREE.Mesh(
      new THREE.CylinderGeometry(28, 31, skidH, 24),
      darkConcreteMat,
    );
    skidPad.name = 'hungaroring_skidpan';
    skidPad.position.set(skidX, skidTopY - skidH * 0.5, skidZ);
    group.add(skidPad);
    const skidRing = new THREE.Mesh(
      new THREE.RingGeometry(15, 22, 24),
      new THREE.MeshBasicMaterial({ color: 0xe2e8f0, side: THREE.DoubleSide }),
    );
    skidRing.rotation.x = -Math.PI / 2;
    skidRing.position.set(skidX, skidTopY + 0.06, skidZ);
    group.add(skidRing);
  }

  // 9b. Hungaroring Kart Center oval pad (OSM 231430227) in infield near (5, 287)
  if (clearance.isPointClear(5, 287, 45)) {
    const kTopY =
      Math.max(
        fastTerrainY(5, 287),
        fastTerrainY(35, 287),
        fastTerrainY(-25, 287),
        fastTerrainY(5, 317),
        fastTerrainY(5, 257),
      ) + 0.35;
    const kH = 5.0;
    const kartPad = new THREE.Mesh(new THREE.CylinderGeometry(30, 33, kH, 24), darkConcreteMat);
    kartPad.name = 'hungaroring_kart_center';
    kartPad.position.set(5, kTopY - kH * 0.5, 287);
    group.add(kartPad);
    const kartBldg = new THREE.Mesh(new THREE.BoxGeometry(16, 4.5, 10), hunRedMat);
    kartBldg.position.set(5, kTopY + 2.25, 260);
    group.add(kartBldg);
  }

  // 9c. Infield Pond (OSM 231420609 at 28, -180) & Kerek-to Lake (OSM 493192236 at -596, -757)
  const waterMat = new THREE.MeshLambertMaterial({ color: 0x2a6b84 });
  if (clearance.isPointClear(28, -180, 24)) {
    const pond = new THREE.Mesh(buildWobbleDiscGeometry(18, 13, 18, 0.1, 4), waterMat);
    pond.name = 'hungaroring_infield_pond';
    pond.position.set(28, fastTerrainY(28, -180) + 0.25, -180);
    group.add(pond);
  }
  const lake = new THREE.Mesh(buildWobbleDiscGeometry(36, 26, 22, 0.09, 5), waterMat);
  lake.name = 'hungaroring_kerek_to_lake';
  lake.position.set(-596, fastTerrainY(-596, -757) + 0.35, -757);
  group.add(lake);

  // 9d. Hungaroring Administration HQ Building (OSM 294740484 at -557, -21, west of T1)
  if (clearance.boxClearance(-557, -21, 0, 32, 18) >= 12) {
    const hqY = fastTerrainY(-557, -21);
    const hq = new THREE.Group();
    hq.name = 'hungaroring_hq_building';
    hq.position.set(-557, hqY, -21);
    const hqBody = new THREE.Mesh(new THREE.BoxGeometry(30, 10, 16), roofWhiteMat);
    hqBody.position.set(0, 5, 0);
    hq.add(hqBody);
    const hqStripe = new THREE.Mesh(new THREE.BoxGeometry(30.4, 1.2, 16.4), hunRedMat);
    hqStripe.position.set(0, 9.2, 0);
    hq.add(hqStripe);
    group.add(hq);
  }

  // ---- 10. SAFETY BARRIERS (INSTANCED, SKIPPING PIT LANE RIGHT SIDE!)
  const barrierSteps = 600;
  const barrierPos: { x: number; y: number; z: number; yaw: number; red: boolean }[] = [];
  for (let i = 0; i < barrierSteps; i++) {
    const t = i / barrierSteps;
    const f = frames[Math.floor(t * SAMPLES) % SAMPLES];
    const yaw = Math.atan2(f.tan.x, f.tan.z);
    const hw = hwAt(t);
    const lLat = -(hw + KERB_WIDTH + APRON_WIDTH + 1.05);
    barrierPos.push({
      x: f.pos.x + f.right.x * lLat,
      y: f.pos.y + 0.55,
      z: f.pos.z + f.right.z * lLat,
      yaw,
      red: i % 2 === 0,
    });
    if (!inPitLaneZone(t)) {
      const rLat = hw + KERB_WIDTH + APRON_WIDTH + 1.05;
      barrierPos.push({
        x: f.pos.x + f.right.x * rLat,
        y: f.pos.y + 0.55,
        z: f.pos.z + f.right.z * rLat,
        yaw,
        red: i % 2 === 1,
      });
    }
  }
  const barrierGeo = new THREE.BoxGeometry(0.65, 1.15, (length / barrierSteps) * 0.96);
  const redBarriers = barrierPos.filter((b) => b.red);
  const whtBarriers = barrierPos.filter((b) => !b.red);
  const redBarrierInst = new THREE.InstancedMesh(barrierGeo, hunRedMat, redBarriers.length);
  redBarrierInst.name = 'hungaroring_barriers_red';
  redBarriers.forEach((b, idx) => {
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(0, b.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    redBarrierInst.setMatrixAt(idx, dummy.matrix);
  });
  redBarrierInst.instanceMatrix.needsUpdate = true;
  group.add(redBarrierInst);

  const whtBarrierInst = new THREE.InstancedMesh(barrierGeo, hunWhiteMat, whtBarriers.length);
  whtBarrierInst.name = 'hungaroring_barriers_white';
  whtBarriers.forEach((b, idx) => {
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(0, b.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    whtBarrierInst.setMatrixAt(idx, dummy.matrix);
  });
  whtBarrierInst.instanceMatrix.needsUpdate = true;
  group.add(whtBarrierInst);

  // ---- 11. BRAKING BOARDS (150 / 100 / 50 m AT 7 MAJOR BRAKING ZONES)
  const boardGeo = new THREE.PlaneGeometry(1.4, 1.4);
  const boardMats: Record<number, THREE.MeshBasicMaterial> = {
    150: new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(150, '#ce2939'), side: THREE.DoubleSide }),
    100: new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(100, '#ce2939'), side: THREE.DoubleSide }),
    50: new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(50, '#ce2939'), side: THREE.DoubleSide }),
  };
  // [turnApexAfterSF, side (-1=left, +1=right)]
  const brakingZones: readonly [number, -1 | 1][] = [
    [475, -1], // T1 Piquet (left side, opposite pit exit!)
    [955, 1],  // T2 Hamilton
    [1865, -1], // T5 Mogyorod
    [2235, -1], // T6 Driving Center chicane
    [2450, 1], // T8 Buda
    [3385, -1], // T12 Schumacher
    [3615, 1], // T13 Senna
  ];
  for (const [apexM, side] of brakingZones) {
    for (const distM of [150, 100, 50]) {
      const bt = tAtAfterSF(apexM - distM);
      const bf = sampleTrackFrame(curve, bt);
      const lat = side * (hwAt(bt) + KERB_WIDTH + 3.4);
      const bx = bf.pos.x + bf.right.x * lat;
      const bz = bf.pos.z + bf.right.z * lat;
      if (!clearance.isPointClear(bx, bz, 2.2)) continue;
      const board = new THREE.Mesh(boardGeo, boardMats[distM]);
      board.name = `hungaroring_brake_${apexM}_${distM}`;
      board.position.set(bx, bf.pos.y + 1.35, bz);
      board.rotation.y = Math.atan2(-bf.tan.x, -bf.tan.z);
      group.add(board);
    }
  }

  // ---- 12. FLOODLIGHT & TV BROADCAST TOWERS (INSTANCED, STRICTLY CLEAR!)
  const poleCoords: { x: number; y: number; z: number }[] = [];
  for (let i = 0; i < 30; i++) {
    const t = (i + 0.35) / 30;
    const f = sampleTrackFrame(curve, t);
    const side = inPitLaneZone(t) ? -1 : i % 2 === 0 ? -1 : 1;
    const lat = side * (hwAt(t) + KERB_WIDTH + APRON_WIDTH + 7.5);
    const px = f.pos.x + f.right.x * lat;
    const pz = f.pos.z + f.right.z * lat;
    if (!clearance.isPointClear(px, pz, 9.0)) continue;
    poleCoords.push({ x: px, y: fastTerrainY(px, pz), z: pz });
  }
  const poleGeo = new THREE.CylinderGeometry(0.28, 0.48, 22, 6);
  const poleInst = new THREE.InstancedMesh(poleGeo, steelMat, poleCoords.length);
  poleInst.name = 'hungaroring_floodlight_poles';
  const glowGeo = new THREE.PlaneGeometry(5.5, 5.5);
  const glowMat = new THREE.MeshBasicMaterial({
    map: makeFloodlightGlowTexture(),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const glowInst = new THREE.InstancedMesh(glowGeo, glowMat, poleCoords.length);
  glowInst.name = 'hungaroring_floodlight_glows';
  poleCoords.forEach((p, idx) => {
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

  // ---- 13. MOGYOROD VALLEY OAK / BROADLEAF FOREST (INSTANCED, ZERO INTRUSIONS!)
  const rng = mulberry32(202613);
  const treeList: { x: number; y: number; z: number; s: number }[] = [];
  const tryAddTree = (x: number, z: number, minClear = 18.0) => {
    if (Math.hypot(x - 148, z + 488) < 55) return;
    if (Math.hypot(x - 5, z - 287) < 58) return;
    if (Math.hypot(x - 28, z + 180) < 30) return;
    if (Math.hypot(x + 596, z + 757) < 48) return;
    if (Math.hypot(x + 178, z - 413) < 165) return; // Main straight / Super Gold / Paddock clear zone
    if (Math.hypot(x - 258, z + 343) < 36) return; // Driving Center building
    if (!clearance.isPointClear(x, z, minClear)) return;
    treeList.push({ x, y: fastTerrainY(x, z), z, s: 0.8 + rng() * 0.9 });
  };
  // Dense central valley forest matching Esri z17 satellite (lush inner woods between T2-T5 & T8-T13)
  for (let attempt = 0; attempt < 900 && treeList.length < 340; attempt++) {
    const x = -190 + rng() * 540;
    const z = -340 + rng() * 560;
    tryAddTree(x, z, 20.0);
  }
  // Surrounding Mogyorod amphitheatre hills & perimeter forest
  for (let attempt = 0; attempt < 1500 && treeList.length < 780; attempt++) {
    const x = (rng() - 0.5) * 2300;
    const z = (rng() - 0.5) * 2400;
    tryAddTree(x, z, 18.0);
  }

  const trunkGeo = new THREE.CylinderGeometry(0.32, 0.52, 4.4, 5);
  const canopyGeo = new THREE.DodecahedronGeometry(3.8, 0);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x5c422c });
  const canopyMat = new THREE.MeshLambertMaterial({ color: 0x356228 });
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeList.length);
  trunkInst.name = 'hungaroring_tree_trunks';
  const canopyInst = new THREE.InstancedMesh(canopyGeo, canopyMat, treeList.length);
  canopyInst.name = 'hungaroring_tree_canopies';
  const treeCol = new THREE.Color();

  treeList.forEach((tr, idx) => {
    dummy.position.set(tr.x, tr.y + 2.0 * tr.s, tr.z);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.set(tr.s, tr.s, tr.s);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(tr.x, tr.y + 5.6 * tr.s, tr.z);
    dummy.scale.set(tr.s * 1.12, tr.s * 0.92, tr.s * 1.12);
    dummy.updateMatrix();
    canopyInst.setMatrixAt(idx, dummy.matrix);

    const v = 0.78 + rng() * 0.36;
    treeCol.setRGB(0.22 * v, 0.44 * v, 0.16 * v);
    canopyInst.setColorAt(idx, treeCol);
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  canopyInst.instanceMatrix.needsUpdate = true;
  if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
  group.add(trunkInst, canopyInst);

  // ---- 14. MINIMAP & 10 BROADCAST CAMERAS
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
    camAt(0, -34, 95, 24, 42),     // Cam 1: Main Straight / Start Gantry / Pit Complex
    camAt(495, -42, -32, 26, 44),  // Cam 2: T1 Piquet Hairpin
    camAt(1010, 44, -24, 24, 44),  // Cam 3: T2-T3 Hamilton & Spring Downhill
    camAt(1675, 42, -26, 22, 44),  // Cam 4: T4 Mansell Blind Crest
    camAt(1955, -40, -18, 22, 44), // Cam 5: T5 Mogyorod Sweeper
    camAt(2275, -44, -20, 24, 44), // Cam 6: T6-T7 Driving Center Chicane
    camAt(2540, 40, -16, 20, 44),  // Cam 7: T8-T9 Buda & Pest
    camAt(2980, -44, -20, 22, 44), // Cam 8: T10-T11 Danube & Alesi
    camAt(3540, 44, -18, 24, 44),  // Cam 9: T12-T13 Schumacher & Senna
    camAt(3960, -48, -24, 28, 46), // Cam 10: T14 Szisz & Pit Entry
  ];

  // Validate every indexed BufferGeometry before returning
  validateIndexedGeometries(group);

  const setStartLights = (n: number) => {
    for (let i = 0; i < startLightMats.length; i++) {
      startLightMats[i].color.setHex(i < n ? 0xff1e1e : 0x3b0a0a);
    }
  };

  const setTrackWetness = (wetness: number) => {
    const w = THREE.MathUtils.clamp(wetness, 0, 1);
    asphaltMat.roughness = THREE.MathUtils.lerp(0.72, 0.16, w);
    asphaltMat.metalness = THREE.MathUtils.lerp(0.10, 0.45, w);
    asphaltMat.color.setScalar(THREE.MathUtils.lerp(1.0, 0.58, w));
    pitAsphaltMat.roughness = THREE.MathUtils.lerp(0.78, 0.20, w);
    pitAsphaltMat.color.setHex(0x8a909a).multiplyScalar(THREE.MathUtils.lerp(1.0, 0.62, w));
  };

  const pitEdgeLeftAt = (t: number): number => hungaroringPitLaneEdgeAt(afterSFAt(t), false);
  const pitEdgeRightAt = (t: number): number => hungaroringPitLaneEdgeAt(afterSFAt(t), true);

  return {
    group,
    curve,
    length,
    halfWidth: HUNGARORING_HALF_WIDTH,
    kerbWidth: KERB_WIDTH,
    getHalfWidthAt,
    minimapPoints,
    pitLaneInfo: {
      entryT,
      wallStartT,
      wallEndT,
      scParkT: (teamBoxes.CAD + 26 / length) % 1, // the working lane narrows from +42 m
      exitT,
      fastLaneOffset: HUNGARORING_PIT_FAST_LAT,
      boxLaneOffset: HUNGARORING_PIT_BOX_LAT,
      speedLimitStartT: 0.02211,
      speedLimitEndT: 0.12481,
      garageBayOffset: GARAGE_FACADE_LAT + 0.8,
      garageBaySpanM: GARAGE_BAY_SPAN_M,
      laneStartT: entryT,
      laneEndT: exitT,
      pitInnerLat: 10.45,
      pitOuterLat: 25.0,
      pitEdgeLeftAt,
      pitEdgeRightAt,
      teamBoxes,
      teamColors: { ...DEFAULT_TEAM_COLORS },
    },
    broadcastCams,
    circuitLabel: 'HUNGARIAN GP',
    setStartLights,
    setTrackWetness,
    getTargetSpeedKmh,
    getCurvatureAt,
    getIdealLaneAt,
    isStraightAt,
  };
}
