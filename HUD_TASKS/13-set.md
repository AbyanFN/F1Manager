# 13 · Set dengan indikator sumber daya

**Status: DONE**  
**Masukan:** 12 DONE. Tidak ada izin tambahan. Pertahankan satu dial per kartu dan pisahkan indikator Set dari Data.  
**Prasyarat:** 01–12 DONE di indeks.  
**Indeks:** [GAME_HUD_TASKS.md](../GAME_HUD_TASKS.md)

> **PENTING — jangan buka file yang tidak diperlukan.** Ikuti aturan indeks. Satu tugas per sesi. Jika bukan NEXT atau sesi perbaikan yang ditunjuk, jangan mulai.

## Batas file

- **Boleh baca/edit** — index.html, src/style.css, src/main.ts. Hanya bagian tugas ini. Indeks dan file tugas aktif boleh diperbarui.
- **Cari terbatas** — syncUI bagian SET, pace-seg, fuel-seg, ers-seg, settingsMenu, values(i.
- **Kondisional** — 11–12 untuk panel dan bacaan. Boleh buat src/ui/hudResources.ts khusus pembacaan dan ambang bersama. src/types.ts hanya tipe terkait.
- **Kondisional umum** — GAME_HUD_PLAN.html hanya baca potongan referensi visual terkait jika spesifikasi belum cukup. package.json hanya baca bagian scripts bila perintah uji belum diketahui. Boleh menjalankan toolchain proyek tanpa menelusuri file dependensi. Jika ada uji HUD yang diketahui, catat path spesifik dan alasan sebelum membaca atau mengubah uji fitur ini. File baru dari tugas terdahulu hanya jika tercatat di Masukan atau serah terima untuk ID ini. [14](./14-tactics.md) hanya untuk status dan Masukan setelah lulus.
- **Dilarang** — semua file lain. Termasuk dokumen desain umum, log lama, task lain tanpa rujukan, database, konten HQ/karier, fisika, AI balapan, .env, .git, dist dan node_modules. Jangan pindai proyek secara global. Jangan mengubah prototipe atau fitur lain.

## Hasil yang diminta

Tiga kolom ikon. Pace memuat kompon, umur dan suhu ban. Fuel memuat kg dan delta lap hingga finis, bukan liter. ERS memuat persentase, meter dan arah isi/pakai. Tampilkan mode aktif. Pilihan Pace Conserve/Standard/Push, Fuel Save/Balanced/Push, ERS Harvest/Neutral/Deploy sesuai pemetaan game termasuk MOM. Pertahankan efek perintah dan radio asli. Jangan gunakan angka contoh.

## Uji penerimaan

Uji sembilan pilihan pada dua pembalap, buka ulang tanpa kehilangan status. Cek warna umur ban <55% dan <30%, suhu ≥102°C dan ≥110°C, margin negatif/nol/positif serta ERS <30%. Catat satu sumber nilai dan aturan pembulatan untuk 16.

## Catatan eksekusi wajib

- 19 Desember 2026, Windows, PowerShell, Node 22.17.0, Chrome headless profil sementara. Emulasi landscape 568×320 dan 915×412, desktop 1366×768. Tanpa HP fisik.
- Path kondisional — package.json (scripts, baca untuk perintah uji), HUD_TASKS/12-data.md (serah terima saja, baca untuk jalur uji panel dan sumber data).
- index.html, src/style.css dan src/main.ts bagian SET — tiga kolom, pilihan aktif tunggal dengan aria-pressed, inisial mobile, kompon, umur, suhu, kg dan margin lap, meter ERS rendah serta arah CHG/USE menurut mode dan lintasan. Handler perintah dan radio tetap. Administrasi di file ini, GAME_HUD_TASKS.md dan HUD_TASKS/14-tactics.md.
- npm.cmd run build (tsc && vite build) lulus dua kali, peringatan chunk >500 kB. npm.cmd run dev -- --host 127.0.0.1 --port 5184 --strictPort (5183 di sandbox timeout). Node via Chrome DevTools Protocol, buka langsung race-stage FP1 game lokal dengan Hub disembunyikan dan akses state sementara di memori. Uji klik lalu ulang sentuh emulasi. Pada tiap ukuran dan kedua kartu, pilih ketiga mode setiap kolom, cek aria-pressed dan mode driver, pindah Data → Set, tutup/buka kartu mobile. 54/54 pilihan lulus pada uji ulang. Kartu 0 tetap PUSH/PUSH/DEPLOY (ATTACK), kartu 1 CONSERVE/CONSERVE/HARVEST. Dial tetap satu per kartu.
- Injeksi nilai di memori untuk batas, baca computed style dan DOM. Umur 55/54.9/30/29.9 cyan/amber/amber/merah, suhu 101.9/102/109.9/110 normal/amber/amber/merah. Margin −1/0/+1 merah/netral/hijau, ±0.01 tetap bertanda. ERS 30 normal, 29.9 low, meter 20/50/70% sesuai. Simulasi izin overtake dan eligible menghasilkan MOM dan ↓ USE di kedua kartu, Harvest ↑ CHG. Pencatatan handleCommand asli menunjukkan PACE_CONSERVE dan PACE_PUSH sekali per pembalap, Push ulang tanpa duplikasi.
- Perbaikan — delta lama bersatuan L dan mengabaikan sisa lap aktif. Pada 568×320 kontrol semula di luar area terlihat, kini seluruh Set muat 216×60. Label C kartu kedua sempat kosong, setelah dikoreksi kedua kartu menampilkan C/S/P dan S/B/P pada dua lebar mobile. Uji ulang di atas lulus.
- Serah terima 14 — tidak ada izin tambahan. Pertahankan pemisahan panel.
- Serah terima 16 — src/main.ts, baca syncUI bagian SET sebagai sumber indikator, edit hanya untuk berbagi pembacaan dengan peringatan 16. Gunakan d.tyreLife, d.tyreTemp dan d.ersSoc mentah untuk ambang di atas, Math.round untuk tampilan. phys.fuelKg satu desimal. margin = kg / phys.fuelBurnPerLap − remLaps, sisa dihitung dari TOTAL_LAPS, carLaps satu berbasis dan lapFracFromSf setelah hasCrossedLaunchSf. Burn tidak positif berarti tidak tersedia. Tanda dari nilai mentah, besaran toFixed(1), nol netral, nilai nonnol yang membulat ke nol ditulis >-0.1 atau <+0.1 lap.

**STOP wajib.** Jika belum lulus, dokumentasikan BLOCKED di sini dan indeks. Jika lulus, ikuti prosedur penutupan indeks. Tandai DONE di sini dan indeks, ubah 14 menjadi NEXT di indeks dan header file penerus, isi Masukan lalu berhenti. Jangan mulai 14.
