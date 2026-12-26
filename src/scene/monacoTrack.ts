import * as THREE from 'three';
import { buildMonacoTrackProfile, MONACO_HALF_WIDTH, MONACO_KERB_WIDTH } from '../sim/monacoGeometry';
import type { BahrainTrack, BroadcastCam } from './bahrainTrack';
import { MONACO_OSM } from './monacoOsmFeatures';
import {
  DEFAULT_GARAGE_TEAMS,
  DEFAULT_TEAM_COLORS,
  GARAGE_BAY_SPAN_M,
  type TrackFrame,
  buildDatePalmCanopyGeometry,
  buildRibbonGeometry,
  indexedVertexNormals,
  canvasTex,
  createGrandstand,
  createTrackClearanceHelper,
  makeAsphaltTexture,
  makeBannerTexture,
  makeCheckeredLineTexture,
  makeCrowdTexture,
  makeKerbTexture,
  buildTeamGarageBays,
  sampleTrackFrame,
  validateIndexedGeometries,
} from './trackShared';

/**
 * Circuit de Monaco (Monte Carlo, Round 8, DAY, 78 laps, 3,337 m).
 * 1:1 OSM centreline (relation 148194), pit lane (`MONACO_OSM.pit` / `exit`), coastline,
 * temporary pit building (`MONACO_OSM.garage`), Olympic pool (`MONACO_OSM.pool`), and 306
 * OSM city footprints.
 *
 * Visual architecture:
 *  - Continuous French Riviera hillside heightfield rising behind Monte Carlo & Casino Square
 *    (strictly clamped below track/pit surfaces — zero viaduct gaps or poke-throughs) + extruded
 *    Port Hercule stone harbor quay walls meeting shimmering Mediterranean azure water.
 *  - Grounded Start Lights Gantry (`MONACO GP · MONTE CARLO`), multi-tier F1 Pit & Paddock Club
 *    complex with 11 illuminated team garages & overhead signs facing the harbor pit lane.
 *  - Iconic Monte Carlo landmarks: Belle Epoque Casino de Monte-Carlo with twin verdigris domes,
 *    Fairmont Monte Carlo luxury hotel with rooftop turquoise pool, La Rascasse red-and-white
 *    awning pavilion, Louis II Tunnel with arched portals & sea-side colonnade pillars, and
 *    Stade Nautique Rainier III Olympic pool with painted lanes.
 *  - Multi-part moored Mediterranean superyachts in Port Hercule + sunlit Riviera cityscape +
 *    500+ instanced date palms & Italian cypresses.
 */
const SF_T = 0.06;
const ENTRY_T = 0.954;
const EXIT_T = 0.14;
const PIT_REJOIN_T = 0.068;
const PIT_EXIT_START_T = 0.112;
const WALL_START_T = 0.976;
const WALL_END_T = 0.057;
/** Metres of surveyed way at the start / end replaced by one round bend; reach of the bend handles (x chord). */
const PIT_ROAD_BENDS_M = [86, 60] as const;
const PIT_EXIT_BENDS_M = [34, 34] as const;
const PIT_BEND_ROUNDING = 0.4;
const FAST = 20;
const BOX = FAST - 4.85;
/** Garage doors: metres left of the pit fast lane; bays are 7.2 m deep like at the other circuits. */
const GARAGE_FRONT = FAST - BOX + 3.1;
const GARAGE_DEPTH = 7.2;
const GARAGE_WALL_H = 4.2;
const FIRST_BOX_T = 0.981;
const BOX_STEP_T = 0.0056;
/** Low wall between pit road and harbour side (m right of the fast lane). */
const PIT_FAST_SHIFT = 1.05;
const PIT_WALL_REL = 3.35 - PIT_FAST_SHIFT;
const GROUND_Y = -0.5;
const QUAY_Y = 4.05;
const SAMPLES = 800;
const APRON = 1.1;
const wrap = (t: number) => ((t % 1) + 1) % 1;

/**
 * Same frames as `sampleTrackFrame()`, for thousands of samples on one closed centripetal curve: the polynomial of
 * each curve segment is worked out once instead of three times per frame.
 */
function buildUniformFrames(curve: THREE.CatmullRomCurve3, count: number): TrackFrame[] {
  const pts = curve.points;
  const n = pts.length;
  const poly = new Float64Array(n * 9);
  const ready = new Uint8Array(n);
  const up = new THREE.Vector3(0, 1, 0);
  const build = (s: number) => {
    const p0 = pts[(s - 1 + n) % n];
    const p1 = pts[s];
    const p2 = pts[(s + 1) % n];
    const p3 = pts[(s + 2) % n];
    let dt0 = Math.pow(p0.distanceToSquared(p1), 0.25);
    let dt1 = Math.pow(p1.distanceToSquared(p2), 0.25);
    let dt2 = Math.pow(p2.distanceToSquared(p3), 0.25);
    if (dt1 < 1e-4) dt1 = 1;
    if (dt0 < 1e-4) dt0 = dt1;
    if (dt2 < 1e-4) dt2 = dt1;
    for (let a = 0; a < 3; a++) {
      const x0 = p0.getComponent(a);
      const x1 = p1.getComponent(a);
      const x2 = p2.getComponent(a);
      const x3 = p3.getComponent(a);
      const t1 = ((x1 - x0) / dt0 - (x2 - x0) / (dt0 + dt1) + (x2 - x1) / dt1) * dt1;
      const t2 = ((x2 - x1) / dt1 - (x3 - x1) / (dt1 + dt2) + (x3 - x2) / dt2) * dt1;
      poly[s * 9 + a * 3] = t1;
      poly[s * 9 + a * 3 + 1] = -3 * x1 + 3 * x2 - 2 * t1 - t2;
      poly[s * 9 + a * 3 + 2] = 2 * x1 - 2 * x2 + t1 + t2;
    }
    ready[s] = 1;
  };
  const point = (u: number, out: THREE.Vector3): THREE.Vector3 => {
    const p = n * u;
    const whole = Math.floor(p);
    const w = p - whole;
    const s = whole % n;
    if (ready[s] === 0) build(s);
    const w2 = w * w;
    const w3 = w2 * w;
    const c = pts[s];
    const k = s * 9;
    return out.set(
      c.x + poly[k] * w + poly[k + 1] * w2 + poly[k + 2] * w3,
      c.y + poly[k + 3] * w + poly[k + 4] * w2 + poly[k + 5] * w3,
      c.z + poly[k + 6] * w + poly[k + 7] * w2 + poly[k + 8] * w3,
    );
  };
  const arcLengths = curve.getLengths();
  const totalLen = arcLengths[arcLengths.length - 1];
  const divCount = arcLengths.length - 1;
  const frames: TrackFrame[] = new Array(count);
  const tmpA = new THREE.Vector3();
  let seg = 0;
  for (let i = 0; i < count; i++) {
    const targetLen = (i / count) * totalLen;
    while (seg < divCount - 1 && arcLengths[seg + 1] < targetLen) seg++;
    const l0 = arcLengths[seg];
    const l1 = arcLengths[seg + 1];
    const frac = l1 > l0 ? (targetLen - l0) / (l1 - l0) : 0;
    const u = (seg + frac) / divCount;
    const pos = point(u, new THREE.Vector3());
    const tan = point(Math.min(1, u + 0.0001), new THREE.Vector3());
    tan.sub(point(Math.max(0, u - 0.0001), tmpA)).normalize();
    const right = new THREE.Vector3().crossVectors(tan, up);
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    else right.normalize();
    frames[i] = { pos, tan, right };
  }
  return frames;
}

/** Fast indexed vertical prism matching THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false }). */
function buildPrismGeometry(points: number[][], height: number): THREE.BufferGeometry {
  let n = points.length;
  // Drop consecutive duplicate vertices (including closing duplicate if present)
  const contour: THREE.Vector2[] = [];
  for (let i = 0; i < n; i++) {
    const x = points[i][0] * 1.005;
    const y = -points[i][1] * 1.005;
    if (contour.length > 0) {
      const prev = contour[contour.length - 1];
      if (Math.abs(x - prev.x) < 1e-6 && Math.abs(y - prev.y) < 1e-6) continue;
    }
    contour.push(new THREE.Vector2(x, y));
  }
  if (contour.length > 1) {
    const first = contour[0];
    const last = contour[contour.length - 1];
    if (Math.abs(first.x - last.x) < 1e-6 && Math.abs(first.y - last.y) < 1e-6) contour.pop();
  }
  n = contour.length;
  // Ensure counter-clockwise winding for outward side normals (matches ExtrudeGeometry)
  let signedArea = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    signedArea += contour[j].x * contour[i].y - contour[i].x * contour[j].y;
  }
  if (signedArea < 0) contour.reverse();

  const faces = THREE.ShapeUtils.triangulateShape(contour, []);
  const totalVerts = n + n * 4;
  const pos = new Float32Array(totalVerts * 3);
  const nrm = new Float32Array(totalVerts * 3);
  const idxCount = faces.length * 3 + n * 6;
  const idx = totalVerts < 65535 ? new Uint16Array(idxCount) : new Uint32Array(idxCount);

  // Top cap (+Z normal maps to +Y world when rotated -PI/2 around X)
  for (let i = 0; i < n; i++) {
    const p = contour[i];
    const o = i * 3;
    pos[o] = p.x;
    pos[o + 1] = p.y;
    pos[o + 2] = height;
    nrm[o] = 0;
    nrm[o + 1] = 0;
    nrm[o + 2] = 1;
  }
  let ip = 0;
  for (let f = 0; f < faces.length; f++) {
    const tri = faces[f];
    idx[ip++] = tri[0];
    idx[ip++] = tri[1];
    idx[ip++] = tri[2];
  }

  // Side walls with crisp flat outward normals (CCW contour -> outward normal is (dy, -dx, 0))
  let vOff = n;
  for (let i = 0; i < n; i++) {
    const a = contour[i];
    const b = contour[(i + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const inv = 1 / (Math.hypot(dx, dy) || 1);
    const nx = dy * inv;
    const ny = -dx * inv;

    const p0 = vOff * 3;
    pos[p0] = a.x; pos[p0 + 1] = a.y; pos[p0 + 2] = 0;
    pos[p0 + 3] = b.x; pos[p0 + 4] = b.y; pos[p0 + 5] = 0;
    pos[p0 + 6] = b.x; pos[p0 + 7] = b.y; pos[p0 + 8] = height;
    pos[p0 + 9] = a.x; pos[p0 + 10] = a.y; pos[p0 + 11] = height;
    for (let k = 0; k < 4; k++) {
      const no = (vOff + k) * 3;
      nrm[no] = nx;
      nrm[no + 1] = ny;
      nrm[no + 2] = 0;
    }
    idx[ip++] = vOff;
    idx[ip++] = vOff + 1;
    idx[ip++] = vOff + 2;
    idx[ip++] = vOff;
    idx[ip++] = vOff + 2;
    idx[ip++] = vOff + 3;
    vOff += 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  return geo;
}

/** Seamless shimmering Mediterranean azure sea canvas texture (zero tile seams). */
function makeMediterraneanSeaTexture(): THREE.CanvasTexture {
  const tex = canvasTex(512, 512, (ctx) => {
    ctx.fillStyle = '#0e5e8a';
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = 'rgba(170,230,255,0.12)';
    for (let i = 0; i < 550; i += 3) {
      const x = (i * 173 + ((i * 29) % 17)) % 512;
      const y = (i * 97 + ((i * 19) % 13)) % 512;
      const w = 14 + (i % 18);
      ctx.fillRect(x, y, w, 1.5);
      if (x + w > 512) ctx.fillRect(x - 512, y, w, 1.5);
    }
    ctx.fillStyle = 'rgba(5,40,66,0.10)';
    for (let i = 0; i < 550; i++) {
      if (i % 3 === 0) continue;
      const x = (i * 173 + ((i * 29) % 17)) % 512;
      const y = (i * 97 + ((i * 19) % 13)) % 512;
      const w = 14 + (i % 18);
      ctx.fillRect(x, y, w, 1.5);
      if (x + w > 512) ctx.fillRect(x - 512, y, w, 1.5);
    }
  });
  tex.repeat.set(24, 24);
  return tex;
}

/** Sunlit Belle Epoque French Riviera building facade with French balconies & warm shutters. */
function makeRivieraFacadeTexture(): THREE.CanvasTexture {
  return canvasTex(
    128,
    128,
    (ctx) => {
      ctx.fillStyle = '#efe6d5';
      ctx.fillRect(0, 0, 128, 128);
      for (let y = 4; y < 128; y += 22) {
        // Horizontal limestone cornice ledge
        ctx.fillStyle = '#d4c8b4';
        ctx.fillRect(0, y + 17, 128, 3);
        ctx.fillStyle = 'rgba(0,0,0,0.14)';
        ctx.fillRect(0, y + 20, 128, 1);
        for (let x = 5; x < 124; x += 20) {
          // Warm Mediterranean shutters flanking tall French window
          ctx.fillStyle = '#8b9987';
          ctx.fillRect(x, y + 1, 3, 14);
          ctx.fillRect(x + 12, y + 1, 3, 14);
          // Glass pane
          ctx.fillStyle = '#385870';
          ctx.fillRect(x + 3, y + 1, 9, 14);
          ctx.fillStyle = '#86b8ce';
          ctx.fillRect(x + 4, y + 2, 3, 12);
          ctx.fillRect(x + 8, y + 2, 3, 12);
          // Wrought-iron balcony railing
          ctx.fillStyle = '#2c3238';
          ctx.fillRect(x + 1, y + 12, 13, 2);
        }
      }
    },
    { repeat: false },
  );
}

/** Olympic swimming pool water texture with crisp white painted lanes. */
function makePoolTexture(): THREE.CanvasTexture {
  return canvasTex(
    256,
    256,
    (ctx) => {
      ctx.fillStyle = '#18b8d4';
      ctx.fillRect(0, 0, 256, 256);
      // Subtle water caustics
      for (let i = 0; i < 600; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.14)' : 'rgba(0,115,145,0.12)';
        ctx.fillRect((i * 73) % 256, (i * 41) % 256, 10, 3);
      }
      // 8 Olympic lane lines
      for (let lane = 1; lane < 8; lane++) {
        const x = (lane * 256) / 8;
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.fillRect(x - 1, 14, 2, 228);
        ctx.fillStyle = '#e11d48';
        ctx.fillRect(x - 1.5, 14, 3, 26);
        ctx.fillRect(x - 1.5, 216, 3, 26);
      }
      // Crisp white pool rim
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, 248, 248);
    },
    { repeat: false },
  );
}

/** Sleek pointed-bow Mediterranean superyacht hull geometry (centered, +Z = bow). */
function buildYachtHullGeometry(): THREE.BufferGeometry {
  const hullPts: number[][] = [
    [-0.46 / 1.005, 0.5 / 1.005],
    [0.46 / 1.005, 0.5 / 1.005],
    [0.5 / 1.005, -0.14 / 1.005],
    [0.24 / 1.005, -0.4 / 1.005],
    [0.0, -0.56 / 1.005],
    [-0.24 / 1.005, -0.4 / 1.005],
    [-0.5 / 1.005, -0.14 / 1.005],
  ];
  const geo = buildPrismGeometry(hullPts, 1.0);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function setInstY(
  arr: Float32Array,
  idx: number,
  x: number,
  y: number,
  z: number,
  ang: number,
  sx = 1,
  sy = 1,
  sz = 1,
): void {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const o = idx * 16;
  arr[o] = c * sx; arr[o + 1] = 0; arr[o + 2] = -s * sx; arr[o + 3] = 0;
  arr[o + 4] = 0; arr[o + 5] = sy; arr[o + 6] = 0; arr[o + 7] = 0;
  arr[o + 8] = s * sz; arr[o + 9] = 0; arr[o + 10] = c * sz; arr[o + 11] = 0;
  arr[o + 12] = x; arr[o + 13] = y; arr[o + 14] = z; arr[o + 15] = 1;
}

export function createMonacoTrack(): BahrainTrack {
  const group = new THREE.Group();
  const profile = buildMonacoTrackProfile();
  const { curve, length, getHalfWidthAt: hw } = profile;

  // ---- Shared Materials (Sunlit French Riviera & ACM Monte Carlo Palette)
  const limestoneMat = new THREE.MeshLambertMaterial({ color: 0xd4cdc0 });
  const retainingMat = new THREE.MeshLambertMaterial({ color: 0xc2bab0 });
  const whiteMat = new THREE.MeshLambertMaterial({ color: 0xf7f4ee });
  const creamMat = new THREE.MeshLambertMaterial({ color: 0xf2e6cf });
  const terracottaRoofMat = new THREE.MeshLambertMaterial({ color: 0xc06848 });
  const slateRoofMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
  const verdigrisDomeMat = new THREE.MeshLambertMaterial({ color: 0x4d9182 }); // Iconic Casino copper domes!
  const steelMat = new THREE.MeshLambertMaterial({ color: 0x73828e });
  const armcoMat = new THREE.MeshLambertMaterial({ color: 0x9aa6b2 });
  const redMat = new THREE.MeshLambertMaterial({ color: 0xd11f2a }); // Monaco ACM red
  const darkMat = new THREE.MeshLambertMaterial({ color: 0x262d36 });
  const glassMat = new THREE.MeshLambertMaterial({ color: 0x52a8cf, transparent: true, opacity: 0.62 });
  const teakMat = new THREE.MeshLambertMaterial({ color: 0x9e7448 });
  const gardenMat = new THREE.MeshLambertMaterial({ color: 0x3b7a3e });
  const asphaltTex = makeAsphaltTexture('#2e3238', 0.09);
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    roughness: 0.78,
    metalness: 0.08,
  });
  const pitAsphaltMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    color: 0xd0d6de,
    roughness: 0.80,
    metalness: 0.06,
  });
  const edgeMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const kerbMat = new THREE.MeshLambertMaterial({ map: makeKerbTexture('#d11f2a', '#f8fafc') });
  const materialCrowd = new THREE.MeshLambertMaterial({
    map: makeCrowdTexture(['#f8fafc', '#d11f2a', '#2563eb', '#f59e0b', '#0ea5e9', '#1e293b']),
    side: THREE.DoubleSide,
  });

  // ---- Shimmering Mediterranean Azure Sea
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(3600, 3600),
    new THREE.MeshStandardMaterial({
      map: makeMediterraneanSeaTexture(),
      roughness: 0.28,
      metalness: 0.28,
    }),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = GROUND_Y;
  sea.name = 'monaco_sea';
  group.add(sea);

  // ---- Precompute Frames & Clearance Helper (build once, subsample for all ribbons/checks)
  const f1100 = buildUniformFrames(curve, SAMPLES);
  const f550 = f1100.filter((_, i) => i % 2 === 0);
  const f250 = f1100.filter((_, i) => i % 4 === 0);
  const refFrames = f1100.filter((_, i) => i % 10 === 0);
  const clearance = createTrackClearanceHelper(curve, hw, MONACO_KERB_WIDTH, undefined, f550.length, f550);

  // ---- OSM Coastline Polygon & Land Containment Check
  const landPoly = [...MONACO_OSM.coast, [1850, -1850], [-1850, -1850], [-1850, 1650]];
  const landN = landPoly.length;
  const landX = Float64Array.from(landPoly, (p) => p[0] * 1.005);
  const landZ = Float64Array.from(landPoly, (p) => p[1] * 1.005);
  // Coast edges by 40 m z-band, so a containment test only visits the few edges that can cross its z
  const LAND_Z0 = -1880;
  const LAND_BAND = 40;
  const landBands: number[][] = Array.from({ length: 90 }, () => []);
  const landBandOf = (z: number) => Math.max(0, Math.min(89, Math.floor((z - LAND_Z0) / LAND_BAND)));
  for (let i = 0, j = landN - 1; i < landN; j = i++) {
    const last = landBandOf(Math.max(landZ[i], landZ[j]));
    for (let b = landBandOf(Math.min(landZ[i], landZ[j])); b <= last; b++) landBands[b].push(i);
  }
  const onLand = (x: number, z: number): boolean => {
    let inside = false;
    const band = landBands[landBandOf(z)];
    for (let k = 0; k < band.length; k++) {
      const i = band[k];
      const j = i === 0 ? landN - 1 : i - 1;
      const az = landZ[i];
      const bz = landZ[j];
      if (az > z !== bz > z && x < ((landX[j] - landX[i]) * (z - az)) / (bz - az) + landX[i]) inside = !inside;
    }
    return inside;
  };

  // Helper to extrude an OSM polygon upward from baseY
  const polygon = (name: string, points: number[][], y: number, mat: THREE.Material, height = 0) => {
    let geo: THREE.BufferGeometry;
    if (height) {
      geo = buildPrismGeometry(points, height);
    } else {
      const shape = new THREE.Shape();
      points.forEach((p, i) => {
        if (i === 0) shape.moveTo(p[0] * 1.005, -p[1] * 1.005);
        else shape.lineTo(p[0] * 1.005, -p[1] * 1.005);
      });
      shape.closePath();
      geo = new THREE.ShapeGeometry(shape);
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = y;
    mesh.name = name;
    group.add(mesh);
    return mesh;
  };

  // Solid Extruded Port Hercule Quay Platform (y = -0.5 -> +4.05 m: real stone harbor seawalls!)
  polygon('monaco_land', landPoly, GROUND_Y, limestoneMat, QUAY_Y - GROUND_Y);

  // ---- CONTINUOUS FRENCH RIVIERA HILLSIDE TERRAIN (Eliminates floating viaducts & beige desert!)
  const refN = refFrames.length;
  const refX = Float64Array.from(refFrames, (f) => f.pos.x);
  const refY = Float64Array.from(refFrames, (f) => f.pos.y);
  const refZ = Float64Array.from(refFrames, (f) => f.pos.z);
  let refX0 = Infinity;
  let refX1 = -Infinity;
  let refZ0 = Infinity;
  let refZ1 = -Infinity;
  for (let i = 0; i < refN; i++) {
    refX0 = Math.min(refX0, refX[i]);
    refX1 = Math.max(refX1, refX[i]);
    refZ0 = Math.min(refZ0, refZ[i]);
    refZ1 = Math.max(refZ1, refZ[i]);
  }
  /** Lower bound for the distance to the circuit (distance to its bounding box). */
  const boxDist = (x: number, z: number): number => {
    const dx = Math.max(0, refX0 - x, x - refX1);
    const dz = Math.max(0, refZ0 - z, z - refZ1);
    return Math.sqrt(dx * dx + dz * dz);
  };
  // Callers pass points that are on land
  let lastHillDist = Infinity;
  const computeHillY = (x: number, z: number): number => {
    let minNearY = Infinity;
    let minD2 = Infinity;
    let wSum = 0;
    let ySum = 0;
    // Beyond 315 m the track no longer shapes the hill (farMix = 1), so the exact distance is not needed
    const far = boxDist(x, z);
    if (far >= 316) minD2 = far * far;
    for (let i = 0; far < 316 && i < refN; i++) {
      const py = refY[i];
      const dx = x - refX[i];
      const dz = z - refZ[i];
      const d2 = dx * dx + dz * dz;
      if (d2 < minD2) minD2 = d2;
      if (d2 < 46 * 46 && py < minNearY) minNearY = py;
      if (d2 < 420 * 420) {
        const w = 1 / (d2 + 450);
        wSum += w;
        ySum += py * w;
      }
    }
    const dist = Math.sqrt(minD2);
    lastHillDist = dist;
    // Dramatic Riviera coastal mountains rising behind Monte Carlo toward NW/N (-x, -z) & Le Rocher (SW)
    const inlandRise = Math.max(0, (-z - 160) * 0.14 + (-x - 160) * 0.08);
    const rocherLift = Math.max(0, 36 - Math.sqrt((x + 420) * (x + 420) + (z - 560) * (z - 560)) * 0.12);
    const mountainBase =
      QUAY_Y +
      inlandRise +
      rocherLift +
      16 * Math.sin(x * 0.0042 + 0.5) * Math.cos(z * 0.0038 - 0.3) +
      9 * Math.cos((x + z) * 0.006);

    const trackBlend = wSum > 0 ? ySum / wSum : mountainBase;
    const farMix = THREE.MathUtils.clamp((dist - 55) / 260, 0, 1);
    let y = trackBlend * (1 - farMix) + mountainBase * farMix;
    if (dist > 70) {
      y += THREE.MathUtils.clamp((dist - 70) / 180, 0, 1) * (12 + inlandRise * 0.35);
    }
    // Hard safety cap: NEVER poke above ANY nearby track segment!
    if (minNearY < Infinity) {
      const cap = minNearY - 1.35;
      if (y > cap) y = cap;
    }
    // Keep harborfront promenade flush at quay height (never below sea on land)
    return Math.max(QUAY_Y - 0.12, y);
  };

  const T_X0 = -1880;
  const T_X1 = 1880;
  const T_Z0 = -1880;
  const T_Z1 = 1680;
  const T_NX = 52;
  const T_NZ = 52;
  const terrainPos = new Float32Array((T_NX + 1) * (T_NZ + 1) * 3);
  const terrainCols = new Float32Array((T_NX + 1) * (T_NZ + 1) * 3);
  const terrainIdxBuf = new Uint16Array(T_NX * T_NZ * 6);
  let tip = 0;
  const terrainGrid = new Float32Array((T_NX + 1) * (T_NZ + 1));
  const terrainLand = new Uint8Array((T_NX + 1) * (T_NZ + 1));

  for (let j = 0; j <= T_NZ; j++) {
    const z = T_Z0 + ((T_Z1 - T_Z0) * j) / T_NZ;
    for (let i = 0; i <= T_NX; i++) {
      const x = T_X0 + ((T_X1 - T_X0) * i) / T_NX;
      const idx = j * (T_NX + 1) + i;
      const land = onLand(x, z);
      terrainLand[idx] = land ? 1 : 0;
      const y = land ? computeHillY(x, z) : GROUND_Y - 1.2;
      terrainGrid[idx] = y;
      terrainPos[idx * 3] = x;
      terrainPos[idx * 3 + 1] = y;
      terrainPos[idx * 3 + 2] = z;

      // Mediterranean vertex coloring: warm limestone plaza near harbor/streets -> lush Riviera pine-olive hills higher up!
      const elevMix = THREE.MathUtils.clamp((y - 12) / 55, 0, 1);
      const cityNear = land && lastHillDist < 60 ? 1 : 0;
      const greenAmt = cityNear ? elevMix * 0.35 : Math.min(1, 0.25 + elevMix * 0.75);
      terrainCols[idx * 3] = 0.79 + (0.27 - 0.79) * greenAmt;
      terrainCols[idx * 3 + 1] = 0.76 + (0.46 - 0.76) * greenAmt;
      terrainCols[idx * 3 + 2] = 0.69 + (0.24 - 0.69) * greenAmt;
    }
  }
  const cols = T_NX + 1;
  for (let j = 0; j < T_NZ; j++) {
    for (let i = 0; i < T_NX; i++) {
      const a = j * cols + i;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      // Only emit triangles strictly inside land (prevents terrain mounds from spilling into Port Hercule or over the sea!)
      if (!terrainLand[a] || !terrainLand[b] || !terrainLand[c] || !terrainLand[d]) continue;
      if (terrainGrid[a] < QUAY_Y + 0.15 && terrainGrid[b] < QUAY_Y + 0.15 && terrainGrid[c] < QUAY_Y + 0.15 && terrainGrid[d] < QUAY_Y + 0.15)
        continue;
      terrainIdxBuf[tip++] = a;
      terrainIdxBuf[tip++] = c;
      terrainIdxBuf[tip++] = b;
      terrainIdxBuf[tip++] = b;
      terrainIdxBuf[tip++] = c;
      terrainIdxBuf[tip++] = d;
    }
  }
  const terrainIdx = terrainIdxBuf.subarray(0, tip);
  const terrainGeo = new THREE.BufferGeometry();
  terrainGeo.setAttribute('position', new THREE.BufferAttribute(terrainPos, 3));
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(terrainCols, 3));
  terrainGeo.setIndex(new THREE.BufferAttribute(terrainIdx, 1));
  terrainGeo.setAttribute('normal', new THREE.BufferAttribute(indexedVertexNormals(terrainPos, terrainIdx), 3));
  const terrainMesh = new THREE.Mesh(terrainGeo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  terrainMesh.name = 'monaco_terrain';
  group.add(terrainMesh);

  const fastHillY = (x: number, z: number): number => {
    const gx = THREE.MathUtils.clamp(((x - T_X0) / (T_X1 - T_X0)) * T_NX, 0, T_NX - 0.001);
    const gz = THREE.MathUtils.clamp(((z - T_Z0) / (T_Z1 - T_Z0)) * T_NZ, 0, T_NZ - 0.001);
    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    const fx = gx - ix;
    const fz = gz - iz;
    const i00 = iz * cols + ix;
    const y =
      (terrainGrid[i00] * (1 - fx) + terrainGrid[i00 + 1] * fx) * (1 - fz) +
      (terrainGrid[i00 + cols] * (1 - fx) + terrainGrid[i00 + cols + 1] * fx) * fz;
    return Math.max(QUAY_Y, y);
  };

  // ---- MAIN TRACK RIBBONS, SIDEWALKS, RED/WHITE KERBS & STONE RETAINING SKIRTS
  const hw550 = Float32Array.from({ length: f550.length }, (_, i) => hw(i / f550.length));
  const addRibbon = (
    name: string,
    mat: THREE.Material,
    left: (t: number) => number,
    right: (t: number) => number,
    yL: (t: number) => number,
    yR = yL,
    skip?: (t: number) => boolean,
    frames: readonly TrackFrame[] = f550,
    tMin?: number,
    tMax?: number,
    flatUpNormals = false,
    skipUpCheck = false,
  ) => {
    const mesh = new THREE.Mesh(
      buildRibbonGeometry(curve, { samples: frames.length, lengthM: length, uvLenM: 12, latLeft: left, latRight: right, yLeft: yL, yRight: yR, skip, frames, tMin, tMax, flatUpNormals, skipUpCheck }),
      mat,
    );
    mesh.name = name;
    group.add(mesh);
  };

  addRibbon('monaco_asphalt', asphaltMat, (t) => -hw(t), hw, () => 0.05, undefined, undefined, f1100);
  const inPitAccess = (t: number) => (t >= 0.95 && t <= 0.98) || (t >= 0.045 && t <= 0.072) || (t >= 0.108 && t <= 0.145);
  const retainingDoubleMat = retainingMat.clone();
  retainingDoubleMat.side = THREE.DoubleSide;
  const hw550At = (t: number) => hw550[Math.floor(wrap(t) * hw550.length) % hw550.length];
  for (const side of [-1, 1] as const) {
    const skip = (t: number) => side === 1 && inPitAccess(t);
    addRibbon('monaco_edge', edgeMat, (t) => side * hw550At(t) - 0.12, (t) => side * hw550At(t) + 0.12, () => 0.08, undefined, skip, f550, undefined, undefined, true, true);
    addRibbon(
      'monaco_kerb',
      kerbMat,
      (t) => (side === 1 ? hw550At(t) + 0.14 : -hw550At(t) - MONACO_KERB_WIDTH),
      (t) => (side === 1 ? hw550At(t) + MONACO_KERB_WIDTH : -hw550At(t) - 0.14),
      () => 0.095,
      undefined,
      (t) => skip(t) || Math.abs(profile.curvatureProfile[Math.floor(wrap(t) * 480) % 480]) < 0.06,
      f550,
      undefined,
      undefined,
      true,
      true,
    );
    addRibbon(
      'monaco_apron',
      limestoneMat,
      (t) => (side === 1 ? hw550At(t) : -hw550At(t) - APRON),
      (t) => (side === 1 ? hw550At(t) + APRON : -hw550At(t)),
      () => 0.025,
      undefined,
      undefined,
      f550,
      undefined,
      undefined,
      true,
      true,
    );
    // Solid limestone retaining walls supporting elevated Riviera streets down to quay level (zero floating sky-barriers!)
    addRibbon(
      'monaco_retaining',
      retainingDoubleMat,
      (t) => (side === 1 ? hw550At(t) + APRON : -hw550At(t) - APRON - 0.5),
      (t) => (side === 1 ? hw550At(t) + APRON + 0.5 : -hw550At(t) - APRON),
      (t) => {
        if (side === 1) return 0;
        const f = f250[Math.floor(wrap(t) * f250.length) % f250.length];
        return Math.min(-1.8, QUAY_Y - 1.0 - f.pos.y);
      },
      (t) => {
        if (side === -1) return 0;
        const f = f250[Math.floor(wrap(t) * f250.length) % f250.length];
        return Math.min(-1.8, QUAY_Y - 1.0 - f.pos.y);
      },
      undefined,
      f250,
      undefined,
      undefined,
      false,
      true,
    );
  }

  // ---- EXACT OSM PIT LANE & PIT EXIT (Preserves samplePitFrame 1:1 + adds grounded embankment under pit exit!)
  const rawPoint = (p: number[]) => new THREE.Vector3(p[0] * 1.005, 4.5, p[1] * 1.005);
  const path = (coords: number[][], start: number, end: number) => {
    const points = coords.map(rawPoint);
    points[0].copy(curve.getPointAt(start));
    points[points.length - 1].copy(curve.getPointAt(end));
    if (start === PIT_EXIT_START_T) {
      const y0 = points[0].y;
      const y1 = points[points.length - 1].y;
      let total = 0;
      const ds = [0];
      for (let i = 1; i < points.length; i++) {
        total += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
        ds.push(total);
      }
      points.forEach((p, i) => {
        p.y = THREE.MathUtils.lerp(y0, y1, ds[i] / total);
      });
    }
    {
      // Both surveyed ways meet the centreline with a kink at each end: one round bend each, so the nose never jumps
      const [bendIn, bendOut] = start === ENTRY_T ? PIT_ROAD_BENDS_M : PIT_EXIT_BENDS_M;
      const raw = new THREE.CatmullRomCurve3(points.map((p) => p.clone()), false, 'centripetal');
      const rawLen = raw.getLength();
      const bend = (from: THREE.Vector3, dirA: THREE.Vector3, to: THREE.Vector3, dirB: THREE.Vector3) => {
        const reach = from.distanceTo(to) * PIT_BEND_ROUNDING;
        return new THREE.CubicBezierCurve3(
          from,
          dirA.multiplyScalar(reach).add(from),
          dirB.multiplyScalar(-reach).add(to),
          to,
        ).getSpacedPoints(20);
      };
      const uIn = bendIn / rawLen;
      const uOut = 1 - bendOut / rawLen;
      const middle: THREE.Vector3[] = [];
      const n = Math.ceil((rawLen * (uOut - uIn)) / 6);
      for (let i = 1; i < n; i++) middle.push(raw.getPointAt(uIn + ((uOut - uIn) * i) / n));
      const entry = bend(points[0].clone(), curve.getTangentAt(start), raw.getPointAt(uIn), raw.getTangentAt(uIn));
      const last = points[points.length - 1].clone();
      const rejoin = bend(raw.getPointAt(uOut), raw.getTangentAt(uOut), last, curve.getTangentAt(end));
      points.splice(0, points.length, ...entry, ...middle, ...rejoin);
    }
    const c = new THREE.CatmullRomCurve3(points, false, 'centripetal');
    c.arcLengthDivisions = 200;
    c.updateArcLengths();
    return c;
  };
  const pit = path(MONACO_OSM.pit, ENTRY_T, PIT_REJOIN_T);
  const exit = path(MONACO_OSM.exit, PIT_EXIT_START_T, EXIT_T);
  const frameRight = new THREE.Vector3();
  const frameUp = new THREE.Vector3(0, 1, 0);
  const pitFrame = (t: number, point: THREE.Vector3, tangent: THREE.Vector3) => {
    const along = wrap(t - ENTRY_T);
    const first = wrap(PIT_REJOIN_T - ENTRY_T);
    if (along <= first) {
      const u = along / first;
      pit.getPointAt(u, point);
      pit.getTangentAt(u, tangent);
      // Use the spare harbour-side metre on the straight, tapering back at both joins.
      const shift = PIT_FAST_SHIFT * THREE.MathUtils.smoothstep(along, 0, wrap(WALL_START_T - ENTRY_T))
        * THREE.MathUtils.smoothstep(first - along, 0, PIT_REJOIN_T - WALL_END_T);
      point.addScaledVector(frameRight.crossVectors(tangent, frameUp).normalize(), shift);
    } else if (t >= PIT_EXIT_START_T && t <= EXIT_T) {
      const u = (t - PIT_EXIT_START_T) / (EXIT_T - PIT_EXIT_START_T);
      exit.getPointAt(u, point);
      exit.getTangentAt(u, tangent);
    } else {
      curve.getPointAt(t, point);
      curve.getTangentAt(t, tangent);
      if (t > PIT_REJOIN_T && t < PIT_EXIT_START_T) {
        const u = (t - PIT_REJOIN_T) / (PIT_EXIT_START_T - PIT_REJOIN_T);
        point.addScaledVector(
          frameRight.crossVectors(tangent, frameUp).normalize(),
          2 * Math.sin(Math.PI * u),
        );
      }
    }
  };

  const pitRibbon = (
    c: THREE.CatmullRomCurve3,
    left: number,
    right: number,
    name: string,
    withSkirt = false,
  ): { xs: Float64Array; zs: Float64Array; count: number } => {
    const n = withSkirt ? 60 : 140;
    const count = n + 1;
    const pos = new Float32Array(count * 6);
    const uv = new Float32Array(count * 4);
    const idx = new Uint16Array(n * 6);
    const sxs = new Float64Array(count);
    const sys = new Float64Array(count);
    const szs = new Float64Array(count);
    const rxs = new Float64Array(count);
    const rzs = new Float64Array(count);
    const up = new THREE.Vector3(0, 1, 0);
    const tmpP = new THREE.Vector3();
    const tmpT = new THREE.Vector3();
    let pp = 0;
    let upIdx = 0;
    let ip = 0;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const cu = c.getUtoTmapping(u, 0);
      c.getPoint(cu, tmpP);
      c.getTangent(cu, tmpT);
      const rx = -tmpT.z;
      const rz = tmpT.x;
      const rl = 1 / (Math.hypot(rx, rz) || 1);
      const rnx = rx * rl;
      const rnz = rz * rl;
      sxs[i] = tmpP.x;
      sys[i] = tmpP.y;
      szs[i] = tmpP.z;
      rxs[i] = rnx;
      rzs[i] = rnz;
      // Smoothly flush pit entry/exit joins into main asphalt so pit exit never juts up at Sainte Devote!
      const endFade = Math.min(u * 6, (1 - u) * 6, 1);
      const yOff = withSkirt ? -0.025 + 0.055 * endFade : 0.04;
      pos[pp++] = tmpP.x + rnx * left;
      pos[pp++] = tmpP.y + yOff;
      pos[pp++] = tmpP.z + rnz * left;
      uv[upIdx++] = left / 10;
      uv[upIdx++] = i / 5;
      pos[pp++] = tmpP.x + rnx * right;
      pos[pp++] = tmpP.y + yOff;
      pos[pp++] = tmpP.z + rnz * right;
      uv[upIdx++] = right / 10;
      uv[upIdx++] = i / 5;
      if (i < n) {
        const a = i * 2;
        idx[ip++] = a;
        idx[ip++] = a + 1;
        idx[ip++] = a + 3;
        idx[ip++] = a;
        idx[ip++] = a + 3;
        idx[ip++] = a + 2;
      }
    }
    void up;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.setAttribute('normal', new THREE.BufferAttribute(indexedVertexNormals(pos, idx), 3));
    const m = new THREE.Mesh(g, pitAsphaltMat);
    m.name = name;
    group.add(m);

    if (withSkirt) {
      // Grounded stone retaining apron under pit exit ramp so it NEVER floats in mid-air at Sainte Devote!
      for (const sideEdge of [left, right]) {
        const sv = new Float32Array(count * 6);
        const si = new Uint16Array(n * 6);
        let sp = 0;
        let sip = 0;
        for (let i = 0; i <= n; i++) {
          const ex = sxs[i] + rxs[i] * sideEdge;
          const ez = szs[i] + rzs[i] * sideEdge;
          const py = sys[i];
          const hy = Math.min(py - 0.5, fastHillY(ex, ez) - 2.0);
          sv[sp++] = ex;
          sv[sp++] = py + 0.01;
          sv[sp++] = ez;
          sv[sp++] = ex;
          sv[sp++] = hy;
          sv[sp++] = ez;
          if (i < n) {
            const a = i * 2;
            if (sideEdge > 0) {
              si[sip++] = a; si[sip++] = a + 1; si[sip++] = a + 3;
              si[sip++] = a; si[sip++] = a + 3; si[sip++] = a + 2;
            } else {
              si[sip++] = a; si[sip++] = a + 3; si[sip++] = a + 1;
              si[sip++] = a; si[sip++] = a + 2; si[sip++] = a + 3;
            }
          }
        }
        const sg = new THREE.BufferGeometry();
        sg.setAttribute('position', new THREE.BufferAttribute(sv, 3));
        sg.setIndex(new THREE.BufferAttribute(si, 1));
        sg.setAttribute('normal', new THREE.BufferAttribute(indexedVertexNormals(sv, si), 3));
        const sm = new THREE.Mesh(sg, retainingMat);
        sm.name = 'monaco_retaining';
        group.add(sm);
      }
    }
    return { xs: sxs, zs: szs, count };
  };
  // Keep the surveyed fast lane. Extend the working apron under the boxes and SC.
  const pitPtsData = pitRibbon(pit, BOX - FAST - 1.4, 3.0, 'monaco_pit_lane', false);
  const exitPtsData = pitRibbon(exit, -1.9, 1.9, 'monaco_pit_lane', true);

  const pitN = pitPtsData.count + exitPtsData.count;
  const pitX = new Float64Array(pitN);
  const pitZ = new Float64Array(pitN);
  pitX.set(pitPtsData.xs, 0);
  pitZ.set(pitPtsData.zs, 0);
  pitX.set(exitPtsData.xs, pitPtsData.count);
  pitZ.set(exitPtsData.zs, pitPtsData.count);
  let pitMinX = Infinity;
  let pitMaxX = -Infinity;
  let pitMinZ = Infinity;
  let pitMaxZ = -Infinity;
  for (let i = 0; i < pitN; i++) {
    if (pitX[i] < pitMinX) pitMinX = pitX[i];
    if (pitX[i] > pitMaxX) pitMaxX = pitX[i];
    if (pitZ[i] < pitMinZ) pitMinZ = pitZ[i];
    if (pitZ[i] > pitMaxZ) pitMaxZ = pitZ[i];
  }
  const pitClear = (x: number, z: number, margin: number) => {
    const pad = margin + 7;
    if (x < pitMinX - pad || x > pitMaxX + pad || z < pitMinZ - pad || z > pitMaxZ + pad) return true;
    const min2 = pad * pad;
    for (let i = 0; i < pitN; i++) {
      const dx = x - pitX[i];
      const dz = z - pitZ[i];
      if (dx * dx + dz * dz < min2) return false;
    }
    return true;
  };

  // ---- MULTI-TIER MONACO F1 PIT BUILDING & PADDOCK CLUB (OSM way 1029383901)
  const teamBoxes: Record<string, number> = {};
  for (let i = 0; i < DEFAULT_GARAGE_TEAMS.length; i++) {
    teamBoxes[DEFAULT_GARAGE_TEAMS[i].code] = wrap(FIRST_BOX_T + i * BOX_STEP_T);
  }
  // Ground garage tier (clean white plaster), panoramic glass Paddock Club level, crisp red ACM trim & sleek WHITE roof!
  // Ground tier: front edge set back behind the recessed garage bays, upper floors keep the full OSM outline
  // (long outline edges are split first, or they would cut straight through the bays on the curved pit road)
  const garageOutline = MONACO_OSM.garage.flatMap((p, i, all) => {
    const q = all[(i + 1) % all.length];
    const parts = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 6));
    return Array.from({ length: parts }, (_, k) => [p[0] + ((q[0] - p[0]) * k) / parts, p[1] + ((q[1] - p[1]) * k) / parts]);
  });
  const garageBack = garageOutline.map((p) => {
    const x = p[0] * 1.005;
    const z = p[1] * 1.005;
    let bestD2 = Infinity;
    let bx = pitX[0];
    let bz = pitZ[0];
    for (let i = 0; i < pitN; i++) {
      const dx = pitX[i] - x;
      const dz = pitZ[i] - z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bx = pitX[i];
        bz = pitZ[i];
      }
    }
    const d = Math.sqrt(bestD2);
    const want = GARAGE_FRONT + GARAGE_DEPTH + 0.1;
    if (d >= want) return p;
    const k = want / d;
    return [(bx + (x - bx) * k) / 1.005, (bz + (z - bz) * k) / 1.005];
  });
  polygon('monaco_pit_building', garageBack, 4.5, whiteMat, GARAGE_WALL_H);
  const garageUpperGeo = buildPrismGeometry(MONACO_OSM.garage, 1);
  for (const [name, y, mat, h] of [
    ['monaco_pit_building', 8.7, glassMat, 3.1],
    ['monaco_pit_building_roof', 11.8, redMat, 0.45],
    ['monaco_pit_building_roof', 12.25, whiteMat, 0.65],
  ] as const) {
    const m = new THREE.Mesh(garageUpperGeo, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.y = y;
    m.scale.z = h;
    m.name = name;
    group.add(m);
  }

  // 11 recessed team garages (same builder and style as Monza / Miami), one bay per box along the curved pit road.
  // Row frame: every bay sits on the pit route, +X toward the pit lane, so +Z runs against the driving direction.
  const pitPtTmp = new THREE.Vector3();
  const pitTanTmp = new THREE.Vector3();
  const pitNegTanTmp = new THREE.Vector3();
  const pitRightTmp = new THREE.Vector3();
  const upVec = new THREE.Vector3(0, 1, 0);
  const pitStepM = (pit.getLength() / wrap(PIT_REJOIN_T - ENTRY_T)) * BOX_STEP_T;
  const garageRow = buildTeamGarageBays({
    teams: DEFAULT_GARAGE_TEAMS,
    bayZ: DEFAULT_GARAGE_TEAMS.map((_, i) => -i * pitStepM),
    bayWidth: 14,
    bayDepth: GARAGE_DEPTH,
    bayHeight: 3.35,
    wallHeight: GARAGE_WALL_H,
    rowMinZ: -(DEFAULT_GARAGE_TEAMS.length - 0.5) * pitStepM,
    rowMaxZ: pitStepM * 0.5,
    boxLaneDistance: GARAGE_FRONT - (FAST - BOX),
    gantryY: 3.2,
    gantryReachM: 1.1,
    bayFrame: (z, out) => {
      pitFrame(wrap(FIRST_BOX_T - (z / pitStepM) * BOX_STEP_T), pitPtTmp, pitTanTmp);
      pitTanTmp.y = 0;
      pitTanTmp.normalize();
      pitRightTmp.crossVectors(pitTanTmp, upVec).normalize();
      pitNegTanTmp.copy(pitTanTmp).negate();
      out.makeBasis(pitRightTmp, upVec, pitNegTanTmp);
      pitPtTmp.addScaledVector(pitRightTmp, -GARAGE_FRONT);
      return out.setPosition(pitPtTmp.x, 4.5, pitPtTmp.z);
    },
    stallSpanM: GARAGE_BAY_SPAN_M,
    nameplateWidth: 14,
    nameplateHeight: 0.74,
    nameplateY: 3.78,
    facadeColor: 0xe8ebef,
    namePrefix: 'monaco_pit',
  });
  group.add(garageRow);

  // Concrete working apron between pit road and garage doors, and the pit wall on the harbour side
  const samplePitStrip = (t0: number, t1: number, n = 64) => {
    const span = wrap(t1 - t0);
    const count = n + 1;
    const xs = new Float64Array(count);
    const ys = new Float64Array(count);
    const zs = new Float64Array(count);
    const rxs = new Float64Array(count);
    const rzs = new Float64Array(count);
    for (let i = 0; i <= n; i++) {
      pitFrame(wrap(t0 + (span * i) / n), pitPtTmp, pitTanTmp);
      const rx = -pitTanTmp.z;
      const rz = pitTanTmp.x;
      const inv = 1 / (Math.hypot(rx, rz) || 1);
      xs[i] = pitPtTmp.x;
      ys[i] = pitPtTmp.y;
      zs[i] = pitPtTmp.z;
      rxs[i] = rx * inv;
      rzs[i] = rz * inv;
    }
    return { xs, ys, zs, rxs, rzs, n };
  };
  const buildPitStrip = (
    name: string,
    mat: THREE.Material,
    sampled: ReturnType<typeof samplePitStrip>,
    profile: readonly (readonly [number, number])[],
  ) => {
    const { xs, ys, zs, rxs, rzs, n } = sampled;
    const m = profile.length;
    const pos = new Float32Array((n + 1) * m * 3);
    const idx = new Uint16Array(n * (m - 1) * 6);
    let pp = 0;
    let ip = 0;
    for (let i = 0; i <= n; i++) {
      const x = xs[i];
      const y = ys[i];
      const z = zs[i];
      const rx = rxs[i];
      const rz = rzs[i];
      for (let k = 0; k < m; k++) {
        const lat = profile[k][0];
        const h = profile[k][1];
        pos[pp++] = x + rx * lat;
        pos[pp++] = y + h;
        pos[pp++] = z + rz * lat;
      }
      if (i < n) {
        for (let k = 0; k < m - 1; k++) {
          const a = i * m + k;
          idx[ip++] = a;
          idx[ip++] = a + 1;
          idx[ip++] = a + m + 1;
          idx[ip++] = a;
          idx[ip++] = a + m + 1;
          idx[ip++] = a + m;
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.setAttribute('normal', new THREE.BufferAttribute(indexedVertexNormals(pos, idx), 3));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    group.add(mesh);
  };
  const lastBoxT = FIRST_BOX_T + (DEFAULT_GARAGE_TEAMS.length - 1) * BOX_STEP_T;
  buildPitStrip(
    'monaco_pit_lane',
    new THREE.MeshLambertMaterial({ color: 0x8b929b }),
    samplePitStrip(FIRST_BOX_T - BOX_STEP_T * 0.5, wrap(lastBoxT + BOX_STEP_T * 0.5)),
    [[-GARAGE_FRONT - 0.05, 0.03], [BOX - FAST - 1.3, 0.046]],
  );
  const pitWallMat = new THREE.MeshLambertMaterial({ color: 0xe5e8ec, side: THREE.DoubleSide });
  const wallSamples = samplePitStrip(WALL_START_T, WALL_END_T);
  buildPitStrip('monaco_pit_wall', pitWallMat, wallSamples, [
    [PIT_WALL_REL - 0.2, -0.3],
    [PIT_WALL_REL - 0.2, 1.0],
    [PIT_WALL_REL + 0.2, 1.0],
    [PIT_WALL_REL + 0.2, -0.3],
  ]);
  buildPitStrip('monaco_pit_wall', redMat, wallSamples, [
    [PIT_WALL_REL - 0.24, 1.02],
    [PIT_WALL_REL + 0.24, 1.02],
  ]);

  // ---- START/FINISH LINE, 22 GRID BOXES & GROUNDED MONACO ACM START GANTRY
  const sf = sampleTrackFrame(curve, SF_T);
  const sfYaw = Math.atan2(sf.tan.x, sf.tan.z);
  const grid = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.15, 0.28), edgeMat, 22);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 22; i++) {
    const f = sampleTrackFrame(curve, wrap(SF_T - (14 + i * 7.5) / length));
    const lat = i % 2 ? 2.0 : -2.0;
    dummy.position.copy(f.pos).addScaledVector(f.right, lat);
    dummy.position.y += 0.085;
    dummy.rotation.set(-Math.PI / 2, 0, Math.atan2(f.tan.x, f.tan.z));
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    grid.setMatrixAt(i, dummy.matrix);
  }
  grid.name = 'monaco_grid';
  group.add(grid);

  const sfLine = new THREE.Mesh(
    new THREE.PlaneGeometry(2 * hw(SF_T), 1.9),
    new THREE.MeshBasicMaterial({ map: makeCheckeredLineTexture() }),
  );
  sfLine.rotation.set(-Math.PI / 2, 0, sfYaw);
  sfLine.position.copy(sf.pos).add(new THREE.Vector3(0, 0.085, 0));
  group.add(sfLine);

  // Grounded Start Lights Gantry with twin steel towers, ACM red/white trim & MONACO GP banner!
  const lights: THREE.MeshBasicMaterial[] = [];
  const gantry = new THREE.Group();
  gantry.position.copy(sf.pos);
  gantry.rotation.y = sfYaw;
  gantry.name = 'monaco_start_gantry';
  const gHalfSpan = hw(SF_T) + MONACO_KERB_WIDTH + 1.45;
  // The pit road joins right beside the start line: the right leg stands beyond it and the beam spans both roads
  const gPostRightLat = 11.2;
  const gSpan = gHalfSpan + 0.6 + gPostRightLat + 0.6;
  const gMidX = (gHalfSpan + 0.6 - gPostRightLat - 0.6) * 0.5;
  const gBeam = new THREE.Mesh(new THREE.BoxGeometry(gSpan, 1.35, 1.6), darkMat);
  gBeam.position.set(gMidX, 7.2, 0);
  const gTopRed = new THREE.Mesh(new THREE.BoxGeometry(gSpan + 0.2, 0.3, 1.75), redMat);
  gTopRed.position.set(gMidX, 7.98, 0);
  const gBotWhite = new THREE.Mesh(new THREE.BoxGeometry(gSpan + 0.2, 0.2, 1.7), whiteMat);
  gBotWhite.position.set(gMidX, 6.48, 0);
  const gBannerTex = makeBannerTexture('MONACO GP · MONTE CARLO', '#d11f2a', '#ffffff', '#f8fafc');
  const gSignF = new THREE.Mesh(new THREE.PlaneGeometry(11.8, 1.45), new THREE.MeshBasicMaterial({ map: gBannerTex }));
  gSignF.position.set(0, 7.2, 0.86);
  const gSignB = new THREE.Mesh(new THREE.PlaneGeometry(11.8, 1.45), new THREE.MeshBasicMaterial({ map: gBannerTex }));
  gSignB.position.set(0, 7.2, -0.86);
  gSignB.rotation.y = Math.PI;
  const gPostL = new THREE.Mesh(new THREE.BoxGeometry(0.75, 8.2, 0.9), steelMat);
  gPostL.position.set(gHalfSpan + 0.3, 4.1, 0);
  const gPostR = new THREE.Mesh(new THREE.BoxGeometry(0.75, 8.2, 0.9), steelMat);
  gPostR.position.set(-gPostRightLat, 4.1, 0);
  gantry.add(gBeam, gTopRed, gBotWhite, gSignF, gSignB, gPostL, gPostR);
  for (let i = 0; i < 5; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0x252b32 });
    lights.push(mat);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.95, 0.42), steelMat);
    housing.position.set((i - 2) * 1.15, 6.05, -0.5);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.72, 0.2), mat);
    lamp.position.set((i - 2) * 1.15, 6.05, -0.72);
    gantry.add(housing, lamp);
  }
  group.add(gantry);

  // ---- ICONIC LOUIS II / MONTE CARLO TUNNEL (t = 0.492..0.625, arched portals + sea colonnade + rooftop terrace!)
  const skipTunnel = (t: number) => t < 0.492 || t > 0.625;
  const tunnelMat = new THREE.MeshLambertMaterial({ color: 0xc8c2b6, side: THREE.DoubleSide });
  const tunnelRoofTopMat = new THREE.MeshLambertMaterial({ color: 0xd8d2c6 });
  addRibbon('monaco_tunnel_roof', tunnelMat, (t) => -hw(t) - 1.2, (t) => hw(t) + 1.2, () => 6.0, undefined, skipTunnel, f550, 0.49, 0.63);
  // Thick architectural terrace deck on top of tunnel (supports gardens/apartments above Louis II Tunnel)
  addRibbon('monaco_tunnel_roof', tunnelRoofTopMat, (t) => -hw(t) - 2.6, (t) => hw(t) + 2.6, () => 7.4, undefined, skipTunnel, f550, 0.49, 0.63);
  // Solid hillside inner wall (LEFT = -1) & sea-side gallery parapet + arched colonnade (RIGHT = +1)
  addRibbon('monaco_tunnel_wall', tunnelMat, (t) => -(hw(t) + 1.15), (t) => -(hw(t) + 1.25), () => 0.0, () => 7.4, skipTunnel, f550, 0.49, 0.63);
  addRibbon('monaco_tunnel_wall', tunnelMat, (t) => hw(t) + 1.1, (t) => hw(t) + 1.25, () => 0.0, () => 2.2, skipTunnel, f550, 0.49, 0.63);
  addRibbon('monaco_tunnel_wall', tunnelMat, (t) => hw(t) + 1.1, (t) => hw(t) + 1.25, () => 5.6, () => 7.4, skipTunnel, f550, 0.49, 0.63);
  // Sea-side structural colonnade pillars along Louis II Tunnel (creates real sunlit window bays!)
  const pillarCount = 34;
  const tunPillars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 6.4, 1.3), limestoneMat, pillarCount);
  for (let i = 0; i < pillarCount; i++) {
    const f = sampleTrackFrame(curve, 0.494 + (i / (pillarCount - 1)) * 0.129);
    const px = f.pos.x + f.right.x * (hw(0.55) + 1.45);
    const pz = f.pos.z + f.right.z * (hw(0.55) + 1.45);
    dummy.position.set(px, f.pos.y + 3.2, pz);
    dummy.rotation.set(0, Math.atan2(f.tan.x, f.tan.z), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    tunPillars.setMatrixAt(i, dummy.matrix);
  }
  tunPillars.name = 'monaco_tunnel_wall';
  group.add(tunPillars);

  // Entry & Exit Portal Arches with MONTE-CARLO signage (strictly >= 6.0 m clear overhead!)
  for (const pt of [0.493, 0.624]) {
    const pf = sampleTrackFrame(curve, pt);
    const portal = new THREE.Group();
    portal.name = 'monaco_tunnel_roof';
    portal.position.copy(pf.pos);
    portal.rotation.y = Math.atan2(pf.tan.x, pf.tan.z);
    const span = hw(pt) * 2 + 4.4;
    const archTop = new THREE.Mesh(new THREE.BoxGeometry(span, 2.2, 2.4), limestoneMat);
    archTop.position.set(0, 7.1, 0);
    archTop.name = 'monaco_tunnel_roof';
    const archTrim = new THREE.Mesh(new THREE.BoxGeometry(span + 0.4, 0.35, 2.6), redMat);
    archTrim.position.set(0, 8.25, 0);
    archTrim.name = 'monaco_tunnel_roof';
    const pBanner = new THREE.Mesh(
      new THREE.PlaneGeometry(11.0, 1.4),
      new THREE.MeshBasicMaterial({ map: makeBannerTexture('TUNNEL · MONTE-CARLO', '#1e293b', '#ffffff', '#d11f2a') }),
    );
    pBanner.position.set(0, 7.1, pt < 0.55 ? -1.26 : 1.26);
    if (pt < 0.55) pBanner.rotation.y = Math.PI;
    pBanner.name = 'monaco_tunnel_roof';
    portal.add(archTop, archTrim, pBanner);
    group.add(portal);
  }

  // Warm golden ceiling lights inside Louis II Tunnel
  const tunnelLights = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.28, 0.14, 2.4),
    new THREE.MeshBasicMaterial({ color: 0xffe8b6 }),
    54,
  );
  for (let i = 0; i < 54; i++) {
    const f = sampleTrackFrame(curve, 0.495 + (i / 53) * 0.127);
    dummy.position.set(f.pos.x, f.pos.y + 5.85, f.pos.z);
    dummy.rotation.set(0, Math.atan2(f.tan.x, f.tan.z), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    tunnelLights.setMatrixAt(i, dummy.matrix);
  }
  tunnelLights.name = 'monaco_tunnel_lights';
  group.add(tunnelLights);

  // ---- CONTINUOUS MONACO ARMCO BARRIERS WITH RED & WHITE ACM TOP TRIM (Zero obstructions!)
  const barSteps = f550.length;
  const barBaseGeo = new THREE.BoxGeometry(0.36, 0.96, 8.5);
  const barCapGeo = new THREE.BoxGeometry(0.40, 0.24, 8.5);
  const barArmco = new THREE.InstancedMesh(barBaseGeo, armcoMat, barSteps * 2);
  const barRed = new THREE.InstancedMesh(barCapGeo, redMat, barSteps);
  const barWhite = new THREE.InstancedMesh(barCapGeo, whiteMat, barSteps);
  const armArr = barArmco.instanceMatrix.array as Float32Array;
  const redArr = barRed.instanceMatrix.array as Float32Array;
  const whtArr = barWhite.instanceMatrix.array as Float32Array;
  let armCount = 0;
  let bRedCount = 0;
  let bWhiteCount = 0;
  const framesBar = f550;
  for (let i = 0; i < barSteps; i++) {
    const t = i / barSteps;
    if (t >= 0.490 && t <= 0.627) continue; // Tunnel has its own walls
    const f = framesBar[i];
    const ang = Math.atan2(f.tan.x, f.tan.z);
    for (const side of [-1, 1] as const) {
      if (side === 1 && inPitAccess(t)) continue;
      const lat = side * (hw550[i] + MONACO_KERB_WIDTH + 0.72);
      const bx = f.pos.x + f.right.x * lat;
      const bz = f.pos.z + f.right.z * lat;
      if (
        !pitClear(bx, bz, 0.4) ||
        clearance.clearanceAt(bx, bz) < 0.65 ||
        clearance.clearanceAt(bx + f.tan.x * 4.25, bz + f.tan.z * 4.25) < 0.65 ||
        clearance.clearanceAt(bx - f.tan.x * 4.25, bz - f.tan.z * 4.25) < 0.65
      )
        continue;
      setInstY(armArr, armCount++, bx, f.pos.y + 0.48, bz, ang);
      if ((i + (side > 0 ? 1 : 0)) % 2 === 0) {
        if (bRedCount < barSteps) setInstY(redArr, bRedCount++, bx, f.pos.y + 1.06, bz, ang);
      } else {
        if (bWhiteCount < barSteps) setInstY(whtArr, bWhiteCount++, bx, f.pos.y + 1.06, bz, ang);
      }
    }
  }
  barArmco.count = armCount;
  barRed.count = bRedCount;
  barWhite.count = bWhiteCount;
  barArmco.name = 'monaco_barriers';
  barRed.name = 'monaco_barriers_red';
  barWhite.name = 'monaco_barriers_white';
  group.add(barArmco, barRed, barWhite);

  // ---- STADE NAUTIQUE RAINIER III OLYMPIC POOL (OSM polygon + crisp white deck + painted Olympic lanes!)
  const poolPts = MONACO_OSM.pool.map(rawPoint);
  const poolCenter = poolPts.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / poolPts.length);
  if (clearance.clearanceAt(poolCenter.x, poolCenter.z) > 10) {
    const poolTex = makePoolTexture();
    // Compute oriented pool box from OSM vertices so UV lane lines align cleanly!
    const p0 = poolPts[0];
    const p1 = poolPts[1];
    const p2 = poolPts[2];
    const wPool = p0.distanceTo(p1);
    const lPool = p1.distanceTo(p2);
    const poolYaw = Math.atan2(p1.x - p0.x, p1.z - p0.z);
    const poolGrp = new THREE.Group();
    poolGrp.name = 'monaco_piscine';
    poolGrp.position.set(poolCenter.x, QUAY_Y + 0.42, poolCenter.z);
    poolGrp.rotation.y = poolYaw;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(lPool + 4.5, 0.35, wPool + 4.5), whiteMat);
    deck.name = 'monaco_piscine';
    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(lPool - 1.2, wPool - 1.2),
      new THREE.MeshLambertMaterial({ map: poolTex }),
    );
    water.rotation.x = -Math.PI / 2;
    water.position.y = 0.22;
    water.name = 'monaco_piscine';
    poolGrp.add(deck, water);
    group.add(poolGrp);
  }

  // ---- ICONIC MONTE CARLO LANDMARKS (Architectural Multi-Part Models — Zero Blank Boxes!)
  const placeLandmarkSpot = (t: number, side: number, w: number, d: number, extra: number) => {
    const f = sampleTrackFrame(curve, t);
    const p = f.pos.clone().addScaledVector(f.right, side * (hw(t) + d * 0.5 + extra));
    const angle = Math.atan2(-side * f.right.x, -side * f.right.z);
    const safe = clearance.pushBoxClear(p.x, p.z, angle, w + 2, d + 2, f.right.x * side, f.right.z * side, 2.4, 70);
    if (!safe.ok || !pitClear(safe.x, safe.z, Math.max(w, d) * 0.5)) return null;
    return { x: safe.x, y: f.pos.y, z: safe.z, angle };
  };

  // LANDMARK 1: CASINO DE MONTE-CARLO (Belle Epoque Palace with twin verdigris domes & Jardins du Casino!)
  const casinoSpot = placeLandmarkSpot(0.329, -1, 44, 24, 10);
  if (casinoSpot) {
    const cas = new THREE.Group();
    cas.name = 'monaco_casino';
    cas.position.set(casinoSpot.x, casinoSpot.y, casinoSpot.z);
    cas.rotation.y = casinoSpot.angle;
    const drop = Math.max(4, casinoSpot.y - fastHillY(casinoSpot.x, casinoSpot.z) + 4);
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(46, drop, 26), limestoneMat);
    plinth.position.y = -drop * 0.5;
    const mainHall = new THREE.Mesh(new THREE.BoxGeometry(42, 13.5, 22), creamMat);
    mainHall.position.y = 6.75;
    const centerPavilion = new THREE.Mesh(new THREE.BoxGeometry(16, 17.5, 23.5), whiteMat);
    centerPavilion.position.y = 8.75;
    const pediment = new THREE.Mesh(new THREE.BoxGeometry(17.2, 2.2, 24.2), creamMat);
    pediment.position.y = 18.2;
    // Iconic twin oxidized green-copper Beaux-Arts domes!
    const drumGeo = new THREE.CylinderGeometry(4.6, 5.0, 4.5, 12);
    const domeGeo = new THREE.SphereGeometry(4.8, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const finialGeo = new THREE.CylinderGeometry(0.18, 0.35, 3.2, 6);
    for (const dx of [-13.5, 13.5]) {
      const drum = new THREE.Mesh(drumGeo, creamMat);
      drum.position.set(dx, 15.5, 2.5);
      const dome = new THREE.Mesh(domeGeo, verdigrisDomeMat);
      dome.position.set(dx, 17.6, 2.5);
      const finial = new THREE.Mesh(finialGeo, verdigrisDomeMat);
      finial.position.set(dx, 23.0, 2.5);
      cas.add(drum, dome, finial);
    }
    // Grand entrance portico columns & golden lit arch windows facing Casino Square (+Z local)
    const portico = new THREE.Mesh(new THREE.BoxGeometry(14, 1.2, 5.2), whiteMat);
    portico.position.set(0, 6.2, 13.0);
    const colGeo = new THREE.CylinderGeometry(0.42, 0.48, 6.2, 8);
    for (let k = -2; k <= 2; k++) {
      const col = new THREE.Mesh(colGeo, whiteMat);
      col.position.set(k * 2.8, 3.1, 14.8);
      cas.add(col);
    }
    const winBand = new THREE.Mesh(new THREE.BoxGeometry(39, 3.2, 22.4), glassMat);
    winBand.position.y = 9.2;
    const casSign = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 2.0),
      new THREE.MeshBasicMaterial({ map: makeBannerTexture('CASINO DE MONTE-CARLO', '#f2e6cf', '#2c241b', '#c6994b') }),
    );
    casSign.position.set(0, 14.8, 12.0);
    cas.add(plinth, mainHall, centerPavilion, pediment, portico, winBand, casSign);
    group.add(cas);
  }

  // LANDMARK 2: FAIRMONT MONTE CARLO LUXURY HOTEL (Stepped white Riviera balconies + rooftop turquoise pool!)
  const fairmontSpot = placeLandmarkSpot(0.44, 1, 46, 28, 8);
  if (fairmontSpot) {
    const fm = new THREE.Group();
    fm.name = 'monaco_fairmont';
    fm.position.set(fairmontSpot.x, fairmontSpot.y, fairmontSpot.z);
    fm.rotation.y = fairmontSpot.angle;
    const drop = Math.max(8, fairmontSpot.y - GROUND_Y);
    const fmBase = new THREE.Mesh(new THREE.BoxGeometry(46, drop, 28), limestoneMat);
    fmBase.position.y = -drop * 0.5;
    const fmBody = new THREE.Mesh(new THREE.BoxGeometry(44, 18.0, 26), whiteMat);
    fmBody.position.y = 9.0;
    // Stepped Mediterranean horizontal balcony bands & turquoise glass
    for (const fy of [3.8, 7.6, 11.4, 15.2]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(45.2, 0.7, 27.2), whiteMat);
      band.position.y = fy;
      const gl = new THREE.Mesh(new THREE.BoxGeometry(44.4, 2.1, 26.4), glassMat);
      gl.position.y = fy - 1.3;
      fm.add(band, gl);
    }
    // Iconic Nikki Beach rooftop turquoise infinity pool & teak sun terrace!
    const roofDeck = new THREE.Mesh(new THREE.BoxGeometry(42, 0.6, 24), teakMat);
    roofDeck.position.y = 18.2;
    const roofPool = new THREE.Mesh(
      new THREE.BoxGeometry(18, 0.35, 9),
      new THREE.MeshLambertMaterial({ color: 0x22c8e0 }),
    );
    roofPool.position.set(4, 18.6, 2);
    const fmBanner = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 2.4),
      new THREE.MeshBasicMaterial({ map: makeBannerTexture('FAIRMONT MONTE CARLO', '#1e293b', '#ffffff', '#38bdf8') }),
    );
    fmBanner.position.set(0, 16.8, 13.6);
    fm.add(fmBase, fmBody, roofDeck, roofPool, fmBanner);
    group.add(fm);
  }

  // LANDMARK 3: LA RASCASSE RESTAURANT & BAR (Iconic red-and-white striped awning overlooking T18!)
  const rascasseSpot = placeLandmarkSpot(0.94, 1, 18, 11, 6);
  if (rascasseSpot) {
    const rs = new THREE.Group();
    rs.name = 'monaco_rascasse';
    rs.position.set(rascasseSpot.x, rascasseSpot.y, rascasseSpot.z);
    rs.rotation.y = rascasseSpot.angle;
    const rsBase = new THREE.Mesh(new THREE.BoxGeometry(17, 7.4, 10), creamMat);
    rsBase.position.y = 3.7;
    const rsGlass = new THREE.Mesh(new THREE.BoxGeometry(17.4, 2.8, 10.4), glassMat);
    rsGlass.position.y = 2.4;
    const rsAwning = new THREE.Mesh(new THREE.BoxGeometry(18.6, 0.9, 12.0), redMat);
    rsAwning.position.y = 7.6;
    const rsTop = new THREE.Mesh(new THREE.BoxGeometry(14, 1.8, 8.5), whiteMat);
    rsTop.position.y = 8.9;
    const rsSign = new THREE.Mesh(
      new THREE.PlaneGeometry(11.5, 1.5),
      new THREE.MeshBasicMaterial({ map: makeBannerTexture('LA RASCASSE', '#d11f2a', '#ffffff', '#f8fafc') }),
    );
    rsSign.position.set(0, 6.4, 5.4);
    rs.add(rsBase, rsGlass, rsAwning, rsTop, rsSign);
    group.add(rs);
  }

  // ---- TEMPORARY MONACO HARBORFRONT GRANDSTANDS (A, B, K1..K6, L, M, N, O, P, T, V — front +Z facing road!)
  const stands: [string, number, number, number, number][] = [
    ['A', 0.125, -1, 24, 10],
    ['B', 0.327, 1, 28, 10],
    ['K1', 0.78, 1, 15, 8],
    ['K2', 0.786, 1, 23, 10],
    ['K3', 0.795, 1, 23, 10],
    ['K4', 0.804, 1, 23, 10],
    ['K5', 0.813, 1, 23, 10],
    ['K6', 0.822, 1, 23, 10],
    ['L', 0.865, 1, 25, 10],
    ['M', 0.83, -1, 24, 10],
    ['N', 0.845, -1, 27, 10],
    ['O', 0.858, -1, 30, 10],
    ['P', 0.89, -1, 28, 10],
    ['T', 0.9275, 1, 24, 7],
    ['V', 0.978, -1, 25, 10],
  ];
  const placedStandSpots: { x: number; z: number; r: number }[] = [];
  for (const [label, t, side, w, d] of stands) {
    const f = sampleTrackFrame(curve, t);
    const p = f.pos.clone().addScaledVector(f.right, side * (hw(t) + d * 0.5 + APRON + (label === 'T' ? 2.0 : 4.5)));
    const angle = Math.atan2(-side * f.right.x, -side * f.right.z);
    const safe = clearance.pushBoxClear(p.x, p.z, angle, w + 2, d + 2, f.right.x * side, f.right.z * side, APRON + 0.6, 35);
    if (!safe.ok || !pitClear(safe.x, safe.z, d * 0.5 + (label === 'T' ? 0.8 : 4))) continue;
    placedStandSpots.push({ x: safe.x, z: safe.z, r: Math.max(w, d) * 0.6 + 8 });
    const groundUnder = Math.min(f.pos.y, fastHillY(safe.x, safe.z));
    const plinthDrop = Math.max(0.8, f.pos.y - groundUnder + 0.6);
    const stand = createGrandstand(
      w,
      d,
      7.4,
      materialCrowd,
      { concrete: limestoneMat, roof: whiteMat, steel: steelMat, accentPrimary: redMat, accentSecondary: whiteMat },
      plinthDrop,
    );
    stand.name = 'monaco_grandstand_' + label;
    stand.position.set(safe.x, f.pos.y, safe.z);
    stand.rotation.y = angle;
    group.add(stand);
  }

  // ---- SUNLIT MONTE CARLO RIVIERA CITYSCAPE (OSM buildings + upper hillside skyline towers!)
  const facadeTex = makeRivieraFacadeTexture();
  const facadeMat = new THREE.MeshLambertMaterial({ map: facadeTex });
  const modernTowerMat = new THREE.MeshLambertMaterial({ color: 0xdbe7ee });
  const maxBldgs = MONACO_OSM.buildings.length + 28;
  const buildings = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    [facadeMat, facadeMat, terracottaRoofMat, limestoneMat, facadeMat, facadeMat],
    maxBldgs,
  );
  let bc = 0;
  const bldgArr = buildings.instanceMatrix.array as Float32Array;
  const rivieraTints = [0xf7eedc, 0xf2dac2, 0xfaf4e8, 0xe8d5c0, 0xefd0b8, 0xe2e8ee];
  const rivieraCols = rivieraTints.map((c) => new THREE.Color(c));
  for (const [rx, rz, w, d, h] of MONACO_OSM.buildings) {
    const x = rx * 1.005;
    const z = rz * 1.005;
    const radius = Math.hypot(w, d) * 0.5;
    if (!onLand(x, z) || !pitClear(x, z, radius) || clearance.clearanceAt(x, z) < radius + 2.2) continue;
    const y = fastHillY(x, z) - 2.0;
    const bh = h + 2.0;
    setInstY(bldgArr, bc, x, y + bh * 0.5, z, 0, w, bh, d);
    buildings.setColorAt(bc, rivieraCols[bc % rivieraCols.length]);
    bc++;
  }
  buildings.count = bc;
  buildings.name = 'monaco_city';
  group.add(buildings);

  // Iconic Tall Modern Monte Carlo High-Rises rising behind Larvotto & Monte Carlo hillside (Tour Odeon style!)
  const highRiseSpecs: readonly [number, number, number, number, number][] = [
    [-460, -240, 26, 22, 68],
    [-390, -340, 30, 24, 78],
    [-260, -440, 28, 22, 74],
    [-120, -480, 32, 24, 86],
    [40, -520, 34, 24, 96],   // Tour Odeon twin-style landmark tower
    [160, -540, 28, 22, 72],
    [320, -480, 30, 24, 68],
    [-540, -60, 28, 22, 62],
    [-580, 120, 26, 22, 58],
    [-480, 280, 24, 20, 52],
  ];
  const towers = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    [facadeMat, facadeMat, slateRoofMat, modernTowerMat, facadeMat, facadeMat],
    highRiseSpecs.length,
  );
  let tc = 0;
  const twrArr = towers.instanceMatrix.array as Float32Array;
  const towerCols = [new THREE.Color(0xeef4f8), new THREE.Color(0xf4ece0)];
  for (const [tx, tz, tw, td, th] of highRiseSpecs) {
    if (!onLand(tx, tz) || clearance.clearanceAt(tx, tz) < 35) continue;
    const ty = fastHillY(tx, tz) - 4.0;
    setInstY(twrArr, tc, tx, ty + th * 0.5, tz, 0.25, tw, th, td);
    towers.setColorAt(tc, towerCols[tc & 1]);
    tc++;
  }
  towers.count = tc;
  towers.name = 'monaco_skyline';
  group.add(towers);

  // ---- REALISTIC MULTI-PART MOORED SUPERYACHTS IN PORT HERCULE (Hull + Upper Deck + Teak Aft Deck!)
  const yachtSlots: { x: number; z: number; yaw: number; len: number; beam: number; h: number }[] = [];
  // Neatly moored rows along Port Hercule inner quays & jetties (strictly over water, never robotic full-basin grid!)
  // Row A: Stern-to along Quai des Etats-Unis (North harbor quay, facing South)
  for (let i = 0; i < 12; i++) {
    yachtSlots.push({ x: -165 + i * 24, z: -20 + i * 7.5, yaw: Math.PI - 0.28, len: 24 + (i % 3) * 5, beam: 6.2 + (i % 2) * 1.4, h: 3.4 });
  }
  // Row B: Stern-to along Piscine / Quai Albert 1er (West harbor quay, facing East)
  for (let i = 0; i < 10; i++) {
    yachtSlots.push({ x: -175 + i * 6.5, z: 65 + i * 26, yaw: Math.PI * 0.5 - 0.24, len: 26 + (i % 3) * 6, beam: 6.6 + (i % 2) * 1.2, h: 3.6 });
  }
  // Row C: Central Port Hercule floating pontoon piers (2 back-to-back luxury berth lines!)
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 11; i++) {
      const bx = -85 + i * 24 + row * 12;
      const bz = 115 + i * 7.2 + row * 78;
      yachtSlots.push({ x: bx, z: bz, yaw: row === 0 ? 0.28 : Math.PI + 0.28, len: 22 + (i % 4) * 4, beam: 5.8 + (i % 3) * 0.9, h: 3.1 });
    }
  }
  // Row D: Quai Antoine 1er (South harbor quay) + 3 massive 58–70 m Megayachts along outer breakwater!
  for (let i = 0; i < 8; i++) {
    yachtSlots.push({ x: -95 + i * 26, z: 315 + i * 8, yaw: -0.26, len: 28 + (i % 3) * 6, beam: 7.0, h: 4.0 });
  }
  yachtSlots.push(
    { x: 255, z: 185, yaw: 0.42, len: 64, beam: 12.0, h: 7.0 },
    { x: 245, z: 325, yaw: 0.42, len: 54, beam: 10.6, h: 6.2 },
    { x: 350, z: 45, yaw: -1.15, len: 60, beam: 11.6, h: 6.6 },
  );

  // Verify ALL 4 corners + center of every yacht sit strictly on water (never touching piers/quays!)
  const validYachts = yachtSlots.filter((y) => {
    const sY = Math.sin(y.yaw);
    const cY = Math.cos(y.yaw);
    const hl = y.len * 0.56;
    const hb = y.beam * 0.56;
    for (const [lx, lz] of [[0, 0], [hb, hl], [-hb, hl], [hb, -hl], [-hb, -hl]]) {
      const wx = y.x + lx * cY + lz * sY;
      const wz = y.z - lx * sY + lz * cY;
      if (onLand(wx, wz)) return false;
    }
    return pitClear(y.x, y.z, y.len * 0.45) && clearance.isPointClear(y.x, y.z, y.len * 0.42 + 6);
  });
  const hullGeo = buildYachtHullGeometry();
  const cabinGeo = new THREE.BoxGeometry(0.68, 0.65, 0.56);
  const glassStripGeo = new THREE.BoxGeometry(0.71, 0.22, 0.52);
  const deckGeo = new THREE.BoxGeometry(0.76, 0.12, 0.34);

  const yHulls = new THREE.InstancedMesh(hullGeo, whiteMat, validYachts.length);
  const yCabins = new THREE.InstancedMesh(cabinGeo, whiteMat, validYachts.length);
  const yGlass = new THREE.InstancedMesh(glassStripGeo, darkMat, validYachts.length);
  const yDecks = new THREE.InstancedMesh(deckGeo, teakMat, validYachts.length);

  const yhArr = yHulls.instanceMatrix.array as Float32Array;
  const ycArr = yCabins.instanceMatrix.array as Float32Array;
  const ygArr = yGlass.instanceMatrix.array as Float32Array;
  const ydArr = yDecks.instanceMatrix.array as Float32Array;
  validYachts.forEach((yt, idx) => {
    const sy = GROUND_Y + 0.1;
    setInstY(yhArr, idx, yt.x, sy, yt.z, yt.yaw, yt.beam, yt.h * 0.52, yt.len);
    const sinY = Math.sin(yt.yaw);
    const cosY = Math.cos(yt.yaw);
    setInstY(ycArr, idx, yt.x + sinY * yt.len * 0.04, sy + yt.h * 0.78, yt.z + cosY * yt.len * 0.04, yt.yaw, yt.beam, yt.h * 0.68, yt.len);
    setInstY(ygArr, idx, yt.x + sinY * yt.len * 0.06, sy + yt.h * 0.84, yt.z + cosY * yt.len * 0.06, yt.yaw, yt.beam, yt.h * 0.68, yt.len);
    setInstY(ydArr, idx, yt.x - sinY * yt.len * 0.28, sy + yt.h * 0.54, yt.z - cosY * yt.len * 0.28, yt.yaw, yt.beam, 1.0, yt.len);
  });
  yHulls.name = 'monaco_yachts';
  yCabins.name = 'monaco_yachts_cabins';
  yGlass.name = 'monaco_yachts_glass';
  yDecks.name = 'monaco_yachts_decks';
  group.add(yHulls, yCabins, yGlass, yDecks);

  // ---- MEDITERRANEAN DATE PALMS & RIVIERA CYPRESS / PINE GARDENS (560 instanced trees, zero obstructions!)
  const maxPalms = 180;
  const maxPines = 380;
  const palmTrunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 6.8, 5);
  const palmTrunkMat = new THREE.MeshLambertMaterial({ color: 0x6e543c });
  const palmCanopyGeo = buildDatePalmCanopyGeometry();
  const palmLeafMat = new THREE.MeshLambertMaterial({ color: 0x3f7d3a, side: THREE.DoubleSide });
  const pineCanopyGeo = new THREE.ConeGeometry(2.6, 8.8, 6);
  const pineMat = new THREE.MeshLambertMaterial({ color: 0x265930 });

  const palmTrunks = new THREE.InstancedMesh(palmTrunkGeo, palmTrunkMat, maxPalms);
  const palmLeaves = new THREE.InstancedMesh(palmCanopyGeo, palmLeafMat, maxPalms);
  const pineCanopies = new THREE.InstancedMesh(pineCanopyGeo, pineMat, maxPines);

  let palmCount = 0;
  let pineCount = 0;

  const ptArr = palmTrunks.instanceMatrix.array as Float32Array;
  const plArr = palmLeaves.instanceMatrix.array as Float32Array;
  const pnArr = pineCanopies.instanceMatrix.array as Float32Array;
  // Curated Date Palms lining Casino Square, Jardins du Casino, Boulingrins & Port Hercule promenade!
  let rng = 0x51a7c3d1;
  for (let seed = 11; (palmCount < maxPalms || pineCount < maxPines) && seed < 14000; seed++) {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    const u = rng / 4294967296;
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    const v = rng / 4294967296;
    const x = -880 + u * 1680;
    const z = -920 + v * 1720;
    if (!onLand(x, z)) continue;
    if (!pitClear(x, z, 9.0) || !clearance.isPointClear(x, z, 11.0)) continue;
    let nearStand = false;
    for (let k = 0; k < placedStandSpots.length; k++) {
      const ps = placedStandSpots[k];
      if ((x - ps.x) ** 2 + (z - ps.z) ** 2 < ps.r * ps.r) {
        nearStand = true;
        break;
      }
    }
    if (nearStand) continue;
    // Skip Olympic pool & pit garage footprint
    if (x > -288 && x < -194 && z > 125 && z < 362) continue;

    const ty = fastHillY(x, z);
    const sc = 0.85 + ((seed * 17) % 8) * 0.08;
    // Palms near the coast, Casino Square & lower Monte Carlo; cypresses & pines across the Riviera hillsides!
    if (ty < 56 && palmCount < maxPalms && seed % 3 === 0) {
      setInstY(ptArr, palmCount, x, ty + 3.2 * sc, z, seed * 0.6, sc, sc, sc);
      setInstY(plArr, palmCount, x, ty + 6.4 * sc, z, seed * 0.6, sc, sc, sc);
      palmCount++;
    } else if (pineCount < maxPines) {
      setInstY(pnArr, pineCount, x, ty + 4.0 * sc, z, seed * 0.4, sc * 1.15, sc * 1.1, sc * 1.15);
      pineCount++;
    }
  }
  palmTrunks.count = palmCount;
  palmLeaves.count = palmCount;
  pineCanopies.count = pineCount;
  palmTrunks.name = 'monaco_palm_trunks';
  palmLeaves.name = 'monaco_palm_leaves';
  pineCanopies.name = 'monaco_riviera_pines';
  group.add(palmTrunks, palmLeaves, pineCanopies);

  // Lush Jardins du Casino emerald lawn terrace in front of Casino Square
  if (casinoSpot) {
    const garden = new THREE.Mesh(new THREE.BoxGeometry(28, 1.2, 16), gardenMat);
    garden.position.set(casinoSpot.x - Math.sin(casinoSpot.angle) * 20, casinoSpot.y - 0.8, casinoSpot.z - Math.cos(casinoSpot.angle) * 20);
    garden.rotation.y = casinoSpot.angle;
    garden.name = 'monaco_terrain';
    if (clearance.boxClearance(garden.position.x, garden.position.z, casinoSpot.angle, 28, 16) > 3) {
      group.add(garden);
    }
  }

  // ---- 10 BROADCAST CAMERAS & 200 MINIMAP POINTS
  const broadcastCams: BroadcastCam[] = [
    { t: 0.06, lat: -16, h: 14, fov: 46 },  // Boulevard Albert 1er Start/Finish & Paddock Club
    { t: 0.125, lat: -18, h: 15, fov: 45 }, // T1 Sainte Devote & Beau Rivage climb
    { t: 0.29, lat: -16, h: 14, fov: 45 },  // Massenet sweeping into Casino Square
    { t: 0.33, lat: -18, h: 16, fov: 46 },  // Casino de Monte-Carlo & Gardens
    { t: 0.44, lat: -18, h: 18, fov: 44 },  // Fairmont Hairpin & Nikki Beach Hotel
    { t: 0.49, lat: -16, h: 15, fov: 45 },  // Portier & Louis II Tunnel Entrance
    { t: 0.63, lat: -18, h: 14, fov: 46 },  // Tunnel Exit & Nouvelle Chicane
    { t: 0.72, lat: 18, h: 15, fov: 46 },   // Tabac & Port Hercule Superyachts
    { t: 0.83, lat: -18, h: 15, fov: 45 },  // Piscine / Swimming Pool Complex
    { t: 0.94, lat: -16, h: 15, fov: 46 },  // La Rascasse & Anthony Noghes
  ].map(({ t, lat, h, fov }) => {
    const f = sampleTrackFrame(curve, t);
    return { t, pos: f.pos.clone().addScaledVector(f.right, lat).add(new THREE.Vector3(0, h, 0)), fov };
  });

  const minimapPoints = Array.from({ length: 200 }, (_, i) => {
    const p = curve.getPointAt(i / 200);
    return { x: p.x, z: p.z };
  });

  validateIndexedGeometries(group);

  return {
    group,
    curve,
    length,
    halfWidth: MONACO_HALF_WIDTH,
    kerbWidth: MONACO_KERB_WIDTH,
    getHalfWidthAt: hw,
    minimapPoints,
    broadcastCams,
    circuitLabel: 'MONACO GP',
    pitLaneInfo: {
      entryT: ENTRY_T,
      wallStartT: WALL_START_T,
      wallEndT: WALL_END_T,
      exitT: EXIT_T,
      fastLaneOffset: FAST,
      boxLaneOffset: BOX,
      scParkT: 0.056,
      scParkLane: BOX,
      speedLimitStartT: 0.96449,
      speedLimitEndT: 0.08914,
      // Stall centre 3.45 m behind the garage doors, like the recessed bays on standard pits
      garageBayOffset: FAST - GARAGE_FRONT - 3.45,
      garageBaySpanM: GARAGE_BAY_SPAN_M,
      teamBoxes,
      teamColors: { ...DEFAULT_TEAM_COLORS },
      samplePitFrame: pitFrame,
      speedLimitKmh: 60,
    },
    setStartLights(n) {
      lights.forEach((m, i) => m.color.setHex(i < n ? 0xff2121 : 0x252b32));
    },
    setTrackWetness(w) {
      const ww = THREE.MathUtils.clamp(w, 0, 1);
      asphaltMat.roughness = 0.78 - 0.52 * ww;
      asphaltMat.metalness = 0.08 + 0.34 * ww;
      asphaltMat.color.setHex(0xffffff).multiplyScalar(1 - ww * 0.25);
    },
    getTargetSpeedKmh: profile.getTargetSpeedKmh,
    getCurvatureAt: profile.getCurvatureAt,
    getIdealLaneAt: profile.getIdealLaneAt,
    isStraightAt: profile.isStraightAt,
  };
}
