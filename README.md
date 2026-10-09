# YeziMimo

YeziMimo adalah aplikasi web untuk mengubah rekaman rapat menjadi transkrip dan draf notulen berbahasa Indonesia. Rapat berlangsung di luar aplikasi, baik tatap muka maupun melalui layanan lain. Pengguna merekam dengan mikrofon browser atau mengunggah hasil rekaman, lalu memeriksa dan mengedit hasilnya.

**Status:** fondasi aplikasi B0.0, autentikasi B0.1, dan skema serta pengelolaan data rapat B0.2 tersedia. Alur unggah dan pemrosesan audio menyusul pada B0.3–B0.6.

## Dokumen proyek

| Dokumen | Isi |
| --- | --- |
| [PRD](docs/prd.md) | Masalah, pengguna, ruang lingkup, alur, dan kriteria sukses |
| [Features](docs/features.md) | Perilaku setiap fitur MVP dan fitur setelah MVP |
| [Architecture](docs/architecture.md) | Diagram, komponen, data, keamanan, dan batasan teknis |
| [Backlog](docs/backlog.md) | Urutan pekerjaan B0.0–B0.9 dan pekerjaan lanjutan |
| [AGENTS.md](AGENTS.md) | Aturan kerja untuk coding agent |
| [Ralphex plans](docs/plans/) | Plan implementasi yang dapat dibaca Ralphex |

## Stack yang dipilih

- Next.js App Router, TypeScript, dan Tailwind CSS untuk web dan API.
- Browser `getUserMedia()` dan `MediaRecorder` untuk merekam audio mikrofon.
- Supabase Auth, PostgreSQL, dan private Storage untuk akun, data rapat, dan rekaman.
- OpenAI File Transcription API untuk transkrip; model teks dengan Structured Outputs untuk draf notulen.
- Node.js worker terpisah untuk memproses antrean transkripsi dan pembuatan notulen.

Pilihan dan alasannya dijelaskan di [arsitektur](docs/architecture.md). Ralphex hanya alat untuk membangun proyek; Ralphex bukan komponen aplikasi saat berjalan.

## Menjalankan aplikasi lokal

Persyaratan: Node.js 20.9 atau lebih baru dan npm.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Buka `http://localhost:3000`. Halaman awal menunjukkan apakah variabel Supabase dan worker sudah diisi. Pemeriksaan ini hanya memeriksa keberadaan variabel, bukan menghubungi layanan. Isi `.env.local` dengan URL proyek Supabase dan publishable key dari pengaturan API proyek. Buka Authentication → Users di dashboard Supabase untuk membuat akun, lalu masuk melalui `/login`. Jika Supabase belum disiapkan, halaman masuk menampilkan variabel yang perlu diisi. File `.env.local` diabaikan Git. Kunci service role dan OpenAI hanya boleh digunakan di server/worker; autentikasi web hanya memakai publishable key. Model dapat memakai nilai bawaan pada `.env.example`.

Sesi Auth disimpan dalam cookie melalui `@supabase/ssr`. Proxy Next.js menyegarkan sesi, sedangkan layout halaman rapat memverifikasi klaim pengguna di server sebelum menampilkan konten privat. Koneksi Supabase sungguhan memerlukan proyek dan kredensial pengembang.

### Menyiapkan skema Supabase

Terapkan migrasi `supabase/migrations/20261009000000_meetings_and_jobs.sql` ke proyek Supabase, misalnya dengan membuka SQL Editor di dashboard, menyalin isi file, lalu menjalankannya. Migrasi membuat tabel `meetings` dan `jobs`, indeks, constraint, trigger waktu perubahan, RLS, serta bucket Storage `meeting-audio` yang private dengan batas 25 MB. Jalur file memakai format `{user_id}/{meeting_id}/{nama-file}`; policy memeriksa bahwa pengguna memiliki rapat pada segmen jalur tersebut. Pengguna biasa dapat membaca job milik sendiri dan menambahkan job antrean untuk rapatnya; hanya worker/server yang dapat mengubah status job.

Setelah migrasi dan Auth disiapkan, masuk ke `/meetings` untuk membuat rapat, melihat daftar/detail, atau menghapus data rapat. Penghapusan saat ini menghapus baris rapat dan job melalui cascade; pembersihan objek audio Storage akan ditambahkan pada B0.8. Integrasi database dan Storage sungguhan belum diverifikasi tanpa kredensial proyek.

Perintah proyek:

```bash
npm run lint
npm run typecheck
npm test
```

Validasi dapat berjalan tanpa kredensial layanan. `npm run worker` saat ini hanya menampilkan bahwa worker belum tersedia; pemrosesan job akan dibuat pada backlog B0.5.

## Alur pengguna MVP

1. Masuk ke akun dan buat rapat dengan judul serta tanggal.
2. Rekam melalui mikrofon browser atau unggah audio berukuran paling besar 25 MB.
3. Tunggu pemrosesan; aplikasi menampilkan status dan alasan jika gagal.
4. Periksa serta edit transkrip, ringkasan, keputusan, dan tindak lanjut.
5. Simpan atau unduh notulen sebagai teks/Markdown.

Perekaman mikrofon membutuhkan izin pengguna dan konteks aman (`localhost` atau HTTPS). Rekaman dari Zoom/Meet diunggah sebagai file; MVP tidak menangkap suara tab atau menyelenggarakan panggilan rapat.

## Menjalankan implementasi dengan Ralphex

Ralphex menjalankan plan dari **root repository Git** dan membutuhkan Ralphex serta Codex CLI. Ikuti [petunjuk instalasi Ralphex](https://github.com/umputun/ralphex#installation), lalu jalankan plan berikut secara berurutan dari root repository:

```bash
ralphex --codex docs/plans/01-foundation.md
ralphex --codex docs/plans/02-audio-and-ai.md
ralphex --codex docs/plans/03-review-and-release.md
```

Plan menggunakan format `### Task N:` dan checkbox sesuai [format resmi Ralphex](https://github.com/umputun/ralphex#plan-file-format). Ralphex membuat branch dan commit otomatis. Selesaikan serta gabungkan plan sebelumnya sebelum menjalankan plan berikutnya. Repo harus memiliki commit awal agar branch dapat dibuat.

Sebelum integrasi sungguhan, siapkan proyek Supabase dan kunci OpenAI. Nilai lingkungan yang akan dipakai aplikasi tercantum di [arsitektur](docs/architecture.md#konfigurasi). Jangan menyimpan kunci ke Git. Implementasi dan verifikasi layanan eksternal membutuhkan kredensial milik pengembang; plan tetap harus memungkinkan lint dan typecheck tanpa kredensial.

## Definisi selesai

MVP selesai jika kriteria pada [PRD](docs/prd.md#kriteria-sukses-mvp) terbukti dengan rekaman contoh berbahasa Indonesia dan pengguna bisa meninjau hasil sebelum mengunduh notulen.
