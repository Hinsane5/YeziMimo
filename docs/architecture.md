# Arsitektur dan tech stack

**Amandemen B0.9 lokal tanpa OpenAI (2026-12-09):** Atas keputusan pemilik, proyek tidak menggunakan `OPENAI_API_KEY`. Node worker mengambil audio dari Storage private dan memegang lease/RPC, mengirim audio ke service ASR privat loopback (`Qwen3-ASR-0.6B`), menyelesaikan transkripsi melalui `complete_transcription_job` (yang secara atomik mengantrekan job `summarize`), lalu mengirim transkrip ke **Ollama lokal loopback** (`http://127.0.0.1:11434/api/chat`, default `llama3.2`) untuk menyusun draf notulen terstruktur (`notes_json`) dengan verifikasi kutipan bukti verbatim (`parseMeetingNotesDraft`). Tidak ada panggilan atau fallback ke OpenAI API. Riwayat uji B0.10 (transkripsi saja, T01–T05 lulus, T06 terhalang) tetap tersimpan di [plan selesai](plans/completed/04-qwen-transcription-trial.md).

## Keputusan inti

YeziMimo adalah aplikasi web pemrosesan **setelah percakapan**. MVP saat ini menerima rekaman rapat umum dari mikrofon browser atau unggahan file. Roadmap memperluasnya ke rapat tim kesehatan dan konsultasi pasien–dokter, dengan alur serta kontrol terpisah. Rapat/konsultasi tetap berlangsung di luar YeziMimo. Orca mengoordinasikan agen implementasi lokal, bukan layanan yang dipakai pengguna aplikasi.

## Diagram konteks

```mermaid
flowchart LR
    U[Pengguna] --> W[Next.js web app]
    W --> A[Supabase Auth]
    W --> D[Supabase PostgreSQL]
    W --> S[Supabase private Storage]
    W --> J[Job di PostgreSQL]
    K[Node worker] --> J
    K --> S
    K --> Q[Qwen ASR loopback]
    K --> L[Ollama loopback]
    K --> D
```

Diagram di atas menggambarkan jalur runtime aktif per 2026-12-09 (rapat umum, lokal tanpa OpenAI). Adapter OpenAI lama (`openai-transcription.ts`, `openai-summary.ts`) telah dihapus dari repositori sesuai [ADR 0001](adr/0001-no-openai-api-private-ai-paths.md). Target roadmap mengganti setup uji lokal ini dengan layanan ASR privat teruji (B1.6–B1.8); model teks pembuat notulen adalah alur terpisah yang kebijakannya dicatat pada [discovery B1.5](b1.5-discovery.md) dan [ADR 0001](adr/0001-no-openai-api-private-ai-paths.md).

## Arsitektur target ASR mandiri

```mermaid
flowchart LR
    U[Pengguna] --> W[Next.js web app]
    W --> S[Supabase private Storage]
    W --> J[(PostgreSQL job)]
    K[Node worker] --> J
    K --> S
    K --> A[ASR service privat]
    G[Kamus istilah per profil] --> A
    A --> M[Model ASR open-source terpilih]
    M --> A
    A --> K
    K --> D[(Transkrip mentah dan status)]
    K --> N[Model teks untuk draf notulen]
    N --> D
    C[Dataset berizin dan anotasi ahli] --> T[Pipeline Python/PyTorch]
    T --> M
```

Target ini belum diimplementasikan. Node worker tetap mengelola antrean dan mengirim audio ke endpoint ASR yang hanya dapat dijangkau lewat jaringan privat. Pipeline training/evaluasi terpisah memakai Python/PyTorch dan korpus yang hak serta izinnya dapat dibuktikan. Qwen3-ASR-0.6B dasar dipilih pengguna untuk uji lokal awal karena mengungguli checkpoint fine-tuned pada eksperimen MEDISCO, tetapi seleksi resmi model, serving, akselerator, dan lisensi tetap menunggu B1.6. Lihat [persiapan uji lokal](asr-base-local-trial.md). Diagram target tidak menggambarkan kode MVP yang sedang berjalan.

Kamus domain dan adaptasi istilah berjalan di dalam pipeline ASR yang di-host sendiri. Raw transcript tetap immutable; transkrip terkoreksi dan kandidat istilah disimpan terpisah. ASR tidak boleh diam-diam beralih ke API transkripsi eksternal bila service internal gagal.

Implementasi awal MVP sempat mengirim transkrip ke OpenAI Notes API; sejak 2026-12-09 runtime aktif mengirim transkrip ke **Ollama lokal loopback** tanpa `OPENAI_API_KEY` ([ADR 0001](adr/0001-no-openai-api-private-ai-paths.md)). Pengiriman transkrip kesehatan ke model teks eksternal pihak ketiga mana pun tetap `TERHALANG` sampai tinjauan privasi, kontrak/DPA, dan persetujuan organisasi selesai. Penggunaan Ollama lokal sendiri juga tidak otomatis memenuhi persyaratan data kesehatan (penyimpanan Supabase, kontrol akses, retensi, audit, dan evaluasi klinis tetap wajib ditinjau; lihat [discovery B1.5](b1.5-discovery.md)).

## Alur data

```mermaid
sequenceDiagram
    actor User as Pengguna
    participant Web as Browser / Next.js
    participant Store as Supabase Storage
    participant DB as PostgreSQL
    participant Worker as Node worker
    participant ASR as Qwen ASR loopback
    participant LLM as Ollama loopback
    User->>Web: Rekam atau pilih audio
    Web->>Web: Server memeriksa sesi, pemilik, format, dan ukuran
    Web->>Store: Unggah langsung ke bucket private dengan token terbatas
    Web->>Web: Server membaca dan memeriksa isi object
    Web->>DB: RPC atomik menyimpan metadata audio dan job queued
    Worker->>DB: Klaim job secara atomik
    Worker->>Store: Baca audio privat
    Worker->>ASR: Minta transkrip (Bearer token loopback)
    ASR-->>Worker: Transkrip mentah
    Worker->>DB: Simpan transkrip, status summarizing, dan job notulen
    Worker->>LLM: Minta draf notulen terstruktur (JSON schema)
    LLM-->>Worker: Ringkasan, keputusan, tindak lanjut
    Worker->>DB: Verifikasi bukti verbatim, simpan draf dan status ready
    Web->>DB: Baca status dan hasil milik pengguna
    User->>Web: Edit, simpan, unduh
```

## Komponen dan alasan

| Komponen | Pilihan | Alasan |
| --- | --- | --- |
| UI dan API | Next.js App Router + TypeScript | Satu codebase untuk halaman, aksi formulir di Server Actions, endpoint HTTP di Route Handlers bila diperlukan, dan validasi tipe. |
| Tampilan | Tailwind CSS | UI responsif dengan setup sederhana. |
| Perekaman | `getUserMedia()` + `MediaRecorder` | API browser untuk mikrofon; perlu izin dan HTTPS/localhost. |
| Akun/data/file | Supabase Auth + PostgreSQL + private Storage | Satu layanan untuk akun, data, dan audio; RLS membatasi akses per pemilik. |
| Transkripsi MVP saat ini (lokal) | Service privat loopback `Qwen3-ASR-0.6B` (`QWEN_ASR_URL`) | Runtime aktif sejak 2026-12-09 tanpa `OPENAI_API_KEY`; batas unggahan 100 MB (file >25 MB dipecah otomatis oleh worker via `ffmpeg` menjadi segmen berurutan dengan overlap). Adapter OpenAI lama (`gpt-transcribe`) telah dihapus. Bukan pilihan final B1.6. |
| Transkripsi target | Layanan ASR privat dengan model open-source yang di-host sendiri dan diadaptasi bila terbukti bermanfaat | Menghindari pengiriman audio ke API speech-to-text pihak ketiga; Qwen3-ASR-0.6B dasar adalah kandidat uji awal, sedangkan pilihan final, lisensi, dataset, serving, dan compute harus lulus B1.6–B1.8. |
| Notulen | Ollama lokal loopback (`/api/chat`, default `llama3.2`; B0.9 diuji `qwen2.5:0.5b`) dengan JSON schema ketat | Menghasilkan struktur JSON yang konsisten untuk ringkasan, keputusan, dan tindak lanjut tanpa `OPENAI_API_KEY`; adapter OpenAI lama (`gpt-5.4-mini`) telah dihapus. |
| Unggah audio | Supabase signed upload URL; TUS (`tus-js-client`) untuk file >6 MB | File besar dapat dilanjutkan dan tidak melewati server Next.js; otorisasi object tetap diperiksa Storage. |
| Pekerjaan lama | Node.js worker + tabel jobs di PostgreSQL | Pemrosesan AI tidak menahan request web; status dan percobaan ulang tersimpan. |

Model teks MVP dapat diganti lewat konfigurasi server tanpa mengubah UI. ASR mandiri menjadi target terpisah dengan lifecycle dataset, fine-tuning, evaluasi, versioning, serving, dan rollback. Label pembicara, jika diperlukan, harus dipilih/evaluasi sebagai kemampuan model mandiri atau komponen privat; jangan menyimpulkan identitas orang dari suara.

## Model data awal

| Tabel | Kolom utama | Aturan |
| --- | --- | --- |
| `meetings` | `id`, `owner_id`, `title`, `meeting_date`, `status`, `audio_path`, `audio_mime`, `audio_size`, `raw_transcript`, `edited_transcript`, `notes_json`, `notes_needs_regeneration`, `error_code`, `created_at`, `updated_at` | Status: `queued`, `transcribing`, `summarizing`, `ready`, `failed`; pemilik hanya mengakses barisnya. Audio dibatasi 25 MB. |
| `jobs` | `id`, `meeting_id`, `kind`, `status`, `attempts`, `lease_until`, `lease_token`, `last_error`, `created_at`, `updated_at` | Jenis: `transcribe`, `summarize`; status: `queued`, `processing`, `completed`, `failed`. Satu job aktif per jenis pekerjaan dan rapat. `lease_token` menolak hasil worker lama setelah job diklaim ulang. |
| `pending_audio_deletions` | `owner_id`, `meeting_id`, `delete_after`, `created_at` | Antrean privat tanpa foreign key ke rapat agar tetap ada setelah cascade; hanya `service_role` worker dapat membaca dan menghapus tugas yang lewat waktu tunggu. |

Skema MVP hanya mendukung pemilik tunggal (`owner_id`) dan rapat. Jangan memakai struktur ini begitu saja untuk catatan konsultasi atau akses tim kesehatan. B1.5 perlu menetapkan batas workspace/organisasi, peran yang boleh melihat rekaman/transkrip, hubungan pasien dan tenaga kesehatan dengan catatan, audit akses, dan retensi sebelum menambahkan tabel atau migrasi domain.

Migrasi `supabase/migrations/20261009000000_meetings_and_jobs.sql` mengaktifkan RLS untuk tabel dan bucket private `meeting-audio` (maksimum 25 MB). Jalur object audio B0.4 adalah `{owner_id}/{meeting_id}/audio`. Policy Storage mensyaratkan segmen pertama sama dengan pengguna terautentikasi dan rapat pada segmen kedua dimiliki pengguna itu. Pemilik dapat membuat rapat dengan `owner_id`, judul, dan tanggal; kolom judul/tanggal dapat diubah oleh pemilik. Kolom status, audio, transkrip, notulen, dan error tidak dapat ditulis langsung oleh pengguna. Pengguna hanya dapat membaca job milik sendiri; pembuatan job dilakukan melalui RPC server dan trigger tepercaya. Migrasi `supabase/migrations/20261009120000_finalize_audio_upload.sql` menambahkan RPC `finalize_meeting_audio`, yang mengunci baris rapat dan mengaitkan metadata serta satu job transkripsi dalam transaksi yang sama; pemanggilan ulang untuk object yang sama tidak membuat job kedua. Migrasi `supabase/migrations/20261009130000_transcription_worker.sql` menambahkan klaim atomik, pembaruan lease, serta penyelesaian dan kegagalan job transkripsi; RPC worker hanya dapat dipanggil oleh `service_role`. Migrasi `supabase/migrations/20261009160000_restrict_client_job_enqueue.sql` menghapus izin insert dan policy job klien agar retry tetap berada di jalur server yang terkendali. Migrasi `supabase/migrations/20261009180000_retry_transcription.sql` menambahkan retry transkripsi owner-scoped yang mengatur ulang job gagal atau menggunakan kembali job aktif tanpa membuat duplikat. Migrasi `supabase/migrations/20261009190000_deferred_audio_cleanup.sql` menambahkan tabel antrean RLS `pending_audio_deletions` dan RPC `delete_meeting_and_schedule_audio_cleanup`; RPC mengunci rapat milik pemanggil, menjadwalkan pembersihan ulang path kanonis 27 jam kemudian, lalu menghapus rapat secara atomik. Migrasi ini juga mencabut izin hapus rapat langsung agar klien memakai RPC tersebut.

Worker mengklaim satu job antrean atau lease kedaluwarsa dengan `FOR UPDATE SKIP LOCKED`, menambah `attempts`, dan membuat token lease baru. Lease berlaku tiga menit dan diperbarui tiap 30 detik. Worker mencoba maksimal tiga kali; kegagalan menyimpan hanya kode aman `transcription_failed`, tidak menyimpan respons provider. Setelah percobaan ketiga gagal atau proses mati paksa saat percobaan terakhir, job dan rapat berakhir dengan status `failed`; audio tetap ada. Saat menerima SIGINT/SIGTERM, worker memanggil `release_processing_job`, yang memvalidasi token lease aktif, mengantrekan ulang job, dan mengembalikan penghitung percobaan; pelepasan lease lama atau yang sudah diganti ditolak. Hasil mentah dan perubahan job menjadi `completed` ditulis melalui satu RPC transaksi atomik. Hasil dari lease yang sudah diganti dibuang agar worker lama tidak menimpa hasil baru.

RPC `finalize_meeting_audio` hanya dapat dipanggil dengan service role server, sehingga klien tidak dapat melewati pemeriksaan sesi, kepemilikan, ukuran, dan signature audio yang dilakukan route handler.

`notes_json` mengikuti skema JSON ketat (`MEETING_NOTES_JSON_SCHEMA`) yang dikirim ke Ollama (`format`) dan diverifikasi oleh TypeScript (`sanitizeOllamaNotesOutput`, `parseMeetingNotesDraft`):

```json
{
  "summary": "Ringkasan rapat",
  "decisions": [{ "decision": "Keputusan", "evidence_text": "Kutipan persis dari transkrip" }],
  "action_items": [{ "task": "Tindak lanjut", "owner": "", "due_date": "", "evidence_text": "Kutipan persis dari transkrip" }]
}
```

Semua properti wajib ada; array boleh kosong. Sebelum disimpan, worker memeriksa bahwa petikan bukti adalah bagian persis transkrip dan bahwa nilai `owner`/`due_date` yang terisi muncul pada petikan tersebut. Instruksi model melarang penambahan fakta, keputusan, tugas, penanggung jawab, atau tenggat yang tidak didukung. UI memberi label “Draf — periksa sebelum digunakan” dan menampilkan petikan bukti di dekat setiap keputusan/tindak lanjut. `raw_transcript` disimpan tanpa perubahan sebagai sumber draf; `edited_transcript` tetap menjadi kolom terpisah untuk revisi pengguna.

Migrasi `supabase/migrations/20261009170000_meeting_edits_and_export.sql` menambahkan `notes_needs_regeneration` dan RPC `save_meeting_edits`. RPC menggunakan `auth.uid()` untuk memastikan rapat dimiliki pengguna dan menyimpan transkrip atau notulen tanpa membuka izin update langsung pada kolom hasil. Jika transkrip berubah setelah notulen tersedia, penanda tetap aktif dan notulen yang telah diedit tidak ditimpa. Jika pengguna mengedit transkrip sebelum worker membuat notulen, trigger menandai hasil berdasarkan transkrip mentah sebagai perlu ditinjau. Ekspor membaca rapat dengan pemeriksaan pemilik yang sama dan menghasilkan Markdown atau teks UTF-8 dari data tersimpan.

Migrasi `supabase/migrations/20261009200000_fix_meeting_edit_jsonb.sql` memperbarui RPC edit pada proyek yang sudah menerapkan migrasi B0.7 sebelumnya. Definisi fungsi yang baru memakai penghitungan kunci JSONB yang tersedia di PostgreSQL untuk mempertahankan bentuk notulen tepat, tanpa mengubah izin atau transkrip mentah. Instalasi baru menjalankan semua migrasi berurutan; proyek yang sudah ada perlu menerapkan migrasi tambahan ini.

Migrasi `supabase/migrations/20261009140000_structured_meeting_notes.sql` membuat job ringkasan dalam transaksi yang menyimpan transkrip, mengantrekan transkrip B0.5 yang telah ada, menambah klaim ber-lease dan penyimpanan idempoten untuk tahap ringkasan, serta menyimpan hanya kode aman `summary_failed` setelah tiga percobaan gagal. Kegagalan ringkasan tidak menghapus transkrip. Pemilik dapat mengantrekan ulang draf melalui RPC yang memeriksa `auth.uid()`, status gagal, dan kepemilikan rapat.

## Keamanan dan privasi

- Client memakai Supabase publishable key dan sesi pengguna. `SUPABASE_SERVICE_ROLE_KEY` dan `QWEN_ASR_SERVICE_TOKEN` hanya ada di server/worker; proyek tidak memakai `OPENAI_API_KEY`.
- Tabel dan bucket memakai Row Level Security; bucket tidak publik. Server menerbitkan token unggah hanya setelah sesi dan kepemilikan rapat diperiksa. Unggahan sampai 6 MB memakai upload biasa, sedangkan file lebih besar memakai TUS langsung ke Storage.
- Sebelum job dibuat, server mengunduh object hanya melalui akses pemilik dan memeriksa ukuran aktual serta format konten. Pemeriksaan WAV memerlukan chunk audio `fmt `; MP4/WebM harus memiliki trek audio dan tidak boleh memiliki trek video. Setelah verifikasi server memanggil RPC atomik. Jika browser terputus setelah object selesai diunggah, halaman detail mencoba menyelesaikan metadata/job saat dibuka lagi. Sesi TUS yang tidak selesai dikelola Storage dan kedaluwarsa sesuai retensi provider.
- Server Actions memeriksa sesi terverifikasi dan kepemilikan sebelum mengubah data rapat. Route Handlers unggah memeriksa sesi dan kepemilikan sebelum menerbitkan token, membaca atau membersihkan object, dan menyimpan metadata; RLS tetap menjadi batas otorisasi akhir.
- Worker memakai kredensial service role server untuk membaca file privat dan memanggil RPC job. Ia memverifikasi jalur object cocok dengan pemilik dan rapat yang diklaim. Log berisi ID/status, bukan audio, transkrip, detail provider, atau kunci.
- Target domain menambahkan service ASR privat dan pipeline model. Dataset kesehatan tidak boleh masuk repo/log dan memerlukan pemeriksaan hak, izin, akses, retensi, serta penghapusan. Model ASR self-hosted tidak dengan sendirinya menyelesaikan kewajiban atas pemrosesan data.
- Retry job transkripsi hanya tersedia untuk pemilik rapat yang gagal dengan `transcription_failed` dan memiliki audio; RPC mereset job gagal secara atomik atau mengembalikan sukses tanpa perubahan jika retry itu sudah aktif.
- Hapus rapat menghapus object pada path audio kanonis melalui sesi pemilik, lalu RPC owner-scoped menghapus rapat dan jobs/hasil melalui cascade serta menyimpan tugas pembersihan tertunda dalam transaksi yang sama. Pembersihan worker berjalan ulang setelah 27 jam, melewati masa berlaku token unggah (2 jam) ditambah masa sesi TUS (maksimum 24 jam). Jika pembersihan awal atau transaksi gagal, rapat tetap tersedia dan pengguna dapat mencoba lagi. Worker mempertahankan tugas tertunda jika Storage atau database belum dapat dihubungi. UI mengingatkan pengguna agar memiliki persetujuan peserta sebelum merekam.

## Batas dan kegagalan

- Maksimum audio 100 MB (migrasi `supabase/migrations/20261209120000_large_audio_100mb.sql`). Format yang diterima: MP3, M4A, WAV, WebM; server memeriksa tipe MIME, signature, serta struktur trek audio container MP4/WebM. Browser hanya merekam format yang didukung perangkatnya.
- File >25 MB diunggah via TUS dan dipecah otomatis oleh Node worker menggunakan `ffmpeg` menjadi segmen mono 16 kHz WAV berurutan (5 menit, overlap 5 detik) sebelum dikirim ke Qwen ASR lalu digabungkan kembali bersama offset `speaker_segments`. File >100 MB ditolak dengan penjelasan.
- Worker memakai klaim job atomik, lease, batas tiga percobaan, dan idempotensi agar restart tidak menggandakan atau menimpa transkrip.
- Jika transkripsi gagal, status `failed` dan audio tetap tersedia untuk percobaan ulang. Pesan dan log tidak memuat isi respons provider atau data rapat.
- Jika pembuatan draf gagal, transkrip tetap tersedia, `notes_json` tidak ditimpa, dan pemilik dapat mencoba kembali tahap ringkasan tanpa mengunggah audio atau membuat rapat lain.
- Menjalankan worker memerlukan proses Node yang terus hidup, terpisah dari web. Deployment serverless murni tanpa worker terpisah tidak memenuhi desain ini.

## Konfigurasi

Web dan worker memakai variabel berikut. Nilai kosong untuk kunci layanan di `.env.example` perlu diganti pada `.env.local` atau lingkungan deployment; URL/model lokal memiliki bawaan yang dapat dioverride:

```text
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SERVICE_ROLE_KEY=
QWEN_ASR_URL=http://127.0.0.1:8765/transcribe
QWEN_ASR_SERVICE_TOKEN=
OLLAMA_URL=http://127.0.0.1:11434/api/chat
OLLAMA_NOTES_MODEL=llama3.2
NEXT_PUBLIC_REALTIME_WS_URL=ws://127.0.0.1:8766/ws
REALTIME_WS_HOST=127.0.0.1
REALTIME_WS_PORT=8766
REALTIME_TICKET_SECRET=
```

Proyek tidak menggunakan `OPENAI_API_KEY`. `QWEN_ASR_URL`, `OLLAMA_URL`, dan `NEXT_PUBLIC_REALTIME_WS_URL` dibatasi pada alamat loopback lokal. Gateway pratinjau transkripsi langsung (B1.3) dijalankan melalui `npm run ws`. Server dan worker menampilkan kesalahan konfigurasi bila layanan dipakai tanpa variabel wajib, tanpa membuat hasil palsu.

## Referensi teknis

- [Plan aktif dan aturan orkestrasi Orca](plans/README.md)
- [Next.js Route Handlers](https://nextjs.org/docs/app/getting-started/route-handlers)
- [MDN `getUserMedia()`](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia) dan [MediaRecorder](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder)
- [OpenAI File Transcription](https://developers.openai.com/api/docs/guides/speech-to-text), [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs), dan [model GPT-5.4 Mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini)
- [Roadmap ASR mandiri](asr-roadmap.md), [perluasan domain kesehatan](domain-expansion.md), dan [UU Pelindungan Data Pribadi](https://peraturan.bpk.go.id/Details/229798/uu-no-27-)
- [Supabase Auth dengan Next.js](https://supabase.com/docs/guides/auth/quickstarts/nextjs), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), dan [resumable uploads](https://supabase.com/docs/guides/storage/uploads/resumable-uploads)
