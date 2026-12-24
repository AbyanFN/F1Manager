import * as THREE from 'three';
import { smoothClosedCenterline } from './centerlineSmooth';

export const SHANGHAI_HALF_WIDTH = 7.0; // 14 m base asphalt (official 13-15 m, usually 14 m)
export const SHANGHAI_KERB_WIDTH = 1.4;
export const SHANGHAI_SPEED_BINS = 360;
export const SHANGHAI_TRACK_LENGTH_M = 5451; // FIA / F1 2026: 5.451 km, 56 laps = 305.066 km
export const SHANGHAI_REF_LAP_SEC = 99.5; // clean baseline (2026 pole 1:32.064, 2026 FL 1:35.275, lap record 1:32.238)

export interface ShanghaiTrackProfile {
  curve: THREE.CatmullRomCurve3;
  length: number;
  halfWidth: number;
  kerbWidth: number;
  curvatureProfile: Float32Array;
  smoothedSpeed: Float32Array;
  racingLineProfile: Float32Array;
  /** Variable track half-width per speed bin (base 7.0 m, main straight 8.0, T14/T15 10.0, T7-T10 6.6). */
  halfWidthProfile: Float32Array;
  getTargetSpeedKmh: (t: number) => number;
  getCurvatureAt: (t: number) => number;
  getIdealLaneAt: (t: number) => number;
  getHalfWidthAt: (t: number) => number;
  isStraightAt: (t: number) => boolean;
}

/**
 * Shanghai International Circuit (Chinese GP, Round 2) 1:1 FIA circuit geometry, real-world
 * racing line and friction-circle speed envelope. Shared between the Three.js renderer
 * (shanghaiTrack.ts), raceScene AI and headless audit scripts so everything matches live gameplay 1:1.
 *
 * Real-world reference (formula1.com 2026 Chinese GP, Wikipedia "Shanghai International Circuit"):
 *  - Length 5,451 m | 16 turns | clockwise | 56 laps = 305.066 km | Tilke design 2004, Han 上 (shang) shape.
 *  - 2026 pole 1:32.064 (Antonelli) | 2026 fastest lap 1:35.275 (Antonelli) | 2025 pole 1:30.641 (Piastri)
 *    | 2024 pole 1:33.660 (Verstappen) | lap record 1:32.238 (Schumacher, Ferrari F2004, 2004).
 *  - Width 13-15 m (usually 14 m), up to 20 m through T14/T15; official radii T1-T2 93.90 -> 31.8 m,
 *    T11-T13 8.80 -> 120.55 m, T6 18.70 m, T14 10.07 m; elevation +4.50 m (lowest) .. +11.24 m (T2 apex).
 *  - Centreline: OpenStreetMap relation 2094941 "Shanghai International Circuit" (way 156328670,
 *    257 nodes, raw 5,445.1 m) scaled to exactly 5,451 m; S/F at t = 0.06; heading-domain smoothing
 *    sigma 2 m keeps the real tight radii.
 *
 * Turn map (t after S/F @ 0.06):
 *   T1  T1 Entry    RIGHT t=0.1417  (R ~  87 m)
 *   T2  T2 Tight    RIGHT t=0.1750  (R ~  35 m)
 *   T3  T3          LEFT  t=0.1944  (R ~  33 m)
 *   T4  T4 Hairpin  LEFT  t=0.2028  (R ~  64 m)
 *   T5  T5          RIGHT t=0.2722  (R ~ 140 m)
 *   T6  T6 Hairpin  RIGHT t=0.3194  (R ~  24 m)
 *   T7  T7          LEFT  t=0.3944  (R ~ 119 m)
 *   T8  T8 Chicane  RIGHT t=0.4528  (R ~  81 m)
 *   T9  T9          LEFT  t=0.4944  (R ~  34 m)
 *   T10 T10         LEFT  t=0.5167  (R ~  47 m)
 *   T11 T11         LEFT  t=0.6028  (R ~  30 m)
 *   T12 T12         RIGHT t=0.6194  (R ~  38 m)
 *   T13 T13 Sweep   RIGHT t=0.6500  (R ~  79 m)
 *   T14 T14 Hairpin RIGHT t=0.9083  (R ~  20 m)
 *   T15 T15         RIGHT t=0.9111  (R ~  28 m)
 *   T16 T16         LEFT  t=0.9750  (R ~  44 m)
 */
function shanghaiHalfWidthTarget(t: number): number {
  const tt = ((t % 1) + 1) % 1;
  const inZone = (a: number, b: number) => (a <= b ? tt >= a && tt <= b : tt >= a || tt <= b);
  if (inZone(0.987, 0.115)) return 8.0; // main straight 16 m (17 m asphalt measured on satellite)
  if (inZone(0.117, 0.181)) return 7.5; // T1-T2 15 m
  if (inZone(0.899, 0.926)) return 10.0; // T14-T15 20 m (widest section)
  if (inZone(0.375, 0.523)) return 6.6; // T7-T10 13.2 m (narrowest section)
  return SHANGHAI_HALF_WIDTH;
}

export function buildShanghaiTrackProfile(): ShanghaiTrackProfile {
  // 1:1 centreline: 720 control points. y = official circuit elevation (+4.50..+11.24 m).
  const rawPoints = [
    new THREE.Vector3(240.40, 8.13, 295.89), new THREE.Vector3(233.09, 8.11, 297.73), new THREE.Vector3(225.70, 8.09, 299.58),
    new THREE.Vector3(218.32, 8.07, 301.42), new THREE.Vector3(211.03, 8.04, 303.23), new THREE.Vector3(203.66, 8.02, 305.04),
    new THREE.Vector3(195.82, 7.99, 306.94), new THREE.Vector3(189.00, 7.97, 308.57), new THREE.Vector3(181.62, 7.94, 310.32),
    new THREE.Vector3(174.25, 7.91, 312.05), new THREE.Vector3(166.88, 7.88, 313.77), new THREE.Vector3(159.50, 7.85, 315.47),
    new THREE.Vector3(152.12, 7.82, 317.17), new THREE.Vector3(144.74, 7.79, 318.86), new THREE.Vector3(137.36, 7.76, 320.55),
    new THREE.Vector3(129.97, 7.73, 322.24), new THREE.Vector3(122.60, 7.70, 323.94), new THREE.Vector3(115.22, 7.67, 325.65),
    new THREE.Vector3(107.87, 7.64, 327.37), new THREE.Vector3(100.50, 7.61, 329.10), new THREE.Vector3(93.14, 7.59, 330.83),
    new THREE.Vector3(85.76, 7.56, 332.56), new THREE.Vector3(78.42, 7.54, 334.28), new THREE.Vector3(71.04, 7.51, 336.00),
    new THREE.Vector3(63.69, 7.49, 337.72), new THREE.Vector3(56.35, 7.47, 339.44), new THREE.Vector3(48.97, 7.46, 341.16),
    new THREE.Vector3(41.55, 7.44, 342.90), new THREE.Vector3(34.19, 7.43, 344.62), new THREE.Vector3(26.83, 7.42, 346.34),
    new THREE.Vector3(19.42, 7.41, 348.07), new THREE.Vector3(12.06, 7.40, 349.79), new THREE.Vector3(4.69, 7.40, 351.51),
    new THREE.Vector3(-2.71, 7.40, 353.24), new THREE.Vector3(-10.07, 7.38, 354.96), new THREE.Vector3(-17.46, 7.34, 356.69),
    new THREE.Vector3(-24.83, 7.30, 358.41), new THREE.Vector3(-32.21, 7.24, 360.14), new THREE.Vector3(-39.59, 7.19, 361.86),
    new THREE.Vector3(-46.96, 7.13, 363.58), new THREE.Vector3(-54.36, 7.08, 365.31), new THREE.Vector3(-61.71, 7.04, 367.03),
    new THREE.Vector3(-69.09, 7.01, 368.76), new THREE.Vector3(-76.51, 7.00, 370.49), new THREE.Vector3(-83.77, 7.00, 372.19),
    new THREE.Vector3(-91.16, 7.01, 373.91), new THREE.Vector3(-98.51, 7.02, 375.63), new THREE.Vector3(-105.90, 7.04, 377.36),
    new THREE.Vector3(-113.29, 7.06, 379.09), new THREE.Vector3(-120.65, 7.09, 380.81), new THREE.Vector3(-128.03, 7.12, 382.54),
    new THREE.Vector3(-135.41, 7.15, 384.26), new THREE.Vector3(-142.79, 7.19, 385.99), new THREE.Vector3(-150.17, 7.23, 387.72),
    new THREE.Vector3(-157.53, 7.27, 389.44), new THREE.Vector3(-164.93, 7.32, 391.17), new THREE.Vector3(-172.30, 7.37, 392.89),
    new THREE.Vector3(-179.64, 7.42, 394.61), new THREE.Vector3(-187.06, 7.47, 396.34), new THREE.Vector3(-194.45, 7.53, 398.07),
    new THREE.Vector3(-201.81, 7.58, 399.79), new THREE.Vector3(-209.15, 7.64, 401.51), new THREE.Vector3(-216.53, 7.70, 403.23),
    new THREE.Vector3(-223.92, 7.76, 404.95), new THREE.Vector3(-231.28, 7.82, 406.67), new THREE.Vector3(-238.64, 7.87, 408.38),
    new THREE.Vector3(-246.00, 7.93, 410.08), new THREE.Vector3(-253.37, 7.99, 411.78), new THREE.Vector3(-260.74, 8.05, 413.49),
    new THREE.Vector3(-268.00, 8.10, 415.17), new THREE.Vector3(-275.40, 8.16, 416.89), new THREE.Vector3(-282.79, 8.21, 418.61),
    new THREE.Vector3(-290.18, 8.26, 420.33), new THREE.Vector3(-297.57, 8.31, 422.05), new THREE.Vector3(-304.97, 8.35, 423.78),
    new THREE.Vector3(-312.36, 8.39, 425.50), new THREE.Vector3(-319.74, 8.43, 427.22), new THREE.Vector3(-327.12, 8.47, 428.94),
    new THREE.Vector3(-334.52, 8.50, 430.66), new THREE.Vector3(-341.91, 8.53, 432.37), new THREE.Vector3(-349.28, 8.55, 434.08),
    new THREE.Vector3(-356.65, 8.57, 435.79), new THREE.Vector3(-364.03, 8.59, 437.49), new THREE.Vector3(-371.46, 8.60, 439.19),
    new THREE.Vector3(-378.89, 8.60, 440.88), new THREE.Vector3(-386.15, 8.60, 442.51), new THREE.Vector3(-393.57, 8.61, 443.94),
    new THREE.Vector3(-401.11, 8.63, 444.69), new THREE.Vector3(-408.67, 8.66, 444.76), new THREE.Vector3(-416.19, 8.70, 443.93),
    new THREE.Vector3(-423.66, 8.74, 442.70), new THREE.Vector3(-431.05, 8.79, 441.08), new THREE.Vector3(-438.32, 8.84, 438.97),
    new THREE.Vector3(-445.35, 8.90, 436.17), new THREE.Vector3(-452.06, 8.97, 432.67), new THREE.Vector3(-458.70, 9.04, 429.04),
    new THREE.Vector3(-464.91, 9.11, 424.71), new THREE.Vector3(-470.96, 9.19, 420.15), new THREE.Vector3(-476.69, 9.27, 415.22),
    new THREE.Vector3(-481.87, 9.36, 409.70), new THREE.Vector3(-486.50, 9.44, 403.71), new THREE.Vector3(-490.54, 9.53, 397.32),
    new THREE.Vector3(-494.06, 9.63, 390.62), new THREE.Vector3(-497.07, 9.72, 383.67), new THREE.Vector3(-499.36, 9.81, 376.46),
    new THREE.Vector3(-500.99, 9.91, 369.06), new THREE.Vector3(-502.06, 10.00, 361.57), new THREE.Vector3(-502.52, 10.10, 354.02),
    new THREE.Vector3(-502.37, 10.19, 346.45), new THREE.Vector3(-501.63, 10.28, 338.92), new THREE.Vector3(-500.36, 10.37, 331.46),
    new THREE.Vector3(-498.35, 10.46, 324.16), new THREE.Vector3(-495.45, 10.55, 317.17), new THREE.Vector3(-491.70, 10.63, 310.60),
    new THREE.Vector3(-487.23, 10.71, 304.50), new THREE.Vector3(-481.86, 10.79, 299.18), new THREE.Vector3(-475.77, 10.86, 294.68),
    new THREE.Vector3(-469.17, 10.92, 291.00), new THREE.Vector3(-462.10, 10.99, 288.29), new THREE.Vector3(-454.76, 11.04, 286.47),
    new THREE.Vector3(-447.24, 11.09, 285.62), new THREE.Vector3(-439.68, 11.14, 285.66), new THREE.Vector3(-432.21, 11.17, 286.85),
    new THREE.Vector3(-425.02, 11.20, 289.19), new THREE.Vector3(-418.30, 11.22, 292.68), new THREE.Vector3(-412.48, 11.24, 297.48),
    new THREE.Vector3(-407.99, 11.24, 303.55), new THREE.Vector3(-405.40, 11.24, 310.65), new THREE.Vector3(-404.36, 11.23, 318.12),
    new THREE.Vector3(-405.51, 11.21, 325.58), new THREE.Vector3(-407.90, 11.20, 332.75), new THREE.Vector3(-410.69, 11.17, 339.80),
    new THREE.Vector3(-413.30, 11.15, 346.90), new THREE.Vector3(-415.58, 11.12, 354.11), new THREE.Vector3(-415.92, 11.08, 361.65),
    new THREE.Vector3(-414.73, 11.04, 369.12), new THREE.Vector3(-412.09, 11.00, 376.19), new THREE.Vector3(-407.65, 10.96, 382.30),
    new THREE.Vector3(-401.90, 10.92, 387.18), new THREE.Vector3(-395.10, 10.87, 390.49), new THREE.Vector3(-387.88, 10.83, 392.76),
    new THREE.Vector3(-380.35, 10.78, 393.33), new THREE.Vector3(-373.00, 10.73, 391.59), new THREE.Vector3(-366.14, 10.68, 388.43),
    new THREE.Vector3(-360.39, 10.63, 383.57), new THREE.Vector3(-355.68, 10.59, 377.64), new THREE.Vector3(-351.48, 10.54, 371.35),
    new THREE.Vector3(-347.71, 10.50, 364.78), new THREE.Vector3(-344.46, 10.45, 357.95), new THREE.Vector3(-341.81, 10.41, 350.86),
    new THREE.Vector3(-339.92, 10.37, 343.53), new THREE.Vector3(-338.20, 10.34, 336.16), new THREE.Vector3(-337.05, 10.31, 328.68),
    new THREE.Vector3(-336.55, 10.28, 321.12), new THREE.Vector3(-336.91, 10.25, 313.57), new THREE.Vector3(-338.11, 10.23, 306.10),
    new THREE.Vector3(-340.04, 10.22, 298.78), new THREE.Vector3(-342.80, 10.21, 291.73), new THREE.Vector3(-346.31, 10.20, 285.04),
    new THREE.Vector3(-350.77, 10.20, 278.92), new THREE.Vector3(-355.61, 10.19, 273.12), new THREE.Vector3(-360.57, 10.18, 267.40),
    new THREE.Vector3(-365.44, 10.17, 261.75), new THREE.Vector3(-370.38, 10.15, 256.00), new THREE.Vector3(-375.33, 10.13, 250.25),
    new THREE.Vector3(-380.28, 10.10, 244.51), new THREE.Vector3(-385.24, 10.08, 238.77), new THREE.Vector3(-390.22, 10.04, 233.01),
    new THREE.Vector3(-395.18, 10.01, 227.27), new THREE.Vector3(-400.12, 9.97, 221.56), new THREE.Vector3(-405.08, 9.93, 215.83),
    new THREE.Vector3(-410.06, 9.89, 210.10), new THREE.Vector3(-415.02, 9.85, 204.38), new THREE.Vector3(-419.99, 9.81, 198.66),
    new THREE.Vector3(-424.96, 9.76, 192.94), new THREE.Vector3(-429.93, 9.72, 187.23), new THREE.Vector3(-434.92, 9.67, 181.50),
    new THREE.Vector3(-439.91, 9.62, 175.79), new THREE.Vector3(-444.89, 9.58, 170.10), new THREE.Vector3(-449.87, 9.53, 164.42),
    new THREE.Vector3(-454.89, 9.48, 158.70), new THREE.Vector3(-460.09, 9.44, 152.80), new THREE.Vector3(-464.87, 9.39, 147.40),
    new THREE.Vector3(-469.91, 9.35, 141.74), new THREE.Vector3(-474.96, 9.30, 136.10), new THREE.Vector3(-480.01, 9.26, 130.46),
    new THREE.Vector3(-485.08, 9.22, 124.83), new THREE.Vector3(-490.15, 9.19, 119.21), new THREE.Vector3(-495.23, 9.15, 113.58),
    new THREE.Vector3(-500.32, 9.12, 107.95), new THREE.Vector3(-505.40, 9.09, 102.33), new THREE.Vector3(-510.47, 9.07, 96.72),
    new THREE.Vector3(-515.55, 9.05, 91.08), new THREE.Vector3(-520.58, 9.03, 85.46), new THREE.Vector3(-525.59, 9.02, 79.80),
    new THREE.Vector3(-530.59, 9.01, 74.12), new THREE.Vector3(-535.28, 9.00, 68.19), new THREE.Vector3(-539.35, 9.00, 61.80),
    new THREE.Vector3(-542.71, 9.00, 55.03), new THREE.Vector3(-545.59, 8.99, 48.02), new THREE.Vector3(-548.11, 8.98, 40.89),
    new THREE.Vector3(-550.33, 8.96, 34.36), new THREE.Vector3(-552.98, 8.94, 26.77), new THREE.Vector3(-555.47, 8.92, 19.68),
    new THREE.Vector3(-558.02, 8.90, 12.45), new THREE.Vector3(-560.56, 8.87, 5.25), new THREE.Vector3(-563.06, 8.84, -1.83),
    new THREE.Vector3(-565.62, 8.81, -9.10), new THREE.Vector3(-568.11, 8.78, -16.15), new THREE.Vector3(-570.67, 8.75, -23.38),
    new THREE.Vector3(-573.17, 8.71, -30.48), new THREE.Vector3(-575.70, 8.68, -37.66), new THREE.Vector3(-578.22, 8.64, -44.80),
    new THREE.Vector3(-580.73, 8.60, -51.96), new THREE.Vector3(-583.25, 8.57, -59.13), new THREE.Vector3(-585.76, 8.53, -66.28),
    new THREE.Vector3(-588.28, 8.50, -73.44), new THREE.Vector3(-590.78, 8.46, -80.61), new THREE.Vector3(-593.28, 8.43, -87.75),
    new THREE.Vector3(-595.79, 8.40, -94.95), new THREE.Vector3(-598.26, 8.37, -102.08), new THREE.Vector3(-600.76, 8.34, -109.29),
    new THREE.Vector3(-603.23, 8.31, -116.47), new THREE.Vector3(-605.66, 8.28, -123.57), new THREE.Vector3(-608.14, 8.26, -130.90),
    new THREE.Vector3(-610.54, 8.24, -138.10), new THREE.Vector3(-612.87, 8.23, -145.36), new THREE.Vector3(-614.78, 8.21, -152.33),
    new THREE.Vector3(-615.12, 8.21, -159.87), new THREE.Vector3(-612.56, 8.20, -166.91), new THREE.Vector3(-607.26, 8.20, -172.24),
    new THREE.Vector3(-600.30, 8.19, -175.07), new THREE.Vector3(-592.77, 8.18, -175.02), new THREE.Vector3(-585.75, 8.16, -172.27),
    new THREE.Vector3(-579.01, 8.14, -168.81), new THREE.Vector3(-572.54, 8.11, -164.88), new THREE.Vector3(-566.35, 8.08, -160.54),
    new THREE.Vector3(-560.31, 8.05, -155.96), new THREE.Vector3(-554.36, 8.01, -151.27), new THREE.Vector3(-548.48, 7.96, -146.51),
    new THREE.Vector3(-542.72, 7.92, -141.60), new THREE.Vector3(-537.13, 7.87, -136.49), new THREE.Vector3(-531.76, 7.82, -131.16),
    new THREE.Vector3(-526.59, 7.77, -125.63), new THREE.Vector3(-521.57, 7.72, -119.96), new THREE.Vector3(-516.75, 7.67, -114.12),
    new THREE.Vector3(-512.14, 7.62, -108.11), new THREE.Vector3(-507.67, 7.57, -102.00), new THREE.Vector3(-503.36, 7.52, -95.78),
    new THREE.Vector3(-499.39, 7.48, -89.34), new THREE.Vector3(-495.69, 7.43, -82.74), new THREE.Vector3(-491.99, 7.39, -76.13),
    new THREE.Vector3(-488.31, 7.35, -69.52), new THREE.Vector3(-484.61, 7.31, -62.91), new THREE.Vector3(-480.88, 7.28, -56.35),
    new THREE.Vector3(-477.18, 7.25, -49.89), new THREE.Vector3(-473.38, 7.23, -43.31), new THREE.Vector3(-469.56, 7.22, -36.74),
    new THREE.Vector3(-465.74, 7.20, -30.16), new THREE.Vector3(-461.91, 7.20, -23.58), new THREE.Vector3(-458.10, 7.20, -17.05),
    new THREE.Vector3(-454.28, 7.19, -10.51), new THREE.Vector3(-450.45, 7.18, -3.96), new THREE.Vector3(-446.63, 7.16, 2.59),
    new THREE.Vector3(-442.79, 7.13, 9.13), new THREE.Vector3(-438.96, 7.11, 15.69), new THREE.Vector3(-435.13, 7.07, 22.22),
    new THREE.Vector3(-431.32, 7.04, 28.72), new THREE.Vector3(-427.47, 7.00, 35.29), new THREE.Vector3(-423.61, 6.97, 41.86),
    new THREE.Vector3(-419.77, 6.93, 48.40), new THREE.Vector3(-415.98, 6.89, 54.86), new THREE.Vector3(-412.16, 6.85, 61.37),
    new THREE.Vector3(-408.25, 6.81, 67.84), new THREE.Vector3(-403.80, 6.78, 73.97), new THREE.Vector3(-399.29, 6.74, 80.05),
    new THREE.Vector3(-394.49, 6.71, 85.90), new THREE.Vector3(-389.26, 6.68, 91.37), new THREE.Vector3(-383.51, 6.65, 96.29),
    new THREE.Vector3(-377.49, 6.63, 100.88), new THREE.Vector3(-371.24, 6.62, 105.15), new THREE.Vector3(-364.85, 6.61, 109.21),
    new THREE.Vector3(-358.34, 6.60, 113.09), new THREE.Vector3(-351.56, 6.60, 116.43), new THREE.Vector3(-344.41, 6.60, 118.92),
    new THREE.Vector3(-337.17, 6.59, 121.12), new THREE.Vector3(-329.83, 6.59, 122.98), new THREE.Vector3(-322.38, 6.58, 124.31),
    new THREE.Vector3(-314.86, 6.57, 125.21), new THREE.Vector3(-307.31, 6.56, 125.69), new THREE.Vector3(-299.74, 6.54, 125.80),
    new THREE.Vector3(-292.17, 6.53, 125.76), new THREE.Vector3(-284.64, 6.51, 124.97), new THREE.Vector3(-277.22, 6.49, 123.50),
    new THREE.Vector3(-269.86, 6.48, 121.70), new THREE.Vector3(-262.61, 6.46, 119.54), new THREE.Vector3(-255.50, 6.44, 116.95),
    new THREE.Vector3(-248.55, 6.42, 113.95), new THREE.Vector3(-241.91, 6.39, 110.32), new THREE.Vector3(-235.51, 6.37, 106.28),
    new THREE.Vector3(-229.21, 6.35, 102.08), new THREE.Vector3(-223.17, 6.33, 97.52), new THREE.Vector3(-217.51, 6.30, 92.49),
    new THREE.Vector3(-212.16, 6.28, 87.14), new THREE.Vector3(-207.05, 6.25, 81.55), new THREE.Vector3(-202.20, 6.23, 75.73),
    new THREE.Vector3(-197.79, 6.21, 69.59), new THREE.Vector3(-193.76, 6.18, 63.18), new THREE.Vector3(-189.99, 6.16, 56.62),
    new THREE.Vector3(-186.65, 6.14, 49.83), new THREE.Vector3(-183.53, 6.11, 42.93), new THREE.Vector3(-180.50, 6.09, 35.99),
    new THREE.Vector3(-177.48, 6.07, 29.04), new THREE.Vector3(-174.43, 6.05, 22.10), new THREE.Vector3(-171.29, 6.03, 15.20),
    new THREE.Vector3(-168.06, 6.01, 8.38), new THREE.Vector3(-164.76, 6.00, 1.56), new THREE.Vector3(-161.42, 5.98, -5.24),
    new THREE.Vector3(-158.08, 5.96, -12.03), new THREE.Vector3(-154.83, 5.95, -18.87), new THREE.Vector3(-151.16, 5.94, -25.48),
    new THREE.Vector3(-146.91, 5.93, -31.74), new THREE.Vector3(-142.28, 5.92, -37.73), new THREE.Vector3(-137.06, 5.91, -43.21),
    new THREE.Vector3(-131.32, 5.90, -48.14), new THREE.Vector3(-125.14, 5.90, -52.51), new THREE.Vector3(-118.62, 5.90, -56.35),
    new THREE.Vector3(-111.78, 5.90, -59.60), new THREE.Vector3(-104.59, 5.89, -61.96), new THREE.Vector3(-97.26, 5.89, -63.84),
    new THREE.Vector3(-89.79, 5.88, -65.06), new THREE.Vector3(-82.24, 5.86, -65.52), new THREE.Vector3(-74.68, 5.84, -65.22),
    new THREE.Vector3(-67.16, 5.83, -64.34), new THREE.Vector3(-59.71, 5.80, -63.00), new THREE.Vector3(-52.51, 5.78, -60.70),
    new THREE.Vector3(-45.54, 5.76, -57.73), new THREE.Vector3(-38.76, 5.73, -54.37), new THREE.Vector3(-32.40, 5.70, -50.28),
    new THREE.Vector3(-26.42, 5.67, -45.63), new THREE.Vector3(-20.91, 5.64, -40.44), new THREE.Vector3(-15.84, 5.61, -34.83),
    new THREE.Vector3(-11.07, 5.58, -28.94), new THREE.Vector3(-6.97, 5.55, -22.59), new THREE.Vector3(-3.67, 5.52, -15.89),
    new THREE.Vector3(-0.32, 5.49, -9.04), new THREE.Vector3(2.97, 5.46, -2.21), new THREE.Vector3(6.25, 5.43, 4.65),
    new THREE.Vector3(9.50, 5.40, 11.49), new THREE.Vector3(12.76, 5.37, 18.33), new THREE.Vector3(16.02, 5.35, 25.19),
    new THREE.Vector3(19.29, 5.32, 32.05), new THREE.Vector3(22.56, 5.30, 38.89), new THREE.Vector3(25.81, 5.28, 45.65),
    new THREE.Vector3(29.94, 5.26, 51.97), new THREE.Vector3(35.44, 5.24, 57.16), new THREE.Vector3(42.27, 5.23, 60.31),
    new THREE.Vector3(49.70, 5.22, 61.71), new THREE.Vector3(57.23, 5.21, 61.20), new THREE.Vector3(64.38, 5.20, 58.80),
    new THREE.Vector3(70.87, 5.20, 54.90), new THREE.Vector3(76.37, 5.20, 49.91), new THREE.Vector3(81.30, 5.20, 44.05),
    new THREE.Vector3(86.06, 5.19, 38.13), new THREE.Vector3(90.75, 5.19, 32.19), new THREE.Vector3(95.42, 5.18, 26.21),
    new THREE.Vector3(100.06, 5.17, 20.22), new THREE.Vector3(104.69, 5.16, 14.19), new THREE.Vector3(109.28, 5.15, 8.16),
    new THREE.Vector3(113.76, 5.14, 2.11), new THREE.Vector3(117.75, 5.13, -4.31), new THREE.Vector3(120.15, 5.12, -11.45),
    new THREE.Vector3(120.66, 5.11, -19.00), new THREE.Vector3(119.28, 5.09, -26.42), new THREE.Vector3(116.76, 5.08, -33.55),
    new THREE.Vector3(113.18, 5.06, -40.21), new THREE.Vector3(109.08, 5.05, -46.57), new THREE.Vector3(105.02, 5.03, -52.87),
    new THREE.Vector3(100.97, 5.01, -59.33), new THREE.Vector3(96.94, 4.99, -65.75), new THREE.Vector3(92.90, 4.98, -72.17),
    new THREE.Vector3(88.88, 4.96, -78.58), new THREE.Vector3(84.85, 4.94, -85.00), new THREE.Vector3(80.83, 4.93, -91.42),
    new THREE.Vector3(76.82, 4.91, -97.85), new THREE.Vector3(72.82, 4.89, -104.28), new THREE.Vector3(68.83, 4.87, -110.72),
    new THREE.Vector3(64.88, 4.86, -117.15), new THREE.Vector3(60.92, 4.84, -123.61), new THREE.Vector3(56.99, 4.83, -130.08),
    new THREE.Vector3(53.05, 4.81, -136.55), new THREE.Vector3(49.13, 4.80, -143.03), new THREE.Vector3(45.21, 4.78, -149.51),
    new THREE.Vector3(41.30, 4.77, -155.99), new THREE.Vector3(37.38, 4.76, -162.48), new THREE.Vector3(33.46, 4.75, -168.96),
    new THREE.Vector3(29.55, 4.74, -175.43), new THREE.Vector3(25.63, 4.73, -181.90), new THREE.Vector3(21.70, 4.72, -188.37),
    new THREE.Vector3(17.77, 4.71, -194.85), new THREE.Vector3(13.84, 4.71, -201.33), new THREE.Vector3(9.91, 4.70, -207.81),
    new THREE.Vector3(5.99, 4.70, -214.27), new THREE.Vector3(2.11, 4.70, -220.66), new THREE.Vector3(-1.87, 4.70, -227.16),
    new THREE.Vector3(-5.81, 4.70, -233.59), new THREE.Vector3(-9.79, 4.70, -240.09), new THREE.Vector3(-13.75, 4.69, -246.54),
    new THREE.Vector3(-17.71, 4.69, -253.00), new THREE.Vector3(-21.67, 4.68, -259.47), new THREE.Vector3(-25.63, 4.68, -265.93),
    new THREE.Vector3(-29.59, 4.67, -272.38), new THREE.Vector3(-33.56, 4.66, -278.86), new THREE.Vector3(-37.53, 4.65, -285.33),
    new THREE.Vector3(-41.47, 4.64, -291.76), new THREE.Vector3(-45.42, 4.63, -298.20), new THREE.Vector3(-49.37, 4.63, -304.65),
    new THREE.Vector3(-53.33, 4.62, -311.10), new THREE.Vector3(-57.28, 4.61, -317.55), new THREE.Vector3(-61.23, 4.60, -324.00),
    new THREE.Vector3(-65.19, 4.59, -330.46), new THREE.Vector3(-69.11, 4.58, -336.88), new THREE.Vector3(-73.02, 4.57, -343.37),
    new THREE.Vector3(-76.92, 4.56, -349.88), new THREE.Vector3(-80.82, 4.55, -356.39), new THREE.Vector3(-84.71, 4.54, -362.90),
    new THREE.Vector3(-88.60, 4.53, -369.40), new THREE.Vector3(-92.49, 4.53, -375.90), new THREE.Vector3(-96.40, 4.52, -382.39),
    new THREE.Vector3(-100.33, 4.51, -388.87), new THREE.Vector3(-104.31, 4.51, -395.35), new THREE.Vector3(-108.33, 4.51, -401.80),
    new THREE.Vector3(-112.43, 4.50, -408.16), new THREE.Vector3(-116.80, 4.50, -414.25), new THREE.Vector3(-122.44, 4.50, -419.24),
    new THREE.Vector3(-129.74, 4.50, -420.79), new THREE.Vector3(-137.12, 4.51, -419.29), new THREE.Vector3(-143.47, 4.52, -415.24),
    new THREE.Vector3(-148.84, 4.53, -409.90), new THREE.Vector3(-153.59, 4.55, -404.01), new THREE.Vector3(-157.94, 4.56, -397.82),
    new THREE.Vector3(-161.90, 4.58, -391.38), new THREE.Vector3(-167.10, 4.61, -385.91), new THREE.Vector3(-173.25, 4.63, -381.53),
    new THREE.Vector3(-180.10, 4.66, -378.31), new THREE.Vector3(-187.48, 4.68, -376.80), new THREE.Vector3(-195.04, 4.71, -377.08),
    new THREE.Vector3(-202.36, 4.73, -378.91), new THREE.Vector3(-208.91, 4.76, -382.68), new THREE.Vector3(-214.93, 4.78, -387.27),
    new THREE.Vector3(-220.41, 4.81, -392.49), new THREE.Vector3(-225.19, 4.83, -398.36), new THREE.Vector3(-229.73, 4.85, -404.42),
    new THREE.Vector3(-233.70, 4.86, -410.86), new THREE.Vector3(-236.98, 4.88, -417.68), new THREE.Vector3(-239.51, 4.89, -424.81),
    new THREE.Vector3(-241.34, 4.90, -432.16), new THREE.Vector3(-242.65, 4.90, -439.60), new THREE.Vector3(-243.36, 4.90, -447.14),
    new THREE.Vector3(-243.83, 4.91, -454.69), new THREE.Vector3(-243.50, 4.91, -462.25), new THREE.Vector3(-242.34, 4.92, -469.73),
    new THREE.Vector3(-240.60, 4.94, -477.10), new THREE.Vector3(-238.17, 4.95, -484.26), new THREE.Vector3(-234.85, 4.97, -491.06),
    new THREE.Vector3(-231.09, 4.99, -497.63), new THREE.Vector3(-226.84, 5.01, -503.90), new THREE.Vector3(-221.88, 5.04, -509.60),
    new THREE.Vector3(-216.45, 5.06, -514.88), new THREE.Vector3(-210.59, 5.09, -519.66), new THREE.Vector3(-204.10, 5.12, -523.55),
    new THREE.Vector3(-197.25, 5.15, -526.78), new THREE.Vector3(-190.22, 5.18, -529.59), new THREE.Vector3(-183.02, 5.21, -531.92),
    new THREE.Vector3(-175.65, 5.24, -533.65), new THREE.Vector3(-168.17, 5.27, -534.82), new THREE.Vector3(-160.63, 5.30, -535.42),
    new THREE.Vector3(-153.07, 5.33, -535.65), new THREE.Vector3(-145.50, 5.36, -535.55), new THREE.Vector3(-137.95, 5.38, -535.03),
    new THREE.Vector3(-130.45, 5.41, -533.97), new THREE.Vector3(-123.07, 5.44, -532.30), new THREE.Vector3(-115.77, 5.46, -530.31),
    new THREE.Vector3(-108.50, 5.49, -528.17), new THREE.Vector3(-101.41, 5.51, -525.52), new THREE.Vector3(-94.76, 5.53, -521.92),
    new THREE.Vector3(-88.41, 5.55, -517.81), new THREE.Vector3(-82.09, 5.56, -513.64), new THREE.Vector3(-75.95, 5.58, -509.20),
    new THREE.Vector3(-70.21, 5.59, -504.27), new THREE.Vector3(-64.84, 5.59, -498.93), new THREE.Vector3(-59.84, 5.60, -493.26),
    new THREE.Vector3(-55.14, 5.60, -487.32), new THREE.Vector3(-50.56, 5.60, -481.30), new THREE.Vector3(-46.27, 5.60, -475.28),
    new THREE.Vector3(-41.90, 5.61, -468.96), new THREE.Vector3(-37.69, 5.61, -462.76), new THREE.Vector3(-33.51, 5.61, -456.56),
    new THREE.Vector3(-29.21, 5.62, -450.15), new THREE.Vector3(-25.06, 5.62, -443.93), new THREE.Vector3(-20.82, 5.63, -437.57),
    new THREE.Vector3(-16.65, 5.64, -431.29), new THREE.Vector3(-12.43, 5.65, -424.93), new THREE.Vector3(-8.27, 5.66, -418.65),
    new THREE.Vector3(-4.04, 5.67, -412.26), new THREE.Vector3(0.09, 5.68, -406.00), new THREE.Vector3(4.31, 5.69, -399.61),
    new THREE.Vector3(8.46, 5.70, -393.33), new THREE.Vector3(12.64, 5.71, -386.99), new THREE.Vector3(16.82, 5.72, -380.66),
    new THREE.Vector3(20.98, 5.74, -374.34), new THREE.Vector3(25.16, 5.75, -368.00), new THREE.Vector3(29.33, 5.76, -361.67),
    new THREE.Vector3(33.49, 5.78, -355.34), new THREE.Vector3(37.67, 5.79, -349.00), new THREE.Vector3(41.83, 5.81, -342.67),
    new THREE.Vector3(45.98, 5.82, -336.36), new THREE.Vector3(50.18, 5.84, -329.99), new THREE.Vector3(54.32, 5.85, -323.71),
    new THREE.Vector3(58.52, 5.87, -317.32), new THREE.Vector3(62.67, 5.89, -311.02), new THREE.Vector3(66.85, 5.90, -304.67),
    new THREE.Vector3(71.03, 5.92, -298.34), new THREE.Vector3(75.19, 5.94, -292.02), new THREE.Vector3(79.38, 5.95, -285.67),
    new THREE.Vector3(83.72, 5.97, -279.12), new THREE.Vector3(87.84, 5.99, -272.90), new THREE.Vector3(91.85, 6.01, -266.84),
    new THREE.Vector3(96.03, 6.02, -260.53), new THREE.Vector3(100.21, 6.04, -254.22), new THREE.Vector3(104.39, 6.06, -247.91),
    new THREE.Vector3(108.57, 6.07, -241.60), new THREE.Vector3(112.75, 6.09, -235.29), new THREE.Vector3(116.93, 6.11, -228.98),
    new THREE.Vector3(121.11, 6.12, -222.67), new THREE.Vector3(125.29, 6.14, -216.36), new THREE.Vector3(129.47, 6.16, -210.05),
    new THREE.Vector3(133.65, 6.17, -203.74), new THREE.Vector3(137.83, 6.19, -197.43), new THREE.Vector3(142.01, 6.20, -191.12),
    new THREE.Vector3(146.19, 6.22, -184.81), new THREE.Vector3(150.42, 6.23, -178.43), new THREE.Vector3(154.55, 6.25, -172.19),
    new THREE.Vector3(158.73, 6.26, -165.88), new THREE.Vector3(162.91, 6.27, -159.56), new THREE.Vector3(167.09, 6.29, -153.25),
    new THREE.Vector3(171.27, 6.30, -146.94), new THREE.Vector3(175.46, 6.31, -140.62), new THREE.Vector3(179.64, 6.32, -134.30),
    new THREE.Vector3(183.82, 6.33, -127.99), new THREE.Vector3(188.00, 6.34, -121.69), new THREE.Vector3(192.19, 6.35, -115.36),
    new THREE.Vector3(196.38, 6.36, -109.05), new THREE.Vector3(200.55, 6.37, -102.75), new THREE.Vector3(204.74, 6.37, -96.44),
    new THREE.Vector3(208.93, 6.38, -90.14), new THREE.Vector3(213.12, 6.39, -83.85), new THREE.Vector3(217.31, 6.39, -77.55),
    new THREE.Vector3(221.51, 6.39, -71.26), new THREE.Vector3(225.37, 6.40, -65.45), new THREE.Vector3(229.86, 6.40, -58.71),
    new THREE.Vector3(234.06, 6.40, -52.40), new THREE.Vector3(238.26, 6.40, -46.10), new THREE.Vector3(242.46, 6.40, -39.79),
    new THREE.Vector3(246.67, 6.40, -33.46), new THREE.Vector3(250.88, 6.41, -27.14), new THREE.Vector3(255.07, 6.41, -20.84),
    new THREE.Vector3(259.27, 6.42, -14.53), new THREE.Vector3(263.48, 6.43, -8.21), new THREE.Vector3(267.67, 6.44, -1.92),
    new THREE.Vector3(271.87, 6.45, 4.40), new THREE.Vector3(276.08, 6.46, 10.73), new THREE.Vector3(280.29, 6.47, 17.04),
    new THREE.Vector3(284.48, 6.48, 23.34), new THREE.Vector3(288.67, 6.50, 29.63), new THREE.Vector3(292.87, 6.51, 35.94),
    new THREE.Vector3(297.10, 6.53, 42.30), new THREE.Vector3(301.23, 6.54, 48.51), new THREE.Vector3(305.42, 6.56, 54.80),
    new THREE.Vector3(309.56, 6.57, 61.02), new THREE.Vector3(313.76, 6.59, 67.36), new THREE.Vector3(317.96, 6.61, 73.69),
    new THREE.Vector3(322.15, 6.63, 80.03), new THREE.Vector3(326.32, 6.65, 86.33), new THREE.Vector3(330.50, 6.67, 92.64),
    new THREE.Vector3(334.68, 6.69, 98.96), new THREE.Vector3(338.87, 6.71, 105.28), new THREE.Vector3(343.05, 6.73, 111.60),
    new THREE.Vector3(347.23, 6.75, 117.91), new THREE.Vector3(351.41, 6.77, 124.23), new THREE.Vector3(355.59, 6.79, 130.55),
    new THREE.Vector3(359.77, 6.81, 136.87), new THREE.Vector3(363.96, 6.83, 143.19), new THREE.Vector3(368.07, 6.85, 149.40),
    new THREE.Vector3(372.31, 6.87, 155.81), new THREE.Vector3(376.48, 6.90, 162.12), new THREE.Vector3(380.66, 6.92, 168.43),
    new THREE.Vector3(384.83, 6.94, 174.74), new THREE.Vector3(389.01, 6.95, 181.05), new THREE.Vector3(393.18, 6.97, 187.37),
    new THREE.Vector3(397.35, 6.99, 193.68), new THREE.Vector3(401.53, 7.01, 199.99), new THREE.Vector3(405.70, 7.03, 206.30),
    new THREE.Vector3(409.88, 7.05, 212.62), new THREE.Vector3(414.06, 7.06, 218.93), new THREE.Vector3(418.25, 7.08, 225.25),
    new THREE.Vector3(422.42, 7.09, 231.56), new THREE.Vector3(426.60, 7.11, 237.85), new THREE.Vector3(430.78, 7.12, 244.15),
    new THREE.Vector3(434.96, 7.13, 250.46), new THREE.Vector3(438.85, 7.15, 256.33), new THREE.Vector3(443.06, 7.16, 262.65),
    new THREE.Vector3(447.51, 7.17, 269.35), new THREE.Vector3(451.61, 7.17, 275.50), new THREE.Vector3(455.91, 7.18, 281.94),
    new THREE.Vector3(460.06, 7.19, 288.17), new THREE.Vector3(464.26, 7.19, 294.46), new THREE.Vector3(468.55, 7.20, 300.88),
    new THREE.Vector3(472.68, 7.20, 307.08), new THREE.Vector3(476.91, 7.20, 313.40), new THREE.Vector3(481.16, 7.20, 319.76),
    new THREE.Vector3(485.33, 7.21, 326.00), new THREE.Vector3(489.55, 7.22, 332.32), new THREE.Vector3(493.79, 7.23, 338.66),
    new THREE.Vector3(497.98, 7.24, 344.92), new THREE.Vector3(502.19, 7.26, 351.23), new THREE.Vector3(506.42, 7.28, 357.55),
    new THREE.Vector3(510.63, 7.31, 363.84), new THREE.Vector3(514.84, 7.33, 370.14), new THREE.Vector3(519.05, 7.36, 376.44),
    new THREE.Vector3(523.27, 7.39, 382.76), new THREE.Vector3(527.48, 7.42, 389.06), new THREE.Vector3(531.67, 7.46, 395.33),
    new THREE.Vector3(535.92, 7.49, 401.68), new THREE.Vector3(540.12, 7.53, 407.98), new THREE.Vector3(544.29, 7.56, 414.22),
    new THREE.Vector3(548.56, 7.60, 420.61), new THREE.Vector3(552.76, 7.63, 426.90), new THREE.Vector3(556.91, 7.67, 433.12),
    new THREE.Vector3(561.19, 7.70, 439.55), new THREE.Vector3(565.36, 7.74, 445.81), new THREE.Vector3(569.56, 7.77, 452.11),
    new THREE.Vector3(573.81, 7.80, 458.50), new THREE.Vector3(577.89, 7.83, 464.63), new THREE.Vector3(582.22, 7.86, 471.15),
    new THREE.Vector3(586.31, 7.89, 477.33), new THREE.Vector3(590.60, 7.91, 483.81), new THREE.Vector3(594.63, 7.93, 489.93),
    new THREE.Vector3(598.95, 7.95, 496.50), new THREE.Vector3(603.43, 7.97, 503.39), new THREE.Vector3(606.98, 7.98, 508.90),
    new THREE.Vector3(610.99, 7.99, 515.31), new THREE.Vector3(614.03, 8.00, 522.23), new THREE.Vector3(614.90, 8.00, 529.59),
    new THREE.Vector3(609.84, 8.00, 535.04), new THREE.Vector3(602.42, 8.01, 535.19), new THREE.Vector3(595.26, 8.02, 532.78),
    new THREE.Vector3(588.62, 8.03, 529.16), new THREE.Vector3(582.17, 8.04, 525.19), new THREE.Vector3(575.66, 8.06, 521.36),
    new THREE.Vector3(569.11, 8.08, 517.54), new THREE.Vector3(562.56, 8.10, 513.72), new THREE.Vector3(556.03, 8.13, 509.87),
    new THREE.Vector3(549.52, 8.15, 505.97), new THREE.Vector3(543.14, 8.18, 501.96), new THREE.Vector3(537.45, 8.20, 496.99),
    new THREE.Vector3(532.37, 8.23, 491.37), new THREE.Vector3(527.65, 8.26, 485.64), new THREE.Vector3(523.09, 8.28, 479.65),
    new THREE.Vector3(518.47, 8.31, 473.43), new THREE.Vector3(514.13, 8.34, 467.52), new THREE.Vector3(509.63, 8.36, 461.36),
    new THREE.Vector3(505.14, 8.39, 455.19), new THREE.Vector3(500.72, 8.41, 449.09), new THREE.Vector3(496.24, 8.43, 442.91),
    new THREE.Vector3(491.82, 8.45, 436.78), new THREE.Vector3(487.38, 8.47, 430.63), new THREE.Vector3(482.93, 8.48, 424.45),
    new THREE.Vector3(478.52, 8.49, 418.33), new THREE.Vector3(474.05, 8.50, 412.12), new THREE.Vector3(469.65, 8.50, 406.00),
    new THREE.Vector3(465.22, 8.50, 399.83), new THREE.Vector3(460.79, 8.50, 393.67), new THREE.Vector3(456.38, 8.49, 387.51),
    new THREE.Vector3(451.95, 8.49, 381.35), new THREE.Vector3(447.52, 8.48, 375.17), new THREE.Vector3(443.13, 8.48, 369.06),
    new THREE.Vector3(438.67, 8.47, 362.84), new THREE.Vector3(434.28, 8.46, 356.71), new THREE.Vector3(429.83, 8.45, 350.51),
    new THREE.Vector3(425.42, 8.44, 344.36), new THREE.Vector3(421.00, 8.42, 338.20), new THREE.Vector3(416.56, 8.41, 332.03),
    new THREE.Vector3(412.13, 8.40, 325.87), new THREE.Vector3(407.73, 8.39, 319.74), new THREE.Vector3(403.22, 8.37, 313.49),
    new THREE.Vector3(398.73, 8.36, 307.28), new THREE.Vector3(394.50, 8.34, 301.45), new THREE.Vector3(390.07, 8.33, 295.31),
    new THREE.Vector3(385.66, 8.32, 289.16), new THREE.Vector3(381.24, 8.30, 283.01), new THREE.Vector3(376.70, 8.29, 276.96),
    new THREE.Vector3(371.71, 8.28, 271.27), new THREE.Vector3(365.56, 8.27, 266.99), new THREE.Vector3(358.06, 8.25, 266.91),
    new THREE.Vector3(351.04, 8.24, 268.23), new THREE.Vector3(343.36, 8.23, 270.03), new THREE.Vector3(335.97, 8.23, 271.83),
    new THREE.Vector3(328.66, 8.22, 273.64), new THREE.Vector3(321.33, 8.21, 275.47), new THREE.Vector3(313.94, 8.21, 277.32),
    new THREE.Vector3(306.54, 8.20, 279.19), new THREE.Vector3(299.25, 8.20, 281.03), new THREE.Vector3(291.87, 8.20, 282.89),
    new THREE.Vector3(284.52, 8.20, 284.75), new THREE.Vector3(277.18, 8.19, 286.61), new THREE.Vector3(269.82, 8.19, 288.47),
    new THREE.Vector3(262.47, 8.17, 290.33), new THREE.Vector3(255.12, 8.16, 292.18), new THREE.Vector3(247.78, 8.15, 294.04),
  ];

  const rawCurve = new THREE.CatmullRomCurve3(rawPoints, true, 'catmullrom', 0.35);
  rawCurve.arcLengthDivisions = 1600;
  rawCurve.updateArcLengths();
  const scaledPoints = smoothClosedCenterline(rawCurve, SHANGHAI_TRACK_LENGTH_M, 2, 720, 1.0);
  const curve = new THREE.CatmullRomCurve3(scaledPoints, true, 'centripetal');
  curve.arcLengthDivisions = 1600;
  curve.updateArcLengths();
  const length = curve.getLength();

  const N = SHANGHAI_SPEED_BINS;
  const ds = length / N;
  const speedProfile = new Float32Array(N);
  const rawCurvature = new Float32Array(N);
  const curvatureProfile = new Float32Array(N);
  const racingLineProfile = new Float32Array(N);
  const t1 = new THREE.Vector3();
  const t2 = new THREE.Vector3();

  const smoothCircular = (src: Float32Array, passes: number) => {
    let a = new Float32Array(src);
    let b = new Float32Array(N);
    for (let p = 0; p < passes; p++) {
      for (let i = 0; i < N; i++) {
        b[i] = a[(i - 1 + N) % N] * 0.25 + a[i] * 0.5 + a[(i + 1) % N] * 0.25;
      }
      const tmpA = a;
      a = b;
      b = tmpA;
    }
    return a;
  };

  // ---- Variable track width profile (official 13-15 m, 20 m at T14/T15)
  const halfWidthTarget = new Float32Array(N);
  for (let i = 0; i < N; i++) halfWidthTarget[i] = shanghaiHalfWidthTarget((i + 0.5) / N);
  const halfWidthProfile = smoothCircular(halfWidthTarget, 14);

  // Curvature sign convention (Three.js right-handed, up = +Y, side = tan x up = RIGHT):
  //   c < 0 => RIGHT turn (inside = +lane, outside = -lane)
  //   c > 0 => LEFT  turn (inside = -lane, outside = +lane)
  for (let i = 0; i < N; i++) {
    curve.getTangentAt(((i - 1 + N) % N) / N, t1).normalize();
    curve.getTangentAt(((i + 1) % N) / N, t2).normalize();
    const crossY = t1.z * t2.x - t1.x * t2.z;
    const dotXZ = t1.x * t2.x + t1.z * t2.z;
    rawCurvature[i] = Math.atan2(crossY, dotXZ) * 2;
  }
  curvatureProfile.set(smoothCircular(rawCurvature, 2));

  // ---- Shanghai 16-turn racing line: apex anchors + conflict-aware mid points.
  // Lane cap = halfWidth + 0.28 m (2 tyres on the kerb) and <= 0.55 / kappa so the line never folds
  // over the centreline on the tight T14/T15 hairpin (R ~ 12-15 m, 20 m wide).
  const lineCap = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const k = Math.abs(curvatureProfile[i]) / (4 * ds);
    lineCap[i] = Math.min(halfWidthProfile[i] + 0.28, 0.55 / Math.max(k, 0.005));
  }
  const shanghaiWaypoints: [number, number][] = [
    [0.0583, 1.20], [0.1316, -6.80], [0.1417, 7.78], [0.1490, -6.80], [0.1583, -3.00], [0.1677, -6.77],
    [0.1750, 7.64], [0.1847, 0.00], [0.1944, -7.29], [0.2028, -7.28], [0.2110, 6.30], [0.2375, 1.20],
    [0.2621, -6.30], [0.2722, 7.28], [0.2805, -6.30], [0.2958, -3.00], [0.3094, -6.30], [0.3194, 7.28],
    [0.3277, -6.30], [0.3569, -1.20], [0.3844, 5.93], [0.3944, -6.88], [0.4027, 5.90], [0.4236, 1.20],
    [0.4427, -5.90], [0.4528, 6.88], [0.4610, -5.90], [0.4736, -1.20], [0.4853, 5.90], [0.4944, -6.88],
    [0.5056, 5.20], [0.5167, -6.99], [0.5249, 6.18], [0.5597, 3.00], [0.5927, 6.30], [0.6028, -7.28],
    [0.6111, 0.00], [0.6194, 7.28], [0.6262, -6.30], [0.6347, -3.00], [0.6433, -6.30], [0.6500, 7.28],
    [0.6583, -6.30], [0.7792, -3.00], [0.8982, -7.74], [0.9083, 9.95], [0.9111, 10.02], [0.9194, -8.45],
    [0.9431, -1.20], [0.9649, 6.30], [0.9750, -7.37], [0.9833, 6.72],
  ];

  // Periodic Catmull-Rom interpolation across waypoints -> C1 smooth 360-bin racing line
  const wpN = shanghaiWaypoints.length;
  const rawLine = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const t = i / N;
    let k = wpN - 1;
    for (let j = 0; j < wpN; j++) {
      const t0 = shanghaiWaypoints[j][0];
      const t1w = shanghaiWaypoints[(j + 1) % wpN][0];
      if (t0 < t1w) {
        if (t >= t0 && t < t1w) {
          k = j;
          break;
        }
      } else if (t >= t0 || t < t1w) {
        k = j;
        break;
      }
    }
    const t0 = shanghaiWaypoints[k][0];
    const t1w = shanghaiWaypoints[(k + 1) % wpN][0];
    const segSpan = t1w > t0 ? t1w - t0 : 1 - t0 + t1w;
    const rel = t >= t0 ? t - t0 : 1 - t0 + t;
    const u = THREE.MathUtils.clamp(rel / Math.max(1e-5, segSpan), 0, 1);

    const y0 = shanghaiWaypoints[(k - 1 + wpN) % wpN][1];
    const y1 = shanghaiWaypoints[k][1];
    const y2 = shanghaiWaypoints[(k + 1) % wpN][1];
    const y3 = shanghaiWaypoints[(k + 2) % wpN][1];

    const u2 = u * u;
    const u3 = u2 * u;
    const val =
      0.5 *
      (2 * y1 +
        (-y0 + y2) * u +
        (2 * y0 - 5 * y1 + 4 * y2 - y3) * u2 +
        (-y0 + 3 * y1 - 3 * y2 + y3) * u3);
    rawLine[i] = THREE.MathUtils.clamp(val, -lineCap[i], lineCap[i]);
  }
  const lane = smoothCircular(rawLine, 2);
  const invDs2 = 1 / (ds * ds);
  // ---- Feasible Smooth Racing Line: speed-scheduled zero-phase low-pass (tau 0.45 s) + 0.90 kerb
  // scale -> the rapid direction changes stay physically followable.
  const roughV = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const rEff = (4 * ds) / Math.max(1e-4, Math.abs(curvatureProfile[i]));
    roughV[i] = Math.max(22, Math.sqrt(16 * rEff));
  }
  const dtBin = new Float32Array(N);
  for (let i = 0; i < N; i++) dtBin[i] = ds / Math.max(8, roughV[i]);
  const feasible = Float32Array.from(lane);
  const lineTau = 0.45;
  for (let pass = 0; pass < 2; pass++) {
    for (let k = 0; k < N * 2; k++) {
      const i = k % N;
      const prev = (i - 1 + N) % N;
      const al = 1 - Math.exp(-dtBin[i] / lineTau);
      feasible[i] = feasible[prev] + (feasible[i] - feasible[prev]) * al;
    }
    for (let k = N * 2; k > 0; k--) {
      const i = k % N;
      const next = (i + 1) % N;
      const al = 1 - Math.exp(-dtBin[i] / lineTau);
      feasible[i] = feasible[next] + (feasible[i] - feasible[next]) * al;
    }
  }
  for (let i = 0; i < N; i++) {
    feasible[i] = THREE.MathUtils.clamp(feasible[i] * 0.9, -lineCap[i], lineCap[i]);
  }
  racingLineProfile.set(feasible);

  // ---- Friction-circle Velocity Profile (uses effective racing-line curvature)
  // Shanghai-calibrated corner speed model: top speed 334 km/h, 85 km/h floor (T14/T15 hairpin),
  // 180 km/h per rad. Verified: raw lap 99.27 s -> paceScale 0.9976 -> clean baseline 99.5 s
  // (2026 pole 1:32.064, 2026 FL 1:35.275, lap record 1:32.238).
  for (let i = 0; i < N; i++) {
    const nPrev = racingLineProfile[(i - 1 + N) % N];
    const nNext = racingLineProfile[(i + 1) % N];
    const d2n = (nNext - 2 * racingLineProfile[i] + nPrev) * invDs2;
    const effK = Math.abs(curvatureProfile[i] / (4 * ds) - d2n * 0.65);
    const effAngle = effK * (4 * ds);
    const blendedAngle = Math.abs(curvatureProfile[i]) * 0.55 + effAngle * 0.45;
    speedProfile[i] = Math.max(85, 334 - Math.min(249, blendedAngle * 180));
  }

  // Forward-Backward physical speed solver (31 m/s^2 F1 braking, 7.5 m/s^2 acceleration: the two
  // long straights of Shanghai are drag-limited, so a lower constant accel keeps top speed and lap
  // time realistic simultaneously).
  const vMs = new Float32Array(N);
  for (let i = 0; i < N; i++) vMs[i] = speedProfile[i] / 3.6;
  const aBrake = 31.0;
  const aAccel = 7.5;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = N - 1; i >= 0; i--) {
      const next = (i + 1) % N;
      const vMaxBrake = Math.sqrt(vMs[next] * vMs[next] + 2 * aBrake * ds);
      if (vMs[i] > vMaxBrake) vMs[i] = vMaxBrake;
    }
    for (let i = 0; i < N; i++) {
      const prev = (i - 1 + N) % N;
      const vMaxAccel = Math.sqrt(vMs[prev] * vMs[prev] + 2 * aAccel * ds);
      if (vMs[i] > vMaxAccel) vMs[i] = vMaxAccel;
    }
  }
  const envSpeedKmh = new Float32Array(N);
  for (let i = 0; i < N; i++) envSpeedKmh[i] = vMs[i] * 3.6;
  const smoothedSpeed = smoothCircular(envSpeedKmh, 2);

  // Calibrate clean baseline envelope to SHANGHAI_REF_LAP_SEC (99.5 s):
  // 2026 pole 1:32.064, 2026 fastest lap 1:35.275, lap record 1:32.238 (Schumacher, 2004).
  let rawLapSec = 0;
  for (let i = 0; i < N; i++) rawLapSec += ds / (smoothedSpeed[i] / 3.6);
  const paceScale = rawLapSec / SHANGHAI_REF_LAP_SEC;
  for (let i = 0; i < N; i++) {
    smoothedSpeed[i] = THREE.MathUtils.clamp(smoothedSpeed[i] * paceScale, 84, 333);
  }

  const sampleBin = (arr: Float32Array, t: number) => {
    const f = (((t % 1) + 1) % 1) * N;
    const i0 = Math.floor(f) % N;
    const i1 = (i0 + 1) % N;
    const frac = f - Math.floor(f);
    return arr[i0] + (arr[i1] - arr[i0]) * frac;
  };
  const getTargetSpeedKmh = (t: number) => sampleBin(smoothedSpeed, t);
  const getCurvatureAt = (t: number) => sampleBin(curvatureProfile, t);
  const getIdealLaneAt = (t: number) => sampleBin(racingLineProfile, t);
  const getHalfWidthAt = (t: number) => sampleBin(halfWidthProfile, t);
  const isStraightAt = (t: number) =>
    Math.abs(getCurvatureAt(t)) < 0.08 && getTargetSpeedKmh(t) > 255;

  return {
    curve,
    length,
    halfWidth: SHANGHAI_HALF_WIDTH,
    kerbWidth: SHANGHAI_KERB_WIDTH,
    curvatureProfile,
    smoothedSpeed,
    racingLineProfile,
    halfWidthProfile,
    getTargetSpeedKmh,
    getCurvatureAt,
    getIdealLaneAt,
    getHalfWidthAt,
    isStraightAt,
  };
}
