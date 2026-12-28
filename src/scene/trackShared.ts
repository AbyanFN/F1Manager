import * as THREE from 'three';
import { isLightLoad } from './lightLoad';
import type { PitLaneInfo } from './bahrainTrack';
import { inPitArc, pitQueueOutM, pitScParkT, pitSpeedCapKmh, pitTrackSide, pitTurnWindowM } from './pitTiming';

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
  { code: 'MER', fullName: 'SILVER ARROWS', color: 0x00d2be },
  { code: 'FER', fullName: 'SCUDERIA FERRO', color: 0xe10600 },
  { code: 'RBR', fullName: 'REDBULL RACING', color: 0x3671c6 },
  { code: 'MCL', fullName: 'MCLAREN PAPAYA', color: 0xff8000 },
  { code: 'RBS', fullName: 'RACING BULLS', color: 0x3b82f6 },
  { code: 'ALP', fullName: 'ALPINE BLUE', color: 0xff87bc },
  { code: 'HAA', fullName: 'HAAS MOTORSPORT', color: 0xb6babd },
  { code: 'AUD', fullName: 'AUDI SPORT', color: 0xef4444 },
  { code: 'WIL', fullName: 'WILLIAMS RACING', color: 0x64c4ff },
  { code: 'AST', fullName: 'ASTON GREEN', color: 0x229971 },
  { code: 'CAD', fullName: 'CADILLAC F1', color: 0xfacc15 },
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
  // Mode 2D penuh tidak menampilkan trek 3D, jadi teksturnya (20-30 MB per sirkuit) tidak dibuat.
  c.width = isLightLoad() ? 1 : w;
  c.height = isLightLoad() ? 1 : h;
  if (!isLightLoad()) draw(c.getContext('2d')!);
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
    const lightGrain = 'rgba(255,255,255,0.05)';
    const darkGrain = `rgba(0,0,0,${grainAlpha})`;
    ctx.fillStyle = lightGrain;
    for (let i = 0; i < 4500; i += 3) {
      const x = (i * 197 + ((i * 23) % 11)) % 512;
      const y = (i * 113 + ((i * 17) % 9)) % 512;
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.fillStyle = darkGrain;
    for (let i = 0; i < 4500; i++) {
      if (i % 3 === 0) continue;
      const x = (i * 197 + ((i * 23) % 11)) % 512;
      const y = (i * 113 + ((i * 17) % 9)) % 512;
      ctx.fillRect(x, y, 2, 2);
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
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    for (let y = 3; y < 124; y += 6) ctx.fillRect(0, y + 3, 256, 2);
    ctx.fillStyle = '#fde68a';
    for (let y = 3; y < 124; y += 6) {
      for (let x = 2; x < 252; x += 5) {
        if ((x * 13 + y * 7) % 10 < 8) ctx.fillRect(x + 0.5, y - 0.5, 2, 2);
      }
    }
    for (let ci = 0; ci < colors.length; ci++) {
      ctx.fillStyle = colors[ci];
      for (let y = 3; y < 124; y += 6) {
        for (let x = 2; x < 252; x += 5) {
          if ((x * 13 + y * 7) % 10 < 8 && (x * 5 + y * 3) % colors.length === ci) {
            ctx.fillRect(x, y + 1, 3, 2);
          }
        }
      }
    }
  });
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(5, 1);
  return tex;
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
      ctx.fillText(text, 256, 48, 488); // long names are squeezed, not cut off
    },
    { repeat: false },
  );
}

/** Distance between Car #1 and Car #2 stall centres inside a standard team garage bay (m). */
export const GARAGE_BAY_SPAN_M = 5.0;

export interface TeamGarageBaysOptions {
  teams: readonly TeamGarageSpec[];
  /** Local Z centre of each team bay in the returned row frame (length must match `teams`). */
  bayZ: readonly number[];
  /** Clear opening width along Z (m). */
  bayWidth: number;
  /** Recess depth into -X (m). Default 7.5. */
  bayDepth?: number;
  /** Clear opening height (m). Default 4.1. */
  bayHeight?: number;
  /** Full ground-floor height including header band (m). Default 6.2. */
  wallHeight?: number;
  /** Extent of the facade/header along Z (defaults to first/last bay opening edges). */
  rowMinZ?: number;
  rowMaxZ?: number;
  /** Distance from facade plane to the pit-box lane centre (m); positions the gantry boom over the box. */
  boxLaneDistance?: number;
  /**
   * Boom centre height above the bay floor (m). Default 4.35, below the ground-floor wall top; keep the whole
   * boom above 3.8 m where it reaches over the pit boxes.
   */
  gantryY?: number;
  /**
   * How far the boom reaches out from the facade (m). Default: past the pit-box lane centre. Circuits with a
   * ground floor too low for a boom over the pit boxes pass a short reach, so it stays under the door lintel.
   */
  gantryReachM?: number;
  /** Row-z range [from, to] without garages: no facade is built there (two garage groups in one row). */
  rowGap?: readonly [number, number];
  /** Pit-road height relative to the row origin along the row (m); every bay follows it (floor, walls, header). */
  floorY?: (z: number) => number;
  /** Full placement of the bay centred at `z` (curved pit lanes). Overrides `floorY`. */
  bayFrame?: (z: number, out: THREE.Matrix4) => THREE.Matrix4;
  /** Distance between Car #1 / Car #2 stall centres (default GARAGE_BAY_SPAN_M). */
  stallSpanM?: number;
  nameplateWidth?: number;
  nameplateHeight?: number;
  nameplateY?: number;
  /** Facade concrete tone for the header and gap piers. */
  facadeColor?: number;
  namePrefix?: string;
}

function makeGarageEpoxyTexture(): THREE.CanvasTexture {
  return canvasTex(
    256,
    256,
    (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 256, 256);
      g.addColorStop(0, '#141c29');
      g.addColorStop(0.45, '#1a2434');
      g.addColorStop(1, '#101722');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 256);
      // Subtle glossy epoxy sheen streaks + fine flakes (deterministic, no random per-load flicker).
      ctx.strokeStyle = 'rgba(148, 184, 230, 0.08)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      for (let i = -256; i < 256; i += 64) {
        ctx.moveTo(i, 256);
        ctx.lineTo(i + 256, 0);
      }
      ctx.stroke();
      ctx.fillStyle = 'rgba(180,210,245,0.08)';
      for (let i = 0; i < 420; i += 3) {
        ctx.fillRect((i * 73 + 19) % 256, (i * 151 + 47) % 256, 2, 2);
      }
      ctx.fillStyle = 'rgba(5,10,18,0.08)';
      for (let i = 0; i < 420; i++) {
        if (i % 3 === 0) continue;
        ctx.fillRect((i * 73 + 19) % 256, (i * 151 + 47) % 256, 2, 2);
      }
    },
    { repeat: true, anisotropy: 4 },
  );
}

function makeGarageTelemetryTexture(): THREE.CanvasTexture {
  const tex = canvasTex(
    512,
    256,
    (ctx) => {
      ctx.fillStyle = '#05101d';
      ctx.fillRect(0, 0, 512, 256);
      // Header bar
      const hg = ctx.createLinearGradient(0, 0, 512, 0);
      hg.addColorStop(0, '#0b3b66');
      hg.addColorStop(1, '#0a2138');
      ctx.fillStyle = hg;
      ctx.fillRect(0, 0, 512, 38);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(0, 36, 512, 3);
      ctx.fillStyle = '#e0f2fe';
      ctx.font = '900 19px Inter, Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('LIVE TELEMETRY', 14, 20);
      ctx.fillStyle = '#7dd3fc';
      ctx.font = '700 15px Inter, Arial, monospace';
      ctx.textAlign = 'right';
      ctx.fillText('CAR #1  ·  CAR #2', 498, 20);
      // Grid
      ctx.strokeStyle = 'rgba(56,189,248,0.16)';
      ctx.lineWidth = 1;
      for (let x = 16; x <= 496; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 46);
        ctx.lineTo(x, 186);
        ctx.stroke();
      }
      for (let y = 58; y <= 186; y += 32) {
        ctx.beginPath();
        ctx.moveTo(8, y);
        ctx.lineTo(504, y);
        ctx.stroke();
      }
      // Telemetry traces
      const trace = (color: string, amp: number, freq: number, phase: number, baseY: number) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        for (let i = 0; i <= 48; i++) {
          const u = i / 48;
          const y = baseY + Math.sin(u * freq + phase) * amp + Math.sin(u * freq * 2.7 + phase) * amp * 0.35;
          if (i === 0) ctx.moveTo(8 + u * 496, y);
          else ctx.lineTo(8 + u * 496, y);
        }
        ctx.stroke();
      };
      trace('#38bdf8', 16, 9.2, 0.4, 104);
      trace('#f97316', 12, 12.4, 1.8, 140);
      trace('#a3e635', 8, 15.5, 2.6, 168);
      trace('#f43f5e', 6, 20.1, 0.9, 78);
      // Bottom readout tiles
      const tiles: readonly [string, string, string][] = [
        ['SPD', '312', '#38bdf8'],
        ['THR', '87%', '#a3e635'],
        ['BRK', '12%', '#f43f5e'],
        ['ERS', '64%', '#facc15'],
        ['LAP', '1:32.4', '#e2e8f0'],
      ];
      tiles.forEach(([label, val, col], i) => {
        const x = 8 + i * 100;
        ctx.fillStyle = 'rgba(15,35,58,0.92)';
        ctx.fillRect(x, 200, 92, 48);
        ctx.strokeStyle = 'rgba(56,189,248,0.35)';
        ctx.strokeRect(x + 0.5, 200.5, 91, 47);
        ctx.fillStyle = 'rgba(148,197,235,0.85)';
        ctx.font = '700 12px Inter, Arial, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(label, x + 8, 214);
        ctx.fillStyle = col;
        ctx.font = '900 24px Inter, Arial, monospace';
        ctx.fillText(val, x + 8, 235);
      });
    },
    { repeat: false, anisotropy: 4 },
  );
  return tex;
}

const GARAGE_FASCIA_ROW_H = 160;
const GARAGE_FASCIA_ATLAS_H = 2048;
const GARAGE_FASCIA_ATLAS_W = 2048;

function makeGarageFasciaAtlas(teams: readonly TeamGarageSpec[]): THREE.CanvasTexture {
  const rowH = GARAGE_FASCIA_ROW_H;
  return canvasTex(
    GARAGE_FASCIA_ATLAS_W,
    GARAGE_FASCIA_ATLAS_H,
    (ctx) => {
      ctx.fillStyle = '#070c14';
      ctx.fillRect(0, 0, GARAGE_FASCIA_ATLAS_W, GARAGE_FASCIA_ATLAS_H);
      teams.forEach((team, i) => {
        const y = i * rowH;
        const col = `#${team.color.toString(16).padStart(6, '0')}`;
        const grad = ctx.createLinearGradient(0, y, GARAGE_FASCIA_ATLAS_W, y + rowH);
        grad.addColorStop(0, '#0a1423');
        grad.addColorStop(0.55, '#101e33');
        grad.addColorStop(1, '#070d17');
        ctx.fillStyle = grad;
        ctx.fillRect(0, y, GARAGE_FASCIA_ATLAS_W, rowH);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, y, GARAGE_FASCIA_ATLAS_W, rowH);
        ctx.clip();
        // Carbon diagonal motif (single batched stroke per row)
        ctx.strokeStyle = 'rgba(255,255,255,0.045)';
        ctx.lineWidth = 18;
        ctx.beginPath();
        for (let x = -rowH; x < GARAGE_FASCIA_ATLAS_W + rowH; x += 64) {
          ctx.moveTo(x, y + rowH);
          ctx.lineTo(x + rowH, y);
        }
        ctx.stroke();
        // Team colour speed sweep on the right
        ctx.fillStyle = col;
        ctx.globalAlpha = 0.22;
        ctx.beginPath();
        ctx.moveTo(GARAGE_FASCIA_ATLAS_W * 0.66, y);
        ctx.lineTo(GARAGE_FASCIA_ATLAS_W, y);
        ctx.lineTo(GARAGE_FASCIA_ATLAS_W, y + rowH);
        ctx.lineTo(GARAGE_FASCIA_ATLAS_W * 0.78, y + rowH);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.restore();
        // Crisp top / bottom team colour bands
        ctx.fillStyle = col;
        ctx.fillRect(0, y + 6, GARAGE_FASCIA_ATLAS_W, 11);
        ctx.fillRect(0, y + rowH - 13, GARAGE_FASCIA_ATLAS_W, 9);
        // Team code badge
        ctx.fillStyle = col;
        ctx.fillRect(28, y + 35, 196, 90);
        ctx.fillStyle = '#07101c';
        ctx.font = '900 58px Inter, Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(team.code, 126, y + 81);
        // Team name
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 76px Inter, Arial, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(team.fullName, 252, y + 70, 1500);
        // Sub-line
        ctx.fillStyle = 'rgba(226,232,240,0.78)';
        ctx.font = '700 25px Inter, Arial, sans-serif';
        ctx.fillText('F1 TEAM GARAGE  ·  CAR #1 / CAR #2  ·  LIVE TELEMETRY', 256, y + 126);
        // Right-side chevrons in team colour
        ctx.strokeStyle = col;
        ctx.lineWidth = 12;
        ctx.lineJoin = 'miter';
        for (let k = 0; k < 3; k++) {
          const cx = GARAGE_FASCIA_ATLAS_W - 176 + k * 42;
          ctx.beginPath();
          ctx.moveTo(cx, y + 48);
          ctx.lineTo(cx + 26, y + 80);
          ctx.lineTo(cx, y + 112);
          ctx.stroke();
        }
        // Divider under each row
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(0, y + rowH - 3, GARAGE_FASCIA_ATLAS_W, 3);
      });
    },
    { repeat: false, anisotropy: 8 },
  );
}

/**
 * Shared lightweight Pit-Garage Bay row builder (V4-02).
 * Local frame: x = 0 at the garage facade plane, +X points out toward the pit lane, -X recesses into the
 * building; y = 0 at pit-floor level; Z runs along the pit building. Every bay has a real recessed epoxy
 * interior, two team-coloured stalls (Car #1 / Car #2), partition walls with team motif, glowing telemetry
 * wall screen, overhead LED ceiling strips, an overhead gantry boom over the pit box, a Pirelli S/M/H spare
 * tyre rack, a low tool chest and a crisp team fascia nameplate. All repeated parts are batched into
 * per-call shared-geometry InstancedMeshes (≈10 draw calls for the whole 11-team row) and every resource
 * lives under the returned Group so `disposeObjectTree()` frees it cleanly on circuit swap.
 */
export function buildTeamGarageBays(opts: TeamGarageBaysOptions): THREE.Group {
  const { teams, bayZ, bayWidth } = opts;
  if (teams.length === 0) return new THREE.Group();
  if (bayZ.length !== teams.length) {
    throw new Error(`buildTeamGarageBays: bayZ length ${bayZ.length} != teams length ${teams.length}`);
  }
  const n = teams.length;
  const bayDepth = opts.bayDepth ?? 7.5;
  const bayHeight = opts.bayHeight ?? 4.1;
  const wallHeight = opts.wallHeight ?? 6.2;
  const stallSpan = Math.max(3.6, Math.min(opts.stallSpanM ?? GARAGE_BAY_SPAN_M, bayWidth - (bayWidth < 10 ? 2.9 : 3.4)));
  const boxLaneDistance = opts.boxLaneDistance ?? 4.4;
  const npW = opts.nameplateWidth ?? Math.min(bayWidth * 1.08, 24);
  const npH =
    opts.nameplateHeight ?? Math.min(1.9, Math.max(1.15, (wallHeight - bayHeight) * 0.92));
  const npY =
    opts.nameplateY ??
    Math.min(wallHeight - npH * 0.5 - 0.06, bayHeight + (wallHeight - bayHeight) * 0.52);
  const gantryY = opts.gantryY ?? Math.min(4.35, wallHeight - 0.25);
  // A long boom hangs beside the door, past the end of the team name, so it never covers it from the pit lane.
  const gantryDz = opts.gantryReachM !== undefined ? 0 : 0.35 - bayWidth * 0.5;
  // Boom is always rooted at the facade header and reaches past the pit-box lane centre.
  const gantryLen =
    opts.gantryReachM !== undefined ? opts.gantryReachM + 0.25 : Math.max(6.2, boxLaneDistance + 1.7);
  const gantryCenterX = -0.25 + gantryLen * 0.5;
  const gantryLedLen =
    opts.gantryReachM !== undefined ? gantryLen - 0.5 : Math.max(5.6, boxLaneDistance + 1.2);
  const facadeColor = opts.facadeColor ?? 0xd6dce5;
  const prefix = opts.namePrefix ?? 'team';

  const sorted = bayZ
    .map((z, i) => ({ z, i }))
    .sort((a, b) => a.z - b.z);
  const rowMinZ = opts.rowMinZ ?? sorted[0].z - bayWidth * 0.5;
  const rowMaxZ = opts.rowMaxZ ?? sorted[sorted.length - 1].z + bayWidth * 0.5;

  // One matrix per bay (row frame): shear along the pit slope, or the custom frame on curved pit lanes.
  const bayMatrix: THREE.Matrix4[] = [];
  if (opts.bayFrame || opts.floorY) {
    const recenter = new THREE.Matrix4();
    for (const { z } of sorted) {
      const m = new THREE.Matrix4();
      if (opts.bayFrame) opts.bayFrame(z, m).multiply(recenter.makeTranslation(0, 0, -z));
      else if (opts.floorY) {
        const h = bayWidth * 0.5;
        const slope = (opts.floorY(z + h) - opts.floorY(z - h)) / bayWidth;
        m.set(1, 0, 0, 0, 0, 1, slope, opts.floorY(z) - slope * z, 0, 0, 1, 0, 0, 0, 0, 1);
      }
      bayMatrix.push(m);
    }
  }
  const bayMatrixAt = (z: number): THREE.Matrix4 | null => {
    if (bayMatrix.length === 0) return null;
    let k = 0;
    while (k < sorted.length - 1 && z > (sorted[k].z + sorted[k + 1].z) * 0.5) k++;
    return bayMatrix[k];
  };

  interface InstSpec {
    pos: [number, number, number];
    scale: [number, number, number];
    rotY?: number;
    rotZ?: number;
    color?: number;
  }
  const facadeSpecs: InstSpec[] = [];
  const wallSpecs: InstSpec[] = [];
  const accentSpecs: InstSpec[] = [];
  const equipSpecs: InstSpec[] = [];
  const floorSpecs: InstSpec[] = [];
  const telemetrySpecs: InstSpec[] = [];
  const tyreSpecs: InstSpec[] = [];

  // Facade header band + solid gap piers (closes every non-opening segment of the row).
  const facadeFrontX = 0.18;
  const facadeBlockDepth = bayDepth + 0.3;
  const facadeCenterX = facadeFrontX - facadeBlockDepth * 0.5;
  const addPier = (from: number, to: number): void => {
    if (to - from <= 0.06) return;
    facadeSpecs.push({
      pos: [facadeCenterX, bayHeight * 0.5, (from + to) * 0.5],
      scale: [facadeBlockDepth, bayHeight, to - from],
    });
  };
  // Split at the midpoint between bays, so each piece moves with its own bay on a sloping or curved pit lane.
  const curveLap = opts.bayFrame ? 0.35 : 0; // closes the hairline wedge between two rotated bays
  for (let k = 0; k < n; k++) {
    const z = sorted[k].z;
    let from = k === 0 ? rowMinZ : (sorted[k - 1].z + z) * 0.5 - curveLap;
    let to = k === n - 1 ? rowMaxZ : (z + sorted[k + 1].z) * 0.5 + curveLap;
    if (opts.rowGap && z > opts.rowGap[1]) from = Math.max(from, opts.rowGap[1]);
    if (opts.rowGap && z < opts.rowGap[0]) to = Math.min(to, opts.rowGap[0]);
    facadeSpecs.push({
      pos: [facadeCenterX, bayHeight + (wallHeight - bayHeight) * 0.5, (from + to) * 0.5],
      scale: [facadeBlockDepth, Math.max(0.25, wallHeight - bayHeight), Math.max(0.2, to - from)],
    });
    addPier(from, z - bayWidth * 0.5);
    addPier(z + bayWidth * 0.5, to);
  }

  const telemetryTex = makeGarageTelemetryTexture();
  const screenW = Math.min(bayWidth * 0.56, 7.6);
  const screenH = Math.min(1.95, bayHeight - 1.15);
  const screenY = bayHeight * 0.57;
  const screenX = -bayDepth + 0.2;

  for (let i = 0; i < n; i++) {
    const team = teams[i];
    const z = bayZ[i];
    const col = team.color;

    // ---- Epoxy floor
    floorSpecs.push({
      pos: [-bayDepth * 0.5, 0.025, z],
      scale: [bayDepth - 0.06, 0.05, bayWidth - 0.16],
    });

    // ---- Interior shell (light walls, darker ceiling)
    const wallZ = bayWidth * 0.5 - 0.12;
    for (const side of [-1, 1]) {
      wallSpecs.push({
        pos: [-bayDepth * 0.5, bayHeight * 0.5, z + side * wallZ],
        scale: [bayDepth - 0.04, bayHeight, 0.14],
        color: 0xd9e0ea,
      });
    }
    wallSpecs.push({
      pos: [-bayDepth + 0.07, bayHeight * 0.5, z],
      scale: [0.14, bayHeight, bayWidth - 0.2],
      color: 0xe7edf5,
    });
    wallSpecs.push({
      pos: [-bayDepth * 0.5, bayHeight - 0.05, z],
      scale: [bayDepth - 0.08, 0.1, bayWidth - 0.12],
      color: 0x4b5563,
    });

    // ---- Team-coloured floor guide lines for the two stalls (Car #1 & Car #2)
    const stallHalf = 1.06;
    const lineLen = Math.max(2.4, bayDepth - 1.7);
    const lineX = -bayDepth + 1.0 + lineLen * 0.5;
    for (const stall of [-1, 1]) {
      const cz = z + stall * stallSpan * 0.5;
      for (const lz of [-stallHalf, stallHalf]) {
        accentSpecs.push({
          pos: [lineX, 0.06, cz + lz],
          scale: [lineLen, 0.02, 0.075],
          color: col,
        });
      }
      accentSpecs.push({
        pos: [-bayDepth + 1.0, 0.06, cz],
        scale: [0.075, 0.02, stallHalf * 2 + 0.075],
        color: col,
      });
      accentSpecs.push({
        pos: [-0.58, 0.06, cz],
        scale: [0.075, 0.02, stallHalf * 2 + 0.075],
        color: col,
      });
    }

    // ---- Side partition wall team motif (top strip + diagonal slash)
    for (const side of [-1, 1]) {
      const zInner = z + side * (bayWidth * 0.5 - 0.2);
      accentSpecs.push({
        pos: [-bayDepth * 0.5, bayHeight - 0.26, zInner],
        scale: [bayDepth - 0.55, 0.14, 0.035],
        color: col,
      });
      accentSpecs.push({
        pos: [-bayDepth * 0.5, 2.15, zInner],
        scale: [Math.min(bayDepth * 0.95, 6.4), 0.32, 0.035],
        rotZ: side * 0.34,
        color: col,
      });
    }
    // Back wall team band + telemetry screen side pillars
    accentSpecs.push({
      pos: [-bayDepth + 0.15, bayHeight - 0.32, z],
      scale: [0.035, 0.16, bayWidth - 0.42],
      color: col,
    });
    for (const side of [-1, 1]) {
      accentSpecs.push({
        pos: [-bayDepth + 0.15, screenY, z + side * (screenW * 0.5 + 0.16)],
        scale: [0.035, screenH + 0.28, 0.12],
        color: col,
      });
    }

    // ---- Overhead gantry boom LED status strip + ceiling LED strip lights
    accentSpecs.push({
      pos: [gantryCenterX, gantryY - 0.14, z + gantryDz],
      scale: [gantryLedLen, 0.1, 0.48],
      color: col,
    });
    for (const side of [-1, 1]) {
      accentSpecs.push({
        pos: [-bayDepth * 0.5, bayHeight - 0.125, z + side * bayWidth * 0.24],
        scale: [bayDepth - 1.3, 0.07, 0.24],
        color: 0xeaf6ff,
      });
    }

    // ---- Gantry boom, telemetry bezel, tyre rack frame, low tool chest
    equipSpecs.push({
      pos: [gantryCenterX, gantryY, z + gantryDz],
      scale: [gantryLen, 0.26, 0.42],
      color: 0x1b2430,
    });
    equipSpecs.push({
      pos: [0.38, gantryY + 0.08, z + gantryDz],
      scale: [0.55, 0.5, 0.55],
      color: 0x1b2430,
    });
    equipSpecs.push({
      pos: [-bayDepth + 0.125, screenY, z],
      scale: [0.11, screenH + 0.3, screenW + 0.28],
      color: 0x111827,
    });
    const xRack = -bayDepth + 0.68;
    const zRack = z + bayWidth * 0.5 - 1.62;
    for (const side of [-1, 1]) {
      equipSpecs.push({
        pos: [xRack - 0.2, 1.0, zRack + side * 1.24],
        scale: [0.1, 1.95, 0.12],
        color: 0x2b3442,
      });
    }
    for (const sy of [0.08, 0.74, 1.4, 1.99]) {
      equipSpecs.push({
        pos: [xRack - 0.04, sy, zRack],
        scale: [0.48, 0.07, 2.56],
        color: 0x2b3442,
      });
    }
    const zChest = z - bayWidth * 0.5 + 1.45;
    const xChest = bayWidth < 10 ? -bayDepth + 0.66 : -1.35; // narrow bays: behind the parked car
    equipSpecs.push({
      pos: [xChest, 0.47, zChest],
      scale: [0.78, 0.86, 2.35],
      color: col,
    });
    equipSpecs.push({
      pos: [xChest, 0.935, zChest],
      scale: [0.86, 0.07, 2.45],
      color: 0xcbd5e1,
    });
    for (const dy of [0.32, 0.62]) {
      equipSpecs.push({
        pos: [xChest + 0.395, dy, zChest],
        scale: [0.025, 0.05, 2.1],
        color: 0x0f172a,
      });
    }

    // ---- Pirelli S / M / H spare tyre racks (3 columns x 3 tyres)
    const compoundColors = [0xe10600, 0xfacc15, 0xf8fafc];
    for (let c = 0; c < 3; c++) {
      const tz = zRack + (c - 1) * 0.82;
      for (let row = 0; row < 3; row++) {
        tyreSpecs.push({
          pos: [xRack, 0.42 + row * 0.66, tz],
          scale: [1, 1, 1],
          rotZ: Math.PI / 2,
          color: compoundColors[c],
        });
      }
    }

    // ---- Glowing telemetry wall screen
    telemetrySpecs.push({
      pos: [screenX, screenY, z],
      scale: [screenW, screenH, 1],
      rotY: Math.PI / 2,
    });
  }

  // ---- Shared material / geometry pool for this row only (freed with the group on dispose)
  const group = new THREE.Group();
  group.name = `${prefix}_pit_garage_row`;

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  const colorCache = new Map<number, [number, number, number]>();
  const rgbFor = (hex: number): [number, number, number] => {
    let rgb = colorCache.get(hex);
    if (!rgb) {
      tmpColor.setHex(hex);
      rgb = [tmpColor.r, tmpColor.g, tmpColor.b];
      colorCache.set(hex, rgb);
    }
    return rgb;
  };
  const addInstanced = (
    name: string,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    specs: readonly InstSpec[],
    useColor: boolean,
  ): THREE.InstancedMesh => {
    const count = Math.max(1, specs.length);
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const matArr = mesh.instanceMatrix.array as Float32Array;
    const colArr = useColor ? new Float32Array(count * 3) : null;
    if (colArr) mesh.instanceColor = new THREE.InstancedBufferAttribute(colArr, 3);
    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      const bm = bayMatrixAt(s.pos[2]);
      const o = i * 16;
      if (s.rotY === undefined && s.rotZ === undefined) {
        const sx = s.scale[0];
        const sy = s.scale[1];
        const sz = s.scale[2];
        const tx = s.pos[0];
        const ty = s.pos[1];
        const tz = s.pos[2];
        if (bm) {
          const m = bm.elements;
          matArr[o] = m[0] * sx; matArr[o + 1] = m[1] * sx; matArr[o + 2] = m[2] * sx; matArr[o + 3] = 0;
          matArr[o + 4] = m[4] * sy; matArr[o + 5] = m[5] * sy; matArr[o + 6] = m[6] * sy; matArr[o + 7] = 0;
          matArr[o + 8] = m[8] * sz; matArr[o + 9] = m[9] * sz; matArr[o + 10] = m[10] * sz; matArr[o + 11] = 0;
          matArr[o + 12] = m[0] * tx + m[4] * ty + m[8] * tz + m[12];
          matArr[o + 13] = m[1] * tx + m[5] * ty + m[9] * tz + m[13];
          matArr[o + 14] = m[2] * tx + m[6] * ty + m[10] * tz + m[14];
          matArr[o + 15] = 1;
        } else {
          matArr[o] = sx; matArr[o + 1] = 0; matArr[o + 2] = 0; matArr[o + 3] = 0;
          matArr[o + 4] = 0; matArr[o + 5] = sy; matArr[o + 6] = 0; matArr[o + 7] = 0;
          matArr[o + 8] = 0; matArr[o + 9] = 0; matArr[o + 10] = sz; matArr[o + 11] = 0;
          matArr[o + 12] = tx; matArr[o + 13] = ty; matArr[o + 14] = tz; matArr[o + 15] = 1;
        }
      } else {
        dummy.position.set(s.pos[0], s.pos[1], s.pos[2]);
        dummy.rotation.set(0, s.rotY ?? 0, s.rotZ ?? 0);
        dummy.scale.set(s.scale[0], s.scale[1], s.scale[2]);
        dummy.updateMatrix();
        if (bm) dummy.matrix.premultiply(bm);
        matArr.set(dummy.matrix.elements, o);
      }
      if (colArr) {
        const rgb = rgbFor(s.color ?? 0xffffff);
        const co = i * 3;
        colArr[co] = rgb[0];
        colArr[co + 1] = rgb[1];
        colArr[co + 2] = rgb[2];
      }
    }
    if (specs.length === 0) {
      matArr[0] = 0.0001; matArr[5] = 0.0001; matArr[10] = 0.0001; matArr[15] = 1;
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.name = name;
    group.add(mesh);
    return mesh;
  };

  // Epoxy floor
  addInstanced(
    `${prefix}_garage_epoxy_floor`,
    unitBox,
    new THREE.MeshPhongMaterial({
      map: makeGarageEpoxyTexture(),
      color: 0xffffff,
      specular: new THREE.Color(0x8fb4d9),
      shininess: 92,
    }),
    floorSpecs,
    false,
  );
  // Facade header + gap piers
  addInstanced(
    `${prefix}_garage_facade`,
    unitBox,
    new THREE.MeshLambertMaterial({ color: facadeColor }),
    facadeSpecs,
    false,
  );
  // Interior walls & ceiling (tinted via instance colours)
  addInstanced(
    `${prefix}_garage_shell`,
    unitBox,
    new THREE.MeshLambertMaterial({ color: 0xffffff }),
    wallSpecs,
    true,
  );
  // Emissive-style team graphic accents + LED strips
  const accentMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  accentMat.toneMapped = false;
  addInstanced(`${prefix}_garage_accents`, unitBox, accentMat, accentSpecs, true);
  // Gantry booms, rack frames, tool chests, bezels
  addInstanced(
    `${prefix}_garage_equipment`,
    unitBox,
    new THREE.MeshLambertMaterial({ color: 0xffffff }),
    equipSpecs,
    true,
  );
  // Pirelli spare tyres
  addInstanced(
    `${prefix}_garage_tyres`,
    new THREE.CylinderGeometry(0.33, 0.33, 0.26, 12),
    new THREE.MeshLambertMaterial({ color: 0xffffff }),
    tyreSpecs,
    true,
  );
  // Telemetry wall screens
  const telemetryMat = new THREE.MeshBasicMaterial({ map: telemetryTex });
  telemetryMat.toneMapped = false;
  addInstanced(
    `${prefix}_garage_telemetry`,
    new THREE.PlaneGeometry(1, 1),
    telemetryMat,
    telemetrySpecs,
    false,
  );

  // ---- Team fascia nameplate atlas (single draw call for all teams, crisp 2048px rows)
  const fPos = new Float32Array(n * 4 * 3);
  const fNrm = new Float32Array(n * 4 * 3);
  const fUv = new Float32Array(n * 4 * 2);
  const fIdx = new Uint16Array(n * 6);
  const atlasX = facadeFrontX + 0.025;
  const corner = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const z = bayZ[i];
    const zL = z + npW * 0.5;
    const zR = z - npW * 0.5;
    const yB = npY - npH * 0.5;
    const yT = npY + npH * 0.5;
    const vTop = 1 - (i * GARAGE_FASCIA_ROW_H) / GARAGE_FASCIA_ATLAS_H;
    const vBot = 1 - ((i + 1) * GARAGE_FASCIA_ROW_H) / GARAGE_FASCIA_ATLAS_H;
    const vp = i * 12;
    // BL, BR, TR, TL viewed from +X (texture reads left -> right along -Z)
    fPos[vp] = atlasX;
    fPos[vp + 1] = yB;
    fPos[vp + 2] = zL;
    fPos[vp + 3] = atlasX;
    fPos[vp + 4] = yB;
    fPos[vp + 5] = zR;
    fPos[vp + 6] = atlasX;
    fPos[vp + 7] = yT;
    fPos[vp + 8] = zR;
    fPos[vp + 9] = atlasX;
    fPos[vp + 10] = yT;
    fPos[vp + 11] = zL;
    const bm = bayMatrixAt(z);
    if (bm) {
      for (let k = 0; k < 4; k++) {
        const v = corner.fromArray(fPos, vp + k * 3).applyMatrix4(bm);
        v.toArray(fPos, vp + k * 3);
      }
    }
    for (let k = 0; k < 4; k++) {
      fNrm[vp + k * 3] = 1;
      fNrm[vp + k * 3 + 1] = 0;
      fNrm[vp + k * 3 + 2] = 0;
    }
    const uvBase = i * 8;
    fUv[uvBase] = 0;
    fUv[uvBase + 1] = vBot;
    fUv[uvBase + 2] = 1;
    fUv[uvBase + 3] = vBot;
    fUv[uvBase + 4] = 1;
    fUv[uvBase + 5] = vTop;
    fUv[uvBase + 6] = 0;
    fUv[uvBase + 7] = vTop;
    const ib = i * 6;
    const vb = i * 4;
    fIdx[ib] = vb;
    fIdx[ib + 1] = vb + 1;
    fIdx[ib + 2] = vb + 2;
    fIdx[ib + 3] = vb;
    fIdx[ib + 4] = vb + 2;
    fIdx[ib + 5] = vb + 3;
  }
  const fasciaGeo = new THREE.BufferGeometry();
  fasciaGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
  fasciaGeo.setAttribute('normal', new THREE.BufferAttribute(fNrm, 3));
  fasciaGeo.setAttribute('uv', new THREE.BufferAttribute(fUv, 2));
  fasciaGeo.setIndex(new THREE.BufferAttribute(fIdx, 1));
  fasciaGeo.computeBoundingSphere();
  const fasciaMat = new THREE.MeshBasicMaterial({ map: makeGarageFasciaAtlas(teams) });
  fasciaMat.toneMapped = false;
  const fascia = new THREE.Mesh(fasciaGeo, fasciaMat);
  fascia.name = `${prefix}_garage_fascia_atlas`;
  fascia.frustumCulled = false;
  group.add(fascia);

  // Keep the row sorted visually independent of sliding geometry; no runtime updates needed.
  group.userData.garageBaySpanM = stallSpan;
  group.userData.garageRow = opts;
  return group;
}

/**
 * Rebuilds every garage row of a loaded circuit for a new team order, so signs, colours and bays match the
 * boxes that cars and crew use. `before` / `after` map team code -> box lap fraction. A 12th entrant gets its
 * own bay. Team-coloured paint and paddock parts tagged with `userData.garageTeam` follow the same order.
 * Returns the stall spacing (m) of the rebuilt bays, or null when the circuit has no garage row.
 */
export function applyGarageOrder(
  root: THREE.Object3D,
  before: Record<string, number>,
  after: Record<string, number>,
  teams: readonly TeamGarageSpec[],
): number | null {
  let spanM: number | null = null;
  const rows: THREE.Object3D[] = [];
  const tagged: THREE.Mesh[] = [];
  root.traverse((o) => {
    if (o.userData.garageRow) rows.push(o);
    else if (o.userData.garageTeam) tagged.push(o as THREE.Mesh);
  });
  const specOf = (code: string): TeamGarageSpec =>
    teams.find((t) => t.code === code) ?? { code, fullName: code, color: DEFAULT_TEAM_COLORS[code] ?? 0x00d2ff };
  // Signed lap distance around one reference box: safe when the row crosses the t = 0/1 seam
  const refT = Object.values(before)[0] ?? 0;
  const rel = (t: number): number => ((t - refT + 1.5) % 1) - 0.5;

  for (const row of rows) {
    const opts = row.userData.garageRow as TeamGarageBaysOptions;
    const slots = opts.teams
      .map((t, i) => ({ d: rel(before[t.code] ?? refT), z: opts.bayZ[i] }))
      .sort((a, b) => a.d - b.d);
    if (slots.length < 2) continue;
    const zAt = (t: number): number => {
      const d = rel(t);
      let k = 0;
      while (k < slots.length - 2 && d > slots[k + 1].d) k++;
      const a = slots[k];
      const b = slots[k + 1];
      return a.z + ((b.z - a.z) * (d - a.d)) / (b.d - a.d);
    };
    const order = Object.keys(after).sort((a, b) => rel(after[a]) - rel(after[b]));
    const bayZ = order.map((code) => zAt(after[code]));
    let pitch = Infinity;
    for (let i = 1; i < bayZ.length; i++) pitch = Math.min(pitch, Math.abs(bayZ[i] - bayZ[i - 1]));
    const next = buildTeamGarageBays({
      ...opts,
      teams: order.map((code) => {
        const known = opts.teams.find((t) => t.code === code);
        return known ?? specOf(code);
      }),
      bayZ,
      bayWidth: Math.min(opts.bayWidth, pitch - 0.3),
      nameplateWidth: opts.nameplateWidth !== undefined ? Math.min(opts.nameplateWidth, pitch - 0.3) : undefined,
    });
    next.position.copy(row.position);
    next.quaternion.copy(row.quaternion);
    next.scale.copy(row.scale);
    const parent = row.parent;
    if (!parent) continue;
    parent.remove(row);
    disposeGarageRow(row);
    parent.add(next);
    spanM = next.userData.garageBaySpanM as number;
  }

  for (const mesh of tagged) {
    const d = rel(before[mesh.userData.garageTeam as string] ?? refT);
    let best = '';
    for (const code of Object.keys(after)) {
      if (!best || Math.abs(rel(after[code]) - d) < Math.abs(rel(after[best]) - d)) best = code;
    }
    const mat = mesh.material as THREE.MeshBasicMaterial;
    if (best && mat.color) mat.color.setHex(specOf(best).color);
  }
  return spanM;
}

function disposeGarageRow(row: THREE.Object3D): void {
  row.traverse((o) => {
    const mesh = o as THREE.InstancedMesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    const mat = mesh.material as THREE.MeshLambertMaterial;
    mat.map?.dispose();
    mat.dispose();
    if (mesh.isInstancedMesh) mesh.dispose();
  });
}

/**
 * Height of the pit road (m, relative to `origin.y`) along the local +Z axis of a pit building that stands at
 * `origin` with heading `yaw`. `lat` is the signed lateral offset of the garage facade.
 */
export function makePitFloorProfile(
  curve: THREE.CatmullRomCurve3,
  origin: THREE.Vector3,
  yaw: number,
  lat: number,
  fromT: number,
  toT: number,
  samples = 120,
): (z: number) => number {
  const zs: number[] = [];
  const ys: number[] = [];
  const span = wrapPitT(toT - fromT);
  for (let i = 0; i <= samples; i++) {
    const f = sampleTrackFrame(curve, wrapPitT(fromT + (span * i) / samples));
    const dx = f.pos.x + f.right.x * lat - origin.x;
    const dz = f.pos.z + f.right.z * lat - origin.z;
    const z = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    if (zs.length && z <= zs[zs.length - 1]) continue; // keep it a function of z where the road bends back
    zs.push(z);
    ys.push(f.pos.y - origin.y);
  }
  return (z: number): number => {
    const last = zs.length - 1;
    if (z <= zs[0]) return ys[0];
    if (z >= zs[last]) return ys[last];
    let lo = 0;
    let hi = last;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (zs[mid] <= z) lo = mid;
      else hi = mid;
    }
    return ys[lo] + ((ys[hi] - ys[lo]) * (z - zs[lo])) / (zs[hi] - zs[lo]);
  };
}

/**
 * Makes a level pit building follow the sloping pit road: every vertex moves vertically by `floorY(z)`, long
 * boxes and planes are subdivided first. `frame` is the object whose local +Z runs along the building. Garage
 * rows are skipped (they take `floorY` themselves). Foundations are only ever lowered, never lifted off the ground.
 */
export function drapeAlongPitRoad(
  objects: readonly THREE.Object3D[],
  frame: THREE.Object3D,
  floorY: (z: number) => number,
): void {
  frame.updateWorldMatrix(true, false);
  const frameInv = frame.matrixWorld.clone().invert();
  const toFrame = new THREE.Matrix4();
  const toLocal = new THREE.Matrix4();
  const inst = new THREE.Matrix4();
  const shift = new THREE.Matrix4();
  const v = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const visit = (o: THREE.Object3D): void => {
    if (o.userData.garageRow) return;
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      toFrame.multiplyMatrices(frameInv, mesh.matrixWorld);
      toLocal.copy(toFrame).invert();
      const im = o as THREE.InstancedMesh;
      if (im.isInstancedMesh) {
        for (let i = 0; i < im.count; i++) {
          im.getMatrixAt(i, inst);
          v.setFromMatrixPosition(inst).applyMatrix4(toFrame);
          shift.makeTranslation(0, floorY(v.z), 0);
          inst.premultiply(toFrame).premultiply(shift).premultiply(toLocal);
          im.setMatrixAt(i, inst);
        }
        im.instanceMatrix.needsUpdate = true;
      } else {
        const src = mesh.geometry;
        src.computeBoundingBox();
        const bb = src.boundingBox!;
        const par = (src as THREE.BoxGeometry).parameters as { width?: number; height?: number; depth?: number } | undefined;
        const segs = (x: number, y: number, z: number, len: number): number =>
          Math.max(1, Math.ceil((Math.abs(axis.set(x, y, z).transformDirection(toFrame).z) * len) / 8));
        const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-3;
        let geo: THREE.BufferGeometry | null = null;
        if (src.type === 'BoxGeometry' && par?.width && par.height && par.depth && near(bb.max.x - bb.min.x, par.width) && near(bb.max.y - bb.min.y, par.height)) {
          geo = new THREE.BoxGeometry(
            par.width, par.height, par.depth,
            segs(1, 0, 0, par.width), 1, segs(0, 0, 1, par.depth),
          );
          geo.translate((bb.min.x + bb.max.x) / 2, (bb.min.y + bb.max.y) / 2, (bb.min.z + bb.max.z) / 2);
        } else if (src.type === 'PlaneGeometry' && par?.width && par.height) {
          const flat = near(bb.max.y, bb.min.y); // rotateX(-90deg) already baked into the vertices
          geo = new THREE.PlaneGeometry(
            par.width, par.height,
            segs(1, 0, 0, par.width), flat ? segs(0, 0, 1, par.height) : segs(0, 1, 0, par.height),
          );
          if (flat) geo.rotateX(-Math.PI / 2);
        }
        if (geo) mesh.userData.drapedStepM = 8; // vertex spacing along the slope, read by the scene checks
        else geo = src.clone();
        const pos = geo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(toFrame);
          const dy = floorY(v.z);
          v.y += v.y < -0.45 ? Math.min(0, dy) : dy;
          v.applyMatrix4(toLocal);
          pos.setXYZ(i, v.x, v.y, v.z);
        }
        pos.needsUpdate = true;
        geo.computeVertexNormals();
        geo.computeBoundingBox();
        geo.computeBoundingSphere();
        mesh.geometry = geo;
      }
    }
    for (const c of o.children) visit(c);
  };
  for (const o of objects) {
    o.updateWorldMatrix(true, true);
    visit(o);
  }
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
  // Single arc-length lookup shared by position and tangent (identical output to
  // getPointAt + getTangentAt, which would run the binary search twice per frame).
  const u = curve.getUtoTmapping(tt, 0);
  const pos = curve.getPoint(u);
  const tan = curve.getTangent(u).normalize();
  const right = new THREE.Vector3().crossVectors(tan, WORLD_UP);
  if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
  else right.normalize();
  return { pos, tan, right };
}

const wrapPitT = (t: number): number => ((t % 1) + 1) % 1;
const smoothPit01 = (x: number): number => {
  const c = x < 0 ? 0 : x > 1 ? 1 : x;
  return c * c * (3 - 2 * c);
};

export interface PitPathBounds {
  left: number;
  right: number;
  inner: number;
  outer: number;
  u: number;
  span: number;
  inLane: boolean;
  hw: number;
}

const PIT_PATH_SCRATCH: PitPathBounds = {
  left: 0,
  right: 0,
  inner: 0,
  outer: 0,
  u: 0,
  span: 0,
  inLane: false,
  hw: 0,
};
const PIT_EDGE_MARGIN = 0.4;
const PIT_ENTRY_LEAD = 3.0;
const PIT_EXIT_LEAD = 3.5;

function clampTrackPitLane(lane: number, hw: number): number {
  const lo = -hw + 0.4;
  const hi = hw - 0.4;
  return lane < lo ? lo : lane > hi ? hi : lane;
}

function clampPitCorridorLane(lane: number, b: PitPathBounds): number {
  const lo = b.left + PIT_EDGE_MARGIN;
  const hi = b.right - PIT_EDGE_MARGIN;
  if (hi < lo) return (b.left + b.right) * 0.5;
  return lane < lo ? lo : lane > hi ? hi : lane;
}

/**
 * Sample the signed lateral corridor of the actual pit-lane asphalt ribbon at `t`
 * into `out` (zero allocation). Falls back to a smooth tapered corridor derived
 * from `pitInnerLat`/`pitOuterLat` (or fast/box offsets) when no exact surveyed
 * edge callbacks are attached.
 */
export function samplePitPathBounds(
  pitInfo: PitLaneInfo,
  halfWidthAt: (t: number) => number,
  t: number,
  out: PitPathBounds,
): void {
  const sign = pitInfo.fastLaneOffset >= 0 ? 1 : -1;
  let hw = halfWidthAt(t);
  if (!(hw > 0.2)) hw = 7;
  const laneStart = pitInfo.laneStartT ?? pitInfo.entryT;
  const laneEnd = pitInfo.laneEndT ?? pitInfo.exitT;
  const span = wrapPitT(laneEnd - laneStart);
  let delta = wrapPitT(t - laneStart);
  if (delta > 1 - 1e-9) delta = 0;
  const inLane = span > 1e-6 && delta <= span + 1e-6;
  out.hw = hw;
  out.span = span;
  out.inLane = inLane;
  out.u = span > 1e-6 ? Math.min(1, delta / span) : 0;
  if (!inLane) {
    out.left = 0;
    out.right = 0;
    out.inner = 0;
    out.outer = 0;
    return;
  }

  let left: number;
  let right: number;
  let exact = false;
  if (pitInfo.pitEdgeLeftAt && pitInfo.pitEdgeRightAt) {
    left = pitInfo.pitEdgeLeftAt(t);
    right = pitInfo.pitEdgeRightAt(t);
    if (Number.isFinite(left) && Number.isFinite(right)) {
      if (left > right) {
        const tmp = left;
        left = right;
        right = tmp;
      }
      exact = true;
    } else {
      left = 0;
      right = 0;
    }
  } else {
    left = 0;
    right = 0;
  }
  if (!exact) {
    const fastAbs = Math.max(0.5, Math.abs(pitInfo.fastLaneOffset));
    const boxAbs = Math.max(0.5, Math.abs(pitInfo.boxLaneOffset));
    const loAbs = Math.min(fastAbs, boxAbs);
    const hiAbs = Math.max(fastAbs, boxAbs);
    const spread = Math.max(2.0, hiAbs - loAbs);
    const innerAbs =
      pitInfo.pitInnerLat !== undefined && Number.isFinite(pitInfo.pitInnerLat)
        ? Math.abs(pitInfo.pitInnerLat)
        : loAbs - Math.min(4.8, Math.max(2.4, spread * 0.63));
    const outerAbs =
      pitInfo.pitOuterLat !== undefined && Number.isFinite(pitInfo.pitOuterLat)
        ? Math.abs(pitInfo.pitOuterLat)
        : hiAbs + Math.min(5.2, Math.max(2.2, spread * 0.78));
    const u = out.u;
    const openRaw = u < 0.2 ? u / 0.2 : u > 0.86 ? (1 - u) / 0.14 : 1;
    const ease = smoothPit01(openRaw);
    const startNear = sign * (hw + 0.05);
    const startFar = sign * (hw + 0.85);
    const fullNear = sign * innerAbs;
    const fullFar = sign * outerAbs;
    const near = startNear + (fullNear - startNear) * ease;
    const far = startFar + (fullFar - startFar) * ease;
    left = Math.min(near, far);
    right = Math.max(near, far);
  }
  out.left = left;
  out.right = right;
  if (sign > 0) {
    out.inner = left;
    out.outer = right;
  } else {
    out.inner = right;
    out.outer = left;
  }
}

/**
 * Unified pit-lane path target (signed lateral offset) for all phases:
 * ENTRY follows the pit taper then smoothsteps onto the box lane `pitTurnWindowM` before boxT;
 * EXIT curves off the box to the fast lane then merges along the actual taper back
 * to `pitSign * (halfWidth - 1.2)`; RED_RETURN follows the entry taper to fast lane.
 * `progress` = forward distance in metres (ENTRY: to box; EXIT: from box), or
 * normalized 0..1 blend for QUEUE. Returns a lane target without allocations.
 */
export function computePitPathLane(
  pitInfo: PitLaneInfo,
  halfWidthAt: (t: number) => number,
  t: number,
  phase: 'ENTRY' | 'BOX' | 'EXIT' | 'RED_RETURN' | 'QUEUE' | 'NONE',
  _boxT: number,
  progress: number,
  outBounds?: PitPathBounds,
): number {
  const b = outBounds ?? PIT_PATH_SCRATCH;
  samplePitPathBounds(pitInfo, halfWidthAt, t, b);
  const sign = pitInfo.fastLaneOffset >= 0 ? 1 : -1;
  const hw = b.hw;
  const fast = pitInfo.fastLaneOffset;
  const box = pitInfo.boxLaneOffset;
  const trackSide = sign * Math.max(0.3, hw - 1.2);
  const entrySide = sign * Math.max(0.3, hw - PIT_EDGE_MARGIN);
  const laneStart = pitInfo.laneStartT ?? pitInfo.entryT;
  const laneEnd = pitInfo.laneEndT ?? pitInfo.exitT;
  const wallEnd = pitInfo.wallEndT;
  const exitT = pitInfo.exitT;
  let base = fast;
  let d: number;
  let p: number;

  if (phase === 'BOX') {
    return b.inLane ? clampPitCorridorLane(box, b) : box;
  }
  if (phase === 'QUEUE') {
    const qBlend = Number.isFinite(progress) ? (progress < 0 ? 0 : progress > 1 ? 1 : progress) : 0;
    const qLane = fast + sign * pitQueueOutM(Math.abs(box - fast));
    base = fast + (qLane - fast) * qBlend;
    return b.inLane ? clampPitCorridorLane(base, b) : clampTrackPitLane(base, hw);
  }
  if (phase === 'ENTRY' || phase === 'RED_RETURN') {
    if (!b.inLane) return clampTrackPitLane(entrySide, hw);
    const extendsPit = sign > 0 ? b.right > hw + 0.1 : b.left < -hw - 0.1;
    if (!extendsPit) return clampTrackPitLane(entrySide, hw);
    // Aim straight for the fast lane; the corridor clamp rides the actual taper
    // (outer edge while the pit ribbon opens, inner edge if it bends back).
    base = fast;
    const turnM = pitTurnWindowM(fast, box);
    p = 0;
    if (phase === 'ENTRY' && Number.isFinite(progress) && progress >= 0 && progress < turnM) {
      p = smoothPit01(1 - progress / turnM);
      base = fast + (box - fast) * p;
    }
    const width = b.right - b.left;
    const innerLead = Math.min(PIT_ENTRY_LEAD, Math.max(PIT_EDGE_MARGIN, width - PIT_EDGE_MARGIN));
    let hi = b.right - PIT_EDGE_MARGIN;
    let lo = b.left + innerLead;
    // Narrow ribbon: lo and hi are the same line, so float noise must not flip the target to the centre
    if (lo > hi && lo - hi < 1e-6) lo = hi;
    if (hi < lo) {
      const mid = (b.left + b.right) * 0.5;
      lo = mid;
      hi = mid;
    }
    // A box may sit where the ribbon already narrows (last Melbourne bay): release the clamp with the box turn
    const kept = base < lo ? lo : base > hi ? hi : base;
    return kept + (base - kept) * Math.min(1, p * 2);
  }
  if (phase === 'EXIT') {
    d = wrapPitT(t - laneStart);
    const dWallEnd = wrapPitT(wallEnd - laneStart);
    if (d < dWallEnd) {
      const distFromBox = Number.isFinite(progress) && progress >= 0 ? progress : 0;
      p = smoothPit01(distFromBox / pitTurnWindowM(fast, box));
      base = box + (fast - box) * p;
    } else {
      const dExit = wrapPitT(exitT - laneStart);
      const dEnd = wrapPitT(laneEnd - laneStart);
      const dTaperEnd = dEnd > dWallEnd ? dEnd : dExit;
      // Finish the merge at ~87% of the taper: the car follows its target with a short lag
      p = smoothPit01(((d - dWallEnd) * 1.15) / Math.max(1e-5, dTaperEnd - dWallEnd));
      base = fast + (trackSide - fast) * p;
    }
    if (!b.inLane) return clampTrackPitLane(base, hw);
    const tLo = -hw + PIT_EDGE_MARGIN;
    const tHi = hw - PIT_EDGE_MARGIN;
    if (base >= tLo && base <= tHi) return base;
    let lo = b.left + PIT_EDGE_MARGIN;
    let hi = b.right - PIT_EDGE_MARGIN;
    if (hi < lo) {
      const mid = (b.left + b.right) * 0.5;
      lo = mid;
      hi = mid;
    }
    if (sign > 0) {
      // Lead the car inward off the closing outer edge; at the final pinch use the
      // inner-most safe corridor lane so the merge continues onto the main track.
      const hiLead = Math.max(lo, b.right - PIT_EXIT_LEAD);
      if (base >= lo && base <= hi) return base <= hiLead ? base : hiLead;
      if (base > hi) return hiLead;
      if (base > tHi) return lo;
      return tLo;
    }
    const loLead = Math.min(hi, b.left + PIT_EXIT_LEAD);
    if (base >= lo && base <= hi) return base >= loLead ? base : loLead;
    if (base < lo) return loLead;
    if (base < tLo) return hi;
    return tHi;
  }
  return clampTrackPitLane(trackSide, hw);
}

// ---- Safety Car: one drive model for raceScene.ts and the headless pit checks (zero allocation per step)
/** How fast (1/s) the drawn car follows its computed place and heading. */
export const SC_DRAW_POS_RATE = 26;
export const SC_DRAW_TURN_RATE = 10;
/** Share of a race car's speed the Safety Car takes through a corner. */
const SC_CORNER_SHARE = 0.5;
const SC_CORNER_G_MS2 = 6;
const SC_CORNER_BRAKE_MS2 = 7;
const SC_PROFILE_STEP_M = 4;
const SC_ACCEL_MS2 = 4.5;
const SC_EXIT_KMH = 100;
const SC_PARK_BRAKE_MS2 = 3.5;
const SC_LINE_BRAKE_MS2 = 8;
const SC_LANE_GAIN = 4;
const SC_LANE_ACC = 12;
const SC_PREVIEW_S = 1 / SC_LANE_GAIN;
const SC_RIBBON_MARGIN = 1.1;

/** Moving state of the Safety Car. On a custom pit road (Monaco, Madrid) `lane` counts in pit-lane terms. */
export interface ScDriveState {
  t: number;
  lane: number;
  laneVel: number;
  /** km/h */
  speed: number;
  /** Sideways per metre forward: how far the nose points across the road. */
  slip: number;
}

/** Fixed points of the Safety Car's way out and back, worked out once per circuit. */
export interface ScPitPlan {
  parkT: number;
  /** It may turn in for the pits only inside this window, so it always has room to reach the entry. */
  turnInFromT: number;
  turnInToT: number;
  /** Where the pit entry / exit road lies closest to the track: the only places it changes between them. */
  crossInT: number;
  crossOutT: number;
  /** Widest strip (m) between track and pit road at the two crossings. */
  crossInGapM: number;
  crossOutGapM: number;
  /** From here on, once called in, it slows for the corners before its turn-in. */
  easeOffT: number;
  /** Past the pit exit: from here it waits for the leader. */
  clearT: number;
  /** Per `SC_PROFILE_STEP_M` of the lap: top speed (km/h) with braking for corners, and bend (rad/m, right positive). */
  topKmh: Float32Array;
  bend: Float32Array;
}

/** Top speed (km/h) of the Safety Car at `t` when it drives on its own. */
export const scTopKmh = (plan: ScPitPlan, t: number): number =>
  plan.topKmh[Math.min(plan.topKmh.length - 1, Math.floor(t * plan.topKmh.length))];

const scBend = (plan: ScPitPlan, t: number): number =>
  plan.bend[Math.min(plan.bend.length - 1, Math.floor(t * plan.bend.length))];

export function planScPit(
  pitInfo: PitLaneInfo,
  halfWidthAt: (t: number) => number,
  lengthM: number,
  curve: THREE.Curve<THREE.Vector3>,
  raceKmhAt: (t: number) => number,
): ScPitPlan {
  const count = Math.max(8, Math.round(lengthM / SC_PROFILE_STEP_M));
  const cellM = lengthM / count;
  const topKmh = new Float32Array(count);
  const bend = new Float32Array(count);
  const t0 = new THREE.Vector3();
  const t1 = new THREE.Vector3();
  curve.getTangentAt(0, t0);
  for (let i = 0; i < count; i++) {
    curve.getTangentAt(((i + 1) % count) / count, t1);
    bend[i] = Math.atan2(t0.x * t1.z - t0.z * t1.x, t0.x * t1.x + t0.z * t1.z) / cellM;
    const cornerKmh = Math.sqrt(SC_CORNER_G_MS2 / Math.max(1e-4, Math.abs(bend[i]))) * 3.6;
    topKmh[i] = Math.max(24, Math.min(raceKmhAt(i / count) * SC_CORNER_SHARE, cornerKmh));
    t0.copy(t1);
  }
  // Two laps backwards, so the braking also reaches across the start line
  for (let i = count * 2 - 1; i >= 0; i--) {
    const next = topKmh[(i + 1) % count] / 3.6;
    topKmh[i % count] = Math.min(topKmh[i % count], Math.sqrt(next * next + 2 * SC_CORNER_BRAKE_MS2 * cellM) * 3.6);
  }
  const parkT = pitScParkT(pitInfo);
  const exitClear = pitInfo.exitT + 0.01;
  let crossInT = pitInfo.entryT;
  let crossOutT = pitInfo.exitT;
  let clearT = wrapPitT(exitClear);
  let crossInGapM = 0;
  let crossOutGapM = 0;
  if (!pitInfo.samplePitFrame) {
    const b: PitPathBounds = { left: 0, right: 0, inner: 0, outer: 0, u: 0, span: 0, inLane: false, hw: 0 };
    const laneStart = pitInfo.laneStartT ?? pitInfo.entryT;
    const laneEnd = pitInfo.laneEndT ?? pitInfo.exitT;
    const gapAt = (t: number): number => {
      samplePitPathBounds(pitInfo, halfWidthAt, t, b);
      // The pit road may also start or end inside the track: that far in it is no place to cross either
      const gap = Math.abs(b.inner) - b.hw;
      return !b.inLane ? Infinity : gap < -1.5 ? 9 : Math.max(0, gap);
    };
    const inSpanM = Math.max(10, Math.min(
      wrapPitT(pitInfo.wallStartT - laneStart),
      wrapPitT((pitInfo.speedLimitStartT ?? pitInfo.wallStartT) - laneStart),
    ) * lengthM - 25);
    const outFromT = pitInfo.wallEndT + 2 / lengthM;
    let outSpanM = Math.max(1, wrapPitT(laneEnd - outFromT) * lengthM - 20);
    // The exit road must be left before a corner so tight that its inside would hardly move forward (Spa, Jeddah, Miami)
    for (let m = 0; m < outSpanM; m += 2) {
      if (bend[Math.floor(wrapPitT(outFromT + m / lengthM) * count) % count] * pitInfo.fastLaneOffset > 0.5) {
        outSpanM = Math.max(1, m - 32);
        break;
      }
    }
    crossInGapM = Infinity;
    for (let m = 0; m <= inSpanM; m++) crossInGapM = Math.min(crossInGapM, gapAt(laneStart + m / lengthM));
    for (let m = 0; m <= inSpanM; m++) {
      crossInT = wrapPitT(laneStart + m / lengthM);
      if (gapAt(crossInT) <= crossInGapM + 0.05) break;
    }
    crossOutGapM = Infinity;
    for (let m = 0; m <= outSpanM; m++) crossOutGapM = Math.min(crossOutGapM, gapAt(outFromT + m / lengthM));
    for (let m = Math.floor(outSpanM); m >= 0; m--) {
      crossOutT = wrapPitT(outFromT + m / lengthM);
      if (gapAt(crossOutT) <= crossOutGapM + 0.05) break;
    }
    if (crossInGapM > 8) crossInGapM = 0;
    if (crossOutGapM > 8) crossOutGapM = 0;
    clearT = wrapPitT(pitInfo.wallEndT + Math.max(wrapPitT(exitClear - pitInfo.wallEndT), wrapPitT(laneEnd - pitInfo.wallEndT)));
  }
  return {
    parkT,
    easeOffT: wrapPitT(crossInT - 700 / lengthM),
    turnInFromT: wrapPitT(crossInT - 200 / lengthM),
    turnInToT: wrapPitT(crossInT - 110 / lengthM),
    crossInT,
    crossOutT,
    crossInGapM,
    crossOutGapM,
    clearT,
    topKmh,
    bend,
  };
}

/** True while the Safety Car position is measured along a custom pit road (Monaco, Madrid), not the track. */
export const onCustomPitRoad = (pitInfo: PitLaneInfo, t: number): boolean =>
  !!pitInfo.samplePitFrame && inPitArc(pitInfo.entryT, pitInfo.exitT, t);

/** Steers the Safety Car toward `target` with limited sideways speed and acceleration, so its heading never jumps. */
export function steerScLane(s: ScDriveState, target: number, plan: ScPitPlan, onPitRoad: boolean, dt: number): void {
  const bendPerM = onPitRoad ? 0 : scBend(plan, s.t);
  // On the inside of a bend the car covers less ground than its place along the lap suggests
  const forward = (s.speed / 3.6) * Math.min(1, Math.max(0.25, 1 - bendPerM * s.lane));
  const maxVel = Math.min(5.5, forward * 0.5);
  const want = Math.min(maxVel, Math.max(-maxVel, (target - s.lane) * SC_LANE_GAIN));
  const dv = SC_LANE_ACC * dt;
  s.laneVel += Math.min(dv, Math.max(-dv, want - s.laneVel));
  s.lane += s.laneVel * dt;
  s.slip = s.laneVel / Math.max(1, forward);
}

/** Lane beside the pit-side edge of the track where the Safety Car waits for the leader. */
export const scWaitLane = (pitInfo: PitLaneInfo, halfWidthAt: (t: number) => number, t: number): number =>
  pitTrackSide(pitInfo) * Math.max(2, halfWidthAt(t) - 1.6);

function scPitTarget(
  plan: ScPitPlan,
  pitInfo: PitLaneInfo,
  halfWidthAt: (t: number) => number,
  s: ScDriveState,
  returning: boolean,
  lengthM: number,
  b: PitPathBounds,
): number {
  const fast = pitInfo.fastLaneOffset;
  const box = pitInfo.scParkLane ?? pitInfo.boxLaneOffset;
  const toParkM = wrapPitT(plan.parkT - s.t) * lengthM;
  const aheadM = (s.speed / 3.6) * SC_PREVIEW_S;
  const previewM = returning ? Math.min(aheadM, toParkM) : aheadM;
  const t = wrapPitT(s.t + previewM / lengthM);
  const custom = !!pitInfo.samplePitFrame;
  let base = fast;
  if (returning) {
    if (custom ? !onCustomPitRoad(pitInfo, s.t) : toParkM - previewM > wrapPitT(plan.parkT - plan.crossInT) * lengthM) {
      return custom ? 0 : pitTrackSide(pitInfo) * (halfWidthAt(t) - SC_RIBBON_MARGIN);
    }
    // Into the slot over the last 32 m, straight again for the last 4 m
    base = fast + (box - fast) * smoothPit01((32 - (toParkM - previewM)) / 28);
  } else {
    const past = wrapPitT(t - plan.parkT);
    if (custom ? !onCustomPitRoad(pitInfo, s.t) : past >= wrapPitT(plan.crossOutT - plan.parkT)) {
      return scWaitLane(pitInfo, halfWidthAt, t);
    }
    base = box + (fast - box) * smoothPit01((past * lengthM - 2) / 26);
  }
  if (custom) return base;
  samplePitPathBounds(pitInfo, halfWidthAt, t, b);
  // Near the crossing, once past the pit wall, it keeps to the track side of the exit road
  if (
    !returning &&
    wrapPitT(t - plan.parkT) > wrapPitT(pitInfo.wallEndT + 10 / lengthM - plan.parkT) &&
    wrapPitT(plan.crossOutT - t) * lengthM < 70
  ) base = 0;
  if (!b.inLane) return base;
  const margin = Math.min(SC_RIBBON_MARGIN, (b.right - b.left) / 2);
  return Math.min(b.right - margin, Math.max(b.left + margin, base));
}

/**
 * One step of the Safety Car out of its slot onto the track, or (`returning`) from the track back into its slot.
 * Returns true once it has cleared the pit exit, or has come to rest in the slot.
 */
export function stepScPit(
  s: ScDriveState,
  plan: ScPitPlan,
  pitInfo: PitLaneInfo,
  halfWidthAt: (t: number) => number,
  lengthM: number,
  limitKmh: number,
  returning: boolean,
  dt: number,
  bounds: PitPathBounds,
): boolean {
  const target = scPitTarget(plan, pitInfo, halfWidthAt, s, returning, lengthM, bounds);
  const cap = Math.min(pitSpeedCapKmh(pitInfo, s.t, lengthM, limitKmh), scTopKmh(plan, s.t));
  let stepM: number;
  let toParkM = Infinity;
  if (returning) {
    const limitMs = limitKmh / 3.6;
    toParkM = wrapPitT(plan.parkT - s.t) * lengthM;
    const toLine = wrapPitT((pitInfo.speedLimitStartT ?? pitInfo.entryT) - s.t);
    const line = toLine > 0.5 ? limitMs : Math.sqrt(limitMs * limitMs + 2 * SC_LINE_BRAKE_MS2 * toLine * lengthM);
    const park = Math.max(0.4, Math.sqrt(2 * SC_PARK_BRAKE_MS2 * toParkM));
    const v = Math.min(cap / 3.6, line, park, s.speed / 3.6 + SC_ACCEL_MS2 * dt);
    // Never brakes harder than a road car can, even if it turned in too fast
    s.speed = Math.max(v, Math.min(park, s.speed / 3.6 - 11 * dt)) * 3.6;
    stepM = Math.min(toParkM, (s.speed / 3.6) * dt);
  } else {
    s.speed = Math.max(Math.min(SC_EXIT_KMH, cap, s.speed + SC_ACCEL_MS2 * 3.6 * dt), s.speed - 11 * 3.6 * dt);
    stepM = (s.speed / 3.6) * dt;
  }
  const wasCustom = onCustomPitRoad(pitInfo, s.t);
  steerScLane(s, target, plan, wasCustom, dt);
  // On the outside of a bend the way is longer than along the centreline
  if (!wasCustom) stepM /= Math.max(1, 1 - scBend(plan, s.t) * s.lane);
  s.t = wrapPitT(s.t + stepM / lengthM);
  const isCustom = onCustomPitRoad(pitInfo, s.t);
  // A custom pit road starts and ends on the centreline: there the lane changes its reference, not the car its place
  if (isCustom !== wasCustom) s.lane += isCustom ? pitInfo.fastLaneOffset : -pitInfo.fastLaneOffset;
  if (!returning) return inPitArc(plan.clearT, wrapPitT(plan.clearT + 0.3), s.t);
  if (toParkM - stepM > 0.02) return false;
  s.t = plan.parkT;
  s.speed = 0;
  s.laneVel = 0;
  s.slip = 0;
  return true;
}
export interface PitRibbonEdgeSamplers {
  leftAt: (t: number) => number;
  rightAt: (t: number) => number;
}

/** Builds zero-allocation ribbon-edge samplers matching a standard tapered pit-lane ribbon. */
export function createTaperedPitRibbonEdges(
  laneStartT: number,
  laneEndT: number,
  innerLat: number,
  outerLat: number,
  halfWidth: number | ((t: number) => number),
  openFrac = 0.2,
  closeFrac = 0.86,
): PitRibbonEdgeSamplers {
  const span = wrapPitT(laneEndT - laneStartT);
  const sign = innerLat >= 0 ? 1 : -1;
  const innerAbs = Math.abs(innerLat);
  const outerAbs = Math.abs(outerLat);
  const sample = (t: number, wantLeft: boolean): number => {
    const u = span > 1e-6 ? Math.min(1, wrapPitT(t - laneStartT) / span) : 0;
    const openRaw = u < openFrac ? u / openFrac : u > closeFrac ? (1 - u) / (1 - closeFrac) : 1;
    const ease = smoothPit01(openRaw);
    const hw = typeof halfWidth === 'function' ? halfWidth(t) : halfWidth;
    const near = sign * (hw + 0.05) + (sign * innerAbs - sign * (hw + 0.05)) * ease;
    const far = sign * (hw + 0.85) + (sign * outerAbs - sign * (hw + 0.85)) * ease;
    const lo = Math.min(near, far);
    const hi = Math.max(near, far);
    return wantLeft ? lo : hi;
  };
  return {
    leftAt: (t: number) => sample(t, true),
    rightAt: (t: number) => sample(t, false),
  };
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
  /** Optional normalized range [tMin, tMax] (0..1) to build only a sub-span of a closed ribbon. */
  tMin?: number;
  tMax?: number;
  /** Skip indexedVertexNormals and emit flat +Y normals (0, 1, 0) for horizontal ribbons. */
  flatUpNormals?: boolean;
  /** Skip per-triangle winding flip check for narrow ribbons or vertical walls that cannot fold over. */
  skipUpCheck?: boolean;
}

/**
 * Builds a closed-loop ribbon `BufferGeometry` along `curve` supporting variable track width,
 * optional banking angle, and optional segment skips (e.g. pit-lane side / overpass bridges).
 */
function triangleFacesUp(p: Float32Array, a: number, b: number, c: number): boolean {
  const abx = p[b * 3] - p[a * 3];
  const abz = p[b * 3 + 2] - p[a * 3 + 2];
  const acx = p[c * 3] - p[a * 3];
  const acz = p[c * 3 + 2] - p[a * 3 + 2];
  return abz * acx - abx * acz > -1e-4;
}

/** Same result as `BufferGeometry.computeVertexNormals()` for an indexed mesh, straight on the typed arrays. */
export function indexedVertexNormals(pos: Float32Array, idx: ArrayLike<number>): Float32Array {
  const out = new Float32Array(pos.length);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3;
    const b = idx[i + 1] * 3;
    const c = idx[i + 2] * 3;
    const cbx = pos[c] - pos[b];
    const cby = pos[c + 1] - pos[b + 1];
    const cbz = pos[c + 2] - pos[b + 2];
    const abx = pos[a] - pos[b];
    const aby = pos[a + 1] - pos[b + 1];
    const abz = pos[a + 2] - pos[b + 2];
    const nx = cby * abz - cbz * aby;
    const ny = cbz * abx - cbx * abz;
    const nz = cbx * aby - cby * abx;
    out[a] += nx;
    out[a + 1] += ny;
    out[a + 2] += nz;
    out[b] += nx;
    out[b + 1] += ny;
    out[b + 2] += nz;
    out[c] += nx;
    out[c + 1] += ny;
    out[c + 2] += nz;
  }
  for (let i = 0; i < out.length; i += 3) {
    const x = out[i];
    const y = out[i + 1];
    const z = out[i + 2];
    const k = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    out[i] = x * k;
    out[i + 1] = y * k;
    out[i + 2] = z * k;
  }
  return out;
}

export function buildRibbonGeometry(curve: THREE.CatmullRomCurve3, opts: RibbonOptions): THREE.BufferGeometry {
  const { samples, lengthM, uvLenM, latLeft, latRight, yLeft, yRight, bankAngle, skip, frames, tMin, tMax, flatUpNormals, skipUpCheck } = opts;
  const iStart = tMin !== undefined ? Math.max(0, Math.floor(tMin * samples) - 1) : 0;
  const iEnd = tMax !== undefined ? Math.min(samples, Math.ceil(tMax * samples) + 1) : samples;
  const segCount = Math.max(0, iEnd - iStart);
  const vertCount = segCount + 1;
  // Preallocate typed arrays (avoids per-sample growth/re-packing of plain JS arrays).
  const posArr = new Float32Array(vertCount * 6);
  const uvArr = new Float32Array(vertCount * 4);
  const idxArr =
    segCount * 2 + 1 < 65535 ? new Uint16Array(segCount * 6) : new Uint32Array(segCount * 6);
  const hasBank = bankAngle !== undefined;
  let pp = 0;
  let up = 0;

  for (let k = 0; k < vertCount; k++) {
    const i = iStart + k;
    const ii = i % samples;
    const t = ii / samples;
    const { pos, right } = frames?.[ii] ?? sampleTrackFrame(curve, t);
    const l = latLeft(t);
    const r = latRight(t);
    let yl = yLeft ? yLeft(t) : 0;
    let yr = yRight ? yRight(t) : 0;
    let xl = l;
    let xr = r;
    if (hasBank) {
      const bank = bankAngle!(t);
      const sinB = Math.sin(bank);
      const cosB = Math.cos(bank);
      yl += l * sinB;
      yr += r * sinB;
      xl = l * cosB;
      xr = r * cosB;
    }

    posArr[pp++] = pos.x + right.x * xl;
    posArr[pp++] = pos.y + yl;
    posArr[pp++] = pos.z + right.z * xl;
    posArr[pp++] = pos.x + right.x * xr;
    posArr[pp++] = pos.y + yr;
    posArr[pp++] = pos.z + right.z * xr;
    const v = ((i / samples) * lengthM) / uvLenM;
    uvArr[up++] = 0;
    uvArr[up++] = v;
    uvArr[up++] = 1;
    uvArr[up++] = v;
  }

  let ip = 0;
  for (let k = 0; k < segCount; k++) {
    const i = iStart + k;
    const tMid = (i + 0.5) / samples;
    if (skip && skip(tMid)) continue;
    const a = k * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    // Counter-clockwise winding viewed from +Y so face normals point UP.
    // Where a wide ribbon folds over itself inside a tight corner the triangle would face down and render black: flip it.
    if (skipUpCheck) {
      idxArr[ip++] = a;
      idxArr[ip++] = b;
      idxArr[ip++] = d;
      idxArr[ip++] = a;
      idxArr[ip++] = d;
      idxArr[ip++] = c;
    } else {
      const abdUp = triangleFacesUp(posArr, a, b, d);
      idxArr[ip++] = a;
      idxArr[ip++] = abdUp ? b : d;
      idxArr[ip++] = abdUp ? d : b;
      const adcUp = triangleFacesUp(posArr, a, d, c);
      idxArr[ip++] = a;
      idxArr[ip++] = adcUp ? d : c;
      idxArr[ip++] = adcUp ? c : d;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  const index = ip === idxArr.length ? idxArr : idxArr.slice(0, ip);
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  if (flatUpNormals) {
    const nrm = new Float32Array(posArr.length);
    for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1;
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  } else {
    geo.setAttribute('normal', new THREE.BufferAttribute(indexedVertexNormals(posArr, index), 3));
  }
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
  frames?: readonly TrackFrame[],
): TrackClearanceHelper {
  const inPitZone = (t: number) =>
    pit ? (pit.entryT > pit.exitT ? t >= pit.entryT || t <= pit.exitT : t >= pit.entryT && t <= pit.exitT) : false;
  const pitMin = pit ? Math.min(pit.fastLat, pit.boxLat) - 3.5 : 0;
  const pitMax = pit ? Math.max(pit.fastLat, pit.boxLat) + 3.5 : 0;

  const ptsX = new Float64Array(samples);
  const ptsZ = new Float64Array(samples);
  const ptsHw = new Float64Array(samples);
  const ptsRx = new Float64Array(samples);
  const ptsRz = new Float64Array(samples);
  const ptsInPit = new Uint8Array(samples);
  const reuseFrames = frames !== undefined && frames.length === samples;
  let maxWidth = 0;
  let ptsMinX = Infinity;
  let ptsMaxX = -Infinity;
  let ptsMinZ = Infinity;
  let ptsMaxZ = -Infinity;
  for (let i = 0; i < samples; i++) {
    const t = i / samples;
    const f = reuseFrames ? frames![i] : sampleTrackFrame(curve, t);
    const x = f.pos.x;
    const z = f.pos.z;
    const hw = getHalfW(t) + kerbW;
    ptsX[i] = x;
    ptsZ[i] = z;
    ptsHw[i] = hw;
    ptsRx[i] = f.right.x;
    ptsRz[i] = f.right.z;
    ptsInPit[i] = inPitZone(t) ? 1 : 0;
    if (hw > maxWidth) maxWidth = hw;
    if (x < ptsMinX) ptsMinX = x;
    if (x > ptsMaxX) ptsMaxX = x;
    if (z < ptsMinZ) ptsMinZ = z;
    if (z > ptsMaxZ) ptsMaxZ = z;
  }

  const cellSize = 30;
  const invCell = 1 / cellSize;
  const gx0 = Math.floor(ptsMinX * invCell);
  const gz0 = Math.floor(ptsMinZ * invCell);
  const gw = Math.floor(ptsMaxX * invCell) - gx0 + 1;
  const gh = Math.floor(ptsMaxZ * invCell) - gz0 + 1;
  const gridCount = gw * gh;
  const cellCount = new Int32Array(gridCount);
  for (let i = 0; i < samples; i++) {
    const cid = (Math.floor(ptsX[i] * invCell) - gx0) * gh + (Math.floor(ptsZ[i] * invCell) - gz0);
    cellCount[cid]++;
  }
  const cellStart = new Int32Array(gridCount + 1);
  for (let c = 0; c < gridCount; c++) cellStart[c + 1] = cellStart[c] + cellCount[c];
  const cellCursor = cellStart.slice(0, gridCount);
  const px = new Float64Array(samples);
  const pz = new Float64Array(samples);
  const phw = new Float64Array(samples);
  const prx = new Float64Array(samples);
  const prz = new Float64Array(samples);
  const pinPit = new Uint8Array(samples);
  for (let i = 0; i < samples; i++) {
    const cid = (Math.floor(ptsX[i] * invCell) - gx0) * gh + (Math.floor(ptsZ[i] * invCell) - gz0);
    const dst = cellCursor[cid]++;
    px[dst] = ptsX[i];
    pz[dst] = ptsZ[i];
    phw[dst] = ptsHw[i];
    prx[dst] = ptsRx[i];
    prz[dst] = ptsRz[i];
    pinPit[dst] = ptsInPit[i];
  }
  const hasPit = pit !== undefined;
  const RING_OFFSETS: readonly (readonly (readonly [number, number])[])[] = [0, 1, 2, 3].map((r) => {
    const ring: [number, number][] = [];
    for (let ox = -r; ox <= r; ox++) {
      for (let oz = -r; oz <= r; oz++) {
        if (Math.max(Math.abs(ox), Math.abs(oz)) === r) ring.push([ox, oz]);
      }
    }
    return ring;
  });
  const clearanceAt = (x: number, z: number): number => {
    if (x < ptsMinX - 90 || x > ptsMaxX + 90 || z < ptsMinZ - 90 || z > ptsMaxZ + 90) return Infinity;
    let best = Infinity;
    const cx = Math.floor(x * invCell);
    const cz = Math.floor(z * invCell);
    for (let r = 0; r <= 3; r++) {
      if (r > 0 && best < Infinity) {
        const minRingDist = (r - 1) * cellSize;
        const limit = hasPit ? (36 > best + maxWidth ? 36 : best + maxWidth) : best + maxWidth;
        if (minRingDist > limit) break;
      }
      const ring = RING_OFFSETS[r];
      for (let oi = 0; oi < ring.length; oi++) {
        const ox = ring[oi][0];
        const oz = ring[oi][1];
        const gx = cx + ox - gx0;
        if (gx < 0 || gx >= gw) continue;
        const gz = cz + oz - gz0;
        if (gz < 0 || gz >= gh) continue;
        const cid = gx * gh + gz;
        const s0 = cellStart[cid];
        const s1 = cellStart[cid + 1];
        if (s0 === s1) continue;
        if (r > 0) {
          const nearX = ox === 0 ? 0 : x - (cx + (ox < 0 ? ox + 1 : ox)) * cellSize;
          const nearZ = oz === 0 ? 0 : z - (cz + (oz < 0 ? oz + 1 : oz)) * cellSize;
          const radius = hasPit ? (36 > best + maxWidth ? 36 : best + maxWidth) : best + maxWidth;
          if (nearX * nearX + nearZ * nearZ > radius * radius) continue;
        }
        for (let k = s0; k < s1; k++) {
          const dx = x - px[k];
          const dz = z - pz[k];
          const d2 = dx * dx + dz * dz;
          if (d2 > 8100) continue;
          const inP = pinPit[k];
          if (!inP && best < Infinity) {
            const bound = best + maxWidth;
            if (bound >= 0 && d2 >= bound * bound) continue;
          }
          const d = Math.sqrt(d2);
          const c = d - phw[k];
          if (c < best) best = c;
          if (inP && d < 36) {
            const rx = prx[k];
            const rz = prz[k];
            const lat = dx * rx + dz * rz;
            const along = Math.abs(dx * -rz + dz * rx);
            if (along < 6.0 && lat > pitMin && lat < pitMax) {
              const pen = Math.min(lat - pitMin, pitMax - lat);
              if (-pen < best) best = -pen;
            }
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
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  if (plinthDrop > 0.1) {
    const plinth = new THREE.Mesh(unitBox, mats.steel);
    plinth.scale.set(width + 1.6, plinthDrop + 0.6, depth + 1.6);
    plinth.position.set(0, -plinthDrop * 0.5 + 0.1, 0);
    stand.add(plinth);
  }
  const base = new THREE.Mesh(unitBox, mats.concrete);
  base.scale.set(width, height * 0.34, depth);
  base.position.set(0, height * 0.17, 0);
  stand.add(base);

  const fascia = new THREE.Mesh(unitBox, mats.accentPrimary);
  fascia.scale.set(width + 0.4, 1.3, 0.7);
  fascia.position.set(0, height * 0.34, depth * 0.5);
  stand.add(fascia);

  const tierGeo = new THREE.PlaneGeometry(width - 1.5, depth * 0.92);
  const tier = new THREE.Mesh(tierGeo, crowdMat);
  tier.rotation.x = -Math.PI * 0.36;
  tier.position.set(0, height * 0.54, 0.4);
  stand.add(tier);

  const backWall = new THREE.Mesh(unitBox, mats.concrete);
  backWall.scale.set(width, height * 0.84, 1.2);
  backWall.position.set(0, height * 0.42, -depth * 0.48);
  stand.add(backWall);

  const roof = new THREE.Mesh(unitBox, mats.roof);
  roof.scale.set(width + 2.5, 0.9, depth * 1.18);
  roof.position.set(0, height * 0.94, depth * 0.08);
  roof.rotation.x = 0.06;
  stand.add(roof);

  const roofLip = new THREE.Mesh(unitBox, mats.accentSecondary);
  roofLip.scale.set(width + 2.6, 0.8, 0.8);
  roofLip.position.set(0, height * 0.90, depth * 0.67);
  stand.add(roofLip);

  const pillarCount = Math.max(2, Math.floor(width / 28) + 1);
  for (let i = 0; i < pillarCount; i++) {
    const px = -width * 0.48 + (width * 0.96 * i) / (pillarCount - 1);
    const p = new THREE.Mesh(unitBox, mats.steel);
    p.scale.set(0.9, height * 0.94, 0.9);
    p.position.set(px, height * 0.47, -depth * 0.4);
    stand.add(p);
  }
  return stand;
}
