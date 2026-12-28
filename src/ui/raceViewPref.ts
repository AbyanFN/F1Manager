/** Pilihan tampilan balapan (3D/2D) yang tersimpan, dan pengaman untuk HP yang mati saat memuat 3D. */
const VIEW_KEY = 'f1manager2026.raceView';
const LOADING_KEY = 'f1manager2026.loading3d';

export const readPref = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
export const writePref = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Penyimpanan diblokir: pilihan berlaku sampai halaman dimuat ulang.
  }
};

export const saveRaceView = (view: '3d' | '2d') => writePref(VIEW_KEY, view);

/**
 * Tanda ini tertinggal hanya jika halaman mati mendadak saat memuat 3D. Menutup atau
 * menyembunyikan halaman menghapusnya, jadi itu tidak dianggap gagal.
 */
export const crashedLoading3d = readPref(LOADING_KEY) === '1';
let guardTimer = 0;
const clearGuard = () => {
  clearTimeout(guardTimer);
  try {
    localStorage.removeItem(LOADING_KEY);
  } catch {
    // Tidak ada yang tersimpan.
  }
};
export function guard3dLoad() {
  if (typeof window === 'undefined' || document.hidden) return;
  clearTimeout(guardTimer);
  writePref(LOADING_KEY, '1');
  guardTimer = window.setTimeout(clearGuard, 6000);
}
if (typeof window !== 'undefined') {
  clearGuard();
  window.addEventListener('pagehide', clearGuard);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearGuard();
  });
}

export function readRaceView(): '3d' | '2d' {
  if (crashedLoading3d) saveRaceView('2d');
  return crashedLoading3d || readPref(VIEW_KEY) === '2d' ? '2d' : '3d';
}
