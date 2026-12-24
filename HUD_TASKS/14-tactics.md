# 14 · Taktik dan kondisi duel

**Status: DONE**  
**Masukan:** 13 DONE. Tidak ada izin tambahan. Pertahankan pemisahan panel Set dan Taktik.  
**Prasyarat:** 01–13 DONE di indeks.  
**Indeks:** [GAME_HUD_TASKS.md](../GAME_HUD_TASKS.md)

> **PENTING — jangan buka file yang tidak diperlukan.** Ikuti aturan indeks. Satu tugas per sesi. Jika bukan NEXT atau sesi perbaikan yang ditunjuk, jangan mulai.

## Batas file

- **Boleh baca/edit** — index.html, src/style.css, src/main.ts. Hanya bagian tugas ini. Indeks dan file tugas aktif boleh diperbarui.
- **Cari terbatas** — tac-card, atk-seg, requestTeamSwap, tacticsMenu, duelBadge, syncUI bagian TAC.
- **Kondisional** — 04, 10–11 untuk interval, kartu dan tab. src/types.ts hanya tipe mode taktik bila perlu.
- **Kondisional umum** — GAME_HUD_PLAN.html hanya baca potongan referensi visual terkait jika spesifikasi belum cukup. package.json hanya baca bagian scripts bila perintah uji belum diketahui. Boleh menjalankan toolchain proyek tanpa menelusuri file dependensi. Jika ada uji HUD yang diketahui, catat path spesifik dan alasan sebelum membaca atau mengubah uji fitur ini. File baru dari tugas terdahulu hanya jika tercatat di Masukan atau serah terima untuk ID ini. [15](./15-pit.md) hanya untuk status dan Masukan setelah lulus.
- **Dilarang** — semua file lain. Termasuk dokumen desain umum, log lama, task lain tanpa rujukan, database, konten HQ/karier, fisika, AI balapan, .env, .git, dist dan node_modules. Jangan pindai proyek secara global. Jangan mengubah prototipe atau fitur lain.

## Hasil yang diminta

Tampilkan aksi aktual dari mode mobil di kartu, terpisah dari izin Defend ON/OFF. Di Taktik tampilkan selisih depan/belakang, salip LOW/MED/HIGH, perisai ON/OFF, kerb ATTACK/AVOID, rekan HOLD/FREE, SWAP dengan status dan konfirmasi. Ikon, label pendek dan tahan untuk arti. Hormati batas SWAP dan larangan menyalip dari game.

## Uji penerimaan

Uji Defend ON saat tidak sedang bertahan, duel nyata, P1/P22, SC, dua mobil, swap terlalu jauh, batal dan konfirmasi. Menahan ikon tidak mengirim perintah. Perubahan tetap terlihat saat buka ulang.

## Catatan eksekusi wajib

- Tanggal dan lingkungan — 19 Desember 2026, Windows PowerShell, Node 22.17.0, Vite 6.4.6, Chrome 159 headless profil terpisah. Emulasi sentuh landscape 640×360, 844×390, 932×430 dan desktop 1366×768. Tanpa HP fisik.
- Path kondisional, simbol, alasan dan hak akses — hanya baca package.json (scripts, build/dev), HUD_TASKS/04-standings.md, HUD_TASKS/10-cards.md dan HUD_TASKS/11-quick-menu.md (Serah terima untuk interval, kartu dan tab), GAME_HUD_PLAN.html (duelBadge, tacticsMenu untuk referensi visual). Baca/edit hanya bagian TAC dan indikator kartu di tiga file yang diizinkan.
- Perubahan — index.html (interval dan bantuan dua panel), src/style.css (indikator aksi dan tombol Taktik responsif), src/main.ts (syncUI membaca mode aktual, interval, batas bendera, bantuan tahan dan konfirmasi requestTeamSwap dengan ambang lama 4,5 dtk). Dokumentasi di file ini, GAME_HUD_TASKS.md dan header HUD_TASKS/15-pit.md.
- Perintah — npm.cmd run build (tsc dan Vite) lulus setelah perbaikan, hanya peringatan ukuran chunk >500 kB. npm.cmd run dev -- --host 127.0.0.1 --port 5195 --strictPort dan node via stdin untuk Chrome DevTools Protocol. Server awal 5194 tidak terjangkau lintas sandbox. Server dan Chrome uji sudah dihentikan.
- Uji game — akses QA sementara di memori browser, simulasi FP dan kualifikasi ke Race, reset start, bandingkan sceneCtrl.getAIStatus dengan kartu. Di 844×390 saat GREEN, VER P10 FOLLOW dengan Defend ON, NOR P15 ATTACK dengan BOT 0,21 dtk di depan dan OCO 0,33 dtk di belakang. SC dari QA menampilkan SC pada kedua kartu, ketukan LOW dan SWAP terkunci, HIGH tetap. Di 640×360 dan 932×430, ketuk dua kartu, LOW/MED/HIGH, Defend, kerb dan rekan, pindah Set lalu Taktik. Nilai tetap per mobil. Tahan Defend dan SWAP 650 ms hanya menampilkan arti. Desktop TAC mempertahankan label lama.
- Kasus terkontrol di game — posisi sementara P1/P22 menampilkan — di sisi kosong. Selisih 5 dtk memberi TOO FAR tanpa dialog. Pada 0,40 dtk dialog menyebut VER dan NOR. Batal tidak mengirim order. Konfirmasi memanggil evaluasi game, tidak ada swap yang diterima dalam percobaan. Uji tambahan memakai swapYieldTo sementara saat jeda menghasilkan YIELDING/PASSING dan ketuk ulang membatalkan. Tidak menguji pertukaran posisi sampai selesai di lintasan.
- Bug dan uji ulang — panel kecil awalnya perlu gulir, kini tinggi isi 88/88 px di 640×360 dan 146/146 px di 932×430. Teks bantuan sempat tersisa setelah dilepas. Selektor .tac-help.hidden diperbaiki, uji ulang display none dan desktop tanpa sisa bantuan. Tidak ada penghambat tersisa pada uji penerimaan.
- Serah terima 15 — tidak ada izin tambahan. Pertahankan pemisahan panel Taktik dari Pit.

**STOP wajib.** Jika belum lulus, dokumentasikan BLOCKED di sini dan indeks. Jika lulus, ikuti prosedur penutupan indeks. Tandai DONE di sini dan indeks, ubah 15 menjadi NEXT di indeks dan header file penerus, isi Masukan lalu berhenti. Jangan mulai 15.
