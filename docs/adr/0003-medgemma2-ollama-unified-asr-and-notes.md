# ADR 0003: Menggunakan MedGemma 2 (E4B) pada Ollama untuk ASR dan Pembuatan Notulen

**Tanggal:** 2026-12-09  
**Status:** Diterima (arahan pemilik proyek; evaluasi kualitas Bahasa Indonesia B1.6 tetap wajib dijalankan)

## Konteks

Sebelumnya runtime lokal MVP memisahkan dua layanan AI lokal: service Python `Qwen3-ASR-0.6B` untuk transkripsi audio dan `Ollama` (`llama3.2`) untuk draf notulen ([ADR 0001](0001-no-openai-api-private-ai-paths.md)). Pada Desember 2026, Google merilis **MedGemma 2 (E4B)** di Ollama (`https://ollama.com/library/medgemma2`), model multimodal ringkas (~4B, ~6,6–7,5 GB terkuantisasi) yang mendukung input **audio native (hingga 30 detik @ 16 kHz)**, teks, dan gambar dalam satu runtime Ollama.

## Keputusan

1. **Model tunggal Ollama (`medgemma2`):** Proyek beralih menggunakan `medgemma2` (varian paling ringan, `medgemma2:latest` / `E4B`) pada Ollama untuk seluruh pemrosesan AI (transkripsi ASR melalui `src/lib/worker/ollama-transcription.ts` maupun pembuatan draf notulen melalui `src/lib/worker/ollama-summary.ts`).
2. **Penyimpanan bobot lokal:** Bobot Ollama disimpan di SSD eksternal `/Volumes/HowSSD/Model/ollama` (`OLLAMA_MODELS=/Volumes/HowSSD/Model/ollama`).
3. **Opsi Google Colab (tanpa beban laptop):** Untuk uji data sintetis atau benchmark publik berizin, `medgemma2` (E4B) dapat dijalankan pada **Google Colab (GPU Tesla T4 15 GB)** dan dihubungkan ke worker lokal melalui tunnel privat yang dipetakan ke `127.0.0.1:11434`, sehingga worker tetap menegakkan kebijakan loopback-only (`normalizeOllamaUrl`). **Dilarang keras** mengirim data pasien nyata ke Google Colab (`NO-GO`).
4. **Pemecahan audio ≤30 detik:** Karena batas klip audio native E4B adalah 30 detik @ 16 kHz, audio yang lebih panjang harus dipecah menjadi segmen ≤30 detik sebelum dikirim ke `medgemma2`.

## Konsekuensi dan Batas

- **Lisensi:** `medgemma2` menggunakan **Google HAI-DEF Terms of Use** (bukan lisensi OSI seperti Apache-2.0/MIT). Syarat ini melarang keluaran mentah digunakan langsung untuk diagnosis atau terapi klinis tanpa verifikasi independen—selaras dengan aturan draf YeziMimo, tetapi tim wajib mematuhi HAI-DEF Terms sebelum distribusi/produksi.
- **Evaluasi B1.6 belum otomatis lulus:** Pergantian model ini tidak menggantikan bukti benchmark Bahasa Indonesia (WER, CER, recall istilah, false insertion, RTF, VRAM). Status AC3 pada [docs/b1.6-asr-selection.md](../b1.6-asr-selection.md) tetap `TERHALANG` sampai benchmark `medgemma2` pada data berizin/sintetis selesai dicatat.
