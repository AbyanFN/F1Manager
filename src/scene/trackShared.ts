import * as THREE from 'three';

/**
 * Shared procedural texture, ribbon geometry, pit-complex and validation helpers used by
 * 3D circuits built from the v0.4.2+ pipeline. Existing circuits (Bahrain, Austria, Melbourne,
 * Shanghai) remain untouched so their verified visuals cannot regress.
 */

export interface TeamGarageSpec {
  code: string;
  fullName: string;
  color: number;
}

/** Standard 2026 11-team garage roster (matches pitGarageOrder length). */
export const DEFAULT_GARAGE_TEAMS: readonly TeamGarageSpec[] = [
  { code: 'APX', fullName: 'APEX RACING', color: 0x00d2ff },
  { code: 'FER', fullName: 'SCUDERIA FERRO', color: 0xe10600 },
  { code: 'MCL', fullName: 'MCLAREN PAPAYA', color: 0xff8000 },
  { code: 'MER', fullName: 'SILVER ARROWS', color: 0x00d2be },
  { code: 'RBR', fullName: 'REDBULL RACING', color: 0x3671c6 },
  { code: 'AST', fullName: 'ASTON GREEN', color: 0x229971 },
  { code: 'WIL', fullName: 'WILLIAMS RACING', color: 0x64c4ff },
  { code: 'ALP', fullName: 'ALPINE BLUE', color: 0xff87bc },
  { code: 'HAA', fullName: 'HAAS MOTORSPORT', color: 0xb6babd },
  { code: 'AUD', fullName: 'AUDI SPORT', color: 0x52e252 },
  { code: 'CAD', fullName: 'CADILLAC F1', color: 0x27f4d2 },
];

export const DEFAULT_TEAM_COLORS: Record<string, number> = Object.fromEntries(
  DEFAULT_GARAGE_TEAMS.map((t) => [t.code, t.color]),
);

export function canvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
  opts?: { repeat?: boolean; anisotropy?: number },
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const tex = new THREE.CanvasTexture(c);
  if (opts?.repeat !== false) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.anisotropy = opts?.anisotropy ?? 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeAsphaltTexture(baseHex = '#31363f', grainAlpha = 0.095): THREE.CanvasTexture {
  return canvasTex(512, 512, (ctx) => {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 512, 512);
    const g = ctx.createLinearGradient(0, 0, 512, 0);
    g.addColorStop(0.0, 'rgba(255,255,255,0.03)');
    g.addColorStop(0.2, 'rgba(0,0,0,0.09)');
    g.addColorStop(0.38, 'rgba(0,0,0,0.28)');
    g.addColorStop(0.5, 'rgba(0,0,0,0.15)');
    g.addColorStop(0.62, 'rgba(0,0,0,0.28)');
    g.addColorStop(0.8, 'rgba(0,0,0,0.09)');
    g.addColorStop(1.0, 'rgba(255,255,255,0.03)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.fillRect(255, 0, 2, 512);
    for (let i = 0; i < 14000; i++) {
      const x = (i * 197 + ((i * 23) % 11)) % 512;
      const y = (i * 113 + ((i * 17) % 9)) % 512;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.05)' : `rgba(0,0,0,${grainAlpha})`;
      ctx.fillRect(x, y, 1 + (i % 2), 1 + ((i >> 1) % 2));
    }
  });
}

export function makeKerbTexture(primaryHex = '#d81e28', secondaryHex = '#f5f6f8'): THREE.CanvasTexture {
  return canvasTex(64, 128, (ctx) => {
    ctx.fillStyle = primaryHex;
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = secondaryHex;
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

export function makeRunoffTexture(
  stripeA = '#c9ced6',
  stripeB = '#0068a5',
  stripeC = '#f5f6f8',
  turf = '#6b8e4e',
  gravel = '#c4a978',
): THREE.CanvasTexture {
  return canvasTex(128, 64, (ctx) => {
    ctx.fillStyle = '#5a6068';
    ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = stripeA;
    ctx.fillRect(0, 0, 26, 64);
    ctx.fillStyle = stripeC;
    ctx.fillRect(26, 0, 6, 64);
    ctx.fillStyle = stripeB;
    ctx.fillRect(32, 0, 22, 64);
    ctx.fillStyle = turf;
    ctx.fillRect(54, 0, 50, 64);
    ctx.fillStyle = gravel;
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

export function makeGroundTexture(
  baseHex = '#537b3d',
  stripeLight = 'rgba(150,196,95,0.14)',
  stripeDark = 'rgba(20,52,20,0.15)',
): THREE.CanvasTexture {
  return canvasTex(512, 512, (ctx) => {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 64) {
      ctx.fillStyle = y % 128 === 0 ? stripeLight : stripeDark;
      ctx.fillRect(0, y, 512, 32);
    }
    for (let i = 0; i < 12000; i++) {
      const x = (i * 197 + ((i * 29) % 13)) % 512;
      const y = (i * 113 + ((i * 19) % 17)) % 512;
      ctx.fillStyle = i % 3 === 0 ? stripeLight : stripeDark;
      ctx.fillRect(x, y, 1 + (i % 2), 1);
    }
  });
}

export function makeCheckeredLineTexture(): THREE.CanvasTexture {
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

export function makeCrowdTexture(
  colors: readonly string[] = ['#e11d48', '#f59e0b', '#f8fafc', '#2563eb', '#10b981', '#0ea5e9', '#f97316'],
): THREE.CanvasTexture {
  const tex = canvasTex(256, 128, (ctx) => {
    ctx.fillStyle = '#1f293b';
    ctx.fillRect(0, 0, 256, 128);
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

export function makeTeamSignTexture(code: string, fullName: string, hexColor: number): THREE.CanvasTexture {
  return canvasTex(
    256,
    64,
    (ctx) => {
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
    },
    { repeat: false },
  );
}

export function makeBannerTexture(text: string, bg: string, fg: string, accent: string): THREE.CanvasTexture {
  return canvasTex(
    512,
    96,
    (ctx) => {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 512, 96);
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, 512, 10);
      ctx.fillRect(0, 86, 512, 10);
      ctx.fillStyle = fg;
      ctx.font = '900 32px Inter, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 256, 48);
    },
    { repeat: false },
  );
}

export function makeBrakingBoardTexture(meters: number, accentHex = '#c8102e'): THREE.CanvasTexture {
  return canvasTex(
    64,
    64,
    (ctx) => {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillStyle = accentHex;
      ctx.fillRect(0, 0, 64, 12);
      ctx.fillStyle = '#0f172a';
      ctx.font = '900 28px Inter, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(meters), 32, 40);
    },
    { repeat: false },
  );
}

export function makeFloodlightGlowTexture(): THREE.CanvasTexture {
  return canvasTex(
    64,
    64,
    (ctx) => {
      const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
      g.addColorStop(0, 'rgba(255, 248, 225, 0.95)');
      g.addColorStop(0.35, 'rgba(255, 232, 180, 0.42)');
      g.addColorStop(1, 'rgba(255, 220, 150, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
    },
    { repeat: false },
  );
}

export interface TrackFrame {
  pos: THREE.Vector3;
  tan: THREE.Vector3;
  /** Horizontal right-hand unit vector (`cross(tan, UP)`), matches raceScene lateral sign. */
  right: THREE.Vector3;
}

const WORLD_UP = new THREE.Vector3(0, 1, 0);

/** Consistent horizontal track frame (`+lane` = right of travel for both CW and CCW tracks). */
export function sampleTrackFrame(curve: THREE.CatmullRomCurve3, t: number): TrackFrame {
  const tt = ((t % 1) + 1) % 1;
  const pos = curve.getPointAt(tt);
  const tan = curve.getTangentAt(tt).normalize();
  const right = new THREE.Vector3().crossVectors(tan, WORLD_UP);
  if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
  else right.normalize();
  return { pos, tan, right };
}

export interface RibbonOptions {
  samples: number;
  lengthM: number;
  uvLenM: number;
  latLeft: (t: number) => number;
  latRight: (t: number) => number;
  yLeft?: (t: number) => number;
  yRight?: (t: number) => number;
  /** Optional banking angle (radians, positive raises right edge). */
  bankAngle?: (t: number) => number;
  skip?: (t: number) => boolean;
  /** A scene may reuse its precomputed frame array across ribbons at the same resolution. */
  frames?: readonly TrackFrame[];
}

/**
 * Builds a closed-loop ribbon `BufferGeometry` along `curve` supporting variable track width,
 * optional banking angle, and optional segment skips (e.g. pit-lane side / overpass bridges).
 */
export function buildRibbonGeometry(curve: THREE.CatmullRomCurve3, opts: RibbonOptions): THREE.BufferGeometry {
  const { samples, lengthM, uvLenM, latLeft, latRight, yLeft, yRight, bankAngle, skip } = opts;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= samples; i++) {
    const t = (i % samples) / samples;
    const { pos, right } = opts.frames?.[i % samples] ?? sampleTrackFrame(curve, t);
    const l = latLeft(t);
    const r = latRight(t);
    const bank = bankAngle ? bankAngle(t) : 0;
    const sinB = Math.sin(bank);
    const cosB = Math.cos(bank);
    const yl = (yLeft ? yLeft(t) : 0) + l * sinB;
    const yr = (yRight ? yRight(t) : 0) + r * sinB;
    const xl = l * cosB;
    const xr = r * cosB;

    positions.push(
      pos.x + right.x * xl,
      pos.y + yl,
      pos.z + right.z * xl,
      pos.x + right.x * xr,
      pos.y + yr,
      pos.z + right.z * xr,
    );
    const v = ((i / samples) * lengthM) / uvLenM;
    uvs.push(0, v, 1, v);
  }

  for (let i = 0; i < samples; i++) {
    const tMid = (i + 0.5) / samples;
    if (skip && skip(tMid)) continue;
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    // Counter-clockwise winding viewed from +Y so face normals point UP.
    indices.push(a, b, d, a, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Traverses a track group and throws if any indexed `BufferGeometry` references an out-of-range
 * vertex (prevents the spindle glitch caught on Albert Park Lake).
 */
export function validateIndexedGeometries(root: THREE.Object3D): number {
  let checked = 0;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const geo = mesh.geometry;
    const idx = geo.index;
    const pos = geo.attributes?.position;
    if (!idx || !pos) return;
    checked++;
    const arr = idx.array;
    const count = pos.count;
    for (let i = 0; i < arr.length; i++) {
      if (arr[i] >= count || arr[i] < 0) {
        throw new Error(
          `Invalid geometry index ${arr[i]} >= position.count ${count} on "${mesh.name || 'unnamed'}"`,
        );
      }
    }
  });
  return checked;
}

/**
 * Builds an elliptic water/island disc lying in XZ with guaranteed `+Y` normals and valid fan indices.
 */
export function buildWobbleDiscGeometry(
  major: number,
  minor: number,
  segments: number,
  wobbleAmp = 0.08,
  wobbleFreq = 5,
): THREE.BufferGeometry {
  const pos: number[] = [0, 0, 0];
  const nrm: number[] = [0, 1, 0];
  const uvs: number[] = [0.5, 0.5];
  const idx: number[] = [];
  for (let i = 0; i < segments; i++) {
    const ang = (i / segments) * Math.PI * 2;
    const r = 1 + wobbleAmp * Math.sin(ang * wobbleFreq) + wobbleAmp * 0.45 * Math.cos(ang * (wobbleFreq + 2));
    const x = Math.cos(ang) * major * r;
    const z = Math.sin(ang) * minor * r;
    pos.push(x, 0, z);
    nrm.push(0, 1, 0);
    uvs.push(0.5 + (x / (major * 2.2)), 0.5 + (z / (minor * 2.2)));
  }
  for (let i = 1; i < segments; i++) {
    idx.push(0, i + 1, i);
  }
  idx.push(0, 1, segments);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  return geo;
}

/** Builds a merged multi-frond arching date palm canopy (low-poly, zero umbrella look). */
export function buildDatePalmCanopyGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const fronds = 7;
  for (let f = 0; f < fronds; f++) {
    const ang = (f / fronds) * Math.PI * 2;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const px = -s;
    const pz = c;
    const segs = 4;
    const base = pos.length / 3;
    for (let k = 0; k <= segs; k++) {
      const u = k / segs;
      const dist = u * 4.4;
      const archY = Math.sin(u * Math.PI * 0.85) * 1.45 - u * u * 1.55;
      const halfW = (1 - u * 0.82) * 0.68;
      pos.push(
        c * dist + px * halfW, archY, s * dist + pz * halfW,
        c * dist - px * halfW, archY, s * dist - pz * halfW,
      );
    }
    for (let k = 0; k < segs; k++) {
      const a = base + k * 2;
      idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export interface TrackClearanceHelper {
  /** Minimum horizontal clearance (m) from (x, z) to asphalt+kerb edge (negative = intruding!). */
  clearanceAt: (x: number, z: number) => number;
  /** True iff (x, z) is at least `marginM` outside asphalt+kerb AND pit lane everywhere. */
  isPointClear: (x: number, z: number, marginM?: number) => boolean;
  /**
   * Tests all perimeter & interior points of an oriented box (`width` along local X, `depth` along local Z,
   * rotated by `yaw` around Y) against the entire dense track + pit-lane corridor.
   * Returns minimum clearance (m); negative means intruding!
   */
  boxClearance: (cx: number, cz: number, yaw: number, width: number, depth: number) => number;
  /**
   * Pushes an oriented grandstand/structure away from the track along `(pushX, pushZ)` until every edge
   * has at least `minMarginM` clearance from EVERY segment of the track & pit lane.
   * Returns `{ x, z, ok }` (`ok = false` if no clear position exists within `maxPushM`).
   */
  pushBoxClear: (
    cx: number,
    cz: number,
    yaw: number,
    width: number,
    depth: number,
    pushX: number,
    pushZ: number,
    minMarginM?: number,
    maxPushM?: number,
  ) => { x: number; z: number; ok: boolean };
}

/**
 * Dense (~4 m spacing) track + pit-lane clearance evaluator. Eliminates sampling gaps that let
 * trees/palms spawn on asphalt and prevents long rotated grandstands from clipping curving or
 * parallel track segments.
 */
export function createTrackClearanceHelper(
  curve: THREE.CatmullRomCurve3,
  getHalfW: (t: number) => number,
  kerbW: number,
  pit?: { entryT: number; exitT: number; fastLat: number; boxLat: number },
  samples = 1200,
): TrackClearanceHelper {
  const pts: { x: number; z: number; hw: number; rx: number; rz: number; inPit: boolean }[] = [];
  const inPitZone = (t: number) =>
    pit ? (pit.entryT > pit.exitT ? t >= pit.entryT || t <= pit.exitT : t >= pit.entryT && t <= pit.exitT) : false;
  const pitMin = pit ? Math.min(pit.fastLat, pit.boxLat) - 3.5 : 0;
  const pitMax = pit ? Math.max(pit.fastLat, pit.boxLat) + 3.5 : 0;

  for (let i = 0; i < samples; i++) {
    const t = i / samples;
    const f = sampleTrackFrame(curve, t);
    pts.push({ x: f.pos.x, z: f.pos.z, hw: getHalfW(t) + kerbW, rx: f.right.x, rz: f.right.z, inPit: inPitZone(t) });
  }

  const cellSize = 90;
  const cells = new Map<number, typeof pts>();
  for (const point of pts) {
    const key = Math.floor(point.x / cellSize) * 1000000 + Math.floor(point.z / cellSize);
    const bucket = cells.get(key);
    if (bucket) bucket.push(point);
    else cells.set(key, [point]);
  }
  const clearanceAt = (x: number, z: number): number => {
    let best = Infinity;
    const cx = Math.floor(x / cellSize), cz = Math.floor(z / cellSize);
    for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) {
      const bucket = cells.get((cx + ox) * 1000000 + cz + oz);
      if (!bucket) continue;
      for (const s of bucket) {
        const dx = x - s.x;
        const dz = z - s.z;
        const d2 = dx * dx + dz * dz;
        if (d2 > 90 * 90) continue;
        const d = Math.sqrt(d2);
        const c = d - s.hw;
        if (c < best) best = c;
        if (s.inPit && d < 36) {
          const lat = dx * s.rx + dz * s.rz;
          const along = Math.abs(dx * -s.rz + dz * s.rx);
          if (along < 6.0 && lat > pitMin && lat < pitMax) {
            const pen = Math.min(lat - pitMin, pitMax - lat);
            if (-pen < best) best = -pen;
          }
        }
      }
    }
    return best;
  };

  const isPointClear = (x: number, z: number, marginM = 8): boolean => clearanceAt(x, z) >= marginM;

  const boxClearance = (cx: number, cz: number, yaw: number, width: number, depth: number): number => {
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const nx = Math.max(2, Math.ceil(width / 5));
    const nz = Math.max(2, Math.ceil(depth / 5));
    let worst = Infinity;
    for (let ix = 0; ix <= nx; ix++) {
      const lx = -width * 0.5 + (width * ix) / nx;
      for (let iz = 0; iz <= nz; iz++) {
        if (ix > 0 && ix < nx && iz > 0 && iz < nz) continue;
        const lz = -depth * 0.5 + (depth * iz) / nz;
        // Three.js rotation.y: worldX = cx + lx*cosY + lz*sinY, worldZ = cz - lx*sinY + lz*cosY
        const wx = cx + lx * cosY + lz * sinY;
        const wz = cz - lx * sinY + lz * cosY;
        const c = clearanceAt(wx, wz);
        if (c < worst) worst = c;
      }
    }
    return worst;
  };

  const pushBoxClear = (
    cx: number,
    cz: number,
    yaw: number,
    width: number,
    depth: number,
    pushX: number,
    pushZ: number,
    minMarginM = 5.5,
    maxPushM = 120,
  ) => {
    const pl = Math.hypot(pushX, pushZ) || 1;
    const ux = pushX / pl;
    const uz = pushZ / pl;
    for (let off = 0; off <= maxPushM; off += 2.5) {
      const tx = cx + ux * off;
      const tz = cz + uz * off;
      if (boxClearance(tx, tz, yaw, width, depth) >= minMarginM) {
        return { x: tx, z: tz, ok: true };
      }
    }
    return { x: cx, z: cz, ok: false };
  };

  return { clearanceAt, isPointClear, boxClearance, pushBoxClear };
}

/** Creates a classic tiered grandstand with spectator texture, overhanging roof, and optional grounded foundation plinth. */
export function createGrandstand(
  width: number,
  depth: number,
  height: number,
  crowdMat: THREE.Material,
  mats: {
    concrete: THREE.Material;
    roof: THREE.Material;
    steel: THREE.Material;
    accentPrimary: THREE.Material;
    accentSecondary: THREE.Material;
  },
  plinthDrop = 0,
): THREE.Group {
  const stand = new THREE.Group();
  if (plinthDrop > 0.1) {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(width + 1.6, plinthDrop + 0.6, depth + 1.6), mats.steel);
    plinth.position.set(0, -plinthDrop * 0.5 + 0.1, 0);
    stand.add(plinth);
  }
  const base = new THREE.Mesh(new THREE.BoxGeometry(width, height * 0.34, depth), mats.concrete);
  base.position.set(0, height * 0.17, 0);
  stand.add(base);

  const fascia = new THREE.Mesh(new THREE.BoxGeometry(width + 0.4, 1.3, 0.7), mats.accentPrimary);
  fascia.position.set(0, height * 0.34, depth * 0.5);
  stand.add(fascia);

  const tierGeo = new THREE.PlaneGeometry(width - 1.5, depth * 0.92);
  const tier = new THREE.Mesh(tierGeo, crowdMat);
  tier.rotation.x = -Math.PI * 0.36;
  tier.position.set(0, height * 0.54, 0.4);
  stand.add(tier);

  const backWall = new THREE.Mesh(new THREE.BoxGeometry(width, height * 0.84, 1.2), mats.concrete);
  backWall.position.set(0, height * 0.42, -depth * 0.48);
  stand.add(backWall);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(width + 2.5, 0.9, depth * 1.18), mats.roof);
  roof.position.set(0, height * 0.94, depth * 0.08);
  roof.rotation.x = 0.06;
  stand.add(roof);

  const roofLip = new THREE.Mesh(new THREE.BoxGeometry(width + 2.6, 0.8, 0.8), mats.accentSecondary);
  roofLip.position.set(0, height * 0.90, depth * 0.67);
  stand.add(roofLip);

  const pillarCount = Math.max(2, Math.floor(width / 28) + 1);
  const pillarGeo = new THREE.BoxGeometry(0.9, height * 0.94, 0.9);
  for (let i = 0; i < pillarCount; i++) {
    const px = -width * 0.48 + (width * 0.96 * i) / (pillarCount - 1);
    const p = new THREE.Mesh(pillarGeo, mats.steel);
    p.position.set(px, height * 0.47, -depth * 0.4);
    stand.add(p);
  }
  return stand;
}
