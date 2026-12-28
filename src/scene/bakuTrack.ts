import * as THREE from 'three';
import type { BahrainTrack, PitLaneInfo } from './bahrainTrack';
import {
  BAKU_APEX_T,
  BAKU_BOXES,
  BAKU_SAMPLES as SAMPLES,
  BAKU_TRACK_LENGTH_M,
  buildBakuTrackProfile,
} from '../sim/bakuGeometry';
import { BAKU_BLOCKS, BAKU_COAST, BAKU_STANDS, BAKU_TREES, BAKU_HILL, BAKU_ROADS, BAKU_PARKS } from './bakuSite';
import {
  buildRibbonGeometry,
  buildTeamGarageBays,
  canvasTex,
  createGrandstand,
  DEFAULT_GARAGE_TEAMS,
  DEFAULT_TEAM_COLORS,
  GARAGE_BAY_SPAN_M,
  makeAsphaltTexture,
  makeBannerTexture,
  makeBrakingBoardTexture,
  makeCheckeredLineTexture,
  indexedVertexNormals,
  makeCrowdTexture,
  makeKerbTexture,
  sampleTrackFrame,
  validateIndexedGeometries,
  type RibbonOptions,
  type TrackFrame,
} from './trackShared';

const SF_T = 0.06;
const GROUND_Y = -0.55; // y=0 represents the seafront (~24 m below MSL)
// Adjacent barriers separate the two directions on Neftçilər. Keep both
// aprons within the measured corridor, including the fence posts.
const APRON = 0.72;
const UP = new THREE.Vector3(0, 1, 0);
const ENTRY = -319,
  EXIT = 445;
const FAST = -14.1,
  BOX = -19.95;
const at = (m: number) => (1 + SF_T + m / BAKU_TRACK_LENGTH_M) % 1;
const meters = (t: number) => (((t - SF_T + 1.5) % 1) - 0.5) * BAKU_TRACK_LENGTH_M;
const ease = THREE.MathUtils.smoothstep;
const apronWidth = (t: number) => 3.1 + 8.1 * (ease(meters(t), -30, 10) - ease(meters(t), 294, 305));
const inner = (t: number) => 5.4 - 1.65 * ease(meters(t), 285, 310);
const streetYaw = (f: TrackFrame) => Math.atan2(f.tan.x, f.tan.z);
const offset = (f: TrackFrame, r: number, y = 0, d = 0) =>
  f.pos.clone().addScaledVector(f.right, r).addScaledVector(f.tan, d).addScaledVector(UP, y);

// The custom road rejoins after T1. Keep a true metre along the garage row for
// every metre of race progress, even though the shortcut around T1 is shorter.
function buildPit(curve: THREE.CatmullRomCurve3): PitLaneInfo {
  const sf = sampleTrackFrame(curve, SF_T);
  const exit = sampleTrackFrame(curve, at(EXIT));
  const departure = new THREE.CatmullRomCurve3(
    [
      offset(sf, FAST, 0, 294),
      offset(sf, FAST, 0, 303),
      offset(sf, -15.8, 0, 311),
      offset(sf, -21, 0, 317),
      offset(sf, -29, 0, 319),
      offset(sf, -42, 0, 319),
      offset(exit, -11.5, 0, -46),
      offset(exit, -7.8, 0, -24),
      offset(exit, -1.0, 0, -6),
      exit.pos,
    ],
    false,
    'centripetal',
  );
  departure.arcLengthDivisions = 256;
  const origin = curve.getPointAt(at(ENTRY));
  const startLane = origin.clone().sub(sf.pos).dot(sf.right);
  const route = (d: number, p: THREE.Vector3) => {
    if (d >= 294) return departure.getPointAt((d - 294) / (EXIT - 294), p);
    // The chicane at the pit entrance follows OSM 1513267145.
    const lateral =
      THREE.MathUtils.lerp(startLane, FAST, ease(d, ENTRY, -175)) - 6.5 * (ease(d, -103, -54) - ease(d, -54, -9));
    return p.copy(sf.pos).addScaledVector(sf.tan, d).addScaledVector(sf.right, lateral);
  };
  const a = new THREE.Vector3();
  const samplePitFrame = (t: number, point: THREE.Vector3, tangent: THREE.Vector3) => {
    const d = meters(t);
    // Pit entry can arm before the split. Never freeze a car at the first point.
    if (d <= ENTRY || d >= EXIT) {
      curve.getPointAt(t, point);
      curve.getTangentAt(t, tangent);
      return;
    }
    route(d, point);
    route(Math.min(EXIT, d + 0.25), tangent)
      .sub(route(d - 0.25, a))
      .normalize();
  };
  return {
    entryT: at(ENTRY),
    exitT: at(EXIT),
    wallStartT: at(-165),
    wallEndT: at(391),
    fastLaneOffset: FAST,
    boxLaneOffset: BOX,
    garageBayOffset: BAKU_BOXES.front - 3.45,
    garageBaySpanM: GARAGE_BAY_SPAN_M,
    approachSpeedKmh: 90,
    speedLimitKmh: 80,
    speedLimitStartT: at(-26),
    speedLimitEndT: at(300),
    scParkT: at(284.5),
    scParkLane: BOX,
    redQueueAnchorT: at(279),
    pitEdgeLeftAt: (t) => FAST - apronWidth(t),
    pitEdgeRightAt: (t) => FAST + inner(t),
    teamBoxes: {},
    teamColors: { ...DEFAULT_TEAM_COLORS },
    samplePitFrame,
  };
}

type Item = [x: number, y: number, z: number, w: number, h: number, d: number, color: number, yaw?: number];

export function createBakuTrack(): BahrainTrack {
  const profile = buildBakuTrackProfile();
  const { curve, length, getHalfWidthAt: hw } = profile;
  const group = new THREE.Group();
  group.name = 'Baku City Circuit';
  const pit = buildPit(curve);
  // Reuse the same points and symmetric differences on every road layer.
  const points = curve.points;
  const frames = points.map((pos, i) => {
    const tan = new THREE.Vector3()
      .subVectors(points[(i + 1) % SAMPLES], points[(i + SAMPLES - 1) % SAMPLES])
      .normalize();
    return { pos, tan, right: new THREE.Vector3(-tan.z, 0, tan.x).normalize() };
  });
  const frame = (d: number) => sampleTrackFrame(curve, at(d));
  const sf = frame(0);
  const items: Item[] = [];
  const unit = new THREE.BoxGeometry();
  const basic = (color: number) => new THREE.MeshBasicMaterial({ color });
  const matte = (color: number) => new THREE.MeshLambertMaterial({ color });
  const mesh = (name: string, geometry: THREE.BufferGeometry, material: THREE.Material) => {
    const m = new THREE.Mesh(geometry, material);
    m.name = name;
    group.add(m);
    return m;
  };
  const place = (p: THREE.Vector3, w: number, h: number, d: number, color: number, yaw = 0) =>
    items.push([p.x, p.y, p.z, w, h, d, color, yaw]);
  const batch = (
    name: string,
    data: Item[],
    geo = unit as THREE.BufferGeometry,
    material: THREE.Material = matte(0xffffff),
  ) => {
    const m = new THREE.InstancedMesh(geo, material, data.length);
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
      if (!colors.has(tint)) colors.set(tint, new THREE.Color(tint));
      m.setColorAt(i, colors.get(tint)!);
    }
    m.name = name;
    group.add(m);
  };
  const board = (name: string, map: THREE.Texture, p: THREE.Vector3, yaw: number, w: number, h: number) => {
    const m = mesh(name, new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map }));
    m.rotation.y = yaw;
    m.position.copy(p);
    return m;
  };
  const concrete = matte(0xc7c6bd),
    steel = matte(0x535a63),
    roof = matte(0xf4f2e8);
  const asphalt = new THREE.MeshStandardMaterial({ map: makeAsphaltTexture('#373b41'), roughness: 0.84 });
  const pitSurface = new THREE.MeshStandardMaterial({ color: 0x888c91, roughness: 0.84 });
  const paint = basic(0xffffff),
    edge = matte(0x888787);
  const kerb = new THREE.MeshLambertMaterial({ map: makeKerbTexture() });
  const wall = new THREE.MeshLambertMaterial({
    side: THREE.DoubleSide,
    map: canvasTex(128, 512, (ctx) => {
      ctx.fillStyle = '#dce1dd';
      ctx.fillRect(0, 0, 128, 512);
      ctx.fillStyle = '#11466c';
      ctx.fillRect(0, 0, 128, 245);
      ctx.fillStyle = '#0aa7cb';
      ctx.fillRect(0, 0, 12, 512);
      ctx.fillStyle = '#d02740';
      ctx.fillRect(12, 0, 9, 512);
      ctx.fillStyle = '#16946d';
      ctx.fillRect(21, 0, 9, 512);
      ctx.fillStyle = '#41484d';
      for (let i = 0; i < 512; i += 64) ctx.fillRect(0, i, 128, 2);
    }),
  });
  const stone = new THREE.MeshLambertMaterial({ color: 0xbaaa8d, side: THREE.DoubleSide });
  const ribbon = (
    name: string,
    mat: THREE.Material,
    uvLenM: number,
    opts: Omit<RibbonOptions, 'samples' | 'lengthM' | 'uvLenM'>,
  ) =>
    mesh(
      name,
      buildRibbonGeometry(curve, {
        samples: SAMPLES,
        lengthM: length,
        uvLenM,
        frames,
        flatUpNormals: true,
        ...opts,
      }),
      mat,
    );

  ribbon('baku_asphalt', asphalt, 14, { latLeft: (t) => -hw(t), latRight: hw });
  const widths = frames.map((_, i) => hw(i / SAMPLES));
  const pitOpen = (t: number) => t > at(ENTRY) && t < at(EXIT);
  const poles: Item[] = [];
  const fence = new THREE.MeshBasicMaterial({
    side: THREE.DoubleSide,
    alphaTest: 0.4,
    map: canvasTex(64, 128, (ctx) => {
      ctx.fillStyle = '#495161';
      for (let x = 0; x < 64; x += 8) ctx.fillRect(x, 0, 1, 128);
      for (let y = 0; y < 128; y += 8) ctx.fillRect(0, y, 64, 1);
    }),
  });
  for (const side of [-1, 1]) {
    const skip = side < 0 ? pitOpen : undefined;
    const lat = (r: number) => (t: number) => (widths[Math.round(t * SAMPLES)] + r) * side;
    const outer = lat(APRON);
    // Analytic inward normals for vertical faces, shared by all three strips.
    const normals = new Float32Array((SAMPLES + 1) * 6);
    for (let i = 0; i <= SAMPLES; i++) {
      const { right } = frames[i % SAMPLES];
      normals[6 * i] = normals[6 * i + 3] = -side * right.x;
      normals[6 * i + 2] = normals[6 * i + 5] = -side * right.z;
    }
    const inward = new THREE.BufferAttribute(normals, 3);
    const strip = (a: number, b: number) => ({
      latLeft: lat(side < 0 ? b : a),
      latRight: lat(side < 0 ? a : b),
      skipUpCheck: true,
    });
    ribbon('edge', paint, 5, { ...strip(-0.2, 0), yLeft: () => 0.025, yRight: () => 0.025 });
    ribbon('apron', edge, 4, strip(0, APRON));
    ribbon('kerbs', kerb, 3.2, {
      ...strip(0, profile.kerbWidth),
      yLeft: () => (side < 0 ? 0.057 : 0.035),
      yRight: () => (side < 0 ? 0.035 : 0.057),
      skip: (t) => !!skip?.(t) || side * profile.getCurvatureAt(t) > -0.09,
    });
    // Wind each vertical face toward the track, including the right-hand side.
    const vertical = (
      name: string,
      material: THREE.Material,
      repeat: number,
      bottom: (t: number) => number,
      top: () => number,
      openPit = true,
    ) => {
      ribbon(name, material, repeat, {
        latLeft: outer,
        latRight: outer,
        yLeft: side < 0 ? top : bottom,
        yRight: side < 0 ? bottom : top,
        skip: openPit ? skip : undefined,
        skipUpCheck: true,
      }).geometry.setAttribute('normal', inward);
    };
    vertical(
      'retaining_wall',
      stone,
      10,
      (t) => GROUND_Y - frames[Math.round(t * SAMPLES) % SAMPLES].pos.y,
      () => 0.01,
      false,
    );
    vertical(
      'street_wall',
      wall,
      32,
      () => 0,
      () => 1.06,
    );
    vertical(
      'catch_fence',
      fence,
      4,
      () => 1.04,
      () => 3.1,
    );
    for (let i = 0; i < SAMPLES; i += 2) {
      const t = i / SAMPLES;
      if (skip?.(t)) continue;
      const p = offset(frames[i], outer(t), 1.56);
      poles.push([p.x, p.y, p.z, 0.08, 3.18, 0.08, 0x535863]);
    }
  }
  batch('safety_fence_posts', poles);

  // Surveyed pit lane, including the inward kink and independent T1 exit.
  const pitFrames: TrackFrame[] = [];
  const n = 3600;
  for (let i = Math.floor(pit.entryT * n) - 2; i <= Math.ceil(pit.exitT * n) + 2; i++) {
    const pos = new THREE.Vector3(),
      tan = new THREE.Vector3();
    pit.samplePitFrame!(i / n, pos, tan);
    pitFrames[i] = { pos, tan, right: new THREE.Vector3().crossVectors(tan, UP).normalize() };
  }
  const pitRange = { samples: n, lengthM: length, frames: pitFrames, tMin: pit.entryT, tMax: pit.exitT };
  mesh(
    'pit_road',
    buildRibbonGeometry(curve, {
      ...pitRange,
      uvLenM: 12,
      latLeft: (t) => -apronWidth(t),
      latRight: (t) => 4.2 + 3.2 * (ease(meters(t), -235, -167) - ease(meters(t), 287, 315)),
      yLeft: () => -0.014,
      yRight: () => -0.014,
      flatUpNormals: true,
    }),
    pitSurface,
  );
  mesh(
    'pit_wall',
    buildRibbonGeometry(curve, {
      ...pitRange,
      uvLenM: 8,
      latLeft: inner,
      latRight: inner,
      yLeft: () => 1.02,
      yRight: () => 0.02,
      skip: (t) => t < pit.wallStartT || t > pit.wallEndT,
      skipUpCheck: true,
    }),
    wall,
  );
  mesh(
    'pit_outer_wall',
    buildRibbonGeometry(curve, {
      ...pitRange,
      uvLenM: 12,
      latLeft: (t) => -apronWidth(t),
      latRight: (t) => -apronWidth(t),
      yLeft: () => 1.15,
      skip: (t) => meters(t) > -3 && meters(t) < 300,
      skipUpCheck: true,
    }),
    wall,
  );
  // +X out of a garage faces the track. With the pit on the left this puts local +Z upstream.
  const { center, length: span, depth, front } = BAKU_BOXES;
  const pitPoint = (d: number, r: number, y: number) => offset(sf, r, y, d);
  const pitYaw = streetYaw(sf);
  const building = new THREE.Group();
  building.name = 'pitBuilding';
  building.position.copy(pitPoint(center, front - depth / 2, 0));
  building.rotation.y = pitYaw + Math.PI;
  group.add(building);
  const block = (r: number, y: number, d: number, w: number, h: number, l: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(unit, mat);
    m.position.set(depth / 2 + r, y, d);
    m.scale.set(w, h, l);
    building.add(m);
  };
  block(-depth / 2 - 4, 2.85, 0, depth - 8, 6.85, span, concrete);
  block(-depth / 2, 6.38, 0, depth, 0.48, span, roof);
  block(-depth / 2, 8.7, 0, depth - 0.8, 4.2, span - 0.8, matte(0x264456));
  block(-depth / 2, 11, 0, depth + 1.4, 0.62, span + 0.45, roof);
  block(0, 10.53, 0, 0.45, 0.32, span, matte(0x00acdb));
  for (let i = 0; i <= 44; i++)
    place(pitPoint(center + span * (i / 44 - 0.5), front - 0.3, 8.6), 0.42, 4.35, 0.43, 0xeae9dd, pitYaw);
  // Control tower wing (OSM 822375069).
  place(pitPoint(10.3, -39.1, 7.3), 30.4, 15.7, 22.9, 0xddd9cb, pitYaw);
  for (const y of [7.6, 12.1]) place(pitPoint(10.3, -23.84, y), 0.3, 2.5, 21, 0x293d50, pitYaw);
  const order = ['MCL', 'MER', 'RBR', 'FER', 'WIL', 'RBS', 'AST', 'HAA', 'AUD', 'ALP', 'CAD'];
  const teams = order.map((code) => DEFAULT_GARAGE_TEAMS.find((tm) => tm.code === code)!);
  const bayZ = teams.map((tm, i) => {
    const d = center + (i - 5) * 21.25;
    pit.teamBoxes[tm.code] = at(d);
    return center - d;
  });
  const row = buildTeamGarageBays({
    teams,
    bayZ,
    bayWidth: 16.4,
    bayDepth: 8,
    wallHeight: 6.2,
    rowMinZ: -span / 2,
    rowMaxZ: span / 2,
    boxLaneDistance: BOX - front,
    namePrefix: 'baku_pit',
  });
  row.position.x = depth / 2;
  building.add(row);
  const venue = makeBannerTexture('BAKU  ·  AZERBAIJAN', '#09264a', '#ffffff', '#00aace');
  board('paddock_sign', venue, pitPoint(center, front + 0.21, 8.7), pitYaw - Math.PI / 2, 37, 3.5);
  place(pitPoint(center, front + 0.06, 8.7), 0.2, 3.85, 38, 0xffffff, pitYaw);

  // The race engine launches all grids relative to the timing line at t=.06.
  // Preserve Baku's separate physical start stripe 104 m beyond timing.
  const stripe = board('finish', makeCheckeredLineTexture(), offset(sf, 0, 0.06), 0, hw(SF_T) * 2, 1.25);
  stripe.rotation.order = 'YXZ';
  stripe.rotation.set(-Math.PI / 2, pitYaw, 0);
  place(pitPoint(104, 0, 0.045), 12.95, 0.02, 0.28, 0xffffff, pitYaw);
  for (let i = 0; i < 22; i++) {
    const d = -14 - i * 8,
      side = i % 2 ? 2.4 : -2.4;
    place(pitPoint(d, side, 0.046), 2.75, 0.02, 0.17, 0xf6f6ed, pitYaw);
    for (const s of [-1, 1]) place(pitPoint(d - 1.3, side + s * 1.3, 0.046), 0.14, 0.02, 2.6, 0xf6f6ed, pitYaw);
  }
  const lights: THREE.MeshBasicMaterial[] = [];
  for (const r of [-8.65, 8.65]) place(pitPoint(8, r, 4.2), 0.52, 8.8, 0.62, 0x35404d, pitYaw);
  place(pitPoint(8, 0, 8.3), 18, 2.22, 0.93, 0x183251, pitYaw);
  board('start_gantry', venue, pitPoint(8, 0, 8.3).addScaledVector(sf.tan, -0.49), pitYaw + Math.PI, 17.9, 2.2);
  place(pitPoint(8, 0, 6.59), 5, 1.34, 0.72, 0x141921, pitYaw);
  const lamp = new THREE.SphereGeometry(0.22, 10, 6);
  for (let i = 0; i < 5; i++) {
    const mat = basic(0x311b22);
    lights.push(mat);
    for (const y of [6.35, 6.9]) mesh('start_lens', lamp, mat).position.copy(pitPoint(7.62, i - 2, y));
  }

  const standsMat = { concrete, roof, steel, accentPrimary: matte(0x005488), accentSecondary: matte(0x00bbd9) };
  const crowd = new THREE.MeshBasicMaterial({ map: makeCrowdTexture() });
  for (const [name, d, r, w, depth, h] of BAKU_STANDS) {
    const f = frame(d),
      p = offset(f, r);
    const stand = createGrandstand(w, depth, h, crowd, standsMat, p.y - GROUND_Y + 0.1);
    stand.name = 'stand_' + name;
    stand.position.copy(p);
    stand.rotation.y = Math.atan2(f.pos.x - p.x, f.pos.z - p.z);
    // Only sections A-C of the main grandstand have a canopy.
    if (!['Absheron A', 'Absheron B', 'Absheron C'].includes(name)) {
      for (const child of stand.children)
        if (child.position.y > h * 0.88 || (child.position.y > 0 && child.scale.x < 0.95)) child.visible = false;
    }
    group.add(stand);
  }

  // Quay boundary follows OSM coastline 1528410534 + 287035247.
  const coast = BAKU_COAST.map(([x, z]) => new THREE.Vector2(x, -z));
  const outline = new THREE.Shape([
    ...coast,
    new THREE.Vector2(4200, 0),
    new THREE.Vector2(4200, 4200),
    new THREE.Vector2(-4200, 4200),
    new THREE.Vector2(-4200, -4200),
    new THREE.Vector2(-610, -4200),
  ]);
  const sea = mesh(
    'Caspian Sea',
    new THREE.PlaneGeometry(11000, 11000),
    new THREE.MeshPhongMaterial({ color: 0x126483, specular: 0x295462, shininess: 22 }),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -3.2;
  const paving = new THREE.MeshLambertMaterial({
    map: canvasTex(
      2048,
      2048,
      (ctx) => {
        ctx.fillStyle = '#bfbcb1';
        ctx.fillRect(0, 0, 2048, 2048);
        ctx.translate(1024, 1024);
        ctx.scale(0.65, 0.65);
        function draw(points: number[]) {
          ctx.beginPath();
          ctx.moveTo(points[0], points[1]);
          for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
        }
        ctx.fillStyle = '#78945b';
        for (const park of BAKU_PARKS) {
          draw(park);
          ctx.fill();
        }
        ctx.strokeStyle = '#86878a';
        ctx.lineWidth = 8;
        for (const road of BAKU_ROADS) {
          draw(road);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(52,45,49,.24)';
        for (const [x, z, a, w, d, h] of BAKU_BLOCKS) {
          ctx.save();
          ctx.translate(x - h * 0.28, z - h * 0.19);
          ctx.rotate(-a);
          ctx.fillRect(-w / 2, -d / 2, w, d);
          ctx.restore();
        }
        ctx.fillStyle = 'rgba(34,50,22,.26)';
        for (const [x, z] of BAKU_TREES) {
          ctx.beginPath();
          ctx.arc(x - 2, z - 1, 4.4, 0, Math.PI * 2);
          ctx.fill();
        }
      },
      { repeat: false },
    ),
  });
  const land = new THREE.ShapeGeometry(outline);
  for (let i = 0; i < land.attributes.position.count; i++) {
    land.attributes.uv.setXY(
      i,
      0.5 + (land.attributes.position.getX(i) * 0.65) / 2048,
      0.5 + (land.attributes.position.getY(i) * 0.65) / 2048,
    );
  }
  const ground = mesh('city_paving', land, paving);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = GROUND_Y;
  for (let i = 1; i < coast.length; i++) {
    const p = coast[i - 1],
      q = coast[i];
    const len = p.distanceTo(q);
    if (len < 0.2) continue;
    items.push([
      (p.x + q.x) / 2,
      -1.78,
      -(p.y + q.y) / 2,
      3.8,
      3.15,
      len + 0.35,
      0xe7d7bc,
      Math.atan2(q.x - p.x, p.y - q.y),
    ]);
  }
  // Write the final terrain directly, with the same UV scale as the city paving.
  const hill = new THREE.BufferGeometry();
  const rows = BAKU_HILL.length,
    cols = BAKU_HILL[0].length;
  const xyz = new Float32Array(rows * cols * 3),
    uv = new Float32Array(rows * cols * 2);
  const normal = new Float32Array(rows * cols * 3);
  const triangles = new Uint16Array((rows - 1) * (cols - 1) * 6);
  let k = 0;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const x = i * 20 - 1540,
        z = j * 20 - 500,
        a = j * cols + i;
      xyz[3 * a] = x;
      xyz[3 * a + 1] = BAKU_HILL[j][i];
      xyz[3 * a + 2] = z;
      normal[3 * a + 1] = 1;
      uv[2 * a] = 0.5 + (x * 0.65) / 2048;
      uv[2 * a + 1] = 0.5 - (z * 0.65) / 2048;
      if (i === cols - 1 || j === rows - 1) continue;
      triangles[k++] = a;
      triangles[k++] = a + cols;
      triangles[k++] = a + 1;
      triangles[k++] = a + cols;
      triangles[k++] = a + cols + 1;
      triangles[k++] = a + 1;
    }
  hill.setAttribute('position', new THREE.BufferAttribute(xyz, 3));
  hill.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  hill.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  hill.setIndex(new THREE.BufferAttribute(triangles, 1));
  const hillY = (x: number, z: number) =>
    Math.max(0, BAKU_HILL[Math.round((z + 500) / 20)]?.[Math.round((x + 1540) / 20)] ?? 0);
  mesh('Old City terrain', hill, paving);
  const facade = new THREE.MeshLambertMaterial({
    map: canvasTex(128, 128, (ctx) => {
      ctx.fillStyle = '#fff7e6';
      ctx.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 6; i++) {
        const y = 3 + i * 21;
        ctx.fillStyle = '#cfc5ac';
        ctx.fillRect(0, y, 128, 2);
        for (let j = 0; j < 8; j++) {
          ctx.fillStyle = '#c1b59f';
          ctx.fillRect(j * 16 + 3, y + 4, 11, 15);
          ctx.fillStyle = (i + j) % 3 === 0 ? '#70828b' : '#465864';
          ctx.fillRect(j * 16 + 4, y + 5, 9, 12);
          ctx.fillStyle = '#fffbef';
          ctx.fillRect(j * 16 + 8, y + 5, 1, 12);
        }
      }
    }),
  });
  const blocks: Item[] = [],
    caps: Item[] = [];
  const palette = [0xf2dec3, 0xfff7ef, 0xe8e0c6, 0xf6eddf, 0xead0a3, 0xdcc7b3];
  for (const [x, z, a, w, d, h] of BAKU_BLOCKS) {
    const rise = x < -300 ? hillY(x, z) : 0;
    const height = h + rise + 0.6;
    blocks.push([x, GROUND_Y + height / 2, z, w, height, d, palette[blocks.length % palette.length], a]);
    caps.push([
      x,
      GROUND_Y + height,
      z,
      w + 0.5,
      1.1,
      d + 0.5,
      [0xad9e8a, 0xc9c8b9, 0x957d6b, 0x939b9f][caps.length % 4],
      a,
    ]);
  }
  batch('city_blocks', blocks, unit, facade);
  batch('city_roofs', caps);
  const crowns: Item[] = [],
    trunks: Item[] = [];
  for (const [x, z] of BAKU_TREES) {
    const rise = x < -300 ? hillY(x, z) : 0;
    const h = 6 + 2 * Math.sin(x * 3.4 + z);
    trunks.push([x, (rise + h) / 2 - 0.5, z, 0.59, h + rise, 0.59, 0x71553d]);
    crowns.push([
      x,
      rise + h - 0.5,
      z,
      h * 0.64,
      h * 0.68,
      h * 0.63,
      [0x356537, 0x5f823b, 0x4a773a, 0x39755a][crowns.length % 4],
    ]);
  }
  batch('park_trunks', trunks);
  batch('park_trees', crowns, new THREE.IcosahedronGeometry(1, 0));

  // Icherisheher. The masonry is on the driver's left through the castle climb.
  const limestone = new THREE.MeshLambertMaterial({
    map: canvasTex(128, 128, (ctx) => {
      ctx.fillStyle = '#887154';
      ctx.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 12; i++)
        for (let j = -1; j < 6; j++) {
          ctx.fillStyle = ['#cfb385', '#dbc599', '#c7ad88', '#eed7ac'][(i * 3 + j + 4) % 4];
          ctx.fillRect(26 * j + (i % 2) * 13, i * 11, 25, 10);
        }
    }),
  });
  const rampart: Item[] = [],
    merlons: Item[] = [],
    bastions: Item[] = [];
  for (let m = 2694; m <= 2850; m += 3) {
    const f = frame(m),
      p = offset(f, -hw(at(m)) - 3.85),
      y = p.y + 9.2;
    rampart.push([p.x, (y + GROUND_Y) / 2, p.z, 4.4, y - GROUND_Y, 4.4, 0xfff9ed, streetYaw(f)]);
    merlons.push([p.x, y + 0.5, p.z, 4.4, 1.15, 1.45, 0xf2dab4, streetYaw(f)]);
  }
  for (const d of [2705, 2748, 2794, 2837]) {
    const f = frame(d),
      p = offset(f, -hw(at(d)) - 6.5);
    const y = p.y + 12;
    bastions.push([p.x, (y + GROUND_Y) / 2, p.z, 4.9, y - GROUND_Y, 4.9, 0xf6e3ca]);
    for (let j = 0; j < 14; j++) {
      const a = (2 * Math.PI * j) / 14;
      merlons.push([p.x + 4.45 * Math.sin(a), y + 0.53, p.z + 4.45 * Math.cos(a), 1.13, 1.35, 1.06, 0xdbc499, a]);
      items.push([p.x + 4.87 * Math.sin(a), y - 2.4, p.z + 4.87 * Math.cos(a), 0.35, 1.55, 0.23, 0x403427, a]);
    }
  }
  // Maiden Tower and its solid projecting buttress opposite T18.
  bastions.push([-410, 14.2, 431, 8.5, 29.5, 8.5, 0xc5a787]);
  rampart.push([-399, 13.6, 435, 16, 28.3, 5, 0xf3dec2, -0.4]);
  batch('Icherisheher', rampart, unit, limestone);
  batch('Maiden Tower and bastions', bastions, new THREE.CylinderGeometry(0.98, 1, 1, 24), limestone);
  batch('battlements', merlons);

  // Government House around Freedom Square. Loggias, projecting side wings and corner towers.
  const house = (d: number, r: number, w: number, h: number, l: number, color: number, y = 0) =>
    place(pitPoint(d, r, y + h / 2), w, h, l, color, pitYaw);
  house(135, -149, 25, 38, 110, 0xe4c695, -0.55);
  for (const side of [-1, 1]) {
    const d = 135 + side * 45;
    house(d, -128, 64, 37, 20, 0xeacfa4, -0.55);
    house(d, -104, 19, 40, 21, 0xedcc95, -0.55);
    house(d, -104, 20, 1, 22, 0xfaf1db, 39);
    for (let j = -2; j <= 2; j++) house(d + j * 3.7, -94.4, 1, 30, 1.5, 0xc09c71, 3);
  }
  for (let i = -8; i <= 8; i++) house(135 + 4 * i, -136, 2, 31, 2.3, 0xfae5bd, 3);
  for (const y of [4, 14, 24]) house(135, -136.45, 0.56, 8.5, 70, 0x66594b, y);
  house(135, -149, 26, 1.1, 111, 0xf6e3b6, 37);
  house(135, -149, 0.4, 18, 0.4, 0x596270, 38);
  for (const [i, c] of [0x18afe2, 0xd62642, 0x00a76b].entries()) house(139, -149, 0.18, 1.5, 8, c, 54 - i * 1.5);

  // Three curving glass silhouettes on the ridge beyond turn 15.
  const glass = new THREE.MeshPhongMaterial({ color: 0x4284a3, specular: 0xaad4ff, shininess: 60 });
  const fins: Item[] = [];
  // Terraced podium on the hillside above the seafront.
  for (let i = 0; i < 4; i++) {
    items.push([-1316, 1.9 + 4 * i, 934, 228 - 14 * i, 5, 172 - 12 * i, i === 3 ? 0x80925b : 0xd8ceb6, -0.13]);
    items.push([-1316, 3.8 + 4 * i, 934, 230 - 14 * i, 0.9, 174 - 12 * i, 0xeee5d0, -0.13]);
  }
  for (const [x, z, h, dir] of [
    [-1320, 890, 183, -1],
    [-1264, 953, 165, 1],
    [-1373, 970, 149, 1],
  ]) {
    const rings = 32,
      slices = 22;
    const v: number[] = [],
      indices: number[] = [];
    for (let i = 0; i <= rings; i++) {
      const u = i / rings,
        y = u * h + 15;
      const rad = 31 * Math.pow(1 - u, 0.52) * (1 + 0.43 * Math.sin(Math.PI * u));
      const cx = x + dir * (48 * u * u * u - 11 * Math.sin(4 * u));
      for (let j = 0; j < slices; j++) {
        const a = (j * 2 * Math.PI) / slices;
        v.push(cx + Math.cos(a) * rad, y, z + Math.sin(a) * rad * 0.68);
        if (i < rings) {
          const b = i * slices + j,
            c = i * slices + ((j + 1) % slices);
          indices.push(b, b + slices, c, c, b + slices, c + slices);
        }
      }
      if (i > 0 && i < rings) fins.push([cx, y, z, rad * 1.01, 0.48, rad * 0.69, 0xc1d7df]);
    }
    const geo = new THREE.BufferGeometry();
    const vertices = new Float32Array(v);
    geo.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(indexedVertexNormals(vertices, indices), 3));
    geo.setIndex(indices);
    mesh('Flame Towers', geo, glass);
  }
  batch('tower_bands', fins, new THREE.CylinderGeometry(1, 1, 1, 22));

  for (const index of [0, 1, 2, 6, 7, 14, 15]) {
    for (const d of [100, 50]) {
      const t = BAKU_APEX_T[index] - d / length;
      const f = sampleTrackFrame(curve, t);
      const side = index === 6 ? -1 : 1;
      board(
        'braking',
        makeBrakingBoardTexture(d),
        offset(f, side * (hw(t) + 0.65), 2.1),
        streetYaw(f) + Math.PI,
        1.15,
        0.83,
      );
    }
  }
  batch('street_details', items);
  const broadcastCams = [0, 1, 2, 4, 6, 7, 11, 14, 15, 18].map((j, i) => {
    const t = BAKU_APEX_T[j];
    const f = sampleTrackFrame(curve, t);
    return { t, pos: offset(f, j === 6 || j === 4 ? -10 : 11, i === 5 ? 12 : 9, 8), fov: i === 5 ? 51 : 43 };
  });
  const minimapPoints = frames.filter((_, i) => i % 8 === 0).map(({ pos }) => ({ x: pos.x, z: pos.z }));
  validateIndexedGeometries(group);
  return {
    ...profile,
    group,
    minimapPoints,
    broadcastCams,
    pitLaneInfo: pit,
    circuitLabel: 'AZERBAIJAN GP',
    setStartLights(n) {
      lights.forEach((m, i) => m.color.setHex(i < n ? 0xff1515 : 0x311b22));
    },
    setTrackWetness(w) {
      const wet = THREE.MathUtils.clamp(w, 0, 1);
      asphalt.roughness = pitSurface.roughness = 0.84 - 0.6 * wet;
      asphalt.metalness = 0.06 + 0.34 * wet;
      asphalt.color.setScalar(1 - 0.25 * wet);
      pitSurface.color.setHex(0x888c91).multiplyScalar(1 - 0.25 * wet);
    },
  };
}
