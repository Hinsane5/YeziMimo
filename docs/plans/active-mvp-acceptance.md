# Plan aktif: penerimaan MVP (B0.9)

## Tujuan dan batas

Nilai S01–S06 dengan aplikasi, Supabase, OpenAI, worker, dan tiga rekaman Bahasa Indonesia yang penggunaannya diizinkan. Ikuti [prosedur dan lembar hasil](../manual-acceptance.md). Hasil penerimaan produk masih **BELUM DINILAI**; plan ini tidak menyatakan integrasi atau kualitas sudah lulus.

**Pembaruan 2026-10-13:** pelaksanaan penerimaan **TERHALANG**. [Audit kesiapan](b09-readiness.md) belum dapat membuktikan proyek Supabase uji beserta migrasi dan dua akun, kredensial layanan lengkap, atau tiga rekaman berizin dengan acuan manual. Seluruh S01–S06 tercatat `TERHALANG` sebagai status pengujian pada lembar hasil; tidak satu pun dinilai lulus/gagal. Checkbox tetap terbuka dan plan berikutnya belum aktif.

## Temuan tes database lokal: B0.7 dan B0.8

Tes RPC pada PostgreSQL lokal sekali pakai (tanpa data rapat nyata atau layanan eksternal) menjalankan 82 tes: 80 lulus dan 2 gagal pada 2026-10-13. Ini bukan hasil penerimaan S01–S06. Sesuai aturan temuan B0.9, ID asal berikut ditambahkan ke plan aktif sebelum perbaikan didelegasikan:

- [x] **B0.7 — RPC edit:** `save_meeting_edits` memakai `pg_catalog.jsonb_object_length(jsonb)`, yang tidak ada di PostgreSQL 17. Validasi jumlah kunci diperbaiki untuk instalasi baru dan lewat migrasi lanjutan bagi proyek yang sudah ada. Bukti: commit `2ff916d`, `97dbd08`; tes PostgreSQL 17 disposable dengan sepuluh migrasi lulus 82/82 pada 2026-10-13, termasuk edit owner-scoped dan pemisahan transkrip mentah/revisi. Worker juga menguji penolakan kunci ekstra pada tiga tingkat JSONB; lint dan typecheck lulus.
- [ ] **B0.8 — tes retry:** tes integrasi mengharapkan retry berulang berhasil, tetapi query kedua dijalankan melalui sesi `psql` baru tanpa klaim pemilik. Tentukan apakah kegagalan ada pada tes atau RPC, lalu perbaiki hanya penyebab yang terbukti. Bukti penerimaan: retry berulang oleh pemilik mengembalikan sukses tanpa job aktif ganda, pemilik lain tetap ditolak, dan tes RPC database disposable lulus.

Perbaikan ini tidak menutup gerbang B0.9. Setelah digabung, jalankan ulang tes database dan catat hasilnya; S01–S06 tetap membutuhkan proyek Supabase, worker, OpenAI, dan rekaman berizin.

Koordinator Orca bertanggung jawab atas urutan, bukti, dan keputusan. Pekerja dapat menyiapkan lingkungan uji, memeriksa isolasi akses, menghitung WER, atau meninjau dukungan notulen sebagai tugas terpisah setelah data dan akses tersedia. Satu pekerja hanya menerima satu cakupan tugas dan kepemilikan file yang jelas. Jangan menyalin audio/transkrip nyata, token, atau rahasia ke prompt, log, Git, fixture, atau laporan publik.

## Gerbang awal

- [ ] Catat commit yang diuji, lingkungan, tanggal, reviewer, dan lokasi bukti privat. Pastikan proyek Supabase uji, migrasi, dua akun uji, kredensial OpenAI, serta web dan worker siap; jangan tulis nilai rahasia dalam dokumen.
- [ ] Pastikan izin penggunaan tiga rekaman dan transkrip acuan manual tersedia sesuai `docs/manual-acceptance.md`. Jika akses, izin, atau layanan belum tersedia, catat `TERHALANG` beserta alasannya; jangan membuat hasil uji palsu.

## Pengujian dan pencatatan

- [ ] Jalankan S01–S06 sesuai prosedur, termasuk WER pada rekaman bersih 5–15 menit, tiga jenis audio, pemeriksaan kutipan notulen, isolasi dua akun, kegagalan/retry, dan persistensi edit.
- [ ] Isi status `LULUS`, `GAGAL`, atau `TERHALANG` untuk setiap kriteria di `docs/manual-acceptance.md`, dengan tanggal/reviewer, ringkasan hasil, dan referensi bukti privat. Catat metrik WER dan temuan tanpa memuat audio atau transkrip ke repo.
- [ ] Untuk setiap kegagalan, tulis reproduksi dan ID backlog asal. Jika perlu perbaikan kode, tambahkan ID tersebut ke plan aktif sebelum dispatch pekerja, lalu ulangi kriteria terdampak setelah perbaikan.
- [ ] Koordinator memeriksa bukti hasil pekerja, menjalankan validasi relevan, dan melaporkan kriteria yang lulus, gagal, atau terhalang. B0.9 hanya dinyatakan telah **dinilai** bila seluruh S01–S06 benar-benar diuji dengan hasil berbukti `LULUS` atau `GAGAL`; `TERHALANG` berarti penilaian masih menunggu. Penilaian tidak otomatis berarti semuanya lulus.

## Gerbang ke plan berikutnya

Plan B1.5–B1.12 boleh diaktifkan hanya setelah seluruh S01–S06 benar-benar diuji dan hasil B0.9 dicatat tanpa status `TERHALANG`. Bila ada hasil `GAGAL`, koordinator mencatat rencana penyelesaiannya; jangan membuka pemrosesan data kesehatan nyata atau mengklaim MVP lulus. Persetujuan domain dan pilot tetap mengikuti gerbang B1.5 serta B1.12.
