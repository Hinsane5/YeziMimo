# Plan B1.4 — Rapat panggilan suara/video di dalam aplikasi

- **Backlog ID:** B1.4 ([Issue #12](https://github.com/Hinsane5/YeziMimo/issues/12))
- **Discovery:** [docs/b1.4-discovery.md](../b1.4-discovery.md)
- **ADR:** [ADR 0002 — Panggilan suara/video dalam aplikasi via WebRTC dengan signaling privat](../adr/0002-in-app-audio-video-calls-webrtc-private-signaling.md)
- **Status:** Aktif — Fase 1 (WebRTC mesh + signaling privat + perekaman sisi host) terimplementasi & teruji unit (2026-12-09)
- **Keputusan desain:**
  - Fase 1 memakai **WebRTC mesh (P2P)** untuk kelompok kecil (maks. 4–6 peserta, *audio-first*, video opsional) dengan **Node WebSocket signaling server privat** dan autentikasi short-lived HMAC ticket.
  - Tidak ada media/audio yang dikirim ke layanan video call atau speech-to-text pihak ketiga (selaras ADR-0001 dan ADR-0002).
  - Perekaman audio dilakukan di sisi host (`AudioContext` + `MediaStreamAudioDestinationNode` -> `MediaRecorder`) dengan pemberitahuan sebelum bergabung dan indikator perekaman aktif bagi seluruh peserta.
  - Rekaman akhir tetap diunggah ke Supabase private Storage (`meeting-audio`) dan diproses worker batch (`B0.4–B0.6`, `B1.0`, `B1.1`) agar `raw_transcript` dan `edited_transcript` tetap terpisah.
  - Ruang panggilan B1.4 hanya untuk **rapat umum**; konsultasi pasien–dokter dan data kesehatan nyata tetap `NO-GO`.

## Checklist

- [x] Discovery B1.4 (scope, arsitektur, trade-off, batas privasi dan penyimpanan rekaman) dicatat di `docs/b1.4-discovery.md`.
- [x] Keputusan arsitektur dicatat di `docs/adr/0002-in-app-audio-video-calls-webrtc-private-signaling.md`.
- [x] Modul short-lived HMAC ticket & manajemen tautan undangan ruang panggilan (buat/cabut oleh pemilik rapat) teruji.
- [x] Node WebSocket signaling server privat (SDP offer/answer, ICE candidate, kehadiran, batas peserta, event `recording_state`) teruji.
- [x] UI ruang panggilan WebRTC (*audio-first*, video opsional, pemberitahuan & indikator perekaman aktif, kontrol mute/kamera/keluar) dan perekaman sisi host terintegrasi ke alur unggah private Storage.
- [x] Test unit, `typecheck`, dan `lint` lulus tanpa kredensial layanan eksternal.
