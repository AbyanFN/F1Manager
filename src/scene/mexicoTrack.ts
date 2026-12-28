import * as THREE from 'three';
import type { BahrainTrack, BroadcastCam, PitLaneInfo } from './bahrainTrack';
import { buildMexicoTrackProfile } from '../sim/mexicoGeometry';
import {
  MEXICO_APRON_WIDTH as APRON_WIDTH,
  MEXICO_BOXES,
  MEXICO_DOME,
  MEXICO_FINISH_LINE_T,
  MEXICO_FLAG,
  MEXICO_GRID,
  MEXICO_GROUND_Y as GROUND_Y,
  MEXICO_HARPELU,
  MEXICO_KERB_WIDTH as KERB_WIDTH,
  MEXICO_PALILLO,
  MEXICO_PIT,
  MEXICO_SF_T as SF_T,
  MEXICO_STADIUM,
  MEXICO_STANDS,
  MEXICO_TREES,
} from './mexicoSite';
import {
  buildRibbonGeometry,
  buildTeamGarageBays,
  canvasTex,
  createGrandstand,
  createTaperedPitRibbonEdges,
  createTrackClearanceHelper,
  DEFAULT_GARAGE_TEAMS,
  DEFAULT_TEAM_COLORS,
  GARAGE_BAY_SPAN_M,
  indexedVertexNormals,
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
  type RibbonOptions,
  type TrackFrame,
} from './trackShared';

/**
 * Autódromo Hermanos Rodríguez — R20 Mexico City GP 3D scene.
 *
 * Built from scratch/track-pipeline/site-mexico.ts (OSM + satellite projection, see
 * scratch/mexico/RESEARCH.md). Track frame, widths, elevation and speed envelope come 1:1 from
 * src/sim/mexicoGeometry.ts. The circuit is clockwise; the pit lane is on the RIGHT (+lat) from
 * t = 0.9511 (T17 exit) along the main straight to t = 0.1385 (after T1), 80 km/h limit, 11 garages
 * under the straight Paddock building (OSM 377679570, rel -236.05..+67.31 m along the start line).
 *
 * Approximations are documented next to the geometry they concern (Paddock massing depth/back,
 * Palacio de los Deportes position digitised from the satellite overlay, grandstand depths/heights,
 * stadium bowl ring derived from the OSM stand footprint, elevation from mexicoGeometry).
 */
const SAMPLES = 1400;
const FAST_LAT = MEXICO_PIT.fastLat;
const BOX_LAT = MEXICO_PIT.boxLat;
const GARAGE_OPEN = MEXICO_PIT.garageOpeningStart; // 21.0 m: garage facade / opening plane
const PIT_INNER = MEXICO_PIT.asphaltInnerLat; // 10.0 m
const PIT_OUTER = MEXICO_PIT.asphaltOuterLat; // 20.75 m
const WALL_IN = MEXICO_PIT.wallInnerLat;
const WALL_OUT = MEXICO_PIT.wallOuterLat;
const UP = new THREE.Vector3(0, 1, 0);
const wrap = (t: number) => ((t % 1) + 1) % 1;
const at = (d: number) => (((SF_T + d / L_REF) % 1) + 1) % 1;
const ease = THREE.MathUtils.smoothstep;
const yawOf = (f: TrackFrame) => Math.atan2(f.tan.x, f.tan.z);
const offset = (f: TrackFrame, r: number, y = 0, d = 0) =>
  f.pos.clone().addScaledVector(f.right, r).addScaledVector(f.tan, d).addScaledVector(UP, y);

// Track length is filled from the profile at build time (4304 m); kept in a module-level binding so
// the small distance helpers can be used inside nested builders.
let L_REF = 4304;
// The circuit profile (spline sampling, widths, speed envelope) is static data: build it once when the
// module loads so repeated scene constructions / rebuilds do not re-run the geometry pipeline.
const MEXICO_PROFILE = buildMexicoTrackProfile();
const meters = (t: number) => (((t - SF_T + 1.5) % 1) - 0.5) * L_REF;
const inArc = (a: number, b: number, t: number) => wrap(t - a) < wrap(b - a);
const pitZone = (t: number) => inArc(MEXICO_PIT.entryT, MEXICO_PIT.exitT, t);

type RibbonOpts = Omit<RibbonOptions, 'samples' | 'lengthM' | 'uvLenM' | 'frames' | 'tMin' | 'tMax'>;

// Static, read-only track data shared by every scene instance (plain JS/typed arrays only — no
// Three.js resources, so nothing here is affected by disposeObjectTree on circuit swap).
const FRAMES: readonly TrackFrame[] = Array.from({ length: SAMPLES }, (_, i) =>
  sampleTrackFrame(MEXICO_PROFILE.curve, i / SAMPLES),
);
const WIDTHS: readonly number[] = FRAMES.map((_, i) => MEXICO_PROFILE.getHalfWidthAt(i / SAMPLES));

// ---- pit lane geometry: the lane is a lateral offset of the track frame on the RIGHT (+lat). Its
// asphalt corridor is bounded by the tapered pit-lane edges (10.0..20.75 m along the boxes, hugging
// hw+0.05..hw+0.85 outside the opening / closing tapers), matching pitLaneInfo.pitEdgeLeft/RightAt.
const PIT_EDGES = createTaperedPitRibbonEdges(
  MEXICO_PIT.entryT,
  MEXICO_PIT.exitT,
  PIT_INNER,
  PIT_OUTER,
  (t: number) => MEXICO_PROFILE.getHalfWidthAt(t),
  MEXICO_PIT.openFrac,
  MEXICO_PIT.closeFrac,
);
const PIT_ENTRY_D = MEXICO_PIT.entryRelM;
const PIT_EXIT_D = MEXICO_PIT.exitRelM;
/** Track elevation at lap fraction t (from the shared 1400-sample frame table). */
const trackYAt = (t: number) => FRAMES[Math.round(wrap(t) * SAMPLES) % SAMPLES].pos.y;
/** Delta below the track frame to reach GROUND_Y (buildRibbonGeometry adds y to frame pos.y). */
const groundDelta = (t: number, depth = 0.4) => GROUND_Y - depth - trackYAt(t);
/**
 * Lateral offset (m, + = right / pit side) of the pit fast-lane centreline from the track centreline.
 * The lane peels off the right side at the pit entry and rejoins at the exit over 48 m blends, so
 * samplePitFrame is continuous with the race-track frame at both ends of the pit arc.
 */
const pitLaneLat = (d: number) =>
  d <= PIT_ENTRY_D || d >= PIT_EXIT_D
    ? 0
    : FAST_LAT * (ease(d, PIT_ENTRY_D, PIT_ENTRY_D + 48) - ease(d, PIT_EXIT_D - 48, PIT_EXIT_D));
/** World point of the pit fast-lane centreline at official distance d from the start line. */
const pitLanePoint = (d: number, out: THREE.Vector3) => {
  const f = sampleTrackFrame(MEXICO_PROFILE.curve, at(d));
  return out.copy(f.pos).addScaledVector(f.right, pitLaneLat(d));
};

const CLEAR = createTrackClearanceHelper(
  MEXICO_PROFILE.curve,
  MEXICO_PROFILE.getHalfWidthAt,
  KERB_WIDTH,
  { entryT: MEXICO_PIT.entryT, exitT: MEXICO_PIT.exitT, fastLat: FAST_LAT, boxLat: BOX_LAT },
  SAMPLES,
  FRAMES,
);

interface StaticRibbonSet {
  asphalt: THREE.BufferGeometry;
  runoff: THREE.BufferGeometry[];
  verge: THREE.BufferGeometry[];
  kerbs: THREE.BufferGeometry[];
  pitPad: THREE.BufferGeometry[];
  pitPadSkirt: THREE.BufferGeometry[];
  pitFill: THREE.BufferGeometry[];
  pitRoad: THREE.BufferGeometry[];
  pitShoulder: THREE.BufferGeometry[];
  pitWallInner: THREE.BufferGeometry[];
  pitWallOuter: THREE.BufferGeometry[];
  pitWallTop: THREE.BufferGeometry[];
}

/**
 * All road / kerb / pit ribbon geometry depends only on the static circuit profile. Build it once
 * at module load and hand each scene its own `clone()` (fresh BufferGeometries so disposal on
 * circuit swap stays safe), instead of re-sampling 1400 frames through ~35 ribbons on every build.
 */
function buildStaticRibbonSet(): StaticRibbonSet {
  const curve = MEXICO_PROFILE.curve;
  const length = MEXICO_PROFILE.length;
  const hw = (t: number) => MEXICO_PROFILE.getHalfWidthAt(t);
  const profile = MEXICO_PROFILE;
  const base = { samples: SAMPLES, lengthM: length, frames: FRAMES };
  const range = (uvLenM: number, opts: RibbonOpts, tMin: number, tMax: number) =>
    buildRibbonGeometry(curve, { ...base, uvLenM, ...opts, tMin, tMax });
  const full = (uvLenM: number, opts: RibbonOpts) => buildRibbonGeometry(curve, { ...base, uvLenM, ...opts });
  const arc = (uvLenM: number, opts: RibbonOpts, a: number, b: number) => {
    if (a < b) return [range(uvLenM, opts, a, b)];
    return [range(uvLenM, opts, a, 1), range(uvLenM, opts, 0, b)];
  };

  const set: StaticRibbonSet = {
    asphalt: full(14, { latLeft: (t) => -hw(t), latRight: (t) => hw(t) }),
    runoff: [],
    verge: [],
    kerbs: [],
    pitPad: [],
    pitPadSkirt: [],
    pitFill: [],
    pitRoad: [],
    pitShoulder: [],
    pitWallInner: [],
    pitWallOuter: [],
    pitWallTop: [],
  };

  const kerbActive = (t: number, side: number) =>
    profile.getCurvatureAt(t) * side < 0 && profile.getTargetSpeedKmh(t) < 215 && !(side > 0 && pitZone(t));
  /** Contiguous sample runs (midpoint grid) where `pred` holds, merged across the 0/1 seam. */
  const cyclicRuns = (pred: (t: number) => boolean): { a: number; b: number }[] => {
    const act: boolean[] = [];
    for (let i = 0; i < SAMPLES; i++) act.push(pred((i + 0.5) / SAMPLES));
    const firstOff = act.indexOf(false);
    if (firstOff < 0) return [{ a: 0, b: 1 }];
    const runs: { a: number; b: number }[] = [];
    let start = -1;
    for (let k = 0; k <= SAMPLES; k++) {
      const i = (firstOff + k) % SAMPLES;
      const on = k < SAMPLES && act[i];
      if (on && start < 0) start = i;
      // a run ends when the next sample (cyclic) is off, or when the scan finishes
      const nextOn = k < SAMPLES && act[(i + 1) % SAMPLES];
      if (on && !nextOn) {
        const a = start / SAMPLES;
        const b = (i + 1) / SAMPLES; // b = 1 means the run ends at the seam
        runs.push({ a, b });
        start = -1;
      }
    }
    // merge a run ending at the seam with one starting at 0
    const atEnd = runs.find((r) => r.b >= 1);
    const atStart = runs.find((r) => r.a === 0);
    if (atEnd && atStart && atEnd !== atStart) {
      const merged = { a: atEnd.a, b: atStart.b };
      return [merged, ...runs.filter((r) => r !== atEnd && r !== atStart)];
    }
    return runs;
  };

  for (const side of [-1, 1]) {
    // Mexican green-white-red painted run-off apron: its inner 0.24 m is part of the white
    // track-limit line (the texture's outer 8.6 % on both u edges is patched white per scene).
    // The right-hand apron stops at the pit entry and resumes after the pit exit (single arc).
    const apronOpts: RibbonOpts = {
      latLeft: (t) => (side < 0 ? -(hw(t) + APRON_WIDTH) : hw(t) - 0.24),
      latRight: (t) => (side < 0 ? -(hw(t) - 0.24) : hw(t) + APRON_WIDTH),
      yLeft: () => 0.012,
      yRight: () => 0.012,
      skip: (t) => side > 0 && pitZone(t),
      flatUpNormals: true,
    };
    if (side < 0) set.runoff.push(full(9, apronOpts));
    else set.runoff.push(...arc(9, apronOpts, MEXICO_PIT.exitT, MEXICO_PIT.entryT));
    // turf embankment sloping to the former-lakebed ground (no floating ribbons)
    const vergeOpts: RibbonOpts = {
      latLeft: (t) => (side < 0 ? -(hw(t) + APRON_WIDTH + 3.2) : hw(t) + APRON_WIDTH),
      latRight: (t) => (side < 0 ? -(hw(t) + APRON_WIDTH) : hw(t) + APRON_WIDTH + 3.2),
      yLeft: () => (side < 0 ? GROUND_Y - 0.15 : 0),
      yRight: () => (side < 0 ? 0 : GROUND_Y - 0.15),
      skip: (t) => side > 0 && pitZone(t),
      skipUpCheck: true,
    };
    if (side < 0) set.verge.push(full(8, vergeOpts));
    else set.verge.push(...arc(8, vergeOpts, MEXICO_PIT.exitT, MEXICO_PIT.entryT));
    // kerbs only on the inside of corners where the speed envelope is below ~215 km/h; each contiguous
    // corner run is built as its own short ribbon instead of a full-lap strip with null triangles.
    const kerbOpts: RibbonOpts = {
      latLeft: (t) => (side < 0 ? -(hw(t) + KERB_WIDTH) : hw(t)),
      latRight: (t) => (side < 0 ? -hw(t) : hw(t) + KERB_WIDTH),
      yLeft: () => (side < 0 ? 0.07 : 0.03),
      yRight: () => (side < 0 ? 0.03 : 0.07),
      skip: (t) => !kerbActive(t, side),
    };
    for (const run of cyclicRuns((t) => kerbActive(t, side))) set.kerbs.push(...arc(3.1, kerbOpts, run.a, run.b));
  }

  // ---- pit lane ribbons: offset ribbons of the track frame on the right (+lat), bounded by the
  // tapered pit-lane edges (PIT_EDGES). arc() splits the entryT..exitT span safely across the t = 0
  // seam. All y values are deltas added to the track frame height unless noted (groundDelta).
  const edgeL = PIT_EDGES.leftAt;
  const edgeR = PIT_EDGES.rightAt;
  const eT = MEXICO_PIT.entryT;
  const xT = MEXICO_PIT.exitT;
  const padRight = GARAGE_OPEN + 0.22; // 21.22 m: garage opening edge + 0.22 m
  const padLeft = (t: number) => Math.min(edgeR(t) - 0.02, WALL_OUT);
  const shoulderL = (t: number) => Math.max(edgeR(t) + 0.02, padRight + 0.02);
  // concrete pad under the pit lane & garages (y = -0.02) with vertical skirts to the ground
  set.pitPad.push(
    ...arc(10, { latLeft: padLeft, latRight: () => padRight, yLeft: () => -0.02, yRight: () => -0.02, flatUpNormals: true }, eT, xT),
  );
  set.pitPadSkirt.push(
    ...arc(8, { latLeft: padLeft, latRight: padLeft, yLeft: (t) => groundDelta(t, 0.4), yRight: () => -0.02, skipUpCheck: true }, eT, xT),
    ...arc(8, { latLeft: () => padRight, latRight: () => padRight, yLeft: (t) => groundDelta(t, 0.4), yRight: () => -0.02, skipUpCheck: true }, eT, xT),
  );
  // gore between the race-track edge and the pit-road inner edge (only where the lanes have split)
  set.pitFill.push(
    ...arc(
      8,
      {
        latLeft: (t) => hw(t) - 0.03,
        latRight: (t) => edgeL(t) + 0.06,
        yLeft: () => 0.004,
        yRight: () => 0.004,
        skip: (t) => edgeL(t) <= hw(t) + 0.08,
        flatUpNormals: true,
      },
      eT,
      xT,
    ),
  );
  // pit road tarmac (fast lane + working lane up to the garage face), elevation-following
  set.pitRoad.push(...arc(14, { latLeft: edgeL, latRight: edgeR, yLeft: () => 0.022, yRight: () => 0.022, flatUpNormals: true }, eT, xT));
  // grass shoulder outside the pit road beyond the Paddock building ends (closes the gap to the ground)
  set.pitShoulder.push(
    ...arc(
      8,
      {
        latLeft: shoulderL,
        latRight: (t) => shoulderL(t) + 2.7,
        yLeft: () => 0,
        yRight: (t) => groundDelta(t, 0.4),
        skip: (t) => {
          const d = meters(t);
          return d > MEXICO_BOXES.startRel && d < MEXICO_BOXES.endRel;
        },
        skipUpCheck: true,
      },
      eT,
      xT,
    ),
  );
  // pit wall (inner face, outer face, top) on the track side of the pit lane, 7.5..9.75 m lateral
  const wsT = MEXICO_PIT.wallStartT;
  const weT = MEXICO_PIT.wallEndT;
  set.pitWallInner.push(...arc(24, { latLeft: () => WALL_IN, latRight: () => WALL_IN, yLeft: () => -0.06, yRight: () => 1.0, skipUpCheck: true }, wsT, weT));
  set.pitWallOuter.push(...arc(24, { latLeft: () => WALL_OUT, latRight: () => WALL_OUT, yLeft: () => -0.06, yRight: () => 1.0, skipUpCheck: true }, wsT, weT));
  set.pitWallTop.push(...arc(8, { latLeft: () => WALL_IN - 0.05, latRight: () => WALL_OUT + 0.05, yLeft: () => 1.02, yRight: () => 1.02, flatUpNormals: true }, wsT, weT));
  return set;
}

const STATIC_RIBBONS = buildStaticRibbonSet();

type Item = [x: number, y: number, z: number, w: number, h: number, d: number, color: number, yaw?: number];

/** Builds an elliptical ring band (roof, seating tier, facade) around a landmark centre. */
function ringBand(
  cx: number,
  cz: number,
  rx: number,
  rz: number,
  baseY: number,
  a: number,
  b: number,
  segs: number,
  profile: readonly (readonly [number, number])[],
  uvAlongDiv = 40,
): THREE.BufferGeometry {
  const P = profile.length;
  const n = segs + 1;
  const pos = new Float32Array(n * P * 3);
  const uv = new Float32Array(n * P * 2);
  const idx: number[] = [];
  let s = 0;
  let px = 0;
  let pz = 0;
  for (let i = 0; i < n; i++) {
    const th = a + ((b - a) * i) / segs;
    const ex = cx + rx * Math.cos(th);
    const ez = cz + rz * Math.sin(th);
    if (i > 0) s += Math.hypot(ex - px, ez - pz);
    px = ex;
    pz = ez;
    for (let j = 0; j < P; j++) {
      const dr = profile[j][0];
      const dy = profile[j][1];
      const k = i * P + j;
      pos[k * 3] = cx + (rx + dr) * Math.cos(th);
      pos[k * 3 + 1] = baseY + dy;
      pos[k * 3 + 2] = cz + (rz + dr) * Math.sin(th);
      uv[k * 2] = s / uvAlongDiv;
      uv[k * 2 + 1] = j / (P - 1);
    }
  }
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < P - 1; j++) {
      const p00 = i * P + j;
      const p10 = (i + 1) * P + j;
      const p01 = i * P + j + 1;
      const p11 = (i + 1) * P + j + 1;
      idx.push(p00, p10, p11, p00, p11, p01);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.setAttribute('normal', new THREE.BufferAttribute(indexedVertexNormals(pos, idx), 3));
  return geo;
}

/** Mexican flag canvas (green / white / red vertical thirds with a simplified coat of arms). */
function makeMexicanFlagTexture(): THREE.CanvasTexture {
  return canvasTex(
    512,
    320,
    (ctx) => {
      ctx.scale(4 / 3, 4 / 3); // drawing coordinates are authored in a 384 x 240 space
      ctx.fillStyle = '#006847';
      ctx.fillRect(0, 0, 128, 240);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(128, 0, 128, 240);
      ctx.fillStyle = '#ce1126';
      ctx.fillRect(256, 0, 128, 240);
      // Simplified eagle on a nopal: brown body, green wreath, gold beak accent.
      ctx.fillStyle = '#5a3d1e';
      ctx.beginPath();
      ctx.ellipse(192, 126, 24, 16, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(172, 116);
      ctx.quadraticCurveTo(150, 88, 164, 76);
      ctx.quadraticCurveTo(180, 94, 188, 110);
      ctx.fill();
      // snake in beak
      ctx.strokeStyle = '#4c6b2f';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(214, 118);
      ctx.quadraticCurveTo(236, 128, 226, 146);
      ctx.stroke();
      // nopal
      ctx.fillStyle = '#2f6b3a';
      ctx.beginPath();
      ctx.ellipse(192, 156, 30, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(176, 148, 8, 13, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(208, 148, 8, 13, 0.4, 0, Math.PI * 2);
      ctx.fill();
      // oak / laurel wreath
      ctx.strokeStyle = '#3b7a3e';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(192, 132, 46, 0.25, Math.PI - 0.25);
      ctx.stroke();
      ctx.fillStyle = '#8a6421';
      ctx.fillRect(186, 176, 12, 6);
    },
    { repeat: false },
  );
}

export function createMexicoTrack(): BahrainTrack {
  const profile = MEXICO_PROFILE;
  const { curve, length, getHalfWidthAt: hw } = profile;
  L_REF = length;
  const group = new THREE.Group();
  group.name = 'Autódromo Hermanos Rodríguez';
  const visualsUpdaters: ((dt: number) => void)[] = [];

  // ---- shared frames & helpers (static per circuit; built once at module load)
  const frames = FRAMES;
  const widths = WIDTHS;
  const pit = buildPit();
  const clear = CLEAR;
  const unit = new THREE.BoxGeometry();
  const matte = (color: number, side: THREE.Side = THREE.FrontSide) => new THREE.MeshLambertMaterial({ color, side });
  const items: Item[] = [];
  const place = (p: THREE.Vector3, w: number, h: number, d: number, color: number, yaw = 0) =>
    items.push([p.x, p.y, p.z, w, h, d, color, yaw]);
  const mesh = (name: string, geometry: THREE.BufferGeometry, material: THREE.Material) => {
    const m = new THREE.Mesh(geometry, material);
    m.name = name;
    group.add(m);
    return m;
  };
  const batch = (name: string, data: Item[], geo: THREE.BufferGeometry = unit, mat: THREE.Material = matte(0xffffff)) => {
    const m = new THREE.InstancedMesh(geo, mat, data.length);
    const colors = new Map<number, THREE.Color>();
    const v = m.instanceMatrix.array;
    for (let i = 0; i < data.length; i++) {
      const [x, y, z, w, h, d, tint, yaw] = data[i];
      const c = yaw ? Math.cos(yaw) : 1;
      const s = yaw ? Math.sin(yaw) : 0;
      const j = i * 16;
      v[j] = c * w;
      v[j + 2] = -s * w;
      v[j + 5] = h;
      v[j + 8] = s * d;
      v[j + 10] = c * d;
      v[j + 12] = x;
      v[j + 13] = y;
      v[j + 14] = z;
      v[j + 15] = 1;
      let tc = colors.get(tint);
      if (!tc) {
        tc = new THREE.Color(tint);
        colors.set(tint, tc);
      }
      m.setColorAt(i, tc);
    }
    m.name = name;
    group.add(m);
    return m;
  };
  const board = (name: string, map: THREE.Texture, p: THREE.Vector3, yaw: number, w: number, hgt: number) => {
    const m = mesh(name, new THREE.PlaneGeometry(w, hgt), new THREE.MeshBasicMaterial({ map }));
    m.rotation.y = yaw;
    m.position.copy(p);
    return m;
  };
  const handFrame = (t: number) => sampleTrackFrame(curve, t);

  function buildPit(): PitLaneInfo {
    // Fast-lane centreline = track frame shifted right by pitLaneLat(d) (blends over 48 m at the
    // entry and exit). Outside the entry..exit pit arc a car is still on the race track, so the
    // official curve frame is used (continuous with the lane at both ends: laneLat = 0 there).
    const pa = new THREE.Vector3();
    const pb = new THREE.Vector3();
    const samplePitFrame = (t: number, point: THREE.Vector3, tangent: THREE.Vector3) => {
      const d = meters(t);
      if (d <= PIT_ENTRY_D || d >= PIT_EXIT_D) {
        curve.getPointAt(t, point);
        curve.getTangentAt(t, tangent);
        return;
      }
      pitLanePoint(d, point);
      pitLanePoint(Math.max(PIT_ENTRY_D, d - 0.5), pa);
      pitLanePoint(Math.min(PIT_EXIT_D, d + 0.5), pb);
      tangent.subVectors(pb, pa).normalize();
    };
    const teamBoxes: Record<string, number> = {};
    for (const [i, code] of MEXICO_BOXES.teamOrder.split(',').entries()) {
      teamBoxes[code] = at(MEXICO_PIT.teamBoxD[i]);
    }
    return {
      entryT: MEXICO_PIT.entryT,
      exitT: MEXICO_PIT.exitT,
      wallStartT: MEXICO_PIT.wallStartT,
      wallEndT: MEXICO_PIT.wallEndT,
      fastLaneOffset: FAST_LAT,
      boxLaneOffset: BOX_LAT,
      // Bay facade at lat 21.0 m (garage opening plane), bays recessed 8.5 m to lat 29.5 m:
      // stall centre 4 m inside the recess. raceScene treats it as garageBayLane (5 m deeper than the box).
      garageBayOffset: GARAGE_OPEN + 4.0,
      garageBaySpanM: GARAGE_BAY_SPAN_M,
      approachSpeedKmh: 150,
      speedLimitKmh: 80,
      speedLimitStartT: MEXICO_PIT.speedLimitStartT,
      speedLimitEndT: MEXICO_PIT.speedLimitEndT,
      laneStartT: MEXICO_PIT.entryT,
      laneEndT: MEXICO_PIT.exitT,
      pitInnerLat: PIT_INNER,
      pitOuterLat: PIT_OUTER,
      // Tapered pit-lane asphalt edges: 10.0 .. 20.75 m along the boxes, easing to hw+0.05 / hw+0.85
      // in the entry (first 7.5 %) and exit (last 14 %) tapers.
      pitEdgeLeftAt: PIT_EDGES.leftAt,
      pitEdgeRightAt: PIT_EDGES.rightAt,
      scParkT: MEXICO_PIT.scParkT,
      scParkLane: MEXICO_PIT.scParkLane,
      redQueueAnchorT: MEXICO_PIT.redQueueAnchorT,
      teamBoxes,
      teamColors: { ...DEFAULT_TEAM_COLORS },
      samplePitFrame,
    };
  }

  // ================================================================ ground
  const groundTex = makeGroundTexture('#6d7d4e', 'rgba(160,176,100,0.11)', 'rgba(34,52,26,0.12)');
  groundTex.repeat.set(64, 64);
  const ground = mesh(
    'mexico_ground',
    new THREE.PlaneGeometry(15000, 15000),
    new THREE.MeshLambertMaterial({ map: groundTex, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = GROUND_Y;

  // ================================================================ materials
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: makeAsphaltTexture('#2e3136', 0.085),
    roughness: 0.84,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const pitAsphaltMat = new THREE.MeshStandardMaterial({
    map: makeAsphaltTexture('#55565b', 0.07),
    roughness: 0.84,
    metalness: 0.03,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const paint = new THREE.MeshBasicMaterial({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const flatMat = (color: number) => new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });
  const concrete = matte(0xc5bfb2);
  const concreteDark = matte(0xa8a196);
  const steel = matte(0x4b525b);
  const roofMat = matte(0xdcd8cf);
  const accentGreen = matte(0x0b7a3e);
  const accentRed = matte(0xc8102e);
  const vertMat = (map: THREE.Texture) => new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide });
  // Every ribbon below is a fresh clone of the module-level static template (see buildStaticRibbonSet),
  // so each scene owns disposable geometry while sharing the expensive sampling work.
  const addRibbon = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material) => mesh(name, geo.clone(), mat);

  // ================================================================ race track
  addRibbon('mexico_asphalt', STATIC_RIBBONS.asphalt, asphaltMat);
  // Mexican green-white-red painted run-off apron. The texture's outer 8.6 % on both u edges is painted
  // white so the ribbon also carries the 0.24 m white track-limit line on its inner edge (no separate
  // edge-line ribbons needed: 2 fewer full-lap ribbons, and the right-hand line stops in the pit zone).
  const apronMat = vertMat(makeRunoffTexture('#0b7a3e', '#c8102e', '#f5f6f8', '#6d854e', '#c4a978'));
  const apronCanvas = (apronMat.map as THREE.CanvasTexture).image as HTMLCanvasElement | undefined;
  const apronCtx = apronCanvas?.getContext?.('2d');
  if (apronCtx) {
    apronCtx.fillStyle = '#f5f6f8';
    apronCtx.fillRect(0, 0, 11, 64);
    apronCtx.fillRect(117, 0, 11, 64);
    (apronMat.map as THREE.CanvasTexture).needsUpdate = true;
  }
  const kerbMat = new THREE.MeshLambertMaterial({ map: makeKerbTexture('#d81e24', '#f5f6f8') });
  const greenMat = flatMat(0x60774a);
  for (const geo of STATIC_RIBBONS.runoff) addRibbon('painted_runoff', geo, apronMat);
  for (const geo of STATIC_RIBBONS.verge) addRibbon('verge', geo, greenMat);
  // kerbs: one short ribbon per contiguous corner run (speed envelope < 215 km/h, see builder)
  for (const geo of STATIC_RIBBONS.kerbs) addRibbon('kerbs', geo, kerbMat);

  // ---- guard rails (green / white / red alternating sections) following the apron edge
  const rail: Item[] = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < SAMPLES; i += 2) {
      const t0 = i / SAMPLES;
      if (side > 0 && pitZone(t0)) continue;
      const fa = frames[i];
      const fb = frames[(i + 2) % SAMPLES];
      const ra = side * (widths[i] + APRON_WIDTH + 0.9);
      const rb = side * (widths[(i + 2) % SAMPLES] + APRON_WIDTH + 0.9);
      const ax = fa.pos.x + fa.right.x * ra;
      const ay = fa.pos.y;
      const az = fa.pos.z + fa.right.z * ra;
      const bx = fb.pos.x + fb.right.x * rb;
      const by = fb.pos.y;
      const bz = fb.pos.z + fb.right.z * rb;
      const px = (ax + bx) / 2, py = (ay + by) / 2, pz = (az + bz) / 2;
      const yaw = Math.atan2(bx - ax, bz - az);
      const len = Math.hypot(bx - ax, bz - az) + 0.14;
      const baseY = GROUND_Y - 0.15;
      const top = py + 1.05;
      const h = top - baseY;
      const block = Math.floor(i / 14) % 3;
      const col = [0x0b7a3e, 0xf1efe9, 0xc8102e][block];
      rail.push([px, baseY + h / 2, pz, 0.55, h, len, col, yaw]);
      rail.push([px, py + 1.09, pz, 0.62, 0.1, len, 0x59635d, yaw]);
    }
  }
  batch('guard_rail', rail);

  // ================================================================ pit lane (right side)
  // Pit ribbons follow the official track frame shifted right by the pit-lane lateral profile (one
  // module-level template per surface; see buildStaticRibbonSet and pitLaneLat).
  // concrete pad under the pit lane & garages (y = -0.02) with vertical skirts to the ground
  for (const geo of STATIC_RIBBONS.pitPad) addRibbon('pit_pad', geo, concreteDark);
  const skirtMat = flatMat(0x9a9488);
  for (const geo of STATIC_RIBBONS.pitPadSkirt) addRibbon('pit_pad_skirt', geo, skirtMat);
  // gore between race track edge and pit fast lane
  for (const geo of STATIC_RIBBONS.pitFill) addRibbon('pit_fill', geo, concreteDark);
  // pit road tarmac (fast lane + working lane up to the garage face), elevation-following
  for (const geo of STATIC_RIBBONS.pitRoad) addRibbon('pit_road', geo, pitAsphaltMat);
  // grass shoulder outside the pit funnel ends (closes the gap to the ground)
  for (const geo of STATIC_RIBBONS.pitShoulder) addRibbon('pit_shoulder', geo, greenMat);

  // pit wall (inner face, outer face, top) with Mexican tricolour bands
  const wallTex = canvasTex(256, 512, (ctx) => {
    ctx.scale(2, 2); // authored in a 128 x 256 space
    ctx.fillStyle = '#ece9e1';
    ctx.fillRect(0, 0, 128, 256);
    ctx.fillStyle = '#0b7a3e';
    ctx.fillRect(0, 0, 128, 86);
    ctx.fillStyle = '#c8102e';
    ctx.fillRect(0, 170, 128, 86);
    ctx.fillStyle = 'rgba(0,0,0,.12)';
    ctx.fillRect(0, 84, 128, 4);
    ctx.fillRect(0, 166, 128, 4);
  });
  const wallMat = vertMat(wallTex);
  for (const geo of STATIC_RIBBONS.pitWallInner) addRibbon('pit_wall_inner', geo, wallMat);
  for (const geo of STATIC_RIBBONS.pitWallOuter) addRibbon('pit_wall_outer', geo, wallMat);
  for (const geo of STATIC_RIBBONS.pitWallTop) addRibbon('pit_wall_top', geo, concrete);
  // 11 team pit-wall stands with team colour band
  for (const [i, d] of MEXICO_PIT.teamBoxD.entries()) {
    const f = handFrame(at(d));
    const code = MEXICO_BOXES.teamOrder.split(',')[i];
    const teamColor = DEFAULT_TEAM_COLORS[code] ?? 0xe9e7e0;
    place(offset(f, (WALL_IN + WALL_OUT) / 2, 1.55), 1.0, 0.9, 6.0, 0x23262c, yawOf(f));
    place(offset(f, (WALL_IN + WALL_OUT) / 2, 2.1), 1.08, 0.32, 6.2, teamColor, yawOf(f));
    place(offset(f, (WALL_IN + WALL_OUT) / 2, 2.62), 1.3, 0.12, 6.6, 0xe9e7e0, yawOf(f));
  }

  // ================================================================ pit building (straight Paddock ribbon, 11 garages)
  const sf = handFrame(SF_T);
  const pitYaw = yawOf(sf);
  const pitPoint = (d: number, r: number, y = 0) => offset(sf, r, y, d);
  const BLD = MEXICO_BOXES;
  // The pit/paddock complex is the straight Paddock building (OSM way 377679570, name=Paddock,
  // roof indianred) on the right of the start-finish straight: its footprint projects on the
  // start-line frame to rel -236.05..+67.31 m (303.36 m long, centre -84.37 m). Modelled as a
  // straight ribbon along the track frame: garage podium lat 21..29.5 m (H 6.1) + main Paddock
  // Club mass lat 29.5..56.5 m (roof 12.35..12.8 m, 27 m deep: keeps the OSM back step 57.7..68.2 m
  // out of the model and leaves the Estadio GNP Seguros bowl clear). OSM 377679562 is NOT the pit
  // building: it is the curved south grandstand 'Estadio GNP Norte' (see the grandstand loop).
  const building = new THREE.Group();
  building.name = 'pitBuilding';
  building.userData = {
    center: BLD.center,
    centerT: BLD.centerT,
    length: BLD.length,
    depth: BLD.depth,
    front: BLD.front,
    back: BLD.back,
    startRel: BLD.startRel,
    endRel: BLD.endRel,
    startT: BLD.startT,
    endT: BLD.endT,
  };
  group.add(building);

  interface BSample { x: number; y: number; z: number; rx: number; rz: number; tx: number; tz: number; s: number; t: number; rel: number; }
  const bldSamples: BSample[] = [];
  {
    const spanT = wrap(BLD.endT - BLD.startT);
    const N = 260; // ~1.17 m spacing along the 303.36 m Paddock building
    let s = 0;
    for (let i = 0; i <= N; i++) {
      const t = wrap(BLD.startT + spanT * (i / N));
      const f = sampleTrackFrame(curve, t);
      const inv = 1 / (Math.hypot(f.tan.x, f.tan.z) || 1);
      const tx = f.tan.x * inv, tz = f.tan.z * inv;
      if (bldSamples.length) {
        const q = bldSamples[bldSamples.length - 1];
        s += Math.hypot(f.pos.x - q.x, f.pos.z - q.z);
      }
      bldSamples.push({ x: f.pos.x, y: f.pos.y, z: f.pos.z, rx: -tz, rz: tx, tx, tz, s, t, rel: meters(t) });
    }
  }
  // Textured facade strips: u = arc length (m / uvLen), v = across the strip (0 bottom .. 1 top).
  const bldPodiumTex = canvasTex(512, 128, (ctx) => {
    ctx.fillStyle = '#c8c0b1';
    ctx.fillRect(0, 0, 512, 128);
    for (let x = 0; x < 512; x += 64) {
      ctx.fillStyle = '#b4ac9d';
      ctx.fillRect(x, 0, 2, 128);
    }
    ctx.fillStyle = '#b4ac9d';
    ctx.fillRect(0, 70, 512, 2);
    ctx.fillStyle = '#9f988b';
    ctx.fillRect(0, 112, 512, 16);
    ctx.fillStyle = '#0b7a3e';
    ctx.fillRect(0, 14, 171, 8);
    ctx.fillStyle = '#f1efe9';
    ctx.fillRect(171, 14, 170, 8);
    ctx.fillStyle = '#c8102e';
    ctx.fillRect(341, 14, 171, 8);
    ctx.fillStyle = '#8f402d';
    ctx.fillRect(0, 0, 512, 14);
  });
  const bldGlassTex = canvasTex(256, 96, (ctx) => {
    ctx.fillStyle = '#22384a';
    ctx.fillRect(0, 0, 256, 96);
    const g = ctx.createLinearGradient(0, 0, 0, 96);
    g.addColorStop(0, 'rgba(160,200,230,0.28)');
    g.addColorStop(0.5, 'rgba(60,90,120,0.05)');
    g.addColorStop(1, 'rgba(10,18,28,0.35)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 96);
    ctx.fillStyle = '#d9d2c4';
    for (let x = 0; x < 256; x += 32) ctx.fillRect(x, 0, 3, 96);
    ctx.fillStyle = '#0b7a3e';
    ctx.fillRect(0, 0, 256, 8);
    ctx.fillStyle = '#c8102e';
    ctx.fillRect(0, 88, 256, 8);
  });
  const bldRoofTex = canvasTex(256, 256, (ctx) => {
    ctx.fillStyle = '#8f402d';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = 'rgba(60,24,14,0.28)';
    for (let y = 0; y < 256; y += 32) ctx.fillRect(0, y, 256, 2);
    for (let x = 0; x < 256; x += 64) ctx.fillRect(x, 0, 2, 256);
    ctx.fillStyle = 'rgba(255,220,190,0.08)';
    for (let y = 0; y < 256; y += 32) ctx.fillRect(0, y + 2, 256, 2);
  });
  const bldMat = (color: number) => new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });
  const bldBase = bldMat(0x9d968a);
  const bldWall = bldMat(0xc2baab);
  const bldCream = bldMat(0xe9e1cf);
  const bldTrim = bldMat(0x8f402d);
  const bldPodium = new THREE.MeshLambertMaterial({ map: bldPodiumTex, side: THREE.DoubleSide });
  const bldGlass = new THREE.MeshLambertMaterial({ map: bldGlassTex, side: THREE.DoubleSide });
  const bldRoof = new THREE.MeshLambertMaterial({ map: bldRoofTex, side: THREE.DoubleSide });
  const bldTerrace = bldMat(0xd6cfc0);

  interface BRail { lat: number | ((b: BSample) => number); y: number | ((b: BSample) => number); }
  const railLat = (r: BRail['lat'], b: BSample) => (typeof r === 'function' ? r(b) : r);
  const railY = (r: BRail['y'], b: BSample) => (typeof r === 'function' ? r(b) : b.y + r);
  /** Ribbon strip along bldSamples between two rails (both in track-frame lat / absolute y). */
  const bRibbon = (
    name: string,
    mat: THREE.Material,
    a: BRail,
    b: BRail,
    uvLen = 12,
    skip?: (i: number) => boolean,
  ): THREE.Mesh | null => {
    const n = bldSamples.length;
    const pos = new Float32Array(n * 6);
    const uv = new Float32Array(n * 4);
    const idx: number[] = [];
    for (let i = 0; i < n; i++) {
      const s = bldSamples[i];
      const la = railLat(a.lat, s);
      const lb = railLat(b.lat, s);
      pos[i * 6] = s.x + s.rx * la;
      pos[i * 6 + 1] = railY(a.y, s);
      pos[i * 6 + 2] = s.z + s.rz * la;
      pos[i * 6 + 3] = s.x + s.rx * lb;
      pos[i * 6 + 4] = railY(b.y, s);
      pos[i * 6 + 5] = s.z + s.rz * lb;
      uv[i * 4] = s.s / uvLen;
      uv[i * 4 + 1] = 0;
      uv[i * 4 + 2] = s.s / uvLen;
      uv[i * 4 + 3] = 1;
    }
    for (let i = 0; i < n - 1; i++) {
      if (skip && skip(i)) continue;
      const p = i * 2;
      idx.push(p, p + 1, p + 3, p, p + 3, p + 2);
    }
    if (idx.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.setAttribute('normal', new THREE.BufferAttribute(indexedVertexNormals(pos, idx), 3));
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    building.add(m);
    return m;
  };
  /** Vertical end cap at the first (end 0) or last (end 1) building sample. */
  const bCap = (name: string, mat: THREE.Material, end: 0 | 1, latA: number, latB: number, yBottom: (b: BSample) => number, topDy: number) => {
    const s = bldSamples[end === 0 ? 0 : bldSamples.length - 1];
    const yA = yBottom(s);
    const yB = s.y + topDy;
    const pos = new Float32Array([
      s.x + s.rx * latA, yA, s.z + s.rz * latA,
      s.x + s.rx * latB, yA, s.z + s.rz * latB,
      s.x + s.rx * latB, yB, s.z + s.rz * latB,
      s.x + s.rx * latA, yB, s.z + s.rz * latA,
    ]);
    const idx = [0, 1, 2, 0, 2, 3];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.setAttribute('normal', new THREE.BufferAttribute(indexedVertexNormals(pos, idx), 3));
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    building.add(m);
    return m;
  };
  const bGround = () => GROUND_Y - 0.4;

  // base skirt / plinth down to the lakebed ground
  bRibbon('pit_bld_plinth_front', bldBase, { lat: 20.82, y: bGround }, { lat: 20.82, y: 0.10 }, 12);
  bRibbon('pit_bld_plinth_back', bldBase, { lat: 56.62, y: bGround }, { lat: 56.62, y: 0.10 }, 12);
  bCap('pit_bld_cap_start', bldWall, 0, 20.7, 56.9, bGround, 12.8);
  bCap('pit_bld_cap_end', bldWall, 1, 20.7, 56.9, bGround, 12.8);

  // garage podium: solid front wall only before the garage row (rel < -224.1); the 11 recessed bays
  // + piers supplied by buildTeamGarageBays cover rel -224.1..-7.9 at the same lat 21 plane.
  bRibbon(
    'pit_bld_podium_front',
    bldPodium,
    { lat: 21.0, y: 0.05 },
    { lat: 21.0, y: 6.1 },
    16,
    (i) => (bldSamples[i].rel + bldSamples[i + 1].rel) * 0.5 > -224.1,
  );
  // core wall behind the garages / podium interior (closes the hollow podium)
  bRibbon('pit_bld_core', bldWall, { lat: 29.5, y: 0.05 }, { lat: 29.5, y: 6.42 }, 16);
  // podium roof terrace slab with an overhang toward the pit lane, terracotta fascia
  bRibbon('pit_bld_terrace', bldTerrace, { lat: 20.7, y: 6.42 }, { lat: 29.6, y: 6.42 }, 12);
  bRibbon('pit_bld_terrace_fascia', bldTrim, { lat: 20.7, y: 5.95 }, { lat: 20.7, y: 6.42 }, 12);
  // main Paddock Club mass: Paddock glazing band + upper cream band + back wall
  bRibbon('pit_bld_glazing', bldGlass, { lat: 29.5, y: 6.42 }, { lat: 29.5, y: 10.3 }, 12);
  bRibbon('pit_bld_balcony', bldCream, { lat: 29.4, y: 6.42 }, { lat: 29.4, y: 6.72 }, 12);
  bRibbon('pit_bld_upper', bldCream, { lat: 29.5, y: 10.3 }, { lat: 29.5, y: 12.35 }, 16);
  bRibbon('pit_bld_back', bldWall, { lat: 56.5, y: 0.10 }, { lat: 56.5, y: 12.35 }, 16);
  // terracotta roof slab (top + soffit + front fascia), overhanging the terrace by 0.8 m
  bRibbon('pit_bld_roof', bldRoof, { lat: 28.7, y: 12.8 }, { lat: 56.9, y: 12.8 }, 12);
  bRibbon('pit_bld_soffit', bldCream, { lat: 28.7, y: 12.35 }, { lat: 56.9, y: 12.35 }, 12);
  bRibbon('pit_bld_roof_fascia', bldTrim, { lat: 28.7, y: 12.35 }, { lat: 28.7, y: 12.8 }, 12);

  // rooftop plant units (instanced boxes, deterministic scatter along the roof)
  for (let i = 3; i < bldSamples.length; i += 7) {
    const s = bldSamples[i];
    const lat = 33 + ((i * 13) % 20);
    const w = 5 + ((i * 7) % 5);
    const d = 2.6 + ((i * 3) % 2) * 0.8;
    const hh = 1.1 + ((i * 5) % 3) * 0.45;
    items.push([s.x + s.rx * lat, s.y + 12.8 + hh / 2, s.z + s.rz * lat, w, hh, d, i % 2 ? 0xb7b3a9 : 0x8e949b, Math.atan2(s.tx, s.tz)]);
  }

  // 11 recessed team garage bays along the Paddock building (row frame: z = official rel metres,
  // +X toward the pit lane, +Z downstream; facade plane lat 21, recess 8.5 m deep to lat 29.5).
  const bayTan = new THREE.Vector3();
  const bayRight = new THREE.Vector3();
  const bayX = new THREE.Vector3();
  const order = BLD.teamOrder.split(',');
  const garageRow = buildTeamGarageBays({
    teams: order.map((code) => DEFAULT_GARAGE_TEAMS.find((t) => t.code === code)!),
    bayZ: MEXICO_PIT.teamBoxD,
    bayWidth: 16.2,
    bayDepth: BLD.garageDepth,
    bayHeight: 4.6,
    wallHeight: 6.1,
    rowMinZ: -224.1,
    rowMaxZ: -7.9,
    boxLaneDistance: BOX_LAT - GARAGE_OPEN,
    gantryReachM: 4.0,
    bayFrame: (z, out) => {
      const f = sampleTrackFrame(curve, at(z));
      const inv = 1 / (Math.hypot(f.tan.x, f.tan.z) || 1);
      bayTan.set(f.tan.x * inv, 0, f.tan.z * inv);
      bayRight.set(-bayTan.z, 0, bayTan.x);
      bayX.copy(bayRight).negate();
      out.makeBasis(bayX, UP, bayTan);
      return out.setPosition(
        f.pos.x + bayRight.x * GARAGE_OPEN,
        f.pos.y + 0.07,
        f.pos.z + bayRight.z * GARAGE_OPEN,
      );
    },
    stallSpanM: GARAGE_BAY_SPAN_M,
    namePrefix: 'mexico_pit',
  });
  group.add(garageRow);

  // fascia banners mounted on the main mass facade above the glazing, facing the track
  const venueBanner = makeBannerTexture('AUTÓDROMO HERMANOS RODRÍGUEZ', '#0b7a3e', '#ffffff', '#c8102e');
  const gpBanner = makeBannerTexture('MEXICO CITY GRAND PRIX', '#101820', '#ffffff', '#0b7a3e');
  const fasciaBoard = (rel: number, lat: number, dy: number, map: THREE.Texture, w: number, hgt: number, name: string) => {
    const f = sampleTrackFrame(curve, at(rel));
    const p = f.pos.clone().addScaledVector(f.right, lat);
    p.y = f.pos.y + dy;
    const m = board(name, map, p, Math.atan2(-f.right.x, -f.right.z), w, hgt);
    (m.material as THREE.MeshBasicMaterial).side = THREE.DoubleSide;
    return m;
  };
  fasciaBoard(-165, 29.3, 11.35, venueBanner, 62, 1.5, 'pit_fascia_sign');
  fasciaBoard(-85, 29.3, 11.35, gpBanner, 62, 1.5, 'pit_fascia_sign_2');

  // ================================================================ start line, grid & gantry
  const startLine = mesh('start_line', new THREE.PlaneGeometry(hw(SF_T) * 2, 0.35), paint);
  startLine.rotation.order = 'YXZ';
  startLine.rotation.set(-Math.PI / 2, pitYaw, 0);
  startLine.position.copy(pitPoint(0, 0, 0.036));
  // 20 grid slots between the painted finish/control line (-230 m) and the start line (0 m)
  for (let i = 0; i < MEXICO_GRID.count; i++) {
    const d = MEXICO_GRID.firstD - i * MEXICO_GRID.spacing;
    const side = i % 2 ? MEXICO_GRID.stagger : -MEXICO_GRID.stagger;
    place(pitPoint(d, side, 0.031), 2.75, 0.02, 0.17, 0xf6f6ed, pitYaw);
    for (const s of [-1, 1]) place(pitPoint(d - 1.3, side + s * 1.3, 0.031), 0.14, 0.02, 2.6, 0xf6f6ed, pitYaw);
  }
  // painted finish / control line (checkered) 230 m before the start line
  const finT = MEXICO_FINISH_LINE_T;
  const fin = handFrame(finT);
  const stripe = board('finish', makeCheckeredLineTexture(), offset(fin, 0, 0.036), 0, hw(finT) * 2, 1.3);
  stripe.rotation.order = 'YXZ';
  stripe.rotation.set(-Math.PI / 2, yawOf(fin), 0);
  // start-light gantry at the start line: posts on the pit wall (right) and on the apron (left)
  const lights: THREE.MeshBasicMaterial[] = [];
  const gLatL = -(hw(SF_T) + 2.0);
  const gLatR = (WALL_IN + WALL_OUT) / 2;
  const gBeamY = 8.2;
  const gantryItem = (p: THREE.Vector3, w: number, hgt: number, d: number, col: number): Item => [p.x, p.y, p.z, w, hgt, d, col, pitYaw];
  batch('start_gantry_frame', [
    gantryItem(pitPoint(0, gLatL, 4.0), 0.55, 8.8, 0.65, 0x2f3640),
    gantryItem(pitPoint(0, gLatR, 4.0), 0.6, 8.8, 0.7, 0xc8102e),
    gantryItem(pitPoint(0, (gLatL + gLatR) / 2, gBeamY), gLatR - gLatL + 0.6, 1.9, 0.9, 0x101820),
    gantryItem(pitPoint(0, 0, 6.55), 5.6, 1.35, 0.7, 0x141921),
  ]);
  board('start_gantry', gpBanner, pitPoint(-0.5, (gLatL + gLatR) / 2, gBeamY), pitYaw + Math.PI, Math.abs(gLatR - gLatL), 1.8);
  const lamp = new THREE.SphereGeometry(0.24, 10, 6);
  const lampXs = [-2.2, -1.1, 0, 1.1, 2.2];
  for (let i = 0; i < 5; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0x220808 });
    lights.push(mat);
    for (const y of [6.3, 6.85]) {
      const lens = mesh('start_lens', lamp, mat);
      lens.position.copy(pitPoint(-0.42, lampXs[i], y));
    }
  }

  // ================================================================ grandstands (13 from site data)
  const standMats = { concrete, roof: roofMat, steel, accentPrimary: accentGreen, accentSecondary: accentRed };
  const crowdMat = new THREE.MeshBasicMaterial({
    map: makeCrowdTexture(['#006847', '#ffffff', '#ce1126', '#f59e0b', '#2563eb', '#10b981', '#f97316']),
  });
  // 13 grandstands/bleachers from the OSM survey (first entries: Estadio GNP Norte 377679562 and
  // Estadio GNP Sur 1315400018; the pit complex OSM 377679570 is the separate Paddock building above).
  for (const s of MEXICO_STANDS) {
    const stand = createGrandstand(s.length, s.depth, s.height, crowdMat, standMats, 0.5);
    stand.name = 'stand_' + s.name;
    stand.position.set(s.x, GROUND_Y, s.z);
    stand.rotation.y = s.yaw;
    stand.userData = {
      oid: s.oid,
      kind: s.kind,
      side: s.side,
      t: s.t,
      relM: s.relM,
      lat: s.lat,
      length: s.length,
      depth: s.depth,
      frontGap: s.frontGap,
    };
    if (!s.covered) {
      // open bleachers: hide the roof slab and roof lip
      for (const child of stand.children) if (child.position.y > s.height * 0.86) child.visible = false;
    }
    group.add(stand);
  }

  // ================================================================ Estadio GNP Seguros (oval bowl, T12-T17)
  {
    const sg = new THREE.Group();
    sg.name = 'estadio_gnp_seguros';
    const [cx, cz] = MEXICO_STADIUM.center;
    const rx = MEXICO_STADIUM.rx;
    const rz = MEXICO_STADIUM.rz;
    const H = MEXICO_STADIUM.height;
    const segFor = (a: number, b: number) => Math.max(8, Math.round(((b - a) / (Math.PI * 2)) * 96));
    const addBand = (
      a: number,
      b: number,
      profile: readonly (readonly [number, number])[],
      mat: THREE.Material,
      uvAlongDiv = 40,
    ) => {
      const m = new THREE.Mesh(ringBand(cx, cz, rx, rz, 0, a, b, segFor(a, b), profile, uvAlongDiv), mat);
      sg.add(m);
      return m;
    };
    const crowdBand = new THREE.MeshBasicMaterial({ map: makeCrowdTexture(), side: THREE.DoubleSide });
    const facadeMat = matte(0xc9c0ae, THREE.DoubleSide);
    const creamBand = matte(0xefe6d2, THREE.DoubleSide);
    const chocolateBand = matte(0x97442f, THREE.DoubleSide);
    const roofBand = matte(0x8f402d, THREE.DoubleSide);
    for (const [a, b] of MEXICO_STADIUM.arcs) {
      // outer facade from ground to the roof ring (with terracotta band)
      addBand(a, b, [[0.5, GROUND_Y], [0.5, 8.5], [0.7, 8.5], [0.7, 12.8], [0.5, 12.8], [0.5, H - 2.8]], facadeMat, 24);
      addBand(a, b, [[0.72, 12.8], [0.78, 12.8], [0.78, 16.6], [0.72, 16.6]], chocolateBand, 24);
      // cream top fascia of the outer wall
      addBand(a, b, [[0.35, H - 2.8], [0.35, H - 1.7], [1.6, H - 1.7]], creamBand, 24);
      // tiered seating bowl (crowd texture) from the low front wall up under the roof
      addBand(a, b, [[-25, 2.2], [-8, 16.4]], crowdBand, 40);
      // inner front wall / podium
      addBand(a, b, [[-25.4, GROUND_Y], [-25.4, 2.25], [-24.8, 2.25]], facadeMat, 24);
      // cantilevered roof ring, rising toward the inner lip
      addBand(a, b, [[1.7, H - 2.5], [-17.5, H + 0.4]], roofBand, 30);
      addBand(a, b, [[-17.5, H + 0.4], [-18.2, H - 0.35], [-17.2, H - 0.5]], creamBand, 30);
      addBand(a, b, [[1.7, H - 2.5], [1.9, H - 3.2]], chocolateBand, 24);
    }
    // inner podium field inside the bowl
    const field = new THREE.Mesh(new THREE.CircleGeometry(1, 56), matte(0x6b6a66));
    field.scale.set(rx - 26, rz - 30, 1);
    field.rotation.x = -Math.PI / 2;
    field.position.set(cx, GROUND_Y + 0.06, cz);
    sg.add(field);
    // roof lettering "Vivir es Increíble" on both arcs (canvas texture)
    const roofText = canvasTex(
      1024,
      256,
      (ctx) => {
        ctx.scale(2, 2); // authored in a 512 x 128 space
        ctx.fillStyle = '#8f402d';
        ctx.fillRect(0, 0, 512, 128);
        ctx.fillStyle = '#f4e7cf';
        ctx.font = 'italic 700 62px Georgia, "Times New Roman", serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Vivir es Increíble', 256, 66, 480);
      },
      { repeat: false },
    );
    const textMat = new THREE.MeshBasicMaterial({ map: roofText, side: THREE.DoubleSide, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    // Four roof-text panels on the south bowl arc [0.75, 3.17] (west end of the same south-stand
    // arc in front of the T13-T16 loop; the north-east arc 3.48..5.66 is the T12 entry side), laid
    // on the 0.150 rad roof slope.
    const roofSlope = Math.atan(2.9 / 19.2);
    const [arcA, arcB] = MEXICO_STADIUM.arcs[0];
    for (let k = 0; k < 4; k++) {
      const th = arcA + ((k + 0.5) / 4) * (arcB - arcA);
      const R = new THREE.Vector3(rx * Math.cos(th), 0, rz * Math.sin(th)).normalize();
      const X = new THREE.Vector3().crossVectors(UP, R).normalize();
      const panelGrp = new THREE.Group();
      panelGrp.name = `stadium_roof_text_${k}`;
      panelGrp.position.set(cx + (rx - 8.5) * Math.cos(th), GROUND_Y + H - 0.96 + 0.25, cz + (rz - 8.5) * Math.sin(th));
      panelGrp.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, UP, R));
      const p = new THREE.Mesh(new THREE.PlaneGeometry(42, 7.2), textMat);
      p.name = `stadium_roof_text_panel_${k}`;
      p.rotation.x = -Math.PI / 2 - roofSlope;
      panelGrp.add(p);
      sg.add(panelGrp);
    }
    group.add(sg);
  }

  // ================================================================ Palacio de los Deportes (green dome)
  {
    const pg = new THREE.Group();
    pg.name = 'palacio_de_los_deportes';
    const [dx, dz] = MEXICO_DOME.center;
    const R = MEXICO_DOME.radius;
    const baseH = 9;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(R + 2, R + 3.2, baseH, 40), matte(0x55636e));
    base.position.set(dx, GROUND_Y + baseH / 2, dz);
    pg.add(base);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(R + 3.2, R + 3.2, 1.4, 40), matte(0xd9d2c2));
    ring.position.set(dx, GROUND_Y + baseH - 0.1, dz);
    pg.add(ring);
    const domeH = MEXICO_DOME.height - baseH;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(1, 36, 14, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshPhongMaterial({ color: 0x2f8f7c, specular: 0xa8dcd0, shininess: 45, flatShading: true }),
    );
    dome.scale.set(R, domeH, R);
    dome.position.set(dx, GROUND_Y + baseH, dz);
    dome.name = 'palacio_dome';
    pg.add(dome);
    // radial ribs over the dome (instanced thin dark-green boxes)
    const ribs: Item[] = [];
    for (let k = 0; k < 16; k++) {
      const ang = (k / 16) * Math.PI * 2;
      for (let s = 0; s < 5; s++) {
        const phi0 = (s / 5) * (Math.PI / 2);
        const phi1 = ((s + 1) / 5) * (Math.PI / 2);
        const phm = (phi0 + phi1) / 2;
        const rr = Math.cos(phm) * R;
        const yy = GROUND_Y + baseH + Math.sin(phm) * domeH;
        ribs.push([dx + Math.cos(ang) * (rr + 0.25), yy + 0.25, dz + Math.sin(ang) * (rr + 0.25), 0.35, 0.3, ((phi1 - phi0) * Math.PI * 0.5 * (R + domeH)) / 2, 0x246f60, -ang + Math.PI / 2]);
      }
    }
    // simple radial buttresses around the base
    for (let k = 0; k < 12; k++) {
      const ang = (k / 12) * Math.PI * 2;
      ribs.push([dx + Math.cos(ang) * (R + 3.6), GROUND_Y + 4.6, dz + Math.sin(ang) * (R + 3.6), 1.2, 9.4, 3.6, 0x64717b, -ang + Math.PI / 2]);
    }
    const ribMesh = new THREE.InstancedMesh(unit, matte(0xffffff), ribs.length);
    ribMesh.name = 'palacio_ribs';
    const cM = new THREE.Matrix4();
    const cC = new THREE.Color();
    ribs.forEach(([x, y, z, w, hgt, d, col, yaw], i) => {
      cM.compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromAxisAngle(UP, yaw ?? 0),
        new THREE.Vector3(w, hgt, d),
      );
      ribMesh.setMatrixAt(i, cM);
      ribMesh.setColorAt(i, cC.setHex(col));
    });
    pg.add(ribMesh);
    group.add(pg);
  }

  // ================================================================ Estadio Alfredo Harp Helú (baseball)
  {
    const hg = new THREE.Group();
    hg.name = 'estadio_harp_helu';
    const [hx, hz] = MEXICO_HARPELU.center;
    const rx = MEXICO_HARPELU.rx;
    const rz = MEXICO_HARPELU.rz;
    const seg = 72;
    const add = (profile: readonly (readonly [number, number])[], mat: THREE.Material, div = 30, a = 0, b = Math.PI * 2) => {
      const m = new THREE.Mesh(ringBand(hx, hz, rx, rz, GROUND_Y, a, b, seg, profile, div), mat);
      hg.add(m);
      return m;
    };
    const crowdM = new THREE.MeshBasicMaterial({ map: makeCrowdTexture(['#c8102e', '#f8fafc', '#1d4ed8', '#f59e0b', '#0b7a3e']), side: THREE.DoubleSide });
    add([[1, 0], [1, 12.5], [-1, 13.0], [-1, 20.0], [-2, 20.0]], matte(0xd8d6cf, THREE.DoubleSide), 24);
    add([[-2, 3.2], [-10, 6.2], [-18, 9.4], [-24, 13.2]], crowdM, 36);
    add([[-2, 20.0], [-28, 22.2], [-29, 21.3]], matte(0xe9e6dc, THREE.DoubleSide), 20); // white membrane roof
    add([[-28, 22.2], [-28.6, 21.2]], matte(0x0b7a3e, THREE.DoubleSide), 20);
    add([[-24, 0.0], [-24, 4.2]], matte(0xbcb8ae, THREE.DoubleSide), 20);
    // playing field, dirt diamond and bases
    const grass = new THREE.Mesh(new THREE.CircleGeometry(1, 48), matte(0x4c8a45));
    grass.scale.set(rx - 27, rz - 29, 1);
    grass.rotation.x = -Math.PI / 2;
    grass.position.set(hx, GROUND_Y + 0.08, hz);
    hg.add(grass);
    const dirt = new THREE.Mesh(new THREE.CircleGeometry(1, 24), matte(0xb07c50));
    dirt.scale.set(34, 34, 1);
    dirt.rotation.x = -Math.PI / 2;
    dirt.position.set(hx, GROUND_Y + 0.12, hz - 6);
    hg.add(dirt);
    const home = new THREE.Shape();
    home.moveTo(0, -21); home.lineTo(21, 0); home.lineTo(0, 21); home.lineTo(-21, 0); home.closePath();
    const homeGeo = new THREE.ShapeGeometry(home);
    homeGeo.rotateX(-Math.PI / 2);
    const homeGrass = new THREE.Mesh(homeGeo, matte(0x3f7f3c));
    homeGrass.position.set(hx, GROUND_Y + 0.15, hz - 6);
    hg.add(homeGrass);
    for (const [bx, bz] of [[0, -18], [15, 0], [0, 15], [-15, 0]] as const) {
      const base = new THREE.Mesh(unit, matte(0xf8f7f2));
      base.scale.set(2.2, 0.12, 2.2);
      base.position.set(hx + bx, GROUND_Y + 0.18, hz - 6 + bz);
      hg.add(base);
    }
    // four light masts
    for (const [ax, az] of [[-0.7, -0.7], [0.7, -0.7], [0.7, 0.7], [-0.7, 0.7]] as const) {
      const px = hx + ax * (rx + 6);
      const pz = hz + az * (rz + 6);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 34, 6), steel);
      mast.position.set(px, GROUND_Y + 17, pz);
      hg.add(mast);
      const lamps = new THREE.Mesh(unit, matte(0xe8e4d8));
      lamps.scale.set(9, 4.2, 1.3);
      lamps.position.set(px, GROUND_Y + 35.2, pz);
      lamps.rotation.y = Math.atan2(hx - px, hz - pz);
      hg.add(lamps);
    }
    group.add(hg);
  }

  // ================================================================ Estadio "Palillo" (non-F1 oval, NW)
  {
    const og = new THREE.Group();
    og.name = 'estadio_palillo';
    const [ox, oz] = MEXICO_PALILLO.center;
    const rx = MEXICO_PALILLO.rx;
    const rz = MEXICO_PALILLO.rz;
    const H = MEXICO_PALILLO.height;
    const add = (profile: readonly (readonly [number, number])[], mat: THREE.Material, div = 30) => {
      const m = new THREE.Mesh(ringBand(ox, oz, rx, rz, GROUND_Y, 0, Math.PI * 2, 64, profile, div), mat);
      og.add(m);
      return m;
    };
    add([[1, 0], [1, H - 2], [-1, H - 1.2], [-1, H + 0.6]], matte(0xcfc8ba, THREE.DoubleSide), 24);
    add([[-1, 2.4], [-14, 7.4], [-18, H - 0.8]], new THREE.MeshBasicMaterial({ map: makeCrowdTexture(['#c8102e', '#f8fafc', '#1d4ed8', '#0b7a3e', '#f59e0b']), side: THREE.DoubleSide }), 36);
    add([[-18, 0.0], [-18, 2.5]], matte(0xbcb8ae, THREE.DoubleSide), 24);
    const field = new THREE.Mesh(new THREE.CircleGeometry(1, 48), matte(0x71815a));
    field.scale.set(rx - 18, rz - 20, 1);
    field.rotation.x = -Math.PI / 2;
    field.position.set(ox, GROUND_Y + 0.08, oz);
    og.add(field);
    const trackRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.66, 48), matte(0xa8764f));
    trackRing.scale.set(rx - 18, rz - 20, 1);
    trackRing.rotation.x = -Math.PI / 2;
    trackRing.position.set(ox, GROUND_Y + 0.1, oz);
    og.add(trackRing);
    group.add(og);
  }

  // ================================================================ Mexican flag, city skyline, mountains
  {
    const fx = MEXICO_FLAG.x;
    const fz = MEXICO_FLAG.z;
    const poleH = MEXICO_FLAG.height;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.55, poleH + 1, 10), matte(0xdedede));
    pole.name = 'bandera_mexico_pole';
    pole.position.set(fx, GROUND_Y + (poleH + 1) / 2, fz);
    group.add(pole);
    const flagW = 17;
    const flag = board('bandera_mexico', makeMexicanFlagTexture(), new THREE.Vector3(fx + flagW / 2, GROUND_Y + poleH - flagW * 0.33, fz), 0, flagW, flagW * 0.62);
    (flag.material as THREE.MeshBasicMaterial).side = THREE.DoubleSide;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 6), matte(0xd4af37));
    ball.name = 'bandera_mexico_ball';
    ball.position.set(fx, GROUND_Y + poleH + 0.5, fz);
    group.add(ball);
  }

  // low-rise Mexico City skyline around the former lakebed (instanced boxes, deterministic)
  {
    let s = 987654321;
    const rnd = () => ((s = (Math.imul(1103515245, s) + 12345) >>> 0) / 4294967296);
    const palette = [0xc9b39c, 0xd7c9b6, 0xb59d86, 0xcfd0cc, 0xa8a9a4, 0xd9a68c, 0xc77e62, 0xbfc4c6];
    const blds: Item[] = [];
    for (let tries = 0; tries < 4200 && blds.length < 720; tries++) {
      const ang = rnd() * Math.PI * 2;
      const r = 920 + rnd() * 980;
      const x = Math.cos(ang) * r * 1.05;
      const z = Math.sin(ang) * r * 0.82 + 10;
      if (Math.abs(x) < 830 && Math.abs(z) < 650) continue;
      if (Math.abs(x) > 2100 || Math.abs(z) > 1800) continue;
      if (Math.hypot(x - MEXICO_DOME.center[0], z - MEXICO_DOME.center[1]) < 130) continue;
      const tall = rnd() < 0.1;
      const hgt = tall ? 30 + rnd() * 26 : 7 + rnd() * 17;
      const w = 18 + rnd() * 26;
      const d = 16 + rnd() * 24;
      const yaw = Math.round(rnd() * 4) * 0.22 - 0.2;
      const col = palette[Math.floor(rnd() * palette.length)];
      blds.push([x, GROUND_Y + hgt / 2, z, w, hgt, d, col, yaw]);
      if (tall) blds.push([x, GROUND_Y + hgt + 0.8, z, w * 0.6, 1.6, d * 0.6, 0x8d969c, yaw]);
    }
    batch('city_skyline', blds);
  }
  {
    // Sierra / Valley of Mexico horizon: two hazy ridge rings + three big volcano silhouettes.
    const ridge = (radius: number, hMin: number, hMax: number, color: number, phase: number) => {
      const N = 180;
      const pos = new Float32Array((N + 1) * 2 * 3);
      const idx: number[] = [];
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2;
        const x = Math.cos(a) * radius;
        const z = Math.sin(a) * radius;
        const hgt =
          hMin +
          (hMax - hMin) *
            (0.5 +
              0.28 * Math.sin(a * 3 + phase) +
              0.16 * Math.sin(a * 7.3 + 1.3 + phase) +
              0.08 * Math.sin(a * 17.1 + 0.4) +
              0.05 * Math.sin(a * 31.7 + phase));
        pos[i * 6] = x; pos[i * 6 + 1] = GROUND_Y - 2; pos[i * 6 + 2] = z;
        pos[i * 6 + 3] = x + Math.cos(a) * 520; pos[i * 6 + 4] = GROUND_Y - 2 + Math.max(30, hgt); pos[i * 6 + 5] = z + Math.sin(a) * 520;
      }
      for (let i = 0; i < N; i++) {
        const b = i * 2;
        idx.push(b, b + 1, b + 3, b, b + 3, b + 2);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setIndex(idx);
      geo.setAttribute('normal', new THREE.BufferAttribute(indexedVertexNormals(pos, idx), 3));
      const m = mesh('mountain_horizon', geo, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
      m.frustumCulled = false;
      return m;
    };
    ridge(4400, 260, 620, 0x8498a9, 0.3);
    ridge(6400, 420, 980, 0xa3b5c4, 1.9);
    // Volcanic cones (Popocatépetl / Iztaccíhuatl / Ajusco) on the eastern-southern horizon.
    const volcano = (angle: number, dist: number, r: number, hgt: number, snow: boolean) => {
      const vx = Math.cos(angle) * dist;
      const vz = Math.sin(angle) * dist;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, hgt, 9, 1), new THREE.MeshBasicMaterial({ color: 0x8ea3b5 }));
      cone.name = 'volcano_cone';
      cone.position.set(vx, GROUND_Y + hgt / 2 - 4, vz);
      cone.rotation.y = angle;
      group.add(cone);
      if (snow) {
        const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.34, hgt * 0.34, 9, 1), new THREE.MeshBasicMaterial({ color: 0xd7e2ea }));
        cap.name = 'volcano_cap';
        cap.position.set(vx, GROUND_Y + hgt - 4 - (hgt * 0.34) / 2 + 1, vz);
        cap.rotation.y = angle;
        group.add(cap);
      }
    };
    volcano(0.42, 5600, 1550, 1250, true);
    volcano(1.02, 6000, 1650, 1450, true);
    volcano(1.75, 6000, 1300, 1050, true);
    volcano(-0.75, 6100, 1400, 1100, false);
    volcano(-1.6, 6400, 1500, 900, false);
  }

  // ================================================================ trees (instanced from site scatter)
  {
    const count = MEXICO_TREES.length / 3;
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.32, 0.48, 1, 6), matte(0x66513c), count);
    trunks.name = 'tree_trunks';
    const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), matte(0xffffff), count);
    crowns.name = 'tree_crowns';
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const c = new THREE.Color();
    const crownCols = [0x4c6134, 0x5d6d3c, 0x415831, 0x6d7645, 0x556b3a];
    for (let i = 0; i < count; i++) {
      const x = MEXICO_TREES[i * 3];
      const z = MEXICO_TREES[i * 3 + 1];
      const sc = MEXICO_TREES[i * 3 + 2];
      const th = 3.6 * sc;
      m4.compose(new THREE.Vector3(x, GROUND_Y + th / 2, z), q.identity(), new THREE.Vector3(sc, th, sc));
      trunks.setMatrixAt(i, m4);
      const cr = 3.1 * sc;
      q.setFromAxisAngle(UP, i * 1.7);
      m4.compose(new THREE.Vector3(x, GROUND_Y + th + cr * 0.55, z), q, new THREE.Vector3(cr, cr * 0.82, cr));
      crowns.setMatrixAt(i, m4);
      crowns.setColorAt(i, c.setHex(crownCols[i % crownCols.length]));
    }
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    group.add(trunks, crowns);
  }

  // ================================================================ floodlight masts (32 m, grounded)
  {
    const inStandZone = (x: number, z: number, pad: number) => {
      for (const s of MEXICO_STANDS) {
        const cc = Math.cos(s.yaw), ss = Math.sin(s.yaw), dx = x - s.x, dz = z - s.z;
        if (Math.abs(dx * cc - dz * ss) < s.length / 2 + pad && Math.abs(dx * ss + dz * cc) < s.depth / 2 + pad) {
          return true;
        }
      }
      return false;
    };
    // Paddock building footprint: nearest building sample within 2.6 m along, lateral 21..56.5.
    const inBuildingZone = (x: number, z: number, pad: number) => {
      for (const s of bldSamples) {
        const dx = x - s.x, dz = z - s.z;
        if (Math.abs(dx * s.tx + dz * s.tz) > 2.6 + pad) continue;
        const lat = dx * s.rx + dz * s.rz;
        if (lat > GARAGE_OPEN - 0.5 - pad && lat < BLD.back + 0.4 + pad) return true;
      }
      return false;
    };
    const towers: { x: number; z: number; topY: number; yaw: number }[] = [];
    const N_TOWERS = 18;
    for (let i = 0; i < N_TOWERS; i++) {
      const t = wrap(i / N_TOWERS + 0.017);
      const f = handFrame(t);
      const baseLat = hw(t) + APRON_WIDTH + 6.5;
      const sides = i % 2 === 0 ? [1, -1] : [-1, 1];
      for (const side of sides) {
        let found = false;
        for (let extra = 0; extra <= 42; extra += 2.5) {
          const lat = side * (baseLat + extra);
          const p = offset(f, lat, 0);
          if (side > 0 && pitZone(t)) continue;
          if (inStandZone(p.x, p.z, 2.5) || inBuildingZone(p.x, p.z, 2)) continue;
          // keep masts outside the Estadio GNP Seguros bowl ring and the dome
          if (((p.x - MEXICO_STADIUM.center[0]) / (MEXICO_STADIUM.rx + 4)) ** 2 + ((p.z - MEXICO_STADIUM.center[1]) / (MEXICO_STADIUM.rz + 4)) ** 2 < 1) continue;
          if (Math.hypot(p.x - MEXICO_DOME.center[0], p.z - MEXICO_DOME.center[1]) < MEXICO_DOME.radius + 8) continue;
          if (clear.clearanceAt(p.x, p.z) < APRON_WIDTH + 2.5) continue;
          const topY = Math.max(f.pos.y, 0) + 24;
          const dx = f.pos.x - p.x, dz = f.pos.z - p.z;
          towers.push({ x: p.x, z: p.z, topY, yaw: Math.atan2(dx, dz) });
          found = true;
          break;
        }
        if (found) break;
      }
    }
    const poleGeo = new THREE.CylinderGeometry(0.22, 0.36, 1, 6);
    const poles = new THREE.InstancedMesh(poleGeo, matte(0x9aa2a8), towers.length);
    poles.name = 'floodlight_poles';
    const glowMat = new THREE.MeshBasicMaterial({ map: makeFloodlightGlowTexture(), transparent: true, opacity: 0.38, depthWrite: false });
    const glowGeo = new THREE.PlaneGeometry(6.2, 4.6);
    const glows = new THREE.InstancedMesh(glowGeo, glowMat, towers.length);
    glows.name = 'floodlight_glows';
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const head: Item[] = [];
    towers.forEach((tw, i) => {
      const hgt = tw.topY - GROUND_Y + 0.6;
      m4.compose(new THREE.Vector3(tw.x, GROUND_Y + hgt / 2 - 0.3, tw.z), q.identity(), new THREE.Vector3(1, hgt, 1));
      poles.setMatrixAt(i, m4);
      const nx = Math.sin(tw.yaw), nz = Math.cos(tw.yaw);
      m4.compose(new THREE.Vector3(tw.x, tw.topY, tw.z), q.setFromAxisAngle(UP, tw.yaw), new THREE.Vector3(1, 1, 1));
      glows.setMatrixAt(i, m4);
      head.push([tw.x + nx * 0.25, tw.topY, tw.z + nz * 0.25, 3.4, 1.3, 0.55, 0xdfe4e6, tw.yaw]);
      head.push([tw.x + nx * 0.6, tw.topY - 0.1, tw.z + nz * 0.6, 3.0, 1.0, 0.2, 0xfff4c8, tw.yaw]);
    });
    poles.instanceMatrix.needsUpdate = true;
    glows.instanceMatrix.needsUpdate = true;
    group.add(poles, glows);
    for (const it of head) items.push(it);
  }

  // ================================================================ braking boards & Mexican bunting
  {
    // one 150/100/50 m board texture each, shared by every braking zone
    const brakeTex = new Map<number, THREE.CanvasTexture>();
    for (const apexT of [0.2889, 0.4861, 0.5361, 0.8583, 0.9722]) {
      const outside = -Math.sign(profile.getCurvatureAt(apexT)) || 1;
      for (const m of [150, 100, 50]) {
        const t = wrap(apexT - (m + 30) / length);
        const f = handFrame(t);
        const lat = outside * (hw(t) + APRON_WIDTH + 1.25);
        const p = offset(f, lat, 0);
        if (clear.clearanceAt(p.x, p.z) < APRON_WIDTH + 0.6) continue;
        let tex = brakeTex.get(m);
        if (!tex) {
          tex = makeBrakingBoardTexture(m, '#c8102e');
          brakeTex.set(m, tex);
        }
        board('braking', tex, offset(f, lat, 1.75), yawOf(f) + Math.PI, 1.45, 1.05);
      }
    }
  }
  // animated papel picado pennants above the main grandstand apron (updateVisuals)
  const pennantBases: { x: number; y: number; z: number; phase: number }[] = [];
  {
    const penCols = [0x0b7a3e, 0xf5f6f8, 0xc8102e, 0xf59e0b, 0xec4899, 0x0ea5e9];
    const penCount = 64;
    const pen = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.15, 0.8), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }), penCount);
    pen.name = 'papel_picado';
    const c = new THREE.Color();
    for (let i = 0; i < penCount; i++) {
      // strung along the main straight above the grandstand apron, from the control line to the start line
      const d = MEXICO_GRID.finishD + 20 + i * 3.2;
      const f = handFrame(at(d));
      const lat = -(hw(at(d)) + APRON_WIDTH + 1.9);
      const p = offset(f, lat, 4.6 + 0.25 * Math.sin(i * 1.3));
      pennantBases.push({ x: p.x, y: p.y, z: p.z, phase: i * 0.7 });
      pen.setColorAt(i, c.setHex(penCols[i % penCols.length]));
    }
    group.add(pen);
    const animPens = pen;
    const penM4 = new THREE.Matrix4();
    const penQ = new THREE.Quaternion();
    const penE = new THREE.Euler();
    const penS = new THREE.Vector3(1, 1, 1);
    let animT = 0;
    const updateVisuals = (dt: number) => {
      animT += Math.max(0, Math.min(0.1, dt));
      for (let i = 0; i < pennantBases.length; i++) {
        const b = pennantBases[i];
        const sway = Math.sin(animT * 3.2 + b.phase);
        penE.set(0.25 + 0.3 * Math.sin(animT * 2.1 + b.phase * 1.3), 0.2 * sway, 0.35 * sway);
        penQ.setFromEuler(penE);
        penM4.compose(new THREE.Vector3(b.x, b.y + 0.12 * sway, b.z), penQ, penS);
        animPens.setMatrixAt(i, penM4);
      }
      animPens.instanceMatrix.needsUpdate = true;
    };
    visualsUpdaters.push(updateVisuals);
  }
  batch('venue_details', items);

  // ================================================================ cameras & minimap
  const broadcastCams: BroadcastCam[] = [
    // 0 aerial over the start/finish straight and pit complex
    { t: SF_T, lat: -72, h: 88, fov: 52 },
    // 1 main straight / pit building from the north apron in front of the main grandstand
    { t: at(-55), lat: -21, h: 14, fov: 46 },
    // 2 T1 braking zone, outside (left)
    { t: 0.285, lat: -25, h: 14, fov: 46 },
    // 3 T4-T6 Ese del Lago / Recorte Rebaque
    { t: 0.505, lat: 24, h: 14, fov: 48 },
    // 4 Las Eses
    { t: 0.66, lat: -24, h: 14, fov: 46 },
    // 5 T12 stadium entry
    { t: 0.858, lat: -20, h: 15, fov: 48 },
    // 6 stadium interior (T13-T16 loop inside the GNP Seguros bowl)
    { t: 0.915, lat: 16, h: 15.5, fov: 50 },
    // 7 T17 / La Peraltada from the outside (left) of the corner, looking back at the close wall
    { t: 0.97, lat: -18, h: 13, fov: 46 },
    // 8 skyline / landmark view from behind the paddock looking over the pit building roof
    { t: SF_T, lat: 78, h: 48, fov: 55 },
    // 9 low trackside camera on the approach to T4
    { t: 0.4, lat: -13.5, h: 2.6, fov: 44 },
  ].map(({ t, lat, h, fov }) => {
    const f = handFrame(t);
    return { t, pos: offset(f, lat, h), fov };
  });
  const minimapPoints: { x: number; z: number }[] = [];
  for (let i = 0; i < 150; i++) {
    const p = curve.getPointAt(i / 150);
    minimapPoints.push({ x: p.x, z: p.z });
  }

  return {
    group,
    curve,
    length,
    halfWidth: profile.halfWidth,
    kerbWidth: profile.kerbWidth,
    getHalfWidthAt: (t: number) => profile.getHalfWidthAt(t),
    minimapPoints,
    pitLaneInfo: pit,
    broadcastCams,
    circuitLabel: 'MEXICO CITY GP',
    setStartLights(n: number) {
      if (n < 0) {
        for (const m of lights) m.color.setHex(0x00d2ff);
        return;
      }
      for (let i = 0; i < lights.length; i++) lights[i].color.setHex(i < n ? 0xff1e1e : 0x220808);
    },
    setTrackWetness(wetness: number) {
      const w = THREE.MathUtils.clamp(wetness, 0, 1);
      asphaltMat.roughness = pitAsphaltMat.roughness = 0.84 - 0.58 * w;
      asphaltMat.metalness = pitAsphaltMat.metalness = 0.04 + 0.34 * w;
      asphaltMat.color.setScalar(1 - 0.26 * w);
      pitAsphaltMat.color.setScalar(1 - 0.26 * w);
    },
    updateVisuals(dt: number) {
      for (const u of visualsUpdaters) u(dt);
    },
    getTargetSpeedKmh: (t: number) => profile.getTargetSpeedKmh(t),
    getCurvatureAt: (t: number) => profile.getCurvatureAt(t),
    getIdealLaneAt: (t: number) => profile.getIdealLaneAt(t),
    isStraightAt: (t: number) => profile.isStraightAt(t),
  };
}
