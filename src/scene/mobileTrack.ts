import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Run once after garage placement, before the first GPU upload. The track
 * remains stationary. Only the spectator instances bob during the race. */
export function prepareMobileTrack(root: THREE.Group) {
  root.updateMatrixWorld(true);
  const local = root.matrixWorld.clone().invert();
  const batches = new Map<string, THREE.Mesh[]>();
  const foliage: THREE.InstancedMesh[] = [];
  root.traverseVisible(obj => {
    if (!(obj instanceof THREE.Mesh) || Array.isArray(obj.material) || obj.material.transparent) return;
    if (obj instanceof THREE.InstancedMesh) {
      if (obj.count >= 200 && obj.geometry instanceof THREE.SphereGeometry) foliage.push(obj);
      return;
    }
    // Batch small, opaque scenery by material and neighbourhood. Leave track
    // surfaces, custom geometry, decals and depth-ordered objects alone.
    const geo = obj.geometry;
    if (!(geo instanceof THREE.BoxGeometry || geo instanceof THREE.PlaneGeometry) ||
        obj.renderOrder || obj.children.length || obj.matrixWorld.determinant() <= 0) return;
    const m = obj.matrixWorld.elements;
    const key = [obj.material.id, Math.floor(m[12] / 150), Math.floor(m[14] / 150)].join('/');
    const batch = batches.get(key);
    if (batch) batch.push(obj);
    else batches.set(key, [obj]);
  });
  const matrix = new THREE.Matrix4();
  for (const batch of batches.values()) {
    if (batch.length < 3) continue;
    const parts = batch.map(mesh => mesh.geometry.clone().applyMatrix4(matrix.multiplyMatrices(local, mesh.matrixWorld)));
    const geometry = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    if (!geometry) continue;
    root.add(new THREE.Mesh(geometry, batch[0].material));
    for (const mesh of batch) mesh.removeFromParent();
  }

  // A single bounding sphere for every tree on a 5 km circuit defeats
  // frustum culling. Keep the original transforms and per-tree colours.
  const colour = new THREE.Color();
  for (const source of foliage) {
    const cells = new Map<string, number[]>();
    for (let i = 0; i < source.count; i++) {
      source.getMatrixAt(i, matrix);
      const m = matrix.elements;
      const key = Math.floor(m[12] / 320) + '/' + Math.floor(m[14] / 320);
      const cell = cells.get(key);
      if (cell) cell.push(i);
      else cells.set(key, [i]);
    }
    if (cells.size < 2) continue;
    const group = new THREE.Group();
    group.applyMatrix4(source.matrix);
    for (const cell of cells.values()) {
      const chunk = new THREE.InstancedMesh(source.geometry, source.material, cell.length);
      cell.forEach((id, i) => {
        source.getMatrixAt(id, matrix);
        chunk.setMatrixAt(i, matrix);
        if (source.instanceColor) {
          source.getColorAt(id, colour);
          chunk.setColorAt(i, colour);
        }
      });
      group.add(chunk);
    }
    source.parent!.add(group);
    source.removeFromParent();
    source.dispose();
  }
}
