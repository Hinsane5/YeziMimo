# Plan: Tinjauan dan penyelesaian MVP (B0.7–B0.8)

## Overview

Jalankan setelah plan `02-audio-and-ai.md` selesai dan tergabung. Plan ini menyelesaikan pengeditan, ekspor, retry, dan penghapusan. Verifikasi penerimaan B0.9 tetap dilakukan manual dengan kredensial dan contoh rekaman sungguhan; jangan mengklaim S01–S06 telah lulus hanya karena validasi statis berhasil.

## Validation Commands

- `npm run lint`
- `npm run typecheck`

### Task 1: B0.7 — Edit transkrip dan notulen

- [ ] Sediakan editor untuk transkrip dan field notulen; simpan revisi dengan pemeriksaan kepemilikan.
- [ ] Pertahankan `raw_transcript` terpisah dari `edited_transcript`.
- [ ] Jika transkrip berubah setelah notulen dibuat, tandai draf perlu dibuat ulang dan jangan menimpa edit notulen secara otomatis.
- [ ] Buat ekspor Markdown dan teks UTF-8 dengan judul, tanggal, ringkasan, keputusan, serta tindak lanjut.
- [ ] Pastikan tampilan setelah refresh menggunakan data yang telah disimpan.

### Task 2: B0.8 — Retry dan penghapusan lengkap

- [ ] Buat aksi coba lagi untuk job gagal dengan pemeriksaan sesi/kepemilikan dan pencegahan job ganda.
- [ ] Tampilkan pesan yang dapat dipahami untuk format salah, mikrofon ditolak, jaringan putus, dan provider gagal.
- [ ] Hapus rapat, jobs, hasil, dan audio private secara tuntas; tangani kegagalan parsial agar bisa dipulihkan.
- [ ] Pastikan API tidak membocorkan detail internal atau rahasia melalui pesan kesalahan.

### Task 3: Dokumentasi operasional

- [ ] Perbarui README dengan langkah setup, migrasi, menjalankan web dan worker, serta variabel lingkungan yang benar.
- [ ] Tulis langkah verifikasi manual untuk S01–S06, termasuk kebutuhan tiga rekaman berizin dan cara mencatat hasil WER/kesesuaian notulen.
- [ ] Catat secara eksplisit integrasi yang belum dapat diverifikasi tanpa kredensial atau contoh audio; jangan menandai B0.9 selesai tanpa bukti.
