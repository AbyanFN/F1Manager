/// <reference types="vite/client" />
/**
 * Foto wajah pembalap dan staf. Selama belum ada gambar, dipakai siluet polos.
 * Mengganti: taruh `<id>.webp|png|jpg` di folder `faces/` (daftar id ada di faces/DAFTAR_ID.md), lalu build.
 */
const files = import.meta.glob<string>('./faces/*.{webp,png,jpg,jpeg}', { eager: true, query: '?url', import: 'default' });
const photos = new Map(Object.entries(files).map(([path, url]) => [path.split('/').pop()!.split('.')[0], url]));

/** `role` hanya membedakan siluet: pembalap berkerah balap, staf memakai headset. */
export function face(id: string, color: string, role: 'driver' | 'staff'): string {
  const photo = photos.get(id);
  const inner = photo
    ? `<img src="${photo}" alt="" loading="lazy" decoding="async">`
    : `<svg viewBox="0 0 60 64" aria-hidden="true">
        <path class="fa-suit" d="M5 64c1-15 10-20 25-20s24 5 25 20z"/>
        ${role === 'driver' ? '<path class="fa-trim" d="M21 45l9 9 9-9M14 48v16M46 48v16"/>' : '<path class="fa-trim" d="M22 45l8 7 8-7M30 52v12"/>'}
        <path class="fa-skin" d="M24 36h12v9l-6 6-6-6z"/><path class="fa-skin" d="M17 23c0-10 5-15 13-15s13 5 13 15-6 18-13 18-13-8-13-18z"/>
        ${role === 'staff' ? '<path class="fa-set" d="M15 25C14 1 46 1 45 25M15 22v8M45 22v8M45 30c0 6-5 8-10 8"/>' : ''}
      </svg>`;
  return `<span class="face" data-face="${id}" style="--team:${color}">${inner}</span>`;
}
