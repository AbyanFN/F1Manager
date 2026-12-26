import * as THREE from 'three';
import {
  MONTREAL_HALF_WIDTH,
  MONTREAL_KERB_WIDTH,
  MONTREAL_SPEED_BINS,
  buildMontrealTrackProfile,
} from '../sim/montrealGeometry';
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
} from './trackShared';

/**
 * Circuit Gilles Villeneuve (Canadian GP, Round 7, DAY, Sprint Weekend).
 * 1:1 centreline from OpenStreetMap relation 284595 / way 136717490 (4,361 m, 14 turns: 6L / 8R,
 * clockwise, 70 laps) on Île Notre-Dame, Parc Jean-Drapeau, Montreal, Canada.
 *
 * Verified against Esri World Imagery z16/z18/z19 satellite overlays:
 *  - Variable asphalt width (10.8-14.0 m) via `getHalfWidthAt(t)`.
 *  - LEFT-hand (-1) pit lane (`fastLaneOffset -11.6`, `boxLaneOffset -17.2`) & 2019 L'Espace
 *    Paddock Building (326 m x 27 m, centred at t = 0.0286, front facade at -21.8 m, OSM 42229671).
 *  - Iconic landmarks: Wall of Champions ("BIENVENUE AU QUÉBEC"), La Biosphère geodesic dome
 *    (OSM 26288030), Casino de Montréal (Expo 67 Pavilions, OSM 26698931/439917766), Bassin
 *    Olympique (OSM 129924946), Lac des Régates & Plage Jean-Doré, Pont de la Concorde &
 *    Passerelle du Cosmos bridges, and Downtown Montreal skyline across the St. Lawrence River.
 *  - Strict zero-intrusion clearance checks (`createTrackClearanceHelper`) on every grandstand,
 *    bridge pier, barrier, braking board, light pole, and parkland tree so the track is 100% clear.
 */
const LINE_WIDTH = 0.28;
const KERB_WIDTH = MONTREAL_KERB_WIDTH;
const APRON_WIDTH = 5.0; // Kept <= 5.0 m so parallel T10 Hairpin legs (32 m c-to-c) stay strictly separated
const SKIRT_WIDTH = 20;
const GROUND_Y = 0.65; // Below lowest track elevation (+1.8 m) and above river surface
const WATER_Y = -0.35;
const SAMPLES = 1300;
const SF_T = 0.06;

// LEFT-hand (-1) pit lane along East side of main straight (between track & Bassin Olympique)
// Verified on OSM 413000959 & Esri z19 sat-sf-zoom.jpg: pit wall -8.0m, fast -11.6m, box -17.2m, paddock front -21.8m
const PIT_LANE_START_T = 0.974;
const PIT_LANE_END_T = 0.108;
const PIT_WALL_START_T = 0.002;
const PIT_WALL_END_T = 0.088;
const PIT_INNER_LAT = -8.0;
const PIT_FAST_LAT = -11.6;
const PIT_BOX_LAT = -17.2;
const PIT_OUTER_LAT = -21.4;
const inPitLaneZone = (t: number) => t >= PIT_LANE_START_T || t <= PIT_LANE_END_T;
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
    // Top face (+Y)
    idx.push(b + 2, b + 3, b + 7, b + 2, b + 7, b + 6);
    // Left face (-right)
    idx.push(b + 0, b + 2, b + 6, b + 0, b + 6, b + 4);
    // Right face (+right)
    idx.push(b + 1, b + 5, b + 7, b + 1, b + 7, b + 3);
    vBase += 8;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Builds a horizontal polygon mesh in XZ from `[x, z]` vertices (flat at `y`, normal `+Y`). */
function buildFlatPolygonMesh(
  ptsXZ: readonly [number, number][],
  y: number,
  mat: THREE.Material,
  name: string,
): THREE.Mesh {
  const shape = new THREE.Shape();
  // In ShapeGeometry rotated by -PI/2 around X: (sx, sy, 0) -> (sx, 0, -sy), so set sy = -z!
  shape.moveTo(ptsXZ[0][0], -ptsXZ[0][1]);
  for (let i = 1; i < ptsXZ.length; i++) shape.lineTo(ptsXZ[i][0], -ptsXZ[i][1]);
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = y;
  mesh.name = name;
  return mesh;
}

/** Checks if a 2D point `(x, z)` lies inside a closed polygon `ptsXZ`. */
function pointInPoly(x: number, z: number, poly: readonly [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1];
    const xj = poly[j][0], zj = poly[j][1];
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

// Île Notre-Dame landmass polygon in game space (verified against sat-circuit.jpg & OSM coastline)
const ILE_NOTRE_DAME_POLY: readonly [number, number][] = [
  [-172, -1045], [-60, -1045], [50, -740], [160, -340], [260, 120], [348, 520],
  [380, 965], [275, 1025], [85, 930], [-95, 760], [-235, 520], [-290, 220],
  [-305, -160], [-285, -440], [-200, -760], [-185, -960],
];

// Île Sainte-Hélène west landmass (across Chenal Le Moyne, housing La Biosphère & Parc Jean-Drapeau)
const ILE_SAINTE_HELENE_POLY: readonly [number, number][] = [
  [-740, -1240], [-360, -1180], [-348, -860], [-375, -540], [-420, -240], [-560, -120],
  [-790, -260], [-820, -780],
];

// Bassin Olympique water polygon (1976 Olympic rowing basin, East of Casino Straight & Paddock)
const BASSIN_OLYMPIQUE_POLY: readonly [number, number][] = [
  [-18, -1240], [115, -1240], [492, 860], [362, 880], [326, 650], [322, 420],
  [248, 80], [156, -360], [45, -775],
];

// East Saint-Lambert Seaway Dyke separating Bassin Olympique & St. Lawrence Seaway
const SEAWAY_DYKE_POLY: readonly [number, number][] = [
  [125, -1340], [210, -1340], [600, 1060], [500, 1060],
];

// Lac des Régates (infield lake behind GS1 & south of Casino de Montréal, verified on sat-circuit.jpg)
const LAC_DES_REGATES_POLY: readonly [number, number][] = [
  [30, 175], [148, 175], [176, 360], [196, 560], [172, 742], [118, 765],
  [58, 705], [32, 620], [55, 510], [15, 390], [4, 265],
];

export function createMontrealTrack(): BahrainTrack {
  const group = new THREE.Group();
  const profile = buildMontrealTrackProfile();
  const { curve, length, curvatureProfile, getHalfWidthAt } = profile;
  const SPEED_BINS = MONTREAL_SPEED_BINS;

  const hwAt = (t: number) => getHalfWidthAt(t);
  // Dense 1000-sample (~4.3 m) clearance checker covering entire track + LEFT pit lane!
  const clearance = createTrackClearanceHelper(
    curve,
    hwAt,
    KERB_WIDTH,
    { entryT: PIT_LANE_START_T, exitT: PIT_LANE_END_T, fastLat: PIT_FAST_LAT, boxLat: PIT_BOX_LAT },
    1000,
  );

  // ---- Shared Materials & Canadian GP Parc Jean-Drapeau Palette
  const asphaltTex = makeAsphaltTexture('#2e333c', 0.088);
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    roughness: 0.72,
    metalness: 0.1,
  });
  const pitAsphaltMat = new THREE.MeshStandardMaterial({
    map: makeAsphaltTexture('#262b33', 0.075),
    roughness: 0.78,
    metalness: 0.06,
  });
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const kerbMat = new THREE.MeshLambertMaterial({
    map: makeKerbTexture('#d91e28', '#f8fafc'), // Signature Canadian red & white kerbs
  });
  const runoffMat = new THREE.MeshLambertMaterial({
    map: makeRunoffTexture('#78808a', '#c8102e', '#f8fafc', '#4a7a3e', '#949ba4'),
  });
  const groundTex = makeGroundTexture('#4a763a', 'rgba(130,178,96,0.12)', 'rgba(26,56,24,0.14)');
  groundTex.repeat.set(48, 48);
  const groundMat = new THREE.MeshLambertMaterial({ map: groundTex });
  const skirtMat = new THREE.MeshLambertMaterial({ color: 0x456b38 });

  const riverMat = new THREE.MeshStandardMaterial({
    color: 0x164a66,
    roughness: 0.24,
    metalness: 0.42,
  });
  const basinWaterMat = new THREE.MeshStandardMaterial({
    color: 0x103c52,
    roughness: 0.2,
    metalness: 0.48,
  });
  const lakeWaterMat = new THREE.MeshStandardMaterial({
    color: 0x1d5f68,
    roughness: 0.22,
    metalness: 0.36,
  });
  const sandMat = new THREE.MeshLambertMaterial({ color: 0xdccaa1 });

  const concreteMat = new THREE.MeshLambertMaterial({ color: 0xd6dce4 });
  const darkConcreteMat = new THREE.MeshLambertMaterial({ color: 0x64748b });
  const roofWhiteMat = new THREE.MeshLambertMaterial({ color: 0xf5f7fa });
  const roofSilverMat = new THREE.MeshLambertMaterial({ color: 0xcbd5e1 });
  const steelMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
  const cedarWoodMat = new THREE.MeshLambertMaterial({ color: 0x9c6638 }); // 2019 L'Espace Paddock warm cedar timber
  const glassMat = new THREE.MeshLambertMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.52 });
  const canadaRedMat = new THREE.MeshLambertMaterial({ color: 0xd80621 });
  const quebecBlueMat = new THREE.MeshLambertMaterial({ color: 0x003da5 });
  const crowdMat = new THREE.MeshLambertMaterial({
    map: makeCrowdTexture(['#d80621', '#f8fafc', '#003da5', '#f59e0b', '#10b981', '#0ea5e9', '#ef4444']),
    side: THREE.DoubleSide,
  });

  const dummy = new THREE.Object3D();

  // ---- St. Lawrence River Base Water & Île Notre-Dame / Île Sainte-Hélène Landmasses
  const river = new THREE.Mesh(new THREE.PlaneGeometry(5200, 5600), riverMat);
  river.rotation.x = -Math.PI / 2;
  river.position.set(-100, WATER_Y, 0);
  river.name = 'montreal_st_lawrence_river';
  group.add(river);

  group.add(buildFlatPolygonMesh(ILE_NOTRE_DAME_POLY, GROUND_Y, groundMat, 'montreal_ile_notre_dame'));
  group.add(buildFlatPolygonMesh(ILE_SAINTE_HELENE_POLY, GROUND_Y + 0.15, groundMat, 'montreal_ile_sainte_helene'));
  group.add(buildFlatPolygonMesh(SEAWAY_DYKE_POLY, GROUND_Y + 0.25, groundMat, 'montreal_seaway_dyke'));

  // Far-west Montreal mainland shore & Far-east South Shore (Saint-Lambert)
  const westShore = new THREE.Mesh(new THREE.PlaneGeometry(1800, 5600), groundMat);
  westShore.rotation.x = -Math.PI / 2;
  westShore.position.set(-1780, GROUND_Y + 0.4, 0);
  westShore.name = 'montreal_west_mainland';
  group.add(westShore);

  const eastShore = new THREE.Mesh(new THREE.PlaneGeometry(1600, 5600), groundMat);
  eastShore.rotation.x = -Math.PI / 2;
  eastShore.position.set(1620, GROUND_Y + 0.3, 0);
  eastShore.name = 'montreal_south_shore';
  group.add(eastShore);

  // ---- LANDMARK 4A: Bassin Olympique (1976 Olympic Rowing Basin, East of Casino Straight & Paddock)
  group.add(buildFlatPolygonMesh(BASSIN_OLYMPIQUE_POLY, WATER_Y + 0.12, basinWaterMat, 'montreal_bassin_olympique'));
  // Rowing course lane buoys (InstancedMesh) & Olympic finish tower on east dyke
  const buoyGeo = new THREE.SphereGeometry(0.65, 6, 5);
  const buoyMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
  const buoys = new THREE.InstancedMesh(buoyGeo, buoyMat, 60);
  for (let i = 0; i < 60; i++) {
    const laneIdx = i % 3;
    const rowIdx = Math.floor(i / 3);
    const u = rowIdx / 19;
    const bx = 52 + u * 355 + (laneIdx - 1) * 18;
    const bz = -1080 + u * 1820;
    dummy.position.set(bx, WATER_Y + 0.25, bz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    buoys.setMatrixAt(i, dummy.matrix);
  }
  buoys.instanceMatrix.needsUpdate = true;
  group.add(buoys);

  // Bassin Olympique concrete finish/judges tower near south end (x=468, z=430)
  const rowingTower = new THREE.Group();
  rowingTower.position.set(468, GROUND_Y, 430);
  const rtBase = new THREE.Mesh(new THREE.BoxGeometry(14, 16, 26), concreteMat);
  rtBase.position.y = 8;
  const rtGlass = new THREE.Mesh(new THREE.BoxGeometry(15, 5.5, 22), glassMat);
  rtGlass.position.y = 14.5;
  const rtRoof = new THREE.Mesh(new THREE.BoxGeometry(17, 1.2, 29), roofWhiteMat);
  rtRoof.position.y = 18.2;
  rowingTower.add(rtBase, rtGlass, rtRoof);
  rowingTower.name = 'montreal_olympic_basin_tower';
  group.add(rowingTower);

  // ---- LANDMARK 4B: Lac des Régates & Plage Jean-Doré (Infield Lake + Sandy Crescent Beach)
  group.add(buildFlatPolygonMesh(LAC_DES_REGATES_POLY, GROUND_Y + 0.08, lakeWaterMat, 'montreal_lac_des_regates'));
  // Sandy crescent beach along south-west edge of Lac des Régates (clean Y separation = zero z-fighting!)
  const beachDisc = new THREE.Mesh(buildWobbleDiscGeometry(40, 58, 28, 0.12, 4), sandMat);
  beachDisc.position.set(92, GROUND_Y + 0.18, 696);
  beachDisc.rotation.y = 0.28;
  beachDisc.name = 'montreal_plage_jean_dore';
  group.add(beachDisc);

  // ---- Main Track Asphalt, White Lines, Selective Kerbs, Run-Off Aprons & Grounded Embankment Skirts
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
  roadMesh.name = 'montreal_asphalt';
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
      skip: side === -1 ? inPitLaneZone : undefined,
    });
    group.add(new THREE.Mesh(lineGeo, lineMat));

    const kerbGeo = buildRibbonGeometry(curve, {
      samples: SAMPLES,
      lengthM: length,
      uvLenM: 4.0,
      latLeft: (t) => (side === 1 ? hwAt(t) + 0.06 : -hwAt(t) - KERB_WIDTH),
      latRight: (t) => (side === 1 ? hwAt(t) + KERB_WIDTH : -hwAt(t) - 0.06),
      yLeft: () => 0.095,
      yRight: () => 0.095,
      skip: (t) => {
        if (side === -1 && inPitLaneZone(t)) return true;
        const bin = Math.floor((((t % 1) + 1) % 1) * SPEED_BINS);
        return Math.abs(curvatureProfile[bin]) < 0.042;
      },
    });
    group.add(new THREE.Mesh(kerbGeo, kerbMat));

    const apronGeo = buildRibbonGeometry(curve, {
      samples: SAMPLES,
      lengthM: length,
      uvLenM: 16,
      latLeft: (t) => (side === 1 ? hwAt(t) + 0.04 : -hwAt(t) - APRON_WIDTH),
      latRight: (t) => (side === 1 ? hwAt(t) + APRON_WIDTH : -hwAt(t) - 0.04),
      yLeft: () => 0.02,
      yRight: () => 0.02,
      skip: side === -1 ? inPitLaneZone : undefined,
    });
    group.add(new THREE.Mesh(apronGeo, runoffMat));

    // Skip inner skirt right inside the tight T10 Hairpin parallel legs (0.64..0.72, side +1) so skirts never cross!
    const skirtGeo = buildRibbonGeometry(curve, {
      samples: Math.floor(SAMPLES / 2),
      lengthM: length,
      uvLenM: 34,
      latLeft: (t) => (side === 1 ? hwAt(t) + APRON_WIDTH - 0.2 : -hwAt(t) - APRON_WIDTH - SKIRT_WIDTH),
      latRight: (t) => (side === 1 ? hwAt(t) + APRON_WIDTH + SKIRT_WIDTH : -hwAt(t) - APRON_WIDTH + 0.2),
      yLeft: (t) => (side === 1 ? 0.0 : GROUND_Y - curve.getPointAt(t).y),
      yRight: (t) => (side === 1 ? GROUND_Y - curve.getPointAt(t).y : 0.0),
      skip: (t) =>
        (side === -1 && inPitLaneZone(t)) ||
        (side === 1 && t >= 0.635 && t <= 0.725),
    });
    group.add(new THREE.Mesh(skirtGeo, skirtMat));
  }

  // ---- Start/Finish Checkered Line, 22 Grid Boxes & Overhead Canadian GP Start Gantry
  const sfFrame = sampleTrackFrame(curve, SF_T);
  const sfHW = hwAt(SF_T);
  const sfLine = new THREE.Mesh(
    new THREE.PlaneGeometry(sfHW * 2, 2.2),
    new THREE.MeshBasicMaterial({ map: makeCheckeredLineTexture() }),
  );
  sfLine.rotation.x = -Math.PI / 2;
  sfLine.rotation.z = Math.atan2(sfFrame.tan.x, sfFrame.tan.z);
  sfLine.position.set(sfFrame.pos.x, sfFrame.pos.y + 0.088, sfFrame.pos.z);
  group.add(sfLine);

  const gridBoxGeo = new THREE.PlaneGeometry(2.3, 0.3);
  const gridInst = new THREE.InstancedMesh(gridBoxGeo, lineMat, 22);
  for (let i = 0; i < 22; i++) {
    const offsetM = 14 + i * 8;
    const gt = (1 + SF_T - offsetM / length) % 1;
    const f = sampleTrackFrame(curve, gt);
    const lat = i % 2 === 0 ? -2.4 : 2.4;
    dummy.position.set(f.pos.x + f.right.x * lat, f.pos.y + 0.085, f.pos.z + f.right.z * lat);
    dummy.rotation.set(-Math.PI / 2, 0, Math.atan2(f.tan.x, f.tan.z));
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    gridInst.setMatrixAt(i, dummy.matrix);
  }
  gridInst.instanceMatrix.needsUpdate = true;
  group.add(gridInst);

  const gantry = new THREE.Group();
  gantry.name = 'montreal_start_gantry';
  gantry.position.set(sfFrame.pos.x, sfFrame.pos.y, sfFrame.pos.z);
  gantry.rotation.y = Math.atan2(sfFrame.tan.x, sfFrame.tan.z);
  // Span cleanly over BOTH main track AND left-hand pit lane:
  // Local +X = LEFT (-right), Local -X = RIGHT (+right).
  // Left post sits at +22.6 m (anchored cleanly beside Race Control Tower, outside pit boxes!);
  // Right post sits at -11.2 m (outside right kerb & apron!).
  const gLeftX = 22.6;
  const gRightX = -(sfHW + KERB_WIDTH + 3.2);
  const gSpan = gLeftX - gRightX;
  const gMidX = (gLeftX + gRightX) * 0.5;
  const gDrop = sfFrame.pos.y - GROUND_Y + 0.5;
  const gCross = new THREE.Mesh(new THREE.BoxGeometry(gSpan, 1.5, 2.0), new THREE.MeshLambertMaterial({ color: 0x111827 }));
  gCross.position.set(gMidX, 7.4, 0);
  const gAccent = new THREE.Mesh(new THREE.BoxGeometry(gSpan + 0.3, 0.3, 2.2), canadaRedMat);
  gAccent.position.set(gMidX, 8.22, 0);
  const sfBannerTex = makeBannerTexture('GRAND PRIX DU CANADA · MONTRÉAL 2026', '#0f172a', '#ffffff', '#d80621');
  const gSignBack = new THREE.Mesh(new THREE.PlaneGeometry(14.5, 1.85), new THREE.MeshBasicMaterial({ map: sfBannerTex }));
  gSignBack.position.set(0, 7.4, -1.06);
  gSignBack.rotation.y = Math.PI;
  const gSignFront = new THREE.Mesh(new THREE.PlaneGeometry(14.5, 1.85), new THREE.MeshBasicMaterial({ map: sfBannerTex }));
  gSignFront.position.set(0, 7.4, 1.06);
  const gPostH = 8.2 + gDrop;
  const gPostL = new THREE.Mesh(new THREE.BoxGeometry(0.95, gPostH, 1.15), steelMat);
  gPostL.position.set(gLeftX, 8.2 - gPostH * 0.5, 0);
  const gPostR = new THREE.Mesh(new THREE.BoxGeometry(0.95, gPostH, 1.15), steelMat);
  gPostR.position.set(gRightX, 8.2 - gPostH * 0.5, 0);
  gantry.add(gCross, gAccent, gSignBack, gSignFront, gPostL, gPostR);

  const lightMats: THREE.MeshBasicMaterial[] = [];
  for (let i = 0; i < 5; i++) {
    const lm = new THREE.MeshBasicMaterial({ color: 0x1e293b });
    lightMats.push(lm);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.1, 0.45), steelMat);
    housing.position.set((i - 2) * 1.4, 6.35, -0.9);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.82, 0.2), lm);
    bulb.position.set((i - 2) * 1.4, 6.35, -1.14);
    gantry.add(housing, bulb);
  }
  group.add(gantry);

  // ---- LEFT-SIDE (-1) PIT LANE, SOLID 3D PIT WALL & 2019 L'ESPACE PADDOCK BUILDING (OSM 42229671)
  const pitGeo = buildRibbonGeometry(curve, {
    samples: 220,
    lengthM: length,
    uvLenM: 18,
    latLeft: () => PIT_OUTER_LAT - 44.0, // Continuous concrete/asphalt paddock apron reaching Bassin Olympique quay
    latRight: (t) => -hwAt(t) + 0.12,
    yLeft: () => 0.03,
    yRight: () => 0.03,
    skip: (t) => !inPitLaneZone(t),
  });
  const pitMesh = new THREE.Mesh(pitGeo, pitAsphaltMat);
  pitMesh.name = 'montreal_pit_lane';
  group.add(pitMesh);

  // Solid pit quay skirt down to WATER_Y along Bassin Olympique edge
  const pitSkirtGeo = buildRibbonGeometry(curve, {
    samples: 100,
    lengthM: length,
    uvLenM: 28,
    latLeft: () => PIT_OUTER_LAT - 46.5,
    latRight: () => PIT_OUTER_LAT - 43.8,
    yLeft: (t) => WATER_Y - curve.getPointAt(t).y,
    yRight: () => 0.03,
    skip: (t) => !inPitLaneZone(t),
  });
  group.add(new THREE.Mesh(pitSkirtGeo, darkConcreteMat));

  // Solid 3D Pit Wall at PIT_INNER_LAT (-8.0 m)
  const pitWallBodyGeo = buildSolidWallGeometry(curve, 200, PIT_INNER_LAT, 0.38, 1.12, inPitWallZone);
  group.add(new THREE.Mesh(pitWallBodyGeo, concreteMat));
  const pitWallCapGeo = buildRibbonGeometry(curve, {
    samples: 160,
    lengthM: length,
    uvLenM: 10,
    latLeft: () => PIT_INNER_LAT - 0.4,
    latRight: () => PIT_INNER_LAT + 0.4,
    yLeft: () => 1.15,
    yRight: () => 1.15,
    skip: (t) => !inPitWallZone(t),
  });
  group.add(new THREE.Mesh(pitWallCapGeo, canadaRedMat));

  // 11 Team Boxes aligned along the 326 m 2019 Paddock Building (t = 0.004 .. 0.062)
  const boxStartT = 0.004;
  const boxEndT = 0.062;
  const teamBoxes: Record<string, number> = {};
  DEFAULT_GARAGE_TEAMS.forEach((tm, idx) => {
    const u = idx / (DEFAULT_GARAGE_TEAMS.length - 1);
    teamBoxes[tm.code] = boxStartT + (boxEndT - boxStartT) * u;
  });

  // 2019 L'Espace Paddock Building: OSM 42229671 centre t = 0.030, length 308 m, depth 27 m, front -23.0 m
  // (1.2 m buffer outside pit-box safety margin so overhangs stay 100% clear of the pit corridor!)
  // Local axes when rotation.y = atan2(tan.x, tan.z): +Z = forward (tan), +X = LEFT (-right), -X = RIGHT (+right, towards track!)
  const paddockCenterT = 0.0305;
  const pf = sampleTrackFrame(curve, paddockCenterT);
  const padDrop = Math.max(0.5, pf.pos.y - GROUND_Y + 0.6);
  const pitGroup = new THREE.Group();
  pitGroup.name = 'montreal_espace_paddock_2019';
  pitGroup.position.set(pf.pos.x + pf.right.x * -36.8, pf.pos.y, pf.pos.z + pf.right.z * -36.8);
  pitGroup.rotation.y = Math.atan2(pf.tan.x, pf.tan.z);

  const padLen = 308;
  const padDepth = 27;
  // Grounded plinth
  const padPlinth = new THREE.Mesh(new THREE.BoxGeometry(padDepth + 1.5, padDrop + 0.4, padLen + 2), darkConcreteMat);
  padPlinth.position.set(0.4, -padDrop * 0.5 + 0.1, 0);
  // Main 3-story architectural body (concrete lower + glass Paddock Club middle + cantilevered timber/white roof)
  // Ground floor set back behind real V4-02 recessed garage bays (pit is on the LEFT of the track).
  const BAY_FACADE_X = -padDepth * 0.5; // -13.5 local => lat -23.3 m
  const BAY_DEPTH = 7.2;
  const BAY_HEIGHT = 4.0;
  const WALL_HEIGHT = 5.1;
  const GARAGE_FACADE_LAT = -36.8 + padDepth * 0.5; // -23.3 m
  const lowerBackFrontX = BAY_FACADE_X + BAY_DEPTH + 0.1;
  const lowerBackDepth = padDepth * 0.5 - lowerBackFrontX;
  const padLower = new THREE.Mesh(
    new THREE.BoxGeometry(lowerBackDepth, WALL_HEIGHT, padLen),
    concreteMat,
  );
  padLower.position.set(lowerBackFrontX + lowerBackDepth * 0.5, WALL_HEIGHT * 0.5, 0);
  const padMidGlass = new THREE.Mesh(new THREE.BoxGeometry(padDepth + 0.4, 4.2, padLen - 6), glassMat);
  padMidGlass.position.set(-0.1, 7.6, 0);
  const padCedarDeck = new THREE.Mesh(new THREE.BoxGeometry(padDepth + 2.0, 0.8, padLen + 1), cedarWoodMat);
  padCedarDeck.position.set(-0.6, 5.5, 0);
  const padUpperBody = new THREE.Mesh(new THREE.BoxGeometry(padDepth - 1.5, 3.6, padLen - 12), roofSilverMat);
  padUpperBody.position.set(0.5, 11.4, 0);
  const padRoofCanopy = new THREE.Mesh(new THREE.BoxGeometry(padDepth + 4.4, 0.9, padLen + 4), roofWhiteMat);
  padRoofCanopy.position.set(-1.3, 13.6, 0);
  const padCedarSoffit = new THREE.Mesh(new THREE.BoxGeometry(padDepth + 4.0, 0.35, padLen + 2), cedarWoodMat);
  padCedarSoffit.position.set(-1.2, 13.05, 0);
  const padRedAccent = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.55, padLen + 4.2), canadaRedMat);
  padRedAccent.position.set(-padDepth * 0.5 - 3.6, 13.6, 0);
  pitGroup.add(padPlinth, padLower, padMidGlass, padCedarDeck, padUpperBody, padRoofCanopy, padCedarSoffit, padRedAccent);

  // Vertical glass-facade mullions along the facade
  const mulGeo = new THREE.BoxGeometry(0.45, 8.0, 0.8);
  for (let z = -142; z <= 142; z += 15) {
    const m = new THREE.Mesh(mulGeo, steelMat);
    m.position.set(-padDepth * 0.5 - 0.35, 9.4, z);
    pitGroup.add(m);
  }

  // Race Control Tower at the south (S/F) end of L'Espace Paddock
  const rcTower = new THREE.Mesh(new THREE.BoxGeometry(16, 18.5 - WALL_HEIGHT, 26), concreteMat); // above the garages
  rcTower.position.set(-3.5, (18.5 + WALL_HEIGHT) * 0.5, 136);
  const rcGlass = new THREE.Mesh(new THREE.BoxGeometry(16.6, 4.2, 22), glassMat);
  rcGlass.position.set(-3.5, 15.2, 136);
  const rcRoof = new THREE.Mesh(new THREE.BoxGeometry(18.5, 1.0, 29), roofWhiteMat);
  rcRoof.position.set(-3.5, 18.8, 136);
  pitGroup.add(rcTower, rcGlass, rcRoof);

  // Rooftop Grand Prix du Canada sign facing the track (-X local = +right = towards track!)
  const roofSignTex = makeBannerTexture('CIRCUIT GILLES VILLENEUVE · MONTRÉAL', '#0f172a', '#ffffff', '#d80621');
  const roofSign = new THREE.Mesh(new THREE.PlaneGeometry(118, 5.6), new THREE.MeshBasicMaterial({ map: roofSignTex }));
  roofSign.rotation.y = -Math.PI / 2;
  roofSign.position.set(-padDepth * 0.5 - 3.5, 16.9, 0);
  for (const sz of [-44, 0, 44]) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.0, 0.5), steelMat);
    st.position.set(-padDepth * 0.5 - 3.0, 15.1, sz);
    pitGroup.add(st);
  }
  pitGroup.add(roofSign);

  // Rear white team hospitality pavilions lined up along Bassin Olympique edge (+X local = East, verified on sat-sf-zoom.jpg!)
  for (let i = 0; i < 10; i++) {
    const hz = -132 + i * 29.2;
    const hosp = new THREE.Mesh(new THREE.BoxGeometry(11.5, 6.2, 20), roofWhiteMat);
    hosp.position.set(22.5, 3.1, hz);
    const hWin = new THREE.Mesh(new THREE.BoxGeometry(11.8, 2.0, 17), glassMat);
    hWin.position.set(22.5, 4.3, hz);
    pitGroup.add(hosp, hWin);
  }
  group.add(pitGroup);

  // Shared V4-02 garage bay row aligned to `teamBoxes` (pit on LEFT, rotated 180° so +X faces track)
  const bayZ: number[] = [];
  DEFAULT_GARAGE_TEAMS.forEach((tm) => {
    bayZ.push(-((teamBoxes[tm.code] - paddockCenterT) * length));
  });
  const garageRow = buildTeamGarageBays({
    teams: DEFAULT_GARAGE_TEAMS,
    bayZ,
    bayWidth: 15.0,
    bayDepth: BAY_DEPTH,
    bayHeight: BAY_HEIGHT,
    wallHeight: WALL_HEIGHT,
    rowMinZ: -padLen * 0.5,
    rowMaxZ: padLen * 0.5,
    boxLaneDistance: Math.abs(GARAGE_FACADE_LAT - PIT_BOX_LAT),
    stallSpanM: GARAGE_BAY_SPAN_M,
    nameplateWidth: 20.0,
    nameplateHeight: 0.9,
    nameplateY: 4.58,
    facadeColor: 0xd6dce4,
    namePrefix: 'montreal_pit',
  });
  garageRow.position.set(BAY_FACADE_X + 0.18, 0, 0);
  garageRow.rotation.y = Math.PI;
  pitGroup.add(garageRow);

  // ---- LANDMARK 1: THE WALL OF CHAMPIONS ("BIENVENUE AU QUÉBEC") — Right (+1) outside of T14 exit!
  // Built as a clean straight concrete wall tangent to T14 exit (t = 0.971..0.982) safely outside kerb (+8.8 m)
  const wocStartT = 0.970;
  const wocEndT = 0.982;
  const wocMidT = (wocStartT + wocEndT) * 0.5;
  const wocF = sampleTrackFrame(curve, wocMidT);
  const wocLat = hwAt(wocMidT) + KERB_WIDTH + 2.4;
  const wocLen = 48;
  const wocGroup = new THREE.Group();
  wocGroup.name = 'montreal_wall_of_champions';
  wocGroup.position.set(
    wocF.pos.x + wocF.right.x * wocLat,
    wocF.pos.y,
    wocF.pos.z + wocF.right.z * wocLat,
  );
  wocGroup.rotation.y = Math.atan2(wocF.tan.x, wocF.tan.z);
  const wocWallMesh = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.65, wocLen), concreteMat);
  wocWallMesh.position.y = 0.82;
  const wocCapMesh = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.22, wocLen + 0.2), quebecBlueMat);
  wocCapMesh.position.y = 1.72;
  wocGroup.add(wocWallMesh, wocCapMesh);

  // Iconic "BIENVENUE AU QUÉBEC · WALL OF CHAMPIONS" banner mounted on track-facing (+X local = -right = LEFT!) side
  const wocBannerTex = canvasTex(
    1024,
    128,
    (ctx) => {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, 1024, 128);
      ctx.fillStyle = '#003da5';
      ctx.fillRect(0, 0, 1024, 18);
      ctx.fillRect(0, 110, 1024, 18);
      ctx.fillStyle = '#d80621';
      ctx.fillRect(0, 18, 1024, 8);
      ctx.fillRect(0, 102, 1024, 8);
      ctx.fillStyle = '#0f172a';
      ctx.font = '900 44px Inter, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('BIENVENUE AU QUÉBEC  ·  WALL OF CHAMPIONS', 512, 64);
    },
    { repeat: false },
  );
  const wocBanner = new THREE.Mesh(
    new THREE.PlaneGeometry(44, 1.42),
    new THREE.MeshBasicMaterial({ map: wocBannerTex }),
  );
  wocBanner.position.set(0.48, 0.85, 0);
  wocBanner.rotation.y = Math.PI / 2;
  wocBanner.name = 'montreal_wall_of_champions_banner';
  wocGroup.add(wocBanner);
  group.add(wocGroup);

  // ---- LANDMARK 2: LA BIOSPHÈRE (Buckminster Fuller Geodesic Dome on Île Sainte-Hélène, OSM 26288030)
  const biosphere = new THREE.Group();
  biosphere.name = 'montreal_biosphere';
  biosphere.position.set(-432, GROUND_Y, -935);
  const bioPlinth = new THREE.Mesh(new THREE.CylinderGeometry(41, 44, 3.5, 24), concreteMat);
  bioPlinth.position.y = 1.75;
  const bioWire = new THREE.Mesh(
    new THREE.IcosahedronGeometry(38, 2),
    new THREE.MeshBasicMaterial({ color: 0xe2e8f0, wireframe: true }),
  );
  bioWire.position.y = 32;
  const bioShell = new THREE.Mesh(
    new THREE.IcosahedronGeometry(37.4, 2),
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.35,
      metalness: 0.65,
      transparent: true,
      opacity: 0.24,
    }),
  );
  bioShell.position.y = 32;
  // Interior Expo 67 exhibition decks inside the dome
  for (const [py, pr] of [[10, 26], [20, 22], [30, 16]] as const) {
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(pr, pr, 1.4, 16), concreteMat);
    deck.position.y = py;
    biosphere.add(deck);
  }
  const bioCore = new THREE.Mesh(new THREE.CylinderGeometry(6, 7, 36, 12), steelMat);
  bioCore.position.y = 18;
  biosphere.add(bioPlinth, bioWire, bioShell, bioCore);
  group.add(biosphere);

  // ---- LANDMARK 3: CASINO DE MONTRÉAL (Expo 67 Pavillon de la France & Québec, OSM 26698931 & 439917766)
  const casino = new THREE.Group();
  casino.name = 'montreal_casino';
  casino.position.set(14, GROUND_Y, 32);
  // Iconic sculptural circular French Pavilion drum (tiered radial ribs + illuminated glass facade)
  const casBase = new THREE.Mesh(new THREE.CylinderGeometry(48, 52, 6, 24), concreteMat);
  casBase.position.y = 3;
  const casCore = new THREE.Mesh(new THREE.CylinderGeometry(36, 42, 28, 20), roofWhiteMat);
  casCore.position.y = 19;
  const casGlass1 = new THREE.Mesh(new THREE.CylinderGeometry(44, 44, 4.5, 20), glassMat);
  casGlass1.position.y = 12;
  const casGlass2 = new THREE.Mesh(new THREE.CylinderGeometry(40, 40, 4.5, 20), glassMat);
  casGlass2.position.y = 22;
  const casCrown = new THREE.Mesh(new THREE.CylinderGeometry(46, 36, 4.5, 20), roofSilverMat);
  casCrown.position.y = 34;
  const casRing = new THREE.Mesh(new THREE.TorusGeometry(45, 0.9, 6, 24), quebecBlueMat);
  casRing.rotation.x = Math.PI / 2;
  casRing.position.y = 35.8;
  // Adjacent Expo 67 Quebec Pavilion (stepped geometric glass/white wing at [-22, -48] relative)
  const qcWing = new THREE.Mesh(new THREE.BoxGeometry(52, 22, 46), roofWhiteMat);
  qcWing.position.set(-22, 11, -50);
  qcWing.rotation.y = 0.28;
  const qcGlass = new THREE.Mesh(new THREE.BoxGeometry(53, 8, 47), glassMat);
  qcGlass.position.set(-22, 14, -50);
  qcGlass.rotation.y = 0.28;
  const casBanner = new THREE.Mesh(
    new THREE.PlaneGeometry(36, 4.4),
    new THREE.MeshBasicMaterial({ map: makeBannerTexture('CASINO DE MONTRÉAL', '#002868', '#ffffff', '#f59e0b') }),
  );
  casBanner.position.set(44.5, 28, 0);
  casBanner.rotation.y = Math.PI / 2;
  casino.add(casBase, casCore, casGlass1, casGlass2, casCrown, casRing, qcWing, qcGlass, casBanner);
  group.add(casino);

  // ---- LANDMARK 5: PONT DE LA CONCORDE, PASSERELLE DU COSMOS & HAIRPIN FOOTBRIDGE (strict clearance!)
  // 5A: Pont de la Concorde (OSM 23027246/298106016) crossing west from downtown over T7-T8 straight (~z=-215)
  // Deck at y = 14.5 m (track underneath is y ~ 5.3 m -> >= 8.5 m vertical clearance!); piers strictly clear of track!
  const concordeY = 14.8;
  const concordeGroup = new THREE.Group();
  concordeGroup.name = 'montreal_pont_de_la_concorde';
  const concordeDeck = new THREE.Mesh(new THREE.BoxGeometry(620, 1.4, 15.6), concreteMat);
  concordeDeck.position.set(-355, concordeY, -218);
  concordeDeck.rotation.y = -0.18;
  const concordeRoad = new THREE.Mesh(new THREE.BoxGeometry(620, 0.24, 12.6), pitAsphaltMat);
  concordeRoad.position.set(-355, concordeY + 0.92, -218);
  concordeRoad.rotation.y = -0.18;
  const concordeRailN = new THREE.Mesh(new THREE.BoxGeometry(620, 0.95, 0.6), concreteMat);
  concordeRailN.position.set(-355 + Math.sin(0.18) * 7.4, concordeY + 1.18, -218 - Math.cos(0.18) * 7.4);
  concordeRailN.rotation.y = -0.18;
  const concordeRailS = new THREE.Mesh(new THREE.BoxGeometry(620, 0.95, 0.6), concreteMat);
  concordeRailS.position.set(-355 - Math.sin(0.18) * 7.4, concordeY + 1.18, -218 + Math.cos(0.18) * 7.4);
  concordeRailS.rotation.y = -0.18;
  concordeGroup.add(concordeDeck, concordeRoad, concordeRailN, concordeRailS);
  // Place bridge piers ONLY at verified clear X positions (never on asphalt!)
  for (let i = 0; i <= 7; i++) {
    const px = -610 + i * 76;
    const pz = -218 + (px + 345) * Math.tan(0.18);
    if (!clearance.isPointClear(px, pz, 11.0)) continue;
    const pH = concordeY - WATER_Y;
    const pier = new THREE.Mesh(new THREE.BoxGeometry(3.2, pH, 12), darkConcreteMat);
    pier.position.set(px, WATER_Y + pH * 0.5, pz);
    pier.rotation.y = -0.18;
    concordeGroup.add(pier);
  }
  group.add(concordeGroup);

  // 5B: Passerelle du Cosmos (OSM 439916153) spanning Chenal Le Moyne west of T10 Hairpin ([-185,-809]..[-380,-810])
  const cosmosGroup = new THREE.Group();
  cosmosGroup.name = 'montreal_passerelle_du_cosmos';
  const cosmosDeck = new THREE.Mesh(new THREE.BoxGeometry(205, 1.0, 6.5), concreteMat);
  cosmosDeck.position.set(-282, GROUND_Y + 5.8, -809);
  const cosmosRailL = new THREE.Mesh(new THREE.BoxGeometry(205, 1.2, 0.35), steelMat);
  cosmosRailL.position.set(-282, GROUND_Y + 6.9, -812.1);
  const cosmosRailR = cosmosRailL.clone();
  cosmosRailR.position.z = -805.9;
  cosmosGroup.add(cosmosDeck, cosmosRailL, cosmosRailR);
  for (const px of [-368, -312, -252, -196]) {
    if (!clearance.isPointClear(px, -809, 10.0)) continue;
    const pH = GROUND_Y + 5.8 - WATER_Y;
    const pier = new THREE.Mesh(new THREE.BoxGeometry(2.2, pH, 5.5), darkConcreteMat);
    pier.position.set(px, WATER_Y + pH * 0.5, -809);
    cosmosGroup.add(pier);
  }
  group.add(cosmosGroup);

  // 5C: Hairpin Exit Pedestrian Footbridge (verified on sat-hairpin-zoom.jpg at t ≈ 0.728, clear overhead!)
  const fbFrame = sampleTrackFrame(curve, 0.728);
  const fbSpan = hwAt(0.728) * 2 + 17.5; // Wide clear span outside track + aprons!
  const fbClearH = 7.4;
  const fbDrop = fbFrame.pos.y - GROUND_Y + 0.4;
  const footBridge = new THREE.Group();
  footBridge.name = 'montreal_hairpin_footbridge';
  footBridge.position.set(fbFrame.pos.x, fbFrame.pos.y, fbFrame.pos.z);
  footBridge.rotation.y = Math.atan2(fbFrame.tan.x, fbFrame.tan.z);
  const fbBeam = new THREE.Mesh(new THREE.BoxGeometry(fbSpan, 2.0, 4.2), roofWhiteMat);
  fbBeam.position.y = fbClearH + 1.0;
  const fbStripe = new THREE.Mesh(new THREE.BoxGeometry(fbSpan + 0.3, 0.45, 4.35), canadaRedMat);
  fbStripe.position.y = fbClearH + 2.1;
  const fbBannerTex = makeBannerTexture('CIRCUIT GILLES VILLENEUVE · F1 2026', '#111827', '#ffffff', '#d80621');
  const fbSignA = new THREE.Mesh(new THREE.PlaneGeometry(16, 1.7), new THREE.MeshBasicMaterial({ map: fbBannerTex }));
  fbSignA.position.set(0, fbClearH + 1.0, -2.18);
  fbSignA.rotation.y = Math.PI;
  const fbSignB = new THREE.Mesh(new THREE.PlaneGeometry(16, 1.7), new THREE.MeshBasicMaterial({ map: fbBannerTex }));
  fbSignB.position.set(0, fbClearH + 1.0, 2.18);
  const fbLegH = fbClearH + 2.0 + fbDrop;
  const fbLegL = new THREE.Mesh(new THREE.BoxGeometry(1.5, fbLegH, 3.6), steelMat);
  fbLegL.position.set(-fbSpan * 0.5, fbClearH + 2.0 - fbLegH * 0.5, 0);
  const fbLegR = fbLegL.clone();
  fbLegR.position.x = fbSpan * 0.5;
  footBridge.add(fbBeam, fbStripe, fbSignA, fbSignB, fbLegL, fbLegR);
  group.add(footBridge);

  // ---- DOWNTOWN MONTREAL SKYLINE SILHOUETTE (across the St. Lawrence River far West)
  const skylineCount = 44;
  const skyGeo = new THREE.BoxGeometry(1, 1, 1);
  const skyMat = new THREE.MeshLambertMaterial({ color: 0x64748b });
  const skyline = new THREE.InstancedMesh(skyGeo, skyMat, skylineCount);
  for (let i = 0; i < skylineCount; i++) {
    const sx = -1140 - (i % 4) * 55 - Math.sin(i * 7.3) * 28;
    const sz = -1050 + i * 48;
    const sw = 24 + (i % 5) * 9;
    const sd = 24 + ((i * 3) % 5) * 8;
    // Tall downtown cluster (Place Ville Marie / 1000 De La Gauchetière) centered around z = -350..+150
    const distCore = Math.abs(sz + 100) / 700;
    const sh = Math.max(24, (148 - distCore * 95) * (0.65 + ((i * 19) % 10) * 0.055));
    dummy.position.set(sx, GROUND_Y + sh * 0.5, sz);
    dummy.rotation.set(0, 0.1, 0);
    dummy.scale.set(sw, sh, sd);
    dummy.updateMatrix();
    skyline.setMatrixAt(i, dummy.matrix);
  }
  skyline.instanceMatrix.needsUpdate = true;
  skyline.name = 'montreal_downtown_skyline';
  group.add(skyline);

  // ---- RACE-WEEKEND GRANDSTANDS (verified on Esri sat-sf-zoom & sat-hairpin-zoom, strictly pushed clear!)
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
    // GS1 Main Grandstand: massive stepped silver-roofed stand opposite L'Espace Paddock (RIGHT +1)
    { name: 'GS1_Main_Straight', t: 0.032, side: 1, w: 205, d: 20, h: 20, extraLat: 6.0, silverRoof: true },
    // GS11 & GS12 Senna S (T1-T2)
    { name: 'GS11_Senna_S', t: 0.116, side: 1, w: 88, d: 18, h: 16, extraLat: 8.5 },
    { name: 'GS12_Senna_Exit', t: 0.146, side: -1, w: 96, d: 18, h: 16, extraLat: 8.5 },
    // GS31 & GS33 Chicane stands (T6-T7 / T8-T9)
    { name: 'GS31_T8_Entry', t: 0.505, side: -1, w: 84, d: 16, h: 15, extraLat: 8.0 },
    { name: 'GS33_T8_T9', t: 0.548, side: 1, w: 78, d: 16, h: 15, extraLat: 8.0 },
    // Hairpin Bowl stands (verified 1:1 on sat-hairpin-zoom.jpg, cleanly spaced with zero roof overlap!)
    { name: 'GS21_Hairpin_West', t: 0.662, side: -1, w: 80, d: 16, h: 16, extraLat: 6.5 },
    { name: 'GS15_Hairpin_North', t: 0.680, side: -1, w: 72, d: 18, h: 17, extraLat: 11.5 },
    { name: 'GS24_Hairpin_East', t: 0.694, side: -1, w: 94, d: 18, h: 18, extraLat: 7.5 },
    { name: 'GS34_Hairpin_Exit', t: 0.716, side: -1, w: 66, d: 16, h: 15, extraLat: 7.5 },
    // Wall of Champions / Final Chicane stands (GS46 & GS47)
    { name: 'GS46_WallOfChampions', t: 0.946, side: 1, w: 86, d: 17, h: 16, extraLat: 8.5 },
    { name: 'GS47_PitEntry', t: 0.976, side: 1, w: 74, d: 16, h: 15, extraLat: 9.5 },
  ];

  for (const s of standDefs) {
    const f = sampleTrackFrame(curve, s.t);
    // Start candidate at halfW + APRON + extraLat + depth/2 along s.side * right
    const baseLat = s.side * (hwAt(s.t) + APRON_WIDTH + s.extraLat + s.d * 0.5);
    const cx = f.pos.x + f.right.x * baseLat;
    const cz = f.pos.z + f.right.z * baseLat;
    // Front of createGrandstand is +Z local -> face towards track (-s.side * right)!
    const yaw = Math.atan2(-f.right.x * s.side, -f.right.z * s.side);
    // Push strictly clear of EVERY track segment & pit lane (minMarginM = 6.5 m -> zero track clipping!)
    const pushed = clearance.pushBoxClear(
      cx,
      cz,
      yaw,
      s.w,
      s.d,
      f.right.x * s.side,
      f.right.z * s.side,
      6.5,
      95,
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
        accentPrimary: canadaRedMat,
        accentSecondary: quebecBlueMat,
      },
      drop,
    );
    gs.name = `montreal_${s.name}`;
    gs.position.set(pushed.x, f.pos.y, pushed.z);
    gs.rotation.y = yaw;
    group.add(gs);
  }

  // ---- CIRCUIT SAFETY BARRIERS (InstancedMesh, red/white TecPro alternating, strictly clear of track & pit!)
  const barrierSteps = 620;
  const barGeo = new THREE.BoxGeometry(0.55, 1.05, 6.4);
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
      if (side === -1 && (inPitLaneZone(t) || t >= 0.952)) continue;
      if (side === 1 && t >= wocStartT - 0.006 && t <= wocEndT + 0.005) continue; // Wall of Champions occupies this edge
      const lat = side * (hwAt(t) + APRON_WIDTH + 0.85);
      const bx = f.pos.x + f.right.x * lat;
      const bz = f.pos.z + f.right.z * lat;
      // Check center + both barrier endpoints against track & pit corridor (zero intrusion, fast!)
      const hx = f.tan.x * 3.3;
      const hz = f.tan.z * 3.3;
      if (
        !clearance.isPointClear(bx, bz, 2.4) ||
        !clearance.isPointClear(bx + hx, bz + hz, 2.2) ||
        !clearance.isPointClear(bx - hx, bz - hz, 2.2)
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
  barRed.name = 'montreal_barriers_red';
  barWhite.name = 'montreal_barriers_white';
  group.add(barRed, barWhite);

  // ---- BRAKING DISTANCE BOARDS (150 / 100 / 50 m before heavy braking zones: T1, T3, T6, T8, T10, T13)
  const brakingZones: readonly { apexT: number; side: 1 | -1 }[] = [
    { apexT: 0.119, side: 1 },  // T1 Senna S
    { apexT: 0.228, side: -1 }, // T3 Chicane
    { apexT: 0.350, side: 1 },  // T6 Chicane
    { apexT: 0.522, side: -1 }, // T8 Chicane
    { apexT: 0.680, side: -1 }, // T10 Hairpin (heaviest braking!)
    { apexT: 0.955, side: -1 }, // T13 Wall of Champions
  ];
  const boardMats: Record<number, THREE.MeshBasicMaterial> = {
    150: new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(150, '#d80621'), side: THREE.DoubleSide }),
    100: new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(100, '#d80621'), side: THREE.DoubleSide }),
    50: new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(50, '#d80621'), side: THREE.DoubleSide }),
  };
  const boardGeo = new THREE.PlaneGeometry(1.4, 1.4);
  for (const bz of brakingZones) {
    for (const distM of [150, 100, 50]) {
      const bt = (((bz.apexT - distM / length) % 1) + 1) % 1;
      const f = sampleTrackFrame(curve, bt);
      const lat = bz.side * (hwAt(bt) + APRON_WIDTH + 1.6);
      const bx = f.pos.x + f.right.x * lat;
      const bzz = f.pos.z + f.right.z * lat;
      if (!clearance.isPointClear(bx, bzz, 4.2)) continue;
      const bMesh = new THREE.Mesh(boardGeo, boardMats[distM]);
      bMesh.position.set(bx, f.pos.y + 1.35, bzz);
      // Face approaching drivers (-tan)
      bMesh.rotation.y = Math.atan2(-f.tan.x, -f.tan.z);
      group.add(bMesh);
    }
  }

  // ---- PARC JEAN-DRAPEAU MAPLE & OAK PARKLAND TREES (InstancedMesh, strictly on land & >= 15 m clear!)
  const maxTrees = 360;
  const trunkGeo = new THREE.CylinderGeometry(0.32, 0.48, 4.2, 6);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x5c4033 });
  const canopyGeo = new THREE.DodecahedronGeometry(4.4, 0);
  const greenCanopyMat = new THREE.MeshLambertMaterial({ color: 0x2f6b32 });
  const mapleCanopyMat = new THREE.MeshLambertMaterial({ color: 0x458038 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, maxTrees);
  const canopiesA = new THREE.InstancedMesh(canopyGeo, greenCanopyMat, maxTrees);
  const canopiesB = new THREE.InstancedMesh(canopyGeo, mapleCanopyMat, maxTrees);
  let placed = 0;
  let cA = 0;
  let cB = 0;

  for (let seed = 17; placed < maxTrees && seed < 9000; seed++) {
    const rx = Math.sin(seed * 41.7321) * 43758.5453;
    const rz = Math.sin(seed * 13.9173) * 19341.1234;
    const x = -760 + (rx - Math.floor(rx)) * 1240;
    const z = -1150 + (rz - Math.floor(rz)) * 2180;
    // Must lie on Île Notre-Dame or Île Sainte-Hélène land (NOT inside water, lake, beach, Casino, or Biosphère!)
    const onLand = pointInPoly(x, z, ILE_NOTRE_DAME_POLY) || pointInPoly(x, z, ILE_SAINTE_HELENE_POLY);
    if (!onLand) continue;
    if (pointInPoly(x, z, LAC_DES_REGATES_POLY)) continue;
    if (pointInPoly(x, z, BASSIN_OLYMPIQUE_POLY)) continue;
    if (Math.hypot(x - 106, z - 672) < 88) continue; // Clear Plage Jean-Doré beach
    if (Math.hypot(x - 14, z - 32) < 95) continue; // Clear Casino de Montréal
    if (Math.hypot(x + 432, z + 935) < 58) continue; // Clear La Biosphère
    if (x > 190 && z > 200 && z < 880) continue; // Clear Paddock, Pit Entry/Exit & GS1 complex
    if (!clearance.isPointClear(x, z, 18.0)) continue;
    if (clearance.boxClearance(x, z, 0, 13.0, 13.0) < 2.5) continue;

    const sc = 0.8 + ((seed * 19) % 9) * 0.08;
    dummy.position.set(x, GROUND_Y + 2.1 * sc, z);
    dummy.rotation.set(0, seed * 0.5, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    trunks.setMatrixAt(placed, dummy.matrix);

    dummy.position.set(x, GROUND_Y + 6.4 * sc, z);
    dummy.scale.set(sc * 1.15, sc * 0.9, sc * 1.15);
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
  trunks.name = 'montreal_tree_trunks';
  canopiesA.name = 'montreal_tree_canopies_a';
  canopiesB.name = 'montreal_tree_canopies_b';
  group.add(trunks, canopiesA, canopiesB);

  // ---- CIRCUIT LIGHT POLES (InstancedMesh, strictly clear of track & pit!)
  const maxPoles = 36;
  const poleGeo = new THREE.CylinderGeometry(0.18, 0.28, 1, 6);
  const poles = new THREE.InstancedMesh(poleGeo, steelMat, maxPoles);
  const glowMat = new THREE.MeshBasicMaterial({ map: makeFloodlightGlowTexture(), transparent: true, opacity: 0.35 });
  const glowGeo = new THREE.PlaneGeometry(2.8, 2.8);
  const glows = new THREE.InstancedMesh(glowGeo, glowMat, maxPoles);
  let polesPlaced = 0;
  for (let i = 0; i < maxPoles; i++) {
    const t = i / maxPoles;
    if (t >= 0.955 && t <= 0.990) continue; // Keep Wall of Champions & pit-entry sightline completely unobstructed
    const f = sampleTrackFrame(curve, t);
    const side = inPitLaneZone(t) ? 1 : i % 2 === 0 ? 1 : -1;
    const lat = side * (hwAt(t) + APRON_WIDTH + 2.4);
    const px = f.pos.x + f.right.x * lat;
    const pz = f.pos.z + f.right.z * lat;
    if (!clearance.isPointClear(px, pz, 5.5)) continue;
    const topY = f.pos.y + 13.0;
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
  poles.name = 'montreal_light_poles';
  group.add(poles, glows);

  // ---- MINIMAP (160 points) & 10 BROADCAST CAMERAS
  const minimapPoints: { x: number; z: number }[] = [];
  for (let i = 0; i < 160; i++) {
    const p = curve.getPointAt(i / 160);
    minimapPoints.push({ x: p.x, z: p.z });
  }

  const broadcastCams: BroadcastCam[] = [
    { t: 0.055, lat: 26, h: 16, fov: 46 },  // S/F straight, 2019 L'Espace Paddock & Bassin Olympique
    { t: 0.122, lat: 28, h: 17, fov: 44 },  // T1-T2 Senna S sweeping complex
    { t: 0.232, lat: -24, h: 16, fov: 45 }, // T3-T4 fast park chicane
    { t: 0.354, lat: 26, h: 16, fov: 46 },  // T6-T7 riverbank chicane
    { t: 0.460, lat: -28, h: 18, fov: 48 }, // Under Pont de la Concorde looking toward T8
    { t: 0.528, lat: 25, h: 16, fov: 45 },  // T8-T9 chicane toward hairpin approach
    { t: 0.678, lat: -32, h: 19, fov: 46 }, // T10 Hairpin bowl with La Biosphère backdrop!
    { t: 0.785, lat: -26, h: 16, fov: 46 }, // Casino Straight along Bassin Olympique & Casino de Montréal
    { t: 0.962, lat: -24, h: 15, fov: 42 }, // T13-T14 Wall of Champions ("Bienvenue au Québec")!
    { t: 0.992, lat: 24, h: 15, fov: 46 },  // Pit entry & main straight run-up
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
    halfWidth: MONTREAL_HALF_WIDTH,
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
      speedLimitStartT: 0.99234,
      speedLimitEndT: 0.09552,
      garageBayOffset: GARAGE_FACADE_LAT - 0.8,
      garageBaySpanM: GARAGE_BAY_SPAN_M,
      laneStartT: PIT_LANE_START_T,
      laneEndT: PIT_LANE_END_T,
      pitInnerLat: PIT_INNER_LAT,
      pitOuterLat: PIT_OUTER_LAT,
      pitEdgeLeftAt: () => PIT_OUTER_LAT - 44.0,
      pitEdgeRightAt: (t) => -hwAt(t) + 0.12,
      teamBoxes,
      teamColors: { ...DEFAULT_TEAM_COLORS },
    },
    broadcastCams,
    circuitLabel: 'CANADIAN GP',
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
