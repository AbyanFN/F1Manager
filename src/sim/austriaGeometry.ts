import * as THREE from 'three';
import { smoothClosedCenterline } from './centerlineSmooth';

export const AUSTRIA_HALF_WIDTH = 6.5; // 13 m wide asphalt (white line to white line)
export const AUSTRIA_KERB_WIDTH = 1.4;
export const AUSTRIA_SPEED_BINS = 360;
export const AUSTRIA_TRACK_LENGTH_M = 4326; // FIA / F1 2026 measurement: 4.326 km, 71 laps = 307.026 km
export const AUSTRIA_REF_LAP_SEC = 66.8; // clean baseline envelope (2026 pole 1:06.113; race lap record 1:07.924); v0.3.3 re-calibrated for smooth feasible line

export interface AustriaTrackProfile {
  curve: THREE.CatmullRomCurve3;
  length: number;
  halfWidth: number;
  kerbWidth: number;
  curvatureProfile: Float32Array;
  smoothedSpeed: Float32Array;
  racingLineProfile: Float32Array;
  getTargetSpeedKmh: (t: number) => number;
  getCurvatureAt: (t: number) => number;
  getIdealLaneAt: (t: number) => number;
  isStraightAt: (t: number) => boolean;
}

/**
 * Pure-math Red Bull Ring (Spielberg, Austria) 1:1 FIA circuit geometry, real-world racing line
 * and friction-circle speed envelope. Shared between the Three.js renderer (austriaTrack.ts),
 * raceScene AI and headless audit scripts so everything matches live gameplay 1:1.
 *
 * Real-world reference (formula1.com 2026 Austrian GP, Wikipedia "Red Bull Ring"):
 *  - Length 4,326 m | 10 turns: 7 right / 3 left | clockwise | 71 laps = 307.026 km.
 *  - Max gradient +12% uphill (T1 -> T3 hairpin) and -9.3% downhill (T3 -> T4 -> infield).
 *  - 2026 pole 1:06.113 (Russell) | race fastest lap record 1:07.924 (Piastri, 2025).
 *  - Centreline digitised from the Wikimedia Commons Spielberg corner map (medial axis of the
 *    track-surface ribbon polygon), scaled to exactly 4,326 m, S/F at t = 0.06 (same convention
 *    as Bahrain), elevation profile compressed 0.28x (S/F 0 m, T3 +13.2 m, T8/T9 -3.4 m).
 *
 * Turn map (t after S/F @ 0.06):
 *   T1  Niki Lauda Kurve      RIGHT uphill   t=0.1667  (R ~ 43 m)
 *   T2  uphill left kink      LEFT  fast     t=0.3158  (R ~ 480 m, flat-out in 7th)
 *   T3  Ams AG hairpin        RIGHT tight    t=0.3821  (R ~ 26 m, slowest point, best overtake)
 *   T4  Rauch Kurve           RIGHT downhill t=0.5671  (R ~ 35 m)
 *   T5  fast right            RIGHT          t=0.6258  (R ~ 195 m)
 *   T6  infield left          LEFT           t=0.6754  (R ~ 79 m)
 *   T7  infield left          LEFT           t=0.7500  (R ~ 76 m)
 *   T8  right                 RIGHT          t=0.7904  (R ~ 82 m)
 *   T9  Rindt Kurve           RIGHT          t=0.9317  (R ~ 70 m)
 *   T10 final right           RIGHT          t=0.9858  (R ~ 46 m)
 */
export function buildAustriaTrackProfile(): AustriaTrackProfile {
  // 1:1 centreline: 360 control points (~12 m spacing keeps the tight T3 hairpin crisp).
  // y = real elevation profile compressed 0.28x.
  const rawPoints = [
    new THREE.Vector3(479.02, -1.35, 432.71), new THREE.Vector3(467.27, -1.23, 435.20), new THREE.Vector3(455.46, 0.00, 437.45),
    new THREE.Vector3(443.60, 0.00, 439.40), new THREE.Vector3(431.70, 0.00, 441.12), new THREE.Vector3(419.73, 0.00, 442.16),
    new THREE.Vector3(407.73, 0.00, 442.87), new THREE.Vector3(395.73, 0.00, 443.45), new THREE.Vector3(383.71, 0.00, 443.62),
    new THREE.Vector3(371.69, 0.00, 443.74), new THREE.Vector3(359.67, 0.00, 443.85), new THREE.Vector3(347.65, 0.00, 443.93),
    new THREE.Vector3(335.63, 0.00, 443.99), new THREE.Vector3(323.61, 0.00, 444.05), new THREE.Vector3(311.59, 0.00, 444.11),
    new THREE.Vector3(299.57, 0.00, 444.17), new THREE.Vector3(287.55, 0.00, 444.22), new THREE.Vector3(275.53, 0.00, 444.28),
    new THREE.Vector3(263.51, 0.00, 444.34), new THREE.Vector3(251.49, 0.00, 444.40), new THREE.Vector3(239.47, 0.00, 444.46),
    new THREE.Vector3(227.45, 0.00, 444.52), new THREE.Vector3(215.43, 0.01, 444.58), new THREE.Vector3(203.40, 0.02, 444.64),
    new THREE.Vector3(191.38, 0.04, 444.70), new THREE.Vector3(179.36, 0.05, 444.76), new THREE.Vector3(167.34, 0.07, 444.82),
    new THREE.Vector3(155.32, 0.08, 444.88), new THREE.Vector3(143.30, 0.10, 444.94), new THREE.Vector3(131.28, 0.11, 444.99),
    new THREE.Vector3(119.53, 0.13, 445.05), new THREE.Vector3(107.51, 0.14, 445.10), new THREE.Vector3(95.49, 0.16, 445.14),
    new THREE.Vector3(83.47, 0.17, 445.08), new THREE.Vector3(71.45, 0.19, 444.99), new THREE.Vector3(59.43, 0.20, 444.91),
    new THREE.Vector3(47.41, 0.22, 444.83), new THREE.Vector3(35.39, 0.23, 444.75), new THREE.Vector3(23.37, 0.25, 444.67),
    new THREE.Vector3(11.35, 0.26, 444.59), new THREE.Vector3(-0.67, 0.28, 444.50), new THREE.Vector3(-12.69, 0.29, 444.43),
    new THREE.Vector3(-24.71, 0.31, 444.37), new THREE.Vector3(-36.74, 0.32, 444.33), new THREE.Vector3(-48.76, 0.34, 444.37),
    new THREE.Vector3(-60.78, 0.35, 444.40), new THREE.Vector3(-72.80, 0.37, 444.44), new THREE.Vector3(-84.82, 0.38, 444.47),
    new THREE.Vector3(-96.84, 0.40, 444.50), new THREE.Vector3(-108.86, 0.42, 444.52), new THREE.Vector3(-120.88, 0.43, 444.58),
    new THREE.Vector3(-132.90, 0.45, 444.66), new THREE.Vector3(-144.92, 0.46, 444.72), new THREE.Vector3(-156.94, 0.48, 444.78),
    new THREE.Vector3(-168.96, 0.49, 444.84), new THREE.Vector3(-180.98, 0.51, 444.86), new THREE.Vector3(-193.00, 0.52, 444.88),
    new THREE.Vector3(-205.02, 0.54, 445.01), new THREE.Vector3(-217.04, 0.55, 445.27), new THREE.Vector3(-228.98, 0.65, 444.50),
    new THREE.Vector3(-237.98, 0.84, 436.81), new THREE.Vector3(-240.79, 1.03, 425.16), new THREE.Vector3(-243.07, 1.23, 413.36),
    new THREE.Vector3(-245.81, 1.42, 401.65), new THREE.Vector3(-249.20, 1.62, 390.12), new THREE.Vector3(-253.20, 1.81, 378.79),
    new THREE.Vector3(-257.42, 2.01, 367.54), new THREE.Vector3(-261.70, 2.20, 356.30), new THREE.Vector3(-265.99, 2.34, 345.08),
    new THREE.Vector3(-270.47, 2.46, 333.92), new THREE.Vector3(-275.00, 2.58, 322.78), new THREE.Vector3(-279.24, 2.70, 311.54),
    new THREE.Vector3(-283.47, 2.82, 300.29), new THREE.Vector3(-287.72, 2.94, 289.04), new THREE.Vector3(-291.99, 3.06, 277.81),
    new THREE.Vector3(-296.27, 3.18, 266.57), new THREE.Vector3(-300.56, 3.30, 255.34), new THREE.Vector3(-304.90, 3.42, 244.13),
    new THREE.Vector3(-309.11, 3.54, 232.88), new THREE.Vector3(-313.33, 3.66, 221.62), new THREE.Vector3(-317.54, 3.78, 210.36),
    new THREE.Vector3(-321.47, 3.90, 199.00), new THREE.Vector3(-325.36, 4.02, 187.63), new THREE.Vector3(-329.12, 4.14, 176.21),
    new THREE.Vector3(-332.69, 4.26, 164.73), new THREE.Vector3(-336.23, 4.39, 153.25), new THREE.Vector3(-339.75, 4.51, 141.75),
    new THREE.Vector3(-343.07, 4.63, 130.20), new THREE.Vector3(-346.10, 4.75, 118.57), new THREE.Vector3(-349.09, 4.87, 106.93),
    new THREE.Vector3(-351.95, 4.99, 95.25), new THREE.Vector3(-354.70, 5.11, 83.55), new THREE.Vector3(-357.37, 5.23, 71.83),
    new THREE.Vector3(-359.81, 5.35, 60.06), new THREE.Vector3(-362.25, 5.47, 48.29), new THREE.Vector3(-364.45, 5.59, 36.47),
    new THREE.Vector3(-366.56, 5.71, 24.64), new THREE.Vector3(-368.67, 5.83, 12.80), new THREE.Vector3(-370.60, 5.95, 0.94),
    new THREE.Vector3(-372.51, 6.07, -10.93), new THREE.Vector3(-374.42, 6.19, -22.80), new THREE.Vector3(-376.33, 6.31, -34.66),
    new THREE.Vector3(-378.23, 6.43, -46.53), new THREE.Vector3(-380.10, 6.55, -58.41), new THREE.Vector3(-381.96, 6.67, -70.28),
    new THREE.Vector3(-383.83, 6.79, -82.16), new THREE.Vector3(-385.73, 6.91, -94.03), new THREE.Vector3(-387.95, 7.04, -105.84),
    new THREE.Vector3(-390.21, 7.16, -117.65), new THREE.Vector3(-392.89, 7.28, -129.36), new THREE.Vector3(-395.73, 7.40, -141.04),
    new THREE.Vector3(-398.67, 7.52, -152.70), new THREE.Vector3(-402.17, 7.64, -164.19), new THREE.Vector3(-405.83, 7.76, -175.64),
    new THREE.Vector3(-409.73, 7.90, -187.01), new THREE.Vector3(-414.03, 8.10, -198.23), new THREE.Vector3(-418.44, 8.30, -209.42),
    new THREE.Vector3(-423.37, 8.50, -220.38), new THREE.Vector3(-428.33, 8.70, -231.33), new THREE.Vector3(-433.29, 8.90, -242.28),
    new THREE.Vector3(-438.60, 9.10, -253.06), new THREE.Vector3(-444.19, 9.30, -263.70), new THREE.Vector3(-450.10, 9.50, -274.17),
    new THREE.Vector3(-456.25, 9.70, -284.49), new THREE.Vector3(-462.42, 9.90, -294.81), new THREE.Vector3(-468.48, 10.10, -305.19),
    new THREE.Vector3(-474.42, 10.30, -315.64), new THREE.Vector3(-480.36, 10.50, -326.09), new THREE.Vector3(-486.31, 10.70, -336.54),
    new THREE.Vector3(-492.30, 10.90, -346.96), new THREE.Vector3(-498.30, 11.10, -357.37), new THREE.Vector3(-504.30, 11.30, -367.79),
    new THREE.Vector3(-510.31, 11.50, -378.20), new THREE.Vector3(-516.36, 11.70, -388.59), new THREE.Vector3(-522.43, 11.90, -398.96),
    new THREE.Vector3(-528.72, 12.10, -409.21), new THREE.Vector3(-535.01, 12.30, -419.45), new THREE.Vector3(-539.98, 12.84, -430.27),
    new THREE.Vector3(-536.66, 13.09, -441.29), new THREE.Vector3(-525.63, 12.94, -445.29), new THREE.Vector3(-513.67, 12.78, -444.09),
    new THREE.Vector3(-501.76, 12.63, -442.48), new THREE.Vector3(-489.86, 12.47, -440.75), new THREE.Vector3(-477.97, 12.32, -439.02),
    new THREE.Vector3(-466.09, 12.16, -437.20), new THREE.Vector3(-454.23, 12.00, -435.20), new THREE.Vector3(-442.40, 11.85, -433.11),
    new THREE.Vector3(-430.63, 11.44, -430.66), new THREE.Vector3(-418.88, 10.72, -428.10), new THREE.Vector3(-407.15, 9.99, -425.52),
    new THREE.Vector3(-395.48, 9.27, -422.62), new THREE.Vector3(-383.88, 8.55, -419.46), new THREE.Vector3(-372.29, 8.36, -416.29),
    new THREE.Vector3(-360.81, 8.31, -412.71), new THREE.Vector3(-349.38, 8.26, -409.00), new THREE.Vector3(-337.97, 8.21, -405.23),
    new THREE.Vector3(-326.59, 8.16, -401.34), new THREE.Vector3(-315.27, 8.11, -397.30), new THREE.Vector3(-304.16, 8.06, -392.73),
    new THREE.Vector3(-293.05, 8.00, -388.13), new THREE.Vector3(-281.97, 7.95, -383.46), new THREE.Vector3(-271.03, 7.90, -378.49),
    new THREE.Vector3(-260.16, 7.85, -373.35), new THREE.Vector3(-249.32, 7.80, -368.17), new THREE.Vector3(-238.51, 7.75, -362.91),
    new THREE.Vector3(-227.71, 7.70, -357.64), new THREE.Vector3(-216.90, 7.65, -352.37), new THREE.Vector3(-206.10, 7.60, -347.10),
    new THREE.Vector3(-195.28, 7.54, -341.87), new THREE.Vector3(-184.44, 7.49, -336.66), new THREE.Vector3(-173.61, 7.44, -331.45),
    new THREE.Vector3(-162.77, 7.39, -326.25), new THREE.Vector3(-151.94, 7.34, -321.04), new THREE.Vector3(-141.14, 7.29, -315.75),
    new THREE.Vector3(-130.35, 7.24, -310.47), new THREE.Vector3(-119.55, 7.19, -305.18), new THREE.Vector3(-108.76, 7.14, -299.90),
    new THREE.Vector3(-97.95, 7.08, -294.64), new THREE.Vector3(-87.11, 7.03, -289.44), new THREE.Vector3(-76.24, 6.98, -284.31),
    new THREE.Vector3(-65.36, 6.93, -279.20), new THREE.Vector3(-54.47, 6.88, -274.10), new THREE.Vector3(-43.58, 6.83, -269.01),
    new THREE.Vector3(-32.63, 6.78, -264.07), new THREE.Vector3(-21.56, 6.73, -259.38), new THREE.Vector3(-10.38, 6.68, -254.95),
    new THREE.Vector3(0.80, 6.63, -250.54), new THREE.Vector3(12.04, 6.57, -246.28), new THREE.Vector3(23.36, 6.52, -242.25),
    new THREE.Vector3(34.69, 6.47, -238.22), new THREE.Vector3(46.01, 6.42, -234.19), new THREE.Vector3(57.37, 6.37, -230.24),
    new THREE.Vector3(68.80, 6.32, -226.53), new THREE.Vector3(80.27, 6.27, -222.92), new THREE.Vector3(91.75, 6.22, -219.38),
    new THREE.Vector3(103.25, 6.17, -215.87), new THREE.Vector3(114.74, 6.11, -212.35), new THREE.Vector3(126.24, 6.06, -208.83),
    new THREE.Vector3(137.73, 6.01, -205.32), new THREE.Vector3(149.24, 5.96, -201.86), new THREE.Vector3(160.76, 5.91, -198.41),
    new THREE.Vector3(172.28, 5.78, -194.97), new THREE.Vector3(183.79, 5.54, -191.53), new THREE.Vector3(195.31, 5.31, -188.09),
    new THREE.Vector3(206.43, 5.08, -183.63), new THREE.Vector3(214.58, 5.00, -174.91), new THREE.Vector3(218.94, 4.94, -163.80),
    new THREE.Vector3(218.48, 4.89, -151.85), new THREE.Vector3(213.64, 4.84, -140.96), new THREE.Vector3(205.07, 4.78, -132.57),
    new THREE.Vector3(196.10, 4.73, -124.57), new THREE.Vector3(186.90, 4.68, -116.83), new THREE.Vector3(177.45, 4.63, -109.41),
    new THREE.Vector3(167.48, 4.57, -102.72), new THREE.Vector3(157.04, 4.52, -96.77), new THREE.Vector3(146.28, 4.47, -91.43),
    new THREE.Vector3(135.14, 4.41, -86.90), new THREE.Vector3(123.88, 4.36, -82.71), new THREE.Vector3(112.42, 4.31, -79.09),
    new THREE.Vector3(100.75, 4.25, -76.22), new THREE.Vector3(88.90, 4.20, -74.20), new THREE.Vector3(76.98, 4.15, -72.66),
    new THREE.Vector3(64.98, 4.10, -72.13), new THREE.Vector3(52.96, 4.04, -72.39), new THREE.Vector3(40.96, 3.99, -73.09),
    new THREE.Vector3(29.02, 3.94, -74.41), new THREE.Vector3(17.23, 3.83, -76.72), new THREE.Vector3(5.58, 3.71, -79.67),
    new THREE.Vector3(-5.87, 3.58, -83.35), new THREE.Vector3(-17.15, 3.46, -87.48), new THREE.Vector3(-28.26, 3.33, -92.07),
    new THREE.Vector3(-39.26, 3.21, -96.92), new THREE.Vector3(-50.24, 3.08, -101.80), new THREE.Vector3(-61.23, 2.95, -106.69),
    new THREE.Vector3(-72.21, 2.83, -111.57), new THREE.Vector3(-83.19, 2.70, -116.47), new THREE.Vector3(-94.16, 2.58, -121.38),
    new THREE.Vector3(-105.10, 2.45, -126.37), new THREE.Vector3(-116.03, 2.33, -131.36), new THREE.Vector3(-126.97, 2.20, -136.35),
    new THREE.Vector3(-137.90, 2.08, -141.34), new THREE.Vector3(-148.84, 1.95, -146.33), new THREE.Vector3(-159.87, 1.82, -151.09),
    new THREE.Vector3(-171.00, 1.70, -155.65), new THREE.Vector3(-182.73, 1.59, -158.19), new THREE.Vector3(-194.72, 1.49, -158.78),
    new THREE.Vector3(-206.69, 1.38, -157.84), new THREE.Vector3(-218.41, 1.28, -155.17), new THREE.Vector3(-229.53, 1.17, -150.67),
    new THREE.Vector3(-239.98, 1.07, -144.74), new THREE.Vector3(-249.18, 0.97, -137.04), new THREE.Vector3(-257.14, 0.86, -128.04),
    new THREE.Vector3(-263.68, 0.76, -117.97), new THREE.Vector3(-268.87, 0.65, -107.13), new THREE.Vector3(-272.50, 0.55, -95.69),
    new THREE.Vector3(-273.92, 0.44, -83.78), new THREE.Vector3(-273.15, 0.34, -71.79), new THREE.Vector3(-270.83, 0.24, -60.00),
    new THREE.Vector3(-268.14, 0.13, -48.29), new THREE.Vector3(-265.04, 0.03, -36.68), new THREE.Vector3(-261.94, -0.08, -25.06),
    new THREE.Vector3(-258.84, -0.18, -13.45), new THREE.Vector3(-255.75, -0.29, -1.83), new THREE.Vector3(-252.66, -0.39, 9.79),
    new THREE.Vector3(-249.59, -0.49, 21.41), new THREE.Vector3(-246.61, -0.60, 33.05), new THREE.Vector3(-243.67, -0.70, 44.71),
    new THREE.Vector3(-240.72, -0.81, 56.36), new THREE.Vector3(-237.78, -0.91, 68.02), new THREE.Vector3(-234.75, -1.02, 79.65),
    new THREE.Vector3(-231.20, -1.12, 91.13), new THREE.Vector3(-225.68, -1.27, 101.78), new THREE.Vector3(-218.48, -1.43, 111.40),
    new THREE.Vector3(-210.13, -1.58, 120.03), new THREE.Vector3(-200.47, -1.74, 127.16), new THREE.Vector3(-189.81, -1.89, 132.68),
    new THREE.Vector3(-178.40, -2.04, 136.42), new THREE.Vector3(-166.52, -2.20, 138.16), new THREE.Vector3(-154.51, -2.35, 138.11),
    new THREE.Vector3(-142.58, -2.51, 136.68), new THREE.Vector3(-131.05, -2.66, 133.34), new THREE.Vector3(-120.30, -2.81, 128.01),
    new THREE.Vector3(-110.51, -2.97, 121.05), new THREE.Vector3(-101.26, -3.12, 113.37), new THREE.Vector3(-91.92, -3.28, 105.80),
    new THREE.Vector3(-81.99, -3.36, 99.04), new THREE.Vector3(-71.54, -3.36, 93.10), new THREE.Vector3(-60.77, -3.36, 87.76),
    new THREE.Vector3(-49.68, -3.36, 83.13), new THREE.Vector3(-38.31, -3.36, 79.23), new THREE.Vector3(-26.73, -3.36, 76.03),
    new THREE.Vector3(-14.94, -3.36, 73.70), new THREE.Vector3(-3.04, -3.36, 72.03), new THREE.Vector3(8.95, -3.36, 71.16),
    new THREE.Vector3(20.96, -3.36, 71.11), new THREE.Vector3(32.95, -3.36, 71.98), new THREE.Vector3(44.83, -3.36, 73.77),
    new THREE.Vector3(56.62, -3.36, 76.14), new THREE.Vector3(68.34, -3.36, 78.79), new THREE.Vector3(80.06, -3.36, 81.48),
    new THREE.Vector3(91.76, -3.36, 84.24), new THREE.Vector3(103.43, -3.36, 87.10), new THREE.Vector3(115.11, -3.36, 89.96),
    new THREE.Vector3(126.78, -3.36, 92.82), new THREE.Vector3(138.46, -3.36, 95.68), new THREE.Vector3(150.11, -3.36, 98.62),
    new THREE.Vector3(161.77, -3.36, 101.57), new THREE.Vector3(173.42, -3.36, 104.52), new THREE.Vector3(185.07, -3.36, 107.47),
    new THREE.Vector3(196.72, -3.36, 110.43), new THREE.Vector3(208.38, -3.36, 113.38), new THREE.Vector3(220.03, -3.36, 116.33),
    new THREE.Vector3(231.69, -3.36, 119.24), new THREE.Vector3(243.36, -3.36, 122.14), new THREE.Vector3(255.03, -3.36, 125.02),
    new THREE.Vector3(266.70, -3.36, 127.91), new THREE.Vector3(278.36, -3.36, 130.79), new THREE.Vector3(290.03, -3.36, 133.68),
    new THREE.Vector3(301.70, -3.36, 136.57), new THREE.Vector3(313.36, -3.36, 139.49), new THREE.Vector3(325.02, -3.36, 142.42),
    new THREE.Vector3(336.68, -3.36, 145.34), new THREE.Vector3(348.34, -3.36, 148.26), new THREE.Vector3(360.02, -3.36, 151.11),
    new THREE.Vector3(371.71, -3.36, 153.91), new THREE.Vector3(383.40, -3.36, 156.71), new THREE.Vector3(395.09, -3.36, 159.51),
    new THREE.Vector3(406.78, -3.36, 162.30), new THREE.Vector3(418.47, -3.36, 165.10), new THREE.Vector3(430.16, -3.36, 167.90),
    new THREE.Vector3(441.84, -3.36, 170.73), new THREE.Vector3(453.53, -3.36, 173.55), new THREE.Vector3(465.21, -3.36, 176.38),
    new THREE.Vector3(476.89, -3.36, 179.20), new THREE.Vector3(488.54, -3.36, 182.18), new THREE.Vector3(499.73, -3.36, 186.54),
    new THREE.Vector3(509.98, -3.32, 192.78), new THREE.Vector3(518.72, -3.25, 200.99), new THREE.Vector3(525.65, -3.17, 210.79),
    new THREE.Vector3(531.07, -3.10, 221.51), new THREE.Vector3(534.85, -3.03, 232.90), new THREE.Vector3(536.39, -2.96, 244.81),
    new THREE.Vector3(536.58, -2.89, 256.83), new THREE.Vector3(536.69, -2.82, 268.85), new THREE.Vector3(536.86, -2.74, 280.87),
    new THREE.Vector3(537.02, -2.67, 292.89), new THREE.Vector3(537.18, -2.60, 304.91), new THREE.Vector3(537.34, -2.53, 316.93),
    new THREE.Vector3(537.51, -2.46, 328.95), new THREE.Vector3(537.94, -2.38, 340.96), new THREE.Vector3(538.41, -2.31, 352.97),
    new THREE.Vector3(538.88, -2.24, 364.98), new THREE.Vector3(539.44, -2.17, 376.99), new THREE.Vector3(540.10, -2.10, 388.99),
    new THREE.Vector3(539.96, -2.03, 400.99), new THREE.Vector3(534.91, -1.95, 411.71), new THREE.Vector3(524.71, -1.83, 417.91),
    new THREE.Vector3(513.50, -1.71, 422.24), new THREE.Vector3(502.14, -1.59, 426.17), new THREE.Vector3(490.68, -1.47, 429.81),
  ];

  // v0.3.4: heading-domain Gaussian smoothing (sigma 18 m) + arc-length re-sample to 720 control
  // points, rebuilt as a centripetal Catmull-Rom. rawPoints are already at real-world metre scale
  // (polyline 4324.6 m), so XZ length is scaled to exactly 4326 m (yScale 1.0 keeps the elevation
  // profile). The old raw spline had Rmin 4.79 m at T3 (kappa*lane > 1 -> the visual arc-following
  // offset reversed and the car stalled for a frame).
  // sigma 18 m (not 24 m as Bahrain): at sigma 24 the rounder RBR corners flatten the speed
  // envelope (top speed 326 -> 307.7 km/h), which lowers cornerW across the lap and speeds the
  // in-race fastest lap up to 62.3-62.4 s (audit window 62.5-70.5 s, v0.3.4 regression). sigma 18
  // keeps Rmin 21.8 m / kappa 0.0458 /m / 15.0 deg vertex deflection (all smoothness assertions
  // pass) with in-race FL 62.9-63.4 s (v0.3.3 was 63.6-63.7 s), top speed 314.4 km/h.
  const rawCurve = new THREE.CatmullRomCurve3(rawPoints, true, 'catmullrom', 0.35);
  rawCurve.arcLengthDivisions = 1600;
  rawCurve.updateArcLengths();
  const scaledPoints = smoothClosedCenterline(
    rawCurve,
    AUSTRIA_TRACK_LENGTH_M,
    18,
    720,
    1.0,
  );
  const curve = new THREE.CatmullRomCurve3(scaledPoints, true, 'centripetal');
  curve.arcLengthDivisions = 1600;
  curve.updateArcLengths();
  const length = curve.getLength();

  const N = AUSTRIA_SPEED_BINS;
  const ds = length / N;
  const speedProfile = new Float32Array(N);
  const rawCurvature = new Float32Array(N);
  const curvatureProfile = new Float32Array(N);
  const racingLineProfile = new Float32Array(N);
  const t1 = new THREE.Vector3();
  const t2 = new THREE.Vector3();
  const crossTmp = new THREE.Vector3();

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

  // Curvature sign convention (Three.js right-handed, up = +Y, side = tan x up = RIGHT):
  //   c < 0 => RIGHT turn (inside = +lane, outside = -lane)
  //   c > 0 => LEFT  turn (inside = -lane, outside = +lane)
  for (let i = 0; i < N; i++) {
    curve.getTangentAt(((i - 2 + N) % N) / N, t1).normalize();
    curve.getTangentAt(((i + 2) % N) / N, t2).normalize();
    const angle = Math.acos(THREE.MathUtils.clamp(t1.dot(t2), -1, 1));
    crossTmp.crossVectors(t1, t2);
    rawCurvature[i] = angle * Math.sign(crossTmp.y || 1);
  }
  curvatureProfile.set(smoothCircular(rawCurvature, 3));

  // ---- Red Bull Ring 10-turn F1 racing line: Out -> Apex Kerb -> Full-Width Exit.
  // maxLineLane = 6.78 m (2 tyres on the inside/exit kerb, outer 2 tyres inside the 6.50 m white line
  // -> 100% legal, identical FIA margin to the Bahrain geometry).
  const maxLineLane = AUSTRIA_HALF_WIDTH + 0.28; // 6.78 m
  const austriaWaypoints: [number, number][] = [
    [0.0637, -1.92], [0.1290, -4.60], [0.1460, -6.15], [0.1667, 6.78], [0.1747, 3.10], [0.1841, -6.35],
    [0.2432, -0.31], [0.3022, 4.60], [0.3084, 6.15], [0.3158, -6.78], [0.3200, -3.10], [0.3248, 6.35],
    [0.3445, -4.60], [0.3615, -6.15], [0.3821, 6.78], [0.3901, 3.10], [0.3995, -6.35], [0.4645, -1.92],
    [0.5295, -4.60], [0.5465, -6.15], [0.5671, 6.78], [0.5751, 3.10], [0.5845, -6.35], [0.6122, -4.60],
    [0.6184, -6.15], [0.6258, 6.78], [0.6300, 3.10], [0.6348, -6.35], [0.6503, 4.60], [0.6617, 6.15],
    [0.6754, -6.78], [0.6812, -3.10], [0.6880, 6.35], [0.7249, 4.60], [0.7362, 6.15], [0.7500, -6.78],
    [0.7558, -3.10], [0.7626, 6.35], [0.7653, -4.60], [0.7767, -6.15], [0.7904, 6.78], [0.7962, 3.10],
    [0.8030, -6.35], [0.8548, -1.92], [0.9066, -4.60], [0.9179, -6.15], [0.9317, 6.78], [0.9375, 3.10],
    [0.9443, -6.35], [0.9608, -4.60], [0.9721, -6.15], [0.9858, 6.78], [0.9917, 3.10], [0.9985, -6.35],
  ];

  // Periodic Catmull-Rom interpolation across waypoints -> C1 smooth 360-bin racing line
  const wpN = austriaWaypoints.length;
  const rawLine = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const t = i / N;
    let k = wpN - 1;
    for (let j = 0; j < wpN; j++) {
      const t0 = austriaWaypoints[j][0];
      const t1w = austriaWaypoints[(j + 1) % wpN][0];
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
    const t0 = austriaWaypoints[k][0];
    const t1w = austriaWaypoints[(k + 1) % wpN][0];
    const segSpan = t1w > t0 ? t1w - t0 : 1 - t0 + t1w;
    const rel = t >= t0 ? t - t0 : 1 - t0 + t;
    const u = THREE.MathUtils.clamp(rel / Math.max(1e-5, segSpan), 0, 1);

    const y0 = austriaWaypoints[(k - 1 + wpN) % wpN][1];
    const y1 = austriaWaypoints[k][1];
    const y2 = austriaWaypoints[(k + 1) % wpN][1];
    const y3 = austriaWaypoints[(k + 2) % wpN][1];

    const u2 = u * u;
    const u3 = u2 * u;
    const val =
      0.5 *
      (2 * y1 +
        (-y0 + y2) * u +
        (2 * y0 - 5 * y1 + 4 * y2 - y3) * u2 +
        (-y0 + 3 * y1 - 3 * y2 + y3) * u3);
    rawLine[i] = THREE.MathUtils.clamp(val, -maxLineLane, maxLineLane);
  }
  const lane = smoothCircular(rawLine, 2);
  const invDs2 = 1 / (ds * ds);
  // ---- Feasible Smooth Racing Line (v0.3.3): relaxes the old "must touch every apex kerb" anchors
  // that demanded up to 23 m/s lateral speed on the uphill run to T2. Speed-scheduled zero-phase
  // low-pass (tau 0.45 s) + 0.90 kerb scale -> max lateral speed demand ~5.0 m/s, physically followable.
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
    feasible[i] = THREE.MathUtils.clamp(feasible[i] * 0.9, -maxLineLane, maxLineLane);
  }
  racingLineProfile.set(feasible);

  // ---- Friction-circle Velocity Profile (uses effective racing-line curvature)
  // RBR-calibrated corner speed model: top speed 332 km/h, 95 km/h floor, 240 km/h per rad.
  // Verified: raw lap 66.15 s, avg 235.4 km/h == real 2026 pole average 235.5 km/h.
  for (let i = 0; i < N; i++) {
    const nPrev = racingLineProfile[(i - 1 + N) % N];
    const nNext = racingLineProfile[(i + 1) % N];
    const d2n = (nNext - 2 * racingLineProfile[i] + nPrev) * invDs2;
    const effK = Math.abs(curvatureProfile[i] / (4 * ds) - d2n * 0.65);
    const effAngle = effK * (4 * ds);
    const blendedAngle = Math.abs(curvatureProfile[i]) * 0.55 + effAngle * 0.45;
    speedProfile[i] = Math.max(95, 332 - Math.min(237, blendedAngle * 240));
  }

  // Forward-Backward physical speed solver (31 m/s^2 F1 braking, 12.5 m/s^2 acceleration)
  const vMs = new Float32Array(N);
  for (let i = 0; i < N; i++) vMs[i] = speedProfile[i] / 3.6;
  const aBrake = 31.0;
  const aAccel = 12.5;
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

  // Calibrate clean baseline envelope to AUSTRIA_REF_LAP_SEC (66.8 s, v0.3.3 feasible smooth line):
  // 2026 pole 1:06.113, race fastest lap record 1:07.924 -> late-race Soft/ERS laps hit ~1:05-1:06.
  let rawLapSec = 0;
  for (let i = 0; i < N; i++) rawLapSec += ds / (smoothedSpeed[i] / 3.6);
  const paceScale = rawLapSec / AUSTRIA_REF_LAP_SEC;
  for (let i = 0; i < N; i++) {
    smoothedSpeed[i] = THREE.MathUtils.clamp(smoothedSpeed[i] * paceScale, 94, 333);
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
  const isStraightAt = (t: number) =>
    Math.abs(getCurvatureAt(t)) < 0.08 && getTargetSpeedKmh(t) > 255;

  return {
    curve,
    length,
    halfWidth: AUSTRIA_HALF_WIDTH,
    kerbWidth: AUSTRIA_KERB_WIDTH,
    curvatureProfile,
    smoothedSpeed,
    racingLineProfile,
    getTargetSpeedKmh,
    getCurvatureAt,
    getIdealLaneAt,
    isStraightAt,
  };
}
