# Panduan verifikasi penerimaan B0.9

Panduan ini digunakan untuk menilai kriteria S01–S06 pada [PRD](prd.md#kriteria-sukses-mvp) setelah aplikasi terhubung ke Supabase dan OpenAI. Pemeriksaan lint, typecheck, atau tes otomatis bukan bukti bahwa integrasi dan kualitas hasil sudah lulus.

## Status verifikasi

Status saat ini: **TERHALANG (diperiksa ulang 2026-10-14)**. Pemilik melaporkan sepuluh migrasi proyek Supabase uji berhasil dan 16 pemeriksaan struktur baca-saja bernilai `true`; [catatan kesiapan](plans/b09-readiness-20261014.md) memisahkan laporan ini dari uji aplikasi. Kredensial server/worker, dua akun uji, dan tiga rekaman berizin beserta transkrip acuan manual belum lengkap. S01–S06 belum diuji dengan layanan sungguhan; status `TERHALANG` di bawah adalah status pelaksanaan pengujian, bukan hasil mutu produk. Jangan menandai B0.9 selesai atau menyatakan S01–S06 lulus sebelum prosedur ini dijalankan dan hasilnya disimpan.

## Persiapan

1. Siapkan proyek Supabase khusus untuk penerimaan, terapkan seluruh migrasi sesuai [README](../README.md#menyiapkan-skema-supabase), dan buat dua akun pengguna uji.
2. Isi variabel Supabase dan OpenAI sesuai `.env.example`. Jalankan web dengan `npm run dev` dan worker dengan `npm run worker` di terminal terpisah. Pastikan bucket `meeting-audio` private.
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
| S01 | TERHALANG | 2026-10-14 / koordinator Orca | [Inventaris terbaru](plans/b09-readiness-20261014.md) | Struktur Supabase dilaporkan siap; kredensial server/worker, akun uji, dan rekaman berizin belum lengkap sehingga alur masuk, unggah, proses, edit, dan ekspor belum diuji menyeluruh. |
| S02 | TERHALANG | 2026-10-14 / koordinator Orca | [Inventaris terbaru](plans/b09-readiness-20261014.md) | Rekaman bersih berizin 5–15 menit dan transkrip acuan manual belum lengkap; hasil ASR aplikasi untuk menghitung WER belum ada. |
| S03 | TERHALANG | 2026-10-14 / koordinator Orca | [Inventaris terbaru](plans/b09-readiness-20261014.md) | Tiga rekaman berizin dan acuan manual belum lengkap; draf notulen dari layanan belum ada untuk ditinjau terhadap transkrip. |
| S04 | TERHALANG | 2026-10-14 / koordinator Orca | [Inventaris terbaru](plans/b09-readiness-20261014.md) | RLS aktif dan bucket private dilaporkan lewat pemeriksaan struktur; dua akun uji belum lengkap sehingga kebijakan akses dan isolasi lintas akun belum diuji nyata. |
| S05 | TERHALANG | 2026-10-14 / koordinator Orca | [Inventaris terbaru](plans/b09-readiness-20261014.md) | Kredensial server/worker belum lengkap; kegagalan provider dan retry lewat aplikasi belum dapat diamati. |
| S06 | TERHALANG | 2026-10-14 / koordinator Orca | [Inventaris terbaru](plans/b09-readiness-20261014.md) | Kredensial server/worker dan rekaman berizin belum lengkap; belum ada rapat hasil proses yang tersimpan untuk menguji edit setelah refresh. |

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
