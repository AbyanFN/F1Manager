import * as THREE from 'three';
import type { BahrainTrack } from './bahrainTrack';
import {
  createIridiumVisorMaterial,
  createStylizedPitCrewGeos,
  makeDriverHelmetTexture,
  makeRaceSuitTexture,
} from './characterModels';
import { disposeObjectTree } from './disposeUtils';
import { VisibleGroup } from './visibleGroup';
import type { PitPhase, TyreCompound } from '../types';

const PIT_TYRE_COLORS: Record<TyreCompound, number> = {
  SOFT: 0xff2e2e,
  MEDIUM: 0xffd500,
  HARD: 0xf4f4f4,
  INTER: 0x00d25b,
  WET: 0x0095ff,
};

export interface ActivePitStopInfo {
  phase: PitPhase;
  distToBox: number;
  boxTimer: number;
  boxTotal: number;
  compound?: TyreCompound;
  repairWing?: boolean;
  queuedSecondCar?: boolean;
}

export interface PitCrewSystem {
  setCameraRange: (position: THREE.Vector3, zoom: number, inPits: boolean) => void;
  update: (dt: number, activeByTeam: Map<string, ActivePitStopInfo>) => Map<string, number>;
  /** Removes all pit-crew meshes from the scene (used when the active 3D circuit is swapped). */
  dispose: () => void;
}

interface CrewMember {
  group: THREE.Group;
  head: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  idleX: number;
  idleZ: number;
  idleRotY: number;
  workX: number;
  workZ: number;
  workRotY: number;
  gunDir: number; // +1 / -1 wheel side, 0 for jacks/carriers/lollipop
  isFrontJack?: boolean;
  isRearJack?: boolean;
  isCarrier?: boolean;
  isFrontGun?: boolean;
  isLollipop?: boolean;
  jackArm?: THREE.Mesh;
  lollipopArm?: THREE.Group;
  lollipopSignMat?: THREE.MeshBasicMaterial;
  walkPhase: number;
}

interface TeamCrewRig {
  group: THREE.Group;
  members: CrewMember[];
  deploy: number;
  workPhase: number;
  curLift: number;
  carrierRingMat: THREE.MeshBasicMaterial;
}

/**
 * Stylized F1 Vinyl 9-Mechanic Pit Crew per team garage (11 garages, shared lightweight geometries!).
 * Features slim athletic team overalls, HANS collar, sculpted F1 pit helmets with glossy smoked
 * iridium visors, radio ear-cups, pneumatic wheel guns, fresh Pirelli tyre carriers, front/rear
 * jacks, and a STOP/GO Lollipop Release Boss!
 */
export function createPitCrewSystem(parent: THREE.Object3D, track: BahrainTrack): PitCrewSystem {
  // Shared low-poly stylized geometries across all 99 mechanics (ultra-fast on mobile!)
  const crewGeos = createStylizedPitCrewGeos();

  // Pit Tools
  const gunGeo = new THREE.BoxGeometry(0.38, 0.15, 0.14);
  const gunNozzleGeo = new THREE.CylinderGeometry(0.035, 0.045, 0.16, 8);
  gunNozzleGeo.rotateZ(Math.PI / 2);
  const jackGeo = new THREE.BoxGeometry(0.13, 0.11, 1.22);
  const lollipopPoleGeo = new THREE.CylinderGeometry(0.028, 0.028, 1.35, 6);
  lollipopPoleGeo.translate(0, 0.68, 0);
  const lollipopDiscGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.05, 12);
  lollipopDiscGeo.rotateX(Math.PI / 2);
  const tyreGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.25, 14);
  tyreGeo.rotateZ(Math.PI / 2);
  const tyreRingGeo = new THREE.TorusGeometry(0.23, 0.025, 6, 14);
  tyreRingGeo.rotateY(Math.PI / 2);

  const legMat = new THREE.MeshLambertMaterial({ color: 0x171d28 });
  const bootMat = new THREE.MeshLambertMaterial({ color: 0x0b0e14 });
  const hansMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
  const whiteTrimMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
  const earMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
  const spoilerMat = new THREE.MeshPhongMaterial({ color: 0x111827, specular: 0x94a3b8, shininess: 80 });
  const visorMat = createIridiumVisorMaterial('smoked-dark');
  const gunMat = new THREE.MeshPhongMaterial({ color: 0xe2e8f0, specular: 0xffffff, shininess: 60 });
  const gunAccentMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  const tyreMat = new THREE.MeshLambertMaterial({ color: 0x181c22 });

  const rigs = new Map<string, TeamCrewRig>();
  const up = new THREE.Vector3(0, 1, 0);
  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const side = new THREE.Vector3();
  const lookPos = new THREE.Vector3();
  const m4 = new THREE.Matrix4();

  const makeStylizedMechanic = (
    suitMat: THREE.Material,
    helmetMat: THREE.Material,
    carrierRingMat: THREE.MeshBasicMaterial,
    role: 'gun' | 'jack' | 'carrier' | 'lollipop',
  ) => {
    const root = new THREE.Group();

    // Slim athletic legs with pointed racing boots planted at y ≈ 0
    const leftLeg = new THREE.Mesh(crewGeos.leg, legMat);
    leftLeg.position.set(-0.082, 0.39, 0);
    const lBoot = new THREE.Mesh(crewGeos.boot, bootMat);
    lBoot.position.set(0, -0.352, 0.015);
    leftLeg.add(lBoot);

    const rightLeg = new THREE.Mesh(crewGeos.leg, legMat);
    rightLeg.position.set(0.082, 0.39, 0);
    const rBoot = new THREE.Mesh(crewGeos.boot, bootMat);
    rBoot.position.set(0, -0.352, 0.015);
    rightLeg.add(rBoot);

    // Slim tapered fireproof overall torso (piping/belt/chest patch baked in texture) + HANS collar
    const torso = new THREE.Mesh(crewGeos.torso, suitMat);
    torso.position.y = 0.6;
    const hans = new THREE.Mesh(crewGeos.hans, hansMat);
    hans.position.y = 0.825;

    // Articulated slim arms + racing gloves
    const leftArm = new THREE.Group();
    leftArm.position.set(-0.195, 0.76, 0);
    const lArmMesh = new THREE.Mesh(crewGeos.arm, suitMat);
    const lGlove = new THREE.Mesh(crewGeos.glove, whiteTrimMat);
    lGlove.position.set(0, -0.285, 0);
    leftArm.add(lArmMesh, lGlove);

    const rightArm = new THREE.Group();
    rightArm.position.set(0.195, 0.76, 0);
    const rArmMesh = new THREE.Mesh(crewGeos.arm, suitMat);
    const rGlove = new THREE.Mesh(crewGeos.glove, whiteTrimMat);
    rGlove.position.set(0, -0.285, 0);
    rightArm.add(rArmMesh, rGlove);

    // Sculpted F1 pit helmet with glossy smoked iridium visor, rear aero spoiler & radio ear-cups
    const head = new THREE.Group();
    head.position.set(0, 1.07, 0);
    const dome = new THREE.Mesh(crewGeos.helmet, helmetMat);
    const spoiler = new THREE.Mesh(crewGeos.helmetSpoiler, spoilerMat);
    const visor = new THREE.Mesh(crewGeos.visor, visorMat);
    const lEar = new THREE.Mesh(crewGeos.earCup, earMat);
    lEar.position.set(-0.252, -0.02, -0.01);
    const rEar = new THREE.Mesh(crewGeos.earCup, earMat);
    rEar.position.set(0.252, -0.02, -0.01);
    head.add(dome, spoiler, visor, lEar, rEar);

    root.add(leftLeg, rightLeg, torso, hans, leftArm, rightArm, head);

    let jackArm: THREE.Mesh | undefined;
    let lollipopArm: THREE.Group | undefined;
    let lollipopSignMat: THREE.MeshBasicMaterial | undefined;

    if (role === 'gun') {
      // Holding pneumatic wheel gun out in front with both stubby chibi arms!
      leftArm.rotation.x = -1.1;
      rightArm.rotation.x = -1.1;
      const gun = new THREE.Mesh(gunGeo, gunMat);
      gun.position.set(0, 0.6, 0.32);
      gun.rotation.y = Math.PI / 2;
      const nozzle = new THREE.Mesh(gunNozzleGeo, gunAccentMat);
      nozzle.position.set(0, 0.6, 0.54);
      nozzle.rotation.y = Math.PI / 2;
      root.add(gun, nozzle);
    } else if (role === 'jack') {
      leftArm.rotation.x = -0.95;
      rightArm.rotation.x = -0.95;
      jackArm = new THREE.Mesh(jackGeo, gunMat);
      jackArm.position.set(0, 0.32, 0.55);
      root.add(jackArm);
    } else if (role === 'carrier') {
      // Hugging fresh Pirelli tyre out in front!
      leftArm.rotation.x = -1.15;
      rightArm.rotation.x = -1.15;
      leftArm.rotation.z = -0.18;
      rightArm.rotation.z = 0.18;
      const spareTyre = new THREE.Mesh(tyreGeo, tyreMat);
      spareTyre.position.set(0, 0.62, 0.34);
      const ringL = new THREE.Mesh(tyreRingGeo, carrierRingMat);
      ringL.position.set(0.13, 0.62, 0.34);
      const ringR = new THREE.Mesh(tyreRingGeo, carrierRingMat);
      ringR.position.set(-0.13, 0.62, 0.34);
      root.add(spareTyre, ringL, ringR);
    } else {
      // Iconic Chibi Lollipop / Release Boss with glowing STOP (Red) / GO (Green) Paddle!
      lollipopArm = new THREE.Group();
      lollipopArm.position.set(0.24, 0.72, 0.08);
      const pole = new THREE.Mesh(lollipopPoleGeo, gunMat);
      lollipopSignMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      const disc = new THREE.Mesh(lollipopDiscGeo, lollipopSignMat);
      disc.position.set(0, 1.38, 0);
      lollipopArm.add(pole, disc);
      lollipopArm.rotation.x = 0.85;
      root.add(lollipopArm);
      rightArm.rotation.x = -1.2;
    }

    return { root, head, leftLeg, rightLeg, leftArm, rightArm, jackArm, lollipopArm, lollipopSignMat };
  };

  const { teamBoxes, teamColors, boxLaneOffset, fastLaneOffset } = track.pitLaneInfo;
  const sideFlip = boxLaneOffset < fastLaneOffset ? -1 : 1;
  // Garage interior in the team-group local frame (local +Z = pit-lane tangent, local +X = -side).
  // `garageBayOffset` marks the bay plane just inside the facade. Two parked cars sit side-by-side
  // at z = +-2.5 m (each ~2.0 m wide -> |z| in [1.5, 3.5]), so the idle crew never stands in the
  // middle of the bay:
  // two side clusters at the doorway along the left/right walls (|z| = 4.35 .. 6.59 m, 0.55 m behind the
  // facade), well clear of both parked cars. On surveyed pit routes (`samplePitFrame`) `garageBayOffset` is the
  // stall centre, 2.65 m deeper than on standard pits.
  const garageBayLat = track.pitLaneInfo.garageBayOffset ?? boxLaneOffset + sideFlip * 5.2;
  const garageLocalX = boxLaneOffset - garageBayLat;
  const facadeLocalX = garageLocalX + sideFlip * 0.8;
  const deeperSign = garageLocalX >= 0 ? 1 : -1;
  const doorLocalX = facadeLocalX - deeperSign * (track.pitLaneInfo.samplePitFrame ? 2.65 : 0);
  const idleBaseRotY = (-deeperSign * Math.PI) / 2; // face the garage door / pit lane while waiting
  const crewRoot = new THREE.Group();
  crewRoot.name = 'pit-crew-root';
  parent.add(crewRoot);
  for (const team of Object.keys(teamBoxes)) {
    const boxT = teamBoxes[team];
    track.curve.getPointAt(boxT, pt);
    track.curve.getTangentAt(boxT, tan).normalize();
    side.crossVectors(tan, up).normalize();

    const teamGroup = new VisibleGroup();
    if (track.pitLaneInfo.samplePitFrame) {
      track.pitLaneInfo.samplePitFrame(boxT, pt, tan);
      side.crossVectors(tan, up).normalize();
    }
    const boxCenter = pt.clone().addScaledVector(side, track.pitLaneInfo.samplePitFrame ? boxLaneOffset - fastLaneOffset : boxLaneOffset);
    teamGroup.position.set(boxCenter.x, pt.y + 0.06, boxCenter.z);
    lookPos.copy(teamGroup.position).add(tan);
    m4.lookAt(lookPos, teamGroup.position, up);
    teamGroup.quaternion.setFromRotationMatrix(m4);
    crewRoot.add(teamGroup);

    const teamHex = teamColors[team] ?? 0x00d2ff;
    const teamCss = `#${teamHex.toString(16).padStart(6, '0')}`;
    const { texture: suitTex } = makeRaceSuitTexture({
      primary: teamCss,
      secondary: '#f8fafc',
      accent: teamCss,
      teamShort: team,
      isPitCrew: true,
    });
    const suitMat = new THREE.MeshLambertMaterial({ map: suitTex });
    const { texture: helmetTex } = makeDriverHelmetTexture({
      seed: `pitcrew|${team}`,
      primary: teamCss,
      secondary: '#f8fafc',
      accent: '#1e293b',
      code: team.slice(0, 3),
    });
    const helmetMat = new THREE.MeshPhongMaterial({ map: helmetTex, specular: 0xffffff, shininess: 115 });
    const carrierRingMat = new THREE.MeshBasicMaterial({ color: PIT_TYRE_COLORS.MEDIUM });
    const members: CrewMember[] = [];

    const specs: {
      role: 'gun' | 'jack' | 'carrier' | 'lollipop';
      wx: number;
      wz: number;
      rotY: number;
      gunDir: number;
      isFrontJack?: boolean;
      isRearJack?: boolean;
      isCarrier?: boolean;
      isFrontGun?: boolean;
      isLollipop?: boolean;
    }[] = [
      // 4 Chibi Wheel-Gunners facing directly toward each wheel hub (+Z is forward)
      { role: 'gun', wx: 1.42, wz: 1.56, rotY: -Math.PI / 2, gunDir: -1, isFrontGun: true },
      { role: 'gun', wx: -1.42, wz: 1.56, rotY: Math.PI / 2, gunDir: 1, isFrontGun: true },
      { role: 'gun', wx: 1.42, wz: -1.44, rotY: -Math.PI / 2, gunDir: -1 },
      { role: 'gun', wx: -1.42, wz: -1.44, rotY: Math.PI / 2, gunDir: 1 },
      // Front & Rear Chibi Jacks
      { role: 'jack', wx: 0, wz: 2.55, rotY: Math.PI, gunDir: 0, isFrontJack: true },
      { role: 'jack', wx: 0, wz: -2.45, rotY: 0, gunDir: 0, isRearJack: true },
      // 2 Chibi Fresh Tyre Carriers standing ready behind garage-side gunners
      { role: 'carrier', wx: 2.1, wz: 1.56, rotY: -Math.PI / 2, gunDir: -1, isCarrier: true },
      { role: 'carrier', wx: 2.1, wz: -1.44, rotY: -Math.PI / 2, gunDir: -1, isCarrier: true },
      // 1 Chibi Lollipop Release Boss front-right of car
      { role: 'lollipop', wx: 1.55, wz: 2.85, rotY: -Math.PI * 0.72, gunDir: 0, isLollipop: true },
    ];
    // Idle ranks ordered by work Z (front of car first) so nobody has to cross a teammate on the
    // way out. Sides alternate per rank into two wall clusters at the doorway
    // (+Z: 4.35, 4.91, 5.47, 6.03, 6.59; -Z: -4.35, -4.91, -5.47, -6.03).
    const idleRankBySpec: number[] = new Array(specs.length).fill(0);
    specs
      .map((sp, idx) => ({ idx, wz: sp.wz }))
      .sort((a, b) => b.wz - a.wz)
      .forEach((entry, rank) => {
        idleRankBySpec[entry.idx] = rank;
      });

    specs.forEach((sp, idx) => {
      const mObj = makeStylizedMechanic(suitMat, helmetMat, carrierRingMat, sp.role);
      const rank = idleRankBySpec[idx];
      const sideSign = rank % 2 === 0 ? 1 : -1;
      const idleZ = sideSign * (4.35 + Math.floor(rank / 2) * 0.56);
      const idleX = doorLocalX + deeperSign * 0.55;
      const workRotY = sp.rotY * sideFlip;
      mObj.root.position.set(idleX, 0, idleZ);
      mObj.root.rotation.y = idleBaseRotY;
      teamGroup.add(mObj.root);
      members.push({
        group: mObj.root,
        head: mObj.head,
        leftLeg: mObj.leftLeg,
        rightLeg: mObj.rightLeg,
        leftArm: mObj.leftArm,
        rightArm: mObj.rightArm,
        idleX,
        idleZ,
        idleRotY: idleBaseRotY,
        workX: sp.wx * sideFlip,
        workZ: sp.wz,
        workRotY,
        gunDir: sp.gunDir * sideFlip,
        isFrontJack: sp.isFrontJack,
        isRearJack: sp.isRearJack,
        isCarrier: sp.isCarrier,
        isFrontGun: sp.isFrontGun,
        isLollipop: sp.isLollipop,
        jackArm: mObj.jackArm,
        lollipopArm: mObj.lollipopArm,
        lollipopSignMat: mObj.lollipopSignMat,
        walkPhase: idx * 0.9,
      });
    });

    rigs.set(team, { group: teamGroup, members, deploy: 0, workPhase: 0, curLift: 0, carrierRingMat });
  }

  const jackLift = new Map<string, number>();
  return {
    setCameraRange(position, zoom, inPits) {
      for (const rig of rigs.values()) {
        // Don't draw hundreds of moving limbs inside garages each time a
        // car passes the pit wall. Keep the entire service and return visible.
        const range = (rig.deploy > 0.0001 ? 120 : inPits ? 32 : 0) * zoom;
        rig.group.visible = rig.group.position.distanceToSquared(position) < range * range;
      }
    },
    update(dt: number, activeByTeam: Map<string, ActivePitStopInfo>): Map<string, number> {

      for (const [team, rig] of rigs) {
        const stop = activeByTeam.get(team);
        const wantDeploy =
          stop &&
          (stop.phase === 'BOX' ||
            stop.queuedSecondCar ||
            (stop.phase === 'ENTRY' && stop.distToBox < 90))
            ? 1
            : 0;
        rig.deploy = THREE.MathUtils.lerp(rig.deploy, wantDeploy, 1 - Math.exp(-dt * 7.5));

        const isBox = stop?.phase === 'BOX';
        const isExit = stop?.phase === 'EXIT';
        if (stop?.compound) {
          rig.carrierRingMat.color.setHex(PIT_TYRE_COLORS[stop.compound]);
        }
        rig.workPhase += dt * (isBox ? 18 : 3.2);

        let targetLift = 0;
        let progress = 0;
        if (isBox && stop && stop.boxTotal > 0.2) {
          progress = 1 - Math.max(0, stop.boxTimer) / stop.boxTotal;
          if (progress > 0.08 && progress < 0.22) {
            const u = (progress - 0.08) / 0.14;
            targetLift = 0.125 * (u * u * (3 - 2 * u));
          } else if (progress >= 0.22 && progress <= 0.78) {
            targetLift = 0.125;
          } else if (progress > 0.78 && progress < 0.92) {
            const u = 1 - (progress - 0.78) / 0.14;
            targetLift = 0.125 * (u * u * (3 - 2 * u));
          }
        }
        rig.curLift = THREE.MathUtils.lerp(rig.curLift, targetLift, 1 - Math.exp(-dt * 15));
        jackLift.set(team, rig.curLift);
        // Always finish the service and the walk back, even if the camera cuts away.
        if (!rig.group.visible && !wantDeploy && rig.deploy < 0.0001) continue;

        const d = rig.deploy;
        const swapStep = isBox && progress > 0.24 && progress < 0.72 ? 1 : 0;
        const wingStep = isBox && stop?.repairWing && progress > 0.35 && progress < 0.85 ? 1 : 0;
        const moveRate = 1 - Math.exp(-dt * 12);
        // Jogging out of / back into the garage is deliberately slower than a BOX service snap.
        const travelRate = 1 - Math.exp(-dt * (isBox ? 12 : 6.5));
        const turnRate = 1 - Math.exp(-dt * (isBox ? 16 : 9));

        for (let i = 0; i < rig.members.length; i++) {
          const m = rig.members[i];
          let targetX = THREE.MathUtils.lerp(m.idleX, m.workX, d);
          let targetZ = THREE.MathUtils.lerp(m.idleZ, m.workZ, d);

          if (m.isCarrier && swapStep) {
            targetX -= 0.56;
          }
          if (wingStep && (m.isFrontJack || m.isFrontGun)) {
            targetZ += m.isFrontJack ? 0.35 : 0.72;
            if (m.isFrontGun) targetX *= 0.82;
          }

          // Front jack hops safely aside only while the car is still clearing the box; once the
          // car is >14 m down the pit lane he walks back inside the garage with the rest of the crew.
          if (m.isFrontJack && isExit && stop && stop.distToBox > track.length - 14) {
            targetX = 2.05;
          }

          // Measure movement speed to drive cute waddling chibi walk-cycle!
          const stepDist = Math.hypot(targetX - m.group.position.x, targetZ - m.group.position.z);
          const isRunning = stepDist > 0.08;
          if (isRunning) {
            m.walkPhase += dt * 15;
          }

          let crouchY = isBox && !m.isLollipop ? -0.14 : 0;
          if (isRunning) {
            // Cute energetic chibi hop while running out/in
            crouchY += Math.abs(Math.sin(m.walkPhase)) * 0.095;
            const legSwing = Math.sin(m.walkPhase) * 0.58;
            m.leftLeg.rotation.x = legSwing;
            m.rightLeg.rotation.x = -legSwing;
          } else {
            m.leftLeg.rotation.x = THREE.MathUtils.lerp(m.leftLeg.rotation.x, 0, moveRate);
            m.rightLeg.rotation.x = THREE.MathUtils.lerp(m.rightLeg.rotation.x, 0, moveRate);
          }

          if (isBox && m.gunDir !== 0 && !m.isCarrier) {
            // Energetic pneumatic wheel-gun recoil & chibi head bobbing at the wheel!
            const pulse = Math.sin(rig.workPhase + i * 1.3);
            targetX += pulse * 0.075 * (m.workX < 0 ? 1 : -1);
            crouchY = -0.18 + Math.abs(Math.sin(rig.workPhase * 0.65 + i)) * 0.055;
            m.head.rotation.x = 0.25 + pulse * 0.1;
            m.head.rotation.z = pulse * 0.12;
            m.leftArm.rotation.x = -1.1 + pulse * 0.16;
            m.rightArm.rotation.x = -1.1 - pulse * 0.16;
          } else {
            // Subtle lively chibi idle head bob
            m.head.rotation.x = THREE.MathUtils.lerp(
              m.head.rotation.x,
              Math.sin(rig.workPhase * 0.8 + i) * 0.05,
              moveRate,
            );
            m.head.rotation.z = THREE.MathUtils.lerp(
              m.head.rotation.z,
              Math.cos(rig.workPhase * 0.6 + i) * 0.07,
              moveRate,
            );
          }

          if (m.jackArm) {
            const lifted = rig.curLift > 0.01;
            m.jackArm.rotation.x = THREE.MathUtils.lerp(m.jackArm.rotation.x, lifted ? -0.28 : 0, moveRate);
            m.leftArm.rotation.x = THREE.MathUtils.lerp(m.leftArm.rotation.x, lifted ? -1.35 : -0.95, moveRate);
            m.rightArm.rotation.x = THREE.MathUtils.lerp(m.rightArm.rotation.x, lifted ? -1.35 : -0.95, moveRate);
          }

          // Chibi Lollipop / Release Boss animation: RED STOP -> GREEN GO + triumphant arm lift!
          if (m.isLollipop && m.lollipopArm && m.lollipopSignMat) {
            const releaseGo = isExit || (isBox && progress > 0.88);
            const waitingEntry = stop?.phase === 'ENTRY' && stop.distToBox < 90;
            m.lollipopSignMat.color.setHex(releaseGo ? 0x22c55e : waitingEntry ? 0xf59e0b : 0xef4444);
            const targetAngle = releaseGo
              ? -0.22
              : waitingEntry
                ? 0.4 + Math.sin(rig.workPhase * 2.5) * 0.28
                : 0.92;
            m.lollipopArm.rotation.x = THREE.MathUtils.lerp(m.lollipopArm.rotation.x, targetAngle, moveRate);
            m.leftArm.rotation.z = releaseGo ? -0.85 : Math.sin(rig.workPhase) * 0.12;
          }

          // Face the garage door while waiting inside, then turn toward the car while deploying
          // (and keep watching the car until almost back inside when withdrawing).
          const workDelta = Math.atan2(
            Math.sin(m.workRotY - m.idleRotY),
            Math.cos(m.workRotY - m.idleRotY),
          );
          const faceD = d * (2 - d);
          const yawTarget = m.idleRotY + workDelta * faceD;
          const yawDelta = Math.atan2(
            Math.sin(yawTarget - m.group.rotation.y),
            Math.cos(yawTarget - m.group.rotation.y),
          );
          m.group.rotation.y += yawDelta * turnRate;

          m.group.position.x = THREE.MathUtils.lerp(m.group.position.x, targetX, travelRate);
          m.group.position.z = THREE.MathUtils.lerp(m.group.position.z, targetZ, travelRate);
          m.group.position.y = THREE.MathUtils.lerp(m.group.position.y, crouchY, moveRate);
        }
      }

      return jackLift;
    },
    dispose() {
      parent.remove(crewRoot);
      disposeObjectTree(crewRoot);
    },
  };
}
