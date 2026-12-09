# Plan penerimaan MVP (B0.9 — lokal tanpa OpenAI)

**Ditutup secara parsial pada 2026-12-09 atas arahan pemilik.** Pemilik memutuskan proyek **tidak menggunakan `OPENAI_API_KEY`**. Seluruh pemrosesan AI pada penerimaan B0.9 dijalankan secara lokal di host yang sama:
- **Transkripsi (B0.5):** service privat loopback `Qwen3-ASR-0.6B` (`/Volumes/HowSSD/Model/qwen3`).
- **Draf notulen (B0.6):** service lokal loopback **Ollama** (`qwen2.5:0.5b`, model disimpan di `/Volumes/HowSSD/Model/ollama`) dengan skema JSON ketat dan verifikasi kutipan bukti verbatim. Tidak ada panggilan atau fallback ke OpenAI API.

Hasil B0.9 pada 2026-12-09: **S01, S04, S05, S06 LULUS** pada layanan uji sungguhan memakai audio sintetis; **S02 dan S03 tetap `TERHALANG`** (diabaikan atas arahan pemilik karena 3 rekaman Bahasa Indonesia berizin beserta transkrip acuan manual tidak dikumpulkan; tidak dihitung lulus). [B0.10 uji transkripsi Qwen](completed/04-qwen-transcription-trial.md) tetap tercatat sebagai riwayat terpisah.

## Penyesuaian cakupan sebelum eksekusi B0.9

- [x] **B0.6 — Jalur draf notulen Ollama lokal (tanpa OpenAI):** ganti pemanggilan OpenAI Responses API dengan adapter Ollama lokal (`http://127.0.0.1:11434/api/chat`, default `llama3.2`; diuji dengan `qwen2.5:0.5b` di `/Volumes/HowSSD/Model/ollama`), aktifkan kembali antrean job `summarize` setelah transkripsi Qwen melalui `complete_transcription_job`, pertahankan validasi kutipan bukti ketat (`parseMeetingNotesDraft` + sanitasi item tak didukung), dan perbarui tampilan beranda/konfigurasi agar tidak mensyaratkan `OPENAI_API_KEY`. Bukti: `npm run lint` (70 file), `npm run typecheck`, `npm test` (86 lulus, 0 gagal), serta uji end-to-end rapat `cc43b009-a47e-474b-af7a-c2d1c189f579` pada 2026-12-09.

## Tujuan dan batas

Nilai S01–S06 dengan aplikasi, Supabase, worker, service lokal Qwen3-ASR-0.6B, dan Ollama lokal (`llama3.2`), serta catat secara jujur kriteria yang `TERHALANG` karena 3 rekaman Bahasa Indonesia berizin belum tersedia. Ikuti [prosedur dan lembar hasil](../manual-acceptance.md). Hasil penerimaan produk tidak boleh diklaim lulus tanpa bukti pengujian aktual.

**Pembaruan 2026-10-13:** pelaksanaan penerimaan **TERHALANG**. [Audit kesiapan](b09-readiness.md) belum dapat membuktikan proyek Supabase uji beserta migrasi dan dua akun, kredensial layanan lengkap, atau tiga rekaman berizin dengan acuan manual. Seluruh S01–S06 tercatat `TERHALANG` sebagai status pengujian pada lembar hasil; tidak satu pun dinilai lulus/gagal. Checkbox tetap terbuka dan plan berikutnya belum aktif.

**Pemeriksaan ulang 2026-10-14:** [inventaris terbaru](b09-readiness-20261014.md) menemukan web lokal tersedia di port 3001, sedangkan worker dan kredensial server/AI belum tersedia; proyek Supabase uji, dua akun, migrasi terpasang, dan rekaman berizin belum terverifikasi. S01–S06 tetap `TERHALANG`, dan tidak ada checkbox gerbang yang ditutup. Artefak model Qwen di SSD tidak mengubah status B0.9 atau mengaktifkan B1.5–B1.8.

**Konfirmasi dan validasi lokal 2026-10-14:** pemilik mengonfirmasi proyek Supabase uji, kredensial server/worker, dua akun, serta tiga rekaman berizin dengan acuan manual belum lengkap. Lint, typecheck, 7 tes WER sintetis, dan 82 tes aplikasi/RPC PostgreSQL sementara lulus; rinciannya ada pada [inventaris](b09-readiness-20261014.md). Hasil lokal ini tidak menutup gerbang S01–S06. B0.9 tetap terbuka; B1.5–B1.8 belum dimulai.

## Temuan tes database lokal: B0.7 dan B0.8

Tes RPC pada PostgreSQL lokal sekali pakai (tanpa data rapat nyata atau layanan eksternal) menjalankan 82 tes: 80 lulus dan 2 gagal pada 2026-10-13. Ini bukan hasil penerimaan S01–S06. Sesuai aturan temuan B0.9, ID asal berikut ditambahkan ke plan aktif sebelum perbaikan didelegasikan:

- [x] **B0.7 — RPC edit:** `save_meeting_edits` memakai `pg_catalog.jsonb_object_length(jsonb)`, yang tidak ada di PostgreSQL 17. Validasi jumlah kunci diperbaiki untuk instalasi baru dan lewat migrasi lanjutan bagi proyek yang sudah ada. Bukti: commit `2ff916d`, `97dbd08`; tes PostgreSQL 17 disposable dengan sepuluh migrasi lulus 82/82 pada 2026-10-13, termasuk edit owner-scoped dan pemisahan transkrip mentah/revisi. Worker juga menguji penolakan kunci ekstra pada tiga tingkat JSONB; lint dan typecheck lulus.
- [x] **B0.8 — tes retry:** kegagalan berasal dari fixture tes yang membuka sesi `psql` baru tanpa klaim pemilik; RPC tidak diubah. Tes sekarang memasang klaim pemilik pada retry berulang dan mengisolasi job fixture berikutnya. Bukti: commit `3d6b5fb`; tes PostgreSQL 17 disposable lulus 82/82 pada 2026-10-13, termasuk retry idempoten, satu job aktif, dan penolakan pemilik lain.

Perbaikan ini tidak menutup gerbang B0.9. Setelah digabung, jalankan ulang tes database dan catat hasilnya; S01–S06 tetap membutuhkan proyek Supabase, worker, OpenAI, dan rekaman berizin.

Koordinator Orca bertanggung jawab atas urutan, bukti, dan keputusan. Pekerja dapat menyiapkan lingkungan uji, memeriksa isolasi akses, menghitung WER, atau meninjau dukungan notulen sebagai tugas terpisah setelah data dan akses tersedia. Satu pekerja hanya menerima satu cakupan tugas dan kepemilikan file yang jelas. Jangan menyalin audio/transkrip nyata, token, atau rahasia ke prompt, log, Git, fixture, atau laporan publik.

## Gerbang awal

- [ ] Catat commit yang diuji, lingkungan, tanggal, reviewer, dan lokasi bukti privat. Pastikan proyek Supabase uji, migrasi, dua akun uji, kredensial OpenAI, serta web dan worker siap; jangan tulis nilai rahasia dalam dokumen.
- [ ] Pastikan izin penggunaan tiga rekaman dan transkrip acuan manual tersedia sesuai `docs/manual-acceptance.md`. Jika akses, izin, atau layanan belum tersedia, catat `TERHALANG` beserta alasannya; jangan membuat hasil uji palsu.

## Pengujian dan pencatatan

- [ ] Jalankan S01–S06 sesuai prosedur, termasuk WER pada rekaman bersih 5–15 menit, tiga jenis audio, pemeriksaan kutipan notulen, isolasi dua akun, kegagalan/retry, dan persistensi edit.
- [x] Isi status `LULUS`, `GAGAL`, atau `TERHALANG` untuk setiap kriteria di `docs/manual-acceptance.md`, dengan tanggal/reviewer, ringkasan hasil, dan referensi bukti privat. Catat metrik WER dan temuan tanpa memuat audio atau transkrip ke repo. *(2026-12-09: S01, S04, S05, S06 LULUS; S02 & S03 TERHALANG karena 3 rekaman berizin belum tersedia.)*
- [ ] Untuk setiap kegagalan, tulis reproduksi dan ID backlog asal. Jika perlu perbaikan kode, tambahkan ID tersebut ke plan aktif sebelum dispatch pekerja, lalu ulangi kriteria terdampak setelah perbaikan.
- [ ] Koordinator memeriksa bukti hasil pekerja, menjalankan validasi relevan, dan melaporkan kriteria yang lulus, gagal, atau terhalang. B0.9 hanya dinyatakan telah **dinilai** bila seluruh S01–S06 benar-benar diuji dengan hasil berbukti `LULUS` atau `GAGAL`; `TERHALANG` berarti penilaian masih menunggu. Penilaian tidak otomatis berarti semuanya lulus.

## Gerbang ke plan berikutnya

Plan B1.5–B1.12 tidak boleh diaktifkan seluruhnya berdasarkan penerimaan parsial. Atas arahan pemilik pada 2026-12-09, discovery dokumenter **B1.5 saja** dapat berjalan melalui [plan aktif khusus](active-b1.5-discovery.md), sementara S02 dan S03 tetap `TERHALANG`. Pengecualian terbatas ini tidak menutup gerbang B0.9, tidak mengizinkan data kesehatan nyata, dan tidak mengaktifkan B1.6–B1.12. Sebelum task berikutnya dibuka, koordinator harus memperbarui penunjuk plan setelah meninjau status S01–S06 dan bukti/keputusan B1.5 yang diwajibkan; setiap `GAGAL` atau `TERHALANG` harus tetap dicatat apa adanya.
