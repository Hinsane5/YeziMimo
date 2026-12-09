# Panggilan suara/video dalam aplikasi via WebRTC dengan signaling privat

YeziMimo memperluas batas produk untuk rapat umum (non-kesehatan) dengan mendukung panggilan suara/video di dalam aplikasi menggunakan **WebRTC mesh (peer-to-peer)** untuk kelompok kecil (maks. 4–6 peserta) dan **Node WebSocket signaling server privat** dengan autentikasi short-lived HMAC ticket. Media audio direkam di sisi host dengan indikator serta pemberitahuan eksplisit kepada seluruh peserta, lalu diunggah ke bucket private `meeting-audio` untuk diproses oleh worker batch yang sudah ada tanpa mengirim audio ke layanan video call atau speech-to-text pihak ketiga. Ruang panggilan ini tetap tidak diizinkan untuk konsultasi pasien–dokter atau data kesehatan nyata (`NO-GO` sesuai discovery B1.5).

## Considered Options

- **WebRTC Mesh (P2P) + Signaling WebSocket privat (Dipilih untuk Fase 1)**: tidak membutuhkan media server berat di sisi server, media terenkripsi DTLS-SRTP antar-peer, selaras dengan arah kontrol data privat pada [ADR 0001](0001-no-openai-api-private-ai-paths.md), serta memanfaatkan pola Node WebSocket gateway dan short-lived HMAC ticket yang sudah ada di B1.3. Trade-off: terbatas untuk kelompok kecil (maks. 4–6 peserta), rekaman bergantung pada sesi host, dan jaringan ketat membutuhkan TURN self-hosted (`coturn`).
- **Self-hosted SFU seperti LiveKit OSS (Dicatat sebagai jalur migrasi Fase 2)**: mendukung lebih banyak peserta dan perekaman sisi server (egress), tetapi menambah beban operasional dan infrastruktur media server yang belum dibutuhkan sebelum validasi penggunaan awal.
- **SaaS video/audio call pihak ketiga seperti Daily, Twilio, atau Zoom SDK (Ditolak)**: mempercepat integrasi, tetapi mengalirkan media/metadata melalui vendor pihak ketiga dan bertentangan dengan prinsip kontrol data privat proyek.

## Consequences

- Batas produk di `AGENTS.md` dan dokumen terkait diperbarui khusus untuk ruang lingkup **rapat umum B1.4**; alur rekaman mikrofon dan unggahan file untuk rapat di luar aplikasi tetap didukung penuh.
- Implementasi B1.4 wajib menyediakan pemberitahuan perekaman sebelum bergabung, indikator perekaman aktif yang tersinkronisasi ke semua peserta, tautan undangan bertoken yang dapat dicabut pemilik rapat, dan batas jumlah peserta di signaling server.
- Rekaman akhir tetap masuk ke alur penyimpanan private Storage (`meeting-audio`), RLS pemilik rapat, worker transkripsi/notulen, serta penghapusan tuntas (`delete_meeting_and_schedule_audio_cleanup`); `raw_transcript` dan `edited_transcript` tetap terpisah.
- Penggunaan panggilan dalam aplikasi untuk rapat tim kesehatan atau konsultasi pasien–dokter tetap `TERHALANG` / `NO-GO` sampai gerbang privasi, audit akses, retensi, dan persetujuan organisasi pada B1.5/B1.10/B1.11 terpenuhi.
