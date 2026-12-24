import * as THREE from 'three';
import { buildMonacoTrackProfile, MONACO_HALF_WIDTH, MONACO_KERB_WIDTH } from '../sim/monacoGeometry';
import type { BahrainTrack, BroadcastCam } from './bahrainTrack';
import { MONACO_OSM } from './monacoOsmFeatures';
import {
  DEFAULT_GARAGE_TEAMS,
  DEFAULT_TEAM_COLORS,
  type TrackFrame,
  buildDatePalmCanopyGeometry,
  buildRibbonGeometry,
  canvasTex,
  createGrandstand,
  createTrackClearanceHelper,
  makeAsphaltTexture,
  makeBannerTexture,
  makeCheckeredLineTexture,
  makeCrowdTexture,
  makeKerbTexture,
  makeTeamSignTexture,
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
const FAST = 20;
const BOX = 17.5;
const GROUND_Y = -0.5;
const QUAY_Y = 4.05;
const SAMPLES = 1100;
const APRON = 1.1;
const wrap = (t: number) => ((t % 1) + 1) % 1;

/** Seamless shimmering Mediterranean azure sea canvas texture (zero tile seams). */
function makeMediterraneanSeaTexture(): THREE.CanvasTexture {
  const tex = canvasTex(512, 512, (ctx) => {
    ctx.fillStyle = '#0e5e8a';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 1100; i++) {
      const x = (i * 173 + ((i * 29) % 17)) % 512;
      const y = (i * 97 + ((i * 19) % 13)) % 512;
      const w = 10 + (i % 16);
      ctx.fillStyle = i % 3 === 0 ? 'rgba(170,230,255,0.12)' : 'rgba(5,40,66,0.10)';
      ctx.fillRect(x, y, w, 1.5);
      if (x + w > 512) ctx.fillRect(x - 512, y, w, 1.5); // wrap seamlessly across tile edge!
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
  const shape = new THREE.Shape();
  shape.moveTo(-0.46, -0.5); // stern left
  shape.lineTo(0.46, -0.5);  // stern right
  shape.lineTo(0.5, 0.14);   // midship right
  shape.lineTo(0.24, 0.40);  // bow flare right
  shape.lineTo(0.0, 0.56);   // sharp pointed bow
  shape.lineTo(-0.24, 0.40); // bow flare left
  shape.lineTo(-0.5, 0.14);  // midship left
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 1.0, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  return geo;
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
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: makeAsphaltTexture('#2e3238', 0.09),
    roughness: 0.78,
    metalness: 0.08,
  });
  const pitAsphaltMat = new THREE.MeshStandardMaterial({
    map: makeAsphaltTexture('#252930', 0.075),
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

  // ---- Precompute Frames & Clearance Helper
  const cachedFrames = new Map<number, TrackFrame[]>();
  const getFrames = (n: number): TrackFrame[] => {
    let arr = cachedFrames.get(n);
    if (!arr) {
      arr = Array.from({ length: n }, (_, i) => sampleTrackFrame(curve, i / n));
      cachedFrames.set(n, arr);
    }
    return arr;
  };
  const clearance = createTrackClearanceHelper(curve, hw, MONACO_KERB_WIDTH, undefined, 950);

  // ---- OSM Coastline Polygon & Land Containment Check
  const landPoly = [...MONACO_OSM.coast, [1850, -1850], [-1850, -1850], [-1850, 1650]];
  const landScaled = landPoly.map(([x, z]) => [x * 1.005, z * 1.005]);
  const onLand = (x: number, z: number): boolean => {
    let inside = false;
    for (let i = 0, j = landScaled.length - 1; i < landScaled.length; j = i++) {
      const a = landScaled[i];
      const b = landScaled[j];
      if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) {
        inside = !inside;
      }
    }
    return inside;
  };

  // Helper to extrude an OSM polygon upward from baseY
  const polygon = (name: string, points: number[][], y: number, mat: THREE.Material, height = 0) => {
    const shape = new THREE.Shape();
    points.forEach((p, i) => {
      if (i === 0) shape.moveTo(p[0] * 1.005, -p[1] * 1.005);
      else shape.lineTo(p[0] * 1.005, -p[1] * 1.005);
    });
    shape.closePath();
    const geo = height
      ? new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false })
      : new THREE.ShapeGeometry(shape);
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
  const refTrack = getFrames(220).map((f) => ({ x: f.pos.x, y: f.pos.y, z: f.pos.z }));
  const computeHillY = (x: number, z: number): number => {
    if (!onLand(x, z)) return GROUND_Y - 1.2;
    let minNearY = Infinity;
    let minD2 = Infinity;
    let wSum = 0;
    let ySum = 0;
    for (let i = 0; i < refTrack.length; i++) {
      const p = refTrack[i];
      const dx = x - p.x;
      const dz = z - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD2) minD2 = d2;
      if (d2 < 46 * 46 && p.y < minNearY) minNearY = p.y;
      if (d2 < 420 * 420) {
        const w = 1 / (d2 + 450);
        wSum += w;
        ySum += p.y * w;
      }
    }
    const dist = Math.sqrt(minD2);
    // Dramatic Riviera coastal mountains rising behind Monte Carlo toward NW/N (-x, -z) & Le Rocher (SW)
    const inlandRise = Math.max(0, (-z - 160) * 0.14 + (-x - 160) * 0.08);
    const rocherLift = Math.max(0, 36 - Math.hypot(x + 420, z - 560) * 0.12);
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
  const T_NX = 82;
  const T_NZ = 82;
  const terrainPos: number[] = [];
  const terrainCols: number[] = [];
  const terrainIdx: number[] = [];
  const terrainGrid = new Float32Array((T_NX + 1) * (T_NZ + 1));
  const terrainLand = new Uint8Array((T_NX + 1) * (T_NZ + 1));
  const tmpCol = new THREE.Color();

  for (let j = 0; j <= T_NZ; j++) {
    const z = T_Z0 + ((T_Z1 - T_Z0) * j) / T_NZ;
    for (let i = 0; i <= T_NX; i++) {
      const x = T_X0 + ((T_X1 - T_X0) * i) / T_NX;
      const idx = j * (T_NX + 1) + i;
      const land = onLand(x, z);
      terrainLand[idx] = land ? 1 : 0;
      const y = land ? computeHillY(x, z) : GROUND_Y - 1.2;
      terrainGrid[idx] = y;
      terrainPos.push(x, y, z);

      // Mediterranean vertex coloring: warm limestone plaza near harbor/streets -> lush Riviera pine-olive hills higher up!
      const elevMix = THREE.MathUtils.clamp((y - 12) / 55, 0, 1);
      const cityNear = clearance.clearanceAt(x, z) < 55 ? 1 : 0;
      const greenAmt = cityNear ? elevMix * 0.35 : Math.min(1, 0.25 + elevMix * 0.75);
      tmpCol.setRGB(
        THREE.MathUtils.lerp(0.79, 0.27, greenAmt),
        THREE.MathUtils.lerp(0.76, 0.46, greenAmt),
        THREE.MathUtils.lerp(0.69, 0.24, greenAmt),
      );
      terrainCols.push(tmpCol.r, tmpCol.g, tmpCol.b);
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
      terrainIdx.push(a, c, b, b, c, d);
    }
  }
  const terrainGeo = new THREE.BufferGeometry();
  terrainGeo.setAttribute('position', new THREE.Float32BufferAttribute(terrainPos, 3));
  terrainGeo.setAttribute('color', new THREE.Float32BufferAttribute(terrainCols, 3));
  terrainGeo.setIndex(terrainIdx);
  terrainGeo.computeVertexNormals();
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
  const addRibbon = (
    name: string,
    mat: THREE.Material,
    left: (t: number) => number,
    right: (t: number) => number,
    yL: (t: number) => number,
    yR = yL,
    skip?: (t: number) => boolean,
    samples = 800,
  ) => {
    const frames = getFrames(samples);
    const mesh = new THREE.Mesh(
      buildRibbonGeometry(curve, { samples, lengthM: length, uvLenM: 12, latLeft: left, latRight: right, yLeft: yL, yRight: yR, skip, frames }),
      mat,
    );
    mesh.name = name;
    group.add(mesh);
  };

  addRibbon('monaco_asphalt', asphaltMat, (t) => -hw(t), hw, () => 0.05, undefined, undefined, SAMPLES);
  const inPitAccess = (t: number) => (t >= 0.95 && t <= 0.98) || (t >= 0.045 && t <= 0.072) || (t >= 0.108 && t <= 0.145);
  for (const side of [-1, 1] as const) {
    const skip = (t: number) => side === 1 && inPitAccess(t);
    addRibbon('monaco_edge', edgeMat, (t) => side * hw(t) - 0.12, (t) => side * hw(t) + 0.12, () => 0.08, undefined, skip);
    addRibbon(
      'monaco_kerb',
      kerbMat,
      (t) => (side === 1 ? hw(t) + 0.14 : -hw(t) - MONACO_KERB_WIDTH),
      (t) => (side === 1 ? hw(t) + MONACO_KERB_WIDTH : -hw(t) - 0.14),
      () => 0.095,
      undefined,
      (t) => skip(t) || Math.abs(profile.getCurvatureAt(t)) < 0.06,
    );
    addRibbon(
      'monaco_apron',
      limestoneMat,
      (t) => (side === 1 ? hw(t) : -hw(t) - APRON),
      (t) => (side === 1 ? hw(t) + APRON : -hw(t)),
      () => 0.025,
    );
    // Solid limestone retaining walls supporting elevated Riviera streets down to quay level (zero floating sky-barriers!)
    const f600 = getFrames(600);
    const retainingDoubleMat = retainingMat.clone();
    retainingDoubleMat.side = THREE.DoubleSide;
    addRibbon(
      'monaco_retaining',
      retainingDoubleMat,
      (t) => (side === 1 ? hw(t) + APRON : -hw(t) - APRON - 0.5),
      (t) => (side === 1 ? hw(t) + APRON + 0.5 : -hw(t) - APRON),
      (t) => {
        if (side === 1) return 0;
        const f = f600[Math.floor(wrap(t) * 600) % 600];
        return Math.min(-1.8, QUAY_Y - 1.0 - f.pos.y);
      },
      (t) => {
        if (side === -1) return 0;
        const f = f600[Math.floor(wrap(t) * 600) % 600];
        return Math.min(-1.8, QUAY_Y - 1.0 - f.pos.y);
      },
      undefined,
      600,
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
    const c = new THREE.CatmullRomCurve3(points, false, 'centripetal');
    c.arcLengthDivisions = 400;
    c.updateArcLengths();
    return c;
  };
  const pit = path(MONACO_OSM.pit, ENTRY_T, PIT_REJOIN_T);
  const exit = path(MONACO_OSM.exit, PIT_EXIT_START_T, EXIT_T);
  const pitFrame = (t: number, point: THREE.Vector3, tangent: THREE.Vector3) => {
    const along = wrap(t - ENTRY_T);
    const first = wrap(PIT_REJOIN_T - ENTRY_T);
    if (along <= first) {
      const u = along / first;
      pit.getPointAt(u, point);
      pit.getTangentAt(u, tangent);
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
          new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 1, 0)).normalize(),
          2 * Math.sin(Math.PI * u),
        );
      }
    }
  };

  const pitRibbon = (c: THREE.CatmullRomCurve3, left: number, right: number, name: string, withSkirt = false) => {
    const vertices: number[] = [];
    const indices: number[] = [];
    const uv: number[] = [];
    const n = 220;
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const p = c.getPointAt(u);
      const r = c.getTangentAt(u).cross(up).normalize();
      // Smoothly flush pit entry/exit joins into main asphalt so pit exit never juts up at Sainte Devote!
      const endFade = Math.min(u * 6, (1 - u) * 6, 1);
      const yOff = withSkirt ? -0.025 + 0.055 * endFade : 0.015 + 0.025 * endFade;
      for (const a of [left, right]) {
        vertices.push(p.x + r.x * a, p.y + yOff, p.z + r.z * a);
        uv.push(a / 10, i / 5);
      }
      if (i < n) {
        const a = i * 2;
        indices.push(a, a + 1, a + 3, a, a + 3, a + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, pitAsphaltMat);
    m.name = name;
    group.add(m);

    if (withSkirt) {
      // Grounded stone retaining apron under pit exit ramp so it NEVER floats in mid-air at Sainte Devote!
      for (const sideEdge of [left, right]) {
        const sv: number[] = [];
        const si: number[] = [];
        for (let i = 0; i <= 80; i++) {
          const u = i / 80;
          const p = c.getPointAt(u);
          const r = c.getTangentAt(u).cross(up).normalize();
          const ex = p.x + r.x * sideEdge;
          const ez = p.z + r.z * sideEdge;
          const hy = Math.min(p.y - 0.5, fastHillY(ex, ez) - 2.0);
          sv.push(ex, p.y + 0.01, ez, ex, hy, ez);
          if (i < 80) {
            const a = i * 2;
            if (sideEdge > 0) si.push(a, a + 1, a + 3, a, a + 3, a + 2);
            else si.push(a, a + 3, a + 1, a, a + 2, a + 3);
          }
        }
        const sg = new THREE.BufferGeometry();
        sg.setAttribute('position', new THREE.Float32BufferAttribute(sv, 3));
        sg.setIndex(si);
        sg.computeVertexNormals();
        const sm = new THREE.Mesh(sg, retainingMat);
        sm.name = 'monaco_retaining';
        group.add(sm);
      }
    }
  };
  pitRibbon(pit, -4.4, 3.0, 'monaco_pit_lane', false);
  pitRibbon(exit, -1.9, 1.9, 'monaco_pit_lane', true);

  const pitSamples = [
    ...Array.from({ length: 151 }, (_, i) => pit.getPointAt(i / 150)),
    ...Array.from({ length: 41 }, (_, i) => exit.getPointAt(i / 40)),
  ];
  const pitClear = (x: number, z: number, margin: number) =>
    pitSamples.every((p) => (x - p.x) ** 2 + (z - p.z) ** 2 >= (margin + 7) ** 2);

  // ---- MULTI-TIER MONACO F1 PIT BUILDING & PADDOCK CLUB (OSM way 1029383901)
  const teamBoxes: Record<string, number> = {};
  for (let i = 0; i < DEFAULT_GARAGE_TEAMS.length; i++) {
    teamBoxes[DEFAULT_GARAGE_TEAMS[i].code] = wrap(0.981 + i * 0.0056);
  }
  // Ground garage tier (clean white plaster), panoramic glass Paddock Club level, crisp red ACM trim & sleek WHITE roof!
  polygon('monaco_pit_building', MONACO_OSM.garage, 4.5, whiteMat, 4.2);
  polygon('monaco_pit_building', MONACO_OSM.garage, 8.7, glassMat, 3.1);
  polygon('monaco_pit_building_roof', MONACO_OSM.garage, 11.8, redMat, 0.45);
  polygon('monaco_pit_building_roof', MONACO_OSM.garage, 12.25, whiteMat, 0.65);

  // 11 Illuminated Team Garage Bays & Overhead Signs along the harbor-facing pit wall of MONACO_OSM.garage!
  const pitPtTmp = new THREE.Vector3();
  const pitTanTmp = new THREE.Vector3();
  const upVec = new THREE.Vector3(0, 1, 0);
  DEFAULT_GARAGE_TEAMS.forEach((tm) => {
    const bt = teamBoxes[tm.code];
    pitFrame(bt, pitPtTmp, pitTanTmp);
    pitTanTmp.normalize();
    const pitRight = new THREE.Vector3().crossVectors(pitTanTmp, upVec).normalize();
    // Garages sit on LEFT (-pitRight) of the pit fast lane, flush on the East facade of monaco_pit_building
    const gx = pitPtTmp.x - pitRight.x * 5.6;
    const gz = pitPtTmp.z - pitRight.z * 5.6;
    // Verify strictly clear of both pit fast/box corridor and main track!
    if (clearance.clearanceAt(gx, gz) < 1.2) return;
    if (pitSamples.some((p) => Math.hypot(p.x - gx, p.z - gz) < 4.0)) return;
    const gBay = new THREE.Group();
    gBay.name = 'monaco_pit_building';
    gBay.position.set(gx, 4.5, gz);
    gBay.rotation.y = Math.atan2(pitTanTmp.x, pitTanTmp.z);
    // Local -X faces +pitRight (toward the pit lane & harbor!)
    const opening = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.9, 9.2), darkMat);
    opening.position.set(0, 1.45, 0);
    opening.name = 'monaco_pit_building';
    const colMat = new THREE.MeshBasicMaterial({ color: tm.color });
    const topStrip = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.32, 9.8), colMat);
    topStrip.position.set(-0.08, 3.05, 0);
    topStrip.name = 'monaco_pit_building';
    const signTex = makeTeamSignTexture(tm.code, tm.fullName, tm.color);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 1.75), new THREE.MeshBasicMaterial({ map: signTex }));
    sign.rotation.y = -Math.PI / 2;
    sign.position.set(-0.32, 4.1, 0);
    sign.name = 'monaco_pit_building';
    gBay.add(opening, topStrip, sign);
    group.add(gBay);
  });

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
  const gBeam = new THREE.Mesh(new THREE.BoxGeometry(gHalfSpan * 2 + 1.2, 1.35, 1.6), darkMat);
  gBeam.position.y = 7.2;
  const gTopRed = new THREE.Mesh(new THREE.BoxGeometry(gHalfSpan * 2 + 1.4, 0.3, 1.75), redMat);
  gTopRed.position.y = 7.98;
  const gBotWhite = new THREE.Mesh(new THREE.BoxGeometry(gHalfSpan * 2 + 1.4, 0.2, 1.7), whiteMat);
  gBotWhite.position.y = 6.48;
  const gBannerTex = makeBannerTexture('MONACO GP · MONTE CARLO', '#d11f2a', '#ffffff', '#f8fafc');
  const gSignF = new THREE.Mesh(new THREE.PlaneGeometry(11.8, 1.45), new THREE.MeshBasicMaterial({ map: gBannerTex }));
  gSignF.position.set(0, 7.2, 0.86);
  const gSignB = new THREE.Mesh(new THREE.PlaneGeometry(11.8, 1.45), new THREE.MeshBasicMaterial({ map: gBannerTex }));
  gSignB.position.set(0, 7.2, -0.86);
  gSignB.rotation.y = Math.PI;
  const gPostL = new THREE.Mesh(new THREE.BoxGeometry(0.75, 8.2, 0.9), steelMat);
  gPostL.position.set(gHalfSpan + 0.3, 4.1, 0);
  const gPostR = new THREE.Mesh(new THREE.BoxGeometry(0.75, 8.2, 0.9), steelMat);
  gPostR.position.set(-(gHalfSpan + 0.3), 4.1, 0);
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
  addRibbon('monaco_tunnel_roof', tunnelMat, (t) => -hw(t) - 1.2, (t) => hw(t) + 1.2, () => 6.0, undefined, skipTunnel, 500);
  // Thick architectural terrace deck on top of tunnel (supports gardens/apartments above Louis II Tunnel)
  addRibbon('monaco_tunnel_roof', tunnelRoofTopMat, (t) => -hw(t) - 2.6, (t) => hw(t) + 2.6, () => 7.4, undefined, skipTunnel, 400);
  // Solid hillside inner wall (LEFT = -1) & sea-side gallery parapet + arched colonnade (RIGHT = +1)
  addRibbon('monaco_tunnel_wall', tunnelMat, (t) => -(hw(t) + 1.15), (t) => -(hw(t) + 1.25), () => 0.0, () => 7.4, skipTunnel, 500);
  addRibbon('monaco_tunnel_wall', tunnelMat, (t) => hw(t) + 1.1, (t) => hw(t) + 1.25, () => 0.0, () => 2.2, skipTunnel, 400);
  addRibbon('monaco_tunnel_wall', tunnelMat, (t) => hw(t) + 1.1, (t) => hw(t) + 1.25, () => 5.6, () => 7.4, skipTunnel, 400);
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
  const barSteps = 540;
  const barBaseGeo = new THREE.BoxGeometry(0.36, 0.96, 6.2);
  const barCapGeo = new THREE.BoxGeometry(0.40, 0.24, 6.2);
  const barArmco = new THREE.InstancedMesh(barBaseGeo, armcoMat, barSteps * 2);
  const barRed = new THREE.InstancedMesh(barCapGeo, redMat, barSteps);
  const barWhite = new THREE.InstancedMesh(barCapGeo, whiteMat, barSteps);
  let armCount = 0;
  let bRedCount = 0;
  let bWhiteCount = 0;
  const framesBar = getFrames(barSteps);
  for (let i = 0; i < barSteps; i++) {
    const t = i / barSteps;
    if (t >= 0.490 && t <= 0.627) continue; // Tunnel has its own walls
    const f = framesBar[i];
    const ang = Math.atan2(f.tan.x, f.tan.z);
    for (const side of [-1, 1] as const) {
      if (side === 1 && inPitAccess(t)) continue;
      const lat = side * (hw(t) + MONACO_KERB_WIDTH + 0.72);
      const bx = f.pos.x + f.right.x * lat;
      const bz = f.pos.z + f.right.z * lat;
      if (
        !pitClear(bx, bz, 0.4) ||
        Math.min(
          clearance.clearanceAt(bx + f.tan.x * 3.2, bz + f.tan.z * 3.2),
          clearance.clearanceAt(bx - f.tan.x * 3.2, bz - f.tan.z * 3.2),
          clearance.clearanceAt(bx, bz),
        ) < 0.65
      )
        continue;
      dummy.position.set(bx, f.pos.y + 0.48, bz);
      dummy.rotation.set(0, ang, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      barArmco.setMatrixAt(armCount++, dummy.matrix);

      dummy.position.set(bx, f.pos.y + 1.06, bz);
      dummy.updateMatrix();
      if ((i + (side > 0 ? 1 : 0)) % 2 === 0) {
        if (bRedCount < barSteps) barRed.setMatrixAt(bRedCount++, dummy.matrix);
      } else {
        if (bWhiteCount < barSteps) barWhite.setMatrixAt(bWhiteCount++, dummy.matrix);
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
    for (const dx of [-13.5, 13.5]) {
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 5.0, 4.5, 12), creamMat);
      drum.position.set(dx, 15.5, 2.5);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(4.8, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), verdigrisDomeMat);
      dome.position.set(dx, 17.6, 2.5);
      const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.35, 3.2, 6), verdigrisDomeMat);
      finial.position.set(dx, 23.0, 2.5);
      cas.add(drum, dome, finial);
    }
    // Grand entrance portico columns & golden lit arch windows facing Casino Square (+Z local)
    const portico = new THREE.Mesh(new THREE.BoxGeometry(14, 1.2, 5.2), whiteMat);
    portico.position.set(0, 6.2, 13.0);
    for (let k = -2; k <= 2; k++) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 6.2, 8), whiteMat);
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
  const rivieraTints = [0xf7eedc, 0xf2dac2, 0xfaf4e8, 0xe8d5c0, 0xefd0b8, 0xe2e8ee];
  for (const [rx, rz, w, d, h] of MONACO_OSM.buildings) {
    const x = rx * 1.005;
    const z = rz * 1.005;
    const radius = Math.hypot(w, d) * 0.5;
    if (!onLand(x, z) || !pitClear(x, z, radius) || clearance.clearanceAt(x, z) < radius + 2.2) continue;
    const y = fastHillY(x, z) - 2.0;
    const bh = h + 2.0;
    dummy.position.set(x, y + bh * 0.5, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(w, bh, d);
    dummy.updateMatrix();
    buildings.setMatrixAt(bc, dummy.matrix);
    buildings.setColorAt(bc, new THREE.Color(rivieraTints[bc % rivieraTints.length]));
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
  for (const [tx, tz, tw, td, th] of highRiseSpecs) {
    if (!onLand(tx, tz) || clearance.clearanceAt(tx, tz) < 35) continue;
    const ty = fastHillY(tx, tz) - 4.0;
    dummy.position.set(tx, ty + th * 0.5, tz);
    dummy.rotation.set(0, 0.25, 0);
    dummy.scale.set(tw, th, td);
    dummy.updateMatrix();
    towers.setMatrixAt(tc, dummy.matrix);
    towers.setColorAt(tc, new THREE.Color(tc % 2 === 0 ? 0xeef4f8 : 0xf4ece0));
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

  validYachts.forEach((yt, idx) => {
    const sy = GROUND_Y + 0.1;
    dummy.position.set(yt.x, sy, yt.z);
    dummy.rotation.set(0, yt.yaw, 0);
    dummy.scale.set(yt.beam, yt.h * 0.52, yt.len);
    dummy.updateMatrix();
    yHulls.setMatrixAt(idx, dummy.matrix);

    const sinY = Math.sin(yt.yaw);
    const cosY = Math.cos(yt.yaw);
    // Superstructure slightly forward of stern
    dummy.position.set(yt.x + sinY * yt.len * 0.04, sy + yt.h * 0.78, yt.z + cosY * yt.len * 0.04);
    dummy.scale.set(yt.beam, yt.h * 0.68, yt.len);
    dummy.updateMatrix();
    yCabins.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(yt.x + sinY * yt.len * 0.06, sy + yt.h * 0.84, yt.z + cosY * yt.len * 0.06);
    dummy.updateMatrix();
    yGlass.setMatrixAt(idx, dummy.matrix);

    // Warm teak aft deck
    dummy.position.set(yt.x - sinY * yt.len * 0.28, sy + yt.h * 0.54, yt.z - cosY * yt.len * 0.28);
    dummy.scale.set(yt.beam, 1.0, yt.len);
    dummy.updateMatrix();
    yDecks.setMatrixAt(idx, dummy.matrix);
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

  // Curated Date Palms lining Casino Square, Jardins du Casino, Boulingrins & Port Hercule promenade!
  for (let seed = 11; (palmCount < maxPalms || pineCount < maxPines) && seed < 14000; seed++) {
    const rx = Math.sin(seed * 37.913) * 43758.5453;
    const rz = Math.sin(seed * 19.477) * 19341.1234;
    const u = rx - Math.floor(rx);
    const v = rz - Math.floor(rz);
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
      dummy.position.set(x, ty + 3.2 * sc, z);
      dummy.rotation.set(0, seed * 0.6, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      palmTrunks.setMatrixAt(palmCount, dummy.matrix);
      dummy.position.set(x, ty + 6.4 * sc, z);
      dummy.updateMatrix();
      palmLeaves.setMatrixAt(palmCount, dummy.matrix);
      palmCount++;
    } else if (pineCount < maxPines) {
      dummy.position.set(x, ty + 4.0 * sc, z);
      dummy.rotation.set(0, seed * 0.4, 0);
      dummy.scale.set(sc * 1.15, sc * 1.1, sc * 1.15);
      dummy.updateMatrix();
      pineCanopies.setMatrixAt(pineCount, dummy.matrix);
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
