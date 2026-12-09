# Roadmap ASR mandiri YeziMimo

## Status dan keputusan

Implementasi awal MVP sempat menggunakan OpenAI File Transcription API (file adapter lama telah dihapus dari repo). Sejak 2026-12-09, runtime lokal MVP menggunakan service privat loopback `Qwen3-ASR-0.6B` tanpa `OPENAI_API_KEY` ([ADR 0001](adr/0001-no-openai-api-private-ai-paths.md)). Roadmap produksi (B1.6–B1.8) tetap menargetkan layanan Automatic Speech Recognition (ASR) yang dioperasikan YeziMimo berbasis model open-source terpilih yang di-host dan di-fine-tune sendiri; audio tidak akan dikirim ke API speech-to-text pihak ketiga pada arsitektur target.

Pengguna memilih `Qwen/Qwen3-ASR-0.6B` **model dasar** untuk uji lokal awal setelah checkpoint fine-tuned menurunkan hasil pada uji MEDISCO. Evaluasi kandidat, audit lisensi (`Qwen/Qwen3-ASR-0.6B` Apache-2.0 vs `openai/whisper-large-v3-turbo` MIT; `facebook/seamless-m4t-v2-large` ditolak karena CC-BY-NC-4.0), ambang pra-registrasi, arsitektur serving/rollback, dan status `TERHALANG` benchmark head-to-head pada hardware target dicatat di [laporan seleksi B1.6](b1.6-asr-selection.md) bersama evaluator otomatis `scripts/asr-benchmark.ts`. Rencana ini tidak mengasumsikan kita melatih seluruh model dari bobot awal. Bukti eksperimen dan artefak lokal ada di [persiapan uji Qwen dasar](asr-base-local-trial.md).

Model teks untuk menghasilkan ringkasan/notulen adalah alur yang berbeda. Pada runtime 2026-12-09, worker mengirim transkrip ke **Ollama lokal loopback** (bukan OpenAI Notes API). Kebijakan model teks untuk transkrip kesehatan dicatat di [discovery B1.5](b1.5-discovery.md): pengiriman transkrip kesehatan ke model teks eksternal pihak ketiga tetap `TERHALANG`, dan self-hosting ASR/Ollama lokal saja tidak otomatis memenuhi persyaratan privasi/keamanan (mis. penyimpanan Supabase, akses, audit, dan retensi tetap wajib ditinjau).

## Arsitektur target

```mermaid
flowchart LR
    A[Audio berizin] --> S[Supabase private Storage]
    S --> W[Node worker]
    W --> P[ASR service privat]
    P --> M[Model ASR open-source terpilih]
    G[Kamus istilah terkurasi] --> P
    P --> T[Transkrip mentah + segmen/confidence bila didukung]
    T --> W
    W --> DB[(PostgreSQL jobs/hasil)]
    W --> N[Model teks untuk draf notulen]
    N --> DB
    D[Dataset berizin + anotasi ahli] --> F[Pipeline fine-tuning/evaluasi]
    F --> M
```

ASR service hanya dapat diakses worker melalui jaringan privat dan autentikasi service-to-service. Jangan menyediakan endpoint publik tanpa kontrol akses, batas unggahan, dan rate limiting. Audio diproses di layanan tersebut; log hanya memuat ID job, versi model, durasi proses, dan kode kegagalan.

## Stack target yang diusulkan

| Bagian | Target | Keputusan yang masih perlu dibuat |
| --- | --- | --- |
| Training dan evaluasi | Python + PyTorch; pipeline terpisah dari aplikasi Next.js | Pilih model dasar dan pustaka fine-tuning setelah benchmark dan pemeriksaan lisensi. |
| Model | Model ASR open-source yang mendukung Bahasa Indonesia dan dapat di-host/fine-tune | Uji akurasi, domain adaptation, latensi, ukuran model, biaya GPU, lisensi, serta kemampuan inference pada hardware yang tersedia. |
| Serving | Container privat pada compute yang dapat menjalankan model terpilih; worker Node mengirim job ke service | Pilih GPU/CPU, provider hosting, endpoint internal, autentikasi, autoscaling, dan target latensi berdasarkan beban uji. |
| Penyimpanan audio/job | Supabase private Storage dan PostgreSQL yang sudah ada | Pertahankan RLS, path owner-scoped, retry, status persisten, dan kebijakan penghapusan. |
| Adaptasi istilah | Lexicon/domain glossary dan teknik decoding/fine-tuning yang sesuai model | Jangan mengandalkan satu teknik sampai diuji terhadap istilah yang tidak diucapkan. |
| Notulen | Model teks terpisah dari ASR | Tentukan aliran data yang disetujui untuk transkrip sensitif sebelum pilot. |

Ini adalah target roadmap, bukan klaim bahwa service/model tersebut sudah ada. B1.6 dapat mengubah framework serving atau model berdasarkan hasil benchmark; batas produk bahwa audio tidak dikirim ke API speech pihak ketiga tetap berlaku.

## Dataset dan siklus model

1. Inventarisasi korpus Bahasa Indonesia yang lisensinya mengizinkan training, serta variasi aksen, noise, code-switching, mikrofon, dan kondisi rapat.
2. Tambahkan materi kesehatan hanya dengan sumber, hak, izin, serta proses anonimisasi/de-identifikasi yang dapat dibuktikan. Jangan memakai percakapan nyata pasien untuk training secara default.
3. Buat transkrip acuan melalui anotator terlatih; minta tenaga kesehatan meninjau ejaan istilah khusus. Catat pedoman tanda baca, angka, singkatan, kode-switching, dan kata yang tidak dapat dipahami.
4. Pisahkan train/validation/test berdasarkan pembicara dan sesi agar audio dari orang atau percakapan yang sama tidak bocor lintas set.
5. Simpan manifest data, lisensi/persetujuan, versi anotasi, preprocessing, konfigurasi training, checkpoint, serta hasil evaluasi di penyimpanan akses-terbatas. Dataset dan audio rahasia tidak masuk Git atau log.
6. Bandingkan model dasar sebelum fine-tuning dengan setiap checkpoint hasil fine-tuning. Pertahankan baseline dan rollback model jika hasil di domain umum atau istilah kritis memburuk.

Kamus istilah harus diberi scope berdasarkan bahasa, spesialisasi medis, dan versi. Adaptasi model tidak boleh menyisipkan istilah yang hanya ada di kamus. Setiap perubahan kamus/model perlu dievaluasi kembali pada holdout yang tidak dipakai untuk training.

## Metrik dan kriteria penerimaan

Sebelum melihat hasil benchmark, reviewer menetapkan ambang per domain dan tipe audio. Laporan minimal meliputi:

- WER dan CER pada rapat umum, rapat tim kesehatan, konsultasi pasien–dokter, dan kelompok kondisi audio secara terpisah.
- Recall istilah khusus yang benar-benar diucapkan, substitusi istilah, penghapusan, dan false insertion istilah yang tidak terdengar.
- Hasil menurut aksen, code-switching, noise, jumlah pembicara, dan kualitas mikrofon; jangan menyembunyikan kelompok yang performanya lebih rendah di angka rata-rata.
- Latensi per durasi audio, throughput worker, penggunaan memori/VRAM, biaya compute, error rate, dan pemulihan job.
- Penilaian reviewer profesional pada contoh, termasuk atribusi pembicara dan apakah konteks kalimat cukup untuk membedakan istilah yang mirip.

Transkrip mentah tetap menjadi output ASR yang immutable. Koreksi dan konfirmasi manusia disimpan sebagai revisi terpisah. Confidence score, bila model menyediakannya, bukan probabilitas terkalibrasi dan tidak menggantikan pemeriksaan manusia.

## Risiko operasional

- Model berukuran besar dapat memerlukan GPU dan menambah biaya deployment; ukur sebelum mengunci hosting.
- Fine-tuning pada sampel kecil dapat menurunkan generalisasi atau meningkatkan false insertion; pertahankan baseline dan holdout.
- Dataset kesehatan dapat memuat data pribadi spesifik; tinjau hak, dasar pemrosesan, akses, retensi, penghapusan, dan syarat penyedia sebelum mengumpulkan.
- Jika ASR mandiri gagal, job berstatus gagal dan dapat dicoba kembali. Jangan diam-diam beralih ke API speech pihak ketiga.
- Model baru hanya dapat dirilis setelah evaluasi per domain, review ahli, provenance model/data, dan prosedur rollback tercatat.

## Referensi repo

- [Backlog B1.5–B1.12](backlog.md)
- [Perluasan domain dan batas penggunaan](domain-expansion.md)
- [Arsitektur aplikasi saat ini dan target](architecture.md)
- [Discovery B1.5: alur data, model teks, dan gerbang privasi](b1.5-discovery.md)
- [Panduan transkripsi OpenAI (referensi historis implementasi MVP awal)](https://developers.openai.com/api/docs/guides/speech-to-text)
