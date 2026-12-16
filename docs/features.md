# Fitur YeziMimo

Dokumen ini menjelaskan perilaku MVP. ID F mengacu ke [PRD](prd.md); ID B mengacu ke [backlog](backlog.md).

## B0.11 — Status konfigurasi di halaman beranda

Beranda boleh menunjukkan status setup secara umum, tetapi ketika konfigurasi belum lengkap tidak menampilkan banner yang merinci nama variabel lingkungan yang hilang atau token worker yang diperlukan. Pemeriksaan konfigurasi dan penolakan di server tetap menjadi otoritas; dokumentasi pengembangan tetap menjelaskan variabel yang harus diisi.

## Status runtime saat ini (2026-12-09) dan riwayat uji B0.10 (2026-10-14)

**Runtime rapat umum saat ini (2026-12-09):** aplikasi memproses transkripsi melalui service lokal loopback `Qwen3-ASR-0.6B` dan menyusun draf notulen melalui Ollama lokal loopback (default `llama3.2`; B0.9 diuji `qwen2.5:0.5b`) tanpa `OPENAI_API_KEY`. [Penerimaan S01–S06](manual-acceptance.md) ditutup parsial: S01, S04, S05, dan S06 `LULUS`; S02 dan S03 tetap `TERHALANG`.

**Riwayat uji terbatas B0.10 (2026-10-14):** pada uji terbatas transkripsi saja, aplikasi hanya memproses transkrip Qwen dasar tanpa menampilkan notulen, ekspor notulen, atau retry notulen (T01–T05 `LULUS`, T06 `TERHALANG`; lihat [plan selesai](plans/completed/04-qwen-transcription-trial.md)).

## F01 — Akun dan daftar rapat

- Pengguna masuk dengan email dan kata sandi melalui Supabase Auth, lalu melihat hanya rapat miliknya.
- Daftar menampilkan judul, tanggal, status, dan waktu dibuat; urutan terbaru dahulu.
- Permintaan tanpa sesi diarahkan ke halaman masuk. Data pengguna lain tidak boleh terbaca meski ID rapat diketahui.

## F02 — Kelola rapat

- Pengguna membuat rapat dengan judul wajib dan tanggal rapat.
- Detail rapat menampilkan audio, status, transkrip, dan notulen jika tersedia.
- Menghapus rapat membersihkan object audio privat terlebih dahulu, lalu melalui RPC owner-scoped menghapus baris rapat dan jobs/hasil terkait melalui cascade. RPC juga menjadwalkan penghapusan ulang path audio setelah 27 jam untuk menangani token unggah dan sesi TUS yang sudah terbit. Jika pembersihan awal atau transaksi penghapusan gagal, rapat tetap tersedia agar penghapusan dapat dicoba lagi. Tampilkan konfirmasi sebelum menghapus.

## F03 — Rekam atau unggah audio

- Tombol mulai/berhenti merekam memakai mikrofon browser; tampilkan durasi dan status izin mikrofon.
- Pengguna dapat mendengarkan rekaman sebelum mengunggahnya.
- Alternatifnya, pengguna memilih file MP3, M4A, WAV, atau WebM. Dukungan format rekaman browser dipilih memakai `MediaRecorder.isTypeSupported()`.
- Rekaman atau file dikirim langsung ke private Storage dengan unggahan yang dapat dilanjutkan untuk file besar. Setelah unggahan berhasil, aplikasi membuat job pemrosesan.
- File dibatasi 100 MB (B1.1). File >25 MB diunggah melalui TUS dan dipecah otomatis oleh worker via `ffmpeg` agar tetap diproses tanpa kehilangan urutan atau konteks. Validasi dilakukan di client dan server.

## F04 — Status pemrosesan

- Status yang terlihat: menunggu, transkripsi, pembuatan notulen, siap, gagal.
- Halaman dapat dimuat ulang tanpa kehilangan status.
- Kegagalan menampilkan alasan singkat yang aman dan tombol coba lagi untuk transkripsi atau draf; retry transkripsi mengantrekan ulang job yang sama, bukan membuat rapat atau job aktif ganda.

## F05 — Transkrip

- Tampilkan teks hasil transkripsi dalam bahasa rekaman; MVP memprioritaskan Bahasa Indonesia.
- Pengguna dapat mengedit dan menyimpan teks. Simpan nilai mentah hasil provider terpisah dari revisi pengguna agar perbandingan tetap mungkin.
- Jika transkrip diedit setelah notulen dibuat, simpan penanda bahwa draf perlu dibuat ulang; tampilkan peringatan dan jangan otomatis menimpa notulen atau suntingan pengguna.

## F06 — Draf notulen

- Isi: ringkasan singkat, daftar keputusan, dan daftar tindak lanjut (tugas, penanggung jawab bila disebut, tenggat bila disebut).
- Setiap keputusan/tindak lanjut menyimpan petikan pendukung dari transkrip untuk memudahkan verifikasi.
- Nilai yang tidak disebutkan tetap kosong, bukan ditebak.
- Hasil diberi label "Draf — periksa sebelum digunakan".

## F07 — Edit dan unduh

- Pengguna bisa mengubah ringkasan, keputusan, bukti transkrip, tugas, penanggung jawab, dan tenggat; keputusan atau tindak lanjut dapat ditambah atau dihapus.
- Perubahan tetap tersimpan setelah refresh.
- Simpan revisi melalui jalur server yang memeriksa sesi dan kepemilikan rapat.
- Unduh notulen milik sendiri sebagai Markdown atau teks UTF-8 dengan judul, tanggal, ringkasan, keputusan, bukti, dan tindak lanjut.

## F08 — Penanganan masalah

- Tolak format/ukuran yang salah sebelum dan sesudah unggah.
- Tangani mikrofon ditolak, jaringan terputus, provider gagal, dan audio tanpa percakapan yang dapat dikenali dengan pesan yang dapat dipahami.
- Kegagalan transkripsi atau ringkasan tidak membocorkan kunci API atau rincian internal.

## Perluasan domain dan ASR setelah MVP

Bagian ini menjelaskan sasaran roadmap dan belum tersedia di aplikasi saat ini. Detail risiko dan batas pemakaian ada di [domain-expansion.md](domain-expansion.md); desain ASR ada di [asr-roadmap.md](asr-roadmap.md).

### DX01 — Profil domain

- Pengguna memilih rapat umum, rapat tim kesehatan, atau konsultasi pasien–dokter.
- Profil rapat dan profil konsultasi memiliki template, atribusi pembicara, aturan akses, dan acceptance criteria berbeda.
- Profil tidak mengubah transkrip mentah atau memberi klaim kepatuhan.

### DX02–DX04 — ASR mandiri, kamus, dan review istilah

- Targetnya layanan ASR yang dioperasikan YeziMimo dengan model open-source yang di-host dan di-fine-tune sendiri. Audio tidak dikirim ke API speech-to-text pihak ketiga.
- Kamus istilah medis terkurasi per spesialisasi dipakai sebagai adaptasi model hanya melalui mekanisme yang terbukti cocok untuk model yang dipilih.
- Raw transcript dan transkrip hasil koreksi tetap terpisah. Sistem dapat menyajikan kandidat istilah yang tidak pasti; pengguna harus dapat menerima, mengedit, atau menolak setiap kandidat.
- Kandidat harus merujuk ke potongan teks/audio bila tersedia. Istilah kamus tidak boleh muncul bila tidak didukung ucapan. Ukur false insertion selain recall istilah.
- Model ASR tidak dianggap mengenali diagnosis, dosis, nama obat, atau prosedur dengan benar tanpa pemeriksaan manusia.

### DX05 — Template rapat tim kesehatan

- Rapat tim kesehatan: diskusi, keputusan yang disebut, pertanyaan terbuka, tindak lanjut, dan penanggung jawab hanya bila disebut.
- Semua keluaran berstatus draf. Tidak ada kesimpulan profesional yang tidak dinyatakan dalam percakapan.

### DX06 — Template konsultasi

- Konsultasi pasien–dokter membedakan laporan pasien dari pernyataan tenaga kesehatan. Tidak menyimpulkan diagnosis, dosis, alergi, atau rencana terapi.
- Dokter memeriksa, menyunting, dan memutuskan penggunaan hasil. Aplikasi tidak menyatakan hasil sebagai rekam medis resmi.
- Akses peserta/organisasi, persetujuan/pemberitahuan, retensi, serta penghapusan harus dirancang sebelum uji data nyata.

## Setelah MVP

| ID | Fitur | Alasan ditunda |
| --- | --- | --- |
| F09 | Label pembicara otomatis | Perlu model diarization dan evaluasi identitas pembicara. |
| F10 | Transkrip langsung | Perlu alur realtime yang berbeda dari pemrosesan file. |
| F11 | Audio >25 MB | Perlu kompresi/pemecahan dengan penggabungan yang menjaga konteks. |
| F12 | Ekspor PDF/DOCX | MVP cukup dengan format yang mudah diedit. |
| F13 | Rapat/video call di dalam aplikasi | Produk dan infrastruktur komunikasi terpisah. |
| F14 | Pencarian lintas rapat | Ditunda sampai kebutuhan arsip dan skala penggunaan tervalidasi. |
| DX01 | Profil domain dan template kesehatan | Perlu desain domain, tata kelola data, dan review profesional. |
| DX02 | ASR open-source self-hosted dan fine-tuned | Perlu uji model, dataset berizin, pipeline training, compute/GPU, serving, monitoring, serta evaluasi sebelum mengganti transcriber MVP. |
| DX03 | Kamus istilah medis dan adaptasi model | Pilih scope per spesialisasi, sumber/reviewer, dan metode adaptasi yang tidak menambah istilah yang tidak diucapkan. |
| DX04 | Kandidat istilah untuk direview | Harus diuji terhadap istilah terucap dan false insertion; tidak boleh menimpa transkrip mentah. |
| DX05 | Template rapat tim kesehatan | Perlu review tenaga kesehatan dan pilot yang disetujui. |
| DX06 | Alur konsultasi pasien–dokter | Data, akses, atribusi, consent, serta dampak pemakaian berbeda dari notulen rapat; memerlukan gate tersendiri. |
| DX07 | Gerbang privasi, keamanan, evaluasi, dan pilot | Memerlukan benchmark terkurasi, reviewer tenaga kesehatan, ambang penerimaan, serta persetujuan privasi/keamanan. |
