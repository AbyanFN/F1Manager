/**
 * Tampilan balapan 2D: peta trek satu layar penuh sebagai pengganti kamera 3D.
 * raceScene mengisi `MapFrame` tiap frame; modul ini hanya menggambar (0 alokasi per frame).
 */
import type { RaceFlag } from '../types';
import { drawCarTop, drawPodium2d, type Podium2dEntry } from './podium2d';

export const MAP_CAR = { RUN: 0, PIT: 1, GARAGE: 2, CRASHED: 3, HIDDEN: 4 } as const;

export interface MapTrack {
  halfWidth: number;
  /** Garis tengah trek (dunia x/z), jarak antar titik seragam, mulai dari t = 0. */
  x: Float32Array;
  z: Float32Array;
  pitX: Float32Array;
  pitZ: Float32Array;
  pitEntryT: number;
  pitExitT: number;
  /** +1 jika pit lane di kanan arah laju, -1 jika di kiri. */
  pitSide: number;
}

export interface MapFrame {
  x: Float32Array;
  z: Float32Array;
  t: Float32Array;
  speedKmh: Float32Array;
  state: Uint8Array;
  focus: number;
  flag: RaceFlag;
  wet: boolean;
  speedMultiplier: number;
  scOnTrack: boolean;
  scGreen: boolean;
  scX: number;
  scZ: number;
  dt: number;
}

/** Satu gambar replay kecelakaan: posisi dan arah mobil, serta kotak tujuannya di kanvas. */
export interface MapReplay {
  x: Float32Array;
  z: Float32Array;
  dirX: Float32Array;
  dirZ: Float32Array;
  visible: Uint8Array;
  focus: number;
  sinceImpactSec: number;
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface MapDriver {
  code: string;
  teamColor: string;
  isPlayer: boolean;
  position: number;
}

export interface RaceMap2d {
  setTrack: (track: MapTrack) => void;
  /** Bagian layar yang tidak tertutup HUD (piksel CSS di dalam canvas). */
  setSafeArea: (left: number, top: number, right: number, bottom: number) => void;
  setAllNames: (all: boolean) => void;
  /** Perkiraan posisi kembali setelah pit: selisih `lapFrac` di belakang mobil; car = -1 menyembunyikan. */
  setRejoin: (car: number, lapFrac: number, position: number) => void;
  /** true = ikuti mobil pilihan dari dekat, false = seluruh trek. */
  setFollow: (follow: boolean) => void;
  isZoomed: () => boolean;
  isFollowing: () => boolean;
  draw: (frame: MapFrame) => void;
  /** Lubang transparan agar replay 3D di canvas belakang tetap terlihat. */
  cutHole: (x: number, y: number, w: number, h: number) => void;
  /** Replay kecelakaan dari atas, digambar di dalam kotak replay. */
  drawReplay: (replay: MapReplay) => void;
  drawPodium: (entries: readonly Podium2dEntry[], elapsed: number) => void;
}

const SF_T = 0.06;
const PIT_GAP_PX = 13;
const MAX_ZOOM = 7;
const FONT = 'system-ui, "Segoe UI", Roboto, sans-serif';
const TAU = Math.PI * 2;

const wrap01 = (t: number) => t - Math.floor(t);
const smooth = (v: number) => {
  const c = Math.max(0, Math.min(1, v));
  return c * c * (3 - 2 * c);
};

function flagColor(flag: RaceFlag): string {
  if (flag === 'RED' || flag === 'RED_RETURN') return '#ff4d57';
  if (flag === 'YELLOW' || flag === 'VSC' || flag === 'SC' || flag === 'SC_IN') return '#ffc53d';
  return '#dbe5f3';
}

export function createRaceMap2d(
  canvas: HTMLCanvasElement,
  drivers: readonly MapDriver[],
  hooks: { onPick: (car: number) => void; onViewChange: () => void },
): RaceMap2d {
  const ctx = canvas.getContext('2d')!;
  const still = document.createElement('canvas');
  const stillCtx = still.getContext('2d')!;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const count = drivers.length;

  let track: MapTrack | null = null;
  let last: MapFrame | null = null;
  let w = 1;
  let h = 1;
  let dpr = 1;
  let safeL = 0;
  let safeT = 0;
  let safeR = 0;
  let safeB = 0;
  let hasSafe = false;
  let fitDirty = true;
  let stillDirty = true;

  // Ruang peta: dunia yang sudah diputar dan diskalakan supaya seluruh trek pas, berpusat di 0,0.
  let cos = 1;
  let sin = 0;
  let scale = 1;
  let midX = 0;
  let midY = 0;
  let cx = 0;
  let cy = 0;
  let mx = new Float32Array(0);
  let my = new Float32Array(0);
  let roadPath = new Path2D();
  let pitPath = new Path2D();
  let pitLabelX = 0;
  let pitLabelY = 0;

  let zoom = 1;
  let panX = 0;
  let panY = 0;
  let goalZoom = 1;
  let goalX = 0;
  let goalY = 0;
  let follow = false;
  let allNames = true;
  let shownFlag: RaceFlag = 'GREEN';
  let shownWet = false;
  let pulse = 0;

  let rejoinCar = -1;
  let rejoinFrac = 0;
  let rejoinPos = 0;
  let rejoinText = '';

  const sx = new Float32Array(count);
  const sy = new Float32Array(count);
  const text: string[] = drivers.map(() => '');
  const textPos = new Int16Array(count).fill(-1);
  const textCode: string[] = drivers.map(() => '');
  const textW = new Float32Array(count);
  const slot = new Int8Array(count).fill(-1);
  const boxX = new Float32Array(count);
  const boxY = new Float32Array(count);
  const boxOn = new Uint8Array(count);
  const order = new Int16Array(count);

  // Hasil fungsi bantu di bawah, disimpan di sini agar tidak membuat objek per frame.
  let outX = 0;
  let outY = 0;
  let nrmX = 0;
  let nrmY = 0;

  const project = (x: number, z: number) => {
    outX = (x * cos - z * sin - midX) * scale;
    outY = (x * sin + z * cos - midY) * scale;
  };
  const centreAt = (t: number) => {
    const n = mx.length;
    const f = wrap01(t) * n;
    const i = Math.floor(f) % n;
    const j = (i + 1) % n;
    const a = f - Math.floor(f);
    outX = mx[i] + (mx[j] - mx[i]) * a;
    outY = my[i] + (my[j] - my[i]) * a;
    const p = (i - 1 + n) % n;
    const q = (i + 2) % n;
    const dx = mx[q] - mx[p];
    const dy = my[q] - my[p];
    const len = Math.hypot(dx, dy) || 1;
    nrmX = -dy / len;
    nrmY = dx / len;
  };
  /** Pit lane asli hanya berjarak 2-3 piksel dari trek, jadi digeser keluar agar mudah dibaca. */
  const pushPit = (x: number, y: number, t: number) => {
    if (!track) return;
    const arc = wrap01(track.pitExitT - track.pitEntryT);
    const u = wrap01(t - track.pitEntryT) / Math.max(1e-4, arc);
    if (u > 1) {
      outX = x;
      outY = y;
      return;
    }
    centreAt(t);
    const nx = nrmX * track.pitSide;
    const ny = nrmY * track.pitSide;
    // Kedua ujungnya ditarik ke garis tengah agar pit lane menyambung ke trek.
    const end = Math.min(u, 1 - u);
    const join = smooth(end / 0.05);
    const px = outX + (x - outX) * join;
    const py = outY + (y - outY) * join;
    const gap = (px - outX) * nx + (py - outY) * ny;
    const add = Math.max(0, PIT_GAP_PX * smooth(end / 0.14) - gap);
    outX = px + nx * add;
    outY = py + ny * add;
  };
  const toScreenX = (x: number) => cx + (x - panX) * zoom;
  const toScreenY = (y: number) => cy + (y - panY) * zoom;

  const fit = () => {
    fitDirty = false;
    stillDirty = true;
    if (!track) return;
    let l = hasSafe ? safeL : 0;
    let t = hasSafe ? safeT : 0;
    let r = hasSafe ? safeR : w;
    let b = hasSafe ? safeB : h;
    if (r - l < 140 || b - t < 80) {
      l = 0;
      t = 0;
      r = w;
      b = h;
    }
    const pad = Math.min(24, (b - t) * 0.12);
    const uw = r - l - pad * 2;
    const uh = b - t - pad * 2;
    cx = (l + r) / 2;
    cy = (t + b) / 2;

    // Putar trek ke sudut yang paling memenuhi layar; arah asli dipakai kalau untungnya kecil.
    const { x, z } = track;
    const n = x.length;
    let best = 0;
    for (let deg = 0; deg < 180; deg += 5) {
      const c = Math.cos((deg * Math.PI) / 180);
      const s = Math.sin((deg * Math.PI) / 180);
      let x0 = Infinity;
      let x1 = -Infinity;
      let y0 = Infinity;
      let y1 = -Infinity;
      for (let i = 0; i < n; i++) {
        const px = x[i] * c - z[i] * s;
        const py = x[i] * s + z[i] * c;
        if (px < x0) x0 = px;
        if (px > x1) x1 = px;
        if (py < y0) y0 = py;
        if (py > y1) y1 = py;
      }
      const sc = Math.min(uw / Math.max(1, x1 - x0), uh / Math.max(1, y1 - y0));
      if (deg === 0 || sc > best * (cos === 1 && sin === 0 ? 1.08 : 1.001)) {
        best = sc;
        cos = c;
        sin = s;
        scale = sc;
        midX = (x0 + x1) / 2;
        midY = (y0 + y1) / 2;
      }
    }

    if (mx.length !== n) {
      mx = new Float32Array(n);
      my = new Float32Array(n);
    }
    roadPath = new Path2D();
    for (let i = 0; i < n; i++) {
      project(x[i], z[i]);
      mx[i] = outX;
      my[i] = outY;
      if (i === 0) roadPath.moveTo(outX, outY);
      else roadPath.lineTo(outX, outY);
    }
    roadPath.closePath();

    pitPath = new Path2D();
    const arc = wrap01(track.pitExitT - track.pitEntryT);
    const m = track.pitX.length;
    const pitLineX = new Float32Array(m);
    const pitLineY = new Float32Array(m);
    for (let i = 0; i < m; i++) {
      project(track.pitX[i], track.pitZ[i]);
      pushPit(outX, outY, track.pitEntryT + (arc * i) / (m - 1));
      pitLineX[i] = outX;
      pitLineY[i] = outY;
    }
    // Rute yang memotong tikungan membuat garisnya patah di ujung, jadi haluskan (hanya gambar).
    for (let pass = 0; pass < 24; pass++) {
      let px = pitLineX[0];
      let py = pitLineY[0];
      for (let i = 1; i < m - 1; i++) {
        const x0 = pitLineX[i];
        const y0 = pitLineY[i];
        pitLineX[i] = (px + x0 * 2 + pitLineX[i + 1]) / 4;
        pitLineY[i] = (py + y0 * 2 + pitLineY[i + 1]) / 4;
        px = x0;
        py = y0;
      }
    }
    pitPath.moveTo(pitLineX[0], pitLineY[0]);
    for (let i = 1; i < m; i++) pitPath.lineTo(pitLineX[i], pitLineY[i]);
    centreAt(track.pitEntryT + arc / 2);
    pitLabelX = pitLineX[m >> 1] + nrmX * track.pitSide * 11;
    pitLabelY = pitLineY[m >> 1] + nrmY * track.pitSide * 11;
  };

  const paintTrack = (c: CanvasRenderingContext2D) => {
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = '#0a101b';
    c.fillRect(0, 0, w, h);
    const step = 46 * zoom;
    c.beginPath();
    for (let x = (((cx - panX * zoom) % step) + step) % step; x < w; x += step) {
      c.moveTo(x, 0);
      c.lineTo(x, h);
    }
    for (let y = (((cy - panY * zoom) % step) + step) % step; y < h; y += step) {
      c.moveTo(0, y);
      c.lineTo(w, y);
    }
    c.strokeStyle = 'rgba(148, 178, 214, 0.055)';
    c.lineWidth = 1;
    c.stroke();

    const edge = flagColor(shownFlag);
    const alert = edge !== '#dbe5f3';
    const k = Math.sqrt(zoom) / zoom;
    c.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * toScreenX(0), dpr * toScreenY(0));
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.strokeStyle = '#05080f';
    c.lineWidth = 6.5 * k;
    c.stroke(pitPath);
    c.strokeStyle = '#64748b';
    c.lineWidth = 3 * k;
    c.stroke(pitPath);

    c.globalAlpha = alert ? 0.24 : 0.09;
    c.strokeStyle = edge;
    c.lineWidth = 19 * k;
    c.stroke(roadPath);
    c.globalAlpha = 1;
    c.strokeStyle = edge;
    c.lineWidth = 9.5 * k;
    c.stroke(roadPath);
    c.strokeStyle = shownWet ? '#1c4a70' : '#2a3548';
    c.lineWidth = 7 * k;
    c.stroke(roadPath);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Panah arah laju di tengah tiap sektor
    const rk = Math.sqrt(zoom);
    c.strokeStyle = 'rgba(226, 236, 250, 0.75)';
    c.lineWidth = 1.5 * rk;
    for (let i = 0; i < 3; i++) {
      centreAt(SF_T + (i + 0.5) / 3);
      const px = toScreenX(outX);
      const py = toScreenY(outY);
      const fx = nrmY * 2.6 * rk;
      const fy = -nrmX * 2.6 * rk;
      c.beginPath();
      c.moveTo(px - fx + nrmX * 2.3 * rk, py - fy + nrmY * 2.3 * rk);
      c.lineTo(px + fx * 0.6, py + fy * 0.6);
      c.lineTo(px - fx - nrmX * 2.3 * rk, py - fy - nrmY * 2.3 * rk);
      c.stroke();
    }

    // Batas sektor; garis start/finish lebih tebal
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineCap = 'butt';
    for (let i = 0; i < 3; i++) {
      centreAt(SF_T + i / 3);
      const px = toScreenX(outX);
      const py = toScreenY(outY);
      const half = (i === 0 ? 8.5 : 6) * rk;
      c.beginPath();
      c.moveTo(px - nrmX * half, py - nrmY * half);
      c.lineTo(px + nrmX * half, py + nrmY * half);
      c.strokeStyle = i === 0 ? '#ffffff' : '#7dd3fc';
      c.lineWidth = (i === 0 ? 3.4 : 2) * rk;
      c.stroke();
      if (i === 0) {
        c.setLineDash([2.4 * rk, 2.4 * rk]);
        c.strokeStyle = '#0a101b';
        c.lineWidth = 1.7 * rk;
        c.stroke();
        c.setLineDash([]);
      }
    }
    c.font = `800 9px ${FONT}`;
    c.fillStyle = 'rgba(148, 163, 184, 0.9)';
    c.fillText('PIT', toScreenX(pitLabelX), toScreenY(pitLabelY));
    c.fillStyle = 'rgba(125, 211, 252, 0.8)';
    for (let i = 0; i < 3; i++) {
      // Tulis nama sektor di sisi dalam trek, menjauhi label mobil.
      centreAt(SF_T + (i + 0.5) / 3);
      const inward = outX * nrmX + outY * nrmY > 0 ? -1 : 1;
      c.fillText(
        i === 0 ? 'S1' : i === 1 ? 'S2' : 'S3',
        toScreenX(outX) + nrmX * inward * 16 * rk,
        toScreenY(outY) + nrmY * inward * 16 * rk,
      );
    }
  };

  const isKey = (i: number, focus: number) => i === focus || drivers[i].isPlayer;

  const placeLabels = (frame: MapFrame) => {
    const lh = 15;
    // Dalam tampilan seluruh trek, label tidak boleh masuk ke bawah panel HUD.
    const whole = hasSafe && zoom === 1;
    const minX = whole ? safeL + 2 : 2;
    const minY = whole ? safeT + 1 : 2;
    const maxX = whole ? safeR - 2 : w - 2;
    const maxY = whole ? safeB - 2 : h - 2;
    ctx.font = `800 10px ${FONT}`;
    for (let i = 0; i < count; i++) {
      const d = drivers[i];
      if (textPos[i] !== d.position || textCode[i] !== d.code) {
        textPos[i] = d.position;
        textCode[i] = d.code;
        text[i] = `${d.position} ${d.code}`;
        textW[i] = Math.ceil(ctx.measureText(text[i]).width) + 11;
      }
      order[i] = i;
      boxOn[i] = 0;
    }
    // Prioritas tempat: mobil pilihan, mobil tim sendiri, lalu urutan balapan.
    for (let a = 1; a < count; a++) {
      const v = order[a];
      const pv = v === frame.focus ? -2 : drivers[v].isPlayer ? -1 : drivers[v].position;
      let b = a - 1;
      while (b >= 0) {
        const o = order[b];
        const po = o === frame.focus ? -2 : drivers[o].isPlayer ? -1 : drivers[o].position;
        if (po <= pv) break;
        order[b + 1] = o;
        b--;
      }
      order[b + 1] = v;
    }
    for (let a = 0; a < count; a++) {
      const i = order[a];
      const st = frame.state[i];
      if (st === MAP_CAR.HIDDEN || st === MAP_CAR.GARAGE) continue;
      const key = isKey(i, frame.focus);
      if (!key && !allNames && drivers[i].position !== 1) continue;
      if (sx[i] < -20 || sx[i] > w + 20 || sy[i] < -20 || sy[i] > h + 20) continue;
      centreAt(frame.t[i]);
      const out = outX * nrmX + outY * nrmY >= 0 ? 1 : -1;
      const nx = nrmX * out;
      const ny = nrmY * out;
      const tw = textW[i];
      // Coba tempat terakhir dulu supaya label tidak berpindah-pindah.
      for (let tryNo = -1; tryNo < 4; tryNo++) {
        const s = tryNo < 0 ? slot[i] : tryNo;
        if (s < 0) continue;
        const dx = s === 0 ? nx : s === 1 ? -nx : 0;
        const dy = s === 0 ? ny : s === 1 ? -ny : s === 2 ? -1 : 1;
        const reach = 10 + Math.abs(dx) * tw * 0.5 + Math.abs(dy) * lh * 0.5;
        const bx = sx[i] + dx * reach - tw / 2;
        const by = sy[i] + dy * reach - lh / 2;
        let free = bx > minX && by > minY && bx + tw < maxX && by + lh < maxY;
        for (let q = 0; free && q < count; q++) {
          if (boxOn[q] && bx < boxX[q] + textW[q] + 1 && bx + tw + 1 > boxX[q] && by < boxY[q] + lh + 1 && by + lh + 1 > boxY[q]) {
            free = false;
          } else if (q !== i && isKey(q, frame.focus) && frame.state[q] < MAP_CAR.GARAGE &&
            sx[q] > bx - 6 && sx[q] < bx + tw + 6 && sy[q] > by - 6 && sy[q] < by + lh + 6) {
            free = false;
          }
        }
        if (free || (i === frame.focus && tryNo === 3)) {
          slot[i] = s;
          boxX[i] = bx;
          boxY[i] = by;
          boxOn[i] = 1;
          break;
        }
      }
    }
  };

  const pill = (x: number, y: number, bw: number, bg: string, line: string) => {
    ctx.beginPath();
    ctx.roundRect(x, y, bw, 15, 4);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = line;
    ctx.lineWidth = 1;
    ctx.stroke();
  };

  const draw = (frame: MapFrame) => {
    last = frame;
    if (!track || w < 8 || h < 8) return;
    if (fitDirty) fit();
    if (frame.flag !== shownFlag || frame.wet !== shownWet) {
      shownFlag = frame.flag;
      shownWet = frame.wet;
      stillDirty = true;
    }
    pulse = (pulse + frame.dt) % 1.2;

    // Posisi mobil dalam ruang peta (sementara di sx/sy), lalu kamera, lalu layar.
    for (let i = 0; i < count; i++) {
      project(frame.x[i], frame.z[i]);
      if (frame.state[i] === MAP_CAR.PIT || frame.state[i] === MAP_CAR.GARAGE) pushPit(outX, outY, frame.t[i]);
      sx[i] = outX;
      sy[i] = outY;
    }
    if (follow) {
      // Di 15x/30x mobil berkeliling dalam hitungan detik, jadi jaraknya lebih jauh agar tidak pusing.
      goalZoom = frame.speedMultiplier >= 15 ? 1.6 : 3;
      goalX = sx[frame.focus];
      goalY = sy[frame.focus];
    }
    const ease = reduced.matches ? 1 : 1 - Math.exp(-frame.dt * 7);
    zoom += (goalZoom - zoom) * ease;
    panX += (goalX - panX) * ease;
    panY += (goalY - panY) * ease;
    if (!follow && Math.abs(zoom - goalZoom) < 0.004 && Math.hypot(panX - goalX, panY - goalY) < 0.2) {
      zoom = goalZoom;
      panX = goalX;
      panY = goalY;
    }

    if (zoom === 1 && panX === 0 && panY === 0) {
      if (stillDirty) {
        if (still.width !== canvas.width) still.width = canvas.width;
        if (still.height !== canvas.height) still.height = canvas.height;
        paintTrack(stillCtx);
        stillDirty = false;
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(still, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    } else {
      paintTrack(ctx);
    }
    for (let i = 0; i < count; i++) {
      sx[i] = toScreenX(sx[i]);
      sy[i] = toScreenY(sy[i]);
    }

    const size = Math.min(1.35, Math.sqrt(zoom));
    // Ekor pendek menunjukkan arah dan laju mobil pilihan serta mobil tim sendiri.
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < count; i++) {
      if (frame.state[i] !== MAP_CAR.RUN || !isKey(i, frame.focus) || frame.speedKmh[i] < 40) continue;
      const lenM = (frame.speedKmh[i] / 3.6) * (frame.speedMultiplier >= 15 ? 3.2 : 1.6);
      const lenT = (lenM * scale) / roadLengthPx();
      ctx.beginPath();
      ctx.moveTo(sx[i], sy[i]);
      for (let s = 1; s <= 10; s++) {
        centreAt(frame.t[i] - (lenT * s) / 10);
        ctx.lineTo(toScreenX(outX), toScreenY(outY));
      }
      ctx.globalAlpha = 0.6;
      ctx.strokeStyle = i === frame.focus ? '#ffffff' : '#00d2ff';
      ctx.lineWidth = 3.2 * size;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    if (rejoinCar >= 0 && frame.state[rejoinCar] === MAP_CAR.RUN) {
      centreAt(frame.t[rejoinCar] - rejoinFrac);
      const gx = toScreenX(outX);
      const gy = toScreenY(outY);
      ctx.beginPath();
      ctx.arc(gx, gy, 8 * size, 0, TAU);
      ctx.setLineDash(DASH);
      ctx.strokeStyle = '#00d2ff';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.setLineDash(SOLID);
      const inward = outX * nrmX + outY * nrmY > 0 ? -1 : 1;
      ctx.font = `800 9px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#0a101b';
      const lx = gx + nrmX * inward * 32;
      const ly = gy + nrmY * inward * 17;
      ctx.strokeText(rejoinText, lx, ly);
      ctx.fillStyle = '#7dd3fc';
      ctx.fillText(rejoinText, lx, ly);
    }

    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < count; i++) {
        const st = frame.state[i];
        const focus = i === frame.focus;
        const mine = drivers[i].isPlayer;
        if (st === MAP_CAR.HIDDEN || (focus ? 2 : mine ? 1 : 0) !== pass) continue;
        const x = sx[i];
        const y = sy[i];
        const r = (focus ? 6.4 : mine ? 5.6 : 4.4) * size * (st === MAP_CAR.GARAGE ? 0.72 : 1);
        if (st === MAP_CAR.CRASHED) {
          ctx.beginPath();
          ctx.arc(x, y, r + 3 + pulse * 9, 0, TAU);
          ctx.globalAlpha = 1 - pulse / 1.2;
          ctx.strokeStyle = '#ff4d57';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        ctx.beginPath();
        ctx.arc(x, y, r + (focus || mine ? 2.3 : 1.2), 0, TAU);
        ctx.fillStyle = st === MAP_CAR.CRASHED ? '#ff4d57' : focus ? '#ffffff' : mine ? '#00d2ff' : '#05080f';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.fillStyle = drivers[i].teamColor;
        ctx.fill();
        if (focus || mine) {
          ctx.strokeStyle = '#05080f';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }
    }

    placeLabels(frame);
    ctx.font = `800 10px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < count; i++) {
      if (!boxOn[i]) continue;
      const focus = i === frame.focus;
      pill(boxX[i], boxY[i], textW[i], focus ? '#ffffff' : 'rgba(6, 11, 20, 0.9)',
        focus ? '#ffffff' : drivers[i].isPlayer ? '#00d2ff' : 'rgba(148, 163, 184, 0.28)');
      ctx.fillStyle = drivers[i].teamColor;
      ctx.fillRect(boxX[i] + 2.5, boxY[i] + 3, 2.5, 9);
      ctx.fillStyle = focus ? '#0a101b' : '#eef4fc';
      ctx.fillText(text[i], boxX[i] + 7.5, boxY[i] + 8);
    }

    if (frame.scOnTrack) {
      project(frame.scX, frame.scZ);
      const x = toScreenX(outX);
      const y = toScreenY(outY);
      pill(x - 11, y - 7.5, 22, frame.scGreen ? '#00e676' : '#ffb300', '#05080f');
      ctx.fillStyle = '#05080f';
      ctx.textAlign = 'center';
      ctx.fillText('SC', x, y + 0.5);
    }
  };

  const drawReplay = (r: MapReplay) => {
    if (!track) return;
    if (fitDirty) fit();
    // Tinggi kotak = 52 m, mendekat ke 34 m saat benturan.
    const near = smooth((r.sinceImpactSec + 1.1) / 0.9);
    const pxPerM = r.height / (52 - 18 * near);
    const z = pxPerM / scale;
    project(r.x[r.focus], r.z[r.focus]);
    const ox = r.left + r.width / 2 - outX * z;
    const oy = r.top + r.height / 2 - outY * z;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.beginPath();
    ctx.rect(r.left, r.top, r.width, r.height);
    ctx.clip();
    ctx.fillStyle = '#17271f';
    ctx.fillRect(r.left, r.top, r.width, r.height);
    ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * ox, dpr * oy);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const road = track.halfWidth * 2 * scale;
    ctx.strokeStyle = '#dbe5f3';
    ctx.lineWidth = road + 1.1 * scale;
    ctx.stroke(roadPath);
    ctx.strokeStyle = shownWet ? '#24405a' : '#333c4b';
    ctx.lineWidth = road;
    ctx.stroke(roadPath);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Mobil sedikit diperbesar supaya arah dan putarannya terbaca di kotak kecil.
    const len = 5.6 * 1.35 * pxPerM;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < count; i++) {
        if (!r.visible[i] || (i === r.focus ? 1 : 0) !== pass) continue;
        project(r.x[i], r.z[i]);
        const x = ox + outX * z;
        const y = oy + outY * z;
        if (x < r.left - len || x > r.left + r.width + len || y < r.top - len || y > r.top + r.height + len) continue;
        const dx = r.dirX[i] * cos - r.dirZ[i] * sin;
        const dy = r.dirX[i] * sin + r.dirZ[i] * cos;
        const n = Math.hypot(dx, dy) || 1;
        drawCarTop(ctx, x, y, dx / n, dy / n, len, drivers[i].teamColor);
        // Mobil yang bersentuhan: namanya ditaruh di bawah supaya tidak menimpa nama mobil utama.
        const close = !pass && Math.abs(x - r.left - r.width / 2) < 32 && Math.abs(y - r.top - r.height / 2) < 16;
        const labelY = y + (close ? 1 : -1) * (len * 0.5 + 6);
        ctx.font = `800 9px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#05080f';
        ctx.strokeText(drivers[i].code, x, labelY);
        ctx.fillStyle = pass ? '#ffffff' : '#b6c3d6';
        ctx.fillText(drivers[i].code, x, labelY);
      }
    }
    if (r.sinceImpactSec >= 0 && r.sinceImpactSec < 0.7) {
      const u = r.sinceImpactSec / 0.7;
      ctx.globalAlpha = 1 - u;
      ctx.strokeStyle = '#ffb300';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(r.left + r.width / 2, r.top + r.height / 2, len * (0.5 + u), 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  };
  const drawPodium = (entries: readonly Podium2dEntry[], elapsed: number) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Papan nama pemenang menutup bagian bawah layar.
    const bottom = h - Math.min(150, Math.max(106, h * 0.24));
    drawPodium2d(ctx, w, h, hasSafe && safeL < w * 0.5 ? safeL : 0, Math.min(hasSafe ? safeT : 0, h * 0.2), bottom,
      entries, elapsed, reduced.matches);
  };

  const DASH = [3, 3];
  const SOLID: number[] = [];
  let roadLen = 0;
  let roadLenFor: Path2D | null = null;
  const roadLengthPx = () => {
    if (roadLenFor !== roadPath) {
      roadLenFor = roadPath;
      roadLen = 0;
      for (let i = 0; i < mx.length; i++) {
        const j = (i + 1) % mx.length;
        roadLen += Math.hypot(mx[j] - mx[i], my[j] - my[i]);
      }
    }
    return Math.max(1, roadLen);
  };

  const redraw = () => {
    if (last && canvas.offsetWidth) draw(last);
  };
  new ResizeObserver(() => {
    const nw = canvas.clientWidth;
    const nh = canvas.clientHeight;
    if (!nw || !nh) return;
    w = nw;
    h = nh;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    fitDirty = true;
    redraw();
  }).observe(canvas);

  // ---- Sentuhan: ketuk mobil = pilih, geser = pindah, cubit/roda = zoom, ketuk dua kali = seluruh trek.
  const pointers = new Map<number, { x: number; y: number }>();
  let moved = 0;
  let pinch = 0;
  let lastTap = 0;
  const limitPan = () => {
    const mw = (w * 0.5 * (goalZoom - 0.6)) / goalZoom + 20;
    const mh = (h * 0.5 * (goalZoom - 0.6)) / goalZoom + 20;
    goalX = Math.max(-mw, Math.min(mw, goalX));
    goalY = Math.max(-mh, Math.min(mh, goalY));
    zoom = goalZoom;
    panX = goalX;
    panY = goalY;
  };
  const zoomAt = (factor: number, px: number, py: number) => {
    const from = follow ? zoom : goalZoom;
    const next = Math.max(1, Math.min(MAX_ZOOM, from * factor));
    const ax = panX + (px - cx) / zoom;
    const ay = panY + (py - cy) / zoom;
    follow = false;
    goalZoom = next;
    if (next === 1) {
      goalX = 0;
      goalY = 0;
      zoom = 1;
      panX = 0;
      panY = 0;
    } else {
      goalX = ax - (px - cx) / next;
      goalY = ay - (py - cy) / next;
      limitPan();
    }
    hooks.onViewChange();
  };
  const spread = () => {
    let ax = 0;
    let ay = 0;
    let n = 0;
    for (const p of pointers.values()) {
      if (n === 0) {
        ax = p.x;
        ay = p.y;
      } else if (n === 1) return Math.hypot(p.x - ax, p.y - ay);
      n++;
    }
    return 0;
  };
  canvas.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    canvas.setPointerCapture?.(e.pointerId);
    if (pointers.size === 1) moved = 0;
    else {
      moved = 99;
      pinch = spread();
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.offsetX - p.x;
    const dy = e.offsetY - p.y;
    p.x = e.offsetX;
    p.y = e.offsetY;
    if (pointers.size === 2) {
      const d = spread();
      let mxp = 0;
      let myp = 0;
      for (const q of pointers.values()) {
        mxp += q.x / 2;
        myp += q.y / 2;
      }
      if (pinch > 0 && d > 0) zoomAt(d / pinch, mxp, myp);
      pinch = d;
      return;
    }
    moved += Math.hypot(dx, dy);
    if (moved < 8 || (zoom <= 1 && !follow)) return;
    if (follow) {
      follow = false;
      goalZoom = zoom;
      goalX = panX;
      goalY = panY;
      hooks.onViewChange();
    }
    goalX -= dx / goalZoom;
    goalY -= dy / goalZoom;
    limitPan();
  });
  const release = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return;
    pinch = 0;
    if (e.type !== 'pointerup' || pointers.size || moved >= 8) return;
    let hit = -1;
    let best = 26;
    for (let i = 0; i < count; i++) {
      if (!last || last.state[i] === MAP_CAR.HIDDEN) continue;
      const onLabel = boxOn[i] && e.offsetX > boxX[i] - 3 && e.offsetX < boxX[i] + textW[i] + 3 &&
        e.offsetY > boxY[i] - 5 && e.offsetY < boxY[i] + 20;
      const d = onLabel ? 0 : Math.hypot(sx[i] - e.offsetX, sy[i] - e.offsetY);
      if (d < best) {
        best = d;
        hit = i;
      }
    }
    if (hit >= 0) {
      lastTap = 0;
      hooks.onPick(hit);
    } else if (e.timeStamp - lastTap < 320) {
      lastTap = 0;
      setFollow(false);
    } else {
      lastTap = e.timeStamp;
    }
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoomAt(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY);
  }, { passive: false });

  const setFollow = (on: boolean) => {
    follow = on;
    if (!on) {
      goalZoom = 1;
      goalX = 0;
      goalY = 0;
    }
    hooks.onViewChange();
  };

  return {
    setTrack(next) {
      track = next;
      fitDirty = true;
      zoom = 1;
      panX = 0;
      panY = 0;
      follow = false;
      goalZoom = 1;
      goalX = 0;
      goalY = 0;
      hooks.onViewChange();
    },
    setSafeArea(l, t, r, b) {
      if (hasSafe && l === safeL && t === safeT && r === safeR && b === safeB) return;
      hasSafe = true;
      safeL = l;
      safeT = t;
      safeR = r;
      safeB = b;
      fitDirty = true;
      redraw();
    },
    setAllNames(all) {
      allNames = all;
    },
    setRejoin(car, lapFrac, position) {
      rejoinCar = car;
      rejoinFrac = lapFrac;
      if (position !== rejoinPos) {
        rejoinPos = position;
        rejoinText = `PIT → P${position}`;
      }
    },
    setFollow,
    drawReplay,
    drawPodium,
    isZoomed: () => follow || goalZoom > 1,
    isFollowing: () => follow,
    draw,
    cutHole(x, y, hw, hh) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(x, y, hw, hh);
    },
  };
}
