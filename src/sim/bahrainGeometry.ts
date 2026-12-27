import * as THREE from 'three';
import { smoothClosedCenterline } from './centerlineSmooth';

export const BAHRAIN_HALF_WIDTH = 6.5; // 13m wide asphalt (white line to white line)
export const BAHRAIN_KERB_WIDTH = 1.4;
export const BAHRAIN_SPEED_BINS = 360;

export interface BahrainTrackProfile {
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
 * Pure-math Bahrain International Circuit (Sakhir, Bahrain GP) 1:1 geometry on the real 15-turn
 * Grand Prix layout (5.412 km, clockwise), real-world racing line and physics-based speed envelope.
 * Shared between the Three.js 3D renderer (bahrainTrack.ts), raceScene AI and the headless audit
 * / training scripts so everything matches live gameplay 1:1.
 *
 * Real-world reference (formula1.com / Wikipedia "Bahrain International Circuit"):
 *  - Length 5,412 m | 15 turns | 57 laps = 308.484 km | 3 DRS zones (T15->T1, T3->T4, T10->T11).
 *  - Centreline digitised from the Wikimedia Commons official Grand Prix layout SVG map
 *    ("Bahrain International Circuit--Grand Prix Layout.svg"), scaled to exactly 5,412 m.
 *    S/F at t = 0.06 (same convention as Austria / Red Bull Ring), elevation compressed ~0.30x
 *    (S/F 0 m, T4 uphill hairpin +3.4 m, T10 off-camber low point -1.1 m).
 *
 * Turn map (t = lap fraction after S/F @ 0.06):
 *   T1  Michael Schumacher     RIGHT heavy brake  t=0.1444  (R ~ 32 m)
 *   T2  left kink              LEFT  fast         t=0.1639  (R ~ 67 m)
 *   T3  right kink             RIGHT flat-out     t=0.1833  (R ~ 153 m)
 *   T4  uphill hairpin         RIGHT             t=0.2917  (R ~ 42 m)
 *   T5  fast left              LEFT              t=0.3417  (R ~ 188 m)
 *   T6  right                  RIGHT             t=0.3611  (R ~ 69 m)
 *   T7  left                   LEFT              t=0.3833  (R ~ 80 m)
 *   T8  hairpin                RIGHT             t=0.4306  (R ~ 31 m)
 *   T9  left                   LEFT              t=0.5000  (R ~ 89 m)
 *   T10 off-camber left        LEFT              t=0.5167  (R ~ 34 m)
 *   T11 back straight hairpin  LEFT              t=0.6500  (R ~ 53 m)
 *   T12 right                  RIGHT             t=0.7111  (R ~ 119 m)
 *   T13 right                  RIGHT             t=0.7750  (R ~ 53 m)
 *   T14 right                  RIGHT             t=0.9222  (R ~ 44 m)
 *   T15 final corner           RIGHT             t=0.9380  (R ~ 150 m)
 */
export function buildBahrainTrackProfile(): BahrainTrackProfile {
  const rawPoints = [
    new THREE.Vector3(186.17, 0.00, 383.42), new THREE.Vector3(171.13, 0.00, 383.48), new THREE.Vector3(156.08, 0.00, 383.54),
    new THREE.Vector3(141.03, 0.00, 383.61), new THREE.Vector3(125.98, 0.00, 383.67), new THREE.Vector3(110.94, 0.00, 383.72),
    new THREE.Vector3(95.89, 0.00, 383.78), new THREE.Vector3(80.84, 0.00, 383.83), new THREE.Vector3(65.79, 0.00, 383.88),
    new THREE.Vector3(50.75, 0.00, 383.92), new THREE.Vector3(35.70, 0.00, 383.97), new THREE.Vector3(20.65, 0.00, 384.02),
    new THREE.Vector3(5.60, 0.00, 384.06), new THREE.Vector3(-9.45, 0.00, 384.10), new THREE.Vector3(-24.49, 0.00, 384.14),
    new THREE.Vector3(-39.54, 0.00, 384.18), new THREE.Vector3(-54.59, 0.00, 384.22), new THREE.Vector3(-69.64, 0.00, 384.26),
    new THREE.Vector3(-84.68, 0.00, 384.30), new THREE.Vector3(-99.73, 0.00, 384.34), new THREE.Vector3(-114.78, 0.00, 384.38),
    new THREE.Vector3(-129.83, 0.00, 384.42), new THREE.Vector3(-144.88, 0.00, 384.45), new THREE.Vector3(-159.92, 0.00, 384.48),
    new THREE.Vector3(-174.97, 0.00, 384.50), new THREE.Vector3(-190.02, 0.00, 384.51), new THREE.Vector3(-205.07, 0.00, 384.51),
    new THREE.Vector3(-220.11, 0.00, 384.50), new THREE.Vector3(-235.16, 0.00, 384.48), new THREE.Vector3(-250.21, 0.00, 384.45),
    new THREE.Vector3(-265.26, 0.00, 384.42), new THREE.Vector3(-280.31, 0.00, 384.38), new THREE.Vector3(-295.35, 0.00, 384.34),
    new THREE.Vector3(-310.40, 0.00, 384.29), new THREE.Vector3(-325.45, 0.00, 384.23), new THREE.Vector3(-340.50, 0.00, 384.18),
    new THREE.Vector3(-355.54, 0.00, 384.12), new THREE.Vector3(-370.59, 0.00, 384.06), new THREE.Vector3(-385.64, 0.00, 384.00),
    new THREE.Vector3(-400.69, 0.00, 383.93), new THREE.Vector3(-415.74, 0.00, 383.87), new THREE.Vector3(-430.78, 0.00, 383.81),
    new THREE.Vector3(-445.83, -0.01, 383.75), new THREE.Vector3(-460.88, -0.04, 383.69), new THREE.Vector3(-475.93, -0.11, 383.64),
    new THREE.Vector3(-490.97, -0.19, 383.59), new THREE.Vector3(-506.02, -0.28, 383.55), new THREE.Vector3(-521.07, -0.38, 383.61),
    new THREE.Vector3(-536.11, -0.48, 384.00), new THREE.Vector3(-551.15, -0.56, 384.45), new THREE.Vector3(-566.20, -0.64, 384.61),
    new THREE.Vector3(-581.24, -0.68, 384.09), new THREE.Vector3(-594.78, -0.70, 379.89), new THREE.Vector3(-597.43, -0.68, 365.31),
    new THREE.Vector3(-588.19, -0.63, 353.81), new THREE.Vector3(-577.88, -0.56, 342.85), new THREE.Vector3(-567.80, -0.49, 331.69),
    new THREE.Vector3(-557.86, -0.42, 320.39), new THREE.Vector3(-548.31, -0.37, 308.76), new THREE.Vector3(-542.32, -0.35, 295.30),
    new THREE.Vector3(-544.50, -0.30, 280.54), new THREE.Vector3(-549.74, -0.17, 266.43), new THREE.Vector3(-555.26, 0.01, 252.44),
    new THREE.Vector3(-560.88, 0.20, 238.48), new THREE.Vector3(-566.42, 0.37, 224.49), new THREE.Vector3(-571.70, 0.50, 210.40),
    new THREE.Vector3(-576.09, 0.55, 196.02), new THREE.Vector3(-577.25, 0.56, 181.05), new THREE.Vector3(-576.13, 0.59, 166.05),
    new THREE.Vector3(-574.31, 0.65, 151.11), new THREE.Vector3(-572.49, 0.72, 136.17), new THREE.Vector3(-570.60, 0.80, 121.25),
    new THREE.Vector3(-568.66, 0.90, 106.32), new THREE.Vector3(-566.69, 1.00, 91.40), new THREE.Vector3(-564.72, 1.11, 76.49),
    new THREE.Vector3(-562.76, 1.23, 61.57), new THREE.Vector3(-560.82, 1.35, 46.64), new THREE.Vector3(-558.88, 1.47, 31.72),
    new THREE.Vector3(-556.95, 1.59, 16.80), new THREE.Vector3(-555.01, 1.71, 1.88), new THREE.Vector3(-553.07, 1.81, -13.05),
    new THREE.Vector3(-551.13, 1.92, -27.97), new THREE.Vector3(-549.19, 2.00, -42.89), new THREE.Vector3(-547.24, 2.08, -57.81),
    new THREE.Vector3(-545.28, 2.14, -72.73), new THREE.Vector3(-543.32, 2.18, -87.65), new THREE.Vector3(-541.34, 2.20, -102.57),
    new THREE.Vector3(-539.35, 2.20, -117.48), new THREE.Vector3(-537.34, 2.23, -132.40), new THREE.Vector3(-535.32, 2.26, -147.31),
    new THREE.Vector3(-533.29, 2.32, -162.22), new THREE.Vector3(-531.24, 2.38, -177.13), new THREE.Vector3(-529.18, 2.46, -192.03),
    new THREE.Vector3(-527.10, 2.55, -206.94), new THREE.Vector3(-525.02, 2.64, -221.84), new THREE.Vector3(-522.94, 2.73, -236.74),
    new THREE.Vector3(-520.84, 2.83, -251.64), new THREE.Vector3(-518.75, 2.92, -266.54), new THREE.Vector3(-516.65, 3.02, -281.44),
    new THREE.Vector3(-514.54, 3.10, -296.35), new THREE.Vector3(-512.44, 3.19, -311.25), new THREE.Vector3(-510.45, 3.26, -326.16),
    new THREE.Vector3(-508.42, 3.32, -341.07), new THREE.Vector3(-505.91, 3.36, -355.91), new THREE.Vector3(-502.47, 3.39, -370.54),
    new THREE.Vector3(-492.59, 3.40, -380.87), new THREE.Vector3(-477.98, 3.40, -384.42), new THREE.Vector3(-463.15, 3.38, -382.62),
    new THREE.Vector3(-449.22, 3.36, -376.99), new THREE.Vector3(-436.80, 3.33, -368.55), new THREE.Vector3(-426.45, 3.30, -357.66),
    new THREE.Vector3(-417.85, 3.26, -345.33), new THREE.Vector3(-410.06, 3.22, -332.45), new THREE.Vector3(-401.19, 3.17, -320.31),
    new THREE.Vector3(-391.36, 3.13, -308.92), new THREE.Vector3(-380.78, 3.08, -298.22), new THREE.Vector3(-370.04, 3.04, -287.69),
    new THREE.Vector3(-359.14, 2.99, -277.31), new THREE.Vector3(-348.11, 2.95, -267.07), new THREE.Vector3(-336.96, 2.92, -256.96),
    new THREE.Vector3(-325.82, 2.89, -246.85), new THREE.Vector3(-314.60, 2.87, -236.83), new THREE.Vector3(-303.16, 2.85, -227.05),
    new THREE.Vector3(-291.35, 2.85, -217.72), new THREE.Vector3(-278.80, 2.82, -209.49), new THREE.Vector3(-264.59, 2.75, -204.58),
    new THREE.Vector3(-250.25, 2.65, -200.00), new THREE.Vector3(-235.82, 2.55, -195.75), new THREE.Vector3(-222.02, 2.45, -189.85),
    new THREE.Vector3(-210.87, 2.38, -179.85), new THREE.Vector3(-202.60, 2.35, -167.30), new THREE.Vector3(-196.64, 2.33, -153.52),
    new THREE.Vector3(-195.06, 2.26, -138.61), new THREE.Vector3(-195.98, 2.17, -123.59), new THREE.Vector3(-197.99, 2.07, -108.69),
    new THREE.Vector3(-200.39, 1.97, -93.83), new THREE.Vector3(-202.03, 1.89, -78.87), new THREE.Vector3(-201.51, 1.82, -63.88),
    new THREE.Vector3(-197.14, 1.80, -49.52), new THREE.Vector3(-189.05, 1.80, -36.92), new THREE.Vector3(-178.07, 1.81, -26.64),
    new THREE.Vector3(-166.55, 1.83, -16.97), new THREE.Vector3(-154.72, 1.85, -7.67), new THREE.Vector3(-142.64, 1.87, 1.30),
    new THREE.Vector3(-130.37, 1.90, 10.02), new THREE.Vector3(-117.99, 1.93, 18.57), new THREE.Vector3(-105.55, 1.96, 27.04),
    new THREE.Vector3(-93.10, 1.99, 35.49), new THREE.Vector3(-80.69, 2.02, 44.00), new THREE.Vector3(-68.36, 2.05, 52.62),
    new THREE.Vector3(-56.07, 2.08, 61.30), new THREE.Vector3(-43.63, 2.10, 69.78), new THREE.Vector3(-31.32, 2.12, 78.43),
    new THREE.Vector3(-19.46, 2.14, 87.68), new THREE.Vector3(-10.36, 2.15, 99.44), new THREE.Vector3(-11.60, 2.15, 114.09),
    new THREE.Vector3(-23.66, 2.14, 122.47), new THREE.Vector3(-38.37, 2.11, 125.34), new THREE.Vector3(-53.39, 2.07, 124.60),
    new THREE.Vector3(-68.34, 2.02, 122.95), new THREE.Vector3(-83.30, 1.96, 121.28), new THREE.Vector3(-98.25, 1.90, 119.58),
    new THREE.Vector3(-113.20, 1.83, 117.86), new THREE.Vector3(-128.15, 1.77, 116.14), new THREE.Vector3(-143.09, 1.72, 114.39),
    new THREE.Vector3(-158.04, 1.67, 112.65), new THREE.Vector3(-172.99, 1.63, 110.90), new THREE.Vector3(-187.93, 1.61, 109.17),
    new THREE.Vector3(-202.88, 1.60, 107.44), new THREE.Vector3(-217.83, 1.58, 105.73), new THREE.Vector3(-232.79, 1.53, 104.05),
    new THREE.Vector3(-247.74, 1.47, 102.38), new THREE.Vector3(-262.70, 1.39, 100.77), new THREE.Vector3(-277.67, 1.30, 99.18),
    new THREE.Vector3(-292.63, 1.21, 97.63), new THREE.Vector3(-307.61, 1.12, 96.15), new THREE.Vector3(-322.59, 1.04, 94.70),
    new THREE.Vector3(-337.57, 0.96, 93.32), new THREE.Vector3(-352.57, 0.90, 93.16), new THREE.Vector3(-367.25, 0.86, 96.39),
    new THREE.Vector3(-381.24, 0.85, 101.85), new THREE.Vector3(-393.71, 0.72, 110.22), new THREE.Vector3(-404.17, 0.39, 121.01),
    new THREE.Vector3(-413.40, -0.05, 132.90), new THREE.Vector3(-421.95, -0.48, 145.27), new THREE.Vector3(-430.44, -0.81, 157.70),
    new THREE.Vector3(-434.08, -0.95, 171.52), new THREE.Vector3(-421.35, -0.95, 178.21), new THREE.Vector3(-406.40, -0.95, 179.92),
    new THREE.Vector3(-391.43, -0.96, 181.50), new THREE.Vector3(-376.46, -0.96, 182.96), new THREE.Vector3(-361.47, -0.97, 184.33),
    new THREE.Vector3(-346.48, -0.98, 185.62), new THREE.Vector3(-331.48, -0.98, 186.87), new THREE.Vector3(-316.49, -0.99, 188.09),
    new THREE.Vector3(-301.48, -1.00, 189.18), new THREE.Vector3(-286.44, -1.01, 189.69), new THREE.Vector3(-271.39, -1.02, 189.77),
    new THREE.Vector3(-256.34, -1.03, 189.79), new THREE.Vector3(-241.30, -1.04, 189.81), new THREE.Vector3(-226.25, -1.05, 189.84),
    new THREE.Vector3(-211.20, -1.06, 189.86), new THREE.Vector3(-196.15, -1.07, 189.89), new THREE.Vector3(-181.10, -1.08, 189.92),
    new THREE.Vector3(-166.06, -1.08, 189.95), new THREE.Vector3(-151.01, -1.09, 189.98), new THREE.Vector3(-135.96, -1.09, 190.01),
    new THREE.Vector3(-120.91, -1.10, 190.04), new THREE.Vector3(-105.87, -1.10, 190.07), new THREE.Vector3(-90.82, -1.10, 190.09),
    new THREE.Vector3(-75.77, -1.10, 190.12), new THREE.Vector3(-60.72, -1.09, 190.14), new THREE.Vector3(-45.67, -1.09, 190.16),
    new THREE.Vector3(-30.63, -1.08, 190.17), new THREE.Vector3(-15.58, -1.07, 190.18), new THREE.Vector3(-0.53, -1.06, 190.19),
    new THREE.Vector3(14.52, -1.05, 190.19), new THREE.Vector3(29.56, -1.04, 190.19), new THREE.Vector3(44.61, -1.02, 190.18),
    new THREE.Vector3(59.66, -1.01, 190.16), new THREE.Vector3(74.71, -1.00, 190.14), new THREE.Vector3(89.76, -0.98, 190.11),
    new THREE.Vector3(104.80, -0.97, 190.07), new THREE.Vector3(119.85, -0.95, 190.03), new THREE.Vector3(134.90, -0.94, 189.97),
    new THREE.Vector3(149.95, -0.92, 189.91), new THREE.Vector3(164.99, -0.91, 189.84), new THREE.Vector3(180.04, -0.90, 189.76),
    new THREE.Vector3(195.09, -0.89, 189.66), new THREE.Vector3(210.14, -0.88, 189.56), new THREE.Vector3(225.18, -0.87, 189.44),
    new THREE.Vector3(240.23, -0.86, 189.31), new THREE.Vector3(255.28, -0.85, 189.18), new THREE.Vector3(270.08, -0.85, 187.05),
    new THREE.Vector3(282.68, -0.85, 179.08), new THREE.Vector3(289.94, -0.85, 166.06), new THREE.Vector3(293.55, -0.84, 151.47),
    new THREE.Vector3(295.43, -0.82, 136.54), new THREE.Vector3(295.45, -0.80, 121.51), new THREE.Vector3(292.33, -0.78, 106.83),
    new THREE.Vector3(287.18, -0.75, 92.69), new THREE.Vector3(281.00, -0.72, 78.98), new THREE.Vector3(274.10, -0.69, 65.61),
    new THREE.Vector3(265.18, -0.65, 53.52), new THREE.Vector3(254.79, -0.61, 42.64), new THREE.Vector3(243.79, -0.57, 32.38),
    new THREE.Vector3(231.83, -0.54, 23.26), new THREE.Vector3(218.94, -0.50, 15.51), new THREE.Vector3(205.37, -0.47, 9.03),
    new THREE.Vector3(191.25, -0.43, 3.83), new THREE.Vector3(176.89, -0.40, -0.68), new THREE.Vector3(162.46, -0.37, -4.93),
    new THREE.Vector3(148.07, -0.35, -9.32), new THREE.Vector3(133.64, -0.33, -13.58), new THREE.Vector3(120.02, -0.31, -19.91),
    new THREE.Vector3(107.58, -0.30, -28.36), new THREE.Vector3(96.06, -0.30, -38.03), new THREE.Vector3(85.54, -0.30, -48.78),
    new THREE.Vector3(76.52, -0.29, -60.80), new THREE.Vector3(70.05, -0.27, -74.36), new THREE.Vector3(64.97, -0.25, -88.52),
    new THREE.Vector3(60.76, -0.22, -102.97), new THREE.Vector3(57.12, -0.19, -117.57), new THREE.Vector3(55.57, -0.16, -132.49),
    new THREE.Vector3(57.03, -0.12, -147.45), new THREE.Vector3(60.74, -0.08, -162.02), new THREE.Vector3(65.83, -0.04, -176.18),
    new THREE.Vector3(71.54, 0.00, -190.10), new THREE.Vector3(77.52, 0.05, -203.91), new THREE.Vector3(83.47, 0.09, -217.73),
    new THREE.Vector3(89.25, 0.13, -231.62), new THREE.Vector3(95.07, 0.17, -245.50), new THREE.Vector3(101.11, 0.21, -259.28),
    new THREE.Vector3(107.60, 0.24, -272.86), new THREE.Vector3(114.78, 0.27, -286.08), new THREE.Vector3(124.11, 0.30, -297.84),
    new THREE.Vector3(135.18, 0.32, -308.03), new THREE.Vector3(147.25, 0.34, -317.00), new THREE.Vector3(160.83, 0.35, -323.35),
    new THREE.Vector3(175.77, 0.35, -324.23), new THREE.Vector3(190.30, 0.35, -320.96), new THREE.Vector3(202.09, 0.35, -311.61),
    new THREE.Vector3(212.53, 0.36, -300.83), new THREE.Vector3(221.04, 0.36, -288.42), new THREE.Vector3(229.41, 0.37, -275.91),
    new THREE.Vector3(237.68, 0.38, -263.34), new THREE.Vector3(245.85, 0.38, -250.71), new THREE.Vector3(253.95, 0.39, -238.02),
    new THREE.Vector3(261.97, 0.40, -225.29), new THREE.Vector3(269.94, 0.41, -212.53), new THREE.Vector3(277.86, 0.42, -199.74),
    new THREE.Vector3(285.76, 0.43, -186.93), new THREE.Vector3(293.64, 0.45, -174.11), new THREE.Vector3(301.50, 0.46, -161.28),
    new THREE.Vector3(309.36, 0.47, -148.44), new THREE.Vector3(317.18, 0.48, -135.59), new THREE.Vector3(325.01, 0.50, -122.73),
    new THREE.Vector3(332.81, 0.51, -109.87), new THREE.Vector3(340.60, 0.52, -96.99), new THREE.Vector3(348.38, 0.53, -84.11),
    new THREE.Vector3(356.15, 0.54, -71.23), new THREE.Vector3(363.91, 0.55, -58.33), new THREE.Vector3(371.66, 0.56, -45.44),
    new THREE.Vector3(379.41, 0.57, -32.54), new THREE.Vector3(387.16, 0.58, -19.64), new THREE.Vector3(394.90, 0.58, -6.73),
    new THREE.Vector3(402.63, 0.59, 6.18), new THREE.Vector3(410.37, 0.59, 19.08), new THREE.Vector3(418.11, 0.60, 31.99),
    new THREE.Vector3(425.85, 0.60, 44.89), new THREE.Vector3(433.59, 0.60, 57.79), new THREE.Vector3(441.34, 0.60, 70.69),
    new THREE.Vector3(449.10, 0.60, 83.59), new THREE.Vector3(456.86, 0.61, 96.48), new THREE.Vector3(464.63, 0.61, 109.36),
    new THREE.Vector3(472.41, 0.62, 122.25), new THREE.Vector3(480.18, 0.63, 135.13), new THREE.Vector3(487.96, 0.64, 148.01),
    new THREE.Vector3(495.74, 0.65, 160.89), new THREE.Vector3(503.53, 0.66, 173.77), new THREE.Vector3(511.32, 0.67, 186.64),
    new THREE.Vector3(519.13, 0.68, 199.51), new THREE.Vector3(526.95, 0.69, 212.36), new THREE.Vector3(534.79, 0.70, 225.21),
    new THREE.Vector3(542.66, 0.71, 238.03), new THREE.Vector3(550.67, 0.71, 250.77), new THREE.Vector3(558.78, 0.72, 263.45),
    new THREE.Vector3(566.91, 0.73, 276.11), new THREE.Vector3(574.99, 0.74, 288.80), new THREE.Vector3(582.92, 0.74, 301.59),
    new THREE.Vector3(590.64, 0.75, 314.51), new THREE.Vector3(597.16, 0.75, 327.99), new THREE.Vector3(596.40, 0.75, 342.89),
    new THREE.Vector3(587.31, 0.72, 354.09), new THREE.Vector3(574.00, 0.65, 361.10), new THREE.Vector3(560.20, 0.56, 367.09),
    new THREE.Vector3(546.15, 0.47, 372.46), new THREE.Vector3(531.94, 0.41, 377.42), new THREE.Vector3(517.20, 0.40, 380.34),
    new THREE.Vector3(502.17, 0.39, 380.87), new THREE.Vector3(487.12, 0.37, 381.05), new THREE.Vector3(472.07, 0.35, 381.23),
    new THREE.Vector3(457.03, 0.32, 381.40), new THREE.Vector3(441.98, 0.29, 381.56), new THREE.Vector3(426.93, 0.26, 381.71),
    new THREE.Vector3(411.89, 0.23, 381.86), new THREE.Vector3(396.84, 0.20, 382.00), new THREE.Vector3(381.79, 0.17, 382.13),
    new THREE.Vector3(366.74, 0.16, 382.26), new THREE.Vector3(351.70, 0.15, 382.39), new THREE.Vector3(336.65, 0.15, 382.51),
    new THREE.Vector3(321.60, 0.14, 382.61), new THREE.Vector3(306.56, 0.13, 382.72), new THREE.Vector3(291.51, 0.11, 382.83),
    new THREE.Vector3(276.46, 0.09, 382.92), new THREE.Vector3(261.41, 0.07, 383.01), new THREE.Vector3(246.37, 0.05, 383.10),
    new THREE.Vector3(231.32, 0.03, 383.19), new THREE.Vector3(216.27, 0.01, 383.26), new THREE.Vector3(201.22, 0.00, 383.34),
  ];

  // v0.3.4: heading-domain Gaussian smoothing (sigma 24 m) + arc-length re-sample to 720 control
  // points, rebuilt as a centripetal Catmull-Rom. rawPoints are already at real-world metre scale
  // (polyline 5409.4 m), so XZ length is scaled to exactly 5412 m while y keeps the 0.30x
  // elevation compression. The old raw spline had Rmin 3.92 m at T10 (kappa*lane > 1 -> the
  // visual arc-following offset reversed and the car stalled for a frame); the smoothed
  // centerline is Rmin 27.2 m / kappa 0.037 /m with 15 deg vertex deflection.
  const rawCurve = new THREE.CatmullRomCurve3(rawPoints, true, 'catmullrom', 0.35);
  rawCurve.arcLengthDivisions = 1600;
  rawCurve.updateArcLengths();
  const scaledPoints = smoothClosedCenterline(rawCurve, 5412, 24, 720, 0.3);
  const curve = new THREE.CatmullRomCurve3(scaledPoints, true, 'centripetal');
  curve.arcLengthDivisions = 1600;
  curve.updateArcLengths();
  const length = curve.getLength();

  const N = BAHRAIN_SPEED_BINS;
  const ds = length / N;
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

  // ---- Authentic Real-World Bahrain International Circuit 15-Turn F1 Racing Line
  // 47 corner-by-corner Out -> Late-Apex Kerb -> Full-Width Exit anchors mapped onto the real 1:1
  // layout's corner positions (2 inner tyres on the red-white kerb up to ±6.78 m, outer 2 tyres
  // cleanly inside the 6.50 m white line -> 100% FIA legal), interpolated with periodic
  // Catmull-Rom + 2-pass curvature smoothing.
  // Sign convention: lane < 0 = LEFT edge, lane > 0 = RIGHT edge; c < 0 = RIGHT turn, c > 0 = LEFT turn.
  const maxLineLane = BAHRAIN_HALF_WIDTH + 0.28; // 6.78m (0.67m inside FIA 7.45m 4-wheels-off limit)
  const bahrainWaypoints: [number, number][] = [
    // Hold the outside line from the final corner to T1 across the lap seam.
    [0.0100, -4.65],
    [0.0600, -4.70],
    [0.1120, -5.00],
    [0.1290, -6.15],
    [0.1444, 6.78],
    [0.1560, -3.50],
    [0.1639, -6.78],
    [0.1735, 3.80],
    [0.1833, 6.78],
    [0.2010, -4.60],
    [0.2350, -2.20],
    [0.2680, -6.10],
    [0.2917, 6.78],
    [0.3060, -3.90],
    [0.3250, 4.50],
    [0.3417, -4.50],
    [0.3525, 4.80],
    [0.3611, 6.72],
    [0.3720, -1.80],
    [0.3833, -6.78],
    [0.3960, 4.70],
    [0.4160, -5.80],
    [0.4306, 6.78],
    [0.4480, -3.80],
    [0.4820, 4.60],
    [0.5000, -6.50],
    [0.5080, -3.80],
    [0.5167, -6.78],
    [0.5320, 6.30],
    [0.5700, 5.35],
    [0.6280, 6.05],
    [0.6400, 6.15],
    [0.6500, -6.78],
    [0.6680, 6.25],
    [0.6900, 2.20],
    [0.6990, -5.20],
    [0.7111, 6.55],
    [0.7400, 0.80],
    [0.7570, -5.60],
    [0.7750, 6.78],
    [0.7960, -6.20],
    [0.8400, -5.35],
    [0.9050, -6.15],
    [0.9222, 6.78],
    [0.9380, 3.20],
    [0.9580, -5.40],
    [0.9850, -4.60],
  ];

  // Periodic Catmull-Rom interpolation across Bahrain waypoints -> C1 smooth 360-bin racing line
  const wpN = bahrainWaypoints.length;
  const rawLine = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const t = i / N;
    // Find surrounding segment [k, k+1] on circular t in [0, 1)
    let k = wpN - 1;
    for (let j = 0; j < wpN; j++) {
      const t0 = bahrainWaypoints[j][0];
      const t1w = bahrainWaypoints[(j + 1) % wpN][0];
      if (t0 < t1w) {
        if (t >= t0 && t < t1w) {
          k = j;
          break;
        }
      } else {
        if (t >= t0 || t < t1w) {
          k = j;
          break;
        }
      }
    }
    const t0 = bahrainWaypoints[k][0];
    const t1w = bahrainWaypoints[(k + 1) % wpN][0];
    const segSpan = t1w > t0 ? t1w - t0 : 1 - t0 + t1w;
    const rel = t >= t0 ? t - t0 : 1 - t0 + t;
    const u = THREE.MathUtils.clamp(rel / Math.max(1e-5, segSpan), 0, 1);

    const y0 = bahrainWaypoints[(k - 1 + wpN) % wpN][1];
    const y1 = bahrainWaypoints[k][1];
    const y2 = bahrainWaypoints[(k + 1) % wpN][1];
    const y3 = bahrainWaypoints[(k + 2) % wpN][1];

    // Monotone-safe Catmull-Rom blend (tension = 0.5) prevents overshoot past kerb limits!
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
  // ---- Feasible Smooth Racing Line (v0.3.3): the old "must touch every apex kerb" anchors demanded
  // impossible lateral speeds between close apexes (up to 13 m/s at T12 entry). Apply a speed-scheduled
  // zero-phase low-pass (tau 0.45 s) + 0.90 kerb-width scale so the line becomes physically followable
  // (max lateral speed demand ~4.9 m/s): cars still clip near the apex but are no longer forced to
  // touch the kerb every corner, which removes the stiff/snapping cornering feel.
  const roughV = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const rEff = (4 * ds) / Math.max(1e-4, Math.abs(curvatureProfile[i]));
    let vG = 280;
    let vC = 280;
    for (let it = 0; it < 2; it++) {
      vC = Math.min(332, Math.sqrt((8.55 + 0.00033 * vG * vG) * rEff) * 3.6);
      vG = vC;
    }
    roughV[i] = Math.max(70, vC) / 3.6;
  }
  const dtBin = new Float32Array(N);
  for (let i = 0; i < N; i++) dtBin[i] = ds / Math.max(8, roughV[i]);
  let feasible = Float32Array.from(lane);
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

  // ---- Physics-Based Friction-Circle Velocity Envelope (real Bahrain corner radii!)
  // v = sqrt(aLat(v) * R_eff), with downforce growing lateral grip with speed:
  //   aLat(v) = 8.55 + 0.00033 * v^2 (m/s^2), Vmax 332 km/h.
  // R_eff blends the centreline curvature with the racing-line curvature (effK), so every one of
  // the 15 real corners gets its own apex speed instead of a flat hairpin floor.
  // Raw physics model lands at 93.46 s (avg 208.4 km/h, apex 75-241 km/h, top 332 km/h) and is then
  // calibrated by a uniform ~0.9655 pace scale to a 96.8 s clean baseline; race fuel/tyre/wear physics
  // then yields realistic 1:33-1:34 fastest laps and 1:38-1:39 race averages.
  const invDs2 = 1 / (ds * ds);
  const blendedAngles = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const nPrev = racingLineProfile[(i - 1 + N) % N];
    const nNext = racingLineProfile[(i + 1) % N];
    const d2n = (nNext - 2 * racingLineProfile[i] + nPrev) * invDs2;
    const effK = Math.abs(curvatureProfile[i] / (4 * ds) - d2n * 0.65);
    const effAngle = effK * (4 * ds);
    blendedAngles[i] = Math.abs(curvatureProfile[i]) * 0.55 + effAngle * 0.45;
  }
  const vMs = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const rEff = (4 * ds) / Math.max(1e-4, blendedAngles[i]);
    let vGuess = 332;
    let vC = 332;
    for (let it = 0; it < 3; it++) {
      const aLat = 8.55 + 0.00033 * vGuess * vGuess;
      vC = Math.min(332, Math.sqrt(aLat * rEff) * 3.6);
      vGuess = vC;
    }
    vMs[i] = Math.max(72, vC) / 3.6;
  }

  // Forward-Backward physical speed solver (31 m/s^2 F1 braking, 12.5 m/s^2 acceleration)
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

  // Calibrate the clean envelope to the 96.8 s Bahrain baseline (uniform 0.96545 pace scale, the same
  // "race-fuel + used tyres" offset the old 93.5 s baseline had): raceScene fuel/tyre/wear physics on
  // top then yields real 1:33-1:34 fastest laps and 1:38-1:39 race averages on the 1:1 layout.
  let rawLapSec = 0;
  for (let i = 0; i < N; i++) rawLapSec += ds / (smoothedSpeed[i] / 3.6);
  const paceScale = rawLapSec / 96.8;
  for (let i = 0; i < N; i++) {
    smoothedSpeed[i] = THREE.MathUtils.clamp(smoothedSpeed[i] * paceScale, 70, 334);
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
    halfWidth: BAHRAIN_HALF_WIDTH,
    kerbWidth: BAHRAIN_KERB_WIDTH,
    curvatureProfile,
    smoothedSpeed,
    racingLineProfile,
    getTargetSpeedKmh,
    getCurvatureAt,
    getIdealLaneAt,
    isStraightAt,
  };
}
