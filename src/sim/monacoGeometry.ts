import * as THREE from 'three';

export const MONACO_HALF_WIDTH = 4.8;
export const MONACO_KERB_WIDTH = 0.65;
export const MONACO_SPEED_BINS = 480;
export const MONACO_TRACK_LENGTH_M = 3337; // FIA / F1 2026: 3.337 km, 78 laps
export const MONACO_REF_LAP_SEC = 77; // 2024–2026 Race FL: 73.221–74.165 s

export interface MonacoTrackProfile {
  curve: THREE.CatmullRomCurve3;
  length: number;
  halfWidth: number;
  kerbWidth: number;
  curvatureProfile: Float32Array;
  smoothedSpeed: Float32Array;
  racingLineProfile: Float32Array;
  halfWidthProfile: Float32Array;
  getTargetSpeedKmh: (t: number) => number;
  getCurvatureAt: (t: number) => number;
  getIdealLaneAt: (t: number) => number;
  getHalfWidthAt: (t: number) => number;
  isStraightAt: (t: number) => boolean;
}

/** Fast zero-allocation centripetal arc-length table matching THREE.CatmullRomCurve3.getLengths(divisions). */
function precomputeCentripetalArcLengths(curve: THREE.CatmullRomCurve3, divisions: number): number[] {
  const pts = curve.points;
  const n = pts.length;
  const poly = new Float64Array(n * 9);
  const ready = new Uint8Array(n);
  const build = (s: number) => {
    const p0 = pts[(s - 1 + n) % n];
    const p1 = pts[s];
    const p2 = pts[(s + 1) % n];
    const p3 = pts[(s + 2) % n];
    let dt0 = Math.pow(p0.distanceToSquared(p1), 0.25);
    let dt1 = Math.pow(p1.distanceToSquared(p2), 0.25);
    let dt2 = Math.pow(p2.distanceToSquared(p3), 0.25);
    if (dt1 < 1e-4) dt1 = 1;
    if (dt0 < 1e-4) dt0 = dt1;
    if (dt2 < 1e-4) dt2 = dt1;
    const o = s * 9;
    const t1x = ((p1.x - p0.x) / dt0 - (p2.x - p0.x) / (dt0 + dt1) + (p2.x - p1.x) / dt1) * dt1;
    const t2x = ((p2.x - p1.x) / dt1 - (p3.x - p1.x) / (dt1 + dt2) + (p3.x - p2.x) / dt2) * dt1;
    poly[o] = t1x;
    poly[o + 1] = -3 * p1.x + 3 * p2.x - 2 * t1x - t2x;
    poly[o + 2] = 2 * p1.x - 2 * p2.x + t1x + t2x;
    const t1y = ((p1.y - p0.y) / dt0 - (p2.y - p0.y) / (dt0 + dt1) + (p2.y - p1.y) / dt1) * dt1;
    const t2y = ((p2.y - p1.y) / dt1 - (p3.y - p1.y) / (dt1 + dt2) + (p3.y - p2.y) / dt2) * dt1;
    poly[o + 3] = t1y;
    poly[o + 4] = -3 * p1.y + 3 * p2.y - 2 * t1y - t2y;
    poly[o + 5] = 2 * p1.y - 2 * p2.y + t1y + t2y;
    const t1z = ((p1.z - p0.z) / dt0 - (p2.z - p0.z) / (dt0 + dt1) + (p2.z - p1.z) / dt1) * dt1;
    const t2z = ((p2.z - p1.z) / dt1 - (p3.z - p1.z) / (dt1 + dt2) + (p3.z - p2.z) / dt2) * dt1;
    poly[o + 6] = t1z;
    poly[o + 7] = -3 * p1.z + 3 * p2.z - 2 * t1z - t2z;
    poly[o + 8] = 2 * p1.z - 2 * p2.z + t1z + t2z;
    ready[s] = 1;
  };
  const lengths = new Array<number>(divisions + 1);
  lengths[0] = 0;
  let px = pts[0].x;
  let py = pts[0].y;
  let pz = pts[0].z;
  let sum = 0;
  for (let d = 1; d <= divisions; d++) {
    const p = (n * d) / divisions;
    const whole = Math.floor(p);
    const w = p - whole;
    const s = whole % n;
    if (ready[s] === 0) build(s);
    const w2 = w * w;
    const w3 = w2 * w;
    const c = pts[s];
    const o = s * 9;
    const x = c.x + poly[o] * w + poly[o + 1] * w2 + poly[o + 2] * w3;
    const y = c.y + poly[o + 3] * w + poly[o + 4] * w2 + poly[o + 5] * w3;
    const z = c.z + poly[o + 6] * w + poly[o + 7] * w2 + poly[o + 8] * w3;
    sum += Math.hypot(x - px, y - py, z - pz);
    lengths[d] = sum;
    px = x;
    py = y;
    pz = z;
  }
  return lengths;
}

let cachedMonacoProfile: MonacoTrackProfile | null = null;

/** Monaco GP route from OSM relation 148194, scaled to 3337 m. */
export function buildMonacoTrackProfile(): MonacoTrackProfile {
  if (cachedMonacoProfile) return cachedMonacoProfile;
  const controlPoints = [
    new THREE.Vector3(-255.97, 4.50, 302.44), new THREE.Vector3(-257.44, 4.50, 298.75), new THREE.Vector3(-258.65, 4.50, 294.97),
    new THREE.Vector3(-259.78, 4.50, 291.17), new THREE.Vector3(-260.92, 4.50, 287.37), new THREE.Vector3(-261.99, 4.50, 283.56),
    new THREE.Vector3(-263.00, 4.50, 279.72), new THREE.Vector3(-263.98, 4.50, 275.88), new THREE.Vector3(-265.03, 4.50, 272.05),
    new THREE.Vector3(-266.15, 4.50, 268.24), new THREE.Vector3(-267.30, 4.50, 264.45), new THREE.Vector3(-268.48, 4.50, 260.66),
    new THREE.Vector3(-269.67, 4.50, 256.88), new THREE.Vector3(-270.83, 4.50, 253.08), new THREE.Vector3(-271.96, 4.50, 249.28),
    new THREE.Vector3(-273.07, 4.50, 245.47), new THREE.Vector3(-274.17, 4.50, 241.66), new THREE.Vector3(-275.28, 4.50, 237.85),
    new THREE.Vector3(-276.40, 4.50, 234.05), new THREE.Vector3(-277.52, 4.50, 230.24), new THREE.Vector3(-278.60, 4.50, 226.43),
    new THREE.Vector3(-279.67, 4.50, 222.61), new THREE.Vector3(-280.75, 4.50, 218.79), new THREE.Vector3(-281.82, 4.50, 214.97),
    new THREE.Vector3(-282.89, 4.50, 211.15), new THREE.Vector3(-283.95, 4.50, 207.33), new THREE.Vector3(-284.99, 4.50, 203.50),
    new THREE.Vector3(-286.02, 4.50, 199.67), new THREE.Vector3(-287.02, 4.50, 195.83), new THREE.Vector3(-287.96, 4.50, 191.98),
    new THREE.Vector3(-288.82, 4.50, 188.10), new THREE.Vector3(-289.65, 4.50, 184.22), new THREE.Vector3(-290.46, 4.50, 180.34),
    new THREE.Vector3(-291.18, 4.50, 176.44), new THREE.Vector3(-291.86, 4.50, 172.53), new THREE.Vector3(-292.52, 4.50, 168.62),
    new THREE.Vector3(-293.16, 4.50, 164.71), new THREE.Vector3(-293.79, 4.50, 160.79), new THREE.Vector3(-294.42, 4.50, 156.87),
    new THREE.Vector3(-295.05, 4.50, 152.96), new THREE.Vector3(-295.68, 4.50, 149.04), new THREE.Vector3(-296.31, 4.50, 145.13),
    new THREE.Vector3(-296.94, 4.50, 141.21), new THREE.Vector3(-297.57, 4.50, 137.29), new THREE.Vector3(-298.11, 4.50, 133.36),
    new THREE.Vector3(-298.58, 4.50, 129.43), new THREE.Vector3(-299.06, 4.50, 125.49), new THREE.Vector3(-299.53, 4.50, 121.55),
    new THREE.Vector3(-300.01, 4.50, 117.61), new THREE.Vector3(-300.49, 4.50, 113.67), new THREE.Vector3(-300.96, 4.50, 109.73),
    new THREE.Vector3(-301.34, 4.50, 105.79), new THREE.Vector3(-301.66, 4.50, 101.83), new THREE.Vector3(-301.96, 4.50, 97.88),
    new THREE.Vector3(-302.25, 4.50, 93.92), new THREE.Vector3(-302.53, 4.50, 89.96), new THREE.Vector3(-302.84, 4.50, 86.01),
    new THREE.Vector3(-303.16, 4.50, 82.06), new THREE.Vector3(-303.48, 4.50, 78.10), new THREE.Vector3(-303.81, 4.50, 74.15),
    new THREE.Vector3(-304.20, 4.50, 70.20), new THREE.Vector3(-304.56, 4.50, 66.25), new THREE.Vector3(-304.80, 4.50, 62.29),
    new THREE.Vector3(-305.01, 4.50, 58.33), new THREE.Vector3(-305.21, 4.50, 54.37), new THREE.Vector3(-305.42, 4.50, 50.41),
    new THREE.Vector3(-305.64, 4.50, 46.45), new THREE.Vector3(-305.78, 4.50, 42.48), new THREE.Vector3(-305.77, 4.50, 38.52),
    new THREE.Vector3(-305.70, 4.50, 34.55), new THREE.Vector3(-305.66, 4.50, 30.58), new THREE.Vector3(-305.58, 4.50, 26.62),
    new THREE.Vector3(-305.39, 4.50, 22.66), new THREE.Vector3(-305.11, 4.50, 18.70), new THREE.Vector3(-304.84, 4.50, 14.74),
    new THREE.Vector3(-304.57, 4.50, 10.78), new THREE.Vector3(-304.31, 4.50, 6.83), new THREE.Vector3(-304.03, 4.50, 2.87),
    new THREE.Vector3(-303.64, 4.50, -1.08), new THREE.Vector3(-303.09, 4.50, -5.01), new THREE.Vector3(-302.56, 4.50, -8.94),
    new THREE.Vector3(-302.06, 4.50, -12.87), new THREE.Vector3(-301.47, 4.50, -16.79), new THREE.Vector3(-300.72, 4.50, -20.69),
    new THREE.Vector3(-299.87, 4.79, -24.57), new THREE.Vector3(-299.01, 5.11, -28.44), new THREE.Vector3(-298.09, 5.43, -32.30),
    new THREE.Vector3(-297.11, 5.74, -36.14), new THREE.Vector3(-296.05, 6.06, -39.96), new THREE.Vector3(-294.89, 6.38, -43.75),
    new THREE.Vector3(-293.68, 6.69, -47.53), new THREE.Vector3(-292.47, 7.00, -51.31), new THREE.Vector3(-291.26, 7.32, -55.09),
    new THREE.Vector3(-290.06, 7.64, -58.87), new THREE.Vector3(-288.93, 7.95, -62.67), new THREE.Vector3(-287.95, 8.27, -66.51),
    new THREE.Vector3(-287.22, 8.59, -70.41), new THREE.Vector3(-286.67, 8.90, -74.34), new THREE.Vector3(-286.16, 9.21, -78.27),
    new THREE.Vector3(-285.62, 9.53, -82.20), new THREE.Vector3(-285.04, 9.85, -86.13), new THREE.Vector3(-284.43, 10.16, -90.05),
    new THREE.Vector3(-283.75, 10.48, -93.96), new THREE.Vector3(-282.83, 10.80, -97.81), new THREE.Vector3(-281.37, 11.11, -101.50),
    new THREE.Vector3(-279.14, 11.42, -104.76), new THREE.Vector3(-276.02, 11.74, -107.18), new THREE.Vector3(-272.32, 12.06, -108.57),
    new THREE.Vector3(-268.43, 12.38, -109.34), new THREE.Vector3(-264.50, 12.69, -109.92), new THREE.Vector3(-260.57, 13.01, -110.44),
    new THREE.Vector3(-256.64, 13.33, -110.93), new THREE.Vector3(-252.70, 13.63, -111.42), new THREE.Vector3(-248.76, 13.95, -111.91),
    new THREE.Vector3(-244.83, 14.27, -112.39), new THREE.Vector3(-240.89, 14.58, -112.88), new THREE.Vector3(-236.95, 14.90, -113.38),
    new THREE.Vector3(-233.02, 15.22, -113.90), new THREE.Vector3(-229.09, 15.53, -114.43), new THREE.Vector3(-225.16, 15.84, -114.97),
    new THREE.Vector3(-221.23, 16.16, -115.50), new THREE.Vector3(-217.30, 16.48, -116.04), new THREE.Vector3(-213.37, 16.79, -116.59),
    new THREE.Vector3(-209.44, 17.11, -117.14), new THREE.Vector3(-205.52, 17.43, -117.71), new THREE.Vector3(-201.60, 17.74, -118.30),
    new THREE.Vector3(-197.68, 18.05, -118.92), new THREE.Vector3(-193.76, 18.37, -119.57), new THREE.Vector3(-189.86, 18.68, -120.25),
    new THREE.Vector3(-185.95, 19.00, -120.96), new THREE.Vector3(-182.06, 19.32, -121.71), new THREE.Vector3(-178.17, 19.64, -122.51),
    new THREE.Vector3(-174.30, 19.95, -123.35), new THREE.Vector3(-170.43, 20.27, -124.22), new THREE.Vector3(-166.57, 20.58, -125.16),
    new THREE.Vector3(-162.73, 20.89, -126.14), new THREE.Vector3(-158.90, 21.21, -127.16), new THREE.Vector3(-155.07, 21.53, -128.21),
    new THREE.Vector3(-151.25, 21.85, -129.28), new THREE.Vector3(-147.44, 22.16, -130.37), new THREE.Vector3(-143.63, 22.48, -131.48),
    new THREE.Vector3(-139.83, 22.79, -132.61), new THREE.Vector3(-136.03, 23.10, -133.75), new THREE.Vector3(-132.23, 23.42, -134.89),
    new THREE.Vector3(-128.43, 23.74, -136.04), new THREE.Vector3(-124.64, 24.06, -137.20), new THREE.Vector3(-120.84, 24.37, -138.34),
    new THREE.Vector3(-117.04, 24.69, -139.49), new THREE.Vector3(-113.24, 25.00, -140.63), new THREE.Vector3(-109.44, 25.31, -141.77),
    new THREE.Vector3(-105.64, 25.63, -142.90), new THREE.Vector3(-101.83, 25.95, -144.02), new THREE.Vector3(-98.02, 26.27, -145.11),
    new THREE.Vector3(-94.21, 26.58, -146.20), new THREE.Vector3(-90.39, 26.90, -147.27), new THREE.Vector3(-86.57, 27.21, -148.34),
    new THREE.Vector3(-82.75, 27.52, -149.40), new THREE.Vector3(-78.92, 27.84, -150.46), new THREE.Vector3(-75.10, 28.16, -151.52),
    new THREE.Vector3(-71.28, 28.48, -152.57), new THREE.Vector3(-67.43, 28.79, -153.56), new THREE.Vector3(-63.56, 29.11, -154.42),
    new THREE.Vector3(-59.66, 29.42, -155.15), new THREE.Vector3(-55.74, 29.73, -155.76), new THREE.Vector3(-51.82, 29.98, -156.31),
    new THREE.Vector3(-47.88, 30.05, -156.81), new THREE.Vector3(-43.94, 30.17, -157.28), new THREE.Vector3(-40.00, 30.31, -157.71),
    new THREE.Vector3(-36.05, 30.46, -158.13), new THREE.Vector3(-32.11, 30.60, -158.57), new THREE.Vector3(-28.17, 30.75, -158.99),
    new THREE.Vector3(-24.22, 30.90, -159.39), new THREE.Vector3(-20.27, 31.05, -159.73), new THREE.Vector3(-16.32, 31.29, -160.06),
    new THREE.Vector3(-12.37, 31.62, -160.46), new THREE.Vector3(-8.45, 31.94, -161.07), new THREE.Vector3(-4.59, 32.26, -161.99),
    new THREE.Vector3(-0.82, 32.59, -163.21), new THREE.Vector3(2.92, 32.95, -164.54), new THREE.Vector3(6.61, 33.31, -166.00),
    new THREE.Vector3(10.20, 33.66, -167.69), new THREE.Vector3(13.75, 34.02, -169.44), new THREE.Vector3(17.32, 34.36, -171.18),
    new THREE.Vector3(20.89, 34.68, -172.90), new THREE.Vector3(24.47, 35.01, -174.62), new THREE.Vector3(28.04, 35.35, -176.33),
    new THREE.Vector3(31.62, 35.68, -178.05), new THREE.Vector3(35.19, 36.02, -179.77), new THREE.Vector3(38.77, 36.34, -181.49),
    new THREE.Vector3(42.34, 36.66, -183.22), new THREE.Vector3(45.91, 36.97, -184.95), new THREE.Vector3(49.47, 37.29, -186.70),
    new THREE.Vector3(53.02, 37.61, -188.46), new THREE.Vector3(56.58, 37.93, -190.22), new THREE.Vector3(60.15, 38.23, -191.95),
    new THREE.Vector3(63.74, 38.47, -193.62), new THREE.Vector3(67.38, 38.71, -195.20), new THREE.Vector3(71.08, 38.93, -196.63),
    new THREE.Vector3(74.83, 39.16, -197.93), new THREE.Vector3(78.60, 39.40, -199.16), new THREE.Vector3(82.40, 39.61, -200.29),
    new THREE.Vector3(86.23, 39.75, -201.32), new THREE.Vector3(90.08, 39.88, -202.28), new THREE.Vector3(93.93, 40.01, -203.24),
    new THREE.Vector3(97.77, 40.13, -204.24), new THREE.Vector3(101.59, 40.26, -205.30), new THREE.Vector3(105.40, 40.38, -206.43),
    new THREE.Vector3(109.19, 40.42, -207.57), new THREE.Vector3(112.99, 40.40, -208.73), new THREE.Vector3(116.79, 40.38, -209.87),
    new THREE.Vector3(120.59, 40.37, -211.01), new THREE.Vector3(124.36, 40.35, -212.25), new THREE.Vector3(128.08, 40.33, -213.62),
    new THREE.Vector3(131.91, 40.31, -214.60), new THREE.Vector3(135.76, 40.26, -213.84), new THREE.Vector3(139.51, 40.22, -212.57),
    new THREE.Vector3(143.46, 40.18, -212.33), new THREE.Vector3(147.41, 40.14, -212.69), new THREE.Vector3(151.34, 40.10, -213.23),
    new THREE.Vector3(155.26, 40.07, -213.86), new THREE.Vector3(159.16, 40.03, -214.58), new THREE.Vector3(163.06, 39.99, -215.28),
    new THREE.Vector3(166.96, 39.95, -215.98), new THREE.Vector3(170.81, 39.93, -216.95), new THREE.Vector3(174.58, 39.95, -218.16),
    new THREE.Vector3(178.30, 39.97, -219.56), new THREE.Vector3(181.96, 39.99, -221.09), new THREE.Vector3(185.58, 40.01, -222.70),
    new THREE.Vector3(189.10, 40.11, -224.53), new THREE.Vector3(192.53, 40.35, -226.53), new THREE.Vector3(195.87, 40.58, -228.67),
    new THREE.Vector3(199.07, 40.82, -231.01), new THREE.Vector3(202.20, 41.16, -233.44), new THREE.Vector3(205.33, 41.58, -235.88),
    new THREE.Vector3(208.36, 42.01, -238.44), new THREE.Vector3(211.24, 42.43, -241.16), new THREE.Vector3(214.07, 42.82, -243.95),
    new THREE.Vector3(216.78, 43.19, -246.84), new THREE.Vector3(219.34, 43.57, -249.87), new THREE.Vector3(221.77, 43.94, -253.01),
    new THREE.Vector3(224.09, 44.33, -256.22), new THREE.Vector3(226.28, 44.89, -259.53), new THREE.Vector3(228.23, 45.56, -262.98),
    new THREE.Vector3(229.79, 46.23, -266.63), new THREE.Vector3(231.02, 46.84, -270.40), new THREE.Vector3(231.91, 47.39, -274.26),
    new THREE.Vector3(232.40, 47.92, -278.20), new THREE.Vector3(232.51, 48.46, -282.16), new THREE.Vector3(232.39, 48.98, -286.13),
    new THREE.Vector3(232.09, 49.43, -290.08), new THREE.Vector3(231.58, 49.88, -294.01), new THREE.Vector3(231.00, 50.34, -297.94),
    new THREE.Vector3(230.40, 50.62, -301.86), new THREE.Vector3(229.61, 50.86, -305.75), new THREE.Vector3(228.54, 51.09, -309.56),
    new THREE.Vector3(227.28, 51.33, -313.33), new THREE.Vector3(225.90, 51.56, -317.04), new THREE.Vector3(224.45, 51.72, -320.74),
    new THREE.Vector3(222.91, 51.83, -324.39), new THREE.Vector3(221.24, 51.94, -327.99), new THREE.Vector3(219.45, 52.06, -331.53),
    new THREE.Vector3(217.75, 52.17, -335.11), new THREE.Vector3(215.86, 52.27, -338.58), new THREE.Vector3(212.84, 52.36, -341.12),
    new THREE.Vector3(209.57, 52.45, -343.36), new THREE.Vector3(206.59, 52.52, -345.97), new THREE.Vector3(203.64, 52.53, -348.63),
    new THREE.Vector3(200.67, 52.53, -351.26), new THREE.Vector3(197.70, 52.53, -353.89), new THREE.Vector3(194.74, 52.53, -356.53),
    new THREE.Vector3(191.79, 52.53, -359.19), new THREE.Vector3(188.87, 52.53, -361.87), new THREE.Vector3(186.06, 52.53, -364.67),
    new THREE.Vector3(183.46, 52.53, -367.66), new THREE.Vector3(181.12, 52.52, -370.86), new THREE.Vector3(179.21, 52.48, -374.33),
    new THREE.Vector3(177.66, 52.43, -377.98), new THREE.Vector3(176.45, 52.32, -381.76), new THREE.Vector3(175.85, 52.07, -385.68),
    new THREE.Vector3(175.84, 51.68, -389.64), new THREE.Vector3(176.44, 51.28, -393.56), new THREE.Vector3(177.45, 50.90, -397.39),
    new THREE.Vector3(178.76, 50.61, -401.13), new THREE.Vector3(180.35, 50.42, -404.77), new THREE.Vector3(182.10, 50.22, -408.33),
    new THREE.Vector3(184.00, 50.02, -411.81), new THREE.Vector3(186.09, 49.82, -415.18), new THREE.Vector3(188.37, 49.63, -418.43),
    new THREE.Vector3(190.74, 49.44, -421.61), new THREE.Vector3(193.11, 49.26, -424.79), new THREE.Vector3(195.44, 49.07, -427.99),
    new THREE.Vector3(197.76, 48.87, -431.22), new THREE.Vector3(200.07, 48.68, -434.44), new THREE.Vector3(202.41, 48.48, -437.64),
    new THREE.Vector3(204.77, 48.28, -440.83), new THREE.Vector3(207.13, 48.08, -444.02), new THREE.Vector3(209.48, 47.90, -447.21),
    new THREE.Vector3(211.83, 47.79, -450.41), new THREE.Vector3(214.17, 47.67, -453.62), new THREE.Vector3(216.48, 47.56, -456.84),
    new THREE.Vector3(218.79, 47.44, -460.06), new THREE.Vector3(221.09, 47.32, -463.29), new THREE.Vector3(223.40, 47.20, -466.52),
    new THREE.Vector3(225.71, 47.05, -469.74), new THREE.Vector3(228.03, 46.89, -472.96), new THREE.Vector3(230.35, 46.74, -476.18),
    new THREE.Vector3(232.70, 46.58, -479.37), new THREE.Vector3(235.09, 46.44, -482.54), new THREE.Vector3(237.51, 46.30, -485.68),
    new THREE.Vector3(239.93, 46.16, -488.83), new THREE.Vector3(242.34, 46.03, -491.98), new THREE.Vector3(244.75, 45.89, -495.13),
    new THREE.Vector3(247.14, 45.75, -498.29), new THREE.Vector3(249.53, 45.62, -501.46), new THREE.Vector3(251.91, 45.49, -504.63),
    new THREE.Vector3(254.28, 45.36, -507.81), new THREE.Vector3(256.65, 45.24, -510.99), new THREE.Vector3(259.02, 45.11, -514.17),
    new THREE.Vector3(261.39, 44.98, -517.36), new THREE.Vector3(263.76, 44.85, -520.54), new THREE.Vector3(266.12, 44.72, -523.72),
    new THREE.Vector3(268.49, 44.58, -526.91), new THREE.Vector3(270.86, 44.44, -530.09), new THREE.Vector3(273.23, 44.31, -533.27),
    new THREE.Vector3(275.60, 44.17, -536.45), new THREE.Vector3(277.96, 44.03, -539.64), new THREE.Vector3(280.33, 43.88, -542.82),
    new THREE.Vector3(282.69, 43.69, -546.01), new THREE.Vector3(285.06, 43.50, -549.19), new THREE.Vector3(287.42, 43.31, -552.37),
    new THREE.Vector3(289.80, 43.12, -555.55), new THREE.Vector3(292.18, 42.93, -558.72), new THREE.Vector3(294.59, 42.68, -561.87),
    new THREE.Vector3(297.03, 42.31, -565.00), new THREE.Vector3(299.81, 41.96, -567.82), new THREE.Vector3(303.31, 41.43, -569.65),
    new THREE.Vector3(307.21, 40.83, -570.28), new THREE.Vector3(311.15, 40.29, -569.90), new THREE.Vector3(314.99, 39.78, -568.93),
    new THREE.Vector3(318.62, 39.26, -567.34), new THREE.Vector3(321.89, 38.78, -565.10), new THREE.Vector3(324.82, 38.31, -562.43),
    new THREE.Vector3(327.37, 37.83, -559.40), new THREE.Vector3(329.49, 37.35, -556.05), new THREE.Vector3(331.05, 36.93, -552.41),
    new THREE.Vector3(332.07, 36.61, -548.58), new THREE.Vector3(332.53, 36.27, -544.64), new THREE.Vector3(332.67, 35.95, -540.68),
    new THREE.Vector3(332.76, 35.66, -536.71), new THREE.Vector3(332.98, 35.37, -532.75), new THREE.Vector3(333.47, 35.08, -528.81),
    new THREE.Vector3(334.38, 34.65, -524.96), new THREE.Vector3(335.75, 34.07, -521.24), new THREE.Vector3(337.52, 33.56, -517.69),
    new THREE.Vector3(339.53, 33.20, -514.27), new THREE.Vector3(341.72, 32.83, -510.96), new THREE.Vector3(343.98, 32.46, -507.70),
    new THREE.Vector3(346.25, 32.13, -504.45), new THREE.Vector3(348.52, 31.81, -501.19), new THREE.Vector3(350.80, 31.50, -497.95),
    new THREE.Vector3(353.12, 31.16, -494.73), new THREE.Vector3(355.32, 30.79, -491.43), new THREE.Vector3(357.35, 30.39, -488.02),
    new THREE.Vector3(359.20, 30.00, -484.52), new THREE.Vector3(360.74, 29.52, -480.86), new THREE.Vector3(362.09, 29.00, -477.13),
    new THREE.Vector3(363.96, 28.47, -473.64), new THREE.Vector3(366.65, 27.90, -470.76), new THREE.Vector3(370.22, 27.27, -469.11),
    new THREE.Vector3(374.16, 26.57, -469.10), new THREE.Vector3(377.88, 25.91, -470.45), new THREE.Vector3(380.94, 25.42, -472.95),
    new THREE.Vector3(382.97, 25.17, -476.33), new THREE.Vector3(383.69, 25.28, -480.20), new THREE.Vector3(382.98, 25.79, -484.08),
    new THREE.Vector3(380.99, 26.40, -487.49), new THREE.Vector3(378.37, 26.81, -490.48), new THREE.Vector3(375.60, 27.24, -493.31),
    new THREE.Vector3(372.71, 27.66, -496.03), new THREE.Vector3(369.93, 28.04, -498.85), new THREE.Vector3(367.35, 28.42, -501.86),
    new THREE.Vector3(364.92, 28.79, -505.00), new THREE.Vector3(362.54, 29.16, -508.18), new THREE.Vector3(360.18, 29.55, -511.37),
    new THREE.Vector3(357.83, 29.96, -514.56), new THREE.Vector3(355.46, 30.38, -517.74), new THREE.Vector3(353.08, 30.80, -520.92),
    new THREE.Vector3(350.79, 31.22, -524.15), new THREE.Vector3(348.89, 31.74, -527.63), new THREE.Vector3(347.64, 32.26, -531.39),
    new THREE.Vector3(347.33, 32.50, -535.33), new THREE.Vector3(348.07, 32.49, -539.21), new THREE.Vector3(349.73, 32.14, -542.80),
    new THREE.Vector3(352.27, 31.69, -545.83), new THREE.Vector3(355.54, 31.10, -548.07), new THREE.Vector3(359.08, 30.53, -549.85),
    new THREE.Vector3(362.71, 29.98, -551.45), new THREE.Vector3(366.45, 29.43, -552.79), new THREE.Vector3(370.30, 28.89, -553.73),
    new THREE.Vector3(374.19, 28.35, -554.48), new THREE.Vector3(378.05, 27.81, -555.39), new THREE.Vector3(381.80, 27.11, -556.67),
    new THREE.Vector3(385.47, 26.40, -558.18), new THREE.Vector3(389.12, 25.69, -559.73), new THREE.Vector3(392.77, 24.97, -561.29),
    new THREE.Vector3(396.44, 24.22, -562.79), new THREE.Vector3(400.17, 23.33, -564.14), new THREE.Vector3(403.94, 22.39, -565.37),
    new THREE.Vector3(407.74, 21.46, -566.52), new THREE.Vector3(411.58, 20.53, -567.52), new THREE.Vector3(415.50, 19.51, -568.11),
    new THREE.Vector3(419.46, 18.51, -568.35), new THREE.Vector3(423.42, 17.62, -568.23), new THREE.Vector3(427.31, 17.22, -567.50),
    new THREE.Vector3(430.77, 17.00, -565.61), new THREE.Vector3(433.28, 17.22, -562.57), new THREE.Vector3(434.51, 17.48, -558.82),
    new THREE.Vector3(434.78, 17.47, -554.87), new THREE.Vector3(434.69, 17.39, -550.90), new THREE.Vector3(434.53, 17.30, -546.94),
    new THREE.Vector3(434.36, 17.21, -542.98), new THREE.Vector3(434.18, 17.13, -539.02), new THREE.Vector3(434.00, 17.05, -535.05),
    new THREE.Vector3(433.82, 16.96, -531.09), new THREE.Vector3(433.64, 16.88, -527.13), new THREE.Vector3(433.45, 16.79, -523.17),
    new THREE.Vector3(433.27, 16.71, -519.20), new THREE.Vector3(433.08, 16.62, -515.24), new THREE.Vector3(432.89, 16.54, -511.28),
    new THREE.Vector3(432.70, 16.45, -507.32), new THREE.Vector3(432.51, 16.37, -503.35), new THREE.Vector3(432.32, 16.28, -499.39),
    new THREE.Vector3(432.13, 16.20, -495.43), new THREE.Vector3(431.93, 16.11, -491.47), new THREE.Vector3(431.72, 16.03, -487.51),
    new THREE.Vector3(431.50, 15.94, -483.55), new THREE.Vector3(431.27, 15.86, -479.59), new THREE.Vector3(431.05, 15.77, -475.63),
    new THREE.Vector3(430.78, 15.68, -471.67), new THREE.Vector3(430.44, 15.60, -467.72), new THREE.Vector3(430.04, 15.52, -463.77),
    new THREE.Vector3(429.60, 15.43, -459.83), new THREE.Vector3(429.11, 15.35, -455.89), new THREE.Vector3(428.58, 15.26, -451.96),
    new THREE.Vector3(427.99, 15.18, -448.04), new THREE.Vector3(427.36, 15.09, -444.12), new THREE.Vector3(426.68, 15.01, -440.21),
    new THREE.Vector3(425.95, 14.92, -436.31), new THREE.Vector3(425.17, 14.84, -432.42), new THREE.Vector3(424.35, 14.75, -428.54),
    new THREE.Vector3(423.48, 14.66, -424.67), new THREE.Vector3(422.57, 14.58, -420.81), new THREE.Vector3(421.61, 14.49, -416.96),
    new THREE.Vector3(420.61, 14.41, -413.13), new THREE.Vector3(419.56, 14.33, -409.30), new THREE.Vector3(418.46, 14.24, -405.49),
    new THREE.Vector3(417.31, 14.15, -401.69), new THREE.Vector3(416.12, 14.07, -397.91), new THREE.Vector3(414.89, 13.98, -394.14),
    new THREE.Vector3(413.61, 13.90, -390.38), new THREE.Vector3(412.28, 13.81, -386.65), new THREE.Vector3(410.91, 13.73, -382.92),
    new THREE.Vector3(409.50, 13.64, -379.22), new THREE.Vector3(408.04, 13.56, -375.53), new THREE.Vector3(406.54, 13.47, -371.86),
    new THREE.Vector3(404.99, 13.39, -368.21), new THREE.Vector3(403.40, 13.30, -364.57), new THREE.Vector3(401.76, 13.22, -360.96),
    new THREE.Vector3(400.09, 13.13, -357.36), new THREE.Vector3(398.37, 13.05, -353.79), new THREE.Vector3(396.60, 12.96, -350.23),
    new THREE.Vector3(394.80, 12.88, -346.70), new THREE.Vector3(392.95, 12.79, -343.19), new THREE.Vector3(391.06, 12.71, -339.70),
    new THREE.Vector3(389.13, 12.62, -336.24), new THREE.Vector3(387.16, 12.54, -332.80), new THREE.Vector3(385.14, 12.45, -329.38),
    new THREE.Vector3(383.08, 12.37, -325.99), new THREE.Vector3(380.99, 12.28, -322.62), new THREE.Vector3(378.85, 12.20, -319.28),
    new THREE.Vector3(376.68, 12.11, -315.96), new THREE.Vector3(374.46, 12.03, -312.67), new THREE.Vector3(372.21, 11.94, -309.41),
    new THREE.Vector3(369.92, 11.86, -306.17), new THREE.Vector3(367.58, 11.77, -302.96), new THREE.Vector3(365.21, 11.68, -299.78),
    new THREE.Vector3(362.80, 11.60, -296.63), new THREE.Vector3(360.35, 11.51, -293.51), new THREE.Vector3(357.87, 11.43, -290.42),
    new THREE.Vector3(355.35, 11.35, -287.36), new THREE.Vector3(352.79, 11.26, -284.32), new THREE.Vector3(350.20, 11.17, -281.32),
    new THREE.Vector3(347.57, 11.09, -278.35), new THREE.Vector3(344.90, 11.00, -275.42), new THREE.Vector3(342.20, 10.92, -272.51),
    new THREE.Vector3(339.47, 10.83, -269.64), new THREE.Vector3(336.70, 10.75, -266.80), new THREE.Vector3(333.89, 10.66, -263.99),
    new THREE.Vector3(331.06, 10.58, -261.21), new THREE.Vector3(328.20, 10.49, -258.47), new THREE.Vector3(325.30, 10.41, -255.76),
    new THREE.Vector3(322.36, 10.32, -253.09), new THREE.Vector3(319.39, 10.24, -250.46), new THREE.Vector3(316.40, 10.15, -247.86),
    new THREE.Vector3(313.37, 10.07, -245.30), new THREE.Vector3(310.31, 9.98, -242.77), new THREE.Vector3(307.22, 9.90, -240.28),
    new THREE.Vector3(304.10, 9.81, -237.83), new THREE.Vector3(300.96, 9.73, -235.42), new THREE.Vector3(297.78, 9.64, -233.04),
    new THREE.Vector3(294.58, 9.56, -230.70), new THREE.Vector3(291.35, 9.47, -228.40), new THREE.Vector3(288.09, 9.39, -226.14),
    new THREE.Vector3(284.80, 9.30, -223.92), new THREE.Vector3(281.49, 9.22, -221.73), new THREE.Vector3(278.15, 9.13, -219.59),
    new THREE.Vector3(274.79, 9.05, -217.49), new THREE.Vector3(271.40, 8.96, -215.42), new THREE.Vector3(267.99, 8.88, -213.40),
    new THREE.Vector3(264.55, 8.79, -211.42), new THREE.Vector3(261.09, 8.70, -209.48), new THREE.Vector3(257.61, 8.62, -207.59),
    new THREE.Vector3(254.10, 8.53, -205.74), new THREE.Vector3(250.57, 8.45, -203.93), new THREE.Vector3(247.03, 8.37, -202.13),
    new THREE.Vector3(243.50, 8.28, -200.33), new THREE.Vector3(239.96, 8.19, -198.54), new THREE.Vector3(236.42, 8.11, -196.75),
    new THREE.Vector3(232.88, 8.02, -194.97), new THREE.Vector3(229.33, 7.94, -193.18), new THREE.Vector3(225.79, 7.85, -191.39),
    new THREE.Vector3(222.26, 7.77, -189.59), new THREE.Vector3(218.74, 7.68, -187.76), new THREE.Vector3(215.24, 7.60, -185.89),
    new THREE.Vector3(211.75, 7.51, -184.00), new THREE.Vector3(208.27, 7.43, -182.10), new THREE.Vector3(204.78, 7.34, -180.21),
    new THREE.Vector3(201.28, 7.26, -178.36), new THREE.Vector3(197.75, 7.17, -176.55), new THREE.Vector3(194.19, 7.09, -174.80),
    new THREE.Vector3(190.59, 7.00, -173.13), new THREE.Vector3(186.95, 6.91, -171.55), new THREE.Vector3(183.27, 6.82, -170.08),
    new THREE.Vector3(179.56, 6.73, -168.67), new THREE.Vector3(175.82, 6.64, -167.33), new THREE.Vector3(172.07, 6.55, -166.05),
    new THREE.Vector3(168.30, 6.46, -164.80), new THREE.Vector3(164.52, 6.37, -163.60), new THREE.Vector3(160.73, 6.28, -162.43),
    new THREE.Vector3(156.94, 6.19, -161.28), new THREE.Vector3(153.14, 6.10, -160.15), new THREE.Vector3(149.33, 6.01, -159.03),
    new THREE.Vector3(145.52, 5.92, -157.94), new THREE.Vector3(141.69, 5.83, -156.89), new THREE.Vector3(137.86, 5.74, -155.88),
    new THREE.Vector3(134.01, 5.65, -154.92), new THREE.Vector3(130.15, 5.56, -154.00), new THREE.Vector3(126.28, 5.47, -153.14),
    new THREE.Vector3(122.39, 5.38, -152.32), new THREE.Vector3(118.50, 5.29, -151.57), new THREE.Vector3(114.59, 5.20, -150.88),
    new THREE.Vector3(110.68, 5.11, -150.24), new THREE.Vector3(106.76, 5.01, -149.61), new THREE.Vector3(102.84, 4.93, -148.99),
    new THREE.Vector3(98.93, 4.84, -148.34), new THREE.Vector3(95.02, 4.74, -147.67), new THREE.Vector3(91.12, 4.66, -146.97),
    new THREE.Vector3(87.21, 4.56, -146.26), new THREE.Vector3(83.31, 4.51, -145.54), new THREE.Vector3(79.41, 4.50, -144.83),
    new THREE.Vector3(75.51, 4.50, -144.12), new THREE.Vector3(71.60, 4.50, -143.41), new THREE.Vector3(67.70, 4.50, -142.74),
    new THREE.Vector3(63.77, 4.50, -142.15), new THREE.Vector3(59.84, 4.50, -141.64), new THREE.Vector3(55.90, 4.50, -141.18),
    new THREE.Vector3(51.96, 4.50, -140.69), new THREE.Vector3(48.04, 4.50, -140.12), new THREE.Vector3(44.15, 4.50, -139.32),
    new THREE.Vector3(40.62, 4.50, -137.58), new THREE.Vector3(38.40, 4.50, -134.35), new THREE.Vector3(37.61, 4.50, -130.48),
    new THREE.Vector3(37.64, 4.50, -126.52), new THREE.Vector3(37.81, 4.50, -122.55), new THREE.Vector3(37.38, 4.50, -118.63),
    new THREE.Vector3(35.19, 4.50, -115.38), new THREE.Vector3(31.65, 4.50, -113.68), new THREE.Vector3(27.75, 4.50, -112.97),
    new THREE.Vector3(23.83, 4.50, -112.35), new THREE.Vector3(19.90, 4.50, -111.84), new THREE.Vector3(15.95, 4.50, -111.99),
    new THREE.Vector3(12.24, 4.50, -113.35), new THREE.Vector3(8.81, 4.50, -115.34), new THREE.Vector3(5.32, 4.50, -117.23),
    new THREE.Vector3(1.67, 4.50, -118.79), new THREE.Vector3(-2.23, 4.50, -119.37), new THREE.Vector3(-6.18, 4.50, -119.04),
    new THREE.Vector3(-10.10, 4.50, -118.45), new THREE.Vector3(-14.02, 4.50, -117.80), new THREE.Vector3(-17.93, 4.50, -117.15),
    new THREE.Vector3(-21.84, 4.50, -116.51), new THREE.Vector3(-25.77, 4.50, -115.92), new THREE.Vector3(-29.70, 4.50, -115.38),
    new THREE.Vector3(-33.63, 4.50, -114.85), new THREE.Vector3(-37.56, 4.50, -114.32), new THREE.Vector3(-41.49, 4.50, -113.79),
    new THREE.Vector3(-45.42, 4.50, -113.26), new THREE.Vector3(-49.35, 4.50, -112.72), new THREE.Vector3(-53.28, 4.50, -112.18),
    new THREE.Vector3(-57.21, 4.50, -111.65), new THREE.Vector3(-61.14, 4.50, -111.11), new THREE.Vector3(-65.07, 4.50, -110.58),
    new THREE.Vector3(-69.00, 4.50, -110.04), new THREE.Vector3(-72.93, 4.50, -109.51), new THREE.Vector3(-76.86, 4.50, -108.97),
    new THREE.Vector3(-80.80, 4.50, -108.44), new THREE.Vector3(-84.73, 4.50, -107.90), new THREE.Vector3(-88.66, 4.50, -107.36),
    new THREE.Vector3(-92.58, 4.50, -106.82), new THREE.Vector3(-96.51, 4.50, -106.28), new THREE.Vector3(-100.44, 4.50, -105.74),
    new THREE.Vector3(-104.37, 4.50, -105.21), new THREE.Vector3(-108.30, 4.50, -104.67), new THREE.Vector3(-112.23, 4.50, -104.13),
    new THREE.Vector3(-116.16, 4.50, -103.59), new THREE.Vector3(-120.10, 4.50, -103.06), new THREE.Vector3(-124.03, 4.50, -102.52),
    new THREE.Vector3(-127.96, 4.50, -101.98), new THREE.Vector3(-131.88, 4.50, -101.43), new THREE.Vector3(-135.81, 4.50, -100.83),
    new THREE.Vector3(-139.72, 4.50, -100.19), new THREE.Vector3(-143.62, 4.50, -99.48), new THREE.Vector3(-147.52, 4.50, -98.72),
    new THREE.Vector3(-151.41, 4.50, -97.99), new THREE.Vector3(-155.32, 4.50, -97.31), new THREE.Vector3(-159.24, 4.50, -96.69),
    new THREE.Vector3(-163.17, 4.50, -96.14), new THREE.Vector3(-167.10, 4.50, -95.63), new THREE.Vector3(-171.04, 4.50, -95.14),
    new THREE.Vector3(-174.98, 4.50, -94.67), new THREE.Vector3(-178.92, 4.50, -94.20), new THREE.Vector3(-182.86, 4.50, -93.74),
    new THREE.Vector3(-186.80, 4.50, -93.29), new THREE.Vector3(-190.74, 4.50, -92.83), new THREE.Vector3(-194.68, 4.50, -92.37),
    new THREE.Vector3(-198.62, 4.50, -91.90), new THREE.Vector3(-202.55, 4.50, -91.42), new THREE.Vector3(-206.49, 4.50, -90.93),
    new THREE.Vector3(-210.42, 4.50, -90.40), new THREE.Vector3(-214.34, 4.50, -89.80), new THREE.Vector3(-218.21, 4.50, -88.94),
    new THREE.Vector3(-221.87, 4.50, -87.42), new THREE.Vector3(-225.07, 4.50, -85.10), new THREE.Vector3(-227.73, 4.50, -82.16),
    new THREE.Vector3(-229.88, 4.50, -78.83), new THREE.Vector3(-231.85, 4.50, -75.39), new THREE.Vector3(-233.77, 4.50, -71.92),
    new THREE.Vector3(-235.62, 4.50, -68.41), new THREE.Vector3(-237.40, 4.50, -64.86), new THREE.Vector3(-239.15, 4.50, -61.30),
    new THREE.Vector3(-240.87, 4.50, -57.73), new THREE.Vector3(-242.56, 4.50, -54.14), new THREE.Vector3(-244.15, 4.50, -50.51),
    new THREE.Vector3(-245.65, 4.50, -46.83), new THREE.Vector3(-247.11, 4.50, -43.15), new THREE.Vector3(-248.47, 4.50, -39.42),
    new THREE.Vector3(-249.68, 4.50, -35.64), new THREE.Vector3(-250.84, 4.50, -31.85), new THREE.Vector3(-251.97, 4.50, -28.04),
    new THREE.Vector3(-253.04, 4.50, -24.23), new THREE.Vector3(-254.04, 4.50, -20.39), new THREE.Vector3(-254.97, 4.50, -16.53),
    new THREE.Vector3(-255.84, 4.50, -12.66), new THREE.Vector3(-256.62, 4.50, -8.77), new THREE.Vector3(-257.29, 4.50, -4.86),
    new THREE.Vector3(-257.88, 4.50, -0.94), new THREE.Vector3(-258.41, 4.50, 2.99), new THREE.Vector3(-258.89, 4.50, 6.93),
    new THREE.Vector3(-259.26, 4.50, 10.88), new THREE.Vector3(-259.48, 4.50, 14.84), new THREE.Vector3(-259.57, 4.50, 18.80),
    new THREE.Vector3(-259.57, 4.50, 22.77), new THREE.Vector3(-259.51, 4.50, 26.74), new THREE.Vector3(-259.45, 4.50, 30.70),
    new THREE.Vector3(-259.40, 4.50, 34.67), new THREE.Vector3(-259.32, 4.50, 38.64), new THREE.Vector3(-259.10, 4.50, 42.60),
    new THREE.Vector3(-258.59, 4.50, 46.53), new THREE.Vector3(-257.59, 4.50, 50.36), new THREE.Vector3(-256.32, 4.50, 54.12),
    new THREE.Vector3(-255.26, 4.50, 57.94), new THREE.Vector3(-254.08, 4.50, 61.72), new THREE.Vector3(-252.16, 4.50, 65.19),
    new THREE.Vector3(-249.66, 4.50, 68.26), new THREE.Vector3(-246.74, 4.50, 70.94), new THREE.Vector3(-243.60, 4.50, 73.37),
    new THREE.Vector3(-240.38, 4.50, 75.69), new THREE.Vector3(-237.16, 4.50, 77.99), new THREE.Vector3(-233.97, 4.50, 80.36),
    new THREE.Vector3(-230.96, 4.50, 82.94), new THREE.Vector3(-228.26, 4.50, 85.84), new THREE.Vector3(-225.88, 4.50, 89.01),
    new THREE.Vector3(-224.28, 4.50, 92.63), new THREE.Vector3(-223.50, 4.50, 96.51), new THREE.Vector3(-223.12, 4.50, 100.46),
    new THREE.Vector3(-222.79, 4.50, 104.41), new THREE.Vector3(-222.36, 4.50, 108.35), new THREE.Vector3(-221.78, 4.50, 112.28),
    new THREE.Vector3(-221.12, 4.50, 116.19), new THREE.Vector3(-220.41, 4.50, 120.09), new THREE.Vector3(-219.68, 4.50, 123.99),
    new THREE.Vector3(-218.93, 4.50, 127.89), new THREE.Vector3(-218.17, 4.50, 131.78), new THREE.Vector3(-217.41, 4.50, 135.67),
    new THREE.Vector3(-216.66, 4.50, 139.57), new THREE.Vector3(-215.92, 4.50, 143.47), new THREE.Vector3(-215.21, 4.50, 147.37),
    new THREE.Vector3(-214.50, 4.50, 151.27), new THREE.Vector3(-213.80, 4.50, 155.18), new THREE.Vector3(-213.09, 4.50, 159.08),
    new THREE.Vector3(-212.39, 4.50, 162.98), new THREE.Vector3(-211.69, 4.50, 166.89), new THREE.Vector3(-211.00, 4.50, 170.79),
    new THREE.Vector3(-210.31, 4.50, 174.70), new THREE.Vector3(-209.60, 4.50, 178.60), new THREE.Vector3(-208.87, 4.50, 182.50),
    new THREE.Vector3(-208.09, 4.50, 186.39), new THREE.Vector3(-207.25, 4.50, 190.27), new THREE.Vector3(-206.34, 4.50, 194.13),
    new THREE.Vector3(-205.40, 4.50, 197.98), new THREE.Vector3(-204.43, 4.50, 201.83), new THREE.Vector3(-203.51, 4.50, 205.69),
    new THREE.Vector3(-202.92, 4.50, 209.61), new THREE.Vector3(-203.38, 4.50, 213.52), new THREE.Vector3(-205.23, 4.50, 217.01),
    new THREE.Vector3(-207.87, 4.50, 219.97), new THREE.Vector3(-211.01, 4.50, 222.38), new THREE.Vector3(-214.45, 4.50, 224.35),
    new THREE.Vector3(-217.97, 4.50, 226.17), new THREE.Vector3(-221.29, 4.50, 228.34), new THREE.Vector3(-223.76, 4.50, 231.40),
    new THREE.Vector3(-224.71, 4.50, 235.23), new THREE.Vector3(-224.49, 4.50, 239.18), new THREE.Vector3(-223.80, 4.50, 243.09),
    new THREE.Vector3(-222.90, 4.50, 246.95), new THREE.Vector3(-221.85, 4.50, 250.77), new THREE.Vector3(-220.68, 4.50, 254.56),
    new THREE.Vector3(-219.46, 4.50, 258.34), new THREE.Vector3(-218.20, 4.50, 262.10), new THREE.Vector3(-216.90, 4.50, 265.85),
    new THREE.Vector3(-215.56, 4.50, 269.58), new THREE.Vector3(-214.18, 4.50, 273.30), new THREE.Vector3(-212.75, 4.50, 277.00),
    new THREE.Vector3(-211.24, 4.50, 280.67), new THREE.Vector3(-209.66, 4.50, 284.31), new THREE.Vector3(-208.01, 4.50, 287.91),
    new THREE.Vector3(-206.30, 4.50, 291.49), new THREE.Vector3(-204.57, 4.50, 295.06), new THREE.Vector3(-202.83, 4.50, 298.63),
    new THREE.Vector3(-201.05, 4.50, 302.17), new THREE.Vector3(-199.21, 4.50, 305.69), new THREE.Vector3(-197.29, 4.50, 309.16),
    new THREE.Vector3(-195.28, 4.50, 312.57), new THREE.Vector3(-193.16, 4.50, 315.93), new THREE.Vector3(-190.94, 4.50, 319.22),
    new THREE.Vector3(-188.61, 4.50, 322.43), new THREE.Vector3(-186.18, 4.50, 325.56), new THREE.Vector3(-183.69, 4.50, 328.65),
    new THREE.Vector3(-181.14, 4.50, 331.68), new THREE.Vector3(-178.49, 4.50, 334.64), new THREE.Vector3(-175.73, 4.50, 337.48),
    new THREE.Vector3(-172.84, 4.50, 340.20), new THREE.Vector3(-169.87, 4.50, 342.84), new THREE.Vector3(-166.84, 4.50, 345.39),
    new THREE.Vector3(-163.71, 4.50, 347.82), new THREE.Vector3(-160.45, 4.50, 350.09), new THREE.Vector3(-157.07, 4.50, 352.17),
    new THREE.Vector3(-153.58, 4.50, 354.06), new THREE.Vector3(-150.03, 4.50, 355.81), new THREE.Vector3(-146.43, 4.50, 357.49),
    new THREE.Vector3(-142.82, 4.50, 359.14), new THREE.Vector3(-139.21, 4.50, 360.78), new THREE.Vector3(-135.63, 4.50, 362.49),
    new THREE.Vector3(-132.16, 4.50, 364.40), new THREE.Vector3(-128.79, 4.50, 366.49), new THREE.Vector3(-125.62, 4.50, 368.86),
    new THREE.Vector3(-123.32, 4.50, 372.08), new THREE.Vector3(-121.83, 4.50, 375.74), new THREE.Vector3(-120.89, 4.50, 379.59),
    new THREE.Vector3(-120.94, 4.50, 383.54), new THREE.Vector3(-122.26, 4.50, 387.26), new THREE.Vector3(-124.73, 4.50, 390.34),
    new THREE.Vector3(-128.01, 4.50, 392.55), new THREE.Vector3(-131.67, 4.50, 394.07), new THREE.Vector3(-135.46, 4.50, 395.24),
    new THREE.Vector3(-139.28, 4.50, 396.33), new THREE.Vector3(-143.10, 4.50, 397.40), new THREE.Vector3(-146.92, 4.50, 398.47),
    new THREE.Vector3(-150.74, 4.50, 399.53), new THREE.Vector3(-154.56, 4.50, 400.60), new THREE.Vector3(-158.38, 4.50, 401.66),
    new THREE.Vector3(-162.24, 4.50, 402.55), new THREE.Vector3(-166.15, 4.50, 403.24), new THREE.Vector3(-170.06, 4.50, 403.89),
    new THREE.Vector3(-173.99, 4.50, 404.42), new THREE.Vector3(-177.94, 4.50, 404.82), new THREE.Vector3(-181.90, 4.50, 405.03),
    new THREE.Vector3(-185.87, 4.50, 405.02), new THREE.Vector3(-189.83, 4.50, 404.87), new THREE.Vector3(-193.77, 4.50, 404.45),
    new THREE.Vector3(-197.59, 4.50, 403.40), new THREE.Vector3(-201.10, 4.50, 401.57), new THREE.Vector3(-204.14, 4.50, 399.02),
    new THREE.Vector3(-206.50, 4.50, 395.86), new THREE.Vector3(-207.82, 4.50, 392.13), new THREE.Vector3(-208.28, 4.50, 388.19),
    new THREE.Vector3(-208.72, 4.50, 384.25), new THREE.Vector3(-209.47, 4.50, 380.36), new THREE.Vector3(-210.51, 4.50, 376.53),
    new THREE.Vector3(-211.83, 4.50, 372.79), new THREE.Vector3(-213.43, 4.50, 369.16), new THREE.Vector3(-215.30, 4.50, 365.67),
    new THREE.Vector3(-217.42, 4.50, 362.31), new THREE.Vector3(-219.77, 4.50, 359.12), new THREE.Vector3(-222.27, 4.50, 356.04),
    new THREE.Vector3(-224.81, 4.50, 353.00), new THREE.Vector3(-227.32, 4.50, 349.92), new THREE.Vector3(-229.70, 4.50, 346.75),
    new THREE.Vector3(-231.91, 4.50, 343.46), new THREE.Vector3(-234.04, 4.50, 340.11), new THREE.Vector3(-236.13, 4.50, 336.74),
    new THREE.Vector3(-238.22, 4.50, 333.37), new THREE.Vector3(-240.35, 4.50, 330.02), new THREE.Vector3(-242.50, 4.50, 326.69),
    new THREE.Vector3(-244.66, 4.50, 323.36), new THREE.Vector3(-246.75, 4.50, 319.99), new THREE.Vector3(-248.73, 4.50, 316.55),
    new THREE.Vector3(-250.61, 4.50, 313.06), new THREE.Vector3(-252.44, 4.50, 309.54), new THREE.Vector3(-254.25, 4.50, 306.01),
  ];
  const curve = new THREE.CatmullRomCurve3(controlPoints, true, 'centripetal');
  curve.arcLengthDivisions = 2400;
  (curve as unknown as { cacheArcLengths: number[] }).cacheArcLengths = precomputeCentripetalArcLengths(curve, 2400);
  const length = curve.getLength();

  const curvatureProfile = new Float32Array([
    -0.25042, -0.21334, -0.12316, -0.03814, 0.02517, 0.04787, 0.02249, -0.01216, -0.02121, -0.01357, -0.01136, -0.01394,
    -0.01328, -0.01508, -0.02817, -0.05232, -0.07451, -0.08323, -0.08043, -0.06564, -0.03935, -0.01554, -0.00691, -0.01889,
    -0.04263, -0.05036, -0.03528, -0.02956, -0.04772, -0.05798, -0.03727, -0.00416, 0.01473, 0.00461, -0.02846, -0.04956,
    -0.04950, -0.06361, -0.09230, -0.10186, -0.09170, -0.07348, -0.05769, -0.06734, -0.09112, -0.10298, -0.11611, -0.13039,
    -0.12768, -0.11946, -0.10471, -0.05760, 0.03030, 0.14088, 0.20876, 0.16464, 0.02807, -0.19049, -0.58813, -1.11205,
    -1.37977, -1.11568, -0.57217, -0.17575, -0.02737, 0.00607, 0.01465, 0.01462, 0.01173, 0.01413, 0.02438, 0.03866,
    0.05112, 0.06059, 0.07022, 0.07860, 0.07899, 0.06831, 0.05249, 0.03905, 0.02783, 0.01615, 0.00576, -0.00153,
    -0.00813, -0.01586, -0.02119, -0.02008, -0.01525, -0.02124, -0.05945, -0.12259, -0.16007, -0.14012, -0.08952, -0.04804,
    -0.03095, -0.01556, 0.06053, 0.21132, 0.33493, 0.34024, 0.25402, 0.14067, 0.04686, 0.00367, 0.00047, 0.00799,
    0.01189, -0.00372, -0.05542, -0.12938, -0.18208, -0.18514, -0.14207, -0.06548, 0.01450, 0.05283, 0.05066, -0.01624,
    -0.27161, -0.55528, -0.40005, 0.10339, 0.35764, 0.27779, 0.21562, 0.26695, 0.31182, 0.31344, 0.30552, 0.28809,
    0.25893, 0.24689, 0.25793, 0.27423, 0.30587, 0.38718, 0.51328, 0.60873, 0.59968, 0.48900, 0.35018, 0.27478,
    0.28096, 0.28846, 0.24262, 0.22289, 0.36460, 0.57280, 0.52969, 0.23121, 0.00667, -0.06174, -0.15339, -0.34288,
    -0.55582, -0.72764, -0.85362, -0.88676, -0.76975, -0.57419, -0.41770, -0.30599, -0.18409, -0.06647, -0.00999, -0.00715,
    -0.00615, 0.00831, 0.01854, 0.01441, 0.00029, -0.01821, -0.03537, -0.03819, -0.02074, 0.00223, 0.01403, 0.01380,
    0.00901, 0.00468, 0.00180, 0.00009, -0.00019, 0.00055, -0.00024, -0.00462, -0.05262, -0.29085, -0.80634, -1.33394,
    -1.50647, -1.34927, -1.14103, -1.02343, -0.94480, -0.75043, -0.34946, 0.13961, 0.49276, 0.58014, 0.44271, 0.23235,
    0.06470, -0.06997, -0.19497, -0.14510, 0.35616, 1.26025, 2.07566, 2.44155, 2.45608, 2.22608, 1.65703, 0.84878,
    0.16698, -0.14383, -0.15024, -0.09752, -0.22751, -0.63508, -1.17411, -1.56008, -1.58134, -1.24885, -0.79380, -0.38607,
    -0.03232, 0.17377, 0.13226, -0.03836, -0.18992, -0.32942, -0.54474, -0.95015, -1.51021, -1.81500, -1.49046, -0.78698,
    -0.24653, -0.03976, -0.00439, -0.00261, -0.00221, -0.00252, -0.00442, -0.00886, -0.01661, -0.03288, -0.05916, -0.08114,
    -0.08767, -0.08630, -0.08537, -0.08489, -0.08419, -0.08369, -0.08376, -0.08435, -0.08474, -0.08456, -0.08423, -0.08421,
    -0.08430, -0.08409, -0.08367, -0.08357, -0.08396, -0.08447, -0.08480, -0.08478, -0.08411, -0.08314, -0.08306, -0.08420,
    -0.08518, -0.08494, -0.08411, -0.08371, -0.08381, -0.08403, -0.08395, -0.08314, -0.08265, -0.08383, -0.08514, -0.08497,
    -0.08456, -0.08423, -0.08325, -0.08277, -0.08353, -0.08417, -0.08401, -0.08411, -0.08517, -0.08322, -0.06934, -0.04360,
    -0.02026, -0.00641, 0.00722, 0.02581, 0.03569, 0.01843, -0.02590, -0.08069, -0.12714, -0.14817, -0.13816, -0.10999,
    -0.08022, -0.05740, -0.04734, -0.05314, -0.06795, -0.08164, -0.09107, -0.09112, -0.06974, -0.02817, 0.01014, 0.02425,
    0.01521, -0.00853, -0.04391, -0.06690, 0.01466, 0.38905, 1.11816, 1.67045, 1.19154, -0.27555, -1.51836, -1.68860,
    -1.28969, -0.95646, -0.46051, 0.29274, 0.72598, 0.56880, 0.20834, 0.00506, -0.03223, -0.01546, -0.00183, 0.00122,
    0.00044, -0.00017, 0.00003, 0.00106, 0.00179, 0.00125, 0.00008, -0.00089, -0.00025, 0.00694, 0.02679, 0.05224,
    0.05326, 0.00944, -0.04919, -0.07407, -0.05863, -0.03119, -0.01151, 0.00071, 0.01693, 0.07900, 0.28301, 0.65958,
    0.98393, 0.95229, 0.60751, 0.27521, 0.12760, 0.10686, 0.12820, 0.14991, 0.15080, 0.13285, 0.11960, 0.12664,
    0.14121, 0.14702, 0.15467, 0.17255, 0.16963, 0.12734, 0.11156, 0.20028, 0.33064, 0.41070, 0.53186, 0.72443,
    0.74376, 0.44564, -0.01558, -0.47658, -0.83039, -0.88602, -0.57078, -0.15168, 0.06700, 0.08077, 0.03669, 0.00423,
    -0.01302, -0.01635, -0.01084, -0.00473, 0.00452, 0.02614, 0.05687, 0.06883, -0.03524, -0.42165, -1.04107, -1.43655,
    -1.15729, -0.19864, 0.94178, 1.51368, 1.24512, 0.64904, 0.26008, 0.12128, 0.09129, 0.10020, 0.11367, 0.10636,
    0.08757, 0.09225, 0.13121, 0.17728, 0.20097, 0.20026, 0.20080, 0.21908, 0.24127, 0.26490, 0.29828, 0.30530,
    0.23591, 0.08883, -0.13719, -0.48779, -0.93457, -1.35277, -1.68444, -1.84530, -1.62435, -1.03304, -0.43478, -0.12242,
    -0.08092, -0.15069, -0.20930, -0.24316, -0.31392, -0.50785, -0.87394, -1.27989, -1.40214, -1.01153, -0.29992, 0.26934,
    0.48448, 0.45952, 0.30521, 0.07831, -0.10473, -0.14385, -0.07628, -0.02539, -0.05226, -0.11131, -0.15854, -0.21198,
  ]);
  const halfWidthProfile = new Float32Array([
    5.500, 5.500, 5.500, 5.500, 5.500, 5.500, 5.500, 5.500, 5.500, 5.500, 5.500, 5.500,
    5.500, 5.500, 5.500, 5.500, 5.500, 5.500, 5.500, 5.500, 5.500, 5.500, 5.500, 5.500,
    5.500, 5.500, 5.500, 5.500, 5.500, 5.500, 5.500, 5.500, 5.500, 5.500, 5.500, 5.500,
    5.500, 5.500, 5.500, 5.500, 5.500, 5.500, 5.500, 5.500, 5.500, 5.500, 5.500, 5.499,
    5.493, 5.473, 5.426, 5.341, 5.219, 5.081, 4.959, 4.874, 4.827, 4.807, 4.801, 4.800,
    4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800,
    4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800,
    4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800,
    4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800,
    4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800,
    4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800,
    4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800,
    4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800,
    4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800,
    4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800,
    4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.798,
    4.788, 4.756, 4.679, 4.539, 4.338, 4.112, 3.911, 3.771, 3.694, 3.662, 3.652, 3.650,
    3.650, 3.650, 3.650, 3.650, 3.650, 3.650, 3.650, 3.650, 3.650, 3.650, 3.650, 3.650,
    3.650, 3.650, 3.650, 3.650, 3.652, 3.662, 3.694, 3.771, 3.911, 4.112, 4.338, 4.539,
    4.679, 4.758, 4.797, 4.832, 4.894, 5.005, 5.162, 5.338, 5.495, 5.605, 5.665, 5.690,
    5.698, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700,
    5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700,
    5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700,
    5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700,
    5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700, 5.700,
    5.700, 5.698, 5.690, 5.665, 5.605, 5.495, 5.338, 5.162, 5.005, 4.895, 4.835, 4.810,
    4.802, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800,
    4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800,
    4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800,
    4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800,
    4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.800, 4.798, 4.791, 4.769, 4.716,
    4.618, 4.479, 4.321, 4.182, 4.084, 4.031, 4.009, 4.002, 4.000, 4.000, 4.000, 4.000,
    4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000,
    4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000,
    4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000,
    4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000,
    4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.000,
    4.000, 4.000, 4.000, 4.000, 4.000, 4.000, 4.002, 4.009, 4.031, 4.084, 4.182, 4.321,
    4.479, 4.618, 4.716, 4.769, 4.793, 4.806, 4.827, 4.874, 4.959, 5.081, 5.219, 5.341,
    5.426, 5.473, 5.493, 5.499, 5.500, 5.500, 5.500, 5.500, 5.500, 5.500, 5.500, 5.500,
  ]);
  const racingLineProfile = new Float32Array([
    3.094, 2.829, 2.709, 2.590, 2.516, 2.451, 2.353, 2.283, 2.231, 2.158, 2.098, 2.043,
    1.980, 1.917, 1.849, 1.753, 1.616, 1.445, 1.257, 1.065, 0.889, 0.753, 0.670, 0.615,
    0.523, 0.382, 0.228, 0.102, -0.010, -0.154, -0.310, -0.430, -0.467, -0.536, -0.573, -0.666,
    -0.785, -0.896, -1.012, -1.140, -1.258, -1.350, -1.414, -1.455, -1.484, -1.498, -1.487, -1.446,
    -1.371, -1.265, -1.135, -0.993, -0.879, -0.794, -0.590, -0.324, -0.092, -0.012, 0.199, 0.520,
    0.756, 0.774, 0.611, 0.421, 0.314, 0.276, 0.260, 0.236, 0.212, 0.193, 0.174, 0.151,
    0.126, 0.104, 0.088, 0.080, 0.081, 0.091, 0.107, 0.125, 0.143, 0.159, 0.171, 0.178,
    0.182, 0.190, 0.202, 0.215, 0.228, 0.237, 0.247, 0.263, 0.280, 0.293, 0.299, 0.304,
    0.309, 0.314, 0.319, 0.332, 0.372, 0.460, 0.600, 0.756, 0.888, 0.965, 0.986, 0.993,
    1.023, 1.061, 1.081, 1.164, 1.293, 1.443, 1.587, 1.705, 1.776, 1.805, 1.860, 1.908,
    1.931, 2.027, 2.139, 2.205, 2.222, 2.233, 2.207, 2.154, 2.054, 1.895, 1.678, 1.409,
    1.099, 0.772, 0.432, 0.075, -0.285, -0.640, -0.988, -1.302, -1.517, -1.591, -1.541, -1.418,
    -1.256, -1.046, -0.795, -0.542, -0.291, 0.047, 0.492, 0.926, 1.191, 1.227, 1.337, 1.497,
    1.693, 1.852, 1.898, 1.792, 1.551, 1.261, 1.012, 0.837, 0.734, 0.692, 0.686, 0.689,
    0.693, 0.698, 0.706, 0.720, 0.736, 0.738, 0.760, 0.797, 0.841, 0.878, 0.890, 0.922,
    0.956, 0.984, 1.005, 1.018, 1.021, 1.025, 1.032, 1.036, 1.057, 1.132, 1.332, 1.691,
    2.031, 2.254, 2.332, 2.259, 2.046, 1.712, 1.324, 1.033, 0.856, 0.490, 0.074, -0.297,
    -0.557, -0.680, -0.800, -0.994, -1.134, -1.321, -1.541, -1.637, -1.604, -1.442, -1.154, -0.742,
    -0.255, -0.037, 0.162, 0.357, 0.495, 0.687, 0.953, 1.150, 1.203, 1.141, 1.025, 0.936,
    0.912, 0.915, 0.935, 0.970, 0.994, 1.063, 1.175, 1.321, 1.450, 1.415, 1.166, 0.704,
    0.141, -0.204, -0.335, -0.376, -0.407, -0.436, -0.466, -0.505, -0.561, -0.637, -0.742, -0.879,
    -1.031, -1.178, -1.311, -1.429, -1.534, -1.625, -1.703, -1.767, -1.818, -1.856, -1.881, -1.894,
    -1.895, -1.885, -1.865, -1.838, -1.805, -1.769, -1.732, -1.696, -1.664, -1.640, -1.625, -1.620,
    -1.626, -1.643, -1.670, -1.706, -1.748, -1.793, -1.840, -1.884, -1.924, -1.955, -1.977, -1.987,
    -1.984, -1.966, -1.933, -1.885, -1.822, -1.744, -1.653, -1.549, -1.433, -1.307, -1.174, -1.049,
    -0.948, -0.881, -0.844, -0.806, -0.731, -0.644, -0.585, -0.517, -0.397, -0.254, -0.116, -0.001,
    0.082, 0.137, 0.170, 0.190, 0.201, 0.202, 0.188, 0.159, 0.117, 0.072, 0.042, 0.023,
    -0.006, -0.029, -0.046, -0.084, -0.127, -0.142, -0.222, -0.233, -0.085, 0.167, 0.279, 0.436,
    0.432, 0.258, -0.037, -0.252, -0.396, -0.581, -0.690, -0.736, -0.742, -0.756, -0.765, -0.767,
    -0.769, -0.771, -0.771, -0.772, -0.774, -0.777, -0.779, -0.779, -0.781, -0.782, -0.786, -0.796,
    -0.809, -0.823, -0.828, -0.842, -0.859, -0.874, -0.884, -0.889, -0.890, -0.896, -0.906, -0.912,
    -0.866, -0.671, -0.327, 0.021, 0.265, 0.422, 0.556, 0.692, 0.822, 0.932, 1.013, 1.070,
    1.107, 1.123, 1.116, 1.086, 1.030, 0.954, 0.876, 0.798, 0.684, 0.536, 0.394, 0.289,
    0.271, 0.368, 0.491, 0.512, 0.654, 0.823, 0.940, 0.991, 1.005, 1.010, 1.012, 1.011,
    1.010, 1.008, 1.006, 1.003, 1.001, 0.999, 0.993, 0.982, 0.966, 0.951, 0.881, 0.692,
    0.415, 0.092, -0.018, -0.210, -0.259, -0.165, -0.025, 0.069, 0.126, 0.167, 0.201, 0.226,
    0.237, 0.234, 0.220, 0.190, 0.138, 0.068, -0.010, -0.087, -0.158, -0.214, -0.244, -0.236,
    -0.184, -0.105, -0.046, 0.037, 0.226, 0.508, 0.739, 0.856, 0.845, 0.737, 0.592, 0.516,
    0.493, 0.486, 0.492, 0.522, 0.577, 0.659, 0.769, 0.874, 0.889, 0.819, 0.744, 0.752,
    0.815, 1.006, 1.311, 1.632, 1.801, 2.007, 2.256, 2.429, 2.518, 2.643, 2.811, 2.975,
  ]);
  const smoothedSpeed = new Float32Array([
    172.35, 176.52, 180.59, 184.58, 188.48, 192.30, 196.05, 199.73, 203.34, 206.89, 210.38, 213.81,
    217.18, 220.51, 223.78, 227.01, 230.19, 233.33, 236.43, 239.49, 242.51, 245.49, 248.44, 251.35,
    254.23, 257.07, 259.89, 262.67, 265.43, 268.15, 270.85, 273.53, 276.17, 278.79, 281.39, 283.96,
    286.52, 288.94, 290.97, 292.56, 294.20, 296.09, 297.31, 296.71, 294.40, 290.86, 285.43, 277.54,
    268.00, 257.78, 247.14, 236.01, 224.32, 211.99, 198.87, 184.81, 169.56, 152.72, 133.61, 113.66,
    99.53, 96.77, 102.00, 108.93, 115.43, 121.59, 127.44, 133.04, 138.41, 143.57, 148.56, 153.38,
    158.06, 162.60, 167.02, 171.32, 175.52, 179.62, 183.62, 187.54, 191.39, 195.15, 198.85, 202.47,
    206.03, 209.54, 212.98, 216.37, 219.71, 222.99, 226.23, 229.43, 232.58, 235.68, 238.75, 241.78,
    244.77, 247.73, 250.58, 252.96, 254.50, 255.69, 257.53, 260.11, 262.89, 265.65, 268.37, 271.07,
    273.74, 276.38, 278.68, 279.81, 279.81, 280.02, 280.34, 278.09, 271.56, 262.11, 251.65, 240.73,
    230.29, 223.30, 221.85, 224.16, 227.38, 230.56, 233.69, 236.79, 239.84, 242.85, 245.83, 248.77,
    251.68, 254.36, 255.58, 253.00, 245.59, 235.04, 224.28, 216.84, 214.99, 217.12, 220.38, 223.66,
    226.89, 230.07, 232.59, 232.25, 227.83, 222.82, 221.65, 223.97, 226.72, 227.06, 222.56, 212.99,
    200.42, 187.14, 176.08, 170.64, 171.18, 174.76, 178.87, 182.90, 186.83, 190.69, 194.47, 198.17,
    201.81, 205.39, 208.90, 212.35, 215.75, 219.10, 222.40, 225.64, 228.85, 232.00, 235.12, 238.19,
    240.62, 240.28, 235.03, 225.32, 213.32, 200.30, 186.35, 171.24, 154.59, 135.77, 114.08, 91.97,
    77.49, 76.07, 83.07, 91.48, 99.16, 106.28, 112.94, 119.23, 125.19, 130.89, 136.34, 141.58,
    146.55, 149.63, 146.45, 133.69, 112.30, 86.31, 63.93, 52.64, 50.23, 51.03, 54.91, 62.96,
    73.00, 82.51, 90.98, 98.71, 104.16, 101.43, 86.38, 67.70, 59.55, 64.16, 73.81, 83.22,
    91.62, 99.29, 106.40, 113.06, 118.76, 120.54, 112.89, 94.02, 72.54, 61.35, 63.84, 73.00,
    82.51, 90.98, 98.71, 105.85, 112.54, 118.85, 124.83, 130.54, 136.01, 141.26, 146.33, 151.22,
    155.96, 160.56, 165.04, 169.39, 173.63, 177.78, 181.82, 185.78, 189.66, 193.46, 197.19, 200.84,
    204.43, 207.96, 211.43, 214.85, 218.21, 221.52, 224.78, 227.99, 231.16, 234.29, 237.37, 240.42,
    243.42, 246.40, 249.33, 252.23, 255.10, 257.94, 260.74, 263.52, 266.26, 268.98, 271.67, 274.34,
    276.98, 279.59, 282.18, 284.75, 287.29, 289.81, 292.18, 294.01, 295.17, 296.33, 298.13, 300.44,
    302.85, 304.99, 305.00, 305.00, 305.00, 304.16, 301.16, 295.53, 289.96, 287.24, 287.66, 289.72,
    292.20, 294.53, 295.68, 293.61, 287.38, 278.46, 268.64, 258.45, 247.83, 236.74, 225.09, 212.80,
    199.74, 185.75, 170.58, 153.85, 134.92, 112.30, 87.11, 68.61, 63.83, 64.26, 60.73, 58.39,
    63.47, 73.00, 82.51, 90.98, 98.71, 105.85, 112.54, 118.85, 124.83, 130.54, 136.01, 141.26,
    146.33, 151.22, 155.96, 160.56, 165.04, 169.39, 173.63, 177.78, 181.82, 185.78, 189.66, 193.46,
    197.19, 200.84, 204.43, 207.96, 211.43, 214.85, 217.29, 215.88, 208.44, 196.34, 182.14, 168.12,
    158.56, 156.60, 159.86, 164.35, 168.72, 172.98, 177.14, 181.20, 185.17, 189.06, 192.87, 196.61,
    200.28, 203.88, 207.42, 210.90, 214.32, 217.69, 221.00, 223.49, 222.58, 216.06, 205.63, 196.41,
    192.46, 192.71, 191.47, 184.70, 175.26, 169.48, 169.66, 173.17, 177.33, 181.39, 185.36, 189.24,
    193.05, 196.78, 200.45, 203.00, 201.24, 192.81, 179.37, 163.59, 146.03, 125.79, 104.27, 88.86,
    85.73, 88.30, 84.93, 77.24, 75.97, 82.57, 91.03, 98.75, 105.90, 112.58, 118.88, 124.87,
    130.58, 136.04, 141.29, 146.36, 151.25, 155.99, 160.59, 165.06, 169.42, 173.66, 177.80, 180.64,
    178.57, 168.87, 153.19, 134.15, 111.46, 85.62, 63.59, 53.37, 54.91, 62.96, 73.00, 82.51,
    90.98, 98.71, 105.85, 112.54, 118.46, 121.04, 115.48, 102.23, 91.27, 90.35, 96.41, 103.72,
    110.54, 116.95, 123.03, 128.82, 134.36, 139.68, 144.80, 149.74, 154.53, 159.17, 163.68, 168.07,
  ]);

  const N = MONACO_SPEED_BINS;
  const sampleBin = (arr: Float32Array, t: number): number => {
    const f = (((t % 1) + 1) % 1) * N;
    const i0 = Math.floor(f) % N;
    const i1 = (i0 + 1) % N;
    const frac = f - Math.floor(f);
    return arr[i0] + (arr[i1] - arr[i0]) * frac;
  };

  cachedMonacoProfile = {
    curve,
    length,
    halfWidth: MONACO_HALF_WIDTH,
    kerbWidth: MONACO_KERB_WIDTH,
    curvatureProfile,
    smoothedSpeed,
    racingLineProfile,
    halfWidthProfile,
    getTargetSpeedKmh: (t) => sampleBin(smoothedSpeed, t),
    getCurvatureAt: (t) => sampleBin(curvatureProfile, t),
    getIdealLaneAt: (t) => sampleBin(racingLineProfile, t),
    getHalfWidthAt: (t) => sampleBin(halfWidthProfile, t),
    isStraightAt: (t) => Math.abs(sampleBin(curvatureProfile, t)) < 0.04,
  };
  return cachedMonacoProfile;
}
