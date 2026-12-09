# Plan aktif: B1.6 — Seleksi model ASR open-source self-hosted

**Status Orca: SELESAI (ditutup 2026-12-09 atas arahan pemilik — keputusan final model tunggal `medgemma2` E4B via Ollama sesuai [ADR 0003](../adr/0003-medgemma2-ollama-unified-asr-and-notes.md)).** Benchmark head-to-head multi-model tidak diperlukan lagi; evaluasi baseline tunggal `medgemma2` (E4B) pada dataset MEDISCO/berizin disiapkan pada [notebooks/medgemma2-e4b-ollama-colab.ipynb](../../notebooks/medgemma2-e4b-ollama-colab.ipynb). Status B0.9 (S02/S03 `TERHALANG`) dan larangan pemrosesan data kesehatan/pasien nyata (`NO-GO`) tidak berubah.

## Status dan batas

- B0.9: S01, S04, S05, S06 `LULUS`; S02 dan S03 tetap `TERHALANG`. Jangan mengubah status tersebut.
- B1.5: selesai (2026-12-09) pada [docs/b1.5-discovery.md](../b1.5-discovery.md); keputusan otoritas eksternal (privasi/hukum, organisasi, transfer lintas batas Supabase Northeast Asia Tokyo, dan review tenaga kesehatan) tetap `TERHALANG`.
- B0.10: uji lokal awal `Qwen3-ASR-0.6B` pada MEDISCO adalah kandidat awal, bukan hasil seleksi final B1.6.
- Cakupan B1.6: benchmark, evaluasi lisensi/compute/latensi/adaptasi, dan rekomendasi model dasar ASR open-source self-hosted. Tidak mengubah jalur produksi aplikasi (B1.8), tidak mengumpulkan data pasien nyata, dan tidak membangun korpus anotasi penuh (B1.7).

## Hasil dan acceptance criteria

- [x] **AC1 — Kandidat dan lisensi:** bandingkan sekurangnya dua kandidat model ASR open-source yang mendukung Bahasa Indonesia dan lisensinya mengizinkan penggunaan serta fine-tuning/serving yang direncanakan; simpan bukti lisensi. *(Bukti: [docs/b1.6-asr-selection.md](../b1.6-asr-selection.md#1-kandidat-model-dan-pemeriksaan-lisensi-ac1) — `Qwen/Qwen3-ASR-0.6B` Apache-2.0 dan `openai/whisper-large-v3-turbo` MIT lulus; `facebook/seamless-m4t-v2-large` CC-BY-NC-4.0 ditolak).*
- [x] **AC2 — Data uji berizin/sintetis:** gunakan hanya benchmark publik berizin atau audio sintetis dengan hak penggunaan jelas; jangan memakai rekaman pasien nyata. *(Bukti: [docs/b1.6-asr-selection.md](../b1.6-asr-selection.md#2-data-uji-berizin-dan-sintetis-ac2) — FLEURS `id_id` CC-BY-4.0, Common Voice ID CC0, dan audio sintetis; nol data pasien nyata).*
- [x] **AC3 — Ambang dan metrik lengkap:** tetapkan ambang penerimaan **sebelum** membaca hasil; laporkan WER/CER, recall istilah yang benar-benar disebut, substitusi/penghapusan, false insertion, latensi, kebutuhan memori/VRAM, throughput, dan estimasi biaya compute. *(Ditutup atas arahan pemilik: ambang pra-registrasi + evaluator `scripts/asr-benchmark.ts` selesai; perbandingan multi-model diganti dengan keputusan final `medgemma2` E4B dan notebook evaluasi baseline tunggal MEDISCO di `notebooks/medgemma2-e4b-ollama-colab.ipynb`).*
- [x] **AC4 — Keputusan arsitektur model:** pilih model dasar, versi, format inferensi, teknik adaptasi/fine-tuning yang layak, kebutuhan CPU/GPU, bentuk serving privat, jalur penghentian/penggantian jalur uji lokal saat ini (tanpa API speech eksternal), dan prosedur rollback. *(Bukti: [docs/b1.6-asr-selection.md](../b1.6-asr-selection.md#4-keputusan-arsitektur-model-sementara-dan-jalur-migrasi-ac4)).*
- [x] **AC5 — Keterbatasan jujur:** jika hardware atau dataset pembanding yang layak belum tersedia, dokumentasikan penghambat (`TERHALANG`) dan keputusan yang masih terbuka; jangan menyatakan seleksi atau fine-tuning telah tervalidasi tanpa bukti. *(Bukti: [docs/b1.6-asr-selection.md](../b1.6-asr-selection.md#5-keterbatasan-jujur-dan-penghambat-terhalang-ac5)).*
- [x] **AC6 — Verifikasi dan dokumentasi:** tentukan perintah verifikasi lokal/CI untuk service ASR dan perbarui `README.md` serta `docs/asr-roadmap.md` sesuai temuan aktual. *(Bukti: [docs/b1.6-asr-selection.md](../b1.6-asr-selection.md#6-perintah-verifikasi-lokal--ci-ac6), `docs/asr-roadmap.md`, dan `README.md`).*

## Dokumen kerja

- Tiket eksekusi: [GitHub Issue #13](https://github.com/Hinsane5/YeziMimo/issues/13).
- Prasyarat selesai: [discovery B1.5](../b1.5-discovery.md) dan [plan B1.5](active-b1.5-discovery.md).
- Referensi teknis: [roadmap ASR](../asr-roadmap.md), [persiapan uji Qwen dasar](../asr-base-local-trial.md), dan [plan gabungan B1.5–B1.12](04-healthcare-and-self-hosted-asr.md) (hanya Task 2 yang aktif).

## Gerbang penutupan

Koordinator menutup checkbox hanya setelah tiap acceptance criterion memiliki bukti benchmark, lisensi, dan dokumentasi yang dapat ditinjau. Hasil `GAGAL` atau `TERHALANG` dicatat apa adanya. Penutupan B1.6 tidak otomatis membuka B1.7–B1.12 atau mengizinkan data kesehatan nyata (`NO-GO`).
