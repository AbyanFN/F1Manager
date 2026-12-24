# 03 · Layar awal dan masuk

**Status — DONE**

Hubungkan layar awal, masuk lokal dan lanjutkan karier. Pakai perilaku akun yang sudah tersedia. Jangan simpan sandi atau membuat layanan akun.

## Batas file

- Baca — `career-preview/menu.js` (login, signin, openDemo), `career-preview/layout.html`.
- Edit — `index.html`, `src/ui/gameMenu.ts` (renderNewCareerBar), `src/style.css`.
- Masukan — 02 · R `src/ui/gameMenu.ts` (`renderNewCareerBar`, `bindStaticListeners`) dan `src/style.css` (aturan mobile hub) untuk menempatkan info profil lokal & tombol buka ulang layar awal tanpa merusak dock mobile; R `career-preview/menu.js` (`login`, `signin`, `guest`, `openDemo`) dan `career-preview/layout.html` sebagai acuan perilaku akun lokal.
- File tambahan — `src/main.ts` (import & panggil `initStartGate`) | menghubungkan gerbang awal ke boot game | RW; `career-preview/build.mjs` (`options`/`define`) | isi `import.meta.url` valid agar bundle demo `GameMenu.html` tidak gagal `URL` dan bisa diuji langsung ke hub | RW; `src/sim/careerState.ts` (`CAREER_SAVE_KEY_V2`) | hanya baca kunci penyimpanan untuk petunjuk karier tersimpan, tidak menulis | R
- File baru — `src/ui/startGate.ts` | `initStartGate`, profil lokal tanpa sandi (`f1manager2026.account.v1`), alur login/signin/tamu/demo | 04+ (layar awal) | RW; `career-preview/login-844.png`, `career-preview/login-568.png` | bukti visual task 03 | referensi | R

## Uji dan penutupan

Kembali dari sign in, buka ulang karier lama dan cek data tidak direset. Akses demo GameMenu tetap langsung ke hub.

- Hasil — Layar awal overlay penuh bergaya preview (logo, judul italic, panel kiri, nomor 26 + mobil SVG, footer) tampil di atas hub; `#app-shell` inert selama gerbang terbuka. Landing menampilkan petunjuk karier tersimpan dari `f1manager2026.career.v2` (baca saja) dan profil lokal, tombol utama "Lanjutkan karier"/"Masuk ke paddock", "Masuk dengan profil", "Lanjut sebagai tamu". Sign in lokal: nama pengguna wajib (non-spasi), maks 28 karakter, error inline, tanpa input/sandi; hanya menyimpan `{name, guest}` di `f1manager2026.account.v1`. Kembali (tombol footer atau Escape) dari sign in ke landing; "Lanjut sebagai tamu" memakai profil Tamu; tombol "Layar awal · Profil <nama>" di bar Home (`renderNewCareerBar`) membuka ulang gerbang lewat delegasi `[data-open-start]`. Bypass otomatis saat `.mobile-preview` atau iframe ber-`launch`; build preview `import.meta` diberi URL valid agar `GameMenu.html` tidak lagi gagal `new URL`. Uji headless Chrome profil sementara: 844×390 dan 568×320 touch lulus 43/43 cek per profil, desktop 1280×800 mouse lulus 43/43. Skenario: seed karier lama (ronde 6, 20 Apr 2026, saldo besar) → reload → sign in kosong/spasi ditolak → nama "Racer26" masuk hub dengan label profil diperbarui → buka ulang gerbang dari hub → sign in → Kembali → Lanjutkan karier; data karier (ronde, tanggal, saldo, tim) tidak berubah/reset dan tampil di hub (ROUND 06 / 24, saldo sama); reload, prefill nama, tamu, serta data tetap. Regresi hub mobile task 02 844×390 touch lulus 49/49; desktop 1280×800 tidak berubah. GameMenu.html demo (844×390 & 568×320) langsung membuka hub tanpa gerbang dan tanpa error runtime; CareerPreview.html hasil build valid. `tsc --noEmit` dan `node career-preview/build.mjs` lulus. Catatan: boot game yang sudah ada dapat menormalkan saldo sekali saat seed buatan; baseline pasca-boot dipakai dan alur gerbang tidak mengubah data. [Bukti 844](career-preview/login-844.png) · [568](career-preview/login-568.png).
- Serah terima — 04 · `index.html` (#start-gate, #app-shell) R; `src/ui/startGate.ts` (`initStartGate`, `getLocalProfileName`, `ACCOUNT_KEY`) RW; `src/style.css` (#start-gate, .sg-*) RW; `src/ui/gameMenu.ts` (`renderNewCareerBar`, delegasi `[data-open-start]`) RW untuk menambah langkah mode di wizard; `src/main.ts` (`initStartGate`) R; `career-preview/build.mjs` (`import.meta` define) R.
- Tambahkan hasil ke [GAME_MENU.md](../GAME_MENU.md). Ikuti penutupan di [indeks](../GAME_MENU_TASKS.md). Lanjut otomatis ke [04](04-mode.md). Kerjakan langsung tanpa menunggu instruksi.
