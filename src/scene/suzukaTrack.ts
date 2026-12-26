import * as THREE from 'three';
import {
  SUZUKA_CROSSOVER_OVER_T,
  SUZUKA_CROSSOVER_UNDER_T,
  SUZUKA_HALF_WIDTH,
  SUZUKA_KERB_WIDTH,
  SUZUKA_SPEED_BINS,
  buildSuzukaTrackProfile,
} from '../sim/suzukaGeometry';
import type { BahrainTrack, BroadcastCam } from './bahrainTrack';
import {
  DEFAULT_GARAGE_TEAMS,
  DEFAULT_TEAM_COLORS,
  GARAGE_BAY_SPAN_M,
  buildRibbonGeometry,
  buildTeamGarageBays,
  buildWobbleDiscGeometry,
  canvasTex,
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
 * Suzuka International Racing Course (Japanese GP, Round 3).
 * 1:1 OSM relation 284570 (5,807 m, 18 turns, CW figure-8 with elevated overpass bridge, 53 laps).
 * Built on shared `trackShared.ts` helpers with:
 *  - Structural concrete/steel figure-8 overpass bridge (tOver = 0.88677 over tUnder = 0.47710,
 *    10.50 m vertical separation, skipped terrain skirts so the lower road passes cleanly underneath).
 *  - Real OSM pit lane (way 120917578, right-hand side +1, 0.9900 -> 0.1446) and exact 356 m Pit
 *    Building (way 184422099, front edge +24.4 m, verified +24.0 m on Esri z18 satellite).
 *  - Iconic Circuit Ferris Wheel (way 184107083, ~47 m diameter), Racing Theater, Leader Tower,
 *    West Control Tower, Spoon infield logo, 3 OSM ponds, and Japanese cedar + sakura forest.
 *  - All 21 real OSM grandstands with automatic track/apron clearance enforcement.
 */
const LINE_WIDTH = 0.3;
const KERB_WIDTH = SUZUKA_KERB_WIDTH;
const APRON_WIDTH = 8.4;
const SKIRT_WIDTH = 34;
const GROUND_Y = -2.2;
const SAMPLES = 1600;
const SF_T = 0.06;

// Real OSM pit lane (way 120917578): right-hand side (+1, inner western side of main straight)
const PIT_LANE_START_T = 0.9900;
const PIT_LANE_END_T = 0.1446;
const PIT_WALL_START_T = 0.008;
const PIT_WALL_END_T = 0.125;
const PIT_INNER_LAT = 8.4;
const PIT_OUTER_LAT = 22.0;
const inPitLaneZone = (t: number) => {
  const tt = ((t % 1) + 1) % 1;
  return tt >= PIT_LANE_START_T || tt <= PIT_LANE_END_T;
};
const inPitWallZone = (t: number) => {
  const tt = ((t % 1) + 1) % 1;
  return tt >= PIT_WALL_START_T && tt <= PIT_WALL_END_T;
};

// Figure-8 crossover zones (shortest circular distance around t)
const circDistT = (a: number, b: number) => {
  const d = Math.abs((((a - b) % 1) + 1) % 1);
  return Math.min(d, 1 - d);
};
const inOverpassBridge = (t: number) => circDistT(t, SUZUKA_CROSSOVER_OVER_T) < 0.011; // ~128 m total span
const inUnderpassCut = (t: number) => circDistT(t, SUZUKA_CROSSOVER_UNDER_T) < 0.0085; // ~99 m total cut

// Real OSM grandstands (game-frame coords from scratch/suzuka/raw-points.json)
const OSM_STANDS: readonly { name: string; x: number; z: number; w: number; d: number; h: number }[] = [
  { name: 'V1', x: 696.1, z: -12.5, w: 215, d: 20, h: 18 },
  { name: 'V2', x: 632.0, z: -122.0, w: 170, d: 24, h: 24 },
  { name: 'VIP', x: 742.0, z: 18.0, w: 58, d: 20, h: 19 },
  { name: 'A1', x: 838.3, z: 162.5, w: 112, d: 20, h: 16 },
  { name: 'B1', x: 938.0, z: 582.0, w: 92, d: 18, h: 16 },
  { name: 'B2', x: 1002.0, z: 538.0, w: 128, d: 22, h: 20 },
  { name: 'C', x: 811.5, z: 512.1, w: 250, d: 22, h: 18 },
  { name: 'D1-4', x: 437.1, z: 153.8, w: 180, d: 20, h: 17 },
  { name: 'D5', x: 565.0, z: 255.0, w: 66, d: 18, h: 16 },
  { name: 'E', x: 350.5, z: -78.8, w: 140, d: 22, h: 17 },
  { name: 'G1', x: -179.3, z: -136.1, w: 105, d: 20, h: 16 },
  { name: 'G2', x: -84.1, z: -78.0, w: 118, d: 18, h: 15 },
  { name: 'L', x: -769.4, z: -498.1, w: 150, d: 20, h: 16 },
  { name: 'M', x: -1028.8, z: -498.1, w: 105, d: 20, h: 16 },
  { name: 'N', x: -1009.0, z: -398.8, w: 85, d: 17, h: 14 },
  { name: 'O', x: -467.6, z: -93.7, w: 165, d: 22, h: 17 },
  { name: 'P', x: 42.2, z: -156.6, w: 150, d: 20, h: 16 },
  { name: 'Q1', x: 328.9, z: -297.8, w: 73, d: 16, h: 15 },
  { name: 'Q2', x: 265.2, z: -299.9, w: 46, d: 20, h: 17 },
  { name: 'R', x: 425.5, z: -299.4, w: 109, d: 22, h: 17 },
  { name: 'S', x: 506.6, z: -251.6, w: 69, d: 22, h: 17 },
];

export function createSuzukaTrack(): BahrainTrack {
  const group = new THREE.Group();
  const profile = buildSuzukaTrackProfile();
  const { curve, length, curvatureProfile, getHalfWidthAt } = profile;
  const SPEED_BINS = SUZUKA_SPEED_BINS;
  const hwAt = (t: number) => getHalfWidthAt(t);
  const clearance = createTrackClearanceHelper(
    curve,
    hwAt,
    KERB_WIDTH,
    { entryT: PIT_LANE_START_T, exitT: PIT_LANE_END_T, fastLat: 12.6, boxLat: 18.8 },
    1400,
  );

  // ---- Shared Materials (Japanese Spring Mie Palette: deep emerald cedar, crisp white/crimson Honda accents)
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: makeAsphaltTexture('#2f343d', 0.095),
    roughness: 0.78,
    metalness: 0.08,
  });
  const pitAsphaltMat = new THREE.MeshStandardMaterial({
    map: makeAsphaltTexture('#2a2f38', 0.08),
    roughness: 0.82,
    metalness: 0.05,
  });
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const kerbMat = new THREE.MeshLambertMaterial({
    map: makeKerbTexture('#dc142c', '#f8fafc'), // Iconic Suzuka red & white kerbs
  });
  const runoffMat = new THREE.MeshLambertMaterial({
    map: makeRunoffTexture('#d1d5db', '#1d4ed8', '#f8fafc', '#4f7a3e', '#bfa780'),
  });
  const groundTex = makeGroundTexture('#4e7738', 'rgba(134,186,92,0.13)', 'rgba(20,52,22,0.16)');
  groundTex.repeat.set(70, 70);
  const groundMat = new THREE.MeshLambertMaterial({ map: groundTex });
  const skirtMat = new THREE.MeshLambertMaterial({ color: 0x4b7037 });

  const concreteMat = new THREE.MeshLambertMaterial({ color: 0xd8dce2 });
  const darkConcreteMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });
  const roofMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
  const steelMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
  const glassMat = new THREE.MeshLambertMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.48 });
  const redMat = new THREE.MeshLambertMaterial({ color: 0xdc142c });
  const blueMat = new THREE.MeshLambertMaterial({ color: 0x1e3a8a });
  const sakuraMat = new THREE.MeshLambertMaterial({ color: 0xf9a8d4 });
  const crowdMat = new THREE.MeshLambertMaterial({
    map: makeCrowdTexture(['#dc142c', '#f8fafc', '#0f172a', '#ff8000', '#2563eb', '#10b981', '#f59e0b']),
    side: THREE.DoubleSide,
  });

  // ---- Ground Plane (flat base below lowest underpass point y = 0.0)
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(4400, 4400), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = GROUND_Y;
  group.add(ground);

  // ---- Distant Mie Prefecture Forested Hills
  const hillGeo = new THREE.ConeGeometry(195, 76, 8);
  const hillMat = new THREE.MeshLambertMaterial({ color: 0x3e6232 });
  const hillCount = 30;
  const hills = new THREE.InstancedMesh(hillGeo, hillMat, hillCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < hillCount; i++) {
    const ang = (i / hillCount) * Math.PI * 2;
    const rad = 1480 + ((i * 211) % 520);
    dummy.position.set(Math.cos(ang) * rad, GROUND_Y + 18, Math.sin(ang) * rad);
    dummy.scale.set(1.25 + (i % 4) * 0.35, 0.72 + (i % 5) * 0.28, 1.0 + (i % 3) * 0.3);
    dummy.rotation.y = ang;
    dummy.updateMatrix();
    hills.setMatrixAt(i, dummy.matrix);
  }
  hills.instanceMatrix.needsUpdate = true;
  group.add(hills);

  // ---- 3 Real OSM Ponds (East, South, West) via safe wobble discs
  const pondMat = new THREE.MeshStandardMaterial({
    color: 0x2c6e7a,
    roughness: 0.22,
    metalness: 0.35,
  });
  const pondSpecs: [string, number, number, number, number, number][] = [
    ['suzuka_pond_east', 713.4, 215.6, 56, 46, GROUND_Y + 0.15],
    ['suzuka_pond_south', 965.2, 688.9, 72, 52, GROUND_Y + 0.15],
    ['suzuka_pond_west', -376.3, -690.5, 98, 56, GROUND_Y + 0.15],
  ];
  for (const [name, px, pz, maj, min, py] of pondSpecs) {
    const pMesh = new THREE.Mesh(buildWobbleDiscGeometry(maj, min, 36, 0.11, 5), pondMat);
    pMesh.name = name;
    pMesh.position.set(px, py, pz);
    group.add(pMesh);
  }

  // ---- Main Track Asphalt, Edge Lines, Selective Kerbs, Aprons & Skirts (figure-8 bridge-aware!)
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
  roadMesh.name = 'suzuka_asphalt';
  group.add(roadMesh);

  for (const side of [-1, 1] as const) {
    // White edge lines (skip right edge along pit lane entry/exit)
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

    // Red-and-white kerbs on corners (skip pit lane & overpass bridge)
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
        if (inOverpassBridge(t)) return true;
        const bin = Math.floor((((t % 1) + 1) % 1) * SPEED_BINS);
        return Math.abs(curvatureProfile[bin]) < 0.042;
      },
    });
    group.add(new THREE.Mesh(kerbGeo, kerbMat));

    // Run-off apron (skip pit lane right side & skip overpass bridge deck)
    const apronGeo = buildRibbonGeometry(curve, {
      samples: SAMPLES,
      lengthM: length,
      uvLenM: 18,
      latLeft: (t) => (side === 1 ? hwAt(t) + 0.04 : -hwAt(t) - APRON_WIDTH),
      latRight: (t) => (side === 1 ? hwAt(t) + APRON_WIDTH : -hwAt(t) - 0.04),
      yLeft: () => 0.02,
      yRight: () => 0.02,
      skip: (t) => (side === 1 && inPitLaneZone(t)) || inOverpassBridge(t),
    });
    group.add(new THREE.Mesh(apronGeo, runoffMat));

    // Sloping terrain skirts (CRITICAL: skip overpass bridge AND tight underpass crossing so zero dirt blocks underpass!)
    const skirtGeo = buildRibbonGeometry(curve, {
      samples: Math.floor(SAMPLES / 2),
      lengthM: length,
      uvLenM: 40,
      latLeft: (t) => (side === 1 ? hwAt(t) + APRON_WIDTH - 0.2 : -hwAt(t) - APRON_WIDTH - SKIRT_WIDTH),
      latRight: (t) => (side === 1 ? hwAt(t) + APRON_WIDTH + SKIRT_WIDTH : -hwAt(t) - APRON_WIDTH + 0.2),
      yLeft: (t) => (side === 1 ? 0.0 : GROUND_Y - curve.getPointAt(t).y),
      yRight: (t) => (side === 1 ? GROUND_Y - curve.getPointAt(t).y : 0.0),
      skip: (t) => inOverpassBridge(t) || inUnderpassCut(t),
    });
    group.add(new THREE.Mesh(skirtGeo, skirtMat));
  }

  // ---- LANDMARK 1: Figure-8 Crossover Overpass Bridge (way 175231434, 10.50 m separation!)
  const bridgeGroup = new THREE.Group();
  bridgeGroup.name = 'suzuka_figure8_bridge';
  // Bridge underside structural deck slab (1.35 m deep box girder beneath overpass asphalt)
  const deckGeo = buildRibbonGeometry(curve, {
    samples: SAMPLES,
    lengthM: length,
    uvLenM: 20,
    latLeft: (t) => -hwAt(t) - 2.4,
    latRight: (t) => hwAt(t) + 2.4,
    yLeft: () => -1.35,
    yRight: () => -1.35,
    skip: (t) => !inOverpassBridge(t),
  });
  // Flip underside deck normals by adding a clean top/bottom box deck via thin Extrude/Boxes along samples
  const underDeckMat = new THREE.MeshLambertMaterial({ color: 0xb8c0cc, side: THREE.DoubleSide });
  bridgeGroup.add(new THREE.Mesh(deckGeo, underDeckMat));

  // Solid side girders, parapet walls & safety catch fences along the overpass span
  const spanSegs = 22;
  const spanHalfT = 0.011;
  const girderGeo = new THREE.BoxGeometry(0.95, 1.55, 1.0);
  const parapetGeo = new THREE.BoxGeometry(0.45, 1.35, 1.0);
  const fenceGeo = new THREE.BoxGeometry(0.12, 1.85, 1.0);
  const fenceMat = new THREE.MeshLambertMaterial({ color: 0x334155, transparent: true, opacity: 0.55 });
  for (let i = 0; i < spanSegs; i++) {
    const t0 = SUZUKA_CROSSOVER_OVER_T - spanHalfT + (i / spanSegs) * (spanHalfT * 2);
    const t1 = SUZUKA_CROSSOVER_OVER_T - spanHalfT + ((i + 1) / spanSegs) * (spanHalfT * 2);
    const f0 = sampleTrackFrame(curve, t0);
    const f1 = sampleTrackFrame(curve, t1);
    const segLen = f0.pos.distanceTo(f1.pos) + 0.3;
    const mid = f0.pos.clone().add(f1.pos).multiplyScalar(0.5);
    const dir = f1.pos.clone().sub(f0.pos).normalize();
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    const yaw = Math.atan2(dir.x, dir.z);
    const pitch = -Math.asin(Math.max(-0.5, Math.min(0.5, dir.y)));
    const hw = hwAt((t0 + t1) * 0.5);

    for (const side of [-1, 1] as const) {
      const gMesh = new THREE.Mesh(girderGeo, darkConcreteMat);
      gMesh.position.set(mid.x + right.x * side * (hw + 2.0), mid.y - 0.72, mid.z + right.z * side * (hw + 2.0));
      gMesh.scale.set(1, 1, segLen);
      gMesh.rotation.order = 'YXZ';
      gMesh.rotation.y = yaw;
      gMesh.rotation.x = pitch;
      bridgeGroup.add(gMesh);

      const pMesh = new THREE.Mesh(parapetGeo, roofMat);
      pMesh.position.set(mid.x + right.x * side * (hw + 1.9), mid.y + 0.68, mid.z + right.z * side * (hw + 1.9));
      pMesh.scale.set(1, 1, segLen);
      pMesh.rotation.order = 'YXZ';
      pMesh.rotation.y = yaw;
      pMesh.rotation.x = pitch;
      bridgeGroup.add(pMesh);

      const cMesh = new THREE.Mesh(fenceGeo, fenceMat);
      cMesh.position.set(mid.x + right.x * side * (hw + 2.05), mid.y + 2.15, mid.z + right.z * side * (hw + 2.05));
      cMesh.scale.set(1, 1, segLen);
      cMesh.rotation.order = 'YXZ';
      cMesh.rotation.y = yaw;
      cMesh.rotation.x = pitch;
      bridgeGroup.add(cMesh);
    }
    // Red accent underside deck rib slab (solid volume closing gap between girders)
    const deckBox = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 4.4, 1.15, segLen), concreteMat);
    deckBox.position.set(mid.x, mid.y - 0.72, mid.z);
    deckBox.rotation.order = 'YXZ';
    deckBox.rotation.y = yaw;
    deckBox.rotation.x = pitch;
    bridgeGroup.add(deckBox);
  }

  // Concrete bridge piers flanking BOTH sides of the lower track (strict clearance from underpass asphalt + apron!)
  const uf = sampleTrackFrame(curve, SUZUKA_CROSSOVER_UNDER_T);
  const of = sampleTrackFrame(curve, SUZUKA_CROSSOVER_OVER_T);
  const pierLatClear = hwAt(SUZUKA_CROSSOVER_UNDER_T) + 7.2; // safely outside the 11.2 m underpass + shoulders
  const pierH = of.pos.y - 1.1 - (GROUND_Y - 1.0);
  const pierGeo = new THREE.BoxGeometry(2.6, pierH, 4.0);
  const pierCapGeo = new THREE.BoxGeometry(3.4, 1.1, hwAt(SUZUKA_CROSSOVER_OVER_T) * 2 + 6.0);
  for (const side of [-1, 1] as const) {
    const px = uf.pos.x + uf.right.x * side * pierLatClear;
    const pz = uf.pos.z + uf.right.z * side * pierLatClear;
    const pier = new THREE.Mesh(pierGeo, darkConcreteMat);
    pier.position.set(px, GROUND_Y - 1.0 + pierH * 0.5, pz);
    pier.rotation.y = Math.atan2(uf.tan.x, uf.tan.z);
    bridgeGroup.add(pier);

    // Subtle red stripe on pier cap facing approaching drivers under bridge
    const cap = new THREE.Mesh(pierCapGeo, concreteMat);
    cap.position.set(px, of.pos.y - 1.55, pz);
    cap.rotation.y = Math.atan2(of.tan.x, of.tan.z);
    bridgeGroup.add(cap);
  }
  // Overpass side branding banners facing north/south
  const bridgeBannerMat = new THREE.MeshBasicMaterial({
    map: makeBannerTexture('SUZUKA · CROSSOVER BRIDGE', '#0f172a', '#f8fafc', '#dc142c'),
    side: THREE.DoubleSide,
  });
  for (const side of [-1, 1] as const) {
    const bn = new THREE.Mesh(new THREE.PlaneGeometry(24, 2.2), bridgeBannerMat);
    bn.position.set(
      of.pos.x + of.right.x * side * (hwAt(SUZUKA_CROSSOVER_OVER_T) + 2.95),
      of.pos.y - 0.55,
      of.pos.z + of.right.z * side * (hwAt(SUZUKA_CROSSOVER_OVER_T) + 2.95),
    );
    bn.rotation.y = Math.atan2(of.right.x * side, of.right.z * side);
    bridgeGroup.add(bn);
  }
  group.add(bridgeGroup);

  // ---- Start/Finish Checkered Line & Grid Boxes
  const sfFrame = sampleTrackFrame(curve, SF_T);
  const sfHW = hwAt(SF_T);
  const sfLine = new THREE.Mesh(
    new THREE.PlaneGeometry(sfHW * 2, 2.4),
    new THREE.MeshBasicMaterial({ map: makeCheckeredLineTexture() }),
  );
  sfLine.rotation.x = -Math.PI / 2;
  sfLine.rotation.z = Math.atan2(sfFrame.tan.x, sfFrame.tan.z);
  sfLine.position.set(sfFrame.pos.x, sfFrame.pos.y + 0.09, sfFrame.pos.z);
  group.add(sfLine);

  const gridBoxGeo = new THREE.PlaneGeometry(2.3, 0.34);
  for (let slot = 0; slot < 22; slot++) {
    const offM = 14 + slot * 8;
    const tGrid = (1 + SF_T - offM / length) % 1;
    const gf = sampleTrackFrame(curve, tGrid);
    const lat = slot % 2 === 0 ? -2.8 : 2.8;
    const mark = new THREE.Mesh(gridBoxGeo, lineMat);
    mark.rotation.x = -Math.PI / 2;
    mark.rotation.z = Math.atan2(gf.tan.x, gf.tan.z);
    mark.position.set(gf.pos.x + gf.right.x * lat, gf.pos.y + 0.09, gf.pos.z + gf.right.z * lat);
    group.add(mark);
  }

  // ---- Pit Lane Complex (OSM way 120917578, right-hand side +1, avg +13.0 m)
  const pitGeo = buildRibbonGeometry(curve, {
    samples: SAMPLES,
    lengthM: length,
    uvLenM: 18,
    latLeft: (t) => Math.min(PIT_INNER_LAT - 0.8, hwAt(t) - 0.3),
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
    yLeft: () => 1.15,
    yRight: () => 1.15,
    skip: (t) => !inPitWallZone(t),
  });
  group.add(new THREE.Mesh(pitWallGeo, concreteMat));

  // ---- LANDMARK 2: Exact OSM Pit Building (way 184422099, 356 m, front edge +24.4 m!)
  const garageBoxSpanStart = 0.038;
  const garageBoxSpanEnd = 0.094;
  const teamBoxes: Record<string, number> = {};
  const pitMidT = (0.0352 + 0.0967) * 0.5;
  const pitMidFrame = sampleTrackFrame(curve, pitMidT);
  const pitYaw = Math.atan2(pitMidFrame.tan.x, pitMidFrame.tan.z);

  const pitBuilding = new THREE.Group();
  pitBuilding.name = 'suzuka_pit_building';
  const pbLen = 356; // exact OSM way 184422099 length
  const pbDepth = 26; // main garage/hospitality spine (paddock office sits behind)
  const pbFrontLat = 24.4; // exact OSM front edge (Esri z18 verified +24.0 m!)
  const pbDrop = Math.max(0.5, pitMidFrame.pos.y - GROUND_Y + 0.6);
  const pbPlinth = new THREE.Mesh(new THREE.BoxGeometry(pbDepth + 2, pbDrop + 0.5, pbLen + 2), darkConcreteMat);
  pbPlinth.position.set(0, -pbDrop * 0.5 + 0.1, 0);
  pitBuilding.add(pbPlinth);
  // Ground floor set back behind real V4-02 recessed garage bays; upper floors stay full depth.
  const BAY_FACADE_X = pbDepth * 0.5; // 13.0 local => lat +24.4 m
  const BAY_DEPTH = 7.5;
  const BAY_HEIGHT = 4.05;
  const WALL_HEIGHT = 6.25;
  const GARAGE_FACADE_LAT = pbFrontLat; // 24.4 m
  const lowerBackFrontX = BAY_FACADE_X - BAY_DEPTH - 0.15;
  const pbLower = new THREE.Mesh(
    new THREE.BoxGeometry(lowerBackFrontX + BAY_FACADE_X, WALL_HEIGHT, pbLen),
    roofMat,
  );
  pbLower.position.set((lowerBackFrontX - BAY_FACADE_X) * 0.5, WALL_HEIGHT * 0.5, 0);
  const pbUpper = new THREE.Mesh(new THREE.BoxGeometry(pbDepth, 13.5 - WALL_HEIGHT, pbLen), roofMat);
  pbUpper.position.set(0, WALL_HEIGHT + (13.5 - WALL_HEIGHT) * 0.5, 0);
  pitBuilding.add(pbLower, pbUpper);
  // Glass hospitality & race control gallery facing main straight (local +X = -right = track side)
  const pbGlass = new THREE.Mesh(new THREE.BoxGeometry(0.6, 4.6, pbLen - 8), glassMat);
  pbGlass.position.set(pbDepth * 0.5 + 0.1, 8.6, 0);
  pitBuilding.add(pbGlass);
  // Signature red/dark fascia bands
  const pbBand = new THREE.Mesh(new THREE.BoxGeometry(pbDepth + 0.8, 1.1, pbLen + 0.8), redMat);
  pbBand.position.set(0, 12.6, 0);
  pitBuilding.add(pbBand);
  const pbBaseBand = new THREE.Mesh(new THREE.BoxGeometry(pbDepth + 0.6, 0.8, pbLen + 0.6), steelMat);
  pbBaseBand.position.set(0, 4.8, 0);
  pitBuilding.add(pbBaseBand);
  // Rooftop observation terrace & control boxes (matching sat-pit-zoom.jpg!)
  for (const rz of [-120, -40, 40, 120]) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(10, 3.6, 18), darkConcreteMat);
    box.position.set(-2, 15.3, rz);
    pitBuilding.add(box);
  }
  // Roof Sign facing track/V2 (local +X = -right)
  const roofSign = new THREE.Mesh(
    new THREE.PlaneGeometry(76, 8.2),
    new THREE.MeshBasicMaterial({
      map: makeBannerTexture('SUZUKA · JAPANESE GP 2026', '#0f172a', '#f8fafc', '#dc142c'),
      side: THREE.DoubleSide,
    }),
  );
  roofSign.position.set(pbDepth * 0.5 + 0.4, 17.6, 0);
  roofSign.rotation.y = Math.PI / 2;
  pitBuilding.add(roofSign);
  // Podium balcony overhang near S/F line facing main straight
  const podiumBox = new THREE.Mesh(new THREE.BoxGeometry(4.5, 4.0, 26), concreteMat);
  podiumBox.position.set(pbDepth * 0.5 + 2.0, 8.8, -32);
  pitBuilding.add(podiumBox);

  pitBuilding.position.set(
    pitMidFrame.pos.x + pitMidFrame.right.x * (pbFrontLat + pbDepth * 0.5),
    pitMidFrame.pos.y,
    pitMidFrame.pos.z + pitMidFrame.right.z * (pbFrontLat + pbDepth * 0.5),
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

  // Team Office building behind Pit Building (OSM way 184423963) — grounded down to GROUND_Y
  const officeFrame = sampleTrackFrame(curve, 0.0517);
  const officeH = 9.5 + Math.max(0, officeFrame.pos.y - GROUND_Y + 0.5);
  const office = new THREE.Mesh(new THREE.BoxGeometry(24, officeH, 138), darkConcreteMat);
  office.position.set(officeFrame.pos.x + officeFrame.right.x * 84, officeFrame.pos.y + 9.5 - officeH * 0.5, officeFrame.pos.z + officeFrame.right.z * 84);
  office.rotation.y = Math.atan2(officeFrame.tan.x, officeFrame.tan.z);
  group.add(office);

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
    bayWidth: 15.8,
    bayDepth: BAY_DEPTH,
    bayHeight: BAY_HEIGHT,
    wallHeight: WALL_HEIGHT,
    rowMinZ: -pbLen * 0.5,
    rowMaxZ: pbLen * 0.5,
    boxLaneDistance: GARAGE_FACADE_LAT - 18.8,
    floorY: pitFloorY,
    stallSpanM: GARAGE_BAY_SPAN_M,
    nameplateWidth: 22.0,
    nameplateHeight: 0.95,
    nameplateY: 5.72,
    facadeColor: 0xf8fafc,
    namePrefix: 'suzuka_pit',
  });
  garageRow.position.x = BAY_FACADE_X - 0.18;
  pitBuilding.add(garageRow);

  // ---- Start/Finish Gantry & 5 Red Start Lights (legs strictly outside white lines & pit lane!)
  const gantry = new THREE.Group();
  const legLeftX = sfHW + 2.6;
  const legRightX = -(PIT_INNER_LAT - 0.15);
  const gantrySpan = legLeftX - legRightX;
  const gLegGeo = new THREE.BoxGeometry(1.0, 10.6, 1.0);
  const legL = new THREE.Mesh(gLegGeo, steelMat);
  legL.position.set(legLeftX, 5.3, 0);
  const legR = new THREE.Mesh(gLegGeo, steelMat);
  legR.position.set(legRightX, 5.3, 0);
  const gBeam = new THREE.Mesh(
    new THREE.BoxGeometry(gantrySpan + 1.6, 1.75, 1.4),
    new THREE.MeshBasicMaterial({
      map: makeBannerTexture('SUZUKA INTERNATIONAL RACING COURSE', '#0f172a', '#f8fafc', '#dc142c'),
    }),
  );
  gBeam.position.set(0, 9.7, 0);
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

  // ---- LANDMARK 3: Iconic Suzuka Circuit Wheel (Ferris Wheel, OSM way 184107083, D ≈ 47 m!)
  const wheelGroup = new THREE.Group();
  wheelGroup.name = 'suzuka_ferris_wheel';
  const wheelR = 23.5;
  const wheelHubY = 28.5;
  const wheelPos = new THREE.Vector3(567.1, 10.0, -257.8); // grounded at main straight terrace
  // A-frame support legs
  const legSupportGeo = new THREE.CylinderGeometry(0.55, 0.85, 34, 8);
  for (const lz of [-4.6, 4.6]) {
    for (const side of [-1, 1] as const) {
      const sup = new THREE.Mesh(legSupportGeo, redMat);
      sup.position.set(side * 8.2, wheelHubY * 0.49, lz);
      sup.rotation.z = side * 0.47;
      wheelGroup.add(sup);
    }
  }
  // Dual outer wheel rims
  const rimGeo = new THREE.TorusGeometry(wheelR, 0.65, 8, 36);
  for (const lz of [-2.0, 2.0]) {
    const rim = new THREE.Mesh(rimGeo, roofMat);
    rim.position.set(0, wheelHubY, lz);
    wheelGroup.add(rim);
  }
  const innerRim = new THREE.Mesh(new THREE.TorusGeometry(wheelR * 0.62, 0.45, 6, 28), redMat);
  innerRim.position.set(0, wheelHubY, 0);
  wheelGroup.add(innerRim);
  // Central hub
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 5.2, 16), redMat);
  hub.rotation.x = Math.PI / 2;
  hub.position.set(0, wheelHubY, 0);
  wheelGroup.add(hub);
  // 24 spokes + colorful gondolas
  const gondolaCount = 24;
  const spokeGeo = new THREE.CylinderGeometry(0.14, 0.14, wheelR * 2, 5);
  const gondolaGeo = new THREE.BoxGeometry(2.4, 2.5, 2.2);
  const gondolaColors = [0xdc142c, 0xf8fafc, 0x2563eb, 0xf59e0b, 0x10b981, 0xf97316];
  const gondolaMats = gondolaColors.map((c) => new THREE.MeshLambertMaterial({ color: c }));
  for (let i = 0; i < gondolaCount; i++) {
    const ang = (i / gondolaCount) * Math.PI * 2;
    if (i < gondolaCount / 2) {
      const sp = new THREE.Mesh(spokeGeo, steelMat);
      sp.position.set(0, wheelHubY, 0);
      sp.rotation.z = ang;
      wheelGroup.add(sp);
    }
    const gd = new THREE.Mesh(gondolaGeo, gondolaMats[i % gondolaColors.length]);
    gd.position.set(Math.cos(ang) * wheelR, wheelHubY + Math.sin(ang) * wheelR, 0);
    wheelGroup.add(gd);
  }
  // Base plaza plinth extending safely to GROUND_Y
  const wheelPlinth = new THREE.Mesh(new THREE.CylinderGeometry(16, 18, 12.6, 16), darkConcreteMat);
  wheelPlinth.position.set(0, -6.3, 0);
  wheelGroup.add(wheelPlinth);
  wheelGroup.position.copy(wheelPos);
  wheelGroup.rotation.y = pitYaw + Math.PI * 0.45;
  group.add(wheelGroup);

  // Racing Theater hall next to Ferris wheel (OSM way 466813342)
  const theater = new THREE.Mesh(new THREE.BoxGeometry(44, 15, 42), darkConcreteMat);
  theater.position.set(613.7, GROUND_Y + 7.5, -237.3);
  theater.rotation.y = pitYaw;
  const theaterRoof = new THREE.Mesh(new THREE.BoxGeometry(45.5, 1.4, 43.5), redMat);
  theaterRoof.position.set(613.7, GROUND_Y + 15.6, -237.3);
  theaterRoof.rotation.y = pitYaw;
  group.add(theater, theaterRoof);

  // ---- LANDMARK 4: Leader Tower (standing race position pylon near T1, pushed cleanly outside pit exit!)
  const ltFrame = sampleTrackFrame(curve, 0.1013);
  const ltDrop = Math.max(0.5, ltFrame.pos.y - GROUND_Y + 0.5);
  const ltBaseH = 18 + ltDrop;
  const ltBase = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, ltBaseH, 10), steelMat);
  const ltPylon = new THREE.Mesh(new THREE.BoxGeometry(3.2, 16, 1.4), new THREE.MeshBasicMaterial({ color: 0x0f172a }));
  const ltCap = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.2, 1.8), redMat);
  const ltX = ltFrame.pos.x + ltFrame.right.x * (PIT_OUTER_LAT + 10.5);
  const ltZ = ltFrame.pos.z + ltFrame.right.z * (PIT_OUTER_LAT + 10.5);
  ltBase.position.set(ltX, ltFrame.pos.y + 18 - ltBaseH * 0.5, ltZ);
  ltPylon.position.set(ltX, ltFrame.pos.y + 15, ltZ);
  ltPylon.rotation.y = Math.atan2(-ltFrame.right.x, -ltFrame.right.z);
  ltCap.position.set(ltX, ltFrame.pos.y + 23.4, ltZ);
  ltCap.rotation.y = ltPylon.rotation.y;
  group.add(ltBase, ltPylon, ltCap);

  // West Control Tower (OSM way 184415318)
  const wtFrame = sampleTrackFrame(curve, 0.8060);
  const wtBase = new THREE.Mesh(new THREE.BoxGeometry(11, 16, 11), roofMat);
  wtBase.position.set(-637.2, wtFrame.pos.y + 8, -171.4);
  const wtGlass = new THREE.Mesh(new THREE.BoxGeometry(11.6, 3.8, 11.6), glassMat);
  wtGlass.position.set(-637.2, wtFrame.pos.y + 14, -171.4);
  const wtRoof = new THREE.Mesh(new THREE.BoxGeometry(12.2, 1.2, 12.2), redMat);
  wtRoof.position.set(-637.2, wtFrame.pos.y + 16.5, -171.4);
  group.add(wtBase, wtGlass, wtRoof);

  // Iconic giant "SUZUKA CIRCUIT" infield sign inside Spoon Curve (matching sat-circuit.jpg!)
  const spFrame = sampleTrackFrame(curve, 0.708);
  const spoonSignTex = canvasTex(
    512,
    192,
    (ctx) => {
      ctx.fillStyle = '#31363f';
      ctx.fillRect(0, 0, 512, 192);
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(190, 62);
      ctx.lineTo(232, 32);
      ctx.lineTo(260, 62);
      ctx.lineTo(290, 32);
      ctx.lineTo(322, 62);
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.font = '900 54px Inter, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SUZUKA', 256, 108);
      ctx.font = '800 36px Inter, Arial, sans-serif';
      ctx.fillText('CIRCUIT', 256, 154);
    },
    { repeat: false },
  );
  const spoonPadH = Math.max(1.2, spFrame.pos.y - GROUND_Y + 0.3);
  const spoonX = spFrame.pos.x + spFrame.right.x * -54;
  const spoonZ = spFrame.pos.z + spFrame.right.z * -54;
  const spoonYaw = Math.atan2(spFrame.tan.x, spFrame.tan.z);
  const spoonPad = new THREE.Mesh(new THREE.BoxGeometry(36, spoonPadH, 84), skirtMat);
  spoonPad.position.set(spoonX, spFrame.pos.y - 0.25 - spoonPadH * 0.5, spoonZ);
  spoonPad.rotation.y = spoonYaw;
  group.add(spoonPad);
  const spoonLogo = new THREE.Mesh(
    new THREE.PlaneGeometry(78, 30),
    new THREE.MeshBasicMaterial({ map: spoonSignTex }),
  );
  spoonLogo.rotation.x = -Math.PI / 2;
  spoonLogo.rotation.z = -spoonYaw + Math.PI * 0.5;
  spoonLogo.position.set(spoonX, spFrame.pos.y - 0.12, spoonZ);
  group.add(spoonLogo);

  // ---- Secondary Sponsor Pedestrian Bridges (Dunlop & West Straight -> clear of figure-8 crossover!)
  for (const [bt, label] of [
    [0.375, 'DUNLOP · SUZUKA'],
    [0.805, 'WEST STRAIGHT · 130R'],
  ] as const) {
    const bf = sampleTrackFrame(curve, bt);
    const span = hwAt(bt) * 2 + 12;
    const br = new THREE.Group();
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(span, 2.1, 4.0),
      new THREE.MeshBasicMaterial({ map: makeBannerTexture(label, '#0f172a', '#f8fafc', '#dc142c') }),
    );
    deck.position.y = 8.4;
    const pL = new THREE.Mesh(new THREE.BoxGeometry(1.4, 8.8, 2.4), concreteMat);
    pL.position.set(-span * 0.5, 4.4, 0);
    const pR = new THREE.Mesh(new THREE.BoxGeometry(1.4, 8.8, 2.4), concreteMat);
    pR.position.set(span * 0.5, 4.4, 0);
    br.add(deck, pL, pR);
    br.position.copy(bf.pos);
    br.rotation.y = Math.atan2(bf.tan.x, bf.tan.z);
    group.add(br);
  }

  // ---- Braking Marker Boards (150m, 100m, 50m) into T1, T8 Degner 1, T11 Hairpin, T13 Spoon, T16 Casio
  const boardGeo = new THREE.BoxGeometry(1.6, 1.3, 0.16);
  const boardMats = [150, 100, 50].map((m) => new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(m, '#dc142c') }));
  for (const [apexT, side] of [
    [0.1604, -1], // T1 First Curve
    [0.4333, -1], // T8 Degner 1
    [0.5417, 1],  // T11 Hairpin
    [0.6937, 1],  // T13 Spoon 1
    [0.9667, -1], // T16 Casio Triangle
  ] as const) {
    [150, 100, 50].forEach((distM, bi) => {
      const tb = (1 + apexT - distM / length) % 1;
      const bf = sampleTrackFrame(curve, tb);
      const lat = side * (hwAt(tb) + 3.0);
      const board = new THREE.Mesh(boardGeo, boardMats[bi]);
      board.position.set(bf.pos.x + bf.right.x * lat, bf.pos.y + 1.05, bf.pos.z + bf.right.z * lat);
      board.rotation.y = Math.atan2(-bf.tan.x, -bf.tan.z);
      group.add(board);
    });
  }

  // ---- All 21 Real OSM Grandstands with STRICT track + apron clearance check
  const standMats = {
    concrete: concreteMat,
    roof: roofMat,
    steel: steelMat,
    accentPrimary: redMat,
    accentSecondary: blueMat,
  };
  const curveSamples: { t: number; p: THREE.Vector3 }[] = [];
  for (let k = 0; k < 320; k++) curveSamples.push({ t: k / 320, p: curve.getPointAt(k / 320) });

  for (const st of OSM_STANDS) {
    let best = curveSamples[0];
    let bestD2 = Infinity;
    for (const s of curveSamples) {
      const d2 = (s.p.x - st.x) ** 2 + (s.p.z - st.z) ** 2;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = s;
      }
    }
    const dist = Math.sqrt(bestD2);
    const minClear = hwAt(best.t) + APRON_WIDTH + st.d * 0.5 + 3.5;
    let sx = st.x;
    let sz = st.z;
    if (dist < minClear) {
      const dx = sx - best.p.x;
      const dz = sz - best.p.z;
      const dl = Math.hypot(dx, dz) || 1;
      sx = best.p.x + (dx / dl) * minClear;
      sz = best.p.z + (dz / dl) * minClear;
    }
    const yaw = Math.atan2(best.p.x - sx, best.p.z - sz);
    const pushRes = clearance.pushBoxClear(sx, sz, yaw, st.w + 2, st.d + 2, sx - best.p.x, sz - best.p.z, 6.0, 90);
    if (!pushRes.ok) continue;
    sx = pushRes.x;
    sz = pushRes.z;
    const standY = Math.max(GROUND_Y, best.p.y - 1.2);
    const stand = createGrandstand(st.w, st.d, st.h, crowdMat, standMats, Math.max(0, standY - GROUND_Y + 0.6));
    stand.name = `suzuka_stand_${st.name}`;
    stand.position.set(sx, standY, sz);
    // Front (+Z in createGrandstand) faces directly toward nearest centerline point!
    stand.rotation.y = yaw;
    group.add(stand);
  }

  // ---- TecPro Safety Barriers (InstancedMesh, skipped in pit lane & crossover overpass/underpass)
  const barrierGeo = new THREE.BoxGeometry(1.05, 1.05, 5.2);
  const barrierMats = [
    new THREE.MeshLambertMaterial({ color: 0xdc142c }),
    new THREE.MeshLambertMaterial({ color: 0xf8fafc }),
    new THREE.MeshLambertMaterial({ color: 0x1e3a8a }),
  ];
  const barPositions: { x: number; y: number; z: number; yaw: number; colorIdx: number }[] = [];
  const barStep = 175;
  for (let i = 0; i < barStep; i++) {
    const t = i / barStep;
    if (inOverpassBridge(t) || inUnderpassCut(t)) continue;
    const f = sampleTrackFrame(curve, t);
    for (const side of [-1, 1] as const) {
      if (side === 1 && inPitLaneZone(t)) continue;
      const lat = side * (hwAt(t) + APRON_WIDTH - 0.55);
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

  // ---- Japanese Cedar/Pine Forest + Sakura Cherry Blossom Accents (InstancedMesh, full clearance!)
  const pineCount = 380;
  const sakuraCount = 70;
  const trunkGeo = new THREE.CylinderGeometry(0.35, 0.52, 4.4, 6);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x563d2d });
  const pineCanopyGeo = new THREE.ConeGeometry(3.4, 9.2, 7);
  const pineMat = new THREE.MeshLambertMaterial({ color: 0x2f5e2c });
  const sakuraCanopyGeo = new THREE.DodecahedronGeometry(3.8, 0);

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, pineCount + sakuraCount);
  const pines = new THREE.InstancedMesh(pineCanopyGeo, pineMat, pineCount);
  const sakuras = new THREE.InstancedMesh(sakuraCanopyGeo, sakuraMat, sakuraCount);

  const clearZones: [number, number, number][] = [
    [567.1, -257.8, 42],   // Ferris wheel
    [613.7, -237.3, 45],   // Racing theater
    [713.4, 215.6, 65],    // East pond
    [965.2, 688.9, 82],    // South pond
    [-376.3, -690.5, 108], // West pond
    [592.9, -20.1, 110],   // Pit building
    ...OSM_STANDS.map((st): [number, number, number] => [st.x, st.z, Math.max(st.w, st.d) * 0.62]),
  ];
  let pinePlaced = 0;
  let sakuraPlaced = 0;
  let trunkPlaced = 0;
  for (let seed = 1; (pinePlaced < pineCount || sakuraPlaced < sakuraCount) && seed < 6500; seed++) {
    const rx = Math.sin(seed * 12.9898) * 43758.5453;
    const rz = Math.sin(seed * 78.233) * 19341.1234;
    const x = ((rx - Math.floor(rx)) * 2 - 1) * 1280;
    const z = ((rz - Math.floor(rz)) * 2 - 1) * 920;
    let ok = clearance.isPointClear(x, z, 22);
    if (ok) {
      for (const [cx, cz, cr] of clearZones) {
        if ((cx - x) ** 2 + (cz - z) ** 2 < cr * cr) {
          ok = false;
          break;
        }
      }
    }
    if (!ok) continue;
    const sc = 0.85 + ((seed * 37) % 10) * 0.09;
    const isSakura = sakuraPlaced < sakuraCount && seed % 6 === 0;
    dummy.position.set(x, GROUND_Y + 2.2 * sc, z);
    dummy.rotation.set(0, seed * 0.6, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    trunks.setMatrixAt(trunkPlaced++, dummy.matrix);

    if (isSakura) {
      dummy.position.set(x, GROUND_Y + 6.4 * sc, z);
      dummy.scale.set(sc, sc * 0.82, sc);
      dummy.updateMatrix();
      sakuras.setMatrixAt(sakuraPlaced++, dummy.matrix);
    } else if (pinePlaced < pineCount) {
      dummy.position.set(x, GROUND_Y + 7.4 * sc, z);
      dummy.scale.set(sc, sc * (1.0 + (seed % 3) * 0.2), sc);
      dummy.updateMatrix();
      pines.setMatrixAt(pinePlaced++, dummy.matrix);
    }
  }
  trunks.count = trunkPlaced;
  pines.count = pinePlaced;
  sakuras.count = sakuraPlaced;
  trunks.instanceMatrix.needsUpdate = true;
  pines.instanceMatrix.needsUpdate = true;
  sakuras.instanceMatrix.needsUpdate = true;
  group.add(trunks, pines, sakuras);

  // ---- Circuit Light Poles (36 instanced poles grounded firmly to GROUND_Y)
  const poleCount = 36;
  const poleGeo = new THREE.CylinderGeometry(0.18, 0.28, 1, 6);
  const poles = new THREE.InstancedMesh(poleGeo, steelMat, poleCount);
  const glowMat = new THREE.MeshBasicMaterial({ map: makeFloodlightGlowTexture(), transparent: true, opacity: 0.42 });
  const glowGeo = new THREE.PlaneGeometry(3.2, 3.2);
  const glows = new THREE.InstancedMesh(glowGeo, glowMat, poleCount);
  let pPlaced = 0;
  for (let i = 0; i < poleCount; i++) {
    const t = i / poleCount;
    if (inOverpassBridge(t) || inUnderpassCut(t)) continue;
    const f = sampleTrackFrame(curve, t);
    const side = inPitLaneZone(t) ? -1 : i % 2 === 0 ? 1 : -1;
    const lat = side * (hwAt(t) + APRON_WIDTH + 3.2);
    const topY = f.pos.y + 13.5;
    const h = Math.max(4, topY - GROUND_Y);
    dummy.position.set(f.pos.x + f.right.x * lat, GROUND_Y + h * 0.5, f.pos.z + f.right.z * lat);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, h, 1);
    dummy.updateMatrix();
    poles.setMatrixAt(pPlaced, dummy.matrix);
    dummy.position.set(f.pos.x + f.right.x * lat, topY, f.pos.z + f.right.z * lat);
    dummy.rotation.set(0, Math.atan2(-f.right.x * side, -f.right.z * side), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    glows.setMatrixAt(pPlaced, dummy.matrix);
    pPlaced++;
  }
  poles.count = pPlaced;
  glows.count = pPlaced;
  poles.instanceMatrix.needsUpdate = true;
  glows.instanceMatrix.needsUpdate = true;
  group.add(poles, glows);

  // ---- Minimap (180 points for figure-8 sharpness) & 10 Broadcast Cameras
  const minimapPoints: { x: number; z: number }[] = [];
  for (let i = 0; i < 180; i++) {
    const p = curve.getPointAt(i / 180);
    minimapPoints.push({ x: p.x, z: p.z });
  }

  const broadcastCams: BroadcastCam[] = [
    { t: 0.06, lat: -28, h: 17, fov: 46 },  // Main straight / S/F / Pit
    { t: 0.16, lat: -30, h: 18, fov: 45 },  // T1-T2 First Curve
    { t: 0.25, lat: -28, h: 20, fov: 48 },  // Esses S-curves
    { t: 0.34, lat: 26, h: 18, fov: 46 },   // Dunlop Curve
    { t: 0.44, lat: -26, h: 15, fov: 46 },  // Degner 1 & 2
    { t: 0.48, lat: 30, h: 18, fov: 48 },   // Figure-8 Crossover hero view
    { t: 0.54, lat: 28, h: 16, fov: 45 },   // T11 Hairpin
    { t: 0.70, lat: -32, h: 20, fov: 46 },  // Spoon Curve
    { t: 0.89, lat: -30, h: 18, fov: 46 },  // Overpass -> 130R
    { t: 0.97, lat: -26, h: 16, fov: 46 },  // Casio Triangle Chicane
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
    halfWidth: SUZUKA_HALF_WIDTH,
    kerbWidth: KERB_WIDTH,
    getHalfWidthAt: (t: number) => profile.getHalfWidthAt(t),
    minimapPoints,
    pitLaneInfo: {
      entryT: PIT_LANE_START_T,
      wallStartT: PIT_WALL_START_T,
      wallEndT: PIT_WALL_END_T,
      exitT: PIT_LANE_END_T,
      fastLaneOffset: 12.6,
      boxLaneOffset: 18.8,
      speedLimitStartT: 0.03477,
      speedLimitEndT: 0.11224,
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
    circuitLabel: 'JAPANESE GP',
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
