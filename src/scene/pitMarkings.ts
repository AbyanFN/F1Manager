import * as THREE from 'three';
import type { BahrainTrack } from './bahrainTrack';
import { pitFwdT, wrapPitT } from './pitTiming';

/** Which painted lines a circuit still needs; circuits that paint their own divider or boxes leave those out. */
export interface PitMarkingParts {
  divider?: boolean;
  boxes?: boolean;
  edges?: boolean;
  /** Height of the paint above the pit reference line (m). */
  y?: number;
}

interface PaintBuffer {
  pos: number[];
  idx: number[];
}

const UP = new THREE.Vector3(0, 1, 0);
const LINE_HALF = 0.1;
const STEP_M = 4;
const BOX_HALF_LEN = 3.1;
const BOX_HALF_WIDTH = 1.35;

/**
 * Paints the pit road from the data the cars drive by: speed-limit lines exactly at `speedLimitStartT` /
 * `speedLimitEndT`, plus fast-lane divider, fast-lane edge and an outline around every pit box. One mesh for
 * the white paint and one for the blue limit lines; works for surveyed pit routes (`samplePitFrame`) too.
 */
export function addPitRoadMarkings(track: BahrainTrack, parts: PitMarkingParts = {}): void {
  track.group.userData.pitPaint = parts;
  const info = track.pitLaneInfo;
  const { curve, length } = track;
  const y = parts.y ?? 0.1;
  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const side = new THREE.Vector3();
  const base = info.samplePitFrame ? info.fastLaneOffset : 0;
  const sampleAt = (t: number): void => {
    if (info.samplePitFrame) info.samplePitFrame(t, pt, tan);
    else {
      curve.getPointAt(t, pt);
      curve.getTangentAt(t, tan);
    }
    tan.normalize();
    side.crossVectors(tan, UP).normalize();
  };

  const white: PaintBuffer = { pos: [], idx: [] };
  const blue: PaintBuffer = { pos: [], idx: [] };
  /** Strip between two laterals from `t0` over `lenM` metres, following slope and curvature. */
  const strip = (out: PaintBuffer, t0: number, lenM: number, latA: number, latB: number, dy = 0): void => {
    const segs = Math.max(1, Math.ceil(lenM / STEP_M));
    const first = out.pos.length / 3;
    const lo = Math.min(latA, latB) - base;
    const hi = Math.max(latA, latB) - base;
    for (let i = 0; i <= segs; i++) {
      sampleAt(wrapPitT(t0 + (lenM * i) / segs / length));
      out.pos.push(pt.x + side.x * lo, pt.y + y + dy, pt.z + side.z * lo);
      out.pos.push(pt.x + side.x * hi, pt.y + y + dy, pt.z + side.z * hi);
      if (i < segs) {
        const a = first + i * 2;
        out.idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
      }
    }
  };

  const fast = info.fastLaneOffset;
  const box = info.boxLaneOffset;
  const sign = box >= fast ? 1 : -1;
  const boxTs = Object.values(info.teamBoxes).sort((a, b) => pitFwdT(info.entryT, a) - pitFwdT(info.entryT, b));
  const divider = fast + (box - fast) * 0.5;
  const laneInner = fast - sign * 2.3;
  const laneOuter = box + sign * 1.7;

  // Limit lines span the paved width at that point (the box lane has already closed at some exits)
  for (const t of [info.speedLimitStartT, info.speedLimitEndT]) {
    if (t === undefined) continue;
    let a = laneInner;
    let b = laneOuter;
    if (info.pitEdgeLeftAt && info.pitEdgeRightAt) {
      const lo = Math.min(info.pitEdgeLeftAt(t), info.pitEdgeRightAt(t)) + 0.15;
      const hi = Math.max(info.pitEdgeLeftAt(t), info.pitEdgeRightAt(t)) - 0.15;
      a = Math.min(hi, Math.max(lo, a));
      b = Math.min(hi, Math.max(lo, b));
    }
    strip(blue, wrapPitT(t - 0.25 / length), 0.5, a, b, 0.006);
  }

  if (boxTs.length > 0) {
    const from = wrapPitT(boxTs[0] - 22 / length);
    const runM = pitFwdT(from, boxTs[boxTs.length - 1]) * length + 22;
    if (parts.divider) strip(white, from, runM, divider - LINE_HALF, divider + LINE_HALF);
    if (parts.edges) strip(white, from, runM, laneInner - LINE_HALF, laneInner + LINE_HALF);
    if (parts.boxes) {
      const near = box - sign * Math.min(BOX_HALF_WIDTH, Math.abs(box - divider) - 0.05);
      const far = box + sign * BOX_HALF_WIDTH;
      for (const t of boxTs) {
        for (const end of [-1, 1]) {
          strip(white, wrapPitT(t + (end * BOX_HALF_LEN - 0.14) / length), 0.28, near, far);
        }
        strip(white, wrapPitT(t - BOX_HALF_LEN / length), BOX_HALF_LEN * 2, far - LINE_HALF, far + LINE_HALF);
      }
    }
  }

  const addMesh = (data: PaintBuffer, color: number, name: string): void => {
    if (data.idx.length === 0) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(data.pos, 3));
    geo.setIndex(data.idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
    mesh.name = name;
    track.group.add(mesh);
  };
  addMesh(white, 0xf1f5f9, 'pit_road_lines');
  addMesh(blue, 0x38bdf8, 'pit_limit_lines');
}

/** Repaints the pit boxes after `teamBoxes` moved (a 12th entrant shifts them); hides boxes a circuit painted itself. */
export function repaintPitBoxes(track: BahrainTrack): void {
  const old: THREE.Mesh[] = [];
  track.group.traverse((o) => {
    if (o.name === 'pit_road_lines' || o.name === 'pit_limit_lines') old.push(o as THREE.Mesh);
    else if (o.userData.pitBoxPaint) o.visible = false;
  });
  for (const mesh of old) {
    mesh.parent?.remove(mesh);
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  }
  const parts = (track.group.userData.pitPaint ?? {}) as PitMarkingParts;
  addPitRoadMarkings(track, { ...parts, boxes: true });
}
