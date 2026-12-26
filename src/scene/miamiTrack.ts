import * as THREE from 'three';
import {
  MIAMI_HALF_WIDTH,
  MIAMI_KERB_WIDTH,
  MIAMI_SPEED_BINS,
  buildMiamiTrackProfile,
} from '../sim/miamiGeometry';
import type { BahrainTrack, BroadcastCam } from './bahrainTrack';
import {
  DEFAULT_GARAGE_TEAMS,
  DEFAULT_TEAM_COLORS,
  GARAGE_BAY_SPAN_M,
  buildDatePalmCanopyGeometry,
  buildRibbonGeometry,
  buildTeamGarageBays,
  buildWobbleDiscGeometry,
  createGrandstand,
  createTrackClearanceHelper,
  makeAsphaltTexture,
  makeBannerTexture,
  makeBrakingBoardTexture,
  makeCheckeredLineTexture,
  makeCrowdTexture,
  makeFloodlightGlowTexture,
  makeGroundTexture,
  makeKerbTexture,
  makeRunoffTexture,
  sampleTrackFrame,
  validateIndexedGeometries,
} from './trackShared';

/**
 * Miami International Autodrome (Miami GP, Round 6, DAY, Sprint Weekend).
 * 1:1 centreline from 7 verified OpenStreetMap F1 GP ways (5,412 m, 19 turns, CCW, 57 laps)
 * around Hard Rock Stadium (Miami Gardens, Florida). Built with shared `trackShared.ts` helpers:
 * variable asphalt width (10.4-15.0 m verified on Esri z19 satellite), +2.9 m T14-T15 uphill
 * chicane crest, right-hand (+1) pit lane & 277 m permanent Paddock/Garage building, Hard Rock
 * Stadium with 4 corner spire masts, MIA Marina (turquoise lagoon + 10 yachts), Florida's Turnpike
 * elevated overpass viaduct, Snake Creek Canal, Miami Open tennis campus, arching Florida date palms,
 * and strict zero-intrusion clearance checks on every structure & prop.
 */
const LINE_WIDTH = 0.3;
const KERB_WIDTH = MIAMI_KERB_WIDTH;
const APRON_WIDTH = 7.5;
const SKIRT_WIDTH = 28;
const GROUND_Y = -0.8;
const SAMPLES = 1400;
const SF_T = 0.06;

// Real OSM pit lane (way 1017340352): RIGHT-hand side (+1), between track & Hard Rock Stadium
// entryT = 0.9750 (T18 exit) -> exitT = 0.1242 (after T1 hairpin, merging at T2)
const PIT_LANE_START_T = 0.9750;
const PIT_LANE_END_T = 0.1242;
const PIT_INNER_LAT = 8.4; // Verified on Esri z19 sat-sf-measured.jpg (+8.2m pit wall)
const PIT_OUTER_LAT = 20.6; // Verified on Esri z19 (+20.8m front of Paddock/Garage way 1017340353)
const inPitLaneZone = (t: number) => t >= PIT_LANE_START_T || t <= PIT_LANE_END_T;

// Race-weekend Miami Grandstands placed around key viewing zones (validated clear of track/pit, canal & each other)
const MIAMI_STANDS: readonly { name: string; x: number; z: number; w: number; d: number; h: number }[] = [
  { name: 'Main_SF', x: 5, z: -200, w: 175, d: 24, h: 19 },
  { name: 'Turn1_North', x: 242, z: -62, w: 92, d: 20, h: 17 },
  { name: 'Turn1_South', x: 268, z: 78, w: 92, d: 20, h: 16 },
  { name: 'Marina_North', x: -640, z: 22, w: 105, d: 20, h: 16 },
  { name: 'Marina_West', x: -795, z: 132, w: 115, d: 22, h: 17 },
  { name: 'Marina_South', x: -635, z: 252, w: 110, d: 20, h: 16 },
  { name: 'Family_South', x: 55, z: 342, w: 130, d: 22, h: 17 },
  { name: 'BeachClub_T11', x: 725, z: 105, w: 105, d: 20, h: 16 },
  { name: 'East_T12', x: 545, z: -30, w: 95, d: 20, h: 16 },
  { name: 'Turn18_South', x: -455, z: -130, w: 105, d: 20, h: 17 },
  { name: 'Turn18_West', x: -642, z: -232, w: 100, d: 20, h: 16 },
];

// OSM Florida's Turnpike elevated highway & flyover ramp crossing the east complex (ways 39361802/815 & 39361975)
// Endpoints smoothly descend to grounded abutments outside the circuit perimeter (zero floating cut-off ends!).
const TURNPIKE_MAIN_A: readonly [number, number, number][] = [
  [815, 2.0, 260], [815, 9.5, 110], [812, 12.6, -40], [811, 13.4, -180], [810, 12.8, -330], [808, 4.0, -480],
];
const TURNPIKE_FLYOVER: readonly [number, number, number][] = [
  [840, 3.5, 60], [838, 10.5, -52], [833, 12.8, -110], [814, 13.8, -155], [786, 14.0, -188],
  [750, 13.6, -214], [705, 12.6, -230], [645, 9.5, -236], [565, 3.0, -238], [505, 0.2, -238],
];

export function createMiamiTrack(): BahrainTrack {
  const group = new THREE.Group();
  const profile = buildMiamiTrackProfile();
  const { curve, length, curvatureProfile, getHalfWidthAt } = profile;
  const SPEED_BINS = MIAMI_SPEED_BINS;

  const hwAt = (t: number) => getHalfWidthAt(t);
  const clearance = createTrackClearanceHelper(
    curve,
    hwAt,
    KERB_WIDTH,
    { entryT: PIT_LANE_START_T, exitT: PIT_LANE_END_T, fastLat: 12.2, boxLat: 17.8 },
    1500,
  );

  // ---- Shared Materials & Signature Miami Turquoise / Coral-Pink Palette
  const asphaltTex = makeAsphaltTexture('#2f3540', 0.09);
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    roughness: 0.74,
    metalness: 0.1,
  });
  const pitAsphaltMat = new THREE.MeshStandardMaterial({
    map: makeAsphaltTexture('#272d36', 0.075),
    roughness: 0.8,
    metalness: 0.06,
  });
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const kerbMat = new THREE.MeshLambertMaterial({
    map: makeKerbTexture('#e11d48', '#f8fafc'), // Signature Miami red & white kerbs
  });
  const runoffMat = new THREE.MeshLambertMaterial({
    map: makeRunoffTexture('#00b4d8', '#0077b6', '#f8fafc', '#4a7c4e', '#d6cbb0'), // Miami turquoise-aqua runoff!
  });
  const groundTex = makeGroundTexture('#4f6b47', 'rgba(130,170,115,0.11)', 'rgba(35,52,38,0.12)');
  groundTex.repeat.set(64, 64);
  const groundMat = new THREE.MeshLambertMaterial({ map: groundTex });
  const campusPavingMat = new THREE.MeshLambertMaterial({ color: 0x454c57 });
  const skirtMat = new THREE.MeshLambertMaterial({ color: 0x4a5751 });

  const concreteMat = new THREE.MeshLambertMaterial({ color: 0xd8dee6 });
  const roofWhiteMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
  const roofSlateMat = new THREE.MeshLambertMaterial({ color: 0xcbd5e1 });
  const steelMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
  const bridgeGreenMat = new THREE.MeshLambertMaterial({ color: 0x1e6b52 });
  const glassMat = new THREE.MeshLambertMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.48 });
  const miamiAquaMat = new THREE.MeshLambertMaterial({ color: 0x00b4d8 });
  const miamiPinkMat = new THREE.MeshLambertMaterial({ color: 0xff4d94 });
  const miamiOrangeMat = new THREE.MeshLambertMaterial({ color: 0xfc4c02 });
  const stadiumTealMat = new THREE.MeshLambertMaterial({ color: 0x008e97 });
  const woodMat = new THREE.MeshLambertMaterial({ color: 0xa47551 });
  const crowdMat = new THREE.MeshLambertMaterial({
    map: makeCrowdTexture(['#00b4d8', '#ff4d94', '#f8fafc', '#fc4c02', '#008e97', '#fbbf24', '#38bdf8']),
    side: THREE.DoubleSide,
  });

  const dummy = new THREE.Object3D();

  // ---- South Florida Subtropical Ground Plane & Stadium Campus Parking Pad
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(4200, 3600), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, GROUND_Y, 0);
  ground.name = 'miami_ground';
  group.add(ground);

  const campusPad = new THREE.Mesh(new THREE.PlaneGeometry(1620, 650), campusPavingMat);
  campusPad.rotation.x = -Math.PI / 2;
  campusPad.position.set(0, GROUND_Y + 0.04, 15);
  campusPad.name = 'miami_campus_pad';
  group.add(campusPad);

  // ---- LANDMARK 1: Snake Creek Canal (OSM 43705532, running directly north of 1.32 km Back Straight)
  const canalWaterMat = new THREE.MeshStandardMaterial({
    color: 0x0d5c75,
    roughness: 0.22,
    metalness: 0.45,
  });
  const canalWater = new THREE.Mesh(new THREE.PlaneGeometry(2800, 56), canalWaterMat);
  canalWater.rotation.x = -Math.PI / 2;
  canalWater.position.set(0, GROUND_Y + 0.08, -342);
  canalWater.name = 'miami_snake_creek_canal';
  group.add(canalWater);
  for (const bankZ of [-314, -370]) {
    const bank = new THREE.Mesh(new THREE.BoxGeometry(2800, 0.8, 3.0), concreteMat);
    bank.position.set(0, GROUND_Y + 0.35, bankZ);
    group.add(bank);
  }

  // ---- Main Track Asphalt, White Lines, Selective Apex Kerbs, Turquoise Run-Off Aprons & Skirts
  const roadGeo = buildRibbonGeometry(curve, {
    samples: SAMPLES,
    lengthM: length,
    uvLenM: 22,
    latLeft: (t) => -hwAt(t),
    latRight: (t) => hwAt(t),
    yLeft: () => 0.05,
    yRight: () => 0.05,
  });
  const roadMesh = new THREE.Mesh(roadGeo, asphaltMat);
  roadMesh.name = 'miami_asphalt';
  group.add(roadMesh);

  for (const side of [-1, 1] as const) {
    const lineGeo = buildRibbonGeometry(curve, {
      samples: SAMPLES,
      lengthM: length,
      uvLenM: 12,
      latLeft: (t) => side * hwAt(t) - LINE_WIDTH * 0.5,
      latRight: (t) => side * hwAt(t) + LINE_WIDTH * 0.5,
      yLeft: () => 0.08,
      yRight: () => 0.08,
      skip: side === 1 ? inPitLaneZone : undefined,
    });
    group.add(new THREE.Mesh(lineGeo, lineMat));

    const kerbGeo = buildRibbonGeometry(curve, {
      samples: SAMPLES,
      lengthM: length,
      uvLenM: 4.5,
      latLeft: (t) => (side === 1 ? hwAt(t) + 0.08 : -hwAt(t) - KERB_WIDTH),
      latRight: (t) => (side === 1 ? hwAt(t) + KERB_WIDTH : -hwAt(t) - 0.08),
      yLeft: () => 0.095,
      yRight: () => 0.095,
      skip: (t) => {
        if (side === 1 && inPitLaneZone(t)) return true;
        const bin = Math.floor((((t % 1) + 1) % 1) * SPEED_BINS);
        return Math.abs(curvatureProfile[bin]) < 0.045;
      },
    });
    group.add(new THREE.Mesh(kerbGeo, kerbMat));

    const apronGeo = buildRibbonGeometry(curve, {
      samples: SAMPLES,
      lengthM: length,
      uvLenM: 18,
      latLeft: (t) => (side === 1 ? hwAt(t) + 0.05 : -hwAt(t) - APRON_WIDTH),
      latRight: (t) => (side === 1 ? hwAt(t) + APRON_WIDTH : -hwAt(t) - 0.05),
      yLeft: () => 0.02,
      yRight: () => 0.02,
      skip: side === 1 ? inPitLaneZone : undefined,
    });
    group.add(new THREE.Mesh(apronGeo, runoffMat));

    const skirtGeo = buildRibbonGeometry(curve, {
      samples: Math.floor(SAMPLES / 2),
      lengthM: length,
      uvLenM: 36,
      latLeft: (t) => (side === 1 ? hwAt(t) + APRON_WIDTH - 0.2 : -hwAt(t) - APRON_WIDTH - SKIRT_WIDTH),
      latRight: (t) => (side === 1 ? hwAt(t) + APRON_WIDTH + SKIRT_WIDTH : -hwAt(t) - APRON_WIDTH + 0.2),
      yLeft: (t) => (side === 1 ? 0.0 : GROUND_Y - curve.getPointAt(t).y),
      yRight: (t) => (side === 1 ? GROUND_Y - curve.getPointAt(t).y : 0.0),
    });
    group.add(new THREE.Mesh(skirtGeo, skirtMat));
  }

  // ---- Start/Finish Checkered Line & 22 Starting Grid Boxes (aligned 1:1 with sat-sf-measured.jpg)
  const sfFrame = sampleTrackFrame(curve, SF_T);
  const sfHW = hwAt(SF_T);
  const sfLine = new THREE.Mesh(
    new THREE.PlaneGeometry(sfHW * 2, 2.2),
    new THREE.MeshBasicMaterial({ map: makeCheckeredLineTexture() }),
  );
  sfLine.rotation.x = -Math.PI / 2;
  sfLine.rotation.z = Math.atan2(sfFrame.tan.x, sfFrame.tan.z);
  sfLine.position.set(sfFrame.pos.x, sfFrame.pos.y + 0.09, sfFrame.pos.z);
  group.add(sfLine);

  const gridBoxGeo = new THREE.PlaneGeometry(2.3, 0.32);
  for (let slot = 0; slot < 22; slot++) {
    const offM = 14 + slot * 8;
    const tGrid = (1 + SF_T - offM / length) % 1;
    const gf = sampleTrackFrame(curve, tGrid);
    const lat = slot % 2 === 0 ? -2.6 : 2.6;
    const mark = new THREE.Mesh(gridBoxGeo, lineMat);
    mark.rotation.x = -Math.PI / 2;
    mark.rotation.z = Math.atan2(gf.tan.x, gf.tan.z);
    mark.position.set(gf.pos.x + gf.right.x * lat, gf.pos.y + 0.09, gf.pos.z + gf.right.z * lat);
    group.add(mark);
  }

  // ---- Pit Lane Complex (Right-hand side +1, real OSM span 0.9750 -> 0.1242)
  const pitGeo = buildRibbonGeometry(curve, {
    samples: SAMPLES,
    lengthM: length,
    uvLenM: 18,
    latLeft: () => PIT_INNER_LAT - 0.6,
    latRight: () => PIT_OUTER_LAT + 0.6,
    yLeft: () => 0.04,
    yRight: () => 0.04,
    skip: (t) => !inPitLaneZone(t),
  });
  const pitMesh = new THREE.Mesh(pitGeo, pitAsphaltMat);
  pitMesh.name = 'miami_pit_lane';
  group.add(pitMesh);

  const pitWallGeo = buildRibbonGeometry(curve, {
    samples: Math.floor(SAMPLES / 2),
    lengthM: length,
    uvLenM: 16,
    latLeft: () => PIT_INNER_LAT - 0.25,
    latRight: () => PIT_INNER_LAT + 0.25,
    yLeft: () => 1.05,
    yRight: () => 1.05,
    skip: (t) => {
      const tt = ((t % 1) + 1) % 1;
      return !(tt >= 0.008 && tt <= 0.092);
    },
  });
  group.add(new THREE.Mesh(pitWallGeo, concreteMat));

  // ---- Permanent 3-Story Paddock/Garage Building (OSM way 1017340353: len ~270 m, front +23.0 m, depth 22 m)
  // Tucked cleanly between Pit Lane (+20.6 m) and Hard Rock Stadium NE wall (+54.4 m) with zero curve intrusion!
  const garageBoxSpanStart = 0.025;
  const garageBoxSpanEnd = 0.071;
  const teamBoxes: Record<string, number> = {};
  const pitMidT = (garageBoxSpanStart + garageBoxSpanEnd) * 0.5;
  const pitMidFrame = sampleTrackFrame(curve, pitMidT);
  const pitYaw = Math.atan2(pitMidFrame.tan.x, pitMidFrame.tan.z);

  const pitBuilding = new THREE.Group();
  pitBuilding.name = 'miami_pit_building';
  const pbDepth = 22.0;
  const pbLen = length * (garageBoxSpanEnd - garageBoxSpanStart) + 18; // ~267 m along straight, clear of T19 bend
  const pbDrop = Math.max(0.5, pitMidFrame.pos.y - GROUND_Y + 0.5);
  const pbPlinth = new THREE.Mesh(new THREE.BoxGeometry(pbDepth + 1.0, pbDrop + 0.4, pbLen + 2), steelMat);
  pbPlinth.position.set(0, -pbDrop * 0.5 + 0.1, 0);
  pitBuilding.add(pbPlinth);

  // Ground floor set back behind real V4-02 recessed garage bays; upper floors stay full depth.
  const BAY_FACADE_X = pbDepth * 0.5; // 11.0 local => lat +23.0 m
  const BAY_DEPTH = 7.5;
  const BAY_HEIGHT = 4.05;
  const WALL_HEIGHT = 6.2;
  const GARAGE_FACADE_LAT = PIT_OUTER_LAT + 2.4; // 23.0 m
  const lowerBackFrontX = BAY_FACADE_X - BAY_DEPTH - 0.15;
  const pbLower = new THREE.Mesh(
    new THREE.BoxGeometry(lowerBackFrontX + BAY_FACADE_X, WALL_HEIGHT, pbLen),
    concreteMat,
  );
  pbLower.position.set((lowerBackFrontX - BAY_FACADE_X) * 0.5, WALL_HEIGHT * 0.5, 0);
  const pbUpper = new THREE.Mesh(new THREE.BoxGeometry(pbDepth, 12.2 - WALL_HEIGHT, pbLen), concreteMat);
  pbUpper.position.set(0, WALL_HEIGHT + (12.2 - WALL_HEIGHT) * 0.5, 0);
  pitBuilding.add(pbLower, pbUpper);

  // Iconic white louvered Paddock Club canopy roof visible on sat-sf-raw.jpg
  const pbRoof = new THREE.Mesh(new THREE.BoxGeometry(pbDepth + 2.0, 0.9, pbLen + 3), roofWhiteMat);
  pbRoof.position.set(0.4, 12.6, 0);
  pitBuilding.add(pbRoof);

  // Track-facing facade is local +X (-right direction since pit building sits at +right!)
  const pbGlass = new THREE.Mesh(new THREE.BoxGeometry(0.6, 4.6, pbLen - 6), glassMat);
  pbGlass.position.set(pbDepth * 0.5 + 0.1, 8.2, 0);
  pitBuilding.add(pbGlass);

  const pbAquaStripe = new THREE.Mesh(new THREE.BoxGeometry(pbDepth + 0.8, 0.85, pbLen + 0.8), miamiAquaMat);
  pbAquaStripe.position.set(0, 11.4, 0);
  pitBuilding.add(pbAquaStripe);
  const pbPinkStripe = new THREE.Mesh(new THREE.BoxGeometry(pbDepth + 0.9, 0.45, pbLen + 1.0), miamiPinkMat);
  pbPinkStripe.position.set(0, 12.05, 0);
  pitBuilding.add(pbPinkStripe);

  const roofSign = new THREE.Mesh(
    new THREE.PlaneGeometry(68, 7.6),
    new THREE.MeshBasicMaterial({
      map: makeBannerTexture('MIAMI GRAND PRIX 2026', '#0f172a', '#f8fafc', '#00b4d8'),
    }),
  );
  roofSign.position.set(pbDepth * 0.5 + 0.4, 16.4, 0);
  roofSign.rotation.y = Math.PI / 2;
  pitBuilding.add(roofSign);

  const pbCenterLat = PIT_OUTER_LAT + 2.4 + pbDepth * 0.5; // front at +23.0 m, back at +45.0 m (9.4 m clear of stadium!)
  pitBuilding.position.set(
    pitMidFrame.pos.x + pitMidFrame.right.x * pbCenterLat,
    pitMidFrame.pos.y,
    pitMidFrame.pos.z + pitMidFrame.right.z * pbCenterLat,
  );
  pitBuilding.rotation.y = pitYaw;
  group.add(pitBuilding);

  // 11 team pit boxes + shared V4-02 garage bay row (recessed interiors, gantry, tyre racks, telemetry)
  const bayZ: number[] = [];
  DEFAULT_GARAGE_TEAMS.forEach((team, idx) => {
    const frac = idx / (DEFAULT_GARAGE_TEAMS.length - 1);
    const tBox = garageBoxSpanStart + frac * (garageBoxSpanEnd - garageBoxSpanStart);
    teamBoxes[team.code] = tBox;
    bayZ.push((tBox - pitMidT) * length);
  });
  const garageRow = buildTeamGarageBays({
    teams: DEFAULT_GARAGE_TEAMS,
    bayZ,
    bayWidth: 15.0,
    bayDepth: BAY_DEPTH,
    bayHeight: BAY_HEIGHT,
    wallHeight: WALL_HEIGHT,
    rowMinZ: -pbLen * 0.5,
    rowMaxZ: pbLen * 0.5,
    boxLaneDistance: GARAGE_FACADE_LAT - 17.8,
    stallSpanM: GARAGE_BAY_SPAN_M,
    nameplateWidth: 15.2,
    facadeColor: 0xd8dee6,
    namePrefix: 'miami_pit',
  });
  garageRow.position.x = BAY_FACADE_X;
  pitBuilding.add(garageRow);

  // ---- Start/Finish Gantry & 5 Red Start Lights (spans BOTH track & pit lane so legs sit 100% outside!)
  const gantry = new THREE.Group();
  gantry.name = 'miami_sf_gantry';
  const legLeftX = sfHW + 3.4; // +10.9 m left of centerline (outside kerb & apron)
  const legRightX = -(PIT_OUTER_LAT + 1.2); // -21.8 m right of centerline (next to Paddock wall, clear of pit!)
  const gantrySpan = legLeftX - legRightX;
  const gLegGeo = new THREE.BoxGeometry(1.1, 10.8, 1.1);
  const legL = new THREE.Mesh(gLegGeo, steelMat);
  legL.position.set(legLeftX, 5.4, 0);
  const legR = new THREE.Mesh(gLegGeo, steelMat);
  legR.position.set(legRightX, 5.4, 0);
  const gBeam = new THREE.Mesh(
    new THREE.BoxGeometry(gantrySpan + 1.4, 1.75, 1.45),
    new THREE.MeshBasicMaterial({
      map: makeBannerTexture('MIAMI INTERNATIONAL AUTODROME', '#0f172a', '#f8fafc', '#00b4d8'),
    }),
  );
  gBeam.position.set((legLeftX + legRightX) * 0.5, 9.8, 0);
  gantry.add(legL, legR, gBeam);

  const lightMats: THREE.MeshBasicMaterial[] = [];
  const lampGeo = new THREE.BoxGeometry(0.65, 0.9, 0.5);
  for (let i = 0; i < 5; i++) {
    const lm = new THREE.MeshBasicMaterial({ color: 0x1e293b });
    lightMats.push(lm);
    const lamp = new THREE.Mesh(lampGeo, lm);
    lamp.position.set(-4.0 + i * 2.0, 8.35, -0.55);
    gantry.add(lamp);
  }
  gantry.position.copy(sfFrame.pos);
  gantry.rotation.y = Math.atan2(sfFrame.tan.x, sfFrame.tan.z);
  group.add(gantry);

  // ---- LANDMARK 2: Hard Rock Stadium (OSM relation 2278785, exact 1:1 center [-157.4, -3.1], yaw 58.1°)
  const stadium = new THREE.Group();
  stadium.name = 'miami_hard_rock_stadium';
  const stW = 248; // Along local X (NW-SE axis parallel to S/F straight!)
  const stD = 258; // Along local Z (SW-NE axis)
  const stH = 33;
  // Exterior stadium bowl base (with recessed top opening)
  const bowlShell = new THREE.Mesh(new THREE.BoxGeometry(stW, stH, stD), concreteMat);
  bowlShell.position.set(0, stH * 0.5, 0);
  stadium.add(bowlShell);

  // Miami Dolphins aqua-teal & orange exterior fascia stripes
  const stTealBand = new THREE.Mesh(new THREE.BoxGeometry(stW + 1.4, 3.2, stD + 1.4), stadiumTealMat);
  stTealBand.position.set(0, stH * 0.52, 0);
  stadium.add(stTealBand);
  const stOrangeBand = new THREE.Mesh(new THREE.BoxGeometry(stW + 1.6, 1.3, stD + 1.6), miamiOrangeMat);
  stOrangeBand.position.set(0, stH * 0.62, 0);
  stadium.add(stOrangeBand);

  // Iconic open-air white canopy roof (4 overhanging wings surrounding the open central football bowl)
  const canopyY = stH + 4.2;
  const openW = 112;
  const openD = 128;
  const sideWingW = (stW + 16 - openW) * 0.5;
  const endWingD = (stD + 16 - openD) * 0.5;
  for (const sx of [-1, 1] as const) {
    const wMesh = new THREE.Mesh(new THREE.BoxGeometry(sideWingW, 2.2, stD + 16), roofWhiteMat);
    wMesh.position.set(sx * (openW * 0.5 + sideWingW * 0.5), canopyY, 0);
    stadium.add(wMesh);
  }
  for (const sz of [-1, 1] as const) {
    const eMesh = new THREE.Mesh(new THREE.BoxGeometry(openW + 2, 2.2, endWingD), roofWhiteMat);
    eMesh.position.set(0, canopyY, sz * (openD * 0.5 + endWingD * 0.5));
    stadium.add(eMesh);
  }
  // Open stadium interior: lush green NFL football pitch (F1 Team Village inside Hard Rock Stadium!)
  const pitchMat = new THREE.MeshLambertMaterial({ color: 0x2e7d32 });
  const pitchMesh = new THREE.Mesh(new THREE.PlaneGeometry(openW - 6, openD - 6), pitchMat);
  pitchMesh.rotation.x = -Math.PI / 2;
  pitchMesh.position.set(0, stH + 0.15, 0);
  stadium.add(pitchMesh);

  // F1 Paddock Team Village hospitality pavilions parked neatly on the stadium turf!
  const villageGeo = new THREE.BoxGeometry(10, 4.2, 16);
  const villageInst = new THREE.InstancedMesh(villageGeo, roofWhiteMat, 10);
  for (let v = 0; v < 10; v++) {
    const col = v % 2;
    const row = Math.floor(v / 2);
    dummy.position.set((col === 0 ? -24 : 24), stH + 2.2, -40 + row * 20);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    villageInst.setMatrixAt(v, dummy.matrix);
  }
  villageInst.instanceMatrix.needsUpdate = true;
  stadium.add(villageInst);

  // 4 Iconic White Corner Spire Masts + Radial Tension Cable Cones (Hard Rock Stadium signature silhouette!)
  const spireGeo = new THREE.ConeGeometry(2.6, 56, 8);
  const coneBaseGeo = new THREE.ConeGeometry(18, 6.5, 12);
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      const mx = sx * (stW * 0.37);
      const mz = sz * (stD * 0.37);
      const spire = new THREE.Mesh(spireGeo, roofWhiteMat);
      spire.position.set(mx, canopyY + 26, mz);
      stadium.add(spire);
      const collar = new THREE.Mesh(coneBaseGeo, roofSlateMat);
      collar.position.set(mx, canopyY + 3.2, mz);
      stadium.add(collar);
    }
  }
  // Roof "HARD ROCK STADIUM" banner strips on NE & SW canopy faces
  const stSignMat = new THREE.MeshBasicMaterial({
    map: makeBannerTexture('HARD ROCK STADIUM · MIAMI', '#008e97', '#f8fafc', '#fc4c02'),
  });
  for (const sz of [-1, 1] as const) {
    const sgn = new THREE.Mesh(new THREE.PlaneGeometry(110, 12), stSignMat);
    sgn.position.set(0, canopyY + 1.3, sz * (stD * 0.34));
    sgn.rotation.x = -Math.PI / 2;
    if (sz < 0) sgn.rotation.z = Math.PI;
    stadium.add(sgn);
  }

  // Exact OSM Hard Rock Stadium center & orientation (verified clear of track & pit building!)
  const stYaw = 1.0142; // +58.11° matching OSM way 171419981
  const stPush = clearance.pushBoxClear(-157.4, -3.1, stYaw, stW + 8, stD + 8, -0.525, 0.851, 8.0, 40);
  stadium.position.set(stPush.x, GROUND_Y, stPush.z);
  stadium.rotation.y = stYaw;
  group.add(stadium);

  // ---- LANDMARK 3: Iconic MIA Marina (inside T6-T8 west loop: turquoise vinyl water + boardwalk + 10 yachts!)
  const marinaGroup = new THREE.Group();
  marinaGroup.name = 'miami_mia_marina';
  const marinaWaterMat = new THREE.MeshStandardMaterial({
    color: 0x06b6d4,
    roughness: 0.16,
    metalness: 0.35,
  });
  // Elevated marina deck slab sits cleanly above terrain skirts (zero skirt clipping & >=10 m clear of T6-T8!)
  const marinaRim = new THREE.Mesh(buildWobbleDiscGeometry(44, 26, 36, 0.04, 4), concreteMat);
  marinaRim.position.set(0, 0.02, 0);
  const marinaPool = new THREE.Mesh(buildWobbleDiscGeometry(41, 23.5, 36, 0.04, 4), marinaWaterMat);
  marinaPool.position.set(0, 0.12, 0);
  marinaGroup.add(marinaRim, marinaPool);

  // Wooden marina pier boardwalk running through center of basin
  const pierDeck = new THREE.Mesh(new THREE.BoxGeometry(68, 0.55, 6.2), woodMat);
  pierDeck.position.set(0, 0.42, 0);
  marinaGroup.add(pierDeck);

  // 10 Luxury White Yachts moored along the wooden pier (hull + cabin + turquoise trim)
  const hullGeo = new THREE.BoxGeometry(10.0, 2.2, 3.4);
  const cabinGeo = new THREE.BoxGeometry(5.8, 2.0, 2.6);
  const bridgeGeo = new THREE.BoxGeometry(3.2, 1.3, 2.0);
  const yachtCount = 10;
  const hulls = new THREE.InstancedMesh(hullGeo, roofWhiteMat, yachtCount);
  const cabins = new THREE.InstancedMesh(cabinGeo, glassMat, yachtCount);
  const bridges = new THREE.InstancedMesh(bridgeGeo, miamiAquaMat, yachtCount);
  for (let y = 0; y < yachtCount; y++) {
    const side = y < 5 ? -1 : 1;
    const slot = y % 5;
    const yx = -26 + slot * 13;
    const yz = side * 10.2;
    const yaw = side < 0 ? 0.12 : Math.PI - 0.12;
    dummy.position.set(yx, 1.3, yz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    hulls.setMatrixAt(y, dummy.matrix);
    dummy.position.set(yx - side * 0.55, 3.1, yz);
    dummy.updateMatrix();
    cabins.setMatrixAt(y, dummy.matrix);
    dummy.position.set(yx - side * 1.0, 4.5, yz);
    dummy.updateMatrix();
    bridges.setMatrixAt(y, dummy.matrix);
  }
  hulls.instanceMatrix.needsUpdate = true;
  cabins.instanceMatrix.needsUpdate = true;
  bridges.instanceMatrix.needsUpdate = true;
  marinaGroup.add(hulls, cabins, bridges);

  const marinaPos = clearance.pushBoxClear(-616, 142, 0.12, 96, 60, 0.5, -0.85, 10.0, 45);
  marinaGroup.position.set(marinaPos.x, 0.35, marinaPos.z);
  marinaGroup.rotation.y = 0.12;
  group.add(marinaGroup);

  // ---- Hard Rock Beach Club Lagoon & Cabanas (inside T11-T13 East Loop)
  const beachClub = new THREE.Group();
  beachClub.name = 'miami_beach_club';
  const bcSand = new THREE.Mesh(buildWobbleDiscGeometry(42, 28, 28, 0.06, 3), new THREE.MeshLambertMaterial({ color: 0xebd7b2 }));
  bcSand.position.y = 0.16;
  const bcPool = new THREE.Mesh(buildWobbleDiscGeometry(22, 13, 24, 0.04, 4), marinaWaterMat);
  bcPool.position.set(-4, 0.28, 0);
  const bcStage = new THREE.Mesh(new THREE.BoxGeometry(16, 7.5, 10), miamiPinkMat);
  bcStage.position.set(22, 3.8, 0);
  beachClub.add(bcSand, bcPool, bcStage);
  const bcPos = clearance.pushBoxClear(518, -32, 0, 86, 58, -1, 0, 10.0, 60);
  if (bcPos.ok) {
    beachClub.position.set(bcPos.x, GROUND_Y, bcPos.z);
    group.add(beachClub);
  }

  // ---- LANDMARK 4: Florida's Turnpike Elevated Highway Overpass Viaduct (OSM ways 39361802/815 & 39361975)
  // Sweeps high overhead (y = 12.6..14.0 m -> 9+ m vertical clearance above T14-T16!) and slopes down to ground abutments!
  const viaductGroup = new THREE.Group();
  viaductGroup.name = 'miami_turnpike_overpass';
  const highwayDeckMat = new THREE.MeshLambertMaterial({ color: 0x525a66 });
  const buildViaductRibbon = (pts: readonly [number, number, number][], halfW: number) => {
    const vCurve = new THREE.CatmullRomCurve3(
      pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
      false,
      'centripetal',
    );
    const segs = 40;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const p = vCurve.getPointAt(u);
      const tg = vCurve.getTangentAt(u).normalize();
      const hl = Math.hypot(tg.x, tg.z) || 1;
      const rx = -tg.z / hl;
      const rz = tg.x / hl;
      pos.push(
        p.x - rx * halfW, p.y + 0.9, p.z - rz * halfW,
        p.x + rx * halfW, p.y + 0.9, p.z + rz * halfW,
        p.x - rx * halfW, p.y - 0.9, p.z - rz * halfW,
        p.x + rx * halfW, p.y - 0.9, p.z + rz * halfW,
      );
    }
    for (let i = 0; i < segs; i++) {
      const a = i * 4, b = a + 4;
      idx.push(a, a + 1, b + 1, a, b + 1, b);
      idx.push(a + 2, b + 3, a + 3, a + 2, b + 2, b + 3);
      idx.push(a, b, b + 2, a, b + 2, a + 2);
      idx.push(a + 1, a + 3, b + 3, a + 1, b + 3, b + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    viaductGroup.add(new THREE.Mesh(geo, highwayDeckMat));

    // Concrete support piers placed ONLY where strictly >= 11.5 m clear of track & pit lane!
    for (let k = 1; k < 10; k++) {
      const p = vCurve.getPointAt(k / 10);
      if (p.y < GROUND_Y + 2.5 || !clearance.isPointClear(p.x, p.z, 11.5)) continue;
      const pierH = p.y - GROUND_Y - 0.6;
      const pier = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.8, pierH, 8), concreteMat);
      pier.position.set(p.x, GROUND_Y + pierH * 0.5, p.z);
      viaductGroup.add(pier);
    }
  };
  buildViaductRibbon(TURNPIKE_MAIN_A, 7.2);
  buildViaductRibbon(TURNPIKE_FLYOVER, 5.2);
  group.add(viaductGroup);

  // ---- LANDMARK 5: Miami Open Tennis Campus (blue courts + Grandstand Stadium) & Hard Rock Helipad
  const tennisGroup = new THREE.Group();
  tennisGroup.name = 'miami_open_tennis';
  const courtBlueMat = new THREE.MeshLambertMaterial({ color: 0x0284c7 });
  const courtSurroundMat = new THREE.MeshLambertMaterial({ color: 0x0f766e });
  const courtPos = clearance.pushBoxClear(-315, 290, 0, 125, 75, 0, 1, 9.0, 50);
  if (courtPos.ok) {
    // 6 blue acrylic Miami Open tennis courts
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 3; c++) {
        const cx = courtPos.x - 36 + c * 36;
        const cz = courtPos.z - 16 + r * 32;
        if (!clearance.isPointClear(cx, cz, 16)) continue;
        const apron = new THREE.Mesh(new THREE.PlaneGeometry(28, 22), courtSurroundMat);
        apron.rotation.x = -Math.PI / 2;
        apron.position.set(cx, GROUND_Y + 0.12, cz);
        const court = new THREE.Mesh(new THREE.PlaneGeometry(18, 10), courtBlueMat);
        court.rotation.x = -Math.PI / 2;
        court.position.set(cx, GROUND_Y + 0.18, cz);
        tennisGroup.add(apron, court);
      }
    }
    group.add(tennisGroup);
  }

  // Hard Rock Helipad north-east of S/F straight (visible on sat-pit.jpg!)
  if (clearance.isPointClear(11, -227, 14)) {
    const heliPad = new THREE.Mesh(
      new THREE.PlaneGeometry(26, 26),
      new THREE.MeshBasicMaterial({ map: makeBannerTexture('H · HARD ROCK', '#475569', '#f8fafc', '#00b4d8') }),
    );
    heliPad.rotation.x = -Math.PI / 2;
    heliPad.position.set(11, GROUND_Y + 0.16, -227);
    group.add(heliPad);
  }

  // ---- Iconic Green-Truss Pedestrian Overpass Bridges (matching sat-pit.jpg; piers verified clear!)
  for (const [bt, label] of [
    [0.088, 'MIAMI GP · HARD ROCK'],
    [0.825, 'MIAMI · BACK STRAIGHT'],
    [0.540, 'MIAMI GARDENS · SECTOR 2'],
  ] as const) {
    const bf = sampleTrackFrame(curve, bt);
    const hw = hwAt(bt);
    // On S/F straight (t=0.088), span across BOTH track and pit lane!
    const leftClear = hw + APRON_WIDTH + 3.2;
    const rightClear = inPitLaneZone(bt) ? PIT_OUTER_LAT + 3.0 : hw + APRON_WIDTH + 3.2;
    const pLWorldX = bf.pos.x - bf.right.x * leftClear;
    const pLWorldZ = bf.pos.z - bf.right.z * leftClear;
    const pRWorldX = bf.pos.x + bf.right.x * rightClear;
    const pRWorldZ = bf.pos.z + bf.right.z * rightClear;
    if (!clearance.isPointClear(pLWorldX, pLWorldZ, 3.0) || !clearance.isPointClear(pRWorldX, pRWorldZ, 3.0)) continue;

    const span = leftClear + rightClear;
    const midX = (leftClear - rightClear) * 0.5;
    const bridge = new THREE.Group();
    bridge.name = `miami_bridge_${Math.round(bt * 1000)}`;
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(span, 2.3, 4.0),
      new THREE.MeshBasicMaterial({ map: makeBannerTexture(label, '#0f4c5c', '#f8fafc', '#00b4d8') }),
    );
    deck.position.set(midX, 8.6, 0);
    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(span + 0.6, 0.45, 4.4), bridgeGreenMat);
    roofCap.position.set(midX, 9.95, 0);
    const pL = new THREE.Mesh(new THREE.BoxGeometry(1.5, 9.2, 2.6), bridgeGreenMat);
    pL.position.set(leftClear, 4.6, 0);
    const pR = new THREE.Mesh(new THREE.BoxGeometry(1.5, 9.2, 2.6), bridgeGreenMat);
    pR.position.set(-rightClear, 4.6, 0);
    bridge.add(deck, roofCap, pL, pR);
    bridge.position.copy(bf.pos);
    bridge.rotation.y = Math.atan2(bf.tan.x, bf.tan.z);
    group.add(bridge);
  }

  // ---- Braking Marker Boards (150m, 100m, 50m) into T1, T11, T14, T17 (every board checked clear!)
  const boardGeo = new THREE.BoxGeometry(1.6, 1.3, 0.16);
  const boardTexs = [150, 100, 50].map((m) => new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(m, '#00b4d8') }));
  for (const [apexT, side] of [
    [0.1079, -1], // T1 heavy braking (left/outer side, opposite pit lane)
    [0.6132, 1],  // T11 hairpin (right/outer side)
    [0.6711, 1],  // T14 chicane approach
    [0.9421, 1],  // T17 hairpin at end of 1.32 km back straight (right/outer side)
  ] as const) {
    [150, 100, 50].forEach((distM, bi) => {
      const tb = (1 + apexT - distM / length) % 1;
      const bf = sampleTrackFrame(curve, tb);
      const lat = side * (hwAt(tb) + 3.2);
      const bx = bf.pos.x + bf.right.x * lat;
      const bz = bf.pos.z + bf.right.z * lat;
      if (!clearance.isPointClear(bx, bz, 1.2)) return;
      const board = new THREE.Mesh(boardGeo, boardTexs[bi]);
      board.position.set(bx, bf.pos.y + 1.05, bz);
      board.rotation.y = Math.atan2(-bf.tan.x, -bf.tan.z);
      group.add(board);
    });
  }

  // ---- Miami Race-Weekend Grandstands (strictly pushed clear & facing nearest track point!)
  const placedStands: { x: number; z: number; yaw: number; hw: number; hd: number }[] = [];
  const standMats = {
    concrete: concreteMat,
    roof: roofWhiteMat,
    steel: steelMat,
    accentPrimary: miamiAquaMat,
    accentSecondary: miamiPinkMat,
  };
  for (const st of MIAMI_STANDS) {
    let bestT = 0;
    let bestD = Infinity;
    for (let k = 0; k < 280; k++) {
      const tk = k / 280;
      const pt = curve.getPointAt(tk);
      const d = (pt.x - st.x) ** 2 + (pt.z - st.z) ** 2;
      if (d < bestD) {
        bestD = d;
        bestT = tk;
      }
    }
    const nearPt = curve.getPointAt(bestT);
    const yaw = Math.atan2(nearPt.x - st.x, nearPt.z - st.z);
    const pushRes = clearance.pushBoxClear(st.x, st.z, yaw, st.w + 3, st.d + 3, st.x - nearPt.x, st.z - nearPt.z, 7.5, 100);
    if (!pushRes.ok) continue;
    const standY = Math.max(GROUND_Y, nearPt.y - 0.6);
    const stand = createGrandstand(st.w, st.d, st.h, crowdMat, standMats, Math.max(0, standY - GROUND_Y + 0.5));
    stand.name = `miami_stand_${st.name}`;
    stand.position.set(pushRes.x, standY, pushRes.z);
    stand.rotation.y = yaw;
    group.add(stand);
    placedStands.push({ x: pushRes.x, z: pushRes.z, yaw, hw: st.w * 0.5 + 8, hd: st.d * 0.5 + 8 });
  }

  // ---- TecPro Safety Barriers (InstancedMesh, Miami Aqua / Coral Pink / White, every block checked clear!)
  const barrierGeo = new THREE.BoxGeometry(1.05, 1.05, 5.2);
  const barrierMats = [
    new THREE.MeshLambertMaterial({ color: 0x00b4d8 }),
    new THREE.MeshLambertMaterial({ color: 0xf8fafc }),
    new THREE.MeshLambertMaterial({ color: 0xff4d94 }),
  ];
  const barPositions: { x: number; y: number; z: number; yaw: number; colorIdx: number }[] = [];
  const barStep = 160;
  for (let i = 0; i < barStep; i++) {
    const t = i / barStep;
    const f = sampleTrackFrame(curve, t);
    for (const side of [-1, 1] as const) {
      if (side === 1 && inPitLaneZone(t)) continue;
      const lat = side * (hwAt(t) + APRON_WIDTH - 0.6);
      const bx = f.pos.x + f.right.x * lat;
      const bz = f.pos.z + f.right.z * lat;
      // Prevent barriers from poking onto adjacent track segments at tight chicanes/hairpins!
      if (!clearance.isPointClear(bx, bz, 2.2)) continue;
      barPositions.push({
        x: bx,
        y: f.pos.y + 0.52,
        z: bz,
        yaw: Math.atan2(f.tan.x, f.tan.z),
        colorIdx: (i + (side > 0 ? 1 : 0)) % 3,
      });
    }
  }
  barrierMats.forEach((mat, ci) => {
    const subset = barPositions.filter((b) => b.colorIdx === ci);
    if (!subset.length) return;
    const inst = new THREE.InstancedMesh(barrierGeo, mat, subset.length);
    subset.forEach((b, k) => {
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, b.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(k, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    group.add(inst);
  });

  // ---- Signature South Florida Arching Date Palms (InstancedMesh, strictly >= 20 m clear of track/pit & stadium!)
  const palmCount = 260;
  const palmTrunkGeo = new THREE.CylinderGeometry(0.24, 0.42, 9.2, 6);
  const palmTrunkMat = new THREE.MeshLambertMaterial({ color: 0x7c6248 });
  const palmCanopyGeo = buildDatePalmCanopyGeometry();
  const palmCanopyMat = new THREE.MeshLambertMaterial({ color: 0x2e7d32, side: THREE.DoubleSide });
  const palmTrunks = new THREE.InstancedMesh(palmTrunkGeo, palmTrunkMat, palmCount);
  const palmCanopies = new THREE.InstancedMesh(palmCanopyGeo, palmCanopyMat, palmCount);

  const isInsideStadiumOrCanal = (x: number, z: number) => {
    // Exclude Hard Rock Stadium footprint, Paddock zone, Snake Creek Canal, Marina, Beach Club, Helipad & EVERY grandstand!
    if (z < -305 && z > -375) return true;
    if (Math.hypot(x - stPush.x, z - stPush.z) < 178) return true;
    if (Math.hypot(x - marinaPos.x, z - marinaPos.z) < 62) return true;
    if (bcPos.ok && Math.hypot(x - bcPos.x, z - bcPos.z) < 48) return true;
    if (Math.hypot(x - 11, z + 227) < 22) return true;
    for (const s of placedStands) {
      const dx = x - s.x;
      const dz = z - s.z;
      const c = Math.cos(s.yaw);
      const sn = Math.sin(s.yaw);
      const lx = dx * c - dz * sn;
      const lz = dx * sn + dz * c;
      if (Math.abs(lx) < s.hw && Math.abs(lz) < s.hd) return true;
    }
    return false;
  };

  let palmsPlaced = 0;
  // First line the Snake Creek Canal boulevard north of the 1.32 km back straight!
  for (let i = 0; i < 60 && palmsPlaced < palmCount; i++) {
    const x = -820 + i * 28;
    const z = -307 - (i % 2) * 3.5;
    if (!clearance.isPointClear(x, z, 14) || isInsideStadiumOrCanal(x, z)) continue;
    const sc = 0.85 + (i % 4) * 0.1;
    dummy.position.set(x, GROUND_Y + 4.6 * sc, z);
    dummy.rotation.set(0, i * 0.7, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    palmTrunks.setMatrixAt(palmsPlaced, dummy.matrix);
    dummy.position.set(x, GROUND_Y + 9.2 * sc, z);
    dummy.updateMatrix();
    palmCanopies.setMatrixAt(palmsPlaced, dummy.matrix);
    palmsPlaced++;
  }
  // Scatter additional Florida palms across campus & residential perimeter
  for (let seed = 1; palmsPlaced < palmCount && seed < 4000; seed++) {
    const rx = Math.sin(seed * 12.9898) * 43758.5453;
    const rz = Math.sin(seed * 78.233) * 19341.1234;
    const x = ((rx - Math.floor(rx)) * 2 - 1) * 1050;
    const z = ((rz - Math.floor(rz)) * 2 - 1) * 620;
    if (!clearance.isPointClear(x, z, 20) || isInsideStadiumOrCanal(x, z)) continue;
    const sc = 0.8 + ((seed * 31) % 10) * 0.06;
    dummy.position.set(x, GROUND_Y + 4.6 * sc, z);
    dummy.rotation.set(0, seed * 0.9, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    palmTrunks.setMatrixAt(palmsPlaced, dummy.matrix);
    dummy.position.set(x, GROUND_Y + 9.2 * sc, z);
    dummy.updateMatrix();
    palmCanopies.setMatrixAt(palmsPlaced, dummy.matrix);
    palmsPlaced++;
  }
  palmTrunks.count = palmsPlaced;
  palmCanopies.count = palmsPlaced;
  palmTrunks.instanceMatrix.needsUpdate = true;
  palmCanopies.instanceMatrix.needsUpdate = true;
  group.add(palmTrunks, palmCanopies);

  // ---- Subtropical Shade Trees around Outer Campus & Neighborhood (InstancedMesh, >= 24 m clear)
  const treeCount = 160;
  const trunkGeo = new THREE.CylinderGeometry(0.32, 0.48, 3.8, 6);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x5c4033 });
  const canopyGeo = new THREE.DodecahedronGeometry(3.8, 0);
  const canopyMat = new THREE.MeshLambertMaterial({ color: 0x3b6e35 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCount);
  let treesPlaced = 0;
  for (let seed = 101; treesPlaced < treeCount && seed < 5000; seed++) {
    const rx = Math.sin(seed * 39.3468) * 43758.5453;
    const rz = Math.sin(seed * 11.135) * 19341.1234;
    const x = ((rx - Math.floor(rx)) * 2 - 1) * 1150;
    const z = ((rz - Math.floor(rz)) * 2 - 1) * 720;
    if (!clearance.isPointClear(x, z, 24) || isInsideStadiumOrCanal(x, z)) continue;
    const sc = 0.85 + ((seed * 17) % 8) * 0.08;
    dummy.position.set(x, GROUND_Y + 1.9 * sc, z);
    dummy.rotation.set(0, seed * 0.4, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    trunks.setMatrixAt(treesPlaced, dummy.matrix);
    dummy.position.set(x, GROUND_Y + 5.6 * sc, z);
    dummy.scale.set(sc * 1.1, sc * 0.85, sc * 1.1);
    dummy.updateMatrix();
    canopies.setMatrixAt(treesPlaced, dummy.matrix);
    treesPlaced++;
  }
  trunks.count = treesPlaced;
  canopies.count = treesPlaced;
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  group.add(trunks, canopies);

  // ---- Circuit Light Poles (InstancedMesh, every single pole checked strictly clear of ALL track/pit!)
  const maxPoles = 36;
  const poleGeo = new THREE.CylinderGeometry(0.18, 0.28, 1, 6);
  const poles = new THREE.InstancedMesh(poleGeo, steelMat, maxPoles);
  const glowMat = new THREE.MeshBasicMaterial({ map: makeFloodlightGlowTexture(), transparent: true, opacity: 0.4 });
  const glowGeo = new THREE.PlaneGeometry(3.0, 3.0);
  const glows = new THREE.InstancedMesh(glowGeo, glowMat, maxPoles);
  let polesPlaced = 0;
  for (let i = 0; i < maxPoles; i++) {
    const t = i / maxPoles;
    const f = sampleTrackFrame(curve, t);
    const side = inPitLaneZone(t) ? -1 : i % 2 === 0 ? 1 : -1;
    const lat = side * (hwAt(t) + APRON_WIDTH + 3.2);
    const px = f.pos.x + f.right.x * lat;
    const pz = f.pos.z + f.right.z * lat;
    if (!clearance.isPointClear(px, pz, 4.5)) continue;
    const topY = f.pos.y + 13.5;
    const h = Math.max(4, topY - GROUND_Y);
    dummy.position.set(px, GROUND_Y + h * 0.5, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, h, 1);
    dummy.updateMatrix();
    poles.setMatrixAt(polesPlaced, dummy.matrix);
    dummy.position.set(px, topY, pz);
    dummy.rotation.set(0, Math.atan2(-f.right.x * side, -f.right.z * side), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    glows.setMatrixAt(polesPlaced, dummy.matrix);
    polesPlaced++;
  }
  poles.count = polesPlaced;
  glows.count = polesPlaced;
  poles.instanceMatrix.needsUpdate = true;
  glows.instanceMatrix.needsUpdate = true;
  group.add(poles, glows);

  // ---- Minimap (160 points) & 10 Broadcast Cameras
  const minimapPoints: { x: number; z: number }[] = [];
  for (let i = 0; i < 160; i++) {
    const p = curve.getPointAt(i / 160);
    minimapPoints.push({ x: p.x, z: p.z });
  }

  const broadcastCams: BroadcastCam[] = [
    { t: 0.06, lat: -26, h: 17, fov: 46 },  // S/F straight & Paddock + Hard Rock Stadium backdrop
    { t: 0.11, lat: -30, h: 18, fov: 44 },  // T1 heavy braking hairpin
    { t: 0.18, lat: -26, h: 16, fov: 46 },  // T3-T4 sweeping around Hard Rock Stadium south
    { t: 0.30, lat: 30, h: 19, fov: 48 },   // T6-T8 MIA Marina & luxury yachts!
    { t: 0.44, lat: -26, h: 15, fov: 46 },  // T10 south straight & Miami Open campus
    { t: 0.61, lat: 28, h: 17, fov: 44 },   // T11 heavy braking hairpin & Beach Club
    { t: 0.67, lat: -28, h: 19, fov: 46 },  // T14-T15 uphill chicane under Turnpike overpass!
    { t: 0.80, lat: -28, h: 16, fov: 44 },  // 1.32 km Back straight & Snake Creek Canal
    { t: 0.94, lat: 28, h: 18, fov: 44 },   // T17 overtaking hairpin
    { t: 0.99, lat: -26, h: 16, fov: 46 },  // T18-T19 & Pit Entry
  ].map(({ t, lat, h, fov }) => {
    const f = sampleTrackFrame(curve, t);
    return { t, pos: new THREE.Vector3(f.pos.x + f.right.x * lat, f.pos.y + h, f.pos.z + f.right.z * lat), fov };
  });

  // Safety validation: catch any invalid indexed BufferGeometry at build time.
  validateIndexedGeometries(group);

  return {
    group,
    curve,
    length,
    halfWidth: MIAMI_HALF_WIDTH,
    kerbWidth: KERB_WIDTH,
    getHalfWidthAt: (t: number) => profile.getHalfWidthAt(t),
    minimapPoints,
    pitLaneInfo: {
      entryT: PIT_LANE_START_T,
      wallStartT: 0.008,
      wallEndT: 0.092,
      exitT: PIT_LANE_END_T,
      fastLaneOffset: 12.2,
      boxLaneOffset: 17.8,
      speedLimitStartT: 0.99533,
      speedLimitEndT: 0.07847,
      garageBayOffset: GARAGE_FACADE_LAT + 0.8,
      garageBaySpanM: GARAGE_BAY_SPAN_M,
      laneStartT: PIT_LANE_START_T,
      laneEndT: PIT_LANE_END_T,
      pitInnerLat: PIT_INNER_LAT,
      pitOuterLat: PIT_OUTER_LAT,
      pitEdgeLeftAt: () => PIT_INNER_LAT - 0.6,
      pitEdgeRightAt: () => PIT_OUTER_LAT + 0.6,
      teamBoxes,
      teamColors: { ...DEFAULT_TEAM_COLORS },
    },
    broadcastCams,
    circuitLabel: 'MIAMI GP',
    setStartLights(n: number) {
      for (let i = 0; i < 5; i++) lightMats[i].color.setHex(i < n ? 0xff1e1e : 0x1e293b);
    },
    setTrackWetness(wetness: number) {
      const w = Math.max(0, Math.min(1, wetness));
      asphaltMat.roughness = 0.74 - w * 0.54;
      asphaltMat.metalness = 0.1 + w * 0.34;
      asphaltMat.color.setHex(0xffffff).multiplyScalar(1 - w * 0.28);
    },
    getTargetSpeedKmh: (t) => profile.getTargetSpeedKmh(t),
    getCurvatureAt: (t) => profile.getCurvatureAt(t),
    getIdealLaneAt: (t) => profile.getIdealLaneAt(t),
    isStraightAt: (t) => profile.isStraightAt(t),
  };
}
