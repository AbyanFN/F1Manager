import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { VisibleGroup } from './visibleGroup';
import {
  createHelmetSpoilerGeometry,
  createIridiumVisorMaterial,
  createSculptedHelmetGeometry,
  createSculptedVisorGeometry,
  IRIDIUM_VISOR_PRESETS,
  makeDriverHelmetTexture,
  paintDriverHelmetCanvas,
  pickIridiumPreset,
} from './characterModels';
import type { CarDamageState, LiveryConfig, SponsorConfig, TyreCompound } from '../types';

const TYRE_COLORS: Record<TyreCompound, number> = {
  SOFT: 0xff2e2e,
  MEDIUM: 0xffd500,
  HARD: 0xf4f4f4,
  INTER: 0x00d25b,
  WET: 0x0095ff,
};

export interface F1Car2026Rig {
  root: THREE.Group;
  setDistant: (distant: boolean, batch?: DistantCarBatch) => void;
  setTyreCompound: (compound: TyreCompound) => void;
  setAeroOpen: (frontOpen: number, rearOpen?: number) => void;
  setVisualDamage: (damage?: CarDamageState) => void;
  setLivery: (livery: LiveryConfig, driverCode?: string) => void;
  setDriverHelmet?: (code: string, livery: LiveryConfig) => void;
  setSponsors: (sponsors: SponsorConfig) => void;
  updateMotion: (
    speedKmh: number,
    dt: number,
    harvesting: boolean,
    steerAngle?: number,
    bodyRoll?: number,
    bodyPitch?: number,
    rainLight?: boolean,
  ) => void;
}

type CarPart = THREE.Mesh<THREE.BufferGeometry,
  THREE.MeshBasicMaterial | THREE.MeshLambertMaterial | THREE.MeshPhongMaterial>;

/** One draw per part across the distant field. The source rigs keep their
 * own colours, damage and lights, including when a replay changes the view. */
export class DistantCarBatch extends THREE.Group {
  private readonly batches: THREE.InstancedMesh[] = [];
  private readonly frustum = new THREE.Frustum();
  private readonly scratch = new THREE.Matrix4();
  private readonly bounds = new THREE.Sphere(new THREE.Vector3(), 3.2);

  constructor(private readonly capacity: number) {
    super();
  }

  begin(camera: THREE.PerspectiveCamera) {
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.scratch.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const mesh of this.batches) mesh.count = 0;
  }

  submit(pose: THREE.Group, parts: CarPart[]) {
    this.bounds.center.copy(pose.position);
    if (!this.frustum.intersectsSphere(this.bounds)) return;
    pose.updateMatrix();
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      let mesh = this.batches[i];
      if (!mesh) {
        const mat = part.material.clone();
        mat.color.setHex(0xffffff);
        mesh = new THREE.InstancedMesh(part.geometry, mat, this.capacity);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false; // Culled per car above.
        mesh.count = 0;
        this.batches[i] = mesh;
        this.add(mesh);
      }
      if (!part.visible) continue;
      mesh.setMatrixAt(mesh.count, this.scratch.multiplyMatrices(pose.matrix, part.matrix));
      mesh.setColorAt(mesh.count, part.material.color);
      mesh.count++;
    }
  }

  finish() {
    for (const mesh of this.batches) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
  }
}

function makeTaperedBox(
  wFront: number,
  hFront: number,
  wBack: number,
  hBack: number,
  length: number,
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(1, 1, length);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const isFront = z > 0;
    const w = isFront ? wFront : wBack;
    const h = isFront ? hFront : hBack;
    pos.setX(i, pos.getX(i) * w);
    pos.setY(i, pos.getY(i) * h);
  }
  geo.computeVertexNormals();
  return geo;
}

function createDecalMaterial(
  width: number,
  height: number,
): { material: THREE.MeshBasicMaterial; update: (text: string, color: string) => void } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.colorSpace = THREE.SRGBColorSpace;

  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });

  const update = (text: string, color: string) => {
    ctx.clearRect(0, 0, width, height);
    const label = (text || '').trim().toUpperCase();
    if (!label) {
      texture.needsUpdate = true;
      return;
    }
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontSize = Math.min(height * 0.62, Math.floor((width * 0.86) / Math.max(label.length * 0.62, 1)));
    ctx.font = `900 ${fontSize}px Inter, Arial, sans-serif`;
    ctx.fillText(label, width / 2, height / 2);
    texture.needsUpdate = true;
  };

  return { material, update };
}

// ---- Shared Lightweight Geometries & Textures across ALL 22 Cars (huge mobile GPU memory savings!)
let sharedCache: ReturnType<typeof buildSharedCarAssets> | null = null;
let nextCarHelmetSlot = 0;

function makeShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 64, 6, 32, 64, 30);
  g.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
  g.addColorStop(0.55, 'rgba(0, 0, 0, 0.32)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildSharedCarAssets() {
  const wheelGeo = new THREE.CylinderGeometry(0.335, 0.335, 0.28, 16);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.215, 0.215, 0.292, 12);
  rimGeo.rotateZ(Math.PI / 2);
  const nutGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.305, 8);
  nutGeo.rotateZ(Math.PI / 2);
  const brakeDiscGeo = new THREE.CylinderGeometry(0.165, 0.165, 0.055, 10);
  brakeDiscGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.296, 0.41, 0.048);
  const ringGeo = new THREE.TorusGeometry(0.255, 0.022, 6, 18);
  ringGeo.rotateY(Math.PI / 2);

  // Sculpted full-face F1 helmet + curved wrap-around iridium visor + ducktail spoiler
  const helmetShellGeo = createSculptedHelmetGeometry(0.205, 'driver');
  const helmetSpoilerGeo = createHelmetSpoilerGeometry(0.205);
  const visorArcGeo = createSculptedVisorGeometry(0.205, 'driver');

  const shadowGeo = new THREE.PlaneGeometry(2.35, 5.15);
  shadowGeo.rotateX(-Math.PI / 2);

  // Helper to bake static transform into cloned geometry before merging by material
  const tmpMat4 = new THREE.Matrix4();
  const tmpQuat = new THREE.Quaternion();
  const tmpEuler = new THREE.Euler();
  const tmpPos = new THREE.Vector3();
  const tmpScale = new THREE.Vector3(1, 1, 1);
  const placeGeo = (
    src: THREE.BufferGeometry,
    px = 0,
    py = 0,
    pz = 0,
    rx = 0,
    ry = 0,
    rz = 0,
  ): THREE.BufferGeometry => {
    const g = src.index ? src.toNonIndexed() : src.clone();
    tmpEuler.set(rx, ry, rz);
    tmpQuat.setFromEuler(tmpEuler);
    tmpPos.set(px, py, pz);
    tmpMat4.compose(tmpPos, tmpQuat, tmpScale);
    g.applyMatrix4(tmpMat4);
    return g;
  };
  const mergePlaced = (geos: THREE.BufferGeometry[]): THREE.BufferGeometry => {
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) throw new Error('Failed to merge car geometries');
    return merged;
  };

  // Pre-build raw part geometries once, bake static merged groups, and dispose temp sources
  const floorGeo = makeTaperedBox(1.24, 0.045, 1.56, 0.05, 3.45);
  const floorEdgeGeo = new THREE.BoxGeometry(0.065, 0.042, 2.32);
  const diffuserGeo = makeTaperedBox(0.95, 0.12, 1.12, 0.18, 0.42);
  const monocoqueGeo = makeTaperedBox(0.45, 0.34, 0.62, 0.43, 1.88);
  const noseGeo = makeTaperedBox(0.18, 0.1, 0.44, 0.3, 1.42);
  const noseStripeGeo = makeTaperedBox(0.065, 0.018, 0.15, 0.018, 1.38);
  const sidepodGeo = makeTaperedBox(0.44, 0.3, 0.17, 0.15, 1.72);
  const sidepodLipGeo = new THREE.BoxGeometry(0.42, 0.045, 0.18);
  const sidepodTopGeo = makeTaperedBox(0.4, 0.05, 0.15, 0.04, 1.62);
  const intakeGeo = new THREE.BoxGeometry(0.34, 0.21, 0.06);
  const mirrorStalkGeo = new THREE.BoxGeometry(0.24, 0.02, 0.03);
  const mirrorPodGeo = new THREE.BoxGeometry(0.12, 0.055, 0.075);
  const airboxGeo = makeTaperedBox(0.32, 0.34, 0.24, 0.24, 0.74);
  const airboxIntakeGeo = new THREE.BoxGeometry(0.2, 0.18, 0.05);
  const tcamPillarGeo = new THREE.BoxGeometry(0.04, 0.14, 0.06);
  const engineCoverGeo = makeTaperedBox(0.36, 0.38, 0.16, 0.19, 1.42);
  const sharkFinGeo = new THREE.BoxGeometry(0.028, 0.29, 1.12);
  const cockpitWellGeo = new THREE.BoxGeometry(0.42, 0.08, 0.68);
  const torsoGeo = new THREE.BoxGeometry(0.34, 0.17, 0.22);
  const hansGeo = new THREE.TorusGeometry(0.115, 0.024, 6, 12);
  const armGeo = new THREE.BoxGeometry(0.068, 0.068, 0.19);
  const haloRingGeo = new THREE.TorusGeometry(0.28, 0.027, 6, 16, Math.PI);
  const haloPillarGeo = new THREE.BoxGeometry(0.035, 0.16, 0.2);
  const fwEndplateGeo = new THREE.BoxGeometry(0.034, 0.24, 0.45);
  const fwDiveplaneGeo = new THREE.BoxGeometry(0.06, 0.02, 0.26);
  const rearPillarGeo = new THREE.BoxGeometry(0.055, 0.56, 0.2);
  const beamWingGeo = new THREE.BoxGeometry(0.94, 0.034, 0.18);
  const rearMainGeo = new THREE.BoxGeometry(1.04, 0.045, 0.26);
  const rwEndplateGeo = new THREE.BoxGeometry(0.034, 0.52, 0.46);
  const rwTrimGeo = new THREE.BoxGeometry(0.04, 0.065, 0.46);

  // Merged chassis static groups (shared across ALL 22 cars — saves ~850+ draw calls/frame!)
  const chassisCarbonGeo = mergePlaced([
    placeGeo(floorGeo, 0, 0.12, -0.05),
    placeGeo(diffuserGeo, 0, 0.16, -1.72, -0.22),
    placeGeo(mirrorStalkGeo, -0.38, 0.56, 0.64),
    placeGeo(mirrorStalkGeo, 0.38, 0.56, 0.64),
    placeGeo(tcamPillarGeo, 0, 0.89, -0.12),
    placeGeo(hansGeo, 0, 0.63, 0.31, Math.PI / 2),
    placeGeo(haloRingGeo, 0, 0.65, 0.44, Math.PI / 2, 0, Math.PI),
    placeGeo(haloPillarGeo, 0, 0.59, 0.7, 0.55),
  ]);
  const chassisPrimaryGeo = mergePlaced([
    placeGeo(monocoqueGeo, 0, 0.34, 0.42),
    placeGeo(sidepodGeo, -0.45, 0.31, -0.12, 0, 0.065),
    placeGeo(sidepodGeo, 0.45, 0.31, -0.12, 0, -0.065),
    placeGeo(engineCoverGeo, 0, 0.47, -0.84),
    placeGeo(armGeo, -0.15, 0.575, 0.44, 0, 0.26),
    placeGeo(armGeo, 0.15, 0.575, 0.44, 0, -0.26),
  ]);
  const chassisSecondaryGeo = mergePlaced([
    placeGeo(noseGeo, 0, 0.27, 2.02, 0.075),
    placeGeo(sidepodTopGeo, -0.44, 0.445, -0.15, 0, 0.065),
    placeGeo(sidepodTopGeo, 0.44, 0.445, -0.15, 0, -0.065),
    placeGeo(mirrorPodGeo, -0.51, 0.58, 0.63),
    placeGeo(mirrorPodGeo, 0.51, 0.58, 0.63),
    placeGeo(airboxGeo, 0, 0.66, -0.18),
    placeGeo(sharkFinGeo, 0, 0.74, -0.97),
    placeGeo(torsoGeo, 0, 0.56, 0.3),
  ]);
  const chassisAccentGeo = mergePlaced([
    placeGeo(floorEdgeGeo, -0.78, 0.13, -0.14),
    placeGeo(floorEdgeGeo, 0.78, 0.13, -0.14),
    placeGeo(noseStripeGeo, 0, 0.368, 2.02, 0.075),
    placeGeo(sidepodLipGeo, -0.48, 0.435, 0.66),
    placeGeo(sidepodLipGeo, 0.48, 0.435, 0.66),
  ]);
  const chassisDarkGeo = mergePlaced([
    placeGeo(intakeGeo, -0.48, 0.32, 0.72),
    placeGeo(intakeGeo, 0.48, 0.32, 0.72),
    placeGeo(airboxIntakeGeo, 0, 0.72, 0.18),
    placeGeo(cockpitWellGeo, 0, 0.54, 0.36),
  ]);
  const fwEndplatesGeo = mergePlaced([
    placeGeo(fwEndplateGeo, -0.85, 0.05, 0, 0, 0, 0.1),
    placeGeo(fwEndplateGeo, 0.85, 0.05, 0, 0, 0, -0.1),
  ]);
  const fwDiveplanesGeo = mergePlaced([
    placeGeo(fwDiveplaneGeo, -0.89, 0.08, -0.02, -0.18),
    placeGeo(fwDiveplaneGeo, 0.89, 0.08, -0.02, -0.18),
  ]);
  const rwCarbonGeo = mergePlaced([
    placeGeo(rearPillarGeo, 0, -0.18, 0.06),
    placeGeo(beamWingGeo, 0, -0.34, 0.09, -0.22),
    placeGeo(rearMainGeo, 0, 0.1, 0),
  ]);
  const rwEndplatesGeo = mergePlaced([
    placeGeo(rwEndplateGeo, -0.54, 0, 0),
    placeGeo(rwEndplateGeo, 0.54, 0, 0),
  ]);
  const rwTrimsGeo = mergePlaced([
    placeGeo(rwTrimGeo, -0.54, 0.23, 0),
    placeGeo(rwTrimGeo, 0.54, 0.23, 0),
  ]);
  const crossSpokeGeo = mergePlaced([
    placeGeo(spokeGeo),
    placeGeo(spokeGeo, 0, 0, 0, Math.PI / 2),
  ]);

  // Bake all 16 suspension wishbones into 1 shared BufferGeometry (saves 330 draw calls across 22 cars!)
  const wbParts: THREE.BufferGeometry[] = [];
  const wbWheelPositions: [number, number, number][] = [
    [-0.85, 0.335, 1.56],
    [0.85, 0.335, 1.56],
    [-0.87, 0.335, -1.44],
    [0.87, 0.335, -1.44],
  ];
  const addWishboneGeo = (sx: number, sy: number, sz: number, ex: number, ey: number, ez: number) => {
    const start = new THREE.Vector3(sx, sy, sz);
    const end = new THREE.Vector3(ex, ey, ez);
    const dir = new THREE.Vector3().subVectors(end, start);
    const len = dir.length();
    const box = new THREE.BoxGeometry(0.03, 0.018, len);
    const g = box.toNonIndexed();
    box.dispose();
    const mid = start.clone().addScaledVector(dir, 0.5);
    const m = new THREE.Matrix4().lookAt(mid, end, new THREE.Vector3(0, 1, 0));
    m.setPosition(mid);
    g.applyMatrix4(m);
    wbParts.push(g);
  };
  for (const [wx, wy, wz] of wbWheelPositions) {
    const isFront = wz > 0;
    const innerX = (wx > 0 ? 1 : -1) * (isFront ? 0.18 : 0.15);
    const hubX = wx > 0 ? wx - 0.15 : wx + 0.15;
    addWishboneGeo(innerX, 0.34, wz + 0.14, hubX, wy + 0.08, wz);
    addWishboneGeo(innerX, 0.34, wz - 0.14, hubX, wy + 0.08, wz);
    addWishboneGeo(innerX, 0.2, wz + 0.1, hubX, wy - 0.07, wz);
    addWishboneGeo(innerX, 0.2, wz - 0.1, hubX, wy - 0.07, wz);
  }
  const wishbonesGeo = mergePlaced(wbParts);
  // Far cars share these parts across the grid. Keep the real silhouette and
  // livery, but bake the wheel assemblies and wings into a few rigid meshes.
  const frontMainGeo = makeTaperedBox(1.58, 0.038, 1.7, 0.038, 0.32);
  const distantDark = mergePlaced([
    placeGeo(floorGeo, 0, 0.12, -0.05),
    placeGeo(diffuserGeo, 0, 0.16, -1.72, -0.22),
    placeGeo(rwCarbonGeo, 0, 0.72, -1.86),
    ...wbWheelPositions.map(([x, y, z]) => placeGeo(wheelGeo, x, y, z)),
  ]);
  const distantPrimary = mergePlaced([placeGeo(chassisPrimaryGeo), placeGeo(rwEndplatesGeo, 0, 0.72, -1.86)]);
  const distantSecondary = mergePlaced([placeGeo(chassisSecondaryGeo), placeGeo(rearMainGeo, 0, 0.92, -1.92)]);
  const distantFront = mergePlaced([placeGeo(fwEndplatesGeo), placeGeo(frontMainGeo, 0, -0.04, 0.07)]);

  for (const tmp of [
    floorGeo, floorEdgeGeo, diffuserGeo, monocoqueGeo, noseGeo, noseStripeGeo,
    sidepodGeo, sidepodLipGeo, sidepodTopGeo, intakeGeo, mirrorStalkGeo, mirrorPodGeo,
    airboxGeo, airboxIntakeGeo, tcamPillarGeo, engineCoverGeo, sharkFinGeo,
    cockpitWellGeo, torsoGeo, hansGeo, armGeo, haloRingGeo, haloPillarGeo,
    fwEndplateGeo, fwDiveplaneGeo,
    rearPillarGeo, beamWingGeo, rearMainGeo, rwEndplateGeo, rwTrimGeo, spokeGeo,
  ]) {
    tmp.dispose();
  }

  return {
    distantDark, distantPrimary, distantSecondary, distantFront,
    shadowGeo,
    shadowMat: new THREE.MeshBasicMaterial({
      map: makeShadowTexture(),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
    iridiumVisorMats: IRIDIUM_VISOR_PRESETS.map((p) => createIridiumVisorMaterial(p)),
    carbonMat: new THREE.MeshPhongMaterial({ color: 0x1b202b, specular: 0x2a3345, shininess: 22 }),
    darkIntakeMat: new THREE.MeshBasicMaterial({ color: 0x06080d }),
    tyreMat: new THREE.MeshLambertMaterial({ color: 0x16181e }),
    spokeMat: new THREE.MeshBasicMaterial({ color: 0x94a3b8 }),
    nutMat: new THREE.MeshBasicMaterial({ color: 0xe2e8f0 }),
    wheelDisplayMat: new THREE.MeshBasicMaterial({ color: 0x00ff99 }),
    tcamYellowMat: new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
    chassisCarbonGeo,
    chassisPrimaryGeo,
    chassisSecondaryGeo,
    chassisAccentGeo,
    chassisDarkGeo,
    tcamBarGeo: new THREE.BoxGeometry(0.28, 0.035, 0.055),
    helmetShellGeo,
    helmetSpoilerGeo,
    visorArcGeo,
    steeringWheelGeo: new THREE.BoxGeometry(0.22, 0.11, 0.03),
    wheelDisplayGeo: new THREE.BoxGeometry(0.085, 0.042, 0.035),
    gloveGeo: new THREE.SphereGeometry(0.044, 8, 6),
    frontMainGeo,
    frontFlapGeo: makeTaperedBox(1.56, 0.032, 1.62, 0.032, 0.19),
    fwEndplatesGeo,
    fwDiveplanesGeo,
    rwCarbonGeo,
    rearFlapGeo: new THREE.BoxGeometry(1.02, 0.04, 0.21),
    rwEndplatesGeo,
    rwTrimsGeo,
    ersLedGeo: new THREE.BoxGeometry(0.07, 0.085, 0.05),
    spPlaneGeo: new THREE.PlaneGeometry(1.18, 0.24),
    rwPlaneGeo: new THREE.PlaneGeometry(0.94, 0.17),
    nosePlaneGeo: new THREE.PlaneGeometry(0.28, 0.16),
    wheelGeo,
    rimGeo,
    nutGeo,
    brakeDiscGeo,
    crossSpokeGeo,
    ringGeo,
    wishbonesGeo,
  };
}

function getShared() {
  if (!sharedCache) sharedCache = buildSharedCarAssets();
  return sharedCache;
}

/**
 * Sleek lightweight 2026-regulation F1 car with glossy livery zones, glowing brakes,
 * ground contact shadow, editable sponsor decals, and viral parody-style Chibi F1 Driver!
 */
export function createF1Car2026(mobile = false): F1Car2026Rig {
  const S = getShared();
  const carSlot = nextCarHelmetSlot++;
  const root = new VisibleGroup();

  // Lightweight ground contact shadow quad (huge visual grounding with zero real shadow-map cost!)
  const contactShadow = new THREE.Mesh(S.shadowGeo, S.shadowMat);
  contactShadow.position.set(0, 0.03, 0.18);
  root.add(contactShadow);

  // Separate local pivot for suspension pitch/roll so root.quaternion is never overwritten
  const chassisPivot = new THREE.Group();
  root.add(chassisPivot);

  // Editable Glossy Livery Zone Materials (fast Phong highlights under Bahrain floodlights!)
  const primaryMat = new THREE.MeshPhongMaterial({ color: 0x161c28, specular: 0x475569, shininess: 48 });
  const secondaryMat = new THREE.MeshPhongMaterial({ color: 0xe10600, specular: 0x94a3b8, shininess: 55 });
  const accentMat = new THREE.MeshPhongMaterial({ color: 0x00d2ff, specular: 0xcbd5e1, shininess: 65 });

  // 1-5. Batched Static Chassis + Sidepods + Mirrors + Airbox + Shark Fin + Cockpit + Halo + Suit (31 -> 5 draw calls!)
  chassisPivot.add(
    new THREE.Mesh(S.chassisCarbonGeo, S.carbonMat),
    new THREE.Mesh(S.chassisPrimaryGeo, primaryMat),
    new THREE.Mesh(S.chassisSecondaryGeo, secondaryMat),
    new THREE.Mesh(S.chassisAccentGeo, accentMat),
    new THREE.Mesh(S.chassisDarkGeo, S.darkIntakeMat),
  );

  const tcamBar = new THREE.Mesh(S.tcamBarGeo, S.tcamYellowMat);
  tcamBar.position.set(0, 0.96, -0.12);
  chassisPivot.add(tcamBar);

  // Stylized sculpted full-face F1 helmet + glossy iridium visor (unique per car/driver!)
  const driverGroup = new THREE.Group();
  driverGroup.position.set(0, 0.54, 0.32);

  const chibiHead = new THREE.Group();
  chibiHead.position.set(0, 0.235, -0.01);

  const helmetTexObj = makeDriverHelmetTexture({
    seed: `car|${carSlot}`,
    primary: '#161c28',
    secondary: '#e10600',
    accent: '#00d2ff',
  });
  const helmetMat = new THREE.MeshPhongMaterial({
    map: helmetTexObj.texture,
    specular: 0xffffff,
    shininess: 120,
  });

  const helmetShell = new THREE.Mesh(S.helmetShellGeo, helmetMat);
  const helmetSpoiler = new THREE.Mesh(S.helmetSpoilerGeo, primaryMat);
  const visorMesh = new THREE.Mesh(
    S.visorArcGeo,
    S.iridiumVisorMats[carSlot % S.iridiumVisorMats.length],
  );
  chibiHead.add(helmetShell, helmetSpoiler, visorMesh);

  const applyCarHelmet = (livery: LiveryConfig, driverCode?: string) => {
    const seed = driverCode
      ? `${driverCode}|${livery.primary}`
      : `${livery.primary}|${livery.secondary}|${livery.accent}|slot${carSlot % 2}`;
    if (helmetTexObj.ctx) {
      paintDriverHelmetCanvas(helmetTexObj.ctx, {
        seed,
        primary: livery.primary,
        secondary: livery.secondary,
        accent: livery.accent,
        code: driverCode,
      });
      helmetTexObj.texture.needsUpdate = true;
    }
    const preset = pickIridiumPreset(seed);
    visorMesh.material = S.iridiumVisorMats[IRIDIUM_VISOR_PRESETS.indexOf(preset)];
  };

  driverGroup.add(chibiHead);

  // Rotating F1 Steering Wheel + Live Green Telemetry Display + Chunky Chibi Gloves
  const wheelPivot = new THREE.Group();
  wheelPivot.position.set(0, 0.06, 0.24);
  wheelPivot.rotation.x = -0.35;

  const steeringWheel = new THREE.Mesh(S.steeringWheelGeo, S.carbonMat);
  wheelPivot.add(steeringWheel);

  const wheelDisplay = new THREE.Mesh(S.wheelDisplayGeo, S.wheelDisplayMat);
  wheelDisplay.position.set(0, 0.015, 0.004);
  wheelPivot.add(wheelDisplay);

  for (const side of [-1, 1]) {
    const glove = new THREE.Mesh(S.gloveGeo, accentMat);
    glove.position.set(side * 0.11, 0, 0.005);
    wheelPivot.add(glove);
  }
  driverGroup.add(wheelPivot);

  chassisPivot.add(driverGroup);

  // 6. Front Wing (2026 Active Aero Multi-Element + Endplate Diveplanes)
  const frontWingGroup = new THREE.Group();
  frontWingGroup.position.set(0, 0.16, 2.48);
  chassisPivot.add(frontWingGroup);

  const frontMain = new THREE.Mesh(S.frontMainGeo, S.carbonMat);
  frontMain.position.set(0, -0.04, 0.07);
  frontWingGroup.add(frontMain);

  const frontFlap = new THREE.Mesh(S.frontFlapGeo, secondaryMat);
  frontFlap.position.set(0, 0.032, -0.075);
  frontWingGroup.add(frontFlap);

  frontWingGroup.add(
    new THREE.Mesh(S.fwEndplatesGeo, primaryMat),
    new THREE.Mesh(S.fwDiveplanesGeo, accentMat),
  );

  // 7. Rear Wing (Beam Wing + Mainplane + Active Aero Flap + Endplates + ERS LED)
  const rearWingGroup = new THREE.Group();
  rearWingGroup.position.set(0, 0.72, -1.86);
  chassisPivot.add(rearWingGroup);

  rearWingGroup.add(new THREE.Mesh(S.rwCarbonGeo, S.carbonMat));

  const rearFlap = new THREE.Mesh(S.rearFlapGeo, secondaryMat);
  rearFlap.position.set(0, 0.2, -0.06);
  rearWingGroup.add(rearFlap);

  rearWingGroup.add(
    new THREE.Mesh(S.rwEndplatesGeo, primaryMat),
    new THREE.Mesh(S.rwTrimsGeo, accentMat),
  );

  const ersLedMat = new THREE.MeshBasicMaterial({ color: 0xff2200 });
  const ersLed = new THREE.Mesh(S.ersLedGeo, ersLedMat);
  ersLed.position.set(0, 0.28, -1.9);
  chassisPivot.add(ersLed);

  // 8. 4x 18-Inch Wheels + Glowing Carbon Brake Discs + Batched Suspension Wishbones (16 -> 1 draw call!)
  const ringMat = new THREE.MeshBasicMaterial({ color: TYRE_COLORS.SOFT });
  const brakeDiscMat = new THREE.MeshBasicMaterial({ color: 0x262932 });

  const wheelPositions: [number, number, number][] = [
    [-0.85, 0.335, 1.56],
    [0.85, 0.335, 1.56],
    [-0.87, 0.335, -1.44],
    [0.87, 0.335, -1.44],
  ];

  // Four identical wheel assemblies, six draws. Only the spokes need spin:
  // rotating a faceted tyre or ring makes the silhouette shimmer at speed.
  function wheelPart(geometry: THREE.BufferGeometry, material: THREE.Material) {
    const mesh = new THREE.InstancedMesh(geometry, material, wheelPositions.length);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.335, 0), 2.3);
    root.add(mesh);
    return mesh;
  }
  const tyres = wheelPart(S.wheelGeo, S.tyreMat);
  const rims = wheelPart(S.rimGeo, S.carbonMat);
  const nuts = wheelPart(S.nutGeo, S.nutMat);
  const discs = wheelPart(S.brakeDiscGeo, brakeDiscMat);
  const rings = wheelPart(S.ringGeo, ringMat);
  const spokes = wheelPart(S.crossSpokeGeo, S.spokeMat);
  const steeringParts = [tyres, rims, nuts, discs, rings];
  const axle = new THREE.Matrix4();
  const local = new THREE.Matrix4();
  let turn = 0;
  let spin = 0;
  let lastTurn = NaN;
  let lastSpin = NaN;
  function syncWheels() {
    const steer = turn !== lastTurn;
    if (!steer && spin === lastSpin) return;
    for (let i = 0; i < wheelPositions.length; i++) {
      const [x, y, z] = wheelPositions[i];
      axle.makeRotationY(i < 2 ? turn : 0).setPosition(x, y, z);
      if (steer) {
        tyres.setMatrixAt(i, axle);
        rims.setMatrixAt(i, axle);
        nuts.setMatrixAt(i, axle);
        discs.setMatrixAt(i, local.makeTranslation(x > 0 ? -0.11 : 0.11, 0, 0).premultiply(axle));
        rings.setMatrixAt(i, local.makeTranslation(x > 0 ? 0.145 : -0.145, 0, 0).premultiply(axle));
      }
      spokes.setMatrixAt(i, local.makeRotationX(spin).premultiply(axle));
    }
    if (steer) {
      for (const mesh of steeringParts) mesh.instanceMatrix.needsUpdate = true;
      lastTurn = turn;
    }
    spokes.instanceMatrix.needsUpdate = true;
    lastSpin = spin;
  }
  syncWheels();
  root.add(new THREE.Mesh(S.wishbonesGeo, S.carbonMat));

  // 9. Editable Sponsor Decal Slots (Sidepods L/R, Rear Wing, Nose)
  const sidepodDecal = createDecalMaterial(256, 64);
  const rearWingDecal = createDecalMaterial(256, 64);
  const noseDecal = createDecalMaterial(128, 64);

  for (const side of [-1, 1]) {
    const spPlane = new THREE.Mesh(S.spPlaneGeo, sidepodDecal.material);
    spPlane.position.set(side * 0.68, 0.32, -0.05);
    spPlane.rotation.y = side * (Math.PI / 2 - 0.065);
    chassisPivot.add(spPlane);
  }

  const rwPlane = new THREE.Mesh(S.rwPlaneGeo, rearWingDecal.material);
  rwPlane.position.set(0, 0.025, 0);
  rwPlane.rotation.x = -Math.PI / 2;
  rearFlap.add(rwPlane);

  const rwBackPlane = new THREE.Mesh(S.rwPlaneGeo, rearWingDecal.material);
  rwBackPlane.position.set(0, 0, -0.108);
  rwBackPlane.rotation.y = Math.PI;
  rearFlap.add(rwBackPlane);

  const nosePlane = new THREE.Mesh(S.nosePlaneGeo, noseDecal.material);
  nosePlane.position.set(0, 0.365, 2.24);
  nosePlane.rotation.x = -Math.PI / 2 + 0.075;
  chassisPivot.add(nosePlane);

  sidepodDecal.update('APEX TECH', '#ffffff');
  rearWingDecal.update('VELOCITY', '#ffffff');
  noseDecal.update('APEX', '#ffffff');

  let blinkTimer = 0;
  let ledClock = 0; // rear FIA light: independent of the chibi head-bob timer
  let brakeHeat = 0;
  const brakeColdCol = new THREE.Color(0x262932);
  const brakeHotCol = new THREE.Color(0xff4d00);

  let lastCompound: TyreCompound = 'SOFT';
  let lastAeroF = -1;
  let lastAeroR = -1;
  let lastFwState = 2; // 2=ok, 1=damaged, 0=missing
  let lastRwBroken = false;
  let lastLiveryKey = '';
  let lastSponsorKey = '';
  let lastLedHex = -1;

  const pose = mobile ? new VisibleGroup() : root;
  const distant = mobile ? new VisibleGroup() : null;
  const parts: CarPart[] = [];
  let distantWing: CarPart | undefined;
  if (distant) {
    distant.visible = false;
    distantWing = new THREE.Mesh(S.distantFront, primaryMat);
    distantWing.position.copy(frontWingGroup.position);
    parts.push(
      new THREE.Mesh(S.distantDark, S.tyreMat),
      new THREE.Mesh(S.distantPrimary, primaryMat),
      new THREE.Mesh(S.distantSecondary, secondaryMat),
      new THREE.Mesh(S.chassisAccentGeo, accentMat),
      distantWing,
      ersLed.clone(),
      contactShadow.clone(),
    );
    for (const part of parts) part.updateMatrix();
    distant.add(...parts);
    pose.add(root, distant);
  }

  return {
    root: pose,
    setDistant(far, batch) {
      if (!distant) return;
      distant.visible = far && !batch;
      root.visible = !far;
      if (!far && pose.visible) syncWheels();
      if (far && batch && pose.visible) batch.submit(pose, parts);
    },
    setTyreCompound(compound: TyreCompound) {
      if (compound === lastCompound) return;
      lastCompound = compound;
      ringMat.color.setHex(TYRE_COLORS[compound]);
    },
    setAeroOpen(frontOpen: number, rearOpen = frontOpen) {
      const f = Math.max(0, Math.min(1, frontOpen));
      const r = Math.max(0, Math.min(1, rearOpen));
      if (Math.abs(f - lastAeroF) < 0.002 && Math.abs(r - lastAeroR) < 0.002) return;
      lastAeroF = f;
      lastAeroR = r;
      frontFlap.rotation.x = THREE.MathUtils.lerp(-0.42, -0.04, f);
      rearFlap.rotation.x = THREE.MathUtils.lerp(-0.62, 0.03, r);
      rearFlap.position.y = THREE.MathUtils.lerp(0.2, 0.16, r);
    },
    setVisualDamage(damage?: CarDamageState) {
      const fw = damage?.frontWing ?? 100;
      const fwState = fw < 45 ? 0 : fw < 75 ? 1 : 2;
      if (fwState !== lastFwState) {
        lastFwState = fwState;
        if (distantWing) distantWing.visible = fwState !== 0;
        if (fwState === 0) {
          frontWingGroup.visible = false;
        } else if (fwState === 1) {
          frontWingGroup.visible = true;
          frontWingGroup.rotation.z = 0.14;
          frontWingGroup.position.y = 0.11;
        } else {
          frontWingGroup.visible = true;
          frontWingGroup.rotation.z = 0;
          frontWingGroup.position.y = 0.16;
        }
      }
      const rwBroken = (damage?.rearWing ?? 100) < 55;
      if (rwBroken !== lastRwBroken) {
        lastRwBroken = rwBroken;
        rearWingGroup.rotation.z = rwBroken ? -0.11 : 0;
      }
    },
    setLivery(livery: LiveryConfig, driverCode?: string) {
      const key = `${livery.primary}|${livery.secondary}|${livery.accent}|${driverCode ?? ''}`;
      if (key === lastLiveryKey) return;
      lastLiveryKey = key;
      primaryMat.color.set(livery.primary);
      secondaryMat.color.set(livery.secondary);
      accentMat.color.set(livery.accent);
      applyCarHelmet(livery, driverCode);
    },
    setDriverHelmet(code: string, livery: LiveryConfig) {
      applyCarHelmet(livery, code);
    },
    setSponsors(sponsors: SponsorConfig) {
      const key = `${sponsors.sidepodText}|${sponsors.rearWingText}|${sponsors.noseText}|${sponsors.textColor}`;
      if (key === lastSponsorKey) return;
      lastSponsorKey = key;
      sidepodDecal.update(sponsors.sidepodText, sponsors.textColor);
      rearWingDecal.update(sponsors.rearWingText, sponsors.textColor);
      noseDecal.update(sponsors.noseText, sponsors.textColor);
    },
    updateMotion(
      speedKmh: number,
      dt: number,
      harvesting: boolean,
      steerAngle = 0,
      bodyRoll = 0,
      bodyPitch = 0,
      rainLight = false,
    ) {
      spin = (spin + (speedKmh / 3.6 / 0.335) * dt) % (2 * Math.PI);
      turn = THREE.MathUtils.lerp(turn, steerAngle, 1 - Math.exp(-dt * 8));
      if (root.visible) syncWheels();
      // Steering wheel visibly turns with driver inputs!
      const rimRate = 1 - Math.exp(-dt * 9.0);
      wheelPivot.rotation.z = THREE.MathUtils.lerp(wheelPivot.rotation.z, -steerAngle * 2.2, rimRate);
      const smoothRate = 1 - Math.exp(-dt * 11.0); // chibi driver head look-into-apex damping

      // Silky frame-rate-independent suspension roll & pitch
      const suspRate = 1 - Math.exp(-dt * 8.5);
      chassisPivot.rotation.z = THREE.MathUtils.lerp(chassisPivot.rotation.z, bodyRoll, suspRate);
      chassisPivot.rotation.x = THREE.MathUtils.lerp(chassisPivot.rotation.x, bodyPitch, suspRate);

      // Glowing carbon brake discs under heavy Bahrain braking (bodyPitch > 0.008)
      const wantBrake = bodyPitch > 0.007 ? Math.min(1, (bodyPitch - 0.007) * 55) : 0;
      brakeHeat = THREE.MathUtils.lerp(brakeHeat, wantBrake, 1 - Math.exp(-dt * (wantBrake > brakeHeat ? 10 : 3.5)));
      brakeDiscMat.color.copy(brakeColdCol).lerp(brakeHotCol, brakeHeat);

      blinkTimer += dt * (harvesting ? 12 : 3.2);
      // Expressive parody-chibi head motion: looks into apex, tilts playfully, subtle energy bob
      const targetHeadY = THREE.MathUtils.clamp(steerAngle * 0.72, -0.42, 0.42);
      const targetHeadZ = Math.sin(blinkTimer * 0.65) * 0.035 + steerAngle * 0.38;
      const targetHeadX = THREE.MathUtils.lerp(0.06, -0.04, Math.min(1, speedKmh / 330)) + bodyPitch * 1.8;
      chibiHead.rotation.y = THREE.MathUtils.lerp(chibiHead.rotation.y, targetHeadY, smoothRate);
      chibiHead.rotation.z = THREE.MathUtils.lerp(chibiHead.rotation.z, targetHeadZ, smoothRate);
      chibiHead.rotation.x = THREE.MathUtils.lerp(chibiHead.rotation.x, targetHeadX, smoothRate);

      // Rear FIA light: fast 4 Hz flash while harvesting / lifting, slower 2 Hz flash in the wet, else dim
      ledClock = (ledClock + dt) % 1;
      const flashHz = harvesting ? 4 : rainLight ? 2 : 0;
      const wantLedHex = flashHz > 0 ? ((ledClock * flashHz) % 1 < 0.5 ? 0xff2200 : 0x330500) : 0x220404;
      if (wantLedHex !== lastLedHex) {
        lastLedHex = wantLedHex;
        (ersLed.material as THREE.MeshBasicMaterial).color.setHex(wantLedHex);
      }
    },
  };
}
