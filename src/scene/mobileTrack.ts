import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Run once after garage placement, before the first GPU upload. The track
 * remains stationary. Only the spectator instances bob during the race. */
export function prepareMobileTrack(root: THREE.Group) {
  root.updateMatrixWorld(true);
  const local = root.matrixWorld.clone().invert();
  const batches = new Map<string, THREE.Mesh[]>();
  const scenery: THREE.InstancedMesh[] = [];
  root.traverseVisible(obj => {
    if (!(obj instanceof THREE.Mesh) || Array.isArray(obj.material) || obj.material.transparent) return;
    // The garage row has finished moving into championship order. Its
    // instance bounds can now be used even when the camera leaves the pits.
    if (!obj.frustumCulled && obj.name.includes('_garage_')) {
      if (obj instanceof THREE.InstancedMesh) obj.computeBoundingSphere();
      obj.frustumCulled = true;
    }
    if (obj instanceof THREE.InstancedMesh) {
      if (obj.count >= 200 && obj.frustumCulled && !obj.children.length) scenery.push(obj);
      return;
    }
    // Batch small, opaque scenery by material and neighbourhood. Leave track
    // surfaces, custom geometry, decals and depth-ordered objects alone.
    const geo = obj.geometry;
    // The grass/terrain plane covers most of the TV shot. Let the road,
    // garages and stands write depth first to avoid shading them twice.
    if (geo instanceof THREE.PlaneGeometry && geo.parameters.width >= 1000 &&
        geo.parameters.height >= 1000 && obj.renderOrder === 0) obj.renderOrder = 900;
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

  // Split large sets of trees, barriers and spectators into neighbourhoods
  // so off-camera sections don't send the whole circuit to the GPU.
  const colour = new THREE.Color();
  for (const source of scenery) {
    const cells = new Map<string, number[]>();
    const size = source.geometry instanceof THREE.SphereGeometry ? 320 : 480;
    for (let i = 0; i < source.count; i++) {
      source.getMatrixAt(i, matrix);
      const m = matrix.elements;
      const key = Math.floor(m[12] / size) + '/' + Math.floor(m[14] / size);
      const cell = cells.get(key);
      if (cell) cell.push(i);
      else cells.set(key, [i]);
    }
    if (cells.size < 2) continue;
    // Retain the transform the track animates (e.g. the cheering crowd).
    // Disable only the original draw, leaving its children on the camera layer.
    source.layers.disableAll();
    for (const cell of cells.values()) {
      const chunk = new THREE.InstancedMesh(source.geometry, source.material, cell.length);
      chunk.renderOrder = source.renderOrder;
      cell.forEach((id, i) => {
        source.getMatrixAt(id, matrix);
        chunk.setMatrixAt(i, matrix);
        if (source.instanceColor) {
          source.getColorAt(id, colour);
          chunk.setColorAt(i, colour);
        }
      });
      source.add(chunk);
    }
  }
  root.updateMatrixWorld(true);
  root.traverse(obj => {
    if (!(obj instanceof THREE.InstancedMesh)) obj.matrixAutoUpdate = false;
  });
}
