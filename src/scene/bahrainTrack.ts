import * as THREE from 'three';
import { isLightLoad } from './lightLoad';
import {
  GARAGE_BAY_SPAN_M,
  buildDatePalmCanopyGeometry,
  buildTeamGarageBays,
  createTaperedPitRibbonEdges,
} from './trackShared';
import {
  BAHRAIN_HALF_WIDTH,
  BAHRAIN_KERB_WIDTH,
  BAHRAIN_SPEED_BINS,
  buildBahrainTrackProfile,
} from '../sim/bahrainGeometry';

export interface PitLaneInfo {
  entryT: number;
  wallStartT: number;
  wallEndT: number;
  exitT: number;
  fastLaneOffset: number;
  boxLaneOffset: number;
  /** Optional zero-allocation exact pit-lane ribbon edge samplers (signed lateral m, + = right of travel). */
  pitEdgeLeftAt?: (t: number) => number;
  pitEdgeRightAt?: (t: number) => number;
  /** Lap fraction where the physical pit-lane asphalt taper opens / closes (defaults to entryT / exitT). */
  laneStartT?: number;
  laneEndT?: number;
  /** Nominal inner / outer pit-lane lateral bounds (used as fallback when exact edges are absent). */
  pitInnerLat?: number;
  pitOuterLat?: number;
  /** Signed lateral offset of the garage bay interior from track centreline (inside the recess). */
  garageBayOffset?: number;
  /** Lateral (along-pit) distance between Car #1 and Car #2 stall centres inside the garage bay (m). */
  garageBaySpanM?: number;
  speedLimitKmh?: number;
  /** Optional entry-chicane target at the start of the pit wall, before the FIA limiter. */
  approachSpeedKmh?: number;
  /** Optional tight bends after the limiter: brake to exitBendSpeedKmh by exitBendT and hold it until exitBendEndT (default exitT). */
  exitBendT?: number;
  exitBendEndT?: number;
  exitBendSpeedKmh?: number;
  /** FIA speed-limit lines (lap fraction). Independent from the physical road laneStartT / laneEndT. */
  speedLimitStartT?: number;
  speedLimitEndT?: number;
  /** Extra working-lane arc still held at the limit when team boxes do not fit in one 280-450 m zone (Barcelona). */
  workLaneStartT?: number;
  workLaneEndT?: number;
  /** Red-flag queue slot 0 on custom routes; the queue may extend back along the pit road before the wall. */
  redQueueAnchorT?: number;
  /** Parked Safety Car slot (lap fraction), clear of every team box. Defaults to just before the pit-wall end. */
  scParkT?: number;
  /** Defaults to the working lane when there is no separate parking apron. */
  scParkLane?: number;
  /** Optional surveyed pit route, sampled by race progress rather than the main-track normal. */
  samplePitFrame?: (t: number, point: THREE.Vector3, tangent: THREE.Vector3) => void;
  teamBoxes: Record<string, number>;
  /** Lap fraction of a closed extra pit box that opens for a 12th entrant; without it the boxes move closer together. */
  spareBoxT?: number;
  teamColors: Record<string, number>;
}

export interface BroadcastCam {
  t: number;
  pos: THREE.Vector3;
  fov: number;
}

export interface BahrainTrack {
  group: THREE.Group;
  curve: THREE.CatmullRomCurve3;
  length: number; // ~5412 m (1:1 Bahrain GP scale)
  halfWidth: number;
  kerbWidth: number;
  /** Variable track half-width at lap fraction `t` (m); absent on constant-width circuits. */
  getHalfWidthAt?: (t: number) => number;
  /** Optional track banking angle (rad, positive raises right edge); absent on flat circuits. */
  getBankAngleAt?: (t: number) => number;
  minimapPoints: { x: number; z: number }[];
  pitLaneInfo: PitLaneInfo;
  broadcastCams: BroadcastCam[];
  /** Human-readable GP label used by the 3D ceremony & HUD (e.g. 'BAHRAIN GP' / 'AUSTRIAN GP'). */
  circuitLabel: string;
  setStartLights: (n: number) => void;
  setTrackWetness: (wetness: number) => void;
  updateVisuals?: (dt: number) => void;
  getTargetSpeedKmh: (t: number) => number;
  getCurvatureAt: (t: number) => number;
  getIdealLaneAt: (t: number) => number;
  isStraightAt: (t: number) => boolean;
}

const HALF_WIDTH = BAHRAIN_HALF_WIDTH; // 13 m wide asphalt (white line to white line)
const LINE_WIDTH = 0.3;
const KERB_WIDTH = BAHRAIN_KERB_WIDTH;
const APRON_WIDTH = 9.5;
const SKIRT_WIDTH = 34;
const GROUND_Y = -2.4;
// High-resolution spline sampling so tight Bahrain hairpins (T1, T4, T8, T10, T14) are silky-smooth
const SAMPLES = 1500;
// Elevation-following pit lane ribbon on the INSIDE of the main straight (pit entry -> pit exit).
const PIT_LANE_START_T = 0.950;
const PIT_LANE_END_T = 0.128;
const PIT_INNER_LAT = 13.4;
const PIT_OUTER_LAT = 26.4;
/** True when `t` falls inside the pit-lane complex (handles wrap across S/F at t = 0). */
const inPitLaneZone = (t: number) => t >= PIT_LANE_START_T || t <= PIT_LANE_END_T;

// ---------------------------------------------------------------- Procedural Crisp Mobile Textures
function canvasTex(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = isLightLoad() ? 1 : w;
  c.height = isLightLoad() ? 1 : h;
  if (!isLightLoad()) draw(c.getContext('2d')!);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeAsphaltTexture() {
  return canvasTex(512, 512, (ctx) => {
    ctx.fillStyle = '#333842';
    ctx.fillRect(0, 0, 512, 512);
    // Authentic Sakhir granite tarmac with dual rubbered tyre tracks on the racing groove
    const g = ctx.createLinearGradient(0, 0, 512, 0);
    g.addColorStop(0.0, 'rgba(255,255,255,0.03)');
    g.addColorStop(0.18, 'rgba(0,0,0,0.08)');
    g.addColorStop(0.36, 'rgba(0,0,0,0.28)');
    g.addColorStop(0.5, 'rgba(0,0,0,0.16)');
    g.addColorStop(0.64, 'rgba(0,0,0,0.28)');
    g.addColorStop(0.82, 'rgba(0,0,0,0.08)');
    g.addColorStop(1.0, 'rgba(255,255,255,0.03)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);

    // Subtle longitudinal paving seam
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(255, 0, 2, 512);

    // Fine abrasive Sakhir granite aggregate grain
    for (let i = 0; i < 14000; i++) {
      const x = (i * 197 + ((i * 23) % 11)) % 512;
      const y = (i * 113 + ((i * 17) % 9)) % 512;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.095)';
      ctx.fillRect(x, y, 1 + (i % 2), 1 + ((i >> 1) % 2));
    }
  });
}

function makeKerbTexture() {
  const tex = canvasTex(64, 128, (ctx) => {
    // Classic Bahrain crimson & bright white serrated apex kerbs
    ctx.fillStyle = '#d91c24';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#f5f6f8';
    ctx.fillRect(0, 64, 64, 64);
    // Subtle inner bevel & tyre scuff marks
    const bevel = ctx.createLinearGradient(0, 0, 64, 0);
    bevel.addColorStop(0, 'rgba(0,0,0,0.22)');
    bevel.addColorStop(0.18, 'rgba(255,255,255,0.12)');
    bevel.addColorStop(0.85, 'rgba(0,0,0,0.05)');
    bevel.addColorStop(1, 'rgba(0,0,0,0.25)');
    ctx.fillStyle = bevel;
    ctx.fillRect(0, 0, 64, 128);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, 0, 64, 2);
    ctx.fillRect(0, 64, 64, 2);
    // Faint rubber marks
    ctx.fillStyle = 'rgba(18,20,26,0.18)';
    ctx.fillRect(36, 18, 18, 34);
    ctx.fillRect(32, 74, 20, 38);
  });
  return tex;
}

function makeApronTexture() {
  return canvasTex(128, 64, (ctx) => {
    // Authentic Bahrain International Circuit painted runoff palette:
    // kerb-side bright Bahrain sky blue -> crisp white -> terracotta red -> desert sandstone -> dark tarmac edge
    ctx.fillStyle = '#474d58';
    ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = '#2570b8'; // iconic BIC light-blue runoff strip
    ctx.fillRect(0, 0, 44, 64);
    ctx.fillStyle = '#f1f5f9'; // crisp white divider
    ctx.fillRect(44, 0, 5, 64);
    ctx.fillStyle = '#c92a2a'; // Bahrain crimson accent stripe
    ctx.fillRect(49, 0, 12, 64);
    ctx.fillStyle = '#bfa17c'; // Sakhir painted beige-sand outer runoff
    ctx.fillRect(61, 0, 38, 64);
    // Diagonal high-grip speed striping on blue zone
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    for (let y = -32; y < 96; y += 16) {
      ctx.beginPath();
      ctx.moveTo(4, y);
      ctx.lineTo(40, y + 14);
      ctx.lineTo(40, y + 20);
      ctx.lineTo(4, y + 6);
      ctx.closePath();
      ctx.fill();
    }
    // Fine surface grain
    ctx.fillStyle = 'rgba(0,0,0,0.06)';
    for (let i = 0; i < 400; i++) ctx.fillRect((i * 53) % 128, (i * 29) % 64, 1, 1);
  });
}

function makeSandTexture() {
  return canvasTex(512, 512, (ctx) => {
    ctx.fillStyle = '#c59e70';
    ctx.fillRect(0, 0, 512, 512);
    // Wind-blown Sakhir desert sand ripples
    for (let y = 0; y < 512; y += 8) {
      ctx.fillStyle = y % 16 === 0 ? 'rgba(245,216,174,0.11)' : 'rgba(130,92,54,0.09)';
      ctx.beginPath();
      for (let x = 0; x <= 512; x += 32) {
        const wy = y + Math.sin((x / 512) * Math.PI * 4 + y * 0.04) * 3;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.lineTo(512, y + 5);
      ctx.lineTo(0, y + 5);
      ctx.closePath();
      ctx.fill();
    }
    for (let i = 0; i < 90; i++) {
      const x = (i * 137) % 512;
      const y = (i * 211) % 512;
      const r = 18 + ((i * 11) % 44);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, i % 2 === 0 ? 'rgba(135,98,60,0.18)' : 'rgba(242,212,168,0.18)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 9000; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(85,55,28,0.07)' : 'rgba(255,240,210,0.07)';
      ctx.fillRect((i * 131) % 512, (i * 73 + (i % 7)) % 512, 1, 1);
    }
  });
}

function makeCheckeredLineTexture() {
  return canvasTex(128, 32, (ctx) => {
    const sq = 8;
    for (let y = 0; y < 32; y += sq) {
      for (let x = 0; x < 128; x += sq) {
        ctx.fillStyle = ((x / sq + y / sq) % 2 === 0) ? '#f8fafc' : '#111622';
        ctx.fillRect(x, y, sq, sq);
      }
    }
  });
}

function makeCrowdTexture() {
  const tex = canvasTex(256, 128, (ctx) => {
    ctx.fillStyle = '#1f293b';
    ctx.fillRect(0, 0, 256, 128);
    const colors = ['#e10600', '#00d2ff', '#ff8700', '#f8fafc', '#ffd500', '#10b981', '#ec4899', '#a855f7'];
    for (let y = 3; y < 124; y += 6) {
      // Concrete tier step shadow
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(0, y + 3, 256, 2);
      for (let x = 2; x < 252; x += 5) {
        if ((x * 13 + y * 7) % 10 < 8) {
          // Cute tiny chibi spectator dot (body + light helmet/head dot)
          ctx.fillStyle = colors[(x * 5 + y * 3) % colors.length];
          ctx.fillRect(x, y + 1, 3, 2);
          ctx.fillStyle = '#fde68a';
          ctx.fillRect(x + 0.5, y - 0.5, 2, 2);
        }
      }
    }
  });
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(5, 1);
  return tex;
}

function makeBannerTexture(text: string, bg: string, fg: string, accent: string) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 96);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 512, 10);
  ctx.fillRect(0, 86, 512, 10);
  ctx.fillStyle = fg;
  ctx.font = '900 34px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 48, 488);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBrakingBoardTexture(meters: number) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, 64, 12);
  ctx.fillStyle = '#0f172a';
  ctx.font = '900 28px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(meters), 32, 40);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFloodlightGlowTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  g.addColorStop(0, 'rgba(255, 248, 225, 0.95)');
  g.addColorStop(0.35, 'rgba(255, 232, 180, 0.42)');
  g.addColorStop(1, 'rgba(255, 220, 150, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------- Bahrain Arabic-Sail Grandstands
function createBahrainGrandstand(
  width: number,
  depth: number,
  height: number,
  crowdMat: THREE.Material,
  sharedMats: {
    concrete: THREE.Material;
    sail: THREE.Material;
    mast: THREE.Material;
    glass: THREE.Material;
    accentRed: THREE.Material;
  },
  isMainStand = false,
) {
  const stand = new THREE.Group();

  // Lower concrete concourse & seating bowl
  const base = new THREE.Mesh(new THREE.BoxGeometry(width, height * 0.34, depth), sharedMats.concrete);
  base.position.set(0, height * 0.17, 0);
  stand.add(base);

  // Crimson Bahrain grandstand fascia lip along the trackside front
  const frontFascia = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.4, 1.35, 0.7),
    sharedMats.accentRed,
  );
  frontFascia.position.set(0, height * 0.34, depth * 0.5);
  stand.add(frontFascia);

  // Tiered spectator slope
  const slopeLen = Math.hypot(depth * 0.92, height * 0.64);
  const crowdPlane = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.96, slopeLen), crowdMat);
  crowdPlane.position.set(0, height * 0.56, 0.3);
  crowdPlane.rotation.x = -Math.atan2(depth * 0.92, height * 0.64) + 0.08;
  stand.add(crowdPlane);

  // Back wall + VIP Glass Suite Band (Main Grandstand gets full glass hospitality gallery)
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(width, height, 1.8), sharedMats.concrete);
  backWall.position.set(0, height * 0.5, -depth * 0.48);
  stand.add(backWall);

  if (isMainStand) {
    const vipGlass = new THREE.Mesh(new THREE.BoxGeometry(width * 0.94, 3.2, 2.2), sharedMats.glass);
    vipGlass.position.set(0, height * 0.88, -depth * 0.32);
    stand.add(vipGlass);
  }

  // Iconic Bahrain White Arabic-Tent Tensioned Sail Roof Bays + Angled Steel Masts
  const bayCount = Math.max(3, Math.round(width / 32));
  const bayW = (width + 4) / bayCount;
  for (let b = 0; b < bayCount; b++) {
    const bx = -width / 2 - 2 + (b + 0.5) * bayW;
    // Slightly peaked tent sail canopy
    const sailLeft = new THREE.Mesh(
      new THREE.BoxGeometry(bayW * 0.52, 0.38, depth * 1.18),
      sharedMats.sail,
    );
    sailLeft.position.set(bx - bayW * 0.24, height + 2.0, 1.6);
    sailLeft.rotation.z = 0.14;
    sailLeft.rotation.x = -0.11;
    stand.add(sailLeft);

    const sailRight = new THREE.Mesh(
      new THREE.BoxGeometry(bayW * 0.52, 0.38, depth * 1.18),
      sharedMats.sail,
    );
    sailRight.position.set(bx + bayW * 0.24, height + 2.0, 1.6);
    sailRight.rotation.z = -0.14;
    sailRight.rotation.x = -0.11;
    stand.add(sailRight);

    // Sleek angled tension mast cleanly capped above tent peak (no jagged protruding sticks)
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.36, height * 0.46, 6), sharedMats.mast);
    mast.position.set(bx, height + 1.45, -depth * 0.34);
    mast.rotation.x = 0.12;
    stand.add(mast);
  }

  return stand;
}

/**
 * Real 1:1 Bahrain International Circuit (Sakhir GP layout, 5.412 km, clockwise, 15 turns).
 * Built with lightweight shared materials, InstancedMesh props, iconic Sakhir Tower,
 * 2-story Pit & Paddock Village, 5 Arabic-sail Grandstands, and 44 Bahrain floodlight pylons.
 */
export function createBahrainTrack(): BahrainTrack {
  const group = new THREE.Group();

  const profile = buildBahrainTrackProfile();
  const { curve, length, curvatureProfile, getTargetSpeedKmh: speedAt, getCurvatureAt, getIdealLaneAt } = profile;
  const SPEED_BINS = BAHRAIN_SPEED_BINS;

  // Coarse samples for safe distance checks (zero prop overlap with asphalt)
  const coarse: { x: number; z: number }[] = [];
  for (let i = 0; i < 500; i++) {
    const p = curve.getPointAt(i / 500);
    coarse.push({ x: p.x, z: p.z });
  }
  const minDistToTrack = (x: number, z: number) => {
    let best = Infinity;
    for (const c of coarse) {
      const d = (c.x - x) ** 2 + (c.z - z) ** 2;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  };

  // ---- Sakhir Desert Floor (world-space UVs, tile = 28 m)
  const sandTex = makeSandTexture();
  const sandMat = new THREE.MeshLambertMaterial({ map: sandTex });
  const groundGeo = new THREE.PlaneGeometry(4600, 4600, 1, 1);
  groundGeo.rotateX(-Math.PI / 2);
  const gUv = groundGeo.attributes.uv as THREE.BufferAttribute;
  const gPos = groundGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < gUv.count; i++) gUv.setXY(i, gPos.getX(i) / 28, gPos.getZ(i) / 28);
  const ground = new THREE.Mesh(groundGeo, sandMat);
  ground.position.y = GROUND_Y;
  group.add(ground);

  // Subtle distant Sakhir desert dunes around the perimeter (ultra-lightweight low-poly silhouettes)
  const duneMat = new THREE.MeshLambertMaterial({ color: 0xb88e5e });
  const duneGeo = new THREE.ConeGeometry(180, 26, 9);
  duneGeo.scale(1.6, 1, 0.85);
  const duneCoords: [number, number, number][] = [
    [-980, -780, 1.3],
    [720, -960, 1.5],
    [1080, 120, 1.2],
    [820, 960, 1.4],
    [-680, 1020, 1.35],
    [-1120, 220, 1.1],
  ];
  for (const [dx, dz, sc] of duneCoords) {
    const dune = new THREE.Mesh(duneGeo, duneMat);
    dune.position.set(dx, GROUND_Y + 9 * sc, dz);
    dune.scale.setScalar(sc);
    dune.rotation.y = dx * 0.01;
    group.add(dune);
  }

  // ---- Track Ribbons (1500 segments for silky-smooth corners)
  const road = { pos: [] as number[], uv: [] as number[], idx: [] as number[] };
  const line = { pos: [] as number[], idx: [] as number[] };
  const kerb = { pos: [] as number[], uv: [] as number[], idx: [] as number[] };
  const apron = { pos: [] as number[], uv: [] as number[], idx: [] as number[] };
  const skirt = { pos: [] as number[], uv: [] as number[], idx: [] as number[] };
  const minimapPoints: { x: number; z: number }[] = [];

  const up = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3();
  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();
  let dist = 0;
  let prev: THREE.Vector3 | null = null;

  const quadStrip = (idx: number[], b: number, stride: number, a0: number, a1: number) => {
    idx.push(b + a0, b + stride + a0, b + a1, b + a1, b + stride + a0, b + stride + a1);
  };

  for (let i = 0; i <= SAMPLES; i++) {
    const t = (i % SAMPLES) / SAMPLES;
    curve.getPointAt(t, pt);
    curve.getTangentAt(t, tan).normalize();
    side.crossVectors(tan, up).normalize();
    if (prev) dist += pt.distanceTo(prev);
    prev = pt.clone();
    if (i < SAMPLES && i % 10 === 0) minimapPoints.push({ x: pt.x, z: pt.z });

    const at = (off: number, y: number, arr: number[]) => arr.push(pt.x + side.x * off, pt.y + y, pt.z + side.z * off);

    // road (L, R)
    at(-HALF_WIDTH, 0.08, road.pos);
    at(HALF_WIDTH, 0.08, road.pos);
    road.uv.push(0, dist / 14, 1, dist / 14);

    // white lines (Lout, Lin, Rin, Rout)
    at(-HALF_WIDTH, 0.11, line.pos);
    at(-HALF_WIDTH + LINE_WIDTH, 0.11, line.pos);
    at(HALF_WIDTH - LINE_WIDTH, 0.11, line.pos);
    at(HALF_WIDTH, 0.11, line.pos);

    // kerbs (Lout, Lin, Rin, Rout)
    at(-HALF_WIDTH - KERB_WIDTH, 0.125, kerb.pos);
    at(-HALF_WIDTH, 0.125, kerb.pos);
    at(HALF_WIDTH, 0.125, kerb.pos);
    at(HALF_WIDTH + KERB_WIDTH, 0.125, kerb.pos);
    const kv = dist / 3.0;
    kerb.uv.push(0, kv, 1, kv, 1, kv, 0, kv);

    // Bahrain signature painted run-off apron (Lout, Lin, Rin, Rout).
    // Around the pit complex the inside apron stops at the pit wall and the elevation-following
    // pit-lane ribbon takes over, so the asphalt always sits flush with the real Sakhir elevation.
    const ao = HALF_WIDTH + KERB_WIDTH;
    const pitZone = inPitLaneZone(t);
    const innerApronEdge = pitZone ? PIT_INNER_LAT : ao + APRON_WIDTH;
    at(-ao - APRON_WIDTH, 0.04, apron.pos);
    at(-ao, 0.04, apron.pos);
    at(ao, 0.04, apron.pos);
    at(innerApronEdge, 0.04, apron.pos);
    const av = dist / 12;
    apron.uv.push(1, av, 0, av, 0, av, 1, av);

    // terrain skirt from apron edge down to desert floor
    const soOuter = ao + APRON_WIDTH;
    const soInner = pitZone ? PIT_OUTER_LAT + 0.25 : soOuter;
    const pushSkirt = (off: number, y: number) => {
      const x = pt.x + side.x * off;
      const z = pt.z + side.z * off;
      skirt.pos.push(x, y, z);
      skirt.uv.push(x / 28, z / 28);
    };
    pushSkirt(-soOuter - SKIRT_WIDTH, GROUND_Y);
    pushSkirt(-soOuter, pt.y + 0.03);
    pushSkirt(soInner, pt.y + 0.02);
    pushSkirt(soInner + SKIRT_WIDTH, GROUND_Y);

    if (i < SAMPLES) {
      quadStrip(road.idx, i * 2, 2, 0, 1);
      const b4 = i * 4;
      quadStrip(line.idx, b4, 4, 0, 1);
      quadStrip(line.idx, b4, 4, 2, 3);
      quadStrip(apron.idx, b4, 4, 0, 1);
      quadStrip(apron.idx, b4, 4, 2, 3);
      quadStrip(skirt.idx, b4, 4, 0, 1);
      quadStrip(skirt.idx, b4, 4, 2, 3);
      // Kerbs selectively on corners/apexes/exits (real Bahrain style)
      if (speedAt(t) < 276) {
        quadStrip(kerb.idx, b4, 4, 0, 1);
        quadStrip(kerb.idx, b4, 4, 2, 3);
      }
    }
  }

  const makeMesh = (pos: number[], idx: number[], mat: THREE.Material, uv?: number[]) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    if (uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, mat);
  };

  group.add(makeMesh(skirt.pos, skirt.idx, new THREE.MeshLambertMaterial({ map: sandTex, side: THREE.DoubleSide }), skirt.uv));
  group.add(
    makeMesh(apron.pos, apron.idx, new THREE.MeshLambertMaterial({ map: makeApronTexture(), side: THREE.DoubleSide }), apron.uv),
  );
  const roadMat = new THREE.MeshPhongMaterial({
    map: makeAsphaltTexture(),
    specular: new THREE.Color(0x182030),
    shininess: 18,
    side: THREE.DoubleSide,
  });
  group.add(makeMesh(road.pos, road.idx, roadMat, road.uv));
  group.add(makeMesh(line.pos, line.idx, new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide })));
  group.add(
    makeMesh(kerb.pos, kerb.idx, new THREE.MeshLambertMaterial({ map: makeKerbTexture(), side: THREE.DoubleSide }), kerb.uv),
  );

  // ---- Main Straight, Pit Complex & Paddock Landmarks (1:1 Sakhir Layout)
  const sfT = 0.06;
  const sfPt = curve.getPointAt(sfT);
  const sfTan = curve.getTangentAt(sfT).normalize();
  const sfSide = new THREE.Vector3().crossVectors(sfTan, up).normalize();
  const sfYaw = Math.atan2(sfTan.x, sfTan.z);

  /**
   * Places a landmark along the pit complex relative to S/F.
   * NOTE: on the real 1:1 Bahrain ground plan the pit lane / paddock sit on the INSIDE (+lateral)
   * of the main straight; the call sites keep the legacy negative-lateral numbers (written for the
   * old layout), so the lateral sign is flipped once here.
   */
  const placeAlong = (obj: THREE.Object3D, lateral: number, along: number, y: number) => {
    const l = -lateral;
    obj.position.set(
      sfPt.x + sfSide.x * l + sfTan.x * along,
      y,
      sfPt.z + sfSide.z * l + sfTan.z * along,
    );
    obj.rotation.y = sfYaw;
    group.add(obj);
  };

  /** Places an object on the pit lane at the curve's real elevation (t offset from S/F). */
  const placeAtTrackT = (obj: THREE.Object3D, lateral: number, tPos: number, yOff: number) => {
    const tt = ((tPos % 1) + 1) % 1;
    curve.getPointAt(tt, pt);
    curve.getTangentAt(tt, tan).normalize();
    side.crossVectors(tan, up).normalize();
    obj.position.set(pt.x + side.x * lateral, pt.y + yOff, pt.z + side.z * lateral);
    obj.rotation.y = Math.atan2(tan.x, tan.z);
    group.add(obj);
  };

  /** Horizontal surface ribbon following the curve's elevation between tA..tB (lightweight). */
  const buildTrackSurfaceRibbon = (
    tA: number,
    tB: number,
    segs: number,
    mat: THREE.Material,
    yOff: number,
    latAt: (u: number) => [number, number],
  ) => {
    const span = (((tB - tA) % 1) + 1) % 1;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const prevP = new THREE.Vector3();
    let d = 0;
    let hasPrev = false;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const t = (tA + u * span) % 1;
      curve.getPointAt(t, pt);
      curve.getTangentAt(t, tan).normalize();
      side.crossVectors(tan, up).normalize();
      if (hasPrev) d += pt.distanceTo(prevP);
      prevP.copy(pt);
      hasPrev = true;
      const [l0, l1] = latAt(u);
      pos.push(
        pt.x + side.x * l0, pt.y + yOff, pt.z + side.z * l0,
        pt.x + side.x * l1, pt.y + yOff, pt.z + side.z * l1,
      );
      uv.push(0, d / 12, 1, d / 12);
      if (i < segs) {
        const b = i * 2;
        idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const mesh = makeMesh(pos, idx, mat, uv);
    group.add(mesh);
    return mesh;
  };

  /** Vertical wall ribbon following the curve's elevation (base = pt.y + baseOff). */
  const buildTrackWallRibbon = (
    tA: number,
    tB: number,
    lateral: number,
    thickness: number,
    baseOff: number,
    height: number,
    mat: THREE.Material,
    segs: number,
  ) => {
    const span = (((tB - tA) % 1) + 1) % 1;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const t = (tA + u * span) % 1;
      curve.getPointAt(t, pt);
      curve.getTangentAt(t, tan).normalize();
      side.crossVectors(tan, up).normalize();
      const lA = lateral - thickness * 0.5;
      const lB = lateral + thickness * 0.5;
      const y0 = pt.y + baseOff;
      const y1 = y0 + height;
      pos.push(
        pt.x + side.x * lA, y0, pt.z + side.z * lA,
        pt.x + side.x * lA, y1, pt.z + side.z * lA,
        pt.x + side.x * lB, y1, pt.z + side.z * lB,
        pt.x + side.x * lB, y0, pt.z + side.z * lB,
      );
      if (i < segs) {
        const b = i * 4;
        idx.push(b, b + 4, b + 1, b + 1, b + 4, b + 5);
        idx.push(b + 1, b + 5, b + 2, b + 2, b + 5, b + 6);
        idx.push(b + 2, b + 6, b + 3, b + 3, b + 6, b + 7);
      }
    }
    const mesh = makeMesh(pos, idx, mat);
    group.add(mesh);
    return mesh;
  };

  // Pit lane sits on the INSIDE of the main straight (positive lateral offsets).
  const FAST_LANE_OFFSET = 16.8;
  const BOX_LANE_OFFSET = 22.2;
  const PIT_ENTRY_T = 0.992;
  const WALL_START_T = 0.024;
  const WALL_END_T = 0.088;
  const PIT_EXIT_T = 0.104;

  const pitAsphaltMat = new THREE.MeshPhongMaterial({
    color: 0x323842,
    specular: new THREE.Color(0x141b28),
    shininess: 16,
    side: THREE.DoubleSide,
  });

  // Elevation-following Pit Lane asphalt ribbon (tapers in from the track edge at entry & exit)
  const PIT_TAPER_OPEN = 0.2;
  const PIT_TAPER_CLOSE = 0.86;
  buildTrackSurfaceRibbon(PIT_LANE_START_T, PIT_LANE_END_T, 52, pitAsphaltMat, 0.075, (u) => {
    const openU = u < PIT_TAPER_OPEN ? u / PIT_TAPER_OPEN : u > PIT_TAPER_CLOSE ? (1 - u) / (1 - PIT_TAPER_CLOSE) : 1;
    const ease = openU * openU * (3 - 2 * openU);
    return [
      THREE.MathUtils.lerp(HALF_WIDTH + 0.05, PIT_INNER_LAT, ease),
      THREE.MathUtils.lerp(HALF_WIDTH + 0.85, PIT_OUTER_LAT, ease),
    ];
  });

  // Fast-lane divider (between fast lane 16.8 m and working lane 22.2 m)
  buildTrackSurfaceRibbon(PIT_LANE_START_T + 0.02, PIT_LANE_END_T - 0.02, 36, new THREE.MeshBasicMaterial({ color: 0xf1f5f9, side: THREE.DoubleSide }), 0.086, () => [
    19.5, 19.72,
  ]);

  // Pit speed limit lines: painted by pitMarkings.ts at speedLimitStartT / speedLimitEndT

  // Sculpted Bahrain Pit Wall ribbon with crimson stripe (hugs the real Sakhir elevation)
  const pitWallMat = new THREE.MeshLambertMaterial({ color: 0xe8edf4, side: THREE.DoubleSide });
  buildTrackWallRibbon(0.012, WALL_END_T, 13.8, 0.3, 0.02, 1.22, pitWallMat, 24);
  const pitWallStripeMat = new THREE.MeshBasicMaterial({ color: 0xd91c24, side: THREE.DoubleSide });
  buildTrackWallRibbon(0.012, WALL_END_T, 13.8, 0.36, 0.97, 0.2, pitWallStripeMat, 24);

  // Pit Wall Command Gantries (3 team command stands along the pit wall)
  const canopyMat = new THREE.MeshLambertMaterial({ color: 0x131926 });
  const screenMat = new THREE.MeshBasicMaterial({ color: 0x00d2ff });
  const steelMat = new THREE.MeshLambertMaterial({ color: 0x64748b });
  for (const standZ of [-115, -22, 72]) {
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 24), canopyMat);
    placeAlong(roof, -13.8, standZ, sfPt.y + 3.4);
    const screens = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, 20), screenMat);
    placeAlong(screens, -14.65, standZ, sfPt.y + 1.95);
    for (const dz of [-10, 0, 10]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.2, 0.22), steelMat);
      placeAlong(post, -13.8, standZ + dz, sfPt.y + 2.25);
    }
  }

  // ---- 2-Story Bahrain Pit Building, Paddock Club & Podium Overhang
  const pitStoneMat = new THREE.MeshLambertMaterial({ color: 0xd6dce5 });
  const pitDarkMat = new THREE.MeshLambertMaterial({ color: 0x1e2532 });
  const vipGlassMat = new THREE.MeshPhongMaterial({
    color: 0x16263f,
    specular: new THREE.Color(0x7dd3fc),
    shininess: 90,
  });
  const bahrainRedMat = new THREE.MeshLambertMaterial({ color: 0xd91c24 });

  // Grounded concrete foundation under pit building & paddock (strictly behind pit box lane!)
  const pitDrop = Math.max(0.5, sfPt.y - GROUND_Y + 0.5);
  const pitPlinth = new THREE.Mesh(new THREE.BoxGeometry(68, pitDrop + 0.4, 412), pitDarkMat);
  placeAlong(pitPlinth, -80.0, -45, sfPt.y - pitDrop * 0.5 + 0.05);

  // Ground floor garage block (front set back 7.5 m to create real recessed V4-02 garage bays)
  const BAY_FACADE_LAT = 26.6;
  const BAY_DEPTH = 7.5;
  const BAY_ROW_CENTER = -20;
  const BAY_BUILDING_BACK = 41.5;
  const pitLowerFront = BAY_FACADE_LAT + BAY_DEPTH;
  const pitLowerDepth = BAY_BUILDING_BACK - pitLowerFront;
  const pitBuildingLower = new THREE.Mesh(new THREE.BoxGeometry(pitLowerDepth, 6.2, 415), pitStoneMat);
  placeAlong(
    pitBuildingLower,
    -(pitLowerFront + pitLowerDepth * 0.5),
    -45,
    sfPt.y + 3.1,
  );

  // Upper Paddock Club hospitality floor with panoramic dark-blue glass
  const pitUpperGlass = new THREE.Mesh(new THREE.BoxGeometry(13.8, 4.4, 405), vipGlassMat);
  placeAlong(pitUpperGlass, -34.5, -45, sfPt.y + 8.4);

  // Bahrain Paddock Club overhanging roof slab + crimson trim + white sail fins
  const pitRoofSlab = new THREE.Mesh(new THREE.BoxGeometry(19.5, 0.9, 422), pitStoneMat);
  placeAlong(pitRoofSlab, -33.0, -45, sfPt.y + 11.0);
  const pitRoofBand = new THREE.Mesh(new THREE.BoxGeometry(20.0, 0.65, 422), bahrainRedMat);
  placeAlong(pitRoofBand, -33.0, -45, sfPt.y + 11.65);

  // Bahrain Podium Balcony overhanging Start/Finish
  const podiumDeck = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.8, 22), pitDarkMat);
  placeAlong(podiumDeck, -24.8, 0, sfPt.y + 6.4);
  const podiumBack = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 3.8, 20),
    new THREE.MeshBasicMaterial({ map: makeBannerTexture('BAHRAIN GP · PODIUM', '#0f172a', '#ffffff', '#e10600') }),
  );
  placeAlong(podiumBack, -27.5, 0, sfPt.y + 8.4);

  // ---- Paddock Village Behind Pit Building (Iconic Sakhir White Desert Hospitality Villas + Team Trucks)
  const paddockPlaza = new THREE.Mesh(
    new THREE.PlaneGeometry(78, 440),
    new THREE.MeshLambertMaterial({ color: 0x454c59 }),
  );
  paddockPlaza.geometry.rotateX(-Math.PI / 2);
  placeAlong(paddockPlaza, -80, -45, sfPt.y + 0.02);

  const villaMat = new THREE.MeshLambertMaterial({ color: 0xf1f5f9 });
  const villaRoofMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
  const truckMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });

  // 11 Team Garages & Pit Boxes in the Inner Working Lane + Matching Paddock Villas Behind
  const TEAMS: { code: string; name: string; color: number }[] = [
    { code: 'RBS', name: 'RACING BULLS', color: 0x3b82f6 },
    { code: 'FER', name: 'FERRARI', color: 0xdc0000 },
    { code: 'MCL', name: 'McLAREN', color: 0xff8700 },
    { code: 'MER', name: 'MERCEDES', color: 0x00d2be },
    { code: 'RBR', name: 'RED BULL', color: 0x2b45d4 },
    { code: 'AST', name: 'ASTON MARTIN', color: 0x006f62 },
    { code: 'WIL', name: 'WILLIAMS', color: 0x005aff },
    { code: 'ALP', name: 'ALPINE', color: 0xff4da6 },
    { code: 'HAA', name: 'HAAS F1', color: 0xe2e8f0 },
    { code: 'AUD', name: 'AUDI F1', color: 0xef4444 },
    { code: 'CAD', name: 'CADILLAC', color: 0xfacc15 },
  ];
  const teamBoxes: Record<string, number> = {};
  const teamColors: Record<string, number> = {};
  const boxMarkMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });

  // Shared V4-02 garage bay row (real recessed interiors, gantry boom, tyre racks, telemetry, LED strips)
  const garageRow = buildTeamGarageBays({
    teams: TEAMS.map((t) => ({ code: t.code, fullName: t.name, color: t.color })),
    bayZ: TEAMS.map((_, idx) => -165 + idx * 29 - BAY_ROW_CENTER),
    bayWidth: 16.6,
    bayDepth: BAY_DEPTH,
    bayHeight: 4.1,
    wallHeight: 6.2,
    rowMinZ: -252.5 - BAY_ROW_CENTER,
    rowMaxZ: 162.5 - BAY_ROW_CENTER,
    boxLaneDistance: BAY_FACADE_LAT - BOX_LANE_OFFSET,
    stallSpanM: GARAGE_BAY_SPAN_M,
    nameplateWidth: 24.0,
    nameplateHeight: 1.9,
    facadeColor: 0xd6dce5,
    namePrefix: 'bahrain_pit',
  });
  placeAlong(garageRow, -BAY_FACADE_LAT, BAY_ROW_CENTER, sfPt.y);

  TEAMS.forEach((team, idx) => {
    const along = -165 + idx * 29;
    teamBoxes[team.code] = (sfT + along / length + 1) % 1;
    teamColors[team.code] = team.color;

    // Painted Pit Box Markings in Inner Working Lane (-22.2 m)
    const boxFront = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.36), boxMarkMat);
    boxFront.geometry.rotateX(-Math.PI / 2);
    placeAtTrackT(boxFront, BOX_LANE_OFFSET, teamBoxes[team.code] + 2.9 / length, 0.09);

    const boxBack = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.36), boxMarkMat);
    boxBack.geometry.rotateX(-Math.PI / 2);
    placeAtTrackT(boxBack, BOX_LANE_OFFSET, teamBoxes[team.code] - 2.9 / length, 0.09);

    const boxAccent = new THREE.Mesh(
      new THREE.PlaneGeometry(0.32, 5.8),
      new THREE.MeshBasicMaterial({ color: team.color }),
    );
    boxAccent.geometry.rotateX(-Math.PI / 2);
    placeAtTrackT(boxAccent, BOX_LANE_OFFSET - 1.55, teamBoxes[team.code], 0.09);
    boxAccent.userData.garageTeam = team.code;
    for (const m of [boxFront, boxBack, boxAccent]) m.userData.pitBoxPaint = true;

    // Matching Bahrain Paddock Hospitality Villa & Team Transporter behind Pit Building
    const villa = new THREE.Mesh(new THREE.BoxGeometry(16, 6.2, 18), villaMat);
    placeAlong(villa, -64, along, sfPt.y + 3.1);
    const villaRoof = new THREE.Mesh(new THREE.ConeGeometry(13.2, 3.2, 4), villaRoofMat);
    villaRoof.rotation.y = Math.PI / 4;
    placeAlong(villaRoof, -64, along, sfPt.y + 7.7);
    const villaTrim = new THREE.Mesh(
      new THREE.BoxGeometry(16.4, 0.55, 18.4),
      new THREE.MeshBasicMaterial({ color: team.color }),
    );
    placeAlong(villaTrim, -64, along, sfPt.y + 6.1);
    villaTrim.userData.garageTeam = team.code;

    const truck = new THREE.Mesh(new THREE.BoxGeometry(3.0, 3.8, 13.5), truckMat);
    placeAlong(truck, -86, along, sfPt.y + 1.9);
    const truckStripe = new THREE.Mesh(
      new THREE.BoxGeometry(3.08, 0.55, 13.0),
      new THREE.MeshBasicMaterial({ color: team.color }),
    );
    placeAlong(truckStripe, -86, along, sfPt.y + 2.6);
    truckStripe.userData.garageTeam = team.code;
  });

  // ---- Checkered Start / Finish Line & 22 Staggered Grid Boxes aligned to curve (Art. B5.1.2)
  const sfLine = new THREE.Mesh(
    new THREE.PlaneGeometry(HALF_WIDTH * 2, 1.8),
    new THREE.MeshBasicMaterial({ map: makeCheckeredLineTexture() }),
  );
  sfLine.geometry.rotateX(-Math.PI / 2);
  placeAlong(sfLine, 0, 0, sfPt.y + 0.125);

  const gFrontGeo = new THREE.PlaneGeometry(2.5, 0.36);
  gFrontGeo.rotateX(-Math.PI / 2);
  const gSideGeo = new THREE.PlaneGeometry(0.28, 3.6);
  gSideGeo.rotateX(-Math.PI / 2);

  for (let g = 0; g < 22; g++) {
    const gx = g % 2 === 0 ? -2.4 : 2.4;
    const frontDistM = 14 + g * 8;
    const tFront = (1 + sfT - frontDistM / length) % 1;
    const tSide = (1 + sfT - (frontDistM + 1.8) / length) % 1;

    curve.getPointAt(tFront, pt);
    curve.getTangentAt(tFront, tan).normalize();
    side.crossVectors(tan, up).normalize();
    const gYaw = Math.atan2(tan.x, tan.z);

    const gFront = new THREE.Mesh(gFrontGeo, boxMarkMat);
    gFront.position.set(pt.x + side.x * gx, pt.y + 0.125, pt.z + side.z * gx);
    gFront.rotation.y = gYaw;
    group.add(gFront);

    curve.getPointAt(tSide, pt);
    curve.getTangentAt(tSide, tan).normalize();
    side.crossVectors(tan, up).normalize();
    const sYaw = Math.atan2(tan.x, tan.z);
    for (const sgn of [-1, 1]) {
      const gSide = new THREE.Mesh(gSideGeo, boxMarkMat);
      const lat = gx + sgn * 1.15;
      gSide.position.set(pt.x + side.x * lat, pt.y + 0.125, pt.z + side.z * lat);
      gSide.rotation.y = sYaw;
      group.add(gSide);
    }
  }

  // ---- Start / Finish Gantry with 5 Live 3D Start Lights & Sponsor Truss
  const gantryTex = makeBannerTexture('BAHRAIN INTERNATIONAL CIRCUIT · F1 2026', '#101521', '#ffffff', '#e10600');
  const gantry = new THREE.Mesh(
    new THREE.BoxGeometry(22, 2.6, 2.4),
    new THREE.MeshBasicMaterial({ map: gantryTex }),
  );
  placeAlong(gantry, 0, 0, sfPt.y + 9.0);

  const startLightMats: THREE.MeshBasicMaterial[] = [];
  for (let l = 0; l < 5; l++) {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.5, 0.5), pitDarkMat);
    placeAlong(housing, -4.4 + l * 2.2, -1.25, sfPt.y + 7.4);
    const mat = new THREE.MeshBasicMaterial({ color: 0x220808 });
    startLightMats.push(mat);
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.35, 10), mat);
    pod.geometry.rotateX(Math.PI / 2);
    placeAlong(pod, -4.4 + l * 2.2, -1.42, sfPt.y + 7.4);
  }
  for (const dx of [-10.5, 10.5]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(1.1, 9.6, 1.3), pitDarkMat);
    placeAlong(leg, dx, 0, sfPt.y + 4.8);
  }

  // ---- Iconic Bahrain Sweeping White Arched Overpass Bridges (Main Straight + Back Straight)
  const buildBridge = (tPos: number, label: string, accent: string) => {
    const bp = curve.getPointAt(tPos);
    const bt = curve.getTangentAt(tPos).normalize();
    const byaw = Math.atan2(bt.x, bt.z);
    const bGrp = new THREE.Group();
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(30, 3.2, 6.2),
      new THREE.MeshBasicMaterial({ map: makeBannerTexture(label, '#0c1c36', '#ffffff', accent) }),
    );
    deck.position.y = 9.4;
    bGrp.add(deck);
    const arch = new THREE.Mesh(
      new THREE.TorusGeometry(15.5, 0.55, 6, 18, Math.PI),
      new THREE.MeshLambertMaterial({ color: 0xf8fafc }),
    );
    arch.position.y = 9.8;
    bGrp.add(arch);
    for (const dx of [-15.2, 15.2]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(1.8, 10.5, 5.2), pitStoneMat);
      pier.position.set(dx, 5.2, 0);
      bGrp.add(pier);
    }
    bGrp.position.set(bp.x, bp.y, bp.z);
    bGrp.rotation.y = byaw;
    group.add(bGrp);
  };
  // Real Bahrain landmarks: overpass bridge on the main straight (T15->T1) & on the T10->T11 back straight
  buildBridge(0.132, 'SAKHIR · FORMULA 1', '#00d2ff');
  buildBridge(0.590, 'BAHRAIN GP · LIVE', '#e10600');

  // ---- Iconic 7-Story Sakhir Tower (Signature BIC Spiral Desert Minaret Centerpiece!)
  const sakhirTower = new THREE.Group();
  const towerWhite = new THREE.MeshLambertMaterial({ color: 0xf4f6fa });
  const towerGold = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const towerAccent = new THREE.MeshBasicMaterial({ color: 0xe10600 });

  const plazaBase = new THREE.Mesh(new THREE.CylinderGeometry(16, 18, 3.5, 16), pitStoneMat);
  plazaBase.position.y = 1.75;
  sakhirTower.add(plazaBase);

  const lowerShaft = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 10.5, 28, 12), towerWhite);
  lowerShaft.position.y = 17;
  sakhirTower.add(lowerShaft);

  const upperShaft = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 6.8, 22, 12), towerWhite);
  upperShaft.position.y = 42;
  sakhirTower.add(upperShaft);

  // Fluted vertical architectural ribs wrapping Sakhir Tower
  for (let r = 0; r < 6; r++) {
    const a = (r / 6) * Math.PI * 2;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.9, 52, 2.2), pitStoneMat);
    rib.position.set(Math.sin(a) * 7.4, 28, Math.cos(a) * 7.4);
    rib.rotation.y = a;
    sakhirTower.add(rib);
  }

  // Illuminated VIP Observation Glass Crown + Spire
  const obsRing = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 6.2, 7.5, 16), vipGlassMat);
  obsRing.position.y = 55;
  sakhirTower.add(obsRing);

  const crownHalo = new THREE.Mesh(new THREE.TorusGeometry(11.6, 0.55, 8, 20), towerGold);
  crownHalo.rotation.x = Math.PI / 2;
  crownHalo.position.y = 58.6;
  sakhirTower.add(crownHalo);

  const crownRed = new THREE.Mesh(new THREE.TorusGeometry(9.6, 0.35, 6, 18), towerAccent);
  crownRed.rotation.x = Math.PI / 2;
  crownRed.position.y = 51.6;
  sakhirTower.add(crownRed);

  const spire = new THREE.Mesh(new THREE.ConeGeometry(1.6, 14, 8), towerWhite);
  spire.position.y = 65.5;
  sakhirTower.add(spire);
  placeAlong(sakhirTower, -108, 120, sfPt.y);

  // ---- Braking Marker Boards (150m, 100m, 50m) into Major Bahrain Heavy Braking Zones (T1, T4, T11, T14)
  const boardMats = [150, 100, 50].map((m) => ({
    dist: m,
    mat: new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(m) }),
  }));
  const boardGeo = new THREE.BoxGeometry(1.5, 1.35, 0.16);
  // Real heavy braking zones on the 1:1 layout: T1 (Michael Schumacher), T4, T11, T14
  const brakingApexTs = [0.1444, 0.2917, 0.6500, 0.9222];
  for (const apexT of brakingApexTs) {
    for (const bm of boardMats) {
      const bt = (apexT - bm.dist / length + 1) % 1;
      curve.getPointAt(bt, pt);
      curve.getTangentAt(bt, tan).normalize();
      side.crossVectors(tan, up).normalize();
      const bx = pt.x + side.x * (HALF_WIDTH + 3.4);
      const bz = pt.z + side.z * (HALF_WIDTH + 3.4);
      const board = new THREE.Mesh(boardGeo, bm.mat);
      board.position.set(bx, pt.y + 1.15, bz);
      board.rotation.y = Math.atan2(tan.x, tan.z);
      group.add(board);
    }
  }

  // ---- 5 Real Bahrain Grandstands (Main, Turn 1, University, Batelco, Victory) — auto-cleared off asphalt
  const crowdMat = new THREE.MeshLambertMaterial({ map: makeCrowdTexture() });
  const standMats = {
    concrete: new THREE.MeshLambertMaterial({ color: 0x5c6678 }),
    sail: new THREE.MeshLambertMaterial({ color: 0xf4f7fb }),
    mast: new THREE.MeshLambertMaterial({ color: 0x94a3b8 }),
    glass: vipGlassMat,
    accentRed: bahrainRedMat,
  };

  const stands: THREE.Group[] = [];
  const placeStand = (t: number, sideSign: number, w: number, d: number, h: number, isMain = false) => {
    const p = curve.getPointAt(t);
    const tg = curve.getTangentAt(t).normalize();
    const s = new THREE.Vector3().crossVectors(tg, up).normalize().multiplyScalar(sideSign);
    let off = 32;
    let x = p.x + s.x * off;
    let z = p.z + s.z * off;
    while (minDistToTrack(x, z) < d * 0.5 + 24 && off < 170) {
      off += 4;
      x = p.x + s.x * off;
      z = p.z + s.z * off;
    }
    const stand = createBahrainGrandstand(w, d, h, crowdMat, standMats, isMain);
    stand.position.set(x, GROUND_Y + 0.5, z);
    stand.rotation.y = Math.atan2(p.x - x, p.z - z);
    group.add(stand);
    stands.push(stand);
  };

  const outward = (t: number) => Math.sign(curvatureProfile[Math.floor(t * SPEED_BINS) % SPEED_BINS]) || 1;
  const sfYawSign = -1; // grandstands opposite the pit complex sit on the OUTSIDE (-lateral)
  placeStand(0.045, sfYawSign, 255, 28, 22, true); // 1. Main Grandstand (opposite Pit Building)
  placeStand(0.150, outward(0.150), 160, 24, 19); // 2. Turn 1 (Michael Schumacher) Grandstand
  placeStand(0.300, outward(0.300), 140, 22, 17); // 3. University / Turn 4 Grandstand
  placeStand(0.452, outward(0.452), 130, 22, 16); // 4. Batelco Grandstand (Technical Infield, T8/T9)
  placeStand(0.935, outward(0.935), 135, 22, 17); // 5. Victory Grandstand (Final Corner)

  // 3D Chibi-style spectators on all 5 stands (single InstancedMesh — super lightweight!)
  const perStand = 140;
  const specGeo = new THREE.BoxGeometry(0.85, 1.35, 0.85);
  const spec = new THREE.InstancedMesh(specGeo, new THREE.MeshLambertMaterial(), perStand * stands.length);
  const palette = [0xe10600, 0x00d2ff, 0xff8700, 0xffd500, 0xf8fafc, 0x10b981, 0xec4899].map((c) => new THREE.Color(c));
  const dummy = new THREE.Object3D();
  let k = 0;
  for (const st of stands) {
    st.updateMatrixWorld(true);
    const box = (st.children[0] as THREE.Mesh).geometry as THREE.BoxGeometry;
    const w = box.parameters.width;
    const d = box.parameters.depth;
    const h = box.parameters.height / 0.34;
    for (let n = 0; n < perStand; n++) {
      const row = n % 7;
      const col = Math.floor(n / 7);
      const u = (col + 0.5) / (perStand / 7);
      const lx = -w / 2 + 4 + u * (w - 8);
      const lz = d * 0.38 - row * (d * 0.75) / 7;
      const ly = h * 0.33 + row * (h * 0.5) / 7 + 0.8;
      dummy.position.set(lx, ly, lz).applyMatrix4(st.matrixWorld);
      dummy.rotation.set(0, st.rotation.y, 0);
      dummy.updateMatrix();
      spec.setMatrixAt(k, dummy.matrix);
      spec.setColorAt(k, palette[(n * 5 + row) % palette.length]);
      k++;
    }
  }
  spec.instanceMatrix.needsUpdate = true;
  if (spec.instanceColor) spec.instanceColor.needsUpdate = true;
  group.add(spec);

  // ---- Continuous Bahrain TecPro Barriers — single InstancedMesh
  const barrierOffset = HALF_WIDTH + KERB_WIDTH + APRON_WIDTH + 0.6;
  const barrierStep = 6;
  const maxBarriers = Math.ceil(length / barrierStep) * 2;
  const barriers = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.95, 1.15, barrierStep * 0.98),
    new THREE.MeshLambertMaterial(),
    maxBarriers,
  );
  const bColors = [new THREE.Color(0xc8102e), new THREE.Color(0xf4f6f8), new THREE.Color(0x1f63a6)];
  let bc = 0;
  for (let d = 0; d < length; d += barrierStep) {
    const t = d / length;
    curve.getPointAt(t, pt);
    curve.getTangentAt(t, tan).normalize();
    side.crossVectors(tan, up).normalize();
    for (const sgn of [-1, 1]) {
      // Keep the INSIDE (+1 side) open for the pit-lane complex around S/F
      if (sgn === 1 && inPitLaneZone(t)) continue;
      const x = pt.x + side.x * barrierOffset * sgn;
      const z = pt.z + side.z * barrierOffset * sgn;
      if (minDistToTrack(x, z) < barrierOffset - 1.5) continue;
      dummy.position.set(x, pt.y + 0.58, z);
      dummy.rotation.set(0, Math.atan2(tan.x, tan.z), 0);
      dummy.updateMatrix();
      barriers.setMatrixAt(bc, dummy.matrix);
      barriers.setColorAt(bc, bColors[Math.floor(d / (barrierStep * 3)) % 3]);
      bc++;
    }
  }
  barriers.count = bc;
  barriers.instanceMatrix.needsUpdate = true;
  if (barriers.instanceColor) barriers.instanceColor.needsUpdate = true;
  group.add(barriers);

  // ---- 44 Iconic Bahrain Curved-Neck Floodlight Towers (InstancedMesh = only 3 draw calls total!)
  const FLOOD_COUNT = 44;
  const poleGeo = new THREE.CylinderGeometry(0.32, 0.55, 25, 6);
  poleGeo.translate(0, 12.5, 0);
  const neckGeo = new THREE.BoxGeometry(0.45, 0.5, 4.8);
  neckGeo.translate(0, 25.0, 2.1);
  const lampGeo = new THREE.BoxGeometry(5.2, 1.6, 0.9);
  lampGeo.translate(0, 24.8, 4.4);

  const polesInst = new THREE.InstancedMesh(poleGeo, new THREE.MeshLambertMaterial({ color: 0x9aa5b8 }), FLOOD_COUNT);
  const necksInst = new THREE.InstancedMesh(neckGeo, new THREE.MeshLambertMaterial({ color: 0x7c8799 }), FLOOD_COUNT);
  const lampsInst = new THREE.InstancedMesh(lampGeo, new THREE.MeshBasicMaterial({ color: 0xfff8e2 }), FLOOD_COUNT);
  const glowMat = new THREE.SpriteMaterial({
    map: makeFloodlightGlowTexture(),
    color: 0xfff3cf,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  let fc = 0;
  for (let i = 0; i < FLOOD_COUNT; i++) {
    const t = i / FLOOD_COUNT;
    curve.getPointAt(t, pt);
    curve.getTangentAt(t, tan).normalize();
    side.crossVectors(tan, up).normalize();
    const sgn = i % 2 === 0 ? 1 : -1;
    // Never place a floodlight pylon on the pit-lane side inside the pit complex
    if (sgn === 1 && inPitLaneZone(t)) continue;
    const off = sgn * (barrierOffset + 6.5);
    const x = pt.x + side.x * off;
    const z = pt.z + side.z * off;
    if (minDistToTrack(x, z) < barrierOffset + 3) continue;
    const yawToTrack = Math.atan2(pt.x - x, pt.z - z);
    dummy.position.set(x, GROUND_Y, z);
    dummy.rotation.set(0, yawToTrack, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    polesInst.setMatrixAt(fc, dummy.matrix);
    necksInst.setMatrixAt(fc, dummy.matrix);
    lampsInst.setMatrixAt(fc, dummy.matrix);

    // Lightweight additive twilight floodlight halo sprite on every alternate pylon
    if (fc % 2 === 0) {
      const sp = new THREE.Sprite(glowMat);
      sp.position.set(x + Math.sin(yawToTrack) * 4.4, GROUND_Y + 24.8, z + Math.cos(yawToTrack) * 4.4);
      sp.scale.set(13, 13, 1);
      group.add(sp);
    }
    fc++;
  }
  polesInst.count = fc;
  necksInst.count = fc;
  lampsInst.count = fc;
  polesInst.instanceMatrix.needsUpdate = true;
  necksInst.instanceMatrix.needsUpdate = true;
  lampsInst.instanceMatrix.needsUpdate = true;
  group.add(polesInst, necksInst, lampsInst);

  // ---- Sculpted Multi-Frond Arching Bahrain Date Palms (2 InstancedMeshes around Paddock Oasis & Desert)
  const palmCount = 190;
  const trunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.26, 0.52, 9.4, 6).translate(0, 4.7, 0),
    new THREE.MeshLambertMaterial({ color: 0x7b5b3c }),
    palmCount,
  );
  const crownGeo = buildDatePalmCanopyGeometry();
  crownGeo.translate(0, 9.3, 0);
  const crowns = new THREE.InstancedMesh(
    crownGeo,
    new THREE.MeshLambertMaterial({ color: 0x3b7632, side: THREE.DoubleSide }),
    palmCount,
  );
  let pc = 0;
  let seed = 11;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let tries = 0; tries < 2400 && pc < palmCount; tries++) {
    const clustered = tries % 3 === 0;
    const x = clustered ? sfPt.x - 240 + rnd() * 460 : (rnd() - 0.5) * 1650;
    const z = clustered ? sfPt.z - 150 - rnd() * 320 : (rnd() - 0.5) * 1650;
    if (minDistToTrack(x, z) < 46) continue;
    // Keep the pit complex / paddock footprint clear of palms
    if (x > sfPt.x - 270 && x < sfPt.x + 230 && z > sfPt.z - 135 && z < sfPt.z + 30) continue;
    const s = 0.8 + rnd() * 0.65;
    dummy.position.set(x, GROUND_Y, z);
    dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    trunks.setMatrixAt(pc, dummy.matrix);
    crowns.setMatrixAt(pc, dummy.matrix);
    pc++;
  }
  trunks.count = pc;
  crowns.count = pc;
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  group.add(trunks, crowns);

  // ---- Trackside Broadcast TV Camera Towers (10 authentic angles covering all 15 turns)
  const broadcastCams: BroadcastCam[] = [];
  const camSpec = [
    { t: 0.06, sideSign: -1, off: 26, h: 11.5, fov: 35 }, // Start/Finish & pit building
    { t: 0.150, sideSign: -1, off: 30, h: 13.5, fov: 31 }, // Turn 1 Michael Schumacher
    { t: 0.210, sideSign: 1, off: 28, h: 12.5, fov: 34 }, // T3 -> T4 uphill straight
    { t: 0.292, sideSign: 1, off: 30, h: 14, fov: 32 }, // Turn 4 uphill hairpin
    { t: 0.371, sideSign: -1, off: 28, h: 13, fov: 33 }, // Turns 5-6-7 esses
    { t: 0.431, sideSign: -1, off: 30, h: 14, fov: 31 }, // Turn 8 hairpin
    { t: 0.509, sideSign: 1, off: 28, h: 13.5, fov: 33 }, // Turns 9-10 off-camber double left
    { t: 0.650, sideSign: 1, off: 30, h: 13, fov: 34 }, // Turn 11 back-straight hairpin
    { t: 0.775, sideSign: -1, off: 26, h: 12, fov: 35 }, // Turn 13
    { t: 0.930, sideSign: 1, off: 28, h: 13.5, fov: 34 }, // Turns 14-15 final complex
  ];
  for (const spec of camSpec) {
    const p = curve.getPointAt(spec.t);
    const tg = curve.getTangentAt(spec.t).normalize();
    const s = new THREE.Vector3().crossVectors(tg, up).normalize().multiplyScalar(spec.sideSign);
    let off = spec.off;
    let x = p.x + s.x * off;
    let z = p.z + s.z * off;
    while (minDistToTrack(x, z) < 22 && off < 90) {
      off += 4;
      x = p.x + s.x * off;
      z = p.z + s.z * off;
    }
    broadcastCams.push({ t: spec.t, pos: new THREE.Vector3(x, p.y + spec.h, z), fov: spec.fov });
  }

  let visualClock = 0;

  const pitEdges = createTaperedPitRibbonEdges(
    PIT_LANE_START_T,
    PIT_LANE_END_T,
    PIT_INNER_LAT,
    PIT_OUTER_LAT,
    HALF_WIDTH,
  );

  return {
    group,
    curve,
    length,
    halfWidth: HALF_WIDTH,
    kerbWidth: KERB_WIDTH,
    minimapPoints,
    pitLaneInfo: {
      entryT: PIT_ENTRY_T,
      wallStartT: WALL_START_T,
      wallEndT: WALL_END_T,
      exitT: PIT_EXIT_T,
      fastLaneOffset: FAST_LANE_OFFSET,
      boxLaneOffset: BOX_LANE_OFFSET,
      scParkT: (teamBoxes.CAD + 22 / length) % 1,
      speedLimitStartT: 0.00082,
      speedLimitEndT: 0.08396,
      garageBayOffset: BAY_FACADE_LAT + 0.8,
      garageBaySpanM: GARAGE_BAY_SPAN_M,
      laneStartT: PIT_LANE_START_T,
      laneEndT: PIT_LANE_END_T,
      pitInnerLat: PIT_INNER_LAT,
      pitOuterLat: PIT_OUTER_LAT,
      pitEdgeLeftAt: pitEdges.leftAt,
      pitEdgeRightAt: pitEdges.rightAt,
      teamBoxes,
      teamColors,
    },
    broadcastCams,
    circuitLabel: 'BAHRAIN GP',
    setStartLights(n: number) {
      for (let i = 0; i < 5; i++) {
        if (n < 0) startLightMats[i].color.setHex(0x00d2ff);
        else if (i < n) startLightMats[i].color.setHex(0xff1e1e);
        else startLightMats[i].color.setHex(0x220808);
      }
    },
    setTrackWetness(wetness: number) {
      const w = THREE.MathUtils.clamp(wetness, 0, 1);
      roadMat.color.setHex(0xffffff).lerp(new THREE.Color(0x52627a), w);
      roadMat.specular.setHex(0x182030).lerp(new THREE.Color(0x93c5fd), w);
      roadMat.shininess = THREE.MathUtils.lerp(18, 120, w);
      pitAsphaltMat.color.setHex(0x323842).lerp(new THREE.Color(0x1a2230), w);
      pitAsphaltMat.specular.setHex(0x141b28).lerp(new THREE.Color(0x93c5fd), w);
      pitAsphaltMat.shininess = THREE.MathUtils.lerp(16, 100, w);
    },
    updateVisuals(dt: number) {
      visualClock += dt;
      // Subtle shimmering twilight glow on Sakhir Tower VIP crown & lively crowd cheer bob
      const pulse = 0.85 + Math.sin(visualClock * 2.2) * 0.15;
      towerGold.color.setRGB(0.22 * pulse, 0.74 * pulse, 0.98 * pulse);
      spec.position.y = Math.sin(visualClock * 4.5) * 0.08;
    },
    getTargetSpeedKmh: speedAt,
    getCurvatureAt,
    getIdealLaneAt,
    isStraightAt(t: number) {
      return speedAt(t) > 245;
    },
  };
}
