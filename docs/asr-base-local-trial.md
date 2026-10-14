# Persiapan uji lokal Qwen3-ASR-0.6B

**Amandemen 2026-10-14:** pemilik membuka [B0.10 uji transkripsi saja](plans/active-qwen-transcription-trial.md) melalui aplikasi tanpa OpenAI. Paragraf berstatus/gerbang di bawah adalah catatan keputusan sebelumnya dan tidak mengizinkan B1.5–B1.8; B0.9 tetap `TERHALANG`. Kriteria uji baru ada di [T01–T06](qwen-transcription-acceptance.md).

**Status 2026-10-14: persiapan; belum terhubung ke aplikasi.** Pengguna memilih model dasar `Qwen/Qwen3-ASR-0.6B` untuk uji awal. Ini keputusan model **eksperimen lokal**, belum menyelesaikan seleksi B1.6, implementasi B1.8, atau penerimaan aplikasi. [Plan aktif](plans/README.md) tetap B0.9.

## Alasan memakai model dasar pada uji awal

Eksperimen MEDISCO membandingkan model dasar dengan checkpoint fine-tuned `checkpoint-23` pada 98 audio uji setelah `female/050` dan `male/128` dikeluarkan karena acuan tidak sesuai audio menurut audit. Angka berikut berasal dari keluaran Colab pengguna, bukan pengujian aplikasi:

| Metrik gabungan | Model dasar | Checkpoint-23 |
| --- | ---: | ---: |
| WER, 1.261 kata acuan | 84/1.261 = 6,7% | 116/1.261 = 9,2% |
| Recall istilah persis, 311 istilah acuan | 264/311 = 84,9% | 246/311 = 79,1% |
| Indikasi sisipan otomatis | 0 | 7 |

Indikasi sisipan belum diaudit dengan mendengar semua audio. Sepuluh contoh dengan kenaikan WER terbesar memperlihatkan perubahan isi seperti `fibroma` menjadi `fibromyalgia` dan hilangnya `topikal`. Pada validasi yang hanya berisi 10 audio dari satu pembicara, checkpoint-23 justru mencapai WER 13/137 = 9,5% dibanding dasar 23/137 = 16,8%; validasi kecil itu tidak menghapus penurunan pada uji yang lebih luas. Lima belas pasangan audio–transkrip latih acak telah didengar dan dinyatakan sesuai, tetapi seluruh 180 pasangan belum diaudit. Jangan melatih ulang dengan audio uji yang telah dipakai untuk diagnosis kesalahan.

## Artefak lokal dan batas data

- Model dasar berada di SSD eksternal pada `/Volumes/HowSSD/Model/qwen3`. Pada 2026-10-14, `config.json`, `model.safetensors`, `preprocessor_config.json`, `tokenizer_config.json`, `vocab.json`, dan `merges.txt` tersedia. SHA-256 `model.safetensors`: `79d6cbd4c98c7bbffe9db2edac07f56cd6637d0d5944b27f6c2b8353840323ea`. Kartu model lokal menyebut lisensi Apache-2.0; penggunaan akhir masih mengikuti pemeriksaan B1.6.
- Salinan `checkpoint-23` di `/Volumes/HowSSD/Model/YeziMimo(SR)` tidak memiliki berkas bobot model. Arsip ZIP yang diperiksa juga tidak memuat bobot; checkpoint ini tidak dapat dijalankan dari salinan SSD tersebut.
- Bobot, audio, transkrip, dataset, dan token tidak masuk Git atau prompt pekerja. Path SSD ini hanya berlaku pada host yang memasangnya; worktree Orca pada host lain harus memverifikasi aksesnya sendiri.
- Python pada host ini belum memiliki `torch`, `qwen_asr`, `fastapi`, atau `soundfile` pada interpreter `python3` yang diperiksa. Tidak ada klaim bahwa inferensi lokal sudah berhasil.

## Bentuk sambungan yang direncanakan

Setelah dependensi backlog terpenuhi, Node worker tetap mengambil audio dari Supabase Storage privat dan mengirim byte audio ke service ASR privat yang menjalankan model dasar pada host yang punya SSD dan compute memadai. Service memvalidasi ukuran/format, membutuhkan autentikasi antarlayanan, mengembalikan transkrip mentah serta identitas model, dan tidak menulis audio atau transkrip ke log. Worker mempertahankan lease, idempotensi, retry, dan pemisahan `raw_transcript` dari edit pengguna. Jika ASR internal gagal, job gagal dengan pesan aman; tidak ada fallback ke API speech-to-text eksternal.

Model teks untuk notulen adalah jalur terpisah. MVP saat ini masih memakai OpenAI untuk transkripsi **dan** notulen. Sebelum audio/transkrip kesehatan nyata diproses, B1.5 harus memutuskan alur teks dan kontrol datanya. Uji awal yang disiapkan di sini hanya untuk data sintetis atau berizin yang sesuai dengan gerbang proyek.

## Gerbang dan bukti sebelum dispatch Orca

1. **B0.9:** siapkan proyek Supabase uji, semua migrasi, dua akun, rahasia layanan pada lingkungan privat, dan tiga rekaman berizin beserta acuan manual. Jalankan S01–S06 dan catat hasil `LULUS`, `GAGAL`, atau `TERHALANG` dengan bukti di lokasi privat. Saat dokumen ini ditulis, `SUPABASE_SERVICE_ROLE_KEY` dan `OPENAI_API_KEY` pada `.env.local` masih kosong; jangan salin nilainya ke dokumen atau Orca.
2. **B1.5:** putuskan cakupan data kesehatan dan apakah transkripnya boleh dikirim ke model teks eksternal. Tanpa keputusan ini, jangan membuka alur kesehatan nyata.
3. **B1.6:** benchmark model dasar terhadap sekurangnya satu kandidat lain, termasuk lisensi, WER/CER, recall istilah, false insertion, latensi, memori, dan kebutuhan hosting. Catat versi model, metode inferensi, dan rollback. Keputusan pengguna untuk uji awal bukan penerimaan B1.6.
4. **B1.7:** siapkan data uji dan anotasi berizin yang dipisah pembicara/sesi. Sediakan holdout baru untuk keputusan akhir, karena MEDISCO/test sudah dipakai untuk menganalisis kesalahan eksperimen.
5. **B1.8:** implementasikan dan uji service privat serta penggantian pemanggilan transkripsi di worker tanpa fallback eksternal, termasuk autentikasi, format audio, kegagalan, versi model, dan retry. Baru setelah itu uji alur aplikasi end-to-end dengan data yang diizinkan.

## Paket tugas saat plan masing-masing aktif

Koordinator memberi satu pemilik per file/komponen, memastikan dokumen plan dan aturan sudah ada dalam commit dasar, lalu memakai `orca orchestration` untuk pekerjaan yang diawasi. Paket di bawah **belum boleh didispatch sekarang**:

| ID | Cakupan pekerja | Bukti penerimaan |
| --- | --- | --- |
| B0.9 | Kesiapan layanan dan rekaman uji; isi lembar `docs/manual-acceptance.md` tanpa rahasia/isi audio | S01–S06 benar-benar dinilai atau tetap `TERHALANG` dengan alasan spesifik |
| B1.5 | Discovery alur rapat kesehatan/konsultasi dan keputusan jalur teks | Keputusan dan reviewer berwenang tercatat; tidak ada klaim persetujuan rekaan |
| B1.6 | Benchmark Qwen dasar dan kandidat lain, pemeriksaan lisensi/compute | Metrik per kondisi, model/version, kebutuhan serving, rollback, dan keputusan terdokumentasi |
| B1.7 | Manifest data dan prosedur anotasi/split | Hak penggunaan serta pemisahan pembicara/sesi dapat diperiksa tanpa membuka data sensitif |
| B1.8 service | Service Python privat dan verifikasi inferensi dengan audio sintetis/berizin | Autentikasi, validasi input, kegagalan aman, model/version, latensi; tanpa log isi audio/transkrip |
| B1.8 worker | Adapter Node dan integrasi job/Storage; jangan ubah file service pada saat yang sama | Tidak ada panggilan speech-to-text eksternal/fallback; lease, retry, raw/edit, dan tes end-to-end terbukti |

Koordinator meninjau setiap hasil dan baru menandai checkbox plan bila acceptance criteria terpenuhi. Lint, typecheck, atau unit test saja tidak membuktikan model tersambung ke aplikasi.
