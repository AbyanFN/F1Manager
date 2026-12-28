import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildBahrainTrackProfile } from '../src/sim/bahrainGeometry';
import { createRaceAI, type AICarFrame } from '../src/sim/driverAI';
import { createF1Car2026, DistantCarBatch } from '../src/scene/f1Car2026';
import { prepareMobileTrack } from '../src/scene/mobileTrack';
import { followGain } from '../src/scene/raceMotion';

// A missed refresh must not create a second jolt on the next short frame.
for (const rate of [9.5, 15, 36]) {
  const speed = 300 / 3.6;
  let target = 0;
  let shown = -speed / rate;
  for (const dt of [1 / 60, 1 / 30, 1 / 60, 0.1, 1 / 90, 0.05, 1 / 60]) {
    const prev = shown;
    target += speed * dt;
    shown += (target - shown) * followGain(dt, rate);
    assert(Math.abs((shown - prev) / dt - speed) < 1e-6, 'Variable frames changed the displayed speed');
  }
}

// Stay on the outside of the straight even across the start/finish seam.
const bahrain = buildBahrainTrackProfile();
const lanes = Array.from({ length: 110 }, (_, i) => bahrain.getIdealLaneAt((0.985 + i / 1000) % 1));
assert(Math.max(...lanes) - Math.min(...lanes) < 0.3, 'Bahrain straight drifts back to the middle');

const driver = { skill: 0.8, consistency: 0.8, aggression: 0.7, defending: 0.6, lineCuriosity: 0.5, trackUse: 0.8, apexStyle: 0 };
const straight = {
  length: 5000, halfWidth: 6.5, kerbWidth: 1.4,
  getTargetSpeedKmh: () => 310, getIdealLaneAt: () => 0, getCurvatureAt: () => 0,
};
const ai = createRaceAI(straight, [driver, driver]);
const frames: AICarFrame[] = [0, 1].map(i => ({
  t: 0.1 + i * 0.006, lane: 0, speedKmh: 300, baseKmh: 310, tyreLife: 100,
}));
const decisions = frames.map(() => ({ targetLane: 0, speedFactor: 1, lateralRate: 3 }));
function follow(gap: number, lane: number, speed: number) {
  frames[1].t = frames[0].t + gap / straight.length;
  frames[1].lane = lane;
  frames[1].speedKmh = speed;
  ai.step(0.05, frames, decisions);
  return frames[0].lane = decisions[0].targetLane;
}
for (let i = 0; i < 80; i++) {
  // Cross the tow thresholds repeatedly with a leader making small corrections.
  assert(Math.abs(follow(30, Math.sin(i / 5) * 0.35, i % 2 ? 304 : 303)) < 0.01);
  assert(Math.abs(follow(i % 2 ? 53.9 : 54.1, 3, 304)) < 0.01);
}
for (let i = 0; i < 25; i++) follow(17, 0, 278);
assert(Math.abs(frames[0].lane) > 2, 'A genuine overtaking run must still pull out');

// Only the canvas textures require a DOM. Exercise the real Three.js trees.
const ctx = new Proxy({}, { get: (_, key) => String(key).includes('Gradient')
  ? () => ({ addColorStop() {} }) : () => {} });
Object.assign(globalThis, { document: { createElement: () => ({ getContext: () => ctx }) } });
const car = createF1Car2026(true);
function visibleMeshes() {
  let count = 0;
  car.root.traverseVisible(o => { if (o instanceof THREE.Mesh) count++; });
  return count;
}
const full = visibleMeshes();
const wheelParts: THREE.InstancedMesh[] = [];
car.root.traverseVisible(o => {
  if (o instanceof THREE.InstancedMesh && o.count === 4) wheelParts.push(o);
});
assert.equal(wheelParts.length, 6);
const wheelMatrices = () => wheelParts.map(part => Array.from(part.instanceMatrix.array));
const parked = wheelMatrices();
car.updateMotion(280, 1 / 60, false);
const rolling = wheelMatrices();
assert.equal(rolling.filter((m, i) => m.some((v, j) => v !== parked[i][j])).length, 1,
  'Only the spokes rotate, keeping the round tyre silhouette stable');
car.updateMotion(0, 1 / 60, false, 0.15);
wheelMatrices().forEach((m, i) => {
  assert.notDeepEqual(m.slice(0, 32), rolling[i].slice(0, 32));
  assert.deepEqual(m.slice(32), rolling[i].slice(32));
});
car.setDistant(true);
const far = visibleMeshes();
assert(far > 0 && far < full / 4);
car.setDistant(false);
assert.equal(visibleMeshes(), full);

// Group distant cars per camera without duplicating a full car or an invisible wing.
const batch = new DistantCarBatch(2);
const camera = new THREE.PerspectiveCamera(48, 2, 0.3, 3000);
const other = createF1Car2026(true);
car.root.position.set(1, 0, -60);
other.root.position.set(-1, 0, -45);
car.setVisualDamage({frontWing: 0, rearWing: 100, sidepods: 100, floor: 100, suspension: 100, powerUnit: 100});
const drawGrid = () => {
  batch.begin(camera);
  car.setDistant(true, batch);
  other.setDistant(true, batch);
  batch.finish();
  return batch.children.map(o => (o as THREE.InstancedMesh).count);
};
assert.deepEqual(drawGrid().sort(), [1, ...Array(far - 1).fill(2)]);
assert.equal(visibleMeshes(), 0);
other.root.position.z = 40; // behind the camera
assert.deepEqual(drawGrid().sort(), [0, ...Array(far - 1).fill(1)]);
car.root.visible = false;
assert(drawGrid().every(n => n === 0));
other.root.position.z = -45;
assert(drawGrid().every(n => n === 1));
car.root.visible = true;
car.setVisualDamage();
car.setDistant(false);
assert.equal(visibleMeshes(), full);

const group = new THREE.Group();
const mat = new THREE.MeshBasicMaterial();
for (let i = 0; i < 8; i++) {
  const block = new THREE.Mesh(new THREE.BoxGeometry(), mat);
  block.position.x = i * 2;
  group.add(block);
}
const bounds = new THREE.Box3().setFromObject(group);
prepareMobileTrack(group);
assert.equal(group.children.length, 1);
assert(bounds.equals(new THREE.Box3().setFromObject(group)));

const stands = new THREE.Group();
const crowd = new THREE.InstancedMesh(new THREE.BoxGeometry(), mat, 200);
for (let i = 0; i < crowd.count; i++) {
  crowd.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i * 5, 0, 0));
  crowd.setColorAt(i, new THREE.Color(0x00aaff));
}
stands.add(crowd);
prepareMobileTrack(stands);
crowd.position.y = 0.08;
stands.updateMatrixWorld();
assert.equal(crowd.layers.test(camera.layers), false);
assert(crowd.children.length > 1);
let people = 0;
for (const child of crowd.children) {
  assert(child instanceof THREE.InstancedMesh && child.layers.test(camera.layers));
  assert.equal(child.matrixWorld.elements[13], 0.08);
  assert.equal(child.instanceColor?.count, child.count);
  people += child.count;
}
assert.equal(people, 200);
console.log('PASS variable frames, straight, tow, overtake, track batching, car meshes', { full, far });
