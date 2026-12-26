---
name: log-handoff
description: Tutup task dengan 4 langkah handoff wajib (Tabel Master, Completion Log, CHANGELOG.md, dan opsional DEV_LOG.md) tanpa membaca penuh file log panjang.
---

Lakukan 4 langkah penutup wajib dari `AGENT_TASK_V4_POLISH_AND_IMMERSION.md` §0 (jangan membaca penuh file log):

1. **Tabel Master:** `Read` hanya `L1–L60` file task terkait (`AGENT_TASK_V4_POLISH_AND_IMMERSION.md` atau `V3`). Ubah status task yang selesai menjadi `DONE` (sertakan tanggal & ringkasan 1 baris hasil verifikasi) dan tandai task berikutnya sebagai `NEXT`.
2. **`Completion Log` & `Upstream Notes`:** `Grep` heading `### \`<TASK-ID>\`` dan isi bagian `Completion Log`-nya. Bila menambah simbol/API baru yang berdampak ke task hilir, tambahkan `Upstream Notes` (path file + simbol API) di kartu `V4-XX` terkait saja.
3. **`CHANGELOG.md`:** `Read` **hanya `L1–L25`** lalu sisipkan **2–4 baris ringkas** di paling atas.
4. **`DEV_LOG.md` (opsional, untuk perubahan arsitektur / sirkuit / standar):** `Read` **hanya `L1–L15`** lalu sisipkan 1 paragraf ringkas bertanggal di paling atas.
5. Setelah keempat langkah selesai, **berhenti total** dan ingatkan user untuk menjalankan `/clear` sebelum memulai task berikutnya.
