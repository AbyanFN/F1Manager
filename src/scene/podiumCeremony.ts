import * as THREE from 'three';
import type { BahrainTrack } from './bahrainTrack';
import { disposeObjectTree } from './disposeUtils';
import type { LiveryConfig } from '../types';

export type CeremonyPhase = 'IDLE' | 'PARC_FERME' | 'PODIUM';

export interface PodiumEntry {
  carIndex: number;
  code: string;
  name: string;
  teamShort: string;
  teamColor: string;
  livery: LiveryConfig;
}

export interface CeremonyCameraPose {
  pos: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
  snap: boolean;
}

export interface PodiumCeremonySystem {
  isActive: () => boolean;
  getPhase: () => CeremonyPhase;
  start: (top3: PodiumEntry[]) => void;
  stop: () => void;
  /** Removes the ceremony meshes from the scene (used when the active 3D circuit is swapped). */
  dispose: () => void;
  /**
   * Advances ceremony animations; returns camera pose, active top3 car transforms for Parc Fermé,
   * whether a broadcast cut flash just happened, and whether ceremony just finished.
   */
  update: (
    dt: number,
    placeCarFn: (carIndex: number, pos: THREE.Vector3, quat: THREE.Quaternion, bounceY: number) => void,
    hideCarFn: (carIndex: number) => void,
    totalCars: number,
  ) => {
    camera: CeremonyCameraPose | null;
    phase: CeremonyPhase;
    justCutToPodium: boolean;
    finished: boolean;
  };
}

// ---------------------------------------------------------------- tiny easing toolbox
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeInOut = (u: number) => {
  const t = clamp01(u);
  return t * t * (3 - 2 * t);
};
const easeOutCubic = (u: number) => 1 - Math.pow(1 - clamp01(u), 3);
const easeOutBack = (u: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const t = clamp01(u) - 1;
  return 1 + c3 * t * t * t + c1 * t * t;
};
const smoothFade = (t: number, start: number, end: number) => easeInOut((t - start) / Math.max(1e-4, end - start));
/** 1 inside [a,b], fading smoothly over `fade` seconds on both sides. */
const windowed = (t: number, a: number, b: number, fade = 0.3) =>
  smoothFade(t, a - fade * 0.5, a + fade * 0.5) * (1 - smoothFade(t, b - fade * 0.5, b + fade * 0.5));

// ---------------------------------------------------------------- procedural textures
function makeMarkerBoardTex(rank: number, accentHex: string) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0c111c';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 128, 16);
  ctx.fillRect(0, 112, 128, 16);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 74px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(rank), 64, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePodiumBannerTex(gpTitle: string, circuitLine: string) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  const bg = ctx.createLinearGradient(0, 0, 512, 192);
  bg.addColorStop(0, '#0a1020');
  bg.addColorStop(0.5, '#191025');
  bg.addColorStop(1, '#0c1428');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 192);
  ctx.fillStyle = '#e10600';
  ctx.fillRect(0, 0, 512, 14);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 14, 512, 6);
  ctx.fillStyle = '#e10600';
  ctx.fillRect(0, 178, 512, 14);
  ctx.fillStyle = '#facc15';
  ctx.font = '900 22px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('FORMULA 1 · 2026 WORLD CHAMPIONSHIP', 256, 56);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 42px Inter, Arial, sans-serif';
  ctx.fillText(gpTitle, 256, 112);
  ctx.fillStyle = '#38bdf8';
  ctx.font = '800 18px Inter, Arial, sans-serif';
  ctx.fillText(circuitLine, 256, 152);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Lollipopman-style joyful celebrating visor (glossy glass + happy ^ ^ eyes + blush). */
function makeHappyVisorTex() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const bg = ctx.createLinearGradient(0, 0, 0, 64);
  bg.addColorStop(0, '#081120');
  bg.addColorStop(0.5, '#1a3a66');
  bg.addColorStop(1, '#060c16');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 128, 64);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  for (const ex of [40, 88]) {
    ctx.beginPath();
    ctx.arc(ex, 38, 13, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(251, 113, 133, 0.55)';
  ctx.beginPath();
  ctx.ellipse(23, 45, 7, 4, 0, 0, Math.PI * 2);
  ctx.ellipse(105, 45, 7, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(224, 242, 254, 0.30)';
  ctx.beginPath();
  ctx.moveTo(12, 0);
  ctx.lineTo(38, 0);
  ctx.lineTo(22, 64);
  ctx.lineTo(0, 64);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(224, 242, 254, 0.16)';
  ctx.beginPath();
  ctx.moveTo(88, 0);
  ctx.lineTo(98, 0);
  ctx.lineTo(84, 64);
  ctx.lineTo(74, 64);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Draws the driver's 3-letter code ("VER" style) + accent stripe onto a canvas decal. */
function drawHelmetCodeDecal(ctx: CanvasRenderingContext2D, code: string, accent: string, ink: string) {
  const c = ctx.canvas;
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, c.width, 12);
  ctx.fillRect(0, c.height - 8, c.width, 8);
  ctx.fillStyle = ink;
  ctx.font = '900 50px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText((code || 'F1').toUpperCase().slice(0, 3), c.width / 2, c.height / 2 + 4);
}

// ---------------------------------------------------------------- Lollipopman character rig
interface LolloJoints {
  bodyPitch: number; bodyRoll: number; bodyYaw: number; bodyYOffset: number;
  headPitch: number; headYaw: number; headRoll: number;
  lShX: number; lShY: number; lShZ: number; lElX: number; lElZ: number;
  rShX: number; rShY: number; rShZ: number; rElX: number; rElZ: number;
  lHipX: number; lHipZ: number; lKneeX: number;
  rHipX: number; rHipZ: number; rKneeX: number;
}
const makeJoints = (): LolloJoints => ({
  bodyPitch: 0, bodyRoll: 0, bodyYaw: 0, bodyYOffset: 0,
  headPitch: 0, headYaw: 0, headRoll: 0,
  lShX: 0, lShY: 0, lShZ: -0.08, lElX: -0.12, lElZ: 0,
  rShX: 0, rShY: 0, rShZ: 0.08, rElX: -0.12, rElZ: 0,
  lHipX: 0, lHipZ: 0.03, lKneeX: 0,
  rHipX: 0, rHipZ: -0.03, rKneeX: 0,
});
const JOINT_KEYS = Object.keys(makeJoints()) as (keyof LolloJoints)[];
function smoothJoints(cur: LolloJoints, tgt: LolloJoints, k: number) {
  for (let i = 0; i < JOINT_KEYS.length; i++) {
    const key = JOINT_KEYS[i];
    cur[key] += (tgt[key] - cur[key]) * k;
  }
}

/** Shared lightweight geometries for the 3 Lollipopman podium drivers (~1.5 m tall, giant helmet). */
function buildLolloGeos() {
  const torso = new THREE.CapsuleGeometry(0.205, 0.26, 4, 10);
  const chest = new THREE.BoxGeometry(0.13, 0.3, 0.045);
  const belt = new THREE.TorusGeometry(0.2, 0.032, 6, 14);
  belt.rotateX(Math.PI / 2);
  const collar = new THREE.CylinderGeometry(0.135, 0.165, 0.07, 12);
  const upperArm = new THREE.CapsuleGeometry(0.062, 0.11, 3, 8);
  upperArm.translate(0, -0.115, 0);
  const foreArm = new THREE.CapsuleGeometry(0.056, 0.11, 3, 8);
  foreArm.translate(0, -0.105, 0);
  const glove = new THREE.SphereGeometry(0.082, 10, 8);
  const thigh = new THREE.CapsuleGeometry(0.085, 0.11, 3, 8);
  thigh.translate(0, -0.1, 0);
  const shin = new THREE.CapsuleGeometry(0.07, 0.11, 3, 8);
  shin.translate(0, -0.1, 0);
  const boot = new THREE.BoxGeometry(0.14, 0.095, 0.25);
  boot.translate(0, -0.01, 0.05);
  const helmet = new THREE.SphereGeometry(0.34, 18, 15);
  const helmetBand = new THREE.BoxGeometry(0.105, 0.045, 0.62);
  const helmetSpoiler = new THREE.BoxGeometry(0.22, 0.045, 0.12);
  const visor = new THREE.CylinderGeometry(0.352, 0.352, 0.215, 18, 1, true, -0.95, 1.9);
  const chin = new THREE.BoxGeometry(0.17, 0.07, 0.1);
  const codeDecal = new THREE.PlaneGeometry(0.27, 0.125);
  return { torso, chest, belt, collar, upperArm, foreArm, glove, thigh, shin, boot, helmet, helmetBand, helmetSpoiler, visor, chin, codeDecal };
}
type LolloGeos = ReturnType<typeof buildLolloGeos>;

interface LolloDriver {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  lSh: THREE.Group; rSh: THREE.Group; lEl: THREE.Group; rEl: THREE.Group;
  lHip: THREE.Group; rHip: THREE.Group; lKnee: THREE.Group; rKnee: THREE.Group;
  suitMat: THREE.MeshLambertMaterial;
  stripeMat: THREE.MeshLambertMaterial;
  accentMat: THREE.MeshPhongMaterial;
  helmetMat: THREE.MeshPhongMaterial;
  codeCtx: CanvasRenderingContext2D | null;
  codeTex: THREE.CanvasTexture | null;
  trophyMount: THREE.Group;
  bottleMount: THREE.Group;
  bottleTip: THREE.Object3D;
  cur: LolloJoints;
  squash: number;
}

function applyJoints(d: LolloDriver) {
  const c = d.cur;
  d.body.rotation.set(c.bodyPitch, c.bodyYaw, c.bodyRoll);
  d.body.position.y = 0.455 + c.bodyYOffset;
  d.head.rotation.set(c.headPitch, c.headYaw, c.headRoll);
  d.lSh.rotation.set(c.lShX, c.lShY, c.lShZ);
  d.rSh.rotation.set(c.rShX, c.rShY, c.rShZ);
  d.lEl.rotation.set(c.lElX, 0, c.lElZ);
  d.rEl.rotation.set(c.rElX, 0, c.rElZ);
  d.lHip.rotation.set(c.lHipX, 0, c.lHipZ);
  d.rHip.rotation.set(c.rHipX, 0, c.rHipZ);
  d.lKnee.rotation.x = c.lKneeX;
  d.rKnee.rotation.x = c.rKneeX;
  // Cartoon squash & stretch (positive = compressed)
  const s = d.squash;
  d.root.scale.set(1 + s * 0.09, 1 - s * 0.13, 1 + s * 0.09);
}

function buildLollopDriver(g: LolloGeos, visorMat: THREE.Material, darkMat: THREE.Material): LolloDriver {
  const suitMat = new THREE.MeshLambertMaterial({ color: 0x1e90ff });
  const stripeMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const accentMat = new THREE.MeshPhongMaterial({ color: 0xfacc15, specular: 0xffffff, shininess: 80 });
  const helmetMat = new THREE.MeshPhongMaterial({ color: 0xe10600, specular: 0xffffff, shininess: 110 });

  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.455;
  root.add(body);

  const torso = new THREE.Mesh(g.torso, suitMat);
  torso.position.y = 0.25;
  body.add(torso);
  const chest = new THREE.Mesh(g.chest, stripeMat);
  chest.position.set(0, 0.27, 0.178);
  body.add(chest);
  const belt = new THREE.Mesh(g.belt, darkMat);
  belt.position.y = 0.06;
  body.add(belt);
  const collar = new THREE.Mesh(g.collar, stripeMat);
  collar.position.y = 0.56;
  body.add(collar);

  // Two-segment arms with chunky Lollipopman gloves
  const lSh = new THREE.Group();
  lSh.position.set(-0.235, 0.47, 0);
  const rSh = new THREE.Group();
  rSh.position.set(0.235, 0.47, 0);
  body.add(lSh, rSh);
  lSh.add(new THREE.Mesh(g.upperArm, suitMat));
  rSh.add(new THREE.Mesh(g.upperArm, suitMat));
  const lEl = new THREE.Group();
  lEl.position.set(0, -0.23, 0);
  lSh.add(lEl);
  const rEl = new THREE.Group();
  rEl.position.set(0, -0.23, 0);
  rSh.add(rEl);
  const lGlove = new THREE.Mesh(g.glove, accentMat);
  lGlove.position.set(0, -0.245, 0);
  const rGlove = new THREE.Mesh(g.glove, accentMat);
  rGlove.position.set(0, -0.245, 0);
  lEl.add(new THREE.Mesh(g.foreArm, suitMat), lGlove);
  rEl.add(new THREE.Mesh(g.foreArm, suitMat), rGlove);

  // Mounts for trophy (left hand) & champagne bottle (right hand)
  const trophyMount = new THREE.Group();
  trophyMount.position.set(0, -0.255, 0.02);
  lEl.add(trophyMount);
  const bottleMount = new THREE.Group();
  bottleMount.position.set(0, -0.25, 0.02);
  rEl.add(bottleMount);
  const bottleTip = new THREE.Object3D();
  bottleTip.position.set(0, -0.34, 0);
  bottleMount.add(bottleTip);

  // Oversized glossy Lollipopman helmet with driver code decal & happy visor
  const head = new THREE.Group();
  head.position.set(0, 0.76, 0);
  body.add(head);
  const dome = new THREE.Mesh(g.helmet, helmetMat);
  dome.scale.set(1.02, 0.97, 1.05);
  head.add(dome);
  const band = new THREE.Mesh(g.helmetBand, stripeMat);
  band.position.set(0, 0.3, 0);
  head.add(band);
  const chin = new THREE.Mesh(g.chin, darkMat);
  chin.position.set(0, -0.235, 0.24);
  head.add(chin);
  const visor = new THREE.Mesh(g.visor, visorMat);
  visor.position.set(0, -0.01, 0.012);
  head.add(visor);

  const codeCanvas = document.createElement('canvas');
  codeCanvas.width = 128;
  codeCanvas.height = 64;
  const codeCtx = codeCanvas.getContext('2d');
  const codeTex = new THREE.CanvasTexture(codeCanvas);
  codeTex.colorSpace = THREE.SRGBColorSpace;
  if (codeCtx) drawHelmetCodeDecal(codeCtx, 'F1', '#ffffff', '#111827');
  const codeMesh = new THREE.Mesh(g.codeDecal, new THREE.MeshBasicMaterial({ map: codeTex, transparent: true, depthWrite: false }));
  codeMesh.position.set(0, 0.19, 0.292);
  codeMesh.rotation.x = -0.58;
  head.add(codeMesh);

  // Two-segment legs with bright accent boots
  const lHip = new THREE.Group();
  lHip.position.set(-0.11, 0.455, 0);
  const rHip = new THREE.Group();
  rHip.position.set(0.11, 0.455, 0);
  root.add(lHip, rHip);
  lHip.add(new THREE.Mesh(g.thigh, suitMat));
  rHip.add(new THREE.Mesh(g.thigh, suitMat));
  const lKnee = new THREE.Group();
  lKnee.position.set(0, -0.2, 0);
  lHip.add(lKnee);
  const rKnee = new THREE.Group();
  rKnee.position.set(0, -0.2, 0);
  rHip.add(rKnee);
  for (const kn of [lKnee, rKnee]) {
    kn.add(new THREE.Mesh(g.shin, suitMat));
    const boot = new THREE.Mesh(g.boot, accentMat);
    boot.position.set(0, -0.2, 0.01);
    kn.add(boot);
  }

  return {
    root, body, head, lSh, rSh, lEl, rEl, lHip, rHip, lKnee, rKnee,
    suitMat, stripeMat, accentMat, helmetMat,
    codeCtx, codeTex, trophyMount, bottleMount, bottleTip,
    cur: makeJoints(), squash: 0,
  };
}

/**
 * 2-Phase Post-Race Victory Ceremony:
 *   Phase 1 (0..5.0s): Parc Fermé P1/P2/P3 V-Formation on the Start/Finish straight
 *   Phase 2 (5.0..14.0s): Broadcast Cut -> Lollipopman-style Podium Show:
 *     run-in -> hop onto steps -> P1 golden trophy lift -> champagne spray -> group jump finale.
 */
export function createPodiumCeremony(parent: THREE.Object3D, track: BahrainTrack): PodiumCeremonySystem {
  const up = new THREE.Vector3(0, 1, 0);
  const sfPt = track.curve.getPointAt(0.06);
  const sfTan = track.curve.getTangentAt(0.06).normalize();
  const sfSide = new THREE.Vector3().crossVectors(sfTan, up).normalize();
  const sfYaw = Math.atan2(sfTan.x, sfTan.z);

  // ---- Root Group 1: Parc Fermé V-Formation Boards on Main Straight
  const parcGroup = new THREE.Group();
  parcGroup.position.set(sfPt.x, sfPt.y, sfPt.z);
  parcGroup.rotation.y = sfYaw;
  parcGroup.visible = false;
  parent.add(parcGroup);

  const boardBaseMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
  const boardGeo = new THREE.BoxGeometry(0.95, 0.95, 0.14);
  const boardFootGeo = new THREE.BoxGeometry(1.05, 0.1, 0.55);
  const parcBoardSpecs: { rank: number; x: number; z: number; yaw: number; accent: string }[] = [
    { rank: 1, x: 0, z: 9.8, yaw: 0, accent: '#facc15' },
    { rank: 2, x: -3.55, z: 5.0, yaw: 0.16, accent: '#cbd5e1' },
    { rank: 3, x: 3.55, z: 5.0, yaw: -0.16, accent: '#f59e0b' },
  ];
  for (const bs of parcBoardSpecs) {
    const bGrp = new THREE.Group();
    const face = new THREE.Mesh(boardGeo, new THREE.MeshBasicMaterial({ map: makeMarkerBoardTex(bs.rank, bs.accent) }));
    face.position.y = 0.56;
    const foot = new THREE.Mesh(boardFootGeo, boardBaseMat);
    foot.position.y = 0.08;
    bGrp.add(face, foot);
    bGrp.position.set(bs.x, 0.06, bs.z);
    bGrp.rotation.y = bs.yaw;
    parcGroup.add(bGrp);
  }

  // ---- Root Group 2: 3D Podium Stage + 3 Lollipopman Drivers + Trophy + Champagne + Confetti
  const podiumGroup = new THREE.Group();
  podiumGroup.position.set(
    sfPt.x + sfSide.x * -24 + sfTan.x * 18,
    sfPt.y + 6.5,
    sfPt.z + sfSide.z * -24 + sfTan.z * 18,
  );
  podiumGroup.rotation.y = sfYaw + Math.PI / 2;
  podiumGroup.visible = false;
  parent.add(podiumGroup);

  const darkDeckMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
  const carpetMat = new THREE.MeshLambertMaterial({ color: 0xb91c1c });
  const goldMat = new THREE.MeshPhongMaterial({ color: 0xfacc15, specular: 0xffffff, shininess: 110 });
  const silverMat = new THREE.MeshPhongMaterial({ color: 0xe2e8f0, specular: 0xffffff, shininess: 90 });
  const bronzeMat = new THREE.MeshPhongMaterial({ color: 0xd97706, specular: 0xfde68a, shininess: 80 });
  const podiumBodyMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });

  const stageFloor = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.4, 6.2), darkDeckMat);
  stageFloor.position.set(0, -0.2, 0.2);
  podiumGroup.add(stageFloor);
  const carpet = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.06, 4.4), carpetMat);
  carpet.position.set(0, 0.03, 0.4);
  podiumGroup.add(carpet);

  const isAustria = track.circuitLabel.toUpperCase().includes('AUSTRIAN');
  const backdrop = new THREE.Mesh(
    new THREE.BoxGeometry(9.6, 3.8, 0.35),
    new THREE.MeshBasicMaterial({
      map: makePodiumBannerTex(
        isAustria ? 'AUSTRIAN GRAND PRIX' : 'BAHRAIN GRAND PRIX',
        isAustria ? 'RED BULL RING · SPIELBERG · PODIUM' : 'SAKHIR INTERNATIONAL CIRCUIT · PODIUM',
      ),
    }),
  );
  backdrop.position.set(0, 2.2, -2.0);
  podiumGroup.add(backdrop);
  for (const sx of [-4.9, 4.9]) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 4.4, 10), goldMat);
    pillar.position.set(sx, 2.2, -1.9);
    podiumGroup.add(pillar);
  }
  const topBeam = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.28, 0.6), goldMat);
  topBeam.position.set(0, 4.3, -1.9);
  podiumGroup.add(topBeam);

  const stepSpecs = [
    { rank: 1, x: 0, h: 1.28, rimMat: goldMat, accent: '#facc15' },
    { rank: 2, x: -2.05, h: 0.88, rimMat: silverMat, accent: '#e2e8f0' },
    { rank: 3, x: 2.05, h: 0.62, rimMat: bronzeMat, accent: '#f59e0b' },
  ];
  for (const st of stepSpecs) {
    const block = new THREE.Mesh(new THREE.BoxGeometry(1.85, st.h, 1.55), podiumBodyMat);
    block.position.set(st.x, st.h * 0.5, -0.2);
    podiumGroup.add(block);
    const rim = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.1, 1.62), st.rimMat);
    rim.position.set(st.x, st.h + 0.02, -0.2);
    podiumGroup.add(rim);
    const plaque = new THREE.Mesh(
      new THREE.PlaneGeometry(0.68, 0.52),
      new THREE.MeshBasicMaterial({ map: makeMarkerBoardTex(st.rank, st.accent) }),
    );
    plaque.position.set(st.x, Math.max(0.32, st.h * 0.52), 0.59);
    podiumGroup.add(plaque);
  }

  // ---- 3 Lollipopman Drivers (oversized helmet, big gloves & boots, expressive articulated limbs)
  const lolloGeos = buildLolloGeos();
  const happyVisorMat = new THREE.MeshBasicMaterial({ map: makeHappyVisorTex(), side: THREE.DoubleSide });
  const lolloDarkMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
  const lolloDrivers: LolloDriver[] = [];
  for (let i = 0; i < 3; i++) {
    const d = buildLollopDriver(lolloGeos, happyVisorMat, lolloDarkMat);
    d.root.visible = false;
    podiumGroup.add(d.root);
    lolloDrivers.push(d);
  }

  // ---- Gleaming 3D Golden GP Trophy Cup (mounted in P1's left hand -> follows arm animation!)
  const trophyGroup = new THREE.Group();
  const tBase = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 0.13, 12), darkDeckMat);
  tBase.position.y = 0.065;
  const tStem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 0.2, 10), goldMat);
  tStem.position.y = 0.23;
  const tCup = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.085, 0.34, 14), goldMat);
  tCup.position.y = 0.48;
  const tRim = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.024, 6, 14), goldMat);
  tRim.rotation.x = Math.PI / 2;
  tRim.position.y = 0.65;
  const tHandleL = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.02, 6, 10), goldMat);
  tHandleL.position.set(-0.2, 0.5, 0);
  const tHandleR = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.02, 6, 10), goldMat);
  tHandleR.position.set(0.2, 0.5, 0);
  trophyGroup.add(tBase, tStem, tCup, tRim, tHandleL, tHandleR);
  // Flip so the cup's +Y axis continues along the raised forearm (mount local -Y)
  trophyGroup.rotation.x = Math.PI;
  trophyGroup.position.set(0, 0.02, 0);
  trophyGroup.visible = false;
  lolloDrivers[0].trophyMount.add(trophyGroup);

  // ---- Champagne Bottle (mounted in P1's right hand)
  const bottleGroup = new THREE.Group();
  const bottleMat = new THREE.MeshPhongMaterial({ color: 0x14532d, specular: 0xbbf7d0, shininess: 90 });
  const bBody = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.06, 0.26, 10), bottleMat);
  bBody.position.y = 0.09;
  const bShoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.05, 0.08, 10), bottleMat);
  bShoulder.position.y = 0.255;
  const bNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.11, 8), goldMat);
  bNeck.position.y = 0.345;
  const bFoil = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.05, 8), goldMat);
  bFoil.position.y = 0.3;
  bottleGroup.add(bBody, bShoulder, bNeck, bFoil);
  // Flip so the bottle neck points out along the forearm extension (tip at mount local -Y)
  bottleGroup.rotation.x = Math.PI;
  bottleGroup.visible = false;
  lolloDrivers[0].bottleMount.add(bottleGroup);

  // ---- Pre-allocated Celebratory Particle Pool (confetti, champagne fountains, fireworks; zero GC!)
  const PARTICLE_N = 132;
  const pGeo = new THREE.BoxGeometry(0.11, 0.11, 0.04);
  const pColors = [0xfacc15, 0xfffbeb, 0xef4444, 0x38bdf8, 0x22c55e, 0xf472b6, 0xffd500].map((h) => new THREE.Color(h));
  const pInst = new THREE.InstancedMesh(pGeo, new THREE.MeshBasicMaterial(), PARTICLE_N);
  pInst.frustumCulled = false;
  const pPos = new Float32Array(PARTICLE_N * 3);
  const pVel = new Float32Array(PARTICLE_N * 3);
  const pLife = new Float32Array(PARTICLE_N);
  const pMaxLife = new Float32Array(PARTICLE_N);
  const pDrag = new Float32Array(PARTICLE_N);
  const pGrav = new Float32Array(PARTICLE_N);
  const pDummy = new THREE.Object3D();
  for (let i = 0; i < PARTICLE_N; i++) {
    pInst.setColorAt(i, pColors[i % pColors.length]);
    pDummy.scale.setScalar(0);
    pDummy.updateMatrix();
    pInst.setMatrixAt(i, pDummy.matrix);
  }
  pInst.instanceMatrix.needsUpdate = true;
  if (pInst.instanceColor) pInst.instanceColor.needsUpdate = true;
  pInst.visible = false;
  parent.add(pInst);

  let pCursor = 0;
  type BurstKind = 'firework' | 'champagne' | 'confetti';
  const spawnBurst = (worldOrigin: THREE.Vector3, count: number, spread: number, upSpeed: number, kind: BurstKind) => {
    for (let k = 0; k < count; k++) {
      const idx = pCursor % PARTICLE_N;
      pCursor++;
      pPos[idx * 3] = worldOrigin.x + (Math.random() - 0.5) * (kind === 'confetti' ? 3.4 : 0.25);
      pPos[idx * 3 + 1] = worldOrigin.y + (Math.random() - 0.5) * 0.25;
      pPos[idx * 3 + 2] = worldOrigin.z + (Math.random() - 0.5) * (kind === 'confetti' ? 2.6 : 0.25);
      pVel[idx * 3] = (Math.random() - 0.5) * spread;
      pVel[idx * 3 + 1] = upSpeed * (0.6 + Math.random() * 0.75);
      pVel[idx * 3 + 2] = (Math.random() - 0.5) * spread + (kind === 'champagne' ? 1.2 : 0);
      const life = kind === 'confetti' ? 2.1 + Math.random() * 1.1 : kind === 'champagne' ? 1.15 + Math.random() * 0.6 : 1.7 + Math.random() * 0.9;
      pLife[idx] = life;
      pMaxLife[idx] = life;
      pDrag[idx] = kind === 'confetti' ? 1.35 : kind === 'champagne' ? 0.75 : 1.1;
      pGrav[idx] = kind === 'confetti' ? 3.6 : kind === 'champagne' ? 6.4 : 5.4;
      pInst.setColorAt(idx, kind === 'champagne' ? pColors[k % 2] : kind === 'confetti' ? pColors[idx % pColors.length] : pColors[k % pColors.length]);
    }
    if (pInst.instanceColor) pInst.instanceColor.needsUpdate = true;
  };

  // ---- Ceremony runtime state
  let phase: CeremonyPhase = 'IDLE';
  let elapsed = 0;
  let burstTimer = 0;
  let confettiTimer = 0;
  let sprayTimer = 0;
  let cutSent = false;
  let activeTop3: PodiumEntry[] = [];

  const PARC_DURATION = 5.0;
  const TOTAL_DURATION = 14.0;

  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const tmpC = new THREE.Vector3();
  const euler = new THREE.Euler();

  const parcCarSlots: { x: number; z: number; yaw: number }[] = [
    { x: 0, z: 6.1, yaw: 0 },
    { x: -3.55, z: 1.45, yaw: 0.16 },
    { x: 3.55, z: 1.45, yaw: -0.16 },
  ];

  // Podium choreography anchor positions (local to podiumGroup)
  const stepEndY = [1.37, 0.97, 0.71];
  const stepEndZ = [-0.1, -0.1, -0.1];
  const startPos: [number, number][] = [
    [0, 3.05],
    [-2.35, 2.85],
    [2.35, 2.85],
  ];
  const footPos: [number, number][] = [
    [0, 1.12],
    [-2.05, 1.2],
    [2.05, 1.2],
  ];
  const driverTargets: LolloJoints[] = [makeJoints(), makeJoints(), makeJoints()];

  // Camera shot helpers (all local to podiumGroup; converted with matrixWorld at the end)
  const shotPos = new THREE.Vector3();
  const shotLook = new THREE.Vector3();
  const lookA = new THREE.Vector3();
  const lookB = new THREE.Vector3();
  const lookC = new THREE.Vector3();
  const tmpWorld = new THREE.Vector3();

  // Choreography timings (seconds after the broadcast cut to the podium)
  const ENTER_DUR = 1.1;
  const HOP_DUR = 0.62;
  const SPRAY_END_T = 6.4;

  const resetJoints = (t: LolloJoints) => {
    const d = makeJoints();
    for (let i = 0; i < JOINT_KEYS.length; i++) {
      const k = JOINT_KEYS[i];
      t[k] = d[k];
    }
  };

  /** Lollipopman leaning run-cycle pose (blended in with weight w). */
  const addRunPose = (t: LolloJoints, w: number, ph: number) => {
    const s = Math.sin(ph);
    t.bodyPitch += 0.27 * w;
    t.bodyYaw += s * 0.1 * w;
    t.bodyYOffset += Math.abs(Math.sin(ph)) * 0.03 * w;
    t.lHipX += -0.95 * s * w;
    t.rHipX += 0.95 * s * w;
    t.lKneeX += (0.22 + 0.95 * Math.max(0, -s)) * w;
    t.rKneeX += (0.22 + 0.95 * Math.max(0, s)) * w;
    t.lShX = lerp(t.lShX, -0.55 - 0.85 * s, w);
    t.rShX = lerp(t.rShX, -0.55 + 0.85 * s, w);
    t.lShZ = lerp(t.lShZ, -0.14, w);
    t.rShZ = lerp(t.rShZ, 0.14, w);
    t.lElX = lerp(t.lElX, -1.45, w);
    t.rElX = lerp(t.rElX, -1.45, w);
    t.headRoll += s * 0.06 * w;
    t.headPitch += -0.05 * w;
  };

  /** Athletic tucked hop onto the podium step (hu = 0..1 jump progress). */
  const addHopPose = (t: LolloJoints, w: number, hu: number) => {
    const tuck = Math.sin(clamp01(hu) * Math.PI);
    t.bodyPitch += (-0.16 + 0.2 * tuck) * w;
    t.lHipX += (-0.25 - 0.8 * tuck) * w;
    t.rHipX += (-0.15 - 0.7 * tuck) * w;
    t.lKneeX += (0.15 + 1.15 * tuck) * w;
    t.rKneeX += (0.15 + 1.0 * tuck) * w;
    t.lShX = lerp(t.lShX, -0.35 - 2.2 * tuck, w);
    t.rShX = lerp(t.rShX, -0.35 - 2.2 * tuck, w);
    t.lShZ = lerp(t.lShZ, -0.32, w);
    t.rShZ = lerp(t.rShZ, 0.32, w);
    t.lElX = lerp(t.lElX, 0.02, w);
    t.rElX = lerp(t.rElX, 0.02, w);
    t.headPitch += -0.14 * tuck * w;
  };

  const updateParticles = (dt: number) => {
    for (let i = 0; i < PARTICLE_N; i++) {
      if (pLife[i] > 0) {
        pLife[i] -= dt;
        const drag = Math.exp(-dt * pDrag[i]);
        pVel[i * 3] *= drag;
        pVel[i * 3 + 2] *= drag;
        pVel[i * 3 + 1] -= pGrav[i] * dt;
        pPos[i * 3] += pVel[i * 3] * dt;
        pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt;
        pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
        pDummy.position.set(pPos[i * 3], pPos[i * 3 + 1], pPos[i * 3 + 2]);
        pDummy.rotation.set(pLife[i] * 5.5, pLife[i] * 7.5, pLife[i] * 4.5);
        const s = Math.min(1, Math.max(0, pLife[i]) / Math.max(0.01, pMaxLife[i] * 0.45));
        pDummy.scale.setScalar(s);
        pDummy.updateMatrix();
        pInst.setMatrixAt(i, pDummy.matrix);
      } else {
        pDummy.scale.setScalar(0);
        pDummy.updateMatrix();
        pInst.setMatrixAt(i, pDummy.matrix);
      }
    }
    pInst.instanceMatrix.needsUpdate = true;
  };

  /** P1 winner choreography: crouch -> golden trophy overhead -> champagne spray -> jump finale. */
  const poseWinnerCelebration = (tgt: LolloJoints, podT: number, hopEnd: number): number => {
    const liftStart = hopEnd + 0.3;
    const crouchW = windowed(podT, liftStart - 0.36, liftStart + 0.04, 0.22);
    tgt.bodyPitch += 0.3 * crouchW;
    tgt.bodyYOffset += -0.1 * crouchW;
    tgt.headPitch += 0.2 * crouchW;
    tgt.lHipX += -0.42 * crouchW;
    tgt.rHipX += -0.42 * crouchW;
    tgt.lKneeX += 0.82 * crouchW;
    tgt.rKneeX += 0.82 * crouchW;
    tgt.lShX += 0.5 * crouchW;
    tgt.rShX += 0.5 * crouchW;

    const liftU = clamp01((podT - liftStart) / 0.62);
    const liftW = smoothFade(podT, liftStart, liftStart + 0.42);
    const liftPop = easeOutBack(liftU);
    if (liftW > 0.002) {
      const settle = Math.sin((podT - liftStart) * 6.0) * 0.04;
      tgt.lShX = lerp(tgt.lShX, -0.2 - 2.82 * clamp01(liftPop) + settle, liftW);
      tgt.lShZ = lerp(tgt.lShZ, -0.24 + Math.sin((podT - liftStart) * 3.1) * 0.05, liftW);
      tgt.lElX = lerp(tgt.lElX, 0.06, liftW);
      tgt.bodyPitch += -0.1 * liftW;
      tgt.headPitch += -0.2 * liftW;
      tgt.bodyYOffset += 0.03 * liftW;
    }

    const sprayStart = liftStart + 0.9;
    const sprayW = windowed(podT, sprayStart, SPRAY_END_T, 0.36);
    const liftR = smoothFade(podT, liftStart, liftStart + 0.5) * (1 - sprayW);
    if (liftR > 0.002) {
      tgt.rShX = lerp(tgt.rShX, -2.72, liftR);
      tgt.rShZ = lerp(tgt.rShZ, 0.26, liftR);
      tgt.rElX = lerp(tgt.rElX, 0.04, liftR);
    }
    if (sprayW > 0.002) {
      const shake = Math.sin(podT * 24) * 0.065;
      tgt.rShX = lerp(tgt.rShX, -1.02 + shake, sprayW);
      tgt.rShZ = lerp(tgt.rShZ, 0.42, sprayW);
      tgt.rElX = lerp(tgt.rElX, -0.78 - shake * 0.8, sprayW);
      tgt.headYaw += -0.14 * sprayW;
      tgt.headPitch += 0.05 * sprayW;
    }
    const finaleBlend = smoothFade(podT, SPRAY_END_T, SPRAY_END_T + 0.5);
    if (finaleBlend > 0.002) {
      tgt.rShX = lerp(tgt.rShX, -2.86 + Math.sin(podT * 8) * 0.05, finaleBlend);
      tgt.rShZ = lerp(tgt.rShZ, 0.24, finaleBlend);
      tgt.rElX = lerp(tgt.rElX, 0.05, finaleBlend);
    }

    // Trophy & champagne bottle visibility / pop-in (mounted to the hands)
    const trophyOn = podT >= liftStart - 0.05;
    trophyGroup.visible = trophyOn;
    if (trophyOn) {
      const pop = easeOutBack(clamp01((podT - (liftStart - 0.05)) / 0.45));
      trophyGroup.scale.setScalar(Math.max(0.05, pop));
      trophyGroup.rotation.y = podT * 1.9;
      trophyGroup.rotation.z = Math.sin((podT - liftStart) * 4.6) * 0.1 * liftW;
    }
    bottleGroup.visible = sprayW > 0.04;
    if (bottleGroup.visible) bottleGroup.rotation.y = Math.sin(podT * 24) * 0.22;

    let extra = 0;
    const sinceLift = podT - liftStart;
    if (sinceLift > 0) {
      extra +=
        Math.abs(Math.sin(sinceLift * 5.4)) * 0.12 * smoothFade(podT, liftStart, liftStart + 0.5) *
        (1 - 0.55 * finaleBlend) * (1 - 0.3 * sprayW);
    }
    if (finaleBlend > 0.002) extra += Math.abs(Math.sin((podT - SPRAY_END_T) * 4.4)) * 0.2 * finaleBlend;
    return extra;
  };

  /** P2 / P3 choreography: bouncing cheer waves that wind up into the synchronized jump finale. */
  const poseCheererCelebration = (
    tgt: LolloJoints,
    d: LolloDriver,
    i: number,
    podT: number,
    hopEnd: number,
    standW: number,
    landSquash: number,
  ): { extra: number; squash: number } => {
    const cp = (podT - hopEnd) * 7.2 + i * 1.6;
    const wave = Math.sin(cp);
    const beat = Math.max(0, Math.sin(cp * 0.72));
    const finaleBlend = smoothFade(podT, SPRAY_END_T, SPRAY_END_T + 0.5);
    tgt.bodyPitch += (-0.05 - 0.06 * finaleBlend) * standW;
    tgt.bodyRoll += Math.sin(cp * 0.72) * 0.085 * standW;
    tgt.headRoll += Math.sin(cp * 0.72 + 0.6) * 0.12 * standW;
    tgt.headPitch += -0.07 * standW;
    tgt.headYaw += (i === 1 ? 0.2 : -0.2) * (1 - finaleBlend) * standW;
    tgt.lShX = lerp(tgt.lShX, -2.5 + wave * 0.34 + 0.18 * finaleBlend, standW);
    tgt.rShX = lerp(tgt.rShX, -2.5 - wave * 0.34 + 0.18 * finaleBlend, standW);
    tgt.lShZ = lerp(tgt.lShZ, -0.4 - 0.14 * finaleBlend, standW);
    tgt.rShZ = lerp(tgt.rShZ, 0.4 + 0.14 * finaleBlend, standW);
    tgt.lElX = lerp(tgt.lElX, -0.24 + Math.sin(cp * 1.3) * 0.2, standW);
    tgt.rElX = lerp(tgt.rElX, -0.24 - Math.sin(cp * 1.3) * 0.2, standW);
    tgt.lHipX += 0.06 * standW;
    tgt.rHipX += 0.06 * standW;
    const extra = beat * beat * (0.13 + 0.09 * finaleBlend) * standW;
    let squash = landSquash;
    if (beat < 0.12) squash = Math.max(squash, (0.12 - beat) * 2.0 * standW);
    d.root.rotation.y = (i === 1 ? 1 : -1) * 0.14 * (1 - finaleBlend) * standW;
    return { extra, squash };
  };

  /** Advances one Lollipopman driver along the run-in -> hop -> celebration timeline. */
  const poseDriver = (i: number, podT: number, dt: number) => {
    const d = lolloDrivers[i];
    const tgt = driverTargets[i];
    resetJoints(tgt);

    const enterDelay = i === 0 ? 0.26 : i === 1 ? 0.12 : 0.0;
    const runEnd = enterDelay + ENTER_DUR;
    const hopStart = runEnd;
    const hopEnd = hopStart + HOP_DUR;
    const hopU = clamp01((podT - hopStart) / HOP_DUR);
    const runW = windowed(podT, enterDelay, runEnd, 0.18);
    const hopW = windowed(podT, hopStart, hopEnd, 0.14);
    const standW = smoothFade(podT, hopEnd - 0.1, hopEnd + 0.14);
    const landT = podT - hopEnd;

    const start = startPos[i];
    const foot = footPos[i];
    let px = foot[0];
    let pz = foot[1];
    let py = 0;
    if (podT < hopStart) {
      const runE = easeInOut(clamp01((podT - enterDelay) / ENTER_DUR));
      px = lerp(start[0], foot[0], runE);
      pz = lerp(start[1], foot[1], runE);
      py = Math.abs(Math.sin(podT * 16 + i * 2.1)) * 0.045 * runW;
    } else {
      const he = easeInOut(hopU);
      py = lerp(0, stepEndY[i], easeOutCubic(hopU)) + Math.sin(hopU * Math.PI) * 0.62;
      pz = lerp(foot[1], stepEndZ[i], he);
    }
    let pyExtra = 0;
    let squash = landT >= 0 ? Math.exp(-landT * 9.5) * 0.95 : 0;

    const runPh = podT * 16 + i * 2.1;
    if (runW > 0.002) addRunPose(tgt, runW, runPh);
    if (hopW > 0.002) addHopPose(tgt, hopW, hopU);
    if (standW > 0.002) {
      if (i === 0) {
        pyExtra = poseWinnerCelebration(tgt, podT, hopEnd);
        if (podT < hopEnd + 0.35) d.root.rotation.y = 0;
        else d.root.rotation.y = Math.sin(podT * 0.5) * 0.04 * standW;
      } else {
        const res = poseCheererCelebration(tgt, d, i, podT, hopEnd, standW, squash);
        pyExtra = res.extra;
        squash = res.squash;
      }
    } else if (i > 0) {
      d.root.rotation.y = 0;
    }

    d.root.position.set(px, py + pyExtra, pz);
    d.squash = squash;
    smoothJoints(d.cur, tgt, 1 - Math.exp(-dt * 15));
    applyJoints(d);
  };

  /** Broadcast 3-shot podium camera (establishing run-in -> trophy hero push-in -> wide finale orbit). */
  const computePodiumCamera = (podT: number) => {
    const s1 = 1 - easeInOut((podT - 2.45) / 0.6);
    const s3 = easeInOut((podT - 5.75) / 0.7);
    const s2 = Math.max(0, 1 - s1 - s3);
    const aU = easeInOut(clamp01(podT / 2.9));
    tmpA.set(lerp(5.9, 3.3, aU), lerp(3.05, 2.35, aU), lerp(8.4, 6.5, aU));
    lookA.set(0, lerp(1.05, 1.25, aU), lerp(0.5, 0.1, aU));
    const bU = easeInOut(clamp01((podT - 2.4) / 3.6));
    const bAng = lerp(-0.16, 0.22, bU);
    const bRad = lerp(7.5, 6.35, bU);
    tmpB.set(Math.sin(bAng) * bRad, lerp(2.1, 2.35, bU), Math.cos(bAng) * bRad);
    lookB.set(0, lerp(1.5, 1.62, bU), -0.1);
    const cU = easeInOut(clamp01((podT - 5.7) / 3.4));
    const cAng = lerp(-0.34, 0.3, cU);
    const cRad = lerp(8.7, 7.6, cU);
    tmpC.set(Math.sin(cAng) * cRad, lerp(2.5, 3.2, cU), Math.cos(cAng) * cRad);
    lookC.set(0, lerp(1.5, 1.65, cU), -0.1);
    shotPos.set(0, 0, 0).addScaledVector(tmpA, s1).addScaledVector(tmpB, s2).addScaledVector(tmpC, s3);
    shotLook.set(0, 0, 0).addScaledVector(lookA, s1).addScaledVector(lookB, s2).addScaledVector(lookC, s3);
    // Subtle handheld broadcast sway
    shotPos.x += Math.sin(elapsed * 1.25) * 0.055;
    shotPos.y += Math.sin(elapsed * 1.7 + 0.8) * 0.035;
    camPos.copy(shotPos).applyMatrix4(podiumGroup.matrixWorld);
    camLook.copy(shotLook).applyMatrix4(podiumGroup.matrixWorld);
    return 41 - 2.5 * s2;
  };

  const resetDriverForShow = (i: number) => {
    const d = lolloDrivers[i];
    resetJoints(d.cur);
    d.squash = 0;
    applyJoints(d);
    d.root.position.set(startPos[i][0], 0, startPos[i][1]);
    d.root.rotation.y = 0;
  };

  return {
    isActive: () => phase !== 'IDLE',
    getPhase: () => phase,
    start(top3: PodiumEntry[]) {
      activeTop3 = top3.slice(0, 3);
      phase = 'PARC_FERME';
      elapsed = 0;
      burstTimer = 0;
      confettiTimer = 0;
      sprayTimer = 0;
      cutSent = false;
      pLife.fill(0);
      pCursor = 0;
      parcGroup.visible = true;
      podiumGroup.visible = false;
      trophyGroup.visible = false;
      bottleGroup.visible = false;
      pInst.visible = true;

      // Apply real P1/P2/P3 liveries, helmet codes & reset poses
      for (let i = 0; i < 3; i++) {
        const entry = activeTop3[i];
        const d = lolloDrivers[i];
        d.root.visible = Boolean(entry);
        if (!entry) continue;
        d.suitMat.color.set(entry.livery.primary);
        d.stripeMat.color.set(entry.livery.secondary);
        const accentCd = entry.livery.accent || entry.teamColor;
        d.accentMat.color.set(accentCd);
        d.helmetMat.color.set(accentCd);
        if (d.codeCtx && d.codeTex) {
          drawHelmetCodeDecal(d.codeCtx, entry.code, entry.livery.secondary, entry.livery.primary);
          d.codeTex.needsUpdate = true;
        }
        resetDriverForShow(i);
      }
      trophyGroup.scale.setScalar(0.05);
      trophyGroup.rotation.set(Math.PI, 0, 0);
      bottleGroup.rotation.set(Math.PI, 0, 0);
    },
    stop() {
      phase = 'IDLE';
      parcGroup.visible = false;
      podiumGroup.visible = false;
      trophyGroup.visible = false;
      bottleGroup.visible = false;
      pInst.visible = false;
    },
    dispose() {
      phase = 'IDLE';
      parent.remove(parcGroup);
      parent.remove(podiumGroup);
      parent.remove(pInst);
      disposeObjectTree(parcGroup);
      disposeObjectTree(podiumGroup);
      disposeObjectTree(pInst);
    },
    update(dt, placeCarFn, hideCarFn, totalCars) {
      if (phase === 'IDLE') {
        return { camera: null, phase: 'IDLE', justCutToPodium: false, finished: false };
      }

      elapsed += dt;
      let justCutToPodium = false;

      if (elapsed >= TOTAL_DURATION) {
        this.stop();
        return { camera: null, phase: 'IDLE', justCutToPodium: false, finished: true };
      }

      // Broadcast cut from Parc Fermé -> Lollipopman Podium Show
      if (elapsed >= PARC_DURATION && phase === 'PARC_FERME') {
        phase = 'PODIUM';
        parcGroup.visible = false;
        podiumGroup.visible = true;
        justCutToPodium = !cutSent;
        cutSent = true;
        burstTimer = 0;
        confettiTimer = 0;
        sprayTimer = 0;
        for (let i = 0; i < 3; i++) {
          lolloDrivers[i].root.visible = Boolean(activeTop3[i]);
          if (activeTop3[i]) resetDriverForShow(i);
        }
      }

      // ---- PHASE 1: PARC FERMÉ V-FORMATION
      if (phase === 'PARC_FERME') {
        const topSet = new Set(activeTop3.map((e) => e.carIndex));
        for (let i = 0; i < totalCars; i++) {
          if (!topSet.has(i)) hideCarFn(i);
        }
        parcGroup.updateMatrixWorld(true);
        for (let r = 0; r < activeTop3.length; r++) {
          const slot = parcCarSlots[r];
          tmpPos.set(slot.x, 0.15, slot.z).applyMatrix4(parcGroup.matrixWorld);
          euler.set(0, sfYaw + slot.yaw, 0);
          tmpQuat.setFromEuler(euler);
          const revBounce = Math.abs(Math.sin(elapsed * 5.2 + r)) * 0.015;
          placeCarFn(activeTop3[r].carIndex, tmpPos, tmpQuat, revBounce);
        }

        // Celebratory twilight fireworks over the Start/Finish straight
        burstTimer += dt;
        if (burstTimer >= 0.6) {
          burstTimer = 0;
          tmpWorld
            .set((Math.random() - 0.5) * 14, 7.5 + Math.random() * 4, -4 + Math.random() * 8)
            .applyMatrix4(parcGroup.matrixWorld);
          spawnBurst(tmpWorld, 20, 9.5, 4.4, 'firework');
        }

        // Smooth sweeping low-angle hero dolly P2 -> P1 -> P3
        const u = clamp01(elapsed / PARC_DURATION);
        const su = easeInOut(u);
        camPos
          .set(lerp(-7.2, 7.2, su), lerp(2.2, 2.8, Math.sin(su * Math.PI)), lerp(13.2, 14.4, Math.sin(su * Math.PI)))
          .applyMatrix4(parcGroup.matrixWorld);
        camPos.x += Math.sin(elapsed * 1.4) * 0.04;
        camLook.set(0, 0.95, 4.1).applyMatrix4(parcGroup.matrixWorld);

        updateParticles(dt);
        return {
          camera: { pos: camPos, look: camLook, fov: 40, snap: elapsed < dt * 2 },
          phase,
          justCutToPodium: false,
          finished: false,
        };
      }

      // ---- PHASE 2: LOLLIPOPMAN PODIUM SHOW
      for (let i = 0; i < totalCars; i++) hideCarFn(i);
      const podT = elapsed - PARC_DURATION;
      podiumGroup.updateMatrixWorld(true);
      for (let i = 0; i < 3; i++) {
        if (activeTop3[i]) poseDriver(i, podT, dt);
      }
      podiumGroup.updateMatrixWorld(true);

      // Champagne spray fountain from P1's bottle
      sprayTimer -= dt;
      if (podT > 3.05 && podT < SPRAY_END_T && sprayTimer <= 0) {
        sprayTimer = 0.115;
        lolloDrivers[0].bottleTip.getWorldPosition(tmpWorld);
        spawnBurst(tmpWorld, 7, 3.0, 4.9, 'champagne');
      }

      // Golden confetti rain during the whole podium celebration
      confettiTimer -= dt;
      if (podT > 1.9 && confettiTimer <= 0) {
        confettiTimer = 0.34;
        tmpWorld
          .set((Math.random() - 0.5) * 7.5, 6.4, 1.2 + Math.random() * 2.0)
          .applyMatrix4(podiumGroup.matrixWorld);
        spawnBurst(tmpWorld, 8, 6.2, 0.85, 'confetti');
      }

      // Finale fireworks
      if (podT > 6.5) {
        burstTimer -= dt;
        if (burstTimer <= 0) {
          burstTimer = 0.55;
          tmpWorld
            .set((Math.random() - 0.5) * 12, 7.6 + Math.random() * 3.2, -3.2 - Math.random() * 2.0)
            .applyMatrix4(podiumGroup.matrixWorld);
          spawnBurst(tmpWorld, 16, 10.5, 4.0, 'firework');
        }
      }

      const fov = computePodiumCamera(podT);
      updateParticles(dt);
      return {
        camera: { pos: camPos, look: camLook, fov, snap: justCutToPodium },
        phase,
        justCutToPodium,
        finished: false,
      };
    },
  };
}









