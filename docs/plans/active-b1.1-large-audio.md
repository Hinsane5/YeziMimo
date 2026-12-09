# Plan B1.1 — Dukungan audio >25 MB melalui pemecahan segmen

- **Backlog ID:** B1.1 ([Issue #9](https://github.com/Hinsane5/YeziMimo/issues/9))
- **Status:** Aktif (dibuka atas arahan pemilik pada 2026-12-09)
- **Keputusan desain:**
  - Batas maksimum ukuran file audio dinaikkan dari 25 MB menjadi **100 MB** (`104857600` byte) secara konsisten di client, server, Supabase Storage bucket `meeting-audio`, tabel `meetings`, dan RPC `finalize_meeting_audio`.
  - Audio >25 MB diunggah utuh melalui TUS ke Storage private, lalu dipecah oleh Node worker menggunakan `ffmpeg` menjadi segmen berurutan (mono 16 kHz WAV dengan overlap kecil) sebelum dikirim satu per satu ke service Qwen ASR loopback.
  - Hasil transkrip dan `speaker_segments` (dengan penyesuaian offset timestamp per segmen) digabungkan berurutan tanpa kehilangan konteks.
  - Job worker tetap idempoten, menghormati `AbortSignal`/lease, dan membersihkan file sementara setelah selesai atau gagal.

## Checklist

- [x] Migrasi Supabase menaikkan batas `audio_size`, `meeting-audio.file_size_limit`, dan `finalize_meeting_audio` ke 100 MB.
- [x] Validasi client, server, dan UI diperbarui ke 100 MB dengan penolakan server sebagai otoritas akhir.
- [x] Worker memecah audio >25 MB via `ffmpeg`, mentranskripsi tiap segmen berurutan, dan menggabungkan transkrip + offset `speaker_segments`.
- [x] Test unit, `typecheck`, dan `lint` lulus tanpa kredensial layanan eksternal.
