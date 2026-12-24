# 10 · Preset Kualitas Adaptif WebGL & Pause Loop Background

- **Status**: **DONE**
- **Prioritas**: P2 (GPU / Battery)
- **File target**: `src/scene/raceScene.ts` (RW), `src/main.ts` (RW)

## Bukti Profiling Baseline
- `WebGLRenderer` selalu dibuat dengan `antialias: true` (mahal di GPU mobile ECO/low-end).
- `setQuality()` tidak dipanggil dari `main.ts`.
- `audioLoop` (`requestAnimationFrame`) tetap berjalan terus meski menu terbuka atau audio off.

## Rencana Optimasi
1. Nonaktifkan MSAA (`antialias: false`) pada perangkat coarse-pointer / layar kecil Android atau tambahkan toggle/preset `ECO`/`MED`/`HIGH` yang terhubung.
2. Tambah adaptive DPR scaler ringan jika FPS rata-rata bertahan rendah di mobile.
3. Hentikan/throttle `audioLoop` saat tab hidden / menu terbuka / SFX off.

## Kriteria Lulus
- Preset kualitas berfungsi dan tidak menguras baterai saat di background/menu.

## Catatan Hasil
- **Hasil** (`src/scene/raceScene.ts`, `src/main.ts`):
  - `antialias: !isMobileCoarse` — menonaktifkan MSAA mahal pada perangkat coarse-pointer / Android sambil mempertahankan MSAA tajam di desktop.
  - Default `currentQuality`: `'ECO'` di mobile, `'MED'` di desktop, dan `setQuality()` kini me-reset ceiling & state adaptive DPR.
  - Menambahkan adaptive DPR scaler ringan di `animate()` (mobile coarse-pointer saja): jika FPS `< 28` selama 4 jendela × 500ms (2s), turunkan DPR bertahap hingga batas `0.65`; jika FPS `>= 52` selama 8 jendela × 500ms (4s), naikkan kembali ke batas preset.
  - Skip `animate()` saat `document.hidden` (plus `stopIncidentReplay()` jika aktif).
  - Menghentikan total `requestAnimationFrame(audioLoop)` saat `document.hidden` dan membangunkannya kembali via event `visibilitychange`, serta mematikan engine SFX saat `gameMenu?.isVisible()`.
- **Verifikasi**: `npm run build` (`tsc && vite build`) lulus dalam **3.81s**. *(Verifikasi konsumsi baterai/DPR di HP Android fisik dijadwalkan di Task 12).*
