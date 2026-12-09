# YeziMimo

YeziMimo adalah aplikasi web untuk mengubah rekaman percakapan menjadi transkrip dan draf catatan berbahasa Indonesia. MVP yang tersedia saat ini menangani rapat umum; produk direncanakan berkembang ke rapat tim kesehatan dan konsultasi pasien–dokter dengan kamus istilah medis serta review manusia. Percakapan berlangsung di luar aplikasi. Pengguna merekam dengan mikrofon browser atau mengunggah audio, lalu memeriksa dan mengedit hasilnya.

**Status (2026-12-09):** implementasi B0.0–B0.8 tersedia, termasuk edit/ekspor, retry, dan penghapusan audio. Penerimaan B0.9 ditutup **parsial** pada 2026-12-09 menggunakan jalur lokal tanpa OpenAI (`Qwen3-ASR-0.6B` loopback + `Ollama` lokal): S01, S04, S05, dan S06 `LULUS`, sedangkan S02 dan S03 tetap `TERHALANG` karena tiga rekaman Bahasa Indonesia berizin beserta transkrip acuan manual belum tersedia. Ikuti [panduan verifikasi manual](docs/manual-acceptance.md); status ini bukan penerimaan penuh dan tidak menyatakan target kualitas S02/S03 tercapai.

**Roadmap domain:** profil rapat/konsultasi kesehatan serta implementasi/migrasi ASR produksi (B1.7–B1.12) belum diimplementasikan. Runtime MVP saat ini menggunakan service lokal loopback `Qwen3-ASR-0.6B` (transkripsi) dan `Ollama` (draf notulen) tanpa `OPENAI_API_KEY`; adapter OpenAI dari implementasi awal telah dihapus dari repo ([ADR 0001](docs/adr/0001-no-openai-api-private-ai-paths.md)). Discovery dokumenter B1.5 telah selesai ([hasil discovery B1.5](docs/b1.5-discovery.md)), dan atas arahan pemilik pada 2026-12-09 plan aktif saat ini adalah **B1.6 saja** ([active-b1.6-asr-selection.md](docs/plans/active-b1.6-asr-selection.md)); penggunaan data kesehatan nyata tetap `NO-GO`.

## Dokumen proyek

| Dokumen | Isi |
| --- | --- |
| [PRD](docs/prd.md) | Masalah, pengguna, ruang lingkup, alur, dan kriteria sukses |
| [Features](docs/features.md) | Perilaku setiap fitur MVP dan fitur setelah MVP |
| [Architecture](docs/architecture.md) | Diagram, komponen, data, keamanan, dan batasan teknis |
| [Backlog](docs/backlog.md) | Urutan pekerjaan B0.0–B0.9 dan pekerjaan lanjutan |
| [Plan aktif Orca](docs/plans/README.md) | Gerbang pekerjaan dan aturan perpindahan plan |
| [Panduan koordinator Orca](docs/orca-orchestration.md) | Pembagian tugas, bukti hasil, dan prompt awal koordinator |
| [Verifikasi manual](docs/manual-acceptance.md) | Prosedur penerimaan S01–S06 dan template pencatatan hasil |
| [Perluasan domain](docs/domain-expansion.md) | Cakupan rapat kesehatan dan konsultasi pasien–dokter, istilah medis, serta gerbang privasi |
| [Discovery B1.5](docs/b1.5-discovery.md) | Peta alur data rapat umum, rapat tim kesehatan, konsultasi, kebijakan model teks, dan gerbang go/no-go pilot |
| [Roadmap ASR mandiri](docs/asr-roadmap.md) | Target model ASR open-source self-hosted, dataset, fine-tuning, evaluasi, dan infrastruktur |
| [Seleksi ASR B1.6](docs/b1.6-asr-selection.md) | Perbandingan kandidat & lisensi, ambang pra-registrasi, arsitektur serving/rollback, dan status `TERHALANG` benchmark head-to-head |
| [Persiapan uji Qwen dasar](docs/asr-base-local-trial.md) | Artefak SSD, hasil eksperimen, gerbang integrasi, dan paket tugas Orca |
| [AGENTS.md](AGENTS.md) | Aturan kerja untuk coding agent |

## Stack yang dipilih

- Next.js App Router, TypeScript, dan Tailwind CSS untuk web dan API.
- Browser `getUserMedia()` dan `MediaRecorder` untuk merekam audio mikrofon.
- Supabase Auth, PostgreSQL, dan private Storage untuk akun, data rapat, dan rekaman.
- **MVP saat ini (lokal tanpa OpenAI):** arahan terbaru ([ADR 0003](docs/adr/0003-medgemma2-ollama-unified-asr-and-notes.md)) menggunakan **Ollama `medgemma2` (E4B)** secara terpadu untuk ASR (`src/lib/worker/ollama-transcription.ts`) dan draf notulen (`OLLAMA_NOTES_MODEL=medgemma2`, bobot lokal disimpan di `/Volumes/HowSSD/Model/ollama`, atau dapat dijalankan di Google Colab T4 via tunnel loopback untuk data sintetis/berizin). Jalur `Qwen3-ASR-0.6B` historis tetap tersedia sebagai referensi uji B0.10. Adapter OpenAI lama telah dihapus dari repositori.
- **Roadmap:** model ASR open-source yang di-host dan di-fine-tune sendiri; framework, model dasar, dan compute dipilih melalui benchmark sebelum implementasi.
- Node.js worker terpisah untuk memproses antrean transkripsi dan pembuatan notulen.

Pilihan dan alasannya dijelaskan di [arsitektur](docs/architecture.md).

## Eksperimen ASR di Colab

[Notebook baseline Bahasa Indonesia](notebooks/qwen3-asr-baseline-colab.ipynb), [evaluasi istilah kesehatan MEDISCO](notebooks/qwen3-asr-medical-general-colab.ipynb), dan [eksperimen fine-tuning Qwen3-ASR-0.6B](notebooks/qwen3-asr-medisco-finetune-colab.ipynb) berjalan terpisah dari aplikasi. Pada hasil Colab yang dilaporkan pengguna, WER model dasar pada 98 audio MEDISCO/test yang diaudit adalah 6,7%, sedangkan checkpoint-23 mencapai 9,2%; recall istilah persis turun dari 84,9% menjadi 79,1%. Karena itu model dasar dipilih untuk **uji lokal awal**, bukan sebagai keputusan akhir B1.6 atau pengganti API transkripsi MVP. Artefak, keterbatasan, dan langkah Orca tercatat di [persiapan uji Qwen dasar](docs/asr-base-local-trial.md). Periksa hak penggunaan data sebelum menjalankan atau membagikan checkpoint. Plan kesehatan B1.5–B1.12 masih menunggu gerbang B0.9.

## Menjalankan pekerjaan di Orca

Gunakan satu koordinator dan baca [penunjuk plan](docs/plans/README.md) sebelum memulai pekerjaan. Plan aktif saat ini hanya **B1.6 seleksi model ASR** ([active-b1.6-asr-selection.md](docs/plans/active-b1.6-asr-selection.md)) setelah [discovery B1.5](docs/b1.5-discovery.md) selesai; penerimaan B0.9 ditutup parsial (S02/S03 tetap `TERHALANG`), dan B1.7–B1.12 belum boleh dijalankan sampai dependensi serta gerbangnya ditinjau dan plan aktif diperbarui.

Orca sudah mengenali repo YeziMimo pada host ini. Gunakan `orca status --json`, `orca repo list --json`, dan `orca worktree current --json` untuk memeriksa runtime serta checkout sebelum dispatch. Muat panduan sesuai versi CLI dengan `orca skills get orca-cli` dan `orca skills get orchestration`. Paket tugas ASR yang antre ada di [persiapan uji Qwen dasar](docs/asr-base-local-trial.md); jangan membuat pekerja B1.8 selama gerbang B0.9–B1.7 belum selesai.

Sebelum membuat worktree pekerja, siapkan commit dasar yang memuat dokumen dan aturan terbaru. Worktree baru tidak otomatis membawa perubahan lokal yang belum di-commit. Koordinator harus meninjau status Git dan tidak boleh menganggap dokumen yang hanya ada di checkout utama sudah tersedia pada pekerja.

## Menjalankan aplikasi lokal

### Riwayat uji B0.10 (2026-10-14): transkripsi Qwen saja (ditutup; T06 TERHALANG)

[Plan B0.10 yang ditutup](docs/plans/completed/04-qwen-transcription-trial.md) memakai model dasar Qwen3-ASR-0.6B pada host lokal untuk transkrip saja. T01–T05 `LULUS` pada uji terbatas; T06 tetap `TERHALANG`. Worker pada mode historis ini tidak memakai `OPENAI_API_KEY`, tidak memanggil OpenAI, dan tidak membuat notulen; [T01–T06](docs/qwen-transcription-acceptance.md) mencatat buktinya. Status B0.9/S01–S06 terbaru (ditutup parsial pada 2026-12-09) ada di [panduan verifikasi manual](docs/manual-acceptance.md). Untuk mengulang mode transkripsi saja tersebut, migrasi tambahan ke-11 adalah `supabase/migrations/20261014120000_qwen_transcription_only.sql`.

Simpan URL proyek, publishable key, service role/secret key, serta `QWEN_ASR_SERVICE_TOKEN` dalam `.env.local` yang diabaikan Git. `QWEN_ASR_URL` harus menunjuk ke `http://127.0.0.1:8765/transcribe`. Proyek tidak menggunakan `OPENAI_API_KEY`. Isi token langsung di file lokal, jangan lewat chat, log, atau Git. Jalankan service sesuai [petunjuk service](services/qwen-asr/README.md), lalu `npm run dev` dan `npm run worker` pada proses terpisah. Model pada SSD dan runtime Python perlu tersedia di host yang menjalankan service. Status aplikasi dan model hanya boleh disebut bekerja setelah audio sintetis/berizin benar-benar diproses lewat aplikasi.

Bagian berikut mendokumentasikan alur runtime lokal saat ini (Supabase + Qwen ASR loopback + Ollama loopback, tanpa `OPENAI_API_KEY`). Implementasi awal MVP sempat memakai OpenAI API, dan adapter lama tersebut telah dihapus dari repositori.

Persyaratan: Node.js 20.9 atau lebih baru dan npm untuk web. Worker memakai `--env-file-if-exists` dan memerlukan Node.js 20.19+ (atau versi 22.9+).

```bash
npm install
cp -n .env.example .env.local
npm run dev
```

`cp -n` membuat `.env.local` hanya bila belum ada; jika file itu sudah ada, edit file yang ada agar konfigurasi lokal tidak tertimpa.

Buka `http://localhost:3000`. Halaman awal menunjukkan apakah variabel Supabase dan worker sudah diisi. Pemeriksaan ini hanya memeriksa keberadaan variabel, bukan menghubungi layanan. Buat akun uji melalui Authentication → Users di dashboard Supabase, lalu masuk melalui `/login`. Jika Supabase belum disiapkan, halaman masuk menampilkan variabel yang perlu diisi. File `.env.local` diabaikan Git. Kunci service role dan token service ASR hanya boleh digunakan di server/worker; autentikasi web hanya memakai publishable key.

Salin semua variabel dari `.env.example` ke `.env.local`, lalu isi nilai yang diperlukan:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SERVICE_ROLE_KEY=<server-only-secret>
QWEN_ASR_URL=http://127.0.0.1:8765/transcribe
QWEN_ASR_SERVICE_TOKEN=<worker-only-secret>
OLLAMA_URL=http://127.0.0.1:11434/api/chat
OLLAMA_NOTES_MODEL=llama3.2
```

Ambil URL, publishable key, dan service role key dari halaman API proyek Supabase. Ganti contoh di atas dengan nilai proyekmu. Jangan bagikan atau beri awalan `NEXT_PUBLIC_` pada `SUPABASE_SERVICE_ROLE_KEY` maupun `QWEN_ASR_SERVICE_TOKEN`. Proyek tidak menggunakan `OPENAI_API_KEY`.

`NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` dipakai web. `SUPABASE_SERVICE_ROLE_KEY` dipakai server untuk menyelesaikan unggahan dan worker untuk membaca Storage privat serta memproses job. `QWEN_ASR_URL` dan `QWEN_ASR_SERVICE_TOKEN` dipakai worker untuk transkripsi lokal; `OLLAMA_URL` dan `OLLAMA_NOTES_MODEL` dipakai worker untuk draf notulen lokal (keduanya dibatasi pada alamat loopback). Simpan semua rahasia di `.env.local` atau secret manager deployment.

Sesi Auth disimpan dalam cookie melalui `@supabase/ssr`. Proxy Next.js menyegarkan sesi, sedangkan layout halaman rapat memverifikasi klaim pengguna di server sebelum menampilkan konten privat. Koneksi Supabase sungguhan memerlukan proyek dan kredensial pengembang.

### Menyiapkan skema Supabase

Terapkan seluruh berkas berikut satu per satu dan sesuai urutan melalui SQL Editor proyek Supabase:

1. `supabase/migrations/20261009000000_meetings_and_jobs.sql`
2. `supabase/migrations/20261009120000_finalize_audio_upload.sql`
3. `supabase/migrations/20261009130000_transcription_worker.sql`
4. `supabase/migrations/20261009140000_structured_meeting_notes.sql`
5. `supabase/migrations/20261009150000_release_jobs_on_worker_shutdown.sql`
6. `supabase/migrations/20261009160000_restrict_client_job_enqueue.sql`
7. `supabase/migrations/20261009170000_meeting_edits_and_export.sql`
8. `supabase/migrations/20261009180000_retry_transcription.sql`
9. `supabase/migrations/20261009190000_deferred_audio_cleanup.sql`
10. `supabase/migrations/20261009200000_fix_meeting_edit_jsonb.sql`

Migrasi pertama membuat tabel, RLS, dan bucket `meeting-audio` yang private dengan batas 25 MB. Migrasi selanjutnya menambahkan finalisasi unggahan, pemrosesan transkripsi/notulen, retry worker, edit tersimpan, ekspor, retry transkripsi owner-scoped, dan antrean pembersihan audio tertunda yang hanya dapat dibaca worker. Migrasi kesepuluh memperbaiki validasi kunci JSONB pada `save_meeting_edits` untuk proyek yang sudah menerapkan migrasi ketujuh; instalasi baru tetap menerapkan kesepuluh migrasi sesuai urutan. Terapkan migrasi yang belum dijalankan satu kali dan jangan melewati urutan. Object audio memakai jalur `{user_id}/{meeting_id}/audio`, dan Storage policy memeriksa kepemilikan rapat.

Di detail rapat, pilih/rekam dan dengarkan audio sebelum menekan “Unggah audio ke rapat”. File hingga 6 MB memakai signed upload biasa; file yang lebih besar memakai resumable TUS langsung ke Storage. Server memeriksa sesi dan kepemilikan saat menyiapkan unggahan, memeriksa batas ukuran dan format pada metadata serta konten setelah object ada, termasuk menolak container MP4/WebM dengan trek video, lalu menyimpan metadata dan job dalam satu RPC idempoten. Koneksi Supabase sungguhan dan unggahan belum diverifikasi tanpa kredensial proyek.

Setelah migrasi dan Auth disiapkan, masuk ke `/meetings` untuk membuat rapat, melihat daftar/detail, merekam atau mengunggah audio, mengedit hasil, mengunduh notulen, mencoba ulang job gagal, maupun menghapus rapat. Penghapusan membersihkan object audio privat sebelum menghapus rapat dan data terkait; jika pembersihan gagal, rapat tetap tersedia untuk dicoba lagi. Worker menghapus ulang path kanonis setelah 27 jam untuk membersihkan unggahan yang diselesaikan oleh token atau sesi TUS lama. Jika worker sedang mati, tugas pembersihan tetap di antrean sampai worker hidup kembali. Integrasi database dan Storage belum diverifikasi sampai dijalankan dengan kredensial proyek.

Jalankan worker di terminal terpisah setelah mengisi `.env.local` (lokal) atau menyediakan variabel lingkungan (deployment), serta menerapkan semua migrasi:

```bash
npm run worker
```

Worker memuat `.env.local` bila file itu tersedia, memeriksa antrean setiap lima detik, memperbarui lease aktif, dan memproses pembersihan audio yang sudah melewati masa tunggu 27 jam. Worker memproses transkripsi melalui service privat loopback Qwen ASR, lalu membuat draf melalui Ollama lokal loopback dengan skema JSON ketat setelah transkrip tersimpan. Setiap keputusan dan tindak lanjut harus menyertakan kutipan persis dari transkrip; pemilik/tenggat yang tidak disebut dibiarkan kosong. Draf ditandai untuk ditinjau manusia. Jalankan satu atau lebih proses worker berumur panjang pada lingkungan deployment dengan Node.js 20.19+ atau 22.9+; worker dapat dimulai ulang dan mengambil job antrean, lease yang sudah kedaluwarsa, atau tugas pembersihan yang tertunda. Saat menerima SIGINT/SIGTERM, worker mengantrekan kembali job aktif tanpa mengurangi batas tiga percobaan; jika proses mati paksa, lease kedaluwarsa dan percobaan tetap dihitung. Setiap tahap mencoba maksimal tiga kali; kegagalan draf mempertahankan transkrip dan menyediakan aksi untuk mengantrekan ulang ringkasan. `npm run worker` memerlukan `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `QWEN_ASR_SERVICE_TOKEN`, service lokal Qwen ASR dan Ollama yang aktif, serta migrasi terbaru.

Perintah proyek:

```bash
npm run lint
npm run typecheck
npm test
```

Tes RPC PostgreSQL dijalankan bersama `npm test` bila `MEETING_TEST_DATABASE_URL` diisi. Gunakan database PostgreSQL khusus yang kosong dan dapat membuat role; tes membuat skema Auth/Storage simulasi dan menerapkan migrasi YeziMimo. Tanpa variabel itu, tes integrasi dilewati.

Untuk menghitung WER S02 setelah transkrip acuan manual dan hasil ASR tersedia, jalankan `node scripts/wer.mjs <acuan.txt> <hasil-asr.txt>` pada berkas UTF-8 di lokasi privat. Alat ini melaporkan substitusi (S), penghapusan (D), penyisipan (I), jumlah kata acuan (N), dan WER. Jangan simpan kedua berkas itu di Git atau menyalin isinya ke log/laporan. Uji alat dengan `node --test tests/wer.test.mjs`; lulusnya uji sintetis tidak membuktikan S02.

Validasi statis dapat berjalan tanpa kredensial layanan. Untuk menilai penerimaan aktual S01–S06, siapkan proyek Supabase, service lokal Qwen ASR dan Ollama, worker aktif, dan tiga rekaman yang penggunaannya disetujui. Prosedur dan lembar hasil ada di [panduan verifikasi manual](docs/manual-acceptance.md). Jangan anggap validasi statis sebagai bukti integrasi atau kualitas.

## Alur pengguna MVP

1. Masuk ke akun dan buat rapat dengan judul serta tanggal.
2. Rekam melalui mikrofon browser atau pilih file MP3/M4A/WAV/WebM hingga 25 MB. Dengarkan pratinjau lokal sebelum mengunggah ke Storage privat.
3. Tunggu pemrosesan; aplikasi menampilkan status dan alasan jika gagal.
4. Periksa serta edit transkrip, ringkasan, keputusan, dan tindak lanjut.
5. Simpan atau unduh notulen sebagai teks/Markdown.

Perekaman mikrofon membutuhkan izin pengguna dan konteks aman (`localhost` atau HTTPS). Rekaman dari Zoom/Meet diunggah sebagai file; MVP tidak menangkap suara tab atau menyelenggarakan panggilan rapat.

## Definisi selesai

MVP baru dapat dinyatakan lolos penuh setelah seluruh kriteria pada [PRD](docs/prd.md#kriteria-sukses-mvp) dinilai dan hasil S01–S06 dicatat berdasarkan pengujian nyata. Pada 2026-12-09, B0.9 ditutup parsial (S01/S04/S05/S06 `LULUS`, S02/S03 tetap `TERHALANG`); jangan menyatakan S02/S03 lulus tanpa bukti rekaman berizin dan acuan manual.
