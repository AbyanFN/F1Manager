import * as THREE from 'three';
import { smoothClosedCenterline } from './centerlineSmooth';

export const MEXICO_HALF_WIDTH = 6.2; // base 12.4 m asphalt (OSM median 12.2 m); variable profile below
export const MEXICO_KERB_WIDTH = 1.2;
export const MEXICO_SPEED_BINS = 360;
export const MEXICO_TRACK_LENGTH_M = 4304; // FIA / F1 2026: 4.304 km, 71 laps = 305.584 km
export const MEXICO_REF_LAP_SEC = 83.0; // clean baseline (2026 FL 1:19.268; audit uses 0.955 * ref)

export interface MexicoTrackProfile {
  curve: THREE.CatmullRomCurve3;
  length: number;
  halfWidth: number;
  kerbWidth: number;
  curvatureProfile: Float32Array;
  smoothedSpeed: Float32Array;
  racingLineProfile: Float32Array;
  /** Variable track half-width per speed bin (5.5..9.9 half = 11.0..19.8 m: satellite-measured knots). */
  halfWidthProfile: Float32Array;
  getTargetSpeedKmh: (t: number) => number;
  getCurvatureAt: (t: number) => number;
  getIdealLaneAt: (t: number) => number;
  getHalfWidthAt: (t: number) => number;
  isStraightAt: (t: number) => boolean;
}

/**
 * Autódromo Hermanos Rodríguez (Mexico City GP, Round 20) 1:1 FIA circuit geometry, real-world
 * racing line and friction-circle speed envelope. Shared between the Three.js renderer, race
 * scene AI and headless audit scripts so everything matches live gameplay 1:1.
 *
 * Real-world reference (FIA 2026 Visa / circuit map, formula1.com, Wikipedia, RESEARCH.md):
 *  - Length 4,304 m | 17 turns (7 left, 10 right) | clockwise | 71 laps = 305.584 km | altitude 2,285 m.
 *  - 2026: pole 1:16.514 (Hamilton), fastest lap 1:19.268 (Hamilton); 2025 top speed 363 km/h.
 *  - Official lap record 1:17.774 (Bottas, 2021); lap-record-eligible best 1:14.758 (Verstappen, Q3 2019).
 *  - Width: no official FIA min/max. Satellite-measured line-to-line widths (osm-sat-notes.md §7):
 *    main straight/SF 15.0 m (7.5 half), T1 19.75 m peak (9.82 half), T13 17.6 m (8.82 half before
 *    smoothing; 8.51 at apex), T14-T16 12.4-12.75 m, T17 13.5 m, T5/T6 measured minimum 11.0 m
 *    (5.5 half); esses corridor T6 exit -> T12 falls back to OSM polygon widths 5.5..6.5 half.
 *    Hard bounds 5.5..9.9 half. KERB_WIDTH 1.2 m is a modelling choice (Shanghai 1.4 / Austin 1.0).
 *  - Elevation: relief 3.0 m (0.00..3.00 m; sources 2.8..3.1 m), OSM has no height data. Smoothstep
 *    anchors: main straight lowest (0.00..0.10 m), T17 low (0.65 m), gentle high point at T1/T2
 *    (3.00 m), secondary stadium swell (2.30 m); max grade well under 1% (sources quote 2.0% up /
 *    1.4% down). No banking.
 *  - Centreline: OpenStreetMap relation 16251935 (9 ways, 204 nodes, raw 4,305.1 m) scaled to
 *    4,304 m. Official FIA t-frame: start line at t = SF_T = 0.06, finish/control line 230 m
 *    earlier at t = 0.00656, OSM start node at t = 0.03771 (OSM finish = FIA finish). Heading-domain
 *    smoothing sigma 2 m, 840 control points, centripetal Catmull-Rom, rescaled to 4,304.0 m.
 *  - Pit lane (reference constants in scratch/mexico/raw-points.json): entryT ~0.9511, exitT ~0.1385,
 *    right side, centreline lateral ~14.5 m, ~795 m long, 80 km/h limit (repo standard).
 *  - Speed envelope: Shanghai-style blended-angle friction-circle model (Vmax 358 km/h, floor
 *    82 km/h, 231 per rad, 31 m/s^2 braking, 8.0 m/s^2 drag-limited acceleration) calibrated so
 *    raw lap / 83.0 = paceScale ~1.00; top speed and corner speeds are approximations.
 *
 * Turn map (t in official FIA frame, start line @ 0.06, finish @ 0.00656):
 *   T1  M. Solana        RIGHT t=0.2889  (R ~  28 m)
 *   T2  M. Solana        LEFT  t=0.3083  (R ~  32 m)
 *   T3  M. Solana        RIGHT t=0.3222  (R ~  32 m)
 *   T4  La Presidencial  LEFT  t=0.4861  (R ~  27 m)
 *   T5  Ese del Lago     RIGHT t=0.5028  (R ~  22 m)
 *   T6  Recorte Rebaque  RIGHT t=0.5361  (R ~  27 m)
 *   T7  Las Eses         LEFT  t=0.6139  (R ~  39 m)
 *   T8  Las Eses         RIGHT t=0.6361  (R ~  87 m)
 *   T9  Las Eses         LEFT  t=0.6583  (R ~  86 m)
 *   T10 Las Eses         RIGHT t=0.7028  (R ~  46 m)
 *   T11 Las Eses         LEFT  t=0.7250  (R ~  65 m)
 *   T12 Adrian Fernandez RIGHT t=0.8583  (R ~  31 m)
 *   T13 Estadio          LEFT  t=0.9000  (R ~  20 m)
 *   T14 Estadio          RIGHT t=0.9139  (R ~  31 m)
 *   T15 Estadio          LEFT  t=0.9250  (R ~ 125 m)
 *   T16 Estadio          RIGHT t=0.9417  (R ~  27 m)
 *   T17 Nigel Mansell    RIGHT t=0.9722  (R ~  93 m)
 */
export function buildMexicoTrackProfile(): MexicoTrackProfile {
  // 1:1 centreline: 840 control points sampled from the OSM loop every (4304 / 840) m.
  // y = approximate smooth elevation relief 0.00..3.00 m (OSM has no elevation tags).
  const rawPoints = [
    new THREE.Vector3(-547.40, 0.08, -508.98), new THREE.Vector3(-542.33, 0.08, -508.22), new THREE.Vector3(-537.27, 0.08, -507.46),
    new THREE.Vector3(-532.20, 0.08, -506.70), new THREE.Vector3(-527.13, 0.08, -505.94), new THREE.Vector3(-522.07, 0.08, -505.19),
    new THREE.Vector3(-516.99, 0.07, -504.46), new THREE.Vector3(-511.92, 0.07, -503.76), new THREE.Vector3(-506.84, 0.07, -503.06),
    new THREE.Vector3(-501.76, 0.07, -502.37), new THREE.Vector3(-496.69, 0.07, -501.67), new THREE.Vector3(-491.61, 0.06, -500.98),
    new THREE.Vector3(-486.54, 0.06, -500.28), new THREE.Vector3(-481.46, 0.06, -499.58), new THREE.Vector3(-476.38, 0.06, -498.89),
    new THREE.Vector3(-471.31, 0.05, -498.19), new THREE.Vector3(-466.23, 0.05, -497.50), new THREE.Vector3(-461.15, 0.05, -496.80),
    new THREE.Vector3(-456.08, 0.05, -496.10), new THREE.Vector3(-451.00, 0.04, -495.41), new THREE.Vector3(-445.93, 0.04, -494.71),
    new THREE.Vector3(-440.85, 0.04, -494.02), new THREE.Vector3(-435.77, 0.04, -493.32), new THREE.Vector3(-430.70, 0.04, -492.62),
    new THREE.Vector3(-425.62, 0.03, -491.93), new THREE.Vector3(-420.54, 0.03, -491.23), new THREE.Vector3(-415.47, 0.03, -490.53),
    new THREE.Vector3(-410.39, 0.03, -489.84), new THREE.Vector3(-405.31, 0.03, -489.14), new THREE.Vector3(-400.24, 0.03, -488.41),
    new THREE.Vector3(-395.17, 0.03, -487.67), new THREE.Vector3(-390.10, 0.03, -486.93), new THREE.Vector3(-385.03, 0.03, -486.20),
    new THREE.Vector3(-379.96, 0.03, -485.48), new THREE.Vector3(-374.89, 0.03, -484.76), new THREE.Vector3(-369.81, 0.03, -484.05),
    new THREE.Vector3(-364.74, 0.03, -483.33), new THREE.Vector3(-359.67, 0.03, -482.61), new THREE.Vector3(-354.59, 0.03, -481.90),
    new THREE.Vector3(-349.52, 0.02, -481.18), new THREE.Vector3(-344.45, 0.02, -480.46), new THREE.Vector3(-339.37, 0.02, -479.75),
    new THREE.Vector3(-334.30, 0.02, -479.03), new THREE.Vector3(-329.22, 0.02, -478.31), new THREE.Vector3(-324.15, 0.02, -477.60),
    new THREE.Vector3(-319.08, 0.02, -476.88), new THREE.Vector3(-314.00, 0.01, -476.16), new THREE.Vector3(-308.93, 0.01, -475.45),
    new THREE.Vector3(-303.86, 0.01, -474.73), new THREE.Vector3(-298.78, 0.01, -474.01), new THREE.Vector3(-293.71, 0.01, -473.30),
    new THREE.Vector3(-288.64, 0.01, -472.58), new THREE.Vector3(-283.56, 0.01, -471.86), new THREE.Vector3(-278.49, 0.01, -471.14),
    new THREE.Vector3(-273.42, 0.01, -470.43), new THREE.Vector3(-268.34, 0.00, -469.71), new THREE.Vector3(-263.26, 0.00, -469.06),
    new THREE.Vector3(-258.18, 0.00, -468.42), new THREE.Vector3(-253.09, 0.00, -467.78), new THREE.Vector3(-248.01, 0.00, -467.15),
    new THREE.Vector3(-242.93, 0.00, -466.51), new THREE.Vector3(-237.84, 0.00, -465.88), new THREE.Vector3(-232.76, 0.00, -465.24),
    new THREE.Vector3(-227.67, 0.00, -464.60), new THREE.Vector3(-222.59, 0.00, -463.97), new THREE.Vector3(-217.50, 0.00, -463.33),
    new THREE.Vector3(-212.42, 0.00, -462.70), new THREE.Vector3(-207.34, 0.00, -462.06), new THREE.Vector3(-202.25, 0.01, -461.42),
    new THREE.Vector3(-197.17, 0.01, -460.79), new THREE.Vector3(-192.08, 0.01, -460.15), new THREE.Vector3(-186.99, 0.01, -459.62),
    new THREE.Vector3(-181.89, 0.01, -459.09), new THREE.Vector3(-176.80, 0.02, -458.55), new THREE.Vector3(-171.71, 0.02, -457.93),
    new THREE.Vector3(-166.63, 0.02, -457.24), new THREE.Vector3(-161.56, 0.03, -456.55), new THREE.Vector3(-156.48, 0.03, -455.85),
    new THREE.Vector3(-151.40, 0.04, -455.16), new THREE.Vector3(-146.33, 0.04, -454.47), new THREE.Vector3(-141.25, 0.04, -453.78),
    new THREE.Vector3(-136.17, 0.05, -453.11), new THREE.Vector3(-131.09, 0.05, -452.43), new THREE.Vector3(-126.01, 0.05, -451.76),
    new THREE.Vector3(-120.93, 0.06, -451.09), new THREE.Vector3(-115.85, 0.06, -450.41), new THREE.Vector3(-110.77, 0.07, -449.74),
    new THREE.Vector3(-105.69, 0.07, -449.07), new THREE.Vector3(-100.61, 0.07, -448.40), new THREE.Vector3(-95.53, 0.08, -447.72),
    new THREE.Vector3(-90.45, 0.08, -447.05), new THREE.Vector3(-85.38, 0.08, -446.38), new THREE.Vector3(-80.30, 0.09, -445.70),
    new THREE.Vector3(-75.22, 0.09, -445.03), new THREE.Vector3(-70.14, 0.09, -444.36), new THREE.Vector3(-65.06, 0.09, -443.69),
    new THREE.Vector3(-59.98, 0.10, -443.01), new THREE.Vector3(-54.90, 0.10, -442.34), new THREE.Vector3(-49.82, 0.10, -441.67),
    new THREE.Vector3(-44.74, 0.10, -440.99), new THREE.Vector3(-39.66, 0.10, -440.35), new THREE.Vector3(-34.56, 0.10, -439.78),
    new THREE.Vector3(-29.47, 0.10, -439.22), new THREE.Vector3(-24.38, 0.10, -438.65), new THREE.Vector3(-19.29, 0.11, -438.08),
    new THREE.Vector3(-14.19, 0.11, -437.52), new THREE.Vector3(-9.10, 0.12, -436.95), new THREE.Vector3(-4.01, 0.12, -436.39),
    new THREE.Vector3(1.08, 0.13, -435.82), new THREE.Vector3(6.18, 0.14, -435.25), new THREE.Vector3(11.27, 0.15, -434.69),
    new THREE.Vector3(16.36, 0.16, -434.12), new THREE.Vector3(21.45, 0.17, -433.56), new THREE.Vector3(26.54, 0.18, -432.99),
    new THREE.Vector3(31.64, 0.20, -432.42), new THREE.Vector3(36.73, 0.21, -431.86), new THREE.Vector3(41.82, 0.22, -431.29),
    new THREE.Vector3(46.92, 0.24, -430.75), new THREE.Vector3(52.01, 0.26, -430.21), new THREE.Vector3(57.11, 0.27, -429.67),
    new THREE.Vector3(62.20, 0.29, -429.14), new THREE.Vector3(67.30, 0.30, -428.60), new THREE.Vector3(72.39, 0.32, -428.06),
    new THREE.Vector3(77.49, 0.34, -427.52), new THREE.Vector3(82.59, 0.36, -426.99), new THREE.Vector3(87.68, 0.38, -426.45),
    new THREE.Vector3(92.78, 0.40, -425.91), new THREE.Vector3(97.87, 0.41, -425.38), new THREE.Vector3(102.97, 0.43, -424.84),
    new THREE.Vector3(108.06, 0.45, -424.30), new THREE.Vector3(113.16, 0.47, -423.77), new THREE.Vector3(118.26, 0.49, -423.23),
    new THREE.Vector3(123.35, 0.51, -422.69), new THREE.Vector3(128.45, 0.53, -422.15), new THREE.Vector3(133.54, 0.55, -421.62),
    new THREE.Vector3(138.64, 0.57, -421.08), new THREE.Vector3(143.73, 0.58, -420.54), new THREE.Vector3(148.83, 0.60, -420.01),
    new THREE.Vector3(153.92, 0.62, -419.47), new THREE.Vector3(159.02, 0.64, -418.93), new THREE.Vector3(164.12, 0.66, -418.40),
    new THREE.Vector3(169.21, 0.67, -417.84), new THREE.Vector3(174.28, 0.69, -417.14), new THREE.Vector3(179.36, 0.70, -416.44),
    new THREE.Vector3(184.44, 0.72, -415.74), new THREE.Vector3(189.51, 0.73, -415.05), new THREE.Vector3(194.59, 0.75, -414.35),
    new THREE.Vector3(199.66, 0.76, -413.65), new THREE.Vector3(204.74, 0.77, -412.95), new THREE.Vector3(209.82, 0.79, -412.25),
    new THREE.Vector3(214.89, 0.80, -411.55), new THREE.Vector3(219.97, 0.81, -410.86), new THREE.Vector3(225.04, 0.82, -410.16),
    new THREE.Vector3(230.12, 0.82, -409.46), new THREE.Vector3(235.20, 0.83, -408.76), new THREE.Vector3(240.27, 0.84, -408.06),
    new THREE.Vector3(245.35, 0.84, -407.36), new THREE.Vector3(250.42, 0.85, -406.67), new THREE.Vector3(255.50, 0.85, -405.97),
    new THREE.Vector3(260.58, 0.85, -405.27), new THREE.Vector3(265.65, 0.85, -404.57), new THREE.Vector3(270.73, 0.85, -403.87),
    new THREE.Vector3(275.80, 0.86, -403.18), new THREE.Vector3(280.88, 0.86, -402.48), new THREE.Vector3(285.96, 0.87, -401.78),
    new THREE.Vector3(291.03, 0.88, -401.08), new THREE.Vector3(296.11, 0.90, -400.38), new THREE.Vector3(301.18, 0.91, -399.68),
    new THREE.Vector3(306.26, 0.93, -398.99), new THREE.Vector3(311.34, 0.95, -398.29), new THREE.Vector3(316.41, 0.97, -397.59),
    new THREE.Vector3(321.49, 0.99, -396.89), new THREE.Vector3(326.56, 1.01, -396.19), new THREE.Vector3(331.64, 1.03, -395.49),
    new THREE.Vector3(336.72, 1.06, -394.80), new THREE.Vector3(341.79, 1.08, -394.10), new THREE.Vector3(346.87, 1.11, -393.40),
    new THREE.Vector3(351.94, 1.14, -392.70), new THREE.Vector3(357.02, 1.17, -392.00), new THREE.Vector3(362.10, 1.20, -391.30),
    new THREE.Vector3(367.17, 1.23, -390.61), new THREE.Vector3(372.25, 1.26, -389.91), new THREE.Vector3(377.33, 1.29, -389.21),
    new THREE.Vector3(382.40, 1.32, -388.51), new THREE.Vector3(387.48, 1.35, -387.81), new THREE.Vector3(392.55, 1.38, -387.11),
    new THREE.Vector3(397.63, 1.41, -386.42), new THREE.Vector3(402.71, 1.44, -385.72), new THREE.Vector3(407.78, 1.47, -385.02),
    new THREE.Vector3(412.86, 1.50, -384.32), new THREE.Vector3(417.93, 1.53, -383.62), new THREE.Vector3(423.01, 1.56, -382.93),
    new THREE.Vector3(428.09, 1.59, -382.23), new THREE.Vector3(433.16, 1.62, -381.53), new THREE.Vector3(438.24, 1.65, -380.83),
    new THREE.Vector3(443.31, 1.68, -380.13), new THREE.Vector3(448.39, 1.70, -379.43), new THREE.Vector3(453.47, 1.73, -378.74),
    new THREE.Vector3(458.54, 1.75, -378.04), new THREE.Vector3(463.62, 1.77, -377.34), new THREE.Vector3(468.69, 1.79, -376.64),
    new THREE.Vector3(473.77, 1.81, -375.94), new THREE.Vector3(478.85, 1.83, -375.24), new THREE.Vector3(483.92, 1.84, -374.55),
    new THREE.Vector3(489.00, 1.86, -373.85), new THREE.Vector3(494.07, 1.87, -373.15), new THREE.Vector3(499.15, 1.88, -372.45),
    new THREE.Vector3(504.23, 1.89, -371.75), new THREE.Vector3(509.30, 1.90, -371.05), new THREE.Vector3(514.38, 1.90, -370.36),
    new THREE.Vector3(519.45, 1.90, -369.66), new THREE.Vector3(524.53, 1.90, -368.96), new THREE.Vector3(529.58, 1.91, -368.11),
    new THREE.Vector3(534.63, 1.92, -367.25), new THREE.Vector3(539.69, 1.94, -366.40), new THREE.Vector3(544.74, 1.96, -365.54),
    new THREE.Vector3(549.79, 1.99, -364.68), new THREE.Vector3(554.84, 2.01, -363.82), new THREE.Vector3(559.89, 2.04, -362.96),
    new THREE.Vector3(564.94, 2.08, -362.11), new THREE.Vector3(569.99, 2.12, -361.25), new THREE.Vector3(575.05, 2.15, -360.39),
    new THREE.Vector3(580.10, 2.19, -359.53), new THREE.Vector3(585.15, 2.24, -358.67), new THREE.Vector3(590.20, 2.28, -357.81),
    new THREE.Vector3(595.25, 2.33, -356.96), new THREE.Vector3(600.30, 2.37, -356.10), new THREE.Vector3(605.35, 2.42, -355.24),
    new THREE.Vector3(610.41, 2.47, -354.38), new THREE.Vector3(615.46, 2.51, -353.52), new THREE.Vector3(620.51, 2.56, -352.67),
    new THREE.Vector3(625.56, 2.60, -351.81), new THREE.Vector3(630.61, 2.65, -350.95), new THREE.Vector3(635.66, 2.69, -350.09),
    new THREE.Vector3(640.69, 2.73, -349.09), new THREE.Vector3(645.70, 2.77, -348.05), new THREE.Vector3(650.72, 2.81, -347.01),
    new THREE.Vector3(655.74, 2.85, -345.97), new THREE.Vector3(660.75, 2.88, -344.91), new THREE.Vector3(665.77, 2.91, -343.86),
    new THREE.Vector3(670.77, 2.93, -342.76), new THREE.Vector3(675.70, 2.96, -341.41), new THREE.Vector3(680.18, 2.97, -338.93),
    new THREE.Vector3(683.66, 2.99, -335.17), new THREE.Vector3(686.14, 3.00, -330.75), new THREE.Vector3(687.26, 3.00, -325.77),
    new THREE.Vector3(686.84, 3.00, -320.66), new THREE.Vector3(686.14, 3.00, -315.59), new THREE.Vector3(685.38, 3.00, -310.52),
    new THREE.Vector3(684.63, 2.99, -305.45), new THREE.Vector3(683.87, 2.99, -300.38), new THREE.Vector3(683.12, 2.99, -295.32),
    new THREE.Vector3(682.36, 2.98, -290.25), new THREE.Vector3(681.61, 2.98, -285.18), new THREE.Vector3(680.83, 2.97, -280.12),
    new THREE.Vector3(680.00, 2.97, -275.06), new THREE.Vector3(679.17, 2.96, -270.00), new THREE.Vector3(678.33, 2.95, -264.95),
    new THREE.Vector3(677.52, 2.95, -259.89), new THREE.Vector3(677.16, 2.94, -254.79), new THREE.Vector3(678.47, 2.93, -249.90),
    new THREE.Vector3(681.65, 2.93, -245.96), new THREE.Vector3(686.05, 2.92, -243.39), new THREE.Vector3(690.62, 2.91, -241.08),
    new THREE.Vector3(695.19, 2.91, -238.76), new THREE.Vector3(699.74, 2.90, -236.41), new THREE.Vector3(704.27, 2.89, -234.03),
    new THREE.Vector3(708.82, 2.89, -231.66), new THREE.Vector3(713.37, 2.88, -229.30), new THREE.Vector3(717.78, 2.88, -226.71),
    new THREE.Vector3(721.91, 2.87, -223.69), new THREE.Vector3(723.92, 2.87, -219.06), new THREE.Vector3(724.19, 2.86, -213.95),
    new THREE.Vector3(723.84, 2.86, -208.84), new THREE.Vector3(723.24, 2.85, -203.76), new THREE.Vector3(722.35, 2.85, -198.72),
    new THREE.Vector3(721.46, 2.85, -193.67), new THREE.Vector3(720.61, 2.85, -188.62), new THREE.Vector3(719.76, 2.85, -183.56),
    new THREE.Vector3(718.80, 2.85, -178.53), new THREE.Vector3(717.74, 2.85, -173.52), new THREE.Vector3(716.68, 2.84, -168.51),
    new THREE.Vector3(715.58, 2.84, -163.50), new THREE.Vector3(714.30, 2.84, -158.54), new THREE.Vector3(713.00, 2.83, -153.59),
    new THREE.Vector3(711.57, 2.83, -148.66), new THREE.Vector3(710.15, 2.82, -143.74), new THREE.Vector3(708.72, 2.81, -138.82),
    new THREE.Vector3(707.26, 2.81, -133.91), new THREE.Vector3(705.41, 2.80, -129.13), new THREE.Vector3(703.56, 2.79, -124.35),
    new THREE.Vector3(701.72, 2.78, -119.57), new THREE.Vector3(699.87, 2.77, -114.80), new THREE.Vector3(698.02, 2.76, -110.02),
    new THREE.Vector3(696.17, 2.75, -105.24), new THREE.Vector3(694.20, 2.74, -100.51), new THREE.Vector3(692.12, 2.73, -95.83),
    new THREE.Vector3(690.03, 2.72, -91.15), new THREE.Vector3(687.95, 2.71, -86.47), new THREE.Vector3(685.79, 2.69, -81.82),
    new THREE.Vector3(683.42, 2.68, -77.28), new THREE.Vector3(681.05, 2.67, -72.74), new THREE.Vector3(678.62, 2.66, -68.22),
    new THREE.Vector3(676.14, 2.65, -63.74), new THREE.Vector3(673.65, 2.63, -59.26), new THREE.Vector3(671.14, 2.62, -54.80),
    new THREE.Vector3(668.49, 2.61, -50.42), new THREE.Vector3(665.84, 2.60, -46.03), new THREE.Vector3(663.19, 2.58, -41.64),
    new THREE.Vector3(660.54, 2.57, -37.26), new THREE.Vector3(657.89, 2.56, -32.87), new THREE.Vector3(655.24, 2.54, -28.49),
    new THREE.Vector3(652.59, 2.53, -24.10), new THREE.Vector3(649.95, 2.52, -19.71), new THREE.Vector3(647.30, 2.51, -15.33),
    new THREE.Vector3(644.65, 2.50, -10.94), new THREE.Vector3(642.00, 2.48, -6.56), new THREE.Vector3(639.35, 2.47, -2.17),
    new THREE.Vector3(636.70, 2.46, 2.22), new THREE.Vector3(634.05, 2.45, 6.60), new THREE.Vector3(631.40, 2.44, 10.99),
    new THREE.Vector3(628.75, 2.43, 15.37), new THREE.Vector3(626.11, 2.42, 19.76), new THREE.Vector3(623.46, 2.41, 24.15),
    new THREE.Vector3(620.81, 2.40, 28.53), new THREE.Vector3(618.16, 2.40, 32.92), new THREE.Vector3(615.51, 2.39, 37.30),
    new THREE.Vector3(612.86, 2.38, 41.69), new THREE.Vector3(610.21, 2.38, 46.08), new THREE.Vector3(607.56, 2.37, 50.46),
    new THREE.Vector3(604.90, 2.37, 54.84), new THREE.Vector3(602.25, 2.36, 59.22), new THREE.Vector3(599.59, 2.36, 63.60),
    new THREE.Vector3(596.93, 2.35, 67.98), new THREE.Vector3(594.27, 2.35, 72.36), new THREE.Vector3(591.62, 2.35, 76.75),
    new THREE.Vector3(588.96, 2.35, 81.13), new THREE.Vector3(586.30, 2.35, 85.51), new THREE.Vector3(583.64, 2.35, 89.89),
    new THREE.Vector3(580.98, 2.35, 94.27), new THREE.Vector3(578.33, 2.34, 98.65), new THREE.Vector3(575.67, 2.34, 103.03),
    new THREE.Vector3(573.01, 2.34, 107.41), new THREE.Vector3(570.35, 2.33, 111.79), new THREE.Vector3(567.70, 2.33, 116.17),
    new THREE.Vector3(565.04, 2.32, 120.55), new THREE.Vector3(562.38, 2.31, 124.93), new THREE.Vector3(559.72, 2.31, 129.31),
    new THREE.Vector3(557.06, 2.30, 133.69), new THREE.Vector3(554.41, 2.29, 138.07), new THREE.Vector3(551.75, 2.28, 142.45),
    new THREE.Vector3(549.09, 2.27, 146.84), new THREE.Vector3(546.44, 2.26, 151.22), new THREE.Vector3(543.81, 2.25, 155.62),
    new THREE.Vector3(541.18, 2.24, 160.01), new THREE.Vector3(538.54, 2.23, 164.41), new THREE.Vector3(535.91, 2.22, 168.80),
    new THREE.Vector3(533.28, 2.21, 173.20), new THREE.Vector3(530.65, 2.20, 177.60), new THREE.Vector3(528.01, 2.19, 181.99),
    new THREE.Vector3(525.38, 2.17, 186.39), new THREE.Vector3(522.75, 2.16, 190.78), new THREE.Vector3(520.12, 2.15, 195.18),
    new THREE.Vector3(517.49, 2.14, 199.58), new THREE.Vector3(514.85, 2.12, 203.97), new THREE.Vector3(512.22, 2.11, 208.37),
    new THREE.Vector3(509.59, 2.10, 212.76), new THREE.Vector3(506.96, 2.08, 217.16), new THREE.Vector3(504.32, 2.07, 221.56),
    new THREE.Vector3(501.69, 2.06, 225.95), new THREE.Vector3(499.04, 2.04, 230.34), new THREE.Vector3(496.30, 2.03, 234.67),
    new THREE.Vector3(493.56, 2.02, 238.99), new THREE.Vector3(490.81, 2.00, 243.32), new THREE.Vector3(488.07, 1.99, 247.65),
    new THREE.Vector3(485.33, 1.98, 251.98), new THREE.Vector3(482.58, 1.97, 256.30), new THREE.Vector3(479.84, 1.95, 260.63),
    new THREE.Vector3(477.10, 1.94, 264.96), new THREE.Vector3(474.35, 1.93, 269.29), new THREE.Vector3(471.61, 1.92, 273.61),
    new THREE.Vector3(468.87, 1.90, 277.94), new THREE.Vector3(466.12, 1.89, 282.27), new THREE.Vector3(463.38, 1.88, 286.60),
    new THREE.Vector3(460.64, 1.87, 290.92), new THREE.Vector3(457.89, 1.86, 295.25), new THREE.Vector3(455.15, 1.85, 299.58),
    new THREE.Vector3(452.41, 1.84, 303.91), new THREE.Vector3(449.66, 1.83, 308.23), new THREE.Vector3(446.92, 1.82, 312.56),
    new THREE.Vector3(443.99, 1.81, 316.76), new THREE.Vector3(441.05, 1.80, 320.96), new THREE.Vector3(438.11, 1.79, 325.16),
    new THREE.Vector3(435.18, 1.79, 329.36), new THREE.Vector3(432.24, 1.78, 333.56), new THREE.Vector3(429.31, 1.77, 337.76),
    new THREE.Vector3(426.37, 1.77, 341.96), new THREE.Vector3(423.43, 1.76, 346.16), new THREE.Vector3(420.50, 1.76, 350.36),
    new THREE.Vector3(417.56, 1.76, 354.55), new THREE.Vector3(414.63, 1.75, 358.75), new THREE.Vector3(411.72, 1.75, 362.98),
    new THREE.Vector3(408.82, 1.75, 367.20), new THREE.Vector3(405.91, 1.75, 371.42), new THREE.Vector3(403.01, 1.75, 375.64),
    new THREE.Vector3(400.56, 1.75, 380.12), new THREE.Vector3(399.13, 1.75, 385.01), new THREE.Vector3(399.00, 1.75, 390.10),
    new THREE.Vector3(400.44, 1.74, 395.01), new THREE.Vector3(403.51, 1.74, 399.09), new THREE.Vector3(407.52, 1.74, 402.28),
    new THREE.Vector3(411.84, 1.73, 405.00), new THREE.Vector3(416.33, 1.73, 407.48), new THREE.Vector3(420.81, 1.72, 409.96),
    new THREE.Vector3(425.30, 1.72, 412.44), new THREE.Vector3(429.78, 1.71, 414.92), new THREE.Vector3(434.26, 1.71, 417.41),
    new THREE.Vector3(438.63, 1.70, 420.08), new THREE.Vector3(443.01, 1.70, 422.74), new THREE.Vector3(447.38, 1.69, 425.41),
    new THREE.Vector3(450.74, 1.68, 429.26), new THREE.Vector3(452.76, 1.67, 433.94), new THREE.Vector3(453.21, 1.67, 439.00),
    new THREE.Vector3(451.93, 1.66, 443.93), new THREE.Vector3(449.20, 1.65, 448.21), new THREE.Vector3(445.31, 1.64, 451.47),
    new THREE.Vector3(441.10, 1.63, 454.40), new THREE.Vector3(436.90, 1.62, 457.33), new THREE.Vector3(432.79, 1.62, 460.39),
    new THREE.Vector3(428.67, 1.61, 463.45), new THREE.Vector3(424.56, 1.60, 466.50), new THREE.Vector3(420.45, 1.59, 469.56),
    new THREE.Vector3(416.34, 1.58, 472.62), new THREE.Vector3(412.20, 1.57, 475.64), new THREE.Vector3(408.05, 1.56, 478.65),
    new THREE.Vector3(403.91, 1.55, 481.66), new THREE.Vector3(399.76, 1.54, 484.67), new THREE.Vector3(395.61, 1.54, 487.68),
    new THREE.Vector3(391.47, 1.53, 490.69), new THREE.Vector3(387.32, 1.52, 493.70), new THREE.Vector3(383.17, 1.51, 496.71),
    new THREE.Vector3(379.03, 1.50, 499.71), new THREE.Vector3(374.88, 1.49, 502.72), new THREE.Vector3(370.73, 1.49, 505.73),
    new THREE.Vector3(366.59, 1.48, 508.74), new THREE.Vector3(362.44, 1.47, 511.75), new THREE.Vector3(358.09, 1.46, 514.45),
    new THREE.Vector3(353.40, 1.46, 516.43), new THREE.Vector3(348.33, 1.45, 516.86), new THREE.Vector3(343.45, 1.44, 515.44),
    new THREE.Vector3(339.07, 1.44, 512.79), new THREE.Vector3(334.71, 1.43, 510.10), new THREE.Vector3(330.45, 1.43, 507.27),
    new THREE.Vector3(326.74, 1.42, 503.80), new THREE.Vector3(324.85, 1.42, 499.09), new THREE.Vector3(324.70, 1.41, 494.01),
    new THREE.Vector3(324.99, 1.41, 488.89), new THREE.Vector3(325.51, 1.41, 483.80), new THREE.Vector3(326.09, 1.41, 478.71),
    new THREE.Vector3(326.67, 1.40, 473.62), new THREE.Vector3(327.25, 1.40, 468.52), new THREE.Vector3(327.83, 1.40, 463.43),
    new THREE.Vector3(328.42, 1.40, 458.34), new THREE.Vector3(329.05, 1.40, 453.26), new THREE.Vector3(329.68, 1.40, 448.17),
    new THREE.Vector3(330.32, 1.40, 443.09), new THREE.Vector3(330.95, 1.40, 438.01), new THREE.Vector3(331.58, 1.40, 432.92),
    new THREE.Vector3(332.22, 1.39, 427.84), new THREE.Vector3(332.89, 1.39, 422.76), new THREE.Vector3(333.58, 1.39, 417.68),
    new THREE.Vector3(334.26, 1.39, 412.60), new THREE.Vector3(334.94, 1.39, 407.52), new THREE.Vector3(335.63, 1.38, 402.45),
    new THREE.Vector3(336.31, 1.38, 397.37), new THREE.Vector3(337.00, 1.38, 392.29), new THREE.Vector3(337.68, 1.37, 387.21),
    new THREE.Vector3(338.36, 1.37, 382.13), new THREE.Vector3(339.05, 1.36, 377.06), new THREE.Vector3(339.73, 1.36, 371.98),
    new THREE.Vector3(340.41, 1.36, 366.90), new THREE.Vector3(341.10, 1.35, 361.82), new THREE.Vector3(341.78, 1.35, 356.74),
    new THREE.Vector3(342.47, 1.34, 351.67), new THREE.Vector3(343.15, 1.34, 346.59), new THREE.Vector3(343.83, 1.33, 341.51),
    new THREE.Vector3(344.52, 1.33, 336.43), new THREE.Vector3(345.20, 1.32, 331.35), new THREE.Vector3(345.88, 1.32, 326.28),
    new THREE.Vector3(346.57, 1.31, 321.20), new THREE.Vector3(347.25, 1.31, 316.12), new THREE.Vector3(347.94, 1.30, 311.04),
    new THREE.Vector3(348.62, 1.29, 305.96), new THREE.Vector3(349.30, 1.29, 300.89), new THREE.Vector3(349.99, 1.28, 295.81),
    new THREE.Vector3(350.66, 1.28, 290.73), new THREE.Vector3(351.32, 1.27, 285.65), new THREE.Vector3(351.98, 1.27, 280.57),
    new THREE.Vector3(352.64, 1.26, 275.49), new THREE.Vector3(353.30, 1.26, 270.40), new THREE.Vector3(353.96, 1.25, 265.32),
    new THREE.Vector3(354.62, 1.25, 260.24), new THREE.Vector3(355.28, 1.24, 255.16), new THREE.Vector3(355.94, 1.23, 250.08),
    new THREE.Vector3(356.59, 1.23, 245.00), new THREE.Vector3(357.26, 1.22, 239.92), new THREE.Vector3(357.95, 1.22, 234.84),
    new THREE.Vector3(358.65, 1.21, 229.76), new THREE.Vector3(359.34, 1.21, 224.69), new THREE.Vector3(360.04, 1.20, 219.61),
    new THREE.Vector3(360.74, 1.20, 214.54), new THREE.Vector3(361.43, 1.20, 209.46), new THREE.Vector3(362.09, 1.19, 204.38),
    new THREE.Vector3(362.59, 1.19, 199.28), new THREE.Vector3(362.59, 1.18, 194.16), new THREE.Vector3(361.62, 1.18, 189.15),
    new THREE.Vector3(359.90, 1.18, 184.34), new THREE.Vector3(357.19, 1.17, 180.04), new THREE.Vector3(353.88, 1.17, 176.16),
    new THREE.Vector3(349.88, 1.17, 172.96), new THREE.Vector3(345.69, 1.16, 170.03), new THREE.Vector3(341.34, 1.16, 167.32),
    new THREE.Vector3(336.99, 1.16, 164.61), new THREE.Vector3(332.59, 1.16, 161.99), new THREE.Vector3(328.18, 1.15, 159.37),
    new THREE.Vector3(323.78, 1.15, 156.75), new THREE.Vector3(319.38, 1.15, 154.13), new THREE.Vector3(314.97, 1.15, 151.51),
    new THREE.Vector3(310.57, 1.15, 148.89), new THREE.Vector3(306.17, 1.15, 146.27), new THREE.Vector3(301.76, 1.15, 143.65),
    new THREE.Vector3(297.42, 1.15, 140.93), new THREE.Vector3(293.25, 1.15, 137.97), new THREE.Vector3(289.20, 1.15, 134.83),
    new THREE.Vector3(285.46, 1.15, 131.33), new THREE.Vector3(281.87, 1.15, 127.69), new THREE.Vector3(278.65, 1.15, 123.70),
    new THREE.Vector3(275.68, 1.15, 119.53), new THREE.Vector3(272.90, 1.16, 115.23), new THREE.Vector3(270.32, 1.16, 110.80),
    new THREE.Vector3(268.01, 1.16, 106.24), new THREE.Vector3(266.02, 1.16, 101.52), new THREE.Vector3(264.09, 1.16, 96.78),
    new THREE.Vector3(262.48, 1.16, 91.91), new THREE.Vector3(260.88, 1.16, 87.04), new THREE.Vector3(259.09, 1.16, 82.24),
    new THREE.Vector3(257.11, 1.17, 77.52), new THREE.Vector3(254.85, 1.17, 72.93), new THREE.Vector3(252.29, 1.17, 68.49),
    new THREE.Vector3(249.48, 1.17, 64.21), new THREE.Vector3(246.16, 1.17, 60.31), new THREE.Vector3(242.78, 1.18, 56.46),
    new THREE.Vector3(239.19, 1.18, 52.81), new THREE.Vector3(235.45, 1.18, 49.31), new THREE.Vector3(231.54, 1.18, 46.00),
    new THREE.Vector3(227.44, 1.18, 42.95), new THREE.Vector3(223.13, 1.19, 40.17), new THREE.Vector3(218.60, 1.19, 37.82),
    new THREE.Vector3(213.94, 1.19, 35.69), new THREE.Vector3(209.12, 1.19, 33.94), new THREE.Vector3(204.30, 1.19, 32.20),
    new THREE.Vector3(199.30, 1.20, 31.09), new THREE.Vector3(194.29, 1.20, 30.05), new THREE.Vector3(189.23, 1.20, 29.21),
    new THREE.Vector3(184.16, 1.20, 28.47), new THREE.Vector3(179.09, 1.21, 27.74), new THREE.Vector3(174.02, 1.21, 27.00),
    new THREE.Vector3(168.95, 1.21, 26.27), new THREE.Vector3(163.87, 1.21, 25.59), new THREE.Vector3(158.79, 1.21, 24.93),
    new THREE.Vector3(153.71, 1.22, 24.27), new THREE.Vector3(148.63, 1.22, 23.60), new THREE.Vector3(143.55, 1.22, 22.95),
    new THREE.Vector3(138.46, 1.22, 22.30), new THREE.Vector3(133.38, 1.22, 21.65), new THREE.Vector3(128.30, 1.23, 21.00),
    new THREE.Vector3(123.22, 1.23, 20.35), new THREE.Vector3(118.13, 1.23, 19.70), new THREE.Vector3(113.05, 1.23, 19.05),
    new THREE.Vector3(107.97, 1.23, 18.41), new THREE.Vector3(102.89, 1.24, 17.76), new THREE.Vector3(97.80, 1.24, 17.11),
    new THREE.Vector3(92.72, 1.24, 16.46), new THREE.Vector3(87.64, 1.24, 15.81), new THREE.Vector3(82.56, 1.24, 15.16),
    new THREE.Vector3(77.49, 1.24, 14.38), new THREE.Vector3(72.44, 1.24, 13.51), new THREE.Vector3(67.42, 1.25, 12.51),
    new THREE.Vector3(62.46, 1.25, 11.22), new THREE.Vector3(57.67, 1.25, 9.49), new THREE.Vector3(53.16, 1.25, 7.05),
    new THREE.Vector3(49.09, 1.25, 3.95), new THREE.Vector3(45.52, 1.25, 0.30), new THREE.Vector3(42.31, 1.25, -3.68),
    new THREE.Vector3(39.62, 1.25, -8.04), new THREE.Vector3(37.64, 1.25, -12.75), new THREE.Vector3(35.94, 1.25, -17.58),
    new THREE.Vector3(34.71, 1.25, -22.55), new THREE.Vector3(33.47, 1.25, -27.52), new THREE.Vector3(32.22, 1.25, -32.49),
    new THREE.Vector3(30.96, 1.25, -37.46), new THREE.Vector3(29.67, 1.25, -42.42), new THREE.Vector3(28.34, 1.26, -47.37),
    new THREE.Vector3(27.02, 1.26, -52.31), new THREE.Vector3(25.54, 1.26, -57.22), new THREE.Vector3(23.89, 1.27, -62.07),
    new THREE.Vector3(21.83, 1.27, -66.76), new THREE.Vector3(19.44, 1.28, -71.28), new THREE.Vector3(16.81, 1.28, -75.68),
    new THREE.Vector3(13.53, 1.28, -79.61), new THREE.Vector3(10.07, 1.29, -83.38), new THREE.Vector3(6.44, 1.30, -86.99),
    new THREE.Vector3(2.39, 1.30, -90.13), new THREE.Vector3(-1.75, 1.31, -93.14), new THREE.Vector3(-6.29, 1.31, -95.51),
    new THREE.Vector3(-10.83, 1.32, -97.88), new THREE.Vector3(-15.38, 1.33, -100.25), new THREE.Vector3(-19.92, 1.33, -102.63),
    new THREE.Vector3(-24.46, 1.34, -105.00), new THREE.Vector3(-29.00, 1.35, -107.37), new THREE.Vector3(-33.54, 1.36, -109.75),
    new THREE.Vector3(-38.08, 1.36, -112.12), new THREE.Vector3(-42.62, 1.37, -114.50), new THREE.Vector3(-47.16, 1.38, -116.88),
    new THREE.Vector3(-51.70, 1.39, -119.25), new THREE.Vector3(-56.23, 1.39, -121.65), new THREE.Vector3(-60.73, 1.40, -124.09),
    new THREE.Vector3(-65.23, 1.41, -126.53), new THREE.Vector3(-69.74, 1.42, -128.97), new THREE.Vector3(-74.24, 1.42, -131.42),
    new THREE.Vector3(-78.75, 1.43, -133.86), new THREE.Vector3(-83.25, 1.44, -136.30), new THREE.Vector3(-87.75, 1.45, -138.74),
    new THREE.Vector3(-92.19, 1.45, -141.30), new THREE.Vector3(-96.62, 1.46, -143.89), new THREE.Vector3(-101.04, 1.47, -146.47),
    new THREE.Vector3(-105.46, 1.48, -149.06), new THREE.Vector3(-110.03, 1.48, -151.37), new THREE.Vector3(-114.61, 1.49, -153.68),
    new THREE.Vector3(-119.18, 1.49, -155.99), new THREE.Vector3(-123.88, 1.50, -158.03), new THREE.Vector3(-128.62, 1.51, -159.99),
    new THREE.Vector3(-133.36, 1.51, -161.92), new THREE.Vector3(-138.19, 1.52, -163.64), new THREE.Vector3(-143.02, 1.52, -165.36),
    new THREE.Vector3(-147.88, 1.53, -166.95), new THREE.Vector3(-152.84, 1.53, -168.25), new THREE.Vector3(-157.79, 1.53, -169.55),
    new THREE.Vector3(-162.75, 1.54, -170.84), new THREE.Vector3(-167.75, 1.54, -171.94), new THREE.Vector3(-172.80, 1.54, -172.81),
    new THREE.Vector3(-177.85, 1.55, -173.69), new THREE.Vector3(-182.90, 1.55, -174.57), new THREE.Vector3(-187.96, 1.55, -175.36),
    new THREE.Vector3(-193.03, 1.55, -176.07), new THREE.Vector3(-198.11, 1.55, -176.78), new THREE.Vector3(-203.18, 1.55, -177.50),
    new THREE.Vector3(-208.25, 1.55, -178.21), new THREE.Vector3(-213.33, 1.55, -178.92), new THREE.Vector3(-218.40, 1.56, -179.64),
    new THREE.Vector3(-223.48, 1.56, -180.35), new THREE.Vector3(-228.55, 1.56, -181.06), new THREE.Vector3(-233.62, 1.57, -181.78),
    new THREE.Vector3(-238.70, 1.57, -182.49), new THREE.Vector3(-243.77, 1.58, -183.22), new THREE.Vector3(-248.84, 1.59, -183.95),
    new THREE.Vector3(-253.91, 1.59, -184.68), new THREE.Vector3(-258.98, 1.60, -185.41), new THREE.Vector3(-264.06, 1.61, -186.14),
    new THREE.Vector3(-269.13, 1.62, -186.87), new THREE.Vector3(-274.20, 1.63, -187.60), new THREE.Vector3(-279.27, 1.64, -188.33),
    new THREE.Vector3(-284.34, 1.65, -189.06), new THREE.Vector3(-289.41, 1.66, -189.79), new THREE.Vector3(-294.49, 1.67, -190.52),
    new THREE.Vector3(-299.56, 1.68, -191.25), new THREE.Vector3(-304.63, 1.69, -191.98), new THREE.Vector3(-309.70, 1.71, -192.71),
    new THREE.Vector3(-314.77, 1.72, -193.44), new THREE.Vector3(-319.84, 1.73, -194.17), new THREE.Vector3(-324.92, 1.74, -194.90),
    new THREE.Vector3(-329.99, 1.75, -195.63), new THREE.Vector3(-335.06, 1.77, -196.35), new THREE.Vector3(-340.13, 1.78, -197.08),
    new THREE.Vector3(-345.20, 1.79, -197.81), new THREE.Vector3(-350.27, 1.80, -198.54), new THREE.Vector3(-355.34, 1.82, -199.27),
    new THREE.Vector3(-360.42, 1.83, -200.00), new THREE.Vector3(-365.49, 1.84, -200.73), new THREE.Vector3(-370.56, 1.86, -201.46),
    new THREE.Vector3(-375.63, 1.87, -202.19), new THREE.Vector3(-380.70, 1.88, -202.92), new THREE.Vector3(-385.78, 1.89, -203.64),
    new THREE.Vector3(-390.85, 1.90, -204.37), new THREE.Vector3(-395.92, 1.92, -205.10), new THREE.Vector3(-400.99, 1.93, -205.83),
    new THREE.Vector3(-406.06, 1.94, -206.56), new THREE.Vector3(-411.13, 1.95, -207.29), new THREE.Vector3(-416.21, 1.96, -208.02),
    new THREE.Vector3(-421.28, 1.97, -208.75), new THREE.Vector3(-426.35, 1.98, -209.48), new THREE.Vector3(-431.42, 1.99, -210.21),
    new THREE.Vector3(-436.49, 2.00, -210.94), new THREE.Vector3(-441.56, 2.00, -211.66), new THREE.Vector3(-446.64, 2.01, -212.39),
    new THREE.Vector3(-451.71, 2.02, -213.12), new THREE.Vector3(-456.78, 2.02, -213.85), new THREE.Vector3(-461.85, 2.03, -214.58),
    new THREE.Vector3(-466.92, 2.04, -215.31), new THREE.Vector3(-471.99, 2.04, -216.04), new THREE.Vector3(-477.07, 2.04, -216.77),
    new THREE.Vector3(-482.14, 2.05, -217.49), new THREE.Vector3(-487.21, 2.05, -218.21), new THREE.Vector3(-492.28, 2.05, -218.93),
    new THREE.Vector3(-497.36, 2.05, -219.65), new THREE.Vector3(-502.43, 2.05, -220.37), new THREE.Vector3(-507.50, 2.05, -221.09),
    new THREE.Vector3(-512.58, 2.05, -221.81), new THREE.Vector3(-517.65, 2.06, -222.53), new THREE.Vector3(-522.12, 2.06, -224.69),
    new THREE.Vector3(-525.72, 2.06, -228.27), new THREE.Vector3(-528.57, 2.07, -232.45), new THREE.Vector3(-530.21, 2.07, -237.27),
    new THREE.Vector3(-530.50, 2.08, -242.38), new THREE.Vector3(-530.79, 2.09, -247.50), new THREE.Vector3(-531.07, 2.09, -252.61),
    new THREE.Vector3(-531.36, 2.10, -257.73), new THREE.Vector3(-531.65, 2.11, -262.84), new THREE.Vector3(-531.93, 2.12, -267.96),
    new THREE.Vector3(-532.22, 2.12, -273.08), new THREE.Vector3(-532.51, 2.13, -278.19), new THREE.Vector3(-532.80, 2.14, -283.31),
    new THREE.Vector3(-533.08, 2.15, -288.42), new THREE.Vector3(-533.37, 2.16, -293.54), new THREE.Vector3(-533.66, 2.17, -298.66),
    new THREE.Vector3(-533.94, 2.17, -303.77), new THREE.Vector3(-534.23, 2.18, -308.89), new THREE.Vector3(-534.52, 2.19, -314.00),
    new THREE.Vector3(-534.80, 2.20, -319.12), new THREE.Vector3(-535.09, 2.21, -324.23), new THREE.Vector3(-535.38, 2.22, -329.35),
    new THREE.Vector3(-535.66, 2.23, -334.47), new THREE.Vector3(-536.28, 2.23, -339.55), new THREE.Vector3(-536.91, 2.24, -344.64),
    new THREE.Vector3(-537.55, 2.25, -349.72), new THREE.Vector3(-538.36, 2.26, -354.78), new THREE.Vector3(-539.20, 2.26, -359.83),
    new THREE.Vector3(-540.29, 2.27, -364.84), new THREE.Vector3(-541.38, 2.28, -369.85), new THREE.Vector3(-542.47, 2.28, -374.85),
    new THREE.Vector3(-543.56, 2.29, -379.86), new THREE.Vector3(-544.65, 2.29, -384.87), new THREE.Vector3(-545.74, 2.29, -389.87),
    new THREE.Vector3(-547.15, 2.30, -394.76), new THREE.Vector3(-550.07, 2.30, -398.90), new THREE.Vector3(-554.26, 2.30, -401.66),
    new THREE.Vector3(-559.25, 2.30, -402.64), new THREE.Vector3(-564.32, 2.30, -402.46), new THREE.Vector3(-569.05, 2.29, -400.79),
    new THREE.Vector3(-573.03, 2.29, -397.58), new THREE.Vector3(-576.58, 2.27, -393.90), new THREE.Vector3(-579.43, 2.26, -389.64),
    new THREE.Vector3(-582.28, 2.25, -385.38), new THREE.Vector3(-585.12, 2.23, -381.11), new THREE.Vector3(-587.97, 2.21, -376.85),
    new THREE.Vector3(-591.58, 2.18, -373.24), new THREE.Vector3(-595.56, 2.16, -370.11), new THREE.Vector3(-600.31, 2.13, -368.25),
    new THREE.Vector3(-605.35, 2.10, -367.38), new THREE.Vector3(-610.47, 2.07, -367.55), new THREE.Vector3(-615.46, 2.04, -368.68),
    new THREE.Vector3(-620.00, 2.01, -371.03), new THREE.Vector3(-624.50, 1.98, -373.48), new THREE.Vector3(-629.00, 1.94, -375.93),
    new THREE.Vector3(-633.56, 1.91, -378.24), new THREE.Vector3(-638.31, 1.87, -380.15), new THREE.Vector3(-643.31, 1.84, -381.26),
    new THREE.Vector3(-648.39, 1.80, -381.88), new THREE.Vector3(-653.49, 1.76, -382.36), new THREE.Vector3(-658.60, 1.73, -382.84),
    new THREE.Vector3(-663.69, 1.69, -383.39), new THREE.Vector3(-668.78, 1.66, -383.95), new THREE.Vector3(-673.88, 1.63, -384.51),
    new THREE.Vector3(-678.97, 1.59, -385.07), new THREE.Vector3(-684.06, 1.56, -385.62), new THREE.Vector3(-689.16, 1.53, -386.18),
    new THREE.Vector3(-694.25, 1.50, -386.74), new THREE.Vector3(-699.34, 1.47, -387.30), new THREE.Vector3(-704.41, 1.44, -388.01),
    new THREE.Vector3(-709.44, 1.42, -388.99), new THREE.Vector3(-714.29, 1.40, -390.65), new THREE.Vector3(-718.50, 1.37, -393.49),
    new THREE.Vector3(-721.54, 1.35, -397.59), new THREE.Vector3(-723.31, 1.34, -402.39), new THREE.Vector3(-724.03, 1.32, -407.39),
    new THREE.Vector3(-723.39, 1.31, -412.48), new THREE.Vector3(-722.54, 1.31, -417.52), new THREE.Vector3(-721.40, 1.30, -422.52),
    new THREE.Vector3(-719.95, 1.30, -427.42), new THREE.Vector3(-718.16, 1.30, -432.22), new THREE.Vector3(-716.21, 1.28, -436.96),
    new THREE.Vector3(-714.12, 1.26, -441.64), new THREE.Vector3(-711.91, 1.24, -446.26), new THREE.Vector3(-709.47, 1.21, -450.76),
    new THREE.Vector3(-706.96, 1.17, -455.23), new THREE.Vector3(-704.35, 1.13, -459.64), new THREE.Vector3(-701.50, 1.09, -463.90),
    new THREE.Vector3(-698.59, 1.04, -468.11), new THREE.Vector3(-695.52, 1.00, -472.21), new THREE.Vector3(-692.44, 0.95, -476.31),
    new THREE.Vector3(-688.97, 0.91, -480.07), new THREE.Vector3(-685.46, 0.86, -483.80), new THREE.Vector3(-681.95, 0.82, -487.53),
    new THREE.Vector3(-678.42, 0.78, -491.25), new THREE.Vector3(-674.69, 0.74, -494.76), new THREE.Vector3(-670.86, 0.71, -498.15),
    new THREE.Vector3(-666.70, 0.69, -501.14), new THREE.Vector3(-662.32, 0.67, -503.81), new THREE.Vector3(-657.76, 0.65, -506.14),
    new THREE.Vector3(-653.15, 0.65, -508.37), new THREE.Vector3(-648.40, 0.65, -510.29), new THREE.Vector3(-643.65, 0.64, -512.21),
    new THREE.Vector3(-638.82, 0.62, -513.88), new THREE.Vector3(-633.85, 0.60, -515.12), new THREE.Vector3(-628.82, 0.57, -516.02),
    new THREE.Vector3(-623.72, 0.54, -516.55), new THREE.Vector3(-618.60, 0.50, -516.82), new THREE.Vector3(-613.48, 0.47, -516.98),
    new THREE.Vector3(-608.37, 0.43, -516.73), new THREE.Vector3(-603.25, 0.39, -516.48), new THREE.Vector3(-598.15, 0.34, -515.96),
    new THREE.Vector3(-593.06, 0.30, -515.43), new THREE.Vector3(-587.96, 0.27, -514.90), new THREE.Vector3(-582.87, 0.23, -514.29),
    new THREE.Vector3(-577.81, 0.19, -513.53), new THREE.Vector3(-572.74, 0.16, -512.77), new THREE.Vector3(-567.67, 0.13, -512.01),
    new THREE.Vector3(-562.60, 0.11, -511.25), new THREE.Vector3(-557.54, 0.10, -510.49), new THREE.Vector3(-552.47, 0.08, -509.74),
  ];

  const rawCurve = new THREE.CatmullRomCurve3(rawPoints, true, 'catmullrom', 0.35);
  rawCurve.arcLengthDivisions = 1600;
  rawCurve.updateArcLengths();
  const scaledPoints = smoothClosedCenterline(rawCurve, MEXICO_TRACK_LENGTH_M, 2, 840, 1.0);
  // Keep the resampled elevation inside the documented 0.00..3.00 m relief (Catmull-Rom y overshoot).
  for (const p of scaledPoints) p.y = THREE.MathUtils.clamp(p.y, 0, 3);
  let curve = new THREE.CatmullRomCurve3(scaledPoints, true, 'centripetal');
  curve.arcLengthDivisions = 1600;
  curve.updateArcLengths();
  // The final centripetal spline shortens the 840-point polyline by ~0.4 m; refit XZ to 4304.0 m.
  const fit = MEXICO_TRACK_LENGTH_M / curve.getLength();
  if (Math.abs(fit - 1) > 1e-7) {
    for (const p of scaledPoints) {
      p.x *= fit;
      p.z *= fit;
    }
    curve = new THREE.CatmullRomCurve3(scaledPoints, true, 'centripetal');
    curve.arcLengthDivisions = 1600;
    curve.updateArcLengths();
  }
  const length = curve.getLength();

  const N = MEXICO_SPEED_BINS;
  const ds = length / N;
  const smoothedSpeed = new Float32Array(N);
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

  // ---- Variable track half-width profile (metres), generated from satellite knots (osm-sat-notes.md §7)
  //      with OSM area-widths.json fallback in the esses corridor.
  const halfWidthProfile = new Float32Array([
    7.49, 7.50, 7.50, 7.50, 7.50, 7.50, 7.50, 7.50, 7.50, 7.50, 7.50, 7.50,
    7.50, 7.50, 7.50, 7.50, 7.50, 7.50, 7.50, 7.50, 7.50, 7.50, 7.50, 7.52,
    7.55, 7.59, 7.64, 7.69, 7.73, 7.78, 7.83, 7.88, 7.93, 7.97, 8.02, 8.05,
    8.06, 8.04, 8.00, 7.95, 7.91, 7.86, 7.81, 7.74, 7.66, 7.58, 7.49, 7.41,
    7.33, 7.24, 7.16, 7.08, 7.00, 6.92, 6.84, 6.77, 6.69, 6.61, 6.53, 6.46,
    6.38, 6.30, 6.23, 6.17, 6.14, 6.13, 6.13, 6.13, 6.13, 6.13, 6.12, 6.12,
    6.12, 6.10, 6.09, 6.07, 6.06, 6.04, 6.03, 6.02, 6.02, 6.03, 6.06, 6.09,
    6.12, 6.15, 6.18, 6.21, 6.26, 6.34, 6.45, 6.57, 6.69, 6.81, 6.93, 7.05,
    7.19, 7.39, 7.64, 7.93, 8.26, 8.65, 9.10, 9.50, 9.74, 9.82, 9.75, 9.56,
    9.30, 9.02, 8.74, 8.45, 8.14, 7.80, 7.44, 7.08, 6.72, 6.42, 6.22, 6.14,
    6.13, 6.13, 6.12, 6.12, 6.11, 6.10, 6.08, 6.06, 6.04, 6.03, 6.04, 6.09,
    6.17, 6.22, 6.25, 6.25, 6.25, 6.25, 6.25, 6.25, 6.25, 6.25, 6.25, 6.25,
    6.25, 6.25, 6.25, 6.25, 6.25, 6.25, 6.25, 6.25, 6.25, 6.25, 6.25, 6.25,
    6.25, 6.25, 6.25, 6.25, 6.25, 6.25, 6.25, 6.25, 6.25, 6.25, 6.25, 6.24,
    6.22, 6.18, 6.12, 6.06, 6.00, 5.94, 5.88, 5.82, 5.75, 5.67, 5.58, 5.53,
    5.50, 5.50, 5.50, 5.50, 5.50, 5.50, 5.51, 5.53, 5.55, 5.57, 5.59, 5.61,
    5.67, 5.85, 6.05, 6.10, 5.98, 5.86, 5.81, 5.80, 5.79, 5.77, 5.74, 5.71,
    5.70, 5.68, 5.65, 5.64, 5.65, 5.68, 5.71, 5.73, 5.75, 5.78, 5.83, 5.90,
    5.94, 5.92, 5.85, 5.83, 5.87, 5.93, 5.95, 5.94, 5.88, 5.81, 5.77, 5.77,
    5.80, 5.81, 5.79, 5.76, 5.73, 5.72, 5.73, 5.75, 5.77, 5.80, 5.80, 5.81,
    5.90, 6.04, 6.20, 6.31, 6.35, 6.34, 6.32, 6.31, 6.31, 6.29, 6.24, 6.16,
    6.08, 6.00, 5.94, 5.90, 5.83, 5.72, 5.68, 5.81, 6.07, 6.32, 6.46, 6.50,
    6.49, 6.46, 6.39, 6.28, 6.16, 6.03, 5.92, 5.88, 5.92, 6.02, 6.14, 6.20,
    6.20, 6.13, 6.04, 5.95, 5.92, 5.93, 5.96, 6.03, 6.11, 6.18, 6.24, 6.27,
    6.28, 6.26, 6.24, 6.21, 6.19, 6.16, 6.14, 6.13, 6.12, 6.12, 6.11, 6.10,
    6.09, 6.07, 6.07, 6.06, 6.05, 6.04, 6.03, 5.99, 5.95, 6.05, 6.30, 6.54,
    6.70, 6.81, 6.91, 6.97, 7.00, 7.02, 7.12, 7.38, 7.83, 8.32, 8.66, 8.73,
    8.51, 8.00, 7.37, 6.82, 6.46, 6.29, 6.24, 6.22, 6.21, 6.23, 6.26, 6.29,
    6.32, 6.34, 6.39, 6.53, 6.90, 7.38, 7.71, 7.82, 7.77, 7.58, 7.26, 6.96,
    6.80, 6.76, 6.78, 6.81, 6.86, 6.92, 7.01, 7.10, 7.21, 7.31, 7.40, 7.47,
  ]);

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

  // ---- Mexico 17-turn racing line: apex anchors + conflict-aware mid points.
  // Lane cap = halfWidth + 0.28 m (2 tyres on the kerb) and <= 0.55 / kappa so the line never folds
  // over the centreline in the tight stadium complex (T13 R ~ 20 m, T14/T15/T16 nose-to-tail).
  const lineCap = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const k = Math.abs(curvatureProfile[i]) / (4 * ds);
    lineCap[i] = Math.min(halfWidthProfile[i] + 0.28, 0.55 / Math.max(k, 0.005));
  }
  const mexicoWaypoints: [number, number][] = [
    [0.1306, -3.00], [0.2761, -7.36], [0.2889, 10.02], [0.2986, 0.00],
    [0.3083, -8.73], [0.3153, 0.00], [0.3222, 7.00], [0.3327, -5.43],
    [0.4042, -1.20], [0.4733, 5.40], [0.4861, -6.10], [0.4944, 0.00],
    [0.5028, 5.78], [0.5194, -4.63], [0.5361, 6.13], [0.5466, -5.19],
    [0.5750, -1.20], [0.6011, 5.23], [0.6139, -6.21], [0.6250, 0.00],
    [0.6361, 6.09], [0.6472, 0.00], [0.6583, -6.08], [0.6681, 5.27],
    [0.6806, 1.20], [0.6930, -5.57], [0.7028, 6.28], [0.7139, 0.00],
    [0.7250, -6.60], [0.7355, 5.77], [0.7917, 1.20], [0.8456, -5.35],
    [0.8583, 6.33], [0.8675, -6.03], [0.8792, -1.20], [0.8908, 7.47],
    [0.9000, -8.79], [0.9069, 0.00], [0.9139, 6.57], [0.9250, -6.51],
    [0.9333, 0.00], [0.9417, 6.81], [0.9569, -5.20], [0.9722, 7.06],
    [0.9827, -6.29],
  ];

  // Periodic Catmull-Rom interpolation across waypoints -> C1 smooth 360-bin racing line
  const wpN = mexicoWaypoints.length;
  const rawLine = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const t = i / N;
    let k = wpN - 1;
    for (let j = 0; j < wpN; j++) {
      const t0 = mexicoWaypoints[j][0];
      const t1w = mexicoWaypoints[(j + 1) % wpN][0];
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
    const t0 = mexicoWaypoints[k][0];
    const t1w = mexicoWaypoints[(k + 1) % wpN][0];
    const segSpan = t1w > t0 ? t1w - t0 : 1 - t0 + t1w;
    const rel = t >= t0 ? t - t0 : 1 - t0 + t;
    const u = THREE.MathUtils.clamp(rel / Math.max(1e-5, segSpan), 0, 1);

    const y0 = mexicoWaypoints[(k - 1 + wpN) % wpN][1];
    const y1 = mexicoWaypoints[k][1];
    const y2 = mexicoWaypoints[(k + 1) % wpN][1];
    const y3 = mexicoWaypoints[(k + 2) % wpN][1];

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
  // scale -> the rapid direction changes in the stadium stay physically followable.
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
  // Mexico calibration: top speed 358 km/h, 82 km/h floor (stadium hairpins), 231 km/h per rad,
  // 31 m/s^2 braking, 8.0 m/s^2 drag-limited acceleration; raw lap 83.03 s / 83.0 = paceScale 1.0004.
  const envSpeed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const nPrev = racingLineProfile[(i - 1 + N) % N];
    const nNext = racingLineProfile[(i + 1) % N];
    const d2n = (nNext - 2 * racingLineProfile[i] + nPrev) * invDs2;
    const effK = Math.abs(curvatureProfile[i] / (4 * ds) - d2n * 0.65);
    const effAngle = effK * (4 * ds);
    const blendedAngle = Math.abs(curvatureProfile[i]) * 0.55 + effAngle * 0.45;
    envSpeed[i] = Math.max(82, 358 - Math.min(276, blendedAngle * 231));
  }

  // Forward-Backward physical speed solver (31 m/s^2 braking, 8.0 m/s^2 acceleration).
  const vMs = new Float32Array(N);
  for (let i = 0; i < N; i++) vMs[i] = envSpeed[i] / 3.6;
  const aBrake = 31.0;
  const aAccel = 8.0;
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
  const envSmoothed = smoothCircular(envSpeedKmh, 2);

  // Calibrate clean baseline envelope to MEXICO_REF_LAP_SEC (83.0 s): paceScale ~1.00.
  let rawLapSec = 0;
  for (let i = 0; i < N; i++) rawLapSec += ds / (envSmoothed[i] / 3.6);
  const paceScale = rawLapSec / MEXICO_REF_LAP_SEC;
  for (let i = 0; i < N; i++) {
    smoothedSpeed[i] = THREE.MathUtils.clamp(envSmoothed[i] * paceScale, 80, 362);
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
    halfWidth: MEXICO_HALF_WIDTH,
    kerbWidth: MEXICO_KERB_WIDTH,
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
