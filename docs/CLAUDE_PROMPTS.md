# Template Prompt Claude Code (Siap Salin-Tempel)

Panduan cepat prompt hemat konteks untuk repo `d:\GameAI\F1Manager`.  
Selalu mulai sesi di root repo (`cd d:\GameAI\F1Manager; claude`).

---

## 1. Mulai Task `NEXT` (Contoh Siap Pakai: `V4-03b`)

> **Tip:** Tekan **`Shift + Tab`** dulu agar masuk **Plan Mode**.

```text
/start-task V4-03b

Baca @TRACK_PIT_STANDARDS.md §1–§2 saja.
Gunakan subagent monolith-scout untuk mencari lokasi kode speedLimit pit, box turn-in crawl, dan hardcode PIT_LOSS_SEC / loss di src/scene/raceScene.ts, src/sim/fastSessionSim.ts, dan src/main.ts.
Buat rencana perubahan minimal dan presisi dulu sebelum mengedit file apa pun.
```

### Versi Generik (untuk task `V4-XX` atau `V3-XX` berikutnya)
```text
/start-task <GANTI_ID_TASK>

Gunakan subagent monolith-scout bila perlu membaca simbol di file monolit (main.ts, raceScene.ts, careerState.ts, gameMenu.ts, style.css).
Buat rencana perubahan presisi sesuai whitelist file task tersebut dulu, jangan langsung edit.
```

---

## 2. Investigasi / Bugfix di File Monolit

> **Tip:** Masuk **Plan Mode** (`Shift + Tab`).

```text
Ada bug: <JELASKAN_GEJALA_SINGKAT_DAN_SIRKUIT/TAB>.
Jangan baca file monolit secara utuh. Cek @docs/CODE_MAP.md dan delegasikan pencarian ke subagent monolith-scout untuk mendapatkan file:line dan penyebab akar masalahnya.
Buat rencana fix terkecil yang mematuhi aturan di .claude/rules/ tanpa efek samping ke fitur lain.
```

---

## 3. Bangun Sirkuit 3D Baru (R17–R24)

```text
Saya ingin membangun sirkuit 3D baru Round <R>: <NAMA_SIRKUIT> (id: <circuit_id>).
Wajib ikuti @TRACK_PIT_STANDARDS.md dan aturan .claude/rules/circuits-and-pit.md.
Gunakan HANYA @src/scene/monzaTrack.ts (pit standar) atau @src/scene/madridTrack.ts (pit custom OSM) + @src/scene/trackShared.ts + @src/scene/pitTiming.ts sebagai referensi pola — jangan scan semua 16 sirkuit.
Pastikan wiring lengkap di circuitTracks.ts, calendar2026.ts, dan scripts/full-race-audit.ts.
Buat rencana bertahap dulu sebelum mulai.
```

---

## 4. Verifikasi & Audit Hemat Konteks

```text
/verify-project
```

Atau delegasikan langsung ke subagent `audit-runner` untuk tes spesifik:
```text
Gunakan subagent audit-runner untuk menjalankan:
1. npx tsc --noEmit
2. npm run build
3. node scratch/check-pit-timing.mjs
4. node scratch/full-race-audit.mjs --circuit=madrid
Laporkan tabel ringkas Exit + Metrik Kunci / Error saja.
```

---

## 5. `/compact` Terarah (Saat Konteks > 55%)

Cek pemakaian dengan `/context`, lalu jalankan:
```text
/compact Pertahankan: task ID aktif, daftar file yang sudah diubah beserta perubahan intinya, kontrak API baru, hasil verifikasi/audit terakhir, dan sisa langkah yang belum dikerjakan. Buang output log verbose dan potongan kode lama yang sudah tidak dipakai.
```

---

## 6. Penutup Task & Handoff

```text
/log-handoff
```

Setelah selesai dan tersimpan, langsung jalankan:
```text
/clear
```
untuk mengosongkan konteks sebelum memulai task berikutnya.
