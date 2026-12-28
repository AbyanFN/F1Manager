import * as THREE from 'three';
import type { BahrainTrack, PitLaneInfo } from './bahrainTrack';
import {
  INTERLAGOS_APEX_T,
  INTERLAGOS_SAMPLES as SAMPLES,
  INTERLAGOS_TRACK_LENGTH_M as L,
  buildInterlagosTrackProfile,
} from '../sim/interlagosGeometry';
import {
  INTERLAGOS_BOXES,
  INTERLAGOS_COVER,
  INTERLAGOS_GRID as GRID,
  INTERLAGOS_HEIGHTS,
  INTERLAGOS_LOTS,
  INTERLAGOS_PIT,
  INTERLAGOS_PIT_ROUTE,
  INTERLAGOS_PIT_ROOM,
  INTERLAGOS_PONDS,
  INTERLAGOS_ROADS,
  INTERLAGOS_STANDS,
  INTERLAGOS_TREES,
} from './interlagosSite';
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

// Distances in metres relative to the grid start. The FIA control line precedes it by 60 m.
const SF_T = 0.06;
const FINISH_D = -60;
const GROUND_Y = -53;
const UP = new THREE.Vector3(0, 1, 0);
const { entry: ENTRY, exit: EXIT, step: ROUTE_STEP, fast: FAST } = INTERLAGOS_PIT;
const BOX = FAST - 5.05;
const GREEN = 0x13826a,
  NAVY = 0x173961,
  WHITE = 0xf1efe9;
/** Lap fraction of a distance from the start line. The pit road crosses the 0/1 seam, so compare metres, not t. */
const at = (d: number) => (((SF_T + d / L) % 1) + 1) % 1;
const meters = (t: number) => (((t - SF_T + 1.5) % 1) - 0.5) * L;
const lapD = (t: number) => ((t - SF_T + 1) % 1) * L;
const ease = THREE.MathUtils.smoothstep;
const yawOf = (f: TrackFrame) => Math.atan2(f.tan.x, f.tan.z);
const offset = (f: TrackFrame, r: number, y = 0, d = 0) =>
  f.pos.clone().addScaledVector(f.right, r).addScaledVector(f.tan, d).addScaledVector(UP, y);

// Left pit lane. Offsets are measured from the fast-lane spline when sampling its edges.
const pitLeft = (d: number) => 3 + 5.1 * (ease(d, -130, -88) - ease(d, 243, 261));
const pitRight = (_d: number) => 3.15;
const firstBox = 6, spacing = 20;
const routeAt = (d: number, axis: number) => {
  const u = THREE.MathUtils.clamp((d - ENTRY) / ROUTE_STEP, 0, INTERLAGOS_PIT_ROUTE.length / 3 - 1.001);
  const i = Math.floor(u),
    f = u - i,
    last = INTERLAGOS_PIT_ROUTE.length / 3 - 1;
  const p1 = INTERLAGOS_PIT_ROUTE[i * 3 + axis],
    p2 = INTERLAGOS_PIT_ROUTE[(i + 1) * 3 + axis];
  const p0 = i > 0 ? INTERLAGOS_PIT_ROUTE[(i - 1) * 3 + axis] : 2 * p1 - p2;
  const p3 = i + 2 <= last ? INTERLAGOS_PIT_ROUTE[(i + 2) * 3 + axis] : 2 * p2 - p1;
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
    wallStartT: at(-290),
    wallEndT: at(264),
    fastLaneOffset: FAST,
    boxLaneOffset: BOX,
    garageBayOffset: INTERLAGOS_BOXES.front - 3.45,
    garageBaySpanM: GARAGE_BAY_SPAN_M,
    approachSpeedKmh: 155,
    speedLimitKmh: 80,
    // FIA 80 km/h over 397 m (TRACK_PIT_STANDARDS.md). The position of the two lines is an estimate.
    speedLimitStartT: at(-139),
    speedLimitEndT: at(258),
    // Two bends of 18-26 m radius beside the Senna S (d 280-300 and 408-436), then a long free run.
    exitBendT: at(262),
    exitBendEndT: at(440),
    exitBendSpeedKmh: 85,
    scParkT: at(229),
    scParkLane: BOX,
    redQueueAnchorT: at(224),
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
    const c = INTERLAGOS_HEIGHTS.charCodeAt(i);
    return c < 58 ? c - 48 : c - 87;
  };
  for (let i = 0; i < h.length; i++) h[i] = (digit(2 * i) * 36 + digit(2 * i + 1)) * 0.05 - 50;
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

export function createInterlagosTrack(): BahrainTrack {
  const profile = buildInterlagosTrackProfile();
  const { curve, length, getHalfWidthAt: hw } = profile;
  const group = new THREE.Group();
  group.name = 'Autódromo José Carlos Pace';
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
  const COVER = ['#647f48', '#70894f', '#79844a', '#88857e'];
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
            const c = INTERLAGOS_COVER[j * cols + i];
            let n = 1;
            while (i + n < cols && INTERLAGOS_COVER[j * cols + i + n] === c) n++;
            px.fillStyle = COVER[+c];
            px.fillRect(i, j, n, 1);
            i += n;
          }
        const kx = 2048 / spanX,
          kz = 1456 / spanZ;
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(small, -kx * 7, -kz * 7, 2048 + kx * 14, 1456 + kz * 14);
        // Deterministic speckle so the smoothed cover does not look airbrushed.
        for (let i = 0; i < 2600; i++) {
          ctx.fillStyle = i % 2 ? 'rgba(52,58,30,.07)' : 'rgba(222,205,164,.06)';
          ctx.fillRect((i * 733 + ((i * i) % 97) * 11) % 2048, (i * 389 + ((i * i) % 53) * 17) % 1456, 2 + (i % 3), 2 + (i % 2));
        }
        ctx.setTransform(kx, 0, 0, kz, -x0 * kx, -z0 * kz);
        const path = (p: readonly number[], from: number) => {
          ctx.beginPath();
          ctx.moveTo(p[from], p[from + 1]);
          for (let i = from + 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
        };
        for (const lot of INTERLAGOS_LOTS) {
          path(lot, 0);
          ctx.fillStyle = '#9b958b';
          ctx.fill();
        }
        ctx.lineCap = ctx.lineJoin = 'round';
        for (const road of INTERLAGOS_ROADS) {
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
  mesh('interlagos_terrain', land, ground);
  const far = mesh('far_plain', new THREE.PlaneGeometry(15000, 15000), matte(0x777f68));
  far.rotation.x = -Math.PI / 2;
  far.position.y = GROUND_Y;
  const water = new THREE.MeshPhongMaterial({ color: 0x28636a, specular: 0x5d7a78, shininess: 40 });
  for (const [y, ...p] of INTERLAGOS_PONDS) {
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
    mesh(name, buildRibbonGeometry(curve, { samples: SAMPLES, lengthM: length, uvLenM, frames, bankAngle: profile.getBankAngleAt, ...opts }), mat);
  const widthAt = (t: number) => widths[Math.round(t * SAMPLES) % SAMPLES];
  ribbon('interlagos_asphalt', asphalt, 14, { latLeft: (t) => -widthAt(t), latRight: widthAt });
  const kerbMat = new THREE.MeshLambertMaterial({ map: makeKerbTexture('#f7ce38', '#198752') });
  const borderMat = flat(GREEN), vergeMat = flat(0x7d914e);
  const apron = 2.2;
  const rail: Item[] = [];
  for (const side of [-1, 1]) {
    const inside = (t: number) => profile.getCurvatureAt(t) * side < 0;
    const lat = (r: number) => (t: number) => side * (widthAt(t) + r);
    const strip = (a: number, b: number, ya: number, yb = ya) => ({
      latLeft: lat(side < 0 ? b : a), latRight: lat(side < 0 ? a : b),
      yLeft: () => side < 0 ? yb : ya, yRight: () => side < 0 ? ya : yb,
    });
    const split = (t: number) => side < 0 && (meters(t) > -443 && meters(t) < -339 || meters(t) > 748 && meters(t) < EXIT);
    const pitSide = (t: number) => side < 0 && meters(t) > -450 && meters(t) < EXIT;
    ribbon('track_edge', paint, 5, { ...strip(-.18, 0, .019) });
    ribbon('paint_border', borderMat, 6, { ...strip(0, apron, .003), skip: split });
    ribbon('verge', vergeMat, 6, { ...strip(apron, apron + 2.6, 0, -.46), skip: pitSide });
    ribbon('kerbs', kerbMat, 3.1, {
      ...strip(0, profile.kerbWidth, .03, .07),
      skip: t => split(t) || !inside(t) || Math.abs(profile.getCurvatureAt(t)) < .067,
    });
    // Broader turquoise escape areas on the outside of Senna S, Lago, Ferradura and Mergulho.
    const fans = side > 0 ? [[260,400,16],[520,750,9],[1290,1610,19],[2860,3090,20],[3160,3300,12]] : [[1870,2180,16],[2220,2370,10],[2630,2800,9]];
    const outer = (t: number) => {
      const d = lapD(t);
      for (const [a, b, w] of fans) if (d >= a && d <= b)
        return apron + w * Math.sin(Math.PI * (d - a) / (b - a)) ** 2;
      return apron;
    };
    const fan = (t: number) => side * (widthAt(t) + outer(t));
    ribbon('painted_runoff', flat(0x259c91), 6, {
      latLeft: side > 0 ? lat(apron) : fan, latRight: side > 0 ? fan : lat(apron),
      yLeft: () => .013, yRight: () => .013, skip: t => outer(t) <= apron + .01,
    });
    // Follow the outside of the runoff. Leave the entire pit corridor open on the left.
    const edgePoint = (i: number) => {
      const t = i / SAMPLES, f = frames[i];
      const off = side * (widths[i] + outer(t) + 2.9);
      const p = offset(f, off, off * Math.sin(profile.getBankAngleAt(t)));
      return p;
    };
    for (let i = 0; i < SAMPLES; i += 2) {
      if (pitSide(i / SAMPLES)) continue;
      const a = edgePoint(i), b = edgePoint((i + 2) % SAMPLES);
      const p = a.clone().lerp(b, .5);
      const baseY = Math.min(heightAt(p.x,p.z) - .2, p.y - .3);
      const h = p.y + 1.03 - baseY, yaw = Math.atan2(b.x-a.x, b.z-a.z);
      const len = Math.hypot(b.x-a.x, b.z-a.z) + .14;
      rail.push([p.x, baseY + h / 2, p.z, .66, h, len, i % 8 < 4 ? GREEN : WHITE, yaw]);
      rail.push([p.x, p.y + 1.06, p.z, .71, .1, len, 0x52655e, yaw]);
    }
  }
  batch('guard_rail', rail);

  // ---- pit road, wall and apron
  const PIT_STEP = 2,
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
  const pitRoom = INTERLAGOS_PIT_ROOM;
  const roadRight = (d: number) => {
    const u = THREE.MathUtils.clamp((d - ENTRY) / PIT_STEP, 0, pitN - 1.001),
      i = Math.floor(u);
    return Math.max(-pitLeft(d), Math.min(pitRight(d) + 0.1, THREE.MathUtils.lerp(pitRoom[i], pitRoom[i + 1], u - i) + 0.6));
  };
  // Same tarmac as the race track where the lanes split and merge, lighter pit asphalt between the walls.
  for (const [mat, a, b] of [[asphalt, ENTRY, -345], [pitAsphalt, -345, 746], [asphalt, 746, EXIT]] as const)
    pitRibbon('pit_road', mat, 14, a, b, (d) => -Math.min(4.7, pitLeft(d)), roadRight, mat === asphalt ? -0.03 : -0.016, mat === asphalt ? -0.13 : -0.016);
  pitRibbon('pit_apron', concrete, 12, -129, 260, (d) => -pitLeft(d) - 0.2, () => -4.6, -0.012);
  pitRibbon('pit_entry_border', borderMat, 5, -359, -131, (d) => -pitLeft(d) - 1.4, (d) => Math.min(-pitLeft(d), roadRight(d) - 0.6), -0.004);
  pitRibbon('pit_exit_border', borderMat, 5, 260, 750, (d) => -pitLeft(d) - 2.2, (d) => -pitLeft(d), -0.004);
  const wallMat = new THREE.MeshLambertMaterial({
    side: THREE.DoubleSide,
    map: canvasTex(128, 512, (ctx) => {
      ctx.fillStyle = '#e8e6df';
      ctx.fillRect(0, 0, 128, 512);
      ctx.fillStyle = '#143c61';
      ctx.fillRect(0, 0, 128, 180);
      ctx.fillStyle = '#008957';
      ctx.fillRect(0, 180, 128, 60);
    }),
  });
  // Double wall with the team gantry gap between race track and pit lane, d -290 .. 264.
  pitRibbon('pit_wall', wallMat, 24, -290, 264, pitRight, pitRight, 1.1, -0.02);
  pitRibbon('pit_wall_outer', wallMat, 24, -290, 264, (d) => pitRight(d) + 1.35, (d) => pitRight(d) + 1.35, -0.02, 1.1);
  pitRibbon('pit_wall_top', concrete, 8, -290, 264, pitRight, (d) => pitRight(d) + 1.35, 1.08);
  for (let i = 0; i < 11; i++) {
    // Team pit-wall stands: low enough to keep the garage view open from the race track.
    const d = firstBox + i * spacing;
    place(pitPoint(d, FAST + 3.9, 1.55), 1.05, 0.9, 6.2, 0x23262c, pitYaw);
    place(pitPoint(d, FAST + 3.9, 2.62), 1.3, 0.12, 6.6, 0xe9e7e0, pitYaw);
  }

  // ---- pit building: garages below, Paddock Club above, canopy to the apron
  const { center, length: span, depth, front } = INTERLAGOS_BOXES;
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
    const d = firstBox + i * spacing;
    pit.teamBoxes[code] = at(d);
    return center - d;
  });
  const bays = buildTeamGarageBays({
    teams: order.map((code) => DEFAULT_GARAGE_TEAMS.find((tm) => tm.code === code)!),
    bayZ,
    bayWidth: 16.5,
    bayDepth: 8,
    wallHeight: 6.1,
    rowMinZ: -span / 2,
    rowMaxZ: span / 2,
    boxLaneDistance: BOX - front,
    namePrefix: 'interlagos_pit',
  });
  bays.position.x = depth / 2;
  building.add(bays);
  const venue = makeBannerTexture('AUTÓDROMO DE INTERLAGOS', '#143c61', '#ffffff', '#008957');
  const gpBanner = makeBannerTexture('SÃO PAULO GRAND PRIX', '#008957', '#ffffff', '#143c61');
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
  const gantryR = 10.9;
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
  const standMats = { concrete, roof, steel, accentPrimary: matte(NAVY), accentSecondary: matte(GREEN) };
  const crowd = new THREE.MeshBasicMaterial({ map: makeCrowdTexture() });
  const lowest = (x: number, z: number, yaw: number, w: number, d: number, pick: (a: number, b: number) => number) => {
    let v = heightAt(x, z);
    for (const i of [-0.5, 0, 0.5])
      for (const j of [-0.5, 0.5]) v = pick(v, heightAt(x + Math.cos(yaw) * w * i + Math.sin(yaw) * d * j, z - Math.sin(yaw) * w * i + Math.cos(yaw) * d * j));
    return v;
  };
  for (const [name, x, z, yaw, w, d, h, kind] of INTERLAGOS_STANDS) {
    const top = lowest(x, z, yaw, w, d, Math.max),
      low = lowest(x, z, yaw, w, d, Math.min);
    const stand = createGrandstand(w, d, h, crowd, standMats, Math.max(0.2, top - low + 0.4));
    stand.name = 'stand_' + name;
    stand.position.set(x, top, z);
    stand.rotation.y = yaw;
    // A and G are open stands. Shared grandstands face local +Z.
    if (!kind) for (const child of stand.children)
      if (child.position.y > h * .88 || (child.position.y > 0 && child.scale.x < .95)) child.visible = false;
    group.add(stand);
    if (name === 'M') {
      const sign = board('city_of_sao_paulo', makeBannerTexture('CIDADE DE SÃO PAULO', '#f1f3ef', '#13263b', '#0a985e'),
        new THREE.Vector3(x, top + h * .94 + .57, z), yaw, w * .77, d * .43);
      sign.rotation.order = 'YXZ';
      sign.rotation.x = -Math.PI / 2 + .06;
    }
  }

  // Distinctive row of white tensile roof peaks over the pit pavilion.
  const peaks: Item[] = [];
  for (let i = 0; i < 28; i++) {
    const p = pitPoint(center + (i - 13.5) * 10, front - 4.7, 13);
    peaks.push([p.x, p.y, p.z, 13, 3.5, 7, 0xf6f5ef, pitYaw]);
  }
  batch('paddock_canopies', peaks, new THREE.ConeGeometry(1,1,4,1,true).rotateY(Math.PI/4), matte(0xffffff, THREE.DoubleSide));
  // Narrow pedestrian bridge just before the downhill left. Neither pier is on a live lane.
  truss(pitPoint(262, 15, 0), pitPoint(262, -30, 0), 7.8, 3, 2.8, 0xa5b0b4, true);
  board('bridge_banner', venue, pitPoint(260.25, -7.5, 9.1), pitYaw+Math.PI, 44, 2.55);

  // The arched hospitality centre inside Ferradura, and the infield behind the garages.
  const hall = new THREE.Vector3(-124, 0, 139);
  const hallYaw = .72;
  const floor = lowest(hall.x,hall.z,hallYaw,144,42,Math.max);
  const hallPoint = (x: number, y: number, z: number) => new THREE.Vector3(x, y + floor, z).applyAxisAngle(UP,hallYaw).add(hall);
  place(hallPoint(0,-6,0), 144, 33, 42, 0x3e5866, hallYaw);
  for (let i = 0; i <= 15; i++) {
    const x = -70 + i * 140/15;
    for (const side of [-1,1]) place(hallPoint(x,4,side*21), .85, 14, .85, WHITE, hallYaw);
    for (let k = -5; k < 5; k++) {
      const arch = (n: number) => hallPoint(x, 11.28 + 5 * Math.cos(n*Math.PI/10), n*4.55);
      rods.push([arch(k),arch(k+1),.28,WHITE]);
    }
  }
  const canopy = mesh('hospitality_centre',new THREE.CylinderGeometry(1,1,142,24,1,true,0,Math.PI),matte(0xecefeb,THREE.DoubleSide));
  canopy.rotation.order='YXZ';
  canopy.rotation.set(0,hallYaw,Math.PI/2);
  canopy.scale.set(5,1,22.6);
  canopy.position.copy(hallPoint(0,10.9,0));
  // Neighbourhood outside the track, including the high-rise skyline to the north.
  for (let i=0;i<320;i++) {
    const side = i%4;
    const u = (i * 317.3 % 1610) - 805;
    const v = 640 + ((i*i*113+17*i)%305);
    const x = side < 2 ? (side ? v : -v+130) : u;
    const z = side < 2 ? u : (side===2 ? v+80 : -v);
    const h = 6 + ((i*i*23+i*51)%45) + (i%7===0?28:0);
    const tint = [0xc5b2a5,0xaca296,0xcfcac2,0xc5c7c8,0xa6aeb1][i%5];
    const y = heightAt(x,z)+h;
    items.push([x,(GROUND_Y+y)/2,z,21,y-GROUND_Y,19,tint,.24]);
    items.push([x,y+.7,z,22,1.5,20,0x777d80,.24]);
    for(let j=4;j<h;j+=7) items.push([x,y-j,z,21.15,1.9,19.15,0x62757e,.24]);
  }

  const crowns: Item[] = [],
    trunks: Item[] = [];
  const pair = (i: number) => parseInt(INTERLAGOS_TREES.slice(i, i + 2), 36) * 3;
  for (let i = 0; i < INTERLAGOS_TREES.length; i += 4) {
    const x = x0 + pair(i),
      z = z0 + pair(i + 2),
      y = heightAt(x, z),
      h = 6.4 + 2.2 * Math.sin(x * 3.4 + z);
    trunks.push([x, y + h * 0.2, z, 0.4, h * 0.6, 0.4, 0x6b5640]);
    crowns.push([x, y + h * 0.62, z, h * 0.62, h * 0.46, h * 0.6, [0x4b5c31, 0x5c6a3a, 0x3f5230, 0x6a7143][crowns.length % 4], x]);
  }
  batch('tree_trunks', trunks);
  batch('tree_crowns', crowns, new THREE.IcosahedronGeometry(1, 0));

  const flag = (x: number, z: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, name: string) => {
    const y = heightAt(x, z);
    rods.push([new THREE.Vector3(x, y - 0.5, z), new THREE.Vector3(x, y + h, z), 0.28, 0xe4e4e2]);
    const w = h * 0.36;
    const m = board(name, canvasTex(256, 160, draw, { repeat: false }), new THREE.Vector3(x + w / 2, y + h - w * 0.33, z), 0, w, w * 0.62);
    (m.material as THREE.MeshBasicMaterial).side = THREE.DoubleSide;
  };
  const brazil = (ctx: CanvasRenderingContext2D) => {
    ctx.fillStyle = '#009c50'; ctx.fillRect(0,0,256,160);
    ctx.fillStyle = '#ffdf00'; ctx.beginPath(); ctx.moveTo(16,80); ctx.lineTo(128,13);
    ctx.lineTo(240,80); ctx.lineTo(128,147); ctx.fill();
    ctx.fillStyle = '#002776'; ctx.beginPath(); ctx.arc(128,80,40,0,Math.PI*2); ctx.fill();
    ctx.clip();ctx.strokeStyle='#fff';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(85,65);
    ctx.quadraticCurveTo(130,65,172,99);ctx.stroke();
    ctx.fillStyle='#fff';
    for (let i=0;i<19;i++) ctx.fillRect(98+i*13%57,85+i*11%29,2,2);
  };
  flag(-195, 76, 38, brazil, 'bandeira_brasil');
  flag(113,-349,30,brazil,'bandeira_lago');
  // Braking boards outside the heavy braking zones.
  for (const [n, side] of [[0,1],[3,1],[5,-1],[7,-1],[9,-1],[11,1]]) {
    for (const m of [150,100,50]) {
      const t = (INTERLAGOS_APEX_T[n] - (m + 30) / L + 1) % 1;
      const f = sampleTrackFrame(curve,t);
      board('braking',makeBrakingBoardTexture(m),offset(f,side*(hw(t)+3.4),1.7),yawOf(f)+Math.PI,1.4,1);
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

  // Distribute towers through the infield and long straights as well as the apexes.
  const broadcastCams = [
    [109, -9.4, 5.45], [342, 24, 19], [680, 22, 22], [1070, 19, 23], [1430, 26, 26],
    [1920, -22, 29], [2320, -18, 38], [2750, -22, 25], [3220, 20, 27], [3775, 15, 26],
  ].map(([d, lateral, height],i) => {
    const f = frame(d), p = offset(f, lateral, height);
    // The pit-wall camera looks below the light gantry and above the pit stands.
    if (i !== 0) p.y = Math.max(p.y, heightAt(p.x,p.z) + 15);
    return {t: at(d), pos: p, fov: i%3===0 ? 48 : 43};
  });
  const minimapPoints = frames.filter((_, i) => i % 6 === 0).map(({ pos }) => ({ x: pos.x, z: pos.z }));
  validateIndexedGeometries(group);
  return {
    ...profile,
    group,
    minimapPoints,
    broadcastCams,
    pitLaneInfo: pit,
    circuitLabel: 'SÃO PAULO GP',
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
