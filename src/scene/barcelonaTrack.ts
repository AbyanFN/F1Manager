import * as THREE from 'three';
import {
  BARCELONA_HALF_WIDTH,
  BARCELONA_KERB_WIDTH,
  BARCELONA_SPEED_BINS,
  buildBarcelonaTrackProfile,
} from '../sim/barcelonaGeometry';
import type { BahrainTrack, BroadcastCam } from './bahrainTrack';
import {
  DEFAULT_GARAGE_TEAMS,
  DEFAULT_TEAM_COLORS,
  GARAGE_BAY_SPAN_M,
  buildRibbonGeometry,
  buildTeamGarageBays,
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
  makePitFloorProfile,
  drapeAlongPitRoad,
} from './trackShared';

/**
 * Circuit de Barcelona-Catalunya (Barcelona-Catalunya GP, Round 9, 2023-2026 no-chicane layout).
 * 1:1 OSM relation 284540 (4,657 m, 14 turns, CW, 66 laps) built with shared `trackShared.ts`
 * helpers: variable track width (12.0-14.4 m), Montmeló relief (0..12.2 m), Catalan red/yellow
 * & blue run-offs, real OSM grandstand footprints (Main, T1, A, B, C, E, F, G, H, J, K, L, M, N, T10),
 * 2-story pit & paddock complex with 11 team garages, Mediterranean pines & cypresses, and
 * lightweight InstancedMesh props for smooth Android performance.
 */
const LINE_WIDTH = 0.3;
const KERB_WIDTH = BARCELONA_KERB_WIDTH;
const APRON_WIDTH = 9.0;
const SKIRT_WIDTH = 34;
const GROUND_Y = -2.2;
const SAMPLES = 1300;
const SF_T = 0.06;
// Pit lane on the right-hand side (+1). OSM ways 33742214 + 178416729 + 178416733 span t 0.9661 -> 0.1931 (1057 m);
// shortened by 75 m at the entry and 175 m at the exit so a stop stays within the 34 s pit-road limit.
const PIT_LANE_START_T = 0.9822;
const PIT_LANE_END_T = 0.1555;
const PIT_WALL_START_T = 0.9985; // ~76 m after the entry line, so cars reach the fast lane first
const PIT_WALL_END_T = 0.138;
const PIT_INNER_LAT = 8.4;
const PIT_OUTER_LAT = 21.4;
const inPitLaneZone = (t: number) => t >= PIT_LANE_START_T || t <= PIT_LANE_END_T;

// Real OSM grandstand centroids in game-frame metres (from scratch/barcelona/raw-points.json)
const OSM_STANDS: readonly { name: string; x: number; z: number; w: number; d: number; h: number }[] = [
  { name: 'Main', x: 321.4, z: -80.1, w: 220, d: 28, h: 21 },
  { name: 'T1', x: -157.0, z: 623.9, w: 120, d: 22, h: 17 },
  { name: 'A', x: -254.9, z: 590.3, w: 125, d: 22, h: 17 },
  { name: 'B', x: 77.1, z: -349.0, w: 110, d: 22, h: 16 },
  { name: 'C', x: 209.6, z: -626.8, w: 120, d: 24, h: 17 },
  { name: 'E', x: 4.1, z: 421.1, w: 120, d: 22, h: 16 },
  { name: 'F', x: -44.3, z: 498.0, w: 130, d: 24, h: 18 },
  { name: 'G', x: 75.2, z: -502.4, w: 150, d: 26, h: 19 },
  { name: 'H', x: 431.3, z: -555.4, w: 125, d: 24, h: 18 },
  { name: 'J', x: 124.0, z: 230.8, w: 140, d: 24, h: 18 },
  { name: 'K', x: 50.3, z: 347.7, w: 115, d: 22, h: 16 },
  { name: 'L', x: -364.7, z: 510.5, w: 125, d: 22, h: 17 },
  { name: 'M', x: -383.7, z: 414.3, w: 120, d: 22, h: 17 },
  { name: 'N', x: -203.8, z: -86.9, w: 130, d: 24, h: 18 },
  { name: 'T10', x: 362.8, z: -346.6, w: 115, d: 22, h: 17 },
];

export function createBarcelonaTrack(): BahrainTrack {
  const group = new THREE.Group();
  const profile = buildBarcelonaTrackProfile();
  const { curve, length, curvatureProfile, getHalfWidthAt } = profile;
  const SPEED_BINS = BARCELONA_SPEED_BINS;

  const hwAt = (t: number) => getHalfWidthAt(t);
  const clearance = createTrackClearanceHelper(
    curve,
    hwAt,
    KERB_WIDTH,
    { entryT: PIT_LANE_START_T, exitT: PIT_LANE_END_T, fastLat: 12.2, boxLat: 18.0 },
    1400,
  );

  // ---- Shared Materials & Catalan-Palette Procedural Textures
  const asphaltTex = makeAsphaltTexture('#323740', 0.095);
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    roughness: 0.78,
    metalness: 0.08,
  });
  const pitAsphaltMat = new THREE.MeshStandardMaterial({
    map: makeAsphaltTexture('#2c313a', 0.08),
    roughness: 0.82,
    metalness: 0.05,
  });
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const kerbMat = new THREE.MeshLambertMaterial({
    map: makeKerbTexture('#da121a', '#fcdd09'), // Catalan crimson & senyera gold kerbs
  });
  const runoffMat = new THREE.MeshLambertMaterial({
    map: makeRunoffTexture('#d1d5db', '#0068a5', '#f8fafc', '#5d8442', '#d2b482'),
  });
  const groundTex = makeGroundTexture('#6d8546', 'rgba(176,198,108,0.14)', 'rgba(38,62,28,0.15)');
  groundTex.repeat.set(60, 60);
  const groundMat = new THREE.MeshLambertMaterial({ map: groundTex });
  const skirtMat = new THREE.MeshLambertMaterial({ color: 0x627a3f });

  const concreteMat = new THREE.MeshLambertMaterial({ color: 0xd1d5db });
  const roofMat = new THREE.MeshLambertMaterial({ color: 0xf1f5f9 });
  const steelMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
  const glassMat = new THREE.MeshLambertMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45 });
  const catRedMat = new THREE.MeshLambertMaterial({ color: 0xda121a });
  const catGoldMat = new THREE.MeshLambertMaterial({ color: 0xfcdd09 });
  const catBlueMat = new THREE.MeshLambertMaterial({ color: 0x00529f });
  const crowdMat = new THREE.MeshLambertMaterial({
    map: makeCrowdTexture(['#da121a', '#fcdd09', '#00529f', '#f8fafc', '#ff8000', '#10b981', '#e11d48']),
    side: THREE.DoubleSide,
  });

  // ---- Ground Plane (Catalan hills backdrop)
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(3600, 3600), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = GROUND_Y;
  group.add(ground);

  // ---- Rolling Montmeló distant hillside ring
  const hillGeo = new THREE.ConeGeometry(160, 58, 7);
  const hillMat = new THREE.MeshLambertMaterial({ color: 0x5c733d });
  const hillCount = 26;
  const hills = new THREE.InstancedMesh(hillGeo, hillMat, hillCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < hillCount; i++) {
    const ang = (i / hillCount) * Math.PI * 2;
    const rad = 1150 + ((i * 173) % 480);
    dummy.position.set(Math.cos(ang) * rad, GROUND_Y + 12, Math.sin(ang) * rad);
    dummy.scale.set(1.2 + (i % 4) * 0.35, 0.7 + (i % 5) * 0.25, 1.0 + (i % 3) * 0.3);
    dummy.rotation.y = ang;
    dummy.updateMatrix();
    hills.setMatrixAt(i, dummy.matrix);
  }
  hills.instanceMatrix.needsUpdate = true;
  group.add(hills);

  // ---- Main Track Asphalt, Lines, Selective Apex Kerbs, Run-Off Aprons & Terrain Skirts
  const roadGeo = buildRibbonGeometry(curve, {
    samples: SAMPLES,
    lengthM: length,
    uvLenM: 24,
    latLeft: (t) => -hwAt(t),
    latRight: (t) => hwAt(t),
    yLeft: () => 0.05,
    yRight: () => 0.05,
  });
  const roadMesh = new THREE.Mesh(roadGeo, asphaltMat);
  roadMesh.name = 'barcelona_asphalt';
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
      latLeft: (t) => (side === 1 ? hwAt(t) + 0.1 : -hwAt(t) - KERB_WIDTH),
      latRight: (t) => (side === 1 ? hwAt(t) + KERB_WIDTH : -hwAt(t) - 0.1),
      yLeft: () => 0.095,
      yRight: () => 0.095,
      skip: (t) => {
        if (side === 1 && inPitLaneZone(t)) return true;
        const bin = Math.floor((((t % 1) + 1) % 1) * SPEED_BINS);
        return Math.abs(curvatureProfile[bin]) < 0.048;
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
      uvLenM: 40,
      latLeft: (t) => (side === 1 ? hwAt(t) + APRON_WIDTH - 0.2 : -hwAt(t) - APRON_WIDTH - SKIRT_WIDTH),
      latRight: (t) => (side === 1 ? hwAt(t) + APRON_WIDTH + SKIRT_WIDTH : -hwAt(t) - APRON_WIDTH + 0.2),
      yLeft: (t) => (side === 1 ? 0.0 : GROUND_Y - curve.getPointAt(t).y),
      yRight: (t) => (side === 1 ? GROUND_Y - curve.getPointAt(t).y : 0.0),
    });
    group.add(new THREE.Mesh(skirtGeo, skirtMat));
  }

  // ---- Start/Finish Checkered Line & Grid Boxes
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

  // ---- Pit Lane Complex (Right-hand side +1)
  const pitGeo = buildRibbonGeometry(curve, {
    samples: SAMPLES,
    lengthM: length,
    uvLenM: 18,
    latLeft: () => PIT_INNER_LAT - 0.8,
    latRight: () => PIT_OUTER_LAT + 0.8,
    yLeft: () => 0.04,
    yRight: () => 0.04,
    skip: (t) => !inPitLaneZone(t),
  });
  group.add(new THREE.Mesh(pitGeo, pitAsphaltMat));

  const pitWallGeo = buildRibbonGeometry(curve, {
    samples: Math.floor(SAMPLES / 2),
    lengthM: length,
    uvLenM: 16,
    latLeft: () => PIT_INNER_LAT - 0.3,
    latRight: () => PIT_INNER_LAT + 0.3,
    yLeft: () => 1.1,
    yRight: () => 1.1,
    skip: (t) => {
      const tt = ((t % 1) + 1) % 1;
      return !(tt >= PIT_WALL_START_T || tt <= PIT_WALL_END_T);
    },
  });
  group.add(new THREE.Mesh(pitWallGeo, concreteMat));

  // ---- 2-Story Pit Building, Paddock & 11 Team Garages
  const garageBoxSpanStart = 0.008;
  const garageBoxSpanEnd = 0.125;
  const teamBoxes: Record<string, number> = {};
  const pitMidT = (garageBoxSpanStart + garageBoxSpanEnd) * 0.5;
  const pitMidFrame = sampleTrackFrame(curve, pitMidT);
  const pitYaw = Math.atan2(pitMidFrame.tan.x, pitMidFrame.tan.z);

  const pitBuilding = new THREE.Group();
  const pbLen = length * (garageBoxSpanEnd - garageBoxSpanStart) + 32;
  const pbDrop = Math.max(0.5, pitMidFrame.pos.y - GROUND_Y + 0.6);
  const pbPlinth = new THREE.Mesh(new THREE.BoxGeometry(17.2, pbDrop + 0.4, pbLen + 2), steelMat);
  pbPlinth.position.set(0, -pbDrop * 0.5 + 0.1, 0);
  pitBuilding.add(pbPlinth);
  // Local +X = -right = track-facing facade; ground floor set back for real V4-02 garage recesses.
  const BAY_FACADE_X = 8.1;
  const BAY_DEPTH = 7.2;
  const BAY_HEIGHT = 4.05;
  const WALL_HEIGHT = 5.7;
  const GARAGE_FACADE_LAT = PIT_OUTER_LAT + 13.5 - BAY_FACADE_X;
  const lowerBackBackX = -8;
  const lowerBackFrontX = BAY_FACADE_X - BAY_DEPTH;
  const pbLower = new THREE.Mesh(
    new THREE.BoxGeometry(lowerBackFrontX - lowerBackBackX, WALL_HEIGHT, pbLen),
    concreteMat,
  );
  pbLower.position.set((lowerBackFrontX + lowerBackBackX) * 0.5, WALL_HEIGHT * 0.5, 0);
  pitBuilding.add(pbLower);
  const pbUpper = new THREE.Mesh(new THREE.BoxGeometry(16, 10.5 - WALL_HEIGHT, pbLen), concreteMat);
  pbUpper.position.set(0, WALL_HEIGHT + (10.5 - WALL_HEIGHT) * 0.5, 0);
  pitBuilding.add(pbUpper);
  const pbGlass = new THREE.Mesh(new THREE.BoxGeometry(0.6, 3.8, pbLen - 4), glassMat);
  pbGlass.position.set(8.1, 7.6, 0);
  pitBuilding.add(pbGlass);
  const pbStripe = new THREE.Mesh(new THREE.BoxGeometry(16.6, 0.9, pbLen + 0.6), catRedMat);
  pbStripe.position.set(0, 10.2, 0);
  pitBuilding.add(pbStripe);
  const pbGold = new THREE.Mesh(new THREE.BoxGeometry(16.8, 0.45, pbLen + 0.8), catGoldMat);
  pbGold.position.set(0, 10.85, 0);
  pitBuilding.add(pbGold);
  const roofSign = new THREE.Mesh(
    new THREE.PlaneGeometry(66, 7.5),
    new THREE.MeshBasicMaterial({
      map: makeBannerTexture('BARCELONA-CATALUNYA GP 2026', '#0f172a', '#fcdd09', '#da121a'),
    }),
  );
  roofSign.position.set(8.3, 14.6, 0);
  roofSign.rotation.y = Math.PI / 2;
  pitBuilding.add(roofSign);
  pitBuilding.position.set(
    pitMidFrame.pos.x + pitMidFrame.right.x * (PIT_OUTER_LAT + 13.5),
    pitMidFrame.pos.y,
    pitMidFrame.pos.z + pitMidFrame.right.z * (PIT_OUTER_LAT + 13.5),
  );
  pitBuilding.rotation.y = pitYaw;
  group.add(pitBuilding);
  // The pit road is not level: floors, walls and roof lines follow it so every garage door meets its pit box
  const pitFloorY = makePitFloorProfile(
    curve,
    pitBuilding.position,
    pitBuilding.rotation.y,
    GARAGE_FACADE_LAT,
    pitMidT - (pbLen * 0.5 + 15) / length,
    pitMidT + (pbLen * 0.5 + 15) / length,
  );
  drapeAlongPitRoad(pitBuilding.children, pitBuilding, pitFloorY);

  const bayZ: number[] = [];
  const boxPt = new THREE.Vector3();
  const boxTan = new THREE.Vector3();
  const boxRight = new THREE.Vector3();
  DEFAULT_GARAGE_TEAMS.forEach((team, idx) => {
    const frac = idx / (DEFAULT_GARAGE_TEAMS.length - 1);
    const tBox = garageBoxSpanStart + frac * (garageBoxSpanEnd - garageBoxSpanStart);
    teamBoxes[team.code] = tBox;
    // The straight building meets the slightly curved pit road: every bay goes where its box really is
    curve.getPointAt(tBox, boxPt);
    curve.getTangentAt(tBox, boxTan);
    boxPt.addScaledVector(boxRight.set(-boxTan.z, 0, boxTan.x).normalize(), GARAGE_FACADE_LAT).sub(pitBuilding.position);
    bayZ.push(boxPt.x * Math.sin(pitBuilding.rotation.y) + boxPt.z * Math.cos(pitBuilding.rotation.y));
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
    boxLaneDistance: GARAGE_FACADE_LAT - 18.0,
    floorY: pitFloorY,
    stallSpanM: GARAGE_BAY_SPAN_M,
    nameplateWidth: 15.2,
    facadeColor: 0xd1d5db,
    namePrefix: 'barcelona_pit',
  });
  garageRow.position.x = BAY_FACADE_X;
  pitBuilding.add(garageRow);

  // ---- Start/Finish Gantry & 5 Red Start Lights (legs strictly outside white lines & pit lane!)
  const gantry = new THREE.Group();
  const legLeftX = sfHW + 2.6;
  const legRightX = -(PIT_INNER_LAT - 0.15);
  const gantrySpan = legLeftX - legRightX;
  const gLegGeo = new THREE.BoxGeometry(1.0, 10.5, 1.0);
  const legL = new THREE.Mesh(gLegGeo, steelMat);
  legL.position.set(legLeftX, 5.25, 0);
  const legR = new THREE.Mesh(gLegGeo, steelMat);
  legR.position.set(legRightX, 5.25, 0);
  const gBeam = new THREE.Mesh(
    new THREE.BoxGeometry(gantrySpan + 1.6, 1.7, 1.4),
    new THREE.MeshBasicMaterial({
      map: makeBannerTexture('CIRCUIT DE BARCELONA-CATALUNYA', '#0f172a', '#f8fafc', '#da121a'),
    }),
  );
  gBeam.position.set((legLeftX + legRightX) * 0.5, 9.6, 0);
  gantry.add(legL, legR, gBeam);

  const lightMats: THREE.MeshBasicMaterial[] = [];
  const lampGeo = new THREE.BoxGeometry(0.65, 0.9, 0.5);
  for (let i = 0; i < 5; i++) {
    const lm = new THREE.MeshBasicMaterial({ color: 0x1e293b });
    lightMats.push(lm);
    const lamp = new THREE.Mesh(lampGeo, lm);
    lamp.position.set(-4.0 + i * 2.0, 8.2, -0.55);
    gantry.add(lamp);
  }
  gantry.position.copy(sfFrame.pos);
  gantry.rotation.y = Math.atan2(sfFrame.tan.x, sfFrame.tan.z);
  group.add(gantry);

  // ---- Pedestrian Overpass Bridges (main straight after pit exit & back straight before T10)
  for (const [bt, label] of [
    [0.212, 'CATALUNYA · SECTOR 1'],
    [0.745, 'MONTMELÓ · STRAIGHT'],
  ] as const) {
    const bf = sampleTrackFrame(curve, bt);
    const span = hwAt(bt) * 2 + 12;
    const bridge = new THREE.Group();
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(span, 2.2, 4.2),
      new THREE.MeshBasicMaterial({ map: makeBannerTexture(label, '#00529f', '#fcdd09', '#da121a') }),
    );
    deck.position.y = 8.4;
    const pL = new THREE.Mesh(new THREE.BoxGeometry(1.4, 8.6, 2.6), concreteMat);
    pL.position.set(-span * 0.5, 4.3, 0);
    const pR = new THREE.Mesh(new THREE.BoxGeometry(1.4, 8.6, 2.6), concreteMat);
    pR.position.set(span * 0.5, 4.3, 0);
    bridge.add(deck, pL, pR);
    bridge.position.copy(bf.pos);
    bridge.rotation.y = Math.atan2(bf.tan.x, bf.tan.z);
    group.add(bridge);
  }

  // ---- Braking Marker Boards (150m, 100m, 50m) into T1 Elf, T4 Repsol, T5 Seat, T10 Hairpin
  const boardGeo = new THREE.BoxGeometry(1.6, 1.3, 0.16);
  const boardTexs = [150, 100, 50].map((m) => new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(m, '#da121a') }));
  for (const [apexT, side] of [
    [0.2417, -1],
    [0.4278, -1],
    [0.5194, 1],
    [0.8111, 1],
  ] as const) {
    [150, 100, 50].forEach((distM, bi) => {
      const tb = (1 + apexT - distM / length) % 1;
      const bf = sampleTrackFrame(curve, tb);
      const lat = side * (hwAt(tb) + 3.2);
      const board = new THREE.Mesh(boardGeo, boardTexs[bi]);
      board.position.set(bf.pos.x + bf.right.x * lat, bf.pos.y + 1.05, bf.pos.z + bf.right.z * lat);
      board.rotation.y = Math.atan2(-bf.tan.x, -bf.tan.z);
      group.add(board);
    });
  }

  // ---- Real OSM Grandstands oriented toward the nearest centerline point
  const standMats = {
    concrete: concreteMat,
    roof: roofMat,
    steel: steelMat,
    accentPrimary: catRedMat,
    accentSecondary: catBlueMat,
  };
  for (const st of OSM_STANDS) {
    let bestT = 0;
    let bestD = Infinity;
    for (let k = 0; k < 240; k++) {
      const tk = k / 240;
      const pt = curve.getPointAt(tk);
      const d = (pt.x - st.x) ** 2 + (pt.z - st.z) ** 2;
      if (d < bestD) {
        bestD = d;
        bestT = tk;
      }
    }
    const nearPt = curve.getPointAt(bestT);
    const yaw = Math.atan2(nearPt.x - st.x, nearPt.z - st.z);
    const pushRes = clearance.pushBoxClear(st.x, st.z, yaw, st.w + 2, st.d + 2, st.x - nearPt.x, st.z - nearPt.z, 6.0, 90);
    if (!pushRes.ok) continue;
    const standY = Math.max(GROUND_Y, nearPt.y - 0.8);
    const stand = createGrandstand(st.w, st.d, st.h, crowdMat, standMats, Math.max(0, standY - GROUND_Y + 0.5));
    stand.name = `barcelona_stand_${st.name}`;
    stand.position.set(pushRes.x, standY, pushRes.z);
    stand.rotation.y = yaw;
    group.add(stand);
  }

  // ---- TecPro Safety Barriers (InstancedMesh around track apron)
  const barrierGeo = new THREE.BoxGeometry(1.1, 1.05, 5.2);
  const barrierMats = [
    new THREE.MeshLambertMaterial({ color: 0xda121a }),
    new THREE.MeshLambertMaterial({ color: 0xf8fafc }),
    new THREE.MeshLambertMaterial({ color: 0x00529f }),
  ];
  const barPositions: { x: number; y: number; z: number; yaw: number; colorIdx: number }[] = [];
  const barStep = 140;
  for (let i = 0; i < barStep; i++) {
    const t = i / barStep;
    const f = sampleTrackFrame(curve, t);
    for (const side of [-1, 1] as const) {
      if (side === 1 && inPitLaneZone(t)) continue;
      const lat = side * (hwAt(t) + APRON_WIDTH - 0.6);
      barPositions.push({
        x: f.pos.x + f.right.x * lat,
        y: f.pos.y + 0.52,
        z: f.pos.z + f.right.z * lat,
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

  // ---- Mediterranean Pines & Cypresses (InstancedMesh with guaranteed track clearance)
  const treeCount = 340;
  const trunkGeo = new THREE.CylinderGeometry(0.35, 0.5, 4.2, 6);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x5c4033 });
  const canopyGeo = new THREE.ConeGeometry(3.2, 8.2, 7);
  const canopyMat = new THREE.MeshLambertMaterial({ color: 0x3f6b36 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCount);
  const samplePts: THREE.Vector3[] = [];
  for (let i = 0; i < 180; i++) samplePts.push(curve.getPointAt(i / 180));
  let placed = 0;
  for (let seed = 1; placed < treeCount && seed < 5000; seed++) {
    const rx = Math.sin(seed * 12.9898) * 43758.5453;
    const rz = Math.sin(seed * 78.233) * 19341.1234;
    const x = ((rx - Math.floor(rx)) * 2 - 1) * 980;
    const z = ((rz - Math.floor(rz)) * 2 - 1) * 980;
    if (!clearance.isPointClear(x, z, 22)) continue;
    const sc = 0.8 + ((seed * 37) % 10) * 0.08;
    dummy.position.set(x, GROUND_Y + 2.1 * sc, z);
    dummy.rotation.set(0, seed * 0.5, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    trunks.setMatrixAt(placed, dummy.matrix);
    dummy.position.set(x, GROUND_Y + 7.2 * sc, z);
    dummy.scale.set(sc, sc * (0.95 + (seed % 3) * 0.2), sc);
    dummy.updateMatrix();
    canopies.setMatrixAt(placed, dummy.matrix);
    placed++;
  }
  trunks.count = placed;
  canopies.count = placed;
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  group.add(trunks, canopies);

  // ---- Subtle Circuit Light Poles (32 instanced poles grounded firmly to GROUND_Y)
  const poleCount = 32;
  const poleGeo = new THREE.CylinderGeometry(0.18, 0.28, 1, 6);
  const poles = new THREE.InstancedMesh(poleGeo, steelMat, poleCount);
  const glowMat = new THREE.MeshBasicMaterial({ map: makeFloodlightGlowTexture(), transparent: true, opacity: 0.45 });
  const glowGeo = new THREE.PlaneGeometry(3.2, 3.2);
  const glows = new THREE.InstancedMesh(glowGeo, glowMat, poleCount);
  for (let i = 0; i < poleCount; i++) {
    const t = i / poleCount;
    const f = sampleTrackFrame(curve, t);
    const side = inPitLaneZone(t) ? -1 : i % 2 === 0 ? 1 : -1;
    const lat = side * (hwAt(t) + APRON_WIDTH + 3.0);
    const topY = f.pos.y + 13.5;
    const h = Math.max(4, topY - GROUND_Y);
    dummy.position.set(f.pos.x + f.right.x * lat, GROUND_Y + h * 0.5, f.pos.z + f.right.z * lat);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, h, 1);
    dummy.updateMatrix();
    poles.setMatrixAt(i, dummy.matrix);
    dummy.position.set(f.pos.x + f.right.x * lat, topY, f.pos.z + f.right.z * lat);
    dummy.rotation.set(0, Math.atan2(-f.right.x * side, -f.right.z * side), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    glows.setMatrixAt(i, dummy.matrix);
  }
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
    { t: 0.06, lat: -24, h: 16, fov: 46 },
    { t: 0.24, lat: -30, h: 18, fov: 44 },
    { t: 0.31, lat: 28, h: 16, fov: 48 },
    { t: 0.43, lat: -26, h: 14, fov: 46 },
    { t: 0.52, lat: 26, h: 15, fov: 45 },
    { t: 0.61, lat: 24, h: 14, fov: 44 },
    { t: 0.69, lat: -28, h: 16, fov: 46 },
    { t: 0.81, lat: 26, h: 15, fov: 44 },
    { t: 0.88, lat: -26, h: 16, fov: 46 },
    { t: 0.98, lat: -28, h: 16, fov: 46 },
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
    halfWidth: BARCELONA_HALF_WIDTH,
    kerbWidth: KERB_WIDTH,
    getHalfWidthAt: (t: number) => profile.getHalfWidthAt(t),
    minimapPoints,
    pitLaneInfo: {
      entryT: PIT_LANE_START_T,
      wallStartT: PIT_WALL_START_T,
      wallEndT: PIT_WALL_END_T,
      exitT: PIT_LANE_END_T,
      fastLaneOffset: 12.2,
      boxLaneOffset: 18.0,
      speedLimitStartT: 0.00582,
      speedLimitEndT: 0.10244,
      // The 11 boxes span 545 m, more than one 450 m zone: the rest of the working lane keeps the same limit
      workLaneStartT: 0.00582,
      workLaneEndT: 0.12607,
      garageBayOffset: GARAGE_FACADE_LAT + 0.8,
      garageBaySpanM: GARAGE_BAY_SPAN_M,
      laneStartT: PIT_LANE_START_T,
      laneEndT: PIT_LANE_END_T,
      pitInnerLat: PIT_INNER_LAT,
      pitOuterLat: PIT_OUTER_LAT,
      pitEdgeLeftAt: () => PIT_INNER_LAT - 0.8,
      pitEdgeRightAt: () => PIT_OUTER_LAT + 0.8,
      teamBoxes,
      teamColors: { ...DEFAULT_TEAM_COLORS },
    },
    broadcastCams,
    circuitLabel: 'BARCELONA GP',
    setStartLights(n: number) {
      for (let i = 0; i < 5; i++) lightMats[i].color.setHex(i < n ? 0xff1e1e : 0x1e293b);
    },
    setTrackWetness(wetness: number) {
      const w = Math.max(0, Math.min(1, wetness));
      asphaltMat.roughness = 0.78 - w * 0.56;
      asphaltMat.metalness = 0.08 + w * 0.34;
      asphaltMat.color.setHex(0xffffff).multiplyScalar(1 - w * 0.28);
    },
    getTargetSpeedKmh: (t) => profile.getTargetSpeedKmh(t),
    getCurvatureAt: (t) => profile.getCurvatureAt(t),
    getIdealLaneAt: (t) => profile.getIdealLaneAt(t),
    isStraightAt: (t) => profile.isStraightAt(t),
  };
}
