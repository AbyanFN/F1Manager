---
name: start-task
description: Mulai 1 task NEXT (mis. V4-03b atau V3-XX) secara hemat konteks tanpa membaca penuh file task atau file monolit.
argument-hint: "[task-id opsional, mis. V4-03b]"
---

Jalankan protokol persiapan task hemat token:

1. Tentukan target task ID dari `$ARGUMENTS`. Jika kosong, baca **hanya baris 1–60** `AGENT_TASK_V4_POLISH_AND_IMMERSION.md` untuk menemukan task berstatus `NEXT` di Tabel Master.
   - Jika ID diawali `V3-`, gunakan `AGENT_TASK_V3_OFFTRACK_REALISM.md`.
2. Gunakan `Grep` untuk mencari nomor baris heading `### \`<TASK-ID>\`` pada file task tersebut.
3. `Read` **hanya** kartu spesifikasi task tersebut (~35–55 baris). **Dilarang membaca seluruh file task.**
4. Jika task menyentuh pit lane, animasi pit stop, Safety Car, garage bay 3D, atau `*Track.ts`, baca bagian relevan dari `TRACK_PIT_STANDARDS.md`.
5. Cek bagian file yang relevan di `docs/CODE_MAP.md`. Jika perlu melacak simbol atau call site di file monolit (`main.ts`, `gameMenu.ts`, `careerState.ts`, `raceScene.ts`, `style.css`), delegasikan ke subagent **`monolith-scout`**.
6. Sajikan ringkasan singkat sebelum mulai mengedit:
   - **Task ID & Tujuan**
   - **Whitelist File** yang akan dibaca/diubah + `Upstream Notes`
   - **Rencana Perubahan** (3–6 poin presisi)
   - **Rencana Verifikasi** (perintah cek yang tepat)
   Minta konfirmasi user sebelum mengedit jika perubahan berisiko tinggi atau menyentuh file monolit.
