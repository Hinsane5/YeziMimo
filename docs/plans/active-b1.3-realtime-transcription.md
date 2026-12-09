# Plan B1.3 — Transkripsi langsung (realtime) via WebSocket privat

- **Backlog ID:** B1.3 ([Issue #11](https://github.com/Hinsane5/YeziMimo/issues/11))
- **Discovery:** [docs/b1.3-discovery.md](../b1.3-discovery.md)
- **Status:** Aktif (dibuka atas arahan pemilik pada 2026-12-09)
- **Keputusan desain:**
  - Audio hanya dari mikrofon browser (`getUserMedia()`), selaras batas produk MVP/B1.3.
  - Live transcript adalah pratinjau sementara di UI; saat rekaman selesai, audio utuh tetap diunggah dan diproses ulang oleh worker sehingga `raw_transcript` dan `edited_transcript` tetap konsisten.
  - Node WebSocket gateway terpisah (`npm run ws`, default `ws://127.0.0.1:8766`) meneruskan potongan audio ke `QWEN_ASR_URL` loopback secara serial dengan *drop-if-busy* backpressure (selaras ADR-0001).
  - Autentikasi WebSocket memakai short-lived HMAC ticket dari `POST /api/meetings/[id]/realtime-ticket` yang memeriksa sesi Supabase dan kepemilikan rapat.
  - Kegagalan WebSocket/ASR tidak pernah menghentikan perekaman lokal di browser.

## Checklist

- [x] Discovery B1.3 dan arsitektur WebSocket privat disepakati dan dicatat di `docs/b1.3-discovery.md`.
- [x] Modul penandatanganan/verifikasi short-lived HMAC ticket dan Route Handler `POST /api/meetings/[id]/realtime-ticket` teruji.
- [x] Node WebSocket gateway (`scripts/ws-gateway.ts` + modul handler) dengan backpressure *drop-if-busy* dan integrasi `QWEN_ASR_URL` teruji.
- [x] UI perekam mikrofon menampilkan pratinjau transkrip langsung via WebSocket tanpa mengganggu perekaman lokal atau alur unggah/worker final.
- [x] Test unit, `typecheck`, dan `lint` lulus tanpa kredensial layanan eksternal.
