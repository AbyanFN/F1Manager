import * as THREE from 'three';
import type { BahrainTrack, PitLaneInfo } from './bahrainTrack';
import {
  AUSTIN_APEX_T,
  AUSTIN_SAMPLES as SAMPLES,
  AUSTIN_TRACK_LENGTH_M as L,
  buildAustinTrackProfile,
} from '../sim/austinGeometry';
import {
  AUSTIN_BARRIERS,
  AUSTIN_BLOCKS,
  AUSTIN_BOXES,
  AUSTIN_BRIDGES,
  AUSTIN_COVER,
  AUSTIN_FIELDS,
  AUSTIN_GRID as GRID,
  AUSTIN_HEIGHTS,
  AUSTIN_KERB_L,
  AUSTIN_KERB_R,
  AUSTIN_LOTS,
  AUSTIN_PAINT,
  AUSTIN_PIT,
  AUSTIN_PIT_ROUTE,
  AUSTIN_PONDS,
  AUSTIN_ROADS,
  AUSTIN_STANDS,
  AUSTIN_STAR,
  AUSTIN_TREES,
} from './austinSite';
import {
  buildRibbonGeometry,
  buildTeamGarageBays,
  canvasTex,
  createGrandstand,
  DEFAULT_GARAGE_TEAMS,
  DEFAULT_TEAM_COLORS,
  GARAGE_BAY_SPAN_M,
  indexedVertexNormals,
  makeAsphaltTexture,
  makeBannerTexture,
  makeBrakingBoardTexture,
  makeCheckeredLineTexture,
  makeCrowdTexture,
  makeKerbTexture,
  sampleTrackFrame,
  validateIndexedGeometries,
  type RibbonOptions,
  type TrackFrame,
} from './trackShared';

// t = 0.06 is the physical start line, because the grid is placed behind it. The timing line is 296 m earlier,
// just after T20 (FIA start line offset 0.296 km). Distances d below are metres from the start line.
const SF_T = 0.06;
const FINISH_D = -296.2;
const GROUND_Y = -14; // lowest asphalt is -3.7 m, y = 0 is the flat pit straight (154.8 m above sea level)
const UP = new THREE.Vector3(0, 1, 0);
const { entry: ENTRY, exit: EXIT, step: ROUTE_STEP, fast: FAST } = AUSTIN_PIT;
const BOX = FAST - 6.9;
const RED = 0xc8452a,
  NAVY = 0x1f2747,
  WHITE = 0xf1efe9;
/** Lap fraction of a distance from the start line. The pit road crosses the 0/1 seam, so compare metres, not t. */
const at = (d: number) => (((SF_T + d / L) % 1) + 1) % 1;
const meters = (t: number) => (((t - SF_T + 1.5) % 1) - 0.5) * L;
const lapD = (t: number) => ((t - SF_T + 1) % 1) * L;
const ease = THREE.MathUtils.smoothstep;
const yawOf = (f: TrackFrame) => Math.atan2(f.tan.x, f.tan.z);
const offset = (f: TrackFrame, r: number, y = 0, d = 0) =>
  f.pos.clone().addScaledVector(f.right, r).addScaledVector(f.tan, d).addScaledVector(UP, y);

// Pit road edges around the fast lane: a wide concrete apron only in front of the garages.
const pitLeft = (d: number) => 3 + 12.35 * (ease(d, -326, -312) - ease(d, 66, 84));
const pitRight = (d: number) => 3.2 - 0.4 * ease(d, 110, 150);

const routeAt = (d: number, axis: number) => {
  const u = THREE.MathUtils.clamp((d - ENTRY) / ROUTE_STEP, 0, AUSTIN_PIT_ROUTE.length / 3 - 1.001);
  const i = Math.floor(u),
    f = u - i,
    last = AUSTIN_PIT_ROUTE.length / 3 - 1;
  const p1 = AUSTIN_PIT_ROUTE[i * 3 + axis],
    p2 = AUSTIN_PIT_ROUTE[(i + 1) * 3 + axis];
  const p0 = i > 0 ? AUSTIN_PIT_ROUTE[(i - 1) * 3 + axis] : 2 * p1 - p2;
  const p3 = i + 2 <= last ? AUSTIN_PIT_ROUTE[(i + 2) * 3 + axis] : 2 * p2 - p1;
  return p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
};

function buildPit(curve: THREE.CatmullRomCurve3): PitLaneInfo {
  const samplePitFrame = (t: number, point: THREE.Vector3, tangent: THREE.Vector3) => {
    const d = meters(t);
    // The entry funnel arms before the split: such a car is still on the race track.
    if (d <= ENTRY || d >= EXIT) {
      curve.getPointAt(t, point);
      curve.getTangentAt(t, tangent);
      return;
    }
    point.set(routeAt(d, 0), routeAt(d, 1), routeAt(d, 2));
    const a = Math.max(ENTRY, d - 0.5),
      b = Math.min(EXIT, d + 0.5);
    tangent
      .set(routeAt(b, 0) - routeAt(a, 0), routeAt(b, 1) - routeAt(a, 1), routeAt(b, 2) - routeAt(a, 2))
      .normalize();
  };
  return {
    entryT: at(ENTRY),
    exitT: at(EXIT),
    wallStartT: at(-386),
    wallEndT: at(124),
    fastLaneOffset: FAST,
    boxLaneOffset: BOX,
    garageBayOffset: AUSTIN_BOXES.front - 3.45,
    garageBaySpanM: GARAGE_BAY_SPAN_M,
    approachSpeedKmh: 80,
    speedLimitKmh: 80,
    // Limit lines measured from imagery: 394 m apart.
    speedLimitStartT: at(-322),
    speedLimitEndT: at(72),
    scParkT: at(24),
    scParkLane: BOX,
    redQueueAnchorT: at(18),
    pitEdgeLeftAt: (t) => FAST - pitLeft(meters(t)),
    pitEdgeRightAt: (t) => FAST + pitRight(meters(t)),
    teamBoxes: {},
    teamColors: { ...DEFAULT_TEAM_COLORS },
    samplePitFrame,
  };
}

/** Terrain heights and a bilinear-by-triangle lookup that matches the mesh exactly. */
function decodeTerrain() {
  const { x0, z0, step, cols, rows } = GRID;
  const h = new Float32Array(cols * rows);
  const digit = (i: number) => {
    const c = AUSTIN_HEIGHTS.charCodeAt(i);
    return c < 58 ? c - 48 : c - 87;
  };
  for (let i = 0; i < h.length; i++) h[i] = (digit(2 * i) * 36 + digit(2 * i + 1)) * 0.05 - 16;
  const heightAt = (x: number, z: number) => {
    const u = THREE.MathUtils.clamp((x - x0) / step, 0, cols - 1.001),
      v = THREE.MathUtils.clamp((z - z0) / step, 0, rows - 1.001);
    const i = Math.floor(u),
      j = Math.floor(v),
      a = u - i,
      b = v - j,
      q = j * cols + i;
    if (a + b <= 1) return h[q] + (h[q + 1] - h[q]) * a + (h[q + cols] - h[q]) * b;
    const c = h[q + cols + 1];
    return c + (h[q + cols] - c) * (1 - a) + (h[q + 1] - c) * (1 - b);
  };
  return { h, heightAt };
}

type Item = [x: number, y: number, z: number, w: number, h: number, d: number, color: number, yaw?: number];
type Rod = [a: THREE.Vector3, b: THREE.Vector3, radius: number, color: number];

export function createAustinTrack(): BahrainTrack {
  const profile = buildAustinTrackProfile();
  const { curve, length, getHalfWidthAt: hw } = profile;
  const group = new THREE.Group();
  group.name = 'Circuit of the Americas';
  const pit = buildPit(curve);
  const { h: heights, heightAt } = decodeTerrain();
  const points = curve.points;
  const frames: TrackFrame[] = points.map((pos, i) => {
    const tan = new THREE.Vector3()
      .subVectors(points[(i + 1) % SAMPLES], points[(i + SAMPLES - 1) % SAMPLES])
      .normalize();
    return { pos, tan, right: new THREE.Vector3(-tan.z, 0, tan.x).normalize() };
  });
  const widths = frames.map((_, i) => hw(i / SAMPLES));
  const frame = (d: number) => sampleTrackFrame(curve, at(d));
  const sf = frame(0);
  const pitYaw = yawOf(sf);
  const pitPoint = (d: number, r: number, y: number) => offset(sf, r, y, d);

  // ---- helpers
  const items: Item[] = [],
    rods: Rod[] = [];
  const unit = new THREE.BoxGeometry();
  const matte = (color: number, side: THREE.Side = THREE.FrontSide) => new THREE.MeshLambertMaterial({ color, side });
  const mesh = (name: string, geometry: THREE.BufferGeometry, material: THREE.Material) => {
    const m = new THREE.Mesh(geometry, material);
    m.name = name;
    group.add(m);
    return m;
  };
  const place = (p: THREE.Vector3, w: number, h: number, d: number, color: number, yaw = 0) =>
    items.push([p.x, p.y, p.z, w, h, d, color, yaw]);
  const batch = (name: string, data: Item[], geo: THREE.BufferGeometry = unit, mat: THREE.Material = matte(0xffffff)) => {
    const m = new THREE.InstancedMesh(geo, mat, data.length);
    const colors = new Map<number, THREE.Color>();
    const v = m.instanceMatrix.array;
    for (let i = 0; i < data.length; i++) {
      const [x, y, z, w, h, d, tint, yaw] = data[i];
      const c = yaw ? Math.cos(yaw) : 1,
        s = yaw ? Math.sin(yaw) : 0,
        j = i * 16;
      v[j] = c * w;
      v[j + 2] = -s * w;
      v[j + 5] = h;
      v[j + 8] = s * d;
      v[j + 10] = c * d;
      v[j + 12] = x;
      v[j + 13] = y;
      v[j + 14] = z;
      v[j + 15] = 1;
      if (!colors.has(tint)) colors.set(tint, new THREE.Color(tint));
      m.setColorAt(i, colors.get(tint)!);
    }
    m.name = name;
    group.add(m);
    return m;
  };
  const board = (name: string, map: THREE.Texture, p: THREE.Vector3, yaw: number, w: number, h: number) => {
    const m = mesh(name, new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map }));
    m.rotation.y = yaw;
    m.position.copy(p);
    return m;
  };
  /** Lattice gantry or footbridge between two ground points. */
  const truss = (a: THREE.Vector3, b: THREE.Vector3, y: number, w: number, h: number, color: number, deck: boolean) => {
    const mid = a.clone().add(b).multiplyScalar(0.5),
      len = Math.hypot(b.x - a.x, b.z - a.z),
      yaw = Math.atan2(b.x - a.x, b.z - a.z);
    const side = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const along = b.clone().sub(a).setY(0).normalize();
    for (const s of [-1, 1]) {
      for (const lift of [0, h])
        items.push([mid.x + (side.x * s * w) / 2, y + lift, mid.z + (side.z * s * w) / 2, 0.24, 0.24, len, color, yaw]);
      const n = Math.max(2, Math.round(len / 5));
      for (let i = 0; i < n; i++) {
        const p = a.clone().addScaledVector(along, (i * len) / n).addScaledVector(side, (s * w) / 2);
        const q = a.clone().addScaledVector(along, ((i + 1) * len) / n).addScaledVector(side, (s * w) / 2);
        p.y = y + (i % 2 ? h : 0);
        q.y = y + (i % 2 ? 0 : h);
        rods.push([p, q, 0.09, color]);
      }
    }
    if (deck) items.push([mid.x, y, mid.z, w, 0.28, len, 0xb9b3a8, yaw]);
    for (const e of [a, b]) {
      const g = heightAt(e.x, e.z) - 0.4;
      for (const s of [-1, 1])
        items.push([e.x + (side.x * s * w) / 2, (g + y + h) / 2, e.z + (side.z * s * w) / 2, 0.5, y + h - g, 0.5, color, yaw]);
    }
  };

  // ---- terrain with the land cover seen in the imagery
  const { x0, z0, step, cols, rows } = GRID;
  const spanX = (cols - 1) * step,
    spanZ = (rows - 1) * step;
  const xyz = new Float32Array(cols * rows * 3),
    uv = new Float32Array(cols * rows * 2),
    tri = new Uint16Array((cols - 1) * (rows - 1) * 6);
  let k = 0;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const a = j * cols + i;
      xyz[3 * a] = x0 + i * step;
      xyz[3 * a + 1] = heights[a];
      xyz[3 * a + 2] = z0 + j * step;
      uv[2 * a] = i / (cols - 1);
      uv[2 * a + 1] = 1 - j / (rows - 1);
      if (i === cols - 1 || j === rows - 1) continue;
      tri[k++] = a;
      tri[k++] = a + cols;
      tri[k++] = a + 1;
      tri[k++] = a + 1;
      tri[k++] = a + cols;
      tri[k++] = a + cols + 1;
    }
  const land = new THREE.BufferGeometry();
  land.setAttribute('position', new THREE.BufferAttribute(xyz, 3));
  land.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  land.setIndex(new THREE.BufferAttribute(tri, 1));
  land.setAttribute('normal', new THREE.BufferAttribute(indexedVertexNormals(xyz, tri), 3));
  const COVER = ['#59603c', '#8b8258', '#b39d78', '#a29c92'];
  const ground = new THREE.MeshLambertMaterial({
    map: canvasTex(
      2048,
      1456,
      (ctx) => {
        const small = document.createElement('canvas');
        small.width = cols;
        small.height = rows;
        const px = small.getContext('2d')!;
        for (let j = 0; j < rows; j++)
          for (let i = 0; i < cols; ) {
            const c = AUSTIN_COVER[j * cols + i];
            let n = 1;
            while (i + n < cols && AUSTIN_COVER[j * cols + i + n] === c) n++;
            px.fillStyle = COVER[+c];
            px.fillRect(i, j, n, 1);
            i += n;
          }
        const kx = 2048 / spanX,
          kz = 1456 / spanZ;
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(small, -kx * 7, -kz * 7, 2048 + kx * 14, 1456 + kz * 14);
        // Deterministic speckle so the smoothed cover does not look airbrushed.
        for (let i = 0; i < 5200; i++) {
          ctx.fillStyle = i % 2 ? 'rgba(52,58,30,.07)' : 'rgba(222,205,164,.06)';
          ctx.fillRect((i * 733 + ((i * i) % 97) * 11) % 2048, (i * 389 + ((i * i) % 53) * 17) % 1456, 2 + (i % 3), 2 + (i % 2));
        }
        ctx.setTransform(kx, 0, 0, kz, -x0 * kx, -z0 * kz);
        const path = (p: readonly number[], from: number) => {
          ctx.beginPath();
          ctx.moveTo(p[from], p[from + 1]);
          for (let i = from + 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
        };
        for (const lot of AUSTIN_LOTS) {
          path(lot, 0);
          ctx.fillStyle = '#9b958b';
          ctx.fill();
        }
        ctx.lineCap = ctx.lineJoin = 'round';
        for (const road of AUSTIN_ROADS) {
          path(road, 1);
          ctx.strokeStyle = road[0] === 9 ? '#a8432c' : '#b2a996';
          ctx.lineWidth = road[0] + 2.4;
          ctx.stroke();
          ctx.strokeStyle = road[0] === 9 || road[0] === 16 ? '#55565a' : '#8d8a85';
          ctx.lineWidth = road[0];
          ctx.stroke();
        }
      },
      { repeat: false },
    ),
  });
  mesh('hill_country_terrain', land, ground);
  const far = mesh('far_plain', new THREE.PlaneGeometry(15000, 15000), matte(0x7f7b52));
  far.rotation.x = -Math.PI / 2;
  far.position.y = GROUND_Y;
  const water = new THREE.MeshPhongMaterial({ color: 0x3b5a50, specular: 0x5d7a78, shininess: 40 });
  for (const [y, ...p] of AUSTIN_PONDS) {
    const shape = new THREE.Shape();
    for (let i = 0; i < p.length; i += 2) shape[i ? 'lineTo' : 'moveTo'](p[i], -p[i + 1]);
    const pond = mesh('pond', new THREE.ShapeGeometry(shape), water);
    pond.rotation.x = -Math.PI / 2;
    let top = y;
    for (let i = 0; i < p.length; i += 2) top = Math.max(top, heightAt(p[i], p[i + 1]) - 0.9);
    pond.position.y = top;
  }

  // ---- race track surface
  const asphalt = new THREE.MeshStandardMaterial({ map: makeAsphaltTexture('#3c3c3f'), roughness: 0.86 });
  const pitAsphalt = new THREE.MeshStandardMaterial({ color: 0x6b6a69, roughness: 0.86 });
  const paint = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const flat = (color: number) => new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });
  const ribbon = (name: string, mat: THREE.Material, uvLenM: number, opts: Omit<RibbonOptions, 'samples' | 'lengthM' | 'uvLenM'>) =>
    mesh(name, buildRibbonGeometry(curve, { samples: SAMPLES, lengthM: length, uvLenM, frames, flatUpNormals: true, ...opts }), mat);
  const widthAt = (t: number) => widths[Math.round(t * SAMPLES) % SAMPLES];
  ribbon('austin_asphalt', asphalt, 14, { latLeft: (t) => -widthAt(t), latRight: widthAt });
  const kerbMat = new THREE.MeshLambertMaterial({ map: makeKerbTexture('#c8452a', '#f3f1ea') });
  const borderMat = flat(RED),
    vergeMat = flat(0x8a8158),
    whiteMat = flat(WHITE),
    navyMat = flat(NAVY);
  const spans = (list: readonly (readonly number[])[]) => (t: number) => {
    const d = lapD(t);
    return !list.some(([a, b]) => (a < b ? d >= a && d <= b : d >= a || d <= b));
  };
  const BORDER = 2.2;
  for (const side of [-1, 1]) {
    // The left border gives way to the pit road at its entry and exit.
    const open = side < 0 ? (t: number) => (meters(t) > -530 && meters(t) < -492) || (meters(t) > 122 && meters(t) < 232) : () => false;
    const lat = (r: number) => (t: number) => side * (widthAt(t) + r);
    const strip = (a: number, b: number, ya: number, yb = ya) => ({
      latLeft: lat(side < 0 ? b : a),
      latRight: lat(side < 0 ? a : b),
      yLeft: () => (side < 0 ? yb : ya),
      yRight: () => (side < 0 ? ya : yb),
    });
    ribbon('track_edge', paint, 5, { ...strip(-0.2, 0, 0.022), skipUpCheck: true });
    ribbon('red_border', borderMat, 5, { ...strip(0, BORDER, 0.004), skip: open });
    ribbon('verge', vergeMat, 5, { ...strip(BORDER, BORDER + 2.6, 0, -0.34), skip: (t) => open(t) || (side < 0 && meters(t) > -390 && meters(t) < 124) });
    ribbon('kerbs', kerbMat, 3.4, { ...strip(0, profile.kerbWidth, 0.03, 0.065), skipUpCheck: true, skip: spans(side < 0 ? AUSTIN_KERB_L : AUSTIN_KERB_R) });
  }

  // ---- stars-and-stripes run-offs (T2, T3-T5, T16-T19) with the bands measured on the imagery
  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.4 : 1,
      a = (i * Math.PI) / 5;
    starShape[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r);
  }
  const starGeo = new THREE.ShapeGeometry(starShape).rotateX(-Math.PI / 2);
  const stars: Item[] = [];
  const star = (d: number, r: number, size: number, color: number, y = 0.045) => {
    const f = frame(d),
      p = offset(f, r, y);
    stars.push([p.x, p.y, p.z, size, 1, size, color, yawOf(f) + (r < 0 ? 0 : Math.PI) + size]);
  };
  const BANDS: [number, number, number][][] = [
    // T2, left
    [[2.2, 5, WHITE], [5, 9, NAVY], [9, 10, WHITE], [10, 13.6, NAVY], [13.6, 14.8, WHITE], [14.8, 20.5, RED]],
    // T3-T5, right
    [[2.2, 10, NAVY], [10, 17, WHITE], [17, 23, RED]],
    // T16-T19, left
    [[2.2, 5.6, WHITE], [5.6, 9.8, NAVY], [9.8, 11, WHITE], [11, 15.8, NAVY], [15.8, 16.8, WHITE], [16.8, 21.5, RED]],
  ];
  const bandMat = new Map([[WHITE, whiteMat], [NAVY, navyMat], [RED, borderMat]]);
  AUSTIN_PAINT.slice(0, 3).forEach(([side, a, b], n) => {
    const taper = (t: number) => Math.min(1, ease(lapD(t), a - 1, a + 14) * 0.6 + 0.4, 1.08 - ease(lapD(t), b - 70, b + 4));
    for (const [p, q, color] of BANDS[n]) {
      const lat = (r: number) => (t: number) => side * (widthAt(t) + BORDER + (r - 2.2) * (n === 1 ? 1 : taper(t)));
      ribbon('painted_runoff', bandMat.get(color)!, 6, {
        latLeft: lat(side < 0 ? q : p),
        latRight: lat(side < 0 ? p : q),
        yLeft: () => 0.012,
        yRight: () => 0.012,
        skip: (t) => lapD(t) < a || lapD(t) > b,
      });
    }
  });
  const [t2, t3, , ] = AUSTIN_PAINT,
    t16 = AUSTIN_PAINT[2];
  const along = (p: readonly number[], u: number) => p[1] + (p[2] - p[1]) * u;
  star(along(t2, 0.33), -21, 7.5, RED);
  for (const [u, r, s, c] of [[0.05, 12, 1.6, RED], [0.12, 13, 2.6, NAVY], [0.22, 12, 1.2, WHITE], [0.28, 12, 1.2, WHITE], [0.4, 14, 2, NAVY], [0.45, 22, 2.8, RED], [0.51, 15, 2.2, NAVY], [0.58, 16.5, 2.2, RED], [0.68, 17, 1.2, WHITE]]) star(along(t2, u), -r - 2, s, c);
  star(along(t3, 0.2), 27, 8.5, NAVY);
  star(along(t3, 0.12), 17, 5, RED);
  for (const [u, r, s, c] of [[0.03, 20, 2.6, RED], [0.3, 22, 2.8, RED], [0.34, 17, 4.6, NAVY], [0.37, 24, 2.6, RED], [0.36, 28, 2.4, WHITE], [0.14, 27, 3.5, RED], [0.25, 29, 2.2, WHITE]]) star(along(t3, u), r, s, c);
  star(along(t16, 0.07), -20, 10, RED);
  star(along(t16, 0.86), -21, 10, RED);
  for (const [u, r, s, c] of [[0.01, 14, 1.8, WHITE], [0.02, 20, 3.2, NAVY], [0.03, 17, 3.2, RED], [0.1, 18, 3.6, NAVY], [0.13, 19, 3.6, WHITE], [0.15, 25, 2.8, NAVY], [0.17, 21, 3.6, RED], [0.2, 19, 1.8, WHITE], [0.22, 15, 1.8, RED], [0.24, 18, 1.8, WHITE], [0.73, 18, 3.6, WHITE], [0.77, 14, 4.2, RED], [0.81, 19, 3.8, NAVY], [0.93, 23, 4, WHITE], [0.95, 17, 4, RED], [0.91, 14, 2, RED]]) star(along(t16, u), -r - 1, s, c);

  // ---- T12: the Lone Star flag on the escape road, T1: red fan at the top of the hill
  const surfaceY = (x: number, z: number) => {
    // Level with the asphalt next to the track, on the terrain further out.
    let best = Infinity,
      n = 0;
    for (let i = 0; i < SAMPLES; i += 2) {
      const e = (frames[i].pos.x - x) ** 2 + (frames[i].pos.z - z) ** 2;
      if (e < best) [best, n] = [e, i];
    }
    const g = heightAt(x, z) + 0.16;
    return Math.max(g, THREE.MathUtils.lerp(frames[n].pos.y + 0.012, g, ease(Math.sqrt(best) - widths[n], 7, 16)));
  };
  for (const [color, ...p] of AUSTIN_FIELDS) {
    const outline: THREE.Vector2[] = [];
    for (let i = 0; i < p.length; i += 2) outline.push(new THREE.Vector2(p[i], -p[i + 1]));
    let tris = THREE.ShapeUtils.triangulateShape(outline, []).map((f) => f.map((v) => outline[v]));
    // Quarter the triangles so the paint can follow the ground without open seams.
    const half = (a: THREE.Vector2, b: THREE.Vector2) => new THREE.Vector2((a.x + b.x) / 2, (a.y + b.y) / 2);
    for (let pass = 0; pass < 3; pass++)
      tris = tris.flatMap(([a, b, c]) => {
        const p1 = half(a, b),
          p2 = half(b, c),
          p3 = half(c, a);
        return [[a, p1, p3], [p1, b, p2], [p3, p2, c], [p1, p2, p3]];
      });
    const cache = new Map<string, number>();
    const pos = new Float32Array(tris.length * 9),
      nor = new Float32Array(tris.length * 9);
    tris.flat().forEach((v, i) => {
      const key = v.x.toFixed(2) + v.y.toFixed(2);
      if (!cache.has(key)) cache.set(key, surfaceY(v.x, -v.y));
      pos.set([v.x, cache.get(key)!, -v.y], i * 3);
      nor[i * 3 + 1] = 1;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    mesh('painted_field', g, color === 'white' ? whiteMat : color === 'red' ? borderMat : navyMat);
  }
  const [starX, starZ] = AUSTIN_STAR;
  stars.push([starX, surfaceY(starX, starZ) + 0.12, starZ, 10, 1, 10, WHITE, Math.atan2(-starX, -starZ)]);
  batch('painted_stars', stars, starGeo, flat(0xffffff));

  // ---- barriers with debris fence along every mapped guard rail
  {
    let segs = 0;
    for (const line of AUSTIN_BARRIERS) segs += line.length / 2 - 1;
    for (const [name, lo, hi, repeat] of [
      ['guard_rail', -0.4, 1.05, 12],
      ['debris_fence', 1.02, 3.6, 5],
    ] as const) {
      const pos = new Float32Array(segs * 12),
        nor = new Float32Array(segs * 12),
        tex = new Float32Array(segs * 8),
        idx = segs * 4 < 65536 ? new Uint16Array(segs * 6) : new Uint32Array(segs * 6);
      let s = 0;
      for (const line of AUSTIN_BARRIERS) {
        let run = 0;
        for (let i = 0; i + 3 < line.length; i += 2, s++) {
          const [ax, az, bx, bz] = [line[i], line[i + 1], line[i + 2], line[i + 3]];
          const ay = heightAt(ax, az),
            by = heightAt(bx, bz),
            len = Math.hypot(bx - ax, bz - az) || 1;
          pos.set([ax, ay + lo, az, bx, by + lo, bz, bx, by + hi, bz, ax, ay + hi, az], s * 12);
          const nx = (bz - az) / len,
            nz = (ax - bx) / len;
          for (let v = 0; v < 4; v++) nor.set([nx, 0, nz], s * 12 + v * 3);
          const u0 = run / repeat,
            u1 = (run + len) / repeat;
          tex.set([u0, 0, u1, 0, u1, 1, u0, 1], s * 8);
          idx.set([s * 4, s * 4 + 1, s * 4 + 2, s * 4, s * 4 + 2, s * 4 + 3], s * 6);
          run += len;
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(tex, 2));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      const map = canvasTex(256, 64, (ctx) => {
        if (name === 'guard_rail') {
          ctx.fillStyle = '#c9c7c0';
          ctx.fillRect(0, 0, 256, 64);
          ctx.fillStyle = '#8b8d90';
          for (const y of [14, 30, 46]) ctx.fillRect(0, y, 256, 3);
          ctx.fillStyle = '#1f2747';
          ctx.fillRect(0, 0, 60, 64);
          ctx.fillStyle = '#c8452a';
          ctx.fillRect(60, 0, 34, 64);
        } else {
          ctx.fillStyle = '#4d535c';
          for (let x = 0; x < 256; x += 16) ctx.fillRect(x, 0, 1.6, 64);
          for (let y = 0; y < 64; y += 9) ctx.fillRect(0, y, 256, 1.4);
          ctx.fillRect(0, 0, 6, 64);
        }
      });
      mesh(
        name,
        g,
        name === 'guard_rail'
          ? new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide })
          : new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, alphaTest: 0.35 }),
      );
    }
  }

  // ---- pit road, wall and apron
  const PIT_STEP = 3,
    pitN = Math.round((EXIT - ENTRY) / PIT_STEP) + 1;
  const pitFrames: TrackFrame[] = Array.from({ length: pitN }, (_, i) => {
    const pos = new THREE.Vector3(),
      tan = new THREE.Vector3();
    pit.samplePitFrame!(at(THREE.MathUtils.clamp(ENTRY + i * PIT_STEP, ENTRY + 0.05, EXIT - 0.05)), pos, tan);
    return { pos, tan, right: new THREE.Vector3().crossVectors(tan, UP).normalize() };
  });
  // Indexed by metres instead of t, so the ribbon runs straight through the 0/1 seam.
  const pitD = (u: number) => ENTRY + u * pitN * PIT_STEP;
  const pitRibbon = (name: string, mat: THREE.Material, uvLenM: number, from: number, to: number, l: (d: number) => number, r: (d: number) => number, yl: number, yr = yl) =>
    mesh(
      name,
      buildRibbonGeometry(curve, {
        samples: pitN,
        lengthM: pitN * PIT_STEP,
        uvLenM,
        frames: pitFrames,
        tMin: 0,
        tMax: (pitN - 2) / pitN,
        latLeft: (u) => l(pitD(u)),
        latRight: (u) => r(pitD(u)),
        yLeft: () => yl,
        yRight: () => yr,
        skip: (u) => pitD(u) < from || pitD(u) > to,
        flatUpNormals: yl === yr,
        skipUpCheck: yl !== yr,
      }),
      mat,
    );
  const concrete = matte(0xb7afa1);
  // Where the lanes split and merge the pit tarmac stops at the edge of the race track instead of lying on top of it.
  const pitRoom = pitFrames.map(({ pos }) => {
    let best = Infinity,
      n = 0;
    for (let i = 0; i < SAMPLES; i++) {
      const e = (frames[i].pos.x - pos.x) ** 2 + (frames[i].pos.z - pos.z) ** 2;
      if (e < best) [best, n] = [e, i];
    }
    const { pos: c, right } = frames[n];
    return -((pos.x - c.x) * right.x + (pos.z - c.z) * right.z) - widths[n];
  });
  const roadRight = (d: number) => {
    const u = THREE.MathUtils.clamp((d - ENTRY) / PIT_STEP, 0, pitN - 1.001),
      i = Math.floor(u);
    return Math.max(-pitLeft(d), Math.min(pitRight(d) + 0.1, THREE.MathUtils.lerp(pitRoom[i], pitRoom[i + 1], u - i) + 0.6));
  };
  // Same tarmac as the race track where the lanes split and merge, lighter pit asphalt between the walls.
  for (const [mat, a, b] of [[asphalt, ENTRY, -505], [pitAsphalt, -505, 130], [asphalt, 130, EXIT]] as const)
    pitRibbon('pit_road', mat, 14, a, b, (d) => -Math.min(4.7, pitLeft(d)), roadRight, mat === asphalt ? -0.03 : -0.016, mat === asphalt ? -0.13 : -0.016);
  pitRibbon('pit_apron', concrete, 12, -326, 84, (d) => -pitLeft(d) - 0.2, () => -4.6, -0.012);
  pitRibbon('pit_entry_border', borderMat, 5, -528, -330, (d) => -pitLeft(d) - 1.4, (d) => Math.min(-pitLeft(d), roadRight(d) - 0.6), -0.004);
  pitRibbon('pit_exit_border', borderMat, 5, 90, 236, (d) => -pitLeft(d) - 2.2, (d) => -pitLeft(d), -0.004);
  const wallMat = new THREE.MeshLambertMaterial({
    side: THREE.DoubleSide,
    map: canvasTex(128, 512, (ctx) => {
      ctx.fillStyle = '#e8e6df';
      ctx.fillRect(0, 0, 128, 512);
      ctx.fillStyle = '#1f2747';
      ctx.fillRect(0, 0, 128, 180);
      ctx.fillStyle = '#c8452a';
      ctx.fillRect(0, 180, 128, 60);
    }),
  });
  // Double wall with the team gantry gap between race track and pit lane, d -386 .. 124.
  pitRibbon('pit_wall', wallMat, 24, -386, 124, pitRight, pitRight, 1.1, -0.02);
  pitRibbon('pit_wall_outer', wallMat, 24, -386, 124, (d) => pitRight(d) + 1.35, (d) => pitRight(d) + 1.35, -0.02, 1.1);
  pitRibbon('pit_wall_top', concrete, 8, -386, 124, pitRight, (d) => pitRight(d) + 1.35, 1.08);
  for (let i = 0; i < 11; i++) {
    // Team pit-wall stands: low enough to keep the garage view open from the race track.
    const d = -262 + i * 24;
    place(pitPoint(d, FAST + 3.9, 1.55), 1.05, 0.9, 6.2, 0x23262c, pitYaw);
    place(pitPoint(d, FAST + 3.9, 2.62), 1.3, 0.12, 6.6, 0xe9e7e0, pitYaw);
  }

  // ---- pit building: garages below, Paddock Club above, canopy to the apron
  const { center, length: span, depth, front } = AUSTIN_BOXES;
  const building = new THREE.Group();
  building.name = 'pitBuilding';
  building.position.copy(pitPoint(center, front - depth / 2, 0)).setY(0.07); // pit road level along the boxes
  building.rotation.y = pitYaw + Math.PI; // +X faces the track, +Z points upstream
  group.add(building);
  const block = (r: number, y: number, d: number, w: number, h: number, l: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(unit, mat);
    m.position.set(depth / 2 + r, y, d);
    m.scale.set(w, h, l);
    building.add(m);
  };
  const steel = matte(0x535a63),
    roof = matte(0xd9d8d3),
    glass = matte(0x2b3f4e);
  block(-depth / 2 - 4.2, 2.8, 0, depth - 8.4, 6.6, span, concrete);
  block(-depth / 2, 6.35, 0, depth, 0.5, span, roof);
  block(-depth / 2 - 1.8, 8.6, 0, depth - 4.4, 4, span - 1, glass);
  block(-1.9, 7.15, 0, 0.12, 1.1, span - 1, roof);
  block(-depth / 2 - 0.6, 10.95, 0, depth + 0.9, 0.7, span + 0.4, roof);
  block(-depth / 2 - 3, 12.3, 60, 13, 2, 150, matte(0xaeaca6));
  for (let i = 0; i <= 36; i++) place(pitPoint(center + span * (i / 36 - 0.5) * 0.995, front - 3.4, 8.6), 0.5, 4.2, 0.45, 0xe6e4de, pitYaw);
  const order = ['MCL', 'MER', 'RBR', 'FER', 'WIL', 'RBS', 'AST', 'HAA', 'AUD', 'ALP', 'CAD'];
  const bayZ = order.map((code, i) => {
    const d = -262 + i * 24;
    pit.teamBoxes[code] = at(d);
    return center - d;
  });
  const bays = buildTeamGarageBays({
    teams: order.map((code) => DEFAULT_GARAGE_TEAMS.find((tm) => tm.code === code)!),
    bayZ,
    bayWidth: 17,
    bayDepth: 8,
    wallHeight: 6.1,
    rowMinZ: -span / 2,
    rowMaxZ: span / 2,
    boxLaneDistance: BOX - front,
    namePrefix: 'austin_pit',
  });
  bays.position.x = depth / 2;
  building.add(bays);
  const venue = makeBannerTexture('CIRCUIT OF THE AMERICAS', '#1f2747', '#ffffff', '#c8452a');
  const gpBanner = makeBannerTexture('UNITED STATES GRAND PRIX', '#c8452a', '#ffffff', '#1f2747');
  board('paddock_sign', venue, pitPoint(center + 40, front - 1.6, 8.7), pitYaw - Math.PI / 2, 46, 3.4);
  board('paddock_sign_2', gpBanner, pitPoint(center - 90, front - 1.6, 8.7), pitYaw - Math.PI / 2, 46, 3.4);

  // ---- start line, grid, timing line and gantry
  const startLine = mesh('start_line', new THREE.PlaneGeometry(hw(SF_T) * 2, 0.35), paint);
  startLine.rotation.order = 'YXZ';
  startLine.rotation.set(-Math.PI / 2, pitYaw, 0);
  startLine.position.copy(pitPoint(0, 0, 0.035));
  for (let i = 0; i < 22; i++) {
    const d = -14 - i * 8,
      side = i % 2 ? 2.4 : -2.4;
    place(pitPoint(d, side, 0.03), 2.75, 0.02, 0.17, 0xf6f6ed, pitYaw);
    for (const s of [-1, 1]) place(pitPoint(d - 1.3, side + s * 1.3, 0.03), 0.14, 0.02, 2.6, 0xf6f6ed, pitYaw);
  }
  const fin = frame(FINISH_D);
  const stripe = board('finish', makeCheckeredLineTexture(), offset(fin, 0, 0.035), 0, hw(at(FINISH_D)) * 2, 1.25);
  stripe.rotation.order = 'YXZ';
  stripe.rotation.set(-Math.PI / 2, yawOf(fin), 0);
  const lights: THREE.MeshBasicMaterial[] = [];
  const gantryR = hw(SF_T) + 3.1;
  for (const r of [-gantryR, gantryR]) place(pitPoint(20, r, 4.1), 0.55, 8.8, 0.65, 0x2f3640, pitYaw);
  place(pitPoint(20, 0, 8.1), gantryR * 2 + 0.6, 1.9, 0.9, 0x1f2747, pitYaw);
  board('start_gantry', gpBanner, pitPoint(19.5, 0, 8.1), pitYaw + Math.PI, gantryR * 2, 1.85);
  place(pitPoint(20, 0, 6.5), 5, 1.3, 0.7, 0x141921, pitYaw);
  const lamp = new THREE.SphereGeometry(0.22, 10, 6);
  for (let i = 0; i < 5; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0x311b22 });
    lights.push(mat);
    for (const y of [6.25, 6.8]) mesh('start_lens', lamp, mat).position.copy(pitPoint(19.62, i - 2, y));
  }

  // ---- grandstands
  const standMats = { concrete, roof, steel, accentPrimary: matte(NAVY), accentSecondary: matte(RED) };
  const crowd = new THREE.MeshBasicMaterial({ map: makeCrowdTexture() });
  const lowest = (x: number, z: number, yaw: number, w: number, d: number, pick: (a: number, b: number) => number) => {
    let v = heightAt(x, z);
    for (const i of [-0.5, 0, 0.5])
      for (const j of [-0.5, 0.5]) v = pick(v, heightAt(x + Math.cos(yaw) * w * i + Math.sin(yaw) * d * j, z - Math.sin(yaw) * w * i + Math.cos(yaw) * d * j));
    return v;
  };
  for (const [name, x, z, yaw, w, d, h, kind] of AUSTIN_STANDS) {
    const top = lowest(x, z, yaw, w, d, Math.max),
      low = lowest(x, z, yaw, w, d, Math.min);
    const stand = createGrandstand(w, d, h, crowd, standMats, Math.max(0.2, top - low + 0.4));
    stand.name = 'stand_' + name;
    stand.position.set(x, top, z);
    stand.rotation.y = yaw;
    // Every COTA stand is open to the sky except the tensile canopy over the upper main stand.
    for (const child of stand.children)
      if (child.position.y > h * 0.88 || (child.position.y > 0 && child.scale.x < 0.95)) child.visible = false;
    group.add(stand);
    if (kind !== 2) continue;
    const tents: Item[] = [];
    for (let i = 0; i < 12; i++) {
      const u = ((i + 0.5) / 12 - 0.5) * w;
      tents.push([x + Math.cos(yaw) * u + Math.sin(yaw) * 2, top + h + 3.2, z - Math.sin(yaw) * u + Math.cos(yaw) * 2, (w / 12) * 0.72, 5.6, d * 0.76, 0xffffff, yaw]);
      for (const s of [-1, 1]) items.push([x + Math.cos(yaw) * u - Math.sin(yaw) * 9 * s, top + h / 2 + 1, z - Math.sin(yaw) * u - Math.cos(yaw) * 9 * s, 0.4, h + 2, 0.4, 0xdedcd6, yaw]);
    }
    batch('main_stand_canopy', tents, new THREE.ConeGeometry(1, 1, 4, 1, true).rotateY(Math.PI / 4), matte(0xf7f5ef, THREE.DoubleSide));
  }

  // ---- buildings and trees
  const halls: Item[] = [],
    caps: Item[] = [];
  for (const [x, z, yaw, w, d, h, kind] of AUSTIN_BLOCKS) {
    const low = lowest(x, z, yaw, w, d, Math.min) - 0.4,
      top = lowest(x, z, yaw, w, d, Math.max) + h;
    halls.push([x, (low + top) / 2, z, w, top - low, d, kind === 2 ? 0xf3f1eb : [0xc9c3b6, 0xb8b2a7, 0xd6d1c6][halls.length % 3], yaw]);
    caps.push([x, top + 0.2, z, w + 0.5, 0.45, d + 0.5, kind ? 0xe4e2dc : [0x8f8a80, 0xa79d8c][caps.length % 2], yaw]);
  }
  batch('venue_buildings', halls);
  batch('venue_roofs', caps);
  const crowns: Item[] = [],
    trunks: Item[] = [];
  const pair = (i: number) => parseInt(AUSTIN_TREES.slice(i, i + 2), 36) * 3;
  for (let i = 0; i < AUSTIN_TREES.length; i += 4) {
    const x = x0 + pair(i),
      z = z0 + pair(i + 2),
      y = heightAt(x, z),
      h = 4.4 + 1.6 * Math.sin(x * 3.4 + z);
    trunks.push([x, y + h * 0.2, z, 0.4, h * 0.6, 0.4, 0x6b5640]);
    crowns.push([x, y + h * 0.62, z, h * 0.62, h * 0.46, h * 0.6, [0x4b5c31, 0x5c6a3a, 0x3f5230, 0x6a7143][crowns.length % 4], x]);
  }
  batch('tree_trunks', trunks);
  batch('live_oaks', crowns, new THREE.IcosahedronGeometry(1, 0));

  // ---- Observation Tower (76.5 m) with its veil of red tubes, and the Germania amphitheater at its foot
  const tower = new THREE.Vector3(-202.4, 0, 27.8);
  const stage = new THREE.Vector3(-234, 0, -18);
  tower.y = heightAt(tower.x, tower.z);
  stage.y = heightAt(stage.x, stage.z);
  const toStage = stage.clone().sub(tower).setY(0).normalize(),
    across = new THREE.Vector3(-toStage.z, 0, toStage.x);
  const towerYaw = Math.atan2(toStage.x, toStage.z);
  const T0 = (a: number, s: number, y: number) => tower.clone().addScaledVector(toStage, a).addScaledVector(across, s).setY(tower.y + y);
  place(T0(0, 0, 35), 4.2, 71, 4.2, 0xd8d6cf, towerYaw);
  for (const [y, r, h, c] of [[69.5, 13, 0.7, 0x9a9d9f], [71.2, 12, 2.6, 0x86a0ad], [73.2, 13.4, 0.6, 0xe2e0d9]]) place(T0(0, 0, y), r, h, r * 0.75, c, towerYaw);
  place(T0(0, 0, 75), 4, 3, 4, 0xc9c7c0, towerYaw);
  for (let i = 0; i < 88; i++) {
    // Double-helix stair around the lift shaft
    const a = (i % 44) * 0.62 + (i < 44 ? 0 : Math.PI),
      y = (i % 44) * 1.55 + 0.8;
    items.push([...T0(Math.cos(a) * 3.5, Math.sin(a) * 3.5, y).toArray(), 1.5, 0.22, 2.7, 0xb9bcbd, towerYaw + a]);
  }
  for (let i = 0; i <= 18; i++) {
    const s = i / 9 - 1;
    const tube = new THREE.CatmullRomCurve3([
      T0(-4.6, 4.2 * s, 76.5 - 5 * s * s),
      T0(-4.2, 4.6 * s, 52),
      T0(-1.5, 6.4 * s, 28),
      T0(9, 11 * s, 14.5),
      T0(26, 17 * s, 11.5 - 3 * s * s),
      T0(47, 19 * s, 9.5 - 6.5 * s * s),
    ]);
    const p = tube.getPoints(14);
    for (let j = 0; j < 14; j++) rods.push([p[j], p[j + 1], 0.24, 0xc22f27]);
  }
  const canopy = mesh('amphitheater_canopy', new THREE.SphereGeometry(1, 18, 6, 0, Math.PI * 2, 0, Math.PI / 2), matte(0xdfe3e4, THREE.DoubleSide));
  canopy.position.copy(T0(41, 0, 5.5));
  canopy.scale.set(17, 4.5, 11);
  canopy.rotation.y = towerYaw;
  place(T0(42, 0, 0.9), 30, 1.8, 17, 0x6f6b66, towerYaw);
  for (const s of [-1, 1]) place(T0(42, 14.5 * s, 3.4), 0.7, 6.8, 0.7, 0x54585d, towerYaw);
  const bowl = new THREE.Vector3(-233.4, 0, -30.8);
  bowl.y = heightAt(bowl.x, bowl.z);
  for (let r = 0; r < 14; r++) {
    const radius = 27 + r * 3 + (r > 6 ? 3 : 0);
    for (let i = 0; i < 13; i++) {
      if (i === 6 || (r > 6 && i === 3)) continue; // aisles and control booth
      const a = THREE.MathUtils.degToRad(-188 + i * 9.4),
        y = bowl.y + 0.5 + r * 0.55,
        x = bowl.x + Math.cos(a) * radius,
        z = bowl.z + Math.sin(a) * radius,
        g = heightAt(x, z) - 0.3;
      items.push([x, (g + y) / 2, z, radius * 0.15, y - g, 2.8, r % 2 ? 0x8a3a30 : 0x9c4a3c, -a + Math.PI / 2]);
    }
  }

  // ---- footbridges, sponsor gantries
  for (const [ax, az, bx, bz] of AUSTIN_BRIDGES) {
    let y = -Infinity;
    for (const f of frames) {
      const m = Math.hypot(f.pos.x - (ax + bx) / 2, f.pos.z - (az + bz) / 2);
      if (m < 35) y = Math.max(y, f.pos.y);
    }
    truss(new THREE.Vector3(ax, 0, az), new THREE.Vector3(bx, 0, bz), y + 6.2, 4, 2.7, 0x8d8f90, true);
  }
  for (const d of [463, 1264, 2107, 3071]) {
    const f = frame(d),
      r = hw(at(d)) + 6.5;
    const a = offset(f, -r),
      b = offset(f, r);
    truss(a, b, f.pos.y + 7, 1.3, 1.5, 0x3a3d42, false);
    board('gantry_banner', d === 1264 || d === 3071 ? venue : gpBanner, offset(f, 0, 7.75, -0.85), yawOf(f) + Math.PI, r * 1.5, 1.7);
  }

  // ---- COTALAND: Palindrome and Circuit Breaker coasters, light tower and white arch
  const rail = (pts: [number, number, number][], closed: boolean, n: number, color: number, post: number) => {
    const c = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, heightAt(x, z) + y, z)), closed);
    const p = c.getPoints(n);
    for (let i = 0; i < n; i++) {
      rods.push([p[i], p[i + 1], 0.42, color]);
      if (i % 4 === 0) {
        const g = heightAt(p[i].x, p[i].z);
        if (p[i].y - g > 1.2) rods.push([new THREE.Vector3(p[i].x, g, p[i].z), p[i], 0.25, post]);
      }
    }
  };
  rail([[-520, 3, -322], [-508, 29, -330], [-494, 30, -326], [-482, 6, -318], [-470, 17, -306], [-458, 24, -298], [-452, 14, -309], [-462, 5, -322], [-476, 13, -334], [-492, 4, -340], [-508, 3, -334]], true, 64, 0xd8402f, 0xe9e7e0);
  rail([[-935, 3, 118], [-934, 38, 112], [-924, 41, 114], [-914, 8, 120], [-895, 22, 134], [-874, 9, 148], [-852, 19, 158], [-845, 10, 146], [-868, 4, 130], [-898, 6, 116], [-920, 3, 108]], true, 64, 0x2c62b4, 0xe9e7e0);
  for (const [x, z, h, c] of [[-560, -262, 46, 0xe8e6df], [-640, -190, 34, 0xd8402f]]) {
    const y = heightAt(x, z);
    items.push([x, y + h / 2, z, 2, h, 2, c], [x, y + h, z, 7, 1.2, 7, 0x2b3f8c]);
  }
  rail([[-608, 0, -236], [-603, 13, -231], [-594, 18, -222], [-585, 13, -213], [-580, 0, -208]], false, 18, 0xf4f3ee, 0xf4f3ee);

  // ---- Lonestar Land cowboy hat, T1 clubhouse on the hill, flags
  {
    const x = 6,
      z = -48,
      y = heightAt(x, z);
    const hat = new THREE.Group();
    hat.name = 'cowboy_hat';
    const felt = matte(0xb58a57);
    const part = (g: THREE.BufferGeometry, py: number, sx: number, sy: number, sz: number, m: THREE.Material) => {
      const q = new THREE.Mesh(g, m);
      q.position.y = py;
      q.scale.set(sx, sy, sz);
      hat.add(q);
    };
    const drum = new THREE.CylinderGeometry(0.82, 1, 1, 24);
    part(new THREE.CylinderGeometry(1, 0.8, 1, 24), 1.4, 8, 0.7, 5.4, felt);
    part(drum, 4, 4.3, 4.6, 3.1, felt);
    part(drum, 2.2, 4.4, 0.9, 3.2, matte(NAVY));
    hat.position.set(x, y, z);
    hat.rotation.y = 0.7;
    group.add(hat);
  }
  const lodge = new THREE.Vector3(6, 0, 584),
    lodgeYaw = 1.05;
  lodge.y = heightAt(lodge.x, lodge.z);
  items.push(
    [lodge.x, lodge.y + 2.5, lodge.z, 66, 9, 20, 0xd6d0c4, lodgeYaw],
    [lodge.x, lodge.y + 9, lodge.z, 64, 4, 18, 0x35505e, lodgeYaw],
    [lodge.x, lodge.y + 11.5, lodge.z, 70, 0.7, 25, 0xf0eee8, lodgeYaw],
  );
  const flag = (x: number, z: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, name: string) => {
    const y = heightAt(x, z);
    rods.push([new THREE.Vector3(x, y - 0.5, z), new THREE.Vector3(x, y + h, z), 0.28, 0xe4e4e2]);
    const w = h * 0.36;
    const m = board(name, canvasTex(256, 160, draw, { repeat: false }), new THREE.Vector3(x + w / 2, y + h - w * 0.33, z), 0, w, w * 0.62);
    (m.material as THREE.MeshBasicMaterial).side = THREE.DoubleSide;
  };
  const drawStar = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number) => {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const q = i % 2 ? r * 0.4 : r,
        a = (i * Math.PI) / 5;
      ctx.lineTo(x + Math.sin(a) * q, y - Math.cos(a) * q);
    }
    ctx.fill();
  };
  flag(-57.8, 577.3, 42, (ctx) => {
    for (let i = 0; i < 13; i++) {
      ctx.fillStyle = i % 2 ? '#ffffff' : '#b22234';
      ctx.fillRect(0, (i * 160) / 13, 256, 13);
    }
    ctx.fillStyle = '#3c3b6e';
    ctx.fillRect(0, 0, 104, 86);
    for (let r = 0; r < 5; r++) for (let c = 0; c < 6; c++) drawStar(ctx, 10 + c * 17, 10 + r * 16.5, 5);
  }, 'flag_usa');
  flag(313.6, -117.8, 36, (ctx) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 256, 160);
    ctx.fillStyle = '#bf0a30';
    ctx.fillRect(86, 80, 170, 80);
    ctx.fillStyle = '#002868';
    ctx.fillRect(0, 0, 86, 160);
    drawStar(ctx, 43, 80, 30);
  }, 'flag_texas');

  // ---- braking boards on the outside of the big stops
  for (const [n, side] of [[0, 1], [10, 1], [11, 1], [14, 1], [18, 1], [19, 1]]) {
    for (const m of [150, 100, 50]) {
      const t = (AUSTIN_APEX_T[n] - (m + 30) / L + 1) % 1,
        f = sampleTrackFrame(curve, t);
      board('braking', makeBrakingBoardTexture(m), offset(f, side * (hw(t) + 3.4), 1.7), yawOf(f) + Math.PI, 1.4, 1);
    }
  }

  // ---- flush batches
  batch('venue_details', items);
  const rodMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6, 1, true), matte(0xffffff), rods.length);
  rodMesh.name = 'steelwork';
  const q = new THREE.Quaternion(),
    dir = new THREE.Vector3(),
    mid = new THREE.Vector3(),
    size = new THREE.Vector3(),
    mat4 = new THREE.Matrix4(),
    tint = new THREE.Color();
  rods.forEach(([a, b, r, color], i) => {
    const len = dir.subVectors(b, a).length();
    q.setFromUnitVectors(UP, dir.divideScalar(len || 1));
    rodMesh.setMatrixAt(i, mat4.compose(mid.addVectors(a, b).multiplyScalar(0.5), q, size.set(r, len, r)));
    rodMesh.setColorAt(i, tint.setHex(color));
  });
  group.add(rodMesh);

  const broadcastCams = [0, 1, 4, 7, 10, 11, 14, 16, 18, 19].map((j, i) => {
    const t = AUSTIN_APEX_T[j],
      f = sampleTrackFrame(curve, t);
    const outside = profile.getCurvatureAt(t) > 0 ? 1 : -1;
    const pos = offset(f, outside * (hw(t) + 13), 9, -9);
    pos.y = Math.max(pos.y, heightAt(pos.x, pos.z) + 6);
    return { t, pos, fov: i % 3 === 0 ? 50 : 43 };
  });
  const minimapPoints = frames.filter((_, i) => i % 8 === 0).map(({ pos }) => ({ x: pos.x, z: pos.z }));
  validateIndexedGeometries(group);
  return {
    ...profile,
    group,
    minimapPoints,
    broadcastCams,
    pitLaneInfo: pit,
    circuitLabel: 'UNITED STATES GP',
    setStartLights(n) {
      lights.forEach((m, i) => m.color.setHex(i < n ? 0xff1515 : 0x311b22));
    },
    setTrackWetness(w) {
      const wet = THREE.MathUtils.clamp(w, 0, 1);
      asphalt.roughness = pitAsphalt.roughness = 0.86 - 0.6 * wet;
      asphalt.metalness = 0.05 + 0.34 * wet;
      asphalt.color.setScalar(1 - 0.25 * wet);
      pitAsphalt.color.setHex(0x6b6a69).multiplyScalar(1 - 0.25 * wet);
    },
  };
}
