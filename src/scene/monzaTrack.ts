import * as THREE from 'three';
import {
  MONZA_HALF_WIDTH,
  MONZA_KERB_WIDTH,
  buildMonzaTrackProfile,
} from '../sim/monzaGeometry';
import type { BahrainTrack, BroadcastCam } from './bahrainTrack';
import { MONZA_FORESTS, MONZA_GRANDSTANDS, MONZA_OLD_OVAL } from './monzaTrackData';
import {
  DEFAULT_GARAGE_TEAMS,
  DEFAULT_TEAM_COLORS,
  GARAGE_BAY_SPAN_M,
  type TrackFrame,
  buildRibbonGeometry,
  buildTeamGarageBays,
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
 * Autodromo Nazionale di Monza (Italian GP, Round 15, DAY, 53 laps) — 1:1 3D circuit.
 * 1:1 centreline from OpenStreetMap relation 284565 ("Autodromo Nazionale di Monza", 20 GP ways,
 * 293 nodes, 5,793.00 m 3D arc length, 11 official turns: 7 RIGHT / 4 LEFT, clockwise, real EU-DEM
 * 25m Brianza park elevation +2.00..+19.42 m, satellite-measured asphalt width 8.9-11.8 m).
 *
 * Verified against Esri World Imagery z19 satellite overlays:
 *  - RIGHT-hand (+1) F1 Pit Lane (`monzaPitLaneEdges`, entry afterSF 5239 m off Parabolica exit,
 *    exit afterSF 184 m onto main straight, fast lane +13.6 m, box lane +20.5 m, OSM way 38168747).
 *  - Real pit complex: 229.4 m Palazzina Box (OSM 34404652, front facade at +27.8 m, 11 team
 *    garages + roof signage + green/white/red tricolour fascia) and 91.5 m white barrel-vaulted
 *    Hospitality Building (OSM 194458105, front at +24.2 m), plus paddock service apron and trucks.
 *  - 31 real OSM grandstands (Tribuna Centrale, Laterale Destra 219 m, Laterale Sinistra (2),
 *    Ascari complex, Parabolica 6-stand wall, Vedano, Piscina, Alta Velocita, Prima Variante...).
 *  - Iconic landmarks: 1922 Sopraelevata old-oval concrete overpass crossing the GP track at
 *    afterSF 3300 m, the abandoned high-speed oval banking (Sopraelevata Nord/Sud, Rettilineo,
 *    RaccordoJunior), Monza's own two real pedestrian footbridges (OSM 194458112 / 194458113),
 *    plus the royal park woodland (34 OSM forest polygons / ~960 trees).
 *  - Strict zero-intrusion clearance checks (`createTrackClearanceHelper`) on every structure, tree,
 *    pole, and terrain vertex so the entire 5,793 m track & pit corridor is 100% clear.
 */

// =====================================================================================
// Exported pit-lane contract (verified OSM way 38168747 + Esri z19 satellite)
// =====================================================================================
export const MONZA_PIT_ENTRY_AFTERSF = 5239;
export const MONZA_PIT_EXIT_AFTERSF = 184;
export const MONZA_PIT_FAST_LAT = 13.6;
export const MONZA_PIT_BOX_LAT = 20.5;

/**
 * Pit-lane left/right lateral edges (m, + = right of travel) keyed on unwrapped afterSF
 * (`u = afterSF + lap` for the exit half `[0..1500)`).
 */
const PIT_EDGE_KNOTS: readonly (readonly [number, number, number])[] = [
  [5239, 0, 0],
  [5255, 2.2, 3.9],
  [5275, 4.6, 7.6],
  [5320, 6.5, 12.2],
  [5380, 6.85, 17.5],
  [5430, 6.95, 23.2],
  [5465, 7.0, 26.2],
  [5490, 7.0, 27.0],
  [5723, 7.0, 27.0],
  [5735, 7.0, 22.5],
  [5829, 7.0, 22.5],
  [5845, 7.0, 20.0],
  [5875, 6.9, 18.0],
  [5905, 6.4, 15.0],
  [5935, 4.6, 10.6],
  [5955, 2.9, 6.6],
  [5967, 1.2, 3.2],
  [5977, 0, 0],
];

let LAP_LENGTH_CACHE = 0;
function lapLength(): number {
  if (LAP_LENGTH_CACHE === 0) LAP_LENGTH_CACHE = buildMonzaTrackProfile().length;
  return LAP_LENGTH_CACHE;
}

/**
 * Authoritative pit-lane corridor edges at `afterSF` metres (wrapped 0..lap or unwrapped
 * `u = afterSF + lap` for the exit half). Returns `{ left: 0, right: 0 }` outside `[5239 .. 5977]`.
 */
export function monzaPitLaneEdges(afterSF: number): { left: number; right: number } {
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
 * Zero-allocation scalar variant of {@link monzaPitLaneEdges}: left edge when
 * `wantRight = false`, right edge when `wantRight = true` (signed lateral m at afterSF m).
 */
export function monzaPitLaneEdgeAt(afterSF: number, wantRight: boolean): number {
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
const KERB_WIDTH = MONZA_KERB_WIDTH;
const APRON_WIDTH = 5.4;
const SKIRT_WIDTH = 28;
const GROUND_Y = -1.5; // Strictly below lowest track elevation (+2.00 m near Serraglio/back straight)
const SAMPLES = 1500; // ~3.86 m per ribbon segment for crisp Rettifilo / Roggia / Ascari chicanes
const SF_T = 0.06;

const PIT_Y = 0.08;
const PIT_WALL_LAT = 7.0;
const PIT_WALL_HALF = 0.35;
const PIT_WALL_TOP = 1.12;
const PIT_WALL_CAP_Y = 1.16;
const PIT_APRON_START = 16.4;

const PAL_LEN = 229.4;
const PAL_DEPTH = 25.4;
const PAL_FRONT_LAT = 27.8;
const PAL_CENTER_AFTERSF = -184.8;
const PAL_GROUP_LAT = PAL_FRONT_LAT + PAL_DEPTH * 0.5; // 40.5

const HOSP_LEN = 91.5;
const HOSP_DEPTH = 29.3;
const HOSP_FRONT_LAT = 24.2;
const HOSP_CENTER_AFTERSF = -11.0;
const HOSP_GROUP_LAT = HOSP_FRONT_LAT + HOSP_DEPTH * 0.5; // 38.85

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

export function createMonzaTrack(): BahrainTrack {
  const profile = buildMonzaTrackProfile();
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

  // Precompute 1,500 high-resolution track frames (~3.86 m spacing)
  const frames: TrackFrame[] = [];
  for (let i = 0; i < SAMPLES; i++) {
    frames.push(sampleTrackFrame(curve, i / SAMPLES));
  }

  // Pit zone helpers (wraps across afterSF = 0)
  const entryT = tAtAfterSF(MONZA_PIT_ENTRY_AFTERSF);
  const exitT = tAtAfterSF(MONZA_PIT_EXIT_AFTERSF);
  const wallStartT = tAtAfterSF(5438);
  const wallEndT = tAtAfterSF(45);
  const inPitLaneZone = (t: number): boolean => {
    const e = monzaPitLaneEdges(afterSFAt(t));
    return e.right - e.left > 0.05;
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
    { entryT, exitT, fastLat: MONZA_PIT_FAST_LAT, boxLat: MONZA_PIT_BOX_LAT },
    720,
  );

  // ---- Brianza Royal Park Valley Heightfield Evaluator (guaranteed strictly below track within 90 m)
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
  const terrainYAt = (x: number, z: number): number => {
    let minNearY = Infinity;
    let minD2 = Infinity;
    let wSum = 0;
    let ySum = 0;
    for (let i = 0; i < REF_N; i++) {
      const dx = x - refX[i];
      const dz = z - refZ[i];
      const d2 = dx * dx + dz * dz;
      if (d2 < minD2) minD2 = d2;
      if (d2 < 8100) {
        const py = refY[i];
        if (py < minNearY) minNearY = py;
      }
      if (d2 < 422500) {
        const w = 1 / (d2 + 900);
        wSum += w;
        ySum += refY[i] * w;
      }
    }
    const dist = Math.sqrt(minD2);
    // Gentle Brianza park lawns & wooded rises (Villa Reale / Golf Milano hills) outside the bowl
    const baseHill =
      24 +
      15 * Math.sin(x * 0.0024 + 0.8) * Math.cos(z * 0.0021 - 0.6) +
      10 * Math.cos((x - z) * 0.0019 + 0.3) +
      Math.max(0, (z - 250) * 0.012) +
      Math.max(0, (x - 300) * 0.012);
    const trackBlend = wSum > 0 ? ySum / wSum : baseHill;
    const farMix = THREE.MathUtils.clamp((dist - 112) / 430, 0, 1);
    let y = trackBlend * (1 - farMix) + baseHill * farMix;
    if (dist > 112) {
      const lift = THREE.MathUtils.clamp((dist - 112) / 280, 0, 1);
      y += lift * (14 + 9 * Math.sin(x * 0.0039 + 0.4) * Math.cos(z * 0.0036 - 0.2));
    }
    // Hard mathematical guarantee: every terrain vertex within 90 m of ANY track leg stays strictly below!
    if (minNearY < Infinity) {
      const cap = minNearY - 2.0;
      if (y > cap) y = cap;
    }
    return Math.max(GROUND_Y, y);
  };

  // ---- Shared Materials (Italian summer park palette + green/white/red tricolour accents)
  const asphaltTex = makeAsphaltTexture('#2f333a', 0.09);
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
  const apronMat = new THREE.MeshLambertMaterial({ color: 0xbfc4cc });
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const kerbMat = new THREE.MeshLambertMaterial({ map: makeKerbTexture('#ce2b37', '#f5f6f8') });
  // Monza runoff stripes: pale concrete/asphalt bands, Italian racing green, white line, park turf & gravel
  const runoffMat = new THREE.MeshLambertMaterial({
    map: makeRunoffTexture('#b4bac2', '#187a3a', '#f5f6f8', '#4f7a3d', '#c9b48a'),
  });
  const groundTex = makeGroundTexture('#4c7536', 'rgba(140,178,86,0.07)', 'rgba(24,52,20,0.07)');
  groundTex.repeat.set(44, 44);
  const terrainMat = new THREE.MeshLambertMaterial({ map: groundTex, vertexColors: true });
  const skirtMat = new THREE.MeshLambertMaterial({ color: 0x4c7434 });
  const concreteMat = new THREE.MeshLambertMaterial({ color: 0xdbe0e6 });
  const paddockMat = new THREE.MeshLambertMaterial({ color: 0x9aa2ab });
  const darkConcreteMat = new THREE.MeshLambertMaterial({ color: 0x566270 });
  const roofWhiteMat = new THREE.MeshLambertMaterial({ color: 0xf4f6f9 });
  const steelMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
  const glassMat = new THREE.MeshLambertMaterial({ color: 0x42b6e6, transparent: true, opacity: 0.56 });
  const italGreenMat = new THREE.MeshLambertMaterial({ color: 0x009246 });
  const italRedMat = new THREE.MeshLambertMaterial({ color: 0xce2b37 });
  const italWhiteMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
  const garageDarkMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
  const crowdMat = new THREE.MeshLambertMaterial({
    map: makeCrowdTexture(['#ce2b37', '#f5f6f8', '#009246', '#ff8000', '#facc15', '#2563eb', '#1e293b']),
    side: THREE.DoubleSide,
  });

  const dummy = new THREE.Object3D();

  // ---- 1. CONTINUOUS BRIANZA PARK TERRAIN MESH (3000 x 3000 m, 68 x 68 grid -> 4,761 verts)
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
    // Lush irrigated Brianza park lawns -> slightly darker on wooded outer rises
    const altFrac = THREE.MathUtils.clamp((vy + 2) / 42, 0, 1);
    tmpColor.setRGB(0.92 - altFrac * 0.12, 0.97 - altFrac * 0.08, 0.80 - altFrac * 0.10);
    tCols[i * 3] = tmpColor.r;
    tCols[i * 3 + 1] = tmpColor.g;
    tCols[i * 3 + 2] = tmpColor.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(tCols, 3));
  terrainGeo.computeVertexNormals();
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.name = 'monza_valley_terrain';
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
  asphaltMesh.name = 'monza_asphalt';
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
  edgeLeft.name = 'monza_edge_left';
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
  edgeRight.name = 'monza_edge_right';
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
  kerbLeft.name = 'monza_kerb_left';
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
  kerbRight.name = 'monza_kerb_right';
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
  apronLeft.name = 'monza_apron_left';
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
  apronRight.name = 'monza_apron_right';
  group.add(apronRight);

  // Continuous embankment skirts dropping smoothly to park terrain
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
  skirtLeft.name = 'monza_skirt_left';
  group.add(skirtLeft);

  const skirtRight = new THREE.Mesh(
    buildRibbonGeometry(curve, {
      samples: SAMPLES,
      lengthM: length,
      uvLenM: 32,
      latLeft: (t) => {
        const e = monzaPitLaneEdges(afterSFAt(t));
        return e.right - e.left > 0.05 ? e.right : hwAt(t) + KERB_WIDTH + APRON_WIDTH;
      },
      latRight: (t) => {
        const e = monzaPitLaneEdges(afterSFAt(t));
        const inner = e.right - e.left > 0.05 ? e.right : hwAt(t) + KERB_WIDTH + APRON_WIDTH;
        return inner + SKIRT_WIDTH;
      },
      yLeft: () => -0.04,
      yRight: (t) => {
        const f = frames[Math.floor(wrap01(t) * SAMPLES) % SAMPLES];
        const e = monzaPitLaneEdges(afterSFAt(t));
        const lat = (e.right - e.left > 0.05 ? e.right : hwAt(t) + KERB_WIDTH + APRON_WIDTH) + SKIRT_WIDTH;
        return fastTerrainY(f.pos.x + f.right.x * lat, f.pos.z + f.right.z * lat) - f.pos.y - 2.0;
      },
      frames,
    }),
    skirtMat,
  );
  skirtRight.name = 'monza_skirt_right';
  group.add(skirtRight);

  // ---- 3. PIT LANE RIBBON, CONCRETE BOX APRON, DIVIDER, PIT WALL & TRICOLOUR CAP (RIGHT / +1 SIDE)
  const pitRibbonMesh = new THREE.Mesh(
    buildRibbonGeometry(curve, {
      samples: SAMPLES,
      lengthM: length,
      uvLenM: 18,
      latLeft: (t) => {
        const e = monzaPitLaneEdges(afterSFAt(t));
        return e.right - e.left > 0.05 ? Math.min(e.left, hwAt(t)) : hwAt(t);
      },
      latRight: (t) => {
        const e = monzaPitLaneEdges(afterSFAt(t));
        return e.right - e.left > 0.05 ? e.right : hwAt(t);
      },
      yLeft: () => PIT_Y - 0.02,
      yRight: () => PIT_Y,
      skip: (t) => !inPitLaneZone(t),
      frames,
    }),
    pitAsphaltMat,
  );
  pitRibbonMesh.name = 'monza_pit_lane';
  group.add(pitRibbonMesh);

  // Light concrete working apron along the 11 garages (lat 16.4 -> box-lane edge)
  const pitApronMesh = new THREE.Mesh(
    buildRibbonGeometry(curve, {
      samples: SAMPLES,
      lengthM: length,
      uvLenM: 12,
      latLeft: () => PIT_APRON_START,
      latRight: (t) => monzaPitLaneEdges(afterSFAt(t)).right,
      yLeft: () => PIT_Y + 0.012,
      yRight: () => PIT_Y + 0.012,
      skip: (t) => {
        const e = monzaPitLaneEdges(afterSFAt(t));
        return !(e.right - e.left > 0.05 && e.right >= 17.4);
      },
      frames,
    }),
    apronMat,
  );
  pitApronMesh.name = 'monza_pit_apron';
  group.add(pitApronMesh);

  // Pit white fast-lane / box-lane divider stripe (lat 16.05..16.35)
  const pitDivider = new THREE.Mesh(
    buildRibbonGeometry(curve, {
      samples: SAMPLES,
      lengthM: length,
      uvLenM: 10,
      latLeft: () => 16.05,
      latRight: () => 16.35,
      yLeft: () => PIT_Y + 0.022,
      yRight: () => PIT_Y + 0.022,
      skip: (t) => {
        const e = monzaPitLaneEdges(afterSFAt(t));
        return !(e.right - e.left > 0.05 && e.right >= 17);
      },
      frames,
    }),
    lineMat,
  );
  pitDivider.name = 'monza_pit_divider';
  group.add(pitDivider);

  // Solid pit wall (lat +7.0, half 0.35, top 1.12) + Italian red cap along the garages
  const pitWallMesh = new THREE.Mesh(
    buildSolidWallGeometry(frames, PIT_WALL_LAT, PIT_WALL_HALF, PIT_WALL_TOP, 2.0, inPitWallZone),
    concreteMat,
  );
  pitWallMesh.name = 'monza_pit_wall';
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
    italRedMat,
  );
  pitWallCap.name = 'monza_pit_wall_cap';
  group.add(pitWallCap);

  // ---- 4. START / FINISH LINE, 22 GRID BOXES & START GANTRY (SF_T = 0.06)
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
  sfLine.name = 'monza_sf_line';
  group.add(sfLine);

  // 22 Starting Grid Boxes behind S/F (pole on LEFT = -lat)
  const gridBarGeo = new THREE.PlaneGeometry(2.5, 0.25);
  gridBarGeo.rotateX(-Math.PI / 2);
  const gridInst = new THREE.InstancedMesh(gridBarGeo, lineMat, 22);
  gridInst.name = 'monza_grid_boxes';
  for (let i = 0; i < 22; i++) {
    const gt = wrap01(SF_T - (16 + i * 8) / length);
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

  // Start Gantry: legs at lat -8.4 & +6.25 (clear of 5.75 m track + 6.75 m pit corridor), beam +7.6 m
  const gantry = new THREE.Group();
  gantry.name = 'monza_start_gantry';
  const gantryLatL = -8.4;
  const gantryLatR = 6.25;
  const gantrySpan = gantryLatR - gantryLatL;
  const gantryMid = (gantryLatL + gantryLatR) * 0.5;
  gantry.position.set(
    sfFrame.pos.x + sfFrame.right.x * gantryMid,
    sfFrame.pos.y,
    sfFrame.pos.z + sfFrame.right.z * gantryMid,
  );
  gantry.rotation.y = sfYaw;

  const gantryPillarGeo = new THREE.BoxGeometry(0.6, 8.6, 0.6);
  for (const sx of [-gantrySpan * 0.5, gantrySpan * 0.5]) {
    const leg = new THREE.Mesh(gantryPillarGeo, steelMat);
    leg.position.set(sx, 4.3, 0);
    gantry.add(leg);
  }
  const gantryBeam = new THREE.Mesh(new THREE.BoxGeometry(gantrySpan + 1.2, 1.5, 1.4), darkConcreteMat);
  gantryBeam.position.set(0, 7.6, 0);
  gantry.add(gantryBeam);

  const gantryBannerTex = makeBannerTexture('AUTODROMO NAZIONALE MONZA', '#111827', '#f8fafc', '#009246');
  const gantryBannerMat = new THREE.MeshBasicMaterial({ map: gantryBannerTex });
  for (const dir of [-1, 1]) {
    const gantryBanner = new THREE.Mesh(new THREE.PlaneGeometry(gantrySpan - 1.6, 1.3), gantryBannerMat);
    gantryBanner.position.set(0, 7.6, dir * 0.76);
    gantryBanner.rotation.y = dir > 0 ? 0 : Math.PI;
    gantry.add(gantryBanner);
  }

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

  // ---- 5. PALAZZINA BOX — 229.4 m MONZA PIT BUILDING (OSM 34404652, front facade at lat +27.8 m)
  const palFrame = sampleTrackFrame(curve, tAtAfterSF(PAL_CENTER_AFTERSF));
  const palGroup = new THREE.Group();
  palGroup.name = 'monza_palazzina_box';
  palGroup.position.set(
    palFrame.pos.x + palFrame.right.x * PAL_GROUP_LAT,
    palFrame.pos.y,
    palFrame.pos.z + palFrame.right.z * PAL_GROUP_LAT,
  );
  // Local +Z -> tan (forward), local +X -> -right = TOWARD track / pit lane
  palGroup.rotation.y = Math.atan2(palFrame.tan.x, palFrame.tan.z);
  const palFrontX = PAL_DEPTH * 0.5; // 12.7 m local => lat 27.8 m
  const palPlinthDrop = 12.0;

  const palPlinth = new THREE.Mesh(
    new THREE.BoxGeometry(PAL_DEPTH, palPlinthDrop, PAL_LEN),
    darkConcreteMat,
  );
  palPlinth.position.set(0, -palPlinthDrop * 0.5 + 0.1, 0);
  palGroup.add(palPlinth);

  // Ground-floor garage block (5.6 m tall), front set back behind real V4-02 recessed garage bays.
  const BAY_FACADE_X = palFrontX; // 12.7 local => lat +27.8 m
  const BAY_DEPTH = 7.5;
  const BAY_HEIGHT = 4.0;
  const WALL_HEIGHT = 5.6;
  const GARAGE_FACADE_LAT = PAL_FRONT_LAT; // 27.8 m
  const lowerBackFrontX = BAY_FACADE_X - BAY_DEPTH - 0.15;
  const palGroundBack = new THREE.Mesh(
    new THREE.BoxGeometry(lowerBackFrontX + BAY_FACADE_X, WALL_HEIGHT, PAL_LEN),
    concreteMat,
  );
  palGroundBack.position.set((lowerBackFrontX - BAY_FACADE_X) * 0.5, WALL_HEIGHT * 0.5, 0);
  palGroup.add(palGroundBack);

  // Upper white hospitality / Paddock Club block (recessed 1.5 m behind facade terrace)
  const palUpper = new THREE.Mesh(
    new THREE.BoxGeometry(PAL_DEPTH - 2.2, 8.6, PAL_LEN - 3),
    roofWhiteMat,
  );
  palUpper.position.set(-0.4, 9.9, 0);
  palGroup.add(palUpper);

  // Continuous glass curtain wall facing pit lane
  const palGlass = new THREE.Mesh(new THREE.PlaneGeometry(PAL_LEN - 14, 6.8), glassMat);
  palGlass.rotation.y = Math.PI / 2;
  palGlass.position.set(PAL_DEPTH * 0.5 - 1.5 + 0.06, 9.9, 0);
  palGroup.add(palGlass);

  // Flush white canopy at the top of the ground floor (spans 11.2..12.7 local, flush with facade)
  const palCanopy = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.55, PAL_LEN + 1.2), roofWhiteMat);
  palCanopy.position.set(palFrontX - 0.75, 5.85, 0);
  palGroup.add(palCanopy);

  // Wide cantilevered white roof slab (D+2 / LEN+2.4) at y = 14.95 m + green/white/red tricolour fascia
  const palRoof = new THREE.Mesh(new THREE.BoxGeometry(PAL_DEPTH + 2, 0.85, PAL_LEN + 2.4), roofWhiteMat);
  palRoof.position.set(0.35, 14.95, 0);
  palGroup.add(palRoof);

  const fasciaGeo = new THREE.BoxGeometry(0.16, 0.25, PAL_LEN + 2.7);
  const fasciaGreen = new THREE.Mesh(fasciaGeo, italGreenMat);
  fasciaGreen.position.set(palFrontX + 1.42, 14.66, 0);
  palGroup.add(fasciaGreen);
  const fasciaWhite = new THREE.Mesh(fasciaGeo, italWhiteMat);
  fasciaWhite.position.set(palFrontX + 1.42, 14.95, 0);
  palGroup.add(fasciaWhite);
  const fasciaRed = new THREE.Mesh(fasciaGeo, italRedMat);
  fasciaRed.position.set(palFrontX + 1.42, 15.24, 0);
  palGroup.add(fasciaRed);

  // Rooftop Race Control / Media penthouse near the S/F end
  const palPenthouse = new THREE.Mesh(new THREE.BoxGeometry(11, 4.4, 46), darkConcreteMat);
  palPenthouse.position.set(-1.5, 17.575, 20);
  palGroup.add(palPenthouse);
  const palPenthouseGlass = new THREE.Mesh(new THREE.PlaneGeometry(42, 2.8), glassMat);
  palPenthouseGlass.rotation.y = Math.PI / 2;
  palPenthouseGlass.position.set(4.06, 17.8, 20);
  palGroup.add(palPenthouseGlass);

  // Rooftop branding banners facing the main straight / Tribuna Centrale
  const palSignA = new THREE.Mesh(
    new THREE.PlaneGeometry(96, 4.4),
    new THREE.MeshBasicMaterial({
      map: makeBannerTexture('AUTODROMO NAZIONALE MONZA · ITALIAN GP 2026', '#0f172a', '#ffffff', '#009246'),
      side: THREE.DoubleSide,
    }),
  );
  palSignA.rotation.y = Math.PI / 2;
  palSignA.position.set(13.6, 17.9, -55);
  palGroup.add(palSignA);

  const palSignB = new THREE.Mesh(
    new THREE.PlaneGeometry(84, 4.4),
    new THREE.MeshBasicMaterial({
      map: makeBannerTexture('MONZA · TEMPIO DELLA VELOCITA', '#0f172a', '#ffffff', '#ce2b37'),
      side: THREE.DoubleSide,
    }),
  );
  palSignB.rotation.y = Math.PI / 2;
  palSignB.position.set(13.6, 17.9, 70);
  palGroup.add(palSignB);

  // The pit road is not level: floors, walls and roof lines follow it so every garage door meets its pit box
  const pitFloorY = makePitFloorProfile(
    curve,
    palGroup.position,
    palGroup.rotation.y,
    PAL_FRONT_LAT,
    tAtAfterSF(PAL_CENTER_AFTERSF) - (PAL_LEN * 0.5 + 15) / length,
    tAtAfterSF(PAL_CENTER_AFTERSF) + (PAL_LEN * 0.5 + 15) / length,
  );
  drapeAlongPitRoad(palGroup.children, palGroup, pitFloorY);

  // 11 team pit boxes + shared V4-02 garage bay row (recessed interiors, gantry, tyre racks, telemetry)
  const teamBoxes: Record<string, number> = {};
  const bayStep = 19.6;
  const bayZ: number[] = [];
  DEFAULT_GARAGE_TEAMS.forEach((team, idx) => {
    const zLocal = -((DEFAULT_GARAGE_TEAMS.length - 1) * bayStep) * 0.5 + idx * bayStep;
    bayZ.push(zLocal);
    teamBoxes[team.code] = tAtAfterSF(PAL_CENTER_AFTERSF + zLocal);
  });
  const garageRow = buildTeamGarageBays({
    teams: DEFAULT_GARAGE_TEAMS,
    bayZ,
    bayWidth: 16.0,
    bayDepth: BAY_DEPTH,
    bayHeight: BAY_HEIGHT,
    wallHeight: WALL_HEIGHT,
    rowMinZ: -PAL_LEN * 0.5,
    rowMaxZ: PAL_LEN * 0.5,
    boxLaneDistance: GARAGE_FACADE_LAT - MONZA_PIT_BOX_LAT,
    floorY: pitFloorY,
    stallSpanM: GARAGE_BAY_SPAN_M,
    nameplateWidth: 17.2,
    facadeColor: 0xdbe0e6,
    namePrefix: 'monza_pit',
  });
  garageRow.position.x = BAY_FACADE_X - 0.18;
  palGroup.add(garageRow);

  // Paddock concrete service slab + team trucks behind the Palazzina (outside all corridors)
  const palPaddockSlab = new THREE.Mesh(new THREE.BoxGeometry(34, 1.4, 270), paddockMat);
  palPaddockSlab.position.set(-PAL_DEPTH * 0.5 - 17, -2.0, 0);
  palGroup.add(palPaddockSlab);
  const truckGeo = new THREE.BoxGeometry(3.4, 4.0, 14.5);
  const truckMats = [italWhiteMat, darkConcreteMat, italRedMat, italGreenMat];
  const palCos = Math.cos(palGroup.rotation.y);
  const palSin = Math.sin(palGroup.rotation.y);
  for (let i = 0; i < 12; i++) {
    const lz = -110 + i * 20.5;
    const lx = -PAL_DEPTH * 0.5 - 9 - (i % 2) * 13;
    const wx = palGroup.position.x + lx * palCos + lz * palSin;
    const wz = palGroup.position.z - lx * palSin + lz * palCos;
    if (!clearance.isPointClear(wx, wz, 14)) continue;
    const truck = new THREE.Mesh(truckGeo, truckMats[i % truckMats.length]);
    truck.position.set(lx, 0.7, lz);
    palGroup.add(truck);
  }
  group.add(palGroup);

  // ---- 6. 91.5 m HOSPITALITY BUILDING — WHITE BARREL VAULT (OSM 194458105, front facade at lat +24.2 m)
  const hospFrame = sampleTrackFrame(curve, tAtAfterSF(HOSP_CENTER_AFTERSF));
  const hospGroup = new THREE.Group();
  hospGroup.name = 'monza_hospitality_building';
  hospGroup.position.set(
    hospFrame.pos.x + hospFrame.right.x * HOSP_GROUP_LAT,
    hospFrame.pos.y,
    hospFrame.pos.z + hospFrame.right.z * HOSP_GROUP_LAT,
  );
  hospGroup.rotation.y = Math.atan2(hospFrame.tan.x, hospFrame.tan.z);
  const hospFrontX = HOSP_DEPTH * 0.5; // 14.65 m local => lat 24.2 m (1.45 m clear of pit corridor)
  const hospPlinthDrop = 12.0;

  const hospPlinth = new THREE.Mesh(
    new THREE.BoxGeometry(HOSP_DEPTH, hospPlinthDrop, HOSP_LEN),
    darkConcreteMat,
  );
  hospPlinth.position.set(0, -hospPlinthDrop * 0.5 + 0.1, 0);
  hospGroup.add(hospPlinth);

  const hospBody = new THREE.Mesh(new THREE.BoxGeometry(HOSP_DEPTH, 6.2, HOSP_LEN), concreteMat);
  hospBody.position.set(0, 3.1, 0);
  hospGroup.add(hospBody);

  // White barrel-vault half-cylinder roof (radius = D/2 = 14.65 m, squashed to 0.62 => +9.08 m rise)
  const vaultGeo = new THREE.CylinderGeometry(
    HOSP_DEPTH * 0.5,
    HOSP_DEPTH * 0.5,
    HOSP_LEN,
    20,
    1,
    false,
    0,
    Math.PI,
  );
  vaultGeo.rotateX(-Math.PI / 2);
  vaultGeo.rotateZ(Math.PI / 2);
  vaultGeo.scale(1, 0.62, 1);
  const hospVault = new THREE.Mesh(
    vaultGeo,
    new THREE.MeshLambertMaterial({ color: 0xf4f6f9, side: THREE.DoubleSide }),
  );
  hospVault.position.set(0, 6.2, 0);
  hospGroup.add(hospVault);

  // Full-width glass front facing pit lane
  const hospGlass = new THREE.Mesh(new THREE.PlaneGeometry(HOSP_LEN - 12, 4.0), glassMat);
  hospGlass.rotation.y = Math.PI / 2;
  hospGlass.position.set(hospFrontX + 0.06, 2.55, 0);
  hospGroup.add(hospGlass);

  const hospBanner = new THREE.Mesh(
    new THREE.PlaneGeometry(70, 1.25),
    new THREE.MeshBasicMaterial({
      map: makeBannerTexture('MONZA HOSPITALITY · PADDOCK CLUB', '#0f172a', '#ffffff', '#ce2b37'),
      side: THREE.DoubleSide,
    }),
  );
  hospBanner.rotation.y = Math.PI / 2;
  hospBanner.position.set(hospFrontX + 0.1, 5.45, 0);
  hospGroup.add(hospBanner);
  group.add(hospGroup);

  // ---- 7. 31 REAL OSM GRANDSTANDS (AUTO-PUSHED CLEAR OF TRACK + PIT CORRIDORS)
  interface PlacedStandBox {
    cx: number;
    cz: number;
    yaw: number;
    w: number;
    d: number;
  }
  const standBoxes: PlacedStandBox[] = [];
  const standMats = {
    concrete: concreteMat,
    roof: roofWhiteMat,
    steel: steelMat,
    accentPrimary: italRedMat,
    accentSecondary: italGreenMat,
  };
  const openRoofMats = {
    concrete: concreteMat,
    roof: darkConcreteMat,
    steel: steelMat,
    accentPrimary: italGreenMat,
    accentSecondary: italRedMat,
  };
  const roofedRe = /Centrale|Laterale|Prima Variante|Vedano|Piscina|Alta Velocit/i;
  for (let gi = 0; gi < MONZA_GRANDSTANDS.length; gi++) {
    const gs = MONZA_GRANDSTANDS[gi];
    const pushed = clearance.pushBoxClear(gs.x, gs.z, gs.yaw, gs.width, gs.depth, -gs.nx, -gs.nz, 6.0, 55);
    if (!pushed.ok) continue;
    const baseY = fastTerrainY(pushed.x, pushed.z);
    const standY = Math.max(baseY + 0.5, gs.trackY - 0.5);
    const plinthDrop = Math.max(3.5, standY - baseY + 3.0);
    let h: number;
    if (/Centrale/i.test(gs.name)) h = 22;
    else if (/Laterale Destra/i.test(gs.name)) h = 20;
    else if (/Laterale Sinistra/i.test(gs.name)) h = 19;
    else if (/Prima Variante/i.test(gs.name)) h = 16;
    else h = THREE.MathUtils.clamp(10.5 + 0.28 * gs.depth, 11, 16);
    const st = createGrandstand(
      gs.width,
      gs.depth,
      h,
      crowdMat,
      roofedRe.test(gs.name) ? standMats : openRoofMats,
      plinthDrop,
    );
    const slug = gs.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'stand';
    st.name = `monza_gs_${gi}_${slug}`;
    st.position.set(pushed.x, standY, pushed.z);
    st.rotation.y = gs.yaw;
    group.add(st);
    standBoxes.push({ cx: pushed.x, cz: pushed.z, yaw: gs.yaw, w: gs.width, d: gs.depth });
  }

  // ---- 8. OVERHEAD BRIDGES (2 REAL OSM FOOTBRIDGES + ICONIC 1922 OLD-OVAL OVERPASS)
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
    for (const dir of [-1, 1]) {
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(span - 2, 1.9), bMat);
      sign.position.set(0, 8.3, dir * (deckW * 0.5 + 0.06));
      sign.rotation.y = dir > 0 ? 0 : Math.PI;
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

  // Real Monza pedestrian footbridge before Variante Ascari (OSM 194458113 at afterSF 4132 m)
  addOverheadBridge(
    'monza_footbridge_ascari',
    4132,
    -15.9,
    15.5,
    3.8,
    'AUTODROMO NAZIONALE MONZA · 1922',
    '#009246',
  );
  // Real Monza pedestrian footbridge on the back straight (OSM 194458112 at afterSF 4425 m)
  addOverheadBridge(
    'monza_footbridge_backstraight',
    4425,
    -17.1,
    15.2,
    3.8,
    'ITALIAN GP · TEMPIO DELLA VELOCITA',
    '#ce2b37',
  );

  // 8b. ICONIC 1922 SOPRAELEVATA OLD-OVAL OVERPASS crossing the GP track at afterSF 3300 m
  {
    const f = sampleTrackFrame(curve, tAtAfterSF(3300));
    const latL = -9.2;
    const latR = 17.6;
    const span = latR - latL; // 26.8 m
    const midLat = (latL + latR) * 0.5; // +4.2 m
    const bg = new THREE.Group();
    bg.name = 'monza_old_oval_overpass';
    bg.position.set(f.pos.x + f.right.x * midLat, f.pos.y, f.pos.z + f.right.z * midLat);
    bg.rotation.y = Math.atan2(f.tan.x, f.tan.z);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(span, 1.5, 10.2), concreteMat);
    deck.position.set(0, 8.0, 0);
    bg.add(deck);
    // Solid concrete parapets
    const parapetGeo = new THREE.BoxGeometry(span, 0.75, 0.55);
    for (const sz of [-4.83, 4.83]) {
      const parapet = new THREE.Mesh(parapetGeo, darkConcreteMat);
      parapet.position.set(0, 9.125, sz);
      bg.add(parapet);
    }
    // Vintage 1922 banner facing both directions along the GP track
    const oTex = makeBannerTexture('AUTODROMO NAZIONALE MONZA · 1922', '#0f172a', '#ffffff', '#009246');
    const oMat = new THREE.MeshBasicMaterial({ map: oTex });
    for (const dir of [-1, 1]) {
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(span - 1.6, 1.25), oMat);
      sign.position.set(0, 8.0, dir * 5.16);
      sign.rotation.y = dir > 0 ? 0 : Math.PI;
      bg.add(sign);
    }
    // Piers at lat -8.5 and +16.5 (local x = lat - midLat), top at deck bottom 7.25
    const pierGeo = new THREE.BoxGeometry(1.7, 15.5, 2.0);
    for (const latP of [-8.5, 16.5]) {
      const pier = new THREE.Mesh(pierGeo, darkConcreteMat);
      pier.position.set(latP - midLat, -0.5, 0);
      bg.add(pier);
    }
    // West abutment block (lat center -10.9 m)
    const abutment = new THREE.Mesh(new THREE.BoxGeometry(4.8, 12.0, 10.8), concreteMat);
    abutment.position.set(-10.9 - midLat, 1.25, 0);
    bg.add(abutment);
    group.add(bg);
  }

  // 8c. 1922 SOPRAELEVATA OLD-OVAL BANKING (CHUNKED <= 3 SEGMENTS + PER-CHUNK BBOX CLEARANCE TEST)
  const ovalTileMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const ovalStationsAll: { x: number; z: number }[] = [];
  const buildOvalChunkGeometry = (
    stations: readonly { x: number; z: number; nx: number; nz: number; base: number; h: number }[],
    a: number,
    b: number,
  ): THREE.BufferGeometry => {
    const n = b - a + 1;
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const ringCols: [number, number, number][] = [
      [0.30, 0.32, 0.30], // outer base shadow
      [0.56, 0.58, 0.53], // weathered concrete bank crest
      [0.40, 0.46, 0.37], // moss-covered inner crest
      [0.26, 0.29, 0.26], // inner base shadow
    ];
    const halfW = 7.4;
    for (let i = a; i <= b; i++) {
      const s = stations[i];
      const pts: [number, number, number][] = [
        [s.nx * halfW, s.base - 0.6, s.nz * halfW],
        [s.nx * (halfW - 1.6), s.base + s.h, s.nz * (halfW - 1.6)],
        [-s.nx * (halfW - 0.9), s.base + s.h * 0.34 + 0.3, -s.nz * (halfW - 0.9)],
        [-s.nx * halfW, s.base - 0.6, -s.nz * halfW],
      ];
      for (let k = 0; k < 4; k++) {
        pos.push(s.x + pts[k][0], pts[k][1], s.z + pts[k][2]);
        const c = ringCols[k];
        col.push(c[0], c[1], c[2]);
      }
    }
    for (let i = 0; i < n - 1; i++) {
      const r0 = i * 4;
      const r1 = (i + 1) * 4;
      for (let k = 0; k < 3; k++) {
        idx.push(r0 + k, r1 + k, r1 + k + 1, r0 + k, r1 + k + 1, r0 + k + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  };
  const ovalChunkSafe = (geo: THREE.BufferGeometry): boolean => {
    const p = geo.getAttribute('position');
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      if (clearance.clearanceAt(x, z) < 2.0) return false;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const sx = Math.max(1, Math.ceil((maxX - minX) / 6));
    const sz = Math.max(1, Math.ceil((maxZ - minZ) / 6));
    for (let ix = 0; ix <= sx; ix++) {
      for (let iz = 0; iz <= sz; iz++) {
        const x = minX + ((maxX - minX) * ix) / sx;
        const z = minZ + ((maxZ - minZ) * iz) / sz;
        if (clearance.clearanceAt(x, z) < 2.0) return false;
      }
    }
    return true;
  };
  let ovalMeshCount = 0;
  MONZA_OLD_OVAL.forEach((way, wayIdx) => {
    if (way.id === '34404729') return; // GP overpass itself (built above as monza_old_oval_overpass)
    const nm = way.name.toLowerCase();
    const h = nm.includes('sopraelevata') ? 8.2 : nm.includes('rettilineo') ? 6.0 : nm.includes('raccordo') ? 4.8 : 4.6;
    const dense: { x: number; z: number }[] = [];
    for (let i = 0; i < way.pts.length - 1; i++) {
      const [x0, z0] = way.pts[i];
      const [x1, z1] = way.pts[i + 1];
      const segLen = Math.hypot(x1 - x0, z1 - z0);
      const steps = Math.max(1, Math.ceil(segLen / 9.5));
      for (let k = 0; k < steps; k++) {
        const fr = k / steps;
        dense.push({ x: x0 + (x1 - x0) * fr, z: z0 + (z1 - z0) * fr });
      }
    }
    const lastPt = way.pts[way.pts.length - 1];
    dense.push({ x: lastPt[0], z: lastPt[1] });
    if (dense.length < 2) return;
    const stations = dense.map((pt, i) => {
      const p0 = dense[Math.max(0, i - 1)];
      const p1 = dense[Math.min(dense.length - 1, i + 1)];
      let tx = p1.x - p0.x;
      let tz = p1.z - p0.z;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
      return { x: pt.x, z: pt.z, nx: -tz, nz: tx, base: fastTerrainY(pt.x, pt.z), h };
    });
    for (const s of stations) ovalStationsAll.push({ x: s.x, z: s.z });
    const emit = (a: number, b: number): void => {
      if (b <= a) return;
      if (b - a > 3) {
        const mid = (a + b) >> 1;
        emit(a, mid);
        emit(mid, b);
        return;
      }
      const geo = buildOvalChunkGeometry(stations, a, b);
      if (!ovalChunkSafe(geo)) {
        if (b - a > 1) {
          const mid = (a + b) >> 1;
          emit(a, mid);
          emit(mid, b);
        }
        return;
      }
      const m = new THREE.Mesh(geo, ovalTileMat);
      m.name = `monza_old_oval_${wayIdx}_${ovalMeshCount++}`;
      group.add(m);
    };
    emit(0, stations.length - 1);
  });

  // ---- 9. BRIANZA PARK WOODLAND (INSTANCED, OSM FOREST POLYGONS, ZERO INTRUSIONS!)
  const rng = mulberry32(202615);
  const treeList: { x: number; y: number; z: number; s: number }[] = [];
  // Spatial hash (12 m cells) over old-oval stations for O(1) 10 m exclusion tests
  const ovalGrid = new Map<number, { x: number; z: number }[]>();
  for (let i = 0; i < ovalStationsAll.length; i++) {
    const p = ovalStationsAll[i];
    const key = Math.floor(p.x / 12) * 100000 + Math.floor(p.z / 12);
    const bucket = ovalGrid.get(key);
    if (bucket) bucket.push(p);
    else ovalGrid.set(key, [p]);
  }
  const pointInPoly = (x: number, z: number, pts: readonly (readonly [number, number])[]): boolean => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i][0];
      const zi = pts[i][1];
      const xj = pts[j][0];
      const zj = pts[j][1];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    }
    return inside;
  };
  const tryAddTree = (x: number, z: number, minClear = 18.0) => {
    // Main straight / pit complex / Palazzina Box / Hospitality / paddock clear zone
    if (x > -600 && x < -485 && z > 220 && z < 670) return;
    // Grandstands (boxes inflated 5 m, inverse rotation)
    for (let i = 0; i < standBoxes.length; i++) {
      const sb = standBoxes[i];
      const dx = x - sb.cx;
      const dz = z - sb.cz;
      const c = Math.cos(sb.yaw);
      const s = Math.sin(sb.yaw);
      const lx = dx * c - dz * s;
      const lz = dx * s + dz * c;
      if (Math.abs(lx) < sb.w * 0.5 + 5 && Math.abs(lz) < sb.d * 0.5 + 5) return;
    }
    // 1922 old-oval banking / overpass footprint (10 m exclusion around densified stations)
    const gx = Math.floor(x / 12);
    const gz = Math.floor(z / 12);
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const bucket = ovalGrid.get((gx + ox) * 100000 + (gz + oz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const dx = x - bucket[i].x;
          const dz = z - bucket[i].z;
          if (dx * dx + dz * dz < 100) return;
        }
      }
    }
    if (!clearance.isPointClear(x, z, minClear)) return;
    treeList.push({ x, y: fastTerrainY(x, z), z, s: 0.82 + rng() * 0.95 });
  };
  // Scatter inside real OSM forest / woodland polygons (want ~= area / 1350 m2, max 62 / polygon)
  const FOREST_TREE_CAP = 660;
  for (const forest of MONZA_FORESTS) {
    if (treeList.length >= FOREST_TREE_CAP) break;
    const pts = forest.pts;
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
    const want = Math.min(62, Math.max(2, Math.round(forest.area / 1350)));
    let added = 0;
    const attempts = want * 7;
    for (let a = 0; a < attempts && added < want && treeList.length < FOREST_TREE_CAP; a++) {
      const x = minX + rng() * (maxX - minX);
      const z = minZ + rng() * (maxZ - minZ);
      if (!pointInPoly(x, z, pts)) continue;
      const before = treeList.length;
      tryAddTree(x, z, 16.5);
      if (treeList.length > before) added++;
    }
  }
  // Park perimeter & infield copses (900 attempts, total cap 960)
  for (let a = 0; a < 900 && treeList.length < 960; a++) {
    const x = (rng() - 0.5) * 2700;
    const z = (rng() - 0.5) * 2800;
    tryAddTree(x, z, 19.0);
  }

  const trunkGeo = new THREE.CylinderGeometry(0.3, 0.52, 4.6, 5);
  const canopyGeo = new THREE.DodecahedronGeometry(3.9, 0);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x5c422c });
  const canopyMat = new THREE.MeshLambertMaterial({ color: 0x356228 });
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeList.length);
  trunkInst.name = 'monza_tree_trunks';
  const canopyInst = new THREE.InstancedMesh(canopyGeo, canopyMat, treeList.length);
  canopyInst.name = 'monza_tree_canopies';
  const treeCol = new THREE.Color();
  treeList.forEach((tr, idx) => {
    dummy.position.set(tr.x, tr.y + 2.1 * tr.s, tr.z);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.set(tr.s, tr.s, tr.s);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(tr.x, tr.y + 5.8 * tr.s, tr.z);
    dummy.scale.set(tr.s * 1.14, tr.s * 0.9, tr.s * 1.14);
    dummy.updateMatrix();
    canopyInst.setMatrixAt(idx, dummy.matrix);

    const v = 0.76 + rng() * 0.4;
    treeCol.setRGB(0.22 * v, 0.45 * v, 0.16 * v);
    canopyInst.setColorAt(idx, treeCol);
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  canopyInst.instanceMatrix.needsUpdate = true;
  if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
  group.add(trunkInst, canopyInst);

  // ---- 10. SAFETY BARRIERS (INSTANCED, SKIPPING PIT LANE RIGHT SIDE!)
  const barrierSteps = 500;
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
  const redBarrierInst = new THREE.InstancedMesh(barrierGeo, italRedMat, redBarriers.length);
  redBarrierInst.name = 'monza_barriers_red';
  redBarriers.forEach((b, idx) => {
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(0, b.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    redBarrierInst.setMatrixAt(idx, dummy.matrix);
  });
  redBarrierInst.instanceMatrix.needsUpdate = true;
  group.add(redBarrierInst);

  const whtBarrierInst = new THREE.InstancedMesh(barrierGeo, italWhiteMat, whtBarriers.length);
  whtBarrierInst.name = 'monza_barriers_white';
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
    150: new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(150, '#ce2b37'), side: THREE.DoubleSide }),
    100: new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(100, '#ce2b37'), side: THREE.DoubleSide }),
    50: new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(50, '#ce2b37'), side: THREE.DoubleSide }),
  };
  // [turnApexAfterSF, side (-1=left, +1=right)]
  const brakingZones: readonly [number, -1 | 1][] = [
    [618, -1],  // T1 Variante Rettifilo 1
    [1845, 1],  // T4 Variante Roggia 1
    [2232, -1], // T6 Lesmo 1
    [2577, -1], // T7 Lesmo 2
    [3652, 1],  // T9 Variante Ascari 1
    [3763, -1], // T10 Variante Ascari 2
    [4839, -1], // T11 Curva Parabolica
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
      board.name = `monza_brake_${apexM}_${distM}`;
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
  poleInst.name = 'monza_floodlight_poles';
  const glowGeo = new THREE.PlaneGeometry(5.5, 5.5);
  const glowMat = new THREE.MeshBasicMaterial({
    map: makeFloodlightGlowTexture(),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const glowInst = new THREE.InstancedMesh(glowGeo, glowMat, poleCoords.length);
  glowInst.name = 'monza_floodlight_glows';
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

  // ---- 13. MINIMAP & 10 BROADCAST CAMERAS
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
    camAt(0, -34, 95, 24, 42),      // Cam 1: Main Straight / Start Gantry / Palazzina Box
    camAt(618, -42, -32, 26, 44),   // Cam 2: T1-T2 Variante Rettifilo
    camAt(1128, 46, -26, 26, 44),   // Cam 3: T3 Curva Grande
    camAt(1866, 44, -22, 22, 44),   // Cam 4: T4-T5 Variante Roggia
    camAt(2232, -42, -20, 24, 44),  // Cam 5: T6-T7 Lesmo 1 & 2
    camAt(3300, -44, -24, 26, 44),  // Cam 6: T8 Serraglio & 1922 Old-Oval Overpass
    camAt(3708, 46, -18, 22, 44),   // Cam 7: T9-T10 Variante Ascari
    camAt(4400, 42, -20, 24, 44),   // Cam 8: Back Straight / Footbridge
    camAt(4839, -46, -20, 28, 46),  // Cam 9: T11 Curva Parabolica
    camAt(5450, -38, 60, 26, 44),   // Cam 10: Main Straight / Pit Entry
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

  const pitEdgeLeftAt = (t: number): number => monzaPitLaneEdgeAt(afterSFAt(t), false);
  const pitEdgeRightAt = (t: number): number => monzaPitLaneEdgeAt(afterSFAt(t), true);

  return {
    group,
    curve,
    length,
    halfWidth: MONZA_HALF_WIDTH,
    kerbWidth: KERB_WIDTH,
    getHalfWidthAt,
    minimapPoints,
    pitLaneInfo: {
      entryT,
      wallStartT,
      wallEndT,
      exitT,
      fastLaneOffset: MONZA_PIT_FAST_LAT,
      boxLaneOffset: MONZA_PIT_BOX_LAT,
      speedLimitStartT: 0.98853,
      speedLimitEndT: 0.0662,
      garageBayOffset: GARAGE_FACADE_LAT + 0.8,
      garageBaySpanM: GARAGE_BAY_SPAN_M,
      laneStartT: entryT,
      laneEndT: exitT,
    scParkT: tAtAfterSF(25), // >= 14 m of full-width pit road ahead of the parked Safety Car
      pitInnerLat: 7.0,
      pitOuterLat: 27.0,
      pitEdgeLeftAt,
      pitEdgeRightAt,
      teamBoxes,
      teamColors: { ...DEFAULT_TEAM_COLORS },
    },
    broadcastCams,
    circuitLabel: 'ITALIAN GP',
    setStartLights,
    setTrackWetness,
    getTargetSpeedKmh,
    getCurvatureAt,
    getIdealLaneAt,
    isStraightAt,
  };
}
