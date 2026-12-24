import * as THREE from 'three';

/**
 * Closed-loop centerline smoothing: zero-phase Gaussian filter in the heading domain along arc
 * length (closed loop, length-preserving), then re-integrate the positions with the smoothed
 * headings. Removes the sharp digitisation kinks of the raw SVG control points (old 360-point
 * layout had Rmin 3.9 m Bahrain / 4.8 m Austria -> `1 - kappa*lane` reversed sign at the hairpins
 * and stalled the visual arc-following), producing Rmin ~28 m at the hairpins.
 *
 * - The XZ arc length of the returned polyline is exactly `targetLengthM`; y is read from the
 *   source curve at the same lap fraction and multiplied by `yScale` (keeps the existing elevation
 *   compression: Bahrain 0.30x, Austria 1.0x).
 * - `sigmaM` is the Gaussian sigma in metres of the SOURCE centerline. Both circuits digitise
 *   rawPoints at real-world metre scale (Bahrain raw length 5409.4 m, Austria 4324.6 m), so
 *   `sigmaM = 24` rounds the digitised kinks to R ~28 m (real hairpins are 31-33 m).
 * - `outCount` defaults to 720 (7.5 m spacing): with 360 points the vertex deflection at R ~28 m
 *   is ~30 deg and the rebuilt spline overshoots.
 * - The returned control points must be rebuilt with a `'centripetal'` CatmullRomCurve3. A
 *   tensioned `'catmullrom'` (t = 0.35) overshoots between the resampled points and drops Rmin
 *   back to ~13 m (kappa 0.078 /m).
 */
export function smoothClosedCenterline(
  source: THREE.CatmullRomCurve3,
  targetLengthM: number,
  sigmaM = 24,
  outCount = 720,
  yScale = 1,
): THREE.Vector3[] {
  const M = 4320;
  const srcLen = source.getLength();
  const ds = srcLen / M;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < M; i++) pts.push(source.getPointAt(i / M));

  // Chord heading of every 1.25 m step (atan2(x, z): heading measured from +Z towards +X).
  const step: number[] = [];
  for (let i = 0; i < M; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % M];
    step.push(Math.atan2(b.x - a.x, b.z - a.z));
  }
  // Unwrapped heading profile: th[0] = 0, th[i] = continuous accumulated turning.
  const th: number[] = [0];
  for (let i = 1; i < M; i++) {
    let d = step[i] - step[i - 1];
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    th.push(th[i - 1] + d);
  }
  let lastD = step[0] - step[M - 1];
  while (lastD > Math.PI) lastD -= 2 * Math.PI;
  while (lastD < -Math.PI) lastD += 2 * Math.PI;
  // Total turning of the closed loop (clockwise = -2*PI); periodic extension uses it so the
  // Gaussian filter wraps seamlessly across the t = 0 seam.
  const winding = th[M - 1] + lastD - th[0];
  const extTheta = (i: number) => {
    const q = Math.floor(i / M);
    return th[i - q * M] + q * winding;
  };

  const sigma = sigmaM / ds;
  const R = Math.ceil(sigma * 3);
  const w: number[] = [];
  let sw = 0;
  for (let k = -R; k <= R; k++) {
    const g = Math.exp(-0.5 * (k / sigma) ** 2);
    w.push(g);
    sw += g;
  }
  const smoothTheta = new Float64Array(M);
  for (let i = 0; i < M; i++) {
    let s = 0;
    for (let k = -R; k <= R; k++) s += extTheta(i + k) * w[k + R];
    smoothTheta[i] = s / sw;
  }

  // Re-integrate positions with the smoothed headings, anchored on source point 0 (t = 0).
  const headingBase = step[0] - th[0];
  const path: THREE.Vector3[] = [new THREE.Vector3(pts[0].x, pts[0].y, pts[0].z)];
  for (let i = 0; i < M; i++) {
    const a = smoothTheta[i] + headingBase;
    const p = path[i];
    path.push(new THREE.Vector3(p.x + Math.sin(a) * ds, p.y, p.z + Math.cos(a) * ds));
  }
  // Smoothing rounds the corners, so the loop no longer closes (21.3 m Bahrain / 7.2 m Austria);
  // spread the gap linearly along the lap (max ~10.6 m mid-lap, shear < 0.3%).
  const ex = path[M].x - path[0].x;
  const ez = path[M].z - path[0].z;
  for (let i = 0; i <= M; i++) {
    const f = i / M;
    path[i].x -= ex * f;
    path[i].z -= ez * f;
  }
  let len = 0;
  for (let i = 0; i < M; i++) len += Math.hypot(path[i + 1].x - path[i].x, path[i + 1].z - path[i].z);
  const sf = targetLengthM / len;

  // Arc-length re-sample to `outCount` control points. The walk runs in the pre-scale path space
  // (`len`), then the XZ result is scaled to exactly `targetLengthM`.
  const out: THREE.Vector3[] = [];
  let seg = 0;
  let walk = 0;
  for (let k = 0; k < outCount; k++) {
    const targetArc = (k / outCount) * len;
    while (
      seg < M - 1 &&
      walk + Math.hypot(path[seg + 1].x - path[seg].x, path[seg + 1].z - path[seg].z) < targetArc
    ) {
      walk += Math.hypot(path[seg + 1].x - path[seg].x, path[seg + 1].z - path[seg].z);
      seg++;
    }
    const segLen = Math.hypot(path[seg + 1].x - path[seg].x, path[seg + 1].z - path[seg].z) || 1;
    const fr = Math.min(1, Math.max(0, (targetArc - walk) / segLen));
    const x = (path[seg].x + (path[seg + 1].x - path[seg].x) * fr) * sf;
    const z = (path[seg].z + (path[seg + 1].z - path[seg].z) * fr) * sf;
    out.push(new THREE.Vector3(x, source.getPointAt(k / outCount).y * yScale, z));
  }
  return out;
}
