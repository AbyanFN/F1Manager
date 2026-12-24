# 11 · Optimasi DOM Update & Throttling `renderLeaderboard` / `setInterval`

- **Status**: **DONE**
- **Prioritas**: P2 (Main Thread / DOM)
- **File target**: `src/main.ts` (RW)

## Bukti Profiling Baseline
- `renderLeaderboard()` di `src/main.ts` melakukan `getElementById` dan mutasi `textContent` / `classList` **sebelum** pengecekan throttle 240ms.
- Setiap 240ms seluruh `lbListEl.innerHTML` di-rebuild dari nol meski urutan/nilai sama.
- `setInterval` 10Hz di baris 5670 tetap membuat array & mengecek state tiap 100ms saat sesi tidak berjalan.

## Rencana Optimasi
1. Cache elemen DOM (`lbModeLabelEl`, `lbSessionEl`, `lbFlBarEl`, dll.) di luar fungsi.
2. Pindahkan throttle guard ke atas `renderLeaderboard()`, dan skip write `innerHTML` jika signature string tidak berubah.
3. Early-return lebih cepat pada `setInterval` saat paused / di menu tanpa sesi aktif.

## Kriteria Lulus
- Tidak ada DOM write/layout thrashing di luar throttle 240ms.
- Perilaku leaderboard, badge, dan klik row 100% identik.

## Catatan Hasil
- **Hasil** (`src/main.ts`):
  - Cache `lbModeLabelEl`, `lbSessionTitleEl`, `lbFlBarEl` di luar `renderLeaderboard()`.
  - Pindahkan throttle guard `if (!force && now - lastLbRenderMs < 240) return;` ke baris paling atas sehingga nol DOM query/write di luar throttle 240ms.
  - Tambahkan dirty-check untuk `lastLbModeText`, `lastLbSessionText`, `lastLbFlText`, `lastLbFlHidden`, dan `lastLbHtml` agar `textContent`, `classList`, `innerHTML`, dan `scrollTop` tidak disentuh bila data tidak berubah.
  - `setInterval` 10Hz: early-return saat `document.hidden`, dan cache `hubAlertsCleared` agar `syncHubAlerts([])` tidak dipanggil 10×/detik saat idle di menu.
- **Verifikasi**: `tsc --noEmit` lulus (0 error). Status awal `lb-fl-bar` (`hidden`) terverifikasi cocok dengan `lastLbFlHidden = true`.
