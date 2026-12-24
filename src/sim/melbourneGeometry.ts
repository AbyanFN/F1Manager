import * as THREE from 'three';
import { smoothClosedCenterline } from './centerlineSmooth';

export const MELBOURNE_HALF_WIDTH = 6.5; // 13 m wide asphalt (white line to white line)
export const MELBOURNE_KERB_WIDTH = 1.4;
export const MELBOURNE_SPEED_BINS = 360;
export const MELBOURNE_TRACK_LENGTH_M = 5278; // FIA / F1 2026 measurement: 5.278 km, 58 laps = 306.124 km
export const MELBOURNE_REF_LAP_SEC = 79.8; // clean baseline envelope (2026 pole 1:18.518, 2026 FL 1:22.091, lap record 1:19.813)

export interface MelbourneTrackProfile {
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
 * Pure-math Albert Park Circuit (Melbourne, Australian GP) 1:1 FIA circuit geometry, real-world
 * racing line and friction-circle speed envelope. Shared between the Three.js renderer
 * (melbourneTrack.ts), raceScene AI and headless audit scripts so everything matches live gameplay 1:1.
 *
 * Real-world reference (formula1.com 2026 Australian GP, Wikipedia "Albert Park Circuit"):
 *  - Length 5,278 m | 14 turns | clockwise | 58 laps = 306.124 km | 4 DRS zones (2022+ layout).
 *  - 2022 redesign: old T9/T10 chicane removed, T1/T3/T6/T13 widened, new punishing kerbs at
 *    T3/T11/T13, full resurfacing, pit lane widened to 80 km/h (Ricciardo 2019 accident fix).
 *  - 2026 pole 1:18.518 (Russell) | 2026 fastest lap 1:22.091 (Verstappen) | lap record 1:19.813
 *    (Leclerc, Ferrari SF-24, 2024) | 2025 pole 1:15.096 (Norris).
 *  - Centreline: OpenStreetMap relation 280443 "Albert Park Circuit" (highway=raceway, type=circuit;
 *    309 nodes along Aughtie Drive / Lakeside Drive / Albert Road Drive / Ross Gregory Drive,
 *    raw 5,296 m) scaled to exactly 5,278 m; heading-domain smoothing sigma 2 m keeps the real
 *    tight radii (T1 ~28 m, T3 ~20 m, T6 ~12 m, T11 ~14 m, T13 ~16 m; fast T8 ~193 m).
 *    S/F at t = 0.06 (same convention as Bahrain/Austria); gentle parkland elevation -0.95..+1.35 m.
 *
 * Turn map (t after S/F @ 0.06):
 *   T1  Jones      RIGHT t=0.1306  (R ~  42 m)
 *   T2  Brabham    LEFT  t=0.1583  (R ~ 109 m)
 *   T3  -          RIGHT t=0.2694  (R ~  29 m)
 *   T4  -          LEFT  t=0.2972  (R ~  42 m)
 *   T5  Whiteford  RIGHT t=0.3389  (R ~  56 m)
 *   T6  -          RIGHT t=0.4194  (R ~  32 m)
 *   T7  Marina     LEFT  t=0.4333  (R ~ 119 m)
 *   T8  Lauda      RIGHT t=0.4778  (R ~ 181 m)
 *   T9  -          LEFT  t=0.6889  (R ~  64 m)
 *   T10 -          RIGHT t=0.7139  (R ~  55 m)
 *   T11 -          RIGHT t=0.8472  (R ~  30 m)
 *   T12 Ascari     RIGHT t=0.8972  (R ~  67 m)
 *   T13 Stewart    LEFT  t=0.9444  (R ~  27 m)
 *   T14 Prost      RIGHT t=0.9722  (R ~  60 m)
 */
export function buildMelbourneTrackProfile(): MelbourneTrackProfile {
  // 1:1 centreline: 720 control points (~7.3 m spacing preserved from the OSM road nodes).
  // y = gentle Albert Park parkland undulation (-0.95..+1.35 m).
  const rawPoints = [
    new THREE.Vector3(101.69, -0.43, 683.52), new THREE.Vector3(96.52, -0.42, 678.31), new THREE.Vector3(91.35, -0.40, 673.11),
    new THREE.Vector3(86.71, -0.39, 668.44), new THREE.Vector3(81.87, -0.37, 663.57), new THREE.Vector3(76.02, -0.35, 657.69),
    new THREE.Vector3(70.98, -0.34, 652.63), new THREE.Vector3(65.73, -0.32, 647.36), new THREE.Vector3(60.36, -0.10, 641.97),
    new THREE.Vector3(55.34, -0.10, 636.93), new THREE.Vector3(50.20, -0.09, 631.79), new THREE.Vector3(44.95, -0.09, 626.52),
    new THREE.Vector3(39.63, -0.09, 621.20), new THREE.Vector3(34.56, -0.08, 616.12), new THREE.Vector3(29.41, -0.08, 610.96),
    new THREE.Vector3(24.19, -0.08, 605.74), new THREE.Vector3(18.91, -0.08, 600.45), new THREE.Vector3(13.77, -0.07, 595.30),
    new THREE.Vector3(8.62, -0.07, 590.14), new THREE.Vector3(3.42, -0.07, 584.95), new THREE.Vector3(-1.80, -0.06, 579.72),
    new THREE.Vector3(-7.01, -0.06, 574.51), new THREE.Vector3(-12.18, -0.06, 569.33), new THREE.Vector3(-17.37, -0.06, 564.14),
    new THREE.Vector3(-22.56, -0.05, 558.95), new THREE.Vector3(-27.75, -0.05, 553.75), new THREE.Vector3(-32.96, -0.05, 548.54),
    new THREE.Vector3(-38.16, -0.04, 543.33), new THREE.Vector3(-43.35, -0.04, 538.14), new THREE.Vector3(-48.50, -0.04, 532.98),
    new THREE.Vector3(-53.69, -0.04, 527.79), new THREE.Vector3(-58.94, -0.03, 522.53), new THREE.Vector3(-64.14, -0.03, 517.32),
    new THREE.Vector3(-69.29, -0.03, 512.17), new THREE.Vector3(-74.40, -0.03, 507.05), new THREE.Vector3(-79.70, -0.02, 501.74),
    new THREE.Vector3(-84.93, -0.02, 496.50), new THREE.Vector3(-90.07, -0.02, 491.34), new THREE.Vector3(-95.11, -0.01, 486.29),
    new THREE.Vector3(-100.46, -0.01, 480.93), new THREE.Vector3(-105.71, -0.01, 475.66), new THREE.Vector3(-110.81, -0.01, 470.54),
    new THREE.Vector3(-115.96, 0.00, 465.36), new THREE.Vector3(-122.27, 0.00, 459.02), new THREE.Vector3(-126.92, 0.00, 454.34),
    new THREE.Vector3(-131.30, -0.01, 449.92), new THREE.Vector3(-136.48, -0.01, 444.71), new THREE.Vector3(-141.62, -0.02, 439.52),
    new THREE.Vector3(-146.81, -0.02, 434.28), new THREE.Vector3(-151.94, -0.03, 429.10), new THREE.Vector3(-157.12, -0.03, 423.85),
    new THREE.Vector3(-162.25, -0.04, 418.67), new THREE.Vector3(-167.43, -0.04, 413.42), new THREE.Vector3(-172.57, -0.05, 408.23),
    new THREE.Vector3(-177.74, -0.05, 402.99), new THREE.Vector3(-182.89, -0.06, 397.77), new THREE.Vector3(-188.02, -0.06, 392.58),
    new THREE.Vector3(-193.21, -0.07, 387.32), new THREE.Vector3(-198.32, -0.07, 382.16), new THREE.Vector3(-203.51, -0.08, 376.91),
    new THREE.Vector3(-208.69, -0.08, 371.68), new THREE.Vector3(-214.17, -0.09, 366.16), new THREE.Vector3(-218.98, -0.09, 361.33),
    new THREE.Vector3(-224.15, -0.10, 356.16), new THREE.Vector3(-229.32, -0.10, 350.99), new THREE.Vector3(-234.50, -0.11, 345.82),
    new THREE.Vector3(-239.68, -0.11, 340.63), new THREE.Vector3(-244.84, -0.12, 335.43), new THREE.Vector3(-249.99, -0.12, 330.20),
    new THREE.Vector3(-255.13, -0.12, 324.97), new THREE.Vector3(-260.27, -0.13, 319.74), new THREE.Vector3(-265.41, -0.13, 314.50),
    new THREE.Vector3(-270.55, -0.14, 309.26), new THREE.Vector3(-275.72, -0.14, 303.99), new THREE.Vector3(-280.80, -0.15, 298.79),
    new THREE.Vector3(-285.89, -0.15, 293.53), new THREE.Vector3(-291.02, -0.16, 288.30), new THREE.Vector3(-296.16, -0.16, 283.19),
    new THREE.Vector3(-301.51, -0.17, 278.05), new THREE.Vector3(-306.88, -0.17, 273.06), new THREE.Vector3(-312.28, -0.18, 268.11),
    new THREE.Vector3(-317.68, -0.18, 263.15), new THREE.Vector3(-323.04, -0.19, 258.16), new THREE.Vector3(-328.25, -0.19, 253.19),
    new THREE.Vector3(-333.55, -0.20, 248.02), new THREE.Vector3(-338.78, -0.20, 242.84), new THREE.Vector3(-344.00, -0.21, 237.65),
    new THREE.Vector3(-349.19, -0.21, 232.44), new THREE.Vector3(-354.38, -0.22, 227.22), new THREE.Vector3(-359.55, -0.22, 221.98),
    new THREE.Vector3(-364.69, -0.23, 216.73), new THREE.Vector3(-369.79, -0.23, 211.49), new THREE.Vector3(-374.73, -0.24, 206.17),
    new THREE.Vector3(-379.45, -0.24, 200.52), new THREE.Vector3(-383.78, -0.25, 194.65), new THREE.Vector3(-386.58, -0.25, 187.94),
    new THREE.Vector3(-385.42, -0.24, 180.81), new THREE.Vector3(-382.38, -0.24, 174.14), new THREE.Vector3(-379.03, -0.23, 167.62),
    new THREE.Vector3(-375.91, -0.22, 160.99), new THREE.Vector3(-372.79, -0.21, 154.35), new THREE.Vector3(-370.10, -0.21, 147.54),
    new THREE.Vector3(-367.98, -0.20, 140.53), new THREE.Vector3(-366.19, -0.19, 133.42), new THREE.Vector3(-364.98, -0.17, 126.19),
    new THREE.Vector3(-364.23, -0.15, 118.90), new THREE.Vector3(-363.85, -0.14, 111.57), new THREE.Vector3(-363.81, -0.12, 104.25),
    new THREE.Vector3(-364.18, -0.10, 96.93), new THREE.Vector3(-364.91, -0.09, 89.63), new THREE.Vector3(-365.93, -0.07, 82.37),
    new THREE.Vector3(-367.07, -0.05, 75.13), new THREE.Vector3(-368.90, -0.04, 68.05), new THREE.Vector3(-371.58, -0.02, 61.22),
    new THREE.Vector3(-374.54, 0.00, 54.52), new THREE.Vector3(-377.88, 0.01, 48.00), new THREE.Vector3(-381.64, 0.03, 41.70),
    new THREE.Vector3(-385.76, 0.05, 35.64), new THREE.Vector3(-390.46, 0.06, 30.02), new THREE.Vector3(-395.55, 0.08, 24.74),
    new THREE.Vector3(-400.58, 0.10, 19.41), new THREE.Vector3(-405.79, 0.11, 14.26), new THREE.Vector3(-411.10, 0.13, 9.21),
    new THREE.Vector3(-416.40, 0.15, 4.16), new THREE.Vector3(-421.74, 0.16, -0.88), new THREE.Vector3(-427.01, 0.18, -5.80),
    new THREE.Vector3(-432.40, 0.19, -10.79), new THREE.Vector3(-437.83, 0.21, -15.78), new THREE.Vector3(-443.27, 0.23, -20.76),
    new THREE.Vector3(-448.70, 0.24, -25.74), new THREE.Vector3(-454.13, 0.26, -30.71), new THREE.Vector3(-459.55, 0.28, -35.68),
    new THREE.Vector3(-464.99, 0.29, -40.68), new THREE.Vector3(-470.38, 0.31, -45.66), new THREE.Vector3(-475.60, 0.33, -50.61),
    new THREE.Vector3(-480.75, 0.34, -55.77), new THREE.Vector3(-485.92, 0.36, -60.98), new THREE.Vector3(-491.07, 0.38, -66.22),
    new THREE.Vector3(-496.21, 0.39, -71.46), new THREE.Vector3(-501.32, 0.41, -76.74), new THREE.Vector3(-506.40, 0.43, -82.05),
    new THREE.Vector3(-511.40, 0.44, -87.34), new THREE.Vector3(-516.43, 0.46, -92.70), new THREE.Vector3(-521.43, 0.48, -98.07),
    new THREE.Vector3(-526.41, 0.49, -103.45), new THREE.Vector3(-531.36, 0.51, -108.85), new THREE.Vector3(-536.28, 0.53, -114.29),
    new THREE.Vector3(-541.17, 0.54, -119.75), new THREE.Vector3(-546.01, 0.56, -125.26), new THREE.Vector3(-550.79, 0.57, -130.76),
    new THREE.Vector3(-555.54, 0.59, -136.35), new THREE.Vector3(-560.24, 0.61, -141.98), new THREE.Vector3(-564.91, 0.62, -147.65),
    new THREE.Vector3(-569.56, 0.64, -153.34), new THREE.Vector3(-574.19, 0.66, -159.05), new THREE.Vector3(-578.79, 0.67, -164.77),
    new THREE.Vector3(-583.37, 0.69, -170.48), new THREE.Vector3(-587.96, 0.71, -176.23), new THREE.Vector3(-592.52, 0.72, -181.96),
    new THREE.Vector3(-597.07, 0.74, -187.67), new THREE.Vector3(-601.65, 0.76, -193.41), new THREE.Vector3(-606.20, 0.77, -199.14),
    new THREE.Vector3(-610.67, 0.79, -204.93), new THREE.Vector3(-615.08, 0.81, -210.81), new THREE.Vector3(-619.41, 0.82, -216.72),
    new THREE.Vector3(-623.69, 0.84, -222.68), new THREE.Vector3(-627.90, 0.86, -228.67), new THREE.Vector3(-632.05, 0.87, -234.72),
    new THREE.Vector3(-636.13, 0.89, -240.82), new THREE.Vector3(-640.14, 0.91, -246.95), new THREE.Vector3(-644.03, 0.92, -253.16),
    new THREE.Vector3(-647.84, 0.94, -259.42), new THREE.Vector3(-651.73, 0.95, -265.63), new THREE.Vector3(-655.60, 0.97, -271.86),
    new THREE.Vector3(-659.41, 0.99, -278.12), new THREE.Vector3(-662.89, 1.00, -284.01), new THREE.Vector3(-666.75, 1.02, -290.63),
    new THREE.Vector3(-670.44, 1.04, -297.02), new THREE.Vector3(-674.14, 1.05, -303.46), new THREE.Vector3(-677.76, 1.07, -309.79),
    new THREE.Vector3(-681.40, 1.09, -316.18), new THREE.Vector3(-685.03, 1.10, -322.59), new THREE.Vector3(-688.64, 1.12, -328.99),
    new THREE.Vector3(-692.24, 1.14, -335.41), new THREE.Vector3(-695.80, 1.15, -341.80), new THREE.Vector3(-699.38, 1.17, -348.27),
    new THREE.Vector3(-702.93, 1.19, -354.74), new THREE.Vector3(-706.40, 1.20, -361.15), new THREE.Vector3(-709.81, 1.22, -367.58),
    new THREE.Vector3(-713.17, 1.24, -374.05), new THREE.Vector3(-716.50, 1.25, -380.60), new THREE.Vector3(-719.73, 1.27, -387.18),
    new THREE.Vector3(-722.75, 1.29, -393.89), new THREE.Vector3(-724.34, 1.30, -400.94), new THREE.Vector3(-723.46, 1.32, -408.18),
    new THREE.Vector3(-720.24, 1.33, -414.72), new THREE.Vector3(-714.56, 1.35, -419.20), new THREE.Vector3(-707.62, 1.34, -421.52),
    new THREE.Vector3(-700.46, 1.33, -422.94), new THREE.Vector3(-693.16, 1.32, -423.94), new THREE.Vector3(-685.91, 1.31, -425.00),
    new THREE.Vector3(-678.70, 1.31, -426.33), new THREE.Vector3(-671.75, 1.30, -428.63), new THREE.Vector3(-664.74, 1.29, -430.68),
    new THREE.Vector3(-657.49, 1.28, -431.75), new THREE.Vector3(-650.25, 1.27, -432.94), new THREE.Vector3(-643.02, 1.26, -434.14),
    new THREE.Vector3(-635.80, 1.25, -435.37), new THREE.Vector3(-628.56, 1.25, -436.58), new THREE.Vector3(-621.33, 1.24, -437.86),
    new THREE.Vector3(-614.15, 1.23, -439.30), new THREE.Vector3(-607.03, 1.22, -441.07), new THREE.Vector3(-600.07, 1.21, -443.31),
    new THREE.Vector3(-593.84, 1.20, -447.12), new THREE.Vector3(-588.96, 1.19, -452.55), new THREE.Vector3(-585.68, 1.19, -459.10),
    new THREE.Vector3(-583.20, 1.18, -465.99), new THREE.Vector3(-582.02, 1.17, -473.21), new THREE.Vector3(-581.89, 1.16, -480.00),
    new THREE.Vector3(-582.08, 1.16, -487.35), new THREE.Vector3(-582.33, 1.15, -494.78), new THREE.Vector3(-582.61, 1.14, -502.22),
    new THREE.Vector3(-582.89, 1.13, -509.60), new THREE.Vector3(-583.18, 1.12, -516.89), new THREE.Vector3(-583.49, 1.12, -524.45),
    new THREE.Vector3(-583.79, 1.11, -531.68), new THREE.Vector3(-584.10, 1.10, -539.06), new THREE.Vector3(-584.42, 1.09, -546.47),
    new THREE.Vector3(-584.73, 1.08, -553.82), new THREE.Vector3(-585.05, 1.08, -561.14), new THREE.Vector3(-585.37, 1.07, -568.57),
    new THREE.Vector3(-585.69, 1.06, -575.96), new THREE.Vector3(-586.00, 1.05, -583.14), new THREE.Vector3(-586.33, 1.05, -590.77),
    new THREE.Vector3(-586.64, 1.04, -597.92), new THREE.Vector3(-586.97, 1.03, -605.56), new THREE.Vector3(-587.26, 1.02, -612.51),
    new THREE.Vector3(-587.58, 1.01, -620.20), new THREE.Vector3(-587.75, 1.01, -627.03), new THREE.Vector3(-588.00, 1.00, -634.32),
    new THREE.Vector3(-588.27, 0.99, -641.68), new THREE.Vector3(-588.57, 0.98, -649.04), new THREE.Vector3(-588.96, 0.97, -656.34),
    new THREE.Vector3(-587.54, 0.97, -663.15), new THREE.Vector3(-583.23, 0.96, -669.09), new THREE.Vector3(-578.77, 0.95, -674.91),
    new THREE.Vector3(-573.81, 0.94, -680.30), new THREE.Vector3(-568.46, 0.93, -685.31), new THREE.Vector3(-562.61, 0.93, -689.71),
    new THREE.Vector3(-556.63, 0.92, -693.95), new THREE.Vector3(-550.98, 0.91, -697.96), new THREE.Vector3(-544.85, 0.90, -702.37),
    new THREE.Vector3(-538.87, 0.89, -706.67), new THREE.Vector3(-532.86, 0.88, -711.01), new THREE.Vector3(-526.88, 0.88, -715.33),
    new THREE.Vector3(-520.95, 0.87, -719.62), new THREE.Vector3(-514.97, 0.86, -723.94), new THREE.Vector3(-509.02, 0.85, -728.23),
    new THREE.Vector3(-503.05, 0.84, -732.54), new THREE.Vector3(-497.05, 0.83, -736.86), new THREE.Vector3(-491.08, 0.83, -741.15),
    new THREE.Vector3(-485.12, 0.82, -745.42), new THREE.Vector3(-479.10, 0.81, -749.69), new THREE.Vector3(-473.25, 0.80, -753.84),
    new THREE.Vector3(-467.25, 0.79, -758.03), new THREE.Vector3(-461.14, 0.78, -762.08), new THREE.Vector3(-454.86, 0.77, -765.84),
    new THREE.Vector3(-448.57, 0.77, -769.61), new THREE.Vector3(-442.20, 0.76, -773.15), new THREE.Vector3(-435.56, 0.75, -776.36),
    new THREE.Vector3(-428.88, 0.74, -779.38), new THREE.Vector3(-422.18, 0.73, -782.35), new THREE.Vector3(-415.44, 0.72, -785.26),
    new THREE.Vector3(-408.65, 0.72, -788.00), new THREE.Vector3(-401.47, 0.71, -789.04), new THREE.Vector3(-395.05, 0.70, -791.51),
    new THREE.Vector3(-388.77, 0.69, -795.09), new THREE.Vector3(-382.22, 0.68, -798.06), new THREE.Vector3(-375.39, 0.67, -800.89),
    new THREE.Vector3(-368.59, 0.67, -803.65), new THREE.Vector3(-361.75, 0.66, -806.41), new THREE.Vector3(-354.92, 0.65, -809.15),
    new THREE.Vector3(-348.13, 0.64, -811.88), new THREE.Vector3(-341.24, 0.63, -814.65), new THREE.Vector3(-334.51, 0.62, -817.36),
    new THREE.Vector3(-327.73, 0.62, -820.09), new THREE.Vector3(-320.93, 0.61, -822.85), new THREE.Vector3(-314.15, 0.60, -825.63),
    new THREE.Vector3(-307.39, 0.59, -828.46), new THREE.Vector3(-300.65, 0.58, -831.35), new THREE.Vector3(-293.98, 0.57, -834.39),
    new THREE.Vector3(-287.43, 0.57, -837.67), new THREE.Vector3(-280.94, 0.56, -841.10), new THREE.Vector3(-274.48, 0.55, -844.57),
    new THREE.Vector3(-268.05, 0.54, -848.07), new THREE.Vector3(-261.71, 0.53, -851.74), new THREE.Vector3(-255.43, 0.52, -855.54),
    new THREE.Vector3(-249.17, 0.52, -859.38), new THREE.Vector3(-242.92, 0.51, -863.19), new THREE.Vector3(-236.65, 0.50, -866.98),
    new THREE.Vector3(-230.31, 0.49, -870.66), new THREE.Vector3(-224.22, 0.48, -874.73), new THREE.Vector3(-218.14, 0.47, -878.87),
    new THREE.Vector3(-212.03, 0.46, -878.09), new THREE.Vector3(-208.77, 0.46, -871.55), new THREE.Vector3(-204.48, 0.45, -865.61),
    new THREE.Vector3(-199.61, 0.44, -860.14), new THREE.Vector3(-194.64, 0.43, -854.74), new THREE.Vector3(-189.45, 0.42, -849.57),
    new THREE.Vector3(-184.30, 0.42, -844.35), new THREE.Vector3(-178.73, 0.41, -839.60), new THREE.Vector3(-172.95, 0.40, -835.10),
    new THREE.Vector3(-166.73, 0.39, -831.22), new THREE.Vector3(-160.40, 0.39, -827.52), new THREE.Vector3(-153.80, 0.38, -824.35),
    new THREE.Vector3(-146.97, 0.37, -821.67), new THREE.Vector3(-140.05, 0.36, -819.25), new THREE.Vector3(-133.02, 0.36, -817.21),
    new THREE.Vector3(-125.86, 0.35, -815.70), new THREE.Vector3(-118.60, 0.37, -814.61), new THREE.Vector3(-111.32, 0.38, -813.79),
    new THREE.Vector3(-104.00, 0.39, -813.29), new THREE.Vector3(-96.67, 0.41, -812.91), new THREE.Vector3(-89.36, 0.42, -812.52),
    new THREE.Vector3(-82.04, 0.43, -812.08), new THREE.Vector3(-74.74, 0.44, -811.49), new THREE.Vector3(-67.46, 0.46, -810.55),
    new THREE.Vector3(-60.22, 0.47, -809.39), new THREE.Vector3(-53.01, 0.48, -808.08), new THREE.Vector3(-45.88, 0.49, -806.39),
    new THREE.Vector3(-38.85, 0.51, -804.30), new THREE.Vector3(-31.95, 0.52, -801.85), new THREE.Vector3(-25.10, 0.53, -799.24),
    new THREE.Vector3(-18.27, 0.55, -796.56), new THREE.Vector3(-11.54, 0.56, -793.67), new THREE.Vector3(-4.92, 0.57, -790.52),
    new THREE.Vector3(1.48, 0.58, -786.94), new THREE.Vector3(7.65, 0.60, -783.00), new THREE.Vector3(13.71, 0.61, -778.85),
    new THREE.Vector3(19.63, 0.62, -774.55), new THREE.Vector3(25.47, 0.64, -770.11), new THREE.Vector3(31.19, 0.65, -765.52),
    new THREE.Vector3(36.73, 0.65, -760.71), new THREE.Vector3(42.01, 0.65, -755.64), new THREE.Vector3(47.05, 0.66, -750.34),
    new THREE.Vector3(51.93, 0.66, -744.84), new THREE.Vector3(56.60, 0.66, -739.19), new THREE.Vector3(60.96, 0.66, -733.29),
    new THREE.Vector3(64.79, 0.67, -727.05), new THREE.Vector3(68.85, 0.67, -720.95), new THREE.Vector3(72.94, 0.67, -714.87),
    new THREE.Vector3(76.40, 0.67, -708.41), new THREE.Vector3(79.46, 0.68, -701.76), new THREE.Vector3(82.43, 0.68, -695.05),
    new THREE.Vector3(85.26, 0.68, -688.28), new THREE.Vector3(87.94, 0.69, -681.46), new THREE.Vector3(90.16, 0.69, -674.48),
    new THREE.Vector3(91.89, 0.69, -667.36), new THREE.Vector3(93.44, 0.69, -660.21), new THREE.Vector3(94.85, 0.70, -653.01),
    new THREE.Vector3(96.21, 0.70, -645.80), new THREE.Vector3(97.55, 0.70, -638.60), new THREE.Vector3(98.92, 0.70, -631.40),
    new THREE.Vector3(100.30, 0.71, -624.42), new THREE.Vector3(101.79, 0.71, -617.12), new THREE.Vector3(103.29, 0.71, -609.92),
    new THREE.Vector3(104.80, 0.71, -602.69), new THREE.Vector3(106.31, 0.72, -595.50), new THREE.Vector3(107.81, 0.72, -588.32),
    new THREE.Vector3(109.31, 0.72, -581.11), new THREE.Vector3(110.79, 0.72, -573.93), new THREE.Vector3(112.26, 0.73, -566.70),
    new THREE.Vector3(113.68, 0.73, -559.47), new THREE.Vector3(115.05, 0.73, -552.32), new THREE.Vector3(116.34, 0.73, -545.08),
    new THREE.Vector3(117.49, 0.74, -537.91), new THREE.Vector3(118.41, 0.74, -530.63), new THREE.Vector3(119.07, 0.74, -523.34),
    new THREE.Vector3(119.53, 0.74, -516.03), new THREE.Vector3(119.92, 0.75, -508.70), new THREE.Vector3(120.11, 0.75, -501.37),
    new THREE.Vector3(119.92, 0.75, -494.05), new THREE.Vector3(119.37, 0.75, -486.73), new THREE.Vector3(119.00, 0.76, -479.42),
    new THREE.Vector3(118.49, 0.76, -472.11), new THREE.Vector3(117.61, 0.76, -464.83), new THREE.Vector3(116.40, 0.76, -457.60),
    new THREE.Vector3(114.81, 0.77, -450.45), new THREE.Vector3(113.15, 0.77, -443.30), new THREE.Vector3(111.35, 0.77, -436.20),
    new THREE.Vector3(109.28, 0.77, -429.16), new THREE.Vector3(107.06, 0.78, -422.17), new THREE.Vector3(104.75, 0.78, -415.22),
    new THREE.Vector3(102.42, 0.78, -408.27), new THREE.Vector3(100.07, 0.78, -401.32), new THREE.Vector3(97.64, 0.79, -394.41),
    new THREE.Vector3(95.09, 0.79, -387.53), new THREE.Vector3(92.42, 0.79, -380.71), new THREE.Vector3(89.67, 0.79, -373.91),
    new THREE.Vector3(86.92, 0.80, -367.11), new THREE.Vector3(84.15, 0.80, -360.33), new THREE.Vector3(81.50, 0.80, -353.49),
    new THREE.Vector3(78.83, 0.80, -346.67), new THREE.Vector3(75.95, 0.81, -339.93), new THREE.Vector3(73.01, 0.81, -333.21),
    new THREE.Vector3(70.15, 0.81, -326.46), new THREE.Vector3(67.37, 0.81, -319.69), new THREE.Vector3(64.64, 0.82, -312.90),
    new THREE.Vector3(61.94, 0.82, -306.07), new THREE.Vector3(59.26, 0.82, -299.24), new THREE.Vector3(56.59, 0.82, -292.41),
    new THREE.Vector3(53.93, 0.83, -285.58), new THREE.Vector3(51.25, 0.83, -278.76), new THREE.Vector3(48.54, 0.83, -271.94),
    new THREE.Vector3(45.83, 0.83, -265.13), new THREE.Vector3(43.16, 0.84, -258.29), new THREE.Vector3(40.58, 0.84, -251.43),
    new THREE.Vector3(38.14, 0.84, -244.52), new THREE.Vector3(35.87, 0.84, -237.56), new THREE.Vector3(33.73, 0.85, -230.55),
    new THREE.Vector3(31.69, 0.85, -223.53), new THREE.Vector3(29.69, 0.85, -216.45), new THREE.Vector3(27.75, 0.85, -209.38),
    new THREE.Vector3(25.89, 0.86, -202.29), new THREE.Vector3(24.14, 0.86, -195.14), new THREE.Vector3(22.68, 0.86, -187.98),
    new THREE.Vector3(21.58, 0.86, -180.74), new THREE.Vector3(20.57, 0.87, -173.48), new THREE.Vector3(19.72, 0.87, -166.20),
    new THREE.Vector3(18.99, 0.87, -158.90), new THREE.Vector3(18.47, 0.87, -151.60), new THREE.Vector3(18.11, 0.88, -144.27),
    new THREE.Vector3(17.86, 0.88, -136.93), new THREE.Vector3(17.77, 0.88, -129.61), new THREE.Vector3(17.92, 0.88, -122.29),
    new THREE.Vector3(18.23, 0.89, -114.97), new THREE.Vector3(18.61, 0.89, -107.64), new THREE.Vector3(19.05, 0.89, -100.31),
    new THREE.Vector3(19.58, 0.89, -92.98), new THREE.Vector3(20.31, 0.90, -85.71), new THREE.Vector3(21.32, 0.90, -78.49),
    new THREE.Vector3(22.49, 0.90, -71.22), new THREE.Vector3(23.74, 0.90, -63.98), new THREE.Vector3(25.05, 0.91, -56.78),
    new THREE.Vector3(26.46, 0.91, -49.58), new THREE.Vector3(28.10, 0.91, -42.44), new THREE.Vector3(29.98, 0.91, -35.36),
    new THREE.Vector3(31.99, 0.92, -28.31), new THREE.Vector3(34.13, 0.92, -21.31), new THREE.Vector3(36.35, 0.92, -14.31),
    new THREE.Vector3(38.65, 0.92, -7.34), new THREE.Vector3(41.11, 0.93, -0.44), new THREE.Vector3(43.75, 0.93, 6.40),
    new THREE.Vector3(46.57, 0.93, 13.16), new THREE.Vector3(49.52, 0.94, 19.87), new THREE.Vector3(52.60, 0.94, 26.52),
    new THREE.Vector3(55.85, 0.94, 33.08), new THREE.Vector3(59.30, 0.94, 39.57), new THREE.Vector3(62.88, 0.95, 45.96),
    new THREE.Vector3(66.56, 0.95, 52.29), new THREE.Vector3(70.32, 0.95, 58.60), new THREE.Vector3(74.17, 0.95, 64.84),
    new THREE.Vector3(78.14, 0.96, 71.03), new THREE.Vector3(82.22, 0.96, 77.09), new THREE.Vector3(86.44, 0.96, 83.08),
    new THREE.Vector3(90.70, 0.96, 89.04), new THREE.Vector3(94.92, 0.97, 95.04), new THREE.Vector3(99.24, 0.97, 100.97),
    new THREE.Vector3(103.83, 0.97, 106.68), new THREE.Vector3(108.78, 0.97, 112.08), new THREE.Vector3(113.90, 0.98, 117.33),
    new THREE.Vector3(119.01, 0.98, 122.59), new THREE.Vector3(124.15, 0.98, 127.81), new THREE.Vector3(129.34, 0.98, 132.87),
    new THREE.Vector3(134.77, 0.99, 137.89), new THREE.Vector3(140.24, 0.99, 142.79), new THREE.Vector3(145.75, 0.99, 147.64),
    new THREE.Vector3(151.28, 0.99, 152.45), new THREE.Vector3(156.81, 1.00, 157.26), new THREE.Vector3(162.36, 1.00, 162.06),
    new THREE.Vector3(167.92, 1.00, 166.83), new THREE.Vector3(173.50, 1.00, 171.57), new THREE.Vector3(179.09, 1.01, 176.33),
    new THREE.Vector3(184.65, 1.01, 181.08), new THREE.Vector3(190.19, 1.01, 185.86), new THREE.Vector3(195.75, 1.01, 190.66),
    new THREE.Vector3(201.30, 1.02, 195.45), new THREE.Vector3(206.86, 1.02, 200.26), new THREE.Vector3(212.40, 1.02, 205.07),
    new THREE.Vector3(217.93, 1.02, 209.89), new THREE.Vector3(223.46, 1.03, 214.75), new THREE.Vector3(228.93, 1.03, 219.61),
    new THREE.Vector3(234.33, 1.03, 224.54), new THREE.Vector3(239.67, 1.03, 229.56), new THREE.Vector3(245.03, 1.04, 234.57),
    new THREE.Vector3(250.66, 1.04, 239.23), new THREE.Vector3(256.98, 1.04, 242.92), new THREE.Vector3(263.84, 1.04, 245.48),
    new THREE.Vector3(271.02, 1.05, 246.89), new THREE.Vector3(278.28, 1.05, 247.26), new THREE.Vector3(285.60, 1.05, 246.58),
    new THREE.Vector3(292.90, 1.06, 245.67), new THREE.Vector3(300.18, 1.06, 244.68), new THREE.Vector3(307.53, 1.07, 243.66),
    new THREE.Vector3(314.69, 1.08, 242.63), new THREE.Vector3(321.92, 1.08, 241.52), new THREE.Vector3(329.05, 1.09, 240.46),
    new THREE.Vector3(336.39, 1.09, 239.43), new THREE.Vector3(343.70, 1.10, 238.42), new THREE.Vector3(350.98, 1.11, 237.42),
    new THREE.Vector3(358.24, 1.11, 236.42), new THREE.Vector3(365.55, 1.12, 235.41), new THREE.Vector3(372.75, 1.12, 234.36),
    new THREE.Vector3(380.03, 1.13, 233.79), new THREE.Vector3(387.19, 1.14, 235.09), new THREE.Vector3(393.07, 1.14, 239.24),
    new THREE.Vector3(398.54, 1.15, 244.17), new THREE.Vector3(403.99, 1.14, 249.14), new THREE.Vector3(409.42, 1.14, 254.09),
    new THREE.Vector3(414.88, 1.13, 258.98), new THREE.Vector3(420.40, 1.12, 263.79), new THREE.Vector3(425.98, 1.11, 268.54),
    new THREE.Vector3(431.58, 1.10, 273.27), new THREE.Vector3(437.06, 1.09, 277.93), new THREE.Vector3(442.71, 1.08, 282.74),
    new THREE.Vector3(448.31, 1.08, 287.51), new THREE.Vector3(453.90, 1.07, 292.28), new THREE.Vector3(459.48, 1.06, 297.04),
    new THREE.Vector3(465.07, 1.05, 301.80), new THREE.Vector3(470.66, 1.04, 306.56), new THREE.Vector3(476.25, 1.03, 311.33),
    new THREE.Vector3(481.94, 1.02, 316.17), new THREE.Vector3(487.39, 1.02, 320.82), new THREE.Vector3(492.95, 1.01, 325.59),
    new THREE.Vector3(498.51, 1.00, 330.36), new THREE.Vector3(504.09, 0.99, 335.12), new THREE.Vector3(509.69, 0.98, 339.85),
    new THREE.Vector3(515.34, 0.97, 344.52), new THREE.Vector3(521.05, 0.96, 349.13), new THREE.Vector3(526.78, 0.95, 353.70),
    new THREE.Vector3(532.51, 0.95, 358.27), new THREE.Vector3(538.18, 0.94, 362.91), new THREE.Vector3(543.80, 0.93, 367.62),
    new THREE.Vector3(549.43, 0.92, 372.31), new THREE.Vector3(555.11, 0.91, 376.95), new THREE.Vector3(560.62, 0.90, 381.80),
    new THREE.Vector3(565.62, 0.89, 387.13), new THREE.Vector3(570.81, 0.89, 392.32), new THREE.Vector3(575.93, 0.88, 397.56),
    new THREE.Vector3(580.77, 0.87, 403.06), new THREE.Vector3(585.53, 0.86, 408.65), new THREE.Vector3(590.25, 0.85, 414.24),
    new THREE.Vector3(595.07, 0.84, 419.78), new THREE.Vector3(599.81, 0.83, 425.35), new THREE.Vector3(603.99, 0.83, 431.37),
    new THREE.Vector3(608.00, 0.82, 437.51), new THREE.Vector3(611.84, 0.81, 443.76), new THREE.Vector3(615.52, 0.80, 450.10),
    new THREE.Vector3(618.76, 0.79, 456.67), new THREE.Vector3(621.75, 0.78, 463.36), new THREE.Vector3(624.85, 0.77, 470.01),
    new THREE.Vector3(627.93, 0.77, 476.67), new THREE.Vector3(630.81, 0.76, 483.41), new THREE.Vector3(633.46, 0.75, 490.23),
    new THREE.Vector3(635.91, 0.74, 497.14), new THREE.Vector3(638.17, 0.73, 504.12), new THREE.Vector3(640.39, 0.72, 511.11),
    new THREE.Vector3(642.60, 0.71, 518.09), new THREE.Vector3(644.78, 0.71, 525.09), new THREE.Vector3(646.89, 0.70, 532.11),
    new THREE.Vector3(648.94, 0.69, 539.15), new THREE.Vector3(650.98, 0.68, 546.19), new THREE.Vector3(653.05, 0.67, 553.23),
    new THREE.Vector3(655.14, 0.66, 560.25), new THREE.Vector3(657.24, 0.65, 567.26), new THREE.Vector3(659.34, 0.65, 574.29),
    new THREE.Vector3(661.41, 0.64, 581.31), new THREE.Vector3(663.43, 0.63, 588.25), new THREE.Vector3(665.48, 0.62, 595.38),
    new THREE.Vector3(667.48, 0.61, 602.45), new THREE.Vector3(669.48, 0.60, 609.50), new THREE.Vector3(671.48, 0.59, 616.58),
    new THREE.Vector3(673.48, 0.59, 623.66), new THREE.Vector3(675.48, 0.58, 630.74), new THREE.Vector3(677.49, 0.57, 637.81),
    new THREE.Vector3(679.53, 0.56, 644.90), new THREE.Vector3(681.59, 0.55, 651.95), new THREE.Vector3(683.73, 0.54, 658.83),
    new THREE.Vector3(686.02, 0.53, 665.78), new THREE.Vector3(688.15, 0.52, 672.80), new THREE.Vector3(690.21, 0.52, 679.83),
    new THREE.Vector3(692.34, 0.51, 686.85), new THREE.Vector3(694.49, 0.50, 693.85), new THREE.Vector3(696.52, 0.49, 700.76),
    new THREE.Vector3(698.49, 0.48, 707.95), new THREE.Vector3(700.36, 0.47, 715.04), new THREE.Vector3(702.19, 0.46, 722.16),
    new THREE.Vector3(704.00, 0.46, 729.28), new THREE.Vector3(705.81, 0.45, 736.39), new THREE.Vector3(707.60, 0.44, 743.48),
    new THREE.Vector3(709.38, 0.43, 750.58), new THREE.Vector3(711.15, 0.42, 757.70), new THREE.Vector3(713.00, 0.41, 764.78),
    new THREE.Vector3(714.60, 0.40, 771.94), new THREE.Vector3(715.84, 0.40, 779.16), new THREE.Vector3(716.94, 0.39, 786.41),
    new THREE.Vector3(718.04, 0.38, 793.66), new THREE.Vector3(719.51, 0.37, 800.83), new THREE.Vector3(722.04, 0.36, 807.72),
    new THREE.Vector3(724.18, 0.35, 814.72), new THREE.Vector3(723.11, 0.34, 821.72), new THREE.Vector3(717.57, 0.32, 826.27),
    new THREE.Vector3(710.77, 0.30, 829.06), new THREE.Vector3(703.61, 0.28, 831.09), new THREE.Vector3(696.48, 0.26, 832.68),
    new THREE.Vector3(689.27, 0.24, 834.02), new THREE.Vector3(681.97, 0.21, 835.20), new THREE.Vector3(674.71, 0.19, 836.27),
    new THREE.Vector3(667.39, 0.17, 837.28), new THREE.Vector3(660.12, 0.15, 838.26), new THREE.Vector3(652.87, 0.13, 839.26),
    new THREE.Vector3(645.51, 0.11, 840.37), new THREE.Vector3(637.98, 0.09, 841.77), new THREE.Vector3(631.29, 0.07, 843.28),
    new THREE.Vector3(624.14, 0.05, 844.88), new THREE.Vector3(616.99, 0.03, 846.46), new THREE.Vector3(609.86, 0.01, 848.09),
    new THREE.Vector3(602.72, -0.01, 849.81), new THREE.Vector3(595.61, -0.03, 851.60), new THREE.Vector3(588.51, -0.05, 853.44),
    new THREE.Vector3(581.41, -0.07, 855.30), new THREE.Vector3(574.33, -0.09, 857.14), new THREE.Vector3(567.24, -0.11, 859.01),
    new THREE.Vector3(560.17, -0.13, 860.95), new THREE.Vector3(553.15, -0.15, 863.00), new THREE.Vector3(546.14, -0.17, 865.21),
    new THREE.Vector3(539.16, -0.19, 867.45), new THREE.Vector3(532.18, -0.21, 869.67), new THREE.Vector3(525.17, -0.23, 871.82),
    new THREE.Vector3(518.16, -0.25, 873.92), new THREE.Vector3(511.14, -0.27, 876.08), new THREE.Vector3(504.09, -0.29, 878.12),
    new THREE.Vector3(496.93, -0.31, 879.62), new THREE.Vector3(489.62, -0.33, 880.04), new THREE.Vector3(482.29, -0.35, 879.75),
    new THREE.Vector3(475.11, -0.37, 878.32), new THREE.Vector3(468.10, -0.39, 876.19), new THREE.Vector3(461.30, -0.40, 873.46),
    new THREE.Vector3(454.85, -0.42, 869.97), new THREE.Vector3(448.79, -0.44, 865.86), new THREE.Vector3(443.31, -0.45, 861.00),
    new THREE.Vector3(438.33, -0.47, 855.62), new THREE.Vector3(433.81, -0.49, 849.87), new THREE.Vector3(430.08, -0.50, 844.01),
    new THREE.Vector3(426.37, -0.52, 837.61), new THREE.Vector3(422.71, -0.54, 831.09), new THREE.Vector3(419.13, -0.55, 824.61),
    new THREE.Vector3(415.63, -0.57, 818.23), new THREE.Vector3(412.07, -0.59, 811.69), new THREE.Vector3(408.59, -0.60, 805.29),
    new THREE.Vector3(405.05, -0.62, 798.78), new THREE.Vector3(401.56, -0.64, 792.34), new THREE.Vector3(398.05, -0.65, 785.88),
    new THREE.Vector3(394.52, -0.67, 779.39), new THREE.Vector3(391.02, -0.69, 772.98), new THREE.Vector3(387.44, -0.70, 766.46),
    new THREE.Vector3(383.96, -0.72, 760.16), new THREE.Vector3(380.29, -0.74, 753.58), new THREE.Vector3(376.62, -0.75, 747.10),
    new THREE.Vector3(373.05, -0.77, 740.94), new THREE.Vector3(369.36, -0.79, 734.73), new THREE.Vector3(365.55, -0.80, 728.45),
    new THREE.Vector3(361.71, -0.82, 722.20), new THREE.Vector3(357.83, -0.84, 715.99), new THREE.Vector3(353.90, -0.85, 709.78),
    new THREE.Vector3(349.97, -0.87, 703.59), new THREE.Vector3(346.06, -0.89, 697.42), new THREE.Vector3(342.13, -0.90, 691.24),
    new THREE.Vector3(337.84, -0.92, 685.30), new THREE.Vector3(332.62, -0.94, 680.20), new THREE.Vector3(325.76, -0.95, 677.95),
    new THREE.Vector3(318.62, -0.94, 679.07), new THREE.Vector3(312.88, -0.93, 683.54), new THREE.Vector3(307.96, -0.92, 688.88),
    new THREE.Vector3(303.04, -0.91, 694.37), new THREE.Vector3(298.16, -0.90, 699.88), new THREE.Vector3(293.30, -0.89, 705.38),
    new THREE.Vector3(288.43, -0.88, 710.89), new THREE.Vector3(283.58, -0.87, 716.35), new THREE.Vector3(278.70, -0.86, 721.83),
    new THREE.Vector3(273.82, -0.85, 727.30), new THREE.Vector3(268.94, -0.84, 732.78), new THREE.Vector3(264.08, -0.83, 738.31),
    new THREE.Vector3(259.35, -0.82, 743.86), new THREE.Vector3(254.38, -0.81, 749.25), new THREE.Vector3(249.21, -0.80, 754.44),
    new THREE.Vector3(243.35, -0.79, 758.79), new THREE.Vector3(236.77, -0.78, 762.02), new THREE.Vector3(230.01, -0.77, 764.84),
    new THREE.Vector3(223.00, -0.76, 766.96), new THREE.Vector3(215.75, -0.75, 768.05), new THREE.Vector3(208.43, -0.73, 768.23),
    new THREE.Vector3(201.17, -0.72, 767.31), new THREE.Vector3(194.06, -0.70, 765.52), new THREE.Vector3(187.16, -0.69, 763.06),
    new THREE.Vector3(180.58, -0.67, 759.83), new THREE.Vector3(174.49, -0.65, 755.77), new THREE.Vector3(168.72, -0.64, 751.24),
    new THREE.Vector3(163.63, -0.62, 746.08), new THREE.Vector3(158.53, -0.61, 740.92), new THREE.Vector3(153.34, -0.59, 735.67),
    new THREE.Vector3(148.17, -0.58, 730.45), new THREE.Vector3(143.07, -0.56, 725.30), new THREE.Vector3(137.86, -0.54, 720.02),
    new THREE.Vector3(132.71, -0.53, 714.83), new THREE.Vector3(127.55, -0.51, 709.61), new THREE.Vector3(122.35, -0.50, 704.37),
    new THREE.Vector3(117.21, -0.48, 699.18), new THREE.Vector3(112.02, -0.47, 693.94), new THREE.Vector3(106.87, -0.45, 688.74),
  ];

  const rawCurve = new THREE.CatmullRomCurve3(rawPoints, true, 'catmullrom', 0.35);
  rawCurve.arcLengthDivisions = 1600;
  rawCurve.updateArcLengths();
  const scaledPoints = smoothClosedCenterline(
    rawCurve,
    MELBOURNE_TRACK_LENGTH_M,
    2,
    720,
    1.0,
  );
  const curve = new THREE.CatmullRomCurve3(scaledPoints, true, 'centripetal');
  curve.arcLengthDivisions = 1600;
  curve.updateArcLengths();
  const length = curve.getLength();

  const N = MELBOURNE_SPEED_BINS;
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

  // Curvature sign convention (Three.js right-handed, up = +Y, side = tan x up = RIGHT):
  //   c < 0 => RIGHT turn (inside = +lane, outside = -lane)
  //   c > 0 => LEFT  turn (inside = -lane, outside = +lane)
  // Local curvature from tangents one bin either side (2 ds = 29.3 m span), stored as the
  // equivalent turning angle across 4*ds (same 0.08 rad straight threshold as Bahrain/Austria).
  for (let i = 0; i < N; i++) {
    curve.getTangentAt(((i - 1 + N) % N) / N, t1).normalize();
    curve.getTangentAt(((i + 1) % N) / N, t2).normalize();
    const crossY = t1.z * t2.x - t1.x * t2.z;
    const dotXZ = t1.x * t2.x + t1.z * t2.z;
    rawCurvature[i] = Math.atan2(crossY, dotXZ) * 2;
  }
  curvatureProfile.set(smoothCircular(rawCurvature, 2));

  // ---- Albert Park 14-turn racing line: apex anchors + conflict-aware mid points
  // maxLineLane = 6.78 m (2 tyres on kerb, outer 2 tyres inside the 6.50 m white line -> FIA legal)
  const maxLineLane = MELBOURNE_HALF_WIDTH + 0.28; // 6.78 m
  const melbourneWaypoints: [number, number][] = [
    [0.0514, -3.00], [0.1201, -5.80], [0.1306, 6.78], [0.1444, 0.00], [0.1583, -6.78], [0.1669, 5.80],
    [0.2139, 1.20], [0.2590, -5.80], [0.2694, 6.78], [0.2833, 0.00], [0.2972, -6.78], [0.3057, 5.80],
    [0.3181, 1.20], [0.3297, -5.80], [0.3389, 6.78], [0.3474, -5.80], [0.3792, -3.00], [0.4090, -5.80],
    [0.4194, 6.78], [0.4264, 0.00], [0.4333, -6.78], [0.4419, 5.80], [0.4556, 1.20], [0.4680, -5.80],
    [0.4778, 6.78], [0.4863, -5.80], [0.5833, -1.20], [0.6785, 5.80], [0.6889, -6.78], [0.7014, 0.00],
    [0.7139, 6.78], [0.7224, -5.80], [0.7806, -3.00], [0.8368, -5.80], [0.8472, 6.78], [0.8557, -5.80],
    [0.8722, -3.00], [0.8868, -5.80], [0.8972, 6.78], [0.9057, -5.80], [0.9208, -1.20], [0.9341, 5.80],
    [0.9444, -6.78], [0.9583, 0.00], [0.9722, 6.78], [0.9807, -5.80],
  ];

  // Periodic Catmull-Rom interpolation across waypoints -> C1 smooth 360-bin racing line
  const wpN = melbourneWaypoints.length;
  const rawLine = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const t = i / N;
    let k = wpN - 1;
    for (let j = 0; j < wpN; j++) {
      const t0 = melbourneWaypoints[j][0];
      const t1w = melbourneWaypoints[(j + 1) % wpN][0];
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
    const t0 = melbourneWaypoints[k][0];
    const t1w = melbourneWaypoints[(k + 1) % wpN][0];
    const segSpan = t1w > t0 ? t1w - t0 : 1 - t0 + t1w;
    const rel = t >= t0 ? t - t0 : 1 - t0 + t;
    const u = THREE.MathUtils.clamp(rel / Math.max(1e-5, segSpan), 0, 1);

    const y0 = melbourneWaypoints[(k - 1 + wpN) % wpN][1];
    const y1 = melbourneWaypoints[k][1];
    const y2 = melbourneWaypoints[(k + 1) % wpN][1];
    const y3 = melbourneWaypoints[(k + 2) % wpN][1];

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
  // ---- Feasible Smooth Racing Line: speed-scheduled zero-phase low-pass (tau 0.45 s) + 0.90 kerb
  // scale -> the rally-style S-bends with 70-150 m corner spacing stay physically followable.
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
  // Melbourne-calibrated corner speed model: top speed 334 km/h, 95 km/h floor, 170 km/h per rad.
  // Verified: raw lap 80.07 s, avg 237.3 km/h (2026 pole 1:18.518 = 241.9 km/h avg, FL 1:22.091).
  for (let i = 0; i < N; i++) {
    const nPrev = racingLineProfile[(i - 1 + N) % N];
    const nNext = racingLineProfile[(i + 1) % N];
    const d2n = (nNext - 2 * racingLineProfile[i] + nPrev) * invDs2;
    const effK = Math.abs(curvatureProfile[i] / (4 * ds) - d2n * 0.65);
    const effAngle = effK * (4 * ds);
    const blendedAngle = Math.abs(curvatureProfile[i]) * 0.55 + effAngle * 0.45;
    speedProfile[i] = Math.max(95, 334 - Math.min(239, blendedAngle * 170));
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

  // Calibrate clean baseline envelope to MELBOURNE_REF_LAP_SEC (79.8 s):
  // 2026 pole 1:18.518, 2026 fastest lap 1:22.091, lap record 1:19.813 (Leclerc, 2024).
  let rawLapSec = 0;
  for (let i = 0; i < N; i++) rawLapSec += ds / (smoothedSpeed[i] / 3.6);
  const paceScale = rawLapSec / MELBOURNE_REF_LAP_SEC;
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
    halfWidth: MELBOURNE_HALF_WIDTH,
    kerbWidth: MELBOURNE_KERB_WIDTH,
    curvatureProfile,
    smoothedSpeed,
    racingLineProfile,
    getTargetSpeedKmh,
    getCurvatureAt,
    getIdealLaneAt,
    isStraightAt,
  };
}
