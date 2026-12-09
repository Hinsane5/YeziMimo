# Plan aktif: B1.0 — Label pembicara otomatis

**Status Orca: aktif berdampingan dengan B1.6.** Dibuka atas arahan pemilik pada 2026-12-09 untuk menambahkan dukungan pelabelan dan segmentasi pembicara otomatis pada Rapat umum sesuai [Issue #8](https://github.com/Hinsane5/YeziMimo/issues/8) dan [ADR 0001](../adr/0001-no-openai-api-private-ai-paths.md).

## Spec teknis yang disepakati

1. **Jalur privat/lokal tanpa OpenAI API (ADR-0001):**
   - Service ASR lokal (`QWEN_ASR_URL`) dapat mengembalikan array `segments` opsional (`{ speaker: string, start_sec: number, end_sec: number, text: string }[]`) di samping `text`.
   - Jika service ASR belum mengembalikan `segments`, worker tetap memproses transkrip teks biasa secara aman (graceful fallback, `raw_speaker_segments = null`) tanpa gagal dan tanpa fallback ke API eksternal.
   - Label pembicara bersifat anonim default (mis. `Pembicara 1`, `Pembicara 2`); sistem tidak menyimpulkan identitas orang dari suara.
2. **Pemisahan data mentah dan revisi pengguna:**
   - `raw_speaker_segments` (JSONB, immutable setelah transkripsi) menyimpan segmen pembicara mentah dari ASR terpisah dari `raw_transcript`.
   - `edited_speaker_segments` (JSONB) menyimpan revisi pengguna (termasuk penggantian nama label pembicara seperti `Pembicara 1` -> `Budi` dan penyuntingan teks segmen) melalui RPC `save_meeting_edits` yang terautentikasi dan memeriksa kepemilikan rapat.
   - `raw_transcript` dan `raw_speaker_segments` tidak pernah ditimpa oleh edit pengguna.
3. **UI dan ekspor:**
   - Halaman detail rapat menampilkan segmen pembicara dengan penanda draf, memungkinkan pengguna mengganti label pembicara (rename batch per pembicara) dan mengedit segmen, serta meninjau perbandingan dengan data mentah.
   - Ekspor Markdown/teks menyertakan label pembicara dari segmen aktif (hasil revisi bila ada, atau segmen mentah) bila tersedia.

## Acceptance criteria

- [x] **AC1 — Kontrak ASR & worker:** Worker mem-parsing dan memvalidasi `segments` opsional dari service ASR lokal (`services/qwen-asr/diarization.py` + `service.py`), menyimpan `raw_speaker_segments` secara atomik bersama `raw_transcript`, dan tetap lulus dengan graceful fallback bila `segments` tidak dikembalikan.
- [x] **AC2 — Skema & RLS:** Migrasi `20261209000000_speaker_segments.sql` menambahkan `raw_speaker_segments` dan `edited_speaker_segments` pada `meetings`, menjaga kolom mentah tidak dapat ditulis langsung oleh klien, dan memperbarui RPC `complete_transcription_job` serta `save_meeting_edits` (diverifikasi pada PostgreSQL 17).
- [x] **AC3 — UI tinjauan & rename label:** Pengguna dapat meninjau segmen pembicara pada contoh multi-pembicara, mengganti label pembicara, dan menyimpan revisi tanpa mengubah `raw_transcript` maupun `raw_speaker_segments`.
- [x] **AC4 — Ekspor & kualitas:** Ekspor Markdown/teks mendukung segmen pembicara; `npm run lint`, `npm run typecheck`, 96/96 tes JS/TS+PostgreSQL, dan 10/10 tes Python `qwen-asr` lulus tanpa kredensial eksternal; selaras dengan ADR-0001.

## Dokumen kerja

- Tiket eksekusi: [GitHub Issue #8](https://github.com/Hinsane5/YeziMimo/issues/8).
- Arsitektur: [docs/architecture.md](../architecture.md), [ADR 0001](../adr/0001-no-openai-api-private-ai-paths.md).
