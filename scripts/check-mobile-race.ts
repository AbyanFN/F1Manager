import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildBahrainTrackProfile } from '../src/sim/bahrainGeometry';
import { createRaceAI, type AICarFrame } from '../src/sim/driverAI';
import { createF1Car2026 } from '../src/scene/f1Car2026';
import { prepareMobileTrack } from '../src/scene/mobileTrack';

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
car.setDistant(true);
const far = visibleMeshes();
assert(far > 0 && far < full / 4);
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
console.log('PASS straight, tow, overtake, track batching, car meshes', { full, far });
