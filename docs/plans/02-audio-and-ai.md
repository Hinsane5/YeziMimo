# Plan: Audio dan pemrosesan AI (B0.3–B0.6)

## Overview

Jalankan setelah plan `01-foundation.md` selesai dan tergabung. Gunakan keputusan pada `docs/architecture.md` dan kebutuhan pada `docs/features.md`. Semua pemrosesan audio/AI dilakukan di server atau worker; jangan mengekspos API key ke browser. Integrasi nyata memerlukan kredensial Supabase dan OpenAI, tetapi validasi statis harus tetap bisa berjalan tanpa kredensial.

## Validation Commands

- `npm run lint`
- `npm run typecheck`

### Task 1: B0.3 — Rekam mikrofon dan pilih file

- [ ] Tambahkan UI izin mikrofon, mulai/berhenti rekaman, durasi, dan pemutaran hasil sebelum unggah.
- [ ] Pilih MIME rekaman memakai `MediaRecorder.isTypeSupported()` dan tangani browser tanpa dukungan/izin.
- [ ] Tambahkan pemilih file MP3, M4A, WAV, WebM dengan pesan untuk format atau ukuran yang salah.
- [ ] Pastikan UI menyampaikan bahwa peserta rapat perlu menyetujui perekaman.

### Task 2: B0.4 — Unggah audio private

- [ ] Buat alur unggah ke bucket private di jalur pemilik/rapat, menggunakan resumable upload saat sesuai.
- [ ] Verifikasi sesi, kepemilikan rapat, format, dan batas 25 MB di server sebelum membuat job.
- [ ] Simpan metadata audio dan tampilkan progres/hasil unggah; jangan membuat job sebelum file tersedia.
- [ ] Tangani unggahan terputus dan cegah file yatim atau job ganda bila aksi diulang.

### Task 3: B0.5 — Worker dan transkripsi

- [ ] Implementasikan worker Node terpisah dan mekanisme klaim job atomik dengan lease, jumlah percobaan, dan idempotensi.
- [ ] Ambil audio dari private Storage dengan kredensial server, kirim ke OpenAI File Transcription API, dan simpan `raw_transcript` serta status.
- [ ] Tampilkan status `queued`, `transcribing`, `summarizing`, `ready`, dan `failed` yang tetap benar setelah refresh.
- [ ] Simpan kegagalan secara aman; kegagalan transkripsi tidak menghapus audio, dan worker dapat melanjutkan setelah restart.
- [ ] Dokumentasikan cara menjalankan worker lokal dan proses worker terpisah saat deployment.

### Task 4: B0.6 — Draf notulen terstruktur

- [ ] Definisikan skema hasil berisi `summary`, `decisions[]`, dan `action_items[]` dengan `evidence_text`; `owner`/`due_date` kosong jika tidak disebut.
- [ ] Buat draf dengan Responses API dan Structured Outputs dari transkrip yang tersedia.
- [ ] Pastikan ringkasan gagal tidak menghapus transkrip; tampilkan status gagal dan jalur percobaan ulang.
- [ ] Tampilkan label draf serta bukti transkrip untuk keputusan dan tindak lanjut.
- [ ] Perbarui `docs/architecture.md` jika skema data atau alur implementasi berubah.
