# Panduan verifikasi penerimaan B0.9

Panduan ini digunakan untuk menilai kriteria S01–S06 pada [PRD](prd.md#kriteria-sukses-mvp) setelah aplikasi terhubung ke Supabase serta layanan lokal Qwen ASR dan Ollama (implementasi awal sempat memakai OpenAI API). Pemeriksaan lint, typecheck, atau tes otomatis bukan bukti bahwa integrasi dan kualitas hasil sudah lulus.

## Status verifikasi

Status saat ini: **DITUTUP (PARSIAL) — S01, S04, S05, S06 LULUS; S02 & S03 TERHALANG atas arahan pemilik (2026-12-09)**. Atas keputusan pemilik, proyek tidak menggunakan `OPENAI_API_KEY`; pengujian 2026-12-09 dijalankan terhadap proyek Supabase uji, Next.js lokal (`:3001`), Node worker, service privat loopback `Qwen3-ASR-0.6B` (`/Volumes/HowSSD/Model/qwen3`), dan **Ollama lokal** (`qwen2.5:0.5b` pada `/Volumes/HowSSD/Model/ollama`). Alur lengkap S01, isolasi dua akun S04, validasi/kegagalan/retry S05, dan persistensi edit S06 lulus menggunakan audio sintetis; pemilik mengarahkan agar 3 rekaman Bahasa Indonesia berizin diabaikan sehingga S02 dan S03 tetap tercatat `TERHALANG` (tidak dihitung lulus).

## Persiapan

1. Siapkan proyek Supabase khusus untuk penerimaan, terapkan seluruh migrasi sesuai [README](../README.md#menyiapkan-skema-supabase), dan buat dua akun pengguna uji.
2. Isi variabel Supabase, `QWEN_ASR_URL`/`QWEN_ASR_SERVICE_TOKEN`, dan `OLLAMA_URL`/`OLLAMA_NOTES_MODEL` sesuai `.env.example` (proyek tidak memakai `OPENAI_API_KEY`). Jalankan service lokal Qwen ASR dan Ollama, lalu jalankan web dengan `npm run dev` dan worker dengan `npm run worker` di terminal terpisah. Pastikan bucket `meeting-audio` private.
3. Dapatkan persetujuan pemilik rekaman dan peserta sebelum merekam atau memproses percakapan. Jangan gunakan rekaman rapat yang tidak memiliki izin penggunaan.
4. Siapkan tiga rekaman Bahasa Indonesia yang diizinkan: (a) percakapan bersih, (b) dua atau lebih pembicara, dan (c) audio kurang jernih. Catat durasi, ukuran, dan kondisi setiap file. Untuk pengukuran S02, rekaman bersih harus berdurasi 5–15 menit dan berukuran paling besar 25 MB.
5. Buat transkrip acuan secara manual untuk tiap rekaman sebelum melihat hasil aplikasi. Simpan acuan dan audio di lokasi privat yang disetujui; jangan menyalinnya ke fixture, contoh, atau commit.
6. Catat versi commit yang diuji, tanggal, lingkungan, reviewer, dan lokasi bukti privat. Gunakan akun pertama untuk alur utama dan akun kedua untuk pemeriksaan isolasi S04.

## Prosedur per kriteria

### S01 — Alur pengguna lengkap

1. Masuk sebagai pengguna pertama dan buat rapat dengan judul serta tanggal.
2. Rekam melalui mikrofon atau unggah salah satu file uji, lalu tunggu worker sampai transkrip dan draf tersedia.
3. Periksa transkrip dan notulen, ubah setidaknya satu bagian, simpan, lalu unduh dalam Markdown dan teks.
4. Catat apakah alur selesai melalui UI tanpa mengubah kode atau database secara manual. Simpan bukti status, halaman hasil, dan unduhan di lokasi privat.

### S02 — WER transkrip

1. Gunakan transkrip acuan manual yang dibuat sebelum hasil aplikasi ditinjau. Nilai utama S02 memakai rekaman bersih 5–15 menit dan ukuran ≤25 MB; catat hasil dua rekaman lain secara terpisah.
2. Terapkan normalisasi yang sama pada acuan dan hasil: huruf kecil, tanda baca dihapus, spasi dirapikan, dan tokenisasi kata konsisten. Jangan menghapus kata bermakna atau mengubah ejaan hanya pada salah satu sisi.
3. Hitung edit distance minimum: substitusi (S), penghapusan (D), dan penyisipan (I). Gunakan rumus `WER = (S + D + I) / N × 100%`, dengan N jumlah kata pada acuan.
4. Catat S, D, I, N, WER, durasi, ukuran, kondisi audio, dan metode/perangkat hitung. S02 lulus bila WER rekaman bersih ≤25%. Laporkan WER rekaman kurang jernih terpisah; jangan mencampurkannya ke nilai bersih.

### S03 — Dukungan notulen terhadap transkrip

1. Periksa draf awal dari ketiga rekaman sebelum memperbaiki teks atau notulen.
2. Untuk setiap keputusan dan tindak lanjut, pastikan kutipan bukti menunjuk pada isi transkrip. Periksa juga transkrip acuan untuk mengidentifikasi kemungkinan fakta yang dibuat atau terlewat.
3. Pastikan penanggung jawab dan tenggat kosong bila tidak disebut atau tidak didukung kutipan. Catat tiap item yang tidak didukung, bukan hanya kesan umum reviewer.
4. S03 lulus bila tidak ada keputusan, tindak lanjut, penanggung jawab, atau tenggat yang tidak didukung transkrip pada ketiga rekaman. Simpan daftar temuan tanpa memasukkan isi rapat ke repositori.

### S04 — Batas kepemilikan

1. Sebagai pengguna pertama, buat rapat dan unggah audio uji; catat ID rapat dan lokasi object secara privat.
2. Di sesi browser terpisah, masuk sebagai pengguna kedua. Pastikan rapat tidak ada dalam daftar.
3. Coba buka URL detail dengan ID yang diketahui dan lakukan permintaan baca, unduh audio, ubah, serta hapus terhadap rapat pertama menggunakan sesi pengguna kedua.
4. Pastikan pengguna kedua tidak menerima data/audio dan tidak dapat mengubah atau menghapus rapat. Kembali sebagai pengguna pertama dan pastikan rapat serta audio tetap ada. Catat respons/status tiap percobaan tanpa menyalin token sesi atau rahasia.

### S05 — Validasi file dan kegagalan provider

1. Coba unggah format yang tidak didukung dan file lebih besar dari 25 MB. Pastikan aplikasi menolak keduanya dengan pesan yang dapat dipahami dan tidak membuat job pemrosesan yang berhasil.
2. Di lingkungan penerimaan terisolasi, picu kegagalan provider tanpa memakai data atau kunci produksi. Pastikan rapat menampilkan status gagal dan pesan aman, lalu gunakan aksi coba lagi setelah konfigurasi dipulihkan.
3. Pastikan retry dapat berjalan tanpa membuat rapat atau job aktif ganda dan tidak menampilkan kunci, respons provider mentah, stack trace, atau rincian internal.
4. Catat format/ukuran berkas, pesan yang tampil, status job, hasil retry, serta bukti yang disimpan privat. Hindari mencatat rahasia provider.

### S06 — Edit bertahan setelah refresh

1. Simpan perubahan yang dapat dikenali pada transkrip, ringkasan, keputusan, dan tindak lanjut.
2. Muat ulang halaman atau buka kembali rapat dari daftar. Pastikan semua perubahan yang disimpan tetap sama.
3. Jika transkrip diubah setelah notulen dibuat, pastikan aplikasi menandai draf perlu dibuat ulang dan tidak menimpa suntingan notulen.
4. Catat hasil tiap jenis edit dan status penanda tinjauan. Jangan memakai perubahan yang hanya ada di browser sebelum disimpan sebagai bukti lulus.

## Lembar hasil

Isi tabel ini setelah pengujian; gunakan `LULUS`, `GAGAL`, atau `TERHALANG`, tanggal, reviewer, serta referensi ke bukti privat. Jangan menaruh audio, transkrip acuan, token, atau rahasia dalam commit.

| Kriteria | Status | Tanggal / reviewer | Referensi bukti | Catatan hasil |
| --- | --- | --- | --- | --- |
| S01 | LULUS | 2026-12-09 / agen pelaksana (lokal Qwen + Ollama) | Rapat uji privat `cc43b009-a47e-474b-af7a-c2d1c189f579`, commit dasar `393d264` + integrasi Ollama B0.6 | Akun A membuat rapat, mengunggah WAV sintetis ke Storage private, worker memproses Qwen3-ASR-0.6B (`completed`) lalu Ollama `qwen2.5:0.5b` (`completed`, 6,7 dtk), edit transkrip & notulen tersimpan, dan unduhan Markdown serta teks UTF-8 mengembalikan HTTP 200 dengan isi revisi tanpa mengubah kode/DB manual. |
| S02 | TERHALANG | 2026-12-09 / agen pelaksana | Konfirmasi pemilik 2026-12-09 | Tiga rekaman Bahasa Indonesia berizin (termasuk rekaman bersih 5–15 menit ≤25 MB) dan transkrip acuan manual belum tersedia; WER belum diukur. |
| S03 | TERHALANG | 2026-12-09 / agen pelaksana | Konfirmasi pemilik 2026-12-09; rapat uji sintetis `cc43b009-a47e-474b-af7a-c2d1c189f579` | Tiga rekaman berizin dan acuan manual belum tersedia sehingga penilaian S03 lintas 3 rekaman belum dapat diselesaikan. Pada WAV sintetis, verifikasi verbatim (`parseMeetingNotesDraft` + PostgreSQL `complete_summarization_job`) menolak item tak didukung dan menyimpan 1 keputusan berbukti verbatim (0 item halusinasi). |
| S04 | LULUS | 2026-12-09 / agen pelaksana | Uji dua akun Supabase pada rapat `cc43b009-a47e-474b-af7a-c2d1c189f579` | Akun B melihat 0 rapat akun A, detail halaman HTTP 404, ekspor Markdown HTTP 404, permintaan signed URL audio ditolak, serta RPC edit, retry, dan hapus lintas akun ditolak; rapat akun A tetap utuh. |
| S05 | LULUS | 2026-12-09 / agen pelaksana | Uji validasi & retry pada rapat `cc43b009-a47e-474b-af7a-c2d1c189f579` | File 26 MiB dan `application/pdf` ditolak HTTP 400 saat pra-unggah; WAV invalid ditolak HTTP 400 saat finalisasi. Kegagalan tahap ringkasan berakhir `failed`/`summary_failed` setelah 3 percobaan tanpa membocorkan detail provider; `retry_meeting_summary` pemilik memulihkan job yang sama menjadi `ready` (`summarizeJobCount=1`, tanpa duplikasi). |
| S06 | LULUS | 2026-12-09 / agen pelaksana | Uji persistensi `save_meeting_edits` pada rapat `cc43b009-a47e-474b-af7a-c2d1c189f579` | Revisi notulen (ringkasan + tindak lanjut) dan revisi transkrip bertahan setelah muat ulang, `raw_transcript` tetap utuh, dan perubahan transkrip setelah notulen ada mengaktifkan `notes_needs_regeneration=true` tanpa menimpa suntingan notulen. |

| Rekaman | Izin dikonfirmasi | Durasi / ukuran | Kondisi | S / D / I / N | WER | Catatan kesesuaian notulen |
| --- | --- | --- | --- | --- | --- | --- |
| Bersih | BELUM | — | Bersih | — | — | — |
| Multi pembicara | BELUM | — | ≥2 pembicara | — | — | — |
| Kurang jernih | BELUM | — | Kurang jernih | — | — | — |

Setelah semua hasil dicatat, simpulkan kriteria yang lulus, gagal, atau terhalang. B0.9 hanya boleh diperbarui berdasarkan bukti pengujian aktual; hasil yang gagal tetap harus dilaporkan apa adanya.

## Gerbang penerimaan roadmap DX (belum dapat dijalankan)

Bagian ini baru dipakai setelah backlog B1.5–B1.12 diimplementasikan. Jangan memakai rekaman pasien nyata untuk uji fitur roadmap tanpa persetujuan dan tinjauan yang ditetapkan pada [domain-expansion.md](domain-expansion.md). Gunakan audio sintetis/terde-identifikasi sampai pilot disetujui.

### ASR self-hosted dan istilah khusus

1. Catat versi model, checkpoint, dataset, konfigurasi, perangkat komputasi, dan commit aplikasi yang diuji. Pastikan alur audio hanya menuju ASR service privat dan tidak melakukan fallback ke API speech-to-text eksternal.
2. Siapkan acuan transkrip serta daftar istilah domain yang benar-benar diucapkan, sebelum melihat hasil model. Reviewer profesional mengesahkan ejaan baku dan variasi lisan.
3. Ukur WER/CER, term recall, substitusi, penghapusan, dan false insertion secara terpisah untuk rapat umum, rapat tim kesehatan, dan konsultasi pasien–dokter. Kelompokkan juga hasil menurut noise, aksen, dan code-switching.
4. Uji contoh ketika istilah ada di kamus tetapi tidak diucapkan. Pastikan istilah tersebut tidak dimasukkan; kandidat yang tak pasti perlu ditinjau manusia.
5. Pastikan transkrip raw tetap utuh setelah istilah diterima, diedit, atau ditolak; revisi dan provenance model/kamus tetap dapat dibedakan.
6. Ukur latensi, penggunaan memori/VRAM, biaya compute, throughput, error service, retry, dan rollback checkpoint.

### Profil rapat dan konsultasi

1. Minta dokter meninjau hasil contoh dan template sebelum pilot. Periksa atribusi ucapan, kutipan sumber, kelengkapan yang memang disebut, serta tidak adanya diagnosis atau rekomendasi terapi yang dibuat model.
2. Untuk konsultasi, uji bahwa informasi pasien dan tenaga kesehatan diberi atribusi yang benar dan akses catatan sesuai peran yang disetujui.
3. Tinjau consent/pemberitahuan, tujuan, retensi, penghapusan, akses organisasi, pemroses/vendor, transfer data, dan alur insiden sebelum memproses data nyata.
4. Catat hasil rapat profesional dan konsultasi pasien–dokter secara terpisah. Jangan menganggap satu alur siap karena alur lainnya lulus.

Template hasil dan gate go/no-go ada di [domain-expansion.md](domain-expansion.md) dan [asr-roadmap.md](asr-roadmap.md). Ambang metrik ditetapkan sebelum benchmark bersama reviewer; hasil model bukan bukti kepatuhan.
