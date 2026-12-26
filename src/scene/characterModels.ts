import * as THREE from 'three';

export const IRIDIUM_VISOR_PRESETS = [
  'electric-blue',
  'gold-orange',
  'magenta-pink',
  'silver-cyan',
  'smoked-dark',
] as const;

export type IridiumVisorPreset = (typeof IRIDIUM_VISOR_PRESETS)[number];

export interface DriverHelmetSpec {
  seed: string;
  primary: string;
  secondary: string;
  accent: string;
  code?: string;
}

export interface RaceSuitSpec {
  primary: string;
  secondary: string;
  accent: string;
  teamShort?: string;
  isPitCrew?: boolean;
}

export interface CanvasTextureBundle {
  texture: THREE.CanvasTexture;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
}

interface IridiumPalette {
  stops: [number, string][];
  browAccent: string;
  emissive: number;
}

const IRIDIUM_PALETTES: Record<IridiumVisorPreset, IridiumPalette> = {
  'electric-blue': {
    stops: [
      [0.0, '#07142e'],
      [0.24, '#0c4a8a'],
      [0.5, '#0ea5e9'],
      [0.74, '#38bdf8'],
      [1.0, '#0b1d42'],
    ],
    browAccent: '#38bdf8',
    emissive: 0x05182e,
  },
  'gold-orange': {
    stops: [
      [0.0, '#2a1204'],
      [0.25, '#9a3412'],
      [0.5, '#f59e0b'],
      [0.74, '#fde047'],
      [1.0, '#431407'],
    ],
    browAccent: '#fbbf24',
    emissive: 0x241103,
  },
  'magenta-pink': {
    stops: [
      [0.0, '#24071e'],
      [0.25, '#9d174d'],
      [0.52, '#ec4899'],
      [0.76, '#f472b6'],
      [1.0, '#2e0826'],
    ],
    browAccent: '#f472b6',
    emissive: 0x210618,
  },
  'silver-cyan': {
    stops: [
      [0.0, '#0f172a'],
      [0.26, '#475569'],
      [0.5, '#cffafe'],
      [0.74, '#67e8f9'],
      [1.0, '#1e293b'],
    ],
    browAccent: '#67e8f9',
    emissive: 0x091a20,
  },
  'smoked-dark': {
    stops: [
      [0.0, '#05080f'],
      [0.28, '#131d2e'],
      [0.5, '#2b3b54'],
      [0.72, '#152033'],
      [1.0, '#05080f'],
    ],
    browAccent: '#94a3b8',
    emissive: 0x04070d,
  },
};

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const denom = edge1 - edge0;
  if (Math.abs(denom) < 1e-6) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / denom);
  return t * t * (3 - 2 * t);
}

/** Deterministic FNV-1a unsigned 32-bit hash for per-driver helmet patterns and visor tints. */
export function hashDriverSeed(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Deterministically maps a driver seed onto one of the 4 vivid glossy iridium visor presets. */
export function pickIridiumPreset(seed: string): IridiumVisorPreset {
  const idx = hashDriverSeed(seed) % 4;
  return IRIDIUM_VISOR_PRESETS[idx];
}

function pickContrastInk(hex: string): string {
  const clean = hex.trim().replace('#', '');
  if (clean.length === 3 || clean.length === 6) {
    const full =
      clean.length === 3
        ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
        : clean;
    const r = parseInt(full.slice(0, 2), 16);
    const g = parseInt(full.slice(2, 4), 16);
    const b = parseInt(full.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      return lum > 0.58 ? '#0f172a' : '#f8fafc';
    }
  }
  return '#f8fafc';
}

function createCanvas2D(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  return { canvas, ctx };
}

/**
 * Pure procedural surface evaluator for a sculpted full-face F1 helmet facing +Z.
 * Shapes an aero dome, decisive protruding chin bar, flattened cheeks, visor eye-port recess,
 * subtle brow ridge, rear aero sweep, and clean neck collar cut.
 */
function evalSculptedHelmetPoint(
  ux: number,
  uy: number,
  uz: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  const az = Math.atan2(ux, uz);
  const absAz = Math.abs(az);
  const cosAz = Math.cos(az);
  const front = Math.max(0, cosAz);
  const rear = Math.max(0, -cosAz);
  const side = Math.abs(Math.sin(az));

  // Base aero egg shell
  let x = ux * 0.95;
  let y = uy * 0.98;
  let z = uz * 1.11;

  // Sculpted chin bar: decisive forward-protruding jaw with tapered lower cheeks
  const chinGate = smoothstep(-0.05, -0.22, uy);
  const chinBell = Math.exp(-Math.pow((uy + 0.44) / 0.28, 2));
  const chinW = chinGate * chinBell;
  const frontPow = Math.pow(front, 1.5);
  z += 0.25 * frontPow * chinW;
  x *= 1 - 0.14 * front * chinW;
  y -= 0.055 * front * chinW;

  // Flattened aerodynamic cheek panels
  const lowerW = smoothstep(0.22, -0.45, uy);
  x *= 1 - 0.085 * side * side * lowerW;

  // Subtle recessed visor eye-port + forward aero brow ridge
  const portW =
    smoothstep(-0.22, -0.1, uy) *
    smoothstep(0.32, 0.2, uy) *
    smoothstep(1.22, 0.85, absAz);
  const portScale = 1 - 0.032 * portW;
  x *= portScale;
  z *= portScale;

  const browW = Math.exp(-Math.pow((uy - 0.34) / 0.11, 2));
  z += 0.045 * front * browW;

  // Rear aero sweep tapering off the crown toward the spoiler mount
  const rearW = Math.exp(-Math.pow((uy - 0.08) / 0.52, 2));
  z -= 0.075 * rear * rearW;

  // Clean bottom neck opening so helmet clears the HANS collar naturally
  if (uy < -0.76) {
    const floorY = -0.76 * 0.98;
    y = floorY + (y - floorY) * 0.45;
  }

  return out.set(x, y, z);
}

/**
 * Creates a sculpted full-face F1 helmet shell geometry (indexed, seam on -Z rear, u=0.5 on +Z front).
 */
export function createSculptedHelmetGeometry(
  radius: number,
  variant: 'driver' | 'crew' = 'driver',
): THREE.BufferGeometry {
  const segsW = variant === 'driver' ? 20 : 14;
  const segsH = variant === 'driver' ? 14 : 10;
  const geo = new THREE.SphereGeometry(1, segsW, segsH, -Math.PI / 2);
  const pos = geo.attributes.position;
  const tmp = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const len = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1;
    evalSculptedHelmetPoint(vx / len, vy / len, vz / len, tmp);
    pos.setXYZ(i, tmp.x * radius, tmp.y * radius, tmp.z * radius);
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Creates a curved wrap-around glossy F1 visor conforming tightly to the sculpted eye-port (+Z front).
 */
export function createSculptedVisorGeometry(
  radius: number,
  variant: 'driver' | 'crew' = 'driver',
): THREE.BufferGeometry {
  const cols = variant === 'driver' ? 16 : 12;
  const rows = variant === 'driver' ? 5 : 4;
  const maxAz = variant === 'driver' ? 1.06 : 0.96;
  const stride = cols + 1;
  const vertCount = stride * (rows + 1);

  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];
  const tmp = new THREE.Vector3();

  let vi = 0;
  let uvi = 0;
  for (let j = 0; j <= rows; j++) {
    const v = j / rows;
    for (let i = 0; i <= cols; i++) {
      const u = i / cols;
      const az = (u * 2 - 1) * maxAz;
      const tSide = Math.abs(az) / maxAz;
      const yBot = -0.145 + 0.11 * tSide * tSide;
      const yTop = 0.275 - 0.075 * tSide * tSide;
      const ny = yBot + (yTop - yBot) * v;
      const rHoriz = Math.sqrt(Math.max(0.01, 1 - ny * ny));
      const ux = Math.sin(az) * rHoriz;
      const uz = Math.cos(az) * rHoriz;

      evalSculptedHelmetPoint(ux, ny, uz, tmp);
      const scale = radius * 1.042;
      positions[vi++] = tmp.x * scale;
      positions[vi++] = tmp.y * scale;
      positions[vi++] = tmp.z * scale + radius * 0.015 * Math.cos(az);

      uvs[uvi++] = u;
      uvs[uvi++] = v;
    }
  }

  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * stride + i;
      const b = a + 1;
      const c = (j + 1) * stride + i + 1;
      const d = (j + 1) * stride + i;
      // CCW outward (+Z) winding
      indices.push(a, b, c, a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Creates a sleek curved crescent rear ducktail aero spoiler hugging the rear (-Z) helmet dome.
 */
export function createHelmetSpoilerGeometry(radius: number): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(1, 1, 1, 6, 1, 2);
  const pos = geo.attributes.position;

  const halfW = 0.43 * radius;
  const zBackBase = -1.23 * radius;
  const depth = 0.3 * radius;
  const baseThick = 0.11 * radius;

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i); // -0.5 .. +0.5
    const py = pos.getY(i); // -0.5 .. +0.5
    const pz = pos.getZ(i); // -0.5 (trailing edge) .. +0.5 (leading edge against shell)

    const xNorm = px * 2; // -1 .. +1
    const zT = 0.5 - pz; // 0 = front leading edge, 1 = rear trailing lip
    const widthScale = 1 - 0.1 * zT;
    const x = xNorm * halfW * widthScale;

    // Curve tips forward to hug the rounded rear helmet shell
    const zCurve = xNorm * xNorm * 0.14 * radius;
    const z = zBackBase + (1 - zT) * depth + zCurve;

    // Taper thickness toward trailing lip and kick slightly upward like a ducktail winglet
    const thickScale = 1 - 0.52 * zT;
    const yKick = 0.16 * radius + 0.1 * radius * zT - 0.04 * xNorm * xNorm * radius;
    const y = yKick + py * baseThick * thickScale;

    pos.setXYZ(i, x, y, z);
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Paints a 128x64 glossy iridium F1 visor (NO cartoon eyes):
 * multi-stop metallic gradient, curved Fresnel tint, carbon Zylon brow strip,
 * crisp diagonal glass reflections, and temple tear-off posts.
 */
export function paintIridiumVisorCanvas(
  ctx: CanvasRenderingContext2D,
  preset: IridiumVisorPreset,
): void {
  const pal = IRIDIUM_PALETTES[preset] ?? IRIDIUM_PALETTES['electric-blue'];
  const w = 128;
  const h = 64;

  ctx.clearRect(0, 0, w, h);

  // 1. Horizontal iridium metallic sheen
  const horiz = ctx.createLinearGradient(0, 0, w, h * 0.25);
  for (const [stop, color] of pal.stops) {
    horiz.addColorStop(stop, color);
  }
  ctx.fillStyle = horiz;
  ctx.fillRect(0, 0, w, h);

  // 2. Vertical curved-glass Fresnel darkening
  const fresnel = ctx.createLinearGradient(0, 0, 0, h);
  fresnel.addColorStop(0.0, 'rgba(4, 8, 18, 0.44)');
  fresnel.addColorStop(0.32, 'rgba(4, 8, 18, 0.06)');
  fresnel.addColorStop(0.68, 'rgba(4, 8, 18, 0.04)');
  fresnel.addColorStop(1.0, 'rgba(4, 8, 18, 0.46)');
  ctx.fillStyle = fresnel;
  ctx.fillRect(0, 0, w, h);

  // 3. Top Zylon carbon brow strip + thin metallic pinstripe
  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, w, 8);
  ctx.fillStyle = pal.browAccent;
  ctx.fillRect(0, 8, w, 2);

  // 4. Primary & secondary crisp diagonal specular glass streaks
  ctx.fillStyle = 'rgba(255, 255, 255, 0.56)';
  ctx.beginPath();
  ctx.moveTo(24, 10);
  ctx.lineTo(44, 10);
  ctx.lineTo(28, h);
  ctx.lineTo(10, h);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(224, 242, 254, 0.34)';
  ctx.beginPath();
  ctx.moveTo(50, 10);
  ctx.lineTo(56, 10);
  ctx.lineTo(40, h);
  ctx.lineTo(34, h);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.beginPath();
  ctx.moveTo(88, 10);
  ctx.lineTo(97, 10);
  ctx.lineTo(83, h);
  ctx.lineTo(74, h);
  ctx.closePath();
  ctx.fill();

  // 5. Lower curved rim glint
  ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.fillRect(18, h - 5, w - 36, 2);

  // 6. Metallic temple tear-off posts
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(10, 32, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(118, 32, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.arc(10, 32, 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(118, 32, 1.5, 0, Math.PI * 2);
  ctx.fill();
}

export function makeIridiumVisorTexture(preset: IridiumVisorPreset): CanvasTextureBundle {
  const { canvas, ctx } = createCanvas2D(128, 64);
  if (ctx) paintIridiumVisorCanvas(ctx, preset);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return { texture, canvas, ctx };
}

export function createIridiumVisorMaterial(preset: IridiumVisorPreset): THREE.MeshPhongMaterial {
  const pal = IRIDIUM_PALETTES[preset] ?? IRIDIUM_PALETTES['electric-blue'];
  const { texture } = makeIridiumVisorTexture(preset);
  return new THREE.MeshPhongMaterial({
    map: texture,
    color: 0xffffff,
    specular: 0xffffff,
    shininess: 145,
    emissive: pal.emissive,
    side: THREE.DoubleSide,
  });
}

/**
 * Paints a deterministic 256x128 driver helmet livery matching createSculptedHelmetGeometry UVs
 * (x=128 front +Z, x=64/192 cheeks, x=0/256 rear -Z, y=0 crown, y=128 chin).
 */
export function paintDriverHelmetCanvas(
  ctx: CanvasRenderingContext2D,
  spec: DriverHelmetSpec,
): void {
  const w = 256;
  const h = 128;
  const hash = hashDriverSeed(spec.seed || spec.code || 'F1');
  const style = hash % 4;
  const swapBase = ((hash >>> 3) & 1) === 1;

  const base = swapBase ? spec.primary : spec.accent || spec.primary;
  const alt = swapBase ? spec.accent || spec.secondary : spec.primary;
  const hi = spec.secondary || '#f8fafc';

  // Base coat
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical glossy sheen
  const sheen = ctx.createLinearGradient(0, 0, 0, h);
  sheen.addColorStop(0.0, 'rgba(255, 255, 255, 0.22)');
  sheen.addColorStop(0.45, 'rgba(255, 255, 255, 0.0)');
  sheen.addColorStop(1.0, 'rgba(0, 0, 0, 0.30)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);

  if (style === 0) {
    // Dual racing stripes over crown + swept cheek speed-slashes
    ctx.fillStyle = alt;
    ctx.fillRect(108, 0, 14, h);
    ctx.fillRect(134, 0, 14, h);
    ctx.fillStyle = hi;
    ctx.fillRect(122, 0, 12, h);

    for (const dir of [-1, 1]) {
      const cx = dir < 0 ? 52 : 204;
      ctx.fillStyle = alt;
      ctx.beginPath();
      ctx.moveTo(cx - dir * 32, 30);
      ctx.lineTo(cx + dir * 24, 18);
      ctx.lineTo(cx + dir * 36, 36);
      ctx.lineTo(cx - dir * 20, 52);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = hi;
      ctx.beginPath();
      ctx.moveTo(cx - dir * 38, 66);
      ctx.lineTo(cx + dir * 22, 54);
      ctx.lineTo(cx + dir * 30, 68);
      ctx.lineTo(cx - dir * 28, 82);
      ctx.closePath();
      ctx.fill();
    }
  } else if (style === 1) {
    // Forward-pointing geometric chevrons on crown & angular side wings
    ctx.fillStyle = alt;
    ctx.beginPath();
    ctx.moveTo(128, 42);
    ctx.lineTo(74, 4);
    ctx.lineTo(96, 4);
    ctx.lineTo(128, 26);
    ctx.lineTo(160, 4);
    ctx.lineTo(182, 4);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = hi;
    ctx.beginPath();
    ctx.moveTo(128, 22);
    ctx.lineTo(96, 0);
    ctx.lineTo(116, 0);
    ctx.lineTo(128, 10);
    ctx.lineTo(140, 0);
    ctx.lineTo(160, 0);
    ctx.closePath();
    ctx.fill();

    for (const dir of [-1, 1]) {
      const baseX = dir < 0 ? 18 : 238;
      ctx.fillStyle = alt;
      ctx.beginPath();
      ctx.moveTo(baseX, 24);
      ctx.lineTo(128 + dir * 52, 54);
      ctx.lineTo(128 + dir * 48, 76);
      ctx.lineTo(baseX, 92);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = hi;
      ctx.beginPath();
      ctx.moveTo(baseX, 46);
      ctx.lineTo(128 + dir * 54, 62);
      ctx.lineTo(128 + dir * 50, 70);
      ctx.lineTo(baseX, 58);
      ctx.closePath();
      ctx.fill();
    }
  } else if (style === 2) {
    // Stylized vinyl neon splatter dots/streaks + bold diagonal flash bands
    ctx.fillStyle = alt;
    ctx.beginPath();
    ctx.moveTo(0, 14);
    ctx.lineTo(256, 48);
    ctx.lineTo(256, 70);
    ctx.lineTo(0, 36);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = hi;
    ctx.beginPath();
    ctx.moveTo(0, 28);
    ctx.lineTo(256, 62);
    ctx.lineTo(256, 72);
    ctx.lineTo(0, 38);
    ctx.closePath();
    ctx.fill();

    // Deterministic vinyl splatter dots around crown & sides
    let rng = hash ^ 0x9e3779b9;
    for (let i = 0; i < 18; i++) {
      rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
      const sx = rng % w;
      rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
      const sy = 8 + (rng % 96);
      const sr = 2.5 + (rng % 5);
      ctx.fillStyle = i % 2 === 0 ? hi : alt;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Wide crown band + sweeping aero swooshes from visor edges to rear
    ctx.fillStyle = alt;
    ctx.fillRect(0, 0, w, 24);
    ctx.fillStyle = hi;
    ctx.fillRect(0, 22, w, 5);

    for (const dir of [-1, 1]) {
      const startX = 128 + dir * 48;
      const endX = dir < 0 ? 0 : w;
      ctx.fillStyle = hi;
      ctx.beginPath();
      ctx.moveTo(startX, 58);
      ctx.lineTo(endX, 34);
      ctx.lineTo(endX, 56);
      ctx.lineTo(startX, 74);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = alt;
      ctx.beginPath();
      ctx.moveTo(startX, 76);
      ctx.lineTo(endX, 62);
      ctx.lineTo(endX, 90);
      ctx.lineTo(startX, 96);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Rear aero spine stripe (wraps seam at x=0 and x=256)
  ctx.fillStyle = hi;
  ctx.fillRect(0, 0, 12, h);
  ctx.fillRect(w - 12, 0, 12, h);
  ctx.fillStyle = alt;
  ctx.fillRect(12, 0, 6, h);
  ctx.fillRect(w - 18, 0, 6, h);

  // Side visor pivot discs
  for (const px of [76, 180]) {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(px, 60, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = hi;
    ctx.beginPath();
    ctx.arc(px, 60, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Chin bar carbon aero intake slots + jaw contour trim
  ctx.fillStyle = hi;
  ctx.fillRect(92, 86, 72, 4);
  ctx.fillStyle = '#0b0f19';
  ctx.fillRect(108, 92, 40, 16);
  ctx.fillStyle = alt;
  ctx.fillRect(114, 96, 12, 3);
  ctx.fillRect(130, 96, 12, 3);
  ctx.fillRect(118, 102, 20, 3);

  // Forehead brow strip + crisp high-contrast 3-letter driver code
  ctx.fillStyle = alt;
  ctx.fillRect(88, 26, 80, 16);
  ctx.fillStyle = hi;
  ctx.fillRect(88, 25, 80, 2);
  ctx.fillRect(88, 41, 80, 2);

  const code = (spec.code ?? '').trim().toUpperCase().slice(0, 3);
  if (code) {
    ctx.fillStyle = pickContrastInk(alt);
    ctx.font = '900 13px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(code, 128, 34);
  }
}

export function makeDriverHelmetTexture(spec: DriverHelmetSpec): CanvasTextureBundle {
  const { canvas, ctx } = createCanvas2D(256, 128);
  if (ctx) paintDriverHelmetCanvas(ctx, spec);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return { texture, canvas, ctx };
}

/**
 * Paints a 128x128 matte/satin racing suit texture designed for a torso rotated Y = Math.PI
 * (x=64 center front chest, x=32/96 flanks, x=0/128 rear spine).
 */
export function paintRaceSuitCanvas(ctx: CanvasRenderingContext2D, spec: RaceSuitSpec): void {
  const w = 128;
  const h = 128;
  const primary = spec.primary || '#1e293b';
  const secondary = spec.secondary || '#f8fafc';
  const accent = spec.accent || '#38bdf8';

  // Matte/satin suit base
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, w, h);

  // Subtle fabric shading gradient
  const shade = ctx.createLinearGradient(0, 0, 0, h);
  shade.addColorStop(0.0, 'rgba(255, 255, 255, 0.12)');
  shade.addColorStop(0.5, 'rgba(0, 0, 0, 0.0)');
  shade.addColorStop(1.0, 'rgba(0, 0, 0, 0.24)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, h);

  // Athletic shoulder yoke panels
  ctx.fillStyle = secondary;
  ctx.fillRect(0, 0, w, 18);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 18, w, 5);

  // Back team spine stripe (wraps seam x=0 and x=128)
  ctx.fillStyle = secondary;
  ctx.fillRect(0, 18, 6, h - 18);
  ctx.fillRect(w - 6, 18, 6, h - 18);

  // Vertical side piping seams
  ctx.fillStyle = accent;
  ctx.fillRect(28, 22, 4, h - 32);
  ctx.fillRect(96, 22, 4, h - 32);
  ctx.fillStyle = secondary;
  ctx.fillRect(32, 22, 2, h - 32);
  ctx.fillRect(94, 22, 2, h - 32);

  // Center racing zipper seam
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(63, 20, 2, 74);

  // Minimalist crisp chest / abdomen sponsor bar patches
  ctx.fillStyle = secondary;
  ctx.fillRect(44, 34, 40, 11);
  ctx.fillStyle = accent;
  ctx.fillRect(46, 51, 36, 6);
  ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
  ctx.fillRect(48, 63, 32, 5);
  ctx.fillRect(51, 73, 26, 4);

  if (spec.teamShort && !spec.isPitCrew) {
    ctx.fillStyle = pickContrastInk(secondary);
    ctx.font = '900 8px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(spec.teamShort.toUpperCase().slice(0, 4), 64, 40);
  } else if (spec.isPitCrew) {
    // High-visibility pit crew reflective chest chevron
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(42, 35, 44, 6);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(42, 43, 44, 3);
  }

  // FIA waist racing belt with metallic silver buckle
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 92, w, 14);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 92, w, 2);
  ctx.fillRect(0, 104, w, 2);

  // Metallic buckle
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(57, 94, 14, 10);
  ctx.fillStyle = '#334155';
  ctx.fillRect(60, 97, 8, 4);
}

export function makeRaceSuitTexture(spec: RaceSuitSpec): CanvasTextureBundle {
  const { canvas, ctx } = createCanvas2D(128, 128);
  if (ctx) paintRaceSuitCanvas(ctx, spec);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return { texture, canvas, ctx };
}

function createTaperedTorsoGeo(
  topR: number,
  waistR: number,
  height: number,
  segs: number,
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(topR, waistR, height, segs, 3, false);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = clamp01((y + height * 0.5) / height); // 0=waist, 1=shoulders
    // Athletic subtle V-taper + slightly flattened front/back chest profile
    const chestBoost = 1 + 0.08 * Math.sin(t * Math.PI);
    const x = pos.getX(i) * (1.06 * chestBoost);
    const z = pos.getZ(i) * (0.78 * chestBoost);
    pos.setXYZ(i, x, y, z);
  }
  // Rotate so UV u=0.5 (canvas x=64) faces +Z front chest and seam sits on -Z back
  geo.rotateY(Math.PI);
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function createHansCollarGeo(radius: number): THREE.BufferGeometry {
  const geo = new THREE.TorusGeometry(radius, radius * 0.24, 6, 14);
  geo.rotateX(Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const y = pos.getY(i);
    // Raise rear yoke behind helmet like a real F1 HANS collar
    const rearLift = z < 0 ? (-z / radius) * radius * 0.34 : -z * 0.06;
    pos.setY(i, y + rearLift);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function createPointedBootGeo(
  width: number,
  height: number,
  length: number,
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(width, height, length, 2, 2, 3);
  const pos = geo.attributes.position;
  const halfL = length * 0.5;
  const halfH = height * 0.5;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);
    const zT = clamp01((z + halfL) / length); // 0=heel (-Z), 1=toe (+Z)
    const toeFade = smoothstep(0.35, 1.0, zT);
    // Narrow to sleek pointed racing toe box
    x *= 1 - 0.58 * toeFade;
    // Keep sole flat at y=-halfH while tapering upper vamp toward toe
    if (y > -halfH + 1e-4) {
      const topT = clamp01((y + halfH) / height);
      const taperedH = height * (1 - 0.48 * toeFade);
      y = -halfH + topT * taperedH;
    }
    pos.setXYZ(i, x, y, z);
  }

  geo.translate(0, 0, length * 0.16);
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Shared stylized podium driver geometries (~1.52 m tall, slim athletic suit,
 * oversized sculpted helmet ~41% of total height, HANS collar, pointed boots).
 */
export function createStylizedDriverGeos() {
  const glove = new THREE.SphereGeometry(0.062, 10, 8);
  glove.scale(0.92, 1.12, 1.05);
  const upperArm = new THREE.CylinderGeometry(0.048, 0.041, 0.21, 8);
  upperArm.translate(0, -0.105, 0);
  const foreArm = new THREE.CylinderGeometry(0.04, 0.034, 0.2, 8);
  foreArm.translate(0, -0.1, 0);
  const thigh = new THREE.CylinderGeometry(0.068, 0.055, 0.23, 8);
  thigh.translate(0, -0.115, 0);
  const shin = new THREE.CylinderGeometry(0.054, 0.042, 0.23, 8);
  shin.translate(0, -0.115, 0);

  return {
    torso: createTaperedTorsoGeo(0.168, 0.132, 0.43, 12),
    hans: createHansCollarGeo(0.135),
    collar: new THREE.CylinderGeometry(0.088, 0.112, 0.065, 10),
    upperArm,
    foreArm,
    glove,
    thigh,
    shin,
    boot: createPointedBootGeo(0.115, 0.088, 0.255),
    helmet: createSculptedHelmetGeometry(0.31, 'driver'),
    helmetSpoiler: createHelmetSpoilerGeometry(0.31),
    visor: createSculptedVisorGeometry(0.31, 'driver'),
  };
}

export type StylizedDriverGeos = ReturnType<typeof createStylizedDriverGeos>;

export interface StylizedDriverLiveryInput {
  seed: string;
  code: string;
  teamShort: string;
  primary: string;
  secondary: string;
  accent: string;
}

export interface StylizedDriverRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  lSh: THREE.Group;
  rSh: THREE.Group;
  lEl: THREE.Group;
  rEl: THREE.Group;
  lHip: THREE.Group;
  rHip: THREE.Group;
  lKnee: THREE.Group;
  rKnee: THREE.Group;
  trophyMount: THREE.Group;
  bottleMount: THREE.Group;
  bottleTip: THREE.Object3D;
  applyLivery: (spec: StylizedDriverLiveryInput) => void;
}

/**
 * Builds one articulated stylized F1 vinyl podium driver rig with persistent per-driver
 * canvases (helmet livery, iridium visor, matte/satin race suit) so repeated ceremony runs
 * repaint in-place with zero texture leaks.
 */
export function buildStylizedDriverRig(
  g: StylizedDriverGeos,
  darkMat: THREE.Material,
): StylizedDriverRig {
  const helmetBundle = makeDriverHelmetTexture({
    seed: 'P1|F1',
    primary: '#1e293b',
    secondary: '#f8fafc',
    accent: '#e10600',
    code: 'F1',
  });
  const suitBundle = makeRaceSuitTexture({
    primary: '#1e293b',
    secondary: '#f8fafc',
    accent: '#e10600',
    teamShort: 'F1',
  });
  const visorBundle = makeIridiumVisorTexture('electric-blue');

  const suitTorsoMat = new THREE.MeshLambertMaterial({ map: suitBundle.texture });
  const suitLegMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
  const collarMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
  const accentMat = new THREE.MeshPhongMaterial({
    color: 0xe10600,
    specular: 0xe2e8f0,
    shininess: 65,
  });
  const helmetMat = new THREE.MeshPhongMaterial({
    map: helmetBundle.texture,
    specular: 0xffffff,
    shininess: 120,
  });
  const spoilerMat = new THREE.MeshPhongMaterial({
    color: 0x1e293b,
    specular: 0xffffff,
    shininess: 95,
  });
  const visorMat = new THREE.MeshPhongMaterial({
    map: visorBundle.texture,
    color: 0xffffff,
    specular: 0xffffff,
    shininess: 145,
    emissive: IRIDIUM_PALETTES['electric-blue'].emissive,
    side: THREE.DoubleSide,
  });

  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.5;
  root.add(body);

  const torso = new THREE.Mesh(g.torso, suitTorsoMat);
  torso.position.y = 0.22;
  const hans = new THREE.Mesh(g.hans, darkMat);
  hans.position.y = 0.435;
  const collar = new THREE.Mesh(g.collar, collarMat);
  collar.position.y = 0.455;
  body.add(torso, hans, collar);

  // Two-segment slim arms with accent racing gloves
  const lSh = new THREE.Group();
  lSh.position.set(-0.192, 0.39, 0);
  const rSh = new THREE.Group();
  rSh.position.set(0.192, 0.39, 0);
  body.add(lSh, rSh);
  lSh.add(new THREE.Mesh(g.upperArm, suitLegMat));
  rSh.add(new THREE.Mesh(g.upperArm, suitLegMat));

  const lEl = new THREE.Group();
  lEl.position.set(0, -0.205, 0);
  lSh.add(lEl);
  const rEl = new THREE.Group();
  rEl.position.set(0, -0.205, 0);
  rSh.add(rEl);

  const lGlove = new THREE.Mesh(g.glove, accentMat);
  lGlove.position.set(0, -0.215, 0);
  const rGlove = new THREE.Mesh(g.glove, accentMat);
  rGlove.position.set(0, -0.215, 0);
  lEl.add(new THREE.Mesh(g.foreArm, suitLegMat), lGlove);
  rEl.add(new THREE.Mesh(g.foreArm, suitLegMat), rGlove);

  // Mounts for trophy (left hand) & champagne bottle (right hand)
  const trophyMount = new THREE.Group();
  trophyMount.position.set(0, -0.225, 0.02);
  lEl.add(trophyMount);
  const bottleMount = new THREE.Group();
  bottleMount.position.set(0, -0.22, 0.02);
  rEl.add(bottleMount);
  const bottleTip = new THREE.Object3D();
  bottleTip.position.set(0, -0.34, 0);
  bottleMount.add(bottleTip);

  // Oversized sculpted glossy F1 vinyl helmet + rear ducktail spoiler + iridium visor
  const head = new THREE.Group();
  head.position.set(0, 0.72, 0);
  body.add(head);
  const helmetShell = new THREE.Mesh(g.helmet, helmetMat);
  const helmetSpoiler = new THREE.Mesh(g.helmetSpoiler, spoilerMat);
  const visor = new THREE.Mesh(g.visor, visorMat);
  head.add(helmetShell, helmetSpoiler, visor);

  // Two-segment slim legs with pointed racing boots planted at y = 0
  const lHip = new THREE.Group();
  lHip.position.set(-0.088, 0.5, 0);
  const rHip = new THREE.Group();
  rHip.position.set(0.088, 0.5, 0);
  root.add(lHip, rHip);
  lHip.add(new THREE.Mesh(g.thigh, suitLegMat));
  rHip.add(new THREE.Mesh(g.thigh, suitLegMat));

  const lKnee = new THREE.Group();
  lKnee.position.set(0, -0.225, 0);
  lHip.add(lKnee);
  const rKnee = new THREE.Group();
  rKnee.position.set(0, -0.225, 0);
  rHip.add(rKnee);

  for (const kn of [lKnee, rKnee]) {
    kn.add(new THREE.Mesh(g.shin, suitLegMat));
    const boot = new THREE.Mesh(g.boot, accentMat);
    boot.position.set(0, -0.231, 0.01);
    kn.add(boot);
  }

  return {
    root,
    body,
    head,
    lSh,
    rSh,
    lEl,
    rEl,
    lHip,
    rHip,
    lKnee,
    rKnee,
    trophyMount,
    bottleMount,
    bottleTip,
    applyLivery(spec: StylizedDriverLiveryInput) {
      suitLegMat.color.set(spec.primary);
      collarMat.color.set(spec.secondary);
      accentMat.color.set(spec.accent);
      spoilerMat.color.set(spec.primary);

      if (helmetBundle.ctx) {
        paintDriverHelmetCanvas(helmetBundle.ctx, {
          seed: spec.seed,
          primary: spec.primary,
          secondary: spec.secondary,
          accent: spec.accent,
          code: spec.code,
        });
        helmetBundle.texture.needsUpdate = true;
      }
      if (suitBundle.ctx) {
        paintRaceSuitCanvas(suitBundle.ctx, {
          primary: spec.primary,
          secondary: spec.secondary,
          accent: spec.accent,
          teamShort: spec.teamShort,
        });
        suitBundle.texture.needsUpdate = true;
      }
      const preset = pickIridiumPreset(spec.seed);
      if (visorBundle.ctx) {
        paintIridiumVisorCanvas(visorBundle.ctx, preset);
        visorBundle.texture.needsUpdate = true;
      }
      visorMat.emissive.setHex(IRIDIUM_PALETTES[preset].emissive);
    },
  };
}

/**
 * Shared low-poly stylized pit crew geometries (~1.35 m tall, slim athletic overall,
 * sculpted F1 pit helmet + iridium visor + radio ear-cups) for all 99 mechanics.
 */
export function createStylizedPitCrewGeos() {
  const leg = new THREE.CylinderGeometry(0.062, 0.048, 0.37, 8);
  leg.translate(0, -0.185, 0);
  const arm = new THREE.CylinderGeometry(0.048, 0.04, 0.28, 8);
  arm.translate(0, -0.14, 0);
  const earCup = new THREE.CylinderGeometry(0.058, 0.058, 0.045, 8);
  earCup.rotateZ(Math.PI / 2);

  return {
    torso: createTaperedTorsoGeo(0.155, 0.125, 0.43, 10),
    hans: createHansCollarGeo(0.12),
    leg,
    boot: createPointedBootGeo(0.105, 0.076, 0.215),
    arm,
    glove: new THREE.SphereGeometry(0.058, 8, 6),
    helmet: createSculptedHelmetGeometry(0.255, 'crew'),
    helmetSpoiler: createHelmetSpoilerGeometry(0.255),
    visor: createSculptedVisorGeometry(0.255, 'crew'),
    earCup,
  };
}

export type StylizedPitCrewGeos = ReturnType<typeof createStylizedPitCrewGeos>;
