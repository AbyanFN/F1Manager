import * as THREE from 'three';
import { createTrackClearanceHelper } from './trackShared';
import {
  AUSTRIA_HALF_WIDTH,
  AUSTRIA_KERB_WIDTH,
  AUSTRIA_SPEED_BINS,
  buildAustriaTrackProfile,
} from '../sim/austriaGeometry';
import type { BahrainTrack, BroadcastCam } from './bahrainTrack';

/**
 * Real 1:1 Red Bull Ring (Spielberg, Austrian GP layout, 4,326 m, clockwise, 10 turns: 7 right / 3 left).
 * Built with lightweight shared materials, InstancedMesh props (forest, barriers, floodlights, spectators),
 * alpine mountains & Styrian pine forest, 2-story Pit & Paddock Village with 11 team garages, 6 modern
 * cantilever-roof grandstands, the iconic red bull hillside billboard, 36 floodlight pylons and real
 * elevation (T1-T3 uphill climb, downhill plunge to the infield).
 */
const HALF_WIDTH = AUSTRIA_HALF_WIDTH; // 13 m wide asphalt (white line to white line)
const LINE_WIDTH = 0.3;
const KERB_WIDTH = AUSTRIA_KERB_WIDTH;
const APRON_WIDTH = 10.5;
const SKIRT_WIDTH = 36;
const GROUND_Y = -3.6;
const SAMPLES = 1500;
const SF_T = 0.06;
// Elevation-following pit lane ribbon (inside of the main straight): spans pit entry -> pit exit.
const PIT_LANE_START_T = 0.964;
const PIT_LANE_END_T = 0.132;
const PIT_INNER_LAT = 13.4;
const PIT_OUTER_LAT = 26.4;
/** True when `t` falls inside the pit-lane complex (handles wrap across S/F at t = 0). */
const inPitLaneZone = (t: number) => t >= PIT_LANE_START_T || t <= PIT_LANE_END_T;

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
    // European alpine granodiorite tarmac (Red Bull Ring re-surfaced dark asphalt)
    ctx.fillStyle = '#2f343d';
    ctx.fillRect(0, 0, 512, 512);
    const g = ctx.createLinearGradient(0, 0, 512, 0);
    g.addColorStop(0.0, 'rgba(255,255,255,0.03)');
    g.addColorStop(0.18, 'rgba(0,0,0,0.10)');
    g.addColorStop(0.36, 'rgba(0,0,0,0.32)');
    g.addColorStop(0.5, 'rgba(0,0,0,0.18)');
    g.addColorStop(0.64, 'rgba(0,0,0,0.32)');
    g.addColorStop(0.82, 'rgba(0,0,0,0.10)');
    g.addColorStop(1.0, 'rgba(255,255,255,0.03)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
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
    // Classic red & white serrated apex kerbs (Austrian red-white)
    ctx.fillStyle = '#d91c24';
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
    // Authentic Red Bull Ring run-off: service-grey asphalt -> white line -> Austrian red-white-red
    // flag stripe -> bright green grass verge -> hay-bale / gravel edge
    ctx.fillStyle = '#5a6068';
    ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = '#c9ced6'; // painted asphalt run-off
    ctx.fillRect(0, 0, 26, 64);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(26, 0, 6, 64);
    ctx.fillStyle = '#dc2626'; // Austrian red
    ctx.fillRect(32, 0, 9, 64);
    ctx.fillStyle = '#f8fafc'; // Austrian white
    ctx.fillRect(41, 0, 8, 64);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(49, 0, 9, 64);
    ctx.fillStyle = '#4f8a3d'; // alpine grass verge
    ctx.fillRect(58, 0, 46, 64);
    ctx.fillStyle = '#b49a6a'; // gravel trap lip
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
    // Subtle gravel grain
    for (let i = 0; i < 300; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.12)' : 'rgba(60,50,30,0.12)';
      ctx.fillRect(104 + ((i * 37) % 24), (i * 53) % 64, 1, 1);
    }
  });
}

function makeGrassTexture() {
  return canvasTex(512, 512, (ctx) => {
    // Lush Styrian alpine meadow with mowing stripes & wildflowers
    ctx.fillStyle = '#3f7a33';
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 64) {
      ctx.fillStyle = y % 128 === 0 ? 'rgba(120,190,80,0.16)' : 'rgba(20,60,20,0.16)';
      ctx.fillRect(0, y, 512, 32);
    }
    for (let i = 0; i < 12000; i++) {
      const x = (i * 197 + ((i * 29) % 13)) % 512;
      const y = (i * 113 + ((i * 19) % 17)) % 512;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(150,205,90,0.12)' : 'rgba(20,55,20,0.14)';
      ctx.fillRect(x, y, 1 + (i % 2), 1);
    }
    for (let i = 0; i < 110; i++) {
      const x = (i * 149) % 512;
      const y = (i * 233) % 512;
      ctx.fillStyle = i % 4 === 0 ? 'rgba(250,235,110,0.55)' : i % 4 === 1 ? 'rgba(255,255,255,0.5)' : 'rgba(240,170,200,0.4)';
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
    const colors = ['#e10600', '#dc2626', '#ff8700', '#f8fafc', '#ffd500', '#10b981', '#ec4899', '#a855f7'];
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

// ---------------------------------------------------------------- Modern Red Bull Ring Cantilever Grandstands
function createAustriaGrandstand(
  width: number,
  depth: number,
  height: number,
  crowdMat: THREE.Material,
  sharedMats: {
    concrete: THREE.Material;
    roof: THREE.Material;
    steel: THREE.Material;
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

  // Austrian red fascia lip along the trackside front
  const frontFascia = new THREE.Mesh(new THREE.BoxGeometry(width + 0.4, 1.35, 0.7), sharedMats.accentRed);
  frontFascia.position.set(0, height * 0.34, depth * 0.5);
  stand.add(frontFascia);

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

  // Red Bull Ring signature cantilevered steel roof: angled white roof panels on tall red-tipped columns
  const bayCount = Math.max(3, Math.round(width / 28));
  const bayW = (width + 6) / bayCount;
  for (let b = 0; b < bayCount; b++) {
    const bx = -width / 2 - 3 + (b + 0.5) * bayW;
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(bayW * 1.02, 0.42, depth * 1.35), sharedMats.roof);
    canopy.position.set(bx, height + 3.1, 2.4);
    canopy.rotation.x = -0.16;
    stand.add(canopy);

    const fascia = new THREE.Mesh(new THREE.BoxGeometry(bayW * 1.04, 0.85, 0.42), sharedMats.accentRed);
    fascia.position.set(bx, height + 2.35, depth * 0.675 + 2.4);
    stand.add(fascia);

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

/** Iconic red bull on a yellow sun disc, mounted on the Styrian hillside above Turn 1-2. */
function createRedBullBillboard(): THREE.Group {
  const g = new THREE.Group();
  const yellow = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  const red = new THREE.MeshLambertMaterial({ color: 0xdc2626 });

  // Giant yellow sun disc (thin cylinder facing local +Z)
  const sun = new THREE.Mesh(new THREE.CylinderGeometry(20, 20, 1.6, 28), yellow);
  sun.rotation.x = Math.PI / 2;
  sun.position.set(0, 22, 0);
  g.add(sun);

  // Low-poly charging bull silhouette (body, shoulders, head, horns, legs, tail)
  const body = new THREE.Mesh(new THREE.BoxGeometry(23, 8.4, 1.2), red);
  body.position.set(-1, 21, 1.3);
  body.rotation.z = 0.06;
  g.add(body);
  const shoulder = new THREE.Mesh(new THREE.BoxGeometry(9.5, 10, 1.2), red);
  shoulder.position.set(7.5, 23, 1.3);
  g.add(shoulder);
  const head = new THREE.Mesh(new THREE.BoxGeometry(7.4, 6.2, 1.2), red);
  head.position.set(13.2, 20.4, 1.3);
  head.rotation.z = -0.35;
  g.add(head);
  const hornGeo = new THREE.ConeGeometry(1.05, 5.2, 6);
  for (const [hx, hy, hrot] of [
    [12.0, 25.6, 0.25],
    [15.2, 24.4, 0.55],
  ]) {
    const horn = new THREE.Mesh(hornGeo, red);
    horn.position.set(hx, hy, 1.3);
    horn.rotation.z = hrot;
    g.add(horn);
  }
  for (const [lx, ly, lr] of [
    [-8.2, 15.6, 0.42],
    [-7.4, 14.4, 0.1],
    [5.2, 15.6, 0.3],
    [6.8, 15.0, -0.08],
  ]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(2.6, 8.5, 1.2), red);
    leg.position.set(lx, ly, 1.3);
    leg.rotation.z = lr;
    g.add(leg);
  }
  const tail = new THREE.Mesh(new THREE.BoxGeometry(6.5, 1.1, 1.1), red);
  tail.position.set(-14.6, 26.2, 1.3);
  tail.rotation.z = 0.9;
  g.add(tail);

  // Support truss behind the disc
  const steel = new THREE.MeshLambertMaterial({ color: 0x64748b });
  for (const sx of [-12, 12]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(1.3, 18, 1.3), steel);
    leg.position.set(sx, 6, -0.8);
    g.add(leg);
  }
  return g;
}

/**
 * Real 1:1 Red Bull Ring (Spielberg, Austrian GP layout, 4,326 m, clockwise, 10 turns: 7 right / 3 left).
 * Austrian alpine identity: green meadows, Styrian Alps backdrop, pine forest, red-white-red run-off stripes,
 * cantilevered-roof grandstands, red bull billboard, 2-story pit & paddock village with 11 team garages.
 */
export function createAustriaTrack(): BahrainTrack {
  const group = new THREE.Group();

  const profile = buildAustriaTrackProfile();
  const { curve, length, curvatureProfile, getTargetSpeedKmh: speedAt, getCurvatureAt, getIdealLaneAt } = profile;
  const SPEED_BINS = AUSTRIA_SPEED_BINS;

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

  // ---- Styrian Alpine Meadow Floor (world-space UVs, tile = 30 m)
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

  // ---- Styrian Alps mountain backdrop (low-poly rock peaks with snow caps) & forested hills
  const rockMat = new THREE.MeshLambertMaterial({ color: 0x6b7280 });
  const snowMat = new THREE.MeshLambertMaterial({ color: 0xf1f5f9 });
  const hillMat = new THREE.MeshLambertMaterial({ color: 0x38633a });
  const peaks: [number, number, number, number, number][] = [
    [-1550, -1100, 560, 470, 0.3],
    [-820, -1500, 500, 420, 1.1],
    [120, -1650, 620, 520, 0.7],
    [1050, -1350, 540, 440, 2.0],
    [1600, -520, 600, 480, 0.2],
    [1680, 520, 520, 400, 1.4],
    [1150, 1350, 560, 430, 0.9],
    [60, 1620, 640, 500, 2.4],
    [-1050, 1420, 580, 450, 0.5],
    [-1650, 620, 600, 460, 1.8],
    [-1750, -180, 500, 380, 0.8],
  ];
  for (const [px, pz, pr, ph, rot] of peaks) {
    const rock = new THREE.Mesh(new THREE.ConeGeometry(pr, ph, 7), rockMat);
    rock.position.set(px, GROUND_Y + ph / 2 - 6, pz);
    rock.rotation.y = rot;
    group.add(rock);
    const snowFrac = 0.32;
    const snow = new THREE.Mesh(new THREE.ConeGeometry(pr * snowFrac + 1.2, ph * snowFrac, 7), snowMat);
    snow.position.set(px, GROUND_Y + ph * (1 - snowFrac * 0.5) - 6, pz);
    snow.rotation.y = rot;
    group.add(snow);
  }
  const hills: [number, number, number, number][] = [
    [-890, -670, 250, 86],
    [820, -660, 260, 78],
    [960, 240, 240, 66],
    [660, 860, 280, 82],
    [-420, 940, 300, 88],
    [-980, 320, 260, 72],
    [80, -880, 320, 104],
    [-640, 120, 200, 54],
  ];
  for (const [hx, hz, hr, hh] of hills) {
    const hill = new THREE.Mesh(new THREE.ConeGeometry(hr, hh, 9), hillMat);
    hill.position.set(hx, GROUND_Y + hh / 2 - 3, hz);
    group.add(hill);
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

    // Austrian painted run-off apron (Lout, Lin, Rin, Rout).
    // Around the pit complex the inside apron stops at the pit wall and the elevation-following
    // pit-lane ribbon takes over, so the surface never floats above the sloped main straight.
    const ao = HALF_WIDTH + KERB_WIDTH;
    const pitZone = inPitLaneZone(t);
    const innerApronEdge = pitZone ? PIT_INNER_LAT : ao + APRON_WIDTH;
    at(-ao - APRON_WIDTH, 0.04, apron.pos);
    at(-ao, 0.04, apron.pos);
    at(ao, 0.04, apron.pos);
    at(innerApronEdge, 0.04, apron.pos);
    const av = dist / 12;
    apron.uv.push(1, av, 0, av, 0, av, 1, av);

    // terrain skirt from apron edge down to the meadow floor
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
      // Kerbs selectively on corners/apexes/exits (real Red Bull Ring style)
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
  // ---- Main Straight, Pit Complex & Paddock Landmarks (1:1 Red Bull Ring Layout)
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

  // Red Bull Ring pit lane sits on the INSIDE (right-hand side of travel towards T1): positive lateral offsets.
  const FAST_LANE_OFFSET = 16.8;
  const BOX_LANE_OFFSET = 22.2;
  const PIT_ENTRY_T = 0.992;
  const WALL_START_T = 0.024;
  const WALL_END_T = 0.088;
  const PIT_EXIT_T = 0.104;

  const pitAsphaltMat = new THREE.MeshPhongMaterial({
    color: 0x30353f,
    specular: new THREE.Color(0x141b28),
    shininess: 16,
    side: THREE.DoubleSide,
  });

  /**
   * Builds a horizontal surface ribbon that follows the curve's real elevation between tA..tB.
   * `latAt(u)` returns the [innerLat, outerLat] lateral bounds at normalised span u (0..1).
   * Lightweight (2 vertices per sample) and eliminates the old floating flat pit planes.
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
        // Winding keeps the surface normal pointing up (+Y) for correct lighting.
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
        // track-facing face, top cap, pit-facing face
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
  buildTrackSurfaceRibbon(PIT_LANE_START_T + 0.02, PIT_LANE_END_T - 0.02, 36, new THREE.MeshBasicMaterial({ color: 0xf1f5f9, side: THREE.DoubleSide }), 0.086, () => [
    19.5, 19.72,
  ]);

  // Pit speed limit lines (transverse across the pit lane at entry & exit)
  const pitLineMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide });
  buildTrackSurfaceRibbon(0.0055, 0.0058, 1, pitLineMat, 0.095, () => [13.5, 26.3]);
  buildTrackSurfaceRibbon(0.0922, 0.0925, 1, pitLineMat, 0.095, () => [13.5, 26.3]);

  // Sculpted Red Bull Ring Pit Wall ribbon (hugs the elevation between pit entry and exit)
  const pitWallMat = new THREE.MeshLambertMaterial({ color: 0xe8edf4, side: THREE.DoubleSide });
  buildTrackWallRibbon(0.012, 0.102, 13.8, 0.3, 0.02, 1.22, pitWallMat, 24);
  const pitWallStripeMat = new THREE.MeshBasicMaterial({ color: 0xdc2626, side: THREE.DoubleSide });
  buildTrackWallRibbon(0.012, 0.102, 13.8, 0.36, 0.97, 0.2, pitWallStripeMat, 24);

  // Pit Wall Command Gantries (3 team command stands along the pit wall)
  const canopyMat = new THREE.MeshLambertMaterial({ color: 0x131926 });
  const screenMat = new THREE.MeshBasicMaterial({ color: 0x00d2ff });
  const steelMat = new THREE.MeshLambertMaterial({ color: 0x64748b });
  for (const standZ of [-170, -55, 60]) {
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 24), canopyMat);
    placeAlong(roof, 13.8, standZ, sfPt.y + 3.4);
    const screens = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, 20), screenMat);
    placeAlong(screens, 14.65, standZ, sfPt.y + 1.95);
    for (const dz of [-10, 0, 10]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.2, 0.22), steelMat);
      placeAlong(post, 13.8, standZ + dz, sfPt.y + 2.25);
    }
  }

  // ---- 2-Story Red Bull Ring Pit Building, Paddock Club & Podium Overhang
  const pitStoneMat = new THREE.MeshLambertMaterial({ color: 0xd6dce5 });
  const pitDarkMat = new THREE.MeshLambertMaterial({ color: 0x1e2532 });
  const vipGlassMat = new THREE.MeshPhongMaterial({
    color: 0x16263f,
    specular: new THREE.Color(0x7dd3fc),
    shininess: 90,
  });
  const austriaRedMat = new THREE.MeshLambertMaterial({ color: 0xdc2626 });
  const woodMat = new THREE.MeshLambertMaterial({ color: 0x6b4a2f });

  // Grounded concrete foundation under pit building & paddock plaza (strictly behind pit box lane!)
  const pitDrop = Math.max(0.5, sfPt.y - GROUND_Y + 0.5);
  const pitPlinth = new THREE.Mesh(new THREE.BoxGeometry(68, pitDrop + 0.4, 336), pitDarkMat);
  placeAlong(pitPlinth, 78.0, 0, sfPt.y - pitDrop * 0.5 + 0.05);

  // Ground floor garage block
  const pitBuildingLower = new THREE.Mesh(new THREE.BoxGeometry(15, 6.2, 310), pitStoneMat);
  placeAlong(pitBuildingLower, 34.0, 0, sfPt.y + 3.1);

  // Upper Paddock Club hospitality floor with panoramic dark-blue glass
  const pitUpperGlass = new THREE.Mesh(new THREE.BoxGeometry(13.8, 4.4, 300), vipGlassMat);
  placeAlong(pitUpperGlass, 34.5, 0, sfPt.y + 8.4);

  // Cantilevered Paddock Club roof slab + Austrian red trim
  const pitRoofSlab = new THREE.Mesh(new THREE.BoxGeometry(19.5, 0.9, 318), pitStoneMat);
  placeAlong(pitRoofSlab, 33.0, 0, sfPt.y + 11.0);
  const pitRoofBand = new THREE.Mesh(new THREE.BoxGeometry(20.0, 0.65, 318), austriaRedMat);
  placeAlong(pitRoofBand, 33.0, 0, sfPt.y + 11.65);

  // Rooftop RED BULL RING landmark sign facing the main straight
  const roofSign = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 3.4, 96),
    new THREE.MeshBasicMaterial({ map: makeBannerTexture('RED BULL RING · SPIELBERG', '#0f172a', '#ffffff', '#dc2626') }),
  );
  placeAlong(roofSign, 30.5, 0, sfPt.y + 14.2);

  // Podium Balcony overhanging Start/Finish
  const podiumDeck = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.8, 22), pitDarkMat);
  placeAlong(podiumDeck, 24.8, 0, sfPt.y + 6.4);
  const podiumBack = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 3.8, 20),
    new THREE.MeshBasicMaterial({ map: makeBannerTexture('AUSTRIAN GP · PODIUM', '#0f172a', '#ffffff', '#dc2626') }),
  );
  placeAlong(podiumBack, 27.5, 0, sfPt.y + 8.4);
  // ---- Paddock Village Behind Pit Building (Alpine team hospitality lodges, trucks & fan plaza)
  const paddockPlaza = new THREE.Mesh(
    new THREE.PlaneGeometry(84, 340),
    new THREE.MeshLambertMaterial({ color: 0x4b5563 }),
  );
  paddockPlaza.geometry.rotateX(-Math.PI / 2);
  placeAlong(paddockPlaza, 82, 0, sfPt.y + 0.02);

  const villaMat = new THREE.MeshLambertMaterial({ color: 0xf1f5f9 });
  const villaRoofMat = new THREE.MeshLambertMaterial({ color: 0x7c2d12 });
  const truckMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });

  // 11 Team Garages & Pit Boxes in the Inner Working Lane + Matching Alpine Paddock Lodges Behind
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

    // Matching Alpine Paddock Lodge (white render + dark timber roof) & Team Transporter behind Pit Building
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
  const gantryTex = makeBannerTexture('RED BULL RING · AUSTRIAN GP 2026', '#101521', '#ffffff', '#dc2626');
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

  // ---- Red Bull Ring Arched Sponsor Overpass Bridges (before Turn 1 + uphill straight)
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
  buildBridge(0.15, 'SPIELBERG · FORMULA 1', '#dc2626');
  buildBridge(0.29, 'RED BULL RING · LIVE', '#00d2ff');

  // ---- Iconic Red Bull Hillside Billboard (yellow sun + charging red bull) above Turn 1-2
  {
    const bt = 0.25;
    const bp = curve.getPointAt(bt);
    const btan = curve.getTangentAt(bt).normalize();
    const bside = new THREE.Vector3().crossVectors(btan, up).normalize();
    const out = Math.sign(curvatureProfile[Math.floor(bt * SPEED_BINS) % SPEED_BINS]) || 1;
    let off = 110;
    let bx = bp.x + bside.x * out * off;
    let bz = bp.z + bside.z * out * off;
    while (minDistToTrack(bx, bz) < 70 && off < 260) {
      off += 12;
      bx = bp.x + bside.x * out * off;
      bz = bp.z + bside.z * out * off;
    }
    const billboard = createRedBullBillboard();
    billboard.position.set(bx, GROUND_Y + 10, bz);
    billboard.rotation.y = Math.atan2(bp.x - bx, bp.z - bz);
    group.add(billboard);
  }

  // ---- Braking Marker Boards (150 m, 100 m, 50 m) into the four real RBR heavy braking zones: T1, T3, T4, T10
  const boardMats = [150, 100, 50].map((m) => ({
    dist: m,
    mat: new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(m) }),
  }));
  const boardGeo = new THREE.BoxGeometry(1.5, 1.35, 0.16);
  const brakingApexTs = [0.1667, 0.3821, 0.5671, 0.9858];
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
  // ---- 6 Modern Red Bull Ring Grandstands (Main, Nord, T3, T4/5, T8, Rindt/T9-10)
  const crowdMat = new THREE.MeshLambertMaterial({ map: makeCrowdTexture() });
  const standMats = {
    concrete: new THREE.MeshLambertMaterial({ color: 0x5c6678 }),
    roof: new THREE.MeshLambertMaterial({ color: 0xf4f7fb }),
    steel: new THREE.MeshLambertMaterial({ color: 0x94a3b8 }),
    glass: vipGlassMat,
    accentRed: austriaRedMat,
  };

  const stands: THREE.Group[] = [];
  const austriaClear = createTrackClearanceHelper(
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
    const yaw = Math.atan2(-s.x, -s.z);
    const pushRes = austriaClear.pushBoxClear(p.x + s.x * 34, p.z + s.z * 34, yaw, w + 2, d + 2, s.x, s.z, 6.0, 140);
    if (!pushRes.ok) return;
    const stand = createAustriaGrandstand(w, d, h, crowdMat, standMats, isMain);
    stand.position.set(pushRes.x, GROUND_Y + 0.5, pushRes.z);
    stand.rotation.y = yaw;
    group.add(stand);
    stands.push(stand);
  };

  const outward = (t: number) => Math.sign(curvatureProfile[Math.floor(t * SPEED_BINS) % SPEED_BINS]) || 1;
  placeStand(0.035, -1, 250, 30, 23, true); // Main / Red Bull Grandstand (opposite pit building)
  placeStand(0.22, outward(0.22), 150, 26, 20); // Nord Grandstand (uphill T1-T2)
  placeStand(0.345, outward(0.345), 160, 26, 21); // T3 Hairpin Grandstand
  placeStand(0.545, outward(0.545), 130, 24, 18); // T4/T5 Grandstand
  placeStand(0.77, outward(0.77), 120, 22, 16); // T8 Grandstand
  placeStand(0.955, outward(0.955), 160, 26, 19); // Rindt / T9-T10 Grandstand

  // 3D Chibi-style spectators on all stands (single InstancedMesh — super lightweight!)
  const perStand = 130;
  const specGeo = new THREE.BoxGeometry(0.85, 1.35, 0.85);
  const spec = new THREE.InstancedMesh(specGeo, new THREE.MeshLambertMaterial(), perStand * stands.length);
  const palette = [0xdc2626, 0xf8fafc, 0xdc2626, 0xffd500, 0x00d2ff, 0x10b981, 0xec4899].map((c) => new THREE.Color(c));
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

  // ---- Continuous Red Bull Ring TecPro Barriers — single InstancedMesh
  const barrierOffset = HALF_WIDTH + KERB_WIDTH + APRON_WIDTH + 0.6;
  const barrierStep = 6;
  const maxBarriers = Math.ceil(length / barrierStep) * 2;
  const barriers = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.95, 1.15, barrierStep * 0.98),
    new THREE.MeshLambertMaterial(),
    maxBarriers,
  );
  const bColors = [new THREE.Color(0xdc2626), new THREE.Color(0xf4f6f8), new THREE.Color(0xdc2626), new THREE.Color(0x1e293b)];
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
  // ---- 36 Floodlight Towers (InstancedMesh = only 3 draw calls total; evening race look)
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

  // ---- Styrian Pine Forest (3 InstancedMeshes: trunk + 2-tier conifer crowns)
  const pineCount = 420;
  const trunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.3, 0.6, 7.5, 6).translate(0, 3.75, 0),
    new THREE.MeshLambertMaterial({ color: 0x5c4630 }),
    pineCount,
  );
  const lowCrownGeo = new THREE.ConeGeometry(3.9, 8.6, 7);
  lowCrownGeo.translate(0, 8.2, 0);
  const highCrownGeo = new THREE.ConeGeometry(2.7, 6.4, 7);
  highCrownGeo.translate(0, 12.6, 0);
  const pineMat = new THREE.MeshLambertMaterial({ color: 0x24532c });
  const pinesLow = new THREE.InstancedMesh(lowCrownGeo, pineMat, pineCount);
  const pinesHigh = new THREE.InstancedMesh(highCrownGeo, pineMat, pineCount);
  let pc = 0;
  let seed = 23;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let tries = 0; tries < 5200 && pc < pineCount; tries++) {
    const clustered = tries % 3 === 0;
    // Clusters of forest on the hillsides around the natural bowl + infield copses
    const ang = rnd() * Math.PI * 2;
    const rad = clustered ? 620 + rnd() * 520 : 380 + rnd() * 900;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    if (minDistToTrack(x, z) < 38) continue;
    if (Math.abs(x) < 590 && Math.abs(z) < 470 && Math.random() < 0.82) continue;
    const s = 0.85 + rnd() * 0.85;
    dummy.position.set(x, GROUND_Y, z);
    dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    trunks.setMatrixAt(pc, dummy.matrix);
    pinesLow.setMatrixAt(pc, dummy.matrix);
    pinesHigh.setMatrixAt(pc, dummy.matrix);
    pc++;
  }
  trunks.count = pc;
  pinesLow.count = pc;
  pinesHigh.count = pc;
  trunks.instanceMatrix.needsUpdate = true;
  pinesLow.instanceMatrix.needsUpdate = true;
  pinesHigh.instanceMatrix.needsUpdate = true;
  group.add(trunks, pinesLow, pinesHigh);
  // ---- Trackside Broadcast TV Camera Towers (10 authentic angles covering all 10 turns)
  const broadcastCams: BroadcastCam[] = [];
  const camSpec = [
    { t: 0.06, sideSign: 1, off: 26, h: 12, fov: 35 }, // Start/Finish straight & pit building
    { t: 0.155, sideSign: 1, off: 30, h: 14, fov: 31 }, // Turn 1 Niki Lauda Kurve
    { t: 0.25, sideSign: -1, off: 32, h: 16, fov: 32 }, // Uphill run to T2
    { t: 0.375, sideSign: -1, off: 32, h: 17, fov: 30 }, // T3 Ams AG hairpin
    { t: 0.5, sideSign: -1, off: 30, h: 16, fov: 33 }, // Downhill straight to T4
    { t: 0.57, sideSign: -1, off: 30, h: 14, fov: 32 }, // Turn 4 Rauch Kurve
    { t: 0.645, sideSign: -1, off: 28, h: 13, fov: 34 }, // T5 fast right
    { t: 0.71, sideSign: -1, off: 28, h: 13, fov: 34 }, // T6/T7 infield lefts
    { t: 0.8, sideSign: -1, off: 28, h: 13, fov: 34 }, // Turn 8
    { t: 0.93, sideSign: -1, off: 30, h: 14, fov: 32 }, // Turn 9 Rindt Kurve
    { t: 0.976, sideSign: -1, off: 28, h: 13, fov: 34 }, // Turn 10 final right
  ];
  for (const spec of camSpec) {
    const p = curve.getPointAt(spec.t);
    const tg = curve.getTangentAt(spec.t).normalize();
    const s = new THREE.Vector3().crossVectors(tg, up).normalize().multiplyScalar(spec.sideSign);
    let off = spec.off;
    let x = p.x + s.x * off;
    let z = p.z + s.z * off;
    while (minDistToTrack(x, z) < 22 && off < 95) {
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
    circuitLabel: 'AUSTRIAN GP',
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
      // Lively alpine crowd cheer bob on all grandstands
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
