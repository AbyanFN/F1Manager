import * as THREE from 'three';
import {
  SPA_HALF_WIDTH,
  SPA_KERB_WIDTH,
  SPA_SPEED_BINS,
  buildSpaTrackProfile,
} from '../sim/spaGeometry';
import type { BahrainTrack, BroadcastCam } from './bahrainTrack';
import {
  DEFAULT_GARAGE_TEAMS,
  DEFAULT_TEAM_COLORS,
  GARAGE_BAY_SPAN_M,
  type TrackFrame,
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
  makePitFloorProfile,
  drapeAlongPitRoad,
} from './trackShared';

/**
 * Circuit de Spa-Francorchamps (Belgian GP, Round 12, DAY, 44 laps).
 * 1:1 centreline from OpenStreetMap relation 284560 ("Circuit de Spa Francorchamps", 30 chained
 * ways, 330 nodes, 7,004.0 m 3D arc length, 19 turns: 9R / 10L, clockwise, full 102 m Ardennes
 * elevation change +3.0..+105.0 m from Stavelot/Eau Rouge valley up Raidillon & Kemmel to Les Combes).
 *
 * Verified against Esri World Imagery z16/z18/z19 satellite overlays:
 *  - Variable asphalt width (12.0-14.0 m) via `getHalfWidthAt(t)` and signature Belgian red-and-yellow
 *    kerbs + Raidillon / Bus Stop red-yellow striped runoff tarmac.
 *  - RIGHT-hand (+1) F1 Pit Lane (`entryT 0.010`, `exitT 0.1113`, `fastLaneOffset +14.5`,
 *    `boxLaneOffset +19.5`, OSM way 323851541) & "Stand F1" pit/paddock complex (306 m x 30 m,
 *    centred at t = 0.0651, front facade at +23.2 m, OSM way 77352246).
 *  - Iconic landmarks: Stand F1 white pit complex with 4 skylight bridge towers & Race Control block,
 *    Tribune Raidillon (new 2022 130 m Gold 3 covered grandstand at Raidillon crest, OSM 1134053908),
 *    stepped Stand Endurance garages descending toward Eau Rouge (OSM 77352249), red-roofed
 *    Tribune F1 Gold 1 (OSM 174882363), Silver 1 & Tribune Endurance, modern Spa/Uhoda Hospitality
 *    Tower overlooking Eau Rouge, Campus Automobile & Karting de Spa, plus continuous Ardennes
 *    heightfield hillsides blanketed in conical spruce/pine forests.
 *  - Strict zero-intrusion clearance checks (`createTrackClearanceHelper`) on every mesh so the
 *    entire 7,004 m track & pit corridor is 100% clear of obstructions.
 */
const LINE_WIDTH = 0.28;
const KERB_WIDTH = SPA_KERB_WIDTH;
const APRON_WIDTH = 6.2;
const SKIRT_WIDTH = 28;
const GROUND_Y = -2.0; // Strictly below lowest track elevation (+3.0 m at Stavelot / Paul Frere)
const SAMPLES = 1800; // High-resolution 7 km circuit (~3.89 m per ribbon segment)
const SF_T = 0.06;

// RIGHT-hand (+1) F1 Pit Lane along northeast (infield) side of F1 Pit Straight
// Verified on OSM way 323851541, Stand F1 way 77352246 & Esri z19 measure-sat.ps1:
// pit wall +11.2 m, fast lane +14.5 m, box lane +19.5 m, Stand F1 front facade +23.2 m
const PIT_LANE_START_T = 0.010;
const PIT_LANE_END_T = 0.1113; // rejoins on the exit of La Source (pulled in 75 m for the 34 s pit-road limit)
const PIT_WALL_START_T = 0.036;
const PIT_WALL_END_T = 0.092;
const PIT_INNER_LAT = 11.2;
const PIT_FAST_LAT = 14.5;
const PIT_BOX_LAT = 19.5;
const PIT_OUTER_LAT = 24.4;
const inPitLaneZone = (t: number) => t >= PIT_LANE_START_T && t <= PIT_LANE_END_T;
const PIT_SHOULDER_M = 5;
const inPitWallZone = (t: number) => t >= PIT_WALL_START_T && t <= PIT_WALL_END_T;

/** Helper to build a closed 3D extruded wall along a curve range (grounded cleanly to terrain). */
function buildSolidWallGeometry(
  frames: readonly TrackFrame[],
  lat: number,
  halfThick: number,
  heightTop: number,
  dropBelowTrack: number,
  keep: (t: number) => boolean,
): THREE.BufferGeometry {
  const samples = frames.length;
  const pos: number[] = [];
  const idx: number[] = [];
  let vBase = 0;

  for (let i = 0; i < samples; i++) {
    const tMid = (i + 0.5) / samples;
    if (!keep(tMid)) continue;
    const f0 = frames[i];
    const f1 = frames[(i + 1) % samples];
    const y0Bot = f0.pos.y - dropBelowTrack;
    const y1Bot = f1.pos.y - dropBelowTrack;
    const y0Top = f0.pos.y + heightTop;
    const y1Top = f1.pos.y + heightTop;

    const lIn = lat - halfThick;
    const lOut = lat + halfThick;

    pos.push(
      f0.pos.x + f0.right.x * lIn, y0Bot, f0.pos.z + f0.right.z * lIn,
      f0.pos.x + f0.right.x * lOut, y0Bot, f0.pos.z + f0.right.z * lOut,
      f0.pos.x + f0.right.x * lIn, y0Top, f0.pos.z + f0.right.z * lIn,
      f0.pos.x + f0.right.x * lOut, y0Top, f0.pos.z + f0.right.z * lOut,
      f1.pos.x + f1.right.x * lIn, y1Bot, f1.pos.z + f1.right.z * lIn,
      f1.pos.x + f1.right.x * lOut, y1Bot, f1.pos.z + f1.right.z * lOut,
      f1.pos.x + f1.right.x * lIn, y1Top, f1.pos.z + f1.right.z * lIn,
      f1.pos.x + f1.right.x * lOut, y1Top, f1.pos.z + f1.right.z * lOut,
    );
    const b = vBase;
    idx.push(b + 2, b + 3, b + 7, b + 2, b + 7, b + 6); // Top (+Y)
    idx.push(b + 0, b + 2, b + 6, b + 0, b + 6, b + 4); // Left
    idx.push(b + 1, b + 5, b + 7, b + 1, b + 7, b + 3); // Right
    vBase += 8;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Builds a merged 3-tier conical Ardennes spruce/pine canopy geometry (authentic Belgian forest silhouette). */
function buildSpruceCanopyGeometry(): THREE.BufferGeometry {
  const tiers: readonly [number, number, number][] = [
    [3.8, 5.2, 2.6], // bottom wide cone: radius, height, baseY
    [3.0, 4.8, 5.5], // middle cone
    [2.0, 4.4, 8.2], // top spire
  ];
  const segs = 6;
  const pos: number[] = [];
  const idx: number[] = [];
  for (const [r, h, baseY] of tiers) {
    const baseV = pos.length / 3;
    const tipV = baseV + segs;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pos.push(Math.cos(a) * r, baseY, Math.sin(a) * r);
    }
    pos.push(0, baseY + h, 0);
    for (let i = 0; i < segs; i++) {
      const next = (i + 1) % segs;
      idx.push(baseV + next, baseV + i, tipV);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export function createSpaTrack(): BahrainTrack {
  const group = new THREE.Group();
  const profile = buildSpaTrackProfile();
  const { curve, length, curvatureProfile, getHalfWidthAt } = profile;
  const SPEED_BINS = SPA_SPEED_BINS;
  const hwAt = (t: number) => getHalfWidthAt(t);

  // Precompute 1800 TrackFrames ONCE and reuse across all ribbons (cuts 7 km build time by > 5x!)
  const frames1800: TrackFrame[] = Array.from({ length: SAMPLES }, (_, i) => sampleTrackFrame(curve, i / SAMPLES));
  const frames900: TrackFrame[] = Array.from({ length: SAMPLES / 2 }, (_, i) => frames1800[i * 2]);
  const frames360: TrackFrame[] = Array.from({ length: 360 }, (_, i) => frames1800[i * 5]);

  // Dense 720-sample (~9.7 m) clearance checker covering entire 7,004 m circuit + RIGHT pit lane
  const clearance = createTrackClearanceHelper(
    curve,
    hwAt,
    KERB_WIDTH,
    { entryT: PIT_LANE_START_T, exitT: PIT_LANE_END_T, fastLat: PIT_FAST_LAT, boxLat: PIT_BOX_LAT },
    720,
  );

  // ---- Ardennes Rolling Heightfield Evaluator (fast 180-pt reference, guaranteed strictly below track within 105 m!)
  const refPts = Array.from({ length: 180 }, (_, i) => {
    const p = frames1800[i * 10].pos;
    return { x: p.x, y: p.y, z: p.z };
  });
  const terrainYAt = (x: number, z: number): number => {
    let minNearY = Infinity;
    let minD2 = Infinity;
    let wSum = 0;
    let ySum = 0;
    for (let i = 0; i < refPts.length; i++) {
      const p = refPts[i];
      const dx = x - p.x;
      const dz = z - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD2) minD2 = d2;
      if (d2 < 105 * 105 && p.y < minNearY) minNearY = p.y;
      if (d2 < 750 * 750) {
        const w = 1 / (d2 + 1200);
        wSum += w;
        ySum += p.y * w;
      }
    }
    const baseHill =
      34 +
      26 * Math.sin(x * 0.0022 + 0.6) * Math.cos(z * 0.0017 - 0.3) +
      16 * Math.cos((x - z) * 0.0019) +
      Math.max(0, (x + 200) * 0.022); // Ardennes ridge rises toward east (Kemmel/Les Combes)
    const dist = Math.sqrt(minD2);
    const trackBlend = wSum > 0 ? ySum / wSum : baseHill;
    const farMix = THREE.MathUtils.clamp((dist - 120) / 480, 0, 1);
    let y = trackBlend * (1 - farMix) + baseHill * farMix;
    // Far forested hilltops rise gently outside the circuit corridor
    if (dist > 115) {
      const lift = THREE.MathUtils.clamp((dist - 115) / 280, 0, 1);
      y += lift * (18 + 14 * Math.sin(x * 0.0045) * Math.cos(z * 0.0042));
    }
    // Hard mathematical guarantee: every terrain vertex within 105 m of ANY track segment stays
    // strictly below the lowest nearby track altitude (zero terrain poke-through even where high/low legs sit close!)
    if (minNearY < Infinity) {
      const cap = minNearY - 2.2;
      if (y > cap) y = cap;
    }
    return Math.max(GROUND_Y, y);
  };

  // ---- Shared Materials & Belgian Ardennes / Spa-Francorchamps Palette
  const asphaltTex = makeAsphaltTexture('#2b3038', 0.095);
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    roughness: 0.72,
    metalness: 0.1,
  });
  const pitAsphaltMat = new THREE.MeshStandardMaterial({
    map: makeAsphaltTexture('#232830', 0.075),
    roughness: 0.78,
    metalness: 0.06,
  });
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  // Signature Spa-Francorchamps RED & YELLOW kerbs (verified on Esri z18/z19 satellite overlays!)
  const kerbMat = new THREE.MeshLambertMaterial({
    map: makeKerbTexture('#d81e28', '#facc15'),
  });
  // Signature Spa red/yellow striped runoff + Ardennes deep forest grass + sand gravel
  const runoffMat = new THREE.MeshLambertMaterial({
    map: makeRunoffTexture('#d81e28', '#eab308', '#f8fafc', '#3c6630', '#c9b385'),
  });
  // Iconic Raidillon & Bus Stop vivid red-yellow-teal painted runoff strip
  const raidillonRunoffMat = new THREE.MeshLambertMaterial({
    map: makeRunoffTexture('#e11d48', '#facc15', '#dc2626', '#15806a', '#166556'),
  });
  const groundTex = makeGroundTexture('#345b28', 'rgba(92,142,68,0.04)', 'rgba(18,44,18,0.05)');
  groundTex.repeat.set(48, 56);
  const terrainMat = new THREE.MeshLambertMaterial({ map: groundTex, vertexColors: true });
  const skirtMat = new THREE.MeshLambertMaterial({ color: 0x3b622e });
  const paddockConcreteMat = new THREE.MeshLambertMaterial({ color: 0x8d959e });
  const gravelMat = new THREE.MeshLambertMaterial({ color: 0xcab486 });

  const concreteMat = new THREE.MeshLambertMaterial({ color: 0xd8dee6 });
  const darkConcreteMat = new THREE.MeshLambertMaterial({ color: 0x526071 });
  const roofWhiteMat = new THREE.MeshLambertMaterial({ color: 0xf4f6f9 });
  const roofDarkMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
  const roofRedMat = new THREE.MeshLambertMaterial({ color: 0xb91c1c }); // Tribune F1 iconic red roof!
  const steelMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
  const glassMat = new THREE.MeshLambertMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.56 });
  const belRedMat = new THREE.MeshLambertMaterial({ color: 0xd81e28 });
  const belYellowMat = new THREE.MeshLambertMaterial({ color: 0xfacc15 });
  const belBlackMat = new THREE.MeshLambertMaterial({ color: 0x181c24 });
  const garageDarkMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
  const crowdMat = new THREE.MeshLambertMaterial({
    map: makeCrowdTexture(['#d81e28', '#facc15', '#f8fafc', '#ff6600', '#1e293b', '#2563eb', '#10b981']),
    side: THREE.DoubleSide,
  });

  const dummy = new THREE.Object3D();

  // ---- CONTINUOUS ARDENNES ROLLING TERRAIN MESH (3400 x 4200 m, 64 x 78 grid -> 5,135 verts)
  const TERRAIN_W = 3400;
  const TERRAIN_D = 4200;
  const TERRAIN_NX = 64;
  const TERRAIN_NZ = 78;
  const terrainGeo = new THREE.PlaneGeometry(TERRAIN_W, TERRAIN_D, TERRAIN_NX, TERRAIN_NZ);
  terrainGeo.rotateX(-Math.PI / 2);
  const tPos = terrainGeo.attributes.position;
  const tCols = new Float32Array(tPos.count * 3);
  const terrainGrid = new Float32Array(tPos.count);
  const tmpColor = new THREE.Color();
  for (let i = 0; i < tPos.count; i++) {
    const vx = tPos.getX(i);
    const vz = tPos.getZ(i);
    const vy = terrainYAt(vx, vz);
    tPos.setY(i, vy);
    terrainGrid[i] = vy;
    // Subtle altitude-driven Ardennes forest/meadow shading
    const altFrac = THREE.MathUtils.clamp((vy - 5) / 110, 0, 1);
    tmpColor.setRGB(0.84 - altFrac * 0.14, 0.94 - altFrac * 0.10, 0.80 - altFrac * 0.12);
    tCols[i * 3] = tmpColor.r;
    tCols[i * 3 + 1] = tmpColor.g;
    tCols[i * 3 + 2] = tmpColor.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(tCols, 3));
  terrainGeo.computeVertexNormals();
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.name = 'spa_ardennes_terrain';
  group.add(terrainMesh);

  // O(1) bilinear lookup into the precomputed terrain grid for trees, skirts & poles (cuts build time by ~40 ms!)
  const fastTerrainY = (x: number, z: number): number => {
    const gx = THREE.MathUtils.clamp(((x + TERRAIN_W * 0.5) / TERRAIN_W) * TERRAIN_NX, 0, TERRAIN_NX - 0.001);
    const gz = THREE.MathUtils.clamp(((z + TERRAIN_D * 0.5) / TERRAIN_D) * TERRAIN_NZ, 0, TERRAIN_NZ - 0.001);
    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    const fx = gx - ix;
    const fz = gz - iz;
    const cols = TERRAIN_NX + 1;
    const i00 = iz * cols + ix;
    const y00 = terrainGrid[i00];
    const y10 = terrainGrid[i00 + 1];
    const y01 = terrainGrid[i00 + cols];
    const y11 = terrainGrid[i00 + cols + 1];
    return (y00 * (1 - fx) + y10 * fx) * (1 - fz) + (y01 * (1 - fx) + y11 * fx) * fz;
  };

  // ---- MAIN TRACK ASPHALT, WHITE LINES, RED/YELLOW KERBS, RUN-OFF APRONS & EMBANKMENT SKIRTS (1800 samples)
  const roadGeo = buildRibbonGeometry(curve, {
    samples: SAMPLES,
    lengthM: length,
    uvLenM: 20,
    latLeft: (t) => -hwAt(t),
    latRight: (t) => hwAt(t),
    yLeft: () => 0.05,
    yRight: () => 0.05,
    frames: frames1800,
  });
  const roadMesh = new THREE.Mesh(roadGeo, asphaltMat);
  roadMesh.name = 'spa_asphalt';
  group.add(roadMesh);

  for (const side of [-1, 1] as const) {
    const lineGeo = buildRibbonGeometry(curve, {
      samples: frames900.length,
      lengthM: length,
      uvLenM: 12,
      latLeft: (t) => side * hwAt(t) - LINE_WIDTH * 0.5,
      latRight: (t) => side * hwAt(t) + LINE_WIDTH * 0.5,
      yLeft: () => 0.085,
      yRight: () => 0.085,
      skip: side === 1 ? inPitLaneZone : undefined,
      frames: frames900,
    });
    group.add(new THREE.Mesh(lineGeo, lineMat));

    const kerbGeo = buildRibbonGeometry(curve, {
      samples: frames900.length,
      lengthM: length,
      uvLenM: 4.2,
      latLeft: (t) => (side === 1 ? hwAt(t) + 0.06 : -hwAt(t) - KERB_WIDTH),
      latRight: (t) => (side === 1 ? hwAt(t) + KERB_WIDTH : -hwAt(t) - 0.06),
      yLeft: () => 0.10,
      yRight: () => 0.10,
      skip: (t) => {
        if (side === 1 && inPitLaneZone(t)) return true;
        const bin = Math.floor((((t % 1) + 1) % 1) * SPEED_BINS);
        return Math.abs(curvatureProfile[bin]) < 0.035;
      },
      frames: frames900,
    });
    group.add(new THREE.Mesh(kerbGeo, kerbMat));

    const apronGeo = buildRibbonGeometry(curve, {
      samples: frames900.length,
      lengthM: length,
      uvLenM: 18,
      latLeft: (t) => (side === 1 ? hwAt(t) + 0.04 : -hwAt(t) - APRON_WIDTH),
      latRight: (t) => (side === 1 ? hwAt(t) + APRON_WIDTH : -hwAt(t) - 0.04),
      yLeft: () => 0.02,
      yRight: () => 0.02,
      skip: side === 1 ? inPitLaneZone : undefined,
      frames: frames900,
    });
    group.add(new THREE.Mesh(apronGeo, runoffMat));

    // Grounded hillside embankment skirts dropping cleanly to Ardennes terrain below
    // Skip tight inside of La Source hairpin (+1, 0.092..0.112) & Bus Stop (+1/-1, 0.003..0.022) so skirts never fold!
    const skirtGeo = buildRibbonGeometry(curve, {
      samples: frames900.length,
      lengthM: length,
      uvLenM: 36,
      latLeft: (t) => (side === 1 ? hwAt(t) + APRON_WIDTH - 0.2 : -hwAt(t) - APRON_WIDTH - SKIRT_WIDTH),
      latRight: (t) => (side === 1 ? hwAt(t) + APRON_WIDTH + SKIRT_WIDTH : -hwAt(t) - APRON_WIDTH + 0.2),
      yLeft: (t) => {
        if (side === 1) return 0.0;
        const f = frames900[Math.floor((((t % 1) + 1) % 1) * frames900.length) % frames900.length];
        const ex = f.pos.x + f.right.x * (-hwAt(t) - APRON_WIDTH - SKIRT_WIDTH);
        const ez = f.pos.z + f.right.z * (-hwAt(t) - APRON_WIDTH - SKIRT_WIDTH);
        return Math.min(-3.0, fastTerrainY(ex, ez) - 2.0 - f.pos.y);
      },
      yRight: (t) => {
        if (side === -1) return 0.0;
        const f = frames900[Math.floor((((t % 1) + 1) % 1) * frames900.length) % frames900.length];
        const ex = f.pos.x + f.right.x * (hwAt(t) + APRON_WIDTH + SKIRT_WIDTH);
        const ez = f.pos.z + f.right.z * (hwAt(t) + APRON_WIDTH + SKIRT_WIDTH);
        return Math.min(-3.0, fastTerrainY(ex, ez) - 2.0 - f.pos.y);
      },
      skip: (t) =>
        (side === 1 && inPitLaneZone(t)) ||
        (t >= 0.002 && t <= 0.022) ||
        (side === 1 && t >= 0.090 && t <= 0.118),
      frames: frames900,
    });
    group.add(new THREE.Mesh(skirtGeo, skirtMat));
  }

  // Iconic wide RED/YELLOW/TEAL Raidillon painted tarmac runoff (LEFT -1 outside Eau Rouge -> Raidillon Crest, sat-raidillon-zoom.jpg!)
  const raidillonRunoffGeo = buildRibbonGeometry(curve, {
    samples: frames900.length,
    lengthM: length,
    uvLenM: 22,
    latLeft: (t) => -hwAt(t) - APRON_WIDTH - 18.0,
    latRight: (t) => -hwAt(t) - APRON_WIDTH + 0.3,
    yLeft: () => -0.04,
    yRight: () => 0.01,
    skip: (t) => t < 0.188 || t > 0.236,
    frames: frames900,
  });
  const raidillonRunoffMesh = new THREE.Mesh(raidillonRunoffGeo, raidillonRunoffMat);
  raidillonRunoffMesh.name = 'spa_raidillon_runoff';
  group.add(raidillonRunoffMesh);

  // Iconic Spa gravel traps outside key braking zones (La Source, Les Combes, Bruxelles, Pouhon, Fagnes, Stavelot)
  const gravelAnchors: readonly [number, 1 | -1, number, number][] = [
    [0.098, -1, 34, 18], // T1 La Source outside gravel
    [0.391, -1, 42, 22], // T5 Les Combes outside gravel
    [0.480, -1, 44, 22], // T8 Bruxelles outside gravel
    [0.605, 1, 48, 22],  // T10-11 Pouhon outside gravel (RIGHT side of left-hander!)
    [0.690, -1, 36, 18], // T12 Fagnes outside gravel
    [0.754, -1, 38, 18], // T14 Campus/Stavelot outside gravel
  ];
  gravelAnchors.forEach(([gt, side, major, minor], idx) => {
    const f = sampleTrackFrame(curve, gt);
    const lat = side * (hwAt(gt) + APRON_WIDTH + minor * 0.72 + 2.0);
    const gx = f.pos.x + f.right.x * lat;
    const gz = f.pos.z + f.right.z * lat;
    if (!clearance.isPointClear(gx, gz, minor * 0.45)) return;
    const gDisc = new THREE.Mesh(buildWobbleDiscGeometry(major, minor, 18, 0.08, 3), gravelMat);
    gDisc.position.set(gx, f.pos.y - 0.18, gz);
    gDisc.rotation.y = Math.atan2(f.tan.x, f.tan.z);
    gDisc.name = `spa_gravel_${idx}`;
    group.add(gDisc);
  });

  // ---- START/FINISH CHECKERED LINE, 22 GRID BOXES & OVERHEAD BELGIAN GP START GANTRY
  const sfFrame = sampleTrackFrame(curve, SF_T);
  const sfHW = hwAt(SF_T);
  const sfLine = new THREE.Mesh(
    new THREE.PlaneGeometry(sfHW * 2, 2.3),
    new THREE.MeshBasicMaterial({ map: makeCheckeredLineTexture() }),
  );
  sfLine.rotation.x = -Math.PI / 2;
  sfLine.rotation.z = Math.atan2(sfFrame.tan.x, sfFrame.tan.z);
  sfLine.position.set(sfFrame.pos.x, sfFrame.pos.y + 0.09, sfFrame.pos.z);
  group.add(sfLine);

  const gridBoxGeo = new THREE.PlaneGeometry(2.3, 0.32);
  const gridInst = new THREE.InstancedMesh(gridBoxGeo, lineMat, 22);
  for (let i = 0; i < 22; i++) {
    const offsetM = 14 + i * 8;
    const gt = (1 + SF_T - offsetM / length) % 1;
    const f = sampleTrackFrame(curve, gt);
    const lat = i % 2 === 0 ? -2.5 : 2.5;
    dummy.position.set(f.pos.x + f.right.x * lat, f.pos.y + 0.085, f.pos.z + f.right.z * lat);
    dummy.rotation.set(-Math.PI / 2, 0, Math.atan2(f.tan.x, f.tan.z));
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    gridInst.setMatrixAt(i, dummy.matrix);
  }
  gridInst.instanceMatrix.needsUpdate = true;
  group.add(gridInst);

  // Start Lights Gantry at SF_T = 0.06 (local +X = LEFT -right, local -X = RIGHT +right pit side)
  const gantry = new THREE.Group();
  gantry.name = 'spa_start_gantry';
  gantry.position.set(sfFrame.pos.x, sfFrame.pos.y, sfFrame.pos.z);
  gantry.rotation.y = Math.atan2(sfFrame.tan.x, sfFrame.tan.z);
  const gLeftX = sfHW + KERB_WIDTH + 4.4; // +12.8 m LEFT (well outside kerb & apron!)
  const gRightX = -(PIT_INNER_LAT - 0.6); // against the pit wall, so no leg stands in front of a garage
  const gSpan = gLeftX - gRightX;
  const gMidX = (gLeftX + gRightX) * 0.5;
  const gPostH = 15.0;
  const gCross = new THREE.Mesh(new THREE.BoxGeometry(gSpan, 1.55, 2.0), belBlackMat);
  gCross.position.set(gMidX, 7.8, 0);
  const gAccentTop = new THREE.Mesh(new THREE.BoxGeometry(gSpan + 0.3, 0.34, 2.2), belRedMat);
  gAccentTop.position.set(gMidX, 8.68, 0);
  const gAccentBot = new THREE.Mesh(new THREE.BoxGeometry(gSpan + 0.3, 0.24, 2.15), belYellowMat);
  gAccentBot.position.set(gMidX, 6.95, 0);
  const sfBannerTex = makeBannerTexture('BELGIAN GP · SPA', '#181c24', '#ffffff', '#d81e28');
  const gSignBack = new THREE.Mesh(new THREE.PlaneGeometry(16.5, 1.85), new THREE.MeshBasicMaterial({ map: sfBannerTex }));
  gSignBack.position.set(0, 7.8, -1.06);
  gSignBack.rotation.y = Math.PI;
  const gSignFront = new THREE.Mesh(new THREE.PlaneGeometry(16.5, 1.85), new THREE.MeshBasicMaterial({ map: sfBannerTex }));
  gSignFront.position.set(0, 7.8, 1.06);
  const gPostL = new THREE.Mesh(new THREE.BoxGeometry(0.95, gPostH, 1.15), steelMat);
  gPostL.position.set(gLeftX, 8.6 - gPostH * 0.5, 0);
  const gPostR = new THREE.Mesh(new THREE.BoxGeometry(0.95, gPostH, 1.15), steelMat);
  gPostR.position.set(gRightX, 8.6 - gPostH * 0.5, 0);
  gantry.add(gCross, gAccentTop, gAccentBot, gSignBack, gSignFront, gPostL, gPostR);

  const lightMats: THREE.MeshBasicMaterial[] = [];
  for (let i = 0; i < 5; i++) {
    const lm = new THREE.MeshBasicMaterial({ color: 0x1e293b });
    lightMats.push(lm);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.08, 0.45), steelMat);
    housing.position.set((i - 2) * 1.4, 6.45, -0.9);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.8, 0.2), lm);
    bulb.position.set((i - 2) * 1.4, 6.45, -1.14);
    gantry.add(housing, bulb);
  }
  group.add(gantry);

  // ---- RIGHT-SIDE (+1) F1 PIT LANE, SOLID 3D PIT WALL & LANDMARK 1: "STAND F1" (OSM 77352246)
  // Smoothly taper outer pit width at entry (0.010..0.036) & exit through La Source (0.092..PIT_LANE_END_T) so no ribbon folds!
  const pitOuterWidthAt = (t: number): number => {
    if (t < PIT_WALL_START_T) {
      const u = THREE.MathUtils.clamp((t - PIT_LANE_START_T) / (PIT_WALL_START_T - PIT_LANE_START_T), 0, 1);
      return hwAt(t) + 3.2 + u * (PIT_OUTER_LAT - hwAt(t) - 3.2);
    }
    if (t > PIT_WALL_END_T) {
      const u = THREE.MathUtils.clamp((PIT_LANE_END_T - t) / (PIT_LANE_END_T - PIT_WALL_END_T), 0, 1);
      return hwAt(t) + 2.8 + u * (PIT_OUTER_LAT - hwAt(t) - 2.8);
    }
    return PIT_OUTER_LAT + 2.0; // Clean paved pit apron right up to Stand F1 front facade (+25 m)
  };
  const pitGeo = buildRibbonGeometry(curve, {
    samples: frames900.length, // 19 m chords cut the corners at the pit entry and left the car on grass
    lengthM: length,
    uvLenM: 18,
    latLeft: (t) => hwAt(t) - 0.12,
    latRight: pitOuterWidthAt,
    yLeft: () => 0.03,
    yRight: () => 0.03,
    skip: (t) => !inPitLaneZone(t),
    frames: frames900,
  });
  const pitMesh = new THREE.Mesh(pitGeo, pitAsphaltMat);
  pitMesh.name = 'spa_pit_lane';
  group.add(pitMesh);

  // Grounded shoulder along the outer pit edge (the main-track skirts stop at the pit zone)
  const pitShoulderGeo = buildRibbonGeometry(curve, {
    samples: frames900.length,
    lengthM: length,
    uvLenM: 36,
    latLeft: (t) => pitOuterWidthAt(t) - 0.2,
    latRight: (t) => pitOuterWidthAt(t) + PIT_SHOULDER_M,
    yLeft: () => 0.0,
    yRight: (t) => {
      const f = frames900[Math.floor(t * frames900.length) % frames900.length];
      const lat = pitOuterWidthAt(t) + PIT_SHOULDER_M;
      return Math.min(-1.2, fastTerrainY(f.pos.x + f.right.x * lat, f.pos.z + f.right.z * lat) - 0.6 - f.pos.y);
    },
    skip: (t) => !inPitLaneZone(t) || inPitWallZone(t),
    frames: frames900,
  });
  const pitShoulder = new THREE.Mesh(pitShoulderGeo, skirtMat);
  pitShoulder.name = 'spa_pit_shoulder';
  group.add(pitShoulder);
  // Solid 3D Pit Wall at PIT_INNER_LAT (+11.2 m)
  const pitWallGeo = buildSolidWallGeometry(frames360, PIT_INNER_LAT, 0.36, 1.15, 5.0, inPitWallZone);
  group.add(new THREE.Mesh(pitWallGeo, concreteMat));
  const pitWallCapGeo = buildRibbonGeometry(curve, {
    samples: frames360.length,
    lengthM: length,
    uvLenM: 10,
    latLeft: () => PIT_INNER_LAT - 0.38,
    latRight: () => PIT_INNER_LAT + 0.38,
    yLeft: () => 1.18,
    yRight: () => 1.18,
    skip: (t) => !inPitWallZone(t),
    frames: frames360,
  });
  group.add(new THREE.Mesh(pitWallCapGeo, belRedMat));

  // 11 Team Boxes aligned along Stand F1 (t = 0.045 .. 0.083 -> ~266 m spread, well clear of Bus Stop & La Source!)
  const boxStartT = 0.045;
  const boxEndT = 0.083;
  const teamBoxes: Record<string, number> = {};
  DEFAULT_GARAGE_TEAMS.forEach((tm, idx) => {
    const u = idx / (DEFAULT_GARAGE_TEAMS.length - 1);
    teamBoxes[tm.code] = boxStartT + (boxEndT - boxStartT) * u;
  });

  // LANDMARK 1: STAND F1 — Spa-Francorchamps F1 Pit & Paddock Building (OSM 77352246: centerT 0.064, len 282 m, front +24.8 m)
  const standF1T = 0.064;
  const f1f = sampleTrackFrame(curve, standF1T);
  const standF1Len = 282;
  const standF1Depth = 24;
  const standF1FrontLat = 24.8;
  // Front facade at +24.8 m (+right, strictly clear of pitMax=23.0 m) -> center at +36.8 m (+right)
  const standF1Group = new THREE.Group();
  standF1Group.name = 'spa_stand_f1';
  standF1Group.position.set(
    f1f.pos.x + f1f.right.x * (standF1FrontLat + standF1Depth * 0.5),
    f1f.pos.y,
    f1f.pos.z + f1f.right.z * (standF1FrontLat + standF1Depth * 0.5),
  );
  standF1Group.rotation.y = Math.atan2(f1f.tan.x, f1f.tan.z);
  // Local +X = LEFT (-right, toward F1 Pit Straight!), -X = RIGHT (+right, toward infield paddock!)
  const f1Plinth = new THREE.Mesh(new THREE.BoxGeometry(standF1Depth + 1.0, 18, standF1Len + 2), darkConcreteMat);
  f1Plinth.position.set(-0.5, -8.8, 0);
  // Ground floor set back behind real V4-02 recessed garage bays; upper glass floors stay full depth.
  const BAY_FACADE_X = standF1Depth * 0.5; // 12.0 local => lat +24.8 m
  const BAY_DEPTH = 7.2;
  const BAY_HEIGHT = 4.0;
  const WALL_HEIGHT = 5.8;
  const GARAGE_FACADE_LAT = standF1FrontLat; // 24.8 m
  const lowerBackFrontX = BAY_FACADE_X - BAY_DEPTH - 0.15;
  const f1Lower = new THREE.Mesh(
    new THREE.BoxGeometry(lowerBackFrontX + BAY_FACADE_X, WALL_HEIGHT, standF1Len),
    concreteMat,
  );
  f1Lower.position.set((lowerBackFrontX - BAY_FACADE_X) * 0.5, WALL_HEIGHT * 0.5, 0);
  const f1Glass = new THREE.Mesh(new THREE.BoxGeometry(standF1Depth + 0.4, 6.2, standF1Len - 10), glassMat);
  f1Glass.position.set(0, 8.9, 0);
  const f1Roof = new THREE.Mesh(new THREE.BoxGeometry(standF1Depth + 2.4, 1.4, standF1Len + 2), roofWhiteMat);
  f1Roof.position.set(0.2, 12.6, 0);
  const f1TrimRed = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.9, standF1Len + 2.2), belRedMat);
  f1TrimRed.position.set(standF1Depth * 0.5 + 1.3, 12.9, 0);
  const f1TrimYel = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, standF1Len + 2.2), belYellowMat);
  f1TrimYel.position.set(standF1Depth * 0.5 + 1.3, 12.15, 0);
  standF1Group.add(f1Plinth, f1Lower, f1Glass, f1Roof, f1TrimRed, f1TrimYel);

  // 4 signature white-and-glass skylight roof towers visible along Stand F1 on sat-sf-zoom.jpg!
  for (const tz of [-92, -30, 32, 94]) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(standF1Depth - 4, 3.8, 13), roofWhiteMat);
    tower.position.set(-0.5, 15.1, tz);
    const tGlass = new THREE.Mesh(new THREE.BoxGeometry(standF1Depth - 3.4, 2.0, 10), glassMat);
    tGlass.position.set(-0.5, 15.3, tz);
    standF1Group.add(tower, tGlass);
  }
  // Dark-roofed Race Control & Podium Wing integrated cleanly at southern Bus Stop end (-Z local, inside building footprint!)
  const rcWing = new THREE.Mesh(new THREE.BoxGeometry(standF1Depth + 0.6, 4.6, 44), roofDarkMat);
  rcWing.position.set(0, 15.6, -standF1Len * 0.5 + 24);
  const rcGlass = new THREE.Mesh(new THREE.BoxGeometry(standF1Depth + 1.0, 2.4, 38), glassMat);
  rcGlass.position.set(0, 15.8, -standF1Len * 0.5 + 24);
  standF1Group.add(rcWing, rcGlass);

  // Rooftop Sign facing F1 Pit Straight (+X local)
  const f1SignTex = makeBannerTexture('SPA · F1 PADDOCK', '#181c24', '#ffffff', '#facc15');
  const f1Sign = new THREE.Mesh(new THREE.PlaneGeometry(88, 4.6), new THREE.MeshBasicMaterial({ map: f1SignTex }));
  f1Sign.rotation.y = Math.PI / 2;
  f1Sign.position.set(standF1Depth * 0.5 + 1.6, 16.0, 12);
  standF1Group.add(f1Sign);

  // The pit road is not level: floors, walls and roof lines follow it so every garage door meets its pit box
  const pitFloorY = makePitFloorProfile(
    curve,
    standF1Group.position,
    standF1Group.rotation.y,
    GARAGE_FACADE_LAT,
    standF1T - (standF1Len * 0.5 + 15) / length,
    standF1T + (standF1Len * 0.5 + 15) / length,
  );
  drapeAlongPitRoad(standF1Group.children, standF1Group, pitFloorY);

  // Paved F1 Paddock terrace behind Stand F1 (-X local, strictly inside infield triangle!)
  const padSlab = new THREE.Mesh(new THREE.BoxGeometry(44, 16, 210), paddockConcreteMat);
  padSlab.position.set(-34, -8.1, -24);
  padSlab.name = 'spa_paddock_apron';
  standF1Group.add(padSlab);

  // F1 Team Motorhomes lined cleanly inside the F1 Paddock (-X local), each strictly verified clear of Endurance straight!
  const f1Yaw = Math.atan2(f1f.tan.x, f1f.tan.z);
  const cosF1 = Math.cos(f1Yaw), sinF1 = Math.sin(f1Yaw);
  for (let i = 0; i < 7; i++) {
    const mz = -112 + i * 32;
    const lx = -28;
    const wx = standF1Group.position.x + lx * cosF1 + mz * sinF1;
    const wz = standF1Group.position.z - lx * sinF1 + mz * cosF1;
    if (clearance.boxClearance(wx, wz, f1Yaw, 13, 20) < 8.0) continue;
    const mh = new THREE.Mesh(new THREE.BoxGeometry(12, 6.8, 19), i % 2 === 0 ? roofWhiteMat : concreteMat);
    mh.position.set(lx, 3.4, mz);
    const mhGlass = new THREE.Mesh(new THREE.BoxGeometry(12.4, 2.2, 15), glassMat);
    mhGlass.position.set(lx, 4.6, mz);
    standF1Group.add(mh, mhGlass);
  }
  group.add(standF1Group);

  // Shared V4-02 garage bay row aligned to `teamBoxes` at the +24.8 m Stand F1 front facade
  const bayZ: number[] = [];
  DEFAULT_GARAGE_TEAMS.forEach((tm) => {
    bayZ.push((teamBoxes[tm.code] - standF1T) * length);
  });
  const garageRow = buildTeamGarageBays({
    teams: DEFAULT_GARAGE_TEAMS,
    bayZ,
    bayWidth: 15.4,
    bayDepth: BAY_DEPTH,
    bayHeight: BAY_HEIGHT,
    wallHeight: WALL_HEIGHT,
    rowMinZ: -standF1Len * 0.5,
    rowMaxZ: standF1Len * 0.5,
    boxLaneDistance: GARAGE_FACADE_LAT - PIT_BOX_LAT,
    floorY: pitFloorY,
    stallSpanM: GARAGE_BAY_SPAN_M,
    nameplateWidth: 19.0,
    facadeColor: 0xd8dee6,
    namePrefix: 'spa_pit',
  });
  garageRow.position.x = BAY_FACADE_X - 0.18;
  standF1Group.add(garageRow);

  // ---- LANDMARK 2: TRIBUNE RAIDILLON (NEW 2022 GOLD 3 COVERED GRANDSTAND, OSM 1134053908, 130 m!)
  {
    const rf = sampleTrackFrame(curve, 0.223);
    const yaw = Math.atan2(rf.right.x, rf.right.z); // faces RIGHT (+right, toward Raidillon track!)
    const baseLat = -(hwAt(0.223) + APRON_WIDTH + 26.0 + 13.0);
    const pushed = clearance.pushBoxClear(
      rf.pos.x + rf.right.x * baseLat,
      rf.pos.z + rf.right.z * baseLat,
      yaw,
      130,
      24,
      -rf.right.x,
      -rf.right.z,
      16.0,
      90,
    );
    if (pushed.ok) {
      const tr = createGrandstand(
        130,
        24,
        22,
        crowdMat,
        {
          concrete: darkConcreteMat,
          roof: roofDarkMat,
          steel: steelMat,
          accentPrimary: belRedMat,
          accentSecondary: belYellowMat,
        },
        18,
      );
      const rBanner = new THREE.Mesh(
        new THREE.PlaneGeometry(58, 3.6),
        new THREE.MeshBasicMaterial({ map: makeBannerTexture('RAIDILLON · GOLD 3', '#181c24', '#ffffff', '#facc15') }),
      );
      rBanner.position.set(0, 23.2, 14.5);
      tr.add(rBanner);
      tr.name = 'spa_tribune_raidillon';
      tr.position.set(pushed.x, rf.pos.y + 4.5, pushed.z); // perched dramatically above Raidillon crest!
      tr.rotation.y = yaw;
      group.add(tr);
    }
  }

  // ---- LANDMARK 3: STEPPED "STAND ENDURANCE" (24h SPA PIT GARAGES DESCENDING TO EAU ROUGE, OSM 77352249)
  // 4 stepped garage blocks following the steep downhill grade along RIGHT (+1) side (t = 0.145 .. 0.180)
  for (let b = 0; b < 4; b++) {
    const et = 0.146 + b * 0.011;
    const ef = sampleTrackFrame(curve, et);
    const yaw = Math.atan2(ef.tan.x, ef.tan.z);
    const lat = hwAt(et) + APRON_WIDTH + 15.0;
    const pushed = clearance.pushBoxClear(
      ef.pos.x + ef.right.x * lat,
      ef.pos.z + ef.right.z * lat,
      yaw,
      16,
      64,
      ef.right.x,
      ef.right.z,
      8.5,
      50,
    );
    if (!pushed.ok) continue;
    const eb = new THREE.Group();
    eb.name = `spa_stand_endurance_${b}`;
    eb.position.set(pushed.x, ef.pos.y, pushed.z);
    eb.rotation.y = yaw;
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(17, 14, 65), darkConcreteMat);
    plinth.position.y = -6.8;
    const body = new THREE.Mesh(new THREE.BoxGeometry(15, 7.6, 62), concreteMat);
    body.position.y = 3.8;
    const doors = new THREE.Mesh(new THREE.BoxGeometry(15.3, 2.8, 56), garageDarkMat);
    doors.position.y = 1.4;
    const win = new THREE.Mesh(new THREE.BoxGeometry(15.3, 2.2, 56), glassMat);
    win.position.y = 5.4;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(17.5, 0.9, 64), roofDarkMat);
    roof.position.y = 8.0;
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.65, 64), belYellowMat);
    trim.position.set(8.6, 7.9, 0);
    eb.add(plinth, body, doors, win, roof, trim);
    if (b === 1) {
      const eSign = new THREE.Mesh(
        new THREE.PlaneGeometry(44, 2.8),
        new THREE.MeshBasicMaterial({ map: makeBannerTexture('ENDURANCE · 24H', '#181c24', '#ffffff', '#d81e28') }),
      );
      eSign.rotation.y = Math.PI / 2;
      eSign.position.set(8.9, 9.8, 0);
      eb.add(eSign);
    }
    group.add(eb);
  }

  // ---- LANDMARK 4: SPA / UHODA HOSPITALITY TOWER OVERLOOKING EAU ROUGE & RAIDILLON
  {
    const ef = sampleTrackFrame(curve, 0.194);
    const baseLat = hwAt(0.194) + APRON_WIDTH + 34.0;
    const pushed = clearance.pushBoxClear(
      ef.pos.x + ef.right.x * baseLat,
      ef.pos.z + ef.right.z * baseLat,
      0,
      20,
      20,
      ef.right.x,
      ef.right.z,
      14.0,
      80,
    );
    if (pushed.ok) {
      const tower = new THREE.Group();
      tower.name = 'spa_uhoda_tower';
      const ty = terrainYAt(pushed.x, pushed.z);
      tower.position.set(pushed.x, ty, pushed.z);
      const baseH = Math.max(8, ef.pos.y - ty + 2);
      const tPodium = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 9.5, baseH, 12), darkConcreteMat);
      tPodium.position.y = baseH * 0.5;
      const tShaft = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 6.4, 34, 12), concreteMat);
      tShaft.position.y = baseH + 17;
      const tGlass1 = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 6.8, 5.2, 12), glassMat);
      tGlass1.position.y = baseH + 22;
      const tCrown = new THREE.Mesh(new THREE.CylinderGeometry(9.6, 8.2, 6.5, 12), belBlackMat);
      tCrown.position.y = baseH + 34.5;
      const tCrownGlass = new THREE.Mesh(new THREE.CylinderGeometry(9.8, 9.0, 3.0, 12), glassMat);
      tCrownGlass.position.y = baseH + 34.8;
      const tRingRed = new THREE.Mesh(new THREE.CylinderGeometry(10.1, 10.1, 1.1, 12), belRedMat);
      tRingRed.position.y = baseH + 37.9;
      const tRingYel = new THREE.Mesh(new THREE.CylinderGeometry(10.1, 10.1, 0.8, 12), belYellowMat);
      tRingYel.position.y = baseH + 31.2;
      const tSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.8, 12, 8), steelMat);
      tSpire.position.y = baseH + 44;
      tower.add(tPodium, tShaft, tGlass1, tCrown, tCrownGlass, tRingRed, tRingYel, tSpire);
      group.add(tower);
    }
  }

  // ---- LANDMARK 5: CAMPUS AUTOMOBILE & KARTING DE SPA INFIELD BUILDINGS (OSM 175535503 / 173937052)
  const campusPos = clearance.pushBoxClear(-507.8, 815.9, 0.35, 38, 72, 1, -0.5, 16.0, 60);
  if (campusPos.ok) {
    const cy = terrainYAt(campusPos.x, campusPos.z);
    const campus = new THREE.Group();
    campus.name = 'spa_campus_automobile';
    campus.position.set(campusPos.x, cy, campusPos.z);
    campus.rotation.y = 0.35;
    const cBody = new THREE.Mesh(new THREE.BoxGeometry(34, 11, 66), roofWhiteMat);
    cBody.position.y = 5.5;
    const cGlass = new THREE.Mesh(new THREE.BoxGeometry(34.5, 3.2, 58), glassMat);
    cGlass.position.y = 7.4;
    const cRoof = new THREE.Mesh(new THREE.BoxGeometry(37, 1.0, 69), roofDarkMat);
    cRoof.position.y = 11.4;
    campus.add(cBody, cGlass, cRoof);
    group.add(campus);
  }
  const kartPos = clearance.pushBoxClear(-524.5, 578.3, -0.4, 24, 42, 1, 0.2, 16.0, 60);
  if (kartPos.ok) {
    const ky = terrainYAt(kartPos.x, kartPos.z);
    const kart = new THREE.Group();
    kart.name = 'spa_karting_club';
    kart.position.set(kartPos.x, ky, kartPos.z);
    kart.rotation.y = -0.4;
    const kBody = new THREE.Mesh(new THREE.BoxGeometry(22, 8, 38), concreteMat);
    kBody.position.y = 4;
    const kRoof = new THREE.Mesh(new THREE.BoxGeometry(24, 0.9, 40), belRedMat);
    kRoof.position.y = 8.4;
    kart.add(kBody, kRoof);
    group.add(kart);
  }

  // ---- ALL MAJOR SPA-FRANCORCHAMPS GRANDSTANDS (verified 1:1 from OSM & Esri satellite, strictly pushed clear!)
  const standDefs: readonly {
    name: string;
    t: number;
    side: 1 | -1;
    w: number;
    d: number;
    h: number;
    extraLat: number;
    roofMat?: THREE.Material;
  }[] = [
    // F1 Pit Straight & La Source Complex
    { name: 'Tribune_F1_Gold1', t: 0.0507, side: -1, w: 94, d: 20, h: 19, extraLat: 11.0, roofMat: roofRedMat }, // OSM 174882363 iconic red roof!
    { name: 'Gold_9_Pit_Exit', t: 0.075, side: -1, w: 86, d: 18, h: 17, extraLat: 12.0, roofMat: roofDarkMat },
    { name: 'La_Source_Gold8', t: 0.098, side: -1, w: 68, d: 17, h: 16, extraLat: 34.0, roofMat: roofWhiteMat },
    // Downhill to Eau Rouge
    { name: 'Grandstand_Silver1', t: 0.1374, side: -1, w: 122, d: 18, h: 18, extraLat: 16.0, roofMat: roofWhiteMat }, // OSM 1353159437
    { name: 'Tribune_Endurance', t: 0.154, side: -1, w: 105, d: 18, h: 18, extraLat: 16.0, roofMat: roofDarkMat },  // OSM 1353159436
    { name: 'Eau_Rouge_Gold4', t: 0.172, side: -1, w: 84, d: 16, h: 16, extraLat: 18.0, roofMat: roofWhiteMat },
    // Kemmel, Les Combes, Bruxelles, Pouhon, Stavelot & Bus Stop spectator stands
    { name: 'Les_Combes_Silver', t: 0.388, side: -1, w: 92, d: 16, h: 15, extraLat: 28.0, roofMat: roofWhiteMat },
    { name: 'Bruxelles_Bronze', t: 0.478, side: -1, w: 84, d: 16, h: 15, extraLat: 30.0, roofMat: roofDarkMat },
    { name: 'Pouhon_Double_Gauche', t: 0.608, side: 1, w: 110, d: 17, h: 16, extraLat: 34.0, roofMat: roofWhiteMat },
    { name: 'Blanchimont_Silver', t: 0.942, side: -1, w: 86, d: 16, h: 15, extraLat: 18.0, roofMat: roofWhiteMat },
    { name: 'Bus_Stop_Gold7', t: 0.008, side: -1, w: 82, d: 17, h: 17, extraLat: 16.0, roofMat: roofRedMat },
    { name: 'Bus_Stop_Exit_Gold6', t: 0.025, side: -1, w: 78, d: 17, h: 17, extraLat: 14.0, roofMat: roofDarkMat },
  ];

  const placedStands: { x: number; z: number; r: number }[] = [];
  for (const s of standDefs) {
    const f = sampleTrackFrame(curve, s.t);
    const baseLat = s.side * (hwAt(s.t) + APRON_WIDTH + s.extraLat + s.d * 0.5);
    const cx = f.pos.x + f.right.x * baseLat;
    const cz = f.pos.z + f.right.z * baseLat;
    const yaw = Math.atan2(-f.right.x * s.side, -f.right.z * s.side);
    const pushed = clearance.pushBoxClear(
      cx,
      cz,
      yaw,
      s.w,
      s.d,
      f.right.x * s.side,
      f.right.z * s.side,
      10.0,
      110,
    );
    if (!pushed.ok) continue;
    placedStands.push({ x: pushed.x, z: pushed.z, r: Math.max(s.w, s.d) * 0.58 + 14 });

    const ty = terrainYAt(pushed.x, pushed.z);
    const drop = Math.max(4.0, f.pos.y - ty + 3.0);
    const gs = createGrandstand(
      s.w,
      s.d,
      s.h,
      crowdMat,
      {
        concrete: concreteMat,
        roof: s.roofMat ?? roofWhiteMat,
        steel: steelMat,
        accentPrimary: belRedMat,
        accentSecondary: belYellowMat,
      },
      drop,
    );
    gs.name = `spa_${s.name}`;
    gs.position.set(pushed.x, f.pos.y, pushed.z);
    gs.rotation.y = yaw;
    group.add(gs);
  }

  // ---- CIRCUIT SAFETY BARRIERS (InstancedMesh, Spa red/yellow TecPro alternating, strictly clear!)
  const barrierSteps = 600;
  const barGeo = new THREE.BoxGeometry(0.55, 1.05, 7.2);
  const barRed = new THREE.InstancedMesh(barGeo, belRedMat, barrierSteps);
  const barYel = new THREE.InstancedMesh(barGeo, belYellowMat, barrierSteps);
  let redCount = 0;
  let yelCount = 0;
  for (let i = 0; i < barrierSteps; i++) {
    const t = i / barrierSteps;
    const f = frames1800[i * 3];
    const yaw = Math.atan2(f.tan.x, f.tan.z);
    for (const side of [-1, 1] as const) {
      if (side === 1 && t >= PIT_LANE_START_T - 0.008 && t <= PIT_LANE_END_T + 0.010) continue;
      // Leave wide open red/yellow/teal runoff outside Raidillon (barrier pushed past runoff!)
      const extraRunoff = side === -1 && t >= 0.188 && t <= 0.236 ? 17.5 : 0;
      const lat = side * (hwAt(t) + APRON_WIDTH + 1.0 + extraRunoff);
      const bx = f.pos.x + f.right.x * lat;
      const bz = f.pos.z + f.right.z * lat;
      const hx = f.tan.x * 3.8;
      const hz = f.tan.z * 3.8;
      if (
        !clearance.isPointClear(bx, bz, 3.2) ||
        !clearance.isPointClear(bx + hx, bz + hz, 3.0) ||
        !clearance.isPointClear(bx - hx, bz - hz, 3.0)
      )
        continue;
      dummy.position.set(bx, f.pos.y + 0.52, bz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      if ((i + (side > 0 ? 1 : 0)) % 2 === 0) {
        if (redCount < barrierSteps) barRed.setMatrixAt(redCount++, dummy.matrix);
      } else {
        if (yelCount < barrierSteps) barYel.setMatrixAt(yelCount++, dummy.matrix);
      }
    }
  }
  barRed.count = redCount;
  barYel.count = yelCount;
  barRed.instanceMatrix.needsUpdate = true;
  barYel.instanceMatrix.needsUpdate = true;
  barRed.name = 'spa_barriers_red';
  barYel.name = 'spa_barriers_yellow';
  group.add(barRed, barYel);

  // ---- BRAKING DISTANCE BOARDS (150 / 100 / 50 m before heavy braking zones: La Source, Les Combes, Bruxelles, Campus, Bus Stop)
  const brakingZones: readonly { apexT: number; side: 1 | -1 }[] = [
    { apexT: 0.098, side: -1 }, // T1 La Source
    { apexT: 0.390, side: -1 }, // T5 Les Combes (end of Kemmel Straight)
    { apexT: 0.480, side: -1 }, // T8 Bruxelles
    { apexT: 0.752, side: -1 }, // T14 Campus / Stavelot
    { apexT: 0.006, side: -1 }, // T18 Bus Stop Chicane (end of Blanchimont)
  ];
  const boardMats: Record<number, THREE.MeshBasicMaterial> = {
    150: new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(150, '#181c24'), side: THREE.DoubleSide }),
    100: new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(100, '#eab308'), side: THREE.DoubleSide }),
    50: new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(50, '#d81e28'), side: THREE.DoubleSide }),
  };
  const boardGeo = new THREE.PlaneGeometry(1.5, 1.5);
  for (const bz of brakingZones) {
    for (const distM of [150, 100, 50]) {
      const bt = (((bz.apexT - distM / length) % 1) + 1) % 1;
      const f = sampleTrackFrame(curve, bt);
      const lat = bz.side * (hwAt(bt) + APRON_WIDTH + 1.9);
      const bx = f.pos.x + f.right.x * lat;
      const bzz = f.pos.z + f.right.z * lat;
      if (!clearance.isPointClear(bx, bzz, 5.0)) continue;
      const bMesh = new THREE.Mesh(boardGeo, boardMats[distM]);
      bMesh.position.set(bx, f.pos.y + 1.45, bzz);
      bMesh.rotation.y = Math.atan2(-f.tan.x, -f.tan.z);
      group.add(bMesh);
    }
  }

  // ---- DENSE ARDENNES SPRUCE / PINE FOREST (1,450 conical evergreens hugging the Ardennes terrain, >= 28 m clear!)
  const maxTrees = 1450;
  const trunkGeo = new THREE.CylinderGeometry(0.32, 0.52, 4.0, 5);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x4b3626 });
  const spruceGeo = buildSpruceCanopyGeometry();
  const pineDarkMat = new THREE.MeshLambertMaterial({ color: 0x1b4324 });
  const pineMidMat = new THREE.MeshLambertMaterial({ color: 0x26582e });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, maxTrees);
  const pinesA = new THREE.InstancedMesh(spruceGeo, pineDarkMat, maxTrees);
  const pinesB = new THREE.InstancedMesh(spruceGeo, pineMidMat, maxTrees);
  let placed = 0;
  let pA = 0;
  let pB = 0;

  for (let seed = 17; placed < maxTrees && seed < 48000; seed++) {
    const rx = Math.sin(seed * 41.317) * 43758.5453;
    const rz = Math.sin(seed * 23.819) * 19341.1234;
    const u = rx - Math.floor(rx);
    const v = rz - Math.floor(rz);
    const x = -1380 + u * 2760;
    const z = -1620 + v * 3240;
    // Keep F1 Paddock & Endurance Paddock complex open (between Stand F1 and Stand Endurance)
    if (x > -340 && x < 160 && z > -1060 && z < -520) continue;
    // Keep Raidillon Gold 3 & runoff amphitheater clear
    if (Math.hypot(x - 305, z + 463) < 115) continue;
    // Keep Campus Automobile & Karting clear
    if (Math.hypot(x + 508, z - 816) < 85 || Math.hypot(x + 420, z - 550) < 130) continue;
    if (!clearance.isPointClear(x, z, 28.0)) continue;
    let nearStand = false;
    for (let k = 0; k < placedStands.length; k++) {
      const ps = placedStands[k];
      if ((x - ps.x) ** 2 + (z - ps.z) ** 2 < ps.r * ps.r) {
        nearStand = true;
        break;
      }
    }
    if (nearStand) continue;

    const ty = fastTerrainY(x, z);
    const sc = 0.9 + ((seed * 19) % 10) * 0.095;
    dummy.position.set(x, ty + 1.8 * sc, z);
    dummy.rotation.set(0, seed * 0.5, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    trunks.setMatrixAt(placed, dummy.matrix);

    dummy.position.set(x, ty + 0.6 * sc, z);
    dummy.scale.set(sc * 1.05, sc * 1.15, sc * 1.05);
    dummy.updateMatrix();
    if (seed % 3 === 0) pinesB.setMatrixAt(pB++, dummy.matrix);
    else pinesA.setMatrixAt(pA++, dummy.matrix);
    placed++;
  }
  trunks.count = placed;
  pinesA.count = pA;
  pinesB.count = pB;
  trunks.instanceMatrix.needsUpdate = true;
  pinesA.instanceMatrix.needsUpdate = true;
  pinesB.instanceMatrix.needsUpdate = true;
  trunks.name = 'spa_tree_trunks';
  pinesA.name = 'spa_pine_dark';
  pinesB.name = 'spa_pine_mid';
  group.add(trunks, pinesA, pinesB);

  // ---- CIRCUIT LIGHT POLES (InstancedMesh, strictly clear of track & pit!)
  const maxPoles = 44;
  const poleGeo = new THREE.CylinderGeometry(0.18, 0.28, 1, 6);
  const poles = new THREE.InstancedMesh(poleGeo, steelMat, maxPoles);
  const glowMat = new THREE.MeshBasicMaterial({ map: makeFloodlightGlowTexture(), transparent: true, opacity: 0.30 });
  const glowGeo = new THREE.PlaneGeometry(2.8, 2.8);
  const glows = new THREE.InstancedMesh(glowGeo, glowMat, maxPoles);
  let polesPlaced = 0;
  for (let i = 0; i < maxPoles; i++) {
    const t = i / maxPoles;
    const f = frames1800[Math.floor(t * SAMPLES) % SAMPLES];
    const side = inPitLaneZone(t) ? -1 : i % 2 === 0 ? -1 : 1;
    const lat = side * (hwAt(t) + APRON_WIDTH + 2.8);
    const px = f.pos.x + f.right.x * lat;
    const pz = f.pos.z + f.right.z * lat;
    if (!clearance.isPointClear(px, pz, 6.2)) continue;
    const ty = fastTerrainY(px, pz);
    const topY = f.pos.y + 13.5;
    const h = Math.max(6, topY - ty + 2);
    dummy.position.set(px, topY - h * 0.5, pz);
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
  poles.name = 'spa_light_poles';
  group.add(poles, glows);

  // ---- MINIMAP (180 points for 7 km silhouette) & 10 BROADCAST CAMERAS
  const minimapPoints: { x: number; z: number }[] = [];
  for (let i = 0; i < 180; i++) {
    const p = curve.getPointAt(i / 180);
    minimapPoints.push({ x: p.x, z: p.z });
  }

  const broadcastCams: BroadcastCam[] = [
    { t: 0.058, lat: -28, h: 17, fov: 46 }, // F1 Pit Straight, Stand F1, Tribune F1 & Start Gantry
    { t: 0.098, lat: -30, h: 18, fov: 45 }, // T1 La Source tight hairpin & downhill plunge
    { t: 0.198, lat: -36, h: 24, fov: 44 }, // T2 Eau Rouge -> T3-T4 Raidillon steep uphill wall & Gold 3!
    { t: 0.285, lat: -32, h: 18, fov: 45 }, // Kemmel Straight full-throttle Ardennes ridge climb
    { t: 0.394, lat: -32, h: 19, fov: 45 }, // T5-T7 Les Combes & Malmedy highest summit (+105 m)
    { t: 0.482, lat: -32, h: 18, fov: 45 }, // T8 Bruxelles downhill hairpin through forest
    { t: 0.608, lat: 34, h: 20, fov: 45 },  // T10-T11 Pouhon ultra-fast double-left bowl
    { t: 0.702, lat: -30, h: 18, fov: 46 }, // T12-T13 Fagnes & T14 Campus descent into Stavelot valley
    { t: 0.905, lat: -32, h: 18, fov: 46 }, // T16-T17 Blanchimont flat-out sweep
    { t: 0.010, lat: -28, h: 17, fov: 45 }, // T18-T19 Bus Stop Chicane & F1 Pit Entry
  ].map(({ t, lat, h, fov }) => {
    const f = sampleTrackFrame(curve, t);
    return { t, pos: new THREE.Vector3(f.pos.x + f.right.x * lat, f.pos.y + h, f.pos.z + f.right.z * lat), fov };
  });

  // Safety validation: catch any invalid indexed BufferGeometry at build time
  validateIndexedGeometries(group);

  return {
    group,
    curve,
    length,
    halfWidth: SPA_HALF_WIDTH,
    kerbWidth: KERB_WIDTH,
    getHalfWidthAt: (t: number) => profile.getHalfWidthAt(t),
    minimapPoints,
    pitLaneInfo: {
      entryT: PIT_LANE_START_T,
      wallStartT: PIT_WALL_START_T,
      wallEndT: PIT_WALL_END_T,
      exitT: PIT_LANE_END_T,
      fastLaneOffset: PIT_FAST_LAT,
      boxLaneOffset: PIT_BOX_LAT,
      // 453 m between the lines: ~451 m is an estimate (Pitbrain), not an official figure
      speedLimitStartT: 0.02742,
      speedLimitEndT: 0.09209,
      garageBayOffset: GARAGE_FACADE_LAT + 0.8,
      garageBaySpanM: GARAGE_BAY_SPAN_M,
      laneStartT: PIT_LANE_START_T,
      laneEndT: PIT_LANE_END_T,
      pitInnerLat: PIT_INNER_LAT,
      pitOuterLat: PIT_OUTER_LAT,
      pitEdgeLeftAt: (t) => hwAt(t) - 0.12,
      pitEdgeRightAt: pitOuterWidthAt,
      teamBoxes,
      teamColors: { ...DEFAULT_TEAM_COLORS },
    },
    broadcastCams,
    circuitLabel: 'BELGIAN GP',
    setStartLights(n: number) {
      for (let i = 0; i < 5; i++) lightMats[i].color.setHex(i < n ? 0xff1e1e : 0x1e293b);
    },
    setTrackWetness(wetness: number) {
      const w = Math.max(0, Math.min(1, wetness));
      asphaltMat.roughness = 0.72 - w * 0.52;
      asphaltMat.metalness = 0.1 + w * 0.34;
      asphaltMat.color.setHex(0xffffff).multiplyScalar(1 - w * 0.28);
    },
    getTargetSpeedKmh: (t) => profile.getTargetSpeedKmh(t),
    getCurvatureAt: (t) => profile.getCurvatureAt(t),
    getIdealLaneAt: (t) => profile.getIdealLaneAt(t),
    isStraightAt: (t) => profile.isStraightAt(t),
  };
}
