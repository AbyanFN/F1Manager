# Eksekusi GAME HUD mobile

**BLOCKED — [21 · Simulasi terpadu seluruh HUD](HUD_TASKS/21-integration.md)**  
20/21 DONE · Paket suara lokal lulus uji desktop Windows. Uji HP pada kedua mode Chrome ditunda atas permintaan pengguna.

## Aturan wajib untuk agen

1. **Satu sesi = satu tugas NEXT.** Baca indeks ini dan file NEXT saja. Jangan membaca seluruh folder atau riwayat percakapan. Jika pengguna menunjuk tugas lain, periksa prasyaratnya. Jangan mengerjakan dua fitur dalam satu sesi.
2. **Jangan membuka file yang tidak diperlukan.** Daftar di tugas adalah batas izin, bukan daftar bacaan wajib. Cari simbol dengan pencarian terbatas pada path itu. Baca cuplikan terkecil. Jangan memuat seluruh main.ts, CSS, HTML, dokumen atau direktori. Batasi keluaran log. Gunakan kode HUD yang sudah berfungsi sebelum membuat modul baru.
3. Bila ada ketergantungan, baca hanya catatan serah terima tugas asal yang disebut di tugas aktif atau kolom Masukan. File tambahan harus disebut dengan path tepat, alasan, simbol dan hak baca/edit. Catat sebelum membuka. Izin edit terbatas ke fitur aktif. Jangan memperluas izin berantai. Jika perlu file lain di luar aturan, tulis BLOCKED dan alasannya lalu berhenti.
4. Pertahankan pekerjaan pengguna, desktop dan data game. GAME_HUD_PLAN.html hanya referensi visual. Jangan salin angka simulasi, perhitungan contoh, gambar lintasan, tombol demo atau timer prototipe ke game. Hindari perubahan gameplay, dependensi, publish atau commit.
5. Jalankan build/typecheck yang tersedia, pengujian khusus di tugas dan regresi jalur yang tersentuh. Uji interaksi di game, minimal satu layar HP landscape kecil dan satu lebar, plus desktop bila relevan. Catat lingkungan, ukuran, perintah, langkah dan hasil aktual. Bedakan perangkat fisik, emulasi dan mock. Uji mock saja tidak cukup untuk UI atau suara.
6. Jika ada bug dalam cakupan, perbaiki dan uji ulang **tugas ini saja**. Jika belum bisa diverifikasi, tulis BLOCKED pada indeks dan file aktif, tanpa memajukan tugas. Sisakan hanya satu tugas aktif. Saat dilanjutkan, selesaikan BLOCKED dahulu. Jangan mengklaim bebas bug di luar cakupan uji.
7. Sesudah semua kriteria lolos tanpa bug teramati, lakukan prosedur penutupan di bawah, laporkan singkat, lalu **STOP**. Menulis status NEXT bukan izin mulai tugas berikut.

## Penutupan wajib

- Isi catatan file aktif dengan perubahan, bukti uji, bug dan hasil uji ulang, file yang disentuh, serta serah terima ringkas. Tandai **DONE** di file itu dan baris indeks.
- Di **file penerus** ubah hanya status WAITING menjadi **NEXT** dan kolom Masukan. Catat path, simbol, alasan, izin baca/edit yang perlu diteruskan atau tulis “Tidak ada”. Untuk ketergantungan nonberurutan, sebutkan ID tujuan di serah terima tugas asal dan rujuk di kolom Rujukan indeks. File penerus hanya boleh dibuka untuk langkah administratif ini.
- Perbarui tautan NEXT, jumlah DONE dan status di indeks. Cek ulang hanya baris indeks dan header yang diubah. Semua tugas lain tetap WAITING atau DONE. Jika status tidak selaras, perbaiki dokumentasi berdasarkan bukti, tanpa lanjut ke fitur baru.
- Setelah 21 lolos, tulis SELESAI · 21/21 DONE tanpa NEXT. Bila regresi ditemukan pada 21, tandai 21 BLOCKED, catat ID sumber dan langkah reproduksi. Pada sesi terpisah buka kembali satu tugas sumber untuk perbaikan, lalu kembalikan NEXT ke 21 setelah uji ulang. Jangan menimpa riwayat hasil sebelumnya.

## Antrean

| ID | Fitur | Status | Rujukan |
|---|---|---|---|
| 01 | [Kerangka HUD mobile](HUD_TASKS/01-layout.md) | DONE | — |
| 02 | [Buka dan tutup panel](HUD_TASKS/02-panels.md) | DONE | — |
| 03 | [Menu ringkas balapan](HUD_TASKS/03-menu.md) | DONE | — |
| 04 | [Klasemen ramping](HUD_TASKS/04-standings.md) | DONE | — |
| 05 | [Kecepatan vertikal](HUD_TASKS/05-speed.md) | DONE | — |
| 06 | [Grip dan cuaca](HUD_TASKS/06-grip.md) | DONE | — |
| 07 | [Minimap sentuh](HUD_TASKS/07-minimap.md) | DONE | — |
| 08 | [Dropdown kamera](HUD_TASKS/08-camera.md) | DONE | — |
| 09 | [Zoom dua jari](HUD_TASKS/09-pinch.md) | DONE | — |
| 10 | [Dua kartu dengan dial menyatu](HUD_TASKS/10-cards.md) | DONE | — |
| 11 | [Menu kartu satu baris](HUD_TASKS/11-quick-menu.md) | DONE | — |
| 12 | [Telemetri Data](HUD_TASKS/12-data.md) | DONE | — |
| 13 | [Set dengan indikator sumber daya](HUD_TASKS/13-set.md) | DONE | — |
| 14 | [Taktik dan kondisi duel](HUD_TASKS/14-tactics.md) | DONE | — |
| 15 | [Pit dan pemilihan ban visual](HUD_TASKS/15-pit.md) | DONE | — |
| 16 | [Peringatan di kartu](HUD_TASKS/16-warnings.md) | DONE | [13 · sumber dan ambang Set](HUD_TASKS/13-set.md) |
| 17 | [Prioritas bendera dan start](HUD_TASKS/17-flags.md) | DONE | — |
| 18 | [Replay insiden mini](HUD_TASKS/18-replay.md) | DONE | — |
| 19 | [Team Radio visual dan bip](HUD_TASKS/19-radio.md) | DONE | [16 · sinyal hud-warning](HUD_TASKS/16-warnings.md), [17 · prioritas bendera](HUD_TASKS/17-flags.md) |
| 20 | [Suara engineer dan pembalap](HUD_TASKS/20-voices.md) | DONE | — |
| 21 | [Simulasi terpadu seluruh HUD](HUD_TASKS/21-integration.md) | BLOCKED | [20 · pemulihan suara di Chrome Android mode desktop](HUD_TASKS/20-voices.md) |

## Perintah singkat untuk agen

> Baca GAME_HUD_TASKS.md dan satu file NEXT. Kerjakan hanya tugas itu sesuai batas file. Uji, perbarui indeks dan catatan tugas, tandai penerus NEXT jika lulus, lalu berhenti. Jangan lanjut otomatis.
