/** Podium versi 2D: parc fermé dari atas, lalu podium. Dipakai saat model 3D tidak dimuat. */
const TAU = Math.PI * 2;
const FONT = 'system-ui, "Segoe UI", Roboto, sans-serif';
export const PODIUM_2D_PARC_SEC = 5;
export const PODIUM_2D_TOTAL_SEC = 14;

export interface Podium2dEntry {
  code: string;
  teamColor: string;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeOut = (v: number) => 1 - (1 - clamp01(v)) ** 3;
/** Angka acak tetap 0..1 untuk tiap potong konfeti. */
const scatter = (i: number) => {
  const v = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const METAL = ['#facc15', '#cbd5e1', '#d08a4e'];

/** Mobil F1 dari atas; hidung menghadap (dx, dy), `len` = panjang dalam piksel. */
export function drawCarTop(
  c: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number, len: number, color: string,
) {
  const u = len / 5.6;
  c.save();
  c.translate(x, y);
  c.transform(dx, dy, -dy, dx, 0, 0);
  c.scale(u, u);
  c.fillStyle = '#0b0f17';
  c.fillRect(1.25, -1, 0.75, 0.42);
  c.fillRect(1.25, 0.58, 0.75, 0.42);
  c.fillRect(-2.2, -1, 0.85, 0.5);
  c.fillRect(-2.2, 0.5, 0.85, 0.5);
  c.fillStyle = color;
  c.fillRect(2.35, -0.95, 0.45, 1.9);
  c.fillRect(-2.8, -0.72, 0.5, 1.44);
  c.beginPath();
  c.moveTo(2.6, -0.14);
  c.lineTo(0.7, -0.34);
  c.lineTo(0.3, -0.78);
  c.lineTo(-1.3, -0.62);
  c.lineTo(-2.4, -0.2);
  c.lineTo(-2.4, 0.2);
  c.lineTo(-1.3, 0.62);
  c.lineTo(0.3, 0.78);
  c.lineTo(0.7, 0.34);
  c.lineTo(2.6, 0.14);
  c.closePath();
  c.fill();
  c.fillStyle = '#0b0f17';
  c.beginPath();
  c.ellipse(0.05, 0, 0.52, 0.27, 0, 0, TAU);
  c.fill();
  c.fillStyle = '#f8fafc';
  c.beginPath();
  c.arc(-0.05, 0, 0.19, 0, TAU);
  c.fill();
  c.restore();
}

function drawTrophy(c: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(x - 0.3 * s, y - 0.75 * s);
  c.lineTo(x + 0.3 * s, y - 0.75 * s);
  c.quadraticCurveTo(x + 0.26 * s, y - 0.28 * s, x + 0.06 * s, y - 0.22 * s);
  c.lineTo(x + 0.06 * s, y - 0.08 * s);
  c.lineTo(x + 0.2 * s, y);
  c.lineTo(x - 0.2 * s, y);
  c.lineTo(x - 0.06 * s, y - 0.08 * s);
  c.lineTo(x - 0.06 * s, y - 0.22 * s);
  c.quadraticCurveTo(x - 0.26 * s, y - 0.28 * s, x - 0.3 * s, y - 0.75 * s);
  c.fill();
  c.strokeStyle = color;
  c.lineWidth = 0.07 * s;
  c.beginPath();
  c.arc(x - 0.3 * s, y - 0.55 * s, 0.13 * s, 0, TAU);
  c.moveTo(x + 0.43 * s, y - 0.55 * s);
  c.arc(x + 0.3 * s, y - 0.55 * s, 0.13 * s, 0, TAU);
  c.stroke();
}

/** Pembalap berdiri dengan kaki di `y`; `lift` 0..1 mengangkat trofi. */
function drawDriver(
  c: CanvasRenderingContext2D, x: number, y: number, s: number, color: string, metal: string, lift: number,
) {
  c.lineCap = 'round';
  c.strokeStyle = '#475569';
  c.lineWidth = 0.2 * s;
  c.beginPath();
  c.moveTo(x - 0.13 * s, y - 0.5 * s);
  c.lineTo(x - 0.15 * s, y - 0.1 * s);
  c.moveTo(x + 0.13 * s, y - 0.5 * s);
  c.lineTo(x + 0.15 * s, y - 0.1 * s);
  c.stroke();
  const handY = y - (0.75 + 1.02 * lift) * s;
  c.strokeStyle = color;
  c.lineWidth = 0.15 * s;
  c.beginPath();
  c.moveTo(x - 0.26 * s, y - 1.04 * s);
  c.lineTo(x - (0.44 - 0.06 * lift) * s, y - (0.82 + 0.5 * lift) * s);
  c.lineTo(x - 0.17 * s, handY);
  c.moveTo(x + 0.26 * s, y - 1.04 * s);
  c.lineTo(x + (0.44 - 0.06 * lift) * s, y - (0.82 + 0.5 * lift) * s);
  c.lineTo(x + 0.17 * s, handY);
  c.stroke();
  c.fillStyle = color;
  c.beginPath();
  c.roundRect(x - 0.28 * s, y - 1.14 * s, 0.56 * s, 0.7 * s, 0.13 * s);
  c.fill();
  c.fillStyle = 'rgba(255, 255, 255, 0.85)';
  c.fillRect(x - 0.28 * s, y - 0.82 * s, 0.56 * s, 0.07 * s);
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y - 1.36 * s, 0.25 * s, 0, TAU);
  c.fill();
  c.strokeStyle = '#f8fafc';
  c.lineWidth = 0.04 * s;
  c.stroke();
  c.fillStyle = '#0b0f17';
  c.beginPath();
  c.roundRect(x - 0.2 * s, y - 1.43 * s, 0.4 * s, 0.15 * s, 0.06 * s);
  c.fill();
  drawTrophy(c, x, handY + 0.06 * s, 0.62 * s, metal);
}

/** Gambar ke kanvas peta. `left`/`top` = batas panel HUD; `bottom` = batas atas papan nama pemenang. */
export function drawPodium2d(
  c: CanvasRenderingContext2D, w: number, h: number,
  left: number, top: number, bottom: number,
  entries: readonly Podium2dEntry[], elapsed: number, still: boolean,
) {
  const cx = (left + w) / 2;
  const areaW = w - left;
  const areaH = bottom - top;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  if (elapsed < PODIUM_2D_PARC_SEC) {
    c.fillStyle = '#1b2230';
    c.fillRect(0, 0, w, h);
    const bay = Math.min(areaW / 3.4, 150);
    const len = Math.min(areaH * 0.52, bay * 1.25);
    const stopY = top + areaH * 0.56;
    for (let i = 0; i < 3 && i < entries.length; i++) {
      const x = cx + (i === 0 ? 0 : i === 1 ? -bay : bay);
      const y = stopY + (i === 0 ? -areaH * 0.03 : areaH * 0.05);
      c.strokeStyle = 'rgba(255, 255, 255, 0.75)';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(x - bay * 0.38, y + len * 0.6);
      c.lineTo(x - bay * 0.38, y - len * 0.58);
      c.lineTo(x + bay * 0.38, y - len * 0.58);
      c.lineTo(x + bay * 0.38, y + len * 0.6);
      c.stroke();
      c.fillStyle = METAL[i];
      c.beginPath();
      c.roundRect(x - 13, y - len * 0.58 - 24, 26, 20, 4);
      c.fill();
      c.fillStyle = '#0b0f17';
      c.font = `900 14px ${FONT}`;
      c.fillText(String(i + 1), x, y - len * 0.58 - 13.5);
      const go = still ? 1 : easeOut((elapsed - i * 0.55) / 2.6);
      drawCarTop(c, x, y + (1 - go) * (h - y + len), 0, -1, len, entries[i].teamColor);
    }
    return;
  }

  const t = elapsed - PODIUM_2D_PARC_SEC;
  const bg = c.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#101a33');
  bg.addColorStop(1, '#070b14');
  c.fillStyle = bg;
  c.fillRect(0, 0, w, h);
  for (let i = -1; i <= 1; i++) {
    const sway = still ? 0 : Math.sin(t * 0.7 + i) * 24;
    c.beginPath();
    c.moveTo(cx + i * areaW * 0.36, -10);
    c.lineTo(cx + i * 40 - 70 + sway, bottom);
    c.lineTo(cx + i * 40 + 70 + sway, bottom);
    c.closePath();
    c.fillStyle = 'rgba(190, 215, 255, 0.07)';
    c.fill();
  }
  const stepW = Math.min(areaW / 3.5, 128);
  const s = areaH / 3.7;
  const lift = still ? 1 : easeOut((t - 0.9) / 0.8);
  for (let n = 0; n < 3; n++) {
    const i = n === 0 ? 1 : n === 1 ? 2 : 0;
    if (!entries[i]) continue;
    const x = cx + (i === 0 ? 0 : i === 1 ? -stepW : stepW);
    const sh = areaH * (i === 0 ? 0.36 : i === 1 ? 0.27 : 0.21) * (still ? 1 : easeOut(t / 0.7));
    const y = bottom - sh;
    c.fillStyle = i === 0 ? '#27344c' : '#1d2739';
    c.fillRect(x - stepW / 2 + 1, y, stepW - 2, sh);
    c.fillStyle = METAL[i];
    c.fillRect(x - stepW / 2 + 1, y, stepW - 2, 3);
    if (sh > 26) {
      c.font = `900 ${Math.round(Math.min(26, sh * 0.5))}px ${FONT}`;
      c.fillText(String(i + 1), x, y + sh * 0.38);
      c.font = `800 11px ${FONT}`;
      c.fillStyle = '#eef4fc';
      c.fillText(entries[i].code, x, y + sh * 0.78);
    }
    const hop = still ? 0 : Math.abs(Math.sin(t * 3.1 + i * 1.3)) * lift * s * 0.05;
    const wave = still ? 1 : 0.94 + 0.06 * Math.sin(t * 4 + i);
    drawDriver(c, x, y - hop, s, entries[i].teamColor, METAL[i], lift * wave);
  }
  if (still || t < 0.9) return;
  for (let i = 0; i < 70; i++) {
    const speed = 0.16 + ((i * 0.618034) % 1) * 0.14;
    // Mulai dari atas layar pada waktu berbeda, lalu berulang.
    const fall = (t - 0.9) * speed * 2 - scatter(i);
    if (fall < 0) continue;
    const x = left + scatter(i + 200) * areaW + Math.sin(t * 2 + i) * 9;
    const team = i % 2 === 0 ? 0 : Math.min(entries.length - 1, 1 + ((i >> 2) % 2));
    c.fillStyle = i % 4 === 3 ? '#f8fafc' : i % 4 === 2 ? '#facc15' : entries[team].teamColor;
    c.fillRect(x, (fall % 1.1) * h - 10, 5, 1 + 5 * Math.abs(Math.cos(t * 5 + i)));
  }
}
