/**
 * Mode 2D penuh: balapan berjalan tanpa model mobil, kru pit, tekstur, dan WebGL.
 * Bentuk trek tetap dihitung karena simulasi memakai garis tengah dan data pit-nya, lalu mesh-nya dibuang.
 */
import * as THREE from 'three';
import type { F1Car2026Rig } from './f1Car2026';
import type { createPitCrewSystem } from './pitCrew';

let light = false;
export const isLightLoad = () => light;
export const setLightLoad = (on: boolean) => {
  light = on;
};

const nothing = () => {};

/** Mobil tanpa mesh: hanya menyimpan posisi dan arah untuk simulasi, peta, dan replay. */
export function createLightCar(): F1Car2026Rig {
  return {
    root: new THREE.Group(),
    setDistant: nothing,
    setTyreCompound: nothing,
    setAeroOpen: nothing,
    setVisualDamage: nothing,
    setLivery: nothing,
    setSponsors: nothing,
    updateMotion: nothing,
  };
}

const noLift = new Map<string, number>();
export const lightPitCrew: ReturnType<typeof createPitCrewSystem> = {
  setCameraRange: nothing,
  update: () => noLift,
  dispose: nothing,
};
