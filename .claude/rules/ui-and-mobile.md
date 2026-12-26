---
paths:
  - "src/ui/**"
  - "src/style.css"
  - "index.html"
  - "src/main.ts"
---

# Rules: UI, Game Menu & Mobile-First HUD

- **Wajib cek `docs/CODE_MAP.md` & `Grep` dulu:** Jangan membaca utuh `src/ui/gameMenu.ts` (6.804 baris), `src/main.ts` (5.956 baris), atau `src/style.css` (8.642 baris). Gunakan `Read` dengan `offset` + `limit <= 200` atau delegasikan ke subagent `monolith-scout`.
- **Target viewport mobile-first:** Pastikan tampilan rapi di portrait `360×800` dan landscape mobile `568×320`–`915×412` (tanpa horizontal overflow, tap target nyaman).
- **DOM IDs `index.html`:** Jaga keutuhan 386 DOM ID yang direferensikan `src/main.ts`; jangan menghapus/mengganti ID tanpa mengecek seluruh referensinya via `Grep`.
- **Pola listener di `src/ui/gameMenu.ts`:** Tempatkan event listener dinamis di `attachDynamicListeners(contentEl)` dengan pola `otNotice` + `save()` + `render()`. Gunakan resolver Dual Naming (`driverDisplayName`, `sponsorDisplayName`, dsb.) untuk mendukung mode `REAL` / `PARODY` / custom overrides.
- **Performa mobile:** Jangan menambahkan `backdrop-filter: blur` baru pada mobile HUD. Jangan memakai gambar eksternal, CDN, atau font eksternal — gunakan inline SVG/CSS ringan.
- **Verifikasi:** `npx tsc --noEmit` dan `npm run build` wajib exit 0. Jika menyentuh alur career/save/FastSim, jalankan juga `npm run check:career`.
