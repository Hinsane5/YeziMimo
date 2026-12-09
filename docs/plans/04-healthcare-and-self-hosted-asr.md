# Plan: Domain kesehatan dan ASR mandiri (B1.5–B1.12)

**Status Orca: B1.5 selesai; B1.6 saja aktif; antre untuk B1.7–B1.12.** Atas arahan pemilik pada 2026-12-09 setelah [discovery B1.5](../b1.5-discovery.md) selesai, hanya B1.6 (seleksi/benchmark model ASR memakai data sintetis/publik berizin) yang dibuka melalui [plan aktif B1.6](active-b1.6-asr-selection.md). Penunjuk resmi ada di [README plan](README.md). Jangan dispatch task B1.7–B1.12; S02/S03 B0.9 tetap `TERHALANG` dan data kesehatan nyata tetap `NO-GO`.

## Overview

Plan ini mengelompokkan roadmap domain kesehatan. Discovery B1.5 telah selesai; saat ini hanya B1.6 yang aktif melalui plan khusus. B1.7–B1.12 tetap menunggu bukti B1.6 dan gerbang yang relevan; hasil B1.5/B1.6 sendiri tidak berarti fitur domain atau pilot siap.

Ruang lingkupnya hanya kesehatan: rapat tim kesehatan dan konsultasi pasien–dokter sebagai alur terpisah. Tidak ada fitur hukum. Keputusan ASR adalah memakai model open-source yang di-host dan di-fine-tune sendiri, bukan melatih model dasar dari bobot acak. Model, lisensi, dataset, kebutuhan compute, dan cara serving tetap harus dibuktikan melalui B1.6.

**Persiapan, belum dispatch:** pengguna memilih model dasar Qwen3-ASR-0.6B untuk uji lokal awal setelah checkpoint fine-tuned menurunkan WER pada MEDISCO/test. Bukti, artefak SSD, dan paket tugas ada di [catatan uji lokal](../asr-base-local-trial.md). Pilihan eksperimen ini tidak melewati gerbang B0.9, tidak menutup benchmark pembanding B1.6, dan tidak menyatakan model sudah tersambung ke aplikasi.

Implementasi awal MVP sempat mengirim audio ke OpenAI File Transcription API dan transkrip ke OpenAI Notes API (adapter lama tidak lagi terhubung); sejak 2026-12-09 runtime lokal MVP memakai service privat loopback `Qwen3-ASR-0.6B` dan `Ollama` tanpa `OPENAI_API_KEY` ([ADR 0001](../adr/0001-no-openai-api-private-ai-paths.md)). B1.8 mengganti jalur audio produksi dengan ASR privat terpilih hasil B1.6–B1.7 dan tidak boleh menambahkan fallback speech-to-text eksternal. Sesuai [discovery B1.5](../b1.5-discovery.md), pengiriman transkrip kesehatan ke model teks eksternal pihak ketiga tetap `TERHALANG`. Bila keputusan atau persetujuan yang diperlukan belum tersedia, batasi profil kesehatan pada data sintetis/berizin yang disetujui dan jangan membuka pemrosesan data pasien nyata (`NO-GO`).

Jangan masukkan audio, transkrip, identitas, atau dataset pasien ke Git, fixture, log, atau laporan publik. Transkrip ASR mentah harus tetap immutable dan terpisah dari koreksi pengguna. Semua notulen adalah draf untuk ditinjau tenaga kesehatan; jangan menghasilkan diagnosis/terapi, mengisi informasi yang tidak disebut, atau menyebut keluaran sebagai rekam medis resmi.

## Validation Commands

- npm run lint
- npm run typecheck
- npm run build
- Jalankan perintah verifikasi ASR yang didokumentasikan saat B1.6 pada service lokal/privat dengan data sintetis atau berizin.

Validasi kode tidak menggantikan persetujuan organisasi/profesional atau penerimaan pilot. Catat hasil yang belum bisa diverifikasi karena kredensial, compute, dataset, atau reviewer belum tersedia.

### Task 1: B1.5 — Discovery domain, alur data, dan gerbang privasi

Pelaksanaan discovery ini dicatat pada [plan aktif B1.5](active-b1.5-discovery.md). Kriteria dan batas plan tersebut berlaku; checkbox di dokumen gabungan ini tidak menjadi bukti penyelesaian.

- [ ] Catat alur rapat tim kesehatan dan konsultasi pasien–dokter secara terpisah: tujuan, pihak, peran, akses, atribusi, pemberitahuan/persetujuan, retensi, penghapusan, audit, penanganan insiden, vendor, lokasi/transfer data, dan kebutuhan organisasi.
- [ ] Putuskan serta dokumentasikan apakah transkrip kesehatan boleh dikirim ke model teks eksternal; jika tidak disetujui, tetapkan jalur model teks privat atau biarkan profil kesehatan dinonaktifkan sampai jalur itu tersedia.
- [ ] Perbarui docs/architecture.md, docs/domain-expansion.md, docs/asr-roadmap.md, dan konfigurasi terkait agar batas data MVP dan target tidak tercampur.
- [ ] Catat pemilik keputusan dan hasil review yang diperlukan. Jangan mengklaim persetujuan legal, privasi, institusi, atau klinis tanpa bukti dari pihak berwenang.
- [ ] Tetapkan kondisi go/no-go pilot; sampai gerbang selesai, gunakan hanya data sintetis, terde-identifikasi, atau berizin yang cakupan penggunaannya telah diperiksa.
- [ ] Jangan menambahkan fitur hukum atau mengubah status B0.9.

### Task 2: B1.6 — Benchmark dan seleksi model ASR

- [ ] Bandingkan sekurangnya dua kandidat model open-source yang mendukung Bahasa Indonesia dan lisensinya mengizinkan penggunaan yang direncanakan.
- [ ] Gunakan benchmark publik berizin atau data sintetis/berizin; jangan memakai rekaman pasien nyata untuk memilih model sebelum B1.5 dan persetujuan data terkait selesai.
- [ ] Tetapkan ambang penerimaan sebelum membaca hasil; laporkan WER/CER, istilah yang disebut, substitusi/penghapusan, false insertion, latensi, kebutuhan memori/VRAM, throughput, dan biaya compute.
- [ ] Pilih model dasar, versi, format inferensi, teknik adaptasi/fine-tuning yang layak, kebutuhan CPU/GPU, serving, dan prosedur rollback; simpan bukti lisensi dan hasil benchmark.
- [ ] Jika hardware atau dataset yang layak belum tersedia, dokumentasikan penghambat dan keputusan yang masih terbuka; jangan menyatakan seleksi atau fine-tuning telah tervalidasi.
- [ ] Tentukan perintah verifikasi lokal/CI untuk service ASR dan perbarui README serta docs/asr-roadmap.md.

### Task 3: B1.7 — Dataset berizin dan pipeline anotasi

- [ ] Buat manifest sumber data yang mencatat lisensi/izin, tujuan penggunaan, bahasa/domain, versi anotasi, dan batas retensi tanpa memuat identitas atau isi sensitif.
- [ ] Sediakan pipeline train/validation/test yang memisahkan pembicara dan sesi agar satu rekaman tidak bocor ke beberapa split.
- [ ] Dokumentasikan panduan anotasi untuk kata, istilah medis, singkatan, angka, code-switching, tanda baca, dan ujaran yang tidak dapat dipahami; tentukan pemeriksaan ahli domain untuk label medis.
- [ ] Simpan audio dan transkrip dataset hanya di storage privat dengan akses, retensi, penghapusan, dan audit yang ditetapkan; jangan commit data atau kredensial dataset.
- [ ] Pastikan pipeline dapat dijalankan dengan data sintetis untuk memeriksa preprocessing, split, dan format tanpa mengklaim kualitas medis.
- [ ] Jangan gunakan sumber yang hak, izin, atau batas pemakaiannya tidak dapat dibuktikan.

### Task 4: B1.8 — ASR privat dan baseline model

- [ ] Implementasikan service ASR privat sesuai pilihan B1.6; batasi akses ke worker dengan autentikasi service-to-service dan validasi input.
- [ ] Ganti pemanggilan OpenAI File Transcription API pada worker dengan service ASR privat; audio tidak boleh dikirim ke API speech-to-text pihak ketiga dan tidak boleh ada fallback diam-diam.
- [ ] Pertahankan klaim job atomik, lease, idempotensi, retry, pesan aman, batas unggahan yang berlaku, serta akses owner-scoped pada Storage.
- [ ] Simpan identitas/versi model bersama hasil pemrosesan; log hanya metadata operasional dan kode kesalahan, bukan audio, transkrip, token, atau rahasia.
- [ ] Jika service ASR gagal, pertahankan audio, tandai job gagal secara aman, dan sediakan retry melalui alur yang sudah ada.
- [ ] Fine-tune atau adaptasikan baseline hanya menggunakan dataset B1.7 yang disetujui; bandingkan dengan baseline dan sediakan rollback.
- [ ] Perbarui .env.example, README, dan docs/architecture.md untuk konfigurasi service yang benar; rahasia tetap di server/worker dan lint/typecheck tetap berjalan tanpa kredensial eksternal.

### Task 5: B1.9 — Kamus istilah dan review kandidat

- [ ] Simpan istilah baku, alias, bahasa, spesialisasi, sumber, versi, dan reviewer; batasi istilah menurut profil yang relevan.
- [ ] Terapkan hanya metode adaptasi istilah yang didukung model terpilih dan hasil benchmark; evaluasi dampaknya pada istilah yang benar maupun istilah yang tidak diucapkan.
- [ ] Pertahankan transkrip mentah tanpa perubahan. Simpan hasil koreksi dan kandidat istilah sebagai data terpisah dengan sumber/konteks audio atau segmen bila tersedia.
- [ ] Sediakan alur untuk menerima, mengedit, atau menolak kandidat; istilah dari kamus tidak boleh disisipkan tanpa dukungan ucapan.
- [ ] Tampilkan status draf/review dengan jelas dan ukur false insertion selain recall istilah.

### Task 6: B1.10 — Template rapat tim kesehatan

- [ ] Tambahkan profil dan template untuk konferensi kasus/serah-terima yang mengikuti keputusan akses dan alur data B1.5.
- [ ] Buat draf berisi diskusi, pertanyaan terbuka, keputusan yang benar-benar disebut, dan tindak lanjut; setiap keputusan/tindak lanjut memiliki kutipan transkrip.
- [ ] Biarkan penanggung jawab dan tenggat kosong bila tidak dinyatakan; jangan menyimpulkan diagnosis, dosis, terapi, atau fakta klinis.
- [ ] Tandai keluaran sebagai draf yang perlu ditinjau tenaga kesehatan dan sediakan edit tanpa menimpa transkrip ASR mentah.
- [ ] Minta reviewer tenaga kesehatan menilai template dan contoh sintetis/berizin; simpan temuan dan perubahan.

### Task 7: B1.11 — Alur konsultasi pasien–dokter

- [ ] Implementasikan konsultasi sebagai profil dan alur terpisah dari rapat tim, menggunakan peran serta kontrol akses yang diputuskan pada B1.5.
- [ ] Bedakan pernyataan pasien dan tenaga kesehatan hanya berdasarkan bukti yang tersedia; jangan menebak identitas pembicara atau menyimpulkan diagnosis, dosis, alergi, hasil pemeriksaan, maupun terapi.
- [ ] Tampilkan pemberitahuan/persetujuan sesuai keputusan B1.5 dan terapkan retensi, penghapusan, serta review akses yang telah ditetapkan.
- [ ] Wajibkan dokter meninjau dan mengedit draf sebelum penggunaan; jangan menyatakan hasil sebagai rekam medis resmi atau menyimpan secara otomatis ke sistem klinis.
- [ ] Jaga profil tetap nonaktif untuk data pasien nyata bila alur teks, persetujuan, akses, atau review yang diwajibkan belum disetujui.

### Task 8: B1.12 — Evaluasi dan gerbang pilot kesehatan

- [ ] Uji rapat tim kesehatan dan konsultasi secara terpisah memakai hanya data sintetis, terde-identifikasi, atau berizin dengan cakupan penggunaan yang telah diperiksa.
- [ ] Laporkan WER/CER, recall istilah, substitusi, penghapusan, false insertion, dukungan kutipan, atribusi pihak, latensi, dan hasil review tenaga kesehatan per tipe audio/domain.
- [ ] Tetapkan dan catat ambang sebelum membuka hasil evaluasi; jelaskan keterbatasan dan kelompok kondisi yang belum memenuhi ambang.
- [ ] Verifikasi transkrip mentah tidak ditimpa, keluaran tetap draf, kegagalan ASR tidak memakai provider speech-to-text eksternal, dan data tidak bocor ke log/Git.
- [ ] Lengkapi bukti review privasi/keamanan, organisasi, tenaga kesehatan, akses, retensi/penghapusan, vendor, dan persetujuan pilot sesuai D01–D06 di docs/prd.md.
- [ ] Jika salah satu gerbang belum dipenuhi, catat no-go dan batasi demonstrasi pada data sintetis/berizin; jangan menandai pilot nyata siap atau acceptance kesehatan lengkap.
- [ ] Perbarui docs/manual-acceptance.md, docs/domain-expansion.md, docs/asr-roadmap.md, dan docs/backlog.md dengan hasil, ambang, keterbatasan, serta status yang benar.
