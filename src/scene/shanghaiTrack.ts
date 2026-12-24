import * as THREE from 'three';
import { createTrackClearanceHelper } from './trackShared';
import {
  SHANGHAI_HALF_WIDTH,
  SHANGHAI_KERB_WIDTH,
  SHANGHAI_SPEED_BINS,
  buildShanghaiTrackProfile,
} from '../sim/shanghaiGeometry';
import type { BahrainTrack, BroadcastCam } from './bahrainTrack';

/**
 * Real 1:1 Shanghai International Circuit (Chinese GP, 5,451 m, clockwise, 16 turns, Han 上 shape).
 * Built with lightweight shared materials, InstancedMesh props (marshland trees, barriers,
 * floodlights, spectators, Lujiazui skyline), a Jiading marshland canal pond inside the loop,
 * 2-story Pit & Paddock complex with 11 team garages, the white "wing" main grandstand plus the
 * real OSM Section B1/B3/F/H/K/J/L grandstands, and the official +4.50..+11.24 m elevation.
 * Variable asphalt width: 13.2 m (T7-T10) .. 20 m (T14/T15) via buildShanghaiTrackProfile().
 */
const HALF_WIDTH = SHANGHAI_HALF_WIDTH; // 14 m base asphalt (white line to white line)
const LINE_WIDTH = 0.3;
const KERB_WIDTH = SHANGHAI_KERB_WIDTH;
const APRON_WIDTH = 9.5;
const SKIRT_WIDTH = 36;
const GROUND_Y = 3.4; // below the lowest official track elevation (+4.50 m)
const SAMPLES = 1500;
const SF_T = 0.06;
// Real pit lane (OSM relation 2094941, ways 107371147 + 107371138): entry after T16 -> exit before T1.
const PIT_LANE_START_T = 0.9742;
const PIT_LANE_END_T = 0.1172;
const PIT_INNER_LAT = 9.6; // pit wall ~9 m from the centreline (satellite measure)
const PIT_OUTER_LAT = 22.6;
/** True when `t` falls inside the pit-lane complex (handles wrap across S/F at t = 0). */
const inPitLaneZone = (t: number) => t >= PIT_LANE_START_T || t <= PIT_LANE_END_T;

// OSM grandstand footprints (game-frame metres from scratch/shanghai/raw-points.json). Section A
// (the main white "wing" stand) is placed from the satellite layout instead: its OSM outline is a
// 412 m multipolygon whose centroid lands on the track.
const OSM_STANDS: { name: string; x: number; z: number; w: number; d: number; h: number }[] = [
  { name: 'B1', x: -388.8, z: 487.2, w: 150, d: 26, h: 20 }, // T1-T2 outside
  { name: 'B3', x: -603.5, z: 406.1, w: 140, d: 26, h: 19 }, // T3-T4 outside
  { name: 'H', x: 562.3, z: 394.9, w: 130, d: 24, h: 18 }, // T14-T15 outside
  { name: 'K', x: 459.4, z: 466.2, w: 130, d: 24, h: 18 }, // T16 outside
  { name: 'J', x: 678.2, z: 631.8, w: 150, d: 28, h: 20 }, // T15 far outside
  { name: 'F', x: 334.1, z: 39.1, w: 150, d: 26, h: 19 }, // back straight (T13 -> T14)
  { name: 'L', x: 240.5, z: 333.1, w: 150, d: 26, h: 19 }, // main straight outside (west end)
];

// Jiading marshland canal pond inside the loop (max-clearance interior spot, 170 m from centreline).
const POND_X = -75;
const POND_Z = 195;
const POND_MAJOR = 95;
const POND_MINOR = 62;
const POND_YAW = 0.42;
const POND_Y = GROUND_Y + 0.08;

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
    // 2025-resurfaced Shanghai tarmac: dark blue-grey with a heavy rubbered groove
    ctx.fillStyle = '#2e333c';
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
  return canvasTex(64, 128, (ctx) => {
    // Classic red & white serrated apex kerbs (Shanghai T1-T2, T4, T6, T14 kerbs)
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
}

function makeRunoffTexture() {
  return canvasTex(128, 64, (ctx) => {
    // Shanghai run-off: service grey -> white line -> Chinese red/gold stripe -> marshland turf -> gravel
    ctx.fillStyle = '#5a6068';
    ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = '#c9ced6';
    ctx.fillRect(0, 0, 26, 64);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(26, 0, 6, 64);
    ctx.fillStyle = '#c8102e'; // Chinese red
    ctx.fillRect(32, 0, 12, 64);
    ctx.fillStyle = '#ffd100'; // Chinese gold
    ctx.fillRect(44, 0, 10, 64);
    ctx.fillStyle = '#4c8a44'; // marshland turf
    ctx.fillRect(54, 0, 50, 64);
    ctx.fillStyle = '#c2a878'; // gravel lip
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
    // Jiading marshland turf with mowing stripes
    ctx.fillStyle = '#427a3a';
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 64) {
      ctx.fillStyle = y % 128 === 0 ? 'rgba(128,196,92,0.14)' : 'rgba(18,56,20,0.15)';
      ctx.fillRect(0, y, 512, 32);
    }
    for (let i = 0; i < 12000; i++) {
      const x = (i * 197 + ((i * 29) % 13)) % 512;
      const y = (i * 113 + ((i * 19) % 17)) % 512;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(150,205,100,0.12)' : 'rgba(20,55,20,0.14)';
      ctx.fillRect(x, y, 1 + (i % 2), 1);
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
    const colors = ['#c8102e', '#ffd100', '#f8fafc', '#e11d48', '#2563eb', '#f97316', '#10b981', '#ec4899'];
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
  ctx.fillStyle = '#c8102e';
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

// ---------------------------------------------------------------- Red & Gold Shanghai Grandstands
function createShanghaiGrandstand(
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
    accentGold: THREE.Material;
  },
  isMainStand = false,
) {
  const stand = new THREE.Group();

  // Lower concrete concourse & seating bowl
  const base = new THREE.Mesh(new THREE.BoxGeometry(width, height * 0.34, depth), sharedMats.concrete);
  base.position.set(0, height * 0.17, 0);
  stand.add(base);

  // Chinese red & gold fascia lip along the trackside front
  const frontFascia = new THREE.Mesh(new THREE.BoxGeometry(width + 0.4, 1.35, 0.7), sharedMats.accentRed);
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
    // VIP glass hospitality gallery under the wing roof
    const vipGlass = new THREE.Mesh(new THREE.BoxGeometry(width * 0.94, 3.2, 2.2), sharedMats.glass);
    vipGlass.position.set(0, height * 0.88, -depth * 0.32);
    stand.add(vipGlass);
  }

  // White cantilevered roof: the Shanghai "wing" (main stand gets a wide double-tier membrane).
  const bayCount = Math.max(3, Math.round(width / 28));
  const bayW = (width + 6) / bayCount;
  const roofDepth = isMainStand ? depth * 1.45 : depth * 1.35;
  for (let b = 0; b < bayCount; b++) {
    const bx = -width / 2 - 3 + (b + 0.5) * bayW;
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(bayW * 1.02, 0.42, roofDepth), sharedMats.roof);
    canopy.position.set(bx, height + 3.1, isMainStand ? 5.4 : 2.4);
    canopy.rotation.x = isMainStand ? -0.2 : -0.16;
    stand.add(canopy);

    const fascia = new THREE.Mesh(new THREE.BoxGeometry(bayW * 1.04, 0.85, 0.42), sharedMats.accentRed);
    fascia.position.set(bx, height + 2.35, roofDepth * 0.5 + (isMainStand ? 5.0 : 2.4));
    stand.add(fascia);
    const fasciaGold = new THREE.Mesh(new THREE.BoxGeometry(bayW * 1.05, 0.2, 0.5), sharedMats.accentGold);
    fasciaGold.position.set(bx, height + 1.83, roofDepth * 0.5 + (isMainStand ? 5.0 : 2.4));
    stand.add(fasciaGold);

    const column = new THREE.Mesh(new THREE.BoxGeometry(0.55, height * 0.65, 0.55), sharedMats.steel);
    column.position.set(bx, height * 0.68, -depth * 0.34);
    stand.add(column);

    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, roofDepth * 0.55), sharedMats.steel);
    mast.position.set(bx, height + 2.55, isMainStand ? 2.2 : 0.4);
    mast.rotation.x = isMainStand ? -0.2 : -0.16;
    stand.add(mast);
  }

  if (isMainStand) {
    // Upper wing tier sweeping out over the main straight (landmark silhouette visible from the air)
    for (let b = 0; b < bayCount; b++) {
      const bx = -width / 2 - 3 + (b + 0.5) * bayW;
      const wing = new THREE.Mesh(new THREE.BoxGeometry(bayW * 1.02, 0.5, roofDepth * 0.62), sharedMats.roof);
      wing.position.set(bx, height + 5.6, depth * 0.55);
      wing.rotation.x = -0.34;
      stand.add(wing);
      const wingEdge = new THREE.Mesh(new THREE.BoxGeometry(bayW * 1.04, 0.32, 0.4), sharedMats.accentRed);
      wingEdge.position.set(bx, height + 4.35, roofDepth * 0.5 + 6.5);
      stand.add(wingEdge);
    }
  }

  return stand;
}

/** Shanghai landmark sign: red & gold "SHANGHAI · CHINESE GP" board with an Oriental Pearl ring. */
function createShanghaiSign(): THREE.Group {
  const g = new THREE.Group();
  const panel = new THREE.Mesh(
    new THREE.BoxGeometry(52, 16, 1.2),
    new THREE.MeshBasicMaterial({ map: makeBannerTexture('SHANGHAI · CHINESE GP', '#8f0f1f', '#ffffff', '#ffd100') }),
  );
  panel.position.set(0, 14, 0);
  g.add(panel);
  const redMat = new THREE.MeshLambertMaterial({ color: 0xc8102e });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(5.2, 0.7, 8, 22), redMat);
  ring.position.set(-31, 16, 0.8);
  g.add(ring);
  const pearl = new THREE.Mesh(new THREE.SphereGeometry(1.6, 10, 8), new THREE.MeshLambertMaterial({ color: 0xffd100 }));
  pearl.position.set(-31, 16, 0.8);
  g.add(pearl);
  const steel = new THREE.MeshLambertMaterial({ color: 0x64748b });
  for (const sx of [-18, 18]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(1.6, 16, 1.6), steel);
    leg.position.set(sx, 7, -0.6);
    g.add(leg);
  }
  return g;
}

/** Local-frame pond membership test (ellipse, used to keep trees/stands out of the water). */
function pondEllipseDist(x: number, z: number) {
  const dx = x - POND_X;
  const dz = z - POND_Z;
  const c = Math.cos(POND_YAW);
  const s = Math.sin(POND_YAW);
  const lx = dx * c + dz * s;
  const lz = -dx * s + dz * c;
  return Math.hypot(lx / (POND_MAJOR * 1.06), lz / (POND_MINOR * 1.1));
}

/**
 * Lujiazui / Shanghai skyline on the far horizon (NE of Jiading in the game frame): the four
 * recognisable landmark silhouettes (Shanghai Tower, SWFC "bottle opener", Jin Mao, Oriental Pearl)
 * plus 56 instanced generic towers so the city reads from every camera preset.
 */
function addLujiazuiSkyline(parent: THREE.Group) {
  const CX = 1520;
  const CZ = -1280;
  const glassMat = new THREE.MeshLambertMaterial({ color: 0x9fb3c8 });
  const glassMat2 = new THREE.MeshLambertMaterial({ color: 0xc3cedb });
  const steelMat = new THREE.MeshLambertMaterial({ color: 0xb6c2d1 });
  const pinkMat = new THREE.MeshLambertMaterial({ color: 0xd94a7a });

  // --- Shanghai Tower (632 m real): tapered twisting glass shaft
  {
    const t = new THREE.Group();
    let y = 0;
    for (const [r0, r1, h, rot] of [
      [17, 15, 80, 0.0],
      [15, 12.5, 72, 0.5],
      [12.5, 9.5, 62, 1.0],
    ] as [number, number, number, number][]) {
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, h, 12, 1, false), glassMat);
      seg.position.y = y + h / 2;
      seg.rotation.y = rot;
      t.add(seg);
      y += h;
    }
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 9.5, 10, 12), glassMat2);
    crown.position.y = y + 5;
    t.add(crown);
    t.position.set(CX, GROUND_Y, CZ);
    parent.add(t);
  }

  // --- Shanghai World Financial Center (492 m real): tapered tower with the trapezoid opening
  {
    const t = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(12, 17, 168, 4), glassMat2);
    body.rotation.y = Math.PI / 4;
    body.position.y = 84;
    t.add(body);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(30, 6, 8), steelMat);
    cap.position.y = 170;
    t.add(cap);
    for (const dx of [-9.5, 9.5]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(5, 18, 10), steelMat);
      side.position.set(dx, 166, 0);
      t.add(side);
    }
    t.position.set(CX - 120, GROUND_Y, CZ + 70);
    parent.add(t);
  }

  // --- Jin Mao Tower (421 m real): pagoda-style stepped setbacks + spire
  {
    const t = new THREE.Group();
    let y = 0;
    let r = 22;
    for (let k = 0; k < 6; k++) {
      const h = 26 - k * 1.5;
      const tier = new THREE.Mesh(new THREE.BoxGeometry(r, h, r), glassMat);
      tier.position.y = y + h / 2;
      t.add(tier);
      const lip = new THREE.Mesh(new THREE.BoxGeometry(r + 2.4, 1.6, r + 2.4), steelMat);
      lip.position.y = y + h;
      t.add(lip);
      y += h;
      r *= 0.84;
    }
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 3.4, 40, 6), steelMat);
    spire.position.y = y + 20;
    t.add(spire);
    t.position.set(CX - 210, GROUND_Y, CZ - 60);
    parent.add(t);
  }

  // --- Oriental Pearl Tower (468 m real): tripod legs, lower/upper spheres and antenna spire
  {
    const t = new THREE.Group();
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + 0.4;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 3.0, 62, 6), pinkMat);
      leg.position.set(Math.cos(a) * 9, 30, Math.sin(a) * 9);
      leg.rotation.set(Math.sin(a) * 0.28, 0, -Math.cos(a) * 0.28);
      t.add(leg);
    }
    const lower = new THREE.Mesh(new THREE.SphereGeometry(11, 14, 10), pinkMat);
    lower.position.y = 46;
    t.add(lower);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.8, 66, 8), steelMat);
    shaft.position.y = 82;
    t.add(shaft);
    const upper = new THREE.Mesh(new THREE.SphereGeometry(6.4, 12, 9), pinkMat);
    upper.position.y = 118;
    t.add(upper);
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 1.6, 46, 6), steelMat);
    spire.position.y = 145;
    t.add(spire);
    t.position.set(CX + 130, GROUND_Y, CZ + 130);
    parent.add(t);
  }

  // --- 56 generic Lujiazui / Pudong towers (single InstancedMesh)
  {
    const COUNT = 56;
    const towers = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), COUNT);
    const palette = [0x9fb3c8, 0xb7c4d3, 0x8ea4bb, 0xc9d4e0, 0x7f95ad, 0xd8cdb8].map((v) => new THREE.Color(v));
    const dummy = new THREE.Object3D();
    let seed = 907;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < COUNT; i++) {
      const x = CX - 480 + rnd() * 960;
      const z = CZ - 260 + rnd() * 620;
      const w = 20 + rnd() * 26;
      const d = 20 + rnd() * 26;
      const h = 38 + rnd() * rnd() * 128;
      dummy.position.set(x, GROUND_Y + h / 2, z);
      dummy.scale.set(w, h, d);
      dummy.rotation.set(0, rnd() * 0.5, 0);
      dummy.updateMatrix();
      towers.setMatrixAt(i, dummy.matrix);
      towers.setColorAt(i, palette[i % palette.length]);
    }
    towers.instanceMatrix.needsUpdate = true;
    if (towers.instanceColor) towers.instanceColor.needsUpdate = true;
    parent.add(towers);
  }
}

/**
 * Real 1:1 Shanghai International Circuit (Chinese GP, 5,451 m, 16 turns, clockwise).
 * Marshland identity: lush Jiading turf, canal pond inside the loop, red/gold run-off stripes,
 * white "wing" main grandstand opposite the 11-garage pit building, Lujiazui skyline on the horizon.
 */
export function createShanghaiTrack(): BahrainTrack {
  const group = new THREE.Group();

  const profile = buildShanghaiTrackProfile();
  const {
    curve,
    length,
    curvatureProfile,
    getTargetSpeedKmh: speedAt,
    getCurvatureAt,
    getIdealLaneAt,
    getHalfWidthAt,
  } = profile;
  const SPEED_BINS = SHANGHAI_SPEED_BINS;

  // Coarse samples for safe distance checks (zero prop overlap with asphalt)
  const coarse: { x: number; z: number }[] = [];
  for (let i = 0; i < 560; i++) {
    const p = curve.getPointAt(i / 560);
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

  // ---- Jiading Marshland Floor (world-space UVs, tile = 30 m)
  const grassTex = makeGrassTexture();
  const grassMat = new THREE.MeshLambertMaterial({ map: grassTex });
  const groundGeo = new THREE.PlaneGeometry(4200, 4200, 1, 1);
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

  // ---- Canal pond inside the circuit loop (stylized marshland water body)
  {
    const waterMat = new THREE.MeshPhongMaterial({
      color: 0x2c6f8f,
      specular: new THREE.Color(0xa5dcff),
      shininess: 110,
      side: THREE.DoubleSide,
    });
    const flatUpNormals = (n: number) => {
      const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) arr[i * 3 + 1] = 1;
      return arr;
    };
    const lakePos: number[] = [POND_X, POND_Y, POND_Z];
    const lakeIdx: number[] = [];
    const NL = 76;
    const c = Math.cos(POND_YAW);
    const s = Math.sin(POND_YAW);
    for (let k = 0; k < NL; k++) {
      const a = (k / NL) * Math.PI * 2;
      const wobble = 1 + 0.1 * Math.sin(3 * a + 0.7) + 0.05 * Math.cos(5 * a + 1.3);
      const lx = Math.cos(a) * POND_MAJOR * wobble;
      const lz = Math.sin(a) * POND_MINOR * wobble;
      lakePos.push(POND_X + lx * c - lz * s, POND_Y, POND_Z + lx * s + lz * c);
      // Closed fan: clamp the wrap-around index to 1 (never NL + 1 -> out-of-range vertex).
      if (k < NL - 1) lakeIdx.push(0, k + 2, k + 1);
      else lakeIdx.push(0, 1, NL);
    }
    const lakeGeo = new THREE.BufferGeometry();
    lakeGeo.setAttribute('position', new THREE.Float32BufferAttribute(lakePos, 3));
    lakeGeo.setIndex(lakeIdx);
    lakeGeo.setAttribute('normal', new THREE.Float32BufferAttribute(flatUpNormals(lakePos.length / 3), 3));
    group.add(new THREE.Mesh(lakeGeo, waterMat));
  }

  // ---- Lujiazui skyline on the north-east horizon
  addLujiazuiSkyline(group);

  // ---- Track Ribbons (1500 segments for silky-smooth corners, variable asphalt width)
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

    const hw = getHalfWidthAt(t);
    const at = (off: number, y: number, arr: number[]) => arr.push(pt.x + side.x * off, pt.y + y, pt.z + side.z * off);

    // road (L, R)
    at(-hw, 0.08, road.pos);
    at(hw, 0.08, road.pos);
    road.uv.push(0, dist / 14, 1, dist / 14);

    // white lines (Lout, Lin, Rin, Rout)
    at(-hw, 0.11, line.pos);
    at(-hw + LINE_WIDTH, 0.11, line.pos);
    at(hw - LINE_WIDTH, 0.11, line.pos);
    at(hw, 0.11, line.pos);

    // kerbs (Lout, Lin, Rin, Rout)
    at(-hw - KERB_WIDTH, 0.125, kerb.pos);
    at(-hw, 0.125, kerb.pos);
    at(hw, 0.125, kerb.pos);
    at(hw + KERB_WIDTH, 0.125, kerb.pos);
    const kv = dist / 3.0;
    kerb.uv.push(0, kv, 1, kv, 1, kv, 0, kv);

    // Shanghai painted run-off apron (Lout, Lin, Rin, Rout).
    // Around the pit complex the inside apron stops at the pit wall and the elevation-following
    // pit-lane ribbon takes over, so the surface never floats above the main straight.
    const ao = hw + KERB_WIDTH;
    const pitZone = inPitLaneZone(t);
    const innerApronEdge = pitZone ? PIT_INNER_LAT : ao + APRON_WIDTH;
    at(-ao - APRON_WIDTH, 0.04, apron.pos);
    at(-ao, 0.04, apron.pos);
    at(ao, 0.04, apron.pos);
    at(innerApronEdge, 0.04, apron.pos);
    const av = dist / 12;
    apron.uv.push(1, av, 0, av, 0, av, 1, av);

    // terrain skirt from apron edge down to the marshland floor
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
      // Kerbs selectively on corners/braking zones/apexes/exits (real Shanghai style)
      if (speedAt(t) < 215) {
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

  // ---- Main Straight, Pit Complex & Paddock Landmarks (1:1 Shanghai Layout)
  const sfPt = curve.getPointAt(SF_T);
  const sfTan = curve.getTangentAt(SF_T).normalize();
  const sfSide = new THREE.Vector3().crossVectors(sfTan, up).normalize();
  const sfYaw = Math.atan2(sfTan.x, sfTan.z);
  const SF_HALF_WIDTH = getHalfWidthAt(SF_T); // 16 m wide S/F straight (main straight zone)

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

  // Shanghai pit lane sits on the INSIDE (right-hand side towards T1): positive lateral offsets.
  // Satellite measurement (Esri z19): pit wall ~+9 m, fast lane +14.2, box lane +20.0, garages ~+23 m.
  const FAST_LANE_OFFSET = 14.2;
  const BOX_LANE_OFFSET = 20.0;
  const PIT_ENTRY_T = 0.9742;
  const WALL_START_T = 0.99;
  const WALL_END_T = 0.112;
  const PIT_EXIT_T = 0.1172;
  const GARAGE_FRONT_LAT = 23.2;

  const pitAsphaltMat = new THREE.MeshPhongMaterial({
    color: 0x2e333d,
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

  // Elevation-following Pit Lane asphalt ribbon (tapers in from the track edge at entry & exit)
  const PIT_TAPER_OPEN = 0.2;
  const PIT_TAPER_CLOSE = 0.86;
  const mainStraightHalf = getHalfWidthAt(SF_T);
  buildTrackSurfaceRibbon(PIT_LANE_START_T, PIT_LANE_END_T, 60, pitAsphaltMat, 0.075, (u) => {
    const openU = u < PIT_TAPER_OPEN ? u / PIT_TAPER_OPEN : u > PIT_TAPER_CLOSE ? (1 - u) / (1 - PIT_TAPER_CLOSE) : 1;
    const ease = openU * openU * (3 - 2 * openU);
    return [
      THREE.MathUtils.lerp(mainStraightHalf + 0.05, PIT_INNER_LAT, ease),
      THREE.MathUtils.lerp(mainStraightHalf + 0.85, PIT_OUTER_LAT, ease),
    ];
  });

  // Fast-lane divider (between fast lane 14.2 m and working lane 20.0 m)
  buildTrackSurfaceRibbon(
    PIT_LANE_START_T + 0.02,
    PIT_LANE_END_T - 0.02,
    36,
    new THREE.MeshBasicMaterial({ color: 0xf1f5f9, side: THREE.DoubleSide }),
    0.086,
    () => [17.0, 17.22],
  );

  // Pit speed limit lines (transverse across the pit lane at entry & exit, 80 km/h limit)
  const pitLineMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide });
  buildTrackSurfaceRibbon(0.9820, 0.9823, 1, pitLineMat, 0.095, () => [PIT_INNER_LAT, PIT_OUTER_LAT]);
  buildTrackSurfaceRibbon(0.1055, 0.1058, 1, pitLineMat, 0.095, () => [PIT_INNER_LAT, PIT_OUTER_LAT]);

  // Sculpted Shanghai Pit Wall ribbon (hugs the elevation between pit entry and exit)
  const pitWallMat = new THREE.MeshLambertMaterial({ color: 0xe8edf4, side: THREE.DoubleSide });
  buildTrackWallRibbon(WALL_START_T, WALL_END_T, PIT_INNER_LAT, 0.3, 0.02, 1.22, pitWallMat, 26);
  const pitWallStripeMat = new THREE.MeshBasicMaterial({ color: 0xc8102e, side: THREE.DoubleSide });
  buildTrackWallRibbon(WALL_START_T, WALL_END_T, PIT_INNER_LAT, 0.36, 0.97, 0.2, pitWallStripeMat, 26);
  const pitWallGoldMat = new THREE.MeshBasicMaterial({ color: 0xffd100, side: THREE.DoubleSide });
  buildTrackWallRibbon(WALL_START_T, WALL_END_T, PIT_INNER_LAT, 0.36, 0.77, 0.1, pitWallGoldMat, 26);

  // Pit Wall Command Gantries (3 team command stands along the pit wall)
  const canopyMat = new THREE.MeshLambertMaterial({ color: 0x131926 });
  const screenMat = new THREE.MeshBasicMaterial({ color: 0x00d2ff });
  const steelMat = new THREE.MeshLambertMaterial({ color: 0x64748b });
  for (const standZ of [-150, -40, 70]) {
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 24), canopyMat);
    placeAlong(roof, PIT_INNER_LAT, standZ, sfPt.y + 3.4);
    const screens = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, 20), screenMat);
    placeAlong(screens, PIT_INNER_LAT + 0.85, standZ, sfPt.y + 1.95);
    for (const dz of [-10, 0, 10]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.2, 0.22), steelMat);
      placeAlong(post, PIT_INNER_LAT, standZ + dz, sfPt.y + 2.25);
    }
  }

  // ---- 2-Story Shanghai Pit Building, Paddock Club & Podium Overhang
  const pitStoneMat = new THREE.MeshLambertMaterial({ color: 0xdbe3ec });
  const pitDarkMat = new THREE.MeshLambertMaterial({ color: 0x1e2532 });
  const vipGlassMat = new THREE.MeshPhongMaterial({
    color: 0x16263f,
    specular: new THREE.Color(0x7dd3fc),
    shininess: 90,
  });
  const cnRedMat = new THREE.MeshLambertMaterial({ color: 0xc8102e });
  const cnGoldMat = new THREE.MeshLambertMaterial({ color: 0xffd100 });
  const woodMat = new THREE.MeshLambertMaterial({ color: 0x8a5a33 });

  // Grounded concrete plinth under pit building (strictly behind pit box lane!)
  const pitDrop = Math.max(0.5, sfPt.y - GROUND_Y + 0.5);
  const pitPlinth = new THREE.Mesh(new THREE.BoxGeometry(16, pitDrop + 0.4, 306), pitDarkMat);
  placeAlong(pitPlinth, GARAGE_FRONT_LAT + 14.5, 0, sfPt.y - pitDrop * 0.5 + 0.05);

  // Ground floor garage block (front face at GARAGE_FRONT_LAT 23.2 m)
  const pitBuildingLower = new THREE.Mesh(new THREE.BoxGeometry(15, 6.2, 310), pitStoneMat);
  placeAlong(pitBuildingLower, GARAGE_FRONT_LAT + 7.5, 0, sfPt.y + 3.1);

  // Upper Paddock Club hospitality floor with panoramic dark-blue glass
  const pitUpperGlass = new THREE.Mesh(new THREE.BoxGeometry(13.8, 4.4, 300), vipGlassMat);
  placeAlong(pitUpperGlass, GARAGE_FRONT_LAT + 8.0, 0, sfPt.y + 8.4);

  // Cantilevered Paddock Club roof slab + Chinese red/gold trim
  const pitRoofSlab = new THREE.Mesh(new THREE.BoxGeometry(19.5, 0.9, 318), pitStoneMat);
  placeAlong(pitRoofSlab, GARAGE_FRONT_LAT + 7.6, 0, sfPt.y + 11.0);
  const pitRoofBand = new THREE.Mesh(new THREE.BoxGeometry(20.0, 0.65, 318), cnRedMat);
  placeAlong(pitRoofBand, GARAGE_FRONT_LAT + 7.6, 0, sfPt.y + 11.65);
  const pitRoofGold = new THREE.Mesh(new THREE.BoxGeometry(11.0, 0.22, 318), cnGoldMat);
  placeAlong(pitRoofGold, GARAGE_FRONT_LAT + 7.6, 0, sfPt.y + 12.08);

  // Rooftop SHANGHAI landmark sign facing the main straight
  const roofSign = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 3.4, 96),
    new THREE.MeshBasicMaterial({ map: makeBannerTexture('SHANGHAI · CHINESE GP 2026', '#8f0f1f', '#ffffff', '#ffd100') }),
  );
  placeAlong(roofSign, GARAGE_FRONT_LAT + 5.1, 0, sfPt.y + 14.2);

  // Podium Balcony overhanging Start/Finish
  const podiumDeck = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.8, 22), pitDarkMat);
  placeAlong(podiumDeck, GARAGE_FRONT_LAT - 0.6, 0, sfPt.y + 6.4);
  const podiumBack = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 3.8, 20),
    new THREE.MeshBasicMaterial({ map: makeBannerTexture('CHINESE GP · PODIUM', '#8f0f1f', '#ffffff', '#ffd100') }),
  );
  placeAlong(podiumBack, GARAGE_FRONT_LAT + 2.1, 0, sfPt.y + 8.4);

  // ---- Paddock Village Behind Pit Building (paved paddock, team pavilions, trucks & fan zone)
  const paddockPlaza = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 340),
    new THREE.MeshLambertMaterial({ color: 0x4b5563 }),
  );
  paddockPlaza.geometry.rotateX(-Math.PI / 2);
  placeAlong(paddockPlaza, GARAGE_FRONT_LAT + 46, 0, GROUND_Y + 0.02);

  const villaMat = new THREE.MeshLambertMaterial({ color: 0xf1f5f9 });
  const villaRoofMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
  const truckMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });

  // 11 Team Garages & Pit Boxes in the Inner Working Lane + Matching Paddock Pavilions Behind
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
    placeAlong(fascia, GARAGE_FRONT_LAT - 0.15, along, sfPt.y + 5.2);

    // Recessed Garage Door Bay + Interior Overhead Fluorescent Strip
    const bay = new THREE.Mesh(new THREE.BoxGeometry(0.45, 4.1, 15.5), bayDoorMat);
    placeAlong(bay, GARAGE_FRONT_LAT - 0.15, along, sfPt.y + 2.05);
    const bayLight = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 12.5), bayGlowMat);
    placeAlong(bayLight, GARAGE_FRONT_LAT - 0.22, along, sfPt.y + 3.85);

    // Overhead Pit Air-Hose Boom Gantry Arm (spans out over the pit box)
    const arm = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.26, 0.42), rigMat);
    placeAlong(arm, BOX_LANE_OFFSET + 1.4, along, sfPt.y + 4.35);
    const armLed = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 0.1, 0.48),
      new THREE.MeshBasicMaterial({ color: team.color }),
    );
    placeAlong(armLed, BOX_LANE_OFFSET + 1.4, along, sfPt.y + 4.2);

    // Painted Pit Box Markings in Inner Working Lane (+20.0 m)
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

    // Matching Paddock Pavilion & Team Transporter behind Pit Building (anchored to the ground)
    const villa = new THREE.Mesh(new THREE.BoxGeometry(16, 6.2, 17), villaMat);
    placeAlong(villa, GARAGE_FRONT_LAT + 34, along, GROUND_Y + 3.1);
    const villaTimber = new THREE.Mesh(new THREE.BoxGeometry(16.4, 1.8, 17.4), woodMat);
    placeAlong(villaTimber, GARAGE_FRONT_LAT + 34, along, GROUND_Y + 3.9);
    const villaRoof = new THREE.Mesh(new THREE.ConeGeometry(12.6, 3.4, 4), villaRoofMat);
    villaRoof.rotation.y = Math.PI / 4;
    placeAlong(villaRoof, GARAGE_FRONT_LAT + 34, along, GROUND_Y + 7.9);
    const villaTrim = new THREE.Mesh(
      new THREE.BoxGeometry(16.4, 0.55, 17.4),
      new THREE.MeshBasicMaterial({ color: team.color }),
    );
    placeAlong(villaTrim, GARAGE_FRONT_LAT + 34, along, GROUND_Y + 6.15);

    const truck = new THREE.Mesh(new THREE.BoxGeometry(3.0, 3.8, 12.5), truckMat);
    placeAlong(truck, GARAGE_FRONT_LAT + 52, along, GROUND_Y + 1.9);
    const truckStripe = new THREE.Mesh(
      new THREE.BoxGeometry(3.08, 0.55, 12.0),
      new THREE.MeshBasicMaterial({ color: team.color }),
    );
    placeAlong(truckStripe, GARAGE_FRONT_LAT + 52, along, GROUND_Y + 2.6);
  });

  // ---- Checkered Start / Finish Line & 22 Staggered Grid Boxes aligned to curve (Art. B5.1.2)
  const sfLine = new THREE.Mesh(
    new THREE.PlaneGeometry(SF_HALF_WIDTH * 2, 1.8),
    new THREE.MeshBasicMaterial({ map: makeCheckeredLineTexture() }),
  );
  sfLine.geometry.rotateX(-Math.PI / 2);
  placeAlong(sfLine, 0, 0, sfPt.y + 0.125);

  const gFrontGeo = new THREE.PlaneGeometry(2.5, 0.36);
  gFrontGeo.rotateX(-Math.PI / 2);
  const gSideGeo = new THREE.PlaneGeometry(0.28, 3.6);
  gSideGeo.rotateX(-Math.PI / 2);

  for (let g = 0; g < 22; g++) {
    const gx = g % 2 === 0 ? -2.6 : 2.6;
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
  const gantryTex = makeBannerTexture('CHINESE GP · SHANGHAI 2026', '#8f0f1f', '#ffffff', '#ffd100');
  const gantry = new THREE.Mesh(
    new THREE.BoxGeometry(25, 2.6, 2.4),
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
  for (const dx of [-12.0, 12.0]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(1.1, 9.6, 1.3), pitDarkMat);
    placeAlong(leg, dx, 0, sfPt.y + 4.8);
  }

  // ---- Shanghai Arched Sponsor Overpass Bridges (after T4 + back straight)
  const buildBridge = (tPos: number, label: string, accent: string) => {
    const bp = curve.getPointAt(tPos);
    const bt = curve.getTangentAt(tPos).normalize();
    const byaw = Math.atan2(bt.x, bt.z);
    const bGrp = new THREE.Group();
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(30, 3.2, 6.2),
      new THREE.MeshBasicMaterial({ map: makeBannerTexture(label, '#8f0f1f', '#ffffff', accent) }),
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
  buildBridge(0.235, 'SHANGHAI · FORMULA 1', '#ffd100');
  buildBridge(0.72, 'CHINESE GP · LIVE', '#c8102e');

  // ---- Shanghai landmark sign on the marshland overlooking the T1-T2 tightening right
  {
    const bt = 0.155;
    const bp = curve.getPointAt(bt);
    const btan = curve.getTangentAt(bt).normalize();
    const bside = new THREE.Vector3().crossVectors(btan, up).normalize();
    const out = Math.sign(curvatureProfile[Math.floor(bt * SPEED_BINS) % SPEED_BINS]) || 1;
    let off = 105;
    let bx = bp.x + bside.x * out * off;
    let bz = bp.z + bside.z * out * off;
    while (minDistToTrack(bx, bz) < 66 || pondEllipseDist(bx, bz) < 1.2) {
      off += 12;
      bx = bp.x + bside.x * out * off;
      bz = bp.z + bside.z * out * off;
    }
    const sign = createShanghaiSign();
    sign.position.set(bx, GROUND_Y + 4, bz);
    sign.rotation.y = Math.atan2(bp.x - bx, bp.z - bz);
    group.add(sign);
  }

  // ---- Braking Marker Boards (150 m, 100 m, 50 m) into the four real heavy braking zones:
  // T1 (tightening right), T6 (hairpin), T14 (hairpin) and T16 (final left).
  const boardMats = [150, 100, 50].map((m) => ({
    dist: m,
    mat: new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(m) }),
  }));
  const boardGeo = new THREE.BoxGeometry(1.5, 1.35, 0.16);
  const brakingApexTs = [0.1417, 0.3194, 0.9083, 0.975];
  for (const apexT of brakingApexTs) {
    for (const bm of boardMats) {
      const bt = (apexT - bm.dist / length + 1) % 1;
      curve.getPointAt(bt, pt);
      curve.getTangentAt(bt, tan).normalize();
      side.crossVectors(tan, up).normalize();
      const halfW = getHalfWidthAt(bt);
      const bx = pt.x - side.x * (halfW + 3.4);
      const bz = pt.z - side.z * (halfW + 3.4);
      const board = new THREE.Mesh(boardGeo, bm.mat);
      board.position.set(bx, pt.y + 1.15, bz);
      board.rotation.y = Math.atan2(tan.x, tan.z);
      group.add(board);
    }
  }

  // ---- White "wing" Main Grandstand (Section A, outside of the main straight opposite the pits)
  // + the seven real OSM grandstands B1 / B3 / H / K / J / F / L placed from their footprints.
  const crowdMat = new THREE.MeshLambertMaterial({ map: makeCrowdTexture() });
  const standMats = {
    concrete: new THREE.MeshLambertMaterial({ color: 0x5c6678 }),
    roof: new THREE.MeshLambertMaterial({ color: 0xf4f7fb }),
    steel: new THREE.MeshLambertMaterial({ color: 0x94a3b8 }),
    glass: vipGlassMat,
    accentRed: cnRedMat,
    accentGold: cnGoldMat,
  };
  const stands: THREE.Group[] = [];
  const shClear = createTrackClearanceHelper(
    curve,
    getHalfWidthAt,
    KERB_WIDTH,
    { entryT: PIT_LANE_START_T, exitT: PIT_LANE_END_T, fastLat: 14.2, boxLat: 20.0 },
    1200,
  );
  const placeStandAtT = (t: number, sideSign: number, w: number, d: number, h: number, isMain = false, minOff = 34) => {
    const p = curve.getPointAt(t);
    const tg = curve.getTangentAt(t).normalize();
    const s = new THREE.Vector3().crossVectors(tg, up).normalize().multiplyScalar(sideSign);
    let off = minOff;
    let x = p.x + s.x * off;
    let z = p.z + s.z * off;
    while (pondEllipseDist(x, z) < 1.18 && off < 180) {
      off += 4;
      x = p.x + s.x * off;
      z = p.z + s.z * off;
    }
    const yaw = Math.atan2(-s.x, -s.z);
    const pushRes = shClear.pushBoxClear(x, z, yaw, w + 2, d + 2, s.x, s.z, 6.0, 140);
    if (!pushRes.ok) return;
    const stand = createShanghaiGrandstand(w, d, h, crowdMat, standMats, isMain);
    stand.position.set(pushRes.x, GROUND_Y + 0.5, pushRes.z);
    stand.rotation.y = yaw;
    group.add(stand);
    stands.push(stand);
  };

  placeStandAtT(0.04, -1, 230, 30, 23, true, 40); // Main "wing" Grandstand (Section A)

  const nearestOnTrack = (x: number, z: number) => {
    let bi = 0;
    let bd = Infinity;
    for (let i = 0; i < coarse.length; i++) {
      const d = (coarse[i].x - x) ** 2 + (coarse[i].z - z) ** 2;
      if (d < bd) {
        bd = d;
        bi = i;
      }
    }
    const t = bi / coarse.length;
    const p = curve.getPointAt(t);
    const tg = curve.getTangentAt(t).normalize();
    const lat = (x - p.x) * -tg.z + (z - p.z) * tg.x;
    return { t, lat };
  };
  for (const st of OSM_STANDS) {
    const { t, lat } = nearestOnTrack(st.x, st.z);
    const sideSign = lat >= 0 ? 1 : -1;
    // Keep stands within 30-68 m of the centreline (the OSM centroid of Section J sits 118 m out).
    const minOff = Math.min(68, Math.max(30, Math.abs(lat)));
    placeStandAtT(t, sideSign, st.w, st.d, st.h, false, minOff);
  }

  // 3D Chibi-style spectators on all stands (single InstancedMesh — super lightweight!)
  const perStand = 130;
  const specGeo = new THREE.BoxGeometry(0.85, 1.35, 0.85);
  const spec = new THREE.InstancedMesh(specGeo, new THREE.MeshLambertMaterial(), perStand * stands.length);
  const palette = [0xc8102e, 0xffd100, 0xf8fafc, 0xe11d48, 0x2563eb, 0x10b981, 0xec4899].map((c) => new THREE.Color(c));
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

  // ---- Continuous Shanghai TecPro Barriers — single InstancedMesh (red / gold / white)
  const barrierStep = 6;
  const maxBarriers = Math.ceil(length / barrierStep) * 2;
  const barriers = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.95, 1.15, barrierStep * 0.98),
    new THREE.MeshLambertMaterial(),
    maxBarriers,
  );
  const bColors = [new THREE.Color(0xc8102e), new THREE.Color(0xffd100), new THREE.Color(0xf4f6f8), new THREE.Color(0x1e293b)];
  let bc = 0;
  for (let d = 0; d < length; d += barrierStep) {
    const t = d / length;
    curve.getPointAt(t, pt);
    curve.getTangentAt(t, tan).normalize();
    side.crossVectors(tan, up).normalize();
    const barrierOffset = getHalfWidthAt(t) + KERB_WIDTH + APRON_WIDTH + 0.6;
    for (const sgn of [-1, 1]) {
      // The pit lane sits on the INSIDE (+1 side) around S/F: leave it open for the pit complex
      if (sgn === 1 && inPitLaneZone(t)) continue;
      const x = pt.x + side.x * barrierOffset * sgn;
      const z = pt.z + side.z * barrierOffset * sgn;
      if (minDistToTrack(x, z) < barrierOffset - 1.5) continue;
      if (pondEllipseDist(x, z) < 1.02) continue;
      dummy.position.set(x, pt.y + 0.58, z);
      dummy.rotation.set(0, Math.atan2(tan.x, tan.z), 0);
      dummy.scale.set(1, 1, 1);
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

  // ---- 36 Floodlight Towers (InstancedMesh = only 3 draw calls total)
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
    const barrierOffset = getHalfWidthAt(t) + KERB_WIDTH + APRON_WIDTH + 0.6;
    const off = sgn * (barrierOffset + 6.5);
    const x = pt.x + side.x * off;
    const z = pt.z + side.z * off;
    if (minDistToTrack(x, z) < barrierOffset + 3) continue;
    if (pondEllipseDist(x, z) < 1.05) continue;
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

  // ---- Jiading Marshland Trees (3 InstancedMeshes: pale trunks + 2-tier willow/poplar canopies)
  const treeCount = 340;
  const trees = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.34, 0.6, 7.0, 6).translate(0, 3.5, 0),
    new THREE.MeshLambertMaterial({ color: 0x9b8b77 }),
    treeCount,
  );
  const lowCrownGeo = new THREE.SphereGeometry(1, 9, 7);
  lowCrownGeo.scale(4.0, 3.0, 4.0);
  lowCrownGeo.translate(0, 7.4, 0);
  const highCrownGeo = new THREE.SphereGeometry(1, 8, 6);
  highCrownGeo.scale(2.9, 2.2, 2.9);
  highCrownGeo.translate(1.2, 9.6, -0.8);
  const leafMat = new THREE.MeshLambertMaterial();
  const treesLow = new THREE.InstancedMesh(lowCrownGeo, leafMat, treeCount);
  const treesHigh = new THREE.InstancedMesh(highCrownGeo, leafMat, treeCount);
  const leafPalette = [0x6f9a5f, 0x5e8a52, 0x7ba368, 0x4f7a47].map((v) => new THREE.Color(v));
  let tc = 0;
  let treeSeed = 43;
  const trnd = () => {
    treeSeed = (treeSeed * 16807) % 2147483647;
    return treeSeed / 2147483647;
  };
  for (let tries = 0; tries < 7200 && tc < treeCount; tries++) {
    const ang = trnd() * Math.PI * 2;
    const rad = 210 + trnd() * 900;
    const x = Math.cos(ang) * rad * 0.95;
    const z = Math.sin(ang) * rad * 1.08;
    if (minDistToTrack(x, z) < 34) continue;
    if (pondEllipseDist(x, z) < 1.12) continue;
    if (Math.hypot(x - sfPt.x, z - sfPt.z) < 130) continue;
    if (x > 1000 || z < -1000) continue; // keep the Lujiazui skyline clear
    let hitsStand = false;
    for (const st of stands) {
      const box = (st.children[0] as THREE.Mesh).geometry as THREE.BoxGeometry;
      const clearR = Math.max(box.parameters.width, box.parameters.depth) * 0.58 + 14;
      if (Math.hypot(x - st.position.x, z - st.position.z) < clearR) {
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
    const col = leafPalette[Math.floor(trnd() * leafPalette.length) % leafPalette.length];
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

  // ---- Trackside Broadcast TV Camera Towers (10 authentic angles covering all 16 corners)
  const broadcastCams: BroadcastCam[] = [];
  const camSpec = [
    { t: 0.06, sideSign: 1, off: 28, h: 12, fov: 35 }, // Start/Finish straight & pit building
    { t: 0.135, sideSign: -1, off: 30, h: 15, fov: 31 }, // Turn 1 entry right-hander
    { t: 0.2, sideSign: -1, off: 30, h: 16, fov: 31 }, // Turn 3-4 hairpin complex
    { t: 0.319, sideSign: -1, off: 30, h: 14, fov: 32 }, // Turn 6 hairpin
    { t: 0.452, sideSign: -1, off: 30, h: 15, fov: 33 }, // Turn 8 high-speed chicane
    { t: 0.515, sideSign: -1, off: 30, h: 14, fov: 33 }, // Turn 9-10 double left
    { t: 0.6, sideSign: -1, off: 30, h: 14, fov: 32 }, // Turn 11-12 chicane
    { t: 0.72, sideSign: -1, off: 28, h: 13, fov: 34 }, // 1.175 km back straight
    { t: 0.908, sideSign: -1, off: 30, h: 14, fov: 32 }, // Turn 14-15 hairpin
    { t: 0.975, sideSign: -1, off: 29, h: 13, fov: 33 }, // Turn 16 final left / pit entry
  ];
  for (const spec of camSpec) {
    const p = curve.getPointAt(spec.t);
    const tg = curve.getTangentAt(spec.t).normalize();
    const s = new THREE.Vector3().crossVectors(tg, up).normalize().multiplyScalar(spec.sideSign);
    let off = spec.off;
    let x = p.x + s.x * off;
    let z = p.z + s.z * off;
    while ((minDistToTrack(x, z) < 22 || pondEllipseDist(x, z) < 1.02) && off < 95) {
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
    getHalfWidthAt,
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
    circuitLabel: 'CHINESE GP',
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
      pitAsphaltMat.color.setHex(0x2e333d).lerp(new THREE.Color(0x1a2230), w);
      pitAsphaltMat.specular.setHex(0x141b28).lerp(new THREE.Color(0x93c5fd), w);
      pitAsphaltMat.shininess = THREE.MathUtils.lerp(16, 100, w);
    },
    updateVisuals(dt: number) {
      visualClock += dt;
      // Lively Chinese crowd cheer bob on all grandstands
      spec.position.y = Math.sin(visualClock * 4.5) * 0.08;
    },
    getTargetSpeedKmh: speedAt,
    getCurvatureAt,
    getIdealLaneAt,
    isStraightAt(t: number) {
      return speedAt(t) > 270;
    },
  };
}
