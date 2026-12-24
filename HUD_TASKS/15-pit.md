# 15 · Pit dan pemilihan ban visual

**Status: DONE**  
**Masukan:** 14 DONE. Tidak ada izin tambahan. Pertahankan pemisahan panel Taktik dari Pit.  
**Prasyarat:** 01–14 DONE di indeks.  
**Indeks:** [GAME_HUD_TASKS.md](../GAME_HUD_TASKS.md)

> **PENTING — jangan buka file yang tidak diperlukan.** Ikuti aturan indeks. Satu tugas per sesi. Jika bukan NEXT atau sesi perbaikan yang ditunjuk, jangan mulai.

## Batas file

- **Boleh baca/edit** — index.html, src/style.css, src/main.ts. Hanya bagian tugas ini. Indeks dan file tugas aktif boleh diperbarui.
- **Cari terbatas** — pit-cmpds, pp-ring, pendingPitCompound, pitControls, syncUI bagian PIT.
- **Kondisional** — 10–11 untuk target dan navigasi, 13 jika memakai SVG ban bersama. src/types.ts hanya tipe kompon.
- **Kondisional umum** — GAME_HUD_PLAN.html hanya baca potongan referensi visual terkait jika spesifikasi belum cukup. package.json hanya baca bagian scripts bila perintah uji belum diketahui. Boleh menjalankan toolchain proyek tanpa menelusuri file dependensi. Jika ada uji HUD yang diketahui, catat path spesifik dan alasan sebelum membaca atau mengubah uji fitur ini. File baru dari tugas terdahulu hanya jika tercatat di Masukan atau serah terima untuk ID ini. [16](./16-warnings.md) hanya untuk status dan Masukan setelah lulus.
- **Dilarang** — semua file lain. Termasuk dokumen desain umum, log lama, task lain tanpa rujukan, database, konten HQ/karier, fisika, AI balapan, .env, .git, dist dan node_modules. Jangan pindai proyek secara global. Jangan mengubah prototipe atau fitur lain.

## Hasil yang diminta

Gambar ban SVG untuk lima kompon dengan cincin merah, kuning, putih, hijau dan biru. Hindari tombol huruf tunggal. Nama aksesibel dan tahan untuk info, centang pilihan, gambar yang sama di BOX. Tampilkan rekomendasi cuaca, aturan kompon, sayap depan, lantai, mesin, tambahan waktu, posisi rejoin dan status pit. Akses lewat kartu atau PIT pusat. Konfirmasi menyebut mobil dan kompon.

## Uji penerimaan

Uji lima ban di kedua jalur, pindah pembalap, batal sebelum pesan, BOX, ubah atau batalkan pesanan sesuai fase yang diizinkan. Cek kerusakan sayap, hujan, DNF dan larangan perintah ganda.

## Catatan eksekusi wajib

- 19 Desember 2026 · Windows, PowerShell, Node 22.17.0, Chrome headless lewat CDP, game lokal FP1. Emulasi sentuh 568×320 dan 844×390, desktop 1366×768. Tanpa HP fisik.
- Baca saja — package.json bagian scripts untuk perintah, serah terima HUD_TASKS/10-cards.md dan HUD_TASKS/11-quick-menu.md untuk navigasi, HUD_TASKS/13-set.md untuk memeriksa kemungkinan berbagi SVG, GAME_HUD_PLAN.html bagian pitControls dan pit untuk tata letak. Set memakai teks sehingga ikon PIT dibuat di src/main.ts.
- Edit index.html (#pit-center), src/style.css (panel PIT landscape), src/main.ts (pitWheel, openPit, pitDraft, syncUI PIT dan handler). Dua jalur memakai satu panel per mobil. BOX menyebut pembalap dan kompon, pilihan sementara dikonfirmasi terpisah. Estimasi rejoin mobile memasukkan servis sayap dan penalti. Administrasi di GAME_HUD_TASKS.md, HUD_TASKS/15-pit.md dan header HUD_TASKS/16-warnings.md.
- npm.cmd run dev -- --host 127.0.0.1 --port 5194 --strictPort lalu Node CDP dengan Emulation.setDeviceMetricsOverride dan Input.dispatchTouchEvent. Pada 568×320 lewat PIT pusat lalu kartu VER → Pit, ketuk Soft, Medium, Hard, Intermediate, Wet. Lima warna SVG, aria-pressed dan gambar BOX cocok. Batal sebelum pesan mengembalikan Medium. Sakelar membuka NOR. Tahan Intermediate 650 ms menampilkan nama tanpa mengubah pilihan.
- Pada 844×390 setelah SEND VER dan keluar pit, dua ketukan BOX Wet menghasilkan satu pesanan aktif di getPitInfo, ubah ke Hard, batalkan saat NONE. Uji ulang tanpa instrumentasi dengan Soft → Hard → batal berhasil. Taktik menyembunyikan PIT, PIT pusat membukanya kembali. Desktop tetap menampilkan BOX THIS LAP · S setelah memilih Soft dan menyembunyikan kontrol mobile.
- Data uji sementara pada HUD game untuk kondisi khusus, dihapus sebelum build akhir. REC WET dan INTER, sayap 40% memberi +5.5s dan estimasi ~28.5s, FLR dan PU 100%. ENTRY, IN BOX 4s, EXIT dan DNF mengunci lima ban serta BOX. Tidak menguji perubahan cuaca alami atau satu balapan penuh.
- Perbaikan teruji ulang — konflik nama locked saat kompilasi, klik pusat yang menutup panel, BOX terpotong pada layar kecil, dan konfirmasi saat garasi menolak BOX. Garasi kini menampilkan Tidak tersedia. npm.cmd run build (tsc dan vite build) keluar 0, peringatan chunk di atas 500 kB. Tidak ada penghambat tersisa pada skenario uji.
- Serah terima 16 — tidak ada izin tambahan dari 15.

**STOP wajib.** Jika belum lulus, dokumentasikan BLOCKED di sini dan indeks. Jika lulus, ikuti prosedur penutupan indeks. Tandai DONE di sini dan indeks, ubah 16 menjadi NEXT di indeks dan header file penerus, isi Masukan lalu berhenti. Jangan mulai 16.
