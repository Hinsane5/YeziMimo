# PRD — YeziMimo

## Ringkasan

YeziMimo membantu peserta rapat membuat transkrip dan draf notulen dari rekaman audio. Pengguna mengunggah file atau merekam lewat mikrofon browser, lalu meninjau dan mengedit hasilnya. Rapat berlangsung di luar YeziMimo. MVP saat ini menangani rapat umum; perluasan setelah MVP akan menambahkan profil kesehatan dan bantuan untuk istilah medis yang jarang disebut.

## Masalah dan pengguna

Menulis notulen sambil mengikuti rapat membuat poin penting mudah terlewat. Menyalin ulang rekaman secara manual memakan waktu. Pengguna utama adalah mahasiswa, anggota organisasi, dan tim kecil yang membutuhkan catatan keputusan dan tindak lanjut setelah rapat. Perluasan produk ingin menjajaki konferensi kasus/serah-terima klinis serta konsultasi pasien–dokter. Alur konsultasi masuk tahap terpisah setelah kebutuhan data, persetujuan, keamanan, dan tinjauan profesionalnya ditetapkan.

## Tujuan MVP

1. Mengubah audio rapat berbahasa Indonesia menjadi transkrip yang bisa diperiksa.
2. Menghasilkan draf notulen berisi ringkasan, keputusan, dan tindak lanjut yang merujuk pada isi transkrip.
3. Menyimpan rapat secara privat dan memungkinkan pemilik memperbaiki hasil sebelum mengunduhnya.
4. Setelah MVP stabil, menyediakan konteks domain dan kamus istilah medis terkurasi agar istilah yang jarang disebut lebih mudah dikenali dan diverifikasi.

## Perluasan ruang lingkup setelah MVP

- Profil awal yang direncanakan adalah **rapat tim kesehatan** seperti konferensi kasus dan serah-terima, lalu **konsultasi pasien–dokter** sebagai alur terpisah. Hasil tetap berupa draf untuk ditinjau profesional.
- Target transkripsi domain menggunakan ASR open-source yang di-host dan di-fine-tune sendiri, bukan API speech-to-text pihak ketiga. Kamus istilah terkurasi per spesialisasi medis akan dipakai melalui adaptasi model yang dievaluasi; petunjuk istilah bukan jaminan bahwa istilah dikenali. Rencana teknis ada di [asr-roadmap.md](asr-roadmap.md).
- Sistem mempertahankan transkrip mentah. Kandidat koreksi istilah ditampilkan untuk diperiksa, dengan kutipan/konteks audio bila tersedia; sistem tidak mengganti teks mentah secara diam-diam.
- Sistem tetap menghasilkan draf catatan, bukan diagnosis/rekomendasi terapi otomatis atau rekam medis resmi. Konsultasi klinis merupakan tahapan produk tersendiri dengan kajian ruang lingkup, privasi, keamanan, serta persetujuan sebelum pilot memakai data nyata.
- Persyaratan, batas data, dan backlog rinci ada di [domain-expansion.md](domain-expansion.md).

## Di luar ruang lingkup MVP

- Menyelenggarakan rapat suara/video di YeziMimo.
- Bot yang masuk otomatis ke Zoom, Google Meet, atau layanan lain.
- Menangkap audio tab atau sistem operasi secara otomatis.
- Teks langsung saat rapat berlangsung dan label pembicara otomatis.
- Kolaborasi beberapa editor dalam satu rapat.
- Jaminan akurasi transkrip atau notulen tanpa tinjauan manusia.
- Sistem rekam medis elektronik resmi, diagnosis atau rekomendasi terapi otomatis, dan klaim kepatuhan terhadap regulasi.
- Pemrosesan konsultasi pasien–dokter sebelum alur khususnya melewati gerbang domain dan pilot yang disetujui.

## Alur utama

1. Pengguna masuk, membuat rapat, dan memberi judul/tanggal.
2. Pengguna memilih rekam mikrofon atau unggah file audio. Sebelum merekam, UI mengingatkan untuk meminta persetujuan peserta rapat.
3. Audio masuk ke private Storage; rapat berstatus `queued`, `transcribing`, `summarizing`, `ready`, atau `failed`.
4. Worker mengambil audio, membuat transkrip, lalu membuat draf notulen terstruktur.
5. Pengguna meninjau dan mengedit transkrip serta notulen, kemudian mengunduh Markdown/teks.
6. Pengguna dapat menghapus rapat beserta audio dan hasilnya.

## Kebutuhan fungsional

| ID | Kebutuhan | Prioritas |
| --- | --- | --- |
| F01 | Akun pribadi dan daftar rapat milik pengguna | Wajib |
| F02 | Buat, lihat, dan hapus rapat | Wajib |
| F03 | Rekam mikrofon dan unggah audio berformat yang didukung | Wajib |
| F04 | Validasi ukuran maksimum 25 MB dan status pemrosesan | Wajib |
| F05 | Transkrip berbahasa asli rekaman dan dapat diedit | Wajib |
| F06 | Draf notulen: ringkasan, keputusan, tindak lanjut | Wajib |
| F07 | Simpan revisi dan unduh notulen | Wajib |
| F08 | Status gagal yang jelas dan aksi coba lagi | Wajib |
| F09 | Label pembicara otomatis | Setelah MVP |
| F10 | Transkrip langsung | Setelah MVP |
| F11 | Pemrosesan audio >25 MB melalui kompresi/pemecahan | Setelah MVP |
| F12 | Ekspor PDF/DOCX | Setelah MVP |
| F13 | Rapat suara/video di dalam aplikasi | Produk terpisah |
| F14 | Pencarian lintas rapat | Setelah MVP |
| DX01 | Profil rapat umum dan kesehatan dengan template yang sesuai | Setelah MVP |
| DX02 | Mengganti API speech-to-text MVP dengan layanan ASR open-source self-hosted yang di-fine-tune | Setelah seleksi model, dataset, infrastruktur, dan evaluasi |
| DX03 | Kamus istilah medis terkurasi per spesialisasi dan adaptasi transkripsi | Setelah MVP |
| DX04 | Kandidat istilah yang meragukan untuk ditinjau tanpa mengubah transkrip mentah | Setelah MVP |
| DX05 | Template notulen rapat tim kesehatan dengan kutipan sumber | Setelah MVP |
| DX06 | Alur konsultasi pasien–dokter yang terpisah dari notulen rapat | Setelah MVP; wajib melewati gerbang domain |
| DX07 | Gerbang privasi, keamanan, dan tinjauan tenaga kesehatan sebelum pilot | Wajib sebelum pilot |

Perilaku detail dan kasus tepi ada di [features.md](features.md).

## Kebutuhan nonfungsional

- Akses data dan audio hanya untuk pemilik; bucket Storage private dan RLS aktif.
- Kunci API tidak pernah dikirim ke browser. Tidak ada audio/transkrip pribadi dalam log aplikasi.
- UI responsif pada laptop dan HP; mikrofon berjalan pada `localhost` atau HTTPS.
- Pekerjaan AI diproses di luar request web agar unggahan dan halaman tetap responsif.
- Target ASR domain berjalan pada service privat yang dikendalikan proyek; audio tidak dikirim ke API speech-to-text pihak ketiga. Model teks untuk ringkasan adalah alur terpisah dan harus ditinjau sebelum memproses transkrip domain sensitif.
- Gagalnya satu job tidak menghilangkan rekaman atau hasil edit yang sudah tersimpan.

## Kriteria sukses MVP

**Uji terbatas B0.10 (2026-10-14, historis):** pemilik memilih transkripsi saja melalui aplikasi dengan Qwen3-ASR-0.6B lokal dan tanpa OpenAI API. [Kriteria T01–T06](qwen-transcription-acceptance.md) terpisah dari S01–S06 di bawah (T01–T05 `LULUS`, T06 `TERHALANG`).

**Pembaruan status B0.9 (2026-12-09):** penerimaan B0.9 ditutup **parsial** memakai jalur lokal tanpa OpenAI (`Qwen3-ASR-0.6B` loopback + Ollama lokal `qwen2.5:0.5b`): S01, S04, S05, dan S06 `LULUS` pada audio sintetis; S02 dan S03 tetap `TERHALANG` karena tiga rekaman Bahasa Indonesia berizin beserta transkrip acuan manual belum tersedia. Discovery dokumenter B1.5 dibuka secara terbatas ([hasil discovery B1.5](b1.5-discovery.md)); B1.6–B1.12 dan data kesehatan nyata tetap tertutup (`NO-GO`).

Pengujian penerimaan dilakukan dengan sekurangnya tiga rekaman berbahasa Indonesia yang disetujui pemiliknya: rapat bersih, rapat dengan dua pembicara, dan audio kurang jernih. Simpan transkrip acuan manual untuk membandingkan hasil.

| ID | Kriteria terukur |
| --- | --- |
| S01 | Pengguna dapat menyelesaikan alur buat rapat → rekam/unggah → transkrip → edit → unduh tanpa mengubah kode atau database secara manual. |
| S02 | Untuk rekaman bersih 5–15 menit dan ukuran ≤25 MB, transkrip Bahasa Indonesia memiliki word error rate (WER) ≤25% terhadap transkrip acuan manual. Audio kurang jernih dilaporkan terpisah. |
| S03 | Pada tiga rekaman uji, setiap keputusan dan tindak lanjut di draf notulen dapat ditunjuk ke isi transkrip; tidak ada keputusan, penanggung jawab, atau tenggat yang dibuat tanpa dasar. |
| S04 | Pengguna lain tidak dapat melihat, mengunduh, mengubah, atau menghapus rapat/audio milik pengguna pertama. |
| S05 | File lebih besar dari 25 MB atau format yang tidak didukung ditolak dengan pesan yang dapat dipahami; kegagalan provider ditampilkan sebagai status gagal dan bisa dicoba lagi. |
| S06 | Pengguna dapat memperbaiki transkrip dan notulen, memuat ulang halaman, lalu melihat hasil edit yang sama. |

S02 adalah target kualitas untuk demonstrasi, bukan janji untuk semua aksen dan kondisi audio. Catat hasil aktual dan penyebab bila target tidak tercapai.

### Kriteria gerbang perluasan domain

Kriteria ini berlaku setelah B0.9 dan sebelum pilot kesehatan, baik rapat profesional maupun konsultasi pasien–dokter. Ambang numerik untuk istilah khusus harus ditetapkan bersama reviewer kesehatan sebelum pengujian, bukan dipilih setelah melihat hasil.

| ID | Kriteria terukur |
| --- | --- |
| D01 | Evaluasi memakai rekaman sintetis, terde-identifikasi, atau berizin; label istilah acuan dibuat dan diperiksa oleh ahli domain. Recall istilah, kesalahan ejaan/substitusi, dan false insertion dilaporkan terpisah per domain. |
| D02 | Transkrip mentah tidak pernah ditimpa oleh koreksi berbasis kamus/model. Setiap kandidat istilah dapat diterima, diperbaiki, atau ditolak pengguna; istilah yang tidak terdengar tidak boleh disisipkan. |
| D03 | Keputusan, tindak lanjut, dan ringkasan kesehatan tetap didukung kutipan transkrip; sistem tidak menyimpulkan diagnosis atau terapi. |
| D04 | Sebelum pilot data nyata, ada tinjauan kebutuhan akses, persetujuan/pemberitahuan, retensi/penghapusan, vendor/pemroses, transfer data, dan kewajiban organisasi oleh pihak yang berwenang. |
| D05 | Reviewer tenaga kesehatan menilai template serta hasil contoh; pilot mempunyai persetujuan dan daftar batas penggunaan yang terdokumentasi. |
| D06 | Alur konsultasi memiliki atribusi siapa yang menyatakan setiap informasi, ditinjau dokter sebelum dipakai, dan tidak mengubah draf menjadi rekam medis resmi secara otomatis. |

## Asumsi dan ketergantungan

- Pengembang menyediakan proyek Supabase serta runtime lokal untuk service Qwen ASR loopback dan Ollama loopback; penggunaan layanan cloud (seperti Supabase) dapat menimbulkan biaya.
- Implementasi awal MVP sempat memakai OpenAI API, tetapi sejak 2026-12-09 runtime aktif memakai service lokal loopback `Qwen3-ASR-0.6B` dan `Ollama` tanpa `OPENAI_API_KEY` ([ADR 0001](adr/0001-no-openai-api-private-ai-paths.md)); adapter OpenAI lama telah dihapus dari repo. Seleksi model ASR produksi dan migrasi penuh DX02 (B1.6–B1.8) tetap merupakan roadmap.
- Rekaman rapat yang panjang mungkin melewati batas 25 MB API transkripsi. MVP menolak file yang melewati batas; kompresi/pemecahan audio adalah pengembangan berikutnya.
- Browser meminta izin mikrofon. Kualitas suara dan format rekaman dapat berbeda antar browser.
- Pengguna memiliki izin untuk merekam dan memproses percakapan peserta.
- Penggunaan nyata yang menyentuh data kesehatan bergantung pada konteks, dasar pemrosesan, kebijakan organisasi, dan tinjauan regulasi/privasi; persetujuan merekam saja tidak diasumsikan menyelesaikan seluruh persyaratan. Draf konsultasi harus tetap ditinjau dokter sebelum dipakai atau dimasukkan ke sistem resmi.
