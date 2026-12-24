import * as THREE from 'three';
import { createTrackClearanceHelper } from './trackShared';
import {
  MELBOURNE_HALF_WIDTH,
  MELBOURNE_KERB_WIDTH,
  MELBOURNE_SPEED_BINS,
  buildMelbourneTrackProfile,
} from '../sim/melbourneGeometry';
import type { BahrainTrack, BroadcastCam } from './bahrainTrack';

/**
 * Real 1:1 Albert Park Circuit (Melbourne, Australian GP layout, 5,278 m, clockwise, 14 turns).
 * Built with lightweight shared materials, InstancedMesh props (eucalyptus parkland, barriers,
 * twilight floodlights, spectators, city skyline), Albert Park Lake + island, 2-story Pit &
 * Paddock complex with 11 team garages, 6 green-and-gold grandstands (Main, Fangio, Brabham,
 * Clark, Waite, Prost) and gentle parkland elevation (+-1.35 m, flat terrain around the lake).
 */
const HALF_WIDTH = MELBOURNE_HALF_WIDTH; // 13 m wide asphalt (white line to white line)
const LINE_WIDTH = 0.3;
const KERB_WIDTH = MELBOURNE_KERB_WIDTH;
const APRON_WIDTH = 9.5;
const SKIRT_WIDTH = 36;
const GROUND_Y = -1.2;
const SAMPLES = 1500;
const SF_T = 0.06;
// Real pit lane (OSM relation 280443 pit_lane way): entry after T14 (Prost) -> exit before T1.
const PIT_LANE_START_T = 0.957;
const PIT_LANE_END_T = 0.094;
const PIT_INNER_LAT = 13.4;
const PIT_OUTER_LAT = 26.4;
/** True when `t` falls inside the pit-lane complex (handles wrap across S/F at t = 0). */
const inPitLaneZone = (t: number) => t >= PIT_LANE_START_T || t <= PIT_LANE_END_T;

// Albert Park Lake (inside the circuit loop, local track metres after bbox centring).
// Sized so the shoreline keeps >=22 m clearance from the Lakeside Drive centreline (t ~ 0.62).
const LAKE_X = -280;
const LAKE_Z = -310;
const LAKE_MAJOR = 290;
const LAKE_MINOR = 140;
const LAKE_YAW = 0.66; // long axis runs NW -> SE (x -> SE in XZ) like the real lake beside Lakeside Drive
const LAKE_Y = GROUND_Y + 0.1;

// ---------------------------------------------------------------- Procedural Crisp Mobile Textures
function canvasTex(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeAsphaltTexture() {
  return canvasTex(512, 512, (ctx) => {
    // Freshly resurfaced (2022) smooth Melbourne tarmac: dark blue-grey with rubbered groove
    ctx.fillStyle = '#30353e';
    ctx.fillRect(0, 0, 512, 512);
    const g = ctx.createLinearGradient(0, 0, 512, 0);
    g.addColorStop(0.0, 'rgba(255,255,255,0.03)');
    g.addColorStop(0.2, 'rgba(0,0,0,0.10)');
    g.addColorStop(0.38, 'rgba(0,0,0,0.30)');
    g.addColorStop(0.5, 'rgba(0,0,0,0.16)');
    g.addColorStop(0.62, 'rgba(0,0,0,0.30)');
    g.addColorStop(0.8, 'rgba(0,0,0,0.10)');
    g.addColorStop(1.0, 'rgba(255,255,255,0.03)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(255, 0, 2, 512);
    for (let i = 0; i < 14000; i++) {
      const x = (i * 197 + ((i * 23) % 11)) % 512;
      const y = (i * 113 + ((i * 17) % 9)) % 512;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.10)';
      ctx.fillRect(x, y, 1 + (i % 2), 1 + ((i >> 1) % 2));
    }
  });
}

function makeKerbTexture() {
  const tex = canvasTex(64, 128, (ctx) => {
    // Classic red & white serrated apex kerbs (Albert Park T3/T11/T13 punishing kerbs)
    ctx.fillStyle = '#d81e28';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#f5f6f8';
    ctx.fillRect(0, 64, 64, 64);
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
    ctx.fillStyle = 'rgba(18,20,26,0.18)';
    ctx.fillRect(36, 18, 18, 34);
    ctx.fillRect(32, 74, 20, 38);
  });
  return tex;
}

function makeRunoffTexture() {
  return canvasTex(128, 64, (ctx) => {
    // Albert Park run-off: service grey -> white line -> green/gold Australian stripe ->
    // bright parkland turf -> sandy gravel edge (temporary street-circuit build)
    ctx.fillStyle = '#5a6068';
    ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = '#c9ced6';
    ctx.fillRect(0, 0, 26, 64);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(26, 0, 6, 64);
    ctx.fillStyle = '#00843d'; // Australian green
    ctx.fillRect(32, 0, 10, 64);
    ctx.fillStyle = '#facc15'; // wattle gold
    ctx.fillRect(42, 0, 10, 64);
    ctx.fillStyle = '#00843d';
    ctx.fillRect(52, 0, 8, 64);
    ctx.fillStyle = '#4d8f3c'; // parkland turf
    ctx.fillRect(60, 0, 44, 64);
    ctx.fillStyle = '#c2a878'; // gravel / sand lip
    ctx.fillRect(104, 0, 24, 64);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    for (let y = -32; y < 96; y += 16) {
      ctx.beginPath();
      ctx.moveTo(2, y);
      ctx.lineTo(24, y + 14);
      ctx.lineTo(24, y + 20);
      ctx.lineTo(2, y + 6);
      ctx.closePath();
      ctx.fill();
    }
    for (let i = 0; i < 300; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.12)' : 'rgba(80,70,40,0.12)';
      ctx.fillRect(104 + ((i * 37) % 24), (i * 53) % 64, 1, 1);
    }
  });
}

function makeGrassTexture() {
  return canvasTex(512, 512, (ctx) => {
    // Lush Albert Park parkland turf with mowing stripes
    ctx.fillStyle = '#3e7c36';
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 64) {
      ctx.fillStyle = y % 128 === 0 ? 'rgba(130,200,90,0.15)' : 'rgba(20,60,20,0.15)';
      ctx.fillRect(0, y, 512, 32);
    }
    for (let i = 0; i < 12000; i++) {
      const x = (i * 197 + ((i * 29) % 13)) % 512;
      const y = (i * 113 + ((i * 19) % 17)) % 512;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(155,210,95,0.12)' : 'rgba(20,55,20,0.14)';
      ctx.fillRect(x, y, 1 + (i % 2), 1);
    }
    for (let i = 0; i < 70; i++) {
      const x = (i * 149) % 512;
      const y = (i * 233) % 512;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(250,220,90,0.5)' : 'rgba(255,255,255,0.45)';
      ctx.fillRect(x, y, 2, 2);
    }
  });
}

function makeCheckeredLineTexture() {
  return canvasTex(128, 32, (ctx) => {
    const sq = 8;
    for (let y = 0; y < 32; y += sq) {
      for (let x = 0; x < 128; x += sq) {
        ctx.fillStyle = (x / sq + y / sq) % 2 === 0 ? '#f8fafc' : '#111622';
        ctx.fillRect(x, y, sq, sq);
      }
    }
  });
}

function makeCrowdTexture() {
  const tex = canvasTex(256, 128, (ctx) => {
    ctx.fillStyle = '#1f293b';
    ctx.fillRect(0, 0, 256, 128);
    const colors = ['#00843d', '#facc15', '#f8fafc', '#e11d48', '#2563eb', '#f97316', '#10b981', '#ec4899'];
    for (let y = 3; y < 124; y += 6) {
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(0, y + 3, 256, 2);
      for (let x = 2; x < 252; x += 5) {
        if ((x * 13 + y * 7) % 10 < 8) {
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

function makeTeamSignTexture(code: string, fullName: string, hexColor: number) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const col = `#${hexColor.toString(16).padStart(6, '0')}`;
  ctx.fillStyle = '#0d121d';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = col;
  ctx.fillRect(0, 0, 256, 10);
  ctx.fillRect(0, 56, 256, 8);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 24px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(fullName, 128, 33);
  ctx.fillStyle = col;
  ctx.font = '900 13px Inter, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(code, 10, 33);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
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
  ctx.fillText(text, 256, 48);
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
  ctx.fillStyle = '#d81e28';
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

// ---------------------------------------------------------------- Green & Gold Albert Park Grandstands
function createMelbourneGrandstand(
  width: number,
  depth: number,
  height: number,
  crowdMat: THREE.Material,
  sharedMats: {
    concrete: THREE.Material;
    roof: THREE.Material;
    steel: THREE.Material;
    glass: THREE.Material;
    accentGreen: THREE.Material;
    accentGold: THREE.Material;
  },
  isMainStand = false,
) {
  const stand = new THREE.Group();

  // Lower concrete concourse & seating bowl
  const base = new THREE.Mesh(new THREE.BoxGeometry(width, height * 0.34, depth), sharedMats.concrete);
  base.position.set(0, height * 0.17, 0);
  stand.add(base);

  // Australian green & gold fascia lip along the trackside front
  const frontFascia = new THREE.Mesh(new THREE.BoxGeometry(width + 0.4, 1.35, 0.7), sharedMats.accentGreen);
  frontFascia.position.set(0, height * 0.34, depth * 0.5);
  stand.add(frontFascia);
  const goldLip = new THREE.Mesh(new THREE.BoxGeometry(width + 0.5, 0.35, 0.85), sharedMats.accentGold);
  goldLip.position.set(0, height * 0.34 + 0.85, depth * 0.5);
  stand.add(goldLip);

  // Tiered spectator slope
  const slopeLen = Math.hypot(depth * 0.92, height * 0.64);
  const crowdPlane = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.96, slopeLen), crowdMat);
  crowdPlane.position.set(0, height * 0.56, 0.3);
  crowdPlane.rotation.x = -Math.atan2(depth * 0.92, height * 0.64) + 0.08;
  stand.add(crowdPlane);

  // Back wall
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(width, height, 1.8), sharedMats.concrete);
  backWall.position.set(0, height * 0.5, -depth * 0.48);
  stand.add(backWall);

  if (isMainStand) {
    // VIP glass hospitality gallery
    const vipGlass = new THREE.Mesh(new THREE.BoxGeometry(width * 0.94, 3.2, 2.2), sharedMats.glass);
    vipGlass.position.set(0, height * 0.88, -depth * 0.32);
    stand.add(vipGlass);
  }

  // Cantilevered white roof panels on tall steel columns, green/gold fascia trim
  const bayCount = Math.max(3, Math.round(width / 28));
  const bayW = (width + 6) / bayCount;
  for (let b = 0; b < bayCount; b++) {
    const bx = -width / 2 - 3 + (b + 0.5) * bayW;
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(bayW * 1.02, 0.42, depth * 1.35), sharedMats.roof);
    canopy.position.set(bx, height + 3.1, 2.4);
    canopy.rotation.x = -0.16;
    stand.add(canopy);

    const fascia = new THREE.Mesh(new THREE.BoxGeometry(bayW * 1.04, 0.85, 0.42), sharedMats.accentGreen);
    fascia.position.set(bx, height + 2.35, depth * 0.675 + 2.4);
    stand.add(fascia);
    const fasciaGold = new THREE.Mesh(new THREE.BoxGeometry(bayW * 1.05, 0.2, 0.5), sharedMats.accentGold);
    fasciaGold.position.set(bx, height + 1.83, depth * 0.675 + 2.4);
    stand.add(fasciaGold);

    const column = new THREE.Mesh(new THREE.BoxGeometry(0.55, height * 0.65, 0.55), sharedMats.steel);
    column.position.set(bx, height * 0.68, -depth * 0.34);
    stand.add(column);

    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, depth * 0.68), sharedMats.steel);
    mast.position.set(bx, height + 2.55, 0.4);
    mast.rotation.x = -0.16;
    stand.add(mast);
  }

  return stand;
}

/** Albert Park landmark sign: navy/gold "ALBERT PARK · MELBOURNE" board with a golden ring. */
function createMelbourneSign(): THREE.Group {
  const g = new THREE.Group();
  const panel = new THREE.Mesh(
    new THREE.BoxGeometry(52, 16, 1.2),
    new THREE.MeshBasicMaterial({ map: makeBannerTexture('ALBERT PARK · MELBOURNE', '#0b2b57', '#ffffff', '#facc15') }),
  );
  panel.position.set(0, 14, 0);
  g.add(panel);
  const goldMat = new THREE.MeshLambertMaterial({ color: 0xfacc15 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(5.2, 0.7, 8, 22), goldMat);
  ring.position.set(-31, 16, 0.8);
  g.add(ring);
  const steel = new THREE.MeshLambertMaterial({ color: 0x64748b });
  for (const sx of [-18, 18]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(1.6, 16, 1.6), steel);
    leg.position.set(sx, 7, -0.6);
    g.add(leg);
  }
  return g;
}

/** Local-frame lake membership test (ellipse, used to keep trees/stands out of the water). */
function lakeEllipseDist(x: number, z: number) {
  const dx = x - LAKE_X;
  const dz = z - LAKE_Z;
  const c = Math.cos(LAKE_YAW);
  const s = Math.sin(LAKE_YAW);
  const lx = dx * c + dz * s;
  const lz = -dx * s + dz * c;
  return Math.hypot(lx / (LAKE_MAJOR * 1.06), lz / (LAKE_MINOR * 1.1));
}

/**
 * Real 1:1 Albert Park Circuit (Melbourne, Australian GP layout, 5,278 m, clockwise, 14 turns).
 * Parkland identity: bright turf, Albert Park Lake + island inside the loop, eucalyptus groves,
 * green/gold run-off stripes & grandstand trims, Melbourne CBD skyline on the northern horizon.
 */
export function createMelbourneTrack(): BahrainTrack {
  const group = new THREE.Group();

  const profile = buildMelbourneTrackProfile();
  const { curve, length, curvatureProfile, getTargetSpeedKmh: speedAt, getCurvatureAt, getIdealLaneAt } = profile;
  const SPEED_BINS = MELBOURNE_SPEED_BINS;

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

  // ---- Albert Park Parkland Floor (world-space UVs, tile = 30 m)
  const grassTex = makeGrassTexture();
  const grassMat = new THREE.MeshLambertMaterial({ map: grassTex });
  const groundGeo = new THREE.PlaneGeometry(3600, 3600, 1, 1);
  groundGeo.rotateX(-Math.PI / 2);
  const gUv = groundGeo.attributes.uv as THREE.BufferAttribute;
  const gPos = groundGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < gUv.count; i++) gUv.setXY(i, gPos.getX(i) / 30, gPos.getZ(i) / 30);
  const ground = new THREE.Mesh(groundGeo, grassMat);
  ground.position.y = GROUND_Y;
  group.add(ground);

  const up = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3();
  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();

  // ---- Albert Park Lake (stylized 5-lobe water body inside the circuit loop + grassy island)
  {
    const waterMat = new THREE.MeshPhongMaterial({
      color: 0x2f7ea8,
      specular: new THREE.Color(0xa5dcff),
      shininess: 110,
      side: THREE.DoubleSide,
    });
    const lakePos: number[] = [LAKE_X, LAKE_Y, LAKE_Z];
    const lakeIdx: number[] = [];
    const NL = 84;
    const c = Math.cos(LAKE_YAW);
    const s = Math.sin(LAKE_YAW);
    for (let k = 0; k < NL; k++) {
      const a = (k / NL) * Math.PI * 2;
      const wobble = 1 + 0.11 * Math.sin(3 * a + 0.7) + 0.06 * Math.cos(5 * a + 1.3);
      const lx = Math.cos(a) * LAKE_MAJOR * wobble;
      const lz = Math.sin(a) * LAKE_MINOR * wobble;
      const wx = LAKE_X + lx * c - lz * s;
      const wz = LAKE_Z + lx * s + lz * c;
      lakePos.push(wx, LAKE_Y, wz);
      if (k < NL - 1) lakeIdx.push(0, k + 2, k + 1);
      else lakeIdx.push(0, 1, NL);
    }
    const lakeGeo = new THREE.BufferGeometry();
    lakeGeo.setAttribute('position', new THREE.Float32BufferAttribute(lakePos, 3));
    lakeGeo.setIndex(lakeIdx);
    const flatUpNormals = (n: number) => {
      const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) arr[i * 3 + 1] = 1;
      return arr;
    };
    lakeGeo.setAttribute('normal', new THREE.Float32BufferAttribute(flatUpNormals(lakePos.length / 3), 3));
    group.add(new THREE.Mesh(lakeGeo, waterMat));

    // Grassy island in the middle of the lake (like the real Albert Park Lake island)
    const islPos: number[] = [LAKE_X + 26, LAKE_Y + 0.03, LAKE_Z + 22];
    const islIdx: number[] = [];
    const NI = 36;
    for (let k = 0; k < NI; k++) {
      const a = (k / NI) * Math.PI * 2;
      const wob = 1 + 0.16 * Math.sin(2 * a + 0.4) + 0.08 * Math.cos(4 * a);
      const lx = Math.cos(a) * 62 * wob;
      const lz = Math.sin(a) * 38 * wob;
      islPos.push(LAKE_X + 26 + lx * c - lz * s, LAKE_Y + 0.03, LAKE_Z + 22 + lx * s + lz * c);
      if (k < NI - 1) islIdx.push(0, k + 2, k + 1);
      else islIdx.push(0, 1, NI);
    }
    const islGeo = new THREE.BufferGeometry();
    islGeo.setAttribute('position', new THREE.Float32BufferAttribute(islPos, 3));
    islGeo.setIndex(islIdx);
    islGeo.setAttribute('normal', new THREE.Float32BufferAttribute(flatUpNormals(islPos.length / 3), 3));
    group.add(new THREE.Mesh(islGeo, new THREE.MeshLambertMaterial({ color: 0x3f7a33, side: THREE.DoubleSide })));
  }

  // ---- Melbourne CBD & St Kilda Road skyline (low-poly instanced towers on the northern horizon)
  {
    const CBD_COUNT = 64;
    const towers = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshLambertMaterial(),
      CBD_COUNT,
    );
    const towerPalette = [0x9fb3c8, 0xb7c4d3, 0xd8cdb8, 0x7f95ad, 0xc9d4e0, 0x88a0b8].map((v) => new THREE.Color(v));
    const dummy = new THREE.Object3D();
    let seed = 512;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < CBD_COUNT; i++) {
      let x: number;
      let z: number;
      if (i < 42) {
        // CBD cluster north / north-west beyond Albert Road
        x = -1050 + rnd() * 1750;
        z = -1420 - rnd() * 520;
      } else {
        // St Kilda Road apartment corridor east of the park
        x = 1130 + rnd() * 330;
        z = -700 + rnd() * 1100;
      }
      const w = 20 + rnd() * 28;
      const d = 20 + rnd() * 28;
      const h = 44 + rnd() * rnd() * 150;
      dummy.position.set(x, GROUND_Y + h / 2, z);
      dummy.scale.set(w, h, d);
      dummy.rotation.set(0, rnd() * 0.5, 0);
      dummy.updateMatrix();
      towers.setMatrixAt(i, dummy.matrix);
      towers.setColorAt(i, towerPalette[i % towerPalette.length]);
    }
    towers.instanceMatrix.needsUpdate = true;
    if (towers.instanceColor) towers.instanceColor.needsUpdate = true;
    group.add(towers);
  }

  // ---- Track Ribbons (1500 segments for silky-smooth corners)
  const road = { pos: [] as number[], uv: [] as number[], idx: [] as number[] };
  const line = { pos: [] as number[], idx: [] as number[] };
  const kerb = { pos: [] as number[], uv: [] as number[], idx: [] as number[] };
  const apron = { pos: [] as number[], uv: [] as number[], idx: [] as number[] };
  const skirt = { pos: [] as number[], uv: [] as number[], idx: [] as number[] };
  const minimapPoints: { x: number; z: number }[] = [];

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

    // Albert Park painted run-off apron (Lout, Lin, Rin, Rout).
    // Around the pit complex the inside apron stops at the pit wall and the elevation-following
    // pit-lane ribbon takes over, so the surface never floats above the main straight.
    const ao = HALF_WIDTH + KERB_WIDTH;
    const pitZone = inPitLaneZone(t);
    const innerApronEdge = pitZone ? PIT_INNER_LAT : ao + APRON_WIDTH;
    at(-ao - APRON_WIDTH, 0.04, apron.pos);
    at(-ao, 0.04, apron.pos);
    at(ao, 0.04, apron.pos);
    at(innerApronEdge, 0.04, apron.pos);
    const av = dist / 12;
    apron.uv.push(1, av, 0, av, 0, av, 1, av);

    // terrain skirt from apron edge down to the parkland floor
    const soOuter = ao + APRON_WIDTH;
    const soInner = pitZone ? PIT_OUTER_LAT + 0.25 : soOuter;
    const pushSkirt = (off: number, y: number) => {
      const x = pt.x + side.x * off;
      const z = pt.z + side.z * off;
      skirt.pos.push(x, y, z);
      skirt.uv.push(x / 30, z / 30);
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
      // Kerbs selectively on corners/braking zones/apexes/exits (real Albert Park style)
      if (speedAt(t) < 285) {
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

  group.add(makeMesh(skirt.pos, skirt.idx, new THREE.MeshLambertMaterial({ map: grassTex, side: THREE.DoubleSide }), skirt.uv));
  group.add(
    makeMesh(apron.pos, apron.idx, new THREE.MeshLambertMaterial({ map: makeRunoffTexture(), side: THREE.DoubleSide }), apron.uv),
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

  // ---- Main Straight, Pit Complex & Paddock Landmarks (1:1 Albert Park Layout)
  const sfPt = curve.getPointAt(SF_T);
  const sfTan = curve.getTangentAt(SF_T).normalize();
  const sfSide = new THREE.Vector3().crossVectors(sfTan, up).normalize();
  const sfYaw = Math.atan2(sfTan.x, sfTan.z);

  const placeAlong = (obj: THREE.Object3D, lateral: number, along: number, y: number) => {
    obj.position.set(
      sfPt.x + sfSide.x * lateral + sfTan.x * along,
      y,
      sfPt.z + sfSide.z * lateral + sfTan.z * along,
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

  // Albert Park pit lane sits on the INSIDE (right-hand side towards T1): positive lateral offsets.
  const FAST_LANE_OFFSET = 16.8;
  const BOX_LANE_OFFSET = 22.2;
  const PIT_ENTRY_T = 0.978;
  const WALL_START_T = 0.018;
  const WALL_END_T = 0.092;
  const PIT_EXIT_T = 0.100;

  const pitAsphaltMat = new THREE.MeshPhongMaterial({
    color: 0x30353f,
    specular: new THREE.Color(0x141b28),
    shininess: 16,
    side: THREE.DoubleSide,
  });

  /**
   * Builds a horizontal surface ribbon that follows the curve's real elevation between tA..tB.
   * `latAt(u)` returns the [innerLat, outerLat] lateral bounds at normalised span u (0..1).
   */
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

  /** Vertical wall ribbon that follows the curve's elevation (base = pt.y + baseOff). */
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

  // Elevation-following Pit Lane asphalt ribbon (tapers in from the track edge at entry & exit!)
  const PIT_TAPER_OPEN = 0.2;
  const PIT_TAPER_CLOSE = 0.86;
  buildTrackSurfaceRibbon(PIT_LANE_START_T, PIT_LANE_END_T, 56, pitAsphaltMat, 0.075, (u) => {
    const openU = u < PIT_TAPER_OPEN ? u / PIT_TAPER_OPEN : u > PIT_TAPER_CLOSE ? (1 - u) / (1 - PIT_TAPER_CLOSE) : 1;
    const ease = openU * openU * (3 - 2 * openU);
    return [
      THREE.MathUtils.lerp(HALF_WIDTH + 0.05, PIT_INNER_LAT, ease),
      THREE.MathUtils.lerp(HALF_WIDTH + 0.85, PIT_OUTER_LAT, ease),
    ];
  });

  // Fast-lane divider (between fast lane 16.8 m and working lane 22.2 m)
  buildTrackSurfaceRibbon(
    PIT_LANE_START_T + 0.02,
    PIT_LANE_END_T - 0.02,
    36,
    new THREE.MeshBasicMaterial({ color: 0xf1f5f9, side: THREE.DoubleSide }),
    0.086,
    () => [19.5, 19.72],
  );

  // Pit speed limit lines (transverse across the pit lane at entry & exit, 80 km/h limit at Albert Park)
  const pitLineMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide });
  buildTrackSurfaceRibbon(0.9650, 0.9653, 1, pitLineMat, 0.095, () => [13.5, 26.3]);
  buildTrackSurfaceRibbon(0.0906, 0.0909, 1, pitLineMat, 0.095, () => [13.5, 26.3]);

  // Sculpted Albert Park Pit Wall ribbon (hugs the elevation between pit entry and exit)
  const pitWallMat = new THREE.MeshLambertMaterial({ color: 0xe8edf4, side: THREE.DoubleSide });
  buildTrackWallRibbon(WALL_START_T, WALL_END_T, 13.8, 0.3, 0.02, 1.22, pitWallMat, 24);
  const pitWallStripeMat = new THREE.MeshBasicMaterial({ color: 0x00843d, side: THREE.DoubleSide });
  buildTrackWallRibbon(WALL_START_T, WALL_END_T, 13.8, 0.36, 0.97, 0.2, pitWallStripeMat, 24);
  const pitWallGoldMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide });
  buildTrackWallRibbon(WALL_START_T, WALL_END_T, 13.8, 0.36, 0.77, 0.1, pitWallGoldMat, 24);

  // Pit Wall Command Gantries (3 team command stands along the pit wall)
  const canopyMat = new THREE.MeshLambertMaterial({ color: 0x131926 });
  const screenMat = new THREE.MeshBasicMaterial({ color: 0x00d2ff });
  const steelMat = new THREE.MeshLambertMaterial({ color: 0x64748b });
  for (const standZ of [-160, -45, 75]) {
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 24), canopyMat);
    placeAlong(roof, 13.8, standZ, sfPt.y + 3.4);
    const screens = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, 20), screenMat);
    placeAlong(screens, 14.65, standZ, sfPt.y + 1.95);
    for (const dz of [-10, 0, 10]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.2, 0.22), steelMat);
      placeAlong(post, 13.8, standZ + dz, sfPt.y + 2.25);
    }
  }

  // ---- 2-Story Albert Park Pit Building, Paddock Club & Podium Overhang
  const pitStoneMat = new THREE.MeshLambertMaterial({ color: 0xdbe3ec });
  const pitDarkMat = new THREE.MeshLambertMaterial({ color: 0x1e2532 });
  const vipGlassMat = new THREE.MeshPhongMaterial({
    color: 0x16263f,
    specular: new THREE.Color(0x7dd3fc),
    shininess: 90,
  });
  const ausGreenMat = new THREE.MeshLambertMaterial({ color: 0x00843d });
  const ausGoldMat = new THREE.MeshLambertMaterial({ color: 0xfacc15 });
  const woodMat = new THREE.MeshLambertMaterial({ color: 0x8a5a33 });

  // Grounded concrete foundation plinth under pit building & paddock (strictly behind pit box lane!)
  const pitDrop = Math.max(0.5, sfPt.y - GROUND_Y + 0.5);
  const pitPlinth = new THREE.Mesh(new THREE.BoxGeometry(68, pitDrop + 0.4, 336), pitDarkMat);
  placeAlong(pitPlinth, 78.0, 0, sfPt.y - pitDrop * 0.5 + 0.05);

  // Ground floor garage block
  const pitBuildingLower = new THREE.Mesh(new THREE.BoxGeometry(15, 6.2, 310), pitStoneMat);
  placeAlong(pitBuildingLower, 34.0, 0, sfPt.y + 3.1);

  // Upper Paddock Club hospitality floor with panoramic dark-blue glass
  const pitUpperGlass = new THREE.Mesh(new THREE.BoxGeometry(13.8, 4.4, 300), vipGlassMat);
  placeAlong(pitUpperGlass, 34.5, 0, sfPt.y + 8.4);

  // Cantilevered Paddock Club roof slab + Australian green/gold trim
  const pitRoofSlab = new THREE.Mesh(new THREE.BoxGeometry(19.5, 0.9, 318), pitStoneMat);
  placeAlong(pitRoofSlab, 33.0, 0, sfPt.y + 11.0);
  const pitRoofBand = new THREE.Mesh(new THREE.BoxGeometry(20.0, 0.65, 318), ausGreenMat);
  placeAlong(pitRoofBand, 33.0, 0, sfPt.y + 11.65);
  const pitRoofGold = new THREE.Mesh(new THREE.BoxGeometry(20.1, 0.22, 318), ausGoldMat);
  placeAlong(pitRoofGold, 33.0, 0, sfPt.y + 12.08);

  // Rooftop MELBOURNE landmark sign facing the main straight
  const roofSign = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 3.4, 96),
    new THREE.MeshBasicMaterial({ map: makeBannerTexture('MELBOURNE · AUSTRALIAN GP 2026', '#0b2b57', '#ffffff', '#facc15') }),
  );
  placeAlong(roofSign, 30.5, 0, sfPt.y + 14.2);

  // Podium Balcony overhanging Start/Finish
  const podiumDeck = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.8, 22), pitDarkMat);
  placeAlong(podiumDeck, 24.8, 0, sfPt.y + 6.4);
  const podiumBack = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 3.8, 20),
    new THREE.MeshBasicMaterial({ map: makeBannerTexture('AUSTRALIAN GP · PODIUM', '#0b2b57', '#ffffff', '#facc15') }),
  );
  placeAlong(podiumBack, 27.5, 0, sfPt.y + 8.4);

  // ---- Paddock Village Behind Pit Building (Melbourne parkland team hospitality lodges, trucks & fan plaza)
  const paddockPlaza = new THREE.Mesh(
    new THREE.PlaneGeometry(84, 340),
    new THREE.MeshLambertMaterial({ color: 0x4b5563 }),
  );
  paddockPlaza.geometry.rotateX(-Math.PI / 2);
  placeAlong(paddockPlaza, 82, 0, sfPt.y + 0.02);

  const villaMat = new THREE.MeshLambertMaterial({ color: 0xf1f5f9 });
  const villaRoofMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
  const truckMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });

  // 11 Team Garages & Pit Boxes in the Inner Working Lane + Matching Paddock Lodges Behind
  const TEAMS: { code: string; name: string; color: number }[] = [
    { code: 'APX', name: 'APEX GP', color: 0x00d2ff },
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
  const bayDoorMat = new THREE.MeshBasicMaterial({ color: 0x0d1119 });
  const bayGlowMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
  const boxMarkMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const rigMat = new THREE.MeshLambertMaterial({ color: 0x334155 });

  TEAMS.forEach((team, idx) => {
    const along = -130 + idx * 26;
    teamBoxes[team.code] = (SF_T + along / length + 1) % 1;
    teamColors[team.code] = team.color;

    // Crisp illuminated Team Nameplate Fascia above each garage
    const signTex = makeTeamSignTexture(team.code, team.name, team.color);
    const fascia = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 1.9, 21),
      new THREE.MeshBasicMaterial({ map: signTex }),
    );
    placeAlong(fascia, 26.35, along, sfPt.y + 5.2);

    // Recessed Garage Door Bay + Interior Overhead Fluorescent Strip
    const bay = new THREE.Mesh(new THREE.BoxGeometry(0.45, 4.1, 15.5), bayDoorMat);
    placeAlong(bay, 26.35, along, sfPt.y + 2.05);
    const bayLight = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 12.5), bayGlowMat);
    placeAlong(bayLight, 26.28, along, sfPt.y + 3.85);

    // Overhead Pit Air-Hose Boom Gantry Arm (spans out over the pit box)
    const arm = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.26, 0.42), rigMat);
    placeAlong(arm, 23.6, along, sfPt.y + 4.35);
    const armLed = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 0.1, 0.48),
      new THREE.MeshBasicMaterial({ color: team.color }),
    );
    placeAlong(armLed, 23.6, along, sfPt.y + 4.2);

    // Painted Pit Box Markings in Inner Working Lane (+22.2 m)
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
    placeAtTrackT(boxAccent, BOX_LANE_OFFSET + 1.55, teamBoxes[team.code], 0.09);

    // Matching Paddock Lodge (white render + slate roof) & Team Transporter behind Pit Building
    const villa = new THREE.Mesh(new THREE.BoxGeometry(16, 6.2, 17), villaMat);
    placeAlong(villa, 64, along, sfPt.y + 3.1);
    const villaTimber = new THREE.Mesh(new THREE.BoxGeometry(16.4, 1.8, 17.4), woodMat);
    placeAlong(villaTimber, 64, along, sfPt.y + 3.9);
    const villaRoof = new THREE.Mesh(new THREE.ConeGeometry(12.6, 3.4, 4), villaRoofMat);
    villaRoof.rotation.y = Math.PI / 4;
    placeAlong(villaRoof, 64, along, sfPt.y + 7.9);
    const villaTrim = new THREE.Mesh(
      new THREE.BoxGeometry(16.4, 0.55, 17.4),
      new THREE.MeshBasicMaterial({ color: team.color }),
    );
    placeAlong(villaTrim, 64, along, sfPt.y + 6.15);

    const truck = new THREE.Mesh(new THREE.BoxGeometry(3.0, 3.8, 12.5), truckMat);
    placeAlong(truck, 86, along, sfPt.y + 1.9);
    const truckStripe = new THREE.Mesh(
      new THREE.BoxGeometry(3.08, 0.55, 12.0),
      new THREE.MeshBasicMaterial({ color: team.color }),
    );
    placeAlong(truckStripe, 86, along, sfPt.y + 2.6);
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
    const tFront = (1 + SF_T - frontDistM / length) % 1;
    const tSide = (1 + SF_T - (frontDistM + 1.8) / length) % 1;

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
  const gantryTex = makeBannerTexture('AUSTRALIAN GP · MELBOURNE 2026', '#0b2b57', '#ffffff', '#facc15');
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

  // ---- Albert Park Arched Sponsor Overpass Bridges (before Turn 3 + Lakeside Drive)
  const buildBridge = (tPos: number, label: string, accent: string) => {
    const bp = curve.getPointAt(tPos);
    const bt = curve.getTangentAt(tPos).normalize();
    const byaw = Math.atan2(bt.x, bt.z);
    const bGrp = new THREE.Group();
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(30, 3.2, 6.2),
      new THREE.MeshBasicMaterial({ map: makeBannerTexture(label, '#0b2b57', '#ffffff', accent) }),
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
  buildBridge(0.185, 'MELBOURNE · FORMULA 1', '#facc15');
  buildBridge(0.60, 'AUSTRALIAN GP · LIVE', '#00843d');

  // ---- Albert Park landmark sign on the parkland overlooking Turn 1-3
  {
    const bt = 0.235;
    const bp = curve.getPointAt(bt);
    const btan = curve.getTangentAt(bt).normalize();
    const bside = new THREE.Vector3().crossVectors(btan, up).normalize();
    const out = Math.sign(curvatureProfile[Math.floor(bt * SPEED_BINS) % SPEED_BINS]) || 1;
    let off = 105;
    let bx = bp.x + bside.x * out * off;
    let bz = bp.z + bside.z * out * off;
    while (minDistToTrack(bx, bz) < 66 || lakeEllipseDist(bx, bz) < 1.2) {
      off += 12;
      bx = bp.x + bside.x * out * off;
      bz = bp.z + bside.z * out * off;
    }
    const sign = createMelbourneSign();
    sign.position.set(bx, GROUND_Y + 4, bz);
    sign.rotation.y = Math.atan2(bp.x - bx, bp.z - bz);
    group.add(sign);
  }

  // ---- Braking Marker Boards (150 m, 100 m, 50 m) into the four real heavy braking zones:
  // T1 (Jones), T3, T11 and T13 (Stewart) - the 2022 redesign's key overtaking spots.
  const boardMats = [150, 100, 50].map((m) => ({
    dist: m,
    mat: new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(m) }),
  }));
  const boardGeo = new THREE.BoxGeometry(1.5, 1.35, 0.16);
  const brakingApexTs = [0.1306, 0.2694, 0.8472, 0.9444];
  for (const apexT of brakingApexTs) {
    for (const bm of boardMats) {
      const bt = (apexT - bm.dist / length + 1) % 1;
      curve.getPointAt(bt, pt);
      curve.getTangentAt(bt, tan).normalize();
      side.crossVectors(tan, up).normalize();
      const bx = pt.x - side.x * (HALF_WIDTH + 3.4);
      const bz = pt.z - side.z * (HALF_WIDTH + 3.4);
      const board = new THREE.Mesh(boardGeo, bm.mat);
      board.position.set(bx, pt.y + 1.15, bz);
      board.rotation.y = Math.atan2(tan.x, tan.z);
      group.add(board);
    }
  }

  // ---- 6 Green & Gold Albert Park Grandstands (Main, Fangio, Brabham, Clark, Waite, Prost)
  const crowdMat = new THREE.MeshLambertMaterial({ map: makeCrowdTexture() });
  const standMats = {
    concrete: new THREE.MeshLambertMaterial({ color: 0x5c6678 }),
    roof: new THREE.MeshLambertMaterial({ color: 0xf4f7fb }),
    steel: new THREE.MeshLambertMaterial({ color: 0x94a3b8 }),
    glass: vipGlassMat,
    accentGreen: ausGreenMat,
    accentGold: ausGoldMat,
  };

  const stands: THREE.Group[] = [];
  const melbClear = createTrackClearanceHelper(
    curve,
    () => HALF_WIDTH,
    KERB_WIDTH,
    { entryT: PIT_LANE_START_T, exitT: PIT_LANE_END_T, fastLat: 16.8, boxLat: 22.2 },
    1200,
  );
  const placeStand = (t: number, sideSign: number, w: number, d: number, h: number, isMain = false) => {
    const p = curve.getPointAt(t);
    const tg = curve.getTangentAt(t).normalize();
    const s = new THREE.Vector3().crossVectors(tg, up).normalize().multiplyScalar(sideSign);
    let off = 34;
    let x = p.x + s.x * off;
    let z = p.z + s.z * off;
    while (lakeEllipseDist(x, z) < 1.18 && off < 180) {
      off += 4;
      x = p.x + s.x * off;
      z = p.z + s.z * off;
    }
    const yaw = Math.atan2(-s.x, -s.z);
    const pushRes = melbClear.pushBoxClear(x, z, yaw, w + 2, d + 2, s.x, s.z, 6.0, 140);
    if (!pushRes.ok) return;
    const stand = createMelbourneGrandstand(w, d, h, crowdMat, standMats, isMain);
    stand.position.set(pushRes.x, GROUND_Y + 0.5, pushRes.z);
    stand.rotation.y = yaw;
    group.add(stand);
    stands.push(stand);
  };

  const outward = (t: number) => Math.sign(curvatureProfile[Math.floor(t * SPEED_BINS) % SPEED_BINS]) || 1;
  placeStand(0.035, -1, 250, 30, 23, true); // Main Grandstand (opposite pit building)
  placeStand(0.150, outward(0.150), 150, 26, 20); // Fangio Stand (T1-T2)
  placeStand(0.200, outward(0.200), 140, 25, 19); // Brabham Stand (T2-T3)
  placeStand(0.385, outward(0.385), 140, 25, 19); // Clark Stand (T5-T6)
  placeStand(0.700, outward(0.700), 150, 26, 19); // Waite Stand (T10)
  placeStand(0.955, outward(0.955), 160, 26, 20); // Prost Stand (T13-T14)

  // 3D Chibi-style spectators on all stands (single InstancedMesh — super lightweight!)
  const perStand = 130;
  const specGeo = new THREE.BoxGeometry(0.85, 1.35, 0.85);
  const spec = new THREE.InstancedMesh(specGeo, new THREE.MeshLambertMaterial(), perStand * stands.length);
  const palette = [0x00843d, 0xfacc15, 0xf8fafc, 0xe11d48, 0x2563eb, 0x10b981, 0xec4899].map((c) => new THREE.Color(c));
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

  // ---- Continuous Albert Park TecPro Barriers — single InstancedMesh (green/gold/white/navy)
  const barrierOffset = HALF_WIDTH + KERB_WIDTH + APRON_WIDTH + 0.6;
  const barrierStep = 6;
  const maxBarriers = Math.ceil(length / barrierStep) * 2;
  const barriers = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.95, 1.15, barrierStep * 0.98),
    new THREE.MeshLambertMaterial(),
    maxBarriers,
  );
  const bColors = [new THREE.Color(0x00843d), new THREE.Color(0xfacc15), new THREE.Color(0xf4f6f8), new THREE.Color(0x1e293b)];
  let bc = 0;
  for (let d = 0; d < length; d += barrierStep) {
    const t = d / length;
    curve.getPointAt(t, pt);
    curve.getTangentAt(t, tan).normalize();
    side.crossVectors(tan, up).normalize();
    for (const sgn of [-1, 1]) {
      // The pit lane sits on the INSIDE (+1 side) around S/F: leave it open for the pit complex
      if (sgn === 1 && inPitLaneZone(t)) continue;
      const x = pt.x + side.x * barrierOffset * sgn;
      const z = pt.z + side.z * barrierOffset * sgn;
      if (minDistToTrack(x, z) < barrierOffset - 1.5) continue;
      if (lakeEllipseDist(x, z) < 1.02) continue;
      dummy.position.set(x, pt.y + 0.58, z);
      dummy.rotation.set(0, Math.atan2(tan.x, tan.z), 0);
      dummy.updateMatrix();
      barriers.setMatrixAt(bc, dummy.matrix);
      barriers.setColorAt(bc, bColors[Math.floor(d / (barrierStep * 3)) % 4]);
      bc++;
    }
  }
  barriers.count = bc;
  barriers.instanceMatrix.needsUpdate = true;
  if (barriers.instanceColor) barriers.instanceColor.needsUpdate = true;
  group.add(barriers);

  // ---- 36 Floodlight Towers (InstancedMesh = only 3 draw calls total; Albert Park twilight look)
  const FLOOD_COUNT = 36;
  const poleGeo = new THREE.CylinderGeometry(0.32, 0.55, 1, 6);
  poleGeo.translate(0, 0.5, 0);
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
    if (lakeEllipseDist(x, z) < 1.05) continue;
    const yawToTrack = Math.atan2(pt.x - x, pt.z - z);
    const poleTopY = pt.y + 23.8;
    const poleH = Math.max(12, poleTopY - GROUND_Y);
    dummy.position.set(x, GROUND_Y, z);
    dummy.rotation.set(0, yawToTrack, 0);
    dummy.scale.set(1, poleH, 1);
    dummy.updateMatrix();
    polesInst.setMatrixAt(fc, dummy.matrix);
    dummy.position.set(x, pt.y - 1.2, z);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    necksInst.setMatrixAt(fc, dummy.matrix);
    lampsInst.setMatrixAt(fc, dummy.matrix);

    if (fc % 2 === 0) {
      const sp = new THREE.Sprite(glowMat);
      sp.position.set(x + Math.sin(yawToTrack) * 4.4, pt.y - 1.2 + 24.8, z + Math.cos(yawToTrack) * 4.4);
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

  // ---- Albert Park Eucalyptus Parkland (3 InstancedMeshes: pale trunks + 2-tier gum canopies)
  const treeCount = 420;
  const trees = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.34, 0.6, 7.0, 6).translate(0, 3.5, 0),
    new THREE.MeshLambertMaterial({ color: 0x9b8b77 }),
    treeCount,
  );
  const lowCrownGeo = new THREE.SphereGeometry(1, 9, 7);
  lowCrownGeo.scale(4.0, 2.9, 4.0);
  lowCrownGeo.translate(0, 7.4, 0);
  const highCrownGeo = new THREE.SphereGeometry(1, 8, 6);
  highCrownGeo.scale(2.9, 2.2, 2.9);
  highCrownGeo.translate(1.2, 9.6, -0.8);
  const gumMat = new THREE.MeshLambertMaterial();
  const treesLow = new THREE.InstancedMesh(lowCrownGeo, gumMat, treeCount);
  const treesHigh = new THREE.InstancedMesh(highCrownGeo, gumMat, treeCount);
  const gumPalette = [0x6f9a5f, 0x5e8a52, 0x7ba368, 0x4f7a47].map((v) => new THREE.Color(v));
  let tc = 0;
  let treeSeed = 29;
  const trnd = () => {
    treeSeed = (treeSeed * 16807) % 2147483647;
    return treeSeed / 2147483647;
  };
  for (let tries = 0; tries < 7200 && tc < treeCount; tries++) {
    const ang = trnd() * Math.PI * 2;
    const rad = 190 + trnd() * 960;
    const x = Math.cos(ang) * rad * 0.95;
    const z = Math.sin(ang) * rad * 1.08;
    if (minDistToTrack(x, z) < 34) continue;
    if (lakeEllipseDist(x, z) < 1.07) continue;
    if (Math.hypot(x - sfPt.x, z - sfPt.z) < 130) continue;
    if (z < -1180 || x > 1080) continue; // keep the CBD / St Kilda Road skyline clear
    let hitsStand = false;
    for (const st of stands) {
      if (Math.hypot(x - st.position.x, z - st.position.z) < 30) {
        hitsStand = true;
        break;
      }
    }
    if (hitsStand) continue;
    const s = 0.85 + trnd() * 0.95;
    dummy.position.set(x, GROUND_Y, z);
    dummy.rotation.set(0, trnd() * Math.PI * 2, 0);
    dummy.scale.set(s, s * (0.9 + trnd() * 0.25), s);
    dummy.updateMatrix();
    trees.setMatrixAt(tc, dummy.matrix);
    treesLow.setMatrixAt(tc, dummy.matrix);
    treesHigh.setMatrixAt(tc, dummy.matrix);
    const col = gumPalette[Math.floor(trnd() * gumPalette.length) % gumPalette.length];
    treesLow.setColorAt(tc, col);
    treesHigh.setColorAt(tc, col);
    tc++;
  }
  trees.count = tc;
  treesLow.count = tc;
  treesHigh.count = tc;
  trees.instanceMatrix.needsUpdate = true;
  treesLow.instanceMatrix.needsUpdate = true;
  treesHigh.instanceMatrix.needsUpdate = true;
  if (treesLow.instanceColor) treesLow.instanceColor.needsUpdate = true;
  if (treesHigh.instanceColor) treesHigh.instanceColor.needsUpdate = true;
  group.add(trees, treesLow, treesHigh);

  // ---- Trackside Broadcast TV Camera Towers (10 authentic angles covering all 14 corners)
  const broadcastCams: BroadcastCam[] = [];
  const camSpec = [
    { t: 0.06, sideSign: 1, off: 26, h: 12, fov: 35 }, // Start/Finish straight & pit building
    { t: 0.128, sideSign: -1, off: 30, h: 14, fov: 31 }, // Turn 1 Jones
    { t: 0.27, sideSign: -1, off: 30, h: 16, fov: 31 }, // Turn 3
    { t: 0.38, sideSign: -1, off: 30, h: 15, fov: 32 }, // T5/T6 Whiteford
    { t: 0.47, sideSign: -1, off: 30, h: 14, fov: 33 }, // Turn 8 Lauda
    { t: 0.60, sideSign: -1, off: 30, h: 15, fov: 33 }, // Lakeside Drive back straight
    { t: 0.69, sideSign: -1, off: 30, h: 14, fov: 32 }, // T9/T10 sweepers
    { t: 0.80, sideSign: -1, off: 28, h: 13, fov: 34 }, // Turn 11 braking zone
    { t: 0.895, sideSign: -1, off: 28, h: 13, fov: 34 }, // Turn 12 Ascari
    { t: 0.955, sideSign: -1, off: 30, h: 14, fov: 32 }, // T13 Stewart / T14 Prost
  ];
  for (const spec of camSpec) {
    const p = curve.getPointAt(spec.t);
    const tg = curve.getTangentAt(spec.t).normalize();
    const s = new THREE.Vector3().crossVectors(tg, up).normalize().multiplyScalar(spec.sideSign);
    let off = spec.off;
    let x = p.x + s.x * off;
    let z = p.z + s.z * off;
    while ((minDistToTrack(x, z) < 22 || lakeEllipseDist(x, z) < 1.02) && off < 95) {
      off += 4;
      x = p.x + s.x * off;
      z = p.z + s.z * off;
    }
    broadcastCams.push({ t: spec.t, pos: new THREE.Vector3(x, p.y + spec.h, z), fov: spec.fov });
  }

  let visualClock = 0;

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
      teamBoxes,
      teamColors,
    },
    broadcastCams,
    circuitLabel: 'AUSTRALIAN GP',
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
      pitAsphaltMat.color.setHex(0x30353f).lerp(new THREE.Color(0x1a2230), w);
      pitAsphaltMat.specular.setHex(0x141b28).lerp(new THREE.Color(0x93c5fd), w);
      pitAsphaltMat.shininess = THREE.MathUtils.lerp(16, 100, w);
    },
    updateVisuals(dt: number) {
      visualClock += dt;
      // Lively Australian crowd cheer bob on all grandstands
      spec.position.y = Math.sin(visualClock * 4.5) * 0.08;
    },
    getTargetSpeedKmh: speedAt,
    getCurvatureAt,
    getIdealLaneAt,
    isStraightAt(t: number) {
      return speedAt(t) > 252;
    },
  };
}
