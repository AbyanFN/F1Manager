import * as THREE from 'three';
import type { BahrainTrack, PitLaneInfo } from './bahrainTrack';
import {
  SINGAPORE_APEX_T,
  SINGAPORE_BOXES,
  SINGAPORE_SAMPLES as SAMPLES,
  SINGAPORE_TRACK_LENGTH_M,
  buildSingaporeTrackProfile,
} from '../sim/singaporeGeometry';
import { SINGAPORE_BLOCKS, SINGAPORE_WATER, SINGAPORE_WATER_INDEX, SINGAPORE_STANDS, SINGAPORE_TREES, SINGAPORE_ECP, SINGAPORE_ROADS, SINGAPORE_PARKS } from './singaporeSite';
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
  makeCrowdTexture,
  makeKerbTexture,
  sampleTrackFrame,
  validateIndexedGeometries,
  type RibbonOptions,
  type TrackFrame,
} from './trackShared';

const SF_T = 0.06;
// The F1 profile uses 17.7 m as its low point. Subtract it for the scene datum.
const GROUND_Y = -0.55;
const APRON = 0.78;
const UP = new THREE.Vector3(0, 1, 0);
const ENTRY = -340, EXIT = 522;
const FAST = -11.65, BOX = FAST - 4.85;
const at = (m: number) => (1 + SF_T + m / SINGAPORE_TRACK_LENGTH_M) % 1;
const meters = (t: number) => (((t - SF_T + 1.5) % 1) - 0.5) * SINGAPORE_TRACK_LENGTH_M;
const ease = THREE.MathUtils.smoothstep;
const apronWidth = (t: number) => 3.35 + 4.9 * (ease(meters(t), -39, -32) - ease(meters(t), 275, 295));
const inner = (t: number) => 3.1 + 0.1 * ease(meters(t), -160, -80);
const streetYaw = (f: TrackFrame) => Math.atan2(f.tan.x, f.tan.z);
const offset = (f: TrackFrame, r: number, y = 0, d = 0) =>
  f.pos.clone().addScaledVector(f.right, r).addScaledVector(f.tan, d).addScaledVector(UP, y);

// OSM way 100484287 branches before T18, crosses the lap seam and rejoins at T2.
// Use arc distance through the two bends and exactly 1 m per metre along the garages.
function buildPit(curve: THREE.CatmullRomCurve3): PitLaneInfo {
  const sf = sampleTrackFrame(curve, SF_T);
  const entry = sampleTrackFrame(curve, at(ENTRY)), exit = sampleTrackFrame(curve, at(EXIT));
  const p = (d: number, r: number) => offset(sf, r, 0, d);
  const approach = new THREE.CatmullRomCurve3([
    entry.pos, offset(entry, -0.3, 0, 12), p(-174.5, -143), p(-178.5, -82),
    p(-177.8, -73), p(-174.5, -65), p(-165, -56), p(-129, -23.7),
    p(-119, -17.8), p(-108, -13.7), p(-96, FAST), p(-83, FAST),
  ]);
  const departure = new THREE.CatmullRomCurve3([
    p(278, FAST), p(291, FAST), p(330, -13.7), p(391, -15), p(403, -16.5),
    p(413, -20), p(420, -26), p(425, -36), p(430, -50), p(437, -65),
    offset(exit, -1.4, 0, -14), offset(exit, -0.25, 0, -5), exit.pos,
  ]);
  approach.arcLengthDivisions = departure.arcLengthDivisions = 1024;
  const route = (d: number, point: THREE.Vector3) => {
    if (d < -83) return approach.getPointAt(Math.max(0, (d - ENTRY) / (-83 - ENTRY)), point);
    if (d > 278) return departure.getPointAt(Math.min(1, (d - 278) / (EXIT - 278)), point);
    return point.copy(sf.pos).addScaledVector(sf.tan, d).addScaledVector(sf.right, FAST);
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
    wallStartT: at(-222),
    wallEndT: at(455),
    fastLaneOffset: FAST,
    boxLaneOffset: BOX,
    garageBayOffset: SINGAPORE_BOXES.front - 3.45,
    garageBaySpanM: GARAGE_BAY_SPAN_M,
    approachSpeedKmh: 80, // the pit-entry bend has an 18-21 m radius
    exitBendT: at(412), // two bends of 19-25 m radius beside T1 and T2
    exitBendSpeedKmh: 82,
    speedLimitKmh: 80,
    speedLimitStartT: at(-111),
    speedLimitEndT: at(282),
    scParkT: at(268),
    scParkLane: BOX,
    redQueueAnchorT: at(269),
    pitEdgeLeftAt: (t) => FAST - apronWidth(t),
    pitEdgeRightAt: (t) => FAST + inner(t),
    teamBoxes: {},
    teamColors: { ...DEFAULT_TEAM_COLORS },
    samplePitFrame,
  };
}

type Item = [x: number, y: number, z: number, w: number, h: number, d: number, color: number, yaw?: number];

export function createSingaporeTrack(): BahrainTrack {
  const profile = buildSingaporeTrackProfile();
  const { curve, length, getHalfWidthAt: hw } = profile;
  const group = new THREE.Group();
  group.name = 'Marina Bay Street Circuit';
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
  const asphalt = new THREE.MeshStandardMaterial({ map: makeAsphaltTexture('#565b65'), roughness: 0.84, emissive: 0x292a32 });
  const pitSurface = new THREE.MeshStandardMaterial({ color: 0x888c91, roughness: 0.84 });
  const paint = basic(0xffffff),
    edge = matte(0x888787);
  const kerb = new THREE.MeshLambertMaterial({ map: makeKerbTexture() });
  const wall = new THREE.MeshLambertMaterial({
    side: THREE.DoubleSide,
    map: canvasTex(128, 512, (ctx) => {
      ctx.fillStyle = '#dce1dd';
      ctx.fillRect(0, 0, 128, 512);
      ctx.fillStyle = '#172352';
      ctx.fillRect(0, 0, 128, 245);
      ctx.fillStyle = '#ffcb51';
      ctx.fillRect(0, 0, 12, 512);
      ctx.fillStyle = '#d02740';
      ctx.fillRect(12, 0, 9, 512);
      ctx.fillStyle = '#5c48b7';
      ctx.fillRect(21, 0, 9, 512);
      ctx.fillStyle = '#41484d';
      for (let i = 0; i < 512; i += 64) ctx.fillRect(0, i, 128, 2);
    }),
  });
  const stone = new THREE.MeshLambertMaterial({ color: 0x5a6370, side: THREE.DoubleSide });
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

  ribbon('singapore_asphalt', asphalt, 14, { latLeft: (t) => -hw(t), latRight: hw });
  const widths = frames.map((_, i) => hw(i / SAMPLES));
  const pitOpen = (t: number) => t > pit.entryT || t < pit.exitT;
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
    const lat = (r: number) => (t: number) => (widths[Math.round(t * SAMPLES) % SAMPLES] + r) * side;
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
      skip: (t) => (!!skip?.(t) && (meters(t) < -250 || meters(t) > 462)) || side * profile.getCurvatureAt(t) > -0.09,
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
  // Painted hard standing fills the gap between the pit exit and the inside of T1.
  ribbon('turn_one_apron', matte(0x275497), 8, {
    tMin: at(295), tMax: at(462),
    latLeft: (t) => -hw(t) - APRON - 8 * (ease(meters(t), 295, 372) - ease(meters(t), 430, 462)),
    latRight: (t) => -hw(t) - APRON,
    yLeft: () => -0.05, yRight: () => -0.04,
  });

  // Parameterise the pit ribbon locally so it remains continuous across t=0.
  const n = 432;
  const pitT = (u: number) => at(ENTRY + u * (EXIT - ENTRY));
  const pitFrames: TrackFrame[] = [];
  for (let i = 0; i <= n; i++) {
    const pos = new THREE.Vector3(), tan = new THREE.Vector3();
    pit.samplePitFrame!(pitT(i / n), pos, tan);
    pitFrames.push({ pos, tan, right: new THREE.Vector3().crossVectors(tan, UP).normalize() });
  }
  // One extra sample keeps the open strip from stitching its end to its start.
  const pitRange = { samples: n + 1, lengthM: EXIT - ENTRY, frames: pitFrames, tMax: (n - 1) / (n + 1) };
  const phase = (u: number) => pitT(u * (n + 1) / n);
  const left = (u: number) => -apronWidth(phase(u));
  const right = (u: number) => inner(phase(u));
  mesh('pit_road', buildRibbonGeometry(curve, {
    ...pitRange, uvLenM: 12, latLeft: left,
    latRight: (u) => 6.4 + 2.1 * (ease(meters(phase(u)), 275, 330) - ease(meters(phase(u)), 405, 458)),
    yLeft: () => -0.014, yRight: () => -0.014, flatUpNormals: true,
  }), pitSurface);
  mesh('pit_wall', buildRibbonGeometry(curve, {
    ...pitRange, uvLenM: 8, latLeft: right, latRight: right, yLeft: () => 1.02, yRight: () => 0.01,
    skip: (u) => phase(u) < pit.wallStartT || phase(u) > pit.wallEndT, skipUpCheck: true,
  }), wall);
  mesh('pit_outer_wall', buildRibbonGeometry(curve, {
    ...pitRange, uvLenM: 12, latLeft: left, latRight: left, yLeft: () => 1.12,
    skip: (u) => {
      const d = meters(phase(u));
      return d < -292 || d > 489 || (d > -66 && d < 279);
    }, skipUpCheck: true,
  }), wall);
  // The white and blue strokes follow the pit route on either side of the 80 km/h zone.
  for(const s of [-1,1]) {
    const boundary = (u:number) => (s>0 ? right(u)-0.7 : left(u)+0.45);
    mesh('pit_guide',buildRibbonGeometry(curve,{
      ...pitRange,uvLenM:10,flatUpNormals:true,
      latLeft:u=>boundary(u)-0.12,latRight:u=>boundary(u)+0.12,
      yLeft:()=>0.024,yRight:()=>0.024,
      skip:u=>{const d=meters(phase(u));return d< -245||d>466||(d>-111&&d<282);},
    }),s===1 ? basic(0x24bafa):paint);
  }
  // +X out of a garage faces the track. With the pit on the left this puts local +Z upstream.
  const { center, length: span, depth, front } = SINGAPORE_BOXES;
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
  // FOM / FIA end of way 49890775 has a projecting front, ahead of the garage plane.
  const { wingStart, wingEnd, wingFront, wingDepth } = SINGAPORE_BOXES;
  const wing = (wingStart + wingEnd) / 2;
  place(pitPoint(wing, wingFront - wingDepth / 2, 6), wingDepth, 13, wingEnd - wingStart, 0xece5cf, pitYaw);
  for (const y of [4, 9]) place(pitPoint(wing, wingFront + 0.12, y), 0.32, 2.8, 28, 0x293d50, pitYaw);
  block(-depth / 2, 12.6, 0, depth - 2, 3, span, matte(0x2e415f));
  block(-depth / 2, 14.4, 0, depth + 2.2, 0.6, span + 1, roof);
  const order = ['MCL', 'MER', 'RBR', 'FER', 'WIL', 'RBS', 'AST', 'HAA', 'AUD', 'ALP', 'CAD'];
  const teams = order.map((code) => DEFAULT_GARAGE_TEAMS.find((tm) => tm.code === code)!);
  const bayZ = teams.map((tm, i) => {
    const d = center + 13 + (i - 5) * 23;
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
    namePrefix: 'singapore_pit',
  });
  row.position.x = depth / 2;
  building.add(row);
  const venue = makeBannerTexture('SINGAPORE  ·  MARINA BAY', '#09264a', '#ffffff', '#00aace');
  board('paddock_sign', venue, pitPoint(center, front + 0.21, 8.7), pitYaw - Math.PI / 2, 37, 3.5);
  place(pitPoint(center, front + 0.06, 8.7), 0.2, 3.85, 38, 0xffffff, pitYaw);

  // Grid stencils follow the final bend because the race engine currently uses the control line.
  // Preserve Singapore's separate physical start stripe 137 m beyond timing.
  const stripe = board('finish', makeCheckeredLineTexture(), offset(sf, 0, 0.06), 0, hw(SF_T) * 2, 1.25);
  stripe.rotation.order = 'YXZ';
  stripe.rotation.set(-Math.PI / 2, pitYaw, 0);
  place(pitPoint(137, 0, 0.045), 14.95, 0.02, 0.28, 0xffffff, pitYaw);
  for (let i = 0; i < 22; i++) {
    const d = -14 - i * 8,
      side = i % 2 ? 2.4 : -2.4;
    place(offset(frame(d), side, 0.046), 2.75, 0.02, 0.17, 0xf6f6ed, streetYaw(frame(d)));
    for (const s of [-1, 1]) place(offset(frame(d - 1.3), side + s * 1.3, 0.046), 0.14, 0.02, 2.6, 0xf6f6ed, streetYaw(frame(d)));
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
  for (const [name, d, r, w, depth, h] of SINGAPORE_STANDS) {
    const f = frame(d),
      p = offset(f, r);
    const stand = createGrandstand(w, depth, h, crowd, standsMat, p.y - GROUND_Y + 0.1);
    stand.name = 'stand_' + name;
    stand.position.copy(p);
    stand.rotation.y = Math.atan2(f.pos.x - p.x, f.pos.z - p.z);
    // Only model the suite canopies on the pit and turn one complex.
    if (!['Pit', 'Super Pit', 'Turn 1', 'Turn 2'].includes(name)) {
      for (const child of stand.children)
        if (child.position.y > h * 0.88 || (child.position.y > 0 && child.scale.x < 0.95)) child.visible = false;
    }
    group.add(stand);
  }

  const paving = new THREE.MeshLambertMaterial({
    map: canvasTex(
      2048,
      2048,
      (ctx) => {
        ctx.fillStyle = '#474858';
        ctx.fillRect(0, 0, 2048, 2048);
        ctx.translate(1024, 1024);
        ctx.scale(0.65, 0.65);
        function draw(points: number[]) {
          ctx.beginPath();
          ctx.moveTo(points[0], points[1]);
          for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
        }
        ctx.fillStyle = '#244f42';
        for (const park of SINGAPORE_PARKS) {
          draw(park);
          ctx.fill();
        }
        ctx.strokeStyle = '#282936';
        ctx.lineWidth = 8;
        for (const road of SINGAPORE_ROADS) {
          draw(road);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(52,45,49,.24)';
        for (const [x, z, a, w, d, h] of SINGAPORE_BLOCKS) {
          ctx.save();
          ctx.translate(x - h * 0.28, z - h * 0.19);
          ctx.rotate(-a);
          ctx.fillRect(-w / 2, -d / 2, w, d);
          ctx.restore();
        }
        ctx.fillStyle = 'rgba(34,50,22,.26)';
        for (const [x, z] of SINGAPORE_TREES) {
          ctx.beginPath();
          ctx.arc(x - 2, z - 1, 4.4, 0, Math.PI * 2);
          ctx.fill();
        }
      },
      { repeat: false },
    ),
  });
  const ground = mesh('city_paving', new THREE.PlaneGeometry(2048 / 0.65, 2048 / 0.65), paving);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = GROUND_Y;
  const water = new THREE.MeshPhongMaterial({ color: 0x093751, specular: 0x326287, shininess: 38 });
  SINGAPORE_WATER.forEach((ring, i) => {
    const vertices = new Float32Array(ring.length * 1.5);
    for (let k = 0; k < ring.length; k += 2) {
      vertices[1.5*k] = ring[k];
      vertices[1.5*k+2] = ring[k+1];
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(vertices,3));
    geometry.setIndex(SINGAPORE_WATER_INDEX[i]);
    const normals = new Float32Array(vertices.length);
    for(let j=1;j<vertices.length;j+=3) normals[j]=1;
    geometry.setAttribute('normal',new THREE.BufferAttribute(normals,3));
    const bay = mesh(i ? 'Singapore River' : 'Marina Reservoir', geometry, water);
    bay.position.y = GROUND_Y + 0.07;
  });
  const windows = basic(0xffffff);
  windows.map = canvasTex(128, 256, (ctx) => {
    ctx.fillStyle = '#18223b';
    ctx.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 32; i++) {
      for (let j = 0; j < 12; j++) {
        const hash = (i * 97 + j * 17 + i * j * 7) % 31;
        ctx.fillStyle = hash < 4 ? '#ffdc97' : hash < 10 ? '#acd9ff' : hash < 13 ? '#707faf' : '#233453';
        ctx.fillRect(j * 11, i * 8, 9, 4);
      }
    }
  });
  const blocks: Item[] = [], caps: Item[] = [], lamps: Item[] = [];
  for (const [x, z, a, w, d, h] of SINGAPORE_BLOCKS) {
    blocks.push([x, GROUND_Y + h / 2, z, w, h, d, [0xfef5e6, 0xb5d5ff, 0xb3b5ea][blocks.length % 3], a]);
    caps.push([x, GROUND_Y + h, z, w, 0.85, d, 0x424966, a]);
    if (h > 70) {
      caps.push([x, h + 2.1, z, w * 0.7, 5, d * 0.69, 0x333a5a, a]);
      lamps.push([x, h - 1.4, z, w + 0.2, 0.7, d + 0.2, 0x81c7ff, a]);
    }
  }
  batch('city_windows', blocks, unit, windows);
  batch('city_roofs', caps);
  const trees: Item[] = [];
  for (const [x,z] of SINGAPORE_TREES) {
    const h = 5 + trees.length % 4;
    items.push([x, GROUND_Y + h / 2, z, 0.55, h, 0.55, 0x654a37]);
    trees.push([x, h, z, 4.1, 4, 4, [0x2e684c, 0x337358, 0x457d4f][trees.length % 3]]);
  }
  batch('park_trees', trees, new THREE.IcosahedronGeometry(1, 0));

  // ECP overpasses cross the route near the pit straight, T3–5, T6 and the Flyer.
  const overpasses: Item[] = [];
  for (const road of SINGAPORE_ECP) {
    for (let i = 3; i < road.length; i += 2) {
      const dx = road[i] - road[i-2], dz = road[i+1] - road[i-1];
      const a = Math.atan2(dx, dz), len = Math.hypot(dx,dz);
      const x = road[i]-dx/2, z = road[i+1]-dz/2;
      const y = road[0] === 8 ? 14.8 : 18.2;
      overpasses.push([x,y,z,road[0],1.65,len+0.9,0x757789,a]);
      for (const s of [-1,1]) {
        const r = s * (road[0] / 2 - 0.18);
        overpasses.push([x+r*Math.cos(a),y+1,z-r*Math.sin(a),0.36,1.4,len+0.9,0xb2b4bb,a]);
      }
    }
  }
  batch('Benjamin Sheares Bridge', overpasses);
  for (const [x,z] of [[282,242],[287,320],[284,410],[286,23],[293,-63],[305,-201],[480,-386],[700,-440]]) {
    items.push([x,8,z,5,18,6,0x797888]);
  }

  // Continuous truss lighting. No per-post lights or shadow maps on mobile.
  const flood: Item[] = [];
  for (let i=0; i<SAMPLES; i+=2) {
    const t=i/SAMPLES, f=frames[i], d=meters(t);
    if (d > -2020 && d < -1930) continue;
    const a=streetYaw(f), r=hw(t)+APRON+0.22;
    if (i%8===0) {
      place(offset(f,r,4.85),0.21,9.8,0.21,0xa6b2bd,a);
      place(offset(f,r-1.15,9.6),2.6,0.23,0.27,0xcfd9da,a);
    }
    const p=offset(f,r-2.3,9.32);
    const next=offset(frames[(i+2)%SAMPLES], widths[(i+2)%SAMPLES]+APRON-2.08,9.32);
    const yaw=Math.atan2(next.x-p.x,next.z-p.z);
    const len=p.distanceTo(next);
    p.lerp(next,0.5);
    flood.push([p.x,p.y,p.z,0.82,0.4,Math.min(4.2,len),0xfffceb,yaw]);
    items.push([p.x,p.y+0.32,p.z,0.54,0.27,len+0.2,0xa8b3c8,yaw]);
  }
  batch('floodlights',flood,unit,basic(0xffffff));

  // Structural members of the Flyer and the Anderson Bridge truss.
  const beams: THREE.Matrix4[] = [];
  const rod = (from: THREE.Vector3, to: THREE.Vector3, width: number) => {
    const axis = to.clone().sub(from);
    const size = new THREE.Vector3(width, axis.length(), width);
    beams.push(new THREE.Matrix4().compose(from.clone().lerp(to,0.5),
      new THREE.Quaternion().setFromUnitVectors(UP,axis.normalize()),size));
  };
  const wheel = new THREE.Group();
  wheel.name = 'Singapore Flyer';
  wheel.position.set(461,90,66);
  wheel.rotation.y = 0.66;
  group.add(wheel);
  const hub = new THREE.Vector3(461,90,66);
  const wheelPoint = (x:number,y:number,z:number) =>
    new THREE.Vector3(x,y,z).applyQuaternion(wheel.quaternion).add(hub);
  const steelRing = new THREE.TorusGeometry(74, 1.08, 6, 112);
  const cabins: Item[] = [];
  for (const s of [-1,1]) {
    const rim = new THREE.Mesh(steelRing,basic(s===1?0x67e7ff:0xf49bff));
    rim.position.z = s*2.4;
    wheel.add(rim);
    for (const k of [-1,1]) rod(wheelPoint(0,0,s*8),wheelPoint(k*26,-90,s*21),2.7);
  }
  for(let i=0;i<28;i++){
    const a=i*Math.PI/14, x=Math.cos(a), y=Math.sin(a);
    const p=wheelPoint(x*75,y*75,0);
    cabins.push([p.x,p.y,p.z,4.15,4.1,8.4,0x152d51,0.66]);
    lamps.push([p.x,p.y+1.9,p.z,4.15,0.55,8.4,0xf5dbff,0.66]);
    for(const side of [-1,1]) rod(wheelPoint(0,0,side*6),wheelPoint(x*74,y*74,side*2.4),0.21);
  }
  batch('Flyer capsules',cabins);
  place(hub,8,8,21,0xb8c3e3,0.66);
  items.push([461,5,66,88,11,48,0x476581,0.66]);
  items.push([461,11,66,92,1,50,0xe2f1fa,0.66]);

  // White arches beside the racing (left) lane, with the second carriageway to the right.
  const bridge = frame(2952);
  const arches = (u:number,side:number) => offset(bridge,side,6+5*Math.sin(Math.PI*u),70*(u-0.5));
  for(const r of [-6.2,6.2,17.8]){
    for(let i=0;i<=12;i++) {
      if(i<12) rod(arches(i/12,r),arches((i+1)/12,r),0.52);
      rod(arches(i/12,r),offset(bridge,r,0,70*(i/12-0.5)),0.26);
      if(r<0) rod(arches(i/12,r),arches(i/12,-r),0.35);
    }
  }
  place(offset(bridge,12,-0.82),12,1.2,78,0x70788c,streetYaw(bridge));
  const trusses = new THREE.InstancedMesh(unit, matte(0xe1edff),beams.length);
  trusses.name='bridge_and_wheel_steel';
  beams.forEach((matrix,i)=>trusses.setMatrixAt(i,matrix));
  group.add(trusses);
  // Marina Bay Sands: three paired, tapering towers joined by the cantilevered SkyPark.
  const towers: Item[] = [];
  const towerAxis = -0.414;
  for(const [x,z] of [[221,611],[189,709],[132,806]]) {
    for(let i=0;i<12;i++){
      const h=16.1, drift=12*Math.pow(1-i/12,2);
      towers.push([x+drift,7.5+i*h,z,32+2*drift,h+0.2,63,0xffeab5,towerAxis]);
      for(const s of [-1,1]){
        const b=31*s;
        items.push([x+drift+Math.sin(towerAxis)*b,7.5+i*h,z+Math.cos(towerAxis)*b,34+2*drift,h+0.2,2,0xe3dedb,towerAxis]);
      }
    }
  }
  batch('Marina Bay Sands',towers,unit,windows);
  const deck: Item[]=[];
  for(let i=0;i<38;i++){
    const d=i*9-178;
    const x=183+d*Math.sin(towerAxis),z=696+d*Math.cos(towerAxis);
    const w=54*Math.min(1,Math.sqrt((i+1)/6), Math.sqrt((38-i)/3));
    deck.push([x,196,z,w,10,9.3,0xd9dbd6,towerAxis]);
    lamps.push([x,201,z,w+1,0.94,9.3,0xffd684,towerAxis]);
    deck.push([x,202,z,w-2,1.5,9.2,0x315e50,towerAxis]);
  }
  batch('Sands SkyPark', deck);
  // The Esplanade's twin faceted shells face the bay.
  const shells: Item[] = [[-344,24,18,38,27,51,0xe0be86,0.56],[-400,22,75,42,24,53,0xdbb17c,-0.88]];
  batch('Esplanade',shells,new THREE.IcosahedronGeometry(1,2));
  batch('Esplanade lattice',shells,new THREE.IcosahedronGeometry(1.006,2),
    new THREE.MeshBasicMaterial({color:0x302645,wireframe:true}));
  batch('skyline_lights', lamps,unit,basic(0xffffff));

  for (const index of [0, 4, 6, 7, 9, 12, 13, 15]) {
    for (const d of [100, 50]) {
      const t = SINGAPORE_APEX_T[index] - d / length;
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
  const broadcastCams = [0, 2, 4, 6, 8, 10, 12, 13, 16, 18].map((j, i) => {
    const t = SINGAPORE_APEX_T[j];
    const f = sampleTrackFrame(curve, t);
    return { t, pos: offset(f, j === 6 || j === 4 ? -10 : 11, i === 5 ? 12 : 9, 8), fov: i === 5 ? 51 : 43 };
  });
  const minimapPoints = frames.filter((_, i) => i % 6 === 0).map(({ pos }) => ({ x: pos.x, z: pos.z }));
  validateIndexedGeometries(group);
  return {
    ...profile,
    group,
    minimapPoints,
    broadcastCams,
    pitLaneInfo: pit,
    circuitLabel: 'SINGAPORE GP',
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
