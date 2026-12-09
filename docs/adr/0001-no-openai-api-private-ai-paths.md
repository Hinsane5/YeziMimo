# Tidak memakai OpenAI API untuk ASR maupun pembuatan notulen

YeziMimo tidak menggunakan OpenAI API baik untuk transkripsi audio (ASR) maupun untuk pembuatan draf notulen teks. Seluruh pemrosesan AI dijalankan melalui jalur privat/self-hosted (saat ini Qwen ASR lokal dan Ollama lokal pada runtime MVP) demi kontrol data dan persiapan privasi domain kesehatan; opsi pengiriman transkrip kesehatan ke model teks eksternal pihak ketiga mana pun tetap `TERHALANG` sampai ada tinjauan privasi dan kontrak resmi.

## Considered Options

- **OpenAI API (File Transcription API + Responses/Notes API)**: sempat digunakan pada implementasi awal dan masih menyisakan file adapter tidak terhubung di repo, tetapi ditolak karena mengirim audio/transkrip ke API pihak ketiga dan menyulitkan kontrol data untuk perluasan domain kesehatan.
- **Hybrid (ASR self-hosted + OpenAI Notes API)**: ditolak agar tidak ada ketergantungan OpenAI maupun kebocoran transkrip ke layanan teks eksternal.

## Consequences

- Dokumen produk dan arsitektur aktif tidak boleh lagi menyatakan bahwa runtime YeziMimo membutuhkan `OPENAI_API_KEY` atau memanggil OpenAI API; adapter OpenAI lama yang tersisa di repo akan dihapus pada tiket implementasi terpisah di luar discovery B1.5.
- Memilih jalur AI lokal/privat saja tidak otomatis memenuhi kepatuhan privasi/klinis: penyimpanan data (misalnya Supabase), kontrol akses, audit, retensi, dan seleksi model produksi (B1.6) tetap harus melewati gerbang masing-masing.
