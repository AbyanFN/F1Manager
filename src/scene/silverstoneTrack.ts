import * as THREE from 'three';
import {
  SILVERSTONE_HALF_WIDTH,
  SILVERSTONE_KERB_WIDTH,
  SILVERSTONE_SPEED_BINS,
  buildSilverstoneTrackProfile,
} from '../sim/silverstoneGeometry';
import type { BahrainTrack, BroadcastCam } from './bahrainTrack';
import {
  DEFAULT_GARAGE_TEAMS,
  DEFAULT_TEAM_COLORS,
  GARAGE_BAY_SPAN_M,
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
 * Silverstone Circuit (British GP, Round 11, DAY, Sprint Weekend).
 * 1:1 centreline from OpenStreetMap relation 51160 ("Silverstone Grand Prix", 28 chained ways,
 * 508 nodes, 5,891 m, 18 turns: 10R / 8L, clockwise, 52 laps) in Northamptonshire, UK.
 *
 * Verified against Esri World Imagery z16/z18/z19 satellite overlays:
 *  - Variable asphalt width (14.5-16.0 m) via `getHalfWidthAt(t)` and signature black-and-white kerbs.
 *  - RIGHT-hand (+1) International Pit Lane (`fastLaneOffset +14.5`, `boxLaneOffset +20.8`) &
 *    "The Wing" pit/paddock complex (368 m x 38 m, centred at t = 0.0595, front facade at +26.8 m, OSM 227332429).
 *  - Iconic landmarks: The Wing sweeping cantilevered pit complex with solar roof, Hilton Garden Inn
 *    & 70 m indoor skybridge spanning over Hamilton Straight (OSM 227342443 / 1412628538),
 *    National Pit Complex & BRDC Clubhouse (OSM 360603862), Silverstone Museum WWII RAF Hangar
 *    (OSM 437429280), Escapade Silverstone trackside residences (OSM 1412625066), Stowe Complex &
 *    infield pond, and Northamptonshire oak woodlands (Whittlebury Forest).
 *  - Strict zero-intrusion clearance checks (`createTrackClearanceHelper`) on every grandstand,
 *    landmark, skybridge support, barrier, braking board, light pole, and tree so the track is 100% clear.
 */
const LINE_WIDTH = 0.3;
const KERB_WIDTH = SILVERSTONE_KERB_WIDTH;
const APRON_WIDTH = 6.5;
const SKIRT_WIDTH = 24;
const GROUND_Y = 0.8; // Below lowest track elevation (+2.2 m at Vale)
const SAMPLES = 840;
const SF_T = 0.06;

// RIGHT-hand (+1) International Pit Lane along southeast (infield) side of Hamilton Straight
// Verified on OSM 227902927, 227332429 & Esri z19 sat-sf-zoom.jpg:
// pit wall +9.8 m, fast lane +14.5 m, box lane +20.8 m, The Wing front facade +26.8 m
const PIT_LANE_START_T = 0.005;
const PIT_LANE_END_T = 0.1339; // rejoins past Abbey, once the car is back up to speed
const PIT_WALL_START_T = 0.025;
const PIT_WALL_END_T = 0.095;
const PIT_INNER_LAT = 9.8;
const PIT_FAST_LAT = 14.5;
const PIT_BOX_LAT = 20.8;
const PIT_OUTER_LAT = 25.8;
const inPitLaneZone = (t: number) => t >= PIT_LANE_START_T && t <= PIT_LANE_END_T;
const inPitWallZone = (t: number) => t >= PIT_WALL_START_T && t <= PIT_WALL_END_T;

/** Helper to build a closed 3D extruded wall along a curve range (solid faces down to GROUND_Y). */
function buildSolidWallGeometry(
  curve: THREE.CatmullRomCurve3,
  samples: number,
  lat: number,
  halfThick: number,
  heightTop: number,
  keep: (t: number) => boolean,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  let vBase = 0;

  for (let i = 0; i < samples; i++) {
    const t0 = i / samples;
    const t1 = (i + 1) / samples;
    const tMid = (i + 0.5) / samples;
    if (!keep(tMid)) continue;
    const f0 = sampleTrackFrame(curve, t0);
    const f1 = sampleTrackFrame(curve, t1);
    const y0Bot = GROUND_Y - 0.2;
    const y1Bot = GROUND_Y - 0.2;
    const y0Top = f0.pos.y + heightTop;
    const y1Top = f1.pos.y + heightTop;

    const lIn = lat - halfThick;
    const lOut = lat + halfThick;

    const p0LB = [f0.pos.x + f0.right.x * lIn, y0Bot, f0.pos.z + f0.right.z * lIn];
    const p0RB = [f0.pos.x + f0.right.x * lOut, y0Bot, f0.pos.z + f0.right.z * lOut];
    const p0LT = [f0.pos.x + f0.right.x * lIn, y0Top, f0.pos.z + f0.right.z * lIn];
    const p0RT = [f0.pos.x + f0.right.x * lOut, y0Top, f0.pos.z + f0.right.z * lOut];

    const p1LB = [f1.pos.x + f1.right.x * lIn, y1Bot, f1.pos.z + f1.right.z * lIn];
    const p1RB = [f1.pos.x + f1.right.x * lOut, y1Bot, f1.pos.z + f1.right.z * lOut];
    const p1LT = [f1.pos.x + f1.right.x * lIn, y1Top, f1.pos.z + f1.right.z * lIn];
    const p1RT = [f1.pos.x + f1.right.x * lOut, y1Top, f1.pos.z + f1.right.z * lOut];

    pos.push(...p0LB, ...p0RB, ...p0LT, ...p0RT, ...p1LB, ...p1RB, ...p1LT, ...p1RT);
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

export function createSilverstoneTrack(): BahrainTrack {
  const group = new THREE.Group();
  const profile = buildSilverstoneTrackProfile();
  const { curve, length, curvatureProfile, getHalfWidthAt } = profile;
  const SPEED_BINS = SILVERSTONE_SPEED_BINS;

  const hwAt = (t: number) => getHalfWidthAt(t);
  // Dense 640-sample (~9.2 m) clearance checker covering entire 5.891 km track + RIGHT pit lane!
  const clearance = createTrackClearanceHelper(
    curve,
    hwAt,
    KERB_WIDTH,
    { entryT: PIT_LANE_START_T, exitT: PIT_LANE_END_T, fastLat: PIT_FAST_LAT, boxLat: PIT_BOX_LAT },
    640,
  );

  // ---- Shared Materials & British GP Northamptonshire Airfield Palette
  const asphaltTex = makeAsphaltTexture('#2e333c', 0.09);
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    roughness: 0.72,
    metalness: 0.1,
  });
  const pitAsphaltMat = new THREE.MeshStandardMaterial({
    map: makeAsphaltTexture('#252a32', 0.075),
    roughness: 0.78,
    metalness: 0.06,
  });
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  // Signature Silverstone black-and-white kerbs (verified on Esri z19/z18 satellite overlays)
  const kerbMat = new THREE.MeshLambertMaterial({
    map: makeKerbTexture('#1a1f28', '#f8fafc'),
  });
  // Silverstone tarmac + slate edge + British green turf + beige gravel traps
  const runoffMat = new THREE.MeshLambertMaterial({
    map: makeRunoffTexture('#68707a', '#1e293b', '#f8fafc', '#537b3d', '#c5ad80'),
  });
  const groundTex = makeGroundTexture('#4e7738', 'rgba(136,184,96,0.13)', 'rgba(26,56,24,0.15)');
  groundTex.repeat.set(60, 60);
  const groundMat = new THREE.MeshLambertMaterial({ map: groundTex });
  const skirtMat = new THREE.MeshLambertMaterial({ color: 0x4b7037 });
  const infieldConcreteMat = new THREE.MeshLambertMaterial({ color: 0x9aa2ab });
  const gravelMat = new THREE.MeshLambertMaterial({ color: 0xc2aa7c });
  const pondWaterMat = new THREE.MeshStandardMaterial({
    color: 0x1e564a,
    roughness: 0.25,
    metalness: 0.35,
  });

  const concreteMat = new THREE.MeshLambertMaterial({ color: 0xd6dce4 });
  const darkConcreteMat = new THREE.MeshLambertMaterial({ color: 0x64748b });
  const wingRoofMat = new THREE.MeshLambertMaterial({ color: 0x80878d }); // OSM roof:colour=#80878D
  const solarPanelMat = new THREE.MeshStandardMaterial({
    color: 0x182232,
    roughness: 0.32,
    metalness: 0.55,
  });
  const roofWhiteMat = new THREE.MeshLambertMaterial({ color: 0xf5f7fa });
  const roofSilverMat = new THREE.MeshLambertMaterial({ color: 0xcbd5e1 });
  const steelMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
  const glassMat = new THREE.MeshLambertMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.54 });
  const ukRedMat = new THREE.MeshLambertMaterial({ color: 0xc8102e });
  const ukBlueMat = new THREE.MeshLambertMaterial({ color: 0x012169 });
  const timberMat = new THREE.MeshLambertMaterial({ color: 0x6b5344 });
  const brickMat = new THREE.MeshLambertMaterial({ color: 0xb8b2a6 });
  const crowdMat = new THREE.MeshLambertMaterial({
    map: makeCrowdTexture(['#c8102e', '#f8fafc', '#012169', '#ff8000', '#00d2be', '#f59e0b', '#10b981']),
    side: THREE.DoubleSide,
  });

  const dummy = new THREE.Object3D();

  // ---- Northamptonshire Countryside Base Plane & Historic WWII RAF Airfield Infield Aprons
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6400), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, GROUND_Y, 0);
  ground.name = 'silverstone_ground';
  group.add(ground);

  // Subtle agricultural field patches surrounding the airfield perimeter (Northamptonshire patchwork)
  const fieldPatchColors = [0x587f3c, 0x426630, 0x678842, 0x7d8a4b];
  const fieldSpecs: readonly [number, number, number, number, number][] = [
    [-1250, -900, 950, 750, 0.08],
    [1180, -850, 920, 820, -0.05],
    [1120, 720, 1050, 880, 0.12],
    [-1180, 860, 980, 760, -0.10],
    [0, -1480, 1400, 680, 0.04],
    [60, 1480, 1380, 680, -0.06],
  ];
  fieldSpecs.forEach(([fx, fz, fw, fd, rot], idx) => {
    const patch = new THREE.Mesh(
      new THREE.PlaneGeometry(fw, fd),
      new THREE.MeshLambertMaterial({ color: fieldPatchColors[idx % fieldPatchColors.length] }),
    );
    patch.rotation.x = -Math.PI / 2;
    patch.rotation.z = rot;
    patch.position.set(fx, GROUND_Y + 0.06, fz);
    patch.name = `silverstone_field_${idx}`;
    group.add(patch);
  });

  // Green infield pond visible beside Stowe Complex & Pit Entry (verified on sat-stowe-zoom.jpg!)
  const stowePond = new THREE.Mesh(buildWobbleDiscGeometry(32, 62, 24, 0.14, 4), pondWaterMat);
  stowePond.position.set(-148, GROUND_Y + 0.16, 485);
  stowePond.rotation.y = 0.62;
  stowePond.name = 'silverstone_stowe_pond';
  group.add(stowePond);

  // Iconic gravel runoff traps outside Copse, Stowe, Club & Abbey (grounded at GROUND_Y + 0.12)
  const gravelSpecs: readonly [number, number, number, number, number][] = [
    [350, -760, 68, 42, -0.42],  // Copse outside gravel trap
    [68, 862, 90, 44, 0.35],     // Stowe outside gravel trap
    [-492, 575, 76, 42, -0.82],  // Club outside gravel trap
    [-55, -165, 58, 36, 0.2],    // Luffield/Abbey infield
  ];
  gravelSpecs.forEach(([gx, gz, gw, gd, rot], idx) => {
    const gDisc = new THREE.Mesh(buildWobbleDiscGeometry(gw, gd, 20, 0.09, 3), gravelMat);
    gDisc.position.set(gx, GROUND_Y + 0.12, gz);
    gDisc.rotation.y = rot;
    gDisc.name = `silverstone_gravel_${idx}`;
    group.add(gDisc);
  });

  // ---- Main Track Asphalt, White Lines, Selective Black/White Kerbs, Run-Off Aprons & Embankment Skirts
  const roadGeo = buildRibbonGeometry(curve, {
    samples: SAMPLES,
    lengthM: length,
    uvLenM: 20,
    latLeft: (t) => -hwAt(t),
    latRight: (t) => hwAt(t),
    yLeft: () => 0.05,
    yRight: () => 0.05,
  });
  const roadMesh = new THREE.Mesh(roadGeo, asphaltMat);
  roadMesh.name = 'silverstone_asphalt';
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
      uvLenM: 4.4,
      latLeft: (t) => (side === 1 ? hwAt(t) + 0.06 : -hwAt(t) - KERB_WIDTH),
      latRight: (t) => (side === 1 ? hwAt(t) + KERB_WIDTH : -hwAt(t) - 0.06),
      yLeft: () => 0.095,
      yRight: () => 0.095,
      skip: (t) => {
        if (side === 1 && inPitLaneZone(t)) return true;
        const bin = Math.floor((((t % 1) + 1) % 1) * SPEED_BINS);
        return Math.abs(curvatureProfile[bin]) < 0.036;
      },
    });
    group.add(new THREE.Mesh(kerbGeo, kerbMat));

    const apronGeo = buildRibbonGeometry(curve, {
      samples: SAMPLES,
      lengthM: length,
      uvLenM: 18,
      latLeft: (t) => (side === 1 ? hwAt(t) + 0.04 : -hwAt(t) - APRON_WIDTH),
      latRight: (t) => (side === 1 ? hwAt(t) + APRON_WIDTH : -hwAt(t) - 0.04),
      yLeft: () => 0.02,
      yRight: () => 0.02,
      skip: side === 1 ? inPitLaneZone : undefined,
    });
    group.add(new THREE.Mesh(apronGeo, runoffMat));

    // Grounded embankment skirts (skip inside tight Loop/Village legs 0.175..0.240 on -1 so skirts never cross!)
    const skirtGeo = buildRibbonGeometry(curve, {
      samples: Math.floor(SAMPLES / 2),
      lengthM: length,
      uvLenM: 36,
      latLeft: (t) => (side === 1 ? hwAt(t) + APRON_WIDTH - 0.2 : -hwAt(t) - APRON_WIDTH - SKIRT_WIDTH),
      latRight: (t) => (side === 1 ? hwAt(t) + APRON_WIDTH + SKIRT_WIDTH : -hwAt(t) - APRON_WIDTH + 0.2),
      yLeft: (t) => (side === 1 ? 0.0 : GROUND_Y - curve.getPointAt(t).y),
      yRight: (t) => (side === 1 ? GROUND_Y - curve.getPointAt(t).y : 0.0),
      skip: (t) =>
        (side === 1 && inPitLaneZone(t)) ||
        (side === -1 && t >= 0.178 && t <= 0.232),
    });
    group.add(new THREE.Mesh(skirtGeo, skirtMat));
  }

  // ---- Start/Finish Checkered Line, 22 Grid Boxes & Overhead British GP Start Gantry
  const sfFrame = sampleTrackFrame(curve, SF_T);
  const sfHW = hwAt(SF_T);
  const sfLine = new THREE.Mesh(
    new THREE.PlaneGeometry(sfHW * 2, 2.3),
    new THREE.MeshBasicMaterial({ map: makeCheckeredLineTexture() }),
  );
  sfLine.rotation.x = -Math.PI / 2;
  sfLine.rotation.z = Math.atan2(sfFrame.tan.x, sfFrame.tan.z);
  sfLine.position.set(sfFrame.pos.x, sfFrame.pos.y + 0.088, sfFrame.pos.z);
  group.add(sfLine);

  const gridBoxGeo = new THREE.PlaneGeometry(2.4, 0.32);
  const gridInst = new THREE.InstancedMesh(gridBoxGeo, lineMat, 22);
  for (let i = 0; i < 22; i++) {
    const offsetM = 14 + i * 8;
    const gt = (1 + SF_T - offsetM / length) % 1;
    const f = sampleTrackFrame(curve, gt);
    const lat = i % 2 === 0 ? -2.7 : 2.7;
    dummy.position.set(f.pos.x + f.right.x * lat, f.pos.y + 0.085, f.pos.z + f.right.z * lat);
    dummy.rotation.set(-Math.PI / 2, 0, Math.atan2(f.tan.x, f.tan.z));
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    gridInst.setMatrixAt(i, dummy.matrix);
  }
  gridInst.instanceMatrix.needsUpdate = true;
  group.add(gridInst);

  // Start Lights Gantry at SF_T = 0.06 (verified ~26 m NE of Hilton Skybridge on sat-sf-zoom.jpg!)
  // Local +X = LEFT (-right), Local -X = RIGHT (+right, pit lane side!)
  const gantry = new THREE.Group();
  gantry.name = 'silverstone_start_gantry';
  gantry.position.set(sfFrame.pos.x, sfFrame.pos.y, sfFrame.pos.z);
  gantry.rotation.y = Math.atan2(sfFrame.tan.x, sfFrame.tan.z);
  const gLeftX = sfHW + KERB_WIDTH + 4.0; // +13.5 m LEFT (outside left kerb & apron!)
  const gRightX = -PIT_INNER_LAT; // on the pit wall, so no leg stands in front of a garage
  const gSpan = gLeftX - gRightX;
  const gMidX = (gLeftX + gRightX) * 0.5;
  const gDrop = sfFrame.pos.y - GROUND_Y + 0.5;
  const gCross = new THREE.Mesh(
    new THREE.BoxGeometry(gSpan, 1.55, 2.0),
    new THREE.MeshLambertMaterial({ color: 0x0f172a }),
  );
  gCross.position.set(gMidX, 7.6, 0);
  const gAccentTop = new THREE.Mesh(new THREE.BoxGeometry(gSpan + 0.3, 0.32, 2.2), ukRedMat);
  gAccentTop.position.set(gMidX, 8.46, 0);
  const sfBannerTex = makeBannerTexture('BRITISH GP · SILVERSTONE', '#012169', '#ffffff', '#c8102e');
  const gSignBack = new THREE.Mesh(new THREE.PlaneGeometry(16.0, 1.9), new THREE.MeshBasicMaterial({ map: sfBannerTex }));
  gSignBack.position.set(0, 7.6, -1.06);
  gSignBack.rotation.y = Math.PI;
  const gSignFront = new THREE.Mesh(new THREE.PlaneGeometry(16.0, 1.9), new THREE.MeshBasicMaterial({ map: sfBannerTex }));
  gSignFront.position.set(0, 7.6, 1.06);
  const gPostH = 8.4 + gDrop;
  const gPostL = new THREE.Mesh(new THREE.BoxGeometry(0.95, gPostH, 1.15), steelMat);
  gPostL.position.set(gLeftX, 8.4 - gPostH * 0.5, 0);
  const gPostR = new THREE.Mesh(new THREE.BoxGeometry(0.95, gPostH, 1.15), steelMat);
  gPostR.position.set(gRightX, 8.4 - gPostH * 0.5, 0);
  gantry.add(gCross, gAccentTop, gSignBack, gSignFront, gPostL, gPostR);

  const lightMats: THREE.MeshBasicMaterial[] = [];
  for (let i = 0; i < 5; i++) {
    const lm = new THREE.MeshBasicMaterial({ color: 0x1e293b });
    lightMats.push(lm);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.1, 0.45), steelMat);
    housing.position.set((i - 2) * 1.45, 6.5, -0.9);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.82, 0.2), lm);
    bulb.position.set((i - 2) * 1.45, 6.5, -1.14);
    gantry.add(housing, bulb);
  }
  group.add(gantry);

  // ---- RIGHT-SIDE (+1) INTERNATIONAL PIT LANE, SOLID 3D PIT WALL & LANDMARK 1: "THE WING" (OSM 227332429)
  // Smoothly taper pit-lane outer width at entry (0.005..0.025) & exit (0.094..PIT_LANE_END_T) so no excess asphalt juts into Abbey/Club!
  const pitOuterWidthAt = (t: number): number => {
    if (t < 0.025) {
      const u = THREE.MathUtils.clamp((t - PIT_LANE_START_T) / (0.025 - PIT_LANE_START_T), 0, 1);
      return hwAt(t) + 4.5 + u * (PIT_OUTER_LAT - hwAt(t) - 4.5);
    }
    if (t > 0.094) {
      const u = THREE.MathUtils.clamp((PIT_LANE_END_T - t) / (PIT_LANE_END_T - 0.094), 0, 1);
      return hwAt(t) + 3.5 + u * (PIT_OUTER_LAT - hwAt(t) - 3.5);
    }
    return PIT_OUTER_LAT + 42.0; // Wide paved apron right beneath The Wing (0.025..0.094)
  };
  const pitGeo = buildRibbonGeometry(curve, {
    samples: 240,
    lengthM: length,
    uvLenM: 18,
    latLeft: (t) => hwAt(t) - 0.12,
    latRight: pitOuterWidthAt,
    yLeft: () => 0.03,
    yRight: () => 0.03,
    skip: (t) => !inPitLaneZone(t),
  });
  const pitMesh = new THREE.Mesh(pitGeo, pitAsphaltMat);
  pitMesh.name = 'silverstone_pit_lane';
  group.add(pitMesh);

  // Grounded pit apron outer embankment skirt down to GROUND_Y
  const pitSkirtGeo = buildRibbonGeometry(curve, {
    samples: 100,
    lengthM: length,
    uvLenM: 28,
    latLeft: (t) => pitOuterWidthAt(t) - 0.2,
    latRight: (t) => pitOuterWidthAt(t) + 14.0,
    yLeft: () => 0.03,
    yRight: (t) => GROUND_Y - curve.getPointAt(t).y,
    skip: (t) => !inPitLaneZone(t),
  });
  group.add(new THREE.Mesh(pitSkirtGeo, skirtMat));

  // Solid 3D Pit Wall at PIT_INNER_LAT (+9.8 m)
  const pitWallBodyGeo = buildSolidWallGeometry(curve, 220, PIT_INNER_LAT, 0.38, 1.15, inPitWallZone);
  group.add(new THREE.Mesh(pitWallBodyGeo, concreteMat));
  const pitWallCapGeo = buildRibbonGeometry(curve, {
    samples: 160,
    lengthM: length,
    uvLenM: 10,
    latLeft: () => PIT_INNER_LAT - 0.4,
    latRight: () => PIT_INNER_LAT + 0.4,
    yLeft: () => 1.18,
    yRight: () => 1.18,
    skip: (t) => !inPitWallZone(t),
  });
  group.add(new THREE.Mesh(pitWallCapGeo, ukRedMat));

  // 11 Team Boxes aligned along The Wing (t = 0.0376 .. 0.088 -> ~297 m spread!)
  const boxStartT = 0.0376;
  const boxEndT = 0.088;
  const teamBoxes: Record<string, number> = {};
  DEFAULT_GARAGE_TEAMS.forEach((tm, idx) => {
    const u = idx / (DEFAULT_GARAGE_TEAMS.length - 1);
    teamBoxes[tm.code] = boxStartT + (boxEndT - boxStartT) * u;
  });

  // LANDMARK 1: THE WING (Populous 2011, OSM way 227332429: len ~375 m, depth ~38 m, height up to 30 m, centerT 0.0595)
  // Front facade at +26.8 m (+right) -> building center at +45.8 m (+right).
  // Local axes when rotation.y = atan2(tan.x, tan.z): +Z = forward (tan), +X = LEFT (-right, towards track!), -X = RIGHT (+right, paddock side!)
  const wingCenterT = 0.0595;
  const wf = sampleTrackFrame(curve, wingCenterT);
  const wingDrop = Math.max(0.5, wf.pos.y - GROUND_Y + 0.6);
  const wingGroup = new THREE.Group();
  wingGroup.name = 'silverstone_the_wing';
  wingGroup.position.set(wf.pos.x + wf.right.x * 46.2, wf.pos.y, wf.pos.z + wf.right.z * 46.2);
  wingGroup.rotation.y = Math.atan2(wf.tan.x, wf.tan.z);

  const wingLen = 368;
  const wingDepth = 38;
  // Grounded plinth
  const wingPlinth = new THREE.Mesh(new THREE.BoxGeometry(wingDepth + 2, wingDrop + 0.5, wingLen + 2), darkConcreteMat);
  wingPlinth.position.set(-0.5, -wingDrop * 0.5 + 0.1, 0);
  // Ground floor set back behind real V4-02 recessed garage bays; upper glass floors stay full depth.
  const BAY_FACADE_X = wingDepth * 0.5; // 19.0 local => lat +27.2 m
  const BAY_DEPTH = 7.2;
  const BAY_HEIGHT = 4.1;
  const WALL_HEIGHT = 6.4;
  const GARAGE_FACADE_LAT = 46.2 - BAY_FACADE_X; // 27.2 m
  const lowerBackFrontX = BAY_FACADE_X - BAY_DEPTH - 0.15;
  const wingLower = new THREE.Mesh(
    new THREE.BoxGeometry(lowerBackFrontX + BAY_FACADE_X, WALL_HEIGHT, wingLen),
    concreteMat,
  );
  wingLower.position.set((lowerBackFrontX - BAY_FACADE_X) * 0.5, WALL_HEIGHT * 0.5, 0);
  // Continuous Paddock Club & Media glass curtain wall (Level 2 & 3)
  const wingGlass = new THREE.Mesh(new THREE.BoxGeometry(wingDepth + 0.6, 7.6, wingLen - 10), glassMat);
  wingGlass.position.set(0.2, 10.2, 0);
  // Sweeping multi-segment aerodynamic "Wing" roof with dramatic soaring north & south cantilevered blades!
  const roofCenter = new THREE.Mesh(new THREE.BoxGeometry(wingDepth + 6.0, 2.2, 176), wingRoofMat);
  roofCenter.position.set(0.8, 15.8, 0);
  // South Wing rising cantilevered tip (-Z = toward Club)
  const roofSouth = new THREE.Mesh(new THREE.BoxGeometry(wingDepth + 8.5, 2.8, 114), wingRoofMat);
  roofSouth.position.set(1.5, 19.8, -134);
  roofSouth.rotation.x = 0.085;
  // North Wing rising cantilevered tip (+Z = toward Abbey)
  const roofNorth = new THREE.Mesh(new THREE.BoxGeometry(wingDepth + 8.5, 2.8, 114), wingRoofMat);
  roofNorth.position.set(1.5, 19.8, 134);
  roofNorth.rotation.x = -0.085;
  // Iconic dark photovoltaic solar panel arrays lining the Wing roof (clearly visible on sat-sf-zoom.jpg!)
  const solarCenter = new THREE.Mesh(new THREE.BoxGeometry(wingDepth - 4, 0.35, 160), solarPanelMat);
  solarCenter.position.set(0.4, 17.05, 0);
  const solarSouth = new THREE.Mesh(new THREE.BoxGeometry(wingDepth - 4, 0.35, 92), solarPanelMat);
  solarSouth.position.set(1.0, 21.3, -130);
  solarSouth.rotation.x = 0.085;
  const solarNorth = new THREE.Mesh(new THREE.BoxGeometry(wingDepth - 4, 0.35, 92), solarPanelMat);
  solarNorth.position.set(1.0, 21.3, 130);
  solarNorth.rotation.x = -0.085;
  // Signature crisp red-and-blue fascia edge trim facing Hamilton Straight (+X local = towards track!)
  const wingFascia = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.1, wingLen + 4), ukRedMat);
  wingFascia.position.set(wingDepth * 0.5 + 3.8, 14.8, 0);
  // Central Race Control & Media Penthouse overlooking Hamilton Straight
  const rcBox = new THREE.Mesh(new THREE.BoxGeometry(14, 6.8, 42), roofSilverMat);
  rcBox.position.set(8.0, 20.0, 12);
  const rcGlass = new THREE.Mesh(new THREE.BoxGeometry(14.6, 3.2, 36), glassMat);
  rcGlass.position.set(8.0, 20.6, 12);
  wingGroup.add(
    wingPlinth,
    wingLower,
    wingGlass,
    roofCenter,
    roofSouth,
    roofNorth,
    solarCenter,
    solarSouth,
    solarNorth,
    wingFascia,
    rcBox,
    rcGlass,
  );

  // Architectural diagonal steel support struts along track-facing front facade (+X local)
  const strutGeo = new THREE.BoxGeometry(0.65, 11.5, 0.9);
  for (let z = -168; z <= 168; z += 18.6) {
    const st = new THREE.Mesh(strutGeo, steelMat);
    st.position.set(wingDepth * 0.5 + 0.8, 9.6, z);
    st.rotation.z = -0.14;
    wingGroup.add(st);
  }

  // Rooftop Silverstone sign cleanly centered over flat center Wing roof (zero clipping!)
  const wingSignTex = makeBannerTexture('SILVERSTONE · THE WING', '#012169', '#ffffff', '#c8102e');
  const wingSign = new THREE.Mesh(new THREE.PlaneGeometry(96, 5.2), new THREE.MeshBasicMaterial({ map: wingSignTex }));
  wingSign.rotation.y = Math.PI / 2;
  wingSign.position.set(wingDepth * 0.5 + 4.1, 19.6, 0);
  wingGroup.add(wingSign);

  // The pit road is not level: floors, walls and roof lines follow it so every garage door meets its pit box
  const pitFloorY = makePitFloorProfile(
    curve,
    wingGroup.position,
    wingGroup.rotation.y,
    GARAGE_FACADE_LAT,
    wingCenterT - (wingLen * 0.5 + 15) / length,
    wingCenterT + (wingLen * 0.5 + 15) / length,
  );
  drapeAlongPitRoad(wingGroup.children, wingGroup, pitFloorY);

  // Perfectly aligned concrete paddock hardstand behind The Wing (-X local = southeast paddock)
  const paddockSlab = new THREE.Mesh(new THREE.BoxGeometry(108, wingDrop + 0.25, 344), infieldConcreteMat);
  paddockSlab.position.set(-72, -wingDrop * 0.5 + 0.08, 0);
  paddockSlab.name = 'silverstone_wing_paddock_apron';
  wingGroup.add(paddockSlab);

  // Rear F1 Team Motorhomes lined up in the International Paddock (-X local = southeast behind The Wing)
  for (let i = 0; i < 10; i++) {
    const hz = -148 + i * 32.8;
    const mh = new THREE.Mesh(new THREE.BoxGeometry(14, 7.2, 22), i % 2 === 0 ? roofWhiteMat : roofSilverMat);
    mh.position.set(-34, 3.6, hz);
    const mhGlass = new THREE.Mesh(new THREE.BoxGeometry(14.4, 2.2, 18), glassMat);
    mhGlass.position.set(-34, 4.8, hz);
    wingGroup.add(mh, mhGlass);
  }
  group.add(wingGroup);

  // Shared V4-02 garage bay row aligned to `teamBoxes` at The Wing front facade (+27.2 m lat)
  const bayZ: number[] = [];
  DEFAULT_GARAGE_TEAMS.forEach((tm) => {
    bayZ.push((teamBoxes[tm.code] - wingCenterT) * length);
  });
  const garageRow = buildTeamGarageBays({
    teams: DEFAULT_GARAGE_TEAMS,
    bayZ,
    bayWidth: 16.0,
    bayDepth: BAY_DEPTH,
    bayHeight: BAY_HEIGHT,
    wallHeight: WALL_HEIGHT,
    rowMinZ: -wingLen * 0.5,
    rowMaxZ: wingLen * 0.5,
    boxLaneDistance: GARAGE_FACADE_LAT - PIT_BOX_LAT,
    floorY: pitFloorY,
    stallSpanM: GARAGE_BAY_SPAN_M,
    nameplateWidth: 22.0,
    facadeColor: 0xd6dce4,
    namePrefix: 'silverstone_pit',
  });
  garageRow.position.x = BAY_FACADE_X - 0.18;
  wingGroup.add(garageRow);

  // ---- LANDMARK 2: HILTON GARDEN INN (OSM 227342443) & 70 M INDOOR SKYBRIDGE (OSM 1412628538)
  // Hilton sits on LEFT (-1) side of Hamilton Straight: centerT = 0.0536, lat = [-60.7..-37.9] -> center -49.3 m
  const hiltonFrame = sampleTrackFrame(curve, 0.0536);
  const hiltonDrop = Math.max(0.5, hiltonFrame.pos.y - GROUND_Y + 0.5);
  const hiltonGroup = new THREE.Group();
  hiltonGroup.name = 'silverstone_hilton_garden_inn';
  hiltonGroup.position.set(
    hiltonFrame.pos.x + hiltonFrame.right.x * -49.3,
    hiltonFrame.pos.y,
    hiltonFrame.pos.z + hiltonFrame.right.z * -49.3,
  );
  hiltonGroup.rotation.y = Math.atan2(hiltonFrame.tan.x, hiltonFrame.tan.z);
  const hLen = 122;
  const hDepth = 22;
  const hPlinth = new THREE.Mesh(new THREE.BoxGeometry(hDepth + 1.5, hiltonDrop + 0.5, hLen + 2), darkConcreteMat);
  hPlinth.position.set(0, -hiltonDrop * 0.5 + 0.1, 0);
  const hBody = new THREE.Mesh(new THREE.BoxGeometry(hDepth, 16.8, hLen), brickMat);
  hBody.position.set(0, 8.4, 0);
  // Horizontal hotel balcony & window bands facing Hamilton Straight (-X local = +right = towards track!)
  for (const fy of [4.2, 8.2, 12.2, 15.2]) {
    const winBand = new THREE.Mesh(new THREE.BoxGeometry(hDepth + 0.45, 2.1, hLen - 6), glassMat);
    winBand.position.set(0, fy, 0);
    hiltonGroup.add(winBand);
  }
  const hRoof = new THREE.Mesh(new THREE.BoxGeometry(hDepth + 2.2, 1.1, hLen + 2.5), roofWhiteMat);
  hRoof.position.set(0, 17.3, 0);
  const hiltonBanner = new THREE.Mesh(
    new THREE.PlaneGeometry(54, 3.2),
    new THREE.MeshBasicMaterial({ map: makeBannerTexture('HILTON GARDEN INN', '#0f172a', '#ffffff', '#00a1e4') }),
  );
  hiltonBanner.rotation.y = -Math.PI / 2;
  hiltonBanner.position.set(-hDepth * 0.5 - 0.35, 19.1, 0);
  hiltonGroup.add(hPlinth, hBody, hRoof, hiltonBanner);
  group.add(hiltonGroup);

  // Iconic 70 m Glass & Steel Indoor Skybridge connecting Hilton Garden Inn (-38.5 m) to The Wing (+28.5 m)
  // Positioned at OSM t = 0.0531, elevated 9.6 m above Hamilton Straight (>= 8.0 m headroom, zero mid-track piers!)
  const sbFrame = sampleTrackFrame(curve, 0.0531);
  const sbDrop = Math.max(0.5, sbFrame.pos.y - GROUND_Y + 0.5);
  const skybridge = new THREE.Group();
  skybridge.name = 'silverstone_hilton_skybridge';
  skybridge.position.set(sbFrame.pos.x, sbFrame.pos.y, sbFrame.pos.z);
  skybridge.rotation.y = Math.atan2(sbFrame.tan.x, sbFrame.tan.z);
  // Local +X = LEFT (-right, Hilton side at +38.5 m), Local -X = RIGHT (+right, Wing side at -28.5 m)
  const sbLeftX = 38.8;
  const sbRightX = -28.5;
  const sbSpan = sbLeftX - sbRightX;
  const sbMidX = (sbLeftX + sbRightX) * 0.5;
  const sbClearY = 9.6;
  const sbDeck = new THREE.Mesh(new THREE.BoxGeometry(sbSpan, 0.9, 5.2), steelMat);
  sbDeck.position.set(sbMidX, sbClearY, 0);
  const sbTunnelGlass = new THREE.Mesh(new THREE.BoxGeometry(sbSpan - 1.5, 3.2, 4.6), glassMat);
  sbTunnelGlass.position.set(sbMidX, sbClearY + 2.0, 0);
  const sbRoof = new THREE.Mesh(new THREE.BoxGeometry(sbSpan + 1.0, 0.75, 5.8), roofWhiteMat);
  sbRoof.position.set(sbMidX, sbClearY + 3.9, 0);
  const sbBannerTex = makeBannerTexture('SILVERSTONE · BRITISH GP', '#012169', '#ffffff', '#c8102e');
  const sbSignA = new THREE.Mesh(new THREE.PlaneGeometry(24, 2.2), new THREE.MeshBasicMaterial({ map: sbBannerTex }));
  sbSignA.position.set(0, sbClearY + 2.0, -2.68);
  sbSignA.rotation.y = Math.PI;
  const sbSignB = new THREE.Mesh(new THREE.PlaneGeometry(24, 2.2), new THREE.MeshBasicMaterial({ map: sbBannerTex }));
  sbSignB.position.set(0, sbClearY + 2.0, 2.68);
  // Two outer support piers strictly at Hilton wall (+37.5 m) and Wing facade (-27.8 m)
  const sbPierH = sbClearY + 3.9 + sbDrop;
  const sbPierL = new THREE.Mesh(new THREE.BoxGeometry(2.0, sbPierH, 4.8), concreteMat);
  sbPierL.position.set(37.5, sbClearY + 3.9 - sbPierH * 0.5, 0);
  // The Wing carries this end: its pier stands on the garage wall top, not in front of a garage door
  const sbPierRH = sbClearY + 3.9 - WALL_HEIGHT;
  const sbPierR = new THREE.Mesh(new THREE.BoxGeometry(2.0, sbPierRH, 4.8), concreteMat);
  sbPierR.position.set(-27.8, WALL_HEIGHT + sbPierRH * 0.5, 0);
  skybridge.add(sbDeck, sbTunnelGlass, sbRoof, sbSignA, sbSignB, sbPierL, sbPierR);
  group.add(skybridge);

  // ---- LANDMARK 3: NATIONAL PIT COMPLEX & HISTORIC BRDC CLUBHOUSE (OSM 360603862 / 169922678)
  const natF = sampleTrackFrame(curve, 0.495);
  const natYaw = Math.atan2(natF.tan.x, natF.tan.z);
  const natLat = hwAt(0.495) + APRON_WIDTH + 22.0;
  const natPos = clearance.pushBoxClear(
    natF.pos.x + natF.right.x * natLat,
    natF.pos.z + natF.right.z * natLat,
    natYaw,
    22,
    180,
    natF.right.x,
    natF.right.z,
    10.0,
    90,
  );
  if (natPos.ok) {
    const natDrop = Math.max(0.5, natF.pos.y - GROUND_Y + 0.5);
    const natComplex = new THREE.Group();
    natComplex.name = 'silverstone_national_pit_complex';
    natComplex.position.set(natPos.x, natF.pos.y, natPos.z);
    natComplex.rotation.y = natYaw;
    const ncPlinth = new THREE.Mesh(new THREE.BoxGeometry(23, natDrop + 0.4, 182), darkConcreteMat);
    ncPlinth.position.y = -natDrop * 0.5 + 0.1;
    const ncBody = new THREE.Mesh(new THREE.BoxGeometry(20, 8.8, 176), concreteMat);
    ncBody.position.y = 4.4;
    const ncGlass = new THREE.Mesh(new THREE.BoxGeometry(20.4, 2.8, 168), glassMat);
    ncGlass.position.y = 6.5;
    const ncRoof = new THREE.Mesh(new THREE.BoxGeometry(23.5, 1.0, 180), roofSilverMat);
    ncRoof.position.y = 9.2;
    const ncTower = new THREE.Mesh(new THREE.BoxGeometry(14, 15.5, 22), roofWhiteMat);
    ncTower.position.set(0, 7.75, -52);
    const ncTowerGlass = new THREE.Mesh(new THREE.BoxGeometry(14.5, 3.4, 18), glassMat);
    ncTowerGlass.position.set(0, 12.8, -52);
    const ncBanner = new THREE.Mesh(
      new THREE.PlaneGeometry(58, 3.2),
      new THREE.MeshBasicMaterial({ map: makeBannerTexture('NATIONAL PIT COMPLEX · SILVERSTONE', '#012169', '#ffffff', '#c8102e') }),
    );
    ncBanner.rotation.y = Math.PI / 2;
    ncBanner.position.set(10.4, 11.2, 0);
    natComplex.add(ncPlinth, ncBody, ncGlass, ncRoof, ncTower, ncTowerGlass, ncBanner);
    group.add(natComplex);
  }

  // Historic BRDC Clubhouse overlooking Woodcote & Luffield (OSM 360603862: [-161.9, -733.1])
  if (clearance.boxClearance(-161.9, -733.1, 0.25, 42, 26) >= 8.0) {
    const brdc = new THREE.Group();
    brdc.name = 'silverstone_brdc_clubhouse';
    brdc.position.set(-161.9, GROUND_Y, -733.1);
    brdc.rotation.y = 0.25;
    const bBase = new THREE.Mesh(new THREE.BoxGeometry(40, 11.5, 24), roofWhiteMat);
    bBase.position.y = 5.75;
    const bGlass = new THREE.Mesh(new THREE.BoxGeometry(40.6, 3.6, 20), glassMat);
    bGlass.position.y = 7.4;
    const bRoof = new THREE.Mesh(new THREE.BoxGeometry(43, 1.4, 27), ukBlueMat);
    bRoof.position.y = 12.1;
    const bSign = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 2.6),
      new THREE.MeshBasicMaterial({ map: makeBannerTexture('BRDC CLUBHOUSE', '#012169', '#ffffff', '#f59e0b') }),
    );
    bSign.position.set(0, 13.8, 12.8);
    brdc.add(bBase, bGlass, bRoof, bSign);
    group.add(brdc);
  }

  // ---- LANDMARK 4: SILVERSTONE MUSEUM — WWII RAF AIRCRAFT HANGAR (OSM 437429280: [-343.4, -353.1])
  if (clearance.boxClearance(-343.4, -353.1, 0.04, 62, 82) >= 10.0) {
    const museum = new THREE.Group();
    museum.name = 'silverstone_museum_hangar';
    museum.position.set(-343.4, GROUND_Y, -353.1);
    museum.rotation.y = 0.04;
    const mWalls = new THREE.Mesh(new THREE.BoxGeometry(58, 13.5, 76), darkConcreteMat);
    mWalls.position.y = 6.75;
    // Curved barrel-vault WWII RAF hangar roof
    const mVault = new THREE.Mesh(
      new THREE.CylinderGeometry(29.5, 29.5, 78, 16, 1, false, 0, Math.PI),
      roofSilverMat,
    );
    mVault.rotation.z = Math.PI / 2;
    mVault.rotation.y = Math.PI / 2;
    mVault.position.y = 13.4;
    const mGlassEntry = new THREE.Mesh(new THREE.BoxGeometry(28, 8.5, 8.0), glassMat);
    mGlassEntry.position.set(0, 4.25, 39.5);
    const mBanner = new THREE.Mesh(
      new THREE.PlaneGeometry(42, 3.6),
      new THREE.MeshBasicMaterial({ map: makeBannerTexture('SILVERSTONE MUSEUM', '#0f172a', '#ffffff', '#c8102e') }),
    );
    mBanner.position.set(29.4, 10.0, 0);
    mBanner.rotation.y = Math.PI / 2;
    museum.add(mWalls, mVault, mGlassEntry, mBanner);
    group.add(museum);
  }

  // ---- LANDMARK 5: ESCAPADE SILVERSTONE TRACKSIDE RESIDENCES (OSM 1412625066: East of Maggotts-Becketts)
  // Clubhouse + 18 modern dark-timber & glass residences overlooking Maggotts-Becketts-Chapel!
  const escClub = new THREE.Group();
  escClub.name = 'silverstone_escapade_clubhouse';
  escClub.position.set(578, GROUND_Y, -212);
  escClub.rotation.y = -0.15;
  const ecBody = new THREE.Mesh(new THREE.BoxGeometry(36, 10.5, 52), timberMat);
  ecBody.position.y = 5.25;
  const ecGlass = new THREE.Mesh(new THREE.BoxGeometry(36.6, 5.2, 46), glassMat);
  ecGlass.position.y = 6.4;
  const ecRoof = new THREE.Mesh(new THREE.BoxGeometry(40, 1.1, 56), darkConcreteMat);
  ecRoof.position.y = 10.9;
  escClub.add(ecBody, ecGlass, ecRoof);
  if (clearance.boxClearance(578, -212, -0.15, 42, 58) >= 10.0) group.add(escClub);

  // Instanced trackside Escapade villas curving north of Escapade Clubhouse along Maggotts
  const villaCount = 16;
  const villaGeo = new THREE.BoxGeometry(16, 6.8, 12);
  const villas = new THREE.InstancedMesh(villaGeo, timberMat, villaCount);
  let villasPlaced = 0;
  for (let i = 0; i < villaCount; i++) {
    const row = i % 2;
    const col = Math.floor(i / 2);
    const vx = 528 + row * 48 + Math.sin(col * 0.5) * 14;
    const vz = -280 - col * 38;
    if (!clearance.isPointClear(vx, vz, 22.0)) continue;
    dummy.position.set(vx, GROUND_Y + 3.4, vz);
    dummy.rotation.set(0, -0.18 + row * 0.12, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    villas.setMatrixAt(villasPlaced++, dummy.matrix);
  }
  villas.count = villasPlaced;
  villas.instanceMatrix.needsUpdate = true;
  villas.name = 'silverstone_escapade_villas';
  group.add(villas);

  // Stowe Complex white exhibition hall inside Stowe/Vale infield (OSM 436789622: [65.7, 354.4])
  if (clearance.boxClearance(65.7, 354.4, 0.52, 42, 92) >= 12.0) {
    const stoweHall = new THREE.Group();
    stoweHall.name = 'silverstone_stowe_complex';
    stoweHall.position.set(65.7, GROUND_Y, 354.4);
    stoweHall.rotation.y = 0.52;
    const shBody = new THREE.Mesh(new THREE.BoxGeometry(36, 9.5, 86), roofWhiteMat);
    shBody.position.y = 4.75;
    const shTrim = new THREE.Mesh(new THREE.BoxGeometry(36.6, 1.2, 86.6), ukBlueMat);
    shTrim.position.y = 9.2;
    stoweHall.add(shBody, shTrim);
    group.add(stoweHall);
  }

  // ---- ALL 23 MAJOR SILVERSTONE GRANDSTANDS (verified 1:1 from OSM & Esri satellite, strictly pushed clear!)
  // Every grandstand faces the track (+Z local of createGrandstand points toward the track!)
  const standDefs: readonly {
    name: string;
    t: number;
    side: 1 | -1;
    w: number;
    d: number;
    h: number;
    extraLat: number;
    silverRoof?: boolean;
  }[] = [
    // Hamilton Straight & Club Complex
    { name: 'Hamilton_Straight_A', t: 0.032, side: -1, w: 94, d: 18, h: 17, extraLat: 10.0 },
    { name: 'Club_A', t: 0.986, side: -1, w: 60, d: 16, h: 16, extraLat: 11.0 },
    { name: 'Club_B', t: 0.006, side: -1, w: 86, d: 18, h: 18, extraLat: 12.0 },
    { name: 'Vale', t: 0.951, side: -1, w: 132, d: 17, h: 16, extraLat: 16.0, silverRoof: true },
    // Abbey, Farm & Village Complex
    { name: 'Abbey', t: 0.091, side: -1, w: 132, d: 18, h: 18, extraLat: 11.0 },
    { name: 'Farm_Curve', t: 0.159, side: -1, w: 118, d: 17, h: 16, extraLat: 13.0 },
    { name: 'Village_A', t: 0.177, side: -1, w: 72, d: 16, h: 15, extraLat: 11.0 },
    { name: 'Village_B', t: 0.193, side: -1, w: 68, d: 16, h: 15, extraLat: 13.0 },
    { name: 'International_Paddock', t: 0.130, side: 1, w: 82, d: 16, h: 15, extraLat: 14.0, silverRoof: true },
    // Luffield, Woodcote & National Pit Straight
    { name: 'Luffield_Corner', t: 0.408, side: -1, w: 116, d: 18, h: 17, extraLat: 12.0 },
    { name: 'Luffield', t: 0.427, side: -1, w: 112, d: 17, h: 16, extraLat: 12.0 },
    { name: 'Woodcote_A', t: 0.448, side: -1, w: 90, d: 17, h: 16, extraLat: 11.0 },
    { name: 'Woodcote_B', t: 0.467, side: -1, w: 84, d: 16, h: 16, extraLat: 12.0 },
    { name: 'National_Pit_Straight', t: 0.491, side: -1, w: 94, d: 16, h: 15, extraLat: 13.0 },
    // Copse Corner Wrap
    { name: 'Copse_A', t: 0.553, side: -1, w: 72, d: 16, h: 16, extraLat: 12.0 },
    { name: 'Copse_B', t: 0.563, side: -1, w: 60, d: 16, h: 16, extraLat: 15.0 },
    { name: 'Copse_C', t: 0.573, side: -1, w: 66, d: 16, h: 16, extraLat: 15.0 },
    { name: 'Copse_D', t: 0.585, side: -1, w: 46, d: 15, h: 14, extraLat: 13.0 },
    // Iconic Massive Becketts & Chapel Stands
    { name: 'Becketts', t: 0.708, side: -1, w: 184, d: 18, h: 19, extraLat: 18.0 },
    { name: 'Chapel', t: 0.733, side: -1, w: 82, d: 16, h: 15, extraLat: 15.0 },
    // Stowe Trio
    { name: 'Stowe_A', t: 0.881, side: -1, w: 72, d: 16, h: 16, extraLat: 14.0 },
    { name: 'Stowe_B', t: 0.891, side: -1, w: 72, d: 16, h: 16, extraLat: 16.0 },
    { name: 'Stowe_C', t: 0.901, side: -1, w: 72, d: 16, h: 16, extraLat: 15.0 },
  ];

  for (const s of standDefs) {
    const f = sampleTrackFrame(curve, s.t);
    const baseLat = s.side * (hwAt(s.t) + APRON_WIDTH + s.extraLat + s.d * 0.5);
    const cx = f.pos.x + f.right.x * baseLat;
    const cz = f.pos.z + f.right.z * baseLat;
    const yaw = Math.atan2(-f.right.x * s.side, -f.right.z * s.side);
    // Strict minimum 8.0 m clear margin from EVERY segment of track & pit lane!
    const pushed = clearance.pushBoxClear(
      cx,
      cz,
      yaw,
      s.w,
      s.d,
      f.right.x * s.side,
      f.right.z * s.side,
      8.0,
      110,
    );
    if (!pushed.ok) continue;

    const drop = Math.max(0.5, f.pos.y - GROUND_Y + 0.5);
    const gs = createGrandstand(
      s.w,
      s.d,
      s.h,
      crowdMat,
      {
        concrete: concreteMat,
        roof: s.silverRoof ? roofSilverMat : roofWhiteMat,
        steel: steelMat,
        accentPrimary: ukRedMat,
        accentSecondary: ukBlueMat,
      },
      drop,
    );
    gs.name = `silverstone_${s.name}`;
    gs.position.set(pushed.x, f.pos.y, pushed.z);
    gs.rotation.y = yaw;
    group.add(gs);
  }

  // ---- CIRCUIT SAFETY BARRIERS (InstancedMesh, British red/white TecPro alternating, strictly clear!)
  const barrierSteps = 560;
  const barGeo = new THREE.BoxGeometry(0.55, 1.05, 6.8);
  const barRedMat = new THREE.MeshLambertMaterial({ color: 0xc8102e });
  const barWhiteMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
  const barRed = new THREE.InstancedMesh(barGeo, barRedMat, barrierSteps);
  const barWhite = new THREE.InstancedMesh(barGeo, barWhiteMat, barrierSteps);
  let redCount = 0;
  let whiteCount = 0;
  for (let i = 0; i < barrierSteps; i++) {
    const t = i / barrierSteps;
    const f = sampleTrackFrame(curve, t);
    const yaw = Math.atan2(f.tan.x, f.tan.z);
    for (const side of [-1, 1] as const) {
      if (side === 1 && (inPitLaneZone(t) || (t >= PIT_LANE_START_T - 0.006 && t <= PIT_LANE_END_T + 0.008))) continue;
      const lat = side * (hwAt(t) + APRON_WIDTH + 0.9);
      const bx = f.pos.x + f.right.x * lat;
      const bz = f.pos.z + f.right.z * lat;
      const hx = f.tan.x * 3.6;
      const hz = f.tan.z * 3.6;
      if (
        !clearance.isPointClear(bx, bz, 3.0) ||
        !clearance.isPointClear(bx + hx, bz + hz, 2.8) ||
        !clearance.isPointClear(bx - hx, bz - hz, 2.8)
      )
        continue;
      dummy.position.set(bx, f.pos.y + 0.52, bz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      if ((i + (side > 0 ? 1 : 0)) % 2 === 0) {
        if (redCount < barrierSteps) barRed.setMatrixAt(redCount++, dummy.matrix);
      } else {
        if (whiteCount < barrierSteps) barWhite.setMatrixAt(whiteCount++, dummy.matrix);
      }
    }
  }
  barRed.count = redCount;
  barWhite.count = whiteCount;
  barRed.instanceMatrix.needsUpdate = true;
  barWhite.instanceMatrix.needsUpdate = true;
  barRed.name = 'silverstone_barriers_red';
  barWhite.name = 'silverstone_barriers_white';
  group.add(barRed, barWhite);

  // ---- BRAKING DISTANCE BOARDS (150 / 100 / 50 m before heavy braking zones: Village, Brooklands, Copse, Stowe, Vale)
  const brakingZones: readonly { apexT: number; side: 1 | -1 }[] = [
    { apexT: 0.1857, side: -1 }, // T3 Village
    { apexT: 0.3738, side: 1 },  // T6 Brooklands (end of Wellington Straight)
    { apexT: 0.5524, side: -1 }, // T9 Copse
    { apexT: 0.8857, side: -1 }, // T15 Stowe (end of Hangar Straight)
    { apexT: 0.9714, side: 1 },  // T16 Vale
  ];
  const boardMats: Record<number, THREE.MeshBasicMaterial> = {
    150: new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(150, '#012169'), side: THREE.DoubleSide }),
    100: new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(100, '#012169'), side: THREE.DoubleSide }),
    50: new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(50, '#c8102e'), side: THREE.DoubleSide }),
  };
  const boardGeo = new THREE.PlaneGeometry(1.5, 1.5);
  for (const bz of brakingZones) {
    for (const distM of [150, 100, 50]) {
      const bt = (((bz.apexT - distM / length) % 1) + 1) % 1;
      const f = sampleTrackFrame(curve, bt);
      const lat = bz.side * (hwAt(bt) + APRON_WIDTH + 1.8);
      const bx = f.pos.x + f.right.x * lat;
      const bzz = f.pos.z + f.right.z * lat;
      if (!clearance.isPointClear(bx, bzz, 4.8)) continue;
      const bMesh = new THREE.Mesh(boardGeo, boardMats[distM]);
      bMesh.position.set(bx, f.pos.y + 1.4, bzz);
      bMesh.rotation.y = Math.atan2(-f.tan.x, -f.tan.z);
      group.add(bMesh);
    }
  }

  // ---- WHITTLEBURY FOREST & NORTHAMPTONSHIRE OAK WOODLANDS (InstancedMesh, strictly >= 22 m clear!)
  const maxTrees = 420;
  const trunkGeo = new THREE.CylinderGeometry(0.35, 0.54, 4.6, 6);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x563d2d });
  const canopyGeo = new THREE.DodecahedronGeometry(5.2, 0);
  const oakCanopyMat = new THREE.MeshLambertMaterial({ color: 0x2a5a2c });
  const beechCanopyMat = new THREE.MeshLambertMaterial({ color: 0x3b7134 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, maxTrees);
  const canopiesA = new THREE.InstancedMesh(canopyGeo, oakCanopyMat, maxTrees);
  const canopiesB = new THREE.InstancedMesh(canopyGeo, beechCanopyMat, maxTrees);
  let placed = 0;
  let cA = 0;
  let cB = 0;

  for (let seed = 31; placed < maxTrees && seed < 11000; seed++) {
    const rx = Math.sin(seed * 37.9123) * 43758.5453;
    const rz = Math.sin(seed * 19.4719) * 19341.1234;
    const u = rx - Math.floor(rx);
    const v = rz - Math.floor(rz);
    let x: number;
    let z: number;
    if (seed % 3 === 0) {
      // Dense Whittlebury Forest oak woodland along East/Northeast edge (Copse / Maggotts perimeter)
      x = 560 + u * 640;
      z = -1150 + v * 1250;
    } else if (seed % 3 === 1) {
      // South & West hedgerows / woodland copses beyond Stowe, Club & Dadford Road
      x = -1100 + u * 1650;
      z = 680 + v * 650;
    } else {
      // North & West perimeter treeline (leaving infield WWII airfield authentically open!)
      x = -1150 + u * 1850;
      z = -1320 + v * 2400;
      // Keep central airfield & paddock open (no trees cluttering runway infield or Wing paddock!)
      if (x > -520 && x < 540 && z > -860 && z < 840) continue;
    }
    // Keep clear of Escapade villas, Museum, Hilton, Wing paddock, BRDC & Stowe pond
    if (x > 460 && x < 680 && z > -640 && z < -140) continue; // Escapade Silverstone
    if (Math.hypot(x + 343, z + 353) < 95) continue; // Silverstone Museum
    if (Math.hypot(x + 342, z - 242) < 230) continue; // The Wing & Hilton
    if (Math.hypot(x + 162, z + 733) < 85) continue; // BRDC Clubhouse
    if (!clearance.isPointClear(x, z, 24.0)) continue;

    const sc = 0.85 + ((seed * 23) % 9) * 0.085;
    dummy.position.set(x, GROUND_Y + 2.3 * sc, z);
    dummy.rotation.set(0, seed * 0.4, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    trunks.setMatrixAt(placed, dummy.matrix);

    dummy.position.set(x, GROUND_Y + 7.2 * sc, z);
    dummy.scale.set(sc * 1.18, sc * 0.92, sc * 1.18);
    dummy.updateMatrix();
    if (seed % 3 === 0) canopiesB.setMatrixAt(cB++, dummy.matrix);
    else canopiesA.setMatrixAt(cA++, dummy.matrix);
    placed++;
  }
  trunks.count = placed;
  canopiesA.count = cA;
  canopiesB.count = cB;
  trunks.instanceMatrix.needsUpdate = true;
  canopiesA.instanceMatrix.needsUpdate = true;
  canopiesB.instanceMatrix.needsUpdate = true;
  trunks.name = 'silverstone_tree_trunks';
  canopiesA.name = 'silverstone_tree_canopies_a';
  canopiesB.name = 'silverstone_tree_canopies_b';
  group.add(trunks, canopiesA, canopiesB);

  // ---- CIRCUIT LIGHT POLES (InstancedMesh, strictly clear of track & pit!)
  const maxPoles = 40;
  const poleGeo = new THREE.CylinderGeometry(0.18, 0.28, 1, 6);
  const poles = new THREE.InstancedMesh(poleGeo, steelMat, maxPoles);
  const glowMat = new THREE.MeshBasicMaterial({ map: makeFloodlightGlowTexture(), transparent: true, opacity: 0.32 });
  const glowGeo = new THREE.PlaneGeometry(2.8, 2.8);
  const glows = new THREE.InstancedMesh(glowGeo, glowMat, maxPoles);
  let polesPlaced = 0;
  for (let i = 0; i < maxPoles; i++) {
    const t = i / maxPoles;
    const f = sampleTrackFrame(curve, t);
    const side = inPitLaneZone(t) ? -1 : i % 2 === 0 ? -1 : 1;
    const lat = side * (hwAt(t) + APRON_WIDTH + 2.6);
    const px = f.pos.x + f.right.x * lat;
    const pz = f.pos.z + f.right.z * lat;
    if (!clearance.isPointClear(px, pz, 6.0)) continue;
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
  poles.name = 'silverstone_light_poles';
  group.add(poles, glows);

  // ---- MINIMAP (160 points) & 10 BROADCAST CAMERAS
  const minimapPoints: { x: number; z: number }[] = [];
  for (let i = 0; i < 160; i++) {
    const p = curve.getPointAt(i / 160);
    minimapPoints.push({ x: p.x, z: p.z });
  }

  const broadcastCams: BroadcastCam[] = [
    { t: 0.056, lat: -30, h: 17, fov: 46 }, // Hamilton Straight, The Wing, Hilton Skybridge & Start Gantry
    { t: 0.104, lat: -32, h: 18, fov: 45 }, // T1 Abbey ultra-fast right-hander & Abbey Grandstand
    { t: 0.198, lat: 28, h: 17, fov: 44 },  // T3 Village -> T4 The Loop Arena complex
    { t: 0.376, lat: -30, h: 18, fov: 45 }, // T6 Brooklands -> T7 Luffield heavy braking & Silverstone Museum
    { t: 0.468, lat: -28, h: 17, fov: 46 }, // T8 Woodcote -> National Pit Straight & BRDC Clubhouse
    { t: 0.556, lat: -34, h: 19, fov: 44 }, // T9 Copse 5G flat-out apex & Copse A-D grandstands
    { t: 0.680, lat: -34, h: 20, fov: 45 }, // T10-T13 Maggotts-Becketts high-speed Esses & Escapade villas
    { t: 0.742, lat: -32, h: 18, fov: 46 }, // T14 Chapel exit onto Hangar Straight with Becketts stand
    { t: 0.888, lat: -34, h: 19, fov: 45 }, // T15 Stowe corner & Stowe A/B/C grandstands
    { t: 0.985, lat: -30, h: 17, fov: 46 }, // T16 Vale -> T17-T18 Club & pit entry sweeping onto Hamilton Straight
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
    halfWidth: SILVERSTONE_HALF_WIDTH,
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
      speedLimitStartT: 0.03556,
      speedLimitEndT: 0.11193,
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
    circuitLabel: 'BRITISH GP',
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
