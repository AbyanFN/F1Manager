import * as THREE from 'three';

const TEX_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'alphaMap',
  'bumpMap',
  'envMap',
  'lightMap',
] as const;

/** Recursively disposes geometries, materials, and textures under a Three.js subtree (deduplicated). */
export function disposeObjectTree(root: THREE.Object3D): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  const texs = new Set<THREE.Texture>();
  root.traverse((obj) => {
    // Three releases instanceMatrix/instanceColor via the mesh's own dispose event.
    if (obj instanceof THREE.InstancedMesh) obj.dispose();
    const anyObj = obj as THREE.Mesh & THREE.LineSegments & THREE.Points;
    if (anyObj.geometry && typeof anyObj.geometry.dispose === 'function') {
      geos.add(anyObj.geometry);
    }
    const mat = anyObj.material;
    if (Array.isArray(mat)) {
      for (const m of mat) {
        if (m) mats.add(m);
      }
    } else if (mat) {
      mats.add(mat);
    }
  });
  for (const m of mats) {
    const rec = m as unknown as Record<string, unknown>;
    for (const k of TEX_KEYS) {
      const val = rec[k];
      if (val && val instanceof THREE.Texture) texs.add(val);
    }
  }
  for (const t of texs) t.dispose();
  for (const m of mats) m.dispose();
  for (const g of geos) g.dispose();
}
