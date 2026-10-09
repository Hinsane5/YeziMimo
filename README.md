# YeziMimo

YeziMimo adalah aplikasi web untuk mengubah rekaman rapat menjadi transkrip dan draf notulen berbahasa Indonesia. Rapat berlangsung di luar aplikasi, baik tatap muka maupun melalui layanan lain. Pengguna merekam dengan mikrofon browser atau mengunggah hasil rekaman, lalu memeriksa dan mengedit hasilnya.

**Status:** fondasi aplikasi B0.0, autentikasi B0.1, skema dan pengelolaan rapat B0.2, rekam/pilih audio B0.3, unggah privat B0.4, worker transkripsi B0.5, dan draf notulen terstruktur B0.6 tersedia.

## Dokumen proyek

| Dokumen | Isi |
| --- | --- |
| [PRD](docs/prd.md) | Masalah, pengguna, ruang lingkup, alur, dan kriteria sukses |
| [Features](docs/features.md) | Perilaku setiap fitur MVP dan fitur setelah MVP |
| [Architecture](docs/architecture.md) | Diagram, komponen, data, keamanan, dan batasan teknis |
| [Backlog](docs/backlog.md) | Urutan pekerjaan B0.0–B0.9 dan pekerjaan lanjutan |
| [AGENTS.md](AGENTS.md) | Aturan kerja untuk coding agent |

## Stack yang dipilih

- Next.js App Router, TypeScript, dan Tailwind CSS untuk web dan API.
- Browser `getUserMedia()` dan `MediaRecorder` untuk merekam audio mikrofon.
- Supabase Auth, PostgreSQL, dan private Storage untuk akun, data rapat, dan rekaman.
- OpenAI File Transcription API untuk transkrip; model teks dengan Structured Outputs untuk draf notulen.
- Node.js worker terpisah untuk memproses antrean transkripsi dan pembuatan notulen.

Pilihan dan alasannya dijelaskan di [arsitektur](docs/architecture.md).

## Menjalankan aplikasi lokal

Persyaratan: Node.js 20.9 atau lebih baru dan npm.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Buka `http://localhost:3000`. Halaman awal menunjukkan apakah variabel Supabase dan worker sudah diisi. Pemeriksaan ini hanya memeriksa keberadaan variabel, bukan menghubungi layanan. Buka Authentication → Users di dashboard Supabase untuk membuat akun, lalu masuk melalui `/login`. Jika Supabase belum disiapkan, halaman masuk menampilkan variabel yang perlu diisi. File `.env.local` diabaikan Git. Kunci service role dan OpenAI hanya boleh digunakan di server/worker; autentikasi web hanya memakai publishable key. Model dapat memakai nilai bawaan pada `.env.example`.

Untuk autentikasi dan unggah audio, isi nilai Supabase berikut di `.env.local`:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SERVICE_ROLE_KEY=
```

Ambil URL dan publishable key dari halaman API proyek Supabase. Ganti contoh di atas dengan nilai proyekmu. Jangan bagikan `SUPABASE_SERVICE_ROLE_KEY` atau `OPENAI_API_KEY`.

`SUPABASE_SERVICE_ROLE_KEY` diperlukan server untuk menautkan unggahan terverifikasi ke rapat secara atomik di B0.4 dan worker untuk membaca Storage privat serta memproses job. `OPENAI_API_KEY` diperlukan worker untuk transkripsi B0.5 dan draf notulen B0.6. Simpan keduanya hanya di `.env.local`; jangan beri awalan `NEXT_PUBLIC_`. Nama model sudah memiliki nilai bawaan di `.env.example`, jadi tidak perlu diubah.

Sesi Auth disimpan dalam cookie melalui `@supabase/ssr`. Proxy Next.js menyegarkan sesi, sedangkan layout halaman rapat memverifikasi klaim pengguna di server sebelum menampilkan konten privat. Koneksi Supabase sungguhan memerlukan proyek dan kredensial pengembang.

### Menyiapkan skema Supabase

Terapkan migrasi secara berurutan melalui SQL Editor Supabase: `supabase/migrations/20261009000000_meetings_and_jobs.sql`, `supabase/migrations/20261009120000_finalize_audio_upload.sql`, `supabase/migrations/20261009130000_transcription_worker.sql`, `supabase/migrations/20261009140000_structured_meeting_notes.sql`, `supabase/migrations/20261009150000_release_jobs_on_worker_shutdown.sql`, lalu `supabase/migrations/20261009160000_restrict_client_job_enqueue.sql`. Migrasi pertama membuat tabel `meetings` dan `jobs`, constraint, RLS, dan bucket Storage `meeting-audio` yang private dengan batas 25 MB. Migrasi kedua menambahkan RPC untuk mengaitkan audio terverifikasi dan job transkripsi secara atomik. Migrasi ketiga menambahkan RPC worker untuk klaim ber-lease, percobaan ulang terbatas, dan penyimpanan hasil transkripsi secara atomik. Migrasi keempat mengantrekan draf notulen setelah transkrip tersimpan dan menambahkan klaim, penyimpanan, kegagalan, serta retry draf. Migrasi kelima menambahkan RPC service role untuk mengantrekan ulang job saat worker berhenti dengan baik tanpa memakai percobaan retry. Migrasi keenam mencabut izin klien untuk membuat job langsung. Object audio memakai jalur `{user_id}/{meeting_id}/audio`; Storage policy memeriksa kepemilikan rapat.

Di detail rapat, pilih/rekam dan dengarkan audio sebelum menekan “Unggah audio ke rapat”. File hingga 6 MB memakai signed upload biasa; file yang lebih besar memakai resumable TUS langsung ke Storage. Server memeriksa sesi dan kepemilikan saat menyiapkan unggahan, memeriksa batas ukuran dan format pada metadata serta konten setelah object ada, termasuk menolak container MP4/WebM dengan trek video, lalu menyimpan metadata dan job dalam satu RPC idempoten. Koneksi Supabase sungguhan dan unggahan belum diverifikasi tanpa kredensial proyek.

Setelah migrasi dan Auth disiapkan, masuk ke `/meetings` untuk membuat rapat, melihat daftar/detail, merekam atau mengunggah audio, maupun menghapus data rapat. Penghapusan saat ini menghapus baris rapat dan job melalui cascade; pembersihan object audio Storage akan ditambahkan pada B0.8. Integrasi database dan Storage sungguhan belum diverifikasi tanpa kredensial proyek.

Jalankan worker di terminal terpisah setelah mengisi `.env.local` (lokal) atau menyediakan variabel lingkungan (deployment), dan menerapkan keempat migrasi:

```bash
npm run worker
```

Worker memuat `.env.local` bila file itu tersedia, memeriksa antrean setiap lima detik, dan memperbarui lease aktif. Worker memproses transkripsi dengan OpenAI File Transcription API, lalu membuat draf melalui Responses API dan Structured Outputs setelah transkrip tersimpan. Setiap keputusan dan tindak lanjut harus menyertakan kutipan persis dari transkrip; pemilik/tenggat yang tidak disebut dibiarkan kosong. Draf ditandai untuk ditinjau manusia. Jalankan satu atau lebih proses worker berumur panjang pada lingkungan deployment yang memiliki Node.js 20.19+; worker dapat dimulai ulang dan mengambil job antrean atau lease yang sudah kedaluwarsa. Saat menerima SIGINT/SIGTERM, worker mengantrekan kembali job aktif tanpa mengurangi batas tiga percobaan; jika proses mati paksa, lease kedaluwarsa dan percobaan tetap dihitung. Setiap tahap mencoba maksimal tiga kali; kegagalan draf mempertahankan transkrip dan menyediakan aksi untuk mengantrekan ulang ringkasan. `npm run worker` memerlukan nilai nyata untuk Supabase URL, service role key, dan OpenAI API key; integrasi belum diverifikasi dengan kredensial layanan sungguhan.

Perintah proyek:

```bash
npm run lint
npm run typecheck
npm test
```

Tes RPC PostgreSQL dijalankan bersama `npm test` bila `MEETING_TEST_DATABASE_URL` diisi. Gunakan database PostgreSQL khusus yang kosong dan dapat membuat role; tes membuat skema Auth/Storage simulasi dan menerapkan migrasi YeziMimo. Tanpa variabel itu, tes integrasi dilewati.

Validasi statis dapat berjalan tanpa kredensial layanan. Worker yang benar-benar terhubung ke Supabase dan OpenAI memerlukan kredensial serta migrasi B0.5 dan B0.6.

## Alur pengguna MVP

1. Masuk ke akun dan buat rapat dengan judul serta tanggal.
2. Rekam melalui mikrofon browser atau pilih file MP3/M4A/WAV/WebM hingga 25 MB. Dengarkan pratinjau lokal sebelum mengunggah ke Storage privat.
3. Tunggu pemrosesan; aplikasi menampilkan status dan alasan jika gagal.
4. Periksa serta edit transkrip, ringkasan, keputusan, dan tindak lanjut.
5. Simpan atau unduh notulen sebagai teks/Markdown.

Perekaman mikrofon membutuhkan izin pengguna dan konteks aman (`localhost` atau HTTPS). Rekaman dari Zoom/Meet diunggah sebagai file; MVP tidak menangkap suara tab atau menyelenggarakan panggilan rapat.

## Definisi selesai

MVP selesai jika kriteria pada [PRD](docs/prd.md#kriteria-sukses-mvp) terbukti dengan rekaman contoh berbahasa Indonesia dan pengguna bisa meninjau hasil sebelum mengunduh notulen.
