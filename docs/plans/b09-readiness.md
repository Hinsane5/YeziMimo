# Inventaris kesiapan penerimaan B0.9

**Tanggal audit:** 2026-10-13 15:32 WIB (+0700)

**Komit yang diperiksa:** `c2d899c72b923fc68da894013da8577fd2fa74c5`

**Cakupan:** pemeriksaan lokal read-only. Nilai rahasia tidak ditampilkan atau diperiksa; audio dan isi transkrip tidak dibuka. Tidak ada koneksi ke layanan eksternal, proses web/worker, atau job provider yang dimulai.

## Hasil ringkas

**Gerbang awal B0.9: TERHALANG.** Sebagian prasyarat lokal tersedia, tetapi proyek Supabase uji, penerapan migrasi, dua akun, akses OpenAI yang valid, serta tiga rekaman berizin dengan acuan manual belum dapat dibuktikan. Isi `.env.local` bukan bukti akses layanan; pemeriksaan ini hanya menilai apakah nama variabel memiliki assignment kosong/tidak kosong tanpa membaca nilainya.

Pemeriksaan ini tidak menjalankan S01–S06. Semua kriteria tetap **BELUM DINILAI** sesuai [panduan verifikasi manual](../manual-acceptance.md). Tidak ada status atau checkbox pada plan aktif maupun lembar hasil yang diubah.

## Inventaris bukti lokal

| Prasyarat | Bukti lokal yang aman | Status |
| --- | --- | --- |
| Proyek Supabase uji | `.env.local` ada dan memiliki assignment tidak kosong untuk `NEXT_PUBLIC_SUPABASE_URL` serta `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. `supabase` CLI dan `supabase/config.toml` tidak tersedia. Nilai URL tidak dibaca, sehingga identitas proyek, jenis lingkungan, kredensial valid, akses jaringan, dan bucket tidak terverifikasi. | **TERHALANG** — perlu konfirmasi proyek khusus uji dan uji koneksi dengan pemilik/coordinator. |
| Migrasi | Sembilan berkas SQL tersedia di `supabase/migrations/`, sejalan dengan daftar dan urutan di README. Tidak ada koneksi atau query ke database; migrasi belum terbukti diterapkan. | **TERHALANG** — terapkan seluruh migrasi berurutan pada proyek uji dan verifikasi tabel, RLS, serta bucket private. |
| Dua akun uji | Tidak ada bukti akun Auth lokal. Dashboard proyek tidak diperiksa dan sesi login tidak diuji. | **TERHALANG** — buat/konfirmasi dua akun pada proyek uji, lalu uji sesi terpisah untuk S04. |
| Kredensial OpenAI | `OPENAI_API_KEY` memiliki assignment kosong di `.env.local` dan tidak ada di environment proses. Nilai rahasia tidak dibaca. | **TERHALANG** — sediakan kredensial uji yang valid di secret store atau environment worker; jangan masukkan ke Git. |
| Web dan worker | Node `v24.1.0`, npm `11.3.0`, `node_modules/`, `package.json`, dan `scripts/worker.ts` tersedia. `package.json` menyediakan `npm run dev` dan `npm run worker`. Tidak ada proses yang dimulai atau integrasi yang diuji. | **SIAP LOKAL, INTEGRASI TERHALANG** — web/worker belum diverifikasi terhadap layanan; worker memerlukan migrasi serta kredensial Supabase dan OpenAI yang valid. |
| Tiga rekaman dan acuan manual | Pemeriksaan nama/ekstensi di dalam repo menemukan 0 berkas audio, 0 nama berkas yang memuat `reference`/`groundtruth`, dan 0 nama berkas yang memuat `consent`. Direktori `.git`, `node_modules`, dan `.next` dikecualikan. Lokasi privat di luar repo tidak diperiksa; izin tidak dapat disimpulkan dari nama berkas. | **TERHALANG** — siapkan tiga rekaman dengan izin penggunaan yang terdokumentasi dan acuan manual yang dibuat sebelum melihat hasil aplikasi; simpan keduanya di lokasi privat yang disetujui. |

## Perintah pemeriksaan dan keluaran aman

Perintah berikut hanya menampilkan metadata atau status presence. Pengecekan `.env.local` dan environment tidak mencetak nilai variabel.

| Perintah | Keluaran aman |
| --- | --- |
| `git rev-parse HEAD` | `c2d899c72b923fc68da894013da8577fd2fa74c5` |
| `date '+%Y-%m-%d %H:%M %Z (%z)'` | `2026-10-13 15:32 WIB (+0700)` |
| `node --version`; `npm --version` | `v24.1.0`; `11.3.0` |
| `test -d node_modules` / `test -f scripts/worker.ts` | `present` / `present` |
| `command -v supabase` dan `test -f supabase/config.toml` | `supabase_cli=absent`; `supabase_config=absent` |
| `rg --files supabase/migrations -g '*.sql' | wc -l` | `9` |
| `/bin/bash` presence check untuk environment dan nama assignment `.env.local` (skrip di bawah) | Keempat variabel proses `absent-in-process`; `.env.local=present`; URL dan publishable key `nonempty-assignment-present`; service role key dan OpenAI key `empty-assignment-present` |
| `find` hitung ekstensi audio, mengecualikan `.git`, `node_modules`, dan `.next` (skrip di bawah) | `audio_files_in_repo=0` |
| `find` hitung nama berkas yang memuat `reference`/`groundtruth` atau `consent` (nama saja; skrip di bawah) | `reference_named_files_in_repo=0`; `consent_named_files_in_repo=0` |

Skrip presence mengeluarkan nama variabel dan status saja; pola pada `.env.local` hanya menguji assignment kosong atau tidak kosong:

```bash
/bin/bash -c 'for v in NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY SUPABASE_SERVICE_ROLE_KEY OPENAI_API_KEY; do if [ -n "${!v-}" ]; then echo "$v=present-in-process"; else echo "$v=absent-in-process"; fi; done; if [ -f .env.local ]; then echo ".env.local=present"; for v in NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY SUPABASE_SERVICE_ROLE_KEY OPENAI_API_KEY; do if rg -q "^${v}=.+$" .env.local; then echo "$v=nonempty-assignment-present"; elif rg -q "^${v}=" .env.local; then echo "$v=empty-assignment-present"; else echo "$v=key-absent"; fi; done; else echo ".env.local=absent"; fi'
```

Hitungan aset hanya mengeluarkan jumlah; `find` mencantumkan nama path ke pipe tetapi tidak mencetak atau membuka isi file:

```bash
find . -type d \( -name .git -o -name node_modules -o -name .next \) -prune -o -type f \( -iname '*.mp3' -o -iname '*.wav' -o -iname '*.m4a' -o -iname '*.webm' -o -iname '*.ogg' -o -iname '*.flac' -o -iname '*.aac' \) -print | wc -l | awk '{print "audio_files_in_repo=" $1}'
find . -type d \( -name .git -o -name node_modules -o -name .next \) -prune -o -type f \( -iname '*reference*' -o -iname '*ground*truth*' \) -print | wc -l | awk '{print "reference_named_files_in_repo=" $1}'
find . -type d \( -name .git -o -name node_modules -o -name .next \) -prune -o -type f -iname '*consent*' -print | wc -l | awk '{print "consent_named_files_in_repo=" $1}'
```

Pengecekan assignment tidak membuktikan nilai valid, bukan placeholder, milik proyek uji, atau dapat mengakses layanan. Tidak dilakukan login Supabase/OpenAI, pemanggilan API, pemeriksaan database, pembacaan file audio/transkrip/acuan, maupun pemrosesan provider.

## Langkah untuk menjalankan penerimaan langsung

1. Koordinator menetapkan komit yang diuji, reviewer, tanggal, serta lokasi privat untuk bukti. Jangan menyimpan audio, transkrip acuan, token, atau rahasia ke repositori.
2. Siapkan proyek Supabase khusus uji. Terapkan seluruh migrasi yang tercantum saat pelaksanaan di bagian *Menyiapkan skema Supabase* pada [README](../../README.md), lalu pastikan bucket `meeting-audio` private dan kebijakan RLS/Storage aktif. Audit ini menghitung sembilan berkas pada commit dasarnya; migrasi kesepuluh B0.7 ditambahkan setelah audit.
3. Buat dua akun Auth uji pada proyek tersebut. Verifikasi login masing-masing sebelum S04; jangan gunakan akun atau data produksi.
4. Isi konfigurasi Supabase dan OpenAI uji melalui secret store atau `.env.local` yang diabaikan Git. Pastikan variabel worker tidak kosong tanpa pernah menyalin nilainya ke terminal bersama, log, atau dokumen. Konfirmasi koneksi layanan tanpa memulai job pemrosesan terlebih dahulu.
5. Siapkan tiga rekaman Bahasa Indonesia yang penggunaannya diizinkan: bersih (5–15 menit dan maksimal 25 MB untuk WER S02), multi-pembicara, dan kurang jernih. Buat transkrip acuan secara manual sebelum melihat hasil aplikasi. Catat metadata dan referensi izin di lokasi privat yang disetujui.
6. Setelah seluruh gerbang di atas siap, jalankan web dengan `npm run dev` dan worker dengan `npm run worker` di terminal terpisah. Jalankan job hanya sebagai bagian prosedur penerimaan yang terotorisasi di `docs/manual-acceptance.md`.
7. Jalankan dan catat S01–S06 satu per satu sesuai panduan tersebut. Gunakan hanya `LULUS`, `GAGAL`, atau `TERHALANG` berdasarkan bukti aktual; simpan referensi bukti privat, metrik WER, dan temuan review tanpa isi rapat. Koordinator memperbarui lembar hasil dan plan aktif setelah meninjau bukti.

Sampai prasyarat tersedia dan langkah langsung dilakukan, kesiapan B0.9 tetap **TERHALANG**; tidak ada hasil penerimaan yang dapat diklaim dari pemeriksaan lokal ini.
