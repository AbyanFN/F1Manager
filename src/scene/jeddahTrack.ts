import * as THREE from 'three';
import {
  JEDDAH_HALF_WIDTH,
  JEDDAH_KERB_WIDTH,
  JEDDAH_SPEED_BINS,
  buildJeddahTrackProfile,
} from '../sim/jeddahGeometry';
import type { BahrainTrack, BroadcastCam } from './bahrainTrack';
import {
  DEFAULT_GARAGE_TEAMS,
  DEFAULT_TEAM_COLORS,
  GARAGE_BAY_SPAN_M,
  buildDatePalmCanopyGeometry,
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
} from './trackShared';

/**
 * Jeddah Corniche Circuit (Saudi Arabian GP, Round 5, NIGHT) — v0.4.x polished build.
 * 1:1 from 9 verified OSM F1 GP ways (6,174 m, 27 turns, CCW, 50 laps) + Esri z19 satellite:
 *  - ZERO floating elements: every grandstand, pit block, paddock, garage, overpass pier,
 *    floodlight mast, pit wall, seawall, and mosque causeway is anchored solidly to `GROUND_Y`.
 *  - LEFT-side (`-1`) pit lane, 3D solid pit wall, 2-block sandstone Pit Building with checkered
 *    rooftop gardens, slatted golden-bronze pergola trellis plaza & 11 recessed team garages.
 *  - RIGHT-side (`+1`) 270 m white Main Grandstand ("SAUDI ARABIA") with steel ribs & glass VIP strip.
 *  - Real 12° banking at Turn 13 banked hairpin (`bankAngleProfile`).
 *  - Red Sea + matched-contour Corniche Lagoon + dual-sail Jeddah Yacht Club & Marina (masted yachts)
 *    + grounded Al Rahma ("Floating") Mosque + tiered lit-window Jeddah night skyline + arching date palms.
 */
const LINE_WIDTH = 0.28;
const KERB_WIDTH = JEDDAH_KERB_WIDTH;
const APRON_WIDTH = 6.2;
const SKIRT_WIDTH = 30;
const GROUND_Y = -1.6;
const SAMPLES = 1600;
const SF_T = 0.06;

// Verified Esri z19 satellite pit lane (LEFT-hand side = -1, Red Sea side)
const PIT_LANE_START_T = 0.9681;
const PIT_LANE_END_T = 0.1117;
const PIT_INNER_LAT = -8.6;
const PIT_OUTER_LAT = -23.0;
const inPitLaneZone = (t: number) => t >= PIT_LANE_START_T || t <= PIT_LANE_END_T;

// Real OSM/satellite-verified grandstands cleanly separated from bridges, marina & parallel track segments
const STAND_SPECS: readonly { name: string; t: number; side: 1 | -1; w: number; d: number; h: number; extraGap?: number }[] = [
  { name: 'GS_T1_Out', t: 0.105, side: 1, w: 62, d: 18, h: 15, extraGap: 6 },
  { name: 'GS_T4_Outer', t: 0.148, side: 1, w: 66, d: 18, h: 15, extraGap: 6 },
  { name: 'GS_T13_Marina', t: 0.436, side: 1, w: 112, d: 20, h: 17, extraGap: 4 },
  { name: 'GS_T22_West', t: 0.715, side: 1, w: 88, d: 18, h: 16, extraGap: 6 },
  { name: 'GS_T27_Hairpin', t: 0.922, side: 1, w: 112, d: 20, h: 17, extraGap: 4 },
];

/** Builds an extruded solid vertical wall ribbon anchored down to `yBottom` (zero floating walls). */
function buildSolidWallGeometry(
  curve: THREE.CatmullRomCurve3,
  samples: number,
  lengthM: number,
  latCenter: number,
  halfThick: number,
  yTop: number,
  yBottomOffset: number,
  include: (t: number) => boolean,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];

  const pushQuad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, v0: number, v1: number) => {
    const base = pos.length / 3;
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, d.x, d.y, d.z);
    uvs.push(0, v0, 1, v0, 1, v1, 0, v1);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  const l0 = latCenter - halfThick;
  const l1 = latCenter + halfThick;
  for (let i = 0; i < samples; i++) {
    const t0 = i / samples;
    const t1 = (i + 1) / samples;
    if (!include((t0 + t1) * 0.5)) continue;
    const f0 = sampleTrackFrame(curve, t0);
    const f1 = sampleTrackFrame(curve, t1);
    const yb0 = GROUND_Y - yBottomOffset;
    const yb1 = GROUND_Y - yBottomOffset;
    const yt0 = f0.pos.y + yTop;
    const yt1 = f1.pos.y + yTop;

    const aL = new THREE.Vector3(f0.pos.x + f0.right.x * l0, yb0, f0.pos.z + f0.right.z * l0);
    const aTL = new THREE.Vector3(aL.x, yt0, aL.z);
    const aR = new THREE.Vector3(f0.pos.x + f0.right.x * l1, yb0, f0.pos.z + f0.right.z * l1);
    const aTR = new THREE.Vector3(aR.x, yt0, aR.z);

    const bL = new THREE.Vector3(f1.pos.x + f1.right.x * l0, yb1, f1.pos.z + f1.right.z * l0);
    const bTL = new THREE.Vector3(bL.x, yt1, bL.z);
    const bR = new THREE.Vector3(f1.pos.x + f1.right.x * l1, yb1, f1.pos.z + f1.right.z * l1);
    const bTR = new THREE.Vector3(bR.x, yt1, bR.z);

    const v0 = (t0 * lengthM) / 10;
    const v1 = (t1 * lengthM) / 10;
    // Left vertical face
    pushQuad(aL, bL, bTL, aTL, v0, v1);
    // Right vertical face
    pushQuad(bR, aR, aTR, bTR, v0, v1);
    // Top cap
    pushQuad(aTL, bTL, bTR, aTR, v0, v1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Builds a matched wobble-contour polygon + raised stone seawall ring for the Corniche Lagoon. */
function buildContourLagoon(major: number, minor: number, segments: number, wobbleAmp = 0.08, wobbleFreq = 4) {
  const waterPos: number[] = [0, 0, 0];
  const waterNrm: number[] = [0, 1, 0];
  const waterUv: number[] = [0.5, 0.5];
  const waterIdx: number[] = [];
  const rimPts: THREE.Vector3[] = [];
  for (let i = 0; i < segments; i++) {
    const ang = (i / segments) * Math.PI * 2;
    const r = 1 + wobbleAmp * Math.sin(ang * wobbleFreq) + wobbleAmp * 0.45 * Math.cos(ang * (wobbleFreq + 2));
    const x = Math.cos(ang) * major * r;
    const z = Math.sin(ang) * minor * r;
    waterPos.push(x, 0, z);
    waterNrm.push(0, 1, 0);
    waterUv.push(0.5 + x / (major * 2.2), 0.5 + z / (minor * 2.2));
    rimPts.push(new THREE.Vector3(x, 0.25, z));
  }
  for (let i = 1; i < segments; i++) waterIdx.push(0, i + 1, i);
  waterIdx.push(0, 1, segments);
  const waterGeo = new THREE.BufferGeometry();
  waterGeo.setAttribute('position', new THREE.Float32BufferAttribute(waterPos, 3));
  waterGeo.setAttribute('normal', new THREE.Float32BufferAttribute(waterNrm, 3));
  waterGeo.setAttribute('uv', new THREE.Float32BufferAttribute(waterUv, 2));
  waterGeo.setIndex(waterIdx);
  const rimCurve = new THREE.CatmullRomCurve3(rimPts, true, 'centripetal');
  const rimGeo = new THREE.TubeGeometry(rimCurve, segments * 2, 1.35, 6, true);
  return { waterGeo, rimGeo };
}

/** Builds a sleek lit-window skyscraper facade texture for the Jeddah night skyline. */
function makeSkylineWindowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#0f1c2e');
  grad.addColorStop(1, '#070d16');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 256);
  for (let y = 10; y < 246; y += 10) {
    // Structural floor slab line
    ctx.fillStyle = 'rgba(30,41,59,0.75)';
    ctx.fillRect(0, y + 6, 128, 2);
    for (let x = 6; x < 122; x += 12) {
      const h = (x * 13 + y * 7) % 19;
      if (h < 7) {
        ctx.fillStyle = h < 3 ? '#fde68a' : h < 5 ? '#e0f2fe' : '#38bdf8';
        ctx.fillRect(x, y, 7, 4);
      } else if (h < 10) {
        ctx.fillStyle = 'rgba(148,163,184,0.22)';
        ctx.fillRect(x, y, 7, 4);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createJeddahTrack(): BahrainTrack {
  const group = new THREE.Group();
  const profile = buildJeddahTrackProfile();
  const { curve, length, curvatureProfile, getHalfWidthAt, getBankAngleAt } = profile;
  const SPEED_BINS = JEDDAH_SPEED_BINS;

  const hwAt = (t: number) => getHalfWidthAt(t);
  const bankAt = (t: number) => getBankAngleAt(t);
  const clearance = createTrackClearanceHelper(
    curve,
    hwAt,
    KERB_WIDTH,
    { entryT: PIT_LANE_START_T, exitT: PIT_LANE_END_T, fastLat: -13.0, boxLat: -18.5 },
    1400,
  );

  // ---- Night Street-Circuit Procedural Textures & Materials
  const asphaltTex = makeAsphaltTexture('#262c38', 0.085);
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    roughness: 0.62,
    metalness: 0.16,
  });
  const pitAsphaltMat = new THREE.MeshStandardMaterial({
    map: makeAsphaltTexture('#1f2530', 0.075),
    roughness: 0.70,
    metalness: 0.10,
  });
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const kerbMat = new THREE.MeshLambertMaterial({
    map: makeKerbTexture('#007a3d', '#f8fafc'),
  });
  const runoffMat = new THREE.MeshLambertMaterial({
    map: makeRunoffTexture('#1c2432', '#00a896', '#ec4899', '#1e3f35', '#2a303c'),
  });
  const groundTex = makeGroundTexture('#141b24', 'rgba(30,42,56,0.03)', 'rgba(8,12,18,0.04)');
  groundTex.repeat.set(50, 50);
  const groundMat = new THREE.MeshLambertMaterial({ map: groundTex });
  const skirtMat = new THREE.MeshLambertMaterial({ color: 0x1a222c });

  const concreteMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });
  const plinthMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
  const sandWallMat = new THREE.MeshLambertMaterial({ color: 0xe3d3b8 });
  const roofMat = new THREE.MeshLambertMaterial({ color: 0xe5e9f0 });
  const roofDarkMat = new THREE.MeshLambertMaterial({ color: 0x293548 });
  const steelMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
  const bronzeMat = new THREE.MeshLambertMaterial({ color: 0xc89f60 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0c4a6e,
    emissiveIntensity: 0.52,
    roughness: 0.18,
    metalness: 0.68,
  });
  const saudiGreenMat = new THREE.MeshLambertMaterial({ color: 0x006c35 });
  const sageGardenMat = new THREE.MeshLambertMaterial({ color: 0x3a7d56 });
  const neonCyanMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
  const neonPurpleMat = new THREE.MeshBasicMaterial({ color: 0xa855f7 });
  const warmWindowMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });
  const crowdMat = new THREE.MeshLambertMaterial({
    map: makeCrowdTexture(['#007a3d', '#f8fafc', '#22d3ee', '#a855f7', '#fbbf24', '#ec4899', '#38bdf8']),
    side: THREE.DoubleSide,
  });

  // ---- Coastal City Ground Plane (solidly underneath circuit, east/north/south)
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(5400, 6200), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(1120, GROUND_Y, 0);
  ground.name = 'jeddah_ground';
  group.add(ground);

  // ---- LANDMARK 1: Red Sea (deep sapphire ocean west of circuit) + Grounded Seawall Promenade
  const seaMat = new THREE.MeshStandardMaterial({
    color: 0x06223c,
    emissive: 0x031324,
    emissiveIntensity: 0.65,
    roughness: 0.16,
    metalness: 0.74,
  });
  const seaPlane = new THREE.Mesh(new THREE.PlaneGeometry(2900, 6800), seaMat);
  seaPlane.rotation.x = -Math.PI / 2;
  seaPlane.position.set(-1690, GROUND_Y + 0.16, 0);
  seaPlane.name = 'jeddah_red_sea';
  group.add(seaPlane);

  // Grounded coastal seawall promenade wrapping cleanly outside the Yacht Club marina
  const seaEdgePts: [number, number][] = [
    [-465, -1920], [-445, -1580], [-380, -1240], [-348, -880], [-355, -520],
    [-345, -120], [-320, 180], [-285, 420], [-265, 680], [-248, 1020], [-190, 1360], [-110, 1680],
  ];
  const seaCurve = new THREE.CatmullRomCurve3(
    seaEdgePts.map(([x, z]) => new THREE.Vector3(x, GROUND_Y + 0.1, z)),
    false,
    'centripetal',
  );
  const seaWall = new THREE.Mesh(new THREE.TubeGeometry(seaCurve, 72, 2.2, 6, false), plinthMat);
  seaWall.scale.set(1, 0.9, 1);
  seaWall.name = 'jeddah_seawall';
  group.add(seaWall);
  const seaPromenadeCurve = new THREE.CatmullRomCurve3(
    seaEdgePts.map(([x, z]) => new THREE.Vector3(x + 2.5, GROUND_Y + 0.35, z)),
    false,
    'centripetal',
  );
  group.add(new THREE.Mesh(new THREE.TubeGeometry(seaPromenadeCurve, 72, 0.45, 5, false), concreteMat));

  // ---- Real Corniche Lagoon (matched wobble stone rim + emerald water — zero mismatched ring!)
  const lagoonMat = new THREE.MeshStandardMaterial({
    color: 0x07363e,
    emissive: 0x041d22,
    emissiveIntensity: 0.55,
    roughness: 0.14,
    metalness: 0.68,
  });
  const lagGeo = buildContourLagoon(118, 224, 48, 0.08, 4);
  const lagoonGroup = new THREE.Group();
  lagoonGroup.name = 'jeddah_corniche_lagoon';
  lagoonGroup.position.set(-14, GROUND_Y + 0.2, 855);
  lagoonGroup.rotation.y = -0.22;
  const lagoonWater = new THREE.Mesh(lagGeo.waterGeo, lagoonMat);
  const lagoonRim = new THREE.Mesh(lagGeo.rimGeo, concreteMat);
  lagoonGroup.add(lagoonWater, lagoonRim);
  group.add(lagoonGroup);

  // ---- Main Track Asphalt, Edge Lines, Selective Kerbs, Aprons & Skirts (with T13 12° banking!)
  const roadGeo = buildRibbonGeometry(curve, {
    samples: SAMPLES,
    lengthM: length,
    uvLenM: 22,
    latLeft: (t) => -hwAt(t),
    latRight: (t) => hwAt(t),
    yLeft: () => 0.05,
    yRight: () => 0.05,
    bankAngle: bankAt,
  });
  const roadMesh = new THREE.Mesh(roadGeo, asphaltMat);
  roadMesh.name = 'jeddah_asphalt';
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
      bankAngle: bankAt,
      skip: side === -1 ? inPitLaneZone : undefined,
    });
    group.add(new THREE.Mesh(lineGeo, lineMat));

    const kerbGeo = buildRibbonGeometry(curve, {
      samples: SAMPLES,
      lengthM: length,
      uvLenM: 4.0,
      latLeft: (t) => (side === 1 ? hwAt(t) + 0.08 : -hwAt(t) - KERB_WIDTH),
      latRight: (t) => (side === 1 ? hwAt(t) + KERB_WIDTH : -hwAt(t) - 0.08),
      yLeft: () => 0.095,
      yRight: () => 0.095,
      bankAngle: bankAt,
      skip: (t) => {
        if (side === -1 && inPitLaneZone(t)) return true;
        const bin = Math.floor((((t % 1) + 1) % 1) * SPEED_BINS);
        return Math.abs(curvatureProfile[bin]) < 0.036;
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
      bankAngle: bankAt,
      skip: (t) => side === -1 && inPitLaneZone(t),
    });
    group.add(new THREE.Mesh(apronGeo, runoffMat));

    // Solid embankment skirts reaching firmly down to GROUND_Y (prevents any floating track edges)
    const skirtGeo = buildRibbonGeometry(curve, {
      samples: Math.floor(SAMPLES / 2),
      lengthM: length,
      uvLenM: 38,
      latLeft: (t) => (side === 1 ? hwAt(t) + APRON_WIDTH - 0.25 : -hwAt(t) - APRON_WIDTH - SKIRT_WIDTH),
      latRight: (t) => (side === 1 ? hwAt(t) + APRON_WIDTH + SKIRT_WIDTH : -hwAt(t) - APRON_WIDTH + 0.25),
      yLeft: (t) =>
        side === 1
          ? (hwAt(t) + APRON_WIDTH - 0.25) * Math.sin(bankAt(t))
          : GROUND_Y - curve.getPointAt(t).y,
      yRight: (t) =>
        side === 1
          ? GROUND_Y - curve.getPointAt(t).y
          : (-hwAt(t) - APRON_WIDTH + 0.25) * Math.sin(bankAt(t)),
      skip: (t) => side === -1 && inPitLaneZone(t),
    });
    group.add(new THREE.Mesh(skirtGeo, skirtMat));
  }

  // ---- Start/Finish Line, Grid Boxes & Overhead Gantry (anchored solidly below GROUND_Y)
  const sfFrame = sampleTrackFrame(curve, SF_T);
  const sfLine = new THREE.Mesh(
    new THREE.PlaneGeometry(hwAt(SF_T) * 2, 2.2),
    new THREE.MeshBasicMaterial({ map: makeCheckeredLineTexture() }),
  );
  sfLine.rotation.x = -Math.PI / 2;
  sfLine.rotation.z = Math.atan2(sfFrame.tan.x, sfFrame.tan.z);
  sfLine.position.set(sfFrame.pos.x, sfFrame.pos.y + 0.085, sfFrame.pos.z);
  group.add(sfLine);

  const gridGeo = new THREE.PlaneGeometry(2.3, 0.25);
  const gridInst = new THREE.InstancedMesh(gridGeo, lineMat, 22);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 22; i++) {
    const offsetM = 14 + i * 8;
    const gt = (1 + SF_T - offsetM / length) % 1;
    const f = sampleTrackFrame(curve, gt);
    const lat = i % 2 === 0 ? -2.4 : 2.4;
    dummy.position.set(f.pos.x + f.right.x * lat, f.pos.y + 0.082, f.pos.z + f.right.z * lat);
    dummy.rotation.set(-Math.PI / 2, 0, Math.atan2(f.tan.x, f.tan.z));
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    gridInst.setMatrixAt(i, dummy.matrix);
  }
  gridInst.instanceMatrix.needsUpdate = true;
  group.add(gridInst);

  const gantry = new THREE.Group();
  gantry.position.set(sfFrame.pos.x, sfFrame.pos.y, sfFrame.pos.z);
  gantry.rotation.y = Math.atan2(sfFrame.tan.x, sfFrame.tan.z);
  const gSpan = hwAt(SF_T) * 2 + 4.4;
  const gBaseDrop = sfFrame.pos.y - GROUND_Y + 0.4;
  const gCross = new THREE.Mesh(new THREE.BoxGeometry(gSpan, 1.5, 2.2), new THREE.MeshLambertMaterial({ color: 0x0f2a4a }));
  gCross.position.y = 7.4;
  const gAccent = new THREE.Mesh(new THREE.BoxGeometry(gSpan + 0.4, 0.32, 2.35), neonCyanMat);
  gAccent.position.y = 8.22;
  const gSign = new THREE.Mesh(
    new THREE.PlaneGeometry(14.5, 1.9),
    new THREE.MeshBasicMaterial({ map: makeBannerTexture('SAUDI ARABIAN GP · JEDDAH 2026', '#062038', '#f8fafc', '#00a896') }),
  );
  gSign.position.set(0, 7.4, -1.16);
  gSign.rotation.y = Math.PI;
  const gSignFront = new THREE.Mesh(
    new THREE.PlaneGeometry(14.5, 1.9),
    new THREE.MeshBasicMaterial({ map: makeBannerTexture('SAUDI ARABIAN GP · JEDDAH 2026', '#062038', '#f8fafc', '#00a896') }),
  );
  gSignFront.position.set(0, 7.4, 1.16);
  const postH = 8.2 + gBaseDrop;
  const postL = new THREE.Mesh(new THREE.BoxGeometry(0.95, postH, 1.15), steelMat);
  postL.position.set(-gSpan / 2, 8.2 - postH * 0.5, 0);
  const postR = postL.clone();
  postR.position.x = gSpan / 2;
  gantry.add(gCross, gAccent, gSign, gSignFront, postL, postR);
  const lightMats: THREE.MeshBasicMaterial[] = [];
  for (let i = 0; i < 5; i++) {
    const lm = new THREE.MeshBasicMaterial({ color: 0x1e293b });
    lightMats.push(lm);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.15, 0.5), steelMat);
    housing.position.set((i - 2) * 1.45, 6.35, -0.95);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.85, 0.2), lm);
    bulb.position.set((i - 2) * 1.45, 6.35, -1.22);
    gantry.add(housing, bulb);
  }
  group.add(gantry);

  // ---- LEFT-SIDE (-1) PIT LANE, SOLID 3D PIT WALL, 2-BLOCK PIT BUILDING & 11 TEAM GARAGES
  // The paddock plaza narrows after the pit building so it never covers the neighbouring track at the exit
  const plazaExtraM = (t: number): number =>
    THREE.MathUtils.lerp(36, 5, THREE.MathUtils.smoothstep(t > 0.5 ? 0 : t, 0.082, 0.09));
  const pitGeo = buildRibbonGeometry(curve, {
    samples: 880, // 28 m chords cut the corner at the pit exit and left a hole in the road
    lengthM: length,
    uvLenM: 18,
    latLeft: (t) => PIT_OUTER_LAT - plazaExtraM(t), // continuous asphalt plaza extending under garages & paddock!
    latRight: (t) => (inPitLaneZone(t) ? -hwAt(t) + 0.15 : -hwAt(t)),
    yLeft: () => 0.03,
    yRight: () => 0.03,
    skip: (t) => !inPitLaneZone(t),
  });
  const pitMesh = new THREE.Mesh(pitGeo, pitAsphaltMat);
  pitMesh.name = 'jeddah_pit_lane';
  group.add(pitMesh);

  // Skirt anchoring pit plaza outer edge down to GROUND_Y (zero floating asphalt edge!)
  const pitSkirtGeo = buildRibbonGeometry(curve, {
    samples: 880,
    lengthM: length,
    uvLenM: 32,
    latLeft: (t) => PIT_OUTER_LAT - plazaExtraM(t) * 1.45,
    latRight: (t) => PIT_OUTER_LAT - plazaExtraM(t) + 0.2,
    yLeft: (t) => GROUND_Y - curve.getPointAt(t).y,
    yRight: () => 0.02,
    skip: (t) => !inPitLaneZone(t),
  });
  group.add(new THREE.Mesh(pitSkirtGeo, skirtMat));

  // TRUE 3D SOLID PIT WALL (vertical faces down to GROUND_Y + thin cyan top cap, cleanly inside merge taper!)
  const pitWallBodyGeo = buildSolidWallGeometry(
    curve,
    180,
    length,
    PIT_INNER_LAT,
    0.42,
    1.15,
    0.3,
    (t) => t >= 0.993 || t <= 0.082,
  );
  group.add(new THREE.Mesh(pitWallBodyGeo, new THREE.MeshLambertMaterial({ color: 0x0f3b60 })));
  const pitWallCapGeo = buildRibbonGeometry(curve, {
    samples: 140,
    lengthM: length,
    uvLenM: 10,
    latLeft: () => PIT_INNER_LAT - 0.44,
    latRight: () => PIT_INNER_LAT + 0.44,
    yLeft: () => 1.18,
    yRight: () => 1.18,
    skip: (t) => !(t >= 0.993 || t <= 0.082),
  });
  group.add(new THREE.Mesh(pitWallCapGeo, neonCyanMat));

  // Team boxes evenly distributed along the 276 m 2-block Pit Building (t ≈ 0.0145 .. 0.0555)
  const boxStartT = 0.0145;
  const boxEndT = 0.0555;
  const teamBoxes: Record<string, number> = {};
  DEFAULT_GARAGE_TEAMS.forEach((tm, idx) => {
    const u = idx / (DEFAULT_GARAGE_TEAMS.length - 1);
    teamBoxes[tm.code] = boxStartT + (boxEndT - boxStartT) * u;
  });

  // 2-block Jeddah Pit Building + rear Paddock + slatted golden pergola trellis (grounded to GROUND_Y!)
  const pitCenterT = (boxStartT + boxEndT) * 0.5;
  const pf = sampleTrackFrame(curve, pitCenterT);
  const pitDrop = Math.max(0.5, pf.pos.y - GROUND_Y + 0.5);
  const pitGroup = new THREE.Group();
  pitGroup.position.set(pf.pos.x + pf.right.x * -32.5, pf.pos.y, pf.pos.z + pf.right.z * -32.5);
  pitGroup.rotation.y = Math.atan2(pf.tan.x, pf.tan.z);
  pitGroup.name = 'jeddah_pit_building';

  // Full solid foundation slab extending below GROUND_Y (kept strictly behind pit lane outer edge!)
  const pitPlinth = new THREE.Mesh(new THREE.BoxGeometry(40, pitDrop + 0.4, 282), plinthMat);
  pitPlinth.position.set(14.0, -pitDrop * 0.5 + 0.1, 0);
  pitGroup.add(pitPlinth);

  // Ground floor set back behind real V4-02 recessed garage bays (pit is on the LEFT of the track).
  const BAY_FACADE_X = -7.5; // front face of the 15 m body => lat -25.0 m
  const BAY_DEPTH = 7.2;
  const BAY_HEIGHT = 4.0;
  const WALL_HEIGHT = 5.8;
  const GARAGE_FACADE_LAT = -32.5 + 7.5; // -25.0 m
  const lowerBackFrontX = BAY_FACADE_X + BAY_DEPTH + 0.1; // -0.2
  const blockLen = 126;
  const blockGap = 24;
  for (const dir of [-1, 1] as const) {
    const zPos = dir * (blockLen * 0.5 + blockGap * 0.5);
    const bodyLower = new THREE.Mesh(
      new THREE.BoxGeometry(7.5 - lowerBackFrontX, WALL_HEIGHT, blockLen),
      sandWallMat,
    );
    bodyLower.position.set((7.5 + lowerBackFrontX) * 0.5, WALL_HEIGHT * 0.5, zPos);
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(15, 11.5 - WALL_HEIGHT, blockLen),
      sandWallMat,
    );
    body.position.set(0, WALL_HEIGHT + (11.5 - WALL_HEIGHT) * 0.5, zPos);
    const floor2Glass = new THREE.Mesh(new THREE.BoxGeometry(15.35, 3.1, blockLen - 4), glassMat);
    floor2Glass.position.set(-0.08, 7.6, zPos);
    // Vertical architectural sandstone mullions along upper hospitality glazing
    for (let m = -4; m <= 4; m++) {
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.4, 1.4), sandWallMat);
      mullion.position.set(-7.65, 7.6, zPos + m * 14);
      pitGroup.add(mullion);
    }
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(17.4, 0.9, blockLen + 2), roofMat);
    cornice.position.set(-0.6, 11.75, zPos);
    const ledTrim = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.36, blockLen + 2.2), dir === 1 ? neonCyanMat : neonPurpleMat);
    ledTrim.position.set(-9.3, 11.68, zPos);
    // Checkered green & sage rooftop garden pads (matching sat-sf-raw.jpg!)
    for (let g = 0; g < 3; g++) {
      const gz = zPos + (g - 1) * 34;
      const padOuter = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.35, 16.5), plinthMat);
      padOuter.position.set(0.5, 12.22, gz);
      pitGroup.add(padOuter);
      for (let rx = 0; rx < 2; rx++) {
        for (let rz = 0; rz < 4; rz++) {
          const tile = new THREE.Mesh(
            new THREE.BoxGeometry(3.2, 0.42, 3.6),
            (rx + rz) % 2 === 0 ? saudiGreenMat : sageGardenMat,
          );
          tile.position.set(-1.15 + rx * 3.3, 12.3, gz - 5.55 + rz * 3.7);
          pitGroup.add(tile);
        }
      }
    }
    // Rear team hospitality paddock block
    const rear = new THREE.Mesh(new THREE.BoxGeometry(14, 10.6, blockLen - 8), sandWallMat);
    rear.position.set(22, 5.3, zPos);
    const rearWin = new THREE.Mesh(new THREE.BoxGeometry(14.3, 2.4, blockLen - 12), warmWindowMat);
    rearWin.position.set(22, 7.2, zPos);
    const rearRoof = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.7, blockLen - 6), roofDarkMat);
    rearRoof.position.set(22, 10.85, zPos);
    pitGroup.add(bodyLower, body, floor2Glass, cornice, ledTrim, rear, rearWin, rearRoof);
  }
  // Slatted golden-bronze pergola trellis plaza (real beams instead of solid brown slab!)
  for (let s = -4; s <= 4; s++) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(39, 0.55, 1.3), bronzeMat);
    beam.position.set(11, 9.9, s * 2.9);
    pitGroup.add(beam);
  }
  for (const sx of [-6, 11, 28]) {
    const cross = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.85, 26), bronzeMat);
    cross.position.set(sx, 9.55, 0);
    pitGroup.add(cross);
  }
  // Rooftop banner mounted firmly on twin steel stanchions (zero floating sign!)
  const signStanchGeo = new THREE.BoxGeometry(0.45, 2.8, 0.55);
  for (const sz of [-34, 0, 34]) {
    const st = new THREE.Mesh(signStanchGeo, steelMat);
    st.position.set(-8.6, 13.0, sz);
    pitGroup.add(st);
  }
  const pitRoofSign = new THREE.Mesh(
    new THREE.PlaneGeometry(92, 6.4),
    new THREE.MeshBasicMaterial({ map: makeBannerTexture('JEDDAH CORNICHE · SAUDI ARABIAN GP', '#062038', '#f8fafc', '#00a896') }),
  );
  pitRoofSign.rotation.y = -Math.PI / 2;
  pitRoofSign.position.set(-9.15, 15.1, 0);
  pitGroup.add(pitRoofSign);
  group.add(pitGroup);

  // Shared V4-02 garage bay row aligned to `teamBoxes` (pit on LEFT, rotated 180° so +X faces track)
  const bayZ: number[] = [];
  DEFAULT_GARAGE_TEAMS.forEach((tm) => {
    bayZ.push(-((teamBoxes[tm.code] - pitCenterT) * length));
  });
  const garageRow = buildTeamGarageBays({
    teams: DEFAULT_GARAGE_TEAMS,
    bayZ,
    bayWidth: 16.0,
    bayDepth: BAY_DEPTH,
    bayHeight: BAY_HEIGHT,
    wallHeight: WALL_HEIGHT,
    rowMinZ: -140,
    rowMaxZ: 140,
    boxLaneDistance: Math.abs(GARAGE_FACADE_LAT - -18.5),
    stallSpanM: GARAGE_BAY_SPAN_M,
    nameplateWidth: 21.8,
    facadeColor: 0xe3d3b8,
    namePrefix: 'jeddah_pit',
  });
  garageRow.position.set(BAY_FACADE_X + 0.18, 0, 0);
  garageRow.rotation.y = Math.PI;
  pitGroup.add(garageRow);

  // ---- RIGHT-SIDE (+1) 270 m WHITE MAIN GRANDSTAND ("SAUDI ARABIA") — Grounded + Steel Ribs
  const mainGsT = 0.038;
  const mgf = sampleTrackFrame(curve, mainGsT);
  const mainGsDepth = 15;
  const mainGsLat = hwAt(mainGsT) + APRON_WIDTH + 2.5 + mainGsDepth * 0.5;
  const mainDrop = Math.max(0.5, mgf.pos.y - GROUND_Y + 0.5);
  const mainGs = createGrandstand(270, mainGsDepth, 21, crowdMat, {
    concrete: concreteMat,
    roof: roofMat,
    steel: steelMat,
    accentPrimary: saudiGreenMat,
    accentSecondary: neonCyanMat,
  });
  mainGs.name = 'jeddah_main_grandstand';
  mainGs.position.set(mgf.pos.x + mgf.right.x * mainGsLat, mgf.pos.y, mgf.pos.z + mgf.right.z * mainGsLat);
  mainGs.rotation.y = Math.atan2(-mgf.right.x, -mgf.right.z);
  // Grounded concrete foundation down to GROUND_Y
  const mainPlinth = new THREE.Mesh(new THREE.BoxGeometry(272, mainDrop + 0.4, mainGsDepth + 2), plinthMat);
  mainPlinth.position.set(0, -mainDrop * 0.5 + 0.1, 0);
  mainGs.add(mainPlinth);
  // Architectural rear steel ribs & VIP glass window ribbon (replaces bare concrete slab!)
  const vipGlass = new THREE.Mesh(new THREE.BoxGeometry(264, 2.8, 1.0), glassMat);
  vipGlass.position.set(0, 14.5, -mainGsDepth * 0.51);
  mainGs.add(vipGlass);
  const ribGeo = new THREE.BoxGeometry(0.95, 19.6 + mainDrop * 0.5, 1.6);
  for (let r = -6; r <= 6; r++) {
    const rib = new THREE.Mesh(ribGeo, steelMat);
    rib.position.set(r * 21, 9.8 - mainDrop * 0.25, -mainGsDepth * 0.54);
    mainGs.add(rib);
  }
  const mainRoofTxt = new THREE.Mesh(
    new THREE.PlaneGeometry(190, 12.2),
    new THREE.MeshBasicMaterial({ map: makeBannerTexture('SAUDI ARABIA', '#f1f5f9', '#0f172a', '#007a3d') }),
  );
  mainRoofTxt.rotation.x = -Math.PI / 2 + 0.06;
  mainRoofTxt.position.set(0, 20.42, 1.2);
  mainGs.add(mainRoofTxt);
  group.add(mainGs);

  // Additional OSM/satellite-verified grandstands — strict OBB clearance against ALL 1,400 track & pit samples!
  STAND_SPECS.forEach((sp) => {
    const f = sampleTrackFrame(curve, sp.t);
    const latDist = hwAt(sp.t) + APRON_WIDTH + (sp.extraGap ?? 4) + sp.d * 0.5;
    const rawX = f.pos.x + f.right.x * sp.side * latDist;
    const rawZ = f.pos.z + f.right.z * sp.side * latDist;
    const yaw = Math.atan2(-sp.side * f.right.x, -sp.side * f.right.z);
    const placedPos = clearance.pushBoxClear(
      rawX,
      rawZ,
      yaw,
      sp.w + 2,
      sp.d + 2,
      sp.side * f.right.x,
      sp.side * f.right.z,
      6.5,
      70,
    );
    if (!placedPos.ok) return;
    const drop = Math.max(0.5, f.pos.y - GROUND_Y + 0.5);
    const stand = createGrandstand(sp.w, sp.d, sp.h, crowdMat, {
      concrete: concreteMat,
      roof: sp.name.includes('Marina') ? roofMat : roofDarkMat,
      steel: steelMat,
      accentPrimary: saudiGreenMat,
      accentSecondary: sp.side === -1 ? neonPurpleMat : neonCyanMat,
    });
    stand.name = `jeddah_${sp.name}`;
    stand.position.set(placedPos.x, f.pos.y, placedPos.z);
    stand.rotation.y = yaw;
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(sp.w + 2, drop + 0.5, sp.d + 2), plinthMat);
    plinth.position.set(0, -drop * 0.5 + 0.1, 0);
    stand.add(plinth);
    group.add(stand);
  });

  // ---- LANDMARK 2: South & North Pedestrian Overpass Bridges (piers strictly outside track & pit lane!)
  const buildOverpass = (name: string, t: number, spanL: number, spanR: number, width: number, deckY: number, accent: THREE.Material) => {
    const f = sampleTrackFrame(curve, t);
    const drop = Math.max(0.5, f.pos.y - GROUND_Y + 0.8);
    const br = new THREE.Group();
    br.name = name;
    br.position.set(f.pos.x, f.pos.y, f.pos.z);
    br.rotation.y = Math.atan2(f.tan.x, f.tan.z);
    // Note: local +X is LEFT (-right), local -X is RIGHT (+right)
    const span = spanL + spanR;
    const midX = (spanL - spanR) * 0.5;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(span, 5.2, width), concreteMat);
    deck.position.set(midX, deckY, 0);
    const glazing = new THREE.Mesh(new THREE.BoxGeometry(span - 4, 2.8, width + 0.5), glassMat);
    glazing.position.set(midX, deckY, 0);
    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(span + 0.4, 0.5, width + 0.4), roofDarkMat);
    roofCap.position.set(midX, deckY + 2.85, 0);
    const trimL = new THREE.Mesh(new THREE.BoxGeometry(span + 0.6, 0.4, 0.45), accent);
    trimL.position.set(midX, deckY + 2.8, -width * 0.52);
    const trimR = trimL.clone();
    trimR.position.z = width * 0.52;
    const pierH = deckY - 2.2 + drop;
    const pierL = new THREE.Mesh(new THREE.BoxGeometry(4.2, pierH, width * 0.65), plinthMat);
    pierL.position.set(spanL - 2.5, deckY - 2.2 - pierH * 0.5, 0);
    const pierR = pierL.clone();
    pierR.position.x = -spanR + 2.5;
    br.add(deck, glazing, roofCap, trimL, trimR, pierL, pierR);
    group.add(br);
  };
  buildOverpass('jeddah_overpass_south', 0.069, 32, 22, 13, 11.2, neonCyanMat);
  buildOverpass('jeddah_overpass_north', 0.091, 34, 22, 13, 11.8, neonPurpleMat);

  // ---- LANDMARK 3: Jeddah Yacht Club & Marina (dual curved sails + boardwalk + masted yachts)
  const marinaGroup = new THREE.Group();
  marinaGroup.name = 'jeddah_yacht_club';
  marinaGroup.position.set(-195, GROUND_Y + 0.2, -1535);
  const marinaWater = new THREE.Mesh(new THREE.PlaneGeometry(340, 290), seaMat);
  marinaWater.rotation.x = -Math.PI / 2;
  marinaWater.position.set(-50, 0.04, -20);
  marinaGroup.add(marinaWater);
  // Clubhouse grounded on concrete marina quay
  const quay = new THREE.Mesh(new THREE.BoxGeometry(58, 2.2, 116), plinthMat);
  quay.position.set(18, 0.6, 10);
  const ycBase = new THREE.Mesh(new THREE.BoxGeometry(34, 8.8, 84), roofMat);
  ycBase.position.set(18, 5.4, 10);
  const ycGlass = new THREE.Mesh(new THREE.BoxGeometry(34.4, 3.2, 74), glassMat);
  ycGlass.position.set(18, 5.2, 10);
  const ycSailA = new THREE.Mesh(new THREE.ConeGeometry(19, 30, 4), roofMat);
  ycSailA.scale.set(0.6, 1, 1.35);
  ycSailA.position.set(18, 20, -4);
  ycSailA.rotation.y = 0.28;
  const ycSailB = new THREE.Mesh(new THREE.ConeGeometry(14, 22, 4), roofMat);
  ycSailB.scale.set(0.55, 1, 1.25);
  ycSailB.position.set(16, 16, 26);
  ycSailB.rotation.y = -0.2;
  const ycRoofCap = new THREE.Mesh(new THREE.BoxGeometry(35.0, 0.45, 85.0), roofDarkMat);
  ycRoofCap.position.set(18, 9.85, 10);
  const ycRim = new THREE.Mesh(new THREE.BoxGeometry(35.6, 0.35, 85.6), neonCyanMat);
  ycRim.position.set(18, 9.55, 10);
  marinaGroup.add(quay, ycBase, ycGlass, ycSailA, ycSailB, ycRim, ycRoofCap);
  // Piers & luxury masted yachts
  const pierGeo = new THREE.BoxGeometry(96, 1.3, 4.6);
  const hullGeo = new THREE.BoxGeometry(24, 3.4, 6.4);
  const cabinGeo = new THREE.BoxGeometry(11, 2.7, 4.9);
  const mastGeo = new THREE.CylinderGeometry(0.18, 0.26, 13, 5);
  for (let p = 0; p < 3; p++) {
    const pier = new THREE.Mesh(pierGeo, concreteMat);
    pier.position.set(-55, 0.5, -75 + p * 68);
    marinaGroup.add(pier);
    for (let y = 0; y < 4; y++) {
      const yacht = new THREE.Group();
      const hull = new THREE.Mesh(hullGeo, roofMat);
      hull.position.y = 1.4;
      const cabin = new THREE.Mesh(cabinGeo, warmWindowMat);
      cabin.position.set(2, 4.2, 0);
      const deckCap = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.4, 5.2), roofDarkMat);
      deckCap.position.set(2, 5.65, 0);
      const mast = new THREE.Mesh(mastGeo, steelMat);
      mast.position.set(-3, 7.5, 0);
      yacht.position.set(-22 - y * 24, 0.0, -62 + p * 68 + (y % 2) * 28);
      yacht.add(hull, cabin, deckCap, mast);
      marinaGroup.add(yacht);
    }
  }
  group.add(marinaGroup);

  // ---- LANDMARK 4: Al Rahma ("Floating") Mosque — Grounded Stilts + Causeway to Shore
  const mosque = new THREE.Group();
  mosque.name = 'jeddah_al_rahma_mosque';
  mosque.position.set(-465, GROUND_Y + 0.16, -940);
  const mPlatform = new THREE.Mesh(new THREE.BoxGeometry(62, 3.0, 62), roofMat);
  mPlatform.position.y = 4.5;
  const stiltGeo = new THREE.CylinderGeometry(1.15, 1.35, 6.2, 6);
  for (const sx of [-24, 0, 24]) {
    for (const sz of [-24, 0, 24]) {
      const stilt = new THREE.Mesh(stiltGeo, concreteMat);
      stilt.position.set(sx, 1.6, sz);
      mosque.add(stilt);
    }
  }
  // Pier causeway bridging mosque cleanly back to the Red Sea seawall (-348, -880)
  const causeway = new THREE.Mesh(new THREE.BoxGeometry(122, 1.6, 8.5), concreteMat);
  causeway.position.set(62, 3.4, 0);
  const causewayGlow = new THREE.Mesh(new THREE.BoxGeometry(122, 0.25, 0.4), warmWindowMat);
  causewayGlow.position.set(62, 4.35, 4.0);
  const mHall = new THREE.Mesh(new THREE.BoxGeometry(40, 12, 40), roofMat);
  mHall.position.y = 12.0;
  const mWin = new THREE.Mesh(new THREE.BoxGeometry(40.4, 2.2, 30), warmWindowMat);
  mWin.position.y = 10.5;
  const mDome = new THREE.Mesh(
    new THREE.SphereGeometry(14.2, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
    new THREE.MeshStandardMaterial({ color: 0x14b8a6, emissive: 0x0f766e, emissiveIntensity: 0.52, roughness: 0.28 }),
  );
  mDome.position.y = 17.8;
  const mMinaret = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.5, 54, 8), roofMat);
  mMinaret.position.set(20, 27, -20);
  const mBalcony = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.4, 1.2, 8), plinthMat);
  mBalcony.position.set(20, 44, -20);
  const mFinial = new THREE.Mesh(new THREE.SphereGeometry(2.1, 8, 8), warmWindowMat);
  mFinial.position.set(20, 55.2, -20);
  mosque.add(mPlatform, causeway, causewayGlow, mHall, mWin, mDome, mMinaret, mBalcony, mFinial);
  group.add(mosque);

  // ---- LANDMARK 5: Tiered Lit-Window Jeddah Night Skyline + Shangri-La + King Fahd Fountain
  const skylineGroup = new THREE.Group();
  skylineGroup.name = 'jeddah_skyline';
  const winTex = makeSkylineWindowTexture();
  const towerCount = 46;
  const towerGeo = new THREE.BoxGeometry(1, 1, 1);
  const towerMat = new THREE.MeshBasicMaterial({ map: winTex });
  const towers = new THREE.InstancedMesh(towerGeo, towerMat, towerCount);
  const setbacks = new THREE.InstancedMesh(towerGeo, roofDarkMat, towerCount);
  const rimGeo = new THREE.BoxGeometry(1.03, 1.0, 1.03);
  const rims = new THREE.InstancedMesh(rimGeo, new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72 }), towerCount);
  for (let i = 0; i < towerCount; i++) {
    const z = -1550 + i * 72 + ((i * 37) % 30);
    const x = 440 + ((i * 197) % 420);
    const w = 24 + (i % 5) * 8;
    const d = 24 + ((i * 3) % 4) * 9;
    const h = i % 7 === 0 ? 155 + (i % 3) * 35 : 54 + ((i * 29) % 72);
    // Main tower shaft grounded firmly at GROUND_Y
    dummy.position.set(x, GROUND_Y + h * 0.5, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    towers.setMatrixAt(i, dummy.matrix);
    // Architectural upper setback penthouse tier (no flat glowing lid!)
    const sh = 10 + (i % 4) * 6;
    dummy.position.set(x, GROUND_Y + h + sh * 0.5, z);
    dummy.scale.set(w * 0.68, sh, d * 0.68);
    dummy.updateMatrix();
    setbacks.setMatrixAt(i, dummy.matrix);
    // Crisp thin glowing parapet ring at setback base
    dummy.position.set(x, GROUND_Y + h + 0.55, z);
    dummy.scale.set(w, 1.1, d);
    dummy.updateMatrix();
    rims.setMatrixAt(i, dummy.matrix);
  }
  towers.instanceMatrix.needsUpdate = true;
  setbacks.instanceMatrix.needsUpdate = true;
  rims.instanceMatrix.needsUpdate = true;
  skylineGroup.add(towers, setbacks, rims);

  // Shangri-La Jeddah silhouette (stepped glass tower east of T27)
  const shang = new THREE.Mesh(new THREE.BoxGeometry(44, 210, 32), glassMat);
  shang.position.set(620, GROUND_Y + 105, 1140);
  const shangTop = new THREE.Mesh(new THREE.BoxGeometry(28, 34, 22), glassMat);
  shangTop.position.set(620, GROUND_Y + 227, 1140);
  const shangCrown = new THREE.Mesh(new THREE.BoxGeometry(30, 3.2, 24), warmWindowMat);
  shangCrown.position.set(620, GROUND_Y + 245, 1140);
  skylineGroup.add(shang, shangTop, shangCrown);

  // Distant King Fahd Fountain glowing seawater plume over southern Red Sea horizon
  const fountain = new THREE.Mesh(
    new THREE.ConeGeometry(8.5, 225, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.48, side: THREE.DoubleSide }),
  );
  fountain.position.set(-560, GROUND_Y + 112, 1880);
  skylineGroup.add(fountain);
  group.add(skylineGroup);

  // ---- Street-Circuit Barriers (solid down to deck)
  const barrierGeo = new THREE.BoxGeometry(1.1, 1.35, 22);
  const barrierCount = 240;
  const barPositions: { x: number; y: number; z: number; yaw: number; ci: number }[] = [];
  for (let i = 0; i < barrierCount; i++) {
    const t = i / barrierCount;
    const f = sampleTrackFrame(curve, t);
    const bank = bankAt(t);
    for (const side of [-1, 1] as const) {
      if (side === -1 && inPitLaneZone(t)) continue;
      const lat = side * (hwAt(t) + APRON_WIDTH - 0.5);
      barPositions.push({
        x: f.pos.x + f.right.x * (lat * Math.cos(bank)),
        y: f.pos.y + lat * Math.sin(bank) + 0.58,
        z: f.pos.z + f.right.z * (lat * Math.cos(bank)),
        yaw: Math.atan2(f.tan.x, f.tan.z),
        ci: (i + (side > 0 ? 1 : 0)) % 3,
      });
    }
  }
  const barrierMats = [
    new THREE.MeshLambertMaterial({ color: 0x006c35 }),
    new THREE.MeshLambertMaterial({ color: 0xe2e8f0 }),
    new THREE.MeshLambertMaterial({ color: 0x0f766e }),
  ];
  barrierMats.forEach((mat, ci) => {
    const subset = barPositions.filter((b) => b.ci === ci);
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

  // ---- Braking Boards (150/100/50 m before T1, T13, T22, T27)
  const brakeZones = [0.092, 0.402, 0.708, 0.912];
  const boardGeo = new THREE.PlaneGeometry(2.4, 2.2);
  brakeZones.forEach((bt) => {
    [150, 100, 50].forEach((m) => {
      const t = (1 + bt - m / length) % 1;
      const f = sampleTrackFrame(curve, t);
      const lat = hwAt(t) + APRON_WIDTH - 0.8;
      const mat = new THREE.MeshBasicMaterial({ map: makeBrakingBoardTexture(m, '#007a3d'), side: THREE.DoubleSide });
      const b = new THREE.Mesh(boardGeo, mat);
      b.position.set(f.pos.x + f.right.x * lat, f.pos.y + 1.8, f.pos.z + f.right.z * lat);
      b.rotation.y = Math.atan2(-f.tan.x, -f.tan.z);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.8, 0.18), steelMat);
      post.position.set(b.position.x, f.pos.y + 0.8, b.position.z);
      group.add(b, post);
    });
  });

  // ---- Continuous Jeddah Night Floodlights (72 masts grounded to GROUND_Y + angled hoods + halos)
  const poleCount = 72;
  const poleGeo = new THREE.CylinderGeometry(0.18, 0.32, 1, 6);
  const poles = new THREE.InstancedMesh(poleGeo, steelMat, poleCount);
  const hoodGeo = new THREE.BoxGeometry(2.8, 0.55, 0.95);
  const hoods = new THREE.InstancedMesh(hoodGeo, warmWindowMat, poleCount);
  const glowMat = new THREE.MeshBasicMaterial({
    map: makeFloodlightGlowTexture(),
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const glowGeo = new THREE.PlaneGeometry(8.8, 8.8);
  const glows = new THREE.InstancedMesh(glowGeo, glowMat, poleCount);
  for (let i = 0; i < poleCount; i++) {
    const t = i / poleCount;
    const f = sampleTrackFrame(curve, t);
    const side = inPitLaneZone(t) ? 1 : i % 2 === 0 ? 1 : -1;
    const lat = side * (hwAt(t) + APRON_WIDTH + 2.4);
    const px = f.pos.x + f.right.x * lat;
    const pz = f.pos.z + f.right.z * lat;
    const topY = f.pos.y + 15.6;
    const h = topY - GROUND_Y;
    dummy.position.set(px, GROUND_Y + h * 0.5, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, h, 1);
    dummy.updateMatrix();
    poles.setMatrixAt(i, dummy.matrix);
    dummy.position.set(px - f.right.x * side * 0.8, topY, pz - f.right.z * side * 0.8);
    dummy.rotation.set(0, Math.atan2(-f.right.x * side, -f.right.z * side), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    hoods.setMatrixAt(i, dummy.matrix);
    dummy.position.set(px - f.right.x * side * 1.1, topY - 0.15, pz - f.right.z * side * 1.1);
    dummy.updateMatrix();
    glows.setMatrixAt(i, dummy.matrix);
  }
  poles.instanceMatrix.needsUpdate = true;
  hoods.instanceMatrix.needsUpdate = true;
  glows.instanceMatrix.needsUpdate = true;
  group.add(poles, hoods, glows);

  // ---- Red Sea Arching Multi-Frond Date Palms (strict 1,400-point dense clearance -> ZERO palms on asphalt!)
  const palmCount = 240;
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.42, 8.6, 6);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6b4f35 });
  const frondGeo = buildDatePalmCanopyGeometry();
  const frondMat = new THREE.MeshLambertMaterial({ color: 0x1e663f, side: THREE.DoubleSide });
  const pTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, palmCount);
  const pFronds = new THREE.InstancedMesh(frondGeo, frondMat, palmCount);
  let placed = 0;
  for (let seed = 1; placed < palmCount && seed < 6000; seed++) {
    const rx = Math.sin(seed * 12.9898) * 43758.5453;
    const rz = Math.sin(seed * 78.233) * 19341.1234;
    const x = -280 + (rx - Math.floor(rx)) * 760;
    const z = -1420 + (rz - Math.floor(rz)) * 2840;
    const lx = (x + 14) / 134;
    const lz = (z - 855) / 242;
    if (lx * lx + lz * lz < 1) continue;
    if (!clearance.isPointClear(x, z, 20)) continue;
    const sc = 0.85 + ((seed * 31) % 10) * 0.06;
    dummy.position.set(x, GROUND_Y + 4.1 * sc, z);
    dummy.rotation.set(0, seed * 0.7, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    pTrunks.setMatrixAt(placed, dummy.matrix);
    dummy.position.set(x, GROUND_Y + 8.35 * sc, z);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    pFronds.setMatrixAt(placed, dummy.matrix);
    placed++;
  }
  pTrunks.count = placed;
  pFronds.count = placed;
  pTrunks.instanceMatrix.needsUpdate = true;
  pFronds.instanceMatrix.needsUpdate = true;
  group.add(pTrunks, pFronds);

  // ---- Minimap (180 points) & 10 Broadcast Cameras
  const minimapPoints: { x: number; z: number }[] = [];
  for (let i = 0; i < 180; i++) {
    const p = curve.getPointAt(i / 180);
    minimapPoints.push({ x: p.x, z: p.z });
  }

  const broadcastCams: BroadcastCam[] = [
    { t: 0.06, lat: 26, h: 17, fov: 46 },
    { t: 0.10, lat: 24, h: 15, fov: 45 },
    { t: 0.20, lat: -22, h: 16, fov: 44 },
    { t: 0.30, lat: 24, h: 15, fov: 45 },
    { t: 0.415, lat: 30, h: 18, fov: 48 },
    { t: 0.52, lat: -26, h: 16, fov: 46 },
    { t: 0.62, lat: 24, h: 15, fov: 44 },
    { t: 0.72, lat: -26, h: 16, fov: 46 },
    { t: 0.84, lat: 24, h: 15, fov: 45 },
    { t: 0.925, lat: 28, h: 16, fov: 46 },
  ].map(({ t, lat, h, fov }) => {
    const f = sampleTrackFrame(curve, t);
    return { t, pos: new THREE.Vector3(f.pos.x + f.right.x * lat, f.pos.y + h, f.pos.z + f.right.z * lat), fov };
  });

  validateIndexedGeometries(group);

  return {
    group,
    curve,
    length,
    halfWidth: JEDDAH_HALF_WIDTH,
    kerbWidth: KERB_WIDTH,
    getHalfWidthAt: (t: number) => profile.getHalfWidthAt(t),
    getBankAngleAt: (t: number) => profile.getBankAngleAt(t),
    minimapPoints,
    pitLaneInfo: {
      entryT: PIT_LANE_START_T,
      wallStartT: 0.985,
      wallEndT: 0.088,
      exitT: PIT_LANE_END_T,
      fastLaneOffset: -13.0,
      boxLaneOffset: -18.5,
      speedLimitStartT: 0.98462,
      speedLimitEndT: 0.05637,
      garageBayOffset: GARAGE_FACADE_LAT - 0.8,
      garageBaySpanM: GARAGE_BAY_SPAN_M,
      laneStartT: PIT_LANE_START_T,
      laneEndT: PIT_LANE_END_T,
      pitInnerLat: PIT_INNER_LAT,
      pitOuterLat: PIT_OUTER_LAT,
      pitEdgeLeftAt: (t) => PIT_OUTER_LAT - plazaExtraM(t),
      pitEdgeRightAt: (t) => (inPitLaneZone(t) ? -hwAt(t) + 0.15 : -hwAt(t)),
      teamBoxes,
      teamColors: { ...DEFAULT_TEAM_COLORS },
    },
    broadcastCams,
    circuitLabel: 'SAUDI ARABIAN GP',
    setStartLights(n: number) {
      for (let i = 0; i < 5; i++) lightMats[i].color.setHex(i < n ? 0xff1e1e : 0x1e293b);
    },
    setTrackWetness(wetness: number) {
      const w = Math.max(0, Math.min(1, wetness));
      asphaltMat.roughness = 0.62 - w * 0.44;
      asphaltMat.metalness = 0.16 + w * 0.36;
      asphaltMat.color.setHex(0xffffff).multiplyScalar(1 - w * 0.28);
    },
    getTargetSpeedKmh: (t) => profile.getTargetSpeedKmh(t),
    getCurvatureAt: (t) => profile.getCurvatureAt(t),
    getIdealLaneAt: (t) => profile.getIdealLaneAt(t),
    isStraightAt: (t) => profile.isStraightAt(t),
  };
}
