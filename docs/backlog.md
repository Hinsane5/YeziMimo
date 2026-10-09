# Backlog YeziMimo

Urutan B0 adalah MVP. Nomor menunjukkan urutan dan dependensi, bukan status. Kriteria produk ada di [PRD](prd.md#kriteria-sukses-mvp); detail perilaku ada di [features](features.md).

| ID | Pekerjaan | Hasil yang dapat diperiksa | Dependensi | Plan |
| --- | --- | --- | --- | --- |
| B0.0 | Fondasi Next.js, TypeScript, Tailwind, lint/typecheck, `.env.example` | App lokal terbuka; perintah validasi berjalan tanpa kredensial | — | 01 |
| B0.1 | Supabase Auth dan proteksi halaman | Pengguna bisa masuk/keluar; halaman privat memerlukan sesi | B0.0 | 01 |
| B0.2 | Skema rapat/jobs, RLS, dan daftar/detail rapat | Pemilik membuat/melihat/menghapus rapat; pengguna lain ditolak | B0.1 | 01 |
| B0.3 | Rekam mikrofon dan pilih file | Rekaman bisa diputar sebelum unggah; izin mikrofon ditangani | B0.0 | 02 |
| B0.4 | Unggah audio private dan validasi | MP3/M4A/WAV/WebM ≤25 MB tersimpan; format/ukuran salah ditolak | B0.2, B0.3 | 02 |
| B0.5 | Worker, job, dan transkripsi | Job diproses, status bertahan setelah refresh, transkrip tersimpan | B0.4 | 02 |
| B0.6 | Pembuatan draf notulen | Ringkasan, keputusan, tugas, dan bukti transkrip tersimpan; nilai tak diketahui kosong | B0.5 | 02 |
| B0.7 | Edit dan ekspor | Revisi bertahan setelah refresh; unduhan Markdown/teks benar | B0.6 | 03 |
| B0.8 | Kegagalan, retry, dan penghapusan tuntas | Job gagal bisa dicoba ulang; penghapusan membersihkan data/file | B0.5–B0.7 | 03 |
| B0.9 | Verifikasi penerimaan dengan layanan sungguhan | S01–S06 dinilai dengan contoh audio dan hasil dicatat | B0.0–B0.8, kredensial layanan | Manual |

## Setelah MVP

| ID | Pekerjaan | Syarat masuk |
| --- | --- | --- |
| B1.0 | Label pembicara otomatis | MVP stabil dan contoh rapat multi pembicara tersedia |
| B1.1 | Audio >25 MB melalui kompresi/pemecahan | Kebutuhan durasi panjang terbukti |
| B1.2 | Pencarian rapat dan ekspor PDF/DOCX | Pengguna membutuhkan arsip lebih besar |
| B1.3 | Transkripsi langsung | Kebutuhan realtime tervalidasi |
| B1.4 | Rapat di dalam aplikasi | Diputuskan sebagai produk baru dengan ruang lingkup panggilan suara/video |
