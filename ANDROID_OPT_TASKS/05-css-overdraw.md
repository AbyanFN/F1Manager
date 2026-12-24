# 05 · Kurangi Overdraw CSS `backdrop-filter: blur` pada Mobile Landscape

- **Status**: **DONE**
- **Prioritas**: P1 (GPU Overdraw)
- **File target**: `src/style.css` (RW)

## Bukti Profiling Baseline
- Ditemukan **15 deklarasi `backdrop-filter: blur(6px..10px)`** di `src/style.css` yang melapisi WebGL canvas live (`#gl-canvas`).
- Pada GPU mobile tile-based (Adreno / Mali), setiap elemen dengan `backdrop-filter: blur()` memicu GPU readback + multi-pass Gaussian blur tiap frame animasi 3D.

## Rencana Optimasi
1. Audit seluruh 15 baris `backdrop-filter: blur(...)` di `src/style.css`.
2. Pada media query mobile landscape / coarse pointer (mis. `@media (pointer: coarse), (orientation: landscape) and (max-height: 520px)`), matikan `backdrop-filter: none` dan gunakan background gelap semi-opak yang tetap tajam dan kontras agar keterbacaan HUD 100% terjaga (serta desktop tetap tidak berubah).
3. Tambahkan `-webkit-backdrop-filter` atau fallback rapi pada desktop jika perlu, tanpa merusak gaya visual existing.

## Kriteria Lulus
- Seluruh elemen HUD ber-blur di mobile landscape ter-override menjadi `backdrop-filter: none` dengan alpha background yang kontras & terbaca.
- Desktop visual tidak berubah.
- `npm run build` lulus dan CSS bundle size tidak membengkak signifikan.

## Catatan Hasil
- **Hasil** (`src/style.css`):
  - Ditambahkan media query `@media (pointer: coarse), (orientation: landscape) and (max-height: 520px)` yang menonaktifkan `backdrop-filter: none !important; -webkit-backdrop-filter: none !important;` pada seluruh **14** selector overlay/HUD:
    `.flag-banner`, `.hud-leaderboard`, `.top-icon-bar`, `.race-view-card`, `.transport-pill`, `.drv-card`, `.rf-modal-backdrop`, `.pit-row-pill`, `.postrace-backdrop`, `.hm-help-backdrop`, `.timed-session-bar`, `.f1-radio-box`, `.ceremony-chyron`, `.race-stage .spd-menu`.
  - Kontras dijaga dengan menaikkan opacity `--hud-bg: rgba(13, 17, 26, 0.92)`, `--hud-elevated: rgba(24, 31, 45, 0.95)`, dan alpha background modal/radio. Tampilan desktop 100% tidak berubah.
- **Ukuran CSS**: `162.17 kB → 162.77 kB` (+0.60 kB, gzip `+0.24 kB`).
- **Verifikasi**: `npm run build` lulus (`tsc` + Vite). *(Verifikasi visual/FPS GPU di HP Android fisik dijadwalkan pada Task 12).*
